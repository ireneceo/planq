# 아이폰 위젯 — 1차 설계 (보기 위젯 + 새 업무 바로가기)

- 2026-12-08 · 방 5681526d · [Opus] 초안 → [Fable] 설계 판정(아래 «판정» 절)
- Irene 결정(12-08 «권고대로» A): 1차 = 오늘 업무 · 확인 필요 수 · 마감 임박 · 오늘 미팅 · 새 업무 바로가기. **완료 체크는 2차.**
- 정찰: `.claude/plans/qmxeat6u3.md`

## 1. 왜 «그냥 붙이기» 가 안 되나
- 앱은 원격 껍데기(Capacitor `server.url`). 로그인은 WKWebView 안 HttpOnly refresh 쿠키 + JS 메모리 access 토큰.
- 위젯 확장은 **별도 프로세스** — 쿠키·JS 토큰을 못 쓴다. → 위젯 전용 자격(«위젯 열쇠»)이 새로 필요 = **새 인증 표면**.
- 기존 `api_tokens`(MCP 읽기용)는 재사용하지 않는다 — `mcp/server.js authenticate` 가 **scopes 를 보지 않고** 해시만 맞으면
  MCP 읽기 도구 전부를 연다. 위젯 열쇠가 그 표에 들어가면 폰에서 새어 나간 열쇠 하나로 워크스페이스 전체 읽기가 된다.
  또 그 표는 설정 «AI 연결» 목록에 그대로 보인다.

## 2. 서버

### 2.1 표 `widget_tokens` (새)
| 칸 | 뜻 |
|---|---|
| id, user_id, business_id | 열쇠 = (사람 × 워크스페이스 × 기기) |
| device_id STRING(64) | 앱이 처음 만들어 키체인에 둔 무작위 값. 같은 기기 재발급 = 옛 행 회수 후 새 행 |
| token_hash | sha256(평문). 평문 `planq_wgt_<43자>` 는 발급 응답에 1회만 |
| expires_at | 발급 + 30일. 앱을 열 때마다 새로 발급(회전)하므로 30일 넘게 앱을 안 열면 위젯이 «앱을 열어 주세요» |
| last_used_at, revoked_at, revoked_reason ENUM('logout','rotated','password_reset','suspended','account_deleted','member_removed','admin') | |

- 응답 비밀값: 전역 toJSON 이 `token_hash` 를 내린다(`models/index.js` 목록에 추가) + health-check secrets 1건.
- 배포 슬롯 마이그레이션(멱등 CREATE TABLE).

### 2.2 라우트 `routes/widget.js` (마운트 `/api/widget`)
| 문 | 인증 | 하는 일 |
|---|---|---|
| `POST /api/widget/token` {business_id, device_id} | 보통 로그인(JWT) | 그 워크스페이스 **직원 멤버(대표·관리자·멤버)** 인지 확인(고객 403 — 1차는 직원만) → 같은 user×device 살아 있는 행 `rotated` 회수 → 새 행. 응답 {token, expires_at, business:{id,name}} |
| `DELETE /api/widget/token` {device_id} | 보통 로그인 | 그 기기 행 `logout` 회수(로그아웃 직전 앱이 부름) |
| `GET /api/widget/summary` | **위젯 열쇠**(Bearer) | 아래 2.3 |

- 위젯 열쇠 미들웨어 `middleware/widgetAuth.js`(이 라우트에만): 해시 조회 → 미회수·미만료 → 사용자 `status='active'`·미익명 → **지금도** 그 워크스페이스 직원 멤버(`removed_at` NULL) → 워크스페이스 살아 있음. 하나라도 아니면 401 `widget_token_invalid`(위젯은 «앱을 열어 다시 로그인» 표시).
  `req.user` 를 만들지 않는다 — `req.widget = {userId, businessId, tokenId}` 만. 다른 라우터가 이 열쇠를 받아들이는 길이 생기지 않게.
