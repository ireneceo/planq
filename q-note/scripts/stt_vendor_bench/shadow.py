"""받아쓰기 비교 — 녹음한 우리 회의를 재고(관문) 이름 가린 A/B 글을 만든다 (docs/QNOTE_STT_SHADOW.md).

  venv/bin/python scripts/stt_vendor_bench/shadow.py report  <노트번호> <실제 사람 수> ["심은 말1,심은 말2,…"]
  venv/bin/python scripts/stt_vendor_bench/shadow.py cost    <노트번호…>          # Soniox 사용 기록에서 실제 청구액 ÷ 회의 분
  venv/bin/python scripts/stt_vendor_bench/shadow.py blind   <폴더> <노트번호…>   # <폴더>/blind_N.md + key.json(열쇠 — 답 받은 뒤에만 연다)
  venv/bin/python scripts/stt_vendor_bench/shadow.py selftest
"""
import collections, json, os, random, re, sqlite3, statistics, sys, urllib.request
from datetime import datetime, timedelta, timezone
QN = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PROD, SHADOW = os.path.join(QN, 'data/qnote.db'), os.path.join(QN, 'data/stt_shadow.sqlite')


def people(segs):
  """segs = [(사람, 초)] — 전체의 2% 이상이거나 5초 이상 말한 사람만 센다."""
  c = collections.Counter()
  for k, s in segs:
    if k is not None: c[k] += max(0, s)
  t = sum(c.values()) or 1
  return sum(1 for v in c.values() if v >= 5 or v / t >= .02)


def delays(ms):
  ms = sorted(ms)
  return (statistics.median(ms) / 1000, ms[int(len(ms) * .9)] / 1000) if ms else (None, None)


def q(path, sql, a=()):
  c = sqlite3.connect(f'file:{path}?mode=ro', uri=True); c.row_factory = sqlite3.Row
  try: return [dict(r) for r in c.execute(sql, a)]
  finally: c.close()


def load(sid):
  runs = q(SHADOW, 'SELECT * FROM shadow_runs WHERE session_id = ? ORDER BY id', (sid,)); base, toks = 0.0, []
  for r in runs:   # 멈췄다 이어한 구간은 앞 구간 소리만큼 뒤로 민다(제품 시각과 같은 자)
    toks += [{**t, 'start': base + t['start_ms'] / 1000, 'end': base + t['end_ms'] / 1000, 'who': f"{r['id']}:{t['ch']}:{t['speaker']}"}
             for t in q(SHADOW, 'SELECT * FROM shadow_tokens WHERE run_id = ? ORDER BY rowid', (r['id'],))]
    base += r['audio_sec']
  prod = q(PROD, 'SELECT original_text text, start_time start, end_time end, speaker_id who FROM utterances WHERE session_id = ? AND start_time IS NOT NULL ORDER BY start_time, id', (sid,))
  return runs, toks, prod


def lines(toks):
  """확정 조각 → 줄. 사람이 바뀌거나 1.2초 쉬거나 문장이 끝나고 40자를 넘으면 끊는다. 채널은 따로 이어 붙인다."""
  out = []
  for ch in sorted({t['ch'] for t in toks}):
    cur = None
    for t in (x for x in toks if x['ch'] == ch):
      if cur and (cur['who'] != t['who'] or t['start'] - cur['end'] > 1.2 or (len(cur['text']) > 40 and re.search(r'[.?!。]\s*$', cur['text']))):
        out.append(cur); cur = None
      if cur: cur['text'] += t['text']; cur['end'] = t['end']
      else: cur = {'who': t['who'], 'start': t['start'], 'end': t['end'], 'text': t['text']}
    if cur: out.append(cur)
  return sorted(out, key=lambda x: x['start'])


norm = lambda s: re.sub(r'[\s,.·\-]', '', s or '').lower()


def report(sid, n, seeds):
  runs, toks, prod = load(sid); sec = sum(r['audio_sec'] for r in runs); med, p90 = delays([t['delay_ms'] for t in toks])
  bad = [(r['id'], r['reconnects'], r['dropped_bytes'], r['error']) for r in runs if r['reconnects'] or r['dropped_bytes'] or r['error']]
  ps, pd = people([(t['who'], t['end'] - t['start']) for t in toks]), people([(u['who'], (u['end'] or u['start']) - u['start']) for u in prod])
  print(f"노트 {sid} · {sec / 60:.1f}분 · 채널 {runs[0]['channels'] if runs else '-'} · 구간 {len(runs)}")
  print(f"  끊김·버림: {'없음 ✅' if not bad else bad}")
  if med is not None: print(f"  확정까지: 가운데 {med:.1f}초 · 느린 10% {p90:.1f}초 {'✅' if med <= 3 and p90 <= 6 else '❌'}")
  print(f"  사람 수: 실제 {n} · Soniox {ps} · 지금 {pd} {'✅' if abs(ps - n) <= 1 and abs(ps - n) <= abs(pd - n) else '❌'}{' (구간이 여럿이라 사람이 겹쳐 셀 수 있다)' if len(runs) > 1 else ''}")
  S, P = norm(''.join(t['text'] for t in toks)), norm(' '.join(u['text'] for u in prod))
  for w in seeds:   # 자동은 «글자 그대로» 만 — 없음으로 나온 것은 문맥을 사람이 본다(«삼천만»·«3,000만»)
    print(f"  심은 말 «{w}»: Soniox {'있음' if norm(w) in S else '글자 그대로는 없음 — 문맥 확인'} · 지금 {'있음' if norm(w) in P else '글자 그대로는 없음'}")


