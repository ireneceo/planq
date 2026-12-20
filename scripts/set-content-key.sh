#!/usr/bin/env bash
# 상황판 콘텐츠 공급 열쇠 넣기 — 값이 채팅·명령 기록·ps·화면을 지나지 않게 (docs/SNS_MARKETING_STRATEGY.md F3-8 ⓒ)
#
# 사용: bash /opt/planq/scripts/set-content-key.sh [--dev]
#   - 개발서버 터미널(서버 창)에서 직접 실행한다. 대화형이라 방 안 «!» 로는 안 된다.
#   - 운영 관리자 화면 «SNS 발송 > 자동 운영 > ① 계획 > [새 열쇠]» 에서 한 번 보인 64자 값을 붙여 넣는다(입력은 화면에 안 보인다).
#   - 저장 = ${PLANQ_CONTENT_KEY_FILE:-$HOME/dev-server/board/secrets/planq-content.json} · 권한 600 · 기존 파일은 .bak.<시각> 으로 남긴다.
#   - --dev 면 개발 서버 주소(https://dev.planq.kr)로, 아니면 운영(https://planq.kr)으로 적는다.
#   - 끝에 값 없이 확인만: 파일 권한 · 열쇠로 설정 읽기(GET /api/content-supply/settings) HTTP 상태.
set -euo pipefail

BASE=https://planq.kr; [ "${1:-}" = "--dev" ] && BASE=https://dev.planq.kr
FILE="${PLANQ_CONTENT_KEY_FILE:-$HOME/dev-server/board/secrets/planq-content.json}"
mkdir -p "$(dirname "$FILE")"
chmod 700 "$(dirname "$FILE")" 2>/dev/null || true

if [ -z "${PLANQ_CONTENT_KEY_FILE:-}" ] && ! [ -d "$HOME/dev-server/board" ]; then
  echo "✗ 여기는 개발서버가 아닙니다(상황판이 없는 서버). 운영 서버 창이면 exit 로 나와서"
  echo "  개발서버(87.106.11.184)에 접속한 창에서 다시 실행해 주세요."
  exit 4
fi
if ! [ -t 0 ]; then
  echo "✗ 이 명령은 값을 직접 입력받아야 해서 작업방 안 «!» 로는 실행되지 않습니다."
  echo "  ssh 로 접속한 개발서버 터미널(또는 상황판 «서버 창에서 하기»)에서 앞에 ! 없이 실행해 주세요:"
  echo "  bash /opt/planq/scripts/set-content-key.sh"
  exit 3
fi
read -r -s -p "▶ 열쇠 값(64자 · 화면에 안 보입니다): " KEY; echo
if ! [[ "$KEY" =~ ^[0-9a-fA-F]{64}$ ]]; then echo "✗ 64자 16진수가 아닙니다 — 다시 복사해 주세요"; exit 2; fi
[ -f "$FILE" ] && cp -p "$FILE" "$FILE.bak.$(date +%Y%m%d%H%M%S)"
umask 077
# 값은 표준입력으로만 node 에 넘긴다(명령줄·환경변수에 싣지 않는다)
printf '%s' "$KEY" | node -e '
  let k = ""; process.stdin.on("data", (d) => { k += d; }).on("end", () => {
    const fs = require("fs");
    fs.writeFileSync(process.argv[1], JSON.stringify({ base: process.argv[2], key: k.trim().toLowerCase(), saved_at: new Date().toISOString() }) + "\n", { mode: 0o600 });
    fs.chmodSync(process.argv[1], 0o600);
  });' "$FILE" "$BASE"
unset KEY
echo "✓ 저장: $FILE ($(stat -c %a "$FILE"))"
CODE=$(node -e '
  const c = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  fetch(c.base + "/api/content-supply/settings", { headers: { Authorization: "Bearer " + c.key } }).then((r) => console.log(r.status)).catch(() => console.log("network"));' "$FILE")
echo "✓ 열쇠로 설정 읽기: HTTP $CODE (200 이면 끝 · 401 이면 값·만료·허용 IP 를 확인)"
