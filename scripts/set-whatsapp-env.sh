#!/usr/bin/env bash
# WhatsApp Cloud API 자격 넣기 · 번호 등록 · 상태 · 시험 1통 — 값이 채팅·명령 기록·ps 를 지나지 않게 (set-solapi-env.sh 와 같은 방식)
#   설계 docs/messenger-integration/STEP1_OUTBOUND_NOTIFY_DESIGN_v3_DRAFT.md §8-3
#
# 사용 (서버 창에서 직접 — 대화형이라 방 안 «!» 로는 안 된다):
#   bash /opt/planq/scripts/set-whatsapp-env.sh keys      [--dev]  시스템 사용자 토큰 · 전화번호 ID · WABA ID · 앱 시크릿 · webhook 확인 토큰
#   bash /opt/planq/scripts/set-whatsapp-env.sh register  [--dev]  번호를 Cloud API 에 등록(2단계 PIN 6자리를 새로 정함) — 한 번만
#   bash /opt/planq/scripts/set-whatsapp-env.sh check     [--dev]  값 없이 상태 + Meta 쪽 번호 상태(표시 이름 심사 등)·양식 심사 상태
#   bash /opt/planq/scripts/set-whatsapp-env.sh submit    [--dev]  알림 양식 9종(ko·en = 18개)을 Meta 에 심사 신청(묻고 «y» 일 때만 · 이미 있는 것은 건너뜀 · 아무에게도 안 보냄)
#   bash /opt/planq/scripts/set-whatsapp-env.sh templates [--dev]  심사 통과한 양식 이름(9종) — Enter 는 그대로 둠
#   bash /opt/planq/scripts/set-whatsapp-env.sh test      [--dev]  내 번호로 시험 1통(묻고 «y» 일 때만) — 고객에게는 안 감
#   --dev 없으면 운영(.env 은 ssh 표준입력으로만 보낸다 — 명령줄에 값이 실리지 않는다).
#
# - 토큰·앱 시크릿·PIN 은 화면에 안 보이게 묻는다. 인자·환경변수로 받지 않는다. 토큰은 Meta 호출 때도 .env 에서 읽는다.
# - node 가 .env 를 고친다(sed 금지) · 먼저 .env.bak.<시각> 사본 · 권한 유지 · 멱등.
# - test 말고는 아무에게도 보내지 않는다. webhook(받기) 주소는 아직 서버에 없다 — 문서 §8-3.
set -euo pipefail

MODE="${1:-}"
case "$MODE" in keys|register|check|submit|templates|test) ;; *)
  echo "사용: bash $0 <keys|register|check|submit|templates|test> [--dev]"; exit 2 ;; esac

if [ "${2:-}" = "--dev" ]; then
  TARGET=dev; DIR=/opt/planq/dev-backend; PM2=planq-dev-backend
  RUN() { bash -c "$1"; }
else
  TARGET=prod; DIR=/opt/planq/backend; PM2=planq-prod-backend
  PROD=irene@87.106.78.146
  RUN() { ssh "$PROD" "$1"; }
fi

CODES=(generic verify task mention event sign bundle trial_end pay_overdue)
declare -A LABEL=(
  [generic]="업무 알림(제목 없음) — 꼭 필요: 이것이 있어야 채널이 켜짐"
  [verify]="번호 연결 인증번호 — 꼭 필요: 이것이 있어야 «연결하기» 가 열림"
  [task]="업무 알림(제목 있음)"
  [mention]="멘션 알림"
  [event]="일정 알림(제목·시각)"
  [sign]="서명 요청 알림"
  [bundle]="안 읽은 알림 묶음(건수)"
  [trial_end]="체험 종료 안내(대표)"
  [pay_overdue]="결제 기한 지남 안내(대표)"
)

