# 사무실 도착 알림 · 자동 출근/퇴근 — 사실과 설계 (2026-12-22)

> Irene 원문: «플랜큐 앱을 모바일에 켜놨는데 와이아피(IP?)가 해당 장소로 잡히면 출근했냐고 알림보낼 수 있어? 위치를 체크해서 자동출근/퇴근 하는 정보도 되면 좋겠어. fable 검증해봐.»
> 앞선 것: `ATTENDANCE_OFFICE_NETWORK_REVIEW.md`(12-11 Fable: GPS 반경 안 함 · 와이파이 이름은 2차) · `ATTENDANCE_OFFICE_NETWORK_DESIGN.md`(사무실 공인 IP 판정, 구현됨) · `ATTENDANCE_CHECKIN_PROMPT_DESIGN.md`(출근 묻기 창, 구현됨)

## 1. 사실 (코드·실측)

1. 사무실 판정은 있다 — `services/attendanceOffice` 가 «사람이 화면에서 보낸 요청의 IP» 를 등록된 사무실 대역과 비교. 원 IP 저장 안 함. 모드 off/mark/reason, 멤버 예외, 직원 1회 안내(`attendance_office_notice_at`). 지금 이 판정은 **출근/퇴근 이벤트를 찍을 때만** 돈다. 개발 DB 는 워크스페이스 466곳 모두 off(등록 네트워크 3). 운영 값은 확인 못 함.
2. 출근 묻기 창은 있다 — `/api/attendance/today?visible=1`(화면이 보일 때·앱으로 돌아올 때·5분마다)에서 `attendancePrompt.promptFor` 가 묻는 시간대·휴일·휴가·미룸(하루 3번)을 보고 `prompt` 를 준다. 장소와 무관하게 묻는다. **푸시·종 알림은 없다**(앱 안 창만).
3. 자동 출근은 있다 — 업무 측정을 시작하면 `autoClockInOnFocus`(source `auto_focus`, 개인 설정, 30분 안 되돌리기). 자동 퇴근은 다음 날 자동 마감뿐(마지막 활동 추정 + 다음 날 확인).
4. 앱 껍데기는 원격 웹뷰(Capacitor 7). 위치 권한·백그라운드 모드·위치 플러그인 0. 앱이 뒤로 가거나 화면이 잠기면 JS 가 멈춘다 → **«켜놨지만 잠긴 폰» 은 지금 코드로는 신호를 못 보낸다.**
5. 아이폰 위젯은 약 30분마다 `GET /api/widget/summary` 를 **앱이 잠겨 있어도** 부른다(위젯 열쇠, 사용자·워크스페이스 특정됨 · iOS 가 횟수를 정함). 서버가 그 요청의 IP 를 볼 수 있다 = 앱 새 빌드·위치 권한 없이 얻는 유일한 뒤쪽 신호. 단 위젯을 놓은 아이폰만. 안드로이드 위젯은 없다. 위젯 열쇠 규칙: «열쇠로 열리는 것은 summary 하나, 쓰기 표면을 늘리려면 Fable 설계부터».
6. 데스크탑 앱·PC 브라우저도 사무실 IP 로 `/today` 를 부른다(숨은 탭은 visible 없음).
7. 폰이 셀룰러로 붙어 있으면 사무실에 있어도 IP 는 사무실이 아니다. 반대로 IP 가 사무실이 아니게 된 것은 «퇴근» 이 아니다(점심·셀룰러 전환·앱 안 켬).
8. 알림: `routes/notifications.notify()` 한 곳(종·메일·푸시, 근무 시간 맞춤 관문, 멤버 확인). 종류 ENUM 에 근태 종류 없음(`leave` 는 휴가). ENUM 추가 = 운영 마이그레이션. 종류별 채널 제한 표 `KIND_CHANNELS`(daily_brief 는 종·푸시만) 있음.

## 2. 위치(GPS 울타리)를 쓸 때 드는 것 (검색으로 확인한 범위)

- iOS: 앱이 꺼진 상태의 울타리 감지는 «항상 허용» 위치 권한 + 네이티브 코드 + 새 빌드·심사. 강제 종료 뒤 동작은 개발자 포럼 보고가 엇갈리고 iOS 26 에서 안 깨어난다는 보고도 있다(제목만 확인).
- Android: `ACCESS_BACKGROUND_LOCATION` + Play Console 선언서·영상·앱 안 고지·승인. 핵심 기능이어야 하고, 근태가 승인 예로 적힌 문서는 못 찾음.
- 법: 위치정보법 — 개인위치정보 동의(§15) · 결과값만 받아도 신고 대상으로 본다는 블로그 설명이 있음(공식 확인 못 함). «기기 안에서만 판정» 이 예외인지는 KISA/위치정보지원센터 확인 필요.

