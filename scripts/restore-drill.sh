#!/bin/bash
# PlanQ 운영 백업 복구 연습 (구축형 A4 구멍 ⑥ · 2026-12-25) — 절차 docs/BACKUP_RESTORE.md
#
#   scripts/restore-drill.sh fetch   <연습 폴더>              운영에서 지금 것을 새로 떠 온다(운영은 읽기만 · 임시 폴더는 지움)
#   scripts/restore-drill.sh restore <연습 폴더>              되살려서 대조한다. 끝에 «✅ 연습 통과» + 종료 0
#   scripts/restore-drill.sh clean   <연습 폴더>              고객 자료가 든 연습 폴더를 지운다 — 연습 뒤 꼭
#
#   ★ 공용 MySQL 을 쓰지 않는다 — 같은 판의 mysqld 를 연습 폴더 안에 따로 띄운다(소켓만 · 포트 없음 · binlog 끔).
#     개발 DB 에 부으면 binlog 가 수 GB 쌓여 서버 디스크를 채운다(12-20 두 번).
#   ★ PlanQ 서버를 띄우지 않는다 — 예약 작업·메일 발송이 돌 길이 없다. 대조는 전부 이 스크립트로.
#   ★ 무겁다(메모리 약 700MB): ~/dev-server/bin/mem-slot run planq-restore-drill 1200 -- scripts/restore-drill.sh restore …
set -euo pipefail
umask 077
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(dirname "$HERE")"
PROD=irene@87.106.78.146
SELF_HOST=irene@87.106.11.184
SSH="ssh -o BatchMode=yes -o ConnectTimeout=10"
CMD=${1:?fetch|restore|clean}; D=$(realpath -m "${2:?연습 폴더}")
RECV=$D/recv
ok() { echo "  ✅ $1"; }
bad() { echo "  ❌ $1"; FAILS=$((FAILS+1)); }
FAILS=0

counts_sql='SET SESSION group_concat_max_len=10000000; SELECT GROUP_CONCAT(CONCAT("SELECT ",QUOTE(table_name),",COUNT(*) FROM `",table_name,"`") ORDER BY table_name SEPARATOR " UNION ALL ") FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type="BASE TABLE"'
prod_counts() {
  $SSH $PROD 'P=$(cat /opt/planq/.db-password); export MYSQL_PWD="$P"; Q=$(mysql -uplanq_admin planq_prod_db -N -r); mysql -uplanq_admin planq_prod_db -N -e "$Q"' <<< "$counts_sql"
}

case "$CMD" in
fetch)
  [ ! -e "$RECV" ] || { echo "$RECV 가 이미 있다"; exit 1; }
  mkdir -p "$RECV/prod-planq"
  bash "$HERE/backup-key.sh" drill "$D/key"
  R=$($SSH $PROD 'umask 077; mktemp -d /tmp/planq-drill.XXXXXX')
  trap '$SSH $PROD "rm -rf $R"' EXIT
  scp -q -o BatchMode=yes "$HERE/lock-dump.sh" "$HERE/backup-planq-prod-db.sh" "$HERE/backup-planq-prod-files.py" "$D/key/public.asc" "$PROD:$R/"
  prod_counts > "$D/before.tsv"
  t=$(date +%s)
  $SSH $PROD "PLANQ_BK_PUBKEY=$R/public.asc PLANQ_BK_DIR=$R/db PLANQ_BK_LOG=$R/db.log PLANQ_BK_CROSS=$SELF_HOST:$RECV/prod-planq nice -n 10 ionice -c3 bash $R/backup-planq-prod-db.sh; rc=\$?; cat $R/db.log; exit \$rc"
  echo "DB 뜨기+보내기 $(( $(date +%s)-t ))초"
  prod_counts > "$D/after.tsv"
  t=$(date +%s)
  $SSH $PROD "PLANQ_BK_PUBKEY=$R/public.asc PLANQ_BK_STAGE=$R/stage PLANQ_BK_FILES_LOG=$R/files.log PLANQ_BK_FILES_CROSS=$SELF_HOST:$RECV/prod-planq-files nice -n 10 ionice -c3 python3 $R/backup-planq-prod-files.py"
  echo "첨부·Q note·설정 뜨기+보내기 $(( $(date +%s)-t ))초"
  ;;
