"""다국어 회의 단계 0 하니스 — WAV 하나를 언어별 Deepgram 실시간 스트림에 흘리고, 병합기로 합쳐 정답 대본과 대조한다.

설계: docs/QNOTE_MULTILANG_MEETING.md §3-7. 화면·과금·live.py 는 건드리지 않는다.

  # 1) 녹음 → 스트림별 결과 저장 (Deepgram 과금: 녹음 길이 × 언어 수)
  venv/bin/python scripts/stt_merge_replay.py record meeting.wav --langs ko,en --out run.json
  # 2) 병합 + 채점 (네트워크 없음 · 몇 번이든)
  venv/bin/python scripts/stt_merge_replay.py score run.json --truth truth.txt
  #    양성 대조군: --only ko  → 영어 재현율이 무너져야 하니스가 실제로 재는 것이다.

truth.txt: 한 줄에 한 문장, 줄 앞에 언어 «ko| …» / «en| …».
WAV: 16bit PCM 모노(아무 샘플레이트).
"""
import argparse
import asyncio
import json
import os
import re
import sys
import time
import wave
from difflib import SequenceMatcher

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from services.stt_merge import Merger, Word  # noqa: E402


# ── 1) 녹음 ──
async def _record_one(pcm: bytes, sr: int, lang: str, key: str, speed: float):
  import websockets
  url = (f'wss://api.deepgram.com/v1/listen?model=nova-3&language={lang}&encoding=linear16'
         f'&sample_rate={sr}&channels=1&smart_format=true&interim_results=true'
         f'&endpointing=500&utterance_end_ms=2000&vad_events=true')
  hdr = {'Authorization': f'Token {key}'}
  try:
    ws = await websockets.connect(url, additional_headers=hdr)
  except TypeError:
    ws = await websockets.connect(url, extra_headers=hdr)
  t0 = time.monotonic()
  events = []

  async def recv():
    async for m in ws:
      j = json.loads(m)
      if j.get('type') == 'Results' and j.get('is_final'):
        a = j['channel']['alternatives'][0]
        events.append({
          'arrived': (time.monotonic() - t0) * speed,   # 오디오 시간축으로 환산
          'start': j['start'], 'end': j['start'] + j['duration'],
          'speech_final': bool(j.get('speech_final')),
          'words': [{'text': w.get('punctuated_word') or w['word'], 'start': w['start'], 'end': w['end'],
                     'confidence': w['confidence']} for w in a.get('words', [])],
        })

  task = asyncio.create_task(recv())
  step = sr * 2 // 10   # 0.1초
  for i in range(0, len(pcm), step):
    await ws.send(pcm[i:i + step])
    await asyncio.sleep(0.1 / speed)
  await ws.send(json.dumps({'type': 'CloseStream'}))
  try:
    await asyncio.wait_for(task, 20)
  except Exception:
    pass
  return events


async def record(args):
  from dotenv import load_dotenv
  load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), '.env'))
  key = os.environ['DEEPGRAM_API_KEY']
  w = wave.open(args.wav)
  assert w.getnchannels() == 1 and w.getsampwidth() == 2, 'mono 16bit PCM WAV 만'
  sr, pcm = w.getframerate(), w.readframes(w.getnframes())
  langs = args.langs.split(',')
  res = await asyncio.gather(*[_record_one(pcm, sr, l, key, args.speed) for l in langs])
  out = {'wav': os.path.basename(args.wav), 'seconds': len(pcm) / 2 / sr, 'streams': dict(zip(langs, res))}
  json.dump(out, open(args.out, 'w'), ensure_ascii=False, indent=1)
  print(f'saved {args.out}: ' + ', '.join(f'{l}={len(e)} 조각' for l, e in out['streams'].items()))


# ── 2) 병합 + 채점 ──
def merge(run: dict, only=None):
  streams = {l: e for l, e in run['streams'].items() if not only or l in only}
  m = Merger(list(streams))
  feed = sorted(((e['arrived'], l, e) for l, evs in streams.items() for e in evs), key=lambda x: x[0])
  out = []
  for arrived, l, e in feed:
    out += m.ready(arrived)
    m.feed(l, e['start'], e['end'], [Word(**w) for w in e['words']], arrived, e['speech_final'])
    out += m.ready(arrived)
  out += m.flush()
  return out, m.dropped


def _norm(t: str) -> str:
  return re.sub(r'[^0-9a-z가-힣]', '', t.lower())


def score(args):
  run = json.load(open(args.run))
  only = args.only.split(',') if args.only else None
  frags, dropped = merge(run, only)
  print('── 병합 결과 ──')
  for f in frags:
    print(f'  [{f.start:6.1f}] {f.lang} {f.text}')
  if not args.truth:
    return
  truth = [ln.split('|', 1) for ln in open(args.truth, encoding='utf-8').read().splitlines() if '|' in ln]
  # 언어별로 이어 붙인 병합 글 안에서 정답 문장이 얼마나 남았나(글자 단위 최장 일치 블록 합 / 정답 길이).
  by_lang = {}
  for f in frags:
    by_lang.setdefault(f.lang, '')
    by_lang[f.lang] += _norm(f.text)
  all_text = ''.join(by_lang.values())
  stats = {}
  print('── 정답 대조 (문장 재현 ≥0.8 이면 남은 것) ──')
  for lang, sent in truth:
    lang, ns = lang.strip(), _norm(sent)
    hay = by_lang.get(lang, '')
    sm = SequenceMatcher(None, ns, hay, autojunk=False)
    r = sum(b.size for b in sm.get_matching_blocks()) / max(1, len(ns))
    ok = r >= 0.8
    s = stats.setdefault(lang, [0, 0])
    s[0] += ok
    s[1] += 1
    print(f'  {"✅" if ok else "❌"} {lang} {r:.2f} {sent.strip()[:70]}')
  for lang, (k, n) in stats.items():
    print(f'재현율 {lang}: {k}/{n} = {k / n:.0%}')
  # 이중 기록: 같은 말이 두 스트림에서 다 살아남은 것(시간이 0.3초 넘게 겹치는 다른 언어 조각 쌍)
  dup = 0
  for i, a in enumerate(frags):
    for b in frags[i + 1:]:
      if a.lang != b.lang and min(a.end, b.end) - max(a.start, b.start) > 0.3:
        dup += 1
  print(f'겹친 다른 언어 조각 쌍(이중 기록 후보): {dup} · 진 단어 묶음: {len(dropped)} · 녹음 {run["seconds"]:.0f}초')


def main():
  ap = argparse.ArgumentParser()
  sub = ap.add_subparsers(dest='cmd', required=True)
  r = sub.add_parser('record')
  r.add_argument('wav')
  r.add_argument('--langs', default='ko,en')
  r.add_argument('--out', required=True)
  r.add_argument('--speed', type=float, default=1.0, help='1=실시간. 2 면 두 배 빨리 보냄(도착 시각은 오디오 시간축으로 환산)')
  s = sub.add_parser('score')
  s.add_argument('run')
  s.add_argument('--truth')
  s.add_argument('--only', help='이 언어 스트림만(양성 대조군)')
  a = ap.parse_args()
  if a.cmd == 'record':
    asyncio.run(record(a))
  else:
    score(a)


if __name__ == '__main__':
  main()
