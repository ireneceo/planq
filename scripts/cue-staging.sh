#!/usr/bin/env bash
# Cue 에이전트 스테이징 — 개발서버 안 별도 슬롯(설계 §5-2 선택지 A, Irene 승인 2026-12-15)
#
#   DB    planq_cue_staging_db (개발 DB 사본 · 자격 비움 · 고정 스냅숏)
#   서버  branch = feature/cue-agent 작업 폴더 → :3013   /   base = 비교 기준(main + 스테이징 스위치) → :3023
#   ★ 두 서버 모두 PLANQ_CRON_DISABLED=1 · PLANQ_OUTBOUND_DISABLED=1 · 외부 발송·AI 키를 뺀 env 로만 뜬다.
#   ★ 운영 DB 는 쓰지 않는다. 개발 DB(planq_dev_db)는 읽기(덤프)만 한다.
#
#   MCP   mcp = branch 작업 폴더의 mcp/server.js → :3015 (PORT=3013 백엔드에 붙는다 · env.branch 와 같은 값 · 2단계)
#   사용: scripts/cue-staging.sh snapshot | restore | start <branch|base|mcp> [env…] | stop <branch|base|mcp|all> | status | dbuser
#   (DB 를 처음 만드는 일은 DB 관리자 권한 — `sudo mysql` 한 줄, 작업기록 참고)
#
#   ★ binlog 를 남기지 않는다 (2026-12-21 · 12-20 하루 binlog ~500개 = 88G → 디스크 100%. 원인 = restore 한 번에
#      덤프 적재 + 자격 비우기 30만 행 UPDATE 가 수 GB 씩 binlog 로). 사본은 복구 대상이 아니다.
#      사본에 쓰는 것은 전용 DB 계정 planq_cue_stg(스테이징 DB 만 + 세션 binlog 끄기 권한)로, 세션마다 sql_log_bin=0.
#      계정이 없으면 restore 는 멈춘다(`dbuser` 가 만들 명령을 알려 줌). 일부러 binlog 를 남기며 돌리려면 CUE_STAGING_ALLOW_BINLOG=1.
#   ★ 서버는 시험이 끝나도 떠 있지 않게 — start 뒤 CUE_STAGING_TTL_H 시간(기본 6)이 지나면 저절로 멈춘다(0 = 끄지 않음).
set -euo pipefail
ROOT=/opt/planq
BR=$ROOT/.claude/worktrees/cue-agent
BASE=$ROOT/.claude/worktrees/cue-base
DATA=$ROOT/.claude/worktrees/cue-staging-data
DEVENV=$ROOT/dev-backend/.env
SDB=planq_cue_staging_db
mkdir -p "$DATA"; chmod 700 "$DATA"

