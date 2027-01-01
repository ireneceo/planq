# 앱 아이콘 숫자 — 앱이 꺼져 있어도 맞추기 (fb#484 남은 부분) 설계

> 상태: 1단계(서버·아이폰) 구현 2027-01-02 방 e8e32b5c · 2단계(안드로이드) 구현 전 (설계 방 a984718c · 2026-12-31 · [Fable] DESIGN: READY-WITH-FIXES · 사실 조사 [Opus])
> 순서: ① 설계(끝) → ② 서버·아이폰(DB 칸 2개 + 외부 발송 — 구현 뒤 `/fable-검증`) → ③ 안드로이드(다음 앱 빌드). 아래 «1단계»=②, «2단계»=③.
> 운영 규모(12-31 읽기): 살아 있는 앱 구독 아이폰·아이패드 6 · 안드로이드 11, 사용자 13명(워크스페이스 2곳 이상 4명).
>
> [Opus] 맞춘 것 하나 — `inviteNotify`·`attendanceArrival` 의 `touchUser` 한 줄은 단계 목록에 «2단계» 로 적혔지만 §3 대로 ② 에서 넣는다(아이폰 숫자에도 필요).

Fable 설계 판정 2026-12-31. 코드만 읽고 판정했다(빌드·실행·DB 쓰기 없음).

## 0. 넘겨받은 사실에서 고친 것

| # | 넘겨받은 내용 | 고침 |
|---|---|---|
| 1 | 화면 기준은 «지금 워크스페이스» | 화면 기준은 **그 기기가 보는 워크스페이스**다(`localStorage pq_device_ws:<계정>`, 12-24 기기별 워크스페이스). 서버에는 이 값이 없다(`push_subscriptions.business_id` 는 09-11 부터 일부러 비움). 그래서 공식을 옮기는 것만으로는 안 맞고, **기기가 보는 곳을 서버에 알려야** 한다(§2). |
| 4 | 안드로이드 tag | 서버가 tag 를 늘 채우므로 시스템이 그린 알림은 `(tag, id=0)` 이다. 받는 코드는 `cancel(tag, id)` 로 지운다. |
| 5 | iOS 백그라운드 모드 | `Info.plist` `UIBackgroundModes` 는 `fetch` 하나뿐이다. 이 설계는 background 종류 푸시를 쓰지 않으므로 **iOS 앱 빌드가 필요 없다**. |
| — | 추가 | `notify()` 는 `sendPushToUser` 에 category 를 넘기지 않는다(보통 푸시의 PushLog category 는 NULL). 새 category 로 깨끗이 갈린다. |
| — | 추가 | `inbox:refresh` 를 쏘는 곳은 64줄·30파일이고 방 종류가 섞여 있다(business·project·conv·user). 부르는 곳을 하나씩 고치는 방식은 쓰지 않는다(§3). |
| — | 추가 | 여러 계정 기기는 지금도 «푸시를 받은 계정 기준 + 나머지 종 안읽음» 이라, 앱이 세는 «켜져 있는 계정 기준 + 나머지» 와 다르다. §2 에서 같이 맞춘다. |

## 1. 공식 한 곳 — `dev-backend/services/appBadge.js` (새 파일)

정본은 화면이다(`MainLayout` → `useGlobalBadge`, 2026-09-15 결정). 숫자의 뜻은 바꾸지 않는다.

```
기기 숫자 = 확인 필요 total(켜진 계정 X, 그 기기가 보는 워크스페이스 W)   ← 안 읽은 채팅방 수 포함
          + X 의 «W 가 아닌» 워크스페이스들의 안 읽은 채팅 메시지 수
          + 그 기기의 다른 계정들 종 안읽음(accountUnread.unreadFor)
```

함수:
- `accountBadge(userId, viewBusinessId)` → `{ n, ws }`
  - W = `viewBusinessId` 에 들어갈 수 있으면 그 값, 아니면 `pickActiveBusinessId(user.active_business_id, 들어갈 수 있는 곳)`. 워크스페이스가 없으면 todo 0.
  - todo = `routes/dashboard.computeTodo(user, W).total` 을 **직접 부른다**. `notify()` 의 localhost 호출과 임시 토큰 발급은 지운다.
  - 다른 워크스페이스 채팅 = 아래 `unreadByBusiness(userId)` 에서 W 를 뺀 합.
