"""받아쓰기 비교(그림자) — 우리 내부 회의 소리를 제품(Deepgram)과 별개로 Soniox 에도 흘려 글만 모은다.

2026-12-28 · 방 93718b1a · Irene «권고대로» · Fable 설계 DESIGN-READY · D90 ⑦ · docs/QNOTE_STT_SHADOW.md
- 제품에는 영향 0: live.py 는 offer(동기·기다림 없음)만 부른다. 여기서 난 오류·지연은 밖으로 나가지 않는다.
- 나가는 문은 gate() 한 곳. 하나라도 어긋나거나 **확인하지 못하면** 닫는다. 고객 녹음은 나가면 안 된다.
- 결과는 별도 파일(data/stt_shadow.sqlite)에만 — 제품 API·화면·Cue 어디에도 싣지 않는다. 소리는 저장하지 않는다.
"""
import asyncio
import json
import logging
import os
import sqlite3
import time
from collections import deque
from datetime import date

import numpy as np
from websockets.asyncio.client import connect as ws_connect

from services import database
from services.voice_profile import fetch_candidates

logger = logging.getLogger('q-note.stt_shadow')

WS_URL = 'wss://stt-rt.soniox.com/transcribe-websocket'
MODEL = 'stt-rt-v6'
LAST_DAY = date(2027, 1, 31)     # D90 ⑦ — 이 날이 지나면 문이 저절로 닫힌다
DELETE_DAY = date(2027, 2, 14)   # 비교용 글은 이 날부터 파일째 지운다(켜는 창의 안내 문구와 같은 날)
MAX_NOTES = 8
MAX_TOTAL_SEC = 300 * 60
MAX_NOTE_SEC = 120 * 60
MONO_BPS = 32000
QUEUE_SEC = 10
CONNECT_TIMEOUT, SEND_TIMEOUT, CLOSE_TIMEOUT = 5.0, 2.0, 3.0
RECONNECT_DELAYS = (0.5, 2.0, 5.0)
FLUSH_SEC = 5.0
KEEPALIVE_SEC, IDLE_ROUNDS = 5, 12   # 소리가 1분 없으면 스스로 끝낸다


def today() -> date:
  return date.today()


def db_path() -> str:
  return os.path.join(os.path.dirname(database.DB_PATH), 'stt_shadow.sqlite')


def workspace_open(business_id) -> bool:
  """켜는 스위치를 보여 줄지 — 열쇠·목록·기한·전체 차단. 환경 값이 없으면(운영) 언제나 닫힘."""
  if not os.environ.get('SONIOX_API_KEY') or os.environ.get('QNOTE_STT_SHADOW') == 'off' or today() > LAST_DAY:
    return False
  ids = {x.strip() for x in (os.environ.get('QNOTE_STT_SHADOW_WORKSPACES') or '').split(',') if x.strip().isdigit()}
  return str(business_id) in ids


async def customer_reason(business_id, user_id, linked, purpose, participants) -> str | None:
  """고객·외부 사람이 있을 수 있는 회의면 까닭. 연결된 것(고객·프로젝트·일정)이 하나라도 있으면 막는다 —
  계정 없는 고객은 명단으로 알 수 없다. 참석자 칸에는 «외부» 표시가 저장되지 않으므로 이름을 멤버 명단과 견준다."""
  if any(linked) or purpose == 'consultation':
    return 'customer_meeting'
  people = await fetch_candidates(business_id, user_id)
  if not people:   # 못 물어봤거나(None) 녹음자가 멤버가 아니다([])
    return 'members_unknown'
  members = {(p.get('display_name') or '').strip() for p in people} - {''}
  if any((p.get('name') or '').strip() not in members for p in participants or []):
    return 'not_our_member'
  return None


async def gate(session_id: int) -> tuple[str | None, float]:
  """(막힌 까닭 | None, 이 노트에서 더 보내도 되는 초)."""
  async with database.connect() as db:
    cur = await db.execute(
      'SELECT business_id, user_id, project_id, client_id, event_id, purpose, participants, stt_shadow FROM sessions WHERE id = ?', (session_id,))
    row = await cur.fetchone()
  if not row or not row[7]:
    return 'off', 0
  if not workspace_open(row[0]):
    return 'workspace_closed', 0
  why = await customer_reason(row[0], row[1], row[2:5], row[5], json.loads(row[6]) if row[6] else [])
  if why:
    return why, 0
  notes, total, mine = await asyncio.to_thread(_used, session_id)
  left = min(MAX_TOTAL_SEC - total, MAX_NOTE_SEC - mine)
  if left <= 0 or (not mine and notes >= MAX_NOTES):
    return 'limit', 0
  return None, left


