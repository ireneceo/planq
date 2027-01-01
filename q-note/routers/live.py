import asyncio
import json
import logging
import re
import time
import uuid
import numpy as np
import aiosqlite
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query
from middleware.auth import ws_authenticate
from services.deepgram_service import DeepgramSession, postprocess_transcript
from services.deepgram_link import DgLink, MultiLink
from services.stt_merge import Merger, Word
from services.multilang_gate import multilang_enabled
from middleware.auth import get_current_user
from fastapi import Depends
from services.billing_client import (
    check_membership, check_quota, record_usage, alert_flush_failure, billed_seconds,
    BYTES_PER_SEC_PER_CHANNEL, stt_seconds, MAX_LANG_STREAMS,
)
from services.database import DB_PATH, connect as db_connect
from services import live_registry as reg
from services import quota_grace
from services import stt_shadow
from services.stream_stats import StreamStats
from services.llm_service import (
  translate_and_detect_question, detect_question_fast, guard_core_question, is_incomplete_question,
  question_head, question_still_open,
  _DEMONSTRATIVE_RE, translate_interim, AIUnavailable,
)
from services import ai_usage
from services.ai_usage import AIBudgetBlocked
from services.answer_service import find_answer as _find_answer, translate_answer_text
from services.retranslate import retranslate_session
from services.audio_buffer import RollingAudioBuffer, SpeakerAudioCollector
from services.voice_fingerprint import (
  embed_pcm16, embedding_to_blob,
)
from services.voice_profile import SessionCandidates, decide_speaker, apply_person, audit as voice_audit

router = APIRouter()
logger = logging.getLogger('q-note.live')


def _extract_keywords(meeting_context: dict | None) -> list[str]:
  """회의 컨텍스트(브리프, 참여자, 붙여넣은 자료)에서 Deepgram keyword boosting 용 단어 추출.

  규칙:
    - 참여자 이름: 전부 (2~30자)
    - 브리프/자료: 대문자로 시작하는 영문 단어 3자 이상, 따옴표로 감싼 고유명사, 한글 2~15자 연속
    - 최대 50개 (Deepgram keyterm 가이드 권장치)
  """
  if not meeting_context:
    return []
  found: set[str] = set()

  for p in (meeting_context.get('participants') or []):
    if isinstance(p, dict):
      name = (p.get('name') or '').strip()
      if 1 < len(name) <= 30:
        found.add(name)

  texts = []
  if meeting_context.get('brief'):
    texts.append(meeting_context['brief'])
  if meeting_context.get('pasted_context'):
    # 상한 8000자 — 너무 큰 문서에서 모든 고유명사 뽑지 않도록
    texts.append(meeting_context['pasted_context'][:8000])

  for text in texts:
    # 영문: 대문자로 시작하는 연속 단어 (ex: Google Meet, Planq)
    for m in re.findall(r'\b[A-Z][A-Za-z0-9]{2,}(?:\s+[A-Z][A-Za-z0-9]{2,}){0,2}\b', text):
      if len(m) <= 60:
        found.add(m)
    # 따옴표로 감싼 고유명사
    for m in re.findall(r'["\u201c\u201d]([^"\u201c\u201d]{2,40})["\u201c\u201d]', text):
      found.add(m.strip())
    for m in re.findall(r"[\u2018\u2019']([^\u2018\u2019']{2,40})[\u2018\u2019']", text):
      found.add(m.strip())

  # 중복 + 공백 정리
  cleaned = []
  for kw in sorted(found, key=lambda s: (-len(s), s)):  # 긴 것 우선
    kw = ' '.join(kw.split())
    if kw and kw not in cleaned:
      cleaned.append(kw)
    if len(cleaned) >= 50:
      break
  return cleaned


# 화상회의 상대 채널의 화자 키 시작값 — 0(나)·1(옛 «상대 전체»)과 겹치지 않게 띄운다.
#   화면(QNotePage speakerLabelFor · 공개 노트)도 이 값으로 «상대 N» 을 매긴다 — 바꾸면 같이 바꾼다.
MC_REMOTE_BASE = 100

# 무음 판정 — PCM16 최대값이 이 아래면 «소리 없음»(배경 잡음 수준). 처음 SILENT_WARN_SEC 초 동안 계속이면 화면에 알린다.
SILENT_PEAK = 300
SILENT_WARN_SEC = 8.0


async def _upsert_speaker(db, session_id: int, dg_speaker_id: int) -> int | None:
  """Insert speaker row if new, return speakers.id. None if dg_speaker_id is None."""
  if dg_speaker_id is None:
    return None
  db.row_factory = aiosqlite.Row
  await db.execute(
    '''INSERT OR IGNORE INTO speakers (session_id, deepgram_speaker_id)
       VALUES (?, ?)''',
    (session_id, dg_speaker_id)
  )
  cursor = await db.execute(
    'SELECT id FROM speakers WHERE session_id = ? AND deepgram_speaker_id = ?',
    (session_id, dg_speaker_id)
  )
  row = await cursor.fetchone()
  return row['id'] if row else None


async def _is_self_speaker(db, speaker_row_id: int | None) -> bool:
  if speaker_row_id is None:
    return False
  cursor = await db.execute('SELECT is_self FROM speakers WHERE id = ?', (speaker_row_id,))
  row = await cursor.fetchone()
  return bool(row and row[0])


async def _auto_answer_on(session_id: int) -> bool:
  """«내 역할» — listen(듣는 쪽)이면 질문 자동 답을 찾지 않는다(감지·카드는 그대로, [답 찾기]로 직접).
  연결 시점 캐시가 아니라 질문이 감지된 순간 DB 에서 읽는다 — 녹음 중 바꾸면 다음 질문부터(Fable 2026-12-08).
  NULL·answer = 켜짐(옛 노트 동작 그대로). 읽기 실패도 켜짐 쪽(지금까지의 동작)."""
  try:
    async with db_connect() as db:
      cur = await db.execute('SELECT my_role FROM sessions WHERE id = ?', (session_id,))
      row = await cur.fetchone()
    return not (row and row[0] == 'listen')
  except Exception:
    return True


async def _auto_match_speaker(
  session_id: int,
  business_id: int | None,
  speaker_key: int,
  pcm_bytes: bytes,
  cands,
  websocket: WebSocket | None,
  aliases: dict | None = None,
):
  """
  목소리 프로필 → 화자 이름 (docs/VOICE_PROFILE_DESIGN.md §3) — 마이크·화상(상대 채널)·업로드가 같이 쓴다.

  · 판정은 services.voice_profile.decide_speaker 한 곳(기준 0.85 + 1·2위 여유폭)
  · **자동은 이름이 비어 있는 행만 채운다** (name_source IS NULL). 사람이 고친 것(manual)·채널(«나»)은 덮지 않는다
  · 한 사람 = 한 화자 — 같은 사람으로 이미 이름이 붙은 다른 화자 행이 있으면 발화를 그쪽으로 옮기고 이 행을 지운다
  · 판정과 별개로 세션 화자 임베딩(speaker_embeddings)은 종료 병합용으로 캐시한다(기존 동작)
  (2026-10-05 — 호출부가 없던 _auto_match_self 를 대신한다. 두 벌 두지 않는다)
  """
  try:
    emb = await embed_pcm16(pcm_bytes)
  except Exception as e:
    logger.warning(f'voice match embed failed session={session_id} key={speaker_key}: {e}')
    return

  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cursor = await db.execute(
      'SELECT id, name_source, is_self FROM speakers WHERE session_id = ? AND deepgram_speaker_id = ?',
      (session_id, speaker_key)
    )
    row = await cursor.fetchone()
    if not row:
      return
    speaker_row_id = row['id']
    await db.execute(
      '''INSERT INTO speaker_embeddings (speaker_id, embedding, sample_seconds)
         VALUES (?, ?, ?)
         ON CONFLICT(speaker_id) DO UPDATE SET
           embedding = excluded.embedding,
           sample_seconds = excluded.sample_seconds''',
      (speaker_row_id, embedding_to_blob(emb, 'speaker_embeddings'), len(pcm_bytes) / (2 * 16000))
    )
    if row['name_source'] is not None or row['is_self']:
      await db.commit()
      return

    await cands.refresh(db)
    person = decide_speaker(emb, cands)
    if not person:
      await db.commit()
      return

    target_id = await apply_person(db, session_id, speaker_row_id, person)
    await db.commit()
  if aliases is not None and target_id != speaker_row_id:
    aliases[speaker_key] = target_id

  logger.info(f'voice match: session={session_id} key={speaker_key} → speaker {target_id} '
              f'self={person["is_self"]} sim={person["similarity"]} merged={target_id != speaker_row_id}')
  if websocket is not None:
    try:
      await websocket.send_json({
        'type': 'speaker_named',
        'speaker_id': target_id,
        'merged_from': speaker_row_id if target_id != speaker_row_id else None,
        'deepgram_speaker_id': speaker_key,
        'is_self': person['is_self'],
        'participant_name': None if person['is_self'] else person.get('display_name'),
        'name_source': 'voice_auto',
      })
    except Exception:
      pass
  # 감사의 user_id 는 **회의를 연 사람**(행위의 주인)이다. 이름이 붙은 사람은 값에 적는다 (Fable F-5)
  asyncio.create_task(voice_audit(
    'qnote.speaker.auto_named', int(cands.recorder_user_id), business_id=business_id,
    target_type='qnote_session', target_id=session_id,
    new_value={'speaker_id': target_id, 'named_user_id': person['user_id'], 'similarity': person['similarity'], 'self': person['is_self']},
  ))


async def _load_recent_utterances(session_id: int, before_id: int, limit: int = 3) -> list[str]:
  """현재 utterance 이전의 최근 3개 발화 텍스트 조회 (주제 맥락 기반 STT 교정용)."""
  try:
    async with db_connect() as db:
      db.row_factory = aiosqlite.Row
      cursor = await db.execute(
        '''SELECT original_text FROM utterances
           WHERE session_id = ? AND id < ?
           ORDER BY id DESC LIMIT ?''',
        (session_id, before_id, limit),
      )
      rows = await cursor.fetchall()
    return [r['original_text'] for r in reversed(rows) if r['original_text']]
  except Exception:
    return []


def _want_translate(translate_enabled, translation_language, session_language) -> bool:
  """#241 번역 술어 — 단일 원천. 목적지가 없거나 회의 언어와 같으면 번역하지 않는다.
  확정 번역(_enrich_and_persist)과 말하는 중 임시 번역이 같이 부른다 — 갈라지면 안 된다."""
  return bool(
    translate_enabled
    and translation_language
    and translation_language != (session_language or '')
  )


# 번역이 빠진 줄이 있을 수 있는 노트 — 다음에 번역이 한 번 성공하면 그때 빠진 줄을 채운다(충전·장애 복구가 녹음 중이어도).
#   값 = 이 녹음에서 방금 실패한 줄 id. 두 언어 회의 줄은 'error' 표지가 없어(언어를 지우지 않는다) «아직 처리 중» 과
#   구별이 안 된다 — 여기 적어 둔 줄은 기다리지 않고 채운다(2026-12-23 묶음 검증: 두 언어 회의만 3줄 중 0줄 채워졌다).
_heal_sessions: dict[int, set[int]] = {}


async def _mark_enrich_failed(session_id: int, utterance_id: int, fixed_language: bool):
  """실패 표지 = original_language 'error'(옛 기록과 같은 값). 언어가 스트림으로 정해진 다국어 줄은 언어를 지우지 않는다."""
  _heal_sessions.setdefault(session_id, set()).add(utterance_id)
  if fixed_language:
    return
  async with db_connect() as db:
    await db.execute("UPDATE utterances SET original_language = 'error' WHERE id = ?", (utterance_id,))
    await db.commit()


async def _send_enrich_error(websocket: WebSocket, utterance_id: int, reason: str):
  """그 줄의 번역이 실패했다고 화면에 알린다. reason: 'ai_unavailable'(잔액·한도) · 'failed'. 전송 실패는 삼킨다."""
  try:
    await websocket.send_json({'type': 'enrichment', 'utterance_id': utterance_id, 'error': True, 'reason': reason})
  except Exception:
    pass


async def _heal_translations(session_id: int, websocket: WebSocket, failed: set[int]):
  async def on_row(row: dict):
    try:
      await websocket.send_json({'type': 'enrichment', **row})
    except Exception:
      pass
  try:
    res = await retranslate_session(session_id, limit=300, on_row=on_row, failed=failed)
    if res['done'] or res['remaining']:
      logger.info(f"heal translations session={session_id} done={res['done']} remaining={res['remaining']}")
    if res['reason']:
      _heal_sessions.setdefault(session_id, set()).update(failed)
  except Exception as e:
    logger.warning(f'heal translations failed session={session_id}: {e}')


