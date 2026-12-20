#!/usr/bin/env bash
# Cue 스테이징 OFF 골든 — main(cue-base worktree) :3023 vs 이 브랜치 :3013, 플래그 끔.
#   읽기·쓰기 골든 diff + 꺼짐 검사(check-stage5-off). 하나라도 실패면 exit 1.
#   ★ restore 두 번 = MySQL 변경 기록 ≈2GB — 디스크 90% 넘으면 하지 않는다.
#   사용: bash scripts/cue-staging-golden.sh [결과 폴더]
set -e
W=$(cd "$(dirname "$0")/.." && pwd); S=$W/scripts/cue-staging.sh
D=/opt/planq/.claude/worktrees/cue-staging-data; T=${1:-$D/golden}; mkdir -p "$T"
USE=$(df --output=pcent / | tail -1 | tr -dc 0-9); [ "$USE" -lt 90 ] || { echo "디스크 ${USE}% — 멈춤"; exit 2; }
cd "$W/dev-backend"; RC=0
run() { # $1 = base|branch  $2 = port
  bash "$S" stop all >/dev/null 2>&1 || true
  timeout 300 bash "$S" restore >"$D/restore.out" 2>&1 || { tail -5 "$D/restore.out"; exit 1; }
  timeout 120 bash "$S" start "$1" >"$D/start.out" 2>&1 || { cat "$D/start.out"; exit 1; }
  DOTENV_CONFIG_PATH=$D/env.scrub timeout 600 node -r dotenv/config scripts/cue-staging/golden.js read "http://127.0.0.1:$2" "$T/g-$1-read.json"
  DOTENV_CONFIG_PATH=$D/env.scrub timeout 600 node -r dotenv/config scripts/cue-staging/golden.js write "http://127.0.0.1:$2" "$T/g-$1-write.json"
  if [ "$1" = branch ]; then
    DOTENV_CONFIG_PATH=$D/env.scrub timeout 120 node -r dotenv/config scripts/cue-staging/check-stage5-off.js "http://127.0.0.1:$2" || RC=1
  fi
}
run base 3023; run branch 3013
bash "$S" stop all >/dev/null 2>&1 || true
echo READ;  node scripts/cue-staging/golden.js diff "$T/g-base-read.json" "$T/g-branch-read.json" || RC=1
echo WRITE; node scripts/cue-staging/golden.js diff "$T/g-base-write.json" "$T/g-branch-write.json" || RC=1
exit $RC