# .env 고치기 — 표준입력: 줄마다 «키<TAB>값»
EDIT_JS='
const fs=require("fs");
const pairs=fs.readFileSync(0,"utf8").split("\n").filter(Boolean).map(l=>{const i=l.indexOf("\t");return [l.slice(0,i),l.slice(i+1)];});
if(!pairs.length){console.log("  바꾼 값 없음");process.exit(0);}
const f=process.argv[1];
const st=fs.statSync(f);
fs.copyFileSync(f, f+".bak."+new Date().toISOString().replace(/[-:T.Z]/g,""));
let lines=fs.readFileSync(f,"utf8").split("\n");
const SQ=String.fromCharCode(39), DQ=String.fromCharCode(34), BQ=String.fromCharCode(96);
const q=(v)=>(/[#\s]/.test(v)||v.includes(SQ)||v.includes(DQ)||v.includes(BQ))?(v.includes(SQ)?(v.includes(DQ)?null:DQ+v+DQ):SQ+v+SQ):v;
for(const [k,v] of pairs){ if(!/^[A-Z0-9_]+$/.test(k)){console.error("  ✗ 이상한 키 이름");process.exit(1);} if(q(v)===null){console.error("  ✗ "+k+": 값에 작은따옴표와 큰따옴표가 둘 다 있어 .env 에 안전하게 못 씁니다");process.exit(1);} }
const set=(k,v)=>{const i=lines.findIndex(l=>l.startsWith(k+"="));const row=k+"="+v;if(i>=0)lines[i]=row;else{if(lines[lines.length-1]==="")lines.pop();lines.push(row,"");}};
for(const [k,v] of pairs) set(k,q(v));
const chk=require("dotenv").parse(lines.join("\n"));
for(const [k,v] of pairs) if(chk[k]!==v){console.error("  ✗ "+k+": .env 로 읽었을 때 값이 달라집니다 — 고치지 않았습니다");process.exit(1);}
fs.writeFileSync(f,lines.join("\n")); fs.chmodSync(f, st.mode & 0o777);
console.log("  .env 고침 (사본 남김) — "+pairs.map(p=>p[0]).join(", "));
'

# Meta Graph 호출 공용 — 토큰은 .env 에서만 읽고 찍지 않는다. 오류 문구에 토큰이 섞이면 가린다.
GRAPH_JS_HEAD='
require("dotenv").config();
const E=(k)=>(process.env[k]||"").trim();
const TOKEN=E("WA_ACCESS_TOKEN"), PHONE=E("WA_PHONE_NUMBER_ID"), WABA=E("WA_WABA_ID"), VER=E("WA_GRAPH_VERSION")||"v23.0";
const hide=(s)=>TOKEN?String(s).split(TOKEN).join("***"):String(s);
async function graph(method, path, body){
  const ctl=new AbortController(); const t=setTimeout(()=>ctl.abort(),15000);
  try{
    const r=await fetch("https://graph.facebook.com/"+VER+"/"+path,{method,signal:ctl.signal,headers:{Authorization:"Bearer "+TOKEN,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
    const j=await r.json().catch(()=>({}));
    return {ok:r.ok,status:r.status,j};
  }catch(e){return {ok:false,status:0,j:{error:{message:e.name==="AbortError"?"시간 초과(15초)":e.message}}};}
  finally{clearTimeout(t);}
}
const err=(r)=>hide((r.j&&r.j.error&&(r.j.error.error_user_msg||r.j.error.message))||("HTTP "+r.status));
'

CHECK_JS="$GRAPH_JS_HEAD"'
(async()=>{
  const has=(k)=>!!E(k);
  console.log("  토큰 / 앱 시크릿          :", has("WA_ACCESS_TOKEN")?"있음":"없음", "/", has("WA_APP_SECRET")?"있음":"없음");
  console.log("  전화번호 ID / WABA ID     :", has("WA_PHONE_NUMBER_ID")?"있음":"없음", "/", has("WA_WABA_ID")?"있음":"없음");
  console.log("  webhook 확인 토큰         :", has("WA_WEBHOOK_VERIFY_TOKEN")?"있음":"없음");
  const codes=process.argv.slice(1);
  const present=codes.filter(c=>has("WA_TPL_"+c.toUpperCase()));
  console.log("  양식 이름                 :", present.length+"/"+codes.length, present.length?("("+present.join(", ")+")"):"");
  let T=null,P=null; try{T=require("./services/messenger/templates");P=require("./services/messenger/providers");}catch(e){}
  if(T&&P&&P.senderProfile){
    console.log("  채널 켜짐(configured)     :", P.configured("whatsapp")?"예":"아니오 — "+(!TOKEN||!PHONE?"토큰·전화번호 ID 없음":"generic 양식 이름 기다림"));
    console.log("  번호 연결 열림            :", P.configured("whatsapp")&&T.templateId("whatsapp","verify")?"예":"아니오 (verify 양식 이름 필요)");
  } else console.log("  채널 켜짐                 : (이 서버 코드는 아직 이전 판 — 다음 배포 뒤 다시 check)");
  if(process.env.NODE_ENV!=="production"){const n=String(process.env.MESSENGER_DEV_ALLOW_NUMBERS||"").split(",").filter(s=>s.trim()).length;console.log("  개발 허용 번호            :", n+"개 (이 번호로만 보냄)");}
  if(!TOKEN||!PHONE){process.exit(0);}
  const r=await graph("GET",PHONE+"?fields=display_phone_number,verified_name,name_status,new_name_status,code_verification_status,quality_rating,platform_type,status,messaging_limit_tier");
  if(!r.ok){console.log("  ✗ Meta 번호 조회 실패:", err(r)); process.exit(0);}
  const p=r.j;
  console.log("  ▸ Meta 번호               :", p.display_phone_number||"?", "·", p.verified_name||"?");
  console.log("    표시 이름 심사          :", p.name_status||"?", p.new_name_status&&p.new_name_status!=="NONE"?("(새 이름 "+p.new_name_status+")"):"");
  console.log("    Cloud API 등록          :", p.platform_type==="CLOUD_API"?"됨":("안 됨 ("+(p.platform_type||"?")+") — register 실행"));
  console.log("    번호 상태 / 품질 / 한도 :", p.status||"?", "/", p.quality_rating||"?", "/", p.messaging_limit_tier||"?");
  if(WABA){
    const t=await graph("GET",WABA+"/message_templates?fields=name,status,language&limit=100");
    if(t.ok){const L=(t.j.data||[]);console.log("  ▸ WABA 양식("+L.length+")       :", L.map(x=>x.name+"/"+x.language+"="+x.status).join(", ")||"없음");}
    else console.log("  ✗ 양식 목록 조회 실패:", err(t));
  }
  process.exit(0);
})();
'

REGISTER_JS="$GRAPH_JS_HEAD"'
(async()=>{
  const pin=require("fs").readFileSync(0,"utf8").trim();
  if(!TOKEN||!PHONE){console.log("  ✗ 토큰·전화번호 ID 가 없습니다 — 먼저 keys");process.exit(1);}
  const r=await graph("POST",PHONE+"/register",{messaging_product:"whatsapp",pin});
  console.log(r.ok&&r.j.success?"  ✓ Cloud API 등록됨":"  ✗ 등록 실패: "+err(r));
  process.exit(r.ok?0:1);
})();
'

TEST_JS="$GRAPH_JS_HEAD"'
(async()=>{
  const [to,tpl,lang]=require("fs").readFileSync(0,"utf8").split("\n");
  if(!TOKEN||!PHONE){console.log("  ✗ 토큰·전화번호 ID 가 없습니다 — 먼저 keys");process.exit(1);}
  const r=await graph("POST",PHONE+"/messages",{messaging_product:"whatsapp",to:to.replace(/^\+/,""),type:"template",template:{name:tpl,language:{code:lang}}});
  const id=r.j&&r.j.messages&&r.j.messages[0]&&r.j.messages[0].id;
  console.log(r.ok&&id?"  ✓ 보냄 — 휴대폰 WhatsApp 을 확인하세요(메시지 id 끝 "+String(id).slice(-6)+")":"  ✗ 보내기 실패: "+err(r));
  process.exit(r.ok?0:1);
})();
'

PAIRS=""
add_pair() {
  case "$2" in *$'\n'*|*$'\r'*|*$'\t'*) echo "✗ $1: 값에 줄바꿈·탭이 있습니다. 다시 실행해 주세요."; exit 1 ;; esac
  PAIRS+="$1"$'\t'"$2"$'\n'
}
apply_env() {
  printf '%s' "$PAIRS" | RUN "cd $DIR && node -e '$EDIT_JS' $DIR/.env"
  PAIRS=""
  echo "▶ 백엔드 재시작 ($PM2)"
  RUN "pm2 restart $PM2 --update-env >/dev/null 2>&1; sleep 5"
}

case "$MODE" in
keys)
  echo "▶ WhatsApp 자격을 ${TARGET} 서버(.env)에 넣습니다. (Meta 비즈니스 설정 > 시스템 사용자 > 토큰 · WhatsApp > API 설정)"
  read -r -s -p "  시스템 사용자 토큰(영구 · 입력해도 안 보입니다): " TK; echo
  read -r -p "  전화번호 ID (Enter = 1615721771614307 · +82 70 8080 3664): " PH; PH="${PH:-1615721771614307}"
  read -r -p "  WhatsApp 비즈니스 계정(WABA) ID (Enter = 1511429324179504): " WB; WB="${WB:-1511429324179504}"
  read -r -s -p "  앱 시크릿 (앱 PlanQ > 앱 설정 > 기본 설정 · 안 보입니다): " AS; echo
  [ -n "$TK" ] && [ -n "$AS" ] || { echo "✗ 토큰·앱 시크릿이 비었습니다. 다시 실행해 주세요."; exit 1; }
  case "$PH$WB" in *[!0-9]*) echo "✗ 전화번호 ID·WABA ID 는 숫자만입니다."; exit 1 ;; esac
  add_pair WA_ACCESS_TOKEN "$TK"; add_pair WA_PHONE_NUMBER_ID "$PH"; add_pair WA_WABA_ID "$WB"; add_pair WA_APP_SECRET "$AS"
  unset TK AS
  if ! RUN "grep -q '^WA_WEBHOOK_VERIFY_TOKEN=.\+' $DIR/.env"; then
    add_pair WA_WEBHOOK_VERIFY_TOKEN "$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
    echo "  webhook 확인 토큰은 새로 만들었습니다(받기 주소를 만들 때 씁니다 — 화면에 안 찍음)."
  fi
  if [ "$TARGET" = "dev" ] && ! RUN "grep -q '^MESSENGER_DEV_ALLOW_NUMBERS=.\+' $DIR/.env"; then
    read -r -p "  개발서버에서 받아 볼 번호(+8210…, 여럿이면 쉼표 · 비우면 아무에게도 안 감): " AL
    [ -n "$AL" ] && add_pair MESSENGER_DEV_ALLOW_NUMBERS "$AL"
    unset AL
  fi
  apply_env ;;
templates)
  echo "▶ 심사 통과한 WhatsApp 양식 이름을 ${TARGET} 서버(.env)에 넣습니다. (WhatsApp 관리자 > 메시지 템플릿 > 이름)"
  echo "  Enter = submit 으로 신청한 이름(planq_<양식>_v1) · 건너뛰려면 - 입력. 언어는 ko·en 두 가지가 통과해 있어야 합니다(서버가 ko/en 으로 보냄)."
  echo "  ★ generic·verify 가 들어가면 그 서버에서 «번호 연결» 이 열립니다 — Meta 결제 수단 등록 뒤에 넣으세요(없으면 인증번호가 안 갑니다)."
  for c in "${CODES[@]}"; do
    read -r -p "  ${LABEL[$c]} [Enter = planq_${c}_v1]: " V
    V="${V:-planq_${c}_v1}"
    [ "$V" = "-" ] && continue
    add_pair "WA_TPL_$(echo "$c" | tr '[:lower:]' '[:upper:]')" "$V"
  done
  unset V
  apply_env ;;
register)
  echo "▶ +82 70 8080 3664 를 Cloud API 에 등록합니다(${TARGET} .env 의 토큰 사용). 한 번만 하면 됩니다."
  echo "  2단계 인증 PIN 6자리를 새로 정합니다 — 잊지 않게 따로 적어 두세요(번호를 옮길 때 필요)."
  read -r -s -p "  PIN 6자리: " PIN; echo
  read -r -s -p "  PIN 한 번 더: " PIN2; echo
  [ "$PIN" = "$PIN2" ] || { echo "✗ 두 PIN 이 다릅니다."; exit 1; }
  case "$PIN" in [0-9][0-9][0-9][0-9][0-9][0-9]) ;; *) echo "✗ PIN 은 숫자 6자리입니다."; exit 1 ;; esac
  printf '%s' "$PIN" | RUN "cd $DIR && timeout 60 node -e '$REGISTER_JS' 2>&1 | grep -v 'injected env'"
  unset PIN PIN2 ;;
