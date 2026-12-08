"""노트에게 묻기 — 녹음 중·저장 후 «지금까지 녹취» 에서 AI 가 답한다 (2026-12-08 · Fable DESIGN-READY).

Irene: «녹음하면서 노트에 저장하다가 내가 개인질문 해서 지금까지 녹음한 것중에서 ai가 답하게 못할까?» ·
       «다 저장한 후에도 물어보고 싶어.»

- 생성자 본인만(만들기·목록·삭제 모두). 공개 범위(L2~L4)로 연 사람은 403 — 개인 질문이다.
  `_load_session_or_403` 의 읽기 개방을 쓰지 않고 직접 본다(/api/llm/custom 과 같은 검사).
- 기록은 note_asks 에만. 세션 응답·/ws/watch·요약·문서 저장·내보내기·공개 페이지에 싣지 않는다.
- 녹음 status·녹음 잠금과 상관없다(보는 기기에서도 묻는다).
"""
import json
import logging
from typing import Optional

import aiosqlite
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from middleware.auth import get_current_user
from services.ai_usage import AIBudgetBlocked
from services.database import connect as db_connect
from services.llm_service import answer_from_transcript
from services.note_ask import (
  _labels, build_transcript, check_citations, enrich_citations, fmt_time, parse_participants, speaker_label_for,
  unverified_numbers,
)
from services.rate_limit import rate_limit

logger = logging.getLogger(__name__)

router = APIRouter(prefix='/api/sessions', tags=['note-asks'])

QUESTION_MAX = 500
LIST_LIMIT = 50
HISTORY_N = 3


class AskBody(BaseModel):
  question: str
  ui_language: Optional[str] = None


async def _owner_session(db, session_id: int, user_id: int):
  cur = await db.execute(
    'SELECT id, user_id, status, input_type, participants, summary_full FROM sessions WHERE id = ?', (session_id,))
  row = await cur.fetchone()
  if not row:
    raise HTTPException(status_code=404, detail='session_not_found')
  if row['user_id'] != user_id:
    raise HTTPException(status_code=403, detail='owner_only')
  return row


async def _load_material(db, session_id: int):
  cur = await db.execute(
    'SELECT id, speaker_id, original_text, start_time FROM utterances WHERE session_id = ? ORDER BY id', (session_id,))
  utts = [dict(r) for r in await cur.fetchall()]
  cur = await db.execute(
    'SELECT id, deepgram_speaker_id, participant_name, is_self FROM speakers WHERE session_id = ?', (session_id,))
  spk = [dict(r) for r in await cur.fetchall()]
  return utts, spk


def _row_out(r, rows: dict, until_time: str = '') -> dict:
  try:
    cits = json.loads(r['citations'] or '[]')
  except (TypeError, ValueError):
    cits = []
  try:
    flags = json.loads(r['flags'] or '{}')
  except (TypeError, ValueError):
    flags = {}
  if not until_time and r['until_utterance_id'] in rows:
    until_time = rows[r['until_utterance_id']]['time']
  return {
    'id': r['id'],
    'question': r['question'],
    'answer': r['answer'],
    'found': bool(r['found']),
    'citations': enrich_citations(cits, rows),
    'flags': flags,
    'during_recording': bool(r['during_recording']),
    'until_time': until_time,
    'created_at': r['created_at'],
  }


