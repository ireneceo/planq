#!/usr/bin/env bash
# 카카오 알림톡(솔라피) 자격·양식 ID 넣기 — 값이 채팅·명령 기록·ps 를 지나지 않게 (set-social-env.sh 와 같은 방식)
#   설계 docs/messenger-integration/STEP1_OUTBOUND_NOTIFY_DESIGN_v3_DRAFT.md §8
#
# 사용 (서버 창에서 직접 — 대화형이라 방 안 «!» 로는 안 된다):
#   bash /opt/planq/scripts/set-solapi-env.sh keys       [--dev]   API Key · API Secret · 발신프로필 ID(PFID)
#   bash /opt/planq/scripts/set-solapi-env.sh templates  [--dev]   심사 통과한 양식 ID(9종) — Enter 는 그대로 둠
#   bash /opt/planq/scripts/set-solapi-env.sh check      [--dev]   값 없이 상태만
#   --dev 없으면 운영(.env 은 ssh 표준입력으로만 보낸다 — 명령줄에 값이 실리지 않는다).
#
# - Secret 은 화면에 안 보이게 묻는다. 인자·환경변수로 받지 않는다.
# - node 가 .env 를 고친다(sed 금지 — 값에 $·따옴표가 있어도 안전) · 먼저 .env.bak.<시각> 사본 · 권한 유지 · 멱등.
# - 이 스크립트는 **아무것도 보내지 않는다**. 끝에 값 없이 상태만 출력한다.
#   카카오 채널은 generic 양식 ID 까지 들어가야 «켜짐» 이다(키만 넣으면 «양식 기다림»). 번호 연결은 verify 양식이 있어야 열린다.
# - 개발서버는 MESSENGER_DEV_ALLOW_NUMBERS 에 적은 번호로만 보낸다(비어 있으면 아무에게도 안 감).
set -euo pipefail

MODE="${1:-}"
case "$MODE" in keys|templates|check) ;; *)
  echo "사용: bash $0 <keys|templates|check> [--dev]"; exit 2 ;; esac

if [ "${2:-}" = "--dev" ]; then
  TARGET=dev; DIR=/opt/planq/dev-backend; PM2=planq-dev-backend
  RUN() { bash -c "$1"; }
else
  TARGET=prod; DIR=/opt/planq/backend; PM2=planq-prod-backend
  PROD=irene@87.106.78.146
  RUN() { ssh "$PROD" "$1"; }
fi

# 양식 이름(코드) → 솔라피 화면에서 볼 이름. 순서 = 심사 신청 순서(문서 §8 묶음 1)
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

# .env 고치기 — 표준입력: 줄마다 «키<TAB>값» (값에 줄바꿈·탭 없음 — 아래에서 막는다)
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

# 상태 — 값은 하나도 찍지 않는다(있음/없음·켜짐 여부만)
CHECK_JS='
require("dotenv").config();
const has=(k)=>!!(process.env[k]||"").trim();
console.log("  솔라피 API Key / Secret :", has("SOLAPI_API_KEY")?"있음":"없음", "/", has("SOLAPI_API_SECRET")?"있음":"없음");
console.log("  발신프로필(PFID)        :", has("KAKAO_PFID")?"있음":"없음");
let T=null, P=null;
try { T=require("./services/messenger/templates"); P=require("./services/messenger/providers"); } catch(e) {}
const codes=process.argv.slice(1);
const present=codes.filter(c=>has("KAKAO_TPL_"+c.toUpperCase()));
console.log("  양식 ID                 :", present.length+"/"+codes.length, present.length?("("+present.join(", ")+")"):"");
if(!T||!P||!P.senderProfile){ console.log("  채널 켜짐               : (이 서버 코드는 아직 양식 종류별 이전 판 — 다음 배포 뒤 다시 check)"); process.exit(0); }
console.log("  채널 켜짐(configured)   :", P.configured("kakao") ? "예" : "아니오 — "+(!has("SOLAPI_API_KEY")||!has("SOLAPI_API_SECRET")?"키 없음":!has("KAKAO_PFID")?"PFID 없음":"generic 양식 ID 기다림"));
console.log("  번호 연결 열림          :", P.configured("kakao") && T.templateId("kakao","verify") ? "예" : "아니오 (verify 양식 ID 필요)");
if(process.env.NODE_ENV!=="production"){ const n=String(process.env.MESSENGER_DEV_ALLOW_NUMBERS||"").split(",").filter(s=>s.trim()).length; console.log("  개발 허용 번호          :", n+"개 (이 번호로만 보냄)"); }
process.exit(0);
'

TMP_PAIRS=""
add_pair() { # 키 값
  case "$2" in *$'\n'*|*$'\r'*|*$'\t'*) echo "✗ $1: 값에 줄바꿈·탭이 있습니다. 다시 실행해 주세요."; exit 1 ;; esac
  TMP_PAIRS+="$1"$'\t'"$2"$'\n'
}

if [ "$MODE" = "keys" ]; then
  echo "▶ 솔라피 자격을 ${TARGET} 서버(.env)에 넣습니다. (솔라피 콘솔 > 개발/연동 > API Key 관리 · 카카오 채널 연동 > 발신프로필)"
  read -r -p "  API Key: " K
  read -r -s -p "  API Secret (입력해도 화면에 안 보입니다): " S; echo
  read -r -p "  발신프로필 ID (PFID — KA01PF… 로 시작): " PF
  [ -n "$K" ] && [ -n "$S" ] && [ -n "$PF" ] || { echo "✗ 빈 값이 있습니다. 다시 실행해 주세요."; exit 1; }
  add_pair SOLAPI_API_KEY "$K"; add_pair SOLAPI_API_SECRET "$S"; add_pair KAKAO_PFID "$PF"
  unset K S PF
  if [ "$TARGET" = "dev" ] && ! RUN "grep -q '^MESSENGER_DEV_ALLOW_NUMBERS=.\+' $DIR/.env"; then
    read -r -p "  개발서버에서 받아 볼 번호(+8210…, 여럿이면 쉼표 · 비우면 아무에게도 안 감): " AL
    [ -n "$AL" ] && add_pair MESSENGER_DEV_ALLOW_NUMBERS "$AL"
    unset AL
  fi
elif [ "$MODE" = "templates" ]; then
  echo "▶ 심사 통과한 알림톡 양식 ID 를 ${TARGET} 서버(.env)에 넣습니다. (솔라피 콘솔 > 알림톡 템플릿 > 템플릿 ID)"
  echo "  아직 통과 안 한 양식은 Enter 로 건너뜁니다 — 그 양식은 «꺼짐»(업무 알림은 generic 으로, 결제·체험 안내는 메일만)."
  for c in "${CODES[@]}"; do
    read -r -p "  ${LABEL[$c]} [$c]: " V
    [ -n "$V" ] && add_pair "KAKAO_TPL_$(echo "$c" | tr '[:lower:]' '[:upper:]')" "$V"
  done
  unset V
fi

if [ "$MODE" != "check" ]; then
  printf '%s' "$TMP_PAIRS" | RUN "cd $DIR && node -e '$EDIT_JS' $DIR/.env"
  TMP_PAIRS=""
  echo "▶ 백엔드 재시작 ($PM2)"
  RUN "pm2 restart $PM2 --update-env >/dev/null 2>&1; sleep 5"
fi

echo "▶ 상태 (값은 보이지 않습니다 · 아무것도 보내지 않았습니다)"
RUN "cd $DIR && timeout 60 node -e '$CHECK_JS' ${CODES[*]} 2>&1 | grep -v 'injected env'"
echo "✅ 끝."
