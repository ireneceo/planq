# Q note AI 사용량 → 백엔드 실비 장부(ai_usage_daily) + 일일 브레이크 상태.  2026-12-05
#
# Irene «결제가 막 되고 있어. 고객도 없는데» · 설계 Fable DESIGN-READY (docs/AI_COST_AUDIT_2026-12-05.md §8 C)
#
# Q note 는 백엔드 게이트웨이(dev-backend/services/llm.js)를 안 지나 OpenAI 를 직접 부른다 → 여태 장부에 하나도 안 남았다
# (운영 회의 날 하루 800~1,350 호출). 이 파일이 OpenAI 클라이언트를 **한 번** 감싼다(wrap_client) —
# 호출부 15곳(llm_service 13 · embedding_service 2)은 그대로 두고, 클라이언트를 만드는 두 곳만 감싼다.
#
#  - 응답의 usage 를 메모리에 모아 60초마다 백엔드 /api/internal/ai-usage 로 보낸다(x-internal-api-key, 새 공개 표면 아님).
#  - 금액은 백엔드가 같은 단가표로 센다. 여기에는 단가표를 두지 않는다(Fable 23).
#  - 응답 hard_blocked=true 면 그 뒤 호출을 부르지 않고 AIBudgetBlocked 를 던진다 → 호출부의 기존 except 로 대체 결과.
#    받아쓰기(Deepgram)는 이 길이 아니므로 그대로 돈다. 1차 한도에서는 안 멈춘다(고객이 분으로 내는 본체 — Fable 21).
#  - 누구 몫인지(워크스페이스·사용자)는 set_owner 로 적어 둔다 — 요청·녹음 연결마다 문맥(contextvars)이 따로이고 create_task 가 물려받는다.
#    워크스페이스는 **노트 행의 business_id** 만 쓴다(요청이 보낸 번호·추정 금지). 못 찾으면 0 = 모름.
#  - 백엔드에 못 닿으면 열어 둔다(막지 않는다) — 모은 것은 다음에 다시 보낸다(Fable 22).
import asyncio
import contextvars
import inspect
import logging
import os
import re
import time
from typing import Optional

import httpx

from services import ai_outage

logger = logging.getLogger('q-note.ai_usage')

FLUSH_SEC = 60
_MAX_KEYS = 2000          # 백엔드가 오래 죽어 있을 때 메모리 상한

_SEND_MAX = 500           # 백엔드가 한 번에 받는 줄 수(routes/internal_ai_usage.js) — 넘으면 나눠 보낸다

# 지금 하는 일이 누구 몫인가 — (business_id, user_id), 0 = 모름
_owner: contextvars.ContextVar = contextvars.ContextVar('planq_ai_owner', default=(0, 0))

# 시험 이름(개발에서만 장부에 남는다 — 운영은 백엔드가 버린다)
_test: contextvars.ContextVar = contextvars.ContextVar('planq_ai_test', default='')

# (purpose, model, business_id, user_id, test) → [calls, tokens_in, tokens_cached, tokens_out, blocked_calls, tokens_cache_write]
_pending: dict = {}
_hard_blocked = False
_last_flush = 0.0
_flush_task: Optional[asyncio.Task] = None
_lock = asyncio.Lock()


class AIBudgetBlocked(RuntimeError):
  """일일 2차 한도로 AI 호출을 안 함 — 호출부는 기존 실패 경로(대체 결과)로 간다."""


def _node_base() -> str:
  return (
    os.environ.get('PLANQ_NODE_BASE_URL')
    or os.environ.get('PLANQ_BACKEND_URL')
    or 'http://localhost:3003'
  )


def _key() -> Optional[str]:
  return os.environ.get('INTERNAL_API_KEY')


def is_hard_blocked() -> bool:
  return _hard_blocked


def _pos_int(v) -> int:
  try:
    n = int(v)
  except (TypeError, ValueError):
    return 0
  return n if n > 0 else 0


