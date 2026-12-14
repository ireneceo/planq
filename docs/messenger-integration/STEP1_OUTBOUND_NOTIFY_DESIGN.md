# 단계 ① 업무 알림을 카카오톡·WhatsApp 으로 — 설계 v2

> 2026-12-07 · [Opus] 초안 · Irene «권고대로»(공식 계정 길 A) · 1차 검토 `PHASE1_FEASIBILITY.md` §3-1
> 원문: «플랜큐 업무들 카톡이랑 왓츠앱 알림 가능해? 클릭하면 보게라도 하게»
> Fable 대상: 외부 발송 트리거 + 새 비용 + 새 개인정보(전화번호) — 설계 1회 + 완료 검증 1회.
> **v3 초안(2026-12-14, Fable DESIGN-FIX — 템플릿 모양·발신프로필 추상화·A-2 분리 + A-2/B 전략): `STEP1_OUTBOUND_NOTIFY_DESIGN_v3_DRAFT.md` — Irene 결정 전 구현 안 함.**
> **v2 (2026-12-07) — Fable 설계 DESIGN-FIX(차단 7·비차단 11) 반영. §11 이 앞 절과 다르면 §11 이 정본이다.** D1~D3 은 Fable 권고대로(§9).

## 0. 한 줄
놓치면 안 되는 PlanQ 알림을 **안 읽은 채로 N분 지나면** 내 카카오톡(알림톡)·WhatsApp 으로 한 통 보내고, **[PlanQ 에서 보기]** 버튼을 누르면 그 화면(앱이 있으면 앱)으로 간다.

## 1. 범위
| 한다 | 안 한다(이번) |
|---|---|
| 내(직원·대표) 알림을 내 메신저로 — 본인이 번호를 연결하고 켠 사람만 | 고객·게스트에게 보내기 (고객 초대·청구 알림은 메일 그대로) |
| 카카오 알림톡(딜러사 경유) · WhatsApp Cloud API 템플릿 | 메신저에서 답장 받기(단계 ②) · 마케팅성 메시지 |
| 번호 확인(그 메신저로 받은 6자리 코드) · 켜기/끄기 · 종류별 | 메시지 내용 보여 주기(본문은 안 실음 §4) |

## 2. 언제 보내나 — «미읽음 안전망» 과 같은 모양
- 지금 `services/unreadEscalationCron` 이 «5분 안 읽은 알림 → 메일 1통» 을 한다. 메신저도 **같은 자리에서 같은 판정**으로: 알림 행(`notifications`)이 생기고 **N분(사용자가 고름: 바로 1분·5분·30분, 기본 5분) 안 읽혔을 때만**.
  - 앱·데스크탑·폰에서 이미 봤으면 안 간다 → 비용·소음이 준다. 보고 있는 사람에게 카톡이 또 울리지 않는다.
  - 새 칸 `notifications.messenger_escalated_at`(보냈든 건너뛰었든 찍음 — 중복 0). 크론 `services/messengerEscalationCron` 1분마다, 24시간 넘은 행 제외.
- **보내는 종류(처음)**: `task`(배정·컨펌 요청·수정 요청·마감) · `mention` · `comment_mention` · `event`(일정 알림) · `signature` · `leave`(휴가 승인 요청·결과). 채팅 보통 메시지(`message`)는 **처음엔 뺀다**(건수가 가장 많고 돈이 든다 — 써 보고 Irene 이 정함, D3).
- 사용자 설정: 기존 알림 설정 표(`notification_prefs`)에 채널 열 `kakao`·`whatsapp` 추가(ENUM 끝에 append). **기본 꺼짐**(다른 채널은 기본 켜짐 — 메신저는 번호 연결 + 본인이 켤 때만). 종류별 켬/끔은 같은 표.
- 같은 사람 한 크론 회차에 여러 건이면 **한 통으로 묶는다**(«PlanQ 알림 3건 — 첫 건 제목 외 2건», 버튼 = 알림 목록).
- 하루 상한: 사람당 **20통**(넘으면 그날은 건너뜀 + 로그). 조용한 시간: 기본 없음(사용자 설정 «밤 10시~아침 8시 안 받기» 하나 — 그 사이 것은 버림, 아침에 몰아 보내지 않음).

