#!/bin/bash
# 노션 연결 열쇠 두 개를 개발서버 .env 에 넣는다 — 화면에 안 보이게 받고, 값은 어디에도 찍지 않는다.
#   쓰는 곳: 서버 창(비밀값을 물어보므로 작업방 «!» 에서는 안 된다).  bash /opt/planq/scripts/set-notion-keys.sh
#   운영에는 쓰지 않는다 — 운영 열쇠는 배포할 때 따로.
set -euo pipefail
ENVF="${NOTION_ENV_FILE:-/opt/planq/dev-backend/.env}"
[ -f "$ENVF" ] || { echo "❌ $ENVF 가 없습니다"; exit 1; }
if grep -q '^NODE_ENV=production' "$ENVF"; then echo "❌ 운영 파일입니다 — 멈춥니다"; exit 1; fi
read -r -s -p "OAuth Client ID 를 붙여 넣고 Enter (화면에 안 보입니다): " ID || true; echo
read -r -s -p "OAuth Client Secret 을 붙여 넣고 Enter (화면에 안 보입니다): " SEC || true; echo
ID=$(printf '%s' "${ID:-}" | tr -d '[:space:]'); SEC=$(printf '%s' "${SEC:-}" | tr -d '[:space:]')
[[ "$ID" =~ ^[0-9a-fA-F-]{32,36}$ ]] || { echo "❌ Client ID 모양이 아닙니다(숫자·영문 32~36자). 아무것도 바꾸지 않았습니다."; exit 1; }
[[ "$SEC" =~ ^[A-Za-z0-9_-]{20,200}$ ]] || { echo "❌ Client Secret 모양이 아닙니다. 아무것도 바꾸지 않았습니다."; exit 1; }
umask 077; TMP=$(mktemp "$(dirname "$ENVF")/.env.tmp.XXXXXX"); trap 'rm -f "$TMP"' EXIT
{ grep -vE '^NOTION_(CLIENT_ID|CLIENT_SECRET|IMPORT_OPEN)=' "$ENVF" || true; } > "$TMP"
[ -z "$(tail -c1 "$TMP")" ] || echo >> "$TMP"
printf 'NOTION_CLIENT_ID=%s\nNOTION_CLIENT_SECRET=%s\nNOTION_IMPORT_OPEN=1\n' "$ID" "$SEC" >> "$TMP"
cat "$TMP" > "$ENVF"   # 덮어쓰기(권한·주인 그대로)
echo "✅ 넣었습니다."
[ -n "${NOTION_ENV_FILE:-}" ] && exit 0
pm2 restart planq-dev-backend --update-env >/dev/null
for _ in $(seq 20); do sleep 1; curl -sf http://127.0.0.1:3003/api/notion-import/open 2>/dev/null | grep -q '"open":true' && { echo "✅ 개발서버에서 [노션에서 옮기기] 가 켜졌습니다."; exit 0; }; done
echo "❌ 켜진 것을 확인하지 못했습니다 — 이 화면을 작업방에 알려 주세요."; exit 1
