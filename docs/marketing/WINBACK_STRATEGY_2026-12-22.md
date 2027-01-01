# 가입 뒤 안 들어오는 고객 — 다시 부르기 전략 (2026-12-22)

> Irene: *"가입해서 들어왔다가 안들어오는 고객에게 푸시할 방법 없을까? 이메일로 꼬실 방법? 당신은 지금 고객 또는 팀원과 완벽하게 협업할 기회를 미루고 있다. 이런 업무관리는 매출에 지대한 영향을 미친다. 어때? fable 검토해줘. 마케팅 전략이 필요한데."*
> [Opus] 실측 · [Fable] decision 1회 · 상태: **(가) 확정 — Irene «권고대로» 2026-12-22 = D76** · 진행 §8.

## 1. 실측 (운영 읽기 전용 · 워크스페이스 주인 기준 · 접속 = 로그인·세션 갱신 중 늦은 쪽)
- 26곳 중 우리 것 추정 5곳(메일 도메인·관리자 기준)을 뺀 21곳(사람 20명). 지인·시험 계정이 섞였는지는 모른다.
- 7일 넘게 안 들어온 곳 **14**. 마지막 접속이 가입 당일 8 · 1~2일 3 · 14일 2 · 55일 1.
- 14곳 중 업무 0건 12 · 혼자 13 · 고객 0명 13.
- 이메일 미확인 5(ws 4·13·15·16·22) → **보낼 수 있는 곳 9**: 쓰다 멈춤 1(ws 12) · 당일~2일 8(ws 7·10·11·14·18·23·25·27).
- 7일 안에 접속했지만 업무·대화가 없는 곳 3(ws 5·19·20, 19·20 은 같은 사람 → 2명).
- 가입 설문 응답 0 · «신규 고객» 화면의 초안으로 보낸 글 0.

## 2. [Fable] 판정 요지
- 이탈이 아니라 **첫날 실패**. 가치를 본 적 없는 사람에게 «기회를 미루고 있다» 는 닿지 않고, 받는 사람을 탓하는 말투다. «매출에 지대한 영향» 은 근거 수치가 없고 메일에 넣으면 광고가 된다.
- 살릴 것은 «안 하는 것의 비용» — 자리는 메일이 아니라 랜딩·화면 안.
  - ko 「고객 요청이 카톡·메일·전화에 흩어져 있으면, 빠뜨린 한 건이 다음 계약을 가릅니다.」
  - en "When client requests are scattered across chat, email and calls, the one you miss is the one that costs you the next contract."
- 가입 주 1곳 규모 → 자동화 대신 사람이 1:1. 본 게임은 새 가입 첫날(1영업일 안 환영 + 질문 하나, 3일째 업무 0이면 한 번 더, 그 뒤 없음).
- **D56 유지** + 해석 한 줄 추가 권고: 사람이 1:1 로 보내는 도움 제안·질문은 광고로 치지 않는다. 조건 = 관리자가 직접 · 가치 주장/혜택/기한/유료 권유 없음 · 답 없으면 다시 먼저 걸지 않음 · 21~08시 안 보냄.

## 3. [Opus] 확인 뒤 바꾼 것 — 보내는 길
Fable 은 안내방(«신규 고객» 화면) 발송을 전제했다. 코드 확인 결과 떠난 사람에게는 맞지 않는다.
- 안내방 글은 종류가 `message` 라 5분 메일에 **본문이 빠지고 제목·링크만** 나간다(`unreadEscalationCron.toMailItems`). 회신 주소도 따로 안 넣는다 → 로그인해야 질문을 읽는다.
- 화면 기간은 7·30·90일뿐 → 가입 91일 넘은 곳은 목록에 없다.
- 그래서 **떠난 9곳 = Irene 이 자기 메일(Q mail)에서 한 통씩**, 들어오고 있는 2명·새 가입 = 안내방.

## 4. 문구 (Fable)
**A 쓰다 멈춤** — ko 「안녕하세요, PlanQ 를 만드는 Irene 입니다. 한동안 쓰시다가 최근 들어오지 않으셔서 직접 여쭤봅니다. 어떤 점이 안 맞았는지 한 줄만 알려 주실 수 있을까요? 고칠 수 있는 것이면 고치겠습니다. 이 글 뒤로 다시 연락드리지 않습니다.」
en "Hi, this is Irene — I build PlanQ. You used it for a while and then stopped, so I wanted to ask directly: what didn't work for you? One line is plenty. If it's something we can fix, we will. I won't follow up after this message."