## 3. 번호 연결 (개인정보)
- 새 표 `messenger_contacts` — user_id · channel(`kakao`|`whatsapp`) · phone_e164 · verified_at · consent_at · revoked_at · 만든/고친 시각. **사람 단위**(워크스페이스 무관 — 켜고 끄기는 워크스페이스별 prefs). (user_id, channel) 살아 있는 행 1개.
- 연결 흐름: 프로필 › 알림 › «메신저로 받기» → 채널 고르기 → 번호(E.164 검증, 기본 +82) → **그 메신저로 6자리 코드 발송**(인증용 템플릿) → 입력 → 연결. 코드 10분·5회 · 발송 분당 1회·하루 5회(`costGuard.perUserDaily`).
  - 동의 문구(ko/en): «PlanQ 알림을 이 번호의 카카오톡/WhatsApp 으로 받습니다. 알림 제목과 워크스페이스 이름이 카카오/Meta 를 거쳐 전달됩니다. 언제든 끌 수 있습니다.» — 체크해야 코드 발송. `consent_at` 저장(WhatsApp 옵트인 정책 근거).
  - 같은 번호를 다른 계정이 연결하면 옛 행 `revoked_at`(ops 규칙 5 — 재등록 명시 정리).
- 끊기: 즉시 `revoked_at` → 그 순간부터 발송 0. 계정 탈퇴·익명화(`services/accountAnonymize`)는 행 삭제.
- 응답에 번호는 **가운데 가림**(`+82 10-****-1234`)만. 전체 번호는 서버 밖으로 안 나간다.
- `users.phone`(프로필 번호)과는 **따로 둔다** — 그 칸은 검증되지 않은 연락처이고 고객에게도 보일 수 있다. 연결 화면에서 «프로필 번호 쓰기» 로 채워 주기만.

