"""미팅 준비 — 사전 메모·물어볼 것 · 자료 보기 · 끝난 뒤 «준비한 것 점검» (2026-12-14 · Fable DESIGN-READY).

Irene: «미리 녹음 준비하면서 내용을 입력해두거나 문서를 연결하면 미팅하면서 보게 … 채팅을 사전메모로».
설계: docs/QNOTE_MEETING_PREP_DESIGN.md

- 생성자 본인만(읽기·쓰기·점검·자료 보기 모두). 공개 범위(L2~L4)로 연 사람도 403 — note_asks 와 같은 선.
- prep_notes 는 이 라우트에서만 나간다. 세션 응답·/ws/watch·요약·문서 저장·내보내기·공개 링크·상담 저장·MCP 에 싣지 않는다.
- 점검은 요약 프롬프트를 건드리지 않고 따로 부른다. 근거(원문 부분 문자열 인용)가 하나도 안 남으면 «안 다룸» 으로 내린다.
"""
import json
import logging
import os
from typing import Optional

import aiosqlite
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from middleware.auth import get_current_user
from services import ai_usage
from services.ai_usage import AIBudgetBlocked
from services.billing_client import _node_base
from services.database import connect as db_connect
from services.ingest import UPLOADS_ROOT
from services.llm_service import prep_check
from services.note_ask import _labels, build_transcript, check_citations, enrich_citations, fmt_time, parse_participants, speaker_label_for
from services.rate_limit import rate_limit

logger = logging.getLogger(__name__)

router = APIRouter(prefix='/api/sessions', tags=['prep-notes'])

KINDS = ('note', 'ask')
AI_STATUSES = ('covered', 'partial', 'missed')
TEXT_MAX = 2000
ITEMS_MAX = 100
DOC_TEXT_MAX = 200_000
LIVE_STATUSES = ('recording', 'paused')


class PrepCreate(BaseModel):
  kind: str = 'note'
  text: str
  at_seconds: Optional[int] = Field(None, ge=0, le=24 * 3600)


class PrepUpdate(BaseModel):
  text: Optional[str] = None
  kind: Optional[str] = None
  checked: Optional[bool] = None
  sort: Optional[float] = None
  ai_status: Optional[str] = None       # 'covered'|'partial'|'missed' · '' = 판정 지우기
  ui_language: Optional[str] = None


class PrepCheckBody(BaseModel):
  ui_language: Optional[str] = None


async def _owner_session(db, session_id: int, user_id: int):
  cur = await db.execute(
    'SELECT id, user_id, business_id, status, input_type, participants FROM sessions WHERE id = ?', (session_id,))
  row = await cur.fetchone()
  if not row:
    raise HTTPException(status_code=404, detail='session_not_found')
  if row['user_id'] != user_id:
    raise HTTPException(status_code=403, detail='owner_only')
  ai_usage.set_owner(row['business_id'], user_id)
  if (row['input_type'] or 'voice') == 'text':
    raise HTTPException(status_code=400, detail='not_supported')
  return row


async def _rows_for(db, session_id: int, participants_raw, ui_language: Optional[str]) -> dict:
  cur = await db.execute(
    'SELECT id, speaker_id, original_text, start_time FROM utterances WHERE session_id = ? ORDER BY id', (session_id,))
  utts = [dict(r) for r in await cur.fetchall()]
  cur = await db.execute(
    'SELECT id, deepgram_speaker_id, participant_name, is_self FROM speakers WHERE session_id = ?', (session_id,))
  spk = [dict(r) for r in await cur.fetchall()]
  lb = _labels(ui_language)
  parts = parse_participants(participants_raw)
  return {u['id']: {'speaker': speaker_label_for(u['speaker_id'], spk, parts, lb),
                    'time': fmt_time(u['start_time']), 'text': u['original_text'] or ''} for u in utts}


def _out(r, rows: dict) -> dict:
  try:
    cits = json.loads(r['ai_citations'] or '[]')
  except (TypeError, ValueError):
    cits = []
  return {
    'id': r['id'],
    'kind': r['kind'],
    'text': r['text'],
    'sort': r['sort'],
    'at_seconds': r['at_seconds'],
    'checked': bool(r['checked_at']),
    'checked_at': r['checked_at'],
    'ai_status': r['ai_status'],
    'ai_citations': enrich_citations(cits, rows) if cits else [],
    'ai_checked_at': r['ai_checked_at'],
    'ai_edited': bool(r['ai_edited']),
    'created_at': r['created_at'],
  }