def set_owner(business_id=None, user_id=None) -> None:
  """이 요청(또는 연결·뒷일)의 AI 사용량이 누구 몫인지 적는다. 모르면 0 — 추정하지 않는다."""
  _owner.set((_pos_int(business_id), _pos_int(user_id)))


def set_test(name=None) -> None:
  """진짜 AI 를 부르는 시험의 이름 — 머리글 X-PlanQ-Ai-Test. 모양이 틀리면 비운다."""
  s = str(name or '').lower()
  _test.set(s if re.fullmatch(r'[a-z0-9_-]{1,30}', s) else '')


def _add(purpose: str, model: str, calls=0, tin=0, tcached=0, tout=0, blocked=0, twrite=0, owner=None, test=None):
  biz, uid = owner if owner is not None else _owner.get()
  k = (purpose or 'qnote', model or 'unknown', biz, uid, _test.get() if test is None else test)
  if k not in _pending and len(_pending) >= _MAX_KEYS:
    k = ('qnote_overflow', model or 'unknown', 0, 0, '')
  row = _pending.setdefault(k, [0, 0, 0, 0, 0, 0])
  row[0] += calls; row[1] += tin; row[2] += tcached; row[3] += tout; row[4] += blocked; row[5] += twrite


def _usage_numbers(resp):
  u = getattr(resp, 'usage', None)
  if u is None:
    return 0, 0, 0, 0
  tin = int(getattr(u, 'prompt_tokens', 0) or 0)
  tout = int(getattr(u, 'completion_tokens', 0) or 0)
  details = getattr(u, 'prompt_tokens_details', None)
  tcached = int(getattr(details, 'cached_tokens', 0) or 0) if details is not None else 0
  # 캐시에 새로 쓴 몫(gpt-6 계열 1.25배) — SDK 1.54 에 없는 칸이지만 응답 그대로 달려 온다. 옛 모델은 칸이 없어 0.
  twrite = int(getattr(details, 'cache_write_tokens', 0) or 0) if details is not None else 0
  return tin, tcached, tout, twrite


def _caller_purpose() -> str:
  # 감싼 함수 → 그 함수를 부른 Q note 함수 이름(예: _translate_single·generate_summary)을 용도로 쓴다.
  f = inspect.currentframe()
  try:
    caller = f.f_back.f_back if f and f.f_back else None
    name = caller.f_code.co_name if caller else 'qnote'
  finally:
    del f
  return ('qn_' + name.lstrip('_'))[:48]


async def flush():
  """모은 사용량을 보낸다. items 가 비어도 브레이크 상태를 물어본다."""
  global _hard_blocked, _last_flush
  key = _key()
  _last_flush = time.time()
  if not key:
    return
  async with _lock:
    snap = dict(_pending)
    _pending.clear()
  rows = list(snap.items())
  sent = 0
  try:
    async with httpx.AsyncClient(timeout=5.0) as client:
      while True:   # 비어 있어도 한 번은 보낸다(브레이크 상태 묻기)
        part = rows[sent:sent + _SEND_MAX]
        items = [
          {'purpose': p, 'model': m, 'business_id': b, 'user_id': u, 'test': t or None,
           'calls': v[0], 'tokens_in': v[1], 'tokens_cached': v[2], 'tokens_cache_write': v[5], 'tokens_out': v[3], 'blocked_calls': v[4]}
          for (p, m, b, u, t), v in part
        ]
        r = await client.post(f'{_node_base()}/api/internal/ai-usage', headers={'x-internal-api-key': key}, json={'items': items})
        if r.status_code != 200:
          raise RuntimeError(f'status {r.status_code}')
        sent += len(part)
        if sent >= len(rows):
          break
      d = (r.json() or {}).get('data') or {}
      was = _hard_blocked
      _hard_blocked = bool(d.get('hard_blocked'))
      if _hard_blocked and not was:
        logger.warning('[ai_usage] 일일 2차 한도 — Q note AI 다듬기·번역을 멈춘다(받아쓰기는 계속)')
      ai_outage._spawn(ai_outage.probe_open(d.get('outages')))
  except Exception as e:
    # 못 보낸 줄만 되돌려 놓는다(다음에 다시). 브레이크 상태는 그대로(열어 둔 쪽).
    async with _lock:
      for (p, m, b, u, t), v in rows[sent:]:
        _add(p, m, *v, owner=(b, u), test=t)
    logger.warning(f'[ai_usage] 장부 보내기 실패 — 다음에 다시: {e}')