## 4. 무엇이 실리나 (울타리 밖 = 카카오·Meta 서버)
- **제목 + 워크스페이스 이름 + 버튼 링크만.** 본문은 싣지 않는다 — 지금 푸시의 `internal_only` 와 같은 생각(«무슨 일인지» 만). 제목은 지금 푸시가 이미 내보내는 것과 같은 값(`notifyTitle` 이 만든 행 제목).
- **보안등급(internal·confidential) 업무·문서·나만 보기(L1) 항목의 알림은 제목도 가린다** → «[워크스페이스] 새 업무 알림이 있어요». 판정은 알림 행의 entity 로 서버가 다시 읽는다(행에 등급 칸이 없음). 못 읽으면 가린다(닫힌 쪽).
- 링크: `notification_link.withWorkspace(link, businessId)` → `https://planq.kr/...?ws=` 절대 주소. 폰 앱·데스크탑 앱은 기존 딥링크·`planq://` 로 연다. 로그인 안 돼 있으면 로그인 뒤 그 화면.
- 템플릿(카카오·Meta 심사, ko/en 각 1벌):
  - `planq_alert_v1` — «[#{워크스페이스}] #{제목}\n#{시각}» + 버튼 «PlanQ 에서 보기» → `#{링크}`
  - `planq_alert_bundle_v1` — «[#{워크스페이스}] 확인할 알림 #{n}건\n· #{첫 제목} 외» + 버튼 → 알림 목록
  - `planq_verify_v1` — 인증 코드(카카오 인증 템플릿 · WhatsApp authentication 분류)
  - 템플릿 변수 길이 상한: 제목 60자·워크스페이스 30자(넘으면 자름).

## 5. 보내는 장치
- `services/messenger/` — `index.js`(한 문: `sendMessengerAlert({userId, businessId, rows})`) · `kakaoAlimtalk.js`(딜러 API — 처음 솔라피) · `whatsappCloud.js`(Graph API `/{phone_number_id}/messages`).
  - 키가 없으면 그 채널은 **꺼진 것**(화면에서 «준비 중» · 연결 버튼 없음 · 크론은 건너뜀). 가짜 발송 모드는 만들지 않는다.
  - 키: `.env` `SOLAPI_API_KEY`·`SOLAPI_API_SECRET`·`KAKAO_PFID`(채널 id)·`KAKAO_TPL_*` / `WA_PHONE_NUMBER_ID`·`WA_ACCESS_TOKEN`·`WA_TPL_*`. 운영 `.env` 는 Irene 지시 때만.
- 로그 표 `messenger_logs`(ops 규칙 6): user_id · business_id · channel · notification_ids(JSON) · template · status(sent/failed/skipped) · skip_reason · provider_message_id · status_code · error_message · cost_krw(추정) · sent_at. 번호는 남기지 않는다(가린 뒷 4자리만).
- 실패: 인증 실패·템플릿 없음(우리 문제)은 채널 전체를 30분 멈추고 운영 메일(`notifyPlatformAdmins emailOnly`, 6시간 1회 — pushHealth 와 같은 모양) · 번호 문제(수신 불가)는 3번 연속이면 그 연결을 «확인 필요» 로 바꾸고 앱 안 알림 1건.
- 알림톡 실패 시 문자(SMS) 대체 발송은 **끈다**(딜러 기본값이 켜져 있으면 비용·개인정보가 다른 길로 샌다).

## 6. 화면 (텍스트 와이어 — ko/en)
```
설정 › 알림
┌ 메신저로 받기 ───────────────────────────────┐
│ 카카오톡   +82 10-****-1234  연결됨   [끊기]   │
│ WhatsApp   연결 안 됨                [연결하기] │
│ 안 읽으면 [5분 ▾] 뒤에 보내기 · 밤 10시~8시 안 받기 [ ] │
└──────────────────────────────────────────┘
알림 종류 × 채널 표:  인박스 | 채팅 | 메일 | 푸시 | 카카오톡 | WhatsApp
  (연결 안 된 채널 열은 회색 + «연결하면 켤 수 있어요»)
```
- 연결 창: 채널 → 번호 → 동의 체크 → [코드 받기] → 6자리 → [연결]. 실패 문구 구분(번호 형식·코드 틀림·횟수 초과·이 번호로 메신저 없음).
- 채널 키가 없는 서버(dev 처음)는 줄 자체에 «준비 중».

## 7. 비용·청구 — 결정 D1 (Irene)
- 알림톡 13원(월 1만 건 미만)·10원(1만~10만) VAT 별도 · WhatsApp 한국 utility 약 $0.011(미확인)·인증 템플릿 별도.
- 권고: **유료 플랜에 포함, 사람당 하루 20통 상한**으로 시작하고 `messenger_logs.cost_krw` 로 월 합계를 관리자 AI 사용량 화면 옆에 보인다. 많이 쓰는 곳이 생기면 그때 부가 상품. (대안: 처음부터 워크스페이스 부가 상품 / 체험 중엔 끔)

## 8. 검증 설계
- 서버 단위: 판정 함수(`selectMessengerEscalatable`) — 꺼짐·번호 없음·revoked·읽음·종류 밖·상한·조용한 시간·보안등급 가림·지운 워크스페이스·나간 멤버 각각 0건 / 정상 1건(양성 대조).
- 실호출(dev 3003): 연결(코드 발송 → 틀린 코드 400 → 맞는 코드 → 마스킹 응답) · prefs 열 켜기/끄기 · 알림 만들고 N분 → 로그 sent · 읽으면 skipped.
- 실발송: 딜러 키·Meta 시험 번호가 들어온 뒤 **시험 계정 폰 2대**로 10/10 도착·버튼 열림(앱 있음/없음 둘 다) · 끈 사람 0. 키 없이 «완료» 보고하지 않는다.
- 화면 3폭 · i18n 가드 · 비밀값 health-check(전체 번호가 응답에 0) · 빌드.

## 9. 결정 (Fable 권고대로 진행 — Irene 에게는 보고로 알림)
- **D1** 비용: 유료 플랜 포함 + 사람당 하루 20통(채널·워크스페이스 합계) + **체험 중에는 끔**(체험 계정이 남의 번호로 돈 드는 발송을 만들 수 있다 — `plan.js trialCostCaps` 선례) + 플랫폼 하루 예산(§11 B6)
- **D2** 채널 순서: 같이 만든다 — 키가 먼저 들어온 채널부터 켠다
- **D3** 채팅 보통 메시지: 처음엔 뺀다(@멘션은 포함)

## 10. Irene 이 할 바깥 일 (구현을 막지 않음 — 실발송 검증만 막음)
1. 카카오톡 채널 «PlanQ» 개설 + 비즈니스 인증(카카오비즈니스) → 알림톡 딜러(솔라피) 가입·채널 연결 → 템플릿 3개 심사(문구는 이 문서 §4 — 방이 준비)
2. Meta 비즈니스 인증 + WhatsApp Business 계정·발신 번호(새 번호 권장) → 템플릿 3개 심사 — 열린 카드 «Meta 개발자 앱 만들기»(todomxbjch73)와 같은 Meta 비즈니스 계정

## 11. v2 규칙 — Fable DESIGN-FIX 반영 (정본)

### B1 기본 꺼짐은 따로 판정한다
- `services/notificationPrefs.js` — `OPT_IN_CHANNELS = ['kakao','whatsapp']` · `MESSENGER_KINDS = ['task','mention','comment_mention','event','signature','leave']`(서버 상수 한 곳 — 크론·라우트·화면 응답이 같이 씀).
- `buildMatrix` 는 메신저 채널을 기본 `false`. 판정은 새 `isOptedIn(userId, businessId, kind, channel)` — 행이 있고 enabled=true 일 때만 참, 오류는 거짓. 메신저 채널에 `isAllowed` 를 쓰지 않는다.
- `PUT /prefs`·`/prefs/bulk` — 메신저 채널 + `MESSENGER_KINDS` 밖 종류 = 400 `kind_not_supported`. `setChannelForAll` 은 메신저 채널이면 그 6종에만 쓴다. 켤 때 `messenger_contacts` 에 살아 있는 연결이 없으면 409 `not_connected`.

### B2 먼저 잡고 보낸다
- 회차마다 후보를 고른 뒤 `UPDATE notifications SET messenger_escalated_at=NOW() WHERE id IN(…) AND messenger_escalated_at IS NULL AND read_at IS NULL` → **바뀐 행 수만큼만** 보낸다(다시 읽어 확인). 회차 겹침 깃발(도는 중이면 건너뜀). 외부 호출 10초 제한 · 실패 재시도 없음(`failed`). 채널이 둘이면 같은 회차에 둘 다, 로그는 채널별 1행.

### B3 때를 놓친 알림은 보내지 않는다(큐 없음)
- 키 없음·채널 멈춤·상한 초과·조용한 시간·예산 초과 = `skipped` 로 찍고 버린다.
- 후보 쿼리는 **살아 있는 연결이 있는 사용자**에서 출발하고, `created_at >= GREATEST(verified_at, 그 종류·채널 pref 행 updated_at)` 인 행만, 24시간 이내.

### B4 제목을 실어도 되는 경우 — 허용 목록 (`services/messenger/outsideTitle.js`, 순수 판정 + 읽기 한 함수)
| entity_type (소문자) | 읽는 것 | 제목 실음 조건 |
|---|---|---|
| `task` | Task | `security_level='general'` 이고 `vlevel != 'L1'` |
| `post` | Post | 같은 조건 |
| `calendar_event` | CalendarEvent | `vlevel != 'L1'` |
| `conversation` | Conversation | `access_scope.isPrivateConversation` 가 아님 |
| 그 밖(`leave_request` 포함 — 인사 정보) · 행 없음 · 조회 오류 | — | **가림** → «PlanQ 에서 확인할 알림이 도착했어요» |
- 제목은 줄바꿈·탭 → 공백, 60자 자름. 묶음의 «첫 제목» 도 이 함수를 지난 값만.
- 별건(이번 범위 밖, Irene 에게 따로): 지금 푸시·메일도 기밀 업무 제목을 가리지 않는다.

### B5 인증 코드 문
- 연결 가능한 사람 = 활성 직원 멤버십(`business_members.removed_at IS NULL`, 대표·관리자·멤버)이 하나라도 있고 `users.status='active'` 인 계정. 고객·게스트는 라우트 403, 크론 0건.
- 한도(DB 로 셈 — `messenger_verify_logs`): 계정 분 1·하루 5 · **받는 번호(해시) 하루 3, 계정 무관** · 플랫폼 하루 `MESSENGER_VERIFY_DAILY_MAX`(기본 200).
- 코드는 해시 저장 — `messenger_contacts.verify_code_hash`·`verify_expires_at`(10분)·`verify_attempts`(5회). 연결 전 행은 `verified_at NULL`.
- [코드 받기] 확인 문구에 보낼 번호를 그대로 적는다(«+82 10-1234-5678 의 카카오톡으로 인증 코드를 보냅니다»).

### B6 비용 천장
- 사람당 하루 20통(채널·워크스페이스 합계) · 워크스페이스 하루 300통 · 플랫폼 하루 `MESSENGER_DAILY_BUDGET_KRW`(기본 20000원) — 셋 다 `messenger_logs` 로 센다(재시작 무관). 플랫폼 예산을 넘으면 그날 전 채널 `skipped: budget` + 운영 메일 1회. 체험 중 워크스페이스 = 0통(`skipped: trial`).

### B7 개발 서버 안전장치·링크
- `NODE_ENV !== 'production'` 이면 `MESSENGER_DEV_ALLOW_NUMBERS`(쉼표 목록)에 있는 번호로만. 그 밖 `skipped: dev_not_allowed` — 인증 코드 발송도 같다.
- 템플릿 버튼 = `https://planq.kr/#{path}`(고정 도메인 + 경로 변수). 개발 시험에서 누르면 운영 주소가 열린다 — 감수(개발용 템플릿을 따로 심사받지 않는다). 경로는 `withWorkspace` 결과에서 앞 `/` 를 뗀 값.

### 비차단 반영
1. 동의 문구 = «카카오(발송 대행 솔라피)·Meta 를 거쳐» · 개인정보처리방침 위탁 목록에 솔라피·Meta 추가(배포 전 할 일).
2. 알림톡 템플릿에 고정 문장(«PlanQ 에서 확인할 알림이 도착했습니다.») 포함.
3. 한계로 적는다: 일정·휴가·서명·문서 댓글 멘션은 화면에서 처리해도 알림이 미읽음이면 나간다(종에서 읽음 처리 전까지).
4. `users.status != 'active'` 면 0통 · 탈퇴 요청 때 연결 끊음 · `accountAnonymize` 에 `MessengerContact.destroy` · 로그에 번호 끝자리도 남기지 않는다.
5. 설정 저장: `messenger_settings`(user_id PK · delay_min 1/5/30 기본 5 · quiet_on · 시간대 = `users.timezone` 없으면 Asia/Seoul, 22~08 고정).
6. 번호를 다른 계정이 가져가면 옛 계정에 앱 안 알림 1건 · 연결/끊기 감사 로그(번호 가린 값).
7. 마지막 로그인 90일 넘으면 발송 중지(번호 재배정 대비).
8. 알림톡 요청마다 문자 대체 끄기 인자(솔라피 `disableSms: true`).
9. 메일 재알림과 겹침 허용(둘 다 켠 사람).
10. health-check 에 `messenger_logs` 24시간 실패율 · 로그 보관 180일.