val() { grep -E "^$1=" "$DEVENV" | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
mycnf() {
  local f="$DATA/my.cnf"
  printf '[client]\nuser=%s\npassword=%s\nhost=%s\nport=%s\n' "$(val DB_USER)" "$(val DB_PASSWORD)" "$(val DB_HOST)" "$(val DB_PORT || echo 3306)" > "$f"
  chmod 600 "$f"; echo "$f"
}
# 스테이징 전용 계정(binlog 끄기) — $DATA/db.staging 에 STG_DB_USER·STG_DB_PASSWORD. 없으면 비어 있음.
STGU=planq_cue_stg
stg_ready() { [ -f "$DATA/db.staging" ]; }
stg_val() { grep -E "^$1=" "$DATA/db.staging" | head -1 | cut -d= -f2-; }
stg_cnf() {
  local f="$DATA/my-stg.cnf"
  printf '[client]\nuser=%s\npassword=%s\nhost=%s\nport=%s\n' "$(stg_val STG_DB_USER)" "$(stg_val STG_DB_PASSWORD)" "$(val DB_HOST)" "$(val DB_PORT || echo 3306)" > "$f"
  chmod 600 "$f"; echo "$f"
}

# 서버용 env — 개발 .env 에서 발송·AI·외부 자격을 빼고 스테이징 값으로 덮는다
make_env() { # $1 port  $2 out
  grep -vE '^(PORT|DB_NAME|NODE_ENV|SMTP_[A-Z_]*|OPENAI_API_KEY|GOOGLE_CLIENT_SECRET|VAPID_PRIVATE_KEY|APNS_[A-Z0-9_]*|FCM_[A-Z_]*|DEEPGRAM_API_KEY|DEV_LOGIN_SECRET|AI_USAGE_PUSH_[A-Z]*|KAKAO_REST_API_KEY|GOOGLE_PLACES_API_KEY|MAIL_RELAY_URL|QMAIL_FORWARD_ENABLED|EMAIL_SENDING_ENABLED|DEMO_CAPTURE_PASSWORD|JWT_SECRET|JWT_REFRESH_SECRET|CUE_AGENT_[A-Z_]*|PLANQ_[A-Z_]*_DISABLED)=' "$DEVENV" > "$2"
  # 로그인 열쇠는 개발 서버와 나눈다 — 같으면 dev 토큰이 스테이징(cue.dev)에서, 스테이징 토큰이 dev 에서 통한다. 스테이징 열쇠는 한 번 만들어 둔다(base·branch 같은 값).
  [ -f "$DATA/jwt.staging" ] || { umask 077; printf 'JWT_SECRET=%s\nJWT_REFRESH_SECRET=%s\n' "$(openssl rand -hex 48)" "$(openssl rand -hex 48)" > "$DATA/jwt.staging"; }
  cat "$DATA/jwt.staging" >> "$2"
  cat >> "$2" <<EOV
NODE_ENV=development
PORT=$1
DB_NAME=$SDB
EMAIL_SENDING_ENABLED=0
PLANQ_CRON_DISABLED=1
PLANQ_OUTBOUND_DISABLED=1
EOV
  if stg_ready; then
    # 같은 키가 두 번이면 dotenv 는 첫 값을 쓴다 — 개발 DB 계정 줄을 먼저 빼고 넣는다
    sed -i -E '/^(DB_USER|DB_PASSWORD|DB_SESSION_NO_BINLOG)=/d' "$2"
    printf 'DB_USER=%s\nDB_PASSWORD=%s\nDB_SESSION_NO_BINLOG=1\n' "$(stg_val STG_DB_USER)" "$(stg_val STG_DB_PASSWORD)" >> "$2"
  fi
  chmod 600 "$2"
  for k in JWT_SECRET JWT_REFRESH_SECRET; do
    if [ "$(grep "^$k=" "$2" | cut -d= -f2-)" = "$(grep "^$k=" "$DEVENV" | cut -d= -f2-)" ]; then echo "스테이징 $k 가 개발 서버와 같다 — 멈춘다"; exit 1; fi
  done
}

# 시험이 끝나도 서버가 떠 있지 않게 — start 뒤 TTL 시간이 지나면 같은 프로세스(pid 그대로)일 때만 멈춘다
reap_later() { # $1 pm2 이름
  local h=${CUE_STAGING_TTL_H:-6} id
  [ "$h" = 0 ] && return 0
  id=$(pm2 pid "$1" 2>/dev/null || true)
  setsid nohup bash -c "sleep $((h*3600)); [ \"\$(pm2 pid $1 2>/dev/null)\" = '$id' ] && pm2 delete $1 >/dev/null 2>&1 && echo \"\$(date -u +%FT%TZ) $1 ${h}시간 지나 멈춤\" >> '$DATA/auto-stop.log'" >/dev/null 2>&1 </dev/null &
  echo "  (${h}시간 뒤 저절로 멈춤 · CUE_STAGING_TTL_H=0 이면 안 멈춤)"
}

case "${1:-}" in
  snapshot)   # 개발 DB → 덤프 파일(읽기만)
    C=$(mycnf)
    mysqldump --defaults-extra-file="$C" --single-transaction --no-tablespaces --routines=false --set-gtid-purged=OFF "$(val DB_NAME)" | gzip > "$DATA/dev-snapshot.sql.gz"
    ls -la "$DATA/dev-snapshot.sql.gz" ;;
  dbuser)     # 전용 계정을 만들 SQL 을 쓰고, Irene 가 붙여 넣을 sudo 한 줄을 보여 준다(비밀번호는 화면에 안 나옴)
    if ! stg_ready; then umask 077; printf 'STG_DB_USER=%s\nSTG_DB_PASSWORD=%s\n' "$STGU" "$(openssl rand -hex 24)" > "$DATA/db.staging"; fi
    umask 077
    cat > "$DATA/db-user.sql" <<EOS
