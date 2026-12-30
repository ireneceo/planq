# 끊긴 로그인 — 접속 토큰(15분)을 바로 거절한다 (2026-12-30 · docs/ACCOUNT_SECURITY_DESIGN.md FIX-1·2)
#   메인 서버 services/accessToken.js 와 같은 규칙: 토큰의 iat <= 끊은 시각(초)이면 거절.
#   메인 서버가 끊을 때 POST /api/internal/session-cut 으로 알려 주고, 이 서버가 시작할 때 목록을 한 번 받아 온다.
import asyncio
import logging
import os
import time
import weakref

import httpx

logger = logging.getLogger('q-note.session_cut')
KEEP_SEC = 31 * 60   # 가장 오래 사는 접속 토큰(관리자 대리 로그인 30분) + 1분

_device: dict[int, int] = {}
_user: dict[int, int] = {}
_no_device: dict[int, int] = {}
_sockets: 'weakref.WeakKeyDictionary' = weakref.WeakKeyDictionary()   # websocket → (user_id, did)


def _put(m: dict, key, sec) -> None:
  try:
    k, s = int(key), int(sec)
  except (TypeError, ValueError):
    return
  m[k] = max(s, m.get(k, 0))
  old = int(time.time()) - KEEP_SEC
  for x in [x for x, v in m.items() if v < old]:
    del m[x]


def is_cut(payload: dict) -> bool:
  uid = int(payload.get('userId') or payload.get('user_id') or 0)
  did = payload.get('did')
  cut = max(_user.get(uid, 0), _device.get(int(did), 0) if did else _no_device.get(uid, 0))
  return cut > 0 and int(payload.get('iat') or 0) <= cut


def track(websocket, user_id: int, did) -> None:
  _sockets[websocket] = (int(user_id), int(did) if did else None)


async def apply(user_id: int, did, cutoff: int, scope: str) -> int:
  """끊기 한 건 — 목록에 넣고 그 사람·기기의 열린 웹소켓을 닫는다. 닫은 수."""
  uid = int(user_id)
  d = int(did) if did else None
  if scope == 'device':
    _put(_device, d, cutoff)
    _put(_no_device, uid, cutoff)
  elif scope == 'no_device':
    _put(_no_device, uid, cutoff)
  else:   # 'all' · 'others'
    _put(_user, uid, cutoff)
  hit = []
  for ws, (u, wd) in list(_sockets.items()):
    if u != uid:
      continue
    if scope == 'device' and wd not in (None, d):
      continue
    if scope == 'no_device' and wd is not None:
      continue
    if scope == 'others' and wd is not None and wd == d:
      continue
    hit.append(ws)
  for ws in hit:
    try:
      await ws.close(code=4001, reason='signed out')
    except Exception:
      pass
  return len(hit)


async def load_from_main() -> None:
  """시작할 때 한 번(메인 서버가 늦게 뜨면 몇 번 더) — 재시작 직전에 끊은 토큰이 되살아나지 않게."""
  key = os.getenv('INTERNAL_API_KEY', '')
  base = (os.environ.get('PLANQ_NODE_BASE_URL') or os.environ.get('PLANQ_BACKEND_URL') or 'http://localhost:3003').rstrip('/')
  if not key:
    return
  for wait in (0, 3, 10, 30):
    await asyncio.sleep(wait)
    try:
      async with httpx.AsyncClient(timeout=4) as c:
        r = await c.get(f'{base}/api/internal/session-cuts', headers={'x-internal-api-key': key})
        r.raise_for_status()
        data = r.json().get('data') or {}
      for m, k in ((_device, 'devices'), (_user, 'users'), (_no_device, 'no_device')):
        for x in data.get(k) or []:
          _put(m, x.get('id'), x.get('cutoff'))
      return
    except Exception as e:
      logger.warning('session cuts load failed: %s', e)
