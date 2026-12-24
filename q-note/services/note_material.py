"""«이 노트» 의 재료 — 녹취 말고 붙인 자료·등록 답·노트에 적은 글, 그리고 «말할 답» 이 읽는 최근 녹취.

2026-12-24 Irene «버튼에 따라 범위가 자료냐 노트냐로 나눠지는게 이상한 거 아닌가» · Fable DESIGN-READY —
  질문 줄 두 단추는 **범위가 아니라 답의 모양**이 다르다. 둘 다 이 노트(녹취 + 자료 + 등록 답)를 본다.
  - 노트에게 묻기(routers/note_asks) → load_materials
  - 말할 답(answer_service.find_answer with_transcript) → load_transcript_tail
"""
import logging
import re
from typing import Optional

import aiosqlite

from services.database import connect as db_connect
from services.embedding_service import blob_to_embedding, cosine_similarity, embed_text
from services.note_ask import build_transcript, parse_participants

logger = logging.getLogger('q-note.material')

DOCS_WHOLE_MAX = 20_000     # 자료 글이 이만큼 이하면 통째로 — 찾기가 놓치는 일이 없다
DOC_CHUNKS_TOP = 8
QA_ALL_MAX = 30             # 등록 답이 이만큼 이하면 전부 후보(낱말이 안 겹쳐도 뜻으로 고른다)
QA_TOP = 3
QA_MIN_SIM = 0.30
NOTE_TEXT_MAX = 8_000
SAY_TRANSCRIPT_MAX = 12_000

NOTE_TEXT_ID = 1            # 노트에 적은 글(설명·붙여 넣은 글)은 노트당 하나


async def _load_docs(session_id: int, question: str, whole_max: int = DOCS_WHOLE_MAX, top_k: int = DOC_CHUNKS_TOP) -> dict:
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cur = await db.execute(
      '''SELECT c.id, c.content, COALESCE(NULLIF(d.title, ''), d.original_filename) AS name
         FROM document_chunks c JOIN documents d ON c.document_id = d.id
         WHERE d.session_id = ? AND d.status = 'indexed' ORDER BY c.document_id, c.chunk_index''', (session_id,))
    chunks = [dict(r) for r in await cur.fetchall()]
  if sum(len(c['content'] or '') for c in chunks) > whole_max:
    from services.answer_service import _search_document_chunks
    # 앞부분 조각 대체는 끈다 — 무관한 자료가 근거로 뜬다
    hit = await _search_document_chunks(session_id, question, top_k=top_k, fallback_head=False)
    ids = {h['id'] for h in hit}
    chunks = [c for c in chunks if c['id'] in ids]
  return {('doc', c['id']): {'name': c['name'] or '', 'text': c['content'] or ''} for c in chunks if (c['content'] or '').strip()}


async def _load_registered(session_id: int, question: str) -> dict:
  from services.answer_service import _fts5_candidates, ensure_qa_embedding
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cur = await db.execute(
      "SELECT * FROM qa_pairs WHERE session_id = ? AND answer_text IS NOT NULL AND answer_text != '' ORDER BY id LIMIT ?",
      (session_id, QA_ALL_MAX + 1))
    cands = [dict(r) for r in await cur.fetchall()]
  if not cands:
    return {}
  if len(cands) > QA_ALL_MAX:
    cands = await _fts5_candidates(session_id, question, '', (), limit=QA_ALL_MAX)
  q_emb = await embed_text(question)
  scored = []
  for c in cands:
    if q_emb is None:
      scored.append((QA_MIN_SIM, c))
      continue
    emb = blob_to_embedding(c['embedding']) if c.get('embedding') else None
    if emb is None:
      emb = await embed_text(f"{c['question_text']} {c.get('keywords') or ''}".strip())
      await ensure_qa_embedding(c['id'], f"{c['question_text']} {c.get('keywords') or ''}".strip())
    sim = float(cosine_similarity(q_emb, emb)) if emb is not None else 0.0
    if sim >= QA_MIN_SIM:
      scored.append((sim, c))
  scored.sort(key=lambda x: -x[0])
  return {('qa', c['id']): {'name': c['question_text'] or '', 'text': c['answer_text'] or ''} for _, c in scored[:QA_TOP]}


def note_text_of(sess) -> str:
  """노트 설정에 적은 설명 + 붙여 넣은 글."""
  return '\n\n'.join(p for p in ((sess['brief'] or '').strip(), (sess['pasted_context'] or '').strip()) if p)[:NOTE_TEXT_MAX]