def excerpt(rows, a, b):
  names, out = {}, []
  for r in rows:
    if r['end'] is None or r['end'] < a or r['start'] > b: continue
    k = names.setdefault(r['who'], f'화자{len(names) + 1}'); out.append(f"- {k}: {' '.join(r['text'].split())}")
  return '\n'.join(out) or '- (이 구간에 글이 없음)'


def windows(sec):
  m = sec / 60
  if m < 14: return [(max(0, sec / 2 - 90), sec / 2 + 90)]
  return [(300, 480), (sec / 2 - 90, sec / 2 + 90), (sec - 480, sec - 300)]


def blind(folder, sids, rng=None):
  rng = rng or random.SystemRandom(); os.makedirs(folder, exist_ok=True); key = {}
  for i, sid in enumerate(sids, 1):
    runs, toks, prod = load(sid); two = [('s', lines(toks)), ('d', prod)]; rng.shuffle(two); key[str(i)] = {'note': sid, 'A': two[0][0], 'B': two[1][0]}
    md = [f'# [확인용] 받아쓰기 비교 {i}번', '같은 회의를 두 방식으로 받아쓴 글입니다. 어느 쪽이 더 잘 받아썼는지 골라 주세요.']
    for a, b in windows(sum(r['audio_sec'] for r in runs)):
      md += [f'## {int(a // 60)}분 {int(a % 60)}초 ~ {int(b // 60)}분 {int(b % 60)}초', '### A', excerpt(two[0][1], a, b), '### B', excerpt(two[1][1], a, b)]
    open(f'{folder}/blind_{i}.md', 'w').write('\n\n'.join(md))
  open(f'{folder}/key.json', 'w').write(json.dumps(key)); os.chmod(f'{folder}/key.json', 0o600)
  print('만듦', len(sids), '개 — key.json 은 답을 받은 뒤에 연다')


def cost(sids):
  k = next(l.split('=', 1)[1].strip().strip('"\'') for l in open(os.path.join(QN, '.env')) if l.startswith('SONIOX_API_KEY='))
  want = {f"planq-shadow-{r['id']}-": r for s in sids for r in load(s)[0]}; usd, hit, cur = 0.0, 0, None
  first = min(r['started_at'] for r in want.values()).replace(' ', 'T') + 'Z'
  end = (datetime.now(timezone.utc) + timedelta(minutes=1)).strftime('%Y-%m-%dT%H:%M:%SZ')
  while True:
    u = f'https://api.soniox.com/v1/usage-logs?limit=1000&start_time={first}&end_time={end}' + (f'&cursor={cur}' if cur else '')
    j = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'Authorization': 'Bearer ' + k}), timeout=30))
    rows = j['usage_logs']
    for x in rows:
      if any((x.get('client_reference_id') or '').startswith(p) for p in want): usd += float(x['cost_usd']); hit += 1
    cur = j.get('next_page_cursor')
    if not cur: break
  need = sum(r['channels'] for r in want.values())
  if hit < need: return print(f'미측정 — 사용 기록 {hit}/{need}건만 올라옴. 잠시 뒤 다시(끊긴 연결은 기록이 안 남는다)')
  mins = sum(r['audio_sec'] for r in want.values()) / 60; streams = sum(r['audio_sec'] * r['channels'] for r in want.values()) / 60
  print(f'연결 {hit}건 · ${usd:.4f} · 회의 {mins:.1f}분 → 분당 ${usd / mins:.4f} (연결 분 기준 ${usd / streams:.4f}) {"✅" if hit and usd / mins <= .0025 else "❌"}')


def selftest():
  assert people([('a', 100), ('b', 4), ('c', 1), (None, 50)]) == 2 and people([('a', 5), ('b', 5)]) == 2
  assert delays([1000, 2000, 3000, 9000, 1000])[0] == 2 and delays([]) == (None, None)
  T = lambda x, s, w='1', ch=0: {'ch': ch, 'who': w, 'start': s, 'end': s + .4, 'text': x}
  assert [l['text'] for l in lines([T('안녕', 0), T('하세요', .5), T('네', 1, '2'), T('다음', 5, '2')])] == ['안녕하세요', '네', '다음']
  assert len(windows(1800)) == 3 and len(windows(600)) == 1
  import tempfile
  global load; keep, d = load, tempfile.mkdtemp()
  load = lambda sid: ([{'audio_sec': 1800}], [{**T('왼쪽', 400), 'start_ms': 0}], [T('오른쪽', 401)])
  seen = set()
  for s in range(20):
    blind(d, [1, 2, 3], random.Random(s)); K = json.load(open(d + '/key.json')); seen |= {K['1']['A']}
    t = ''.join(open(f'{d}/blind_{i}.md').read() for i in (1, 2, 3)); assert not re.search('soniox|deepgram', t, re.I) and '왼쪽' in t and '오른쪽' in t
    for i in '123': assert ('왼쪽' in open(f'{d}/blind_{i}.md').read().split('### B')[0]) == (K[i]['A'] == 's')
  load = keep; assert seen == {'s', 'd'}; print('자가 시험 ✅')


if __name__ == '__main__':
  m, a = sys.argv[1], sys.argv[2:]
  if m == 'report': report(int(a[0]), int(a[1]), [x.strip() for x in a[2].split(',')] if len(a) > 2 else [])
  elif m == 'cost': cost([int(x) for x in a])
  elif m == 'blind': blind(a[0], [int(x) for x in a[1:]])
  else: selftest()
