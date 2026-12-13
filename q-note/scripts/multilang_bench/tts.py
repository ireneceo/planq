import json, os, sys, random, wave, numpy as np, httpx
from dotenv import dotenv_values
KEY = dotenv_values('/opt/planq/q-note/.env')['OPENAI_API_KEY']
VOICE = {'ko': 'nova', 'en': 'onyx', 'ko2': 'echo'}
INSTR = {'ko': 'Speak naturally like a Korean product manager in a business meeting.',
         'ko2': 'Speak naturally like a Korean team member reporting in a weekly meeting.',
         'en': 'Speak naturally like an American business partner in a meeting.'}
d = json.load(open('scripts.json'))
random.seed(7)
os.makedirs('cache', exist_ok=True)
def tts(spk, text):
  fn = f"cache/{abs(hash((spk, text))) % 10**12}.pcm"
  if os.path.exists(fn): return np.frombuffer(open(fn,'rb').read(), dtype='<i2')
  r = httpx.post('https://api.openai.com/v1/audio/speech', headers={'Authorization': 'Bearer ' + KEY},
                 json={'model': 'gpt-4o-mini-tts', 'voice': VOICE[spk], 'input': text, 'instructions': INSTR[spk], 'response_format': 'pcm'}, timeout=120)
  r.raise_for_status(); open(fn,'wb').write(r.content)
  return np.frombuffer(r.content, dtype='<i2')
def rs(a):  # 24k → 16k
  n = int(len(a) * 16000 / 24000)
  return np.interp(np.linspace(0, len(a) - 1, n), np.arange(len(a)), a.astype(np.float32)).astype('<i2')
for sid, sc in d.items():
  stereo = sc['mode'] == 'web_conference'
  chans = [[], []] if stereo else [[]]
  t = 0.0; truth = []
  for ln in sc['lines']:
    a = rs(tts(ln['spk'], ln['text']))
    gap = np.zeros(int(16000 * random.uniform(0.5, 1.0)), dtype='<i2')
    seg = np.concatenate([a, gap]); dur = len(a) / 16000
    truth.append({**ln, 'start': round(t, 2), 'end': round(t + dur, 2)})
    if stereo:
      c = ln.get('ch', 0); chans[c].append(seg); chans[1 - c].append(np.zeros_like(seg))
    else:
      chans[0].append(seg)
    t += len(seg) / 16000
  if stereo:
    L, R = np.concatenate(chans[0]), np.concatenate(chans[1])
    st = np.zeros(len(L) * 2, dtype='<i2'); st[0::2] = L; st[1::2] = R; pcm = st.tobytes(); nch = 2
  else:
    pcm = np.concatenate(chans[0]).tobytes(); nch = 1
  with wave.open(f'{sid}.wav', 'wb') as w:
    w.setnchannels(nch); w.setsampwidth(2); w.setframerate(16000); w.writeframes(pcm)
  json.dump({'id': sid, **{k: v for k, v in sc.items() if k != 'lines'}, 'lines': truth, 'seconds': round(t, 1)}, open(f'{sid}.truth.json', 'w'), ensure_ascii=False, indent=1)
  print(sid, sc['mode'], f'{t:.1f}s', len(truth), 'lines')
