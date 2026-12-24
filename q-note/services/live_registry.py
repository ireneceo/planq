"""녹음 스트림 등록부 · 보는 기기 구독 (2026-12-08 · Fable 설계 docs/QNOTE_MULTIDEVICE_RECORDING_DESIGN.md U1·U2)

축: **잠금 = 서버가 보는 살아 있는 스트림.** 화면 심박이 아니라 `/ws/live` 연결이 잠금의 주인이다.
  - 한 노트(session_id)에는 녹음 스트림이 하나만 등록된다. 새 스트림이 오면 옛 것을 4009 로 닫는다.
  - 같은 노트를 **보는** 기기(`/ws/watch`)는 녹음 스트림이 보내는 사건 중 화이트리스트만 받는다.
q-note 는 단일 uvicorn 프로세스 가정(live.py `_active_live_streams` 와 같은 전제)이라 메모리 등록부로 충분하다.
"""
import asyncio
import logging
from datetime import datetime, timezone

logger = logging.getLogger('q-note.live_registry')

# 닫는 까닭 — 화면이 이 숫자로 «다른 기기로 옮겨졌다» 를 안다(자동 재개 금지)
CLOSE_MOVED = 4009

RECORDER_LOCK_STALE_SECONDS = 12  # heartbeat 5s × 2회 + 버퍼 — routers/sessions.py 와 같은 값(정본은 여기)

DEVICE_KINDS = {'phone', 'tablet', 'desktop_app', 'browser'}
PLATFORMS = {'ios', 'android', 'windows', 'mac', 'web'}

# 보는 기기에 넘기는 사건 — 이것 말고는 녹음하는 기기에만 간다(질문 답·오류·경고·과금 신호 등)
WATCH_EVENTS = {'transcript', 'interim_translation', 'finalized', 'enrichment', 'speaker_named', 'utterance_end', 'recorder_state'}
MAX_WATCH_PER_USER = 3
WATCH_QUEUE_MAX = 500

# session_id -> {'ws': 실제 WebSocket, 'token': str|None, 'user_id': int, 'device_kind', 'platform', 'started_at', 'evicted': bool}
recorders: dict[int, dict] = {}
# session_id -> set[asyncio.Queue]
_watchers: dict[int, set] = {}
_watch_count_by_user: dict[int, int] = {}


def lock_state(row) -> dict:
  """세션 row 에서 녹음 잠금 상태를 유도. stale(12초 초과)이면 active=False."""
  def _get(k):
    try:
      return row[k]
    except (KeyError, IndexError):
      return None
  token = _get('active_recorder_token')
  hb = _get('recorder_heartbeat_at')
  base = {
    'device_id': _get('recorder_device_id'),
    'device_kind': _get('recorder_device_kind'),
    'platform': _get('recorder_platform'),
    'started_at': _get('recorder_started_at'),
  }
  if not token or not hb:
    return {'active': False, 'token': None, 'heartbeat_at': hb, 'stale': False, **base}
  try:
    hb_dt = datetime.fromisoformat(hb.replace('Z', '+00:00'))
    if hb_dt.tzinfo is None:
      hb_dt = hb_dt.replace(tzinfo=timezone.utc)
    age = (datetime.now(timezone.utc) - hb_dt).total_seconds()
  except Exception:
    age = RECORDER_LOCK_STALE_SECONDS + 1
  stale = age > RECORDER_LOCK_STALE_SECONDS
  return {'active': not stale, 'token': token, 'heartbeat_at': hb, 'stale': stale, **base}


def public_lock(state: dict, mine_token: str | None = None, device_id: str | None = None) -> dict:
  """응답에 싣는 잠금 모양 — 토큰·기기 id 는 싣지 않는다(화이트리스트)."""
  active = bool(state.get('active'))
  return {
    'active': active,
    'heartbeat_at': state.get('heartbeat_at'),
    'mine': bool(mine_token) and active and state.get('token') == mine_token,
    'same_device': bool(device_id) and active and state.get('device_id') == device_id,
    'device_kind': state.get('device_kind') if active else None,
    'platform': state.get('platform') if active else None,
    'started_at': state.get('started_at') if active else None,
  }


