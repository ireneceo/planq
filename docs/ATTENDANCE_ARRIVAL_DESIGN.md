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
