#!/bin/bash
# 운영 백업을 새것으로 바꾸고 예약을 건다 (구축형 A4 · 2026-12-25) — ★ 운영 변경이다. Irene 승인 뒤에만 --apply.
#   scripts/install-prod-backup.sh          무엇이 바뀌는지만 보여 준다(읽기)
#   scripts/install-prod-backup.sh --apply  적용 → 운영에서 두 백업을 바로 한 번 돌려 본다
# 하는 일: 운영 /opt/planq/scripts 의 DB 백업 교체(옛것은 .bak 로 남김) · 첨부 백업·잠그는 열쇠 놓기 · crontab 에 03:45 한 줄(있으면 그대로).
#   DB 백업 예약(03:30)·백엔드·DB 는 건드리지 않는다. 되돌리기: .bak 를 제자리로 + crontab 의 backup-planq-prod-files 줄 지우기.
set -euo pipefail
cd "$(dirname "$0")/.."
PROD=irene@87.106.78.146
SSH="ssh -o BatchMode=yes -o ConnectTimeout=10"
LINE='45 3 * * * /opt/planq/scripts/backup-planq-prod-files.py >/dev/null 2>&1   # PlanQ 첨부·Q note·설정을 잠가 개발 서버로 (기록 logs/backup-planq-prod-files.log)'
F="scripts/lock-dump.sh scripts/backup-planq-prod-db.sh scripts/backup-planq-prod-files.py scripts/backup-public.asc"

[ -s scripts/backup-public.asc ] || { echo "잠그는 열쇠가 없다 — 먼저 사람이 서버 창에서 scripts/backup-key.sh"; exit 1; }
gpg --batch --with-colons --show-keys scripts/backup-public.asc 2>/dev/null | grep -q '^pub' || { echo "잠그는 열쇠가 이상하다"; exit 1; }
! gpg --batch --with-colons --show-keys scripts/backup-public.asc 2>/dev/null | grep -q '^sec' || { echo "푸는 열쇠가 저장소에 있다 — 멈춤"; exit 1; }
[ -z "$(git status --porcelain -- $F)" ] || { echo "커밋 안 된 백업 파일이 있다 — 커밋한 것만 운영에 놓는다"; git status --short -- $F; exit 1; }

echo "== DB 백업 스크립트: 운영 지금 것 → 새것"
$SSH $PROD 'cat /opt/planq/scripts/backup-planq-prod-db.sh' | diff - scripts/backup-planq-prod-db.sh | head -80 || true
echo "== 운영 예약에 더할 줄"; echo "$LINE"
[ "${1:-}" = --apply ] || { echo "(보기만 함 — 적용은 --apply)"; exit 0; }

scp -q -o BatchMode=yes scripts/backup-planq-prod-db.sh "$PROD:/opt/planq/scripts/backup-planq-prod-db.sh.new"
scp -q -o BatchMode=yes scripts/lock-dump.sh "$PROD:/opt/planq/scripts/lock-dump.sh"
scp -q -o BatchMode=yes scripts/backup-planq-prod-files.py "$PROD:/opt/planq/scripts/backup-planq-prod-files.py"
scp -q -o BatchMode=yes scripts/backup-public.asc "$PROD:/opt/planq/backup-public.asc"
$SSH $PROD "set -e; cd /opt/planq/scripts; bash -n backup-planq-prod-db.sh.new
  cmp -s backup-planq-prod-db.sh.new backup-planq-prod-db.sh || cp -p backup-planq-prod-db.sh backup-planq-prod-db.sh.bak-\$(date +%Y%m%d%H%M%S)
  chmod 755 lock-dump.sh backup-planq-prod-db.sh.new backup-planq-prod-files.py; mv backup-planq-prod-db.sh.new backup-planq-prod-db.sh
  C=\$(mktemp); crontab -l > \$C; n=\$(wc -l < \$C); [ \$n -gt 0 ]
  grep -q backup-planq-prod-files \$C || { printf '%s\n' '$LINE' >> \$C; crontab \$C; }
  rm -f \$C; [ \$(crontab -l | wc -l) -ge \$n ]; crontab -l | grep planq"
echo "== 바로 한 번 돌려 본다"
$SSH $PROD 'nice -n 10 ionice -c3 /opt/planq/scripts/backup-planq-prod-db.sh 2>&1 | grep -v "Using a password"; echo "DB 종료 ${PIPESTATUS[0]}"; nice -n 10 ionice -c3 /opt/planq/scripts/backup-planq-prod-files.py; echo "첨부 종료 $?"'
python3 scripts/check-planq-backups.py