CREATE USER IF NOT EXISTS '$STGU'@'localhost' IDENTIFIED BY '$(stg_val STG_DB_PASSWORD)';
ALTER USER '$STGU'@'localhost' IDENTIFIED BY '$(stg_val STG_DB_PASSWORD)';
GRANT ALL PRIVILEGES ON \`$SDB\`.* TO '$STGU'@'localhost';
GRANT SESSION_VARIABLES_ADMIN ON *.* TO '$STGU'@'localhost';
EOS
    echo "붙여 넣을 명령: sudo mysql < $DATA/db-user.sql"
    echo "확인: scripts/cue-staging.sh status  (binlog 끔 = 예)" ;;
  restore)    # 덤프 → 스테이징 DB(통째로 갈아엎음) → 자격 비우기 → Cue 표 마이그레이션
    [ -f "$DATA/dev-snapshot.sql.gz" ] || { echo "snapshot 먼저"; exit 1; }
    if stg_ready; then
      grep -q DB_SESSION_NO_BINLOG "$BR/dev-backend/config/database.js" || { echo "$BR 코드에 binlog 끄기 고리가 없다(config/database.js) — main 을 받아 오고 다시"; exit 1; }
      C=$(stg_cnf)
      NB=(--init-command="SET SESSION sql_log_bin=0")
      [ "$(mysql --defaults-extra-file="$C" "${NB[@]}" -N -e 'SELECT @@SESSION.sql_log_bin' "$SDB")" = 0 ] || { echo "binlog 를 못 끈다 — 'sudo mysql < $DATA/db-user.sql' 먼저"; exit 1; }
    elif [ "${CUE_STAGING_ALLOW_BINLOG:-}" = 1 ]; then
      C=$(mycnf); NB=(); echo "★ binlog 를 남기며 복원한다(CUE_STAGING_ALLOW_BINLOG=1) — 한 번에 수 GB"
    else
      echo "스테이징 전용 DB 계정이 없다 — 이대로 복원하면 binlog 가 수 GB 쌓인다(12-20 디스크 100%)."
      echo "scripts/cue-staging.sh dbuser 를 돌리고 그 sudo 한 줄을 먼저. (일부러 binlog 를 남기려면 CUE_STAGING_ALLOW_BINLOG=1)"; exit 1
    fi
    mysql --defaults-extra-file="$C" -e "SELECT 1" "$SDB" >/dev/null || { echo "$SDB 접근 불가 — DB 관리자 권한으로 먼저 만들어야 한다"; exit 1; }
    tables=$(mysql --defaults-extra-file="$C" -N -e "SET SESSION group_concat_max_len=1000000; SELECT GROUP_CONCAT(CONCAT('\`',TABLE_NAME,'\`')) FROM information_schema.TABLES WHERE TABLE_SCHEMA='$SDB'")
    if [ "$tables" != "NULL" ] && [ -n "$tables" ]; then mysql --defaults-extra-file="$C" "${NB[@]}" "$SDB" -e "SET FOREIGN_KEY_CHECKS=0; DROP TABLE $tables; SET FOREIGN_KEY_CHECKS=1;"; fi
    gunzip -c "$DATA/dev-snapshot.sql.gz" | mysql --defaults-extra-file="$C" "${NB[@]}" "$SDB"
    # 마음 날씨(본인만 보는 기록 · D158) — 스테이징은 개발 서버와 같은 열쇠라 암호문도 풀린다. 사본에는 두지 않는다.
    for t in mind_weather_entries mind_weather_prefs; do
      if [ "$(mysql --defaults-extra-file="$C" -N -e "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='$SDB' AND TABLE_NAME='$t'")" = 1 ]; then mysql --defaults-extra-file="$C" "${NB[@]}" "$SDB" -e "DELETE FROM $t"; fi
    done
    make_env 3013 "$DATA/env.scrub"
    (cd "$BR/dev-backend" && DOTENV_CONFIG_PATH="$DATA/env.scrub" node -r dotenv/config scripts/cue-staging/scrub.js)
    (cd "$BR/dev-backend" && DOTENV_CONFIG_PATH="$DATA/env.scrub" node -r dotenv/config scripts/migrate-cue-agent.js)
    # 덤프가 main 의 새 칸보다 오래됐을 때 — 그 칸을 읽는 코드가 깨지지 않게 멱등 마이그레이션만 더 돈다(스테이징 DB 에만)
    for m in migrate-mail-viewers.js; do
      [ -f "$BR/dev-backend/scripts/$m" ] && (cd "$BR/dev-backend" && DOTENV_CONFIG_PATH="$DATA/env.scrub" node -r dotenv/config "scripts/$m")
    done
    touch "$DATA/fresh" ;;   # 골든 read/write 는 이 표지를 한 번 쓰고 지운다 — restore 없이 두 번 재면 읽기 부작용(열어봄 표시)이 차이로 나온다
  start)      # start branch|base [KEY=VAL …]  (Cue 켜기: CUE_AGENT_ENABLED=1 CUE_AGENT_WORKSPACE_IDS=6)
    who=${2:?branch|base|mcp}; shift 2
    if stg_ready && [ "$(mysql --defaults-extra-file="$(stg_cnf)" --init-command='SET SESSION sql_log_bin=0' -N -e 'SELECT @@SESSION.sql_log_bin' "$SDB" 2>/dev/null)" != 0 ]; then
      echo "전용 계정 $STGU 로 binlog 를 못 끈다 — 'sudo mysql < $DATA/db-user.sql' 먼저"; exit 1; fi
    if [ "$who" = mcp ]; then
      # MCP 는 branch 서버의 env 를 그대로 쓰고 MCP_PORT 만 더한다(플래그 판정이 같아야 시작한다 — 다르면 일부러 따로 KEY=VAL 로)
      [ -f "$DATA/env.branch" ] || { echo "branch 먼저"; exit 1; }
      cp "$DATA/env.branch" "$DATA/env.mcp"; echo "MCP_PORT=3015" >> "$DATA/env.mcp"
      for kv in "$@"; do echo "$kv" >> "$DATA/env.mcp"; done; chmod 600 "$DATA/env.mcp"
      name=planq-cue-stg-mcp
      if pm2 describe "$name" >/dev/null 2>&1; then echo "$name 이미 있음 — stop 먼저"; exit 1; fi
      (cd "$BR/dev-backend" && DOTENV_CONFIG_PATH="$DATA/env.mcp" pm2 start mcp/server.js --name "$name" --cwd "$BR/dev-backend" --node-args="-r dotenv/config" --no-autorestart --output "$DATA/mcp.log" --error "$DATA/mcp.log" >/dev/null)
      for i in $(seq 1 60); do curl -s -o /dev/null "http://127.0.0.1:3015/.well-known/oauth-authorization-server" && { echo "mcp :3015 뜸"; reap_later "$name"; exit 0; }; pm2 describe "$name" 2>/dev/null | grep -q "status.*online" || break; sleep 1; done
      echo "mcp 안 뜸 — $DATA/mcp.log"; tail -5 "$DATA/mcp.log"; exit 1
    fi
    if [ "$who" = branch ]; then dir=$BR/dev-backend; port=3013; else dir=$BASE/dev-backend; port=3023; fi
    [ -d "$dir" ] || { echo "$dir 없음"; exit 1; }
    [ -e "$dir/node_modules" ] || ln -s $ROOT/dev-backend/node_modules "$dir/node_modules"
    make_env $port "$DATA/env.$who"
    for kv in "$@"; do echo "$kv" >> "$DATA/env.$who"; done
    # PM2 로 띄운다(server.js 가 PM2 밖 실행을 거절한다) — 이름 planq-cue-stg-<who>. pm2 save 는 하지 않는다(재부팅 뒤 안 살아남).
    [ -e "$dir/.env" ] && { echo "$dir/.env 있음 — 자격 제외 목록이 무력화된다. 지우고 다시"; exit 1; }
    name=planq-cue-stg-$who
    if pm2 describe "$name" >/dev/null 2>&1; then echo "$name 이미 있음 — stop 먼저"; exit 1; fi
    (cd "$dir" && DOTENV_CONFIG_PATH="$DATA/env.$who" pm2 start server.js --name "$name" --cwd "$dir" --node-args="-r dotenv/config" --no-autorestart --output "$DATA/$who.log" --error "$DATA/$who.log" >/dev/null)
    for i in $(seq 1 90); do curl -s -o /dev/null "http://127.0.0.1:$port/api/health" && { echo "$who :$port 뜸 ($name)"; reap_later "$name"; exit 0; }; sleep 1; done
    echo "$who 안 뜸 — $DATA/$who.log"; tail -20 "$DATA/$who.log"; exit 1 ;;
  stop)
    for who in $( [ "${2:-all}" = all ] && echo "branch base mcp" || echo "$2" ); do
      pm2 delete "planq-cue-stg-$who" >/dev/null 2>&1 && echo "$who 멈춤" || true
    done ;;
  status)
    for who in branch base mcp; do pm2 describe "planq-cue-stg-$who" >/dev/null 2>&1 && echo "$who 떠 있음" || echo "$who 꺼짐"; done
    if stg_ready && [ "$(mysql --defaults-extra-file="$(stg_cnf)" --init-command='SET SESSION sql_log_bin=0' -N -e 'SELECT @@SESSION.sql_log_bin' "$SDB" 2>/dev/null)" = 0 ]; then echo "binlog 끔: 예 (전용 계정 $STGU)"; else echo "binlog 끔: 아니오 — scripts/cue-staging.sh dbuser"; fi ;;
  *) sed -n 2,12p "$0"; exit 1 ;;
esac