- 회수 연결: `services/widgetTokens.revokeForUser(userId, reason)` 한 함수를 비밀번호 재설정(`routes/auth.js` refresh 전부 회수하는 곳)·계정 정지(`routes/users.js`)·계정 삭제(`routes/account_deletion.js`)에서 부른다. 멤버 내보내기는 요청 때 멤버십 재확인으로 막힌다(행 회수는 선택).
- rate-limit: 열쇠당 분 30회(`costGuard.perUserLimiter` 키 = `widget-<tokenId>`). 발급은 사용자당 분 10회.
- 감사: 발급·회수만 AuditLog(요약 읽기는 last_used_at 만).

### 2.3 `GET /api/widget/summary` 응답 — **새 술어를 만들지 않는다**
> 2026-12-22 — 이 호출이 사무실 네트워크에서 오면 본인에게 «도착하셨나요?» 알림을 하루 한 번 일으킨다(응답·원장 불변, `ATTENDANCE_ARRIVAL_DESIGN.md`). 호출 주기를 바꾸면 도착 알림도 바뀐다. 2026-12-23 부터 `widget_tokens.purpose` 가 생겨 이 열쇠는 `widget`, 뒤에서 하는 도착 확인은 `presence`(다른 문)다.

```
{ business:{id,name}, generated_at, today:'YYYY-MM-DD', tz,
  todo_total,                         // 확인 필요 = GET /api/dashboard/todo 의 total (같은 함수)
  today_tasks:{ count, items:[{id,title,status,due_date,priority}] (최대 5) },
  due_soon:{ count, items:[…] (최대 5) },   // 담당=나 · 활성 · 마감 오늘~내일 (today_review dueSoon 과 같은 조건)
  meetings:{ count, items:[{id,title,start_at,end_at,all_day,location}] (최대 5) },  // 오늘 일정 · calendarListWhere
  links:{ new_task:'/tasks?create=1', todo:'/inbox', tasks:'/tasks', calendar:'/calendar' } }
```
- **확인 필요 수**: `routes/dashboard.js GET /todo` 본문(워크스페이스 목록 → 수집기 → 집계)을 `services/todo/computeTodo.js` 로 **옮기기만**(동작 불변) 하고 라우트·위젯 둘이 부른다. 배지 계약(확인 필요 = 메뉴 배지 합)을 지키는 유일한 길 — 위젯이 따로 세면 세 번째 공식.
- **오늘 업무**: 앱 «오늘» 탭 = 서버 `weekTaskSet.myWeekWhere`(이번 주 집합) ∩ 프론트 `utils/todayTaskSet.inTodaySet`(날짜·상태 필터). 서버에는 inTodaySet 이 없다.
  - 안 A: `services/todayTaskSet.js` 로 서버 미러 + 같은 픽스처로 두 함수를 비교하는 검사(check 스크립트) — 미러가 하나 늘어난다.
  - 안 B: today_review 의 `todayTasks`(내 담당 주간 ∧ 마감 ≤ 오늘) — 미러는 안 늘지만 앱 «오늘» 탭과 숫자가 다르다(진행 중·기간 낀 일·내 컨펌·미확인 요청이 빠짐).
  - Opus 권고: A (사용자는 앱 «오늘» 과 위젯 숫자를 나란히 본다 — 배지 계약과 같은 이유).
- 업무 보이는 범위: `access_scope.taskListWhere`(보안등급·공개 범위) 를 함께 건다.
- 표시명: 사람 이름은 싣지 않는다(제목·날짜만).

## 3. iOS

### 3.1 타깃 `PlanQWidget`(WidgetKit extension, 번들 `app.planq.Widget`, 최소 iOS 16)
- ShareExtension 과 같은 방식으로 pbxproj 에 손으로 추가(PQ…06xx id) · Embed Foundation Extensions · 의존성.
- 위젯 종류(1차):
  - `systemSmall` — 확인 필요 수(크게) + 오늘 업무 수 · 누르면 `/inbox`
  - `systemMedium` — 왼쪽 숫자 3개(확인 필요·오늘 업무·마감 임박) / 오른쪽 오늘 업무 3줄 + 다음 미팅 1줄 + «＋ 새 업무» 버튼(`Link`)
  - `systemLarge` — 오늘 업무 5 · 마감 임박 3 · 오늘 미팅 3 · «＋ 새 업무»
  - 잠금화면 `accessoryCircular`(확인 필요 수) · `accessoryRectangular`(다음 미팅 또는 오늘 업무 수) · `accessoryInline`
  - 별도 위젯 «새 업무» (small·accessoryCircular) — 누르면 바로 업무 추가
