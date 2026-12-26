#!/bin/bash
# PlanQ 를 빈 DB 에 처음부터 세워 보기 — 재기만 한다, 고치지 않는다 (2026-12-26 · docs/ENTERPRISE_SALES_KIT.md D-3)
#
#   ~/dev-server/bin/mem-slot run planq-blank-install 1200 -- scripts/blank-install-drill.sh <없는 폴더>
#
#   ① 표 만들기(sync-database.js) ② 운영 배포가 부르는 DB 변경 줄을 배포 순서대로 한 번씩(--apply 인자도 그대로)
#   ③ 지금 DB 구조 기록(schema-snapshot.json)과 표·칸 대조. 결과 logs/blank-install/<날짜시각>.md
#
#   ★ 개발·운영 DB 에 닿을 길이 없다 — 커밋된 코드의 사본에서, 연습용 .env 하나로, 따로 띄운 mysqld(소켓만)에만 붙는다.
#     소켓을 안 쓰고 제 손으로 붙는 스크립트(migrate-push-fallback-pref.js)는 공용 MySQL 에 닿지만 연습 계정이 거기 없어 거절된다 — 그 줄 실패는 연습 탓이다.
#   ★ PlanQ 서버를 띄우지 않는다(메일·예약 작업 없음). 종료 0 = 쟀다(실패 줄이 있어도) · 1 = 재지 못함.
set -euo pipefail
umask 077
REPO="$(cd "$(dirname "$0")/.." && pwd)"
D=$(realpath -m "${1:?연습 폴더(아직 없는 경로)}")
[ ! -e "$D" ] || { echo "이미 있는 폴더: $D"; exit 1; }
SOCK=$D/my/s.sock; [ ${#SOCK} -lt 100 ] || { echo "폴더 경로가 길어 소켓을 못 만든다"; exit 1; }
mkdir -p "$D"/{my,deb,app,log} "$REPO/logs/blank-install"
OUT="$REPO/logs/blank-install/$(date -u +%Y-%m-%d_%H%M).md"
stop() { if [ -s "$D/my/pid" ]; then kill "$(cat "$D/my/pid")" 2>/dev/null || true; for _ in $(seq 30); do [ -s "$D/my/pid" ] || break; sleep 1; done; fi; rm -rf "$D"; }
trap stop EXIT

echo "[1] 커밋된 코드 사본"
git -C "$REPO" archive HEAD dev-backend dev-frontend/public scripts | tar -x -C "$D/app"
BE=$D/app/dev-backend; ln -s "$REPO/dev-backend/node_modules" "$BE/node_modules"
rnd() { openssl rand -hex 32; }
cat > "$BE/.env" <<V
NODE_ENV=production
DB_HOST=127.0.0.1
DB_PORT=1
DB_SOCKET=$SOCK
DB_NAME=blank
DB_USER=drill
DB_PASSWORD=drill
APP_URL=https://drill.invalid
FRONTEND_URL=https://drill.invalid
JWT_SECRET=$(rnd)
JWT_REFRESH_SECRET=$(rnd)
EMAIL_ENCRYPTION_KEY=$(rnd)
PLANQ_CRON_DISABLED=1
PLANQ_OUTBOUND_DISABLED=1
V

echo "[2] 따로 띄운 mysqld"
(cd "$D/deb" && apt-get download mysql-server-core-8.0 >/dev/null 2>&1 && dpkg -x mysql-server-core-8.0*.deb x)
M="$D/deb/x/usr/sbin/mysqld"
OPT=(--no-defaults --datadir="$D/my/data" --lc-messages-dir="$D/deb/x/usr/share/mysql" --character-sets-dir="$D/deb/x/usr/share/mysql/charsets")
"$M" "${OPT[@]}" --initialize-insecure --log-error="$D/my/err.log"
"$M" "${OPT[@]}" --skip-networking --mysqlx=OFF --skip-log-bin --socket="$SOCK" --pid-file="$D/my/pid" --log-error="$D/my/err.log" \
     --innodb-buffer-pool-size=256M --innodb-flush-log-at-trx-commit=0 --innodb-doublewrite=0 --event-scheduler=OFF &
MY=(mysql --no-defaults -uroot --socket="$SOCK")
for _ in $(seq 60); do "${MY[@]}" -e 'select 1' >/dev/null 2>&1 && break; sleep 1; done
[ "$("${MY[@]}" -N -e 'select @@log_bin')" = 0 ] || { echo "binlog 가 켜져 있다 — 멈춤"; exit 1; }
"${MY[@]}" -e "create database blank character set utf8mb4 collate utf8mb4_unicode_ci; create user drill@localhost identified by 'drill'; grant all on blank.* to drill@localhost"
run() { (cd "$BE" && env -i PATH="$PATH" HOME="$D" NODE_ENV=production timeout -k 5 300 "$@"); }
tables() { "${MY[@]}" -N -e "select count(*) from information_schema.tables where table_schema='blank' and table_type='BASE TABLE'"; }

echo "[3] 표 만들기"
t=$(date +%s); rc=0; run node sync-database.js > "$D/log/sync" 2>&1 || rc=$?
SYNC_SEC=$(( $(date +%s)-t )); T1=$(tables)
# 정의가 «그 표가 아직 없음» 으로 밀릴 수 있어 한 번 더 — 두 번째에 다 되면 순서 문제다
rc2=0; run node sync-database.js > "$D/log/sync2" 2>&1 || rc2=$?; T2=$(tables)
S1=$(grep -m1 '^Sync complete' "$D/log/sync" || echo '끝맺음 줄 없음'); S2=$(grep -m1 '^Sync complete' "$D/log/sync2" || echo '끝맺음 줄 없음')
echo "  종료 $rc · 표 $T1 · $S1 / 두 번째 종료 $rc2 · 표 $T2 · $S2"

echo "[4] DB 변경 줄 — 배포 순서대로"
# 배포 스크립트의 실제 실행 줄(prod_run)만. 표 만들기 앞·뒤·재시작 뒤 세 자리를 적힌 순서 그대로 한 줄로 편다
grep -E '^\s*(if )?prod_run ' "$REPO/scripts/deploy-planq.sh" | grep -oE 'node scripts/(migrate|backfill|seed|fix)[A-Za-z0-9_-]*\.js( --[a-z-]+(=[^ ;|&"]+)?)*' > "$D/lines"
N=$(wc -l < "$D/lines"); [ "$N" -gt 150 ] || { echo "배포 줄을 $N 개만 찾았다 — 찾는 규칙이 낡았다"; exit 1; }
: > "$D/fails"; t=$(date +%s); i=0
while read -r line; do
  i=$((i+1)); rc3=0
  # shellcheck disable=SC2086
  run $line > "$D/log/m" 2>&1 < /dev/null || rc3=$?
  if [ "$rc3" != 0 ]; then
    why=$(grep -vE '^\s*$|dotenv|injected env|connected success|^\s+at ' "$D/log/m" | grep -iE -m1 'error|fail|실패|unknown|없|ER_|cannot|❌' || tail -1 "$D/log/m")
    printf -- '- `%s` — 종료 %s · %s\n' "${line#node scripts/}" "$rc3" "$(echo "$why" | cut -c1-220)" >> "$D/fails"
  fi
done < "$D/lines"
MIG_SEC=$(( $(date +%s)-t )); NF=$(wc -l < "$D/fails"); T3=$(tables)
echo "  $N 줄 · 실패 $NF · ${MIG_SEC}초"

echo "[5] 지금 구조와 대조"
"${MY[@]}" -N -e "select table_name,column_name from information_schema.columns where table_schema='blank'" > "$D/cols"
python3 - "$REPO/scripts/schema-snapshot.json" "$D/cols" > "$D/diff" <<'P'
import json,sys
want={t:set(c) for t,c in json.load(open(sys.argv[1]))['tables'].items()}
got={}
for l in open(sys.argv[2]):
    t,c=l.rstrip('\n').split('\t'); got.setdefault(t,set()).add(c)
miss=sorted(set(want)-set(got)); cols=sorted(f'{t}.{c}' for t in want if t in got for c in want[t]-got[t]); extra=sorted(set(got)-set(want))
print(f'- 있어야 할 표 {len(want)} · 만들어진 표 {len(got)} · 빠진 표 {len(miss)} · 빠진 칸 {len(cols)} · 기록에 없는 표 {len(extra)}')
for n,x in (('빠진 표',miss),('빠진 칸',cols),('기록에 없는 표',extra)):
    if x: print(f'- {n}: '+', '.join(x))
P
{
  echo "# 빈 DB 에 처음부터 세우기 — $(date -u '+%Y-%m-%d %H:%M UTC') · 커밋 $(git -C "$REPO" rev-parse --short HEAD)"
  echo; echo "- 표 만들기: 종료 $rc · 표 $T1 · ${SYNC_SEC}초 · $S1"
  echo "- 표 만들기 두 번째: 종료 $rc2 · 표 $T2 · $S2"
  grep -hE '^Failed' "$D/log/sync" "$D/log/sync2" | cut -c1-260 | sort -u | sed 's/^/  - /' || true
  echo "- DB 변경 줄: $N 개 · 실패 $NF · ${MIG_SEC}초 · 뒤 표 $T3"
  echo; echo "## 실패한 줄"; cat "$D/fails"; [ "$NF" != 0 ] || echo "- 없음"
  echo; echo "## 구조 대조(scripts/schema-snapshot.json)"; cat "$D/diff"
} > "$OUT"
cat "$OUT"; echo "기록: $OUT"