## 3. [Opus] 초안 (Fable 판정 대상)

- A. **사무실 IP 로 도착 알림** — 사무실 확인이 켜진 워크스페이스에서, 그날 아직 출근 기록이 없고 묻는 조건(promptFor 와 같은 함수)이 맞는 사람의 요청이 사무실 IP 에서 오면 하루 1번 푸시 «사무실에 도착하셨네요 — 출근할까요?». 신호원 = 화면 요청 + 아이폰 위젯 요약. 누르면 앱의 묻는 창.
- B. **사무실 IP 로 자동 출근(본인 선택, 기본 꺼짐)** — 같은 신호에서 묻는 대신 바로 출근 기록(새 source, 알림·30분 되돌리기).
- C. **자동 퇴근** — 떠남 신호가 없으므로 바로 찍지 않는다. 후보: 사무실에서 마지막으로 본 시각을 자동 마감 추정에 더하기 / 근무 종료 뒤 «퇴근하셨어요?» 알림.
- D. **GPS 울타리** — 위 2절 때문에 Irene 결정 + 법 확인 뒤 별도 단계.

## 4. Fable 설계 판정 (2026-12-22 · DESIGN-READY) — 구현 전

| 안 | 판정 |
|---|---|
| A 도착 알림 | 채택. 보이는 화면은 이미 묻는 창이 뜨므로 푸시 없이 문구만(`at_office`). 푸시는 안 보이는 신호에서만, 하루 1번. 주소를 보는 목적이 넓어지므로 직원 재안내·켤 때 확인·처리방침 문구 초안 |
| B 자동 출근 | 조건부 채택. **보이는 화면 요청에서만**, 개인 선택·기본 꺼짐. 위젯 신호로는 출근을 찍지 않는다(기기가 있다는 뜻이지 사람이 있다는 뜻이 아님) |
| C 자동 퇴근 | 바로 찍지 않는다. 근무 시간대 끝 + 30분에 아직 근무 중이면 «퇴근하셨어요?» 하루 1번(근태 매시 cron 안) |
| D GPS | Irene 결정 먼저 — 12-11 «GPS 반경은 하지 않는다» 와 반대. Fable 권고 = 안 함 |

계약
- 칸: `businesses.attendance_office_arrival`(0)·`_arrival_at` · `users.attendance_auto_office`(0) · `attendance_activity.arrival_notified_at`·`leave_asked_at` · ENUM 끝에 `attendance_events.source`+`auto_office`, `notifications`·`notification_prefs.event_kind`+`attendance`. 멱등 마이그레이션, PM2 reload 앞 배포 슬롯.
- 판정 한 곳 `services/attendanceArrival.js`: 근태 켜짐 → 사무실 확인·도착 켜짐 → `judge` = office → 오늘 기록 없음 → `promptFor().prompt` 있음. 발송은 칸을 `IS NULL` 조건으로 선점한 뒤. 실패는 삼키고 요약·/today 를 늦추지 않는다. 위젯은 `requestIp(req)`.
- 알림: 종류 `attendance`, 종·푸시만(`KIND_CHANNELS`), `bypassQuiet:'reminder'`, 링크 `/attendance`, 워크스페이스 2곳 이상이면 `[이름]`. 출근하면 읽음 처리.
- 개인 «출근·퇴근 확인 묻기» 가 A·C 를 같이 끈다. `auto_focus` 를 읽는 곳마다 `auto_office` 도.
- 원 IP·«사무실에서 본 시각» 은 저장하지 않는다.
- 완료 뒤 Fable gate 1회.

### 4-1. [Opus] 구현하며 바꿀 점 (gate 때 Fable 에 알린다)
1. **숨은 탭의 /today 로는 푸시하지 않는다** — 폰은 뒤로 가면 JS 가 멈춰 숨은 요청은 사실상 PC 뿐이다. 켜 둔 사무실 PC 가 집에 있는 사람에게 «도착하셨나요» 를 보내고 하루 1번을 써 버린다. → 푸시 신호는 **아이폰 위젯뿐**.
2. **B 는 방금 손댄 화면일 때만**(`active=1`) — 화면이 5분마다 스스로 다시 읽어(AttendancePromptHost) 켜 둔 PC 도 `visible=1` 을 보낸다. 켰는데 손을 안 댔으면 묻는 창 대신 첫 손길을 기다린다(`auto_office_waiting`).
3. **되돌린 날 다시 찍지 않기** — `attendance_activity.auto_office_at` 칸 추가(없으면 되돌리자마자 다음 읽기가 또 출근을 찍는다).
4. B 는 «묻기» 를 꺼 둔 사람에게도 동작(`promptFor` 에 `ignorePref`) — 시간대·휴일·휴가·«오늘은 안 해요» 는 지킨다.
5. `services/notificationScope` 숨김 목록에 `attendance` 추가(근태 꺼진 워크스페이스).