@router.post('/{session_id}/asks', dependencies=[Depends(rate_limit('qnote-note-ask', per_min=10, per_day=300))])
async def create_ask(session_id: int, body: AskBody, user: dict = Depends(get_current_user)):
  question = (body.question or '').strip()
  if not question:
    raise HTTPException(status_code=400, detail='question_required')
  if len(question) > QUESTION_MAX:
    raise HTTPException(status_code=400, detail='question_too_long')
  uid = user['user_id']
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    sess = await _owner_session(db, session_id, uid)
    if (sess['input_type'] or 'voice') == 'text':
      raise HTTPException(status_code=400, detail='not_supported')
    utts, spk = await _load_material(db, session_id)
    cur = await db.execute(
      'SELECT question, answer, found FROM note_asks WHERE session_id = ? AND user_id = ? ORDER BY id DESC LIMIT ?',
      (session_id, uid, HISTORY_N))
    history = [dict(r) for r in await cur.fetchall()][::-1]

  in_progress = sess['status'] == 'recording'
  transcript, rows, truncated = build_transcript(
    utts, spk, parse_participants(sess['participants']), body.ui_language)
  if not rows:
    raise HTTPException(status_code=422, detail='empty_transcript')
  earlier = (sess['summary_full'] or '') if truncated else ''
  try:
    out = await answer_from_transcript(
      transcript, question, in_progress=in_progress, history=history, earlier_summary=earlier)
  except AIBudgetBlocked:
    raise HTTPException(status_code=429, detail='ai_budget_blocked')
  except Exception as e:  # noqa: BLE001 — 모델 오류·시간 초과
    logger.warning(f'note ask failed: {e}')
    raise HTTPException(status_code=502, detail='ai_unavailable')
  found = out['found']
  answer = out['answer']
  if found and not answer:
    raise HTTPException(status_code=422, detail='ai_empty')
  cits = check_citations(out['citations'], rows)
  flags: dict = {}
  bad = unverified_numbers(answer, transcript + '\n' + question + '\n' + earlier) if answer else []
  if bad:
    flags['unverified_numbers'] = bad[:10]
  if truncated:
    flags['truncated'] = True
    flags['from_time'] = next(iter(rows.values()))['time']
  until_id = max(rows.keys())
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cur = await db.execute(
      'INSERT INTO note_asks (session_id, user_id, question, answer, found, citations, flags, until_utterance_id, during_recording) '
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      (session_id, uid, question, answer, 1 if found else 0, json.dumps(cits, ensure_ascii=False),
       json.dumps(flags, ensure_ascii=False), until_id, 1 if in_progress else 0))
    new_id = cur.lastrowid
    await db.commit()
    cur = await db.execute('SELECT * FROM note_asks WHERE id = ?', (new_id,))
    r = await cur.fetchone()
  return {'success': True, 'data': _row_out(r, rows)}


@router.get('/{session_id}/asks')
async def list_asks(session_id: int, ui_language: Optional[str] = Query(None), user: dict = Depends(get_current_user)):
  uid = user['user_id']
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    sess = await _owner_session(db, session_id, uid)
    cur = await db.execute(
      'SELECT * FROM note_asks WHERE session_id = ? AND user_id = ? ORDER BY id DESC LIMIT ?',
      (session_id, uid, LIST_LIMIT))
    asks = await cur.fetchall()
    rows: dict = {}
    if asks:
      utts, spk = await _load_material(db, session_id)
      labels_src = parse_participants(sess['participants'])
      # 인용 칩 화자·시각 — 전체 녹취 기준(잘림 없이) 같은 규칙으로 다시 계산
      lb = _labels(ui_language)
      for u in utts:
        rows[u['id']] = {'speaker': speaker_label_for(u['speaker_id'], spk, labels_src, lb),
                         'time': fmt_time(u['start_time']), 'text': u['original_text'] or ''}
  return {'success': True, 'data': [_row_out(r, rows) for r in asks][::-1]}


@router.delete('/{session_id}/asks/{ask_id}')
async def delete_ask(session_id: int, ask_id: int, user: dict = Depends(get_current_user)):
  uid = user['user_id']
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _owner_session(db, session_id, uid)
    cur = await db.execute(
      'DELETE FROM note_asks WHERE id = ? AND session_id = ? AND user_id = ?', (ask_id, session_id, uid))
    await db.commit()
    if cur.rowcount == 0:
      raise HTTPException(status_code=404, detail='ask_not_found')
  logger.info(f'[audit] note_ask delete session={session_id} ask={ask_id} user={uid}')
  return {'success': True, 'data': {'id': ask_id}}
