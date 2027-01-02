#!/usr/bin/env bash
# 매일 밤 «모든 버튼 눌러보기» 순찰 (dev) — scripts/e2e/canary-button-patrol.js
#   보고서: /opt/planq/logs/patrol/patrol-YYYY-MM-DD.log (사람이 읽는 판정) · run-YYYY-MM-DD.log (러너 출력)
#   쓰기 요청은 순찰이 전부 막으므로 dev 데이터는 바뀌지 않는다.
set -o pipefail
cd /opt/planq || exit 1
mkdir -p logs/patrol
D=$(date -u +%F)
# 묶음 검증이 도는 중이면 끝날 때까지 기다린다(최대 3시간 · 넘으면 오늘 밤은 안 돌고 75) — 예약 실행일 때만(lib/wait-verify.sh · 2027-01-02)
. scripts/e2e/lib/wait-verify.sh
wait_verify "${VERIFY_WAIT:-10800}" nightly-patrol logs/patrol/cron.log || { echo "$(date -u +%FT%TZ) skip: batch verify still running" >> logs/patrol/cron.log; exit 75; }
# 다른 순찰이 아직 돌고 있으면 겹치지 않는다
exec 9>"${PATROL_LOCK:-/opt/planq/logs/patrol/patrol-lock.log}"   # PATROL_LOCK = 시험용(밤 검사가 잠금을 쥔 낮에 짧은 순찰 확인)
flock -n 9 || { echo "$(date -u +%FT%TZ) skip: previous patrol still running" >> logs/patrol/cron.log; exit 0; }
# 운영 배포가 도는 중이면 끝날 때까지 기다린다(최대 90분) — 배포 빌드가 4.7GB 까지 커져 브라우저 검사와 겹치면
#   earlyoom 이 빌드를 죽인다(2026-10-22 16:00 실측). 90분이 지나도 배포 중이면 오늘 밤은 건너뛴다.
if ! /opt/planq/scripts/deploy-busy.sh --wait 5400 nightly-patrol 2>> logs/patrol/cron.log; then
  echo "$(date -u +%FT%TZ) skip: deploy still running after 90min" >> logs/patrol/cron.log; exit 0