async def _loop():
  while True:
    await asyncio.sleep(FLUSH_SEC)
    try:
      await flush()
    except Exception as e:  # 루프는 죽지 않는다
      logger.warning(f'[ai_usage] flush loop: {e}')


def _ensure_loop():
  global _flush_task
  if _flush_task is None or _flush_task.done():
    try:
      # 빈 문맥에서 띄운다 — 첫 AI 호출한 사람의 몫을 물려받으면 루프 안의 확인 호출이 그 고객 앞으로 적힌다
      _flush_task = contextvars.Context().run(asyncio.get_running_loop().create_task, _loop())
    except RuntimeError:
      pass  # 이벤트 루프 밖(스크립트) — 다음 호출 때 다시 시도


def _adapt_model_params(model: str, kwargs: dict) -> None:
  """모델 계열마다 받는 파라미터가 다르다 — Node 게이트웨이(dev-backend/services/llm.js modelCaps)와 같은 규칙.

  gpt-6 계열(2026-12-21 실측 gpt-6-luna — gpt-4o·4.1 계열 종료 2027-01-14 의 공식 대체):
    max_tokens ❌ → max_completion_tokens · 기본이 추론(medium)이라 짧은 상한(질문 판정 20토큰)이면 본문 0자 →
    reasoning_effort 'none'(추론 0 · temperature 0 허용). SDK 1.54 는 reasoning_effort 인자가 없어 extra_body 로 싣는다.
  """
  if not model.startswith('gpt-6'):
    return
  if 'max_tokens' in kwargs and 'max_completion_tokens' not in kwargs:
    kwargs['max_completion_tokens'] = kwargs.pop('max_tokens')
  extra = dict(kwargs.get('extra_body') or {})
  extra.setdefault('reasoning_effort', 'none')
  kwargs['extra_body'] = extra


def wrap_client(client):
  """AsyncOpenAI 클라이언트의 chat.completions.create · embeddings.create 를 한 번 감싼다(멱등)."""
  if getattr(client, '_planq_usage_wrapped', False):
    return client

  def _wrap(orig, kind):
    async def wrapped(*args, **kwargs):
      _ensure_loop()
      model = str(kwargs.get('model') or 'unknown')
      purpose = _caller_purpose() if kind == 'chat' else 'qn_embed'
      if _hard_blocked:
        _add(purpose, model, blocked=1)
        raise AIBudgetBlocked('ai_daily_hard_limit')
      if kind == 'chat':
        _adapt_model_params(model, kwargs)
      try:
        resp = await orig(*args, **kwargs)
      except Exception as e:
        ai_outage.note_fail('openai', e)   # 잔액 소진·키 오류면 관리자에게 바로(services/ai_outage)
        raise
      ai_outage.note_ok('openai')
      if kwargs.get('stream'):
        _add(purpose, model, calls=1)   # 흘려 받기는 usage 가 조각 끝에 온다 — 지금 Q note 에는 없다. 횟수만.
      else:
        tin, tcached, tout, twrite = _usage_numbers(resp)
        _add(purpose, model, calls=1, tin=tin, tcached=tcached, tout=tout, twrite=twrite)
      return resp
    return wrapped

  client.chat.completions.create = _wrap(client.chat.completions.create, 'chat')
  client.embeddings.create = _wrap(client.embeddings.create, 'embed')
  client._planq_usage_wrapped = True
  return client
