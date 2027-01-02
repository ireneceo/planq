import asyncio
import sqlite3
import hmac as _hmac
import csv
import io
import json
import os
import re
import socket
import uuid
import ipaddress
from typing import Optional, List
from urllib.parse import urlparse

import aiosqlite
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, Form, Header, Body, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from middleware.auth import get_current_user
from services import stt_shadow
from services.database import DB_PATH, connect as db_connect
from services.ingest import ingest_document, log_task_exception
from services.speaker_clustering import cluster_and_merge_speakers
from services.answer_service import find_answer, translate_answer_text
from services.llm_service import generate_vocabulary_list
from services import note_summary as _ns
from services import note_read as _nr
from services import note_privacy as _np
from services.billing_client import check_membership, _node_base
from services.rate_limit import rate_limit
from services import ai_usage
from services.qa_generator import generate_qa_for_session, generate_qa_for_document, log_task_exception as qa_log_task_exception

router = APIRouter(prefix='/api/sessions', tags=['sessions'])


# ─── #63 Phase 3 — 내부 export (Node 워커가 자료 이동/내보내기에 본인 Q Note 세션 포함) ───
# 인증: x-internal-api-key (INTERNAL_API_KEY, Node↔qnote 공유). 사적 공간 원칙 — user_id 본인 세션만.
# session_id 가 int 타입이라 /internal/export 는 /{session_id} 와 충돌하지 않음.
@router.get('/internal/by-entity')
async def internal_sessions_by_entity(
    business_id: int = Query(...),
    project_id: Optional[int] = Query(None),
    client_id: Optional[int] = Query(None),
    before: Optional[str] = Query(None),
    limit: int = Query(30, ge=1, le=100),
    x_internal_api_key: Optional[str] = Header(None),
):
  """프로젝트·고객에 연결된 노트 목록 — Node 히스토리(services/event_stream.js)가 부른다.

  왜 필요한가: Q Note 는 별도 서비스(SQLite)라 Node 가 직접 못 읽는다. 그래서 프로젝트
    히스토리의 'note' 는 여태 **프로젝트 메모(ProjectNote)** 였고, 회의록은 어디에도 안 쌓였다
    (Irene 2026-09-03: "히스토리에 안 쌓여").

  ★ 개인 노트(L1)는 내보내지 않는다. Q Note 는 본인 도구다 — 프로젝트에 연결했다는 이유로
    남의 개인 회의록이 히스토리에 뜨면 안 된다. 연결은 했지만 범위는 여전히 본인 것이다.
  """
  expected = os.environ.get('INTERNAL_API_KEY')
  if not expected or not _hmac.compare_digest((x_internal_api_key or '').encode(), expected.encode()):
    raise HTTPException(status_code=401, detail='invalid internal key')
  if not project_id and not client_id:
    raise HTTPException(status_code=400, detail='project_id or client_id required')

  conds = ['business_id = ?', "visibility <> 'L1'"]
  params: list = [business_id]
  if project_id:
    conds.append('project_id = ?'); params.append(project_id)
  if client_id:
    conds.append('client_id = ?'); params.append(client_id)
  if before:
    conds.append('created_at < ?'); params.append(before)

  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cur = await db.execute(
      f"SELECT id, title, user_id, created_at, status, capture_mode, project_id, client_id "
      f"FROM sessions WHERE {' AND '.join(conds)} ORDER BY created_at DESC LIMIT ?",
      tuple(params + [limit]),
    )
    rows = await cur.fetchall()
    return success([dict(r) for r in rows])


# ─── Cue 가 **내 회의록**을 읽는다 (2026-09-08) ───────────────────────────────
#   Irene: "Q sale 빼고 다 해줘." — 남겨 둔 것 중 하나. Cue 는 업무·문서·파일·메일까지
#   읽으면서 **회의에서 정한 것**만 못 읽었다. 정작 "그때 뭐라고 했더라" 가 가장 자주 묻는 것이다.
#
# ★ 범위는 **본인 것뿐이다. 예외 없음.**
#   Q Note 는 사적 공간이다(PERMISSION_MATRIX §5.8 · memory feedback_qnote_personal_tool).
#   owner 도 admin 도 platform_admin 도 남의 노트를 못 읽는다 — 여기 `user_id` 조건이
#   그 정책의 **집행 지점**이다. 이 조건을 넓히는 순간 Q Note 는 사적 공간이 아니게 된다.
#   그래서 workspace 노트(L2·L3)라도 **남의 것은 안 준다** — 연결했다는 것과
#   남이 읽어도 된다는 것은 다르다(`/internal/by-entity` 가 L1 을 빼는 것과 같은 이유,
#   방향만 반대다).
#
# ★ 부르는 쪽도 좁다: Node `services/qnoteContext.js` → `cue_context` 가
#   **`personalScope='self'` 이고 `audience='internal'` 일 때만** 부른다.
#   즉 답이 **묻는 사람 화면에만** 뜨는 경로(Q helper 드로어)뿐이다.
#   대화방에 게시되는 Cue 답변(cue_orchestrator)은 이 경로를 절대 타지 않는다.
async def _filter_readable(rows, user_id: int, limit: int):
  """후보 중 **이 사람이 읽을 수 있는 것**만 남긴다(상한까지).

  판정은 `session_read_allowed` 하나 — 상세 조회와 같은 문이다.
  본인 노트를 먼저 놓는다(같은 질문이면 내 기록이 더 맞을 때가 많다).
  """
  mine = [r for r in rows if r.get('user_id') == user_id]
  others = [r for r in rows if r.get('user_id') != user_id]
  out = mine[:limit]
  for r in others:
    if len(out) >= limit:
      break
    if await session_read_allowed(r, user_id):
      out.append(r)
  return out


@router.get('/internal/search')
async def internal_search_my_sessions(
    business_id: int = Query(...),
    user_id: int = Query(...),
    q: str = Query(...),
    limit: int = Query(4, ge=1, le=10),
    snippet_chars: int = Query(700, ge=100, le=2000),
    x_internal_api_key: Optional[str] = Header(None),
):
  """질문과 겹치는 **내가 읽을 수 있는** 노트 몇 건 + 그 근처 발췌.

  ★ 2026-09-20 (Irene: *"해당 유저에게 공개된 정보 내에서 모든 범위로 지정해"*) —
    여태 `user_id = ?` 로 **본인 노트만** 봤다. 그래서 팀이 워크스페이스에 공개(L3)한 회의록을
    화면에서는 볼 수 있는데 Cue 는 "회의록은 본인 것만 봅니다" 라고 답했다.
    지금은 후보를 넓게 뽑고 `session_read_allowed`(상세 조회와 **같은 술어**)로 거른다 —
    생성자가 연 범위만 열리고 L1(개인)은 그대로 본인 것만이다.
  """
  expected = os.environ.get('INTERNAL_API_KEY')
  if not expected or not _hmac.compare_digest((x_internal_api_key or '').encode(), expected.encode()):
    raise HTTPException(status_code=401, detail='invalid internal key')

  # 낱말 추출 — 2자 미만은 버린다(한 글자 LIKE 는 전부 걸린다). 상한 6.
  terms = [w for w in re.split(r'[\s,.;:!?()\[\]{}"\'`/\\]+', (q or '').lower()) if len(w) >= 2][:6]
  if not terms:
    return success([])

  # 조사 절단 — Node 쪽 `queryTerms` 와 같은 취지. 여기서만 안 하면 한국어 질문이 늘 0건이다.
  extra = []
  for w in terms:
    for pcl in ('에서', '으로', '에게', '까지', '부터', '이랑', '하고', '의', '은', '는', '이', '가', '을', '를', '와', '과', '도', '에'):
      if len(w) > len(pcl) and w.endswith(pcl):
        stem = w[: -len(pcl)]
        if len(stem) >= 2 and stem not in terms and stem not in extra:
          extra.append(stem)
        break
  terms = (terms + extra)[:10]

  FIELDS = ('title', 'summary_full', 'summary_key_points', 'body', 'brief', 'keywords')
  # 필드 × 낱말 조합. 컬럼명은 **위 고정 튜플**에서만 오고 값은 전부 바인딩이다 — 결합 금지.
  clauses = []
  params: list = [business_id, user_id]
  for f in FIELDS:
    for t in terms:
      if f in _np.OWNER_ONLY_FIELDS:   # 적은 글·어휘는 내 노트에서만 찾는다(남의 노트가 걸리는 것 자체가 누출)
        clauses.append(f'(user_id = ? AND LOWER(IFNULL({f}, \'\')) LIKE ?)')
        params += [user_id, f'%{t}%']
        continue
      clauses.append(f'LOWER(IFNULL({f}, \'\')) LIKE ?')
      params.append(f'%{t}%')

  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cur = await db.execute(
      'SELECT id, title, created_at, status, capture_mode, project_id, client_id, visibility, user_id, business_id, '
      '       summary_full, summary_key_points, body, brief '
      'FROM sessions '
      "WHERE business_id = ? AND (user_id = ? OR visibility <> 'L1') AND (" + ' OR '.join(clauses) + ') '
      # 상한을 넉넉히 — 아래 권한 필터에서 줄어든다. 여기서 limit 으로 자르면 남의 노트가 앞을 채워
      # 내 노트가 밀려날 수 있다(자기 것이 먼저 보이도록 ORDER 뒤에 필터).
      'ORDER BY created_at DESC LIMIT ?',
      tuple(params + [limit * 5]),
    )
    rows = [dict(r) for r in await cur.fetchall()]
    rows = await _filter_readable(rows, user_id, limit)

    # 제목·요약에 없으면 **발화**에서 찾는다 — 회의는 요약보다 말에 남는 것이 많다.
    if not rows:
      ucl = ' OR '.join(['LOWER(u.original_text) LIKE ?'] * len(terms))
      cur = await db.execute(
        'SELECT s.id, s.title, s.created_at, s.status, s.capture_mode, s.project_id, s.client_id, s.visibility, s.user_id, s.business_id, '
        '       s.summary_full, s.summary_key_points, s.body, s.brief '
        'FROM sessions s JOIN utterances u ON u.session_id = s.id '
        "WHERE s.business_id = ? AND (s.user_id = ? OR s.visibility <> 'L1') AND (" + ucl + ') '
        'GROUP BY s.id ORDER BY s.created_at DESC LIMIT ?',
        tuple([business_id, user_id] + [f'%{t}%' for t in terms] + [limit * 5]),
      )
      rows = [dict(r) for r in await cur.fetchall()]
      rows = await _filter_readable(rows, user_id, limit)

    out = []
    for r in rows:
      if not _np.is_owner(r, user_id):
        _np.strip_for_viewer(r)
      # 발췌는 **요약 우선**이다 — 전사 원문은 길고 잡음이 많아 프롬프트 예산을 그냥 태운다.
      text = ''
      for key in ('summary_full', 'summary_key_points', 'body', 'brief'):
        v = r.get(key)
        if v and str(v).strip():
          text = str(v).strip()
          break
      if not text:
        ucur = await db.execute(
          'SELECT original_text FROM utterances WHERE session_id = ? '
          'AND (' + ' OR '.join(['LOWER(original_text) LIKE ?'] * len(terms)) + ') '
          'ORDER BY id ASC LIMIT 12',
          tuple([r['id']] + [f'%{t}%' for t in terms]),
        )
        text = '\n'.join(x[0] for x in await ucur.fetchall() if x[0])
      out.append({
        'id': r['id'],
        'title': r.get('title') or 'Untitled Session',
        'created_at': r.get('created_at'),
        'status': r.get('status'),
        'capture_mode': r.get('capture_mode'),
        'project_id': r.get('project_id'),
        # AI 통합 검색(Node services/searchScope)이 «이 고객의 회의록» 으로 좁힐 때 쓴다 — 연결 칸 그대로
        'client_id': r.get('client_id'),
        # 내 노트인지 팀이 공개한 노트인지 **말해 준다** — 안 알려주면 Cue 가 남의 회의록을
        # "내 회의록" 이라고 부른다(사용자에게는 곧 거짓말이다).
        'is_mine': r.get('user_id') == user_id,
        'snippet': (text or '')[:snippet_chars],
      })
  return success(out)


@router.get('/internal/export')
async def internal_export_sessions(
    business_id: int = Query(...),
    user_id: int = Query(...),
    x_internal_api_key: Optional[str] = Header(None),
):
  expected = os.environ.get('INTERNAL_API_KEY')
  if not expected or not _hmac.compare_digest((x_internal_api_key or '').encode(), expected.encode()):
    raise HTTPException(status_code=401, detail='invalid internal key')
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cur = await db.execute(
      "SELECT id, title, summary_full, summary_key_points, body, created_at "
      "FROM sessions WHERE business_id = ? AND user_id = ? ORDER BY id ASC",
      (business_id, user_id),
    )
    rows = await cur.fetchall()
    out = []
    for r in rows:
      sid = r['id']
      # 전사 — utterances original_text 를 화자와 함께 결합 (최대 500개)
      ucur = await db.execute(
        "SELECT speaker, original_text FROM utterances WHERE session_id = ? ORDER BY id ASC LIMIT 500",
        (sid,),
      )
      utts = await ucur.fetchall()
      transcript = "\n".join(
        f"{(u['speaker'] or '?')}: {u['original_text']}" for u in utts if u['original_text']
      )
      key_points = None
      if r['summary_key_points']:
        try:
          key_points = json.loads(r['summary_key_points'])
        except (TypeError, ValueError):
          key_points = None
      out.append({
        'id': sid,
        'title': r['title'] or 'Untitled Session',
        'summary_full': r['summary_full'],
        'summary_key_points': key_points,
        'body': r['body'],
        'transcript_text': transcript,
        'created_at': r['created_at'],
      })
  return success(out)


# ─── Q sale 상담 저장 — 이 노트가 정말 그 사람 것인가 (Node 가 묻는다) ───
#   Node `POST /api/sale/:biz/clients/:id/interactions` 가 `qnote_session_id` 를 받을 때 부른다.
#   화면이 보낸 번호를 그대로 원장에 적으면 남의 세션 번호가 박힌 기록이 생긴다 — 열면 403 이라
#   내용이 새지는 않지만, 원장에 거짓이 남는다. 경계는 **여기 한 곳**이다(Node 는 SQLite 를 못 읽는다).
#   by-entity 를 대신 쓰지 않는 이유: 그 문은 `visibility <> 'L1'` 이라 **개인 노트를 안 준다** —
#   막 끝낸 내 회의는 대개 L1 이므로 그 문으로 물으면 내 것도 "아니다" 가 된다.
@router.get('/internal/owns')
async def internal_session_owns(
    session_id: int = Query(...),
    user_id: int = Query(...),
    business_id: int = Query(...),
    x_internal_api_key: Optional[str] = Header(None),
):
  expected = os.environ.get('INTERNAL_API_KEY')
  if not expected or not _hmac.compare_digest((x_internal_api_key or '').encode(), expected.encode()):
    raise HTTPException(status_code=401, detail='invalid internal key')
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cur = await db.execute(
      "SELECT id, title, user_id, business_id, status, capture_mode, client_id, project_id, "
      "created_at, duration_seconds FROM sessions WHERE id = ?",
      (int(session_id),),
    )
    row = await cur.fetchone()
  # 세 축이 모두 맞아야 한다 — 작성자 본인 + 같은 워크스페이스. 하나라도 어긋나면 "없다" 로 답한다
  #   (있는데 남의 것이다 를 알려주면 그 자체가 존재 확인이 된다)
  if not row or row['user_id'] != int(user_id) or (row['business_id'] or 0) != int(business_id):
    raise HTTPException(status_code=404, detail='not_found')
  return success({
    'id': row['id'], 'title': row['title'], 'status': row['status'],
    'capture_mode': row['capture_mode'], 'client_id': row['client_id'],
    'project_id': row['project_id'], 'created_at': row['created_at'],
    'duration_seconds': row['duration_seconds'],
  })


# ─── 팀 적응 단계 — «내가 이 워크스페이스에서 회의를 기록해 봤나» (2026-10-09, docs/TEAM_ADOPTION_STAGES_DESIGN.md) ───
#   Node `services/onboarding.js` 한 곳만 부른다. 숫자 하나만 준다(제목·내용 없음).
#   ★ L1(개인) 포함 — 막 끝낸 내 회의는 대개 L1 이다(`by-entity` 가 L1 을 빼서 쓰면 내 것도 «없음» 이 된다).
#   ★ 글 메모(text)와 시작도 안 한 준비(prepared)는 «회의 기록» 이 아니다.
@router.get('/internal/count-mine')
async def internal_count_my_recordings(
    user_id: int = Query(...),
    business_id: int = Query(...),
    x_internal_api_key: Optional[str] = Header(None),
):
  expected = os.environ.get('INTERNAL_API_KEY')
  if not expected or not _hmac.compare_digest((x_internal_api_key or '').encode(), expected.encode()):
    raise HTTPException(status_code=401, detail='invalid internal key')
  async with db_connect() as db:
    cur = await db.execute(
      "SELECT COUNT(*) FROM sessions WHERE user_id = ? AND business_id = ? "
      "AND COALESCE(capture_mode, '') <> 'text' AND COALESCE(status, '') <> 'prepared'",
      (int(user_id), int(business_id)),
    )
    row = await cur.fetchone()
  return success({'recordings': int(row[0] if row else 0)})


# ─── AI 앱이 노트 한 건을 읽는다 (2026-10-04, AI 에이전트 M3-b · 설계 docs/AI_AGENT_M3_DESIGN.md §1.2) ───
#   Node `services/qnoteContext.readNote` 한 통로만 부른다. `internal/owns` 는 소유 확인만, `internal/export` 는 전량 덤프라
#   «읽을 수 있는 사람에게 한 건» 을 주는 문이 없었다.
#   ★ 판정은 `session_read_allowed` — 상세 조회(_load_session_or_403)·internal/search 와 **같은 문**이다.
#     L1(개인)은 본인만, L2 는 지금 그 프로젝트 멤버, L3/L4 는 지금 그 워크스페이스 멤버. 녹음 중은 본인만.
#   ★ 워크스페이스가 다르면 본인 것이라도 "없다" — 토큰의 워크스페이스 밖 노트를 그 연결로 읽지 않는다.
#   ★ 못 읽는 것과 없는 것을 구분하지 않는다(둘 다 404) — 남의 노트가 있다는 사실도 흘리지 않는다.
async def _internal_readable_session(session_id: int, user_id: int, business_id: int, key: Optional[str]):
  """내부 문의 앞머리 한 벌 — 내부 키 → 그 워크스페이스 노트 → 이 사람이 읽어도 되나. 아니면 전부 404(까닭을 안 흘린다)."""
  expected = os.environ.get('INTERNAL_API_KEY')
  if not expected or not _hmac.compare_digest((key or '').encode(), expected.encode()):
    raise HTTPException(status_code=401, detail='invalid internal key')
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cur = await db.execute('SELECT * FROM sessions WHERE id = ?', (int(session_id),))
    row = await cur.fetchone()
  if not row or (row['business_id'] or 0) != int(business_id) or not await session_read_allowed(row, int(user_id)):
    raise HTTPException(status_code=404, detail='not_found')
  ai_usage.set_owner(business_id, user_id)
  return row


@router.get('/internal/read')
async def internal_read_session(
    session_id: int = Query(...),
    user_id: int = Query(...),
    business_id: int = Query(...),
    offset: int = Query(0, ge=0),
    max_chars: int = Query(6000, ge=100, le=20000),
    x_internal_api_key: Optional[str] = Header(None),
):
  row = await _internal_readable_session(session_id, user_id, business_id, x_internal_api_key)
  # 본문 — 사람이 쓴 메모가 있으면 그 글자, 없으면 녹취(화자 이름은 노트 화면과 같은 규칙 — services/note_read).
  text, source = _nr.memo_text(row['body']), 'body'
  if not text:
    text, _cut = await _nr.transcript_text(row, is_mine=row['user_id'] == int(user_id), ui_language='en')
    source = 'transcript'
  key_points = None
  if row['summary_key_points']:
    try:
      key_points = json.loads(row['summary_key_points'])
    except (TypeError, ValueError):
      key_points = row['summary_key_points']
  piece = text[offset:offset + max_chars]
  nxt = offset + len(piece) if offset + len(piece) < len(text) else None
  keys = row.keys()
  return success({
    'id': row['id'],
    'title': row['title'] or 'Untitled Session',
    'created_at': row['created_at'],
    'status': row['status'],
    'capture_mode': row['capture_mode'] if 'capture_mode' in keys else None,
    'duration_seconds': row['duration_seconds'] if 'duration_seconds' in keys else None,
    'project_id': row['project_id'] if 'project_id' in keys else None,
    'client_id': row['client_id'] if 'client_id' in keys else None,
    'is_mine': row['user_id'] == int(user_id),
    'summary': row['summary_full'],
    'key_points': key_points,
    'body': piece,
    'body_source': source,
    'body_total_chars': len(text),
    'offset': offset,
    'next_offset': nxt,
  })


