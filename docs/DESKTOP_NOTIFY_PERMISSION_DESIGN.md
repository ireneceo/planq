# 데스크탑 앱 OS 알림 허락 — 스스로 묻기 · 꺼짐 띠 · 시험 알림 (2026-12-21)

> Irene 12-21 02:42: «맥 앱 알림이 맥 기본 알림에 안 뜸 … 다른 앱은 자동으로 다 되는데 사용자가 시스템 설정을 찾아가게 하면 안 된다. 설정을 하게 안내해야 한다.»
> 관련: `docs/DESKTOP_APP_DESIGN.md` §3-5(알림 경로) · `docs/MAC_APP_SWITCH_DESIGN.md`(D68 PWA·맥 앱 알림 한 곳) · 규칙 `.claude/rules/desktop-app.md`.

## 1. 원인 (코드·Electron 원본으로 확인 — 실기기 확인 못 함)
| # | 사실 | 근거 |
|---|---|---|
| 1 | 맥 Electron 44 는 UNUserNotificationCenter 를 쓴다. **허락 요청(requestAuthorization)은 «알림 발신기(presenter)를 처음 만들 때» 한 번** — 즉 첫 `new Notification`/`show()` 때. | electron `notification_presenter_mac.mm` 생성자 · `cocoa_notification.mm` |
| 2 | 우리 앱은 «창을 안 보고 있을 때 온 알림» 에서만 `Notification` 을 만든다(`NotificationToaster` → `planq:notify`). 그래서 **허락 창이 로그인 직후가 아니라 한참 뒤, 사용자가 다른 앱을 보고 있을 때** 배너 모양으로 뜨고 쉽게 지나간다. | `NotificationToaster.tsx` 220 줄 |
| 3 | 허락 전(미정)·거부 상태에서 `addNotificationRequest` 가 실패하면 Electron 은 `failed` 이벤트만 낸다. **우리 main 은 `failed` 를 듣지 않아** 실패가 어디에도 안 남는다 — 앱도 사용자도 «꺼짐» 을 모른다. | `desktop/src/main.js` notify() |
| 4 | Electron 에는 맥 알림 허락 상태를 **묻는 API 가 없다**(Notification·systemPreferences·app 모두). 알 수 있는 신호는 실제로 보낸 알림의 `show`(성공)·`failed`(실패) 뿐. | electron docs/api/notification.md · system-preferences.md |
| 5 | 웹 → 앱 판정(`isDesktopApp`)·메인 창 단일 발신·숨김 창 소켓(`backgroundThrottling:false`)은 정상. 랜딩으로 열리던 문제(1.2.1 고침)는 로그인 전이라 알림과 무관. | 코드 |
| 6 | 서명된 빌드(Codemagic #6, Developer ID + 공증)라 «무서명이면 항상 failed» 조건은 아님. | `codemagic.yaml` desktop-mac `PLANQ_MAC_SIGN=1` |

→ 결론: **허락을 묻는 시점이 늦고, 허락이 안 된 실패를 아무도 모른다.** 사용자가 시스템 설정을 찾아가야만 고쳐지는 구조였다.

## 2. 설계 (Fable design 1회 — DESIGN-CHANGE 6건 반영, 2026-12-21)
### 2-1. 상태 — main 이 하나만 든다 (`desktop/src/notifyState.js`)
`userData/notify-state.json`(임시 파일 → rename 으로 한 번에) `{ state: unknown|on|off, asked, askedAt, at, reason, failStreak }`
- 알림마다 `show` 뒤 **2초 유예** 안에 `failed` 가 없으면 on, `failed` 면 off(F3 — 윈도우는 show 뒤 failed 가 올 수 있다). 8초 동안 둘 다 없으면 모름(안 적음).
- **켜짐 → 꺼짐은 실패 두 번 연속**(F5 — 일시 오류). 확인 전에서의 실패는 바로 off.
- 바뀌면 메인 창에만 `planq:notify-status`.

### 2-2. preload 표면 추가(선택 필드 — 옛 껍데기엔 없다 → 웹은 안 그린다)
`getNotifyStatus` · `requestNotifyPermission`(메인 창만 · 한 설치 한 번) · `sendTestNotify({title,body})`(메인 창만 · 3초 · 결과 on/off/unknown) · `openNotifySettings`(main 이 OS 판을 고름) · `onNotifyStatus`.

### 2-3. 첫 로그인 스스로 묻기 (요구 1 · F1)
- 웹 `DesktopNotifyPermission`: 로그인 + 앱 화면 + 메인 창 + `asked=false` → 1.5초 뒤 `requestNotifyPermission`.
- main: `asked` 적고 → `Notification.isSupported()`(글 없이 발신기 깨우기 시도) → 4초 뒤 첫 확인 알림(발신기가 그때야 생기는 Electron 이면 이것이 허락 창을 띄운다).
- 맥은 허락 창이 오른쪽 위 배너라 금방 지나간다 → 60초 동안 앱 안 카드 «화면 오른쪽 위 «PlanQ» 창에서 [허용]» (켜지면 바로 사라짐).

### 2-4. 확인 알림 규칙 하나 (F2)
꺼짐·확인 전(또는 켜짐인데 방금 1번 실패)인 동안: 앱 시작 · 메인 창 focus · 묻고 10분 동안 15초마다 — **45초에 한 번까지** 확인 알림
«PlanQ 알림이 켜져 있어요»(소리 없음). 첫 켜짐에서 멈춘다. 실패는 보이지 않고, 성공은 꺼짐→켜짐 한 번에 한 건만 보인다.

### 2-5. 꺼짐 띠 (요구 2)
`state==='off'` ∧ 묻고 60초 지남 ∧ 7일 안 닫음 → 오른쪽 위 띠(DesktopHandoffBand 와 같은 껍데기 `cornerBandShell`)
«맥(윈도우) 알림이 꺼져 있어 새 업무·멘션을 놓칠 수 있어요 [켜기] [×]». [켜기] → 맥 13+ `com.apple.Notifications-Settings.extension?id=kr.planq.desktop`
(열기 실패면 옛 알림 목록) · 옛 맥 `com.apple.preference.notifications` · 윈도우 `ms-settings:notifications`(앱별 주소 없음 → «목록에서 PlanQ 를 찾아»). 돌아와 focus → 2-4 확인 → 켜짐 → 띠 사라짐.

### 2-6. 설정 › 알림 (요구 3 · F4)
«이 컴퓨터 알림: 허용됨/꺼짐/확인 전» + [시험 알림 보내기]. 결과 문구는 전달을 약속하지 않는다 — «보냈어요. 안 보이면 방해 금지·집중 모드나 배너 설정을 확인»
· 막힘이면 «컴퓨터가 막았어요 → [컴퓨터 알림 설정 열기]». 윈도우는 show 를 믿을 수 없어 «허용됨» 대신 «확인 전»(꺼짐만 확실히 말한다).

### 2-7. PWA·데스크탑 앱 함께 (요구 5)
데스크탑 앱 안 웹은 웹 푸시·SW 를 끈다(기존). 같은 맥의 PWA·브라우저 쪽은 D68 [이 웹앱 알림 끄기] — 이번에 바꿀 것 없음.

### 2-8. 실기기에서만 잴 수 있는 것 (F6 — 확인 전)
맥: ① 첫 로그인에 허락 창이 뜨는가(isSupported 로? 첫 확인 알림으로?) ② 거부 때 failed 가 오는가 ③ 13+ 설정 주소가 PlanQ 칸을 여는가 ④ 앱을 보고 있을 때도 배너가 뜨는가.
윈도우: 전체 끔·앱만 끔·방해 금지에서 failed 가 오는가(안 오면 띠는 안 뜨고 설정 줄 «확인 전» + 시험·설정 열기만).

## 3. 바꾸지 않는 것
서버 발송 규칙·알림 종류·«보고 있으면 카드, 안 보면 OS 알림» 판정·60초 중복 막기 — 그대로.

## 4. 검증
- 껍데기 단위 시험 `desktop/test/notifyState.test.js`: 상태 전이(두 번 실패)·저장·자동 확인 45초·시험 메인 창만/3초 + 양성 대조 2.
- Electron 카나리 `--suite desktop` N1~N7: 스스로 묻기·두 번 실패·show 뒤 failed=off(양성 대조)·팝아웃 거절·띠 60초 전 없음/뒤 보임·창 복귀 확인으로 사라짐·설정 줄+시험 알림.
- 맥 실기기(허락 창이 실제로 뜨는지·거부 시 failed 가 오는지)는 서버에서 못 잰다 → Irene 맥 1.2.1 확인 카드 한 장(시작 화면·로그인 깜빡임과 함께).
