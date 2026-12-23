# AI 가 멈출 때 — 우리 문제는 관리자에게 긴급, 고객 한도는 안내·승인 (2026-12-23 · 방 93718b1a)

> Irene 2026-12-23: *"api 토큰 다써서 안되는게 우리 문제면 관리자에게 빨리 알려야지. 긴급으로, 그리고 고객이 문제면 그냥 작동이 꺼지면 안되고
> 이제 ai 사용이 멈춘다 승인하라고 알려야지. 사용은 가능하다고. 제대로 좀 해줘."*

## 0. 사실 (2026-12-23 운영·코드로 확인)

### 우리 쪽 — OpenAI 선불 잔액 소진
- 운영 q-note 는 09:44:22~10:25:28 UTC 모든 OpenAI 호출이 `429 insufficient_quota / credit_balance_exhausted`. 41분 동안 관리자 알림 0건. Irene 이 녹음 중 직접 발견.
- 경보는 하루 1회 cron 의 **추정** 뿐: `dev-backend/services/providerCredit.js` `runCreditAlerts` — 관리자가 넣은 잔액(09-14 $14.71) − `cue_usage` 합계.
  Q note 사용분(`ai_usage_daily`)과 같은 키를 쓰는 개발서버·다른 솔루션 몫은 모른다. `last_alert_at` = NULL(한 번도 안 울림).
- 실제 거절을 받는 곳: 백엔드 `services/llm.js` `callLLM` 실패 지점(429 는 재시도 뒤 fallback) + embedding · q-note `services/ai_usage.py wrap_client`(모든 호출이 지난다, 60초마다 `/api/internal/ai-usage` 로 보고).
- 옆 방(feec4edf)이 끝낸 것: q-note `is_ai_unavailable` 판정 · 녹음 화면 «AI 를 잠시 쓸 수 없어 번역이 안 나와요. 녹음은 계속» · 돌아오면 빠진 문장 자동 채움.
- 알림 길: `platformNotify.notifyPlatformAdmins({eventKind, emailOnly})` = 플랫폼 관리자 전원 메일 + 종 + 푸시(사람별 알림 설정·근무시간 게이트를 탄다).
- 비슷한 선례: `services/aiBudget.js maybeAlert`(하루 단계별 1회, `ai_budget_alerts` INSERT IGNORE) · `services/pushHealth`(전체 장애일 때만 메일 — «관리자가 할 일이 없는 알림» 은 지웠다).
- 개발·운영이 같은 OpenAI 키라는 기록(12-05). Deepgram(받아쓰기)도 선불이라 같은 일이 날 수 있다.
- 일일 지출 브레이크 2차(`LLM_DAILY_HARD_USD`)도 전부 멈추지만 알림이 있다.

### 고객 쪽 — 월 한도
- 녹음 시간(`qnote_minutes_monthly`): 시작할 때 초과면 WS 4030, **녹음 도중 초과면 5분마다의 재검사에서 녹음이 그 자리에서 끊긴다**(`live.py` `should_stop`). 미리 알림 없음.
- Cue(`cue_actions_monthly`): 라우트가 422 `cue_quota_exceeded` → 전역 창 `LimitReachedDialog`(AI 없이 쓰는 법 · 다시 채워지는 날 · 추가 묶음 가격 · [플랜·Add-on 보기]).
  사람이 누르지 않은 뒷일·백그라운드 AI 는 조용히 안 된다.
- 대시보드 노란 카드(80%+)뿐 — 종·푸시·메일 없음. 대시보드를 안 보면 모른다.
- 추가 구매 `addonBilling.requestAddon`(대표만): 신청 즉시 한도가 늘고, 남은 기간 일할 결제 또는 다음 청구에 포함. 미리보기 금액 `quoteAddon`.
  Q note 10시간 ₩9,900/월 · Cue 200회 ₩5,000/월 — **매달 결제, 해지 전까지**. starter/basic/pro 만. 무료 플랜은 추가 구매가 없고 플랜을 올려야 한다. 결제 면제 워크스페이스는 신청 400.
- 초과분을 자동으로 청구하는 길은 없다. App Store 앱 안에서는 가격·구매 유도 문구 금지(`canPurchaseInApp`).
- 녹음은 소리를 저장하지 않는다(실시간 받아쓰기만). 받아쓰기가 멈추면 남는 것은 메모·직접 입력뿐.

