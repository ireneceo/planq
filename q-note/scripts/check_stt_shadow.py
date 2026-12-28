"""받아쓰기 비교(services/stt_shadow) — 고객 소리가 안 나가는가 · 원래 녹음에 영향이 없는가.

실제 녹음 길(/ws/live)을 지난다. DB 는 사본 · Deepgram·AI·Soniox 는 가짜(비용 0). 시험 이름은 docs/QNOTE_STT_SHADOW.md 의 a~k.
  venv/bin/python scripts/check_stt_shadow.py           # 전부 (약 1분)
  venv/bin/python scripts/check_stt_shadow.py --part gate|isolate|memory|life|leak
"""
import argparse, asyncio, json, os, sqlite3, sys, tempfile, time
from datetime import date

ap = argparse.ArgumentParser(); ap.add_argument('--part', default='all'); A = ap.parse_args()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, ROOT)
from dotenv import load_dotenv  # noqa: E402
load_dotenv(os.path.join(ROOT, '.env'))
import services.database as D  # noqa: E402
TMP = os.path.join(tempfile.mkdtemp(prefix='sttshadow-'), 'qnote.db')
_s, _d = sqlite3.connect(os.path.join(ROOT, 'data/qnote.db')), sqlite3.connect(TMP, timeout=20); _s.backup(_d); _s.close(); _d.close()
D.DB_PATH = TMP
import httpx, uvicorn  # noqa: E402
from websockets.asyncio.client import connect  # noqa: E402
from websockets.asyncio.server import serve  # noqa: E402
import main  # noqa: E402
import routers.live as RL, routers.sessions as RS  # noqa: E402
from services import stt_shadow as X  # noqa: E402
from middleware.auth import get_current_user  # noqa: E402
RL.DB_PATH = RS.DB_PATH = TMP
USER, WS, PORT, SPORT = 900001, 6, int(os.environ.get('P', 18951)), int(os.environ.get('P', 18951)) + 1
fails = 0


def check(name, ok, detail=''):
  global fails
  print(f'{"✅" if ok else "❌"} {name}' + (f' — {str(detail)[:200]}' if detail != '' else ''), flush=True)
  fails += (not ok)


# ── 가짜들 ──
usage = []
client_hit = {'people': [{'user_id': USER, 'kind': 'user', 'display_name': '김오너'}, {'user_id': 2, 'kind': 'user', 'display_name': '이디자'}]}


async def _true(*a, **k): return True
async def _quota(*a, **k): return {'ok': True, 'remaining_seconds': None}
async def _usage(stream_id, seq, sid, biz, uid, secs, *a): usage.append(secs); return True
async def _people(*a, **k): return client_hit['people']
async def _auth(ws): return {'user_id': USER}
async def _no_question(*a, **k): return False
async def _enrich(*a, **k): return {'translation': None, 'is_question': False, 'detected_language': 'ko'}


class FakeDg:
  """1초 소리마다 확정 문장 하나 — 결과가 소리 양으로만 정해져 켬/끔을 글자까지 견줄 수 있다."""
  def __init__(self, language='multi', on_transcript=None, keywords=None, multichannel=False, on_closed=None, emit_words=False):
    self.cb, self.n, self.sent, self.bps = on_transcript, 0, 0, 64000 if multichannel else 32000
  async def connect(self): pass
  async def close(self): pass
  async def send_audio(self, b):
    self.sent += len(b)
    while self.sent >= (self.n + 1) * self.bps:
      self.n += 1
      await self.cb({'type': 'transcript', 'transcript': f'문장 {self.n}번입니다.', 'is_final': True, 'speech_final': True, 'language': 'ko',
                     'start': self.n - 1.0, 'end': float(self.n), 'confidence': .9, 'deepgram_speaker_id': 0, 'channel_index': 0})
      await self.cb({'type': 'utterance_end'})
    return True


RL.check_membership = RS.check_membership = _true
RL.check_quota, RL.record_usage, RL.ws_authenticate, RL.DeepgramSession = _quota, _usage, _auth, FakeDg
RL.translate_and_detect_question = _enrich
RL.detect_question_fast = _no_question
X.fetch_candidates = _people
main.app.dependency_overrides[get_current_user] = lambda: {'user_id': USER}
os.environ.update(SONIOX_API_KEY='fake', SONIOX_WS_URL=f'ws://127.0.0.1:{SPORT}', QNOTE_STT_SHADOW_WORKSPACES=str(WS), QNOTE_MULTILANG_WORKSPACES='')
MARK = 'ZQSHADOW'
sox = {'mode': 'ok', 'conns': 0, 'open': 0, 'bytes': 0, 'cfg': [], 'gen': 0}


