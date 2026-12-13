#!/usr/bin/env bash
# SNS 채널 앱 자격(Client ID·Secret) 넣기 — 값이 채팅·명령 기록·ps 를 지나지 않게 (docs/SNS_AUTOPILOT_DESIGN.md §9)
#
# 사용: bash /opt/planq/scripts/set-social-env.sh <linkedin|youtube|threads|instagram|facebook> [--dev]
#   - 서버 창(개발서버 터미널)에서 직접 실행한다. 대화형이라 방 안 «!» 로는 안 된다.
#   - Client ID 는 보이게, Secret 은 안 보이게 묻는다. 인자·환경변수로 받지 않는다.
#   - 값은 표준입력으로만 운영에 보낸다(ssh 명령줄에 싣지 않는다). node 가 .env 를 고친다(sed 치환 금지 — 값에 $·따옴표가 있어도 안전).
#   - 먼저 .env.bak.<시각> 사본 · 권한 유지 · 멱등.
#   - 끝에 값 없이 세 줄만 확인: configured · 암호 키 · 리디렉션 주소.
#   - instagram 은 비즈니스용 Facebook 로그인(docs/SNS_LANG_CAROUSEL_DESIGN.md §1): Meta 앱 PlanQ 의 앱 ID · 앱 시크릿 · 구성 ID 세 값을 묻는다
#     → SOCIAL_META_APP_ID · SOCIAL_META_APP_SECRET · SOCIAL_INSTAGRAM_CONFIG_ID (구성 ID 는 비밀은 아니지만 같은 길로 넣는다 — 화면에는 보인다).
set -euo pipefail

P="${1:-}"
case "$P" in linkedin|youtube|threads|instagram|facebook) ;; *)
  echo "사용: bash $0 <linkedin|youtube|threads|instagram|facebook> [--dev]"; exit 2 ;; esac
UP=$(echo "$P" | tr '[:lower:]' '[:upper:]')
if [ "$P" = "instagram" ]; then
  K_ID=SOCIAL_META_APP_ID; K_SEC=SOCIAL_META_APP_SECRET; K_CFG=SOCIAL_INSTAGRAM_CONFIG_ID
  L_ID="Meta 앱 ID (앱 대시보드 > 앱 설정 > 기본 설정)"; L_SEC="앱 시크릿"
else
  K_ID="SOCIAL_${UP}_CLIENT_ID"; K_SEC="SOCIAL_${UP}_CLIENT_SECRET"; K_CFG=-
  L_ID="Client ID"; L_SEC="Client Secret"
fi

if [ "${2:-}" = "--dev" ]; then
  TARGET=dev; DIR=/opt/planq/dev-backend; PM2=planq-dev-backend
  RUN() { bash -c "$1"; }
else
  TARGET=prod; DIR=/opt/planq/backend; PM2=planq-prod-backend
  PROD=irene@87.106.78.146
  RUN() { ssh "$PROD" "$1"; }
fi

echo "▶ $P 앱 자격을 ${TARGET} 서버(.env)에 넣습니다."
read -r -p "  $L_ID: " CID
read -r -s -p "  $L_SEC (입력해도 화면에 안 보입니다): " CSEC; echo
CCFG=-
if [ "$K_CFG" != "-" ]; then
  read -r -p "  구성 ID (비즈니스용 Facebook 로그인 > 구성 — 숫자): " CCFG
  [ -n "$CCFG" ] || { echo "✗ 구성 ID 가 비었습니다. 다시 실행해 주세요."; exit 1; }
fi
[ -n "$CID" ] && [ -n "$CSEC" ] || { echo "✗ 빈 값입니다. 다시 실행해 주세요."; exit 1; }
case "$CID$CSEC$CCFG" in *$'\n'*|*$'\r'*) echo "✗ 값에 줄바꿈이 있습니다."; exit 1 ;; esac