def clean_device(kind, platform) -> tuple[str | None, str | None]:
  k = kind if kind in DEVICE_KINDS else None
  p = platform if platform in PLATFORMS else None
  return k, p


# ── 녹음 스트림 ─────────────────────────────────────────────
async def _close_quiet(ws, code: int):
  try:
    await ws.send_json({'type': 'error', 'message': 'recorder_moved'})
  except Exception:
    pass
  try:
    await ws.close(code=code)
  except Exception:
    pass


_evicted: dict[int, int | None] = {}   # id(ws) → user_id — 옮겨져 닫히는 중인 스트림


def evict(session_id: int, keep_ws=None) -> dict | None:
  """이 노트에 등록된 녹음 스트림을 4009 로 닫는다(새 스트림·옮겨 녹음). 닫은 항목을 돌려준다."""
  old = recorders.get(session_id)
  if not old or old['ws'] is keep_ws:
    return None
  old['evicted'] = True
  # ★ 주인 자리에서 바로 뺀다(Fable 완료 검증 B1-a) — 옛 스트림의 finally 가 새 스트림 등록보다 먼저 돌아도
  #   «내가 주인» 으로 읽어 잠금을 지우지 않게. 닫히는 중인 것은 동시 상한 계산용으로만 따로 센다.
  recorders.pop(session_id, None)
  _evicted[id(old['ws'])] = old.get('user_id')
  broadcast(session_id, {'type': 'recorder_state', 'recording': False})
  asyncio.create_task(_close_quiet(old['ws'], CLOSE_MOVED))
  logger.info(f'session={session_id} recorder evicted (user={old.get("user_id")})')
  return old


def register(session_id: int, ws, token: str | None, user_id: int, device_kind=None, platform=None, started_at=None):
  recorders[session_id] = {
    'ws': ws, 'token': token, 'user_id': user_id, 'device_kind': device_kind,
    'platform': platform, 'started_at': started_at, 'evicted': False,
  }
  broadcast(session_id, {'type': 'recorder_state', 'recording': True, 'device_kind': device_kind,
                         'platform': platform, 'started_at': started_at})


# ── 녹음 중 설정 다시 읽기 (2026-12-23 Irene «녹음할때 중간에 설정 바꾸면 적용이 안되는데») ─────
#   신호를 녹음하는 창이 보내면 **다른 기기·다른 창에서 바꾼 설정은 영영 안 닿았다**. 저장한 라우트가 여기로 알린다.
_reload_tasks: dict[int, asyncio.Task] = {}


def set_reload(session_id: int, ws, fn):
  """이 노트의 녹음 스트림이 «설정 다시 읽기» 함수를 건다(register 뒤)."""
  cur = recorders.get(session_id)
  if cur and cur['ws'] is ws:
    cur['reload'] = fn


def request_reload(session_id: int, delay: float = 0.3):
  """녹음 중이면 잠시 뒤 설정을 다시 읽힌다. 이어서 또 오면 앞의 것을 미룬다(어휘는 한 단어씩 저장된다).
  부를 때가 아니라 **읽을 때의** 스트림에 건다 — 그 사이 새 연결로 바뀌었으면 그쪽이 자기 설정과 견준다."""
  if session_id not in recorders:
    return
  old = _reload_tasks.pop(session_id, None)
  if old:
    old.cancel()

  async def _run():
    await asyncio.sleep(delay)
    # 읽기 시작하면 미루기 대상에서 뺀다 — 읽는 도중에 취소되지 않게
    if _reload_tasks.get(session_id) is task:
      _reload_tasks.pop(session_id, None)
    fn = (recorders.get(session_id) or {}).get('reload')
    if fn:
      try:
        await fn()
      except Exception as e:
        logger.warning(f'session={session_id} settings reload failed: {e}')

  task = asyncio.create_task(_run())
  _reload_tasks[session_id] = task


