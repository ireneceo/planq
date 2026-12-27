# App Store 등록 준비 — PlanQ iOS

> 계정 생성 직후 **바로 채워 넣을 수 있게** 미리 정리한 문서. 코드 기준 사실만 적었다(추정 없음).
> 앱 코드는 이미 완성돼 있다(Capacitor Phase 0~5, Fable 게이트 통과). 남은 것은 애플 쪽 관문뿐이다.
> 작성 2026-08-22.

## 0. Irene 손이 필요한 것 (Claude 불가)

| 항목 | 왜 못 하나 |
|---|---|
| Apple Developer Program $99/년 | 본인 명의·본인 결제. **법인 명의면 D-U-N-S 번호 필요(발급 1~2주)** |
| Mac + Xcode 에서 빌드 | `.ipa` 는 macOS 전용. 갖고 계신 아이맥·맥북이면 충분하다(추가 장비 불필요) |
| APNs `.p8` 키 발급 | 애플 계정 안에서만. **한 번만 내려받을 수 있다** |
| App Store Connect 앱 레코드 생성 | 계정 소유자만 |

**서버는 하나도 더 필요 없다.** 앱은 `planq.kr` 을 그대로 띄우는 방식(Remote URL)이고,
푸시도 우리 백엔드가 APNs 로 직접 쏜다. 중계 서버 없음, 서버 비용 증가 0.

> **베타(TestFlight) 실행 순서는 `docs/IOS_BETA_RUNBOOK.md` 를 따른다.** 이 문서는 정식 등록 준비용이다.

### 맥에서 첫 실행
```bash
git clone git@github-planq:ireneceo/planq.git
cd planq/dev-frontend && npm install
npm run cap:sync:dev      # 앱이 dev.planq.kr 을 보게 (운영은 cap:sync:prod)
npm run cap:open:ios      # Xcode 열림 → 기기 선택 → ▶︎ Run
```
서명 경고가 뜨면 Xcode `Signing & Capabilities` 에서 팀을 본인 계정으로 지정.

### 서버에 넣을 값 (주시면 Claude 가 반영)
`.p8` 파일 · Key ID(10자리) · Team ID(10자리) → 운영 `.env` 의 `APNS_*`.
`.p8` 은 채팅에 붙이지 말고 파일로 전달. Team ID 는 나중에 Universal Links(카톡 링크를 앱으로 열기)에도 쓴다.

---

## 1. ⚠️ 심사 리스크 — 먼저 정하고 올려야 한다

**3.1.1 (In-App Purchase).** 앱 안에서 디지털 구독을 외부 결제로 팔면 리젝된다.

**→ 해소됨 (A안 구현 완료).** `utils/purchase.ts` 의 `canPurchaseInApp()` 가 단일 판정이고,
네이티브에서는 구매 표면을 아예 렌더하지 않는다. 적용처 7곳(실측):
`PlanSettings`(3) · `TrialStatusBanner` · `WorkspaceBillingBanner` · `UsageWarningCard` · `LimitReachedDialog`.
현재 플랜·사용량은 그대로 보인다(읽기 전용은 위반이 아니다). **구매를 웹으로 안내하는 문구·링크도
두지 않는다** — 외부 구매 유도로 읽힐 수 있어서다.
Q Bill 고객 청구서 결제(`PublicInvoicePage`)는 대상이 아니다 — 실물 용역 대금이라 3.1.3(e) 범위.

⚠️ **승인 후 다시 열면 안 된다** (Irene 확정 2026-08-24). 재심사·리젝·앱 제거 대상이다.
정상적으로 여는 길은 3.1.3(e) Enterprise Services 예외를 인정받거나 인앱결제를 붙이는 것뿐이다.

△ 남은 회색지대: 플랜 비교표의 **가격은 앱에서도 보인다**(구매 버튼만 숨김). 규정상 대상은
구매 유도 CTA 라 문제없다고 보지만 심사관에 따라 지적받을 수 있다 — 걸리면 가격 열도 숨긴다.

---

## 2. App Privacy 설문 답안 (코드 기준)

App Store Connect 가 묻는 "수집하는 데이터" 항목. **실제 코드에 있는 것만** 적었다.