ENABLE=0
if ! RUN "grep -q '^SOCIAL_PUBLISH_ENABLED=1' $DIR/.env"; then
  read -r -p "  자동 발송 기능을 켤까요? (채널별 «준비됨» 스위치가 꺼져 있는 동안은 아무것도 안 나갑니다) [Y/n] " YN
  case "${YN:-Y}" in [Nn]*) ENABLE=0 ;; *) ENABLE=1 ;; esac
fi

# .env 고치기 — 표준입력 4줄(ID · Secret · 켜기 여부 · 구성 ID 또는 «-») · 키 이름은 인자(값이 아니다)
EDIT_JS='
const fs=require("fs");
const [id,sec,en,cfg]=fs.readFileSync(0,"utf8").split("\n");
const f=process.argv[1], KID=process.argv[2], KSEC=process.argv[3], KCFG=process.argv[4];
const st=fs.statSync(f);
fs.copyFileSync(f, f+".bak."+new Date().toISOString().replace(/[-:T.Z]/g,""));
let lines=fs.readFileSync(f,"utf8").split("\n");
const SQ=String.fromCharCode(39), DQ=String.fromCharCode(34), BQ=String.fromCharCode(96);
const q=(v)=>(/[#\s]/.test(v)||v.includes(SQ)||v.includes(DQ)||v.includes(BQ))?(v.includes(SQ)?(v.includes(DQ)?null:DQ+v+DQ):SQ+v+SQ):v;
const vals=[id,sec].concat(KCFG!=="-"?[cfg]:[]);
for(const v of vals) if(q(v)===null){console.error("  ✗ 값에 작은따옴표와 큰따옴표가 둘 다 있어 .env 에 안전하게 못 씁니다");process.exit(1);}
const set=(k,v)=>{const i=lines.findIndex(l=>l.startsWith(k+"="));const row=k+"="+v;if(i>=0)lines[i]=row;else{if(lines[lines.length-1]==="")lines.pop();lines.push(row,"");}};
set(KID,q(id)); set(KSEC,q(sec)); if(KCFG!=="-") set(KCFG,q(cfg));
const chk=require("dotenv").parse(lines.join("\n"));
if(chk[KID]!==id||chk[KSEC]!==sec||(KCFG!=="-"&&chk[KCFG]!==cfg)){console.error("  ✗ .env 로 읽었을 때 값이 달라집니다 — 고치지 않았습니다");process.exit(1);}
if(en==="1") set("SOCIAL_PUBLISH_ENABLED","1");
fs.writeFileSync(f,lines.join("\n")); fs.chmodSync(f, st.mode & 0o777);
console.log("  .env 고침 (사본 남김)");
'
printf '%s\n%s\n%s\n%s\n' "$CID" "$CSEC" "$ENABLE" "$CCFG" | RUN "cd $DIR && node -e '$EDIT_JS' $DIR/.env $K_ID $K_SEC $K_CFG"
unset CID CSEC CCFG

echo "▶ 백엔드 재시작 ($PM2)"
RUN "pm2 restart $PM2 --update-env >/dev/null 2>&1; sleep 5"

echo "▶ 확인 (값은 보이지 않습니다)"
CHECK_JS='
require("dotenv").config();
const p=require("./services/social/socialProviders"), t=require("./services/social/socialTokens");
const P=process.argv[1];
console.log("  configured:", p.configured(P), p.AUTO_PROVIDERS && !p.AUTO_PROVIDERS.includes(P) ? "(이 서버 코드에 아직 "+P+" 연결이 없음 — 다음 배포 뒤 true)" : "");
console.log("  encryption key:", t.keyRefused() ? "fallback (연결이 거절됩니다 — EMAIL_ENCRYPTION_KEY 확인 필요)" : "ok");
console.log("  redirect_uri:", p.redirectUri ? p.redirectUri(P) : "(알 수 없음)");
process.exit(0);
'
RUN "cd $DIR && timeout 60 node -e '$CHECK_JS' $P 2>&1 | grep -v 'injected env'"
echo
echo "✅ 끝. 위 redirect_uri 가 $P 앱 설정에 등록된 주소와 같아야 합니다."