async def fake_soniox(ws):
  mode, gen = sox['mode'], sox['gen']   # 앞 단계의 «안 읽는·늦는» 서버는 끝까지 남는다 — 뒤 단계의 연결·바이트로 세지 않는다
  sox['conns'] += 1; sox['open'] += 1
  try:
    sox['cfg'].append(json.loads(await ws.recv()))
    if mode == 'error':
      await ws.send(json.dumps({'error_code': 402, 'error_message': 'balance'})); await ws.close(); return
    if mode == 'deaf':
      ws.transport.pause_reading(); await sox['bye'].wait(); return
    got = 0
    async for m in ws:
      if isinstance(m, str):
        if m == '':
          await ws.send(json.dumps({'tokens': [], 'finished': True})); return
        continue
      if mode == 'late': await asyncio.sleep(10)
      got += len(m)
      if gen == sox['gen']: sox['bytes'] += len(m)
      if mode == 'drop' and got > 32000: ws.transport.abort(); return
      if got % 32000 < len(m):
        s = got // 32000
        await ws.send(json.dumps({'tokens': [{'text': f'{MARK}{s} ', 'start_ms': s * 1000 - 900, 'end_ms': s * 1000 - 200, 'is_final': True, 'speaker': '1', 'language': 'ko'}]}))
  except Exception:
    pass
  finally:
    if gen == sox['gen']: sox['open'] -= 1


async def note(*a, **k): return await asyncio.to_thread(_note, *a, **k)   # 루프를 붙잡으면 제품 쪽 쓰기와 서로 기다린다


def _note(on=1, mc=False, langs='["ko"]', **kw):
  c = sqlite3.connect(TMP, timeout=20); f = {'business_id': WS, 'user_id': USER, 'title': '[검증]', 'status': 'prepared', 'capture_mode': 'web_conference' if mc else 'microphone',
                                 'meeting_languages': langs, 'stt_shadow': on, 'visibility': 'L1', 'input_type': 'voice', **kw}
  sid = c.execute(f"INSERT INTO sessions ({','.join(f)}) VALUES ({','.join('?' * len(f))})", list(f.values())).lastrowid; c.commit(); c.close(); return sid


def rows(sid):
  c = sqlite3.connect(TMP, timeout=20); r = c.execute('SELECT original_text, start_time, end_time FROM utterances WHERE session_id=? ORDER BY id', (sid,)).fetchall(); c.close(); return r


def runs(sid=None):
  if not os.path.exists(X.db_path()): return []
  c = sqlite3.connect(X.db_path()); c.row_factory = sqlite3.Row
  r = [dict(x) for x in c.execute('SELECT r.*, (SELECT COUNT(*) FROM shadow_tokens t WHERE t.run_id=r.id) n FROM shadow_runs r' + (' WHERE session_id=?' if sid else ''), (sid,) if sid else ())]
  c.close(); return r


async def rec(sid, sec=3, mc=False, speed=1.0, during=None, kill=False, tok=None):
  """소리 sec 초를 보낸다. (화면으로 온 사건, 끝나는 데 걸린 초)"""
  ev, before = [], len(usage)
  ws = await connect(f'ws://127.0.0.1:{PORT}/ws/live?session_id={sid}&lock_token={tok or "t%d" % sid}', max_size=None)
  async def rd():
    try:
      async for m in ws: ev.append(json.loads(m))
    except Exception: pass
  r = asyncio.create_task(rd())
  while not any(e['type'] == 'ready' for e in ev): await asyncio.sleep(.02)
  await asyncio.sleep(.15)
  frame = b'\x10\x00' * (1600 * (2 if mc else 1))
  for i in range(int(sec * 10)):
    try: await ws.send(frame)
    except Exception: break
    await asyncio.sleep(.1 / speed)
    if during and i == int(sec * 5): await during()
  t = time.time()
  if kill: ws.transport.abort()
  else:
    try: await ws.send('{"action":"stop"}')
    except Exception: pass
  await asyncio.wait_for(r, 15)
  for _ in range(200):
    if len(usage) > before and not X._live: break
    await asyncio.sleep(.05)
  return ev, time.time() - t


def reset(mode='ok'):
  sox.update(mode=mode, conns=0, bytes=0, cfg=[], open=0, gen=sox['gen'] + 1)
  if os.path.exists(X.db_path()): os.remove(X.db_path())


