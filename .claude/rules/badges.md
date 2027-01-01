---
paths:
  - "dev-backend/routes/dashboard.js"
  - "dev-backend/services/todo/**"
  - "dev-backend/services/adminTodo.js"
  - "dev-frontend/src/components/Layout/**"
  - "dev-frontend/src/hooks/useInboxCount.ts"
  - "dev-frontend/src/pages/Todo/**"
  - "dev-frontend/src/pages/Dashboard/**"
  - "dev-frontend/src/pages/QTask/**"
  - "dev-frontend/src/services/**"
  - "dev-backend/services/notificationTray.js"
  - "dev-backend/services/appBadge.js"
  - "dev-backend/services/badgeSync.js"
  - "dev-backend/services/chatUnreadTotals.js"
  - "dev-backend/services/push_service.js"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# 숫자 배지 계약 — 확인 필요 = 메뉴 배지 합

## 숫자 배지 계약 — 확인 필요 = 메뉴 배지들의 **합** (2026-09-07 박제)

> Irene: *"나한테 업무요청 온게 이렇게 3가지인데 확인필요에 2개만 나와.
> 그리고 Q task 에 옆에 숫자알림 안떠. 3개 떠야지.
> 확인필요는 다른 메뉴들 알림합친 숫자가 되는 거잖아. 아니야?"*

사용자는 두 숫자를 **나란히 놓고 본다.** 어긋나면 어느 쪽이 틀렸는지 알 수 없어 둘 다 못 믿게 된다.