class InternalCueContextRequest(BaseModel):
  session_id: int
  user_id: int
  business_id: int
  question: str = Field('', max_length=4000)


# Cue 가 «지금 보고 있는 노트» 를 읽는다(2026-12-24) — Node services/cueNoteContext 한 통로. 질문이 접근 로그에 안 남게 POST.
@router.post('/internal/cue-context')
async def internal_cue_context(req: InternalCueContextRequest, x_internal_api_key: Optional[str] = Header(None)):
  row = await _internal_readable_session(req.session_id, req.user_id, req.business_id, x_internal_api_key)
  return success(await _nr.cue_context(row, user_id=req.user_id, question=req.question))


# ─── AI 앱이 텍스트 메모를 만든다 (2026-10-07, Fable B 판정 3 — create_memo) ───
#   Node `services/qnoteContext.createMemo` 한 통로만 부른다(x-internal-api-key). 신원(user_id·business_id)은 Node 가
#   AI 연결(grant) 토큰에서 꺼내 넘긴다 — 화면 생성(POST /api/sessions)과 같은 칸만 쓴다(text 메모).
#   ★ 공개 범위는 손대지 않는다 — 컬럼 기본값 L1(본인만). 넓히는 것은 사람이 화면에서 한다.
#   ★ 프로젝트·고객 연결은 화면 생성과 **같은 술어**(_belongs_to_business) — 남의 워크스페이스 번호를 못 붙인다.
class InternalCreateMemoRequest(BaseModel):
  user_id: int
  business_id: int
  title: str = Field(..., min_length=1, max_length=200)
  body: Optional[str] = None
  project_id: Optional[int] = None
  client_id: Optional[int] = None


@router.post('/internal/create-memo')
async def internal_create_memo(
    body: InternalCreateMemoRequest,
    x_internal_api_key: Optional[str] = Header(None),
):
  expected = os.environ.get('INTERNAL_API_KEY')
  if not expected or not _hmac.compare_digest((x_internal_api_key or '').encode(), expected.encode()):
    raise HTTPException(status_code=401, detail='invalid internal key')
  _validate_body(body.body)
  # 멤버 확인 — 확인 못 하면(None) 거절한다(내부 문은 fail-closed. 화면 생성은 fail-open 이지만 여기는 사람이 없다)
  member = await check_membership(body.user_id, body.business_id)
  if member is not True:
    raise HTTPException(status_code=403, detail='not a member of this workspace')
  if body.project_id is not None and not await _belongs_to_business('project', body.project_id, body.business_id, body.user_id):
    raise HTTPException(status_code=404, detail='project_not_found')
  if body.client_id is not None and not await _belongs_to_business('client', body.client_id, body.business_id):
    raise HTTPException(status_code=403, detail='client_not_in_workspace')
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cursor = await db.execute(
      '''INSERT INTO sessions
           (business_id, user_id, title, language, status, capture_mode, input_type, translate_enabled, body,
            project_id, client_id)
         VALUES (?, ?, ?, 'multi', 'active', 'text', 'text', 0, ?, ?, ?)''',
      (body.business_id, body.user_id, body.title, body.body, body.project_id, body.client_id),
    )
    await db.commit()
    session_id = cursor.lastrowid
    cur = await db.execute(
      'SELECT id, title, created_at, project_id, client_id, visibility FROM sessions WHERE id = ?', (session_id,),
    )
    row = await cur.fetchone()
  return success({
    'id': row['id'], 'title': row['title'], 'created_at': row['created_at'],
    'project_id': row['project_id'], 'client_id': row['client_id'], 'visibility': row['visibility'],
  })


# ─── 계정 삭제(회원 탈퇴) 시 Q Note 개인 데이터 전량 삭제 (ACCOUNT_DELETION_DESIGN D6) ───
#   Node accountAnonymize.js 가 익명화 후 호출. 음성 지문(생체정보)·세션·전사·요약·문서 삭제.
#   SQLite CASCADE 를 신뢰하지 않고 FK 순서대로 명시 삭제.
@router.post('/internal/purge-user')
async def internal_purge_user(
    payload: dict = Body(...),
    x_internal_api_key: Optional[str] = Header(None),
):
  expected = os.environ.get('INTERNAL_API_KEY')
  if not expected or not _hmac.compare_digest((x_internal_api_key or '').encode(), expected.encode()):
    raise HTTPException(status_code=401, detail='invalid internal key')
  user_id = payload.get('user_id')
  if not user_id:
    raise HTTPException(status_code=400, detail='user_id required')
  async with db_connect() as db:
    # 세션 id + business_id 목록 (물리 파일 경로 계산용)
    cur = await db.execute("SELECT id, business_id FROM sessions WHERE user_id = ?", (int(user_id),))
    sess_rows = await cur.fetchall()
    sids = [r[0] for r in sess_rows]
    for sid in sids:
      # speaker_embeddings 는 speaker_id 기반(session_id 없음) → speakers 를 먼저 조회해 삭제
      scur = await db.execute("SELECT id FROM speakers WHERE session_id = ?", (sid,))
      spids = [r[0] for r in await scur.fetchall()]
      for spid in spids:
        await db.execute("DELETE FROM speaker_embeddings WHERE speaker_id = ?", (spid,))
      await db.execute("DELETE FROM speakers WHERE session_id = ?", (sid,))
      # 전사·요약·질문
      await db.execute("DELETE FROM utterances WHERE session_id = ?", (sid,))
      await db.execute("DELETE FROM summaries WHERE session_id = ?", (sid,))
      await db.execute("DELETE FROM qa_pairs WHERE session_id = ?", (sid,))
      await db.execute("DELETE FROM detected_questions WHERE session_id = ?", (sid,))
      await db.execute("DELETE FROM note_asks WHERE session_id = ?", (sid,))
      await db.execute("DELETE FROM prep_notes WHERE session_id = ?", (sid,))
    # 문서(user_id 기반) → document_chunks
    dcur = await db.execute("SELECT id FROM documents WHERE user_id = ?", (int(user_id),))
    docids = [r[0] for r in await dcur.fetchall()]
    for did in docids:
      await db.execute("DELETE FROM document_chunks WHERE document_id = ?", (did,))
    await db.execute("DELETE FROM documents WHERE user_id = ?", (int(user_id),))
    # 세션 본체
    await db.execute("DELETE FROM sessions WHERE user_id = ?", (int(user_id),))
    # 음성 지문(user_id 직접)
    await db.execute("DELETE FROM voice_fingerprints WHERE user_id = ?", (int(user_id),))
    # 남의 회의에 박힌 «이 사람» 링크 — 이름 스냅샷은 회의록의 기록이라 두고, 사람 연결만 끊는다 (VOICE_PROFILE_DESIGN §2-3)
    await db.execute(
      "UPDATE speakers SET matched_user_id = NULL, matched_kind = NULL WHERE matched_user_id = ?", (int(user_id),))
    await db.commit()
  await stt_shadow.forget(user_id=int(user_id))
  # 물리 파일 삭제 — data/uploads/{business_id}/{session_id}/ 디렉토리 (개인 문서 내용, Fable 🟠).
  import shutil
  uploads_root = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'data', 'uploads')
  files_removed = 0
  for (sid, bid) in sess_rows:
    d = os.path.join(uploads_root, str(bid), str(sid))
    if os.path.isdir(d):
      shutil.rmtree(d, ignore_errors=True)
      files_removed += 1
  return success({'purged': True, 'sessions': len(sids), 'documents': len(docids), 'file_dirs': files_removed})


@router.post('/internal/purge-business')
async def internal_purge_business(
    payload: dict = Body(...),
    x_internal_api_key: Optional[str] = Header(None),
):
  # 지운 워크스페이스의 유예(30일)가 끝났을 때 — 그 워크스페이스의 회의·문서·화자 전부 (docs/WORKSPACE_DELETION_DESIGN.md ①-2).
  #   purge-user 와 같은 순서·같은 표. 음성 지문(voice_fingerprints)은 사람 축이라 여기서 지우지 않는다(그 사람의 다른 워크스페이스에서 쓴다).
  #   멱등 — 두 번 불러도 0건으로 끝난다(Node 정리 cron 이 실패하면 다음 날 다시 부른다).
  expected = os.environ.get('INTERNAL_API_KEY')
  if not expected or not _hmac.compare_digest((x_internal_api_key or '').encode(), expected.encode()):
    raise HTTPException(status_code=401, detail='invalid internal key')
  try:
    business_id = int(payload.get('business_id') or 0)
  except (TypeError, ValueError):
    business_id = 0
  if business_id <= 0:
    raise HTTPException(status_code=400, detail='business_id required')
  async with db_connect() as db:
    cur = await db.execute("SELECT id FROM sessions WHERE business_id = ?", (business_id,))
    sids = [r[0] for r in await cur.fetchall()]
    for sid in sids:
      scur = await db.execute("SELECT id FROM speakers WHERE session_id = ?", (sid,))
      spids = [r[0] for r in await scur.fetchall()]
      for spid in spids:
        await db.execute("DELETE FROM speaker_embeddings WHERE speaker_id = ?", (spid,))
      await db.execute("DELETE FROM speakers WHERE session_id = ?", (sid,))
      await db.execute("DELETE FROM utterances WHERE session_id = ?", (sid,))
      await db.execute("DELETE FROM summaries WHERE session_id = ?", (sid,))
      await db.execute("DELETE FROM qa_pairs WHERE session_id = ?", (sid,))
      await db.execute("DELETE FROM detected_questions WHERE session_id = ?", (sid,))
      await db.execute("DELETE FROM note_asks WHERE session_id = ?", (sid,))
      await db.execute("DELETE FROM prep_notes WHERE session_id = ?", (sid,))
    dcur = await db.execute("SELECT id FROM documents WHERE business_id = ?", (business_id,))
    docids = [r[0] for r in await dcur.fetchall()]
    for did in docids:
      await db.execute("DELETE FROM document_chunks WHERE document_id = ?", (did,))
    await db.execute("DELETE FROM documents WHERE business_id = ?", (business_id,))
    await db.execute("DELETE FROM sessions WHERE business_id = ?", (business_id,))
    await db.commit()
  await stt_shadow.forget(business_id=int(business_id))
  import shutil
  uploads_root = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'data', 'uploads')
  d = os.path.join(uploads_root, str(business_id))
  removed = os.path.isdir(d)
  if removed:
    shutil.rmtree(d, ignore_errors=True)
  return success({'purged': True, 'sessions': len(sids), 'documents': len(docids), 'file_dir': removed})


UPLOADS_ROOT = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'data', 'uploads')
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB per file
MAX_URL_LIST = 20
MAX_PARTICIPANTS = 50
MAX_DOCS_PER_SESSION = 20  # 세션당 자료 상한 — KB 임베딩/RAG 비용 폭탄 방지 (H-f)
MAX_BRIEF_LEN = 5000
MAX_PASTED_CONTEXT_LEN = 100_000

ALLOWED_EXTENSIONS = {
  'pdf', 'doc', 'docx', 'txt', 'md', 'ppt', 'pptx', 'xls', 'xlsx', 'csv', 'html', 'htm',
}

# NOTE: 'urls' 컬럼은 deprecated — 이제 documents 테이블(source_type='url')이 source of truth
JSON_COLUMNS = {'participants', 'meeting_languages', 'user_language_levels', 'keywords', 'summary_key_points', 'tags'}


# ─────────────────────────────────────────────────────────
# Schemas
# ─────────────────────────────────────────────────────────

class Participant(BaseModel):
  name: str = Field(..., min_length=1, max_length=100)
  role: Optional[str] = Field(None, max_length=200)


CAPTURE_MODES = {'microphone', 'web_conference', 'text'}

INPUT_TYPES = {'voice', 'text'}

# 본문 (text 메모) 최대 길이 — 일반 메모 한 건이라 넉넉히 잡되 비정상 입력은 차단
MAX_BODY_LEN = 500_000


ANSWER_LENGTHS = {'short', 'medium', 'long'}
EXPERTISE_LEVELS = {'layman', 'practitioner', 'expert'}


class CreateSessionRequest(BaseModel):
  business_id: int
  title: Optional[str] = 'Untitled Session'
  brief: Optional[str] = None
  participants: Optional[List[Participant]] = None
  meeting_languages: Optional[List[str]] = None
  translation_language: Optional[str] = None
  answer_language: Optional[str] = None
  pasted_context: Optional[str] = None
  capture_mode: Optional[str] = None
  input_type: Optional[str] = 'voice'  # 'voice' | 'text'
  translate_enabled: Optional[bool] = False   # #241 — 기본 OFF (번역이 필요한 회의만 명시적으로 켠다)
  linked_voice_session_id: Optional[int] = None
  body: Optional[str] = None  # text 메모 본문 (input_type='text' 일 때)
  user_name: Optional[str] = Field(None, max_length=100)
  user_bio: Optional[str] = Field(None, max_length=2000)
  user_expertise: Optional[str] = Field(None, max_length=500)
  user_organization: Optional[str] = Field(None, max_length=200)
  user_job_title: Optional[str] = Field(None, max_length=100)
  user_language_levels: Optional[dict] = None
  user_expertise_level: Optional[str] = Field(None, max_length=20)
  meeting_answer_style: Optional[str] = Field(None, max_length=2000)
  meeting_answer_length: Optional[str] = Field(None, max_length=20)
  keywords: Optional[List[str]] = None  # STT 보정용 어휘 사전
  category: Optional[str] = Field(None, max_length=100)  # 운영 #54 — 분류
  tags: Optional[List[str]] = None                       # 운영 #54 — 태그
  purpose: Optional[str] = Field(None, max_length=20)   # 시작 창 «목적» — 상담일 때만 [상담 저장]
  my_role: Optional[str] = Field(None, max_length=20)   # «내 역할» answer|listen — listen 이면 질문 자동 답 안 함
  stt_shadow: Optional[bool] = None   # 받아쓰기 비교(우리 내부 회의만) — services/stt_shadow
  # ★ 2026-09-13 — 만들 때 바로 붙이는 연결.
  #   여태 이 두 필드가 **스키마에 없어서** 화면이 보내도 조용히 버려졌다(pydantic 이 무시한다).
  #   MemoView 는 사이클 N+17 부터 `project_id` 를 보내고 있었고 주석에는 "prefill 반영" 이라고
  #   적혀 있었지만, 실측하니 생성된 세션의 project_id 는 언제나 NULL 이었다.
  #   (memory `feedback_ui_control_sends_nothing` · `feedback_verified_claim_not_assumed`)
  #   소속 검증은 PUT 과 **같은 술어**(_belongs_to_business)를 쓴다 — 화면이 보낸 번호를 믿지 않는다.
  project_id: Optional[int] = None
  client_id: Optional[int] = None
  # 2026-12-14 미팅 준비 — 일정에서 들어온 준비 노트. 같은 일정·같은 사람이면 새로 만들지 않고 있는 노트를 돌려준다.
  event_id: Optional[int] = Field(None, gt=0)


class UpdateSessionRequest(BaseModel):
  title: Optional[str] = None
  status: Optional[str] = None
  brief: Optional[str] = None
  participants: Optional[List[Participant]] = None
  meeting_languages: Optional[List[str]] = None
  translation_language: Optional[str] = None
  answer_language: Optional[str] = None
  pasted_context: Optional[str] = None
  capture_mode: Optional[str] = None
  translate_enabled: Optional[bool] = None
  body: Optional[str] = None  # text 메모 본문 (자동저장)
  user_name: Optional[str] = Field(None, max_length=100)
  user_bio: Optional[str] = Field(None, max_length=2000)
  user_expertise: Optional[str] = Field(None, max_length=500)
  user_organization: Optional[str] = Field(None, max_length=200)
  user_job_title: Optional[str] = Field(None, max_length=100)
  user_language_levels: Optional[dict] = None
  user_expertise_level: Optional[str] = Field(None, max_length=20)
  meeting_answer_style: Optional[str] = Field(None, max_length=2000)
  meeting_answer_length: Optional[str] = Field(None, max_length=20)
  keywords: Optional[List[str]] = None
  # 운영 신고 2026-09-03 — 프로젝트·고객 연결. 0/음수는 '연결 해제' 로 쓰지 않는다(아래 참조).
  project_id: Optional[int] = None
  client_id: Optional[int] = None
  #   ★ None 은 "안 건드림" 이라 해제를 표현할 수 없다. 해제는 이 두 플래그로 명시한다 —
  #     그렇지 않으면 한 번 연결하면 영영 못 뗀다.
  unlink_project: Optional[bool] = None
  unlink_client: Optional[bool] = None
  category: Optional[str] = Field(None, max_length=100)  # 운영 #54 — 분류
  tags: Optional[List[str]] = None                       # 운영 #54 — 태그
  purpose: Optional[str] = Field(None, max_length=20)   # 시작 창 «목적» — 상담일 때만 [상담 저장]
  my_role: Optional[str] = Field(None, max_length=20)   # «내 역할» answer|listen — listen 이면 질문 자동 답 안 함
  stt_shadow: Optional[bool] = None   # 받아쓰기 비교(우리 내부 회의만) — services/stt_shadow
  # N+42 — 정리하기 모달이 트랜스크립트를 외부 자산(업무/지식/문서/공유) 으로 변환할 때 timestamp 기록
  mark_summarized: Optional[bool] = None


class AddUrlRequest(BaseModel):
  url: str = Field(..., max_length=2000)


class MatchSpeakerRequest(BaseModel):
  participant_name: Optional[str] = Field(None, max_length=100)
  is_self: Optional[bool] = None
  # 2026-10-05 목소리 프로필 — «사람 고르기». speaker-candidates 목록에 있는 사람만 받는다(서버가 다시 확인)
  matched_user_id: Optional[int] = None
  # «이름 지우기» — 이름·사람 연결·출처를 비운다. 이후 자동 인식이 다시 채울 수 있다(Irene 결정 ④)
  clear: Optional[bool] = None


class ReassignUtteranceRequest(BaseModel):
  participant_name: Optional[str] = Field(None, max_length=100)
  is_self: Optional[bool] = None


# ─────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────

def success(data=None, **kwargs):
  res = {'success': True}
  if data is not None:
    res['data'] = data
  res.update(kwargs)
  return res


def _deserialize_session(row: aiosqlite.Row, viewer_id: Optional[int] = None) -> dict:
  data = dict(row)
  for col in JSON_COLUMNS:
    raw = data.get(col)
    if raw:
      try:
        data[col] = json.loads(raw)
      except (TypeError, ValueError):
        data[col] = None
    else:
      data[col] = None
  # 'urls' 컬럼은 deprecated — 응답에서 제거 (프론트는 documents[source_type='url']을 사용)
  data.pop('urls', None)
  # 녹음 잠금 칸(토큰·기기)은 어떤 응답에도 그대로 싣지 않는다 — 잠금 상태는 row 에서 따로 유도해 모양을 정한다(2026-12-08).
  #   (전엔 생성·수정·최근 메모 응답이 active_recorder_token 을 그대로 실었다)
  _strip_lock_cols(data)
  _ns.shape_for_viewer(data)   # 요약 — 읽는 사람 기준(되돌리기 재료·낡은 간략 없음). 생성자면 아래에서 더한다
  if viewer_id is not None and row['user_id'] == viewer_id:
    _ns.add_owner_view(data, row)
  if not _np.is_owner(row, viewer_id):
    _np.strip_for_viewer(data)   # 적은 글·어휘·답변 설정은 만든 사람만(services/note_privacy)
  return data


