# AI 제공사가 «우리 쪽 문제»(선불 잔액 소진·키 오류)로 멈춘 것을 백엔드에 바로 알린다.  2026-12-23
#
# Irene «api 토큰 다써서 안되는게 우리 문제면 관리자에게 빨리 알려야지. 긴급으로» · 설계 Fable (docs/AI_STOP_NOTICE_DESIGN.md §3)
#  - 판정·사건·관리자 알림은 백엔드 dev-backend/services/aiOutage.js 한 곳. 여기는 «멈췄다/다시 된다» 신호만 보낸다.
#  - 실패 신호는 제공사·종류당 60초에 1번(회의 하나가 수백 번 부른다). 실패를 보낸 뒤 첫 성공에 풀림 신호 1번.
#  - 신호 실패는 녹음·번역에 영향이 없다(기다리지 않는다). 키 원문은 보내지 않는다 — sha256 앞 8자만.
import asyncio
import hashlib
import logging
import os
import time
from typing import Optional

import httpx

logger = logging.getLogger('q-note.ai_outage')

# 백엔드의 같은 목록: dev-backend/services/aiOutage.js CREDIT_CODES — 고치면 둘 다.
CREDIT_CODES = {'insufficient_quota', 'credit_balance_exhausted', 'billing_hard_limit_reached', 'billing_not_active'}
REPORT_GAP_SEC = 60
PROBE_GAP_SEC = 300

_last_report: dict = {}      # (provider, kind) → 보낸 시각
_down: set = set()           # 실패를 보고한 제공사 — 다음 성공 때 풀림을 보낸다
_auth_streak: dict = {}      # provider → 성공 없이 이어진 401
_last_probe: dict = {}
_tasks: set = set()


def key_fp(provider: str) -> str:
  key = os.getenv('OPENAI_API_KEY' if provider == 'openai' else 'DEEPGRAM_API_KEY', '')
  return hashlib.sha256(key.encode()).hexdigest()[:8] if key else ''


def status_of(e: BaseException) -> Optional[int]:
  """openai(status_code) · websockets 옛/새 연결 거절(status_code / response.status_code) 공통."""
  s = getattr(e, 'status_code', None)
  if s is None:
    s = getattr(getattr(e, 'response', None), 'status_code', None)
  return int(s) if s is not None else None


def classify(provider: str, e: BaseException) -> Optional[str]:
  """'credit' | 'auth' | None. 일시 429(rate_limit_exceeded)·5xx·시간 초과는 사건이 아니다."""
  s = status_of(e)
  if provider == 'deepgram':
    return 'credit' if s == 402 else 'auth' if s == 401 else None
  if str(getattr(e, 'code', '') or '') in CREDIT_CODES or str(getattr(e, 'type', '') or '') in CREDIT_CODES:
    return 'credit'
  return 'auth' if s == 401 else None


def _spawn(coro):
  try:
    t = asyncio.get_running_loop().create_task(coro)
    _tasks.add(t)
    t.add_done_callback(_tasks.discard)
  except RuntimeError:
    coro.close()


async def _post(body: dict) -> bool:
  from services.ai_usage import _key, _node_base
  key = _key()
  if not key:
    return False
  try:
    async with httpx.AsyncClient(timeout=5.0) as client:
      r = await client.post(f'{_node_base()}/api/internal/ai-usage', headers={'x-internal-api-key': key}, json={'items': [], **body})
      return r.status_code == 200
  except Exception as e:
    logger.warning(f'[ai_outage] 신호 못 보냄: {e}')
    return False


def note_fail(provider: str, e: BaseException) -> Optional[str]:
  """실패 하나를 본다. 우리 쪽 문제면 종류를 돌려주고 백엔드에 알린다(기다리지 않음)."""
  kind = classify(provider, e)
  if not kind:
    return None
  if kind == 'auth':
    # 키를 바꾸는 순간의 401 하나로 관리자를 깨우지 않는다
    _auth_streak[provider] = _auth_streak.get(provider, 0) + 1
    if _auth_streak[provider] < 2:
      return kind
  _down.add(provider)
  now = time.monotonic()
  if now - _last_report.get((provider, kind), -1e9) < REPORT_GAP_SEC:
    return kind
  _last_report[(provider, kind)] = now
  fp = key_fp(provider)
  if fp:
    code = f"{status_of(e) or ''} {getattr(e, 'code', '') or getattr(e, 'type', '') or ''}".strip()
    _spawn(_post({'outage': {'provider': provider, 'kind': kind, 'code': code, 'key_fp': fp}}))
  return kind


async def _send_ok(provider: str, probe: bool):
  if not await _post({'ok': {'provider': provider, 'key_fp': key_fp(provider), 'probe': probe}}):
    _down.add(provider)      # 못 보냈으면 다음 성공 때 다시


def note_ok(provider: str, probe: bool = False):
  _auth_streak.pop(provider, None)
  if provider in _down:
    _down.discard(provider)
    for k in [k for k in _last_report if k[0] == provider]:
      _last_report.pop(k, None)
    _spawn(_send_ok(provider, probe))


async def probe_open(outages):
  """백엔드가 «열린 사건» 을 돌려주면(60초마다) 5분에 한 번 실제로 불러 본다 — 충전했는데 아무도 안 써서 계속 울리는 것을 막는다."""
  for o in outages or []:
    p = (o or {}).get('provider')
    if p not in ('openai', 'deepgram') or not o.get('key_fp') or o.get('key_fp') != key_fp(p):
      continue
    now = time.monotonic()
    if now - _last_probe.get(p, -1e9) < PROBE_GAP_SEC:
      continue
    _last_probe[p] = now
    _down.add(p)             # 다시 시작한 뒤에도 성공하면 풀림을 보내게
    try:
      if p == 'openai':
        from services.embedding_service import _get_client, EMBED_MODEL
        await _get_client().embeddings.create(model=EMBED_MODEL, input='ping')   # 감싼 호출이 스스로 보고한다
      else:
        from services.deepgram_service import probe_connect
        await probe_connect()
    except Exception as e:
      logger.info(f'[ai_outage] {p} 아직 안 됨: {type(e).__name__}')