## 1. 초안 (Opus)

### 1-1 우리 문제 → 관리자 긴급
1. 새 서비스 하나 `services/aiOutage.js` — `reportExhausted(provider, source)` / `reportOk(provider)`. 판정은 `credit_balance_exhausted`·`insufficient_quota` 와 401(키 오류)만. 일시 429 는 아님.
2. 백엔드 `callLLM`·embedding, q-note 는 감지 즉시(60초 안 기다리고) `/api/internal/ai-usage` 에 `outage` 칸을 실어 한 번.
3. 첫 감지 즉시 플랫폼 관리자 전원 메일+종+푸시, 근무시간 게이트 무시. 제목 «[긴급] AI 가 멈췄습니다 — OpenAI 잔액 0» · 충전 링크. 안 풀리면 30분마다 다시(최대 몇 번?). 성공 호출이 나오면 «다시 됩니다» 1건 + 상태 해제.
4. 상태는 DB(재시작에 다시 울리지 않게).
5. 바닥나기 **전에**: 추정 계산을 `ai_usage_daily` 까지 포함하게 고칠지.
6. 이용자 화면: 우리 문제일 때는 «PlanQ 쪽 문제로 AI 를 잠시 못 씁니다. 나머지는 그대로» — 결제·승인을 요구하지 않는다.

### 1-2 고객 한도 → 멈추기 전 안내 + 승인
1. 80%·100% 도달 순간 대표·관리자에게 종+푸시(월·종류·단계당 1번).
2. 녹음 중: 남은 시간 10분부터 화면에 «N분 뒤 AI 받아쓰기가 멈춰요» + 대표면 [추가 승인], 멤버면 [대표에게 승인 요청].
3. 한도에 닿으면 녹음을 바로 끊지 않고 «이제 AI 사용이 멈춥니다. 승인하면 이어서 쓸 수 있어요. 메모·지금까지의 기록은 그대로 쓸 수 있어요» — 승인하면 같은 노트에서 이어 녹음.
4. 승인 = 기존 `requestAddon`(미리보기 금액 표시 후). 새 결제 길을 만들지 않는다.
5. Cue 도 같은 창·같은 버튼. 멤버의 [승인 요청] = 대표에게 알림 1건.

## 2. Fable 에게 묻는 것
1. 1-1 판정·횟수·채널·개발/운영 중복·Deepgram 포함 여부. 상태를 둘 곳(새 표 / `provider_credits` 칸).
2. 1-2 에서 «사용은 가능하다고» 를 어떻게 읽을지 — (가) AI 만 멈추고 나머지 기능은 된다 (나) 승인하면 계속 쓸 수 있다 (다) 한도를 넘겨도 회의가 끝날 때까지는 계속. (다)는 원가·정책 — 유예를 준다면 얼마.
3. 무료 플랜·면제·앱(구매 금지)·체험 중에는 «승인» 이 무엇이어야 하나.
4. 이번에 구현할 최소 범위와 단계 나눔. Irene 이 직접 정해야 하는 것이 있으면 그것만 따로(권고 포함).
5. 완료 검증에서 무엇을 증명해야 하나.

---

## 3. Fable 설계 판정 (2026-12-23 · 초안보다 이것이 정본)

VERDICT: DESIGN-FIX — 초안의 방향은 맞고, 아래 번호대로 고치면 구현 가능. Irene 결정 3건은 기본값을 정해 두었으므로 구현을 막지 않는다. (읽기만 함 · 파일 수정 없음)

### 0. 초안·사실에서 고칠 것 (코드로 확인)
- **녹음 중 오안내 버그(지금도 있음)**: `live.py` `_do_flush` 는 `/qnote/can` 이 `ok:false` 면 사유를 안 보고 `should_stop` → `qnote_quota_exceeded` 를 보낸다. `/qnote/can` 은 Deepgram **추정** 잔액 0(`providerCredit.allow`)에도 `ok:false reason:platform_credit_exhausted` 를 준다 → 우리 추정이 0 이 되면 고객 녹음이 끊기고 «한도 초과(추가 구매)» 로 안내된다.
- **체험 중 추가 구매는 지금 무료로 한도가 늘어난다**: `decideAddonCharge` 가 체험이면 `next_bill`·청구 0, `requestAddon` 은 한도 즉시 +600분/+200회(체험 캡 위에 더해짐, 수량 100까지). «승인» 버튼을 한도 화면에 그대로 달면 결제 없이 원가가 나가는 길이 된다.
- 추가 구매 신청 권한은 «대표만» 이 아니라 **대표·관리자**(`routes/plan.js` `isWorkspaceAdminReq`).
- `callLLM` 은 429 를 사유 구분 없이 3번 재시도한다(잔액 0 에도 최대 8초씩 대기).
- 개발서버 `dev-backend/.env` 와 `q-note/.env` 의 OpenAI 키는 같다(해시 비교). 운영은 확인 못 함 → 설계는 키가 달라도 안전하게(1-3).
- `payment` 종류 알림은 이미 근무시간 게이트를 통과한다(`notifyWorkHours` ALWAYS_KINDS). 개인 알림 끄기(`isAllowed`)는 그대로 걸린다.

