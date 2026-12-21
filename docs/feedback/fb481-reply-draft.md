# fb#481 완료 답장 초안 — 맥 앱 창 닫기 (2026-12-21 · docs/MAC_APP_SWITCH_DESIGN.md G)

> **아직 보내지 않는다.** 보내는 조건(순서대로): ① 맥 앱 새 빌드(시작 화면·로그인 깜빡임 고친 1.2.1) ② Irene 맥 설치 확인
> ③ 운영 `app_mac_url` 공개(= 맥 브라우저 안내 카드가 켜짐) ④ 위키 글 `mac-app-switch` 가 운영에 있음(배포 뒤 `node seed-wiki-content.js --only=mac-app-switch`).
> 보내는 길: 운영 `node scripts/feedback-reply.js <replies.json>`(시험) → `--apply`. 그림은 답장 본문에 넣지 않고 위키 글 링크로 대신한다.
> 2026-12-21 Irene: 맥 빌드 #7(1.2.1) 성공 · 창 닫기 동작은 빌드 #6 으로 맥에서 확인함 → ② 생략. 보낼 파일 `docs/feedback/fb481-replies.json`(status done).
> 남은 순서: Codemagic 산출물 받기(`desktop/scripts/fetch-codemagic.sh`) → 운영 게시(`publish.sh`) → 운영 `node scripts/set-app-download-url.js --mac https://planq.kr/desktop/PlanQ-1.2.1-mac-universal.dmg --apply` → 웹 배포 → 위키 글 seed → 이 답장.

## 한국어
맥 전용 PlanQ 앱이 나왔습니다. 이제 창을 닫아도 앱이 뒤에서 계속 돌아 알림을 받습니다.

① 받기 — planq.kr/app 에서 «맥 앱 받기»
② 설치 — 내려받은 파일을 열어 PlanQ 를 응용 프로그램 폴더로 옮긴 뒤 열고 로그인
③ 예전 웹앱 지우기 — 크롬 웹앱은 창 오른쪽 위 ⋮ → «PlanQ 제거»(«Chrome 데이터도 삭제» 체크), 사파리 웹앱은 응용 프로그램 폴더에서 휴지통으로

두 개를 같이 두면 알림이 두 번 옵니다. 그림 설명: https://planq.kr/guide/a/mac-app-switch
다음부터는 앱이 스스로 업데이트되어 다시 설치할 필요가 없습니다.

## English
The PlanQ Mac app is here. It keeps running after you close the window, so you keep getting notifications.

1. Get it — on planq.kr/app, press "Get the Mac app"
2. Install — open the downloaded file, move PlanQ to Applications, open it and sign in
3. Remove the old web app — Chrome web app: ⋮ at the top right of its window → "Uninstall PlanQ" (tick "Also clear data from Chrome"); Safari web app: drag it from Applications to the Trash

Keeping both delivers notifications twice. Illustrated guide: https://planq.kr/en/guide/a/mac-app-switch
The app updates itself from now on — no need to reinstall.