- `deviceBadge(endpoint, fallbackUserId)` → `{ n, row }`
  - 그 endpoint 의 살아 있는 행들 중 `view_business_id` 가 있는 행의 계정이 X. 없으면 `fallbackUserId` 의 행, W 는 정본.
  - n = `accountBadge(X, X행.view_business_id).n` + 나머지 계정 `unreadFor` 합.
- `services/chatUnreadTotals.js` `unreadByBusiness(userId)` (새 파일) — `routes/conversations.js` `/me/unread-total-all` 의 본문(INNER JOIN, 고객이면 `client:true`, `unreadSql`)을 **그대로 옮기고** 라우트는 이것을 부른다. 술어는 한 벌만 남긴다.
- **지울 것**: `services/chatBadge.js`(부르는 곳은 notify 하나, LEFT JOIN 이라 술어가 다름) · `notify()` 의 badge 계산 블록 · `push_service` 의 `payload.badge + extra` 덧셈.
- `notify()` 는 `sendPushToUser(userId, payload, { withBadge: true })` 만 넘긴다. `push_service` 가 구독 행마다 `deviceBadge(s.endpoint, userId)` 를 불러 채운다(한 발송 안에서는 endpoint 별로 한 번만).
  - 전체 1.5초 제한. 넘거나 실패하면 **badge 를 싣지 않는다**. 지금의 «채팅만 넣기» 대체값은 틀린 숫자라 없앤다.
  - webpush 도 같은 함수를 쓴다(W 는 정본으로 — 브라우저는 보는 곳을 알리지 않는다. 알고 두는 한계).
- `.claude/rules/badges.md` 를 같은 커밋에서 고친다: «안읽음을 세는 5곳» 목록, «푸시 배지도 같은 공식» 줄.

## 2. 기기가 보는 곳 알리기 (JS 만 — 앱은 운영 웹을 열므로 앱 빌드 없음)

- DB: `push_subscriptions.view_business_id INT NULL` — 뜻은 «이 기기가 마지막으로 알려 온 (계정, 워크스페이스)». 추측해서 쓰지 않는다.
- `PUT /api/push/native-scope { kind, device_token, view_business_id }` (authenticateToken)
  - 본인 행(`user_id = 나`, `endpoint = kind:token`, 미만료)만 고친다. 행이 없으면 `{ updated: 0 }`.
  - 워크스페이스에 못 들어가면 NULL 로 저장한다.
  - 같은 endpoint 의 **다른 계정 행은 `view_business_id = NULL`** 로 둔다. 그래서 값이 있는 행이 곧 «그 기기에서 켜져 있는 계정» 이다.
  - `subscribe-native` 도 같은 칸을 받는다(첫 등록).
- 화면: `nativePush.ts` 에 `reportNativeScope(businessId)` 를 만든다. `MainLayout` 에서 `isNativeApp()` 일 때 `[user?.id, user?.business_id]` 가 바뀌면 부른다(`nativePushTarget()` 이 없으면 건너뜀). `registerNative` 의 subscribe 본문에도 넣는다.

## 3. 무엇이 계산을 부르나 — `services/badgeSync.js` (새 파일)

부르는 곳 64줄을 고치지 않는다. **`server.js` 에서 io 를 만든 직후 한 곳**에서 건다(socket.io 4.8.3, 어댑터 2.5.9 — `io.to(...).emit` 은 전부 `adapter.broadcast(packet, opts)` 를 지난다):

```js
const ad = io.of('/').adapter; const orig = ad.broadcast.bind(ad);
ad.broadcast = (packet, opts) => { try { require('./services/badgeSync').onBroadcast(packet, opts); } catch {} return orig(packet, opts); };
```

