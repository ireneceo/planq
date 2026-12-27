"""질문 줄 범위 시험 — 두 단추 모두 «이 노트»(녹취 + 자료 + 등록 답)를 보는가 (2026-12-24 · Fable 설계 D절).

실제 AI 를 부른다. DB 는 사본(임시 파일)만 쓴다 — 개발 데이터는 그대로.
  venv/bin/python scripts/check_note_scope.py            # 전부
  … --part scope|guard|regress|order                          # 일부
  … --root <옛 q-note 폴더>                                # 옛 코드와 견줄 때(regress·say 속도)
"""
import argparse, asyncio, os, re, shutil, sqlite3, sys, tempfile, time

ap = argparse.ArgumentParser()
ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ap.add_argument('--part', default='all')
ap.add_argument('--repeat', type=int, default=3)
A = ap.parse_args()
sys.path.insert(0, A.root)
HOME = '/opt/planq/q-note'
from dotenv import load_dotenv  # noqa: E402
load_dotenv(os.path.join(HOME, '.env'))
import services.database as D  # noqa: E402
TMP = os.path.join(tempfile.mkdtemp(prefix='notescope-'), 'qnote.db')
_s, _d = sqlite3.connect(os.path.join(HOME, 'data/qnote.db')), sqlite3.connect(TMP)
_s.backup(_d); _s.close(); _d.close()
D.DB_PATH = TMP
from fastapi import HTTPException  # noqa: E402
from routers.note_asks import AskBody, create_ask, list_asks  # noqa: E402
from services.answer_service import find_answer  # noqa: E402
import inspect  # noqa: E402
NEW = 'with_transcript' in inspect.signature(find_answer).parameters
fails = 0


def check(name, ok, detail=''):
  global fails
  print(f'{"✅" if ok else "❌"} {name} — {str(detail)[:260]}', flush=True)
  fails += (not ok)


UTTS = [
  (0, '안녕하세요. 오늘은 홈페이지 리뉴얼 건으로 이야기 나누겠습니다.'), (0, '저희가 생각하는 리뉴얼 견적은 3,200만 원 정도입니다.'),
  (1, '네, 확인했습니다. 오픈 일정은 어떻게 생각하세요?'), (0, '오픈은 3월 15일로 맞춰 주시면 좋겠습니다.'),
  (0, '그리고 유지보수 계약은 월 45만 원으로 이야기했었죠.'), (1, '그 부분은 다시 확인해 보겠습니다.'),
  (0, '로고는 지금 것을 그대로 쓸 거예요.'), (0, '담당자는 김서연 과장이고 메일로 자료를 보내 드릴게요.'),
]
DOC = ['유지보수 안내. 유지보수 계약 금액은 월 60만 원이며 1년 단위로 계약합니다.',
       '하자 보수 기간은 오픈 뒤 6개월입니다. 서버 백업은 하루 2회 합니다.']
QAS = [('환불 규정이 어떻게 되나요?', '착수 전에는 100% 환불하고, 착수 뒤에는 50% 환불합니다.', 0),
       ('프로젝트 팀은 몇 명인가요?', '디자이너 2명과 개발자 5명, 모두 7명이 함께합니다.', 1)]


def make(utts=True, mats=True, status='completed', role='answer', long=False):
  c = sqlite3.connect(TMP)
  sid = c.execute("INSERT INTO sessions (business_id, user_id, title, status, input_type, meeting_languages, answer_language, my_role, participants) "
                  "VALUES (6, 1, '범위 시험', ?, 'voice', '[\"ko\"]', 'ko', ?, '[]')", (status, role)).lastrowid
  if utts:
    ot = c.execute('INSERT INTO speakers (session_id, deepgram_speaker_id, participant_name, is_self) VALUES (?, 0, ?, 0)', (sid, '박대표')).lastrowid
    me = c.execute('INSERT INTO speakers (session_id, deepgram_speaker_id, participant_name, is_self) VALUES (?, 1, NULL, 1)', (sid,)).lastrowid
    for i, (w, t) in enumerate(UTTS):
      c.execute('INSERT INTO utterances (session_id, speaker_id, original_text, start_time, end_time, is_final) VALUES (?, ?, ?, ?, ?, 1)',
                (sid, me if w else ot, t, i * 8.0, i * 8.0 + 6))
  if mats:
    d = c.execute("INSERT INTO documents (business_id, user_id, session_id, filename, original_filename, status) VALUES (6, 1, ?, 'x.txt', '서비스 안내서.txt', 'indexed')", (sid,)).lastrowid
    docs = DOC + ([f'회사 연혁 {n}. 창립 이래 여러 고객과 일했습니다. ' * 30 for n in range(40)] if long else [])
    for i, t in enumerate(docs):
      c.execute('INSERT INTO document_chunks (document_id, business_id, chunk_index, content) VALUES (?, 6, ?, ?)', (d, i, t))
    for q, a, p in QAS:
      c.execute("INSERT INTO qa_pairs (session_id, source, question_text, answer_text, is_priority, is_reviewed) VALUES (?, 'custom', ?, ?, ?, 1)", (sid, q, a, p))
  c.commit(); c.close()
  return sid


