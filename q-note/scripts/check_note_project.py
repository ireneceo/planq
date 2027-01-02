"""숨은 프로젝트 번호로 회의록·메모를 붙일 수 있나 (2027-01-02 · D172).
dev-backend/scripts/check-permission-gaps3.js 가 부른다 — 사람·프로젝트는 그쪽이 만든 1회용, 판정은 그쪽 서버의 내부 문.
DB 는 사본만 쓴다. 마지막 줄에 결과 JSON."""
import argparse, asyncio, json, os, shutil, sqlite3, sys, tempfile

ap = argparse.ArgumentParser()
ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
for k in ('biz', 'user', 'mine', 'open', 'hid', 'foreign'):
  ap.add_argument('--' + k, type=int, required=True)
A = ap.parse_args()
sys.path.insert(0, A.root)
HOME = '/opt/planq/q-note'
from dotenv import load_dotenv  # noqa: E402
load_dotenv(os.path.join(HOME, '.env'))
import services.database as D  # noqa: E402
TMP = os.path.join(tempfile.mkdtemp(prefix='noteproj-'), 'qnote.db')
_s, _d = sqlite3.connect(os.path.join(HOME, 'data/qnote.db')), sqlite3.connect(TMP)
_s.backup(_d); _s.close(); _d.close()
D.DB_PATH = TMP
import httpx  # noqa: E402
from main import app  # noqa: E402
import routers.sessions as RS  # noqa: E402
RS.DB_PATH = TMP
from middleware.auth import get_current_user  # noqa: E402
app.dependency_overrides[get_current_user] = lambda: {'user_id': A.user}
H = {'x-internal-api-key': os.environ['INTERNAL_API_KEY']}


def note(pid=None):
  c = sqlite3.connect(TMP)
  i = c.execute("INSERT INTO sessions (business_id, user_id, title, status, input_type, visibility, project_id) VALUES (?,?,'t','active','text','L1',?)", (A.biz, A.user, pid)).lastrowid
  c.commit(); c.close()
  return i


def say(r):
  try:
    d = r.json().get('detail') or r.json().get('message')
  except Exception:
    d = r.text[:80]
  return 'ok' if r.status_code < 300 else f'{r.status_code} {d}'


async def main():
  out = {}
  async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://t', timeout=60) as cl:
    for k, pid in (('mine', A.mine), ('hid', A.hid), ('none', 999999999), ('foreign', A.foreign)):
      o = {}
      o['create'] = say(await cl.post('/api/sessions', json={'business_id': A.biz, 'title': 't', 'input_type': 'text', 'capture_mode': 'text', 'project_id': pid}))
      o['update'] = say(await cl.put(f'/api/sessions/{note()}', json={'title': 'n', 'project_id': pid}))
      o['memo'] = say(await cl.post('/api/sessions/internal/create-memo', headers=H, json={'user_id': A.user, 'business_id': A.biz, 'title': 't', 'project_id': pid}))
      o['share'] = say(await cl.put(f'/api/sessions/{note()}/visibility', json={'visibility': 'L3', 'project_id': pid}))
      # 못 읽는 확장자로 보낸다 — 프로젝트 판정이 그보다 앞이라 통과하면 형식 거절이 온다(음성 처리·비용 0)
      u = say(await cl.post('/api/sessions/upload-audio', data={'business_id': A.biz, 'project_id': pid}, files={'file': ('a.exe', b'x')}))
      o['upload'] = 'pass' if 'unsupported format' in u else u
      out[k] = o
    out['same'] = {'update': say(await cl.put(f'/api/sessions/{note(A.hid)}', json={'title': 'n', 'project_id': A.hid})),
                   'share': say(await cl.put(f'/api/sessions/{note(A.hid)}/visibility', json={'visibility': 'L3', 'project_id': A.hid}))}
  shutil.rmtree(os.path.dirname(TMP), ignore_errors=True)
  print(json.dumps(out, ensure_ascii=False))

asyncio.run(main())
