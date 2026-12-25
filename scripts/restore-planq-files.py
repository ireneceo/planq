#!/usr/bin/env python3
"""잠긴 백업(첨부 · Q note · 설정)을 풀어 새 폴더에 되살린다 (구축형 A4 · 2026-12-25) — 절차 docs/BACKUP_RESTORE.md

  restore-planq-files.py --recv <받은 폴더> --gpg-home <푸는 열쇠가 든 폴더> --out <빈 폴더> [--set 20261225T034500Z] [--only conf]

<out>/files/…  = 첨부·Q note(원래 경로 그대로) · <out>/conf/… = 설정·열쇠. 풀 때마다 내용 지문을 대조하고 하나라도 어긋나면 종료 코드 1.
이미 있는 폴더에는 쓰지 않는다(운영 폴더를 실수로 덮지 않게).
"""
import argparse
import hashlib
import io
import json
import os
import subprocess
import sys
import tarfile


def dec(home, src, dst=None):
    r = subprocess.run(['gpg', '--homedir', home, '--batch', '--quiet', '--no-tty', '--trust-model', 'always']
                       + (['-o', dst] if dst else []) + ['-d', src], capture_output=True)
    if r.returncode != 0:
        sys.exit(f'❌ 풀지 못함({os.path.basename(src)[:24]}…): {r.stderr.decode(errors="replace").strip().splitlines()[-1:]}')
    return r.stdout


def main():
    a = argparse.ArgumentParser()
    a.add_argument('--recv', required=True)
    a.add_argument('--gpg-home', required=True)
    a.add_argument('--out', required=True)
    a.add_argument('--set')
    a.add_argument('--only', choices=['conf', 'files'])
    o = a.parse_args()
    os.umask(0o077)
    if os.path.exists(o.out) and os.listdir(o.out):
        sys.exit(f'❌ {o.out} 가 비어 있지 않다 — 새 폴더를 주세요')
    os.makedirs(o.out, exist_ok=True)
    name = o.set or max((n[:-5] for n in os.listdir(f'{o.recv}/sets') if n.endswith('.json')), default=None)
    if not name:
        sys.exit('❌ 끝까지 온 백업이 없다')
    with open(f'{o.recv}/sets/{name}.json') as f:
        meta = json.load(f)
    print(f'백업 {name}')
    if o.only != 'files':
        with tarfile.open(fileobj=io.BytesIO(dec(o.gpg_home, f'{o.recv}/sets/{name}.conf.gpg'))) as t:
            t.extractall(f'{o.out}/conf', filter='data')
        print('설정·열쇠 묶음 풀림')
    if o.only != 'conf':
        man = json.loads(dec(o.gpg_home, f'{o.recv}/sets/{name}.manifest.gpg'))
        root = os.path.realpath(f'{o.out}/files')
        done = 0
        for f in man['files']:
            dst = os.path.normpath(os.path.join(root, f['p']))
            if not dst.startswith(root + os.sep):
                sys.exit('❌ 목록에 폴더 밖 경로가 있다')
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            dec(o.gpg_home, f"{o.recv}/objects/{meta['key'][-16:]}/{f['h'][:2]}/{f['h']}.gpg", dst)
            h = hashlib.sha256()
            with open(dst, 'rb') as fh:
                for b in iter(lambda: fh.read(1 << 20), b''):
                    h.update(b)
            if h.hexdigest() != f['h']:
                sys.exit(f"❌ 내용이 다름: {f['h'][:12]}")
            os.chmod(dst, f['o'])
            os.utime(dst, (f['m'], f['m']))
            done += 1
        print(f'파일 {done}개 풀림 — 전부 내용 지문 일치')
    return 0


if __name__ == '__main__':
    sys.exit(main())