class QuestionVerdict:
  """한 발화의 질문 판정 두 개(빠름·정제)를 한 결과로 모은다(2026-12-28 Fable DESIGN-READY).
  ★ 두 쪽 모두 «내 값 쓰기 → 상대 값 읽기» 사이에 await 를 두지 않는다 — 그래야 갈린 줄을 정리하는 쪽이 정확히 하나다.
  규칙: 정제가 최종. 단 정제가 «아님» 이라 한 «질문? 뒷말» 꼴은 question_still_open 에 한 번 더 묻는다.
  그 확인이 실패했을 때만 빠른 판정을 따른다. 늦게 온 빠른 판정은 정제를 뒤집지 못한다."""

  def __init__(self):
    self.fast = False                     # 빠른 판정이 «질문»
    # None = 아직/정제 실패 · 'q' · 'no' · 'blocked'(내 발화·언어 밖) · 'checking'(확인 중) · 'unconfirmed'(확인 실패·빠른 판정 대기)
    self.refined: str | None = None
    self.heard = ''                       # 정제된 녹취 글
    self.recent: list[str] | None = None
    self.vocabulary: list[str] | None = None
    self.lock = asyncio.Lock()            # 두 쪽의 DB 쓰기·화면 전송이 엇갈리지 않게


def _question_head_interpretation(v: QuestionVerdict) -> tuple[str | None, str]:
  """정제가 정리문을 안 준 줄 — 꼬리만 뗀 앞부분을 정리문 후보로 같은 가드에 넣는다."""
  return guard_core_question(v.heard, question_head(v.heard), 'ok', recent_utterances=v.recent, vocabulary=v.vocabulary)


async def _save_question_row(db, session_id: int, utterance_id: int, heard: str,
                             interpreted: str | None, status: str | None) -> str | None:
  """발화당 1행(uq_questions_session_utt) — 빠른 경로가 만든 원문 행이 있으면 그 행을 고친다. 이미 있는 답의 basis 를 돌려준다."""
  await db.execute(
    '''INSERT INTO detected_questions
         (session_id, utterance_id, question_text, question_interpreted, interpret_status)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(session_id, utterance_id) DO UPDATE SET
         question_text = excluded.question_text,
         question_interpreted = excluded.question_interpreted,
         interpret_status = excluded.interpret_status''',
    (session_id, utterance_id, heard, interpreted, status)
  )
  cur = await db.execute(
    '''SELECT answer_text, answer_basis FROM detected_questions
       WHERE session_id = ? AND utterance_id = ?''',
    (session_id, utterance_id),
  )
  r = await cur.fetchone()
  return (r[1] or 'raw') if r and (r[0] or '').strip() else None


def _start_question_answer(session_id: int, utterance_id: int, heard: str, interpreted: str | None, status: str | None,
                           prior_answer_basis: str | None, meeting_context: dict | None, websocket: WebSocket):
  """답 찾기 — 한 번만, 정리문으로(ok) · 아니면 들린 그대로. 불완전 질문은 자동으로 찾지 않는다(누르면 찾는다)."""
  incomplete = status == 'unclear' and is_incomplete_question(heard)
  search_text = interpreted if status == 'ok' and interpreted else heard
  basis = 'interpreted' if status == 'ok' else 'raw'
  fired = (session_id, utterance_id) in _raw_fallback_fired
  _raw_fallback_fired.discard((session_id, utterance_id))
  if incomplete:
    return
  # 뒤 조건: 2.5초 안전망이 원문으로 먼저 찾았는데 정리문이 다르다 → 1회만 다시 찾는다.
  if (prior_answer_basis is None and not (fired and basis == 'raw')) or (prior_answer_basis == 'raw' and basis == 'interpreted'):
    asyncio.create_task(
      _prefetch_answer(session_id, utterance_id, search_text, meeting_context, websocket, basis=basis, heard_text=heard)
    )


async def _send_question_interpreted(websocket: WebSocket, utterance_id: int, heard: str, interpreted: str | None, status: str | None):
  await websocket.send_json({
    'type': 'question_interpreted',
    'utterance_id': utterance_id,
    'interpreted': interpreted,
    'status': status,
    'incomplete': bool(status == 'unclear' and is_incomplete_question(heard)),
  })


async def _promote_late_question(session_id: int, websocket: WebSocket, utterance_id: int, v: QuestionVerdict,
                                 meeting_context: dict | None):
  """확인 호출이 실패해 판정을 못 낸 줄에 빠른 판정이 늦게 «질문» 이라 답했다 — 그 한 경우만 켠다."""
  interpreted, status = _question_head_interpretation(v)
  async with v.lock:
    async with db_connect() as db:
      await db.execute('UPDATE utterances SET is_question = 1 WHERE id = ?', (utterance_id,))
      prior = await _save_question_row(db, session_id, utterance_id, v.heard, interpreted, status)
      await db.commit()
    _start_question_answer(session_id, utterance_id, v.heard, interpreted, status, prior, meeting_context, websocket)
    try:
      await websocket.send_json({'type': 'quick_question', 'utterance_id': utterance_id, 'transcript': v.heard})
      await _send_question_interpreted(websocket, utterance_id, v.heard, interpreted, status)
    except Exception:
      pass


async def _enrich_and_persist(
  session_id: int,
  websocket: WebSocket,
  utterance_id: int,
  text: str,
  speaker_row_id: int | None,
  meeting_context: dict | None,
  allowed_languages: list[str] | None,
  session_language: str | None = None,
  vocabulary: list[str] | None = None,
  translate_enabled: bool = True,
  translation_language: str | None = None,
  fixed_language: bool = False,
  verdict: QuestionVerdict | None = None,
):
  """
  Background task: translate + question-detect, then update DB and notify client.

  vocabulary: 사용자 검토된 어휘 사전 (LLM 교정 시 1순위)
  """
  try:
    recent = await _load_recent_utterances(session_id, utterance_id, limit=6)
    # #241 — 번역 술어(단일 원천). 목적지가 없거나 회의 언어와 같으면 번역하지 않는다.
    #   여태 이 경로는 프롬프트에 "영어 번역" 이 박혀 있어 **무슨 설정을 해도 영어**가 나왔다.
    #   ★ 번역을 안 해도 이 호출 자체는 반드시 한다 — 같은 호출이 formatted_original(STT 교정)과
    #     is_question(질문 카드)도 만든다. 호출을 건너뛰면 그 둘이 같이 죽는다.
    want_translate = _want_translate(translate_enabled, translation_language, session_language)
    enriched = await translate_and_detect_question(
      text,
      meeting_context=meeting_context,
      language=session_language,
      vocabulary=vocabulary,
      recent_utterances=recent,
      translate=want_translate,
      translate_to=translation_language if want_translate else None,
    )
    # ★ 실패를 «번역 없음» 으로 저장하지 않는다(2026-12-23 운영 — 잔액 소진 때 빈 번역이 정상처럼 쌓였다).
    #   translated_text 는 NULL 로 남고 is_question 도 안 덮는다. 빠진 줄은 _heal_translations 나 [다시 번역] 이 채운다.
    if enriched.get('error'):
      await _mark_enrich_failed(session_id, utterance_id, fixed_language)
      await _send_enrich_error(websocket, utterance_id, enriched.get('error_kind') or 'failed')
      return
    formatted_original = enriched.get('formatted_original') or text
    translation = enriched.get('translation', '')
    is_question = enriched.get('is_question', False)
    detected_language = enriched.get('detected_language')
    # 다국어 회의 — 발화 언어의 정본은 그 발화를 낸 스트림 언어다(Fable §3-4). LLM 추정으로 덮지 않는다.
    if fixed_language and session_language:
      detected_language = session_language

    # #241 — 정확성은 프롬프트가 아니라 여기서 보장한다(LLM 이 지시를 무시해도 결과는 옳다).
    #   또 multi 언어 세션은 연결 시점에 단일 회의 언어가 없어 위 술어가 성립하지 않으므로,
    #   실제로 감지된 언어가 번역 목적지와 같으면(=자기 언어로의 무의미 번역) 여기서 버린다.
    if not want_translate or (translation_language and detected_language == translation_language):
      translation = ''

    # 언어 필터: 감지 언어가 선택 언어 밖이면 번역/질문감지 결과 폐기
    out_of_scope = False
    if allowed_languages and detected_language and detected_language not in ('unknown', 'error', 'mixed'):
      if detected_language not in allowed_languages:
        out_of_scope = True
        translation = ''
        is_question = False

    v = verdict or QuestionVerdict()
    v.heard, v.recent, v.vocabulary = formatted_original, recent, vocabulary
    async with db_connect() as db:
      is_self = await _is_self_speaker(db, speaker_row_id)
    rescued = False
    if is_self or out_of_scope:
      v.refined = 'blocked'
    elif is_question:
      v.refined = 'q'
    elif not question_head(formatted_original):
      v.refined = 'no'
    else:
      # 질문 뒤에 다른 말이 붙은 줄 — 정제가 자주 놓친다. 최종값으로 한 번만 쓰려고 확인을 기다린다.
      v.refined = 'checking'
      still_open = await question_still_open(formatted_original)
      # ↓ 상대 값(v.fast) 읽기와 내 값 쓰기 사이에 await 금지(QuestionVerdict)
      rescued = v.fast if still_open is None else still_open
      v.refined = 'q' if rescued else ('unconfirmed' if still_open is None else 'no')
    final_is_question = v.refined == 'q'
    # 질문 정리(Fable DESIGN-FIX) — 녹취는 formatted_original(들린 그대로), 답 찾기는 정리문.
    interpreted: str | None = None
    interpret_status: str | None = None
    if rescued:
      interpreted, interpret_status = _question_head_interpretation(v)
    elif final_is_question:
      interpreted, interpret_status = guard_core_question(
        formatted_original, enriched.get('core_question'), enriched.get('clarity'),
        recent_utterances=recent, vocabulary=vocabulary,
      )

    async with v.lock:
      async with db_connect() as db:
        # original_text 를 formatted_original 로 덮어씀 (한국어 띄어쓰기 교정 반영)
        await db.execute(
          '''UPDATE utterances
             SET original_text = ?, translated_text = ?, is_question = ?,
                 original_language = COALESCE(?, original_language)
             WHERE id = ?''',
          (formatted_original, translation, 1 if final_is_question else 0,
           None if fixed_language else detected_language, utterance_id)
        )
        prior_answer_basis: str | None = None
        if final_is_question:
          prior_answer_basis = await _save_question_row(
            db, session_id, utterance_id, formatted_original, interpreted, interpret_status)
        await db.commit()

      if final_is_question:
        _start_question_answer(session_id, utterance_id, formatted_original, interpreted, interpret_status,
                               prior_answer_basis, meeting_context, websocket)

      try:
        await websocket.send_json({
          'type': 'enrichment',
          'utterance_id': utterance_id,
          'formatted_original': formatted_original,
          'translation': translation,
          'is_question': final_is_question,
          'detected_language': detected_language,
          'out_of_scope': out_of_scope,
        })
        if final_is_question:
          await _send_question_interpreted(websocket, utterance_id, formatted_original, interpreted, interpret_status)
      except Exception:
        pass
    if session_id in _heal_sessions and want_translate:
      failed = _heal_sessions.pop(session_id)
      asyncio.create_task(_heal_translations(session_id, websocket, failed))
  except asyncio.CancelledError:
    # 최신 태스크로 교체된 경우 — 정상 흐름
    raise
  except Exception as e:
    logger.error(f'Enrichment failed for utterance {utterance_id}: {e}')
    # ★ 여태 로그만 남기고 프론트엔 아무것도 안 보냈다 — 그 블록은 **영영 번역 없이 침묵**한다.
    #   강제 commit 으로 enrichment 횟수가 늘면 이 침묵 창구도 같이 는다(Fable E).
    #   실패를 사용자가 알 수 있게 이벤트로 내보낸다. 전송 실패가 이 핸들러를 다시 깨뜨리지 않게 감싼다.
    await _send_enrich_error(websocket, utterance_id, 'failed')


# 정제가 이 시간 안에 안 끝나면 빠른 경로가 들린 그대로 답을 찾는다(Fable DESIGN-FIX 3).
FAST_PREFETCH_FALLBACK_SEC = 2.5
# 안전망이 원문으로 이미 찾기 시작한 발화 — 정제가 늦게 끝나 정리문이 원문과 같으면 또 찾지 않는다.
_raw_fallback_fired: set[tuple[int, int]] = set()