- 업무·미팅 제목은 `.privacySensitive()` — 잠긴 화면에서는 가림(숫자는 보임).
- 링크: `planq://widget/<경로>` → 앱 `appUrlOpen` → `NativeBridge` 가 path+search 로 `planq:navigate`(기존 길 그대로, 새 코드 없음). `/tasks?create=1` 은 Q Task 가 이미 처리한다.
- 갱신: TimelineProvider `.after(30분)` 한 칸. 앱이 앞으로 올 때·뒤로 갈 때·열쇠 저장 때 `WidgetCenter.shared.reloadAllTimelines()`.
  실패(네트워크) 시 마지막 성공 요약을 App Group 파일에 두고 그것을 «n분 전» 표시와 함께 보인다. 401 이면 «PlanQ 를 열어 다시 연결».
- 문구: 위젯 안 문구는 `Localizable.strings` ko/en(기기 언어).

### 3.2 열쇠 보관
- 키체인 공유 그룹 `$(AppIdentifierPrefix)app.planq.widget`(앱·위젯 entitlements `keychain-access-groups`) — {token, server_origin, business_name, device_id}. `kSecAttrAccessibleAfterFirstUnlock`(잠긴 뒤에도 위젯이 읽게).
- App Group `group.app.planq` 에는 **요약 캐시만**(열쇠 없음).

### 3.3 앱 쪽 플러그인 `WidgetBridgePlugin.swift` + `src/services/nativeWidget.ts`
- `setCredential({token, origin, businessName, deviceId})` · `clearCredential()` · `getDeviceId()` · `reload()`.
- 연결 시점(JS, 네이티브 iOS 일 때만): 로그인/부팅 완료·워크스페이스 전환 뒤·앱이 앞으로 올 때(마지막 발급 24시간 지남) → `POST /api/widget/token` → setCredential.
- 로그아웃(`AuthContext.logout`) 앞에서 `DELETE /api/widget/token` + clearCredential. 서버 호출이 실패해도 키체인은 지운다.
- 웹·안드로이드·데스크탑에서는 아무것도 안 한다.

## 4. 외부 단계 (Irene)
- 애플 개발자 포털: App ID `app.planq.Widget` 만들기(App Groups 켜고 `group.app.planq` 연결) → App Store 프로필 → Codemagic «Fetch profiles». 공유 확장(2026-11-16) 때와 같은 절차.
- 실기기 확인은 TestFlight(운영 서버 빌드)로만 — 서버 변경이 운영에 나간 뒤.

## 5. 검증
- 백엔드 실호출: 로그인 → 열쇠 발급 → summary 의 todo_total == `/api/dashboard/todo` total · today_tasks == 앱 오늘 집합 · 다른 워크스페이스 열쇠로 남의 것 안 나옴 · 고객 발급 403 · 회수 후 401 · 비밀번호 재설정 후 401 · 멤버 내보내기 후 401 · 위젯 열쇠로 다른 API(`/api/tasks`)·MCP 401(음성 대조군).
- `/todo` 옮기기 동작 불변: 옮기기 전·후 같은 사용자 응답 JSON 비교(inboxcount 스위트).
- `node scripts/ios-beta-check.js`(위젯 타깃·entitlements·App Group 일치 검사 추가) · guard-invariants · health-check · e2e tenant.
- Swift 는 이 서버에서 컴파일할 수 없다 → Codemagic 빌드가 첫 컴파일. 빌드 실패 시 고쳐 다시.

## 판정 — [Fable] 2026-12-08 DESIGN-FIX (재판정 없이 구현, 완료 검증 때 함께 본다)
선택: 새 표 · 30일 + 앞으로 올 때 24시간 지났으면 재발급 · 고객 제외(role owner/admin/member ∧ user_id ∧ removed_at NULL — ai·미수락 초대 제외) · 오늘 업무 **A안**(서버 미러) · 열쇠는 키체인, App Group 은 요약 캐시만 · 제목에 privacySensitive · `location` 은 1차에서 뺀다(회의 링크·비밀번호).

