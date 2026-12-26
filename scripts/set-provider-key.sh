#!/usr/bin/env bash
# 외부 AI 회사 읽기·시험 키 넣기 — 값이 채팅·명령 기록·ps 를 지나지 않게 (2026-12-24 · docs/AI_COST_AUDIT_2026-12-05.md §17)
#   사용(서버 창에서 직접): bash /opt/planq/scripts/set-provider-key.sh <deepgram|openai|soniox>
#     deepgram  잔액 읽기 키          → 운영·개발 서버 .env DEEPGRAM_BILLING_KEY
#     openai    관리자 키(지출 읽기)  → 운영 서버 .env OPENAI_ADMIN_KEY 만(개발에는 두지 않는다)
#     soniox    받아쓰기 시험 키      → 개발 q-note/.env SONIOX_API_KEY 만
#   순서: 안 보이게 묻기 → 회사에 읽기로 확인(틀리면 저장 안 함) → .env 사본 뒤 저장. 다시 돌리면 덮어쓴다.
set -euo pipefail
P="${1:-}"; PROD=irene@87.106.78.146; DEVBE=/opt/planq/dev-backend; PRODBE=/opt/planq/backend
case "$P" in deepgram) K=DEEPGRAM_BILLING_KEY ;; openai) K=OPENAI_ADMIN_KEY ;; soniox) K=SONIOX_API_KEY ;;
  *) echo "사용: bash $0 <deepgram|openai|soniox>"; exit 2 ;; esac
# 작업방 입력칸(!)에는 키를 칠 곳이 없다 — 말없이 끝나 «넣은 줄» 알게 했다(2026-12-26 실사례)
[ -t 0 ] || { echo "✗ 저장 안 됨 — 여기(작업방 입력칸)서는 키를 넣을 수 없습니다. 서버에 접속한 일반 터미널 창에서 실행해 주세요: bash $0 $P"; exit 1; }
read -r -s -p "▶ $P 키를 붙여 넣고 Enter (화면에 안 보입니다): " V; echo
[ -n "$V" ] || { echo "✗ 빈 값입니다. 다시 실행해 주세요."; exit 1; }
[[ "$V" =~ ^[A-Za-z0-9_.-]+$ ]] || { echo "✗ 키가 아닌 글자(빈칸 등)가 섞였습니다. 다시 복사해 주세요."; exit 1; }

echo "▶ 회사에 확인합니다"
CHECK='
const v=require("fs").readFileSync(0,"utf8").trim(); const p=process.argv[1];
(async()=>{
  if(p==="soniox"){ const r=await fetch("https://api.soniox.com/v1/models",{headers:{Authorization:"Bearer "+v},signal:AbortSignal.timeout(10000)}); if(!r.ok) throw new Error("http_"+r.status); console.log("  확인됨"); return; }
  process.env[p==="openai"?"OPENAI_ADMIN_KEY":"DEEPGRAM_BILLING_KEY"]=v;
  const L=require("/opt/planq/dev-backend/services/providerLive"); const x=await L.getLive(p);
  if(!x) throw new Error(L.lastError(p)||"읽지 못함");
  if(p==="deepgram"&&!(x.balance_usd>0)) throw new Error("남은 잔액이 0 입니다 — 저장하면 고객 녹음이 막힙니다. 다른 프로젝트의 키인지 보세요");
  if(p==="deepgram") console.log("  확인됨 — 남은 잔액 $"+x.balance_usd.toFixed(2));
  else { console.log("  확인됨 — 이번 달 실제 지출 $"+x.month_usd.toFixed(2)); for(const q of x.projects) console.log("    "+(q.name||"프로젝트 없음")+": $"+q.usd.toFixed(2)); }
})().then(()=>process.exit(0)).catch(e=>{console.error("  ✗ "+e.message);process.exit(1)});'
printf '%s' "$V" | node -e "$CHECK" "$P" || { echo "✗ 확인되지 않아 저장하지 않았습니다. 키 권한을 보고 다시 실행해 주세요."; exit 1; }

SAVE='const fs=require("fs");const v=fs.readFileSync(0,"utf8").trim();const [f,k]=process.argv.slice(1);
const st=fs.statSync(f);const b=f+".bak."+new Date().toISOString().replace(/[-:T.Z]/g,"");fs.copyFileSync(f,b);fs.chmodSync(b,0o600);
const l=fs.readFileSync(f,"utf8").split("\n").filter(x=>!x.startsWith(k+"="));if(l[l.length-1]==="")l.pop();l.push(k+"="+v,"");
fs.writeFileSync(f,l.join("\n"));fs.chmodSync(f,st.mode&0o777);console.log("  저장됨");'
[ "$P" = soniox ] && { echo "▶ 개발 서버에 저장"; printf '%s' "$V" | node -e "$SAVE" /opt/planq/q-note/.env "$K"; }
[ "$P" = deepgram ] && { echo "▶ 개발 서버에 저장"; printf '%s' "$V" | node -e "$SAVE" $DEVBE/.env "$K"; pm2 restart planq-dev-backend --update-env >/dev/null; }
if [ "$P" != soniox ]; then
  echo "▶ 운영 서버에 저장"
  printf '%s' "$V" | ssh "$PROD" "node -e '$SAVE' $PRODBE/.env $K"
  # 이 기능이 아직 배포되지 않았으면 다시 켤 필요가 없다 — 배포 때 새 .env 를 읽는다
  ssh "$PROD" "if [ -f $PRODBE/services/providerLive.js ]; then pm2 restart planq-prod-backend --update-env >/dev/null && echo '  운영 다시 켬'; else echo '  다음 배포부터 화면에 보입니다'; fi"
fi
unset V; echo "✅ 끝"