async def _list(db, session_id: int, uid: int, sess, ui_language: Optional[str]):
  cur = await db.execute(
    'SELECT * FROM prep_notes WHERE session_id = ? AND user_id = ? ORDER BY sort, id', (session_id, uid))
  items = await cur.fetchall()
  rows: dict = {}
  if any(r['ai_citations'] for r in items):
    rows = await _rows_for(db, session_id, sess['participants'], ui_language)
  asks = [r for r in items if r['kind'] == 'ask']
  return {
    'items': [_out(r, rows) for r in items],
    'asks_total': len(asks),
    'asks_checked': sum(1 for r in asks if r['checked_at']),
  }


def _clean_text(t: Optional[str]) -> str:
  t = (t or '').strip()
  if not t:
    raise HTTPException(status_code=400, detail='text_required')
  if len(t) > TEXT_MAX:
    raise HTTPException(status_code=400, detail='text_too_long')
  return t


@router.get('/{session_id}/prep')
async def list_prep(session_id: int, ui_language: Optional[str] = Query(None), user: dict = Depends(get_current_user)):
  uid = user['user_id']
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    sess = await _owner_session(db, session_id, uid)
    data = await _list(db, session_id, uid, sess, ui_language)
  return {'success': True, 'data': data}


@router.post('/{session_id}/prep', dependencies=[Depends(rate_limit('qnote-prep-write', per_min=60, per_day=2000))])
async def create_prep(session_id: int, body: PrepCreate, user: dict = Depends(get_current_user)):
  uid = user['user_id']
  kind = body.kind or 'note'
  if kind not in KINDS:
    raise HTTPException(status_code=400, detail='invalid_kind')
  text = _clean_text(body.text)
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    sess = await _owner_session(db, session_id, uid)
    cur = await db.execute('SELECT COUNT(*) AS n, MAX(sort) AS m FROM prep_notes WHERE session_id = ?', (session_id,))
    agg = await cur.fetchone()
    if (agg['n'] or 0) >= ITEMS_MAX:
      raise HTTPException(status_code=400, detail='limit_reached')
    # 녹음 시각은 녹음 중·멈춤일 때만 받는다(준비 때 적은 것은 시각 없음)
    at = body.at_seconds if sess['status'] in LIVE_STATUSES else None
    sort = float(agg['m'] or 0) + 1.0
    cur = await db.execute(
      'INSERT INTO prep_notes (session_id, user_id, kind, text, sort, at_seconds) VALUES (?, ?, ?, ?, ?, ?)',
      (session_id, uid, kind, text, sort, at))
    nid = cur.lastrowid
    await db.commit()
    cur = await db.execute('SELECT * FROM prep_notes WHERE id = ?', (nid,))
    r = await cur.fetchone()
  return {'success': True, 'data': _out(r, {})}


@router.put('/{session_id}/prep/{note_id}', dependencies=[Depends(rate_limit('qnote-prep-write', per_min=60, per_day=2000))])
async def update_prep(session_id: int, note_id: int, body: PrepUpdate, user: dict = Depends(get_current_user)):
  uid = user['user_id']
  sets, vals = [], []
  if body.text is not None:
    sets.append('text = ?'); vals.append(_clean_text(body.text))
  if body.kind is not None:
    if body.kind not in KINDS:
      raise HTTPException(status_code=400, detail='invalid_kind')
    sets.append('kind = ?'); vals.append(body.kind)
  if body.checked is not None:
    sets.append("checked_at = " + ("datetime('now')" if body.checked else 'NULL'))
  if body.sort is not None:
    sets.append('sort = ?'); vals.append(float(body.sort))
  if body.ai_status is not None:
    if body.ai_status == '':
      sets.append('ai_status = NULL'); sets.append('ai_citations = NULL'); sets.append('ai_edited = 0')
    elif body.ai_status in AI_STATUSES:
      sets.append('ai_status = ?'); vals.append(body.ai_status); sets.append('ai_edited = 1')
    else:
      raise HTTPException(status_code=400, detail='invalid_ai_status')
  if not sets:
    raise HTTPException(status_code=400, detail='nothing_to_update')
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    sess = await _owner_session(db, session_id, uid)
    sets.append("updated_at = datetime('now')")
    cur = await db.execute(
      f'UPDATE prep_notes SET {", ".join(sets)} WHERE id = ? AND session_id = ? AND user_id = ?',
      tuple(vals + [note_id, session_id, uid]))
    await db.commit()
    if cur.rowcount == 0:
      raise HTTPException(status_code=404, detail='prep_not_found')
    cur = await db.execute('SELECT * FROM prep_notes WHERE id = ?', (note_id,))
    r = await cur.fetchone()
    rows = await _rows_for(db, session_id, sess['participants'], body.ui_language) if r['ai_citations'] else {}
  return {'success': True, 'data': _out(r, rows)}


