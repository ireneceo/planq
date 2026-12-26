"""공개한 노트에서 «만든 사람만» 보는 것이 안 새는가 (2026-12-26 · D101 · services/note_privacy).

실제 라우트(ASGI)를 지나고 AI 는 가짜(받은 글만 적는다 — 비용 0). DB 는 사본만 쓴다.
  venv/bin/python scripts/check_note_privacy.py
  … --root <다른 q-note 폴더>     # 옛 코드로 돌리면 ❌ 가 나와야 한다(양성 대조)
"""
import argparse, asyncio, json, os, sqlite3, sys, tempfile

ap = argparse.ArgumentParser()
ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
A = ap.parse_args()
sys.path.insert(0, A.root)
HOME = '/opt/planq/q-note'
from dotenv import load_dotenv  # noqa: E402
load_dotenv(os.path.join(HOME, '.env'))
import services.database as D  # noqa: E402
TMP = os.path.join(tempfile.mkdtemp(prefix='notepriv-'), 'qnote.db')
_s, _d = sqlite3.connect(os.path.join(HOME, 'data/qnote.db')), sqlite3.connect(TMP)
_s.backup(_d); _s.close(); _d.close()
D.DB_PATH = TMP
import httpx  # noqa: E402
from main import app  # noqa: E402
import routers.sessions as RS, routers.llm as RL  # noqa: E402
RS.DB_PATH = RL.DB_PATH = TMP
from middleware.auth import get_current_user  # noqa: E402
from services import llm_service as L  # noqa: E402

OWNER, READER, WS = 900001, 900002, 6
who = {'id': OWNER}
app.dependency_overrides[get_current_user] = lambda: {'user_id': who['id']}


async def _member(user_id, business_id, *a, **k):
  return user_id in (OWNER, READER)


async def _projects(user_id, business_id):
  return []
RS.check_membership = _member
RS._get_user_project_ids = _projects
KEY = os.environ['INTERNAL_API_KEY'] = 'check-note-privacy'

fails = 0


def check(name, ok, detail=''):
  global fails
  print(f'{"✅" if ok else "❌"} {name}' + (f' — {str(detail)[:240]}' if detail != '' else ''), flush=True)
  fails += (not ok)

# 새면 안 되는 표지 — 응답 원문에 이 글자가 하나라도 있으면 샌 것이다(칸 이름을 몰라도 잡힌다)
SECRET = {'적은 글': 'ZQBRIEF', '붙인 글': 'ZQPASTE', '어휘': 'ZQVOCAB', '내 소개': 'ZQBIO', '자료 이름': 'ZQFILE', '등록 답': 'ZQREG', 'AI 답': 'ZQANS', '정리한 질문': 'ZQINTERP'}
OPEN = {'녹취': 'ZQTALK', '요약': 'ZQSUM', '참석자': 'ZQPEOPLE'}


def seed(vis, token=None, summary=True):
  c = sqlite3.connect(TMP)
  sid = c.execute(
    "INSERT INTO sessions (business_id, user_id, title, status, input_type, visibility, meeting_languages, brief, pasted_context, keywords, user_bio, participants, "
    "summary_full, summary_key_points, share_token) VALUES (?,?,?,'completed','voice',?,'[\"ko\"]',?,?,?,?,?,?,?,?)",
    (WS, OWNER, '공개 시험', vis, '원가 ZQBRIEF 삼백', 'ZQPASTE 참고', '["ZQVOCAB"]', 'ZQBIO', '[{"name":"ZQPEOPLE"}]',
     'ZQSUM 결론' if summary else None, '["ZQSUM"]' if summary else None, token)).lastrowid
  u = c.execute("INSERT INTO utterances (session_id, original_text, is_final, is_question) VALUES (?, 'ZQTALK 오픈은 언제인가요', 1, 1)", (sid,)).lastrowid
  c.execute("INSERT INTO documents (business_id, user_id, session_id, filename, original_filename, status) VALUES (?,?,?,'x.txt','ZQFILE.txt','indexed')", (WS, OWNER, sid))
  c.execute("INSERT INTO qa_pairs (session_id, source, question_text, answer_text) VALUES (?, 'custom', 'q', 'ZQREG')", (sid,))
  c.execute("INSERT INTO detected_questions (session_id, utterance_id, question_text, answer_text, answer_tier, question_interpreted, interpret_status) "
            "VALUES (?, ?, 'q', 'ZQANS', 'rag', 'ZQINTERP', 'ok')", (sid, u))
  c.commit(); c.close()
  return sid, u


def leaked(text):
  return [k for k, v in SECRET.items() if v in text]


seen = []


def fake_ai():
  class C: pass

  class F:
    async def create(self, **k):
      seen.append(json.dumps(k['messages'], ensure_ascii=False))
      r, c, m = C(), C(), C()
      m.content = json.dumps({'brief': '결론', 'key_points': ['가'], 'full_summary': '결론 나'}, ensure_ascii=False)
      c.message = m; c.finish_reason = 'stop'; r.choices = [c]; r.usage = None
      return r
  c = C(); c.chat = C(); c.chat.completions = F()
  L.get_client = lambda: c