`onBroadcast` 는 가볍게만 한다(DB 조회 없음, 표시만 함):
- 이벤트 이름(`packet.data[0]`)이 `notification:read` · `notification:read-all` · `notification:refresh` · `conversation:self-read` · `inbox:refresh` 일 때만 본다.
- 방이 `user:<id>` 면 그 사람을 표시한다.
- 방이 `business:<id>` 면 **네이티브 구독이 있는 사람 중 그 워크스페이스 소속**을 표시한다. 네이티브 사용자 목록과 소속은 메모리에 5분 캐시한다(`business_members` removed_at NULL ∪ `clients` active).
- `project:` · `conv:` 방은 보지 않는다. 그런 곳은 대부분 business 방에도 같이 쏘고, 빠진 것은 앱을 열 때 맞는다.
- 소켓 없이 `read_at` 을 쓰는 두 곳(`services/inviteNotify` · `attendanceArrival`)은 쓴 직후 `badgeSync.touchUser(userId)` 한 줄을 넣는다.
- 새 cron·주기 재계산은 만들지 않는다.

## 4. 보내는 조건 · 마지막 숫자 기억 · 묶기 · 상한

- DB: `push_subscriptions.last_badge INT NULL` — 그 기기 아이콘이 보일 수 있는 **위쪽 값**. 같은 endpoint 의 살아 있는 행 전부에 같은 값을 쓴다. 메모리가 아니라 DB 에 두는 까닭은 재시작에도 남고 검증에서 읽을 수 있어서다.
- `notify` 등 보통 푸시가 apns 에 badge 를 실어 성공하면 `last_badge = 보낸 값`.
- 표시된 사람은 **첫 신호 15초 뒤 한 번** 계산한다(그 사이 신호는 합침, 시간은 늘어나지 않음). 그 사람의 살아 있는 **apns** endpoint 마다 `deviceBadge` → n:

| 조건 | 동작 |
|---|---|
| `last_badge` 가 NULL 이거나 n < last_badge | 조용한 숫자 푸시를 보내고 `last_badge = n` |
| n > last_badge | **보내지 않고** `last_badge = n` 만 적는다(올리는 것은 보통 푸시의 몫. 앱이 열려 스스로 올렸을 수 있으니 위쪽 값만 따라감) |
| n = last_badge | 아무것도 안 함 |

- 이 규칙에서 생기는 일 하나: 앱이 스스로 올린 적이 없는데 위쪽 값만 올라가 있었으면, PC 에서 처리한 순간 아이콘이 소리 없이 «조금 오를» 수 있다. 참값으로 맞는 것이고 사용자가 일하는 순간에만 일어나므로 받아들인다.
- 상한: 기기당 60초에 1번(걸리면 60초 되는 때에 한 번 다시 계산), 기기당 24시간 60번(PushLog `category='badge_sync'` · `status='sent'` 로 셈). 넘으면 `skipped / rate_limit` 한 줄만 남긴다.
- 실패한 것은 다시 보내지 않는다(`sendApns` 의 일시 실패 1회 재시도만). 다음 신호나 앱 열기가 맞춘다.
- 예상량: 운영 기준 하루 수십 건(apns 6대).

## 5. iOS payload · 헤더 (`apns_sender`)

`sendApns(token, { silentBadge: true, badge: n })`. 요청을 만드는 부분은 순수 함수 `buildApnsRequest(payload)` 로 떼어 검사할 수 있게 한다.

- 본문: 정확히 `{"aps":{"badge":n}}`. alert·sound·content-available·thread-id·link 를 넣지 않는다. n = 0 도 그대로 보낸다.
- 헤더: `apns-push-type: alert`(애플 정의상 badge 만 있어도 alert 종류) · `apns-priority: 5` · `apns-collapse-id: badge-sync` · `apns-expiration: 지금 + 86400` · `apns-topic` 그대로.
- background 종류를 쓰지 않는다(강제 종료한 앱에 안 가고, 시스템이 횟수를 줄이고, 앱 코드가 필요하다).
- 앱이 앞에 있을 때 받아도 글이 없어 배너가 안 뜨고 숫자만 같은 값으로 놓인다. JS 듣는 곳은 지금처럼 아무것도 하지 않는다.

## 6. 범위에서 빼는 것 · 다른 규칙과의 관계