async def _fast_question_path(session_id: int, websocket: WebSocket, utterance_id: int, transcript_text: str,
                              dg_language: str | None, meeting_context: dict | None, verdict: QuestionVerdict, fast_t0: float):
  """빠른 질문 판정 — 질문이면 카드를 바로 띄운다. 정제가 먼저 끝났으면 정제의 답을 따른다."""
  try:
    is_q = await detect_question_fast(transcript_text, language=dg_language)
    if is_q:
      # ↓ 두 줄 사이에 await 금지(QuestionVerdict)
      verdict.fast = True
      if verdict.refined is not None:
        if verdict.refined == 'unconfirmed':
          await _promote_late_question(session_id, websocket, utterance_id, verdict, meeting_context)
        return
      async with verdict.lock:
        if verdict.refined is not None:
          return   # 기다리는 사이 정제가 끝났다 — 내 값을 이미 본 정제가 정리한다
        # DB 에 임시 is_question 마킹 + detected_questions row 생성
        async with db_connect() as dbx:
          await dbx.execute(
            'UPDATE utterances SET is_question = 1 WHERE id = ? AND is_question = 0',
            (utterance_id,),
          )
          # detected_questions 에 중복 방지 INSERT (발화당 1행 — 정제가 먼저 만들었으면 무시)
          await dbx.execute('''
            INSERT OR IGNORE INTO detected_questions (session_id, utterance_id, question_text)
            SELECT ?, ?, ?
            WHERE NOT EXISTS (
              SELECT 1 FROM detected_questions
              WHERE session_id = ? AND utterance_id = ?
            )
          ''', (session_id, utterance_id, transcript_text, session_id, utterance_id))
          await dbx.commit()
        # 프론트에 빠른 질문 카드 표시 (카드는 즉시)
        try:
          await websocket.send_json({
            'type': 'quick_question',
            'utterance_id': utterance_id,
            'transcript': transcript_text,
          })
        except Exception:
          pass
      # 답 찾기는 정제(질문 정리)가 한다. 2.5초 안에 정리가 안 끝나면(느림·실패) 들린 그대로 찾는다 — 안전망.
      await asyncio.sleep(max(0.0, FAST_PREFETCH_FALLBACK_SEC - (time.monotonic() - fast_t0)))
      async with db_connect() as dbx:
        cur = await dbx.execute(
          '''SELECT interpret_status, answer_text FROM detected_questions
             WHERE session_id = ? AND utterance_id = ?''',
          (session_id, utterance_id),
        )
        r = await cur.fetchone()
      # 안전망도 불완전 질문(짧음 + 지시어)에는 자동 답을 붙이지 않는다(Fable 완료 검증 비차단 지적).
      #   «Will.» 처럼 한 낱말짜리도 막는다(Fable 2차 비차단 ③).
      incomplete_raw = is_incomplete_question(transcript_text) and (
        bool(_DEMONSTRATIVE_RE.search(transcript_text)) or len(transcript_text.split()) <= 1
      )
      if r and r[0] is None and not (r[1] or '').strip() and not incomplete_raw:
        logger.info(f'fast_question_path: interpretation not ready in {FAST_PREFETCH_FALLBACK_SEC}s — raw prefetch utt={utterance_id}')
        if len(_raw_fallback_fired) > 5000:
          _raw_fallback_fired.clear()
        _raw_fallback_fired.add((session_id, utterance_id))
        asyncio.create_task(
          _prefetch_answer(session_id, utterance_id, transcript_text, meeting_context, websocket, basis='raw')
        )
  except Exception as e:
    logger.warning(f'fast_question_path failed utt={utterance_id}: {e}')


async def _prefetch_answer(
  session_id: int,
  utterance_id: int,
  question_text: str,
  meeting_context: dict | None,
  websocket: WebSocket,
  basis: str = 'raw',
  heard_text: str | None = None,
):
  """
  질문 감지 뒤 호출. 답변을 미리 찾아 detected_questions에 캐시.
  사용자가 "답변 찾기" 클릭 시 cached-answer API로 즉시 반환.
  basis: 'raw'(들린 그대로) · 'interpreted'(AI 정리문). interpreted/edited 로 찾은 답은 raw 결과가 덮지 않는다.
  ★ 자동 답 세 호출 지점(정제·재정리·2.5초 안전망)이 모두 여기를 지난다 — «듣는 쪽» 노트는 여기서 멈춘다.
  """
  if not await _auto_answer_on(session_id):
    return
  try:
    result = await _find_answer(
      session_id, question_text, meeting_context, exclude_utterance_id=utterance_id,
      heard_text=heard_text if basis == 'interpreted' else None,
    )
    if result['tier'] == 'none':
      return

    translation_lang = result.pop('_translation_lang', None)

    import json as _json
    # 답변 즉시 저장 (번역 없이)
    async with db_connect() as db:
      cur = await db.execute('''
        UPDATE detected_questions
        SET answer_text = ?, answer_tier = ?, matched_qa_id = ?,
            answer_sources = ?, answered_at = datetime('now'), answer_basis = ?
        WHERE session_id = ? AND utterance_id = ?
          AND NOT (? = 'raw' AND COALESCE(answer_basis, '') IN ('interpreted', 'edited'))
          AND COALESCE(answer_basis, '') != 'edited'
      ''', (
        result['answer'],
        result['tier'],
        result.get('matched_qa_id'),
        _json.dumps(result.get('sources', []), ensure_ascii=False) if result.get('sources') else None,
        basis,
        session_id,
        utterance_id,
        basis,
      ))
      await db.commit()
      if cur.rowcount == 0:
        logger.info(f'prefetch: kept better answer (basis={basis} skipped) utt={utterance_id}')
        return

    # 프론트에 답변 준비 완료 알림
    try:
      await websocket.send_json({
        'type': 'answer_ready',
        'utterance_id': utterance_id,
        'tier': result['tier'],
      })
    except Exception:
      pass

    logger.info(f'prefetch: session={session_id} utt={utterance_id} tier={result["tier"]} basis={basis}')
  except Exception as e:
    logger.warning(f'prefetch_answer failed: session={session_id} utt={utterance_id} err={e}')


def _parse_allowed_languages(meeting_languages_json: str | None) -> list[str] | None:
  if not meeting_languages_json:
    return None
  try:
    parsed = json.loads(meeting_languages_json)
  except (TypeError, ValueError):
    return None
  if isinstance(parsed, list) and parsed:
    return [str(x) for x in parsed if isinstance(x, str)]
  return None


def _build_meeting_context(row) -> dict | None:
  """LLM 호출용 회의 맥락(목적·참석자·붙여 넣은 자료). 연결 때와 녹음 중 다시 읽기가 같이 쓴다."""
  ctx = {}
  if row['brief']:
    ctx['brief'] = row['brief']
  if row['participants']:
    try:
      ctx['participants'] = json.loads(row['participants'])
    except (TypeError, ValueError):
      pass
  if row['pasted_context']:
    ctx['pasted_context'] = row['pasted_context']
  return ctx or None


def _parse_keywords(keywords_json: str | None) -> list[str]:
  if not keywords_json:
    return []
  try:
    raw = json.loads(keywords_json)
  except (TypeError, ValueError):
    return []
  return [str(x) for x in raw if isinstance(x, str)] if isinstance(raw, list) else []


# 다국어 회의(2026-12-08 · docs/QNOTE_MULTILANG_MEETING.md §3-1 · Fable DESIGN-READY)
#   2개 이상이면 `multi` 를 쓰지 않고 언어마다 단일 스트림을 연다 — 실측: multi 는 한·영 섞인 회의에서 영어를 대부분 버렸다.
#   첫 출시는 2개까지(MAX_LANG_STREAMS · 과금 배율 표와 같은 한 곳). 그 밖은 [] = 옛 길(_resolve_deepgram_language).
_SPEAKER_NS = 50     # 언어 스트림마다 Deepgram 화자 번호가 따로라 겹치지 않게 — 두 번째 언어 스트림 화자 = 50+n.
                     #   «상대 채널» 판정(>= MC_REMOTE_BASE 100 — 화면 QNotePage·note_ask)과 겹치지 않게 100 미만 폭에 둔다(Fable 비차단 1).


def _resolve_stt_languages(meeting_languages_json: str | None, business_id=None) -> list[str]:
  # 사람 녹음 실측 전에는 허용 워크스페이스만 — 그 밖은 옛 길 그대로(services/multilang_gate 한 곳)
  if not multilang_enabled(business_id):
    return []
  try:
    raw = json.loads(meeting_languages_json) if meeting_languages_json else []
  except (TypeError, ValueError):
    return []
  if not isinstance(raw, list):
    return []
  langs: list[str] = []
  for x in raw:
    if isinstance(x, str) and x and x != 'multi' and x not in langs:
      langs.append(x)
  if len(langs) < 2:
    return []
  return langs[:MAX_LANG_STREAMS]


def _resolve_deepgram_language(meeting_languages_json: str | None) -> str:
  """
  meeting_languages 에 따라 Deepgram 언어 모드 결정.

  - 1개 언어: 해당 언어 single 모드 (해당 언어 정확도 최고)
  - 2개 이상: multi 모드 (정확도 약간 낮지만 code-switching 지원)
  - 선택 없음: multi (기본값)

  주의: single 모드에선 선택 언어만 인식. 다른 언어는 아예 잡지 못함.
  사용자가 회의 중 여러 언어를 섞을 예정이면 반드시 모달에서 모두 선택해야 함.
  """
  if not meeting_languages_json:
    return 'multi'
  try:
    langs = json.loads(meeting_languages_json)
  except (TypeError, ValueError):
    return 'multi'
  if isinstance(langs, list) and len(langs) == 1 and isinstance(langs[0], str):
    return langs[0]
  return 'multi'


# 비용폭탄 C1 — 실시간 STT 남용 방어 (인메모리, 단일 uvicorn 프로세스 가정).
#   per-user 동시 스트림 상한 + 세션 최장시간 캡. 무제한 병렬 Deepgram 스트림·무한 스트리밍 과금 차단.
#   (전체 분(minute) quota 게이트/과금 기록은 별도 사이클 — DB 마이그레이션 + Fable 재게이트 대상.)
MAX_LIVE_STREAMS_PER_USER = 2       # 재연결 race 허용 버퍼 포함. 인간은 회의 1개.
MAX_LIVE_SESSION_SECONDS = 4 * 60 * 60  # 4시간 — 최장 워크샵 커버, 방치 무한 스트리밍 차단.
_active_live_streams: dict[int, int] = {}


def _is_customer_limit(q) -> bool:
  """고객 월 한도로 막힌 답인가 — 우리 쪽 추정 잔액(platform_credit_exhausted)·미도달(None)은 아니다."""
  return q is not None and q.get('ok') is False and q.get('reason') != 'platform_credit_exhausted'


