# wait-verify.sh — 밤 예약 검사가 «묶음 검증» 과 겹치지 않게 기다린다 (2027-01-02 · ~/dev-server/DEPLOY_SCOPE_PLAN.md 2절)
#   왜: 묶음 검증 방과 밤 검사가 같은 시험 계정·요청 한도를 나눠 써서 검증이 제품과 상관없이 떨어졌다.
#   누가: **방 밖 예약 실행(cron)일 때만.** 작업방 안(CLAUDE_JOB_DIR·CLAUDECODE)에서 부른 검사는 그대로 돈다 —
#     검증 방이 부른 검사가 «검증이 끝나길» 기다리면 서로 영영 기다린다.
#   잠금: 기다리는 동안 순찰 잠금(fd 9)을 내놓는다 — 쥔 채 기다리면 검증 방이 부른 full-sweep 이 그 잠금에서 막혀 같은 꼴이 된다.
#
#   사용: . scripts/e2e/lib/wait-verify.sh;  wait_verify <최대 초> <이름> <기록 파일>
#     0 = 비었음(또는 해당 없음) · 75 = 시간 넘음(부른 쪽이 그만둔다). 잠금을 쥐고 불렀으면 0 일 때 다시 쥔 채로 돌아온다.
#   시험용: DEPLOY_BUSY_BIN (가짜 deploy-busy)
wait_verify() {
  local max=$1 who=$2 logf=$3 bin=${DEPLOY_BUSY_BIN:-$HOME/dev-server/bin/deploy-busy} rc t0 held=0
  [ -n "${CLAUDE_JOB_DIR:-}${CLAUDECODE:-}" ] && return 0
  [ -x "$bin" ] || return 0
  "$bin" wait --verify 0 2>/dev/null; rc=$?      # 0초 = 지금 비었나만 본다
  [ "$rc" = 75 ] || return 0                      # 75 만 «겹침» — 도구 고장(다른 코드)은 검사를 세우지 않는다
  [ "$max" -gt 0 ] || return 75
  echo "$(date -u +%FT%TZ) [wait-verify] $who — 묶음 검증(또는 배포)이 도는 중 · 끝날 때까지 기다린다(최대 ${max}초)" >> "$logf"
  [ -e /proc/$$/fd/9 ] && { held=1; flock -u 9; }
  t0=$(date +%s)
  "$bin" wait --verify "$max" 2>/dev/null; rc=$?
  if [ "$rc" = 75 ]; then
    echo "$(date -u +%FT%TZ) [wait-verify] $who — ${max}초 기다렸는데 안 끝남 · 그만둠(75)" >> "$logf"; return 75
  fi
  [ "$held" = 1 ] && flock 9                      # 그 사이 방이 부른 검사가 쥐고 있으면 그것까지 끝난 뒤
  echo "$(date -u +%FT%TZ) [wait-verify] $who — 비었음($(( $(date +%s) - t0 ))초 기다림)" >> "$logf"
  return 0
}