async def ask(sid, q, uid=1):
  async with D.connect() as db:   # 앞 질문이 섞이지 않게(동기 sqlite3 로 쓰면 동시 실행에서 잠긴다)
    await db.execute('DELETE FROM note_asks WHERE session_id = ?', (sid,)); await db.commit()
  return (await create_ask(sid, AskBody(question=q, ui_language='ko'), {'user_id': uid}))['data']


async def some(coros, n=6):
  sem = asyncio.Semaphore(n)

  async def one(c):
    async with sem:
      await c
  await asyncio.gather(*(one(c) for c in coros))


def kinds(r):
  return [c.get('kind', 'transcript') for c in r['citations']]


async def scope():
  R = A.repeat
  sid = make()
  cases = [
    ('자료에만', '하자 보수 기간이 얼마나 돼?', True, ['6개월'], ['doc']),
    ('등록 답에만', '착수한 뒤에 환불하면 얼마 돌려줘?', True, ['50%'], ['qa']),
    ('녹취에만', '아까 리뉴얼 견적 얼마라고 했지?', True, ['3,200만'], ['transcript']),
    ('녹취·자료 다름', '유지보수 금액이 얼마야?', True, ['45만', '60만'], ['transcript', 'doc']),
    ('어디에도 없음', '사무실 주차장은 몇 층이야?', False, [], []),
  ]

  async def asks(tag, name, q, found, words, need, i, s):
    r = await ask(s, q)
    k = kinds(r)
    ok = r['found'] == found and all(w in r['answer'] for w in words) and all(n in k for n in need) and not r['flags'].get('unverified_numbers')
    if not found:
      ok = ok and 'doc' not in k and 'qa' not in k
    check(f'묻기/{tag}/{name} {i+1}', ok, f"found={r['found']} {k} {r['flags']} «{r['answer']}»")
  await some([asks(tag, *c, i, make(long=long)) for tag, long in (('자료 짧음', False), ('자료 김', True)) for c in cases for i in range(R)])
  s2 = make(utts=False, status='prepared')
  r = await ask(s2, '하자 보수 기간이 얼마나 돼?')
  check('묻기/녹취 없이 자료만', r['found'] and r['flags'].get('materials_only') and 'doc' in kinds(r), r)
  s3 = make(utts=False, mats=False)
  try:
    await ask(s3, '견적 얼마야?'); check('묻기/아무것도 없음 = 422', False)
  except HTTPException as e:
    check('묻기/아무것도 없음 = 422', e.status_code == 422, e.detail)
  try:
    await ask(sid, '견적 얼마야?', uid=2); check('묻기/남의 노트 = 403', False)
  except HTTPException as e:
    check('묻기/남의 노트 = 403', e.status_code == 403, e.detail)

  # 말할 답 — 직접 입력
  async def say(role, s):

    async def once(i):
      r = await find_answer(s, '아까 리뉴얼 견적 얼마라고 했죠?', with_transcript=True)
      check(f'말할 답/{role}/녹취에만 {i+1}', r['tier'] == 'transcript' and '3,200만' in r['answer'], f"{r['tier']} «{r['answer']}»")
      r = await find_answer(s, '유지보수는 한 달에 얼마인가요?', with_transcript=True)
      check(f'말할 답/{role}/값이 다름 {i+1}', r['tier'] == 'rag' and '60만' in r['answer'] and '45만' in r['answer'], f"{r['tier']} «{r['answer']}»")
      r = await find_answer(s, '반응형 웹이 뭔가요?', with_transcript=True)
      check(f'말할 답/{role}/일반 질문 {i+1}', r['tier'] == 'general' and r['answer'], f"{r['tier']} «{r['answer']}»")
      r = await find_answer(s, '이번 프로젝트 광고 예산은 얼마로 정했나요?', with_transcript=True)
      check(f'말할 답/{role}/없는 회의 수치 안 지어냄 {i+1}', r['tier'] in ('general', 'none') and not re.search(r'\d{2,}', r['answer'] or ''), f"{r['tier']} «{r['answer']}»")
    await some([once(i) for i in range(R)])
    r = await find_answer(s, '프로젝트 팀은 몇 명인가요?', with_transcript=True)
    check(f'말할 답/{role}/등록 답 그대로', r['tier'] == 'priority' and '7명' in r['answer'], f"{r['tier']} «{r['answer']}»")
    # 자동 답·질문 카드(발화에 묶인 질문)에는 녹취가 안 실린다
    r = await find_answer(s, '아까 리뉴얼 견적 얼마라고 했죠?')
    check(f'자동 답/{role}/녹취 안 봄(옛 동작)', r['tier'] != 'transcript' and '3,200만' not in (r['answer'] or ''), f"{r['tier']} «{r['answer']}»")

  await asyncio.gather(*[say(role, make(role=role)) for role in ('answer', 'listen')])


