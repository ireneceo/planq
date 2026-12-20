#!/usr/bin/env bash
# Cue 에이전트 스테이징 — 개발서버 안 별도 슬롯(설계 §5-2 선택지 A, Irene 승인 2026-12-15)
#
#   DB    planq_cue_staging_db (개발 DB 사본 · 자격 비움 · 고정 스냅숏)
#   서버  branch = feature/cue-agent 작업 폴더 → :3013   /   base = 비교 기준(main + 스테이징 스위치) → :3023
#   ★ 두 서버 모두 PLANQ_CRON_DISABLED=1 · PLANQ_OUTBOUND_DISABLED=1 · 외부 발송·AI 키를 뺀 env 로만 뜬다.
#   ★ 운영 DB 는 쓰지 않는다. 개발 DB(planq_dev_db)는 읽기(덤프)만 한다.
#
#   MCP   mcp = branch 작업 폴더의 mcp/server.js → :3015 (PORT=3013 백엔드에 붙는다 · env.branch 와 같은 값 · 2단계)
#   사용: scripts/cue-staging.sh snapshot | restore | start <branch|base|mcp> [env…] | stop <branch|base|mcp|all> | status
#   (DB 를 처음 만드는 일은 DB 관리자 권한 — `sudo mysql` 한 줄, 작업기록 참고)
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

# 서버용 env — 개발 .env 에서 발송·AI·외부 자격을 빼고 스테이징 값으로 덮는다
make_env() { # $1 port  $2 out
  grep -vE '^(PORT|DB_NAME|NODE_ENV|SMTP_[A-Z_]*|OPENAI_API_KEY|GOOGLE_CLIENT_SECRET|VAPID_PRIVATE_KEY|APNS_[A-Z0-9_]*|FCM_[A-Z_]*|DEEPGRAM_API_KEY|DEV_LOGIN_SECRET|KAKAO_REST_API_KEY|GOOGLE_PLACES_API_KEY|MAIL_RELAY_URL|QMAIL_FORWARD_ENABLED|EMAIL_SENDING_ENABLED|DEMO_CAPTURE_PASSWORD|JWT_SECRET|JWT_REFRESH_SECRET|CUE_AGENT_[A-Z_]*|PLANQ_[A-Z_]*_DISABLED)=' "$DEVENV" > "$2"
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
  chmod 600 "$2"
  for k in JWT_SECRET JWT_REFRESH_SECRET; do
    if [ "$(grep "^$k=" "$2" | cut -d= -f2-)" = "$(grep "^$k=" "$DEVENV" | cut -d= -f2-)" ]; then echo "스테이징 $k 가 개발 서버와 같다 — 멈춘다"; exit 1; fi
  done
}

case "${1:-}" in
  snapshot)   # 개발 DB → 덤프 파일(읽기만)
    C=$(mycnf)
    mysqldump --defaults-extra-file="$C" --single-transaction --no-tablespaces --routines=false --set-gtid-purged=OFF "$(val DB_NAME)" | gzip > "$DATA/dev-snapshot.sql.gz"
    ls -la "$DATA/dev-snapshot.sql.gz" ;;
  restore)    # 덤프 → 스테이징 DB(통째로 갈아엎음) → 자격 비우기 → Cue 표 마이그레이션
    C=$(mycnf)
    [ -f "$DATA/dev-snapshot.sql.gz" ] || { echo "snapshot 먼저"; exit 1; }
    mysql --defaults-extra-file="$C" -e "SELECT 1" "$SDB" >/dev/null || { echo "$SDB 접근 불가 — DB 관리자 권한으로 먼저 만들어야 한다"; exit 1; }
    tables=$(mysql --defaults-extra-file="$C" -N -e "SET SESSION group_concat_max_len=1000000; SELECT GROUP_CONCAT(CONCAT('\`',TABLE_NAME,'\`')) FROM information_schema.TABLES WHERE TABLE_SCHEMA='$SDB'")
    if [ "$tables" != "NULL" ] && [ -n "$tables" ]; then mysql --defaults-extra-file="$C" "$SDB" -e "SET FOREIGN_KEY_CHECKS=0; DROP TABLE $tables; SET FOREIGN_KEY_CHECKS=1;"; fi
    gunzip -c "$DATA/dev-snapshot.sql.gz" | mysql --defaults-extra-file="$C" "$SDB"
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
    if [ "$who" = mcp ]; then
      # MCP 는 branch 서버의 env 를 그대로 쓰고 MCP_PORT 만 더한다(플래그 판정이 같아야 시작한다 — 다르면 일부러 따로 KEY=VAL 로)
      [ -f "$DATA/env.branch" ] || { echo "branch 먼저"; exit 1; }
      cp "$DATA/env.branch" "$DATA/env.mcp"; echo "MCP_PORT=3015" >> "$DATA/env.mcp"
      for kv in "$@"; do echo "$kv" >> "$DATA/env.mcp"; done; chmod 600 "$DATA/env.mcp"
      name=planq-cue-stg-mcp
      if pm2 describe "$name" >/dev/null 2>&1; then echo "$name 이미 있음 — stop 먼저"; exit 1; fi
      (cd "$BR/dev-backend" && DOTENV_CONFIG_PATH="$DATA/env.mcp" pm2 start mcp/server.js --name "$name" --cwd "$BR/dev-backend" --node-args="-r dotenv/config" --no-autorestart --output "$DATA/mcp.log" --error "$DATA/mcp.log" >/dev/null)
      for i in $(seq 1 60); do curl -s -o /dev/null "http://127.0.0.1:3015/.well-known/oauth-authorization-server" && { echo "mcp :3015 뜸"; exit 0; }; pm2 describe "$name" 2>/dev/null | grep -q "status.*online" || break; sleep 1; done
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
    for i in $(seq 1 90); do curl -s -o /dev/null "http://127.0.0.1:$port/api/health" && { echo "$who :$port 뜸 ($name)"; exit 0; }; sleep 1; done
    echo "$who 안 뜸 — $DATA/$who.log"; tail -20 "$DATA/$who.log"; exit 1 ;;
  stop)
    for who in $( [ "${2:-all}" = all ] && echo "branch base mcp" || echo "$2" ); do
      pm2 delete "planq-cue-stg-$who" >/dev/null 2>&1 && echo "$who 멈춤" || true
    done ;;
  status)
    for who in branch base mcp; do pm2 describe "planq-cue-stg-$who" >/dev/null 2>&1 && echo "$who 떠 있음" || echo "$who 꺼짐"; done ;;
  *) sed -n 2,12p "$0"; exit 1 ;;
esac
