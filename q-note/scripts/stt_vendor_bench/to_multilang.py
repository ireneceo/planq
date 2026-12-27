# to_multilang.py <작업폴더> <대본> <soniox|soniox-noep> — Soniox 조각을 줄로 묶어 ../multilang_bench/score.py 가 읽는 모양으로(제품 실제 녹음 길과 같은 자로 재려고).
import glob, json, re, sys
W, sid, v = sys.argv[1:4]; us = []; fin = []
for f in sorted(glob.glob(f'{W}/out_{sid}_{v}.json') + glob.glob(f'{W}/out_{sid}.ch*_{v}.json')):
  o = json.load(open(f)); cur = None
  for x in o['words']:
    lang = x.get('lang') or 'ko'
    if cur and (x['speaker'] != cur['speaker_id'] or lang != cur['original_language'] or x['start'] - cur['end_time'] > 0.8 or re.search(r'[.?!]\s*$', cur['original_text'])) and re.search(r'\w', x['text']):
      us.append(cur); cur = None
    if cur is None: cur = {'original_text': '', 'original_language': lang, 'start_time': x['start'], 'speaker_id': x['speaker'], 'ch': o.get('ch'), 'translated_text': None}
    cur['original_text'] += x['text']; cur['end_time'] = x['end']; cur['at'] = x['at']
  if cur: us.append(cur)
us.sort(key=lambda u: u['start_time']); fin = [{'wall': u.pop('at'), 'end': u['end_time']} for u in us]
for u in us:   # 채널이 다르면 다른 사람 — 회사가 채널마다 1번부터 매긴다
  if u['ch'] is not None: u['speaker_id'] = f"{u['ch']}:{u['speaker_id']}"
json.dump({'scenario': sid, 'langs': [], 'tag': v, 'session_id': 0, 'finalized': fin, 'utterances': us}, open(f'{W}/ml/out_{sid}_{v}.json', 'w'), ensure_ascii=False, indent=1)
