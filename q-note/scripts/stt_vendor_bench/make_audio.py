# FLEURS ko test 에서 40문장(여 20·남 20, 문장 안 겹침)을 이어 붙인다. W/fleurs/{t.tgz,test.tsv} 가 있어야 한다.
import csv, io, json, os, random, sys, tarfile
import numpy as np, wave
W = sys.argv[1]; F = os.path.join(W, 'fleurs')
rows = [r.rstrip('\n').split('\t') for r in open(os.path.join(F, 'test.tsv'), encoding='utf-8')]
rows = [r for r in rows if len(r) >= 7]
random.seed(11); seen = set(); picked = {}
for g in ('FEMALE', 'MALE'):
  rs = [r for r in rows if r[6] == g]; random.shuffle(rs); out = []
  for r in rs:
    if r[0] in seen: continue
    seen.add(r[0]); out.append(r)
    if len(out) == 20: break
  picked[g] = out
order = [x for p in zip(picked['FEMALE'], picked['MALE']) for x in p]
need = {r[1] for r in order}; clips = {}
for m in (t := tarfile.open(os.path.join(F, 't.tgz'))):
  b = os.path.basename(m.name)
  if m.isfile() and b in need:
    raw = t.extractfile(m).read(); i = raw.index(b'data'); n = int.from_bytes(raw[i+4:i+8], 'little')
    fmt = int.from_bytes(raw[raw.index(b'fmt ')+8:raw.index(b'fmt ')+10], 'little')
    bits = int.from_bytes(raw[raw.index(b'fmt ')+22:raw.index(b'fmt ')+24], 'little')
    d = raw[i+8:i+8+n]
    clips[b] = np.frombuffer(d, '<f4') if bits == 32 else np.frombuffer(d, '<i2') / 32768
    assert bits in (16, 32), (fmt, bits)
rng = np.random.default_rng(5); parts = []; truth = []; t = 0.0
for r in order:
  a = clips[r[1]]; a = a / max(1e-6, np.abs(a).max()) * 0.6
  truth.append({'text': r[2].strip('"').replace('""', '"'), 'gender': r[6], 'start': round(t, 2), 'end': round(t + len(a) / 16000, 2)})
  gap = np.zeros(int(16000 * rng.uniform(0.6, 1.1))); parts += [a, gap]; t += (len(a) + len(gap)) / 16000
x = np.concatenate(parts)
def save(name, y):
  with wave.open(os.path.join(W, name + '.wav'), 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000); w.writeframes((np.clip(y, -1, 1) * 32767).astype('<i2').tobytes())
  json.dump({'lines': truth, 'seconds': round(len(y) / 16000, 1)}, open(os.path.join(W, name + '.truth.json'), 'w'), ensure_ascii=False, indent=1)
save('real', x)
# 웅성임에 가까운 소음(낮은 음이 센 잡음) 10dB
n = np.cumsum(rng.normal(size=len(x))); k = 400; n = n - np.convolve(n, np.ones(k) / k, 'same'); n = n / np.sqrt((n**2).mean())
save('real_noise', x + n * np.sqrt((x**2).mean()) * 10 ** (-10 / 20))
print(f'{len(order)}문장 {len(x)/16000/60:.1f}분')