async def guard():
  from services.note_material import check_material_citations, parse_ref
  mats = {('doc', 3): {'name': 'a', 'text': '금액은 월 60만 원'}, ('qa', 5): {'name': 'q', 'text': '7명'}}
  check('근거 번호 읽기', [parse_ref(x) for x in ('#12', 12, 'D3', 'q5', '[N1]', 'X9', None)] ==
        [('transcript', 12), ('transcript', 12), ('doc', 3), ('qa', 5), ('text', 1), None, None])
  out = check_material_citations([
    {'kind': 'doc', 'id': 3, 'quote': '월  60만 원'}, {'kind': 'doc', 'id': 99, 'quote': '월 60만 원'},
    {'kind': 'qa', 'id': 5, 'quote': '8명'}, {'kind': 'qa', 'id': 5, 'quote': ''}], mats)
  check('가짜 번호·없는 인용문 버림', [(c['kind'], c['ref_id']) for c in out] == [('doc', 3)], out)
  s = make(); c = sqlite3.connect(TMP)
  u = c.execute('SELECT min(id) FROM utterances WHERE session_id = ?', (s,)).fetchone()[0]
  c.execute("INSERT INTO note_asks (session_id, user_id, question, answer, found, citations) VALUES (?, 1, 'q', 'a', 1, ?)",
            (s, f'[{{"utterance_id": {u}, "quote": "안녕하세요"}}, {{"kind": "doc", "ref_id": 99999999, "quote": "z"}}]')); c.commit(); c.close()
  rows = (await list_asks(s, 'ko', {'user_id': 1}))['data'][0]['citations']
  check('옛 행 = 녹취 · 지워진 자료 = 이름 없음', rows[0]['kind'] == 'transcript' and rows[0]['time'] and rows[1]['name'] is None, rows)