| 데이터 | 수집 | 용도 | 사용자 식별 연결 | 추적(ATT) |
|---|:---:|---|:---:|:---:|
| 이메일 주소 | ● | 계정·로그인·알림 | 예 | 아니오 |
| 이름 | ● | 계정·표시명 | 예 | 아니오 |
| 전화번호 | ○ 선택 | 연락처(`users.phone`, 비필수) | 예 | 아니오 |
| 사용자 콘텐츠 (문서·메시지·파일·메일) | ● | 앱 기능 제공 | 예 | 아니오 |
| 오디오 (Q Note 녹음) | ● | 회의 기록·요약 | 예 | 아니오 |
| 결제 정보 | ✕ | **직접 저장하지 않음** — Stripe 가 처리, 우리는 참조 ID 만 | – | – |
| 위치(대략적) | ○ (사무실 도착 확인이 든 빌드 24 부터) | GPS 호출은 0건. 접속 IP 를 등록된 사무실 주소와 비교 — 신고 권고·근거는 `ATTENDANCE_ARRIVAL_DESIGN.md` §9.1 | 앱 기능 · 사용자와 연결 | 추적 아님 |
| 광고 식별자 | ✕ | 광고 SDK 없음 | – | – |
| 사용 통계·분석 | ✕ | 외부 분석 도구 미사용(자체 감사 로그만) | – | – |

**Tracking: 아니오.** 다른 회사 앱·사이트에 걸쳐 추적하지 않는다 → ATT 프롬프트 불필요.

### 제3자 처리자 (개인정보처리방침에 명시 필요)
| 대상 | 무엇이 나가나 |
|---|---|
| Stripe | 결제 처리 (카드 정보는 우리 서버를 거치지 않는다) |
| OpenAI (`services/llm.js`) | Cue·요약·임베딩에 쓰이는 텍스트 |
| Deepgram (`q-note`) | Q Note 음성 → 텍스트 변환 |
| Apple APNs / Google FCM | 푸시 알림 전달 |
| Google (선택 연동) | 캘린더·드라이브·Gmail — 사용자가 직접 연결했을 때만 |

---

## 3. 스토어 등록 정보

| 항목 | 값 |
|---|---|
| 번들 ID | `app.planq` (확정) |
| 앱 이름 | PlanQ |
| 부제 (30자) | 요청은 Queue로, 실행은 Cue로 |
| 카테고리 | 비즈니스 (2차: 생산성) |
| 연령 등급 | 4+ (부적절 콘텐츠 없음) |
| 지원 URL | https://planq.kr (문의 폼 존재) |
| 개인정보 처리방침 URL | `https://planq.kr/privacy` **(2026-08-27 실측 확정)** — 실제 렌더 4,812자. `/legal` 은 라우트가 없어 랜딩으로 떨어지므로 쓰면 안 된다. 이용약관은 `https://planq.kr/terms` |
| 저작권 | © 2026 워프로랩 |

### 설명 (ko)
> PlanQ 는 고객 요청이 흩어지지 않게 모으고, 그것이 실제 실행으로 이어지게 돕는 업무 OS 입니다.
> 대화(Q Talk) · 할일(Q Task) · 회의 기록(Q Note) · 자료(Q File) · 청구(Q Bill) 가 하나로 연결됩니다.
> 메일과 채팅에서 할 일이 자동으로 뽑히고, 근무 시간과 업무 시간이 함께 기록되며,
> 계약부터 청구까지 한 흐름으로 이어집니다.

### 설명 (en)
> PlanQ keeps client requests from scattering and turns them into work that actually gets done.
> Chat, tasks, meeting notes, files, and billing live in one connected place.
> Work items are pulled out of mail and chat automatically, work hours and task time are recorded together,
> and everything from contract to invoice flows in one line.

### 키워드 (100자 이내, 쉼표 구분)
`업무관리,협업,고객관리,프로젝트,할일,청구서,회의록,근태,B2B,워크스페이스`

---

## 4. 스크린샷 (필수 규격)