def _validate_brief(brief: Optional[str]) -> None:
  if brief is not None and len(brief) > MAX_BRIEF_LEN:
    raise HTTPException(status_code=400, detail=f'brief too long (max {MAX_BRIEF_LEN})')


def _validate_pasted_context(text: Optional[str]) -> None:
  if text is not None and len(text) > MAX_PASTED_CONTEXT_LEN:
    raise HTTPException(status_code=400, detail=f'pasted_context too long (max {MAX_PASTED_CONTEXT_LEN})')


def _validate_participants(plist: Optional[List[Participant]]) -> None:
  if plist is not None and len(plist) > MAX_PARTICIPANTS:
    raise HTTPException(status_code=400, detail=f'too many participants (max {MAX_PARTICIPANTS})')


def _validate_capture_mode(mode: Optional[str]) -> None:
  if mode is not None and mode not in CAPTURE_MODES:
    raise HTTPException(status_code=400, detail=f'invalid capture_mode (must be one of {sorted(CAPTURE_MODES)})')


def _validate_input_type(input_type: Optional[str]) -> None:
  if input_type is not None and input_type not in INPUT_TYPES:
    raise HTTPException(status_code=400, detail=f'invalid input_type (must be one of {sorted(INPUT_TYPES)})')


def _validate_body(body: Optional[str]) -> None:
  if body is not None and len(body) > MAX_BODY_LEN:
    raise HTTPException(status_code=400, detail=f'body too long (max {MAX_BODY_LEN})')


async def _validate_linked_voice_session(
  db, linked_id: Optional[int], business_id: int, user_id: int
) -> None:
  """linked_voice_session_id 가 본인의 voice 세션이고 같은 워크스페이스인지 검증.

  메모 popup 의 "현재 회의 연결" 토글이 누른 시점에 voice session 이 사용자 자신 것이 아니거나
  cross-business 면 즉시 거부.
  """
  if linked_id is None:
    return
  cur = await db.execute(
    "SELECT business_id, user_id, input_type, status FROM sessions WHERE id = ?",
    (linked_id,),
  )
  row = await cur.fetchone()
  if not row:
    raise HTTPException(status_code=400, detail='invalid_link_target: session not found')
  if row['business_id'] != business_id or row['user_id'] != user_id:
    raise HTTPException(status_code=400, detail='invalid_link_target: not your session')
  if row['input_type'] != 'voice':
    raise HTTPException(status_code=400, detail='invalid_link_target: must be voice session')


# ─────────────────────────────────────────────────────────
# Recorder lock (같은 세션 동시 녹음 방지)
#   2026-12-08 (Fable U1) 잠금의 주인은 녹음 연결(/ws/live?lock_token=)이다 — 소리를 받는 동안 서버가 심박하고,
#   연결이 끊기면 서버가 반납한다. 아래 heartbeat 라우트는 옛 번들용으로만 남는다.
#   판정·모양은 services/live_registry 한 곳(lock_state · public_lock).
#   ★ 잠금 쓰기(acquire·heartbeat·release·takeover)는 **생성자만**(M7) — 공개 범위로 읽는 사람이 잠금을 쥐면 주인의 녹음이 막힌다.
# ─────────────────────────────────────────────────────────
from services import live_registry as _reg

RECORDER_LOCK_STALE_SECONDS = _reg.RECORDER_LOCK_STALE_SECONDS


def _recorder_lock_state(row: aiosqlite.Row) -> dict:
  return _reg.lock_state(row)


class RecorderLockBody(BaseModel):
  token: str = Field(..., min_length=8, max_length=64)
  device_id: Optional[str] = Field(None, max_length=64)
  device_kind: Optional[str] = Field(None, max_length=16)
  platform: Optional[str] = Field(None, max_length=16)
  # 끊긴 녹음을 **같은 기기가** 스스로 다시 잇는 중(엔진 자동 재개). 서버가 끊김을 아직 모르는 «반쯤 죽은» 옛 연결이
  # 잠금을 쥐고 있어도 같은 기기면 넘겨받고 옛 연결을 닫는다(Fable 완료 검증 B1). 사람이 누른 시작은 False — 같은 기기의
  # 다른 탭이 녹음 중이면 그대로 409(배너).
  resume: bool = False


async def _load_own_session_for_lock(db, session_id: int, user: dict):
  row = await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))
  if row['user_id'] != user['user_id']:
    raise HTTPException(status_code=403, detail='recording_owner_only')
  return row


async def _write_lock(db, session_id: int, body: RecorderLockBody):
  kind, plat = _reg.clean_device(body.device_kind, body.platform)
  await db.execute(
    "UPDATE sessions SET active_recorder_token = ?, recorder_heartbeat_at = datetime('now'), "
    "recorder_device_id = ?, recorder_device_kind = ?, recorder_platform = ?, recorder_started_at = datetime('now') "
    "WHERE id = ?",
    (body.token, (body.device_id or None), kind, plat, session_id)
  )
  await db.commit()


@router.post('/{session_id}/recorder/acquire')
async def recorder_acquire(
  session_id: int,
  body: RecorderLockBody,
  user: dict = Depends(get_current_user)
):
  """녹음 시작 시 호출. 다른 탭/기기가 이미 활성 락을 쥐고 있으면 409."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    row = await _load_own_session_for_lock(db, session_id, user)
    state = _recorder_lock_state(row)
    same_device_resume = bool(body.resume and body.device_id and state.get('device_id') == body.device_id)
    if state['active'] and state['token'] != body.token and not same_device_resume:
      raise HTTPException(
        status_code=409,
        detail={
          'message': 'recorder_locked',
          'heartbeat_at': state['heartbeat_at'],
          'lock': _reg.public_lock(state, None, body.device_id),
        }
      )
    await _write_lock(db, session_id, body)
  if same_device_resume and state['active']:
    _reg.evict(session_id)
  return success({'token': body.token})


@router.post('/{session_id}/recorder/takeover')
async def recorder_takeover(
  session_id: int,
  body: RecorderLockBody,
  user: dict = Depends(get_current_user)
):
  """«이 기기로 옮겨 녹음» (Fable U3) — 잠금을 새 토큰으로 바꾸고 지금 녹음 스트림을 4009 로 닫는다.
  화면은 이 기기 마이크 권한을 먼저 얻은 뒤 부른다. 겹쳐 녹음하지 않는다(옛 스트림이 닫힌 뒤 새 연결이 붙는다)."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_own_session_for_lock(db, session_id, user)
    await _write_lock(db, session_id, body)
  _reg.evict(session_id)
  return success({'token': body.token})


@router.post('/{session_id}/recorder/heartbeat')
async def recorder_heartbeat(
  session_id: int,
  body: RecorderLockBody,
  user: dict = Depends(get_current_user)
):
  """(옛 번들용) 녹음 중 5초마다 호출. 내 토큰이 아니면 409 → 프론트가 녹음 중단."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    row = await _load_own_session_for_lock(db, session_id, user)
    state = _recorder_lock_state(row)
    if state['token'] != body.token:
      # 다른 탭이 가로챘거나 이미 release 됨
      raise HTTPException(
        status_code=409,
        detail={'message': 'recorder_lost'}
      )
    await db.execute(
      "UPDATE sessions SET recorder_heartbeat_at = datetime('now') WHERE id = ?",
      (session_id,)
    )
    await db.commit()
    return success({'token': body.token})


@router.post('/{session_id}/recorder/release')
async def recorder_release(
  session_id: int,
  body: RecorderLockBody,
  user: dict = Depends(get_current_user)
):
  """녹음 종료/일시정지 시 호출. 내 토큰일 때만 해제."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    row = await _load_own_session_for_lock(db, session_id, user)
    state = _recorder_lock_state(row)
    if state['token'] == body.token:
      await db.execute(
        "UPDATE sessions SET active_recorder_token = NULL, recorder_heartbeat_at = NULL "
        "WHERE id = ? AND active_recorder_token = ?",
        (session_id, body.token)
      )
      await db.commit()
    return success({'released': True})


_LOCK_PRIVATE_COLS = ('active_recorder_token', 'recorder_heartbeat_at', 'recorder_device_id',
                      'recorder_device_kind', 'recorder_platform', 'recorder_started_at')


def _strip_lock_cols(d: dict):
  for k in _LOCK_PRIVATE_COLS:
    d.pop(k, None)


async def session_read_allowed(row, user_id: int) -> bool:
  """이 사람이 이 노트를 **읽을 수 있는가** — 생성자가 연 범위만 연다.

  ★ 이 함수가 가시성 판정의 **단일 원천**이다. `_load_session_or_403`(상세 조회)과
    `internal/search`(Cue 가 읽는 검색)가 같이 부른다. 베껴 두면 한쪽만 고쳐져서,
    화면에서는 보이는 노트를 Cue 는 못 보거나 그 반대가 된다.
  ★ 확인 실패(None)는 **거부**다 — 확인 못 한 것을 통과시키면 검사가 없는 것과 같다.
  """
  if row['user_id'] == user_id:
    return True
  # 녹화 중은 생성자만 — 잠정 데이터 절대 노출 금지
  if row['status'] == 'recording':
    return False
  visibility = row['visibility'] if 'visibility' in row.keys() else 'L1'
  if visibility == 'L1':
    return False
  # L3 / L4: 같은 워크스페이스 멤버 → Node internal API 로 **지금** 멤버인지 확인
  #   ★ 2026-09-11 — 여태 토큰의 businessId 클레임과 비교했는데 Node 액세스 토큰에는 그 클레임이 **없다**
  #     (services/authTokens.js generateAccessToken). 그래서 user_business_id 가 늘 None 이라 화면의
  #     "워크스페이스 공개(L3)" 가 **한 번도 동작하지 않았다**(QNoteShareModal). 클레임을 넣어도 전환하면 낡는다.
  if visibility in ('L3', 'L4'):
    return await check_membership(user_id, row['business_id']) is True
  # L2: 같은 프로젝트 멤버
  if visibility == 'L2':
    proj_id = row['project_id'] if 'project_id' in row.keys() else None
    if not proj_id:
      return False
    return await _is_user_in_project(user_id, proj_id)
  return False


async def _load_session_or_403(db, session_id: int, user_id: int, user_business_id: Optional[int] = None, *, access: str = 'write') -> aiosqlite.Row:
  """세션 로딩 + visibility 권한 검사 (사이클 N+14).

  정책:
    - status='recording' → owner only (편집·디버그용, 다른 사람 접근 절대 차단)
    - L1 (개인)        → owner only
    - L2 (프로젝트 팀) → owner OR same-project member (Node internal API 호출)
    - L3 (워크스페이스) → owner OR same-business 멤버
    - L4 (외부 공유)   → share_token 별도 endpoint 로만 접근. 인증 사용자도 visibility 검사 따름
                         (이 endpoint 는 인증 user 용 — L4 도 검사 path 동일하게 적용)
  """
  cursor = await db.execute('SELECT * FROM sessions WHERE id = ?', (session_id,))
  row = await cursor.fetchone()
  if not row:
    raise HTTPException(status_code=404, detail='Session not found')
  ai_usage.set_owner(row['business_id'], user_id)

  # owner 항상 통과
  if row['user_id'] == user_id:
    return row

  # ★ 2026-09-11 (Fable FAIL-2) — visibility 는 **보기만** 연다. 쓰기·녹음 제어·LLM 실행은 생성자만(PERMISSION_MATRIX §5.8).
  #   기본값을 'write' 로 둔다 — 새 라우트가 access 를 빠뜨리면 **막히는 쪽**으로 떨어진다(fail-closed).
  #   여태 이 함수가 쓰기 라우트에도 visibility 판정만 해서, L3 가 열리자 같은 워크스페이스 멤버가 남의 세션의
  #   녹음 락을 뺏고(recorder/acquire) Q&A 를 만들고 답변 생성(LLM 과금)을 부를 수 있었다. 읽기 라우트만 access='read'.
  if access != 'read':
    raise HTTPException(status_code=403, detail='owner_only')

  # 녹화 중은 owner only — 잠정 데이터 절대 노출 금지
  if row['status'] == 'recording':
    raise HTTPException(status_code=403, detail='recording_owner_only')

  if await session_read_allowed(row, user_id):
    return row
  raise HTTPException(status_code=403, detail='Forbidden')


async def _belongs_to_business(kind: str, entity_id: int, business_id: int, user_id: Optional[int] = None) -> bool:
  """이 고객이 그 워크스페이스 것인가 · 이 프로젝트를 **그 사람이 볼 수 있는가** — Node internal API.

  ★ 프로젝트는 user_id 가 꼭 있어야 한다(없으면 False). 소속만 보던 때는 숨은 프로젝트 번호로도 붙었다(D172).
    못 보는 것과 없는 것은 같은 답 — 부르는 쪽이 404 project_not_found.

  ★ 화면이 보낸 id 를 그대로 믿으면 남의 워크스페이스 번호를 붙일 수 있다.
    그 순간 그 고객·프로젝트 히스토리에 남의 회의록이 섞인다(멀티테넌트 격리 위반).
  ★ 실패하면 False 다(보수적) — 확인 못 한 것을 통과시키면 검사가 없는 것과 같다.
  """
  import httpx
  internal_key = os.environ.get('INTERNAL_API_KEY')
  if not internal_key or not entity_id or not business_id:
    return False
  if kind != 'client' and not user_id:
    return False
  path = f'client-in-business/{entity_id}/{business_id}' if kind == 'client' else f'project-visible/{entity_id}/{business_id}/{user_id}'
  # ★ 2026-09-11 — Node 주소는 billing_client._node_base() **한 곳**에서 정한다.
  #   여기만 PLANQ_BACKEND_URL(기본 3003)을 따로 읽어, 운영(.env 는 PLANQ_NODE_BASE_URL · Node 는 3004)에서
  #   프로젝트 멤버(L2)·프로젝트/고객 소속·내 프로젝트 목록 조회가 **늘 연결 실패 → 거부**였다. dev 는 Node 가 3003 이라 안 보였다.
  node_base = _node_base()
  try:
    async with httpx.AsyncClient(timeout=2.0) as client:
      r = await client.get(
        f'{node_base}/api/internal/{path}',
        headers={'x-internal-api-key': internal_key},
      )
      if r.status_code != 200:
        return False
      body = r.json()
      d = body.get('data') if isinstance(body, dict) else None
      return bool(d and d.get('ok'))
  except Exception:
    return False


async def _event_accessible(event_id: int, user_id: int, business_id: int) -> bool:
  """이 사람이 이 워크스페이스 일정을 지금 볼 수 있는가 — Node internal(일정 목록과 같은 술어). 실패 = False."""
  import httpx
  internal_key = os.environ.get('INTERNAL_API_KEY')
  if not internal_key or not event_id or not user_id or not business_id:
    return False
  try:
    async with httpx.AsyncClient(timeout=3.0) as client:
      r = await client.get(
        f'{_node_base()}/api/internal/event-access/{int(event_id)}/{int(user_id)}/{int(business_id)}',
        headers={'x-internal-api-key': internal_key},
      )
      if r.status_code != 200:
        return False
      d = (r.json() or {}).get('data') or {}
      return bool(d.get('ok'))
  except Exception:
    return False


async def _is_user_in_project(user_id: int, project_id: int) -> bool:
  """Node 백엔드의 internal API 호출하여 project membership 확인.

  Node API: GET /api/internal/project-membership/:userId/:projectId
            INTERNAL_API_KEY 헤더 필수.
  실패 시 False 반환 (보수적).
  """
  import httpx
  internal_key = os.environ.get('INTERNAL_API_KEY')
  if not internal_key:
    return False
  # ★ 2026-09-11 — Node 주소는 billing_client._node_base() **한 곳**에서 정한다.
  #   여기만 PLANQ_BACKEND_URL(기본 3003)을 따로 읽어, 운영(.env 는 PLANQ_NODE_BASE_URL · Node 는 3004)에서
  #   프로젝트 멤버(L2)·프로젝트/고객 소속·내 프로젝트 목록 조회가 **늘 연결 실패 → 거부**였다. dev 는 Node 가 3003 이라 안 보였다.
  node_base = _node_base()
  try:
    async with httpx.AsyncClient(timeout=2.0) as client:
      r = await client.get(
        f'{node_base}/api/internal/project-membership/{user_id}/{project_id}',
        headers={'x-internal-api-key': internal_key},
      )
      if r.status_code == 200:
        body = r.json()
        # Node 응답: { success: true, data: { member: bool, role: str } }
        d = body.get('data') if isinstance(body, dict) else None
        if isinstance(d, dict):
          return bool(d.get('member'))
        return False
  except Exception:
    return False
  return False


def _validate_url_ssrf(url: str) -> None:
  """SSRF 방어: https 강제 + 내부 IP 차단."""
  try:
    parsed = urlparse(url)
  except Exception:
    raise HTTPException(status_code=400, detail='invalid URL')

  if parsed.scheme != 'https':
    raise HTTPException(status_code=400, detail='only https URLs are allowed')
  if not parsed.hostname:
    raise HTTPException(status_code=400, detail='URL must have a hostname')

  hostname = parsed.hostname
  try:
    addr_infos = socket.getaddrinfo(hostname, None)
  except socket.gaierror:
    raise HTTPException(status_code=400, detail='could not resolve hostname')

  for info in addr_infos:
    ip_str = info[4][0]
    try:
      ip = ipaddress.ip_address(ip_str)
    except ValueError:
      continue
    if (
      ip.is_private
      or ip.is_loopback
      or ip.is_link_local
      or ip.is_reserved
      or ip.is_multicast
      or ip.is_unspecified
    ):
      raise HTTPException(status_code=400, detail='URL resolves to a blocked IP')


def _validate_extension(filename: str) -> str:
  if '.' not in filename:
    raise HTTPException(status_code=400, detail='file has no extension')
  ext = filename.rsplit('.', 1)[1].lower()
  if ext not in ALLOWED_EXTENSIONS:
    raise HTTPException(status_code=400, detail=f'extension .{ext} not allowed')
  return ext


# 녹음 중인 연결이 들고 있는 설정(live.py _reload_settings 가 다시 읽는 것) — 답변 언어·스타일은 답할 때마다 DB 를 읽어 필요 없다
_LIVE_SETTING_FIELDS = ('meeting_languages', 'translate_enabled', 'translation_language', 'brief', 'participants', 'pasted_context',
                        'stt_shadow', 'project_id', 'client_id', 'purpose')