## 5. «위젯을 처음 설치할 때 자동으로 놓을 수 없나» (Irene 2026-12-22) — 답과 보완안 (결정: 12-22 Irene «권고대로 진행해 줘» = 안내 카드 먼저, 뒤에서 확인은 다음 앱 버전)

- 자동으로 놓기는 안 된다(작업 모델 지식 — 공식 문서로 확인은 못 함): 아이폰은 앱이 위젯을 놓는 길이 없고 사용자가 직접 넣는다. 안드로이드는 앱이 «추가할까요?» 창까지 띄울 수 있지만 PlanQ 에 안드로이드 위젯이 없다.
- 보완 1 **위젯 놓기 안내 카드** — 아이폰 앱 첫 로그인 뒤 한 번. 이미 놓은 사람에게는 안 보인다(`widget_tokens.last_used_at` = 위젯이 요약을 부른 적). 웹 배포로 된다. 도착 알림을 켠 워크스페이스에서는 카드에 그 이유를 적는다.
- 보완 2 **위젯 없이 뒤에서 확인** — 새 앱 빌드에서 안드로이드 WorkManager(주기 작업) · iOS 백그라운드 새로고침이 같은 요약을 부른다. 위치 권한은 필요 없을 것으로 봄. 횟수는 OS 가 정하고 강제 종료하면 멈출 수 있음 — 실기기 확인 전에는 약속하지 않는다. 앱 새 빌드·심사 필요, 신호원이 늘므로 Fable 설계에 더해 확인.

## 6. 만든 것 (2026-12-22 · 개발서버)
- 판정·발송 `dev-backend/services/attendanceArrival.js` 한 곳 — `onWidgetSignal`(위젯 요약) · `onVisible`(/today) · `askLeave`(근태 매시 cron) · `settle`(출근·퇴근하면 알림 읽음).
- «시간대가 끝난 뒤 (다시) 출근한 사람» 에게는 퇴근을 묻지 않는다. «아직이에요»(어제 퇴근 확인 창 닫기 포함)는 자동 출근을 막지 않는다 — «오늘은 안 해요» 는 막는다.
- 동시에 온 창은 15초 동안 «찍는 중» 으로 보고 묻는 창을 띄우지 않는다.
- 위젯 안내 카드 `WidgetGuideCard` — 아이폰 앱 + 위젯이 든 빌드 + 위젯을 쓴 적 없음(`GET /api/widget/used`) + 닫은 적 없음(`user_dismissals` `ios_widget_guide`).
- 회귀 `node dev-backend/scripts/check-attendance-arrival.js`(49개, ws 6 · 끝나면 되돌림). 운영 `migrate-attendance-arrival.js`(배포 슬롯, reload 앞, 백필 없음).
- **퇴근 묻기는 스위치 없이 근태를 쓰는 모든 워크스페이스에 켜진다** — 끄는 길은 개인 «출근·퇴근 확인 묻기» 와 알림 설정 «근태 확인».

## 7. 처리방침 문구 초안 (게시는 Irene)
- ko: «워크스페이스가 사무실 도착 알림을 켠 경우, 출근 전 앱·위젯이 접속한 인터넷 주소를 등록된 사무실 주소와 비교해 출근 알림을 보내는 데 씁니다. 비교한 주소는 근태 기록에 저장하지 않으며 위치 정보(GPS)는 수집하지 않습니다.»
- en: "If your workspace turns on office arrival alerts, we compare the internet address your app or widget connects from with the registered office address to send you a clock-in alert before you clock in. We do not store that address in attendance records and do not collect GPS location."

## 8. 다음 앱 버전 — 위젯 없이 뒤에서 확인 (§5 보완 2) → §9 에서 만듦 (2026-12-23)

## 9. 폰이 뒤에서 하는 확인 — 단계 2/2 (2026-12-23 · Fable 설계 DESIGN-FIX → 구현)

**뜻은 위젯 신호와 같다** — «기기가 사무실에 있다» → 하루 한 번 묻는 알림. 출근·퇴근은 찍지 않는다. 판정·선점은 `attendanceArrival.onWidgetSignal` 한 벌.

