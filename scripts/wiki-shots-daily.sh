#!/usr/bin/env bash
# 도움말·기능 소개 그림 매일 다시 찍기 (dev) — crontab 05:00 UTC(한국 14:00 · 그날 밤 정기 점검 배포에 실림)
#   화면 코드(dev-frontend/src)가 지난번 성공 뒤 그대로면 찍지 않는다. 결과 한 줄 = logs/patrol/wiki-shots.log (개발시작 1-C 가 읽는다)
#   설계 docs/Q_WIKI_MAINTENANCE.md §7 · 손으로: scripts/wiki-shots-daily.sh --now
set -o pipefail
cd /opt/planq || exit 1
mkdir -p logs/patrol
LOG=logs/patrol/wiki-shots.log; RUN=logs/patrol/wiki-shots-run.log; MARK=logs/patrol/wiki-shots.src
exec 9>logs/patrol/wiki-shots-lock.log; flock -n 9 || exit 0
# 기능 영상 다시 만들기(docs/DEMO_VIDEO_DESIGN.md §22) — 그림을 안 찍은 날도 돈다(완성본 운영에 넘기기).
#   0 = 후보만 적고 만들지 않음. 7일 기록에서 «켜도 됨» 이 나오면 1 로 바꾼다(판정 node scripts/video-refresh.js --judge). 결과 logs/patrol/video-refresh.log
video_refresh() {
  VIDEO_REFRESH_AUTO="${VIDEO_REFRESH_AUTO:-0}" MEM_SLOT_LOW=1 PLANQ_MEM_SLOT_WAIT=7200 timeout -k 30 14400 node scripts/video-refresh.js >> logs/patrol/video-refresh-run.log 2>&1 || true
}
SRC=$(git rev-parse HEAD:dev-frontend/src)
if [ "$1" != "--now" ] && [ "$SRC" = "$(cat "$MARK" 2>/dev/null)" ]; then
  echo "$(date -u +%FT%TZ) exit=0 화면 코드 변화 없음 — 안 찍음" >> "$LOG"; video_refresh; exit 0
fi
# 상자 정점 1495MB 실측(2026-12-22) → 몫 2000
PLANQ_CHROME_MB=2000 MEM_SLOT_LOW=1 PLANQ_MEM_SLOT_WAIT=7200 timeout -k 30 10800 node scripts/wiki-shots.js --seed --commit > "$RUN" 2>&1
RC=$?
[ "$RC" = 0 ] && echo "$SRC" > "$MARK"
echo "$(date -u +%FT%TZ) exit=$RC $(grep -aE '^(끝|실패)' "$RUN" | tail -1)" >> "$LOG"
video_refresh
exit "$RC"
