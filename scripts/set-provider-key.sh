#!/usr/bin/env bash
# 외부 AI 회사 읽기·시험 키 넣기 — 값이 채팅·명령 기록·ps 를 지나지 않게 (2026-12-24 · docs/AI_COST_AUDIT_2026-12-05.md §17)
#   사용(서버 창에서 직접): bash /opt/planq/scripts/set-provider-key.sh <deepgram|openai|soniox|anthropic>
#     deepgram  잔액 읽기 키          → 운영·개발 서버 .env DEEPGRAM_BILLING_KEY
#     openai    관리자 키(지출 읽기)  → 운영 서버 .env OPENAI_ADMIN_KEY 만(개발에는 두지 않는다)
#     soniox    받아쓰기 시험 키      → 개발 q-note/.env SONIOX_API_KEY 만
#     anthropic Cue 에이전트 시험 키  → 개발 .env ANTHROPIC_API_KEY 만(운영에는 두지 않는다 · 서버를 다시 켜지 않는다 — 에이전트가 꺼져 있고 실측 도구가 직접 읽는다)
#   순서: 안 보이게 묻기 → 회사에 읽기로 확인(틀리면 저장 안 함) → .env 사본 뒤 저장. 다시 돌리면 덮어쓴다.
set -euo pipefail
P="${1:-}"; PROD=irene@87.106.78.146; DEVBE=/opt/planq/dev-backend; PRODBE=/opt/planq/backend
case "$P" in deepgram) K=DEEPGRAM_BILLING_KEY ;; openai) K=OPENAI_ADMIN_KEY ;; soniox) K=SONIOX_API_KEY ;; anthropic) K=ANTHROPIC_API_KEY ;;
  *) echo "사용: bash $0 <deepgram|openai|soniox|anthropic>"; exit 2 ;; esac
