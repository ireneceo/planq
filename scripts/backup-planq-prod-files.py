#!/usr/bin/env python3
"""PlanQ 운영 — 첨부 · Q note · 설정/열쇠를 «잠가서» 개발 서버로 (구축형 A4 구멍 ③④ · 2026-12-25)

도는 곳: 운영 서버. 매일 03:45(DB 백업 03:30 뒤). 설계 docs/ENTERPRISE_BUILD_PLAN.md 2.3·A4 · 절차 docs/BACKUP_RESTORE.md

보내는 것
  objects/<열쇠지문>/<ab>/<내용 sha256>.gpg   첨부·Q note 파일 하나하나. 내용이 이름이라 이미 있으면 안 보낸다(바뀐 것만).
  sets/<시각>.manifest.gpg                    그날의 목록(경로 → 내용 sha256)
  sets/<시각>.conf.gpg                        설정·열쇠 묶음(.env · secrets · nginx · crontab)
  sets/<시각>.json                            맨 마지막에 쓰는 «다 됐다» 표시. 잠기지 않음 — 내용 지문·크기·개수만(파일 이름·값 없음)
하루치 하나하나가 그 자체로 완전한 복구 지점이다(앞날 것에 기대는 사슬이 없다).

지키는 것
  · 잠그는 열쇠(공개)만 서버에 있다. 푸는 열쇠는 사람 둘이 따로 갖는다 — 이 서버도 개발 서버도 풀지 못한다.
  · 설정·목록은 평문으로 디스크에 쓰지 않는다(메모리에서 바로 잠근다). 기록에는 이름·값을 적지 않는다.
  · 운영 자료는 읽기만 한다. Q note DB 는 sqlite 백업 방식으로 떠서 쓰는 중이어도 온전하다.
종료 코드: 0 = 다 보냄 · 1 = 실패(«다 됐다» 표시를 쓰지 않으므로 받는 쪽 검사가 «오래됨» 으로 잡는다)
"""
import fcntl
import hashlib
import io
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tarfile
import tempfile
import time

E = os.environ.get
ROOT = E('PLANQ_BK_ROOT', '/opt/planq')
PUBKEY = E('PLANQ_BK_PUBKEY', f'{ROOT}/backup-public.asc')
DEST = E('PLANQ_BK_FILES_CROSS', 'irene@87.106.11.184:/home/irene/backups/cross-backup/prod-planq-files')
STAGE = E('PLANQ_BK_STAGE', f'{ROOT}/backups-db/files-stage')
LOG = E('PLANQ_BK_FILES_LOG', f'{ROOT}/logs/backup-planq-prod-files.log')
FLUSH = 500 * 1024 * 1024   # 이만큼 잠갔으면 보내고 지운다 — 첫날도 운영 디스크를 오래 차지하지 않게
SSH = ['ssh', '-o', 'ConnectTimeout=10', '-o', 'BatchMode=yes']

TREES = ['backend/uploads', 'q-note/data/uploads']
QNOTE_DB = 'q-note/data/qnote.db'
# 설정·열쇠 — need 가 True 인 것이 없으면 실패다(없는 채로 «성공» 이 되면 복구 날에야 안다)
CONF = [('backend/.env', True), ('q-note/.env', True), ('.db-password', True),
        ('secrets', True), ('backend/secrets', True),
        ('.generated-secrets', False), ('backup-public.asc', False)]
CONF_ABS = ['/etc/nginx/sites-available/planq.kr']


class Fail(Exception):
    pass


def log(msg):
    line = f"{time.strftime('%Y-%m-%d %H:%M:%S')} - {msg}"
    with open(LOG, 'a') as f:
        f.write(line + '\n')
    print(line, flush=True)


def run(cmd, **kw):
    r = subprocess.run(cmd, capture_output=True, **kw)
    if r.returncode != 0:
        raise Fail(f"{cmd[0]} 종료 {r.returncode}: {r.stderr.decode(errors='replace').strip()[:300]}")
    return r.stdout


