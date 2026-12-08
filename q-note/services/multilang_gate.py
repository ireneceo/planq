"""다국어 회의(언어 2개) 열림 판정 — 한 곳 (2026-12-08 · Fable 완료 검증 차단 2 · 설계 승인 (b)).

사람 녹음 실측(docs/QNOTE_MULTILANG_MEETING.md §3-7 R1~R7) 전에는 허용 워크스페이스에서만 연다.
서버 받아쓰기(live._resolve_stt_languages)와 설정 창 언어 칩(GET /api/live/multilang)이 이 함수 하나를 본다.

환경 변수 QNOTE_MULTILANG_WORKSPACES:
  비어 있음/없음 = 닫힘(운영 기본) · "6,12" = 그 워크스페이스만 · "*" = 전체(실측 통과 뒤).
"""
import os


def _allowed() -> tuple[bool, set[int]]:
  raw = (os.environ.get('QNOTE_MULTILANG_WORKSPACES') or '').strip()
  if raw == '*':
    return True, set()
  ids = set()
  for x in raw.split(','):
    x = x.strip()
    if x.isdigit():
      ids.add(int(x))
  return False, ids


def multilang_enabled(business_id) -> bool:
  everyone, ids = _allowed()
  if everyone:
    return True
  try:
    return int(business_id) in ids
  except (TypeError, ValueError):
    return False
