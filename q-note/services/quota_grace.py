# 이번 달 녹음 한도를 넘긴 «진행 중 녹음» 30분 유예 (2026-12-23 Irene «권고대로» · docs/AI_STOP_NOTICE_DESIGN.md 결정 A)
#   소리를 저장하지 않아 끊긴 구간은 되살릴 수 없다 → 하던 회의는 30분 더 받고, 새 녹음은 막는다.
#   · 유예는 노트(세션)마다 한 번, 벽시계 30분. 넘긴 시간도 사용량에는 그대로 쌓인다.
#   · 끊겼다 다시 이어도 끝나는 시각은 그대로다(다시 30분이 되지 않는다).
#   · 한도가 풀리면(승인·새 달) 지운다. 메모리에만 둔다 — 서버가 다시 뜨면 유예는 사라진다(더 주지 않는 쪽).
import time
from typing import Optional

GRACE_SECONDS = 30 * 60
KEEP_SECONDS = 24 * 3600   # 다 쓴 표시를 이만큼 둔다 — 같은 노트를 다시 켜도 또 주지 않게
_until: dict[int, float] = {}


def begin(session_id: int, now: Optional[float] = None) -> float:
  """녹음 중 한도를 넘었다 — 유예 시작(이미 있으면 그대로). 남은 초를 돌려준다."""
  now = time.monotonic() if now is None else now
  for k in [k for k, v in _until.items() if now - v > KEEP_SECONDS]:
    _until.pop(k, None)
  _until.setdefault(int(session_id), now + GRACE_SECONDS)
  return left(session_id, now)


def left(session_id: int, now: Optional[float] = None) -> float:
  """남은 유예 초. 유예가 없거나 끝났으면 0."""
  now = time.monotonic() if now is None else now
  until = _until.get(int(session_id))
  return max(0.0, until - now) if until is not None else 0.0


def active(session_id: int) -> bool:
  return int(session_id) in _until


def clear(session_id: int) -> None:
  _until.pop(int(session_id), None)