| 기기 | 해상도 | 장수 |
|---|---|---|
| iPhone 6.9" (15 Pro Max 등) | 1320×2868 | 최소 1, 권장 3~5 |
| iPhone 6.5" (11 Pro Max 등) | 1242×2688 | 위 것으로 대체 가능 |
| iPad 13" (선택) | 2064×2752 | 아이패드 지원 표시할 때만 |

찍을 화면 제안: ① 대화+할일 연결 ② 내 업무 주간 ③ Q Note 회의 기록 ④ 청구서 ⑤ 근태.
**실제 데이터가 보이면 안 된다** — 고객사 이름·금액이 스크린샷에 남으면 그대로 공개된다.

---

## 5. 제출 시 체크

- [ ] 수출 규정: `ITSAppUsesNonExemptEncryption` — HTTPS 표준 암호화만 사용 → **면제(false)**
- [x] 심사 계정 제공: `scripts/seed-appstore-demo.js` 로 계정+데이터를 한 번에 만든다 (§5.1)
- [x] 데모 워크스페이스에 샘플 데이터 (빈 화면만 보이면 "기능 확인 불가" 로 리젝된다)
- [ ] 3.1.1 결제 진입 처리 여부 (§1)
- [ ] 푸시 권한 요청 문구가 맥락과 함께 뜨는지 (권한만 먼저 묻는 앱은 지적받는다)
- [ ] `NSMicrophoneUsageDescription` — Q Note 녹음. Info.plist 문구가 "왜" 를 말하는지 확인

### 5.1 데모 워크스페이스 — `scripts/seed-appstore-demo.js`

```bash
node scripts/seed-appstore-demo.js --base=https://planq.kr \
     --email=appreview@planq.kr --password='<정한 값>' \
     --admin-email=<platform_admin 이메일> --admin-password='<...>'
```

전부 **실 HTTP API** 로 만든다(직접 INSERT 안 함 — 라우트의 훅·감사로그·broadcast 를 그대로 태운다).
**멱등** — 다시 돌려도 있는 건 건드리지 않는다. 파일은 SHA-256 dedup 이 받아낸다.

만들어지는 것(dev 실측 2026-08-27): 고객 3 · 프로젝트 2 · 대화 3(메시지 11) ·
업무 8(진행중·대기·완료 섞임) · 일정 4 · 문서 3 · 청구서 2 · 파일 3.
데이터는 **전부 가상**이다(하나커피·미래건설·스튜디오온). 고객 이메일은 `example.com` —
예약 TLD 라 발송 게이트가 skip 해서 실제 초대 메일이 나가지 않는다.

**⚠ `--admin-*` 를 꼭 같이 준다.** 신규 가입은 starter+trialing **14일**이라, 심사가 그 뒤로 밀리면
심사관이 체험 만료 화면을 만난다. 네이티브에서는 3.1.1 때문에 구매 표면이 렌더되지 않으므로(§1)
**막다른 길**이 된다. 이 인자를 주면 `billing_exempt(internal · pro · 무기한)` 을 API 로 건다
(직접 UPDATE 금지 — 라우트가 감사로그 + 플랜 캐시 무효화까지 한다).

**Q Note 는 비어 있다** — 세션은 실제 녹음(`/ws/live`)으로만 생기고, Q Note 는 설계상
본인 외 접근이 막힌 개인 공간이라 대신 채워 넣지 않았다. 심사관에게는 "회의 시작" 빈 상태로 보인다.
Q Mail 도 같다(IMAP 계정 연결이 있어야 채워진다).

## 6. TestFlight (심사 전 내부 배포)

유료 계정이면 바로 된다. **내부 테스터 100명까지는 심사 없이** 초대 즉시 설치.
외부 테스터(최대 10,000명)는 간단한 베타 심사를 거친다.
정식 출시 전에 팀이 실제로 써보는 단계로 쓰면 된다 — App Store 심사와 별개다.

## 7. 1.0.1 반려(2026-10-05) 대응 — 재제출 (2026-11-16 · Fable 판단 B안 «조직 전용 판매», IAP 보류)