@router.websocket('/ws/live')
async def websocket_live(websocket: WebSocket, session_id: int = Query(...), lock_token: str | None = Query(None)):
  """
  Real-time STT WebSocket endpoint.

  Client → Server: raw PCM16 audio chunks (binary frames)
  Server → Client: JSON transcript events
    { type: 'transcript', transcript, is_final, language, start, end, confidence, deepgram_speaker_id }
    { type: 'utterance_end' }
    { type: 'enrichment', utterance_id, translation, is_question, detected_language }
    { type: 'error', message }
  """
  await websocket.accept()
  logger.info(f'WS live: accepted session_id={session_id}')

  # Authenticate
  try:
    user = await ws_authenticate(websocket)
    logger.info(f'WS live: auth OK user={user.get("user_id")} session={session_id}')
  except Exception as e:
    logger.warning(f'WS auth failed: {e}')
    return

  # ★ 2026-12-08 (Fable U1·U2) 내보내기 한 문 — 녹음하는 기기에 보내고, 받아쓰기 사건은 보는 기기에도 넣는다.
  #   아래 모든 websocket.send_json 이 이 문을 지난다(도우미 함수에 넘기는 websocket 도 이것).
  raw_ws = websocket
  websocket = reg.FanoutSocket(raw_ws, session_id)
  lock_token = (lock_token or '').strip()[:64] or None
  registered = False
  rec_device_kind = None
  rec_platform = None
  rec_started_at = None

  # 라이브 오디오 버퍼 + 화자별 수집기 (배치 클러스터링용)
  audio_buf = RollingAudioBuffer(max_seconds=60)
  # 목소리 프로필 매칭은 3초에 1차, 10초에 2차 (VOICE_PROFILE_DESIGN §3-2)
  speaker_collector = SpeakerAudioCollector(live_trigger_sec=3.0, max_sec=30.0, extra_trigger_secs=(10.0,))
  # 화상회의(web_conference) 상대 채널 전용 — 스테레오를 채널별로 나눠 담는다(§3-4).
  #   여태 스테레오 프레임을 모노 버퍼에 그대로 넣어 extract 가 엉뚱한 소리를 꺼냈다(그래서 상대 쪽 수집을 꺼 두었다).
  remote_buf = RollingAudioBuffer(max_seconds=60)
  remote_collector = SpeakerAudioCollector(live_trigger_sec=3.0, max_sec=30.0, extra_trigger_secs=(10.0,))
  voice_cands = None   # SessionCandidates — 세션을 읽은 뒤 만든다
  # 병합된 화자 키 → 남은(이름 붙은) 화자 행. 병합하며 지운 행을 다음 발화가 무명으로 되살리지 않게 (Fable F-1)
  speaker_aliases: dict[int, int] = {}

  # utterance_id 별 enrichment 태스크 singleton — 동일 utterance 에 대해 중복 enrichment 가
  # 발생하면 직전 태스크를 cancel 하고 최신 태스크만 유지.
  enrichment_tasks: dict[int, asyncio.Task] = {}
  _heal_sessions.setdefault(session_id, set())   # 이어하는 녹음 — 전에 빠진 줄이 있으면 첫 성공 뒤 채운다(없으면 조회 1번으로 끝)

  def _make_pending():
    return {
      'text_parts': [],
      'start_time': None,
      'end_time': None,
      'language': None,
      'speaker_counts': {},
      'confidence_sum': 0.0,
      'confidence_count': 0,
      'channel_index': 0,
    }

  # channel_index → pending buffer (is_multichannel 은 세션 로드 후 설정)
  pending_buffers: dict[int, dict] = {0: _make_pending()}

  # 문장 시각 = 이 노트에서 녹음된 소리 길이 기준(멈춰 있던 시간은 안 셈). 앞 연결들이 받은 초를 **내보낼 때·저장할 때만** 더한다.
  #   버퍼·병합기·목소리 구분용 audio_buf 는 연결 안 시각 그대로 — 거기까지 더하면 extract 가 범위를 벗어나 이름 붙이기가 조용히 멈춘다.
  time_base = 0.0

  def _abs(t):
    return None if t is None else round(float(t) + time_base, 3)

  def _abs_result(result: dict) -> dict:
    if not time_base or result.get('type') != 'transcript':
      return result
    return {**result, 'start': _abs(result.get('start')), 'end': _abs(result.get('end'))}

  # 말하는 중 임시 번역 상태 (2026-12-08 Irene · Fable DESIGN-READY) — 채널별.
  #   gen = 그 채널 버퍼 세대. 버퍼를 비울 때(commit) 첫 await 전에 올린다 → 응답이 늦게 와도
  #   gen 이 다르면 보내지 않으므로 같은 채널에서 finalized 뒤에 임시 번역이 나갈 수 없다.
  interim_state: dict[int, dict] = {}
  interim_conn = {'calls': 0, 'off': False, 'tasks': set()}

  def _interim_st(ch: int) -> dict:
    st = interim_state.get(ch)
    if st is None:
      st = {'gen': 0, 'running': False, 'dirty': False, 'count': 0, 'last_len': 0, 'last_at': 0.0}
      interim_state[ch] = st
    return st

  def _reset_pending(ch: int = 0):
    pending_buffers[ch] = _make_pending()
    pending_buffers[ch]['channel_index'] = ch
    st = _interim_st(ch)
    st['gen'] += 1
    st['count'] = 0
    st['last_len'] = 0
    st['dirty'] = False

  # Verify session ownership + load meeting_languages and context for Deepgram/LLM
  meeting_context: dict | None = None
  allowed_languages: list[str] | None = None
  capture_mode: str = 'microphone'
  session_business_id: int | None = None  # 비용폭탄 C1 — 과금·멤버십 검증용
  try:
    async with db_connect() as db:
      db.row_factory = aiosqlite.Row
      cursor = await db.execute(
        'SELECT id, business_id, user_id, meeting_languages, brief, participants, pasted_context, capture_mode, keywords, '
        'translate_enabled, translation_language, project_id, client_id, '
        'active_recorder_token, recorder_heartbeat_at, recorder_device_id, recorder_device_kind, recorder_platform, recorder_started_at '
        'FROM sessions WHERE id = ?',
        (session_id,)
      )
      session = await cursor.fetchone()
      if not session:
        await websocket.send_json({'type': 'error', 'message': 'Session not found'})
        await websocket.close(code=4004)
        return
      if session['user_id'] != user['user_id']:
        await websocket.send_json({'type': 'error', 'message': 'Forbidden'})
        await websocket.close(code=4003)
        return
      # ★ 2026-12-08 (Fable U1) 잠금과 스트림을 묶는다 — 살아 있는 잠금을 남이 쥐고 있으면 소리를 받지 않는다.
      #   (전엔 이 연결이 잠금을 안 봐서 같은 계정 두 기기가 같은 노트에 동시에 소리를 보낼 수 있었다 — M1)
      _ls = reg.lock_state(session)
      if lock_token:
        if _ls['active'] and _ls['token'] != lock_token:
          logger.info(f'WS live: session={session_id} lock held by another device → 4009')
          await websocket.send_json({'type': 'error', 'message': 'recorder_locked'})
          await websocket.close(code=reg.CLOSE_MOVED)
          return
        rec_device_kind = _ls['device_kind'] if _ls['token'] == lock_token else None
        rec_platform = _ls['platform'] if _ls['token'] == lock_token else None
        rec_started_at = _ls['started_at'] if _ls['token'] == lock_token else None
        if _ls['token'] == lock_token:
          await db.execute(
            "UPDATE sessions SET active_recorder_token = ?, recorder_heartbeat_at = datetime('now') WHERE id = ?",
            (lock_token, session_id),
          )
        else:
          # 화면이 acquire 없이 바로 붙었다(옛 잠금은 풀려 있음) — 옛 기기 칸을 남기지 않는다(Fable 비차단 지적)
          await db.execute(
            "UPDATE sessions SET active_recorder_token = ?, recorder_heartbeat_at = datetime('now'), "
            "recorder_device_id = NULL, recorder_device_kind = NULL, recorder_platform = NULL, recorder_started_at = datetime('now') "
            "WHERE id = ?",
            (lock_token, session_id),
          )
        await db.commit()
      else:
        # 옛 번들(잠금 토큰 없이 연결) — 이번 배포만 통과시킨다. 다음 배포에서 거절로 바꾼다(작업기록 «다음 할 일»).
        logger.warning(f'WS live: session={session_id} connected WITHOUT lock_token (legacy bundle)')
      # 같은 노트의 옛 녹음 스트림은 닫는다(반쯤 죽은 연결이 상한을 먹고 잠금을 붙잡던 것)
      reg.evict(session_id, keep_ws=raw_ws)
      # 비용폭탄 C1 — per-user 동시 STT 스트림 상한 초과 시 조기 거부 (한 계정 무제한 병렬 스트림 차단).
      #   닫히는 중인(옮겨진) 스트림은 아직 finally 가 안 돌아 수에 남아 있다 — 빼고 센다.
      if _active_live_streams.get(user['user_id'], 0) - reg.evicted_same_user_count(user['user_id']) >= MAX_LIVE_STREAMS_PER_USER:
        await websocket.send_json({'type': 'error', 'message': 'too_many_active_recordings'})
        await websocket.close(code=4029)
        return
      dg_language = _resolve_deepgram_language(session['meeting_languages'])
      stt_langs = _resolve_stt_languages(session['meeting_languages'], session['business_id'])
      capture_mode = session['capture_mode'] or 'microphone'
      session_business_id = session['business_id']
      ai_usage.set_test(websocket.headers.get('x-planq-ai-test'))
      ai_usage.set_owner(session_business_id, user['user_id'])   # 이 연결에서 뜨는 번역·답 찾기 작업이 모두 물려받는다
      # #241 — 번역 설정. 연결 시 1회만 읽는다(발화마다 SELECT 하면 스트림이 느려진다).
      #   회의 도중 설정을 바꾸면 클라이언트가 {"action":"settings:reload"} 를 보내 갱신한다.
      translate_enabled = bool(session['translate_enabled'])
      translation_language = session['translation_language'] or None

      # 세션의 allowed languages 파싱 (언어 필터용) · 회의 맥락 · 어휘 — 녹음 중 다시 읽기(settings:reload)와 같은 함수
      allowed_languages = _parse_allowed_languages(session['meeting_languages'])
      meeting_context = _build_meeting_context(session)
      # 세션의 사전 어휘 사전 (사용자 검토된 STT 보정 키워드 리스트)
      session_keywords: list[str] = _parse_keywords(session['keywords'])
  except Exception as e:
    logger.error(f'Session check failed: {e}')
    await websocket.close(code=1011)
    return

  # multichannel (web_conference): 채널별 독립 버퍼 — Deepgram 이 ch0/ch1 결과를 인터리브로
  # 보내므로 하나의 버퍼에 합치면 두 화자의 텍스트가 섞인다.
  is_multichannel = capture_mode == 'web_conference'
  n_mode = len(stt_langs) >= 2          # 다국어 회의 — 언어별 스트림 + 병합
  stream_count = len(stt_langs) if n_mode else 1
  if is_multichannel:
    pending_buffers[1] = _make_pending()
    pending_buffers[1]['channel_index'] = 1

  # 목소리 프로필 후보 — 이 회의의 워크스페이스 멤버 + 연결된 고객만(Node 가 정한다, 실패 = 녹음자만).
  #   화상회의 상대 채널에서는 녹음자를 뺀다 — «나» 는 채널 0 이 이미 정한다.
  if session_business_id is not None:
    voice_cands = SessionCandidates(
      session_business_id, int(user['user_id']),
      project_id=session['project_id'], client_id=session['client_id'],
      exclude_recorder=is_multichannel,
    )

  # 비용폭탄 C1 — Q Note 월 한도 hard-block + 멤버십 재검증 (Deepgram 연결 前 = STT 비용 0 차단).
  #   membership False = 옛 무검증 세션이 남 business_id 로 녹음(Fable BLOCK2) → 4031.
  #   quota ok:false = 월 분 한도 초과 → 4030. Node 미도달/시크릿 미설정(None) → fail-open(로그).
  _quota = None
  if session_business_id is not None:
    _member = await check_membership(user['user_id'], session_business_id)
    if _member is False:
      try:
        await websocket.send_json({'type': 'error', 'message': 'not_workspace_member'})
      except Exception:
        pass
      try:
        await websocket.close(code=4031)
      except Exception:
        pass
      return
    _quota = await check_quota(session_business_id, seconds=1, user_id=user['user_id'])
    _over = _quota is not None and _quota.get('ok') is False
    # 유예 중이던 녹음이 잠깐 끊겼다 다시 이어진 것은 받는다(새 녹음은 막는다) — 끝나는 시각은 그대로
    if _over and not (_is_customer_limit(_quota) and quota_grace.left(session_id) > 0):
      # 사유가 다르면 안내도 달라야 한다 — "우리 플랜 한도 초과"와 "플랫폼 크레딧 소진"은
      #   사용자가 할 수 있는 일이 정반대다(전자는 플랜 조정, 후자는 기다리는 것뿐).
      #   프론트는 message 로 문구를 고르므로 message 자체를 갈라 보낸다.
      _msg = (_quota.get('reason') if _quota.get('reason') in ('platform_credit_exhausted', 'member_cap_exceeded')
              else 'qnote_quota_exceeded')
      try:
        await websocket.send_json({
          'type': 'error', 'message': _msg,
          'reason': _quota.get('reason'), 'limit': _quota.get('limit'), 'current': _quota.get('current'),
        })
      except Exception:
        pass
      try:
        # 4032 = 우리 쪽 문제. 4030 으로 닫으면 화면이 «한도 초과» 로 덮어써 고객에게 추가 구매를 권한다(2026-12-23)
        await websocket.close(code=4032 if _msg == 'platform_credit_exhausted' else 4030)
      except Exception:
        pass
      return

  # 회의 컨텍스트 기반 Deepgram keyword boosting.
  # 사용자가 검토한 session.keywords 를 우선 + _extract_keywords(브리프 고유명사) 로 보강.
  auto_extracted = _extract_keywords(meeting_context)
  # 사용자 키워드 먼저, 자동 추출은 중복 제거 후 뒤에 (Deepgram 한계 50개)
  dg_keywords: list[str] = []
  seen_kw: set[str] = set()
  for kw in session_keywords + auto_extracted:
    k = kw.lower().strip()
    if k and k not in seen_kw:
      seen_kw.add(k)
      dg_keywords.append(kw)
    if len(dg_keywords) >= 50:
      break
  if dg_keywords:
    logger.info(f'session={session_id} deepgram keywords={len(dg_keywords)} (user={len(session_keywords)}, auto={len(auto_extracted)})')

  async def _commit_pending_utterance(ch: int = 0):
    """누적 버퍼의 조각들을 하나의 row 로 insert + enrichment 태스크 스케줄."""
    buf = pending_buffers.get(ch)
    if not buf:
      return
    parts = buf['text_parts']
    if not parts:
      return
    transcript_text = ' '.join(p for p in parts if p).strip()
    # Deepgram 이 같은 조각을 재전송하는 경우 (정규화 후) 중복 제거
    seen = set()
    dedup_parts = []
    for p in parts:
      key = ''.join(p.split())
      if key and key not in seen:
        seen.add(key)
        dedup_parts.append(p)
    transcript_text = ' '.join(dedup_parts).strip()
    if not transcript_text:
      _reset_pending(ch)
      return

    # 화자 다수결 (mono/diarize 용). multichannel 에서는 channel 이 화자.
    counts = buf['speaker_counts']
    dg_speaker_id = None
    if counts:
      dg_speaker_id = max(counts.items(), key=lambda x: x[1])[0]

    start_time = buf['start_time']
    end_time = buf['end_time']
    language = buf['language']
    channel_index = buf['channel_index']
    # 화상회의 화자 키 — 0 = 나, 1 = (옛/번호 없음) 상대, MC_REMOTE_BASE+n = 상대 n번째 목소리
    mc_speaker_key = 0 if channel_index == 0 else (
      MC_REMOTE_BASE + int(dg_speaker_id) if dg_speaker_id is not None else 1
    )
    avg_conf = (
      buf['confidence_sum'] / buf['confidence_count']
      if buf['confidence_count'] > 0 else None
    )

    _reset_pending(ch)

    utterance_id = None
    speaker_row_id = None
    try:
      async with db_connect() as db:
        db.row_factory = aiosqlite.Row
        # 텍스트 dedup — 직전 utterance 와 같으면 skip (retransmit 방어)
        cursor = await db.execute(
          'SELECT original_text FROM utterances WHERE session_id = ? ORDER BY id DESC LIMIT 1',
          (session_id,)
        )
        last = await cursor.fetchone()
        if last and last['original_text']:
          if ''.join(last['original_text'].split()) == ''.join(transcript_text.split()):
            logger.info(f'dedup: skip text-match session={session_id} text={transcript_text[:40]!r}')
            return

        if is_multichannel:
          # multichannel: channel 0 = 나(mic), channel 1 = 상대(tab).
          # ★ 2026-10-04 — 상대 채널도 사람별로 나눈다: 키 = MC_REMOTE_BASE + 채널 안 화자 번호.
          #   옛 세션은 상대 전체가 키 1 이었다(화자 분리 꺼짐) — 그 행은 그대로 «상대» 로 읽힌다.
          #   화자 번호를 못 받은 조각은 옛 키 1 로 떨어진다(빈 화자를 새로 만들지 않는다).
          speaker_row_id = speaker_aliases.get(mc_speaker_key) or await _upsert_speaker(db, session_id, mc_speaker_key)
          if speaker_row_id and channel_index == 0:
            # channel 0 = mic = 나 → is_self 자동 마킹
            await db.execute(
              "UPDATE speakers SET is_self = 1, name_source = COALESCE(name_source, 'channel') WHERE id = ? AND is_self = 0",
              (speaker_row_id,)
            )
        else:
          speaker_row_id = (speaker_aliases.get(dg_speaker_id) if dg_speaker_id is not None else None) \
            or await _upsert_speaker(db, session_id, dg_speaker_id)

        cursor = await db.execute(
          '''INSERT INTO utterances
             (session_id, original_text, original_language, is_final, start_time, end_time, confidence, speaker_id)
             VALUES (?, ?, ?, 1, ?, ?, ?, ?)''',
          (session_id, transcript_text, language, _abs(start_time), _abs(end_time), avg_conf, speaker_row_id)
        )
        utterance_id = cursor.lastrowid
        # 상태 생명주기: 첫 utterance 가 commit 되는 순간 prepared → recording 으로 전이.
        # 이로써 프론트가 새로고침 시 status 로 phase 를 판단할 때 올바른 paused 경로로 진입.
        # 이미 recording/paused/completed 면 그대로 둠 (명시적 completed 는 PUT 으로만 변경).
        await db.execute(
          """UPDATE sessions
             SET utterance_count = utterance_count + 1,
                 status = CASE WHEN status = 'prepared' THEN 'recording' ELSE status END,
                 updated_at = datetime('now')
             WHERE id = ?""",
          (session_id,)
        )
        await db.commit()
    except Exception as e:
      logger.error(f'Failed to persist utterance: {e}')
      return

    if not utterance_id:
      return

    # 화자 PCM 수집 (배치 클러스터링용)
    # ★ 단일 채널만 — 화상회의는 «나» 가 채널로 이미 정해지고, 채널마다 화자 번호가 0부터라
    #   두 채널의 번호를 한 수집기에 넣으면 나와 상대가 섞인다.
    if not is_multichannel and dg_speaker_id is not None and start_time is not None and end_time is not None:
      pcm_slice = audio_buf.extract(float(start_time), float(end_time))
      if pcm_slice and speaker_collector.add(dg_speaker_id, pcm_slice) == 'trigger_live' and voice_cands is not None:
        asyncio.create_task(_auto_match_speaker(
          session_id, session_business_id, dg_speaker_id, speaker_collector.get(dg_speaker_id), voice_cands, websocket,
          speaker_aliases))
    elif (is_multichannel and channel_index == 1 and mc_speaker_key is not None
          and mc_speaker_key >= MC_REMOTE_BASE and start_time is not None and end_time is not None):
      # 화상회의 상대 — 채널 1 안의 화자(키 100+n)마다 따로 모은다. 채널 0(나)은 지문을 보지 않는다
      pcm_slice = remote_buf.extract(float(start_time), float(end_time))
      if pcm_slice and remote_collector.add(mc_speaker_key, pcm_slice) == 'trigger_live' and voice_cands is not None:
        asyncio.create_task(_auto_match_speaker(
          session_id, session_business_id, mc_speaker_key, remote_collector.get(mc_speaker_key), voice_cands, websocket,
          speaker_aliases))

    # 프론트에 finalized 이벤트 + enrichment 스케줄
    # is_self 플래그 조회 (프론트가 즉시 "나"/"상대" 라벨에 반영)
    finalized_is_self = False
    if speaker_row_id:
      try:
        async with db_connect() as db2:
          db2.row_factory = aiosqlite.Row
          cur2 = await db2.execute('SELECT is_self FROM speakers WHERE id = ?', (speaker_row_id,))
          row2 = await cur2.fetchone()
          if row2:
            finalized_is_self = bool(row2['is_self'])
      except Exception:
        pass

    try:
      await websocket.send_json({
        'type': 'finalized',
        'utterance_id': utterance_id,
        'transcript': transcript_text,
        'language': language,
        'deepgram_speaker_id': mc_speaker_key if is_multichannel else dg_speaker_id,
        'speaker_id': speaker_row_id,
        'is_self': finalized_is_self,
        'start': _abs(start_time),
        'end': _abs(end_time),
        'channel_index': channel_index,
      })
    except Exception:
      pass

    # Enrichment singleton — 질문 우선 처리
    prev_task = enrichment_tasks.get(utterance_id)
    if prev_task and not prev_task.done():
      prev_task.cancel()

    # ── 빠른 질문 판정 병렬 경로 (gpt-4.1-nano, ~300ms) ──
    # 본인 발화는 즉시 스킵 (prefetch 대상 아님 — 내 질문은 상대가 답해야 함).
    # 상대 발화는 finalized 와 동시에 fast-path 실행 → 질문이면 카드만 즉시 띄운다.
    # 답 찾기는 enrichment(정제+번역+정확 판정+질문 정리)가 정리문으로 1회 — 2.5초 안에 안 끝나면 여기서 원문으로(안전망).
    fast_started = False
    verdict = QuestionVerdict()
    try:
      # 실제 is_self 는 _commit 에서 이미 finalized_is_self 로 계산됨
      if not finalized_is_self:
        fast_t0 = time.monotonic()
        asyncio.create_task(_fast_question_path(
          session_id, websocket, utterance_id, transcript_text, dg_language, meeting_context, verdict, fast_t0))
        fast_started = True
    except Exception as e:
      logger.warning(f'fast path schedule failed: {e}')

    async def _delayed_enrich():
      await _enrich_and_persist(
        session_id, websocket, utterance_id, transcript_text, speaker_row_id,
        meeting_context, allowed_languages, session_language=(language if n_mode and language else dg_language),
        vocabulary=session_keywords,
        translate_enabled=translate_enabled,
        translation_language=translation_language,
        fixed_language=bool(n_mode and language),
        verdict=verdict,
      )

    new_task = asyncio.create_task(_delayed_enrich())
    enrichment_tasks[utterance_id] = new_task
    def _cleanup(t: asyncio.Task, uid: int = utterance_id):
      enrichment_tasks.pop(uid, None)
    new_task.add_done_callback(_cleanup)

  # ── 강제 commit 술어 (Fable 판정의 정본) ───────────────────────────────
  #   ★ 이 함수 하나가 유일한 판정이다. 여기 말고 다른 곳에서 길이·시간을 다시 재지 말 것
  #     (같은 값의 공식이 여러 벌이면 반드시 갈라진다).
  #   ★ capture_mode 를 받지 않는다 — 음성노트(단일 화자 장시간)가 오히려 최대 수혜자다.
  #     모드별로 가르면 두 벌이 된다.
  #
  #   ① 문장이 끝났고(구두점) 충분히 길다  → 가장 자연스러운 절단면
  #   ② 너무 길어졌다(200자)              → 구두점이 안 붙는 발화의 방어선
  #   ③ 너무 오래됐다(10초)               → 위 둘 다 안 걸리는 경우의 최후 방어선
  _FORCE_SENTENCE_END = ('.', '?', '!', '…', '。', '？', '！')
  _FORCE_MIN_CHARS_AFTER_PUNCT = 50
  _FORCE_MAX_CHARS = 200
  _FORCE_MAX_SECONDS = 10.0

  def _should_force_commit(buf) -> bool:
    if not buf:
      return False
    parts = [p for p in buf.get('text_parts') or [] if p]
    if not parts:
      return False
    text = ' '.join(parts).strip()
    if not text:
      return False
    n = len(text)
    if n >= _FORCE_MAX_CHARS:
      return True
    if n >= _FORCE_MIN_CHARS_AFTER_PUNCT and text.endswith(_FORCE_SENTENCE_END):
      return True
    st, en = buf.get('start_time'), buf.get('end_time')
    if st is not None and en is not None:
      try:
        if float(en) - float(st) >= _FORCE_MAX_SECONDS:
          return True
      except (TypeError, ValueError):
        pass
    return False

  # ── 말하는 중 임시 번역 (2026-12-08 · Irene «번역도 바로 바로 … 최종본은 마지막에서 수정» · Fable DESIGN-READY) ──
  #   2026-08-29 Fable «부분 번역 안 쏨» 을 **부분만** 뒤집는다: 강제 commit 은 그대로, 최종 번역은 여전히
  #   commit → enrichment 한 벌. 그 위에 **버리는 임시 번역**(화면 전용 · DB 저장·질문 판정 없음)을 얹는다.
  #   상한(전부 AND): 공백 뺀 8자 이상 · 직전 임시 번역 뒤 새 글자 8자 이상 · 발화당 4회 · 연결당 600회 ·
  #   채널당 동시 1건 · 간격 1초 · 타임아웃 3초 · 한도(AIBudgetBlocked)면 그 연결은 조용히 끔.
  _INTERIM_MIN_CHARS = 8
  _INTERIM_MIN_NEW_CHARS = 8
  _INTERIM_MAX_PER_UTTERANCE = 4
  _INTERIM_MAX_PER_CONN = 600
  _INTERIM_MIN_GAP_SEC = 1.0
  _INTERIM_TIMEOUT_SEC = 3.0

  def _buffer_text(buf) -> str:
    # commit 과 같은 중복 제거(Deepgram 재전송 조각)
    seen = set()
    out = []
    for p in (buf.get('text_parts') or []):
      key = ''.join((p or '').split())
      if key and key not in seen:
        seen.add(key)
        out.append(p)
    return ' '.join(out).strip()

  def _interim_target_ok(buf) -> bool:
    if interim_conn['off'] or time.monotonic() < interim_conn.get('pause_until', 0):
      return False
    if not _want_translate(translate_enabled, translation_language, dg_language):
      return False
    lang = (buf.get('language') or dg_language or '').split('-')[0]
    if not lang or lang == 'multi':
      return False   # multi 세션에서 언어 모름 → 쏘지 않는다(다국어 회의 설계 진행 중 · 보수적으로)
    if translation_language and lang == translation_language.split('-')[0]:
      return False
    if allowed_languages and lang not in allowed_languages:
      return False
    return True

  def _maybe_interim_translate(ch: int):
    buf = pending_buffers.get(ch)
    if not buf or not _interim_target_ok(buf):
      return
    st = _interim_st(ch)
    if st['running']:
      st['dirty'] = True
      return
    if st['count'] >= _INTERIM_MAX_PER_UTTERANCE:
      return
    n = len(''.join(_buffer_text(buf).split()))
    if n < _INTERIM_MIN_CHARS or n - st['last_len'] < _INTERIM_MIN_NEW_CHARS:
      return
    if interim_conn['calls'] >= _INTERIM_MAX_PER_CONN:
      interim_conn['off'] = True
      logger.info(f'session={session_id} interim translation off: per-connection cap')
      return
    st['running'] = True
    task = asyncio.create_task(_run_interim_translate(ch, st['gen']))
    interim_conn['tasks'].add(task)
    task.add_done_callback(interim_conn['tasks'].discard)

  async def _run_interim_translate(ch: int, gen: int):
    st = _interim_st(ch)
    try:
      wait = _INTERIM_MIN_GAP_SEC - (time.monotonic() - st['last_at'])
      if wait > 0:
        await asyncio.sleep(wait)
      if st['gen'] != gen:
        return
      buf = pending_buffers.get(ch)
      if not buf or not _interim_target_ok(buf) or st['count'] >= _INTERIM_MAX_PER_UTTERANCE:
        return
      text = _buffer_text(buf)[:200]
      n = len(''.join(text.split()))
      if n < _INTERIM_MIN_CHARS or n - st['last_len'] < _INTERIM_MIN_NEW_CHARS:
        return
      st['count'] += 1
      st['last_len'] = n
      st['last_at'] = time.monotonic()
      st['dirty'] = False
      interim_conn['calls'] += 1
      try:
        translation = await asyncio.wait_for(
          translate_interim(text, translation_language), timeout=_INTERIM_TIMEOUT_SEC)
      except AIBudgetBlocked:
        interim_conn['off'] = True
        logger.info(f'session={session_id} interim translation off: AI daily limit')
        return
      except AIUnavailable:
        interim_conn['pause_until'] = time.monotonic() + 30   # 잔액 소진 — 30초 쉬고 다시(녹음 중 충전되면 돌아온다)
        return
      except asyncio.TimeoutError:
        return
      # 낡은 결과는 버린다 — 그 사이 commit(finalized)됐으면 gen 이 바뀌어 있다.
      if st['gen'] != gen or not translation:
        return
      if ''.join(translation.split()) == ''.join(text.split()):
        return
      try:
        await websocket.send_json({
          'type': 'interim_translation', 'channel_index': ch, 'gen': gen, 'translation': translation,
        })
      except Exception:
        return
      logger.info(f'[QNOTE-INTERIM] session={session_id} ch={ch} gen={gen} n={st["count"]} chars={n}')
    except asyncio.CancelledError:
      raise
    except Exception as e:
      logger.warning(f'interim translate error: {e}')
    finally:
      st['running'] = False
      if st['dirty']:
        st['dirty'] = False
        _maybe_interim_translate(ch)

  # Forward transcripts back to client and accumulate/commit utterances
  async def on_transcript(result: dict):
    try:
      await websocket.send_json(_abs_result(result))
    except Exception:
      return

    ch = result.get('channel_index', 0)

    # Deepgram UtteranceEnd 이벤트 — VAD 가 utterance 종료를 감지한 시점.
    # 누적 버퍼를 commit 한다 (speech_final 누락 상황 안전장치).
    if result.get('type') == 'utterance_end':
      await _commit_pending_utterance(ch)
      return

    # is_final=true 조각은 전부 누적 (speech_final 무관).
    # 이전 버그 재발 방지: speech_final 만 쓰면 문장 앞부분 조각이 drop 된다.
    if result.get('type') == 'transcript' and result.get('is_final'):
      transcript_text = (result.get('transcript') or '').strip()
      if transcript_text:
        buf = pending_buffers.get(ch)
        # 다국어 회의 — 한 발화 행 = 한 언어(Fable §3-2 6). 언어가 바뀌면 쌓인 것을 먼저 저장한다.
        if (n_mode and buf is not None and buf['text_parts'] and buf.get('language')
            and result.get('language') and result.get('language') != buf['language']):
          await _commit_pending_utterance(ch)
          buf = pending_buffers.get(ch)
        if buf is None:
          pending_buffers[ch] = _make_pending()
          pending_buffers[ch]['channel_index'] = ch
          buf = pending_buffers[ch]
        buf['text_parts'].append(transcript_text)
        if buf['start_time'] is None:
          buf['start_time'] = result.get('start')
        if result.get('end') is not None:
          buf['end_time'] = result.get('end')
        if result.get('language') and not buf['language']:
          buf['language'] = result.get('language')
        dg_sp = result.get('deepgram_speaker_id')
        if dg_sp is not None:
          buf['speaker_counts'][dg_sp] = buf['speaker_counts'].get(dg_sp, 0) + 1
        conf = result.get('confidence')
        if conf is not None:
          buf['confidence_sum'] += float(conf)
          buf['confidence_count'] += 1

      # speech_final=true → utterance 경계. 누적된 조각 전체를 단일 row 로 commit.
      if result.get('speech_final'):
        await _commit_pending_utterance(ch)
        return

      # ── 긴 발화 강제 commit (Irene #번역지연 · Fable 판정 2026-08-29) ──────────
      #   문제: 번역 트리거가 **발화 종료 하나뿐**이라, 쉬지 않고 길게 말하면 그동안
      #   상대는 아무것도 못 본다("긴 말 다 할때까지 계속 번역 안나와서 대화가 안돼").
      #   Deepgram 은 500ms 만 쉬어도 speech_final 을 주므로, 문제는 **쉼 없는 장문**이다.
      #
      #   Fable 결정(08-29) — 최종 번역은 commit 을 앞당겨 기존 파이프라인
      #   (insert → finalized → 질문판정 → enrich)이 **한 벌 그대로** 돈다.
      #   ★ 2026-12-08 부분 변경(Irene «번역도 바로 바로 … 조금의 미스는 열어두는 걸로» · Fable DESIGN-READY):
      #     commit 안 한 조각에는 화면 전용 **버리는 임시 번역**을 얹는다(_maybe_interim_translate · 저장 안 함).
      #   ★ 커트는 반드시 is_final 조각 경계에서만 — 조각 중간을 자르면 번역이 망가진다.
      if _should_force_commit(pending_buffers.get(ch)):
        await _commit_pending_utterance(ch)
        return
      # 말하는 중 임시 번역 — commit 하지 않은 is_final 조각에서만(비확정 partial 은 쓰지 않는다).
      _maybe_interim_translate(ch)
      return

    # 그 외 이벤트 (interim transcript, metadata 등) 는 위에서 프론트로 전달만 하고 종료.

  # 비용폭탄 C1 재게이트(2026-07-03) — per-user 동시 STT 스트림 원자적 예약을 Deepgram 연결 "전"에 둔다.
  #   (직전 버전은 491 에서 비권위적 체크만 하고 dg.connect 이후 증가 → N개 동시 연결이 모두 체크를
  #    통과해 Deepgram 스트림을 N개 열고 나서야 거부됐음. 이제 연결 전에 상한을 확정한다.)
  #   체크와 증가 사이 await 없음 → race-safe. main try/finally 가 stream_reserved flag 로 해제.
  _uid_for_stream = user['user_id']
  stream_reserved = False
  if _active_live_streams.get(_uid_for_stream, 0) - reg.evicted_same_user_count(_uid_for_stream) >= MAX_LIVE_STREAMS_PER_USER:
    try:
      await websocket.send_json({'type': 'error', 'message': 'too_many_active_recordings'})
    except Exception:
      pass
    try:
      await websocket.close(code=4029)
    except Exception:
      pass
    return
  # Pipe audio from client to Deepgram
  dg = None  # 연결 전 None → finally 의 dg.close 가드용(연결 실패 시에도 안전)
  # 다국어 회의 병합 상태 — 채널마다 병합기 하나(§3-2 1)
  mergers: dict = {c: Merger(stt_langs) for c in ((0, 1) if is_multichannel else (0,))} if n_mode else {}
  merge_locks: dict = {c: asyncio.Lock() for c in mergers}
  interim_best: dict = {}
  merge_tick_task = None
  bytes_received = 0
  chunks_received = 0
  shadow = None
  window_peak = 0
  heard_sound = False
  silent_warned = False
  last_log_time = asyncio.get_event_loop().time()
  stream_start = last_log_time
  stats = None   # 소리 유입 측정(services/stream_stats) — 채널 수가 정해진 뒤 만든다
  close_code = None
  # 비용폭탄 C1 — 과금 flush 상태. stream_id 는 연결마다 UUID(재연결 시 새 키 → 유실·이중집계 0).
  stream_id = str(uuid.uuid4())
  segment_seq = 0
  flushed_bytes = 0
  last_flush_time = last_log_time
  flush_fail_streak = 0
  FLUSH_INTERVAL_SEC = 300.0  # 5분
  # ★ 2026-12-08 (Fable U1) 잠금 심박은 서버가 한다 — 소리를 받는 동안 5초마다. 화면 심박 타이머·«되찾기» 는 없앴다.
  #   갱신이 0행이면(잠금이 다른 토큰으로 바뀜 = 다른 기기로 옮겨짐) 이 연결을 4009 로 끝낸다.
  last_lock_beat = last_log_time
  lock_lost = False

  async def _lock_beat():
    nonlocal lock_lost
    try:
      async with db_connect() as _db:
        _cur = await _db.execute(
          "UPDATE sessions SET recorder_heartbeat_at = datetime('now') WHERE id = ? AND active_recorder_token = ?",
          (session_id, lock_token),
        )
        await _db.commit()
        if _cur.rowcount == 0:
          lock_lost = True
    except Exception as _e:
      logger.warning(f'session={session_id} lock beat failed: {_e}')

  quota_warned = False

  async def _quota_ok():
    """예고·유예를 띄운 뒤 다른 사람이 승인해 풀렸다 — 화면의 «곧 멈춰요» 를 걷는다(한 번만)."""
    nonlocal quota_warned
    if not quota_warned:
      return
    quota_warned = False
    try:
      await websocket.send_json({'type': 'quota_ok'})
    except Exception:
      pass

  async def _warn_quota(q) -> bool:
    """남은 시간이 15분 아래면 화면에 «N분 뒤 AI 받아쓰기가 멈춰요» — 갑자기 꺼지지 않게(2026-12-23 Irene). 경고 구간이면 True."""
    nonlocal quota_warned
    if _is_customer_limit(q):
      quota_warned = True
      # 다 썼지만 하던 녹음은 30분 이어 준다 — 끝나는 시각에 아래 루프가 멈춘다
      try:
        await websocket.send_json({'type': 'quota_warning', 'grace': True, 'member': q.get('reason') == 'member_cap_exceeded',
                                   'remaining_seconds': int(quota_grace.begin(session_id))})
      except Exception:
        pass
      return True
    if q is not None and q.get('ok'):
      quota_grace.clear(session_id)   # 승인·새 달로 풀렸다
    left = (q or {}).get('remaining_seconds')
    if left is None:
      if q is not None and q.get('ok'):
        await _quota_ok()   # 한도 없는 플랜으로 바뀜
      return False
    # 한도는 채널·언어 수만큼 빨리 닳는다 — 사람에게는 실제 시계로 말한다
    wall = float(left) / billed_seconds(BYTES_PER_SEC_PER_CHANNEL * (2 if is_multichannel else 1), is_multichannel, stream_count)
    if wall > 900:
      await _quota_ok()
      return False
    quota_warned = True
    try:
      await websocket.send_json({'type': 'quota_warning', 'member': q.get('scope') == 'member', 'remaining_seconds': int(wall)})
    except Exception:
      pass
    return True

  async def _do_flush(seq: int, delta_bytes: int, secs: int):
    """usage 세그먼트 기록(비차단). 성공 시에만 flushed_bytes/seq 전진 → 실패 시 다음 flush 가
       같은 seq 로 더 큰 delta 재전송(멱등키가 중복 흡수, 유실 0). 성공 후 한도 재검사 → 넘었으면 유예 시작."""
    nonlocal flushed_bytes, segment_seq, flush_fail_streak, FLUSH_INTERVAL_SEC
    okf = await record_usage(stream_id, seq, session_id, session_business_id, user['user_id'], secs, is_multichannel,
                             stream_count, int(round(stt_seconds(delta_bytes, is_multichannel, stream_count))))
    if okf:
      flushed_bytes += delta_bytes
      segment_seq = seq + 1
      flush_fail_streak = 0
      q = await check_quota(session_business_id, seconds=1, user_id=user['user_id'])
      # ★ 고객 한도일 때만 유예·멈춤으로 간다(_is_customer_limit). 우리 쪽 추정 잔액(platform_credit_exhausted)으로 도는 녹음을 끊고 «한도 초과» 라고
      #   말하면 우리 문제를 고객에게 결제하라는 셈이다 — 진짜 소진이면 Deepgram 이 직접 거절한다(2026-12-23 Fable).
      if await _warn_quota(q):
        FLUSH_INTERVAL_SEC = 60.0   # 끝이 가까우면 1분마다 — 남은 시간이 맞고, 넘겨 쓰는 몫이 1분을 안 넘는다
    else:
      flush_fail_streak += 1
      logger.error(f'[billing] usage flush failed session={session_id} seq={seq} streak={flush_fail_streak}')
      if flush_fail_streak >= 3:
        asyncio.create_task(alert_flush_failure(
          user['user_id'], session_business_id, f'session {session_id} flush x{flush_fail_streak}'))
  # 비용폭탄 C1 재게이트(2026-07-03) — 예약 증가 + Deepgram 연결 + 오디오 루프를 하나의 try 로 감싼다.
  #   위 >=MAX 체크와 아래 첫 증가(atomic increment) 사이엔 await 없음. 이 try 의 finally 가
  #   return·Exception·BaseException(CancelledError) 어디로 빠지든 예약분을 정확히 1회 해제 →
  #   연결(await dg.connect()) 도중 취소돼도 카운터 누수(영구 too_many_active_recordings 잠금) 없음.
  try:
    _active_live_streams[_uid_for_stream] = _active_live_streams.get(_uid_for_stream, 0) + 1
    stream_reserved = True
    # 이 노트의 녹음 스트림으로 등록 — 보는 기기에 «녹음 중 · 어느 기기» 를 알린다(Fable U1·U2)
    reg.register(session_id, raw_ws, lock_token, int(user['user_id']), rec_device_kind, rec_platform, rec_started_at)
    registered = True

    # 녹음 중 설정 다시 읽기 — 화면 신호(settings:reload)와 저장한 라우트(reg.request_reload)가 같은 함수를 부른다.
    #   2026-12-08 (Irene «녹음 중 설정을 바꾸면 적용이 안 되고 … 다시 시작하게 안내»)
    #   지금 연결에서 바로 바꿀 수 있는 것: 번역 · 언어 거름 · 회의 맥락(목적·참석자·자료) · 뒤처리 교정 어휘.
    #   Deepgram 연결에 박힌 것(받아쓰기 언어 · 어휘)은 새 연결이어야 먹는다 → needs_restart 로 화면에 알린다.
    stream_keywords = sorted(session_keywords)   # 이 연결이 열릴 때의 어휘 — session_keywords 는 다시 읽으며 바뀐다

    async def _reload_settings():
      nonlocal translate_enabled, translation_language, allowed_languages, meeting_context, session_keywords
      if shadow:
        shadow.recheck()   # 녹음 중에 비교를 껐거나 고객이 붙었으면 끊는다
      try:
        async with db_connect() as _db:
          _db.row_factory = aiosqlite.Row
          _cur = await _db.execute(
            'SELECT translate_enabled, translation_language, meeting_languages, brief, participants, '
            'pasted_context, keywords FROM sessions WHERE id = ?',
            (session_id,)
          )
          _row = await _cur.fetchone()
        if not _row:
          return
        translate_enabled = bool(_row['translate_enabled'])
        translation_language = _row['translation_language'] or None
        allowed_languages = _parse_allowed_languages(_row['meeting_languages'])
        meeting_context = _build_meeting_context(_row)
        session_keywords = _parse_keywords(_row['keywords'])
        _new_lang = _resolve_deepgram_language(_row['meeting_languages'])
        # 언어별 스트림(다국어 회의)은 언어 묶음이 바뀌어도 새 연결이어야 한다 — multi 끼리 같아 보이는 것을 막는다(Fable 비차단 3)
        _new_stt = _resolve_stt_languages(_row['meeting_languages'], session_business_id)
        _kw_changed = sorted(session_keywords) != stream_keywords
        _needs_restart = (_new_lang != dg_language) or (_new_stt != stt_langs) or _kw_changed
        logger.info(f'session={session_id} settings reloaded: '
                    f'translate={translate_enabled} to={translation_language} '
                    f'lang={dg_language}->{_new_lang} kw_changed={_kw_changed} '
                    f'needs_restart={_needs_restart}')
        await websocket.send_json({'type': 'settings_reloaded', 'needs_restart': _needs_restart})
      except Exception as _e:
        logger.warning(f'settings reload failed: {_e}')

    reg.set_reload(session_id, raw_ws, _reload_settings)

    # Connect to Deepgram with keyword boosting → 실패 시 키워드 없이 재시도.
    #   2026-12-08 — 연결은 DgLink 가 쥔다: Deepgram 쪽이 끊기면(2중언어 회의에서 «다 멈춰버려») 다시 잇는다.
    #   처음 연결과 재연결이 같은 _dg_factory 를 쓴다. 새 연결은 시간을 0 부터 세므로 offset 을 더해 넘긴다.
    _dg_kw = [dg_keywords]

    async def _dg_factory(time_offset: float, on_closed):
      async def _ot(result: dict):
        if time_offset and result.get('type') == 'transcript':
          if result.get('start') is not None:
            result['start'] = float(result['start']) + time_offset
          if result.get('end') is not None:
            result['end'] = float(result['end']) + time_offset
        await on_transcript(result)
      s1 = DeepgramSession(language=dg_language, on_transcript=_ot, keywords=_dg_kw[0],
                           multichannel=is_multichannel, on_closed=on_closed)
      try:
        await s1.connect()
        return s1
      except Exception as e:
        if not _dg_kw[0]:
          raise
        logger.warning(f'Deepgram connect failed with keywords ({len(_dg_kw[0])}), retrying without: {e}')
        _dg_kw[0] = []
        s2 = DeepgramSession(language=dg_language, on_transcript=_ot, keywords=[],
                             multichannel=is_multichannel, on_closed=on_closed)
        await s2.connect()
        return s2

    # ── 다국어 회의: 언어별 스트림 → 병합기 → 기존 on_transcript 한 벌 (docs/QNOTE_MULTILANG_MEETING.md §3-2) ──
    def _ns_speaker(sp, idx: int):
      return None if sp is None else int(sp) + _SPEAKER_NS * idx

    def _lang_factory(lang: str, idx: int):
      async def _factory(time_offset: float, on_closed):
        async def _ot(result: dict):
          if time_offset and result.get('type') == 'transcript':
            for _k in ('start', 'end'):
              if result.get(_k) is not None:
                result[_k] = float(result[_k]) + time_offset
            for _w in result.get('words') or []:
              _w['start'] = float(_w['start']) + time_offset
              _w['end'] = float(_w['end']) + time_offset
          await _on_lang_result(lang, idx, result)
        try:
          s1 = DeepgramSession(language=lang, on_transcript=_ot, keywords=_dg_kw[0],
                               multichannel=is_multichannel, on_closed=on_closed, emit_words=True)
          await s1.connect()
          return s1
        except Exception as e:
          if not _dg_kw[0]:
            raise
          logger.warning(f'Deepgram ({lang}) connect failed with keywords ({len(_dg_kw[0])}), retrying without: {e}')
          _dg_kw[0] = []
          s2 = DeepgramSession(language=lang, on_transcript=_ot, keywords=[],
                               multichannel=is_multichannel, on_closed=on_closed, emit_words=True)
          await s2.connect()
          return s2
      return _factory

    def _frag_result(ch: int, f) -> dict:
      text = f.orig_text or postprocess_transcript(' '.join(w.text for w in f.words), f.lang)
      confs = [w.confidence for w in f.words]
      return {
        'type': 'transcript', 'transcript': text, 'is_final': True, 'speech_final': f.speech_final,
        'confidence': (sum(confs) / len(confs)) if confs else 0, 'start': f.start, 'end': f.end,
        'language': f.lang, 'deepgram_speaker_id': f.dg_speaker, 'channel_index': ch,
      }

    async def _merge_emit(ch: int, flush: bool = False):
      m = mergers.get(ch)
      if m is None:
        return
      async with merge_locks[ch]:
        for _l in stt_langs:
          m.set_alive(_l, not dg.reconnecting_of(_l))
        frags = m.flush() if flush else m.ready(asyncio.get_event_loop().time())
        if m.dropped:
          # 진 조각 기록(§3-2 규칙 5) — 글은 남기지 않는다(언어·길이·신뢰도만). 찍고 비워 긴 녹음에서 쌓이지 않게.
          logger.info(f'[stt_merge] session={session_id} ch={ch} dropped={m.dropped[:20]} n={len(m.dropped)}')
          m.dropped.clear()
        for f in frags:
          await on_transcript(_frag_result(ch, f))

    async def _merge_flush_all():
      for _ch in list(mergers.keys()):
        await _merge_emit(_ch, flush=True)

    async def _on_lang_result(lang: str, idx: int, result: dict):
      typ = result.get('type')
      ch = result.get('channel_index', 0)
      now = asyncio.get_event_loop().time()
      if typ == 'utterance_end':
        await _merge_emit(ch)
        buf = pending_buffers.get(ch)
        if buf and buf['text_parts'] and buf.get('language') == lang:
          await on_transcript({'type': 'utterance_end', 'channel_index': ch})
        return
      if typ != 'transcript':
        return
      result['deepgram_speaker_id'] = _ns_speaker(result.get('deepgram_speaker_id'), idx)
      if not result.get('is_final'):
        # 말하는 중 글자 — 채널마다 최근 1초 안에 신뢰도가 가장 높은 스트림 것만 화면에(§3-2 8).
        best = interim_best.setdefault(ch, {})
        best[lang] = (now, float(result.get('confidence') or 0))
        live_b = [(v[1], l) for l, v in best.items() if now - v[0] <= 1.0]
        if live_b and max(live_b)[1] == lang:
          result.pop('words', None)
          try:
            await websocket.send_json(_abs_result(result))
          except Exception:
            pass
        return
      m = mergers.get(ch)
      if m is None:
        return
      words = [Word(w['text'], w['start'], w['end'], w['confidence']) for w in (result.get('words') or [])]
      m.feed(lang, float(result.get('start') or 0), float(result.get('end') or 0), words, now,
             bool(result.get('speech_final')), result.get('deepgram_speaker_id'), result.get('transcript') or None)
      await _merge_emit(ch)

    async def _merge_tick():
      # 다른 스트림이 조용해도 보류 한도(1.2초)가 지나면 판정되게 — 0.3초마다
      try:
        while True:
          await asyncio.sleep(0.3)
          for _ch in list(mergers.keys()):
            await _merge_emit(_ch)
      except asyncio.CancelledError:
        pass
      except Exception as e:
        logger.warning(f'merge tick error: {e}')

    async def _dg_notify(code: str):
      try:
        if code == 'stt_disconnected':
          await websocket.send_json({'type': 'error', 'message': 'stt_disconnected'})
        else:
          await websocket.send_json({'type': 'warning', 'code': code})
      except Exception:
        pass

    async def _dg_before_reconnect():
      # 끊기기 전까지 쌓인 조각은 먼저 저장(새 연결의 조각과 섞이지 않게)
      if n_mode:
        await _merge_flush_all()
      for _ch in list(pending_buffers.keys()):
        await _commit_pending_utterance(_ch)

    _bps = 32000 * (2 if is_multichannel else 1)
    if n_mode:
      dg = MultiLink({
        _l: DgLink(_lang_factory(_l, _i), _bps, _dg_notify, _dg_before_reconnect)
        for _i, _l in enumerate(stt_langs)
      })
      logger.info(f'WS live: connecting Deepgram langs={stt_langs} (per-language streams) multichannel={is_multichannel} keywords={len(dg_keywords)}')
    else:
      dg = DgLink(_dg_factory, _bps, _dg_notify, _dg_before_reconnect)
      logger.info(f'WS live: connecting Deepgram lang={dg_language} multichannel={is_multichannel} keywords={len(dg_keywords)}')
    try:
      await dg.start()
      logger.info(f'WS live: Deepgram connected OK session={session_id}')
      if n_mode:
        merge_tick_task = asyncio.create_task(_merge_tick())
    except Exception as e2:
      logger.error(f'Failed to connect to Deepgram (retry without keywords): {e2}')
      from services.ai_outage import classify as _outage_kind
      _ours = _outage_kind('deepgram', e2) is not None
      try:
        # 우리 쪽 문제(받아쓰기 잔액·키)면 날 것의 오류 대신 그 까닭 — 다시 이어도 같은 답이라 재시도하지 않는 코드로 닫는다
        await websocket.send_json({'type': 'error', 'message': 'platform_credit_exhausted' if _ours else f'STT connection failed: {str(e2)}'})
      except Exception:
        pass
      try:
        await websocket.close(code=4032 if _ours else 1011)
      except Exception:
        pass
      return  # finally 가 예약분 해제 + dg.close 가드 수행 (별도 인라인 해제 불필요)

    # 앞 연결까지 녹음한 초 — 소리를 받기 전에 정한다. DB 값은 q-note 가 다시 켜져 메모리가 비었을 때의 받침.
    async with db_connect() as _dbt:
      _row = await (await _dbt.execute('SELECT MAX(end_time) FROM utterances WHERE session_id = ?', (session_id,))).fetchone()
    time_base = max(reg.audio_so_far(session_id), float((_row and _row[0]) or 0.0))
    shadow = stt_shadow.open_tap(session_id, session_business_id, user['user_id'], stt_langs or [dg_language], is_multichannel)

    stats = StreamStats(asyncio.get_event_loop().time(), 32000 * (2 if is_multichannel else 1), SILENT_PEAK)
    # 'ready' 는 예약·연결 확정 후 최초 신호 — 이 try 안이라 전송 중 클라이언트 이탈도 finally 가 커버.
    await websocket.send_json({'type': 'ready', 'language': dg_language})
    if await _warn_quota(_quota):
      FLUSH_INTERVAL_SEC = 60.0
    while True:
      # 비용폭탄 C1 — 월 한도를 넘긴 뒤 유예 30분이 끝났다. 마지막 1분 사이 승인됐을 수 있어 한 번 더 묻는다.
      if quota_grace.active(session_id) and quota_grace.left(session_id) <= 0:
        _q = await check_quota(session_business_id, seconds=1, user_id=user['user_id'])
        if _q is not None and _q.get('ok'):
          await _warn_quota(_q)   # 유예를 지우고 화면의 안내도 걷는다
          continue
        try:
          await websocket.send_json({'type': 'error', 'message': 'member_cap_exceeded' if (_q or {}).get('reason') == 'member_cap_exceeded' else 'qnote_quota_exceeded'})
          # 번호 없이 끊으면 화면이 «연결이 끊겨 녹음이 멈췄어요» 로 덮어쓴다 — 한도로 멈춘 것을 말해야 한다(2026-12-23)
          await websocket.close(code=4030)
        except Exception:
          pass
        break
      # Deepgram 재연결을 끝내 못 했다 — 화면엔 이미 stt_disconnected 를 보냈다. 닫으면 화면이 paused 로 간다.
      if dg.failed:
        break

      message = await websocket.receive()

      if message.get('type') == 'websocket.disconnect':
        close_code = message.get('code')
        break

      if 'bytes' in message and message['bytes'] is not None:
        chunk = message['bytes']
        bytes_received += len(chunk)
        chunks_received += 1
        # 5초마다 오디오 유입량 로깅 (디버깅용, 매 청크 로깅하면 시끄러움)
        now = asyncio.get_event_loop().time()
        if lock_token:
          if lock_lost:
            logger.info(f'session={session_id} lock moved to another device → closing 4009')
            try:
              await websocket.send_json({'type': 'error', 'message': 'recorder_moved'})
              await raw_ws.close(code=reg.CLOSE_MOVED)
            except Exception:
              pass
            break
          if now - last_lock_beat >= 5.0:
            last_lock_beat = now
            asyncio.create_task(_lock_beat())
        # 비용폭탄 C1 — 세션 최장시간 캡. 초과 시 경고 후 종료(무한 스트리밍 과금 차단).
        if now - stream_start > MAX_LIVE_SESSION_SECONDS:
          try:
            await websocket.send_json({'type': 'error', 'message': 'session_time_limit'})
          except Exception:
            pass
          break
        # ★ 2026-10-04 — 소리 크기(peak)를 같이 잰다. 운영 세션 56: 40초 분량이 다 왔는데 인식 0문장이었다 —
        #   바이트만 세서는 «무음이 왔다» 와 «말이 왔다» 를 가를 수 없었다.
        try:
          _pk = int(np.abs(np.frombuffer(chunk[: len(chunk) - (len(chunk) % 2)], dtype='<i2')).max()) if len(chunk) >= 2 else 0
        except Exception:
          _pk = 0
        if _pk > window_peak:
          window_peak = _pk
        if _pk > SILENT_PEAK:
          heard_sound = True
        # 처음 8초 동안 소리가 한 번도 안 들어오면 화면에 알린다(한 번만) — 마이크 권한·선택·음소거 문제를 «녹음 중» 으로 숨기지 않는다
        # ★ 2026-10-05 — 8초는 **받은 오디오 길이**로 잰다(벽시계가 아니다). 연결 직후 오디오가 늦게 흘러
        #   들어오면(마이크 기동·네트워크) 벽시계로는 소리를 8초어치 받기도 전에 «무음» 이 뜬다.
        #   (일시정지 → 재개는 연결을 새로 맺으므로 stream_start 가 이미 새로 잡힌다.)
        _audio_sec = bytes_received / (32000 * (2 if is_multichannel else 1))
        reg.note_audio(session_id, time_base + _audio_sec)
        if stats.chunk(len(chunk), _pk, now):
          # 연속 10분 무음 — 화면이 꺼진 채 주머니에서 계속 도는 기록을 화면 엔진이 멈춘다(보이는 화면은 그대로)
          try:
            await websocket.send_json({'type': 'warning', 'code': 'long_silence'})
          except Exception:
            pass
        if not heard_sound and not silent_warned and _audio_sec >= SILENT_WARN_SEC:
          silent_warned = True
          logger.info(f'session={session_id} audio: silent input for {SILENT_WARN_SEC}s (peak<={SILENT_PEAK})')
          try:
            await websocket.send_json({'type': 'warning', 'code': 'silent_input'})
          except Exception:
            pass
        if now - last_log_time >= 5.0:
          logger.info(
            f'session={session_id} audio: chunks={chunks_received} '
            f'bytes={bytes_received} (~{bytes_received / 32000:.1f}s mono16k) peak={window_peak}'
          )
          last_log_time = now
          window_peak = 0
        # 비용폭탄 C1 — 5분마다 usage flush (비차단 create_task, 오디오 파이프 정지 방지).
        if now - last_flush_time >= FLUSH_INTERVAL_SEC:
          _delta = bytes_received - flushed_bytes
          if _delta > 0:
            _secs = int(round(billed_seconds(_delta, is_multichannel, stream_count)))
            asyncio.create_task(_do_flush(segment_seq, _delta, _secs))
          last_flush_time = now
        if is_multichannel and len(chunk) >= 4:
          # 인터리브 스테레오(L=마이크=나, R=탭=상대) → 채널별 모노
          _st = np.frombuffer(chunk[: len(chunk) - (len(chunk) % 4)], dtype='<i2')
          audio_buf.append(_st[0::2].tobytes())
          remote_buf.append(_st[1::2].tobytes())
        else:
          audio_buf.append(chunk)
        await dg.send(chunk)
        if shadow:
          shadow.offer(chunk)   # 받아쓰기 비교(services/stt_shadow) — 기다리지 않는다
      elif 'text' in message and message['text'] is not None:
        try:
          control = json.loads(message['text'])
          if control.get('action') == 'stop':
            break
          # #241 — 회의 중 번역 설정을 바꾸면 클라이언트가 이 신호를 보낸다.
          #   설정은 연결 시 1회 캐시라 이게 없으면 "켰는데 안 나온다" 가 된다.
          if control.get('action') == 'settings:reload':
            await _reload_settings()
          # 화면이 꺼짐·앱 내림·돌아옴 — 측정에만 쓴다(판정·과금에 안 씀)
          if control.get('action') == 'client_state':
            stats.client_state(control, asyncio.get_event_loop().time())
        except json.JSONDecodeError:
          pass
  except WebSocketDisconnect:
    logger.info(f'Client disconnected from session {session_id} (received {bytes_received} bytes)')
  except Exception as e:
    logger.error(f'WS error: {e}')
  finally:
    if stats is not None:
      logger.info(f'session={session_id} {stats.summary(asyncio.get_event_loop().time())} '
                  f'platform={rec_platform or "-"} device_kind={rec_device_kind or "-"} close={close_code}')
    # 등록부에서 빼고(내가 지금 주인일 때만) 내 토큰이면 잠금을 반납한다 — 화면이 반납을 못 하고 사라져도(앱 종료·망 끊김) 풀린다.
    _was_owner = reg.unregister(session_id, raw_ws) if registered else True
    if lock_token and _was_owner:
      try:
        async with db_connect() as _dbr:
          await _dbr.execute(
            "UPDATE sessions SET active_recorder_token = NULL, recorder_heartbeat_at = NULL "
            "WHERE id = ? AND active_recorder_token = ?",
            (session_id, lock_token),
          )
          await _dbr.commit()
      except Exception as _e:
        logger.warning(f'session={session_id} lock release on close failed: {_e}')
    # 비용폭탄 C1 — 예약한 경우에만 동시성 카운트 해제(예약 실패/거부 시 오차감·음수 방지).
    if stream_reserved:
      try:
        _active_live_streams[_uid_for_stream] = max(0, _active_live_streams.get(_uid_for_stream, 1) - 1)
        if _active_live_streams.get(_uid_for_stream, 0) == 0:
          _active_live_streams.pop(_uid_for_stream, None)
      except Exception:
        pass
    # 비용폭탄 C1 — 종료 시 잔여 사용량 최종 flush (await, 유실 방지). 예약된 스트림만.
    if stream_reserved and session_business_id is not None:
      try:
        _remaining = bytes_received - flushed_bytes
        if _remaining > 0:
          _fsecs = int(round(billed_seconds(_remaining, is_multichannel, stream_count)))
          _okf = await record_usage(
            stream_id, segment_seq, session_id, session_business_id,
            user['user_id'], _fsecs, is_multichannel,
            stream_count, int(round(stt_seconds(_remaining, is_multichannel, stream_count))))
          if not _okf:
            logger.error(f'[billing] FINAL flush failed session={session_id} seq={segment_seq} bytes={_remaining}')
      except Exception as _e:
        logger.error(f'[billing] final flush error: {_e}')
    # 말하는 중 임시 번역 태스크 정리(연결이 닫혔으니 보낼 곳이 없다)
    for _t in list(interim_conn['tasks']):
      _t.cancel()
    # 다국어 회의 — 병합기에 남은 조각부터 내보낸다(버퍼 flush 보다 먼저)
    if merge_tick_task is not None:
      merge_tick_task.cancel()
    if n_mode:
      try:
        await _merge_flush_all()
      except Exception as e:
        logger.warning(f'final merge flush failed: {e}')
    # WS 종료 시 모든 채널 버퍼 강제 flush — 사용자가 문장 중간에 일시중지/종료한 경우 drop 방지
    for ch_key in list(pending_buffers.keys()):
      try:
        await _commit_pending_utterance(ch_key)
      except Exception as e:
        logger.warning(f'final flush ch={ch_key} failed: {e}')

    # dg 는 연결 실패 시 연결 안 된 채로, 혹은 예약 직후 연결 전 취소 시 None 일 수 있음 → 가드.
    if dg is not None:
      try:
        await dg.close()
      except Exception:
        pass
    # WS 종료 시 상태 전이: recording → paused (pause/중단/탭닫힘 어떤 경우든 재개 가능 상태로).
    # completed 는 명시적 PUT status='completed' 로만 전이 → 여기서 건드리지 않음.
    # 이로써 사용자가 녹음 중 브라우저를 닫거나 네트워크가 끊겨도 다음 접속 시 올바른 상태 복원.
    try:
      async with db_connect() as dbx:
        await dbx.execute(
          """UPDATE sessions
             SET status = CASE WHEN status = 'recording' THEN 'paused' ELSE status END,
                 updated_at = datetime('now')
             WHERE id = ?""",
          (session_id,),
        )
        await dbx.commit()
    except Exception as e:
      logger.warning(f'status transition on WS close failed: {e}')

    # 회의 종료 시점에 수집한 화자별 최종 오디오로 임베딩 생성 후 캐싱
    # (배치 클러스터링 함수가 이 캐시를 사용)
    try:
      from services.speaker_clustering import persist_speaker_embeddings
      await persist_speaker_embeddings(session_id, speaker_collector)
    except Exception as e:
      logger.warning(f'persist_speaker_embeddings failed: {e}')

    # 개인정보 가드: 회의 종료 시 모든 PCM 버퍼 즉시 drop (D-5)
    audio_buf.clear()
    speaker_collector.clear()
    remote_buf.clear()
    remote_collector.clear()

    try:
      await websocket.close()
    except Exception:
      pass
    if shadow:
      await shadow.close()   # 맨 끝 — 제품 쪽 마무리가 모두 끝난 뒤(길어도 3초)