### 1. 우리 문제 → 관리자 긴급 (질문 1)
1. **판정 한 곳** `dev-backend/services/aiOutage.js` `classify(provider, status, code, type)`:
   - `credit`: OpenAI code/type ∈ {`insufficient_quota`,`credit_balance_exhausted`,`billing_hard_limit_reached`,`billing_not_active`} · Deepgram 연결 402.
   - `auth`: 401. 같은 키에서 **성공 없이 2번 연속**일 때만(키 교체 순간 오탐 방지). credit 은 1번으로 확정.
   - 그 밖(일시 429 `rate_limit_exceeded`·5xx·타임아웃·404)은 사건 아님.
   - q-note `is_ai_unavailable` 과 같은 코드 집합(파이썬에 같은 목록 + 주석 상호 참조).
2. **감지 지점**
   - `llm.js` `callLLM`·`embed` 의 `!r.ok`: 본문 JSON `error.code/type` 을 읽어 credit/auth 면 **재시도 없이 break** + `aiOutage.reportFail(...)`. 성공 지점에서 `aiOutage.reportOk('openai', fp)`(열린 사건이 없으면 메모리 플래그만 보고 즉시 반환, DB 안 감).
   - q-note `ai_usage.py` `wrap_client` 예외 지점: 판정되면 60초 주기를 기다리지 않고 `/api/internal/ai-usage` 에 `outage:{provider,kind,code,key_fp}` 즉시 1회. **실패 중 최대 60초에 1번**(회의 하루 800~1,350 호출). 실패 보고 뒤 첫 성공 때 `ok:{provider,key_fp}` 1회.
   - Deepgram: `deepgram_service.connect` 실패가 402/401 이면 같은 길로 `provider:'deepgram'`. 화면에는 날 것의 `STT connection failed: …` 대신 `platform_credit_exhausted`. **확인 못 함: Deepgram 잔액 소진 응답이 402 인지 — 구현 전 공식 문서로 확인, 시험은 가짜 예외로.**
   - `/qnote/can` 이 추정 잔액으로 `platform_credit_exhausted` 를 줄 때도 `reportFail('deepgram','estimate_block')` — 고객이 지금 막히는 순간이라 하루 1회 cron 을 기다리지 않는다.
3. **상태 = 새 표 `ai_outage_incidents`** (`provider_credits` 칸 아님 — 그 표는 기준선 미입력이면 행이 없고, 사건 이력이 안 남는다):
   `id, provider(24), kind(credit|auth|estimate_block), key_fp(12), env, opened_at, last_fail_at, fail_count, sources(60), last_error(300), notify_count, last_notified_at, resolved_at, resolved_by(ok_call|probe|admin), open_key(60) NULL UNIQUE`.
   - `open_key = provider:kind:key_fp`(열린 동안), 해제 때 NULL. 열기 = `INSERT IGNORE`, **affectedRows=1 인 프로세스만** 첫 알림(`ai_budget_alerts` 와 같은 방식 → 재시작·동시 감지 중복 0).
   - `key_fp` = 키 sha256 앞 8자(키 원문·뒷자리 저장·로그 금지). **성공 신호는 같은 key_fp 사건만 닫는다** — 키가 다르면 백엔드 성공이 q-note 사건을 닫고 다시 여는 진동 → 메일 폭주.
   - 해제 뒤 **10분 안 재발은 새 사건이 아니라 직전 사건을 다시 연다**(notify_count 이어 셈).
   - 실패 갱신(`last_fail_at`,`fail_count`)은 메모리 스로틀로 키당 60초 1회.