반려 2건: ① 2.1(a) iPad 로그인 뒤 빈 화면 → 10-16 고침, TestFlight 빌드 21 ② 3.1.1/3.1.3(c) «기업용 서비스를 개인·소비자에게도 IAP 없이 판매».
②는 앱 화면이 아니라 **판매 대상**(웹 요금제 Starter «1인 프리랜서») 문제였다. B안으로 바꾼 것:

| 무엇 | 어디 |
|---|---|
| 요금제 문구 «1인 프리랜서» → «1인 사업자(프리랜서 사업자)», 요금제 머리에 «사업자·조직 전용, 소비자·가족 요금제 없음» 한 줄 | `landing.json pricingPage.*` · `PricingPage.tsx` |
| 체험 고르기 «혼자 쓰기» → «1인 사업자» | `auth.json trialPlan.*` · `common.json trialSwitch.hint_basic` |
| 워크스페이스 만들기에 **상호(필수)·업종(필수)·사업자등록번호(선택)** + «사업자·조직 업무용» 안내 | `WelcomePage.tsx` · 서버 `services/workspaceCreate.validateWorkspaceInput`(400 `industry_required`·`tax_id_invalid`) · `businesses.industry` 칸 · 코드 목록 `config/industries.{js,ts}` |
| 약관 제1조 «이용자» 정의를 사업자·단체 + 초대된 개인으로 · «사업 목적 전용(소비자·가족 용도 아님)» · 제2조 «사업 정보 정확히» (새 워크스페이스 11-23 · 기존 이용자 12-23 시행 — 제13조 30일 고지) | `legal.json terms.s1·s2` |
| 앱 안 구매 표면 재점검에서 찾은 빈 곳: «시작하기» 체험 고르기의 요금제 이름·가격 · 한도 창 «팀 체험으로 바꾸기» · Q sale «한도 늘리기» · 도움말 «요금» 링크 · 플랜 화면 Enterprise 문의 카드 · 한도 창 설명 8종(«상위 플랜·add-on·결제») → 앱에서 숨김/중립 문구(Fable 1차 FAIL 지적 2건 포함) | `TrialPlanPicker` · `WelcomePage`(trialNotice_native) · `LimitReachedDialog` · `SalePage` · `CueHelpDrawer` · `PlanSettings` · `common.json limit.*.desc_native` |

### Apple 답장 (영문 최종본 — 운영 반영 뒤 붙여 넣는다)

```
Hello App Review team,

Thank you for your review. We have addressed both issues in version 1.0.1 (build 22).

Guideline 2.1(a)
The blank screen after signing in on iPad has been fixed in build 22.

Guidelines 3.1.1 and 3.1.3(c)
PlanQ is a work-management service for businesses and organizations (client chat, tasks, documents, files and invoices for teams). It is not offered to consumers:
- Subscriptions are sold only on our website, per workspace, to businesses and organizations. Our entry plan is for sole-proprietor businesses. We offer no personal, consumer or family plans.
- Creating a workspace requires business information (business name and industry).
- Our Terms of Service (https://planq.kr/terms, Articles 1 and 2) limit use of the service to business purposes and state that it is not offered for personal, household or family use (effective November 23, 2026 for new workspaces).
- Members and clients join a workspace through an invitation from that organization.

The iOS app is a free companion app for these business accounts. It shows no plan prices, no purchase, upgrade or sales-inquiry buttons, and no calls to action to purchase outside the app.

Demo account: the sign-in details are in the App Review Information section.

Thank you.
```

- 3.1.3(f)(무료 단독 앱)은 넣지 않았다 — Apple 이 VoIP·클라우드·메일·호스팅으로 좁게 보는 항목이라 걸면 오히려 반박거리가 된다. 3.1.3(c)(조직에 직접 판매)로 맞춘다.
- B안으로도 반려되면 IAP(C안) 여부는 Irene 결정.

### 제출 빌드 = 22 (2026-11-16)
빌드 21 은 공유 확장 전 코드(34582d8). 공유 확장(d1c6b0ec)이 들어간 Codemagic iOS #23 → TestFlight 빌드 22 로 바꿔 제출한다. 답장 문구도 build 22 로 고쳤다(위).

## 8. 1.0.1 ASO(검색 최적화) — 메타데이터·스크린샷·맞춤 제품 페이지 (2026-11-16 · Irene 확인 전 안)