@router.delete('/{session_id}/prep/{note_id}')
async def delete_prep(session_id: int, note_id: int, user: dict = Depends(get_current_user)):
  uid = user['user_id']
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _owner_session(db, session_id, uid)
    cur = await db.execute(
      'DELETE FROM prep_notes WHERE id = ? AND session_id = ? AND user_id = ?', (note_id, session_id, uid))
    await db.commit()
    if cur.rowcount == 0:
      raise HTTPException(status_code=404, detail='prep_not_found')
  return {'success': True, 'data': {'id': note_id}}


@router.post('/{session_id}/prep/check', dependencies=[Depends(rate_limit('qnote-prep-check', per_min=6, per_day=100))])
async def check_prep(session_id: int, body: PrepCheckBody, user: dict = Depends(get_current_user)):
  """«준비한 것 점검» — 물어볼 것 × 녹취. 사람이 고친 판정(ai_edited)은 덮지 않는다."""
  uid = user['user_id']
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    sess = await _owner_session(db, session_id, uid)
    cur = await db.execute(
      "SELECT id, text, ai_edited FROM prep_notes WHERE session_id = ? AND user_id = ? AND kind = 'ask' ORDER BY sort, id",
      (session_id, uid))
    asks = [dict(r) for r in await cur.fetchall()]
    targets = [a for a in asks if not a['ai_edited']]
    if not asks:
      raise HTTPException(status_code=422, detail='no_asks')
    cur = await db.execute(
      'SELECT id, speaker_id, original_text, start_time FROM utterances WHERE session_id = ? ORDER BY id', (session_id,))
    utts = [dict(r) for r in await cur.fetchall()]
    cur = await db.execute(
      'SELECT id, deepgram_speaker_id, participant_name, is_self FROM speakers WHERE session_id = ?', (session_id,))
    spk = [dict(r) for r in await cur.fetchall()]
  transcript, rows, _trunc = build_transcript(utts, spk, parse_participants(sess['participants']), body.ui_language)
  if not rows:
    raise HTTPException(status_code=422, detail='empty_transcript')
  results: dict = {}
  if targets:
    try:
      results = await prep_check(transcript, [{'id': a['id'], 'text': a['text']} for a in targets])
    except AIBudgetBlocked:
      raise HTTPException(status_code=429, detail='ai_budget_blocked')
    except Exception as e:  # noqa: BLE001 — 모델 오류·시간 초과
      logger.warning(f'prep check failed: {e}')
      raise HTTPException(status_code=502, detail='ai_unavailable')
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    for a in targets:
      res = results.get(a['id'])
      if not res:
        continue   # 모델이 빠뜨린 항목은 판정 없음(칩 없이) — «안 다룸» 으로 지어내지 않는다
      status = res['status']
      cits = []
      if status != 'missed':
        # 기계 가드: 보낸 집합 밖 id 버림 · 원문 부분 문자열이 아닌 인용 버림 · 인용 없는 근거는 근거가 아니다
        cits = [c for c in check_citations(res['citations'], rows) if c.get('quote')][:2]
        if not cits:
          status = 'missed'
      await db.execute(
        "UPDATE prep_notes SET ai_status = ?, ai_citations = ?, ai_checked_at = datetime('now'), updated_at = datetime('now') "
        'WHERE id = ? AND session_id = ? AND user_id = ? AND ai_edited = 0',
        (status, json.dumps(cits, ensure_ascii=False) if cits else None, a['id'], session_id, uid))
    await db.commit()
    data = await _list(db, session_id, uid, sess, body.ui_language)
  return {'success': True, 'data': data}


# ─── 자료를 사람이 보는 문 ───

