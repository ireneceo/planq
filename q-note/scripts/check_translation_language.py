"""번역이 고른 언어가 아닌 말로 오면 다시 번역하는가 (AI 호출 0 · DB 안 봄).

  cd /opt/planq/q-note && venv/bin/python scripts/check_translation_language.py
"""
import asyncio
import json
import os
import sys
from types import SimpleNamespace as NS

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from dotenv import load_dotenv  # noqa: E402
load_dotenv(os.path.join(ROOT, '.env'))
from services import llm_service as L  # noqa: E402

EN = 'Good morning, everyone. Today, we will review the project schedule and next steps.'
JA = '皆さん、おはようございます。本日はプロジェクトのスケジュールを確認します。'
KO = '여러분, 안녕하세요. 오늘은 프로젝트 일정과 다음 단계를 검토하겠습니다.'
queue, calls = [], [0]
bad = 0


async def create(**kw):
  calls[0] += 1
  v = queue.pop(0) if len(queue) > 1 else queue[0]
  if isinstance(v, Exception):
    raise v
  if kw.get('response_format'):
    v = json.dumps({'formatted_original': kw['messages'][-1]['content'], 'translation': v,
                    'is_question': False, 'detected_language': 'en'})
  return NS(choices=[NS(message=NS(content=v))])

L.get_client = lambda: NS(chat=NS(completions=NS(create=create)))


def check(name, ok, msg=''):
  global bad
  bad += not ok
  print('PASS' if ok else 'FAIL', name, msg)


async def single(src, *answers, to='ko'):
  queue[:] = answers
  calls[0] = 0
  return await L.translate_and_detect_question(src, language='en', translate_to=to), calls[0]


async def main():
  off = L.translation_off_target
  for tr, src, to, want in [
    (JA, EN, 'ko', 'sure'), ('大家早上好，今天我们', EN, 'ko', 'sure'), ('Доброе утро', EN, 'ko', 'sure'),
    (KO, EN, 'en', 'sure'), (KO, EN, 'en-US', 'sure'), ('皆さん、おはよう', EN, 'zh', 'sure'),
    ('Hello, I am Kim', 'Bonjour, je suis Kim', 'ko', 'maybe'), (EN, EN, 'ko', 'maybe'),
    (KO, EN, 'ko', None), (JA, EN, 'ja', None), ('大家早上好', EN, 'zh', None), ('OpenAI', 'OpenAI', 'ko', None),
    ('AWS Lambda', 'Lambda from AWS', 'ko', None), ('Lung teeth. Teeth.', 'Lung teeth. Teeth.', 'ko', None),
    ('20%', '20%', 'ko', None), ('ありがとう(감사합니다)라는 말은 이렇게 써요', 'x', 'ko', None),
    ('I was 고민 중이었어요 about the menu.', 'x', 'en', None), ('東京で会議', 'x', 'ja', None),
    ('Hello, everyone, nice day', KO, 'ko', None), ('', EN, 'ko', None), (JA, EN, None, None),
  ]:
    got = off(tr, src, to)
    check(f'판정 {to} «{tr[:18]}»', got == want, f'{got} (기대 {want})')

  r, n = await single(EN, JA, KO)
  check('일본어 → 다시 번역해 한국어', r['translation'] == KO and not r.get('error') and n == 2, f'호출 {n}')
  r, n = await single(EN, JA, JA, KO)
  check('두 번 일본어 → 세 번째 한국어', r['translation'] == KO and n == 3, f'호출 {n}')
  r, n = await single(EN, JA)
  check('계속 일본어 → 실패 표시 · 저장 안 함', bool(r.get('error')) and not r['translation'] and n == 3, f'호출 {n}')
  r, n = await single(EN, JA, RuntimeError('x'))
  check('다시 번역이 실패 → 실패 표시', bool(r.get('error')) and not r['translation'], f'호출 {n}')
  for src, tr in [(EN, KO), ('Lung teeth. Teeth.', 'Lung teeth. Teeth.'), ('OpenAI', 'OpenAI'), ('20%', '20%')]:
    r, n = await single(src, tr)
    check(f'정상은 다시 안 부름 «{tr[:12]}»', r['translation'] == tr and n == 1, f'호출 {n}')
  queue[:] = [JA]
  calls[0] = 0
  check('말하는 중 번역 — 일본어면 안 보임', await L.translate_interim(EN, 'ko') == '' and calls[0] == 1)
  queue[:] = [KO]
  check('말하는 중 번역 — 정상', await L.translate_interim(EN, 'ko') == KO)

  # 대조군 — 판정을 끄면 일본어가 그대로 나와야 한다(이 검사가 실제로 그 판정을 잰다)
  L.translation_off_target = lambda *_: None
  r, _ = await single(EN, JA, KO)
  L.translation_off_target = off
  check('대조군: 판정을 끄면 일본어 그대로', r['translation'] == JA)
  print('실패', bad)
  return 1 if bad else 0

sys.exit(asyncio.run(main()))