### 규칙
1. **메뉴 배지는 `GET /api/dashboard/todo` 가 만든 것만 쓴다.** 화면에서 따로 세지 않는다 —
   같은 값의 공식이 두 벌이면 이미 갈라져 있다(#297 과 같은 계열).
   응답 필드: `total`(확인 필요) ⊇ `taskCount` · `billCount` · (`mailReplyCount` 는 예외, 아래).
2. **부분집합 계약** — 모든 메뉴 배지는 `total` 의 부분집합이고, **그 합도** `total` 이하다.
   메뉴 배지에 세면서 `total` 에 안 세는 것을 만들지 마라. 그 순간 위 신고가 다시 온다.
   ★ **예외는 Q mail 이 아니라 Q Talk 다** (2026-09-15 정정). 오래 이 자리에 "예외는 Q mail 뿐" 이라고
   적혀 있었고 `dashboard.js` 주석도 "total 에 합산하지 않는다" 고 말했는데 **둘 다 거짓이었다** —
   `collectMails` 가 `type:'email'` 항목을 `all` 에 넣으므로 메일은 이미 `total` 안에 있다
   (운영 실측: total 10 = email 4 + task 3 + sale 3). 진짜 예외는 **Q Talk 안읽음**이다 —
   todo API 소속이 아니고 뜻도 다르다(확인필요 = 내가 처리할 일 / 안읽음 = 아직 안 읽은 것).
   신고 "12 인데 10" 은 **숫자가 아니라 이 차이**였다 — 업무 배지 합은 10 으로 정확했고
   남는 2 가 Q Talk 안읽음이었다.
   ★ **배지 모양·색을 임의로 바꾸지 마라** (2026-09-15). 이 차이를 "보이게" 하려고 안읽음 배지를
   회색→민트로 두 번 바꿨다가 전부 되돌렸다. **요청은 숫자를 맞추는 것이었다.**
   Irene: *"알림숫자 맞추라고 했더니 왜 바꿔? 색을?"* 표시를 바꾸는 것은 별도 요청이다.
   ★ **배지를 별도 쿼리로 다시 세지 마라.** `mailReplyCount` 가 같은 술어를 두 번째 쿼리로 세고 있었고
   그쪽엔 `COLLECT_LIMIT` 가 없어 답변필요 메일 120건을 넘는 순간 조용히 갈라졌다.
   지금은 전 배지가 `all.filter(type)` **한 공식**이다(memory `feedback_same_value_multiple_formulas`).
3. **한 업무 = 한 버킷.** 내가 pending 컨펌자이면서 동시에 요청자인 업무는 '확인 요청 받음' 으로만 센다.
   두 곳에서 세면 배지가 목록보다 커진다.
4. **새 항목 종류를 `collectTasks` 에 더하면 화면 라벨(`todo.verb.*`)을 ko/en 같이 만든다.**
   안 그러면 목록에 동사 키가 그대로 노출된다(상태값 규약과 같은 사고).
5. **배지와 목록은 같은 *범위*를 본다 (2026-09-10 추가).** `GET /api/dashboard/todo` 는
   `?business_id=` 를 **생략하면 소속 워크스페이스를 전부 합산**한다. 그래서 부르는 쪽이
   범위를 안 넘기면 숫자가 조용히 커진다 — 실제로 사이드바 배지(`useInboxCount`)만 범위를
   지켜 부르고 확인필요 목록·대시보드·Q Bill 은 무인자로 불러 **같은 화면에서 두 숫자가
   갈라져** 있었다. 워크스페이스가 하나면 두 모드가 같은 값이라 **보이지 않는다** —
   두 번째 워크스페이스를 만든 날 드러났다(Irene: *"절대 서로 데이터를 공유하는게 아닌데"*).
   → **범위의 정본은 현재 워크스페이스다.** 새로 부르는 곳은 `fetchTodo(bizId)` 로 부르고,
     화면 캐시 키의 축도 워크스페이스로 잡는다(축이 `'all'` 이면 전환 후 직전 것이 먼저 그려진다).
   → **수집기는 전부 `business_id` 를 WHERE 에 건다.** `collectSignatures` 는 인자를
     **받아놓고 안 써서** 범위를 줘도 샜고, 합산 모드에서는 항목 id 에 워크스페이스 축이 없어
     같은 행이 워크스페이스 수만큼 **중복 계수**됐다. 새 수집기를 더할 때 둘 다 확인한다.
6. 회귀는 `node scripts/e2e/run.js --suite inboxcount` 가 막는다 —
   서버 숫자 + **화면 배지 가시성** + 중복 계수 + 양성/음성 대조군.
   ★ 다만 이 카나리는 `?business_id=` 를 **붙여서만** 친다 — 무인자(합산) 모드는 계측 밖이다.

### 안내방 자동 글은 세지 않는다 (2026-12-21 · D70)
- 안읽음을 **세는** SQL 은 `utils/messageVisibility.unreadSql`(= countedSql + 안내방 자동 글 제외) — 방별·합계(`services/chatUnreadTotals` — 앱 아이콘 푸시 숫자도 이것을 부른다)·확인 필요 Q Talk.
  목록 **미리보기**는 countedSql 그대로(글은 보인다). 새로 안읽음을 세는 곳도 unreadSql 을 쓴다.
- 자동 글 = `AUTO_NOTICE_KINDS`(welcome·visibility_rules·tour_intro) + `meta.tour_tip`. 새 자동 안내 종류를 만들면 서버 목록과 화면 `utils/autoNotice.ts` 를 같이 고친다(소켓 «미리 +1» 거르기).
- 운영 실측(신고): 앱 아이콘 7 = 지금 워크스페이스 확인필요 1 + 다른 워크스페이스 안내방 자동 글 6통 — 아이콘의 «다른 워크스페이스 몫» 은 화면 어디에도 안 보이는 숫자라 이런 글이 끼면 설명이 안 된다.

### 답을 기다리는 문의 — 답하면 빠진다 (2026-12-30)
- `chat_open_inquiry` 는 «응대 중 ∧ 담당 나 ∧ **마지막 직원 답 뒤에 고객 글이 있음**» 일 때만. 날짜·긴급도는 그 고객 글 시각이다(문의가 열린 날이 아니다).
- 판정은 `services/convWaiting` 한 곳 — 왼쪽 «답할 문의 N» 도 같은 값(`care.waiting_since`)을 쓴다. 검사 `dev-backend/scripts/checks/care-waiting.js`.

### 확인 필요 탭은 메뉴 권한을 따른다 (2026-12-28)
- 메뉴가 «없음» 인 멤버에게는 그 메뉴의 빈 탭을 그리지 않는다 — `TodoPage` `TAB_MENU` 한 표(메일·영업·채팅·청구). 서버가 실제로 준 항목이 있으면 남긴다(숫자가 갈 곳을 잃지 않게). 새 탭을 더하면 이 표도. 검사 `--suite menuhide` ⑥~⑨.

### 2026-09-07 실사례
`collectTasks` 는 ①미확인 요청 ②수정 요청 ③내가 컨펌자 셋만 모으고
**'보낸 업무요청(내 요청이 컨펌 단계)' 수집기가 아예 없었다.** Q Task 우측 패널은 그것을 세고
사이드바는 안 세서 같은 화면에 3과 2가 동시에 떠 있었다. 그리고 Q Task 에는 배지 코드 자체가 없었다.

---

> **이어지는 업무 두 갈래 (2026-12-22, D75)** — `baton_ready`(내 차례) · `baton_next_waiting`(다음 사람이 기다림)은 `services/todo/batonBucket.js` 가 `collectTasks` 맨 끝에서 더한다. type `task` 라 total·Q task 배지·`get_attention_items` 가 저절로 같은 숫자다(따로 더하지 않는다). 이미 다른 버킷에 있는 업무는 새 줄 대신 그 줄 설명에 덧붙인다(한 업무 = 한 버킷). 고객에게는 만들지 않는다.

## 휴대폰 알림창 — 앱에서 읽은 알림은 거기서도 지운다 (2026-12-29 · fb#484)

> 고객: *"앱내부 알림 없을때, 스마트폰 아이콘에선 1개 알림표시되는 상황 입니다."*(갤럭시 폴드)

- **삼성은 아이콘 숫자를 «알림창에 남은 알림 수» 로 그린다** — `useGlobalBadge` 가 0 을 세워도 알림창에 남아 있으면 숫자가 남는다. 그래서 숫자가 아니라 알림창을 맞춘다.
- 지우는 문은 `nativePush.syncTray` 하나, 때는 `hooks/useTraySync`(앱을 열거나 돌아올 때 · 여기서 읽을 때 · 다른 기기에서 읽은 소켓). 판정은 서버 `services/notificationTray`(본인 행만 · 읽기만).
- **안 읽은 알림은 지우지 않는다.** 확인 필요 0 이어도 종에 안 읽은 것이 있으면 아이콘에 남는다(정상). 통째로 비우기(`removeAllDelivered`)를 쓰지 않는다.
- 앱이 꺼져 있는 동안 PC 에서 읽은 것 — 아이폰·아이패드는 아래 «폰 아이콘 숫자» 가 맞춘다. 안드로이드는 **폰에서 앱을 열 때** 맞는다(새 앱 빌드가 필요 — `docs/BADGE_SYNC_PUSH_DESIGN.md` 2단계).
- 푸시 제목과 알림 행 제목이 같다는 데 기댄다 — `notify()` 에서 푸시 제목만 따로 바꾸지 않는다. 회귀 `--suite traysync`.

## 폰 아이콘 숫자 — 서버도 화면과 같은 식 한 벌 (2027-01-02 · fb#484 · Fable 설계 `docs/BADGE_SYNC_PUSH_DESIGN.md`)
- 공식은 화면이 정본(`MainLayout` → `useGlobalBadge`)이고 서버 쪽은 **`services/appBadge` 하나**: 확인 필요(그 기기가 보는 워크스페이스) + 다른 워크스페이스 안 읽은 채팅 메시지 + 같은 기기 다른 계정의 종. 화면 식을 바꾸면 여기도 같이.
- «그 기기가 보는 워크스페이스» 는 앱이 알려 준 값(`push_subscriptions.view_business_id` · `PUT /api/push/native-scope`)이다. 서버가 추측해 채우지 않는다. 값이 있는 행 = 그 기기에서 켜져 있는 계정.
- 푸시를 보내는 쪽은 숫자를 직접 세지 않는다 — `sendPushToUser(..., { withBadge: true })`. 1.5초 안에 못 세면 숫자를 빼고 보낸다(틀린 숫자보다 낫다).
- 읽음·처리 뒤 맞추기는 `services/badgeSync` — 신호는 `server.js` 소켓 어댑터 **한 곳**. `inbox:refresh`·`notification:read` 를 쏘는 코드는 따로 할 일이 없다. **소켓 없이 `read_at` 을 쓰는 새 코드만** `badgeSync.touchUser(userId)` 를 부른다.
- 조용한 푸시는 **숫자를 내리기만** 한다(올리는 것은 보통 푸시). `last_badge` = 아이콘이 보일 수 있는 위쪽 값, NULL = 모름. 기기당 60초 1번·하루 60번.
- 브라우저(webpush)에는 보내지 않는다 · background 종류를 쓰지 않는다 · 끄기 `PUSH_BADGE_SYNC=0`.
- 회귀 `cd dev-backend && node scripts/checks/badge-sync.js`(시험 서버를 따로 띄우고 발송은 전부 가짜 · 신호를 끈 대조군 포함).
