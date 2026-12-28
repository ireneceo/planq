"""«질문? + 뒤에 다른 말» 줄의 질문 카드 — 빠른 판정과 정제 판정이 갈려도 한 결과가 나오는가.

  cd /opt/planq/q-note && venv/bin/python scripts/check_question_split.py          # AI 호출 0 · DB 사본
  cd /opt/planq/q-note && venv/bin/python scripts/check_question_split.py --ai     # 실제 AI (약 1분)
"""
import asyncio
import itertools
import os
import sqlite3
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from dotenv import load_dotenv  # noqa: E402
load_dotenv(os.path.join(ROOT, '.env'))
import services.database as database  # noqa: E402

tmp = tempfile.TemporaryDirectory()
COPY = os.path.join(tmp.name, 'copy.db')
src, dst = sqlite3.connect(database.DB_PATH), sqlite3.connect(COPY)
src.backup(dst)
src.close()
dst.close()
database.DB_PATH = COPY

from routers import live  # noqa: E402
from services import llm_service as llm  # noqa: E402

fails = 0
quiet_ok = 0


def check(name, ok, detail='', quiet=False):
  global fails, quiet_ok
  if not ok:
    fails += 1
  if ok and quiet:
    quiet_ok += 1
    return
  print(('  ✅ ' if ok else '  ❌ ') + name + (f' — {detail}' if detail and not ok else ''))


SPLIT = 'What do you mean? Please answer me about this question.'
PLAIN = 'I will send the report tomorrow.'


def check_form():
  cases = [
    (SPLIT, 'What do you mean?'), ('마감이 언제예요? 일정을 짜야 해서요.', '마감이 언제예요?'),
    ('いつですか？ 予定を立てたいので。', 'いつですか？'), ('Who? When? Tell me.', None), ('Who is it? When is it? Tell me.', 'Who is it? When is it?'),
    ('How? You are just telling me.', None), ('Your plan is good. How? You just tell me.', None), ('What time? I forgot.', 'What time?'),
    ('How？ You just tell me.', None), ('그래요? 어제 그거요.', None), ('언제 해요? 급해서요.', '언제 해요?'), ('为什么? 我不懂。', None), ('这是什么？ 请告诉我。', '这是什么？'),
    ('So, about the plan. When is it? I need it.', 'So, about the plan. When is it?'),
    ('  When is it? ok  ', 'When is it?'), ('When is it?', None), ('When is it?  ', None),
    ('When is it? ...!', None), (PLAIN, None), ('', None), (None, None), ('? hello', None),
  ]
  for t, want in cases:
    check(f'꼴 {t!r}', llm.question_head(t) == want, repr(llm.question_head(t)), quiet=True)
  print(f'  꼴 판정 {len(cases)}건')


class Ws:
  def __init__(self):
    self.sent = []

  async def send_json(self, m):
    self.sent.append(m)


async def scenario(uid, sid, spk, text, fast, refined, confirm, who, order, delay=0.03):
  """order: 어느 쪽 AI 가 먼저 끝나는가. 돌려주는 값 = (DB is_question, 메시지, 확인 호출 수, 답 찾기 목록, 질문 행)"""
  calls = {'open': 0}
  searches = []
  ws = Ws()
  c = sqlite3.connect(COPY)
  c.execute('DELETE FROM detected_questions WHERE utterance_id=?', (uid,))
  c.execute('UPDATE utterances SET is_question=0, original_text=? WHERE id=?', (text, uid))
  c.execute('UPDATE speakers SET is_self=? WHERE id=?', (1 if who == 'self' else 0, spk))
  c.commit()

  async def f_fast(_t, language=None):
    await asyncio.sleep({'fast': 0, 'refined': delay * 2, 'same': delay, 'during': 0.002}[order])
    return fast == 'q'   # 실패도 False 로 돌아온다(실제 함수와 같다)

  async def f_refined(t, **_):
    await asyncio.sleep({'fast': delay, 'refined': 0, 'same': delay, 'during': 0}[order])
    if refined == 'fail':
      return {'formatted_original': t, 'translation': '', 'is_question': False, 'detected_language': 'error', 'error': 'x', 'error_kind': 'failed'}
    q = refined == 'q'
    return {'formatted_original': t, 'translation': '', 'is_question': q, 'detected_language': 'fr' if who == 'foreign' else 'en',
            'core_question': 'What do you mean?' if q else '', 'clarity': 'ok' if q else 'same'}

  async def f_client(**_):
    calls['open'] += 1
    await asyncio.sleep(0.005)
    if confirm == 'fail':
      raise RuntimeError('ai down')
    m = type('M', (), {'content': '{"q": %s}' % ('true' if confirm == 'yes' else 'false')})
    return type('R', (), {'choices': [type('C', (), {'message': m})]})

  async def f_prefetch(_s, _u, q, *_a, basis='raw', **_k):
    searches.append((q, basis))

  cl = type('X', (), {'chat': type('Y', (), {'completions': type('Z', (), {'create': staticmethod(f_client)})})})
  keep = (live.detect_question_fast, live.translate_and_detect_question, live._prefetch_answer, llm.get_client, live.FAST_PREFETCH_FALLBACK_SEC)
  live.detect_question_fast, live.translate_and_detect_question, live._prefetch_answer = f_fast, f_refined, f_prefetch
  llm.get_client = lambda: cl
  live.FAST_PREFETCH_FALLBACK_SEC = 0.15
  try:
    v = live.QuestionVerdict()
    await asyncio.gather(
      live._fast_question_path(sid, ws, uid, text, 'en', None, v, live.time.monotonic()),
      live._enrich_and_persist(sid, ws, uid, text, spk, None, ['en'], session_language='en', translate_enabled=False, verdict=v),
    )
    await asyncio.sleep(0)
  finally:
    live.detect_question_fast, live.translate_and_detect_question, live._prefetch_answer, llm.get_client, live.FAST_PREFETCH_FALLBACK_SEC = keep
  isq = c.execute('SELECT is_question FROM utterances WHERE id=?', (uid,)).fetchone()[0]
  row = c.execute('SELECT question_text, question_interpreted, interpret_status FROM detected_questions WHERE utterance_id=?', (uid,)).fetchone()
  c.close()
  return isq, ws.sent, calls['open'], searches, row


