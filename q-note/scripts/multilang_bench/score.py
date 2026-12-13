# 대본 ↔ 녹취 비교. 한국어는 글자(띄어쓰기 무시), 영어는 낱말. 숫자는 따로 «사실» 로 잰다.
import json, re, sys, glob, difflib, statistics
HAN = re.compile(r'[가-힣]')
NUMW = set('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million first second third fourth fifth sixth seventh eighth ninth tenth fifteenth twentieth'.split())

def units(text):
  ko, en = [], []
  for tok in re.findall(r"[가-힣]+|[A-Za-z]+(?:'[A-Za-z]+)?|\d[\d,.]*", text or ''):
    if HAN.match(tok): ko.extend(list(tok))
    elif tok[0].isdigit(): continue
    else:
      w = tok.lower()
      if w in NUMW: continue
      en.append(w)
  return ko, en

def align(ref, hyp):
  sm = difflib.SequenceMatcher(None, ref, hyp, autojunk=False)
  miss = wrong = ins = 0; hit = [False] * len(ref); hhit = [False] * len(hyp)
  for op, i1, i2, j1, j2 in sm.get_opcodes():
    if op == 'equal':
      for k in range(i1, i2): hit[k] = True
      for k in range(j1, j2): hhit[k] = True
    elif op == 'delete': miss += i2 - i1
    elif op == 'insert': ins += j2 - j1
    else:
      a, b = i2 - i1, j2 - j1; wrong += min(a, b); miss += max(0, a - b); ins += max(0, b - a)
  return miss, wrong, ins, hit, hhit

FACTS = {
 'S1': [('3,500만', r'3,?500만|3천5백만|35,000,000'), ('12,000 달러', r'12,?000|twelve thousand'), ('4월 15일', r'4월\s*15|April (15|fifteenth)'), ('4월 22일', r'4월\s*22|April 22'),
        ('200명', r'200'), ('9,900원', r'9,?900'), ('20퍼센트', r'20\s*(%|퍼센트|percent)'), ('오후 5시', r'5시|5 ?pm|오후 5|다섯 ?시'), ('오전 9시~오후 6시', r'(9|아홉) ?시.*(6|여섯) ?시'),
        ('4월 8일 10시', r'4월\s*8|April 8'), ('3일 전', r'3일|three days|3 days'), ('2주', r'2주|이 ?주|two weeks|2 weeks'), ('목요일', r'목요일|Thursday'), ('금요일', r'금요일|Friday'), ('Sarah', r'Sarah|사라')],
 'S2': [('44픽셀', r'44'), ('18픽셀', r'18'), ('SVG', r'SVG|svg'), ('내일 정오', r'noon|정오|12'), ('월요일', r'월요일|Monday'), ('태블릿', r'태블릿|tablet')],
 'S3': [('1억 2천만 원', r'1억\s*2천만|120,000,000|1억 2,000만'), ('8퍼센트', r'8\s*(%|퍼센트)'), ('34명', r'34'), ('12명', r'12'), ('15건', r'15|열다섯'), ('수요일 오후 3시', r'3시|오후 3|세 ?시'), ('금요일', r'금요일')],
}

def dominant(text):
  h = len(HAN.findall(text or '')); l = len(re.findall(r'[A-Za-z]', text or ''))
  if h + l == 0: return None, 0
  share = max(h, l) / (h + l)
  return ('ko' if h >= l else 'en'), share