def _build_field_updates(body: UpdateSessionRequest):
  """Return (fields, values) for dynamic UPDATE."""
  fields, values = [], []
  if body.title is not None:
    fields.append('title = ?'); values.append(body.title)
  # 프로젝트·고객 연결 — 소유권 검사는 라우트가 한다(여기는 SQL 조립만)
  if body.unlink_project:
    fields.append('project_id = ?'); values.append(None)
  elif body.project_id is not None:
    fields.append('project_id = ?'); values.append(body.project_id)
  if body.unlink_client:
    fields.append('client_id = ?'); values.append(None)
  elif body.client_id is not None:
    fields.append('client_id = ?'); values.append(body.client_id)
  if body.status is not None:
    fields.append('status = ?'); values.append(body.status)
  if body.brief is not None:
    _validate_brief(body.brief)
    fields.append('brief = ?'); values.append(body.brief)
  if body.participants is not None:
    _validate_participants(body.participants)
    fields.append('participants = ?'); values.append(json.dumps([p.model_dump() for p in body.participants]))
  if body.meeting_languages is not None:
    fields.append('meeting_languages = ?'); values.append(json.dumps(body.meeting_languages))
  if body.translation_language is not None:
    fields.append('translation_language = ?'); values.append(body.translation_language)
  if body.answer_language is not None:
    fields.append('answer_language = ?'); values.append(body.answer_language)
  if body.pasted_context is not None:
    _validate_pasted_context(body.pasted_context)
    fields.append('pasted_context = ?'); values.append(body.pasted_context)
  if body.capture_mode is not None:
    _validate_capture_mode(body.capture_mode)
    fields.append('capture_mode = ?'); values.append(body.capture_mode)
  if body.translate_enabled is not None:
    fields.append('translate_enabled = ?'); values.append(1 if body.translate_enabled else 0)
  if body.mark_summarized:
    fields.append("summarized_at = datetime('now')")
  if body.body is not None:
    _validate_body(body.body)
    fields.append('body = ?'); values.append(body.body)
  # 사용자 프로필 스냅샷
  if body.user_name is not None:
    fields.append('user_name = ?'); values.append(body.user_name)
  if body.user_bio is not None:
    fields.append('user_bio = ?'); values.append(body.user_bio)
  if body.user_expertise is not None:
    fields.append('user_expertise = ?'); values.append(body.user_expertise)
  if body.user_organization is not None:
    fields.append('user_organization = ?'); values.append(body.user_organization)
  if body.user_job_title is not None:
    fields.append('user_job_title = ?'); values.append(body.user_job_title)
  if body.user_language_levels is not None:
    fields.append('user_language_levels = ?'); values.append(json.dumps(body.user_language_levels))
  if body.user_expertise_level is not None:
    if body.user_expertise_level and body.user_expertise_level not in EXPERTISE_LEVELS:
      raise HTTPException(status_code=400, detail='invalid expertise_level')
    fields.append('user_expertise_level = ?'); values.append(body.user_expertise_level or None)
  if body.meeting_answer_style is not None:
    fields.append('meeting_answer_style = ?'); values.append(body.meeting_answer_style)
  if body.meeting_answer_length is not None:
    if body.meeting_answer_length and body.meeting_answer_length not in ANSWER_LENGTHS:
      raise HTTPException(status_code=400, detail='invalid answer_length')
    fields.append('meeting_answer_length = ?'); values.append(body.meeting_answer_length or None)
  if body.keywords is not None:
    cleaned = _sanitize_keywords(body.keywords)
    fields.append('keywords = ?'); values.append(json.dumps(cleaned) if cleaned else None)
  # 운영 #54 — 분류/태그
  if body.category is not None:
    fields.append('category = ?'); values.append(body.category.strip() or None)
  if body.tags is not None:
    cleaned_tags = _sanitize_tags(body.tags)
    fields.append('tags = ?'); values.append(json.dumps(cleaned_tags) if cleaned_tags else None)
  if body.purpose is not None:
    fields.append('purpose = ?'); values.append(_clean_purpose(body.purpose))
  if body.my_role is not None:
    fields.append('my_role = ?'); values.append(_clean_my_role(body.my_role))
  if body.stt_shadow is not None:
    fields.append('stt_shadow = ?'); values.append(1 if body.stt_shadow else 0)
  return fields, values


async def _check_stt_shadow(business_id, user_id, linked, purpose, participants) -> None:
  """받아쓰기 비교를 켜도 되는 노트인가 — 녹음이 시작될 때 같은 판정(stt_shadow.gate)을 한 번 더 한다."""
  why = await stt_shadow.customer_reason(business_id, user_id, linked, purpose, participants) \
    if stt_shadow.workspace_open(business_id) else 'workspace_closed'
  if why:
    raise HTTPException(status_code=400, detail=f'stt_shadow_{why}')


def _sanitize_keywords(raw: Optional[List[str]]) -> List[str]:
  if not raw:
    return []
  seen: set[str] = set()
  out: List[str] = []
  for w in raw:
    if not isinstance(w, str):
      continue
    w = ' '.join(w.split()).strip()
    if not w or len(w) < 2 or len(w) > 80:
      continue
    k = w.lower()
    if k in seen:
      continue
    seen.add(k)
    out.append(w)
    if len(out) >= 200:
      break
  return out


SESSION_PURPOSES = {'meeting', 'consultation', 'lecture', 'interview', 'memo', 'other'}


def _clean_purpose(raw: str) -> Optional[str]:
  """시작 창 «목적» 값. 빈 문자열 = 해제(NULL). 모르는 값은 400 — 조용히 버리지 않는다."""
  v = (raw or '').strip()
  if not v:
    return None
  if v not in SESSION_PURPOSES:
    raise HTTPException(status_code=400, detail='invalid purpose')
  return v


SESSION_MY_ROLES = {'answer', 'listen'}


def _clean_my_role(raw: str) -> Optional[str]:
  """«내 역할». 빈 문자열 = 해제(NULL = answer). 모르는 값은 400."""
  v = (raw or '').strip()
  if not v:
    return None
  if v not in SESSION_MY_ROLES:
    raise HTTPException(status_code=400, detail='invalid my_role')
  return v


def _sanitize_tags(raw: Optional[List[str]]) -> List[str]:
  """운영 #54 — 태그 정규화 (공백 정리·중복 제거·최대 20개·길이 1~40)."""
  if not raw:
    return []
  seen: set[str] = set()
  out: List[str] = []
  for w in raw:
    if not isinstance(w, str):
      continue
    w = ' '.join(w.split()).strip()
    if not w or len(w) > 40:
      continue
    k = w.lower()
    if k in seen:
      continue
    seen.add(k)
    out.append(w)
    if len(out) >= 20:
      break
  return out


# ─────────────────────────────────────────────────────────
# Session CRUD
# ─────────────────────────────────────────────────────────

class GenerateKeywordsRequest(BaseModel):
  brief: Optional[str] = Field(None, max_length=MAX_BRIEF_LEN)
  pasted_context: Optional[str] = Field(None, max_length=MAX_PASTED_CONTEXT_LEN)
  participants: Optional[List[Participant]] = None
  include_user_profile: Optional[bool] = True


@router.post(
  '/generate-keywords',
  # 비용폭탄 H-f — LLM(generate_vocabulary_list) per-user rate-limit. 입력 캡은 스키마 max_length +
  # generate_vocabulary_list 내부 truncate(brief[:3000]/pasted[:6000])로 이미 방어됨.
  dependencies=[Depends(rate_limit('qnote-genkeywords', per_min=10, per_day=100))],
)
async def generate_keywords(
  body: GenerateKeywordsRequest,
  request: Request,
  user: dict = Depends(get_current_user),
):
  """회의 브리프·자료·참여자·사용자 프로필에서 STT 보정용 어휘 사전을 AI로 추출.
  사용자가 검토·수정 후 세션 생성 시 전달하는 흐름."""
  # 아직 노트가 없다 — 창이 밝힌 워크스페이스가 이 사람 소속으로 **확인될 때만** 그 회사 몫으로 적는다(못 확인하면 모름).
  _biz = request.headers.get('x-workspace-id') or ''
  if _biz.isdigit() and await check_membership(user['user_id'], int(_biz)) is True:
    ai_usage.set_owner(int(_biz), user['user_id'])
  # 사용자 프로필 조회 (Node 백엔드의 User 테이블) — 미지원이면 메모리 내 user 객체 사용
  user_profile = None
  if body.include_user_profile:
    try:
      user_profile = {
        'name': user.get('name'),
        'job_title': user.get('job_title'),
        'organization': user.get('organization'),
        'expertise': user.get('expertise'),
        'bio': user.get('bio'),
      }
    except Exception:
      pass

  participants_list = None
  if body.participants:
    participants_list = [p.model_dump() for p in body.participants]

  vocab = await generate_vocabulary_list(
    brief=body.brief,
    pasted_context=body.pasted_context,
    participants=participants_list,
    user_profile=user_profile,
  )
  return success({'keywords': vocab})


@router.post(
  '',
  # 비용폭탄 H-f — 세션 생성 per-user rate-limit. voice 세션은 내부에서 generate_vocabulary_list(LLM)
  # 도 호출하므로 이 게이트가 세션 스팸 + LLM 남용을 함께 차단.
  dependencies=[Depends(rate_limit('qnote-create-session', per_min=20, per_day=200))],
)
async def create_session(body: CreateSessionRequest, user: dict = Depends(get_current_user)):
  _validate_brief(body.brief)
  _validate_pasted_context(body.pasted_context)
  _validate_participants(body.participants)
  _validate_capture_mode(body.capture_mode)
  _validate_input_type(body.input_type)
  _validate_body(body.body)

  # 비용폭탄 C1 — business_id 소유권 검증. 무검증 저장 시 남 워크스페이스로 과금·오염(Fable BLOCK2).
  #   Node 미도달/시크릿 미설정(None) → fail-open. 정의적 non-member 만 403.
  _member = await check_membership(user['user_id'], body.business_id)
  if _member is False:
    raise HTTPException(status_code=403, detail='not a member of this workspace')
  ai_usage.set_owner(body.business_id, user['user_id'])

  input_type = body.input_type or 'voice'
  is_text = input_type == 'text'

  language = 'multi'
  if body.meeting_languages and len(body.meeting_languages) == 1:
    language = body.meeting_languages[0]

  participants_json = json.dumps([p.model_dump() for p in body.participants]) if body.participants else None
  languages_json = json.dumps(body.meeting_languages) if body.meeting_languages else None
  # text 메모는 capture_mode 자동 'text', voice 는 기존 default 'microphone'
  capture_mode = body.capture_mode or ('text' if is_text else 'microphone')
  if is_text and capture_mode != 'text':
    raise HTTPException(status_code=400, detail='text input must have capture_mode=text')

  # 새 필드 검증
  if body.user_expertise_level and body.user_expertise_level not in EXPERTISE_LEVELS:
    raise HTTPException(status_code=400, detail='invalid expertise_level')
  if body.meeting_answer_length and body.meeting_answer_length not in ANSWER_LENGTHS:
    raise HTTPException(status_code=400, detail='invalid answer_length')
  language_levels_json = json.dumps(body.user_language_levels) if body.user_language_levels else None

  # voice 만 keywords 자동 생성 — text 메모는 STT 없으므로 어휘사전 불필요
  keywords_list = _sanitize_keywords(body.keywords)
  if not is_text and not keywords_list and (body.brief or body.pasted_context or body.participants or body.user_bio or body.user_expertise):
    try:
      user_profile = {}
      if body.user_name: user_profile['name'] = body.user_name
      if body.user_job_title: user_profile['job_title'] = body.user_job_title
      if body.user_organization: user_profile['organization'] = body.user_organization
      if body.user_expertise: user_profile['expertise'] = body.user_expertise
      if body.user_bio: user_profile['bio'] = body.user_bio
      auto_keywords = await generate_vocabulary_list(
        brief=body.brief,
        pasted_context=body.pasted_context,
        participants=[p.model_dump() for p in body.participants] if body.participants else None,
        user_profile=user_profile or None,
        meeting_languages=body.meeting_languages,
      )
      keywords_list = _sanitize_keywords(auto_keywords)
    except Exception as _e:
      keywords_list = []
  keywords_json = json.dumps(keywords_list) if keywords_list else None

  # 운영 #54 — 분류/태그 (생성 시 선택)
  category_val = (body.category.strip() or None) if body.category else None
  tags_list = _sanitize_tags(body.tags)
  tags_json = json.dumps(tags_list) if tags_list else None
  purpose_val = _clean_purpose(body.purpose) if body.purpose is not None else None
  my_role_val = _clean_my_role(body.my_role) if body.my_role is not None else None

  # text 메모는 STT 단계 X → 'active' 로 바로 진입 (사용자 입력 중)
  # voice 는 기존 그대로 'prepared' → 사용자가 "녹음 시작" 누르면 'recording'
  initial_status = 'active' if is_text else 'prepared'
  translate_enabled_int = 1 if body.translate_enabled else 0   # #241 — 미지정이면 OFF

  # 연결 대상 소속 검증 — PUT 과 같은 술어. 남의 워크스페이스 프로젝트/고객에 못 붙인다.
  if body.project_id is not None and not await _belongs_to_business('project', body.project_id, body.business_id, user['user_id']):
    raise HTTPException(status_code=404, detail='project_not_found')
  if body.client_id is not None and not await _belongs_to_business('client', body.client_id, body.business_id):
    raise HTTPException(status_code=403, detail='client_not_in_workspace')
  if body.stt_shadow:
    await _check_stt_shadow(body.business_id, user['user_id'], (body.project_id, body.client_id, body.event_id), purpose_val,
                            [p.model_dump() for p in body.participants or []])
  # 미팅 준비 — 일정은 «지금 내가 볼 수 있는 이 워크스페이스 일정» 만(docs/QNOTE_MEETING_PREP_DESIGN.md §6)
  if body.event_id is not None:
    if is_text:
      raise HTTPException(status_code=400, detail='event_id only allowed for voice notes')
    if not await _event_accessible(body.event_id, user['user_id'], body.business_id):
      raise HTTPException(status_code=403, detail='event_not_accessible')
    async with db_connect() as db:
      db.row_factory = aiosqlite.Row
      cur = await db.execute(
        "SELECT * FROM sessions WHERE business_id = ? AND user_id = ? AND event_id = ? "
        "AND COALESCE(input_type, 'voice') <> 'text' ORDER BY id DESC LIMIT 1",
        (body.business_id, user['user_id'], body.event_id))
      existing = await cur.fetchone()
      if existing:
        d = _deserialize_session(existing, user['user_id'])
        d['existing'] = True
        return success(d)

  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    # linked_voice_session_id 검증 (text 메모만 의미 있음)
    if body.linked_voice_session_id is not None and not is_text:
      raise HTTPException(status_code=400, detail='linked_voice_session_id only allowed for text input')
    await _validate_linked_voice_session(db, body.linked_voice_session_id, body.business_id, user['user_id'])

    try:
     cursor = await db.execute(
      '''INSERT INTO sessions
           (business_id, user_id, title, language, status, brief, participants,
            meeting_languages, translation_language, answer_language, pasted_context, capture_mode,
            user_name, user_bio, user_expertise, user_organization, user_job_title,
            user_language_levels, user_expertise_level, meeting_answer_style, meeting_answer_length,
            keywords, input_type, translate_enabled, linked_voice_session_id, body, category, tags,
            project_id, client_id, purpose, my_role, event_id, stt_shadow)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)''',
      (
        body.business_id, user['user_id'], body.title, language, initial_status,
        body.brief, participants_json, languages_json,
        body.translation_language, body.answer_language, body.pasted_context, capture_mode,
        body.user_name, body.user_bio, body.user_expertise, body.user_organization, body.user_job_title,
        language_levels_json, body.user_expertise_level,
        body.meeting_answer_style, body.meeting_answer_length,
        keywords_json,
        input_type, translate_enabled_int, body.linked_voice_session_id, body.body,
        category_val, tags_json,
        body.project_id, body.client_id, purpose_val, my_role_val, body.event_id, 1 if body.stt_shadow else 0,
      )
     )
    except sqlite3.IntegrityError:
      # 같은 일정 노트를 동시에 만든 다른 요청이 먼저 넣었다 — 그 노트를 돌려준다(uq_sessions_event)
      if body.event_id is None:
        raise
      cur = await db.execute(
        "SELECT * FROM sessions WHERE business_id = ? AND user_id = ? AND event_id = ? ORDER BY id DESC LIMIT 1",
        (body.business_id, user['user_id'], body.event_id))
      d = _deserialize_session(await cur.fetchone(), user['user_id'])
      d['existing'] = True
      return success(d)
    await db.commit()
    session_id = cursor.lastrowid
    cursor = await db.execute('SELECT * FROM sessions WHERE id = ?', (session_id,))
    row = await cursor.fetchone()
    return success(_deserialize_session(row, user['user_id']))


@router.get('/me/recent-memos')
async def list_my_recent_memos(
  business_id: int = Query(...),
  limit: int = Query(10, ge=1, le=50),
  q: Optional[str] = Query(None, max_length=100),
  user: dict = Depends(get_current_user),
):
  """본인의 최근 text 메모 목록 (Quick Capture 검색바 + 자동 이어쓰기 용).

  - input_type='text' 만
  - user_id = 본인
  - status IN ('active', 'completed')  — 작성중/완료 둘 다
  - 최근 updated_at 순
  - q 입력 시 title / body LIKE 부분일치 (대소문자 무시, % escape)
  """
  conds = ['business_id = ?', 'user_id = ?', "input_type = 'text'", "status IN ('active','completed')"]
  params: list = [business_id, user['user_id']]
  if q and q.strip():
    needle = q.strip()
    # SQL LIKE wildcard escape — %, _, \ 안전 처리
    needle = needle.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')
    conds.append("(LOWER(IFNULL(title,'')) LIKE LOWER(?) ESCAPE '\\' OR LOWER(IFNULL(body,'')) LIKE LOWER(?) ESCAPE '\\')")
    params.extend([f'%{needle}%', f'%{needle}%'])

  where_sql = ' AND '.join(conds)
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cursor = await db.execute(
      # id DESC fallback — 같은 초에 INSERT 된 메모도 안정적 정렬 (큰 id = 최신)
      f'SELECT * FROM sessions WHERE {where_sql} ORDER BY updated_at DESC, id DESC LIMIT ?',
      [*params, limit],
    )
    rows = await cursor.fetchall()
    return success([_deserialize_session(r, user['user_id']) for r in rows])


@router.get('')
async def list_sessions(
  business_id: int = Query(...),
  page: int = Query(1, ge=1),
  limit: int = Query(20, ge=1, le=100),
  scope: str = Query('mine', pattern='^(mine|shared|all)$'),
  visibility: Optional[str] = Query(None, pattern='^L[1-4]$'),
  # 운영 신고 2026-09-03 — 프로젝트·고객 히스토리와 목록 검색.
  #   연결만 만들고 거를 수가 없으면 "히스토리에 쌓인다" 가 성립하지 않는다.
  project_id: Optional[int] = Query(None),
  client_id: Optional[int] = Query(None),
  q: Optional[str] = Query(None, max_length=100),
  # 2026-12-14 미팅 준비 — 일정의 «내» 준비 노트 찾기. 남의 노트 존재 여부도 알리지 않게 scope 를 mine 으로 고정한다.
  event_id: Optional[int] = Query(None, gt=0),
  user: dict = Depends(get_current_user)
):
  """세션 목록 (사이클 N+14 visibility 통합).

  scope:
    - mine   — 내가 만든 session 만 (개인 보관함 sessions 탭이 사용)
    - shared — 다른 사람이 만들었지만 내가 볼 수 있는 (L2 멤버 / L3 워크스페이스)
    - all    — mine + shared
  visibility: 특정 level 만 필터 (개인 보관함 'L1' 으로 호출)
  """
  offset = (page - 1) * limit
  uid = user['user_id']
  if event_id:
    scope = 'mine'

  # ★ 2026-09-11 (Fable FAIL-1) — 남의 세션이 섞이는 범위(shared·all)는 **그 워크스페이스의 현재 멤버**만.
  #   여태 business_id 에 대한 소속을 보지 않아 비소속자·해제된 멤버·고객에게도 그 워크스페이스의 L3 세션이
  #   목록으로 나갔다(share_token·녹음 락 토큰 포함). 상세 판정(_load_session_or_403 L3)과 같은 술어.
  if scope != 'mine' and await check_membership(uid, business_id) is not True:
    raise HTTPException(status_code=403, detail='Forbidden')

  # base WHERE: business_id 동일
  conds = ['business_id = ?']
  params: list = [business_id]

  # scope 분기
  if scope == 'mine':
    conds.append('user_id = ?')
    params.append(uid)
  elif scope == 'shared':
    # 본인 소유 제외 + 권한 통과 (L3 항상 OK, L2 는 my project IDs)
    my_proj_ids = await _get_user_project_ids(uid, business_id)
    if my_proj_ids:
      placeholders = ','.join(['?'] * len(my_proj_ids))
      conds.append(f"user_id <> ? AND (visibility = 'L3' OR (visibility = 'L2' AND project_id IN ({placeholders})))")
      params.append(uid)
      params.extend(my_proj_ids)
    else:
      conds.append("user_id <> ? AND visibility = 'L3'")
      params.append(uid)
  else:  # all
    my_proj_ids = await _get_user_project_ids(uid, business_id)
    if my_proj_ids:
      placeholders = ','.join(['?'] * len(my_proj_ids))
      conds.append(f"(user_id = ? OR visibility = 'L3' OR (visibility = 'L2' AND project_id IN ({placeholders})))")
      params.append(uid)
      params.extend(my_proj_ids)
    else:
      conds.append("(user_id = ? OR visibility = 'L3')")
      params.append(uid)

  if visibility:
    conds.append('visibility = ?')
    params.append(visibility)
  if project_id:
    conds.append('project_id = ?')
    params.append(project_id)
  if client_id:
    conds.append('client_id = ?')
    params.append(client_id)
  if event_id:
    conds.append('event_id = ?')
    params.append(event_id)
  if q and q.strip():
    # LIKE 와일드카드 이스케이프 — 사용자가 %  를 치면 전부 매치되면 안 된다
    needle = q.strip().replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')
    conds.append("(LOWER(IFNULL(title,'')) LIKE LOWER(?) ESCAPE '\\' "
                 # 적은 글은 내 노트에서만 찾는다 — 남의 노트가 걸리면 그 글에 그 낱말이 있다는 것이 샌다
                 "OR (user_id = ? AND LOWER(IFNULL(brief,'')) LIKE LOWER(?) ESCAPE '\\') "
                 "OR LOWER(IFNULL(body,'')) LIKE LOWER(?) ESCAPE '\\')")
    params.extend([f'%{needle}%', uid, f'%{needle}%', f'%{needle}%'])

  where_sql = ' AND '.join(conds)

  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cursor = await db.execute(
      f'SELECT * FROM sessions WHERE {where_sql} ORDER BY created_at DESC LIMIT ? OFFSET ?',
      tuple(params + [limit, offset])
    )
    rows = await cursor.fetchall()
    cursor = await db.execute(
      f'SELECT COUNT(*) as cnt FROM sessions WHERE {where_sql}',
      tuple(params)
    )
    total = (await cursor.fetchone())['cnt']

    # 미팅 준비 메모 수 — 내 노트일 때만(본문은 싣지 않는다 · 수만)
    my_ids = [r['id'] for r in rows if r['user_id'] == uid]
    prep_counts: dict = {}
    if my_ids:
      ph = ','.join(['?'] * len(my_ids))
      cur2 = await db.execute(
        f'SELECT session_id, COUNT(*) AS n FROM prep_notes WHERE user_id = ? AND session_id IN ({ph}) GROUP BY session_id',
        tuple([uid] + my_ids))
      prep_counts = {x['session_id']: x['n'] for x in await cur2.fetchall()}

    def _for_viewer(r):
      d = _deserialize_session(r, uid)
      # 녹음 락 토큰은 누구에게도 내보내지 않는다(상세 GET 과 같은 규칙) · 외부 공유 링크는 생성자에게만
      # 목록 «녹음 중» 배지는 status 가 아니라 **살아 있는 잠금**으로(M5 — q-note 가 죽었다 살아나면 status 가 남는다).
      #   어느 기기인지는 생성자에게만(공개 범위 독자에겐 녹음 여부만).
      _ls = _reg.lock_state(r)
      d['recorder_live'] = bool(_ls['active'])
      _strip_lock_cols(d)
      if d.get('user_id') == uid and _ls['active']:
        d['recorder_device_kind'] = _ls['device_kind']
        d['recorder_platform'] = _ls['platform']
      if d.get('user_id') != uid:
        d.pop('share_token', None)
        d.pop('event_id', None)
      else:
        d['prep_count'] = prep_counts.get(r['id'], 0)
      return d

    return success(
      [_for_viewer(r) for r in rows],
      pagination={'page': page, 'limit': limit, 'total': total}
    )