async def load_materials(session_id: int, question: str) -> dict:
  """→ {(kind, id): {name, text}} — kind: doc / qa / text. 한 갈래가 실패해도 나머지로 답한다(로그는 남긴다)."""
  out: dict = {}
  for fn in (_load_docs, _load_registered):
    try:
      out.update(await fn(session_id, question))
    except Exception as e:  # noqa: BLE001
      logger.warning(f'{fn.__name__} failed session={session_id}: {e}')
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cur = await db.execute('SELECT brief, pasted_context FROM sessions WHERE id = ?', (session_id,))
    row = await cur.fetchone()
  if row and note_text_of(row):
    out[('text', NOTE_TEXT_ID)] = {'name': '', 'text': note_text_of(row)}
  return out


_PREFIX = {'doc': 'D', 'qa': 'Q', 'text': 'N'}
_KIND = {v: k for k, v in _PREFIX.items()}
_LABEL = {'doc': 'Material', 'qa': 'Registered answer', 'text': 'Notes the user wrote before the meeting'}


def format_materials(mats: dict) -> str:
  parts = []
  for (kind, mid), m in mats.items():
    head = f'[{_PREFIX[kind]}{mid}] {_LABEL[kind]}' + (f": {m['name']}" if m['name'] else '')
    parts.append(f"{head}\n{m['text']}")
  return '\n\n'.join(parts)


def parse_ref(raw) -> Optional[tuple]:
  """모델이 준 근거 번호 → (kind, id). «#12»·«12» = 녹취, «D3» 자료, «Q5» 등록 답, «N1» 적은 글."""
  m = re.fullmatch(r'\[?\s*([#DQN]?)\s*(\d+)\s*\]?', str(raw or '').strip(), re.I)
  if not m:
    return None
  return _KIND.get(m.group(1).upper(), 'transcript'), int(m.group(2))


_ID_IN_TEXT = re.compile(r'\s*\[[#DQN]\d+[^\]]*\]')


def strip_refs(text: str) -> str:
  """답 글에 섞인 내부 번호(«[#1650]»)를 뗀다 — 근거는 칩으로 보인다."""
  return _ID_IN_TEXT.sub('', text or '').strip()


_WS = re.compile(r'\s+')


def _norm(s: str) -> str:
  return _WS.sub(' ', s or '').strip().lower()


def check_material_citations(cits: list[dict], mats: dict) -> list[dict]:
  """기계 가드 — 보낸 재료에 없는 번호, 원문에 없는 인용문이면 근거 자체를 버린다(녹취와 달리 시각이 안 남는다)."""
  out, seen = [], set()
  for c in cits:
    key = (c.get('kind'), c.get('id'))
    q = (c.get('quote') or '').strip().strip('"').strip('“”')
    if key not in mats or key in seen or not q or _norm(q) not in _norm(mats[key]['text']):
      continue
    seen.add(key)
    out.append({'kind': key[0], 'ref_id': key[1], 'quote': q})
  return out


async def material_names(refs: list[tuple]) -> dict:
  """저장된 근거의 이름을 지금 DB 에서 — 지워진 자료는 빠진다(화면이 «삭제된 자료»)."""
  out: dict = {}
  sql = {'doc': '''SELECT c.id AS id, COALESCE(NULLIF(d.title, ''), d.original_filename) AS name
                   FROM document_chunks c JOIN documents d ON c.document_id = d.id WHERE c.id IN ({})''',
         'qa': 'SELECT id, question_text AS name FROM qa_pairs WHERE id IN ({})'}
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    for kind, q in sql.items():
      ids = sorted({r[1] for r in refs if r[0] == kind})
      if not ids:
        continue
      cur = await db.execute(q.format(','.join('?' * len(ids))), ids)
      for r in await cur.fetchall():
        out[(kind, r['id'])] = r['name'] or ''
  return out


async def load_transcript_tail(session_id: int) -> tuple[str, str]:
  """«말할 답» 이 읽는 최근 녹취 → (녹취 줄, 앞부분 요약). 부르는 순간의 확정 발화만."""
  async with db_connect() as db:
    db.row_factory = aiosqlite.Row
    cur = await db.execute(
      'SELECT id, speaker_id, original_text, start_time FROM utterances WHERE session_id = ? ORDER BY id', (session_id,))
    utts = [dict(r) for r in await cur.fetchall()]
    cur = await db.execute(
      'SELECT id, deepgram_speaker_id, participant_name, is_self FROM speakers WHERE session_id = ?', (session_id,))
    spk = [dict(r) for r in await cur.fetchall()]
    cur = await db.execute('SELECT participants, summary_full FROM sessions WHERE id = ?', (session_id,))
    sess = await cur.fetchone()
  if not utts or not sess:
    return '', ''
  text, _rows, truncated = build_transcript(utts, spk, parse_participants(sess['participants']), 'en', max_chars=SAY_TRANSCRIPT_MAX)
  return text, ((sess['summary_full'] or '')[:8000] if truncated else '')