필수 7:
1. 회수 4곳 — 비밀번호 재설정(`routes/auth.js`) · 정지(`routes/users.js`) · 계정 삭제(`routes/account_deletion.js`) · 익명화(`services/accountAnonymize.js`). RefreshToken 을 user 단위로 update/destroy 하는 파일에 `revokeForUser` 가 없으면 가드가 실패한다.
2. 로그인이 끊기는 모든 길에서 키체인 지움 — 로그아웃 · refresh 401 강제 로그아웃 · 계정 전환/제거(deviceAccounts). 계정 전환 때는 옛 JWT 로 DELETE 먼저. 발급 때 `rotated` 회수는 **같은 사용자 행만**.
3. 키체인 `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly` · 설치 후 첫 실행(UserDefaults 표식 없음)에 열쇠 지움.
4. `computeTodo` 는 명시 인자만(req 없음). 위젯은 DB 사용자 값 + 열쇠의 business_id 를 넘기고 쿼리·본문 business_id 는 읽지 않는다.
5. 오늘 미러 패리티 — 공유 픽스처 JSON 을 TS·JS 가 같이 읽는 검사를 guard-invariants 에 연결. 위젯은 includeDone=false, today = 워크스페이스 시간대.
6. `security_level ≠ general` 업무는 수에는 넣고 items 에서 제목을 서버가 가린다(`masked:true`). 개인(L1) 일정은 본인 것이라 허용.
7. 위젯이 열쇠를 보낼 origin 은 Swift 허용 목록(planq.kr · dev.planq.kr)으로 검사. summary 는 `Cache-Control: no-store`.

비차단: 캐시 파일 보호·401 때 캐시도 지움 · IP 일반 한도가 이 라우트에 걸리는지 · 메뉴 권한 꺼진 멤버 · 구독 잠금 워크스페이스 · setCredential 실패 시 다음 포그라운드에 재발급.
증명할 것 10개: 판정 원문은 방 5681526d 보고 «검증» 절에 숫자로.

## 구현 (2026-12-08 · 방 5681526d · [Opus])

| 필수 | 어디 | 증명 |
|---|---|---|
| 1 사람 단위 회수 | `widgetTokens.revokeForUser` — auth.js 비밀번호 재설정 · users.js 정지 · account_deletion.js 삭제 · accountAnonymize.js(행 삭제) | 가드 `widgetrevoke`(HARD · 양성 대조군: auth.js 호출 지우면 빨강) · check-widget «401 비밀번호 재설정/정지» |
| 2 로그아웃마다 키체인 비움 | `AuthContext.logout`(옛 JWT 로 DELETE → 비움) · `accounts.switchAccount`(전환 전 DELETE) · user=null 효과(refresh 401 강제 로그아웃 포함) | iOS 실기기만 — TestFlight 로 확인(여기서 못 잼) |
| 3 키체인 속성·첫 실행 비움 | `WidgetBridgePlugin` `AfterFirstUnlockThisDeviceOnly` · `load()` 설치 표식 없으면 삭제 | 〃 |
| 4 범위는 열쇠 것 | `widgetTokens.authenticate` 가 DB 사람 값·열쇠 워크스페이스로 `computeTodo(user, businessId)` | check-widget «?business_id=7 붙여도 같은 응답» ×3 · «응답 id 전부 ws 6» |
| 5 오늘 집합 짝 | `services/todayTaskSet.js` ↔ `utils/todayTaskSet.ts` | 가드 `todayparity`(픽스처 26×2 · 양성 대조군) · check-widget «오늘 업무 수 = 앱 오늘 집합» ×3 |
| 6 보안 업무 가림 | `routes/widget.js taskItem` — general 아니면 title null·masked | check-widget «대외비 masked · 본문에 제목 0회» + 대조군 «일반 업무 제목은 보임» |
| 7 출처 허용·no-store | Swift `allowedOrigins`(플러그인·위젯 둘 다) · summary/발급 `Cache-Control: no-store` | check-widget «no-store» ×3 · Swift 는 TestFlight |