# ── 저장 (별도 파일 · 스레드에서) ──
def _open():
  c = sqlite3.connect(db_path(), timeout=5)
  os.chmod(db_path(), 0o600)
  c.executescript('''
    CREATE TABLE IF NOT EXISTS shadow_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, session_id INTEGER NOT NULL, business_id INTEGER, user_id INTEGER, channels INTEGER,
      langs TEXT, started_at TEXT DEFAULT (datetime('now')), ended_at TEXT, audio_sec REAL DEFAULT 0,
      dropped_bytes INTEGER DEFAULT 0, reconnects INTEGER DEFAULT 0, error TEXT);
    CREATE TABLE IF NOT EXISTS shadow_tokens (
      run_id INTEGER NOT NULL, ch INTEGER, text TEXT, start_ms INTEGER, end_ms INTEGER, speaker TEXT, lang TEXT, delay_ms INTEGER);
    CREATE INDEX IF NOT EXISTS ix_shadow_tokens ON shadow_tokens(run_id);''')
  return c


def _used(session_id):
  c = _open()
  try:
    notes, total = c.execute('SELECT COUNT(DISTINCT session_id), COALESCE(SUM(audio_sec), 0) FROM shadow_runs').fetchone()
    mine = c.execute('SELECT COALESCE(SUM(audio_sec), 0) FROM shadow_runs WHERE session_id = ?', (session_id,)).fetchone()[0]
    return notes, total, mine
  finally:
    c.close()


def _new_run(*v):
  c = _open()
  try:
    rid = c.execute('INSERT INTO shadow_runs (session_id, business_id, user_id, channels, langs) VALUES (?,?,?,?,?)', v).lastrowid
    c.commit()
    return rid
  finally:
    c.close()


def _save(run_id, rows, audio_sec, dropped, reconnects, error, ended):
  if not os.path.exists(db_path()):
    return   # 그 사이 파일째 지웠다 — 되살리지 않는다
  c = _open()
  try:
    cur = c.execute("UPDATE shadow_runs SET audio_sec = ?, dropped_bytes = ?, reconnects = ?, error = ?, "
                    "ended_at = CASE WHEN ? THEN datetime('now') END WHERE id = ?", (audio_sec, dropped, reconnects, error, ended, run_id))
    if cur.rowcount:   # 노트를 지워 run 이 없어졌으면 글도 넣지 않는다
      c.executemany('INSERT INTO shadow_tokens VALUES (?,?,?,?,?,?,?,?)', [(run_id, *r) for r in rows])
    c.commit()
  finally:
    c.close()


def _delete(col, value):
  c = _open()
  try:
    c.execute(f'DELETE FROM shadow_tokens WHERE run_id IN (SELECT id FROM shadow_runs WHERE {col} = ?)', (value,))
    c.execute(f'DELETE FROM shadow_runs WHERE {col} = ?', (value,))
    c.commit()
  finally:
    c.close()


async def forget(*, session_id=None, user_id=None, business_id=None):
  """노트·사람·워크스페이스를 지울 때 비교용 글도 지운다. 실패해도 본 삭제를 막지 않는다."""
  for col, v in (('session_id', session_id), ('user_id', user_id), ('business_id', business_id)):
    if v is not None and os.path.exists(db_path()):
      try:
        for t in list(_live):
          if getattr(t, col) == int(v):
            t.stop('deleted')
        await asyncio.to_thread(_delete, col, int(v))
      except Exception as e:
        logger.error(f'[stt-shadow] forget {col}={v} failed: {e}')


def purge_if_due() -> bool:
  if today() < DELETE_DAY:
    return False
  gone = False
  for suffix in ('', '-journal', '-wal', '-shm'):
    if os.path.exists(db_path() + suffix):
      os.remove(db_path() + suffix)
      gone = True
  return gone