async def main():
  async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://t', timeout=60) as cl:
    async def get(path, uid, **kw):
      who['id'] = uid
      return await cl.get('/api/sessions' + path, **kw)
    sid, utt = seed('L3')
    r = await get(f'/{sid}', OWNER)
    check('대조군 — 만든 사람 상세에는 다 있다', r.status_code == 200 and len(leaked(r.text)) == 7 and 'ZQREG' not in r.text, leaked(r.text))
    r = await get(f'/{sid}', READER)
    check('상세 — 열람자에게 0', r.status_code == 200 and not leaked(r.text), leaked(r.text) or r.status_code)
    check('상세 — 녹취·요약·참석자는 그대로', all(v in r.text for v in OPEN.values()), [k for k, v in OPEN.items() if v not in r.text])
    for scope in ('shared', 'all'):
      r = await get(f'?business_id={WS}&scope={scope}&limit=100', READER)
      check(f'목록 {scope} — 노트는 있고 새는 것 0', r.status_code == 200 and f'"id":{sid},' in r.text and not leaked(r.text), leaked(r.text) or r.status_code)
    for q, uid, want in (('ZQBRIEF', READER, False), ('ZQBRIEF', OWNER, True), ('공개 시험', READER, True)):
      r = await get('', uid, params={'business_id': WS, 'scope': 'all', 'q': q})
      check(f'목록 검색 «{q}» {"만든 사람" if uid == OWNER else "열람자"} → {"걸림" if want else "안 걸림"}', (f'"id":{sid},' in r.text) == want, r.json().get('pagination'))
    for path, name in ((f'/{sid}/qa-pairs', '등록 답 목록'), (f'/{sid}/utterances/{utt}/cached-answer', '저장된 AI 답')):
      a, b = await get(path, OWNER), await get(path, READER)
      check(f'{name} — 만든 사람 200 · 열람자 403', (a.status_code, b.status_code) == (200, 403) and not leaked(b.text), (a.status_code, b.status_code))
    # Cue 검색 — 요약이 없으면 옛 코드는 적은 글을 발췌로 줬다
    bare, _ = seed('L3', summary=False)
    H = {'x-internal-api-key': KEY}
    for uid, want in ((OWNER, True), (READER, False)):
      r = await cl.get('/api/sessions/internal/search', params={'business_id': WS, 'user_id': uid, 'q': 'ZQBRIEF', 'limit': 10}, headers=H)
      check(f'Cue 검색 «적은 글의 낱말» {"만든 사람 걸림" if want else "열람자 0건"}', r.status_code == 200 and bool(r.json()['data']) == want, len(r.json().get('data') or []))
      r = await cl.get('/api/sessions/internal/search', params={'business_id': WS, 'user_id': uid, 'q': 'ZQTALK', 'limit': 10}, headers=H)
      r2 = await cl.get('/api/sessions/internal/search', params={'business_id': WS, 'user_id': uid, 'q': '공개 시험', 'limit': 10}, headers=H)
      txt = r.text + r2.text
      hit = any(x['id'] == bare for x in r2.json()['data'])
      check(f'Cue 검색 발췌 {"만든 사람에게는 적은 글" if want else "열람자에게는 녹취만"}', hit and bool(leaked(txt)) == want, leaked(txt))
    for path, body in (('/internal/cue-context', {'session_id': sid, 'user_id': READER, 'business_id': WS, 'question': 'ZQBRIEF'}),):
      r = await cl.post('/api/sessions' + path, json=body, headers=H)
      check('Cue «보고 있는 노트» — 열람자에게 0', r.status_code == 200 and not leaked(r.text), leaked(r.text))
    r = await cl.get('/api/sessions/internal/read', params={'session_id': sid, 'user_id': READER, 'business_id': WS}, headers=H)
    check('AI 앱 노트 읽기 — 열람자에게 0', r.status_code == 200 and not leaked(r.text), leaked(r.text))
    # 공유 링크(로그인 없음)
    seed('L4', token='privtok')
    r = await cl.get('/api/sessions/public/by-token/privtok')
    check('공유 링크 — 0 · 녹취·요약은 그대로', r.status_code == 200 and not leaked(r.text) and all(v in r.text for v in OPEN.values()), leaked(r.text))
    # 요약·AI 요청의 재료 — 혼자 보는(L1) 노트여도 적은 글을 주지 않는다(나중에 공개될 수 있다)
    fake_ai(); who['id'] = OWNER
    mine, _ = seed('L1')
    T = '김대표: 오픈은 3월입니다.'
    for name, path, body in (
        ('요약 만들기', '/summary', {'session_id': mine, 'transcript': T}),
        ('요약 고치기', '/summary/revise', {'session_id': mine, 'target': 'full', 'instruction': '짧게', 'transcript': T, 'base_rev': None}),
        ('AI 요청', '/custom', {'session_id': mine, 'transcript': T, 'instruction': '메일로 써 줘'})):
      if body.get('base_rev', 1) is None:
        body['base_rev'] = sqlite3.connect(TMP).execute('SELECT summary_rev FROM sessions WHERE id=?', (mine,)).fetchone()[0]
      seen.clear()
      r = await cl.post('/api/llm' + path, json=body)
      sent = ' '.join(seen)
      check(f'{name} — AI 에게 준 글에 적은 글 0 · 참석자는 있음', r.status_code == 200 and seen and not leaked(sent) and 'ZQPEOPLE' in sent, leaked(sent) or r.status_code)
  print(f'실패 {fails}')
  os.remove(TMP)
  sys.exit(1 if fails else 0)

asyncio.run(main())