async def part_gate():
  async def blocked(name, sid, **k):
    n = sox['conns']; await rec(sid, 1, **k); check(f'a. {name} → 연결 0', sox['conns'] == n and sox['bytes'] == b0[0], sox['conns'] - n)
  reset(); b0 = [0]
  await blocked('노트 스위치 꺼짐', await note(0))
  await blocked('목록 밖 워크스페이스', await note(1, business_id=7))
  for k, v in (('client_id', 5), ('project_id', 5), ('event_id', 990001), ('purpose', 'consultation')):
    await blocked(f'{k} 연결', await note(1, **{k: v}))
  await blocked('멤버 아닌 참석자', await note(1, participants=json.dumps([{'name': '이디자'}, {'name': '고객사 박과장'}])))
  for nm, ppl in (('명단을 못 물어봄', None), ('녹음자가 멤버 아님', [])):
    keep, client_hit['people'] = client_hit['people'], ppl; await blocked(nm, await note(1)); client_hit['people'] = keep
  keep, X.today = X.today, lambda: date(2027, 2, 1); await blocked('기한 지남', await note(1)); X.today = keep
  key = os.environ.pop('SONIOX_API_KEY'); await blocked('i. 열쇠 없음(운영과 같음)', await note(1)); os.environ['SONIOX_API_KEY'] = key
  w = os.environ.pop('QNOTE_STT_SHADOW_WORKSPACES'); await blocked('i. 목록 없음(운영과 같음)', await note(1)); os.environ['QNOTE_STT_SHADOW_WORKSPACES'] = w
  os.environ['QNOTE_STT_SHADOW'] = 'off'; await blocked('전체 차단', await note(1)); del os.environ['QNOTE_STT_SHADOW']
  c = X._open(); c.executemany('INSERT INTO shadow_runs (session_id, audio_sec) VALUES (?,?)', [(-i, 60) for i in range(1, 9)]); c.commit(); c.close()
  await blocked('8건 상한', await note(1)); reset()
  c = X._open(); c.execute('INSERT INTO shadow_runs (session_id, audio_sec) VALUES (-1, 18000)'); c.commit(); c.close()
  await blocked('300분 상한', await note(1)); reset()
  sid = await note(1, participants=json.dumps([{'name': '이디자'}])); await rec(sid, 2)
  r = runs(sid); check('a. (양성) 모두 맞으면 한 채널 = 연결 1 · 글 저장', sox['conns'] == 1 and r and r[0]['n'] >= 1 and not r[0]['error'] and sox['bytes'] == 64000, r)
  reset(); sid = await note(1, True); await rec(sid, 2, True)
  r = runs(sid); check('a. (양성) 온라인 = 연결 2 · 채널마다 소리 전부', sox['conns'] == 2 and r and r[0]['channels'] == 2 and sox['bytes'] == 128000, (sox['conns'], sox['bytes'], r))
  async with httpx.AsyncClient(base_url=f'http://127.0.0.1:{PORT}') as h:
    P = lambda **k: h.post('/api/sessions', json={'business_id': WS, 'title': '[검증]', 'meeting_languages': ['ko'], 'keywords': ['검증'], 'stt_shadow': True, **k})
    r = await P(); check('a. 화면 저장 — 내부 노트 켜기 200', r.status_code == 200 and r.json()['data']['stt_shadow'] == 1, r.text[:120]); sid = r.json()['data']['id']
    for nm, r in (('상담', await P(purpose='consultation')), ('외부 참석자', await P(participants=[{'name': '모르는 사람'}])), ('목록 밖', await P(business_id=7)),
                  ('켠 채 외부 참석자(PUT)', await h.put(f'/api/sessions/{sid}', json={'stt_shadow': True, 'participants': [{'name': '모르는 사람'}]}))):
      check(f'a. 화면 저장 — {nm} 400', r.status_code == 400 and 'stt_shadow_' in r.text, r.text[:80])