class Sender:
    def __init__(self):
        self.host, self.path = DEST.split(':', 1)
        self.home = tempfile.mkdtemp(prefix='planq-bk-gpg.')
        out = run(['gpg', '--homedir', self.home, '--batch', '--with-colons', '--show-keys', PUBKEY]).decode()
        if any(l.startswith('sec') for l in out.splitlines()):
            raise Fail('잠그는 열쇠 자리에 푸는 열쇠가 있다 — 서버에 두면 안 된다')
        fpr = [l.split(':')[9] for l in out.splitlines() if l.startswith('fpr')]
        if not fpr:
            raise Fail('잠그는 열쇠를 읽지 못함')
        self.fpr = fpr[0]
        self.obj = f'objects/{self.fpr[-16:]}'
        self.gpg = ['gpg', '--homedir', self.home, '--batch', '--yes', '--no-tty', '--quiet', '--trust-model', 'always',
                    '--compress-algo', 'none', '--recipient-file', PUBKEY]
        self.staged = 0
        self.sizes = {}   # 보낸 쪽에서 잰 잠긴 크기 — 받은 쪽과 대조한다

    def close(self):
        shutil.rmtree(self.home, ignore_errors=True)

    def remote(self, script):
        return run(SSH + [self.host, script]).decode()

    def have(self):
        """받는 쪽에 실제로 있는 것 {sha: 크기} — 보낸 쪽 기억이 아니라 받은 쪽을 본다."""
        out = self.remote(f"umask 077; mkdir -p '{self.path}/{self.obj}' '{self.path}/sets' && chmod 700 '{self.path}'"
                          f" && cd '{self.path}/{self.obj}' && find . -type f -name '*.gpg' -printf '%f %s\\n'")
        return {n[:-4]: int(s) for n, s in (l.split() for l in out.splitlines())}

    def lock_bytes(self, data, rel):
        dst = os.path.join(STAGE, rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        run(self.gpg + ['-o', dst, '-e'], input=data)
        return os.path.getsize(dst)

    def lock_file(self, src, sha):
        """잠그면서 다시 지문을 뜬다 — 그 사이 내용이 바뀌었으면 False(이름과 내용이 어긋난 것을 보내지 않는다)."""
        rel = f'{self.obj}/{sha[:2]}/{sha}.gpg'
        dst = os.path.join(STAGE, rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        p = subprocess.Popen(self.gpg + ['-o', dst, '-e'], stdin=subprocess.PIPE, stderr=subprocess.PIPE)
        h = hashlib.sha256()
        try:
            with open(src, 'rb') as f:
                for b in iter(lambda: f.read(1 << 20), b''):
                    h.update(b)
                    p.stdin.write(b)
            p.stdin.close()
        except BrokenPipeError:
            pass
        err = p.stderr.read()
        if p.wait() != 0:
            raise Fail(f'gpg 종료 {p.returncode}: {err.decode(errors="replace").strip()[:300]}')
        if h.hexdigest() != sha:
            os.unlink(dst)
            return False
        self.sizes[sha] = os.path.getsize(dst)
        self.staged += self.sizes[sha]
        return True

    def flush(self):
        # rsync 는 받는 쪽에서 임시 이름으로 받아 다 온 뒤 바꾼다 — 반쪽 파일이 제 이름으로 남지 않는다
        run(['rsync', '-a', '--chmod=D700,F600', '-e', ' '.join(SSH), f'{STAGE}/', f'{self.host}:{self.path}/'])
        shutil.rmtree(STAGE)
        os.makedirs(STAGE)
        self.staged = 0


def sha_of(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


def snapshot_qnote(tmp):
    """쓰는 중에도 온전한 사본 — 그냥 복사하면 반쯤 쓰인 것이 섞일 수 있다."""
    src = sqlite3.connect(f'file:{ROOT}/{QNOTE_DB}?mode=ro', uri=True, timeout=30)
    dst = sqlite3.connect(tmp)
    with dst:
        src.backup(dst)
    ok = dst.execute('PRAGMA integrity_check').fetchone()[0]
    dst.close()
    src.close()
    if ok != 'ok':
        raise Fail('Q note DB 온전 검사 실패')


def conf_bundle():
    buf = io.BytesIO()
    n, skipped = 0, []
    with tarfile.open(fileobj=buf, mode='w') as t:
        for rel, need in CONF:
            p = os.path.join(ROOT, rel)
            if not os.path.exists(p):
                if need:
                    raise Fail(f'설정 묶음에 꼭 있어야 할 것이 없음: {rel}')
                continue
            t.add(p, arcname=f'planq/{rel}')
            n += 1
        for p in CONF_ABS:
            if os.access(p, os.R_OK):
                t.add(os.path.realpath(p), arcname='system' + p)
                n += 1
            else:
                skipped.append(p)   # 운영 nginx 설정은 root 만 읽는다 — 매일 경고하지 않고 끝 줄에 적는다(docs/BACKUP_RESTORE.md)
        cron = subprocess.run(['crontab', '-l'], capture_output=True).stdout
        ti = tarfile.TarInfo('system/crontab.txt')
        ti.size = len(cron)
        ti.mtime = int(time.time())
        t.addfile(ti, io.BytesIO(cron))
    return buf.getvalue(), n, skipped


def main():
    os.umask(0o077)
    os.makedirs(os.path.dirname(LOG), exist_ok=True)
    os.makedirs(os.path.dirname(STAGE), exist_ok=True)
    lock = open(STAGE + '.lock', 'w')
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        log('FAIL 앞선 실행이 아직 돌고 있음')
        return 1
    t0 = time.time()
    log('Starting PlanQ prod files backup...')
    s = None
    qtmp = None
    try:
        if not os.path.exists(PUBKEY):
            raise Fail(f'잠그는 열쇠가 없음: {PUBKEY}')
        shutil.rmtree(STAGE, ignore_errors=True)
        os.makedirs(STAGE)
        s = Sender()
        have = s.have()
        files, counts, gone, sent, queued = [], {}, 0, 0, set()

        def one(src, rel):
            nonlocal gone, sent
            for _ in range(3):
                try:
                    st = os.stat(src)
                    sha = sha_of(src)
                    if sha not in have and sha not in queued:
                        if not s.lock_file(src, sha):
                            continue
                        queued.add(sha)
                        sent += 1
                        if s.staged > FLUSH:
                            s.flush()
                except FileNotFoundError:
                    gone += 1       # 도는 사이 지워진 첨부 — 실패가 아니다
                    return
                files.append({'p': rel, 'h': sha, 'n': st.st_size, 'm': int(st.st_mtime), 'o': st.st_mode & 0o777})
                return
            raise Fail('읽는 동안 세 번 다 내용이 바뀐 파일이 있음')

        for tree in TREES:
            base = os.path.join(ROOT, tree)
            if not os.path.isdir(base):
                raise Fail(f'폴더가 없음: {tree}')
            before = len(files)

            def bad(e):
                raise Fail(f'폴더를 읽지 못함: {e.strerror}')
            for d, _, names in os.walk(base, onerror=bad):
                for nm in names:
                    p = os.path.join(d, nm)
                    if os.path.isfile(p) and not os.path.islink(p):
                        one(p, os.path.relpath(p, ROOT))
            counts[tree] = len(files) - before

        qtmp = tempfile.NamedTemporaryFile(dir=os.path.dirname(STAGE), prefix='qnote-snap.', delete=False).name
        snapshot_qnote(qtmp)
        one(qtmp, QNOTE_DB)

        stamp = time.strftime('%Y%m%dT%H%M%SZ', time.gmtime(t0))
        conf, conf_n, conf_skip = conf_bundle()
        meta = {'v': 1, 'created': int(t0), 'key': s.fpr, 'counts': counts, 'conf_items': conf_n, 'gone': gone,
                'conf': s.lock_bytes(conf, f'sets/{stamp}.conf.gpg'),
                'manifest': s.lock_bytes(json.dumps({'created': int(t0), 'files': files}, ensure_ascii=False).encode(),
                                         f'sets/{stamp}.manifest.gpg')}
        s.flush()

        # 받는 쪽에 정말 다 있는지 되묻고 나서야 «다 됐다» 를 쓴다
        have = s.have()
        need = sorted({f['h'] for f in files})
        miss = [h for h in need if h not in have]
        if miss:
            raise Fail(f'받는 쪽에 없는 파일 {len(miss)}개')
        short = [h for h, n in s.sizes.items() if have.get(h) != n]
        if short:
            raise Fail(f'받는 쪽 크기가 보낸 것과 다른 파일 {len(short)}개')
        meta['objects'] = {h: have[h] for h in need}
        meta['sent'] = sent
        meta['secs'] = round(time.time() - t0)
        os.makedirs(f'{STAGE}/sets', exist_ok=True)
        with open(f'{STAGE}/sets/{stamp}.json', 'w') as f:
            json.dump(meta, f)
        s.flush()
        log(f"OK Files backup sent: 첨부 {counts[TREES[0]]} · Q note 파일 {counts[TREES[1]]} + DB · 설정 {conf_n} · 새로 보냄 {sent} · {meta['secs']}초"
            + (f" · 읽을 수 없어 빠진 설정: {', '.join(conf_skip)}" if conf_skip else ''))
        return 0
    except Exception as e:   # 무엇이든 실패는 실패로 — 이유 한 줄을 남기고 1
        log(f'FAIL Files backup failed: {e if isinstance(e, Fail) else type(e).__name__ + ": " + str(e)[:200]}')
        return 1
    finally:
        if qtmp and os.path.exists(qtmp):
            os.unlink(qtmp)
        shutil.rmtree(STAGE, ignore_errors=True)
        if s:
            s.close()


if __name__ == '__main__':
    sys.exit(main())