검토 화면(문구 표·스크린샷·CPP 안 한 곳): 상황판 질문의 링크. 스크린샷 파일 `store-assets/appstore-1.0.1/{iphone-6.9,ipad-13}/ko-0N-*.png`
(iPhone 1320×2868 · iPad 2064×2752 · 각 6장 · 개발서버 «PlanQ 데모» 워크스페이스(ws 19618, 운영 appreview 와 같은 시드 `scripts/seed-appstore-demo.js`) 실화면).

| 칸 | ko | en |
|---|---|---|
| 이름 | PlanQ 플랜큐 - 업무관리·협업 (그대로) | (그대로) |
| 부제 (30) | 고객관리·프로젝트관리·청구서 한곳에 | Clients, Projects & Invoices |
| 키워드 (100) | CRM,견적서,인보이스,거래처,외주관리,에이전시,전자서명,계약서,회의록,녹음요약,일정관리,캘린더,할일,칸반,채팅,메신저,근태,파일공유,그룹웨어,워크스페이스,업무보고 (91자) | crm,quote,estimate,contract,e-signature,meeting notes,transcription,todo,kanban,calendar,team chat (98자) |
| 프로모션 텍스트 (170) | 고객 채팅부터 프로젝트·업무관리, 견적서·청구서, 회의록 요약까지. 흩어진 업무를 PlanQ 한곳에서 정리하세요. | From client chat to projects, tasks, quotes, invoices and meeting summaries. Keep your team's work in one place. |

- 초안에서 뺀 말: «1인사업자» — 3.1.1 재반려 방지(«개인» 판매로 읽힐 여지). 이름·부제와 겹치는 «업무관리·협업·고객관리·프로젝트관리·청구서» 는 키워드에서 뺐다(Apple 은 세 칸을 합쳐 색인).
- 금지어(가격·요금제·구독·웹에서 결제·개인·프리랜서) 0건 — 메타데이터·설명·CPP 문구 기계 검사. 스크린샷은 눈으로(청구서 화면의 «결제 완료/결제 추적» 은 고객 용역 대금 상태 표시라 둠 · 아이패드 청구서는 «카드 결제 링크» 칸 위에서 자름).

### 8.1 제출 기록 (2026-11-17 12시 · Irene)
- 1.0.1 = 빌드 22(e610a59 — 공유 확장 d1c6b0ec 포함) · 상태 «심사 대기 중». Apple 답장(빌드 22 판) 회신.
- 한국어 + 영어 4개 현지화(미국·영국·호주·캐나다) 모두 §8 문구로 바꿈(옛 영어 문구는 옛 버전이었음).
- ★ iPhone 필수 칸은 «Dynamic Island 지원 iPhone (중형)» = **1206×2622** — 1320×2868(6.9″)은 그 칸에서 거부됐다. 다음엔 1206×2622 로 만든다. iPad 13″ 2064×2752 는 그대로 통과. 옛 스크린샷은 삭제(자산 보관함엔 남음).
- 비워 둔 것(다음 ASO 때): 헤더·검색 결과(새 선택 자산)·iPhone Duo.
- 앱 규정 준수 «중국 본토 보안 평가·AIGC 신고» 정보 누락 — 기존 앱 기한 2027-01-31.
- 공개 조회(itunes lookup, kr) 11-17: 공개 버전 1.0(10-01) 그대로 — 심사 중이므로 정상.

### 8.2 맞춤 제품 페이지(CPP) 만들기 — 1.0.1 심사 통과 뒤
1. App Store Connect › PlanQ › 맞춤 제품 페이지 › «+» → 이름 «견적·청구»(A).
2. 스크린샷: 확인 페이지 CPP A 순서(3→6→1→2→4→5)로 iPhone 1206×2622 · iPad 13″.
3. 프로모션 텍스트 = CPP A 문구 · 키워드 연결 = A 키워드(견적서,인보이스,계약서,전자서명,거래처) → 심사에 제출.
4. 같은 방법으로 B «팀 업무관리»(2→4→5→1→6→3) · C «고객 채팅»(1→5→6→2→3→4).

