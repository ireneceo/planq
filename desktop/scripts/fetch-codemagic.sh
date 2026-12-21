#!/usr/bin/env bash
# Codemagic 빌드 산출물 받기 — 맥 앱(desktop-mac)처럼 우리 서버에서 못 만드는 설치본을 publish.sh 앞까지 가져온다 (2026-12-21).
#   사용: desktop/scripts/fetch-codemagic.sh <빌드 id> <받을 폴더> [기대 버전]
#     예) desktop/scripts/fetch-codemagic.sh 6b282f6c6ab779f54a4497d7 desktop/dist/mac-1.2.1 1.2.1
#   열쇠: /opt/planq/secrets/codemagic.token (Codemagic › Teams/User settings › Integrations › Codemagic API 의 토큰 한 줄, 권한 600).
#   지키는 것: 토큰을 찍지 않는다 · 설치 파일(dmg·zip·blockmap)과 latest-mac.yml 만 받는다 · 목록의 version 이 기대 버전과 같아야 끝.
#   다음 단계(운영 게시)는 publish.sh — 이 스크립트는 운영을 건드리지 않는다.
set -euo pipefail
BUILD="${1:-}"; OUT="${2:-}"; WANT="${3:-}"
[ -n "$BUILD" ] && [ -n "$OUT" ] || { echo "usage: $0 <빌드 id> <받을 폴더> [기대 버전]"; exit 2; }
TOKEN_FILE="/opt/planq/secrets/codemagic.token"
[ -s "$TOKEN_FILE" ] || { echo "✗ 열쇠 없음: $TOKEN_FILE"; exit 3; }
TOKEN="$(tr -d '[:space:]' < "$TOKEN_FILE")"
API="https://api.codemagic.io"

json="$(curl -fsS -H "x-auth-token: $TOKEN" "$API/builds/$BUILD")" || { echo "✗ 빌드 정보를 못 받음(열쇠·빌드 id 확인)"; exit 4; }
mkdir -p "$OUT"
# name<TAB>url — 설치 파일과 목록만
mapfile -t ROWS < <(printf '%s' "$json" | node -e '
  let s="";process.stdin.on("data",(d)=>s+=d).on("end",()=>{
    const b=(JSON.parse(s).build)||{};
    console.error("[codemagic] 상태 "+b.status+" · 작업 "+(b.workflowId||b.workflow_id||"?"));
    for (const a of (b.artefacts||[])) if (/\.(dmg|zip|blockmap)$|^latest-mac\.yml$/.test(a.name)) console.log(a.name+"\t"+a.url);
  });')
[ "${#ROWS[@]}" -gt 0 ] || { echo "✗ 받을 산출물이 없다"; exit 5; }
for row in "${ROWS[@]}"; do
  name="${row%%$'\t'*}"; url="${row#*$'\t'}"
  case "$name" in */*|..*) echo "✗ 이상한 파일 이름: $name"; exit 6;; esac
  echo "  받는 중 $name"
  curl -fsSL -H "x-auth-token: $TOKEN" -o "$OUT/$name" "$url"
done
yml="$OUT/latest-mac.yml"
[ -s "$yml" ] || { echo "✗ latest-mac.yml 없음"; exit 7; }
got="$(grep -m1 '^version:' "$yml" | awk '{print $2}')"
echo "[codemagic] latest-mac.yml version $got"
if [ -n "$WANT" ] && [ "$got" != "$WANT" ]; then echo "✗ 기대 버전 $WANT 과 다름"; exit 8; fi
ls -la "$OUT"
echo "✓ 받기 끝 — 다음: desktop/scripts/publish.sh --dry-run $OUT"
