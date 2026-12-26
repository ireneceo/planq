# speakers.py <작업폴더/ml> — 줄마다 «누가 말했나» 가 맞은 비율(말한 시간으로 겹침). 제품 녹음 길·Soniox 를 같은 자로.
import collections, glob, itertools, json, sys
def judge(U, L):
  tab = collections.Counter()
  for u in U:
    for l in L:
      ov = min(u['end_time'], l['end']) - max(u['start_time'], l['start'])
      if ov > 0: tab[(u.get('speaker_id'), l['spk'])] += ov
  S = [s for s in {a for a, _ in tab} if s is not None]; R = sorted({b for _, b in tab}); S += [None] * max(0, len(R) - len(S))
  best = max(sum(tab[(s, r)] for s, r in zip(p, R) if s is not None) for p in itertools.permutations(S, len(R)))
  return best / sum(tab.values()), len([s for s in S if s is not None]), len({l['spk'] for l in L})
T = [{'spk': 'a', 'start': 0, 'end': 1}, {'spk': 'b', 'start': 1, 'end': 2}]; U = lambda x, y: [{'speaker_id': x, 'start_time': 0, 'end_time': 1}, {'speaker_id': y, 'start_time': 1, 'end_time': 2}]
assert judge(U(1, 2), T)[0] == 1 and judge(U(1, 1), T)[0] == .5   # 자가 시험
for f in sorted(glob.glob(sys.argv[1] + '/out_S*.json')):
  o = json.load(open(f)); L = json.load(open(f"{sys.argv[1]}/{o['scenario']}.truth.json"))['lines']; r, a, b = judge(o['utterances'], L)
  print(o['scenario'], o['tag'], f'사람 구분 {r * 100:.0f}% · 찾은 사람 {a}/{b}')