# ── 이 노트에서 지금까지 녹음한 초 (2026-12-24) ─────────────
#   받아쓰기는 녹음 연결을 새로 열 때마다(언어·어휘 저장 · 이어하기 · 끊김 재개 · 다른 기기로 옮기기) 0초부터 다시 센다.
#   새 연결은 이 값을 문장 시각에 더한다. DB 의 마지막 문장 끝만 보면 옛 연결이 닫히며 늦게 저장하는 마지막 문장과 겹친다.
_audio_seconds: dict[int, float] = {}


def note_audio(session_id: int, seconds: float):
  if seconds > _audio_seconds.get(session_id, 0.0):
    _audio_seconds[session_id] = seconds


def audio_so_far(session_id: int) -> float:
  return _audio_seconds.get(session_id, 0.0)


def unregister(session_id: int, ws) -> bool:
  """내가 지금 이 노트의 주인이면 빼고 True. 옮겨져(evict) 이미 다른 스트림이 주인이면 False — 그땐 잠금도 건드리지 않는다."""
  if _evicted.pop(id(ws), None) is not None:
    return False
  cur = recorders.get(session_id)
  if cur and cur['ws'] is ws:
    recorders.pop(session_id, None)
    broadcast(session_id, {'type': 'recorder_state', 'recording': False})
    return True
  return False


def evicted_same_user_count(user_id: int) -> int:
  """닫히는 중인(옮겨져 4009 를 받은) 스트림 — 아직 finally 가 안 돌아 동시 상한에 남아 있다. 상한 계산에서 뺀다."""
  return sum(1 for uid in _evicted.values() if uid == user_id)


# ── 보는 기기 ──────────────────────────────────────────────
def broadcast(session_id: int, payload: dict):
  """보는 기기들의 줄에 넣는다(기다리지 않는다 — 느린 구독자가 녹음 파이프를 막지 않게). 넘치면 버린다."""
  if payload.get('type') not in WATCH_EVENTS:
    return
  qs = _watchers.get(session_id)
  if not qs:
    return
  for q in list(qs):
    try:
      q.put_nowait(payload)
    except asyncio.QueueFull:
      pass


def add_watcher(session_id: int, user_id: int) -> asyncio.Queue | None:
  if _watch_count_by_user.get(user_id, 0) >= MAX_WATCH_PER_USER:
    return None
  q: asyncio.Queue = asyncio.Queue(maxsize=WATCH_QUEUE_MAX)
  _watchers.setdefault(session_id, set()).add(q)
  _watch_count_by_user[user_id] = _watch_count_by_user.get(user_id, 0) + 1
  return q


def remove_watcher(session_id: int, user_id: int, q):
  qs = _watchers.get(session_id)
  if qs and q in qs:
    qs.discard(q)
    if not qs:
      _watchers.pop(session_id, None)
    _watch_count_by_user[user_id] = max(0, _watch_count_by_user.get(user_id, 1) - 1)
    if not _watch_count_by_user[user_id]:
      _watch_count_by_user.pop(user_id, None)


def watcher_count(session_id: int) -> int:
  return len(_watchers.get(session_id) or ())


class FanoutSocket:
  """녹음 연결의 내보내기 한 문(`_emit`) — 녹음하는 기기에 보내고, 화이트리스트 사건은 보는 기기 줄에도 넣는다.
  나머지(receive·close·client_state …)는 실제 소켓으로 넘긴다."""

  def __init__(self, ws, session_id: int):
    self._ws = ws
    self._sid = session_id

  async def send_json(self, data, *args, **kwargs):
    try:
      if isinstance(data, dict):
        broadcast(self._sid, data)
    except Exception:
      pass
    return await self._ws.send_json(data, *args, **kwargs)

  @property
  def raw(self):
    return self._ws

  def __getattr__(self, name):
    return getattr(self._ws, name)
