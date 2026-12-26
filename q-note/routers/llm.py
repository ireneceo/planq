import json
from typing import Optional

import aiosqlite
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from middleware.auth import get_current_user
from services.database import DB_PATH, connect as db_connect
import logging
from datetime import datetime, timezone

from services import note_summary as ns
from services import ai_usage
from services.note_privacy import shareable_context
from services.ai_usage import AIBudgetBlocked
from services.llm_service import translate_and_detect_question, generate_summary, generate_custom_request, resolve_summary_language

logger = logging.getLogger(__name__)

router = APIRouter(prefix='/api/llm', tags=['llm'])


class TranslateRequest(BaseModel):
  text: str
  session_id: Optional[int] = None


class SummaryRequest(BaseModel):
  transcript: str
  session_id: int
  instruction: Optional[str] = None  # 옛 화면(재요약 칸)용 — 새 화면은 /summary/revise 로 고친다
  base_rev: Optional[int] = None     # 화면이 보고 있던 summary_rev — 다르면 409
  ui_language: Optional[str] = None  # 화면 언어 — 회의 언어가 2개 이상이고 번역이 꺼졌을 때 요약 언어(resolve_summary_language ③)


class SummaryBriefRequest(BaseModel):
  session_id: int
  base_rev: int


class SummaryReviseRequest(BaseModel):
  session_id: int
  target: str                        # 'full' | 'brief'
  instruction: str
  base_rev: int
  transcript: Optional[str] = None   # target 'full' 일 때 필수
  ui_language: Optional[str] = None


class CustomRequestBody(BaseModel):
  session_id: int
  transcript: str
  instruction: str
  current_result: Optional[str] = None   # 있으면 «이 결과를 요청대로 고쳐 줘»
  summary: Optional[str] = None


class CustomClearBody(BaseModel):
  session_id: int