# ── 흘리기 ──
class _Lane:
  """채널 하나 = Soniox 연결 하나. 큐는 시간 상한이 있고 차면 새 조각을 버린다(버린 양을 센다)."""

  def __init__(self, tap, ch):
    self.tap, self.ch = tap, ch
    self.q, self.qbytes, self.wake = deque(), 0, asyncio.Event()
    self.max_bytes = QUEUE_SEC * tap.bps
    self.consumed = 0      # 이 연결로 넘긴 소리(모노 바이트) — 소리 시간축
    self.base = 0.0        # 이 연결의 0초가 녹음의 몇 초인가
    self.ended = False
    self.dead = False

  def offer(self, chunk):
    if self.dead:
      return
    if self.qbytes + len(chunk) > self.max_bytes:
      self.tap.dropped += len(chunk)
      return
    self.q.append(chunk)
    self.qbytes += len(chunk)
    self.wake.set()

  async def run(self):
    fails = 0
    while not self.dead:
      try:
        await self._once()
        return
      except asyncio.CancelledError:
        raise
      except Exception as e:
        self.tap.error = f'ch{self.ch} {type(e).__name__}: {str(e)[:160]}'
        logger.warning(f'[stt-shadow] session={self.tap.session_id} {self.tap.error}')
        if fails >= len(RECONNECT_DELAYS) or self.tap.closing:
          self.dead = True
          self.q.clear()
          return
        await asyncio.sleep(RECONNECT_DELAYS[fails])
        fails += 1
        self.tap.reconnects += 1

  async def _once(self):
    idle = 0
    self.base, self.consumed, self.ended = self.base + self.consumed / MONO_BPS, 0, False
    ws = await asyncio.wait_for(ws_connect(
      os.environ.get('SONIOX_WS_URL') or WS_URL, close_timeout=1, open_timeout=CONNECT_TIMEOUT, compression=None,
      additional_headers={'Authorization': 'Bearer ' + os.environ['SONIOX_API_KEY']}), CONNECT_TIMEOUT)
    reader = None
    try:
      await asyncio.wait_for(ws.send(json.dumps({
        'model': MODEL, 'audio_format': 'pcm_s16le', 'sample_rate': 16000, 'num_channels': 1,
        **({'language_hints': self.tap.langs} if self.tap.langs else {}),
        'enable_language_identification': len(self.tap.langs) != 1,
        'enable_speaker_diarization': True, 'enable_endpoint_detection': True,
        'client_reference_id': f'planq-shadow-{self.tap.run_id}-{self.ch}'})), SEND_TIMEOUT)
      reader = asyncio.create_task(self._read(ws))
      reader.add_done_callback(lambda t: t.cancelled() or t.exception())
      while True:
        if reader.done():
          reader.result()                 # 오류면 던진다
          raise ConnectionError('closed by peer')
        if not self.q:
          if self.tap.closing:
            break
          self.wake.clear()
          try:
            await asyncio.wait_for(self.wake.wait(), KEEPALIVE_SEC)
          except asyncio.TimeoutError:
            idle += 1
            if idle >= IDLE_ROUNDS:   # 1분째 소리가 없다 — 녹음 쪽이 close 를 못 부르고 사라졌다
              self.tap.closing = True
              continue
            await asyncio.wait_for(ws.send('{"type":"keepalive"}'), SEND_TIMEOUT)
          continue
        idle = 0
        chunk = self.q.popleft()
        self.qbytes -= len(chunk)
        if self.tap.channels == 2:
          a = np.frombuffer(chunk[:len(chunk) // 4 * 4], dtype='<i2')
          chunk = a[self.ch::2].tobytes()
        if chunk:
          self.consumed += len(chunk)
          await asyncio.wait_for(ws.send(chunk), SEND_TIMEOUT)
      await asyncio.wait_for(ws.send(''), SEND_TIMEOUT)
      await asyncio.wait_for(reader, CLOSE_TIMEOUT)
      if not self.ended:
        raise ConnectionError('closed before finished')
    finally:
      if reader is not None:
        reader.cancel()
      if self.ended:
        try:
          await asyncio.wait_for(ws.close(), 1)
        except Exception:
          pass
      ws.transport.abort()

  async def _read(self, ws):
    async for m in ws:
      j = json.loads(m)
      if j.get('error_code'):
        raise ConnectionError(f"{j['error_code']} {j.get('error_message')}")
      now_ms = self.tap.offered / self.tap.bps * 1000   # 지금까지 녹음된 소리 — 보내기가 밀린 시간도 지연에 들어간다
      for x in j.get('tokens') or []:
        if x.get('is_final') and x.get('text') not in ('<end>', '<fin>', None) and x.get('end_ms') is not None:
          off = int(self.base * 1000)
          self.tap.rows.append((self.ch, x['text'], off + int(x.get('start_ms') or 0), off + int(x['end_ms']),
                                x.get('speaker'), x.get('language'), int(now_ms - off - x['end_ms'])))
      if j.get('finished'):
        self.ended = True
        return


_live: set = set()


class ShadowTap:
  def __init__(self, session_id, business_id, user_id, langs, multichannel):
    self.session_id, self.business_id, self.user_id = session_id, business_id, user_id
    self.langs = [x for x in langs or [] if x and x != 'multi']
    self.channels = 2 if multichannel else 1
    self.bps = MONO_BPS * self.channels
    self.run_id = None
    self.rows, self.error = [], None
    self.offered = self.dropped = self.reconnects = 0
    self.limit_bytes = None
    self.closing = self.stopped = False
    self.lanes = [_Lane(self, c) for c in range(self.channels)]
    self._tasks = set()
    self.task = self._spawn(self._run())
    _live.add(self)
    self.task.add_done_callback(lambda _t: _live.discard(self))

  def _spawn(self, coro):
    t = asyncio.create_task(coro)
    self._tasks.add(t)
    t.add_done_callback(self._tasks.discard)
    return t

  def offer(self, chunk) -> None:
    """녹음 루프가 부른다 — 기다리지 않고, 던지지 않는다."""
    try:
      if self.stopped or self.closing:
        return
      self.offered += len(chunk)
      if self.limit_bytes is not None and self.offered > self.limit_bytes:
        self.stop('limit')
        return
      for lane in self.lanes:
        lane.offer(chunk)
    except Exception as e:
      self.stopped = True
      logger.error(f'[stt-shadow] offer failed: {e}')

  def stop(self, why) -> None:
    """바로 끊는다 — 쌓인 소리는 보내지 않고 버린다. 같은 녹음 구간에서는 다시 켜지 않는다."""
    if self.stopped:
      return
    self.stopped = True
    logger.info(f'[stt-shadow] session={self.session_id} stopped: {why}')
    self.error = self.error or f'stopped: {why}'
    for lane in self.lanes:
      lane.dead = True
      lane.q.clear()
      lane.qbytes = 0
    self.task.cancel()

  def recheck(self) -> None:
    """녹음 중 설정이 바뀌었다 — 껐거나 고객이 붙었으면 끊는다."""
    if not self.stopped and not self.closing:
      self._spawn(self._recheck())

  async def _recheck(self):
    try:
      why, _ = await gate(self.session_id)
    except Exception as e:
      why = f'gate failed: {e}'
    if why and why != 'limit':
      self.stop(why)

  async def _run(self):
    lanes = saver = None
    try:
      why, left = await gate(self.session_id)
      if why:
        self.stopped = True
        if why != 'off':
          logger.info(f'[stt-shadow] session={self.session_id} not started: {why}')
        return
      self.limit_bytes = int(left * self.bps)
      self.run_id = await asyncio.to_thread(
        _new_run, self.session_id, self.business_id, self.user_id, self.channels, ','.join(self.langs))
      logger.info(f'[stt-shadow] session={self.session_id} run={self.run_id} start channels={self.channels} langs={self.langs}')
      saver = asyncio.create_task(self._save_loop())
      lanes = [asyncio.create_task(lane.run()) for lane in self.lanes]
      await asyncio.gather(*lanes)
    except asyncio.CancelledError:
      pass
    except Exception as e:
      self.error = f'{type(e).__name__}: {str(e)[:160]}'
      logger.error(f'[stt-shadow] session={self.session_id} failed: {self.error}')
    finally:
      self.stopped = True
      for t in [*(lanes or []), *([saver] if saver else [])]:
        t.cancel()
      await asyncio.gather(*[t for t in [*(lanes or []), saver] if t], return_exceptions=True)
      for lane in self.lanes:
        lane.q.clear()
      try:
        await self._save(True)
      except Exception as e:
        logger.error(f'[stt-shadow] final save failed: {e}')

  async def _save(self, ended=False):
    if self.run_id is None:
      return
    rows, self.rows = self.rows, []
    await asyncio.to_thread(_save, self.run_id, rows, round(self.offered / self.bps, 2), self.dropped, self.reconnects, self.error, ended)

  async def _save_loop(self):
    while True:
      await asyncio.sleep(FLUSH_SEC)
      try:
        await self._save()
      except Exception as e:
        logger.warning(f'[stt-shadow] save failed: {e}')

  async def close(self) -> None:
    """녹음이 끝났다 — 남은 소리를 마저 보내고 마지막 글을 받는다. 길어도 CLOSE_TIMEOUT."""
    self.closing = True
    for lane in self.lanes:
      lane.wake.set()
    try:
      await asyncio.wait_for(asyncio.shield(self.task), CLOSE_TIMEOUT)
    except asyncio.TimeoutError:
      self.error = self.error or 'close timeout'
      self.task.cancel()
    except (Exception, asyncio.CancelledError):
      self.task.cancel()


def open_tap(session_id, business_id, user_id, langs, multichannel) -> ShadowTap | None:
  """live.py 가 부른다. 닫힌 워크스페이스(운영 포함)면 아무것도 만들지 않는다. 나머지 문은 뒤에서 gate()."""
  try:
    if not workspace_open(business_id):
      return None
    return ShadowTap(session_id, business_id, user_id, langs, multichannel)
  except Exception as e:
    logger.error(f'[stt-shadow] open failed: {e}')
    return None
