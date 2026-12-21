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
# Codemagic 은 dmg·blockmap·latest-mac.yml 을 «<앱>_<번호>_artifacts.zip» 한 묶음에 넣고 낱개로는 앱 zip 만 준다(2026-12-21 빌드 #7 실측).
#   묶음이 있으면 허용 이름(평평한 파일 이름 · 설치 파일·blockmap·목록)만 꺼내고 묶음은 지운다 — 경로·다른 파일은 꺼내지 않는다.
for bundle in "$OUT"/*_artifacts.zip; do
  [ -f "$bundle" ] || continue
  mapfile -t INNER < <(unzip -Z1 "$bundle" | grep -E '(^|/)(PlanQ-[A-Za-z0-9._-]+\.(dmg|zip)(\.blockmap)?|latest-mac\.yml)$' || true)
  for e in "${INNER[@]}"; do
    case "$e" in *..*) echo "✗ 이상한 묶음 안 이름: $e"; exit 6;; esac
    echo "  묶음에서 꺼냄 $(basename "$e")"
    unzip -o -j -q "$bundle" "$e" -d "$OUT"
  done
  rm -f "$bundle"
done
[ -s "$yml" ] || { echo "✗ latest-mac.yml 없음"; exit 7; }
# 목록의 sha512·크기가 받은 파일과 같아야 한다(자동 업데이트가 받은 뒤 검사하다 조용히 실패하지 않게)
node -e '
  const fs=require("fs"),c=require("crypto"),path=require("path");const dir=process.argv[1];
  const y=fs.readFileSync(path.join(dir,"latest-mac.yml"),"utf8");let bad=0;
  for (const m of y.matchAll(/- url: (\S+)\n\s+sha512: (\S+)\n\s+size: (\d+)/g)) {
    const f=path.join(dir,m[1]); if(!fs.existsSync(f)){console.log("✗ 목록의 파일 없음 "+m[1]);bad++;continue}
    const h=c.createHash("sha512").update(fs.readFileSync(f)).digest("base64"); const s=fs.statSync(f).size;
    if(h!==m[2]||String(s)!==m[3]){console.log("✗ 해시·크기 다름 "+m[1]);bad++} else console.log("  확인 "+m[1]+" sha512·크기 일치");
  } process.exit(bad?9:0);' "$OUT" || exit 9
got="$(grep -m1 '^version:' "$yml" | awk '{print $2}')"
echo "[codemagic] latest-mac.yml version $got"
if [ -n "$WANT" ] && [ "$got" != "$WANT" ]; then echo "✗ 기대 버전 $WANT 과 다름"; exit 8; fi
ls -la "$OUT"
echo "✓ 받기 끝 — 다음: desktop/scripts/publish.sh --dry-run $OUT"
