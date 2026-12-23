"""
번역이 빠진 발화를 찾고 다시 채운다 (2026-12-23 · 운영에서 AI 잔액이 바닥난 동안 회의 번역이 조용히 비었다).

«빠졌다» 의 판정은 missing_ids 한 곳 — 세션 응답(untranslated_ids)·[다시 번역]·녹음 중 자동 채우기가 같이 쓴다.
"""
import asyncio
import json
import logging

import aiosqlite

from services.database import connect as db_connect
from services.llm_service import translate_and_detect_question

logger = logging.getLogger('q-note.retranslate')

_CONCURRENCY = 4
# 아직 처리 중일 수 있는 줄(translated_text NULL)은 이 시간이 지나야 «빠졌다» 로 본다 — OpenAI 30초 × 재시도보다 길게.
_IN_FLIGHT_SEC = 150
_running: set[int] = set()


def _meeting_languages(session) -> list[str]:
  try:
    v = json.loads(session['meeting_languages'] or '[]')
    return [str(x) for x in v if x] if isinstance(v, list) else []
  except (TypeError, ValueError):
    return []


def _wants(session) -> bool:
  from services.answer_service import wants_translation
  langs = _meeting_languages(session)
  return wants_translation(bool(session['translate_enabled']), session['translation_language'],
                           langs[0] if len(langs) == 1 else None)


async def missing_ids(db, session, failed=()) -> list[int]:
  """번역이 켜져 있는데 번역이 없는 줄.
  ① 실패 표지('error') ② 처리되지 못한 줄(NULL, 충분히 지남) ③ 번역 대상 언어인데 빈 줄(번역을 나중에 켠 노트 포함).
  목적 언어로 말한 줄·회의 언어 밖 줄은 원래 번역하지 않는다 — 빠진 것이 아니다.
  failed = 실패한 것을 이미 아는 줄 — «아직 처리 중일 수 있다» 로 미루지 않는다(녹음 중 자동 채우기)."""
  if not _wants(session):
    return []
  target = session['translation_language']
  langs = _meeting_languages(session)
  cur = await db.execute(
    f"""SELECT id, original_language, translated_text IS NULL AS unprocessed,
               created_at > datetime('now', '-{_IN_FLIGHT_SEC} seconds') AS fresh
        FROM utterances
        WHERE session_id = ? AND TRIM(COALESCE(original_text, '')) != '' AND TRIM(COALESCE(translated_text, '')) = ''
        ORDER BY id""",
    (session['id'],))
  out = []
  for uid, lang, unprocessed, fresh in await cur.fetchall():
    if lang == 'error':
      out.append(uid)
    elif unprocessed and fresh and uid not in failed:
      continue
    elif lang and (lang == target or (langs and lang not in langs and lang not in ('unknown', 'mixed', 'multi'))):
      continue
    else:
      out.append(uid)
  return out


async def retranslate_session(session_id: int, limit: int = 40, on_row=None, failed=()) -> dict:
  """빠진 줄을 다시 정제·번역해 저장한다. 질문 표시·답은 건드리지 않는다.
  Returns {rows, done, remaining, reason} — reason 은 AI 를 쓸 수 없어 멈췄으면 'ai_unavailable', 같은 노트를 이미 채우는 중이면 'busy'."""
  if session_id in _running:
    return {'rows': [], 'done': 0, 'remaining': 0, 'reason': 'busy'}
  _running.add(session_id)
  try:
    async with db_connect() as db:
      db.row_factory = aiosqlite.Row
      session = await (await db.execute('SELECT * FROM sessions WHERE id = ?', (session_id,))).fetchone()
      ids = await missing_ids(db, session, failed) if session else []
      todo = []
      for uid in ids[:limit]:
        r = await (await db.execute(
          'SELECT id, original_text, original_language, is_question FROM utterances WHERE id = ?', (uid,))).fetchone()
        if r:
          todo.append(r)
    if not todo:
      return {'rows': [], 'done': 0, 'remaining': 0, 'reason': None}

    target = session['translation_language']
    langs = _meeting_languages(session)
    try:
      vocabulary = json.loads(session['keywords'] or '[]')
    except (TypeError, ValueError):
      vocabulary = []
    sem = asyncio.Semaphore(_CONCURRENCY)
    state = {'reason': None}
    rows: list[dict] = []

    async def one(r):
      async with sem:
        if state['reason']:
          return
        known = r['original_language'] if r['original_language'] not in (None, '', 'error', 'unknown', 'mixed', 'multi') else None
        res = await translate_and_detect_question(
          r['original_text'], language=known or (langs[0] if len(langs) == 1 else None),
          vocabulary=vocabulary if isinstance(vocabulary, list) else None,
          translate=True, translate_to=target)
        if res.get('error'):
          if res.get('error_kind') == 'ai_unavailable':
            state['reason'] = 'ai_unavailable'
          return
        lang = known or res.get('detected_language') or 'unknown'
        out_of_scope = bool(langs and lang not in langs and lang not in ('unknown', 'mixed'))
        translation = '' if (lang == target or out_of_scope) else res['translation']
        async with db_connect() as db:
          await db.execute(
            'UPDATE utterances SET original_text = ?, translated_text = ?, original_language = ? WHERE id = ?',
            (res['formatted_original'], translation, lang, r['id']))
          await db.commit()
        row = {
          'utterance_id': r['id'], 'formatted_original': res['formatted_original'], 'translation': translation,
          'is_question': bool(r['is_question']), 'detected_language': lang, 'out_of_scope': out_of_scope,
        }
        rows.append(row)
        if on_row:
          await on_row(row)

    await asyncio.gather(*(one(r) for r in todo))
    return {'rows': rows, 'done': len(rows), 'remaining': len(ids) - len(rows), 'reason': state['reason']}
  finally:
    _running.discard(session_id)