# ─────────────────────────────────────────────────────────
# 보는 기기 — 같은 노트를 다른 기기에서 녹음하는 동안 받아쓰기를 실시간으로 본다
# (2026-12-08 · Fable 설계 U2 · docs/QNOTE_MULTIDEVICE_RECORDING_DESIGN.md)
#   생성자 본인만(공개 범위로 읽는 사람도 4003) · Deepgram·과금 없음 · 녹음 동시 상한(2)에 안 센다 · 사용자당 3개.
#   넘기는 사건은 live_registry.WATCH_EVENTS 화이트리스트뿐.
# ─────────────────────────────────────────────────────────
@router.websocket('/ws/watch')
async def websocket_watch(websocket: WebSocket, session_id: int = Query(...)):
  await websocket.accept()
  try:
    user = await ws_authenticate(websocket)
  except Exception as e:
    logger.warning(f'WS watch auth failed: {e}')
    return
  uid = int(user['user_id'])
  try:
    async with db_connect() as db:
      db.row_factory = aiosqlite.Row
      cur = await db.execute('SELECT id, user_id FROM sessions WHERE id = ?', (session_id,))
      row = await cur.fetchone()
  except Exception as e:
    logger.error(f'WS watch session check failed: {e}')
    try:
      await websocket.close(code=1011)
    except Exception:
      pass
    return
  if not row or int(row['user_id']) != uid:
    try:
      await websocket.close(code=4003)
    except Exception:
      pass
    return
  q = reg.add_watcher(session_id, uid)
  if q is None:
    try:
      await websocket.close(code=4029)
    except Exception:
      pass
    return
  logger.info(f'WS watch: session={session_id} user={uid} watchers={reg.watcher_count(session_id)}')

  async def _pump():
    while True:
      item = await q.get()
      await websocket.send_json(item)

  pump = asyncio.create_task(_pump())
  try:
    # 처음 상태 — 지금 녹음 중인 기기
    r = reg.recorders.get(session_id)
    await websocket.send_json({
      'type': 'recorder_state', 'recording': bool(r),
      'device_kind': r['device_kind'] if r else None,
      'platform': r['platform'] if r else None,
      'started_at': r['started_at'] if r else None,
    })
    while True:
      msg = await websocket.receive()
      if msg.get('type') == 'websocket.disconnect':
        break
  except WebSocketDisconnect:
    pass
  except Exception as e:
    logger.warning(f'WS watch error: {e}')
  finally:
    pump.cancel()
    reg.remove_watcher(session_id, uid, q)


@router.get('/api/live/multilang')
async def live_multilang(business_id: int, user: dict = Depends(get_current_user)):
  """설정 창이 언어 칩을 2개까지 열지 — 서버 받아쓰기와 같은 판정(services/multilang_gate)."""
  return {'success': True, 'data': {'enabled': multilang_enabled(business_id)}}


@router.get('/api/live/stt-shadow')
async def live_stt_shadow(business_id: int, user: dict = Depends(get_current_user)):
  """설정 창에 «받아쓰기 비교» 스위치를 보일지 — 서버의 문(services/stt_shadow)과 같은 판정."""
  return {'success': True, 'data': {'enabled': stt_shadow.workspace_open(business_id)}}