4. **알림 횟수·채널**
   - `platformNotify.notifyPlatformAdmins` 에 `critical:true` 추가: 메일은 개인 끄기 무시, 종·푸시는 `notify({urgent:true})` 전달. `eventKind:'payment'` 유지.
   - 일정: **즉시 → +30분 → +2시간 → 이후 24시간마다 3번 = 최대 6통**, 그 뒤 침묵(관리자 화면에 열린 사건 표시는 유지). 복구 통지 1통.
   - 제목 «[긴급] AI 가 멈췄습니다 — OpenAI 잔액 0»(auth: «… OpenAI 키 오류» · deepgram: «[긴급] 녹음 받아쓰기가 멈췄습니다 — Deepgram 잔액 0»). 본문: 처음 실패 시각·실패 횟수·감지한 곳(백엔드/Q note)·멈춘 기능·충전 링크(`PROVIDER_META.defaultTopup`)·«충전 후 관리자 화면에 새 잔액 입력». 복구: «[복구] AI 가 다시 됩니다 — 멈춘 시간 N분».
   - 재알림·복구 탐침: 백엔드 5분 주기 한 곳(`aiOutage.tick`, 기존 cron 등록 규칙·`cronalive-exempt`). 열린 사건이 있을 때만 `embed('ping')` 1회(백엔드 키와 fp 가 같은 사건만), 성공하면 해제. **재알림 직전에 반드시 탐침** — 충전했는데 아무도 AI 를 안 써서 계속 울리는 것을 막는다. q-note 전용 키 사건은 q-note flush 루프가 5분마다 1토큰 임베딩으로 탐침.
5. **개발/운영 중복**: `NODE_ENV!=='production'` 이면 사건은 기록하되 알림은 **첫 1통만**, 제목 «[개발서버 감지] …», 재알림·복구 통지 없음. 운영이 정본(6통+복구).
6. **이용자 화면**: 우리 문제일 때 결제·승인 UI 0. `aiOutage.isOpen(provider)`(메모리 캐시) 또는 일일 2차 브레이크면 이번 단계는 Cue 응답·Q note 에 `reason:'platform'` → 공통 키 `common:ai.platformDown` «PlanQ 쪽 문제로 AI 를 잠시 쓸 수 없어요. 복구 중이며 나머지 기능은 그대로 쓸 수 있어요.» / "AI is temporarily unavailable due to an issue on PlanQ's side. We're fixing it — everything else works as usual." 나머지 화면의 기존 «AI 를 잠시 쓸 수 없어요» 는 결제를 요구하지 않으므로 그대로.
7. **녹음 끊김 수정**: `_do_flush` 는 `reason=='qnote_quota_exceeded'` 일 때만 `should_stop`. `platform_credit_exhausted`(추정)는 진행 중 녹음을 끊지 않는다 — 진짜 소진은 Deepgram 이 직접 거절하고 2번 길로 잡힌다.
8. **잔액 추정 개선(초안 1-1-5)은 다음 단계**: `ai_usage_daily` 로 바꾸면 `baseline_spent_usd` 단위가 달라져 기준선 재입력과 묶어야 하고, 같은 키를 쓰는 다른 서버 몫은 그래도 모른다. 실패 감지가 먼저다.

### 2. 고객 한도 → 멈추기 전 안내 + 승인 (질문 2·3)
9. **«사용은 가능하다고» = (가)+(나)를 둘 다 말한다** — «AI 만 멈추고 나머지는 그대로 쓸 수 있다» + «승인하면 AI 도 이어 쓸 수 있다». (다) 유예는 원문에 없고 원가 정책이라 Irene 결정 A. 기본값 0.
10. **단계 알림** — 새 표 `usage_limit_notices(business_id, year_month, kind(qnote|cue), stage(80|100|request), limit_value, day_key NULL, created_at, UNIQUE(business_id,year_month,kind,stage,limit_value,day_key))`. `INSERT IGNORE` 성공 때만 발송. `limit_value` 를 키에 넣어 추가 구매로 한도가 바뀌면 새 한도에서 다시 알린다.
    - 트리거: 사용량이 오르는 두 곳 — `routes/internal.js` `_attemptRecordUsage` 커밋 뒤, `cue_orchestrator` 사용량 기록 뒤 — 가 `services/usageLimitNotice.check(businessId, kind)` 호출(기다리지 않음, 실패해도 본 흐름 무관). 새 cron 없음.
    - 받는 사람: 대표·관리자. `eventKind:'system'`. 80% = 종+푸시. 100% = 종+푸시+메일(월·종류·한도당 1통).
    - 100% 문구: «이번 달 Q note 녹음 시간을 다 썼어요. AI 받아쓰기가 멈춥니다. 메모·기록 등 나머지는 그대로 쓸 수 있고, 추가를 승인하면 바로 이어서 쓸 수 있어요.» Cue: «… Cue 를 다 썼어요. Cue 답변과 자동 처리(요약·추출 등)가 멈춥니다. …». 네이티브 앱 변형은 승인·가격 문장 없이 «다시 채워지는 날 M월 D일».