| 무엇 | 결정 |
|---|---|
| 문 | `POST /api/widget/presence` — 본문·쿼리를 읽지 않음. 응답 `{enabled, next_after_sec}` 뿐(업무 내용 0). 열쇠당 10분 10회 |
| 열쇠 | `widget_tokens.purpose` 로 나눔 — `planq_prs_`(presence)는 이 문만, `planq_wgt_`(widget)는 요약만. 회전은 같은 종류끼리, 로그아웃·일괄 회수는 둘 다 |
| 누구 | `attendanceArrival.enabledFor` — 근태 켜짐 · 도착 알림 켜짐 · 예외 아님 · «출근·퇴근 확인 묻기» 켬 · 출퇴근 기록 대상. 아니면 발급 409, 이미 있으면 `enabled:false` + 회수. **폰만**(태블릿은 사무실에 두고 다닌다) |
| 횟수 | 서버가 다음 확인까지의 초를 준다: 시간 전 = 창 시작까지 · 묻는 중 = 15분(창 시작 4시간 뒤부터 1시간) · 미룸 = 끝까지 · 오늘 끝난 일(출근·알림 보냄·휴일·휴가·«오늘은 안 해요»·시간 지남) = 다음 근무일 창 시작. 15분~72시간으로 자름. 폰 쪽 하루 최대 30번 |
| 안드로이드 | `PresenceWorker` — WorkManager 15분 주기 + 와이파이(UNMETERED)일 때만. 열쇠는 AndroidKeyStore AES-GCM 으로 싸서 `PresenceStore`. 못 풀면 지운다(평문 없음). 앱을 보고 있으면 건너뜀 |
| 아이폰 | `PresenceCheck.swift` — BGAppRefreshTask(`app.planq.presence`). 위젯이 있어도 같이 돈다(서버 5분 간격 + 하루 한 번 선점이 겹침을 없앰). 키체인 account `presence` |
| 화면 | `services/nativePresence.ts` — 로그인·앱 복귀 때 맞춤(하루 지나면 다시), 로그아웃·계정 전환 때 끔. 이 폰에서 켜지면 `ArrivalCheckNotice` 1회 안내 |
| 관리자 문구 | 스위치 `ARRIVAL_BG_RELEASED=1`(운영 env, 기본 꺼짐) — 앱이 스토어에 나간 뒤 켠다. 꺼져 있으면 «위젯을 놓은 아이폰만» 문구 그대로 |

알려진 틈: 사무실에 두고 간 폰 · 집과 사무실이 같은 주소 · VPN · 종량제로 표시된 회사 와이파이(안드로이드에서 안 잡힘) · 아이패드 **위젯** 신호는 1단계 그대로.

처리방침 §7 초안에 더할 문장(게시는 Irene):
- ko: «이 비교에는 화면을 켜지 않았을 때 PlanQ 앱이 근무 시간대에 주기적으로 하는 확인이 포함됩니다.»
- en: "This includes periodic checks the PlanQ app makes during work hours while you are not using it."

스토어 신고에서 확인할 것(제출 때 Irene · 답은 모름): Play Data safety 의 «대략적 위치» · App Store 의 «Coarse Location» 에 «접속 주소로 사무실 여부 판정» 이 드는지 · Play 에서 WorkManager 가 더하는 일반 권한에 선언이 필요한지.

실기기에서만 아는 것: 하루 실제 확인 횟수(안드로이드 절전·제조사, iOS 재량) · 강제 종료 뒤 · 와이파이에 붙은 뒤 늦는 정도 · 배터리 · iOS 심사가 `fetch` 를 받는지. **재기 전에는 «잠긴 폰에서도 된다» 고 약속하는 문구를 켜지 않는다.**

**완료 검증 (2026-12-23 · Fable PASS · 차단 0)** — 실HTTP 25/25(격리·본문 조작·만료·회수·감사 기록에 주소 없음). 남긴 비차단:
본인이 «묻기» 를 꺼도 폰의 열쇠는 다음 확인이나 24시간 재발급 때 지워진다(서버는 바로 끊고 알림도 안 보냄) · 키스토어가 잠깐 실패해도 열쇠를 지운다(앱을 열면 다시 받음 — 실기기에서 재부팅 직후 빈도를 볼 것) · 출시 빌드 허용 주소에 dev.planq.kr 포함(실해 없음).

**앱을 낼 때 순서** — ① 이 서버 코드가 운영에 먼저 나간다(없으면 새 앱이 열쇠를 못 받을 뿐, 고장은 없음) ② Codemagic 첫 빌드가 iOS 컴파일을 증명한다 ③ 처리방침 문장 게시 + 스토어 신고 확인 ④ 스토어에 나간 뒤 운영 env `ARRIVAL_BG_RELEASED=1`(안 켜면 관리자 화면이 «위젯을 놓은 아이폰만» 이라고 계속 말한다).