def card_flips(sent):
  """화면 카드가 켜짐→꺼짐→켜짐 으로 깜빡였는가."""
  seq = [1 if m['type'] == 'quick_question' or m.get('is_question') else 0 for m in sent
         if m['type'] == 'quick_question' or (m['type'] == 'enrichment' and 'is_question' in m)]
  seq = [x for i, x in enumerate(seq) if i == 0 or x != seq[i - 1]]
  return seq == [1, 0, 1]


async def check_merge():
  c = sqlite3.connect(COPY)
  sid = c.execute('SELECT MAX(id) FROM sessions').fetchone()[0]
  spk = c.execute('INSERT INTO speakers (session_id, deepgram_speaker_id, is_self) VALUES (?, 977, 0)', (sid,)).lastrowid
  uid = c.execute("INSERT INTO utterances (session_id, original_text, is_question, speaker_id) VALUES (?, 'x', 0, ?)", (sid, spk)).lastrowid
  c.commit()
  c.close()
  n = 0
  for text, fast, refined, confirm, who in itertools.product(
    (SPLIT, PLAIN), ('q', 'no'), ('q', 'no', 'fail'), ('yes', 'no', 'fail'), ('other', 'self', 'foreign')):
    if refined == 'fail':
      want = 1 if fast == 'q' else 0   # 정제 실패 = 지금대로 빠른 판정 카드가 남는다
    elif who != 'other':
      want = 0
    elif refined == 'q':
      want = 1
    else:
      want = 1 if text == SPLIT and (confirm == 'yes' or (confirm == 'fail' and fast == 'q')) else 0
    asks = 1 if (refined == 'no' and who == 'other' and text == SPLIT) else 0
    for order in ('fast', 'refined', 'same', 'during'):
      n += 1
      isq, sent, opened, found, row = await scenario(uid, sid, spk, text, fast, refined, confirm, who, order)
      at = f'{"꼬리" if text == SPLIT else "평서"} 빠름={fast} 정제={refined} 확인={confirm} {who} 먼저={order}'
      enr = [m for m in sent if m['type'] == 'enrichment']
      check(f'{at}: 결과', isq == want, f'{isq} (기대 {want})', quiet=True)
      check(f'{at}: 확인 호출', opened == asks, f'{opened} (기대 {asks})', quiet=True)
      check(f'{at}: enrichment 1번', len(enr) == 1, str(len(enr)), quiet=True)
      check(f'{at}: 깜빡임', not card_flips(sent), str(sent), quiet=True)
      if asks and want:
        check(f'{at}: 정리문·답 1회', row == (SPLIT, 'What do you mean?', 'ok') and found == [('What do you mean?', 'interpreted')], f'{row} {found}', quiet=True)
        check(f'{at}: 녹취 그대로', enr[0]['formatted_original'] == SPLIT, '', quiet=True)
  print(f'  합치는 규칙 {n}가지')

  # 양성 대조 — 확인 갈래를 끄면 신고 줄이 다시 0 이 되어야 이 검사가 무엇을 재는 것이다.
  keep = live.question_head
  live.question_head = lambda _t: None
  try:
    isq, *_ = await scenario(uid, sid, spk, SPLIT, 'q', 'no', 'yes', 'other', 'fast')
  finally:
    live.question_head = keep
  check('대조군: 확인 갈래를 끄면 카드가 사라진다', isq == 0, str(isq))