11. **녹음 중 미리 알림**: `/qnote/can` 응답에 `remaining_seconds` 추가. `live.py` 는 flush 뒤 남은 시간 ≤ 900초면 `{'type':'quota_warning','remaining_seconds':N}` 을 보내고 **그 스트림의 flush 간격을 300→60초로**(같은 워크스페이스 동시 녹음도 정확). 화면 띠: «약 N분 뒤 AI 받아쓰기가 멈춰요» + 12번 버튼.
12. **한도 도달**: 서버는 지금처럼 STT 를 멈추되(원가 정지) 메시지에 `limit,current` 를 싣는다(옛 화면 호환 위해 `error/qnote_quota_exceeded` 유지). 화면은 오류 문구 대신 기존 `paused` + 한도 띠: «이번 달 녹음 시간을 다 써서 AI 받아쓰기가 멈췄어요. 지금까지의 기록과 메모는 그대로예요. 승인하면 이 노트에서 바로 이어서 녹음해요.» 승인 성공 → 기존 [녹음 이어하기] 길 자동 실행.
13. **승인 = 기존 `requestAddon` 만**(새 결제 길 없음). 보일지 말지는 서버 한 함수 — `GET /addons/quote` 응답에 `approvable`,`blocked_reason` 추가, 화면은 이것만 본다:
    - 승인 가능: 대표·관리자 ∧ 웹(`canPurchaseInApp`) ∧ 면제 아님 ∧ 플랜이 `available_in` ∧ `mode ∈ prorated|folded|separate` ∧ 그 AI 제공사 사건이 안 열림.
    - **확인창 필수**(`ConfirmDialog`, 한 번 누름 승인 금지): «Q note 10시간 추가 — 지금 ₩X(남은 N일분) 결제, 다음 청구부터 매달 ₩9,900 이 더해지고 해지할 때까지 계속됩니다. 해지: 설정 > 플랜.» 금액은 quote 값 그대로(화면 계산 금지). 버튼 [승인하고 이어서 쓰기]/[취소].
    - **이중 신청 방지**: 버튼 진행 중 비활성 + 서버가 같은 워크스페이스·같은 묶음 신청을 10초 안에 또 받으면 409 `addon_request_in_progress`.
    - **우리 장애 중에는 승인 불가**(`blocked_reason:'platform_ai_down'` → «지금은 PlanQ 쪽 문제로 AI 가 멈춰 있어요. 복구된 뒤 승인해 주세요.») — 결제해도 안 되는 것을 팔지 않는다.
    - 푸시·메일 링크는 확인창 화면으로만 간다(링크 한 번으로 승인 금지).
14. **멤버 [대표에게 승인 요청]**: 새 라우트 `POST /api/plan/:businessId/limit-approval-request {kind}` — `authenticateToken + checkBusinessAccess`, 멤버만(고객 불가), **실제로 한도 도달·임박(can() 실패 또는 남은 15분 이하)일 때만**, 사용자별 rate-limit, 10번 표 `stage='request'`·`day_key=오늘` 로 워크스페이스·종류당 하루 1통. 대표·관리자에게 종+푸시(메일 없음): «○○ 님이 Q note 녹음 시간 추가 승인을 요청했어요». 요청은 한도를 바꾸지 않는다.
15. **승인이 안 되는 경우의 «승인»**
    | 경우 | 대신 보이는 것 |
    |---|---|
    | 무료 플랜 | 승인 버튼 없음. 기존 `freeCueUpgrade/freeQnoteUpgrade` + 팀 체험 전환(있으면) + [플랜 보기]. 멤버 요청 가능 |
    | 체험 중(`next_bill`) | 승인 버튼 없음(기본값). «체험 중 한도예요. 플랜을 결제하면 정식 한도가 열려요» + [플랜 보기] — Irene 결정 B |
    | 결제 면제 | 구매·요청 버튼 없음. «다시 채워지는 날» + AI 없이 쓰는 법 |
    | 네이티브 앱 | 가격·승인·구매 유도 없음(`purchaseCopyKeys` _native). 한도 도달 사실·다시 채워지는 날·AI 없이 쓰는 법. 멤버 [대표에게 알리기]는 가능하되 문구에 구매 단어 없음. **알림 링크가 앱에서 플랜 화면을 열 때 구매 문구가 안 나오는지 확인 필요(확인 못 함)** |
