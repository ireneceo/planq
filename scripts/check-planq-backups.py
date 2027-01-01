#!/usr/bin/env python3
"""PlanQ 운영 백업이 정말 와 있는지 — 받는 쪽(개발 서버)에서 본다 (구축형 A4 · 2026-12-25)

보내는 쪽 기록이 아니라 **도착한 것의 속**을 본다. 파일 시각은 믿지 않는다(옛 파일을 다시 복사하면 새것처럼 보인다):
  DB    잠긴 사본의 크기·지문이 보낸 쪽 표시(.json)와 같은지 · 거기 적힌 덤프 끝난 시각 · 잠기지 않은 사본이 섞였는지
  첨부  «다 됐다» 표시(sets/*.json)의 시각 · 거기 적힌 잠긴 파일이 전부 같은 크기로 있는지

  check-planq-backups.py             검사 — 24시간 넘었거나 빠진 것이 있으면 종료 코드 1
  check-planq-backups.py --notify    + 문제가 있으면 상황판 맨 위에 올린다(같은 제목이라 쌓이지 않는다)
  check-planq-backups.py --prune     + 14일 지난 첨부 백업 정리(늘 최근 3벌은 남긴다 · 검사가 통과했을 때만)
  check-planq-backups.py --streak 7  첨부가 7일 연속 온전히 왔으면 0 — 배포 백업에서 첨부를 뺄지 정하는 데 쓴다
예약: 개발 서버 crontab 하루 네 번(05:10·11:10·17:10·23:10 UTC) `--notify --prune` · 기록 logs/check-planq-backups.log. 절차 docs/BACKUP_RESTORE.md
"""
import argparse
import datetime as dt
import hashlib
import json
import os
import re
import sys
import time
import urllib.request

BASE = os.environ.get('PLANQ_BK_RECV', '/home/irene/backups/cross-backup')
DB_DIR = f'{BASE}/prod-planq'
FILES_DIR = f'{BASE}/prod-planq-files'
BOARD = os.environ.get('PLANQ_BK_BOARD', 'http://127.0.0.1:8800/api/asks')
MAX_H = 24
KEEP_DAYS, KEEP_MIN = 14, 3
NOW = time.time()


def hours(ts):
    return (NOW - ts) / 3600


def check_db():
    """잠긴 DB 백업 — 여기서는 풀 수 없으므로 보낸 쪽이 덤프 끝을 보고 적은 표시(.json)와 도착한 파일의 크기·지문을 대조한다."""
    have = os.listdir(DB_DIR) if os.path.isdir(DB_DIR) else []
    probs = []
    bare = sum(1 for n in have if n.endswith('.sql.gz'))
    if bare:
        probs.append(f'잠기지 않은 DB 백업 {bare}개가 있음')
    names = sorted(n for n in have if re.fullmatch(r'db_\d{4}-\d\d-\d\d\.sql\.gz\.gpg', n))
    if not names:
        return probs + ['잠긴 DB 백업이 하나도 없음']
    p = f'{DB_DIR}/{names[-1]}'
    try:
        with open(p + '.json') as f:
            m = json.load(f)
        at = dt.datetime.strptime(m['completed'], '%Y-%m-%d %H:%M:%S').replace(tzinfo=dt.timezone.utc).timestamp()
        want = (m['size'], m['sha256'])
    except (OSError, ValueError, KeyError, TypeError):
        return probs + [f'DB 백업 {names[-1]} 의 표시 파일을 읽지 못함']
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    if (size(p), h.hexdigest()) != want:
        return probs + [f'DB 백업 {names[-1]} 이 보낸 것과 다름(크기·지문)']
    print(f'DB    {names[-1]} · {hours(at):.1f}시간 전 · 잠김')
    return probs + ([f'마지막 DB 백업이 {hours(at):.0f}시간 전'] if hours(at) > MAX_H else [])


def load_sets():
    """새것부터 [(이름, 내용 또는 None)] — 표시 파일이 없는 것(도중 실패)은 세지 않는다."""
    d = f'{FILES_DIR}/sets'
    out = []
    for n in sorted((x for x in os.listdir(d) if x.endswith('.json')), reverse=True):
        try:
            with open(f'{d}/{n}') as f:
                m = json.load(f)
            int(m['created']), m['objects'].items(), m['key'], m['conf'], m['manifest']
        except (ValueError, KeyError, AttributeError, OSError, TypeError):
            m = None
        out.append((n[:-5], m))
    return out


def obj_path(m, h):
    return f"{FILES_DIR}/objects/{m['key'][-16:]}/{h[:2]}/{h}.gpg"


def size(p):
    try:
        return os.path.getsize(p)
    except OSError:
        return -1


def broken(name, m):
    if m is None:
        return '표시 파일을 읽지 못함'
    for k in ('conf', 'manifest'):
        if size(f'{FILES_DIR}/sets/{name}.{k}.gpg') != m[k]:
            return '설정 묶음이 없거나 크기가 다름' if k == 'conf' else '목록이 없거나 크기가 다름'
    bad = sum(1 for h, n in m['objects'].items() if size(obj_path(m, h)) != n)
    return f'잠긴 파일 {bad}개가 없거나 크기가 다름' if bad else None


