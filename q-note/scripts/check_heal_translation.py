"""AI 가 끊겼다 돌아오면 녹음 중 빠진 번역이 저절로 채워지는가 — 한 언어·두 언어 회의 (AI 호출 0 · DB 사본에서만).

  cd /opt/planq/q-note && venv/bin/python scripts/check_heal_translation.py
"""
import asyncio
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
from services import retranslate  # noqa: E402

ai = {'down': True}


async def fake_translate(text, **_):
  if ai['down']:
    return {'formatted_original': text, 'translation': '', 'is_question': False, 'detected_language': 'error',
            'error': 'x', 'error_kind': 'ai_unavailable'}
  return {'formatted_original': text, 'translation': 'T:' + text, 'is_question': False, 'detected_language': 'en'}


live.translate_and_detect_question = fake_translate
retranslate.translate_and_detect_question = fake_translate


class Socket:
  def __init__(self):
    self.sent = []

  async def send_json(self, m):
    self.sent.append(m)


async def case(name, langs, fixed):
  ai['down'] = True
  db = sqlite3.connect(COPY)
  sid = db.execute("INSERT INTO sessions(business_id,user_id,title,meeting_languages,translate_enabled,translation_language) "
                   "VALUES(6,1,'t',?,1,'ko')", (langs,)).lastrowid
  ids = [db.execute("INSERT INTO utterances(session_id,original_text,original_language) VALUES(?,?,'en')",
                    (sid, f'line {i}')).lastrowid for i in range(4)]
  db.commit()
  ws = Socket()
  for n, uid in enumerate(ids):
    ai['down'] = n < 3
    await live._enrich_and_persist(sid, ws, uid, f'line {n}', None, None, ['en', 'ko'] if fixed else ['en'],
                                   session_language='en', translation_language='ko', fixed_language=fixed)
  await asyncio.sleep(0.5)
  filled = db.execute("SELECT COUNT(*) FROM utterances WHERE session_id=? AND translated_text != ''", (sid,)).fetchone()[0]
  shown = {m['utterance_id'] for m in ws.sent if m['type'] == 'enrichment' and not m.get('error')}
  ok = filled == 4 and shown == set(ids)
  print('PASS' if ok else 'FAIL', name, f'저장 {filled}/4 · 화면 {len(shown)}/4')
  return ok


async def main():
  a = await case('한 언어 회의', '["en"]', False)
  b = await case('두 언어 회의', '["en","ko"]', True)
  return 0 if a and b else 1

sys.exit(asyncio.run(main()))