restore)

  KEY=${PLANQ_DRILL_GPG_HOME:-$D/key/home}
  OUT=$D/out; rm -rf "$OUT" "$D/nokey" "$D/nokey-out" "$D/my"; T0=$(date +%s)
  SOCK=$D/my/s.sock
  stop() { gpgconf --homedir "$KEY" --kill all 2>/dev/null || true; if [ -s "$D/my/pid" ]; then kill "$(cat "$D/my/pid")" 2>/dev/null || true; for _ in $(seq 30); do [ -s "$D/my/pid" ] || break; sleep 1; done; fi; }
  trap stop EXIT
  echo "[1] 도착한 사본 검사"
  PLANQ_BK_RECV="$RECV" python3 "$HERE/check-planq-backups.py" | sed 's/^/  /' || bad "도착한 사본에 문제"

  echo "[2] 푸는 열쇠 없이 — 실패해야 한다"
  mkdir -p "$D/nokey"
  if python3 "$HERE/restore-planq-files.py" --recv "$RECV/prod-planq-files" --gpg-home "$D/nokey" --out "$D/nokey-out" >/dev/null 2>&1; then bad "열쇠 없이 풀렸다"; else ok "열쇠 없이는 풀리지 않음"; fi
  DBF=$(ls "$RECV"/prod-planq/db_*.sql.gz.gpg | tail -1)
  if gpg --homedir "$D/nokey" --batch --quiet -d "$DBF" >/dev/null 2>&1; then bad "DB 가 열쇠 없이 풀렸다"; else ok "DB 도 열쇠 없이는 안 풀림"; fi
  if gunzip -t "$DBF" 2>/dev/null; then bad "DB 가 압축만 된 평문"; else ok "DB 는 압축 파일로 안 열림(잠김)"; fi
  gpgconf --homedir "$D/nokey" --kill all 2>/dev/null || true

  echo "[3] 첨부·Q note·설정 되살리기"; t=$(date +%s)
  python3 "$HERE/restore-planq-files.py" --recv "$RECV/prod-planq-files" --gpg-home "$KEY" --out "$OUT" | sed 's/^/  /'
  FILES_SEC=$(( $(date +%s)-t ))
  # 되살린 것 50개를 무작위로 골라 **운영의 지금 파일**과 대조(목록끼리의 대조가 아니라)
  (cd "$OUT/files" && find backend/uploads -type f -print0 | shuf -z -n 50 > "$D/pick")
  (cd "$OUT/files" && xargs -0 sha256sum < "$D/pick" | sort) > "$D/pick.here"
  $SSH $PROD 'cd /opt/planq && xargs -0 sha256sum 2>/dev/null | sort' < "$D/pick" > "$D/pick.prod"
  n=$(comm -12 "$D/pick.here" "$D/pick.prod" | wc -l)
  [ "$n" -eq 50 ] && ok "무작위 첨부 50/50 이 운영 것과 같음" || bad "무작위 첨부 $n/50 만 같음"

  echo "[4] Q note DB"
  python3 - "$OUT/files/q-note/data" "$RECV/prod-planq-files/sets" <<'P' && ok "온전" || bad "Q note 문제"