async def part_isolate():
  def shape(ev): return [{k: v for k, v in e.items() if k not in ('utterance_id', 'id', 'speaker_id', 'created_at')} for e in ev]
  async def one(mode, on, variant=False):
    reset(mode); usage.clear(); lat.clear()
    sid = await note(on); url = os.environ['SONIOX_WS_URL']
    if mode == 'refuse': os.environ['SONIOX_WS_URL'] = 'ws://127.0.0.1:9'
    ev, end = await rec(sid, 4); os.environ['SONIOX_WS_URL'] = url
    return {'rows': rows(sid), 'ev': shape(ev), 'usage': list(usage), 'end': end, 'p99': sorted(lat)[int(len(lat) * .99)] * 1000 if lat else 0}
  lat = []
  real = X.ShadowTap.offer
  def timed(self, c):
    t = time.perf_counter(); real(self, c); lat.append(time.perf_counter() - t)
  X.ShadowTap.offer = timed
  base = await one('ok', 0)
  check('b. 기준(끔) — 문장·사용량이 실제로 있다', len(base['rows']) >= 3 and sum(base['usage']) == 4, (len(base['rows']), base['usage']))
  same = lambda r: r['rows'] == base['rows'] and r['ev'] == base['ev'] and r['usage'] == base['usage']
  for m in ('ok', 'refuse', 'deaf', 'drop', 'error', 'late'):
    r = await one(m, 1); x = runs()
    check(f'b·g. 상대 서버 «{m}» — 문장·화면 사건·사용량이 끔과 같다', same(r), {k: (len(r[k]), len(base[k])) for k in ('rows', 'ev', 'usage')})
    check(f'b. «{m}» offer p99 < 5ms · 끝맺음 ≤ 기준+3.5초', r['p99'] < 5 and r['end'] < base['end'] + 3.5, (round(r['p99'], 3), round(r['end'], 2), [(q['reconnects'], q['error']) for q in x]))
  # 양성 대조군 — offer 가 녹음 루프를 붙잡으면 재는 자가 빨강이어야 한다
  def bad(self, c):
    t = time.perf_counter(); time.sleep(.02); real(self, c); lat.append(time.perf_counter() - t)
  X.ShadowTap.offer = bad; r = await one('ok', 1); check('c. (양성) 붙잡는 변종이면 p99 가 5ms 를 넘는다', r['p99'] > 5, round(r['p99'], 1))
  def boom(self, c): raise RuntimeError('x')
  X._Lane.offer, k = boom, X._Lane.offer; X.ShadowTap.offer = real; r = await one('ok', 1); X._Lane.offer = k
  check('b. 안에서 예외가 나도 녹음은 같다', same(r))


async def part_memory():
  reset('deaf'); X.SEND_TIMEOUT, keep = 3600, X.SEND_TIMEOUT
  tap = X.ShadowTap(await note(1), WS, USER, ['ko'], True); await asyncio.sleep(.5)
  rss = lambda: int(open('/proc/self/statm').read().split()[1]) * 4096; f = bytes(6400); m0 = rss()
  for i in range(6000):   # 10분치
    tap.offer(bytes(f))
    if i % 20 == 0: await asyncio.sleep(.002)
  q = max(l.qbytes for l in tap.lanes); grow = (rss() - m0) / 1e6
  check('d. 안 읽는 상대에게 10분 — 큐 ≤ 10초분 · 버린 양 기록 · 메모리 증가 < 15MB', q <= 640000 and tap.dropped > 0 and grow < 15, (q, tap.dropped, round(grow, 1), tap.error, tap.stopped, [l.consumed for l in tap.lanes]))
  tap.stop('test'); await asyncio.sleep(.5); X.SEND_TIMEOUT = keep