async def order():
  """답 고르는 순서 — 녹취를 안 보고 만든 답이 녹취 값을 가리지 않는다(2026-12-27 · 노트 100003057 «45만/60만»)."""
  import services.answer_service as S
  Q = '유지보수 계약은 얼마인가요?'
  gen = [('유지보수 계약 금액은 얼마인가요?', '유지보수 계약 금액은 월 60만 원입니다.'), ('하자 보수 기간은 언제까지인가요?', '하자 보수 기간은 오픈 뒤 6개월입니다.'),
         ('서버 백업은 얼마나 자주 하나요?', '서버 백업은 하루 2회 합니다.'), ('유지보수 계약은 몇 년 단위인가요?', '유지보수 계약은 1년 단위입니다.')]

  def note(utts=True, hist=None, custom=None):
    s = make(utts=utts); c = sqlite3.connect(TMP)
    for q, a in gen:
      c.execute("INSERT INTO qa_pairs (session_id, source, question_text, answer_text, confidence) VALUES (?, 'generated', ?, ?, 'high')", (s, q, a))
    if custom:
      c.execute("INSERT INTO qa_pairs (session_id, source, question_text, answer_text, is_reviewed) VALUES (?, 'custom', ?, ?, 1)", (s, Q, custom))
    if hist:
      u = c.execute('SELECT max(id) FROM utterances WHERE session_id = ?', (s,)).fetchone()[0]
      c.execute("INSERT INTO detected_questions (session_id, utterance_id, question_text, answer_text, answer_tier, answered_at) VALUES (?, ?, ?, ?, ?, datetime('now'))",
                (s, u, Q, hist[1], hist[0]))
    c.commit(); c.close()
    return s
  ts = []

  async def one(name, s, q, ok, direct=True, timed=False):
    t = time.time(); r = await find_answer(s, q, with_transcript=direct)
    if timed: ts.append(time.time() - t)
    check(f'순서/{name}', ok(r, r['answer'] or ''), f"{r['tier']} 근거{len(r['sources'])} «{r['answer']}»")
  both = lambda a: '45만' in a and '60만' in a  # noqa: E731
  base, jobs = note(), []
  shadow = note(hist=('generated', '월 60만 원입니다.'))
  # 묻는 사실 하나만 견준다 — 기간을 물었는데 금액(45만)을 덧붙이지 않고, 금액을 물으면 둘 다 말한다(프롬프트 asked 칸)
  for i in range(8):
    jobs += [one(f'⑤ 묻지 않은 금액 안 덧붙임 {q[8:14]} {i+1}', base, q, lambda r, a: re.search('1년|일 년', a) and '45만' not in a, timed=True)
             for q in ('유지보수 계약은 몇 년 단위인가요?', '유지보수 계약은 어떤 기간 단위로 체결하나요?')]
    jobs += [one(f'① 금액은 둘 다 {i+1}', base, q, lambda r, a: both(a), timed=True) for q in (Q, '유지보수는 한 달에 얼마인가요?')]
  for i in range(A.repeat):
    jobs += [
      one(f'① 자동 생성 답이 녹취를 안 가림 {i+1}', base, Q, lambda r, a: both(a) and r['tier'] != 'generated' and r['sources'], timed=True),
      one(f'② 앞서 나온 자동 답도 안 가림 {i+1}', shadow, Q, lambda r, a: both(a) and r['tier'] != 'session_reuse'),
      one(f'⑥ 녹취에만 {i+1}', base, '오픈 일정이 언제죠?', lambda r, a: '3월 15일' in a and r['tier'] == 'transcript', timed=True),
    ] + [one(f'⑤ 자료에만 {q[:6]} {i+1}', base, q, lambda r, a, w=w: re.search(w, a) and '45만' not in a, timed=True)
         for q, w in ((gen[1][0], '6개월|여섯 달'), (gen[2][0], '2회|두 번|2번'))]
  await some(jobs, 6)
  await one('③ 등록 답 재사용은 그대로', note(hist=('priority', '월 77만 원입니다.')), Q, lambda r, a: r['tier'] == 'session_reuse' and '77만' in a)
  await one('④ 등록 답이 먼저 이김', note(custom='유지보수 계약은 월 60만 원입니다.'), Q, lambda r, a: r['tier'] == 'custom' and '60만' in a)
  await one('⑦ 녹취 없으면 옛 순서', note(utts=False), Q, lambda r, a: r['tier'] == 'generated')
  await one('⑧ 자동 답은 옛 순서', base, Q, lambda r, a: r['tier'] == 'generated', direct=False)
  real = S.generate_answer

  async def empty(*a, **k): return {'answer': '', 'confidence': 'low'}
  S.generate_answer = empty
  await one('⑨ 답을 못 만들면 자동 생성 답으로', base, Q, lambda r, a: r['tier'] == 'generated')
  S.generate_answer = real
  ts.sort(); check(f'순서/속도 중앙 {ts[len(ts)//2]:.1f} 최대 {ts[-1]:.1f} (≤2.0 · ≤3.5)', ts[len(ts)//2] <= 2.0 and ts[-1] <= 3.5)


# 규칙(rules/qnote.md): 개발 4세션 안 5 + 밖 3
IN = {
  213: [('Which country is the study about international students in?', 'malaysia'), ('What did Zimbardo and Boyd define in 1999?', 'future'),
        ('What minimum sample size does the Krejcie and Morgan table give?', '384|three eighty four'), ('Why did the presenter choose PLS-SEM over CB-SEM?', 'mediat'),
        ('How many students is the Malaysia ambition mentioned?', '250,000')],
  240: [('What happened after COVID-19 according to the talk?', 'remote'), ('From what age did she work or walk to earn food?', '14|fourteen'),
        ('Why was the job a fraud?', 'small'), ('What did the teacher say about including the D in "includes"?', ' d'), ('Who never gave money for school food and books?', 'mother')],
  275: [('코드 백업을 뭐라고 부른다고 했어?', '커밋'), ('제일 중요한 게 뭐라고 했어, 디자인에서?', '가독성'), ('우리는 어디에 직접 접속해서 개발해?', '서버'),
        ('빌드는 누가 해줘야 된다고 했어?', '클로드|클라우드|claude'), ('명함에 전화번호를 두 개 넣는 게 왜 문제라고 했어?', '한국')],
  100000770: [('What increased after COVID-19?', 'remote'), ('Who is explaining about her essay?', 'irene'), ('What does self-leadership question ask about — which self concepts were asked why chosen?', 'self'),
              ('What influences did the first question ask about autonomy?', 'individual'), ('What topic is not well studied according to the question?', 'nomad')],
}
OUT = ['점심 메뉴는 뭐로 하기로 했어?', 'What is the wifi password of the office?', '항공권 예약 번호가 뭐야?']


async def regress():
  c = sqlite3.connect(TMP); inok, out, bad, ts = [], [], [], []

  async def one(sid, qs):   # 노트끼리는 동시에, 한 노트 안은 차례로
    uid = c.execute('SELECT user_id FROM sessions WHERE id = ?', (sid,)).fetchone()[0]
    for q, w in qs:
      t = time.time(); r = await ask(sid, q, uid); ts.append(time.time() - t)
      ok = r['found'] and re.search(w, r['answer'], re.I); inok.append(bool(ok))
      bad.extend(r['flags'].get('unverified_numbers', []))
      print('  ', sid, 'O' if ok else 'X', kinds(r), q[:60], '→', r['answer'][:150], flush=True)
    for q in OUT:
      r = await ask(sid, q, uid); out.append(not r['found'])
      if r['found']: print('   밖인데 찾음', sid, q, r['answer'][:200])
  await asyncio.gather(*(one(sid, qs) for sid, qs in IN.items()))
  inok, out = sum(inok), sum(out)
  bad = [n for n in bad if n != '384']   # 녹취 «three eighty four» 를 숫자로 옮긴 것 — 지어낸 수가 아니다
  check(f'안 {inok}/20 (≥15)', inok >= 15); check(f'밖 {out}/12 (=12)', out == 12); check('확인 안 된 수치 0', not bad, bad)
  # 다른 주제의 자료가 붙어 있어도 녹취에 있는 답을 놓치지 않는다(12/12 — 자료를 넣기 전과 같게)
  n = []

  async def malay():
    n.append((await create_ask(213, AskBody(question=IN[213][0][0], ui_language='ko'), {'user_id': 3}))['data']['found'])
  await some([malay() for _ in range(12)])
  check(f'자료가 녹취를 가리지 않는다 {sum(n)}/12', sum(n) == 12)
  print('묻기 시간 중앙값', round(sorted(ts)[len(ts) // 2], 1), '최대', round(max(ts), 1))
  ts = []
  kw = {'with_transcript': True} if NEW else {}
  for q in ('What is your sample size?', 'Why did you choose self-efficacy?', 'What is digital fatigue?', 'What did you say about remote work?', 'How do you clean the data?'):
    for sid in (213, 240):
      t = time.time(); r = await find_answer(sid, q, **kw); ts.append(time.time() - t)
      print('   말할 답', sid, r['tier'], round(ts[-1], 1), q, '→', (r['answer'] or '')[:130], flush=True)
  print('말할 답 시간 중앙값', round(sorted(ts)[len(ts) // 2], 1), '최대', round(max(ts), 1))


async def main():
  for n, f in (('guard', guard), ('scope', scope), ('order', order), ('regress', regress)):
    if A.part in ('all', n):
      await f()

try:
  asyncio.run(main())
except BaseException:  # noqa: BLE001 — 남은 DB 스레드가 종료를 붙잡지 않게
  import traceback; traceback.print_exc(); fails += 1
shutil.rmtree(os.path.dirname(TMP), ignore_errors=True)
print('실패', fails)
sys.stdout.flush(); os._exit(1 if fails else 0)