async def _load_meeting_context(session_id: int, user_id: int) -> Optional[dict]:
  """Load brief/participants/pasted_context for a session the user owns."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cursor = await db.execute(
      'SELECT user_id, business_id, brief, participants, pasted_context FROM sessions WHERE id = ?',
      (session_id,)
    )
    row = await cursor.fetchone()
  if not row or row['user_id'] != user_id:
    return None
  ai_usage.set_owner(row['business_id'], user_id)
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


@router.post('/translate')
async def translate(body: TranslateRequest, user: dict = Depends(get_current_user)):
  meeting_context = None
  if body.session_id is not None:
    meeting_context = await _load_meeting_context(body.session_id, user['user_id'])
  result = await translate_and_detect_question(body.text, meeting_context=meeting_context)
  if result.get('detected_language') == 'error':
    raise HTTPException(status_code=502, detail=result.get('error', 'LLM error'))
  return {'success': True, 'data': result}


# ─────────────────────────────────────────────────────────
# 요약 — 총정리 + 간략요약 · AI 로 고치기 · 되돌리기 (2026-12-24 · docs/QNOTE_SUMMARY_MODES_DESIGN.md · D88)
#   네 길 모두 생성자만(PERMISSION_MATRIX §5.8) — AI 를 부르기 **전에** 막는다.
#   쓰기는 summary_rev 비교-후-쓰기 — 늦은 쪽은 409 summary_changed(덮어쓰지 않는다).
# ─────────────────────────────────────────────────────────

async def _load_own_summary(session_id: int, user_id: int, base_rev: Optional[int]):
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cur = await db.execute(
      f'SELECT user_id, business_id, translate_enabled, translation_language, meeting_languages, {ns.STATE_COLS} FROM sessions WHERE id = ?',
      (session_id,))
    row = await cur.fetchone()
  if not row:
    raise HTTPException(status_code=404, detail='session_not_found')
  if row['user_id'] != user_id:
    raise HTTPException(status_code=403, detail='forbidden')
  ai_usage.set_owner(row['business_id'], user_id)
  if base_rev is not None and base_rev != row['summary_rev']:
    raise HTTPException(status_code=409, detail='summary_changed')
  return row


def _language_of(row, ui_language: Optional[str]) -> Optional[str]:
  return resolve_summary_language(
    bool(row['translate_enabled']), row['translation_language'], row['meeting_languages'], ui_language)


def _llm_http(e: Exception) -> HTTPException:
  if isinstance(e, AIBudgetBlocked):
    return HTTPException(status_code=429, detail='ai_limit')
  if isinstance(e, ns.BriefGuardFailed):
    return HTTPException(status_code=422, detail='brief_guard')
  if isinstance(e, ns.EmptyResult):
    return HTTPException(status_code=422, detail='ai_empty')
  logger.warning(f'summary failed: {type(e).__name__}: {e}')
  return HTTPException(status_code=502, detail='ai_unavailable')


async def _derive_brief(key_points: list, full: str) -> tuple:
  """총정리와 같이 만드는 간략 — 실패해도 총정리는 살린다. (간략 | None, 오류 코드 | None)"""
  try:
    return await ns.generate_summary_brief(key_points, full), None
  except ns.BriefGuardFailed:
    return None, 'brief_guard'
  except Exception as e:  # noqa: BLE001
    logger.warning(f'brief failed: {type(e).__name__}: {e}')
    return None, 'brief_failed'


async def _save_summary(session_id: int, user_id: int, row, *, key_points: list, full: str, brief: Optional[str],
                        fresh: bool, prev: Optional[str], **extra) -> dict:
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    if not await ns.write_state(db, session_id, user_id, row['summary_rev'],
                                key_points=key_points, full=full, brief=brief, fresh=fresh, prev=prev):
      raise HTTPException(status_code=409, detail='summary_changed')
    cur = await db.execute(f'SELECT {ns.STATE_COLS} FROM sessions WHERE id = ?', (session_id,))
    return {'success': True, 'data': ns.state_of(await cur.fetchone(), **extra)}


@router.post('/summary')
async def summary(body: SummaryRequest, user: dict = Depends(get_current_user)):
  uid = user['user_id']
  row = await _load_own_summary(body.session_id, uid, body.base_rev)
  if not body.transcript.strip():
    raise HTTPException(status_code=400, detail='empty_transcript')
  meeting_context = await _load_meeting_context(body.session_id, uid)
  try:
    result = await generate_summary(body.transcript, meeting_context=shareable_context(meeting_context), instruction=body.instruction,
                                    language=_language_of(row, body.ui_language))
  except json.JSONDecodeError:
    raise HTTPException(status_code=422, detail='ai_empty')
  except Exception as e:  # noqa: BLE001
    raise _llm_http(e)
  if not result.get('full_summary'):
    raise HTTPException(status_code=422, detail='ai_empty')
  brief, brief_error = await _derive_brief(result['key_points'], result['full_summary'])
  return await _save_summary(
    body.session_id, uid, row, key_points=result['key_points'], full=result['full_summary'],
    brief=brief or row['summary_brief'], fresh=bool(brief), prev=ns.snapshot(row, 'generate', body.instruction),
    brief_error=brief_error)


@router.post('/summary/brief')
async def summary_brief(body: SummaryBriefRequest, user: dict = Depends(get_current_user)):
  """지금 총정리로 간략요약만 — 옛 노트 · 낡은 간략 · 실패 뒤 다시."""
  uid = user['user_id']
  row = await _load_own_summary(body.session_id, uid, body.base_rev)
  if not row['summary_full']:
    raise HTTPException(status_code=400, detail='no_summary')
  points = ns.state_of(row)['key_points']
  try:
    brief = await ns.generate_summary_brief(points, row['summary_full'])
  except Exception as e:  # noqa: BLE001
    raise _llm_http(e)
  return await _save_summary(body.session_id, uid, row, key_points=points, full=row['summary_full'],
                             brief=brief, fresh=True, prev=ns.snapshot(row, 'brief', None))


@router.post('/summary/revise')
async def summary_revise(body: SummaryReviseRequest, user: dict = Depends(get_current_user)):
  uid = user['user_id']
  row = await _load_own_summary(body.session_id, uid, body.base_rev)
  instruction = body.instruction.strip()[:ns.MAX_INSTRUCTION]
  if not instruction:
    raise HTTPException(status_code=400, detail='instruction_required')
  if body.target not in ('full', 'brief'):
    raise HTTPException(status_code=400, detail='invalid_target')
  if not row['summary_full'] or (body.target == 'brief' and not row['summary_brief']):
    raise HTTPException(status_code=400, detail='no_summary')
  points = ns.state_of(row)['key_points']
  if body.target == 'brief':
    # 낡은 간략을 고쳐 저장하면 «맞는 간략» 이 되어 열람자·공유 링크로 나간다 — 먼저 다시 만들게 한다(Fable 완료 검증 지적 1)
    if not ns.brief_fresh(row):
      raise HTTPException(status_code=400, detail='brief_stale')
    try:
      brief = await ns.generate_summary_brief(points, row['summary_full'], row['summary_brief'], instruction)
    except Exception as e:  # noqa: BLE001
      raise _llm_http(e)
    return await _save_summary(body.session_id, uid, row, key_points=points, full=row['summary_full'],
                               brief=brief, fresh=True, prev=ns.snapshot(row, 'revise_brief', instruction))
  if not (body.transcript or '').strip():
    raise HTTPException(status_code=400, detail='empty_transcript')
  meeting_context = await _load_meeting_context(body.session_id, uid)
  try:
    data, unverified, dropped = await ns.revise_summary(
      body.transcript, {'key_points': points, 'full': row['summary_full']}, instruction,
      shareable_context(meeting_context), _language_of(row, body.ui_language))
  except Exception as e:  # noqa: BLE001
    raise _llm_http(e)
  brief, brief_error = await _derive_brief(data['key_points'], data['full_summary'])
  return await _save_summary(
    body.session_id, uid, row, key_points=data['key_points'], full=data['full_summary'],
    brief=brief or row['summary_brief'], fresh=bool(brief), prev=ns.snapshot(row, 'revise_full', instruction),
    brief_error=brief_error, dropped_numbers=dropped, unverified_numbers=unverified[:10])


@router.post('/summary/undo')
async def summary_undo(body: SummaryBriefRequest, user: dict = Depends(get_current_user)):
  uid = user['user_id']
  row = await _load_own_summary(body.session_id, uid, body.base_rev)
  try:
    prev = json.loads(row['summary_prev']) if row['summary_prev'] else None
  except (TypeError, ValueError):
    prev = None
  if not isinstance(prev, dict):
    raise HTTPException(status_code=400, detail='nothing_to_undo')
  return await _save_summary(body.session_id, uid, row, key_points=prev.get('key_points') or [],
                             full=prev.get('full') or '', brief=prev.get('brief'),
                             fresh=bool(prev.get('brief_fresh')), prev=None)


# 2026-11-20 — AI 추가 요청 (기본 요약 옆에 따로 남는 가공 결과 1건). 만들기·다듬기·지우기 모두 생성자만.
@router.post('/custom')
async def custom_request(body: CustomRequestBody, user: dict = Depends(get_current_user)):
  instruction = (body.instruction or '').strip()
  if not instruction:
    raise HTTPException(status_code=400, detail='instruction_required')
  if not (body.transcript or '').strip():
    raise HTTPException(status_code=400, detail='empty_transcript')
  # LLM 실행은 생성자만(PERMISSION_MATRIX §5.8 · sessions._load_session_or_403 의 'write' 기준과 같다) —
  #   공개 범위로 열린 노트를 보는 사람은 결과를 읽기만 한다.
  async with db_connect() as db:
    cur = await db.execute('SELECT user_id FROM sessions WHERE id = ?', (body.session_id,))
    row = await cur.fetchone()
  if not row:
    raise HTTPException(status_code=404, detail='session_not_found')
  if row[0] != user['user_id']:
    raise HTTPException(status_code=403, detail='forbidden')
  meeting_context = await _load_meeting_context(body.session_id, user['user_id'])
  try:
    text = await generate_custom_request(
      body.transcript, instruction,
      current_result=body.current_result, summary=body.summary, meeting_context=shareable_context(meeting_context),
    )
  except Exception as e:
    logger.warning(f'custom_request failed: {e}')
    raise HTTPException(status_code=502, detail='ai_unavailable')
  if not text:
    raise HTTPException(status_code=422, detail='ai_empty')
  at = datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S')
  async with db_connect() as db:
    await db.execute(
      'UPDATE sessions SET ai_request_text = ?, ai_request_result = ?, ai_request_at = ? WHERE id = ? AND user_id = ?',
      (instruction[:1000], text, at, body.session_id, user['user_id']),
    )
    await db.commit()
  return {'success': True, 'data': {'request': instruction[:1000], 'result': text, 'at': at, 'saved': True}}


@router.post('/custom/clear')
async def custom_clear(body: CustomClearBody, user: dict = Depends(get_current_user)):
  async with db_connect() as db:
    cur = await db.execute('SELECT user_id FROM sessions WHERE id = ?', (body.session_id,))
    row = await cur.fetchone()
    if not row:
      raise HTTPException(status_code=404, detail='session_not_found')
    if row[0] != user['user_id']:
      raise HTTPException(status_code=403, detail='forbidden')
    await db.execute(
      'UPDATE sessions SET ai_request_text = NULL, ai_request_result = NULL, ai_request_at = NULL WHERE id = ?',
      (body.session_id,),
    )
    await db.commit()
  return {'success': True, 'data': {'cleared': True}}