16. **Cue**: `LimitReachedDialog` 의 `cue_quota_exceeded`·`qnote_quota_exceeded` 에 13·14 버튼을 같은 판정으로(무료 길 카드 먼저·결제 맨 아래 순서 유지 — LIMIT_HELP_DESIGN §5).

### 3. 단계 나눔 (질문 4)
- **[단계 1/3] 지금 — 우리 문제**: 1~7. DB 표 1개. 외부 발송·DB 구조라 «바로 검증» 대상 → 완료 검증 Fable 1회.
- **[단계 2/3] 지금(이어서) — 고객 한도**: 9~16(유예 0 · 체험 승인 없음 기본값). DB 표 1개·새 인증 라우트 1개·결제 흐름 진입점 → 완료 검증 Fable 1회(1단계와 묶어 한 번이면 더 좋다).
- **[단계 3/3] 다음**: 잔액 추정에 `ai_usage_daily` 반영 + 기준선 재입력(8) · 관리자 화면 «열린 AI 사건» 카드 · 나머지 화면의 `reason:'platform'` 문구 통일 · Irene 결정 A·B 반영.

### 4. Irene 결정 필요 (돈 정책만)
- **A. 진행 중 녹음 유예** — 한도를 넘어도 «지금 녹음 중인 회의» 는 얼마나 더 받아 줄지. **권고: 30분까지 이어 주고 새 녹음 시작은 막는다.** 근거: 소리를 저장하지 않아 끊긴 구간은 복구 불가, 멤버가 녹음 중이면 대표 승인을 기다리는 동안 다 잃는다. 원가는 워크스페이스·월 최악 약 $0.3~1(Deepgram 분당 $0.0077×30분, 2채널·2언어면 2~4배 + 번역). 넘은 분은 사용량에 그대로 쌓여 추가 구매 시 먼저 차감된다. 답 전 기본값 0분(지금과 같되 미리 알림·이어하기는 생김).
- **B. 체험 중 «승인»** — **권고: 체험 중에는 추가 구매 신청 자체를 막고 «플랜 결제» 로만 안내.** 지금은 체험 중 신청이 0원으로 한도를 올린다(11-15 설계 «체험 중에는 무료» — 이 권고는 그 결정을 바꾸는 것이므로 Irene 확인 필요). 답 전 기본값: 한도 화면에 승인 버튼을 안 다는 것까지만, 기존 플랜 화면의 신청 동작은 건드리지 않는다.
- **C. OpenAI 콘솔 설정(외부 화면 — «직접 할 일» 카드감)** — **권고: 자동 충전 켜기 + 월 사용 한도 설정, 개발·운영 키 분리.** 추정 잔액은 같은 키를 쓰는 다른 서버 몫을 구조적으로 모른다. 1단계는 «멈춘 뒤 1분 안에 알림» 이고 «멈추지 않게» 는 이 설정뿐.
- (Fable 이 정함, Irene 결정 아님) 긴급 메일은 관리자 개인 알림 끄기를 무시 · 100% 도달 메일 월 1통 · 재알림 최대 6통.

