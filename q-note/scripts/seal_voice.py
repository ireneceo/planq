"""목소리 지문 점검·잠그기·열쇠 바꾸기·되돌리기.  venv/bin/python scripts/seal_voice.py [check|apply|rotate|revert]
apply 는 단계가 read 면 하지 않는다(읽을 줄 아는 코드가 먼저 나가야 한다)."""
import os
import sqlite3
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from dotenv import load_dotenv  # noqa: E402
load_dotenv(os.path.join(ROOT, '.env'))
from services import sealed_blob as sb  # noqa: E402

MODE = sys.argv[1] if len(sys.argv) > 1 else 'check'
if MODE not in ('check', 'apply', 'rotate', 'revert'):
  sys.exit(__doc__)
if MODE == 'apply' and sb.stage() == 'read':
  print('[seal-voice] 아직 read 단계 — 잠그지 않음')
  sys.exit(0)
db = sqlite3.connect(os.path.join(ROOT, 'data', 'qnote.db'), timeout=30)
bad = 0
for t in sb.TABLES:
  key = 'id' if 'id' in [r[1] for r in db.execute(f'PRAGMA table_info({t})')] else 'rowid'
  n = {'sealed': 0, 'old_key': 0, 'plain': 0, 'fail': 0, 'written': 0}
  for rid, blob in db.execute(f'SELECT {key}, embedding FROM {t} WHERE embedding IS NOT NULL').fetchall():
    try:
      plain = sb.unseal(blob, t) if sb.is_sealed(blob) else bytes(blob)
      if len(plain) != sb.PLAIN_LEN:
        raise ValueError(f'{len(plain)} bytes')
    except Exception as e:  # noqa: BLE001
      n['fail'] += 1
      print(f'  ! {t}#{rid}: {type(e).__name__} {e}')
      continue
    sealed = sb.is_sealed(blob)
    old = sealed and sb.key_id(blob) != sb.current_key_id()
    n['old_key' if old else 'sealed' if sealed else 'plain'] += 1
    new = None
    if (MODE == 'apply' and not sealed) or (MODE == 'rotate' and old):
      new = sb.seal(plain, t, force=True)
    elif MODE == 'revert' and sealed:
      new = plain
    if new is not None:
      n['written'] += db.execute(f'UPDATE {t} SET embedding = ? WHERE {key} = ? AND embedding = ?', (new, rid, blob)).rowcount
  db.commit()
  print(f"- {t}: 잠김 {n['sealed']} · 옛 열쇠 {n['old_key']} · 평문 {n['plain']} · 못 풂 {n['fail']} · 고침 {n['written']}")
  bad += n['fail'] + (n['plain'] if MODE == 'check' and sb.stage() != 'read' else 0)
if MODE == 'apply':
  db.execute('VACUUM')   # 지운 자리(빈 페이지)에 옛 평문이 남지 않게
print('[seal-voice] 단계', sb.stage(), '· ⛔ 확인 필요' if bad else '· 이상 없음')
sys.exit(1 if bad else 0)