**B 당일~2일** — ko 「안녕하세요, PlanQ 를 만드는 Irene 입니다. 가입 후 어디서 막히셨는지 궁금해 여쭤봅니다. 번호만 답해 주셔도 됩니다 — 1 뭘 먼저 해야 할지 몰랐다 · 2 우리 일에 안 맞았다 · 3 그냥 둘러봤다 · 4 다른 이유. 이 글 뒤로 다시 연락드리지 않습니다.」
en "Hi, this is Irene — I build PlanQ. I'd like to know where things stalled after you signed up. A number is enough: 1 wasn't sure what to do first · 2 didn't fit our work · 3 just looking · 4 something else. I won't follow up after this message."

**C 접속은 하는데 비어 있음** — ko 「지금 진행 중인 일 하나만 여기 적어 주시면, PlanQ 에서 어떻게 나눠 담으면 되는지 바로 답해 드릴게요. 화면을 같이 보며 하는 30분 안내(무료)도 됩니다.」
en "Tell us one thing you're working on right now and we'll show you how to set it up in PlanQ. A free 30-minute walkthrough is also available."

**D 새 가입** — ko 「환영합니다! 어떤 일에 쓰려고 가입하셨는지 한 줄만 알려 주시면, 거기 맞는 시작 방법을 알려 드릴게요. PlanQ 팀이 직접 봅니다.」
en "Welcome! Tell us in one line what you signed up to do, and we'll point you to the best way to start. The PlanQ team reads this room."

## 5. 측정·중단 · 만들지 않는 것 (Fable)
- 떠난 곳: 답장 수 · 7일 안 재접속 · 14일 안 첫 업무. 성공 = 떠난 이유 3건 이상. 한 곳 한 번만, 답 0이면 접는다.
- 새 가입 다음 10곳: 7일 안 첫 업무 5곳 이상이면 계속, 아니면 메시지가 아니라 첫 화면 문제.
- 안 만듦: 자동 재방문 메일·푸시, 휴면 푸시, 할인·기한 미끼, 초대받은 사람에게 PlanQ 가 직접 연락.
- 다시 볼 때: 가입이 주 10곳을 넘거나 사람이 보낸 글의 효과가 숫자로 보일 때(기준치는 추측).

## 6. Irene 결정
(가) 권고 — D56 유지 + 1:1 해석 추가. 답이 오면: Q mail 에 9통 초안(보내기는 Irene) · «신규 고객» 초안 문구를 C·D 로 바꿈(지금 `inactive` 초안의 «15분» 은 실제 30분 안내와 다름) · 91일 넘은 곳도 보이게 · DECISIONS 추가.
(나) D56 을 바꿔 광고 수신 동의 + 자동 재방문 메일. 지금 14곳은 동의가 없어 여전히 못 보내고, 2년 재확인·처리방침 개정이 따른다.