### 5. 완료 검증에서 증명할 것 (질문 5)
**우리 문제**
1. 가짜 OpenAI 응답(429+`insufficient_quota`) 주입 → 60초 안에 사건 1행 + 관리자 메일·종·푸시 각 1(EmailLog·알림 행으로 셈). 일시 429(`rate_limit_exceeded`)·500·타임아웃은 사건 0 **(양성·음성 대조 둘 다)**.
2. 동시 20호출 + 백엔드와 q-note 동시 보고 → 사건 1행·알림 1벌. 백엔드 재시작 후 재감지 → 추가 알림 0.
3. 시간 당겨 tick: 알림 합계가 정확히 1→2→3→…→6 에서 멈춤. 재알림 직전 탐침 성공이면 재알림 대신 복구 1통.
4. key_fp 다른 성공 신호로는 사건이 안 닫힘 · 해제 후 10분 내 재발은 같은 사건 재개(새 긴급 메일 0).
5. 개발 환경: 1통만·제목 표시·재알림/복구 0.
6. 401 은 1번에 안 열리고 연속 2번에 열림. 잔액 0 응답에 `callLLM` 재시도 0회(소요 시간으로).
7. q-note: 실패 800번에 보고 ≤ 분당 1 · 실패 후 첫 성공에 ok 1회 · 백엔드 미도달 시 녹음·받아쓰기 영향 0.
8. 추정 잔액 0 상태에서 진행 중 녹음이 끊기지 않음 + 시작 차단은 `platform_credit_exhausted` 문구(«한도 초과»·구매 안내 0) + 관리자 알림 1.
9. 사건이 열린 동안 Cue·Q note 화면에 결제·승인 문구 0(폰·태블릿·데스크탑), `addons/quote` 가 `approvable:false, platform_ai_down`.
10. 키 원문이 DB·로그·메일 어디에도 없음(grep).

**고객 한도**
11. 79%→80%→100% 사용량 주입: 알림이 단계당 정확히 1, 같은 달 반복 0, 추가 구매로 한도 변경 뒤 새 한도에서 다시 1. 받는 사람 = 대표·관리자만(멤버·고객 0), 다른 워크스페이스 0.
12. 녹음: 남은 15분부터 `quota_warning` 수신·flush 60초 전환 · 도달 시 화면이 paused+한도 띠(오류 문구 아님) · 메모 입력 가능 · 승인 후 같은 노트에서 이어 녹음되고 앞 기록 유지. 옛 화면(이전 묶음)에서도 깨지지 않음.
13. 승인: 확인창 금액 = quote = 실제 생성된 Payment 금액(일할·folded·separate 각 1건) · 확인창 없이 승인되는 길 0 · 연속 2번 누름 → 한도 1묶음만 · 멤버·고객 직접 호출 403.
14. 무료·체험·면제·네이티브 각각: 승인 버튼 없음, 네이티브 문구에 가격·구매 단어 0(ko/en), 면제는 요청 버튼도 없음.
15. 멤버 요청: 한도 임박 아닐 때 거절 · 하루 1통 · 한도 값 불변 · 고객 계정 403.
16. 돈이 동의 없이 나가는 길 0 — 새 Payment·`addon_*` 증가가 생기는 호출 경로가 `requestAddon` 하나뿐임을 diff 로 확인, 알림 링크로는 한도가 안 바뀜.
17. 공통: `npm run build` · `guard-invariants`(i18n·parity) · `e2e --suite tenant` · 마이그레이션 멱등(두 번 실행) · 옛 운영 데이터(잔액 기준선 행 있는/없는 경우) 1건씩.

### 관련 파일
/opt/planq/docs/AI_STOP_NOTICE_DESIGN.md · /opt/planq/dev-backend/services/{llm,providerCredit,aiBudget,platformNotify,addonBilling,plan,cue_orchestrator}.js · /opt/planq/dev-backend/routes/{internal,plan,notifications}.js · /opt/planq/q-note/services/{ai_usage,llm_service,deepgram_service,billing_client}.py · /opt/planq/q-note/routers/live.py · /opt/planq/dev-frontend/src/components/Common/LimitReachedDialog.tsx · /opt/planq/dev-frontend/src/pages/QNote/{QNotePage.tsx,useRecorderBinding.ts} · 새 파일: dev-backend/services/aiOutage.js, dev-backend/services/usageLimitNotice.js, 모델 2개(ai_outage_incidents, usage_limit_notices)

## 4. Irene 결정 (2026-12-23 «권고대로» · D84)
- A: 하던 녹음 30분 유예 — `q-note/services/quota_grace.py`. 위 §3 의 «기본값 0» 은 이것으로 바뀌었다.
- B: 체험 중 추가 구매 거절 — `addonBilling.trialBlocksAddon`.
- C(OpenAI 자동 충전)는 상황판 «직접 할 일» 카드.