async def _get_user_project_ids(user_id: int, business_id: int) -> list:
  """Node API 호출 — 사용자가 속한 project IDs (해당 business 내).

  INTERNAL_API_KEY 사용. 실패 시 빈 리스트 (보수적).
  """
  import httpx
  internal_key = os.environ.get('INTERNAL_API_KEY')
  if not internal_key:
    return []
  # ★ 2026-09-11 — Node 주소는 billing_client._node_base() **한 곳**에서 정한다.
  #   여기만 PLANQ_BACKEND_URL(기본 3003)을 따로 읽어, 운영(.env 는 PLANQ_NODE_BASE_URL · Node 는 3004)에서
  #   프로젝트 멤버(L2)·프로젝트/고객 소속·내 프로젝트 목록 조회가 **늘 연결 실패 → 거부**였다. dev 는 Node 가 3003 이라 안 보였다.
  node_base = _node_base()
  try:
    async with httpx.AsyncClient(timeout=2.0) as client:
      r = await client.get(
        f'{node_base}/api/internal/user-project-ids/{user_id}',
        params={'business_id': business_id},
        headers={'x-internal-api-key': internal_key},
      )
      if r.status_code == 200:
        body = r.json()
        # Node 응답: { success: true, data: { project_ids: [...] } }
        d = body.get('data') if isinstance(body, dict) else None
        ids = (d or {}).get('project_ids') or []
        return [int(x) for x in ids if isinstance(x, int) or (isinstance(x, str) and x.isdigit())]
  except Exception:
    return []
  return []


@router.get('/{session_id}')
async def get_session(
  session_id: int,
  mine_token: str | None = None,
  device_id: str | None = None,
  user: dict = Depends(get_current_user)
):
  # mine_token — 호출한 탭이 쥐고 있다고 믿는 녹음 락 토큰. 서버가 대조해서 `mine` 만 돌려준다
  #   (토큰 자체는 절대 내보내지 않는다 — 그것을 알면 남의 녹음을 끊을 수 있는 능력이라서다).
  #   ★ 2026-08-27 운영 #388 — 이것이 없어서 "락이 살아있다" 와 "남이 쥐고 있다" 를 구분 못 했다.
  #   앱이 재시작되면 탭의 ref 는 날아가지만 서버 락은 stale(12s) 까지 남는다. 그 창에서
  #   폴링이 active=True 만 보고 "다른 탭/기기에서 녹음 중" 을 띄웠다 — **자기 락에 자기가 막힌 것.**
  #   (Irene: "나만 보고 있는데 이런게 떠")
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    row = await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'), access='read')

    cursor = await db.execute(
      'SELECT * FROM utterances WHERE session_id = ? ORDER BY id ASC',
      (session_id,)
    )
    utterances = [dict(r) for r in await cursor.fetchall()]

    cursor = await db.execute(
      '''SELECT id, filename, original_filename, file_size, mime_type, status,
                source_type, source_url, title, error_message, chunk_count, indexed_at, created_at, workspace_file_id
         FROM documents WHERE session_id = ? ORDER BY id ASC''',
      (session_id,)
    )
    documents = [dict(r) for r in await cursor.fetchall()]

    cursor = await db.execute(
      'SELECT id, deepgram_speaker_id, participant_name, is_self, matched_user_id, matched_kind, name_source, match_similarity '
      'FROM speakers WHERE session_id = ? ORDER BY id ASC',
      (session_id,)
    )
    speakers = [dict(r) for r in await cursor.fetchall()]
    # 자동 인식 흔적(누구로·어떻게·유사도)은 **생성자만** 본다 — 열람자에게는 이름만 (VOICE_PROFILE_DESIGN §4-1)
    if row['user_id'] != user['user_id']:
      for sp in speakers:
        for k in ('matched_user_id', 'matched_kind', 'name_source', 'match_similarity'):
          sp.pop(k, None)

    # 답변이 있는 질문들 — 프론트가 "답변 보기" 버튼 상태 초기화에 사용
    cursor = await db.execute(
      '''SELECT utterance_id, answer_text, answer_tier, matched_qa_id
         FROM detected_questions
         WHERE session_id = ? AND utterance_id IS NOT NULL AND answer_text IS NOT NULL''',
      (session_id,)
    )
    detected_questions = [dict(r) for r in await cursor.fetchall()]
    # AI 가 정리한 질문 / 사용자가 고친 질문 — 새로고침 뒤에도 카드가 같은 문장을 보인다(답 유무와 무관).
    cursor = await db.execute(
      '''SELECT utterance_id, question_text, question_interpreted, interpret_status, answer_basis, question_edited
         FROM detected_questions
         WHERE session_id = ? AND utterance_id IS NOT NULL
           AND (interpret_status IS NOT NULL OR answer_basis = 'edited')''',
      (session_id,)
    )
    from services.llm_service import is_incomplete_question
    question_interpretations = []
    for r in await cursor.fetchall():
      qi = dict(r)
      qt = qi.pop('question_text', '') or ''
      qi['incomplete'] = bool(qi.get('interpret_status') == 'unclear' and is_incomplete_question(qt))
      question_interpretations.append(qi)

    data = _deserialize_session(row, user['user_id'])
    data['utterances'] = utterances
    # 번역이 빠진 줄 — 화면은 이 목록만 보고 «번역 못 함»·[다시 번역] 을 그린다(판정은 서버 한 곳). 다시 번역은 생성자만.
    if row['user_id'] == user['user_id']:
      from services.retranslate import missing_ids
      data['untranslated_ids'] = await missing_ids(db, row)
    data['documents'] = documents
    data['speakers'] = speakers
    data['detected_questions'] = detected_questions
    data['question_interpretations'] = question_interpretations
    lock_state = _recorder_lock_state(row)
    # mine — 이 락을 쥔 것이 호출자 자신인가(토큰을 보내지 않았으면 False) · same_device — 이 기기의 다른 탭인가.
    #   어느 기기인지(device_kind·platform)는 생성자에게만.
    _pl = _reg.public_lock(lock_state, mine_token, device_id)
    if row['user_id'] != user['user_id']:
      _pl = {'active': _pl['active'], 'heartbeat_at': _pl['heartbeat_at'], 'mine': False}
    data['recorder_lock'] = _pl
    _strip_lock_cols(data)
    # 외부 공유 링크(L4 share_token)는 생성자만 — 그 토큰을 알면 무인증으로 여는 링크 그 자체다.
    if row['user_id'] != user['user_id']:
      data.pop('share_token', None)
      data.pop('event_id', None)   # 미팅 준비 일정 연결은 생성자 것
      _np.strip_for_viewer(data)   # 붙인 자료 이름·AI 답까지 — 목록이 다 붙은 뒤에 한 번 더
    return success(data)


@router.put('/{session_id}')
async def update_session(
  session_id: int,
  body: UpdateSessionRequest,
  user: dict = Depends(get_current_user)
):
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    row = await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))
    # Q Note 는 본인 도구 — visibility 는 read 권한만 부여. 편집은 owner only (memo 이든 회의이든)
    if row['user_id'] != user['user_id']:
      raise HTTPException(status_code=403, detail='owner_only')

    # ★ 연결 대상이 **내 워크스페이스 것**인지 확인한다. 화면이 보낸 번호를 그대로 쓰지 않는다.
    biz_id = row['business_id'] if 'business_id' in row.keys() else None
    #   지금 연결된 번호를 그대로 다시 싣는 저장은 막지 않는다(D172 — 그사이 못 보게 된 프로젝트여도 글은 고친다).
    if body.project_id is not None and not body.unlink_project and body.project_id != row['project_id']:
      if not await _belongs_to_business('project', body.project_id, biz_id, user['user_id']):
        raise HTTPException(status_code=404, detail='project_not_found')
    if body.client_id is not None and not body.unlink_client:
      if not await _belongs_to_business('client', body.client_id, biz_id):
        raise HTTPException(status_code=403, detail='client_not_in_workspace')

    # 녹음 방식은 «준비 상태 + 발화 0» 일 때만 바꾼다(2026-12-14 미팅 준비 — 데스크탑에서 준비, 폰으로 녹음).
    #   녹음 뒤 바꾸면 화자 구분이 섞인다(2026-11-08 편집 잠금의 이유) — 같은 값은 그대로 통과.
    if body.capture_mode is not None and body.capture_mode != row['capture_mode']:
      cur_u = await db.execute('SELECT COUNT(*) AS n FROM utterances WHERE session_id = ?', (session_id,))
      n_utt = (await cur_u.fetchone())['n']
      if row['status'] != 'prepared' or n_utt > 0 or (row['input_type'] or 'voice') == 'text' \
          or body.capture_mode not in ('microphone', 'web_conference'):
        raise HTTPException(status_code=400, detail='capture_mode_locked')

    if body.stt_shadow:
      def _eff(k):
        v = getattr(body, k)
        return row[k] if v is None else v
      await _check_stt_shadow(
        biz_id, user['user_id'],
        (None if body.unlink_project else _eff('project_id'), None if body.unlink_client else _eff('client_id'), row['event_id']),
        _eff('purpose'),
        [p.model_dump() for p in body.participants] if body.participants is not None else json.loads(row['participants'] or '[]'))

    fields, values = _build_field_updates(body)
    if fields:
      fields.append("updated_at = datetime('now')")
      values.append(session_id)
      await db.execute(
        f'UPDATE sessions SET {", ".join(fields)} WHERE id = ?',
        values
      )
      await db.commit()
      # 녹음 중이면 녹음하는 기기에 알린다 — 이 저장이 다른 기기·다른 창에서 왔어도(2026-12-23)
      if any(getattr(body, f) is not None for f in _LIVE_SETTING_FIELDS):
        _reg.request_reload(session_id)
      elif body.keywords is not None:
        _reg.request_reload(session_id, 2.5)   # 어휘는 한 단어씩 저장된다 — 단어마다 다시 잇지 않게 모은다

    cursor = await db.execute('SELECT * FROM sessions WHERE id = ?', (session_id,))
    result = _deserialize_session(await cursor.fetchone(), user['user_id'])

  # 세션이 completed 로 전환되는 시점에 배치 화자 병합 실행 (D-3)
  if body.status == 'completed':
    try:
      task = asyncio.create_task(_finalize_speakers(session_id))
      task.add_done_callback(log_task_exception)
    except Exception:
      pass  # 병합 실패는 세션 종료를 막지 않음

  return success(result)


async def _finalize_speakers(session_id: int) -> None:
  """회의 종료 — ① 같은 사람 화자 병합 → ② 아직 이름 없는 화자를 목소리 프로필로 한 번 더 (VOICE_PROFILE_DESIGN §3-2).
  순서가 중요하다: 병합 전에 이름을 붙이면 같은 사람의 둘째 조각이 «이미 이름 있음» 이라 병합에서 빠진다."""
  from services.voice_profile import name_speakers_after_meeting
  await cluster_and_merge_speakers(session_id)
  await name_speakers_after_meeting(session_id)


@router.delete('/{session_id}')
async def delete_session(session_id: int, user: dict = Depends(get_current_user)):
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    row = await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))
    # Q Note 는 본인 도구 — 삭제도 owner only (다른 사람이 L3 공유받았다고 지우면 안 됨)
    if row['user_id'] != user['user_id']:
      raise HTTPException(status_code=403, detail='owner_only')
    # voice session 삭제 시 이를 link 한 text 메모들의 reference 를 NULL 로 정리 (FK 위반 방지)
    await db.execute(
      'UPDATE sessions SET linked_voice_session_id = NULL WHERE linked_voice_session_id = ?',
      (session_id,),
    )
    await db.execute('DELETE FROM note_asks WHERE session_id = ?', (session_id,))
    await db.execute('DELETE FROM prep_notes WHERE session_id = ?', (session_id,))
    await db.execute('DELETE FROM sessions WHERE id = ?', (session_id,))
    await db.commit()
  await stt_shadow.forget(session_id=session_id)
  return success({'id': session_id})


# ─────────────────────────────────────────────────────────
# Visibility 변경 + 공유 (사이클 N+14)
# 정책:
#   - owner 만 변경 가능
#   - status='recording' → 변경 차단 (잠정 데이터)
#   - L2 선택 시 project_id 필수
#   - 외부 참석자 (participants 에 external) + L3/L4 → shared_consent=1 필수
# ─────────────────────────────────────────────────────────

class VisibilityChangeBody(BaseModel):
  # N+67 — L4 통일 (외부 공유). L4 선택 시 자동으로 share_token 발급.
  visibility: str = Field(..., pattern='^L[1-4]$')
  project_id: Optional[int] = None
  shared_consent: Optional[bool] = None


@router.put('/{session_id}/visibility')
async def change_visibility(
  session_id: int,
  body: VisibilityChangeBody,
  user: dict = Depends(get_current_user),
):
  """Q Note session 공유 범위 변경 (L1/L2/L3/L4).

  N+67 — L4 통일. L4 선택 시 share_token 자동 발급 (POST /share 와 같은 결과).
  """
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cursor = await db.execute('SELECT * FROM sessions WHERE id = ?', (session_id,))
    row = await cursor.fetchone()
    if not row:
      raise HTTPException(status_code=404, detail='Session not found')
    if row['user_id'] != user['user_id']:
      raise HTTPException(status_code=403, detail='owner_only')
    if row['status'] == 'recording':
      raise HTTPException(status_code=400, detail='cannot_change_while_recording')

    new_vis = body.visibility
    new_proj_id = body.project_id

    # ★ 2026-09-13 — **공개 범위를 바꾸는 것이 연결을 끊어서는 안 된다.**
    #   여태 L2 가 아니면 `new_proj_id = None` 으로 덮어써서, 프로젝트에 연결해 둔 회의록을
    #   "워크스페이스 공개(L3)" 로 바꾸는 순간 project_id 가 NULL 이 됐다 — 그 노트는 프로젝트
    #   노트 탭·프로젝트 히스토리에서 **말없이 사라졌다**(실측 2026-09-13: 픽스처가 0건으로 떨어짐).
    #   한 컬럼에 뜻이 둘 섞여 있던 것이다: `project_id` 는 **연결**이고 `visibility` 는 **공개 범위**다.
    #   L2 는 "그 프로젝트 팀에게만" 이라 연결이 반드시 있어야 한다 — 그것만 요구한다.
    #   연결을 푸는 문은 따로 있다(PUT /:id 의 `unlink_project`).
    cur_proj_id = row['project_id'] if 'project_id' in row.keys() else None
    # 새로 거는 프로젝트는 볼 수 있어야 한다 — 여태 L2 가 아니면 받은 번호를 그대로 저장했다(다른 회사 것도 · D172)
    if new_proj_id is not None and new_proj_id != cur_proj_id:
      if not await _belongs_to_business('project', new_proj_id, row['business_id'], user['user_id']):
        raise HTTPException(status_code=404, detail='project_not_found')
    if new_vis == 'L2':
      if not new_proj_id:
        new_proj_id = cur_proj_id
      if not new_proj_id:
        raise HTTPException(status_code=400, detail='project_id_required_for_L2')
      if not await _is_user_in_project(user['user_id'], new_proj_id):
        raise HTTPException(status_code=403, detail='not_a_project_member')
    elif new_proj_id is None:
      new_proj_id = cur_proj_id

    # 외부 참석자 동의 검사 — L3/L4 공유 시
    if new_vis in ('L3', 'L4'):
      participants_raw = row['participants'] if 'participants' in row.keys() else None
      has_external = False
      if participants_raw:
        try:
          participants = json.loads(participants_raw) if isinstance(participants_raw, str) else participants_raw
          if isinstance(participants, list):
            has_external = any(p.get('external') or p.get('is_external') for p in participants)
        except Exception:
          has_external = False
      if has_external and not body.shared_consent and not row['shared_consent']:
        raise HTTPException(status_code=400, detail='external_consent_required')

    shared_consent = 1 if body.shared_consent else (row['shared_consent'] or 0)

    # N+67 — L4 선택 시 share_token 자동 발급 (없으면)
    new_share_token = row['share_token'] if 'share_token' in row.keys() else None
    new_shared_at = row['shared_at'] if 'shared_at' in row.keys() else None
    if new_vis == 'L4' and not new_share_token:
      import secrets
      new_share_token = secrets.token_urlsafe(32)
      await db.execute(
        """UPDATE sessions
           SET visibility = ?, project_id = ?, shared_consent = ?,
               share_token = ?, shared_at = datetime('now'),
               updated_at = datetime('now')
           WHERE id = ?""",
        (new_vis, new_proj_id, shared_consent, new_share_token, session_id)
      )
    else:
      await db.execute(
        """UPDATE sessions
           SET visibility = ?, project_id = ?, shared_consent = ?, updated_at = datetime('now')
           WHERE id = ?""",
        (new_vis, new_proj_id, shared_consent, session_id)
      )
    await db.commit()
    cursor = await db.execute('SELECT * FROM sessions WHERE id = ?', (session_id,))
    updated = await cursor.fetchone()
    return success(_deserialize_session(updated, user['user_id']))


