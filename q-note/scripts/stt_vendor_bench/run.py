# run.py <작업폴더> <deepgram|soniox|soniox-noep> <소리이름> <언어(ko|ko,en)> [채널] — noep = 말끝 알림 끔(사람 구분은 낫고 확정은 늦다고 문서에 적힌 설정) · 채널 = 스테레오에서 한쪽만. 실시간 속도로 흘리고 확정 조각을 모은다.
import asyncio, json, os, sys, time, wave
from pathlib import Path
from websockets.asyncio.client import connect
QN = Path(__file__).resolve().parents[2]; sys.path.insert(0, str(QN))
def envkey(k):
  for ln in open(QN / '.env', encoding='utf-8'):
    if ln.startswith(k + '='): return ln.split('=', 1)[1].strip().strip('"\'')
  sys.exit(f'{k} 가 q-note/.env 에 없다')
W, vendor, name, lang = sys.argv[1:5]; langs = lang.split(',')
w = wave.open(f'{W}/{name}.wav'); pcm = w.readframes(w.getnframes()); nch = w.getnchannels(); assert w.getframerate() == 16000
ch = int(sys.argv[5]) if len(sys.argv) > 5 else None; assert (nch == 1) == (ch is None), '스테레오면 채널을 고른다'
if nch == 2: a = memoryview(pcm).cast('h'); pcm = b''.join(int(a[i]).to_bytes(2, 'little', signed=True) for i in range(ch, len(a), 2))
out = []   # {text,start,end,speaker,at(확정이 도착한 벽시계)}
async def feed(ws, t0, end):
  for i in range(0, len(pcm), 3200):
    await ws.send(pcm[i:i + 3200]); ahead = (i + 3200) / 32000 - (time.time() - t0)
    if ahead > 0: await asyncio.sleep(ahead)
  await ws.send(end)
async def deepgram():
  from services.deepgram_service import format_params
  L = 'multi' if len(langs) > 1 else langs[0]
  q = ['model=nova-3', f'language={L}', *[f'{k}={v}' for k, v in format_params(L).items()], 'interim_results=true', 'utterance_end_ms=2000',
       'endpointing=500', 'vad_events=true', 'encoding=linear16', 'sample_rate=16000', 'channels=1', 'diarize=true']
  async with connect('wss://api.deepgram.com/v1/listen?' + '&'.join(q), additional_headers={'Authorization': 'Token ' + envkey('DEEPGRAM_API_KEY')}) as ws:
    t0 = time.time(); f = asyncio.create_task(feed(ws, t0, json.dumps({'type': 'CloseStream'})))
    async for m in ws:
      j = json.loads(m)
      if j.get('type') == 'Results' and j.get('is_final'):
        for x in j['channel']['alternatives'][0].get('words', []):
          out.append({'text': x.get('punctuated_word') or x['word'], 'start': x['start'], 'end': x['end'], 'speaker': str(x.get('speaker')), 'at': time.time() - t0, 'sp': 1})
    await f
async def soniox():
  async with connect('wss://stt-rt.soniox.com/transcribe-websocket', additional_headers={'Authorization': 'Bearer ' + envkey('SONIOX_API_KEY')}) as ws:
    await ws.send(json.dumps({'model': 'stt-rt-v6', 'audio_format': 'pcm_s16le', 'sample_rate': 16000, 'num_channels': 1, 'language_hints': langs,
                              'enable_speaker_diarization': True, 'enable_language_identification': len(langs) > 1, 'enable_endpoint_detection': vendor == 'soniox'}))
    t0 = time.time(); f = asyncio.create_task(feed(ws, t0, ''))
    async for m in ws:
      j = json.loads(m)
      if j.get('error_code'): f.cancel(); sys.exit(f"soniox {j['error_code']} {j.get('error_message')}")
      for x in j.get('tokens', []):
        if x.get('is_final') and x['text'] != '<end>':
          out.append({'text': x['text'], 'start': x['start_ms'] / 1000, 'end': x['end_ms'] / 1000, 'speaker': x.get('speaker'), 'lang': x.get('language'), 'at': time.time() - t0, 'sp': 0})
      if j.get('finished'): break
    await f
asyncio.run(deepgram() if vendor == 'deepgram' else soniox())
json.dump({'vendor': vendor, 'name': name, 'lang': lang, 'ch': ch, 'words': out}, open(f"{W}/out_{name}{'' if ch is None else '.ch%d' % ch}_{vendor}.json", 'w'), ensure_ascii=False, indent=0)
print(name, vendor, len(out), '조각')
