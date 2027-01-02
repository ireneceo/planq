#!/usr/bin/env bash
# full-sweep.sh — 등록된 검사(run.js SUITES) **전부**를 하나씩 돌린다 (2026-10-07).
#
#   왜: 검사는 125개가 넘게 있는데, 평소에는 «이번에 고친 곳» 검사만 돌렸다(/검증 필수는 tenant,toggles 둘뿐).
#     그래서 A 를 고치다 B 화면이 깨지면 B 검사는 아무도 안 돌려 사용자가 먼저 만났다.
#     매일 밤 순찰(patrol)도 버튼만 누르고 기능 검사는 안 돌렸다.
#   어떻게: 스위트마다 따로 프로세스(한 스위트가 죽어도 다음이 돈다) · 시작 전 메모리 여유를 기다린다 ·
#     순찰과 같은 잠금을 써서 둘이 겹치지 않는다 · 상태를 바꾸는 스위트(toggles)는 맨 뒤.
#   결과: logs/sweep/<날짜>/<스위트>.log + summary.md(사람이 읽는 표) + summary.json(상황판·개발시작이 읽는다)
#
#   사용: scripts/e2e/full-sweep.sh              # 전부
#         SWEEP_ONLY=mobile,tabs scripts/e2e/full-sweep.sh
#         SWEEP_SKIP=gdrivesync scripts/e2e/full-sweep.sh
set -o pipefail
cd /opt/planq || exit 1
# 낮은 일 — 메모리 자리표 줄에서 작업방 일(빌드·시험) 뒤에 선다(2026-12-15 · 서버 mem-slot-low.list 에도 있지만 목록이 바뀌어도 유지).
#   스위트마다 run.js 를 따로 띄우므로 스위트 사이에 자리를 내놓는다. 줄에서 오래 서서 75 로 끝난 스위트는 summary 에 «미측정».
export MEM_SLOT_LOW=1
D=${SWEEP_DATE:-$(date -u +%F)}
OUT=logs/sweep/$D
mkdir -p "$OUT"
LOCK=/opt/planq/logs/patrol/patrol-lock.log
mkdir -p logs/patrol logs/sweep
# 묶음 검증과 겹치지 않게(2027-01-02 · lib/wait-verify.sh) — 예약 실행일 때만. 시작 전(배포 게이트 미리보기도 요청 한도를 쓴다)과 스위트마다 본다.
. scripts/e2e/lib/wait-verify.sh
VERIFY_WAIT=${VERIFY_WAIT:-10800}
wait_verify "$VERIFY_WAIT" sweep logs/sweep/cron.log || { echo "$(date -u +%FT%TZ) sweep $D skip: batch verify still running" >> logs/sweep/cron.log; exit 75; }
exec 9>"$LOCK"
# 순찰이 돌고 있으면 끝날 때까지 기다린다(겹치면 둘 다 메모리 부족으로 죽는다)
flock 9

ALL=$(node -e "
const src=require('fs').readFileSync('scripts/e2e/run.js','utf8');
const body=src.slice(src.indexOf('const SUITES = {'), src.indexOf('};', src.indexOf('const SUITES = {')));
const keys=[...body.matchAll(/^\s+([a-z0-9]+):\s*\(\)\s*=>/gm)].map(m=>m[1]);
console.log(keys.join(' '));")
LAST="toggles"           # 플랫폼 설정을 잠깐 뒤집는다 — 맨 뒤
EXCLUDE=" patrol midwidth "       # 순찰은 매일 밤 따로 돈다 · midwidth 는 넷으로 나눈 midwidth1~4 로 돈다(한 번에는 20분을 넘는다)
SKIP=" ${SWEEP_SKIP//,/ } "
if [ -n "$SWEEP_ONLY" ]; then LIST=$(echo " ${SWEEP_ONLY//,/ } " | sed 's/ deploygate / /g'); else
  LIST=""
  for k in $ALL; do
    case "$EXCLUDE$SKIP" in *" $k "*) continue;; esac
    [ "$k" = "$LAST" ] && continue
    LIST="$LIST $k"
  done
  case "$SKIP" in *" $LAST "*) ;; *) LIST="$LIST $LAST";; esac
fi

wait_mem() {   # 쓸 수 있는 메모리가 1.6GB 넘을 때까지 (최대 20분)
  for _ in $(seq 1 120); do
    a=$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)
    [ "$a" -ge 1600 ] && return 0
    sleep 10
  done
  return 1
}

: > "$OUT/progress.txt"
# 배포 게이트 미리보기(2026-11-18) — 운영 배포의 «코드 게이트»(health-check 전체·불변식 가드)를 그대로 미리 돌린다.
#   배포 실패 5번 중 4번이 이 게이트의 데이터·상태 검사였고 배포 버튼을 눌러야 처음 드러났다 → 매일 밤 꺼내 아침 방이 고친다.
#   맨 앞에 둔다: 다른 스위트가 남긴 카나리 행·한도 소모와 겹치지 않게. 결과는 «deploygate» 한 줄로 summary 에 실린다.
RUN_GATE=1
[ -n "$SWEEP_ONLY" ] && { case " ${SWEEP_ONLY//,/ } " in *" deploygate "*) ;; *) RUN_GATE=0;; esac; }
case "$SKIP" in *" deploygate "*) RUN_GATE=0;; esac
if [ "$RUN_GATE" = 1 ]; then
  t0=$(date +%s)
  timeout 1800 node scripts/deploy-gate-preview.js > "$OUT/deploygate.log" 2>&1
  rc=$?; t1=$(date +%s)
  tf=$(grep -a '총 실패' "$OUT/deploygate.log" | tail -1 | grep -oE '[0-9]+' | head -1)
  echo "deploygate rc=$rc fail=${tf:-?} sec=$((t1-t0))" >> "$OUT/progress.txt"