@router.post('/{session_id}/share')
async def create_share_token(session_id: int, user: dict = Depends(get_current_user)):
  """L4 (외부 공유 링크) 활성화 — share_token 발급.

  visibility 도 L4 로 표시되지만 L1/L2/L3 컬럼은 따로 유지 (token 폐기 시 복원).
  """
  import secrets
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cursor = await db.execute('SELECT * FROM sessions WHERE id = ?', (session_id,))
    row = await cursor.fetchone()
    if not row:
      raise HTTPException(status_code=404, detail='Session not found')
    if row['user_id'] != user['user_id']:
      raise HTTPException(status_code=403, detail='owner_only')
    if row['status'] == 'recording':
      raise HTTPException(status_code=400, detail='cannot_share_while_recording')
    # 외부 참석자가 있는 회의록 — 공개 범위(L3/L4)를 넓힐 때와 **같은 동의 검사**. 외부 링크는 그보다 더 넓은데
    #   여기만 이 검사가 없어 동의 없이 외부 참석자 발언 전문이 링크로 나갔다(2026-09-27 점검).
    participants_raw = row['participants'] if 'participants' in row.keys() else None
    has_external = False
    if participants_raw:
      try:
        participants = json.loads(participants_raw) if isinstance(participants_raw, str) else participants_raw
        if isinstance(participants, list):
          has_external = any(p.get('external') or p.get('is_external') for p in participants)
      except Exception:
        has_external = False
    if has_external and not row['shared_consent']:
      raise HTTPException(status_code=400, detail='external_consent_required')

    if row['share_token']:
      return success({'share_token': row['share_token'], 'shared_at': row['shared_at']})

    token = secrets.token_urlsafe(32)
    now = 'datetime("now")'
    await db.execute(
      f"""UPDATE sessions
          SET share_token = ?, shared_at = {now}, updated_at = {now}
          WHERE id = ?""",
      (token, session_id)
    )
    await db.commit()
    return success({'share_token': token})


@router.delete('/{session_id}/share')
async def revoke_share_token(session_id: int, user: dict = Depends(get_current_user)):
  """share_token 폐기 — L4 비활성화. visibility 는 그대로 유지."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cursor = await db.execute('SELECT * FROM sessions WHERE id = ?', (session_id,))
    row = await cursor.fetchone()
    if not row:
      raise HTTPException(status_code=404, detail='Session not found')
    if row['user_id'] != user['user_id']:
      raise HTTPException(status_code=403, detail='owner_only')
    await db.execute(
      """UPDATE sessions
         SET share_token = NULL, shared_at = NULL, share_expires_at = NULL,
             updated_at = datetime('now')
         WHERE id = ?""",
      (session_id,)
    )
    await db.commit()
    return success({'revoked': True})


# ─────────────────────────────────────────────────────────
# Documents (회의 자료)
# ─────────────────────────────────────────────────────────

@router.post('/{session_id}/documents')
async def upload_document(
  session_id: int,
  file: UploadFile = File(...),
  user: dict = Depends(get_current_user)
):
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    session = await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))
    business_id = session['business_id']

    # 세션당 자료 상한 — 파일 읽기 전에 검사해 낭비 차단 (H-f, KB 비용 폭탄 방지)
    cur = await db.execute('SELECT COUNT(*) FROM documents WHERE session_id = ?', (session_id,))
    doc_count = (await cur.fetchone())[0]
    if doc_count >= MAX_DOCS_PER_SESSION:
      raise HTTPException(status_code=400, detail=f'too many documents (max {MAX_DOCS_PER_SESSION})')

    original_name = file.filename or 'unnamed'
    ext = _validate_extension(original_name)

    # Read file with size guard
    content = await file.read()
    if len(content) > MAX_FILE_SIZE:
      raise HTTPException(status_code=400, detail=f'file exceeds {MAX_FILE_SIZE // (1024*1024)}MB limit')
    if len(content) == 0:
      raise HTTPException(status_code=400, detail='empty file')

    # Save to disk with UUID filename
    session_dir = os.path.join(UPLOADS_ROOT, str(business_id), str(session_id))
    os.makedirs(session_dir, exist_ok=True)
    stored_filename = f'{uuid.uuid4().hex}.{ext}'
    stored_path = os.path.join(session_dir, stored_filename)
    with open(stored_path, 'wb') as f:
      f.write(content)

    cursor = await db.execute(
      '''INSERT INTO documents
           (business_id, user_id, session_id, filename, original_filename,
            file_size, mime_type, status, source_type, title)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 'file', ?)''',
      (
        business_id, user['user_id'], session_id,
        stored_filename, original_name,
        len(content), file.content_type or 'application/octet-stream',
        original_name,
      )
    )
    await db.commit()
    doc_id = cursor.lastrowid

    cursor = await db.execute(
      '''SELECT id, filename, original_filename, file_size, mime_type, status,
                source_type, source_url, title, error_message, chunk_count, indexed_at, created_at
         FROM documents WHERE id = ?''',
      (doc_id,)
    )
    doc_dict = dict(await cursor.fetchone())

  # Background ingest — 예외 silent drop 방지를 위해 add_done_callback
  task = asyncio.create_task(ingest_document(doc_id))
  task.add_done_callback(log_task_exception)

  # Drive 자동 저장 — Node 백엔드에 sync 요청 (실패해도 로컬 ingest 는 지속)
  sync_task = asyncio.create_task(_sync_to_drive(
    business_id=business_id,
    session_id=session_id,
    session_title=session.get('title') if isinstance(session, dict) else session['title'],
    session_date=session.get('created_at') if isinstance(session, dict) else session['created_at'],
    document_id=doc_id,
    local_path=stored_path,
    file_name=original_name,
    mime_type=file.content_type or 'application/octet-stream',
  ))
  sync_task.add_done_callback(log_task_exception)

  return success(doc_dict)


async def _sync_to_drive(*, business_id, session_id, session_title, session_date, document_id, local_path, file_name, mime_type):
  """Q Note 업로드 후 Node 백엔드의 /api/cloud/qnote/sync 호출 — 해당 워크스페이스가 Drive 연동된 경우에만 실제 업로드됨."""
  import httpx
  node_url = _node_base()  # Node 주소는 billing_client._node_base() 한 곳
  api_key = os.environ.get('INTERNAL_API_KEY')
  if not api_key:
    return  # 환경변수 미설정 → 스킵
  payload = {
    'business_id': business_id,
    'session_id': session_id,
    'session_title': session_title,
    'session_date': str(session_date) if session_date else None,
    'document_id': document_id,
    'local_path': local_path,
    'file_name': file_name,
    'mime_type': mime_type,
  }
  try:
    async with httpx.AsyncClient(timeout=60.0) as client:
      r = await client.post(f'{node_url}/api/cloud/qnote/sync', json=payload, headers={'x-internal-api-key': api_key})
      if r.status_code >= 400:
        print(f'[qnote→drive sync] {r.status_code}: {r.text[:200]}')
  except Exception as e:
    print(f'[qnote→drive sync] failed: {e}')


# 사이클 O4 — 워크스페이스 파일을 Q Note 자료로 link (재업로드 X, 같은 서버 path 직접 read)
class LinkWorkspaceFileBody(BaseModel):
  workspace_file_id: int = Field(..., gt=0)


@router.post('/{session_id}/documents/link-workspace-file')
async def link_workspace_file_to_session(
  session_id: int,
  body: LinkWorkspaceFileBody,
  user: dict = Depends(get_current_user)
):
  import httpx
  node_url = _node_base()  # Node 주소는 billing_client._node_base() 한 곳
  api_key = os.environ.get('INTERNAL_API_KEY')
  if not api_key:
    raise HTTPException(status_code=500, detail='internal_api_key_not_configured')

  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    session = await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))
    business_id = session['business_id']

  # Node 의 internal endpoint 로 file 메타 + path 가져오기
  try:
    async with httpx.AsyncClient(timeout=30.0) as client:
      r = await client.get(
        f'{node_url}/api/files/internal/{body.workspace_file_id}',
        headers={'x-internal-api-key': api_key},
        params={'business_id': business_id, 'user_id': user['user_id']},
      )
      if r.status_code == 404:
        raise HTTPException(status_code=404, detail='workspace_file_not_found')
      if r.status_code == 403:
        # 붙이는 사람이 그 파일을 Q file 에서 내려받을 수 없으면 붙이지 못한다(참조 = 붙일 때 원본 읽기 권한)
        raise HTTPException(status_code=403, detail='workspace_file_forbidden')
      if r.status_code >= 400:
        raise HTTPException(status_code=502, detail=f'node_api_error_{r.status_code}')
      file_meta = r.json().get('data') or {}
  except httpx.RequestError as e:
    raise HTTPException(status_code=502, detail=f'node_api_unreachable: {e}')

  source_path = file_meta.get('absolute_path')
  original_name = file_meta.get('file_name', f'workspace-file-{body.workspace_file_id}')
  mime_type = file_meta.get('mime_type') or 'application/octet-stream'
  if not source_path or not os.path.exists(source_path):
    raise HTTPException(status_code=404, detail='workspace_file_path_unavailable')

  ext = original_name.rsplit('.', 1)[-1].lower() if '.' in original_name else 'bin'
  if ext not in ALLOWED_EXTENSIONS:
    raise HTTPException(status_code=400, detail='disallowed_extension_for_qnote')

  # 같은 서버이므로 hardlink 시도 (저장공간 절약), 실패 시 copy
  session_dir = os.path.join(UPLOADS_ROOT, str(business_id), str(session_id))
  os.makedirs(session_dir, exist_ok=True)
  stored_filename = f'{uuid.uuid4().hex}.{ext}'
  stored_path = os.path.join(session_dir, stored_filename)
  try:
    os.link(source_path, stored_path)
  except OSError:
    # cross-device 또는 권한 문제 → 복사
    import shutil
    shutil.copy2(source_path, stored_path)

  file_size = os.path.getsize(stored_path)

  async with db_connect() as db:
    db.row_factory = aiosqlite.Row   # 아래 dict(fetchone()) — 없으면 500 이었다(옛 결함, 2026-12-14 Fable 검증이 찾음)
    cursor = await db.execute(
      '''INSERT INTO documents
           (business_id, user_id, session_id, filename, original_filename,
            file_size, mime_type, status, source_type, title, workspace_file_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 'workspace_file', ?, ?)''',
      (
        business_id, user['user_id'], session_id,
        stored_filename, original_name,
        file_size, mime_type,
        original_name, body.workspace_file_id,
      )
    )
    await db.commit()
    doc_id = cursor.lastrowid

    cursor = await db.execute(
      '''SELECT id, filename, original_filename, file_size, mime_type, status,
                source_type, source_url, title, error_message, chunk_count, indexed_at, created_at
         FROM documents WHERE id = ?''',
      (doc_id,)
    )
    doc_dict = dict(await cursor.fetchone())

  task = asyncio.create_task(ingest_document(doc_id))
  task.add_done_callback(log_task_exception)

  return success(doc_dict)


@router.delete('/{session_id}/documents/{document_id}')
async def delete_document(
  session_id: int,
  document_id: int,
  user: dict = Depends(get_current_user)
):
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))

    cursor = await db.execute(
      'SELECT * FROM documents WHERE id = ? AND session_id = ?',
      (document_id, session_id)
    )
    doc = await cursor.fetchone()
    if not doc:
      raise HTTPException(status_code=404, detail='Document not found')

    stored_path = os.path.join(UPLOADS_ROOT, str(doc['business_id']), str(session_id), doc['filename'])
    if os.path.exists(stored_path):
      try:
        os.remove(stored_path)
      except OSError:
        pass  # DB row removal is authoritative

    await db.execute('DELETE FROM documents WHERE id = ?', (document_id,))
    await db.commit()
    return success({'id': document_id})


# ─────────────────────────────────────────────────────────
# URLs (회의 자료)
# ─────────────────────────────────────────────────────────

@router.post('/{session_id}/urls')
async def add_url(
  session_id: int,
  body: AddUrlRequest,
  user: dict = Depends(get_current_user)
):
  """
  URL 을 documents 테이블에 source_type='url' 로 등록하고 background 에서 fetch + extract + index.
  프론트는 GET /sessions/:id 의 documents 에서 source_type='url' 행들을 필터링해 표시.
  """
  _validate_url_ssrf(body.url)

  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    session = await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))
    business_id = session['business_id']

    # 세션당 전체 자료 상한 (file+url 합산) — KB 임베딩/RAG 비용 총량 제한 (H-f)
    cursor = await db.execute('SELECT COUNT(*) AS cnt FROM documents WHERE session_id = ?', (session_id,))
    if (await cursor.fetchone())['cnt'] >= MAX_DOCS_PER_SESSION:
      raise HTTPException(status_code=400, detail=f'too many documents (max {MAX_DOCS_PER_SESSION})')

    # 세션당 URL 개수 제한 (documents 에서 source_type='url' 카운트)
    cursor = await db.execute(
      "SELECT COUNT(*) AS cnt FROM documents WHERE session_id = ? AND source_type = 'url'",
      (session_id,)
    )
    url_count = (await cursor.fetchone())['cnt']
    if url_count >= MAX_URL_LIST:
      raise HTTPException(status_code=400, detail=f'url list full (max {MAX_URL_LIST})')

    # filename 은 NOT NULL 이라 placeholder 사용 (실제 저장 파일 없음)
    placeholder_filename = f'url-{uuid.uuid4().hex[:12]}'
    parsed = urlparse(body.url)
    hostname = parsed.hostname or body.url
    title_hint = hostname  # 인덱싱 후 실제 제목으로 덮어써짐

    cursor = await db.execute(
      '''INSERT INTO documents
           (business_id, user_id, session_id, filename, original_filename,
            file_size, mime_type, status, source_type, source_url, title)
         VALUES (?, ?, ?, ?, ?, 0, '', 'pending', 'url', ?, ?)''',
      (
        business_id, user['user_id'], session_id,
        placeholder_filename, body.url,
        body.url, title_hint,
      )
    )
    await db.commit()
    doc_id = cursor.lastrowid

    cursor = await db.execute(
      '''SELECT id, filename, original_filename, file_size, mime_type, status,
                source_type, source_url, title, error_message, chunk_count, indexed_at, created_at
         FROM documents WHERE id = ?''',
      (doc_id,)
    )
    doc_dict = dict(await cursor.fetchone())

  # Background ingest
  task = asyncio.create_task(ingest_document(doc_id))
  task.add_done_callback(log_task_exception)

  return success(doc_dict)


# ─────────────────────────────────────────────────────────
# Speakers (화자 매칭)
# ─────────────────────────────────────────────────────────

# 2026-10-05 — `POST /{session_id}/self-voice-sample` 삭제: 화면 호출 0건이었고, 목소리 프로필 자동 인식
#   (routers/live._auto_match_speaker · services/voice_profile)과 겹치는 두 번째 매칭 경로였다.

@router.post('/{session_id}/speakers/{from_speaker_id}/merge-into/{into_speaker_id}')
async def merge_speakers(
  session_id: int,
  from_speaker_id: int,
  into_speaker_id: int,
  user: dict = Depends(get_current_user)
):
  """
  두 speaker 를 수동 병합. D-3 자동 클러스터링이 놓친 경우의 fallback.
  from_speaker_id 를 지우고 해당 발화를 into_speaker_id 로 이관.
  """
  if from_speaker_id == into_speaker_id:
    raise HTTPException(status_code=400, detail='같은 화자를 병합할 수 없습니다')

  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))

    cursor = await db.execute(
      'SELECT id, is_self FROM speakers WHERE id IN (?, ?) AND session_id = ?',
      (from_speaker_id, into_speaker_id, session_id)
    )
    rows = await cursor.fetchall()
    if len(rows) != 2:
      raise HTTPException(status_code=404, detail='두 화자 모두 존재해야 합니다')

    # from 이 is_self 면 into 에 상속 + 과거 is_question 소급 클리어
    from_self = any(r['id'] == from_speaker_id and r['is_self'] for r in rows)

    await db.execute(
      'UPDATE utterances SET speaker_id = ? WHERE speaker_id = ?',
      (into_speaker_id, from_speaker_id)
    )
    if from_self:
      await db.execute('UPDATE speakers SET is_self = 1 WHERE id = ?', (into_speaker_id,))
      await db.execute(
        '''DELETE FROM detected_questions
           WHERE session_id = ?
             AND utterance_id IN (SELECT id FROM utterances WHERE speaker_id = ?)''',
        (session_id, into_speaker_id)
      )
      await db.execute(
        'UPDATE utterances SET is_question = 0 WHERE speaker_id = ?', (into_speaker_id,)
      )
    await db.execute('DELETE FROM speakers WHERE id = ?', (from_speaker_id,))
    await db.commit()

  return success({'into': into_speaker_id, 'from': from_speaker_id})


@router.get('/{session_id}/speaker-candidates')
async def speaker_candidates(session_id: int, user: dict = Depends(get_current_user)):
  """화자 팝오버 «사람 고르기» — 이 회의에서 이름을 붙여도 되는 사람(생성자만).
  라이브 자동 인식과 **같은 Node 함수**(voiceCandidates)다. 목소리 등록 여부는 싣지 않는다(§4-2)."""
  from services.voice_profile import fetch_candidates
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    row = await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'), access='write')
  people = await fetch_candidates(row['business_id'], row['user_id'], row['project_id'], row['client_id'])
  if people is None:
    raise HTTPException(status_code=503, detail='candidates_unavailable')
  return success([
    {'user_id': p['user_id'], 'kind': p.get('kind'), 'display_name': p.get('display_name'),
     'is_me': int(p['user_id']) == int(row['user_id'])}
    for p in people
  ])


@router.post('/{session_id}/speakers/{speaker_id}/match')
async def match_speaker(
  session_id: int,
  speaker_id: int,
  body: MatchSpeakerRequest,
  user: dict = Depends(get_current_user)
):
  """
  Matches a Deepgram speaker to a participant name and/or is_self flag.
  When is_self=True, retroactively clears all is_question flags and removes
  detected_questions rows for that speaker's utterances.
  """
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))

    cursor = await db.execute(
      'SELECT * FROM speakers WHERE id = ? AND session_id = ?',
      (speaker_id, session_id)
    )
    speaker = await cursor.fetchone()
    if not speaker:
      raise HTTPException(status_code=404, detail='Speaker not found')

    fields, values = [], []
    if body.clear:
      # «이름 지우기» — 사람이 «틀렸다» 고 한 것이다. 자동 인식이 다시 채울 수 있게 출처까지 비운다(결정 ④)
      fields += ['participant_name = NULL', 'is_self = 0', 'matched_user_id = NULL', 'matched_kind = NULL',
                 'name_source = NULL', 'match_similarity = NULL']
    elif body.matched_user_id is not None:
      # «사람 고르기» — 이 회의의 후보(워크스페이스 멤버 + 연결 고객)인지 Node 에 다시 묻는다. 화면이 보낸 id 를 믿지 않는다
      from services.voice_profile import fetch_candidates
      sess = await (await db.execute('SELECT business_id, project_id, client_id, user_id FROM sessions WHERE id = ?', (session_id,))).fetchone()
      people = await fetch_candidates(sess['business_id'], sess['user_id'], sess['project_id'], sess['client_id']) or []
      person = next((p for p in people if int(p.get('user_id') or 0) == int(body.matched_user_id)), None)
      if not person:
        raise HTTPException(status_code=400, detail='not_a_candidate')
      is_me = int(body.matched_user_id) == int(sess['user_id'])
      fields += ['participant_name = ?', 'is_self = ?', 'matched_user_id = ?', 'matched_kind = ?',
                 "name_source = 'manual'", 'match_similarity = NULL']
      values += [None if is_me else person.get('display_name'), 1 if is_me else 0, int(body.matched_user_id), person.get('kind')]
      body.is_self = is_me   # 아래 «내 발화 질문 지우기» 를 같이 태운다
    else:
      if body.participant_name is not None:
        fields.append('participant_name = ?'); values.append(body.participant_name)
      if body.is_self is not None:
        fields.append('is_self = ?'); values.append(1 if body.is_self else 0)
      if fields:
        # 손으로 쓴 이름 — 사람 연결은 끊고(자유 입력은 특정인이 아니다) 출처를 manual 로. 자동이 다시 덮지 않는다
        named = bool((body.participant_name or '').strip()) or bool(body.is_self)
        fields += ['matched_user_id = NULL', 'matched_kind = NULL', 'match_similarity = NULL',
                   "name_source = 'manual'" if named else 'name_source = NULL']

    if fields:
      values.append(speaker_id)
      await db.execute(f'UPDATE speakers SET {", ".join(fields)} WHERE id = ?', values)

    # If marked as self, retroactively strip question flags for this speaker
    if body.is_self is True:
      await db.execute(
        '''DELETE FROM detected_questions
           WHERE session_id = ?
             AND utterance_id IN (SELECT id FROM utterances WHERE speaker_id = ?)''',
        (session_id, speaker_id)
      )
      await db.execute(
        'UPDATE utterances SET is_question = 0 WHERE speaker_id = ?',
        (speaker_id,)
      )

    await db.commit()

    cursor = await db.execute('SELECT * FROM speakers WHERE id = ?', (speaker_id,))
    return success(dict(await cursor.fetchone()))


@router.post('/{session_id}/utterances/{utterance_id}/reassign-speaker')
async def reassign_utterance_speaker(
  session_id: int,
  utterance_id: int,
  body: ReassignUtteranceRequest,
  user: dict = Depends(get_current_user)
):
  """
  문장 단위 화자 변경 — 이 utterance만 다른 speaker로 이동.
  같은 이름/is_self의 speaker가 이미 있으면 거기로, 없으면 새로 생성.
  """
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))

    cursor = await db.execute(
      'SELECT * FROM utterances WHERE id = ? AND session_id = ?',
      (utterance_id, session_id)
    )
    utt = await cursor.fetchone()
    if not utt:
      raise HTTPException(status_code=404, detail='Utterance not found')

    target_speaker_id = None

    if body.is_self:
      # "나" — 기존 is_self speaker 찾기
      cursor = await db.execute(
        'SELECT id FROM speakers WHERE session_id = ? AND is_self = 1',
        (session_id,)
      )
      existing = await cursor.fetchone()
      if existing:
        target_speaker_id = existing['id']
      else:
        # 새 speaker 생성 — deepgram_speaker_id 는 UNIQUE이므로 음수 자동 감소
        cursor = await db.execute(
          'SELECT COALESCE(MIN(deepgram_speaker_id), 0) - 1 AS next_id FROM speakers WHERE session_id = ?',
          (session_id,)
        )
        next_dg_id = (await cursor.fetchone())['next_id']
        cursor = await db.execute(
          'INSERT INTO speakers (session_id, deepgram_speaker_id, is_self) VALUES (?, ?, 1)',
          (session_id, next_dg_id)
        )
        target_speaker_id = cursor.lastrowid
    elif body.participant_name:
      # 이름으로 — 같은 이름 speaker 찾기
      cursor = await db.execute(
        'SELECT id FROM speakers WHERE session_id = ? AND participant_name = ?',
        (session_id, body.participant_name)
      )
      existing = await cursor.fetchone()
      if existing:
        target_speaker_id = existing['id']
      else:
        cursor = await db.execute(
          'SELECT COALESCE(MIN(deepgram_speaker_id), 0) - 1 AS next_id FROM speakers WHERE session_id = ?',
          (session_id,)
        )
        next_dg_id = (await cursor.fetchone())['next_id']
        cursor = await db.execute(
          'INSERT INTO speakers (session_id, deepgram_speaker_id, participant_name) VALUES (?, ?, ?)',
          (session_id, next_dg_id, body.participant_name)
        )
        target_speaker_id = cursor.lastrowid

    if target_speaker_id and target_speaker_id != utt['speaker_id']:
      await db.execute(
        'UPDATE utterances SET speaker_id = ? WHERE id = ?',
        (target_speaker_id, utterance_id)
      )
      await db.commit()

    return success({'utterance_id': utterance_id, 'speaker_id': target_speaker_id})


@router.delete('/{session_id}/urls/{url_id}')
async def delete_url(
  session_id: int,
  url_id: int,
  user: dict = Depends(get_current_user)
):
  """url_id 는 documents.id (source_type='url')."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))

    cursor = await db.execute(
      "SELECT id FROM documents WHERE id = ? AND session_id = ? AND source_type = 'url'",
      (url_id, session_id)
    )
    row = await cursor.fetchone()
    if not row:
      raise HTTPException(status_code=404, detail='URL not found')

    await db.execute('DELETE FROM documents WHERE id = ?', (url_id,))
    await db.commit()
    return success({'id': url_id})


