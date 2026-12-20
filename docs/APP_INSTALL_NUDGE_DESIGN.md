# 앱 설치 유도 — 데스크탑 앱 · 폰 앱 (2026-12-15 · Fable 설계 DESIGN-READY)

> Irene: *"웹에 접속한 고객 데스크탑 다운 유도. 데스크탑은 모바일도 쓰라고 유도. 둘다 체크해 멘트랑 전략적으로 접근하는지. 이 두개 다운되어야 우리에게 좋아."*
> 정찰 계획 `.claude/plans/qmxnz6nwb.md` · 방 a882ed7a.

## 0. 결정 (Fable 권고 — Irene «Fable 권고대로» 원칙)
- **② 데스크탑 브라우저의 PWA**: 그 OS 의 데스크탑 앱 주소(`windows_url`/`mac_url`)가 있으면 **앱만**, 없을 때만 PWA 를 임시로. 이미 PWA 를 깐 사람에게는 주소가 생기면 «데스크탑 앱으로 바꾸기»(알림 두 번 안내). PWA 는 직원에게만, 문구는 컴퓨터용(«홈 화면» 금지).
- **③ 고객**: 폰 앱만, 직원보다 늦게(방문 3일째). 데스크탑 앱·PWA 는 권하지 않는다.
- **온보딩 `install_app` 은 나누지 않는다** — 키·완료 조건(아무 앱 하나)·관리자 여정 그대로.
- 운영 사실(12-15): `/api/app-download` 운영 = iOS App Store · Android Play 있음, windows/mac 없음(Store 등록·맥 공증 대기).

## A. 노출 매트릭스
| 화면 | 사람 | 조건 | 보여 줄 것 |
|---|---|---|---|
| 데스크탑 브라우저 | 직원 | desktop 미설치 + 이 OS 주소 있음 | 데스크탑 카드(app) |
| 〃 | 직원 | desktop 미설치 + 주소 없음 + canPrompt + 이 기기 PWA 미설치 | 데스크탑 카드(pwa) |
| 〃 | 직원 | 이 기기 PWA 설치 + 주소 있음 + desktop 미설치 | 데스크탑 카드(switch) |
| 〃 | 직원 | 데스크탑 카드 해당 없음 + phone 미설치 + 폰 주소 하나 이상 | 폰 카드(QR) |
| 〃 | 고객 | phone 미설치 + 폰 주소 있음 | 폰 카드(QR · 고객 문구) |
| 데스크탑 앱 | 직원 | phone 미설치 + 폰 주소 있음 | 폰 카드(QR) |
| 넓은 태블릿 브라우저(≥769, iOS/Android) | 전원 | phone 미설치 + 그 OS 주소 | 폰 카드(store) |
| 모바일 웹(≤768) | 전원 | 기존 | 기존 InstallPromptBanner — 링크 출처만 `/api/app-download` |
| 네이티브 앱 · 대리 로그인 · 둘 다 설치 | — | — | 없음 |

- 시점: 그 기기 방문 «날» 수 — 직원 2일째·고객 3일째부터(`localStorage planq.appnudge.days.<uid>`). 뜨고 10초 뒤, 탭이 보일 때.
- 닫기: 주 버튼 + × («나중에») 하나. × 1회 14일 · 2회 30일 · 3회 영구 중단(설정·메뉴 입구는 남음). 하루 한 번 «보임», 3일 연속 무시 = × 1회. 주 버튼 = 7일 쉼.
- **하루 한 카드** — 다른 카드가 20시간 안에 보였으면 안 띄움. 순서 데스크탑 → 폰.
- 양보: 알림 권유(`pushPromptVisible`)·출근 권유·근무시간 권유·온보딩 카드가 보이면 안 띄움. 기존 숨김 규칙(도크·모달·입력·업무 추가 폼·focus shell·bottom 80px) 승계.

