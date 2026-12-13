"""병합기(services/stt_merge.py) 규칙 시험 — 네트워크 없음. 실행: venv/bin/python scripts/check_stt_merge.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from services.stt_merge import Merger, Word, script_matches  # noqa: E402

fails = 0
def check(name, cond, detail=''):
  global fails
  print(f'{"✅" if cond else "❌"} {name}{"" if cond else " — " + str(detail)}')
  fails += (not cond)

def W(text, s, e, c): return Word(text, s, e, c)
def texts(frags): return [(f.lang, f.text) for f in frags]

# 1) 한쪽만 단어 → 둘 다 살림, 시간 순
m = Merger(['ko', 'en'])
m.feed('ko', 0, 3, [W('안녕하세요', 0.1, 1.0, 0.99)], now=3)
m.feed('en', 0, 3, [], now=3.1)                     # en 은 같은 구간을 비워서 확정(워터마크)
m.feed('en', 3, 6, [W('Thanks.', 3.2, 3.8, 0.97)], now=6)
m.feed('ko', 3, 6, [], now=6.1)
out = m.ready(6.2)
check('한쪽만 단어 = 둘 다 시간 순', texts(out) == [('ko', '안녕하세요'), ('en', 'Thanks.')], texts(out))

# 2) 워터마크 전에는 보류, HOLD 지나면 판정
m = Merger(['ko', 'en'])
m.feed('ko', 0, 2, [W('네', 0.5, 0.9, 0.9)], now=2.0)
check('다른 스트림 워터마크 전 = 보류', m.ready(2.1) == [])
check('1.2초 지나면 판정', texts(m.ready(3.3)) == [('ko', '네')])

# 3) 충돌 → 신뢰도 높은 쪽, 진 쪽은 겹친 단어만 버림
m = Merger(['ko', 'en'])
m.feed('ko', 8, 10, [W('Thanks.', 8.3, 8.9, 0.78), W('네', 9.5, 9.9, 0.95)], now=10)
m.feed('en', 8, 10, [W('Thanks.', 8.3, 8.9, 0.96)], now=10.1)
out = m.ready(10.2)
check('충돌 = 신뢰도 높은 en 이김 + ko 의 안 겹친 «네» 는 남음',
      sorted(texts(out)) == sorted([('en', 'Thanks.'), ('ko', '네')]), texts(out))
check('진 단어 기록(본문 없음)', m.dropped and 'text' not in m.dropped[0] and m.dropped[0]['lang'] == 'ko', m.dropped)

# 4) 동률 → 글자가 스트림 언어와 안 맞는 쪽이 짐
m = Merger(['ko', 'en'])
m.feed('ko', 0, 2, [W('Okay', 0.2, 0.8, 0.90)], now=2)
m.feed('en', 0, 2, [W('Okay', 0.2, 0.8, 0.92)], now=2)
check('동률(차<0.05) = 글자 안 맞는 ko 가 짐', texts(m.ready(2.1)) == [('en', 'Okay')])

# 5) 동률·글자 판단 불가 → 직전 확정 언어
m = Merger(['ko', 'en'])
m.feed('en', 0, 1, [W('Right', 0.1, 0.6, 0.99)], now=1); m.feed('ko', 0, 1, [], now=1)
m.ready(1.1)
m.feed('ko', 1, 3, [W('15', 1.2, 1.8, 0.90)], now=3); m.feed('en', 1, 3, [W('15', 1.2, 1.8, 0.91)], now=3)
check('동률·숫자만 = 직전 언어(en)', texts(m.ready(3.1)) == [('en', '15')])

# 6) 겹침 0.3초 미만 = 충돌 아님
m = Merger(['ko', 'en'])
m.feed('ko', 0, 2, [W('네', 0.0, 1.0, 0.9)], now=2); m.feed('en', 0, 2, [W('So', 0.85, 1.5, 0.9)], now=2)
check('겹침 0.15초 = 둘 다 살림', len(m.ready(2.1)) == 2)

# 7) 재연결 중 스트림은 기다리지 않음
m = Merger(['ko', 'en']); m.set_alive('en', False)
m.feed('ko', 0, 2, [W('네', 0.5, 0.9, 0.9)], now=2)
check('죽은 스트림은 안 기다림', texts(m.ready(2.0)) == [('ko', '네')])

# 8) flush 는 남은 것 전부
m = Merger(['ko', 'en']); m.feed('ko', 0, 2, [W('끝', 0.5, 0.9, 0.9)], now=2)
check('flush', texts(m.flush()) == [('ko', '끝')])

# 9) 글자 판정
check('script ko', script_matches('ko', '안녕') is True and script_matches('ko', 'Thanks') is False)
check('script en', script_matches('en', 'Thanks') is True and script_matches('en', '안녕') is False and script_matches('en', '15') is None)

# 10) 짧은 맞장구 — 0.3초 못 넘게 겹쳐도 짧은 쪽 절반 이상 겹치면 한 언어만 (2026-12-13 «Ne.»+«네.» 실측)
m = Merger(['ko', 'en'])
m.feed('en', 11.5, 12.5, [W('Ne.', 11.93, 12.33, 0.55)], now=12.5)
m.feed('ko', 11.5, 12.5, [W('네.', 12.09, 12.41, 0.93)], now=12.5)
check('짧은 맞장구 겹침 = 한 언어만', texts(m.ready(12.6)) == [('ko', '네.')], texts(m.ready(12.6)))
# 10-b) 대조: 살짝 닿기만 한 짧은 두 말(겹침 < 짧은 쪽 절반)은 둘 다 산다
m = Merger(['ko', 'en'])
m.feed('en', 0, 2, [W('Okay.', 0.5, 0.9, 0.95)], now=2)
m.feed('ko', 0, 2, [W('네.', 0.8, 1.2, 0.93)], now=2)
check('살짝 닿은 짧은 두 말 = 둘 다', sorted(texts(m.ready(2.1))) == sorted([('en', 'Okay.'), ('ko', '네.')]))
# 10-c) 대조: 긴 조각끼리 0.2초 겹침은 종전대로 충돌 아님
m = Merger(['ko', 'en'])
m.feed('en', 0, 4, [W('Sounds', 0.5, 1.0, 0.95), W('good.', 1.0, 1.6, 0.95)], now=4)
m.feed('ko', 0, 4, [W('네', 1.4, 2.2, 0.9), W('좋아요', 2.2, 3.0, 0.9)], now=4)
check('긴 조각 0.2초 겹침 = 둘 다', len(m.ready(4.1)) == 2)

# 11) 한 스트림이 HOLD 넘게 늦음 — 먼저 나간 조각과 같은 소리인 늦은 조각 (2026-12-13 동시 2건 실측 «Sounds good.»+«좋네요.»)
m = Merger(['ko', 'en'])
m.feed('en', 178, 180, [W('Sounds', 178.85, 179.2, 0.97), W('good.', 179.2, 179.73, 0.97)], now=180)
first = m.ready(181.3)                                # ko 가 1.2초 넘게 안 옴 → en 혼자 나감
m.feed('ko', 178, 180, [W('좋네요.', 178.85, 179.81, 0.62)], now=182)
late = m.ready(182.1)
check('늦은 조각이 지면 버림(이중 기록 없음)', texts(first) == [('en', 'Sounds good.')] and late == [], (texts(first), texts(late)))
check('늦게 진 것도 기록', any(d.get('late') for d in m.dropped), m.dropped)
# 11-b) 늦은 조각이 이기면 둘 다 남김(진짜 말을 잃지 않음)
m = Merger(['ko', 'en'])
m.feed('en', 0, 2, [W('Ne.', 0.5, 1.2, 0.40)], now=2); m.ready(3.3)
m.feed('ko', 0, 2, [W('네', 0.5, 1.2, 0.95)], now=4)
check('늦은 조각이 이기면 남김', texts(m.ready(4.1)) == [('ko', '네')])
# 11-c) 늦었지만 겹치지 않는 조각은 그대로
m = Merger(['ko', 'en'])
m.feed('en', 0, 2, [W('Thanks.', 0.5, 1.0, 0.97)], now=2); m.ready(3.3)
m.feed('ko', 0, 3, [W('네', 2.0, 2.4, 0.6)], now=4)
check('늦었어도 안 겹치면 남김', texts(m.ready(5.3)) == [('ko', '네')])
# 11-d) 오래된 기억은 버린다(15초)
m = Merger(['ko', 'en'])
for t in range(0, 40, 2):
  m.feed('en', t, t + 2, [W('a', t + 0.5, t + 1.0, 0.9)], now=t + 2); m.ready(t + 3.3)
check('최근 15초만 기억', min(f.end for f in m.recent) >= 39.0 - 15 - 2, [f.end for f in m.recent][:3])

# 양성 대조군: 신뢰도 비교를 뒤집으면 3) 이 실패해야 한다
import services.stt_merge as sm
orig = sm._avg_conf
sm._avg_conf = lambda ws: -orig(ws)
m = Merger(['ko', 'en'])
m.feed('ko', 8, 10, [W('Thanks.', 8.3, 8.9, 0.78)], now=10); m.feed('en', 8, 10, [W('Thanks.', 8.3, 8.9, 0.96)], now=10)
check('대조군: 규칙 뒤집으면 결과도 뒤집힘', texts(m.ready(10.2)) == [('ko', 'Thanks.')])
sm._avg_conf = orig

print(f'{"통과" if not fails else f"실패 {fails}"}')
sys.exit(1 if fails else 0)
