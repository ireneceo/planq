"""Deepgram 연결이 끊기면 다시 잇는 고리 (2026-12-08).

Irene: «노트 입력하다가 다른 언어가 나오면 멈추고 원래 언어도 다시 캐치를 못하고 다 멈춰버려. 2중언어 소통일 때 문제야»

옛 구조: 브라우저 ↔ q-note 연결은 살아 있는데 q-note ↔ Deepgram 연결이 닫히면 아무도 몰랐다.
오디오는 계속 받아 버려지고(send_audio 가 삼킴) 화면은 «듣는 중» 그대로 → 그 뒤로 전부 멈춤.

이 고리가 하는 일:
  1) 끊김을 알면 화면에 «다시 잇는 중» 을 알리고, 쌓인 조각을 먼저 저장하게 한다(before_reconnect).
  2) 0.5초·2초·5초 간격으로 최대 3번 새 연결을 맺는다. 그동안 온 오디오는 모아 뒀다가(최대 ~10초) 새 연결에 먼저 보낸다.
  3) 새 연결은 시간을 0 부터 다시 센다 → 지금까지 넘긴 오디오 초를 time_offset 으로 넘겨 발화 시각이 뒤로 감기지 않게 한다.
  4) 끝내 못 이으면 failed=True + 화면에 stt_disconnected — 부르는 쪽이 녹음을 멈춘다(paused, [녹음 이어하기]).
과금(바이트 집계)은 이 고리 밖(live.py bytes_received)이라 바뀌지 않는다.
"""
import asyncio
import logging
from typing import Awaitable, Callable, List, Optional

logger = logging.getLogger('q-note.deepgram')

RECONNECT_DELAYS = (0.5, 2.0, 5.0)
BUFFER_SECONDS = 10.0


class DgLink:
  def __init__(
    self,
    factory: Callable[[float, Callable], Awaitable],
    bytes_per_sec: int,
    notify: Callable[[str], Awaitable[None]],
    before_reconnect: Optional[Callable[[], Awaitable[None]]] = None,
    delays=RECONNECT_DELAYS,
    buffer_seconds: float = BUFFER_SECONDS,
  ):
    # factory(time_offset_sec, on_closed) → 연결된 세션(send_audio→bool, close()). 실패하면 던진다.
    self._factory = factory
    self._bps = bytes_per_sec
    self._notify = notify
    self._before = before_reconnect
    self._delays = delays
    self._max_buf = int(bytes_per_sec * buffer_seconds)
    self.session = None
    self.failed = False
    self.reconnects = 0
    self._consumed = 0          # 시간축에 올라간 오디오 바이트(보냄 + 버퍼에서 버림)
    self._buf: List[bytes] = []
    self._buf_bytes = 0
    self._task: Optional[asyncio.Task] = None
    self._closing = False

  @property
  def reconnecting(self) -> bool:
    return self._task is not None and not self._task.done()

  async def start(self):
    self.session = await self._factory(0.0, self._make_on_closed())

  def _make_on_closed(self):
    async def _on_closed(code, reason):
      self._schedule_reconnect(code, reason)
    return _on_closed

  def _schedule_reconnect(self, code=None, reason=''):
    if self._closing or self.failed or self.reconnecting:
      return
    logger.warning(f'DgLink: Deepgram lost (code={code} reason={reason}) — reconnecting')
    self._task = asyncio.create_task(self._reconnect())

  def _push_buf(self, chunk: bytes):
    self._buf.append(chunk)
    self._buf_bytes += len(chunk)
    while self._buf_bytes > self._max_buf and self._buf:
      old = self._buf.pop(0)
      self._buf_bytes -= len(old)
      self._consumed += len(old)   # 버린 것도 시간은 흘렀다 — 오프셋이 맞게

  async def send(self, chunk: bytes):
    if self.failed or self._closing:
      return
    if self.reconnecting or self.session is None:
      self._push_buf(chunk)
      return
    ok = await self.session.send_audio(chunk)
    if ok:
      self._consumed += len(chunk)
    else:
      self._push_buf(chunk)
      self._schedule_reconnect()

  async def _reconnect(self):
    try:
      await self._notify('stt_reconnecting')
    except Exception:
      pass
    if self._before:
      try:
        await self._before()
      except Exception as e:
        logger.warning(f'DgLink: before_reconnect failed: {e}')
    old = self.session
    self.session = None
    if old is not None:
      try:
        await old.close()
      except Exception:
        pass
    for i, delay in enumerate(self._delays):
      if self._closing:
        return
      await asyncio.sleep(delay)
      try:
        offset = self._consumed / self._bps if self._bps else 0.0
        new = await self._factory(offset, self._make_on_closed())
      except Exception as e:
        logger.warning(f'DgLink: reconnect attempt {i + 1} failed: {e}')
        continue
      # 모아 둔 오디오부터 — 새 연결의 0초 = offset
      pending, self._buf, self._buf_bytes = self._buf, [], 0
      for c in pending:
        if await new.send_audio(c):
          self._consumed += len(c)
      self.session = new
      self.reconnects += 1
      logger.info(f'DgLink: reconnected (attempt {i + 1}, offset={offset:.1f}s, replayed={len(pending)} chunks)')
      try:
        await self._notify('stt_resumed')
      except Exception:
        pass
      return
    self.failed = True
    logger.error('DgLink: reconnect failed — giving up')
    try:
      await self._notify('stt_disconnected')
    except Exception:
      pass

  async def close(self):
    self._closing = True
    if self._task and not self._task.done():
      self._task.cancel()
      try:
        await self._task
      except (asyncio.CancelledError, Exception):
        pass
    if self.session is not None:
      try:
        await self.session.close()
      except Exception:
        pass


class MultiLink:
  """다국어 회의(2026-12-08 · docs/QNOTE_MULTILANG_MEETING.md §3-1) — 언어별 DgLink 를 하나처럼 쓴다.

  같은 오디오를 모든 언어 스트림에 보낸다. 스트림 하나가 끝내 못 이으면(failed) 전체를 failed 로 본다 —
  남은 언어로 조용히 계속하면 그 언어의 말이 사라지는 것이 바로 고치려는 증상이다(Fable §3-1).
  잠깐 재연결 중인 스트림은 병합기가 기다리지 않는다(reconnecting_of).
  """

  def __init__(self, links: dict):
    self.links = links   # lang → DgLink

  @property
  def failed(self) -> bool:
    return any(l.failed for l in self.links.values())

  def reconnecting_of(self, lang: str) -> bool:
    l = self.links.get(lang)
    return bool(l and l.reconnecting)

  async def start(self):
    started = []
    try:
      for l in self.links.values():
        await l.start()
        started.append(l)
    except Exception:
      for l in started:
        try:
          await l.close()
        except Exception:
          pass
      raise

  async def send(self, chunk: bytes):
    for l in self.links.values():
      await l.send(chunk)

  async def close(self):
    for l in self.links.values():
      try:
        await l.close()
      except Exception:
        pass
