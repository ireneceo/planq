# 맥 앱 «갈아타기» — 크롬 PWA·브라우저 → 맥 데스크탑 앱 (2026-12-21 · Fable 설계 DESIGN-READY)

> Irene 12-21 01:55: *"맥에 원래 있던 PlanQ 는 크롬 PWA. 새 맥 데스크탑 앱을 설치하니 PWA 는 그대로 있고 PlanQ 가 두 개 → 무엇을 써야 할지 모름. «교체» 되게 해야 함."* (fb#481 연관)
> 방 124c1e22 · [Opus] 구현 · [Fable] 설계 1회. 앞 설계: `docs/APP_INSTALL_NUDGE_DESIGN.md`(카드) · `docs/DESKTOP_APP_DESIGN.md`(앱).

## 실측 근거
- `refresh_tokens.user_agent` 에 데스크탑 앱 UA 가 OS 째 들어 있다(맥 앱 = `Macintosh`) → 새 컬럼 없이 «맥 앱을 쓴 계정» 을 가른다.
- `app_nudge_states` 는 사람×카드. «다시 안 봄» 사건이 없었다(× 3번째에야 중단).
- `services/push.ts` 는 권한 granted 면 `autoSubscribeIfPossible`·`syncPermissionOnFocus` 가 **스스로 다시 구독** → 끄기만 하면 다음 방문에 되살아난다.
- `PwaInstallSection` 은 맥 브라우저에서 맥 앱 주소를 안 보고 PWA 설치를 그렸다.
- 확인 못 함(Irene 맥에서): 크롬 PWA 를 «데이터 삭제» 없이 제거했을 때 그 출처 푸시 구독이 남는지.

## A. 맥 브라우저·PWA 에게 한 번 (항목 1)
1. 서비스 알림 띠(AnnouncementBanner)는 쓰지 않는다 — 전역 한 줄이라 윈도우·폰·앱 안에도 뜬다.
2. 기존 `AppInstallNudge` desktop 카드 `app`/`switch` 를 그대로 쓰고 **맥일 때만** 바꾼다(윈도우 불변):
   - 문구 «맥 전용 앱이 나왔어요» · «창을 닫아도 알림을 계속 받아요.» (switch 는 «설치한 뒤에는 이 웹앱을 지워 주세요 — 알림이 두 번 올 수 있어요.» 덧붙임) · 버튼 «받기».
   - 시작: `switch` = 방문 1일째 · `app` = 2일째(그대로). 10초 지연 유지.
   - **× = 다시 안 봄** — 새 사건 `stop`(→ `stopped_at`). 맥 app/switch 의 × 만. 3일 무반응 → 14일 쉼은 그대로.
3. «띠 켜기» = `platform_settings.app_mac_url` 넣기. 별도 스위치 없음. 고객 역할엔 이 권유 없음(그대로).

## B. 맥 앱을 쓰는 계정이 브라우저·PWA 로 들어왔을 때 (항목 2)
5. `installedApps()` 에 `desktop_mac` = 살아 있는 세션(60일) ∧ client_kind 'desktop' ∧ user_agent LIKE '%Macintosh%'. `/api/app-nudge` 에 `installed.desktop_mac`·`can_show.remove`.
6. 새 카드 `mac_remove`(변형 `remove`). 조건 AND: 앱 아님 · 터치 기기 아님 · 이 기기 맥 · desktop_mac · (이 기기 PWA ∨ 이 브라우저 푸시 구독 중) · can_show.remove.
7. 문구 «맥 앱을 쓰고 계세요» / «이 맥에도 맥 앱을 설치했다면 이 웹앱은 지워도 됩니다. 그대로 두면 알림이 두 번 올 수 있어요.» / [지우는 법](위키 새 탭) / 구독 중이면 [이 웹앱 알림 끄기].
8. 직원+고객. 방문일 조건 없음, 10초 지연. × = stop. 주 버튼 = 7일 쉼. 우선 mac_remove > desktop > phone. 20시간 간격 규칙 적용 안 함(서로 막지 않음).

## C. 앱 안 PWA 권유 0 · 맥 브라우저는 맥 앱으로 (항목 3)
9. 이미 지켜짐: 앱 안 카드 = 폰 QR · 설정 PWA 칸 숨김 · 앱 안 SW·웹푸시 꺼짐.
10. 맥 브라우저(터치 아님) ∧ mac_url 있음 → 한 훅 `useDesktopAppOffer()` 로 세 곳: 설정 `PwaInstallSection`(PWA 설치 대신 «맥 앱 받기», PWA 있으면 «지우는 법») · `/app` 데스크탑 블록(PWA 설치 숨김, pwaNote 에 «지우는 법») · 온보딩 `install_app` 안내(맥이면 /app).
11. mac_url 없으면(지금 운영) 전부 그대로.
12. 못 막는 것: 크롬 주소창 설치 아이콘·사파리 «Dock 에 추가». manifest 는 안 건드린다.

## D. 맥 앱 첫 실행 한 번 (항목 4)
13. 새 카드 `mac_cleanup`(변형 `cleanup`): isDesktopApp ∧ UA Macintosh ∧ can_show.cleanup. 직원+고객. 방문일 조건 없음, 10초. 앱 안 우선 mac_cleanup > 폰 QR.
14. 저장 = 서버(계정당 한 번). × 또는 [지우는 법] = stop. 무반응 3일 → stop(이 카드만).
15. 문구 «예전에 설치한 PlanQ 웹앱이 있나요?» / «있다면 지워 주세요 — 알림이 두 번 올 수 있어요.» / [지우는 법](기본 브라우저).
16. 껍데기·preload 변경 없음 → 새 설치 파일 불필요.

## E. 알림 두 번 — 규칙 (항목 5)
17. **서버는 웹푸시를 줄이지 않는다**(`sendPushToUser` 무변경). 서버는 «같은 맥» 을 모른다(아이패드 사파리도 UA Macintosh + web.push.apple.com). «앱 접속 중이면 웹푸시 생략» 은 사무실 맥에 앱을 켠 채 나간 사람의 아이패드·집 맥 알림을 조용히 지운다.
18. **«한 맥에 한 통로(맥 앱)» — 끄는 것은 그 기기에서 사용자가 누를 때만.** [이 웹앱 알림 끄기] → `unsubscribe()` + localStorage `planq_push_muted_here=1` → 자동 재구독 안 함. 사용자가 직접 알림 켜기(`subscribe()`)하면 표시를 지운다. 누른 뒤 카드 «이 웹앱 알림을 껐어요. 이제 지워도 됩니다.» + [지우는 법].
19. 자동으로 끄지 않는다(맥 두 대). 소켓 `client:'desktop'` 접속 기반 억제는 기각 — 다시 열 조건 = 구독에 기기 짝짓기 값이 생길 때.
20. 서버 발송 규칙 불변 → 완료 Fable 게이트 대상 아님(자체 검증).

## F. Q위키 글 `mac-app-switch`
21. cat getting-started · public · linked_route /app · «맥 앱으로 갈아타기 — 예전 웹앱 지우는 법».
22. 왜 → 받기 → 설치 → 예전 웹앱 지우기(크롬 ⋮ → «PlanQ 제거» + «Chrome 데이터도 삭제» / 사파리 응용 프로그램 → 휴지통) → 탭만 쓰면 알림 끄기만 → 폰·아이패드 앱은 그대로.
23. 그림: 크롬·macOS 를 흉내 낸 가짜 스크린샷 금지. 직접 그린 단순 도식(선 그림) 2장. Irene 실제 캡처가 오면 교체.
24. ~~seed 원본 `dev-backend/seed-assets/wiki/` · 화면 업로드 경로로 file_id~~ → **구현에서 바꿈**: 위키 이미지 File 은 워크스페이스·올린 사람이 필수라(`wikiScreenshot` 은 env `WIKI_CAPTURE_BUSINESS_ID` 가 있어야 하고 dev·운영 둘 다 없음) 플랫폼 공용 그림을 둘 곳이 없다. 빌드에 들어가는 정적 도식 `dev-frontend/public/wiki-img/*.svg`(언어별) + image 블록 `src`. 화면 4곳(도움말·블로그·새 소식·관리)은 `utils/wikiImageSrc` 한 함수가 `/wiki-img/<이름>.(svg|png|webp)` 만 받는다(바깥 주소 금지). 관리 편집기 저장도 `src` 를 보존.

## G. fb#481 완료 답글 초안 — `docs/feedback/fb481-reply-draft.md`(보내기는 맥 빌드 → Irene 확인 → app_mac_url 공개 → 위키 글 운영 반영 뒤)

## H. 검증 사례 — Fable 12개(구현 기록에 숫자)

### 구현 기록 (2026-12-21 · 방 124c1e22 · [Opus] · Fable 미검증(자체 검증) — 서버 발송 규칙 변화 0, 설계는 Fable DESIGN-READY)
- 서버 회귀 `dev-backend/scripts/check-mac-switch.js` **15/15** — desktop_mac 판정(윈도우·61일·회수 = false) · stop → stopped_at · cleanup 3일 무시 → stopped_at · 윈도우 later = 14일 쉼(대조) · mobile_web 은 stop 무시 · 모르는 카드 버림.
- 실브라우저 `node scripts/e2e/run.js --suite macswitch` **25/25 + 정리** — A 맥 1일째 0 · 2일째 맥 문구 · × = 중단 · 맥 PWA 창 1일째 switch · 윈도우 대조(문구·14일 쉼) / B mac_remove 뜸 · [지우는 법] 새 탭 · 대조 3(PWA·구독 없는 탭 · 아이패드 · 윈도우 앱만) · 고객도 뜸 · [이 웹앱 알림 끄기] → 표시 · 구독 해제 · 서버 DELETE · «껐어요» · 포커스 3번 재구독 0 · **양성 대조**(표시 지우면 재구독 일어남) / C 맥 앱 안 mac_cleanup 한 번 · 다시 0 · 윈도우 앱 0 / D 설정·/app 맥 앱 1·PWA 설치 0 · 맥 주소 비움 대조 = 종전 / E 도움말 그림 ko·en 2장씩 그려짐.
- 기존 `--suite appnudge` 실패 0(12-17부터 빨강이던 ⑦ 검사기 null — 알림 띠 때 카드가 «빠짐» 도 비킴으로 · ⑧ 기록 기다림 8초).
- 구현 중 고친 것: 구독 확인을 열자마자 한 번만 하면 24시간 신선도 재구독과 겹쳐 놓침 → 6초 뒤 한 번 더 · 끈 직후 카드가 사라져 «껐어요» 가 안 보임 → 방금 끈 동안은 남김.
- 남는 것(Irene 맥 실측): 크롬 PWA 를 «데이터도 삭제» 없이 지웠을 때 웹 푸시가 남는지 · 사파리 웹앱 휴지통 뒤 알림 · 실제 맥 앱 + PWA 동시 알림 두 번 → [이 웹앱 알림 끄기] 뒤 한 번.
