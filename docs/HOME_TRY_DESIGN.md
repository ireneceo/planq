# 한국어 홈 — 직접 눌러 보는 칸 (2026-12-31 · 방 4750b911 · D148 2단계)

> Irene 조건: 실제로 동작 · 한 사람 횟수 상한 + 하루 비용 상한 · 넘거나 실패하면 예시 결과를 «예시» 라고 표시 ·
> 적은 글은 DB·로그·오류 기록·AI 사용 기록 어디에도 안 남김 · 전화번호·주민번호 모양은 보내기 전에 가림 ·
> «저장하지 않습니다» 는 실제로 지켜질 때만 · AI 제공사 쪽 보관도 확인해 사실대로 보고 · 문구는 글자 그대로.

## 확인한 사실
1. `taskPaste.planFromPaste` = AI 호출 + 후처리(원문 대조·날짜 풀기) + 고객 추천·담당 찾기(DB) + recordUsage(회사 몫). 앞 둘만 순수하다.
2. **로그로 새는 길이 있다** — `middleware/security.js` sqlInjectionProtection 이 본문 값이 패턴에 걸리면 앞 50자를 console.warn(라우트보다 먼저 돈다). 채팅 비밀값은 이미 예외.
   그 밖: JSON 파싱 실패 → errorHandler 가 `err.message` 를 기록(Node 는 JSON 오류 문구에 본문 앞부분을 넣는다: `Unexpected token … "…" is not valid JSON`) · `llm.js` 실패 시 제공사 오류 본문 200자를 로그와 `stats.last_error` 에.
   requestTiming·ai_usage_daily·nginx 접근 기록은 본문을 싣지 않는다.
3. `aiBudget.check` 는 플랫폼 전체 합계(운영 1차 $3 · 2차 $10)만 본다 — 용도별 상한은 없다. 공개 칸이 전부 태우면 고객 Cue 가 2차에서 같이 멈춘다.
4. 모델 gpt-6-luna(task_plan_list: maxTokens 8000 · 90초 · 3회 시도). 
5. **OpenAI 보관(공식 문서 «Data controls»)**: 학습에 안 씀 · 악용 감시 기록에 **최대 30일** 남음(ZDR/Modified Abuse Monitoring 은 OpenAI 승인 필요, 우리는 없음) · `store` 를 생략하면 프로젝트의 API call logging 설정을 따름 → `store:false` 를 명시하면 완료 저장은 안 됨 · 프롬프트 캐시는 암호화된 텐서로 최대 24시간.
6. Irene 결과 예시에 «디자이너» 가 있으나 제품의 붙여 넣기는 글에 멤버 이름이 있을 때만 담당을 채운다(직무를 짐작하지 않는다). 버튼 3개의 글은 한 개만 주어졌다.

## 만든 것 (Fable 설계 판정 READY-WITH-FIXES 반영)
- **나누기** — `services/taskPaste.readRequests`(AI 호출 + 원문 대조 + 날짜 풀기 · DB 0). 로그인한 화면 `planFromPaste` 는 그 위에 고객·담당·사용량. 지시문 한 벌.
- **주소** — `POST /api/home-try` `{ text }`(1~500자, 아니면 400). 답은 `{ tasks:[{ title(60자), due_date, due_in }] }`(최대 5) 또는 `{ example:true, reason:'limit'|'busy' }`. 한도·실패도 200. `no-store`.
- **예시 글도 실제로 돌린다** — 우리가 써 둔 글(`config/homeTry.json` examples)만 하루 한 번 결과를 서버 메모리에 기억한다. 방문자 글은 기억하지 않는다. 준비된 «예시» 결과는 한도·실패 때만.
- **상한** — IP 분 3·일 10 · 하루 `HOME_TRY_DAILY_USD`(기본 $0.30, UTC) · 한 시간은 그 1/6 · 동시 3 · 플랫폼 1차 한도를 넘으면 이 칸부터 멈춤. 장부를 못 읽으면 닫힌다(예시).
- **안 남기기** — `security.js` 이 경로 `text` 칸 예외 · `errorHandler` 깨진 JSON 문구 고정(모든 경로) · `llm.js` 용도 `home_try` 의 `sensitive`(실패 기록에 제공사 본문 없음 · `store:false` · 다시 부르지 않음) · 장부에는 횟수·토큰·금액만.
- **가림** — `homeTry.maskPersonal`: 주민·외국인번호, 휴대폰·지역·070·050·+82·15xx, 해외 전화, 이메일, 카드(13자리 이상), 줄표로 끊은 10자리 이상 번호(계좌·사업자번호), 키 모양. 사이 기호는 줄표·가운뎃점·빗금 등 한 벌. 줄표 없이 이어 쓴 10~12자리 계좌와 숫자를 한글로 적은 번호는 가리지 못한다.
- **화면** — `components/Landing/KoTry.tsx`. `<form>`·`name` 없음, 저장소에 안 씀. 운영 GTM 컨테이너(GTM-5WQHW96L)는 2026-12-31 확인 — GA4 뿐(Meta 픽셀·세션 기록·폼 태그 없음). OpenAI 픽셀은 «자동 고급 매칭» 이 꺼진 때만 실린다(기존 문).
- **직무를 짐작하지 않는다** — 실제 결과에 담당은 안 나온다. Irene 초안의 «디자이너» 도 «예시» 결과에서 뺐다(2026-12-31 «권고대로»).

## 여는 날 — `dev-backend/config/homeTry.json` (2026-12-31 Irene 답 «네 가지 모두 권고대로»)
- `openAt` = **2027-01-11 0시(한국)** = 처리방침 1.9 시행일(`policyNotices` privacy_1_9 · 제3조 한 줄 · 변경 이력). 그 전에는 운영에서 화면도 주소도 닫혀 있고, 그 시각이 되면 배포 없이 열린다.
- 1월 4일 뒤에 처음 배포되면 공지 7일이 모자라 배포 점검이 막는다 → 시행일(policyNotices · legal.json ko/en · common.json 띠 문구)과 `openAt` 을 **같이** 미룬다. `openAt` 이 시행일보다 이르면 `scripts/check-policy-notice-lead.js` 가 배포를 멈춘다.
- «적은 글은 저장하지 않습니다» 는 바로 아래 OpenAI 전송·최대 30일 보관 줄(`homeKo.try.fact`)과 한 몸이다 — 하나만 두지 않는다.
- 검색용 본문에는 여는 날부터 제목이 실린다(`seoArtifacts` tryBoxOpen).

## 검사
`node dev-backend/scripts/check-home-try.js`(가림·한도·안 남김 — 로그·DB 훑기, 대조군 포함 · 약 35초) · `node scripts/e2e/run.js --suite homestory`(세 폭).
OpenAI 보관 확인: https://developers.openai.com/api/docs/guides/your-data (2026-12-31).
