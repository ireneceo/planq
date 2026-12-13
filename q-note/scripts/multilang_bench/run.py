# 실제 녹음 길(/ws/live)로 대본 음성을 실시간 속도로 흘리고, 녹취·번역·요약을 모아 저장한다.
import asyncio, json, sys, time, wave, httpx, websockets
B = 'http://127.0.0.1:3003'; Q = 'http://127.0.0.1:8000'
sid, langs, tag = sys.argv[1], json.loads(sys.argv[2]), sys.argv[3]
BIZ = 3
truth = json.load(open(f'{sid}.truth.json'))
mode = truth['mode']
w = wave.open(f'{sid}.wav'); pcm = w.readframes(w.getnframes()); nch = w.getnchannels()
bps = 32000 * nch
async def main():
  c = httpx.Client(timeout=180)
  tj = c.post(B + '/api/auth/login', json={'email': 'member1@test.planq.kr', 'password': 'Test1234!'}).json()['data']
  tok = tj.get('accessToken') or tj.get('token'); H = {'Authorization': 'Bearer ' + tok}
  s = c.post(Q + '/api/sessions', headers=H, json={'business_id': BIZ, 'title': f'[확인용] 다국어 시험 {sid} {tag}',
            'meeting_languages': langs, 'capture_mode': mode, 'translate_enabled': True, 'translation_language': 'ko'}).json()['data']
  sess = s['id']
  url = f'ws://127.0.0.1:8000/ws/live?session_id={sess}&token={tok}&lock_token=ml-{tag}-{int(time.time())}'
  ev = {'ready': None, 'final': 0, 'errors': [], 'finalized_at': []}
  t0 = None
  async with websockets.connect(url, max_size=None) as ws:
    async def recv():
      async for m in ws:
        j = json.loads(m)
        ty = j.get('type')
        if ty == 'ready': ev['ready'] = j
        elif ty == 'transcript' and j.get('is_final'): ev['final'] += 1
        elif ty == 'finalized': ev['finalized_at'].append({'wall': time.time() - t0, 'end': j.get('end')})
        elif ty == 'error': ev['errors'].append(j)
    t = asyncio.create_task(recv())
    step = bps // 10; t0 = time.time()
    for i in range(0, len(pcm), step):
      await ws.send(pcm[i:i + step])
      # 실시간 속도 — 벽시계에 맞춘다
      ahead = (i + step) / bps - (time.time() - t0)
      if ahead > 0: await asyncio.sleep(ahead)
    await asyncio.sleep(5)
    await ws.send(json.dumps({'action': 'stop'}))
    try: await asyncio.wait_for(t, 20)
    except Exception: pass
  await asyncio.sleep(20)   # enrichment(번역·질문 판정) 기다림
  d = c.get(Q + f'/api/sessions/{sess}', headers=H).json()['data']
  us = sorted(d.get('utterances') or [], key=lambda u: (u.get('start_time') or 0, u['id']))
  lines = []
  for u in us:
    lab = 'KO' if (u.get('original_language') == 'ko') else 'EN'
    lines.append(f"{lab}: {u.get('original_text')}")
  summ = c.post(Q + '/api/llm/summary', headers=H, json={'transcript': '\n'.join(lines), 'session_id': sess, 'ui_language': 'ko'}).json()
  out = {'scenario': sid, 'langs': langs, 'tag': tag, 'session_id': sess, 'ready': ev['ready'], 'finals': ev['final'], 'errors': ev['errors'],
         'finalized': ev['finalized_at'],
         'utterances': [{k: u.get(k) for k in ('id', 'original_text', 'translated_text', 'original_language', 'start_time', 'end_time', 'speaker_id', 'is_question')} for u in us],
         'summary': summ.get('data')}
  json.dump(out, open(f'out_{sid}_{tag}.json', 'w'), ensure_ascii=False, indent=1)
  print(sid, tag, 'session', sess, 'ready', ev['ready'], 'utts', len(us), 'errors', ev['errors'])
asyncio.run(main())