# 어디까지 갔는지 남긴다 — 값은 절대 안 적고 단계·글자 수만(«했어요» 인데 저장이 없을 때 까닭을 보려고 · 2026-12-26)
STEP=시작; trap 'rc=$?; echo "$(date -u +%FT%TZ) $P rc=$rc 단계=$STEP" >> /opt/planq/logs/set-provider-key.log 2>/dev/null || true' EXIT
# 작업방 입력칸(!)에는 키를 칠 곳이 없다 — 말없이 끝나 «넣은 줄» 알게 했다(2026-12-26 실사례)
[ -t 0 ] || { echo "✗ 저장 안 됨 — 여기(작업방 입력칸)서는 키를 넣을 수 없습니다. 서버에 접속한 일반 터미널 창에서 실행해 주세요: bash $0 $P"; exit 1; }
# 명령을 복사하면 앞서 복사한 키가 지워진다 → 명령이 먼저, 키 복사가 나중. 잘못 붙여도 끝내지 않고 다시 묻는다(2026-12-26 실사례)
echo "이 창은 그대로 두고, 이제 $P 화면에서 키를 복사해 오세요."
V=""; for n in 1 2 3 4 5; do
  IFS= read -r -s -p "▶ $P 키를 붙여 넣고 Enter (화면에 안 보입니다): " V || { echo; echo "✗ 저장 안 됨 — 입력이 끊겼습니다."; exit 1; }; echo
  V="${V//$'\e[200~'/}"; V="${V//$'\e[201~'/}"                     # 터미널이 붙여넣기 앞뒤에 붙이는 표시
  V="${V#"${V%%[![:space:]]*}"}"; V="${V%"${V##*[![:space:]]}"}"   # 앞뒤 빈칸
  if [ -z "$V" ]; then echo "  아무것도 안 들어왔습니다. 키를 복사한 뒤 다시 붙여 넣으세요."
  elif [[ "$V" == *set-provider-key* ]]; then echo "  키가 아니라 실행 명령이 붙었습니다. 회사 화면에서 키를 복사한 뒤 다시 붙여 넣으세요."
  elif [[ ! "$V" =~ ^[A-Za-z0-9_.-]+$ ]]; then echo "  키가 아닌 글자가 섞였습니다(${#V}글자). 회사 화면의 복사 단추로 키만 복사해 다시 붙여 넣으세요."
  elif [ ${#V} -lt 20 ]; then echo "  너무 짧습니다(${#V}글자). 가려진 키(…)가 아니라 전체 키를 복사하세요."
  else break; fi
  STEP="붙여넣기 $n번 틀림(${#V}글자)"; V=""
done
[ -n "$V" ] || { echo "✗ 저장 안 됨 — 다섯 번 모두 키가 아니었습니다."; exit 1; }

STEP="회사 확인(${#V}글자)"; echo "▶ 회사에 확인합니다"
CHECK='
const v=require("fs").readFileSync(0,"utf8").trim(); const p=process.argv[1];
(async()=>{
  if(p==="soniox"){ const r=await fetch("https://api.soniox.com/v1/models",{headers:{Authorization:"Bearer "+v},signal:AbortSignal.timeout(10000)}); if(!r.ok) throw new Error("http_"+r.status); console.log("  확인됨"); return; }
  if(p==="anthropic"){ const r=await fetch("https://api.anthropic.com/v1/models?limit=100",{headers:{"x-api-key":v,"anthropic-version":"2023-06-01"},signal:AbortSignal.timeout(10000)}); if(!r.ok) throw new Error("http_"+r.status); const ids=((await r.json()).data||[]).map(m=>m.id); const need=["claude-haiku-5-5","claude-sonnet-5-6"].filter(m=>!ids.includes(m)); if(need.length) throw new Error("이 키로는 쓸 수 없는 모델이 있습니다: "+need.join(", ")); console.log("  확인됨 — 쓸 모델 두 개가 열려 있습니다"); return; }
  process.env[p==="openai"?"OPENAI_ADMIN_KEY":"DEEPGRAM_BILLING_KEY"]=v;
  const L=require("/opt/planq/dev-backend/services/providerLive"); const x=await L.getLive(p);
  if(!x) throw new Error(L.lastError(p)||"읽지 못함");
  if(p==="deepgram"&&!(x.balance_usd>0)) throw new Error("남은 잔액이 0 입니다 — 저장하면 고객 녹음이 막힙니다. 다른 프로젝트의 키인지 보세요");
  if(p==="deepgram") console.log("  확인됨 — 남은 잔액 $"+x.balance_usd.toFixed(2));
  else { console.log("  확인됨 — 이번 달 실제 지출 $"+x.month_usd.toFixed(2)); for(const q of x.projects) console.log("    "+(q.name||"프로젝트 없음")+": $"+q.usd.toFixed(2)); }
})().then(()=>process.exit(0)).catch(e=>{console.error("  ✗ "+e.message+(/401/.test(e.message)?" — 회사가 이 키를 모른다고 답했습니다. 일부만 복사했거나 다른 회사 키일 수 있습니다":/403/.test(e.message)?" — 키는 맞지만 권한이 모자랍니다":""));process.exit(1)});'
printf '%s' "$V" | node -e "$CHECK" "$P" || { echo "✗ 확인되지 않아 저장하지 않았습니다. 키 권한을 보고 다시 실행해 주세요."; exit 1; }

STEP=저장
SAVE='const fs=require("fs");const v=fs.readFileSync(0,"utf8").trim();const [f,k]=process.argv.slice(1);
const st=fs.statSync(f);const b=f+".bak."+new Date().toISOString().replace(/[-:T.Z]/g,"");fs.copyFileSync(f,b);fs.chmodSync(b,0o600);
const l=fs.readFileSync(f,"utf8").split("\n").filter(x=>!x.startsWith(k+"="));if(l[l.length-1]==="")l.pop();l.push(k+"="+v,"");
fs.writeFileSync(f,l.join("\n"));fs.chmodSync(f,st.mode&0o777);console.log("  저장됨");'
[ "$P" = soniox ] && { echo "▶ 개발 서버에 저장"; printf '%s' "$V" | node -e "$SAVE" /opt/planq/q-note/.env "$K"; }
[ "$P" = anthropic ] && { echo "▶ 개발 서버에 저장"; printf '%s' "$V" | node -e "$SAVE" $DEVBE/.env "$K"; }
[ "$P" = deepgram ] && { echo "▶ 개발 서버에 저장"; printf '%s' "$V" | node -e "$SAVE" $DEVBE/.env "$K"; pm2 restart planq-dev-backend --update-env >/dev/null; }
if [ "$P" != soniox ] && [ "$P" != anthropic ]; then
  echo "▶ 운영 서버에 저장"
  printf '%s' "$V" | ssh "$PROD" "node -e '$SAVE' $PRODBE/.env $K"
  # 이 기능이 아직 배포되지 않았으면 다시 켤 필요가 없다 — 배포 때 새 .env 를 읽는다
  ssh "$PROD" "if [ -f $PRODBE/services/providerLive.js ]; then pm2 restart planq-prod-backend --update-env >/dev/null && echo '  운영 다시 켬'; else echo '  다음 배포부터 화면에 보입니다'; fi"
fi
unset V; STEP=끝; echo "✅ 끝"