# ─────────────────────────────────────────────────────────
# Q&A Pairs — CRUD + CSV + Find Answer
# ─────────────────────────────────────────────────────────

class QAPairCreate(BaseModel):
  question_text: str = Field(..., min_length=1, max_length=2000)
  answer_text: Optional[str] = Field(None, max_length=5000)
  category: Optional[str] = Field(None, max_length=200)


class QAPairUpdate(BaseModel):
  question_text: Optional[str] = Field(None, min_length=1, max_length=2000)
  answer_text: Optional[str] = Field(None, max_length=5000)
  category: Optional[str] = Field(None, max_length=200)


class FindAnswerRequest(BaseModel):
  question_text: str = Field(..., min_length=1, max_length=2000)
  utterance_id: Optional[int] = None  # 제공되면 detected_questions에 저장/업데이트
  # target_language — **회의 언어 슬롯 렌더링 전용**. 세션의 번역 설정과는 다른 기능이다.
  #   수동 질문(QNotePage submitManualQuestion)이 사용자가 타이핑한 질문을 회의 언어 두 슬롯
  #   (main/sub)으로 보여주려고 목적지를 명시해 부른다 — "번역 필요" 를 껐어도 이건 동작해야 한다.
  #   #241 게이트는 이 인자가 **없을 때**(= 세션 설정을 따르겠다는 뜻)만 적용된다.
  target_language: Optional[str] = Field(None, max_length=10)
  # edited — 사용자가 카드에서 질문을 고쳐 다시 찾음(Fable DESIGN-FIX 5). 그 문장이 이 발화의 질문이 된다.
  edited: bool = False


def _strip_qa_blob(row: dict) -> dict:
  """SELECT * 결과에서 embedding BLOB 을 제거 (JSON 직렬화 실패 방지).
  has_embedding 불리언을 남겨 프론트에서 준비 상태 표시."""
  row = dict(row)
  row['has_embedding'] = bool(row.get('embedding'))
  row.pop('embedding', None)
  return row


@router.get('/{session_id}/qa-pairs')
async def list_qa_pairs(
  session_id: int,
  source: Optional[str] = Query(None, pattern='^(custom|generated|priority)$'),
  user: dict = Depends(get_current_user)
):
  """Q&A 목록 조회. source 필터 가능 (custom|generated|priority)."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))

    query = 'SELECT * FROM qa_pairs WHERE session_id = ?'
    params: list = [session_id]
    if source == 'priority':
      query += ' AND is_priority = 1'
    elif source:
      query += ' AND source = ? AND is_priority = 0'
      params.append(source)
    query += ' ORDER BY is_priority DESC, source DESC, sort_order, id'

    cursor = await db.execute(query, params)
    rows = await cursor.fetchall()
    return success([_strip_qa_blob(r) for r in rows])


@router.post('/{session_id}/qa-pairs')
async def create_qa_pair(
  session_id: int,
  body: QAPairCreate,
  user: dict = Depends(get_current_user)
):
  """Q&A 단건 등록 (고객 직접 등록 = source='custom')."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))

    cursor = await db.execute('''
      INSERT INTO qa_pairs (session_id, source, category, question_text, answer_text, is_priority)
      VALUES (?, 'custom', ?, ?, ?, 0)
    ''', (session_id, body.category, body.question_text.strip(), (body.answer_text or '').strip() or None))
    await db.commit()
    new_id = cursor.lastrowid

    # 임베딩 백그라운드 계산
    try:
      from services.answer_service import ensure_qa_embedding
      asyncio.create_task(ensure_qa_embedding(new_id, body.question_text.strip()))
    except Exception:
      pass

    cursor = await db.execute('SELECT * FROM qa_pairs WHERE id = ?', (new_id,))
    row = await cursor.fetchone()
    return success(_strip_qa_blob(row))


# ─────────────────────────────────────────────────────────
# Priority Q&A — 최우선 답변 업로드 (별도 섹션)
# ─────────────────────────────────────────────────────────

class PriorityQACreate(BaseModel):
  question_text: str = Field(..., min_length=1, max_length=2000)
  answer_text: str = Field(..., min_length=1, max_length=5000)
  short_answer: Optional[str] = Field(None, max_length=500)
  keywords: Optional[str] = Field(None, max_length=500)   # 쉼표 구분 문자열
  category: Optional[str] = Field(None, max_length=200)


@router.get('/templates/priority-qa-csv')
async def download_priority_qa_template(user: dict = Depends(get_current_user)):
  """Priority Q&A CSV 템플릿 다운로드 (pre-session, 세션 없이 호출).

  컬럼:
    - question (필수) — 질문 원문
    - answer (필수) — 정식 답변 (길어도 OK, 말할 그대로)
    - short_answer (선택) — 1문장 버전 (meeting_answer_length='short' 일 때 우선 사용)
    - keywords (선택) — 쉼표 구분 키워드. FTS5 인덱스에 합쳐져 검색 정확도·속도 ↑
    - category (선택)
  업로드 시 같은 question 은 UPDATE, 없으면 INSERT.
  """
  output = io.StringIO()
  writer = csv.writer(output)
  writer.writerow(['question', 'answer', 'short_answer', 'keywords', 'category'])
  writer.writerow([
    'What is your core research topic?',
    'I study how remote work and digital nomad lifestyles change job performance. I look at self-leadership, self-efficacy, and digital work skills as key drivers.',
    'I study how remote work and nomad life change job performance.',
    'remote work, digital nomad, job performance, self-leadership, self-efficacy, digital work',
    'Research Topic',
  ])
  writer.writerow([
    'Why is this important?',
    'The digital nomad workforce grew more than 300% since 2020. Most remote work research covers traditional employees in one office, so there is a clear gap for location-independent workers.',
    'Nomad workers grew 300% since 2020, and existing research misses them.',
    'growth, 300%, 2020, research gap, location independent',
    'Significance',
  ])
  writer.writerow([
    '저희 제품의 가장 큰 강점은 무엇인가요?',
    '저희는 대화에서 바로 할일과 청구까지 한 번에 이어지는 업무 OS입니다. 특히 고객 초대 한 번이면 바로 접속해서 쓸 수 있는 점이 가장 큰 차이입니다.',
    '대화에서 할일·청구까지 한 번에 이어지는 업무 OS입니다.',
    '강점, 제품, 업무 OS, 대화, 할일, 청구, 고객 초대',
    '제품 소개',
  ])

  content = output.getvalue()
  return StreamingResponse(
    io.BytesIO(content.encode('utf-8-sig')),
    media_type='text/csv',
    headers={'Content-Disposition': 'attachment; filename=priority_qa_template.csv'},
  )


@router.post('/{session_id}/refresh-vocabulary')
async def refresh_vocabulary_endpoint(
  session_id: int,
  user: dict = Depends(get_current_user),
):
  """세션의 어휘사전을 현재 인덱싱된 문서 기반으로 재추출.
  기존 수동 추가 키워드는 보존. 편집 모달 "어휘 재추출" 버튼용."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))

  from services.answer_service import refresh_session_vocabulary
  total = await refresh_session_vocabulary(session_id, merge=True)
  _reg.request_reload(session_id, 2.5)

  # 갱신된 keywords 조회해서 반환
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cur = await db.execute('SELECT keywords FROM sessions WHERE id = ?', (session_id,))
    row = await cur.fetchone()
    kws = []
    if row and row['keywords']:
      try:
        kws = json.loads(row['keywords'])
      except Exception:
        pass
  return success({'total': total, 'keywords': kws})


@router.post('/{session_id}/priority-qa')
async def create_priority_qa(
  session_id: int,
  body: PriorityQACreate,
  user: dict = Depends(get_current_user)
):
  """Priority Q&A 단건 등록 (is_priority=1, 최우선 답변).
  임베딩은 SYNC 로 계산 — 생성 직후 find-answer 가 즉시 매칭 가능해야 한다."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))

    short_ans = (body.short_answer or '').strip() or None
    kw_clean = (body.keywords or '').strip() or None

    cursor = await db.execute(
      'SELECT id FROM qa_pairs WHERE session_id = ? AND question_text = ? AND is_priority = 1',
      (session_id, body.question_text.strip()),
    )
    existing = await cursor.fetchone()
    if existing:
      await db.execute(
        """UPDATE qa_pairs SET answer_text = ?, short_answer = ?, keywords = ?, category = ?,
           updated_at = datetime('now') WHERE id = ?""",
        (body.answer_text.strip(), short_ans, kw_clean, body.category, existing['id']),
      )
      new_id = existing['id']
    else:
      cursor = await db.execute('''
        INSERT INTO qa_pairs (session_id, source, category, question_text, answer_text, short_answer, keywords, is_priority)
        VALUES (?, 'custom', ?, ?, ?, ?, ?, 1)
      ''', (session_id, body.category, body.question_text.strip(), body.answer_text.strip(), short_ans, kw_clean))
      new_id = cursor.lastrowid
    await db.commit()

    # 동기 임베딩 — priority Q&A 는 즉시 검색 가능해야 함.
    # 질문 + 키워드를 합쳐 임베딩 → 키워드가 의미 벡터에도 포함됨.
    try:
      from services.answer_service import ensure_qa_embedding
      emb_text = body.question_text.strip()
      if kw_clean:
        emb_text = f'{emb_text} {kw_clean}'
      await ensure_qa_embedding(new_id, emb_text)
    except Exception:
      pass

    cursor = await db.execute('SELECT * FROM qa_pairs WHERE id = ?', (new_id,))
    row = await cursor.fetchone()
    return success(_strip_qa_blob(row))


async def _ingest_priority_qa_pairs(
  session_id: int,
  pairs: list[dict],
  source_filename: Optional[str],
) -> tuple[int, int, int]:
  """pairs(list of {question, answer, short_answer, keywords, category}) 를 DB 에 저장 + 임베딩.
  Returns: (created, updated, embedded)"""
  if not pairs:
    return 0, 0, 0

  created_ids: list[int] = []
  created = 0
  updated = 0
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    for p in pairs:
      q = p['question']
      a = p['answer']
      sa = p.get('short_answer')
      kw = p.get('keywords')
      cat = p.get('category')
      cursor = await db.execute(
        'SELECT id FROM qa_pairs WHERE session_id = ? AND question_text = ? AND is_priority = 1',
        (session_id, q),
      )
      existing = await cursor.fetchone()
      if existing:
        await db.execute(
          """UPDATE qa_pairs SET answer_text = ?, short_answer = ?, keywords = ?, category = ?,
             source_filename = COALESCE(?, source_filename),
             updated_at = datetime('now') WHERE id = ?""",
          (a, sa, kw, cat, source_filename, existing['id']),
        )
        created_ids.append(existing['id'])
        updated += 1
      else:
        cursor = await db.execute(
          """INSERT INTO qa_pairs
             (session_id, source, question_text, answer_text, short_answer, keywords, category, is_priority, source_filename)
             VALUES (?, 'custom', ?, ?, ?, ?, ?, 1, ?)""",
          (session_id, q, a, sa, kw, cat, source_filename),
        )
        created_ids.append(cursor.lastrowid)
        created += 1
    await db.commit()

  # 임베딩 SYNC — 업로드 리턴 시점에 모든 Q&A 가 검색 가능해야 함.
  embedded = 0
  if created_ids:
    try:
      from services.answer_service import ensure_qa_embedding
      async with db_connect() as db2:
        db2.row_factory = aiosqlite.Row
        for _id in created_ids:
          cur = await db2.execute('SELECT question_text, keywords FROM qa_pairs WHERE id = ?', (_id,))
          r = await cur.fetchone()
          if r:
            emb_text = r['question_text']
            if r['keywords']:
              emb_text = f"{emb_text} {r['keywords']}"
            await ensure_qa_embedding(_id, emb_text)
            embedded += 1
    except Exception as e:
      import logging
      logging.getLogger('q-note.live').warning(f'priority sync embed failed: {e}')

  return created, updated, embedded


@router.post('/{session_id}/priority-qa/upload')
async def upload_priority_qa_file(
  session_id: int,
  file: UploadFile = File(...),
  user: dict = Depends(get_current_user)
):
  """Priority Q&A 파일 업로드 (is_priority=1).

  지원 포맷: csv, tsv, xlsx, xls, json, txt, md, pdf, docx
  - 구조화 (csv/xlsx/json): 컬럼명 alias 허용 (question/질문/Q, answer/답변/A, short_answer, keywords, category)
  - 비구조화 (txt/md/pdf/docx): 정규식 Q/A 패턴 → fallback 으로 LLM 추출
  """
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))

  raw = await file.read()
  if len(raw) > 10 * 1024 * 1024:
    raise HTTPException(status_code=400, detail='파일이 너무 큽니다 (최대 10MB)')

  filename = file.filename or 'upload'
  from services.qa_upload_parser import parse_qa_file
  pairs, parse_errors = await parse_qa_file(raw, filename)

  if not pairs and parse_errors:
    # 파싱 에러 — 400 으로 내보내서 프론트에서 표시
    raise HTTPException(status_code=400, detail='; '.join(parse_errors))

  created, updated, embedded = await _ingest_priority_qa_pairs(session_id, pairs, filename)

  return success({
    'created': created,
    'updated': updated,
    'embedded': embedded,
    'parsed': len(pairs),
    'source_filename': filename,
    'errors': parse_errors,
  })


# 구 엔드포인트 — 하위 호환용 alias
@router.post('/{session_id}/priority-qa/upload-csv')
async def upload_priority_qa_csv(
  session_id: int,
  file: UploadFile = File(...),
  user: dict = Depends(get_current_user)
):
  return await upload_priority_qa_file(session_id, file, user)


@router.delete('/{session_id}/priority-qa/by-file')
async def delete_priority_qa_by_file(
  session_id: int,
  filename: str = Query(..., min_length=1, max_length=300),
  user: dict = Depends(get_current_user)
):
  """특정 업로드 파일에서 온 priority Q&A 를 일괄 삭제.
  주의: /{qa_id} 보다 먼저 선언되어야 한다 (FastAPI 라우팅 매칭 순서)."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))
    cursor = await db.execute(
      '''DELETE FROM qa_pairs
         WHERE session_id = ? AND is_priority = 1 AND source_filename = ?''',
      (session_id, filename),
    )
    deleted = cursor.rowcount
    await db.commit()
    return success({'deleted': deleted, 'filename': filename})


@router.delete('/{session_id}/priority-qa/{qa_id}')
async def delete_priority_qa(
  session_id: int,
  qa_id: int,
  user: dict = Depends(get_current_user)
):
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))
    cursor = await db.execute(
      'SELECT id FROM qa_pairs WHERE id = ? AND session_id = ? AND is_priority = 1',
      (qa_id, session_id),
    )
    if not await cursor.fetchone():
      raise HTTPException(status_code=404, detail='priority Q&A not found')
    await db.execute('DELETE FROM qa_pairs WHERE id = ?', (qa_id,))
    await db.commit()
    return success({'id': qa_id})


@router.put('/{session_id}/qa-pairs/{qa_id}')
async def update_qa_pair(
  session_id: int,
  qa_id: int,
  body: QAPairUpdate,
  user: dict = Depends(get_current_user)
):
  """Q&A 수정. AI 생성 답변 수정 시 is_reviewed=1 자동 설정."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))

    cursor = await db.execute(
      'SELECT * FROM qa_pairs WHERE id = ? AND session_id = ?', (qa_id, session_id)
    )
    row = await cursor.fetchone()
    if not row:
      raise HTTPException(status_code=404, detail='Q&A pair not found')

    fields = ["updated_at = datetime('now')"]
    values: list = []
    if body.question_text is not None:
      fields.append('question_text = ?'); values.append(body.question_text.strip())
    if body.answer_text is not None:
      fields.append('answer_text = ?'); values.append(body.answer_text.strip())
    if body.category is not None:
      fields.append('category = ?'); values.append(body.category.strip() or None)

    # AI 생성 답변을 수정하면 custom급 신뢰도로 승격
    if row['source'] == 'generated' and body.answer_text is not None:
      fields.append('is_reviewed = 1')

    values.append(qa_id)
    await db.execute(f'UPDATE qa_pairs SET {", ".join(fields)} WHERE id = ?', values)
    await db.commit()

    # 질문 텍스트가 변경되면 임베딩 재계산
    if body.question_text is not None:
      try:
        from services.answer_service import ensure_qa_embedding
        asyncio.create_task(ensure_qa_embedding(qa_id, body.question_text.strip()))
      except Exception:
        pass

    cursor = await db.execute('SELECT * FROM qa_pairs WHERE id = ?', (qa_id,))
    updated = await cursor.fetchone()
    return success(_strip_qa_blob(updated))


