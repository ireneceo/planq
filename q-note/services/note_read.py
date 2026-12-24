"""노트 한 건을 AI 에게 보여 줄 글로 — 내부 문 두 곳(sessions.py internal/read · internal/cue-context)이 같이 쓴다.

2026-12-24 Irene «다른 궁금증으로 Cue에게 묻기로 통합질문도 되어야 할 것 같아» · Fable DESIGN-READY (docs/QNOTE_NOTE_ASK_DESIGN.md «Cue 로 이어 묻기»).
- 읽어도 되는지는 여기서 판정하지 않는다 — 부르는 쪽(sessions.py)이 session_read_allowed 를 먼저 지난다.
- 자료·등록 답·적은 글은 **생성자 본인에게만**. «내 질문»(note_asks)은 누구에게도 싣지 않는다.
"""
import asyncio
import json
import logging

import aiosqlite

from services.database import connect as db_connect
from services.note_ask import _labels, build_transcript, parse_participants
from services.note_material import _load_docs, _load_registered, note_text_of
from services.note_summary import brief_fresh

logger = logging.getLogger('q-note.read')

ALL_CHARS = 10**9
CUE_TRANSCRIPT_MAX = 16_000          # 요약이 없을 때(녹음 중 등)
CUE_TRANSCRIPT_MAX_SUMMED = 8_000    # 요약이 있으면 최근 쪽만
CUE_SUMMARY_MAX = 4_000
CUE_BODY_MAX = 16_000
CUE_MATERIAL_MAX = 6_000
CUE_DOC_CHUNKS = 4
MATERIAL_TIMEOUT_S = 1.5             # 임베딩이 늦으면 자료 없이라도 노트는 보여 준다

_BLOCKS = {'paragraph', 'heading', 'listItem', 'taskItem', 'blockquote', 'codeBlock', 'tableRow', 'horizontalRule'}


def memo_text(body) -> str:
  """메모 본문(편집기 JSON 또는 옛 평문) → 글자."""
  raw = (body or '').strip()
  if not raw.startswith('{'):
    return raw
  try:
    doc = json.loads(raw)
  except (TypeError, ValueError):
    return raw
  if not isinstance(doc, dict) or doc.get('type') != 'doc':
    return raw
  out: list[str] = []

  def walk(n):
    if not isinstance(n, dict):
      return
    kind = n.get('type')
    if kind == 'text':
      out.append(str(n.get('text') or ''))
    elif kind == 'hardBreak':
      out.append('\n')
    for c in n.get('content') or []:
      walk(c)
    if kind in _BLOCKS and out and not out[-1].endswith('\n'):
      out.append('\n')
    elif kind in ('tableCell', 'tableHeader'):
      if out and out[-1].endswith('\n'):
        out[-1] = out[-1][:-1]
      out.append(' | ')
  walk(doc)
  return ''.join(out).strip()


async def transcript_text(session, *, is_mine: bool, ui_language: str, max_chars: int = ALL_CHARS) -> tuple[str, bool]:
  """→ (녹취 «mm:ss 화자: 말» 줄, 앞부분을 잘랐나). 화자 이름은 노트 화면과 같은 규칙. 번호는 뗀다.
  남이 만든 노트면 «나» 는 읽는 사람이 아니라 만든 사람이다."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cur = await db.execute(
      'SELECT id, speaker_id, original_text, start_time FROM utterances WHERE session_id = ? ORDER BY id', (session['id'],))
    utts = [dict(r) for r in await cur.fetchall()]
    cur = await db.execute(
      'SELECT id, deepgram_speaker_id, participant_name, is_self FROM speakers WHERE session_id = ?', (session['id'],))
    spk = [dict(r) for r in await cur.fetchall()]
  _text, rows, cut = build_transcript(utts, spk, parse_participants(session['participants']), ui_language, max_chars=max_chars)
  me = _labels(ui_language)['self']
  owner = '노트 작성자' if ui_language == 'ko' else 'Note owner'
  lines = []
  for r in rows.values():
    who = owner if (r['speaker'] == me and not is_mine) else r['speaker']
    lines.append(f"{r['time']} {who}: {r['text']}".strip())
  return '\n'.join(lines), cut


async def _materials(session, question: str) -> list[dict]:
  out: list[dict] = []
  loads = (_load_docs(session['id'], question, whole_max=CUE_MATERIAL_MAX, top_k=CUE_DOC_CHUNKS),
           _load_registered(session['id'], question))
  for got in await asyncio.gather(*(asyncio.wait_for(x, MATERIAL_TIMEOUT_S) for x in loads), return_exceptions=True):
    if isinstance(got, BaseException):   # 자료 하나가 실패해도 노트는 보여 준다
      logger.warning('cue material failed session=%s: %s', session['id'], type(got).__name__)
      continue
    out += [{'kind': k, 'name': m['name'], 'text': m['text']} for (k, _id), m in got.items()]
  text = note_text_of(session)
  if text:
    out.append({'kind': 'text', 'name': '', 'text': text})
  left, kept = CUE_MATERIAL_MAX, []
  for m in out:
    if left <= 0:
      break
    kept.append({**m, 'text': m['text'][:left]})
    left -= len(m['text'])
  return kept


async def cue_context(session, *, user_id: int, question: str) -> dict:
  """Cue 가 «지금 보고 있는 노트» 로 읽는 것 — 요약 + 최근 녹취 + (본인만) 질문에 맞는 자료."""
  mine = session['user_id'] == int(user_id)
  summary = (session['summary_full'] or (session['summary_brief'] if brief_fresh(session) else '') or '').strip()
  body = memo_text(session['body'])
  transcript, cut = '', False
  if not body:
    transcript, cut = await transcript_text(
      session, is_mine=mine, ui_language='ko', max_chars=CUE_TRANSCRIPT_MAX_SUMMED if summary else CUE_TRANSCRIPT_MAX)
  return {
    'id': session['id'], 'title': session['title'] or '', 'created_at': session['created_at'], 'status': session['status'],
    'project_id': session['project_id'], 'client_id': session['client_id'], 'is_mine': mine,
    'summary': summary[:CUE_SUMMARY_MAX], 'summary_cut': len(summary) > CUE_SUMMARY_MAX,
    'body': body[:CUE_BODY_MAX], 'body_cut': len(body) > CUE_BODY_MAX,
    'transcript': transcript, 'transcript_cut': cut,
    'materials': await _materials(session, question) if mine else [],
  }
