---
paths:
  - "dev-frontend/ios/**"
  - "dev-frontend/android/**"
  - "dev-frontend/capacitor.config.ts"
  - "dev-frontend/src/components/NativeBridge.tsx"
  - "dev-frontend/src/stores/tabStore.ts"
  - "dev-frontend/public/**"
  - "scripts/cap-offline-fallback.js"
  - "scripts/*-beta-check.js"
  - "dev-frontend/src/services/nativePresence.ts"
  - "dev-frontend/src/services/nativeWidget.ts"
  - "dev-frontend/src/services/nativeRecKeep.ts"
  - "scripts/native-rec-keep-*.js"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# 네이티브 앱(Capacitor) — 딥링크·오프라인 화면

## 네이티브 앱은 **우리 JS 가 돌기 전에** 죽을 수 있다 (2026-09-14 박제)

> Irene: *"모바일에서 알림이오면 눌러서 갈 수가 없어 커넥션 문제라고 나와 모든 알림 다."*
> (아이폰 앱·안드로이드 앱 **양쪽**. 웹/PWA 는 이 경로를 안 타서 멀쩡했다.)

앱은 원격 껍데기(`server.url`)다. 그래서 **메인 프레임 로드가 실패하는 순간 우리 코드가 사라진다** —
Capacitor 가 `errorPath`(번들 안 로컬 파일)로 갈아끼우기 때문이다. 그 화면에서는 크래시 리포트도
안 올라오고 소켓도 없다. **앱 신고인데 서버 로그가 조용하면 이 계열을 먼저 의심한다.**

1. **딥링크는 문서를 다시 로드하지 않는다.** `NativeBridge.deepLinkNav` 는 SPA 이동을 2.4초 기다리고,
   그래도 못 가면 **한 번만** 절대 URL 로 간다. 앱이 뜨는 중에 메인 프레임을 다시 로드하면
   그 자체가 오프라인 화면으로 가는 길이다.
   - **상대경로로 이동하지 않는다** — 이미 오프라인 화면(로컬 스킴)에 있으면 자기 자신으로 돈다.
2. **이동을 조용히 버리지 않는다.** `tabStore` 미러 분기는 통로(`navigateDelegate`)가 없으면
   **보류했다가** `setTabNavigator` 가 붙을 때 보낸다(TTL 15초). 앱 콜드 스타트가 바로 그 순간이다.
3. **오프라인 화면에서 서버로 돌아갈 수 있어야 한다.** `location.reload()` 는 **로컬 파일을 다시 읽을
   뿐**이라 거기서 못 나온다. 절대 서버 URL 로 나가고, 연결 복귀·앱이 앞으로 나온 순간 자동 복귀한다
   (최소 간격 8초 — 서버가 죽어 있을 때 무한 로드 루프가 되지 않게).
   그 URL 은 **손으로 적지 않는다** — `node scripts/cap-offline-fallback.js` 가 플랫폼
   `capacitor.config.json` 의 `server.url` 에서 박고, `--check` 가 어긋나면 실패한다
   (`{ios,android}-beta-check.js` 에 물려 있다).
4. **앱 번들 안의 것은 웹 배포로 안 간다.** 위 3번은 새 앱 빌드(`npm run cap:beta` /
   `cap:beta:android`)가 있어야 사용자 폰에 도달한다. 1·2 만 웹 배포로 반영된다 —
   **보고할 때 이 구분을 적는다.**
5. **생성물이 소스보다 오래됐는지 본다.** 2026-09-14 실측 — iOS 생성물이 8/25 자라
   `presentationOptions` 가 빈 배열이었다. 그대로 아카이브하면 dev 서버를 가리키고
   8/27 에 고친 "포그라운드도 OS 배너" 가 되돌아간다. beta-check 가 경고한다.

회귀: `node scripts/e2e/run.js --suite pushdeeplink` — 콜드스타트 딥링크가 **문서 로드 없이** 닿는가 ·
폴백이 여전히 살아 있는가(양성 대조군) · 오프라인 화면이 서버로 나가는가 · 옛 `reload` 는 못 나간다(음성 대조군).

## 폰 브라우저 → 앱 «앱으로 보기» (2026-12-28 · D125)