- **webpush 는 조용한 동기화에서 뺀다.** 브라우저 푸시는 «보이는 알림» 이 전제다(안 띄우면 브라우저가 대신 띄우거나 벌점). 데스크탑 앱은 소켓으로 이미 맞는다.
- **근무시간·알림 설정·대화방 끄기를 거치지 않는다.** 소리도 글도 없고, 쉬는 시간에 숫자를 올리지 않는다(§4). 끈 대화방은 공식에서 이미 빠진다.
- **PushLog**: 모든 시도는 `category='badge_sync'` · `payload_title=NULL`. 구독이 없으면 기록하지 않는다(13명 × 신호마다 skipped 가 쌓이지 않게). `sendPushToUser` 를 지나지 않고 `badgeSync` 가 직접 `sendApns` 와 로그를 부른다.
- **pushHealth**: 410 은 그 행을 지운다(지금과 같음). 그 밖의 실패는 `failed` 로 남기고 `afterPermanentFailure` 를 그대로 부른다(같은 기기 건강 신호).
- 스테이징(`outboundDisabled()`)이면 맨 앞에서 끝낸다.
- **끄는 스위치**: `PUSH_BADGE_SYNC=0` 이면 조용한 발송(iOS 숫자, 안드로이드 지우기)만 끈다. 기본은 켜짐. 공식 통일(§1·§2)은 스위치와 무관하다.

## 7. 안드로이드 (다음 앱 빌드 — 2단계)

삼성은 숫자가 아니라 **알림창에 남은 알림 수**를 그린다. 그래서 숫자를 보내지 않고 **읽은 알림만 지운다**.

- **보내는 대상**: `push_subscriptions.app_caps VARCHAR(60) NULL` 에 `tray_clear` 가 있는 fcm 행만.
  - JS 가 `App.getInfo().build`(versionCode) ≥ 새 빌드 번호일 때 `subscribe-native` 에 `caps:['tray_clear']` 를 싣는다(@capacitor/app 설치 여부는 구현 때 확인).
  - 옛 앱에는 보내지 않는다. 옛 앱은 지울 코드가 없어 헛되이 깨우기만 한다(플러그인이 JS no-op 으로 넘기거나 `lastMessage` 에 쌓음).
- **때**: §3 과 같은 신호·같은 15초 묶음. 추가 조건은 그 사람에게 **마지막 발송 뒤 새로 읽힌 알림 행**이 있을 때만(사람별 마지막 시각은 메모리, 재시작하면 한 번 더 보낼 뿐).
- **무엇을 지우나**: 판정은 `notificationTray.clearableTitles` 하나를 쓴다(새 술어 없음).
  - 후보 = 최근 24시간에 읽힌 본인 알림 행의 제목(서로 다른 것 최대 20개, 최근순).
  - `clearableTitles` 로 «그 제목의 행이 전부 읽힘» 인 것만 남긴다. 안 읽은 것은 지우지 않는다.
  - 혼자 쓰는 기기면 제목 그대로, 다른 계정이 있는 기기면 `[이름] 제목` · `[이메일] 제목` 두 꼴만 보낸다.
  - 매번 «지금 지워도 되는 전체» 를 보내므로 한 통이 사라져도 다음 것이 메운다.
- **형식** (`fcm_sender` 에 `sendFcmData`): `notification` 블록 없음. `data: { t:'tray_clear', titles:'<JSON 배열 문자열>', at:'<서버 ms>' }`. 합이 3KB 를 넘으면 뒤에서 자른다. `android: { priority:'normal', ttl:'86400s', collapse_key:'tray_clear' }`.
  - normal 인 까닭: 화면에 안 띄우는 high 는 강등·벌점 대상이다. 늦게 와도 되는 정리다.
- **받는 쪽**:
  - `app.planq.PlanqMessagingService extends com.capacitorjs.plugins.pushnotifications.MessagingService`.
  - Manifest 에 이 서비스를 `MESSAGING_EVENT` 로 등록하고, 플러그인 서비스는 `tools:node="remove"` 로 뺀다(받는 서비스가 둘이 되지 않게).
  - `onMessageReceived`: `data.t == "tray_clear"` 면 직접 처리하고 **super 를 부르지 않는다**(JS·`lastMessage` 로 안 넘김). 그 밖은 `super` 그대로.
  - 처리: `getActiveNotifications()` 를 돌며 `EXTRA_TITLE` 이 titles 에 **정확히 같고** `postTime < at − 10초` 인 것만 `cancel(tag, id)`. `cancelAll` 은 쓰지 않는다.
  - 시각 조건은 계산 뒤에 도착한 같은 제목의 새 알림을 지우지 않기 위한 것이다(같은 tag 의 새 푸시는 postTime 이 새로 찍혀 보호된다).
  - `onNewToken` 은 부모 그대로.