## B. 어디에
1. 우하단 카드 `components/Common/AppInstallNudge.tsx`(PwaInstallBanner 교체) — ChromeOverlays 에서 `!isNativeApp()` (데스크탑 앱에서도). QR 은 `AppQrCode` 를 카드 안에.
2. 설정 `PwaInstallSection` — 데스크탑 앱 안에서도 폰 QR 칸(PWA 칸만 숨김).
3. 사용자 메뉴 — 데스크탑 앱 안에서는 «폰 앱 받기» → 설정 그 칸.
4. 온보딩·`/app` 변경 없음.

## C. 문구 — `common:appNudge.*` (ko/en, 표는 Fable 원문 그대로 구현)

## D. «설치됨» 단일 술어 — `dev-backend/services/installedApps.js`
- 살아 있는 세션 = revoked_at NULL ∧ expires_at > now (∧ recentDays 면 COALESCE(last_used_at, created_at) ≥ now−N일).
- desktop = client_kind 'desktop' (PWA 는 아님) · phone = client_kind ios|android ∨ push apns|fcm(expired_at NULL) · pwa = client_kind 'pwa'.
- 온보딩 `install_app.done = desktop || phone || pwa` (recentDays 없음 — 결과 불변). 카드는 recentDays 60.
- `GET /api/app-nudge` → `{installed:{desktop,phone}, can_show:{desktop,phone}}`.

## E. 모바일 배너 링크 — `config/appLinks.ts` 상수 제거, `/api/app-download` 한 원천
- iOS → ios_url, Android → android_url, beta = 호스트 testflight.apple.com. 응답 전·null·실패 → PWA 안내. 하드코딩 주소로 떨어지는 길 없음.

## F. 측정 — 표 `app_nudge_states` (사람 × 카드)
- card(desktop|phone|mobile_web) · variant · surface · role_group · first/last_shown_at · shown_days · clicked_at · click_count · later_count · snooze_until · stopped_at. business_id 없음(사람 단위), 본인 행만.
- `POST /api/app-nudge/event {card,variant,surface,role_group,event:shown|click|later}` → 204. 대리 로그인 기록 안 함. 쉼·중단은 서버가 계산.
- 효과: `scripts/check-app-nudge.js`(읽기 전용) — 본/누른/닫은/중단 · first_shown 이후 14일 안 해당 세션 생긴 사람. 마케팅 `track()` 은 부르지 않는다.

## 맥 앱 갈아타기 (2026-12-21 · `docs/MAC_APP_SWITCH_DESIGN.md` · D68)
- 맥 브라우저 desktop 카드만: 맥 문구 · switch 1일째부터 · × = `stop`(다시 안 봄). 윈도우 불변.
- 새 카드 `mac_remove`(맥 앱 쓰는 계정 × 이 맥의 PWA·푸시 구독 브라우저 — 직원·고객 · [지우는 법]·[이 웹앱 알림 끄기]) · `mac_cleanup`(맥 앱 안 첫 실행, 계정당 한 번 · 무반응 3일 = 중단). 둘은 하루 한 카드 간격에 걸지도 걸리지도 않는다.
- 사건 `stop` 추가 · `installed.desktop_mac`(desktop 토큰 UA Macintosh) · `can_show.remove/cleanup`. 표 카드 ENUM 은 `migrate-app-nudge.js` 가 늘린다(배포 슬롯 그대로).

## 하지 말 것
메일·푸시·SMS 로 설치 권유 · 모달/첫 방문 노출 · 한 화면 카드 둘 · 주소 있는데 PWA 권유 · PWA 를 데스크탑 설치로 세기 · 스토어 주소 하드코딩 · MS Store 필터 풀기 · 온보딩 계약 변경 · 프로토콜 탐침 · 새 관리자 화면·cron · 네이티브 앱에서 데스크탑 권유.

## G. 검증 사례 — Fable 18개(설계 판정 원문, 방 a882ed7a 기록)