fi
# 순찰은 7환경을 한 번에 돈다 — 기본 몫 1500(상자 1950)을 넘어 11-03 밤 137 로 죽었다 → 순찰만 3000(lib/mem-slot.js)
# 시간 제한 9000(2시간 30분) → 12600(3시간 30분): 10-24 부터 순찰 자체가 2시간 20분 안팎이라 10-29·10-30·11-02·11-04 네 밤이
#   제한에 걸려 끝(exit 124)·보고서 없이 끝났다 — 보고서는 끝에 한 번 쓰므로 제한에 걸리면 그날 결과가 통째로 없다(2026-11-06 정기 점검).
# 2026-11-06 원인: 한 탭으로 화면 수십 개를 연달아 돌아 크롬 메모리가 쌓이며 느려졌다(11-05 정점 3299MB · 3시간 30분).
#   순찰이 화면마다 새 탭을 연다(canary-button-patrol freshPage) — desktop-web 같은 조건 실측 1657초→868초 · 정점 1899→1058MB.
#   그래서 몫 3000 → 2000(상자 2600). 3000(상자 3900)이면 11-05 21:16 처럼 배포 빌드가 자리를 못 받는다. 보고서는 환경마다 다시 쓴다.
# 시험용 env: PATROL_TAG(보고서·로그 이름 꼬리) · PATROL_LOCK · PATROL_CHUNKS · PATROL_BUDGET(초) · PATROL_SLOT_WAIT(줄 대기 상한 초 — 75 경로 시험)
# 2026-12-15 자리 양보(Irene «이거 하나가 계속 몇 분 째 해결을 못하고 돌기만 하는 거야?»): 한 프로세스로 7환경(≈160분)을 돌며
#   메모리 자리표(planq-chrome 상자 2600)를 통째로 쥐어 작업방 빌드(상자 4680)가 18:17~20:40Z 줄에서 기다렸다(11-15·12-05·12-08·12-11 75).
#   → 환경 덩어리마다 run.js 를 따로 띄워 자리를 매번 내놓는다. 낮은 일(MEM_SLOT_LOW=1)이라 다음 덩어리는 기다리던 작업방 일 뒤에 선다
#     — 밤에도 빌드가 최대 «지금 도는 덩어리 하나»(최장 desktop-web ≈34분) 안에 들어간다. 그 안에서 120초 넘게 기다리면 자리표 «비켜 주기»가
#     그 덩어리만 멈추고 다시 돌린다(끝난 환경은 상태 파일에 남아 다시 안 돈다).
#   보고서는 상태 파일(PATROL_STATE)에 쌓아 덩어리마다 전체를 다시 그린다(scripts/e2e/lib/patrol-report.js).
#   매번 새 브라우저라 12-15 처럼 한 브라우저가 오래 돌며 상자를 넘는(137) 일도 준다.
export MEM_SLOT_LOW=1
CHUNKS=${PATROL_CHUNKS:-"phone-web tablet-web desktop-web phone-app ipad-app phone-client,desktop-client"}  # 고객 둘은 픽스처 한 번(≈21분)
ALL=$(echo $CHUNKS | tr ' ' ',')   # 보고서가 «다 끝남» 을 가르는 환경 목록 = 덩어리 전부
BUDGET=${PATROL_BUDGET:-16200}   # 4시간 30분(18:00→22:30Z) — 낮은 일이라 줄에서 오래 설 수 있다. 넘으면 남은 덩어리는 «미측정»
TAG=${PATROL_TAG:+-$PATROL_TAG}
STATE=logs/patrol/state-$D$TAG.json
RUNLOG=logs/patrol/run-$D$TAG.log
CRONLOG=logs/patrol/cron$TAG.log   # 시험(PATROL_TAG)은 밤 기록(cron.log — 개발시작 1-C 가 tail)을 더럽히지 않는다
# 못 잰 환경이 늘 같은 뒤쪽(고객 화면)이 되지 않게 — 마지막으로 잰 날이 오래된 덩어리부터(12-26·12-27·12-31 실측)
#   상태 파일을 지우기 전에 구한다(같은 날 다시 돌 때 앞 실행 기록도 본다). 계산이 실패하거나 덩어리가 달라지면 기본 순서.
ORDERED=$(timeout 30 node scripts/e2e/lib/patrol-report.js order "$STATE" $CHUNKS 2>/dev/null)
[ "$(echo $ORDERED | tr ' ' '\n' | sort)" = "$(echo $CHUNKS | tr ' ' '\n' | sort)" ] && CHUNKS=$ORDERED
rm -f "$STATE"; echo "순서: $CHUNKS" > "$RUNLOG"
DEADLINE=$(( $(date +%s) + BUDGET ))
RC=0; SUM=0; DONE=0; N=0
skip_rest() {   # $1 = 이유 · 남은 덩어리 전부를 보고서에 «미측정» 으로 적는다
  local rest="" c
  for c in $LEFT; do rest="${rest:+$rest,}$c"; done
  [ -n "$rest" ] && PATROL_ALL_ENVS=$ALL node scripts/e2e/lib/patrol-report.js skip "$STATE" "$rest" "$1" >> "$RUNLOG" 2>&1
}
LEFT=$CHUNKS
for c in $CHUNKS; do
  N=$((N+1))
  # 도는 사이 시작한 묶음 검증도 덩어리 앞마다 본다 — 순찰 예산 안에서만 기다린다
  if ! wait_verify $(( DEADLINE - $(date +%s) - 600 )) "patrol:$c" logs/patrol/cron.log; then skip_rest "묶음 검증이 안 끝남(75)"; RC=75; break; fi
  left=$(( DEADLINE - $(date +%s) ))
  if [ "$left" -le 600 ]; then skip_rest "순찰 예산 $((BUDGET/60))분 넘음"; break; fi
  echo "━━━ 덩어리 $c — $(date -u +%FT%TZ) (남은 예산 ${left}s)" >> "$RUNLOG"
  PATROL_ENVS=$c PATROL_ALL_ENVS=$ALL PATROL_STATE=$STATE PLANQ_CHROME_MB=2000 PLANQ_MEM_SLOT_WAIT=$(( ${PATROL_SLOT_WAIT:-$left} < left ? ${PATROL_SLOT_WAIT:-$left} : left )) \
    timeout $(( left + 3600 )) node scripts/e2e/run.js --suite patrol > "$RUNLOG.part" 2>&1
  rc=$?
  cat "$RUNLOG.part" >> "$RUNLOG"
  f=$(grep -a '총 실패' "$RUNLOG.part" | tail -1 | grep -oE '[0-9]+' | head -1)
  SUM=$(( SUM + ${f:-0} ))
  [ "$rc" -gt "$RC" ] && RC=$rc
  LEFT=$(echo " $LEFT " | sed "s/ $c / /; s/^ *//; s/ *$//")
  if [ "$rc" = 75 ]; then
    # 줄에서 예산이 다 될 때까지 차례가 안 왔다 — 이 덩어리와 남은 덩어리는 «미측정»(통과로 세지 않는다)
    PATROL_ALL_ENVS=$ALL node scripts/e2e/lib/patrol-report.js skip "$STATE" "$c" "메모리 자리표 차례 안 옴(75)" >> "$RUNLOG" 2>&1
    skip_rest "메모리 자리표 차례 안 옴(75) 뒤 남은 예산 없음"; break
  fi
  # 137(상자 넘음)·124(시간 초과)·1 은 그 덩어리만 — 다음 덩어리는 계속 돈다. 결과 없이 죽었으면 보고서에 미측정으로
  if [ "$rc" = 137 ] || [ "$rc" = 124 ]; then
    for e in ${c//,/ }; do
      PATROL_ALL_ENVS=$ALL node scripts/e2e/lib/patrol-report.js skip "$STATE" "$e" "덩어리 종료 코드 $rc" >> "$RUNLOG" 2>&1
    done
  fi
  # 결과가 나온 덩어리(0 = 실패 없음 · 1 = 실패·미측정 있음 — 보고서에 있다)만 «돈 덩어리» 로 센다
  { [ "$rc" = 0 ] || [ "$rc" = 1 ]; } && DONE=$((DONE+1))
done
rm -f "$RUNLOG.part"
NCH=$(echo $CHUNKS | wc -w)
# 개발시작 1-C 가 tail 로 읽는 형식 유지(«exit=… ━━━ 총 실패: N ━━━») + 끝난 덩어리 수
echo "$(date -u +%FT%TZ) exit=$RC chunks=$DONE/$NCH ━━━ 총 실패: $SUM ━━━" >> "$CRONLOG"
# 30일 지난 보고서 정리
find logs/patrol \( -name '*-20*.log' -o -name 'state-20*.json' \) -mtime +30 -delete 2>/dev/null
find logs/sweep -mindepth 1 -maxdepth 1 -type d -mtime +30 -exec rm -rf {} + 2>/dev/null
# 순찰이 끝나면 전체 검사(등록된 스위트 전부) — 잠금을 풀고 넘긴다(full-sweep 도 같은 잠금을 잡는다).
#   아침 00:00 UTC «/개발시작» 방이 두 결과를 읽고 실패부터 처리한다(.claude/commands/개발시작.md 1-C).
exec 9>&-
[ "${PATROL_ONLY:-0}" = "1" ] && exit 0
/opt/planq/scripts/e2e/full-sweep.sh >/dev/null 2>&1
[ $? = 75 ] && exit 75   # 묶음 검증이 안 끝나 전체 검사를 못 마침
exit 0