@router.delete('/{session_id}/qa-pairs/{qa_id}')
async def delete_qa_pair(
  session_id: int,
  qa_id: int,
  user: dict = Depends(get_current_user)
):
  """Q&A 삭제. 꼬리질문도 함께 삭제."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))

    cursor = await db.execute(
      'SELECT id FROM qa_pairs WHERE id = ? AND session_id = ?', (qa_id, session_id)
    )
    if not await cursor.fetchone():
      raise HTTPException(status_code=404, detail='Q&A pair not found')

    # 꼬리질문도 삭제
    await db.execute('DELETE FROM qa_pairs WHERE parent_id = ?', (qa_id,))
    await db.execute('DELETE FROM qa_pairs WHERE id = ?', (qa_id,))
    await db.commit()
    return success({'id': qa_id})


@router.get('/{session_id}/qa-pairs/template')
async def download_qa_template(
  session_id: int,
  user: dict = Depends(get_current_user)
):
  """CSV 템플릿 다운로드."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'), access='read')

  output = io.StringIO()
  writer = csv.writer(output)
  writer.writerow(['question', 'answer', 'category'])
  writer.writerow([
    'Why did you choose this topic?',
    'The digital nomad workforce has grown 300% since 2020 according to MBO Partners. However, most existing research on remote work focuses on traditional office-based employees. There is a critical gap in understanding how location-independent workers maintain productivity, especially when they lack fixed organizational structures. This study addresses that gap by examining the specific factors that drive job performance in digital nomad contexts.',
    'Research Background',
  ])
  writer.writerow([
    'What is your research gap?',
    'Previous studies on remote work primarily examine employees who work from home within a single organization. They assume stable internet, fixed time zones, and employer-provided infrastructure. Digital nomads operate without these assumptions — they change locations frequently, work across time zones, and self-manage their work environment. No existing study combines self-leadership, self-efficacy, and digital work competency as predictors of performance in this population.',
    'Research Gap',
  ])
  writer.writerow([
    'How do you measure job performance?',
    'Job performance is measured using the Task Performance scale by Williams & Anderson (1991), adapted for remote work contexts. The scale includes 7 items rated on a 5-point Likert scale, covering core job duties completion, meeting formal performance requirements, and fulfilling responsibilities specified in the job description. We chose task performance specifically (rather than contextual or adaptive performance) because it represents the baseline output that digital nomad clients and employers most directly evaluate.',
    'Methodology',
  ])

  content = output.getvalue()
  return StreamingResponse(
    io.BytesIO(content.encode('utf-8-sig')),  # BOM for Excel compatibility
    media_type='text/csv',
    headers={'Content-Disposition': 'attachment; filename=qa_template.csv'},
  )


@router.post('/{session_id}/qa-pairs/upload-csv')
async def upload_qa_csv(
  session_id: int,
  file: UploadFile = File(...),
  user: dict = Depends(get_current_user)
):
  """CSV 업로드로 Q&A 일괄 등록. 같은 question_text면 UPDATE."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))

  raw = await file.read()
  if len(raw) > 2 * 1024 * 1024:
    raise HTTPException(status_code=400, detail='파일이 너무 큽니다 (최대 2MB)')

  # 인코딩 감지: UTF-8 BOM → UTF-8 → CP949
  text = None
  for enc in ('utf-8-sig', 'utf-8', 'cp949', 'euc-kr'):
    try:
      text = raw.decode(enc)
      break
    except (UnicodeDecodeError, ValueError):
      continue
  if text is None:
    raise HTTPException(status_code=400, detail='파일 인코딩을 인식할 수 없습니다 (UTF-8 또는 CP949)')

  reader = csv.DictReader(io.StringIO(text))
  if not reader.fieldnames or 'question' not in [f.strip().lower() for f in reader.fieldnames]:
    raise HTTPException(status_code=400, detail='CSV에 question 열이 필요합니다. 템플릿을 다운로드해 확인하세요.')

  # 헤더 정규화
  field_map = {}
  for f in reader.fieldnames:
    fl = f.strip().lower()
    if fl == 'question':
      field_map['question'] = f
    elif fl == 'answer':
      field_map['answer'] = f
    elif fl == 'category':
      field_map['category'] = f

  rows_to_insert = []
  for i, row in enumerate(reader):
    if i >= 500:
      break
    q = (row.get(field_map.get('question', '')) or '').strip()
    if not q:
      continue
    a = (row.get(field_map.get('answer', '')) or '').strip()
    cat = (row.get(field_map.get('category', '')) or '').strip() or None
    rows_to_insert.append((q, a or None, cat))

  if not rows_to_insert:
    raise HTTPException(status_code=400, detail='유효한 Q&A 항목이 없습니다')

  inserted = 0
  updated = 0
  async with db_connect() as db:
    for q, a, cat in rows_to_insert:
      # 같은 session + 같은 question_text (custom) 있으면 UPDATE
      cursor = await db.execute(
        "SELECT id FROM qa_pairs WHERE session_id = ? AND source = 'custom' AND question_text = ?",
        (session_id, q)
      )
      existing = await cursor.fetchone()
      if existing:
        await db.execute(
          "UPDATE qa_pairs SET answer_text = ?, category = ?, updated_at = datetime('now') WHERE id = ?",
          (a, cat, existing[0])
        )
        updated += 1
      else:
        await db.execute(
          'INSERT INTO qa_pairs (session_id, source, question_text, answer_text, category, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
          (session_id, 'custom', q, a, cat, inserted)
        )
        inserted += 1
    await db.commit()

  return success({'inserted': inserted, 'updated': updated, 'total': inserted + updated})


@router.post('/{session_id}/qa-pairs/generate')
async def trigger_qa_generation(
  session_id: int,
  user: dict = Depends(get_current_user)
):
  """자료 기반 Q&A 자동 생성 (수동 트리거). 백그라운드 실행."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))

    # indexed 문서가 있는지 확인
    cursor = await db.execute(
      "SELECT COUNT(*) as cnt FROM documents WHERE session_id = ? AND status = 'indexed'",
      (session_id,)
    )
    row = await cursor.fetchone()
    if not row or row['cnt'] == 0:
      raise HTTPException(status_code=400, detail='인덱싱된 자료가 없습니다. 먼저 자료를 업로드하세요.')

  task = asyncio.create_task(generate_qa_for_session(session_id))
  task.add_done_callback(qa_log_task_exception)
  return success({'message': 'Q&A 생성이 시작되었습니다. 완료까지 잠시 기다려주세요.'})


@router.post('/{session_id}/find-answer')
async def find_answer_endpoint(
  session_id: int,
  body: FindAnswerRequest,
  user: dict = Depends(get_current_user)
):
  """
  답변 찾기 — 답변 즉시 반환, 번역은 백그라운드.
  utterance_id 제공 시 detected_questions 에 저장/업데이트 (새로고침 후에도 유지).
  """
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))

  # 질문 정리(Fable DESIGN-FIX) — 발화에 연결된 질문이면 AI 정리문/사용자가 고친 문장으로 찾는다.
  #   edited 면 보낸 문장 그대로(사용자가 고친 것). 그 발화 자신의 옛 답은 재사용 후보에서 뺀다.
  search_text = body.question_text.strip()
  basis = 'raw'
  heard_text = None
  if body.utterance_id:
    if body.edited:
      basis = 'edited'
    else:
      try:
        async with db_connect() as db:
          cur = await db.execute(
            '''SELECT question_interpreted, interpret_status, answer_basis, question_text, question_edited
               FROM detected_questions WHERE session_id = ? AND utterance_id = ?''',
            (session_id, body.utterance_id),
          )
          r = await cur.fetchone()
        if r and r[2] == 'edited' and (r[4] or '').strip():
          search_text = r[4].strip()
          basis = 'edited'
        elif r and (r[0] or '').strip() and r[1] == 'ok':
          heard_text = (r[3] or '').strip() or None
          search_text = r[0].strip()
          basis = 'interpreted'
      except Exception:
        pass
  # 고친 질문은 찾기 «전에» 저장한다 — 새로고침 뒤에도 카드가 고친 문장을 보이고, 찾는 사이 «되돌리기»(question-reset)가
  #   이 행을 비울 수 있게(Fable 2차 비차단 ①). 늦게 끝난 답은 아래 UPSERT 가 문장이 같을 때만 쓴다.
  if body.utterance_id and basis == 'edited':
    try:
      async with db_connect() as db:
        await db.execute(
          '''INSERT INTO detected_questions (session_id, utterance_id, question_text, question_edited, answer_basis)
             VALUES (?, ?, ?, ?, 'edited')
             ON CONFLICT(session_id, utterance_id) DO UPDATE SET
               question_edited = excluded.question_edited, answer_basis = 'edited',
               answer_text = NULL, answer_tier = NULL, matched_qa_id = NULL, answer_sources = NULL''',
          (session_id, body.utterance_id, search_text, search_text),
        )
        await db.commit()
    except Exception as e:
      import logging
      logging.getLogger('q-note').warning(f'find-answer edited persist failed: {e}')

  result = await find_answer(session_id, search_text, exclude_utterance_id=body.utterance_id, heard_text=heard_text,
                             # 직접 입력한 질문(발화에 안 묶임 — 화면 임시 번호는 음수)만 녹취도 본다
                             with_transcript=not body.utterance_id or body.utterance_id < 0)
  result['question_used'] = search_text
  result['answer_basis'] = basis

  # 번역 언어 정보를 추출하고 응답에서 제거 (내부용)
  translation_lang = result.pop('_translation_lang', None)

  # 답변이 있고 번역이 아직 없으면 → 백그라운드 번역 시작
  if result.get('answer') and not result.get('answer_translation') and translation_lang:
    async def _bg_translate():
      try:
        translated = await translate_answer_text(result['answer'], translation_lang)
        if translated:
          result['answer_translation'] = translated
      except Exception:
        pass
    import asyncio
    task = asyncio.create_task(_bg_translate())
    try:
      await asyncio.wait_for(asyncio.shield(task), timeout=1.0)
    except asyncio.TimeoutError:
      pass

  # utterance_id 제공 시 detected_questions 에 저장 (persistence)
  if body.utterance_id and result.get('answer'):
    try:
      async with db_connect() as db:
        sources_json = json.dumps(result.get('sources', []), ensure_ascii=False) if result.get('sources') else None
        # 발화당 1행(UPSERT) · 원문으로 찾은 답은 정리문/고친 문장 답을 덮지 않는다(prefetch 와 같은 조건)
        await db.execute('''
          INSERT INTO detected_questions
            (session_id, utterance_id, question_text, answer_text, answer_tier, matched_qa_id, answer_sources, answered_at, answer_basis)
          VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), ?)
          ON CONFLICT(session_id, utterance_id) DO UPDATE SET
            answer_text = excluded.answer_text, answer_tier = excluded.answer_tier,
            matched_qa_id = excluded.matched_qa_id, answer_sources = excluded.answer_sources,
            answered_at = excluded.answered_at, answer_basis = excluded.answer_basis
          WHERE NOT (excluded.answer_basis = 'raw'
                     AND COALESCE(detected_questions.answer_basis, '') IN ('interpreted', 'edited'))
            AND NOT (excluded.answer_basis = 'edited'
                     AND (COALESCE(detected_questions.answer_basis, '') != 'edited'
                          OR COALESCE(detected_questions.question_edited, '') != ?))
        ''', (
          session_id, body.utterance_id, body.question_text.strip(),
          result['answer'], result.get('tier'), result.get('matched_qa_id'), sources_json, basis,
          search_text,
        ))
        await db.commit()
    except Exception as e:
      import logging
      logging.getLogger('q-note').warning(f'find-answer persist failed: {e}')

  return success(result)


@router.post('/{session_id}/translate-answer')
async def translate_answer_endpoint(
  session_id: int,
  body: FindAnswerRequest,
  user: dict = Depends(get_current_user)
):
  """답변 텍스트 번역 (프론트에서 답변 표시 후 별도 호출)."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))

  from services.answer_service import _get_session_languages, wants_translation
  answer_lang, translation_lang, meeting_lang, translate_enabled = await _get_session_languages(session_id)
  effective_answer_lang = answer_lang or meeting_lang

  if body.target_language:
    # 호출자가 목적지를 명시했다 = 회의 언어 슬롯 렌더링(수동 질문). 세션 번역 설정과 무관하게 수행한다.
    effective_trans = body.target_language
  else:
    # #241 — 목적지를 지어내지 않는다. 옛 코드의 `translation_lang or (반대말)` 폴백이
    #   "한국어 회의면 무조건 영어" 의 원인 중 하나였다. 세션 설정이 유일한 권위다.
    if not wants_translation(translate_enabled, translation_lang, effective_answer_lang):
      return success({'translation': ''})
    effective_trans = translation_lang

  translated = await translate_answer_text(body.question_text.strip(), effective_trans)
  return success({'translation': translated})


@router.post('/{session_id}/retranslate')
async def retranslate_missing(session_id: int, user: dict = Depends(get_current_user)):
  """번역이 빠진 줄만 다시 번역한다(생성자만 · 한 번에 40줄, 남으면 화면이 이어서 부른다)."""
  from services.retranslate import retranslate_session
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))
  return success(await retranslate_session(session_id, limit=40))


@router.post('/{session_id}/utterances/{utterance_id}/question-reset')
async def reset_question_edit(
  session_id: int,
  utterance_id: int,
  user: dict = Depends(get_current_user)
):
  """카드에서 고친(합친) 질문을 되돌린다 — 고친 문장과 그 답을 지워 다음 «답 찾기» 가 AI 정리문(또는 들린 그대로)으로 찾게.
  (Fable 완료 검증 2 — 화면만 되돌리면 서버는 고친 문장의 답을 계속 돌려줬다.) 쓰기라 답 찾기와 같은 권한."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))
    cur = await db.execute(
      '''UPDATE detected_questions
         SET question_edited = NULL, answer_basis = NULL,
             answer_text = NULL, answer_tier = NULL, matched_qa_id = NULL, answer_sources = NULL, answered_at = NULL
         WHERE session_id = ? AND utterance_id = ? AND answer_basis = ?''',
      (session_id, utterance_id, 'edited'),
    )
    changed = cur.rowcount > 0
    await db.commit()
  return success({'reset': changed})


@router.get('/{session_id}/utterances/{utterance_id}/cached-answer')
async def get_cached_answer(
  session_id: int,
  utterance_id: int,
  user: dict = Depends(get_current_user)
):
  """
  Prefetch된 답변 캐시 조회. 있으면 즉시 반환 (0ms), 없으면 404.
  프론트에서: 먼저 이것 시도 → 404면 find-answer 호출.
  """
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    await _load_session_or_403(db, session_id, user['user_id'], user.get('business_id'))

    cursor = await db.execute(
      'SELECT * FROM detected_questions WHERE session_id = ? AND utterance_id = ? AND answer_text IS NOT NULL',
      (session_id, utterance_id)
    )
    row = await cursor.fetchone()
    if not row:
      raise HTTPException(status_code=404, detail='No cached answer')

    return success({
      'answer': row['answer_text'],
      'answer_tier': row['answer_tier'],
      'matched_qa_id': row['matched_qa_id'],
      'sources': json.loads(row['answer_sources']) if row['answer_sources'] else [],
    })


# ─── Public (인증 없음) ─────────────────────────────────────
# 사이클 N+25 — 외부 공유 링크. share_token 기반 read-only 미리보기.
# share_token 발급은 POST /{session_id}/share (소유자만). 본 라우트는 anonymous.

@router.get('/public/by-token/{token}')
async def get_public_session_by_token(token: str):
  """share_token 으로 세션 read-only 조회 (외부 공유 미리보기).

  반환: 회의 메타 + utterances + summary. 적은 글(brief·pasted_context)·녹음 잠금은 싣지 않는다(services/note_privacy).
  """
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cursor = await db.execute(
      'SELECT * FROM sessions WHERE share_token = ? AND status IN ("completed", "active")',
      (token,)
    )
    row = await cursor.fetchone()
    if not row:
      raise HTTPException(status_code=404, detail='not_found_or_expired')
    # 만료 검사 (share_expires_at 가 있으면)
    if row['share_expires_at']:
      cur = await db.execute("SELECT datetime('now') >= ? AS expired", (row['share_expires_at'],))
      expired = (await cur.fetchone())['expired']
      if expired:
        raise HTTPException(status_code=410, detail='link_expired')

    session_id = row['id']
    cursor = await db.execute(
      # speaker_id — 화자 행(speakers)과 잇는 열쇠. 옛 `speaker` 텍스트 열은 실시간 경로가 안 쓰는 레거시라
      #   늘 'unknown' 이었다(공개 노트 화자가 전부 «unknown» 으로 보였다, Fable 2026-10-04).
      '''SELECT id, speaker, speaker_id, original_text, translated_text, original_language,
                is_question, start_time, end_time
         FROM utterances WHERE session_id = ? ORDER BY id ASC''',
      (session_id,)
    )
    utterances = [dict(r) for r in await cursor.fetchall()]

    # ★ 2026-10-05 화이트리스트 — 링크 소지자 누구나 여는 응답이다. 내부 키·자동 인식 흔적(누구로·유사도)은
    #   싣지 않는다(VOICE_PROFILE_DESIGN §4-1). 화면은 id·이름·«작성자» 만 쓴다.
    cursor = await db.execute(
      'SELECT id, participant_name, is_self '
      'FROM speakers WHERE session_id = ? ORDER BY id ASC',
      (session_id,)
    )
    speakers = [dict(r) for r in await cursor.fetchall()]

    cursor = await db.execute(
      'SELECT key_points, full_summary FROM summaries WHERE session_id = ?',
      (session_id,)
    )
    summary_row = await cursor.fetchone()
    summary = dict(summary_row) if summary_row else None
    # ★ 2026-12-08 — 요약의 정본은 sessions.summary_*(N+88 «요약 생성» 이 여기만 쓴다). 옛 summaries 표만 읽어
    #   요즘 만든 요약이 공유 링크에 한 번도 안 나왔다(dev 실측: 요약 있는 노트 11건 · summaries 표 3건).
    #   응답 모양은 그대로(key_points = 줄바꿈으로 이은 글) — 공개 화면이 split('\n') 으로 읽는다.
    _keys = row.keys()
    if 'summary_full' in _keys and (row['summary_full'] or row['summary_key_points']):
      _kp = row['summary_key_points']
      try:
        _kp_list = json.loads(_kp) if _kp else []
      except (TypeError, ValueError):
        _kp_list = [_kp] if _kp else []
      if not isinstance(_kp_list, list):
        _kp_list = [str(_kp_list)]
      summary = {
        'key_points': '\n'.join(f'· {str(x).strip()}' for x in _kp_list if str(x).strip()) or None,
        'full_summary': row['summary_full'] or None,
        # 간략요약 — 총정리와 맞는 것만(낡은 간략은 밖으로 내보내지 않는다)
        'brief': row['summary_brief'] if _ns.brief_fresh(row) else None,
      }

    # 민감 필드 제외하고 응답 (active_recorder_token / heartbeat / pasted_context 등 제외)
    public_meta = {
      'id': row['id'],
      'title': row['title'],
      'language': row['language'],
      'meeting_languages': json.loads(row['meeting_languages']) if row['meeting_languages'] else [],
      'translation_language': row['translation_language'],
      'duration_seconds': row['duration_seconds'],
      'utterance_count': row['utterance_count'],
      'status': row['status'],
      'created_at': row['created_at'],
      'shared_at': row['shared_at'],
      'participants': json.loads(row['participants']) if row['participants'] else [],
      'input_type': row['input_type'] if 'input_type' in row.keys() else 'voice',
      'body': row['body'] if 'body' in row.keys() else None,
    }
    return success({
      'session': public_meta,
      'utterances': utterances,
      'speakers': speakers,
      'summary': summary,
    })