def score(path):
  o = json.load(open(path)); sid = o['scenario']; tr = json.load(open(f'{sid}.truth.json'))
  dur_min = tr['seconds'] / 60
  # 대본 단위 (줄마다 위치 기록)
  rk, re_, lk, le = [], [], [], []
  for i, ln in enumerate(tr['lines']):
    k, e = units(ln['text']); rk += k; re_ += e; lk += [i] * len(k); le += [i] * len(e)
  hk, he, rowk, rowe = [], [], [], []
  us = o['utterances']
  for r, u in enumerate(us):
    k, e = units(u['original_text']); hk += k; he += e; rowk += [r] * len(k); rowe += [r] * len(e)
  res = {'scenario': sid, 'tag': o['tag'], 'langs': o['langs'], 'session': o['session_id'], 'rows': len(us), 'minutes': round(dur_min, 2)}
  mk = align(rk, hk); me = align(re_, he)
  for name, ref, m in (('ko', rk, mk), ('en', re_, me)):
    n = len(ref)
    if n == 0: continue
    res[f'{name}_units'] = n
    res[f'{name}_miss_pct'] = round(100 * m[0] / n, 1); res[f'{name}_wrong_pct'] = round(100 * m[1] / n, 1); res[f'{name}_extra_pct'] = round(100 * m[2] / n, 1)
  # 문장 재현율 — 대본 줄의 단위 80% 이상이 맞으면 «들어옴»
  hitk, hite = mk[3], me[3]
  per = {}
  for i, ln in enumerate(tr['lines']):
    tot = sum(1 for x in lk if x == i) + sum(1 for x in le if x == i)
    if tot == 0: continue
    got = sum(1 for j, x in enumerate(lk) if x == i and hitk[j]) + sum(1 for j, x in enumerate(le) if x == i and hite[j])
    k, e = units(ln['text']); kind = 'mix' if (k and e and min(len(k)/3, len(e)) >= 1 and len(e) >= 1 and len(k) >= 3) else ln['spk'][:2]
    per.setdefault(kind, []).append((got / tot >= 0.8, ln['text'], round(got / tot, 2)))
  for kind, v in per.items():
    res[f'sent_{kind}'] = f"{sum(1 for x in v if x[0])}/{len(v)}"
    res[f'sent_{kind}_pct'] = round(100 * sum(1 for x in v if x[0]) / len(v), 1)
  res['lost_sentences'] = [f"[{x[2]}] {x[1]}" for v in per.values() for x in v if not x[0]]
  # 줄 단위 — 언어 잘못 붙은 줄 · 엉뚱한 줄(대본과 거의 안 맞음) · 이중 기록
  hhk, hhe = mk[4], me[4]
  wrong_lang, junk, mixed = [], [], 0
  for r, u in enumerate(us):
    dom, share = dominant(u['original_text'])
    if dom and share >= 0.7 and u['original_language'] and u['original_language'] != dom:
      wrong_lang.append(f"{u['original_language']}≠{dom}: {u['original_text']}")
    elif dom and share < 0.7: mixed += 1
    tot = sum(1 for x in rowk if x == r) + sum(1 for x in rowe if x == r)
    if tot:
      got = sum(1 for j, x in enumerate(rowk) if x == r and hhk[j]) + sum(1 for j, x in enumerate(rowe) if x == r and hhe[j])
      if got / tot < 0.3: junk.append(u['original_text'])
  res['wrong_lang_rows'] = len(wrong_lang); res['wrong_lang_list'] = wrong_lang
  res['junk_rows'] = len(junk); res['junk_list'] = junk; res['junk_per_10min'] = round(len(junk) / dur_min * 10, 1)
  dup = 0
  for a in range(len(us)):
    for b in range(a + 1, min(len(us), a + 4)):
      ta, tb = us[a]['original_text'] or '', us[b]['original_text'] or ''
      if len(ta) > 6 and len(tb) > 6 and difflib.SequenceMatcher(None, ta, tb).ratio() >= 0.8: dup += 1
  res['dup_rows'] = dup
  res['mixed_rows'] = mixed
  # 번역 — 영어 줄에 한국어 번역이 붙었나 · 숫자가 남았나
  en_rows = [u for u in us if u['original_language'] == 'en']
  res['en_rows_translated'] = f"{sum(1 for u in en_rows if (u['translated_text'] or '').strip())}/{len(en_rows)}" if en_rows else '-'
  ko_rows = [u for u in us if u['original_language'] == 'ko']
  res['ko_rows_translated'] = f"{sum(1 for u in ko_rows if (u['translated_text'] or '').strip())}/{len(ko_rows)}" if ko_rows else '-'
  # 녹취 사실(숫자) · 요약 사실
  alltxt = '\n'.join((u['original_text'] or '') for u in us)
  sm = o.get('summary') or {}
  stxt = (sm.get('full_summary') or '') + '\n' + '\n'.join(sm.get('key_points') or [])
  facts = FACTS.get(sid, [])
  res['facts_in_transcript'] = f"{sum(1 for _, p in facts if re.search(p, alltxt))}/{len(facts)}"
  res['facts_missing_transcript'] = [n for n, p in facts if not re.search(p, alltxt)]
  res['facts_in_summary'] = f"{sum(1 for _, p in facts if re.search(p, stxt))}/{len(facts)}"
  res['facts_missing_summary'] = [n for n, p in facts if not re.search(p, stxt)]
  h = len(HAN.findall(stxt)); l = len(re.findall(r'[A-Za-z]', stxt))
  res['summary_korean_share'] = round(h / max(1, h + l), 2)
  # 지연 — 말 끝 → 저장(finalized) 까지 (벽시계 − 오디오 끝 시각)
  lat = [f['wall'] - f['end'] for f in o.get('finalized') or [] if f.get('end') is not None]
  if lat:
    lat.sort(); res['finalize_p50'] = round(statistics.median(lat), 2); res['finalize_p95'] = round(lat[int(0.95 * (len(lat) - 1))], 2)
  return res

if __name__ == '__main__':
  out = [score(p) for p in sorted(glob.glob('out_*.json'))]
  json.dump(out, open('scores.json', 'w'), ensure_ascii=False, indent=1)
  for r in out:
    print(json.dumps({k: v for k, v in r.items() if not k.endswith('_list') and k != 'lost_sentences'}, ensure_ascii=False))