## 9. 1.0.1 재반려(2026-11-18 «previously identified issues») 대응 — 앱 = 로그인 전용 (2026-11-29 · Fable 판정 가 · [Opus] 구현)

### 왜 또 반려됐나 (Fable 판정, 가능성 순)
1. **앱 안에서 누구나 가입 → 워크스페이스 만들기 → «무료 체험으로 만들기»** — 유료 구독 깔때기가 앱 안에 있었다(«혼자 시작» 고르기 포함). 답신 «조직에만 판매» 와 화면이 어긋났다.
2. **1인 요금제를 우리 스스로 인정** — 3.1.3(c) 는 «consumer, single user, family 판매는 IAP». 11-17 답신의 «entry plan is for sole-proprietor businesses» 가 (c) 주장을 닫았다. → 이번 답신은 근거를 **3.1.3(f)(무료 단독 companion 앱)** 로 바꾸고, (c) 인용을 정정한다.
3. 남은 구독 표면 — 체험 띠·플랜 배지·«구독 플랜» 메뉴/화면·결제 이력·도움말 «체험 고르기/요금» 글·Q helper 의 가격 답.

### 앱에서 바꾼 것 (전부 웹 쪽 — 앱은 planq.kr 를 그대로 불러오므로 **운영 배포 = 빌드 22 에 반영**, 새 바이너리 불필요)
| 무엇 | 앱에서 | 파일 |
|---|---|---|
| 공개 가입 | «회원가입» 링크 대신 «PlanQ 계정이 있는 조직 구성원용 앱입니다» · /register → /login(초대 링크 가입만 유지) · «홈으로» 링크 없음 | `Login/LoginPage` · `Register/RegisterPage` |
| 워크스페이스 만들기·체험 | «시작하기» 만들기 카드 → «참여 중인 워크스페이스가 없습니다. 조직의 초대를 받으면 여기에 나타납니다.» · 전환기 «새 워크스페이스 만들기» 없음(받은 초대·참여 코드는 그대로) | `Welcome/WelcomePage` · `Layout/WorkspaceSwitcher` |
| 체험·결제 띠 | 체험 N일·마감·미결제·유예·무료 전환 띠 없음 — 잠긴 워크스페이스만 중립 문구 | `Common/TrialStatusBanner` · `Layout/WorkspaceBillingBanner` |
| 플랜 표면 | 대시보드 플랜 배지 · «구독 플랜» 메뉴 · /business/settings/plan(직접 주소 → 첫 설정 탭) · 사용량 카드·한도 창의 «사용량 자세히» 링크 없음 · 한도 창 제목/설명의 «플랜·구독» 문구 중립화 | `Layout/UserChip` · `config/navMenus` · `Settings/WorkspaceSettingsPage` · `Common/UsageWarningCard` · `Common/LimitReachedDialog` · `common.json limit.*_native` |
| 도움말 | 랜딩 GNB·푸터(요금제·가입) 대신 «← 뒤로» 줄 · 요금·체험·구독 글은 목록·검색·상세·관련 글·«이 화면에서» 에서 뺌(?app=1, dev 실측 97 → 81) | `Layout/NativeWikiBar` · `services/wiki.ts` · 서버 `services/wikiAppFilter.js` · `routes/wiki.js` |
| Q helper·Cue | 앱에서 물으면 요금표·체험·추가 구매 블록 없이, 요금 질문엔 «앱에서는 요금·결제 안내를 하지 않아요. 워크스페이스 관리자에게 문의해 주세요.» · 위키 근거도 같은 거르기 · 손님 답 저장 칸 분리 | `hooks/useCueChat` · `services/cuePrompts.appSafePrompt` · `routes/cue.js` · `services/wikiSearch.retrieveForAnswer` |