ASK = {
  'en': [SPLIT, 'When is the deadline? We need to plan the launch.', 'How much does the annual plan cost? Please send me the details later.',
         "Who is handling the deployment? I couldn't find the name anywhere.", 'Where is the design file? I looked in the shared folder.',
         'How do you handle refunds? Our clients keep asking us.', 'Is the build passing? I saw some errors yesterday.',
         'Why was the invoice delayed? The client called me twice.', 'How long does onboarding take? Tell me roughly.',
         "What database do you use? I'm just curious about scale."],
  'ko': ['마감이 언제까지예요? 저희가 일정을 짜야 해서요.', '예산이 얼마나 남았나요? 다음 달 계획에 넣으려고요.', '담당자가 누구예요? 이름 좀 알려주세요.',
         '그 파일은 어디에 있어요? 공유 폴더에는 없더라고요.', '환불은 어떻게 처리하나요? 고객들이 자꾸 물어봐요.', '견적서는 왜 늦어졌나요? 어제도 전화가 왔어요.',
         '온보딩은 며칠 걸리나요? 대략만 말씀해 주세요.', '어떤 데이터베이스를 쓰세요? 그냥 궁금해서요.', '무슨 뜻이에요? 이 질문에 답해 주세요.',
         '월 요금이 얼마예요? 자세한 건 나중에 보내 주세요.'],
}
HEAR, WHERE = "Can you hear me? Today we'll talk about the roadmap.", 'Where did I put that? Oh, here it is.'
NOT = {
  'en': ["Right? That's what I thought.", "Okay? Let's move on to the next topic.", 'You know? It happens all the time.', HEAR,
         'Really? I had no idea about that.', 'How are you? Nice to meet you everyone.', 'Could you send that? Thank you.',
         "Shall we start? I'll share my screen.", "Isn't that obvious? Everyone knows it.", WHERE],
  'ko': ['그렇죠? 저도 그렇게 생각했어요.', '알겠죠? 그럼 다음으로 넘어가겠습니다.', '화면 잘 보이시나요? 오늘은 로드맵 얘기를 하겠습니다.',
         '진짜요? 전혀 몰랐어요.', '잘 지내셨어요? 만나서 반갑습니다.', '그것 좀 보내주시겠어요? 감사합니다.', '시작할까요? 제가 화면 공유하겠습니다.',
         '당연하지 않아요? 다들 아는 거잖아요.', '어디 뒀더라? 아 여기 있네요.', '이게 말이 돼요? 정말 답답하네요.'],
}


async def check_ai():
  sem = asyncio.Semaphore(10)
  errors = []

  async def final(t, lang):
    async with sem:
      f, e = await asyncio.gather(llm.detect_question_fast(t, language=lang), llm.translate_and_detect_question(t, language=lang, translate=False))
      if e.get('error'):
        errors.append(t)
      r = bool(e.get('is_question'))
      heard = e.get('formatted_original') or t
      o = await llm.question_still_open(heard) if not r and llm.question_head(heard) else False
      ok = r or (f if o is None else o)
      # 확인 호출만 따로 — 갈린 줄이 드물어 최종값만으로는 확인의 질을 못 본다
      return ok, r, await llm.question_still_open(t)

  async def group(name, by, limit, at_least):
    for lang, texts in by.items():
      res = await asyncio.gather(*[final(t, lang) for t in texts for _ in range(3)])
      got = sum(r[0] for r in res)
      ok = got >= limit[lang] if at_least else got <= limit[lang]
      miss = [f'{t} {sum(r[0] for r in res[i*3:i*3+3])}/3' for i, t in enumerate(texts) if sum(r[0] for r in res[i*3:i*3+3]) != (3 if at_least else 0)]
      check(f'{name} {lang}: 최종 {got}/30 (기준 {"≥" if at_least else "≤"}{limit[lang]}) · 정제만 {sum(r[1] for r in res)} · 확인 혼자 {sum(r[2] for r in res)}', ok, 'X')
      if miss:
        print('      ', ' | '.join(miss))
      if lang == 'en' and not at_least:
        hw = sum(r[0] for i, t in enumerate(texts) if t in (HEAR, WHERE) for r in res[i*3:i*3+3])
        check(f'소리 확인·혼잣말 {hw}/6 (기준 ≤1)', hw <= 1)

  await asyncio.gather(group('진짜 질문+뒷말', ASK, {'en': 28, 'ko': 29}, True), group('질문 아님+뒷말', NOT, {'en': 4, 'ko': 1}, False))
  rep = await asyncio.gather(*[final(SPLIT, 'en') for _ in range(30)])
  got = sum(r[0] for r in rep)
  check(f'신고 문장 {got}/30 (기준 ≥29) · 정제만 {sum(r[1] for r in rep)}', got >= 29)
  check('AI 오류 0', not errors, str(errors))


async def main():
  if '--ai' in sys.argv:
    await check_ai()
  else:
    check_form()
    await check_merge()
    print(f'  통과 {quiet_ok}건')
  print(f'실패 {fails}')

asyncio.run(main())
sys.exit(1 if fails else 0)
