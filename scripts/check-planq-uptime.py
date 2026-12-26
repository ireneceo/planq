#!/usr/bin/env python3
"""운영(planq.kr)이 밖에서 응답하는지 1분마다 잰다 — 개발 서버에서 돈다 (2026-12-26 · docs/ENTERPRISE_SALES_KIT.md D-1)

  check-planq-uptime.py --notify         한 번 잰다(crontab 1분). 3번 잇달아 실패하면 상황판 맨 위에 올린다
  check-planq-uptime.py --report 2026-12 그 달의 멈춘 분·가동률(재지 못한 분은 따로 적는다 — 가동으로 세지 않는다)

읽기 요청 두 개(첫 화면 · /api/health)뿐 — 운영에 아무것도 쓰지 않는다. 첫 화면은 웹 서버, health 는 뒤쪽 프로그램까지 본다.
실패했을 때 바깥 다른 곳도 안 열리면 «개발 서버 쪽 인터넷 문제» 로 적고 운영 탓으로 세지 않는다.
상황판 줄은 30분 뒤 저절로 사라지고, 계속 멈춰 있으면 20분마다 다시 올린다 — 회복되면 따로 내릴 것이 없다.
기록 logs/uptime/YYYY-MM.jsonl(한 줄 = 한 번: t 시각 · ok 1/0/null · 응답 코드 · 걸린 ms). 인증서가 14일 아래로 남아도 올린다.
"""
import argparse
import calendar
import datetime as dt
import fcntl
import json
import os
import socket
import ssl
import sys
import time
import urllib.error
import urllib.request

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.environ.get('PLANQ_UP_BASE', 'https://planq.kr')
DIR = os.environ.get('PLANQ_UP_DIR', f'{REPO}/logs/uptime')
BOARD = os.environ.get('PLANQ_BK_BOARD', 'http://127.0.0.1:8800/api/asks')
CONTROL = os.environ.get('PLANQ_UP_CONTROL', 'https://www.gstatic.com/generate_204')
TEST = BASE != 'https://planq.kr'   # 다른 주소로 재는 것은 시험이다
FAILS, REPEAT_MIN, CERT_DAYS, TIMEOUT = 3, 20, 14, 10
UTC = dt.timezone.utc


def get(url):
    t = time.time()
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'uptime-check', 'Cache-Control': 'no-cache'})
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            body = r.read(4096)
            code = r.status
    except urllib.error.HTTPError as e:
        code, body = e.code, b''
    except Exception as e:
        code, body = type(getattr(e, 'reason', e)).__name__, b''
    return code, body, round((time.time() - t) * 1000)


def measure():
    c1, _, m1 = get(f'{BASE}/')
    c2, b2, m2 = get(f'{BASE}/api/health')
    ok = 1 if c1 == 200 and c2 == 200 and b'"ok"' in b2 else 0
    if not ok and get(CONTROL)[0] not in (200, 204):
        ok = None
    return {'t': int(time.time()), 'ok': ok, 'web': c1, 'web_ms': m1, 'api': c2, 'api_ms': m2}


def cert_days():
    host = BASE.split('//')[1].split('/')[0]
    with socket.create_connection((host, 443), timeout=TIMEOUT) as s:
        with ssl.create_default_context().wrap_socket(s, server_hostname=host) as w:
            return (ssl.cert_time_to_seconds(w.getpeercert()['notAfter']) - time.time()) / 86400


def post(title, lines, question, recommend, minutes):
    if TEST:
        title, minutes = f'[시험] {title} — 답하지 않아도 돼요(3분 뒤 사라짐)', 3
    body = {'project': 'planq', 'title': title, 'question': '\n'.join(lines) + f'\n\n**{question}**', 'recommend': recommend,
            'expiresAt': (dt.datetime.now(UTC) + dt.timedelta(minutes=minutes)).isoformat()}
    req = urllib.request.Request(BOARD, json.dumps(body).encode(), {'Content-Type': 'application/json', 'Origin': 'http://localhost:8800'})
    with urllib.request.urlopen(req, timeout=10) as r:
        print('상황판에 올림', r.status, r.read().decode()[:200])