async def _owner_doc(db, session_id: int, doc_id: int, uid: int):
  await _owner_session(db, session_id, uid)
  cur = await db.execute(
    'SELECT id, business_id, session_id, filename, original_filename, mime_type, status, source_type, source_url, title, '
    'workspace_file_id FROM documents WHERE id = ? AND session_id = ?', (doc_id, session_id))
  doc = await cur.fetchone()
  if not doc:
    raise HTTPException(status_code=404, detail='document_not_found')
  return doc


async def _workspace_file_readable(file_id: int, business_id: int, uid: int) -> bool:
  """Q file 에서 붙인 자료 — **지금** 이 사람이 Q file 에서 내려받을 수 있는가(Node 와 같은 술어).
  붙일 때 봤어도 그 뒤 범위가 좁혀졌을 수 있다(참조 = 보여줄 때 보는 사람 기준). 실패 = 거부."""
  import httpx
  key = os.environ.get('INTERNAL_API_KEY')
  if not key:
    return False
  try:
    async with httpx.AsyncClient(timeout=10.0) as client:
      r = await client.get(f'{_node_base()}/api/files/internal/{file_id}',
                           headers={'x-internal-api-key': key},
                           params={'business_id': business_id, 'user_id': uid})
    return r.status_code == 200
  except Exception:
    return False


def _join_chunks(chunks: list[str]) -> str:
  """청크는 앞 청크 꼬리(≤50자)를 앞에 붙여 저장한다(chunker overlap) — 겹친 부분을 떼고 잇는다."""
  out: list[str] = []
  prev = ''
  for c in chunks:
    c = c or ''
    if prev:
      head = c[:80]
      cut = 0
      for j in range(len(head) - 1, 0, -1):
        if head[j] == ' ' and prev.rstrip().endswith(head[:j].strip()) and head[:j].strip():
          cut = j + 1
          break
      out.append(c[cut:])
    else:
      out.append(c)
    prev = c
  return '\n'.join(x.strip() for x in out if x.strip())


@router.get('/{session_id}/documents/{doc_id}/text')
async def document_text(session_id: int, doc_id: int, user: dict = Depends(get_current_user)):
  uid = user['user_id']
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    doc = await _owner_doc(db, session_id, doc_id, uid)
    if doc['workspace_file_id'] and not await _workspace_file_readable(doc['workspace_file_id'], doc['business_id'], uid):
      raise HTTPException(status_code=403, detail='workspace_file_forbidden')
    if doc['status'] != 'indexed':
      raise HTTPException(status_code=409, detail='not_indexed')
    cur = await db.execute(
      'SELECT content FROM document_chunks WHERE document_id = ? ORDER BY chunk_index', (doc_id,))
    chunks = [r['content'] for r in await cur.fetchall()]
  text = _join_chunks(chunks)
  truncated = len(text) > DOC_TEXT_MAX
  return {'success': True, 'data': {
    'id': doc['id'],
    'title': doc['title'] or doc['original_filename'],
    'source_type': doc['source_type'],
    'text': text[:DOC_TEXT_MAX],
    'truncated': truncated,
  }}


@router.get('/{session_id}/documents/{doc_id}/file')
async def document_file(session_id: int, doc_id: int, user: dict = Depends(get_current_user)):
  uid = user['user_id']
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    doc = await _owner_doc(db, session_id, doc_id, uid)
  if doc['source_type'] == 'url':
    raise HTTPException(status_code=400, detail='not_a_file')
  # Q file 에서 붙인 자료의 원본은 Q file 로만 연다(그 화면이 보는 사람 권한을 다시 본다) — 여기서 사본을 내주지 않는다
  if doc['source_type'] == 'workspace_file' or doc['workspace_file_id']:
    raise HTTPException(status_code=400, detail='use_qfile')
  base = os.path.realpath(os.path.join(UPLOADS_ROOT, str(doc['business_id']), str(session_id)))
  path = os.path.realpath(os.path.join(base, doc['filename'] or ''))
  # 세션 폴더 밖 경로 거절(파일명에 ../ 가 섞여 있어도 못 나간다)
  if not path.startswith(base + os.sep) or not os.path.isfile(path):
    raise HTTPException(status_code=404, detail='file_unavailable')
  name = doc['original_filename'] or os.path.basename(path)
  return FileResponse(path, media_type=doc['mime_type'] or 'application/octet-stream',
                      filename=name, content_disposition_type='inline')