submit)
  HERE="$(cd "$(dirname "$0")" && pwd)"
  echo "▶ 알림 양식 9종(ko·en = 18개)을 Meta 에 심사 신청합니다(${TARGET} .env 의 토큰·WABA(메시징 계정) ID 사용)."
  echo "  문구: $HERE/whatsapp-templates-submit.js · 이미 있는 이름·언어는 건너뜁니다 · 아무에게도 메시지를 보내지 않습니다."
  read -r -p "  심사 신청할까요? [y/N] " YN
  case "$YN" in [Yy]*) ;; *) echo "  신청하지 않았습니다."; exit 0 ;; esac
  { printf '%s\n' "$GRAPH_JS_HEAD"; cat "$HERE/whatsapp-templates-submit.js"; } | RUN "cd $DIR && timeout 180 node - 2>&1 | grep -v 'injected env'" ;;
test)
  echo "▶ 시험 1통 — 받는 사람은 지금 입력하는 번호 하나뿐입니다(${TARGET} .env 의 토큰 사용)."
  read -r -p "  받을 번호(+8210… · WhatsApp 깔린 내 번호): " TO
  case "$TO" in +[0-9]*) ;; *) echo "✗ +82… 꼴로 넣어 주세요."; exit 1 ;; esac
  read -r -p "  양식 이름 (Enter = hello_world · Meta 기본 시험 양식): " TPL; TPL="${TPL:-hello_world}"
  read -r -p "  언어 (Enter = en_US): " LG; LG="${LG:-en_US}"
  read -r -p "  ${TO} 로 «${TPL}» 1통을 보낼까요? [y/N] " YN
  case "$YN" in [Yy]*) ;; *) echo "  보내지 않았습니다."; exit 0 ;; esac
  printf '%s\n%s\n%s\n' "$TO" "$TPL" "$LG" | RUN "cd $DIR && timeout 60 node -e '$TEST_JS' 2>&1 | grep -v 'injected env'"
  unset TO ;;
esac

if [ "$MODE" != "test" ]; then
  echo "▶ 상태 (값은 보이지 않습니다)"
  RUN "cd $DIR && timeout 90 node -e '$CHECK_JS' ${CODES[*]} 2>&1 | grep -v 'injected env'"
fi
echo "✅ 끝."
