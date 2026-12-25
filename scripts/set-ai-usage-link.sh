#!/usr/bin/env bash
# 개발 서버 AI 비용을 운영 «AI 사용량» 화면에 잇기 — 전용 열쇠를 새로 만들어 양쪽에 넣는다 (2026-12-25 · docs/AI_COST_UNIFIED_DESIGN.md §9)
#   사용(개발 서버에서 · 이 기능이 운영에 배포된 뒤 1번): bash /opt/planq/scripts/set-ai-usage-link.sh
#   하는 일: 열쇠 만들기(화면에 안 보임) → 운영 .env 에 열쇠 지문·허용 IP → 운영 다시 켬 → 개발 .env 에 열쇠·주소 → 개발 다시 켬 → 한 번 보내 확인.
#   다시 돌리면 열쇠가 새것으로 바뀐다. 끊으려면 양쪽 .env 의 AI_USAGE_ 줄을 지우고 다시 켠다.
set -euo pipefail
PROD=irene@87.106.78.146; DEVBE=/opt/planq/dev-backend; PRODBE=/opt/planq/backend; DEV_IP=87.106.11.184
SSH="ssh -o ConnectTimeout=10 -o BatchMode=yes"
[ -d "$DEVBE" ] || { echo "✗ 개발 서버에서 실행해 주세요."; exit 1; }
$SSH "$PROD" "[ -f $PRODBE/routes/ai_usage_ingest.js ]" || { echo "✗ 아직 운영에 배포되지 않았습니다(또는 운영에 접속할 수 없습니다). 배포 뒤 다시 실행해 주세요. 바뀐 것은 없습니다."; exit 1; }

# 표준입력의 «이름=값» 줄을 .env 에 넣는다(사본 뒤 · 권한 그대로 · 같은 이름은 바꿈)
SAVE='const fs=require("fs");const f=process.argv[1];const add=fs.readFileSync(0,"utf8").trim().split("\n");
const st=fs.statSync(f);const b=f+".bak."+new Date().toISOString().replace(/[-:T.Z]/g,"");fs.copyFileSync(f,b);fs.chmodSync(b,0o600);
const names=add.map(x=>x.split("=")[0]+"=");const l=fs.readFileSync(f,"utf8").split("\n").filter(x=>!names.some(k=>x.startsWith(k)));
if(l[l.length-1]==="")l.pop();fs.writeFileSync(f,l.concat(add,"").join("\n"));fs.chmodSync(f,st.mode&0o777);console.log("  저장됨");'
TOKEN=$(openssl rand -hex 32)
HASH=$(printf '%s' "$TOKEN" | sha256sum | cut -d' ' -f1)
echo "▶ 운영 서버에 저장"
printf 'AI_USAGE_INGEST_TOKEN_SHA256=%s\nAI_USAGE_INGEST_ALLOW_IPS=%s\n' "$HASH" "$DEV_IP" | $SSH "$PROD" "node -e '$SAVE' $PRODBE/.env"
$SSH "$PROD" "pm2 reload planq-prod-backend --update-env >/dev/null" && echo "  운영 다시 켬"
echo "▶ 개발 서버에 저장"
printf 'AI_USAGE_PUSH_URL=https://planq.kr/api/ai-usage-ingest\nAI_USAGE_PUSH_TOKEN=%s\n' "$TOKEN" | node -e "$SAVE" $DEVBE/.env
unset TOKEN HASH
pm2 restart planq-dev-backend --update-env >/dev/null && echo "  개발 다시 켬"
echo "▶ 지금 한 번 보내 봅니다"
sleep 12
cd $DEVBE && timeout 180 node -e '
require("dotenv").config({quiet:true});
require("./services/aiUsagePush").pushOnce().then((r)=>{
  if(!r||r.error){console.error("  ✗ 보내지 못했습니다: "+((r&&r.error)||"꺼져 있음"));process.exit(1);}
  console.log("  ✓ 연결됨 — 옮긴 날짜 "+r.sent+"일"+(r.sent<r.stale?" (못 옮긴 날짜 "+(r.stale-r.sent)+"일)":""));process.exit(0);
}).catch((e)=>{console.error("  ✗ "+e.message);process.exit(1);});'
echo "✅ 끝 — https://planq.kr/admin/ai-usage 맨 위 «개발» 에 금액이 보입니다."
