"""노트에게 묻기 — 녹취 조립·화자 이름·인용 검사 (2026-12-08 · Fable DESIGN-READY).

화면은 질문만 보낸다. 서버가 DB 에 저장된 확정 발화(utterances)를 직접 읽는다 — 말하는 중(미확정) 글자는 넣지 않는다.
화자 이름은 화면 QNotePage.speakerLabelFor 와 같은 규칙(이 파일 speaker_label_for). 바꾸면 둘을 같이.
"""
import json
import re
from typing import Optional

from services.llm_service import extract_significant_numbers

# 화상회의 상대 채널의 화자 키 시작값 — routers/live.py MC_REMOTE_BASE · 화면 QNotePage MC_REMOTE_BASE 와 같은 값.
MC_REMOTE_BASE = 100
TRANSCRIPT_MAX_CHARS = 80_000

_LABELS = {
  'ko': {'self': '나', 'other': '상대', 'other_n': '상대 {n}'},
  'en': {'self': 'Me', 'other': 'Other', 'other_n': 'Other {n}'},
}


def _labels(ui_language: Optional[str]) -> dict:
  return _LABELS['ko'] if (ui_language or 'ko').lower().startswith('ko') else _LABELS['en']


def fmt_time(sec) -> str:
  """화면 formatTime 과 같은 mm:ss. 값이 없으면 ''."""
  if not isinstance(sec, (int, float)):
    return ''
  m = int(sec // 60)
  s = int(sec % 60)
  return f'{m:02d}:{s:02d}'


def speaker_label_for(speaker_row_id, speakers: list[dict], participants: list[dict], labels: dict) -> str:
  """화면 speakerLabelFor 의 저장된 노트 경로와 같다(dg 화자 id 는 speakers 행에서만 온다)."""
  p_count = len(participants or [])
  only_name = (participants[0].get('name') if p_count == 1 and isinstance(participants[0], dict) else None)
  if speaker_row_id is None:
    return labels['other']
  match = next((s for s in speakers if s['id'] == speaker_row_id), None)
  if not match:
    return labels['other']
  if match['is_self']:
    return labels['self']
  if match['participant_name']:
    return match['participant_name']
  if only_name:
    return only_name
  if (match['deepgram_speaker_id'] if match['deepgram_speaker_id'] is not None else -1) >= MC_REMOTE_BASE:
    remotes = sorted(
      [s for s in speakers if not s['is_self'] and not s['participant_name']
       and (s['deepgram_speaker_id'] if s['deepgram_speaker_id'] is not None else -1) >= MC_REMOTE_BASE],
      key=lambda s: s['id'])
    if len(remotes) >= 2:
      for i, s in enumerate(remotes):
        if s['id'] == match['id']:
          return labels['other_n'].format(n=i + 1)
  return labels['other']


def parse_participants(raw) -> list[dict]:
  if not raw:
    return []
  try:
    v = json.loads(raw)
  except (TypeError, ValueError):
    return []
  return [p for p in v if isinstance(p, dict)] if isinstance(v, list) else []


def build_transcript(utterances: list[dict], speakers: list[dict], participants: list[dict], ui_language: Optional[str],
                     max_chars: int = TRANSCRIPT_MAX_CHARS):
  """→ (transcript_text, rows_by_id, truncated).
  rows_by_id[id] = {speaker, time, text} — 인용 칩을 서버가 채우는 재료.
  넘치면 발화 경계에서 최근 max_chars 만 남긴다."""
  labels = _labels(ui_language)
  lines: list[tuple[int, str]] = []
  rows: dict[int, dict] = {}
  for u in utterances:
    text = (u['original_text'] or '').strip()
    if not text:
      continue
    spk = speaker_label_for(u['speaker_id'], speakers, participants, labels)
    t = fmt_time(u['start_time'])
    rows[u['id']] = {'speaker': spk, 'time': t, 'text': text}
    lines.append((u['id'], f"[#{u['id']} {t} {spk}] {text}" if t else f"[#{u['id']} {spk}] {text}"))
  total = 0
  kept: list[str] = []
  truncated = False
  for _, line in reversed(lines):
    if total + len(line) + 1 > max_chars and kept:
      truncated = True
      break
    kept.append(line)
    total += len(line) + 1
  kept.reverse()
  if truncated:
    first_kept = int(re.match(r'\[#(\d+)', kept[0]).group(1))
    rows = {k: v for k, v in rows.items() if k >= first_kept}
  return '\n'.join(kept), rows, truncated


_WS = re.compile(r'\s+')


def _norm(s: str) -> str:
  return _WS.sub(' ', s or '').strip().lower()


def check_citations(cits: list[dict], rows: dict[int, dict]) -> list[dict]:
  """기계 가드 — 보낸 집합에 없는 id 는 버린다 · quote 가 그 발화 원문의 부분 문자열이 아니면 quote 만 버린다.
  화자·시각은 LLM 이 아니라 DB 에서 채운다."""
  out = []
  seen = set()
  for c in cits:
    uid = c.get('id')
    if uid not in rows or uid in seen:
      continue
    seen.add(uid)
    row = rows[uid]
    q = (c.get('quote') or '').strip().strip('"').strip('“”')
    if q and _norm(q) not in _norm(row['text']):
      q = ''
    out.append({'utterance_id': uid, 'quote': q})
  return out


def unverified_numbers(answer: str, source: str) -> list[str]:
  """답의 두 자리 이상 숫자 중 녹취(+질문·앞부분 요약)에 없는 것. 재시도하지 않고 경고 줄만."""
  have = set(extract_significant_numbers(source))
  return [n for n in extract_significant_numbers(answer) if n not in have]


def enrich_citations(cits: list[dict], rows: dict[int, dict]) -> list[dict]:
  """저장된 citations(JSON) → 화면용(speaker·time·quote). 지금 행이 없으면(발화 삭제 등) id·quote 만."""
  out = []
  for c in cits or []:
    uid = c.get('utterance_id')
    r = rows.get(uid) or {}
    out.append({'utterance_id': uid, 'quote': c.get('quote') or '', 'speaker': r.get('speaker') or '', 'time': r.get('time') or ''})
  return out