def check_files():
    if not os.path.isdir(f'{FILES_DIR}/sets'):
        print('첨부  아직 시작 전(운영에 예약을 걸기 전) — 첫 백업이 오면 그때부터 본다')
        return []
    sets = load_sets()
    if not sets:
        return ['첨부·Q note·설정 백업이 끝까지 온 것이 하나도 없음']
    name, m = sets[0]
    why = broken(name, m)
    if why:
        return [f'첨부 백업 {name}: {why}']
    c = m['counts']
    print(f"첨부  {name} · {hours(m['created']):.1f}시간 전 · 첨부 {c['backend/uploads']} · Q note 파일 {c['q-note/data/uploads']} · 모두 {len(sets)}벌")
    return [f"마지막 첨부·Q note·설정 백업이 {hours(m['created']):.0f}시간 전"] if hours(m['created']) > MAX_H else []


def streak(n):
    if not os.path.isdir(f'{FILES_DIR}/sets'):
        return 0
    good = set()
    newest = 0
    for name, m in load_sets():
        if m and not broken(name, m):
            newest = max(newest, m['created'])
            good.add(dt.datetime.fromtimestamp(m['created'], dt.timezone.utc).date())
    if not good or hours(newest) > MAX_H:
        return 0
    d, k = max(good), 0
    while d in good and k < n:
        k += 1
        d -= dt.timedelta(days=1)
    return k


def prune():
    if not os.path.isdir(f'{FILES_DIR}/sets'):
        return
    sets = load_sets()
    if any(m is None for _, m in sets):
        print('정리 안 함 — 읽지 못한 표시 파일이 있다(무엇을 쓰는지 모르면 지우지 않는다)')
        return
    keep = {n for i, (n, m) in enumerate(sets) if i < KEEP_MIN or hours(m['created']) <= KEEP_DAYS * 24}
    used = {obj_path(m, h) for n, m in sets if n in keep for h in m['objects']}
    gone = 0
    # 표시 파일 없이 남은 것(도중 실패)·방금 온 것은 이틀 동안 건드리지 않는다 — 지금 오고 있는 백업일 수 있다
    for n in os.listdir(f'{FILES_DIR}/sets'):
        p = f'{FILES_DIR}/sets/{n}'
        if n.split('.')[0] not in keep and hours(os.path.getmtime(p)) > 48:
            os.unlink(p)
    for d, _, names in os.walk(f'{FILES_DIR}/objects'):
        for n in names:
            p = os.path.join(d, n)
            if p not in used and hours(os.path.getmtime(p)) > 48:
                os.unlink(p)
                gone += 1
    print(f'정리  남긴 백업 {len(keep)}벌 · 지운 잠긴 파일 {gone}개')


def notify(probs, test=False):
    body = {'project': 'planq', 'title': '[시험] 백업 경고가 상황판에 닿는지 — 답하지 않아도 돼요(3분 뒤 사라짐)' if test else 'PlanQ 운영 백업이 안 오고 있어요',
            'question': '개발 서버에서 받은 사본을 보니:\n' + '\n'.join(f'- {p}' for p in probs)
                        + '\n\n**PlanQ 방 하나에 백업 멈춤 원인을 보고 고치게 할까요?**',
            'recommend': '예 — 볼 곳: 운영 /opt/planq/logs/backup-planq-prod*.log · 절차 docs/BACKUP_RESTORE.md',
            'expiresAt': dt.datetime.fromtimestamp(NOW + (180 if test else 8 * 3600), dt.timezone.utc).isoformat()}
    req = urllib.request.Request(BOARD, json.dumps(body).encode(), {'Content-Type': 'application/json', 'Origin': 'http://localhost:8800'})
    with urllib.request.urlopen(req, timeout=10) as r:
        print('상황판에 올림', r.status, r.read().decode()[:200])


def main():
    a = argparse.ArgumentParser()
    a.add_argument('--notify', action='store_true')
    a.add_argument('--notify-test', action='store_true', help='경고 길만 시험 — «[시험]» 이라고 적어 올리고 3분 뒤 사라진다')
    a.add_argument('--prune', action='store_true')
    a.add_argument('--streak', type=int)
    o = a.parse_args()
    if o.notify_test:
        notify(['(시험) 실제 문제는 없습니다'], test=True)
        return 0
    if o.streak:
        k = streak(o.streak)
        print(f'첨부 백업 연속 {k}일(필요 {o.streak}일)')
        return 0 if k >= o.streak else 1
    print(time.strftime('%Y-%m-%d %H:%M:%S UTC', time.gmtime(NOW)))
    probs = []
    for f in (check_db, check_files):
        try:
            probs += f()
        except Exception as e:   # 검사가 죽는 것도 «이상 없음» 이 아니다
            probs.append(f'{f.__name__} 검사를 못 함: {type(e).__name__} {str(e)[:100]}')
    for p in probs:
        print('❌ ' + p)
    if not probs:
        print('✅ 백업 이상 없음')
        if o.prune:
            prune()
    elif o.notify:
        notify(probs)
    return 1 if probs else 0


if __name__ == '__main__':
    sys.exit(main())