- 그대로 둔 것: 약관(/terms — 법적 문서, 유료 등급 이름 있음 · 구매 링크 없음) · Q Bill 고객 청구(3.1.3(e)) · «확인 필요» 의 구독 항목(B안 때 금액·링크 지움, 개수만) · 종(알림) 목록의 옛 결제·체험 알림(데모 계정엔 없음 — 걸리면 다음에) · 구글·애플 로그인으로 새 주소가 들어오면 계정만 생기고 워크스페이스 없음(아무것도 못 함).
- ⚠️ **승인 뒤 되돌리지 않는다** — 숨긴 것을 다시 켜면 2.3.1(숨은 기능) 위험. 판정 술어는 `utils/purchase.canPurchaseInApp`(+ 서버 `?app=1`·`body.app`) 한 벌.
- 실측(dev, 아이폰 앱 흉내 393×852): 가입 링크 0 · /register → /login · 초대 가입 /register?redirect=/invite/… 열림 · /welcome 체험·결제 문구 0 · 플랜 화면/메뉴 0 · 도움말 «체험 고르기» 404(웹 200) · Q helper 앱 답에 가격 0(웹 대조군은 가격 답) · 웹 대조군 그대로(가입 링크·체험 만들기·플랜 화면 있음) · 앱 로그인 카나리 8/8 · build EXIT 0.

### 제출 순서 (Irene — 운영 배포 뒤)
1. 운영 배포에 이 변경이 들어갔는지 확인(planq.kr 앱에서 로그인 화면에 «회원가입» 이 없으면 반영됨).
2. App Store Connect › PlanQ › 1.0.1 › 해결 센터(App Review) 에 아래 답신 회신 → 빌드 22 그대로 «심사에 다시 제출».
3. 앱 설명·스크린샷은 §8 문구 그대로(가격·요금제·구독·프리랜서·개인 금지어 0건 — 11-16 기계 검사).

### Apple 답신 초안 (영문 — Irene 확인 전)
```
Hello App Review team,

Thank you for your feedback. We have reviewed the remaining issue under Guidelines 3.1.1 and 3.1.3 and made further changes to the app. All of the changes are server-side and are already live in build 22 (the app loads its interface from our server), so we are resubmitting the same build.

Correction to our previous reply: we cited Guideline 3.1.3(c). The more accurate basis is Guideline 3.1.3(f). PlanQ for iOS is a free, stand-alone companion app to our paid web-based work-management tool. PlanQ has a free tier and paid tiers on the web; paid subscriptions are purchased only by a workspace owner on our website, never in the app.

With this update, the iOS app contains:
- No public sign-up. The app is for signing in to existing PlanQ accounts; people join a workspace only through an invitation from their organization.
- No workspace creation and no way to start a trial.
- No prices, no plan or billing screens, no payment history, and no trial, upgrade or payment banners.
- No purchase, upgrade or sales-inquiry buttons, and no calls to action or links to purchase outside the app. This also applies to the in-app help articles and to the in-app help assistant, which does not answer pricing questions in the app.

Our Terms of Service remain viewable as a legal document; they contain no purchase links. Invoices that our business users send to their own clients for real-world services remain, as they fall under Guideline 3.1.3(e).

The demo account sign-in details are in the App Review Information section. If any screen still looks like a purchase path to you, please tell us which one and we will fix it right away.

Thank you.
```
- 말하지 않는 것(Fable): «조직에만 판매» · «개인/1인 플랜 없음» · «sole-proprietor entry plan» · 무료 등급을 감추는 말 · «나중에 다시 켤 수 있다» 는 뉘앙스.
- 이번에도 반려되면: 다) 웹 유료 플랜을 조직 판매로 강화(결제 때 사업자등록번호 필수 또는 Starter 2석 이상) 또는 IAP — Irene 결정.

### 9.1 제출 기록 (2026-11-30 22:54 KST · Irene)
- 2026-11-30 22:54 KST — 운영 배포 bfa8457e5(앱 로그인 전용 a589a1344 포함)를 폰 앱에서 확인(로그인 화면 «회원가입» 없음) · 위 §9 영문 답신을 App Review 메시지에 회신 · 심사 메모에 업데이트 한 줄 추가 · **빌드 22 그대로** «앱 심사에 다시 제출» → 상태 «심사 대기 중».
- 결과가 오면: 통과 → §8.2 맞춤 제품 페이지(CPP) 진행 / 반려 → 사유를 받아 위 «다) 웹 유료 플랜 조직 판매 강화» 를 Fable 설계부터.