import sqlite3,sys,os,json
d,s=sys.argv[1:]
c=sqlite3.connect(f'file:{d}/qnote.db?mode=ro',uri=True)
ok=c.execute('PRAGMA integrity_check').fetchone()[0]
t=[r[0] for r in c.execute("select name from sqlite_master where type='table' and name not like 'sqlite_%'")]
rows=sum(c.execute(f'select count(*) from "{x}"').fetchone()[0] for x in t)
n=sum(len(f) for _,_,f in os.walk(d+'/uploads'))
m=json.load(open(f'{s}/{max(x for x in os.listdir(s) if x.endswith(".json"))}'))['counts']['q-note/data/uploads']
print(f'  표 {len(t)} · 행 {rows} · 파일 {n}(보낸 수 {m}) · integrity {ok}')
sys.exit(0 if ok=='ok' and n==m and rows else 1)
P

  echo "[5] DB 되살리기 — 따로 띄운 mysqld"; t=$(date +%s)
  mkdir -p "$D/deb" "$D/my"
  if [ ! -x "$D/deb/x/usr/sbin/mysqld" ]; then (cd "$D/deb" && apt-get download mysql-server-core-8.0 >/dev/null 2>&1 && dpkg -x mysql-server-core-8.0*.deb x); fi
  M="$D/deb/x/usr/sbin/mysqld"
  OPT=(--no-defaults --datadir="$D/my/data" --lc-messages-dir="$D/deb/x/usr/share/mysql" --character-sets-dir="$D/deb/x/usr/share/mysql/charsets")
  "$M" "${OPT[@]}" --initialize-insecure --log-error="$D/my/err.log"
  "$M" "${OPT[@]}" --skip-networking --mysqlx=OFF --skip-log-bin --socket="$SOCK" --pid-file="$D/my/pid" --log-error="$D/my/err.log" \
       --innodb-buffer-pool-size=256M --innodb-flush-log-at-trx-commit=0 --innodb-doublewrite=0 --max-allowed-packet=256M --event-scheduler=OFF &
  MY=(mysql --no-defaults -uroot --socket="$SOCK" --max-allowed-packet=256M)
  for _ in $(seq 60); do "${MY[@]}" -e 'select 1' >/dev/null 2>&1 && break; sleep 1; done
  [ "$("${MY[@]}" -N -e 'select @@log_bin')" = 0 ] || { echo "binlog 가 켜져 있다 — 멈춤"; exit 1; }
  "${MY[@]}" -e 'create database drill character set utf8mb4'
  gpg --homedir "$KEY" --batch --quiet --pinentry-mode loopback --passphrase '' -d "$DBF" | gunzip | "${MY[@]}" drill
  DB_SEC=$(( $(date +%s)-t ))
  Q=$("${MY[@]}" drill -N -r <<< "$counts_sql"); "${MY[@]}" drill -N -e "$Q" > "$D/restored.tsv"
  python3 - "$D/before.tsv" "$D/after.tsv" "$D/restored.tsv" <<'P' && ok "표·행 수 맞음" || bad "표·행 수 다름"