- **알고 두는 한계**: 사용자가 «강제 중지» 한 앱은 못 받는다. 절전 중에는 늦는다. 읽기 전에 폰에 늦게 도착한 알림은 남는다(앱을 열면 지워짐). 기기 시계가 10초 넘게 느리면 보호가 약해진다.
- iOS 알림센터의 읽은 항목 지우기는 이번 범위가 아니다(앱을 열 때 `syncTray` 가 함).

## 8. 검증

**기계 검사** — `dev-backend/scripts/checks/badge-sync.js`, 시험 계정 owner(ws 6·7), 실 HTTP 3003. dev 에 네이티브 구독이 없으므로 시험용 apns 행 1개(가짜 토큰)를 만들고 끝에 지운다. 발송기는 `badgeSync._setSender` 로 가짜를 꽂는다(외부 발송 0). 묶는 시간은 시험용으로 줄인다.

1. 공식: `deviceBadge` = `GET /api/dashboard/todo?business_id=W` 의 total + (`unread-total-all` total − by_business[W]). W = 6 과 7 둘 다.
2. 대조군: ws 7 에 안 읽은 메시지 1통 → W=6 기준 +1(메시지 수), W=7 기준은 방 수만큼.
3. `native-scope`: 저장 → 다시 읽기 일치 · 못 들어가는 ws 는 NULL · 남의 행은 못 고침 · 같은 endpoint 의 다른 계정 행이 NULL 이 됨.
4. 흐름: `last_badge = 큰 값` → 실제 `PATCH /notifications/:id/read`와 채팅 read → 가짜 발송기 1회 · 본문이 정확히 `{"aps":{"badge":n}}` · 헤더 4개 · PushLog `badge_sync/sent` · `last_badge = n`.
5. 같은 신호 다시 → 0회(같음). 올라가는 경우 → 0회 + 위쪽 값만 기록.
6. business 방 신호: member2 가 업무 처리 → owner 기기 재계산.
7. 60초·하루 상한 → `skipped`. `PUSH_BADGE_SYNC=0` → 0회. `PLANQ_OUTBOUND_DISABLED=1` → 0회.
8. **양성 대조군**: 어댑터 훅을 끈 채(시험 전용 플래그) 4번을 돌리면 빨강이어야 한다.
9. 보통 푸시 회귀: `notify` 푸시 payload 의 badge = `deviceBadge` 값이고 `last_badge` 가 갱신됨. `/me/unread-total-all` 응답이 옮기기 전과 같음(같은 계정으로 전후 비교).
10. 안드로이드(2단계): `tray_clear` 는 caps 있는 행에만 감 · 안 읽은 행이 남은 제목은 목록에 없음 · 다른 계정 기기는 접두 두 꼴만 · 3KB 자르기.

**그 밖에**: `--suite inboxcount,traysync` · `guard-invariants` · `health-check`. DB 칸 추가와 외부 발송이 있으므로 구현 뒤 `/fable-검증` 대상이다(멱등 마이그레이션, 모델과 `db-schema.md` 같이 고침).

**실기기에서만 확인되는 것** — 운영 배포 뒤 «확인할 곳» 에 폰에서 볼 것으로 적는다(할 일 카드로 올리지 않음):
- 아이폰·아이패드: 앱이 뒤에 있을 때 PC 에서 읽으면 1~2분 안에 숫자가 내려가는지.
- **강제 종료한 앱**에서도 내려가는지(공식 문장 없음. 안 되면 한계로 기록하고 끝).
- 숫자가 0 이 될 때 알림센터의 안 읽은 알림까지 지워지는지. 지워지면 Irene 결정 1건: «종에 안 읽은 알림이 남아 있으면 0 은 보내지 않는다» 한 줄 조건을 넣을지.
- 다른 워크스페이스를 보는 폰, 두 계정이 든 폰에서 앱 안 숫자와 같은지.
- 2단계: 갤럭시에서 읽은 알림만 사라지고 안 읽은 것은 남는지, 앱을 최근 목록에서 밀어낸 뒤에도 되는지.

