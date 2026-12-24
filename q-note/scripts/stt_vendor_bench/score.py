# 글자 오류율(빠짐·틀림·더함) · 말한 사람 구분(합성 회의처럼 spk 가 있는 대본만) · 확정까지 걸린 시간
import collections, glob, itertools, json, re, statistics, sys
W = sys.argv[1]
norm = lambda s: re.sub(r'[^가-힣a-z0-9]', '', s.lower())
def lev(a, b):
  p = list(range(len(b) + 1))
  for i, x in enumerate(a, 1):
    q = [i]
    for j, y in enumerate(b, 1): q.append(min(p[j] + 1, q[-1] + 1, p[j - 1] + (x != y)))
    p = q
  return p[-1]
assert lev('가나다', '가나다') == 0 and lev('가나다', '가다') == 1 and lev('가나다', '') == 3   # 자가 시험
for f in sorted(glob.glob(f'{W}/out_*.json')):
  o = json.load(open(f)); T = json.load(open(f"{W}/{o['name']}.truth.json")); L = T['lines']; ws = o['words']
  mid = lambda x: (x['start'] + x['end']) / 2
  # 확정 조각을 대본 줄에 시간으로 나눠 붙인다(가장 가까운 줄)
  by = collections.defaultdict(list)
  for x in ws: by[min(range(len(L)), key=lambda i: max(L[i]['start'] - mid(x), mid(x) - L[i]['end'], 0))].append(x)
  err = n = 0; per = []; hyp = []
  for i, l in enumerate(L):
    r = norm(l['text']); h = norm(''.join(x['text'] for x in by[i])); e = lev(r, h); err += e; n += len(r); per.append(e / max(1, len(r)))
    hyp.append((round(e / max(1, len(r)), 2), l['text'], ' '.join(x['text'] for x in by[i]) if o['vendor'] == 'deepgram' else ''.join(x['text'] for x in by[i])))
  lag = [x['at'] - x['end'] for x in ws]
  row = f"{o['name']:<11}{o['vendor']:<9} 글자오류 {err / n * 100:5.1f}% · 줄 가운데값 {statistics.median(per) * 100:4.1f}% · 빈 줄 {sum(1 for i in range(len(L)) if not by[i])} · 확정까지 {statistics.median(lag):.1f}초(p90 {sorted(lag)[int(len(lag) * .9)]:.1f})"
  if all('spk' in l for l in L):
    tab = collections.Counter((x['speaker'], L[i]['spk']) for i in by for x in by[i]); S = sorted({a for a, _ in tab}, key=str); R = sorted({b for _, b in tab})
    best = max(sum(tab[(s, r)] for s, r in zip(p, R)) for p in itertools.permutations(S + [None] * max(0, len(R) - len(S)), len(R)))
    row += f" · 사람 구분 {best / sum(tab.values()) * 100:.0f}% (찾은 사람 {len(S)}/{len(R)})"
  print(row); json.dump(hyp, open(f.replace('out_', 'lines_'), 'w'), ensure_ascii=False, indent=1)