- 공유 조각은 `services/todayBrief.js`(경계·일정 가시성·기한 임박·오늘 일정) — 오늘의 업무 리뷰도 같은 함수를 쓴다(리뷰 파일이 500줄을 넘어 옮김). 리뷰·/todo 응답은 바꾸기 전후 10/10 같음.
- 한도: 발급 사람당 1분 10회 · 요약 열쇠당 1분 30회(31번째 429 — 실측) · 인증 전 실패는 /api 전역 IP 한도.
- 위젯 정렬: 오늘 업무는 마감 빠른 순(지연 먼저), 마감 없는 진행 업무는 뒤.
- 화면: `planq://widget/<경로>` → NativeBridge appUrlOpen 이 경로+쿼리로 앱 안 이동(새 업무 = `/tasks?create=1` — QTaskPage 가 바로 연다).
- 서버 회귀 `node dev-backend/scripts/check-widget.js` 53/53 · health-check 106/106 · `--suite tenant` 0 실패 · 프론트 빌드 EXIT 0(TS 0).
- 못 잰 것: iOS 쪽 전부(Linux 서버라 Xcode 컴파일·실기기 없음) — 위젯 그리기·키체인·딥링크는 다음 TestFlight 빌드에서.

### Fable 완료 검증 1차 FAIL → 반영 (2026-12-08)
- **차단 1 대리 로그인으로 30일 열쇠** — `routes/widget.js` 발급에서 `req.user.impersonator` 면 403 `impersonation_forbidden`. check-widget «대리 로그인 토큰으로 발급 403»(고치기 전 Fable 실측 201).
- **차단 2 켤 때마다 키체인 비움** — `AuthContext` 효과는 `isLoading` 동안 건너뜀 · `nativeWidget.syncWidgetCredential` 은 요청을 버리지 않고 마지막 것을 이어서 돔(세대 번호) · 발급 응답 뒤 `setCredential` 전에 «아직 마지막 요청인가» 다시 봄 · `revokeWidgetOnServer` 가 세대를 올려 진행 중 발급을 무효화. Node 모의 시험 7/7(가짜 플러그인·서버) — 세대 검사를 빼면 «발급 중 서버 회수» 가 빨강(양성 대조군).
- 비차단 반영: 감사 `expires_at` 문자열(check-widget) · 전역 응답 비밀칸에 `token_hash`(models/index.js — 같은 이름 칸 쓰는 refresh·API·게스트 링크 코드는 모두 행 인스턴스에서 읽어 영향 없음 확인).
- 키체인 접근 그룹은 설계 초안의 `$(AppIdentifierPrefix)app.planq.widget` 대신 **App Group `group.app.planq`**(iOS 가 App Group 을 키체인 접근 그룹으로 받는다 — 새 entitlement·포털 설정이 필요 없음). 대가: 같은 그룹의 공유 확장도 읽을 수 있다(우리 코드뿐 · 읽지 않음).
- 남긴 비차단(다음 일): 내보낸 멤버를 다시 넣거나 지운 워크스페이스를 복구하면 30일 안 옛 열쇠가 되살아남 · 회수·만료 행 정리 없음 · 계정 전환 실패 시 위젯은 다음 복귀 때 재발급 · 메뉴 권한 꺼진 멤버·구독 잠금 워크스페이스 동작 미측정.