import sys
b,a,r=[dict((l.split('\t')[0],int(l.split('\t')[1])) for l in open(p)) for p in sys.argv[1:]]
same=[t for t in b if b[t]==a.get(t)]
wrong=[t for t in b if t not in r or not min(b[t],a.get(t,b[t]))<=r[t]<=max(b[t],a.get(t,b[t]))]
print(f'  운영 표 {len(b)} · 되살린 표 {len(r)} · 되살린 행 {sum(r.values())} · 뜨는 동안 안 바뀐 표 {len(same)}(정확히 같아야 함) · 바뀐 표 {len(b)-len(same)}(앞뒤 수 사이여야 함)')
for t in wrong: print('  다름:',t,b[t],a.get(t),r.get(t))
sys.exit(1 if wrong or set(r)!=set(b) or not b else 0)
P

  echo "[6] 잠긴 메일 비밀번호 전부 — 되살린 열쇠로 풀리는지(값은 출력하지 않음)"
  "${MY[@]}" drill -N -r -e "select imap_password_encrypted from email_accounts where imap_password_encrypted is not null" > "$D/enc"
  KR="$OUT/conf/planq/secrets/keyring.json"
  NENC=$(grep -c . "$D/enc" || true)   # 0 이면 잰 것이 없다 — 실패(빈 값으로 «틀린 열쇠로는 안 풀림» 이 초록이던 것, 2027-01-01)
  unlock() { # <옛 열쇠> <열쇠 파일> <all|any> · all = 전부 풀림 · any = 하나라도 풀림
    (cd "$REPO/dev-backend" && env -i PATH="$PATH" HOME="$D" NODE_ENV=production EMAIL_ENCRYPTION_KEY="$1" PLANQ_KEYRING_PATH="$2" \
      node -e 'const L=require("fs").readFileSync(process.argv[1],"utf8").split("\n").filter(Boolean);const ok=(b)=>{try{const v=require("./services/encryption").decrypt(b);return !!v&&v!==b}catch{return false}};process.exit(L.length&&(process.argv[2]==="all"?L.every(ok):L.some(ok))?0:1)' "$D/enc" "$3" >/dev/null 2>&1); }
  EK=$(grep -E '^EMAIL_ENCRYPTION_KEY=' "$OUT/conf/planq/backend/.env" | head -1 | cut -d= -f2- | tr -d "\"'\r")
  [ "$NENC" -gt 0 ] && unlock "$EK" "$KR" all && ok "$NENC개 전부 풀림" || bad "메일 계정이 풀리지 않음"
  printf '{"current":1,"keys":{"1":"%s"}}' "$(openssl rand -hex 32)" > "$D/wrongring.json"
  if [ "$NENC" -eq 0 ]; then bad "잴 값이 없음"; elif unlock "$(openssl rand -hex 32)" "$D/wrongring.json" any; then bad "틀린 열쇠로도 풀렸다(검사가 거짓말)"; else ok "틀린 열쇠로는 안 풀림"; fi
  unset EK

  echo "[7] 잠긴 묶음에 평문이 없는지"
  # 설정의 실제 비밀 값(12자 이상)이 받은 폴더·운영 기록에 그대로 있는지 — 값은 출력하지 않는다
  grep -hE '^[A-Z0-9_]*(KEY|SECRET|PASSWORD|PASS|TOKEN)[A-Z0-9_]*=' "$OUT/conf/planq/backend/.env" "$OUT/conf/planq/q-note/.env" | cut -d= -f2- | tr -d "\"'\r" | awk 'length($0)>=12' | sort -u > "$D/vals"
  cat "$OUT/conf/planq/.db-password" >> "$D/vals"; echo >> "$D/vals"; sed -i '/^$/d' "$D/vals"
  grep -qF -f "$D/vals" "$OUT/conf/planq/backend/.env" || bad "평문 찾기 검사가 스스로 못 찾음"
  if grep -rqF -f "$D/vals" "$RECV/prod-planq-files" 2>/dev/null; then bad "잠긴 묶음에 평문 열쇠"; else ok "받은 묶음에 평문 열쇠 0 (비밀 값 $(wc -l < "$D/vals")개로 찾음)"; fi
  $SSH $PROD 'cat /opt/planq/logs/backup-planq-prod*.log' > "$D/prodlogs"
  if grep -qF -f "$D/vals" "$D/prodlogs"; then bad "기록에 평문 열쇠"; else ok "운영 백업 기록에 평문 열쇠 0"; fi
  rm -f "$D/vals" "$D/enc" "$D/prodlogs"

  echo "걸린 시간: 첨부·Q note·설정 ${FILES_SEC}초 · DB ${DB_SEC}초 · 전체 $(( $(date +%s)-T0 ))초"
  [ "$FAILS" = 0 ] && echo "✅ 연습 통과" || { echo "❌ 연습 실패 $FAILS"; exit 1; }
  ;;
clean)
  [ -d "$D/recv" ] || { echo "연습 폴더가 아니다: $D"; exit 1; }
  gpgconf --homedir "$D/key/home" --kill all 2>/dev/null || true
  rm -rf "$D"; echo "지움: $D" ;;
*) echo "fetch|restore|clean"; exit 1 ;;
esac