### 9.1 앱 빌드 뒤 확인 (2026-12-26 · [Opus] · 읽기만)
- 빌드: iOS TestFlight 24 · Android 155, 둘 다 `07e18eafc`(기능 커밋 `19a15efe2` 포함) — iOS 첫 컴파일 성공(결과는 Irene 메모, 이 서버에서 Codemagic 을 직접 보지는 못함).
- 운영: 확인 문이 떠 있음(열쇠 없이 401 `presence_token_invalid`). **도착 알림을 켠 워크스페이스 0곳 · 확인 열쇠 0 · 도착 알림 0** → 실기기 측정은 아직 못 함. 켜야 시작된다.
- 스토어: 안드로이드 빌드는 Play 에 저절로 안 올라간다(codemagic.yaml publishing 주석) — aab 를 손으로 올린다. App Store 공개본은 1.0, 1.0.1(빌드 22)은 11-30 «심사 대기 중» 뒤 결과 모름. **빌드 24 도 버전이 1.0.1** — 1.0.1 이 통과돼 버리면 그 번호로 새로 못 내니 1.0.2 로 올려 다시 빌드한다.

**스토어 신고 — 공식 문서 확인**(Play answer/10787469 · Apple app-privacy-details · FGS answer/13392821)
| 곳 | 문서가 말하는 것 | 권고 |
|---|---|---|
| Play 데이터 보안 | «IP 로 위치를 알아내는 데 쓰면 그 위치 종류를 신고» · IP 로 추정한 위치도 대략적/정확한 위치에 포함 | **대략적 위치 = 수집함 · 공유 안 함 · 앱 기능 · 선택** |
| App Store 개인정보 | 요청 처리 뒤 버리면 신고 안 함, 남기면 신고 | **대략적 위치(Coarse) = 앱 기능 · 사용자와 연결 · 추적 아님** — 출퇴근 기록에 «사무실/외부» 가 남으므로 |
| Play 포그라운드 서비스 | 실제로 쓰는 서비스 종류만 선언 | 쓰지 않으므로 할 것 없음. 콘솔이 물으면 그때 답 |

문서가 정하지 않는 것: «사무실이다/아니다» 라는 예·아니오 값도 위치인지, Play 에서 대략(3㎢ 이상)인지 정확인지. 권고는 빠뜨리지 않는 쪽을 고른 판단이다.
근거는 새 앱만이 아니다 — 사무실 확인(12-13 부터)이 이미 결과를 저장한다(운영 2곳 켬 · 사무실 31 / 외부 6건). 지금 신고(«위치 ✕»)와 처리방침에도 빠져 있다.

**처리방침 문장 — §7·§9 초안을 대신함(12-27 Irene «권고대로» → 넣음 · privacy_1_8 · 시행 2027-01-11)** 제1조 항목 하나로:
- ko: «워크스페이스가 사무실 확인을 켠 경우: 출근·퇴근을 기록할 때 접속 IP 를 워크스페이스가 등록한 사무실 주소와 비교하고, 그 결과(사무실/외부)를 출퇴근 기록에 남깁니다. 사무실 도착 알림도 켠 경우에는 출근 전에 앱·위젯이 접속할 때(화면을 켜지 않았을 때 PlanQ 앱이 근무 시간대에 주기적으로 하는 확인 포함) 같은 비교를 해 출근 알림을 보냅니다. 비교한 IP 는 출퇴근 기록에 저장하지 않으며, 새 사무실 주소를 추천하기 위해 되돌릴 수 없는 값으로 바꾼 주소만 따로 14일 보관합니다. GPS 위치와 와이파이 이름은 수집하지 않습니다»
- en: "If your workspace turns on office check: when you clock in or out, we compare your IP address with the office addresses your workspace registered and keep the result (office/outside) in your attendance record. If office arrival alerts are also on, we make the same comparison before you clock in whenever the app or widget connects — including periodic checks the PlanQ app makes during work hours while you are not using it — to send you a clock-in alert. The IP address is not stored in your attendance record; only a one-way hashed form is kept separately for 14 days to suggest new office addresses. We do not collect GPS location or Wi-Fi names."
- 같이 고칠 곳: legal.json ko/en 제1조·제10조 변경 이력 · `PrivacyPolicy.tsx` 날짜 · `policyNotices.ts`(첫 배포 + 7일 이상) · common 띠 문구 ko/en.