## 첫 TestFlight 빌드 (2026-12-13~14)
- 1차(빌드 6b1e52af…): 서명까지 통과, «아카이브 (IPA)» 실패 65 — Codemagic Xcode 27.2 가 최소 iOS 14.0 을 거절. → 6ff3dce6f: 앱·공유 확장 15.0 · Podfile 15.0 + Pods 강제 · `ios-beta-check.js` 최소 iOS 검사(양성 대조 3줄 빨강 확인).
- 2차(빌드 #25, main 9662bf1): 성공(4분 8초). 위젯 appex 는 App 타깃의 Embed Foundation Extensions 에 들어 있다. publishing 은 App Store Connect 업로드(submit_to_testflight false — 내부 테스터용, 외부 베타 심사 제출 안 함).
- 실기기 확인은 TestFlight 설치 뒤 폰에서.

---

# 2차 — 위젯에서 «완료 체크» (2026-12-31 · 방 e31d11f1)

- Irene: 12-08 «완료 체크는 2차» · 이번 일 «위젯에서 업무를 완료 처리 … 컨펌자 있는 업무는 «검토 요청» 전이 · task_workflow 상태 전이 재사용 · 보안 업무·권한».

## 2-0. 사실 ([Opus] 코드 읽기)
- 위젯 열쇠는 지금 `GET /summary` 하나. 이미 나간 열쇠(빌드 #25)는 «읽기만» 이라는 약속으로 발급됐다. 서버를 배포하는 순간 `widget` 열쇠 전부에 쓰기를 열면 옛 열쇠도 같이 넓어진다.
- 행동 계층 `task_actions.complete(task, actor)`: 담당자만 · 닫힘/보류 거절 · 컨펌자 ≥1 이면 `done_feedback` 에서만. 요청자·참조자·다음 담당자(바통)에게 알림. `submitReview`: 담당자만 · 닫힘/보류/컨펌자 0 거절 · **reviewing 상태를 거절하지 않는다**(다시 부르면 새 라운드 — 받은 승인 초기화). 컨펌자·요청자에게 알림 + 결과물 회차 박제.
- 둘 다 «볼 수 있는 업무인가» · Q Task 메뉴 권한 · 워크스페이스는 보지 않는다 — 부르는 문이 본다(`loadTaskOrFail`→`canAccessTask`; AI 도구는 `assertMenu(qtask,write)`). 화면 라우트 /complete·/submit-review 는 메뉴 권한을 보지 않는다.
- 화면 빠른 처리 판정은 `popoutQuickAction.quickActionFor`: 담당자 아님 none → 미확인 받은 요청 `ack` 먼저(완료 못 함) → reviewing 표시만 → 컨펌자 0 `complete` → 컨펌자 있고 {not_started, waiting, in_progress, revision_requested} `submit` → 나머지(승인완료·보류) none. (컨펌자 0 보류·외부컨펌은 `complete` 로 나오나 보류는 서버가 거절.)
- D74: 확인 요청은 누르면 바로 보낸다. **컨펌자에 고객이 있으면** 확인창(D4 외부 발송은 확인을 받는다).
- 완료 되돌리기 `revertStatus`: 직전 상태로 · 진행률 0 으로 · 알림은 이미 나간 뒤.
- 요청자가 고객이면 완료 알림도 고객에게 간다(화면 체크는 지금 묻지 않고 보낸다).
- 위젯 «오늘 업무» 에는 담당자가 나인 것 말고 «내가 지금 할 컨펌»·미확인 요청도 섞인다. 보안등급이 일반이 아니면 제목이 가려진다.
- iOS: 위젯 안 버튼은 iOS 17+ `Button(intent:)`(App Intents, 확장 프로세스에서 실행, 끝나면 시스템이 타임라인을 다시 읽음). 16 은 못 한다. 위젯은 확인창·입력을 못 띄운다.
- 이 서버에서 Swift 컴파일 불가 — Codemagic 이 첫 컴파일.

## 2-1. 초안 ([Opus]) — 아래 2-2 판정이 우선
1. **열쇠** — `widget_tokens.can_act`(기본 0). 새 앱만 발급 때 `act:true` 를 보내고(플러그인이 `getCapabilities` 로 답할 때만) 서버가 1 로 발급. 옛 열쇠는 403 `widget_read_only`. 접두어·summary 는 그대로.
2. **문** `POST /api/widget/tasks/:id/check` {expect:'complete'|'submit'} — 상태를 받지 않는다. 서버가 판정을 다시 해 `expect` 와 다르면 409(목록이 낡음 — 완료인 줄 알고 눌렀는데 확인 요청이 나가는 일 방지). 열쇠의 워크스페이스 업무만 · `canAccessTask` · qtask 쓰기 · 보안 업무 거절 · 없거나 못 보면 404. 실행은 `task_actions.complete`/`submitReview`. 열쇠당 분 10회.
3. **판정** `services/widgetTaskAction.js` — `quickActionFor` 서버 미러(공유 픽스처 가드), 위젯이 더 좁다: 고객 컨펌자면 none, 보안 업무 none, 미확인 요청 none, 승인완료(최종 완료)는 ?
4. **요약** — item 에 `action: 'complete'|'submit'|null` 추가(옛 앱은 모르는 칸을 무시). 열쇠 can_act=0 이면 null.
5. **화면** iOS 17+ 중간·크게 위젯의 오늘 업무 행 앞 점 → 동그라미 버튼(완료)/확인 요청 아이콘. action null 이면 지금처럼 점(누르면 앱). 잠금 화면 위젯에는 없음. intent 는 `authenticationPolicy = .requiresAuthentication`.
6. **잘못 누름** — 되돌리기 문을 열지, 앱에서 되돌리기로 둘지?

## 2-2. 판정 — [Fable] 2026-12-31 DESIGN-FIX (재판정 없이 구현, 완료 검증 때 함께)
- 열쇠: 같은 `widget` 열쇠 + `can_act`(기본 0) · 동의 스위치 없음 · 서버 끄는 스위치 `WIDGET_ACT_ENABLED` · 문은 `POST /tasks/:id/check {expect}` 하나.
- **Q Task 메뉴 권한은 보지 않는다** — 화면 `/complete`·`/submit-review` 와 같은 선(본인이 누르는 화면이다).
- 판정은 한 곳, 화면보다 좁게만. null: 담당자 아님 · 미확인 요청 · 확인 중/승인완료/보류/외부컨펌/닫힘 · 보안 업무 · 고객 컨펌자 · 완료인데 요청자가 밖의 사람.
- 승인완료 «최종 완료»·«요청 확인» 은 위젯에 없음(써 본 뒤 Irene 이 정함) · 되돌리기 문 없음(10분간 결과 한 줄 → 앱) · 한 번 누르면 바로.
- 응답: 404 없음·못 봄·다른 워크스페이스 / 409 stale / 403 widget_read_only / 401.
- 필수: 업무별 잠금 안 재판정 · 행동 계층만 · 감사(제목 없음) · 가드 2 · 앱 업데이트 직후 열쇠 재발급(24시간 기다리지 않음) · intent `requiresAuthentication`·`isDiscoverable=false` · POST 다시 안 보냄 · 단추와 링크는 형제 · 결과를 조용히 삼키지 않음 · 문구 ko/en.

## 2-3. 구현 ([Opus] 2026-12-31)
- 서버 `services/widgetTaskAction.js` · `widgetTaskActionRule.js` · `routes/widget.js` · `migrate-widget-token-act.js` · 가드 `widgetaction`(조합 12,672개 대조).
- 판정보다 더 좁힌 것: «밖의 사람» 을 완료의 요청자뿐 아니라 **확인 요청의 요청자·컨펌자·이어지는 업무 담당자**에도 건다 — 셋 다 알림을 받는다(`submitForReview` 요청자 알림 · 바통 알림).
- `WIDGET_ACT_ENABLED` 는 **기본 켜짐**(`0` 이면 끔) — 새 앱이 나가기 전에는 can_act 열쇠가 0개라 문이 사실상 닫혀 있다.
- 앱 `TaskCheckIntent.swift` · `WidgetStore.check/notice` · `PlanQWidget.swift TaskList/NoticeRow` · `WidgetBridgePlugin.getCapabilities` · `nativeWidget.ts`.
- 단추가 보이면 오늘 업무는 4줄 → 3줄(누를 자리 30pt). 30분 넘은 저장본에서는 단추를 숨긴다.
- 반복 업무는 이 회차만 완료된다. 메뉴 권한이 꺼진 멤버도 자기 담당 업무는 누를 수 있다(화면과 같음).
- 화면(`/submit-review`)과 위젯을 같은 순간에 누르는 겹침은 막지 않는다 — 잠금은 위젯 문에만 있다(화면끼리 겹침도 전부터 같음).
- **[Fable] 완료 검증 1차 FAIL → 고침**: 잠금이 연결 하나를 쥔 채 일은 다른 연결로 해서, 서로 다른 업무 20건 이상이 같은 순간에 눌리면 풀(20)이 다 차 서버 전체가 60초 멈췄다(24건 동시 60.5초 실측).
  → 프로세스당 동시에 쥐는 잠금 3개(차례를 기다릴 땐 연결을 쥐지 않음 · 줄 60 넘으면 503) · 같은 업무 겹침은 `GET_LOCK(…,0)` 즉시 409. 회귀 «24건 동시».
- **반영 순서: 서버 배포 → 새 TestFlight 빌드.** 도움말(폰 위젯 글)은 새 앱이 나갈 때 같이 고친다.