def run(notify):
    os.makedirs(DIR, exist_ok=True)
    with open(f'{DIR}/.lock', 'w') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return 0   # 앞 분의 것이 아직 재는 중(응답이 늦음) — 그것이 적는다
        sp = f'{DIR}/state.json'
        try:
            with open(sp) as f:
                st = json.load(f)
        except (OSError, ValueError):
            st = {}
        r = measure()
        with open(f"{DIR}/{dt.datetime.now(UTC):%Y-%m}.jsonl", 'a') as f:
            f.write(json.dumps(r) + '\n')
        if r['ok'] == 1:
            st.update(fails=0, since=None, told=0)
        elif r['ok'] == 0:
            st['fails'] = st.get('fails', 0) + 1
            st['since'] = st.get('since') or r['t']
            if notify and st['fails'] >= FAILS and r['t'] - st.get('told', 0) >= REPEAT_MIN * 60:
                at = dt.datetime.fromtimestamp(st['since'], UTC)
                try:
                    post('운영 PlanQ(planq.kr)가 응답하지 않아요',
                         [f"{at:%m-%d %H:%M} UTC 부터 {st['fails']}번 잇달아 실패", f"- 첫 화면: {r['web']} · 서버 확인 주소: {r['api']}"],
                         'PlanQ 방 하나에 원인을 보고 되살리는 방법을 찾게 할까요?',
                         '예 — 볼 곳: 운영 pm2 목록·nginx·디스크. 기록 /opt/planq/logs/uptime', 30)
                    st['told'] = r['t']
                except Exception as e:   # 다음 분에 다시 시도한다
                    print('상황판에 못 올림:', e, file=sys.stderr)
        day = f'{dt.datetime.now(UTC):%Y-%m-%d}'
        if r['ok'] == 1 and st.get('cert') != day and BASE.startswith('https'):
            try:
                left = cert_days()
                st['cert_left'] = round(left)
                if notify and left < CERT_DAYS:
                    post('planq.kr 보안 인증서가 곧 끝나요', [f'남은 날 {left:.0f}일 — 자동 갱신이 안 되고 있습니다'],
                         'PlanQ 방 하나에 인증서 갱신이 멈춘 원인을 보게 할까요?', '예', 24 * 60)
                st['cert'] = day
            except Exception as e:
                print('인증서를 못 봄:', e, file=sys.stderr)
        with open(sp + '.tmp', 'w') as f:
            json.dump(st, f)
        os.replace(sp + '.tmp', sp)
    if r['ok'] != 1:
        print(f"{dt.datetime.now(UTC):%Y-%m-%d %H:%M:%S}", json.dumps(r))
    return 0 if r['ok'] == 1 else 1


def report(month):
    y, m = map(int, month.split('-'))
    mins = {}
    with open(f'{DIR}/{month}.jsonl') as f:
        for line in f:
            try:
                r = json.loads(line)
            except ValueError:
                continue
            k = r['t'] // 60
            mins[k] = 0 if 0 in (r['ok'], mins.get(k)) else (r['ok'] if mins.get(k) is None else mins[k])   # 한 번이라도 실패한 분 = 멈춘 분
    up, down = sum(v == 1 for v in mins.values()), sum(v == 0 for v in mins.values())
    start = calendar.timegm((y, m, 1, 0, 0, 0)) // 60
    end = min(calendar.timegm((y + m // 12, m % 12 + 1, 1, 0, 0, 0)), time.time()) // 60
    pct = f'{100 * up / (up + down):.3f}%' if up + down else '없음'
    print(f'{month} · 잰 분 {up + down} · 멈춘 분 {down} · 가동률 {pct} · 재지 못한 분 {max(0, int(end - start) - up - down)}(가동률에 넣지 않음)')
    return 0


if __name__ == '__main__':
    a = argparse.ArgumentParser()
    a.add_argument('--notify', action='store_true')
    a.add_argument('--report', metavar='YYYY-MM')
    o = a.parse_args()
    sys.exit(report(o.report) if o.report else run(o.notify))