## 9. 하지 말 것

- 숫자의 뜻(확인 필요 + 다른 워크스페이스 채팅 + 다른 계정)을 바꾸거나, 서버에서 «알림 수» 로 대신 세지 않는다.
- `inbox:refresh` 를 쏘는 64곳을 고치지 않는다. 어댑터 훅 안에서 DB 를 읽거나 예외를 밖으로 내지 않는다.
- background(content-available) 푸시 · iOS 앱 코드 수정 · webpush 조용한 푸시 · 새 cron · 재시도 큐를 만들지 않는다.
- 조용한 푸시로 숫자를 올리지 않는다(§4 표 그대로). 근무시간 판정을 여기에 끼우지 않는다.
- 안드로이드에서 `cancelAll` · `removeAllDelivered` · 제목 부분 일치를 쓰지 않는다. 옛 앱(caps 없음)에 data 메시지를 보내지 않는다. high 우선순위를 쓰지 않는다.
- `push_subscriptions.business_id`(옛 칸)를 다시 쓰지 않는다. `view_business_id` 를 서버가 추측해 채우지 않는다.
- `notify()` 에서 푸시 제목만 따로 바꾸지 않는다(제목 일치에 기댄다 — 기존 규칙).
- 운영 배포는 이 일에서 하지 않는다.

## 구현 단계

### 1단계 — 서버 · iOS (앱 빌드 없음)
1. 마이그레이션(멱등)과 모델: `push_subscriptions.view_business_id INT NULL` · `last_badge INT NULL`. `db-schema.md` 갱신.
2. `services/chatUnreadTotals.js` 로 `/me/unread-total-all` 본문을 옮기고 라우트가 이것을 부르게 한다.
3. `services/appBadge.js`(`accountBadge` · `deviceBadge`). `services/chatBadge.js` 삭제.
4. `routes/notifications.js` `notify()`: badge 계산 블록을 지우고 `{ withBadge: true }` 를 넘긴다. `push_service`: 행별 `deviceBadge`(1.5초 제한, 실패하면 badge 없음), `+extra` 덧셈 삭제, apns 성공 시 `last_badge` 기록.
5. `routes/push.js`: `PUT /native-scope`, `subscribe-native` 가 `view_business_id` 를 받게 한다.
6. 화면: `nativePush.reportNativeScope`, `MainLayout` 효과, `registerNative` 본문.
7. `apns_sender`: `buildApnsRequest` 분리와 `silentBadge` 분기.
8. `services/badgeSync.js`(`onBroadcast` · `touchUser` · 15초 묶음 · §4 표 · 상한 · PushLog · 스위치 · `_setSender`). `server.js` 어댑터 훅 한 곳.
9. `scripts/checks/badge-sync.js`(§8 의 1~9)와 기존 suite 재실행. `badges.md` · `ops-backend.md` 에 규칙 반영.
10. `/fable-검증` → 보고 «확인할 곳» 에 실기기 항목(§8).

### 2단계 — 안드로이드 (다음 앱 빌드에 묶음)
1. 마이그레이션: `push_subscriptions.app_caps VARCHAR(60) NULL`. `subscribe-native` 가 `caps` 를 받는다.
2. 앱: `PlanqMessagingService.java`, Manifest(서비스 등록 + 플러그인 서비스 `tools:node="remove"`), `versionCode` 올림.
3. 화면: 빌드 번호 판정으로 `caps:['tray_clear']` 를 보낸다.
4. 서버: `fcm_sender.sendFcmData`, `badgeSync` 의 fcm 갈래(후보 → `clearableTitles` → 접두 꼴 → 3KB), `inviteNotify` · `attendanceArrival` 에 `touchUser` 한 줄씩.
5. 검사 §8-10 추가 → 새 앱 설치 기기에서 실기기 확인 → `native-app.md` · `badges.md` «휴대폰 알림창» 절 갱신.