- 보내는 쪽 `utils/mobileHandoff.ts`(판정·주소) + `components/Common/MobileAppOpenBand.tsx` · 받는 쪽 `services/nativeOpenLink.ts`(NativeBridge `appUrlOpen`) 한 쌍. 앱 화면 목록은 `desktopHandoff.isAppLinkPath` 하나.
- 같은 도메인의 https 링크를 눌러서는 아이폰이 앱을 열지 않는다 → `planq://open?url=…&u=…`, 안드로이드는 `intent://`(앱이 없으면 스토어). **자동으로 쏘지 않는다.**
- `planq://open` 은 밖의 누구나 부를 수 있다 — 같은 출처 + 앱 화면만, 다른 계정이면 이동하지 않고 `OtherAccountBand`.
- 띠는 그 OS 앱을 쓰는 계정에게만(`/api/app-nudge` `installed.phone_ios/_android`, 60일). 띠·배너는 한 번에 하나(`appOpenBandVisible`) · 닫기 규칙 `utils/twoStrikeDismiss`.
- 앱이 서버 화면을 그대로 열어 새 앱 빌드 없이 웹 배포로 반영된다(planq:// 등록은 이미 앱에 있다). 회귀 `--suite mobileopen`.

---


## 아이폰 위젯 — 위젯 열쇠는 요약과 «완료 체크» 둘만 연다 (2026-12-08 · 2차 2026-12-31 · 설계 `docs/IOS_WIDGET_DESIGN.md` · Fable DESIGN-FIX)

> Irene: *"A — 1차는 보기 위젯(오늘 업무·확인 필요 수·마감 임박·오늘 미팅) + 새 업무 바로가기, 완료 체크는 2차."*

- 위젯 확장(`ios/App/PlanQWidget`, 번들 `app.planq.Widget`, iOS 16+)은 앱 로그인(HttpOnly 쿠키)을 못 쓴다 → 서버가 **위젯 열쇠**(`planq_wgt_…`)를 주고 앱이 키체인(접근 그룹 = App Group `group.app.planq` · `AfterFirstUnlockThisDeviceOnly`)에 넣는다.
  넣고 빼는 문은 `src/services/nativeWidget.ts` ↔ `App/WidgetBridgePlugin.swift` 한 쌍. 아이폰 앱이 아니면 아무것도 안 한다.
- **열쇠로 열리는 것은 `GET /api/widget/summary` 와 `POST /api/widget/tasks/:id/check` 둘뿐이다**(가드 `--category=widgetaction`) — `req.user` 를 만들지 않는다(`req.widget` 만). 다른 라우트·MCP 는 401(회귀가 잰다). 문을 더 늘리려면 Fable 설계부터.
- **완료 체크(D163 · 설계 «2차»)** — 판정은 `services/widgetTaskAction.js`(순수 규칙 `widgetTaskActionRule.js`) 한 곳, 요약의 `action` 과 누름이 같은 함수. **화면 빠른 처리(`popoutQuickAction`)보다 좁게만** 간다:
  고객·외부에 알림이 가는 업무 · 보안 업무 · 미확인 요청 · 확인 중 · 승인완료 · 보류 · 외부컨펌은 단추 없음(누르면 앱). 화면 규칙을 고치면 가드가 같이 본다.
  - 누를 수 있는 열쇠는 `widget_tokens.can_act=1` 뿐 — 새 앱만 `act:true` 로 받는다. **옛 열쇠는 넓히지 않는다.** 서버에서 닫는 길 `WIDGET_ACT_ENABLED=0`.
  - 실행은 행동 계층(`task_actions.complete`·`submitReview`)만, 업무별 `GET_LOCK` 안에서 다시 판정한다 — `submitReview` 는 «확인 중» 을 거절하지 않아 겹치면 받은 승인이 지워진다.
  - 앱: iOS 17+ `TaskCheckIntent.swift`(잠금 해제 필요 · 단축어에 안 나옴 · 다시 보내지 않음), 결과는 10분간 한 줄. 되돌리기는 앱에서. 회귀 `check-widget-act.js` · `scripts/native-widget-check.js`.
- **숫자는 새로 세지 않는다** — 확인 필요 = `dashboard.computeTodo` · 오늘 업무 = `weekTaskSet.myWeekWhere` ∩ `services/todayTaskSet.inTodaySet`(화면 `utils/todayTaskSet.ts` 미러 — 가드 `--category=todayparity`, 한쪽만 고치면 빨강) · 마감 임박·오늘 일정 = `services/todayBrief`(오늘의 업무 리뷰와 같은 함수).
- **보안 업무는 서버가 제목을 비운다**(`masked:true`) · 미팅에 장소 칸 없음 · 제목은 `privacySensitive`.
- **로그인을 사람 단위로 끊는 곳은 위젯 열쇠도 끊는다** — `widgetTokens.revokeForUser`(비밀번호 재설정·정지·계정 삭제 · 익명화는 행 삭제). 가드 `--category=widgetrevoke`(HARD). 로그아웃·계정 전환은 화면이 옛 JWT 로 DELETE 후 키체인 비움, refresh 401 강제 로그아웃은 user=null 이 키체인을 비운다.
- 새 확장 타깃은 `scripts/ios-beta-check.js` 의 `EXTS` 에 한 줄(버전·App Group 짝 · 위젯 문구 ko/en 키 짝).
- 앱 번들 안의 것(위젯·플러그인)은 **새 TestFlight 빌드**로만 간다. 서버·화면 코드는 웹 배포로. Apple 에 App ID `app.planq.Widget`(App Group) 이 없으면 Codemagic 서명 단계에서 iOS 빌드 전체가 깨진다.
- **앱 최소 iOS 는 15.0** (2026-12-13) — Codemagic 의 Xcode 27.x 가 15.0 미만 타깃을 거절해 첫 위젯 빌드가 «아카이브 (IPA)» 에서 실패(65)했다. 앱·공유 확장 15.0 · 위젯 16.0 · Podfile `platform :ios, '15.0'` + post_install 이 Pods 타깃(Capacitor 플러그인 podspec 은 14.0)을 15.0 으로 올린다. `ios-beta-check.js` 가 셋을 같이 본다.

## 폰이 뒤에서 하는 사무실 도착 확인 — 확인 열쇠는 presence 하나만 연다 (2026-12-23 · `docs/ATTENDANCE_ARRIVAL_DESIGN.md` §9 · Fable DESIGN-FIX)

- 열쇠는 종류(`widget_tokens.purpose`)로 나뉜다: **위젯 열쇠 = `GET /summary` 하나 · 확인 열쇠 = `POST /presence` 하나.** 발급·회전·조회 where 에 `purpose` 를 빼면 확인 열쇠를 받는 순간 위젯이 로그아웃된다.
- 안드로이드(`PresenceStore`·`PresenceWorker`·`PresenceCheckPlugin.java`)와 아이폰(`PresenceCheck.swift`)은 플러그인 이름 `PresenceCheck` · 메서드 `getInfo/configure/clear` 가 같다 — 한쪽만 고치지 않는다. 열쇠를 JS 로 돌려주는 메서드를 만들지 않는다.
- **위치·와이파이 이름·정확 알람·배터리 최적화 예외를 쓰지 않는다**(D79) · 폰이 스스로 알림을 띄우지 않는다(서버 `notify` 한 곳) · 태블릿은 돌리지 않는다 · 언제 다시 확인할지는 서버 `next_after_sec` 만 따른다.
- iOS 작업 등록은 `didFinishLaunching` 안 **한 번만**(두 번이면 앱이 죽는다) · id 는 Info.plist 와 같아야 한다. 정적 검사 `node scripts/native-presence-check.js`(두 beta-check 가 부름).
- 앱 번들 안의 것이라 **새 앱 빌드로만** 간다. 관리자 문구는 스토어에 나간 뒤 `ARRIVAL_BG_RELEASED=1`.
- 회귀 `node dev-backend/scripts/check-attendance-arrival.js`(D 절).

## 화면이 꺼져도 음성 기록 유지 — `RecordingKeep` (2026-12-31 · `docs/QNOTE_BACKGROUND_RECORDING_DESIGN.md` · Fable DESIGN-READY)
- **소리는 지금 웹 기록 그대로**다. 앱은 «살려 두기» 만 한다 — 아이폰 `UIBackgroundModes audio`, 안드로이드 마이크 전경 서비스(`RecordingKeepService`, 알림 상시 표시 + [기록 멈추기]). 앱이 `AVAudioSession` 을 만지거나 무음을 틀지 않는다(심사 2.5.4).
- 플러그인 메서드 `getInfo/start/beat/stop`·사건 `openPath` 는 두 플랫폼이 같다. 쓸 수 있는가는 웹 `nativeRecKeep.ts` 한 곳. 끄는 스위치 `localStorage planq_reckeep_off=1`(측정 대조군).
- **안드로이드는 전경 서비스만으로 모자란다** — 크롬 엔진이 숨은 페이지를 348초에 얼린다(실측). 기록 중에는 `KeepWebView`(레이아웃 `capacitor_bridge_layout_main.xml` 이 씀)가 엔진에 «보임» 을 유지하고, 페이지에는 `screenHidden` 으로 알려 `document.visibilityState` 를 덮는다. 이 둘은 한 벌이다 — 한쪽만 빼면 기록이 멎거나 «사람이 보고 있다» 로 푸시가 막힌다. 측정은 6분보다 길게.
- 서비스는 **기록을 시작한 순간(앱이 보일 때)** 만 켠다. 화면 맥박이 60초 끊기면 앱이 스스로 «멈췄습니다» 알림. 밀어 종료하면 서비스·알림·서버 연결이 같이 끝난다. 알림에 노트 제목·내용을 싣지 않는다.
- **스토어 제출 조건** `dev-frontend/native-release-gates.json` — 실기기 «화면 끈 10분» 합격·Play 전경 서비스 신고·시연 영상(안드로이드)·심사 메모(아이폰)가 끝나기 전에는 Codemagic android-play 가 **AAB 를 만들지 않는다**(APK 만). 측정 없이 값을 채우지 않는다.
- 검사 `native-rec-keep-check.js`(beta-check 두 개가 부름) · 에뮬레이터 실측 `native-rec-keep-emulator.js`(진짜 받아쓰기 비용이 든다 · 에뮬레이터 합격은 실기기 합격이 아니다).