async def part_life():
  async with httpx.AsyncClient(base_url=f'http://127.0.0.1:{PORT}') as h:
    reset(); sid = await note(1); await rec(sid, 1.5); await rec(sid, 1.5)
    check('e. 멈췄다 이어하기 — 구간마다 새 연결, 둘 다 끝맺음', sox['conns'] == 2 and len(runs(sid)) == 2 and all(r['ended_at'] and not r['error'] for r in runs(sid)), runs(sid))
    for nm, body in (('설정에서 끔', {'stt_shadow': False}), ('녹음 중 외부 참석자 추가', {'participants': [{'name': '고객사 박과장'}]}), ('녹음 중 상담으로 바꿈', {'purpose': 'consultation'})):
      reset(); sid = await note(1); at = {}
      async def off():
        r = await h.put(f'/api/sessions/{sid}', json=body); assert r.status_code == 200, r.text
        await asyncio.sleep(.8); at['b'], at['o'] = sox['bytes'], sox['open']
      await rec(sid, 5, during=off)
      check(f'e. {nm} → 1초 안에 끊고 그 뒤 0바이트 · 녹음은 계속', at['o'] == 0 and sox['bytes'] == at['b'] and 0 < at['b'] < 130000 and len(rows(sid)) >= 4, (at, sox['bytes'], len(rows(sid))))
    reset(); sid = await note(1); await rec(sid, 2, kill=True); check('e. 브라우저 강제 종료 → 남은 연결 0', not X._live and sox['open'] == 0, (len(X._live), sox['open']))
    reset(); sid = await note(1); keep, X.MAX_NOTE_SEC = X.MAX_NOTE_SEC, 2; await rec(sid, 4); X.MAX_NOTE_SEC = keep
    check('a. 한 건 상한을 넘으면 녹음 중에도 멈춘다', sox['bytes'] <= 64000 and len(rows(sid)) >= 3, (sox['bytes'], len(rows(sid))))
    reset(); sid = await note(1); a = asyncio.create_task(rec(sid, 6, tok='A')); await asyncio.sleep(1.5)
    c = sqlite3.connect(TMP, timeout=20); c.execute("UPDATE sessions SET active_recorder_token='B' WHERE id=?", (sid,)); c.commit(); c.close()
    await rec(sid, 1.5, tok='B'); await a
    check('e. 다른 기기가 가져감 → 남은 연결 0', not X._live and sox['open'] == 0, (sox['conns'], sox['open']))
    reset(); X.KEEPALIVE_SEC, X.IDLE_ROUNDS, keep = .2, 3, (X.KEEPALIVE_SEC, X.IDLE_ROUNDS)
    tap = X.ShadowTap(await note(1), WS, USER, ['ko'], False); tap.offer(bytes(3200)); await asyncio.sleep(.4); mid = sox['open']; await asyncio.sleep(1)
    check('e. close 를 못 부르고 사라져도 소리가 끊기면 스스로 닫는다', mid == 1 and sox['open'] == 0 and tap not in X._live, (mid, sox['open'])); X.KEEPALIVE_SEC, X.IDLE_ROUNDS = keep
    # k 삭제
    reset(); sid = await note(1); await rec(sid, 2); other = await note(1); await rec(other, 2); assert runs(sid)[0]['n']
    r = await h.delete(f'/api/sessions/{sid}'); check('k. 노트 삭제 → 그 노트 비교 글 0 · 다른 노트는 그대로', r.status_code == 200 and not runs(sid) and runs(other)[0]['n'] > 0)
    check('k. 기한 전에는 안 지운다', X.purge_if_due() is False and os.path.exists(X.db_path()))
    keep, X.today = X.today, lambda: date(2027, 2, 14); check('k. 2027-02-14 → 파일째 삭제', X.purge_if_due() and not os.path.exists(X.db_path())); X.today = keep


async def part_leak():
  reset(); sid = await note(1); await rec(sid, 3)
  c = sqlite3.connect(X.db_path()); n = c.execute("SELECT COUNT(*) FROM shadow_tokens WHERE text LIKE ?", (f'%{MARK}%',)).fetchone()[0]; c.close()
  key = os.environ['INTERNAL_API_KEY']
  async with httpx.AsyncClient(base_url=f'http://127.0.0.1:{PORT}') as h:
    out = {}
    for nm, u in (('상세', f'/api/sessions/{sid}'), ('목록', f'/api/sessions?business_id={WS}'), ('검색', f'/api/sessions/internal/search?business_id={WS}&user_id={USER}&q={MARK}'),
                  ('읽기', f'/api/sessions/internal/read?business_id={WS}&user_id={USER}&session_id={sid}'), ('내보내기', f'/api/sessions/internal/export?user_id={USER}')):
      r = await h.get(u, headers={'x-internal-api-key': key}); out[nm] = (r.status_code, MARK in r.text, '문장 1번' in r.text)
  check('f. 비교 글이 어떤 응답에도 없다(저장은 돼 있다 · 상세에 제품 글은 있다)', n > 0 and out['상세'][2] and not any(v[1] for v in out.values()), out)
  d = open(TMP, 'rb').read(); check('f. 제품 DB 파일 안에도 없다', MARK.encode() not in d)


async def go():
  srv = uvicorn.Server(uvicorn.Config(main.app, host='127.0.0.1', port=PORT, log_level='error'))
  st = asyncio.create_task(srv.serve())
  while not srv.started: await asyncio.sleep(.05)
  sox['bye'] = asyncio.Event()
  async with serve(fake_soniox, '127.0.0.1', SPORT, close_timeout=.2):
    for p in ('gate', 'isolate', 'memory', 'life', 'leak'):
      if A.part in ('all', p): print(f'── {p}'); await globals()['part_' + p]()
    sox['bye'].set()
  srv.should_exit = True; await st
  print('실패', fails, flush=True); os._exit(1 if fails else 0)

asyncio.run(go())