## 7. 확인 못 한 것
- KISA 안내서(2026-11 8차 개정) 원문을 못 읽었다 — 1:1 질문 메일이 광고가 아니라는 것, 무료 가입이 «거래관계» 인지는 확정 아님(회색). 확정하려면 KISA 118 또는 법률 확인. 과징금은 관련 매출 최대 6%([KISA](https://www.kisa.or.kr/402/form?postSeq=2662)).
- 이메일 미확인 5곳이 인증에 막혀 못 들어온 것인지.
- 재방문율 외부 기준치 — 믿을 만한 B2B 수치를 못 찾았다.

## 8. 진행 (2026-12-22)
- 받는 사람 확인 → **9곳이 아니라 7곳**: ws 10 은 Irene 본인 계정(등록된 별칭 주소) · ws 25 는 애플 심사용으로 보이는 계정(이름 John Apple · 워크스페이스 Test)이라 뺌. 따라서 §1 의 «14곳 무접속» 도 실제 고객은 12곳.
- 보낼 곳: A(en) ws 12 · B(ko) ws 7·11·23·27 · B(en) ws 14·18. 끝 문장은 «같은 질문을 다시 드리지 않겠습니다 / I won't ask again» — ws 27 은 체험 중이라 자동 체험 안내가 계속 가므로 «다시 연락드리지 않습니다» 는 거짓이 된다.
- Q mail 새 메일 초안은 사람당 하나만 저장된다 → 7통 동시 초안 불가. ws 12 초안 1통 저장(#186), 나머지는 Irene 이 «새 메일 보내기» 권한을 켜면 방이 한 통씩 보낸다. **보낸 것 0.**
- 화면: «신규 고객» 초안 3종(inactive·stage_stalled·welcome ko/en) 교체 · 기간 365일 추가. API·3폭 확인.
- 보낸 날부터 7일(재접속·답장)·14일(첫 업무) 뒤 센다.

## 9. 보내는 주소·양식·말투 바꿈 (2026-12-22 · Irene «help@planq.kr로 보내야 … 우리 메일폼 … 마중나가는 마음»)
- §3·§4 의 «Irene 개인 메일 · A/B 문구» 는 폐기. **보내는 주소·회신 = help@planq.kr · PlanQ 메일 양식 · 문구 = `services/welcomeBackMail.js`**(그리기만, 보내는 코드 없음).
- 사실: help@planq.kr 은 워프로랩(ws 1) 메일함 help@irenewp.com 의 별칭 → AI 연결(지메이트 ws 21)로는 못 보낸다. 답장은 워프로랩 Q mail 로 온다(별칭 주소로 받은 것 — 견본 때 확인).
- 플랫폼 자동 메일의 실제 발신은 `SMTP_FROM`=help@irenewp.com 이다. 이 메일은 발신을 help@planq.kr 로 따로 적어야 하고, Gmail 이 주소를 바꿔 쓰지 않는지 견본으로 본다.
- 순서(승인 뒤): 1회 발송 스크립트 → Fable 완료 검증(외부 발송) → Irene 메일함으로 견본 3통 → 보낸 주소 확인 → 7통(한국 08~21시 · 직전에 다시 들어온 곳은 뺌 · 한 곳 한 번).
- 지메이트 Q mail 에 남은 옛 초안 #186 은 보내지 않는다.

### 9-1. 견본 결과 (2026-12-22 20:15) — 보낸 주소가 바뀌어 고객 발송 멈춤
- 발송 도구 `dev-backend/scripts/send-welcome-back.js` · Fable 완료 검증 PASS(그 뒤 «첫 실패에서 멈춤» 한 줄 추가 — 덜 보내는 쪽).
- 견본 3통이 Irene 메일함에 도착했지만 **보낸 주소가 help@irenewp.com 으로 바뀌어 찍혔다**(답장 주소는 help@planq.kr 그대로 · SPF·DKIM pass). 고객 발송 0통.
- 까닭(추정): Gmail help@irenewp.com 계정에 help@planq.kr 이 «다른 주소에서 메일 보내기» 로 등록돼 있지 않음. help@planq.kr 로 온 메일은 정상 도착(16통).
- 이어서: Irene 이 Gmail 에 주소 추가 → 견본 다시 → `from_email`=help@planq.kr 이면 `--apply`(한국 08~21시, 남은 7곳).
- 운영 실행법: 운영 /tmp 에 scripts/·services/ 를 만들어 두 파일을 복사하고 models·utils·node_modules·services/{emailService,lastActive}.js 는 /opt/planq/backend 것을 링크, 작업 폴더 /opt/planq/backend 에서 실행. 끝나면 지운다.

### 9-2. 발송 완료 (2026-12-24 09:32 KST)
- Gmail 에 help@planq.kr 등록 뒤 견본 3통 재발송 → 모두 `PlanQ <help@planq.kr>` · DKIM(planq.kr)·SPF pass → 고객 7곳 발송. EmailLog `welcome_back` 7행 sent(user 17·30·32·36·63·74·104) · 1분 뒤 반송 0 · 다시 돌리면 7곳 모두 «이미 보냄».
- 집계(운영 읽기만): **2026-12-31** 답장(help@planq.kr 로 온 메일)·반송·재접속(last_login_at·세션) / **2027-01-07** 첫 업무 생성. 비교 기준 = 발송 시점(재접속 0 · 업무 0건이 다수).
- 답이 없는 곳에는 다시 먼저 보내지 않는다(D76).

### 9-3. 8일 뒤 결과 (2027-01-01, 운영 읽기)
- 7통: 반송 0 · 답장 0 · 재접속 0(로그인·세션 모두 발송 전 날짜) · 사람이 만든 새 업무 0(user 32 의 6건은 반복 업무 자동 생성). 읽었는지는 알 수 없음(열람 추적 없음).
- 7곳뿐이라 효과를 단정하지 않는다. 다시 보내지 않는다(D76).
- «신규 고객» 화면(365일·새 초안)은 운영에 반영됨 · 개발 화면 1440/820/390 확인.