fi
# 개발 서버가 마지막으로 켜진 시각 — 스위트 앞뒤로 달라지면 도는 사이 재시작한 것(자정에 기록 파일이 바뀌어도 시각으로 견준다)
boot_at() { ls -t logs/dev-backend-out*.log 2>/dev/null | head -3 | xargs -r grep -ah 'PlanQ server running' | cut -c1-19 | sort | tail -1; }
run_suite() {   # $1 스위트 · 결과 → rc tf sec rebooted
  local t0 b0; b0=$(boot_at); t0=$(date +%s)
  timeout ${SWEEP_TIMEOUT:-1200} node scripts/e2e/run.js --suite "$1" > "$OUT/$1.log" 2>&1
  rc=$?
  sec=$(( $(date +%s) - t0 ))
  tf=$(grep -a '총 실패' "$OUT/$1.log" | tail -1 | grep -oE '[0-9]+' | head -1)
  rebooted=0; [ "$(boot_at)" != "$b0" ] && rebooted=1
}
# 기다리는 동안 잠금을 내놓으므로 방이 부른 전체 검사가 같은 날짜 폴더의 progress.txt 를 새로 쓸 수 있다 → 내 기록을 들고 있다가 되돌린다
VSTOP=0
hold_verify() {   # $1 스위트 · 75 = 그만둔다
  local keep rc; keep=$(cat "$OUT/progress.txt")
  wait_verify "$VERIFY_WAIT" "sweep:$1" logs/sweep/cron.log; rc=$?
  [ "$(cat "$OUT/progress.txt")" = "$keep" ] || printf '%s\n' "$keep" > "$OUT/progress.txt"
  [ "$rc" = 0 ] || { echo "$1 verify-wait-timeout (나머지 건너뜀)" >> "$OUT/progress.txt"; VSTOP=1; }
  return $rc
}
AGAIN=""
for k in $LIST; do
  hold_verify "$k" || break
  # 운영 배포가 도는 동안은 다음 스위트를 띄우지 않는다(배포 빌드와 겹치면 earlyoom 이 빌드를 죽인다 — 2026-10-22).
  #   시작 때만 보면 검사 도중 시작한 배포를 못 본다 → 스위트마다 본다. 90분 넘게 배포 중이면 나머지는 건너뛴다.
  if ! /opt/planq/scripts/deploy-busy.sh --wait 5400 "sweep:$k" 2>> "$OUT/progress.txt"; then
    echo "$k deploy-wait-timeout (나머지 건너뜀)" >> "$OUT/progress.txt"; break
  fi
  wait_mem || echo "$k mem-wait-timeout" >> "$OUT/progress.txt"
  run_suite "$k"
  echo "$k rc=$rc fail=${tf:-?} sec=$sec" >> "$OUT/progress.txt"
  if [ "$rc" != 0 ] && [ "$rc" != 75 ]; then
    why=""
    [ "$rebooted" = 1 ] && why="서버재시작"
    grep -aq '비켜 줌' "$OUT/$k.log" && why="${why:+$why+}자리양보"
    [ -n "$why" ] && AGAIN="$AGAIN $k:$rc:$why"
  fi
done

# 빨간 것 중 «도는 사이 개발 서버가 재시작했다 · 메모리 자리를 비켜 줬다» 는 맨 뒤에서 **한 번만** 다시 돌린다(2027-01-01).
#   그 둘은 제품과 상관없이 빨강·20분 초과를 만든다(12-30 밤 7개). 까닭이 없는 빨강은 다시 돌리지 않고, 다시 돌려도 빨가면 그대로 빨강이다.
#   첫 기록은 <이름>.1.log 로 남고 summary 에 «다시 돌림» 으로 적힌다 — 가려지지 않는다.
for e in $AGAIN; do
  IFS=: read -r k rc1 why <<< "$e"
  [ "$VSTOP" = 0 ] || break
  hold_verify "$k" || break
  /opt/planq/scripts/deploy-busy.sh --wait 5400 "sweep:$k" 2>> "$OUT/progress.txt" || break
  wait_mem || true
  mv "$OUT/$k.log" "$OUT/$k.1.log"
  run_suite "$k"
  sed -i "/^$k rc=/d" "$OUT/progress.txt"
  echo "$k rc=$rc fail=${tf:-?} sec=$sec again=$why first=$rc1" >> "$OUT/progress.txt"
done

node scripts/e2e/sweep-summary.js "$OUT" > /dev/null 2>&1
echo "$(date -u +%FT%TZ) sweep $D done $(wc -l < "$OUT/progress.txt") suites" >> logs/sweep/cron.log
[ "$VSTOP" = 1 ] && exit 75
exit 0
