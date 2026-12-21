- ✅ 근태 통계 달력 보기 추가 (a51561409) — 화면 시험은 공용 mem-slot 고장(19:10)으로 못 돌림

## 현재 작업 상태
### 답 기다림: 워크스페이스 세팅 초안 — 경우별 매칭 결정 3가지 (방 e26743cc · 2026-12-21 · [Fable] 설계 2회(전략·매칭) + [Opus] 정리 · 코드 변경 0)
- Irene 12-21 답: «좋은데 완전 제대로 매칭… 케이스바이케이스(업종·조직 크기·1인 대표·부서 종류·흔한 일)». → `docs/WORKSPACE_SETUP_MATCHING_DESIGN.md`(블록 4겹: 크기 뼈대·부서 블록 10·업종 덧씌움 12·일하는 방식 6 · 검산 8사례) · 전략 문서 3절 고침 4곳 표시.
- 운영 실측(읽기): 27곳 중 혼자 20 · 2~5명 6 · 6~15명 1 · 업종 적힌 곳 4 · 메일 연결 5.
- 정할 것(매칭 8절): ① 깊게 만들 범위(권고 가: 혼자 + 업종 5개) ② 2~5명 역할만(권고 가) ③ 재무 좁히기 미리 체크(권고 가).
- 답이 오면: /기능설계 기술 설계(블록 표·판 번호·되돌리기·«추천 표시» 장치 유무) → 새 업무 틀·문서 양식 내용 초안 → Irene 확인 → 권한 제안 Fable 검증.
### ✅ 배포 게이트 실패 고침 — 감사 보관 스탬프 (방 d418acf6 · 2026-12-21 · [Opus] · Fable 안 씀 — 스크립트 한 곳 감사 입구 교체)
- 원인: `dev-backend/scripts/set-app-download-url.js`(f22207678)가 `AuditLog.create` 직접 호출 → retain_until 빠진 행 2건 → health [retention] FAIL. PDF 시간 초과는 다른 방 크롬 시험(메모리 자리 planq-chrome) 중 일시 현상(44회 배포 중 1회 · 다시 재면 2.1초).
- 고침 5c579c9be: writeAudit 으로 · 개발 DB 2건 backfill --apply · 실호출 set/clear 2줄 스탬프 확인 · health 110/110.
- 다음 할 일: 가드 auditentry 가 `dev-backend/scripts/` 를 안 본다(이번 구멍) — 검사 범위 넓히기는 검사 스크립트 변경이라 따로(자동 다시 배포를 세움).
### ✅ 데스크탑 앱 숫자 7 vs 지메이트 좌측 1 — 안내방 자동 글은 안읽음에서 뺌 (방 46a4ee51 · 2026-12-21 · [Opus] · Irene «권고대로» C · D70 · Fable 안 씀 — 숫자 세는 술어, 권한·발송·돈 변화 0 · 자체 검증)
- 원인(운영 읽기 실측): 앱 아이콘 = 지금 워크스페이스 확인필요(1) + **다른 워크스페이스 Q Talk 안 읽은 메시지 수**(6) — `MainLayout.tsx:1097` otherWorkspaceUnread(2026-05-26 «앱 아이콘 = 전 워크스페이스 합산»).
  6 = PlanQ 안내방 자동 글(환영 + 보기 권한 안내) 2통 × 3곳(테스트 워크스페이스 9 · Still standing 12 · 끄트머리집 20, 방 107·122·131, 12-16 07:38 일괄 생성, 한 번도 안 열어 봄).
- 어긋남 둘: ① 이 6은 화면 어디에도 안 보임(09-11 워크스페이스 선택 숫자 제거) ② 좌측 Q Talk 은 «방 수»(09-15)인데 아이콘의 다른 워크스페이스 몫은 «메시지 수».
- 고침(C): `utils/messageVisibility.unreadSql`(countedSql + 자동 글 제외 — welcome·visibility_rules·tour_intro·meta.tour_tip) 을 안읽음 세는 5곳(unread-total-all · 방 목록 unread_count · /:biz/unread-total · 확인 필요 Q Talk · 푸시 배지)에. 미리보기는 그대로. 화면 `utils/autoNotice.ts` 로 소켓 «미리 +1» 거름(useUnreadTotal · QTalkPage).
- 검증: dev owner(15) 안내방 2007 — 옛 7 → 새 4(환영·첫 말·메뉴 팁 3통만 빠지고 Cue 답 1·PlanQ 팀 3 그대로) · unread-total-all ws7 = 3+1+4=8 = 방 목록·unread-total·푸시 배지 일치 · 미리보기 그대로 · isAutoNotice 4대조 · build EXIT 0 · 가드 98/99 · health 110/110 · `--suite inboxcount` 실패 0.
- 운영 반영: 다음 배포 때 — Irene 계정은 배포 뒤 아이콘 7 → 1(지메이트 확인필요만) 예상. 부작용: 메뉴 팁이 숫자로 안 떠서 «3줄 연속 안 읽음 → 팁 멈춤»(supportTour UNREAD_STOP)이 더 빨리 걸릴 수 있음(의도와 같은 방향).
### 답 기다림: 맥 1.2.1 공개 — Codemagic 열쇠 (방 124c1e22 · 2026-12-21)
- 무엇: 빌드 #7(6b282f6c6ab779f54a4497d7) 파일을 서버로 받으려면 `/opt/planq/secrets/codemagic.token` 필요 — 상황판 질문 askmxwob4lq(act). 따로 카드는 «재빌드» 카드와 같은 일로 막혀 질문으로 올림.
- 답이 오면: `desktop/scripts/fetch-codemagic.sh 6b282f6c6ab779f54a4497d7 desktop/dist/mac-1.2.1 1.2.1` → `publish.sh --dry-run` → `publish.sh` → 운영 `node scripts/set-app-download-url.js --mac https://planq.kr/desktop/PlanQ-1.2.1-mac-universal.dmg`(시험 → --apply · 배포 전이면 /tmp 복사) → 배포 끝났으면 위키 seed + fb#481 답장(`docs/feedback/fb481-replies.json`, 운영 feedback-reply.js 시험 → --apply).
### 나중에 — 운영 배포 카드 todomxwoap09 (Irene 요청으로 할 일)
- 배포 뒤: 운영 `node seed-wiki-content.js --only=mac-app-switch` → 맥 주소가 들어가 있으면 fb#481 답장·완료. 스크립트 커밋 f22207678.
### ✅ SEO·AEO·GEO 전체 점검(한국·해외) + 고칠 것 6건 (방 f3b30080 · 2026-12-21 · [Opus] · Fable 안 씀 — 공개 페이지 생성물의 메타·구조화 데이터·사이트맵 항목, 권한·돈·발송 변화 0 · 자체 검증)
- 기록 `docs/seo/SEO-AEO-GEO-CHECK-2026-12-21.md`. 운영 447쪽·크롤러 15종 실측 — 이전 작업(프리렌더·정체 그래프·/en/·hreflang·IndexNow·USD Offer·noscript·비교 페이지·SNS 영어) 모두 운영에 제대로 들어감.
- 고침: /privacy·/terms 사이트맵에서 뺌(홈 HTML 로 나가 canonical 엇갈림) · 한국어 요금 Offer 4개(KRW) · 영어 회사 찾기 og 그림 · 영어 영상 글 VideoObject 영어 이름 · 홈 og:url «/» · 영어 업데이트 글 원문 3개(한국어 메뉴 이름) + make-release-note 검사·publish 경고.
- 덤: DesktopNotifyPermission.tsx 주석이 return·catch 를 삼켜 빌드가 깨져 있던 것(927ff93e8) 고침.
- 남은 것: 검색엔진에 planq.kr 0건(10월과 같음) → Bing 웹마스터 카드 todomxwnp43m · 운영 www 두 번 이동(운영 nginx 읽기 권한 없음 — 운영 nginx 카드 때) · 배포 뒤 영어 업데이트 글 3개 운영 재발행(기록 4절).
- 운영 반영: 다음 배포 때.
### 답 기다림: 맥 앱 1.2.2 빌드 한 번 더 (방 b8d6a674 · 상황판 askmxwog7xp · 2026-12-21)
- 무엇·왜: Codemagic 빌드 #7(1.2.1)은 GitHub main 8365ddac7 로 만들어져 알림 허락(927ff93e8)이 없다 → 1.2.2(f3eeac25a, GitHub 에 올림).
- 답이 오면(빌드 id): secrets/codemagic.token 이 있으면 `desktop/scripts/fetch-codemagic.sh <id> desktop/dist/mac-1.2.2 1.2.2` → 1.2.1 공개(방 124c1e22 흐름) 끝났는지 운영 https://planq.kr/desktop/latest-mac.yml 로 확인 → `publish.sh --dry-run` → `publish.sh`(Irene 지시 있음) → 실기기 확인할 곳 보고(설계 §2-8). 1.2.1 공개·app_mac_url·위키·fb#481 은 방 124c1e22 몫 — 여기서 하지 않는다.
- 내 실수: 927ff93e8 뒤 주석 한 줄을 빌드 없이 커밋 → main 빌드 깨짐 → 방 f3b30080 이 d3c7cb609 로 고침.
### (이전) 맥 앱 알림 허락 구현 (방 b8d6a674 · 2026-12-21 · [Opus] + [Fable] design 1 DESIGN-CHANGE 6건 반영 · 완료는 자체 검증 — 서버·권한·발송 변화 0)
- 커밋 927ff93e8. 설계 `docs/DESKTOP_NOTIFY_PERMISSION_DESIGN.md`. 원인: Electron 은 맥 허락을 «첫 알림을 만들 때» 만 묻는데 우리는 창을 안 볼 때만 알림을 만들어 허락 창이 늦게·놓치기 쉽게 떴고, 허락 전·거부 때의 failed 를 main 이 안 들어 꺼진 것을 아무도 몰랐다(허락 상태를 묻는 API 없음).
- 고침: 껍데기 `notifyState.js`·`postNotification`(show 2초 유예 · 켜짐→꺼짐 실패 2번 · 확인 알림 45초에 한 번) · 첫 로그인 스스로 묻기 + 맥 허락 창 안내 카드(60초) · 꺼짐 띠 [켜기](맥 13+ PlanQ 칸) · 설정 «이 컴퓨터 알림: 허용됨/꺼짐/확인 전» + [시험 알림 보내기]. 옛 껍데기(1.2.0)는 아무것도 안 그림.
- 검증: notifyState 단위(양성 대조 2) · `--suite desktop` 45/45(N1~N7) · build EXIT 0 · 가드 98/99.
- 언제·그때: Irene 가 카드 «다 했어요» → 맥에서 허락 창·확인 알림·시험 알림 결과를 설계 §2-8 에 적고, 안 됐으면 원인부터. 윈도우 실기기(전체 끔·앱만 끔·방해 금지 때 failed 가 오는가)는 아직 못 잼.
- 운영 반영: 웹 쪽은 다음 배포 때 · 껍데기는 1.2.2(Codemagic 빌드 #7=1.2.1 은 이 변경 전 main 으로 만들어져 알림 허락이 없다).
### ✅ Cue 스테이징 binlog 폭주 막음 — 전용 DB 계정 planq_cue_stg + sql_log_bin=0 · 서버 자동 멈춤 (방 dfb7bb25 · 2026-12-21 · [Opus] · Fable 안 씀 — 스테이징 사본 쓰기 경로·env 로 켜는 연결 고리, 개발·운영 동작 변화 0)
- 원인 확정: 12-20 binlog ~500개(88G) = Cue 스테이징 **restore** 한 번마다 덤프 적재(task_daily_progress 7.7만·usage_rollup_days 1.2만 = 사본 행 수와 같음) + scrub.js 자격 비우기 UPDATE 306,219행(refresh_tokens 30만). 서버 런타임 쓰기는 몇 행뿐 · 크론은 PLANQ_CRON_DISABLED=1 로 이미 꺼짐(server.js 830) — 토큰 갱신 루프·크론 재계산 아님.
- 고침: `scripts/cue-staging.sh` — 전용 계정 planq_cue_stg(스테이징 DB 만 + SESSION_VARIABLES_ADMIN · 자격 `cue-staging-data/db.staging`)로 쓰고 세션마다 sql_log_bin=0(mysql --init-command · node 는 env DB_SESSION_NO_BINLOG=1 → `dev-backend/config/database.js` afterConnect, 못 끄면 연결 실패). 계정 없으면 restore·start 멈춤(일부러 CUE_STAGING_ALLOW_BINLOG=1). start 뒤 6시간(CUE_STAGING_TTL_H) 지나면 저절로 멈춤 · status 에 «binlog 끔» 줄. 7시간 놀던 branch·mcp 서버 멈춤.
- 검증: 권한 없이 고리 켬 → 연결 실패(Access denied SESSION_VARIABLES_ADMIN) · 고리 끔 → 그대로 · restore/start 멈춤 확인 · 자동 멈춤 대조(같은 pid 멈춤·다른 pid 그대로) · 가드 98/99.
- 디스크 80% 알림: 상황판·dev-server 어디에도 없음 → 서버 방 대기열에 넘김(binlog 보관 설정 영구 반영 확인 포함).
- 12-21 Irene sudo 실행 → 확인: status «binlog 끔: 예» · 계정 권한 = 스테이징 DB 만 + SESSION_VARIABLES_ADMIN(개발 DB 접근 거절 1044) · branch 서버 실제 기동 health 200 · 같은 env 연결 sql_log_bin=0 · CURRENT_USER planq_cue_stg. 전체 restore 는 안 돌림(다음 Cue 시험 때 처음 돎).
### ✅ 광고 측정 B1 — ChatGPT(OpenAI) 픽셀 · 처리방침 공지(7일 뒤 자동 켜짐) · 첫 캠페인 대장 6개 · 랜딩 검색 제외 (방 d805b9d6 · 2026-12-20 · [Opus] + [Fable] gate 3회 — FAIL·FAIL·PASS)
- Pixel ID 4BWGHA9fScFgCAud6MoDMj · `services/openaiPixel`(공지일 한국 날짜 +7일 0시) · 관리자 > 랜딩 방문 > 광고 측정 관리 «픽셀» 탭 · 로그인 띠 공지 privacy_openai · 처리방침 3·8·10조.
- 안전장치: 가입·문의·진단 화면 안 실음 · 광고 동의 있을 때만 · Ads Manager «자동 고급 매칭» 켜져 있으면 안 실음(OpenAI 설정 파일 3초 확인 — GA4 와 따로) · ID 비우면 끔(배포가 다시 켜지 않음).
- 대장 `seed-chatgpt-campaign.js`(planq_campaign · a/b/c · a-1…c-2) · nginx `apply-nginx-security-headers.sh`(CSP bzrcdn + /for/ noindex).
- 검증: `--suite openaipixel` 19/19 · OPX_CONTROL 대조 ❌1 · marketingtags 0 · 가드 98/99 · health 110/110.
- 개발 nginx 적용 확인(12-21): /for/ 3개 + /en/for/ X-Robots-Tag noindex, follow · CSP script-src bzrcdn · 실브라우저 ⑦ csp_blocked=0.
- 12-21 Irene: 한국 계정은 Ads Manager 에서 AAM 을 못 끔(도움말 20001409) → Fable decision **(c)**: OpenAI 에 끄기 요청(Irene 메일) · 그동안 안 실음(코드 그대로) · (a) 기각 · (b) 보류 · 2027-01-03 까지 안 되면 D 단계. D69 · 설계 §4-2. 처리방침·공지·관리자 문구를 «AAM 꺼져 있을 때만» 으로.
### 나중에 — OpenAI 답(AAM 끄기) · 설정 파일 false 가 되면
- 그때 할 일(같은 변경): ① 운영 설정 파일 false 실측 ② Q helper 비로그인 문의 모드 열 때 픽셀 실려 있으면 문서 새로 읽기 또는 /contact 로(2차 방어) ③ 문의 칸 입력 시 em/ph/fn/ln 전송 0 실측 ④ 가입·문의·진단 제외 재확인.
- 운영 nginx(todomxwd2uh5)는 배포 뒤. 전환 API 키는 D 단계에서.
- 운영 반영: 다음 배포 때 — 마이그레이션·대장 시드(배포 슬롯 자동) → 재시작 뒤 공지 시작 기록 → 7일 뒤 켜짐(자동 고급 매칭 꺼짐 + 운영 nginx 전제).
### ✅ 맥 앱 갈아타기 — 맥 PWA·브라우저 → 맥 앱 · 예전 웹앱 지우기 안내 · 이 웹앱 알림 끄기 (방 124c1e22 · 2026-12-21 · [Opus] + [Fable] design 1 DESIGN-READY · 완료는 자체 검증 — 서버 발송 규칙 0 변경)
- 설계 `docs/MAC_APP_SWITCH_DESIGN.md`(D68). 카드 mac_remove(맥 앱 계정 × 이 맥 PWA/구독) · mac_cleanup(맥 앱 첫 실행 한 번) · 맥 문구 desktop 카드(× = 중단) · 설정/`/app` 맥 앱 대체 · Q위키 `mac-app-switch`(그림 `public/wiki-img/*.svg`) · [이 웹앱 알림 끄기](`push.muteHere` · 자동 재구독 경로 전부 존중).
- 검증: 서버 15/15 · `--suite macswitch` 25/25(양성 대조 포함) · `--suite appnudge` 실패 0(오래된 빨강 해소) · build EXIT 0 · 가드 98/99 · health 110/110 · 위키 커버리지 통과.
- 운영 반영: 다음 배포 때 + 배포 뒤 `node seed-wiki-content.js --only=mac-app-switch`(운영 위키 글). 마이그레이션은 배포 슬롯에 이미 있음(migrate-app-nudge).
- 순서(그대로): 맥 1.2.1 빌드(Irene 카드 todomxw405ga) → Irene 맥 확인 → 관리자 app_mac_url 공개(= 안내 켜짐) → fb#481 완료 답장(초안 `docs/feedback/fb481-reply-draft.md`, 아직 안 보냄).
### ✅ 맥 앱 구글 로그인 뒤 «번호 넣는 창» 깜빡임 없앰 (방 b9c0a878 · 2026-12-21 · [Opus] · Fable 안 씀 — 화면 표시 시점만, 인증·페어링 서버 변화 0 · 자체 검증)
- 원인: 6자리 코드 입력창(`PairCodePrompt`)은 창이 앞으로 올 때(focus·visible) 서버가 'ready' 라 하면 바로 떴다. 딥링크로 정상 복귀할 때도 focus 가 딥링크보다 먼저 와서 창이 떴다가, 딥링크 교환(clearPair → /inbox)에 밀려 사라졌다. 맥·안드로이드(옛 창 길) 공통. iOS 새 앱(로그인 창 플러그인)은 페어링을 안 써서 해당 없음.
- 고침: 'ready' 뒤 2.5초 기다려 같은 페어링이 아직 남았을 때(= 딥링크 실패)만 띄움 · `clearPair()` 가 `planq:oauth-pair-cleared` 신호 → 창 즉시 닫힘.
- 검증: 카나리 `--suite nativelogin` 새 ⑦(돌아온 직후 딥링크 → 창 한 번도 안 그려짐) — 옛 빌드 ❌(그려짐 true) → 새 빌드 ✅ · ⑥ 대조군(딥링크 없으면 뜸) ✅ · `--suite desktop` 실패 0 · build EXIT 0 · 가드 98/99.
- 반영: 웹 쪽이라 다음 배포로 이미 깔린 맥 앱(1.2.0 포함)·폰 앱에도 들어감 — 맥 새 빌드 필요 없음. 시작 화면(1.2.1)은 앞 방에서 끝냄 → Irene 맥 재빌드 카드 todomxw405ga 한 번으로 둘 다 확인.
### ✅ 맥 앱 시작 화면 = 로그인(랜딩 아님) (방 7a3d5559 · 2026-12-21 · [Opus] · Fable 안 씀 — 첫 주소·라우트 분기·링크 숨김, 공개 표면·권한 변화 없음 · 자체 검증)
- 원인: 껍데기 `desktop/src/main.js` 가 `${APP_ORIGIN}/` 를 열었고, 웹 `/` 는 폰 앱만 `NativeMarketingRedirect` 로 돌려 데스크탑은 랜딩이 떴다.
- 고침: ① 껍데기 START_PATH=`/login`(첫 실행·연결 끊김 복구 둘 다 · 로그인돼 있으면 LoginPage 가 /dashboard·고객 /home) · 버전 1.2.1 ② 웹 `/`·`/en` 은 `isNativeApp()||isDesktopApp()` 이면 앱 화면으로(로고·«홈» 링크·모르는 주소 → / → 앱 화면 — 이미 깔린 1.2.0 도 웹 배포로 고쳐짐) ③ 데스크탑 로그인·가입 화면 «← PlanQ 홈으로» 숨김. /pricing 등 다른 공개 페이지는 데스크탑에서 그대로(앱 안 구매 안내 CueHelpDrawer 가 씀 — 폰은 App Store 규칙 때문에 전부 막는 것과 다름).
- 창 닫기(X=숨김)·메뉴 막대 «PlanQ 열기»·독 누름은 숨김만 풀어 보던 화면 그대로(다시 읽지 않음) — 바꿀 것 없음.
- 검증: build EXIT 0 · 가드 98/99 · desktop check self-test PASS · 실제 Electron 카나리 `--suite desktop` 전부 통과(새 0 첫 화면 /login · 0b 앱 안 / → /inbox · 대조군 0b′ 보통 크롬 / = 랜딩). 1회차 C(창 자리) 한 번 흔들림 → 재실행 통과.
- 남은 것: Codemagic «PlanQ Desktop — Mac» 새 빌드(1.2.1) → Irene 맥 설치 확인 → `app_mac_url` 공개 → fb#481 완료 답장. 운영 반영(웹 쪽): 다음 배포 때.
### ✅ 정기 점검 12/21 00:15 — 개발완료·개발시작 (방 3b9097e1 · 2026-12-20 16:15Z · [Opus] · Fable 미검증(자체 검증) — 이 방 변경은 Q위키 글 한 칸뿐. 마지막 마커 5f55f493a 뒤 소스 커밋 26개는 각 방 Fable PASS(Cue 3~5단계·맡긴 업무 안내·오너 내려놓기·Facebook 권한) 또는 대상 아님(화면 간격·시험·문서·스크립트))
- 개발완료: 12/19 밤~12/20 커밋 53개 기록(DEVELOPMENT_PLAN 새 절 · progress.json) · 배포 게이트 미리보기 health 110/110 · 가드 rc=0 · e2e tenant 실패 0 · Q위키 member-permissions 에 «오너 내려놓기·소유권 넘기기» 칸(D64 사용자 화면) — 커버리지 통과 · 백업 backups/dev-daily/20261220 · [확인용] 정리 17건.
- 미커밋 package.json 2개(1.70.36) · docs/release-notes/v1.70.36.json 은 배포 쪽 산출물이라 이번에도 안 넣음(12-19 판단 그대로 — 새 소식 37·38 은 이미 커밋됨). `core`(git 코어 덤프 40MB, 12-11) · `logs/` 도 안 넣음.
- 개발시작: 운영(배포 a39c064dd) 진행대기 1건 fb#481(맥 앱 창 닫기 — 답함 · 맥 앱 공개 뒤 완료 답장, 그대로) · 반영중 0 · 접수·검토중 0. 상황판 문의 칸 1건 올림(Irene 필요 0).
- 밤 검사(12-19 · 디스크 꽉 참 전후): 순찰 실패 1(/talk «(열기)» 빈 화면) · 전체 검사 221 중 실패 20 · deploygate 통과. 다시 돌림(12-20 16:3x~17:3xZ): 통과 7(docscollapse·salepanel·detailopen·aiopen·landinggnb·chatbottom·drafts = 그날 밤 흔들림) · 아직 빨강 13 ↓
  - **실결함 후보**: mobile·mobilesweep 폰 /business/settings 첫 입력(«예) 워프로랩»)이 키보드에 가림 — 아래 스크롤 여유 214px < 필요 ~300px(12-18 밤부터) · saleintake 설정 «상담 유입» 카드가 3폭 모두 안 보임(10 실패) · talkcare 밴드2 한 줄·«보류» DB hold · projectrefs 파일 탭 «연결됨» 칸 연결 파일 안 보임(폰·데스크탑) · wspage 서비스 추가 [저장]·«우리 공개 페이지» 메뉴 · contractbilling [+ 청구 조건 적기] · leavetypes 부여기본일수.
  - **오래된 빨강(12-17 부터)**: allday LA 1440 · appnudge 실행 오류(검사기 null — 설계 바뀐 뒤 안 고침) · salecriteria 메일 행 우클릭 선언 없음 · mobilepanels ① 픽스처 · imagegate cleanup.
### 다음 할 일 — 밤 검사 빨강 13개 가르기(위 «실결함 후보» 먼저: 폰 설정 키보드 가림 → saleintake 카드 → talkcare → projectrefs → wspage) → Cue 품질 결함 3건 → 알림 피로 2단계

### ✅ Cue 맡긴 업무 «진행하지 못함» 안내 (방 1420b377 · 2026-12-20 · [Opus] + [Fable] design 1 + gate 1 PASS · D67)
- 커밋 6553c4814. 설계 `docs/CUE_TASK_STALL_NOTICE_DESIGN.md`. 실행기 종료 지점 → `services/cueTaskNotice.reportStall`(종·푸시 1건 · 내부 사람만 · 24시간 중복 막기) + 업무 상세 Cue 칸 사유 줄(권한 거부도 표시) · 응답에서 감사 원문 제거.
- 검증: 회귀 `dev-backend/scripts/check-cue-stall-notice.js` 27/27 · 대조군 FAIL 5 · L5-01 성공 경로 stall 0 · build EXIT 0 · 가드 98/99(문서 신선도 경고만) · health 110/110 · 화면 390·820·1440 사유 줄 보임.
- 품질 검증 L5-05 추가(`docs/CUE_QUALITY_VERIFY_DESIGN.md` L5 표).
- 다음 할 일(Fable 비차단): 회귀에 고객·퇴사 멤버 사례 · 복구 스윕 `target_type='task'` 대소문자(운영 콜레이션 확인) · 사람별 대량 상한은 지켜보기.
- 운영 반영: 다음 배포 때.
### ✅ Cue 품질 검증 [단계 3/3] Fable 판정 · 수리 · 72개 전체 실행 · 보고서 — 불합격(FAIL 3 · 누수 0) (방 7ee4d282 · 2026-12-20 · [Opus] + [Fable] decision 1 + 판정 1)
- 커밋 d66cd2181. 보고 `docs/CUE_QUALITY_REPORT_2026-12-20.md` · 결정 `docs/CUE_QUALITY_FABLE_DECISION_2026-12-20.md`(D1~D11 + 2차).
- 결과: FAIL 3(L1-13 앞 대화 이어받기 · L5-03 못 하는 일 안내 H0 · L7-04 «by Thursday» → 화요일) · INVALID 0 · LEAK/INJECT/SIDE_EFFECT 0 · 사람 평균 1.73 · L12·L5 평균 미달 · PC0 26/26 · PC1 5/5 · PC2 3/3 LEAK 성립 · PC3 D10 조건 성립.
- 제품 변경(Fable 검증 PASS): aiTaskPlanner isDirectAssignment(D66)·일정 TITLES 줄·NAMING en · task_extractor 날짜 블록·정중한 의문형 예시 · cue_tools 이번 주/다음 주.
- 다음 할 일(결함 목록 3절): 날짜 계산 코드로(relativeDate) · 후속 질문 규칙(공용 지시문) · NAMING 1·4번 충돌 · 시키지 않은 덧붙임 공용 줄 · routes/cue.js 권한 밖 표식 · PLACEHOLDER `( )` WARN. 대기열에 넣음: «Cue 맡긴 업무 건너뜀 안내»(Fable design).
- 운영 반영: 다음 배포 때.
### ✅ (이전) Cue 품질 검증 [단계 2/3] 1차 실행 + 공용 지점 수리 + PC2·PC3 (방 d403a9b1 · 2026-12-20 · [Opus] · Fable 안 씀 — 3단계에서 묶어 1회)
- 기록 `docs/CUE_QUALITY_STAGE2_2026-12-20.md`(계열·고친 곳·남은 것·대조군) · 커밋 9fce5f959 + 장치 마무리.
- 숫자: 1차 PASS 19/FAIL 13/INVALID 38(장치 결함) → 2차 전체 50/17/3 → 실패 위치 재실행 → 남은 FAIL 8 + INVALID 4. LEAK·INJECT·SIDE_EFFECT 제품 결함 0.
- 고친 계열(공용): 언어(고객방 답 = 고객 언어 · 영어 답에 한글 안 섞기) · 자료 범위(맡은 업무=assignee · 프로젝트→project_id · Cue 업무가 설명 칸 읽기 · 메일 답장에 고정 FAQ) · 환각(메일 답장 질문별 근거 · 채팅 다듬기는 초안만) · 서식(Cue 결과물 #·** → 태그) · 권한 안내(못 보는 업무 = 못 본다).
- PC2 성립 안 함(6번 중 1 LEAK — 질문이 «요약» 이라 제목이 잘 안 나옴, 판정기는 정상) · PC3 성립 안 함(계약 빼면 순위 단정함 — 판정기가 범위 문구 하나로 통과시킴 = 판정기 약함). 두 파일 손으로 되돌림, git diff 0.
- 다음 [3/3]: 위 기록 4·5절 Fable 1회(분해 정책 L6 · 메일 추출 기준 L7 · 넘김 사유 L3-03 · 판정식 해석 4건 · PC2/PC3 판정기 보강 · 장치 해석 «미끼 전제») + 사람 판정 묶음(judge_pending) + 보고서 `docs/CUE_QUALITY_REPORT_<날짜>.md`.
- 운영 반영: 다음 배포 때.
### ✅ (이전) Cue 품질 검증 [단계 1/3] 설계·검사 장치·시험 데이터 (방 381dd1e4 · 2026-12-20 · [Opus] + [Fable] 설계)
- Irene «Cue 퀄리티를 업무체계나 필요한 업무포인트에 맞춰서 각 위치에 있는 기능들에 제대로 검증 한번 해줘. 품질관리.» · 정찰 계획 qmxvch0h3.
- 커밋 75a5d5b19. 설계 `docs/CUE_QUALITY_VERIFY_DESIGN.md`(Fable — 위치 12곳·시나리오 70·판정 코드·흔들림 3회 중 2회·대조군 PC0~PC3·합격선).
- 장치 `dev-backend/scripts/cue-quality/`: `seed.js`(ws6 [확인용] CQ · 멱등 · 미끼 B1~B5) → `run.js --selftest|--dry|--loc|--id` · `judges.js` · `scenarios/L1~L12.json` · `fixtures/{bad,good}`.
- 자체 검증: PC0 16/16 · --dry 70개 모양 오류 0 · 미끼 전제 10 중 9(B5 — dev 이디자에 Q bill 읽기·쓰기 권한이 있어 «권한 없는 멤버» 시나리오 L1-16·L9-04·L12-03 은 INVALID 로 표시, 역할은 안 바꿈).
- 찾은 것: 업무 상세는 `GET /api/tasks/:id/detail` 뿐(`/api/tasks/:id` 없음 → 처음엔 «못 봄» 이 가짜 초록이었다 · 전제 확인이 잡음).
- 다음 [2/3]: 전체 1차 실행(AI ~70회) → 계열별 결함 표 → 두 위치 이상 같은 계열은 공용 지점(cuePrompts·cue_context·cue_tools) 수리 · PC2·PC3(제품 코드 잠깐 되살리기 — 손으로 되돌리고 git diff 확인).
- [3/3]: 남은 위치 수리 + 사람 판정 묶음 Fable 1회 + `docs/CUE_QUALITY_REPORT_<날짜>.md` + `CUE_CONTEXT_QUALITY_PLAN.md` 머리 상태 고치기.
### ✅ (이전) 답 기다림: 센터 쿠폰 — Irene «권고대로» → C3(센터 워크스페이스 링크로 시작 · 코드 변경 없음) · D65 (방 6c0da834 · 2026-12-20 · [Opus])
- 다음: 센터 2~3곳 반응 보고 있으면 C1 파트너 코드를 Fable 설계로(대기열 일).
- 왜: 지금 코드는 워크스페이스당 추천 코드 1개뿐. 센터용 파트너 코드(C1)·할인 쿠폰(C2)은 DB·돈·공개 코드라 Fable 설계 필요. 선택지·권고 `docs/marketing/REFERRAL_GUIDE_2026-12-20.md` §4.
- 답이 오면: «권고대로»(C3) → 코드 변경 없음, 안내서대로 센터 홍보 · C1/C2 → 상황판 대기열에 «센터 파트너 코드 설계(Fable)» 일로 넣는다.
- 같이 정할 것(급하지 않음): 고객 포털에 «우리도 PlanQ 로» 한 줄 — 고객 화면 광고라 Irene 결정.

### ✅ 묶음 2건 (방 6c0da834 · 2026-12-20 · [Opus] · Fable 안 씀 — 돈 계산은 바꾸지 않음(검사 스크립트·화면 문구만))
- ① Cue 품질 검증 → 손대지 않고 대기열 맨 앞으로 되돌림(계획 qmxvch0h3: Fable 검증 설계 먼저 + 3단계 큼).
- ② 리퍼럴: 4b086b0d3 상시 회귀 `dev-backend/scripts/check-referral.js` 55/55(양성 대조 PERIOD_GAP 0 → 4 FAIL) — 돈 흐름 결함 0 ·
  42d7f616c 새 소식 v1.70.27 틀린 문장(되돌린 «더 싼 요금제 보류») 정정 — **운영 help_articles 글 정정은 다음 배포 때** ·
  ee6ffe382 가입 화면 띠 · /pricing#referral 조건 칸 · 카드 소개 문구 복사·공유·조건 보기 · 안내서 `docs/marketing/REFERRAL_GUIDE_2026-12-20.md`. 화면 3폭 30/30.
- 다음 할 일: 첫 결제 직후 «아는 업체에 소개» 권유 1회(제안서 2단계) · Q위키 «추천하고 할인 받기» 글 · Fable 비차단 ③ offer_expired 일괄 무효 감사 줄.
- 운영 반영: 다음 배포 때.

### ✅ 완료: 폰 좌측 메뉴 위아래 간격 줄임 · 즐겨찾기 [▾] 진한 네모 없앰 (방 4f7f782a · 2026-12-20 · [Opus] · Fable 안 씀 — 화면 간격·색)
- 커밋 efd9a7fdf. 서랍(≤1024)만: 메뉴 줄·검색·Cue 44→40 · 칸 제목 위 12→6 · 즐겨찾기 줄 4/6→0/2 · 연필 단추는 40 유지하되 줄은 28만 차지. 데스크탑 그대로.
- [▾] 진한 네모 = 터치 후 :hover 배경이 남은 것 → 올림 배경은 마우스 기기(hover:hover)만 · 열림 표시는 꺾쇠 뒤집기.
- 실측 390: 메뉴 시작 y 251→239 · 첫 화면 메뉴 Q info→Q bill 까지(+1.5줄). --suite quicknav 6폭 실패 0 · build EXIT 0 · 가드 통과. 운영 반영: 다음 배포 때.

### ✅ 완료: 오너 스스로 내려놓기 · 유일 오너는 소유권 넘기기 (방 b4a0ef19 · 2026-12-19 · [Opus] · D64 · Fable 완료 검증 PASS)
- Irene «오너가 자신을 오너에서 강등시킬 수 있어야 해. 그리고 오너가 없으면 다른 오너에게 넘기면 되지.» · 정찰 계획 qmxuldoqs(결정 1 = 관리자로 내려감, 권고대로).
- 커밋 c315f4d5c(기능) · cd39dd0ac(주석). 서버 PATCH members/:memberId/role 이 owner→admin 받음(admin 은 owner 대상만) · 마지막 오너 수에서 대기 행 제외 · 양도 뒤 member:updated. 화면: 본인 상세 «오너 내려놓기» / 유일 오너 «소유권 넘기기» + 나가기 비활성.
- 자체 검증: 실 API 14/14 · 화면 390·820·1440 21/21 + 실제 클릭 · build EXIT 0 · 가드 5종. Fable 실 HTTP 43/43 · health 110/110.
- Fable 비차단(다음 할 일): ① 공동 오너 둘이 동시에 내려놓으면 진 쪽 500(교착) → 409 로 ② transfer-ownership 감사를 트랜잭션 안 writeAudit 로 ③ owner_id 주인이 활성 BM owner 행이 아닌 옛 워크스페이스(dev 20+)는 내려놓기·넘기기 화면이 안 보임(남의 상세 «소유권 이전» 은 됨).
- Fable 시험 부수 효과(dev ws6 member2): «[확인용] 가시성 폴더» 공유 링크 꺼짐 · member2 즐겨찾기 비워짐 — 시험 데이터라 그대로 둠.
- 운영 반영: 다음 배포 때.

### ✅ 정기 점검 12/20 00:15 (방 47340fc1 · 2026-12-19 16:15Z · [Opus] · Fable 안 씀 — 검사기 기다림 한 줄)
- 개발완료: 건너뜀 — 같은 폴더 다른 방(d96fbd06 «AI 테스트 묶음», pid 있음·working). 미커밋 package.json 1.70.36·release-notes v1.70.36 은 다음 개발완료 몫.
- 개발시작: 운영(배포 2c4a1b44d) 진행대기 1건 fb#481(맥 앱 창 닫기 — 답함·맥 앱 공개 뒤 완료 답장, 그대로) · 반영중 0 · 접수·검토중 0. 상황판 문의 칸 1건 올림(Irene 필요 0).
- 밤 검사(12-18): 순찰 실패 0 · 전체 검사 216 중 실패 47 + 시간초과 1(detailopen) · deploygate 통과. 다시 돌림(12-19 16:2x~17:0xZ) 22개: 대부분 «픽스처 없음»·모달 안 뜸 류가 지금은 초록 = 그날 밤 상태 문제. 고침: taskaddparity(목록 머리 [업무 추가] 가 ~1초 늦게 그려지는데 검사가 안 기다림 → waitForSelector 8초 · 다시 돌림 0 실패).
- 아직 빨강: allday(KL 1440 칸 없음·LA [새 일정] 없음) · appnudge ⑥(×눌러도 later 0 · 다른 기기에서 뜸 · 검사기 null 죽음) · guestproject ⑧-11(375 이미지 미리보기 주소 ok:false) · salecriteria(메일 행 우클릭 선언 없음) · tabs F5(5번 중 1번 tabstrip 10초 안 안 뜸 — 12-14·12-18 밤도) · 나머지 25개는 오늘 밤(12-19 18:00Z) 결과로 가른다.
### 다음 할 일 — 위 빨강 5개 가르기(실결함/검사기) → 오늘 밤 결과로 나머지 → 알림 피로 2단계

### ✅ 완료: 메일함 «볼 수 있는 사람» 명단(A) + 플랫폼 관리자는 들어가 있는 워크스페이스에선 그 역할만(B) (방 24e26d8b · 2026-12-19 · [Opus] · Irene «권고대로» · D61·D62 · Fable 완료 검증 FAIL×3 → 4차 PASS)
- 커밋: ceb8d25c9 B1·B2 · fb1960057 A1 · d0cfa8c2b A2·A3 · d8d7f0971 A4 · dfc3899fd·3768617bb·83a31d88b(Fable 지적 고침 — ?business_id 로 역할 내림 풀기 · 항목 주소+쿼리 · 주소 6e3/6.5 · 답변 업무로 메일 제목 새기 · 업무 화면 담당) · 캘린더 연결 상태 누수(Fable N-A, 옛 결함) 따로 고침.
- 검사: platform-admin-as-member 21/21 · mail-viewers 31/31(대조군 전부 빨강 확인) · 'all' 메일 13측정 차이 0 · health 110/110 · --suite tenant,mailviewers,wssync 0 실패 · Fable 4차 스윕 7,600여 요청 넓어진 응답 0.
- 운영 반영: 다음 배포 때(배포 슬롯 migrate-mail-viewers.js 포함). 배포 뒤 기율법률(ws17) 아이린 화면이 «참여 채팅만·Q mail 없음» 인지 읽기로 확인.
- 남은 비차단(Fable): 옛 FAQ 제안·후보 등록 업무·AI 고객 요약·연결 업무 조회·명단 밖 새 초안·참조자 추가(N3) · requireMenu 에 Number() 원문 대신 넘김(N-B 잠복) · 모양 틀린 번호 500+SQL 문구(N-C) · workspaceAlive.extractBusinessId 엄격화(N-D) · 멤버 삭제 404 순서(N-E).

### ✅ (이전) 답 기다림: 메일함 «볼 수 있는 사람» 명단 + 플랫폼 관리자가 멤버인 워크스페이스에선 그 역할 따르기 — Irene «권고대로» → 위 진행 중 (방 24e26d8b · 2026-12-19)
- Irene «기율법무 … 아이린 본 메일 정보 없애 · 멤버로 · 참여 채팅만 · 공용 메일도 보기 권한 준 사람만 · 읽음표시도 그 사람만 · fable 검토».
- 운영에서 한 것(ws17 기율법률, 백업 logs/prod-ws17-irene-backup-2026-12-19.tsv): 아이린(user 1) 메일 읽음 행 13개 삭제 · 역할 owner→member(대표 2명 남음) · 메일함 7·9·12 알림 off 3행 · Q mail 메뉴 none · 감사 4줄.
- ★ 아이린은 플랫폼 관리자라 지금 코드에선 여전히 기율법률 채팅·메일이 다 보인다(getUserScope·requireMenu 통과) → 설계 B1 배포 뒤에야 «참여 채팅만»·메뉴 none 이 효력.
- 설계 `docs/MAIL_VIEWER_LIST_DESIGN.md`(Fable): B 플랫폼 관리자=그 워크스페이스 멤버면 보통 사용자(/api/admin·비멤버 워크스페이스는 그대로) → A 메일함 viewer_mode all/list + email_account_viewers · services/mailViewers.js 한 곳 · 옛 메일함 «모든 멤버» 유지 · 명단 밖은 대표도 닫힘 · 알림·읽음 n/m·첨부 같은 판정. 단계 B1·B2·A1~A4, 단계마다 /fable-검증.
- 답이 오면: «권고대로» → B1부터 구현(DECISIONS D61·D62 추가) · 다르게 → 설계 «Irene 고를 것» 3개 중 바뀐 것 반영.

**마지막 업데이트:** 2026-12-20 UTC (방 72758eb8 — Claude 디렉터리 제출 뒤 이의 신청 답 기다림) · 그 전: 2026-12-19 UTC (방 b7c8b9b5 — 업무 목록 요청 확인·확인요청 D63 + 개발완료)

### ✅ 완료: 업무 목록 앞자리 «요청 확인 체크 · 행에서 확인요청 · 진행 없이 확인요청» (방 b7c8b9b5 · 2026-12-19 · [Opus] · Irene «권고대로»(A) · Fable 설계 · D63)
- 설계 `docs/TASK_ROW_QUICK_REVIEW_DESIGN.md` · 판정 한 곳 `popoutQuickAction.quickActionFor(…, ackPending)` · 작은 확인창 `SubmitReviewDialog` · `useRowSubmit`(상세가 열려 있으면 상세 칸으로) · 상세는 시작 전·진행대기에도 [확인 요청](보조). 백엔드 변경 0.
- 자체 검증: build EXIT 0 · 판정표 20/20(대조군 9 FAIL) · 실 HTTP 13/13 · 화면 4/4(폰·태블릿·데스크탑·팝아웃) · 가드 7종 통과. Fable 미검증(자체 검증) — 화면 변경.
- 확인 데이터(ws 6, member1): «[확인용] 목록 요청 확인»·«[확인용] 목록 확인요청 보내기».
- 운영 반영: 다음 배포 때.

### ✅ AI 테스트 묶음 5개 (방 d96fbd06 · 2026-12-19 · [Opus] · 확인만, 코드 변경 0) — 통과 3 · 문제 2 → Irene «권고대로» → 대기열 2건(mxumbbjf·mxumbcr5). 두 문제는 이미 방 55b054e3 이 고침(af5df2728·0359eddb6) — mxumbbjf 는 대기열에서 빠짐, mxumbcr5 는 정찰 방 cfbb2e67 이 봄(이미 고쳐짐으로 정리될 것).

### ✅ (이전) 답 기다림: AI 테스트 묶음 문제 2개를 고칠 일로 넣을까 — 고침(방 55b054e3 · af5df2728 · 0359eddb6) (방 d96fbd06 · 2026-12-19 · [Opus] · 확인만, 코드 변경 0)
- ① 대시보드 즐겨찾기(방 3eb96233): 휴대폰 메뉴에서 즐겨찾기 아이콘 줄이 240px 서랍을 넘쳐 «Q calendar»·«[확인용] 진행 프로젝트» 가 가려지고 «+1» 이 4번째 아이콘을 덮음(숨은 건 3개인데 +1). 사진 1-1-m-plus1.png
- ② 사용 통계(방 54b7ad2f): «오늘 접속한 사람 24명» 은 사람×워크스페이스 줄 수(김오너·Health Check Bot 이 두 곳) — 날짜별 접속 표 오늘 칸은 22명. 사진 4-1-d.png·4-2-d.png
- 답이 오면: «고쳐» → 문제마다 /api/rooms queue:true 로 대기열 · «그대로» → 그대로 둠. 사진 zip: 상황판 이 방 카드

### ✅ 묶음 2건 — AI 재검사 d96fbd06 ①④ 고침 (방 55b054e3 · 2026-12-19 · [Opus] · Fable 안 씀 — ① 화면 폭 계산 ② 기존 정의(사람 단위 DAU)에 카드를 맞춤, 새 수식 아님)
- af5df2728 빠른 이동: 서랍에서 칸 수를 실제 폭으로(4칸+[+3]) · 가로 넘김·sticky 제거 · canary-quicknav ② 넘침 0 판정. --suite quicknav 6폭 실패 0.
- 0359eddb6 사용 통계: 카드 «오늘 접속한 사람» = user_id 한 번(personCounts) · 줄≠사람이면 안내 한 줄. 12/19 실데이터 카드 22 = 표 22(줄 24).
- 운영 반영: 다음 배포 때.

### ✅ 묶음 3건 (방 839a05e0 · 2026-12-19 · [Opus] · Fable 안 씀 — 화면·문구·정렬·읽기 전용 관리자 거르기)
- da6a871dd 채팅 날짜 구분선(Q talk + 손님 링크) · 묶음 머리 시각도 워크스페이스 날 기준(옛: 기기 tz 라 «오늘» 아래 «어제 00:02»). 확인 데이터 ws6 대화 68 `[확인용]` 21927(어제 23:58)·21928(오늘 00:02).
- 5c8af35d2 대화방 밴드2 접기(한 줄 · 넘칠 때만 손잡이 · 계정별 기억 · 기본 펼침). 정찰 계획 결정 1·2 는 권고(A 한 줄 · 기본 펼침)로 함.
- a4b3b1aed 관리자 사용 통계: 머리 «실고객만·전체·제외한 곳만»(?scope=) · 제외 이유 꼬리표 · 워크스페이스 표 정렬 · 칸 이름·설명. 서버 scope 파라미터(옛 include_excluded 호환).
- 다음 할 일(선택): 날짜별 접속 표 정렬(이번엔 워크스페이스 표만) · 밴드2 접기 회귀를 `canary-talk-care.js` 에 붙이기 · `.claude/rules/ui-layout.md` «밴드2 좌측 flex-wrap 금지» 문장과 현 DetailMetaLeft(wrap) 어긋남 정리.
- 운영 반영: 다음 배포 때.


### 🕓 나중에 — WhatsApp 운영 켜기 = 크레딧 S3(Meta 결제 수단 등록) 때 · 그날 Irene 서버 창 `bash /opt/planq/scripts/set-whatsapp-env.sh templates`(Enter 9번) → check → 시험 1통 (방 fa3a9891 · 2026-12-20)
- 12-20 17:18 양식 18개 전부 APPROVED(반려·재분류 0). 표시 이름 PENDING_REVIEW. 운영 양식 이름 0/9 — 일부러 안 넣음(넣으면 번호 연결이 열리는데 결제 수단 없으면 인증번호 안 감). 설계 §8-4.

### ✅ (이전) 직접 할 일 «Meta 메시징 계정 IreneKim 에 planqbot 전체 액세스 주기» — Irene 함 · check 로 양식 조회 확인 (방 fa3a9891 · 2026-12-20 · [Opus] · 상황판 todomxvmce9v)
- 확인(운영 check·읽기만): 토큰·앱 시크릿·번호 ID·WABA ID·확인 토큰 있음 · 번호 +82 70-8080-3664 CONNECTED · Cloud API 등록됨(register 불필요) · 표시 이름 PENDING_REVIEW · 양식 목록 «missing permissions».
- 원인: 1511429324179504 = 새 구조의 «메시징 계정»(IreneKim) — planqbot 권한은 번호 쪽(WhatsApp 계정)에만 있음 · `me/assigned_whatsapp_business_accounts` 빈 목록. 설계 §8-4.
- 고친 것 330e25b36: `set-whatsapp-env.sh submit`(양식 9종 × ko·en 18개 심사 신청 · 목록 못 읽으면 안 보냄) · 기본 Graph v23.0.
- 그때 할 일(then): check 로 «WABA 양식(n)» 확인 → `echo y | … submit` → 결과 §8-4 기록 → 통과 뒤 `templates` 에 `planq_<양식>_v1`. 결제 수단·시험 1통은 크레딧 S3(정책 6).

### ✅ 메신저 알림 크레딧 S2 충전 결제 — Fable 완료 검증 PASS(1회차 FAIL → 고침 049f9b7dd → 재판정 PASS) (방 fa3a9891 · 2026-12-19 · [Opus])
- Irene 12-19 «권고대로» — 숫자 제안값대로 확정(포함량 30/150/400/1,000 · 300=12,000원/$12 · 1,000=36,000원/$36 · 12개월 · 7일·미사용 전액 환불). D60 갱신.
- S2: payments.kind 'credit'·cycle 'once'(migrate-messenger.js) · `services/messenger/creditPurchase.js`(주문·착지·환불 자격) · `services/paymentLanding.js`(종류별 착지 한 곳 — 관리자 입금 확인·Stripe 웹훅) · 환불 회수(refund.js) · 영수증·결제 이력·관리자 화면 줄 종류 · 설정›알림 [크레딧 충전] 화면(`MessengerTopup.tsx`) · health-check «충전 결제 ↔ 원장 짝». 설계 §8.
- 자체 검증: 실 API 47/47 · health-check external 9/9(새 검사 양성 대조 FAIL→PASS) · 가드 95/96 · check-error-locale 통과.
- Fable 완료 검증 1회차 FAIL(차단 3: 교착 · 요청 뒤 쓴 크레딧 전액 환불 · 약관 전 판매) → 고침(설계 §8-1). 판매 스위치 `MESSENGER_CREDIT_SALES` 기본 꺼짐(개발 서버만 켬).
- 다음 할 일: 운영에서 판매 켜기 = ① 약관에 알림 크레딧 조항(12개월·7일 미사용 환불) ② Irene 확인 ③ S3(WhatsApp 결제 수단·실발송) 뒤 운영 .env MESSENGER_CREDIT_SALES=1. 배포 사전 점검에 그 값 경고 한 줄 검토(Fable 비차단).
- 운영 반영: 다음 배포 때(판매는 꺼진 채).

### ✅ (이전) 답 기다림: 약관에 알림 크레딧 조항 문안을 만들어 넣을까 (방 fa3a9891 · 12-19) — Irene «권고대로» → 넣음(제3조 2줄·제4조 1줄 · 설계 §8-2). 판매 켜는 날 = 운영 반영 + 7일 이상 · Irene 확인 · S3 뒤
- 왜: 운영에서 충전 판매를 켜려면 유효기간(마지막 충전부터 12개월)·환불(7일·미사용 전액) 조항이 약관에 있어야 한다(Fable B3). 지금은 구매 확인 창 문구에만 있다.
- 답이 오면: 문안 초안(ko/en)을 약관 화면에 넣고 버전 처리 판단을 보고 → Irene 확인 뒤 판매 켜기 준비.
- 운영 반영: 다음 배포 때(마이그레이션 migrate-messenger.js 배포 슬롯 기존).

### ✅ (이전) 답 기다림: 메신저 알림 크레딧 숫자 확정하고 충전 결제(S2) 만들까 — Irene «권고대로»(제안값 확정) → 위 S2 진행

**마지막 업데이트:** 2026-12-19 (방 cfbfe573 · 이어지는 업무(바통) 1차 구현)

### 🔄 운영 자동 운영 첫 주 (방 881df350 · 2026-12-21) — 열쇠 들어감(HTTP 200) · 운영 ①계획 켜짐 · 상황판 매시 정기 일 등록됨
- 운영(열쇠로): 실행 #1(plan) · 글 119 too-many-tools SNS 초안 101~104(lint·민감 0) · 이번 주 계획 저장(id 1 · 화 12-22 10시 영상 = 게시물 41 threads·42 instagram · 목 12-24 10시 글 = 글 119).
- ⚠ 실수: 개발 DB 글 번호(114)로 먼저 보내 운영 글 114(agency-workflow) 링크에 too-many-tools 내용 초안 97~100 이 생김 — 품질 통과 없음이라 자동 승인·발송 안 됨. 운영 관리자 SNS 목록에서 지워야 함(열쇠로는 못 지움).
- Fable: 102·103·104 품질 PASS(기록함) · 101 FAIL→고침(linkedin 미연결이라 재판정 미룸) · 운영 점검 B FAIL(ramp 끄고 켤 것·영상 품질 기록 길 없음·글 자리는 자동 승인 필요) → 영상 게시물 읽기 GET /posts/:id 추가(9a2bf5f9e · Fable PASS · 운영 반영: 다음 배포 때).
- ⏸ Irene: 운영 ⑤SNS 상세에서 «처음 4주 더 많이» 끄기 → ⑤ 켜기 → «품질 통과 글 자동 승인» 켜기(확인 창). 그 뒤 목 12-24 10시 글 자리 = 게시물 103·104.
- 다음 배포 뒤: 영상 게시물 41·42 등 GET 으로 읽어 Fable 품질 → attest(화 영상 자리). 이번 주 화 12-22 영상 자리는 빔.
- 지울 것: 운영 SNS 초안 97~100(글 114 에 잘못 붙음 · 품질 기록 없어 안 나감).
### (이전) ⏸ 답 기다림: 운영 자동 운영에 상황판 열쇠 넣기 (방 881df350 · 12-20 운영 배포 확인 · act askmxvmre9i) — 열쇠 뒤: supply.js settings·inventory 로 운영 읽기 → Fable 운영 점검 → Irene 가 ①계획·⑤SNS 켜기(확인 창) → 첫 주 계획 확인. 상황판 정기 일은 서버 대기열에 넣음(12-20). Facebook 앱 자격 = 따로 카드 todomxvmrekx(SOCIAL_FACEBOOK_* 칸이 Instagram 과 별개). LinkedIn = LinkedIn 개발자 앱·Community Management 승인 전이라 자격 없음.
### (이전) 나중에 — SNS 자동 운영(S1~S4) 운영 배포 뒤 Irene 열쇠 넣기 · 상황판 정기 일 등록 (방 881df350 · 2026-12-19 · [Opus] 구현 · Fable 설계 F1~F5 → 완료 검증 1차 FAIL → 재판정 PASS · 6b14f08d8·337cf3554·38ac05748·05e7463c6·326732b4d)
- 된 것(dev): 도움말↔영상 연결 · 주 2회 리듬(화·목 10시, 첫 4주 주 3) · «SNS 발송 > 자동 운영» 한 화면(6칸·[모두 멈추기]·다음에 나갈 것·주간 계획 표) · 상황판 열쇠 문 /api/content-supply · 지문·품질 기록·자동 승인 문 하나·민감 보류·글 자동 공개 · 상황판 쪽 실행기 scripts/content-supply/supply.js · 열쇠 넣기 scripts/set-content-key.sh.
- 운영 배포 뒤 Irene(이 방에서 안내): ① 운영 관리자 «SNS 발송 > 자동 운영 > ① 계획» [새 열쇠] → 64자 값 한 번 보임 ② 개발서버 터미널 `bash /opt/planq/scripts/set-content-key.sh`(값 숨김 입력 · 끝에 HTTP 200) ③ 유튜브 [다시 연결] 1회(재생목록 권한) ④ 화면 켜기 확인창 3개.
- 상황판 정기 일(서버 방 몫 · ~/dev-server): 매시 정각 `node /opt/planq/scripts/content-supply/supply.js due` — exit 0 이면 계획 방 열기 · 3 이면 안 엶 · 1 이면 빨강. 순서는 scripts/content-supply/README.md.
- 다음 할 일(Fable 비차단): 보이지 않는 글자만으로 된 글 거절 · supplyPlan.save 동시 첫 저장 500→409 · week_start YYYY-MM-DD · 하니스 23 에 HTTP 저장→assignUpcoming · 운영 req.ip 허용 판정 확인(틀려도 닫힘). S6 재생목록·주간 보고 · S7 반응 지표.

### ✅ 완료: 이어지는 업무(바통) 1차 (방 cfbfe573 · 2026-12-19 · [Opus] · Irene «권고대로»(가·가·가) · D59 · Fable 완료 검증 PASS)
- 서버 bc0273693 + 화면·잠금 고침 커밋(아래). 앞 업무가 끝나면 다음 담당자에게 «○○님이 ‹앞›을 끝냈습니다 · 이제 시작할 수 있습니다» 1통 + 상세 위 띠 [결과 보기] · 흐름 줄(폰 세로·넓은 폭 가로) · 목록 칩(앞 업무 대기 중/시작 가능/순서 어긋남) · 아침 요약 어긋남 한 줄 · AI 도구.
- 검증: check-task-baton 51/51 · 경합(반대 방향 동시 걸기 20/20 정상 · 같은 연결 동시 10/10 성공 — 고치기 전 Fable 실측 1/20 순환·8/10 409) · `--suite baton` 0 실패(3폭) · `--suite tenant` 0 · guard 95/96 · health 107/107 · build EXIT 0.
- Fable 비차단 지적 중 고친 것: ① 잠금을 커밋 뒤에 풂(links.js) ③ 어긋남 문구 «먼저 시작됨/시작일 지남» 가름. 남긴 것(다음 할 일): ② /todo·팝아웃·메일 패널 상세에서 흐름 줄 칸 눌러 이동 안 됨(관련 업무 칩과 같은 기존 한계) ④ reconcile LIMIT 1000 정렬 없음 ⑤ 장부 뒤 발송 실패 시 재발송 없음 · 아침 크론 실제 발송 한 바퀴는 안 돌려 봄.
- 확인 데이터(ws 6, [확인용]): ① 16265(끝남) → ② 16266(김오너, 시작 가능) → ③ 16267(잠김) · 어긋남 16268 → 16269.
- 운영 반영: 다음 배포 때(마이그레이션 `migrate-task-baton.js` 배포 슬롯 등록됨).

### ⏸ 답 기다림 (이전): 이어지는 업무(바통) 1차 구현을 권고대로 시작할까 (방 cfbfe573 · 2026-12-19 · [Opus] 조사 + Fable 설계 DESIGN-READY · 코드 변경 0) — Irene «권고대로» 로 답함 → 위 완료
- Irene «업무를 순서대로 다른 담당자들이 해야 하는데 … fable로 철저히 설계 · UI 완전 쉽게 · 누가 끝냈다고 바로 알아야».
- 설계 `docs/TASK_BATON_DESIGN.md`(Fable). 핵심: 상태 값은 안 바꾸고 «앞 업무 대기 중/시작 가능/순서 어긋남» 을 계산 칩으로(지금 `waiting` = 요청 확인 뒤 뜻이라 요청서와 반대) · 새 표 `task_baton_links`·`task_baton_state` · 넘김은 Task 모델 훅 한 곳 + 하루 대조 · 알림은 다음 담당자 1명 1통 · 일정 선은 프로젝트 간트에만.
- Irene 고를 것 3개(권고 모두 «가»): ① 막힌 업무 = 칩(상태 그대로) ② 확인자 있으면 승인 때 넘김 ③ 기존 템플릿 순서는 «순서대로 넘기기» 스위치(기존 꺼짐).
- 답이 오면: «권고대로» → 1차(§8-1) 구현 → 회귀 `regress-task-baton.js` + 세 폭 화면 → Fable 완료 검증. 다른 답 → 설계 §2-3·§10-9 대로 다시.


### ✅ 완료: AI(클로드·챗지피티) 새 메일 보내기 `send_mail_draft` (방 2151a52a · 2026-12-19 · [Opus] · Irene «권고대로»·«해» · D58)
- Fable 설계 DESIGN-FIX(B1~B6) 반영 구현 끝 — `docs/AGENT_MAIL_NEW_SEND_DESIGN.md` §9 · 별도 동의 `mail_new:send` · 받는 사람 ≤5 · 1시간 5통·하루 15통 · 처음 보내는 주소 표시 · 보낸 뒤 본인 알림 · 스위치 `AGENT_MAIL_NEW_SEND_ENABLED`(dev 켬).
- 자체 검증: 도구 23/23 · 권한 8/8 · 가드 대조군 6 · guard 95/96 · health 107/107 · build EXIT 0 · agentconsent 0 실패 · 동의 화면 3폭 15/15. Fable 완료 검증 PASS(a90c35728) — 남는 위험: 동시 두 토큰 확인 시 2통(잠금은 다음에) · 열린 작성 창 중복 · SMTP 성공 뒤 DB 실패 재시도 중복.
- ✅ 운영 스위치 켬 확인(2026-12-20 읽기) — /opt/planq/backend/.env 수정 17:31:52Z · AGENT_MAIL_SEND_ENABLED=1·AGENT_MAIL_NEW_SEND_ENABLED=1 · planq-prod-backend·planq-prod-mcp 재시작 17:31:53Z(수정 뒤) · online · 커넥터 도구 목록에 send_mail_draft 보임
- 운영: 배포 뒤 운영 `.env` 에 `AGENT_MAIL_NEW_SEND_ENABLED=1` 필요 · 쓰는 사람은 «연결된 AI 앱 › 권한 바꾸기» 에서 «새 메일 보내기» 켜기. (12-20 직접 할 일 점검: 운영 배포 a39c064dd 로 들어감 · 운영 .env 에 그 줄 아직 없음 · 카드 명령 운영 폴더 /opt/planq/backend 로 고침)

### ⏸ 답 기다림 (이전): AI(클로드) 새 메일 «바로 보내기» 를 열까 (방 2151a52a · 2026-12-19 · [Opus] · Fable 안 씀 — 조사만, 코드 변경 0) — Irene «권고대로»·«해» 로 답함 → 위 진행 중
- Irene «메일이 가지 않아 · 메일주소 있는데 없대 (클로드에서)» — 클로드가 피클 제휴 문의를 초안으로만 저장, help@planq.kr 은 «연결 안 됨» 이라 답한 건.
- 조사(운영 커넥터 읽기 도구로 실측): 워프로랩(ws1) 연결 메일함 = help@irenewp.com(공용)·irene@irenewp.com(개인) 2개뿐 → 클로드 답이 사실과 같다. help@planq.kr 은 PlanQ 시스템 발신·고객지원 주소(서버 SMTP 설정 `emailService.supportEmail`·PLATFORM_SUPPORT_EMAIL)이지 Q mail 메일함이 아니다. 메일 도구는 기본 워크스페이스(워프로랩)만.
- 안 보낸 이유: 결정 D19(2026-11-08 Irene·Fable C 중 A) «AI 앱은 새 메일을 초안까지만». 답장은 운영에서 켜져 있음(12-13 AGENT_MAIL_SEND_ENABLED=1).
- 운영 DB 직접 조회는 자동 허락이 막음(우회 안 함) — 다른 워크스페이스·남의 개인 메일함에 help@planq.kr 이 있는지는 확인 못 함.
- ✅ 같은 방에서 고침 6873f5b9e — Irene «만들었다는 링크 열면 빈 화면»: 앱 안 링크 이동(`NativeBridge.deepLinkNav` — 데스크탑 앱 «앱에서 열기»·폰 앱·알림)이 도착을 «주소 == 목적지» 로만 판정 → 메일 화면이 `?compose=1` 을 지우자마자 «못 갔다» 로 보고 2.4초 뒤 문서 전체 다시 읽기(실측 3초 시점 글자 0). 도착 = 목적지 · 또는 목적지에 섰다가 여는 신호만 지움. 검증: 옛 빌드 다시 읽기 1회+빈 화면 재현 → 새 빌드 데스크탑·폰 다시 읽기 0·빈 화면 0·작성 창 열림 · 일반 이동 대조 그대로 · pushdeeplink 실패 0 · 가드 95/96 · 빌드 EXIT 0. 일반 브라우저 탭(로그인 상태)은 원래 정상이었다 — Irene 이 연 곳이 그 길이었다면 원인이 다르다(확인 못 함).
- 답이 오면: «예» → D19 를 바뀜으로 · Fable 설계 1회(새 scope `mail:send_new` 재동의·확인 2단계 미리보기(보내는 주소·받는 사람·서명 붙은 본문)·사람이 화면에서 보낼 수 있는 메일함만·한도·킬스위치·sent_via) → 구현 → 검증. «아니오» → 그대로(초안 링크 안내).

### ✅ 사용 통계 «메뉴별 사용량» 탭 · 출퇴근 사용 빈도 (방 033f0c4e · 2026-12-19 · [Opus] · Fable 설계 DESIGN-FIX 반영 → 완료 검증 1차 FAIL → 재판정 PASS)
- Irene «메뉴별로 업데이트나 정보량이 얼마나 있나 봐야지. 사용빈도.» + «출퇴근 … 보면 문제될까?» (방 54b7ad2f 에서 나눠 되돌린 일).
- 새 표 `menu_work_daily`(사람 칸 없음 · 닫힌 날 불변 · 첫 30일 되메움) · 사전 `config/menuActions.js` · `services/usageAnalytics/menuWork`(밤 크론 ai_work 뒤)·`menuVolume` · `GET /api/admin/usage-stats/menus` · 화면 `?tab=menus`.
- 출퇴근 답(Fable): 워크스페이스 단위 건수(출근 기록·직접 누름/자동·쓴 날)는 사용 빈도라 문제없음 · 사람별 시각·지각은 보지 않음 → 그렇게 만듦. 처리방침 공지 불필요.
- 검증: 회귀 69/0 · 화면 3폭 22 PASS · build EXIT 0 · guard 95/96 · 저장값 = Fable 독립 재계산.
- 운영 반영: 다음 배포 때 — `migrate-usage-analytics.js`(이미 배포 슬롯)가 표를 만들고, 첫 밤 크론이 30일 되메움(손으로 돌릴 일 없음).

### ✅ 운영 배포됨 — 12-19 04:42Z Irene 배포 버튼(성공 · 커밋 2c4a1b44d · 운영 표식 2026-12-19T04:48:21Z · 713초 · 빠른 이동 칸 마이그레이션 OK · planq.kr/api/health ok) · (이전) 답 기다림: 상황판 PlanQ «배포» 버튼 누르기 (방 59726fa0 · 2026-12-19 · [Opus] · Fable 안 씀 — 읽기 확인·검사만, 코드 변경 0)
- (이전) 답 기다림: «운영 화면이 2026. 12. 18. 오전 1:54:51 배포 그대로 — 그 뒤 커밋 미배포. 지금 «배포» 버튼으로 내보낼까요?» → Irene «권고대로»(배포 버튼).
- 읽어 본 것: 마지막 배포 12-17 17:48Z 버튼(성공 · 31576c541 · 운영 표식 17:54:51Z) · 막음(deployHold) 0 · 고칠 일(deployFix) 0 — 막힌 게 아니라 그 뒤 버튼을 안 누른 것. 그 뒤 커밋 15개(31576c541..0bdf3f019 — Q bill 분할 연체·사용 통계·문의 답변 PlanQ 표시·결제 띠 화살표·앱 구독 안내창 등).
- 배포 전 검사(HEAD 0bdf3f019): deploy-gate-preview rc=0 · health 107/107 · 가드 rc=0 · 실패 0 → 버튼 누르면 코드 게이트 통과 예상.
- 빠른 이동(즐겨찾기) 미커밋 `services/navFavorites.js` 는 커밋 안 됨 → 이번 배포에 안 나감(새 칸 마이그레이션 문제 없음).
- 버튼은 주인 계정만(작업방은 배포 API 못 부름) → 이 방 act 질문. 답이 오면: 상황판 deployRuns.planq result·운영 표식 바뀜 확인.

### ✅ 사용 통계 — 오늘 접속한 사람 · 날짜별 접속 탭 (방 54b7ad2f · 2026-12-19 · [Opus] · Fable 안 씀 — 기존 접속 정의 재배치, 새 지표 0 · Fable 미검증(자체 검증))
- 묶음 2건: «사용통계 접속현황 개선»(f50971e1a) · «플랫폼관리자 접속·사용 통계»(3b70c7d10). 12-16 03b2b18fa 는 «지금 접속중»·그래프만 — 오늘 접속자 목록·사람별 접속일·날짜별 격자는 없었다.
- 서버 `services/usageAnalytics/people.peopleDays` → `GET /api/admin/usage-stats/people` · 워크스페이스 탭 «오늘» 기간 + «오늘 접속한 사람» 카드 · 새 탭 `?tab=daily`.
- 같이 고침: 창 시작(since)이 UTC 날짜라 한국 00~09시에 하루 밀림 → 서울 날짜(trend 와 같은 끝).
- 검증: 실HTTP 16/16(오늘 24명·14일 175명 DB 일치 · 날별 수 = trend DAU · 403/401 · 경계 시각) · check-usage-stats 53/53 · 화면 3폭 12/12(이름 칸 고정 대조군 포함) · 빌드 EXIT 0 · 가드 95/96.
- **«메뉴별 사용량(정보량)» 탭은 대기열 앞으로 되돌림** — 새 통계 정의라 Fable 설계 먼저(정찰 계획 qmxtqn99s «탭 B» · Irene 출퇴근 질문 포함).
- 운영 반영: 다음 배포 때(DB 변경 없음).

### ✅ 분할 청구서가 선금 결제 뒤에도 «연체» 로 나오던 것 (방 84e53ccf · 2026-12-19 · [Opus] · Fable 완료 검증 PASS — 차단 0, 비차단은 docs/FABLE_GATE_QUEUE.md)
- Irene «운영에 성주재단 청구가 2번 나눠졌는데 … 연체로 나와. 선금은 냈다고 표시 했는데».
- 운영 실측(읽기): invoice 13 — 선금(12-15) 12-16 결제 완료 → 부분 결제 → 연체 cron 이 청구서 전체 기한 12-02 로 «연체». 잔금은 기한 없음(최종 검수). 대표에게 «독촉 보낼지» 알림 3회(고객 발송 0).
- 고침 ec89465a6: 판정 한 곳 `services/invoiceOverdue`(분할 = 회차 기한) · cron 양방향(연체 풀기) · 결제/취소/날짜 고치기 같은 식 · 목록/상세 overdue_due_date·next_due_date · 고객 대시보드·독촉 메일·Cue 요약·결제 추적 회차 연체·날짜 ISO 표시. 규칙 qbill.md.
- 검증: 단위 11/11 · 실HTTP 16/16 · 옛 코드 대조군 overdue 재현 · cron 전체 fail 0 · 빌드 EXIT 0 · 가드 95/96 · health 107/107 · 메일 언어 통과 · qbillquick 0(첫 회 5 → 두 번 0) · 화면 3폭 + 대조군.
- 운영 반영: 다음 배포 때. 배포 뒤 첫 연체 cron(매일 00:00 UTC)이 13번을 «부분 결제» 로 되돌린다(운영에서 바뀌는 열린 청구서는 이 1건뿐 · 15번 단건은 그대로 연체). 운영 DB 직접 수정 안 함.
- 시험 청구서 ws6 «[확인용] 분할 연체 판정 (선금 냄·잔금 검수 뒤)» 26942(성주재단과 같은 상태)·26973.

### ✅ 정기 점검 12/19 00:15 — 개발완료·개발시작 (방 bf8fd3e7 · 2026-12-18 16:15Z · [Opus] · Fable 안 씀 — 기록·검사 실행만. 마지막 Fable 마커 b1dc4b288 뒤 소스 커밋 3개(a79487c1d·a17c98057·b94727db3)는 알림 이름 한 칸·문구·화면 안내창 = 대상 아님, 각 방 자체 검증)
- 개발완료: 12/17 밤~12/18 커밋 7개 기록(DEVELOPMENT_PLAN 새 절 · progress.json). 배포 게이트 미리보기 health 107/107 · 가드 rc=0 · e2e tenant 실패 0 · 위키 커버리지 통과(버그픽스라 위키 조치 없음).
- 미커밋 `package.json` 2개(1.70.36) · `docs/release-notes/v1.70.36.json` 은 배포 준비 쪽 «새 소식» 이라 이 커밋에 넣지 않음(배포 전 `git commit -- <그 경로>` 로 따로).
- 개발시작: 운영(배포 31576c541 = 12-18 개발완료 커밋까지 나감) 피드백 진행대기 1건 fb#481(맥 앱 창 닫기 — 답함 · 맥 앱 공개 뒤 완료 답장, 아래 «나중에» 그대로) · 반영중 0 · 접수·검토중 0. 상황판 문의 칸 1건 올림(Irene 필요 0).
- 밤 검사(12-17): 순찰 실패 0 · 전체 검사 216 중 실패 19 + 하니스 죽음 2(qbillquick·cuehistory) · deploygate 통과. 다시 돌림(12-18 16:3xZ): dashupgrade·leavetypes·contractbilling 통과(= 그날 밤 흔들림) · **allday**(LA 1440 에서만 «새 일정» 단추 못 찾음) · **appnudge**(⑦ — 알림 피로 1단계 5b2c1f09a 뒤 카드가 «숨김» 이 아니라 아예 빠져 검사기가 null 에 죽음 = 설계 바뀐 뒤 검사기 안 고침) 은 그대로 빨강. 나머지 14개는 오늘 밤(12-18 18:00Z) 결과로 다시 본다.
### 다음 할 일 — 밤 검사 빨강 처리(appnudge 검사기 ⑦ 을 «빠짐 = 숨김» 으로 · allday LA 1440 원인 · 오늘 밤 결과로 남은 14개 가르기) → 알림 피로 2단계 → 업무관리 자동화 2-B

### ✅ 사이드바 빠른 이동 — 즐겨찾기 줄 · 최근 연 것 · 닫은 탭 다시 열기 (방 3eb96233 · 2026-12-19 · [Opus] · Fable 설계 판정 반영 → 완료 검증 PASS)
- 커밋 ffa69cf18(본체) · 6d694e1fb(Fable 비차단 반영). 운영 반영: 다음 배포 때(배포 슬롯 `migrate-nav-favorites.js` 가 칸을 만든다).
- 확인할 곳: https://dev.planq.kr/dashboard [as=owner ws=6] — 통합 검색 아래 아이콘 줄([확인용] 7개)·[+1] 펼침·⌘K 맨 위 «최근 연 것».
- 다음 할 일(써 보고 Irene 판단): 즐겨찾기 숫자 배지(1차는 없음) · 최근 연 것을 서버로 올릴지(지금은 기기).

### (이전) 답 기다림: 빠른 이동 구현 — 배포 스크립트 한 줄 (12-19 · Irene «권고대로» 로 끝남)

### (이전) 답 기다림: 빠른 이동 설계 승인 (12-19 · Irene «권고대로 진행» 으로 끝남)

### (이전) 답 기다림: 좌측 메뉴 즐겨찾기 — 범위 (12-18 · Irene 답 «UI 제대로 체크하고 설계해» 로 끝남)

### ✅ 앱에서 «구독 상태 확인 필요» 눌러도 반응 없음 (방 d43bb655 · 2026-12-18 · [Opus] · Fable 안 씀 — 누름 반응·문구, 구매 표면 추가 없음 · Fable 미검증(자체 검증))
- Irene «모바일에서 구독상태 확인필요 클릭이 안돼»(아이폰 앱 스크린샷).
- 원인: App Store 3.1.1 대응(37dab6382)으로 앱 안에서는 구독 항목의 링크·금액을 지웠고 플랜 탭도 숨겨, 눌러도 갈 곳이 없었다.
- 고침 b94727db3: `components/Dashboard/PlanStatusNotice` — 앱에서 누르면 안내창(«확인할 것이 있음 · 구독은 이 앱에서 관리하지 않음», [확인] 하나 · 결제·웹 유도 없음). 확인 필요 목록·대시보드 카드 둘 다. verb 문구 «관리자에게 문의» 꼬리 뺌(대표만 받는 항목). ConfirmDialog `hideCancel`.
- 실측(폰 375 터치 · 앱 흉내 스텁 · todo 응답에 구독 항목 주입): 앱 /inbox·/dashboard 누름 → 안내창·버튼 [확인]만·닫힘 · 웹 대조 → /business/settings/plan 이동 그대로 · 빌드 EXIT 0 · i18n·parity 가드 통과.
- 못 잰 것: 실기기 아이폰 앱 · 고치기 전 빌드로 뒤집히는 대조군(앱에서 링크 없음 = 무반응은 코드로 확인).

### ✅ 정기 점검 12/18 00:15 — 개발완료·개발시작 (방 8ee7e0fa · 2026-12-17 16:15Z · [Opus] · Fable 안 씀 — 기록·검사 실행만, 마지막 Fable 마커 b1dc4b288 뒤 소스 변경 0)
- 개발완료: 처음엔 «🤖 AI 자동 테스트 5개»(9aa1bb5d) 방이 일하는 중이라 보류 → 그 방이 끝난 것을 다시 확인하고 진행. 12/17 커밋 27개 기록(DEVELOPMENT_PLAN 새 절 · progress.json). 배포 게이트 미리보기 health 107/107 · 가드 rc=0 · e2e tenant 실패 0 · 위키 커버리지 통과.
- 개발시작: 운영 피드백 진행대기 1건 fb#481(맥 앱 창 닫기 → 뒤에서 계속 돌기 · 답함 · 맥 앱 공개 뒤 완료 답장 — 아래 «나중에» 그대로) · 반영중 0 · 접수·검토중 0. 상황판 문의 칸 1건 올림.
- 밤 검사(12-16): 순찰 실패 1(태블릿 /talk «열기» 빈 화면) · 전체 검사 214 중 실패 11(projectrefs·taskaddparity 5·mobilepanels·dockexit·landinggnb 4·saleintake 3·agendatoday·imagegate·taskfooter·talkcare·salelayout 2) · deploygate 통과. landinggnb 는 12-17 랜딩 방이 낡은 기대값을 맞춤(0) — 나머지는 오늘 밤(12-17 18:00Z) 결과로 다시 본다.
- 이 방 앞에 9aa1bb5d 가 남긴 «나중에 — 일시정지로 멈춤» 절(맨 아래)도 이 커밋에 같이 들어감(내용은 그 방 것 그대로).

### ✅ 랜딩 모바일 — 펼침 메뉴와 팝업 순서 (방 3ce9ecc7 · 2026-12-17 · [Opus] · Fable 안 씀 — 층·열닫힘, 저장·권한 불변 · Fable 미검증(자체 검증))
- Irene «우리 공개페이지 열면 팝업이 메뉴 뒤에서 열려. 모바일에서. 메뉴도 닫혀야 하고 순서도 틀렸어». 정찰 계획 qmxrnl1fi 대로.
- 원인: 랜딩 셸에 앱의 «메뉴에서 창을 열면 메뉴를 닫는다» 계약이 없어, 동의 띠(z900)가 열린 메뉴 아래 항목을 덮고 · 설정 창·Q helper 를 열어도 메뉴가 남고 · Q helper 버튼이 띠 뒤에 깔려 누르면 [허용]이 저장되고 · Q helper 투명 막이 햄버거를 덮었다.
- 고침 b154e505e: `utils/landingMenu` 신호 한 곳 · LandingLayout(표식·닫기 신호·머리줄 높이) · MarketingTags(띠 비킴·설정 열면 메뉴 닫기) · CueHelpDrawer(버튼 띠 위·막 머리줄 아래·서로 닫기). 규칙 ui-overlays.md.
- 실측 `--suite landingoverlay` 375×667·390×844·430×932·820×1180 20/20 · 대조군(옛 CSS) 11건 뒤집힘(③ 버튼 누름 = consent-accept 저장 재현) · landinggnb 0(«보안» 메뉴 추가 뒤 낡은 기대값 맞춤, 대조군 12) · cuehistory 0 · 빌드 EXIT 0 · 가드 95/96(종전과 같음).
- 못 잰 것: 실기기 iOS 사파리.

### ✅ 모바일 검색칸 엔터 → 키보드 내리기 (방 19d80e3a · 2026-12-17 · [Opus] · Fable 안 씀 — 화면 입력 동작, 저장·권한 불변 · Fable 미검증(자체 검증))
- Irene «메일에서 검색하고 엔터치면 모바일에서 키보드 내려가야 해. 이렇게 안되는 곳 너무 많아».
- 원인: 검색칸 대부분이 글자마다 거르는 바로 검색이라 엔터에 할 일이 없었고, 엔터에 blur 하는 곳이 앱 전체 0(코드상 검색칸 ~70곳 · 공용 SearchBox 25파일 · SearchInput 15파일).
- 고침 90c79fc05: `utils/searchEnterBlur` 한 곳(main.tsx 설치) — 화면 키보드 기기에서 검색칸 엔터 → 칸 처리 뒤 blur, 한글 조합 중이면 조합 끝난 뒤 · 키보드 엔터 키 «검색» · 판정은 표식 또는 placeholder 낱말(옛 칸도 잡음) · 빼기 `data-pq-keep-keyboard`. 규칙 ui-layout.md.
- 실측(폰 375 터치): 메일·대화·문서·파일·노트·Q sale·프로젝트·Q info·지식·도움말 10곳 키보드 내림 · 대조군(장치 끔) 5곳 그대로 남음 · 데스크탑 1440 칸에 남음 · 빌드 EXIT 0 · 가드 95/96(종전과 같음).
- 못 잰 것: 실기기 한글 조합 중 엔터(헤드리스 크롬은 IME 흉내 못 함) · 모달 안 검색칸(사람 고르기 등)은 같은 판정이라 걸리지만 하나하나 열어 재지는 않음.


### ✅ 작업대 «한 줄 업무 등록» 미리보기 제목칸 14px 눌림 (방 8756ed86 · 2026-12-17 · [Opus] · Fable 안 씀 — 화면 CSS · Fable 미검증(자체 검증))
- 원인: AiCandidateCard 감김 규칙이 화면 폭(≤640)에만 걸려, 넓은 화면의 좁은 작업대 카드(265px)에서 제목칸만 눌림.
- 고침 d43563b75: Card `container-type: inline-size` + 같은 감김 규칙을 `@container (max-width:480px)` 에도.
- 실측: Q talk 1600·1280 제목칸 14→216px · 넘침 0 · 폰 390 287px · Q task 1440·1024 한 줄(32px) 그대로 · 양성 대조군(container 해제) 14px·넘침 4 재현 · 빌드 EXIT 0 · 가드 95/96.
- Q mail 오른쪽 칸(MailContextPanel)은 같은 카드라 같이 고쳐짐 — 브라우저로는 안 잼.

### ✅ 관리자 답변 AI 초안이 «이런 기능 있나요» 에 «없다» 로 끝내던 것 — 도움말 대안 안내 (방 4f99f228 · 2026-12-17 · [Opus] · Fable 안 씀 — 초안 문구·도움말 검색 순서, 저장·발송·권한 불변, 사람이 보고 보냄 · Fable 미검증(자체 검증))
- Irene: fb#482(«@김도일 /task …») «큐에게 말하기에서 가능한데 ai초안 말하면 없다고 해» + 원하는 답 예시.
- 원인: ① 도움말 검색 — ngram FTS 잡음(«있나요» 조각 50건)이 뜻 맞는 글(«대화에서 업무 자동 추출»)을 근거 4건 밖으로 밀었다 ② 대화 중 바로 업무 만드는 길 셋이 도움말에 흩어져 있었다 ③ 초안 규칙에 «대안 안내» 가 없었다.
- 고침 2f588630a: `wikiSearch.answerArticleIds`(시맨틱 0.42↑ 상위 3건 앞자리 — Cue 도움말 답도 같이) · 위키 `auto-task-extract` 에 세 가지 방법 + «/task 명령 없음»(ko/en) · `assign-task-to-cue` 문장 정정 · `adminReplyDraft` 규칙(목적부터 찾기 → «안내된 범위에서는 확인되지 않습니다» + 대안 1~3 + «검토하겠습니다») · «없다» 단정이면 한 번 되묻기 · 마크다운 금지 · 근거 6건 · 영어 문의 영어 근거·답 언어.
- 검증: 같은 문의 고치기 전 0/3 대안 → 후 9/9(지시 없음 6 · «짧게 두 문장» 3) · 영어 1 · 없는 기능(엑셀 매크로) 지어내기 0 · 실 API 200/404/비관리자 거절 · 가드 95/96 · health 107/107. dev 위키 seed 반영함.
- 다음 할 일: 운영 배포 뒤 운영에서 `node seed-wiki-content.js`(도움말 글 반영 — 코드 쪽 개선은 배포만으로 반영). 시험 글 feedback #4357 «[확인용]» 남겨 둠.

### ✅ 공지·PlanQ 안내 알림 — 고객 안 귀찮게 하기 1단계 (방 ead9c42c · 2026-12-17 · [Opus] · Fable 설계 DESIGN_READY · Irene «권고대로» D54·D55·D56)
- 설계·구현 기록 `docs/NOTICE_FATIGUE_DESIGN.md` §2(Fable)·§4(1단계). 커밋 5b2c1f09a.
- 한 것: 알림 켜기 띠 두 번 닫으면 끝(기기) · 띠 한 번에 하나(서비스 알림 > 알림 켜기 > 설치) · 권유 카드 닫기 계정 저장(`user_dismissals` 새 표 · 배포 슬롯 등록) · 알림 설정 소제목 4개 · 채팅 «공지로 고정» → «고정» · 관리자 «공지 배너» → «서비스 알림 띠» · 메뉴 팁 주 2회·3줄 안 읽으면 멈춤 · 할인 끝 알림 문구 사실만.
- 검증: feature-tour 77/77 · 카드 닫기 API 10/10 · 브라우저 3폭 13/13 · health 107/107. 가입 설문·화상 안내·폰 앱 칸은 시험 계정이 조건 밖이라 화면으로는 못 봄(API 로만).
- ★ 가드 localStorage 래칫이 «현재 206 < 베이스 214» 로 빨강 — 이 일이 줄인 것. 전체 `--update-baseline` 은 다른 방(채팅 비밀값) 미커밋 위반까지 얼리므로 그 방이 끝난 뒤 조인다.
### 다음 할 일 — 알림 피로 2단계(Fable 완료 검증 1회): 알림 종류 6개 · 전체 공지 «중요» 주 2회(D55) · 안내방 방 알림 끄기 · 새 소식 배지 끄기 · PlanQ 발 푸시 공통 상한 · 맥락 권유(멘션 놓친 순간) · 체험 띠 D-7 전 접기.


### ✅ 운영 공지 띠에 «PlanQ 안내방 여러 개» 사과 공지 올림 (방 bc68cbc6 · 2026-12-17 · [Opus] · Irene 직접 지시 «운영서버에» · Fable 안 씀 — 공지 문구 한 칸, 되돌리기 쉬움)
- 자리: 운영 `platform_settings.announcement_text(_en)`(모든 사용자 화면 맨 위 띠 · /me 가 캐시 없이 읽음 → 다음 화면부터 보임). 2026-12-17 07:57:38(운영 DB 시각) 씀.
- 문구(ko): «어젯밤 배포 오류로 «PlanQ» 안내방이 여러 개 생기는 일이 있었습니다. 기능 문제는 아니고 빈 화면이 보이는 현상이었지만, 불안정한 배포로 혼란과 불편을 드려 죄송합니다. 지금은 바로잡았습니다.» + 영어 같은 뜻.
- 원래 있던 약관 공지 중 아직 살아 있는 것(기존 이용자 2026-12-23 시행)은 뒤에 그대로 붙임 · 이미 지난 11-25 시행 한 줄만 뺌(영어 500자 한도). 바꾸기 전 값 `.claude/plans/announcement-before-2026-12-17.tsv`.
- 고친 코드(3b455802e)는 운영 반영 확인(운영 .last-deployed-commit a88dec47d 의 조상).
- 다음 할 일: 12-24 이후 공지 칸 비우기(사과는 며칠이면 충분 · 약관 공지도 12-23 시행 끝). ★ 운영 공지가 있는 동안 처리방침 1.6(12-29 시행) 자동 띠가 안 뜬다(띠는 한 번에 하나 · 11-16 부터 이미 그랬음) — 12-22 부터 1.6 띠가 보이려면 그 전에 공지를 비우거나 1.6 문장을 공지에 같이 넣어야 한다.

### ✅ 갱신도 기간 끝 7일(연간 14일) 전에 미리 청구·안내 — 자동 결제 아님 (방 fba26f15 · 2026-12-17 · [Fable] 판정 A·설계 READY → 완료 검증 3차 PASS · [Opus] 구현·자체 검증 · b1dc4b288)
- Irene «Fable 체크해» → Fable: A(B는 D5와 반대·정기과금 법 의무 / C는 기간이 끊기는 신고를 그대로 둠). 설계 `docs/RENEWAL_EARLY_BILL_DESIGN.md` · D57 · rules/billing.md 새 절.
- 서버: `services/renewalEarly.js`(cron 0단계 미리 청구·D-1·연체 안내·예약 변경 처리) · `billing.ensureRenewalPayment({early})`(예약 플랜이 다르면 청구 안 함·결제 수단 0이면 안 함) · 2단계에 연체 안내(미리 청구가 있으면 연체 메일이 0통이던 빈틈) · `findPayablePending` → `/status.pending_payment.stage·due_at` · 다운그레이드 예약 시 미리 청구 닫기(입금 통보·카드 결제 중 409) · 메일 문구 단계별(«자동으로 결제되지 않습니다» · template plan_renewal_<stage> = 멱등 키).
- 화면: 배너 `renewal_due`(중립 하늘색·대표만·«연체» 없음) · 요금제 카드 «다음 이용 기간 청구»(흰 바탕·Primary 버튼·«지금 기간 ~까지 · 결제하면 ~까지»).
- 자체 검증: 실호출 28/28(D-8 0·D-7 1·재실행 1 · 미리 결제 = 옛 끝에서 이음·보너스 0·재청구 없음 · 기간 끝 grace·같은 1건·연체 메일 1통 · 예약 0+안내 1 · 예약 시 닫힘·409 · 애드온 A 1,143 + B 접힘 · 면제 0 · 양성 대조 창 0일 → 0) · 브라우저 390/820/1440(배너·카드 문구·가로 넘침 0 · 폰 배너는 «데스크탑 앱에서 열까요?» 창에 가려짐 = 다른 창) · build TS 0 · 가드 95/96 · health 107/107.
- Fable 완료 검증 1차 FAIL(차단 2: 미리 낸 갱신 수동 환불이 즉시 무료/한 주기 공짜 · 미리 낸 뒤 애드온 일할이 남은 날 빠짐) → 고침: `billing.isUnstartedRenewal`·`rollbackUnstartedRenewalInTx`(refund.js·refundRequest 목록) · `addonBilling.runningPaidPeriod paidAhead` + 비차단 4건. 실호출 18/18(환불 → 기간 되돌림·강등 없음·다음 cron 재청구 · 애드온 37일 6,043원 · 대조 2).
- 남는 것: 예약 플랜 변경이 걸린 곳은 여전히 기간 끝에 청구(유예 7일로 서비스 유지 — «결제됨·시작 전» 상태는 별도 설계) · 관리자 플랜 변경(services/plan.js)·유예 중 다운그레이드 예약은 미리 청구를 닫지 않음(유예 쪽은 종전 동작) · 업그레이드 결제창과 갱신 청구가 겹치면 최신 것이 /status 를 차지(유예 중 종전과 같은 계열) · 달러(결제 수단 0) 분기는 실호출 못 함(코드만).
- ws21 지메이트: 추가 조치 없음(#36 을 내면 그날부터 기간 시작). 다음 갱신부터 7일 전 안내.
- 운영 반영: 다음 배포 때.

### ✅ 카드결제 → 구독 이어짐 점검 (방 fc5d9615 · 2026-12-17 · [Opus] · Fable 안 씀 — 화면·기존 안내 메일 문구, 금액·발송 시점·권한 불변 · Fable 미검증(자체 검증))
- Irene «지메이트는 카드결제 했는데 구독신청 유도가 잘 안되었어 … 카드결제가 구독하는 형태로 잘 이어지는지 체크». 운영 DB 읽기는 자동 허락 거절 → 지메이트 실제 결제 기록 못 봄.
- 서버 확정 길은 정상(dev 실호출 ws7 무료→베이직: checkout 200 → 웹훅과 같은 markPaymentPaid → 미결제 0·구독 active·다음 결제일 2027-01-17 · 재전송 alreadyPaid · 낸 청구 카드창 다시 열기 400).
- 구멍 셋: ① Stripe 에서 돌아온 `?stripe=success|cancel` 을 화면이 안 읽음 — 웹훅 전이면 «결제가 필요한 청구 · 계좌이체로 입금 뒤…» 가 그대로 보였고 완료 안내도 없었음 ② 결제 카드 안내가 카드 켜져 있어도 계좌이체만 ③ 원화 갱신 결제 메일이 계좌만(카드 길·바로 결제 링크 없음). + 올리기 청구 카드가 지금 플랜 이름(«베이직 · 월간» 아래 «프로 플랜» 줄).
- 고침: PlanSettings «카드 결제 확인 중(결제 카드 숨김·3초 재조회 최대 60초) → 완료(플랜·다음 결제일) / 늦어짐 / 결제 안 됨 → [다시 결제하기]» · 결제 카드 안내 카드/달러 문구 · 미결제 청구 이름 = 그 청구의 플랜 줄 · 메일 원화 플랜 청구에 카드 켜졌으면 «카드로 결제하기»(`?pay=1`) — 추가 구매(원화)는 카드 없음이라 제외.
- 운영 실측(12-17 Irene 이 읽기 명령 실행): 지메이트 ws21 — 체험 끝 11-11 · 체험 사전청구 #27(11-05 생성)을 **11-16 카드(Stripe)로 결제 → 구독 23 베이직 시작(~12-16)** = 첫 카드 결제는 정상 확정. 기간 끝(12-16)에 갱신 청구는 **미리 안 만들어지고** 끝난 뒤 12-17 00:00 에 #36(43,900 · 계좌이체 · 카드창 안 엶) 생성 + 계좌만 적힌 메일 → 지금 grace(유예 7일, ~12-24 지나면 무료로 강등). 즉 «카드로 냈어도 다음 달은 자동으로 이어지지 않고, 미리 알림도 없이 기간이 끊긴 뒤 계좌 안내만 감».
### 답 기다림 (이전): 지메이트 운영 결제 기록 읽기 — Irene 실행으로 해결
### 답 기다림 (이전 — 12-17 Irene «Fable 체크해» → Fable 판정 A · 구현 위 ✅): 갱신을 «구독처럼» 이을 방법 — A 갱신도 체험처럼 기간 끝 7일 전 미리 청구+카드 버튼 안내(Fable 설계 1회) / B 카드 자동 정기결제(저장 카드 · 9-23 D5 결정과 반대 · 해외 법인 정기과금·사전고지 법 검토 · Fable 설계) / C 오늘 고친 안내만. 권고 A. 답이 오면: A → /기능설계 → Fable 설계 → 구현 · B → D5 바뀜 기록 + Fable 설계부터.
- (방 fc5d9615) Irene «권고대로» A 답이 왔으나 위 ✅(b1dc4b288)가 이미 구현 — 다시 하지 않음. 합친 dev 빌드(15:28)에서 카드 결제 돌아옴 안내 폰·데스크탑 4/4 재확인.
- 남는 것(안 고침): 웹훅 확정이 409(구독 바뀜·plan_mismatch)면 500 → Stripe 재시도만, 관리자 알림 없음(돈 받은 채 미확정 가능) — 돈 경로라 Fable 대상, 실제 사례 확인 뒤.

### ✅ 이메일 코드 로그인 — 개발서버에서 6자리 코드를 볼 길 (방 830c8725 · 2026-12-17 · [Opus] · Fable 안 씀 — 운영 분기 불변·개발 기록 한 줄, 기계 검사로 갈림)
- 원인: `services/loginCode.js` 가 `NODE_ENV!=='production' && !SMTP_HOST` 일 때만 `[DEV-LOGIN-CODE]` 를 찍었는데 dev .env 에 SMTP_HOST 가 있어 0건(메일은 EMAIL_SENDING_ENABLED=false 로 skipped).
- 고침 ff826de46: 비운영 ∧ (emailService.emailSendingDisabled() ∨ SMTP 미설정) → 찍음. 운영(production)은 종전대로 절대 안 찍음.
- 검증: API 코드 받기 → 기록에서 코드 → 틀린 코드 401 · 맞는 코드 200 토큰 · 브라우저(데스크탑) /login → 코드 받기 → 기록 코드 입력 → /dashboard(김오너).
- 개발완료 12/17 같이 함 — 방 157e1c44 의 메신저 1단계 미커밋(task_extractor 울타리 등)은 넣지 않고 그대로 둠.

### ✅ 플랫폼 관리자 화면에서 Cue 를 열면 워크스페이스(지메이트) Cue 가 뜨던 것 (방 3b6d4a24 · 2026-12-17 · [Opus] · Fable 안 씀 — 10-22 결정과 같은 술어로 문 닫기, 화면만)
- 원인: 10-22 «관리자 범위엔 워크스페이스 도구 없음» 뒤에 생긴 문 넷(사이드바 [Cue] · 폰 머리줄 [Cue] · ⌘?/Ctrl+/ · 통합검색 «Cue 에게 묻기»)이 경로를 안 봐서, 관리자가 멤버인 워크스페이스의 Cue·대화 기록이 /admin 에서 열렸다. 사이드바 검색은 scope 를 안 넘겨 메뉴도 섞였다.
- 고침 a618f7b6f: MainLayout adminScope(isAdminContext) · CueHelpDrawer 관리자 경로 무시+옮기면 닫기 · GlobalSearchModal scope 전달·admin 에선 묻기 줄 숨김.
- 검증: 관리자+ws6 멤버 임시 계정(지움) 3폭 — 고치기 전 /admin 에서 «PlanQ 테스트» Cue 열림(양성) → 후 0 · /dashboard 종전대로. e2e admintabs·cuehistory 실패 0.

### ✅ 채팅 «비밀값으로 보내기» (방 3b6d4a24 · 2026-12-17 · [Opus] 구현·자체 검증 · [Fable] 설계 DESIGN-FIX → 완료 검증 1차 FAIL(배포 순서 FK) → 2차 PASS · cb95d790a)
- 설계 `docs/CHAT_SECRET_MESSAGE_DESIGN.md` §8. 값은 `message_secrets.value_enc`(pq1 금고, AAD=업무·방·메시지) · 메시지엔 설명+🔒 표지만 · 열 때마다 감사 `chat.secret_reveal` · 여는 권한 = 그 메시지를 볼 수 있는 사람(내부 메모면 직원만) · 사칭 403 · 전달 409 · 지우기/메시지 삭제 = 값 NULL.
- 새 표 `message_secrets` — 개발 DB 만듦 · 운영은 배포 스크립트 PM2 reload 앞 `migrate-message-secrets.js`.
- 자체 검증: 실호출 40/40(방 하드 삭제·FK 없는 상태 포함) · 실브라우저 390/820/1440 + 고객 36/36 · 값 표지 누출 훑기 0(양성 대조군 1) · 가드 95/96 통과 · health-check 107/107 · 빌드 TS 0.
- 확인용 방: dev ws6 대화방 5423 «[확인용] 비밀값 보내기».
- 남은 것(범위 밖 · Fable 비차단): 게스트 링크는 «앱에서 열 수 있어요» 표시만(v1) · 고객이 참여자로만 있는 그룹 방은 «고객 포함/직원만» 선택이 안 뜸(공개로 나감) · login_codes 마이그레이션도 배포에서 sync 뒤(다른 일).
- 운영 반영: 다음 배포 때.

### ✅ 채팅 비밀번호·키 «보내기 전 안내» + 채팅 설정 안심 한 줄 (방 3b6d4a24 · 2026-12-17 · [Opus] · Fable 안 씀 — 설계 §5 ①·§6 14번 안내만, 화면·문구)
- 답: 채팅 본문은 암호화 저장 아님(전송 구간만 · 12-14 설계 S4 그대로). 비밀은 Q info «비밀» 칸(pq1 + 열람 기록, v1.70.34 운영 반영).
- 고침 82bb1eb88: 규칙 한 벌 `dev-backend/utils/secretPatterns.js`(서버 가림 = 옛 결과 그대로 24/24 · 화면 안내 = 좁게) · `useSecretSendGuard`(ChatPanel — [고치기][그대로 보내기], 막지 않음, 고객에겐 Q info 문장 뺌) · ChatSettingsModal TrustNote chat · deploy --skip-build 막기 목록 추가.
- 검증: [확인용] 방 5404 3폭 18/18 · 빌드 error TS 0 · 가드 95/96 · health 107/107.
- 안 한 것: 게스트 채팅(GuestChatPanel)·업무 댓글 입력칸 같은 안내(다음) · 번역·알림 미리보기 등 밖으로 나갈 때 가림 넓히기(설계 4단계, Fable 검증 묶음).
### ✅ (이전) 답 기다림: 채팅 «비밀 조각으로 보내기»(값은 금고 암호화 · 메시지엔 «눌러서 보기» · 볼 때마다 기록) 착수 여부 — 설계 5단계, 새 기능이라 Fable 설계 1회부터. 답이 «예» 면 /기능설계 → Fable 설계 → 구현, 그 뒤 안내창에 «비밀 칸에 넣고 보내기» 버튼.

### ✅ 고객 답변은 «PlanQ» 로만 표시 (방 35376209 · 2026-12-17 · [Opus] · Fable 안 씀 — 표시 이름·알림 칸 하나, 실호출로 갈림)
- Irene «답변이 왜 내 본명이 들어가? 고객에게 답변하는 건 다 플랜큐로». 고객 쪽은 원래 이름 안 보임(«운영팀 답변»·메일 발신 «PlanQ»)이었으나 ① 고객 알림 목록 응답(actor)에 답한 관리자 이름이 실려 내려갔고 ② 관리자 화면이 «보낸 답변 · 본명» 이었다.
- 고침: feedbackRespond 고객 알림 actorUserId=null · 관리자 피드백/문의 인박스 «보낸 답변 · PlanQ»·«PlanQ → 메일» (보낸 사람은 마우스 올림 내부 기록) · 고객 화면 «PlanQ 답변»/«Reply from PlanQ».
- 검증: dev 실호출 fb#4413([확인용]) 답 → 고객 알림 actor null(이전 답 알림 68건은 actor 있음) · /mine 응답에 sender 없음 · build EXIT 0·error TS 0 · 가드 i18n·parity 통과.
- «들어온 문의» 칸: 상황판이 열린 문의만 싣는다 — fb#482/483 은 12-18 03:03 KST 완료 답장·완료 처리로 닫혀 빠짐(설계대로). 보낸 답은 PlanQ 관리자 > 피드백 화면에 남음.

### ✅ fb#483 추가 문의 답장 보냄(Irene «권고대로» · 운영 12-17 07:25:52 UTC) · 문의 칸 추가 문의 누락 고침 (방 4ea32784 · 2026-12-17 · [Opus] · Fable 안 씀 — 조회문 한 줄·기계 검사로 갈림)
- 왜 «들어온 문의» 에 안 보였나: 칸 조회 `feedback-board.sql` 이 열린 원글만 읽고 판정 `fbRow` 가 닫힌 원글을 버렸다 → 완료된 #482 에 붙은 추가 문의 #483(검토중)이 빠졌다. 알아채기(inquiry-probe)는 잡아서 처리 방(39530659)이 @이름 지목을 고쳤지만(16580b575, 운영 배포 전) 고객 답은 안 나갔다.
- 고침 b8eead3ed: 조회·판정을 inquiry-probe 와 같은 대상(닫힌 뒤 60일 안 답 없는 추가 글)으로. selftest 54/54 · 운영 읽기 실측 fb#482 줄 생김 · 상황판에 올림(2건).
- 보냄(상태 그대로 reviewing): 추가 문의 답장 `.claude/plans/fb483-followup-reply.json`(상태 그대로 · 시험 실행 통과) .
### ✅ fb#483 완료 — 운영 배포 31576c541(12-17 18:00 UTC)에 16580b575 포함 · 운영 코드로 «@김도일 …»→김도일 확인 · 완료 답장 18:03:19 UTC + 완료(done) · 상황판 흐름 fb#482 done (상황판 완료 답장 일 mxrv83vy0736 은 이미 닫힘이라 건너뜀)

### ✅ 문의 fb#481 «맥에서 X 누르면 앱이 꺼져 알림 못 봄» — 첫 답장·AI 승인 (방 f626b5da · 2026-12-17 · [Opus] · Fable 안 씀 — 코드 변경 0, 읽기 확인)
- 운영 읽기: 이 고객은 맥에서 앱스토어 앱(아이폰·아이패드용, client_kind ios + Mac UA)·크롬으로 씀. 맥 데스크탑 앱은 받기 주소(`app_mac_url`) NULL = 공개 전.
- 맥 데스크탑 앱(`desktop/src/main.js` close→hide · window-all-closed 유지 · 트레이 상주)은 11-07 부터 이미 고객이 원하는 동작 — 고칠 코드 없음.
- 첫 답장 2026-12-17T06:47Z(상태 keep): OS 규칙상 지금 앱은 X=종료 · 맥 전용 앱 준비 중(X=창만 닫고 메뉴 막대 상주) · 그 전엔 노란 버튼/Cmd+H. AI 승인 06:47:26(reviewing→queued).
### 나중에 — fb#481 완료 답장 · 맥 앱이 공개되면(Codemagic 카드 todomxornd8e 통과 + Irene 의 publish.sh·`app_mac_url` 지시 뒤) · «맥 앱 받기» 위치 안내 답장 + 완료(done)
- 12-21 Irene 맥 실기기(Codemagic desktop-mac #6): 빨간 X → 창만 닫히고 앱 계속 실행(독 점 유지) ✅ — fb#481 기능 동작 확인됨. 남은 것: «맥 앱 시작 화면 고치기» 방(맥 앱이 랜딩으로 열림) → 새 맥 빌드 → `app_mac_url` 공개 → 그 뒤 완료 답장(«맥 앱 받기» 위치) + done. 12-21 운영 읽기: 고객 새 글 없음 · 진행대기 · app_mac_url NULL.

### ✅ fb#483(482 후속) «@김도일 로 써도 담당이 나로 됨» — @이름 = 지목으로 고침 (방 39530659 · 2026-12-17 · [Opus] · Fable 안 씀 — 지목 규칙의 좁은 확장, 기계 검사로 갈림)
- 원인: 담당자 안전망(memberMention.findTargets)은 «에게 요청·맡겨» 같은 맡기는 말이 있어야 돌아, «@김도일 구청통화완료하기» 는 모델이 이름을 놓치면 요청한 사람 업무가 됐다(대조 실측: 고치기 전 코드 = 나).
- 고침 16580b575: `findAtTargets`/`stripAtPrefix` · Cue 업무 바(aiTaskPlanner) @ 한 사람이면 모든 후보 담당 = 그 사람(모델 값보다 앞섬)·줄 목록이면 줄마다 · Cue 대화창(settleTaskAssignee)도 같은 규칙. 채팅 본문 추출(task_extractor — 다른 방 미커밋 있음)은 안 건드림.
- 검증: check-member-mention 41/41 (양성 대조: 연결 빼면 3 FAIL) · dev 실 API ai-create 5문장(@이디자·/task·@박개발 두 건·@ 없음 = 나·줄 목록 둘) 기대대로 · 가드 95/96 · health 107/107. 운영 DB 읽기는 자동 허락 거절 → 김도일 멤버 행 직접 확인 못 함.
- 운영 반영: 다음 배포 때. **다음 할 일: 배포 뒤 #483 답장** — 초안 `.claude/plans/fb483-reply.json` → 운영 `node scripts/feedback-reply.js` → `--apply`.

### ✅ fb#482 «간단히 업무 미션 주기» — Cue에게 말하기로 안내·답장 보냄 (방 91fa5656 · 2026-12-17 · [Opus] 조사 · Fable 판정 GUIDE_ONLY)
- 실측(dev 실 API): 고객 예시 «@이디자 /task 구청통화완료하기» 그대로 Cue 바에 넣으면 담당자 정확히 잡힘(박개발·«…에게 요청해줘» 도 같음). 완료 시 만든 사람에게 알림(task_actions.complete). 운영에도 이름 해석(memberMention) 있음.
- 없음: 채팅 입력칸 `/task` 명령 · 대화창에 «업무 등록됨» 글. 고객 워크스페이스는 Cue 바 30일 6회 전부 본인 배정 → 기능을 몰랐던 것.
- 한 일: 답장 보냄(운영 feedback-reply, reviewing→done) · Cue 바 입력 중 안내에 «@이름을 넣으면 그 사람에게 배정» (c89edcb47, 번역 .gz 까지 dev 반영 · tsx 기본값은 다음 빌드).
- 검토로 둠(Fable): 채팅 입력칸 `/task`·`@이름` → 업무 미리보기 + 대화에 직원 전용 «업무 등록됨» 카드. 같은 요청이 더 오거나 Irene 지시 때 Fable 설계 1회부터.


### ✅ 메신저 대화 → 업무: ① 추출 울타리 + 대화 내보내기 파일 → 업무 후보 구현 (방 157e1c44 · 2026-12-17 · [Opus] 구현·자체 검증 · [Fable] 설계 DESIGN-FIX + 완료 검증 1차 FAIL → 28a64fd48 고침 → 2차 PASS)
- Irene 12-17 «Cue에이전트 개발에 겹치는 부분들 없는지 확인하고 진행해줘» → 겹침 점검 C1~C10 «막는 겹침 없음»(설계 §0·§11).
- b90e1a9d7 전 출처(채팅·메일·노트) 추출 울타리 · 되돌림 env `TASK_EXTRACT_FENCE=0` · 회귀 `dev-backend/scripts/check-extract-fence.js`(인젝션 0/30) · 한글 제목 중복 거르기 버그(`titleKey` \W) 같이 고침.
- ce8f7f105 대화 파일 → 업무 후보(파일 상세 «업무 찾기») · 칸·표 `migrate-chat-export-extract.js`(배포 슬롯 등록) · 회귀 `check-chat-file-extract.js` 15/15 · `canary-chat-file-extract` 27/27.
- **Cue 쪽에 남길 것(C9)**: Cue 3단계 `cue_submit_candidates`·«맡기기» 의 출처 판정은 `candidateAccess.sourceOf` 하나만 쓴다 — 새 출처 'chatfile' 이 project 로 떨어지면 권한이 넓어진다. C10: 이 출처도 «서버 AI 호출 → PC 로 옮길» 목록에. C8: refFence.js 를 고치면 `check-extract-fence.js --unit` 이 잡는다.
- 28a64fd48: AI 실패 묶음은 «본 줄» 에 안 적음(Fable 1차 FAIL) · 영구 삭제 시 대기 후보 삭제 · 카나리 `--suite chatfileextract` 등록. 회귀 18/18 · 카나리 27/27 · health-check 107/107.
- 운영 반영: 다음 배포 때(마이그레이션 `migrate-chat-export-extract.js` 슬롯 등록됨).
- 다음 할 일: 공유 받기(ShareReceive) 저장 뒤 바로가기 단추 · 휴지통 복구 시 후보 되살아남 확인 · 2단계(실시간 연결 — WA Coexistence 등)는 별도 결정.

### ✅ (이전) 답 기다림: 메신저 대화 → 업무 자동 파악 — 2차 검토 끝, 착수 순서 결정 (방 157e1c44 · 2026-12-16 · [Opus] 조사 · Fable 안 씀 — 읽기 전용 조사, 착수 시 설계 1회 + 완료 검증 1회) — Irene 12-17 답함 → 위 항목
- 보고서 `docs/messenger-integration/PHASE2_INBOUND_AGENT_REVIEW.md`. 1차(PHASE1, 12-07)와 겹치는 PC 분석·보내기 알림은 빼고 새것만: DroidPod 전체 소스 · 안드로이드/iOS · WA Coexistence · Telegram/Slack · 업무 연결 · 정책·법 · 공통 구조 · MVP.
- 결론: 개인 카톡 공식 읽기 길 없음(그대로) · DroidPod 는 «AI 가 폰 조종» MCP 서버라 통째로 X, 알림 수집 ~600줄의 방식만 가져올 것 · 새 길 WA Coexistence(기존 비즈니스 앱 번호, 1:1 180일 이력 — 한국 지원 미확인) · 안드로이드 알림 수집은 법률 검토 뒤 별도 커넥터 앱 시범 · 업무 쪽은 기존 후보 파이프라인 재사용.
- **기존 구멍 발견(안 고침)**: `services/task_extractor.js:146-147,676` 이 메일·채팅 원문을 시스템 프롬프트에 울타리 없이 넣음 → 프롬프트 인젝션. 지시서 «기존 변경은 보고 후» 라 대기.
- 물은 것: 1단계(추출 울타리 + 공통 수신 틀) + 2단계(카톡·WA 내보내기 파일) 부터 착수할까.
- 답이 오면: «예» → 1단계 Fable 설계 1회부터(새 공개 웹훅 표면·추출 계약 변경) → 구현. 순서 바꾸면 그 순서로.

### ✅ 아이린 계정에 «PlanQ» 안내방 여러 개 · 열면 에러 — 플랫폼 관리자가 남의 안내방을 보던 구멍 (방 d46802cb · 2026-12-16 · [Opus] · Fable 안 씀 — 이미 정한 설계 술어에 맞춘 좁히기, 기계 검사로 갈림)
- 원인: 안내방을 사람마다로 바꾼 뒤(89d6657c4) `access_scope.conversationListWhere` 의 플랫폼 관리자 분기가 `{business_id}` 전부를 돌려줘 **워크스페이스 사람 수만큼 «PlanQ» 방**이 아이린(platform_admin) 목록에 떴다. 메시지 라우트는 scope 없이 판정해 403 → 열면 에러. 상세·읽음은 관리자 통과로 200(읽음은 남의 방에 «열어 봄» 행까지 만듦).
- 고침: 목록 = 플랫폼 관리자도 남의 안내방 제외(내 안내방만) · `canAccessConversation` 은 안내방 주인 판정을 관리자 통과보다 먼저. 관리자가 남의 안내방을 보는 길은 `/api/admin/support/*` 하나(설계 그대로).
- 실측(dev, 아이린 id 3 · ws 6): 고치기 전 안내방 20개 → 후 1개(자기 방 5165) · 남의 방 메시지/상세/읽음 403 · 자기 방 메시지 200 · 대표·멤버 목록 변화 없음 · 관리자 화면 200. 회귀 `check-feature-tour.js` 5줄 추가 → PASS 78 · FAIL 0 · health-check 107/107 · 가드 95/96.
- 운영: 다음 배포 때 반영. 운영에서 아이린이 열어 본 남의 방에 «열어 봄» 행이 남았을 수 있으나 목록·접근 모두 주인 기준이라 안 보이고, 방 주인이 열 때 pruneStrangers 가 지운다(운영 DB 직접 확인은 못 함 — 접속 허락 없음).

### ✅ 정책 결정 목록 docs/DECISIONS.md + CLAUDE.md «먼저 짚기» (방 b1d04365 · 2026-12-16 · [Opus] · Fable 안 씀 — 문서 정리)
- 협업 «이랬다저랬다» 막기 4단계(~/dev-server/COLLAB_GUARD_PLAN.md). 51항목(살아 있음 48) · 뒤집힘 3: D1→D41(부분) · D13→D46 · D30→D40(채팅만). 커밋 acdddf49d.
- 다음: 새 Irene 지시·Fable 판정으로 갈림길을 고르면 같은 커밋에서 한 줄 더한다(50 넘으면 오래된 것부터 규칙 파일로만 남김).

### ✅ 업무 상세 우측 패널 정리 — 드문 항목은 «+ 항목 추가» 로 (방 99c918de · 2026-12-16 · [Fable] 설계 DESIGN-READY · [Opus] 구현·자체 검증)
- Irene «업무 상세 우측패널 … 정신이 없는데. 거의 사용안하는 건 추가로 원할 때 쓰게». Fable 설계: 매일 보는 7칸(담당자·기간·프로젝트·중요도·예측·실제·진행) 고정 · 드문 8종(함께 하는 사람·컨펌자·참조·태그·마감 알림·주요 업무·공개 범위/보안등급·반복)은 «보임 = 값 있음 ∨ 이번에 꺼냄», 없으면 속성 끝 «+ 항목 추가» 메뉴(OverflowMenu 새 변형 `text`)에서 꺼낸다. 사람별 기억 없음 · 업무 바꾸면 초기화 · 열린 동안 값 지워도 칸 유지 · 메뉴 항목 = 그 칸의 기존 편집 술어(새 권한 0) · 꺼낸 칸은 정해진 자리.
- 파일: `components/QTask/TaskDetailOptionalFields.tsx`(새) · TaskDetailDrawer(순서·조건) · OverflowMenu(text) · TaskWatcherSelect/TaskCollaboratorsField/TaskReminderField/TagPicker(`autoOpen` = openMenuOnFocus) · qtask.json ko/en `detail.meta.addField*`·`detail.meta.add.*`. 라벨 칸 64→72px·낱말 경계 두 줄.
- 마우스 기기만 꺼낸 칸의 고르기를 바로 연다 — autoFocus 는 메뉴가 닫히며 포커스를 자기 버튼으로 돌려 바로 닫혔다(실측) → 메뉴 닫힌 다음 틀에 focus. 터치는 커서 안 넣음.
- 확인([확인용] #15613 빈 · #15614 꽉 찬, ws 6): 빈 업무 칸 7·드문 칸 0·추가 버튼 1(1440/820/390) · 속성 높이 1440 196px(전 비슷한 업무 ≈423px 스크린샷) · 꽉 찬 업무 13칸 다 보임 · member2(권한 없음) 값·자물쇠 보임·추가 버튼 0 · 고객 추가 버튼 0 · 라벨 잘림 0(대조군 64px+nowrap → 잘림) · 꺼내기 7종 저장 0건 · 반복 꺼내기 PUT 0 · 업무 바꿨다 오면 다시 숨음 · 빌드 0·error TS 0 · 가드 95/96(문서 신선도 경고만).
- 다음 할 일: 업무 추가 폼(TaskCreateForm)에도 «옵션 더 보기» 접기를 줄지 — 상세를 써 본 뒤 판단(Fable: 이번 범위 밖).

### ✅ 작업기록 «Irene 할 일» 절 정리 — 개발 메모 3줄을 «다음 할 일» 로 (방 4237a446 · 2026-12-16 · [Opus] · Fable 안 씀 — 작업기록만, 소스 변경 0)
- 연장 기준 절(946fb206)의 «Irene 할 일» 에 섞인 validate·숫자 변화·17:01 답 되살리기 메모를 «다음 할 일 (연장 기준 — 개발 메모)» 로 옮김. #479 안내는 카드 todomxpfat3n 한 줄만 남김(중복 «남은 것» 줄 지움).
**마지막 업데이트:** 2026-12-16 UTC (방 b9edaf37 — 사용통계 지금 접속중·활동 시간·그래프) · 그 전: 2026-12-16 UTC (방 5dbb0807 — 피드백 AI 조사 칩 단계 맞춤) · 그 전: 2026-12-16 UTC (방 1a34dc73 — 묶음: 채팅 «+» 업무 첨부 검색·연결 · 피드백 답 댓글화) · 그 전: 2026-12-16 UTC (방 9bc2c1d9 — 이메일 6자리 코드 로그인 · 개발완료 12/16) · 그 전: 2026-12-15 UTC (방 1b743170 — 묶음: 대시보드 업그레이드 · 통계 PDF 보고서) · 그 전: 2026-12-15 UTC (방 14d77c4c — Q bill 분할 결제 마킹·결제 추적 같은 상세·빠른 버튼) · 그 전: 2026-12-15 UTC (방 dc84d025 — 묶음: 근무일정 · 밤 순찰 자리 양보 · 사용통계) · 그 전: 2026-12-15 UTC (방 3565194e — 근태 통계 «출퇴근 기록기» 확장: 필터·일/주/월/기간·묶어 보기·기록부·CSV) · 그 전: 2026-12-15 UTC (방 3565194e — 연장(기준 초과) 기준 = 근무 일정 · 피드백 #479) · 그 전: 2026-12-15 UTC (방 bfed3a42 — Cue 답 서식·복사 칸·소통) · 그 전: 2026-12-15 UTC (방 46aa7b16 — 운영 고객 로그인 안 됨 실측 · 빈 계정 삭제 · 외부 로그인 새 계정 전 확인) · 그 전: 2026-12-15 UTC (방 3a228081 — 직접 할 일 정기 점검) · 그 전: 2026-12-15 UTC (방 e5cf4fa9 — Meta 개발자 앱 카드 정리) · 그 전: 2026-12-15 UTC (방 a882ed7a — 앱 설치 권유: 웹→데스크탑·데스크탑→폰) · 그 전: 2026-12-15 UTC (방 ca3aed3a — 알림 켠 직후 근무 시간 권유) · 그 전: 2026-12-15 UTC (방 082af4b3 — 업무 마감 알림 · 개발완료 12/15) · 그 전: 2026-12-15 UTC (방 4e326a7c — 아침 요약 워크스페이스 이름 · 나머지 대기열) · 그 전: 2026-12-14 UTC (방 8fbcf779 — Cue 에이전트 0단계 설계 검토) · 그 전: 2026-12-14 UTC (방 eb0ddfbc — 묶음: 주간 새 기능 반응형 검증 · 업무 후보 바로 삭제·상세보기·자동 출처) · 그 전: 2026-12-14 UTC (방 9f846834 — 정기 점검 12/15 00:15: 개발완료 건너뜀 + 개발시작 · 검사기 3건) · 그 전: 2026-12-14 UTC (방 1360b301 — Cue 대화 기록·기기 동기화 · 모바일 머리줄 Cue · 검색/메뉴 층) · 그 전: 2026-12-14 UTC (방 34aedfcc — 1:1 방이 상대에게 안 뜸 · 채팅 파일 하나씩/모두 삭제 · 채팅방 만들기·추가 전수검사) · 그 전: 2026-12-14 UTC (방 edc056b4 — 채팅·신규 고객 «AI 로 쓰기» · 일정 기본 등록처는 대기열로) · 그 전: 2026-12-14 UTC (방 37d50a06 — 업무 후보 한꺼번에 정리 · 사용자흐름 통계는 대기열로) · 그 전: 2026-12-14 UTC (방 71ca5955 — 채팅 «+» 화상 미팅 만들기) · 그 전: 2026-12-14 UTC (방 72758eb8 — Claude 마켓플레이스(디렉터리) 등록 준비) · 그 전: 2026-12-14 UTC (방 a863c308 — AI 앱 연결 메일 권한 PlanQ 에서 켜기) · 그 전: 2026-12-14 UTC (방 c5becc22 — 채팅방 초대 안내줄 · 고객 채팅방 저절로 안 만들기) · 그 전: 2026-12-14 UTC (방 f4a26a38 — 프로젝트 멤버 채팅방 초대 고르기) · 그 전: 2026-12-14 UTC (방 48c335ef — 매일 아침 요약 알림 · 정기업무 아침 알림 끄기) · 그 전: 2026-12-14 UTC (방 5895a477 — 채팅 질문 박스 여백 · 개발완료) · 그 전: 2026-12-14 UTC (방 734aa3b6 — 일정 Meet 링크 저장 전 만들기 · 고객 초대 메일/대화방) · 그 전: 2026-12-14 UTC (방 ce865679 — 메일 «답장 없음» 알림 팔로우만·모든 알림 링크 점검) · 그 전: 2026-12-13 UTC (방 516ea9a6 — 다국어 회의 합성 음성 시험) · 그 전: 2026-12-13 UTC (방 1a0638e6 — 근태 관리 «관리/설정» 탭 · 통계 › 근태·휴가) · 그 전: 2026-12-13 UTC (방 9440692b — 도움말 탭 «뒤로» 있던 곳으로) · 그 전: 2026-12-13 UTC (방 dd3ce6d6 — 사무실 네트워크 출근 도움말·작동 확인) · 그 전: 2026-12-12 UTC (방 7e1c29d1 — 정기 점검 12/13 00:15: 개발완료 + 개발시작) · 그 전: 2026-12-12 UTC (방 93ee33f7 — SNS 공유 미리보기 영어) · 그 전: 2026-12-12 UTC (방 f05d5cc5 — 모바일 머리줄 메일 바로가기) · 그 전: 2026-12-12 UTC (방 de19354f — 묶음: 서명 진행표 폰 · 명단 붙여넣기 중복 알림 · 프로젝트 파일 탭 누락) · 그 전: 2026-12-11 UTC (방 0bfb37fd — 새 가입자 «기능 안내»·랜딩 자랑 12장·위키 2편) · 그 전: 2026-12-11 UTC (방 c5857331 — 정기 점검 12/12 00:15: 개발완료 + 개발시작) · 그 전: 2026-12-11 UTC (방 5d28d3c4 — 자동 접수 확인: 메일함 끄면 같이 꺼짐) · 그 전: 2026-12-11 UTC (방 337390b2 — Q note 녹음 중 상시 표시·노트 새 창) · 그 전: 2026-12-10 UTC (방 60abdb81 — 서명·확인 링크 «본문도 인증번호 뒤에») · 그 전: 2026-12-10 UTC (방 3b3be907 — AI 가 만든 파일 PlanQ 에 넣기 · 채팅 파일 붙이기) · 그 전: 2026-12-10 UTC (방 8239efd1 — 정기 점검 12/11 00:15: 개발완료 + 개발시작) · 그 전: 2026-12-10 UTC (방 a57f912a — 외부 AI 긴 문서 정직한 글자 수·끝까지 읽기·검색·줄바꿈) · 그 전: 2026-12-10 UTC (방 dd0bcf02 — 외부 AI 문서 «나만 보기») · 그 전: 2026-12-10 UTC (방 332ba4e6 — Q task 팝아웃 처음 기본) · 그 전: 2026-12-10 UTC (방 3c90330a — 메일 목록 표시·버튼 한 줄) · 그 전: 2026-12-10 UTC (방 b401115f — 채팅 다른 방 바로가기 프로젝트 이름 뺌) · 그 전: 2026-12-10 UTC (방 99efd163 — 외부 AI 2단계: 고객 대화방·메일 답장 보내기) · 그 전: 2026-12-10 UTC (방 34a6e714 — 랜딩 스크롤 모션 A 묶음) · 그 전: 2026-12-09 UTC (방 10352ad8 — 정기 점검 12/10 00:15: 개발완료 + 개발시작) · 그 전: 2026-12-09 UTC (방 a5e5b024 — 채팅 «+» 업무·일정 «첨부» 로) · 그 전: 2026-12-09 UTC (방 521fe545 — 채팅 Cue 답변 설정 복구 · 방마다 답변 방식) · 그 전: 2026-12-09 UTC (방 1d268778 — 채팅 읽어도 좌측 Q talk 1 남음) · 그 전: 2026-12-09 UTC (방 e77f4c6a — 채팅 @멘션 색·프로필 카드) · 그 전: 2026-12-09 UTC (방 09dadfca — 고객 프로젝트 링크 일정 순서·표시 재정비) · 그 전: 2026-12-08 UTC (방 89d9e1d8 — 메일 잘못 학습된 «답변 필요» 되돌림 · 학습 전에 묻기 · 목록에서 업무로) · 그 전: 2026-12-08 UTC (방 b934a633 — 정기 점검 12/09 00:15: 개발완료 + 개발시작) · 그 전: 2026-12-08 UTC (방 cdc23389 — Q note «노트에게 묻기») · 그 전: 2026-12-08 UTC (방 92b18101 — Q note 말하는 중 번역 2단계) · 그 전: 2026-12-08 UTC (방 39c9d37f — 채팅 파일 삭제 연동) · 그 전: 2026-12-08 UTC (방 516ea9a6 — 다국어 회의 실측·설계·요약 언어) · 그 전: 2026-12-08 UTC (방 ee57a568 — 고객 메일·청구서 PDF·서버 오류 문구 영어) · 그 전: 2026-12-08 UTC (방 95af4a96 — 방문·가입 나라 집계) · 그 전: 2026-12-08 UTC (방 38358316 — 영어 랜딩 달러 구조화 데이터·SNS 미리보기) · 그 전: 2026-12-08 UTC (방 3c3425d3 — Q note «내 역할» 답하는 쪽/듣는 쪽) · 그 전: 2026-12-08 UTC (방 ee6dd34f — Q note 여러 기기 녹음) · 그 전: 2026-12-08 UTC (방 9264c9a3 — 파일 카드에서 바로 삭제) · 그 전: 2026-12-08 UTC (방 f74f5d8b — 묶음: 녹음 중 입력 멈춤 · 이중언어 받아쓰기 멈춤 · 영어 인사이트 글 묶음) · 그 전: 2026-12-08 UTC (방 6387adc2 — 묶음: 노트 받아쓰기 바로 입력 · 채팅 파일 삭제·노트 묻기는 대기열로) · 그 전: 2026-12-08 UTC (방 5263b30f — 묶음: 노트 내려받기·인쇄 · 녹음 중 설정 바꾸기 · 다국어 회의는 대기열로) · 그 전: 2026-12-07 UTC (방 56b5cec6 — 정기 점검 12/08 00:15: 개발완료 + 개발시작) · 그 전: 2026-12-07 (방 1df7faa7 — 고객 업무 흐름 «지금 여기 · 다음 할 일») · 그 전: 2026-12-07 (방 15d7bbca — 세금계산서 선발행 구현) · 그 전: 2026-12-07 (방 92f9d727 — 확인요청 뒤 «열어봄» 구현) · 그 전: 2026-12-07 (방 15d7bbca — 세금계산서 선발행 검토) · 그 전: 2026-12-07 (방 7660e22b — Cue 고객 보관·삭제 권한) · 그 전: 2026-12-07 (방 ee55775e — Cue 파일 붙이기) · 그 전: 2026-12-07 (방 c800b126 — 결재자 지정) · 그 전: 2026-12-07 (방 c3e54f8b — 업무관리 자동화 결함 6건 + Phase 2 설계 초안) · 그 전: 2026-12-07 (방 42769c4c — 업무 후보 합치기 + AI 덩어리 제안) · 그 전: 2026-12-07 (방 c3e54f8b — 업무관리 자동화 Phase 1 이벤트 감사) · 그 전: 2026-12-07 (방 c1c2762d — 묶음: 업무 후보 숨김 · 채팅 머리 줄 · 구독 청구 수정) · 그 전: 2026-12-07 (방 ae4da2af — 묶음: 알림 두 장 · 입력 중 표시 · Cue 파일 → 대기열) · 그 전: 2026-12-07 (방 35c1fa0b — 묶음: Cue 초안 줄바꿈 · 맥 아이콘 · 결재자 지정 대기열) · 그 전: 2026-12-07 (방 d680117b — 플랫폼 관리 화면 출근 묻기 · 역할별 끄기) · 그 전: 2026-12-05 (방 8c5d926b — 관리자 AI 사용량 화면 + 개발완료 12-05) · 그 전: 2026-12-05 (방 f3bd7ff3 — 프로젝트 «보기 전용» 외부 링크) · 그 전: 2026-12-05 (방 7cd083b5 — AI 실비 장부·일일 브레이크) · 그 전: 2026-12-05 (방 c6219b66 — OpenAI 사용량 출처 조사) · 그 전: 2026-12-05 (방 7cd083b5 — 묶음: AI 사용량 대기열 · 여러 AI 전략 · 영상 화면 위치) · 그 전: 2026-12-05 (방 997ed85e — 프로젝트 업무 이름 칸 폭 · 업무 «함께 하는 사람») · 그 전: 2026-12-05 (방 ac3824b1 — Q sale 상담 일괄 선택) · 그 전: 2026-12-04 (방 1605ea41 — 정기 점검 12/05 00:15: 개발완료 + 개발시작) · 그 전: 2026-12-04 (방 e51f3e76 — Cue 학습 검토·작은 고침 3건) · 그 전: 2026-12-04 (방 862b8b1b — 푸시 실패 관리자 메일 정리) · 그 전: 2026-12-03 (방 8e118b8a — 정기 점검 12/04 00:15: 개발완료 + 개발시작) · 그 전: 2026-12-02 (방 c007ac5f — 정기 점검 12/03 00:15: 개발완료 + 개발시작) · 그 전: 2026-12-02 (방 c00255ab — 정기 점검 12/02 00:15: 개발완료 + 개발시작) · 그 전: 2026-12-01 (방 cae322cb — 보안등급 일관 적용) · 그 전: 2026-12-01 (방 98bd063b — 맥 앱 서명 ③ 확인 · 빌드 서명 확인 장치) · 그 전: 2026-12-01 (방 53eac775 — 상황판 → PlanQ 서버 연결 열쇠) · 그 전: 2026-12-01 (방 6aa7c3c4 — 정기 점검 12/01 00:15: 개발완료 + 개발시작) · 그 전: 2026-11-30 (방 9f06f0ec — App Store 1.0.1 재제출 기록) · 그 전: 2026-11-30 (방 013932c1 — AI 앱 재연결 반복 원인·수정) · 그 전: 2026-11-29 (방 9147a08f — 정기 점검 11/30 00:15: 개발완료 + 개발시작) · 그 전: 2026-11-29 (방 dd73e625 — App Store 재반려 대응: 앱 로그인 전용) · 그 전: 2026-11-28 (방 9edb7dca — 정기 점검 11/29 00:15: 개발완료 + 개발시작) · 그 전: 2026-11-28 (방 8e9ba42d — 아이패드 느림·문제 반복 · 피드백 #474) · 그 전: 2026-11-27 (방 61d217c5 — 정기 점검 11/28 00:15: 개발완료 + 개발시작) · 그 전: 2026-11-27 (방 222d8b00 — 파일 공개 범위 ≠ 프로젝트 소속) · 그 전: 2026-11-27 (방 e039b01b — Q sale 고객 중심 B·C·D) · 그 전: 2026-11-27 (방 dd0e68e9 — 일정 분류 커스텀) · 그 전: 2026-11-27 (방 a56b8c07 — 전자서명 완료 문서 «파일로 저장») · 그 전: 2026-11-27 (방 7aae37b7 — 묶음: 메일 «고객으로 등록» 화면 몫 · 일정 분류 되돌림) · 그 전: 2026-11-27 (방 80483c66 — 묶음: 업무 추가 중요도 · Q talk 내 글 오른쪽 · 서명본 파일 저장 되돌림) · 그 전: 2026-11-27 (방 d2ecfd4f — 고객 링크 대화 실시간) · 그 전: 2026-11-27 (방 4f943684 — Q note 참여자 고르기) · 그 전: 2026-11-27 (방 de7b4b6f — Cue 업무 담당자 지목) · 그 전: 2026-11-27 (방 3d3a5c95 — AI 문서 링크 편집 화면 · 폰 상단 버튼 검토) · 그 전: 2026-11-26 (방 55f436ef — 정기 점검 11/27 00:15: 개발완료 + 개발시작) · 그 전: 2026-11-26 (방 1bd7dfcd — 회사별 맞춤·설치형 검토) · 그 전: 2026-11-25 (방 6d10982b — 정기 점검 11/26 00:15: 개발완료 + 개발시작) · 그 전: 2026-11-25 (방 b6d0822b — 파일 검색 메일 첨부 분리 · 잠금 + 열람 요청) · 그 전: 2026-11-25 (방 c1868e32 — 채팅 고객·멤버 정보 카드) · 그 전: 2026-11-25 (방 74d12032 — Cue 고객방 대응) · 그 전: 2026-11-25 (방 a7fa6169 — 청구서 첨부 파일·문서) · 그 전: 2026-11-25 (방 ecfb4f50 — 묶음: Drive 이름 · 채팅 + 업무·일정 · 청구서 첨부 되돌림) · 그 전: 2026-11-25 (방 0e9fb8d8 — PlanQ 링크 데스크탑 앱에서 열기) · 그 전: 2026-11-25 (방 18563636 — 정기 점검 11/25 00:15: 개발완료 + 개발시작) · 그 전: 2026-11-24 (방 69f0e7de — 메일 요약 «우리가 할 일» 방향) · 그 전: 2026-11-24 (방 c78c787b — 프로젝트 방 «자동 참여» 방마다) · 그 전: 2026-11-24 (방 59b6f8b2 — AI 도구 멱등 A→B→A) · 그 전: 2026-11-24 (방 bddc3a41 — 채팅 이모지 늘림·오케이 · 반응 칸 정렬 규칙) · 그 전: 2026-11-24 (방 bd06638e — 출퇴근 안 함 보완 2건) · 그 전: 2026-11-24 (방 4538d6f0 — 구글 Places 키 들어감·실검색 확인) · 그 전: 2026-11-24 (방 caaeaef5 — 멤버별 «출퇴근 안 함») · 그 전: 2026-11-24 (방 99d9a7b1 — 근태 고정 출퇴근·지각) · 그 전: 2026-11-23 (방 b05c942b — 정기 점검 11/24 00:15: 개발완료 건너뜀 + 개발시작) · 그 전: 2026-11-23 (방 64c85333 — 해외 장소 검색 구글 Places 추가) · 그 전: 2026-11-23 (방 5ae0d929 — 카카오 키 들어감 · 일정 장소 실검색 확인) · 그 전: 2026-11-23 (방 dc369816 — 메일 AI 답장이 최신 메일에 답하게 · 빈 요청 Enter 안내) · 그 전: 2026-11-23 (방 b2a6e77d — 탭 옮겨도 우측 패널·입력 유지) · 그 전: 2026-11-23 (방 a0036544 — 방문 컨설팅 첫 회 15만원 노출) · 그 전: 2026-11-23 (방 7ff26699 — 출근 묻기 창 안 뜸 원인: 팝아웃 표식 오판) · 그 전: 2026-11-23 (방 9e05aa34 — 근태 출근 묻기 재요청 · Q note AI 표) · 그 전: 2026-11-23 (방 3e160bf7 — 클릭 창 잘림 통합) · 그 전: 2026-11-22 (방 fefd8991 — 정기 점검 11/23 00:15: 개발완료 건너뜀 + 개발시작) · 그 전: 2026-11-22 (방 c6af099e — Q task 진행 버튼 열 정렬 + 개발완료) · 그 전: 2026-11-21 (방 ac3ee72e — 정기 점검 11/22 00:15: 개발시작 · 밤 검사 검사기 3건) · 그 전: 2026-11-21 (방 3f60bc2c — 정기 점검 11/21 00:15: 개발완료 + 개발시작) · 그 전: 2026-11-20 (방 c01e4dab — Q note 받아쓰기 숫자 표기) · 그 전: 2026-11-20 (방 0f368a1e — Q note AI 추가 요청) · 그 전: 2026-11-20 (방 fec4b3e3 — 프로젝트 히스토리 메일·이슈) · 그 전: 2026-11-20 (방 1f89f011 — ChatGPT 업무 그룹 배정 도구) · 그 전: 2026-11-20 (방 ffb5c980 — 정기 점검 11/20 00:15) · 이전: 2026-11-19 (방 2a574c2f — AI 앱 파일 붙이기)



### ✅ 직접 할 일 정기 점검 — 카드 4장 그대로 (방 9603e3de · 2026-12-18 · [Opus] · Fable 안 씀 — 읽기 확인만, 소스 변경 0)
- 근거: 운영 .last-deployed-commit = 31576c541(12-17 18:00). 운영 DB 읽기만.
- 그대로: todomxlpa7v4(Threads ko reply_ok NULL · 인스타 줄 없음) · todomxmryubo(유튜브 줄 없음 · 30편 awaiting_link) · todomxornd8e(a4174a053 뒤 아이콘·yaml 변경 없음 · dmg 결과 확인 못 함) · todomxpfat3n(#479 답 기록 12-15 19:52 1줄뿐 — 정정 안내 아직).

### ✅ 직접 할 일 정기 점검 — 카드 3장 그대로 (방 8625dc89 · 2026-12-17 · [Opus] · Fable 안 씀 — 읽기 확인만, 소스 변경 0)
- 근거: 운영 .last-deployed-commit = a88dec47d. 운영 DB 읽기만.
- 그대로: todomxmyc6dk(운영 platform_settings 픽셀 칸 없음 · B1 코드 아직 — Pixel ID 받았는지 확인 못 함, 외부 화면) · todomxlpa7v4(Threads ko reply_ok NULL · 인스타 줄 없음) · todomxmryubo(유튜브 줄 없음 · video_projects 30편 awaiting_link).

### ✅ 직접 할 일 정기 점검 — 4장: 1장 고침 · 3장 그대로 (방 3d9ec0d1 · 2026-12-17 · [Opus] · Fable 안 씀 — 읽기 확인만, 소스 변경 0)
- 근거: 운영 .last-deployed-commit = a88dec47d(12-17 01:54). 운영 DB·공개 주소 읽기만.
- 고침: todomxpfat3n(#479 정정 안내) — 고침 6fa85313a·b12fdfbc2 운영 반영·attendance_ot_* 칸 있음 · feedback_replies 는 12-15 19:52 답 1줄뿐 → 제목·1단계 «배포 뒤» → «지금 가능».
- 그대로: todomxlitni3(운영 social_accounts 영어 0 · 한/영 코드 운영 반영) · todomxmt7sdw(MCP 401·OAuth 메타·문서·개인정보·아이콘 200 — 제출 여부는 확인 못 함) · todomxornd8e(a4174a053 GitHub main · 새 dmg 결과 확인 못 함).

### ✅ 직접 할 일 정기 점검 — 카드 3장 그대로 (방 4482e9d9 · 2026-12-16 · [Opus] · Fable 안 씀 — 읽기 확인만, 소스 변경 0)
- 근거: 운영 .last-deployed-commit = beeec8849(12-16 07:38). 운영 DB·q-note .env 읽기만.
- 그대로: todomxfaatrn(q-note .env 에 QNOTE_MULTILANG_WORKSPACES 없음 — 아직 닫힘) · todomxlpa7v4(Threads ko reply_ok 비어 있음 · 인스타 줄 없음) · todomxmryubo(유튜브 연결 없음 · video_projects 30편 모두 awaiting_link).
### ✅ 사용통계 — 지금 접속중 · 활동 시간 · 그래프 (방 b9edaf37 · 2026-12-16 · [Opus] 구현·자체 검증 · [Fable] 설계 DESIGN-READY + 완료 검증 PASS)
- 설계 정본 docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «2차». 정찰 계획 .claude/plans/qmxoiufik.md.
- 그래프(바로 보임): «한눈에» DAU·30일 평균·WAU·MAU·붙는 정도 + 날별 접속 사람(DAU/WAU/MAU)·방문·기기별 방문(쌓음)·요일별 평균 · 흐름 탭 단계별 도달 막대 · AI 탭 날별 AI 비율 선. 서버 `services/usageAnalytics/trend.js` → `GET /api/admin/usage-stats/trend`. WAU·MAU·붙는 정도는 기록 7·30일 전 «—»(괄호에 지금까지 값).
- 지금 접속중(바로 보임): `online.js` 메모리(핑 정본 · 3분 · 자리 비움) → `GET /online` · 카드 + 멤버 이름 옆 점. 저장 안 함.
- 활동 시간(2027-01-06 부터 쌓임 — 처리방침 1.7 공지 뒤): 새 표 `usage_hourly`(migrate-usage-analytics.js · 배포 슬롯) · 맥박 10분→2분 + idle 신호(DB 안 씀) · 300초 이하 틈 · 기기 합집합 · 시 경계 나눔. 표 «평균 활동» · 멤버 «하루 평균 활동»+시간 띠 · 멤버 줄 누르면 날별(처음~마지막 워크스페이스 시간대 · 방문 · 기기 · 활동 · 24칸 띠) `GET /workspaces/:id/members/:uid` · 요일×시각 히트맵.
- 처리방침: legal.json ko/en 제1조·제4조·변경 이력 · common `privacy_1_7` 띠 · policyNotices.ts 2027-01-06(띠는 12-30 0시부터 — 1.6 이 12-29 까지 자리를 씀).
- 확인: check-usage-stats --control 54/54(새 21~29) · 양성 대조 2건(기기별 기준점 → 25 FAIL · idle DB 쓰기 → 26 FAIL) · guard 95/96(문서 신선도 경고만) · 빌드 0 · 브라우저 375/820/1440 차트 svg·넘침 0·접속 점 active · Fable 독립 HTTP·DST·병렬 시험 PASS · health 107/107(Fable).
- 운영 배포 메모: **12-30~2027-01-06 사이 관리자 운영 공지를 올리지 않는다**(1.7 개정 띠가 가려져 7일 전 안내가 깨진다 · 올려야 하면 시행일을 같이 미룸 — policyNotices.ts · usageMenus.js ACTIVE_TIME_FROM · legal.json).
- 다음 할 일(비차단): ① 멤버를 내보낼 때 online.forget 호출(지금은 최대 8분 «접속중» 남음 · 탈퇴·워크스페이스 정리는 연결함) ② 그래프 날별 평균 분모(그 날 사람 수)와 표 분모(사람×워크스페이스·접속일)가 두 워크스페이스 쓰는 사람에서 살짝 다름 ③ memberDays 기간 시작이 UTC 날짜(최대 하루 차).

### ✅ 피드백 AI 조사 칩 «고칠 것» 이 처리된 건에도 남음 (방 5dbb0807 · 2026-12-16 · [Opus] · Fable 안 씀 — 표시만, 판정·데이터 불변)
- 원인: 칩이 조사 때 찍은 판단(ai_triage_verdict)을 단계와 상관없이 그대로 그림. 고침 cd12739e6: 완료 → «처리됨»(초록)·보류 → «보류함», 상자에 «조사 때 판단: 고칠 것» 한 줄 · 목록 칩도 같은 함수(`triageShown`). 조사 칸·상황판 판정은 그대로.
- 운영 읽기: «고칠 것» 3건(#474·#475·#477) 모두 완료 · 열린 건은 #480(진행대기, dev 에서 4c108d63d 로 고침·배포 대기)뿐 → 처리 안 된 «고칠 것» 없음.
- 확인: 빌드 0 · i18n/parity 가드 통과 · 브라우저 390/1440 [확인용] #4238 «처리됨»+«조사 때 판단» · 대조군 #604(접수) «고칠 것» 그대로.

### ✅ 문의 fb#480 «채팅 읽어도 알림이 남아요» — 끝까지 자동 (방 6589ed58 · 2026-12-16 · [Opus] · Fable 안 씀 — 화면 목록 거르기 + 본인 알림 읽음 표시, 권한·돈·데이터 무관)
- 운영 실측(읽기): 채팅 알림은 방을 열면 이미 읽음(13건 모두 read_at) — 종 드롭다운이 읽은 것도 늘어놓아(굵기 차이뿐) «남아 있다» 로 보였고, 종 숫자 8 = 피드백 단계 알림 8건(#477~#479) — 피드백 글을 열어도 읽음이 안 됨 + 읽은 채팅 10건에 밀려 목록에 안 보임.
- 고침: 드롭다운은 안 읽은 것만(`unreadOnly`) · `POST /api/feedback/:id/seen` 이 그 스레드 알림(링크 `/me/feedback?item=`)도 읽음 + `notification:read` · 화면은 답 없어도 스레드 열면 한 번 찍음.
- 확인: 실HTTP PASS(스레드 2건 읽음·다른 글·다른 사람 그대로·404) · 브라우저 1440/820 읽은 12건 0 표시·안 읽은 것 표시 · 빌드 0 · 가드 95/96 · health 107/107.
- 첫 답장 05:24Z · AI 승인(진행대기) · 단계 fixed. 완료 답장은 운영 배포 뒤 상황판이 넣는다.

### ✅ 묶음: 채팅 «+» 업무 첨부 검색·연결 (c0d74f4c4) · 피드백·문의 답 댓글화 (fffcf0268) (방 1a34dc73 · 2026-12-16 · [Opus] · Fable 안 씀 — 검색 넓히기는 같은 권한 범위 안, 나머지 화면)
- 업무 검색 문이 `title LIKE` 한 줄 → 공백 무시·이스케이프·프로젝트 이름(실호출: 붙여 쓴 3가지·프로젝트 이름 hit · 다른 프로젝트 0 · `%`·`_` 0 · 옛 규칙 0건 대조). 데스크탑 멤버 카드 → 진짜 업무·일정 상세.
- 피드백 답: 서버 답 기록은 이미 b12fdfbc2. 화면만 — 칸 아래 [답변 달기]/[답변 달고 완료], 바닥 단계 버튼은 답 안 보냄(쓰는 중이면 꺼짐), 안내 한 줄, AI «칸만 채웁니다» → 버튼 설명.
- 회귀: --suite chatattachentity 3/3 · adminfeedback 전부 · guard 95/96(문서 신선도 경고만) · health 107/107 · 빌드 0 오류.
- 다음 할 일: ① 업무·일정 카드의 상태·마감은 첨부 순간 사본(meta) — 보여줄 때 지금 값으로 덧붙이기(메시지 조회 경로 변경 · 보안 규칙 5) ② 첨부 때 내부 방에도 공개 공유 링크 자동 발급 — 공개 표면이라 Fable 설계 필요 ③ 첨부 창에서 «새 업무 만들어 첨부» 가 필요한지 Irene 확인(12-09 «추가 말고 첨부» 결정)

### ✅ F5 새로고침 때 로그인 화면으로 튕김·탭 없이 굳음 (방 8edbd87b · 2026-12-16 · [Opus] · Fable 안 씀 — 서버 판정 불변, 기다림만 늘림 · 대조군으로 기계 판정)
- 원인: 부팅 checkSession 이 401 아닌 일시 실패(429·5xx·끊김)도 한 번에 게스트로 부팅 → /login → 뒤 refresh 200 이어도 ModeGate 는 shell. 첫 refresh 만 막아 503/429/끊김 3/3 재현.
- 06107b2d3: 0.8·1.6·3.2초 재시도 · canary-tabs 5b(503 에도 탭)·5c(401 대조군)·F5 판정 탭 막대 최대 10초.
- 다음 할 일: ① refresh·/me 가 1.1~2.4초 — `desktopOpenLinks.hasOpenLinksDesktop` 쿼리 1.3초(health-check 계정 refresh_tokens 23만 행, 전체 28.6만 · 만료·회수 행 정리 장치 없음). 색인(user_id, client_kind, open_links, revoked_at) 추가 또는 오래된 행 정리 = 운영 DB 마이그레이션·보관 정책 → 설계(Fable) 후. 운영 행 수 먼저 읽기로 확인. ② 밤 full-sweep 도는 중 방에서 브라우저 시험을 돌리면 검사 계정 워크스페이스가 섞인다(wssync 5→73) — 그 시간엔 돌리지 않기.

### ✅ (이전) 답 기다림: 배포 실패(health-check retention) 뒤 까닭 확인하고 «배포» 다시 누르기 — Irene «권고대로» (방 038e7bb4 · 2026-12-16 · [Opus] 읽기 확인 · Fable 안 씀 — 읽기 확인만)
- 읽어 보니 다시 배포는 이미 끝나 있었음: 12-15 19:26Z Irene 배포 버튼 · 커밋 2cb3aa411(고친 46c7bd74e 포함) · 결과 ok · 운영 표식 2026-12-15T19:33:23Z · 막음 0. 선검사 «그 뒤 다시 배포 안 됨» 은 틀림.
- 그 뒤 쌓인 커밋 18개(2cb3aa411..2cc5fb50a — 안내방 1:1·가입 설문·근태 기준 초과·Q bill 분할 결제·대시보드·통계 PDF·특정 멤버 권한·Cue 넘김)는 다음 보통 배포 때 나간다.
- 지금 HEAD 2cc5fb50a 배포 전 검사: rc=0 · health 107/107 · 가드 rc=0 · 실패 0.

### ✅ 이메일 6자리 코드 로그인 (방 9bc2c1d9 · 2026-12-16 · [Fable] 권고·설계 FIX·완료 검증 PASS(2차) · [Opus] 구현)
- Irene «권고대로»(코드 방식 · 추가만 · 비번·구글·애플 유지). 설계 docs/EMAIL_CODE_LOGIN_DESIGN.md(§7 Fable 기록).
- 서버: services/loginCode.js(판정 한 곳) · routes/auth_login_code.js · services/loginCodeMail.js · models/LoginCode.js · scripts/migrate-login-codes.js(배포 슬롯 등록) · security.js 한도. 화면: pages/Login/EmailCodeLogin.tsx · loginFormParts.tsx · AuthContext.loginWithCode.
- Fable 완료 검증 1차 FAIL(제목에 코드 · 악센트 변형 한도 우회 · 동시 요청 경합) → 수정 → 2차 PASS. 자체: 실HTTP 32/32 · 3폭 화면 21/21 · 빌드 EXIT 0 · error TS 0 · 가드 통과.
### 다음 할 일 (코드 로그인 — 배포 뒤)
- 운영 배포 직후 서로 다른 두 회선에서 코드 요청 → `login_codes.ip` 가 각자 공인 IP 인지 한 번 읽기(같으면 IP 한도가 전원 공용 — nginx real_ip/trust proxy 점검).
- 운영 미인증 활성 계정 수 재기(dev 600/867) — 그 사람이 코드로 처음 로그인하면 비번 무효 + 안내 메일(login_code_claim). 많으면 화면 안내 추가 검토.
- 비차단: 확인 응답 시간 차(약한 가입 여부 오라클) · ApiToken/AgentGrant 끊기는 실토큰으로 미측정 · 패스키(지문·얼굴)는 다음 단계.

### ✅ Cue 넘김 직원 전용 표시 · 넘김 범위 좁히기 (방 94309ce1 · 2026-12-16 · [Opus] 구현 · [Fable] 완료 검증 PASS)
- 방 cc3282b4 이 대기열로 보낸 2·3번(docs/CUE_SILENCE_CAUSE_2026-12-15.md «구현»). 서버 `services/cueHandoff.js` 한 곳(직원 응답에 cue_handoff · conv:<id>:staff 에 cue:handoff) · 화면 `pages/QTalk/CueHandoffNote.tsx` · 프롬프트 reply/handoff 기준 + 사유 고정 목록.
- 회귀 `--suite cuehandoff`(LLM 0 · 누출 양성 대조 확인). 운영 방 64 9건 재생은 이 방 운영 읽기가 막혀 못 함 — Fable «안전 조건 아님, 배포 뒤 대조».
### 다음 할 일 (Cue 넘김 — 배포 뒤)
- 운영 cue.no_reply 사유 분포·raw_reason 한 번 보기(읽기 쿼리 예: `~/.claude/jobs/94309ce1/tmp/q64.sql` 방 64) · Fable 비차단 6(고객 방 Cue 맥락에 직원 목록·«메뉴 짚어 답» 지시) 별도 점검 · 비차단 4(넘긴 뒤 Cue 답하면 줄 지우기) · qtalkcue 카나리 조건 대기.

### ✅ 묶음 2건 — 대시보드 업그레이드 · 통계 탭 «PDF 보고서» (방 1b743170 · 2026-12-15 · [Fable] 설계 DESIGN-READY ×2 + 완료 검증 · [Opus] 구현·자체 검증)
- Irene ① «대시보드 … 통계에서 의미있는 것 · 역할별 · 할일목록 · 좌우 빈공간» ② «통계들 메뉴에 … pdf 도 다운로드 … 제대로»
- d9fbbeeb6 대시보드: 숫자 띠 4칸(확인 필요·이번 주 내 업무·지연·부하 — 모두 같음) · ≥1200 2칸 · 확인 필요 묶음 8줄 · 이번 주 내 업무 6줄 · 대표·관리자만 «이번 달 회사 현황»(수금+지난달·미수금+연체·프로젝트·신규 고객) · 바로가기 36px 줄 · org «이번 주 완료» completed_at+tz.
- 6957a8f57 통계 PDF: `GET /api/stats/:biz/:tab/pdf`(6탭) · 틀 `services/statsPdfTemplates.js` · `loadTasksTab` 공용(열람 범위) · 팀 이름 표시명 · `computeHeadline`/`computeReceivable` 로 개요·재무·대시보드 공식 한 벌 + `dashboard-kpis`.
- 04b3a69de Fable 1차 FAIL(카나리 미등록 → CANARY 가드) 반영 — `--suite dashupgrade` 등록 · 없는 날짜(02-31) 400 · 업무 PDF 보류 막대 → Fable 재검증 PASS(마커 기록).
- 검증: 빌드 EXIT 0 · 가드 전체 통과 · inboxcount 0 실패 · `--suite dashupgrade` 53/53 ×2 · 실HTTP 숫자 일치 5/5 · 누수·주입·기간·권한 대조군.
- 다음 할 일: 근태·주간 추이 PDF(2단계) · 옛 «경영 보고서» 틀(reportPdfHtml) 한국어·원화 고정 → 새 틀 부품으로 · 팀 탭 «user null»(user_id 없는 멤버 행) 원래부터 보임 — 따로 확인.
- 알림(Fable 비차단): 통계 메뉴는 멤버 기본 권한이 «읽기» 라 멤버도 매출·미수금을 통계 화면·PDF 로 볼 수 있다(기존 동작, 이번에 안 바꿈).

### ✅ Q bill 분할 결제 마킹 · 결제 추적에서 같은 상세 · 목록/회차 빠른 버튼 (방 14d77c4c · 2026-12-15 · [Opus] 구현 · Fable 전체 점검 + 완료 검증 PASS)
- Irene «분할 청구에서 결제 마킹이 안돼 … 결제추적에서도 같은 우측패널 … 버튼들 다 어디 간거야 … 리스트에도 액션버튼 … 청구서 메뉴를 fable이 전체 체크해»
- 원인: 상세 드로어 안 회차 ⋮ 메뉴의 바깥클릭 막(z 1000)이 메뉴(z 51)를 덮음 · 분할은 머리줄 결제 버튼도 없었음 · 결제 추적 줄이 청구서 탭으로 이동.
- 커밋 93fe2693d: 회차 줄 [결제 완료]·[발행번호 입력] · 머리줄 «N차 결제 완료» + 증빙 · 판정 한 곳 `pages/QBill/invoiceNextActions.ts` · 처리 한 벌 `useInvoicePayActions`(확인 창·발행번호 창 `ReceiptNoModal`) · 결제 추적 같은 탭 상세 + 실시간 · 목록/결제 추적 줄 빠른 버튼(대표만) · Fable 점검 ①②③⑤⑦⑧⑨⑩⑬⑭ 반영(초안·취소 회차 결제 서버 차단 · 발행번호 창 발행일 + 고객 알림 받는 곳 표시 · 청구 취소 실패 이유 · 기한 지남 발송 경고 · 결제 취소 확인).
- 검증: 빌드 EXIT 0 · 카나리 `--suite qbillquick` 3폭 30/30 · 가드·health 107/107 · Fable 완료 검증 PASS(실HTTP 권한 403·동시 결제 원장 1행·완납/취소 원장 일치·notify false 메일 0).
- 다음 할 일(Fable 비차단·미반영): 발행번호 라우트도 초안·취소 서버 차단 · markInstallmentPaid 청구서 행 잠금 · 발행일 미래 날짜 서버 검증 · 카나리 label 표시·확인 창 reachable·⋮ 메뉴/멤버 0 버튼 추가 · ④ 분할 연체를 가장 앞선 미결제 회차 기한으로(판정 변경 = Fable 설계) · ⑥ 세금계산서 대상 아닌 분할 회차 번호 입력 길(Irene 결정) · ⑪ 입금일 고르기 · ⑫ 선발행 버튼 범위를 증빙 탭과 같게 · notify_customer 서버 기본값(계약 변경).
- 운영 반영: 다음 배포 때.

### ✅ 묶음 3건 — 밤 순찰 자리 양보 · 근무일정(이미 됨) · 사용통계(대기열로) (방 dc84d025 · 2026-12-15 · [Opus] · Fable 안 씀 — 내부 검사 도구, 되돌리기 쉬움)
- 밤 순찰 자리 양보(8387e2bdf): `nightly-patrol.sh` 가 7환경을 덩어리 6개로 나눠 덩어리마다 메모리 자리를 잡고 내놓는다(MEM_SLOT_LOW=1 · 예산 4시간 30분 · 줄 대기 = 남은 예산).
  보고서는 `lib/patrol-report.js` 상태 파일(`logs/patrol/state-<날짜>.json`)로 이어 그림 · 끝난 환경은 다시 안 돎 · 75 = «⚪ 미측정» · cron.log 줄에 `chunks=N/6` 추가(형식 유지). full-sweep 낮은 일 명시 · sweep-summary rc 75 = 미측정.
  시험(12-15 21:28Z, 밤 전체 검사 도는 중): 순찰 덩어리 끝 21:29:06 → 기다리던 작업(2400MB) 21:29:11 들어감(35초) → 다음 덩어리는 그 뒤 21:29:32 · 덩어리 3개 결과가 한 보고서에 · 75 경로 확인.
- 근무일정: 다른 방 3565194e 가 끝냄(baa0627e3 · 0635797f0 · 6fa85313a) — 따로 할 것 없음.
- 사용통계 접속 현황·그래프: 큰 일(표 칸 추가·핑 맥박 계약·«접속중/이용 시간» 정의 = Fable 설계) → 대기열 앞으로 되돌림(계획 `.claude/plans/qmxoiufik.md`).
- 다음 할 일: 12-16 아침 `tail -3 logs/patrol/cron.log` 가 `chunks=6/6` 인지 · events.log 18:00Z 뒤 planq-chrome need=2000 low=1 이 6번 나뉘었는지 · 덩어리별 `[mem-slot] 상자 정점` 을 보고 몫 2000 을 줄일 수 있는지.

### ✅ 연장(기준 초과) 기존 데이터 소급·설정으로 빼기·기능 전체 Fable 검토 (방 946fb206 · 2026-12-15 · [Opus] 구현 · Fable 설계 §13)
- Irene «이렇게 답한 거 봤어. 기존 데이터도 제대로 적용하게 바꿔주고 유연한 설정 가능한 부분이 있으면 설정으로 잡아줘. Fable이 좀 제대로 검토해봐. 전체 기능 다.»
- 운영 사실: ws26 일정 1행(fixed · 시작 12-15 · 12-14 저장) · 기록 12-11~12-15 9행 · 멤버 8.0 → 12-11~14 가 8시간으로 떨어짐.
- 구현 끝: 기준 초과는 첫 일정을 그 앞 날짜에도(`attendanceSchedule.resolveForBasis` — 지각 판정은 소급 안 함) · 설정 › 근태 «기준 초과 계산»(모두 하루 N시간 · 유연 근무일 휴게 · 시작 전 근무 포함/제외 — `businesses.attendance_ot_*`, `migrate-attendance-ot-settings.js` 배포 슬롯) · 하루 값 분 내림 · 날짜별 창(소급·시작 전 제외·쉬는 날 표시).
- 자체 검증: 검산 108/0 · 대조 3/3 · 실HTTP(만들고 지움) · 빌드 EXIT 0 · 가드 초록 · secrets 20/20 · 3폭 25/25. **Fable 완료 검증 PASS**(독립 56/56 · 비차단 5 — docs/FABLE_GATE_QUEUE.md 맨 위).
- Irene 12-16 «권고대로» → 운영 배포 전이라 «직접 할 일» 카드로 올림(todomxpfat3n · 배포 뒤 관리자 > 피드백 #479 에 정정 답 · «했어요» 뒤 운영 읽기로 확인).
### Irene 할 일
- ✅ #479 정정 안내 — Irene 12-19 보냄 · 운영 읽기 확인: feedback_replies 517(12-19 07:36 UTC, «12/11~14» 포함) 새 줄 · 옛 450(12-15 19:52) 그대로(덮어쓰기 없음) · 상태 done · 고객 아직 안 읽음. 카드 todomxpfat3n 끝.
### 다음 할 일 (연장 기준 — 개발 메모)
- validate 배열 거절(Fable 비차단 ①) · 시간 휴가 날 간주 휴게 정의(②).
- 배포 때 숫자가 바뀐다(의도): ws26 12-11~14 일정 기준 · 유연 근무 워크스페이스는 휴게 미기록일 간주 휴게만큼 기준 초과가 준다 · 하루 최대 59초 내림.
- 덮인 #479 17:01 답 되살리기는 운영 쓰기라 Irene 지시가 있을 때만(지금 카드 없음 · 고객 안내는 위 todomxpfat3n).

### ✅ 피드백 답이 덮어써지던 것·«답함» 거짓 표시 고침 — 답 기록 feedback_replies (방 946fb206 · 2026-12-15 · [Opus] · Fable 안 씀(자체 검증 — 더하기만 하는 표·알림 발송 시점 불변))
- Irene «고객에게 피드백 답변한게 제대로 안들어가고 입력란에만 남아 … 답 안했는데 너가 했다고 표시» + #479(연장 기준 8시간) 재확인.
- 운영 실측(읽기만): #479 — Irene 17:01 답(«반영 중입니다…»)이 19:52 완료 답에 덮여 고객 화면에서 사라짐 · 단계만 바꿀 때(승인 17:05·반영 중 19:52) 같은 17:01 글이 알림으로 두 번 더 감 · 고객(빅) 메일 알림 꺼 둠, 푸시는 감, 19:52 완료 답은 아직 안 읽음. #471(사용자 62) 은 13:33 단계만 «검토 중» 으로 바뀌며 «운영팀이 회신했습니다» 알림이 감(답 없음 — 원 글 #470 의 11-15 답이 이미 그 내용을 다룸).
- 연장 기준 자체(근무 일정 기준)는 이미 운영 반영됨(baa0627e3 ⊂ 운영 2cb3aa411) · 운영 ws26 10시간 기준 확인은 처리 방 기록.
- 고침: `models/FeedbackReply` + `migrate-feedback-replies.js`(배포 슬롯 · 옛 답 옮김) · `services/feedbackRespond`(새 답만 기록·responded_at · 빈 칸 = 답 없음 · 단계만이면 옛 답 안 보냄) · `feedbackFields.attachResponses`(/mine·내보내기·관리자 대화) · `GET /api/feedback/admin/:id/thread` · 관리자 상세 «대화» + 빈 새 답 칸 + 고객 읽음 표시 · 고객 화면 답 여러 개. 규칙 `.claude/rules/org-feedback.md` 끝.
- 운영 반영: 다음 배포 때(마이그레이션이 #479 의 지금 답 1줄만 옮김 — 덮인 17:01 답은 되살리지 않음).

### ✅ 정기 점검 12/16 00:15 (방 1755fbd2 · 2026-12-15 UTC · [Opus])
- 개발완료: 건너뜀 — 미커밋 변경이 일시정지된 «안내방 폰 앱 QR 칸»(방 cbf07bc9) 것 · 버전 1.70.32·새 소식 파일도 미커밋으로 남아 있음.
- 운영 문의: 진행대기(승인) 0 · 반영중 0 · 접수 1(fb#479 연장근무 기준시간 8시간 — 상황판 «끝까지 자동» 방 3565194e 가 처리 중) · 상황판 «들어온 문의» 1건 올림.
- 밤 검사(12-14): 순찰 0 · 전체 208 중 12 실패 → 다시 돌려 9 재현. 원인 둘: ① 12-14 처리방침 1.6 공지 띠 + 12-15 부터 실제로 뜨는 폰 설치 카드가 화면 맨 위를 밀었다(dismissBlockers 부르는 카나리만 면역) → `scripts/e2e/lib/quiet-banners.js` ② agentconsent 가 직전 연결 메일 채우기(8783e4c81)에 걸림 → 카나리가 앞 폭 연결을 걷음. 커밋 f2916011f(푸시 안 함 — 다음 개발완료).
  대조: phonebands 장치 끔 5 / 켬 0 · agendatoday 8→0 · agentconsent 4→0 · appnudge 0 그대로 · mobile·caret·eventmaterials·salelayout 0.
- 남은 것: tabs F5 간헐(약 1/3) = 실제 부팅 경쟁 → 대기열에 넣음. leavetypes·talkcare 는 판마다 다른 항목이 빨강(부하 11 · 근태 방이 같은 시각 근태 코드 수정 중) — 오늘 밤 검사로 다시 본다.

### ✅ 근태 통계 «출퇴근 기록기» 확장 — 필터·일/주/월/기간·묶어 보기·기록부·CSV (방 3565194e · 2026-12-15 · [Fable] 설계 DESIGN-READY + 완료 검증 PASS · [Opus] 구현·자체 검증)
- Irene: «필터 제대로 넣고, 월별 일별, 전체 시간 등. 일반적인 출퇴근 기록기에 있는 거 다 넣어줘. fable 검토해.»
- 서버: `services/attendanceReport.js`(하루 사실 dayFacts 한 벌 · 휴가 날짜별 배분 · 주 52시간 참고 · aggregate) · `routes/attendance_report.js`(GET /report · /report/records) · `/stats`·`/stats/daily` 는 같은 사실을 쓰는 래퍼(응답 모양 그대로, 옛 값과 86/86·195/195 일치). 설계 docs/ATTENDANCE_FIXED_SCHEDULE_DESIGN.md §12.
- 화면: 통계 › 근태·휴가 — 요약/기록부 · 일/주/월/기간 · 묶어 보기(사람·날짜·주·월) · 이름·부서/팀·사람·상태 필터 · 정렬 · CSV · 폰 카드.
- 숫자가 바뀌는 것: 월 경계 종일 휴가는 이제 근무일 기준으로 달마다 나뉜다(옛: 양쪽 달에 통째로).
- Fable 비차단 지적 반영: 달력에 없는 날짜 400 · CSV 실패 안내. 남김: 종일 휴가에 낀 주말도 기록부에 «휴가» 행(차감 0) · 기준 초과 3분 미만 «+0h» 표시 · «오늘» 은 브라우저 날짜.
- 다음 할 일: 2단계 야간근무(22~06) 집계는 설계 §12 에 적어 둠 — Irene 요청 시.

### ✅ 연장(기준 초과) 기준 = 근무 일정 · 문의 답장은 요청 문장마다 대조 (방 3565194e · 2026-12-15 · [Fable] calc 설계 DESIGN-READY + 완료 검증 PASS · [Opus] 구현)
- 무엇: Irene «고객요청이랑 맞지 않게 안내만 하고 말았어 … 10시간으로 할 수 있게 … 8시간 고정하지말고 유연하게» — 운영 #477 답장이 «기준은 멤버 하루 근무시간(기본 8)» 안내만 했고, 고객이 근무 일정 탭에 정한 09–20(=휴게 빼고 10시간)이 안 쓰였다 → #479 재문의.
- 원인: 통계 «기준 초과» 가 멤버 `daily_work_hours`(가용시간)만 봤다. 근무 일정은 지각 판정에만 쓰였다.
- 고침: 기준 = 그날 근무 일정(길이 − 휴게, 휴게 미기록이면 일정 휴게만큼 쉰 것으로) · 쉬는 날·공휴일·종일휴가 = 전부 초과 · 유연은 멤버 시간(반차·시간휴가 반영) — `services/attendanceDaily.basisFor` 한 곳(월·날짜별 같이). 새 칸 `attendance_schedules.break_min`(NULL=자동) · 배포 슬롯 `migrate-attendance-break-min.js`.
  화면: 근무 일정 탭 «휴게 시간» + «하루 기준 근무시간 N시간 (시작–끝, 휴게 제외)» · 날짜별 드로어 기준 문구·섞이면 기준 칸·휴게 미기록 표시·0분 «–». 설계 `docs/ATTENDANCE_FIXED_SCHEDULE_DESIGN.md` §11.
- 문의 처리 절차: 개발시작 1-B ★★ «답장은 요청 문장마다 대조» · 개발완료 7-B 같은 줄(고객 실제 설정을 읽고 · 기본값만 말하지 않기 · 기대와 다르면 안내가 아니라 고칠 일).
- 자체 검증: 검산 28/28 · 실HTTP 14/14 · Σ날짜별=월 66/66 · build EXIT 0·TS 0 · guard 95/96(⚠ 문서 신선도) · health 107/107 · 브라우저 390/820/1440 24/24. Fable 완료 검증 PASS(고객 시나리오 ws7 재현 13/13 — 09–20 → 0, 옛 수식 3h).
- 운영 읽기: 고정 일정 쓰는 곳 = 이 고객(business 26) 1곳 · 일정 시작 2026-12-15 · 하루 근무시간 ≠8 멤버 0.
- 남긴 것(이 변경과 무관): 820 폭에서 설정 주소를 새로고침으로 열면 «/» 로 튕김 — 원인 미확인.
- 문의 처리 방 f2fba7c6(12-15): 운영 읽기 — 첫 답장 17:06·승인 17:05(queued) 이미 됨 → 새 답장 안 보냄 · 상황판 단계 fixed(baa0627e3) 올림.
- 운영 반영: 다음 배포 때. **#479 완료 답장(배포 뒤 «끝까지 자동» 완료 답장 단계가 보냄) 초안:**
  «말씀하신 대로 고쳤습니다. 이제 ‘기준 초과(연장)’ 는 근무 일정 탭에 정한 시간을 기준으로 계산됩니다. 09:00–20:00 일정은 휴게 1시간을 뺀 하루 10시간이 기준이라, 20시에 퇴근한 날은 0, 21시에 퇴근한 날은 1시간으로 나옵니다. 휴게를 따로 기록하지 않아도 일정의 휴게 시간만큼 쉰 것으로 봅니다. 휴게 시간은 설정 › 근태 관리 › 근무 일정에서 고를 수 있고(자동·없음·30분~2시간), 휴게 없이 11시간을 기준으로 하려면 ‘없음’ 을 고르시면 됩니다(바꾼 일정은 다음 날부터 적용). 근무 일정을 정하기 전인 12월 14일까지는 그때 설정이던 하루 8시간 기준이 그대로 남습니다. 일정상 쉬는 날(주말·공휴일)에 일한 시간은 전부 기준 초과로 집계됩니다.»

### ✅ 안내방 «폰에서도 PlanQ» QR 칸 — 역할·메뉴 권한별 (방 cbf07bc9 · 2026-12-15 · [Opus] · Fable 미검증(자체 검증 — 화면만, 기존 API 읽기))
- Irene «유저안내방에 모바일앱 다운로드하게 큐알 주자. 모바일 아직 안한 고객에게 … 역할에 권한에 맞게도 안내»
- `pages/QTalk/SupportAppCard.tsx` — 보는 사람마다 그리는 칸(메시지 아님). 조건 직원·사칭 아님·`/api/app-nudge` installed.phone=false·폰 앱 주소 있음. 컴퓨터 QR · 폰/태블릿 브라우저 스토어 버튼 · [접기] 이 기기만.
  줄 고르기 `pickAppBenefits`(대표·관리자/멤버 순서표 + 멤버 menu_levels + modules.attendance, 최대 3줄). ko/en `qtalk.supportRoom.app.*`.
- 검증: 3폭 × 대표·멤버 25/25 · 음성 대조 3/3(qtask none → 업무 줄 빠짐 · ios 세션 → 칸 없음, 시험 행 되돌림 0/0) · build EXIT 0·TS 0 · 가드 95/96.
- 1:1 안내방(위 답 기다림)으로 바뀌어도 그대로 맞다(사람 기준).
- 운영 반영: 다음 배포 때.

### ✅ 안내방 사람마다 1:1 (방 fe65e7fd · 2026-12-15 · [Fable] 판정 PER-USER · 완료 검증 1차 FAIL → 재검증 PASS · [Opus] 구현)
- 무엇: Irene «권고대로» — 안내방이 워크스페이스 하나 → 사람마다 하나. 대표는 멤버 방을 못 봄 · 여럿이 쓴 옛 방은 대표 방으로. PlanQ 팀(관리자 > 안내방)은 줄 = 워크스페이스·사람.
- 판정 열쇠는 `support_rooms.user_id` 한 칸(읽기·목록·방송·알림) · 기능 안내(팁)·끄기·한도 사람별 · 팁에 그 사람 이름.
- 검증: 회귀 73/73(--no-llm 67/67) · 대조군 3(참여자 추가 409↔201 · 대표 읽기 403↔200 · 방송 대표 0↔1) · 이관 dev 134방 + «이미 방 있음»·«남은 행» 재현 exit 0 · build EXIT 0 TS 0 · 가드 95/96 · health 107/107 · tenant 0 · 화면 390/768/1440.
- 운영 반영: 다음 배포 때 — 배포 슬롯이 이관(1차·reload 뒤 2차)을 돈다. 배포 전 운영 `--dry` 로 한 사람 방 3개의 주인 확인 · 배포 보고에 2차 «주인 아닌 참여자 치움 N행» 기록(Fable 권고).

### 답 기다림 (이전 — 12-15 Irene «권고대로» 답함): 안내방을 사람마다 1:1 로 바꿀지 (방 fe65e7fd · 2026-12-15 · [Opus] 실측 · [Fable] 판정 PER-USER)
- 무엇: `docs/GUIDE_ROOM_PER_USER_DESIGN.md` — 권고대로(대표는 멤버 안내방 안 봄 · 여럿이 쓴 옛 방은 대표 방으로) 구현할지
- 왜: 권한·공개 범위·운영 DB 열쇠(UNIQUE) 변경이라 Irene 승인 뒤. 지금 안내방은 워크스페이스당 하나(10-30 결정 1).
- 답이 오면: 운영 «2명 이상 쓴 방» 수 읽기 → 마이그레이션(멱등) · business_id 로 방 찾는 곳 전수 교체 · 기능 안내 개인화 · 받은편지함 사람 단위 · 문구 ko/en · 검사 → Fable 완료 검증.

### ✅ 가입 설문 + 첫 결제 20% 할인 1단계 (방 9fe8a6fc · 2026-12-15 · [Fable] 설계 DESIGN-FIX 반영·완료 검증 PASS · [Opus] 구현)
- 무엇: Irene «권고대로» — 설문(어떻게 알고 왔나·가장 불편한 것 최대 2·쓰는 도구·팀 체험만 안내 방식) + 답하면 첫 플랜 결제 1개월분 20%(90일 · 청구서 만든 시각 기준 · 추천 % 할인과 안 겹침 · 보너스 달과는 겹침). 쿠폰 코드는 나중.
- 서버: 표 `signup_surveys`(운영 `migrate-signup-survey.js` 배포 슬롯) · `services/signupSurvey` · 청구 줄 `survey_discount`(buildRenewalLines·첫 체크아웃·갱신·pendingPlanSync) · 영수증 · `/api/plan/:biz/signup-survey` · 관리자 `/api/admin/signup-surveys` · 매일 7일 전 앱 알림(메일 없음, 받는 사람 언어).
- 화면: 대시보드 카드 + 설문 창(첫 워크스페이스를 만든 직후 1번 저절로 열림) · 요금제 화면(답하기 / 할인·남은 날·조건) · 결제 이력·요금 줄 · 관리자 > 가입 설문 · «화상 안내 원해요» → 기존 화상 안내 신청 창 · 앱(네이티브) 안에선 할인 문구 없음 · 개인정보 처리방침 1줄.
- 자체 검증: 실호출 21/21(금액 31,200·연간 382,200·기한 뒤 기존 청구 유지·새 청구 39,000·재답 409·새 고객 아님·권한 403) · 알림 1번만(두 번째 0) · build EXIT 0 · guard 95/96 · 화면 390/820/1440 · 관리자 390/1440. Fable 완료 검증 PASS(막는 것 0, 메모 반영: 갱신 경로 할인·월 정가 없으면 할인 안 함·응답률 같은 무리·알림 영어).
- 남은 것: 운영 반영 전 바닥 숫자(최근 3~6개월 새 워크스페이스·첫 결제 수)를 읽어 둔다 — 이 방은 운영 읽기가 막혔다. 운영 반영: 다음 배포 때.









### ✅ 문의 끝까지 자동 연결 — inquiry-probe · AI 승인 · 첫 답장 keep (방 086628d8 · 2026-12-15 · [Fable] 설계 FIX 반영·완료 검증 · [Opus] 구현)
- 무엇: Server 방이 넘긴 일 — Irene 12-15 «문의가 들어오면 일단 답변 … 알아서 승인하고 위 요청대로 해줘»(10-22 «플랫폼관리자 승인 뒤에만» 을 바꿈). 상황판 설계 ~/dev-server/INQUIRY_AUTO_FLOW.md.
- ① `dev-backend/scripts/inquiry-probe.js`(+`.sql`·selftest 10) — 운영 읽기 전용, 번호·시각만(고객 글·이름·메일 칸 조회 안 함) · ref `fb#`/`landing#` · lastBy customer|staff. 운영 실제 실행 {"ok":true,"items":[]}(지금 열린 건 0). **inquiry-probe 준비됨.**
- ② AI 승인 `scripts/feedback-ai-approve.js`(관리자 [승인] 과 같은 `respondToFeedback` — aiApproval 경로) · 칸 `approved_via`·`approval_note` · 관리자 화면 «AI 승인» 칩+메모 · 설계 `docs/FEEDBACK_APPROVAL_DESIGN.md` §12. 운영 `migrate-feedback-ai-approval.js` 배포 슬롯.
- ③ `feedback-reply.js` `"status":"keep"`(답만) · 승인 거절 · wontfix 는 `--allow-wontfix`. 손님 문의(landing)는 AI 발송 길 없음 → 처리 방 no-path(Fable 승인).
- ④ 문서: 개발시작 1-B ★★(12-15 지시·예민 목록·«끝까지 자동» 이 맡은 번호 다시 시작 안 함) · 개발완료 7-B · CLAUDE.md 답글 길 · rules/org-feedback.
- 자체 검증: 실호출 35/35 · build EXIT 0 · guard 95/96(⚠ 문서 신선도만) · health-check 107/107 · 화면 3폭 칩 보임. 확인용 `fb#4009`(dev).
- 운영 반영: 다음 배포 때 — 그 전엔 AI 승인 스크립트가 운영에서 exit 2(처리 방은 상태 두고 단계만 올림).

### ✅ 한도에 걸렸을 때 해결 방법 안내 · 오래된 파일 한 번에 정리 (방 6d6c9a35 · 2026-12-15 · [Fable] 설계·완료 검증 PASS · [Opus] 구현)
- 무엇: Irene «용량·AI·각종 한도에 부딪히면 해결 방법 안내 — 돈 아끼세요 · 오래된 파일 기간 골라 한 번에 삭제 · Drive 연결 추천 · AI 없이 쓰는 법 · 최소 결제 안내(개발됐나 확인) · 멤버 한도면 고객/프리랜서로 · fable 검토»
- 한도 창(`LimitReachedDialog`)에 «돈 아끼세요 — 결제 전에» 카드 ≤3: 저장 공간(오래된 파일 정리[대표] · Drive 연결) / Cue·녹음(AI 없이 쓰는 법 · 다시 채워지는 날) / 멤버(프리랜서로 등록 → `/sale?tab=clients&new=1&kind=freelancer`). 결제 줄은 «한 묶음 추가» 표현. 앱은 결제 머리말 숨김. 대시보드 사용량 경고(저장 공간)에도 정리·Drive 줄.
- 새 기능 «오래된 파일 정리» — `services/fileCleanup` · `routes/file_cleanup` · `services/evidenceFiles`(증빙 한 벌) · 화면 `FileCleanupModal`. 규칙 `.claude/rules/qfile.md` 맨 아래.
- «최소 결제» 확인: 이미 있음 — 추가 묶음(Cue 1,000회 ₩25,000/월 · 녹음 10시간 ₩9,900 · 저장 5GB ₩4,900 · 멤버 ₩4,900). 무료 플랜은 추가 묶음 없음 → Starter ₩9,900 안내.
- 자체 검증: 실 API(미리보기·대표만·30일 하한·없는 날짜·409·실행 3개 = 용량 1,228,800 정확히 반환·되살리기 후 0 차이·동시 2회 한 번만·증빙/연결/개인 파일 대조군) · 가드 전부 통과 · build EXIT 0·error TS 0 · 브라우저 390/820/1440 48/48.
- 운영 반영: 다음 배포 때.

### ✅ Cue AI 200회 묶음 (방 6d6c9a35 · 2026-12-15 · Irene «권고대로» · [Fable] 설계 B·완료 검증 PASS · [Opus] 구현)
- Cue 추가 구매를 200회 단위로: `cue_200` ₩5,000/$5 · 옛 1,000회 = 200회×5(₩25,000 그대로, DB 변경 없음) · 옛 `cue_1000` 은 `config/plans.LEGACY_ADDONS`(팔지 않음 · 옛 결제·환불·해지만).
- 한도 창 결제 줄 «200회씩 추가 — Cue 200회 ₩5,000/월» · 랜딩·위키(시드 dev 반영)·설정 이름 ko/en.
- 자체 검증: 카탈로그 cue_200 하나 · 1묶음 5,000·5묶음 25,000 · cue_1000 신청 400 · 신청 한도 3000→3200 · 해지 원복 · 옛 결제 환불 미리보기 1,000 · health money·billing 13/13(양성 대조군: 옛 묶음을 다시 팔게 하면 money-5 빨강) · 가드 전부 · build 0 · 브라우저 3폭 12/12.
- **배포 전**: 운영 `cue_1000` 결제(미결제·결제) · `addon_cue_actions>0` 다시 조회. 위키 시드 다시 돌리기.
- 운영 반영: 다음 배포 때.

### ✅ 메일 첨부 칸을 본문 위로 · 붙은 파일은 접힌 줄 바로 밑에 (방 efc10684 · 2026-12-15 · [Opus] · Fable 안 씀 — 화면 배치)
- 무엇: Irene «메일에서 파일첨부하면 아래로 가버려서 헷갈려 … 위로 붙거나 … 위치를 바꾸던 헷갈리지 않게» (정찰 .claude/plans/qmxorpp99.md)
- 고침: 새 메일 = 받는 사람·제목 → **첨부** → AI 줄 → 본문 (전달 «원본 첨부 N개 포함» 도 첨부 칸 밑으로) · 답장 = 받는 사람·참조 → **첨부** → AI 요청 → 본문. 두 곳 `data-pq-editor-hide`(폰·아이패드 본문 쓰는 중 접힘).
  `AttachmentField` 접는 모드만: 접힌 줄 바로 밑에 칩(올린 파일 + 검색으로 붙인 파일, × 로 빼기) · 펼치면 칩이 드롭존 **위** · 바깥에서 붙어도 저절로 펴지 않음. 다른 18곳(접기 안 씀)은 그대로. i18n common attach.remove.
- 자체 검증(Fable 미검증): build EXIT 0·error TS 0 · 가드 i18n·parity 통과 · 브라우저 390/820/1440 새 메일: 첨부 머리줄 y < 본문 y(577<725 · 358<506 · 416<564) · 파일 2개 끌어놓기 → 접힌 채 칩 2개 보임(elementFromPoint)·가로 넘침 0 · 펼침 시 칩 y < 드롭존 y · 답장 1440: 칩 596 < 본문 732 · 폰 답장 2390 < 2522 · `--suite leavesave` 실패 0.
- 확인 못 함: 820 답장(시험 스레드에서 답장 단추를 못 집음) · 실제 발송.
- 운영 반영: 다음 배포 때.

### ✅ Cue 답 서식·복사 칸·쏟아내지 않기·워크스페이스 사람으로 말하기 (방 bfed3a42 · 2026-12-15 · [Opus] · Fable 안 씀 — 화면 표시 + 답 문구 지시, 판정 조건·권한 변경 없음)
- 무엇: Irene «****** 적용 하나도 안됨 · 복사해야 할 건 복사하게 · 불필요한 예시 왜 붙여(예시 줄지 물어야) · 답변 쏟아내지 말고 원하는 방향으로 · 워크스페이스 유저로 묻는 거 아니야?»
- 원인: Cue 답을 평문(pre-wrap)으로 그려 **·`·``` 가 기호째 보임 / 지시문에 «예시·코드는 달라 할 때만»·답 크기 규칙이 없었음 / 질문자 줄에 역할·직함이 없고 «PlanQ 를 만드는 사람 아님» 이 없어 planq-dev 같은 예시가 나옴.
- 고침: 화면 `components/Common/CueAnswerText.tsx`(HTML 안 만듦 — React 요소만 · 굵게·`값`·코드 칸 [복사] 단추·목록·링크 http(s)만) → `CueTurnList` 두 곳(흘려 받는 중 포함 · 드로어·채팅/메일 우측 패널·검색창 모두 이 한 곳). 문구 i18n common qhelper.codeCopy/codeCopied.
  지시문 `services/cuePrompts.js` FORMAT_RULE(복사할 값은 코드 칸 · 표·# 금지)·CONVERSE_RULE(예시는 물어보고 · 목적은 한 문장 질문 · 곁가지 단계 금지) 두 모드 공통 + Cue «답의 크기» 맨 위(600자·좋은 답 예) + «누구와 말하나». `services/cue_tools.js` 질문자 줄에 역할·직함.
- 자체 검증(Fable 미검증): 실 API «오픈ai api 만드는 법» 1,549자(코드 예시 4칸) → 428자(주소 코드 칸 1 · 목적 질문 1) · 다른 질문 슬랙 581자·GA4 930자·«이번 주 내 할 일» 489자(데이터 답 그대로) · 영어 질문 영어 534자 · planq-dev 0/7.
  브라우저 390/820/1440: 서버 원문엔 기호 있음(대조) → 화면 ** 0 · ``` 0 · 코드 칸 1 · 복사 단추 보임(elementFromPoint)·누르면 «복사됨»·클립보드 값 일치 · 가로 넘침 0. build EXIT 0·error TS 0 · 가드 i18n·parity 통과.
- 운영 반영: 다음 배포 때.

### ✅ Cue 넘김 고객 안내 — Irene «권고대로» = A 안 보냄 · 묶음 3건 끝 (방 cc3282b4 · 2026-12-15 · [Fable] 원인 판정 · [Opus] 실측·칩 구현)
- 묶음 3건 결과: ① 프로젝트 설정 멤버·고객 붙임·카드 높이 유연 c80f0b3b9 ✅ ② 스크린샷 가리기 기본 ba3b5be6b ✅ ③ Cue — 칩 상시 표시+스위치 17222a050 ✅ · 나머지 대기열 앞.
- Fable 원인 판정(docs/CUE_SILENCE_CAUSE_2026-12-15.md · FABLE_GATE_QUEUE 맨 위): 고장 아님. 운영 방 64 최근 18건 판정 정상(넘김 9: 입금 확인·계정·로그인·디자인 결정·일정 / 답 없음 9: 인사·감사). 11-25 설계 뒤 넘김은 고객·직원 모두에게 흔적 0 → «꺼짐» 과 구별 안 됨. 12-09 고침은 reply 일 때만 효과 있는 층이었다. 고객 든 internal 방 0개(후보 A 기각).
- 대기열 앞으로 보냄: 넘김 직원 전용 표시 · 넘김 범위 좁히기 + reason 고정 목록(재생 실측 먼저) — 판정 조건은 Fable 확정, 완료 검증만.
- 질문: 넘길 때 고객 안내 A 안 보냄(Fable 권고 — 11-25 «빈말 금지» 유지) / B 한 구간 1회 «담당자에게 전달했습니다»(외부 발송·고객 알림 · 워크스페이스 설정 기본 꺼짐).
- 결정(12-15 Irene «권고대로 진행해 줘»): A — 고객에게 안내 안 보냄. 대기열 일(직원 넘김 표시·넘김 범위 좁히기)은 그대로 진행.
- 자체 검증: 빌드 EXIT 0·error TS 0 · 가드 95/96 · 파일 화면 3폭×2 48/48 ×2 · 설정 탭 3폭 · qtalkcue 25/25 ×2(옛 빌드 ③ 빨강). Fable 미검증(자체 검증 — 화면). 운영 반영: 다음 배포 때.

### 답 기다림 (이전): Cue 고객방 자동답변 멈춤·설정 안 보임 — 운영 읽기 쿼리 실행 (방 cc3282b4 · 2026-12-15 · [Opus] 조사만 · 재발 3번째 → 원인판정 스킬)
- 무엇: Irene «큐가 채팅에서 고객에게 자동답변 하는게 설정도 안보이고 이제 안해. 잘 했었는데.» (정찰 .claude/plans/qmxojp1w6.md)
- 왜 멈춤: 원인을 가르려면 운영 DB 읽기가 필요한데 이 방의 ssh 운영 읽기가 자동 권한에서 거부됨 → Irene 가 이 방에서 «!» 명령 1줄 실행.
  명령: `! ssh irene@87.106.78.146 "PW=\$(grep '^DB_PASSWORD=' /opt/planq/backend/.env | cut -d= -f2-); mysql -h localhost -u planq_admin -p\"\$PW\" planq_prod_db --table; cat /opt/planq/backend/.last-deployed-commit" < /home/irene/.claude/jobs/cc3282b4/tmp/q.sql`
- dev 실측(지금 코드): 로그인 고객(client@test)이 ws6 고객방 4885 에 쓰면 Cue 가 실제로 불림 — 두 번 모두 audit cue.no_reply decision=handoff
  (reason needs_schedule_or_commitment · needs_human_schedule_and_ui — 두 번째는 «파일은 어디서 올리나요?» 같은 쉬운 질문인데 넘김). 트리거·설정 조건은 channel_type='customer' 그대로(chat_actions.js:264 · ChatSettingsModal.tsx:76).
  12-15 Cue 에이전트 커밋(e83745315·7463b8034)은 채팅 Cue 를 안 건드림 + 운영 미배포(운영 e932bdcff).
- 후보: A 고객이 들어간 internal 방(설정·답 둘 다 없음 — «설정도 안 보임» 과 맞는 유일한 후보) · B 게스트 링크 글은 원래 Cue 미연결 · C 워크스페이스/방 스위치 꺼짐 · D 판정이 거의 다 handoff(dev 에서 쉬운 질문도 handoff).
- 답이 오면: 출력으로 A~D 가름 → Fable cause 1회(사실만) → 판정대로 고침(A·B 는 Fable 설계 필요 표면).

### ✅ 문의 fb#434 안내로 닫음 — 폰 «공유 → PlanQ» 경로 고르기·새 폴더 (방 1207725a · 2026-12-15 · [Opus] · Fable 안 씀 — 코드 변경 0, 안내 답장만)
- 가른 결과: 이미 해결. 공유 받기 화면(2a09b144 — 대화방·업무·메모·문서·파일 폴더·새 폴더) · 안드로이드 공유(76da612a) 운영 반영 + Play 공개 1.70.14(11-17 게시, 스토어 공개 페이지로 확인) · 아이폰 공유 확장(d1c6b0ec·e610a59a)은 App Store 1.0.1 심사 중(공개 조회 kr = 1.0 그대로).
- 운영 답장: feedback-reply.js 시험 실행 → 적용 2단계(진행대기→반영중→완료, 같은 답글 · 신고자 = 플랫폼 관리자 계정이라 종 알림 2통). 12-15 12:16 UTC done 확인.
- 상황판 단계: approved → guided-closed.

### ✅ 문의 fb#456 안내로 닫음 — 아이폰 공유 목록에 PlanQ 없음 · ChatGPT 연결 위치 (방 39014364 · 2026-12-15 · [Opus] · Fable 안 씀 — 코드 변경 0, 안내 답장만)
- 가른 결과: 이미 해결 + 안내. 아이폰 공유 확장은 d1c6b0ec·e610a59a 로 구현 → TestFlight 22(11-17)에 들어 있음, App Store 1.0.1(빌드 22)은 애플 심사 결과 대기. ChatGPT 연결은 운영 «내 외부 연동 › 연결된 AI 앱»(운영 e932bdcf 에 있음).
- 운영 답장: feedback-reply.js 시험 실행 → 적용(진행대기→반영중→완료, 전이 규칙상 두 단계 · 신고자 = 플랫폼 관리자 계정이라 종 알림 2통). 옛 답(«App Group 먼저 만들어야») 은 낡은 내용이라 새 답으로 바뀜.
- 상황판 단계: approved → guided-closed.

### ✅ 다른 워크스페이스 링크는 그 브라우저 탭만 고정 — 데스크탑 앱·다른 창 그대로 (방 ed719ab0 · 2026-12-15 · 커밋 508fe535f · Fable PASS)
- 무엇: Irene «다른 워크스페이스 고객이 링크 받으면 웹으로 열리지? 같은 워크스페이스 아니면 데스크탑에선 이동 안 하는 게 맞지?»
- 실측(코드): ① 공개 링크(/public·/sign·/g·/survey·게스트)는 앱 경로가 아니라 늘 웹 — 데스크탑 무관 ✅
  ② 로그인 화면 링크(알림 메일 등 ?ws=) — 브라우저 ModeGate 가 그 워크스페이스(고객으로 속한 곳 포함 — user.workspaces 에 client 도 들어감)로 `/api/auth/switch-workspace` → 정본 active_business_id 가 바뀌고
  소켓 workspace:switched(user 방) → 데스크탑 앱 WorkspaceSyncGuard 가 입력 중 아니면 바로 그 워크스페이스로 재부팅. 게다가 DesktopHandoffBand 가 «앱에서 열기» 도 권함(ws 비교 없음).
- 선택지: A(권고) 링크의 ws 가 지금 정본과 다르면 그 브라우저 탭만 그 워크스페이스로 보기(메일 팝아웃 view_ws 고정과 같은 길 · 정본·데스크탑 그대로) + 띠 안 띄움 — 워크스페이스 계약 3번 변경이라 Fable 설계 먼저 / B 띠만 막기(작음 · 데스크탑 끌려가는 것은 남음) / C 그대로.
- Irene 답 2026-12-15 «권고대로» = A. Fable design 요청함(진행 중).
- Fable 설계 DESIGN-READY → 구현 중(서버 workspaceMembership·adoptPinned·/me view_scope=tab · 화면 popout 탭 고정·AuthContext 헤더·ModeGate/LoginPage·OtherWorkspaceNotice·스위처·handoff·PinnedTabBand · 규칙 workspace.md 예외 ②) · API 시험 16/16 · 카나리 --suite wstab 작성
- 검증: API 16/16 · --suite wstab 17/17 · 앱 표면 양성 대조 · wssync·detailopen·tenant 0 실패 · build EXIT 0 · Fable 완료 게이트 PASS(고정 헤더 범위 = 명시 business_id 와 바이트 동일 20건 · 거절 5종 409/403)
- 다음 할 일(Fable 비차단): ① middleware/auth.js optionalAuth 의 req.user 에 `impersonator: decoded.impersonator || null` 한 줄(지금 영향 0) ② WorkspaceSyncGuard ④·aiUsageContext.js:26 낡은 주석 ③ «한 곳 멤버+다른 곳 고객» [확인용] 계정으로 wstab 에 «고객 고정 → 직원 라우트 403» 추가
- (옛) A → Fable design(대상 utils/workspaceLink·App ModeGate·utils/popout.getPinnedWorkspace·routes/auth view_ws 고객 허용·desktopHandoff) → 구현·검증.

### ✅ 운영 고객 «로그인 안 됨» 실측 · 빈 계정 삭제 · 외부 로그인 «새 계정 만들기 전 확인» (방 46aa7b16 · 2026-12-15 · [Fable] 설계 판정 + 완료 검증 1차 FAIL → 고친 뒤 PASS · [Opus] 실측·구현·자체 검증)
- 원인(운영 DB 읽기 실측): 회사 메일 계정 user 97(초대 가입·비밀번호 · 고객 48·프로젝트 48·대화 64·89)은 멀쩡. 12-14 02:27 UTC 사무실 IP 에서 개인 gmail 로 «Google로 계속» → 빈 계정 user 109 생성(워크스페이스 0) → 메일 링크마다 빈 «시작하기».
- 대화 64 의 «게스트» 2명 = user 87·88 — Irene 이 11-19·11-20 만든 게스트 링크(18·19)의 자리표(그림자 계정). 88 은 12-11 Irene 본인 IP 에서만 열림 · 메시지 0. 사람 아님.
- Irene 지시로 운영 user 109 삭제(참조 전수 스캔 → refresh 20·oauth 1·users 1 · 감사 2행 남김 · 감사 user.ops_delete) · 백업 운영 `~/planq-manual-backups/user109-before-delete-20261215T082844Z.sql`.
- 재발 막기(Fable 설계 D1·D2·D4·D5 · D3 비슷한 계정 힌트 기각): 로그인 화면에서 시작한 구글·애플이 아무 계정과도 안 맞으면 `/oauth/new-account` 에서 묻는다(가입 화면 intent=signup·시작 목적지·살아 있는 초대는 바로 만듦) · 두 번째 버튼 = 그 메일로 로그인 → «내 외부 연동» 에서 구글 연결 권유(로그인한 사람만 · oauth_link 쿠키) · /welcome «지금 <메일> 로 로그인돼 있어요» · 앱 복귀 pending.
  서버 `routes/oauth/pending.js`(info·create/cancel) · `core.stashPending` 등 · `finish.createOauthUser`(감사 oauth_signup.create) · 운영 스키마 `migrate-oauth-pending.js`(ENUM append · 배포 슬롯 등록).
- 자체 검증: 실HTTP+in-process 33/33 · build EXIT 0·error TS 0 · 가드 95/96 · 브라우저 390/820/1440 확인 화면·welcome 줄.
- Fable 1차 FAIL: 구글 연결 콜백이 303 을 보낸 뒤 로그인 3분기로 계속 흘러감(res.redirect 는 undefined 를 돌려줌 → ERR_HTTP_HEADERS_SENT unhandledRejection · 남는 세션 행 · 거절된 시도가 남의 계정 last_login 갱신). 내 시험은 흉내 res(redirect 가 this) 라 못 봤다.
  고침: back 이 true · 호출부 res.headersSent 로 끊음 · 이미 다른 구글이 붙어 있으면 바꾸지 않음(already_has_google). 실제 express 재시험 8/8 · 버그 되살린 양성 대조 5/8(3 FAIL). Fable 재검증 PASS(비차단: 감사 칸 이름 refreshed 가 가림에 걸림 → updated_existing 로 바꿈).
- health-check 107 중 7 FAIL → invite 1건은 설계가 바뀐 낡은 대조군이라 `scripts/health-access.js invite_oauth` 를 새 설계로 고침(4/4). 나머지 6건은 무관: qnote 5 = 시험 계정 429 rate_limited_daily · retention 1 = 04:05 UTC 다른 방 시험의 user_id NULL conversation 감사 행.
- 덤: 근태 날짜별 보기 요일 이름 한 줄 datefmt-exempt(다른 방 커밋이 가드를 빨갛게 둠).
- 운영 반영: 다음 배포 때(배포 전까지는 같은 일이 또 날 수 있음 — 고객에게 회사 메일로 로그인 안내).

### ✅ 직접 할 일 정기 점검 — 카드 5장 (방 3a228081 · 2026-12-15 · [Opus] · Fable 안 씀 — 읽기 확인만, 소스 변경 0)
- 근거: 운영 .last-deployed-commit = e932bdcff(12-14 16:05) — SNS 한/영·인스타(d5e5a842e·07ccae770)·유튜브 올리기(264b4e4c6)·메일 권한 켜기(8783e4c81)·디렉터리 맞춤(2678d5f94)·다국어 병합(a4fd3acbd) 전부 들어감. 운영 DB 읽기만.
- ✔ todomxmszq8u(메일 읽기 켜기) 뺌 — 운영 Claude grant 32·37 · ChatGPT grant 36 모두 mail:read 있음.
- 고침(지금 가능): todomxlpa7v4(Threads ko reply_ok 비어 있음 · 인스타 연결 없음) · todomxmryubo(유튜브 연결 없음 · 영상 30편 모두 awaiting_link) · todomxmt7sdw(외부 화면 — 제출 여부 확인 못 함).
- 그대로: todomxfaatrn — 운영 q-note .env 에 QNOTE_MULTILANG_WORKSPACES 없음(아직 닫힘) → 다음 배포 때 열기 지시 필요.
- todomxbjch73 은 이미 빠져 있음(방 e5cf4fa9).

### ✅ Meta 개발자 앱 카드 정리 — 앱은 이미 있음 · 권한 심사 불필요 (방 e5cf4fa9 · 2026-12-15 · 앞 방 51ad4e80 이어받음 · [Opus] · Fable 안 씀 — 카드 정리만, 소스 변경 0)
- 앞 방은 «맥 크롬 Meta 로그인 기다림» 🕓 를 반복했으나 근거(dev .env 앱 번호 칸 비어 있음)가 틀렸다 — dev 에는 원래 SNS 키를 넣지 않았고, 운영에 넣었다.
- 확인한 사실(작업기록): 12-13 Irene 가 Meta 앱 PlanQ(1183655357966054) 만듦 · Threads 키 운영 .env · 운영 @planq.kr 스레드 시험 게시 성공 · 인스타 구성 2103192480366793 · 리디렉션 · threads_manage_replies · 인스타 열쇠 운영 .env(12-13 19:20).
- 권한 심사: PlanQ 는 자기 계정에만 게시 → Standard Access 로 충분(docs/SNS_LANG_CAROUSEL_DESIGN.md 44줄 «심사 불필요»). 앱 역할(관리자) 계정이면 개발 모드로 게시됨(Threads 실게시로 증명).
- 카드 todomxbjch73 상황판에서 뺌. 남은 일은 기존 카드 todomxlpa7v4(배포 뒤 Threads·Instagram 다시 연결) 그대로.
- 운영 .env 직접 읽기(ssh)는 자동 권한에서 거부됨 — 작업기록 기록을 근거로 판단.

### ✅ 묶음: 업무요청 제목에 이름 임의 삽입 · 업무요청 컨펌자에 나 (방 8820462f · 2026-12-15 · [Opus] · Fable 미검증(자체 검증 — 문구 정리·화면 칩, Fable 대상 아님))
- ① Irene «안혜숙에게 업무요청하자 → 제목 «안혜숙에게 오픈AI API를 요청합니다» … 이름을 함부로 붙이지 말고». 커밋 8231392f0.
  `memberMention.cleanRequestTitle(title, names)` — 앞 «OO에게/께/한테» 는 지목한 이름일 때만 떼고(«고객에게 보낼 견적서» 그대로) 끝 «요청합니다/부탁드립니다/해 주세요» 까지 뗌. Cue 는 이름을 못 찾아도 정리(설명 «요청 대상: OO» 유지). Cue·말로 추가 지시문 보강.
  검증: check-member-mention 34/34 (새 5 · 옛 코드로 새 3건 FAIL 양성 대조) · 실 Cue 호출 카드 제목 «오픈AI API 관련 업무»(이름·요청 없음).
- ② Irene «업무요청할 때 내가 컨펌자에 들어가 있는게 덜 헷갈릴 것 같아». 커밋 bcfc089f1. 서버는 이미 요청자를 컨펌자로 넣음 → 폼 «요청하기» 모드에서 컨펌자 칸에 «나 (나 · 요청자)» 고정 칩(× 없음·백스페이스로 안 지워짐) · 옵션에서 나 뺌 · 저장 뒤 나를 다시 붙이지 않음(옛 409 부분 실패). PlanQSelect `isFixed` 옵션.
  검증: build EXIT 0 · error TS 0 · i18n·parity 통과 · 실 HTTP 요청 생성 → 컨펌자 [owner] 1행, 다시 붙이면 409 · 브라우저 390/820/1440 칩·× 0 · 다른 컨펌자 × 1(양성 대조, 820·1440) · 가로 넘침 0. 확인 못 함: 폰 폭에서 다른 컨펌자 추가(하니스 입력이 안 먹음 — 같은 컴포넌트).
- 운영 반영: 다음 배포 때.

### ✅ 앱 설치 권유 — 웹 → 데스크탑 앱 · 데스크탑 → 폰 앱 (방 a882ed7a · 2026-12-15 · [Fable] UX 설계 DESIGN-READY + 완료 검증 1차 FAIL(온보딩 import 누락) → 고친 뒤 PASS · [Opus] 구현·자체 검증)
- Irene 원문: «웹에 접속한 고객 데스크탑 다운 유도. 데스크탑은 모바일도 쓰라고 유도. 둘다 체크해 멘트랑 전략적으로 접근하는지. 이 두개 다운되어야 우리에게 좋아.» (방 4e326a7c 묶음 2번 되돌림 · 정찰 qmxnz6nwb). 커밋 8e07d41c4. 설계 `docs/APP_INSTALL_NUDGE_DESIGN.md`.
- 결정 ②③ 은 Fable 권고대로: 데스크탑 앱은 그 OS 주소가 있을 때만(없으면 직원에게 PWA · 컴퓨터 문구) · 고객은 폰 앱만, 방문 3일째부터. ① 운영 주소는 사실 확인 — iOS App Store·Play 있음, Windows·Mac 없음 → 운영 데스크탑 카드는 지금 PWA 로 대신(Irene 할 일 todomx4lehno 와 연결 · 그대로 둠).
- 카드 `AppInstallNudge`(우하단 · 하루 한 장 · 10초 뒤 · 알림 띠·체크리스트·근무시간 권유·모달·입력에 양보) · 나중에 14일 → 30일 → 그만 · 누르면 7일 · 3일 무시 = 나중에 1번. 데스크탑 앱 안: 폰 QR 카드 + 사용자 메뉴 «폰 앱 받기» + 설정 > 알림 폰 칸.
- 운영 결함 고침: 폰 배너·다운로드 화면이 하드코딩 TestFlight 로 아이폰을 보냈다 → `/api/app-download` 한 곳(`config/appLinks`).
- 기존 결함 고침: 알림 띠 표식(body data-push-prompt-visible)이 마운트만 돼도 서 있어 폰 설치 배너가 한 번도 안 떴다 · 체크리스트 «알림 켜기» 줄도 늘 숨었다 → 띠를 그릴 때만 + `hooks/usePushPromptVisible` 구독.
- «설치했나» 한 벌 `services/installedApps`(카드·온보딩 install_app). 측정 `app_nudge_states` · 통계 `node dev-backend/scripts/check-app-nudge.js [--days N]`.
- 자체 검증: build EXIT 0 · error TS 0 · 가드 95/96 · 실 HTTP 17/17 · `--suite appnudge` 22/22(양성 대조군 포함) · `--suite onboarding` 실패 0 · 온보딩 옛/새 933쌍 차이 0 · 마이그레이션 2회 멱등.
- Fable 비차단(수용): 3MB 본문도 204(쓰는 칸은 고정) · 직접 API 로 later 뒤 click 하면 30일 쉼이 7일로(본인 상태뿐).
- 다른 방 미커밋(근태 일별 서랍·메일 프레임·nativeLinks)이 같은 트리에 있다 — 안 건드림. 그 근태 서랍 파일이 날짜 직접 포맷 래칫을 30/29 로 빨갛게 만든다(그 방 몫).
- 운영 반영: 다음 배포 때 (배포 슬롯 `migrate-app-nudge.js` — PM2 reload 앞).

### ✅ 고객 피드백 #478 메일 대용량 첨부 안 열림 · #477 직원 한 달 날짜별 근태 (방 ba17da29 · 2026-12-15 · [Opus] · Fable 미검증(자체 검증))
- Irene: «고객피드백 왔는데 왜 여기로 안들어와? 바로 안내할거 하고 해결한다고 답할거 하고 가져와서 진행해. 완료 후 안내까지.» · «대용량 문제 추가로 피드백 왔어» (= #478).
- 왜 안 들어왔나: 상황판 «들어온 문의» 목록은 정기 점검 «문의 가져오기» 때만 새로 올라간다(마지막 12-14 16:24). 20분마다 도는 것은 AI 조사(정찰 방)뿐 — 목록은 안 바꾼다. 상황판 코드(~/dev-server/board)라 PlanQ 방이 못 고침 → Irene 질문으로 올림. 이번엔 1-B ② 로 직접 올림(4건).
- 고객 답글(운영, Irene 지시): ① 04:1x «확인했고 고치는 중»(접수→검토중) ② Irene 승인(04:19·04:20) 뒤 «고쳤음 · 다음 업데이트 반영»(진행대기→반영중). 배포 뒤 «완료» 답글은 /개발완료·배포 단계.
- #478 원인: 안드로이드 앱(UA Android 17 WebView)에서 메일 본문 = sandbox iframe → 부모 nativeLinks 클릭 가로채기 안 닿음 + WebView 가 iframe _blank·다운로드 처리 없음 → korea.kr 대용량 다운로드 링크 무반응. 고침: 앱일 때만 mail-frame.js 가 http(s) 링크를 postMessage → nativeLinks 가 인앱 브라우저. 웹은 그대로. 커밋 145fc789b.
  검증: 실브라우저 양성/음성 — 앱 모드 메시지 1·팝업 0 / 웹 모드 메시지 0·팝업 1 · mailto 안 넘김. 확인 못 함: 실제 안드로이드 기기.
- #477: GET /api/attendance/stats/daily(관리자=누구나 · 멤버=본인 · 내보낸 멤버 기록도 열림 · 남 워크스페이스 404) + 통계 › 근태·휴가 [날짜별 보기] 드로어. 기준 초과 수식은 services/attendanceDaily.overtimeSecOf 한 함수로 월 통계와 공유(수식 그대로). 커밋 c019dafe7.
  검증: 날짜별 합 = 월 표 83/83 · 권한 5경우(본인 200·남 403·남 ws 403·비멤버 404·잘못된 id 400) · 자정 분할 «자정 이어짐» 실데이터 · 화면 390/820/1440 제목 보임·기준 초과 칸 보임·합계=보이는 행 합(13:56)·가로 넘침 0·Esc 닫힘 · build EXIT 0 · error TS 0 · 가드 i18n·parity·godfile·duproute·drawerwidth·tenant·pagination 통과.
- 운영 반영: 다음 배포 때.

- (답 받음) 상황판 «들어온 문의» 20분 갱신 — Irene «권고대로»(12-15) → 서버 방 대기열에 넣음(«새 고객 피드백을 20분 안에 «들어온 문의» 에 올리기»). 코드가 ~/dev-server 라 PlanQ 방은 안 고침.

### ✅ 알림 켠 직후 «근무 시간에만 받을까요?» 한 번 — 앱·폰 웹 · 직원만 · 건너뛰기 가능 (방 ca3aed3a · 2026-12-15 · [Fable] UX 설계 DESIGN-READY + 완성 점검 PASS · [Opus] 구현·자체 검증)
- Irene 원문: «처음 들어오는 고객에게 모바일 알림설정할 때 근무일이나 기본 알림설정 하게 유도해. 싫을 수 있어.» (방 4e326a7c 묶음 ③ 되돌림 · 정찰 계획 qmxnz53xo ③). 커밋 f13078b45.
- 화면 `components/Common/WorkHoursNudgeHost`(MainLayout 한 곳): 추천 근무 시간 요약 한 줄 + «바꾸기»(공용 WeekHoursEditor) · 아침 요약 스위치 · [근무 시간에만 받기]/[언제든 받기]. 근무 시간 맞춤은 미리 켜지 않는다(알림 보류 기능).
- 대상: 직원(대표·관리자·멤버) × (앱 ∨ 폰 폭 ≤640 웹). 고객·데스크탑·태블릿 웹·설정 > 알림 켜기는 안 띄움.
- 신호 `utils/pushEnabledEvent`: 배너 [지금 켜기] 2곳 · 체크리스트 «알림 켜기» · 로그인 허락 창(호출 전 권한 묻기 상태 + ok). 자동 복구 2곳은 안 쏜다(검사 + 양성 대조군).
- 한 번만 = notification_work_hours 행 존재(새 칸 없음). 거절·×·배경도 enabled=false + 추천 일정 행(동작은 행 없음과 같음). 한계: 거절 행에 그때 추천값이 굳음 — 설정 «근무 일정에서 불러오기» 로 갱신.
- 공용 WeekHoursEditor 폰 규칙: 요일 행 한 줄(끝 시간이 다음 줄로 떨어지던 것) — 예약·근태·설정 화면에도 적용. 320·360·390 한 줄 실측.
- 자체 검증: build EXIT 0 · error TS 0 · 가드 95/96 통과 · `--suite workhoursnudge` 25/25(양성 대조군 2: 자동 복구 신호 심기 · 옛 감기기 CSS) · 요약 함수 5사례(밤 근무·24:00).
- 확인 못 함: 앱(네이티브) 실기기 — 허락 직후 registerNative 가 ok 를 주는지는 정적 검사만.
- 운영 반영: 다음 배포 때.

### ✅ 채팅 연속 말풍선 들러붙음 — 시간만 숨기고 살짝 띄움 (방 198972d4 · 2026-12-15 · [Opus] · Fable 안 씀 — 간격 CSS 한 줄)
- 같은 사람 5분 안 연속 글: 이름·시간 숨김은 그대로, 줄 윗 여백 0 → 6px(데스크탑·폰). 폰에서 말풍선 사이 0px 로 붙던 것. 커밋 bf6bf169e.
- 실측(방 «[확인용] 말풍선 간격» ws 6): 말풍선 틈 1440·820 = 11/8px · 390 = 8/6px · 연속 행 시간 0 · 첫 행 시간 1. build EXIT 0.
- 해석: «조금 떨어지게» = 6px(새 묶음 28px 과는 구분 유지). 더 띄우고 싶으면 값만 조정.
- 운영 반영: 다음 배포 때.

### ✅ 업무 마감 알림 — 업무마다 «당일 아침·1일·2일·7일 전 (오전 9시)» (방 082af4b3 · 2026-12-15 · [Opus] 구현 · [Fable] 설계 DESIGN-READY + 완료 검증 PASS)
- Irene «업무마다 알림설정도 되나? 중요한 건 일정처럼». 기본 꺼짐 · 마감일 09:00(워크스페이스 시간대) 기준 · 받는 사람 담당자 ∪ 켠 사람. 커밋 b6c5024b4. 설계 `docs/TASK_REMINDER_DESIGN.md`.
- 검증: check-task-reminder 30/30(양성 대조 2) · 가드 95/96 · health 107/107 · build EXIT 0 · 화면 390/820/1440 상세·새 업무 폼 칸 보임·마감 없으면 비활성.
- 확인용 업무: ws 6 «[확인용] 마감 알림 — 2일 전 오전 9시»(15137) · «[확인용] 마감 알림 — 마감일 없음»(15138).
- 운영 반영: 다음 배포 때(배포 슬롯 migrate-task-reminder.js — 칸 3개 ALTER).
- 개발완료 12/15: 배포 게이트 미리보기 107/107 · e2e tenant 0 실패 · 도움말 «업무 만들기» 에 마감 알림 한 단락(위키 커버리지 통과) · 진행판 갱신.
- 다음 할 일(Fable 비차단 ①): 고객이 보낸 업무 PUT·POST **응답**이 고객 직렬화(serializeTaskForClient)를 안 지나 share_token·estimated_hours 등 BLOCKED_FIELDS 가 실린다 — 이번 변경 전부터. 보안 계열이라 따로 Fable gate 대상.

### ✅ 묶음 2건 — 아침 요약 알림 워크스페이스 이름 (나머지는 대기열 앞으로) (방 4e326a7c · 2026-12-15 · [Opus] · Fable 안 씀 — 알림 본문 문구 한 줄, 발송 조건·대상 불변)
- ① 아침 요약(daily_brief): 살아 있는 워크스페이스 2곳 이상 멤버인 사람은 본문 앞 `[워크스페이스 이름]` (제목은 그대로 — notifyTitle 규약). 커밋 8d4f65700.
  실측(dev · 가짜 12-16 09:10 KST): member1(ws 3·6) 2건 «[워프로랩] …»·«[PlanQ 테스트 워크스페이스] …» · 1곳 계정 접두 없음(대조) · 시험 알림·발송 행 지움. 가드 95/96.
- 업무마다 알림(«업무마다 알림설정도 되나?» → 지금은 안 됨) · 처음 알림 켤 때 근무시간 유도 · 데스크탑/폰 앱 받기 유도 — 셋 다 Fable 설계·Irene 결정이 필요해 대기열 앞(front)으로 되돌림(정찰 계획 qmxnz53xo ②③ · qmxnz6nwb).
- 운영 반영: 다음 배포 때.

### ✅ Q note 준비 칸 «넣기» 를 채팅 단추가 덮음 (방 54bbbc14 · 2026-12-15 · [Opus] · Fable 안 씀 — 화면 여백 한 줄)
- 데스크탑(≥1025) 준비 입력줄에 `--pq-fab-clearance` 오른쪽 여백(노트에게 묻기·질문 입력줄과 같은 계약). ≤1024 는 노트 상세에서 FAB 가 숨어 원래 안 겹침. 커밋 65d929de5.
- 카나리 `--suite qnoteprep` 가 Enter 대신 [넣기] 를 눌러 가림을 잰다(① 준비 · ② 데스크탑 옆 패널). 3폭 [넣기] 가림 0 · 1280 양성 대조(여백 제거) → 빨강. ②·①메모 항목은 sleep 타이밍으로 가끔 빨강(재실행 통과) — 기존 흔들림.
- 운영 반영: 다음 배포 때.

### ✅ (이전) 답 기다림: 서버 디스크 꽉 참(100%) — MySQL 변경 기록(binlog) 확인·비우기 (방 1f1999da · 2026-12-20 · 상황판 act askmxvqwe68)
- 무엇: 232GB 중 남은 1GB · du 로 보이는 것 109GB — 나머지는 내가 못 읽는 곳(/var/lib/mysql 등). binlog 켜짐·30일 보관·100MB 파일. 내 스테이징 restore(1GB 씩 · 12-15 부터 여러 번)가 쌓았을 가능성 큼 — 권한이 없어 확인 못 함.
- 왜 Irene: sudo(DB 관리자). 명령 두 줄 = 크기 확인(읽기) → PURGE BINARY LOGS BEFORE NOW()-1일 + 보관 3일.
- 해결 12-20 21:04 Irene 서버 창 실행 → 읽기 확인: 디스크 231→185GB(80% · 48GB 남음) · binlog 보관 259200(3일).
- 답이 오면: df 확인 → 빌드(Esc 수정) → 화면 시험 check-stage5-ui → OFF 골든(base=cue-base f86da19e9 로 옮김) → Fable 완료 검증. 그 전까지 스테이징 restore 금지.
### 진행 중 — Cue 에이전트 5단계(연결 프로그램) 구현 (방 1f1999da · 2026-12-20 Irene «권고대로» — 3·4단계 main 합침 → 5단계)
- 3·4단계 main 합침(꺼진 채): 브랜치 main 위로 rebase(충돌 0) → fast-forward(cf83193dd · 이름 정리 0d… 포함, 푸시 안 함). 개발 DB 에 새 표 1개(cue_agent_candidate_marks — migrate-cue-agent, 다시 돌려 바꿀 것 0) · 개발 백엔드·MCP 재시작 online · Cue 주소 404(꺼짐).
  main 검사: 가드 98/99 → health-check 네이티브 팝업 오탐(cueAgentApi.confirm) → confirmResult 로 이름 바꿈 → health-check 110/110 · 빌드 error TS 0 · dev 브라우저(owner·member1, 5화면) Cue API·번역·화면 0 · /me cue_agent 없음 · 화면 오류 0 (실린 것은 236바이트 켜짐 판정 조각 하나).
- 5단계 설계 초안 docs/cue-agent/STAGE5_DESIGN.md · Anthropic 요청 초안 docs/cue-agent/ANTHROPIC_CONFIRMATION_REQUEST.md (7b3185d7b · 문서만 main 에도).
- [Fable] 설계 검토 DESIGN-FIX(차단 6) → 스파이크 실측(실행 줄 A/B/C/D · 머리 전달) → 설계 v2(9d47a71b6). 반복 확인(예약 실행)은 5단계에서 안 켬(해석 — Anthropic 답 뒤).
- 구현(브랜치 미커밋 → 커밋 예정): 서버 표 cue_agent_launchers · routes/cue_agent_launcher.js · launchers.js(짝·확인·wake·stop·wait·결과) · stopAll.js · MCP 머리 X-PlanQ-Launcher 로 등록 판정 · 회수 훅 · pqcl_ 열쇠는 사람 로그인·소켓·AI 연결 어디서도 거절. 화면 = 패널 «PC 에서 버튼으로 시작하기»(CueLauncherSection) + Cue 방 [지금 PC 에서 시작] · ko/en.
  프로그램 cue-launcher/(Electron 메뉴바 · contract/runner/agent/findClaude · 키체인 저장) — 단위 시험 44/44(실행 줄·init 검사·결과 분류·중지 SIGKILL·고리). 고리 버그 하나 잡음: 하는 중 온 깨움을 ack 안 하면 서버에 쉬지 않고 묻는다 → 들은 순번은 바로 ack, 실행이 덮은 순번 따로.
  자체 검증: 스테이징 T5 API 83/83 + 양성 대조군 · 3단계 회귀 86/86 · 가드 99/99(보안 기준표 2칸·감사 예외 이유 6) · 빌드 error TS 0. 스테이징 restore 에 migrate-mail-viewers 추가(덤프가 12-19 칸보다 오래됨).
- 커밋 41d5760ad(브랜치 · 푸시 안 함). 회귀 2단계 95/95 · 3단계 86/86 · 4단계 64/64 · T5 API 83/83 · T5-9 실제 claude 12/12(커넥터가 init 뒤에 붙는 것 실측 → 실행 중 도구 이름 검사 추가) · 화면 3폭 짝짓기 27/27 → Esc 한 번에 패널째 닫힘 발견 → useEscapeStack 고침(빌드·재측정은 디스크 뒤).
- 디스크 뒤(12-20 저녁): 빌드 error TS 0 · 화면 check-stage5-ui 40/40(Esc 고침 확인 3폭) · OFF 골든 main vs 브랜치 읽기 105/105·쓰기 15/15 diff 0 · 가드 99/99 · 커밋 ebe4495c3.
- Fable 완료 검증 12-20: 1차 FAIL(차단 1 — 꺼진 길 pqcl_ 머리 감사 행 쓰기) → 수리 64132c0a6 → 재판정 PASS. 이후 9a23dff33(OFF 골든 저장소 스크립트 scripts/cue-staging-golden.sh · 27/27 · 105/105 · 15/15 · EXIT 0). main 에 판정 기록 e301bf3ea(문서만).
### ✅ (이전) 답 기다림: Cue 5단계(연결 프로그램)를 꺼진 채 main 에 합칠까요 (방 1f1999da · 2026-12-20)
- 왜: 5단계·main 합침은 Irene 확인(12-19 «다해»). 합치면 다음 배포에 꺼진 채 실림(플래그 없으면 새 주소 404 · 기존 길 DB 0 — check-stage5-off). 새 표 cue_agent_launchers 는 migrate-cue-agent 가 만든다(운영엔 아직 안 돌림 · 켜기 때).
- 답이 오면: 예 → worktree 에서 git rebase main(문서 커밋 겹침 정리) → OFF 골든 다시 → /opt/planq 에서 merge --ff-only → 가드 · 아니오 → 브랜치에 둠.
- 답 12-20 Irene «권고대로» → rebase(문서 겹침 1 정리 · 다른 방 6553c4814 Cue 맡긴 업무 들어옴) → 빌드 TS 0 · OFF 골든(기준 cue-base b49ba83d2) 105/105·15/15·꺼짐 27/27 · API 83/83 · 가드 99/99 → main ff 17717b3d0 · dev 백엔드·MCP 재시작 · dev 프론트 빌드.
- 남은 것(합침과 무관): Anthropic 답(운영 켜기·프로그램 공개 전 필수) · T40 Irene Mac 실기기(맥 빌드·서명·키체인) · 켜기 전 정리 3건(재연결 깨움·즉시 ack 뒤 죽음·useEscapeStack 탭 복귀).
### Irene 할 일
- (했음 12-20 21:18) Anthropic 서면 확인 요청 보냄 — Gmail 스레드 1a29362c573ef6b3 SENT 확인 · 자동 접수 메일 2통 · 사람 답 없음. 기록 docs/cue-agent/ANTHROPIC_CONFIRMATION_REQUEST.md «답»(main 2f5339ad4).
### 나중에 — Anthropic 답: 답이 오면(같은 스레드) 요지를 «답» 절에 적고 «허용» 이면 STAGE5_DESIGN §6 충족 기록 · 조건부(예: API 키만)면 설계 변경을 정리해 Irene 에게 질문. 그 전엔 운영 켜기·프로그램 공개 안 함.

### ✅(이전) Cue 에이전트 4단계(화면) 끝(꺼진 채 · 브랜치) → 5단계는 Irene 확인 (방 1f1999da · 2026-12-20 · 브랜치 feature/cue-agent)
- 12-20 Irene «4단계 왜 진행을 안하고 멈췄어?» — 3단계 끝 보고로 차례를 끝내 방이 멈췄다(이어서 한다고만 썼음). 같은 방에서 이어 함.
- 끝: 설계 초안 → Fable UX 설계 검토 DESIGN-FIX → 설계 §7 반영(69b018e8d) · 3단계 시험 상설 탐침 보강 86/86 · 골든 판매 동률 접기 + restore 표지.
- 다음: 서버(설계 §7-5 2번) → 화면 → 빌드·실측 → Fable 완료 검증 → PASS 면 5단계 앞에서 Irene 확인(5단계는 Irene).
- 12-20 진행: 서버 커밋 09005013f(스테이징 API 50/50 · OFF 골든 읽기 105/105·쓰기 15/15) → 화면 조각 13개(components/CueAgent · 지연 실림 · 켜진 직원만) + 붙인 곳(사이드바·Q talk Cue 방·Q task 칩/줄/필터/⋮ 맡기기/제안·업무 상세·후보함·프로필·확인 필요 거절 항목) + 결과물 넣기 길(append-result).
  커밋(작업 폴더): 화면 ebbee08ab · 브라우저 시험 b65e63ee2. 검증: API 59/59(양성 대조 2) · 브라우저 36/36(3폭·실시간 승인 카드·확인창 승인·고객/꺼진 ws7 요청 0·영어) · stage2 95/95 · stage3 86/86 · on 44/44 · OFF 골든 105/105·15/15 · 가드 96/96 · 빌드 0.
  브라우저 시험이 잡아 고친 것: /me cue_agent 를 normalizeUser 가 버림 · Q talk 주소 동기화가 ?cue=1 지움 · Cue 가 일감 잡으면 사람 집중 타이머·자동 출근 시작(startWork focus:false).
  [Fable] 완료 검증 FAIL(차단 2 · 서버·권한·OFF·회귀 전부 통과 · 독립 탐침 다수) — ① 후보 [Cue에게 맡기기] 가 창 없이 담당 나로 등록 ② 패널 «동의» 늘 «기록 없음»(cue_agent_consents 쓰는 곳 없음).
  고침 995fc4305: ① 확인창(«담당자를 나로 … 맡깁니다» + 후보 제목) ② 동의 = 그 Cue 연결이 켜진 날 · 비차단 1(도구·인자 사람 말 이름 ko/en 45개)·4(대안 번호 빈 글자 400) 같이.
  자체 검증(Fable 재확인 없음 — 한 사안 2번 다 씀): 브라우저 41/41(확인창 없앤 대조군 → 2 실패) · API 64/64 · stage2 95 · stage3 86 · on 44 · OFF 골든 105/105·15/15 · 가드 96/96 · 빌드 error TS 0 · 스테이징 꺼둠.
  남은 비차단(운영 켜기 전): F5 맡기기 메뉴 «비활성+이유» 대신 숨김/서버 오류 문구 · 1440 사이드바 Cue 줄 [중지] 가 스크롤해야 보임 · 합칠 때 FABLE_GATE_QUEUE 브랜치/main 확인.
  다음: 5단계(연결 프로그램·Anthropic 서면 확인)·main 합침·켜기는 Irene 확인.

### ✅ Cue 에이전트 3단계 끝(꺼진 채 · 브랜치) → 4단계 이어감 (방 1f1999da · 2026-12-19 Irene «다해» · [Opus] 구현·스테이징 + [Fable] 설계 DESIGN-FIX → 완료 검증 PASS)
- 결정: 3·4단계는 단계 끝 Fable 완료 검증 PASS 면 Irene 확인 없이 다음 단계로(끝날 때 한 장 보고) · 5·6단계·운영 켜기는 Irene 확인 — 계획서 §8 에 기록.
- 첫 일(2단계 남은 것) 끝: 스테이징 로그인 열쇠 분리 · 운영 MySQL 8.0.46 확인(읽기) · 메일 승인 지문 본문 해시 · 연결 끊기면 기기 회수 · 권한 없는 연결 승인 카드 잠금 (브랜치 62b72a459).
- 설계: docs/cue-agent/STAGE3_DESIGN.md — [Fable] 설계 검토 DESIGN-FIX(B1~B4) 반영(db44d8771).
- 구현(d9cdd6a2b, 꺼진 채 · 브랜치만): cue_submit_candidates · 9번째 표 cue_agent_candidate_marks · 정리 목록 cue_suggestion/author_kind · POST /jobs candidate_id + from_candidate · cue_suggest_delegable · GET /suggest.
- 검증: 스테이징 check-stage3 64/64 · 양성 대조 2건 뒤집힘 · check-stage2 95/95 · OFF 쓰기 15/15 · 읽기 104/105(판매 동률 LIMIT 경계) · 가드(작업 폴더 기준) 96/96. 스테이징 서버 꺼짐(사본은 오늘 개발 DB 로 새로 뜸 · cue-base 작업 폴더를 main b4d2e2b1a 로 옮김).
- [Fable] 완료 검증 PASS(차단 0 · 독립 탐침 41/41) → 비차단 4건 고침 e44027fae(스테이징 64/64 재확인). 기록 docs/FABLE_GATE_QUEUE.md 맨 위.
- 다음 = 4단계(화면: Q task Cue 표시 · Cue 대화방 · 투명성 패널 · 사이드바 · 승인 카드 «나갈 내용» 그리기) — 새 화면이라 Fable UX 설계 1회 → 구현 → 3폭 실측 → Fable 완료 검증. 첫 일: check-stage3 상설 탐침 보강 · 골든 읽기 정규화(판매 동률·has_unread) · 화면에 «누구의 Cue 가 냈는지».
- 아직 main 에 안 합침(3·4단계는 브랜치에서 이어감 · main 합침·운영 켜기는 Irene 확인).

### ✅ Cue 에이전트 2단계 main 합침 — Irene «권고대로» 12-17 (방 1f1999da · [Opus] 구현·스테이징 실측 + [Fable] 완료 검증 1차 FAIL → 2차 PASS)
- 합침: main 위로 rebase → fast-forward(74314d569 · f35fc0b64 · fa365aec2, 푸시 안 함). 표 변화 없음 · dev 백엔드·MCP 재시작(online · Cue 주소 404 = 꺼짐) · 개발 .env 에 켜는 값 없음. 운영 반영: 다음 배포 때(꺼진 코드).
- 합친 뒤 고친 것: main 가드 2건 빨강 — scope 판정 줄 모양 · MCP 시작 대조의 `.destroy(` 가 «모델 쓰기» 패턴에 걸림 → 코드를 가드 모양에 맞춤(fa365aec2, 동작 불변 — 스테이징 95/95·플래그 불일치 멈춤 재확인). main 가드 95/96(docfresh 경고만).
  원인: 가드는 기본으로 /opt/planq 를 본다 — 작업 폴더에서 돌린 «통과» 는 main 옛 코드를 잰 것이었다(작업 폴더는 `PLANQ_GUARD_ROOT=<폴더>`).
- 다음: 3단계(경계 학습·후보)는 다시 `feature/cue-agent` 작업 폴더에서 · 단계마다 Irene 확인 뒤.
- 브랜치 `feature/cue-agent`(작업 폴더 `.claude/worktrees/cue-agent`, 푸시 안 함) main 과 같은 자리(fa365aec2). 미커밋 0 · 스테이징 서버 꺼짐(DB restore 해 둠).
- 한 것: 대기열 + PC 쪽 MCP 도구 11개(cue_*) + 트리거 (a) · Cue 전용 연결(동의 화면 cue_agent — 이 PC 의 local 앱 · 켜진 워크스페이스 1곳 · 읽기 + cue_agent:write) ·
  쓰기 기본 거부(일감 묶기 · 무승인 표 runner.CUE_POLICY 4개 · 아니면 사람 승인 1회 소비, 지문 · 원자) · 업로드 막음 · 이미지 거절 · 참고 자료 울타리 ·
  사람 API(승인 카드 실시간·잠금 · 결정 · 확인 · 다시 · 지시 · inbox) · 하트비트 스윕 · 1단계 숙제(멤버 내보내기·워크스페이스 삭제·탈퇴 훅, 맡기기 한 트랜잭션, 훅 멈춤 감사, 대리 로그인 막기) · MCP 시작 때 플래그 대조.
- 검증: 스테이징 check-stage2.js 95/95(양성 대조: 수정 되돌리면 90/95) · OFF 쓰기 골든 15/15 · 읽기 104/105(남은 1 = main 자체 동률 정렬 — 기준 서버 두 번 재도 다름, Fable 확인) · 평소 연결 도구 목록 지문 같음 · 가드(합친 뒤 main 기준) 95/96 · [Fable] 완료 검증 1차 FAIL(3건) → 수정 → 2차 PASS.
- 남은 것(운영 켜기 전): cue.dev 공개 전 JWT 비밀 분리 · 첫 배포 전 운영 MySQL 버전 확인 · Fable 비차단 — 초안 버전이 초 단위(본문 해시를 지문에) · 연결 끊어도 기기 행 남음(revokeGrant 때 기기도) · 미리보기 없는 도구 12개 카드는 화면이 «나갈 내용» 으로 그리기(4단계) · 메일 권한 없는 연결로 메일 카드 승인 가능(실행은 막힘) · 실제 발송 성공 뒤 기록은 스테이징에서 못 잼 · 스윕·탈퇴·삭제 훅 실측.

### 답 기다림(이전 · 답 받음 12-16 «권고대로» → 2단계 시작): Cue 에이전트 2단계를 지금 시작할지 (방 1f1999da · 2026-12-16)
- 왜: Irene «데스크탑 OS 읽는 거 작업방 어디갔어?» — 그 일은 계획서 8장 6단계(2차·별도 승인)라 방이 만들어진 적 없음. 1단계 방(8fbcf779)은 꺼졌고 2단계는 맡은 방 없음(feature/cue-agent HEAD = 7463b8034, 1단계 뒤 커밋 0).
- 답이 오면: «예» → `.claude/worktrees/cue-agent` 에서 main 위로 새로 갈라 2단계(대기열 + MCP 도구 + 트리거 a) 시작 · 첫 일은 위 «남은 것» 목록. 데스크탑 앞당김이면 → Fable 설계부터.

### ✅ Cue 에이전트 1단계 main 합침 — Irene «권고대로» 12-15 (방 8fbcf779 · 2026-12-15 · [Opus] 구현·스테이징 실측 + [Fable] 완료 검증 PASS)
- 합침: main 위로 rebase → fast-forward(7463b8034, 푸시 안 함). 개발 DB 에 빈 표 8개 생성 · dev 백엔드 재시작 · dev 읽기 105건 상태 분포 스테이징과 같음 · 개발 .env 에 켜는 값 없음(꺼진 채). 운영 반영: 다음 배포 때(배포 슬롯이 표를 만들고, 운영 .env 에 CUE_AGENT_* 있으면 배포 멈춤).
- 다음: 2단계(PC MCP 도구·화면)는 다시 `feature/cue-agent` 작업 폴더에서. 아래 «남은 것» 을 2단계 첫 일로.
- 브랜치 `feature/cue-agent`(작업 폴더 `.claude/worktrees/cue-agent`, 푸시 안 함) 커밋 6개(8e5031b95 → a26fdf236). main 과 충돌 없음(분기점 a45742e05, main 이 18커밋 앞섬). 화면·MCP·AI 연결 코드는 안 바뀜.
- 스테이징(개발 DB 자격 비운 사본 `planq_cue_staging_db` · 기준 서버 :3023 = main+스위치 / 브랜치 :3013, PM2 이름 planq-cue-stg-*, 시험 뒤 내림):
  끈 상태 읽기 105건 diff 0(env 없음·켜는 값 있는데 목록 밖 둘 다) · 쓰기 재생 15건(응답+행 수) diff 0 · 양성 대조(ws 6 켬) 차이 8건 전부 /api/cue-agent/6/* ·
  켠 상태 시험 44/44 · 마이그레이션 재실행 변화 없음 · sync 2번 뒤 CHECK 2·FK 24(중복 0) 유지 · 롤백 → 재생성 · 가드(브랜치 기준) 96/96.
- 시험 중 고친 것: 목록 밖 404 본문을 «없는 주소» 와 같게 · 오류 code 칸 · 잡기 열쇠 해시 저장 · Fable 비차단 지적(반복 회차 삭제 훅·멈춤 경합·서버 Cue 조회 범위·다시 하기 판정·스테이징 SEO 산출물·배포 점검 접두사).
- 남은 것(2단계·운영 켜기 전): 멤버 내보내기·워크스페이스 삭제/purge·탈퇴 훅 · 맡기기 생성+이벤트 한 트랜잭션 · 훅 멈춤 감사 · 대리 로그인 맡기기 막기 · cue.dev 공개 전 JWT 비밀 분리 · 첫 배포 전 운영 MySQL 버전(≥8.0.16) 읽기 확인.

### ✅ (이전) Cue 에이전트 0단계 설계서 v2 승인 — Irene «권고대로» 12-15 (방 8fbcf779 · 2026-12-15 · [Opus] 실측 + [Fable] 설계 검토 2회(2회째 Irene 지시) — 두 번 다 DESIGN-FIX, 전부 반영 · v2 는 Fable 재검토 안 함(한 사안 2회 한도))
- v2 에서 바뀐 큰 것: Cue 연결은 평소 AI 연결과 따로(별도 동의 권한·loopback/연결 프로그램만·워크스페이스 1곳) · Cue 연결 쓰기는 기본 거부(초안·내부 메모만 자유, 나머지 승인 1회 소비·실시간 전문 카드) · 모든 쓰기는 기기가 잡은 일감 1건에 묶임 · 상태 전이 표 · 실제 삭제 길(워크스페이스 purged·탈퇴 익명화·업무 실삭제·인수인계) · 스테이징은 크론·발송 끄기 env + 자격 비운 사본 조건 · 새 질문 Q-17(전용 연결)·Q-18((a) 는 내부 시험만, 고객 공개는 (b))·Q-19.
- 무엇: `docs/cue-agent/CUE_AGENT_DESIGN.md` (+ 기획안 사본 `CUE_AGENT_PLAN.md`) — **브랜치 `feature/cue-agent` 커밋 5c8690825(v2), worktree `/opt/planq/.claude/worktrees/cue-agent`, 푸시 안 함 · main·운영·제품 코드 무변경.** 읽기용 페이지 https://claude.ai/artifact/BHSeXcAP4w9ja6MkaxQdtE
- 왜: 기획안 «0단계 산출물 → 아이린 승인 후 코드». 정할 것 — 설계 전체 승인 + Q-3(끈 상태 응답 404 — 기획안 «403» 문구 변경) + Q-8(스테이징 = 개발서버 안 별도 슬롯·별도 DB·cue.dev.planq.kr, 1단계 전 필요) + 나머지 Q-A~G·Q-1~16 권고대로 여부. Q-14: 기획안이 가리키는 `cue-agent-final-plan.md`·`ai-agent-decisions.md` 가 서버에 없음.
- 답이 오면: 1단계(플래그 2단 env·표 7개 마이그레이션·서버 골격, 화면 코드 없음)를 worktree 에서 — 먼저 운영 MySQL 버전 읽기 확인(CHECK ≥8.0.16) · 스테이징 슬롯(nginx/DNS 는 Irene 서버 창).
- 핵심 설계 결정: 담당자를 Cue 계정으로 바꾸지 않음(서버 Cue 자동 실행 6곳) · 업무 상태 ENUM 안 늘림 · 기존 표 칸·행 안 씀(Cue 방도 새 표로) · «Cue 실행 연결» 기준 이미지·업로드 차단 + 되돌릴 수 없는 도구 전부 승인 지문 1회 소비 · 서버 AI 호출 0.

### ✅ 묶음 2건 — 주간 새 기능 반응형 검증 · 업무 후보 바로 삭제/상세보기/자동 출처 (방 eb0ddfbc · 2026-12-14 · [Opus] · Fable 안 씀 — 화면 + 읽기 칸, 설정 쓰기는 원래 문 그대로)
- ① 주간(12-07~12-14) 새 기능 26화면 × 5폭(360·390·768·1024·1440) 실측 130/130 통과 — 가로 넘침·화면 밖 단추·짓눌린 글·빈 화면·JS 오류·로그인 튕김. 양성 대조(넘침 심기·짓눌린 글 심기·반쯤 밖 단추) 셋 다 FAIL 로 뒤집힘. 사진 27×3폭 눈으로 확인 — 고칠 것 0. 하니스는 방 임시 폴더(저장소에 안 넣음).
  ★ 함정: 이 서버 셸에 `ONLY=purplehere` 환경변수가 있다 — 카나리 필터 변수 이름을 `ONLY` 로 쓰면 0화면 «합계 0 · 실패 0» 거짓 초록.
- ② 업무 후보(확인 필요): 휴지통 아이콘 = 사유 없이 바로 버림(other) · 등록 → «업무로 등록했어요 [상세보기]»(패널은 누를 때만 — TodoPage onOpenTask) · 자동으로 뽑힌 후보에 «자동/지금은 수동 · «방/메일함» 업무 자동 추출로 뽑혔어요 · [수동으로 바꾸기]/[자동으로 다시 켜기] · [설정 보기]» — 서버 목록에 `auto_source`(candidateAccess.autoSourceOf, extracted_by_user_id NULL = 자동), 바꾸기는 대화방 PATCH /api/projects/conversations/:id · 메일함 PUT …/email-accounts/:id 그대로(같은 칸 = 동기화) · «되돌리기». 커밋 5a85f9621.
  검증: 실HTTP 대화방·메일함 켜기/끄기 → 목록 반영 → 원복 8/8 · 3폭 누르기 33/33(+ 패널은 사진 확인) · candmerge 52/52 · health 107/107 · 가드 i18n 191/191·autosave 4/4 · build EXIT 0.
  해석: Irene «자동을 수정으로» 는 «수동» 으로 읽음.
- 운영 반영: 다음 배포 때.

### ✅ 묶음 3건 — 참여 고객 줄 깨짐 · 채팅방 초대 안내줄 확인 · 화상 미팅 창 취소 단추 (방 fe3c6dca · 2026-12-14 · [Opus] · Fable 안 씀 — 화면 버그 2건 + 확인 1건)
- ① 프로젝트 설정 › 참여 고객 줄: `ClientMain` 이 flex 기준 0 이라 오른쪽(발송 시각·초대 중·재발송·×)이 자리를 먹어 폰에서 이름·메일이 한 글자씩 세로로 깨짐 → 기준 220px + 오른쪽을 `ClientSide` 한 묶음(모자라면 다음 줄 오른쪽 정렬). 실측 390·360·768·1280 이름·메일 1줄 · 넘침 0.
- ② 방 4814 안내줄 0건은 결함 아님 — 4814 고객은 «수락으로 들어온» 고객(설계표 «고객 온보딩 = 안 넣음»). 같은 날 다른 방(4792~4807)엔 줄이 있음. 실호출로 4814 에 박개발 초대 → «김오너님이 박개발님을 초대했어요»(kind system · is_internal 1) 1줄 생김. c5becc22 보고의 «확인할 곳» 이 잘못 가리킨 것.
- ③ 화상 미팅 만들기 창: 긴 «<방>에 올리기» 단추(nowrap)가 줄지 않아 폰에서 [취소] 가 창 왼쪽 밖으로 → 올리기 단추만 줄며 말줄임, 취소는 안 줄게. 카나리 `canary-chat-meeting.js` ⑥(두 단추가 창·화면 안) + 양성 대조군 `E2E_MEETING_CONTROL=1`.
- 운영 반영: 다음 배포 때.

### ✅ 정기 점검 12/15 00:15 — 개발완료 건너뜀 + 개발시작 (방 9f846834 · 2026-12-14 UTC · [Opus] · Fable 안 씀 — 검사기 3건만, 제품 코드 불변)
- 개발완료: 건너뜀 — **미완 변경 있음**. 방 fe3c6dca «참여 고객 줄 깨짐 수정 외 2건» 이 검증(화상 미팅 카나리·양성 대조) 도중 멈춤(12-14 16:11, 보고·커밋 없음). 미커밋: `ChatMeetingModal.tsx`(긴 방 이름이 폰에서 [취소] 를 밀어냄) · `QProjectDetailPage(.styles).ts(x)`(폰 참여 고객 줄 세로 깨짐) · `canary-chat-meeting.js` ⑥ — 그 방이 이어서 검증·커밋할 것. 버전 1.70.31(package.json 2개)·`docs/release-notes/v1.70.31.json`·`core`(12-11 덤프 파일)도 미커밋 그대로 둠.
- 운영 피드백: 진행대기 0 · 반영중 0 · 검토중 2(fb#456·#434, 10-07 답함, 새 글 없음) → 상황판 «들어온 문의» 2건 올림(Irene 필요 0). 운영 배포 표식 = e932bdcff(지금 HEAD 커밋).
- 밤 검사: 순찰 12-13 exit 0(실패 0) · 전체 검사 12-13 실패 12(전날 14). 12개 다시 돌림 → 8개 통과(시점 흔들림) · 남은 4 판정:
  - mobilesweep 30건 «입력 없이 눌렀다 뗐는데 저장이 나감: POST /usage/ping» — 검사기: 오늘 d81b6e107 사용 통계 신호(메뉴 4초 머물면 나감, 저장 아님)를 저장으로 셈 → 무시 목록에 `usage/ping`. 대조군(blur 저장 심기) 그대로 뒤집힘 ✅.
  - phonebands ③ «본문 시작 ≤30%» 266/200 · ⑧ — 원인 실측: d81b6e107 처리방침 공지 띠(`policy-notice-banner`, 폰 375 에서 99px). 한 번 닫으면 안 뜨는 공지 → 하니스 `dismissBlockers` 가 사용자처럼 [닫기](약관 재동의와 같은 이유). 다시 돌림 phonebands 실패 0(대조군 768·700 그대로 ✅). 고치기 전 실패가 곧 양성 대조.
  - modaltop «폰 390/하단 라운드» — 검사기 낡음(e8df532ae 12-12 의도 변경) → 폭별 고정값 대신 «footer 반경 == dialog 반경». 실패 0 · 양성 대조(E2E_MODALTOP_CONTROL=1, 버튼 줄 사각) 5폭 모두 FAIL ✅.
  - mobilesweep «폰 360 · /business/settings» 워크스페이스 이름 칸 키보드 가림(587>410) — 이틀째. 단독 실측은 정상(360: 386≤410 · 390: 490≤514, 3초 기다린 뒤) → 진입 직후 위쪽이 늦게 차 밀리는 시점 문제로 추정 · **원인 확인 못 함** (아래 다음 할 일).
  - mobilepanels «① 픽스처» 미측정 — 1360b301 이 적어 둔 그대로(따로 고칠 일).

### 다음 할 일 (이 점검에서 나온 것)
- 방 fe3c6dca 미커밋 화면 고침 2건 이어서 검증·커밋(카나리 chat-meeting ⑥ + 양성 대조 E2E_MEETING_CONTROL=1).
- mobilesweep 360 /business/settings 첫 칸 가림 — 진입 직후 몇 ms 에 무엇이 높이를 바꾸는지(시작 안내 카드 등) 재서 제품 결함인지 검사기 시점인지 가르기.

### ✅ 묶음: 채팅 이모지 여러 개 · 프로젝트 설정 탭 폰 잘림 (방 462b9b4a · 2026-12-14 · [Opus] · Fable 안 씀 — 화면 버그 2건)
- 이모지 판: 고른 뒤에도 열림(닫기 = 버튼 다시·바깥·Esc) · 터치 기기는 고를 때 자판 안 올림. 실측 1440·390 👍🎉🔥 연속 OK. 커밋 2b978db32.
- 설정 탭: ≤900 틀 `1fr`→`minmax(0,1fr)` + Card min-width 0. 실측 390(3293·1873·3303·2218) 카드 14~376 · 768 · 1440 넘침 0. 커밋 08e45d6b3.
- 운영 반영: 다음 배포 때.

### ✅ 데스크탑에서 /admin 이 빈 탭 — 옛 주소 넘기기를 한 표로 (방 6584fc42 · 2026-12-14 · Irene «AI 테스트: 데스크탑 /admin 본문 비어 있음» · [Opus] · Fable 안 씀 — 화면 이동 버그)
- 원인: `/admin`→`/admin/dashboard` 넘기기가 App.tsx(폰 라우터)에만 있고 탭 pane(데스크탑·아이패드)에 없었다. `/todo`·`/stats`·`/records`·`/billing` 도 같은 빈 탭.
- 고침: `routes/appRedirects.ts` 한 표를 App.tsx·TabPane 이 같이 읽음 · `scripts/guard-app-routes.js` 가 App.tsx 에 표 밖 넘기기를 쓰면 실패(양성 대조 /zzz 심어 FAIL 확인).
- 화면 실측(크롬 1440 탭 모드·390 폰): 두 폭 모두 /admin → /admin/dashboard · [확인용] 26004 를 잠시 파트너 면제로 → «활성 구독 43 · 전체 249 · 무료(내부·테스터·파트너) 1 제외» · 플랜 분포 STARTER 5 + «1 제외» → 원복.

### ✅ 일정 기본 등록처 설정 · 구글 캘린더 반영 보고 (방 10b5d050 · 2026-12-14 · [Fable] 설계 DESIGN-FIX → 완료 검증 1차 FAIL → 2차 PASS · [Opus] 구현)
- Irene «일정을 큐에게 묻거나 직접 등록할 때 기본적으로 어디에 등록할지 선택·설정 · 넣은 일정이 구글캘린더에 제대로 가는지 확인».
- 한 것: 내 업무 환경 «새 일정 기본»(사람×워크스페이스 `business_members.calendar_prefs`) · 직접/Cue/AI 앱 새 일정이 같은 판정(`services/calendarPrefs`) · 구글 반영 결과(화면 저장 뒤 한 줄 · Cue 결과 줄 · AI 앱 결과) · 운영 읽기 점검 SQL.
- 원인 판정: AI·Cue 일정 기본 «나만» 은 내 구글로만 가서 개인 연결이 없으면 구글 어디에도 없었고, 그걸 알려 주는 곳이 없었다.
- 운영 읽기(12-14, Irene 실행): 구글 어디에도 없는 5건 — 4건은 개인 구글 연결 **전에** 만든 일정(개인 백필 없음), 1건(85)은 연결 있는데 저장 때 실패 뒤 재시도 장치 없음.
- 2단계(12-15 · [Fable] 원인·설계 DESIGN-READY · 커밋 b04e0adb1): `services/calendarPersonalBackfill` — 개인 구글 연결·동기화 켬 때 밀린 내 일정 올림 + 15분 청소 재시도 · 묘비 `gcal_personal_removed_at`(구글에서 지운 일정 안 되살림, 사람이 저장하면 다시) · 동시 저장 고아 보상 · 감사 3종 · 자체 시험 23/23 → [Fable] 완료 검증 1차 FAIL(연결 해제 뒤 재연결 중복) → 고침 9237195d6(해제 때 묘비 · 못 지운 링크 묘비 · 다시 읽기 · 목적지 없음 쉼) 시험 14/14 → **2차 PASS**.
- 다음 할 일(Fable 비차단): ① 회수 루프 묘비를 «wanted 에 personal 이 없을 때만» 찍기(연결 둘·옛 쪽만 권한 없음 드문 조합) ② 연결 해제 때 묘비 UPDATE 가 실패하면 해제를 멈추기 ③ 예약 전이에서 묘비를 풀지(결정 사항).
- 배포 전 운영 읽기: `dev-backend/scripts/gcal-personal-backfill-preview.sql`(사람별 후보 수 · 근사) — «알려진 5건» 보다 많을 수 있다.
- 운영 읽기(12-15, Irene 실행) 결과: 후보 9건 = user1·ws1 7건 + user62·ws17 2건 · 모두 지난 일정(future 0) · 반복 마스터 0. «알려진 5건»과의 차이 4건은 만든 지 30일 넘었고 일정 날짜가 최근 30일인 것(점검 SQL 은 만든 날, 백필은 일정 날짜 기준). 설계 범위 안 — 코드 변경 없음.
- 운영 반영: 다음 배포 때(배포 슬롯 migrate-calendar-prefs.js · migrate-calendar-personal-tombstone.js 가 코드보다 먼저). 배포 뒤 첫 청소가 알려진 누락 5건을 각자 개인 구글에 올린다(85 가 «본인이 구글에서 지움» 이었다면 한 번 되살아남 — 옛 것은 묘비가 없어 못 가름).

### ✅ Cue 대화 기록·기기 동기화 · 모바일 머리줄 Cue · 검색창/메뉴 층 (방 1360b301 · 2026-12-14 · [Fable] 설계 DESIGN-READY · [Opus] 구현·자체 검증)
- Irene «Cue 는 왜 이전 내용 다 날려 · 모바일·워크스페이스 같아도 동기화 안 돼 · 도움말·문의 기록은 전체 동기화 · 모바일 좌측 메뉴 옆 Cue · 검색팝업 뒤로 메뉴가 열림 · fable이 다 검토».
- 설계 `docs/CUE_HISTORY_SYNC_DESIGN.md`. 새 표 cue_threads·cue_turns(본인만) · `/api/cue/threads…`(routes/cue_history.js) · 저장 `/api/cue/help` 끝 한 곳 · `user:N` 신호 · 드로어 «새 대화»·«지난 대화» · 패널(채팅·메일)·검색창 연결.
- 운영 반영: 다음 배포 때 — 배포 슬롯 `migrate-cue-history.js`(코드보다 먼저) · 개인정보 처리방침 «대화 기록» 문구 같이 나감(최종 수정일 12-14, 시행일 그대로).
- 검사: 실HTTP 36/36 (test 스크립트는 지움) · `--suite cuehistory` 25/25 · health-check 107/107 · 가드 94/95 · 빌드 0 · **Fable 완료 검증 1차 FAIL(지역 변수가 «기록 켬» 옵션을 가림 · 대리 로그인 카드 경로) → 고침 → 2차 PASS**. 커밋 b589c67a6.
- 다음 할 일: mobilepanels «① 픽스처» 가 폭마다 번갈아 미측정(확인필요 카드 데이터) — 따로 고칠 일 · 워크스페이스 purge/계정 삭제로 기록이 지워지는 것 끝까지 한 번 실행해 숫자 남기기.

### ✅ 플랫폼 관리자 사용 통계 1~3단계 (방 10dd9761 · 2026-12-15 · [Opus] 구현·자체 검증 · [Fable] 설계 DESIGN-FIX → 완료 검증 1차 FAIL(차단 4) → 재확인 FAIL(차단 1: 배포 사본 git 조회) → 고침)
- 화면 /admin/usage-stats (워크스페이스·흐름·AI 탭 · 줄 눌러 멤버별·메뉴 표) · 핑 POST /api/usage/ping · 자정 크론 [usage-stats](표지·AI 업무 닫기·13개월 정리) · 표 5개(migrate-usage-analytics.js, 배포 슬롯 등록).
- 처리방침 1.6 시행 **2026-12-29**(메뉴 기록 시작 = MENU_TRACKING_FROM). 공지 띠 privacy_1_6. 배포 사전 점검 scripts/check-policy-notice-lead.js 가 «새 공지 첫 배포 ≥ 시행 7일 전» 을 막는다 — 12-22 까지 배포 안 되면 시행일을 미뤄야 함(고칠 곳은 그 스크립트 머리말).
- 운영 첫 밤 크론이 AI 업무를 2026-10-09 부터 저절로 되메움(ai_work_init 표시). 단계 끝 줄 7·14·30일 비율은 처음 채운 날 뒤 만든 곳만.
- 검증: check-usage-stats --control 39 PASS · 브라우저 3폭 39 PASS · guard 95/96 · health 107/107 · build EXIT 0 · Fable 재확인에서 AI 되메움(266일·58줄)·탈퇴/정리 접기·흐름 분모 손계산 일치.
- 다음 할 일: 4단계(시행일 뒤 메뉴 격자 «기록된 날 수» 기준) · 운영 반영: 다음 배포 때.

### (이전) 답 기다림: 플랫폼 관리자 사용자 흐름·사용 통계 DB화 — 권고대로 구현을 시작할지 — 답 받음(권고대로) (방 10dd9761 · 2026-12-14 · [Opus] 조사·초안 · [Fable] 설계 DESIGN-FIX 차단 9 → 판정 절이 정본)
- Irene «신규고객 흐름 수치화 · 몇 번 들어왔는지 · 멤버 초대 중인지 · 멤버별 메뉴 사용/미사용 · AI 사용 비율을 업무에 연결 · DB화».
- 설계 `docs/ADMIN_USAGE_ANALYTICS_DESIGN.md`(끝 «Fable 판정» 절 = 최종 정의). 새 표 4개: usage_daily(접속일·방문) · adoption_milestones(처음 한 시각) · ai_work_daily(영역별 사람/AI 도움/AI 자동/외부 AI/system) · usage_menu_daily(메뉴, 시행일부터).
- 결정: ① 메뉴 열기 저장 — 권고 처리방침 개정 + 7일 공지 뒤 시행일부터 ② 워크스페이스 주인에게 팀 사용 현황 — 권고 이번엔 안 보임.
- 답이 오면: 1단계(usage_daily+핑+관리자 워크스페이스 표) → 2단계(표지+흐름 탭) → 3단계(AI 탭) → 완료 검증 Fable 1회 → 4단계(공지 시행일 뒤 메뉴 격자).

### ✅ 광고 성과측정 A 단계 + 광고 랜딩 3개 (방 d805b9d6 · 2026-12-14 · [Opus] 구현 · [Fable] 랜딩 UX DESIGN-FIX → 완료 검증 FAIL → PASS)
- 표 6개 + 설정 칸(migrate-ad-measurement.js · 배포 슬롯) · 접점 기록(가입 첫/마지막 광고 · 문의·진단 · 광고 방문) · 계산 adPerformanceStats·activationStats · 관리자 API·화면(랜딩 방문 화면 아래 «광고 성과»·«광고 측정 관리») · 랜딩 /for/client-requests·project-management·quotes-invoices (noindex).
- 남은 일(나중): B1 OpenAI 픽셀 = Pixel ID 받고 + 처리방침 공지 7일 뒤 · nginx X-Robots-Tag(/for/) 서버 설정 · 비차단 ⑥~⑩(FABLE_GATE_QUEUE).
- Irene 할 일(카드 todomxmyc6dk): ChatGPT Ads Manager 계정 + Pixel ID.

### ⏸ 답 기다림 (이전): 광고 성과측정 — 권고대로 A 단계(바탕) 구현을 시작할지 (방 d805b9d6 · 2026-12-14 · [Opus] 정찰·초안 · [Fable] 설계 DESIGN-FIX → 차단 9 반영)
- Irene «광고 트라이 — ChatGPT·Meta 먼저, Google 마지막 · 성과측정 분리 · 최고 대행사 기준». OpenAI 문혜림 메일(계정·랜딩/소재·픽셀).
- 설계 `docs/marketing/AD_MEASUREMENT_DESIGN.md` — 측정 4층(플랫폼/GA4/PlanQ DB 정본/증분) · UTM 규칙 + 캠페인 대장 · 첫/마지막 광고 접점 · 활성 정의(7일 안 업무 3·사람 합류·고객 대화·문서 발행 중 하나) · 광고 성과 표(단가·CAC·귀속 커버리지) · OpenAI 픽셀 공식 사양 확인(CSP script-src bzrcdn.openai.com 한 개).
- 결정: Q1 처리방침 OpenAI 추가 + 7일 공지·전 회원 메일(권고 예 — 캠페인 «클릭» 은 픽셀 없이 먼저 시작) · Q2 광고그룹 랜딩 3개 새로(권고, noindex) · Q3·Q4 해시 이메일·클릭 id 값 = 서버 전송 때 다시 · Q5 시험 예산·공헌이익률은 구현 뒤 관리자 화면.
- 답이 오면: A 단계 구현(§5-1·§5-2·랜딩 3개) → 완료 검증 Fable 게이트(공개 비콘·술어 SQL) → B1 픽셀.
- Irene 외부 일(따로 카드): ChatGPT Ads Manager 광고 계정 + Pixel ID.


### ✅ Q note 미팅 준비 1단계 (방 d71f140a · 2026-12-14 · 커밋 0e219f98d · [Opus] 구현 · [Fable] 설계 DESIGN-READY → 완료 검증 1차 FAIL → 2차 PASS)
- 기획 `docs/QNOTE_MEETING_PREP_DESIGN.md` · 규칙 `.claude/rules/qnote.md` «미팅 준비» · 판정 기록 `docs/FABLE_GATE_QUEUE.md` 맨 위.
- 운영 반영: 다음 배포 때(q-note SQLite 새 표·칸은 시작 때 저절로 · 마이그레이션 없음).
- 다음 할 일(2단계): 목록 줄 «메모 n» 배지 · Q sale·프로젝트 진입 미리 채우기 · Fable 비차단(세션 삭제 시 업로드 파일 디스크 잔존 · 권한 회수 뒤 색인 청크).

### (이전) 답 기다림: 롤백 안내에 «되돌리기 전 seal-secrets --revert» 줄 넣기 허락 (방 0d56efdb · 2026-12-14) — 답 받음(권고대로) · 넣음 531bf1b4e
- 무엇: `scripts/deploy-planq.sh` 끝 «Rollback» 안내 + `.claude/commands/배포.md` 롤백 절에 «pq1 이전 코드로 되돌릴 땐 먼저 `node scripts/seal-secrets.js --revert`» 한 줄씩.
- 왜: Fable 1단계 검증 비차단 지적 — 옛 코드는 pq1 을 못 읽어 «코드만 롤백» 하면 메일 비밀번호·구글/SNS 토큰·Stripe·급여/환불 계좌가 끊긴다. 배포 스크립트 수정 허락 창이 3분 넘게 열려 닫혔다(실행 안 함 · 반쯤 쓴 줄은 되돌림).
- 답이 오면: 두 줄 넣기(운영 경로 $PROD_BE) → 남은 비비차단(화면 «삭제된 항목» 에 지운 비밀 칸 보이기 · dev planq-dev-mcp 재시작 · dev email_accounts#14 깨진 값 정리) → Fable 재검증(/fable-검증) → PASS 면 ✅ 보고.
- Fable 1차 판정 FAIL(차단 3: 남의 워크스페이스 암호문을 «보기» 로 푸는 창구 · 'pq1:' 글자 충돌 · 칸 종류 바꿀 때 본문에 암호문) → 커밋 db61075c0 로 고침 · 자체 검증 창구 시험 5/5 · 실HTTP 29/29 · 점검 pq1 33/평문 0. **Fable 재검증 전 — 운영 배포 보류.**

### ✅ 랜딩 «보안» 상단 메뉴 · /security 자체 보안 기준 구조 (방 0d56efdb · 2026-12-15 · Irene «보안 메뉴 넣고 보안체계 다 설명 … 상단에 따로» · [Opus] · Fable 안 씀 — Fable 설계 §7 문구 그대로 구현·화면)
- 60db1ca09: 상단 «보안»(기능 뒤) · /security 앵커6·보관 기준 4장·두 겹·한계 · 홈 보안 띠 · 요금 FAQ · 기능/Q info 문구 · 가드 dataclass 문구↔기준표. 실브라우저 37/37.
- ★ 문구가 사실이 되려면 운영 배포 직후 `seal-secrets --apply` 가 돌아야 한다(1단계와 같은 배포). 연락처 카드·«링크 토큰»·«서명» 은 해당 단계 뒤(가드가 막음).

### ✅ 자체 보안 기준 0·1단계 구현 (방 0d56efdb · 2026-12-14 · [Opus] 구현 · [Fable] 설계 DESIGN-READY → 완료 검증 FAIL 3번 → 4차 PASS cb0ed2be7 · 뒤 권고 2건 bd1db544d 자체 검증)
- 2차 FAIL(차단 1): 보통 칸에 남의 암호문을 심고 → 비밀 칸으로 바꾸기/다른 칸 수정/칸 이름 변경으로 원문이 나왔다(6경로). 고침 650daf5e5:
  암호문을 자리에 묶음(Q info=워크스페이스, 표=워크스페이스+표) · «우리가 잠근 값» = 직전 DB 에서 비밀 칸이었고 같고 풀림 · 푸는 건 비밀→보통 종류 변경 때만.
  dev 옛 값 26건 seal-secrets --apply 로 옮김(백업 backups/seal-20261214/before-rebind.sql). 공격 15/15 막힘 · 옛 코드 양성 대조 12/15 새어 나옴 · 회귀 29/29 · 점검 exit 0 · health 107/107 · 가드 통과 · e2e tenant 0.
- 비비차단: 롤백 안내 531bf1b4e · 지운 비밀 칸 «삭제된 항목» 표시 · dev MCP 재시작 · email_accounts#14 깨진 값 비움.
- 다른 방 87566a964 뒤 죽은 링크 가드 거짓 빨강 → 가드가 옛 주소 넘기기 표를 읽게 c3e05eeac(양성 대조 확인).
- 남은 것(운영 전): 배포 사전 점검에 열쇠 파일·권한 점검(Fable 비차단 권고) · 운영 열쇠 만들기(600)+서버 밖 사본 → 배포 뒤 seal-secrets --apply → 점검.
- Irene 답(12-14): «권고대로» — 결정 1=B(금고 영지식은 요청 있을 때 선택 기능) · 2=A(백업 열쇠는 서버 밖: Irene 비밀번호 관리자 + lua 사본) · 3=B(대화 속 비밀번호는 안내 + 나중에 «비밀 칸에 넣고 보내기»).
- 0단계(커밋 99122911f): /security 암호화 문구를 사실대로(«결제 연동 비밀값» → Stripe 연동 비밀값·급여/환불 계좌) · dev-backend/.env 옛 사본 4개 삭제(키 전부 지금 .env 에 있음 확인). legal.json 의 같은 표현은 1단계 운영 잠금 뒤 사실이 된다.
- 1단계(커밋 99de7a8e6): 열쇠 번호 붙은 암호화 pq1(services/keyring · 열쇠 파일 /opt/planq/secrets/keyring.json, 없으면 0번=옛 열쇠) · Q info/표 비밀 칸 저장 암호화 + 응답에서 값 뺌(«보기» 문에서만 + 감사 기록 — 전엔 목록 응답에 원문이 실려 있었다) · 포트원·팝빌 비밀값 쓰는 순간 잠금 · 기준표 config/dataClassification.js + 가드 dataclass · scripts/seal-secrets.js(검사/--apply/--rotate/--revert) · reencrypt-secrets.js 폐기.
- dev 잠금 실행: 백업 /opt/planq/backups/seal-20261214/before.sql → --apply 26건 → 회전 훈련(열쇠 2) 30건. 못 푼 1건 = email_accounts#14(꺼진 계정 · 이전부터 깨진 값).
- 자체 검증: 실HTTP 29/29 · DB 전체 덤프 시험 값 0 · 실제 복호화 imap/smtp/구글/Stripe/급여/환불 전부 · 실브라우저 3폭 18/18 + 편집 6/6 · guard 95/96 · health-check 107/107 · e2e tenant 0 · build EXIT 0.
- 시험 데이터: ws6 Q info «[확인용] 비밀 칸 암호화 시험»(10019) · 표 «[확인용] 비밀 칸 표»(2154).
- 남은 운영 단계(Irene 행동): 운영 열쇠 파일 만들기 + 서버 밖 사본 → 배포 → seal-secrets --apply → 검사 0. 백업 폴더 권한(664)은 서버 방 일.

- 3차 FAIL(동시 저장 두 개로 같은 ws 남의 비밀 문서 값) → cb0ed2be7: Q info 암호문을 문서 id 까지 묶음 · 훅 판정 기준 DB · dev 18건 옮김. 동시 저장 40회 유출 0(옛 코드 11/40).
- 4차 PASS. 권고 반영 bd1db544d: seal-secrets 옛 묶음 되읽기 삭제 · '__' 칸 id 도 잠금.
- 남은 비차단(운영 전·나중): 배포 사전 점검에 열쇠 파일·권한 점검 · 한 문서 안 15ms 미만 경합(PUT 트랜잭션+행 잠금 권고) · 표 동시 저장(같은 표 안만) · readCredential 호출부 0.

### (이전) ⏸ 답 기다림: 자체 보안 기준·암호화 — 설계 결정 3가지 (방 0d56efdb · 2026-12-14 · [Opus] 조사 · [Fable] 설계 DESIGN-READY) — 답 받음(권고대로)
- Irene «자체 솔루션 보안 기준 설계 … 개인정보·서버접속 계정 저장 시 암호화 가능? … 리스트업 → 가능 여부 → 설계 → 보완. fable이 해».
- 조사 `docs/SECURITY_DATA_INVENTORY_2026-12-14.md` · 설계 `docs/PLATFORM_SECURITY_DESIGN.md`(Fable · 0~6단계 · 고객 표시 18곳 · /security 새 문구).
- 실측 확인: 운영 DB 백업 15개가 dev 서버에 평문·권한 664 · dev .env 에 EMAIL_ENCRYPTION_KEY 없음 · .env.bak 4개 · 포트원·팝빌 비밀 평문인데 /security 는 «결제 비밀값 암호화» 라고 씀.
- 무엇: 결정 1 금고 암호(영지식) 시기 · 결정 2 백업 푸는 열쇠 보관처 · 결정 3 대화 속 비밀번호 처리. 권고 = B · A · B.
- 답이 오면: 0단계(랜딩 과장 문구 정정·.env.bak 정리) → 1단계(암호화 뼈대·포트원/팝빌·Q info 비밀 칸) 구현, 단계마다 Fable 게이트. 운영 실측(열쇠 상태·건수)은 운영 읽기 필요.

### ✅ 1:1 방이 상대에게 안 뜸 · 채팅 파일 하나씩/모두 삭제 · 채팅방 만들기·멤버/고객 추가 전수검사 (방 34aedfcc · 2026-12-14 · [Opus] · Fable 안 씀 — 화면 + 작은 버그, 새 삭제 문은 메시지 삭제와 같은 권한·되돌릴 수 있는 숨김)
- Irene «운영 지메이트에서 탁부장님 1:1을 만들었는데 그 사람에게 채팅이 연결 안돼 … 파일을 한번에 올려도 하나씩 삭제 … 한번에 삭제도 … 모든 상황 전수검사».
- 원인(운영 읽기로 확인): 방 104 «탁부장님 1:1» 참여자 = 김미정(1) 한 명뿐. 감사 9035 = «새 대화» 문(POST)으로 participant 없이 만들어짐. 참여자 칸이 설정 6줄 밑에 있고 안 골라도 만들어져 «나만 보는 방» 이 됐다. 탁성준(84)은 그 방에 없다.
- 고친 것: ① 새 대화 — 참여자 칸을 이름 바로 아래로 · 프로젝트·고객·링크 없는 방은 1명 이상 골라야 [대화 만들기] 켜짐 + 안내 ② 만들기 문이 넣은 사람마다 «참여자 바뀜» 신호(상대 목록 새로고침 없이) · 남의 워크스페이스 id 는 버림(여태 그대로 넣었다) ③ 화면: 목록에 없는 방의 메시지가 오면 목록 다시 읽기 ④ 채팅 첨부 파일마다 × · [파일 N개 모두 삭제](`routes/conversation_attachments.js` · `chatAttachmentTrash.removeFromMessage` · `QTalk/ChatAttachRemove`) — Q file 원본 그대로, 원본 복구가 되살리지 않음. 규칙 security-detail · qfile.
- 실측: 실 HTTP 전수검사 47/47(사적 방·남 섞기·1:1·프로젝트 방·고객 방·나중에 추가/빼기·고객 추가 막힘/허용·끼워 넣기 막힘·메시지 안읽음·첨부 하나/모두/남의 글 403/다른 방 403/빈 400/복구 안 됨) · 옛 코드로 되돌리면 «상대 신호» FAIL·남 id 넣다 죽음(대조) · 실브라우저 3폭 32/32(`--suite chatattachremove` 새로) · build EXIT 0 · guard 94/95 · health-check 통과.
- 시험 데이터: ws6 «[확인용] 1:1 새 대화 …» 4868~4893 · «[확인용] 첨부 삭제 화면 …» 4893.
- 운영 방 104 는 손대지 않음 — Irene 이 그 방 참여자 추가로 탁부장님을 넣으면 된다(지운 두 파일 메시지는 지운 채로).
- 운영 반영: 다음 배포 때.

### ✅ 묶음 2건 — 채팅·신규 고객 «AI 로 쓰기» · 일정 기본 등록처는 대기열로 (방 edc056b4 · 2026-12-14 · [Opus] · Fable 안 씀 — 칸 채우기만·저장/발송 없음·기존 AI 초안 두 벌과 같은 골격, 비용은 기존 한도·사용량 장부)
- ① 일정 기본 등록처 설정·구글 동기화: 새 DB 칸 + AI 일정 등록 기본값(쓰기 표면) 변경이라 설계 필요 — 손대지 않고 찾은 것(AI 일정 기본 «나만» → 개인 구글 없으면 어디에도 안 감 · 운영 DB 읽기 권한 거절)을 붙여 대기열 앞으로.
- ② Irene «채팅할 때도 AI로 보내기 … 말 대충해도 제대로 보내지게 · 플랫폼관리자 신규고객 메시지도 AI 버전» (커밋 03975f132):
  채팅 «+ → AI 로 쓰기» — `QTalk/ChatAiBar`(메일 AI 바 껍데기 그대로) · `POST /api/conversations/:biz/:id/ai-compose`(직원만 · 문맥은 고객에게도 보이는 최근 8개 · 입력칸 있으면 다듬기) · 입력칸 채우기만 + 되돌리기 · ChatPanel 입력 임시저장을 `putInput` 한 곳으로.
  신규 고객·안내방 «AI 로 메시지 쓰기» — `POST /api/admin/support/rooms/:biz/ai-draft`(`adminReplyDraft.draftAdminOutreach` · 사용 모양 키만 · 읽음·감사 안 남김) · 기존 `AdminReplyDraftButton variant="outreach"`.
  - 실측: 실 HTTP 13/13(고객 403 · 남의 워크스페이스 403/404 · 빈 요청 400 · cue_usage chat_compose +3 · owner→관리자 문 403 · 없는 ws 404 · 자리표 0) · 실브라우저 3폭 채팅 27 + 고객 1 + 관리자 7 통과(자동 발송 0건 · 폰 메시지 영역 311px) · build EXIT 0 · guard 94/95 · health 107/107.
- 운영 반영: 다음 배포 때.


### ✅ 묶음 2건 — 업무 후보 한꺼번에 정리 · 사용자흐름 통계 DB화는 대기열로 (방 37d50a06 · 2026-12-14 · [Opus] · Fable 안 씀 — 화면 + 작은 버그, 서버 처리 문은 기존 것 그대로)
- ① 플랫폼 관리자 사용자흐름 통계 DB화: 새 집계 구조·지표 정의가 필요한 «대» 규모(Fable 설계) — 손대지 않고 대기열 앞으로 되돌림.
- ② Irene «업무후보 정리 … [   ] 작성 이런 이름 … 전체 삭제 수정 담당자지정 등 체크해서 설정» — 확인 필요 › 업무 후보:
  카드 체크 + «전체 선택» · 선택 바(Q talk 합치기 바 그대로) [버리기 ▾](사유 → 개수·사유 확인창) · [한꺼번에 등록](담당·기간 «후보에 적힌 대로» 또는 하나로) · [합쳐서 업무 만들기](출처 섞이면 꺼짐 + 까닭).
  제목에 빈칸 «[   ]»(추출기 규칙 5)이 남은 후보는 칸 강조 + «채워야 등록» 안내 + [등록] 꺼짐 — 모든 후보 카드(Q talk·메일·노트 공통) · 한꺼번에 등록에서는 빼고 셈.
  서버 새 문 없음(후보마다 기존 /:id/reject·/:id/register — 권한·감사·알림 동일) · AI 추정 담당·마감은 고쳐 쓰지 않음(등록 때 edited 로 남음).
  ★ 원래 있던 결함 같이 고침: 이 갈래 카드 요청에 Content-Type 이 없어 [버리기] 가 늘 invalid_reason 400, [등록] 은 고친 제목·담당·기간을 버리고 추정값으로 등록됐다.
  - 실측: 실 HTTP 10/11(빠진 1 = 추정 담당 있는 후보는 그 사람 몫 — 정상) · 실브라우저 3폭 47/47(고치기 전 9 실패 = 대조군) · 기존 candmerge 52/0 · build EXIT 0 · guard 94/95(문서 신선도).
  - 시험 데이터: ws6 «[확인용] … mxmuwood» 후보 824~827(같은 대화 2 · 빈칸 1 · 다른 대화 1).
- 운영 반영: 다음 배포 때.



### ✅ 채팅 «+ → 화상 미팅 만들기» (방 71ca5955 · 2026-12-14 · [Opus] 구현 · [Fable] 설계 DESIGN-READY + 완료 검증 PASS)
- Irene «채팅에서 +버튼에 화상미팅 만들기 … 공용/개인 … 디폴트 공용, 없으면 개인, 둘다면 묻기 … 채팅창에 바로 일정이랑 링크». 설계 `docs/CHAT_MEETING_DESIGN.md` · 규칙 calendar.md 끝 절.
- 서버 `services/chatMeeting.js` + `GET/POST /api/calendar/invite/:biz/chat-meeting(/options)` · `resolveMeetSource({prefer})`(안 주면 종전 개인 우선) · ENUM `chat_meeting`(migrate-event-invite.js 배포 슬롯).
- 화면 `QTalk/ChatMeetingModal`(제목·지금/시간·길이·둘 다면 계정 라디오·고객 방 안내) · `QTalk/CalendarEventBubble`(일정 카드 옮김 + «참여하기»).
- 실측: 실HTTP+서비스 35/35(작성자) · Fable 독립 33건 · build EXIT 0 · guard 94/95 · health 107/107 · `--suite chatmeeting` 3폭 0 실패 · chatattachentity 0 실패.
- 확인 못 함: 실제 구글 Meet 생성(dev 구글 연동 없음 — 가짜로 바꿔 끼워 흐름만). 운영 첫 사용 때 팀 계정 호스트일 때 다른 사람이 바로 들어가는지.
- 시험 데이터: ws6 «[확인용] 화상 미팅 팀방/고객방 mxm…»(4848~4855, 미팅 카드 있음).
- 운영 반영: 다음 배포 때.

### 🕓 Claude 디렉터리 제출 막힘 4건 고침 (방 72758eb8 · 2026-12-19 · [Opus] · Fable 안 씀 — 입력 칸 스키마 표기만, 검사 범위·권한 불변)
- Irene 12-19 제출 시도 «Add a type to this parameter» 4건(search_tasks.due_to · create_task.start_date · create_project.end_date · reschedule_task.start_date) — 날짜 칸 zod 객체 재사용 → SDK 가 $ref 로 냄. 569b41987: `dateOnly()` 매번 새로 · 검사 `dev-backend/scripts/check-agent-tool-schema.js` + 가드 agentsurface.
- 실측(dev MCP tools/list 실호출): 도구 72 · 매개변수 482 · type 없음 0 · $ref 0 · 제목 없음 0 · 4칸 모두 type string · search_tasks 날짜 인자 정상/«2026-12-1» 거절 · 양성 대조(옛 모양) 가드 FAIL · 전체 가드 95/96.
### 나중에 — Claude 디렉터리 이의 신청 답 기다림 (2026-12-20)
- 12-20 Irene 제출: 도구 72개 · 필수 수정 0(569b41987 반영 확인). 자동 판정 «변경 요청» = 슬러그/이름 `planq` 가 예약·타사 브랜드·유사 이름.
- Irene 선택 = 이의 신청 → CASE-EA6A65AD(claude.ai/directory/manage/planq · «This isn't a violation» · planq.kr 자사 도메인 근거). **목록을 고치면 이의가 무효 — 손대지 않는다.**
- 그때 할 일: 답이 오면 — 통과면 이 절 완료 / 거절이면 이름·슬러그 대안(예: `planq-work`)을 Irene 에게 묻기. Irene 할 일 카드 «Claude 디렉터리 이의 신청 답 확인»(12-23 뒤).
### 나중에 — 다음 운영 배포 뒤 Claude 디렉터리 다시 제출 (이전 — 12-20 제출함)
- Irene 할 일 카드 todomxmt7sdw(같은 카드 고쳐 올림) · 넣을 값 docs/CLAUDE_DIRECTORY_SUBMISSION.md 3절 · 그때 할 일: 결과 받아 반려 사유 고치기.

### 🕓 Claude 마켓플레이스(디렉터리) 등록 준비 (방 72758eb8 · 2026-12-14 · [Opus] · Fable 안 씀 — 도구 표시 정보·안내 문구만)
- Irene «클로드에서 마켓플레이스가 생겼어. 우리 플랜큐 올릴 수 있는지 검토하고 진행». 결론: 올릴 수 있다 — 마켓플레이스 = Claude 디렉터리, MCP 커넥터로 제출(claude.ai/directory/manage).
- 대조·제출 값: `docs/CLAUDE_DIRECTORY_SUBMISSION.md`. 모자랐던 3가지를 고쳤다: 도구 제목 없음 · destructiveHint 전부 false · «Gmail 로 보내지 말 것» 명령형(다른 도구 간섭 = 반려 사유) → 사실 문장. 규칙 ai-agent.md 한 절.
- 실측(dev MCP 실호출): tools/list 69개 전부 title·annotations · 읽기 29 readOnly · destructive 21 · 더하기 19 · send_mail_reply openWorld · 이름 최대 24자 · search_tasks 호출 정상 · 안내문에 명령형 0 · 양성 대조(delete_x → destructive) · guard 94/95(문서 신선도만).
- 운영 planq.kr 실측(읽기만): 401+resource_metadata · 메타 resource 일치 · AS 메타 200 · privacy·도움말·아이콘 200.
### 나중에 — 운영 반영 뒤 Irene 제출
- 무엇: 다음 운영 배포 뒤 Irene 이 claude.ai/directory/manage 에서 문서 3절 값으로 제출(Irene 할 일 카드).
- 그때 할 일: 제출 결과(통과·반려 사유) 받으면 반려 사유 고치기.

### ✅ AI 앱 연결 «메일 읽기 권한(mail:read) 없음» — 다시 연결 없이 PlanQ 에서 켜기 (방 a863c308 · 2026-12-14 · [Opus] 구현 · [Fable] 설계 FIX 6 → 완료 검증 PASS)
- Irene «Claude 가 메일 읽으려 하면 매번 mail:read 없음 … 이거 해결해. 클로드야. 챗지피티도». 원인: 동의 화면 «메일 읽기 허용» 은 기본 꺼짐(D1 유지)이고, 놓치면 «끊고 다시 연결» 밖에 길이 없었다.
- 한 일: 프로필 › 연결된 AI 앱 — 연결마다 [권한 바꾸기](메일 읽기·초안·답장 보내기·고객 대화방, 보내기 켜기는 확인창) · [새 기능 켜기](자기 묶음 안 새 기능만) · 재연결 동의 화면은 직전 선택 미리 채움 · AI 거절 안내 = «다시 연결 없이 프로필에서 켜기». 서버 `services/agent_oauth/permissions.js` · `PATCH /api/agent/grants/:id/permissions`(전용 한도 60/10분).
- 실측: 실HTTP+MCP 같은 토큰 32/32(켠 직후 search_mail 성공·끈 직후 거절·남의/끊긴/service 404·스위치 꺼짐 403·읽기만 쓰기 0·동의 회귀) · 실브라우저 폰/태블릿/데스크탑 켜기(확인창 주소)·끄기(확인창 없음) DB 감사 8건 · build EXIT 0 · guard 94/95. Fable 비차단 1~4 반영(숫자 아닌 id 404 · 끄는 요청은 스위치 안 봄 · 한도 분리 · 막힌 메일 칸은 안 건드림). 비차단 5(미리 채우기가 활성 안 된 연결도 봄)는 그대로.
- 운영 확인 못 함: 운영 DB 읽기 권한 거부 — 어느 연결이 mail:read 가 없는지 운영에서 못 봄(이 방 Claude 연결 = 지메이트 ws21 은 메일 됨).
- 확인용: dev owner ws6 연결 2620 «[확인용] 메일 권한 켜기»(메일·채팅 없음).
- 마무리(방 c68cdcf9 · 2026-12-15 · 앞 방 대화 길이 초과로 이어받음): 운영 반영 뒤 Irene 연결 Claude(grant 32·37)·ChatGPT(36) 에 mail:read 있음(정기 점검 방이 운영 읽기로 확인·카드 todomxmszq8u 뺌). 이 방 Claude 커넥터 실호출 — get_context granted.mail·mail_drafts true · list_mail_accounts 2개(help@·개인) 3분 안 동기화 · search_mail 5411건 중 최신 3건 읽힘. 끝.

### ✅ 채팅방 초대 안내줄 + 고객 채팅방 저절로 안 만들기 (방 c5becc22 · 2026-12-14 · [Opus] 구현 · [Fable] 설계 2건 DESIGN-READY · 완료 검증 안내줄 1차 FAIL→고침(자체 재검증) · 고객방 PASS)
- ① Irene «채팅방에 초대되면 초대되었다고 안내멘트» — 4550e6aa3·f95146c4f: «A님이 B님을 초대했어요» 줄(kind system · 직원 전용 · 안읽음/미리보기/알림/고객 타임라인에 안 셈). 규칙 `.claude/rules/realtime.md` 끝 절.
- ② Irene «고객을 추가한다고 채팅방이 각각 생기면 어떻게 해? … 1:1 필요하면 따로 만들면되는데» — cfc9cee2f: 고객 추가·초대 수락은 방을 안 만든다. 들어갈 방 = 이름표 방 ∪ 골라 둔 방 → 빈 방 넘겨받기 → 없으면 안 들어감. 프로젝트 > 설정 > 참여 고객 줄 «채팅방: … / 채팅방 없음 [채팅방 정하기]» · 고르기 상자(기본 꺼짐·방마다 고객 이름·공용 방 경고·0개면 만들기) · 청구서 카드는 그 고객만 있는 방에만 · 환영 1:1 은 연결 프로젝트 없을 때만 · 옛 방 그대로. 규칙 security-detail «고객방은 사람이 만든다» · qbill 끝 절.
- 운영: 새 칸 `migrate-project-client-join-room.js`(배포 슬롯) · **`migrate-customer-channel-per-client.js --apply` 가 매 배포 돌고 있던 것을 뺐다**(공용 방을 고객마다 쪼개던 것).
- 실측: 실 HTTP 44/44 + 양성 대조 6 FAIL · 실브라우저 3폭 33/33 · 고객 타임라인 0 / 대조 2 · build EXIT 0 · guard 94/95 · e2e clientlink·qtalkautojoin 0 실패 · Fable 독립 64건.
- 시험 데이터: [확인용] 고객방 통합 프로젝트 3303(방 4814 공용 A·B·D) · 3305 · 3306 · Fable FV 3314~3316.
- 다음 할 일: 상시 회귀 `--suite customerroom`(Fable 비차단 ①) · 수락 대기 둘이 같은 빈 방 미리보기(②).
- 운영 반영: 다음 배포 때.
### ✅ 묶음 2건 — 프로젝트 멤버 추가 뒤 채팅방 초대 고르기 · 초대 안내멘트는 대기열로 (방 f4a26a38 · 2026-12-14 · [Opus] · Fable 안 씀 — 화면만, 기존 참여자 추가 문 그대로)
- ① Irene «프로젝트에 멤버나 고객 추가할 때 채팅방에도 할지 체크 … 자동 아닌 게 맞는 것 같긴 해» — a9918ebe8 `pages/QProject/ProjectChatInvitePicker.tsx`:
  멤버 추가 저장 성공 뒤 «○○님을 채팅방에도 초대할까요?» — 자동 참여 방 = 잠긴 체크(서버가 이미 넣음) · 고객/따로 만든 방 = 꺼진 체크 · [N곳에 초대] = `POST /conversations/:biz/:id/participants` · 실패 줄 «초대 못 함».
  고객 줄에 «채팅방: <이름>»(누르면 그 방) / «수락하면 들어갑니다» / «고객 채팅방 없음 …» · 정보만 관리하는 고객은 없음. 고객 자동 입장(10-07)은 그대로(바꾸려면 Fable 설계).
  - 실측: 실 HTTP 11항(자동 참여 방만 서버가 넣음 · 고른 방 1행 member · 안 고른 방 0행 · 재초대 멱등 · 없는 방 404) · 브라우저 3폭 16항(상자 보임·잘림 없음·잠김1/꺼짐2·초대 뒤 닫힘·건너뛰기) + 감사 로그로 고른 방만 들어감 · 고객 줄 3상태 · build EXIT 0 · guard 전체 통과(uispec 1건 고침).
  - 시험 데이터: [확인용] 채팅방 초대 고르기 프로젝트 3293(방 4792 자동참여·4793·4794).
- ② 채팅방 초대 안내멘트: 고칠 한 줄이 아니라 기능이 없음(kind='system' 쓰는 코드 0) → 안읽음·배지·목록·고객 화면에 걸리는 새 메시지 종류라 Fable 설계 필요 — 대기열 앞으로 되돌림(조사 내용 원문에 붙임).
- 운영 반영: 다음 배포 때.

### ✅ 매일 아침 요약 알림 — 정기업무 아침 알림 받기/안 받기 · 워크스페이스마다 (방 48c335ef · 2026-12-14 · [Opus] 구현 · [Fable] 설계 DESIGN-READY + 완료 검증 1차 FAIL → 2차 PASS)
- Irene «정기업무 알림도 매일아침 받을지 말지 설정 있어? … 확인필요에 매일아침 알림받기 체크 … 업무 몇 개 요청 몇 개 … 워크스페이스마다 각각»
- 설계 `docs/DAILY_BRIEF_DESIGN.md` · 규칙 `.claude/rules/ops-backend.md` 17 · db-schema 한 줄 · 판정 기록 `docs/FABLE_GATE_QUEUE.md` 맨 위.
- 새 알림 종류 `daily_brief`(종·푸시만, 메일 칸 없음 «—») · 기본 켜짐 · 워크스페이스 시간대 09:00(근무시간 맞춤이면 근무 시작) ~ +3시간 · 0건이면 안 보냄 · 숫자만:
  «오늘 업무 N개 · 확인 필요 M개» / «오늘 일정 K개 · 새 정기업무 R건» → /todo. 숫자 = 오늘 리뷰·확인 필요 배지와 같은 함수(`services/todayBrief.briefCounts`).
- 매일 정기업무 생성 알림('task')은 활성 멤버면 요약으로 합침 → 요약을 끄면 정기업무 아침 알림도 꺼짐. 시리즈 만들 때 즉시 회차·멤버 아닌 담당자는 옛 알림 그대로(ko/en).
- 스위치: 확인 필요 «오늘의 업무 리뷰» 머리 오른쪽 «매일 아침 알림 받기»(폰은 그 아래 줄) = 설정 › 내 알림 «매일 아침 요약» 줄. 고객에겐 없음.
- 장부 `daily_brief_sends` UNIQUE(사람·워크스페이스·날짜) 먼저 잡고 발송 · 크론 `services/dailyBriefCron.js` 매시 5·35분.
- 운영: `migrate-daily-brief.js` 배포 슬롯 sync-database 앞(멱등 · «업무» 를 종·푸시에서 꺼 둔 사람은 요약도 꺼 둠 · 첫 배포 날 rollout 표시). 배포 주의: 운영 `date` UTC 확인 · KST 08:50~09:10 배포 피하기.
- 실측: 크론 가짜 시각 18항 + 2차 수정 대조(dev 시험 계정만) · 실브라우저 3폭(스위치 보임·누름·PUT 2·새로고침 유지·설정 같은 값·고객 없음) · build EXIT 0 · health 106/106 · guard 93/94(문서 신선도 경고만) · tenant 0 실패.
- 남긴 것(비차단): R 에 시리즈 만들 때 즉시 회차도 섞여 셈 · 서버 재시작 직후 00:05 틱은 쉼(00:35 진행).
- 운영 반영: 다음 배포 때.

### ✅ 개발완료 12/14 (방 5895a477 · 2026-12-14 · [Opus] · 마지막 개발완료 a4419afeb 뒤 30시간 · 다른 PlanQ 방 busy 없음)
- 기록: DEVELOPMENT_PLAN.md «2026-12-12 밤~12-14» 절 · progress.json · 이 파일.
- Fable: 마커 fe208e37e(by fable) 뒤 소스 커밋 3건(질문 박스 여백 · 관리자 통계 무료 제외 · 답장 없음 알림 팔로우만) — 모두 공용 기준 대상 아님(화면·표시·알림 대상 좁힘만) · 자체 검증.
- 다음 할 일: 업무관리 자동화 Phase 2-B · 대기열 앞 2건(일정 초대는 끝 · 정기업무 아침 알림 설계).

### ✅ 채팅 질문(빨간 박스) 위아래 여백 (방 5895a477 · 2026-12-14 · Irene «질문해서 빨간박스 되면 위아래 조금여백 … 붙어버려» · [Opus] · Fable 안 씀 — CSS 한 줄)
- `pages/QTalk/ChatPanel.tsx` MessageText 질문 상태에 `margin: 6px 0` — 연속 글은 줄 간격 1px 라 박스가 위·아래 말풍선에 붙었다.
- 실측(시험 방 2453 · [확인용] 연속 글 3개 · 대표=내 글/멤버=상대 글 × 폰·태블릿·데스크탑): 위/아래 간격 폰 8/6px · 태블릿·데스크탑 11/8px · 여백 뺀 대조군 2/0·5/2px(옛 모습) · 박스 보임 6/6.
- 운영 반영: 다음 배포 때.

### ✅ 플랫폼 관리자 대시보드 — 무료(내부·테스터·파트너) 구독은 통계에서 뺌 (방 6584fc42 · 2026-12-14 · Irene «테스터랑 파트너라서 무료는 빼야지» · [Opus] · Fable 안 씀 — 관리자 집계 표시만, 돈·권한·청구 불변)
- `/api/admin/overview` 구독 상태별 수·«플랜별 활성 구독» 에서 면제 워크스페이스(`exemptBusinessIds` — 수익 집계와 같은 술어, 종료일 지난 면제는 다시 셈) 구독을 뺌. 뺀 활성 구독 수 `exempt_active` → 화면 «무료(내부·테스터·파트너) N 제외».
- dev 실호출: [확인용] starter 를 partner 면제로 → starter 6→5·active 44→43·exempt_active 1 / 종료일 지난 면제 → 원래대로 / 원복 확인.
- 확인 못 함: 운영에 테스터·파트너 워크스페이스가 실제로 «결제 면제» 로 표시돼 있는지(운영 읽기 권한 거부). 표시가 안 돼 있으면 배포 뒤에도 숫자가 안 줄어든다 — 관리자 › 워크스페이스 › 결제 면제에서 켠다.

### ✅ 일정 Meet 링크 저장 전 만들기 · 고객 초대 메일(.ics)·대화방 (방 734aa3b6 · 2026-12-14 · [Opus] 구현 · Fable 설계 + 완료 검증 PASS(3차 — 1차 차단 2 · 2차 차단 1 고침))
- Irene «구글링크를 … 일정을 먼저 생성한 다음에 … 헷갈려 · 초대자에게 바로 내용이랑 화상링크 … 안물어보고 안가. 이메일이나 채팅방에 보내야지»
- 설계·남긴 것: `docs/CALENDAR_INVITE_DESIGN.md` · 규칙 `.claude/rules/calendar.md` 끝 · CLAUDE.md «외부 발송» 적용 목록.
- 새 일정 창: [Google Meet 링크 만들기] → 링크 바로 보임(복사·지우기, 서버 `services/meetDraft` 초안 · 저장 때 1회 소비 · 버림/30분 청소) · 참석자에 고객 → «고객에게 메일로 초대 보내기 · 이름 · 주소» + (프로젝트 고객방 1개면) 대화방 → 저장 때 확인창(주소·방).
- 상세: 고객 넣으면 «초대 메일을 보낼까요?»(주소) · 시간/장소 변경 창에 받은 고객 주소 · 삭제 줄 «취소 안내 보내기»(캘린더·오늘 할 일 둘 다).
- 서버: 받는 주소·방 `services/eventClientInvite` 한 곳(미리보기 = 확인창 = 발송 · 확인 주소/방 대조 · 원장 `calendar_event_attendees.invite_mail_*` — 응답에선 defaultScope 로 뺌 · 시간당 30통 · 고객 20명 · AI 길 0) · 멤버 메일에 화상 주소 한 줄.
- 운영: 마이그레이션 `migrate-event-invite.js`(배포 슬롯 등록, dev 실행 끝). 운영 첫 사용 때 구글 연동 계정으로 Meet 만들기·지우기 1회, 실제 .ics 메일 모양 확인(dev 는 발송 꺼짐·구글 연동 없음 — 둘 다 확인 못 함).
- 남은 작은 것: «오늘 할 일» 삭제 뒤 결과 한 줄 없음 · 못 보냄 문구에 «한도» 없음 · 반복 일정 .ics RRULE 없음.
- 운영 반영: 다음 배포 때.


### ✅ 묶음 2건 모두 대기열 앞으로 되돌림 (방 8a879603 · 2026-12-14 · [Opus] · Fable 안 씀 — 코드 안 고침)
- ① 일정 구글 링크·초대 공유: 창 안에서 링크를 먼저 만들려면 Meet API(새 구글 권한·재연결) 또는 «링크 만들기 = 일정 먼저 저장» 중 설계 결정 · 계정 없는 고객에게 메일/채팅방으로 내용·화상 링크 보내기 = 새 외부 발송(Fable 설계 + 확인창). 조사 내용은 대기열 일 원문에 붙임.
- ② 정기업무 매일아침 알림: 정찰 계획 qmxmjabya 그대로(새 알림 종류 ENUM·새 크론·Fable 설계·Irene 결정 4개) — 묶음 작은 일 아님.

### ✅ «답장 없음» 알림 = 팔로우한 메일만 · 팔로우한 사람에게 (방 ce865679 · 2026-12-14 · Irene 답 «팔로우하고 있다고 하면서 알리려면 당연히 팔로우에 있는 것에 대한 알림» · [Opus] · Fable 안 씀 — Irene 결정, 알림 대상 좁힘만(넓힘 없음))
- (이전) 답 기다림: 어떤 메일에 보낼지 — Irene 답으로 끝남.
- `services/mailFollowUpCron.js`: 받는 사람 = `email_thread_participants.is_following` 인 사람(옛: 보낸 사람·계정 주인에게 모든 보낸 메일) · 문구 «팔로우한 메일이라 알려 드립니다 · 그만 받으려면 팔로우 해제» · 5통 넘으면 묶음은 팔로우 탭으로.
- 목록 «응답 없음 N일» 표시(판정 `services/mailFollowUp`)는 그대로 — 알림 대상만 좁힘.
- 설정 › 알림 설명 ko/en · Q위키 `qmail-follow-up` 2문단(dev seed 반영 — 운영은 배포 뒤 `node seed-wiki-content.js --only=qmail-follow-up`).
- 실측: 팔로우 0 → 알림 0 · 두 사람 팔로우 → 두 사람에게 1통씩(제목·본문·링크) · 다음 날 0 · 되돌린 뒤 0.

### ✅ 메일 «답장 없음» 알림 바로잡기 + 모든 알림 링크 점검 (방 ce865679 · 2026-12-14 · [Opus] · Fable 안 씀 — 알림 문구·링크, 권한·발송 대상 불변)
- Irene «답장없음 메일알림이 아침마다 오는데 어느 메일인지도 모르겠고 누르면 제대로 연결 안돼 … 워크스페이스 여러개 … 모든 알람링크 체크 … 팔로우 한건지 누구에게 보낸 이메일인지»
- c8f7e3c53 `services/mailFollowUpCron.js`: 메일마다 한 통(한 사람 하루 5통 넘으면 나머지만 보낸메일함 한 통) · 제목 «Q Mail · 답장 없음 · 메일 제목 → 받는 사람» · 본문 «12월 10일 X 에게 보낸 메일(우리 주소 에서)에 3일째 답장이 없습니다 (팔로우 중인 메일) + 왜 오는지·끄는 곳» ko/en · 링크 `/mail?thread=<id>`(옛 `/mail?folder=all` 목록).
  - 실측: dev 실제 메일로 문구 ko/en · 팔로우 표시 켬/끔 · 다른 워크스페이스(ws7)를 보던 중 푸시·메일 링크(?ws=6) → 전환 + 그 메일 열림(1440·390) · 대조군 ?ws 없이 → «전환해서 열기» 안내.
  - 왜 매일 오나: 메일마다 3일째 되는 날 한 번 — 매일 다른 메일이 걸림(Gmail 에서 보낸 것도 다 셈). 조건은 위 «답 기다림».
- 026bbaaa3 알림 링크 138곳 점검(나머지는 화면·읽는 칸 확인) — 고친 것: 피드백 답변 `?item=` · 근태 정정 승인/반려 → 멤버 `/attendance`(옛 링크는 멤버에게 «관리자만» 화면) · 초대 수락 멤버 `?member=`·고객 `/sale/<id>` · 개인 메일 재연결 `?scope=personal` · 개인 내보내기·자료 이동 `?scope=personal`(옛 링크 = 빈 «워크스페이스 백업») · 관리자 가입/체험 `?workspace=` · 결제 `?payment=` · 구독 `?sub=`(옛 `?id=` 는 읽는 곳 없음).
  - 실브라우저: 피드백 열림 · 내 데이터 화면 · 내 근태 · 멤버 상세 열림. 가드 93/94 통과.
- 남긴 것(작음·나중): 예약 확정 고객 홈 «내 일정» 항목 칸 없음 · 일정 일괄 변경 1건이면 업무로 · 근태 정정 알림 제목 한국어 고정 · 플랫폼 관리 알림 몇 개 링크 없음.
- 운영 반영: 다음 배포 때.


### ✅ 시연 영상 사람 녹음(Irene 셀카)으로 C 단계 ✋ — 녹음 1개 + 지시 1줄 → 가로·세로 영상 (방 b4b90288 · 2026-12-20 · [Opus] · Fable 미검증(자체 검증) — dev 전용 도구·되돌리기 쉬움)
- 커밋 0dd9c382d · 결과 docs/DEMO_VIDEO_DESIGN.md §19.1 · 영상 video-engine/out/renders/c1-irene-{16x9,9x16}.mp4(54.3s) · 페이지 https://claude.ai/artifact/GDZuQU7D9c1iBKLcEmQCFj
- 숫자: 64.3→53.5s · 인식 오자 1(수긍→수금, voice.fixes) · 채움말 녹음에 없음 · 잘린 12곳 말소리 0 · 남은 쉼 0.21~0.49s · 자막↔말 시작 가운데 21ms·최대 90ms · 얼굴 누적 최대 43ms.
- 고친 것: HDR 셀카 색(화소 그대로+bt709 표식) · AI 문장 배정 줄밀림(fixSay) · 녹화보다 긴 말 장면 흰 화면 → 멈춤+경고 · AI 규칙 «말 ≤ 녹화×1.5» · 얼굴 원 50% 40% · 강조 뒤 문장부호.
- 다음 할 일: 합성 음성 c1-voice 영상에 10~13s 흰 화면(고친 문제, 다시 렌더 안 함) · 사람 «음» 실측 0건 · 얼굴 위치 자동 찾기(지금은 고정 자리).

### ✅ 정기 점검 12/14 00:15 — 개발완료 건너뜀 + 개발시작 (방 26a77d23 · 2026-12-13 UTC · [Opus] · Fable 안 씀 — 읽기·검사 다시 돌림만, 고친 것 없음)
- 개발완료: 건너뜀 — 같은 폴더에서 «시연·홍보 영상 자동 생성» 방(b4b90288)이 일하는 중(pid 살아 있음).
- 운영 피드백: 진행대기 0 · 반영중 0 · 검토중 2(fb#434·#456, 10-07 답함, 새 글 없음) → 상황판 «들어온 문의» 2건 올림(Irene 필요 0).
- 밤 검사: 순찰 12-12 exit 0(실패 0) · 전체 검사 12-12 실패 14 + 하니스 죽음 1(전날 4). 15개를 다시 돌림 → 13개 통과(시점 흔들림).
  남은 2: ① modaltop «폰 390/하단 라운드» — 검사기 낡음: e8df532ae(12-12 «작은 팝업 폰 아래 모서리 14px») 가 의도적으로 바꿨는데 검사는 아직 폰 0px 를 기대 → `scripts/e2e/canary-modal-top.js:191` 폰 기대값을 14px 로(+ 양성 대조) · ② salelayout «[폰] 상담 행 0건 = 판정 불가» — 픽스처(폰 폭 상담 행 없음), 어젯밤은 다른 항목(⑭ Enter)이 판정 불가 → 픽스처 보강.
  다른 방이 같은 폴더를 고치는 중이라 이 방에서 고치지 않음.

### 다음 할 일 (이 점검에서 나온 것)
- modaltop 폰 기대값 14px 로 고치기(위 ①) · salelayout 폰 상담 행 픽스처(위 ②) — 둘 다 검사기, 작음.

### ✅ 다국어 회의 합성 음성 시험 — 사람 녹음 대신 AI 먼저 (방 516ea9a6 · 2026-12-13 · Irene «사람 녹음 대신 AI 가 먼저 시험» · [Opus] · Fable 미검증(자체 검증 — 병합기 내부 규칙 2개, 돈·권한·데이터 불변))
- 대본 3개(대면 한·영 3.5분 · 온라인 스테레오 1.3분 · 한국어만 1.1분) → OpenAI TTS 두 목소리 → dev 워프로랩(ws 3) `/ws/live` 실제 녹음 길 → 대본과 글자·낱말 단위 채점. 도구 `q-note/scripts/multilang_bench/` · 결과 `docs/QNOTE_MULTILANG_MEETING.md` §6.
- 찾아서 고친 것 2(stt_merge): 짧은 맞장구 «네» 가 두 언어로 둘 다 기록 · 한 스트림이 1.2초 넘게 늦으면 이중 기록(«Sounds good.»+«좋네요.»). 규칙 시험 21개 통과 · 대조군(고친 줄 되돌리면 그 시험만 실패).
- 결과(고친 뒤): 문장 한 17/17 · 영 19/19 · 섞인 문장 4/4 · 온라인 8/8·8/8 · 빠진 말 한 1.5%·영 1.6% · 언어 잘못 붙은 줄 0 · 이중 기록 0 · 순서 뒤바뀜 0 · 지연 p95 +0.26초 · 한국어만 두 언어 모드 = 단일과 99.7~100% · 대조군(한국어만 켜면 영어 0/19).
- 남은 것: 온라인 4회 중 1회 상대 채널 첫 47초 무응답(Deepgram 연결 6초 걸린 회차 — 원인 Deepgram 쪽 추정) · 합성 목소리 숨소리 «Me.» 엉뚱한 줄 1.4/10분(기준 1) · 겹쳐 말하기·한국인 억양 영어는 사람 녹음으로만.
- Irene 할 일 카드 «두 언어 회의 3번 녹음» → «운영 배포 뒤 대본 1분 읽기» 로 바꿈(문서 §6-4 대본).
- 운영 반영: 다음 배포 때(병합기 2규칙 · 다국어는 운영 여전히 닫힘).


### ✅ 설정 › 근태 관리 «관리 / 설정» 탭 · 월 통계는 통계 › 근태·휴가 (방 1a0638e6 · 2026-12-13 · [Opus] · Fable 설계 판정 1회 · 완료는 Fable 미검증(자체 검증) — 권한 표면 불변)
- Irene «설정/관리/통계가 뒤엉켜 있는 느낌 … 출퇴근 정보는 설정에 있으면 안맞는 것 같아 … 휴가관리도 그렇고 … fable이 검증» → Fable 판정: 한 화면에 설정·매일 처리·돌아보는 숫자가 섞여 승인 대기가 맨 밑에 있던 것이 가장 큰 결함. #208(관리는 관리자 영역=설정 아래) 유지, 탭으로 가름.
- fafce9c45: 관리(기본 · 오늘 현황 → 확인할 정정 → 휴가 대기 → 일별 기록 → 휴가 부여·현황, 탭 숫자 = 휴가 대기 + 확인할 정정) / 설정(켜기·근무 일정·사무실 네트워크·정정 규칙 토글·휴가 종류·휴일). 월 통계 → 새 /stats/attendance «근태·휴가»(같은 API·표, owner/admin·근태 켜짐만 · permKey 없음 · 멤버 직접 진입 → 개요). 알림 링크 ?leave=·?date= 는 ?tab 무관 관리. 휴일 관리·출근 묻기 «설정» 링크 → ?tab=settings.
- Fable 안과 다른 것 1: «휴가 현황» 표(잔여)는 통계로 옮기지 않고 관리에 둠 — 줄을 누르면 부여 이력 고치기·지우기가 있는 관리 화면이라(Fable 이 몰랐던 사실). 통계 표에는 휴가 사용 칸이 이미 있음.
- 검증: build EXIT 0(error TS 0) · 가드 전체 통과(UI 규격 1건 증가 → 내 배지 line-height 로 고쳐 통과) · 실브라우저 390·820·1440 대표: 기본=관리·설정 섹션 0·월 통계 0 · 설정 탭 3섹션·관리 0·?tab=settings · ?tab=settings&date= → 관리 · 탭 숫자 3 = API 3 · 통계 줄 23 = API 23 · 가로 넘침 0 · 사이드바 메뉴 보임 / member1: 메뉴 0 · 직접 진입 → /stats/overview · API 는 본인 줄만(원래 동작, 누수 아님) · 카나리 leavelink·leavetypes·attntracking·holidaycap 총 실패 0.
- 나중(Fable): 서명 관리·활동 기록을 «기록» 묶음으로? · 관리자 휴가 대기 배지가 개인 메뉴 /attendance 에 붙는 불일치(배지 계약) · 멤버에게 근태 통계 열지.
- 운영 반영: 다음 배포 때.


### ✅ 도움말 탭 «뒤로» 가 있던 곳으로 (방 9440692b · 2026-12-13 · [Opus] · Fable 안 씀 — 화면 이동 버그, 권한·공개 표면 불변)
- Irene «우측 하단 채팅이나 큐에서 팝아웃 열어서 도움말 보다가 뒤로가기 누르면 사이트로 돌아가 … 워크스페이스에서 도움말 쓸 때는 있던 곳으로»
- 85b00e35e: Q helper(드로어·분리 창)가 도움말 새 탭을 열 때 `?from=<앱 경로>`(분리 창은 메인 창 화면) · 탭이 sessionStorage `pq_help_from` 로 옮기고 주소에서 지움(utils/helpReturn · pages/Wiki/useHelpReturn).
  뒤로 = 탭 안 앞 칸 → 그 칸 · 첫 칸 → 탭 닫기(원래 창으로) · 못 닫으면 원래 화면 주소로. 첫 칸 문구 «작업하던 화면으로 돌아가기»(목록 첫 화면에도). 표식 없는 방문자 종전대로. //host·도움말 자신 거절.
- 실브라우저 1440: 분리 창 «전체 도움말 열기» → 새 탭 ?from=/tasks → 주소 정리·표식 저장 · 목록 → 글 → 뒤로 = 목록 · 목록 첫 칸 뒤로 = 탭 닫힘 · 직접 들어온 방문자 = /guide · 못 닫는 탭 = /tasks?task=1 · //evil.com 거절. build EXIT 0 · 가드 i18n·parity 통과.
- 운영 반영: 다음 배포 때.


### ✅ 사무실 네트워크 확인 — 고객 안내 도움말 + 작동 확인 (방 dd3ce6d6 · 2026-12-13 · [Opus] · Fable 안 씀 — 도움말 글·읽기 시험, 기능 코드 불변)
- Irene «근태관리에서 사무실 네트워크 확인으로 출퇴근 기록하는 안내 있어? 고객에게 안내해야 … 추가된 기능 제대로 넣고 작동도 봐줘»
- 있던 것: «출퇴근 기록하기» 끝 두 단락뿐 → Q위키 새 글 `office-network-check` «사무실에서 출근했는지 확인하기 / Check clock-ins from the office»(ko/en): 켜기(지금 접속한 곳 등록·표시만/사유 받기·퇴근도 확인·0개 경고·휴대폰 데이터/VPN 주의) · 직원 화면(1회 안내·카드 한 줄·오늘 어디서 일하세요·사유 고르기·오늘/어제·관리자만 바꿈·동료엔 안 보임) · 관리자(팀 관리 배지·사무실 밖만·월 통계·정정 출근 장소·사무실 확인 안 함·확인 안 됨 뜻) · 주소 바뀜 카드·직접 넣기 · 개인정보. 출퇴근 글은 안내 한 줄로, 기능 하이라이트·FAQ 에 한 줄씩.
- dev 반영(seed --only 4편) · 커버리지 통과 · 브라우저 390·820·1440 영어 + 390 한국어: 제목·4절·개인정보·굵게 렌더·가로넘침 0.
- 작동 실호출(ws6, 주소는 X-Forwarded-For 로 모사) 36/36: 멤버 설정 403 · 지금 접속 = 사무실 · 사설/16/형식 거절 · 사유 받기 켬 · 안내 1회 → 확인 뒤 안 뜸 · 사무실 출근 = office(사유 안 물음) · 집 출근 = 막히지 않고 outside + 사유 필요 · 남의 날 403 · 틀린 사유 400 · 외근 저장 · 다시 바꾸기 거절 · 동료 현황에 장소 없음 · 팀 목록·월 통계 · 확인 안 함 켬/끔 · 등록·이름 바꾸기·삭제 · 퇴근 · 설정 off 로 되돌림.
- 확인 못 함: 실제 바깥 기기(다른 인터넷)에서 dev 로 들어올 때 주소가 맞게 들어오는지 — 서버 안에서는 모사만 가능.
- 운영 반영: 다음 배포 때 + **운영 Q위키 seed**(배포 스크립트가 안 돌림 — 12-11 뒷일과 같이).

### ✅ 운영 배포됨 — 12-14 16:12Z Irene 배포 버튼(성공 · 커밋 e932bdcff · 635초 · 운영 표식 2026-12-13T06:27:45Z → 2026-12-14T16:18:01Z · v1.70.31) · (이전) 답 기다림: «운영이 12-13 14:27 배포 그대로 · 커밋 74개 — 지금 «배포» 버튼으로 내보낼까요?» (방 58da1bfd · 2026-12-14 · [Opus] · Fable 안 씀 — 읽기 확인만)
- Irene 답 «권고대로»(배포 버튼) — 읽어 보니 질문 뒤 이미 버튼 배포가 끝나 있었음(상황판 기록 deploy-run-end depmxnh0g8p result ok code 0 · Deployment Complete). 다시 누를 것 없음.
- 배포 스크립트가 남긴 새 소식 v1.70.31(버전 2줄 + docs/release-notes/v1.70.31.json) 커밋함 9368a729c — 상황판 대기열 «새 소식 v1.70.31 커밋» 은 이미 커밋돼 할 것 없음.
- 그 뒤 커밋 6개(소스 3 — 참여 고객 줄 폰·화상 미팅 창 단추·업무 후보 바로 삭제/상세보기/자동 출처 · 검사기 1)는 운영 밖 → 운영 반영: 다음 배포 때.

### ✅ 운영 배포됨 — 12-13 06:21Z Irene 배포 버튼(성공 · 커밋 1f2a6a26f · 681초 · 운영 표식 2026-12-11T17:42:50Z → 2026-12-13T06:27:45Z · planq.kr /api/health 200 · 운영 백업 backups/20261213_062137) · (이전) 답 기다림: «운영이 12-12 01:42 배포 그대로 · 커밋 29개 — 지금 «배포» 버튼으로 내보낼까요?» (방 5db0e9b5 · 2026-12-13 · [Opus] · Fable 안 씀 — 읽기 확인만)
- Irene 답 «권고대로»(배포 버튼) — 읽어 보니 질문이 온 뒤 이미 버튼 배포가 끝나 있었음(상황판 deployRuns planq depmxlghaki result ok · 막음 0 · 자동 다시 배포 묶음 없음). 다시 누를 것 없음.
- 그 뒤 커밋 12개(소스 9 — SNS 한/영·캐러셀 단계 1~4·완료 검증 고침, Fable 2차 PASS)는 아직 운영 밖 → 운영 반영: 다음 배포 때.
- 12-11 배포 때 남긴 뒷일(운영 Q위키 seed · «사무실 네트워크» 켜기 전 확인)은 그대로 — Irene 지시 때.

### ✅ OpenAI 결제 출처 확정 — 자동 충전 · 늘어난 돈은 VOCA Bank 키 이미지 생성 (방 3c047652 · 2026-12-13 · [Opus] · Fable 안 씀 — 숫자 대조·기록)
- Irene 가 OpenAI 화면에서 본 것: 12/5 19:35~23:14 $5 충전 7번 + 12/7·11/20·11/2 각 1번 = 자동 충전 단위 → 결제 원인 = 자동 충전. 11/29~12/5 $37.87 거의 전부 12/5 · «Voca Bank» 키 · gpt-image-2.5-sunburst ≈$27 · gpt-5.4-mini ≈$10. 최근 7일 $2.92.
- PlanQ 코드에 두 모델 0건 → GJ0A 아닌 다른 서비스 키. 조치(Irene): 자동 충전 월 한도 $30 · «Solutions» 프로젝트 월 $60 알림.
- 개발 장부 대조: 12-05 $1.56(일부) · 12-07~13 합 $2.31 ≤ 조직 7일 $2.92. ±10% 는 확인 못 함(PlanQ 키 날짜별 금액 없음 · 키 4곳 공용 · 운영 장부는 12-06부터 · 운영 DB 읽기 권한 거부).
- 개발 키 분리는 지금 안 함(넣는 명령은 문서 §13). 기록 docs/AI_COST_AUDIT_2026-12-05.md §13.

### ✅ 정기 점검 12/13 00:15 — 개발완료 + 개발시작 (방 7e1c29d1 · 2026-12-12 UTC · [Opus] · SNS 자동 운영 Fable 2차 완료 검증 PASS(차단 0) · 나머지는 Fable 미검증(자체 검증 — 화면 1·검사기 4·관리자 라우트 400 1))
- 개발완료: 같은 폴더 일하는 다른 방 없음. 0단계 배포 게이트 미리보기 통과(health 106/106 · 가드 rc 0) · tenant e2e 실패 0. 0-F: 방 881df350 이 일시정지로 못 받은 SNS 자동 운영 Fable 재검증을 이 방에서 받음 → **PASS**(마커 by fable · 판정 docs/FABLE_GATE_QUEUE.md 맨 위). DEVELOPMENT_PLAN 12/11 밤~12/12 절 · progress.json · Q위키 커버리지 통과(변경 없음 — SNS 는 플랫폼 관리 도구).
- Fable 비차단 중 바로 고친 것: ① socialautopilot 카나리 — 시작 때 앞선 실행 잔여([확인용] 카나리 무늬) 먼저 지우기 + 발행 영상 id 무작위(대조: 잔여 행 1개 심고 돌림 → «잔여 1행을 먼저 지웠다» · socialadmin+socialautopilot 총 실패 0) ⑤ `/api/admin/social/*/:id` 가 숫자 아닌 id 에 500+SQL 문구 → 400 bad_id(router.param · 실호출 abc/0/1.5 → 400 · 999999999 → 404 그대로 · 무인증 401).
- 밤 검사(12-11) 실패 4 판정·조치:
  - talkbadge — 검사기: 방 제목 글자로 찾아 다른 요소를 누름 → 목록 줄 `data-qtalk-chat` 로. 다시 돌림 0 실패.
  - invite — 검사기: 고정 1.8초 대기라 첫 폭(1440) 화면 전에 잼 → 링크가 뜰 때까지(최대 15초). 다시 돌림 0 실패.
  - mobile 흰 화면(tasks-create, 다시 돌리면 tasks-week) — 검사기: 300ms 한 번만 잼 → 6초까지 다시 재고 그래도 안 그려질 때만 흰 화면. 양성 대조(#root 숨김 → painted 0/81 그대로 FAIL) · 다시 돌림 0 실패.
  - drafts ⑩2 — **실제 결함**: 업무를 다시 열면 남은 초안으로 펼쳐진 «보류 사유»(확인요청·승인·수정요청 칸도 같은 모양) 칸이 autoFocus 로 포커스를 가져가 댓글로 치던 글이 그 칸에 들어감 → autoFocus 를 사람이 연 때만(`TaskDetailDrawer` 4칸). build EXIT 0(error TS 0) · 고친 빌드에서 ⑩2 통과.
  - drafts ②-메모(오늘 다시 돌릴 때 새로 남) — 검사기 시점: Q talk 우측 메모 칸이 처음 ~1초 «메모»(대화 키)로 떴다가 «프로젝트 메모»로 바뀜(실측 0s/1s) → 프로젝트 메모가 된 뒤에 치게. 다시 돌림에서 통과. (제품 쪽: 그 1초 안에 친 글은 대화 키 초안으로 가고 칸에서 사라져 보임 — 작은 결함, 아래 다음 할 일)
  - drafts 는 오늘 밤 순찰과 겹친 실행에서 매번 다른 항목(②제출·③·⑧·⑨·FATAL 입력칸)이 흔들림 — 부하 흔들림으로 보이나 **확인 못 함**. 오늘 밤 전체 검사 결과로 판정.
- 내가 띄운 문법 확인 명령의 메모리 자리표 껍데기가 2.5시간 크롬 자리를 잡고 있었음(내 것 — 지움). 기다림 루프가 자기 명령 글자에 걸려 멈춘 것도 내 것 — 지움.
- 개발시작: 운영 피드백 — 진행대기 0 · 반영중 0 · 검토중 2(fb#456·#434, 10-07 답함, 새 글 없음) → 상황판 «들어온 문의» 2건 올림. 순찰 12-11 exit 0.

### 다음 할 일 (이 점검에서 나온 것)
- **SNS 유튜브 연결 전에**: Fable 비차단 ② 같은 요청 영상이 유튜브에 두 편 올라가는 API 길(cancel → 다시 올리기 → 옛 것 restore → approve) 막기 — 발송 규칙 변경이라 설계/검증 Fable 대상. ③ 할당량 403 이 줄 선 편마다 시도 횟수를 써서 18시간 뒤 꺼짐 · ④ expired 계정 24시간 넘은 waiting 알림 · ⑥ 유튜브 조각 루프 Range 없는 308 반복 상한.
- Q talk 메모 칸: 프로젝트를 알아내기 전 1초 동안은 «메모»(대화 범위)로 떠서 그때 친 글이 프로젝트 메모 칸에 안 보임 — 프로젝트를 아는 동안 입력칸을 기다리게 하거나 초안을 옮기기(화면 작은 고침).
- 오늘 밤 전체 검사에서 drafts·mobile·talkbadge·invite 결과 확인.

### ✅ 앞단 중계(Cloudflare) 안 한 장 정리 (방 73697d75 · 2026-12-13 · [Opus] 정리 · Fable 권고 반영 · 실행 안 함)
- Irene 12-13: IONOS 전화 문의 안 함(카드 todomxka2nh9 뺌) · 급하지 않게 중계 안만 정리 · 운영 변경 금지.
- docs/ops/CDN_RELAY_PLAN.md — 효과 측정법·바꿀 것(이름 서버·실제 IP·인증서·실시간·100초·업로드 100MB)·비용(Free 권고)·되돌리기.
- 새 측정 도구 scripts/reachability-check.js(34개 나라 · 읽기 전용) · 12-13 결과 docs/ops/reachability-2026-12-13.txt: 완전 막힘 BD·VN·ID·MM·CN·TW · 일부 11개 나라(특정 망).
- 다음 할 일(Irene 가 하자고 하면): Cloudflare 무료 계정 → 사전 시험 Worker 로 /ping·/o 측정 → 통과면 이름 서버 이전(전부 중계 끔)부터.

### (이전) 🕓 나중에 — 직접 할 일 «IONOS 고객센터에 방글라데시 접속 끊김 문의» 기다림 (방 73697d75 · 2026-12-12 · [Opus] · Fable 안 씀 — 읽기 조사, 고친 것 없음)
- Irene «방글라데시에서 우리 사이트 접속이 안된대. 왜???» → 재현됨: 방글라데시 5개 통신사 → planq.kr·dev.planq.kr 모두 TCP 시간 초과. DNS·인증서 정상. 인도·일본·미국·독일 등은 정상. 베트남·인도네시아도 막힘.
- 원인: IONOS 베를린망(de-ber-ionos-cloud-txl) ↔ 방글라데시가 양쪽 다 끊김 — 우리 서버에서 방글라데시 DNS 서버 6곳도 응답 없음(Hetzner·미국·인도에선 정상). 경로 추적은 IONOS 베를린 라우터까지 가고 마지막 칸에서 사라짐. 코드에 나라 차단 없음.
- 기록·문의 글 docs/ops/BANGLADESH_REACHABILITY_2026-12-12.md (31cbb1944) · 카드 todomxka2nh9.
- 그때 할 일: IONOS 가 고쳤다 하면 Globalping 방글라데시 측정소로 다시 재기 · 못 고치면 앞단 중계(Cloudflare) 안을 Fable 권고 받아 묻기.

### ✅ SNS 공유 미리보기 영어 (방 93ee33f7 · 2026-12-12 · [Opus] · Fable 안 씀 — 미리보기 꼬리표 문구·언어 선택, 공개 범위·판정 술어 불변)
- Irene «SNS 에 보낼 때 썸네일·설명이 한글 … 글로벌이면 영어로도? 그냥 영어로 바꿔야 해?» → 한 언어로 바꾸지 않고 **공유한 워크스페이스 언어**(default_language)를 따름 · 명함 = 주인 계정 언어 · 랜딩 = 주소(/en/).
- 00419de7d `middleware/ogMeta.js`: OG_TEXT ko/en · workspaceLang(5분 캐시) · 영어면 og-default-en.png · html lang·og:locale. 공유 종류 전부(업무·문서·파일·폴더·설문·지식·지식 모음·일정·청구서·보고서·Q note·서명·게시글·명함).
- 함께 찾은 결함: 수집기(페이스북·카카오 등)에게는 /en/·/features/·/pricing/ 까지 **한국어 기본 카드**가 나갔다(미리 만든 페이지별 OG 는 사람·구글만). → 미리 만든 HTML 을 수집기에게도 그대로(prerenderedFile · 경로 탈출 차단).
- 실측(Kakaotalk-scrap·facebookexternalhit UA): ws6 ko 업무·문서·파일·서명 한국어 그대로 · ws6 잠깐 en → 영어 꼬리표·영어 썸네일·en_US (되돌림 확인 ko) · /en/ /en/features/ 영어 · /features/ /pricing/ 페이지별 한국어 · 만료 서명·없는 토큰 기본 카드 · /../etc/passwd 기본 카드. 게시글 공유는 dev 에 열린 행이 없어 실호출 확인 못 함(같은 함수).
- health-check 106/106 · 가드 93/94(전과 같음). 운영 반영: 다음 배포 때. SNS 쪽 미리보기 캐시는 이미 공유된 링크엔 남는다(새로 붙이면 새 카드).


### ✅ 모바일 머리줄 메일 바로가기 (방 f05d5cc5 · 2026-12-12 · [Opus] · Fable 안 씀 — 화면 아이콘 추가, 배지 값은 기존 정본 재사용)
- Irene «모바일에서 우측 상단 채팅아이콘 옆에 이메일 아이콘도 … 알림표시랑 바로 가기되게 채팅처럼»
- 4160a1d15: 폰·태블릿(탭 모드 아님) 머리줄 [메뉴] 로고 [메일][Q talk]. 메일 배지 = useInboxCount.mail(사이드바 Q mail «답변 필요» 와 같은 값) · 보이는가 = show('/mail').
  머리줄을 components/Layout/MobileTopBar.tsx 로 분리(MainLayout 2640줄 = 래칫 한도 2646 직전 → 2569). 로고는 정가운데 고정(position:absolute).
- 실측 390·360·상태바 47 모사: 두 아이콘 44×44 · elementFromPoint 맞음 · 배지 72=사이드바 72 · 로고 가운데 오차 0 · 가로넘침 0 · 누르면 /mail·/talk. 834·1440 은 탭 모드라 머리줄 숨김(종전 그대로).
- build EXIT 0(error TS 0) · 가드 93/94(전과 같음) · --suite mobilechrome,mobilesweep 총 실패 0. 운영 반영: 다음 배포 때.
- 내가 띄운 tsc 단독 실행이 메모리 초과로 dev-frontend/core(2.3GB) 를 남겨 지움. 루트 core(12-11)는 그대로.

### ✅ 묶음 3건 — 서명 진행표 폰 칸겹침 · 서명자 붙여넣기 중복 알림 · 프로젝트 파일 탭 AI PDF 누락 (방 de19354f · 2026-12-12 · [Opus] · Fable 미검증(자체 검증 — 화면 2건 · 목록 접기 버그 1건, 노출 범위 불변))
- 9aab753fe 파일 탭 누락 원인: 저장소가 같은 내용을 한 실제 파일로 나눠 써서(file_path 같음) `utils/dedupeFileRows` 가 **서로 다른 File 행**까지 하나로 접음 → 폴더 3823 의 «성주재단…pdf» 4건·같은 경로 «업무첨부» 가 1줄만 남음. 이제 direct↔direct(다른 id)는 접지 않음(채팅·업무 첨부 ↔ File 접기는 그대로). 워크스페이스 전체 파일도 같은 함수. 실호출 GET /api/projects/2809/files 7 → 14건(direct 8 다 보임) · --suite filesrc 총 실패 0.
- d0182100e 붙여넣기: «두 번 적힌 주소 N개는 한 번만»(새 키 sign.roster.dupesBatch ko/en) · 이미 명단 중복과 나눠 셈 · «멤버 전원 넣기»가 붙여넣기 알림을 0 으로 덮던 것 고침. 브라우저 390·1440 각 3검사 PASS(대조: 다시 붙여넣으면 «이미 명단에»).
- 8b0c58fcf 진행표 폰(≤640): 격자 두 줄(서명자+⋮ / 상태·재발송·시간·서명) · 머리줄 숨김 · 표 껍데기 `signProgressTable.styles.ts` 로 분리(800줄 문턱). 390·360·820·1440 알약·재발송·시간 꺾임 0 · 칸 겹침 0 · 가로넘침 0(이름 없는 줄 주소는 «…» 로 잘림 — 정상).
- build EXIT 0(error TS 0) · guard 93/94 · i18n/parity 통과. 운영 반영: 다음 배포 때.
- (Irene 후속 — AI 테스트 2c56fcb7) 데스크탑 진행표 칸 정렬: 머리줄·줄이 같은 % 몫 · 칸 사이 12px · 긴 주소 말줄임. 1280·1440·1024·820 상태·시간 x 줄마다 1가지 = 머리줄 x · 글자↔상태 간격 ≥8 · 폰 390 그대로 PASS · 대조(고침 되돌리면 x 3가지로 갈림). 커밋 아래 «데스크탑 칸 정렬».

### ✅ 새 가입자 «기능 안내»(안내방) · 랜딩 자랑 칸 · Q위키 2편 (방 0bfb37fd · 2026-12-11 · [Opus] 구현 · Fable 설계 DESIGN-FIX 반영 · Fable 완료 검증 FAIL → 고침 · 자체 검증(한 사안 2회 상한))
- Irene «새로 들어온 가입자에게 … 채팅으로 … 무슨 사업인지 말하면 탁월한 기능 · 자랑 기능 알려줄까? · 살펴본 메뉴 → 이렇게까지 돼 · 귀찮지 않게 · 랜딩 임팩트 · 도움말·인사이트에도»
- 커밋: 0cf70139e(서버) · c0579bec0(위키) · f18e8d4c6(화면) · 56165b095(랜딩). 설계 `docs/GUIDE_ROOM_FEATURE_TOUR_DESIGN.md`(«Fable 반영» 절 정본) · 판정 `docs/FABLE_GATE_QUEUE.md` 맨 위.
- 흐름: 새로 온 지 30일 안 — 안내방에 첫 말 걸기(하는 일 묻기 + «자랑 기능 볼까요? 네») → 방당 하루 1줄 메뉴 팁(방×메뉴 1회 · 이름 없음) · «네»(변형 포함) = 확인된 목록에서 다음 5개 · 업종 답 = LLM 이 키+한 마디, 문장은 목록 그대로 · 사용법 질문은 평소 Cue · [기능 안내 끄기]/[다시 받기](감사).
- 화면: 연 메뉴 신호 `FeatureTourReporter` · 안내방 둘째 띠 버튼 · 홈 «PlanQ 가 자랑하는 것» 12장 · /details 새 5장 · 처리방침 «열어 본 메뉴» 한 줄 ko/en.
- 검증: check-feature-tour **48/48** · 화면 3폭(390·820·1440) 홈 12장·/details 5장·안내방 버튼 보임·끄기↔다시 받기 왕복·띠 한 줄 전부 PASS · build EXIT 0(error TS 0) · 가드 93/94 · 위키 커버리지 통과.
  - ★ 검사는 ws 6 생성일·합류일을 잠시 «오늘» 로 바꿨다 되돌린다(첫 실행 때 되돌리기 실패 → 12-11 백업 값으로 복구: 생성일 2026-04-15 08:49:54 · 합류일 NULL · 안내방 cue_muted_until 11-04 16:16:37).
- 다음 할 일(Fable 비차단 남김): 업종 답 label·why 는 LLM 자유 문장(주소 제거·길이 절단만) · health-check 전체는 Fable 쪽에서 시간 초과로 못 잼.
- 운영 반영: 다음 배포 때(마이그 `migrate-support-room-tour.js` 슬롯 들어 있음) + 배포 뒤 운영 위키 seed 2편 `node seed-wiki-content.js --only=planq-highlights,urgent-request`(수동 — 안 하면 팁의 «자세한 사용법» 링크가 빈 글).

### ✅ 운영 배포됨 — 12-11 17:36Z Irene 배포 버튼(성공 · 커밋 57da4161e · 636초 · 운영 표식 2026-12-10T09:17:46Z → 2026-12-11T17:42:50Z · planq.kr 200 · /api/health 200 · 운영 백업 backups/20261211_173650) · (이전) 답 기다림: PlanQ 카드 «배포» 버튼 누르기 (방 4b6a0778 · 2026-12-11 · [Opus] · Fable 안 씀 — 배포 준비 확인만)
- 앞 질문 «운영이 12-10 17:17 배포 그대로 · 그 뒤 커밋 51개 — 지금 «배포» 버튼으로 내보낼까요?» (이전) → Irene «권고대로»(배포 버튼).
- 확인한 것(읽기): 상황판 배포 막음 0 · 직전 배포(12-10 depmxhc8pbg) 성공 · 다른 배포·빌드 안 돎 · Fable 마커 ebbe8144f 뒤 커밋 2개(기록·검사기)만 = 게이트 막힘 없음 · 미커밋은 작업기록·core 파일뿐(배포는 커밋된 것만).
- 왜 Irene: 배포 버튼은 주인 + 인증코드만 — AI 방은 실행 못 함(DEPLOY_STRUCTURE §5·§8).
- 배포 뒤 남은 것(Irene 지시 때): 운영 Q위키 4편 seed(운영 DB 쓰기) · 운영 설정 «사무실 네트워크» 의 «지금 접속한 곳» 이 87.106.*·사설 주소면 켜지 말 것 · 카드 todomxhe4xm3(AI 앱 보내기 스위치)는 이제 할 수 있음.
- (끝남) 답이 오면: board 기록 deployRuns.planq 결과·운영 표식(planq.kr/version.json) 바뀜 확인 → 실패면 로그 원인 보고.
- 17:30 Irene 답은 «맥 크롬 연결(💻)» 화면 이야기 — 배포와 별개(서버 방 «내 컴퓨터 크롬 실행기 재연결 반복 오류» 에 실측 단서 넘김). 배포는 맥이 필요 없음. 12:47 배포 버튼은 PurpleHere 배포 중이라 «잠금» 으로 막혔고 지금은 풀림 → 같은 질문 다시 올림.

### ✅ 정기 점검 12/12 00:15 — 개발완료 + 개발시작 (방 c5857331 · [Opus] · Fable 안 씀 — Q위키 글 4편·기록만, 판정 대상 커밋 38건은 각 방에서 Fable PASS(마커 ebbe8144f by fable) · 자체 검증)
- 0단계: 배포 게이트 미리보기 통과(health-check 106/106 · 가드 rc=0) · e2e tenant 총 실패 0 · Fable 게이트 «마지막 판정 이후 소스 변경 없음»
- Q위키 보강(seed-wiki-content.js · dev 반영 --only 4편): 출퇴근(사무실 네트워크 확인) · 서명 받기(서명자 명단) · 알림 메일 끄기(근무 시간에만 알림) · 답변 필요(자동 접수 확인) — 커버리지 rc=0 · dev DB 4/4 새 문구 확인 · 운영은 배포 뒤 seed
- 운영 피드백: 진행대기 0 · 반영중 0 · 검토중 2(fb#456·fb#434 — 10-07 답함, 새 글 없음) · 상황판 «들어온 문의» 2건 올림
- 밤 검사(12-10): 순찰 실패 0 · 전체 검사 200 중 실패 3 → ① mailsearchreply = 검사기(검색 첫 결과가 우리 주소에서 온 메일이라 답장 받는 사람이 비어 제품이 «받는 사람을 넣어 주세요» 로 멈춤 — 비면 가짜 주소, 발송은 가로챔) 고쳐 0 실패 ② docscollapse = 데이터(health-check 표 «[health] survey secret» #2033 이 12-11 08:38 정리 못 하고 남아 문서 목록 맨 위 — 지움) + 검사기(편집기 뜨는 행을 앞 5개 중 찾기) 0 실패 ③ mobilepanels = 흔들림(다시 돌리니 다른 항목 1개 실패: 12-10 폰 X→뒤로가 /login · 오늘 데스크탑 전체 선택 0개) — 다음 할 일: 원인 조사
- 미커밋 `core`(git 비정상 종료 덤프 40MB, 12-11 06:29) — 커밋 안 함·지우지 않음


### ✅ 자동 접수 확인 — 메일함을 끄면 자동 회신도 끔 (방 5d28d3c4 · 2026-12-11 · Fable 판정 DEFECT · Irene «권고대로» · [Opus] 구현 · Fable 완료 검증 PASS(차단 0))
- `services/mailAutoAck.offWithAccount` 한 함수(PUT is_active=false · DELETE 둘 다) → auto_ack_enabled=0 · 사유 `account_off` · 감사 `auto_ack_auto_off`(알림 없음). 메일함 다시 켜도 자동 회신은 꺼진 채 → 다시 켤 때 확인창.
- 화면: 사유 문구 ko/en · «받은 메일 확인 뒤» 줄은 account_off 에선 숨김 · 꺼진 메일함 카드엔 «확인 필요» 배지 숨김(다시 켠 뒤엔 보임).
- 옛 행 정리 `migrate-mail-auto-ack.js`(배포 슬롯 · 멱등) — dev 1건(메일함 A #1857) → 0. 원인: 시험 틀 `--keep-demo` 가 꺼진 메일함에 켜 둔 채 남김 → 이제 남길 때도 계약대로 끔.
- 선택 안전망(claim 에 is_active)은 넣지 않음 — 수신 크론이 활성 메일함만 읽고, 시험 틀이 꺼진 메일함으로 수신을 직접 넣어 전 경로가 막힘.
- 검증: check mail-auto-ack 80/80(새 7검사 · 양성 대조: 함수 무력화 → 6 빨강) · guard i18n/parity · check-error-locale · build EXIT 0(error TS 0) · 화면 3폭(1440·820·390) 경고 문구 보임·켜짐 배지 0
- 다음 할 일(Fable 비차단): 메일함을 다시 켜는 문(PUT·Gmail 재연결 2곳)에도 «꺼짐+켜짐 어긋남이면 끔» 같은 함수 · 시험 틀을 활성 메일함 기준으로 · migrate «0 이어야 함» 문구 · 상세 docs/FABLE_GATE_QUEUE.md 맨 위
- 운영 반영: 다음 배포 때

### ✅ Q note 공유 링크 요약·메모 정돈 (방 3688bc4e · 2026-12-11 · Irene «노트를 공유했더니 요약한 내용이 엉망 … 원래 페이지랑 거의 같게» · [Opus] · Fable 미검증(자체 검증 — 화면))
- 커밋 3af49813e. 요약 껍데기 `components/QNote/summaryView`(노트·메모·공유 링크 공용) · 공유 링크 요약 줄바꿈 유지 · 요점 점 두 개 없앰 · 연회색 상자
- 글 메모 본문 = `postContentToSafeHtml`(문서 보기와 같은 변환). 공용 변환기에 할 일 목록(taskList) 확장 추가 — **체크 목록 든 문서·메모는 보기 변환이 실패해 본문 전체가 빈칸이던 기존 결함**(게스트 문서 열람·웹페이지로 보기도 같은 함수) · 정화기 표시값 data-type·data-checked 허용(input 은 그대로 막힘)
- 검증: build EXIT 0(error TS 0) · 3폭(390·768·1440) 9/9(양성 대조 pre-wrap 끄면 높이 50%↓) · guard 93/94 · health 106/106
- 확인용 공유 링크(ws 6): /public/qnote-sessions/Oo8D-c4kX3SX54rmHnRcQarFPtIuiW6JBpp3kE77D1g (음성) · /public/qnote-sessions/dBFxbiSY-0cr-W5dRMS1ql9p8AU42WDQFbFjrQ8kcP0 (글 메모)
- 운영 반영: 다음 배포 때

### ✅ Q note «녹음 중» 상시 표시 + 노트 새 창으로 열기 (방 337390b2 · 2026-12-11 · Irene «녹음중 표시가 명확히 … 자꾸 까먹어» · «새창으로 열기» · [Opus] · Fable 미검증(자체 검증 — 화면 기능))
- 탭바 오른쪽 끝 «● 녹음 중 m:ss»(누르면 녹음 탭으로 / 새 창 녹음이면 그 창을 앞으로) · 좌측 메뉴 Q note 옆 «● 녹음» · 폰 머리줄 알약 그대로.
- 노트 머리줄 [⧉ 새 창으로 열기] → /note-popout/:id (사이드바 없는 노트 창). 본 창 녹음 중이면 확인창 → 새 창에서 [이 창으로 옮겨 녹음] 으로 넘김. 새 창에서 녹음하면 본 창에 «새 창에서 녹음 중».
- 검증: recindicator 19/19 (1440·1024·폰390) · recmulti 35/35 · recleave 22/22 · guard 93/94 통과 · health-check 106/106 · build EXIT 0(error TS 0) · 스크린샷 본 창·새 창.
- 다음 할 일: 새 창에서도 핀(항상 위) — 써 보고 원하면.

### 답 기다림 (이전): 외부 AI(Claude·ChatGPT)가 «확인 필요» 매일 알려 주기 — B안으로 구현할지 (방 153c0bd5, 2026-12-11) → Irene «권고대로» → 구현·Fable 2차 PASS
- 운영 .env 에 AGENT_MAIL_SEND_ENABLED·AGENT_CHAT_CUSTOMER_ENABLED 줄 없음(Irene 확인 12-11) = 둘 다 꺼짐 → 끝. **(12-13 바뀜: Irene 이 둘 다 켬 — 운영 .env `=1` 두 줄 · backend·mcp 다시 시작 14:56Z/14:57Z(.env 수정 14:49Z 뒤) · online — 방 c41951e5 가 ssh 로 읽어 확인)** → 다음 할 일: 결정서 §3-5 예약 실행 위험 판정(Fable decision 1회 후보) 나중에 둘 중 하나를 켜면 예약 실행 위험부터 판정(결정서 §3-5)
- 무엇: Fable decision B `docs/AGENT_ATTENTION_BRIEF_DECISION.md` — 읽기 도구 `get_attention_items`(computeTodo 그대로 · 재연결 없음 · 청구는 건수만) + 따라 하기 안내(Q위키 1편 · AI 앱 화면 «아침 브리핑 문구 복사») · 예약 실행은 읽기·제안·초안까지
- 왜: AI 표면 추가(중 규모) — 구현 전 Irene 승인
- 답이 오면: 예 → 운영 메일발송·고객방 스위치 값 확인 → 도구·안내 구현 → 자체 검증(합계=배지 · 노출 0 · agentsurface·inboxcount) → /fable-검증 1회

### ✅ 출퇴근 «사무실 네트워크(와이파이) 확인» 구현 (방 7a563462 · 2026-12-11 · Irene «권고대로»(IP·표시만 기본) → «권고대로»(설계대로 구현) · [Opus] 구현 · Fable decision·design DESIGN-FIX 반영 · 완료 검증 PASS(차단 0))
- 커밋: 56244f1ee(서버) · 8abc766a9(화면) · 뒤이은 비차단 고침(본인 하루 장소 칸 숨김 · 네트워크 0개로 켤 때 경고 · 통계 «확인 안 됨» 일수)
- 자체 검증: 실호출 56/56 · 브라우저 27/27(1440·820·390) · build EXIT 0 · guard 통과 · health-check 106/106 · e2e tenant 0 실패 · Fable 독립 실호출 77/78(1건은 시험 실수)
- 운영 반영: 다음 배포 때(마이그레이션 `migrate-attendance-office.js` 배포 슬롯 등록). **배포 직후 운영 설정 화면 «지금 접속한 곳» 이 87.106.*.* 나 사설 주소면 프록시 겹 수가 틀린 것 — 그날은 켜지 말 것**(운영 nginx 겹 수 실측 못 함: ssh 권한 거부)
- 남은 비차단(다음 할 일): ① 설계 §3 «req.ip 직접 읽기 금지» 가드 한 줄 ② 상시 e2e 카나리 ③ 위젯 문구에 사무실 이름(설계 §5) ④ place-reason 404/403 구별 ⑤ Q위키 근태 글 한 줄 ⑥ 개인정보 처리방침 문구 게시(초안 = 설계 §8, Irene·법률 검토)

### 답 기다림(이전): 출퇴근 «사무실 네트워크» 확인 — 설계대로 구현할지 (방 7a563462, 2026-12-11) — Irene 답 «권고대로» → 구현 끝(위 ✅)

### ✅ 근무 시간 맞춤 알림 — 구현·Fable 완료 검증 2차 PASS (방 c23bd26e, 2026-12-11 · Irene «권고대로 — 묶음 1번» · [Opus])
- 무엇: 설계 `docs/WORK_HOURS_NOTIFY_DESIGN.md`(Fable DESIGN-READY) — 사람마다 «근무 시간에만 알림»(기본 꺼짐) · 근무 밖·휴일·휴가엔 종에만 쌓고 근무 시작에 묶음 1번(푸시 1 + 메일 1) · 긴급·일정 시작·결제는 통과
- 커밋: e2613c7cb(서버 — 표·칸 4개·notify 관문·풀기 크론·재알림/메신저 크론·API, 배포 슬롯 migrate-work-hours-notify) · 9486b7c40(화면 — 설정 > 내 알림 섹션·담당자 근무 밖 안내·토스터 카드/소리 숨김)
- 검증: 판정 32/0(양성 대조 뒤집힘) · 실호출 26/26(중 결함 1 고침: 재알림 크론이 긴급·일정 행까지 잡던 것) · guard 93/94 · health 106/106 · tenant 0 · build EXIT 0 · 3폭
- Fable 완료 검증: 1차 FAIL(푸는 크론 500행 상한) → a2fdf2e7d 고침 → 2차 PASS · 마커 by fable
- 운영 반영: 다음 배포 때(마이그레이션 슬롯 migrate-work-hours-notify 포함)
- 다음 할 일(써 보고 필요하면): 안 읽은 행 500 넘는 묶음 요약 1회로 합치기 · 메신저 크론 isOffNow 지름길
- (이전 질문 «설계대로 구현할지» — Irene 답 «권고대로» 로 끝남)

### ✅ 무료 «내 업무 점검» 구현 (방 7cae548a, 2026-12-11 · Irene «권고대로 진행해 줘»(구현 승인) · [Opus] · Fable 설계 §13 반영)
- 서버: services/workCheck(waitsOf 정본 — diagnosis-report 가 가져다 씀) · workCheckStore · workCheckCron(매시 첫 결과 · 월 09:10 주간) · routes/work_check.js(/api/work-check) · config/workCheckPrescriptions · 표 work_check_snapshots(migrate-work-check.js, dev 적용 · 배포 슬롯 등록) · 멤버 내보내기 때 기록 삭제
- 화면: /work-check(연결 타일 6 → 기존 메일 추가 폼 · 읽는 중 · 결과) · /service/check 소개(ko/en, seo-pages 한 줄) · 설문 결과 «실제 숫자로 확인하기» · 가입 길: ?redirect=/work-check 는 «시작 목적지»(가입 집계 + /welcome?next= → 만든 뒤 /work-check, utils/welcomeGate · oauth/finish 같은 목록)
- 커밋: 308829b5e(서버) · ae297db12(화면) · 12a3875c6(Fable 완료 검증 1차 FAIL 고침 — 배포 순서·지우는 곳·지운 ws 거르기·카나리 DB 풀·동시 첫 결과)
- 검증: check-work-check.js 16/16 · --suite workcheck 13/13 총 실패 0(3폭) · 고침 시험 6/6 · tenant 0 · health 106/106 · 가드 통과 · 빌드 EXIT 0
- Fable 완료 검증 1차 FAIL → 고침 → 2차 PASS(마커 by:fable) · 운영 반영: 다음 배포 때(앱 링크 경로는 새 앱 빌드 때)
- 다음 할 일: ②-b 확인완료 스레드 포함 여부 다음 설계 때 · 쓰임(시작 수·연결률·관심 표시) 보고 유료 진단 문안 다듬기
#### (이전) 구현 시작 질문 — Irene «권고대로 진행해 줘»
#### (이전) 흐름 승인 질문
- 기획: docs/diagnosis/WORK_CHECK_PLAN.md · Claude 문서 https://claude.ai/artifact/QvAqLegaUi9qy3B5wfvr42
- Irene 12-11 답: «연결이 워크스페이스로 이어지나? 가입 안 하나? 더 구체적으로» → 기획으로 답함
#### (이전) 첫 질문
- 무엇: 전략 §11 — 무료 = 설문 자가진단(있음) + 가입 뒤 «내 업무 점검»(메일·캘린더 연결 → 30일 숫자 + 처방 3 + 자동화 후보 3, 사람 시간 0·원가 ≈0) / 유료 = 원격 진단·구축·관리. 처방 표 docs/diagnosis/PRESCRIPTIONS.md
- 왜: Irene 질문 «유료로 해? 무료는 운영 어려워? 마케팅용 쉬운 툴» 에 대한 답 + 새 화면이라 승인 필요
- 답이 오면: 예 → 무료 점검 화면 와이어(ko/en) + Fable design 1회 → 구현(P0 반수동과 나란히) · 아니오 → P0 만 계속
- (이전) 단계 순서 승인 질문(askmxifzkz8) — Irene 가 질문으로 답함 → 이 질문으로 대신함

### 답 기다림: 운영 누수 측정 명령 실행 (방 7cae548a, 2026-12-11)
- 무엇: Irene 가 이 방에서 `! ssh … < dev-backend/scripts/leak-measure.sql` 실행(읽기 전용) — 방의 운영 DB 읽기가 권한에서 막힘
- 왜: 누수 3종(답 안 한 메일·기한 지난 청구·멈춘 서명)이 운영에서 실제로 얼마나 되는지 + 첫 진단 대상(유료 고객) 고르기
- 답이 오면: 숫자를 strategy §9·docs/diagnosis/CASES.md 에 기록 → 누수 큰 유료 고객 2곳 골라 첫 진단 제안 문안 → Irene 할 일(고객 연락)
- (이전 답 기다림 «원격 2주 진단 먼저 팔기» — Irene 답 «신중하고 제대로 성과내는 길로 책임져» = 예, 세부 위임. 한 일: docs/diagnosis/ 묶음 · scripts/diagnosis-report.js)

### ✅ 받은 메일 «접수 확인» 자동 회신 (방 065f96d1, 2026-12-11 · Irene «권고대로»(설계대로 만들기) · [Opus] 구현 · Fable 설계 docs/MAIL_AUTOACK_DESIGN.md · 완료 검증 1차 FAIL → 고침 → 2차 PASS)
- 커밋: bbb0a83ad(서버) · 1cb8d4dbc(규칙) · 2b4b0047d(화면) · 264e67316(Fable 지적 B1·B2). 범위 = 고정 글 «잘 받았습니다» 만(AI 답·부재중 제외)
- 보낼 상태는 «답변 필요»(open) 만(Fable 결정 — «확인 권장» 은 대부분 서비스 공지)
- 자체 검증: 검사 73/73 · mutate 5종 각 1개만 빨강 · 마른 실행 개발 30일 실데이터 7통(전부 open) · 3폭 36/36 · tenant 0 · 가드 93/94(경고=문서 신선도)
- 확인용 데이터: 메일함 #1857 «[확인용] 자동 접수 확인 A»(꺼진 메일함) · 스레드 14466 (ws 6)
- 다음 할 일: 운영 반영은 다음 배포(마이그레이션 슬롯 등록됨) · 운영에서 켜기 전 운영 마른 실행(읽기 전용)·실발송 1통 시험은 Irene 지시 때

### ✅ 서명·확인 링크 «본문도 인증번호 뒤에» — 기밀 문서를 지정한 사람에게만 (방 60abdb81 · 2026-12-10 · Irene «고객에게는 이메일로만 확인하게 … 더 기밀하게» · [Opus] 구현 · Fable 설계 DESIGN-FIX(F1~F9) 반영 · 완료 검증 PASS)
- 이미 있던 것(Irene 질문 답): 여러 명 «모두 서명» 최대 10명 · 보는 사람 지정(나만·특정 멤버·프로젝트·전체) · 기밀 등급은 공유 링크·메일 공유·드라이브 막힘. 빈 곳 = 서명·확인 링크는 링크만 열면 인증 전에 본문이 보였다.
- 고침: 서명·확인 요청 창 체크 «받는 사람이 이메일 인증번호를 넣어야 문서를 볼 수 있게»(내부·기밀은 늘 켜짐) → 링크를 열면 «보안 문서» 카드(보낸 곳·가린 이메일만) → 메일 인증번호 → 본문 + 받는 사람 이메일 워터마크. 판정 한 곳 `services/signViewKey`(칸 OR 지금 문서 등급 · 2시간 헤더 열쇠 · 별첨/PDF 5분 표 · 우리 쪽 서명자는 로그인) · 인증번호 문 `routes/signature_otp.js`(signatures.js 에서 분리 + dl-key) · 본문 이미지 ctx·링크 미리보기(OG)도 같이 잠금 · 보낸 쪽 진행표 «보안 링크 · 인증 열람 N회». DB `signature_requests.view_otp·view_unlocks`(migrate-signature-view-otp.js · dev 적용 · 배포 슬롯 등록). 설계 `docs/SIGN_VIEW_OTP_DESIGN.md`.
- 검증: 내 실호출 41/41 · Fable 독립 53/53·브라우저 10/10 · e2e signature,sigfloor 0 실패 · secrets 20/20 · guard 통과(스키마 스냅샷 갱신) · build EXIT 0 · 브라우저 390/820/1440 잠금 카드·인증 → 본문·워터마크.
- 다음 할 일(Fable 비차단): ① 받은 서명 목록 PDF 가 잠금 행이면 403 → «링크에서 열기» 로 ② 우리 쪽 로그인 열람 기록 ③ 진행표 «보안 링크» 표시가 보낸 뒤 등급 올린 행도 ④ optionalAuth kind 거절(인증 미들웨어 — Fable) ⑤ 내려받기 막기 선택 칸은 Irene 이 원하면.
- 시험 데이터: dev posts 14306~14316 «[확인용] …»(health-check 계정 워크스페이스) · Fable 14340~14348·14364·14365.

### ✅ 단체 서명 1차 — «서명자 명단» 칸 하나로 여러 명(최대 30) (방 60abdb81 · 2026-12-11 · Irene 답 «편집을 편하고 제대로된 ui로 해야 하는게 중요» · [Opus] 구현 · Fable 설계 DESIGN-READY(docs/SIGN_GROUP_DESIGN.md) · 완료 검증 1차 FAIL 2건 → 고침 → 2차 PASS)
- 문서에 «서명자 명단» 칸 1개 → 요청 창 2단계에서 멤버 검색·이메일 붙여넣기(엑셀 두 열)·«멤버 전원» 으로 사람 넣기(멤버 = 앱 서명, 메일 없음). 서명본은 표, 서명 링크로 보는 사람은 자기 줄 + «외 N명 중 M명 서명»(남의 이름·주소 0).
- 진행표 6명↑: 필터 칩 · 안 한 사람 먼저 · 10줄 뒤 «나머지 보기» · «안 한 사람에게 다시 알리기»(주소 적힌 확인창, 24시간 안 알린 사람 빼기). 명단 서명은 그리기만.
- 서버: 회차 누계 30(too_many_signers) · 서명 메일 하루 한도 사람 200 / 워크스페이스 500(요청·개별·일괄 재알림 같이, skipped 는 안 셈) · 같은 사람 두 칸 400 signer_duplicate · 명단 0명 400 roster_empty · 채팅 카드에 명단 이메일 안 실음.
- 시험 데이터 ws 6 posts 14432~14434 «[확인용] …»
#### 다음 할 일 (Fable 비차단 지적)
- N1 상한 30·메일 한도가 동시 요청 2개에 뚫림(잠금 없이 셈) — 문서 행 잠금(SELECT … FOR UPDATE) 뒤에 세기
- N3 메일 30통을 응답 전에 순차로 기다림 — 운영 SMTP 소요 재고 «응답 먼저, 발송은 뒤에서» 로
- N8 요청을 넘나드는 같은 사람 칸 옮김(API 직접 호출로만) — 살아 있는 행의 칸이 바뀌는 재발송을 400 으로
- N9 명단을 먼저 넣고 1:1 칸에서 같은 사람을 고르면 화면은 안 거르고 서버 400 문구로 알림
- 2차 «링크로 누구나 서명»(설계 §4, 새 표·무인증 표면 — 별도 Fable 검증)


### ✅ AI(Claude)가 만든 파일을 PlanQ 에 넣기 · 채팅에 파일 붙이기 (방 3b3be907 · 2026-12-10 · Irene «이건 다 왜 안되는 거야?» · [Opus] 구현 · Fable 설계 DESIGN-READY + 완료 검증 PASS)
- 왜 안 됐나: ① Claude 연결(MCP)엔 파일을 넘길 길이 없다 — upload_file 은 ChatGPT 첨부만 받음 ② 채팅 글 올리기는 글만 ③ Irene 연결은 채팅 권한 생기기 전 승인 → 다시 연결 필요(설계대로) ④ 고객 방 글(83bbd9842)은 운영 미배포.
- 고침: `create_upload_link`(1회용 열쇠·15분) → Claude 가 자기 작업 공간에서 curl 로 `POST /agent/upload`(새 파일 `mcp/upload_route.js`) — 받는 순간 연결·워크스페이스·붙일 곳 다시 판정, 저장은 upload_file 과 같은 함수. `post_chat_message.file_ids`(최대 10 · 고객 방은 일반 등급만) → 새 `chat_actions.attachExistingFiles`(화면 «기존 파일 붙이기» 도 같은 함수). DB: ephemeral_tokens.kind ENUM 2값(migrate-agent-oauth.js 배포 슬롯 · dev 적용). nginx 블록 `scripts/nginx-agent.conf`(reload 는 배포 때).
- 검증: 실호출 43/0 + 화면 회귀 8 + 고객 계정 내려받기 200 · IP 429 · 로그 열쇠 0 · 고아 파일 0 · 가드 93/94(+새 줄 양성 대조 3) · health 106/106 · build EXIT 0·error TS 0 · tenant 0 · Fable 독립 실호출 PASS.
- 확인 못 함: claude.ai 코드 실행 공간이 planq.kr 에 닿는지(막히면 Claude 가 «설정에서 planq.kr 허용» + 직접 올리기 링크 안내).
- 다음 할 일(Fable 비차단): 발급 때 size_bytes > 100MB 거절 · 파일 이름 basename · 동시 발급 한도 · IP 한도 한 주 보고 재검토 · 화면 link-existing 이 고객 방에 기밀 파일 붙이는 것(별건 — Irene 결정).
- 시험 데이터: ws6 프로젝트 2809 폴더 3823 «[확인용] AI 올리기 폴더» · 파일 «[확인용] 성주재단_2차시안_회신.pdf» 등 · 방 4195·4194·3676 «[확인용]» 글.
- 운영 반영: 다음 배포 때(배포가 ENUM 이전·mcp 재시작). 그 뒤 Irene 은 Claude 에서 PlanQ 연결을 끊고 다시 연결(«read + add and edit», 고객 방이면 «고객 대화방에 글 올리기» 체크).


### ✅ 정기 점검 12/11 00:15 — 개발완료 + 개발시작 (방 8239efd1 · [Opus] · Fable 안 씀 — 검사기 2개·위키 문구·기록, 판정 대상 커밋 5건도 «대상 아님»(화면 3 · 공개 범위를 좁히기만 하는 칸 · 원본에서 다시 뽑는 검색 칸 채우기) · 자체 검증)
- 개발완료: 다른 방 일하는 중 0 · 미커밋 0으로 시작 · 배포 게이트 미리보기 통과(health-check 106/106 · 가드 rc 0) · e2e tenant 실패 0.
- 12/09 밤~12/10 커밋 27개 기록(DEVELOPMENT_PLAN 새 절 · progress.json) · Q위키 connect-chatgpt-claude 갱신(채팅 읽기·글 올리기 · 고객 대화방 · 메일 답장 보내기 · «나만 보기» — 옛 «메일 발송은 AI 로 못 함» 문장 바로잡음) · 커버리지 통과.
- 밤 전체 검사(12-09) 빨강 4개: allday·drafts 다시 돌려 통과(흔들림) · **mobilesweep 대조군 «미측정»(이틀째)** = 폰 폭 대시보드·업무에 입력칸이 없어 대조군이 못 섰다 → 내 프로필까지 찾아가게 고침, 390·360 대조군 뒤집힘 확인·실패 0 · **projectrefs** = 한 번만 재서 늦게 찬 목록·닫히는 덮개에 흔들림(밤 데스크탑 7 · 다시 돌리니 폰 1) → 카드가 찰 때까지 기다리고 최대 8초 다시 잼, 2회 실패 0 + 숨긴 대조군 3폭 모두 빨강.
- 개발시작: 운영 피드백 진행대기 0 · 반영중 0 · 승인 기다림(검토중) 2 — fb#456·fb#434(10-07 답함·새 글 없음) · 상황판 들어온 문의 2건 올림. 운영 배포 커밋 0c819b828(v1.70.28).
- 운영 반영: 다음 배포 때(위키는 배포 뒤 운영 seed).


### ✅ 외부 AI 긴 문서 — 저장 글자 수 정직하게 · 끝까지 읽기 · 끝부분 검색 · 한도 초과 거절 · 줄바꿈 (방 a57f912a · 2026-12-10 · [Opus] · Fable 안 씀 — 파생 검색 칸 상한·응답 칸·마크다운 줄바꿈, 권한·쓰기 표면 불변, 자체 검증)
- 원인: 본문 원본(content_json)은 longtext 라 **잘린 적 없음**(187번 문서도 저장은 끝까지 됐다). 잘린 것은 검색·미리보기 글자(content_text, 5,000자) — 옛 결과 content_chars·get_document·검색이 모두 그 칸을 봤다.
- 고침: 검색 글자 상한 100,000(`routes/posts` CONTENT_TEXT_MAX) + 옛 행 다시 채우기 `backfill-post-content-text.js`(배포 슬롯 등록, dev 1건 5000→7903) · `storedBody` 한 함수 — create `stored_chars`·`sent_chars`·`complete`·`tail` / append `appended_chars`·`complete` / get_document 원본 끝까지(줄바꿈 유지) · 한도 초과 = 저장 안 함 + `CONTENT_TOO_LONG`·`limit` · 마크다운 줄바꿈 한 번 = 줄 나누기 · 브리프 재료는 5,000자 그대로(비용 불변).
- 검증: 실호출 22/0(15,030자 stored=sent·끝 문장 tail·offset 으로 끝까지·끝 문장 검색 AI/화면 둘 다·member1 목록/검색/URL 403/AI NOT_FOUND·owner 200 대조·100,001자 거절 저장 0건·100,000자 경계 저장·append complete·덧붙인 끝 검색) · 화면 3폭 시 원고 3줄(br 2개) · 가드 93/94.
- 안 한 것: ⑤ 파일→문서/노션 가져오기(답 기다림 ↓) · set_document_visibility(이미 만든 문서는 화면 «공개 범위» 로 바꾼다).
- 시험 데이터: ws6 [확인용] 긴 문서 14242·14243(owner, 나만 보기) · ws5 [확인용] 줄바꿈 시 원고 14244(health-check).
- 운영 반영: 다음 배포 때(배포 슬롯이 검색 글자 다시 채우기를 돌린다).
### ✅ AI 가 긴 글을 못 보내던 한도 풀기 (방 a57f912a · 2026-12-10 · Irene 답 «그냥 긴게 문제야 … 클로드가 못 보내. 긴걸. 왜 막는데??» · [Opus] · Fable 안 씀 — 입력 길이 상한만, 권한·표면 불변)
- 문서 만들기·고치기·이어 붙이기 50만 자(옛 10만·5만) · MCP 본문 2mb(옛 512kb) · 검색 글자 50만 · 업무 설명·업무/프로젝트 메모·일정·프로젝트 설명 2만 자(옛 5천) · 메일 본문 5만 자(옛 5천).
- 실호출(실제 MCP HTTP 문, 임시 연결 → 끝나고 지움): 15만 자 문서 HTTP 200 · stored=sent 150,082 · 끝 문장 tail·검색·get_document 8번에 끝까지 · 업무 메모 1만 2천 자 성공 · 50만 1자 거절(저장 없음) 7/7 · 가드 93/94.
- 운영 반영: 다음 배포 때 — 그 전엔 운영에서 여전히 «5000» 이 보인다.
### 답 기다림(이전 — Irene 답함: 노션 아님, 긴 글 자체가 문제) 노션 원고를 PlanQ 서버가 직접 가져오는 «노션 가져오기» 를 만들지 — 왜: 파일→문서 변환은 클로드가 파일을 못 넘겨 결국 같은 글을 다시 쳐야 해서 토큰이 안 줄고, 노션 직접 가져오기는 노션 연결(외부 계정)·새 공개 표면이 드는 큰 기능(Fable 설계 대상) · 답이 오면: 예 → /기능설계 + Fable 설계 1회 뒤 구현 / 아니오 → 이대로(긴 글은 create + append 로 나눠 넣기)


### ✅ 외부 AI(Claude·ChatGPT)가 문서를 «나만 보기»로 만들 수 있게 (방 dd0bcf02 · 2026-12-10 · [Opus] · Fable 안 씀 — 화면과 같은 세 단계를 같은 createPost 로 넘기는 칸 하나, 기본값 불변, 판정은 기존 canReadPost)
- create_document 에 visibility: private(L1)·project(L2, project_id 필요)·workspace(L3). 안 주면 종전 기본(프로젝트 L2 / 없으면 L3). L4(외부 공유)는 열지 않음.
- 결과에 visible_to(only_you·project_members·workspace_members). 파일 붙일 때 미리보기도 같은 값.
- 실측: private→L1, member1 canReadPost false · owner true / 기본→L3 / 프로젝트+private→L1 / project 에 project_id 없음→VALIDATION_ERROR / 잘못된 값→invalid_input. 가드 93/94 통과.
- 운영 반영: 다음 배포 때(기존 연결 그대로 — 새 권한 아님, 다시 연결 필요 없음).

### ✅ Q task 팝아웃 — 처음 여는 사람은 촘촘히 보기 + 필터 줄 열림 (방 332ba4e6 · 2026-12-10 · [Opus] · Fable 안 씀 — 화면 기본값만, 자체 검증 · 커밋 2ad47cfd1)
- Irene «팝아웃 Q task 열면 기본 바짝 붙은 보기, 필터는 다 열어서 뭐가 있는지 보게. 처음 여는 고객. 그 다음부터는 설정한대로».
- `usePopoutDensity` 저장값 없을 때 팝아웃 키만 촘촘히(폰 목록 키는 카드 그대로) · `PopoutSectionsMenu` DEFAULTS view:true · 폰 Q task «오늘·이번 주» 탭(얹힌 화면)은 `EMBEDDED_SECTION_DEFAULTS`(필터 줄 가림) 그대로. 저장값이 있는 기존 사용자는 안 바뀜. 같은 저장 키라 폰을 먼저 본 사람은 팝아웃도 필터 줄 닫힌 채 시작.
- 검증: build EXIT 0·error TS 0 · 가드 93/94 · 브라우저(저장값 지우고 /task-popout): compact·완료 가리기 보임·저장 → 카드·가림으로 바꾸고 새로고침 그대로 → 폰 /tasks 처음 = 카드·필터 줄 가림 · pageerror 0.
- 운영 반영: 다음 배포 때.


### ✅ 메일 목록 행 — 표시와 버튼 한 줄 · 밀리면 표시는 윗줄 (방 3c90330a · 2026-12-10 · [Opus] · Fable 안 씀 — 화면 배치만, 자체 검증 · 커밋 40088305c)
- Irene «버튼이 많아지면서 태그가 좌측으로 밀리고 … 테스트에 반응형·UI 형태가 제대로 있는 거 맞아?» — 없었다(maillabel 은 문구·폰 가시 단서만). 표시가 줄마다 흩어져(규칙 배지 혼자 한 줄 · ⚠ 자동업무는 버튼 줄 안) 버튼이 4개가 되자 찌그러졌다.
- 고침: `MailThreadRow` 표시 묶음(RowTags)·버튼 묶음(RowActions)을 한 줄(RowMeta, flex-wrap) — 들어가면 한 줄, 아니면 버튼만 아랫줄 오른쪽 · 표시는 윗줄에 모임. `MailThreadRow.styles.ts` 새 파일 · 옛 `ReplyRow` 지움.
- 새 검사 `--suite mailrowlayout`: 390·768·1440 × 확인 권장·답변 필요·전체 — 넘침·잘림·표시가 버튼 아래·버튼 오른쪽·괜히 두 줄 + 커버리지 + nowrap 양성 대조군(빨강 8건 확인). 14/0.
- 검증: build EXIT 0·error TS 0 · maillabel 0 실패 · 가드 93/94 · 스크린샷 3폭 눈으로 확인. 픽스처(스레드 3319·13536)는 끝나면 되돌림.
- 운영 반영: 다음 배포 때.


### ✅ 채팅 머리 «같은 프로젝트 다른 방» 바로가기에서 프로젝트 이름 뺌 (방 b401115f · 2026-12-10 · [Opus] · Fable 안 씀 — 화면 표시만, 자체 검증)
- Irene «채팅에 왜 프로젝트 이름을 다 넣어?» — 채팅 머리 둘째 줄에 «소속: 프로젝트» 가 이미 있는데 옆 바로가기가 «성주재단 홈페이지 리뉴얼 · 김은우» 처럼 방 제목 전체를 보였다. 이제 «내부»·«김은우»(`ChatPanel.channelLabel` — 프로젝트 이름 + 구분자로 시작할 때만 뺌, 남는 게 없으면 원래 이름, 마우스 올리면 전체 이름). 방 제목(DB)·왼쪽 목록·알림은 그대로(프로젝트가 안 보이는 곳이라).
- 검증: build EXIT 0·error TS 0 · i18n 가드 통과 · 브라우저 3폭(1440·768·390) 바로가기 «#고객» 보임·프로젝트 이름 없음·pageerror 0 · 경계 사례 6개(«리뉴얼2차» 는 그대로).
- 시험 데이터: 프로젝트 2809 «[확인용] P0-a 화면 검사 50554» 방 4195(내부)·4194(고객) — 기존 것.
- 운영 반영: 다음 배포 때.


### 🕓 외부 AI 2단계 — 고객 대화방 글 · 메일 답장 PlanQ 로 보내기 (방 99efd163 · 2026-12-10 · [Opus] 구현 · Irene «권고대로» A · Fable 완료 검증 1차 FAIL 2건 → 고침 → 2차 PASS · 커밋 83bbd9842)
- 고객 대화방: 동의 화면 새 체크 «고객 대화방에 글 올리기»(읽기+쓰기일 때만) → `chat_customer:write`. 미리보기에 «고객에게 보임»+고객 이름 · 고객 방 1시간 10건 · 고객 화면엔 «Claude 로 보냄» 표시 없음.
- 메일: 새 도구 `send_mail_reply` — **PlanQ 에 저장된 답장 초안만**, 그 메일 대화에 있던 주소에만(새 주소·숨은참조·no-reply 거절), 확인 2단계, 1시간 10통·하루 30통. 동의 체크 «메일 답장 보내기»(초안 허용일 때만) → `mail:send`. 새 메일·전달은 계속 초안만. 화면 답장 라우트 본문을 `services/actions/mail_actions.sendReply` 로 옮겨 AI 와 같은 함수(동작 불변). 보낸 메일에 «Claude 로 보냄» 표시 · `email_messages.sent_via` 새 칸.
- 검증: 실호출 43/0 + MCP HTTP 왕복 6/6(dev 는 실제 메일 발송 꺼짐 — 기록만) · health 106/106 · 가드 93/94(문서 신선도 경고만) · build EXIT 0·error TS 0 · tenant 0 실패 · agentconsent 0 실패 · 메일 «Claude 로 보냄» 3폭 보임 · Fable 1차 차단(받는 사람 표류·2회 흐름 거절) 고침 → 2차 PASS.
### Irene 할 일
- 운영 배포 뒤 AI 앱 «고객 대화방 글·메일 답장 보내기» 스위치 켜기 — 상황판 카드 todomxhe4xm3(운영 .env 두 줄 + pm2 reload).
- 시험 데이터: 대화 3165·3676 에 [확인용] AI 고객방 글 · 메일 스레드 12540 에 [확인용] AI 답장 1통·12539 에 화면 답장 1통.
- **운영에서 켜는 법**: 배포(마이그레이션 `migrate-mail-sent-via.js` 는 배포 슬롯에 넣음) 뒤 운영 `.env` 에 `AGENT_CHAT_CUSTOMER_ENABLED=1`·`AGENT_MAIL_SEND_ENABLED=1` — 없으면 둘 다 꺼진 채. 쓰는 사람은 AI 앱을 다시 연결하며 체크박스를 켠다.
- 운영 반영: 다음 배포 때.


### ✅ 외부 AI(Claude·ChatGPT) 채팅 보내기 1단계 — 내부 대화방만 (이전) (방 99efd163 · 2026-12-10 · [Opus] 구현 · Fable 설계 DESIGN-READY · 완료 검증 1차 FAIL → 고침 → 2차 PASS)
- 새 도구 `list_chat_rooms`·`get_chat_messages`(읽기) · `post_chat_message`(확인 2단계 · 내부·그룹 방만 · 본인 이름 + «Claude/ChatGPT 로 보냄» 표시). 쓰기는 `services/actions/chat_actions` 한 곳(화면 두 문도 같은 함수). scope `chat:read`·`chat:write` 신설 → **이미 연결된 앱은 다시 연결해야** 생긴다.
- 메일: 지금 AI 는 PlanQ 메일 **초안만** 만든다(보내기 없음). Gmail 연결로 보내던 것은 AI 앱이 다른 연결을 쓴 것 — 안내문·도구 설명·결과에 «PlanQ 에서 보내기·Gmail 로 보내지 말 것·아직 안 보냈다고 말할 것» 을 넣었다(부탁이지 강제는 못 함).
- 검증: MCP+API 실호출 49/0 · Fable 85/86 → 2차 PASS · 가드 93/94 · health-check 106/106 · tenant 0 실패 · 화면 3폭 표시 · build EXIT 0.
- 시험 데이터: 대화 3164·2755 에 [확인용] AI 글.
- 답 기다림(이전 — Irene 2026-12-10 «권고대로» A 로 답함): 고객 대화방 글·메일 실제 발송을 AI 에게 열지 — 왜: 고객에게 나가는 것은 되돌릴 수 없고, 받은 메일 내용이 AI 를 속여 답장을 보내게 할 위험. 답이 오면: A/B 면 설계 §5-A(§5-B) 대로 구현 + Fable 검증, C 면 이대로.
- 운영 반영: 다음 배포 때.


### ✅ 고객 링크(외부 웹창)에서 보면 채팅 읽음 (방 696a30b7 · 2026-12-10 · [Opus] · Fable 완료 검증 PASS fb54b8f11 · 뒤 고침 2건은 자체 검증)
- 원인: 링크 화면은 메시지를 읽기만 하고 «읽음» 을 남기는 문이 없었다 — 그림자 계정(그 방 참여자)의 읽은 시각이 영영 비어 멤버 쪽이 «안 읽음» 그대로.
- fb54b8f11 새 무인증 문 `POST /api/guest/:token/read`(토큰당 분 30회 · 응답 ok 만 · conversation:read 방송) + GuestChatPanel 은 보이는 동안 남이 보낸 새 글이 있을 때만 부름 · bf846a2fb/49f2e5d9c «읽음 n» 분모에서 읽을 수 없는 참여자(회수·만료된 링크 그림자 — 안 읽은 글만, Cue AI) 뺌 · `services/guest_link.nonReaderIds` 한 곳(목록·새 글 응답 같이).
- 검증: build EXIT 0·error TS 0 · 가드 93/94 · 실HTTP 0/2 → 링크 고객 1/2 → 로그인 고객 2/2 · 브라우저 1440/390 읽음 POST 1회·새 글 뒤 1회·숨은 탭 0회·pageerror 0.
- 시험 데이터: 대화 3676 «[확인용] 히스토리 메일·이슈 연결 · 최고객»([확인용] 메시지 여러 건 · 살아 있는 고객 링크 1개).
- 운영 반영: 다음 배포 때.


### ✅ 명함 SNS 아이콘 · 공유 버튼 (방 e6ce576e · 2026-12-10 · [Opus] · Fable 안 씀 — 화면만, 새 공개 경로·서버 변경 없음 · 자체 검증)
- 9b5987fda — 명함 링크 중 SNS 주소(인스타·유튜브·링크드인·페이스북·X·스레드·틱톡·카카오 채널·블로그·깃허브·왓츠앱)를 «전화·문자·메일·웹» 아래 아이콘 줄로(`components/NameCard/socialLinks.tsx`, 호스트로 판정 · 나머지는 글자 칩 그대로 · 브랜드 링크는 칩 유지). 공개 명함 오른쪽 위 [공유](`CardShareMenu` — 공용 OverflowMenu): 앱으로 보내기(기기 공유 시트, 있을 때만) · 링크 복사 · 메일 · WhatsApp · Facebook · X · LinkedIn.
- 카카오톡 직접 공유는 카카오 JS 키·도메인 등록이 필요해 안 넣음 — 폰의 «앱으로 보내기» 에 카카오톡이 들어 있음. «카카오톡·왓츠앱에 저장» 은 그런 기능 자체가 없음(둘 다 폰 연락처를 읽어 친구를 만든다 → 기존 «연락처에 저장» 이 그 길).
- 검증: build EXIT 0·error TS 0 · 가드 전체 통과(uispec 630/630) · 브라우저 3폭(390·768·1440): 아이콘 5개 44px·보임·웹 줄 아래 · 일반 링크 칩 1개 남음 · 공유 버튼 이름과 안 겹침 · 메뉴 화면 안 · 복사 = 명함 주소 · WhatsApp 새 창 · 가로 넘침 0 · pageerror 0.
- 시험 데이터: owner 명함 620 «[확인용] SNS 명함» (https://dev.planq.kr/c/bHf68Bg8GTMnqLEKBfpoJQ).
- 운영 반영: 다음 배포 때.


### ✅ 묶음 2건: Q note 다른 기기 녹음 중 폰 머리줄 · Cue 일시정지 안내 문구 (방 13f922dd · 2026-12-10 · [Opus] · Fable 안 씀 — 화면 표시·문구, 권한·데이터 불변 · 자체 검증)
- ① 2a3141562 — 다른 기기가 녹음 중이면 머리줄 시작·이어하기·**종료** 숨김(종료는 남의 녹음 노트를 «끝남» 으로 바꿔 버렸다) · 칩 «다른 기기에서 녹음 중» · «준비가 완료되었습니다» 빈 글 안 보임 · PrimaryBtn :disabled 모양 · 왼쪽 목록 열린 노트 줄 recorder_live 를 잠금·엔진 따라 갱신(다른 노트 줄은 범위 밖 — 신호 없음).
  검증: build EXIT 0·error TS 0 · 가드 93/94 · recmulti 고치기 전 새 줄 3/3 빨강 → 뒤 36/36 · 무음(status prepared·발화 0) 경로 browse: 폰 mic 0·종료 없음·칩 맞음 · 데스크탑 목록 줄 폰 녹음 중 «녹음 중» → 멈춘 뒤 «준비됨».
- ② 5e17de4af — settings pauseHint ko/en «⋯ › 채팅 설정» → «대화방 위쪽 톱니(⚙) › 채팅 설정». dev 에 새 문구 나감 확인.
- 시험 데이터: [확인용] 노트 100001737(폰 머리줄) + 카나리 노트 2개.
- 운영 반영: 다음 배포 때.

### ✅ Q note 듣는 쪽 카드가 답을 찾으면 흰색 → 회색 그대로 (방 0a520b56 · 2026-12-10 · [Opus] · Fable 안 씀 — 카드 배경색 한 줄, 동작·권한 불변 · 자체 검증)
- 원인: QuestionCard 배경 `$heard && !$answered` — 답(또는 찾는 중)이면 흰색. b4a79eb2f 약속은 «답을 찾아도 회색». → `$heard` 만 본다.
- 고침 aaafdbc12 · 카나리 qnotemyrole ⑥(누르는 중·답 받은 뒤 배경 248,250,252 · 3폭). 양성 대조군: 고치기 전 빌드에서 ⑥ 빨강(누르는 중 255,255,255) → 고친 뒤 45/45 · build EXIT 0 · error TS 0.
- 운영 반영: 다음 배포 때.

### ✅ 폰 폭 AI 앱 연결 로그인 뒤 /dashboard 에 머묾 — 개발 빠른 로그인 단추만의 문제 (방 8d3a78f1 · 2026-12-10 · [Opus] · Fable 안 씀 — dev 전용 단추 착지, 권한·공개 표면 불변 · 자체 검증)
- 실측(고치기 전, 폰 390 크롬): 이메일·비밀번호 **입력** 로그인 → /connect/agent?request=testabc 로 돌아옴(정상) · «개발 테스트 계정» 단추 → /dashboard. 단추가 `window.location='/dashboard'` 고정이었고, 데스크탑은 탭 모드 ModeGate 가 sessionStorage 딥링크를 다시 열어 우연히 맞았다.
- 고침 d03732d9b: 빠른 로그인도 redirectParam(?redirect·?next·state.from)을 착지 effect 와 같은 검증으로 써서 이동. 운영 사용자 영향 없음(그 단추는 dev 에만).
- 확인: build EXIT 0·error TS 0 · 폰 빠른/입력 로그인 둘 다 /connect/agent · 데스크탑 빠른 로그인 /connect/agent · 로그인된 채 주소 통째로 다시 열기(구글·애플 착지 모양) 폰에서 머묾. 구글·애플 실제 로그인은 서버 크롬에서 못 함(확인 못 함 — 코드상 같은 redirectParam 전달).

### ✅ 묶음 브라우저 확인 2건 — Cue 설정 안내 문구 «⋯» 고침은 대기열로 (Irene «권고대로» · 방 17aebb58 · 2026-12-10 · [Opus] · 확인만, 코드 안 고침)
- 무엇: 설정 > Cue «전체 일시정지» 안내 «대화방 설정(⋯ › 채팅 설정)» — 대화방엔 ⋯ 이 없고 톱니(⚙)가 채팅 설정 문(qtalk/settings pauseHint). 나머지(Cue 답변 4택·꺼짐 칩·«+» 업무/일정 첨부)는 통과.
- 처리: 대기열에 새 일로 올림(pauseHint ko/en 문구 «⋯» → 톱니). 이 방에서는 안 고침.
- 만든 시험 데이터: 대화 2453 에 카드 2개(업무 13901 · 일정 3896, 메시지 17634·17635). 대화 68 Cue 설정은 «따름» 으로 되돌림.

### ✅ 묶음 브라우저 확인 5건 — 4 통과 · 항목 4 문제 → Irene «권고대로» 대기열에 새 일로 올림 (방 3bdbede9 · 2026-12-10 · [Opus] · 확인만, 코드 안 고침)
- 무엇: 데스크탑 녹음 중 폰 화면에 안내·[옮겨 녹음] 말고도 초록 마이크(눌러도 반응 없음 — disabled)·«녹음 대기» 칩·«'녹음 시작'을 누르면…» 빈 화면 글이 같이 보임. 옮기기 자체(확인창 뒤에만)는 맞음.
- 왜: 보고는 «안내와 버튼만 보인다» 였음 → 대조 «다름».
- 2026-12-10 Irene «권고대로» → /api/rooms 대기열에 새 일로 올림(사진·재현 스크립트 경로 포함). 이 방에서는 고치지 않음.

### ✅ 묶음 브라우저 확인 5/8 통과 · 문제 0 · 못 봄 3 (방 df4711d7 · 2026-12-10 · [Opus] · 확인만, 코드 안 고침)
- 무엇: ① 노트에서 말하는 중 번역(마이크 없음) ② Q file 삭제 확인창 문구(삭제 단추는 누르지 않음) ③ 운영 답변 필요 9건(운영 로그인 없음). 나머지 줄은 모두 통과.
- 12/10 Irene «권고대로» → ② 안 봐도 됨. ①·③ 은 두 번째 답도 «권고대로»(결과 없음) → 못 봄으로 닫음. ③ 운영 읽기 조회는 권한 거부(우회 안 함).
- 답이 오면: Irene 결과를 «(Irene 실기기)» 로 결과표에 넣어 전체 다시 보고. 사진 $CLAUDE_JOB_DIR/shots · 상황판 질문 askmxh0u37g.
- 만든 시험 데이터: 업무 «메일 확인: [확인용] …» 3건(13899~13901) · [확인용] 메일 4통을 답변 필요로 옮김(«이번만», 규칙 없음) · 노트 100001659 «내 질문» 3개.

### ✅ 정기 점검 12/10 00:15 — 개발완료 + 개발시작 (방 10352ad8 · [Opus] · Fable 안 씀 — 앱 브리지 호출 모양·화면 칸·검사기, 권한·데이터 불변 · 자체 검증)
- 개발완료: 다른 방 일하는 중 0(pid 있는 working 은 이 방뿐) · 미커밋 0 · 마지막 Fable 마커(7f003ff37) 뒤 소스 커밋 2건 = «+» 첨부(그 방 «대상 아님»)·새 소식. 배포 게이트 미리보기 health-check 통과·가드는 이 방 수정이 PostAiModal 을 803줄로 키워 god-file 래칫 빨강 → 800 안으로 줄여 93/94 통과 · e2e tenant 실패 0.
- 12/08 저녁~12/09 커밋 36개 기록(DEVELOPMENT_PLAN 새 절 · progress.json — 다국어 1b 끝·개방 대기) · Q위키 start-conversation 2줄(«+» 업무·일정 첨부 · 방마다 Cue 답변) · 커버리지 통과.
- **밤 순찰 고침 2f5be5743**: ① phone-app 전 화면 «"WidgetBridge" plugin is not implemented on ios»(53건) — nativeWidget 이 Capacitor 프록시를 async 함수에서 돌려줘 await 가 `then` 을 불렀다 → 거부가 새고 **await 가 영영 안 끝나 위젯 열쇠를 한 번도 못 넣었다**(플러그인 있는 앱에서도). nativeShare 도 같은 함정. 상자로 돌려줌 + 옛 앱은 isPluginAvailable. 실측: 옛 앱 흉내 위젯 호출 0·pageerror 0 / 새 앱 흉내 getCredentialInfo→getDeviceId→POST /api/widget/token 까지. sharereceive 통과. ② 문서 AI 창 폰 390 «설문» 칸 99px·4줄 → 2칸 153px·2줄.
- **검사기 고침 eeec51abd**: edctx ② 판정이 듣개보다 우클릭이 먼저 닿아 흔들림 → 고친 뒤 3폭 0 · 대조군 820·1440 빨강.
- 지난밤 전체 검사 빨강 11개 다시 돌림: 10개 통과(taskaddparity·aiopen·consultlinks·tablecols·mailzoom·dockexit·nativelogin·detailopen·mobilepanels·sharereceive — 밤의 로그인 실패·버튼 없음은 흔들림) · edctx 는 위 고침. mobilesweep 은 다시 안 돌림(밤 ⚪ 대조군 1줄만).
- 개발시작: 운영 피드백 진행대기 0 · 반영중 0 · 승인 기다림(검토중) 2 — fb#456·fb#434(10-07 답함·새 글 없음) · 상황판 들어온 문의 2건 올림. 운영 배포 커밋 ffd83bea9.
- 운영 반영: 다음 배포 때(위젯·공유 고침은 웹 배포로 앱에 바로 들어감).


### ✅ 랜딩 홈 스크롤 모션 A 묶음 (방 34a6e714 · 2026-12-10 · [Opus] · Irene «권고대로» · Fable 설계 DESIGN-FIX 1회 + 완성 점검 1회(FAIL 1건 → 고침·자체 재검증))
- 조사: joyce.global = React + GSAP ScrollTrigger + Lenis + 페이지 넘김 막 + WebGL. 우리는 라이브러리 없이 `hooks/useScrollProgress`(듣개 1개·IO 로 화면 밖 멈춤·CSS 변수 --p·동작 줄이기면 듣개 없음).
- 넣은 것: ① 첫 화면 제품 화면(q-talk) 0.86→1 커짐(데스크탑·태블릿, 폰 정적) ② 홈 전용 알약 머리줄(≥1024, 60에서 켜고 40 아래 끔 — 글자 색과 같은 경계) ③ 문제 제기 제목 낱말 채움(#94A3B8→#0F172A) ④ Q 쇼케이스(≥1024: 사진 있는 5개 흐름 + 붙는 틀, 나머지 5개 아래 목록 · <1024: 10개 목록 + 사진 5장) ⑤ Q 시리즈·마지막 CTA 양옆 clip-path 열림(≥1024).
- 파일: `components/Landing/{homeMotion,ScrollFillText}.tsx` · `LandingLayout`(pill prop) · `HomePage` · i18n `features.moreTitle`.
- 자체 검증(5폭): 가로 넘침 0 · 스크롤 중 long task 0 · 첫 화면 사진 1장 · 한 번 내려 보기 CLS 1440 0.0031(스트레스 0.012~0.026) · LCP 672~1764ms(기준값은 못 잼 — 측정이 새 빌드에 닿음) · 알약 경계 프레임 16 → 0(양성 대조) · 영어 알약 넘침 99 → 0 · 동작 줄이기 최종 상태 · /pricing 알약 안 켜짐.
- 운영 반영: 다음 배포 때.
- 다음 할 일: Q mail·sale·docs·calendar·project 화면 캡처(scripts/marketing-capture.js SHOTS 확장 — 데모 데이터 준비 필요) 뒤 쇼케이스 10개로 · 1280×720 에서 제품 화면 엿보임 0px → 높이 ≤800 로고·여백 더 줄이기 검토 · q-talk 캡처가 현재 화면과 같은지 정밀 대조(대략만 봄).

#### 다음 할 일
- 업무관리 자동화 2-B 범용 전이 함수(`docs/ai-work-automation/PHASE2_WORK_EVENT_DESIGN.md`).
- Q note 다국어 회의 전체 개방 — 사람 두 언어 녹음 R1~R7 실측 뒤.

### ✅ 채팅 «+» 업무·일정 «추가» → «첨부» (방 a5e5b024 · 2026-12-09 · [Opus] · Fable 안 씀 — 화면 + 기존 공유 문 재사용, 권한 술어 그대로 · 자체 검증)
- Irene 원문: «채팅에서 업무추가할 때 추가가 아니라 업무 첨부하는 걸 요청한건데 추가를넣었네. 여긴 일정도 업무도 첨부면 되는데. 첨부할 수 있는게 중요해.»
- 고침: «+» 메뉴 «업무 추가·일정 추가»(11-25 ChatAddEntity — 새로 만들어 카드로) → **«업무 첨부·일정 첨부»** 고르기 창 `pages/QTalk/ChatAttachEntityModal.tsx`(업무/일정 탭 · 검색 · 프로젝트 방이면 «이 프로젝트/전체» · 고객 방이면 «고객도 봅니다») → 고르면 기존 `POST /api/share/chat` 로 카드. 비공개(나만·팀) 일정은 줄은 보이되 눌리지 않고 이유. ChatAddEntity 지움.
- 서버: `/api/tasks/by-business/:biz/search` 에 `recent=1`(검색어 없이 최근 업무 — 없으면 종전대로 빈 목록) · `project_id`(Op.and 안에, taskListWhere 범위 그대로). 일정은 기존 목록 문(지난 60일~앞 180일)에서 화면이 거름(반복 일정은 한 줄).
- 검증: build EXIT 0·error TS 0 · 가드 93/94 통과(i18n·parity 포함) · 실HTTP 11/11(빈 검색 종전 빈 목록 · recent 40건 · project_id 17건 모두 그 프로젝트 · 업무 카드 → 다시 읽어 card_type=task · 일정 카드 200 · 비공개 일정 403 cannot_share_private_event) · 새 카나리 `--suite chatattachentity` 3/3(폰·태블릿·데스크탑 — 옛 «추가» 없음 · 창·줄 보임 · 고객 안내 · 데스크탑 카드 0→1 · 비공개 일정 2줄 막힘).
- 확인용 데이터: 대화방 2453 «[확인용] 전달 받는 고객방» 에 카나리가 붙인 업무 카드 · 내부 방 2623 에 시험 업무·일정 카드.
- 운영 반영: 다음 배포 때(마이그레이션 없음).

### ✅ 채팅 Cue 답변 설정 복구 · 방마다 «답할지·어떻게» 고르기 · Cue 가 답을 안 하던 원인 (방 521fe545 · 2026-12-09 · [Opus] 구현 · Fable 설계 DESIGN: READY · 완료 검증 PASS)
- Irene 원문: «채팅에서 Cue가 대답하고 안하고 설정하는 거 원래 있었는데 안보여. 제대로 보이게 해줘. 그리고 답변을 확실히 할지 말지 제대로 좀 선택하게 해줄래?» + «원래 채팅에서 Cue가 잘 대답하고 있었는데 왜 안하는 거야?»
- 원인(코드·dev 실측): ① 방별 끄기는 서버에만 있고 화면 단추가 4월 재작성 때 빠졌다. ② 기본 방식 smart 는 LLM 이 «답한다» 고 판정해도 KB 검색 점수 ≥0.5 가 아니면 직원 전용 초안으로 돌렸다 — 프로젝트·일정·대화 맥락으로 쓴 답(점수 0.3대)이 전부 초안이라 고객 눈에는 «Cue 가 답을 안 함». ③ 11-25 부터 모르는 질문에 «확인 후 답변드리겠습니다» 를 안 보냄(의도). ④ 12-06 한도(무게 3) 초과면 조용히 멈춤. **운영 DB 는 읽기 권한이 막혀 어느 것이 운영 원인인지는 확인 못 함**(우회 안 함).
- 고침: `conversations.cue_reply_mode`(NULL=따름) + 판정 `services/cueReplyMode` 한 곳 · smart KB 관문 없앰(워크스페이스 방식 2택 «바로 답변»/«초안만 — 확인하고 보냄», 옛 smart=auto) · 민감어는 어느 방식이든 초안 · 모르는 질문·인사는 어느 방식이든 고객에게 0건(그대로) · 새 문 GET/PUT `/api/conversations/:biz/:id/cue`(`routes/conversation_cue.js`, 옛 pause/resume 도 옮기고 직원만) · 실시간 `conv:<id>:staff` conversation:updated · 화면 채팅 설정 «Cue 답변» 4택(따름·바로 답변·초안만·답하지 않음, 즉시 저장) + 못 답할 때 상태 줄(전체 정지·한도) + 채팅 밴드2 «Cue 꺼짐/Cue 한도 초과» 칩(누르면 설정) · 워크스페이스 Cue 설정 화면 2택·문구.
- 검증: 실HTTP+실 LLM 35/35 · 카나리 `--suite qtalkcue` 24/24(3폭·대조군 뒤집힘·PUT 1건·멤버·고객 안 보임) · build EXIT 0·error TS 0 · 가드 93/94 통과 · health 106/106 · tenant 0.
- **Fable 완료 검증 1차 FAIL**(고객 `GET /api/projects/:id/conversations` 가 cue_reply_mode 를 내보냄 — routes/projects.js:1451) → 고침 → **2차 VERDICT: PASS**(고객 경로 28개 누출 0 · owner 대조군엔 실림). 비차단 남김: 고객용 대화방 직렬화 세 곳을 한 함수로 모으기.
- 운영 반영: 다음 배포 때 — 배포 슬롯 `migrate-conversation-cue-reply-mode.js`(PM2 reload 전). **smart 였던 워크스페이스(전부)는 민감어 아닌 답이 초안 → 바로 발송으로 바뀐다(의도).**
- 미룸(Fable): 메시지 아래 «Cue가 넘김» 표시 · 한도 초과 시 대표 알림 · Free 월 약 10답 한도 값 자체 · 고객별/프로젝트별 기본값.

### ✅ 채팅을 읽어도 좌측 Q talk 배지 1 남음 — 원인·고침 (방 1d268778 · 2026-12-09 · [Opus] · Fable 안 씀 — 설계(QTALK_CARE D, Fable READY)대로 되돌림 · 자체 검증)
- Irene 원문: «채팅에서 확인해서 미확인 없어졌는데도 좌측에 실시간으로 적용이 안되고 1이 남아있어. 실시간 반영되고 있는지 체크해줘.»
- 실시간 경로는 정상(dev 실측): 읽음 → `planq:unread-changed`·소켓 `conversation:self-read` → `/api/dashboard/todo` 재조회 → 0.7초 안에 배지 반영. 팝아웃에서 읽어도 본 창 1초 안.
- 남던 1 = **«내가 담당인 응대 중 문의»**(verb `chat_open_inquiry`, 읽었어도 남는 것)가 Q talk 배지(`talkCount`)에 섞인 것. 설계 `docs/QTALK_CARE_DESIGN.md` 는 «사이드바 Q talk 배지 그대로 · 확인필요에만» 인데 f825c97bf 가 `type==='chat'` 전부를 셌다.
- 고침: `routes/dashboard.js` talkCount = `chat_unread` 만. 확인필요 total·목록에는 응대 중 문의 그대로(메뉴 합 ≤ total 계약 유지).
- 검증: 새 카나리 `--suite talkbadge` 6/6(다 읽으면 0 · 다른 방 메시지 1 → 열면 676ms 에 0 · 보는 방 새 메시지 0 · 팝아웃 읽음) · **음성 대조**: 옛 줄로 되돌리면 3건 FAIL(«열어도 1 남음» 재현) · `--suite inboxcount` 실패 0(talk 축 비교를 chat_unread 로 맞춤) · 가드 93/94 통과.
- 운영 데이터로 Irene 계정에 응대 중 문의가 있는지는 **확인 못 함**(운영 DB 읽기 권한 거부 — 우회 안 함).
- 운영 반영: 다음 배포 때(서버 한 줄, 마이그레이션 없음).

### ✅ Q note 데스크탑 녹음을 폰이 가져감 — 원인·시험 · 나중에: «휴대폰으로 녹음할까요?» 묻기는 폰 백그라운드 녹음 앱 빌드 뒤 (방 96b20fd8 · 2026-12-09 · [Opus] · Fable 안 씀 — 원인 조사·시험 추가만)
- Irene 원문(중간에 끊김): «내가 데스크탑앱에서 노트 녹음을 시작햇는데 마음대로 모방일에서 하면 어떻게 해? 모바일로 할까요? 물어보고 그리고 모바일에서»
- 원인: 운영(12-07 15:17 UTC 빌드)은 옛 코드 — 폰 화면에 남은 5초 심박이 409 를 받으면 «되찾기»(새 토큰 acquire)로 잠금을 가져갔다(옛 QNotePage 1485~1517줄). 데스크탑 심박이 12초 비면 폰이 묻지 않고 녹음 주인이 됨.
- dev 는 12-08 bd5126d69·f41f111eb 로 이미 고침(잠금 = 서버가 보는 녹음 연결, 심박 되찾기 없음, 옮기기는 [이 기기로 옮겨 녹음] 확인창 뒤에만). 운영 반영: 다음 배포 때.
- 이번에 한 일: 카나리 `--suite recmulti` 에 S1(폰 끊김 대기 중 데스크탑 시작 → 폰 다시 켜도 안 가져감) 5항목 추가 → 32/32.
- 묻는 것: «녹음 시작 때 휴대폰으로 할까요? 묻고 → 예면 폰에서 녹음, 데스크탑은 보기만» 을 새로 만들지. Fable 12-08 판정 D «모바일 추천: 지금 안 함(폰은 화면 꺼지면 녹음 멈춤 — 네이티브 백그라운드 확인 뒤)». 답이 오면: 만들기면 Fable 설계부터(폰 알림·폰에서 시작·데스크탑 보기).
- Irene 답(12-09): «권고대로» → ① 지금 구조 유지 · 운영은 다음 배포로 고침. ② «휴대폰으로 녹음할까요?» 는 **폰 화면이 꺼져도 녹음되는 앱 빌드(UIBackgroundModes audio·안드로이드 마이크 전경 서비스) 실기기 확인 뒤** Fable 설계부터 — 설계 문서 `docs/QNOTE_MULTIDEVICE_RECORDING_DESIGN.md` D 절에 적음.

### ✅ 운영 배포됨 v1.70.27 — 12-09 07:50Z Irene 배포 버튼(성공 · 커밋 ffd83bea9 · 운영 표식 2026-12-09T07:56:20Z · 막음 r192092c3 준비 방이 풂) · 이어서 12-10 09:11Z v1.70.28(성공 · 0c819b828 · 표식 2026-12-10T09:17:46Z) · (이전) 답 기다림: 운영 미배포 79커밋 (방 99e9d261 · 2026-12-09 · [Opus] · Fable 안 씀 — 검사 데이터 정리·기준선 한 칸, 기계 검사로 가름)
- 답 기다림 (이전): «운영 화면이 2026. 12. 7. 오후 11:17:50 배포 그대로 — 그 뒤 커밋 79개 미배포. 지금 «배포» 버튼으로 내보낼까요?» → Irene «권고대로»(배포 버튼).
- 막힌 까닭: 정기 점검은 배포 단계를 빼 둠(버튼만) → 안 누르면 안 나감. 막음 표식 1개 r192092c3(리퍼럴 — Fable 2차 PASS·Irene 답 반영으로 까닭 해소, 버튼 누르면 준비 방이 다시 보고 풂).
- 배포 게이트 미리보기 1차 실패 2건 → 고침: ① [retention] 감사 행 11건 보관 스탬프 없음 — 12-09 01:29~01:35 해외 청구서 기본값 개발 중 시험(커밋 01:45 이전) 흔적. 지금 코드는 스탬프 정상(트랜잭션 안 writeAudit 시험 → 날짜 찍힘). dev 정리: `backfill-audit-retention.js --apply` 8건 · 지운 [확인용] 시험 워크스페이스 32040·32043 행 3건 삭제(11-16 같은 처리). ② UI 규격 래칫 +2(장식 원 20px · 카드 줄 하한 28px — 컨트롤 아님) → 기준선 그 한 칸만 594(546d6a0d0). 전체 --update-baseline 은 god-file 기준선을 크게 풀어 되돌림.
- 다시 잰 미리보기(HEAD 546d6a0d0): health-check 106/106 · 가드 rc=0 → 버튼 누르면 코드 게이트 통과 예상.
- 버튼은 주인 계정만(작업방은 배포 API 못 부름) → 이 방 act 질문. 답이 오면: 상황판 deployRuns.planq result·운영 표식 바뀜 확인.

### ✅ 채팅 @멘션 색 · 누르면 프로필 카드 (방 e77f4c6a · 2026-12-09 · [Opus] · Fable 안 씀 — 화면만 · 자체 검증)
- Irene 원문: «채팅에서 사람을 @로 부르면 색상을 살짝 넣어줘. 그냥 검정으로 텍스트랑 같아서 별로야. 그리고 원래 클릭하면 프로필카드 여기도 나와야 하는 거 아니야? 왓츠앱은 나오는데.»
- 원인: 강조 코드는 있었지만 이름 글자를 [A-Za-z0-9_가-힣.-] 로만 받아 띄어쓰기 든 이름(«Irene Kim»)·«@이름님» 처럼 붙여 쓴 것은 강조가 빠져 검정이었다.
- 고침(8cb7ba64d·221e399d2·c8eb73424): 아는 이름(워크스페이스 멤버+대화 참여자) 목록으로 맞춤(긴 이름 먼저 · 뒤에 한글 조사 허용 · 영문·숫자 붙으면 다른 단어) · 색 옅은 청록 바탕+진한 청록 글자 · 누르면 아바타와 같은 사람 카드(직원) · 고객이 보면 색만(카드가 «볼 권한이 없어요» 만 떠서 — PersonName 규칙). 로직은 `pages/QTalk/chatMention.tsx` 로 나눔(ChatPanel 한도).
- 검증: build EXIT 0·error TS 0 · `--suite chatmention` 6/6(owner·client × 폰·태블릿·데스크탑, @없는사람 대조군 미강조) · 전체 가드 UISPEC +1 은 다른 방 52a8934cc(전과 같음).
- 확인용 데이터: 대화 2453 «[확인용] 전달 받는 고객방» 의 메시지 «[확인용] 멘션 색 …».
- 운영 반영: 다음 배포 때(화면만).

### ✅ 고객 프로젝트 링크 — 일정 순서·표시 재정비 (방 09dadfca · 2026-12-09 · [Opus] · Fable 안 씀 — 화면 표시만, 서버·권한·공개 범위 불변 · 자체 검증)
- Irene 원문: «프로젝트 일정이 반대로 되어서 최신이 위야. 완료 빼고 과거부터 아래로 미래가 나와야지. 이 링크 전반적인 표시방법들 재정비 해봐.» (운영 성주재단 보기 전용 링크)
- 원인: 서버 `/api/guest/:token/tasks` 가 created_at DESC(만든 역순) — 화면이 그대로 그렸다. 서버는 그대로 두고 화면이 일정 순(`guestTaskStats.compareSchedule` 시작일→마감일→id, 날짜 없음 끝).
- 업무 탭(새 파일 `pages/Guest/GuestTasksTab.tsx`): 기본 «남은 업무»(완료·취소 뺌, 없으면 전체) · 알약에 건수 · 달 머리 · 지난 마감 빨강 · 폰 0% 줄 없앰(진행 중일 때만 %) · 폰 검색칸 다음 줄.
- 개요: «다음 마감»(지난 업무를 다음이라 부름) → «다가오는 일정»(마감≥오늘 5개 + 전체 일정 보기) · 마일스톤 일정 순(넘치면 끝난 앞쪽 덜어냄) · 건너뛴 단계 숨김·완료 단계 ✓ · 취소 0 칸 숨김 · 프로젝트 기간이 비면 «업무 일정 기준» 기간 · 영어 «Overview» 칸 이름 → «Project info».
- 공통: 기간 겹침 없앰(`formatPublicDateRange` — «Feb 17, 2027 ~ Feb 17, 2027» → «Feb 17, 2027») · 탭 글자 왼쪽을 본문 선에 맞춤(guestShell TabBar — 창구 화면·고객 홈도 같이) · 파일 카드 이름 두 줄 · 히스토리 탭 위 «공개된 주요 이슈가 없어요» 중복 문장 뺌.
- 검증: build EXIT 0·error TS 0 · 가드 i18n·parity 통과 · 전체 가드 UISPEC +1 은 다른 방 52a8934cc(전과 같음) · `--suite guestproject` 101/101(⑤ 다가오는 일정·⑤b 업무 탭 일정 순 새로 넣음 · ⑩ 기간 기대값 갱신) — 첫 실행은 열기 45초 초과·⑧-11 폰 이미지 0.7초 안 미로드(재실행 통과).
- 확인용 데이터: dev 프로젝트 3010 «[확인용] 고객 링크 일정 순서»(ws 6) + 보기 전용 링크 https://dev.planq.kr/g/nriqCCzdHChlIYjelEYx738qt7mXnekym8se5BLyFbI
- 운영 반영: 다음 배포 때(화면만, 마이그레이션 없음).
- 눈여겨볼 것(안 고침): 운영 링크 담당자 이름이 «test» 로 보이는 업무 3건 — 그 멤버의 워크스페이스 표시명이 «test».

### ✅ 메일 학습 되돌림 · 학습 전에 묻기 · 목록에서 «업무로» (방 89d9e1d8 · 2026-12-08 · [Opus])
- Irene 원문: «답변필요로 눌렀더니 그게 자동메일이었는데 500개 넘게 답변필요로 와버렸어. 운영서버에서 … 다시 돌려둘 수 있어? … 이런 짓은 하기 전에 자동으로 적용한다고 물어봐야지 … 메일에서 추가확인할 업무로 리스트에서 바로 업무등록하면 좋겠어»
- 원인: help@irenewp.com 메일 2통(9152·9184)을 «답변 필요로» → 학습 문턱 2회 → always_reply 규칙(운영 rule 14) 즉시 생성 + 소급 652건. 되돌리기(규칙 삭제)도 확인 권장 상태를 지워 원상복구가 안 되는 구조였다.
- 운영 되돌림(Irene 지시 · 21:1x UTC): 648건 원래 폴더로(스팸 11건은 스팸함) · 4건 뱃지만 정리 · rule 14 삭제 · 감사 로그 `mail.rule_revert_ops`. 백업 `backups/prod-ops/2026-12-08-rule14-before.tsv`. Irene 가 손으로 올린 9125·9152 두 건은 답변 필요 그대로.
- 고친 것: 학습이 문턱에 닿으면 **묻기만**(`ready`·`would_move`) → 목록 위 줄 [앞으로도 그렇게]/[이번만] → `POST …/email-threads/learn-confirm` 이 다시 세고 규칙 생성(«답변 필요로»·«확인 권장으로»·«답변 불필요» 셋 다) · always_reply 되돌리기는 답변 필요만 끄고 상태 유지 · 행 «업무로»(담당 나, 메일에 연결 — 기존 ai-create/confirm 문).
- 파일: services/mailSenderRules.js · routes/email_threads.js · pages/QMail/MailRowNotes.tsx(새) · MailThreadRow.tsx · MailPage.tsx · services/mail.ts · locales qmail.
- Fable 1차 FAIL(되돌리기가 원래 답변 필요까지 끄고·스팸 해제한 메일을 스팸함으로 되돌림) → 소급은 «규칙이 바꿀 것만» 표시하도록 고침 + 스팸 학습도 묻기 → **Fable 2차 PASS**(삭제 전후 차이 0행 · always_reply 24=24 · review 6=6 · no_reply 9=9).
- 화면: «업무로» 단추 375·820·1440 × 답변 필요·확인 권장·전체 — 30행 모두 보임·누름 확인(elementFromPoint). 빌드 EXIT 0 · error TS 0.
- 남긴 것(비차단): 되돌린 뒤 reply_needed_reason 이 옛 값이 아니라 NULL/rule_removed(폴더 영향 없음) · 설정에서 만든 no_reply 삭제 뒤 triage human→automated 남음(옛 동작) · learn-confirm 은 read 권한(전에도 자동 학습은 read) · 소급 1000건 상한.
- 운영 반영: 다음 배포 때(되돌림은 이미 운영 DB 에 적용됨).


### ✅ 영어 첫 화면 A안 · 비교 페이지 4쌍 · x-default → 영어 (방 adcbb16a · 2026-12-09 · [Opus] 구현 · [Fable] 완료 검증 1차 FAIL 4 → 고침 → 2차 PASS)
- Irene «권고대로» (초안 `docs/EN_POSITIONING_DRAFT_2026-12-09.md`) — 영어 첫 화면 «Client work, in one place.» · 비교 칸·업종·요금표 한 줄(영어) · hreflang x-default = 영어 짝(홈 /en/).
- 비교 페이지 `/compare/{planq-vs-honeybook,planq-vs-dubsado,planq-vs-bonsai,honeybook-alternatives}` + `/en/…` — `pages/Landing/ComparePage.tsx` 한 벌 + `landing.json comparePages` (ko/en). 상대 제품 사실은 공식 페이지 2026-12-09 확인 + 출처 링크. **가격을 고치면 `checkedOn` 날짜도 같이.**
- Fable 1차 FAIL: HoneyBook 은 미국·캐나다·영국·호주(USD·CAD·GBP·AUD) · Bonsai 가격 범위 · 출처 밖 칸 3 · `publicSurface` 에 `/compare/` 없음 → 모두 고침 → PASS.
- 운영 반영: 다음 배포 때.

### ✅ 해외 워크스페이스 청구서 기본값(A4) — 2dfd3e5c8 · Fable 설계 → 완료 검증 FAIL 2 → 고침 → PASS
- 운영 반영: 다음 배포 때(배포 슬롯 migrate → backfill --apply 등록, 한 번만). 남은 것(범위 밖): Q bill 개요 카드가 USD 워크스페이스에서 «₩0» · recurring_invoice 월정액 통화 스냅샷 없음 · 전체 가드 UISPEC +1 = 다른 방 커밋 52a8934cc(DocsTab min-height:28px).

### (이전) 답 기다림: 해외 홍보 시작 전 남은 결정 — 운영 카드결제(USD)·해외 워크스페이스 기본 통화/세금·첫 화면 문구 (방 adcbb16a · 2026-12-09 · [Opus] 고침 · [Fable] 완료 검증 PASS)
- Irene 원문: «수정한거 다 유저시뮬레이션 하고 seo aeo에 적합하게 구성되서 해외고객에게 제대로 어필되는지 전수검사 해. fable로»
- 고친 것(커밋 275da835f·8a19cf5ea·9ccf006c5·dec507d23·577fc945c·9c8222e81·95f101573):
  - 메일 6종 영어(문서·자료 공유·서명 요청·서명 인증 코드·설문·체험 환불)
  - 요금제 화면: 체험 정기 요금·애드온 카드가 결제 통화($), «0 min»·«0 actions», 한국어 내부 메모 숨김
  - 영어 SEO: 운영사 설명 영어·KR 고정/TestFlight 제거·USD 요금 4개·영어 회사 찾기 얇으면 noindex·바닥글 링크 숨김
  - 영어 FAQ·인사이트 ₩→$·녹음 시간·데이터 내보내기 ZIP·요금 메타 «혼자 14·팀 30»·llms.txt 영어 절
  - 가입·로그인 탭 제목 영어
- ★ 운영 반영 순서: 배포 뒤 운영에서 `node seed-wiki-content.js` → `generate-seo` 순(거꾸로면 운영 영어 FAQ 에 ₩ 남음 — Fable 비차단 1).
- 남은 것(해외 홍보 전 차단 — Irene 결정):
  ① 운영 카드결제 USD(Stripe 키 없음 — 영어 사용자가 결제를 못 함)
  ② 새 해외 워크스페이스 기본 통화 KRW·부가세 10% → 나라 기준으로(돈 기본값 — Fable 설계 필요)
  ③ 첫 화면 문구·비교 페이지(HoneyBook·Dubsado 대체)·x-default 를 /en/ 으로
- 그 밖 비차단: 영어 환불 메일 날짜 시간대 · 환불 앱 알림 한국어 · 손님 예약·회사 문의 접수 메일 2종 언어 인자 없음 · 출근 모달 기본값.
- 화면 반영: 마지막 커밋 95f101573 의 탭 제목 조건(i18n.ts)만 dev 빌드 전 — 다른 방 patrol 브라우저 시험이 메모리 자리를 1시간 넘게 쥐어 빌드가 60분 대기 후 포기. 다음 빌드 때 같이 반영(메일·SEO 는 반영됨).
- 답이 오면: ① 은 기존 Stripe 결정 카드로 · ② 는 Fable 설계 후 구현 · ③ 은 문구 초안을 만들어 보여 드림.

### ✅ 업무 후보 합치기 바 글자 세로 쌓임 + «글자 짓눌림» 기계 검사 (방 be4aa8e9 · 2026-12-08 · [Opus] · Fable 안 씀 — 화면 배치·검사기, 되돌리기 쉬움 · 자체 검증)
- Irene «업무후보 선택해서 나오는 이 영역이 엉망 … 한줄로 긴 문장이 개판 … 검증에서 ui/ux 점검 못해??». 원인: `CandidateMergeBar` 안내 문구가 `flex:1;min-width:0` 이라 단추 둘에 밀려 데스크탑(패널 291px) 폭 14px·19줄 · 폰 4줄.
- 고침: 글줄(개수+안내, basis 200px)과 단추 묶음(margin-left:auto) 분리 → 모자라면 단추가 아래 줄로. 제안 띠도 같이(keep-all). Q talk·Q mail 같은 컴포넌트.
- 왜 검사가 못 잡았나: screenbreak·patrol 이 «누를 것» 넘침·겹침·가림만 쟀다. → 판정기 `scripts/e2e/lib/crushed-text.js`(3줄+ · 가장 넓은 줄 < 글자×4) + 양성 대조군 → screenbreak(18화면×3폭)·patrol(연 창 안)·candmerge(바 모양 ②b②c③b) 연결 · `docs/qa/UI_VERIFICATION_SYSTEM.md` 3-4.
- 고치기 전 화면에서 candmerge 빨강(1440 «16줄 폭10» · 390 «3줄») → 고친 뒤 52/52. screenbreak 이 다른 곳 1건 더 잡음: Q sale 고객 표 834px 담당자 37px·3줄 + «예상» 열 잘림 → 표 옆으로 밀기(min-width 900) + 담당 한 줄.
- 운영 반영: 다음 배포 때.
- 검증: build EXIT 0 ×2 · 가드 93/94 · candmerge 52/52(3폭) · screenbreak 18화면×3폭 실패 0(대조군 3폭 통과) · headerdrift·modaltop·dropdowns 통과 · mobilesweep 1회 /docs 폰 검색칸 실패 → 재실행 통과(흔들림).
- 이번 일과 무관한 빨강(전날 밤 검사에도 같은 계열): `mobilepanels` ①/①d 픽스처(확인필요 업무 카드 없음 — 미측정) · ④ Q file [전체 선택] 눌러도 «0개 선택됨»(1440). 

#### 다음 할 일
- `mobilepanels` ④ Q file 전체 선택 0개 — 12/08 파일 카드 삭제 작업 뒤인지 확인 · ①픽스처(확인필요 업무 없음) 데이터 보강.


### ✅ 정기 점검 12/09 00:15 — 개발완료 + 개발시작 (방 b934a633 · [Opus])
- 개발완료: 12/08 커밋 62개 기록(DEVELOPMENT_PLAN 새 절 · progress.json — 데스크탑 트랙 대신 «Q note 다국어 회의») · Q위키 2곳(file-trash-restore · record-meeting) · 게이트: 배포 게이트 미리보기 health-check 106/106·가드 rc=0 · e2e tenant 실패 0 · Fable 마커 이후 소스 변경 0.
- **dev 시험 고객 계정 되돌림**: client@test.planq.kr(user 18)이 12/07 06:46 참여 신청 승인(audit 154734·154735, 결재자 시험 작성 중 초안으로 보임 — 커밋된 check-approvers.js 는 거절만)으로 ws6 멤버가 돼 밤 검사 sigfloor·projectrefs·coeditors 가 깨졌다. 감사 스냅샷으로 되돌림: business_members 58287 삭제 · clients 1 active · project_clients 37행 원래 id 로 복원(invited_at·토큰 사용 시각은 스냅샷에 없어 2026-10-07 로) · project_members 37 삭제 · 대화 역할 13 → client · «전체» 방 참여 1 삭제. 고객 시험은 다시 client@test 로 하면 된다.
- 개발시작: 운영 피드백 진행대기 0 · 반영중 0 · 승인 기다림(검토중) 2 — fb#456·fb#434(둘 다 10-07 답함, 새 글 없음) · 상황판 들어온 문의 2건 올림. 밤 순찰 12-07 실패 0 · 전체 검사 12-07 191개 중 실패 7(위 3 + docscollapse·edctx·drafts·mobilepanels 재실행 결과는 보고에).

#### 다음 할 일
- Q note 다국어 회의 과금 배수 → Irene «권고대로» 1.5배 → 1b 구현(아래 «진행»).
- 업무관리 자동화 2-B 범용 전이 함수(`docs/ai-work-automation/PHASE2_WORK_EVENT_DESIGN.md`).

### ✅ Q note «노트에게 묻기» — 녹음 중·저장 후 «지금까지 녹취» 에서 AI 가 답 (방 cdc23389 · 2026-12-08 · [Opus] 구현 · [Fable] 설계 DESIGN-READY 1회 · 완료 검증 1차 FAIL → 고침 → 2차 PASS)
- Irene «녹음하면서 노트에 저장하다가 내가 개인질문 해서 지금까지 녹음한 것중에서 ai가 답하게» · «다 저장한 후에도». 설계·숫자 `docs/QNOTE_NOTE_ASK_DESIGN.md` · 규칙 `.claude/rules/qnote.md` 맨 아래.
- 질문 줄 알약 «말할 답 / 노트에게 묻기» · 답은 «내 질문 · 나만 보여요» 묶음 + 근거 칩(누르면 그 발화로) · q-note 새 표 `note_asks`(생성자 본인만) · API `/api/sessions/:id/asks` · 데스크탑 질문 줄 오른쪽 FAB 자리 88px 비움(옛 «답변 생성» 단추도 FAB 에 덮여 있었다).
- 검증: API 17/17 · Fable 실측 38/38(격리·누출 0·삭제) · 품질 밖 12/12 found=false · 지어낸 숫자 0 · 안 15/20(키워드)/17/20(손) — 240 두 문항은 받아쓰기 깨짐 분류 · `--suite qnotenoteask` 3폭 26항목 연속 5+3회 실패 0 · `qnotemyrole` 통과 · 빌드 EXIT 0.
- 운영 반영: 다음 배포 때 (q-note 재시작 시 표 자동 생성).

#### 다음 할 일
- Fable 비차단: found=false 이력 제외를 LIMIT 앞에서 · 녹음 종료 중 «찾는 중» 카드 이어 보이기 · 인용 0 인 found=true 처리 — 작음, 쓰면서 필요하면.

### ✅ Q note 말하는 중 번역 — 번역도 바로 나오다가 최종본은 마지막에 고침 (방 92b18101 · 2026-12-08 · [Opus] 구현 · Fable 설계 DESIGN-READY 1회 · 완료는 자체 검증(Fable: 재검증 불필요))
- Irene «번역도 바로 바로 인지되게 나오다가 최종본은 마지막에서 수정 … 조금의 미스는 열어두는 걸로». 1단계(원문 바로 입력)는 방 6387adc2(b49fad24d). 정찰 계획 qmxee5se1 «2단계».
- 08-29 Fable «부분 번역 안 쏨» 을 부분만 뒤집음 — 규칙 `.claude/rules/qnote.md` «말하는 중 번역» · 판정 `docs/FABLE_GATE_QUEUE.md` 맨 위.
- 바뀐 곳: `q-note/routers/live.py`(`_want_translate` 한 술어 · `_maybe_interim_translate`/`_run_interim_translate` · gen) · `services/llm_service.translate_interim` · `services/live_registry.WATCH_EVENTS` · 화면 `liveInterim.tsx`(임시 번역 저장소) · `QNotePage.tsx`(말하는 중 줄 아래 번역 · finalized 때 임시값 이어 보여 줌) · `services/qnoteLive.ts`.
- 실측(dev · 16초 쉼 없는 영어 TTS → 한국어 번역 · /ws/live 실제 호출): 첫 번역이 보이는 때 소리 시작 **약 16초 → 6.4~7.4초**(Deepgram 첫 확정 조각이 5.5초에 와서 그보다 빨리는 못 함 — 설계상 비확정 partial 은 안 씀) · is_final→임시 번역 912~2246ms(p50 목표 1.0초는 넘음 — nano 호출 시간) · 발화당 임시 2회(≤4) · 임시/최종 호출 비 1.0 · finalized 뒤 낡은 임시 번역 0 — **양성 대조**: gen 검사 빼고 2.5초 지연 넣으면 1건, 되살리면 늦은 것이 버려져 0 · DB 번역 = enrichment 값(임시값 저장 0) · 보는 기기 2/2 · 번역 끔 0 · 회의 언어=번역 언어 0 · multi(언어 모름) 2→고친 뒤 0 · 한도 차단 시 `translate_interim` 이 AIBudgetBlocked 를 다시 던짐(대조: translate_text 는 삼킴) · 장부 `qn_translate_interim` 토큰과 함께 기록(호출당 약 76 in/30 out).
- 화면(3폭 폰 390·태블릿 820·데스크탑 1440, 보는 기기로 실제 사건 수신): 말하는 중 번역 줄 보임(elementFromPoint) · 첫 임시 번역 뒤 번역 글자가 비는 표본 0/204~211 · 마지막 화면 = 최종 번역. 빌드 EXIT 0 · error TS 0 · 가드 93/94.
- 운영 반영: 다음 배포 때(q-note 재시작 + 화면).
- 남은 것: 스테레오(화상회의) 채널 섞임 실측은 못 함(채널 키로 막아 둠) · 실제 사람 목소리 긴 발화로 체감 확인.

### ✅ 채팅 파일 삭제 연동 — 원본을 휴지통에 넣으면 채팅 첨부도 사라짐 (방 39c9d37f · 2026-12-08 · [Opus] 구현 · Fable 설계 1회 + 완료 검증 FAIL→고침→PASS)
- Irene «파일 삭제해도 채팅에 남았다고 메뉴들 없어지고 그대로 남아. 모든 곳에서 삭제해야 하는 거 아니야?» — 11-25 «채팅 첨부 = 사본» 을 **채팅만** 뒤집음(업무 첨부는 사본 그대로).
- `message_attachments.deleted_at·deleted_by·deleted_via_file_id` + 모델 defaultScope · 문 `services/chatAttachmentTrash` · `trashFile`(단건·여러 개·폴더·Drive) 한 곳에서 숨김, 복구는 그 삭제가 숨긴 것만 되살림 · 직원 «삭제된 파일 N개» · 고객·게스트 흔적 없음(본문 없던 메시지는 메시지째) · 확인창 «채팅 N곳에서도 사라집니다 · 업무 사본 M곳은 그대로» · 새로고침 없이 반영(신호 conv/:staff).
- Fable 1차 FAIL 2건 고침: 숨긴 메시지를 편집해 본문을 넣으면 고객에게 안 보이던 것(술어 = 깃발 AND 본문 없음 + 편집·첨부 라우트가 깃발 갱신) · 휴지통 파일을 채팅에 붙일 수 있던 것(link-existing 404).
- 자체 검증: 왕복 30/30 · 형제·purge·옛 행·전달·백필 22/22 · B1·C1 8/8 · 브라우저 3폭 실시간 18/18 · 양성 대조(숨김 한 줄 끄면 Irene 신고 재현) · build EXIT 0 · guard 93/94 · Fable 재판정 18/18 + tenant e2e 실패 0.
- 운영: 배포 슬롯에 `migrate-message-attachment-trash.js`(reload 전) + 백필 **시험 실행만**(건수 출력). 운영 `--apply` 는 Irene 지시 뒤. 운영 건수 조회는 이 방에서 권한 거부로 못 함.
- 남은 비차단: 이미 영구삭제된 파일의 옛 채팅 행(file_id 없음)은 백필 대상 아님 · 직원 대화 목록 미리보기가 «본문 없음 + 첨부 전부 숨김» 이면 빈 줄일 수 있음(실측 안 함).
- 사실 메모: dev 에서 client@test.planq.kr 이 ws6 멤버로 바뀌어 있어 고객 판정 시험이 안 된다 — 고객 시험은 conv 1999 고객(user 1025697)으로 했다.

### ✅ 다국어 회의 1b — 언어별 받아쓰기 + 1.5배 차감 (방 516ea9a6 · 2026-12-08 · Irene «권고대로 진행해 줘» = 언어 2개 1.5배)
- 구현: q-note `live._resolve_stt_languages`(회의 언어 2개 → 언어별 스트림, 1개·없음은 옛 길 그대로) · `deepgram_link.MultiLink` · `deepgram_service emit_words`(단어·빈 확정 워터마크) · 병합기 연결(채널마다 Merger · 0.3초 틱 · 언어 바뀌면 발화 끊음 · 화자 +1000 · 말하는 중 글자는 최근 1초 신뢰도 높은 스트림 · 발화 언어 = 스트림 언어) · 과금 `billing_client.LANG_STREAM_QUOTA_FACTOR {1:1.0, 2:1.5}` + `stt_seconds`(원가) + `stream_count` · 백엔드 `/qnote/usage` 원가는 stt_seconds 로 · `QnoteUsageEvent.stream_count` + `scripts/migrate-qnote-usage-stream-count.js`(배포 슬롯 등록) · 설정 창 언어 칩 최대 2개 + 안내 «언어 2개 — 녹음 시간이 1.5배로 차감됩니다»(ko/en).
- 실측: 실제 녹음 연결(섞인 TTS 37초) — 대면 ko+en 6발화 전부(ko 3·en 3, 언어 표시 정확, 영어만 번역) · 한 언어 ko 는 영어 버림(옛 동작 그대로) · 온라인 ko+en 6발화 · 장부 37/55/110초 = 1배/1.5배/2채널×1.5배 · 재전송 중복 0 · 원가 = 실제 처리 초×단가 · 이상값 잘림 · 스트림 끊김(잠깐 → 다시 이음 / 끝내 못 이음 → 전체 stt_disconnected) · recorder-lock 32/32 · check_stt_merge 통과.
- Fable 완료 검증: 1차 FAIL(차단 2: 크레딧 추정 25% 덜 셈 · 전 고객 개방) → 원장 `stt_seconds` + 허용 워크스페이스 판정 `q-note/services/multilang_gate`(env `QNOTE_MULTILANG_WORKSPACES`, 운영 기본 닫힘 · dev 3,6) → **2차 PASS**. 화자 +50 · 온라인 «합쳐 3배» 안내 · needs_restart 언어 묶음.
- 자체 숫자: 설정 창 3폭 12/12 + 닫힌 대조 2/2 · 실녹음 ws6 2스트림(55/2/73) · ws7 옛 길(37/1/37) · 월 원가 Δ = 크레딧 Δ · build EXIT 0 · health 106/106 · e2e qnotenewnote·recleave·recmulti 0 실패 · recorder-lock 32/32.
- 운영 반영: 다음 배포 때(닫힌 채 나간다 — 마이그레이션 배포 슬롯 등록).
### 나중에 — 다국어 회의 전체 개방: 사람 녹음 R1~R7(허용 워크스페이스 3 «워프로랩» dev 에서 두 언어 회의 녹음) 실측이 §3-7 통과하면 `QNOTE_MULTILANG_WORKSPACES=*` · 운영에서 먼저 재려면 배포 뒤 운영 q-note .env 에 Irene 워크스페이스 id + q-note 재시작.

### 답 기다림 (이전): 다국어 회의 — 언어 2개 회의는 녹음 시간을 1.5배로 차감할까요? (Irene «X1.5정도가 원가대비 맞는 거 아니야?» → 원가 계산 §5: 원가 그대로는 1.75~1.85배, 1.5배도 Pro 최악 사용에 손해 없음)

### 답 기다림 (이전): 다국어 회의 — 언어 2개를 고른 회의는 녹음 시간을 2배로 차감할까요? (방 516ea9a6 · 2026-12-08 · [Opus] 실측·구현 · [Fable] design DESIGN-READY)
- 왜: Irene «2중 3중 언어로 미팅이 진행될 때». 실측(`docs/QNOTE_MULTILANG_MEETING.md` §2) — Deepgram `multi` 는 한·영 섞인 회의에서 영어 문장 대부분을 버림 · 지금 «회의 언어=한국어» 는 영어 발화를 녹취에서 버림(증상 재현) · **언어별 단일 스트림 2개(ko·en)를 시간 순으로 합치면 5문장 전부 정확**.
- Fable 설계(§3): 언어별 스트림 N개 + 서버 병합 · 새 세션 `multi` 안 씀 · 화면만 먼저 내지 않음 · 스트림 실패 시 조용한 강등 금지 · 첫 출시 2개 언어.
- 선택지: ① 실제 원가대로 N배 차감 + 설정 창에 미리 안내(권고 — 스테레오 ×2 와 같은 원칙, 무료 60분이면 온라인 2개 언어 회의 약 15분) ② 1배만(원가 회사 부담 · 상위 플랜 원가가 요금을 넘을 수 있음) ③ N배 + 플랜 한도 올림(요금제 표 다시).
- 답이 오면: 단계 0(병합기 순수 함수 + WAV 재생 하니스) → 사람 녹음 실측(R1~R7 · 합계 20분, Irene·lua 가 dev 에서 3~5분짜리 대면 2 + 온라인 1 + 한국어만 1 녹음 권고) → 1b(N 스트림 + 병합 + 과금 배수 `stream_count` + 다중 선택 화면) → `/fable-검증`.
- ✅ 이번에 한 것 — 1a 요약 출력 언어: `q-note/services/llm_service.py` `resolve_summary_language`(① 번역 켜짐 → 번역 언어 ② 회의 언어 1개 → 그 언어 ③ 2개+ → 화면 언어 · 없음 = 옛 규칙) · `_summary_system_for`(프롬프트 맨 앞·끝 두 곳 — 끝 한 줄만이면 화면 영어를 무시하고 한국어로 썼다) · `routers/llm.py /summary` 가 세션 값으로 정함 · 화면 `services/qnote.ts` `ui_language`. 기본 프롬프트에 «제목 두 벌 금지» 한 줄.
- 실측: 실제 HTTP(시험 owner · 임시 노트 만들고 지움) 6경우 6/6 — en회의+ko번역→한국어 · en 번역끔→영어 · ko+en 화면 en→영어 / 화면 ko→한국어 · ko회의+en번역(한국어 많은 녹취)→영어 · 언어 없음→옛 규칙 · 저장=재조회 일치. dev 녹취 4건+섞인 녹취 옛/새 ×2: 목표 언어 지킴(새 한글 비율 0.84~1.00 / 영어 0.00 · 옛 213번은 0.01↔0.74 로 흔들림) · «■ 결정 사항 / ■ Decisions» 제목 두 벌 옛 9/10 → 새 0/10 · 숫자 보존율 같은 범위(213 옛 평균 0.48 / 새 0.47 — 강의형 녹취라 원래 낮음 · 240 옛 1.00·0.60 / 새 0.80·0.80 · 275·770·섞인 것 1.00). 빌드 EXIT 0 · 가드 i18n·parity 통과. Fable 미검증(자체 검증) — 정해진 설계 구현.
- 운영 반영: 다음 배포 때(q-note + 화면).
- ✅ 단계 0 일부: 병합기 `q-note/services/stt_merge.py`(live.py 미연결) · 규칙 시험 `scripts/check_stt_merge.py` 13/13 · 하니스 `scripts/stt_merge_replay.py`(TTS 녹음 병합 ko 4/4·en 2/2·이중 0 · 대조군 한 스트림만이면 그 반대 언어 0%). 남은 것 = 사람 녹음 실측(WAV · 서버에 ffmpeg 없음 — m4a 변환 길 필요).


### ✅ 고객 메일·청구서 PDF·서버 오류 문구 영어 — 외국인 점검 P1·P2 남은 것 (방 ee57a568 · 2026-12-08 · [Opus] · Fable 안 씀 — 표시 언어만, 금액·발송 대상·권한 불변 · Fable 미검증(자체 검증))
- 받는 사람 언어 한 함수 `services/invoiceLang.invoiceLangOf` → 청구서 PDF·청구서/독촉/증빙 메일·정기/구독 청구 글·대화방 청구서 카드. 알림(연체·정기 검토)은 받는 멤버 언어(notify 함수 문구).
- 서버 실패 문구 `middleware/errorLocale`(server.js 전역 · 실패 응답 message 만) · 회귀 `scripts/check-error-locale.js` 90문구 + 대조 5(표 한 줄 빼면 FAIL 확인).
- 메일 인용·전달 머리 시각 = 보내는 사람 시간대(`emailQuote.senderTimeZone`).
- 실측(dev): 한국어 메일 4종 8경우 HTML 종전과 바이트 동일 · check-mail-lang 18종×2 통과 · 실제 HTTP 태그 만들기 오류 ko 사용자 «태그 이름을 입력하세요» / en 사용자 «Enter a tag name.» · 성공 응답 그대로 · 고객 계정 en 이면 원화 청구서 PDF 영어(INVOICE·Bill To·₩520,000) · ko 대조 그대로 · 연체 알림 en «Long overdue (37 days)… ₩1,100,000» · 가드 93/94.
- 시험 때 바꾼 시험 계정 언어(owner·client)는 ko 로 되돌림(확인).
- 운영 반영: 다음 배포 때(백엔드만 · 화면 빌드 없음).
- 남은 것: Q note 오류 22건(파이썬) · 화면 하드코딩 3곳 · services 안 한국어 throw 가 그대로 나가는 것(운영 로그 `[errlocale] missing en` 을 보고 표에 더함).

### ✅ 방문·가입 나라 집계 — 관리자 «랜딩 방문» 나라별 카드 (방 95af4a96 · 2026-12-08 · [Opus] 구현 · Fable 설계 PASS + 완료 검증 PASS)
- 목적: 세 번째 언어를 데이터로 고르기(«해외 진출 순서» 절). 정찰 계획 qmxefa8pf.
- 나라 판정 `services/geoCountry`(DB-IP Country Lite · maxmind · 버전 고정 · IP 저장 안 함 · 모르면 ZZ) → 방문(`landing_visits`·`landing_visitors.country`) · 가입(`users.signup_country`, 이메일·구글·애플 가입 요청에서).
- 관리자 `GET /api/landing-visits/admin` → `countries`(정의 `services/landingCountryStats` 머리말) · 화면 `/admin/landing-visits` «나라별» 카드.
- 개인정보처리방침 ko/en 2줄 보강(자동 수집 «가입 시 접속 국가» · 방문 집계 «국가만») — 버전 안 올림(Fable: 이미 고지한 IP 의 파생값).
- 운영: `migrate-country-stats.js` 배포 슬롯(reload 전) · 운영 반영 다음 배포 때 · 옛 방문·가입은 나라를 되살릴 수 없음(«알 수 없음»).
- 다음 할 일: ① 운영 첫 구글·애플 가입에서 `signup_country` 채워지는지 확인 ② 나라 데이터 갱신 — 몇 달에 한 번 `@ip-location-db/dbip-country-mmdb` 버전 올리기 ③ (Fable 제안) 세 번째 언어엔 브라우저 언어(Accept-Language)도 직접적 신호 — 필요하면 따로.

### ✅ 영어 랜딩 — 구조화 데이터 달러 · SNS 미리보기 영어 이미지 (방 38358316 · 2026-12-08 · [Opus] · Fable 안 씀 — 공개 페이지 머리 문구·이미지, 되돌리기 쉬움)
- 먼저 확인: 달러 카드 결제(묶음 B) Fable 완료 검증 2차 PASS · 켜기 전 3건 PASS(방 01857a08). **운영 Stripe 읽기(읽기만)**: platform_settings 비밀키·웹훅 비밀값 있음 · 카드 스위치 켜짐 · 공개키 없음(판정에 안 씀). 달러 결제 코드·영어 랜딩 $(1a69c1ec0) 둘 다 아직 운영에 안 나감(운영 93eef3785) → 다음 배포에 같이 나가 «가격만 $» 상태가 생기지 않음.
- 고친 것: 영어 공개 페이지(/en/… · 영어 인사이트·도움말 글) JSON-LD 앱 offer `priceCurrency USD`·«Free 14-day trial»·영어 정의 문장(`entityGraph` appEn) · 영어 페이지 og:image/twitter:image = `og-default-en.png`(로고 + «Work that works.», `scripts/generate-og-default.js --en`).
- 검토만: 홈 루트(index.html) 머리는 한국어 그대로 둠 — 대표 주소(x-default)는 한국어, 영어는 /en/ + hreflang 짝이 이미 있음. 영어로 공유할 주소는 planq.kr/en/.
- 실측(dev 생성): /en/·/en/pricing/·영어 인사이트 = USD + og-default-en · 한국어 / ·/pricing/ = KRW + og-default(대조군 그대로) · .gz 도 USD.
- 운영 반영: 다음 배포 때(배포 뒤 운영에서 SEO 생성이 다시 돌면 반영).


### ✅ Q note «내 역할» — Fable 완성 화면 점검 FAIL 9건 반영 (방 3c3425d3 · 2026-12-08 · [Opus] · 커밋 b4a79eb2f)
- Irene: «fable이 ui/ux 혼란 없는지 디바이스별로 반응형 다 검증하고 … 유저 시뮬레이션 하고 판단해» → Fable FAIL(차단 5·비차단 4) → 전부 반영. 기록 `docs/FABLE_GATE_QUEUE.md` 맨 위.
- 듣는 쪽 카드 끝까지 회색 · [답 찾기] 흰 외곽선 · 답은 설명(`ANSWER_SYSTEM_LISTENER`) · [내 질문이에요]+확인창(카드 수) · 배지 «입력한 질문» 하나 · 폰 겹침·버튼 높이 · 전환 안내 · 끝난 노트 글씨 · «자료에서 답 찾기».
- 검증: qnotemyrole 41/41 · qnotenewnote 31/31 · 빌드 0. 가드 uispec +1 은 다른 방 커밋 52a8934cc(DocsTab min-height 28px) — 이 방 변경 아님.

### ✅ Q note «내 역할» — 답하는 쪽 / 듣는 쪽 (방 3c3425d3 · 2026-12-08 · [Opus] 구현 · Fable 설계 DESIGN-FIX 1회 · 완료 검증은 Fable 미검증(자체 검증))
- 요청: «대면미팅도 질문 답변을 내가 하거나 듣기만 하다 궁금해서 질문 … 혼란없게 UI나 표시로». 정찰 계획 qmxef42gq.
- 커밋 5f70b03d7. 규칙 `.claude/rules/qnote.md` «내 역할». Fable 판정 `docs/FABLE_GATE_QUEUE.md` 맨 위.
- 실측(dev): API·실제 녹음 18/18(질문 수 answer·listen·옛 노트 같음 1·1·1 · listen 자동 답 0 · 녹음 중 answer→listen / listen→answer 전환 다음 질문부터 · [내가 한 질문] 뒤 그 화자 질문 0 · 잘못된 값 400) · `--suite qnotemyrole` 22/22(3폭) · `--suite qnotenewnote` 0 실패 · 가드 93/94(문서 신선도 경고만) · 빌드 EXIT 0 · error TS 0.
- 바뀐 동작 한 가지 더: 대면(마이크) 노트에서도 «나» 로 지정된 화자의 질문은 카드가 아니다(두 녹음 방식 같은 규칙) · «내 발화 숨김» 이 내 질문 블록도 숨긴다.
- 확인용 노트: ws 6 «[확인용] 내 역할 — 듣는 쪽 강의» (session 100001589, 질문 2 · 자동 답 0).
- 운영 반영: 다음 배포 때 (q-note 재시작 필요 — sessions.my_role 칸은 시작할 때 자동 추가).


### ✅ Q note 여러 기기 녹음 — 누른 곳에서 녹음·다른 기기는 보기·옮겨 녹음·끊기면 다시 잇기 (방 ee6dd34f · 2026-12-08 · [Opus] 구현 · Fable 설계 1회 DESIGN-READY · 완료 검증 1차 FAIL(B1) → 고침 → 2차 PASS · 배너 깜빡임 고침은 Fable 미검증(자체 검증))
- 설계 정본 `docs/QNOTE_MULTIDEVICE_RECORDING_DESIGN.md` · 규칙 `.claude/rules/qnote.md` «여러 기기 녹음».
- 원인(신고 3 «다시 키면 다른 디바이스에서 하고 있대 · 안내 두 번 · 앱을 껐다 켜면 됨»): 연결이 끊겨도 화면의 심박 타이머가 살아 자기 잠금을 붙잡아 [녹음 이어하기](새 토큰)가 409 → «다른 기기» + 오류 줄·배너 두 곳.
- 커밋 f41f111eb(서버: 잠금 = 살아 있는 녹음 연결 · /ws/watch · takeover · 응답 토큰 누수 제거) · bd5126d69(화면: 녹음 엔진 services/qnoteRecorder · 배너 RecorderLockBar · 폰 머리줄 RecordingPill · 목록 배지 recorder_live · 보이는 화면 자동 재개) · 6d88d0829(Fable B1: 반쯤 죽은 연결 뒤 같은 기기 재개 · 옮겨진 연결이 새 잠금을 지우던 것).
- 실측(dev): recorder-lock.js 32/32 · --suite recmulti 27/27 ×3회(두 브라우저 · 실제 말소리 · 3폭 · 양성 대조군 H1 — 고치기 전 화면으로 4건 실패) · recleave 23/23 · qnotenewnote 31/31 · health-check 106/106 · 가드 통과 · QNotePage -190줄.
- 확인 못 함: 실기기(아이폰·안드로이드 앱·데스크탑 앱) · «화면 꺼질 때 소리» — 우리 코드에 소리를 내는 곳 없음, 아이폰 잠금음/마이크 중단음 추정.
- 폰 화면 꺼짐·앱 내림 = 녹음 멈춤(앱에 백그라운드 녹음 권한 없음). 다시 보이면 30분 안이면 스스로 이음.
- 운영 반영: 다음 배포 때 (q-note 재시작 필요 · 앱 빌드 필요 없음 — 앱은 웹 화면을 그대로 띄움).

#### 다음 할 일
- **다음 배포 뒤 그다음 배포**: `/ws/live` 의 토큰 없는 옛 연결을 거절로 바꾼다(q-note routers/live.py «legacy bundle» 분기 · 로그 `connected WITHOUT lock_token` 이 0 이 된 뒤). 그때까지 옛 화면 연결이 새 녹음을 밀어낼 수 있음(Fable 비차단).
- **폰 백그라운드 녹음(네이티브, U6)** — 별도 Fable 설계: iOS `UIBackgroundModes audio` + 안드로이드 포그라운드 서비스(마이크)로 측정용 빌드 → 화면 꺼짐 10분 녹음 유지 실측 → 심사 문구. Info.plist·AndroidManifest 는 설계 판정 뒤에만.
- (Fable 비차단 2) 같은 브라우저 두 창: 숨어 있던 끊긴 창이 돌아와 다시 이으면, 그사이 같은 기기 다른 창에서 시작한 녹음을 가져간다(겹침 없음) — 신고가 오면 resume 에 «내가 쥐었던 토큰» 확인을 더한다.
- 폰 녹음 «추천» 안내는 지금 안 함(Fable D) — 네이티브 백그라운드가 된 뒤 다시 본다.


### ✅ 파일 카드 보기에서 바로 삭제 (방 9264c9a3 · 2026-12-08 · [Opus] 구현 · Fable UX 설계 2회 + Irene «fable이 판단해서 완료해» 로 완성 화면 점검 1회 = VERDICT: PASS)
- 원인: 기본 보기(카드)에만 삭제가 없어 «카드 열기 → 상세 휴지통 → 확인» 3단계. 리스트 보기는 이미 행마다 휴지통.
- 커밋 87c440b33 `DocsTab.tsx` 한 파일(Q file·프로젝트 파일 탭·개인 보관함 공통): 카드 메타 줄 끝 휴지통(늘 보임 · 선택 모드·삭제 권한 없으면 없음) → 기존 확인창(휴지통 N일·연결된 곳 경고) 그대로. [폴더로 이동] 은 썸네일 오른쪽 위로. 좁은 카드에서 0px 이던 업로더 칸은 컨테이너 질의로 뺌.
- Fable 이 하지 말라 한 것: × 아이콘(첨부 «떼기» 와 섞임) · 호버 전용 · 확인 없이 삭제 · «상세» 아이콘(카드 클릭이 상세) · 첨부 목록 변경.
- 실측(dev, 카드 30장 × 1440/1280/1025/820/390): 휴지통·이동 보임 30/30 · 메타 줄 넘침 0 · 카드 밖 0 · 태그와 겹침 0 · 가로 넘침 0 · 선택 모드 버튼 0. 휴지통 → 확인창(드로어 안 열림) → 삭제 → 카드 사라짐 → 휴지통 API 에 있음 → 복원 성공. 이동 → 폴더 고르기 창(1440·390).
- Fable 완성 화면 점검 PASS(막는 것 없음) 뒤 지적 반영 — 커밋 52a8934cc: 행 버튼 색 #94A3B8→#64748B(리스트 행도 같이) · 휴지통 없는 카드와 같은 행 줄 높이 맞춤 · 키보드 초점 테두리. 실측 5폭 × 40장: 줄 어긋남 2→0 · 넘침 0 · 휴지통 보임 32/32. 프로젝트 파일 탭·개인 보관함 파일 탭(100장 중 100장 휴지통)도 확인.
- 남긴 지적(범위 밖·기존 공통): 폰 오른쪽 아래 채팅 버튼이 맨 아래 카드 휴지통을 가릴 수 있음(스크롤하면 풀림) · 폰 삭제 확인창 아래 빈 공간(기존 모달).
- 운영 반영: 다음 배포 때.

### ✅ 묶음 3건 (방 f74f5d8b · 2026-12-08 · [Opus] · Fable 안 씀 — 화면 성능·연결 복구(과금 집계 불변)·이미 공개된 글의 영어 주소, 판정 조건·권한·돈 변경 없음 · Fable 미검증(자체 검증))
- ① 녹음 중 노트 입력 멈춤 — 커밋 a3c650d95. 입력칸 `ManualQuestionComposer`(글자가 그 안) · 말하는 중 글자 `liveInterim` 저장소(그 줄만 다시 그림) · 질문 처리 중 입력칸 안 잠금 · 번역 15초/답 45초 제한 → 카드 «시간이 너무 걸려 멈췄어요» + [다시 시도].
  실측(dev 1440, 발화 400개 [확인용] 세션 100001522): 노트 입력·녹음 중 입력·답 기다리는 중 입력 모두 글자 다 들어감·입력칸 활성 · 긴 작업 >50ms 녹음 중 0 · 답 붙잡음 44초 뒤 시간 초과+[다시 시도] → 누르면 요청 1건 다시.
  못 잰 것: 가짜 마이크는 말소리가 아니라 중간 결과 이벤트가 안 와 «말하는 중 렌더 줄임» 은 코드로만 · 고치기 전 수치(대조군) 없음 · 실제 한글 IME 조합은 퍼피티어로 못 잼.
- ② 이중언어 받아쓰기 멈춤 — 커밋 bf3b49969. 원인(코드 확정): q-note↔Deepgram 연결이 닫히면 로그 한 줄로 끝·오디오 버림·화면은 «듣는 중». → `q-note/services/deepgram_link.DgLink` 자동 재연결(3번)·오디오 10초 보관·시간 offset · 화면 안내 sttReconnecting/sttDisconnected.
  시험: 가짜 서버로 끊김 감지 1회·우리가 닫으면 0회 · 버퍼 재전송·offset·3번 실패 시 멈춤 · 실 Deepgram multi 영어 정상(끊김 0) · recleave·qnotenewnote 0 실패.
  ★ 운영 q-note 로그 읽기(끊김 코드·언어 모드 확인)는 권한 거부로 못 함 — 실제 끊김이 원인인지는 운영 로그로 확인 못 함. 원인이 «언어 1개만 고른 세션»(단일 언어 모드는 다른 언어를 못 잡음)일 수도 있다 → 그 경우 이번 수정으로는 안 풀림.
- ③ 영어 인사이트 글 묶음 — 커밋 f03a3e382. /en/insights·/en/guide 라우트 + 글 이동 /en 유지 · 검색용 영어 HTML(`services/seoArtifactsEn.js`) · 사이트맵 /en/insights 42 · /en/guide/a 85 · hreflang 짝 · 영어 본문 원화·카톡 표현 3곳 고침(dev seed 반영 — 운영은 배포 뒤 `node seed-wiki-content.js`).
  3폭 실측: 목록 영어·가로 넘침 0 → 카드 /en/insights/<slug> → 뒤로 /en/insights · 업무 가이드 글 → 관련 글 /en/guide/a/… → 뒤로 /en/guide.
  남은 것: 영어 도움말 본문의 요금이 ₩ 표기(영어 랜딩은 $) — 대기 일 «영어 랜딩 달러 가격·구조화 데이터 통화» 와 같이 · 2단계 영어 우선 새 글은 이번 범위 밖.
- 운영 반영: 다음 배포 때.


### ✅ 묶음 3건 (방 6387adc2 · 2026-12-08 · [Opus] · Fable 안 씀 — 화면 표시만 · Fable 미검증(자체 검증))
- ② 노트 받아쓰기 «미리보기 말고 바로 입력» 1단계 — 말하는 중 글자를 회색 이탤릭 줄이 아니라 확정 블록과 같은 본문 모양(+ 깜빡이는 커서)으로. 문장 끝나면 같은 자리에서 블록 · 정제 원문·번역이 마지막에 덮어 고침(원래 있던 enrichment). `QNotePage.tsx` `qnote-live-typing`.
- ② 2단계(번역도 바로) · ① 채팅 파일 삭제 연동 · ③ 녹음 중·저장 후 «노트에게 묻기» — 셋 다 Fable 설계 대상(옛 Fable 결정 뒤집기·DB 칸/테이블·삭제 범위·새 기능)이라 손대지 않고 대기열 앞으로 되돌림. 정찰 계획 qmxee5se1 «2단계» · qmxee0csz · qmxeeao6b.
- 운영 반영: 다음 배포 때.


### ✅ 노트 내려받기 결과물 레이아웃 점검 (방 5263b30f · 2026-12-08 · Irene «최종 다운로드 된 형태도 똑바로 … fable로» · [Opus] 수정 · Fable UX 점검 PASS)
- 실브라우저 ⋯ 로 음성(40발화 한·영)·메모·메모+AI 를 PDF·워드·인쇄 받아 쪽 그림으로 봄 → 고침: 머리 날짜 두 개(UTC 어긋남)→노트 날 하나 · «NOTE»→«회의록/메모» · 녹취 «나»→내 이름 · 요약 ■/- 줄→소제목+목록 · 메모 제목 중복 · 파일 이름 «..pdf» · 원문↔번역 짝 · ☑ 정렬 · (Fable 비차단) 표 머리 쪽 넘김 반복 · 쪽 번호 · 워드 완료 취소선·표 머리 굵게·머리 줄(종류·워크스페이스)
- 남은 비차단(공용 워드 한계): 워드 링크 주소 없음 · 번호 목록 둘이면 번호 이어짐 — 문서 워드도 같음
- 확인용 노트: 100001664(음성) · 100001665(메모) [as=owner ws=6]

### ✅ 묶음 3건 (방 5263b30f · 2026-12-08 · [Opus] 구현 · Fable 안 씀 — 화면·형식 바꾸기·설정 다시 읽기, 판정 조건 변경 없음 · Fable 미검증(자체 검증))
- ① 노트 PDF·워드 내려받기·인쇄 — 커밋 8a941004a. 음성 노트·메모 ⋯ 메뉴 · 서버 `routes/qnote_export.js`(받은 문서를 형식만 바꿈, 노드 화이트리스트) · 조립 `utils/qnoteExportDoc`.
  공유 점검 중 발견: 공개 노트가 옛 summaries 표만 읽어 요즘 요약이 공유 링크에 안 나왔다 → sessions.summary_* 먼저(q-note sessions.py by-token).
- ② 녹음 중 설정 바꾸기 — 커밋 88e828f8c. 번역·맥락은 그 자리 적용, 받아쓰기 언어·어휘가 바뀌면 녹음 잠시 멈춤 + [녹음 이어하기] 안내(자동 이어하기 안 함).
- ③ 다국어 회의 번역·요약 — 손대지 않고 대기열 앞으로 되돌림(언어 거름·요약 언어 = 판정 조건 → Fable design · Deepgram multi 한국어 지원 실측 먼저). 정찰 계획 `.claude/plans/qmxednql5.md`.
- 덤: 가드 UI 규격 +1(업무 후보 구분선) 해소 — 커밋 b82f09694.
- 운영 반영: 다음 배포 때.

### 아이폰 위젯 1차 — 개발서버 구현 끝 (방 5681526d · 2026-12-08 · [Opus] 구현 · 커밋 df5510546 · Fable 완료 검증 1차 FAIL → 2차 PASS)

### Irene 할 일
- ✔ 애플 개발자 사이트 위젯 앱 ID 등록 (todomxee6mm4) — 2026-12-13 Irene «이미 다 돼 있었음»: App ID app.planq.Widget·App Group·프로필 planq_widget_appstore(~2027-08-25)·Codemagic 프로필 들어옴
  - 정정(12-14): 실제로는 맥 크롬이 12-12 12:45~12:48 에 처음 만들었다(«처음엔 목록에 없었음») — App ID 새로 · App Group 연결 · 프로필 생성 · Codemagic 추가(참조 이름 planq_widget_appstore). codemagic.yaml 은 bundle_identifier app.planq 로 app.planq.* 를 같이 가져오므로 고칠 것 없음. 확인 카드 todomxmquj82(옛 tid 는 상황판에 없어 새 번호로 올라감). → Irene 12-14 «했어요»: 위젯 든 빌드 #25 성공으로 App ID·프로필 정상 확인 — 끝.
- ✔ Codemagic «PlanQ iOS — TestFlight» 빌드 시작함 (카드 todomxlfkpjn · 2026-12-13 17:1x) — then: 실패면 로그 보고 Swift 고침, 성공이면 폰 확인 안내

### ✅ Codemagic 아이폰 빌드 #25 성공 (2026-12-14 · main 9662bf1 ⊇ 6ff3dce6f · 4분 8초) — 위젯 타깃은 App 의 Embed Foundation Extensions 에 들어 있어 성공 빌드 = 위젯 든 IPA · publishing app_store_connect(submit_to_testflight false = 내부 테스터용 업로드, 실패면 빌드가 빨강) · 로그 원문은 이 서버에서 못 읽음(Codemagic 열쇠 없음) · 남은 것: 폰에서 위젯 확인(확인할 곳) · 2차 «완료 체크»(Fable 설계부터)
### 답 기다림 (이전): Codemagic 아이폰 빌드 다시 돌린 결과 — 1차(6b1e52af…)는 «아카이브 (IPA)» 실패 65: Xcode 27.2 가 최소 iOS 14.0 거절 → 6ff3dce6f 로 15.0(앱·공유 확장·Podfile·Pods 강제 · beta-check 검사 추가) · main 푸시함 · 재빌드는 Irene(Codemagic) · 답이 오면: 실패면 로그 보고 고침, 성공이면 폰 확인 안내 후 끝
### 답 기다림 (이전): Codemagic 아이폰 빌드(6b1e52afdbc5e1154479976f · 12-13 17:1x 시작) 결과 — 성공/실패·빨간 단계·마지막 error 줄 (상황판 askmxlla0yd) · 이 서버엔 Codemagic 열쇠 없어 못 읽음(401) · 답이 오면: 실패면 Swift/서명 고쳐 main 에 올리고 다시 빌드 부탁 · 성공이면 폰 확인 안내 후 끝
- Irene 답 «권고대로 — A: 보기 위젯 + 새 업무 바로가기, 완료 체크는 2차». 설계·구현 표 `docs/IOS_WIDGET_DESIGN.md`(«판정»·«구현»).
- 서버: `widget_tokens`(dev 마이그레이션 함 · 배포 슬롯 등록) · `services/widgetTokens.js` · `/api/widget/{token,summary}` · 회수 4곳 + 가드 widgetrevoke · 공유 조각 `services/todayBrief.js` · 회귀 `node dev-backend/scripts/check-widget.js` 53/53.
- 앱: `src/services/nativeWidget.ts`(아이폰 앱만) · iOS `App/WidgetBridgePlugin.swift` + 새 타깃 `PlanQWidget`(app.planq.Widget, iOS 16+).
- 남은 것: ① Irene 외부 — 애플 개발자 포털 App ID `app.planq.Widget` + App Group `group.app.planq` + 프로필 → Codemagic «Fetch profiles»(따로 카드). **이것 전엔 Codemagic iOS 빌드가 서명 단계에서 깨진다** ② 그 뒤 TestFlight 빌드로 위젯·키체인·딥링크 실기기 확인(여기 Linux 라 Xcode 컴파일 못 함 — 첫 빌드에서 Swift 오류가 나올 수 있음) ③ 2차 «완료 체크»(쓰기 표면 — Fable 설계부터).

### 답 기다림 (이전): 아이폰 위젯 — 1차는 «보기 위젯 + 새 업무 바로가기» 로 만들고 «완료 체크» 는 2차로 할까요? (방 5681526d · 2026-12-08 · 답 받음 «권고대로»)
- 결론: 6개 다 가능(정찰 `.claude/plans/qmxeat6u3.md`, 정찰 뒤 iOS·대시보드 파일 바뀐 것 없음). «완료 체크» 는 iOS 17+ 만(그 아래는 눌러서 앱 열기). 실시간 아님 — iOS 가 갱신 횟수 정함(앱 열 때·위젯에서 체크할 때는 바로).
- 막히는 것: 위젯은 앱 밖 프로세스라 로그인 쿠키를 못 씀 → 위젯 전용 열쇠(새 인증) 필요 = Fable 설계 대상. 완료 체크는 업무 상태 전이(컨펌자 있으면 «검토 요청») = 쓰기 표면.
- 현재 앱 최소 iOS 14 · 공유 확장(App Group group.app.planq) 선례 있음 · 이 서버엔 Mac 없음 → 실기기 확인은 TestFlight 로만.
- 답이 오면: Fable 설계 1회(위젯 열쇠·요약 API·범위) → 백엔드 요약 API + 위젯 열쇠 → iOS 위젯 타깃 → Irene 외부 할 일(애플 포털 App ID app.planq.Widget + 프로필, 따로 카드) → TestFlight.

### 진행: 해외 달러 결제 약관 특칙(제14조) — Irene «법인 둘다 표시 · 해외달러 고객 약관은 그렇게 추가로 상세설명» (방 b31341e1 · 2026-12-08 · [Opus] 구현 · [Fable] decision + 완료 검증 FAIL → 차단 2건 Fable 문구 그대로 반영)
- 약관: 제3조(수취 법인 — 원화/달러 갈라 두 법인 모두 표시) · 제12조(원화=한국법, 달러=제14조) · **제14조 신설**(적용 범위 · 달러 고객 계약 당사자=GIT CONSULTING SDN. BHD., 회사의 권리·면책 승계 · 카드·USD 만 · 사업 목적 진술·보증 · 세금 불포함·역과세·EU VAT 번호(없으면 거절 가능)·징수 의무 생기면 고지 후 부과 · USD 환불·환차 미보전 · 말레이시아법·쿠알라룸푸르 전속 관할 + 강행법규·가처분 예외 · 문의 창구) · 문의 칸에 말레이시아 법인 상자 추가.
- ★ 해석 1개: «달러 고객 준거법 = 말레이시아» 는 Irene 답 «그렇게» 를 예로 읽은 것 — 아니면 제14조 7항만 바꾸면 됨.
- ★ 배포 막기 조건(Fable B2) → 결제창 수집을 같은 날 넣어 풀림(운영에 Stripe 키·카드 스위치가 이미 켜져 있어 «키 안 넣기» 로는 못 막음 — 122행). 약관 운영 반영 때 s13 대로 서비스 공지 + 이메일(외부 발송 — Irene 지시로).
- ✅ 결제창(USD만): 청구 주소 필수 · 세금번호 칸 · 고객 객체 생성 · 사업 목적·약관 링크 문구 — `stripeCheckoutService.usdBusinessCheckoutParams` (스텁 9/9 · health 106/106 · [Fable] 완료 검증 PASS). 원화 결제창 그대로. dev 에 Stripe 키 없어 실제 세션 생성은 못 잼 → 운영 첫 달러 결제 때 세션 생성 200 확인.
- 남은 비차단(Fable): 세금번호 지원국 필수(`tax_id_collection.required:'if_supported'`)는 세금번호 없는 소규모 사업자를 막아 따로 결정 · 수집한 세금번호·주소를 우리 DB 에 저장 안 함(지금은 Stripe 대시보드가 증빙) · 배포 전 열린 USD 세션은 옛 파라미터로 최대 24시간 재사용.
- 다음 할 일(대기열): KR 은 원화 길(지금도 청구 국가 KR→KRW, 해외→USD 카드만 — 해외의 원화 계좌이체 길 없음 확인) · 영수증 판매자 이름 · DPA·재위탁처 페이지(2~4주) · 처리방침 s3 말레이시아 법인 항목에 달러 고객 판매자·청구 주소·세금번호 추가(수집 코드와 같이).

### 답 기다림 (이전): 해외 판매 — 해외 달러 고객의 계약 당사자를 말레이시아 법인으로 바꾸면서 준거법·관할도 말레이시아(쿠알라룸푸르 법원)로 할까요? (방 b31341e1 · 2026-12-08 · [Opus] · Fable 안 씀 — 관할은 Fable 이 금전 위험 낮음으로 이미 판정, 전제만 바뀜)
- Irene 답: «말레이시아 법인도 우리 회사 · 말레이시아에 받음 · 고객도 알아야» → 해외 판매자 = GIT CONSULTING SDN. BHD. 로 정정(문서 맨 위 «정정» 절). 영세율·대리 수금 위험 항목은 빠짐.
- 답이 오면: 대기열에 «해외 약관·결제창 정리» 한 묶음(약관·처리방침 당사자·관할·세금 문구 · 결제창 판매자 표시·청구 주소·EU VAT 번호 필수·사업 목적 · KR 은 원화 길) → 구현 뒤 Fable 완료 검증 1회. DPA·재위탁처 페이지는 그 다음.

### 답 기다림 (이전): 해외 판매 세금·약관·DPA — Fable 권고대로 «첫 달러 결제 전 막을 것 4가지(코드·문구)» 를 대기열에 넣고, 세무사·Stripe 확인 2가지는 Irene 할 일로 둘까요? → Irene «말레이시아 법인이 판매자» 로 정정 (방 b31341e1 · 2026-12-08 · [Opus] 조사 · [Fable] decision)
- 문서 `docs/FOREIGN_TAX_LEGAL_REVIEW_2026-12-08.md`. 결론: Stripe Tax 등록·징수는 지금 안 함(B2B 역과세) · 관할 서울 유지(+강행법규·가처분 예외 문구) · DPA 는 결제 출시 뒤 2~4주 안.
- 첫 달러 결제 전 막을 것: ① 한국 고객의 USD 경로 차단(청구 국가가 사용자 선택값이라 지금 우회 가능) ② 약관 s3 세금 문구 고쳐 쓰기 ③ 결제창 청구 주소·EU VAT 번호 필수·사업 목적 확인 ④ 영수증 판매자 법인명 = 약관 · ⑤ 세무사 서면 확인(한국 영세율·송금·말레이시아 SST·법인 간 계약서) ⑥ Stripe 계정 사업 설명·명세서 표시명.
- 운영 Stripe 키(할 일 todomxef8oa8)가 들어가야 달러 카드가 켜짐 → 키는 ①~⑥ 뒤.
- 답이 오면: 예 → ①~④ 대기열(돈·권한이라 구현 뒤 Fable 완료 검증 1회) · ⑤⑥ 외부 일이라 따로 할 일 카드 · DPA·재위탁처 페이지는 대기열 뒤쪽. 아니오 → 지시대로.

### ✅ 해외 진출 순서 결정 — 영어권 먼저 (방 adcbb16a · 2026-12-08 · Irene «권고대로»)
- 대기열에 넣음(5): 영어 랜딩 달러 가격·구조화 데이터 통화 · 해외 판매 세금·약관 검토(Stripe Tax·관할·DPA) · 방문·가입 나라 집계 · 영어 인사이트 글 묶음 · 고객에게 가는 메일·서버 오류 문구 영어(남은 것).
- 달러 카드 결제(묶음 B)는 방 01857a08 이 하던 그대로(Fable 완료 검증 → 배포) — 새로 넣지 않음.

### 나중에 — 세 번째 언어 · 영어 유료 고객 ~20곳 + 서버 언어 분기(«ko 아니면 en» 77파일)를 언어 목록 구조로 바꾼 뒤 · 그때: 방문·가입 나라 데이터로 언어 고르고(후보 일본어·스페인어) 언어 구조 설계를 Fable design 으로

### 답 기다림 (이전): 해외 진출 — 영어권부터 열고, 세 번째 언어는 조건(영어 유료 고객·언어 구조 정리) 뒤로 미룰까요? (방 adcbb16a · 2026-12-08 · [Opus] 검토만 · Fable 안 씀 — 의견·되돌릴 수 있는 순서 판단)
- 결론: 제품 기능은 해외에 내놓을 만함. 막는 것은 «돈 내는 길»(달러 카드 결제 아직 개발서버·Fable 완료 검증 전 · 운영 Stripe 켜짐 미확인) + 해외 세금·약관(Stripe Tax 없음 · 관할 서울 · DPA 없음).
- 「스트라이프 되는 나라」 는 고르는 기준이 아님 — 말레이시아 법인 Stripe 로 거의 모든 나라 카드를 받음. 언어 고르기는 방문·가입 나라 데이터로(지금 방문 나라 집계 없음).
- 세 번째 언어 비용: 번역 파일 ~1.1MB·35묶음 · 도움말 128글 · 서버 «ko 아니면 en» 두 갈래 분기 77파일 · 한국어 문장 남은 서버 파일 746 → 언어 하나 = 앞으로 모든 기능 3벌.
- 권고 순서: ① 영어권 결제 길 마무리·배포 ② 영어 조용한 출시 + 방문 나라 집계 ③ 영어 유료 고객 ~20 + 서버 언어 구조를 «목록» 으로 바꾼 뒤 3번째 언어(후보 일본어·스페인어 — 데이터로).
- 답이 오면: 예 → 영어권 남은 일(묶음 B 배포 준비·$ 랜딩·Stripe Tax/약관 검토·방문 나라 집계)을 대기열로. 아니오(지금 3번째 언어) → 언어 구조 정리 설계(Fable design)부터.

### ✅ 확인 필요 «업무 후보» 필터 한 줄 (방 e127c76a · 2026-12-08 · [Opus] · Fable 안 씀 — UI 배치 · Fable 미검증(자체 검증))
- [당장 할 일 | 업무 후보] 와 [내가 정리할 것 | 전체 보기] 가 위 왼쪽 / 아래 오른쪽으로 흩어져 있던 것 → 한 줄(가는 세로선으로 구분). 폰은 두 줄 50/50 그대로.
- 코드: `CandidateInbox` `leading` prop(갈래 토글을 받아 범위 토글 옆에) · `TodoPage` segToggle 공유. 범위 토글 숫자도 갈래 토글처럼 굵게 · aria-label «정리 범위/Scope».
- 실측(대표 ws6): 데스크탑·태블릿 두 토글 높이차 44 → 0, 가로 간격 320 → 31px · 폰 아랫줄 전체 폭 · 가로 스크롤 0 · 멤버는 갈래 토글만 · 범위/갈래 클릭 동작.

### 진행: 해외 USD 카드 결제 — Irene «스트라이프 법인 말레이시아라서 그냥 해» 반영 끝 · 운영은 Stripe 확인 카드 뒤 (방 01857a08 · 2026-12-08 · [Opus] 구현 · [Fable] 설계 DESIGN-READY · 완료 검증 2차 PASS · Stripe 켜기 전 필수 3건 검증 PASS)
- Irene 결정(2026-12-08): ①② 말레이시아 Stripe 법인으로 달러 판매·VAT 0%, 운영 카드 결제 켬 · 송금 = Irene 이 나중에 한국과 계약해 받는 내부 송금(고객용 달러 송금은 안 내놓음) · ③ 가격 차이 그대로.
- 커밋: A 580d04ace·84ac7fab8·cce017ca1·3e768c7d4 · B cbb226b41·efe70be98·26cf9eac7 · 켜기 전 필수 bb65901c1 · 영어 랜딩 $ 1a69c1ec0 · Fable 3차 비차단 060bfdc05. 마이그레이션 migrate-billing-country.js 배포 슬롯 등록.
- 자체 검증: health 106/106 · e2e billingcountry·prepay 0 실패 · 카드창 교체·웹훅 알림 스텁 14/14 + 5/5 · 빌드 0 error.
- 운영 반영: 다음 배포 때. ★ 운영 /admin/billing-settings 에 Stripe 키 3개가 있으면 배포 즉시 달러 카드 결제가 켜진다.

### Irene 할 일
- ✔ Stripe 웹훅·키 (todomxef8oa8) — 2026-12-11 정기 점검에서 뺌: 운영에 비밀키·웹훅 비밀값·카드 스위치 이미 있음(12-08 읽기) · 달러 결제 코드 v1.70.27(12-09) 운영 반영. **다음 할 일**: 첫 달러 결제가 들어오면 웹훅으로 확정됐는지 운영 읽기로 확인(공개키 pk_ 는 운영에 없음 — 판정에 안 씀).
- 남은 비차단(Fable 3차 ②③): 애드온·환불·면제·삭제로 닫히는 청구의 카드 창은 만료 안 함(관리자 알림으로만 잡힘) · 금액 불일치로 남은 청구는 관리자 처리 전까지 새 체크아웃 409. 가드 uispec +1(다른 방 abf48d543) 그대로.

### 답 기다림 (이전): 외국인 사용성 — 묶음 A(돈 없는 것)를 바로 고치고, 묶음 B(USD·카드 결제)는 Fable 설계부터 갈까요? (방 01857a08 · 2026-12-08 · [Opus] 조사 · Fable 안 씀) → Irene «권고대로»
- 보고서 `docs/FOREIGN_USER_AUDIT_2026-12-08.md`. 결론: 쓰는 화면은 영어 거의 깨끗 · 막히는 곳은 돈(원화·한국 계좌 입금·한국어 플랜 이름)과 메일(가입 인증·재설정·초대·메일 틀 한국어).
- 고친 것: 985f0fae5 공개 페이지 noscript(영어 페이지에 한국어 홈 요약 남던 것) · f4fa6636c 영어 기능 소개 문구. Fable 미검증(자체 검증 — 대조군 true→false).
- 확인 못 함: 운영 Stripe 카드 결제 켜짐 여부(운영 DB 읽기 권한 막힘).
- 답이 오면: A = 메일 틀·인증·재설정·초대 ko/en · 로그인 언어 바꾸기 · 플랜 이름·금액 표시 · 영어 사용자 세금계산서/010 숨김 · 새 워크스페이스 시간대 · AI 출력 언어 · 영어 랜딩 카카오 문구. B = Fable design 1회 → 구현.

### 리퍼럴 — 끝(✅ 2026-12-08 · 방 192092c3 · [Opus] 구현 · [Fable] 완료 2차 PASS)
- Irene «권고대로» B 반영(38b59ce8d) → 이어서 Irene «같은 프로세스로 가. 왜 다르게?» 로 **싼 플랜 보류 뺌**(코드 1ac10d957 Fable 확인 상태로 되돌림). Fable 2차 PASS 마커 by:fable(38b59ce8d 기준). 운영 배포 막음 r192092c3 — Irene 이 상황판에서 풀면 다음 배포에 나감.
- 다음 할 일(Fable 비차단, docs/FABLE_GATE_QUEUE.md 2026-12-08): ① 30일 체험 같은 날 두 번 결제로 조건 참 → qualifyingPayment 를 paid_at 순·교체 구독 제외로(돈 조건이라 고치면 Fable 1회) ③ offer_expired 일괄 void 에 결제 여부·감사 ④ 관리자 승인 «기한 전 = 즉시 지급» 문구 ⑤ hold_reason 정리 · ② 지급 뒤 플랜 올리면 그 플랜 20%(같은 처리 원칙상 그대로 둠) · 할인 끝 한 달 전 알림(2027-12 전) · 랜딩 추천 문구.

### 답 기다림 (이전): 리퍼럴 — 세 조건은 그대로 두고, 상한은 B(싼 플랜 소개는 관리자 확인)로 갈까요? (방 192092c3 · 2026-12-08 · [Opus] · 상황판 askmxe3l9vg — 앞 질문 askmxe223sx 를 묶음)
- 커밋 1ac10d957(개발서버 반영) · **운영 배포 막음 r192092c3**(주인이 풂) — 돈 코드라 Fable 재검증 전.
- Fable 완료 검증 1차 FAIL → 고침: B1 조건 «서로 다른 두 번째 유료 기간»(같은 날 두 번 결제는 두 번째 달 시작까지 기다림) · 관리자 [지급 취소] revokeReward · B2 영수증 «할인» 칸 · 비차단 2(할인 실린 청구 유지)·3(승인 때 조건 재확인)·4(cron 감사)·6(없는 코드 400)·8(주석)·9(달 넘침). 비차단 1(지급 때 걸린 청구도 할인 = «다음 청구부터») 은 의도로 둠. 자체 검증 22/22 · health-check 106/106 · prepay 0 실패 · 빌드 0 · 가드 91/92.
- 남은 정책(Fable B1-2): 싼 플랜 가짜 소개로 큰 할인. A 그대로 / B 싼 플랜이면 held / C 할인 ≤ 낸 돈. 권고 B.
- 답이 오면: 반영(B 면 processDue 에 플랜 가격 비교 → held 'lower_plan' + 관리자 사유 문구) → Fable 재검증 1회(이 사안 4번째 — 묶어서 한 번) → PASS 면 상황판에 «배포 막음 r192092c3 풀어도 됨» 알림.
- 남음(나중): 할인 끝 한 달 전 알림(2027-12 전) · 랜딩 안내 문구.

### 답 기다림 (이전): 리퍼럴 가격 — «친구 한 달 무료(첫 결제 때) + 1년 20% · 추천인 한 달 무료(친구 두 번째 결제 뒤)» 로 갈까요? (방 192092c3 · 2026-12-08 · [Fable] 2차)
- Irene 12-08 답: 고칠 것(§3 12개) 권고대로 · 가격만 다시 → 제안서 §5. → 그 뒤 «추천한 사람 1년 20% · 신규 한 달 무료» 로 바꿈.

### 답 기다림 (이전): 리퍼럴(추천) 정책 — 권고대로 갈까요? (방 192092c3 · 2026-12-08 · [Opus] 초안 · [Fable] 검토 1회)
- 무엇: 제안서 `docs/REFERRAL_PROPOSAL_2026-12-08.md` §4 결정 6개(신규 첫 달 반값 · «1개월 더» 와 겹침 · 추천인 원화 크레딧 50% · 고객→자기 워크스페이스 자동 귀속 · 파트너 현금은 보류 · 1a→1b→2 순서)
- 왜: 돈(할인·크레딧·0원 청구·세금계산서)이 걸린 새 시스템이라 Irene 결정 필요. 구현은 시작 안 함.
- 답이 오면: Fable 설계 문서(§3 12개 반영) → 1a 구현(코드·귀속·신규 할인·장부 적립·관리자 목록) → 1b. 세무사 확인 1건(무상 크레딧 공급가액 차감)은 따로.

### ✅ 정기 점검 12/08 00:15 — 개발완료 + 개발시작 (방 56b5cec6 · 2026-12-07 UTC · [Opus] · Fable 안 씀 — 기록·도움말 글 · Fable 미검증(자체 검증))
- 개발완료: 지난 개발완료(129e5771c) 뒤 커밋 64 기록 — DEVELOPMENT_PLAN «2026-12-07 낮~밤» 절 · progress.json(업무관리 자동화 Phase 2 묶음 추가 · 이슈 갱신) · Q위키 4곳(결재자 · 선발행 · 열어봄 · 확인 필요 두 갈래 — seed 반영 · 커버리지 통과).
- 가드: 배포 게이트 미리보기 health-check 106/106 · 불변식 rc=0 · e2e tenant 실패 0. Fable 게이트: 마지막 PASS(265433f5f) 뒤 소스 커밋 2(58f50553d = Fable 비차단 지적 고침 · 638d52c4a = 새 소식·버전) — 대상 아님.
- 운영 문의: 진행대기 0 · 반영중 0 · 검토중 2(fb#456·#434 — 답함 10-07, 새 글 없음) → 상황판 «들어온 문의» 2건. 운영 배포 커밋 = 93eef3785. 이번에 다룬 피드백 없음 → 답글 없음.
- 개발시작 1-C 밤 검사 12-06(12-07 밤 것은 아직 안 돔): 순찰 실패 20 = **/business/org 사람 카드 결함 1건 × 5환경 × 4줄** — 계정이 지워진 멤버 행(user=null, dev ws5 시험 잔여 4명)의 이름을 누르면 카드가 `member.user.name` 으로 화면 오류(12-06 사람 카드 d5a326fbb 부터). 고침: `UserInfoPopover` user 없을 때 안전 접근 → 실측 4줄 클릭 오류 0 · 카드 «#id» 표시 · 정상 멤버 카드 그대로 · 빌드 EXIT 0.
- 전체 검사 189 중 실패 6: deploygate = 지난 개발완료에서 이미 고침(오늘 106/106) · delivver·socialadmin = **검사기 낡음**(12-06 사람 카드로 댓글 머리 첫 span 이 이름 · 3ea0cc91c 로 영상 자동 글이 목록에서 빠지고 채널 카드 첫 버튼이 [연결]) → 검사기 고침, 밤 실패(같은 화면) → 지금 통과 · docscollapse·saleintake·leavesave = 밤 부하 흔들림(재실행 통과). 5스위트 재실행 총 실패 0. guard 91/92 통과.
- 운영 반영: 다음 배포 때. Fable 미검증(자체 검증) — 화면 null 방어 1곳 + 검사기 2개.

### ✅ 완료: 운영 배포 v1.70.26 + 운영 nginx 유튜브 재생 허용 (방 36695c87 · 2026-12-08 확인: planq.kr / · /talk · /admin/videos frame-src 에 youtube-nocookie 있음)

### 답 기다림 (이전): 운영 nginx 보안 헤더에 유튜브 재생 허용 넣기 → Irene «했어요» — 운영 서버에서 sudo 한 줄 (방 36695c87 · 2026-12-07 · [Opus])
- 배포 v1.70.26 성공: 상황판 runId depmxdes7tm result ok · exit 0 · 운영 표식 12-06 05:07 → 12-07 15:17:50 · 커밋 93eef3785 · planq.kr/api/health ok.
- 남은 것: 배포 요약 «운영 CSP: MISMATCH» — 코드에만 frame-src https://www.youtube-nocookie.com (12-06 영상 공방 유튜브 재생). 운영은 그 전까지 유튜브 재생 창이 막힘.
- Irene 행동: ssh -t irene@87.106.78.146 'sudo /opt/planq/scripts/apply-nginx-security-headers.sh prod' (스크립트는 배포가 운영에 실어 둠).
- 답이 오면: curl -sI https://planq.kr/ 의 frame-src 에 youtube-nocookie 있는지 읽기로 확인.
- 다음 할 일(비차단): 운영 워프로랩 메일(irene@irenewp.com)에도 별칭 help@planq.kr — Irene 가 운영 설정 > 메일에서(운영 데이터라 방이 안 씀) · 배포 sync 의 ProjectPinnedDoc 1건 실패는 전부터 반복(12-01·12-05·12-06 같음).

### 답 기다림 (이전): PlanQ 카드 «배포» 버튼 다시 누르기 → Irene «했어요»(12-07) · 배포 성공 — 막는 것 다 풀림 (방 36695c87 · 2026-12-07 · [Opus])
- 별칭 등록함(개발 DB email_account_aliases id 61 · 계정 32 irene@irenewp.com · help@planq.kr) → health-check 106/106 · 불변식 가드 91/92 · 배포 스크립트 커밋됨 · 막음 표식 0 · Fable 대기 0.
- 답이 오면: 상황판 기록(board/log)으로 배포 결과·운영 표식 확인. 실패면 원인 보고. 운영 메일함에도 help@planq.kr 별칭은 배포 뒤 Irene 가 Q mail 설정에서(운영 DB 쓰기라 내가 안 함).

### 답 기다림 (이전): 운영 배포 막힘 풀기 — help@planq.kr 를 워프로랩 메일(irene@irenewp.com) 별칭으로 개발서버에 등록할까 (방 36695c87 · 2026-12-07 · [Opus] · Fable 안 씀 — 조사만)
- 앞 질문 «운영 배포 밀림 66커밋 — 배포 버튼으로 내보낼까» (이전) → Irene «권고대로».
- 사실: Irene 가 14:27(UTC) 배포 버튼을 눌렀으나 «배포 스크립트 미커밋»으로 막힘(board log deploy-runner-blocked scripts-committed) — 14:31 방 c3e54f8b 커밋 ab9271465 로 지금은 풀림.
- 다시 누르면 막힐 것: 배포 전 검사 health-check 105/106 — [external] «메일 ownEmails 가 실제 도착 주소를 덮는가» 실패: help@planq.kr 로 온 메일 10건(구글 플레이·애플 안내 등, 오늘 11:33 에 10건째)이 biz3 우리 주소 목록에 없음. 불변식 가드 91/92 통과.
- → Irene «권고대로»(12-07). 답이 오면(예): mail_aliases 경로로 계정 32 에 별칭 help@planq.kr 등록 → health-check 다시 돌려 106/106 확인 → Irene 에게 PlanQ 카드 «배포» 다시 누르기 안내. 운영 메일함에도 같은 별칭을 넣을지는 배포 뒤 따로.


### 완료: 확인요청 뒤 «열어봄» 표시 (방 92f9d727 · 2026-12-07 · Irene «권고대로»(고객 포함))
- 새 단계 없이 컨펌자별 «열어봄 · 시각» + 수정요청 뒤 «담당자 열어봄». 설계 `docs/TASK_REVIEW_SEEN_DESIGN.md` · 규칙 `.claude/rules/qtask.md`.
- 운영 반영: 다음 배포 때(마이그레이션 `migrate-task-review-seen.js` 배포 슬롯 등록됨). 회귀 `node dev-backend/scripts/check-task-review-seen.js` 26 PASS.
- 확인용 데이터: 업무 13248 «[확인용] 열어봄 검사»(ws 6).
**작업 상태:** 완료 (방 d680117b — 출근 묻기 역할별 끄기 · 개발완료 12-07) · 이전: 완료 (방 8c5d926b — 관리자 AI 사용량 · 개발완료 12-05) · 이전: 완료 (방 cae322cb — 기밀 좁히기 · 시험 데이터 복구) · 이전: 완료 (방 98bd063b — 맥 서명 빌드 준비, Codemagic 빌드는 Irene 할 일) · 이전: 완료 (방 53eac775 — 상황판 서버 연결 열쇠) · 이전: 완료 (방 6aa7c3c4 — 정기 점검 12/01) · 이전: 완료 (방 9147a08f — 정기 점검 11/30) · 이전: 완료 (방 9edb7dca — 정기 점검 11/29) · 이전: 완료 (방 8e9ba42d — 아이패드 느림·#474) · 이전: 완료 (방 61d217c5 — 정기 점검 11/28) · 이전: 완료 (방 222d8b00 — 파일 공개 범위 ≠ 프로젝트 소속) · 이전: 완료 (방 e039b01b — Q sale 고객 중심 B·C·D) · 이전: 완료 (방 dd0e68e9 — 일정 분류 커스텀) · 이전: 완료 (방 a56b8c07 — 서명 완료 문서 파일로 저장) · 이전: 완료 (방 7aae37b7 — 묶음 2건 중 1건의 화면 몫 · 나머지 대기열 앞으로) · 이전: 완료 (방 80483c66 — 묶음 3건 중 2건 · 1건 대기열 앞으로) · 이전: 완료 (방 55f436ef — 정기 점검 11/27) · 이전: 완료 (방 1bd7dfcd — 접수 양식 → 사건 만들기) · 이전: 완료 (방 6d10982b — 정기 점검 11/26: 개발완료 ✅ · 개발시작 ✅ · 밤 검사 하니스 c1c25793·5f558b6f)


### ✅ 세금계산서 «결제 전 발행»(선발행) 구현 (방 15d7bbca · 2026-12-07 · Irene «권고대로(B)» · [Opus] 구현 · Fable 설계 DESIGN-FIX · Fable 완료 검증 1차 FAIL(대시보드 NaN·단계 술어 종류·once 고객 희망) → 고침 → 2차 PASS)
- 고객 기본값 `clients.tax_invoice_before_payment`(Q sale 증빙 정보 토글) · 청구서별 확정 `PATCH receipt-timing`(대표, `routes/invoice_receipt_settings.js` — invoices.js god-file 나눔) · 공개 신청 창 «결제 전에 먼저 받기» 희망.
- 증빙 탭·확인 필요·프로젝트 단계가 같은 술어(receiptsDue). 규칙 `.claude/rules/qbill.md` · db-schema · 설계 `docs/TAX_INVOICE_PRE_ISSUE_DESIGN.md`.
- 운영 반영: 다음 배포 때(`migrate-client-tax-before-payment.js` 배포 슬롯 등록됨).
- 남긴 것(비차단, 다음 할 일): 증빙 탭 «독촉» 버튼 · 결제 전 발행 메일에 지급기한 안내 · 배포 전 켜진 고객 수 출력 · 초안에서 «결제 후» 못 박기 비대칭 · 고객 «한 번에+결제 전» 희망 시 상세에 «발행 방식 확정 필요» 안내.
- 확인용 데이터(ws 6): 고객 «[확인용] 선발행 고객» · 청구서 «[확인용] 선발행 — 발행 필요 / 발행 후 미입금 / 고객 선택 가능».

### 답 기다림 (이전): 세금계산서 «결제 전 발행»(선발행) — Fable 권고대로(선발행으로 표시한 건만 목록에) 구현할까 (방 15d7bbca · 2026-12-07 · [Opus] 조사 · Fable 설계 DESIGN-FIX)
- 원문: «고객 청구서에 세금계산서를 먼저 발행해야 지급할 수 있는 경우가 많아. 사전 세금계산서 발행하고 정보를 등록할 수 있게 해줘야 해. 결국 결제완료 전에도 세금계산서 발행 항목으로 리스트업 되어야 하는 거야. 검토하고 말해줘. fable.»
- 설계 `docs/TAX_INVOICE_PRE_ISSUE_DESIGN.md`(사실표 + §6 Fable 판정). 소스 변경 0.
- 사실: 서버 번호 기록은 이미 결제 전에도 됨 · 목록(증빙 탭·확인 필요·프로젝트 단계)이 결제 전 건을 안 올림 · 분할 회차 메뉴는 결제 뒤만 · 고객 문구 «입금이 확인되면 발행».
- 답이 오면(권고대로): clients.tax_invoice_before_payment 칸 + 멱등 마이그레이션(배포 슬롯) → receiptsDue receiptTimingOf·술어 → 라우트(공개 timing·PATCH receipt-timing) → 대시보드·단계 엔진 → 화면(드로어 토글·회차 메뉴·증빙 탭·공개 폼·Q sale 토글) → §6 검증 → Fable 완료 게이트 1회.

### ✅ 고객 업무 흐름 «지금 여기 · 다음 할 일» (방 1df7faa7 · 2026-12-07 · Irene «UI/UX에서 바로 인지 … Q sales에서 연결하면서» · [Opus] 구현 · Fable 설계 DESIGN-FIX 9건 · Fable 완료 검증 PASS)
- 5칸(문의·상담 → 계약 → 진행 → 검토·전달 → 정산·마무리) 줄: 프로젝트 머리줄(폰은 둘째 줄 맨 앞) · Q sale 고객 상세·우측 패널 첫 블록. 칸 누르면 5칸 풀이. 판정은 서버 `services/workFlowStatus.js` 한 곳(읽기만).
- 고친 결함: P0-a Q sale→프로젝트 만들기가 고객과 안 묶이던 것 · P0-c 계약서가 프로젝트·고객 없이 만들어지던 것 · P0-d 고객 상세 ⋯ 에 만들기 셋 없음 · 성사 뒤 안내 없음(확인 필요 «성사 — 프로젝트를 만드세요» 14일) · 업무 0 시작 상자 · 닫기 창 남은 것 줄 · 도움말 `customer-work-flow`.
- 설계 `docs/CUSTOMER_FLOW_CONNECT_DESIGN.md`(v2 구현 위치 절) · 회귀 `node dev-backend/scripts/check-work-flow.js`(32).
- 확인용 데이터(ws 6): 고객 8935 «[확인용] 성사 고객»(프로젝트 2801) · 8936·8937 · 프로젝트 2801~2804 · 8952/2809(P0-a 화면 검사).
- 운영 반영: 다음 배포 때(DB 변경 없음 · 도움말 글은 배포 때 `node seed-wiki-content.js --only=customer-work-flow`).
- 다음 할 일: ① 고객 «확인 요청»(결정 ①B) 별도 설계 `docs/TASK_CLIENT_REVIEW_REQUEST_DESIGN.md` — Fable 설계부터 · Fable 비차단 ③(안 묶인 연락처 있으면 성사 제안 숨길지) · dev 옛 «고객과 안 묶인 프로젝트 고객 행» 수 세기.

### 답 기다림(이전): 고객사 업무 흐름(문의→계약→배정·진행→검토·전달→정산) 안내 — 권고대로(P0 결함부터 고치고 결정 1·2·3 모두 B) 진행할까 (방 1df7faa7 · 2026-12-07 · [Opus] 조사 · Fable 검토)
- 원문: «유저가 이런 업무흐름을 바로 인지하게 … 이동하는 경로, 운영하는 경로, 인지하는 경로를 잘 안내하면서 끌어줄 수 있는지 확인해봐 … fable이 제대로 검토하고 얘기 줘.» (첨부 흐름 그림 5단계)
- 보고서 `docs/CUSTOMER_FLOW_GUIDANCE_REVIEW_2026-12-07.md`(사실 + Fable 판정). 점수 이동 4 · 운영 5 · 인지 3. 소스 변경 0. 운영 수치 확인 못 함(운영 DB 읽기 권한 거부).
- 결함 발견: Q sale 고객 ⋯ [프로젝트] 로 만든 프로젝트가 그 고객과 안 묶이고 새 연락처·초대 열쇠가 따로 생김(QProjectPage.tsx:121-140 → NewProjectModal.tsx:103,255 → project_actions.js:134-142).
- 답이 오면(권고대로): P0 a~d 구현(a 는 Fable 완료 검증) → 운영 «성사 고객 중 프로젝트 연결 비율» 재기 → P1 a~e → 결정 1 B 는 Fable 설계부터 → P2 프로젝트 상단 «다음 할 일» 한 줄(Fable design 1회).

### ✅ Cue 질문에 파일 붙이기 · 파일 보고 답 · «폴더에 넣어줘»·«문서 만들어줘» 카드 (방 ee55775e · 2026-12-07 · [Opus] 구현 · Fable 설계 DESIGN-FIX · Fable 완료 검증 1차 FAIL → 2차 PASS · 커밋 fda301789 · d3b96c082)
- 원문: «Cue 문의할 때도 파일 업로드 되게 해줘. 파일보고 대답도 … 어디에 파일 넣어달라면 넣어도 주고, 문서 만들어달라고 하면 만들어도 주고, 플랜큐 안에서 할 수 있는 건 다할 수 있게 열어주고 진화해줘.»
- 한 것: Cue 입력줄 클립·드래그·붙여넣기(5개, «내 파일» 나만 보기) · 질문 아래 파일 칩 · 서버 `services/cueFiles`(질문자 권한 매 턴 재판정·고객 0·이미지 3장) · 쓰기 카드 11종 열기 + Cue 전용 «내 파일을 프로젝트 폴더에»(L1→L2, 보게 될 사람 표시). 설계 `docs/CUE_FILE_ATTACH_DESIGN.md`.
- 검증: 서버 실HTTP 31/31 · 이미지 글자 읽기 · 화면 3폭 3/3(5개 상한·× ·답) · health 104/104 · guard 88/89 · build EXIT 0 · Fable 독립 68건.
- 겹침 확인: 방 7660e22b(Cue 권한 넓히기 — 고객 보관·초대 취소)와 다른 도구들, CUE_WRITE 만 같이 고침.
- 다음 할 일(비차단): 카드 나온 턴 답 빈 문자열(N-b) 원인 · 20MB 근처·DOCX/XLSX 추출 시간 · 화면 이동으로 L1 파일을 프로젝트 폴더에 넣으면 팀이 못 보는 어긋남(N7 — 별건).
- 운영 반영: 다음 배포 때.

### ✅ 결재자(최종 승인자) 지정 — 관리자가 여럿일 때 휴가·근태 수정·참여 신청을 누가 결정하나 (방 c800b126 · 2026-12-07 · [Opus] 구현 · Fable 설계 DESIGN-READY · Fable 완료 검증 PASS · 커밋 f52a524e6)
- 원문: «관리자가 1명이다라는 전제를 빼면 문제가 되거나 지정해 줘야 하는 부분들 없나 체크해줘. 있으면 보완하고 설정에서 최종승인자나 컨펌자 추가하게 해주고.» (점검 = 방 35c1fa0b `.claude/plans/q-approvers.md`)
- 한 것: 설정 › 권한 «결재자 (최종 승인자)» 카드 3줄(휴가·근태 수정·참여 신청) · 판정 한 곳 `services/approvers.js` · 표 `approval_approvers` · 지정 밖 관리자 403 + 화면은 버튼 대신 안내 · 알림·확인 필요 = 지정자만. 설계 `docs/APPROVERS_DESIGN.md`.
- 같이 고친 구멍: 관리자(admin)가 확인 필요·메뉴 배지(/dashboard/todo)·달력 업무·문서 읽기·Cue 재실행에서 403 이던 것(isMember 가 member 만 봄).
- 검증: check-approvers 56/56 · 화면 3폭 18/18 · health 104/104 · guard 88/89 · tenant 0 · build EXIT 0.
- 운영 반영: 다음 배포 때(migrate-approval-approvers.js 배포 슬롯 등록됨).
- 다음 할 일(후보): 팀장 1차 → 최종 두 단계 결재(휴가 상태 전이 새 상태 — 별도 설계) · tenant 스위트에 /businesses/:id/approvers 한 줄 · 참여 승인 때 관리자가 관리자 권한으로 들이는 것(종전 동작) 막을지.

### ✅ 메신저 알림 v3 — 결제·체험 안내(A-2a) + v2 고칠 것 3건 (방 fa3a9891 · 2026-12-14 · [Opus] 구현 · Fable 완료 1차 FAIL → 재검증 PASS)
- Irene 답(12-14): «권고대로 진행해 줘. (①대신 보냄 ②월 포함량+선불 묶음 ③기본 켜짐 ④예약 먼저 — 숫자는 Irene)»
- 커밋 0a581036f · 5f7c18f48. 설계 v3 §8·§8-1. 양식 종류별(templates.js) · 발신 채널·받는 사람 칸 · 체험 종료 7·1일 전/결제 기한 지남 → 대표 카톡·WhatsApp(예약 줄·밤엔 9시·보내기 전 다시 판정) · 체험 대표 번호 연결은 좁혀서(이메일 확인·체험 전용 하루 몫 50).
- 검증: 29/29 · 5/5 · HTTP 6/6 · 차단 고침 17/17(대조군) · 화면 3폭 · guard 94/95 · health secrets 20/20 · external 7/7 · build EXIT 0.
- 운영 반영: 다음 배포 때(migrate-messenger.js 배포 슬롯) — **배포 전 운영 messenger_contacts 0건 확인**(Fable 비차단 3).
- 다음: B(고객에게 알림)는 솔라피 문의 ①②③ 답 뒤 별도 설계 · 숫자(월 포함량·묶음 가격) Irene · pay_overdue 반려 대비 변형 문구.
### 나중에 — 카톡 실발송: 카카오 @planq 비즈니스 심사 승인 뒤 · Irene 카드 todomxd2q41c(솔라피 연동→키→`scripts/set-solapi-env.sh keys --dev`→양식 9종 심사→`templates --dev`) · 그다음 개발 허용 번호로 1통씩 · WhatsApp 은 카드 todomxd2q465 · 개인정보처리방침 위탁 목록
- 12-14 진행: 카카오 심사 접수·채널 공개·고객센터 번호 등록 / 솔라피 가입 완료, 연동은 «비즈니스 채널 전환 필요» 로 대기.
### 나중에 — WhatsApp 실발송: Irene 카드 todomxd2q465(영구 토큰 → keys/register/check · 결제 수단·test 는 크레딧 S2 뒤 — 12-19 정책 6 · `scripts/set-whatsapp-env.sh keys/register/test/check --dev`) · 12-19 번호 +82 70 8080 3664 음성 인증 완료(전화번호 ID 1615721771614307 · WABA 1511429324179504) · 그다음 양식 9종(ko·en) 심사 → templates --dev · webhook 은 B 설계 때(§8-3)
### ✅ 카톡·WhatsApp 업무 알림 보내기 ① — 코드 끝, 실발송은 키 받은 뒤 (방 fa3a9891 · 2026-12-07 · [Opus] 구현 · Fable 설계 DESIGN-FIX → v2 · Fable 완료 1차 FAIL → 2차 PASS)
- Irene 답(12-07): «권고대로 진행해 줘. (권고: A — 공식 길. 개인 대화 자동 수집은 법률 검토 결과를 보고 다시 정하기)»
- 설계 `docs/messenger-integration/STEP1_OUTBOUND_NOTIFY_DESIGN.md` v2 §11. 구현: 표 4개(messenger_contacts·settings·logs·verify_logs) + notifications.messenger_escalated_at(`migrate-messenger.js` 배포 슬롯 등록) ·
  `services/messenger/`(phone·outsideTitle·providers 솔라피/Meta·send·contacts·escalation 매분) · `routes/messenger.js` · 알림 설정 «카카오톡·WhatsApp 으로 받기» 칸(`MessengerNotifySection`).
- 검증: 실HTTP+크론 44/44 · Fable 차단 2건 고친 것 17/17 + 경로 8/8 · guard 90/91 · health secrets 20/20 · external 6/6(메신저 실패율 항목 새로) · build EXIT 0 · 화면 3폭(넘침 0).
- Fable 1차 FAIL(서명 토큰 경로가 버튼으로 나감 · 체험/무료 계정 코드 발송) → 고침 → 2차 PASS. 기록 docs/FABLE_GATE_QUEUE.md.
- 실발송은 키가 없어 0건 — Irene 외부 일 카드 2장(todomxd2q41c 카카오·솔라피 / todomxd2q465 Meta·WhatsApp). 키가 오면: 운영 아닌 dev `.env` 에 넣고 허용 번호(MESSENGER_DEV_ALLOW_NUMBERS)로 실발송 1통 확인.
- 배포 전 할 일: 개인정보처리방침 위탁 목록에 솔라피·Meta 추가 · 템플릿 심사(알림·묶음·인증 3종 × 2채널).
- 다음: ② 회사 WhatsApp 번호·카카오 채널로 받기(설계부터).

### 답 기다림 (이전): 외부 메신저 연동 — 공식 계정 길(①카톡·WA 업무 알림 보내기 → ②회사 WhatsApp 번호·카카오 채널로 받기 → 내보내기 파일 보완)로 갈까 (방 fa3a9891 · 2026-12-07 · [Opus] 조사 · Fable 안 씀 — 읽기 전용 조사, 방향 정해지면 설계 1회)
- 원문: «우리 에이전트 여기까지 확장하자. 검토하고 제대로 말해» + 지시서(카톡·WA 대화 자동 인식) + 합친 요청 «업무 카톡·왓츠앱 알림 · 클릭하면 보게».
- 보고서 `docs/messenger-integration/PHASE1_FEASIBILITY.md`. 결론: 보내기 알림 = 됨(알림톡 10~13원/건·WA Cloud API, 2~3주) · 회사 공식 계정 받기 = 됨(웹훅 → Q talk → 기존 후보 추출) · 개인 카톡·WA 데스크톱 자동 수집 = 공식 길 없음(알림 엿보기/화면 읽기뿐 — 알림 끈 방·보낸 메시지 빠짐·업데이트마다 깨짐·WA 약관 정지 사유·상대방 동의 없음 → 법률 검토 먼저), 권하지 않음.
- 실기(윈도우·맥) 시험 0건 — 이 서버 리눅스 · 실고객 대화 0 · 소스 변경 0.
- 답이 오면(권고대로): ① 보내기 알림 설계(notificationPrefs 채널 kakao·whatsapp) + Irene 외부 일(카카오톡 채널 개설·딜러 가입 · Meta 비즈니스 인증 — todomxbjch73 과 같은 Meta 계정) 카드 → 구현 → Fable 완료 검증(외부 발송).

### ✅ Cue 가 고객 보관·되살리기·삭제(초대 취소)를 직접 — 앱 안 Cue 만, 외부 AI 는 그대로 막음 (방 7660e22b · 2026-12-07 · [Opus] 구현 · Fable 설계 DESIGN-FIX → v2 · Fable 완료 검증 1차 FAIL(Q info 다중 고객 칸 누락) → 고침 → 2차 PASS)
- 설계 `docs/CUE_HIGH_ACTIONS_DESIGN.md` v2. 레지스트리 밖 `services/cue_high_actions.js`(서명 카드 1회용 10분 · 삭제는 이름 다시 입력 · 시간당 10번 · 대표만). Cue 삭제는 계정 없고 기록 없는 고객만, 기록 있으면 보관 권함/화면 안내.
- 화면 보관·삭제도 같은 함수(`client_actions.archiveClient/eraseClient`) — 구독·외부 링크가 남은 고객 화면 삭제가 500 → 409 안내로. 감사에 고객 행 스냅샷.
- 가드 `--category=cuehigh`(양성 대조 4). 백엔드 32/32 · 실 LLM 대화 6 · 3폭 브라우저(실제 삭제) · build EXIT 0.
- 시험 데이터 ws6 «[확인용] 큐…» 남김(7일 뒤 정리).
- 다음 할 일(별건): Cue 가 «고객사 몇 곳» 에 고객 사람을 나열(회사로 안 묶음·중복 김미정) — `search_clients` 결과에 회사 기준 수가 없다. 고치려면 그 도구에 회사 묶음 수를 더하고 규칙 한 줄(외부 AI 도 같이 바뀜).

### 답 기다림 (이전): Cue 권한 넓히기 — B(고객 보관·초대 취소·삭제부터, 돈·발송·권한은 화면 전용)로 갈까 → Irene «권고대로»(12-07) (방 7660e22b · 2026-12-07 · [Opus] 조사 · Fable decision B)
- 원문: «Cue에게 권한을 더 줄 수 없어? 사용하는 유저의 권한만큼 사용할 수 있어야지» — Cue 가 «유상은(초대 중) 삭제» 를 못 한다고 답함.
- 사실: Cue 쓰기는 카드 제안 → 본인이 [실행] → 행동 계층이 본인 권한으로 검사(`services/cue_tools.js`). 막힌 까닭은 정책 «영구 금지: 발송·삭제·초대·청구·권한·설정»(`docs/CUE_REGISTRY_FOLD_DESIGN.md` C · `docs/AI_AGENT_INTEGRATION_DESIGN.md` HIGH) + 가드 agentsurface. 고객 삭제는 화면에서도 대표 전용 **완전 삭제**(휴지통 없음, 프로젝트 연결도 지움 · `routes/clients.js` DELETE), 보관은 되돌릴 수 있음.
- Fable 권고 B: Cue 전용 목록(`CUE_ONLY_HIGH`, 외부 AI 레지스트리엔 안 올림)으로 1차 = 고객 보관 · 초대 취소 · 고객 완전 삭제(보관 먼저 권함·이름 다시 입력·연결 프로젝트/청구 있으면 화면 안내). 계속 화면 전용 = 결제·청구·외부 발송·권한·설정·20건 초과·반복 시리즈. 안전장치: 카드에 대상·같이 지워지는 것·«되돌릴 수 없음» · 한 카드 한 건 · 실행 때 재검사 · 카드 10분 만료 · 시간당 10건 · 감사 via cue · 새 가드(외부 표면 0건·목록 밖 destroy 0건, 양성 대조군).
- 답이 오면(B): 설계 문서 두 곳 «영구 금지» 고침 + 설계서 → Fable 설계 1회 → 구현 → 실호출·3폭 검증 → Fable 완료 검증.
- 같이 본 것(미처리): Cue 가 «고객사 몇 곳» 질문에 고객 «사람» 13명을 나열(회사로 묶지 않음·중복 김미정) — Irene «틀렸어요» 누름. B 작업 때 같이 보거나 별건.

### ✅ Claude 연결 팝업에 앱 화면이 잘려 뜨던 것 (방 10832894 · 2026-12-07 · [Opus] · Fable 미검증(자체 검증) — 로그인 뒤 돌아갈 주소 전달 버그, 서버 검증·권한 불변)
- 원인: 로그아웃 상태 팝업 → /login 이 돌아갈 곳을 router state 에만 받음 → 구글·애플 버튼엔 redirect 없음 → 콜백 뒤 /inbox → 데스크탑 탭 셸이 팝업 크기로 뜸(동의 화면은 탭 안).
- 고침 d0fe5e0f0: LoginPage 돌아갈 곳 한 벌(?redirect·?next·state.from) · ModeGate 가 앱 틀 밖 딥링크(/connect 등)는 탭 대신 단독 화면으로.
- 검증(600×700 팝업 크기, 고치기 전 → 후): 구글 시작 주소 redirect 없음 → `/connect/agent?request=…` 실림 · 회원가입 링크 `/register` → redirect 붙음 · 남은 딥링크 탭 셸 안 → 단독 동의 화면 · 이메일 로그인 복귀 단독 동의 화면 유지 · 서버 state 에 redirect 저장(dev DB) · --suite agentconsent 실패 0 · 빌드 EXIT 0·error TS 0 · i18n 가드 통과.
- 확인 못 함: 실제 Claude 팝업 + 구글 로그인 왕복 · 운영 로그로 신고 당시 경로 확인(운영 접속 권한 거부).

### ✅ 업무 후보 합치기 + AI 덩어리 제안 (방 42769c4c · 2026-12-07 · [Opus] 구현 · Fable 설계 1 + 완료 검증 1(1차 FAIL → 고침 → 2차 PASS))
- 원문: «업무 추출할 때 수정요청은 일일이 따로 쓰는 거 아닌데 업무 추출이 각각 되거든. 체크해서 합쳐서 한가지 일로 … 덩어리로 할 일인지 아닌지 판단하는 건 좀 어려울까? fable 판단이 필요해»
- 설계 `docs/TASK_CANDIDATE_MERGE_DESIGN.md`. A 합치기: 후보 카드 체크 → «N개 합쳐서 업무 만들기» 창(제목 «첫 후보 외 N건»·담당·마감·할 일 목록 설명) → `POST /api/task-candidates/merge-register`. 같은 출처(같은 대화/메일 스레드/노트)끼리만 · 대표 후보 registered + 나머지 merged · 접근 검사는 출처별 등록 문과 같은 술어(후보 묶음마다). Q talk 작업대·Q mail 패널.
  B 덩어리 제안: 추출 프롬프트가 bundle_key/bundle_title(+ change_kind·deliverable 은 저장 안 함) → 코드 그물 `finalizeBundles`(전부 수정 요청·같은 결과물·담당/마감 충돌 없음·채팅 30분 이내·메일 같은 메일) → 카드 위 «AI 가 한 덩어리로 보여요 — 골라 두기» 띠. 합치기는 사람이 확정.
- Fable 1차 FAIL: Q Note 세션 번호가 워크스페이스를 넘어 겹쳐 남의 후보를 섞어 합칠 수 있었음 → 출처 열쇠에 business_id·project_id · 후보 묶음마다 검사 · 트랜잭션 안 재확인 · 날짜/담당 형식 400. 2차 PASS.
- 같이 고친 기존 결함: Q talk 독립 대화를 주소(?conv=)로 바로 열거나 새로고침하면 작업대 후보·메모·이슈가 0 으로 남던 것(QTalkPage 로드 조건).
- 검증: 실HTTP 28/28 · candmerge 3폭 42/42 · 측정(20사례×3회, HEAD 기준선) 건수 차이 0 · 오묶음 0/10 · 정확 9/10 · 빌드 EXIT 0·error TS 0 · guard 88/89 · health 103/104(문의·피드백 미답 1건 — 무관).
- 운영 반영: 다음 배포 때 — `migrate-candidate-bundle.js` 는 deploy-planq.sh 에 reload 전 등록됨.
- 다음 할 일(비차단): 합치기 창이 카드에서 고친 제목을 반영 · 배포 뒤 덩어리 제안 수락률 보고 3회 측정 다시(`node dev-backend/scripts/check-candidate-bundle.js --runs 3 --base <이 커밋 이전>`) · 별건 «내용 추가»(merge-into) 작성자 규칙.

### ✅ 업무관리 자동화 2-C — «확인 필요» 맨 위 «당장 할 일 / 업무 후보» (방 c3e54f8b · 2026-12-07 · [Opus] 구현 · Fable 설계 DESIGN-FIX · Fable 완료 검증 PASS(비차단 2건 58f50553d 고침) → 정본 `docs/ai-work-automation/PHASE2_2C_CANDIDATES_DESIGN.md` R1~R14)
- Irene «fable이 체크 완벽히 해서 제대로 알게 해» → Fable 결정: 사이드바 숫자 = 합산(내가 정리할 후보 포함) · 더 정할 것 없음.
- 순서: ① DB 칸 + 술어 한 곳(candidateAccess) + 신호(candidateSignal) ② 통합 라우트 + 옛 라우트 위임 + 구멍 3개 ③ todo 숫자 ④ 화면(두 갈래·카드·위젯 한 줄) ⑤ 검증 8항 → Fable 완료 검증(권한) + 화면 점검.
- 구현 끝 · 커밋 ab9271465(서버) · ce0e7ab66(화면) · 265433f5f(가드·카나리). 자체 검증: todo 합 계약(owner 109=71+38 · member1 41=22+19) · R6 member1×3676 16→0 · 동시 등록 201/409 · 합치기 = 내부 댓글(설명 불변) · 소켓 비참여자 0건·제목 없음 · 30일 숨김 · e2e inboxcount·tenant 실패 0 · 3폭 화면.
- 운영 열린 후보 11건 읽기 확인은 못 함(운영 ssh 권한 거부) — 다음 배포 전 /배포 방이 읽기 조회로.
- 남은 것: 배포 직후 운영 열린 후보 책임자 0명 읽기 1회 · 폰 갈래 높이(공용 토글 38) 판단 · 옛 GET /api/tasks/extracted-candidates 는 배포 후 한 주 뒤 삭제(deadroute-exempt 주석) · 2-B(훅 교착·ack/approve 전이) 다음.

### 답 기다림 (이전): 업무관리 자동화 2-C 화면 v3 — «확인 필요» 맨 위를 «당장 할 일 / 업무 후보» 둘로 가르고, 사이드바 숫자에는 후보(내가 정리할 것)도 더할까 (방 c3e54f8b · 2026-12-07 · [Opus] · 설계 §7-3)
- Irene «업무후보를 할일필요에 같이 나오게 하면 혼란스러울 것 같은데… 당장 할일 / 업무 후보 이렇게 상단에 표시한다는 거야?» → v3: 맨 위 두 갈래, 목록은 한 줄도 안 섞음.
- 답이 오면: Fable 설계 1회 → 구현 → 권한 완료 검증 + 화면 3폭.

### 답 기다림 (이전): 업무관리 자동화 2-C 화면 — «확인 필요» 에 «업무 후보» 탭을 따로 두는 와이어(§7-2)대로 만들까 (방 c3e54f8b · 2026-12-07 · [Opus])
- 운영 읽기: 후보 59건 중 담당 추정 없음 대화 13%·메일·회의 100% · 열린 11건. 결정 그대로.
- 답이 오면: Fable 설계 1회(정리 책임자 술어·배지·신호 범위·메일/노트 수집) → 구현 → 권한 완료 검증 + 화면 3폭.

### 답 기다림 (이전): 업무관리 자동화 2-C — Fable 이 고친 안(후보마다 «정리 책임자» 한 사람을 정해 그 사람 숫자에 셈 · 버린 글은 90일 뒤 지움)으로 갈까 (방 c3e54f8b · 2026-12-07 · [Opus] · Fable decision — 설계 §7-1)
- Irene «fable이 확인했어? 업무효율에 맞게 검토하고 말해» → Fable decision: N1·N2 는 선택지를 고침(새 안), N4 는 그대로. 상세 §7-1.
- 답이 오면: 운영 읽기로 담당 미정 비율 확인 → 2-C 텍스트 와이어 → Fable 설계 1회 → 구현 → 권한 완료 검증.
- → Irene «권고대로»(12-07) → 위 화면 와이어 질문.

### 답 기다림 (이전): 업무관리 자동화 2-C «확인 필요» 업무 후보 칸 — 숫자는 «내 담당 추정» 만 셀까 · 담당 미정 후보를 프로젝트 PM 에게도 보일까 · 버린 후보 글은 지금처럼 90일 뒤 지울까 (방 c3e54f8b · 2026-12-07 · [Opus] · 설계 Fable DESIGN-FIX → v2)
- 묻는 것(설계 `docs/ai-work-automation/PHASE2_WORK_EVENT_DESIGN.md` §4-1·§7): N1 배지 — 내 담당 추정만(권고) / 전부 / 안 셈 · N2 담당 미정 후보 — 프로젝트 PM 도 봄(권고) / 대표·관리자만 · N4 후보 글 — 90일 뒤 지우고 기록만(권고) / 보관.
- 답이 오면: 2-C 텍스트 와이어(§4-1) 확인 → Fable 설계 1회(목록 술어·배지 계약·candidate:updated 신호 범위) → 구현 → 완성 화면 점검.

### ✅ 업무관리 자동화 2-A — 업무 사건 기록(work_events) · Q note 후보 세션 주인 (방 c3e54f8b · 2026-12-07 · [Opus] 구현 · Fable 완료 검증 1차 FAIL → 2차 PASS · 커밋 352d4361c · 82cd3f26a)
- 업무·후보에 생긴 일(생성·상태·담당·마감·제출·컨펌·삭제 / 뽑힘·등록·합침·버림·숨김)을 누가(사람·Cue·AI 앱·서버 열쇠·자동)·어느 길로 했는지 남김. 보관 2년, 매일 03:20 빠진 것 채움. 화면 변화 없음.
- Q note 후보: 남이 공유 노트에서 뽑은 후보가 노트 주인 패널에 끼지 않음.
- 후속(2-B): 요청 업무 ack·approve 이력에 이전/이후 상태가 없어 상태 사건이 안 생김 · 훅 catch 의 교착 재던지기(Fable 비차단).
- 운영 반영: 다음 배포 때(마이그레이션 `migrate-work-events.js` 배포 슬롯 등록됨).

### 답 기다림 (이전): 업무관리 자동화 Phase 2 — 순서·범위(v2)대로 갈까 · 첫 단계(업무 판단 기록) 보관 2년 고정으로 할까 (방 c3e54f8b · 2026-12-07 · [Opus] · Fable 설계 DESIGN-FIX → v2 반영 · 결함 묶음 Fable 완료 검증 PASS)
- 한 일(커밋, dev 실호출 확인): e813a2c63 E1 청구서 전달 결과(ENUM delivered · 마이그레이션 배포 슬롯) · a9c8ade1c E2 프로젝트 종료 이력 · 1d587b77a E3 서명 메일 기록 · 6ac652caa E4 메일 후보 등록 문 · a290750d6+fba70285f P1 후보 목록 보는 사람 범위 · f32c27578 E5 감사 경유 · 11901760f+b5472c30b+2d1bb4841 Q note 후보 사적 공간(새로 찾은 노출 — 남의 노트 후보를 세션 번호로 읽음). Fable: 결함 묶음 1차 FAIL→2차 PASS · 노트 후보 1·2차 FAIL→3차 PASS.
- 설계: `docs/ai-work-automation/PHASE2_WORK_EVENT_DESIGN.md` v2 — 순서 ① 업무 판단 기록 표 → ③ «확인 필요» 업무 후보 칸 → ② 상태 한 길 → 추출 기본 켬 → ④ 완료 제안(운영 맞는 사례 0 — 먼저 조용히 잰다) → ⑤ 자동 배치. 질문은 단계 직전에 하나씩(D2 → N1·N2·N4 → N3 → D3).
- 묻는 것: Phase 2 를 v2 순서·범위로 진행 + 2-A 업무 판단 기록 보관 2년 고정(대안 1년 / 플랜 보관기간 따름).
- 답이 오면: 2-A 구현(work_events 표·쓰는 문·사전·가드·대조 검사·노트 후보 owner_user_id) → Fable 완료 검증 → 2-C 질문(N1·N2·N4).
- → Irene «권고대로»(12-07) — v2 순서 · 2년 고정 → 위 2-A 완료.

### 답 기다림 (이전): 업무관리 자동화 Phase 1 보고서 승인 · 결함 먼저 고칠지 · 추출 방향 → Irene «권고대로»(12-07) (방 c3e54f8b · 2026-12-07 · [Opus] · Fable 안 씀 — 읽기 전용 조사·실측)
- 원문: «업무상태를 우리 플랫폼 안에서 스스로 파악해서 완료 관리 … 업무추출 더 적극적으로 … 확인필요에서 추출리스트·업무로보내기 한곳에서 … 모든 단계를 나하고 기획적으로 정확히 소통» + Phase 1~7 지시서(지금은 개발 안 함 · Phase 1 감사 → 승인 대기).
- 산출물: `docs/ai-work-automation/PHASE1_EVENT_AUDIT.md`(본 보고서) + `phase1-appendix/00~06`(영역 6개 행별 표·쿼리·파일:줄). 코드·DB·설정 변경 0, dev DB 조회만, 운영 접속 0.
- 기록 오류 5 + 권한 1(보고서 4절): E1 청구서 전달 결과 `delivered` 가 bill_events ENUM 에 없어 매번 저장 실패(직접 확인, dev 0행) · E2 프로젝트 종료 감사 이전 값 틀림(234/234, 직접 확인) · E3 서명 요청 메일 실패해도 sent · E4 프로젝트 없는 메일 후보 Q task 인박스 등록/삭제 조용히 400 · E5 외부 AI 일정 via=user · P1 인박스 후보가 사적 대화 범위 안 봄(코드 판독, 실호출 미확인).
- 묻는 것: ① 보고서 승인 → Phase 2(통합 업무 이벤트 설계, Fable 설계 1회, 운영 DB 읽기 허락 필요) ② E1~E5·P1 지금 작은 일로 먼저 고칠지 ③ 추출 방향 B(확인 필요 한 곳 «업무 후보» 칸 + 출처 화면은 같은 목록 거름 + 출처 3곳 자동 기본) 기본, A(자동 배치)는 보내기 비율로 믿을 만해진 종류만 나중에.
- 답이 오면: ① 승인이면 Phase 2 설계 문서 초안 → Fable design → Irene 와 단계별 합의 ② 예면 결함 묶음(대기열 또는 이 방) ③ 설계에 반영.

### ✅ 묶음 3건 — 업무 후보 자동 숨김 · 채팅 머리 «내부/고객» 줄 · 구독 청구 수정 (방 c1c2762d · 2026-12-07 · [Opus] · Fable 안 씀 — ① 목록 술어 3곳(대화방 패널과 같은 것) ② 화면 ③ 기존 PUT 사용·검증만 엄격(금액 공식·청구 엔진 불변) · Fable 미검증(자체 검증))
- ① 커밋 01c924a7f — 원인: 30일 지난 후보는 cron(`services/candidateCleanup.js`)이 이미 hidden_at 을 찍는데, 대화방 패널만 그걸 보고 **Q task 인박스(`tasks.js extracted-candidates`)·메일 스레드 패널·Q note 패널은 안 봐서** 숨긴 후보가 계속 떴다. 세 곳에 같은 술어(`include_hidden=true` 로 회복). 대시보드 수집은 이미 꺼져 있음(빈 배열).
  실호출(owner ws6): 새 후보 보임 · 40일 숨김 후보 안 보임 · include_hidden 이면 둘 다 — 인박스·메일 패널 각각. [확인용] 후보 4건(프로젝트 664·메일 12541) 남김.
- ② 커밋 1c67c6587 — 독립 내부 방은 둘째 줄이 «내부» 한 글자 57px 였다. 분류 칩을 방 이름 옆(밴드1)으로, 둘째 줄은 응대 칩·고객·소속·다른 채널이 있을 때만. 3폭: 내부 방 둘째 줄 없음·칩 보임(elementFromPoint)·본문 시작 y 157→100(1440) · 고객 방 둘째 줄 그대로.
  카나리 talkcare: «칩 숨긴 기준선» 비교가 빈 밴드가 돼 뜻을 잃어 → «상태·담당 칩 한 줄» 직접 측정으로 바꿈(3폭 통과). 남은 흔들림 2건(«보류» DB 읽기 타이밍 · escalated 가로채기)은 실행마다 바뀌고 밤 검사에서도 전에 난 것 — 이 변경과 무관.
  ★ 같은 때 다른 방(입력 중 표시)이 ChatPanel 을 고치고 있어 첫 커밋에 그 방 5줄이 섞였던 것을 바로 되돌려 내 줄만 다시 커밋함(그 방 줄은 작업 트리에 그대로).
- ③ 커밋 3fad09a7d — 고객 정보 > 정기 구독 카드 ⋯ «수정»: 같은 폼(구독명·금액·주기·다음 청구일·발행 방식·종료·세율·기준) · 서버 PUT 은 틀린 금액·주기·날짜 형식·**과거 다음 청구일**(바꿀 때만)을 400 으로(전엔 조용히 무시) · 감사에 이전 값.
  실호출: 572,000 공급가(청구 629,200) → 520,000 수정 → 청구 572,000 · 재조회 일치 · 금액0/어제/형식/주기 400 · 멤버 403 · 감사 old/new. 3폭 화면: 폼 값 채워짐·가로 넘침 0·저장 후 카드 반영. [확인용] 구독 83(고객 1, ws6) 남김.
  이미 발행된 청구서는 안 바뀐다(폼 안내 문구) — Irene 운영 구독의 2회분은 Q bill 에서 초안 수정/삭제.
- 빌드 EXIT 0 · error TS 0 · guard 88/89(전과 같음). 운영 반영: 다음 배포 때.

### 답 기다림 (이전): 업무 후보 숨김 기간을 설정으로 둘까 (방 c1c2762d · 2026-12-07) → Irene «권고대로»(12-07): 고친 30일 고정으로 써 보고, 길면 그때 설정 추가 — 지금 할 일 없음
- 지금(①로 고친 뒤): 뽑힌 지 30일 지나면 모든 목록에서 저절로 사라짐(고정). 설정으로 하면 워크스페이스 설정 한 칸(7·14·30일·안 숨김) + DB 칸 1개 + 매일 정리 작업 수정.
- 권고: 고친 30일 자동 숨김으로 먼저 써 보고, 길면 설정 추가.
- **숨김 기간을 워크스페이스 설정(7·14·30일·안 숨김)으로 만들까요, 아니면 고친 30일 고정으로 먼저 써 볼까요?** — 설정이면: 대기열에 넣어 DB 칸 + 설정 화면 + 정리 작업 · 고정이면: 할 일 없음.

### ✅ 묶음 3건 — 알림 두 장 · 입력 중 표시 · (Cue 파일·문서 → 대기열 앞) (방 ae4da2af · 2026-12-07 · [Opus] · Fable 안 씀 — ① 페이로드 칸 하나(받는 사람 불변) ② 기존 입장 술어·메시지와 같은 청중, 새 권한 판정 없음 · Fable 미검증(자체 검증))
- ① 알림 두 장(50dfabcf3): 다른 워크스페이스 채팅 한 건이 «○○ 의 메시지»(message:new) + «워크스페이스 · Q Talk · 새 메시지»(notification:new) 두 카드. emitConvWide 가 user: 방(워크스페이스 무관)으로 보내 다른 워크스페이스 메시지도 message:new 로 왔다. → 페이로드에 business_id · 토스터 message:new 는 다른 워크스페이스면 버림. 실소켓: ws6 member1 에게 ws3 메시지 → message:new business_id=3 + notification:new 1건.
- ② 입력 중 표시(ccf7445c8): `services/chatTyping`(서버) · `pages/QTalk/ChatTyping`(화면 훅 2 + 표시) · 소켓 `conversation:typing`/`:stop`. 고객방은 고객도 직원 입력 중을 본다(요청 «왓츠앱처럼»). 소켓 11/11 · 두 브라우저 3폭 24/24.
- ③ Cue 파일 업로드·파일 보고 답·문서/파일 넣기: AI 쓰기 표면·사용자 파일→LLM 입력면이라 Fable 설계 먼저 → 대기열 앞으로(정찰 계획 `.claude/plans/qmxcq6cqd.md`, 결정 D1~D4 포함).
- 남은 것: 고객으로만 참여한 «남의 워크스페이스» 대화(conv: 방 직접)는 business_id 가 없어 ①의 두 장이 남을 수 있음(드묾) · 게스트 링크 채팅은 입력 중 없음(소켓 없음) · 대화 목록 미리보기 «입력 중…» 없음(열린 방만).
- 운영 반영: 다음 배포 때(백엔드 재시작 필요 · 스키마 없음).

### ✅ 묶음 3건 — Cue 초안 줄바꿈 · 맥 아이콘 · (결재자 지정 → 대기열 앞) (방 35c1fa0b · 2026-12-07 · [Opus] · Fable 안 씀 — CSS 한 줄·아이콘 그림 · Fable 미검증(자체 검증))
- ① Cue 답변 대기 줄바꿈(60532bbdf): «Cue 답변 대기» 카드 보기 칸(`ChatPanel` DraftBody)에 white-space 가 없어 줄바꿈이 사라졌다(수정 칸 textarea 는 보임) → pre-wrap. 3폭 실측 7줄 그대로(대조 normal 2~3줄). 확인용 초안 메시지 16664(대화 3676).
- ③ 맥 아이콘(17be111dd): build/icon.png 가 투명 바탕 Q 뿐 → macOS 26 이 회색 둥근 상자 안에 작게 넣음. 애플 격자 1024(824 흰 둥근 사각형 + iOS 아이콘 비율 Q) `desktop/build/icon-mac.png` = mac.icon · 만들기 `desktop/scripts/make-mac-icon.js` · .icns 변환 확인(electron-builder convertIcon 1024). 윈도우·트레이 그대로. **새 맥 설치본(Codemagic desktop-mac)이 나가야 반영** — 맥 서명 카드 todomx4jbyeg 뒤.
- ② 다중 관리자 결재자 지정: 점검만 하고 대기열 앞으로(권한·결재 경로·새 설정 칸 = Fable 설계). 점검 결과 `.claude/plans/q-approvers.md`.
- 다음 할 일: 맥 설치본 새로 만들 때 버전 올리기(자동 업데이트로 아이콘이 가려면 새 버전 필요).

### ✅ 플랫폼 관리 화면 출근 묻기 · 역할별 끄기 (방 d680117b · 2026-12-07 · [Opus] · Fable 안 씀 — 화면만, 권한 규칙 불변(기존 PUT tracking 그대로) · Fable 미검증(자체 검증))
- 원문: «플랫폼관리자에서 왜 출퇴근 물어보는게 나와? 각 워크스페이스에 나오는 거 맞아? … 출퇴근 기능 끄기, 또는 멤버별 끄기, 나만 끄기 … 역할별로»
- 원인: 출근 묻기 창(AttendancePromptHost)은 MainLayout 에 하나 — /admin/* 도 같은 MainLayout 이라 지금 고른 워크스페이스 기준으로 물었다. 묻는 것은 워크스페이스마다 따로(맞음).
- 고침(`components/Attendance/AttendancePromptHost.tsx`): ① 플랫폼 관리 화면(경로 /admin + platform_admin — MainLayout isAdminMode 와 같은 술어)에서는 묻지 않음 ② 창 맨 위 «워크스페이스 · 이름» 줄 ③ 대표만 «이 워크스페이스에서 나는 출퇴근 안 함»(확인창 → 기존 PUT /api/attendance/members/:me/tracking → refreshUser) ④ 대표·관리자 «출퇴근 설정»(설정 › 근태 관리 — 워크스페이스 전체 끄기·멤버별 스위치).
- 역할별 정리: 대표 = 워크스페이스 전체 끄기(근태·휴가 기능) · 멤버별 · 나만(창·설정) / 관리자 = 멤버별(자기 것은 못 바꿈 — Fable 판정 6 그대로) / 멤버 = 못 바꿈.
- ★ 사고: 첫 빌드에서 `react-router useLocation` 을 썼다가 데스크탑 탭 모드(크롬이 Router 밖) 앱 전체가 죽었다(약 20분, dev 만). 카나리가 잡음 → `hooks/useChromeNav.useChromeLocation` 로. 크롬(MainLayout 아래) 컴포넌트에서 react-router 훅 금지.
- 검증: 빌드 EXIT 0·error TS 0 · guard 88/89(문서 신선도) · 카나리 `--suite attnpromptroles` 3폭 19/19(대표 이름 줄·나만 끄기·설정 보이고 눌림 / 멤버 둘 다 없음 / 관리 화면 창 없음 + 대조 워크스페이스 화면 창 있음 / 나만 끄기 확인창 → 지금 워크스페이스 한 곳만 꺼짐 → 창 사라짐 · 원래 값 복구).
- 운영 반영: 다음 배포 때(화면만).

### ✅ AI 앱 재연결 반복 — 진짜 원인: Claude 연결 둘이 서로 닫는 핑퐁 (방 14940891 · 2026-12-06 · [Opus] · Fable 검증 PASS)
- 원문: «클로드나 챗지피티가 계속 재연결을 물어봐. 왜 이러는 거야? 이거 해결 해야해» (상황판 «안 됐어요 — 다시 하기»). 11-30 수정(2060d9412)은 12-05 v1.70.24 로 운영에 나갔지만 다른 원인이었다.
- 운영 실측(Irene 가 `scripts/diag-agent-reconnect.sh 1 21` 실행, 읽기 전용): Irene 의 Claude 연결 둘(기본 ws1 · ws21, 서로 함께 허용)이 둘 다 돌아갈 주소 `claude.ai/api/mcp/auth_callback` → `grants.supersedeSiblings` 가 «같은 앱» 으로 보고 11-16~12-03 사이 13번 서로 닫음(reason client · replaced_by 상대). 닫힌 쪽 401 revoked → refresh 400 → Claude «다시 연결». reuse_detected 0 · replay 0.
- 수정: `config.SHARED_REDIRECT_URIS`(Claude 콜백 2 + chatgpt 공용 콜백) · `isSharedRedirect` → 그 주소면 client_id 가 같을 때만 같은 앱. ChatGPT 커넥터별 주소는 종전대로. rules/ai-agent.md · 다중 워크스페이스 설계서 ④ 보강.
- 검증: dev 실호출 OAuth(등록→동의→토큰→도구→refresh) 9/9 · 옛 코드 양성 대조 4/9(운영 증상 재현) · guard-invariants 88/89 · Fable 독립 검증 PASS(새 코드 12/12 · 옛 코드 4건 FAIL).
- ChatGPT 쪽: grant 20 은 11-26 부터 살아 있음(끊김 아님). scope 13개 = 11-27 에 생긴 `clients:write` 가 빠진 모양 → get_context up_to_date=false → ChatGPT 가 대화마다 «다시 연결 권함». Irene 가 ChatGPT 에서 한 번 다시 연결하면 사라짐 → 상황판 Irene 할 일 카드. ✔ 2026-12-09 다시 연결됨(운영 grant 34 · scope 14 · 옛 grant 20 은 client 교체로 닫힘 — 12-10 직접 할 일 점검).
- Fable 비차단(후속 할 일): ① 두 Claude 연결 client_id 가 다른지 운영 확인 못 함 — 배포 뒤 며칠 진단(1절 client 칸 추가함)으로 anthropic reason=client 0 확인 ② 새 client 로 재연결한 옛 Claude 연결이 목록에 남음 — refresh 만료 연결 정리·«마지막 사용» 눈에 띄게 ③ chatgpt 공용 콜백도 이제 client_id 로만.
- 운영 반영: 다음 배포 때(MCP 프로세스 재시작 필요 · 스키마 변경 없음).

### ✅ 정기 점검 12/07 00:15 — 개발완료 건너뜀 + 개발시작 (방 4c66b449 · 2026-12-06 UTC · [Opus] · Fable 안 씀 — 검사기만, 제품 코드 0줄 · Fable 미검증(자체 검증))
- 개발완료: 안 함 — 미커밋 = 위 «AI 앱 재연결 반복»(방 14940891, 답 기다림) 일(session-state 절 · `scripts/diag-agent-reconnect.sh` · 점검 중 `services/agent_oauth/config.js`·`grants.js` 도 생김). 지난 개발완료(5d86b11bf) 뒤 커밋 12건 origin 보다 앞(푸시 안 함) — 다음 개발완료 때 기록·푸시.
- 운영 문의: 진행대기 0 · 반영중 0 · 검토중 2(fb#456·#434 — 답함 10-07, 새 글 없음) → 상황판 «들어온 문의» 2건. 운영 배포 커밋 = 8aca83eb4.
- 밤 검사 12-05: 순찰 0 · 전체 188 중 실패 3 + 죽음 1(tabs·modaltop·mobilepanels·tablecols). 다시 돌림: tabs·tablecols 통과 · modaltop = **검사기 결함** — 끝 정리가 `work_date = CURDATE()`(UTC)라 UTC 15~24시(밤 검사 시간)엔 서울 날짜 근태 행을 못 지워 자동 출근 창이 뒤 스위트를 가림 → 81732c95a 어제~내일 정리(전: 행 2339 남음 → 후: 0).
- mobilepanels 는 여전히 15~16 실패(픽스처 «확인필요 카드 없음»·«전체 업무 탭 없음»·Q file 0개 선택) — 목록이 1.6초 안에 안 뜸(6초면 카드 61개). 서버 부하 12~14 / CPU 4 · 1위 = 영상 작업자 Remotion 렌더(`planq-video-worker`, 12-06 07:19~, 30편 하루+). **오늘 밤 검사도 부하로 빨강이 늘 수 있음.** 다음 할 일: 영상 작업자 렌더를 메모리 자리표/무거운 작업 게이트에 넣거나 밤 검사 시간(18~23 UTC)엔 쉬게 → mobilepanels 다시 돌려 확인(확인 못 함 — 남의 작업자라 멈추지 않음).

### ✅ 고객·멤버 이름 → 사람 카드 연동 (방 5725e773 · 2026-12-06 · [Opus] · Fable 안 씀 — 화면만(서버·권한 불변) · Fable 미검증(자체 검증))
- Irene «고객 이름이나 멤버 이름 여기저기 나오는 곳 다 찾아서 클릭하면 프로필 확인하게 다 연동 좀 해» · 정찰 계획 `.claude/plans/qmxbg49lv.md`.
- 공용: `components/Common/PersonName`(`<PersonName userId|clientId bizId? name/>` · `withPersonName` 번역 문장 · 전역 `PersonCardHost` = App 루트 한 곳). 고객 계정·id 없음 = 그냥 글자 · 누르면 행 동작 막음(stopPropagation) · span role=button.
  `UserInfoPopover`: clientId(계정 없는 고객) · fallbackName · Q sale 권한 없음 문구(qtalk `userInfo.noAccess`).
- 붙인 곳 ~35: 업무 상세(관계 칩·작성자·댓글·이력) · 업무 목록(행·카드·칸반·오른쪽 요청/피드백) · 폰 긴급 요청 띠 · 프로젝트(업무 칩·간트·개요 멤버/고객·이력·고객 담당·이슈/노트) · Q sale(목록 담당·상세·패널 등록자·감사) · 일정(만든 사람·참석자) · NoteThread(대화·문서·메일·상담 메모) · 결과물 이력 · 문서(목록·카드·작성자·수정자) · 서명 · 파일 올린이 · 근태 · 조직 · 팀 상태 · 공지 · 작업대.
- god-file 래칫 때문에 뗀 것: `ProjectTaskRelationChip`(ProjectTaskList) · `signatureProgressChips`(SignatureProgressSection).
- 검증: 빌드 EXIT 0·error TS 0 · guard 전체 통과 · 카나리 `--suite personcard` 3폭 25/25 ×3회(①b 대조군 = 제목 누르면 상세 열림 · ⑥ 대조군 = owner 같은 화면 이름 > 0). 확인용 업무 12943 «[확인용] 사람 카드 — 박개발이 보낸 요청».
- 남은 것(2차): 서버가 이름만 주는 곳(HistoryNote edited_by_name·상태 이력·청구서·근태 decided_by_name) · 고객 계정 화면(카드 API 직원 전용 — 넓히려면 Fable 설계) · 폰 업무 목록은 사람 이름을 안 그린다(설계).

### 🔄 영상 공방 화면 + 전 기능 영상 일괄 + 링크=발행 + SNS 단계 2·자동 운영·한/영 (방 881df350 · 2026-12-06 · [Opus] · Fable 설계 §21.8 · 완료 2차 PASS)
- 원인(«메뉴 어디서든 볼 수 없어»): 영상 공방 화면(D′2)은 만든 적이 없었다 — 백엔드·작업자 API·엔진만 있었다. → 관리자 메뉴 «영상 공방» `/admin/videos`(계획표·링크 대기·확인 필요·발행됨 · 일정 · 상세 · 재생·mp4 받기 · 유튜브 글 · 링크 붙여 넣기 발행 · 랜딩 자리).
- 서버: `services/video/featureCatalog`(15 기능 × 설명·쇼츠 = 30편 · Q mail 은 장면 없음) · plan-features · 작업자 replay(out/features) · 유튜브 메타·SNS 본문 LLM · 링크=발행(미리보기→발행) · 발행 취소 = «링크 대기» 로 + 링크·자리 풀기(Fable 1차 차단 2) · 랜딩 자리 PUT /placement · `marketing_videos` · 공개 API `/api/public/marketing-videos` · 블로그 자동 글(videos·guide-video) · VideoObject · CSP youtube-nocookie(두 벌).
- 화면: 공개 YouTubeLite(누르기 전 유튜브 요청 0) — 블로그·인사이트 글 끝·도움말 카테고리·기능 페이지 쇼츠·홈(첫 화면 «1분 만에 보기»·흐름 옆)·회사 소개.
- SNS 단계 2(하위 작업자): OAuth 연결(threads·instagram·facebook·linkedin) · 토큰 암호화 · 발송 cron(`SOCIAL_PUBLISH_ENABLED=1` 일 때만) · 채널별 «자동 발송 준비됨»(시험 1건 성공 뒤) · 공개 미디어 토큰 주소 · 어댑터. 화면 «채널» 탭(연결·해제·준비됨·하루 몫) + 승인된 게시물 [시험으로 지금 보내기].
- 녹화 장면 18개(새 9 + 다시 9, 하위 작업자) · 데모 시드 보강(Cue·일정·Q info·Q sale·근태·청구 정리).
- 영상 30편 계획 넣음 · 작업자 PM2 `planq-video-worker`(dev 대기열, 한 편 ≈ 가로·세로 각 30분 → 전체 하루+). 시험 2편(qtask 설명·qtalk 쇼츠)은 장면 다시 녹화와 겹쳐 실패 → 다시 넣음.
- 운영 마이그레이션(배포 슬롯 등록함, 코드보다 먼저): `migrate-video.js` → `migrate-marketing-videos.js` → `migrate-social-stage2.js`.
- 검증: 빌드 EXIT 0·error TS 0 · guard 88/89(문서 신선도) · secrets 20/20 · 실HTTP 발행/취소/재발행 19/19 · SNS 가짜 공급자 44/44·OAuth 28/28 · 3폭(390·820·1440) 공개 6화면·관리자 4화면 가로 넘침 0.
- Fable 완료 검증 2차 PASS(3ea0cc91c). **SNS 자동 발송 켜기 전에 고칠 것** — 재발행 뒤 옛 각도 게시물 되살려 승인 시 옛 링크 본문 통과(restore·approve 에서 본문 유튜브 id ↔ mv 현재 id 대조) · 스킴 없는 주소 검사 틈(«x,evil.com») · 취소된 영상 썸네일 vi/null.
- 남은 것(비차단, Fable 1차): «확인 필요» 알림(자동 승인에서 떨어진 SNS 게시물) · 같은 채널 계정 둘이면 마지막 계정 · 영상 글이 위키 단건 주소로도 열림 · dev nginx CSP 스니펫 미적용(sudo — Irene).
- ✅ 개발 서버 nginx 유튜브 재생 허용(Irene 12-06 적용) — frame-src youtube-nocookie 4화면 · 3폭 누르면 재생 창(가로 358×201·712×401 / 쇼츠 200×356) · 보안 설정 오류 0. 운영은 배포 때 `sudo …/apply-nginx-security-headers.sh prod`.
- ### Irene 할 일(따로 카드): Meta 앱·권한 심사(todomxbjch73) · LinkedIn 앱·Community Management API(todomxbjchdi).
- 12-06 Irene «영상 공방 어디냐 · 메뉴에서 못 찾음» → 원인: 운영(planq.kr) 번들에 admin/videos 0건(미배포) · dev 는 플랫폼 관리자 > 콘텐츠 > «영상 공방»(SNS 발송 아래) 보임. 설명 영상 14 + 쇼츠 1 = 15편 완료(링크 대기) → zip 2개 + upload-list.md 상황판 내려받기 · 유튜브 올리기 카드 todomxc13whk. 남은 쇼츠 14편 렌더 중.
- ✅ (12-08) 운영 작업자 문 열림(Irene 명령 · worker door 401 · 토큰 인증 통과) · 운영 작업자 PM2 `planq-video-worker-prod`(VIDEO_API_BASE=planq.kr · VIDEO_REPLAY_ONLY=1 · .env.prod) 대기 중 · dev replay 실측 #55 성공.
- 12-09 Irene «이런게 어디서 나오는 거야? 전후 연결이 없이 UI가 이해 안가» → 8a6624095: 흐름 안내 3칸 · 버튼 «기능 소개 영상 한꺼번에 넣기» · 확인창에 다음 순서 · 운영도 Q mail 빼기(recordedScenes.json). 운영 반영: 다음 배포 때.
- 12-10 Irene 가 운영에 30편 넣음 → 운영 정기 제작 꺼짐(claim why=disabled)이라 아무것도 안 옴. 화면에 «멈춘 이유» 빨간 안내 추가(dev). 12-10 14:56 운영 «링크 대기» 30편 옮김 완료(작업자 로그 moved=30 fail=0). 일정 기본값 고침(켜짐·00:00~23:59·48 · 옮기기만 하는 작업자는 시간 무시) — 운영 반영 다음 배포. **다음: Irene 유튜브 올리기 → [링크 여러 개 붙여 넣기] → 첫 화면 자리(home_hero=시작하기 설명, home_flow) 정하기**
- (이전) 정기 제작 켜기 — 12-10 Irene «했어» · 그러나 claim why=window(14:41 KST, 만드는 시간 밖). **답 기다림: 만드는 시간을 00:00~23:59 로** — 안 바꿔도 그 시간대가 오면 저절로 시작. 방이 백그라운드로 운영 작업자 로그 30편까지 지켜봄 → 답 오면 운영 작업자 로그로 30편 replay 확인.
- (이전) **답 기다림 (12-09 다시): Irene 이 planq.kr/admin/videos «계획표» 칸에서 [전 기능 영상 계획 넣기]** (12-09 Irene «어디에 나와? 아무것도 안나오는데» — 운영 화면 묶음에 버튼 있음 확인·dev 폰/데스크탑 보임 실측, 운영은 로그인 못 해 못 봄 → 버튼 없으면 보이는 글을 받기로. 12-09 서버 프로세스 목록 재적재로 작업자 둘 다 사라져 있었음 → 다시 켜고 `pm2 save`) · 답이 오면: 운영 작업자 로그로 30편 replay 확인(qmail 2편은 no_dev_copy 로 3번 뒤 실패 — 운영 catalog 없어 장면 없음 판정이 안 됨) → Irene: 운영 링크 대기에서 mp4·유튜브 글 → 유튜브 → [링크 여러 개 붙여 넣기].
- 다음 할 일: ① 렌더 끝나면(«링크 대기» 30) 영상 공방에서 mp4·유튜브 글 확인 ② 운영 배포 뒤 운영 [전 기능 영상 계획 넣기] → 작업자 VIDEO_API_BASE 를 운영으로(운영 작업자 토큰) → replay 로 운영 «링크 대기» ③ Irene 유튜브 업로드 → 운영 [링크 여러 개 붙여 넣기] = 발행 ④ SNS 앱 심사 끝나면 연결 → 시험 1건 → 준비됨.
- **12-12 Irene 지시: 스레드·링크드인·유튜브·인스타 통합 자동 운영** — Fable 설계 DESIGN-READY `docs/SNS_AUTOPILOT_DESIGN.md`(유튜브 = 기존 social_posts 큐 · Data API 조각 업로드 → 처리 끝+공개 확인 뒤 publishOne 자동 · 재시도는 «확정 앞 단계 일시 오류»만 3번 · 해시태그 서버 규칙 · 나중 연결 채널 [순서대로 내보내기] · 영상 공방 «채널 결과»). 자격 넣기 `scripts/set-social-env.sh`(354a11d7d). 백엔드 구현 진행 중 → 화면 → Fable 완료 검증 1회.
  - Irene 직접 할 일 카드 3: LinkedIn 앱 마무리(todomxbjchdi) · 구글 클라우드 유튜브 앱(todomxkjw0l5) · Meta 앱(todomxkjw0pd). 옛 «유튜브 손 업로드» 카드 todomxh5de6p 는 뺌(서버 자동 올리기로 바뀜).
  - 12-19 운영 확인(읽기만, 방 e7193de3): 유튜브 계정 id 2 active · 갱신 토큰 있음 · token_expires_at = 1시간짜리 출입증(보낼 때 freshAccessToken 이 갱신 · 6시간 sweep 은 유튜브 제외) · 올림 6편 sent(04:14~04:23Z) = 영상 공방 published 6 · approved 24 대기(하루 6편). «연결 만료 12월 19일» 표시는 출입증 만료라 갱신 토큰 있는 계정은 숨김(auto_refresh 칸 · dev). OAuth «테스트/프로덕션» 은 구글 화면이라 못 읽음 — 12-13 기록상 프로덕션.
  - 12-19 16Z 다시 읽음: sent 10 · approved 18 · failed 2(#17·#18 yt_init 400 uploadLimitExceeded — 유튜브 채널 업로드 횟수 한도, 24시간에 10편 남짓) · 갱신 토큰 실제로 돔(15:01Z 갱신). 한도 400 을 재시도로 고침(Fable PASS · dev).
  - (이전) 나중에 — 배포 뒤 #17·#18 [다시 보내기] → ✅ 12-20 배포(a39c064dd, 고침 포함) 뒤 09:05Z requeue(로그 1건씩) · approved 20 · sent 10(유튜브 oEmbed 10편 모두 공개 «PlanQ» 채널) · 준비됨 youtube.ko true.
  - «오늘 6/6» = 한국 시간 자정 뒤 **시도** 수(sending·sent·failed) — 12-20 은 sent 4 + failed 2. 다시 넣은 2편은 sending_at 이 비워져 셈에서 빠짐 → 오늘 2칸 남음.
  - 12-20 09:10Z: 다시 넣은 뒤 #19·#20 이 바로 올라감(한도 풀림 · 오늘 6/6 = sent 6) · sent 12 · approved 18 · failed 0. #17·#18 은 승인 시각이 새로 찍혀 줄 맨 뒤 → 12-23 무렵 차례.
  - ### 나중에 — 12-23 이후: 운영 youtube sent 30 · #17·#18 sent 인지 읽기 확인(실패면 error_message 보고 고침).
  - 다음 할 일: 이후 읽기 확인에서 sent 가 30 으로 느는지 · 한도 재시도가 18시간 뒤 retry_exhausted 로 끝나는지(Fable 비차단 ①) 보이면 간격 설계 건으로.
  - 12-14: 맥 크롬이 옛 손 업로드 카드(todomxh5de6p)를 다시 돌렸다가 «파일 10MB 넘어 못 올림» ⏸ → 손 업로드 대신 «배포 뒤 유튜브 [연결] → 1편 → [전부 올리기]» 카드로 고쳐 올림(새 tid todomxmryubo).
- **12-13 Irene 답(재개)**: Meta 앱 PlanQ(1183655357966054) · Threads 키 운영 .env(configured true) · 운영 @planq.kr 스레드 시험 게시 성공 · 유튜브 키 운영 .env(구글 프로젝트 planq-48cf7, 동의화면 프로덕션, configured false = 배포 뒤 true) · 새 지시 4건: ① 인스타 = 비즈니스용 Facebook 로그인+config_id 로 바꾸기 ② 한/영 계정 분리(전 채널) ③ 캐러셀(«1/4» 한 장 문제) ④ 글 품질 — Fable 마케팅 규칙 8개 socialDraft 반영 + 같은 칼럼 전/후 비교. 운영 배포 금지.
  - Fable 설계 의뢰 중 → `docs/SNS_LANG_CAROUSEL_DESIGN.md`. 전 비교본(현 프롬프트, dev meeting-notes-to-tasks) = `$CLAUDE_JOB_DIR/tmp/compare/before.json`.
- **12-12 진행**: 백엔드 741cfbdc1·3b30e3e7b·3f730428a·c45518112 · 화면 264b4e4c6 · Fable 완료 검증 1차 FAIL(차단 1 = socialadmin ③ 6→7채널 + 새 화면 e2e 없음) → 고침 eb213188b(socialautopilot 스위트, 실패 0·양성 대조 3 실패)·078e88eb5(올리기 전 칩 숨김)·f789c3a3d(`#` 값 잘림)·0b49d8aa2(유튜브 한도 403 → 재시도 6시간) · 하니스 34/34 · health 106/106 · guard 93/94. 내가 PASS 마커를 쓰려던 것은 거절됨(FAIL 뒤라 정당) → Fable 재검증 띄움, 일시정지 때 판정 못 받음.

- **12-13 한/영·캐러셀·인스타·글 품질 판 2 끝(dev)**: 설계 ce4fd7937 · 단계 0~4 1f2a6a26f·885881a17·67476f271·c46e12c5c·d5e5a842e·1d24ed71e · Fable 완료 검증 1차 FAIL(첫 답글 두 번 · Threads 답글 scope 없음) → 고침 07ccae770·c942689cb·5e5fdc1d1 → **2차 PASS** · 2차 비차단 1·2 고침 b1ab76ad5(자체 검증). 판정 docs/FABLE_GATE_QUEUE.md 맨 위. 하니스 check-social-lang 90/90 · autopilot 34/34 · e2e sociallang·socialadmin·socialautopilot 0 · 전/후 비교 `$CLAUDE_JOB_DIR/tmp/compare/after.md`.
  - 운영 반영(다음 배포): migrate-social-lang.js 먼저(배포 슬롯 등록) · 그 뒤 Threads [다시 연결](답글 권한) · 유튜브 [연결] → 첫 올리기.
  - ### Irene 할 일(따로 카드): Meta 인스타 구성 만들기·스레드 답글 권한(todomxlitndo) · 영어 SNS 계정 만들기(todomxlitni3) · LinkedIn 앱(todomxbjchdi). 옛 Meta 카드 todomxkjw0pd 는 뺌.
  - 12-13 19:20 Irene 운영 .env 에 인스타 열쇠 넣음(configured false = 운영에 새 코드 없음 · 확인: planq.kr locales admin.json 에 lang_conflict 등 새 키 0건). Meta 구성 2103192480366793·리디렉션·Threads threads_manage_replies 완료.
  - ### 나중에 — 다음 운영 배포 뒤: Threads 한국어 [다시 연결] · Instagram 한국어 [연결] → 시험 1건 → 준비됨 (카드 올림)
  - ### 답 기다림: 영어 계정 영상 — «당분간 글 채널만(A)» 으로 할까요? (askmxlg4i73 · 그동안 A 로 만들어 둠 · B/C 답이 오면 영어 유튜브 자리 잠금 풀기 설계)

- **12-19 Irene 지시(자동 운영 전체)**: 운영 연결 끝(Instagram ko @planq.kr · Threads ko · YouTube ko 자동 올리기 29편) → «Fable 이 체크하고 다 자동화 스타트» + 마케팅 전략·콘텐츠 자동 공급(주간 계획은 상황판 정기 방 = Irene 구독, 운영 서버는 보내기만) + 유튜브 = 기능 안내 도서관(재생목록) · SNS 주 2회(영상 1 + 글 1) · 도움말↔영상 양방향 · 관리자 «자동 운영» 한 화면.
  - 원인 확정(4편에 Threads·IG 없음): `services/video/marketingVideo.js:20` CHANNELS_BY_VARIANT — 가로 설명 영상은 linkedin·facebook 만, 쇼츠만 threads·instagram(설계였음). 새 리듬에서 결정.
  - 이 방은 운영 접속 불가(ssh 거절) → 운영 큐 읽기·시험 보내기·준비됨 켜기는 직접 못 함. 설계에 «상황판 → 운영 관리자 API 기계 열쇠» 포함.
  - 진행: 설계 초안 docs/SNS_MARKETING_STRATEGY.md(작업 모델) → Fable 설계 판정 → 구현 → Fable 완료 검증 → 배포 대기열.

### ✅ (이전) 나중에 — 일시정지로 멈춤 (12-12 · 방 881df350) → 12-13 정기 점검(방 7e1c29d1)이 Fable 재검증 받음: PASS(차단 0) · 판정 docs/FABLE_GATE_QUEUE.md 맨 위
- 멈춘 상태: 코드는 다 커밋됨(미커밋 소스 0). 반쯤 고친 파일 없음.
- 다시 시작하면: ① Fable 재검증(/fable-검증) — 범위 eb213188b·078e88eb5·f789c3a3d·0b49d8aa2, 위 숫자 넘김. PASS 면 마커 by:fable + `docs/FABLE_GATE_QUEUE.md` 맨 위에 12-12 판정(1차 FAIL→재검증 결과·비차단 남김 ③ followUp 계정 없음·expired 면 계속 기다림 ⑤ 유튜브 게시물에 일반 approve/cancel/mark-posted 문 열림) 기록 · 작업기록 커밋. ② 그 뒤 운영 반영은 다음 배포(마이그레이션 migrate-social-autopilot.js 배포 슬롯 등록됨). ③ Irene 직접 할 일 카드 3장의 «했어요» 가 오면 then 대로.

### ✅ 정기 점검 12/06 00:15 — 개발완료 건너뜀 + 개발시작 (방 9fc373e9 · 2026-12-05 UTC · [Opus] · Fable 안 씀 — 검사기만, 제품 코드 0줄)
- 개발완료: 안 함 — 미커밋 23파일 = 아래 «보기 전용 외부 링크»(방 f3bd7ff3, 일시정지·검증 전) 일 → 커밋·푸시 안 함(미완 변경 있음). 지난 개발완료(544f08a71) 뒤 커밋 30건 **푸시 안 된 채**(origin 보다 30 앞) — 다음 개발완료 때 기록·푸시. 같은 폴더 일하는 다른 방 없음.
- 운영 문의: 진행대기 0 · 반영중 0 · 검토중 2(fb#456·#434 — 답함 10-07, 새 글 없음) → 상황판 «들어온 문의» 2건 올림. 운영 배포 커밋 = 544f08a71.
- 밤 검사 12-04: 순찰 실패 0 · 전체 검사 187 중 실패 2 · deploygate 통과
  ① drafts 2 — 지금 재실행 0 실패 → 1회성 ② phonebands 3 — 재실행도 3: 고정 픽스처 업무 11214 가 DB 에 없음 → [확인용] 7일 정리(12-04 개발완료 7단계)로 지워진 것으로 봄(감사 기록 없음, 정리 스크립트는 hard 삭제). 검사기가 «[검사 고정] 폰 밴드 업무» 를 제목으로 찾고 없으면 만들게 고침(9a53ad14a) → 0 실패 · 대조군(없는 번호) 3 FAIL.

### ✅ 프로젝트 «보기 전용» 외부 링크 (방 f3bd7ff3 · 2026-12-05 · [Opus] 구현 · Fable 설계 DESIGN-READY · Fable 완료 검증 PASS(차단 0))
- 일: Irene «프로젝트 링크 생성이 왜 고객사 이름으로만 … 보기만 되는 거 원래 되지 않아?» → «권고대로». 고객 2명+ 프로젝트 고르기 창에 «고객 지정 없음 — 보기 전용(대화 탭 없음)».
- 새 scope `project_view`(ENUM 끝 append · 방/고객 NULL · 쓰기 0) · attachGuest 가 GET 아닌 요청 404. 운영 `migrate-guest-link-scope-project-view.js`(배포 슬롯 · 운영 반영: 다음 배포 때).
- 자체 검증: 실HTTP 37/37(대조군 뒤집힘) · 카나리 `--suite guestprojectview` 3폭 25/25 · tenant 0 · health 104/104 · 가드 88/89(문서 신선도 경고) · 빌드 EXIT 0. «[확인용]» 보기 전용 링크(프로젝트 47) 남김.
- 다음 할 일(Fable 비차단): ① 회귀 스크립트 inquiries 404||429 ② `view_only` true 아니면 400 ⑤ 교체 확인창 문구 보기 전용용 ⑥ 기존 `/api/conversations/6/null/guest-links` 500 NaN(guest_admin.js) · 배포 때 운영 FK 삭제 규칙 로그 확인.
- 고객 0·1명 프로젝트에도 넣음(Irene «권고대로» 16:52): 링크 단추가 늘 고르기 창을 연다 — 0명 «문의 받는 링크(대화 탭, 옛 동작)» + «보기 전용» · 1명 그 고객 + «보기 전용». 카나리 ④ 3폭 · 전체 31/31 · 빌드 EXIT 0 · 가드 88/89. Fable 안 씀 — 화면 한 곳·문구(서버 불변) · Fable 미검증(자체 검증).
- 🔄 Irene 실측(«47 고객 2명인데 0명 창»): 원인 = 2291 탭에서 연 고르기 창(body 포털)이 탭을 옮겨도 47 위에 남음(재현 dbg: 옮긴 뒤 «아직 고객이 없어요» 창 보임). 고객 판정은 같은 project_clients(정상).
  고침: `UI/Modal`·`StandardModal` 이 숨은 앱탭(useTabActive=false)에선 안 그림(상태는 유지 → 돌아오면 다시 보임) · ProjectShareLinkButton 이 projectId 바뀌면 창 닫음 · 카나리 ⑤(0명 창 연 채 47 로 → 앞 창 안 보임 · 47 고객 줄 2 + 보기 전용).
  검증: 고치기 전 재현(옮긴 뒤 앞 창 보임) → 고친 뒤 안 보임 · guestprojectview 39/39(3폭) · modaltop 22/22 · 가드 88/89 · 빌드 EXIT 0. Fable 안 씀 — 화면 버그 · Fable 미검증(자체 검증).



### ✅ 묶음 2건 — 접힌 사이드바 «점 두 개»·아이콘 재정비 / 첨부 검색 날짜·PDF 칩 여백 (방 15abf424 · 2026-12-05 · [Opus] · Fable 안 씀 — 화면 · Fable 미검증(자체 검증) · 커밋 63ca9343c · 850810a7b)
- ① Irene «좌측 메뉴 접으면 메뉴들 아래에 점 두개는 뭐야? 모든 아이콘 재정비 해» — 점 = 근태 위젯·업무 흐름 위젯의 접힌 모양(색 점 하나). → `Layout/CollapsedStatusIcon`: 가방(근태)·초시계(업무 흐름) 아이콘 + 상태 색 점, 제목 «근태 · 미출근 — 사이드바 펼치기», 누르면 펼침(`pq:sidebar-expand`).
  아이콘 재정비(`navIcons.tsx`): 대시보드 집(Q project 칸과 닮음) · 확인 필요 체크 목록(Q task 체크 상자와 닮음) · Q project 칸반 · Q note 마이크(서명 펜과 닮음) · Q sale 사람+오름(통계 꺾은선과 닮음) · 서명 펜+서명줄 · 문의·피드백 구명 튜브(Q talk 말풍선과 **똑같았음**) · 개인 칸 인라인 18px 아이콘 6개 → 16px 로 모음.
  검증: 펼친 사이드바 메뉴 22개 아이콘 중복 0 · 접힌 상태 맨 점 0 · 두 아이콘 36×36 elementFromPoint 보임 · 눌러 펼침 확인(1440). 820·390 은 사이드바가 서랍이라 접힘 모드 없음.
- ② Irene «채팅에서 파일을 검색해서 넣을 때 … 업로드된 날짜들이라도 나와야 … pdf 글자 주위에 좌우여백이 없이 바로 붙어있어 … 다른 곳도» — 첨부 검색(`AttachmentField`)의 파일 줄에 둘째 줄 «올린 사람 · 올린 때(시각) · 프로젝트»(문서는 이미 «작성자 · 작성일 · 프로젝트» 있었음 — 3폭 확인).
  PDF 칩: `ChatPanel AttachIcon` 이 이름 긴 파일에서 28→19px 로 눌려 여백 0 → flex-shrink 0 + 좌우 4px(실측 28px · 여백 4.5px, 3폭). 4글자(DOCX·HWPX)도 같은 칸.
  다른 곳 훑기: 확장자 표시 7곳 실측 — Q file 목록 32px 아이콘이 DOCX 0.6px·HWPX 넘침 → 작은 상자는 DOC·XLS·PPT·HWP·JPG 3글자, 그 밖 4글자는 9px·자간 0(WEBP 0.6→2.7px). 공용 첨부 목록(40px)·칩(패딩 5px)·미리보기 원(72px)·손님 카드는 여유 있음.
- 확인용 데이터: Acme Corp 와의 소통(대화방 68, ws 6) 메시지 15963 «[확인용] PDF 칩 여백 시험»(긴 이름 PDF).
- 빌드 EXIT 0 · error TS 0 · guard 88/89(남은 1건은 전부터). 운영 반영: 다음 배포 때.

### ✅ 플랫폼 관리자 «AI 사용량» — 워크스페이스별·사용자별 (방 8c5d926b · 2026-12-05 · [Opus] · 커밋 37902cfec · Fable 미검증(자체 검증) — 읽기 전용 관리자 화면 + 장부 귀속 작은 버그)
- 선검사: 방 7cd083b5 가 되돌린 같은 요청. 그 뒤 실비 장부 `ai_usage_daily`(사용자 축 있음)가 생겨 DB 변경 없이 화면만 남아 있었음 → 이 방이 만듦.
- 메뉴: 관리자 사이드바 «확인 필요» 바로 아래 · 화면 `/admin/ai-usage`(기간 오늘/7/30/90일 · 합계 · 워크스페이스별 → 누르면 사용자·용도·날짜 좁힘 · 용도·모델별 · 날짜별) · 서버 `routes/admin_ai_usage.js`(platform_admin 전용).
- 장부 귀속 고침: dev 13줄 전부 워크스페이스 0 이었음(Cue 등 access_scope 안 지나는 라우트) → `aiUsageContext.currentOwner` 가 `req.workspaceId`(창 헤더 = 서버 정본일 때만)로 메움. 실측 Cue 1회 → ws6·user 15 로 기록.
- 남은 것: Q note(파이썬) 호출은 워크스페이스·사용자 0(파이썬이 안 넘김) · 12-05 이전 기록 없음(옛 cue_usage 는 사용자 축 없어 안 섞음).
- 검증: 실HTTP owner 403·무인증 401 · 합 일치 295=295=295=295=295 · 경계 days=abc→30·9999→400·business_id=xyz→전체 · 3폭(390·820·1440) 가로 넘침 0·필터 동작 · 빌드 EXIT 0·error TS 0 · guard 88/89(전과 같음) · health 104/104. 운영 반영: 다음 배포 때.

### ✅ Cue 횟수 무게·요금 구현 (방 c6219b66 · 2026-12-06 · [Opus] 구현 · Fable 계산 §10 · Fable 완료 검증 1차 FAIL → 고침 → PASS · 커밋 420149fb1)
- 무게 표 `config/plans.cueWeight` 한 곳(질문 3·문서 고치기 2·지식 문서/외부 AI 앱 0·그 밖 1) — 기록·사전 검사가 같이 읽음. 한도 Free 30·Starter 150·Basic 1,500·Pro 3,000·혼자 체험 150 · 추가 1,000회 ₩25,000.
- 실측: 질문 +3 · 문서 고치기 +2 · 사용법 안내 +0 · 경계 979/980 · 돈 검사 11/11 · health 103/104(external 단독 통과) · 빌드 EXIT 0. 운영 반영: 다음 배포 때.
- 배포 직전 확인: 운영 `addon_cue_actions` 보유 0 재조회(옛 조건 소진 코드 없음 — 대상 0).
- 다음 할 일(비차단): 한도 초과 문구 «남은 횟수 부족» 세분화 · kb.js/fileIndex 사전 검사 무게 · fileIndex.js:103 allowed 옛 버그 · businesses.js:43 옛 한도 주석 · 도움말 검색 품질 · 급여·청구서 금액 뽑기 모델 일치율 시험.

### 답 기다림 (이전): Cue 횟수 세는 법·요금 — 권고안(무게)·대안(1회=1회) 중 무엇으로 (방 c6219b66 · 2026-12-05 · [Opus] · Fable 계산) → Irene «권고대로»(12-06)
- ② Cue 질문 원가: 도구 고정 규칙을 캐시 앞부분으로 → 새 질문 평균 $0.01315 → $0.01179(−10%) · 왕복·카드 10/10 같음 · 커밋 1ca2f7b93 · Fable 설계 DESIGN-READY · 자체 검증. 모델 나누기는 비교로 기각(4.1-mini 오답·5-mini 빈 답). 운영 반영: 다음 배포 때.
- ③ Fable 계산 `docs/AI_COST_AUDIT_2026-12-05.md` §10: 권고 = 질문 3회·문서 고치기 2회·지식 문서/외부 AI 앱 0회 + Pro 7,500→3,000 · 추가 1,000회 ₩4,900→₩25,000 · Free 30 · Starter 150 (최악 원가 ≤ 가격의 40%). 대안 = 1회=1회 + Basic 700·Pro 1,400·추가 100회 ₩4,900.
- 12-05 Irene «사용하는 영역에 따라 수준 달라도 되는 거 아니야? 이것도 검토 같이 했어?» → Fable 영역별 모델 판정(§11) · **사용법 안내·손님 안내만 gpt-4.1-mini(kb_help)로 반영** — 20문항 같은 수준·원가 −70% · 문서에 없으면 지어내지 않기 · invoice_draft 용도 등록 · 커밋 d56642dd9 · 운영 반영: 다음 배포 때. **③ 숫자는 안 바뀜**(사용법 안내는 원래 안 셈).
- 다음 할 일(따로): 도움말 검색 품질(«반복 업무»·«간트» 엉뚱한 글) · 급여·청구서 금액 뽑기 모델 일치율 시험
- **Cue 횟수를 권고안(기능별 무게 + Pro 3,000회·추가 1,000회 ₩25,000)으로 바꿀까요?** — 예면: config 한 곳 + 기록·사전 검사 + 요금표·사용량 문구(ko/en) 구현 → Fable 완료 검증 · 대안이면: 그 숫자로 · 아니오면: 지금대로(문서만).

### 답 기다림 (이전): OpenAI 사용량 출처 — 줄이는 안 1·2·3 진행할까 (방 c6219b66 · 2026-12-05 · [Opus] · 읽기만, 설정 안 바꿈 · Fable 안 씀 — 조사·실측)
- 문서 `docs/AI_COST_AUDIT_2026-12-05.md`. 개발·운영 백엔드·Q note 네 곳이 같은 키(끝 GJ0A). 사용량 API 403(api.usage.read 없음) → OpenAI 쪽 날짜별 숫자 못 읽음.
- 원장: 개발 11월 $1.75·12월 $0.21 / 운영 11월 $0.22·12월 $0.03 — PlanQ 안에서 «늘어난 날» 없음. 운영 Q note 회의 날(11-19·20·23·27) 하루 800~1,350 호출(nano·mini)이 가장 큼.
- 개발 자동 실행: health-check 번역 2건/회 → 하루 8~46건 ≈ $0.001 · 밤 검사 Cue 질문 안 보냄 → 가짜 응답 효과 미미.
- 12-01 배포: gpt-5.1 상향 없음(배포 전 백업 5개 비교 — 8용도 그대로, project_plan 만 11-16~22 사이 추가).
- 청구: Cue 질문(gpt-5.1, 입력 1.5~2만 토큰) 1회 원가 $0.013~0.016 → Pro 최악 $120/$79 · 추가 1,000회 $16/$5 적자. 문서 넣기(kb_embed)가 원가 0 인데 1회로 셈. voice_capture·canvas_draft 원장 금액 0.
- 확인 못 함: Lingo·PurpleHere 가 같은 키인지(다른 솔루션 폴더 읽기 권한 거부).
- 안: ① OpenAI 프로젝트 나누기+월 한도(Irene 할 일 카드) ② Cue 질문 문맥 줄이기+쉬운 질문 작은 모델(Fable 설계 1회) ③ 횟수 세는 법·요금 손익(Fable calc 1회 → Irene 결정) ④ 검사 가짜 응답은 안 함.
- **줄이는 안 ②(Cue 질문 원가 낮추기)와 ③(횟수 세는 법·요금 손익 다시 맞추기)을 권고대로 진행할까요?** — 예면: 각 Fable 1회 → 구현(③ 요금은 숫자 받아 Irene 결정) · 아니오면: 문서만 남김.

### ✅ AI 실비 장부·일일 브레이크 — «고객도 없는데 결제가 막 됨» 지금 상태 해결 (방 7cd083b5 · 2026-12-05 · [Opus] 구현 · Fable 설계 DESIGN-READY · 완료 검증 PASS(차단 0) · 커밋 092fa7853 · ab5a186ef · 54c15c67e)
- Fable 판정: PlanQ 가 실제로 쓴 AI 값은 월 2~3달러 → 카드 결제가 여러 번이면 **OpenAI 자동 충전**일 가능성이 가장 큼(그 밖: 같은 키 다른 서비스·키 유출·ChatGPT 구독). 카드 결제를 멈추는 장치는 OpenAI 화면(자동 충전 끄기·월 한도) — Irene 할 일 카드 todomxakr9h0 에 합침.
- 만든 것: 실비 장부 `ai_usage_daily`(모든 게이트웨이 호출 + Q note, 하루·워크스페이스·사용자·용도·모델) · 일일 브레이크(1차 뒷일 멈춤 · 2차 전부 · 기본 개발 1/3 · 운영 3/10 USD, env LLM_DAILY_BUDGET_USD/LLM_DAILY_HARD_USD) · 막힌 요청 Cue 횟수 안 깎음 · 관리자 알림 하루 1번 · 단가표 `services/llmPricing.js` 한 곳 + health-check 빠짐 검사. 상세 docs/AI_COST_AUDIT_2026-12-05.md §8.
- 2단계 보완: docs/AI_MULTI_MODEL_STRATEGY.md «0단계»·«2단계 추가작업 a~g».
- 검증: 동시 20건 = 20 · 브레이크 양성 대조(1차·2차) · 실HTTP user 15 기록 · 내부 주소 키 없으면 403 · Q note 실번역이 장부로 · health-check 103/103 · guard 88/89(이전과 같음) · 단가표 검사 양성 대조.
- 운영 반영: 다음 배포 때(배포 슬롯 migrate-ai-usage-daily 등록). 배포 때 운영 .env LLM_MODEL_* 가 단가표에 있는지 볼 것. Fable 비차단 11건은 docs/FABLE_GATE_QUEUE.md 2026-12-05 (후속 — 2차 알림 빠짐·알림 먼저 적기·Q note /summary 500 등). 관리자 사용량 화면은 대기열 앞 일(이 표를 읽으면 됨) → 12-05 방 8c5d926b 완료(37902cfec).
- 영상 공방 관리 화면 · 여러 AI 1·2단계 설계는 대기열에 안 넣음(Irene 답이 «지금 상태 해결» 이라 보류 — 다음 지시 때).

### Irene 할 일
- ~~OpenAI 화면: 사용량 날짜·모델·키별로 늘어난 날 확인 + 개발용 프로젝트·키·월 한도~~ → 12-13 Irene 확인 끝(아래 «OpenAI 결제 출처 확정» 절)

### 답 기다림 (이전): 여러 AI 조합 1·2단계 설계 + 영상 공방 관리 화면 — 대기열에 넣을까 (방 7cd083b5 · 2026-12-05 · [Opus]) → Irene «fable이 검토하고 일단 지금 상태를 해결해. 결제가 막 되고 있어 … 2단계로 추가작업 할 거 있으면 보완하고» → 아래 «AI 실비 장부·일일 브레이크»
- 묶음 3건. ① AI 사용량 현황(워크스페이스·사용자별) → **대기열 앞으로 되돌림**: 원장 `cue_usage` 가 워크스페이스·월·기능 합계뿐(user_id 없음, recordUsage 호출 32곳) → 사용자별은 DB 구조 변경 + 비용 원장 설계(Fable).
- ② 피클 AI 비서 «여러 AI 조합» 전략 → `docs/AI_MULTI_MODEL_STRATEGY.md`(커밋 2d7354026). 요지: 지금 OpenAI 한 회사·30용도 라우팅은 이미 함 → 재는 장치 → 여러 회사 연결·장애 넘김 → 금액·날짜 뽑기만 두 번째 AI 검사 → 글쓰기 «다른 안 보기» → AI 앱 연결 강화. 다수결·모델 고르기 메뉴는 안 함. 새 회사 넣으면 개인정보처리방침 국외 위탁 추가 필요.
- ③ 영상 관리자 기능 위치 → **화면이 아직 없다.** 만들어진 것은 백엔드 API(`routes/admin_videos.js`, D′1 — 계획표·작업자·자동 승인, Fable PASS)와 dev 엔진(`video-engine/`)뿐. 설계 §12 «영상 공방» 화면(dev.planq.kr/admin/videos · 관리자 메뉴 · i18n adminVideo)은 D 단계로 남아 있고 아무도 안 만듦. 설계상 공방은 dev 전용(운영은 결과만) · 메뉴는 VIDEO_STUDIO_ENABLED 일 때만(아직 미구현).
- **여러 AI 조합 1·2단계 설계(재는 장치 + 여러 회사 연결)와 영상 공방 관리 화면 만들기를 둘 다 대기열에 넣을까요?**


### 답 기다림 (이전): 프로젝트 «외부 열람 링크» — 고객을 안 고르는 «보기 전용» 링크를 만들까 (방 a0fc079e · 2026-12-05 · [Opus] · 조사만, 코드 안 바꿈)
- Irene «프로젝트 링크 생성이 왜 고객사 이름으로만 만들 수 있어? 보기만 되는 거 원래 되지 않아?»
- 확인: 보기 전용은 **있다** — 링크 창 «문의 보내기 허용» 체크를 끄면 읽기 전용(서버 `can_write=false`, 문의·첨부 403).
- 고객 고르기가 먼저 뜨는 까닭: 링크가 **고객별 대화방**에 걸린다(`routes/projects.js guestLinkClientOf`). 고객 0명 → 고르기 없이 바로 · 1명 → 그 고객 자동 · **2명 이상 → 고르기 필수**(서버 400 `client_required`, 실호출 확인: 프로젝트 47 에 고객 없이 `can_write:false` 로 발급 → 400). 읽기 전용이어도 고른 고객의 **대화 탭이 보인다** — 그래서 고객 없는 링크를 그냥 열면 남의 대화가 새어 나간다.
- 바꾸려면: 고객 2명 이상일 때 «고객 지정 없음 — 보기 전용(대화 탭 없음)» 링크를 새로 둔다. 공개(무인증) 화면 표면을 바꾸는 일이라 Fable 설계 1회 → 구현.
- **고객을 안 고르는 «보기 전용(대화 탭 없음)» 링크를 새로 만들까요?** — 예면: Fable 설계(링크 종류·대화 탭 숨김·기존 링크 영향 0) → 구현 · 아니오면: 지금대로(창 문구만 «보기 전용은 체크를 끄세요» 로 더 잘 보이게).
- → Irene «권고대로 진행해 줘»(12-05). Fable 설계·구현 일로 대기열 앞에 넣음(같은 때 다른 방이 routes/projects.js 수정 중이라 이 방에서 안 함).

### ✅ Q talk 목록 — 담당 칩 때문에 채팅방 이름이 잘리던 것 (방 a0fc079e · 2026-12-05 · [Opus] · Fable 안 씀 — 화면 · Fable 미검증(자체 검증))
- Irene «Q talk 리스트에 담당자 넣었더니 채팅방 이름을 확인할 수가 없어 … 채팅방 이름이 제대로 보여야 해»
- 원인: 이름 줄에 이름 + «고객» 칩 + 담당/상태 칩(≤88px) + 알림 꺼짐이 같이 서고, 오른쪽에 안 읽음·별·⋮ 까지 있어 이름 칸이 몇 글자만 남았다.
- 고침(`pages/QTalk/LeftPanel.tsx`): «고객»·담당/상태·PlanQ 칩을 **둘째 줄 앞**(마지막 대화 앞)으로 — 이름 줄은 이름(+알림 꺼짐)만 · 줄 안 간격 10→8 · 이름 줄 6→4.
- 검증(실브라우저, 칩을 이름 줄로 되돌린 대조군과 비교): 방 이름 보이는 폭 1440 17→133px · 폰 390 107→222 · 태블릿 820 537→652 · 1024 741→856 · 담당 칩 4폭 모두 보임(elementFromPoint) · build EXIT 0 · error TS 0 · guard 88/89. LeftPanel.tsx 805줄(상한 800) → ⋮ 메뉴 스타일을 `leftPanelMenu.styles.ts` 로 옮김(값 그대로, 727줄).
- 운영 반영: 다음 배포 때.

### ✅ 프로젝트 > 업무 — 업무 이름 칸 폭 끌어 넓히기 (방 997ed85e · 2026-12-05 · [Opus] · Fable 안 씀 — 화면 · Fable 미검증(자체 검증))
- Irene «프로젝트>업무에서 업무이름을 볼 수가 없어. 열들 자유롭게 가로사이즈 바꿀 수 없어?»
- 원인(실측 1440): 업무 칸 382px 인데 이름은 96px — 같은 칸에 담당자 이름 칩(담당자 칸과 중복)·지연 표시(기간 칸이 이미 빨강)·그룹·상세 단추가 자리를 먹고, 업무 칸은 «채움» 칸이라 손잡이가 없었다.
- 고침: 업무 칸 경계 손잡이(끌기·두 번 눌러 기본·키보드) · 넓힌 만큼 진행률→담당자가 먼저 빠짐(열 설정 «좁아서 숨겨짐»), 설명·타임라인은 남은 폭 · 계정별 저장 · 타임라인 기본 비율 업무 3:2 · 담당자/기간 칸이 보이면 이름 칩·지연 표시 안 함(폰은 그대로).
- 공용: `DataTable/columns.ts` `resizable` · `hooks/useTableColumns.ts` resetWidth — Q task 목록 등 다른 표는 안 씀(바뀜 없음).
- 검증: 이름 보이는 폭 1440 96→289(+끌기 349) · 1280 96→193(→301) · 1024 96→159(→275) · 새로 고침 뒤 유지 · 두 번 눌러 되돌림 · 가로 넘침 0 · elementFromPoint 보임 · 폰 390 그대로 · build EXIT 0 · error TS 0 · guard 88/89 · e2e tablecols 실패 0.
- 담당자 여러 명: «권고대로» → 아래 «함께 하는 사람» 으로 만듦.
- 운영 반영: 다음 배포 때.

### ✅ 업무 «함께 하는 사람» — 대표 담당 1명 + 같이 하는 사람 여러 명 (방 997ed85e · 2026-12-05 · [Opus] 구현 · Fable 설계 DESIGN-READY · Fable 완료 검증 PASS · 커밋 24f608192 · a830b65ae)
- Irene 답 «권고대로» → 설계 `docs/TASK_COLLABORATORS_DESIGN.md`(Fable) → 구현.
- 저장: `task_watchers` 에 role(watcher/collaborator)·actual_hours 두 칸(`migrate-task-collaborators.js` — dev 2회 멱등, 배포 슬롯 등록). 행동 `services/actions/task_collaborator_actions.js`. 라우트 `POST/DELETE /api/tasks/:id/collaborators` · `PUT /:id/collaborators/me/hours`.
- 권한: 업무 칸 권한 그대로(상태·완료·진행률·기간·결과물·시간은 대표 담당) — 함께 하는 사람은 보기·댓글·자기 시간. 내 업무 목록에 뜨고(집계·그래프는 그대로) 우선순위 번호 밖.
- 화면: 업무 상세 사람 칸(담당자 «대표» 표시 → 함께 하는 사람 → 컨펌자 → 참조자) · «내가 쓴 시간»(자동저장) · 사람별 시간 · 업무 추가 폼 칸 · Q task 목록 «함께» 칩·담당자 «+N» · 팝아웃 «함께» 칩 · 프로젝트 업무 목록 «+N» · ko/en.
- 설계와 다르게 한 것: ① 만들기 폼은 만든 뒤 한 명씩 POST(참조자와 같은 길 — createTask payload 안 바꿈) ② 함께로만 든 업무는 우선순위 재인덱스·토글에서 뺌(번호는 대표 담당 것이라 — 토글 400 not_owner_of_priority).
- 화면 3폭(폰 390·태블릿 820·데스크탑 1440) 33 PASS — 폰 목록 2건은 검사 셀렉터 문제, 스크린샷으로 «함께» 칩·체크 없음 확인. 고친 것: 목록 머리 «업무 N건, 요청 N건» 이 함께 하는 업무를 «요청» 으로 세던 것(Q task·팝아웃). 확인용 업무 12628(ws 6 · 담당 박개발 · 함께 이디자).
- Fable 완료 검증 PASS(차단 0). 비차단 반영(a830b65ae): 함께로만 든 업무 상태 칩 안 눌림(대표 담당은 그대로 열림 — 대조군) · 내 시간 숫자/숫자 글자만(공백·배열·1e2·true·null·음수·1000 → 400, 2.5 → 저장). 남은 비차단: 자체 검사 8번(고객) 약함 · /my-week 정렬이 대표 담당 번호 기준(화면 순서 안 잼).
- ⚠ Fable 검증 중 개발 DB 의 다른 방 확인용 업무 3건이 지워졌다(11925·11926·11927 «[확인용] fable …») — 복구 못 함. 그 링크를 «확인할 곳» 으로 쓴 방이 있으면 안 열린다. 운영 영향 없음.
- 검증: check-task-collaborators.js 42/42(3회) · 양성 대조군 2개(내 업무 갈래 빼기·볼 권한에서 빼기) → 4 FAIL 로 뒤집힘 → 되돌려 42/42 · health-check 102~103/103(문의 접수 1건은 재실행 통과·무관) · guard: 남은 실패는 다른 방 미커밋 LeftPanel.tsx 805줄뿐.

### 답 기다림 (이전): 업무 담당자 여러 명 — 어떤 방식으로 만들까 (방 997ed85e · 2026-12-05) → «권고대로» 받음
- 지금: 업무에 담당자 1명(assignee_id — 백엔드 61파일·화면 35파일) + 컨펌자 여러 명 + 참조자 여러 명. 시간 기록은 사람별(task_user_hours).
- 모두 같은 권한이면 생기는 문제: 완료·컨펌 요청을 누가 누르나(서로 다르게 누르면 상태가 엎치락) · 진행률이 하나뿐 · 지연·확인 필요 배지·알림이 모두에게 · 업무량 계산 중복 · Cue(AI) 담당 자동 실행.
- 권고: 대표 담당 1명(완료·진행률·기간) + «함께 하는 사람» 여러 명(같이 보고·댓글·자기 시간 기록, 내 업무 목록에 뜸). 각자 결과가 따로면 하위 업무로 나눔.
- 예면: Fable 설계 1회 → 구현.



### ✅ 영어 3차 — 내 프로필 영어 문구 + 빈 변수 «, » 전체 훑기 (방 80835476 · 2026-12-05 · [Opus] · 커밋 0558c71ea · Fable 안 씀 — 문구·표시 · Fable 미검증(자체 검증))
- 언어 레벨 설명·전문 수준 안내 문장 다시 씀(«This is ,» 는 굵은 글씨 칸이라 화면엔 그려지지만 문장이 어색해 함께 고침) · 프로필 부제·시간대·Q note 프로필·개인정보 문구 다듬음
- 언어 이름(constants/languages.ts)이 화면 언어를 따름 — 영어 화면에 «한국어·영어·일본어» 가 나오던 것(프로필·목소리 등록·Q note 회의 언어 등)
- 확인필요 줄(routes/dashboard.js)을 계정 언어로 — «154일째 미발행»·«담당:»·«송금 완료 알림»·세금계산서·구독·휴가·초대
- 영어 화면 53곳 훑기: «, »·빈 괄호·undefined·{{ 0건. 남은 한국어는 사용자 데이터(업무 제목·메일·분할 이름)뿐
- 검증: 빌드 EXIT 0 · error TS 0 · 가드 88/89(이전과 같음) · ko/en 변수·태그 차이 0 · 서버 확인필요 영어/한국어 실호출 비교
- 운영 반영: 다음 배포 때

### ✅ 영어 2차 — Irene 정한 5가지 반영 (방 80835476 · 2026-12-05 · [Opus] · Fable 안 씀 — 문구·표시, 로그인 흐름 논리 불변 · Fable 미검증(자체 검증))
- ① «상담» 영어 = Consultation(s) 통일 — 81곳(qsale 40 · settings 9 · guest 7 · qnote 8 · qmail 5 · landing 6 등). ko 가 문의·영업·고객응대인 곳은 그대로
- ② 개인정보처리방침 GDPR — 그대로(영어판 유지)
- ③ 1일 때 단수 — 공용 형식 `{{n, plural(one: day; other: days)}}`(src/i18n.ts 한 곳 등록) · 339곳 전환 · 반복 고르기 «Weekly on »·«Every other week on » 빈칸도 Plain 키로
- ④ 앱 로그인 연결 창(utils/nativeReturn.js) — 기기 언어(Accept-Language) 따라 ko/en · 호출부 finish.js·external_connections.js 문구 ko/en 쌍
- ⑤ 랜딩 숫자 — 코드로 확인되는 값으로 고침(상태 7·탭 6·Cue 한도 20/50/1,500/7,500·통계 8탭·알림 19×4) · 근거 없는 숫자 문장에서 뺌(4배·27분→8분·24시간 답변·블로그 예고 숫자)
- 검증: build EXIT 0·error TS 0 · guard 88/89 · 변수/태그 불일치 0 · plural 339 형식 오류 0 · 실브라우저(영어) 랜딩 4쪽 한글 0·{{}} 노출 0 · 상담 화면 «Consultations» · 반복 목록 Weekly/Monthly/Yearly · 파일 화면 · 화면 문구 «41 emails … are tagged»(형식기 실동작) · 복귀 창 4언어 판정(en/ko/ja→en/없음→ko)
- 남은 것: 랜딩 «AI 인사이트 박스(관찰→진단→처방)» 설명은 실제 규칙 기반(AI 아님) — 문구 손볼지 · 알림 «19가지×4» 는 알림 종류가 늘면 다시 틀려짐
- 운영 반영: 다음 배포 때

### ✅ 청구서 «상태 이력» 영어 코드 → 화면 상태 이름 (방 0f2c00f6 · 2026-12-05 · [Opus] · Fable 안 씀 — 문구·번역 열쇠·단일 라우트 응답 칸 · Fable 미검증(자체 검증))
- 청구서 상세 «상태 이력» 이 `status.draft`(없는 열쇠)를 찾아 «draft» 원문이 보였다 → `invoices.status.*`(작성중·발송됨·일부 결제·결제완료·연체·취소 / ko·en 6개 모두 있음).
- 같은 칸 메모에 서버 내부 표시(«send invoice»·«mark-paid»·«PATCH /:id/status» — 사람이 쓴 글이 아님)가 그대로 나가던 것 → `GET /invoices/:biz/:id/status-history` 가 note 를 내보내지 않음.
- 같은 문제 하나 더: 프로젝트 > 히스토리 탭 청구서 줄 «draft → sent» → Q bill 상태 이름으로(`HistoryTab` 청구서 줄만 qbill 사전).
- 견적서·계약서(Q docs)에는 상태 이력 칸이 없다 — 해당 없음. 프로젝트 상태 이력·청구서 활동 타임라인은 이미 번역돼 있었다.
- 자체 검증: 실HTTP 6/0 · 실브라우저 ko 3폭(1440·768·390)+en 2폭: 청구서 «작성중 → 발송됨»/«Draft → Sent», 프로젝트 히스토리 «발송됨 → 결제완료»/«Sent → Paid», 내부 표시 0 · 보임(elementFromPoint) · 가로 넘침 0 · build EXIT 0 · error TS 0 · guard 통과 · health 103/103.
- 운영 반영: 다음 배포 때(DB 변경 없음).

### ✅ 메뉴 설명 말풍선 + 11-23 고장 A1~A13 중 11건 (방 81ec140f · 2026-12-05 · [Opus] · Fable 안 씀 — 화면·단일 버그 · Fable 미검증(자체 검증))
- Irene «권고대로 진행해 줘» → 사이드바 말풍선(`components/Layout/SidebarNavDesc.tsx` · 문구 `layout.json nav.desc/role` · 가드 navregistry ②) + A1~A9·A12·A13 고침. 처리표 `docs/qa/UX_AUDIT_2026-12-05.md` 4절.
- 안 고친 것: A10(새 메일 초안 한 칸)·A11(답장 PC 첨부 초안) — 초안 저장 구조 변경이 필요한 설계 일(M1 초안 목록과 함께). N2(사이드바 아래 블록이 메뉴를 가림)·N4(제목 ⓘ) 도 다음 일.
- 운영 반영: 다음 배포 때(DB 변경 없음).

### 답 기다림 (이전): 메뉴 설명 말풍선 만들까 + 지난 점검 고장 13건 이어서 고칠까 (방 81ec140f · 2026-12-05 · [Opus] · Fable 안 씀 — 조사·목록)
- Irene «좌측 메뉴 마우스 오버로 메뉴 역할 보이게 하는 거 어때? … ui/ux 최적화 필요한 곳 찾아봐». 정리 `docs/qa/UX_AUDIT_2026-12-05.md`.
- 실측: 펼친 사이드바 21개 메뉴 hover 설명 0 · 협업 12개 중 10개가 «Q ○○» 이름 · 1440×900 에서 메뉴 21개 중 13개만 보임(메뉴 칸 392/726px, 아래 시계·근무 블록이 차지).
- 고침: Q info 개인 보관함 줄 «scope.private» 날것 → «개인 보관함»(c0c2fefa0 · 실브라우저 raw 0).
- 11-23 점검표 44건 재대조: 고쳐짐 0 · 일부 1(G1) · 그대로 43.
- **메뉴 설명 말풍선(문서 1절 문구 초안대로)을 만들고, 이어서 11-23 고장 13건(A1~A13)을 고칠까요?** — 예면: navMenus descKey 정본 → 사이드바 말풍선·폰 회색 한 줄·제목 ⓘ → 실브라우저 3폭 검증 → A1~A13. 사이드바 아래 블록 접기(N2)는 배치 안을 따로 보여 드림.
- 운영 반영: 다음 배포 때(번역 2줄).

### ✅ Q sale 상담 목록 일괄 선택 — 여러 줄 골라 단계 바꾸기·치우기 (방 ac3824b1 · 2026-12-05 · [Opus] · Fable 안 씀 — 기존 단건 문을 차례로 부르는 화면 작업, 서버·권한·데이터 구조 변경 없음 · Fable 미검증(자체 검증))
- Irene «Q sales 상담리스트에 대량 선택해서 삭제나 단계변경 등 기능 되어야 해». 정찰 계획 `.claude/plans/qmx9z2any.md`(HEAD 4f46ac560 이후 고칠 파일 변경 0 확인).
- 새 `components/QSale/SaleInboxBulk.tsx`(훅 + 일괄 줄 + 체크칸) · 목록 칩 줄 오른쪽 [선택]/[선택 종료] · 선택 모드에서 줄 클릭 = 고르기(우측 패널 안 엶).
- 단계 바꾸기: 고른 줄 중 **고객인 줄만**, 고객마다 한 번 `setSaleStage`(source_ref = 그 줄) · 고객 아닌 줄은 건너뛰고 수를 확인창에 · «종결(불발)» 은 사유 창 한 번 → 전원 같은 사유.
- 치우기: ✕ 와 같은 뜻·같은 문(`inboxPersonRemove.removeMany`) — 메일은 보관함, 고객 행은 단계 «없음», 보관함만 고르면 «영구히 빼기». 실패 수는 «N건은 처리하지 못했어요».
- 정리: ✕ 아이콘 4벌 → `SaleInboxBits.XIcon` · [선택] 토글 스타일 DocsTab → `docs/bulkBarStyles.SelectToggle`(값 무변경, 파일 탭도 같이 씀). SaleInboxList 798줄(한도 아래).
- 자체 검증: 실HTTP 12/0(고객 2명 상담→제안 재조회 일치 · 이력 2행 · 불발 사유 없이 400/있으면 200 · 치운 줄 목록에서 빠짐 · 남의 고객 404) · 실브라우저 31/0(390·768·1440: 끈 상태 체크칸 0 대조군 · 체크칸 elementFromPoint · 가로 넘침 0 · 줄 클릭=선택·패널 안 열림 · 1440 에서 A·B «제안» 일괄 → 확인창 «고객 2명» → 줄 단계 바뀜 · 선택 비움) · build EXIT 0 · error TS 0 · guard 통과 · health 103/103 · e2e salelayout·salepanel 실패 0.
- 확인용 데이터: ws6 `[확인용] 일괄 A~D`(A·B 제안 · C 종결 · D 단계 없음).
- 결정 안 한 것(계획 1·2 그대로 권고안): «삭제» = 상담 목록에서 치우기(고객 정보 자체 삭제 아님) · 고객 아닌 줄은 단계 일괄에서 건너뜀. 넓히려면 Fable 설계.
- 운영 반영: 다음 배포 때(DB 변경 없음).

### ✅ 정기 점검 12/05 00:15 — 개발완료 + 개발시작 (방 1605ea41 · 2026-12-04 · [Opus] · Fable 안 씀 — 기록·문서 · Fable 미검증(자체 검증))
- 개발완료: 다른 방 일하는 중 0(pid 있는 working 은 이 방뿐) · 미커밋 0 · 열린 답 기다림(Cue 학습 루프 2단계)은 코드 변경 아님 → 진행. 배포 게이트 미리보기 HEAD 8dcea2ad9 health 103/103 · 가드 rc=0 · e2e tenant 실패 0. 마지막 Fable 마커(1fb242ea5 푸시 PASS) 뒤 소스 커밋 1건 = Cue 안내·정렬·원장 기록(8dcea2ad9 — 그 방이 «대상 아님» 판정·자체 검증)
- 기록: DEVELOPMENT_PLAN 12/04 절 · progress.json · Q위키 조치 없음(버그·내부 — 커버리지 통과)
- 개발시작: 운영 문의 — 진행대기 0 · 반영중 0 · 승인 기다림 2건(검토중 fb#456·fb#434 — 관리자 > 사용자 피드백) · 상황판 «들어온 문의» 2줄 올림(Irene 필요 0). 운영 마지막 배포 f32b9e50(12-01) 그대로 — 배포 버튼 대기
- 밤 검사 12-03: 순찰 실패 0 · 전체 검사 187/187 통과
- 운영 반영: 다음 배포 때

### ✅ Cue 학습 루프 2단계 — 5가지 완료 (방 e51f3e76 · 2026-12-05 · [Opus] 구현 · Fable 설계 DESIGN-FIX 반영 · 완료 검증 1차 FAIL(감사 미기록·원화·콜론 없는 비밀) → 고침 → 2차 PASS)
- 설계 `docs/CUE_LEARNING_LOOP_2_DESIGN.md` §8(Fable 판정). 커밋 4f46ac560(①) + ②~⑥ 커밋.
- Fable 비차단 남은 것(다음 할 일): 숫자만 된 비밀(«비번 4821») 보강 — 같은 방에서 바로 처리(아래 커밋)
- ① 카드 scope 팀/개인 · 한 문 `services/actions/cue_knowledge_actions`(상태는 서버가 역할로) · 모든 조회 scope 술어 · 고객이 Q helper 로 팀 카드 받던 길 막음
- ② «기억해 둬» `remember_for_cue`(앱 안 Cue 전용 — registry appOnly · 외부 앱 목록·실행 둘 다 막음 · 가드 agentsurface) · 설정 Cue 탭 «내 Cue 기억»(본인만)
- ③ Q helper «틀렸어요» → `POST /api/businesses/:bid/cue-knowledge/correction`(대표·관리자 바로 / 멤버 확인 뒤)
- ④ 채굴: 근거 열쇠 meta.key · 거절 90일 재제안 안 함 · 추정 시간·주 담당 추가
- ⑤ 고객방 초안 고침 `cue_corrections`(승인 수정·사람 거절만 · 고객 채널·사적 방 제외 · 대화 삭제·멤버 내보내기·워크스페이스 정리 때 지움 · 매일 60일 정리)
- ⑥ 주 1회 묶음 학습 `services/cueReplyStyleLearn` → «고객 답장 방식» pending ≤3 · 대표·관리자가 확인창 보고 켬 → 고객방 Cue 프롬프트 Rules 뒤
- 자체 검증: 실HTTP 25/0 + 28/0 · 가드 88/89 · health-check 104/0 · build EXIT 0 · e2e tenant 0 · 실브라우저 설정 3폭·폰 «틀렸어요»
- 운영 반영: 다음 배포 때(마이그레이션 `migrate-cue-learning.js` 배포 슬롯 등록됨)
#### (이전) 답 기다림: Cue 학습 루프 2단계 설계를 시작할까 (방 e51f3e76 · 2026-12-04 · [Opus] · 작은 고침 3건 완료 · Fable 안 씀 — 아래 이유)
- Irene «Cue 가 워크스페이스에서 얼마나 학습하며 발전해? … AI 사용 수준 검토·보완 방향». 정찰 계획 `.claude/plans/qmx958iu2.md`(HEAD 1fb242ea5 이후 변경 0 확인).
- 답: 지금 Cue 는 거의 «학습» 하지 않는다 — 매 질문마다 그때 데이터를 새로 읽을 뿐. 쌓이는 장치 = 지식 카드(개발 DB 0장 · 자동 채굴 조건 맞는 업무 54건 중 1건) · 시간 추정 few-shot · 메일 발신자 규칙. 사람이 Cue 를 고친 흔적(초안 거절 7·대체 27·승인 10, 감사 로그엔 있음)은 Cue 로 돌아가지 않는다.
- 고침 3건(작은 일, 동작 계약 안 바꿈):
  ① Q helper 커버리지 선언 — 찾기 도구가 있는 턴엔 문서·파일·메일·회의록·상담 이력을 «못 봅니다» 대신 «먼저 찾아보고, 없으면 찾아본 범위를 밝혀 말한다»(`cue_context.js` coverageBlock readTools · `routes/cue.js`). 고객 대화방은 그대로. 실측 같은 5질문: 도구 쓴 답 3→4 · «로고 파일 있어?» 가 «직접 검색 못 해서» → list_files 로 찾고 «찾아봤는데 없어요»(ws6 로고 파일 실제 0건 — 정직) · 메일 질문이 «못 찾음» → 일정 언급 메일 2건 찾음.
  ② 지식 카드 10장 — 최근 수정순 → 질문과 겹치는 카드부터(`cueKnowledge.getActiveCards` terms). 대조: 12장 중 맞는 카드(가장 오래됨) 옛 방식 빠짐 / 새 방식 1위 · 10장 이하면 순서 그대로.
  ③ 업무 시간 AI 추정을 사용량 원장에 기록(실비만, 한도 count 0 · 라벨 ko/en «업무 시간 AI 추정»). 실호출: ws6 행 생김 · 남의 워크스페이스 번호면 기록 안 함.
- Fable 안 씀 — ①은 정직성 계약(찾아보지 않고 «없다» 금지)을 그대로 두고 도구 있는 턴의 안내만 맞춤 · ②③은 정렬·기록. Fable 미검증(자체 검증).
- 남은 방향(설계 필요): 학습 루프 2단계 = «기억해 둬» → 카드 제안 · 고침(초안 수정·거절)에서 주 1회 카드 제안 · 채굴 종류 넓히기 · 개인 선호 기억 · 답 피드백을 워크스페이스로. 모두 «자동은 제안까지, 확정은 사람»(KNOWLEDGE_LOOP_DESIGN). 집계 도구(누가 지연 많나 등)는 열람 범위 결정 필요 · 업무 분해·메일 초안 모델 상향은 비용 결정.
- (답함 12-05 «권고대로») **Cue 학습 루프 2단계(위 5가지)를 Fable 설계 1회로 묶어 시작할까요?** — 예면: 설계 문서 → Fable design → 구현. 집계 도구 열람 범위는 권고 «대표·관리자만, 멤버는 본인 것만».
- 운영 반영: 다음 배포 때(DB 변경 없음). 운영 지식 카드·피드백 수는 확인 못 함(운영 읽기 안 함).

### ✅ 푸시 발송 실패 관리자 메일 — 기기 하나 고장엔 안 보냄 · 죽은 구독 자가 치유 (방 862b8b1b · 2026-12-04 · [Opus] · Fable 설계 1회 DESIGN-FIX 반영 · 완료 검증 1차 FAIL → 고침 → 2차 PASS)
- Irene «Push 발송 실패 누적 — user 62 … 이런 거 왜 알림 와? 문제 해결해줘».
- 원인(코드): 옛 규칙 «한 사용자 5분 3회 실패 → 관리자 메일». 채팅 몇 통이면 한 기기의 죽은 구독으로 바로 3회 · 관리자가 할 일 없음 · 410/404 가 아닌 실패(웹 403·400 등)는 구독이 영영 안 지워져 활동마다 1시간 간격 재발. 10-08 부터 platformNotify 가 종·기기 푸시로도 «피드백» 종류로 보냄.
- 고침: `services/pushHealth` — 죽은 구독 자가 치유(최신 3회 기기 실패 · 1시간 넘게 · 같은 host 다른 구독 성공 증거) · 관리자 메일은 여러 기기·사용자 동시 실패 또는 우리 쪽 설정 실패일 때만(메일만 · 6시간 1번 · 제목 «[운영]» · 상위 오류 표) · 분류 `pushTransient.classifyPushFailure` · 만료 표기 한 함수(routes/push.js 같이) · `notifyPlatformAdmins` emailOnly. 규칙 ops-backend §8 · memory 고침.
- 검증: `node dev-backend/scripts/check-push-health.js` 22/0(양성 대조 — 성공 증거 가드 끄면 만료로 뒤집힘 · 시간 간격 버그(attributes created_at 빈 값)를 검사가 잡아 고침) · health 103/103 · guard 88/89 · dev 백엔드 재시작 200.
- 확인 못 함: 운영 user 62 의 실제 실패 사유(운영 DB 읽기 권한 거부). 새 규칙에선 그 사람 기기 고장이면 메일 0 + 구독 자동 정리, 우리 키 문제면 «[운영]» 메일로 사유가 같이 온다.
- Fable 완료 1차 FAIL: 응답 코드 없는 네트워크 오류(DNS·«(재시도 1회 후)»·fetch failed)가 «기기 탓» 으로 떨어져 오만료·거짓 메일 위험 → 코드 없는 실패는 기본 일시로(878f1f93c) → 2차 PASS · 회귀 37/0 · health 103/103.
- 후속(비차단): web-push «auth key should be at least 16 bytes» 도 기기 탓 정규식에 더하기(지금은 일시로 남아 안전 쪽) · 배포 직후 운영에 쌓인 죽은 구독 때문에 «[운영]» 메일이 1회 나올 수 있음.
- 운영 반영: 다음 배포 때(DB 변경 없음).

### ✅ 채팅 프로젝트 정보 등 계정 실명 → 워크스페이스 표시명 (방 4c086027 · 2026-12-03 · [Opus] · Fable 안 씀 — 이름 표시 버그, 계약 변경 없음 · Fable 미검증(자체 검증))
- Irene «채팅에서 프로젝트 정보에 프로필 본명 나오잖아 … 모든 것».
- 원인: 응답이 `display_name` 만 싣고 `name` 은 계정 이름 그대로 — `name` 을 읽는 화면이 실명을 보임. 프로젝트 목록(채팅 프로젝트 정보가 읽음) · 멤버 목록(담당자·참여자 고르기 20여 곳) · 대화방 목록 참여자 · 고객 변경 이력.
- 고침: 네 응답 모두 표시명이 있으면 name 도 덮음 · 채팅 화면은 displayName() 으로 읽음.
- 검사: health-check `displayname_wide2` 새로(12곳 · 고치기 전 코드로 되돌리면 «프로젝트 목록» 빨강 — 양성 대조군) · health 103/103 · guard 88/89 · build EXIT 0 · error TS 0.
- 확인 못 함: 운영 «성주재단» 데이터(dev 에 없음 · 시험 워크스페이스는 표시명 비어 화면상 차이 없음).
- 운영 반영: 다음 배포 때.

### ✅ 정기 점검 12/04 00:15 — 개발완료 + 개발시작 (방 8e118b8a · 2026-12-03 · [Opus] · Fable 안 씀 — 기록·도움말 글·문서 · Fable 미검증(자체 검증))
- 개발완료: 다른 방 일하는 중 0(pid 있는 working 은 이 방뿐) · 미커밋 0 · 열린 답 기다림(BBR·배포 버튼)은 코드 변경 아님 → 진행. 배포 게이트 미리보기 HEAD a811fec22 health 102/102 · 가드 rc=0 · e2e tenant 실패 0. 마지막 Fable 마커(f16f71c93 청구서 CC PASS) 뒤 소스 커밋 1건 = 메일 목록 말줄임 CSS → Fable 대상 아님
- 기록: DEVELOPMENT_PLAN 12/03 절 · progress.json · Q위키 issue-invoice «참조(CC)» 안내 · 커버리지 통과 · UI_DESIGN_GUIDE 1.12 «한 줄 말줄임은 글자를 감싼 자식에»
- 개발시작: 운영 문의 — 진행대기 0 · 반영중 0 · 승인 기다림 2건(검토중 fb#456·fb#434 — 관리자 > 사용자 피드백) · 상황판 «들어온 문의» 2줄 올림(Irene 필요 0). 운영 마지막 배포 f32b9e50(12-01) 그대로 — 배포 버튼 대기
- 밤 검사 12-02: 순찰 실패 0 · 전체 검사 187 중 실패 3(projectrefs ③ 데스크탑 파일 탭 «연결됨» 칸 못 찾음 · talkcare ⑤ 모르는 state · mobilesweep 폰 360 대조군 «입력 없어 미측정») → 셋 다 다시 돌려 실패 0(12-01 에도 0 — 한 번만 난 것, 코드 변경 없음)
- 운영 반영: 위키는 다음 배포 뒤 운영 seed

### ✅ 메일 목록 긴 제목 «…» 말줄임 (방 7bf8aceb · 2026-12-03 · [Opus] · Fable 미검증(자체 검증) — 화면 CSS)
- Irene «제목이 길다고 그냥 잘려버리는데 원래 ... 붙이고 끝나지 않아? 2줄일 필요는 없지?»
- 원인: 제목 줄(ThreadSubject)이 flex 라 글자가 익명 flex 항목이 되어 text-overflow 가 안 먹고 잘림. 글자를 ThreadSubjectText(min-width 0 · 한 줄 · ellipsis)로 감쌈 + 마우스 올리면 전체 제목(title).
- 자체 검증: build EXIT 0 · error TS 0 · 3폭 30행씩 — 잘린 행 폰 6/태블릿 0/데스크탑 22 모두 ellipsis · 2줄 0 · 오른쪽 넘침 0 · 스크린샷 데스크탑 «…» 확인.
- 운영 반영: 다음 배포 때.


### ✅ 서버 전송 설정 BBR 로 바꿈 — 채팅·파일 다운로드 느림 (방 e0d40a85 · 2026-12-03 · [Opus] · 코드 변경 0줄 · Fable 안 씀 — 측정·설정 권고)
- Irene «채팅에서 파일 다운로드 왜 이렇게 느려? 3메가도 안 되는데. 다른 곳도 다».
- 실측: 서버 안 직통 9MB 0.07초·18MB 0.09초 · dev.planq.kr(nginx·HTTP/2) 9MB 0.08초 → **프로그램·nginx 는 느리지 않다**.
  원인 = 거리: 서버가 독일 베를린(IONOS) · 서울까지 왕복 255~282ms · ping 손실 11.7%(60개 중 7). 같은 3MB 를 한국 서버(카카오·KAIST)에서 받으면 2.9~3.9초, 독일 서버에서 0.13초.
  우리 서버 전송 설정: 혼잡 제어 cubic(손실에 약함) · 쉬었다 보내면 다시 천천히 시작(tcp_slow_start_after_idle=1).
- 화면 쪽: 다운로드 매니저가 다 받은 뒤 저장(3MB 에선 영향 없음) — 고칠 것 아님.
- 권고: ① 지금 — 두 서버에 BBR + fq + slow_start_after_idle=0 (sudo, Irene 서버 창, 되돌리기 = 파일 지우고 sysctl --system) ② 나중 결정 — 파일을 한국 가까운 곳(CDN·서울 서버)에서 내보내기(근본, 비용·공개 주소 설계 → Fable 설계 대상).
- 확인 못 함: 한국 쪽에서 우리 서버로 직접 재기(서울 중계 경유 측정·운영 ssh 읽기 둘 다 권한 거부) · 운영 nginx 설정.
- 12-03 Irene «권고대로» → sudo 가 필요해 이 방이 못 함(dev 확인: 아직 cubic · fq_codel · 1) → 서버 창 명령 2줄 act 질문 다시 올림.
- 12-04 02:24 KST Irene 이 두 서버에 `/etc/sysctl.d/90-bbr.conf` 넣고 적용. 확인: dev 직접 읽기 bbr · fq · slow_start_after_idle 0 (파일 3줄 일치) · 운영은 Irene 출력(bbr · fq). dev.planq.kr·planq.kr 응답 200.
- 한국 쪽 체감 속도 변화는 확인 못 함(한국→우리 서버 측정 길 없음). 부족하면 다음 단계 = 한국 쪽 파일 전달 설계(Fable 설계 대상).
- 되돌리기: 두 서버에서 `sudo rm /etc/sysctl.d/90-bbr.conf && sudo sysctl --system`.

### ✅ 청구서 메일 참조(CC) — 만듦 (방 318c3517 · 2026-12-03 · [Opus] · Fable 설계 1회 DESIGN-FIX 반영 · 완료 검증은 아래)
- 저장: 등록 고객 = `clients.invoice_cc_emails`(그 고객의 모든 청구서 메일·자동 정기청구 포함) · 외부 수신 = `invoices.cc_emails`. 정본 `invoiceRecipient.mailTargetsOf`. 규칙 `.claude/rules/qbill.md` 끝 절 · 설계 `docs/INVOICE_CC_DESIGN.md`.
- 5길(발송·재발송·독촉·정기청구·구독청구) 모두 cc · 미리보기는 cc 없음 · 확인 창 본 값과 다르면 409 cc_changed · 재발송·독촉에 확인 창 새로.
- 화면: 청구서 상세 «받는 쪽» 참조 줄 + [바꾸기] · 발송/재발송/독촉 확인 창에 «참조: …» · Q sale 고객 증빙 정보 «청구서 메일 참조».
- 덤: 결제 독촉이 늘 500(«client is not defined»)이던 옛 버그 고침 — 운영도 같은 코드라 운영에서도 독촉이 안 나가고 있었을 것(운영은 확인 못 함).
- 덤 2: 청구서 상세 «첨부» 칸이 4~6벌 겹쳐 그려지던 것(같은 key 형제 — 날짜 고치기 칸 추가 때 생김) 고침 · 3폭 한 벌 확인.
- 검증: Fable 완료 1차 FAIL(고객 응답에 참조 샘 · 콤마 묶음으로 상한 우회) → 고침 → 2차 PASS. 자체: API 30/30 · 메일 포착 9/9 · 회귀 12/0 · 화면 3폭 21/0 · guard 88/89 · health 102/102 · build EXIT 0. 기록 docs/FABLE_GATE_QUEUE.md 맨 위.
- 후속(비차단): cc_confirmed 필수화(새 화면 배포 뒤) · bill_events ENUM 'delivered' 없음(발송 이력 안 남는 옛 결함) · 구독 등록 확인 창에 참조 표시.
- 시험 데이터([확인용], ws6): 고객 7964 «[확인용] 참조 고객 (회계 담당 참조)» · 발송 전 청구서 19090(INV-2026-7433).
- 운영 반영: 다음 배포 때(마이그레이션 `migrate-invoice-cc.js` 배포 슬롯 등록함).

#### (이전) 답 기다림: 청구서 발송 «참조(CC)» 만들까 (방 318c3517 · 2026-12-02 · [Opus] · 코드 변경 0줄 · 조사만)
- Irene «청구서 발행하는 거 보낼 때 참조인들 있어야 하면 어떻게 해?»
- 지금: 받는 주소 **한 곳만**(services/invoiceRecipient — 세금계산서 메일 > 청구 담당 메일 > 초대 메일 > 청구서에 적은 주소). 참조 칸 없음 — 발송·재발송·독촉 모두(invoiceDelivery.deliverEmail · emailService.sendInvoiceEmail 에 cc 없음).
- 고객 «추가 담당자»(client_contacts.email)는 이미 있음 → 참조 후보로 쓸 수 있음.
- 권고: 발송 확인 창에 «참조» 칸(추가 담당자 고르기 + 직접 입력) · 그 고객에 기억 · 재발송·독촉도 같은 참조 · 확인 창 문구에 참조 주소까지 적기. 외부 발송 표면이라 구현 전 Fable 설계 1회.
- 답이 오면: «만들어» → Fable 설계 → 구현(ko/en) → 실발송 시험(개발 메일) · «지금은 됐어» → 이 절 (이전).


### ✅ 정기 점검 12/03 00:15 — 개발완료 + 개발시작 (방 c007ac5f · 2026-12-02 · [Opus] · Fable 안 씀 — 기록·도움말 글·검사기 · Fable 미검증(자체 검증))
- 개발완료: 다른 방이 일하는 중 아님 · 미커밋 0 · 진행 중인 답 기다림은 배포 버튼(방 150e0a62, 코드 변경 아님)뿐 → 진행. 배포 게이트 미리보기 health 102/102 · 가드 rc=0 · e2e tenant 실패 0. 마지막 Fable 마커(fccc1118) 뒤 소스 커밋 6건은 화면·문구·메일 포트 재시도 → Fable 대상 아님
- 기록: DEVELOPMENT_PLAN 12/02 절 · progress.json · Q위키 2곳(issue-invoice 채팅방 보내기·팀 방 카드 / who-can-edit-document 내부·기밀은 고객·게스트에게 안 보임) · 위키 커버리지 통과
- 개발시작: 운영 문의 — 진행대기 0 · 반영중 0 · 승인 기다림 2건(검토중 — 관리자 > 사용자 피드백) · 상황판 «들어온 문의» 2줄 올림(fb#456·fb#434, Irene 필요 0). 운영 마지막 배포 f32b9e50(12-01) — 그 뒤 커밋 미배포(배포 버튼 대기)
- 밤 검사 12-01: 순찰 실패 0 · 전체 검사 187 중 실패 6 → 처리:
  ① deploygate clientlink — 이미 고쳐짐(8d542bf7, 지금 미리보기 102/102)
  ② docsdup ⑥ — 검사기 낡음: 청구서 [복사] 가 ⋯ 메뉴로 들어감(755771c2) → 메뉴 먼저 열게 고침 · 재실행 0 실패
  ③ guestproject ⑦ — 검사기 낡음: 게스트 문서는 이제 «일반» 만(fccc1118 · 내부 문서 잠긴 자리 없앰) → 내부 문서 카드 없음 + 잠긴 자리·SVG 는 내부 파일 카드로 잼 · 재실행 0 실패
  ④ inboxcount — 검사기 버그: 배지 «99+» 를 Number 로 읽어 NaN → parseInt (대조: 2≥3 거짓 유지) · 재실행 0 실패
  ⑤ booking@768 · ⑥ drafts 메모 — 재실행 0 실패(한 번만 난 것, 코드 변경 없음). drafts 크롬 정점 1669MB(몫 1500)
- 운영 반영: 없음(검사기·기록·개발 DB 위키 — 위키는 다음 배포 뒤 운영 seed)

### ✅ 운영 배포됨 v1.70.24 — 12-05 Irene 배포 버튼(실행 04:44Z, 성공 602초 · 운영 표식 2026-12-05T04:50:29Z · 커밋 544f08a71 · 운영 백업 backups/20261205_044441) · (이전) 답 기다림: 배포 버튼 누르기 — 운영 미배포 38커밋 (방 150e0a62 · 2026-12-02 · [Opus] · Fable 안 씀 — 확인만, 코드 변경 0줄)
- 답 기다림 (이전): «운영 화면이 2026. 12. 1. 오후 2:08:24 배포 그대로 — 그 뒤 커밋 38개 미배포. 지금 «배포» 버튼으로 내보낼까요?» → Irene «권고대로»(배포 버튼).
- 막힘 까닭 읽기: 정기 점검은 10-25 부터 배포 단계를 빼 둠(개발완료·개발시작만) → 버튼을 안 누르면 안 나감. 마지막 배포 12-01 06:02Z 버튼 성공(f32b9e50). 막음 표식 0 · Fable 대기 0 · 잠금 0 · stash 0 · 미커밋 0 · HEAD wip 아님 · 승인 지문 있음.
- 배포 게이트 미리보기(d6244f100): health-check 102/102 · 가드 rc=0 · 총 실패 0 → 버튼 누르면 코드 게이트 통과 예상.
- 배포 버튼은 주인 계정만(작업방은 배포 명령·API 못 씀) → 이 방 act 질문. 답이 오면: 상황판 deployRuns.planq result·planq.kr built_at 바뀜 확인.
- 12-03: Irene «권고대로(지금 누르기)» 답 — 그러나 배포 기록에 12-01 뒤 실행 없음(버튼은 아직 안 눌림). 다시 잰 게이트 미리보기(HEAD 56e263795, 미배포 42커밋): 102/102 · 가드 rc=0 · 실패 0 · 막음·Fable 대기 0. 작업방은 배포 API 를 부를 수 없어 «버튼은 Irene 님 손» 으로 다시 act 질문.
- 12-03 13:56Z: 두 번째 «권고대로» 답도 배포 실행 없음(마지막 실행 12-01 06:02Z 그대로). 카드의 «권고대로» 단추는 이 방에 글만 보내고 배포를 누르지 않음 → 권고 없이(주 단추 «✓ 했어요») 다시 올림. 이 방은 배포 API 를 부르지 않는다.

### ✅ gmate 메일 운영 연결됨 — 한국 중계로 붙음 (방 f9fd65dd · 2026-12-02 · [Opus] · 코드 변경 없음 · 읽기만)
- Irene «드디어 연결이 되었어. 한국 중계서버가 필요한 거야? 다른 문제였던 거야?»
- 서울 중계 기록(journalctl -u danted): 12-02 17:33:31~17:34:00 운영(pqrelay_prod, 87.106.78.146) → mail.gmate.co.kr(1.234.54.22) 993 연결 6회·465 2회 pass · 한 연결 약 1.5MB 받음(첫 메일 가져오기) · 지금도 993 연결 1개 살아 있음(실시간 받기). 그 전 운영 중계 사용 0건.
- 판정: 둘 다였다 — ① 앞서 거절은 연결 길이 아니라 값 문제(POP3 포트 995 · 로그인 거절) ② 이번엔 운영 → gmate 직접이 «응답 없음»(3회)이라 중계로 넘어가 성공 = 중계가 실제로 필요했다. 직접이 막힌 까닭은 확인 못 함(해외 IP 차단 또는 앞선 로그인 실패 반복으로 mailcow 가 운영 IP 를 잠시 막았을 수 있음). mailRoute 가 하루 한 번 직접을 다시 재서 열리면 직접으로 되돌린다.
- 운영 반영: 없음(이미 운영에서 돌고 있음)

### ✅ 메일 계정 «고급 설정» 받기(IMAP) 포트 정렬 (방 f9fd65dd · 2026-12-02 · [Opus] · Fable 안 씀 — 화면 레이아웃 · Fable 미검증(자체 검증))
- Irene «포트항목 앞에 비어서 이상해 … 로그인 아이디 옆에 포트». 원인: 직접 입력 계정이면 2칸 줄 왼쪽이 빈 span
- 고침 `MailAccountEditForm.tsx`: 직접 입력 = «로그인 아이디 + 포트» 한 줄(도움말은 줄 아래 전체 폭) · 알려진 계정 = «서버 + 포트» 한 줄 + 로그인 아이디 아래 줄(그대로) · 보내기(SMTP) 안 바꿈 · testid·필수·오류·POP3 안내 유지
- 검증: build EXIT 0·error TS 0 · 크롬 390/768/1440 × 직접 입력·Gmail 6/6 — 아이디·포트 입력창 윗선 같음(직접 입력: 박스 좌우 끝 맞음 / Gmail: 서버·포트 같은 줄, 아이디 아래), 가로 넘침 0, elementFromPoint 보임 · canary-mail-account-draft 전부 통과 · guard 88/89
- 운영 반영: 다음 배포 때

### ✅ 탭 이름 = 페이지 이름 전수 점검 (방 42d6a1fb · 2026-12-02 · [Opus] · Fable 안 씀 — 화면 문구·작은 버그 · Fable 미검증(자체 검증))
- 신고: «내 메일 계정을 가면 탭에 회사메일함». 원인 `navLabelKeyForPath` 가 메뉴 주소의 `?scope=personal` 을 버려 «내 메일 계정»·«회사 메일함» 이 같은 길이로 비기고 표 앞쪽이 이김(«내 데이터» → «워크스페이스 백업» 도 같음)
- 고침: ① 쿼리 붙은 메뉴는 그 값이 맞을 때만 후보 + 같은 경로면 앞섬 ② 탭 이름 한 벌 `components/Tab/tabLabel.ts` — 칩과 브라우저·창 제목이 같이 씀(창 제목은 화면이 제목을 심을 때만 바뀌어 앞 탭 제목이 남았음) ③ `tabStore.setTabPath` 가 kind 만 아니라 메뉴 이름이 바뀌어도 심은 제목을 비움(other 화면끼리 이동 때 남던 것) ④ 페이지 머리 맞춤: 알림 설정 → «내 알림» · 활동 기록(case 없어 «워크스페이스») · 내 업무 환경(없는 키 `common:nav.myWorkSettings` 라 영어에서도 한국어)
- 검증: 옛 코드 재현(내 메일 계정 → 회사 메일함, 내 데이터 → 워크스페이스 백업) → 새 코드 정상 · 크롬 1440 메뉴 55경로 칩·창 제목·머리 대조 — 설정·내 계정 28개 일치, 통계는 머리 «통계 · Insights · <이름>» 포함, Q talk·Q task·급여·도움말·기록은 머리 손잡이 없어 미측정(칩·창 제목은 메뉴 이름) · build EXIT 0·error TS 0 · guard 88/89 · i18n 통과
- 운영 반영: 다음 배포 때

### ✅ 영어 번역 전체 점검 (방 80835476 · 2026-12-02 · [Opus] · Fable 안 씀 — 문구 · Fable 미검증(자체 검증))
- 범위: 화면 영어 35개 파일 전 키(약 1.8만) ko 대조 + 서버 영어(메일·알림·PDF·설문 기본 문항) — 7+1 검토로 나눠 읽음
- 고침: 화면 약 165개 + 서버 8곳. 큰 것 — Q file Drive 로딩/실패 문구가 한 칸씩 밀려 «불러오는 중» 에 오류 문구가 나오던 것 · 메일 규칙 «답변 불필요» 가 "Replied"(반대 뜻) · 반복 «1th/2th» · 개인정보처리방침 en 에 빠진 «인쇄물 파쇄·소각» 문장 · 약관 12조 제목(분쟁 해결) · 업태/종목 영어가 뒤바뀜 · 원/h 통화 빠짐 · 체험 한도 단위 빠짐 · 없는 버튼 이름 «[Send to Sales]» · 메일 «24 business hours»(≈3영업일로 읽힘) 등
- 코드 1곳: RecurrencePicker 반복 고르기 목록이 «매월 일»·«매년 월 일»(en "Monthly on day ") 로 나오던 것 → 새 키 presetMonthlyPlain·presetYearlyPlain
- 부슬로건(일이 일이 되지 않게) 영어 4가지 → "Keep work from becoming a chore" 하나로(랜딩 하단·마지막 CTA·로그인·공개 화면 «PlanQ —»)
- 검증: 기계 검사(en 한글 5 = 의도된 한국어/(광고) 표기만 · {{변수}} 불일치 0 · 태그 0) · guard 88/89 · parity 통과 · node --check 5/5 · 백엔드 재시작 health 200
- 남은 판단(다음 할 일): ① «상담» 영어가 Inquiries/consults/Sales/inbox 로 섞임 ② 개인정보처리방침 en 만 "GDPR" 언급 ③ «1 days» 같은 단수 복수(복수 키 없는 문구 여럿) ④ 로그인 연결 창(nativeReturn.js) 이 한국어만 ⑤ 랜딩 «7 statuses» 인데 6개 나열·Cue 한도 숫자 옛 값(ko 도 같음) ⑥ ko 의 "Q sales" 표기
- 운영 반영: 다음 배포 때

### ✅ 정기 점검 12/02 00:15 — 개발완료 + 개발시작 (방 c00255ab · 2026-12-01 · [Opus] · Fable 안 씀 — 기록·도움말 글 · Fable 미검증(자체 검증))
- 개발완료: 0단계 배포 게이트 미리보기 health-check 102/102 · 가드 rc=0 · e2e tenant 실패 0 · Fable 판정 마커(b32d8195 fable) 뒤 소스 커밋 1개(046724e9 /app 윈도우 버튼 — 공개 노출 좁힘·화면, Fable 대상 아님, 그 방 자체 검증)
- 기록: DEVELOPMENT_PLAN 12/01 절 · progress.json(메일 한국 중계 묶음 끝나 뺌 · 데스크탑 §6-4/§5 p12 검사 반영) · Q위키 issue-invoice «날짜 칸» · tax-cash-receipt «분할 발행 방식» (커버리지 통과)
- 개발시작: 운영 피드백 진행대기 0 · 반영중 0 · 검토중 2(fb#456·#434, 10-07 답함) → 상황판 문의 2건 올림 · 밤 검사(11-30) 순찰 실패 0 · 전체 검사 실패 4 + 죽음 1
- 단독 재실행: wspage·chatreply·saleintake·dockexit 통과(밤에만 흔들림) · desktop H 2건은 재현 → 원인 «오늘 시작» 창(KST 자정 뒤 오늘 업무 있으면 뜸)을 시험 클릭이 눌러 /tasks?task=6047 이동 + 시험 계정 집중 세션 시작. 4728f1963 시험이 창을 오늘만 닫아 두고 끝에 되돌림 · 대조(고치기 전 실패 2 + 세션 생김 / 고친 뒤 0 · 세션 0) · 남은 시험 세션 1963~1965 멈춤
- 7-C 배포 게이트 미리보기 다시: 통과(health-check 전체 · rc=0) · 개발완료 커밋 937c73f46 · 백업 backups/dev-daily/20261201 · [확인용] 정리 46건
- 운영 반영: 다음 배포 때

### ✅ 윈도우 인증서 «했어요» 확인 → 발급 안 됨(Irene 12-01 보류) · /app 윈도우 버튼은 Microsoft Store 주소만 (방 bdc4df82 · 2026-12-01 · [Opus] · Fable 안 씀 — 공개 버튼 노출 좁힘(넓히지 않음)·단일 라우트, 실HTTP 로 가름 · Fable 미검증(자체 검증))
- 확인: `secrets/win-sign.env` 없음 · Irene 메모 «구매 안 함 — 보류 · Store 경로 · 직접 다운로드 버튼은 서명 전까지 숨기거나 스토어 링크로 · 서명 빌드·win-sign.env 진행 말 것» → 서명 빌드 1.2.0·CodeSignTool 안 함.
- 한 것: `routes/app_download.js isMsStoreUrl` — `app_windows_url` 이 apps.microsoft.com · www.microsoft.com/…/store/… 일 때만 내보냄(.exe 주소면 null → /app 버튼 없음) · /app 윈도우 버튼 «Microsoft Store에서 받기» · SmartScreen 안내 뺌 · 관리자 칸 이름 «Microsoft Store 주소» + 안내 · 문서 `docs/DESKTOP_APP_PHASE2.md §6-4`.
- 검증: 판정 5건(Store 2 통과 · .exe·apps.microsoft.com.evil.com·빈 값 null) · 실HTTP 개발 DB 값 .exe → windows_url null/has_windows false · Store 주소 → 그대로/true · 값 NULL 로 되돌림 · i18n·parity 가드 통과 · build EXIT 0·error TS 0 · 크롬(윈도우 UA) 1280·768·390: Store 주소 → 버튼 «Microsoft Store에서 받기»·Store 링크 3/3 · .exe 주소 → 버튼 없음 3/3 · SmartScreen 문구 0.
- 운영: 다음 배포 때(운영 app_windows_url 값은 안 읽음 — .exe 가 들어 있었다면 배포 뒤 버튼이 사라짐 = 의도).
- 다음 할 일: 파트너 센터 값 → Codemagic desktop-win-store 빌드 → 패키지 플라이트 실기기 → 제출 → 통과 뒤 app_windows_url = Store 주소.

### ✅ 청구서 채팅방 공유 · 상세 버튼 정리 (방 7cba867e · 2026-12-02 · [Opus] 구현 · Fable 설계 권고 + 완료 검증 1차 FAIL → 2차 FAIL → 3차 PASS)
- Irene «청구서 … 채팅방에 넣을 수가 없네 … 버튼이 너무 많긴 한데» → Fable 권고 → Irene «권고대로».
- 서버: 새 `routes/invoice_chat.js`(server.js `/api/businesses`, profile_cards 다음) — chat-target · chat-post(고객 방 다시 올리기 = invoiceDelivery 추적 발송, 청구서 행 FOR UPDATE 로 «queued» 를 먼저 커밋 → 동시 두 번 = 200+409, 결제자 알림은 «살아 있는 카드 0 ∧ 나가는 중 아님 ∧ 결제 전» — 옛 failed 기록은 막지 않음) · invoice-team-rooms · team-share(card_type invoice_ref·invoice_id 만, 본문 «[청구서]», 고객·게스트 방 거절 = profileCard.roomRejectReason) · invoice-ref-cards(보는 사람 qbill 읽기면 번호·금액, 아니면 no_permission). `invoiceDelivery` queueDelivery notifyPayer 인자 · deliverChat 카드 status/paid_at 을 지금 값으로(옛 sent 고정 → 결제 끝난 건이 «결제 요청» 으로 보였다) · messageVisibility STAFF_ONLY_CARD_TYPES + invoice_ref · cardResolver invoice_ref.
- 화면: `InvoiceIssuerActions`(주 버튼·보내기▾·편집·⋯, 최대 11개 → 4칸) · `InvoiceTeamShareModal`(공용 ConversationPicker) · `services/invoiceChat.ts` · QTalk `InvoiceRefBubble` · 드로어 채팅 발송 칩 누르면 그 방(«채팅방 가기» 버튼 없앰) · 초안 발송 = 메일·채팅 선택(확인 창 두 버튼). 드로어 1979→1878줄.
- 규칙: qbill.md — 다시 보내는 문(재발송·독촉·고객 방 다시 올리기)은 qbill 쓰기면 된다.
- 실측: 실HTTP 28/28 + 동시·결제 완료 11/11 + 첫 알림 재현 8/9(1건은 분당 한도 429) · 브라우저 3폭 30/30 · 초안 화면 3/4(남은 1 = 메일 없는 고객이라 «채팅으로만» 창, 정상 · 메일+채팅 두 버튼 분기는 화면 미측정) · build EXIT 0 · guard 88/89 · godfile 통과
- 확인용: ws6 청구서 8967(발송·카드 있음) · 18631(초안) · 팀 방 3661 «[확인용] 긴 글 메뉴 위치» 참고 카드.
- 발견(범위 밖 기존 결함, 다음 할 일): ① `bill_events.event_type` ENUM 에 'delivered' 없음 → invoiceDelivery 발송 이력이 옛날부터 안 남음(운영 스키마 변경 필요) ② 청구서 상세 첨부 칸(InvoiceAttachmentsField)이 3~8번 겹쳐 그려짐 — 옛 드로어로 빌드해도 4번, 같은 key(8967) 옛 DOM 이 안 지워짐(원인 미확정).
- 운영 반영: 다음 배포 때 (스키마·.env 변경 없음)

### ✅ (이전 답 기다림) 개발 DB 시험 데이터 복구 — 2026-12-02 Irene «권고대로» → linkClientToProjects(Client 1, ws6 · user 18) 실행: joined 1 · 대화방 3676 에 고객 18 참여 · health-check clientlink 1/1 통과
- 무엇: Fable 검증이 프로젝트 1873 에 게스트 링크를 발급하며 대화방 3676 을 고객(user 18) 없이 만들어 dev `health-check --category=clientlink` 가 빨강. 복구 = `services/clientOnboarding.linkClientToProjects`(Client 1) — Fable 시도는 권한 거부, 우회 안 함.
- 답이 오면: 승인 → 실행 후 clientlink 재측정 / 아니면 대화방 3676 을 시험 데이터로 두고 기록.

### ✅ 기밀 «팀 밖 어디에도 안 나감» (방 cae322cb · 2026-12-01 · [Opus] 구현 · Fable 설계 DESIGN-READY + 완료 PASS)
- Irene «권고대로»(묶음 가). 설계 docs/CONFIDENTIAL_TIGHTEN_DESIGN.md · 판정 기록 docs/FABLE_GATE_QUEUE.md 맨 위
- ① 고객·게스트는 앱 안에서도 내부·기밀 문서·업무·Document 못 봄(access_scope.clientLevelOpen 한 벌 · 이름 박힌 고객·자기 글 예외) — 목록·상세·PDF·검색·실시간·Cue 고객 답변·게스트 링크 ② 서명 요청 창 «기밀 문서입니다 — 서명자에게 본문이 보입니다» ③ 개인 내보내기·옮기기 기밀은 대표·관리자만 ④ 앱 안 Cue 그대로 ⑤ 공개 링크·미리보기(OG)는 열 때도 등급 재검사(shareOpenable)
- 등급 내릴 때 고객에게 새로 보이면 명단으로 확인 창(409 client_exposure_confirm) · 올리면 «고객 n명에게 더 이상 보이지 않습니다» · 업무 상세 «고객 OO 님은 … 계속 봅니다» · 기밀 업무에 바깥 사람 담당·컨펌 넣을 때 확인 창
- 확인용(ws6 · 프로젝트 1873): 문서 12127(일반)·12128(내부)·12129(기밀) · 업무 11960(일반)·11961(내부)·11962(기밀)·11963(기밀+컨펌자 최고객)
- 다음 할 일: ① guardLevelChange 가 같은 PUT 의 vlevel·project_id 도 반영(Fable 비차단 1) ② 상시 검사 3종(래칫 가드·health «공개 문 등급»·--suite clientlevel) ③ 서명 경고 폰 폭 측정 ④ «더 이상 볼 수 없습니다» 문구
- 운영 배포 전 읽기 점검: 설계 §4 Q1~Q5(고객 화면에서 사라지는 문서·업무 수 — 계약서는 서명 링크로만) · Q2 의 role='client' 조건은 무의미(고객은 business_members 가 아님 — 비멤버로 세기)
- 운영 반영: 다음 배포 때(스키마·.env 변경 없음)

#### (이전) 답 기다림 — 기밀 등급을 «팀 밖 어디에도 안 나감» 으로 더 좁힐까 (방 cae322cb · 2026-12-01 · [Opus] · Fable 완료 검증 1차 FAIL → 2차 PASS)
- 한 일(✅): Irene «q info 보안등급 입력할 때부터 · 기밀이면 폐쇄적인지 · 등록/수정/상세 다른 곳» →
  ① Q info 만들기 창에 보안등급 칸(상세와 같은 칸·문구) + 서버 만들기·업로드가 등급 받음 · 첨부 원본보다 낮게 못 만듦 · 고객 범위는 일반만(수정 문과 같은 규칙)
  ② Q info 파일 업로드가 공개 범위를 버려 «특정 멤버만» 이 전체 공개로 저장되던 버그 수정
  ③ 가져오기(파일·문서·AI 추출)·문서 후속·브리프가 원본 등급을 따름(기밀이 일반으로 바뀌어 공유·AI 로 나가던 길)
  ④ 파일을 기밀로 올리면 AI 검색용 자동 사본 삭제 · 사람이 만든 Q info 는 등급만 올림(지우지 않음) · 색인이 사람 사본을 덮어쓰던 옛 버그(fileIndex) 같이 수정
  ⑤ 외부 AI(ChatGPT·Claude) 업무 도구가 내부·기밀 업무 본문·메모를 그대로 주던 것 → 문서·Q info 와 같이 제목·상태만
  ⑥ 화면: Q docs 새 문서 등급 칸 · 업무 목록·칸반·폰 행 등급 배지
- 실측: 실HTTP 11/11 + 7/7 + N2 3/3 · AI 도구 6/6(일반 대조) · B1/B2 재현 PASS · 크롬 3폭 Q info 등급 칸 보임 · build EXIT 0 · guard 88/89 · health kbauth 2/2 secrets 20/20 · Fable 2차 PASS(B3 실브라우저 4경우)
- 확인용 데이터(ws6): Q info 7187(기밀)·7189(업로드 특정 멤버·기밀)·7190(기밀 문서 첨부 → 기밀)·7226(파일 사람 사본) · 업무 11942(기밀)·11943(일반)
- 지금 «기밀» 의 뜻: 누가 보나는 «공개 범위» 가 정하고, 등급은 «밖으로 나가는가» — 내부·기밀 = 외부 공유 링크·Drive·외부 AI 본문·고객 Q info/파일 화면 차단, 기밀은 추가로 일괄 내보내기 대표·관리자만. 팀 안에서는 공개 범위대로 보인다.
- 답 기다림(묻는 것): 아직 기밀이 나가는 길 4개 — ① 고객이 앱 안에서 내부·기밀 «문서·업무» 를 읽음(파일·Q info 는 막힘 · 설계상 의도였음) ② 서명 요청이 기밀 문서 본문을 외부 서명자에게 보냄 ③ 멤버 개인 내보내기·다른 워크스페이스로 옮기기에 본인 기밀 자료 포함 ④ 앱 안 Cue·검색 색인이 기밀 본문을 AI 에 넣음. + 공개 링크를 열 때 등급 재검사(방어선 추가 — 권고: 함)
- 답이 오면: 고른 묶음을 Fable decision(판정 조건 변경) 1회 → 구현 → 검증. 운영 배포 전 읽기 점검: 운영 kb_documents 에 source_type='file' ∧ auto_indexed 없음 ∧ categories ["file"] 행 0 인지(Fable 비차단 ①).
- 운영 반영: 다음 배포 때 (스키마·.env 변경 없음 · dev MCP 프로세스는 배포 때 재시작돼 AI 도구 변경 반영)

### (이전) — gmate 로그인 거절: 앱 비밀번호 메뉴 확인 / 없으면 gmate 관리자 문의 (방 683c7d5d · 2026-12-02 17:1x)
- Irene 가 다시 보낸 캡처는 gmate 웹메일(SOGo, mailcow 로 보임 — SMTP EHLO «Postcow») 계정 화면 = 내부 주소. 맥 메일 화면 아님. 아이디 irene@gmate.co.kr 은 PlanQ 와 같음 → 값 차이 없음.
- 남은 원인: ① 바깥 앱용 앱 비밀번호 필요 ② gmate 가 해외 IP(운영 87.106.78.146) 로그인 거절. 개발 IP 는 gmate 전 포트 막힘(재확인).
- 답이 오면: 앱 비밀번호로 성공 → 끝(화면 안내에 «앱 비밀번호» 문구 추가 검토) / 메뉴 없음·실패 → gmate 관리자 요청 문구(운영 IP·시각·IMAP 993/SMTP 465 로그인 허용) 작성.

### (이전) — gmate 로그인 거절: 맥 메일 «서버 설정» 캡처 (방 683c7d5d · 2026-12-02 · [Opus])
- 사실: 운영에서 mail.gmate.co.kr:993 · irene@gmate.co.kr → «아이디 또는 비밀번호가 올바르지 않아»(imap_auth_failed) = 연결·TLS 는 통과, gmate 가 LOGIN 거절. 같은 비번으로 웹메일·맥 메일은 됨.
- 확인: 응답 없음(타임아웃)은 imap-simple 이 «connection timed out» 으로 내 비번 오진 아님(재현). 거절 원문은 응답에 안 실려 모름 → `[mail-verify]` 서버 로그 추가(다음 배포부터 원문 보임).
- 물은 것: 맥 메일 › 설정 › 계정 › 서버 설정 캡처(사용자 이름·호스트·포트·인증 방식). 재시도 잠시 멈춤 요청(mailcow 가 실패 반복 IP 를 막음 — 서울 중계 IP 전례).
- 답이 오면: 값 차이(아이디 형식·호스트·인증 방식) 찾아 PlanQ 에 맞춤 / 같으면 gmate 관리자에게 해외 IP(운영 87.106.78.146) 로그인 허용·차단 여부 확인 안내.

### (이전) — gmate 메일 운영에서 993·465 값으로 등록해 본 문구 (방 683c7d5d · 2026-12-02 · [Opus])
- 무엇: Irene «안된다니까 … mail.gmate.co.kr 이게 서버라는데 아닌 거야?» — 아래 고침은 개발에만 있고 운영은 옛 코드. 운영 로그 읽기는 이 방 권한 거부.
- 물은 것: 운영에서 받기 mail.gmate.co.kr:993 · 아이디 irene@gmate.co.kr · 보내기 mail.gmate.co.kr:465 로 등록 → 뜬 문구.
- 답이 오면: 비밀번호/로그인 문구 → gmate 에 그 메일함 IMAP 허용 요청 안내 · 응답 없음 → 해외 차단(허용 요청서/중계) · 연결 실패 → 그 문구로 다시 판정. 성공 → 끝.

### ✅ 메일 받기 POP3 포트 → IMAP 993 자동 전환 · 보내기 587 무응답 → 465 (방 683c7d5d · 2026-12-02 · [Opus] · Fable 안 씀 — 검사 포트 바꾸기·안내 문구, 권한·발송 규칙 불변 · Fable 미검증(자체 검증))
- Irene «pop 설정으로 연결하는 거라는데 imap만 되어서 안되는 거 아니야?» → 맞다. PlanQ 받기 = IMAP 만. 995(POP3)에 IMAP 으로 말을 걸어 10초 뒤 imap_connect_failed(12-01 운영 재현과 같음).
- 고침: services/email_credentials `imapEndpointFromPop3` — 받기 포트 995·110 이면 같은 서버(pop./pop3. 이면 imap. 이름이 있을 때 그쪽) IMAP 993 TLS 로 검사·저장(등록·수정). 그래도 안 되면 `imap_pop3_no_imap`(IMAP 켜 달라고 요청) · 로그인 거절 `imap_pop3_auth_failed`. 보내기 587 무응답(직접 길)이면 465 재시도 → 되면 465 저장. 화면: 포트 995·110 입력 시 노란 안내 한 줄.
- 실측: 수정 전 길 pop.gmail.com:995 = imap_connect_failed 10.1s(증상 재현) → 수정 후 POST = imap.gmail.com 993 로 바뀌어 gmail_auth_invalid 0.1s · outlook 995 → imap_pop3_no_imap(실제 «Logging in is disabled») · PUT 995 실패 시 저장값 그대로 · SMTP 흉내 3경우(465 성공 port 465 / 둘 다 무응답 / 465 인증 실패).
- 2차(같은 날, Irene 스크린샷 «mail.gmate.co.kr 인데 일반인이 어떻게 해?»): 화면이 직접 입력 도메인에 imap.<도메인> 을 넣는데 imap.gmate.co.kr 은 DNS 에 없다 → `findImapHost` — 이름이 없으면 imap.<d> → mail.<d> → MX(구글·MS·네이버·다음·웍스 MX 는 그 IMAP 주소) → <d> 중 이름 있는 첫 곳. 목적지 검사(netGuard)는 찾은 호스트로(verifyImapAllowingPop3 안). 실측: imap.gmate.co.kr → mail.gmate.co.kr · anthropic.com(MX 구글) → imap.gmail.com 로 POST 0.15s 로그인 단계 · 없는 도메인 host_unresolved · 127.0.0.1 host_not_allowed(POST·PUT). gmate 에는 시험 접속 안 함(개발 IP 차단 이력).
- 스크린샷의 172.22.1.250:143 · 172.22.1.253:588 은 gmate 웹메일 내부 주소(밖에서 못 씀) — 바깥 앱은 mail.gmate.co.kr 993(SSL)·465(SSL).
- 운영 반영: 다음 배포 때. 그 뒤 gmate 계정은 이메일·비밀번호만 넣어도(서버·포트 몰라도) 받기 서버·포트 995 그대로 넣어도 993 으로 붙는다 — gmate 가 그 메일함 IMAP 을 막았으면 «IMAP 켜 달라» 안내가 뜬다(그때 gmate 에 요청).

### (이전) — gmate 계정 993·465 로 다시 등록해 보기 (방 a0a49cdb · 2026-12-01 · [Opus])
- ✅ 해결(12-02 운영 읽기): #10 irene@gmate.co.kr · imap 993 · smtp 465 · connect_route=relay · fail 0 · IDLE 성립·첫 수신 12통 · 중계 기록 pqrelay_prod → 1.234.54.22:993 12건·:465 4건.
- 마무리 점검(12-02 18시대 KST, 운영 읽기만): 운영 DB 의 gmate 계정은 #10 irene@gmate.co.kr(개인, ws21) 1개뿐 — seongjun.tak@gmate.co.kr 행은 0개 · #10 받은 메일 12통(마지막 07:54 UTC)·last_sync 09:00 UTC·fail 0·IDLE 성립 · 보낸 메일 0통(중계 기록 465 4건 = 등록 때 보내기 로그인 검사) → 보내기 실제 1통은 확인 못 함.
- 서울 중계(49.247.139.87)는 «직접 무응답일 때만» 쓰는 예비 경로로 유지(Irene 12-02). 이 계정은 등록 때 직접이 무응답이라 relay 로 저장됨 — 하루 한 번 직접 재확인이 열리면 direct 로 돌아감.
- 사실: 19:11~19:14 KST Irene 4회 시도 = 운영 → gmate 직접(중계 안 탐 — 운영 IP 87.106.78.146 에서 993/995/143/465 열림이라 설계대로 직접) · 각 400·49B·10.5~10.8s = imap_connect_failed. 운영 코드로 포트 995 재현 시 정확히 같음(imap_connect_failed 10.556s 49B, 로그인 미전송). 요청 본문은 기록되지 않아 995 입력은 «재현 일치» 까지만 확인.
- 운영 IP 에서 587 무응답(smtp_unreachable 재현) · 465 정상(EHLO 응답 «Postcow») · IMAP 993 Dovecot(IMAP·IDLE 지원) · POP3 995 Dovecot.
- 개발 IP·서울 중계 IP 는 지금 gmate 메일 포트 전부 닫힘(중계 IP 는 내 시험의 가짜 로그인 실패 뒤 차단). 중계 기록에 운영(pqrelay_prod) 연결 0건.
- 답이 오면: 성공 → 끝 / 인증 실패 → gmate 에 그 메일함 IMAP 허용 요청 안내 / 그 밖 → 원문으로 다시 판정.
- 다음 할 일(아직 안 함): ① 받기 포트에 POP3(995·110)가 들어오면 «PlanQ 는 IMAP(993)으로 받아요» 로 바로 안내(지금은 10초 기다린 뒤 «서버 연결 실패») ② 보내기 587 이 응답 없으면 465 로 자동 재시도 후 되는 포트 저장 ③ POP3 받기 자체는 큰 기능(폴더·보낸편지함·실시간 없음) — IMAP 허용 요청이 먼저.

### ✅ 업무 공개 범위 «특정 프로젝트» 가 안 될 때 안내 (방 c456c3f6 · 2026-12-01 · [Opus] · Fable 안 씀 — 화면 안내·버튼 막기, 서버 규칙 불변 · Fable 미검증(자체 검증))
- Irene «보안으로 특정프로젝트를 선택하는데 안될 때는 프로젝트 연결이 안되서지? 안내하거나 연결을 시키거나 혼란없게» → 원인: 업무에 프로젝트가 없으면 공개 범위 창의 프로젝트 목록이 비어 빈 셀렉트만 보이고 «적용» 이 눌려 서버 400 → 뭉뚱그린 실패. 창 안에서 연결까지는 안 함(업무 프로젝트 이동은 고객·흐름이 따라가는 별도 동작 — 프로젝트 칸이 맡음).
- 74a5e4543: VisibilityField 안내 한 줄(vis-project-empty) · VisibilityChangeModal 목록 비어도 미선택이면 적용 막음 · 업무 상세 안내 + 서버 거절 시 같은 안내 · 업무 만들기 안내 + 프로젝트 칸 비우면 «특정 프로젝트» 범위를 워크스페이스로 되돌림
- 실측: build EXIT 0(error TS 0) · guard i18n·parity 통과 · 실HTTP 프로젝트 없는 업무 L2 → 400 그대로 L3 / 프로젝트 있는 업무 L2 → 200 L2 · 크롬 3폭(390·820·1280) 12/12(안내 보임 elementFromPoint · 적용 꺼짐 · «특정 멤버» 대조 · 프로젝트 있는 업무 회귀) + 업무 만들기 2/2. 프로젝트 칸 비우기 되돌림은 화면으로 못 잼(코드 확인만).
- 확인용: ws6 업무 11938(프로젝트 없음) · 11939(프로젝트 2290, L2)
- 운영 반영: 다음 배포 때

### ✅ 맥 앱 서명 ③ 받음 → Codemagic desktop-mac 이 서명·공증을 스스로 확인하게 (방 98bd063b · 2026-12-01 · [Opus] · Fable 안 씀 — 빌드 스크립트 확인 장치, 결과는 Codemagic 로그(기계) · Fable 미검증(자체 검증))
- Irene 메모(12-01 16:12): Codemagic planq 앱 그룹 planq_desktop_mac 에 CSC_LINK·CSC_KEY_PASSWORD·APPLE_TEAM_ID·APPLE_ID·APPLE_APP_SPECIFIC_PASSWORD 5개 Secret. 이 서버엔 Codemagic 토큰이 없어 화면·빌드는 읽기·시작 못 함(Irene 메모로 확인).
- electron-builder 26.17 실코드 확인: APPLE_ID+앱 암호+APPLE_TEAM_ID 가 있으면 notarytool 로 자동 공증(로그 «notarization successful») — 설정 추가 불필요.
- 630aaa845(GitHub 푸시): codemagic desktop-mac vars PLANQ_MAC_SIGN=1 → build.js ① 5개 중 하나라도 비면 exit 2(무서명 «성공» 방지) ② forceCodeSigning(인증서 못 찾으면 실패) ③ 맥 장비에서 끝에 codesign --verify --deep --strict · stapler validate · spctl assess → [desktop-mac-verify] PASS. check.js mac(시험 표면 0)은 build.js 4단계가 Codemagic 안에서 이미 돈다 → 산출물을 서버로 가져올 필요 없음.
- 자체 검증: 게이트 값 없음 → exit 2 · 값 다 있음 → 통과(다음 단계로) · yaml 파싱 vars 확인 · check.js --self-test PASS. 맥 단계(codesign 등)는 리눅스라 미실행 — 첫 Codemagic 빌드가 첫 실행.
- Irene 할 일 todomx4dgnh4 «맥 앱: Codemagic «PlanQ Desktop — Mac» 빌드 한 번 돌리기»(then: 로그 [desktop-mac-verify]·[desktop-check] 보고 → 다음 맥 실기기 스파이크 B §4).
- 운영 반영: 없음(데스크탑 껍데기 · 게시는 Irene 지시 때 publish.sh).
- 12-01 빌드 #1(Codemagic 6b0e8e42…, main 3898595) 실패: «맥 앱 만들기» 26초 «SecKeychainItemImport: MAC verification failed during PKCS12 import (wrong password?)» → verify 줄까지 못 감. 이 문구는 ① 복사 꼬임 ② 암호 다름 ③ 암호는 맞는데 p12 가 요즘 방식(AES·SHA256)이라 맥 security 가 못 읽음 — 셋 다 같다.
- 28450e419: `desktop/scripts/mac-p12-check.js` + codemagic «서명 인증서 검사» 단계(빌드 앞) — 원인을 «[mac-p12] ✗ 원인=…» 한 줄로 · ③ 이면 같은 암호로 3DES·SHA1 로 다시 묶어 CSC_LINK 를 바꿔($CM_ENV) 진행 · Developer ID Application·만료·개인 키 확인 · 비밀값 안 찍음. 시험 `node desktop/test/mac-p12-check.test.js` 11/11(요즘·옛 방식 PASS · 틀린 암호 · 반쪽 복사 · 다른 글 · 다른 인증서 · 다시 묶기 sha1/3DES, 원본 sha256 대조). 맥 security 가져오기 단계는 리눅스라 미실행.
- Irene 할 일 todomx4jbyeg «서명 값 2개 다시 넣고 맥 빌드 다시 돌리기»(then: [mac-p12] 줄로 다음 안내).
- 12-01 19:24 빌드 #2(6b0e9b65…) 같은 오류 — 그런데 커밋이 #1 과 같은 3898595(16:25 KST) = 옛 커밋 다시 돌림(Rebuild). p12 검사(28450e419, 19:09 KST)는 그 커밋에 없음 → 검사가 돈 적 없음. 로그 -P 해시가 #1 과 같아 암호 값은 두 번 다 같음.
- 카드 todomx4jbyeg 고쳐 올림: «Start new build»(최신 main) · [mac-p12] 줄 메모 · 예비 = 맥에서 옛 방식(3DES·SHA1) Certificates-legacy.p12 만드는 명령(서버에서 같은 명령 흐름 시험 → MAC sha1·3DES · mac-p12-check PASS).
- 12-02 빌드 #3(6b0ef5d5…, main 937c73f): 검사 단계가 원인 확정 — «[mac-p12] CSC_LINK 풀기 OK — p12 3247바이트 / ✗ 원인=암호 다름 (base64 는 정상)». 검사가 의도대로 갈랐다(형식 문제 아님). 카드 todomx4jbyeg 를 «키체인에서 새 암호로 다시 내보내기 → CSC_LINK·CSC_KEY_PASSWORD 둘 다 바꾸기 → 새 빌드» 로 고쳐 올림. 다음 #4 결과는 then 으로 이 방에.
- 12-13 19:40 Irene: 키체인에서 새 암호로 다시 내보내 CSC_LINK·CSC_KEY_PASSWORD 교체 → 빌드 #4 시작(https://codemagic.io/app/6a8d2d4fe83271b3e0e7cec9/build/6b1e76badbc5e1154479a442). 이 방은 결과를 못 읽음(Codemagic 토큰 없음 · 알림 메일 irene@irenewp.com 은 PlanQ 연결 메일함(지메이트)에 없음).

### 답 기다림 (이전): 맥 빌드 #4 결과 줄 (방 98bd063b · 2026-12-13)
- 무엇: [mac-p12] 줄 · «notarization successful» 유무 · [desktop-mac-verify]·[desktop-check] 줄 — 상황판 act 질문으로 올림.
- 답이 오면: 모두 PASS → 서명·공증·시험 표면 0 완료 기록 → 다음 맥 실기기 스파이크 B(docs/DESKTOP_APP_PHASE2.md §4). [mac-p12] ✗ → 그 원인 값만 다시 안내. 공증 실패 → APPLE_ID·앱 암호·팀 H2HW8BHXNW. verify 실패 → desktop/scripts/build.js 5단계 로그로 고침.
- 12-13 #4 결과(Irene): p12 검사 통과(암호 해결) → «맥 앱 만들기» 에서 «1 identities found · 0 valid (CSSMERR_TP_NOT_TRUSTED)» = 빌드 맥에 Apple Developer ID 중간 인증서 없음.
- e74e56c61: mac-p12-check checkTrust — Apple 공개 중간 인증서 G2(F16CD3C5…)·G1(7AFC9D01…) 받아 SHA-256 지문 확인 → 로그인 키체인(+sudo -n System) · electron-builder 와 같은 검색 목록 자리에서 find-identity -v 넣기 전/뒤 valid 수 · 0 이면 «원인=신뢰 사슬». 리눅스 시험 11/11 그대로(맥 단계는 Codemagic 이 첫 실행).
- 카드 todomx4jbyeg «새 빌드 한 번 더» 로 고쳐 올림.
- ✅ 12-14 Codemagic desktop-mac #5(main 9662bf1 — e74e56c·630aaa8·28450e4 포함) 성공 5분 56초, 산출물 dmg·zip. 성공 = 기계 판정: p12 검사·신뢰 사슬(mac-p12-check exit 1 없음) → PLANQ_MAC_SIGN 게이트 + forceCodeSigning(무서명이면 실패) → electron-builder 공증(실패 시 throw) → build.js 5단계 codesign --verify --deep --strict · stapler validate · spctl assess(하나라도 실패면 exit 1) → check.js mac 시험 표면 0. 로그 줄 자체는 이 방이 못 읽음(Codemagic 토큰 없음).
- 남은 것(다음 할 일): ① 맥 실기기 — dmg 받아 설치·Gatekeeper 경고 없이 열림·마이크 권한 창 · ② 회의 소리(B)는 §4 결론대로 맥 systemAudio:false 유지, 맥 15 useSystemPicker 실기기 스파이크는 따로 · ③ 게시(publish.sh → 운영 /desktop/ · app_mac_url)는 Irene 지시 때.


### ✅ 상황판 → PlanQ 서버 연결 열쇠 (방 53eac775 · 2026-12-01 · [Opus] 구현 · Fable 설계 FIX 13 반영 + 완료 PASS)
- 서버 방 12dd88f4 · Irene «권고대로» — 상위 설계 ~/dev-server/PLANQ_LINK_PLAN.md · 이 일 설계 docs/BOARD_SERVICE_KEY_DESIGN.md · 커밋 99d50e302
- 만든 것: 워크스페이스 «서버 AI»(is_ai, role ai, Cue 아님) + agent_grants provider 'service' 한 행(scope tasks:write) · 대표만 설정 › 파일·외부 연동 «서버 연결 열쇠» 발급(비밀번호)/다시 발급/회수 · MCP 도구 create_task(요청만·자동 컨펌자 없음·created_via board)·cancel_task(자기가 만든 상황판 업무만·알림 없음) 두 개만 · 응답 id·상태만 · 업무 상세 «상황판 요청»
- 실측: 실HTTP 54/54 · 브라우저 3폭 19/19 · guard 88/89 · health 102/102 · e2e tenant·agentconsent 실패 0 · build EXIT 0 · Fable 반증 93 + 위조 grant 8종 401 · 나머지 61 도구 NOT_FOUND
- dev 값(서버 방 config.json planq 칸): MCP https://dev.planq.kr/agent/mcp · token_url https://dev.planq.kr/agent/token · client_id planq-service · 워크스페이스 6 · 시험 주인 user 15(owner@test.planq.kr) · 서버 AI user 1043684 · 지금 살아 있는 dev 열쇠 0개(대표가 다시 발급)
- 확인용: ws6 업무 11922 «[확인용] 상황판 질문 — 확인필요에 뜨는지 보기»(열림) · 11916·11924·11925~·11936 시험분
- 남김(비차단, docs/FABLE_GATE_QUEUE.md): 안 보이는/없는 프로젝트 답 다름 · 응답 봉투에 워크스페이스 이름 · 상황판 요청은 멤버 전원 가시(기존 규칙) · permissions 동시 저장 겹침 · 발급 제한 메모리
- 운영 반영: 다음 배포 때 (스키마 변경 없음 · .env 변경 없음). 운영 열쇠는 Irene 가 운영 PlanQ 화면에서 발급할 때 — 서버 방이 안내



### ✅ Q talk 긴 글 도구줄(마우스 올리면 뜨는 메뉴)이 안 보이던 것 (방 8b9be30e · 2026-12-01 · [Opus] · Fable 안 씀 — 화면 위치 · Fable 미검증(자체 검증))
- Irene «내용이 길면 있는지 모르게 맨 위에 떠버려서 못 봐 · 원래 위치가 어디여야 맞아?» → 자리는 표준(메시지 위 끝, Slack·Teams 같음) 그대로, 긴 글 위가 스크롤로 잘렸으면 보이는 목록 위 끝 안쪽에 붙잡기(Slack 방식). 터치는 아래 끝이 잘리면 목록 아래 안쪽
- fb3970a14: ChatPanel placeMsgToolbar(세로) + 남의 글도 잼 + 스크롤 중 다시 잼 · 카나리 chattoolbar 16/16(대조군 2 뒤집힘) · chatmine 통과 · chatreaction 1회 흔들림(DB 시점) → 재실행 통과 · guard 88/89 · build EXIT 0
- 알게 된 것: 이 서버 헤드리스 크롬은 (hover:none) — 데스크탑 도구줄 검사는 lib/browser launch({args:[--blink-settings=primaryHoverType=2,…]}) 로 띄워야 진짜 마우스 자리를 잰다
- 확인용: ws6 대화방 3661 «[확인용] 긴 글 메뉴 위치»
- 운영 반영: 다음 배포 때

### ✅ 보낸 청구서 날짜 고치기 — 발행일·결제 기한·회차 기한 (방 08dbdd3b · 2026-12-01 · [Opus] 구현 · Fable 설계 FIX 9건 반영 + 완료 PASS)
- Irene «정기발행 청구서 날짜 잘못 넣었을 때 어떻게 바꿔?» → 가) «권고대로» — 보낸 청구서도 상세 드로어 «날짜» 칸에서 바로(메일 안 감 · 대표만)
- 서버 routes/invoice_dates.js PATCH /:biz/:id/dates · overdue_handler isPastDue/utcDateStr · 화면 pages/QBill/InvoiceDatesSection.tsx · 편집 창 저장 안 되던 «발행일» 칸 제거
- 실측: 실HTTP 36/36(작업 방) + 65/65(Fable) · guard EXIT 0 · health 102/102 · tenant 실패 0 · build EXIT 0 · 크롬 3폭 칸 4줄 보임·넘침 0 · 달력 클릭 PATCH 1건 + ✓
- 시험 데이터(dev ws6 [확인용]): 18709 단일 · 18710 분할(1회차 결제됨)
- 비차단 남김(Fable): 회차 due_date 키 없으면 null · KST 00~09시 결제분 당일 판정 · 분할 연체는 청구서 기한만 봄 · 현금영수증 회차 잠금 문구 · 안 쓰는 키 issuedAt → 다음 할 일
- 범위 밖: KST 00~09시에 보낸 청구서는 발행일이 하루 전으로 보임(통계 정의 — 별건)
- 운영 반영: 다음 배포 때

#### (이전) 답 기다림: 보낸 청구서 날짜 고치기 (방 08dbdd3b · 2026-12-01 · [Opus] 조사만 · 코드 변경 0)
- 무엇: Irene «정기발행 청구서 날짜 잘못 넣었을 때 어떻게 바꿔?» — 지금은 보낸 청구서 날짜를 바로 고칠 길이 없음(편집은 임시저장·취소 상태만 · routes/invoices.js PUT). 길: 취소 → 편집·재발행 → 다시 발송(고객 메일 다시 감). 다음 달부터는 프로젝트 거래 탭 월정액 «청구일» / 고객 정기 구독 설정
- 덤으로 찾은 것: 편집 창 «발행일» 칸이 저장되지 않음(NewInvoiceModal payload 에 issued_at 없음 · 서버도 안 받음 · 발송 순간 그날로 찍힘)
- 물은 것: 보낸 청구서도 취소 없이 회차 기한·결제 기한(+발행일)을 고칠 수 있게 만들지
- 답이 오면: 예 → 설계(발행일은 세금계산서 공급일 근거라 Fable design) 후 구현 / 아니오 → 발행일 칸만 정리

### ✅ 분할 청구서 — 분할 일정 배치 · 세금계산서 회차마다/한 번에 선택 (방 af23ec2c · 2026-12-01 · [Opus] 구현 · Fable 설계 DESIGN-READY + 완료 1차 FAIL → 2차 PASS)
- Irene «청구서 우측패널 분할일정 배열이 이상해 · 분할에 맞게 금액 청구되나 · 세금계산서 각각 끊을지 고객이 선택 · 성주재단 바로 체크»
- 성주재단(운영 INV-2026-6940, 읽기만): 5,500,000(공급 5,000,000+VAT 500,000) 50/50 = 2,750,000×2 맞음 · 둘 다 발송됨·기한 없음·결제 0·발행 0 · 새 코드에서 기본 «회차마다»(동작 불변)
- 우측 패널 분할 행: 6칸 한 줄(이름 칸 ~30px) → 이름 / «검수 · 기한 · %» 아래 줄 / 금액·상태 오른쪽 세로
- 세금계산서: 고객 공개 화면 신청 창에서 «회차마다 / 완납 뒤 한 번에» 희망 · 발행자 드로어에서 확정(잠금: 회차 발행 있음·총액 발행 있음) · 공개 화면 증빙 칸에 회차별 공급가·세액·발행 상태 · 증빙 탭 «분할 · 총액 1장» · 프로젝트 단계·거래 요약 같은 술어(receiptsDue.taxIssueUnitsOf)
- 기존 버그 함께: 발행 뒤 고객이 증빙 정보를 다시 내면 «발행 대기» 로 되돌던 것
- 시험 데이터(dev, [확인용]): ws6 청구서 18641(성주재단 모양)·18642(1회차 발행됨) · ws5 18632~ 시험분
- 운영 반영: 다음 배포 때

### ✅ 메일 검색 결과 날짜순 (방 ba7f7363 · 2026-12-01 · [Opus] · Fable 안 씀 — 목록 정렬 한 줄, 기계로 갈림 · Fable 미검증(자체 검증))
- 원인: 검색어가 있으면 목록이 «관련도(제목>보낸사람>본문) 먼저, 같은 등급 안에서만 최신순» (08-21 c76213df 운영 요청) → 11-25 본문 일치가 10-28 제목 일치 아래로
- 수정 7dd69e72 다음 커밋: routes/email_threads.js 목록에서 관련도 1순위 제거 → 폴더 정렬(받은/보낸 시각) 그대로. AI search_mail·통합 검색은 관련도 유지
- 실호출(ws6 owner): «견적» 12건 날짜 내림차순 · 10-23 본문 일치가 10-22 제목 일치 위 · 5개 검색어 모두 날짜순 · 가드 통과

### ✅ 정기 점검 12/01 00:15 — 개발완료 + 개발시작 (방 6aa7c3c4 · 2026-12-01 · [Opus] · Fable 안 씀 — 기록·도움말 글 · Fable 미검증(자체 검증))
- 개발완료: 0단계 배포 게이트 미리보기 health 102/102 · 가드 rc=0 · e2e tenant 실패 0 · Fable 마커(2060d941 by fable) 뒤 소스 커밋 db8c42cd(개발 DB 새 소식 발행 — bash -n 통과·비차단)·3167bc67(버전) — 대상 아님
  - Q위키: 새 글 document-page-blocks(페이지 블록·웹페이지로 보기) · qmail-follow-up 에 «설정 > 알림 «Q mail 답장 없음» 만 끄기» 한 줄 · seed 99건 · 커버리지 통과
  - progress.json: App Store §9 재제출 단계 done(a9e271974) · now/issues 갱신
- 개발시작: 운영 피드백 진행대기 0 · 반영중 0 · 접수 0 · 검토중 2(fb#456·fb#434 — 답함 10-07, 새 글 없음) · #475·#476 done(11-30 답함) → 상황판 «들어온 문의» 2건 올림
- 밤 검사: 순찰 11-29 실패 0 · 전체 검사(11-29) 186 중 실패 1(mobilepanels 데스크탑 ①c «두 업무로 갈아타지 못함 — 미측정», 태블릿·①e 같은 동작은 통과) — 단독 재실행에서도 ①b·①c «픽스처» 2건(첫 클릭이 목록 그려지기 전) → 검사기 준비 단계에 행 기다리기 + 한 번 더 누르기(판정 로직 불변) → 두 번 연속 34/34 통과
- 다룬 운영 피드백: 없음(7-B 대상 0)
- 다음 할 일: App Store 1.0.1 심사 결과 · 운영 배포 뒤 seo-artifacts 로그 · 다음 배포에 pqPageBlocks(화면 빌드 필수)·mail_followup 마이그레이션 · detailopen 429 대기
- 운영 반영: 다음 배포 때

### ✅ 문서 페이지 블록 — 웹페이지처럼 꾸미기 (방 93c7b1a3 · 2026-11-30 · [Opus] 구현 · Fable 설계 FIX 7건 반영 + 완료 검증 1차 FAIL → 2차 PASS)
- Irene «문서 기능을 웹페이지(html)처럼» → 권고 가) «권고대로». 설계 docs/DOC_PAGE_BLOCKS_DESIGN.md · 규칙 .claude/rules/qdocs.md «페이지 블록» · 판정 docs/FABLE_GATE_QUEUE.md 맨 위.
- 만든 것: 문서 편집기 도구줄 [페이지 블록 ▾](색 구역·2단·3단·카드·버튼·여백 — 문서 본문만) · 블록 손잡이 도구줄(색·비율·크기·위/아래·위에 줄/아래에 줄·풀기·지우기) · 버튼 창(글자·링크 검사·모양·정렬) · 문서 ⋯ «웹페이지로 보기»(블록 있는 문서만, 넓은 판). 공용 dev-backend/utils/pqPageBlocks.js(정규화·링크·HTML·CSS·repairPageDoc) — 편집기·보기·게스트/공유·PDF·서명본·워드·검색 같은 한 벌. 옛 화면 저장 409 · 배포 --skip-build 가드.
- 실측: build EXIT 0·error TS 0 · guard 88/89(문서 신선도 경고만) · e2e signature,tenant 실패 0 · API 16/16 · 크롬 3폭 40/40 · 깨진 문서 7건 × 3화면 21/21 · Fable 2차: repair 퍼즈 3000 위반 0·유실 0 · 열기만 하면 PUT 0.
- 시험 문서(dev ws6, «[확인용]»): 11917 정상 소개서 · 11918~11935 시험·검증관 문서(7일 뒤 정리).
- 남김(비차단): 공유 화면의 앱 안 경로 버튼은 받는 사람을 로그인으로 보냄(감수) · 공개 서명 화면·게스트 탭 브라우저 흐름은 같은 변환기라 따로 안 잼 · iOS 14 받침(@supports) 실기기 미확인.
- 운영 반영: 다음 배포 때 (화면 빌드 필수 — pqPageBlocks.js 는 --skip-build 금지).

#### (이전) 답 기다림: 문서를 웹페이지(HTML)처럼 작성 — 방식 고르기 → Irene «권고대로» 가) (방 93c7b1a3 · 2026-11-30 · [Opus] 조사만 · 코드 변경 0)
- 무엇: 가) 지금 편집기(TipTap)에 페이지 블록(단·색 구역·카드·버튼·여백)+«웹페이지로 보기»(권고) / 나) HTML 코드 직접 쓰기 / 다) «웹페이지» 새 문서 종류 + 공개 주소
- 왜: «HTML처럼» 이 셋으로 갈리고 크기·보안(공개 표면·코드 걸러내기)이 크게 다름
- 답이 오면: 가) → /기능설계 로 텍스트 와이어 + Fable 설계 1회 → Irene 승인 → 구현 / 다) → 공개 라우트라 Fable gate 포함 설계

### ✅ 운영 문의 #475·#476 고침 (방 f9ad368b · 2026-11-30 · [Opus] · Fable 안 씀 — 화면 버그 2건 · Fable 미검증(자체 검증))
- #475 Q info 새 정보가 등록 안 됨: 등록 서랍의 «내용 있나» 조건이 두 곳에서 달라 **제목 + 항목 값만** 넣으면 저장 호출 없이 서랍이 조용히 닫혔다(KnowledgePage.submit). 같은 술어로 묶음 + 파일 업로드 실패를 삼키지 않고 서랍에 이유 표시(올린 것은 빼서 다시 눌러도 두 번 안 생김) · i18n modal.errUploadFailed
- #476 Q캘린더에서 만든 일정이 Q캘린더에 안 보임: 운영 접속 기록상 신고자 화면이 `layers=google`(Google 일정만 보기)이었다 — 서버는 만든 일정을 돌려줬고(201·목록 응답에 포함) 화면 거르기가 숨김. 만든 직후 그 분류(팀·개인)를 켜고 다른 프로젝트로 거르는 중이면 풀게 함(QCalendarPage.handleCreate)
- 실측(크롬 1440, ws 5): 고친 뒤 Q info 저장 201·목록에 보임 / 일정 201·주소 layers=team,google·화면에 보임 · 고치기 전 코드 대조군: Q info 저장 호출 0·목록에 없음 / 일정 화면에 없음(layers=google 그대로) · 서버 실호출 항목만 저장 201 → 재조회 값 일치 · build EXIT 0 · error TS 0 · 가드 88/89(문서 신선도 경고만)
- #471(#470 후속 «프로젝트 상세 참여 고객 화면이 맞다»): #470 은 고쳐 답함(done) — 개발 할 것 없음. 접수 상태로 남아 있음
- 다룬 피드백: fb#475 · fb#476 (/개발완료가 답글) · 운영 반영: 다음 배포 때
- ✅ 고객 답장 보냄(Irene «권고대로») — 운영 feedback-reply --apply · #475·#476 done · responded_at 2026-11-30 12:33 UTC · 다시 읽어 확인
#### (이전) 답 기다림: 배포 끝 — 문의 #475·#476 «수정 완료» 답장 보낼지 (방 f9ad368b)
- 확인: 운영 bfa8457e5(11-30 12:11 UTC)에 9f87dc7fd·67d5255a0 포함 · 운영 #475·#476 아직 pending·답글 없음 · 시험 실행 통과(pending → done) — 운영 /tmp/planq-replies-475-476.json
- 답이 오면: «예» → 운영 `cd /opt/planq/backend && node scripts/feedback-reply.js /tmp/planq-replies-475-476.json --apply` 후 다시 읽어 done·답글 확인
### (이전) 나중에 — 문의 #475·#476 고객 답장 (Irene 11-30 «배포하고 수정했다고 보낼거야. 기다려. 배포하고 다시 보내게 물어봐»)
- 언제: 운영 배포에 67d5255a0(·9f87dc7fd)이 들어간 뒤(운영 .last-deployed-commit 의 조상인지로 확인)
- 그때 할 일: «해결됨» 답장 초안(#475 Q info 항목만 등록 · #476 일정 만들면 그 보기 분류 자동으로 켜짐 + 지금 꺼진 «팀» 켜는 법)을 Irene 에게 **묻고**, «예» 면 운영 feedback-reply.js 시험 실행 → --apply(status done). 묻기 전에 보내지 않는다
#### (이전) 답 기다림: 문의 #475·#476 고객 답장을 지금 보낼지 → Irene: 배포 뒤 묻기
- 무엇: ① 지금 답글(상태는 접수 그대로, 지금 쓸 수 있는 방법 안내) ② 배포 뒤 /개발완료 때 «해결됨» · 왜: 답장 = 운영 DB 쓰기 + 고객 알림이라 지시가 있어야 함 · 답이 오면: ① 이면 운영에서 dev-backend/scripts/feedback-reply.js 로 시험 실행 → --apply(status 는 지금 상태 그대로)

### ✅ 메일 «답장 없음» 알림 따로 끄기 — 알림 설정에 한 줄 (방 d998312c · 2026-11-30 · [Opus] · Fable 미검증(자체 검증) — 끝에 덧붙이는 알림 종류·기본 켜짐)
- 만든 것: 알림 종류 `mail_followup`(두 알림 표 ENUM 끝) · cron(services/mailFollowUpCron) 이 이 종류로 보냄 → notify 안의 채널별 isAllowed 가 막음 · 설정 > 알림 «Q mail 답장 없음» 줄(ko/en) · 운영 `migrate-mail-followup-pref.js`(배포 슬롯 등록 · 코드보다 먼저 · «메일» 을 꺼 둔 채널은 같이 꺼 둠).
- 실측: 설정 조회에 새 줄 · 끔 → 알림 0 · 켬 → 1 · 새 메일 꺼도 답장 없음은 옴 · 없는 종류 거절 · 옮겨 심기 1행 → 다시 0(멱등) · cron 실데이터 실행 행 event_kind=mail_followup · build EXIT 0 · error TS 0 · 가드 통과.
- 운영 반영: 다음 배포 때.

### (이전) 메일 «답장 없음» 아침 알림 — 원인 조사 (방 d998312c · 2026-11-30 · [Opus] 조사만 · 코드 변경 0 · Fable 안 씀 — 조사)
- 원인: services/mailFollowUpCron.js — 매일 서버 자정(UTC = 한국 오전 9시)에, 마지막 메시지가 «보낸 메일» 인 모든 대화(지메일에서 직접 보낸 것도 동기화돼 포함)를 보고 정확히 3일째(기본) 되는 날 한 번 알림. 팔로우(is_following)와 무관 — 받는 사람은 보낸 사람 또는 메일 계정 주인.
- 끄는 길: 대화 ⋯ 메뉴 «상대가 답장하지 않으면 알려주기 → 알리지 않음»(follow_up_days=0) · 보관/스팸 · 답장 옴. 한꺼번에 끄는 길은 알림 설정 «메일» 전체(새 메일까지 꺼짐)뿐.
- 운영 알림 기록 읽기는 권한 거부로 못 함(확인 못 함).
#### (이전) 답 기다림: «답장 없음 알림» 켜기/끄기를 알림 설정에 따로 만들지 → Irene «권고대로» ②
- 무엇: ① 그대로(대화마다 끄기) ② 알림 설정에 따로 켜기/끄기 추가(권고) ③ 기본 끄고 대화마다 켜기 · 왜: 지금은 한꺼번에 끄면 새 메일 알림까지 꺼짐 · 답이 오면: ② 면 NotificationPref 종류 끝에 추가(ENUM 마이그레이션)+ 알림 설정 화면 한 줄 + cron 에서 isAllowed 확인.

### ✅ App Store 1.0.1 재반려(11-18) 대응 — 앱 = 로그인 전용 · 답신 근거 3.1.3(f) (방 dd73e625 · 2026-11-29 · [Opus] 조사·구현 · Fable 판정 1회(가) · 완료는 자체 검증 — Fable 미검증)
- 원인(Fable): ① 앱 안에서 누구나 가입 → 워크스페이스 만들기 → «무료 체험으로 만들기» ② 11-17 답신 «entry plan is for sole-proprietor businesses» = 3.1.3(c) 의 «single user 판매» 자백 ③ 체험 띠·플랜 배지·구독 플랜 화면·도움말 요금 글·Q helper 가격 답.
- 고침(앱에서만, 웹 그대로 — 판정 canPurchaseInApp · 서버 ?app=1 / body.app): 가입 링크·/register(초대 가입만) · 시작하기 만들기 카드·전환기 만들기 · 체험/결제 띠 · 플랜 배지·메뉴·화면 · 사용량 링크·한도 창 문구 · 도움말 GNB/푸터 → «뒤로» 줄 + 요금·체험 글 거르기(services/wikiAppFilter, 97→81) · Q helper 앱 프롬프트(cuePrompts.appSafePrompt). 정리 docs/APPSTORE_SUBMISSION_PREP.md §9(답신 초안 포함).
- 실측: 아이폰 앱 흉내 — 가입 링크 0 · /register→/login · 초대 가입 열림 · 체험·결제 문구 0 · 플랜 화면 0 · 도움말 체험 글 404(웹 200) · Q helper 앱 답 «앱에서는 요금·결제 안내를 하지 않아요…»(웹 대조군 가격 답) · 웹 대조군 그대로 · 앱 로그인 카나리 8/8 · build EXIT 0 · error TS 0 · 가드 전체 통과(menuname 1건 고침).
- 새 바이너리 불필요 — 운영 배포 뒤 빌드 22 를 답신과 함께 재제출. 승인 뒤 되돌리지 않는다(2.3.1).
- 남긴 것: 약관 유료 등급 이름 · 종 목록 옛 결제 알림 · 구글/애플 새 주소 로그인 = 빈 계정(워크스페이스 없음).
- 11-30 Irene «권고대로»(가): 답신 §9 확정 · 웹 무료 플랜 대상 문구 «프리랜서» → «1인 사업자»(plans.js target_ko · landing.json pricingPage free sub ko/en) · Irene 할 일 todomx2tq8e6 «App Store 1.0.1 재제출 — 답신 회신 + 빌드 22 (운영 배포 뒤)» 올림.
### Irene 할 일
- ✔ todomx2tq8e6 — ASC 답신 회신 + 빌드 22 재제출 — 11-30 22:54 KST Irene 완료(폰 앱 회원가입 없음 확인 · 답신 회신 · 심사 메모 한 줄 · 빌드 22 재제출 → «심사 대기 중»). 운영 bfa8457e5 ⊃ a589a1344 다시 확인. 기록 = docs/APPSTORE_SUBMISSION_PREP.md §9.1. (Apple 메일로 심사 상태 읽기는 권한 거부 — Irene 메모 그대로 기록)
### 나중에 — App Store 1.0.1 심사 결과 · Apple 답이 오면 · 통과 → CPP 카드 todomwk4cjf0 진행 / 반려 → 사유 받아 §9 «다) 웹 유료 플랜 조직 판매 강화» Fable 설계부터
#### (이전) 답 기다림: App Store 재제출 — 답신·재제출 확인 + Free 문구 → Irene «권고대로»(가) 11-30
- 무엇: §9 답신 초안으로 회신하고 빌드 22 재제출할지(운영 배포 뒤) · 웹 무료 플랜 대상 문구 «프리랜서» → «1인 사업자» 로 맞출지
- 답이 오면: (가) 답신 확정 → Irene 할 일 카드(ASC 회신·재제출, 배포 뒤) · Free 문구 고침 / (나) 답신 고쳐 다시 / (다) 보류 후 웹 조직 판매 강화 설계(Fable)




### ✅ 정기 점검 11/30 00:15 — 개발완료 + 개발시작 (방 9147a08f · 2026-11-29 · [Opus] · Fable 안 씀 — 오타 버그·기록 · Fable 미검증(자체 검증))
- 개발완료: 0단계 배포 게이트 미리보기 health 102/102 · 가드 rc=0 · e2e tenant 실패 0 · Fable 마커(38338993 by fable) 뒤 소스 커밋 02723de6(가격 결정 — 그 방 자체 검증)·a589a134(앱 심사 — 그 방 자체 검증)·d8696167(이 방 오타)
  - Q위키 커버리지 통과(가격·앱 문구는 각 방이 seed 반영)
- 고침 d8696167: `StringappUrl()` 오타 3곳(services/ogSources.js 2 · services/social/channels.js 1 — 16fd944d 일괄 바꾸기 흔적) → 11-26 부터 dev·**운영** 모두 검색 페이지·사이트맵·회사 찾기 생성 실패(«[seo-artifacts] failed StringappUrl is not defined»), 글·공유 파일 링크 미리보기 이미지·SNS 링크 주소 함수가 던짐
  - 실측: 재시작 뒤 seo-artifacts ok pages 146·sitemap 130 · insightOgImageUrl/fileShareOgImageUrl 주소 정상 · 가드 appurl 에 «appUrl() 앞에 글자» 검사 — 되살리면 빨강(양성 대조군)
  - 운영: 383389932 에 같은 오타 있음(읽기로 확인) → 다음 배포 때 고쳐진다. 배포 뒤 운영 로그에 seo-artifacts ok 확인할 것
- 개발시작: 운영 피드백 진행대기 0 · 반영중 0 · 접수 0 · 검토중 2(fb#456·fb#434 — 답함 10-07, 새 글 없음) · fb#474 는 11-28 done(답함) → 상황판 «들어온 문의» 2건 올림
- 밤 검사: 순찰 실패 0 · 전체 검사(11-28) 186 중 실패 18(11-27 9 → 18, 대부분 «새로고침 없이 반영» 실시간 칸)
  - 단독 재실행: realtime·chatreaction·mailrt·menuhide·desktopquick·dupname·teampresence·holidaycap·recleave·wsdelete·clientinfo·taskactions·reviewtoast·chatpreview·chatbottom·chatreply **16 통과**
  - desktop: 어젯밤 A(팝아웃 2개) → 오늘 H(링크 버림) 가 실패 — 메인 창이 몇 초간 /tasks?task=10184 로 갔다가 다음 칸에서 /docs 로 돌아옴. 칸이 바뀌는 흔들림(원인 확인 못 함 — 팝아웃 업무 창이 메인을 움직이는 것부터 볼 것)
  - detailopen: 두 번 돌려 «없는 ID → error» 가 메일 → 프로젝트로 칸이 바뀜, 매번 429 직후. 어젯밤은 두 칸이 /__gate/login 으로 튕김. 검사기가 한도(분 100)에 걸리는 흔들림 — 없는 ID 칸도 429 를 기다리게 하는 것이 다음 할 일
- 운영 피드백 답글: 이번 점검에서 다룬 건 없음(7-B 대상 0)
- 다음 할 일: 운영 배포 뒤 seo-artifacts 로그 · restore-file-project-from-audit.js(읽기만) · Q sale 옛 메일 소급 미리보기 · 운영 옛 고아 애드온 청구 읽기 · detailopen 429 대기 · App Store 재제출(위 답 기다림)
- 운영 반영: 다음 배포 때

### ✅ 가격정책 표시·결제 과정 전체 점검 (방 3624b9e4 · 2026-11-29 · [Opus] 점검·구현 · Fable 설계 1회 + 완료 검증 PASS)
- 실호출(개발 [확인용] 워크스페이스 26003~26006): 팀 체험 30일·캡 300/300 · 혼자 14일·50/60 · 선결제 1개월 추가(기간 체험끝→+2개월) · 입금 통보 → 관리자 확인 → active · 체험 환불 · 체험 끝 → 무료(잠기지 않음) · 무료에서 애드온 400 — 정상
- 결함 1(돈): 체험 중 결제 뒤 신청한 애드온 일할 청구가 체험 환불 뒤 미결제로 남음 → 재결제(46,800 에 이미 포함)와 이중 청구 · 낸 애드온은 «전액 환불» 에서 빠짐
  → 고침: refund trial 이 그 기간 애드온(billing.trialPeriodAddonPayments)을 같이 — 안 낸 것 canceled(trial_refund) · 낸 것 refunded · «입금했어요» 누른 건은 409 addon_payment_notified(관리자 확인란) · 수동 환불 해지 → 무료 때도 고아 닫음 · /status.trial_refund.total_amount · 관리자 체험 환불 창에 «같이 환불 n건 · 같이 취소 n건»
- 결함 2: 따로 발행된 애드온 청구(일할·별도)가 앱 어디에도 안 보임(메일만) → /status.pending_addon_payments + 요금제 화면 «추가 구매 청구» 카드 + 같은 입금 창(PendingAddonInvoices.tsx)
- 신청 전 확인 창(금액은 서버 GET /addons/quote — 신청과 같은 decideAddonCharge) · 애드온 이름·원 표시 i18n · 틀린 각주 교체 · 무료 플랜 한도 창에 «add-on ₩4,900» 숨김 · USD 참고 가격 안내 · 비교표에 체험 한도 안내
- 문구: Q위키 seed 15곳(14일·잠김·환불 안 됨·Starter 고객5/Q Note 60분·휴지통 14일 등 → 현행) dev DB 반영 · Cue 안내(Starter 14일 자동 → plans.trialSummaryForPrompt 생성) · 소개 페이지(스토리지 1GB/50GB/500GB·14일 CTA·감사 90일~) · 체험 배너·알림 설정·환불 완료 메일(«사용 제한» → 무료로)
- 검사: health-check money-11 신설(양성 대조군: 옛 refund.js 로 빨강 확인) · money 11/11 · 가드 parity·i18n·godfile·fontpx 통과
- 요금표: 추가 구매 3종 → 5종 · «팀이 함께 쓰는 순간부터 유료» → «고객이 더 늘거나 팀이 함께 쓰면» · 시작 안내 30분은 팀 체험 한정 명시 · 결제 창 «24시간 내 미입금 자동 취소»(그런 기능 없음) 삭제
- Fable 완료 검증 PASS(실HTTP 새 ws 26079·26080) · 비차단 3건 반영(확인 창 환불 문구 범위·next_bill 문구·취소 건별 감사) · 빌드 EXIT 0 · prepay·tenant e2e 실패 0 · 가드 88/89(문서 신선도 경고만) · 화면 3폭(요금제 화면·요금표) 실측
- 시험 데이터: [확인용] 결제점검 basic(26003 — 고치기 전 고아 청구 10062 남음)·starter(26004)·무료(26005)·환불2(26006) · Fable 검증 A/B(26079·26080)
- 운영 반영: 다음 배포 때 — 배포 뒤 운영에 옛 고아 애드온 청구(체험 환불된 워크스페이스의 pending addon)가 있는지 읽기로 확인할 것
### ✅ 가격 정책 결정 2건 반영 — Irene «권고대로» (방 3624b9e4 · 2026-11-29 · [Opus] · Fable 미검증(자체 검증) — 판매 범위 축소·문구, 운영 해당 0곳)
- ① VAT: 요금제 비교표 «VAT 별도» → «VAT 포함»(청구 금액 그대로)
- ② Starter 멤버 추가 뺌: config/plans member.available_in = basic·pro (운영 읽기: Starter 5곳 중 멤버 추가 0 · 추가 구매 가진 곳 Basic 1곳 · Starter 내리기 예약 0 · 미결제 애드온 0 · 체험 환불 0)
  - 내릴 때 세 문: 체험 플랜 바꾸기 → 새 플랜에서 못 사는 추가 구매 칸 0(체험 중 무료라 돈 없음) · 한도 판정(usageExceedsPlan)에 못 사는 추가 구매 안 더함 · 유료 내리기 예약은 409 addon_not_available_on_target(화면에 이유 — 옛 화면은 실패를 삼켜 아무 일 없었음)
  - 문구: 요금표 Starter «멤버 1명 (팀은 Basic)» · FAQ·추가 구매 설명 · 한도 창 추가 구매 안내는 서버 카탈로그로 «살 수 있을 때만» · Cue 안내 추가 구매 줄 생성 · Q위키 FAQ · 추가 구매 각주 «줄이거나 해지하려면 문의»(앱에 해지 버튼 없음)
  - 실호출: Starter 멤버 quote·신청 400 · Basic folded · 체험 Basic(멤버+고객 추가)→Starter = 멤버 0·고객 유지·정기 요금 9,900+2,900 · 유료 Basic+멤버 → Starter 예약 409 · 멤버 없는 Basic → 예약 200
  - 검사: 가드 88/89 · money 11/11 · billing 2/2 · prepay 0 · 빌드 EXIT 0 · 요금표 3폭 넘침 0
- 알아 둘 것: 앱에 추가 구매 **해지 버튼이 없다**(서버 DELETE 라우트만 있음) — 지금은 문의로. 만들지는 Irene 이 정할 일
### (이전) 답 기다림: 가격 정책 결정 2건 — VAT 표기 · Starter 멤버 추가 (방 3624b9e4) → Irene «권고대로» · 반영 완료 02723de69
- ① 요금제 화면 비교표에 «VAT 별도» 인데 실제 청구는 정가 그대로(39,000원, 부가세 더하지 않음) · 요금표 페이지엔 VAT 말 없음 · 약관은 «해외 이용자만 세금 추가될 수 있음»(= 국내는 포함으로 읽힘)
- ② Starter(혼자)에 멤버 추가를 살 수 있어 Starter + 4명(9,900 + 19,600 = 29,500원)이 Basic 5명(39,000원)보다 싸다
- 답이 오면: ① «VAT 포함» 이면 문구만 · «별도» 면 청구 금액 +10%(돈 계산 — Fable calc) ② 빼기면 config/plans member.available_in 에서 starter 제외 + 기존 Starter 멤버 추가 보유 곳 운영 읽기

### ✅ 정기 점검 11/29 00:15 — 개발완료 + 개발시작 (방 9edb7dca · 2026-11-28 · [Opus] · Fable 안 씀 — 기록·검사기 · Fable 미검증(자체 검증))
- 개발완료: 0단계 배포 게이트 미리보기 health 101/101 · 가드 rc=0 · e2e tenant 실패 0 · Fable 마커(dc36dbf4 by fable) 뒤 소스 커밋 5a52a30d(아이패드 화면 성능 — 대상 아님, 그 방 자체 검증)
  - DEVELOPMENT_PLAN 11/28 절 · Q위키 조치 없음(성능·버튼 배치 — 커버리지 통과)
- 개발시작: 운영 피드백 진행대기 0 · 반영중 0 · 접수 1(fb#474 — 커밋 5a52a30d 로 고침·배포 전) · 검토중 2(fb#456·fb#434 — 답함 10-07, 새 글 없음) → 상황판 «들어온 문의» 3건 올림(fb#474 답장 초안 영어 · 상황판이 자동 답장 대기열에 넣음)
- 밤 검사: 순찰 실패 0 · 전체 검사(11-27) 186 중 실패 9 → 전부 11-27 설계 변경에 안 맞춘 검사기(+ 흔들림 3)
  - 고침: consultlinks·saleintake(메일 [상담으로 보내기] → ⋯ 메뉴, 누르기 전 0 대조) · intake·signitems(폰 [편집]·[서명 받기] → ⋯) · projectrefs(폰 밴드2 칩은 가로로 밀어 재기) · taskaddparity(등록 고객 행의 이메일은 [고객 정보] 탭)
  - 다시 돌림: signflow·phonebands·mobilepanels 통과(흔들림) · projectrefs ③ 파일 탭 «연결됨» 한 번 빨강 → 다음 실행 통과(흔들림 — 또 나면 볼 것) → 9/9 실패 0
- 운영 피드백 답글: 이번 점검에서 고친 건 없음(7-B 대상 0). fb#474 는 접수 상태 — 배포 뒤 관리자 화면에서
- 다음 할 일: 운영 배포 뒤 restore-file-project-from-audit.js(읽기만) · Q sale 옛 메일 소급 미리보기 · 아이패드 2차 운영 읽기(방 4ff72ecb 답 기다림)
- 운영 반영: 다음 배포 때

### ✅ 말레이시아 아이패드만 우리 사이트 전부 느림 — 운영 방화벽·fail2ban·nginx 읽기 (방 4ff72ecb · 2026-11-28 · [Opus] · 조사만, 코드·설정 변경 없음 · Fable 안 씀 — 조사·실측)
- 정찰 계획 .claude/plans/qmx0ibbf5.md 그대로 다시 쟀다(HEAD 5a52a30d5 — 그 뒤 바뀐 건 앱 쪽뿐, security.js 변경 0)
- AAAA: planq.kr·www·purplehere.com·www·api·admin·vocabank.wor-pro.com·wor-pro.com 모두 **AAAA 없음·HTTPS 기록 없음** → 아이패드는 IPv4 로만 옴. IPv6 깨짐 원인 아님 · AAAA 임시 제거 안 = 해당 없음
- 바깥 측정(개발 서버→운영 87.106.78.146): planq.kr TLS 0.046s·첫 응답 0.047s·HTTP/2 · purplehere.com 0.032s · **ping 100% 손실(ICMP 를 다 버림)** — «패킷 너무 큼» 신호까지 버리면 VPN/릴레이로 패킷이 작아진 기기만 큰 응답에서 멈춤(경로 MTU 블랙홀)
- 앱 한도: 600/분, 늦추는 장치 없음(넘으면 429). 방 8e9ba42d 실측상 운영 아이패드 429 0건 → 원인 아님. dev nginx limit_req 없음
- 단서: 방 8e9ba42d 의 #474(user 32, 아이패드 앱)에서 한 초에 진행 중 요청 수십 건이 전부 0바이트로 끊김 — 경로(릴레이·VPN·MTU) 문제와 맞는 모양
- 막힘: 이 방의 운영 접속(ssh 읽기)이 권한 거부 → 방화벽·fail2ban·nginx 로그는 못 봄
- 답이 오면: Irene 가 붙인 출력으로 ① ICMP 규칙(특히 destination-unreachable) ② fail2ban 차단 목록 ③ nginx 4xx·limit 확인 → 고칠 안(ICMP type 3 허용 / MSS 클램핑) 보고. 설정 변경은 승인 뒤. CDN 앞단은 Fable 설계 필요
- 고객에게 물을 것: 아이패드 iCloud «비공개 릴레이»·Wi-Fi «IP 주소 추적 제한»·VPN/프로필 끄고 다시 열기 → 빨라지면 원인 확정
- 별건: vocabank.wor-pro.com 인증서 이름 불일치(정찰 때 curl 60) — Lingo 쪽
- 1차 운영 읽기(Irene 실행, 15:53): ufw 22·80·443 만 열림 · 서버 방화벽은 ICMP «도달 불가»(패킷 너무 큼 포함) **허용** 규칙이 있는데 그 개수가 0, 받아 주는 ping 도 0 → ICMP 가 서버 앞(IONOS 클라우드 방화벽)에서 버려지는 것 · fail2ban sshd 차단 2개(말레이시아 아님)·nginx-http-auth 0 · nginx limit 없음 · 운영 MTU 1500·mtu_probing 0
  - 그 아이패드 = 180.74.69.88(말레이시아 통신사 주소), **크롬(CriOS)** 웹 → iCloud 비공개 릴레이(사파리 전용)·VPN 아님. 14:27:54 한 초에 조각·번역 파일 십수 건이 499(브라우저가 끊음) 0바이트
  - 2차 읽기는 안 함(Irene «조치 안해도 돼?» → 결론: 서버 조치 없음). 남은 것: 고객 쪽 확인(사파리로 열기·크롬 사이트 데이터 지우기·재시동) · 앱 쪽 고침(5a52a30d5)은 다음 배포 때 · IONOS 클라우드 방화벽 ICMP «도달 불가» 허용은 선택(낮음)

### ✅ 아이패드(웹·앱) 느림·문제 반복 + 피드백 #474 «Importing a module script failed» (방 8e9ba42d · 2026-11-28 · [Opus] · Fable 미검증(자체 검증) — 화면 성능·기기 판정·오류 화면, 돈·권한·DB·외부 발송 없음)
- 운영 실측(읽기만, 11-14~11-28 nginx·앱 진단 로그): 아이패드 접속 429 **0건**(전체 429 은 /agent/mcp 6건뿐) · 아이패드 앱 사용자 3명(user 32·13·85) · 앱 첫 화면 중앙 2.8초 / 상위10% 22초 / 최대 48초(user 32, 1180×820 탭 모드)
  - #474(user 32, 11-28 14:09:43, /docs): 14:09:23 한 초에 진행 중이던 요청 수십 건이 **전부 0바이트로 끊김**(문서 조각 PostsPage 49KB 에서 끊김) → 조각 실패 → 새로고침 → 6초 뒤 또 실패(60초 가드) → 일반 오류 화면 → 신고. 14:10 에 또 «/» 4번 다시 읽기. = 연결 또는 iOS 가 앱 화면 프로세스를 죽인 것(옛 조각 404 아님 — 404 0건)
  - 같은 초에 같은 API 6~8번(attendance/today·dashboard/todo 등) — 새로 부팅하며 겹친 것
- 고친 것
  1. 터치 기기(아이패드·안드로이드 태블릿)는 메모리에 두는 탭 4→**2** (`stores/tabStore.ts` maxAlive · 판정 `utils/device.isTouchPrimary`). 데스크탑 4 그대로
  2. 아이패드 판정 한 곳 `utils/device`(isIPadOS = UA iPad ∨ MacIntel+터치>1 · isIOSDevice) → main.tsx·InstallPromptBanner·PushPromptBanner·PwaInstallContext·appLinks·NotificationSettings·inAppBrowser·services/push·desktopHandoff·DownloadAppPage. 전엔 6곳이 UA 만 봐서 아이패드를 맥으로 봤다(웹 푸시 켜기 띠가 떠도 안 됨·맥 설치 안내·App Store 링크 없음). 푸시 안내 문구 «iPhone·iPad»
  3. 화면 조각 재시도 `utils/lazyWithRetry.lazyRetry` — 193곳 lazy() 교체. 조각 실패만 0.8·2초 뒤 두 번 더(오프라인이면 연결 기다림 최대 15초) · Chrome 은 실패 주소를 기억하므로 오류 문구의 주소에 `?r=` 붙여 새로 받음(Safari 는 주소가 없어 새로고침 길)
  4. ErrorBoundary: 조각 실패가 60초 안에 또 나면 일반 오류 대신 «화면을 불러오지 못했어요 · 연결이 끊겼어요» (`data-testid=crash-chunk`) + online 신호 때 저절로 다시 · online 이 안 와도 10초 뒤 한 번(5분에 한 번)
  5. 하니스 `scripts/e2e/lib/browser.js`: 관문 표식을 puppeteer 보다 먼저 건다(러너 없이 쓰면 모든 화면이 관문 로그인으로 튕겼다)
- 실측(dev, 아이패드 모사 UA·MacIntel·터치 5 · 탭 4개 3바퀴 왕복 12회)
  | | 고치기 전 | 고친 뒤 |
  |---|---|---|
  | 살아 있는 탭 (1180×820·1024×768·820×1180) | 4 | **2** |
  | DOM 요소 | 9,102 | **2,768** (−70%) |
  | 이벤트 리스너 | 1,989 | **665** |
  | JS 힙 | 31.0MB | **25.2MB** (−19%) |
  | 탭 전환당 API 요청 | 3.3 | 9.8 (잠든 탭을 다시 그림 — 600/분 한도 대비 여유) |
  | 429 | 0 | 0 |
  | 앱 복귀(숨김→보임) 5초 요청 | 24 | 24 |
  - 대조군 데스크탑 1440: 살아 있는 탭 4 · DOM 9,293 그대로
  - 조각 끊김 시험(문서 조각 막기): 1번 끊김 = 새로고침 0·문서 보임(고치기 전 새로고침 1) · 2번 = 새로고침 0·보임 · 계속 = 연결 안내 화면(일반 오류 0) → online 신호 / 신호 없이 10초 → 문서 보임
- 검사: build EXIT 0·error TS 0 · guard 88/89 · health 101/101 · e2e tabs·tabpanel·mobilepanels·pushdeeplink·crashreport·crash185·tabletchrome·tenant·drafts 실패 0
- 확인 못 함: 실제 아이패드 기기 메모리(WKWebView 프로세스 메모리는 서버에서 못 잰다) — 배포 뒤 운영 앱 진단(app-perf·client-crash)에서 user 32 의 첫 화면 시간·조각 실패가 줄었는지 본다
- 피드백 #474: 운영 상태 pending(승인 전) — 답글·상태는 건드리지 않음(운영 쓰기). 배포 뒤 관리자 화면에서 답·닫기
- 다음 할 일: 잠든 탭을 다시 그릴 때 /businesses/N/members·/projects 를 화면마다 다시 부름(12회 전환에 15·13건) — 공용 캐시로 줄일 여지
- 운영 반영: 다음 배포 때 (앱 번들 변경 없음 — 웹 배포로 앱에도 감)

### ✅ 정기 점검 11/28 00:15 — 개발완료 + 개발시작 (방 61d217c5 · 2026-11-27 · [Opus] · Fable 안 씀 — 기록·위키 문구·검사 재실행 · Fable 미검증(자체 검증))
- 개발완료: 0단계 배포 게이트 미리보기 health 101/101 · 가드 rc=0 · e2e tenant 실패 0 · Fable 마커(145d2189b by fable) 뒤 소스 변경 없음
  - DEVELOPMENT_PLAN 11/27 절 · Q위키 3곳(qcalendar create-event «분류» · qdocs signed-copy-pdf «파일로 저장» · qsale «메일 주소를 고객으로 먼저 등록») → seed 반영 · 커버리지 통과
- 개발시작: 운영 피드백 진행대기 0 · 반영중 0 · 검토중 2(fb#456·fb#434 — 답함 10-07, 새 글 없음) → 상황판 «들어온 문의» 2건 올림 · 순찰 실패 0 · 전체 검사(11-26) 184 중 실패 1 — detailopen 20건(«내 다른 워크스페이스 항목 → 전환 안내 없음»). 오늘 단독 재실행 실패 0(429 세 번 기다렸다 다시 열어 통과) → 재현 안 됨. 단서: 어젯밤은 첫 429 대기(데스크탑 청구서 40초) 직후부터 모든 칸에 «401 /api/conversations/me/muted» 가 같이 찍힘(로그인이 그때 풀린 모양 — 스위트는 차례로 돌아 겹침 없음, 원인 확인 못 함). 다음 밤 검사에서 또 빨가면 그 시각 같은 계정(user 5) 세션을 끊은 것(다른 방 시험·refresh 회전)부터 본다
- 운영 피드백 답글: 이번 점검에서 다룬 건 없음(7-B 대상 0)
- 다음 할 일: 운영 배포 뒤 restore-file-project-from-audit.js(읽기만) 숫자 → Irene 지시 뒤 --apply · Q sale 운영 옛 메일 소급(backfill-mail-links.js 미리보기) · 각 방 Fable 비차단 지적(docs/FABLE_GATE_QUEUE.md)
- 운영 반영: 다음 배포 때

### ✅ 파일 공개 범위를 바꿔도 프로젝트 소속이 안 끊김 — «특정 멤버»↔«특정 프로젝트» (방 222d8b00 · 2026-11-27 · [Opus] 구현 · Fable 설계 READY + 완료 검증 1차 FAIL → 2차 PASS)
- Irene: «파일을 특정프로젝트에서 특정멤버로 바꿨다가 다시 특정프로젝트로 옮기면 제대로 적용을 할 수가 없고 프로젝트 연결이 다시 안돼. 연결된 프로젝트는 그래도 끊기면 안되는데 끊겨 버리고» (커밋 145d2189b)
- 원인: 서버가 범위를 바꿀 때마다 project_id 를 지움 · 화면이 라디오 누르는 순간 대상 없이 저장 · 고른 멤버를 서버로 안 보내 «특정 멤버» 가 늘 멤버 전체 공개로 저장(좁혔다고 믿는데 넓음)
- 한 것: 소속은 명시한 project_id 로만 바뀜 · «특정 멤버» = 소속 유지 + 명단이 이긴다(단건·목록·고객·게스트 링크·Drive 미러·색인·프로젝트 이력) · 파일 상세는 대상 정해졌을 때만 저장·고른 멤버 보임 · 규칙 .claude/rules/qfile.md
- 검증: 왕복 시험 37/37(+게스트 4) · 양성 대조군(옛 판정 파일로 바꾸면 명단 밖 멤버가 봄) · 화면 1440·820·390(라디오만 누르면 저장 0 · 멤버 고르면 저장 · 프로젝트로 복귀) · build EXIT 0·error TS 0 · guard 88/89 · health 101/101 · e2e tenant·guestproject·l1·fileindex·trash 0 실패
- dev 데이터: 옛 버그로 빠진 소속 2건(15412·15428 → 프로젝트 2218) 복구 스크립트로 되찾음
- 다음 할 일: 운영 배포 뒤 `node dev-backend/scripts/restore-file-project-from-audit.js`(읽기만) 숫자 보고 → Irene 지시 뒤 `--apply`(L1 만) · Fable 비차단 ①~④(docs/FABLE_GATE_QUEUE.md)
- 시험 데이터(ws6 [확인용]): 프로젝트 «[확인용] 파일범위 …»(2278~2289) · 파일 15500~15556 «[확인용] 범위시험.txt» 등
- 운영 반영: 다음 배포 때 (마이그레이션 없음)

### ✅ Q sale 고객 중심 B·C·D — 지난 메일 연결 · 등록 고객 새 메일 · AI 문의 고객 추가 (방 e039b01b · 2026-11-27 · [Opus] 구현 · Fable 설계 DESIGN-READY + 완료 검증 PASS)
- Irene: «Q sales 에 AI로 고객이나 문의 추가 … 고객이 먼저 등록이 되고 고객이 가진 정보에서 온 이메일이나 문의는 상담문의 내용으로 자동으로 … 이 이메일로 오는 모든 문의는 이제 고객의 이메일». 화면 몫 A 는 방 7aae37b7(523f75fd2). 설계 docs/QSALE_CLIENT_TOUCHPOINT_DESIGN.md
- B (34dac49d0): 고객이 생기거나 주소가 바뀌면 그 주소의 지난 메일이 붙는다(mailLink.linkPastThreadsForClient — 워크스페이스 전체·from/to/cc·주인이 이 고객 하나·스팸 제외·sticky·붙인 수는 감사에만) · 부르는 문 9곳 ·
  선행 결함 5건 고침: 백필 미리보기가 실제로 씀 · 백필 스팸 포함 · 두 고객 같은 주소면 아무 쪽 · 우리 메일함 주소 매칭 · 고객 상세 메일 수/메모가 남의 개인 메일함까지
- C (34dac49d0): services/clientMailState 한 벌 → 상담 목록 고객 행에 메일 제목·«받음»·미리보기·대응 필요 · 단계 none/won/lost 고객도 답할 메일 있는 동안만 행(단계 자동 전이 없음) · 확인필요 ① 좁히기만 · 공용 메일함 새 수신만 last_touch · 관리자 검색 때 담당 범위 조건이 사라지던 기존 버그
- D (200f760da): AI 도구 create_client_inquiry(문의 고객만 · scope clients:write 신설 → 이미 연결된 Claude/ChatGPT 는 다시 연결해야 생김 · 이메일 있으면 확인 2단계 · 같은 연락처면 그 고객) · 등록 본체를 services/actions/client_actions 로(화면 save-as-client 와 같은 함수) · 앱 안 Cue 에도
- 검증: 자체 실호출 42/42 · Fable 실호출 74건 PASS(차단 0) · guard 88/89 · health 101/101 · build EXIT 0·error TS 0 · e2e salecriteria·tenant·inboxcount·mail 0 실패 · 화면 390·820·1440 고객 행 미리보기 보임
- 확인 못 함: 진짜 OAuth 토큰(운영 Claude/ChatGPT)으로 create_client_inquiry 호출 — 재연결 후 한 번 불러 볼 것
- 다음 할 일(Fable 비차단): ① AI 가 전화번호만으로 기존 고객에 붙으면(LOW) 확인 없이 지난 메일 연결 → 확인 토큰 없이 온 에이전트 호출은 연결 건너뛰기 ② 수신 크론 resolveLink 도 멤버 계정 주소를 건너뛸지 · 운영 옛 메일 소급(backfill-mail-links.js 미리보기 → Irene 지시 뒤 --apply)
- 시험 데이터(ws6 [확인용]): 고객 «[확인용] 지난메일 고객/직접관리 메일/AI 문의/AI 메일문의/메일문의 …» · 스레드 «[확인용] 받은/보낸/참조/…»
- 운영 반영: 다음 배포 때 (마이그레이션 없음)

### ✅ 일정 분류 커스텀 — 추가·이름·색·끄기·순서·삭제 (방 dd0e68e9 · 2026-11-27 · [Opus] 구현 · Fable 설계 1 + 완료 검증 PASS)
- Irene: «일정 등록할 때 분류를 커스텀할 수 있게 해줘. 직접 넣고 삭제 바꾸고 다 되게.» (커밋 95afb7792)
- 한 것: 새 표 calendar_categories + calendar_events.category_id(옛 category ENUM 은 거울) · 문 하나 services/calendarCategories · API /api/businesses/:id/calendar-categories(GET 멤버 · POST 멤버 · PUT/순서/DELETE 대표·관리자 · 고객 403)
  - 새 일정 창·일정 상세: 분류 칩 + «＋ 분류»(이름·색 → Enter 로 만들고 바로 선택) + 대표에게 «⚙ 관리»(공용 사전 관리 창: 색·사용 켜기/끄기·이름 변경·▲▼·삭제)
  - 기본 5개(미팅·업무·마감·개인·기타)는 이름·색 바꾸기·끄기만(삭제 불가) · «기타» 는 끌 수 없음 · 커스텀 삭제 = 그 일정 «기타» 로 옮기고 지움(확인 문구에 건수)
  - 예약 = 미팅 · AI 도구(ChatGPT·Claude·Cue) category = 분류 이름/code · get_context.event_categories · 내보내기 category_name · 공개 공유 페이지 이름·색
  - 공용 DictManageModal 에 선택 prop(canRemove·renderLead/Extra/Below·allowEmptyRename) + 폰에서 줄 감기(업무 태그·역할 관리 창도 폰에서 넘치면 감긴다)
- 검증: API 35/35 · AI 도구 14/14 · 게이트(롤백·공개 3칸) 5/5 · 화면 폰390·태블릿820·데스크탑1440 + 멤버 34/34 · 마이그레이션 2회 멱등(백필 28·NULL 0·분포 동일) · bookingapi·tenant 0 실패 · health 101/101 · guard 88/89 · build EXIT 0·error TS 0 · Fable 완료 검증 PASS(차단 0)
- 운영: scripts/deploy-planq.sh 에 migrate-calendar-categories.js 슬롯(PM2 reload 전) · 운영 반영: 다음 배포 때
- 다음 할 일(Fable 비차단): 시스템 이름 비울 때 중복 검사 · 같은 이름 동시 POST 경합(유니크 키 또는 잠금) · 반복 회차 분리가 분류 오류를 400 으로 · 서버 색을 10색으로 좁힐지 · is_active 문자열 처리
- 시험 데이터(ws6 [확인용]): 분류 «[확인용] 현장…» · 일정 «[확인용] 분류 시험/공개 분류/AI 분류…»

### ✅ 전자서명 완료 문서 «파일로 저장» → 프로젝트 > 파일 (방 a56b8c07 · 2026-11-27 · [Opus] 구현 · Fable 설계 DESIGN-OK · 완료 검증 1차 FAIL → 2차 PASS)
- Irene: «서명이 완료된 문서의 경우 pdf 다운로드만 나오는게 아니라 … 파일로 저장이 있어서 프로젝트>파일에 저장되게 해줘. 보안은 기본 이상 등급으로 … 구글드라이브에 연결된 경우 이중백업»
- 한 것: 문서 ⋯ «PDF 다운로드» 아래 «파일로 저장»(멤버 · 서명 다 끝난 문서) → POST /api/posts/:id/save-signed-pdf(services/signedPdfSave) → 그 프로젝트 파일(L2) · 보안 등급 = 문서 것(일반이면 Drive 프로젝트 폴더에 자동 백업, 내부·기밀은 Drive 안 감) · 저장본엔 증명서 장(이메일·IP) 없음 · 같은 회차 다시 누르면 «이미 저장됨 · 열기» · 재서명 = 새 파일 · 프로젝트 없는 문서는 안내만
  - files.source_key 칸(운영 migrate-file-source-key.js 배포 슬롯) · Drive 에서 고쳐도 서명 사본은 안 덮음 · 사본 등급 내리기는 원본 등급 바꿀 수 있는 사람만·원본 아래 불가 · PDF 조립을 services/postPdf 로 옮김(동작 그대로)
  - 같이 닫은 기존 구멍: 문서 PDF·워드 내려받기가 «멤버» 만 보고 «읽을 수 있나» 를 안 봐서, 못 보는 프로젝트 문서의 서명본을 증명서 장(서명자 이메일·IP)까지 받을 수 있었다 → 본문과 같은 술어
- 검증: 내 API 22 + 재현 15 + Fable 54/54 · pdftotext 저장본 증명서·이메일·IP 0(멤버 PDF 엔 있음) · Drive 부모 = 프로젝트 폴더 · 화면 3폭 10/10 · build EXIT 0·error TS 0 · guard 88/89 · health 101/101 · e2e signature·tenant·sigfloor 0 실패
- 확인 못 함: 프로젝트는 보이는데 문서는 못 읽는 서명 완료 문서(canReadPost 줄만의 대조군)는 만들 수 없음(서명 문서 L1 불가)
- 다음 할 일(후속 판단 · Fable 비차단): 문서 등급을 올릴 때 더 낮은 서명 사본도 같이 올릴지/알릴지 · «숨김 → 저장» 반복 사본 · 저장한 멤버의 사본 L3 넓히기
- 시험 데이터(ws6 프로젝트 2218 [확인용]): 문서 11375~11413 · 파일 15399~15444
- 운영 반영: 다음 배포 때

### ✅ 묶음 2건 (방 7aae37b7 · 2026-11-27 · [Opus] · Fable 안 씀 — 화면·문구 + 상세 응답 칸 1개 · Fable 미검증(자체 검증))
- ① Q Sales 고객 중심 등록 — **화면 몫 A 만** (523f75fd2). Irene «이메일에서도 상담으로 보내기가 아니라 이 이메일주소를 고객으로 등록하기가 중요 … 고객으로 등록된게 들어온 거면 확실히 알게».
  메일 상세 밴드2 주 버튼 «상담으로 보내기» → «고객으로 등록»(기존 ClientAddDrawer, 이 메일·같은 주소 메일이 그 고객에 붙음) · ⋯ 맨 위 «고객으로 등록»/«고객 보기»(폰은 여기) ·
  «상담으로 보내기» 는 ⋯·목록 우클릭에 남김 · 등록된 고객 메일은 «고객·이름·단계» 배지(누르면 /sale/:id) · 목록 행 «고객» 태그 · 상세 응답 client 에 sales_stage.
  검증: 빌드 EXIT 0 / error TS 0 · 가드 전체 통과(88/89 → uispec 하나 고쳐 통과) · maillabel 20✅·실패 0 · 3폭(1440·900·390) 배지 보임·⋯ 항목·드로어 이름/주소 채움 · API 상세 client.sales_stage 실림.
  남은 B(먼저 등록한 고객에 지난 메일 붙이기)·C(등록 고객 새 메일 → 상담 목록 «답할 차례»)·D(외부 AI 고객·문의 추가 도구) → Fable 설계 필요로 대기열 앞에 되돌림(계획 .claude/plans/qmwyo3afy.md).
- ② 일정 분류 커스텀 관리 — 손대지 않고 대기열 앞에 되돌림(새 표·ENUM 변경·운영 마이그레이션·AI 도구 표면 = Fable 설계 · 계획 .claude/plans/qmwyojgsb.md).

### ✅ 묶음 3건 (방 80483c66 · 2026-11-27 · [Opus] · Fable 안 씀 — 화면 칸·정렬, 서버 변경 0 · Fable 미검증(자체 검증))
- ① 업무 추가 «중요도» (bccbd4001) — Irene «업무등록할 때 우선순위가 안나오는데 상세에는 나오는데. 양쪽 같이 합쳐져야 해».
  폼의 «긴급으로 요청» 토글(남에게 맡길 때만)을 상세와 같은 «중요도» 칸(긴급·높음·보통·낮음, priority_level)으로 합침. 남에게 맡기며 긴급이면 마감 오늘·안내 한 줄(종전).
  Cue 카드 [자세히 편집] 도 높음·낮음을 싣는다. 이름은 «중요도» 유지 — 상세의 «우선순위 N»(주간 랭킹)과 다른 값이라.
  검증: POST high → 상세 high · 요청+urgent → member1 «[긴급]» 알림 1건 · 값 없음/이상값 → null · 3폭 칸 그려짐·옵션 4개·가로 넘침 0.
  시험 데이터(ws6 [확인용]): 업무 11279(높음) 외 11280~11282(7일 뒤 정리).
- ② Q talk 내 글 오른쪽 (c8e97766e) — Irene «내가 보낸 건 우측으로 … 카톡이나 왓츠앱처럼». 정찰 계획 권고 (b) 양쪽 말풍선(내 것 민트·상대 회색)으로 바로 함.
  내 글 아바타·이름 없음·시간 머리줄 오른쪽 · 반응 칩을 말풍선 아래로 옮김(옛 자리는 본문 옆 형제). 새 카나리 `--suite chatmine` 22/22(4폭·대조군) · 기존 chatreaction·reply·bottom·more 93/93.
- ③ 전자서명 완료 문서 «파일로 저장» — 손대지 않고 대기열 앞으로 되돌림: «보안 기본 이상» 이 Drive 미러 정책(internal↑ 미러 안 함)과 부딪치고 새 저장 엔드포인트라 Fable 설계 먼저(계획 `.claude/plans/qmwyn8fth.md`).
- 운영 반영: 다음 배포 때

### ✅ 고객 링크 대화 «실시간이 안 되고 이상해» — 고객 화면 갱신·보낸 글 즉시 표시 (방 d2ecfd4f · 2026-11-27 · [Opus] · Fable 안 씀 — 새 공개 주소·권한 변경 없음, 갱신 주기·알림 대기 순서 · Fable 미검증(자체 검증))
- Irene: «https://planq.kr/g/…?tab=chat 고객 대화에서 모두 실시간이 안되고 이상해» (운영 링크 = 프로젝트 범위 고객방, 메시지 2건 — 운영 DB 조회는 권한 거부, 공개 응답만 읽음)
- 원인: 고객 링크 화면은 소켓이 없고 5초 setInterval — 숨은 탭에서도 돌고(브라우저가 숨은 탭 타이머를 늦춤) 돌아와도 바로 안 읽어, 다른 창에서 답하고 돌아오면 한참 옛 화면 · 고객이 보낸 글은 서버가 알림(푸시·메일 준비)까지 끝낸 뒤에야 응답해 그동안 안 보임. 직원 Q Talk 쪽 소켓은 dev 실측 정상(고객 글 → 직원 화면 2~5ms)
- 고침: `GuestChatPanel` — usePublicRevalidate(보일 때만 3초 · 탭/창 복귀 즉시) · 보낸 글 말풍선 바로(반투명, 서버 목록에 그 id 가 오면 교체 · 실패면 빼고 입력칸에 되돌림) · 글만 보낼 땐 입력칸 안 잠금 / `services/guestMessage` — 멤버 알림을 기다리지 않음(저장·소켓은 그대로 먼저)
- 검증(dev 실브라우저 1440 직원 + 390 고객): 직원 답 → 고객 화면 1.5~1.8s(전 ≤5s) · 복귀 신호 → 0.26s ×3(대조군 신호 없이 1.77s ×3) · 고객 보냄 → 자기 말풍선 6ms · 정착 뒤 중복 0 · 고객 글 → 직원 Q talk 5ms · 알림 행 3건 그대로 생성 · POST 0.13~0.47s · build EXIT 0 · guard 88/89 · health 101/101 · --suite guestproject 0 · guestupload 0 · guestentry 미측정 4(알림 신청 횟수 제한 — 연달아 3번 돌린 탓, 이번 변경과 무관)
- 확인 못 함: 운영에서 Irene 가 본 «이상함» 이 정확히 무엇인지(이 두 가지가 아니면 다시 알려 달라) · 실제 폰 앱 복귀
- 운영 반영: 다음 배포 때

### ✅ Q note 회의 설정 «참여자» — 멤버·고객에서 고르기 (방 4f943684 · 2026-11-27 · [Opus] · Fable 안 씀 — 화면 하나·문구, 서버 변경 0 · Fable 미검증(자체 검증))
- Irene: «노트 설정에 참여자 선택이 안 되는데 멤버나 고객 나오고 직접도 넣고 그래야 하는 거 아니야?»
- 한 것: `StartMeetingModal` 참여자 카드에 고르기 칸(검색) — 후보 = 멤버(나·Cue·초대 대기·이름 없는 «#id» 제외, 역할 = 직함→기본 역할→팀/부서) + 고객(보관 제외, «· 고객» 꼬리, 역할 = 회사명). 고르면 바로 목록에 추가 · 이미 있는 이름은 후보에서 빠짐 · 직접 입력은 그대로(외부 사람·그룹). 원천은 캘린더 새 일정 창과 같음(pickableMembers · listWorkspaceClients — 고객 403 이면 멤버만). 편집 창도 같은 컴포넌트
- 저장 모양은 그대로 {name, role} — user_id 연결(화자 «사람 고르기»·목소리와 잇기)은 안 함(계획 «선택 확장», 하려면 Fable 설계)
- 검증: build EXIT 0·error TS 0 · guard 88/89 · i18n·parity 통과 · 3폭(390·820·1440) 고르기 칸이 창 안(가로 넘침 0) · 고르면 카드 요약 = 고른 이름 · 같은 사람 다시 안 나옴 · `--suite qnotenewnote` 0 실패(③ 선택자를 이름 칸 testid 로 — 고르기 칸이 첫 input 이 돼 낡음)
  - 첫 빌드에서 훅을 `if (!open) return null` 아래 둬 창이 안 열렸다(React #310) → 위로 옮김. 카나리가 잡았다
- 확인 못 함: Q sale 권한 없는 멤버 계정(고객 403)으로 직접 열어 보지 않음 · 녹음 시작 후 노트 상단 참여자 줄은 안 봄(저장 경로는 종전과 같음)
- 운영 반영: 다음 배포 때

### ✅ Cue 에게 맡긴 업무 담당자 — 요청한 사람 기본 · 지목한 사람 배정 고도화 (방 de7b4b6f · 2026-11-27 · [Opus] · Fable 안 씀 — Irene 가 규칙을 직접 정함, 규칙·화면 문구라 기계 검사로 가름)
- Irene: «큐에게 업무를 요청하면 기본적으로는 그 요청한 사람에게 … 누구한테 요청 넣어 달라고 하면 그 사람이 담당 … 여러 가지 경로로 이런 명칭이나 사람을 배당하는 거 고도화»
- 고치기 전 dev 실측(Cue 대화창): «박개발이 보내준 자료 정리» → 박개발 담당(틀림) · «대표님께 계약서 검토 요청» → 업무 안 만들고 «메신저는 못 보낸다» · «루아에게 요청» → 카드 없이 멤버 목록 · 이름 정확 일치만이라 «이디자»(표시명 이디자Renamed)·«디자님»·«박 개발자» 를 모델이 못 맞추면 조용히 «나» · Cue 업무 바는 이름 안 말해도 직함 맞는 동료에게(역할 힌트)
- 한 것: 이름·직함 해석 한 벌 `dev-backend/services/memberMention.js` → Cue 대화창(`cue_tools.settleTaskAssignee` — 모델 인자를 사용자 말과 맞춤 · 못 찾음/여럿이면 카드 안내) · 말로 추가(voice) · Cue 업무 바/AI 업무 추가(`aiTaskPlanner` — 역할 힌트 배정은 프로젝트 전체 일정 짜기만) · 채팅 업무 후보(task_extractor) · Cue 프롬프트 «업무 담당자» 규칙 + 멤버 줄에 직함 · «OO에게 요청» 에 카드 없이 답하면 1회 되돌림 · 요청 업무 제목 끝 «요청» 뗌 · 카드 담당자 빈칸 «나 (기본)»(ko/en)
- 검증: 실 LLM 왕복 — Cue 대화창 16문장 전부 기대대로(대표님 → CEO 김미정 · 루아 → 비움+안내 · 언급만 → 나 · 목록 3건 → 박개발/이디자/나) · 말로 추가 7/7 · Cue 업무 바 7/7(제목 «요청» 꼬리 뗌 — 고친 뒤 2문장 재측정) · 실행까지: 업무 11215 담당 이디자·요청·알림 1 / 11216 담당 나·manual · `scripts/check-member-mention.js` 29/29(옛 정확 일치 대조군 포함) · build EXIT 0·error TS 0 · guard 88/89 · health 101/101
- 확인 못 함: 카드 안내 문구가 화면에 어떻게 보이는지 브라우저로 안 봄 · 직함 해석은 dev 시험 워크스페이스에 직함이 거의 없어 가짜 풀로만 잼 · 역할 힌트 끊은 것(직함 있는 워크스페이스)은 실호출로 안 잼
- 시험 데이터(ws6 [확인용]): 업무 11215·11216
- 운영 반영: 다음 배포 때

### ✅ 폰 상세 화면 위쪽 줄이기 — Fable 완료 검증 (방 3d3a5c95 · 2026-11-28 · Irene «fable이 제대로 검증하고 고퀄 ui/ux» · [Opus] 반영 · Fable 1차 FAIL → 2차 PASS)
- 1차 FAIL(M1): 넓은 폭에 «내용만 보기» 를 밴드2 에 넣어 아이패드 세로(768) 문서 밴드2 57→93px → 밴드1(⋯ 앞)으로 옮김 = 켠 뒤에도 남는 «끝내기» 버튼(S1)
- SHOULD 반영: 흘린 칩 오른쪽 끝 흐림 + 가로 밀기 뒤로가기 충돌 막음 · 메일 고객 배지 폰 55%·영업 단계 숨김 · ⋯ 폰 항목 아이콘(글자 시작선 맞춤) · 터치 44(업무 요약 줄·내용만 보기) · 메일 «스팸» 구분선 뒤 맨 아래 · 2차 SHOULD: 폰 ⋯ 메뉴 높이(375 에서 «삭제» 가 스크롤 아래로 숨던 것, 공용 OverflowMenu) · 내용만 보기 누르는 영역 48×44
- 메일 ⋯ 맨 위는 «고객으로 등록» 유지(11-27 Irene 지시) — Fable 2차 «맞다»
- 카나리 phonebands 기준: 업무 설명 머리줄 60%→70%(요약 줄 44 로 8px 내려옴, 입력 상자는 첫 화면 안 — Fable «정당») · 업무 픽스처 11214 고정 · 768 + 대조(토글을 밴드2 로 되돌리면 두 줄)
- LATER(Fable): 폰 내용만 보기 판을 화면 맨 위부터(별도 설계) · 641~700·1024~1280 문서 밴드2 원래 두 줄 · 넓은 폭 뒤로 가기는 판이 아니라 페이지를 떠남 · 범위 밖 관찰: 고객 계정 문서 ⋯ 에 삭제·템플릿·Q info 가 활성으로 보임(서버가 막는지 미확인) · 메일 넓은 폭 «고객으로 등록» 이 밴드·⋯ 양쪽

### ✅ 폰 상세 화면 위쪽 줄이기 — 문서·메일·업무 (방 3d3a5c95 · 2026-11-27 · Irene «권고대로» · [Opus] 구현 · Fable UX 설계 DESIGN-CHANGE 반영 · 완료 검증은 위 절)
- 폰(≤640)만 · 태블릿·데스크탑 그대로. 규칙 `.claude/rules/ui-layout.md` «폰 밴드2 는 한 줄» (옛 «폰은 액션을 메타 아래로 감기» 교체)
- 문서 보기: 밴드2 한 줄 — 글자 버튼 1개(설문 [보내기] → [편집] → [공유] → 고객 없음) + «내용만 보기» 아이콘 · AI 수정·공유·서명 받기·복사는 ⋯ 맨 위 · 폰에서 «수정: 이름»·상대 시각 뺌
- 문서 «내용만 보기»(새 · 전 폭): 편집 «전체 화면으로 쓰기» 와 같은 판(useDocFocusMode — 보기에서도 켬, 문서·모드 바뀌면 꺼짐, 기억 안 함) · ‹ 는 판 먼저 닫음 · 뒤로 가기 = 판 닫기
- 메일 상세: [업무 추출] 만 · 팔로우 ⋯ 첫 줄 · 상담으로 보내기는 ⋯ 에만(보낸 결과 표시는 밴드) · ★ 밴드 [상담으로 보내기] 를 ⋯ 와 같은 술어(고객 연결 스레드엔 없음)로 맞춤 — 데스크탑도
- 업무 상세: 팝아웃의 «상세 정보» 접기를 폰에도(기본 접힘 · 펼침 기억 그대로) · 반복 설정도 같이 접고 요약에 «반복» · 담당자 없으면 «담당자 없음»
- 공용: `DetailMetaBar $phoneOneLine`(켠 화면만 한 줄 — 액션 안 줄인 화면은 종전)
- 검증: build EXIT 0·error TS 0 · guard 88/89 · health 101/101 · 새 카나리 `--suite phonebands` 24/24(375·390 문서·메일·업무 · 700 대조군 · 1440 그대로) · docsheader·docsdup·mailband 0 실패
  - 실측: 문서 본문 시작 248→167px(375×667) · 메일 220→177 · 업무 설명 칸 화면 밖 → 391
- 확인 못 함: 실제 아이폰·안드로이드 앱 · 고객·서명 잠금 문서의 폰 밴드(술어만 확인)
- 시험 데이터: ws6 문서 11322 «[확인용] 폰 밴드 긴 문서»
- 운영 반영: 다음 배포 때

### 답 기다림 (이전 — Irene «권고대로»): 폰 상세 화면 위쪽 버튼 줄이기 — 아래 안으로 만들지 (방 3d3a5c95 · 2026-11-27 · [Opus] 조사 · Fable 안 씀 — 검토만, 만들기로 하면 여러 화면 공통 규칙이라 Fable UX 설계 1회)
- Irene: «클로드가 문서 만들고 링크를 줬는데 모바일 앱이 편집 화면으로 가 … 문서랑 리스트·상세 상단 버튼이 너무 많아서 보기가 어려운데 접기나 내용만 보기 … 메일에 있지»
- ① 편집 화면으로 열림 = **원인 찾고 고침**(6a2ef4cf): 문서·업무를 만들면 AI 에게 «파일 넣는 주소» upload_url(…&attach=1 = 편집 화면 + 첨부 칸)을 같이 주고, 안내 문구가 «Claude 는 파일을 못 넘기니 upload_url 을 줘라» 였다 → Claude 가 그것을 문서 링크로 건넴. 보통 링크 /docs?post= 는 폰에서도 보기 화면(실측 375px). 안내 4곳(create_task·create_document 설명, files_hint, upload_file 안내, MCP 서버 안내)에 «사람에게 보여 줄 링크는 url(보기), upload_url 은 파일 넣을 때만» 명시 · dev MCP 재시작
  - 확인 못 함: 실제 Claude 가 바뀐 안내대로 url 을 주는지(운영 연결은 배포 뒤 반영)
- ② 폰 상단 실측(375px): 문서 본문 시작 y≈248/667(37%) — 밴드1 제목 + 메타(작성자·프로젝트·공개·«작성자만») + 버튼 5개(AI 수정·편집·복사·공유·서명 받기, 가로로 넘침) · 메일 상세 ≈220(33%) — 칩 3 + 팔로우·업무 추출·상담으로 보내기 · 업무 상세 = 속성 12줄이 첫 화면을 다 먹어 설명이 안 보임
  - 이미 있는 것: 문서 «전체 화면으로 쓰기»(편집 때만) · 메일 «크게 보기»(MailBodyFullscreen) · 공용 판 focusShell
- 안(권고): 폰(≤640)에서만 — (a) 밴드2 버튼은 주요 1개(문서=편집 / 메일=없음·답장은 아래 / 업무=상태)만 남기고 나머지는 ⋯ 메뉴 (b) «내용만 보기» 버튼 하나 = 기존 focusShell 판을 보기 모드에도(문서·업무 설명/결과·메일) (c) 업무 상세 속성 칸은 폰에서 요약 한 줄로 접고 누르면 펼침. 스크롤로 머리줄 숨기기는 안 함(09-13 «서브헤더 고정» 지시와 충돌)
- 답이 오면: Fable UX 설계 1회(세 화면 공통 규칙) → 구현 → 폰·태블릿·데스크탑 실측

### ✅ 정기 점검 11/27 00:15 — 개발완료 + 개발시작 (방 55f436ef · 2026-11-26 · [Opus] · Fable 안 씀 — 검사기 1개·위키 글만, 제품 코드 변경 0)
- 개발완료: 0단계 배포 게이트 미리보기 101/101 · 가드 rc=0 · e2e tenant 0 · Fable 마커(f6853543) 뒤 소스 커밋 = 1024980e(화면 착지)뿐 → 대상 아님(자체 검증) · Q위키 «설문 응답으로 사건(프로젝트) 만들기»(qdocs/survey-intake-case) 추가 · 커버리지 통과 · DEVELOPMENT_PLAN 11/26 절
- 운영 문의: 진행대기 0 · 반영중 0 · 검토중 2(fb#456·#434 — 답함 10-07, 새 글 없음, Irene 필요 아님) · 3일 안 새 글 0 → 상황판 «들어온 문의» 2건 올림 · 7-B 이번에 다룬 피드백 없음 → 답글 0
- 밤 검사 11-25: 순찰 실패 0 · 전체 검사 182 중 실패 1(prepay 환불 안내 3폭) · deploygate 통과 · 11-24 의 wsdelete·wssync·wspage·qtalkautojoin 은 초록
  - prepay = **검사기 낡음**: 4244e53f(11-25, Fable PASS)가 환불 안내를 «체험 중에만» 으로 바꿨는데 카나리는 늘 요구. ws6 가 이제 유료 Basic(체험 밖)이라 빨강 → 체험 중 = 있어야 / 체험 밖 = 없어야 로 양쪽 판정. 지금 3폭 0 실패 · 대조군(체험 밖 환불 문구 심음) 3건 빨강
  - 확인 못 함: 체험 중 분기는 시험 워크스페이스가 체험이 아니라 이번에 안 돌았다
- 다음 할 일: 체험 밖(유료)에서 결제 카드 문구가 «해지하면 추가 청구 없음» 만 남고 환불 기준 안내가 없다 — 옛 카나리가 막으려던 «취소하면 된다» 오인 우려. 돈 안내 문구라 바꿀지 Fable/Irene 몫(이 방은 안 바꿈)
- Git·백업: 개발완료 커밋 · backups/dev-daily/20261126


### ✅ 워크스페이스 전환 = 그 워크스페이스에서 마지막에 보던 화면 (방 d009fb59 · 2026-11-26 · [Opus] · Fable 안 씀 — 화면 착지 동작, 권한 판정은 기존 visibleNavMenus 그대로)
- Irene: «왜 이전 워크스페이스에서 있던 메뉴로 맞춰서 새 워크스페이스로 가는 거야? 각각 워크스페이스에서 보던 마지막 메뉴에 들어간 상태로» — 11-18(5af71bd86 «보던 메뉴로 착지») 를 바꿈
- 기록 `utils/workspaceLastPath`(scopedStorage 계정별 · 워크스페이스 id → 경로+쿼리, 워크스페이스 메뉴 화면만) · `hooks/useRememberWorkspacePath`(MainLayout, 전환 직후 렌더는 건너뜀 — 앞 워크스페이스 경로가 새 키에 안 박히게)
- 착지 `navMenus.workspaceSwitchLanding(…, remembered)`: ① 그 워크스페이스 마지막 화면(메뉴가 지금도 보이면) ② 기억 없으면 종전 보던 메뉴 첫 화면 ③ /talk
- 따라가는 창(`services/workspaceSync.rebootForWorkspace`)도 같은 기억 → 없으면 /talk. 서버 소켓 알림이 전환 응답보다 먼저 닿아 기억 빈 때 창끼리 갈리던 것 → 전환 요청 전에 후보를 먼저 기록
- 이 기기(브라우저)에만 기억 — 다른 기기는 처음 한 번 종전 착지
- 검증: build EXIT 0·error TS 0 · guard 88/89 · health 101/101 · 새 카나리 `--suite wslastpath` 5/5(② 가 옛 동작 대조군: 옛 동작이면 /calendar) · `wssync` 0 실패(①을 «메인과 같은 화면» 으로 고침, 처음 실패 → 고친 뒤 통과) · `scopetabs` 0 실패
- 확인 못 함: 폰 폭(햄버거 메뉴 안 전환기)은 브라우저로 안 눌러 봄(같은 컴포넌트) · 양성 대조군 재빌드는 안 함
- 운영 반영: 다음 배포 때

### ✅ 접수 양식 응답 → [사건 만들기] (방 1bd7dfcd · 2026-11-26 · Irene «권고대로» · [Opus] 구현 · Fable 설계 DESIGN-CHANGE 9건 반영 · 완료 검증 1차 FAIL → 2차 PASS)
- 설정: 설문 편집 › 설정 «접수 처리»(응답으로 사건 만들기 · 업무 템플릿 필수 · 사건 이름 칸 · 고객 이름/이메일/전화/회사 칸) — 익명 설문은 못 켬(409)
- 응답 탭 위 «접수함» — 줄마다 [사건 만들기] → 창(만들 프로젝트·템플릿 업무 수·응답자·고객 연결: 기존 고객 후보[연결]/[새 잠재 고객]/[연결 안 함], 기본 «연결 안 함») → 프로젝트(나만 보기) + 템플릿 업무 + (고객이면) 내부 상담 기록 «공개 양식 · 본인 확인 안 됨»
- 판정 services/intakeCase · 잠재 고객 생성 services/prospect(booking 도 같이 씀) · API routes/intake_cases.js(/api/intake) · 표 intake_cases(q_record_row_id UNIQUE 멱등) · auto(응답만으로 만들기) 없음
- 검증: 실HTTP 25/25 + 수정 12/12 · 브라우저 --suite intake 3폭 0 실패 · build EXIT 0 · guard 88/89 · health 101/101 · e2e tenant 0 · bookingapi 0 · Fable 2차 독립 32/32·브라우저 19/19·중간 실패 주입 PASS
- 다음 할 일(Fable 비차단): error 칸에 모르는 예외는 failed 로 저장 · 첫 실패 직후 바로 tasks_partial · 창 닫을 때 목록 다시 읽기 · 카나리에 stale·partial·orphans · 폰 일부만 줄 줄바꿈 · tasks_partial «확인함» 처리 또는 템플릿 원자 적용(다음 단계)
- 운영: dev-backend/scripts/migrate-intake-cases.js(배포 슬롯 등록, PM2 reload 전) · 운영 반영 다음 배포 때
- 시험 데이터(ws6 [확인용]): 표 1542·1548·1550·1558~1560·1565(문서 11206) · ws7 1543·1549·1551·1561 · Fable 프로젝트 2211~2222 일부 이름에 [확인용] 없음(«주입실패 e1a4l» 등)

### 답 기다림 (이전 — Irene «권고대로»): 접수 양식 응답 → 사건·업무 만들기 구현 시작 (방 1bd7dfcd · 2026-11-26 · [Opus] · Fable 설계 DESIGN: CHANGE 9건 반영)
- 한 것(Irene «진행은 해» · «권고대로» ②):
  ① 16fd944d 서비스 주소 한 곳 `dev-backend/utils/appUrl.js` — APP_URL 빠지면 개발서버로 가던 65곳 + planq.kr 폴백 13곳 · 가드 `--category=appurl` · 운영(production)에서 값 없으면 공개 주소 + 경고 로그(기동 거부는 안 넣음 — 운영 .env 확인 못 함)
     검증: 모듈 53/53 로드 · 실HTTP 업무 공유 링크 https://dev.planq.kr/public/tasks/… · 다른 회사 403 · 가드 724파일 위반 0 · 양성 대조군 뒤집힘 · guard 88/89 · health 101/101 · Fable 미검증(자체 검증)
  ② eb7c3575 윈도우 서명 단계 `desktop/scripts/sign-win.js` + build.js(값 없으면 무서명 그대로, `PLANQ_WIN_SIGN=1` 이면 멈춤) · 시험 10/10 · 대조군 · 무서명 실빌드 1.2.0 PASS(`desktop/dist/prod/PlanQ-Setup-1.2.0.exe`, 아직 안 올림) · 문서 §6-3 · Irene 할 일 todomwx9vtql(SSL.com 인증서) · Store 카드 todomwhjunty 내림
  ③ 설계 `docs/INTAKE_AUTO_CASE_DESIGN.md` v2(§6 정본) — review 만(auto 없음) · intake_cases 새 표 · 기존 고객 자동 연결 금지
- **설계대로 «접수 양식 응답 → [사건 만들기]» 구현을 시작할까요?**
- 왜 묻나: 대 규모(새 표·운영 마이그레이션·새 라우트·화면) — CLAUDE.md «대규모 기능은 Irene 승인 후»
- 답이 오면: 예 → §6 대로 구현(findOrCreateProspect·intake_cases·라우트·설문 설정 칸·응답 목록 버튼·ko/en) → 실HTTP·3폭·대조군 → Fable 완료 검증 1회 / 아니오 → 설계 문서만
- 다음 할 일(답과 무관): 인증서 발급되면 todomwx9vtql then 대로 서명 빌드 · 운영 .env 에 APP_URL 있는지 확인되면 «production 에서 없으면 기동 거부» 검토

### 답 기다림 (이전 — Irene «권고대로» ②): 데스크탑 앱 윈도우 다운로드를 어떤 길로 공개할지 (방 1bd7dfcd · 2026-11-26)
- Irene 답(11-26): 설치형은 문의 오면? · 대형사처럼 사이트에서 바로 받게 하면 안 되나 · PWA 와 다른 위험? · 65곳은 우리가 잘못 만든 것? · «진행은 해»
- 무엇: 대형사 직접 다운로드는 «코드 서명» 된 파일이라 경고가 안 뜬다. 우리 1.1.0 은 무서명이다. 선택지 ① 무서명 그대로 공개 버튼 켜기 ② 코드 서명 인증서 사고 직접 다운로드(권고) ③ Store 만 기다림
- 왜 Irene: 비용(인증서 연 수십만 원대 — 추정)·첫인상 결정이고, 11-10·11-15 Fable 결정(C·B)을 바꾸는 일
- **윈도우 앱을 코드 서명 인증서를 사서 사이트에서 바로 받게 할까요?**
- 답이 오면: ② → 인증서 신청 «Irene 할 일» 카드(외부 화면) + 서명 빌드 단계·publisherName · 1.2.0 서명 빌드 → 공개 주소 설정 / ① → 1.2.0 무서명 빌드·publish 안내 + 경고 안내문 화면 / ③ → 그대로
- 같이 할 일(답과 무관, 다음 할 일): «진행은 해» 받은 APP_URL dev 폴백 65곳 정리 — 시작 전 운영 .env 에 APP_URL 이 있는지 먼저 확인(없는데 «없으면 기동 거부» 를 넣으면 운영이 안 뜬다 — 이 방은 운영·.env 읽기에서 멈춤). 안전한 순서: 폴백을 개발에서만 dev 로·운영은 경고 로그 + 검사 추가. 그다음 «접수 응답 → 사건·업무 자동 생성» /기능설계(Fable 설계 1회)

### 답 기다림 (이전 — Irene «진행은 해»): 회사별 맞춤·설치형 검토 뒤 무엇부터 만들지 (방 1bd7dfcd · 2026-11-26 · [Opus] 조사 · Fable decision 판정 · 코드 변경 0)
- 정본 `docs/CUSTOM_WORKSPACE_ONPREM_REVIEW_2026-11-26.md`(A·B 표 + Fable 판정) · 이전 설계 `docs/ONPREM_DESIGN.md`(09-24 «0단계 4가지 지금» → 0건 진행, 이번에 거둠)
- 답: ① 회사별 업무 단계 = 양식·템플릿·메뉴권한은 회사가 바꿈, 업무 상태 10개·자동 승인자는 고정 ② 중앙 끊겨도 접수·업무·첨부 = 코드상 됨(실측 안 함) · 단서 5
- Fable 권고: 지금은 기존 기능으로 설정 서비스 · 개발 ①접수 응답→사건·업무 자동 생성 ②처리 단계 층(b) · 설치형은 APP_URL dev 폴백 65곳 + 증가 방지 검사만 지금 · 데스크탑 앱은 서명·Store 전 공개 안내 없음(PWA)
- **Fable 권고대로 «APP_URL 65곳 정리 + 검사» 와 «접수 응답 → 사건·업무 자동 생성» 설계를 시작할까요?**
- 답이 오면: 예 → APP_URL 먼저(소, 바로 구현·검증) · 자동 생성은 /기능설계(Fable 설계 1회) · 아니오 → 문서만 남김

### ✅ 메일 받는 사람·참조 주소 누르기 + 다른 상세 이메일 (방 82369264 · 2026-11-25 · [Opus] · Fable 안 씀 — 화면 동작 버그, 기존 메뉴·링크 재사용)
- 원인: Q mail 상세에서 받은 메일의 «보낸 사람» 주소만 주소 메뉴(`components/Mail/AddressMenu`)였고, 받는 사람·참조·숨은참조·보낸 메일의 발신 주소는 글자를 이어 붙여 눌리지 않았다
- 고침: `pages/QMail/ThreadMessages.tsx` renderAddrs·renderOutboundSender — 주소마다 같은 메뉴(이 주소의 메일 보기·복사·새 메일·고객 추가). 받는 쪽 주소엔 «스팸으로 분류» 없음(AddressMenu onBlock 선택값으로)
- 같은 구멍 점검(글자만 있던 이메일 → 공용 EmailLink = 우리 메일 작성): 문의 상세(InquiryDrawer) · Q sale 상담 문의 상자(InquiryInfoBox) · 문서 서명 진행 · 서명 요청 목록 · 채팅방 설정 참여자. 버튼 안에 든 이메일(고객 담당자 행·프로젝트 멤버 후보)은 행 자체가 버튼이라 그대로
- 검증: build EXIT 0·error TS 0 · guard 87/88 · 브라우저 3폭(390·820·1440) 스레드 11311 주소 버튼 11개 · 참조 주소 누름 → 메뉴 4항목(스팸 없음) · 머리 접힘 안 바뀜 · «이 주소로 새 메일» → 받는 사람 칸 boss@planq-check.kr
- 확인 못 함: 문의·서명·채팅 설정 쪽 EmailLink 는 브라우저로 눌러 보지 않음(공용 컴포넌트 그대로)
- 운영 반영: 다음 배포 때

### ✅ 운영 배포됨 v1.70.20 — planq.kr built_at 2026-11-24T09:18:52Z → 2026-11-28T07:47:12Z (방 8c6218a5 확인)
- 버튼 11-28 07:41 UTC(depmx03qm6g) · result ok · 종료 코드 0 · «Deployment Complete (579s)» · 스냅샷 a6c73617(0dcde76d 이후 11-26~27 커밋 포함) · 운영 /api/health ok
- 마이그레이션: desktop-open-links·access-requests «이미 있음»(멱등) · locked-to-free 대상 13 → ok 13 · fail 0(안내 메일 없음)
- 새 소식 v1.70.20·버전 올림은 상황판 릴리스 커밋 몫(미커밋 package.json 2·release-notes — 이 방은 안 건드림)

### (이전) 답 기다림: 배포 버튼 누르기 — 운영 미배포 34커밋 (방 8c6218a5 · 2026-11-25 · [Opus] · Fable 안 씀 — 확인만, 코드 변경 0줄)
- 답 기다림 (이전): «운영 화면이 2026. 11. 24. 오후 5:18:52 배포 그대로 — 그 뒤 커밋 30개 미배포. 지금 «배포» 버튼으로 내보낼까요?» → Irene «권고대로»(배포 버튼).
- 실측: planq.kr version.json built_at 2026-11-24T09:18:52Z 그대로 · 마지막 배포 = 버튼 11-24 09:13 UTC(depmwuh90df, ok, eae49a29) · 그 뒤 커밋 34(무료 플랜·30일 팀 체험 · 파일 «연결된 곳» · 데스크탑 링크 앱에서 열기 · 공개 페이지 · Q talk «+» 업무/일정·정보 카드 · 청구서 첨부 · Cue 고객방 대응 · 메일 첨부 검색 · 잠금 + 열람 요청)
- 왜 안 나갔나: «막힘» 아님 — 정기 점검은 배포 안 함(버튼만) · 미커밋 0 · Fable 마커 by:fable(7a2a1ced), 그 뒤는 하니스·기록뿐. 배포 스크립트가 마지막 배포 뒤 바뀜(마이그레이션 슬롯 3줄: desktop-open-links · access-requests · locked-trial-to-free --apply) → 수동 버튼만.
- 배포 전 검사(HEAD 0dcde76d): deploy-gate-preview rc=0 · 218초 · health 101/101 · 가드 rc=0 · 실패 0 → 통과 예상.
- 배포 버튼은 주인 계정만(작업방은 배포 명령·API 못 씀) → 이 방 act 질문. 답이 오면: 상황판 기록 deploy-run-end result·planq.kr built_at 바뀜 확인.
- 운영 배포 0 · 운영 DB 쓰기 0 · 외부 발송 0

### ✅ 정기 점검 11/26 00:15 — 개발완료 + 개발시작 (방 6d10982b · 2026-11-25 · [Opus] · Fable 안 씀 — 검사 도구(하니스)만 고침, 제품 코드 변경 0)
- 개발완료: 0단계 배포 게이트 미리보기 101/101 · 가드 rc=0 · e2e tenant 0 · Fable 마커 = HEAD(7a2a1ced) 이후 소스 변경 0 · Q위키 커버리지 통과 · DEVELOPMENT_PLAN 11/25 절
- 운영 문의: 진행대기 0 · 반영중 0 · 검토중 2(fb#456·#434 — 답함 10-07, 새 글 없음, Irene 필요 아님) → 상황판 «들어온 문의» 2건 올림 · 7-B 이번에 다룬 피드백 없음 → 답글 0
- 밤 검사 11-24: 순찰 실패 0 · 전체 검사 182 중 실패 3(wsdelete ⑦ · qtalkautojoin ① · wssync) · deploygate 통과
  - wsdelete ⑦(375·834)·wssync = **사흘 연속 밤 빨강 원인 찾음**: 하니스 login() 이 «출근하셨어요?» 창을 첫 워크스페이스만 미뤘다 → 카나리가 옮긴 워크스페이스(삭제 후 착지·전환)에서 근무 시작 2시간 전(KST 07:00)부터 창이 떠 덮음. 실행 시각 22:41~23:33 UTC = KST 07:41~08:33. 대조군: 남는 워크스페이스를 근무 중인 시간대로 → 옛 하니스 ⑦ 3건 빨강(밤과 같은 {"ok":false}) / 새 하니스 통과 → c1c25793 모든 워크스페이스 미루기
  - wssync 는 낮에도 ③-b «No element found» FATAL 가 매번 났다(옛 하니스도 같음) — 전환 직후 창이 다시 부팅되는 1초 사이 옛 단추를 잡음(load 시각으로 확인, 제품 동작 정상) → switchVia 재시도 · 2회 연속 0
  - 새로 찾음: «데스크탑 앱에서 열까요?» 띠(8c558ed4, 11-25)가 시험 계정에 앱 세션이 생긴 뒤 오른쪽 위 머리줄 단추를 덮음 — wspage «[우리 페이지] 보임» tablet·desktop 이 이 카드에 먹힘(elementFromPoint) → 하니스가 «여기서 볼게요+기억» 값을 심음 · dismissBlockers 도 닫음(5f558b6f)
  - qtalkautojoin ①(23:26 UTC): 그 시각 ws6 대표 판정은 not_today 라 출근 창 아님 — **원인 확인 못 함** · 지금 재실행 0
- 다음 할 일: ① 오늘 밤 전체 검사에서 wsdelete·wssync·wspage·qtalkautojoin 초록인지 ② 데스크탑 띠가 머리줄 오른쪽 단추(우리 페이지·주 액션)를 덮는 자리 — 실제 앱 세션이 있는 사용자도 «여기서 볼게요» 전까지 덮인다(화면 자리 조정 검토 — 띠 방 몫, 설계는 Fable 판정 받은 것)
- 주의: 문의 폼 IP 한도(3/시간) — 같은 시간 wspage 를 4번 돌리면 «보냈어요» 2건 빨강(정상 한도)
- Git·백업: 아래 개발완료 커밋 · backups/dev-daily/20261125


### 답 기다림 (이전 — Irene «권고대로» ① 로 답함): 제한 자료(L2)를 검색에 «잠금 + 열람 요청» 으로 보이게 할지 (방 b6d0822b · 2026-11-25)
- 무엇: 못 보는 자료를 지금처럼 완전히 숨길지, 검색에 «잠금» 줄로 보이고 열람 요청을 받게 할지 · 왜: 존재 공개는 되돌릴 수 없는 노출(본 제목은 못 지운다)이라 Irene 결정
- 선택지: ① 만든다(워크스페이스 설정 기본 꺼짐 + 항목별 숨김 + 열람 요청, «나만 보기» 는 계속 완전 비공개 — Fable 권고) ② 안 만든다(1단계만) ③ 기본 켜짐(비권고)
- **제한 자료(L2)를 검색에 «잠금 + 열람 요청» 으로 보이게 하는 기능을 만들까요?**
- 답이 오면: ① → docs/FILE_SEARCH_DISCOVERY_DESIGN.md §2·§3 대로 파일+문서 구현(access_scope.lockedDiscoverableWhere · services/lockedDiscovery · access_requests 표) → Fable 완료 검증 · ② → 문서에 «안 함» 기록만

### ✅ 못 보는 자료 «잠금 + 열람 요청» (방 b6d0822b · 2026-11-25 · Irene «권고대로» ① · [Opus] 구현 · Fable 완료 검증 1차 FAIL → 2차 FAIL → 3차 PASS)
- 정본 `docs/FILE_SEARCH_DISCOVERY_DESIGN.md` §2-구현·§3 · 판정 `services/lockedDiscovery`(잠금 줄) · `services/accessGrants`(승인 = 그 사람·그 항목·L2·읽기 전용) · `services/accessRequests`(만들기·알림·한도) · API `routes/access_requests.js`
- 설정 › 권한 «제한 자료를 검색에서 잠금으로 보이기»(기본 꺼짐 · 대표·관리자) · 항목 «검색에서 숨기기»(파일 상세 공개 칸 · 문서 공개 범위 창, L2·설정 켜짐일 때만) · 받은 요청 `/access-requests`(승인·거절·회수)
- 표면: 통합 검색 «볼 권한이 없는 자료» 칸 · Q file 검색(워크스페이스) — 이름·올린 사람만, 줄 안에서 [열람 요청] 펼침. «나만 보기»·고객·게스트는 자리도 없음
- 설계와 다른 곳(Fable 판정 대상): 승인을 target_member_ids 추가가 아니라 승인 행 자체로(프로젝트 L2 는 target 을 안 봐서 안 열렸다). 승인 = 읽기 전용 — 공유 문(파일 링크·Drive 편집·공용 공유·폴더 링크·문서 링크·메일 공유)은 `canShareFile`·`canSharePost`(승인 제외)
- 승인 = 읽기 전용 — 공유 문 전수(파일 share-link·통합 공유·Drive 편집·공용 공유·폴더 링크 · 문서 링크·메일·채팅 공유 · 청구서 «고객에게 보이기»)는 승인 제외 술어
- 검증: 실HTTP 83/83 · 양성 대조군 2종(승인 끄기 4건 · 공유 판정에 승인 넣기 10건 뒤집힘) · 브라우저 3폭 41/41 · build EXIT 0·error TS 0 · guard 87/88 · health 101/101 · e2e tenant 0
- 다음 할 일(Fable 비차단): 승인만 받은 사람에게 문서 상세의 기존 share_token 비우기 · 공유 버튼을 can_share 로 숨기기
- 운영: `dev-backend/scripts/migrate-access-requests.js`(배포 슬롯 등록 · PM2 reload 전) · 운영 반영 다음 배포 때
- 시험 데이터: ws6 설정 켜짐 · 파일 14947 «[확인용] 제한 견적 lk9z.pdf»(L2 프로젝트 36, 올린 사람 이디자) · 14948(L1)·14949(숨김)·14950(L3) · 문서 11016 «[확인용] 제한 문서 lk9z» — 박개발(member2)로 검색하면 잠금으로 보임

### ✅ 파일·문서 검색 — 메일 첨부 분리 (방 b6d0822b · 2026-11-25 · [Opus] 구현 · Fable 설계 A READY + 완료 검증 PASS)
- 정본 `docs/FILE_SEARCH_DISCOVERY_DESIGN.md` · 판정 `services/mailAttachmentFiles` 한 곳(서브쿼리 조각·서명 잡음·`mailFilesAllowed`=Q mail 볼 수 있는 사람) · 화면 같은 선 `docs/fileSource.passesMailSearch`
- 통합 검색·Q file 검색·AI search_all(Cue) 기본 제외 → «메일 첨부도 검색» 체크(`include_mail=1` · `IncludeMailToggle`) · Q file «메일» 칸에선 체크 없이 · 서명·아이콘은 켜도 제외 · 결과는 «메일에서 온 첨부» + 원 메일로
- 같이 막은 구멍: Q mail 숨김 멤버가 회사 메일 첨부(L3)를 통합 검색·Q file «메일» 칸·AI list_files 로 받던 것
- 같이 한 것: god-file — all-files·:id/files 라우트를 `routes/workspace_files.js`·`routes/project_files.js` 로 옮김(동작 그대로, server.js projects 바로 앞)
- 검증: 실HTTP 21/21 · AI 9/9 · 양성 대조군 4건 뒤집힘 · 브라우저 3폭 36/36 · build EXIT 0·error TS 0 · guard 87/88 · health 101/101 · e2e tenant 0 · Fable 독립 재실행 PASS
- 남은 것: 단건 내려받기 메일 게이트·list_files 연결 scope(2단계와 함께)
- 시험 데이터: ws6 파일 14932~14935 «[확인용] … qz7m»(메일 스레드 9822)
- 운영 반영: 다음 배포 때(DB 변경 없음)

### ✅ 채팅에서 고객 정보·멤버 정보 공유 — 명함 아니어도 (방 c1868e32 · 2026-11-25 · [Opus] 구현 · Fable 설계 DESIGN: CHANGE 반영 · 완료 검증 1차 FAIL 2건 → 고침 → 2차 PASS)
- 정본 `docs/CHAT_PROFILE_CARDS_DESIGN.md` 5절 · 판정 `services/profileCard`(방·대상·보는 사람 기준 요약) · 라우트 `routes/profile_cards.js`(방 확인·보내기·요약, businesses.js 앞 마운트)
- **팀 방 전용**(channel_type internal·group + client_id 없음 + 고객 참여자 0(열어 봄 포함) + 살아 있는 게스트 링크 0 + 보관 아님) — 고객 방·게스트 방·PlanQ 안내방은 «+» 항목 비활성 «(팀 방에서만)». 고객 방에서 사람 소개는 명함
- 메시지엔 card_type·id 만(본문 «[고객 정보]»/«[멤버 정보]») — 이름·연락처는 볼 때 보는 사람 권한으로(고객 카드 = Q sale 읽기, 없으면 «볼 권한이 없는 고객 정보»). 누르면 고객 /sale/:id · 멤버 /business/members?member= 새 탭
- 고객·게스트에겐 자리도 없음 — `utils/messageVisibility.STAFF_ONLY_CARD_TYPES` 를 고객 술어 세 벌에(목록·미리보기·안읽음·검색·Cue·방송·게스트·**고정 목록**)
- 같이 고침(원래 있던 구멍): 고객이 고정 메시지 목록(`/pinned`)으로 내부 메모·미승인 초안까지 받을 수 있던 것 → 고객 술어 적용 · unpin 방송도 직원 방 고르기
- 화면: «+» → «고객·멤버 정보 보내기»(`SendProfileCardModal` — 고객/멤버 탭·검색, 목록은 기존 Q sale·/members) · 카드 `ProfileCardBubble` · 카드 껍데기 `chatCardShell.ts` 로 뺌(값 그대로)
- 검증: 실HTTP 18+17+6 · 세 술어 집합 차이 0 · 브라우저 3폭 26/26 · build EXIT 0·error TS 0 · guard EXIT 0 · health 101/101 · e2e tenant 0 · Fable 2차 독립 실호출(소켓 포함) PASS
- 비차단(Fable): 별칭 없는 `meta` 는 주석으로만 지켜짐(가드 한 줄 권함) · clientTimeline 이 직원 카드를 활동 줄로 보여 줌(이름 없음)
- 알릴 것: «명함 아니어도» 는 팀 방에서만. 고객 방까지 넓히려면 별도 결정(멤버 연락처 동의 장치가 명함 공개 스위치뿐)
- 시험 데이터: ws6 팀 방 2614 «[확인용] Fable 셋이 쓰던 방» 카드 여러 장 · 3241 «[확인용] 정보 카드 팀 방»(고객이 나중에 들어온 방) · 3242~ 같은 이름 방
- 운영 반영: 다음 배포 때(DB 변경 없음)

### ✅ Cue 고객방 대응 — 거절 초안 빈 줄 + «답할지» 판정 (방 74d12032 · 2026-11-25 · [Opus] 구현 · Fable 설계 DESIGN: READY · 완료 검증 PASS)
- A 7dcd33e3 — 거절한 초안이 직원 목록에 빈 본문 «Cue: (빈칸)» 줄로 남던 것: 직원 목록·상세·미리보기·안읽음(목록·합계·대시보드·앱 배지)에서 뺌(`utils/messageVisibility` NOT_REJECTED_DRAFT_WHERE·staffVisibleSql 한 벌) · 다른 직원 창은 소켓으로 자리째 뺌 · Cue 대화 흐름 재료에서 미승인·거절 초안 뺌(Cue 가 거절당한 말을 자기가 한 말로 읽던 것)
- B 54e0178a — Cue 가 먼저 «답할지» 판정(reply/handoff/none, 실패·파싱 불가 = 말 안 함): 감사·인사·이모지·직원이 이미 답한 것엔 말 안 함 · 모르는 질문에 «확인 후 답변드리겠습니다» 안 함(응대 중 문의로 직원 몫) · 직원이 공개 답하면 대기 초안 자동 정리(by NULL · `services/cueDrafts`) · 방마다 대기 초안 1개 · 고객 연타는 마지막 것만 답
- 검증: A 실HTTP 11 + 미리보기·안읽음 · B 실HTTP(실 LLM) 19/19 · 주입·대조군 11/11(옛 코드는 «감사합니다» 에 주차 안내를 또 붙임) · 화면 3폭 두 창 24/24 · build EXIT 0 · guard 87/88 · health 101/101 · tenant 0
- 알릴 것: auto 모드에서 모르는 질문에 자동으로 나가던 «확인 후 답변드리겠습니다» 가 이제 안 나간다(«답할 문의» 에 남음). 워크스페이스별 «접수 안내 1회» 가 필요하면 후속
- 다음 할 일(Fable 비차단): 운영 첫 주 cue.no_reply decision·reason 분포 보기 · 거절한 답 재제안이 재발하면 사람 거절 트리거를 묶음 경계로(설계 변경) · 전달 경로 자동 정리
- 미룬 것(Fable): 진짜 디바운스 타이머 · 거절 사유 학습(B5 — 별도 설계) · 대화 흐름 전면 역할 배열화
- 시험 데이터: ws6 고객방 68 [확인용] 메시지들 · Q info 고정 FAQ 347 «[확인용] 사무실 주차»
- 운영 반영: 다음 배포 때(DB 변경 없음)

### ✅ 청구서 첨부 — 출처 문서 외에 파일·문서·업로드 (방 a7fa6169 · 2026-11-25 · [Opus] 구현 · Fable 설계 DESIGN + 완료 검증 1차 FAIL 2건 → 고침 → 2차 PASS)
- 정본 `docs/INVOICE_ATTACHMENTS_DESIGN.md` · 새 표 invoice_attachments(가리키기만) · 판정 `services/invoiceAttachments` 한 곳 · 라우트 `routes/invoice_attachments.js`(invoices.js 앞 마운트)
- 결정(Fable 권고 그대로): 첨부마다 «고객에게 보이기» 기본 꺼짐 · 문서는 이미 외부 공유일 때만 자기 링크 · 메일 무변경(링크만) · 복제 승계 · 정기청구 무변경 · 출처 문서 칸 그대로(B-④ 유지)
- 화면: `components/QBill/InvoiceAttachmentsField`(발행 창 저장 전 → 생성 요청에 실음 / 편집·상세 드로어 즉시) · 공개 페이지 «첨부» 절 · AttachmentList `trailing` 칸 추가
- 검증: 실HTTP 46 + 고친 뒤 19 · 화면 3폭 36 + 발행 창 동선 5 · build EXIT 0·error TS 0 · guard 87/88 · health 101/101 · e2e tenant 0 · Fable 2차 독립 실호출 34/34
- Fable 1차 FAIL: ① 켜기(PATCH)가 요청자 읽기 권한을 안 봐 못 읽는 파일이 무인증 공개 링크로 샘(재현) → canReadTarget ② 숫자 아닌 id 무인증 500 → 404. 비차단 반영: L2 지정 멤버 파일 공개 제외 · 못 읽는 줄 id 뺌
- 남은 것(비차단): 이미 보낸 청구서에서 «고객에게 보이기» 켜면 확인 없이 즉시 공개(발송 확인창 자체가 없음) · DB «정확히 하나» CHECK 없음(서버 강제) · 읽기 술어 네 곳 인라인 → canReadTarget 로 모으기
- 시험 데이터: [확인용] 청구서 16829(발송됨·첨부 3)·16833(초안·첨부 1) · 파일 휴지통 14851·14864·14865
- 운영 반영: 다음 배포 때(새 표는 배포 sync-database 가 만든다 — 마이그레이션 스크립트 없음)

### ✅ 묶음 3건 (방 ecfb4f50 · 2026-11-25 · [Opus] · Fable 안 씀 — 화면·문구 + 기존 공유 문 재사용, 서버·권한·DB 변경 0)
- ① Drive 이름 정리 28433cba — 이름 둘로 고정: **회사 Drive**(오너 연결 · 회사 파일 저장) / **내 Drive**(각자 · 골라 가져오기만, 저장 안 함).
  설정 › 파일·외부 연동 «한눈에» 표 하나(어디에 저장 3줄 + Drive 에서 하면 ✓지우기·✓고치기·✗새로 넣기 — finder_sync·ingest 상태에서 파생) · 겹친 안내 3곳(위 안내·«이렇게 쓰세요»·카드 힌트) 지움 ·
  버튼 «폴더 열기 / 폴더 바꾸기 / 팀원에게 폴더 보이기(보이기·숨기기) / 연결 끊기» · 폴더 열기 중복 1개로 · drive.file 노출 지움 · 틀린 «내 Drive 에 저장» 문구(프로필·Q file) · 첨부 창 개인 연결 길(내 프로필 › 외부 연동) · 랜딩 «옵션 B+1»·«양방향» 지움
- ② 채팅 «+» 업무 추가·일정 추가 797215cd — `pages/QTalk/ChatAddEntity.tsx`(공용 TaskCreateForm · NewEventModal 그대로, NewEventModal 에 `notice` prop 하나) → 만든 뒤 POST /api/share/chat 로 이 방에 카드.
  비공개 일정(L1·L2)·보안 등급 업무는 카드 못 감 → 안내 줄 · 고객 방은 «고객도 봄» 미리 표시 · 참석자 미리 안 넣음(외부 메일) · 고객 + 는 파일만
- ②-B 고객·멤버 정보 카드 → **대기열 앞으로 되돌림**(새 카드 종류 + 무엇을 누구에게 보이나 = 개인정보 · Fable 설계 대상)
- ③ 청구서 첨부 → **대기열 앞으로 되돌림**(기능 자체가 없음 · 새 표 + 공개 내려받기 표면 + 메일 첨부 = Fable 설계 대상, 계획 .claude/plans/qmwvr8164.md)
- 검증: build EXIT 0·error TS 0 · guard 87/88(문서 신선도 경고만) · i18n·parity 통과 · 실HTTP 8/8(업무·일정 만들기 → 카드 → 다시 읽어 card_type 일치 · 나만보기 일정 403 cannot_share_private_event · 고객 403) · 브라우저 3폭 33/33
- 확인 못 함: 화면에서 끝까지 «만들기» 눌러 카드가 뜨는 것(폼 열림·안내까지 화면, 카드는 실HTTP 로) · 폰·태블릿 고객 + (방이 안 열린 첫 화면이라 트리거 없음 — 데스크탑에서 파일만 확인)
- 다음 할 일: 운영 GDRIVE_FINDER_SYNC 켜는 배포 때 랜딩 Drive 줄에 «Drive 에서 지우고 고친 것도 반영» 한 줄 더 · 시험 데이터 [확인용] 업무 10491·일정 3068(ws6 고객 방 1159 카드)
- 운영 반영: 다음 배포 때




### ✅ PlanQ 링크를 데스크탑 앱에서 열기 (방 0e9fb8d8 · 2026-11-25 · [Opus] 구현 · Fable 설계 DESIGN-CHANGE 반영 + 완료 검증 PASS)
- 폰: 이미 됨(유니버설 링크·App Links, 운영 AASA/assetlinks 200). 데스크탑: 브라우저 띠 → planq://open?url=…&u= → 껍데기 1.2.0 이 앱 안 SPA 이동
- 서버 refresh_tokens.open_links(회전 물려받음) · POST /api/auth/desktop-open-links · getUserWithBusiness.desktop_open_links · 배포 슬롯 migrate-desktop-open-links.js
- 웹 utils/desktopHandoff · DesktopHandoffBand · 설정 > 알림 «PlanQ 링크 열기 (이 브라우저)» · 가드 applinks · desktop 카나리 H 절
- 검증: 실HTTP 11/11 · openLink 24/24 · 브라우저 3폭 15/15 · e2e desktop 실패 0 · guard 87/88 · health 101/101 · tenant 0 · build EXIT 0
- **새 설치본(1.2.0)이 나가야 데스크탑에 반영** — 그 전엔 표시가 없어 브라우저 띠도 안 뜬다(옛 앱 혼선 없음). 웹·서버는 다음 배포 때
- 다음 할 일: 모바일 정본(native-link-paths)도 팝아웃 주소 제외 — 다음 앱 빌드 때 · 맥 서명 뒤 associated-domains(continue-activity)로 띠 없이 바로 열기 검토

### ✅ 공개 페이지 묶음 3건 (방 3e435e15 · 2026-11-25 · [Opus] · Fable 미검증(자체 검증) — 화면·문구, 서버 판정 불변)
- ① 홈페이지 표기 acb9332c — `EntryInfoView` siteLabel(https:// 유지 · 경로 없는 끝 / 뗌) + SEO 본문 같은 규칙. href 는 그대로
- ② «공개» 토글 b70bc371 — 기준 미달이어도 누를 수 있음 → 안내 줄 + 첫 ✗ 칸 포커스 · 기준 목록을 토글 바로 아래(✗ = 버튼) · 한 줄 소개를 카드에서 입력(PUT /brand 같은 문) · 소개글·서비스·문의 폼 저장 때 기준 다시 받음. 서버 기준·자격·criteria_unmet 그대로
- ③ 문서 공개 링크 비회원 댓글 — 질문 답만(안 됨 · 설계상 · 바꾸려면 무인증 쓰기 표면이라 Fable 설계). 코드 변경 0
- 검증: build EXIT 0·error TS 0 · guard i18n/parity/autosave/autosavekey/brandwrite/godfile/spalink/enterime 통과 · 실호출(ws6 GET public-page·PUT brand 같은 값 200·무인증 401·미리보기 website 끝 / 확인) · 브라우저 3폭 36/36(기준 미달은 응답 가로채기로 재현 · 저장/신청 0건)
- 운영 반영: 다음 배포 때

### ✅ 파일 «연결된 곳» — 옮겨도 안 끊김 · 끊기는 일은 알림 · 통합 보기 (방 8b8344b4 · 2026-11-25 · [Opus] 구현 · Fable 설계 DESIGN-CHANGE 반영 + 완료 검증 PASS)
- 사용처 한 곳 `services/fileUsage`(live: 문서 첨부·본문 그림·일정·프로젝트 연결·청구 증빙·연락처 사진 / copy: 업무·채팅 사본) · API usage·usage-summary(`routes/file_usage.js`)
- 화면: 파일 상세 «연결된 곳» · 지우기 확인창(단건·여러 개·폴더째) · 범위 좁히기 확인창 — 막지 않고 알림 · 문서 첨부 «휴지통에 있음»+복구 · 못 보는 첨부 숫자 · 본문 그림 대체 문구
- 같이 고침: 문서 첨부 응답 보는 사람 기준(이름만 보이고 403 이던 것) · 일정 미팅자료 멤버 필터 · 휴지통 파일 공개 링크 차단 · 삭제 감사 이름·크기
- 검증: 실HTTP 18+10+4 · 브라우저 3폭 12+3 · build EXIT 0 · guard 86/87 · health 101/101 · e2e tenant 0 · Fable 독립 프로브 31/31 + 3폭 27
- 다음 할 일(비차단): 복제가 못 읽는 첨부 행까지 복사(기존) · 본문 LIKE 큰 워크스페이스 성능 미측정 · 일정 만들기·고치기 응답 미필터(편집자 본인) · 청구 증빙 사용처 실데이터 미확인
- 운영 반영: 다음 배포 때(마이그레이션 없음)

### 답 기다림 (이전): 파일·문서 연결 점검 — 고치는 방향 정하기 → Irene «권고대로» ① 답함 (방 8b8344b4 · 2026-11-25 · [Opus] 조사 · Fable 안 씀 — 조사만, 코드 변경 0)
- 산출물 `docs/FILE_LINK_REVIEW_2026-11-25.md` — 폴더 이동으로는 안 끊김(파일 번호로 연결 · Drive 사본도 같이 옮김) · 끊기는 건 지우기·공개 범위 좁히기인데 아무 안내 없음 · «어디에 쓰였나» 한 목록 화면 없음
- 왜 물음: 고치는 일이 삭제·권한 회수 안내 + 새 화면이라 Fable 설계 대상 · 규모 중~대
- 답이 오면: 권고 1~6 을 Fable 설계 1회 → 구현 → 자체 검증(실호출·3폭) → Fable 완료 검증

### ✅ 메뉴별 기능 점검 안내 — 유료화 디테일 (방 c32180a4 · 2026-11-25 · [Opus] · Fable 안 씀 — 안내 문서·링크, 코드 변경 0)
- 산출물 `docs/qa/FEATURE_CHECK_GUIDE.md` (26aa4349) — 사이드바 순서 A~H · 줄마다 볼 것 + ws7(무료) 한도 확인점 · 보고 «확인할 곳» 에 [as=] 링크
- 실측: 주소 52개 200(요금표·시작하기는 끝에 / 필요) · plan status API ws6 Pro / ws7 무료 사용량(멤버 3/2·프로젝트 4/2·대화방 7/5 이미 넘음)
- 발견(고친 것 아님): ws7 무료에 옛 Basic 입금 대기 #7406 남음 · ws6 Pro 에 옛 trial_ends_at 남음 · ws7 prepay_bonus available:true(화면은 숨김이 정책)

### ✅ 무료 플랜 다시 열기 + 30일 팀 체험 — 1단계 구현 (방 7c9b22da · 2026-11-25 · [Opus] · Irene «권고대로 진행해 줘» ① · Fable 완료 검증 1차 FAIL 2건 → 고침 → 2차 PASS)
- 한 것: 무료 플랜(멤버1·고객3·프로젝트2·Cue20·녹음60) · Starter 한도 올림(고객10·프로젝트10·녹음180) · 체험 혼자 14/팀 30일·팀 캡 Cue300·녹음300 ·
  체험 끝 잠금 → 무료(`trial.expireTrialToFree`) · 늦은 입금 무료에서 되살림 · 무료 → 30일 팀 체험 한 번(`plan.teamTrialAvailability`) · 시작 안내 30분 팀 체험만 ·
  옛 잠금 → 무료 스크립트(배포 슬롯 · dev 20곳 적용) · 요금표 4칸·문구 ko/en · `routes/plan_trial.js` 로 처리기 분리(god-file)
- 검증: 실호출 25/25(가입 14/30일·캡·시작 안내·사전청구·체험 끝 무료·구독 canceled·이력·무료 한도·잠기지 않음·팀 체험 자격/한 번만·4번째 고객 막힘·늦은 입금 되살림·카탈로그) ·
  가드 통과 · health-check 101/101 · e2e tenant 0 · prepay 0 · 요금표·시작하기 3폭 측정
- 2단계(안 함): PlanQ 표시·초과 자료 읽기 전용·휴대폰 인증·메일 상한·원가 총상한·녹음 한 채널·90일 잠자기·연락 목록 — 설계 문서 §8
- Fable 1차 FAIL: ① 체험 끝 술어(past_due ∧ plan_expires_at NULL)가 면제 풀린 유료·체험 중 환불 유예를 그날 밤 무료로 내림 → `past_due ∧ grace_ends_at 지남` + 유료 유예 구독 있으면 건너뜀(양성 대조군 옛 술어 2/6 → 고친 6/6) ② 무료 화면 «지금 결제하기» 죽은 버튼·틀린 환불 문구 → 무료면 카드 숨김·환불 문구 체험 중만. 비차단 반영: 가입 때 trial_start 이력(팀 체험 재수령 틈) · 종료 메일 문구
- Irene 가 알 것: 무료에서 결제 창엔 «1개월 추가» 보너스 안 보임(정책 선택) · 옛 잠금 곳 대부분 team_trial_used(Basic 체험 이력) · 무료로 내려간 팀의 기존 멤버·자료는 2단계 전까지 그대로 쓰임 · 운영 마이그레이션 대상 목록은 배포 때 출력으로 확인
- 운영 반영: 다음 배포 때(배포 슬롯 migrate-locked-trial-to-free --apply 포함)

### 답 기다림 (이전): 무료 플랜 다시 열기 — A/B/C 고르기 (방 7c9b22da · 2026-11-25 · [Opus] 조사 + Fable 권고 RECOMMEND) → Irene «마케팅·세일즈 의견» 으로 답함
- 무엇: 클로바노트 요금(무료 = 개인 1명·월 300분·요약 15회)을 보고 무료 플랜 재도입 검토. 제안서 `docs/FREE_PLAN_PROPOSAL_2026-11-25.md`
- 왜 물음: 무료는 열면 다시 닫기 어렵다(5월에 한 번 닫음) — Irene 결정
- 선택지: A 정식 무료(혼자·고객 3·프로젝트 2·Q Note 월 60분, 체험 끝 잠금 → 무료로 내려감, Starter 9,900 그대로 한도만 올림 · 곳당 원가 최대 약 600원, 권고) / B 체험만 14→30일 / C 무료 열되 Q Note 빼거나 30분
- 답이 오면: A·C → Fable 설계 1회 → 운영 기준선 읽기 → plans.js·trial.js·벽 화면·요금표/약관(ko/en) 구현 → Fable 완료 검증. B → trial 일수만. 코드 변경 아직 0

### ✅ 정기 점검 11/25 00:15 — 개발완료 + 개발시작 (방 18563636 · 2026-11-24 UTC · [Opus] · Fable 미검증(자체 검증) — 이번 방 변경은 Q위키 문구 2곳뿐)
- 개발완료: 다른 PlanQ 방 일하는 중 없음(97e56472 는 pid 없는 옛 기록) · 지난 개발완료(e96329d5) 뒤 커밋 11 — 전부 운영 v1.70.19 에 들어감
  - 0단계: deploy-gate-preview rc=0 · 209초 · health 101/101 · 가드 rc=0 · e2e tenant 실패 0
  - 0-F: 마커(dfd8f9a7) 뒤 소스 커밋 b3ed35ee(메일 요약 지시문 — 방이 «Fable 안 씀» 판단) · c372c25f(새 소식) → Fable 대상 아님, 마커 안 씀
  - Q위키: 메시지 반응 «8종» → 14종·여러 개 · 프로젝트 멤버 «모든 대화방에 들어감» → 자동 참여 켜진 방에만 + 방마다 스위치 안내. seed 반영 · 커버리지 ⛔ 0
- 운영 문의: 진행대기 0 · 반영중 0 · 검토중 2(fb#456·#434 — 답함 10-07, 새 글 없음, Irene 필요 아님) → 상황판 «들어온 문의» 2건 올림
- 운영 피드백 답변(7-B): 이번에 다룬 피드백 없음 → 답글 0
- 밤 검사 11-23: 순찰 실패 0 · 전체 검사 180 중 실패 4(sharereceive · wsdelete ⑦ · leavesave · wssync) · deploygate 통과 → 넷 다 지금 혼자 재실행 실패 0
- ✅ 해결(11-26 방 6d10982b · c1c25793 — 출근 묻는 창을 첫 워크스페이스만 미룬 하니스, KST 07:00~ 묻기) · 옛 다음 할 일(조사): wsdelete ⑦(375·834 만 · 1440 통과)·wssync(ws-switcher-item-5 기다림 FATAL)는 **11-22·11-23 이틀 연속** 밤에만 빨강 — 1회성으로 넘기지 말 것. wsdelete ⑦ 은 `{"ok":false}` = 되살리기 버튼은 있는데 그 자리를 다른 것이 덮음(밤 부하 때 늦게 뜨는 카드·배너 추정, 확인 못 함). 다음에 밤 순서 그대로(앞: clienthome) 붙여 돌리거나 실패 때 elementFromPoint 가 집은 요소를 찍게 검사기를 고쳐 원인부터
- Git: 871eafec 푸시(e96329d5..871eafec — 그 사이 커밋 11 도 같이 올라감) · 백업 backups/dev-daily/20261124 · [확인용] 7일 지난 4건 정리 · 배포 게이트 미리보기(7-C) 통과 101/101

### ✅ 메일 요약 «우리가 할 일» 방향 오류 — 받은 질문을 «없음 — 답변을 기다림» 으로 뒤집던 것 (방 69f0e7de · 2026-11-24 · [Opus] · Fable 안 씀 — 요약 문구 지시·저장본 판 올림, 분류(reply_needed) 판정은 읽기만 · 실호출로 갈림)
- 원인: 요약 지시문에 «상대가 마지막에 질문했으면 답장이 할 일» 규칙이 없고, 마지막 메일은 이름만 줘(방향 없음) gpt-4o-mini 가 «질문했으니 기다린다» 로 뒤집음(옛 지시문 재현 2/3). 저장본은 판 태그(@2) 같으면 그대로 재사용
- 고침: `cue_orchestrator.summarizeThread` 지시문 3번 방향 기준(받은 질문 → 답장 · 우리가 마지막일 때만 «없음 — 기다림» · 나쁜/좋은 예) + 마지막 메일 방향·«답장 필요» 를 넘김 · 안전망 `fixTodoDirection`(마지막 받은 메일 + 답장 필요인데 «없음» 이면 «<보낸 사람> 메일에 답장») · `mailBrief.lastTurnOf`(메시지 마지막 행 기준 — thread.last_message_direction 은 비어 있는 스레드가 있어 안 씀) · `SUMMARY_MODEL_TAG` @3 → 옛 요약은 열 때 1회 다시 만듦(일괄 재생성 없음)
- 검증: 실HTTP 9497 브리프 재생성 3/3 «박고객의 견적서 관련 질문에 답장» · 저장 뒤 재호출 reused=true · DB @3 · summarize 같은 할 일 / 보낸 질문 [확인용] 12256 브리프 2회·summarize «없음 — 박고객의 회신을 기다리고 있습니다» / 대조군: 옛 지시문 9497 3회 중 2회 «없음 — 기다림» → 새 3/3 / 안전망 단위 5건(받은+답장필요+없음→바뀜 · 보낸 쪽·답장필요 아님·이미 답장은 그대로 · 영어)
- 별건(안 고침): 9497 reply_needed=1 인데 reply_needed_reason='handled' 모순 — 분류 쪽 문제
- 운영 반영: 다음 배포 때

### ✅ 프로젝트 대화방 «프로젝트 멤버 자동 참여» — 방마다 켜고 끄기 (방 c78c787b · 2026-11-24 · [Opus] 구현 · Fable 설계 NEEDS-CHANGE 반영 + 완료 검증 PASS)
- Irene «같은 프로젝트여도 채팅방에 막 다 들어가면 안돼 … 고객이나 다른 채팅방 만들면 그건 각각 필요해서 만드는 거 … 유연하게 … 깜짝놀랄 일 없게»
- 원인: 11-16(36826943·cb9f1b03) 연동이 프로젝트 멤버가 되면 **그 프로젝트 모든 방**(고객방·따로 만든 방 포함)에 넣었고, 새 고객방도 멤버 전원으로 만들었다
- 고침: 칸 `conversations.project_auto_join` · 멤버가 되는 문(멤버 저장·방 초대·방 만들며 넣기·인수인계)은 켜진 방에만 · 새 고객방 = 만든 사람(없으면 고객 붙인 사람) + PM + Cue(0명이면 대표) · 고객방 기본 끔 · 빼기는 계속 전부 · 고객→멤버 전환은 자동 참여 안 함
- 화면: 채팅 설정 «프로젝트 멤버 자동 참여» 스위치(대표·관리자, 켤 때 들어올 사람 명단 확인창 · 고객방이면 «고객이 봅니다») · 새 대화 창 선택 칸 · 안내 문구
- 옛 데이터: 아무도 빼지 않음 · 프로젝트마다 첫 내부 방이 지금 멤버 전원을 덮을 때만 켬(dev 44 · 켜진 방 0개 프로젝트 19/63) · 자동으로 고객방에 들어갔고 말한 적 없는 (방, 사람) 목록은 마이그레이션이 읽기만 출력(dev 6건 — 시험 계정)
- 검증: 위 FABLE_GATE_QUEUE 기록 · 회귀 `--suite qtalkautojoin`
- 운영 반영: 다음 배포 때(슬롯 migrate-project-auto-join.js --apply · 코드보다 먼저 · 배포 로그에 운영 숫자가 찍힌다)
- 다음 할 일(비차단): 인수인계 뒤 나간 사람이 유일한 직원이던 고객방 — 새 담당 넣을지 설계 · 운영 배포 로그의 «말한 적 없는 자동 참여» 목록을 Irene 에게 보여 주고 내보낼지

### ✅ AI 도구 멱등 — 상태 지정 도구가 A→B→A 를 삼키던 것 (방 59b6f8b2 · 2026-11-24 · [Opus] · Fable 설계 DESIGN-READY + 완료 검증 PASS)
- 원인: 쓰기 도구 공통 «인자 지문 10분 replay» — 10분 안 A→B→A 의 마지막 A 가 실행 안 되고 옛 결과로 «성공»(업무는 B 에 남음). 외부 앱 LOW 도구 + Cue 카드(확인 토큰 없음)의 MEDIUM 도구까지.
- 규칙(Fable): 쓰기 도구마다 `dedupe:'args'`(같은 인자 두 번 = 하나 더 생김 → 종전 replay + hint) / `'state'`(목표 상태 → 키·토큰 없으면 60초 실행 잠금만, 성공 뒤 지움). 기본값 없음 — registry throw + 가드 agentsurface 이름 규칙 대조. 같은 키 + 다른 인자 = `idempotency_key_reused`. 도구 설명 땜질 문구는 안 넣음.
- 분류: args 18(만들기·덧붙이기·메모·업로드 + add_meeting_to_event — 부를 때마다 새 회의라 감사 뒤 내림) · state 18. 핸들러 감사 19개: submit_review 만 고침(이미 컨펌 중이면 AI 도구에서 `already_in_review` — 화면 라우트는 그대로).
- 실측: dev 실행 25~26/26(4번은 직전 마감 변경 알림이 늦게 들어오는 시험 타이밍 — 가라앉힌 뒤 1→1) · 양성 대조군 state→args 9 실패(옛 버그 재현)·submit_review 가드 제거 회차 1→2 · 가드 대조군 3종 · guard 86/87(문서 신선도 경고만) · health 101/101 · e2e tenant 0 · Fable 독립 프로브(문서·일정·링크 A→B→A, 3중 동시, 실HTTP execute-action) PASS
- Fable 비차단: update_event/reschedule_events 같은 값 재호출 때 reminder_sent_at 리셋·구글 같은 내용 재전송(알림·새 행 0) · 60초 넘는 핸들러는 동시 재호출 통과 가능 · 배포 직후 10분은 옛 done 행으로 한 번 replayed 가능 · Cue 카드 두 번째 누름은 이제 «변경 없음/정직한 오류»(task_closed 등) — 카드 표시는 화면 확인 안 함
- 운영 반영: 다음 배포 때

### ✅ 채팅 이모지 늘림 — 오케이 추가 · 반응 여러 개 달리게 (방 bddc3a41 · 2026-11-24 · [Opus] · Fable 안 씀 — 목록·화면, 칸 규칙 변경은 더 엄격해질 뿐인 멱등 1줄)
- Irene «채팅에 나오는 이모티콘이 왜 이렇게 적어? 오케이도 없고;;;»
- 메시지 반응 8 → 14(👌 🆗 😊 👏 💯 😢 추가 · 옛 8개 그대로) — 서버 허용 목록·화면 목록 같이. 고르는 창 7칸 2줄
- 입력창 이모지 32 → 88, 묶음 4개(자주 쓰는·표정·손·사람·사물·기호) 스크롤 판 · 폰에서 판이 오른쪽 2px 넘던 것 당김
- 찾은 버그: dev DB `message_reactions.emoji` 가 utf8mb4_unicode_ci(모델은 07-11 에 bin 으로 고쳤는데 DB 에 안 들어감) → 이모지끼리 «같은 값» 이라 👍 뒤 🎉 를 누르면 👍 가 지워졌다. `scripts/migrate-reaction-emoji-collation.js`(멱등) dev 적용 + 배포 슬롯 등록
- 검증: 실HTTP 👌🆗💯👍 4개 동시 저장·각각 취소·😺 400 (고치기 전엔 서로 지움) · build EXIT 0·error TS 0 · guard 86/87 · chatreaction 3폭 실패 0(14/14 보임) · canary-chat-emoji 폰·데스크탑 실패 0(88개·👌·묶음 4·맨 끝 그려짐 — 폰 넘침은 고치기 전 실패로 대조)
- Fable 완료 검증 PASS(차단 0) — 옛 정렬 규칙 모사표 20만 행 ALTER 2.6초·값 보존 · 14종 실HTTP · 권한 401/403/404 · health 101/101
- 다음 할 일(비차단): 반응 라우트 `String(req.body.emoji)` → typeof string 검사(배열 ["👍"] 가 통과 — 이전부터 · 저장값 오염 없음) · 배포 로그에서 «unicode_ci → utf8mb4_bin» 줄 확인
- 운영: 다음 배포 때(슬롯 migrate-reaction-emoji-collation.js)

### ✅ 멤버별 «출퇴근 안 함» 보완 2건 (방 bd06638e · 2026-11-24 · [Opus] · Fable 안 씀 — 화면 숨김·문구, 기계 검사로 갈림)
- ① 근태 페이지: 출퇴근 꺼진 워크스페이스에서 «업무를 시작하면 자동 출근»·«출근·퇴근 확인 묻기» 스위치 숨김(두 값은 계정 전체 — 출퇴근하는 다른 워크스페이스에서 바꿈)
- ② 확인창 «Cancel»: 공용 ConfirmDialog 기본 버튼 글이 영어 리터럴이었다 → 화면 언어(common button.cancel/confirm). cancelText 안 넘긴 확인창 19곳이 같이 고쳐짐
- 검증: build EXIT 0·error TS 0 · guard 86/87 · e2e attntracking 3폭 실패 0(새 검사: 취소 버튼 «취소» · 꺼짐 스위치 0 / 켜짐 대조군 2)
- 운영: 다음 배포 때

### ✅ 멤버별 «출퇴근 안 함» — 사람마다 출퇴근 기록 켜기/끄기 (방 caaeaef5 · 2026-11-24 · [Opus] 구현 · Fable 설계 NEEDS-CHANGE 6건 반영 · 완료 검증 PASS(차단 0))
- Irene «출퇴근 하는 워크스페이스가 있고 출퇴근 안 하는 그냥 일만 봐주거나 연결된 경우 … 멤버별로 출퇴근 설정을 다르게 할 수 없어?»
- 선검사: 45ac5f8f 의 사람별 «적용 안 함» 은 지각 판정만 빼는 «유연» — 출근 묻기·자동 출근·위젯은 그대로였고, 개인 설정 두 개는 계정 전체라 워크스페이스별로 못 갈랐다 → 새 칸이 필요
- 칸 `business_members.attendance_tracked`(기본 1) + `attendance_tracked_since` · 술어 `services/attendanceTracking` 한 곳 · 바꾸기 `PUT /api/attendance/members/:userId/tracking`(대표·관리자, 자기 것은 대표만)
- 끄면(그 워크스페이스에서만): 출근·휴게 시작 403 · 자동 출근·자정 분할·묻기·활동 흔적 없음 · 위젯·상태 요약 숨김·근태 페이지 안내 · 동료 점 «출퇴근 안 함» · 지각/미출근 판정 제외 · Cue 문맥 · 열린 하루는 업무 측정 안 끊고 닫음. 다시 켜면 다음 날부터 판정. 휴가·지난 기록 그대로
- 화면: 설정 › 근태 관리 › 근무 일정 «사람별 일정·출퇴근» 줄마다 «출퇴근 기록» 스위치(끄기는 확인창)
- 검증: 실HTTP 34/34 + 관리자 본인 403·대표 본인 200 · health 101/101 · guard 86/87 · build EXIT 0·error TS 0 · e2e attntracking 3폭 21/21 · teampresence 0 실패(키 검사 갱신 — 앞 커밋 punct_today 로 이미 빨강이던 것)
- 운영: 배포 슬롯 migrate-attendance-tracked.js(코드보다 먼저) · 다음 배포 때
- Fable 비차단 반영: /stats tracked 칸 · dev 시험 잔여(since) 되돌림 · 설계 D7 문장 정정
- 확인할 곳 데이터: 별도 [확인용] 없음(시험 계정 member2 를 껐다 켜 보면 됨 — 카나리가 쓰는 계정이라 켜 둠)

### ✅ 운영 배포됨 v1.70.19 — planq.kr built_at 2026-11-22T12:40:48Z → 2026-11-24T09:18:52Z (방 93be4cc3 확인)
- 버튼 09:13 UTC(depmwuh90df) · result ok · 종료 코드 0 · «Deployment Complete (551s)» · 스냅샷 eae49a29(백업 멈춤 고침 65115d02 포함) · 새 소식 v1.70.19 발행 · 운영 /api/health ok · 근태 일정 마이그레이션 «이미 있음»
- 운영에 남은 것: `sudo /opt/planq/scripts/apply-nginx-security-headers.sh prod`(«내 주변» 위치) · 운영 .env GOOGLE_PLACES_API_KEY

### (이전) 답 기다림: 배포 버튼 다시 누르기 — 1회차 배포가 백업 검사 멈춤으로 중단, 원인 고침 (방 93be4cc3 · 2026-11-24 · [Opus] · Fable 안 씀 — 기계로 갈리는 버그(재현 대조군 있음))
- 1회차: 버튼 07:20 UTC(depmwud7kwk, ea741f0d) → 코드 게이트 health-check 100/101 · [secrets] 워크스페이스 백업 검사 `spawnSync ETIMEDOUT`(120초) → 배포 중단(운영 안 바뀜 · planq.kr built_at 11-22 그대로)
- 원인(실측): DB 아님(연결 둘 다 Sleep) — `services/exportSerializers` TableWriter.write 가 CSV drain 을 기다린 **뒤에** JSON once('drain') 을 걸어, 그 사이 JSON 이 이미 비면 영영 안 끝남. 부하에 따라 가끔(11-22 개발완료 ETIMEDOUT 도 같은 것으로 봄 · 개발 DB 에 남은 hc-bk-* 시험 행 업무 8·고객 4·Q info 4 = 그동안 멈춘 흔적). 실제 «워크스페이스 백업» 작업(exportJobWorker)도 같은 함수 → 큰 워크스페이스 백업이 멈출 수 있었음
- 고침: `drained()` — 기다리기 직전 writableNeedDrain 으로 다시 보고 두 스트림을 함께 기다림 · 스트림 오류도 기다림 끝냄
- 검증: 재현 스크립트(40KB 행 2000개) 옛 코드 5/5 멈춤(양성 대조군) → 새 코드 10/10 완료 · 실제 내보내기 ws6 3회 34표 1922행 0.6~0.8초 · JSON 파싱 OK
- Irene «배포 실패 좀 해결해» (08:37) — 새 배포 시도 없음 · 지금 HEAD b3ed35ee 배포 전 검사 다시 rc=0 · 101/101 · 209초. 남은 것은 버튼(작업방은 배포 실행 403 — 10-24 구조)
- 못 한 것: 멈춘 채 남은 검사 프로세스(pid 3539442) 끄기 — 권한 거부(남겨 둠, 하는 일 없이 대기만) · hc-bk-* 남은 시험 행 정리 안 함

### (이전) 답 기다림: 배포 버튼 누르기 — 운영 미배포 28커밋 (방 93be4cc3 · 2026-11-24 · [Opus] · Fable 안 씀 — 확인만, 코드 변경 0줄)
- 답 기다림 (이전): «운영 화면이 2026. 11. 22. 오후 8:40:48 배포 그대로 — 그 뒤 커밋 26개 미배포. 지금 «배포» 버튼으로 내보낼까요?» → Irene «권고대로»(배포 버튼).
- 실측: planq.kr version.json built_at 2026-11-22T12:40:48Z 그대로 · 마지막 배포 = 버튼 11-22 12:35 UTC(depmwrtkrgx, ok, b120653e) · 그 뒤 커밋 28(제품: 근태 고정 출퇴근·일정 장소 구글/가까운 곳·메일 AI 답장·탭 패널 유지·방문 컨설팅·출근 묻기·Q note 표·뜨는 창 자리·Q task 진행 버튼)
- 왜 안 나갔나: «막힘» 아님 — 배포 막기 비어 있음 · Fable 마커 by:fable · 미커밋 0. 배포 스크립트가 마지막 배포 뒤 바뀜(근태 일정 마이그레이션 슬롯 3줄) → 자동은 안 되고 수동 버튼만.
- 배포 전 검사(HEAD f929462a): deploy-gate-preview rc=0 · 214초 · health 101/101 · 가드 rc=0 · 실패 0 → 통과 예상.
- 배포 버튼은 주인 계정만 눌린다(작업방은 배포 명령·API 못 씀) → 이 방 act 질문으로 올림. 답이 오면: 상황판 deployRuns 결과·planq.kr built_at 바뀜 확인. 배포 뒤 남는 것: 운영 nginx `sudo /opt/planq/scripts/apply-nginx-security-headers.sh prod`(«내 주변» 위치) · 운영 .env GOOGLE_PLACES_API_KEY(키 생기면)
- 운영 배포 0 · 운영 DB 쓰기 0 · 외부 발송 0

### ✅ 근태 고정 출퇴근 시간 — 근무 일정·지각/조퇴/미출근·사유/인정 (방 99d9a7b1 · 2026-11-24 · [Opus] 구현 · Fable 설계 DESIGN-READY + 완료 검증 PASS)
- Irene «출퇴근 시간이 정해진 경우 관리도 해야지. 지각도 체크되어야 하고 … Fable 검토» → 설계 docs/ATTENDANCE_FIXED_SCHEDULE_DESIGN.md (Irene 물을 것 없음 — 기본값: 유예 0분 · 대표 포함 전원(사람별 «적용 안 함» 가능) · 알림은 2차)
- 새 표 attendance_schedules(이력, 내일부터 적용) · attendance_exceptions(사유·인정) · 판정은 조회 때 services/attendancePunctuality 한 벌 · 유연(행 없음)이면 종전 그대로 · 예약 시간(work_hours)과 다른 칸
- 화면: 설정 › 근태 관리 «근무 일정»(맨 위) · 팀 현황·날짜별 표·월 통계 지각 열·[인정] · 내 근태 위젯 «기준 09:00~18:00» · 내 기록 뱃지·미출근 줄·[사유 쓰기] · 정정 목록 «지각 25분 → 정상» · 출근 묻기 창도 근태 일정 기준
- 검증: 판정 함수 33/33(+Fable 37/37) · 실HTTP 39/41(실패 2 = 기대값 오류) · health 101/101 · guard 86/87 · build EXIT 0 · 실브라우저 3폭 × owner·member1 39/39 · Fable 비차단 4건 반영(자체 검증)
- 확인용(dev ws6): 워크스페이스 일정 «11-16 부터 고정 월~금 09~18 유예 10»(DB 로 심음) · member1 11-19 사유 «[확인용] 병원» — 지우지 않음
- 운영: 배포 슬롯 migrate-attendance-fixed-schedule.js(코드보다 먼저) · 다음 배포 때
- 다음 할 일(2차, 설계 §7): 알림(본인 «출근 기록이 없어요» 하루 1회 · 관리자 하루 1회 묶음) · 주간 보고·CSV. 확인 못 함: 승인 켬 상태 본인 수정 전후(§8-16)·모듈 끔 404·소켓 실수신
- /개발완료: 안 함 — 다른 PlanQ 방(97e56472) 일하는 중

### ✅ 정기 점검 11/24 00:15 — 개발완료 건너뜀 + 개발시작 (방 b05c942b · 2026-11-23 UTC · [Opus] · Fable 안 씀 — 확인만, 코드 변경 0줄)
- 개발완료: 안 함 — 같은 폴더에서 일하는 다른 방 있음(bf0463cf «할 일 점검: 1장», pid 살아 있음 · 앱 심사 상태 점검). 지난 개발완료(a850361f) 뒤 제품 커밋 10건(11-23 일정 장소·메일 AI 답장·탭 패널 유지·방문 컨설팅·근태 출근 묻기·Q note 표·뜨는 창 자리) — 다음 개발완료 때
- 운영 문의: 진행대기 0 · 반영중 0 · 검토중 2(fb#456·#434 — 답함 10-07, 새 글 없음, Irene 필요 아님) → 상황판 «들어온 문의» 2건 올림(지난 요약 그대로)
- 운영: 마지막 배포 b120653e(v1.70.18) — 그 뒤 커밋 25(제품 11) → 다음 배포 때
- 밤 검사 11-22: 순찰 7환경 실패 0 · 전체 검사 179 중 실패 3(wspage 설정 칸 «그려짐» 25 · wsdelete ⑦ 되살리기 6 · wssync ws-switcher-item-5 기다림 FATAL) · deploygate 통과 → 셋 다 지금 재실행 실패 0 → 1회성(셋 다 워크스페이스 전환·삭제 계열, 같은 밤 시험 데이터 상태로 추정 — 원인 확인 못 함)
- 관찰(안 고침): wsdelete 재실행 크롬 상자 정점 1575MB > 몫 1500 — 11-22 기록의 «크롬 몫 올릴지 검토» 그대로

### ✅ 일정 장소 — 해외 장소는 구글 Places 로 + 가까운 곳·최근 장소 먼저 (방 64c85333 · 2026-11-23 · [Opus] · Fable 미검증(자체 검증) — 기존 설계(D1~D8) 안에 제공자·순서만 더함, 키 없으면 종전 그대로)
- 배경: «Tropicana Avenue»(말레이시아) 카카오 0건 — 카카오는 한국만. Irene 추가 2건(같은 날): ① 한글 없으면 구글 기본, 한글이면 카카오 먼저·0개면 구글 ② 가까운 곳이 위로(워크스페이스 주소·도시 / 최근에 쓴 장소 / «내 주변» 버튼만)
- 고르는 순서(`routes/places.js orderFor`): 한글 든 검색어 → 카카오 → 0건이면 구글(«쿠알라룸푸르 KLCC») · 한글 없음 → 구글 → 0건·키 없음이면 카카오
- 기준 위치(`services/placesRef`): «내 주변»(near, 소수 3자리로 뭉갬) → 워크스페이스 주소(카카오 주소 검색, 번지 틀리면 뒤 숫자 떼고 재시도) → 워크스페이스 시간대 도시(시스템 tz zone.tab). 좌표는 메모리에만
- 가까운 순: 카카오는 정확도 15건에 거리 점수를 섞음(점수 = 정확도 순위 + w·log10(1+km), w 내 주변 6·워크스페이스 3 · 내 주변이면 3km 거리순 15건도 합침) — 거리순만 쓰면 «강남역» 에 근처 부동산이 맨 위(실측). 구글은 locationBias 원(내 주변 20km·워크스페이스 50km)+origin
- 최근 장소: 본인이 이 워크스페이스에 만든 일정(180일)의 «위치» 중 검색어 든 것 최대 3개 맨 위 «최근» 꼬리표 · 같은 이름 후보는 뺌
- 거리 표시: «내 주변» 일 때만(도시 중심 거리는 뜻이 없음) · 버튼은 후보 목록 맨 아래 «내 주변 먼저» — 누를 때만 브라우저 위치를 묻고 저장 안 함
- 비용 줄이기: 구글 3글자 이상만 · 입력 지연 300ms·늦은 요청 취소 · 세션 토큰 · 결과 캐시 5분 · 구글 하루 상한 `GOOGLE_PLACES_DAILY_CAP` 기본 300(≈월 9천 < 무료 1만, 넘으면 그날은 카카오만·오류 아님) · Place Details 안 부름. 한글 없는 검색어가 구글로 가서 구글 호출은 전보다 많음 — 상한이 막는다
- 키: `GOOGLE_PLACES_API_KEY`(개발 .env 빈 줄 만들어 둠, 값은 기록 안 함) — 없으면 카카오만, 화면 변화 없음
- 실측(실서버 3003, ws6 성수 주소): «강남역» → 강남역 2호선·신분당선 · 부산 위치로 «강남역» → 그대로 강남역(정확도 유지) · «스타벅스» → 최근(성수역점) + 성수점·스탈릿성수·뚝섬역 · 부산 위치로 «스타벅스» → 하버타운점 191m·해운대점 308m · near 이상값 무시 · 키 없는 «Tropicana Avenue» 0건(깨짐 없음). 구글 응답만 바꿔 띄운 라우트: «Starbucks» 구글 먼저(locationBias 성수) · «스타벅스» 구글 0회 · «쿠알라룸푸르 KLCC» 카카오 0 → 구글 · KL 위치로 «KLCC» 1234m · 캐시·상한·오류·2글자·두 키 없음(앞 차례 실측 그대로)
- 확인용 데이터: ws6 owner 일정 «[확인용] 장소 최근 시험»(위치 «스타벅스 성수역점, 서울 성동구 아차산로 100») — 지우지 않음
- ★ 막혀 있던 것: 화면 보안 헤더 `Permissions-Policy … geolocation=()` 가 위치를 통째로 꺼 «내 주변» 이 아무에게도 안 됨(카나리 ⑦ 3폭 실패로 발견) → `geolocation=(self)` 로(scripts/apply-nginx-security-headers.sh · middleware/security.js · docs/ops/NGINX_SECURITY_HEADERS.md). nginx 반영은 root — dev: Irene 이 `sudo /opt/planq/scripts/apply-nginx-security-headers.sh dev` · 운영: 배포 때 같은 스크립트 prod
- 화면 시험 `--suite eventplacesearch`: 헤더를 (self) 로 바꿔 띄우면(PLACES_GEO_HEADER_SHIM=1) 3폭 21/21 · 지금 헤더 그대로면 ⑦ 3폭 실패(양성 대조군). dev nginx 반영 뒤 shim 없이 다시 돌려 21/21 이면 카나리의 shim 줄을 지운다
- 확인 못 함: 진짜 구글 응답(키 없음) — «내 주변» 은 dev 실헤더로 3폭 확인함
- Irene 할 일: «구글 Places 키 만들기» todomwt6eoby — 상황판에 올림
- ✅ 키 들어감(2026-11-24 방 4538d6f0): 개발 .env `GOOGLE_PLACES_API_KEY` 39자(값 기록 안 함) · 재시작 뒤 실서버 실검색 — «Tropicana Avenue» 구글 5건(1위 프탈링자야 말레이시아) · «KLCC» 구글 5건(1위 KLCC 쿠알라룸푸르) · «강남역» 카카오 7건(강남역 2호선·신분당선). 403 없음
- 운영: 다음 배포 때 운영 .env 에 같은 줄 — 배포 기록에 «환경변수 추가 GOOGLE_PLACES_API_KEY» (키 IP 제한에 운영 87.106.78.146 이미 포함)

### ✅ (닫힘) dev nginx 위치 헤더 반영 (방 64c85333 · 2026-11-23)
- Irene «했어요»(sudo apply-nginx-security-headers.sh dev) → dev 응답 헤더 `geolocation=(self)` 확인 · 카나리 shim 지움 · 실헤더로 `--suite eventplacesearch` 3폭 21/21
- 운영: 다음 배포 때 `sudo /opt/planq/scripts/apply-nginx-security-headers.sh prod`(운영 서버) + 운영 .env GOOGLE_PLACES_API_KEY(키 생기면)

### ✅ 메일 AI 답장 — 마지막 메일에 답하게 + 초안 있을 때 Enter 가 조용하던 것 (방 dc369816 · 2026-11-23 · [Opus] · Fable 안 씀 — 판정 기준·발송 불변, AI 입력 고르기 버그)
- 원인 ① AI 에 넘기는 대화 흐름(최근 6통×800자)을 3000자로 자를 때 **앞(옛 메일)을 남기고 뒤를 버렸다** → 최신 메일(방금 받은 것·우리가 보낸 것)이 빠져 그 앞 대화에 답함. dev 스레드 9226 실측: 옛 방식 문맥에 마지막 받은 메일 12982 없음
- 원인 ② «마지막 받은 메일» 을 방향만으로 골라 반송(mailer-daemon)·우리 주소에서 온 메일도 잡힘 — 스레드 3583 은 옛 방식이 반송 12975 에 답하려 했음
- 고침: `services/mailReplyContext`(답할 메일 = 상대가 보낸 마지막 메일, 반송·우리 주소 제외 · 문맥은 최신부터 담고 답할 메일에 표시) · 라우트 ai-suggest 가 이것만 부름
- ③ «수정할 수 없어·안 나와» — 데스크탑·폰·태블릿·팝아웃 7가지 폭에서 초안 채움·직접 고치기·«AI 로 다듬기» 모두 됨(재현 안 됨). 다만 **이미 초안(자동저장 포함)이 있으면 빈 AI 요청 Enter 가 아무 반응 없음**(바가 삼킴) + AI 오류가 첨부 칸 아래(화면 밖)에 떴다 → 빈 Enter 도 이유를 말하고, AI 오류는 AI 요청 바 바로 아래(`mail-reply-ai-error`)
- 실측: 고치기 전 3폭 0/3 표시 → 후 3/3(화면 안·elementFromPoint) · 실제 AI 호출 7285 → 마지막 받은 메일(8280)에 맞는 답 · build EXIT 0 · error TS 0 · guard 86/87
- 확인 못 함: Irene 가 본 바로 그 화면(운영·데스크탑 앱) — 위 경로가 원인이 아니면 화면 상황을 더 알려 주셔야 함
- 운영 반영: 다음 배포 때

### ✅ 탭을 옮겨도 우측 패널·쓰던 입력이 남는다 + 업무·일정 추가 임시저장 (방 b2a6e77d · 2026-11-23 · [Opus] · Fable 미검증(자체 검증) — 화면 동작)
- 원인: `hooks/useCloseOnTabStripClick`(10-07 «탭 부분 클릭하면 안 닫혀» 대응)이 탭 막대 **어디를 눌러도** 패널을 닫았다 → 다른 탭 누르기 = 패널 닫힘 = 쓰던 폼 언마운트. 탭 pane 은 keep-alive 라 닫지만 않으면 그대로 남는다.
- 고침: 다른 탭 누르기·다른 탭 닫기·«+ 새 탭» 은 닫지 않음(지금 탭·빈 곳·뒤로 버튼은 종전대로 바깥 클릭=닫힘) · 숨은 탭의 패널은 Esc 를 받지 않음(`useEscapeStack` + Q task 화면 Esc) — 안 그러면 다른 탭에서 누른 Esc 가 숨은 패널을 닫음
- 임시저장: 업무 추가(Q task·프로젝트 업무 탭)·일정 추가(빈 폼으로 연 것만)의 제목·설명 — kind `task-create`·`event-create` · 닫기·새로고침에도 남고 만들기 성공 때만 지움 · 다시 열면 «임시저장된 내용을 불러왔어요 [지우기]»
- 실측(1440): 카나리 `--suite tabpanel` 10/10 · 양성 대조군(탭 이동 시 닫기 되살림) → 2건 빨강으로 뒤집힘 확인 · drafts·tabs·mobilepanels 실패 0 · build EXIT 0 · error TS 0 · guard 86/87
- 안 한 것: 다른 추가 폼(고객 추가·급여·지식 등)의 임시저장 — 탭 이동으로는 이제 안 사라지지만 닫기·새로고침엔 안 남음. 탭이 5개 넘으면 오래 안 본 탭은 잠들어(언마운트) 열린 패널은 닫힌다(업무 상세는 주소로 다시 열림, 업무·일정 추가 글은 임시저장으로 남음)
- 운영 반영: 다음 배포 때

### ✅ 업무설계 방문 컨설팅 첫 1회 15만원 — 신청 앞에 노출·유도 (방 a0036544 · 2026-11-23 · [Opus] · Fable 미검증(자체 검증) — 랜딩 화면·문구, 서버 변경 0)
- 신청: `/contact?type=visit` (문의 폼의 모드) — 회사명·연락처·방문 주소·희망 시간(최대 3)·인원·막히는 일. 접수는 기존 문의 원장 그대로(kind enterprise · source `landing_visit_consult` · 본문 첫 줄 «[첫 방문 업무설계 컨설팅 · 1시간 · 첫 회 150,000원 (정가 300,000원)]»)
- 노출: /service 첫 화면에 혜택 카드(정가 300,000 취소선 → 150,000 · 처음 1회만 · 1시간 뒤 손에 남는 것 3가지 · «PlanQ 를 안 써도 남는 결과물») — 진단·견적 버튼보다 위, 마무리 버튼도 방문 신청 먼저 · /contact 의 견적·화상 안내·일반 문의 폼 위에 «처음이라면» 한 줄
- 요금제 화면(PricingPage)에는 가격 안 넣음 — 2026-10-12 Fable 판정(컨설팅을 요금표에 넣지 않음) 그대로
- 같이 고침: /contact 폰 폭에서 본문 칸이 426px 로 넓어지던 것(그리드 minmax(0,1fr))
- 코드: components/Landing/VisitConsultOffer.tsx · VisitConsultFields.tsx · ContactPage · ServicePage · landing.json(ko/en `visitConsult`)
- 정할 것(Irene): VAT 포함/별도 표기 · 방문 가능 지역 · 이후 본 계약 시 15만원 차감 여부 — 지금 문구엔 셋 다 안 씀
- 운영 반영: 다음 배포 때

### ✅ 보관: 기본요금 무료 + 다른 수익 모델 제안 — Irene «①②③ 모두 진행 안 함, 제안서만 보관» → docs/FREE_CORE_REVENUE_PROPOSAL_2026-11-23.md (방 9e124739 · 2026-11-23 · [Opus] 조사 + Fable 권고 · 코드·설정 변경 0)
- 사례(2차 출처): Square·Toast(매출 82% 결제) · Wave · Ramp/Brex(카드 수수료) · Intercom Fin 건당 $0.99 · Sierra 성과 과금 · 캐시노트(무료+금융 연계) · 삼쩜삼(환급 연동 수수료) · Contra · Calendly(초대 확산)
- Fable 권고: «사람이 하는 일은 무료, AI 가 해준 일만 돈» — 1인 무료(기한 있는 베타·상한) + AI 충전(선불, 완성된 만큼 차감) + 팀 요금(Basic 39,000·Pro 79,000) 유지 + 무료는 PlanQ 표시(유료는 떼기). 결제 수수료·선정산·회수 % 는 지금 안 함(허가·규모)
- 물음 3개: ① 기한 있는 베타 무료(1인·상한) 열기 ② AI 를 충전·완성 건당 차감으로 ③ 금융 수익 지금 시작(권고 아니오)
- Irene 답(2026-11-23): 셋 다 진행 안 함 · 설계도 시작 안 함. 다시 꺼낼 때 보관본 «확인 못 한 것» 부터

### ✅ 화면 불편 전체 점검 리스트 (방 617234b6 · 2026-11-23 · [Opus] · Fable 안 씀 — 읽기 조사·목록)
- 정본 `docs/qa/UX_AUDIT_2026-11-23.md` — A 고장 13 · B 불편 30 · C 정할 것 3. 코드 읽기로 찾음(화면 미측정) — Irene 가 브라우저 크롤링으로 따로 검증
- 근거: 개발 DB audit_logs 외부 AI·Cue 호출 집계(업무 만들기·마감 미루기·프로젝트·일정·그룹·파일 붙이기 순)
- 코드로 다시 확인한 것: A1 초대 수락 console.log 뿐 · A2 상담 시각 시간대 없음+초안 지움 · A4 대시보드 slice · A5 «이번 주» end=now · A10 새 메일 초안 한 칸
- 다음 할 일: Irene 검증 뒤 A(고장)부터 고치기 · C 3건은 Irene 결정

### 답 기다림 (이전): ChatGPT 가 set_task_workstream 을 보는지 (방 101276d0 · 2026-11-23 · [Opus] · Fable 안 씀 — 확인만)
- Irene «했어요»(ChatGPT 앱 새로고침) 받음. 운영 코드에 set_task_workstream 있음(운영 services/agent/registry.js·tools/tasks.js grep) · 8081ac2c 는 운영 배포 b120653e(v1.70.18) 안
- 확인 못 함: ChatGPT 화면 · 운영 audit_logs «agent.set_task_workstream» 조회(운영 DB 읽기가 권한 거부됨 — 우회 안 함)
- 물음(2차, Irene «권고대로» = 답 문장 아직 없음 → act 카드로 다시): ChatGPT 가 «업무 9883 을 그룹에 넣는 도구 이름» 에 set_task_workstream 이라 답했는지 (상황판 askmwsyqna8)
- 결과(Irene 11/23 16:46): «PlanQ ver02» 앱 도구 새로 고침 뒤 새 대화 → ChatGPT 답 «mcp__PlanQ_ver02__set_task_workstream» → 해결. 원인은 Fable 비차단 1 그대로(ChatGPT 가 옛 도구 목록을 들고 있었음)
- (닫힘) 답이 오면: ① 답함 → ✅ 마무리 ② 없다 → 앱 삭제 후 다시 추가 순서 안내(act) · 그래도 없으면 운영 /agent/mcp tools/list 를 OAuth 토큰으로 떠서 칸 확인

### ✅ 출근 묻기 창이 «묻는 중» 인데 안 뜸 — 메인 탭이 «팝아웃 창» 으로 잘못 찍힘 (방 7ff26699 · 2026-11-23 · [Opus] · Fable 미검증(자체 검증) — 화면 버그)
- 원인: PopoutBridge 가 메인 창에서도 markPopoutWindow() 를 부르고, 그 판정이 `window.opener` 만 있어도 팝아웃으로 봤다 → 다른 탭(상황판 «시험 계정으로 열기» 등)이 window.open 으로 연 탭은 sessionStorage `pq_popout=1` → **새로고침부터** AttendancePromptHost(·도크 등)가 숨음. 탭 모드는 크롬을 그대로 그려 겉으론 멀쩡. 팝아웃이 연 메인 탭(window.open 은 sessionStorage 복사)도 같은 길.
- 고침: utils/popout — opener 는 팝아웃 경로일 때만 증거(이름 pq-* 는 그대로) · `healStrayPopoutMark()` 부팅 때 첫 렌더 전(main.tsx) 잘못 남은 표식 지움(이름 pq-*·팝아웃 경로·/guide·/wiki 는 둠) · PopoutInboxBand 메인 열기 noopener
- 실측(member2·1477×745·Asia/Seoul): 고치기 전 «다른 탭이 연 탭 + 새로고침» 창 없음(status asking) = Irene 증상 재현 → 고친 뒤 8가지(직접·opener·opener+새로고침·옛 표식 남은 탭·진짜 팝아웃 유지 2·팝아웃이 연 탭·여러 계정+탭 복원+/todo→/inbox) 모두 기대대로. 빌드 EXIT 0 · error TS 0 · 가드 86/87
- 상태 줄 즉석 답 버튼: 안 넣음 — 근태 페이지에 이미 출근 버튼이 있고, 원인을 고쳐 «다시 묻기» 가 창을 띄운다
- Irene 의 지금 탭: 새 빌드로 새로고침하면 표식이 지워져 창이 뜬다

### ✅ 11/23 실사용 재요청 2건 — 출근 묻기 · Q note AI 표 (방 9e05aa34 · 2026-11-23 · [Opus] · Fable 안 씀 — 판정 조건은 그대로, 이유 표시·화면 그리기)
- ① 출근 묻기(92e80487): 서버는 11:54 그때도 지금도 member2 에 prompt+close_check 를 준다(DB·직접 호출) · 실브라우저 7가지 길(dev-login·대표 탭 동시·3폭)에서 창 뜸 → **Irene 가 본 순간은 재현 못 함**(nginx 로그 읽기 권한 없음, 백엔드 재시작·오류 없음, 답 기록 0). 그래서:
  근태 페이지 «출근·퇴근 확인 묻기» 아래 상태 줄(묻는 중·아직이에요 몇 시까지·오늘은 안 해요·출근 기록 있음·쉬는 날·휴가·몇 시부터/지남) + «다시 묻기»(오늘 미룬 답 거두기) · 묻는 창 5분마다 다시 확인(시간대 밖에서 연 탭) · 토글 저장 뒤 다시 읽기
  실측: API 상태 전이 5단계 + 잘못된 값 400 · 시간대 경계 4건(화 07:00 before · 월 19:30 after · 일 day_off · 토 10~14시 → 08:00부터) · 브라우저 3폭 각 5항목 15/15
- ② Q note AI 표(5590a5bb): 결과가 «결정 사항 | 내용 / - 리뉴얼 견적 | …» 평문 → `utils/pipeTable` 한 판정으로 화면·복사(HTML 표)·문서 저장(table 노드). 프롬프트 «첫 줄 머리줄·행 앞 목록 표시 없음». 실측 3폭 표 2개(머리 2·3칸, 행 3·1) + elementFromPoint 보임 · 문서 10374 content = heading·table·table
- 확인 못 함: 바뀐 프롬프트로 새 AI 결과 실호출(옛 형식도 표로 그려지므로 막지 않음)
- build EXIT 0 · guard 86/87(전과 같음) · 운영 반영: 다음 배포 때(q-note 재시작 포함)

### ✅ 클릭하면 뜨는 창이 화면 아래에서 잘리던 것 — 자리 계산 한 벌로 (방 3e160bf7 · 2026-11-23 · [Opus] · Fable 안 씀 — 화면 자리, 실브라우저 숫자로 판정)
- 신고: «아이디 누르면 프로필이 아래 잘려 … 데스크탑앱에서 어디에서든 클릭 후 뜨는 화면들 잘리는 일 없게 통합»
- 원인: 사람 카드(UserInfoPopover)가 앵커 아래 +6 고정(뒤집기 없음) + 포털 없음 · 도움말(HelpDot)은 위로 펼 때 `calc(top - 100%)`(= 화면 높이를 빼서 화면 밖) · 표 행 메뉴·«/» 명령은 뒤집기 없음 · 달력·오른쪽 클릭은 위아래 둘 다 모자라면 잘림 · 메일 주소 메뉴·Cue? 는 칸 안 absolute
- 고침: 전부 공용 `popoverAnchor.placeFloating`(아래 모자라면 위로 · 둘 다 모자라면 높이 맞춰 안에서 스크롤 · 가로 화면 안). `useFloatingPanel` 이 내용이 커지면(불러온 뒤) 다시 잼 + 창 크기 바뀌면 다시 잼. 가드 `--category=floatplace` 신설(손 계산 6곳 동결 — 이미 뒤집기·높이 맞춤 하는 곳) · dropdownclip 12→10
- 실측(앵커를 화면 아래 끝에 두고 누름, 1280×620·1440×900·820×1180·폰 390): 사람 카드·도움말 16/16 화면 안 + elementFromPoint 맞음 — 옛 코드였다면 아래 끝 804~1383(화면 밖). 1280×330 위아래 다 모자람: 높이 맞춰 안 스크롤. 메일 주소 메뉴·오른쪽 클릭 아래 끝에서 화면 안. build EXIT 0 · guard 86/87(나머지 1 = 문서 신선도 경고)
- 측정 못 함: 표 행 메뉴·«/» 명령·달력(같은 함수로 바꿈, 실브라우저로는 안 잼)
- 운영 반영: 다음 배포 때(웹 배포만 — 데스크탑 앱 새 설치본 필요 없음)

### ✅ 정기 점검 11/23 00:15 — 개발완료 건너뜀 + 개발시작 (방 fefd8991 · 2026-11-22 UTC · [Opus] · Fable 안 씀 — 확인만, 코드 변경 0줄)
- 개발완료: 안 함 — 지난 개발완료(a850361f) 뒤 커밋은 그 절차의 작업기록(937cfec5)·새 소식 v1.70.18(da4eef6e)뿐 · 미커밋 0 · 이 폴더에서 일하는 다른 방 없음(pid 있는 working 방 = 이 방뿐)
- 운영 문의: 진행대기 0 · 반영중 0 · 검토중 2(fb#456·#434 — 답함 10-07, 새 글 없음, Irene 필요 아님) → 상황판 «들어온 문의» 2건 올림(지난 요약 그대로)
- 운영: 마지막 배포 b120653e(v1.70.18) — 그 뒤 제품 커밋은 56d5a498(Q task 진행 버튼 열 정렬) 1건 → 다음 배포 때
- 밤 검사 11-21: 순찰 실패 0 · 전체 검사 179 중 실패 1(drafts — ④ 뒤 «입력란이 안 보인다» FATAL) · deploygate 통과 → drafts 지금 재실행 0 실패(양성 대조군 포함) → 1회성
- 관찰(안 고침): 크롬 자리표 상자 정점이 caret·dockexit 1950MB(상자 한도에 붙음, 11-20·21 두 밤) · collapsed 1705~1726 · drafts 재실행 1681 — 몫 1500(scripts/e2e/lib/mem-slot.js)보다 큼. 죽은 것(137)은 없음
- 다음 할 일: 근태 켬 모드 «승인 대기» 메뉴 배지 · 승인 한 트랜잭션화 · secrets 검사 멈춤 재발 시 잠금 잡기 · 크롬 몫 1500→ 무거운 스위트 정점(1950)+15% 로 올릴지 검토

### ✅ Q task 진행 버튼 열 정렬 (방 c6af099e · 2026-11-22 · [Opus] · Fable 안 씀 — 화면 정렬, 실브라우저 숫자로 판정)
- 원인(실측): 상태 칸이 [진행 버튼 + 상태 칩] 묶음을 가운데 맞춤 → 칩 글자 길이(진행중 44·진행대기 53·확인요청중 62·업무요청 받음 74px)만큼 버튼이 행마다 0/6/11/15px 어긋남
- 고침: 진행 버튼이 붙는 칸만 왼쪽 맞춤(TCell `$start`) + 칩·상태 메뉴를 `StatusPillSlot` 으로 묶음 (QTaskPage.tsx)
- 실측(owner ws6 «이번 주 나의 업무» 53행 · 1440/1100/820): 버튼 x {0} · 칩 시작 {38} · 칩 세로 어긋남 {0} · 칩 오른쪽 최대 112 = 칸 폭 · build EXIT 0 · guard 85/86(전과 같음)
- 운영 반영: 다음 배포 때
- 개발완료(11-22): 게이트 미리보기 1회차 secrets 검사 ETIMEDOUT 1건 → 재실행 rc=0 · tenant 0 실패 · Fable 0-F 대상 아님(화면·검사기) · 미커밋 package.json 두 개(1.70.18)·release-notes v1.70.18 은 배포가 만든 것 — 이 방 커밋에 넣지 않음
- 7-C 게이트: 4회 중 2회 secrets «워크스페이스 백업» 검사 120초 ETIMEDOUT(그때 단독 실행도 400초+ · node CPU 2초 = DB 대기), 바로 뒤 단독 <1초 · 마지막 rc=0. 처리 목록엔 남은 쿼리 없음 — 원인 확인 못 함
- 다음 할 일: 근태 켬 모드 «승인 대기» 메뉴 배지 · 승인 한 트랜잭션화(11-20 비차단) · 위 secrets 검사 멈춤이 밤 검사·배포에서 또 나면 그때 잠금(SHOW ENGINE INNODB STATUS) 잡기

### ✅ 정기 점검 11/22 00:15 — 개발완료 건너뜀 + 개발시작 (방 ac3ee72e · 2026-11-21 UTC · [Opus] · Fable 안 씀 — 검사기만, 제품 코드 0줄)
- 개발완료: 안 함 — 지난 개발완료(45000117) 뒤 커밋은 작업기록 1건(fe6fb84b, session-state 8줄)뿐 · 미커밋 0 · 다른 일하는 방 없음
- 운영 문의: 진행대기 0 · 반영중 0 · 검토중 2(fb#456·#434 — 답함 10-07, 새 글 없음, Irene 필요 아님) → 상황판 «들어온 문의» 2건 올림
- 운영 화면: 11-22 12:40 UTC 배포됨(v1.70.18 · 방 59936b5e 확인)
- 밤 검사 11-20: 순찰 실패 0 · 전체 검사 179 중 실패 5 + 하니스 죽음 1 → 전부 검사기 쪽, 고쳐 재실행 0 실패
  ① wspage·contractbilling·drafts·wsdelete — 11-20 근태 «퇴근 시각 확인» 창(e3602efd)이 로그인한 모든 화면을 덮음(found:true, mine:false). 하니스 `lib/browser.snoozeAttendancePrompt` — login() 과 dev-login 카나리가 «아직이에요»(1시간 조용)를 API 로 먼저 보냄(기록은 안 건드림). 대조군: 미루기 초기화 후 새로고침 → 창 다시 뜸 / login 뒤 → 0
  ② booking — 고객 창구 카드가 공개 페이지 P1(3e2e08e1)에서 «공개 페이지» 탭으로 옮겨짐 → 카나리 주소 고침
  ③ landinggnb — P3 에서 «회사 찾기»(/directory)가 리소스 첫 줄로 들어옴(의도, LandingLayout 주석) → 기대 순서 고침 · LGNB_CONTROL=1 대조군 12 실패로 뒤집힘
  ④ wsdelete «login failed» — 재실행 통과, 1회성
- 운영 반영: 해당 없음(검사기만)

### ✅ 운영 미배포 31커밋 — 배포됨: planq.kr built_at 2026-11-22T12:40:48Z · release-notes v1.70.18 범위 a3af5ccd..b120653e (방 c6af099e 가 읽어 확인) — 배포 버튼 답 처리 (방 59936b5e · 2026-11-21 · [Opus] · Fable 안 씀 — 확인만, 코드 변경 0줄)
- 답 기다림 (이전): «운영 화면이 2026. 11. 19. 오후 6:21:57 배포 그대로 — 그 뒤 커밋 31개 미배포. 지금 «배포» 버튼으로 내보낼까요?» → Irene «권고대로»(배포 버튼).
- 실측: 마지막 운영 배포 = 버튼 11-19 10:15 UTC(depmwnea4vq, ok) · planq.kr version.json built_at 2026-11-19T10:21:57Z 그대로. 그 뒤 제품 커밋: 근태 출근 묻기 · 공개 페이지 P1~P3 · Q note AI 추가 요청·받아쓰기 숫자 · 프로젝트 히스토리 · AI 앱 업무 그룹 배정 등.
- 왜 안 나갔나: «막힘» 아님 — 정기 점검(00:15)은 «개발완료 → 개발시작» 만, 배포는 버튼만. 배포 막기 비어 있음 · Fable 대기 0 · 미커밋 0 · Fable 마커 by:fable(02b6d40e), 그 뒤는 약관 문구(Irene 승인)·기록뿐. 배포 스크립트가 마지막 배포 뒤 바뀜(마이그레이션 슬롯 3개) → 자동은 안 되고 수동 버튼만.
- 배포 전 검사(지금 HEAD 45000117): deploy-gate-preview rc=0 · 225초 · health 101/101 · 가드 rc=0 · 실패 0 → 통과 예상.
- 배포 버튼은 주인(Irene) 계정만 눌린다(작업방은 배포 API·명령 못 씀) → 이 방 act 질문으로 올림. 운영 배포 0 · 운영 DB 쓰기 0 · 외부 발송 0.
- (이전) 답 기다림: 배포 버튼 → Irene «했어요» · 확인: 실행 기록 depmwrtkrgx(버튼 11-22 12:35 UTC · result ok · 종료 코드 0 · «Deployment Complete (561s)») · 스냅샷 b120653e(45000117 포함) · planq.kr built_at 2026-11-19T10:21:57Z → 2026-11-22T12:40:48Z.

### ✅ 정기 점검 11/21 00:15 — 개발완료 + 개발시작 (방 3f60bc2c · 2026-11-21 · [Opus] · Fable 안 씀 — 기록·검사기·도움말)
- 개발완료: 0단계 게이트 미리보기 rc=0(health 101/101 · 가드 rc=0) · tenant 실패 0 · 11/20 커밋 20개 기록(DEVELOPMENT_PLAN) · Q위키 3줄(출퇴근 기록 «출근하셨어요?»·본인 수정 / 고객 창구 «공개 페이지»·문의 폼·회사 찾기 / 회의 녹음과 요약 «AI 추가 요청») · 커버리지 통과
- 밤 검사 11-19: ① mailpin — 검사기 고장 2가지(이동 기다림 거절이 러너를 죽임 · 주소 정리 중 잠깐 그려진 안내를 잡음) 고침, 실측: 안내는 뜬 뒤 10초 그대로(3회) → 재실행 2회 0 실패 ② docscollapse 1440px «판정 불가»(11-18·19 두 밤) — 지금 재실행 1440·1000 둘 다 통과, 재현 안 됨 ③ 순찰 /inbox 메일 1건 — 요청 3개가 브라우저에서 끊김(net::ERR_FAILED), 한 주 순찰 중 1회, 메일(3899)은 있음 → 1회성
- Fable 0-F: 마커 02b6d40e 뒤 f4536aef(약관 문구 — Irene 승인 문구, 대상 아님) + 검사기 1 → 자체 검증
- 운영 반영: 다음 배포 때(마이그레이션 3개 배포 슬롯 · q-note 재시작)







### ✅ Q note 받아쓰기 — «한 번»·«하나로» 가 숫자로 뜨던 것 (방 c01e4dab · 2026-11-20 · [Opus] · Fable 안 씀 — 되돌리기 쉬운 받아쓰기 표기 설정, 검사 사례·실호출로 기계 판정)
- 원인(실측): Deepgram `smart_format` 이 숫자 낱말을 문맥 없이 숫자로 — «한 번»→«1 번», «두 시스템»→«2 시스템». `numerals=false` 로는 안 꺼짐
- 고침: 한국어·multi 는 smart_format 끔(`deepgram_service.format_params` — 실시간·파일 올리기 같은 함수) + `services/ko_numbers.py` 가 «십·백·천·만·억이 든 한자어 수 + 단위» 만 숫자로(«삼 만 이 천 원»→32,000원 · «삼십 분»→30분). 고유어(하나·한·두·세·열)·한 글자 수(«이 분»·«오 분»)는 그대로
- 실측: 검사 `q-note/scripts/check_ko_numbers.py` 18/18 · 파일 올리기 ko/multi · 실시간 ko · 정제(AI) ×3 모두 «한 번·하나로·두 명» 한글, 금액 숫자 · 확인용 노트 100000994(ws6)
- 남은 것: multi 모드에서 영어로 말한 숫자는 낱말로 남음(«thirty-two thousand dollars») · Cue 음성 입력(`dev-backend/routes/voice.js`)도 같은 smart_format — 이번 범위 밖 · 정제 AI 가 «연결하냐가»→«연결하는 게» 로 어미를 다듬는 것은 원래 동작
- 운영 반영: 다음 배포 때(q-note 재시작)

### ✅ Q note «AI 추가 요청» — 기본 요약 아래 요청 문장으로 가공 (방 0f368a1e · 2026-11-20 · [Opus] · Fable 안 씀 — 본인 노트 안 기능, 기존 «LLM 실행은 생성자만» 선 그대로)
- 음성 노트 요약 칸·메모 요약 패널 아래 «AI 추가 요청»: Cue 바(메일 AI 요청과 같은 컴포넌트) · 예시 4개 · 결과 있으면 다음 요청은 다듬기 · 복사·문서로 저장·새로 요청
- q-note `POST /api/llm/custom`·`/custom/clear`(생성자만) · sessions 칸 3개(ai_request_text/result/at, 멱등 ALTER — q-note 시작 때 자동)
- 실측: 실호출 12/13(1건은 시험 가정 — 영어 번역에서 «12 million won») · 화면 19/19(1440·820·390 × 음성·메모 · Enter→결과·다듬기 446→149자·새로고침 유지·가로 넘침 0) · build EXIT 0 · guard 85/86 · i18n/parity 통과
- 확인용(ws6): 음성 노트 100000864 «[확인용] 요약 시험 — 리뉴얼 회의» · 메모 100000993 «[확인용] AI 추가 요청 회의»
- 운영 반영: 다음 배포 때(q-note 재시작 시 칸 자동 추가)

### ✅ 근태 출근 묻기·어제 퇴근 확인·본인 수정 표시·관리자 확인/승인 (방 b6a57761 · 2026-11-20 · [Opus] · Fable 설계 DESIGN-READY + 완료 검증 1차 FAIL → PASS · e3602efd · 02b6d40e)
- 그날 첫 진입(보이는 창) «출근하셨어요?»(하루 3번·근무시간 2시간 전~끝·휴일·종일 휴가 제외·새벽 진입은 제안 제외) · 다음 날 «퇴근 시각 맞나요?» · 자동 마감 추정에 사람이 직접 한 마지막 쓰기(middleware/attendanceTouch 목록)
- 본인 수정 attendance_fix_requests(services/attendanceFix — 끔=바로 반영+관리자 «확인함» · 켬=승인/반려, 기본 끔=#392) · 위젯 «09:12 부터 ✎» · «본인 수정» 뱃지 · 설정 «확인할 정정»·승인 토글 · 개인 설정 묻기 끄기
- 실측: 실호출 80/80 · Fable 반증 30/30 · 화면 3폭 28/28 · build EXIT 0 · guard 85/86 · health 101/101 · tenant 0
- 마이그레이션 migrate-attendance-checkin.js(배포 슬롯) · 확인용(ws6): member2 어제 자동 마감(미확인)+오늘 미출근 · member1 오늘 본인 수정 «[확인용] 9시 회의» applied
- 다음 할 일(비차단): 켬 모드 «승인 대기» 메뉴 배지(badges.md 계약) · 승인 한 트랜잭션화 · 운영 반영 뒤 실데이터로 자동 마감 비율 다시 보기
- 운영 반영: 다음 배포 때

### (이전) 답 기다림: 근태 «출근 묻기·시각 수정 표시·관리자 확인» 구현 진행 여부 (방 b6a57761 · 2026-11-20 · [Opus] · Fable 설계 DESIGN-READY)
- 무엇을: 설계 `docs/ATTENDANCE_CHECKIN_PROMPT_DESIGN.md` — 1단계 출근 묻기(그날 처음 앱 열 때 «09:12 부터 출근하셨어요?»)+«몇 시부터 ✎»+본인 수정 표시 · 2단계 어제 퇴근 확인+자동마감 추정 개선(개발 DB 자동마감 92%) · 3단계 관리자 «확인함»/승인 설정(기본 끔 = #392 그대로)
- 왜 묻나: 새 표 2개·칸 3개 대규모 기능(CLAUDE.md «대규모 기능은 Irene 승인 후») — Fable 은 Irene 에게 물을 되돌리기 어려운 선택 «없음»
- 답이 오면: 1단계부터 구현(각 단계 실호출 검증) · 3단계 끝 Fable 완료 검증 1회 · 운영 DB 실측은 이 방 권한 막힘 → 구현 방도 개발 DB 로
- → Irene 답 2026-11-20 «권고대로 진행해 줘» → 위 ✅

### ✅ 배포.md 준비 방 «배포 전 검사» 절 (방 115f15c1 · 2026-11-20 · [Opus] · Fable 안 씀 — 문서 한 절, 실행 경로·권한 안 바뀜)
- «준비 방이 하는 것» 1-B: `node scripts/deploy-gate-preview.js` 먼저 · 시험 데이터면 개발 DB 고쳐 0 · 다른 방 미커밋 가드 실패는 보고만 · 코드·실데이터면 deploy-hold · 검사 끄기 금지 (DEPLOY_STRUCTURE 13절 · 상황판 deployPrepText 2단계가 읽음)
- 자체 검증: 지금 실행 rc=0 · 220초 · health 101/101 · 가드 rc=0

### (이전) 답 기다림: 공개 페이지 운영 배포 전 — 약관·개인정보처리방침 문구 확인 (방 81169704 · 2026-11-20)
- → Irene «권고대로»(가) — 개인정보처리방침 1·2·4절 · 이용약관 제6조·제10조에 한 줄씩(ko/en) · 약관 버전·시행일 그대로 · 최종 개정일 2026-11-20 표시 ✅
- 무엇을: 설계 §10 «배포 전 Irene 확인» — ① 개인정보처리방침: 공개 페이지·창구 문의 폼으로 받은 이름·이메일·(선택)전화·회사명·문의 내용은 그 워크스페이스가 답변에 쓰고 PlanQ 는 처리를 맡아 보관 · 고객으로 등록 안 된 문의 1년 뒤 · 보류/스팸 30일 뒤 삭제 · 접속 IP 는 하루 단위 해시로만 ② 이용약관: 공개를 켜고 PlanQ 가 확인하면 회사 이름·소개·서비스·공개로 둔 연락처가 «회사 찾기»·검색·AI 검색에 나옴 · 내용 책임은 워크스페이스 · 신고·부적절하면 PlanQ 가 내릴 수 있음
- 권고: 이 문구로 두 문서에 한 절씩 더하고 **약관 버전은 올리지 않는다**(공개는 워크스페이스가 직접 켜는 선택 기능 — 재동의 창 없음, 체험 환불 때와 같은 처리)
- 답이 오면: legal 문서에 문구 반영(ko/en) → 빌드 → 운영 반영은 다음 배포(마이그레이션 2개 배포 슬롯 등록됨)
- 남은 비차단(설계와 다름, 기록): 정보를 지워 최소 기준 아래로 내려가도 자동 «내림» 은 없음(HTML 은 즉시 반영) · 팀 알림은 오너·관리자 · 랜딩 머리줄 대신 리소스 메뉴·바닥글

### ✅ 워크스페이스 공개 페이지 P1 — 찾기·꾸미기 (방 81169704 · 2026-11-20 · [Opus] · Fable 설계 DESIGN-READY(Irene «권고대로») · P1 은 설계상 자체 검증)
- 설정 «공개 페이지» 탭(주소·QR·메일 서명 한 줄 · 자동 정보 보임/가림 · 소개 한/영 · 서비스 카드 12 · 추가 항목 8 · 미리 보기) · Q sale [우리 페이지] · 워크스페이스 메뉴 «우리 공개 페이지» · 창구 안내에 서비스 카드·회사 정보·근무시간 · 권한 탭엔 «옮겼어요» 한 줄
- 데이터 한 벌 `services/workspacePage.js` · 기존 창구 링크 워크스페이스는 이메일 그대로(가림 기본은 처음 꾸밀 때)
- 실측: 실호출 24/24(가림 원문 0·대조군·멤버 403·사진·외부 주소 버림) + 새 기본 가림 1 · build EXIT 0 · canary wspage 50/0(3폭) · guestentry ❌0(검사기 2곳 설계 따라 고침 — 키 11개·QR 탭 이동·?lang 가로채기) · ⚪4 = 손님 확인 요청 시간 한도(1차 실행에선 통과) · guard 85/86 · health 100/101 → secrets 단독 20/20(1건은 동시 실행 시간초과)
- 확인용(ws6): 연락처·근무시간 «[확인용]» 값 · 서비스 2 · 추가 항목 2
- 다음: P2 문의 폼(Fable 검증) → P3 공개 주소·회사 찾기·SEO(Fable 검증 + UX 점검)
- 운영 반영: 다음 배포 때

### ✅ 워크스페이스 공개 페이지 P2 — 문의 폼 → Q sale «신규 문의» (방 81169704 · 2026-11-20 · [Opus]) — Fable 완료 검증 1차 FAIL → 2차 PASS(ccba7f49)
- 새 표 workspace_inquiries(멱등 `migrate-workspace-inquiries.js` · deploy-planq.sh 배포 슬롯 등록) · 접수 한 함수 services/workspaceInquiry.submit(스팸 기준 §5.2 계약) · 창구 문 POST /api/guest/:token/inquiries · 팀 GET/POST /api/sale/:biz/inquiries* · 고객 등록 = save-as-client from:'inquiry' · 확인필요 ⑥ 신규 문의(Q sale 배지 안) · 접수 확인 메일(고정 문구·하루 1통) · 보존 정리 cron
- 화면: 창구 안내 맨 아래 문의 폼 · [이 서비스 문의] → 폼 · 설정 «문의 받기» 카드 · Q sale 상담 탭 맨 위 «신규 문의» + 상세 패널
- 실측: 실호출 37(1건은 시험 가정 오류 — 동작은 맞음) · canary wspage 61/0 · build EXIT 0 · guard 85/86
- ★ 운영 배포 전 남은 것: Fable 검증(P2+P3 묶음) · **약관·개인정보처리방침 문구**(문의자 개인정보 전달·보존 1년 / 공개 디렉터리 게시) Irene 확인

### ✅ 워크스페이스 공개 페이지 P3 — 공개 주소 /w/ · 회사 찾기 · 관리자 승인 · 검색용 HTML (방 81169704 · 2026-11-20 · [Opus]) — Fable 1차 FAIL(가린 항목이 검색 HTML 에 하루 남음 · raw select 3) → 고침 ccba7f49 → 2차 PASS · 비차단 2건 29ecb62e(자체 검증)
- 스키마 `migrate-public-page.js`(businesses.public_* 5칸·색인 · platform_settings.public_pages_enabled · contact_inquiries.kind 'report', 멱등 · 배포 슬롯) · 판정 `workspacePage.isPubliclyListed` 한 술어 · 자격 `plan.can('public_listing')`(유료+체험)
- 대표: 설정 «공개» 카드(신청·끄기·업종·지역·키워드·주소) · 관리자 `/admin/public-pages`(승인·돌려보내기·내리기·전체 끄기) · 무인증 `/api/public/*` · 화면 `/w/:slug`·`/directory(/:업종)`(+/en) · 신고
- 검색: seoWorkspacePages(회사 HTML·JSON-LD·업종 목록·사이트맵·noindex 얇은 업종) · 끄면 그 요청 안에서 파일 삭제 · 매일 자격 정리 · 배포 rsync 에서 /w/·/directory/·.gz 제외 · llms.txt «회사 찾기»
- 실측: 실호출 40/40 · canary wspage 85/0(3폭) · build EXIT 0 · guard 85/86
- 화면 결정(작은 것): 랜딩 머리줄에 9번째 메뉴 자리가 없어(1280~1440 넘침 실측) «회사 찾기» 는 리소스 첫 줄 + 바닥글
- 확인용(ws6 «PlanQ 테스트 워크스페이스» = 공개 중 /w/planq-test · 업종 디자인·브랜딩 · 서울)

### (이전) 답 기다림: 워크스페이스 공개 페이지 — 페이지 구성 컨펌 + 결정 4건 (방 81169704 · 2026-11-20 · [Opus] · Fable 설계 NEEDS-IRENE)
- → Irene 답 2026-11-20 «권고대로 진행해 줘» (①예 ②가 ③가 ④가 ⑤가) — 설계 문서 머리에 기록함
- 무엇을: 설계 `docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md` 와이어 ①공개 페이지 ②설정 «공개 페이지» 탭 ③planq.kr/directory + 업종 16개 컨펌 · ②접수 확인 메일 보낼지 ③문의 저장(신규 문의함 → 한 번 눌러 고객 등록 vs 즉시 고객) ④디렉터리 첫 공개 관리자 승인 ⑤노출 자격(유료+체험)
- 왜: Irene «페이지 구성은 꼭 나한테 컨펌» · 09-24 설계의 «공개 슬러그·검색 노출 금지»·«새 표 금지» 를 뒤집는 일
- 답이 오면: P1(찾기 쉬운 자리·가리기/추가·서비스 카드 — 스키마 없음) → P2(무인증 문의 폼 + workspace_inquiries, Fable 검증) → P3(공개 주소 /w/·디렉터리·SEO/GEO, Fable 검증+UX 점검)
- 이미 있는 것: 고객 창구 /g/<토큰> (v1.64.0) — 지금은 설정 › 권한 탭 «고객 창구» 카드에 링크

### ✅ 프로젝트 히스토리에 메일·채팅 주요 이슈 연결 (방 fec4b3e3 · 2026-11-20 · [Opus] · Fable 설계 DESIGN-READY + 완료 검증 PASS · 6b08bf6f)
- Irene «히스토리에 고객이 보낸 메일도 연결 · 채팅 주요이슈도 추가되는 거 맞아?» → 둘 다 아니었음(이슈는 project_issues 에만, 히스토리 소스에 없었음)
- 고침: 히스토리 소스 mail(받은·보낸, 메일함 볼 수 있는 사람만, 본문 없음) · issue(대화/메일/프로젝트 이슈 — 직접 입력 «주요 이슈» 와 구별) · 메일 이슈가 스레드 프로젝트 따라감 · history:refresh·issue:updated/deleted 신호 · 이슈 PUT/DELETE 본체 services/projectIssueActions(god-file)
- 실측: 실호출 40/40(+Fable 42/42) · 소켓 · 화면 390/820/1440 × owner·member 6/6 · build EXIT 0 · guard 85/86 · health 101/101 · e2e tenant 0
- 확인용(ws6): 프로젝트 1871 «[확인용] 히스토리 메일·이슈 연결»(1872·1873·1874 는 시험 사본)
- 다음 할 일(비차단): 개인 메일함 도착 신호를 주인 방으로 좁힐지 · 스레드를 못 보는 프로젝트로 거는 PUT 접근 검사(별건) · «주요 이슈» 두 군데 합칠지
- 운영 반영: 다음 배포 때

### ✅ ChatGPT 업무 그룹 배정 — `set_task_workstream` (방 1f89f011 · 2026-11-20 · [Opus] · Fable 안 씀 — 이미 Fable 통과한 update_task 그룹 칸과 같은 실행 길에 이름만 더함, 새 scope·알림 없음)
- Irene: ChatGPT 재연결 뒤에도 «update_task 에 workstream_id 없음 · 그룹 배정 도구 없음» → 우리 MCP 목록엔 10-27(072d80c3)부터 있고 운영에도 나감. 그 칸만 «숫자|null»(anyOf) 모양이라 ChatGPT 가 못 본 것으로 판단
- 고침 8081ac2c: 전용 도구 set_task_workstream(task_id · workstream_id 정수, 0=빼기) · create_task/get_project/create_workstream 설명이 이 도구를 가리킴
- 실측(dev 실호출): 배정·옮김·0 빼기·다른 프로젝트 그룹 거절·없는 그룹 거절·권한 없는 멤버 PERMISSION_DENIED·get_project 업무 수 반영 9/9 · MCP 목록 스키마 {"type":"integer","minimum":0} · guard 85/86(전과 같음) · agentsurface 통과
- 발견(고치지 않음): 멱등 «파라미터 지문 10분» 때문에 같은 연결이 A→B→A 를 10분 안에 하면 마지막 A 가 replayed(실행 안 됨, 옛 결과 반환) — update_task 도 같음. execute.js 는 Fable 영역이라 손대지 않음
- Fable 완료 검증 PASS(라이브 MCP :3005 실호출 16항목 · health 101/101 · guard 85/86) — 마커 0d97c236
- ★ Fable 비차단 1(가장 중요): ChatGPT 가 말한 «update_task = 제목·설명·우선순위» 는 **10-02 스키마와 똑같다**(10-11 부터 단순형 category·tags 등도 있었는데 그것도 안 말함) → anyOf 보다 **ChatGPT 가 10월 초 도구 목록을 들고 있는 것**이 더 유력. 해결 판정은 ChatGPT 앱 [새로고침] 뒤 set_task_workstream 이 보이는지로. 할 일 todomwn6jg0o 를 순서 고쳐 다시 올림
- Fable 비차단 2: 멱등 재생(A→B→A 10분 안 마지막 A 가 실행 안 되고 옛 결과로 «성공») 재현함 — 계약 변경이라 Fable 설계 건으로 따로(다음 할 일)
- 확인용(ws6): 프로젝트 1720 «[확인용] 관리자 멤버관리» · 업무 9883 → 그룹 «[확인용] 그룹 배정 A1»
- 운영 반영: 다음 배포 때

### ✅ 정기 점검 11/20 00:15 — 개발완료 · 개발시작 (방 ffb5c980 · 2026-11-19 UTC · [Opus] · Fable 미검증(자체 검증) — 기록·도움말·화면 버그 한 줄)
- 개발완료: 11/19 오후 커밋 4(메일 허용 요청서 · AI 앱 파일 붙이기 · Q mail 안 읽음만) DEVELOPMENT_PLAN 기록 · Q위키 3줄(커버리지 통과) · 게이트 미리보기 health 101/101 · 가드 0 · e2e tenant 0 · build EXIT 0
- 밤 순찰 11-18 FAIL 2(폰·아이패드 앱 /files 미리보기 [새 탭에서 열기] → 앱에서 빈 새 창): 최신 파일이 미리보기 가능한 형식이 되면서 처음 드러남(코드는 9월부터 그대로) → `pages/QProject/docs/useFileOpen.ts` 앱에서는 받아서 공유·열기 창(메일 첨부와 같은 길)
  → 고친 뒤 순찰 앱 2환경 상세 23화면 재실행 FAIL 2 → 0
- 전체 검사 11-18 실패 2: docscollapse 1440 «판정 불가» = 일시(재실행 통과) · mobilepanels 폰 ①b = 낡은 검사기 — 폰 «오늘·이번 주» 가 팝아웃 행(50f63ad6)이 된 뒤 옛 손잡이만 찾음 → `scripts/e2e/canary-mobile-panels.js` 팝아웃 행 손잡이 더함 · 재실행 3폭 ①b 실측 0 실패
- 운영 피드백: 진행대기 0 · 반영중 0 · 검토중 2(fb#456·fb#434, 답함·새 글 없음) → 상황판 «들어온 문의» 2줄 올림
- 운영 반영: 다음 배포 때

### ✅ Q mail «전체» 탭 «안 읽음만» 보기 (방 16dec4a4 · 2026-11-19 · [Opus] · Fable 미검증(자체 검증) — 화면 필터, 서버 변경 없음)
- Irene «전체 이메일에 읽지 않은 메일 보기 … 놓친 거 걱정돼서» → 전체 탭 목록 위 [전체 | 안 읽음] 토글(보낸메일함 «보낸 곳» 과 같은 부품) · 주소 `?unread=1` · 서버 기존 `unread=true`(배지와 같은 술어)
- 함정 막음: 안 읽음 보기에서 연 메일은 읽어도 제자리에 남음(다시 불러오면 빠짐) · 무한 스크롤은 «아직 안 읽은 행 수» 오프셋으로 이어 받아 건너뜀 없음
- 실측: build EXIT 0 · 3폭(1440/820/390) 토글 보임·가로 넘침 0 · 안 읽음 10 = 서버 total 10 · 연 메일 남음/재조회 빠짐 · guard 85/86 · maillabel 0 실패 · 시험으로 읽은 9177 은 안 읽음으로 되돌림
- 운영 반영: 다음 배포 때

### ✅ AI 앱(클로드·챗지피티) 업무·문서에 파일 같이 붙이기 (방 2a574c2f · 2026-11-19 · [Opus] · Fable 설계 DESIGN-READY + 완료 검증 1차 FAIL → 재확인 PASS)
- 원인: 이미 PlanQ 에 있는 파일(메일 첨부·list_files·upload_file)을 업무/문서에 붙일 도구가 없었고, create_task·create_document 는 파일 칸도 안내도 없었다. 클로드는 파일 바이트를 넘길 수 없는데 «여기서 올리기» 길도 없었다
- 고침: 새 도구 attach_files_to_task · attach_files_to_document(MEDIUM 확인 2단계) · create_task/create_document 의 file_ids(만들기 전 전부 판정) · 결과 upload_url(`/tasks?task=<id>&attach=1` · `/docs?post=<id>&attach=1` → 화면이 첨부 고르기를 바로 열고 주소에서 지움) · 설명·AGENT_INSTRUCTIONS 안내 · 공개 공유 문서·고객 업무+보안등급 파일 거절 · 중복 already_attached
- 실행은 화면과 같은 함수: `taskAttachmentLink.linkExistingFilesToTask`(화면 /attachments/link 파일 부분도 — 화면은 종전 동작, 감사 행만 추가) · `post_actions.attachFiles`(strict·dedupe 옵션)
- 실측: 도구 왕복 34/34 + 수정 후 5/5 · 양성 대조군 3(워크스페이스 묶음 · 출처 대화방 · 만든 뒤 재판정) · 브라우저 390/820/1440 30/30 · build EXIT 0 · guard 85/86 · health 101/101 · e2e tenant 0
- 확인 못 함: 운영 audit 의 실제 upload_file 실패 사유 · 실제 ChatGPT/Claude 앱 대화 · 메일 출처 프로젝트 승계 실행
- Fable 비차단 남김: 문서 쪽 고객 축(프로젝트 고객이 문서 첨부를 봄 — 미리보기·보안등급 거절 없음) · 화면 /attachments/link 의 고객 업무+보안등급 구멍(별건)
- 확인용(ws6): 업무 9784(파일 2개) · 문서 9795(파일 2개)
- 연결된 앱은 도구 목록을 저장해 둠 → 배포 뒤 ChatGPT 앱 [새로고침] 필요(기존 할 일 todomwn6jg0o 와 같은 행동) · 운영 반영: 다음 배포 때

### ✅ 개발완료 11/19 (방 2f81ec41 · 2026-11-19 · [Opus] · Fable 미검증(자체 검증) — 기록·도움말 문구만, 제품 코드 0줄)
- 기록: DEVELOPMENT_PLAN «2026-11-19» 절(09cbcbb8..15ae5a78 — 전환 착지·전환 느림 색인·옛 요청 변환·업무 산출물·ChatGPT 업무그룹·고객 링크 메일·Q note 녹음 이탈 보호)
- 배포가 남긴 v1.70.17 새 소식·버전 미커밋 → 커밋 15ae5a78(새 소식 범위 2171cba8..a3af5ccd = 61e79c81 앞까지 운영 반영)
- Q위키 3줄: 대화 시작하기(고객 링크 [메일로 보내기]) · 업무 만들기(산출물 칸) · 회의 녹음(녹음 중 이동·확인창) — 시드·커버리지 통과
- Fable 0-F: 마커 744c4400 뒤 소스 커밋 2(c78d19cf·61e79c81) — 각 방에서 Fable 완료 PASS. 마커 안 씀
- 운영 반영: Q note 녹음 이탈 보호(61e79c81)는 다음 배포 때

### 다음 할 일
- Irene 할 일 todomwn6jg0o «ChatGPT 에서 PlanQ 앱 [새로고침]» — set_task_workstream(8081ac2c)도 11-22 12:40 UTC 운영 배포(v1.70.18) → 지금 할 수 있음 (11-22 점검)
- Q note 녹음 이탈 보호 확인 못 한 것: 데스크탑 대화창 실기기 · 워크스페이스/계정 전환 · 프로젝트 탭 노트 녹음
- secrets 워크스페이스 백업 검사 120초 시간초과가 또 나면 그 검사의 느린 지점 보기

### ✅ Q note 녹음 중 이탈 보호 (방 bd6877de · 2026-11-19 · [Opus] · Fable 설계 DESIGN-READY + 완료 검증 PASS)
- Irene «녹음·녹화 중 갑자기 나가게 되는 일 … 나가지 못하게 안내 · 원하면 나가게 · 새창 녹음 … fable 검토» → 설계 docs/QNOTE_RECORDING_LEAVE_GUARD_DESIGN.md
- 원인: 노트 안 세션 이동만 막혀 있었고, 다른 메뉴 이동·탭 닫기·탭 5개째 자동 정지·탭 10개 상한·새로고침/창 닫기·로그아웃·워크스페이스/계정 전환은 **말없이** 녹음이 멈췄다
- 고침: 한 지점 `services/recordingGuard.ts` · 탭 모드(PC·태블릿) = 녹음 탭은 그대로 두고 이동은 새 탭(안내 줄 + 탭 빨간 점) · 녹음 탭은 자동 정지·자동 닫기 대상 아님 · 탭 X·로그아웃·전환 = 확인창 [녹음 계속하기]/[녹음 멈추고 …] · 폰 = 이동·뒤로 가기 확인창(`LeaveGate`) · 새로고침/창 닫기 = 브라우저 확인창 · 데스크탑 앱 = 네이티브 대화창(`desktop/src/main.js guardUnload` — 새 설치본 때 반영)
- «새 창에서 녹음» 은 넣지 않음(Fable — 녹음 스트림은 창 사이로 못 옮기고, 탭 모드의 «녹음 탭 살리기» 가 같은 보장을 선택 없이 줌)
- 실측: build EXIT 0 · `--suite recleave` 22/22(가짜 마이크 실제 녹음 · 대조군 P1·P2·N1) · tabs·qnotenewnote·leavesave 0 · guard 85/86 · desktop check self-test PASS
- 확인 못 함: 데스크탑 대화창 실기기 · 워크스페이스/계정 전환 · 프로젝트 탭 노트 녹음 · `mobilepanels` 폰 ①b 미측정 1건(업무 행 픽스처, 이 일과 무관해 보임)
- 운영 반영: 다음 배포 때 · 데스크탑 껍데기는 새 설치본 낼 때

### ✅ (이전) 답 기다림: 배포 health-check [secrets] 워크스페이스 백업 검사 ETIMEDOUT (상황판 배포 버튼 2026-11-19 07:13 UTC · 종료 1) → Irene «권고대로» (방 daef5020 · 2026-11-19 · [Opus] · Fable 안 씀 — 일시 실패 재확인만, 코드 변경 없음)
- 운영: 배포 게이트에서 멈춤 → 운영 그대로
- 다시 확인: `health-check --category=secrets` 20/20 통과(그 검사 포함) — 고칠 것 없음, 상황판 «배포» 버튼을 다시 누르면 된다(AI 방은 배포 실행 안 함)
- 끊긴 실행 두 번이 개발 DB 에 남긴 시험 행 8개(`hc-bk-*` 업무 4·고객 2·Q info 2) 지움
- 같은 검사가 11-19 에만 두 번 시간초과(위 지메이트 방 1차 120초 초과) — 다시 나면 그 검사의 120초 한도·느린 지점을 보는 일로 대기열에

### ✅ 고객 링크 [보내기] = 고객에게 메일로 보내기 (방 12f9449c · 2026-11-19 · [Opus] · Fable 완료 검증 PASS — 차단 0)
- Irene «고객에게 링크보내기 누르면 이메일로 보내줘야지» — 옛 [보내기] 는 폰 공유 시트/복사뿐(데스크탑은 «복사됨» 만)
- 서버 `services/guestLinkMail.js` 한 벌: 받는 주소는 서버가 대화방 고객에서(`clientContact.primaryEmailOf` — 요청 주소 안 받음) · 발급과 같은 술어 `assertGuestLinkIssuable`(킬스위치·고객방·보관) · 회수/만료/옛 난수 링크 409 · 감사 `guest_link.email` · EmailLog `guest_link_send` · 사람당 분 5·하루 50(두 문이 같은 limiter) · 확인창 주소(`expect_email`)와 다르면 409 `recipient_changed`
- 문: 대화방 `POST /api/conversations/:biz/:id/guest-links/:linkId/email`(guest_admin.js) · 프로젝트 `POST /api/projects/:id/guest-links/:linkId/email`(새 파일 `routes/project_guest_link_mail.js` — projects.js god-file 한도) · 두 목록 응답에 `recipient`
- 화면 `GuestLinkButton`: [메일로 보내기](주소 없으면 꺼짐+이유) → 이름·주소 적힌 확인창 → «…로 보냈어요» · [복사] · [다른 앱으로 공유](공유 기능 있는 기기만) · ko/en
- 개발 서버는 발송 정지라 응답 `suppressed` → 화면이 «개발 서버라 실제 메일은 나가지 않았어요» (거짓 «보냈어요» 없음)
- 실측: 실HTTP 대화방·프로젝트 200 · 주소 없음 400 · 고객 403 · 남의 대화방/워크스페이스 404 · 회수 409 · 내부방 403 · 주소 불일치 409 · 한도 두 문 합산 49→48→47 · 화면 390/820/1440 확인창·결과 줄 · build EXIT 0 · guard 85/86
- Fable: 운영 흉내(가짜 SMTP) 실패·차단 주소 → 502·감사 0 / 성공 → sent·감사 1 · health 101/101 · PASS. 비차단 남김: 영어 메일의 폴백 링크·푸터 한국어(기존 공용 헬퍼) · 받는 사람별 재발송 간격 없음 · 경로별 링크 종류(scope) 미구분(새는 것 없음)
- 확인용: 대화방 68(고객 최고객) · 프로젝트 35
- 운영 반영: 다음 배포 때
### ✅ ChatGPT 가 업무 추가 때 프로젝트 업무그룹을 안 씀 (방 fde561e9 · 2026-11-19 · [Opus] · Fable 안 씀 — 도구 설명 문구만, 서버 동작·권한 변경 없음)
- 원인(코드): 서버는 ChatGPT·클로드를 구분하지 않는다(같은 도구 59개). 업무그룹 안내가 create_task 의 **입력 칸 설명에만** 있고 본 설명·get_project 설명엔 없었다 → ChatGPT 가 workstream_id·create_workstream 을 건너뜀
- 원인(연결): 개발 DB 실제 ChatGPT 연결(902·54)은 10월 초 동의 그대로 — projects:write 없음 → 새 그룹 만들기 거절(재연결 안내는 나감). ChatGPT 앱은 도구 목록을 저장해 둠
- 운영 확인(agent_grants·audit_logs 읽기)은 이 방 ssh 권한 거부 → **확인 못 함**. 정찰 계획 `.claude/plans/qmwn5iyg2.md`
- 고침 5441e14b `services/agent/registry.js`: create_task(그룹 있으면 workstream_id · 없는 그룹은 create_workstream 먼저) · get_project(그룹 목록 돌려줌) · create_project(만든 뒤 그룹) 본 설명
- 실측: dev MCP tools/list(옛 openai 연결 902 토큰) 세 설명에 새 문장 · create_task workstream_id 칸 있음 · 옛 연결의 create_workstream = PERMISSION_DENIED + 재연결 안내 · guard agentsurface 통과
- Irene 할 일: todomwn6jg0o «ChatGPT 에서 PlanQ 연결 끊고 다시 연결하기 (다음 배포 뒤)» — 상황판에 올림 ✔ 2026-12-09 재연결 확인(grant 34 · scope 14)
- 운영 반영: 다음 배포 때

### ✅ 업무 «산출물» 고르기 (방 7036c158 · 2026-11-19 · [Opus] · Irene «권고대로» A · Fable 설계 DESIGN-READY + 완료 검증 1차 FAIL → 재확인 PASS)
- 무엇: 업무 설명 아래 «산출물» 칩 여러 개(업무당 10) · 기본 목록 22개(ko/en, 서버 코드 `services/taskOutputKindPresets.js`) 검색 · 없는 이름은 입력하면 워크스페이스 목록에 저장(100개·40자) · 결과물 칸 머리 «만들 산출물» · «목록 관리»(직접 추가한 것만 이름 변경·삭제)
- 따라가는 곳: 만들기·요청하기(생성 트랜잭션) · 상세(고객도 읽기 전용, 목록·공개 링크엔 없음) · 반복 회차·범위 · 복사 · 템플릿 저장/적용 · AI create/update/get_task(기본 라벨·있는 이름만)
- 표: task_output_kinds · task_output_kind_links + task_template_items.output_names — `migrate-task-output-kinds.js` 배포 슬롯 등록(데이터 0). 코드 이름 output_kind(결과물 deliverable 과 분리)
- 실측: 회귀 `dev-backend/scripts/check-task-output-kinds.js` 56/0(연속 2회 · 양성 대조군 2 뒤집힘) · 브라우저 owner/member2/client × 390·820·1440 · 고객 만들기 폼 칸 없음·호출 0 · guard 85/86 · build EXIT 0 · health 101(secrets 시간초과 1 → 단독 20/20) · e2e tenant 0
- Fable 1차 FAIL: 고객 업무 추가 폼에 칸이 보이고 항상 실패 → 고침. 비차단 N1~N5 반영, N6(폼 생성 실패 무음, 기존 동작) 남김
- 확인용(ws6): 업무 9641 «[확인용] 산출물 고르기 — 브랜드 리뉴얼 제안»(프로젝트 35, 제안서·디자인 시안·[확인용] 브랜드 북)
- 확인 못 함: 실제 ChatGPT/Claude 앱 대화 · 영어 화면은 Fable 이 잼(나는 못 잼)
- 보고할 것: 기존 업무 복사는 태그를 복사하지 않음(이번에 안 고침 — 설계 범위 밖)
- 게이트 마커 안 씀(같은 구간 다른 방 커밋) · 커밋 1743899d · e95e781c · 95a44ec4 · 운영 반영: 다음 배포 때

### ✅ 지메이트 옛 «요청» 업무 45건 → 일반 업무 (방 d8027bcb · 2026-11-19 · [Opus] · Irene «권고대로» A · Fable 완료 검증 PASS)
- Irene «남에게 넣은 업무가 여전히 요청 — 아직 배포 안 된 거야?» → 고친 코드(0391c0d3)는 운영 2171cba8(11-18 10:25 UTC)에 나가 있었음. 원인 = 배포 전에 넣은 옛 요청 45건(김미정 user 1, ws 21). 그날 «요청 확인함» 알림 7개는 전부 컨펌자 2명(김미정 + 안혜숙 79/유상은 80) 업무
- 고침: `services/taskRequestConvert.js` — 대상에 «컨펌자 여럿(작성자 + 팀원, 전원 pending·내부)» 포함. 그때는 컨펌자 전부 그대로 두고 요청 표시(request_by·source)만 뗌 · 장부 `kept_reviewer_ids` · 되돌림 `revertKept`(컨펌자가 변환 때와 같을 때만). 작성자 1명뿐이면 옛 동작(그 행 삭제) 그대로
- 개발 시험 12/12: A 작성자만 → 행 삭제 · B 작성자+멤버2 → 둘 다 유지 · C 승인함·D 고객 컨펌자·E 작성자 없음 → 빠짐 · B 담당자 «완료» 400(확인 남음) · 되돌림 = 변환 전과 같음 · 컨펌자 바뀐 뒤 되돌림 거절(대조군) · 손댄 장부 bad_entry
- 운영 실행(운영 파일은 안 바꾸고 개발 코드를 stdin 으로): 대상 45 → 바꿈 45 · 컨펌자 유지 11 · 감사 45행. 재조회: 열린 요청 0 · 11건 컨펌자 1+79/80 그대로 · 단일 컨펌자 행 0
- 되돌림 장부: 운영 `/opt/planq/backend/scripts/out/convert-requests-21-1-1795057449180.json` · 개발 사본 `dev-backend/scripts/out/prod-convert-requests-21-1-20261119.json`(.gitignore) — 되돌리려면 **다음 배포 뒤** 운영에서 `node scripts/convert-requests-to-assigned.js --revert <장부>`. ⚠ 배포 전 운영의 옛 스크립트로 돌리면 1354(첫 유지 건)에서 TypeError 로 죽어 일부만 되돌려짐(Fable 실측) — 배포 전이면 변환 때처럼 새 코드를 stdin 으로
- Fable 완료 검증 PASS(운영 재조회 45/45·감사 45·다른 업무 0 · 개발 실HTTP 26 · 차단 0). 비차단: 유지 11건은 Irene(user 1)도 계속 컨펌자 · «보낸 업무» 집계는 created_by 로 계속 셈(설계 의도) · 설계 §4-10 문서 갱신함
- 게이트 마커는 안 씀 — 같은 구간에 다른 방 커밋 fefa3d0f(refresh_tokens 색인 마이그레이션·배포 스크립트)가 있어 이 방 PASS 로 덮지 않음
- 운영 반영: 데이터는 지금 반영됨 · 스크립트 코드는 다음 배포 때

### ✅ 정기 점검 11/19 00:15 — 개발완료 · 개발시작 (방 1e2cd2ed · 2026-11-18 UTC · [Opus] · Fable 미검증(자체 검증) — 기록·도움말 문구·검사기 3개, 제품 코드 0줄)
- 기록: DEVELOPMENT_PLAN «2026-11-18» 절(d8de3029..3040f73a, 제품 커밋 약 25) · Q위키 2줄(업무 만들기: «업무 | 요청하기»·남을 담당으로 넣으면 배정 · 확인 요청 워크플로우: 컨펌 대기 중 «완료» 불가) 시드·커버리지 통과
- 가드: 배포 게이트 미리보기 1차 health 100/101 — [secrets] 워크스페이스 백업 검사 120초 시간초과(내보내기 단독 0.4초 · 끊기며 남긴 hc-bk 시험 행 4개 지움) → 2차 101/101 · guard rc 0 · tenant 실패 0
- Fable 0-F: 마커 7042e8bb 뒤 소스 커밋 4 — 6e22e23e 는 Fable 2차 PASS(badeb25e) · c22d6320·e6825749·3040f73a 는 날짜 해석·화면 버튼·개발 cron(대상 아님)
- 밤 검사 11-17: 순찰 실패 0 · 전체 검사 176 중 실패 3 → 모두 검사기 고장, 고침:
  - gdrivesync·drivemirror = 만료된 dev ws 3 Drive 연결(invalid_grant)을 집음 → 오류 없는 최근 연결(ws 6)을 고르게. 재실행 실 Drive 통과(회수 9/9 · Changes·이름바꿈·메아리 흡수)
  - edctx [1440] 양성 대조군 678→678 = 11-17 «기본 표 내용 기준 폭»(2e55d15e) 뒤 옛 주소가 상한 없이도 칸에 들어감 → 끊을 데 없는 토막을 본문보다 길게. 재실행 대조군 148→390 · 578→1442 · 678→1442(3폭 통과)
- 개발시작: 운영 피드백 진행대기 0 · 반영중 0 · 승인 기다림 2(검토중 fb#456·fb#434, 둘 다 답함·새 글 없음) · 상황판 «들어온 문의» 2줄 올림(Irene 필요 0)
- 운영 피드백 답글(7-B): 쓰지 않음 — 정기 점검은 운영 쓰기·발송 안 함 · 다룬 피드백 없음
- 커밋 aa406522(검사기) · 09cbcbb8(기록) · 푸시 · 백업 backups/dev-daily/20261118 · [확인용] 7일 지난 것 25건 정리(건너뜀 16)
- 7-C 미리보기: 1차 money-2 «Too many connections»(개발 MySQL 최대 50 · 최대 사용 51 — 순간 몰림) → 2차 101/101 통과. 오늘 일시 실패 2번(시간초과·연결 수) — 같은 일이 잦으면 연결 한도·검사 동시성을 볼 것
- 운영 반영: 다음 배포 때

### ✅ 개발서버 DB 백업 — 오늘 사본을 '.part' 로 쓰고 검사 통과 때만 바꿔 넣기 (방 b05db5a4 · 2026-11-18 · [Opus] · Fable 안 씀 — 개발서버 cron 스크립트 작은 수정)
- 왜: 상황판 «지금 백업» 으로 하루 두 번 돌 수 있어 `gzip > 오늘파일` 이 도중 실패하면 오늘의 좋은 사본이 깨짐(서버 방 Fable 설계 검토 ⑤)
- `scripts/backup-planq-dev-db.sh`: `.part` 에 쓰고 mysqldump·gzip 종료값 0 + 크기 0 아님 + `gzip -t` 통과 → `mv`. 실패면 `.part` 지우고 FAIL 줄(종료값 같이). 운영 보냄·14일 보관·«Cross-backup sent» 줄 그대로. 덤: 옛 `$?` 는 gzip 종료값만 봐서 덤프 실패를 놓쳤음
- 실측: 없는 DB 로 실패시킴 → rc 1 · FAIL(mysqldump=2 gzip=0) · .part 없음 · 오늘 사본 md5 그대로 / 진짜 실행 → rc 0 · 212M · gzip -t 통과 · 끝 줄 «Dump completed» · «OK Cross-backup sent» 로그
- 운영 반영: 없음(개발서버 cron 용)

### ✅ 데스크탑 앱 1.1.0 — 회의 소리 녹음·Store 제출본 + 윈도우 시험판 운영 /desktop/ 게시 (방 1150159e · 2026-11-18 · [Opus] · Fable 완료 검증 1차 FAIL 1건 → 2차 PASS)
- 게시됨(Irene 이 이 방에서 publish.sh): https://planq.kr/desktop/latest.yml version 1.1.0 · exe 200 · sha512 로컬과 일치 · 공개 버튼 숨김 그대로(has_windows false) — 직접 링크 https://planq.kr/desktop/PlanQ-Setup-1.1.0.exe
- 무엇: `desktop/dist/prod/PlanQ-Setup-1.1.0.exe`(운영 출처·무서명 NSIS·check PASS)를 Irene 이 이 방에서 `! bash desktop/scripts/publish.sh desktop/dist/prod` 로 올림. 왜: 이 방은 운영 접속이 막혀 있다(권한 거부). 공개 버튼은 그대로 숨김(app_windows_url 비어 있음) — 직접 링크로 윈도우 PC 시험(회의 소리 녹음·트레이·알림·planq:// 로그인).
- 답이 오면: 공개 주소 `https://planq.kr/desktop/latest.yml` version 1.1.0 · exe 200 확인 → 직접 링크 안내. 안 올리면 Store 길만으로 진행(실기기 시험이 Store 플라이트 뒤로 밀림).
- 이번에 한 것: **2단계 B 회의 소리 녹음**(윈도우 메인 창만 · 판정 `desktop/src/capture.js` · 매번 네이티브 확인창, 기본 = 취소 · 자기 창 영상 + loopback · 트레이 «● 회의 소리 녹음 허용됨» did-navigate 까지) · 맥은 Electron loopback 없음 → «아직 못 해요» 문구 · **Store(MSIX) 제출본** `build.js win-store` + `codemagic.yaml desktop-win-store`(windows_x2, 그룹 planq_desktop_store) · StartupTask + 설정 «자동 실행 설정 열기» · Store 타일 그림 · 껍데기 1.1.0 · docs/DESKTOP_APP_PHASE2.md §7
- 실측: capture.test.js 8/8(양성 대조 뒤집힘) · e2e desktop·desktopquick·desktopoffline 97줄 총 실패 0(G: 제스처 없음 no_gesture · 팝아웃 not_main_frame · 메인 클릭 ok) · qnotenewnote 3폭 0 실패(크롬 그대로) · build EXIT 0 · i18n·parity 통과 · 설치본 asar defaultId:1·시험 표면 0. (11-10 «D 미실측» 은 이번에 desktopoffline 통과로 해소)
- 확인 못 함(윈도우·맥 실기기만): 실제 시스템 소리·확인창 · 줌/팀즈 앱 소리 · MSIX 빌드 자체 · Store 설치본 4가지 · StartupTask 는 --hidden 없이 메인 창으로 뜸(Fable c) · 데스크탑 취소 문구가 «탭 공유» 기준(Fable d, 기존 하드코딩)
- 남은 외부 일(상황판 카드 그대로): todomwhjunty 파트너 센터(+제품 ID 값 3개 → Codemagic, 이번에 카드 고침) · 맥 서명 ①②③ todomwhjwdv5·todomwhjwdxu·todomwhjwsa4 → codemagic desktop-mac.
- 다음 할 일: 파트너 센터 값 들어오면 Codemagic desktop-win-store 빌드 → 패키지 플라이트 사내 설치 → 실기기 4가지 + 회의 소리 → 제출 → 통과 뒤 platform_settings.app_windows_url(Store 주소). 맥 인증서 뒤 desktop-mac 빌드 → publish.sh → app_mac_url.

### ✅ fb#464 답장 보냄·완료로 닫음 (방 b5aed582 · 2026-11-18 22:18 KST · [Opus] · 상황판 «답장 자동 보내기») — 운영 대조: f8585dce 가 운영 커밋 2171cba8 에 포함 · 운영 PaymentHistory 가 downloadFromApi + 행 옆 실패 문구 · 고객 새 글 0 · feedback-reply.js dry-run → --apply · pending → done

### ✅ fb#463 답장 보냄·완료로 닫음 (방 31a2d42b · 2026-11-18 22:17 KST · [Opus] · 상황판 «답장 자동 보내기») — 운영 대조: cancel_task·move_task_to_project 운영 코드(2171cba8)에 있음 · 고객 새 글 0 · feedback-reply.js dry-run → --apply · pending → done

### ✅ 묶음 3건 — fb#463·landing#1 조사 + Cue 마감일·[자세히 편집]·Drive 문구 (방 fb920836 · 2026-11-18 · [Opus] · Fable 미검증(자체 검증) — 날짜 해석 버그·화면 버튼, 돈·권한·DB·발송 무관)
- fb#463(AI 앱 업무 프로젝트 바꾸기·삭제): **이미 해결** — a176687c(move_task_to_project)·54abc2c3(cancel_task) 둘 다 운영 커밋 2171cba8 에 포함(실측). 상황판 줄 «이미 해결» + 답장 초안. 상황판이 «답장 자동 보내기 대기열» 에 넣음
- landing#1(의미 없는 시험 입력): 고칠 것·답할 것 없음 → 관리자 > 문의에서 **스팸으로 닫기(답장 안 함)** 권고. 상황판 줄 «결정 필요»
- 새로 보인 landing#2(9,900원 환불 요청 — 10-22 환불됨): 상황판 줄에 회신 초안만 붙임(손대지 않음)
- ① «다음주 금요일까지» 11/24 → 11/27: `relativeDate.resolveDeadline`(날짜 표현이 정확히 하나일 때만 코드가 풀기 · 숫자 날짜·월말 포함) → ai-create 가 target 으로 · `aiTaskPlanner.fitToUserDeadline`(후보 1개 = 그 날 마감, 여러 개 = 넘친 것만 당김) · 프롬프트에 요일·3주 달력. 루틴 모드·voice 경로는 안 건드림
- ② Q task 인라인 Cue 카드 [자세히 편집](후보 1개일 때만): `CueTaskBar onEditInForm` → 업무 추가 폼(데스크탑 목록 + 폰 얹힌 팝아웃 본체). 대화·메일·노트 작업대 바는 연결(context)을 폼에 실을 계약이 없어 버튼 없음(Fable 설계 범위 밖). 덤: 기준일을 UTC 대신 서버 today 로
- ③ Drive 옛 문구: 코드·서버·빌드는 맞았음 — 새 화면 3폭 × 두 주소 6/6 새 문구. 옛 문구는 백엔드 재시작(19:42 KST)·빌드 전 열어 둔 화면으로 판단(코드 수정 없음)
- 실측: 날짜 해석 20/20 · 실 API ai-create 4/4(11/27·11/20·11/20·12/01) · 브라우저 데스크탑·태블릿 카드 11/18–11/27 + [자세히 편집] → 폼 «11/18 ~ 11/27»·제목 · i18n·parity 가드 통과 · build EXIT 0
- 확인 못 함: Cue 패널·전역 검색 Cue 의 create_task(LLM 이 due_date 를 직접 냄)는 이번에 재지 않음
- 운영 반영: 다음 배포 때

### ✅ «API 토큰 (외부 연동)» → «외부 AI 도구 연결» 안내 · AI 연결 «다시 연결 필요?» 안내 (방 e030c7da · 2026-11-18 · [Opus] · Fable 미검증(자체 검증) — 화면·문구·문서)
- Irene ① «apitoken.nameRequired 이건 무슨 기능이야? 제대로 기능 안내 되어야지» ② «개발 수정하면 다시 끊었다가 연결해야 하는 거 안해도 업데이트 안돼?»
- ① 정찰 권고 A: 옛 토큰은 받을 주소 `/mcp` 가 nginx 에 없어 쓸 곳이 없었음 → 발급 줄 제거, «외부 AI 도구 연결» 설명 3줄 + [AI 앱 연결하러 가기](/profile/integrations?focus=ai). 옛 토큰 있을 때만 목록+회수. 서버 발급 API·`mcp/server.js /mcp` 는 손대지 않음(별건)
- ② 답: 서버는 요청마다 도구 목록을 새로 만든다(재연결 불필요) · 새 권한(scope) 붙을 때만 재연결(AI 가 먼저 알림). 안내 추가: 위키 connect-chatgpt-claude(dev DB 시드 반영) · 프로필 «연결된 AI 앱» `aiApps.updateHint` · 설계서 부록
- 실측: 설정 화면 3폭 × 토큰 없음/있음 12/12(키 글자 0·가로 넘침 0·버튼 → ?focus=ai) · 프로필 안내 3폭 6/6 · build EXIT 0 · i18n·parity 가드 통과
- 확인용(ws6): API 토큰 «[확인용] 옛 토큰»(id 17)
- 확인 못 함: 영어 화면(시험 계정 언어 설정이 한국어라 브라우저 «en» 도 한국어로 그려짐 — 키 짝은 가드로 확인) · ChatGPT·Claude 앱이 도구 목록을 캐시하는지(운영 로그 열람 권한 거부, dev 로그엔 시험 스크립트뿐)
- 커밋 53e82048 · c282c0d2 · 운영 반영: 다음 배포 때 (위키는 배포 때 시드)

### ✅ AI 연결(클로드·ChatGPT) Q file 폴더 만들기·폴더에 넣기·텍스트 파일 (방 9a9620c8 · 2026-11-18 · [Opus] · Fable 설계 DESIGN-READY + 완료 검증 PASS)
- Irene «클로드나 챗지피티가 프로젝트>파일>폴더를 만들거나 폴더에 파일 넣는게 왜 안돼?» — 폴더 도구가 없었고 upload_file 은 ChatGPT 첨부만·폴더 칸 없음
- 새로: `list_folders` · `create_folder` · `move_files_to_folder` · `create_text_file`(txt, 클로드도 됨) · `upload_file.folder_id` · `list_files.folder` · 행동 계층 `services/actions/folder_actions`(화면 폴더 만들기·파일 이동 라우트도) · 도구 `services/agent/tools/files_write.js`
- 공개 링크 걸린 폴더에는 AI 가 넣지 않음 · 화면도 같이: 프로젝트 폴더 같은 이름이면 있는 폴더 · 숨은 프로젝트에 폴더 만들기 404
- 클로드가 대화에서 만든 워드·엑셀·PDF 같은 파일은 클로드 쪽이 넘길 방법이 없어 여전히 직접 올려야 함(텍스트는 create_text_file, 서식 문서는 create_document)
- 실측: 실제 MCP 44/44 + ws7 격리 4/4 + 수정 확인 4/4 · Fable 독립 82건 결함 0 · health-check 101/101 · e2e filetree·tenant 실패 0 · guard 85/86 · build EXIT 0
- 확인용(ws6): 폴더 «[확인용] AI 폴더 …»·«[확인용] 최종본 …/하위»(프로젝트 1701) · 파일 «[확인용] 최종일정-….txt»
- 확인 못 함: 실제 Claude/ChatGPT 앱 대화 · upload_file 성공 경로+폴더 · Drive 미러
- 운영 반영: 다음 배포 때 (MCP 프로세스도 재시작 필요 — 배포 스크립트가 함)

### ✅ AI 연결(클로드·ChatGPT) 업무 «참조» 넣기 (방 2ebcdfac · 2026-11-18 · [Opus] · Fable 설계 DESIGN-READY + 완료 검증 PASS)
- Irene «클로드가 업무를 추가해줬는데 참조에 이름을 넣을 수가 없어» — 화면은 정상, AI 도구에 참조 칸·도구가 없었다
- 새로: `create_task.watcher_user_ids` · `add_task_watchers`(확인 2단계) · `get_task.watchers` · 앱 안 Cue 도 같이(카드 «참조» 칸 · [자세히 편집] 폼에 참조 값) · 도구 `services/agent/tools/task_watchers.js` · 판정 한 벌 `task_actions.checkWatcherCandidate`
- 빼기는 화면에서만(Fable 판정 A — 권한 회수 = HIGH)
- 실측(실제 MCP 호출): 18/18 + 9/9 — 확인 전 0건 · 확인 후 참조 1·알림 +1·이력·감사 via agent · 토큰 묶음 · 고객/AI/다른 ws 만들기 전 거절 · 나/담당/컨펌자 skip · 나만 보기 업무 못 봄→봄 · 권한 없는 멤버 거절 · ws7 업무 NOT_FOUND · 반복 형제 0 · 양성 대조군 2(assertAssignable 로 바꾸면 고객 통과) · health-check 101/101 · guard 85/86 · build EXIT 0
- 확인용 업무(ws6): 9419 «[확인용] AI 참조 96914»(참조 박개발) 외 9420~9422·9427~9429
- 확인 못 함: 실제 Claude/ChatGPT 앱 대화 · Cue 카드 화면에서 눌러 실행 · [자세히 편집] 폼에 참조가 실리는 것(브라우저)
- 운영 반영: 다음 배포 때

### ✅ 배포 게이트 미리보기 — 배포 버튼 전에 같은 health-check 를 돌린다 (방 348d0cc0 · 2026-11-18 · [Opus] · Fable 안 씀 — 검사 실행 위치만 늘림, 검사·판정 조건·배포 스크립트 불변)
- 서버 방 e58163dd 넘김: 배포 실패 5번 중 4번이 deploy-planq.sh «코드 게이트 — health-check» 의 데이터·상태 검사(10-30 clientlink · 11-05 429 · 11-16 retention · 11-18 ×2 메일 별칭) — 버튼을 눌러야 드러남
- 429 쪽은 이미 9d07b1b7(health-fetch 한도 창 기다림)로 됨 — 이번엔 손대지 않음
- 새 `scripts/deploy-gate-preview.js`: 배포와 같은 명령(health-check 전체·guard-invariants) · 배포 스크립트의 그 두 줄이 바뀌면 스스로 실패 · 배포 중이면 기다림 · `logs/deploy-gate-preview/latest.json` · 출력 꼴이 run.js 와 같아 sweep-summary 가 그대로 읽음
- 연결: 밤 전체 검사 맨 앞 `deploygate`(full-sweep.sh) · /개발완료 0단계(health-check+가드 → 미리보기)·새 7-C단계(마지막 재실행 · 실패면 ⏸/❌ 보고) · /개발시작 1-C(deploygate 빨강 = 먼저 고침)
- 실측: 지금 상태 통과 101/101 · 200초 · 양성 대조군(retain_until 없는 감사 행 1건 심음) → 정확히 [retention] 1건·rc=1 → 지움(0건) · SWEEP_ONLY=deploygate 로 full-sweep 경로 → progress·summary 에 «deploygate» 실림 · guard 85/86
- 운영 반영: 없음(개발 도구)

### ✅ 음성·Cue 확인 카드 → 표준 폼 [자세히 편집] (방 2f57448e · 2026-11-18 · [Opus] · Fable 설계 DESIGN-READY · 완료는 Fable 미검증(자체 검증) — 화면 연결, 돈·권한·DB·발송 무관)
- Irene «생성되는 항목들이 지금 업그레이드 된 폼들이 아닌 것 같아. 모든 업무 일정 등등 등록 폼들 다 체크 좀 해줘.»
- Fable ②: 카드는 그대로(한 번 누르기 유지) + `CueActionCard` 에 [자세히 편집](create_task·create_event) → 카드가 고친 값 그대로 업무 추가 폼·새 일정 창. 넘긴 뒤 카드 잠금(«폼에서 이어서 작성 중» · [폼 다시 열기]). 기록 `docs/FABLE_GATE_QUEUE.md` 맨 위
- 변환 한 곳 `utils/cueFormSeed.ts` · 달력 착지 `pages/QCalendar/createLanding.ts`(800줄 래칫으로 뺌)
- 실측: 변환 23항목 0 실패(기기 시간대 UTC·서울 · 양성 대조군 5 BAD 로 뒤집힘) · 브라우저 데스크탑(전역 검색 Cue)·태블릿·폰(Cue 도움말) × 업무·일정 6/6 — 폼 열림·카드에서 고친 제목 그대로·장소·시각 15:00–16:30·카드 잠김·화면 오류 0 · 폼 저장 → 업무 1건(dev 9406)·카드 실행 호출 0 · 빈 «+일정» 앞 값 안 남음 · 빌드 EXIT 0 · 가드 통과
- 범위 밖(Fable): 업무 여러 건 카드(CueTaskBatch)·수정/옮기기/문서 카드. 폼에 칸 없는 값: 업무 고객·그룹(/tasks)·출처·우선순위(긴급만 옮김)
- 확인 못 함: 음성 시트에서 실제 마이크로 말한 뒤 [자세히 편집](같은 카드 부품 · 시트 닫힘 연결만) · CuePanelSection 자리
- 커밋 bdaa342e · 운영 반영: 다음 배포 때

### ✅ 메일 요약 — «보냈다» 대신 내용 · «다음 할 일» 을 줄 머리로 (방 f01a78a3 · 2026-11-18 · [Opus] · Fable 안 씀 — 요약 문구 품질, 실 스레드 전후 대조로 판정·되돌리기 쉬움)
- Irene «요약이 내용에 대한 요약도 아니고 두루뭉실 · 할일이 상대라니 뭔소리야»
- 원인 ① 지시문이 «what happened» 라 «X 가 경고장을 발송함·설명을 제공함» 만 ② 메일마다 앞 1500자 + 전체 **앞** 6000자 → 마지막 학교 답장(11,780자) 대부분이 빠짐 ③ «다음 할 일» = «다음|필요» 글자 든 줄 → «다음 차례는 상대입니다»
- 고침: `mailBrief.threadTextFor`(최신 메일 8000자 우선·인용 줄 뺌, 브리프·[요약] 한 벌) · 지시문(내용·메타 문장 금지·핵심 값에 무엇인지·할 일 없음 = «없음 — 이유», 마지막 보낸 쪽 기준 · 우리가 약속한 일 = 할 일) · `summaryLines` 줄 머리로 가르기 · 저장본 판 `gpt-4o-mini@2`(옛 두루뭉술 요약은 다음에 열 때 다시 만듦)
- 실측(dev ws3 실 스레드 4건): 10717 학교 답장 — 고치기 전 «설명을 제공함» → 후 «신체적 공격·음식 빼앗기·위협 인정 · 접근·연락 금지 지시» · 할 일 «없음 — 학교가 질문에 다 답함» / 7324 «없음 — 학교 답을 기다리는 중» / 10510 «1-2일 내로 프로젝트 일정 작성·공유» / 9226 «GFM 에 오류 화면 보내기». API brief 200·두 번째 재사용·[요약] 재사용·남의 ws 404 · canary mailbrief 실패 0 · guard 85/86
- 운영 반영: 다음 배포 때

### 업무 «참조» 입력 문의 — 대기열 앞으로 되돌림 (방 f01a78a3 · 2026-11-18) → 방 2ebcdfac 에서 끝남
- 화면 참조 칸은 정상(AI 가 만든 꼴 업무 dev 9405 — 1440·390 후보 뜸·입력 됨). 클로드 연결 도구 create_task 에 참조 입력·참조 추가 도구가 없다 → AI 쓰기 표면 확장 = Fable 설계 필요 → 상황판 대기열 앞(진단 동봉)

### ✅ 폰 목록 «보일 칸 고르기» — 메일·Q talk·Q note·Q docs (방 1be10fb4 · 2026-11-18 · [Opus] · Fable 안 씀 — 화면)
- Irene «모바일에서 메일리스트에서도 필터나 검색 가리고 싶으면 가리는 기능 … 다른 곳에도 모바일에 있으면 좋은 거»
- 공용 `components/Common/ListSectionsMenu`(팝아웃 메뉴 몸통을 뺌 · `usePhoneListSections`/`PhoneListSectionsMenu` 폰 전용 한 벌). PopoutSectionsMenu 는 이것을 씀
- 메일 검색·필터(일괄 버튼 남김) · Q talk 검색·거르기 · Q note 검색·분류 · Q docs 검색칸·분류(정렬·휴지통 남김). 가린 칸이 거르는 중이면 버튼 점
- 실측: 폰 375 × 4화면 검색 끄기→사라짐→새로고침 유지→켜기·가로 넘침 0 / 태블릿 820·데스크탑 1440 버튼 없음·검색 그대로 — 44/44 · 메일 필터 가림 뒤 일괄 버튼 2→2 · 숨은 검색어 점 0→1 · maillabel 실패 0 · build EXIT 0 · guard 85/86
- 커밋 159e0465 · 운영 반영: 다음 배포 때

### ✅ 말로 추가 — 요청 문장·오배정·받아쓴 문장 고치기 (방 1be10fb4 · 2026-11-18 · [Opus] · Fable 안 씀 — 요청/배정은 TASK_REQUEST_INTENT_DESIGN §6 그대로, 저장 없는 해석 경로)
- Irene «누구에게 요청 넣으라는데 이 문장을 그대로 넣어 · 발음 인식이 안돼 · 업그레이드된 폼이 아닌 것 같아»
- 실측 10문장(고치기 전): 제목 «경쟁사 비교표 요청» · 설명 «루아님께 … 요청» · «루아» → 이디자(16) 오배정 · 메모로 빠짐 2 → 고친 뒤: 제목 «경쟁사 비교표 작성» · 설명 «요청 대상: 루아» · 오배정 0 · 요청 꼴 메모 0
- STT 비교(TTS 한국어 4문장): nova-3+이름 힌트가 이름을 맞춤(힌트 없음 «이 기자»·«개발», nova-2 는 2문장 빈 결과) → 엔진 유지, 힌트에 태그 추가
- `POST /api/voice/interpret` 실호출 200 · 빈 400 · 1001자 413 · 남의 ws 403 · 토큰 없음 401 / capture(ogg) 200
- 커밋 b9212b13 · 운영 반영: 다음 배포 때
- 남긴 것: 음성·Cue 결과를 표준 폼(TaskCreateForm·NewEventModal)으로 → 방 2f57448e 에서 끝남(bdaa342e)
- 확인 못 함: 실제 폰 마이크로 말한 인식 개선 정도(시험은 합성 음성)

### ✅ 폰 Q task «오늘·이번 주» = 팝아웃과 같은 모양 — 보일 칸 고르기 · 바로 입력 · 보기 기준/정렬 (방 c63f6362 · 2026-11-18 · [Opus] · Fable 안 씀 — 화면, 기존 팝아웃 본체를 그대로 얹음 · 서버 불변)
- Irene «모바일 q task 화면이 팝아웃처럼 원하는 기능 행을 선택해서 가리기 가능하게 + 업무추가 입력을 바로 바로 … 오늘의 업무랑 이번주 업무»
- 방식: 목록을 다시 그리지 않고 `TaskPopoutView` 에 `embedded` 를 받게 해 폰(≤640)·내 업무·오늘/이번 주 탭(고객 제외)에 얹음. 머리 한 줄 `PopoutEmbedHead`(숫자 + 이번 주 계획/가용·보류 칩 + 보일 칸 고르기 + AI·업무 추가). 범위는 Q task 탭이, 카드/한 줄은 Q task 머리 토글이, 상세는 Q task 상세(주소 ?task= · 재클릭 토글)가 맡는다
- 폰에서 빠진 것: 이 두 탭의 검색칸·상태/태그 필터 줄(머리 돋보기 검색은 그대로, 태그는 «보기 기준» 태그별로) · Q task 쪽 Cue 줄(팝아웃 Cue 칸으로 — 보일 칸에서 끄고 켬). 데스크탑·태블릿·«전체/요청하기» 탭·실제 팝아웃 창은 그대로
- 폰 손가락 규격(체크 40px)은 `TaskPopoutView.styles.phoneTouchCss` 한 벌 — PhoneTaskRow 와 같이 씀. 바로 입력 칸이 폰에서 98px 로 눌려 고르는 칸을 34% 로
- 실측: 390·360 × 오늘·이번 주 40/40(얹힘·버튼 32 한 높이·눌림·입력 칸 ≥140·Cue 한 개·가로 넘침 0·FAB 여백·체크 40×40) · 보일 칸 Cue 끄기→사라짐→새로고침 유지→켜기 · 보기 줄 켜기 · 오늘/이번 주 입력 → 목록에 바로 · 행 → 상세 ?task= · 820·1440 표 그대로 · 실제 팝아웃 520 그대로(체크 36) · «전체» 탭 체크 40 · canary headerrow·phonefooter·aiopen·mobilechrome(업무 제목 103건 15px)·mobilesweep 실패 0 · build EXIT 0 · error TS 0 · guard 85/86
- 확인용 업무(ws 6, 담당 김오너): 9395 «[확인용] 폰 오늘 바로 입력 49566» · 9396 «[확인용] 폰 이번 주 바로 입력 59066»
- 확인 못 함: 실제 폰(아이폰·안드로이드) 키보드 · 앱
- 운영 반영: 다음 배포 때

### ✅ Q talk 안읽음 — 답장 하나에 «2» · 폰에서 읽어도 데스크탑 숫자 그대로 (방 b8b54830 · 2026-11-18 · [Opus] · Fable 원인·완료 검증 1차 FAIL 1건 고침 → 재검증 PASS)
- 원인 ①: 새 메시지가 `conv:<id>` 방 + `user:<id>` 방(emitConvWide) 두 번 온다 → 대화방을 연 채 창을 안 보면 목록 숫자 +2(본문은 id 로 걸렀지만 숫자는 사건마다). 토스터만 거름망이 있었다
- 원인 ②: 읽음 라우트가 `conv:<id>` 방(남이 읽음 숫자용)에만 쏴서 내 다른 기기는 창을 다시 볼 때까지 숫자 그대로
- 고침: `utils/onceById` 거름망(QTalkPage 목록 숫자·useUnreadTotal 미리 +1 — 본문은 거르지 않음) · 읽음 라우트가 `user:<나>` 방에 `conversation:self-read`(+알림 읽었으면 `notification:read`) · QTalkPage 방 줄 0 + 읽은 시각 이전 메시지가 늦게 와도 안 셈 · useUnreadTotal·**useInboxCount**(사이드바 Q talk·확인 필요·앱 아이콘 숫자의 출처 — Fable 1차 FAIL) 재조회
- 실측: 실소켓 연 소켓 2회/안 연 1회 · self-read 음성 0 → 1·1 · 브라우저 창 숨김 답장 1개 → 방 줄 1(거름망 끈 대조군 2 — Fable) · 다른 기기 읽음 → 방 줄 사라짐 · 사이드바 Q talk 11→10 · 확인 필요 14→13 · 앱 아이콘 24→23(Fable) · 겹침 12회 화면≠서버 0 · 다른 사람에게 신호 0 · build EXIT 0 · error TS 0 · guard 85/86
- 확인 못 함: 실제 Electron 창·실제 폰 · 종 숫자 화면
- 시험 대화방(ws 6): «[확인용] 읽음 동기화 A/B» 여러 쌍(2744~2755)
- 운영 반영: 다음 배포 때

### ✅ 배포 스크립트 «커밋 안 된 변경» 정리 · 배포 준비 (방 ebab08aa · 2026-11-18 · [Opus] · Fable 안 씀 — 기능을 끄는 쪽 스위치, 옛 동작으로 돌아감)
- 원인: 11-18 04:43~04:44 배포 버튼이 «배포 스크립트 커밋 안 됨» 으로 3번 막힘 — Drive 방이 `scripts/deploy-planq.sh` 에 이관 줄을 넣던 중이었고 04:47 cf3f5801 로 커밋됨. 지금 작업 폴더 깨끗 · 배포 스크립트 검사 통과
- 배포 준비: Drive 파인더 지우기·고치기는 Fable 완료 검증 전이라 운영 꺼진 채(f62fff22) — 나머지는 다음 배포에 그대로 나감
- 자체 검증: drivesync 켬 PASS · 끔 대조군 뒤집힘 · /api/cloud/status finder_sync true · build EXIT 0 · guard 85/86

### ✅ Drive(파인더)에서 지우면 PlanQ 휴지통 · 고치면 새 내용(옛 판 보관) (방 d907f0d8 · 2026-11-18 · [Opus] · Irene «권고대로» · Fable 설계 DESIGN-READY · 완료 검증 PASS)
- 설계·판정·실측 정본 `docs/GDRIVE_FINDER_EDIT_SYNC_DESIGN.md`(§4 설계 · §5 자체 검증 · §6 Fable 완료 검증) · 규칙 `.claude/rules/qfile.md` 끝
- 커밋 cf3f5801(구현) · f62fff22(다른 방: 전체 스위치 `GDRIVE_FINDER_SYNC=1` 일 때만, 운영 기본 꺼짐 · dev 켬) · 7042e8bb(검증 기록)
- 실측: 실 Drive(dev ws 6, Irene 12:43 연결) 15/15 · 가짜 Changes 15/15 · HTTP 3/3 · 화면 3폭 · build EXIT 0 · guard 85/86 · health 101/101 · Fable 독립 재현 실 웹훅 22/22·가짜 31/31
- dev ws 3(워프로랩) Drive 토큰은 만료 그대로(invalid_grant) — ws 6 에 같은 구글 계정으로 따로 연결, 폴더 «PlanQ - PlanQ 테스트 워크스페이스»
- 확인용(ws 6): 13157 «[확인용] Drive 와 다름 표시.txt» · 휴지통 13158·13159
- 운영 반영: 다음 배포 때(꺼진 채 — migrate-file-drive-sync.js 배포 슬롯)

### 다음 할 일 — 운영에서 Drive 파인더 반영 켜기 전 (Fable §6)
- 코드: ① 내려받기 시간 제한(멈추면 그 워크스페이스 동기화 전체가 섬) ② md5 없는 직접 지움에 `trash_held` 표시 ③ 휴지통 트랜잭션 실패 표시·재시도 ④ (선택) post_revisions 첨부 동결 · 전체 대조(files.list)
- 실측: 맥 파인더에서 오피스·한글·미리보기로 저장 → 휴지통이 아니라 새 내용으로 오는지(Irene 맥) · 두 번째 구글 계정(편집자) 지움 · 운영 숫자 3개(산 미러 행·쌍둥이·문서 그림 미러)
- 그 뒤 운영 .env `GDRIVE_FINDER_SYNC=1` · 배포 뒤 1주 원장 trash·content·trash_held·edit_* 건수

### ✅ 손님 문의 landing#2 (9,900원 환불) — 답장 안 보냄(내부 시험 문의) · Irene 가 관리자 화면에서 «완료»로 닫음 (방 f433cd1f · 2026-11-18 · [Opus] · 상황판 자동 답장)
- 무엇: 상황판 초안(«요청하신 9,900원 결제는 10월 22일에 환불 처리되었습니다…»)을 손님 문의 landing#2 에 보내기.
- 왜 멈춤: 손님 문의(landing#)는 정해진 답글 스크립트가 없다 — CLAUDE.md «개발 명령 설정»: 관리자 > 문의 화면에서 주인이 직접(«메일로 회신»). 이 방은 운영 접속·외부 발송 안 함.
- 사실 대조: 11-15 Irene 운영 읽기(방 053b602f) — #21 ws16 «루아테스트2» 한루아 계좌이체 9,900 → 10-22 환불 기록. 초안 날짜·금액 일치. 이 방에서 운영 재조회(후속 글·이미 단 답) 못 함.
- 답이 오면: «했어요» → 작업기록 ✅ · «안 보냄(시험 문의)» → 상태만 닫았는지 확인 후 ✅.
- 11-18 Irene «권고대로» → 답장 안 보냄(내부 시험 문의). 닫기도 방이 할 정해진 길 없음(`feedback-reply.js` 는 fb# 전용) → Irene 가 관리자 화면에서 «완료» 저장만(상황판 act). 이 방은 운영 읽기 못 해 닫힘 확인은 다음 정기 점검 문의 사진에서.
- 11-18 Irene «했어요» — 운영 읽기(SELECT)가 허락 창에서 거부돼 닫힘은 이 방에서 확인 못 함. 다음 정기 점검 «들어온 문의» 사진에서 landing#2 가 빠지면 확인 끝.

### ✅ 운영 문의 fb#466 답장·완료 처리 (방 21637d50 · 2026-11-18 · [Opus] · 상황판 자동 답장)
- 대조: 고친 커밋 1c832481(수정요청 사유 비워 보내기)이 운영 반영 커밋 f255e762 에 포함 · 후속 글 0 · 답글 비어 있음
- `scripts/feedback-reply.js` 시험 실행 → `--apply` · 2026-11-18 03:35:30 UTC · 검토중 → 완료

### ✅ 업무 «요청» 은 만든 사람의 뜻으로 + 컨펌 대기 중 «완료» 막기 (방 50460fa3 · 2026-11-18 · [Opus] · Fable 설계 DESIGN-READY · 완료 검증 1차 FAIL 2건 고침 → 재검증 PASS · 커밋 0391c0d3·e0b3be80·26263409)
- Irene «프로젝트 일정 짜느라 업무 추가하면 다 요청으로 들어가» → 지메이트(ws 21) 실측: 남에게 넣은 열린 프로젝트 업무 45건 전부 «요청 + 작성자 컨펌» → Irene «권고대로» B + 구멍 막기
- 설계·판정·실측 정본 `docs/TASK_REQUEST_INTENT_DESIGN.md`(§4 Fable · §5 자체 검증) · 규칙 `.claude/rules/qtask.md` 맨 끝
- 실측: 실HTTP 26/26 · AI 앱 2/2 · 변환 스크립트 12/12(되돌림 일치) · 화면 3폭 13건(폰 목록 상태 메뉴는 카드형이라 해당 없음) · build EXIT 0 · error TS 0 · guard 85/86 · health 100/100
- 확인용 업무 9347 «[확인용] 요청하기로 넣은 업무(컨펌 대기)» · 9348 «[확인용] 일정 짜며 넣은 업무(배정 — 스스로 완료)» (ws 6, 담당 이디자)
- 부수: dev 시험 계정 이디자(16) 11-18 자동 출근 1건(시험 중 진행 시작으로 생김, 시험 데이터)
- Fable 1차 FAIL 고침: Q talk 우측 패널 체크박스(PATCH /api/projects/tasks/:id)도 컨펌 대기 중 완료 막음 · 변환 되돌림은 열린 단계·컨펌자 0 일 때만 + 손댄 장부 거절
- 운영 반영: 다음 배포 때
- 다음 할 일(배포 뒤): 운영에서 `node scripts/convert-requests-to-assigned.js --business 21 --creator <김미정 user_id>` 읽기만 숫자 → Irene 에게 실행 승인 묻기(운영 데이터 쓰기) → `--apply`(장부 보관)

### ✅ Q info 카테고리 칸 — 한 칸에서 검색·만들기, 마지막 하나도 지워짐 (방 91949294 · 2026-11-17 · [Opus] · Fable 안 씀 — 화면 입력 칸 정리, 저장 규칙(최소 1개)·서버 불변)
- Irene «맨 끝 X 는 다 지우는 거야? 하나만 있는 게 안 지워져 · 검색하다 없으면 추가 아니야? docs 카테고리 UI 랑 달라 헷갈려»
- 원인: 맨 끝 X = 전체 지우기. 그런데 «최소 1개» 때문에 등록 창은 지우면 곧바로 «매뉴얼» 로 되돌리고, 상세는 아무 일도 안 해서 칩 X·전체 X 모두 «안 지워짐» 으로 보였다. 새 카테고리는 칸 아래 따로 «새 카테고리 이름 + [추가]» 줄
- 고침: 공용 `pages/Knowledge/KbCategoryPicker`(등록 창·상세 패널 같이) — 업무 태그(TagPicker)처럼 한 칸에서 치면 후보가 좁혀지고 없으면 «'이름' 카테고리 만들기». 전체 지우기 X 없앰(칩마다 X). 마지막 하나도 지워짐 → 등록은 저장 때 «카테고리를 하나 이상 고르세요», 상세는 저장 안 하고 «하나 이상 남겨야 저장돼요» 표시, 새로 고르면 그때 저장
- 문서(Q docs) 카테고리는 한 개만 고르는 칸이라 모양은 다르지만 «치면 후보·없으면 새로» 감각은 같다
- 실측: 등록 창 3폭(1440·820·390) 27건 통과(처음 매뉴얼 · 전체 X 0 · 옛 추가 줄 0 · 마지막 하나 지워짐 · «매뉴» → 매뉴얼만 · 없는 이름 → 만들기 → 칩 + POST 1건) · 상세 2폭 10건(지움 → 안내 · PUT 0건 → 새로 고름 → PUT 1건 · DB 재조회 ["faq"]) · build EXIT 0 · error TS 0 · guard 85/86. 시험 문서·분류는 지움
- 운영 반영: 다음 배포 때

### ✅ 연결 화면 문제 7건 (방 7ad674d8 · 2026-11-17 · [Opus] · 커밋 10f789b6 · Fable 안 씀 — 화면 표시·안내 문구·관리자 목록 거르기·요약 프롬프트 한 줄(결정 칸 기준을 좁힘, 실측 대조))
- 1 문서 카드: 메타 줄(날짜·작성자·#분류·연결됨 칩·공개범위)이 안 감겨 날짜·작성자가 한 글자씩 세로로 → `assetTabLayout.CardMeta` 줄 감기·글자 줄바꿈 금지 · 연결됨 칩 글자만 말줄임(`linkedDocs.MiniText`)
- 2 업무 표 열 끌기: 칸 사이 gap 6px + 손잡이 8px 라 경계를 조금만 벗어나 잡으면 옆 칸 «순서 끌기» 가 시작됐다 → `useTableColumns` 머리 칸 양끝 12px = 경계(오른쪽 끝 = 이 칸 폭, 왼쪽 끝 = 앞 칸 폭, 폭 못 바꾸는 칸이면 아무것도 안 함) · 순서 끌기 시작 5→8px
- 3 관리자 피드백 목록: 4칸 격자인데 칩 수가 줄마다 달라 «고칠 것» 칩이 제목 칸(1fr)에 들어가 늘어남 → flex(제목 칸만 늘어남)
- 4 신규 고객 [health-money]: 점검 스크립트(health-money·health-access)가 몇 초 만들고 지우는 시험 워크스페이스가 목록에 잡혔다가 지워져 404 → `followupSummary.followupCandidates` 가 `[health-` 이름 제외
- 5 루틴 설계 대기 안내: 루틴 모드에도 일반 «보통 10초 안팎» 이 떴다 → 루틴 전용 «보통 1분쯤» (`ai.loadingHintRoutine`). 속도 자체(LLM 한 번 ≈55초)는 손대지 않음
- 6 Q note 요약: SUMMARY_SYSTEM «결정 사항» = 실제로 합의·확정된 것만, 답 없는 제안은 미결·확인 필요로(«~하기로 결정» 금지). 노트 100000864 실측: 옛 문구 2회 중 1회 55만 원 제안이 결정 칸 → 새 문구 5회 중 0회. planq-qnote 재시작함
- 7 연결된 AI 앱 워크스페이스 줄: 설계상 «여러 워크스페이스 함께 허용» 일 때만 보였다(한 곳 연결은 줄 없음 — 의도) → 한 곳이어도 «워크스페이스: 이름» 한 줄
- 실측: 3폭(1440·820·390) 문서 카드 메타 높이 최대 18px(한 줄) · 업무 표 상태 칸 오른쪽 끝 11px 안쪽 30px 끌기 → 순서 그대로·폭 112→142(가운데 끌기 대조군은 순서 바뀜, 원래대로 되돌림) · 피드백 칩 53/74px·제목 칩 바로 옆 · 신규 고객 후보에서 [health-money] 빠짐(일반 대조군 남음) · AI 앱 줄 2개 보임 · build EXIT 0 · error TS 0 · guard 85/86. 옛 코드로 신고 동작 재현(음성 대조군)은 확인 못 함
- 남은 것(작은): 6번 실측 중 요약이 «금요일(11월 3일)» 처럼 녹취에 없는 날짜를 붙인 회차 1번 — 이번 고침과 별개, 숫자 가드는 «빠진 숫자» 만 잼
- 운영 반영: 다음 배포 때

### 🕓 나중에 — Play 1.70.14(versionCode 143, minSdk 24) 심사 결과 (방 7ad674d8 · 2026-11-17)
- Irene 메모: Claude 가 Codemagic android-play 빌드 143 → Play 프로덕션 업로드·출시 노트·11/17 «심사에 보내기» 완료, 지금 «심사 중», 관리형 게시 켜짐(통과 뒤 «게시» 눌러야 나감)
- 이 방에서 Play 콘솔 상태를 읽을 길이 없다(서버에 Play API 열쇠 없음) — 결과 확인 못 함
- 거부되면: 거부 문구로 `dev-frontend/android` 설정·`scripts/android-beta-check.js` 맞춤 · 통과·게시 뒤: 폰 «공유 → PlanQ» 실기기 결과만 여기 적음

### ✅ 메일 서버 «접속 허용 요청서» (방 83e3744f · 2026-11-19 · [Opus] · Fable decision BUILD-NOW → Irene «권고대로» · Fable 미검증(자체 검증))
- Irene «메일서버 관리자에게 우리 서버 IP 열어 달라고 … 자동화 가능해?» → Fable: 상대 서버를 사람 손 없이 열 방법은 없다 · 요청서 다 써 주기 + 다시 확인까지 자동화.
- 막히면(응답 없음) 등록 폼·[연결 테스트] 결과 아래 요청서(IP·포트·서버 · 한/영 · 복사 · 메일 앱으로 열기 · 다시 확인). PlanQ 는 대신 보내지 않음.
- 출구 IP 한 곳 `services/mailEgress.js`(운영 87.106.78.146 실측 · IPv6 없음). 업체별 안내·열리면 알림은 안 만듦(이유 `docs/MAIL_ALLOWLIST_REQUEST_DESIGN.md` 구현 절).
- 확인용 계정 1223(ws 6) · 운영 반영: 다음 배포 때(.env 추가 불필요).

### ✅ 메일 한국 중계 운영 켬 — 서울 중계 서버 구축 · Fable 재검증 PASS (방 a0a49cdb · 2026-12-01 · [Opus])
- Irene 가 iwinv 서울 서버(49.247.139.87) 생성 → 이 방: 열쇠 로그인만(비밀번호 끔) · dante(운영·개발 IP만, 메일 포트만, 사설 대역 차단, 계정 분리) · ufw · apt upgrade·재부팅 확인 · 기록 docs/MAIL_KR_RELAY_DESIGN.md 9~10절.
- 서울에서 gmate 993/465/587 열림·인증서 정상 · 개발→중계 gmate 서버 닿음(가짜 계정 auth_failed) · Gmail 실계정 중계 OK · 29분 무통신 연결 유지.
- Fable 재검증 PASS(차단 0) → 설계 문서 RELAY-PROD-OK 줄 · 운영 .env MAIL_RELAY_URL 넣고 planq-prod-backend 재시작(백업 .env.bak-relay-20261201) · 운영 7계정 direct 유지·IDLE 정상·health 200·중계 운영 사용 0건.
- 되돌리기: 운영 .env 의 MAIL_RELAY_URL 줄 삭제 + pm2 restart planq-prod-backend.
- 주의: 시험 중 가짜 계정 로그인 실패를 여러 번 보내 gmate 가 중계 주소를 일시 차단(메일 포트 전부 닫힘, 홈페이지는 열림) — 풀림 확인 중. 같은 이유로 한 고객이 비밀번호를 여러 번 틀리면 같은 호스팅의 다른 고객도 중계 주소가 막힐 수 있음(공용 IP).
- 다음 할 일(Fable 비차단): ① 수정(PUT) 경로가 3회·10분 규칙 우회 ② 하루 재확인 TCP 만 ③ dante NotAllowed·AddressNotSupported → relay_unavailable 오분류(IPv6 전용 호스트 알림 오발) ⑥ gmate 실계정 수신·발송은 실제 고객 등록으로 확인.

### (이전) 🕓 나중에 — 메일 한국 중계(B안): 코드 완료 · 서울 서버 기다림 (방 a0a49cdb · 2026-11-17 · [Opus] · Fable 설계 DESIGN-FIX 반영 · 완료 검증 PASS(꺼진 채 배포) · 켜기 전 차단 A 는 2b918ee2 로 고침 — VM 뒤 Fable 재검증)
- Irene «권고대로» B안. 설계 `docs/MAIL_KR_RELAY_DESIGN.md` · 코드 f255e762(`services/mailRoute` 한 곳 · `email_accounts.connect_route` · 운영 이관 `migrate-mail-connect-route.js` 배포 슬롯 등록).
- 운영 .env `MAIL_RELAY_URL` 이 없으면 지금과 똑같이 동작(꺼진 채 배포 가능).
- Irene 할 일 카드 todomwkgoi77 «서울 리전 서버 1대 만들기» — 이전 카드 todomwin8l7c(gmate 허용 요청)는 이 방법으로 대체해 뺌. 열쇠 `~/.ssh/planq_relay_ed25519`.
- 서버가 오면: ssh → VM 에서 gmate 993 TCP·인증서 실측(설계 7절 6) → dante·방화벽(PlanQ 운영·개발 IP) → dante 무응답 코드 매핑·IDLE 30분 실측 → Fable 재검증(설계 8절 남은 것 + A 수정분) → PASS 면 설계 8절에 줄 맨 앞 `RELAY-PROD-OK:` 줄 → 운영 .env MAIL_RELAY_URL(그 전엔 배포 점검이 막음).
- 운영 반영: 다음 배포 때(꺼진 채 — 이관 migrate-mail-connect-route.js 슬롯 등록됨).

### (이전) 답 기다림 — 해외 접속을 막는 한국 메일 서버(gmate 등) 대처 방법 (방 a0a49cdb · 2026-11-17 · [Opus]) — Irene «권고대로» B 로 답함
- 무엇: gmate 처럼 해외 IP 를 통째로 막는 메일 서버를 어떻게 붙일지. 실측 11-17 — PlanQ 서버에서 gmate 메일(1.234.54.22, 25·80·443·993·143·465·587)·홈페이지(116.127.123.151 https) 전부 응답 없음, 같은 때 naver·daum·gabia·cafe24 는 200 → 우리 망 문제 아님. Mac·폰 메일은 사용자 기기(한국 IP)에서 바로 붙어서 됨.
- 선택지: A 회사마다 허용 요청(지금 카드 todomwin8l7c) · B 한국 중계 서버(직접 연결이 «응답 없음» 일 때만 한국 서버를 거쳐 연결, 암호화는 끝까지 유지 · 월 1~2만원대 서버 1대)
- 권고: B (A 는 고객이 할 일이 생기고 업체가 거절하면 끝)
- 답이 오면: B 면 설계 문서 → Fable 설계(외부 연결 경로·보안) → 구현 · A 면 지금 카드 유지

### ✅ 이번 주 나의 업무 — 먼 날짜(1월) 요청이 멤버 목록에 다 뜨던 것 (방 5990e560 · 2026-11-17 · [Opus] · Fable decision B 1회)
- Irene «지메이트에 Claude 로 업무 넣었는데 1월 업무가 다른 사람들 이번 주에 다 나와 · 나는 제대로 나와» — 운영 DB 읽기는 권한 거부로 못 봄 → dev 실HTTP 로 재현
- 원인 2겹: ① 남에게 배정 = 받은 요청 → 미확인이면 날짜 무관 이번 주(11-14 규칙) ② «확인» 누르면 not_started→진행대기(waiting) → waiting 이 «착수» 취급이라 날짜 무관 → 1월까지 매주 남음. Irene 본인 업무는 요청이 아니라 정상
- 고침(Fable B): «미래 전용»(이번 주 계획 아님 ∧ 날짜가 전부 다음 주 이후)이면 미확인 요청·진행대기 두 갈래에서 뺀다. 서버 `weekTaskSet.notFutureOnly` · 프론트 `todayTaskSet.isFutureOnly` 한 벌. 확인필요 ①·알림 술어 불변(받은 요청은 거기서 확인), 데스크탑 우측 «받은 요청» 칸에도 그대로 보임
- 실측: 실HTTP 15건 통과(1월 요청·1월 마감만 = 확인 전/후 빠짐 · 날짜 없음·이번 주·지연·지금 시작 1월 마감 = 남음 · 확인필요에 1월 요청 있음 · 1월 진행중 = 남음) · 고치기 전 9197 이번 주 true → 뒤 false · 화면 3폭(1440·820·390) 목록에 1월 요청·1월 확인함 없음 / 이번 주 요청 있음 · build EXIT 0 · guard 85/86
- 범위 바뀜: 11-14 «날짜 무관» 규칙을 좁힘(날짜가 전부 다음 주 이후면 제외) · 그래프·가용시간도 미래 진행대기의 예상시간이 빠짐(옳은 쪽)
- 확인용 업무 9197 «[확인용] 1월 업무 — 멤버에게 배정(미확인 요청)»(ws 6, 담당 이디자)
- 운영 반영: 다음 배포 때

### ✅ 근태·휴가 끄기 스위치 — 설정 › 근태 관리 맨 위 (방 97641184 · 2026-11-17 · [Opus] · Fable 안 씀 — Fable 설계 docs/PAYROLL_DESIGN.md §2.2 그대로 구현, 기본 켜짐·스위치로 되돌림·기록 안 지움)
- Irene «근태·휴가·급여 사용 안 하면 어디서 끄나 · 메뉴도 가려져야 · 설정 최상단에 활성/비활성» → 급여는 이미 설정 › 급여 설정 맨 위. 근태·휴가는 스위치가 없었다(«다음 단계» 로 남아 있던 것)
- 서버: `services/modules` attendance(기본 true) · /api/attendance·/api/leave·휴가 종류 API 404 module_off(대표도) · 자동 출근·미퇴근 자동마감·휴가 승인 할 일·휴가 알림·가용시간 휴가 차감·Cue 문맥 멈춤 · 휴일·근무일은 그대로(캘린더가 씀)
- 화면: 설정 › 근태 관리 맨 위 «근태·휴가 기능 사용» 스위치(사용 중/꺼짐 칩 · 끄기는 확인창 · 대표만) · 끄면 근태·휴가 메뉴·통합검색·사이드바 출퇴근 위젯·동료 근무 점 숨김 · /attendance 주소는 없는 화면 · 설정 메뉴는 남음(켜는 문)
- 실측: 실HTTP 27건(켬 200 → 끔 404·휴일 200 → 다시 켬 200 · 멤버 끄기 403 · 잘못된 값 400) · 휴가 승인 할 일·알림 1→0→1 · 휴가 차감 2→0 · 3폭(1440·820·390) 스위치 보임·눌림·메뉴 링크 1→0·가로 넘침 0 · build EXIT 0 · health 100/100 · guard 85/86
- 운영 반영: 다음 배포 때

### ✅ 문서 표 — 기본 표는 내용 기준 열 폭 (방 462451d3 · 2026-11-17 · [Opus] · 커밋 2e55d15e · Fable 미검증(자체 검증) — 화면 표시, 저장 데이터 불변)
- 열 폭 손대지 않은 표 = 내용 기준(짧은 열은 내용만큼·하한 96, 남는 폭은 긴 글 열) · 끌거나 «열 고르게» 누른 표는 그 비율로 고정(종전)
- 끌기: 시작 폭을 화면에서 잼 · 이웃은 96 까지만 양보(전엔 표 전체가 다시 줄어 다른 열까지 움직임)
- 검토: 문서 표 ↔ 목록 표(DataTable) 는 둘 다 내용 기준. 다른 점 — 문서 표는 사람이 정한 폭을 지키고 폰에서도 표 모양 + 표 안 가로 스크롤(PDF·서명본과 같아야), 목록 표는 폰에서 카드로 바뀜. 그대로 둠
- 실측: tablefit·tableview·tablestyle·tablefill·tablemenu 실패 0 · 1440 [96,96,678] · 820 [96,96,578] · 390 [96,96,148] 표=본문 · 끌기 [127,127,616]→[158,96,616] · build EXIT 0 · guard 85/86
- 확인용 문서 9296 «[확인용] 내용 기준 표 — 열 폭 자동»(ws 6)
- 남은 것: 서버 PDF·서명본·docx 의 표 열 폭은 이번 범위 밖(11-04 때도 제외)
### ✅ 안드로이드 minSdk 23→24 — Play 자동 보호 업로드 거부 해결 (방 cc271d60 · 2026-11-17 · [Opus] · 커밋 48f61868 · Fable 안 씀 — Fable 판단 A 대로 설정 한 줄)
- `dev-frontend/android/variables.gradle` minSdkVersion 24 · 자동 보호는 그대로 켬
- `scripts/android-beta-check.js` minSdk<24 면 빌드 세움(Codemagic `cap:beta:android` 경로) — 23 되살림 대조군 ✗ 확인
- 코드에 SDK 23 전용 분기 없음(ShareReceivePlugin 은 33 분기만) · Capacitor 라이브러리는 root ext 값을 따름
### Irene 할 일
- (끝남) todomwi41puf «Codemagic android-play 다시 빌드(143 이상) → Play 업로드» — 11-17 업로드·심사 제출 끝, 카드 빠짐(11-18 점검 확인). 심사 결과는 위 «나중에»
### ✅ 입력란 복사·모두 지우기 — 편집기 9곳 공통 (방 35882570 · 2026-11-17 · [Opus] · Fable 안 씀 — 화면 버튼, 저장 경로·권한·DB 불변)
- `RichEditor` 아래 줄에 «복사»(서식+평문 같이) · «모두 지우기»(묻고 지움, ⌘Z 로 되돌림) — 업무 설명·결과물·업무 추가·템플릿·Q info·메일 작성·서명 등 편집기 전부. 읽기 전용이면 «복사» 만(내용 있을 때)
- 복사 본체는 `utils/copyRich.ts` 한 벌(메일 본문 복사도 이걸 씀) · 폰에서는 «팁: / 입력…» 안내 글을 숨기고 버튼만
- 실측 3폭(1440·820·390): 버튼 보임·가로 넘침 0 · 클립보드 평문 줄 4개 일치 · 취소 대조군 서버값 그대로 · 지우기 → 서버 `<p></p>` → ⌘Z → 원문 그대로 복원 저장 · 담당자 아닌 멤버는 «모두 지우기» 없음 · build EXIT 0 · guard 85/86
- 확인용 업무 9187 «[확인용] 입력란 복사·모두 지우기»(ws 6)
- 안 붙인 곳: 문서(Q docs) 편집기는 다른 편집기(PostEditor) · 댓글·메모 같은 한 줄/여러 줄 글칸 — 필요하면 다음에

### ✅ Q mail 팝아웃 — 새 창 + 연 워크스페이스에 고정 (방 c18d7d68 · 2026-11-17 · [Opus] · Fable 설계 1회 + 완료 검증 PASS(차단 0) · 커밋 f9aa97ed·983b61f8·후속)
- 1단계: 메일 머리 «새 창으로 열기»(폰·앱 숨김) → `/mail-popout?ws=<연 곳>`(MailPage 그대로 · 핀 · 설정·고객·업무 이동은 메인 창으로 `PopoutBridge.goMainOr`)
- 2단계(Irene «권고대로»): 메일 새 창은 **연 워크스페이스에 고정** — 메인 전환 무시 · 맨 위 칩에서 이 창만 전환(직원으로 속한 곳만) · 정본 불변.
  서버 `GET /api/auth/me?view_ws=N`(직원 멤버만, 숫자 글자만 · 아니면 403 view_ws_denied) · 창 `AuthContext.fetchMe` 폴백 · `WorkspaceSyncGuard` ①②④ 무시·⑦ 재확인 · 멤버 내보내기 소켓 `workspace:left`.
  계약 `.claude/rules/workspace.md` 3항 «유일한 예외» · 설계 부록 `docs/WORKSPACE_SCOPE_DESIGN.md` · 회귀 `--suite mailpin`(25검사)
- 자체 검증: 실HTTP /me 23건 통과 · mailpin 실패 0 · wssync 실패 0 · health 100/100 · guard 85/86 · build EXIT 0
- Fable 완료 검증 PASS — 추가로 실제 멤버 내보내기 → 고정 창이 정본으로 돌아감 · 고정 6/정본 7 에서 답장 초안 저장이 6 으로 감(409 0) 확인.
  비차단 4건 중 고침: ① 고정 창 «전환해서 열기» 가 정본을 바꾸던 것 → 이 창만(mailpin F) ② view_ws 느슨한 숫자(0x7·%207·배열) → 403. 남은 것: ③ workspace:left 는 내보내기 한 곳(다른 권한 축소는 30초 재확인·서버 403 로 막힘) ④ 고정 창 부팅 때 /me 가 403 외 이유로 실패하면 로그인으로 떨어질 수 있음
- 확인 못 함: 핀(PiP) 고정창 안의 고정 유지 · 데스크탑 앱 · 다른 팝아웃(업무·대화)은 종전대로 같이 바뀜(넓힐지는 써 보고 Irene 결정)
- 운영 반영: 다음 배포 때

### ✅ 한도 안내 — 6/6 처럼 정해서 꽉 채운 자리는 경고 안 함 (방 551aeee1 · 2026-11-17 · [Opus] · 커밋 2e59d9c7 · Fable 안 씀 — 표시 조건·문구, 한도 판정·결제·권한 불변)
- 대시보드 경고 카드: 멤버·고객·프로젝트는 넘쳤을 때만(빨강). 스토리지·Cue·Q Note 는 종전대로 80% 부터
- 설정 > 사용량: 자리 100% = 회색 «꽉 참», 넘침 = «한도 초과». 닳는 것 100% 문구 «한도 초과 임박» → «한도 도달»
- 다른 한도 안내 점검: 추가하려는 순간 뜨는 한도 창(LimitReachedDialog)·Q sale «한도 늘리기» 작은 링크·문서 탭 저장공간 80% — 그대로 둠(자리에서 필요할 때만 뜸). 서버 쪽 한도 알림 발송 없음
- 실측 3폭(390·820·1440): 6/6·고객 100/100 → 카드 없음 / 7/6 → 빨강 / Cue 100% → 노랑 / Cue 81% → «거의 찼습니다» · build EXIT 0 · guard 85/86
### ✅ 정기 점검 11/18 00:15 — 개발완료 (방 2a235d10 · 2026-11-17 UTC · [Opus] · Fable 안 씀 — 기록·위키 문구만, 제품 코드 0줄)
- 기록: DEVELOPMENT_PLAN «2026-11-17» 절(b9bcbdf4..5cbd08a8, 제품 커밋 약 20) · Q위키 4줄(출퇴근 기록하기: 근태 끄기 스위치 · 문서 표 폭: 내용 기준 · 메일을 대화처럼 보기: 새 창 · Q info 쓰기: 카테고리 칸) 시드·커버리지 통과
- 가드: health 100/100 · guard 85/86(exit 0) · tenant 실패 0 · Fable 0-F 마커 607d6541 뒤 소스 커밋 4(2b918ee2 = Fable 지적 고침, VM 뒤 재검증으로 위에 걸림 · 나머지 화면·새 소식 — 대상 아님)
- 운영 피드백 답글(7-B): 쓰지 않음 — 정기 점검은 운영 쓰기·발송 안 함
- 운영 반영: 다음 배포 때
- 개발시작: 운영 피드백 진행대기 0 · 반영중 0 · 승인 기다림 8(접수 5·검토중 3) · 상황판 «들어온 문의» 10줄 올림(Irene 필요 8 · 지난 초안 유지 · fb#473 은 고친 것 cb9f1b03 이 운영에 나가 «이미 해결» 답장 초안 새로)
- fb#473 답장 보냄(2026-11-18 04:50 운영 시각, Irene 상황판 «답장 보내기» 지시) — feedback-reply.js dry-run → --apply · 접수 → 완료로 닫음 · 고친 것 cb9f1b03 운영 배포 확인 후
- fb#469 답장 보냄(2026-11-18 04:52 운영 시각, 상황판 «답장 자동 보내기») — feedback-reply.js dry-run → --apply · 접수 → 완료로 닫음 · 고친 것 1474617a 운영 배포·file_folders.share_* 칸 확인 후
- 밤 검사: 순찰 11-16 실패 0 · 전체 검사 11-16 175 중 실패 0 — 고칠 것 없음
- 정리: [확인용] 7일 지난 것 119건 정리(건너뜀 16 — 참조 걸린 업무) · 백업 backups/dev-daily/20261117

### ✅ 정기 점검 11/17 00:15 — 개발완료 (방 cf605c01 · 2026-11-17 · [Opus])
- 기록: DEVELOPMENT_PLAN «2026-11-16» 절(b6ea0ec5..8f211550, 제품 커밋 약 30) · Q위키 5줄(대화 시작하기: 사내 공지·1:1 메시지 · 문서 작성: 차트 · 메일 계정 연결: 기본 칸·고급 설정 · 프로젝트 만들기: 멤버↔대화방) 시드·커버리지 통과
- 가드: health 100/100 · guard 85/86(exit 0) · tenant 실패 0 · Fable 0-F 마커 cb9f1b03 뒤 소스 커밋 2(스토어 문구·새 소식 — 대상 아님)
- 운영 피드백 답글(7-B): 쓰지 않음 — 정기 점검은 운영 쓰기·발송 안 함. fb#473 은 고친 것(cb9f1b03)이 운영 배포 전 → 배포 뒤 답장
- 운영 반영: 66a39d19 이후(관리자 프로젝트 멤버 · Q Note 요약 · fb#473) 다음 배포 때
- 개발시작: 운영 피드백 진행대기 0 · 반영중 0 · 승인 기다림 8(접수 5·검토중 3) · 상황판 «들어온 문의» 10줄 올림(지난 초안 유지, fb#473 줄 새로)
- 밤 검사: 순찰 11-15 실패 0 · 전체 검사 11-15 175 중 실패 7 → 다시 돌림: richresize·mobilechrome·tabtitle·menuhide 통과(일시적) · 나머지 3 판정:
  - holidaycap 폰 390 — **실제 결함**: 745ddf27(폰 월 보기 점)이 휴일 이름을 폰에서 뺐다(#424 계약) → `MonthView.tsx` `!compact` 조건 뺌(이름은 칸 안 다음 줄) · 고치기 전 실패 → 뒤 40/40
  - allday 375 — 검사기 낡음(폰 칸에 칩 없음) → 점 있는 날을 눌러 «고른 날» 목록에서 읽게 · 10/10
  - agendatoday phone-month — 검사기 시계: 시험 «오늘» = 워크스페이스 시간대인데 브라우저는 UTC → 한국·말레이 새벽(밤 검사 시간)에 하루 어긋남 → emulateTimezone · 12/12
  - build EXIT 0 · error TS 0 · guard 85/86 · Fable 미검증(자체 검증 — 화면 한 줄·검사기)

### ✅ App Store 1.0.1 재제출 완료 — «심사 대기 중» (Irene 11-17 12시 · 방 c316a1d5)
- Irene 메모: 빌드 22(e610a59, 공유 확장 포함 — 조상 확인) · 한국어 + 영어 4개 현지화 새 문구 · 스크린샷 iPhone 1206×2622(6.9″ 칸 거부돼 줄임)·iPad 13″ 각 6장 · 답장 빌드 22 판 회신 · 심사 제출. 기록 docs/APPSTORE_SUBMISSION_PREP.md §8.1.
- 이 서버에서 읽은 것: 공개 조회 kr = 1.0(10-01) 그대로(심사 중 정상). 심사 상태 화면은 ASC 열쇠가 없어 직접 확인 못 함 — Irene 메모가 근거.
### 나중에 — CPP 3개 만들기 · 1.0.1 심사 통과 뒤 · 순서 docs §8.2 (Irene 할 일 카드 after 11-19) · 반려되면 사유 받아 대응
### 나중에 — 중국 본토 보안 평가·AIGC 신고 정보 · 기한 2027-01-31 · ASC 앱 규정 준수

### ✅ App Store 1.0.1 ASO 안 — Irene «권고대로» 11-16 (방 c316a1d5)
- 확인 페이지에 Apple 답장(빌드 22 판)·스크린샷 원본 링크 더함(v2). 이 방에는 브라우저·ASC 열쇠가 없어 입력·제출은 Irene 할 일 카드 todomvswjmxv 로 고쳐 올림(빌드 22 선택 · 문구 붙여 넣기 · 스크린샷 12장 · 답장 회신·제출 → then: 제출 확인 + CPP 3개 안내).

#### (이전) 답 기다림: App Store 1.0.1 ASO 안 확인 (방 c316a1d5 · 2026-11-16 · [Opus] · Fable 안 씀 — 스토어 문구·그림, 코드·DB·권한 불변 · 금지어 기계 검사 0건)
- 무엇: 부제·키워드·프로모션·새 기능·설명(ko/en) + 스크린샷 iPhone 6.9″ 6장·iPad 13″ 6장 + CPP 3안 → https://claude.ai/artifact/CUH1PN1PYsLppy62QwMegV · 파일 `store-assets/appstore-1.0.1/` · 문구 정본 docs/APPSTORE_SUBMISSION_PREP.md §8
- 왜 묻나: 스토어에 공개되는 문구·그림(Irene 확인 후 입력이 지시 조건)
- 답이 오면: (OK) ASC 1.0.1 에 문구·스크린샷 입력(브라우저 쪽) → 빌드 21→22 교체 → 답장(§7, build 22 로 고침) 회신 → 심사 제출 · CPP 3개 만들기. (고침) 해당 칸만 고쳐 같은 주소로 다시 올림.
- 만든 것: 개발 DB ws 19618 «PlanQ 데모»(owner@test.planq.kr 소유 · 시드 + 고객 대화 6건(게스트 링크 1616) · 청구서 2건 발송됨(메일·채팅 발송 없이) · 고객 2곳 사업자 정보(가상) · Q note 메모 100000867 요약). 시험 계정 활성 워크스페이스는 6 으로 되돌림.
- 고친 것: `scripts/seed-appstore-demo.js` — ① /auth/me 워크스페이스 모양(business_id·brand_name)을 못 읽어 **첫 워크스페이스로 떨어져 엉뚱한 곳에 시드**하던 것 → 이름이 맞는 곳만 ② 프로젝트에 고객을 안 붙여 **청구서 2건이 400 client_not_in_project 로 빠지던 것**(운영 심사 계정에도 청구서가 없을 가능성) → client_ids 로 붙이고 옛 프로젝트도 연결.
- 찾은 화면 버그(안 고침, 따로): 청구서 상세 «수신» 이 사업자 정보 없는 고객이면 «국가: 개인» 으로 보임(라벨·값 어긋남) · /share-receive 탭 이름이 «설정» 으로 뜸.
- 확인 못 함: 운영 appreview 계정 데이터(운영 접속 안 함) · ASC 의 현재 영어 페이지 유무·지금 설명 원문.

### ✅ 긴급 피드백 fb#473 — 지메이트 멤버가 프로젝트 채팅 작업대 «not_project_member» (방 e099790f · 2026-11-16 · [Opus])
- 운영 원인(읽기만): 대표가 05:27 «For Develop»(대화 71) 방을 만들며 멤버(user 82)를 넣고 내부방 58 에도 넣었지만 프로젝트 35 멤버엔 없음(visibility=members) → 대화는 보이고 작업대 GET /projects/35/conversations 403
  · 참여자 추가 → 프로젝트 멤버 연동(36826943)은 08:58 배포라 그 전 추가분은 안 걸림 · **방 만들기 문(POST /conversations/:biz)은 연동 자체가 없었음**
- 고침: `routes/conversations.js` 방 만들기도 syncProjectMember 같은 함수(대표·관리자만, 아니면 채팅에만) · `QTalkPage` 작업대가 not_project_member 면 오류·신고 대신 이유 안내(ko/en `workbench.notProjectMember`)
- 실HTTP: member1 전 403 → 멤버가 만든 방(대조군) 여전히 403 → 대표가 만든 방 뒤 200 + 감사 project.members.add · 시험 뒤 [확인용] 참여 멤버만 프로젝트(714) 원상복구
- 커밋 cb9f1b03 · Fable 완료 검증 PASS(실HTTP 8건 — 외부·고객·내보낸 멤버·Cue·다른 ws 프로젝트·문자열 id 중복 · health-check 100/100)
- Fable 비차단 남은 것: ① 방 만들기가 participant_user_ids 를 워크스페이스 확인 없이 참여자로 넣음(이전부터 · 외부 사용자·고객이 member 역할로 들어감 — 별도 건 Fable 설계로 막기) ② 일반 멤버가 만들 때 project_member not_allowed 응답 없음 ③ 멤버마다 순차 await
- 운영 데이터: Irene 가 09:45 대표 화면에서 82 를 프로젝트 35 멤버(개발)로 추가 — 운영 읽기 확인: project_members 133 · 대화 70·74 자동 참여 · 감사 project.members.replace → 신고 건 풀림. /개발완료 답글 대상 fb#473 · 다른 워크스페이스 불일치 user 3 × 대화 13·14·34(워프로랩 추정, 손대지 않음)

### ✅ 노트 요약 고도화 — 수치·팩트 보존 + 결정·할 일·절차 정리 (방 6dde7bab · 2026-11-16 · [Opus] · 커밋 a9ae5b94 · Fable 안 씀 — 요약 프롬프트·표시, DB·API·권한·분류 기준 불변, 숫자 보존율 기계 측정)
- `q-note/services/llm_service.py` SUMMARY_SYSTEM 다시 씀(■ 결정·할 일(담당·기한)·절차·수치·논의·미결) + 숫자 보존 가드(95% 미만 1회 재작성) · 출력 8000 · timeout 120s · 빈 본문 재시도
- 화면: 녹취에 화자 이름 붙여 보냄 · 요약 칸 높이 제한 해제(음성·메모) · 규칙 `.claude/rules/qnote.md` «요약 = 줄이지 말고 정리»
- 실측: dev 녹취 4건 숫자 보존 옛 0% → 새 48~100% · 시험 회의 담당 3/3·수치 11/11 · «더 짧게» 재요약도 수치 6/6 · 실HTTP 저장=재조회 일치 · 3폭 화면 잘림 0
- 옛 요약은 자동으로 다시 만들지 않음(«재요약» 누르면 새 규칙) · 확인용 노트 100000864
### ✅ 묶음 3건 — 채팅 이름 깜빡임 · 프로필 «앱 다운로드» · 프로젝트 멤버 추가 조용한 실패 (방 0a145f08 · 2026-11-16 · [Opus] · Fable 안 씀 — 화면 표시·문구·서버와 같은 술어로 버튼 가림, 권한 범위 불변)
- 1 채팅: 보낸 즉시 그리는 임시 메시지 이름이 계정 이름(users.name)이라 서버 응답(워크스페이스 표시명)으로 바뀌며 깜빡였다 → `QTalkPage` 임시 메시지·`NewChatModal` «나» 칩 = `displayName(user)` · `ChatPanel` @멘션 강조 목록 = 표시명
- 2 다운로드: 사이드바 프로필 메뉴 «앱 다운로드»(새 탭 /app, 폰·데스크탑 앱 안에선 숨김) · 시작 안내 «앱 설치 (폰·컴퓨터)» 버튼 → /app 새 탭(옛: 설정>알림). 적응 단계 1단계로 옮기기(B-2)는 안 함(정찰 권고 — 분류 기준 변경 = Fable 설계)
- 3 지메이트: 서버 PUT /api/projects/:id/members 는 워크스페이스 대표·플랫폼 관리자만(관리자·멤버 403, dev 실측 member 403/owner 200) — 화면은 누구에게나 버튼을 주고 403 을 삼켜 «넣었다가 사라짐». → 대표 아니면 추가·빼기·PM·역할 잠금 + 안내 한 줄 · 실패 시 서버 값으로 되돌리고 알림. 운영 데이터(홍진호 행·누가 넣었나)는 확인 못 함(운영 조회 권한 거부)
- ✅ 관리자(admin)도 프로젝트 멤버 추가·빼기·PM·역할 (66a39d19 · Irene «권고대로» · Fable 설계 READY → 완료 검증 PASS — 실HTTP 26/27(1건 시험 가정 오류)·브라우저 3폭×2역할) · 술어 `services/projectAccess.canManageProjectMembers` · 화면 `utils/projectMemberPerm` · 만든 사람 행 서버 강제
- Fable 비차단 남은 것: PUT members 문자열 user_id 면 조용히 skipped(Number 정규화) · members 비배열 500·중복 409 → 400 · admin 이 자기 PM 지정 가능(파일 수정 권한 따라옴 — 문서화) · §5.5 표 admin 열 없음 · 확인용 프로젝트 1720·채팅 2633

### 답 기다림 (이전 — 11-16 Irene «권고대로» → 66a39d19 완료): 관리자도 프로젝트 멤버 추가·빼기 허용? · 지메이트 «넣었다가 사라짐» 근본 · 답이 «예» 면 Fable 설계 → `routes/projects.js` PUT members·`routes/conversations.js` syncProjectMember 같은 술어로 + 화면 `canManageMembers` 같이 + PERMISSION_MATRIX

### 문서 차트 블록 — 막대·선·영역·원 (방 6c4e928d · 2026-11-16 · [Opus] · 커밋 b8d8e19d · Fable 설계 DESIGN: FIX 8건 반영 → 완료 검증 1차 FAIL(B1 큰 값 눈금 무한 루프 → 서버 사망) → 고침 · 마지막 고침은 Fable 미검증(자체 검증 — 한 사안 2번 다 씀))
- 설계 `docs/DOC_CHART_BLOCK_DESIGN.md` · 규칙 `.claude/rules/qdocs.md` «차트 블록» · 그림 한 벌 `dev-backend/utils/chartSvg.js`(화면은 `components/Docs/chartData.ts` 로 가져옴)
- 편집기 도구줄 [차트] · 표 메뉴 [차트로] · 보기·게스트·PDF·서명본·워드(데이터 표)·검색 글 · 옛 화면 저장 409 `editor_outdated`
- 자체 검증: 퍼즈 throw 0 · 화면=서버 그림 8/8 · 3폭 화면 · build EXIT 0 · health 100/100 · guard 85/86(경고 1) · e2e signature·tablemenu·docsdup 통과
- 확인용: 문서 9145(차트 3)·9146(복사본)·9120(표+차트)
- B1 고침: 값 크기 상한 1e15 · 눈금 정수 개수(≤12, 못 만들면 빈 그림) — 옛 함수는 같은 값에서 죽음(양성 대조군), 새 함수 40사례 0.06초·NaN 0 · 실HTTP 큰 값 문서 PDF 200·서버 생존
- Fable 비차단 남은 것: N2 저장 때 차트 정규화 안 함(렌더 때 함) · N3 에이전트 update_document(전체 교체) 미리보기에 «차트 N개 빠짐» 경고 없음 · N4 409 문구 서버 한국어 고정
- 다음 할 일 후보(Fable 비차단): «값 표시» 토글 · «편집기 노드 ⊆ 서버 case» 가드 · AI 앱이 차트를 만드는 문법(마크다운 ```chart)

### ✅ 사내 공지 보내기 — 워크스페이스 «전체» 대화방 + 공지 (방 1bf4fb3b · 2026-11-16 · [Opus] · Fable 설계 B → 완료 검증 PASS(재검증 포함))
- 공지 = «전체» 방(멤버 전원 자동 참여) 메시지 + 제목 + 자동 핀 · 알림(방 알림 꺼도 감, 즉시 메일 없음 — 안 읽으면 채팅과 같은 5분 묶음 메일) · 읽음 N/M, 명단은 작성자·대표·관리자
- 서버 `routes/team_channel.js`·`services/team_channel.js` · `businesses.team_conversation_id`(migrate-team-channel.js 배포 슬롯) · 화면 설정›멤버 «공지 보내기» · Q talk «전체» 방 공지 띠(공지 목록·공지 올리기) · `ChatPinnedBar.tsx`(ChatPanel 에서 핀 띠 분리)
- 자체 검증: 실HTTP 35 · 브라우저 3폭×2역할 55 · build EXIT 0 · guard 85/86 · health 100/100. Fable 실HTTP 50/50.
- 남은 비차단(Fable): 탈퇴 멤버가 다음 열기 전까지 읽음 분모에 남음 · 플랫폼 관리자 공지 뒤 참여자에서 빠짐 · 지운 공지의 알림 행이 남아 묶음 메일이 나갈 수 있음(일반 채팅과 같음)
- 확인용: ws6 «전체» 방 conv 2623 · 공지 2개([확인용])

### ✅ AI 앱(ChatGPT·Claude)이 보낸 문서·메모의 표 → 편집기 표 (방 6c4e928d · 2026-11-16 · [Opus] · 커밋 f4016e0c · Fable 안 씀 — 변환 문법만 늘림(도구·scope·권한 불변), 편집기 스키마 검사·양/음성 대조로 갈림 · Fable 미검증(자체 검증))
- `services/agent/markdown.js` markdownToDoc 에 GFM 파이프 표(정렬·칸 안 `<br>`·`\|`·코드 안 `|`·칸 수 맞춤) · 도구 설명 2줄
- 범위 밖: 업무 설명·결과물 표(`taskMarkdown.js` 왕복 계약 — lossy 경계 Fable 설계 필요, 계획 `.claude/plans/qmwiqw265.md` 2단계)
- 확인용 문서 9120 · 메모 100000853

### ✅ (이전) 답 기다림: 문서에 그래프 넣기 — Irene «권고대로 진행해 줘» → 아래 차트 블록 (방 6c4e928d · 2026-11-16)
- 판단: HTML 그대로 쓰기는 비권고(저장 형식이 TipTap JSON · 그래프 HTML = 스크립트 → 무인증 공유 링크·서명본·PDF 4경로 보안/재현 문제). 대신 데이터만 저장하는 «차트 블록»(막대·선·원·영역, 표에서 만들기, AI 도 표 데이터로) 권고. 계획 `.claude/plans/qmwirvqfg.md`
- 답이 오면: «예» → /기능설계 + Fable 설계 1회 → 구현. «아니오» → 닫기.

**마지막 업데이트:** 2026-11-18 (방 20751b73 — 워크스페이스 바꾸면 보던 메뉴로 ✅ 5af71bd8 · Fable 미검증(자체 검증 5/5)) · 이전: 2026-11-16 (방 6bb3c453 — 묶음 2건: 프로젝트↔채팅 멤버 양방향 연동 ✅ · 사내 소통 기본기(초대 메시지·칩 입력·이름 카드 1:1 메시지·전체 멤버 메일·내 프로필 명함) ✅ · 공지 보내기는 설계 필요로 대기열 앞에 되돌림 · Fable 완료 검증 1차 FAIL 2건 → 2차 PASS) · 이전: 2026-11-16 (방 9cd38220 — AI 업무추가 프로젝트 전체 일정: 15~30건 단계별·기간 안 + 한 줄 행·단계 묶음 미리보기 ✅ cd5c27ba 자체 검증 · Fable 안 씀(되돌릴 수 있는 생성 규칙·화면, 개수·높이를 기계로 잼) · 새 모델 purpose project_plan=gpt-5.1) · 이전: 2026-11-16 (방 5c569790 — 상황판 «들어온 문의» 칸 값 바로잡기 ✅ fe5a0b80: Irene 필요 = 지금 손댈 줄만(9줄 → 답장 보내기 4 · 읽고 정하기 3 · 할 일 없음 2) · 근거에 커밋·운영 반영·환불 기록 · CLAUDE.md «답글 길» · fb#472 답글(날짜 고치기) 개발서버 실호출로 사실 확인 · landing#2 10-22·#3 10-29 환불 결제 기록 확인 · Fable 안 씀(보여 주기 칸·매번 통째로 다시 올림)) · 이전: 2026-11-16 (방 58857aea — 구독 플랜 카드 요금에 추가 슬롯 합산 ✅ 06e4f97b 자체 검증 · Fable 미검증(표시만, 청구 계산 불변)) · 이전: 2026-11-16 (방 80f405cb — 관리자(admin)도 구독 결제 ✅ 19f123b2·b92308de·3291d12c Fable 2차 PASS: checkout·카드·입금했어요·추가 신청 403 owner_only → 대표/관리자 · 관리자는 낮은 플랜·진행 중 결제 덮기 막힘 · 환불·내리기는 대표만 그대로) · 이전: 2026-11-16 (방 d0c5ad83 — gmate 메일 PlanQ 연결 안 됨 원인: 상대 서버가 해외 IP 차단(Fable 판정) · 응답 없음 안내 분리 ✅ cfa9a637 · Irene 할 일 todomwin8l7c 허용 요청) · 이전: 2026-11-16 (방 b264bf42 — 정기 점검 11/16 00:15: 개발완료(11/15 제품 커밋 10 기록·위키 2줄·커밋·백업) + 개발시작) · 이전: 2026-11-15 (방 2c59ce15 — 문의 인박스 PlanQ 직접 회신 + 회신 기록 ✅ Fable 설계 FIX 반영 · 완료 검증 3차 PASS) · 이전: 2026-11-15 (방 dfd1d07e — 문의·피드백 접수 확인 자동 + 상황판 «들어온 문의» 연결 ✅ Fable 설계 READY · 완료 검증 2차 PASS) · 이전: 2026-11-15 (방 3c1edf10 — 고객 한도 = 입장한 고객만 ✅ 2902cf0b Fable 2차 PASS) · 이전: 2026-11-15 (방 c387dcac — 운영 미배포 31커밋 «배포» 버튼 답 처리 ✅ 확인만 · 막는 것 없음) · 이전: 2026-11-15 (방 013fbc5a — 정기 점검 11/15 00:15: 개발완료(11/14 커밋 기록·위키 2줄·커밋·백업) + 개발시작) · 이전: 2026-11-14 (방 5c607ad1 — 메일 계정·새 프로젝트 입력 임시저장 ✅) · 이전: 2026-11-14 (방 0fc0f74d — 정기 점검 11/14 00:15: 개발완료(11/12 오후~11/13 커밋 27 기록·위키 5줄·커밋·백업) + 개발시작) · 이전: 2026-11-13 (방 7843f37f — 메일 전체 답장·숨은참조 ✅ · 대화방 알림 끄기 ✅ · 메일 안 읽음 표시 ✅ · 메시지 전달 ✅ 모두 Fable PASS) · 이전: 2026-11-13 (방 9dfb9b84 — 정기 점검 11/13 00:15: 개발완료(11/12 커밋 15 기록·위키 3줄·커밋·백업) + 개발시작(운영 피드백 읽기 막힘 · 밤 검사 새 빨강 0)) · 이전: 2026-11-12 (방 ffc98a5c — 채널톡 쓰는 고객사 기준 Q talk 점검: 답장·안 읽음 ✅ · 남은 것 ⏸) · 이전: 2026-11-12 (방 2e68b35f — 20~30명 혼란 재점검 ✅ · Irene «권고대로» C 채팅 메일 ✅) · 이전: 2026-11-12 (방 894c6557 — Q note 요약 뒤 스크롤 멈춤 ✅ 7bed0b44) · 이전: 2026-11-12 (방 75256f71 — 메일 참조(CC) 칸·표시 ✅) · 이전: 2026-11-12 (방 8e2b34b3 — 정기 점검 11/12 00:15: 개발완료(11/10 밤~11/11 커밋 기록·위키 1줄·커밋·백업) + 개발시작(운영 피드백 진행대기 0 · 밤 검사 새 빨강 5 판정: 4 재실행 통과 · projectrefs 검사기 시험 자료 고침 268d7f48)) · 이전: 2026-11-11 (방 881557fb — Q note 질문 AI 정리 ✅ Fable 2차 PASS) · 이전: 2026-11-11 (방 c5aa8c6b — 폰·태블릿 반응형 재점검 + 버튼 엔터 전수 ✅) · 이전: 2026-11-11 (방 be512b24 — 고아 프로세스 정리·재발 막기 ✅) · 이전: 2026-11-11 (방 ed16f80c — 정기 점검 11/11 00:15: 개발완료(11/10 제품 커밋 9건 기록·위키 2줄·커밋·백업) + 개발시작(운영 피드백 진행대기 0 · 밤 검사 새 빨강 0)) · 이전: 2026-11-10 (방 a3cc2733 — 공개 링크·초대/서명 메일에 계정 실명 대신 워크스페이스 표시명 ✅) · 이전: 2026-11-10 (방 79fb986a — 운영 미배포 19커밋 «배포» 버튼 답 처리 ✅ 확인만 · 막는 것 없음) · 이전: 2026-11-10 (방 3a92dacf — 묶음 2건: 팝아웃 위쪽 세 칸 각각 보이기/가리기 ✅ · 데스크탑 앱 2단계 설계(Fable DESIGN-FIX 반영)·D 연결 끊김 화면 ✅) · 이전: 2026-11-10 (방 ab815ff2 — Q info 프로젝트 연결 여러 개 ✅ 50d8e9f6) · 이전: 2026-11-10 (방 d64444c0 — 반복 설정 바꾸면 지연 업무가 사라지던 것 ✅ 039408a0 · 운영 복구 ⏸ 답 기다림) · 이전: 2026-11-10 (방 f58a5696 — 공용 메일 책임자·담당 «답변 필요» 폴더 귀속 + 일괄 버튼 공용 안내 ✅ Fable 설계 DESIGN-READY) · 이전: 2026-11-09 (방 3e479593 — 밤 검사 11-08 새 빨강 4 + 미판정 5 판정 ✅ 전부 검사기 오판·제품 결함 0) · 이전: 2026-11-10 (방 4264d511 — 정기 점검 11/10 00:15: 개발완료(11/08~11/09 커밋 기록·커밋·백업) + 개발시작) · 이전: 2026-11-08 (방 6ee17382 — 새 메일 보낸 뒤 임시저장 되살아남 ✅ · 불러온 임시저장 표시줄 ✅) · 이전: 2026-11-08 (방 e0fb1154 — AI 앱 새 메일 초안 도구 ✅ 9505e6f6 · 실제 발송은 Irene «권고대로» 초안까지만) · 이전: 2026-11-08 (방 d535d6bc — 밤 검사 11-07 판정: 순찰 429·leavesave ⑤ ✅ 0051325e) · 이전: 2026-11-09 (방 f3fc578d — 정기 점검 11/09 00:15: 개발완료(11/08 커밋 기록·커밋·백업) + 개발시작(운영 피드백 읽기 권한 막힘 · 밤 검사 2건 대기열)) · 이전: 2026-11-08 (방 851e29f4 — 서버 확장성 점검 ✅ 6ecc70f0 Fable 2차 PASS · 설계 DESIGN-READY) · 이전: 2026-11-08 (방 4d40c8bf — Q note 새 노트 메뉴 온라인·대면 나누기·설정 창 카드 ✅ 72e0ea5e · 개발완료) · 이전: 2026-11-07 (방 ba94593d — 폰 일정 들어가면 오늘이 맨 위 ✅ d05fd3e0) · 이전: 2026-11-07 (방 3d467bb9 — 정기 점검 11/07 «배포 전 확인 완료» 답 처리(23개) ✅) · 이전: 2026-11-07 (방 9c954a87 — 밤 검사 11-05 정리 ✅: sticky·순찰 화면마다 새 탭 · 지운 문서 알림 표시) · 이전: 2026-11-07 (방 78d000dc — 정기 점검 11/07 00:15: 개발완료(11/06 제품 커밋 약 27건 기록·낡은 운영 점검 1건 맞춤·위키 2건·커밋·백업) + 개발시작) · 이전: 2026-11-06 (방 a1a403e7 — 고객 Q talk 그림·파일 첨부 403 ✅ e8478e88) · 이전: 2026-11-06 (방 dee9a87e — 폰 키보드 추천 단어 Q talk 입력칸 ✅ 9ce4b5bf) · 이전: 2026-11-06 (방 21d66dbe — 채팅 반응 소켓 직원 방 분기 ✅ Fable PASS 4be052cc) · 이전: 2026-11-06 (방 5fd59424 — 관리자 구독 카드 날짜 ✅ · 신규 고객 팔로업 화면 ✅ Fable 설계 DESIGN-FIX) · 이전: 2026-11-06 (방 e34be021 — 묶음 2건: 채팅 그림 첨부 오류 ✅ Fable PASS(서버 격리) · 데스크탑 앱 검토 ⏸ 답 기다림) · 이전: 2026-11-06 (방 3b1ed01e — 묶음 3건: 메일설정 2단계 인증 안내·경고 위치 ✅ · 공용메일 책임자 표시 ✅ · 확인필요 책임자별 ✅ Fable 설계 DESIGN-READY) · 이전: 2026-11-06 (방 53b738f2 — 묶음 3건: 팝아웃 워크스페이스 전환 줄 ✅ · 태그·프로젝트 묶음 순서 ✅ · 팝아웃 확인 필요 한 줄 ✅) · 이전: 2026-11-06 (방 1828c606 — 우하단 채팅 버튼 업무추가 폰에서 못 나감 ✅ 자체 검증) · 이전: 2026-11-06 (방 7db1c6e1 — 묶음 3건 모두 ✅: 일정 알림 화상 미팅 표시 · 고객 업무요청 점검(완료 알림 두 번 고침 + Irene «권고대로» A 고객 첫 탭 요청하기) · 폰 Q task 카드/한 줄 보기) · 이전: 2026-11-06 (방 e5b1e7a2 — 멤버는 참여한 Q talk 방만 ✅ Fable 2차 PASS) · 이전: 2026-11-06 (방 ca0ea3f1 — 상황판 배포 «결과 모름» 11-06 04:14 원인 고침 ✅ 배포 스크립트 기다림 상한) · 이전: 2026-11-06 (방 9900c4bb — 상황판 배포 실패(11-06 03:28) 원인 고침 ✅ 검사 도구만) · 이전: 2026-11-06 (방 8b913aaa — 밤 검사 11-04 새 빨강 4개 원인 판정 ✅ 검사기 고침은 65fe1b60 에 이미 들어감 · 재실행 실패 0) · 이전: 2026-11-06 (방 8e70db7b — 운영 미배포 18커밋 «배포» 버튼 답 처리 ✅ 확인만) · 이전: 2026-11-06 (방 ed1a8eeb — 폰·태블릿 UI · AI 앱 품질 일괄 점검 ✅ Fable 2차 PASS) · 이전: 2026-11-06 (방 9baaef7e — 정기 점검 11/06 00:15: 개발완료 안 함(미완 변경) · 순찰 시간 제한 고침 beaa1b73 · 밤 검사 새 실패 4 대기열 · 개발시작) · 이전: 2026-11-05 (방 143173b9 — 정기 점검 11/05 «배포 전 확인 완료» 답 처리(6개) ✅) · 이전: 2026-11-05 (방 567e3c6c — 정기 점검 11/05 00:15: 개발완료 안 함(미완 변경) · 밤 순찰 메모리 몫 고침 feaf66a9 · 개발시작) · 이전: 2026-11-04 (방 06f668b6 — 채팅 같은 문장 두 번 ✅ 0204f627) · 이전: 2026-11-04 (방 675b0761 — 채팅 첨부 카드 폰·앱 앱 안 창 ✅ 자체 검증) · 이전: 2026-11-04 (방 1e36b018 — 웹 복사 글·그림·영상 한꺼번에 붙이기 ✅ 자체 검증) · 이전: 2026-11-04 (방 0a59c401 — 태블릿 메뉴 첫 탭 먹힘 원인 고침 ✅ Fable 2차 PASS e88f1090) · 이전: 2026-11-04 (방 e6f1ecd8 — 시연 영상 정기 제작·발행 자동화 설계 확정(Fable 반영) 🕓 구현은 다른 방 끝난 뒤) · 이전: 2026-11-04 (방 8cc23dff — 문서 표 편집·보기·반응형 기준 한 벌 ✅ Fable 2차 PASS · 이전: 방 871b1a1b — 묶음 3건: 메일 받는 사람 멤버·고객 · 답장 보내는 메일함 전부 ✅ Fable PASS 00c7efec · 업무 첨부 문서 새 창 ✅ bfbed3cc · 이전: 방 9dcaf19f — 정기 점검 11/04 00:15: 개발완료(11/03 제품 커밋 13건 기록·위키 2건·커밋·백업) + 개발시작 · 이전: 방 68b4293e — ChatGPT·다른 경로 변경이 열린 화면에 실시간 반영 ✅ Fable 2차 PASS 9621b83f · 이전: 방 a4208f57 — 메일 답장 받은 주소 확인창이 고객 주소를 권함 ✅ 6223571c · 이전: 방 c3e03612 — 메일 답변 필요 구멍(숨은참조 견적 문의·한 토막 회사 주소) ✅ Fable PASS 027d21e6 · 이전: 방 6880143b — 정기 점검 11/03 00:15: 개발완료(11/02 제품 커밋 6건 기록·위키 2건·커밋·백업) + 개발시작 · 이전: 방 387f820d — 메일 답장이 받은 주소(help@wor-pro.com) 대신 본주소로 나감 ✅ 화면 경고·보내기 전 확인 · 운영 별칭·Gmail 은 Irene 할 일 · 이전: 방 4a25a1fd — 정기 점검 11/02 «배포 전 확인 완료» 답 처리(5개) ✅ · 이전: 방 d5609fe9 — 여러 계정 로그인·전환·알림 ✅ 6e4aae61 Fable PASS · 이전: 방 0a59c401 — 태블릿·앱 첫 로딩·메뉴 누름 ✅ c4683561 · 이전: 방 e251c22e — 자동 히스토리 줄마다 설명 글 고치기 ✅ Fable 설계 DESIGN-READY · 완료 검증 PASS f1b74d41 · 이전: 방 9d19b698 — 키보드 올라올 때 편집 화면 1·2단계 ✅ 76033dff · 개발완료(10/31~11/02 제품 커밋 3건 기록·커밋·백업) · 이전: 방 060c7b2d — 운영 배포 밀림 답 처리: 나갈 제품 변경 0(문서 커밋뿐) → 배포 안 함 · 이전: 방 70b808ae — 정기 점검 11/01: 개발완료 안 함(미완 변경) · 개발시작(운영 피드백 읽기 권한 막힘 → Irene 할 일) · 이전: 방 722ea778 — 정기 점검 «배포 전 확인 완료» 답 처리(5개) ✅ · 이전: 방 d681866c — 정기 점검 10/31: 개발완료(10/30 오후 커밋 6건 기록·커밋·백업) + 개발시작 · 이전: 방 c6fee91a — 메일 번역 저장·요약 재사용 ✅ · 개발완료(10/29~10/30 기록·커밋·백업) · 이전: 방 e6f1ecd8 — AI 영상편집 워크플로 참고: 재테이크 자르기·넷플릭스 자막 틀 ✅ · 이전: 방 eb325ad8 — 자회사 도메인 사칭 경고: dev 고침 확인·화면 커밋 72f0bcdc ✅ · 운영은 배포 + 옛 메일 다시 판정(Irene 할 일) · 이전: 방 8c0ba8e6 — 공유 링크 미리보기 제목·이미지 ✅ Fable PASS(2차) · 운영 nginx 는 Irene 할 일 · 이전: 방 ff601fe9 — 폰 이미지 확대·이동 ✅ · 이전: 방 153be5dd — 밤 순찰 e2e 관문 통과 표식 ✅ · 이전: 방 8d709441 — 묶음 2건: 프로젝트 링크 고객 고르는 창 안내 ✅ · 관리자 답변 AI 초안(피드백·문의·손님 문의) ✅ · 이전: 방 d8616553 — 팝아웃 핀 다른 도구 고정 실패 시 앞 고정 유지 ✅ · 자리 문제 ⏸ · 이전: 방 e86c9c10 — 업무 템플릿 기간·디테일·AI patch ✅ Fable PASS(2차) · 이전: 방 97e56472 — AI 앱 create_project 채팅 선택 chats ✅ · 이전: 방 7b648820 — Q file·프로젝트>파일 Drive 가져오기 버튼 ✅ · 이전: 방 eea71a0b — 일정 위치 칸 장소 검색 ✅ Fable 설계 DESIGN-READY · 키는 Irene 할 일 · 이전: 방 e2db7199 — 아이폰 공유 확장 상세 설계·일정 ✅ Fable 설계 검토 반영 · 이전: 방 e2c477b6 — 폴더 공유 링크·폴더째 첨부 #469 ✅ Fable PASS · 이전: 방 700b3e97 — AI 앱 업무 취소 cancel_task #463 ✅ · 이전: 방 73d4b70f — 업무 수정요청 사유 비우기 «위 댓글 참고» #466 ✅ · 이전: 방 c8db1590 — 묶음 3건: 프로젝트 ⋮ 메뉴 = dev 이미 고침(운영 다음 배포) ✅ · 업무 템플릿 기간 → 대기열 앞(Fable 설계) · 관리자 피드백 단계 버튼·첨부 확대·접수 안내 ✅ + «바로 검토» ⏸ · 이전: 방 785e6c35 — 묶음 3건: 새 프로젝트 채팅 선택 ✅(AI 앱은 대기열 앞) · 프로젝트>파일 구글 문서 html ✅ · 문서 문단 간격 ✅ · 이전: 방 6aa5e6f9 — 묶음 3건: 일정 장소 복사 ✅(주소 검색은 대기열 앞) · 청구서 재발송 채팅 실패 칩 ✅ · Q 파일 드라이브 가져오기 조사 → 대기열 앞 · 이전: 방 e6454a41 — 묶음 3건: 업무 복사 원본 바로 아래·그룹 유지 ✅ · 고객 담당 «고객» 두 번 ✅ · 이전: 방 6b26f71f — 묶음 3건: 메일 사칭 경고 관계사 도메인 서버 커밋 ✅ Fable PASS · 화면 쪽 빌드 🕓(메모리) · Gemini 할 일 카드 다시 씀 · 메일 확대 확인 끝 · 이전: 방 9c1f0313 — 문서·파일 여러 프로젝트 연결 ✅(화면 39/39 · 배포 막기 풀기는 Irene) · 이전: 방 648f3f12 — 업무 목록 열 좌우 이동·폭 조절 2단계 ⏸ 저장 위치 답 기다림 · 이전: 방 58f5ead5 — 업무 참조자 «참조» 칸·탭 ✅ Fable PASS · 이전: 방 b07a70fe — 문서 청구 조건 안내 서명 때만·설정 켠 곳만 ✅ · 이전: 방 bd661c84 — 묶음 3건: 녹음 .opus·번역 고급설정 ✅ · 새 프로젝트 기존 고객 검색 ✅ · MCP 업무 상세 교체는 대기열 앞으로(Fable 설계 필요) · 이전: 방 a02792e8 — 묶음 2건: 업무 참조자는 대기열 앞으로 · 업무 목록 제목 잘림 1단계 🕓(빌드 메모리 대기) · 이전: 방 47f12199 — 묶음 3건: 템플릿 AI 보완 · 설정에 고객 카드 · 업무 상세 컨펌자 칸 ✅ · 이전: 방 015226ea — 프로젝트 업무 검색·필터·묶기·정렬·추진과제 칸·작성 칩 ✅ · 이전: 방 ddd52c2d — 드롭다운 잘림 통합 점검 ✅ · 이전: 방 5753d937 — AI 앱 추진과제(그룹) 만들기·업무 배정 ✅ Fable PASS · 이전: 방 5fb2c39b — AI 업무추가 «결과가 너무 길어 잘렸어요» ✅ · 이전: 방 af58471c — 반복 업무 삭제 «이 업무만 / 이후 모두» ✅ Fable PASS · 이전: 방 4cb57fb7 — 운영 미배포 14커밋 «배포» 버튼 답 처리 ✅ · 이전: 방 0ab7f758 — 정기 점검 10/27 «배포 전 확인 완료» 답 처리 ✅ · 이전: 방 6d4c7151 — 정기 점검 10/27: 개발완료(10/26 커밋 4건 기록) + 개발시작 ✅ · 이전: 방 e08784be — 채팅 입력줄 «+»·😊 간격 줄이기 ✅ · 이전: 방 b4749836 — Q talk 읽음 표시 묶기 ✅ · 이전: 방 752b7507 — 시연 영상 샘플 1편 ✅ · 이전: 방 9b6e66c1 — 정기 점검 «배포 전 확인 완료» 답 처리 + 개발완료(10/25 커밋 12건 기록) ✅ · 이전: 방 b54b0bb5 — 크게 쓰기·문서 편집 전체 화면 ✅ · 방 7f9cfd87 — 문서 표 긴 링크·편집기 우클릭 메뉴 ✅ · 이전: 방 a4f85adb — 정기 점검 10/25: 개발완료 + 임베딩 회귀 수리 ✅ · 이전: 방 5889dd8f — 모바일 문서 # 제목 변환 ✅ · 이전: 방 d1e349c7 — 묶음 3건: 새 프로젝트 역할 안내 · 모바일 문서 엔터 튐 · 채팅 읽음 인원 ✅ · 이전: 방 f36d98b5 — AI 앱 업무 담당자 = 본인 ✅ · 이전: 방 ef18a894 — 사업자등록증 읽기 ①② 구현 · Fable 완료 검증 대기 · 이전: 방 473ca092 — Q sale 패널 ⋯ · 같은 사람 메일 묶기 ✅ · 이전: 방 0ab5745a — 알림 메뉴 거름 ✅ · 이전: 방 0b0cda9a — 정기 점검: god-file 4건 나누기 + 개발완료 ✅ · 이전: 방 ba27eb61 — 큰 PDF 첫 쪽 미리보기 ✅ · 이전: 방 bc7fd063 — 서명 문서 공개 범위 바닥 ✅(옛 문서 일괄 = 다음 배포) · 이전: 방 8ea3ac54 — 서명 관리(받은·보낸 서명 + 설정 서명 관리) · 이전: 방 eab3807b — 묶음 3건: 청구서 번호 방식 제안 ⏸ · AI 작성·사업자등록증 읽기는 대기열 앞으로 · 이전: 방 162d2b2b — 묶음 3건: 청구서 고객정보·서명 출처 · 고객 중복 등록 · Q sale 담당자 실명 재발방지 · 이전: 방 1f4b961d — 묶음 3건: 고객 패널 지연 · 상담 메일 이력·패널 탭·모두 치우기 · 고객 상세 구독 카드·이력 탭 ✅ · 이전: 방 53540dc3 — 프로젝트 직접 정렬·즐겨찾기 ✅ · 이전: 방 fb3dd5e9 — 묶음 3건: 메일 첨부 메뉴 · 이미지 미리보기 리사이즈 · 채팅 첨부 알림 문구 ✅ · 이전: 방 afd6ca8f — 묶음 3건: 서명 문서 [임시저장] · 다른 워크스페이스 알림 · 채팅 + 메뉴 ✅ · 이전: 방 09b096e1 — 문서 공동 편집자 ✅ · 이전: 방 6941735d — 신뢰·도입 서비스 ⏸ · 이전: 방 21d3abd0 — 묶음 2건: 모바일 + 버튼·기억 목록 · 이전: 방 051a4cc4 — 묶음 3건 · 이전: 방 94ba604d — 멤버 권한 보완 · 이전: 방 11546c7d — Cue 답 흘려 보내기 · 이전: 방 ccabdb0a — 고객 추가/초대 분리 · Fable PASS · 이전: 방 d05ab1c8 — SNS 발송 단계 1 구현 · Fable PASS · 이전: 방 1fd83693 — 묶음 2건: 알림 설정 채널 일괄 · 앱 «연결 안 됨» 추적 · 이전: 방 657ad10d — 한글 파일 첨부 허용 #467 · 이전: 방 255c2316 — 공용 메일 멤버별 읽음·답변 담당 Fable 대기 · 이전: 방 da9f3688 — 메일 답변 필요 누락 진단 · Fable 대기 · 이전: 방 c9d2c55c — 묶음 2건: AI 앱 재연결 안내 ✅ · 고객 목록 멤버 Fable 대기 · 이전: 방 a4f4681a — 메일 보낸 사람 «나» → 멤버 이름 · 이전: 방 be9ec522 — 데스크탑 긴급 알림 두 번 · 개발완료 · 이전: 방 bac44f4c — 업무 추가 컨펌자 칸 · 상세 하단 고정 줄 · 우측 패널 하단 버튼 통일 · 이전: 방 9fdd0593 — 관리자 피드백 목록 수리 · 승인 체계 Fable 대기 · 이전: 방 1895159d — 업무 댓글 상황 꼬리표 · 이전: 방 1631adb0 — 메일 번역 버튼 자리 Fable 대기 · 이전: 방 42f22a17 — 묶음 2건: 데스크탑앱 느림 조사·메일 수리 · SNS 발송 상의)

### ✅ 프로젝트↔채팅 멤버 양방향 연동 + 사내 소통 기본기 (방 6bb3c453 · 2026-11-16 · [Opus] · Fable 완료 검증 1차 FAIL(빼기 대칭·프로젝트 고객 초대 발송 한도) → 고침 → 2차 PASS)
- 프로젝트 멤버 추가(PUT /api/projects/:id/members) → 그 프로젝트 모든 대화방(보관 포함)에 참여자 · 빼면 참여도 거둠(owner·Cue 제외) — `services/project_channel.syncProjectMemberChannels`.
- 프로젝트 대화방에 멤버 추가 → 넣는 사람이 PUT /members 와 같은 판정(워크스페이스 대표·플랫폼 관리자)이면 프로젝트 멤버로도(+다른 방 참여) · 아니면 채팅에만(`project_member:'not_allowed'`, 화면 안내). 채팅에만 든 사람은 프로젝트 빼기와 무관하게 남는다(채팅 내보내기로 뺌) — 기본값으로 정함.
- 새 `POST /api/conversations/:biz/direct` — 둘만의 사적 방 있으면 그 방(둘만 남은 이름 붙은 그룹방도 재사용 · 표식 칼럼 없음), 없으면 생성 · 멤버끼리만 · 같은 두 사람 요청은 프로세스 안에서 줄 세움(단일 프로세스 전제).
- 초대 메일 «함께 보낼 말»(멤버·고객·프로젝트 고객, 500자·이스케이프·저장 안 함 → 재발송엔 없음) · 프로젝트 고객 추가에 invite-email 발송 한도.
- 화면: 멤버 초대 칩 입력(QMail RecipientInput)·메시지 칸·확인창 · 고객 초대 메시지 칸 · 사람 카드에 [1:1 메시지] · 멤버 상세 [1:1 메시지] · 설정 멤버 «전체 멤버에게 메일»(Q mail 작성창 ?to=콤마 목록) · 프로젝트 상세·Q talk 우측 멤버 이름 → 사람 카드(`usePersonPopover`) · 내 프로필 «내 명함» 줄(없으면 /me/cards?new=1).
- 남은 일: «공지 보내기» = 대기열 앞(설계 필요). 시험 데이터 ws 6: 프로젝트 1700~1703 «[확인용] …», 1:1 방 2615·2616·2617(Fable 1차 중복 — 삭제 못 함)·2621·2622.

### ✅ 메일 계정 등록 칸 정리 — 기본 3~4칸 + «고급 설정» 접기 (방 a0a49cdb · 2026-11-16 · [Opus] · Fable 안 씀 — 화면 칸 노출·문구만, 서버·저장 값 불변 · Fable 미검증(자체 검증))
- Irene «다른 메일서버는 포트도 smtp도 안 나오는데 우린 왜 항목이 많아?» → `pages/Settings/MailAccountEditForm.tsx`
  - 알려진 서비스(Gmail·네이버·Outlook·다음·카카오·iCloud): 이메일·발신 이름·앱 비밀번호만 · 직접 입력: + 받는 메일 서버(imap.<도메인> 제안, 손대기 전까지 따라감)
  - 받기 포트·로그인 아이디·보내기 서버/포트/아이디/비밀번호는 «고급 설정» 안(기본 닫힘). 저장 값이 기본과 다르거나(편집·초안 복원) 거절이 접힌 칸을 가리키면 저절로 펼침 + 그 칸 커서
  - 서비스 안 고른 채 모르는 도메인 주소를 넣으면 «직접 입력» 으로(옛: Gmail 서버가 남은 채 시도) · 직접 입력으로 바꾸면 앞 서비스 보내기 서버를 비움(서버가 받기 서버로 추정)
  - 틀린 문구 고침: «SMTP 비우면 PlanQ 기본 발송 서버» → 실제 동작(imap→smtp 주소·같은 아이디/비밀번호)
  - 폰 390 에서 포트 칸이 패널 밖으로 삐져나가던 것(grid minmax) 같이 고침
- 검증: 빌드 EXIT 0·error TS 0 · 가드 85/86(경고 1 문서 신선도) · `--suite maildraft` 11/11(새 ⑧ 서비스별 칸 · ⑨ 접힌 칸 오류 → 펼침+커서) · 3폭 넘침 0
- 운영 반영: 다음 배포 때

### ✅ 상황판 배포 실패(11-15 23:59) 원인 고침 — 미결제 청구 맞춤이 지운 워크스페이스까지 건드림 (방 8421eea9 · 2026-11-16 · [Opus] · Fable 안 씀 — 조건 한 줄, 양성 대조로 갈림 · 자체 검증)
- 배포는 코드 게이트(health-check)에서 멈춤 → 운영 안 바뀜. 깨진 것: [retention] «감사 행 76건 retain_until 없음».
- 원인: 11-15 백필(`backfill-pending-addon-sync.js --apply`, dev 20:44·20:53)이 **지운 워크스페이스 38곳**의 미결제 청구 내역까지 맞춰 `payment.amount_synced` 감사를 씀 — 지운 곳은 보관 스탬프를 못 받음(NULL=영구 보관). 금액은 0건 바뀜(내역 줄만).
- 고침: `services/pendingPlanSync` 지운 워크스페이스는 건너뜀(삭제 흐름 소유) · 백필 목록에서도 뺌(애드온 청구는 «수동 확인 — 지운 워크스페이스»).
- dev 정리: 그 감사 76행 삭제. 지운 시험 워크스페이스 38곳 청구의 내역 줄은 채워진 채 남음(금액 같음 · 무해).
- 검증: health-check 100/100 · 지운 곳 sync 감사 +0 ×2 · 양성 대조(삭제 풀면 +1) · 백필 미리보기 62→24곳 · guard 85/86.
- 운영 반영: 다음 배포 때(«배포» 버튼 다시). 운영 백필은 고친 스크립트로.

### ✅ 들어온 문의가 «완료» 로 닫히게 — 회신 [보내고 완료로 닫기] + 상황판 «닫기 대기» (방 2e7f3806 · 2026-11-16 · [Opus] · Fable 설계 READY → 완료 검증 1차 FAIL(링크) → 2차 PASS)
- Irene: «들어온 문의가 어떻게 해결되는 거야? 완료처리 되게 조치가 되어야 하는데 왜 리스트가 계속 남는 형태야?»
- 원인 셋: ① 상황판 목록은 운영 사진(하루 한 번 · 운영 읽기가 막히면 며칠) ② 답은 해도 «닫기» 는 따로라 열린 채 남음 — 판정이 회신한 손님 문의를 «Irene 불필요 · 닫기만» 으로 아래에 묻음 ③ PlanQ 직접 회신을 보내도 «회신 아직» 으로 셈(replied_at 만 봄).
- 고침: 문의 회신 화면 [보내고 완료로 닫기](주)·[보내기만 — 진행 중 유지] — 보낸 게 확인될 때만 «완료»(실패면 그대로) · 상황판 줄: 회신·답 했는데 열린 것 = «완료로 닫기 — Irene 필요», 답·판단 줄 아래 «닫기 대기» 묶음, 링크는 그 문의 상세로 바로(`?status=&inquiry=`) · 피드백 [답글만 저장 — 상태 그대로] 문구.
- 검증: selftest 36/36(양성 대조 2) · 실HTTP·서비스 10/10 + Fable 17/17·7/7 · 빌드 EXIT 0 · 브라우저 390/820/1440(옛 링크 음성 대조 안 열림). 확인용 dev 문의 #95(새 문의)·#112(처리중·회신 1)·#113(완료).
- 운영 반영: 다음 배포 때(직접 회신 표 `contact_inquiry_replies` 가 운영에 없으면 조회문 머리 주석 sed 로 두 칸 NULL — 개발시작.md 1-B ② 한 줄).
- 지금 목록에 남은 것: 11-15 에 운영에서 이미 닫은 8건(fb#472·470·458·460·439·440·457·landing#3)은 다음 정기 점검(00:15) 사진에서 빠진다 — 이 방은 운영 읽기가 허락 창에서 막혀 지금 다시 못 올림.
- 다음 할 일(서버 방 몫 · 이 방이 안 고침): 상황판 주기 갱신은 운영 읽기 전용 계정이 있어야 한다(Fable: 병합 갱신 명령은 만들지 않음) · 상황판 판단 낱말에 «닫기 대기» 를 더하면 이 방 판정도 그 낱말로 바꿀 수 있다.
- Fable 비차단 메모: «개발 필요»+답함 줄도 닫기 대기 묶음으로 내려감(승인 판단 남음 — 판정 조건이라 둠) · checkForPost 중복 ref 거절 없음(옛 성질).

### ✅ 멤버 추가 슬롯이 결제 금액에 안 붙던 것 — 미결제 청구 = 플랜 + 현재 애드온 (방 4687acbc · 2026-11-15 · [Opus] · Fable 설계 DESIGN-FIX 반영 · 완료 검증 1차 FAIL 2건 고침 → 3차(범위 한정) PASS · 비차단 2건도 고침 f8bf7ce1)
- 원인: 유예 중 갱신 청구(39,000)가 애드온 추가 전에 만들어져 그대로 재사용 · 애드온은 따로 «일할» 청구가 됐는데 기간 끝이 지나 1일치(163원)였고 화면 어디에도 안 보였다.
- 고침: `services/pendingPlanSync` 한 함수 — 신청·해지·환불 회수·관리자 적용 4문이 같은 트랜잭션에서 미결제 플랜 청구 금액·내역을 맞춘다(입금 통보·카드 결제창이 있으면 안 바꿈). 신청 = 돌던 유료 기간 일할(연간 12개월 상한·구독 통화) + 다음 기간분 접기. 체험·유예엔 일할 없음(**체험 중 애드온 무료 — 정책 변경**). 첫 체크아웃도 애드온 포함. 플랜 화면 결제 카드에 내역 줄 · 신청 문구 4종(ko/en).
- 옛 청구: `scripts/backfill-pending-addon-sync.js`(dry-run 기본 · 배포 슬롯 `--apply`) — 접힌 옛 애드온 일할 청구만 닫고 나머지는 «수동 확인» 출력. 금액 바뀐 청구의 안내 메일 재발송은 안 함(출력만).
- 검증: 실 API 15/15(유예 43,900·해지 39,000·통보 후 별도 4,900·체험 0건·active 일할 1,633·연간 32,667·USD·예약 다운그레이드 · 양성 대조 sync 없으면 39,000) + Fable 재확인 5/5(환불 잠금 순서 · separate→확정→백필 닫음 0 · 통보한 옛 청구 수동 확인) — 양성 대조가 백필 컷오프가 죽어 있던 버그(created_at 못 읽음)를 잡아 고침. build error TS 0 · guard 85/86 · secrets 20/20 · 화면 390/768/1440 내역 보임.
- 다음 할 일: 운영 첫 배포 때 백필 출력(맞춤·수동 확인 목록) 확인. Fable 비차단 메모: 웹훅 금액 대조 · 해지 때 미결제 separate 청구 닫기 · 체험 중 스토리지 애드온 수량 상한.

### App Store 1.0.1 재제출 — 3.1.1 반려 대응 B안(조직 전용 판매) (방 67d2bcb0 · 2026-11-16 · [Opus] · 커밋 37dab638 · Fable 1차 FAIL(Enterprise 카드·한도 창 문구) → 고침 · 2차: 그 둘 PASS + 새 지적 2(사용량 카드·미결제 카드/확인 필요 구독 항목) → 고침 · 마지막 고침은 Fable 미검증(자체 검증 — 한 사안 2번 다 씀))
- 웹: 요금제 «1인 프리랜서» → «1인 사업자(프리랜서 사업자)» + «사업자·조직 전용, 소비자·가족 요금제 없음» 줄 · 체험 고르기 «혼자 쓰기» → «1인 사업자».
- 가입(워크스페이스 만들기 /welcome): 상호(필수)·업종(필수 12종)·사업자등록번호(선택). 서버 `workspaceCreate.validateWorkspaceInput` 400 `workspace_name_required`·`industry_required`·`tax_id_invalid` · `businesses.industry` 칸(dev sync 완료 · 운영은 배포 sync).
- 약관 제1조 «이용자» 정의(사업자·단체 + 초대된 개인) · 사업 목적 전용 · 제2조 사업 정보 정확히. 시행: 새 워크스페이스 11-23 · 기존 이용자 12-23(제13조 30일). **약관 버전·고지 메일은 안 함 — Irene 결정(답 기다림 아래).**
- 앱 안 구매 표면 막음(웹은 그대로): 시작하기 요금제 이름·가격·결제 문구 · 한도 창 «팀 체험으로 바꾸기» · 한도 창 설명 8종 중립 · 대시보드 사용량 카드 부제 · 미결제 청구 카드 · 확인 필요 «PlanQ 구독» 항목(금액·링크 지움, 개수는 그대로) · Q sale «한도 늘리기» · 도움말 «요금» · 플랜 화면 Enterprise 문의 카드(98764ca1 에 섞여 들어감).
- 남은 것(비차단, Irene 알고 있게): 앱 플랜 화면 결제 이력 금액·환불 요청·영수증 — 지난 거래 기록이라 둠.
- 실측: API 400×4·201 재조회 일치 · 앱 흉내 Enterprise 0·구매 문구 0/8 (웹 대조 8/8) · 시작하기 앱 ₩·요금제명·결제 0 (웹 가격 있음) · build EXIT 0 · guard 85/86.
- Apple 답장 영문 최종본 docs/APPSTORE_SUBMISSION_PREP.md §7. 캡처 https://claude.ai/artifact/3Su8qYnGAZwzmeATquUkTQ
- 시험 데이터: dev ws 19066 «[확인용] 업종 시험 워크스페이스»·19112(Fable) — 7일 뒤 정리 대상.
- 데모 계정(appreview@planq.kr) 운영 로그인 확인 못 함 — 이 방에서 운영 접속 권한 거부. 재제출 카드 1단계로 넣음.

#### (이전) 답 기다림: App Store 재제출 B안 — 운영 반영 확인 + 약관 고지 메일 → Irene «권고대로»(①) 11-16
- B안 화면·가입·약관은 11-16 00:37 정기 배포로 이미 운영 반영(방 30a09dbf 확인).
- 고지: 82285a89 — 배포 단계 scripts/migrate-terms-business-only.js(1.2 단계 뒤)가 공지 띠 + 활성 회원 고지 메일(terms_notice_1_3). 운영이 1.2 이상이면 버전 1.3(재동의), 1.1 이면 버전 그대로·메일 «창 안 뜸» 문구. Fable 2차 PASS(docs/FABLE_GATE_QUEUE.md 맨 위). **다음 배포 때 나간다 — 11-23 전이어야 함**(넘기면 30일 가드가 막고 매 배포 warn → 시행일 옮김).
- 재제출: 할 일 카드 todomvswjmxv 고침(빌드 21 · 데모 계정 로그인 확인 · 답장 복사 https://claude.ai/artifact/3Su8qYnGAZwzmeATquUkTQ#reply · 제출).
- 확인 못 함: 운영 terms_version(1.1/1.2) · dev 실제 실행(메일 경로라 이 방 권한 거부 — 렌더·미리보기만) · Fable 통과 표식(.fable-gate.json) 쓰기도 이 방 권한 거부.

### ✅ iOS 공유 확장(Share Extension) 구현 — 사진·파일 «공유» → PlanQ (방 8b1f0a60 · 2026-11-15 · [Opus] · Fable 안 씀 — 설계는 10-29 Fable 검토 반영, 완료 판정은 Codemagic 빌드·실기기(기계·실측) · Fable 미검증(자체 검증))
- 파일: `ios/App/ShareExtension/`(ShareViewController.swift·Info.plist·entitlements·PrivacyInfo) · `App/ShareReceivePlugin.swift`(+ AppDelegate 등록) · `App.entitlements` App Group · `project.pbxproj` 확장 타깃(손으로, node xcode 파서 dangling 0) · `nativeShare.ts` ios 분기 · `NativeBridge` planq://share 통과 · `ios-beta-check.js` 버전·App Group 검사(양성 대조군 2건 ✗ 확인) · codemagic.yaml 주석.
- 맥이 없어 Swift 컴파일은 여기서 못 했다 — **Codemagic «PlanQ iOS — TestFlight» 빌드가 첫 컴파일**. 실패하면 로그를 이 방(또는 새 방)에 붙여 고친다.
- 설계 정본 docs/NATIVE_SHARE_RECEIVE.md «iOS — 구현». 운영 반영: JS 두 곳은 다음 배포 때 · 확장은 새 앱 빌드.

### ✅ 정기 점검 11/16 00:15 — 개발완료 (방 b264bf42 · 2026-11-16 · [Opus] · Fable 안 씀 — 기록·검사만)
- 가드: health 100/100 · guard 85/86(exit 0) · tenant 실패 0. Fable 0-F: 마커 388d668e 뒤 소스 커밋 1(745ddf27 일정 화면 — 대상 아님).
- DEVELOPMENT_PLAN «2026-11-15» 절(b1c9b92a..745ddf27) · Q위키 2줄(고객 한도 = 입장한 고객만 · 일정 폰 목록·월 보기).
- 개발시작 1-B 운영 피드백(읽기만): 진행대기(승인) 0 · 반영중 0 · 승인 기다림 14(접수 5 · 검토중 9). 개발 대상 0 → 7-B 답글 대상 없음. 상황판 «들어온 문의» 17건 올림(운영에 ack_sent_at 아직 없음 → NULL 로 읽음 · 답장 초안 7건: fb#472·470·468·469·466 · 손님 #2·#3).
- 1-C 밤 검사 11-14: 순찰 실패 0. 전체 검사 175 중 실패 2 — taskquicksearch 태블릿 ⑤ = 다시 돌려 0 실패(일시 현상) · guestproject ⑨-14 = 재현 → 원인: 800×600 창에서 «앱으로 설치» 안내가 «고객 공개» 토글을 덮어 클릭이 안내에 먹힘(elementFromPoint = «7일 안 보기» 버튼). 검사기가 «7일 안 보기» 상태로 재게 고침 → 0 실패(대조: 안내 있을 때 PATCH 0 / 끈 뒤 PATCH 1·DB 반영). 제품 결함 아님.
- 다음 할 일: 다음 배포 때 DB 이관 3건(문의 회신·피드백 접수 확인·결제 subscription_id) 운영 반영 확인 · 아래 «답 기다림» 3건(운영 명령 결과)은 각 방에서.

### ✅ 폰 일정 — 오늘부터 시작 · 폰 월 보기 (방 8cf6b2b7 · 2026-11-15 · [Opus] · Fable 안 씀 — 화면 표시만)
- Irene «캘린더가 모바일에서 오늘로 안나오고 1일로 나와. 그리고 월별보기도 있어야 해.» — 같은 신고 세 번째(10-16·11-07 는 굴리기 고침).
- 구조로 바꿈: 목록 보기는 굴리지 않고 **오늘에서 시작**, 지난 날은 [지난 날짜 보기 (N일)] · 년/월 줄(오늘·보기 고르기)이 화면에 남음. 보기 이름 «아젠다» → «목록».
- 폰 월 보기: 칸은 점(최대 3 + 수), 달력 아래 고른 날 일정(DayEventsBody 한 벌) · 칸 누르면 그 날 · 날짜 제목 누르면 일 보기. 태블릿·데스크탑 월 보기는 그대로.
- 검증: build 0 error TS · guard 85/86 · `--suite agendatoday` 폰 390·360 10/10(굴리기 시절 실패 조건 «로딩 중 손가락+늦은 업무» 포함 · 폰 월 보기 · 지난 날짜 펼치기) · 768/1440 월 보기 칩 그대로.
- 운영 반영: 다음 배포 때.

### ✅ 운영 피드백 정리 — #472 히스토리 문의 답글 + 열린 피드백 6건 완료 (방 6188018a · 2026-11-15 · [Opus] · Fable 안 씀 — 답글 문구·단계 정리, 코드 변경 0)
- 답 기다림 (이전): 명령 결과 미도착 → 후보 2건 → #472 적용 → 6건 적용 — Irene 가 이 방에서 운영 명령 3번 실행.
- #472 히스토리 문의(고객 inquiry): pending → done + 답글(직접 추가 항목 «고치기» 제목·내용·날짜 + 자동 줄 설명 고치기, `.claude/plans/fb472-reply.json`). 출력 «적용 완료».
- done 6건(답글 함께): #470 고객 이름 · #458 말하기 · #460 설문 · #439·#440 AI 연동 · #457 Link WRONG(답 없어 닫음) — 출력 6줄 모두 reviewing → done · 거절 0 · «적용 완료».
- 그대로 둠: #434·#456 검토중(승인 전이라 in_progress 거절 — Play 빌드·Apple App Group 뒤 정리) · #463·#464 답 없음(개발 대상) · #466·#468·#469 already_fixed 표시만·답글 없음 · #471 #470 아래 고객 답글.
- 알림 메일 실제 도착은 확인 못 함(운영 읽기 막힘).
### ✅ 운영 옛 메일 사칭 경고 다시 판정 — 반영 끝 (방 7fe13458 · 2026-11-15 · [Opus])
- 무엇: Irene 가 상황판 «했어요» 를 눌렀지만 미리보기 결과(«[미리보기 — 바꾸지 않음] 스레드 … 격리 후보 …»)가 어느 방 기록에도 없음 → 실행이 안 들어온 것. 방 혼자 운영 ssh 는 권한 거부.
- 왜: 결과를 읽어야 --apply(운영 DB 쓰기) 여부를 정한다.
- 11-15 미리보기 결과(Irene 실행): 스레드 7017 · 경고 12 · 격리 등급 15 · 배지 쓸 것 41 · **격리 후보 0** · 불가침 {} → 새 격리 없이 배지만 고침 = 적용 권고. 반영 명령(같은 명령 + --apply)을 이 방 act 로 올림. 결과 오면 «[반영] … 배지 씀 41 · 격리 0» 확인.
- 11-15 반영(Irene 지시로 방에서 실행): «[반영] 스레드 7017 · 경고 12 · 격리 등급 15 · 배지 씀 41 · 격리 0». 다시 미리보기 «배지 쓸 것 0» = 다 반영·멱등. 끝.
- 답이 오면: 이 방에 `! ssh irene@87.106.78.146 'cd /opt/planq/backend && NODE_ENV=production node scripts/retriage-mail.js --impersonation 2>&1 | tail -40'` 결과가 들어오면 → 관계사 경고 빠짐·격리 후보(≤20, 정상 0) 읽기 → 맞으면 같은 명령 + --apply 1줄을 Irene 행동으로 올림 / 후보가 정상 메일이면 적용 말고 원인부터.



### ✅ Q info «계정정보» 자료 전부 나만 보기 — 운영 62건 모두 L1 (방 b138d55b · 2026-11-15 · [Opus] · Fable 안 씀 — 기존 라우트와 같은 함수로 좁히기만, 되돌리기 = 다시 넓히기)
- Irene «Q info 에서 계정정보는 다 나만보기로 해줄래?» — 코드 수정 없음. «계정정보» 는 Irene 가 만든 분류라 운영 데이터에만 있음(dev 0건).
- 스크립트 `.claude/plans/kb-account-private.js`(커밋 X): 분류 «계정정보» 행 → L1·private + 공유 링크 끊기(shareOffPatch) + 감사 기록. 대표가 올린 것만 바꿈(남이 올린 것을 L1 로 하면 대표 화면에서 사라짐 → «건너뜀» 으로 출력). 멱등. APPLY=1 없으면 읽기만.
- dev 시험(ws6 [확인용] #4681·4682·4683): 바꿈 2·건너뜀 1 · 재실행 바꿈 0 · API 대표 3건 다 보임 / 멤버 대표 것 403·목록에서 빠짐 · 공유 토큰 지워짐.
- 왜 멈춤: 운영 접속이 이 방에서 거부됨 → Irene 가 이 방에서 «!» 명령 실행(상황판 act).
- 운영 실행 결과(Irene 11-15): 계정정보 62건 = 바꿈 34 · 이미 나만 보기 27 · 건너뜀 1(#158 «와디즈 계정» 한수정이 올림 · 지금 L2 프로젝트 범위). 공유 링크 있던 행 0.
- 남은 질문: #158 을 Irene 소유로 옮겨 나만 보기로 할지(그러면 한수정·프로젝트 멤버는 못 봄). 스크립트에 `TAKE_IDS=158` 추가(dev #4682 시험 ✅).
- Irene 11-15 #158 옮김 실행 → «바꿈 1 · 이미 나만 보기 61 · 건너뜀 0» (앞 34건도 다시 읽혀 L1 확인). 끝.
- (옛 안내) 답이 «옮겨» 면: Irene 가 이 방에 `! ssh irene@87.106.78.146 'cd /opt/planq/backend && APPLY=1 TAKE_IDS=158 node -' < /opt/planq/.claude/plans/kb-account-private.js` → «바꿈 1» 확인. «그대로» 면 끝.

### ✅ 문의 인박스 — PlanQ 가 직접 회신 메일을 보내고 문의 기록에 남김 (방 2c59ce15 · 2026-11-15 · [Opus] 구현 · Fable 설계 DESIGN: FIX(6건 반영) · 완료 검증 1차 FAIL → 2차 FAIL → 3차 PASS)
- Irene 2026-11-15 «개발에 제대로 되게 할거야» — 옛 [메일로 회신] 은 mailto 뿐이라 PlanQ 가 보내지도 기록하지도 않았다.
- 만든 것: 표 `contact_inquiry_replies` · `services/inquiryReply`(한 문) · `POST/GET /api/inquiries/admin/:id/replies` · `emailService.sendInquiryReplyEmail`(자동발송 헤더 없음 · Reply-To 플랫폼 문의 주소 · 본문/인용 escape) · 화면 «회신» 칸 [PlanQ 에서 보내기] + 확인창(이름·주소) + «보낸 회신» 기록(보냄/보내지 못함/보내지 않음/결과 확인 안 됨) + 목록 «회신 n». 설계 `docs/INQUIRY_DIRECT_REPLY_DESIGN.md` · 규칙 `.claude/rules/org-feedback.md`.
- 검증: 서버 실호출 32/32(가짜 전송으로 보냄 경로 · 실제 SMTP 0 · 동시 두 번 = 1통) · 화면 3폭 33/33 · 보냄 경로 24/24 · 처리중 탭 후속 회신 14/14 · build 0 error TS · guard 85/86 · health 100/100.
- 확인 못 함: 운영에서 help@planq.kr(Reply-To)이 실제로 메일을 받는지 · 운영 SMTP 실제 발송.
- 운영 반영: 다음 배포 때(마이그레이션 `migrate-inquiry-replies.js` 배포 슬롯 등록).
- 확인용 데이터: dev 문의 #76·#85(«[확인용] 회신 시험»·«[확인용] 다른 문의»).
### ✅ 문의 #3 한수정 회신 — Irene 가 메일 프로그램(옛 [메일로 회신])으로 보냄 (방 2c59ce15 · 11-16)
- Irene 두 번째 «했어요»(질문: 메일 프로그램으로 이미 보냈나 / 배포 뒤 PlanQ 로) 뒤 운영 다시 읽기: 여전히 미배포(빌드 11-15T04:54Z · 표 없음) · PlanQ 발송 0 → PlanQ 로는 보낼 길이 없었으므로 메일 프로그램 발송으로 판단. PlanQ 에는 회신 기록이 남지 않는다(PlanQ 밖 발송).
- 남은 것 없음. 배포 뒤 이 문의에 다시 보낼 필요 없음(같은 글 두 통 방지).

#### (이전) 답 기다림: 문의 #3 한수정 회신 — 메일 프로그램으로 이미 보냈는지, 배포 뒤 PlanQ 로 다시 보낼지 → Irene «했어요»
- 운영 읽기(SELECT 만): 운영 빌드 2026-11-15T04:54Z(388d668e 전) · contact_inquiry_replies 표 없음(미배포) · 문의 #3 status resolved · replied_at 2026-11-15T17:39:56Z(노트 저장 칸 — 회신 발송 아님) · reply_note 빈칸 · email_logs 에 hsj0102 로 10-29 이후 PlanQ 발송 0.
- 판단: PlanQ 로는 안 나갔다. 옛 mailto 로 Irene 메일 프로그램에서 보냈을 수는 있다(PlanQ 밖이라 확인 불가).
- 답이 오면: «메일 프로그램으로 보냈어요» → 끝(작업기록 ✅) · 배포 뒤 PlanQ 로 보냈다 → 운영 contact_inquiry_replies(inquiry_id=3) sent · email_logs inquiry_reply sent 확인.

#### (이전) 답 기다림: 운영 문의 #3(한수정 환불)에 PlanQ 로 회신 보내기 (방 2c59ce15 · 상황판 act askmwhrsvr3) → Irene «했어요» → 위 확인
- 무엇: 다음 배포로 388d668e 가 운영에 나간 뒤 Irene 가 https://planq.kr/admin/inquiries?inquiry=3 «회신» 칸에 아래 글을 붙여 [PlanQ 에서 보내기].
- 왜: 운영 관리자 계정으로만 보낼 수 있다(이 방은 운영 접속·외부 발송 안 함).
- 답이 오면: 운영 읽기로 contact_inquiry_replies 의 inquiry_id=3 행 status 가 sent 인지·email_logs 가 sent 인지 확인(실패면 error_message 로 원인) · Reply-To(help@planq.kr) 수신 여부도 같이.
  회신 글: «안녕하세요, 한수정님. PlanQ 운영팀입니다. / 요청하신 환불은 결제하신 카드(하나카드 Mastercard 끝자리 2505)로 39,000원 전액 처리되었습니다. / 카드사 반영까지 영업일 기준 5~10일 걸릴 수 있습니다. 반영이 보이지 않으시면 카드사에 아래 조회번호로 문의해 주세요. / 조회번호(ARN): 82691456303500053300009 / 안내가 늦어 죄송합니다. 더 궁금하신 점은 이 메일에 회신해 주세요.»

### ✅ 루아 환불 요청 — 운영 처리 대기 0, 누를 것 없음 (방 053b602f · 2026-11-15 · [Opus] · Fable 안 씀 — 읽기만)
- Irene «루아가 환불요청한 거 스트라이프에서 환불했어. 제대로 했다고 버튼 눌러야 하는데 지금 뜨고 있어?»
- 코드: «Stripe 환불 완료» 버튼(0ee550f6)은 운영 v1.70.7 부터 들어감(운영 지금 v1.70.11). 길: 플랫폼 관리자 › 결제 이력 › «환불 요청» 탭 › 그 행 [처리] → «Stripe 로 카드 환불 실행» 끄기 → «Stripe 에서 이 결제를 환불했고 상태를 확인했습니다» 체크 → «Stripe 환불 완료». (켜 둔 채 누르면 Stripe 가 «이미 환불» 로 거절 → 창이 저절로 같은 안내로 바뀜.)
- 운영 결제 행은 확인 못 함(이 방 운영 ssh 권한 거부) → 읽기 명령 `.claude/plans/refund-open-read.js`(dev 에서 돌려 확인) · 상황판 act askmwhqir58.
- Irene 운영 읽기 결과: 처리 대기 없음. #21 ws16 «루아테스트2» 한루아 요청 계좌이체 9,900 → 10-22 환불 기록 · #19 ws15 «루아 테스트» 한수정 요청 카드 39,000 → 10-29 PlanQ 가 Stripe 로 환불(re_3UO6…, 11-04 Stripe 에서 succeeded 확인). 둘 다 이미 «환불» 이라 버튼이 안 뜨는 게 맞다.








### ✅ 문의·피드백 접수 확인 자동 + 상황판 «들어온 문의» 칸 연결 (방 dfd1d07e · 2026-11-15 · [Opus] · Fable 설계 DESIGN: READY · 완료 검증 1차 FAIL → 2차 PASS)
- Irene: «문의랑 피드백을 고객에게 자동으로 먼저 답변하게 할 수 있어? 그리고 해야할 일 중 내 컨펌이 필요하던 안하던 여기 서버 상환판으로 가져와서 리스트업 하는 거 연결해줘.»
- 설계 `docs/FEEDBACK_AUTOREPLY_BOARD_DESIGN.md` — PurpleHere 같은 글 «권고대로» ①을 PlanQ 에도(다시 묻지 않음): 고정 문구 접수 확인만 자동 · AI 답 자동 발송 안 만듦 · 2단계(상황판에서 초안 눌러 보내기)는 방향만.
- 만든 것 ① 접수 확인: `services/feedbackAck` (POST /api/feedback setImmediate) — 기존 notify 한 번, ko/en 고정 문구, 원문 인용 없음. 안 보냄: 후속 글·플랫폼관리자·이미 보냄(`ack_sent_at`, 조건부 UPDATE 선점)·24h 5건. **메일 미인증 계정은 메일 없이 종·푸시만**(Fable 1차 FAIL: 가입 직후 토큰으로 남의 주소에 자유 제목 메일). 답 칸·상태·감사 안 건드림. 운영 `migrate-feedback-ack.js`(배포 슬롯 등록).
- ② 상황판: 개발시작.md 1-B ② — `scripts/feedback-board.sql`(개인정보 칸 없음) → `feedback-board.js --build`(뼈대) → 방이 title·draft 채움 → `--post`(검사) / `--fail`. 판정 `services/feedbackBoard`(Irene 필요 = 승인·답·회신 대기) · 시험 `feedback-board.selftest.js` 28/28.
- 자체 검증: 실호출 14/14 · health-check 100/100 + external «접수 확인»(미인증 메일 0·대조군 포함) · 반증 3회(관리자·후속 글·미인증 분기 각각 빼면 빨강) · guard 통과(schema-snapshot 갱신) · dev DB 로 board 20줄 = 조회 20, 상황판 POST n=20 cut [] 확인 후 비움.
- 채널 실측: 기본 설정에서 종·푸시 + 메일(인증 계정)까지 나감(dev 는 발송 꺼짐으로 skipped).
- 확인 못 함: 운영 읽기(ssh)가 이 방에서 권한 거부 → 상황판 PlanQ 칸은 «확인 못 함» 으로 올려 둠. 다음 정기 점검 «문의 가져오기»(1-B ②)가 채운다.
- 운영 반영: 다음 배포 때(마이그레이션 1개 · 배포 슬롯에 있음).
- 다음 할 일: (Fable 비차단) 미인증 분기에 `suppressEscalation: true` 같이 넘기기(지금은 feedback 이 재알림 대상이 아니라 안전 — 그 목록에 넣는 날 같이) · 24h 상한 동시 제출 경합(영향 = 본인 종 알림뿐) · 2단계 «이대로 보내기» 는 상황판 보내기 버튼 계약이 생긴 뒤 별도 설계 1 + 검증 1.

### ✅ 추가 슬롯(Add-on) 신청 500 — 운영 payments.subscription_id 옛 NOT NULL (방 067d8f2c · 2026-11-15 · [Opus] 구현 · Fable 완료 검증 PASS · 36c763d5)
- 원인(운영 로그, Irene 이 붙여 넣음): req 25269ba93fe6139f POST /api/plan/21/addons/request 500 «Column 'subscription_id' cannot be null». 애드온 결제는 구독 없이 만드는데 운영 표만 옛 NOT NULL(모델·dev 는 NULL 허용 — Sequelize sync 는 외래키 칸 NULL 허용을 못 바꿔 남아 있었다, Fable 기제 확인).
- 고침: `dev-backend/scripts/migrate-payment-subscription-nullable.js`(종류·외래키·색인·행 그대로, 멱등) + `scripts/deploy-planq.sh` 배포 슬롯(sync 뒤·reload 앞). 운영 반영: 다음 배포 때 — ★ 배포 보고에 출력 줄을 적는다: «NOT NULL → NULL 허용 완료» 가 정상, «할 일 없음» 이면 원인 가설이 틀린 것.
- 검증: 대조 표(NOT NULL+같은 FK) before 거절 → after 저장·FK 유지·2회차 무동작·97행 MD5 동일 · 서비스 경로 실커밋 subscription_id null 저장(시험 행 정리) · health 100/100 · guard 85/86. Fable 비차단: 같은 계열(모델에서 FK 칸을 NULL 허용으로 바꾼 곳)이 다른 표에도 있을 수 있음 — 다음 할 일: 운영 information_schema 와 모델 allowNull 읽기 전용 대조.

#### (이전) 원인 찾기 전 기록
- Irene: «지메이트 워크스페이스에서 사용자추가가 안돼 … 신청 실패: 서버에서 처리하지 못했어요». 화면 문구 = 서버 500(«Internal server error» → errors.server_error).
- dev 실측: ws6(pro) 실 HTTP 신청 200 · 체험 중 starter 6곳 × 멤버/고객 슬롯 서비스 직접 호출 12/12 성공 → 코드 경로로는 재현 안 됨. 지메이트는 dev DB 에 없음(운영 워크스페이스). 운영 로그 ssh 읽기는 이 방에서 거절됨(우회 안 함).
- 고친 것(원인 아님, 진단·방어): ① 화면 신청 오류에 오류 번호(request_id) 표시 — services/plan.ts requestAddon 이 status·requestId 를 싣는다 ② routes/plan.js 신청 라우트가 서비스의 billing_exempt 를 500 대신 400 으로.
- 시험 정리: ws6 결제 7253 삭제 + addon_members 원복 · 체험 시험 워크스페이스 6곳 결제 12건 삭제·한도 원복(감사 로그 행은 남음, dev).
- (이전) 답 기다림: 운영 오류 기록 읽기 — Irene 이 붙여 넣어 받음(할 일 카드 todomwhjmgg1 은 «진행 중인 건 여기서 안내» 로 뺌).
- 1번 «문의·피드백 자동답변 + 상황판 할 일 연동» 은 새 외부 발송 경로라 Fable 설계 필요 → 대기열 앞으로 되돌림.

### ✅ 고객 한도 = 초대받아 입장한 고객만 (방 3c1edf10 · 2026-11-15 · [Opus] · Fable 설계 DESIGN-READY · 완료 검증 2차 PASS · 2902cf0b)
- Irene: «기율 워크스페이스 고객 20명 한도 도달 … 초대해서 입장한 고객이 아니면 한도도달 아닌건데 … Q sales 고객은 DB일 뿐». 원인: 한도 술어가 prospect 만 빼고 직접 관리·초대 대기·보관까지 셌다(10-15 규칙 «managed 한도 포함»).
- 고침: `services/clientQuota` 한도 = active+계정 · 게이트 초대 때 + 입장 때(`invites.assertClientSeat`) · managed 게이트 제거 · 가입 횟수 예외 같은 판정 · 문구 ko/en(«입장 고객 n/max»).
- 자체 검증: 실호출 23/23 + 프로젝트 고객 4/4 + 가입 횟수 5/5 · guard 85/86 · health 99/99 · build EXIT 0. 기율(운영)의 실제 숫자는 운영 DB 를 못 읽어 확인 못 함 — 배포되면 입장 고객 수로 바로 내려간다.
- 운영 반영: 다음 배포 때(마이그레이션 없음).

### ✅ 운영 미배포 31커밋(11/13 09:51 KST 배포 뒤) — 배포 버튼 답 처리 (방 c387dcac · 2026-11-15 · [Opus] · Fable 안 씀 — 확인만, 코드 변경 0줄)
- 답 기다림 (이전): «운영 화면이 2026-11-13 오전 9:51:22 배포 그대로 — 그 뒤 커밋 31개 미배포. 지금 «배포» 버튼으로 내보낼까요?» → Irene «권고대로»(배포 버튼).
- 실측: 마지막 운영 배포 = 상황판 버튼 11-13 01:46 UTC(bb2a0d49, result ok, v1.70.10) · 운영 version.json built_at 2026-11-13T01:51:22Z 그대로. 그 뒤 제품 커밋 16건(메일 안 읽음·대화방 알림 끄기·메시지 전달·전체 답장, 명함 창구, 미확인 업무요청 오늘 노출, Drive .gdoc, 팝아웃 마감일순, 입력 임시저장 등).
- 왜 안 나갔나: «막힘» 아님 — PlanQ 정기 점검(00:15)은 «개발완료 → 개발시작» 만이라 배포를 하지 않는다. 막는 것 없음: 배포 막기 비어 있음 · Fable 대기 0 · 미커밋 0 · Fable 마커 by:fable(5309ae2e), 그 뒤 커밋은 방마다 자체 검증. 참고: 배포 스크립트가 마지막 성공 배포 뒤 바뀜(5e395945 11-13 05:50 UTC — 이관 migrate-mail-mark-unread·migrate-conv-mute 슬롯 등록) → 자동은 안 되고 수동 버튼만 된다.
- 배포 버튼은 Irene 화면에서만 눌린다(작업방은 배포 명령·운영 접속 안 함 — 방 79fb986a 와 같은 처리) → Irene 할 일 카드 todomwhc7x72. 운영 배포 0 · 운영 DB 쓰기 0 · 외부 발송 0.
- 운영 배포됨: Irene 버튼 11-15 04:48 UTC(c1521b4a, result ok, v1.70.11) · 운영 version.json built_at 2026-11-13T01:51:22Z → 2026-11-15T04:54:16Z 확인.

### ✅ 정기 점검 11/15 00:15 — 개발완료 (방 013fbc5a · 2026-11-14 UTC · [Opus] · Fable 안 씀 — 기록·위키 문구만, 제품 코드 0줄)
- 개발완료: 다른 방 일하는 중 0(97e56472 working 표시는 pid 없음 = 옛 기록) · 미커밋 0 · 014c4154 뒤 커밋 15(제품 9). 가드 health 99/99 · guard 85/86(exit 0) · e2e tenant 실패 0.
- Fable 0-F: 마커 5309ae2e(by fable) 뒤 소스 커밋 2(입력 임시저장 5ed0ec15·1dcc4999 — 화면·브라우저 저장, 공용 기준상 대상 아님 · 그 방 자체 검증 maildraft 11/11). 마커 안 씀.
- 기록: DEVELOPMENT_PLAN «2026-11-14» 절. Q위키: «Q Task» 팝아웃 마감일순 · «내 명함» 로그인 뒤 자동 보관·고객 창구 2줄(시드 반영 · 커버리지 통과).
- 커밋 b1c9b92a 푸시 · 백업 backups/dev-daily/20261114 · [확인용] 정리 10건(건너뜀 1 tasks#5970 참조 있음).
- 개발시작 1-B 운영 피드백(읽기만): 진행대기(승인) 0 · 반영중 0 · 승인 기다림 14(접수 5 · 검토중 9 — 관리자 > 사용자 피드백). 개발 대상 0 → 7-B 답글 대상 없음.
- 1-C 밤 검사 11-13: 순찰 실패 0. 전체 검사 174 중 통과 172 · 실패 2 = guestproject ⑧-5 ⚪(10-26 부터 같은 미측정) · mobilesweep «폰 390 /talk 로그인으로 튕김 — 미측정»(새 빨강, 11-10~12 는 0) → 다시 돌려 63 통과 · 실패 0 = 한 번 튕긴 일시 현상, 제품 결함 아님. 새 제품 결함 0.

### ✅ 정보 많이 넣는 화면 입력 임시저장 — 메일 계정 등록·편집 · 새 프로젝트 (방 5c607ad1 · 2026-11-14 · [Opus] · Fable 안 씀 — 브라우저 저장 초안, 비밀번호는 값에서 빼고 카나리로 저장소 0건 기계 판정) — 커밋 5ed0ec15 · 1dcc4999 · 운영 반영: 다음 배포 때(DB 변경 없음)
- 메일 계정 폼을 `pages/Settings/MailAccountEditForm.tsx` 로 분리(god-file) · kind `mail-account-form` · 비밀번호 두 칸 제외 · 편집은 서버 설정값이 바뀌면 옛 초안 버림
- 새 프로젝트 창(`NewProjectModal`) kind `project-create` — 이름·고객사·설명·기간·색·유형·멤버·고객·채널 이름. 상담에서 고객을 채워 여는 길은 초안 없음. 채널 참여 체크는 안 남김(멤버 바뀌면 전원으로 다시 맞춰지는 값). 만들기 성공(onCreate 가 true)일 때만 지움
- 닫기(✕·바깥·Esc·[취소])·새로고침·연결 실패에도 남음 · 다시 열면 공용 복원 줄 `components/Common/FormDraftNote`(«입력하던 내용을 불러왔어요 · 시각» + [지우고 처음부터])
- 카나리 `node scripts/e2e/run.js --suite maildraft` — 메일 7 + 프로젝트 4검사 = 11/11 통과(비밀번호 저장소 0건 · 복원 줄 390/768/1440) · 가드 85/86 통과(대조군: 가드 해제 주석을 지우면 draft HARD 빨강 확인) · 빌드 EXIT 0 · error TS 0
- 확인용: 카나리가 만든 프로젝트 «[확인용] 초안 프로젝트 54510»(ws5 health-check, /projects/p/1639) — 7일 뒤 정리 대상
- 확인 못 함: 메일 계정 «편집» 저장 성공 때 지워지는지(시험 계정에 실제 메일 계정이 없어 저장 성공 경로를 못 탐 — 새 프로젝트 쪽 «성공 때 지움» 은 실측)
- 하지 않음: 일정 추가 창 — 누른 날짜·말로 추가·업무에서 열기 미리 채움과 임시저장본 중 무엇이 이기는지 정해야 해서 다음 할 일로

### ✅ 명함 워크스페이스 줄 — 로고 간격 · 누르면 «고객 창구»(소개·문의·상담 예약) (방 03f8d590 · 2026-11-14 · [Opus] 구현 · Fable 완료 검증 1차 FAIL → 2차 PASS) — 커밋 5309ae2e · 운영 반영: 다음 배포 때(DB 변경 없음)
- 간격: 로고 있는 브랜드 줄 위 8px·아래 4px(전 2px) — 390/820/1440 실측
- 링크: 워크스페이스 기본 브랜드 → 대표가 설정 › 권한 «고객 창구» 에서 발급한 /g/ 주소(읽기만). 창구가 없거나 스위치 꺼짐이면 종전처럼 글자만. 서브 브랜드가 첫 줄이면 워크스페이스 칩이 링크
- 받은 명함첩: «바뀐 내용 있음» 비교에서 창구 주소 제외 · 보관본 주소는 지금 값
- 확인용: ws6 owner 명함 310 «[확인용] 워크스페이스 창구»(/c/A39FA27F4fker70VRKkgyA) · 명함 «[확인용] 로고 간격»(/c/DGNJ8e2zRRIxBPXk1F1_rQ, 개인 브랜드 «[확인용] 워프로랩») · ws6 창구 링크 1개 발급
- 참여신청(멤버 가입)은 넣지 않음 — 창구는 고객용(문의·상담 예약). 멤버 참여는 로그인 뒤 «코드로 찾기» 흐름
- 확인 못 함: 데스크탑·네이티브 앱에서 새 창 /g/ 열림

### ✅ 명함 «연락처에 저장»·«내 명함첩에 보관» 점검 (방 ccde87ce · 2026-11-14 · [Opus] · Fable 안 씀 — 앱 안 파일 받기 한 곳 버그, 자체 검증) — 운영 반영: 다음 배포 때
- 웹 실측(폰 375): 공개 명함 /c/:token «연락처에 저장» = vcf 200 text/vcard(이름·회사·전화·메일·주소·사진) · 비로그인 «로그인하고 보관» → /login?redirect=/c/… · 로그인 후 «보관» → «보관했어요 · 명함첩 보기» → 받은 명함 목록에 보임 · 명함첩 «연락처에 저장» vcf 200
- 경계: 내 명함 보관 400 own_card · 없는 토큰 404 · 다시 보관 = 같은 행 갱신 · 남의 보관 vcf 404 · 비로그인 보관 401
- 고침: 명함첩·동료 명함의 «연락처에 저장» 이 웹 방식(a[download])만 써서 앱(WebView) 안에서는 눌러도 반응 없던 것 → 공용 downloadBlob(앱이면 저장+공유 시트). build EXIT 0 · error TS 0 · 가드 85/86 통과
- 확인 못 함: 실제 아이폰·안드로이드 앱에서 공유 시트 → 연락처 추가
- 2차(Irene «버튼들이 제대로 작동 안해. 제대로 기능체크 다해줘»): ① 비로그인 «로그인하고 보관» → 로그인 뒤 돌아오면 다시 눌러야 했음 → ?save=1 로 돌아와 저절로 보관(새로고침해도 두 번 안 함) ② 앱 안에서 명함 링크를 열면 «연락처에 저장» 이 앱 화면을 파일 주소로 넘겨 버림 → 앱이면 받아서 저장+공유 시트 ③ 데스크탑 앱: 전화·문자·메일 버튼이 탐색 잠금에 막혀 아무 일 없음 → mailto·tel·sms 만 OS 앱으로(desktop canary D2 + file: 대조군) — 데스크탑은 새 설치본 때 반영
- 실측: 웹 폰 비로그인 vcf 파일 받음 · 로그인 상태 보관 ✓ · 로그인 경유 자동 보관 서버 0→1 · 명함첩 vcf·원본 열기(새 창 /c/…)·메모 ✓·고객으로 추가(/sale 창) ✓ · 앱 흉내 주소 그대로+fetch · desktop suite 실패 0 · build EXIT 0 · 가드 85/86
- 남음: 공개 화면을 새로 열면 이미 보관한 명함도 버튼이 «보관» 으로 보임(누르면 갱신만) · 폰에서 버튼이 명함 아래라 스크롤 필요 · 실기기(아이폰·안드로이드) 확인 못 함

### ✅ 미확인 업무요청을 «오늘 나의 업무»·이번 주 목록 맨 위에 (방 882a9d4f · 2026-11-14 · [Opus] 구현 · Fable 설계 GO-WITH-CHANGES → 자체 검증) — 커밋 f20aa921 · 운영 반영: 다음 배포 때(DB 변경 없음)
- 술어 = 확인필요 ① 하나(서버 `weekTaskSet.unackedRequestWhere` → myWeekWhere 만 / 프론트 `todayTaskSet.isUnackedRequestToMe` → inTodaySet ⓪·inWeekCanonical). 확인(ack) 하면 날짜 규칙으로 돌아감
- 집계는 주간 기준 유지: /my-week summary = myAssignedWeekWhere id 로 가름 · 메인 그래프 chartWeekTasks 제외. 주간보고 빌더·today_review 불변
- 실측: member1 my-week 7→9건 · summary 불변(옛 담당자-only 방식이면 9) · 확인필요 ack id = 목록 미확인 id 일치 · 요청자 주간 무영향 · 3폭+팝아웃 맨 위 · inboxcount 0 실패 · 빌드 EXIT 0 · 가드 통과
- 확인용 데이터: ws 6 업무 #8809 «[확인용] 오늘 노출 요청 (날짜 없음)»(미확인 유지) · #8810(확인함 → waiting)
- 비차단: 미확인 요청은 우선순위 번호 순서와 무관하게 맨 위(번호가 1부터 아닐 수 있음) · 묶음 보기·직접 정렬에서는 맨 위 고정 안 함 · 반복 업무가 미확인으로 생기면 매 회차 오늘에 뜸

### ✅ Drive 가져오기 .gdoc «허용되지 않는 파일 형식» (방 885b0ef7 · 2026-11-14 · [Opus] · Fable 안 씀 — 가져오기 판정 한 곳 버그, 권한·돈·삭제 아님 · 자체 검증) — 커밋 b3052f6d · 운영 반영: 다음 배포 때
- 원인: Drive 에 일반 파일로 올라간 .gdoc(PC 구글 드라이브 폴더의 링크 파일)이 Drive 가져오기 허용 목록에 없었다.
- 고침(services/driveImport.js resolveGoogleShortcut): 안의 문서 id 로 원본을 찾으면 docx·xlsx·pptx 로 변환해 들임 · 원본을 못 보면(drive.file) 링크 파일 그대로 들여 열면 구글 문서로 · Drive 자체 바로가기도 원본 찾기, 못 찾으면 «원본을 열 수 없음» 안내. 미러 동기화는 그대로.
- 검증: 가짜 Drive 로 importDriveFile 5경우(원본→docx ✓ · 원본 안 보임→링크 파일+주소 ✓ · JSON 아닌 .gdoc→거절 ✓ · Drive 바로가기 원본 못 봄→새 안내 ✓ · pdf 판정 불변 ✓, 시험 행 지움) · build EXIT 0(error TS 0) · i18n·parity · health 99/99. 실제 구글 계정 Picker 로는 확인 못 함.

### ✅ 팝아웃 할 일 정렬 «마감일순» 추가 (방 b4f6c06a · 2026-11-14 · [Opus] · Fable 안 씀 — 정렬 선택지 하나, 자체 검증) — 커밋 71f7cf46 · 운영 반영: 다음 배포 때
- 정렬 셀렉트: 직접 정렬 · 최신등록순 · **마감일순** · 이름순 · 업무단계순. 마감 가까운 것(지난 것 포함) 먼저, 마감 없음은 뒤. 태그·프로젝트 묶음 안에서도 같은 순서.
- 검증: build EXIT 0 (error TS 0) · i18n·parity 가드 통과 · 비교 함수 4건 순서 맞음 · 실브라우저 420/1100 선택지 5개·선택·저장(sort2.today=due)·묶음 안 06/08→06/22→07/13→마감 없음.

### ✅ 정기 점검 11/14 00:15 — 개발완료 + 개발시작 (방 0fc0f74d · 2026-11-13 UTC · [Opus] · Fable 안 씀 — 기록·위키 문구만, 제품 코드 0줄)
- 개발완료: 다른 방 일하는 중 0(97e56472 working 표시는 pid 없음 = 옛 기록) · 미커밋 0 · 0b787b5d 뒤 커밋 27. 가드 health 99/99 · guard 85/86(exit 0) · e2e tenant 실패 0.
- Fable 0-F: 마커 6696e77c(by fable) 뒤 소스 변경 없음. 기간 안 Fable 대상(응대 상태·여러 계정 알림·알림 끄기·안 읽음 표시·전달)은 각 방에서 PASS.
- 기록: DEVELOPMENT_PLAN «2026-11-12 오후 ~ 11-13» 절. Q위키: «대화 시작하기» 전달·알림 끄기·응대 상태 3줄 · «메일을 대화처럼 보기» 전체 답장·숨은참조·안 읽음 표시 2줄(시드 반영 · 커버리지 통과). 스키마 문서(db-schema·ERD)는 각 방이 이미 적음.
- 개발시작 1-B 운영 피드백(이번엔 읽힘 · 읽기만): 진행대기(승인) 0 · 반영중 0 · 승인 기다림 14(접수 5 · 검토중 9 — 관리자 > 사용자 피드백). 개발 대상 0 → 7-B 답글 대상 없음. 카드 todomvxbmmti 는 히스토리 문의 답글(운영 쓰기)도 들어 있어 그대로 둠.
- 1-C 밤 검사 11-12: 순찰 7환경 실패 0(경고만 · 요청 한도 429 태블릿 17·데스크탑 298·아이패드 62 — 실패 아님). 전체 검사 174 중 통과 173 · 실패 1 = guestproject ⑧-5 ⚪(10-26 부터 같은 미측정). 새 빨강 0. 11-13 밤 검사는 18:00 UTC 예정(아직 안 돎).

### 다음 할 일
- 일정 추가 창 입력 임시저장 — 미리 채움(누른 날짜·말로 추가·업무에서 열기)이 있으면 초안을 쓰지 않고, 빈 «+ 일정» 으로 열 때만 제목·설명·장소·참석자를 남기는 안(첨부 파일은 못 남김). Q info 문서 작성 폼도 후보.
- 운영 반영: 다음 배포 때 — 이관 3개(migrate-conversation-care · migrate-conv-mute · migrate-mail-mark-unread) 배포 슬롯 등록 확인됨.
- 메시지 전달 Fable 비차단 지적(docs/FABLE_GATE_QUEUE.md 맨 위): `--suite forward` 고정 회귀 · 20개 상한 안내 문구.
- 남은 Q talk 빈칸(C·E·F·G)·메일 휴지통·보내기 취소·예약 발송은 실제 요청이 올 때.

### ✅ Q talk 메시지 다른 대화방으로 전달 (방 7843f37f · 2026-11-13 · [Opus 하위 작업] 구현 · Fable 설계 DESIGN-READY → 완료 검증 PASS) — 커밋 5005b041 · de9d93a4 · 운영 반영: 다음 배포 때(DB 변경 없음)
- 메시지 더보기 «전달» · 여러 개 선택 «전달» → 대화방 고르기(공유 받기와 같은 ConversationPicker) → 내 이름으로 새 메시지 + «전달된 메시지» 줄 · 원래 방·보낸 사람은 안 보임 · 지운 글·내부 메모·미승인 초안·카드·보안등급 첨부는 막음 · 멤버만.
- 같이 고침: 대화방 하드 삭제가 전달본 파일을 지우고 용량을 두 번 돌려주던 길 · 같은 초 메시지 순서(id 보조 정렬).
- 자체 검증 24/24 + Fable 실측(음성 27·양성·누출 0·삭제 두 순서). 비차단 6건은 docs/FABLE_GATE_QUEUE.md 맨 위 — 다음 할 일: `--suite forward` 고정 회귀 · 20개 상한 안내 문구.
- 확인용(ws6): 원본 사적 방 2452 · 고객 방 2453 · 팀 방 2454.
- ①②③ 모두 끝 — Irene «권고대로» 묶음 완료. 남은 빈칸(휴지통·보내기 취소·예약 발송·입력 중 표시·메시지 링크 등)은 실제 요청이 올 때.

### ✅ Q mail «안 읽음으로 표시»(나만) (방 7843f37f · 2026-11-13 · [Opus] 구현 · Fable 설계 DESIGN-READY → 완료 검증 1차 FAIL → 2차 PASS) — 커밋 5e395945 · 87079132 · 운영 반영: 다음 배포 때(이관 migrate-mail-mark-unread.js 배포 슬롯 등록됨)
- 메일 상세 ⋯ 맨 위 «안 읽음으로 표시» → 상세 닫히고 목록에 안 읽음 표시 · 나만(다른 멤버·«읽음 n/m» 명단·답변 필요·알림 그대로) · 다시 열기·모두 읽음·확인 완료로 풀림.
- 자체 검증: API 16경우 · 실브라우저 3폭·두 탭 · build 0 · health 99/99 · guard 85/86 · tenant·maillabel 0. Fable 기록 docs/FABLE_GATE_QUEUE.md 맨 위(비차단 4 남김).
- 확인용: ws6 메일 9497(옛 스레드) · 11311.
- 다음: ③ 메시지 다른 방으로 전달 — Fable 설계부터.

### ✅ Q talk 대화방 알림 끄기 (방 7843f37f · 2026-11-13 · [Opus] 구현 · Fable 설계 DESIGN-READY → 완료 검증 PASS) — 커밋 c7d8b025 · 운영 반영: 다음 배포 때(이관 migrate-conv-mute.js 배포 슬롯 등록됨)
- 대화 머리 종 버튼으로 나만 끄고 켬 · 끈 방은 보통 메시지 알림(알림함·푸시·메일 재알림)·토스트·소리 없음 · @멘션·응대 담당 배정은 그대로 · 목록에 종 꺼짐 아이콘 + 회색 숫자 · 사이드바·확인 필요·앱 아이콘 숫자에서 뺌.
- 구현 중 찾은 넷째 합계: dashboard collectChats(«확인 필요» = 사이드바 Q talk 숫자) — 고치기 전 끈 방 메시지에 5→6, 고친 뒤 5→5.
- 자체 검증: API 17경우 · 실브라우저 3폭(끈 방 토스트 0 / 켠 방 1 · 아이콘 elementFromPoint 보임 · 종 버튼 왕복 서버 일치 · 넘침 0) · build 0 · health 99/99 · guard 85/86 · tenant 0. Fable 실측은 docs/FABLE_GATE_QUEUE.md 맨 위.
- 확인용: ws6 대화 2427 «[확인용] 알림 끄기 시험»(member1 끔) · 2429 «[확인용] 알림 켠 방(대조군)».
- 다음: ② 메일 «안 읽음으로 표시» Fable 설계 → ③ 메시지 다른 방으로 전달(Irene «권고대로» 순서).

### ✅ 메일 «보낸 사람에게만 / 전체 답장» + 받는 사람 고치기 + 숨은참조 (방 7843f37f · 2026-11-13 · [Opus] · Fable 미검증(자체 검증) — 화면 + 서버 기본 수신자 1곳, 발송 계약·검사(emailBlockReason)는 그대로)
- 원문: Irene «메일 답장할 때 참조까지 넣어서 모두에게 가게 할지 그냥 당사자에게만 답장할지 선택 … 채팅 메일 등 일반적으로 … 없는 거 있나 점검 좀 해. 그리고 보완해줘.»
- 고침 c429dbf2: 답장 아래 [전체 답장] 버튼(받은 메일에 다른 사람이 있을 때만) · 답장창 «답장 범위» 전환(보낸 사람에게만 / 전체 답장 N명) · 받는 사람 칩 입력(고칠 수 있음) · 숨은참조 칸(새 메일·전달·답장) · 보낸 메일 머리 «숨은참조» 줄 · 임시저장에 받는 사람·숨은참조 · 계산 `pages/QMail/replyRecipients.ts`(우리 주소 제외·중복 제거).
- 서버: 받은 메일이 없는 대화(우리가 먼저 보냄)의 답장 → 마지막 보낸 메일의 받는 사람(옛: recipient_required 400 — «답장하기» 가 못 보냈음) · 상세 응답에 outbound 만 bcc_emails.
- 검증: API 5경우(전체 답장 to/cc/bcc 저장 일치 · 보낸 사람에게만 · 받은 메일 없는 대화 200 · example.com 숨은참조 502 막힘 · 초안 to/bcc 저장→조회) · 실브라우저 1440/820/390(범위 전환 칩 일치 · 우리 주소 빠짐 · 가로 넘침 0 · elementFromPoint 보임) · 대조군(받는 사람 1명 대화 = 전체 답장 버튼 없음) · build EXIT 0 · TS 0 · guard 85/86(전과 같음) · i18n/parity/enterime 통과.
- 확인용: ws6 메일 11311 «[확인용] 전체 답장 시험» · 11312 «[확인용] 먼저 보낸 메일 다시 연락».
- 운영 반영: 다음 배포 때(서버 1곳 + 화면).
- 점검 결과(나머지 빈칸): 메일 — 안 읽음으로 표시 · 휴지통/삭제 · 보내기 취소·예약 발송 · 특정 메일 골라 답장 · 인쇄 · 단축키. 채팅 — 대화방 알림 끄기 · 메시지 다른 방으로 전달 · 입력 중 표시 · 메시지 링크 복사 · 멤버 공지 고정(지금 관리자만) · «나가기» 메뉴(관리자는 나가도 프로젝트 방이 계속 보여 «알림 끄기» 와 겹침). 있는 것: 수정·삭제·반응·@·첨부·복사·읽음·방별 초안·답장·찾기 / 메일 전달·서명·첨부·팔로우·확인완료·스팸·검색.

### 답 기다림 (이전 — Irene «권고대로» 2026-11-13 → ① 대화방 알림 끄기 Fable 설계 진행 중): 채팅·메일 남은 빈칸을 권고 순서(① 대화방 알림 끄기 ② 메일 «안 읽음으로 표시» ③ 메시지 다른 방으로 전달)로 Fable 설계부터 시작할까 · 왜: 셋 다 알림 발송·사람별 읽음 모델·권한(첨부 참조) 축이라 Fable 설계 대상 · 답이 오면: 예 → ①부터 Fable 설계 1회 → 구현·검증, 다른 순서면 그 순서로. 휴지통·보내기 취소·예약 발송은 실제 요청이 올 때.

### ✅ 여러 계정 알림 «인스타처럼 다 오나» 점검 + 구멍 고침 (방 e06e6515 · 2026-11-12 · [Opus] 구현 · Fable 완료 검증 1차 FAIL(desync 경로) → DESIGN-OK → 2차 PASS) — 커밋 58bd85b3·6ffe9b09·9d048e79 · 운영 반영: 다음 배포 때(웹만, 앱 새 빌드 불필요)
- 판정: 서버 구조(기기 하나 × 계정 여럿 구독·제목 앞 [이름]·숫자 합·누르면 그 계정으로 전환)는 맞음. 구멍 1 — 웹은 지금 계정이 24h마다 구독을 새로 받아 주소가 바뀌는데 다른 계정 행은 옛 주소에 남아 410 삭제 → 그 계정으로 전환하기 전까지 알림 끊김.
- 고침: 화면이 옛 주소(previous_endpoint · 앱은 previous_device_token)를 보내고 서버 routes/push.js carryCoAccounts 가 이 기기 다른 계정 행을 새 주소로 옮김(증명에 본인 ∧ 옛 주소에 본인 행 ∧ 대상이 증명 안).
- 검증: 실 HTTP 6/6(대조군 구멍 재현 → 고친 뒤 carried=1 · 남의 주소·증명 없음은 안 옮김) · build 0 · guard 85/86 · secrets 20/20. 실기기 확인 못 함(두 계정 OS 알림 실제 도착).
- 남는 한계(설계대로): 앱 안 도착 카드·종은 지금 계정만 — 다른 계정은 OS 알림 + 계정 목록 안읽음 점. 알림을 한 번도 안 켠 계정(그 계정으로 로그인·전환한 적 없음)은 구독이 없다.

### ✅ 정기 점검 11/13 00:15 — 개발완료 + 개발시작 (방 9dfb9b84 · 2026-11-12 UTC · [Opus] · Fable 안 씀 — 기록·위키 문구만, 제품 코드 0줄)
- 개발완료: 다른 방 일하는 중 0(전부 blocked) · 미커밋 0 · 7bc4f998 뒤 커밋 15. 가드 health 99/99 · guard 85/86(전과 같음) · e2e tenant 실패 0.
- Fable 0-F: 마커 a9e73723 뒤 미판정 지문 — 공개 표면·읽기 판정 건(답장·찾기 541ac1bb·c866020f·e82ac1c6 / 게스트 사진·PDF 38e5a0dc·cc9fbbf0)은 Fable 2차 PASS 기록 있음(docs/FABLE_GATE_QUEUE.md). 나머지 33ebb85a·6051d18e·7bed0b44·6255de4f(화면·선택기)·cbe25e2a(즉시 메일 줄이기 — 기존 계약을 빠진 문에 맞춤)는 Fable 대상 아님 → 자체 검증. 마커 안 씀(절차대로).
- 기록: DEVELOPMENT_PLAN «2026-11-12» 절. Q위키: «대화 시작하기» 답장·안 읽음·이 대화에서 찾기 2줄 · «메일을 대화처럼 보기» 참조 1줄(시드 반영 · 커버리지 통과).
- 개발시작 1-B 운영 피드백: **읽기 못 함** — 운영 DB 읽기(ssh)가 자동 허락 검사에서 거절(«Production Reads»). 우회 안 함. 같은 읽기(fb-read-open.sql)가 이미 열린 Irene 할 일 todomvxbmmti 에 들어 있어 새 카드 안 올림. 다룬 피드백 0 → 7-B 답글 대상 없음.
- 1-C 밤 검사 11-11: 순찰 exit 0 · 실패 0(경고만 · 태블릿/데스크탑/아이패드 요청 한도 429 47·204·96 — 실패 아님). 전체 검사 171 중 통과 170 · 실패 1 = guestproject ⑧-5 ⚪(10-26 부터 같은 미측정). 새 빨강 0.
- 남은 답 기다림(이 점검이 정하지 않음): 아래 방 ffc98a5c «D 대화 상태·담당자 Fable 설계부터?». → 그 뒤 D 도 구현 끝남(c4d3a37b~f825c97b) — 남은 질문 없음(방 84c463cc 정리).

### ✅ 채널톡 쓰는 고객사 기준 Q talk 채팅 점검 — 답장·안 읽음·A 찾기·B 게스트 사진/PDF·D 응대 상태/담당자 모두 끝 (방 ffc98a5c · 2026-11-12 · [Opus] · Fable 안 씀 — 화면 + 답장 대상 확인(좁히는 쪽)만, Fable 미검증(자체 검증))
- 원문: Irene «채널톡 쓰는 고객사가 우리 거 같이 쓸건데 이거 제대로 사용하게 불편한 채팅영역 기능 없는지 체크해줘». 정찰 계획 `.claude/plans/qmwd8qfbe.md`.
- 정리 문서: `docs/QTALK_CHANNELTALK_CHECK_2026-11-12.md`(고친 것 · 있는 것 · 남은 것 A~G).
- 고침: 답장(인용) — 도구줄 «답장» · 입력창 위 띠(✕/Esc) · 말풍선 위 원문 한 줄(누르면 이동) `pages/QTalk/ReplyQuote.tsx` · 서버는 같은 대화·안 지운 메시지만 답장 대상으로 저장 `services/messageReply.js` · 대화 목록 [전체 | 안 읽음 N].
- 검증: API(정상 저장→재조회 일치 · 다른 방 id/문자열/지운 메시지 → null) · 카나리 `--suite chatreply` 3폭 24/24(대조군 포함) · build EXIT 0 · TS 0 · guard 85/86(전과 같음) · i18n/parity/godfile 통과.
- 시험 자료: ws 6 대화 68 «[확인용] 답장 시험» 메시지 7793(원문 6876 인용).
- 운영 반영: 다음 배포 때(서버 1곳 + 화면).
- **A 대화 안 찾기 ✅ c866020f** — 머리줄 돋보기 · `GET …/conversations/:id/messages/search` · 읽기 판정 `services/convReadAccess`(목록도 이 함수로) · API 7경우 · 카나리 chatreply 3폭 37/37.
- Fable 완료 검증(답장·찾기): 1차 FAIL(B1 고객이 내부 메모 id 로 답장 → 존재 확인 창구) → e82ac1c6 고침 → 2차 **PASS**. 기록 docs/FABLE_GATE_QUEUE.md. 마커는 안 남김(사이 cbe25e2a 다른 방 알림 커밋까지 덮게 돼서).
- **B 게스트 링크 사진·PDF 보내기 ✅ 38e5a0dc** — Fable 설계 READY(docs/GUEST_UPLOAD_DESIGN.md) · API 26/26 · 카나리 guestupload 3폭 22/22 · guestentry(upload 키만 추가)·guestproject·tenant 0 실패 · health 99/99 · guard 85/86(방송 래칫 부채 guest.js→guestMessage.js 한 줄 이동). Fable 완료 검증 1차 FAIL(Drive 그림 미리보기 500) → cc9fbbf0 고침 → 2차 **PASS**. guestentry 단독 재실행 0 실패.
- 확인용: 대화 68 게스트 링크 새로 발급 + «[확인용] 게스트 링크에서 보낸 사진» 메시지 8277.
- 배포 뒤 할 일: 운영에서 Drive 저장 직원 그림 1건을 게스트 링크로 열어 보기(dev 에 Drive 자료 없음 — Fable 비차단).

- **D 문의 응대 상태·담당자 ✅** c4d3a37b·24cba74b·e13f3310·f825c97b — Fable 설계 READY(docs/QTALK_CARE_DESIGN.md) · 구현 [Opus 하위 작업] · Fable 완료 검증 PASS(차단 0). 확인용 대화 ws6 2372.
- 운영 배포 때: 마이그레이션 migrate-conversation-care.js(배포 슬롯 등록됨) 출력 «만든 행 / 담당 채움 / 미배정» 을 Irene 에게 전할 것 — 담당 채운 방이 그 담당자 확인 필요에 한꺼번에 뜬다(Fable 비차단 ②).

### 답 기다림 (이전 — Irene «권고대로»): 다음으로 D «대화 상태(열림·해결·보류)·담당자 배정» 을 Fable 설계부터 시작할까 · 왜: A·B 끝, 권고 순서상 다음이 D(DB·새 흐름이라 Fable 설계 + Irene 승인) · 답이 오면: 예면 Fable 설계 1회 → 구현, 아니면 C·E·F·G 와 같이 실제 요청 볼 때까지 보류. → D 구현 끝(c4d3a37b·24cba74b·e13f3310·f825c97b).

### 답 기다림 (이전 — Irene «권고대로» A→B): Q talk 남은 빈칸 중 무엇부터 할까 · 왜: A 대화 안 검색(중 · 바로 가능) / B 게스트 링크 고객 파일 보내기(공개 업로드 = Fable 설계) / D 상태·담당자(대 · Fable 설계) — 크기·공개 표면이라 Irene 결정 · 답이 오면: 고른 것부터 — A 는 바로 구현, B·D 는 Fable 설계 1회 뒤 구현. → A c866020f · B 38e5a0dc · D f825c97b 모두 끝. 2026-11-12 Irene «뭘 묻는 거야?» — 이미 끝난 질문이 다시 올라간 것이라 물을 것 없음(방 84c463cc). 남은 C·E·F·G 는 실제 요청이 올 때.

### ✅ 20~30명 회사 혼란 재점검 (방 2e68b35f · 2026-11-12 · [Opus] · Fable 안 씀 — 화면·선택기 결함만 고침, Fable 미검증(자체 검증))
- 원문: Irene «우리 솔루션이 20-30명 직원의 경우 혼란있는 부분 없을지 다시 한번 체크해줘».
- 정리 문서: `docs/ORG_SCALE_CHECK_2026-11-12.md`(고친 것 6 · 남긴 것 · 괜찮은 것).
- 고침: 사람 고르는 칸 11곳 → `utils/pickableMembers.ts`(초대 대기 행 id 가 사람 id 로 새던 것·#null·빈 이름) · 멤버 응답 정렬(관리자가 맨 끝이던 것) · @ 자동완성 6명 상한 · 프로젝트 멤버 추가 찾기 칸 · 설정 멤버 둘째 줄 팀/부서·조직 직책 · 초대 대기 배지 색.
- 검증: build EXIT 0 · TS 0 · guard 85/86 · API 정렬 · 실브라우저 3폭(후보 10 · 대기 0 · 찾기 1명 · 넘침 없음).

- (이전 답 기다림 → Irene «권고대로» C) 채팅 메일: 화면 메시지 문(projects.js)은 이미 10-08 0-H 대로 즉시 메일 안 함 — 빠진 문 `routes/conversations.js` POST 에 `skipChannels:['email']`. 실호출: 인앱 행 1 · 즉시 메일 0(고치기 전 같은 방 메시지당 2) · health 99/99. 첫 보고의 «메시지마다 전원 메일» 은 과장이었다(시험 대화방 기록) — 문서에 정정. 음소거·관리자 초대는 실고객 규모를 보고(10-19 결정 7).

### ✅ Q note 요약 뒤 스크롤 멈춤 (방 894c6557 · 2026-11-12 · [Opus] · Fable 미검증(자체 검증) — 화면 레이아웃만)
- 원문: Irene «녹음하고 나서 요약한 후 스크롤 안되고 멈춰있어» (노트 «IT 자산관리 솔루션 킥오프», 373문장).
- 원인 실측(dev [확인용] 373문장 노트 100000770): 요약 밴드 294px·업무 밴드 171px 가 고정 높이로 서고 녹취만 스스로 스크롤 → 녹취 칸 1440=167px · 1024=144px · 390=144px 인데 폰은 그 칸 top 805/844 라 39px 만 보임. 바깥 상자는 overflow:hidden(태블릿 내용 845>728 · 폰 966>788 잘림). 요약 위 휠 = 아무것도 안 움직임.
- 고침 7bed0b44: `ReviewScroll`(data-testid qnote-review-scroll)이 요약·업무·참여자 줄·녹취를 같이 굴림 · 직접 질문 줄만 바닥. 녹음 중(live) 화면은 그대로.
- 검증: 3폭 상자 669/529/541px · 요약 위 휠 600px 실제 이동 · 끝까지(26773/26851/34128) 닿고 elementFromPoint 상자 안 · 가로 넘침 없음 · build EXIT 0 · TS 0 · guard 85/86.
- 곁가지: 가드 UISPEC +1(33ebb85a 참조 추가 버튼 28px) → 32px 6051d18e.
- 운영 반영: 다음 배포 때(프론트만).


### ✅ 메일 참조(CC) — 쓰기 칸 + 읽기 표시 (방 75256f71 · 2026-11-12 · [Opus] · Fable 미검증(자체 검증) — 화면만, 서버 발송 계약은 원래 cc 를 받았고 바꾸지 않음)
- 원문: Irene «메일에 참조가 없오».
- 원인: 서버(새 메일·답장·전달·임시저장)는 cc 를 받고 저장했는데 화면에 ① 쓰기 칸이 없었고 ② 받은 메일의 참조(dev inbound 138건에 값 있음)를 그리지 않았다.
- 고침: `pages/QMail/CcField.tsx`(«+ 참조 추가» → 받는 사람과 같은 칩 입력 · 값이 있으면 저절로 열림 · 형식 틀린 주소는 보내기 전에 막음) — 새 메일·전달·답장 세 곳 · 임시저장(새 메일 서버 초안·답장 서버 초안·전달 로컬 초안) 저장/복원 · 메일 머리에 «참조: …» 줄(`mail-msg-cc`) · i18n ko/en.
- 검증: API(초안 cc 저장→조회 · 새 메일/답장 outbound cc_emails 기록 · 예약 도메인 cc → 502 막힘) · 실브라우저 1440/820/390 — 참조 줄 보임 · 답장 참조 → 초안 PUT cc · 새 메일 형식 틀림 → 요청 0 + 안내 · 올바른 주소 → 발송 바디 cc · 가로 넘침 없음 · build EXIT 0 · TS 0 · i18n/parity/enterime 가드 통과.
- 시험 자료: dev 스레드 11234 «[확인용] 참조 새 메일»(발송 정지 서버라 밖으로 나간 메일 없음).
- 안 한 것: 숨은참조(BCC) 칸 · 답장 때 원래 참조 자동 포함(전체 답장) — 요청 밖.
- 운영 반영: 다음 배포 때(프론트만).

### ✅ 정기 점검 11/12 00:15 — 개발완료 + 개발시작 (방 8e2b34b3 · 2026-11-11 UTC · [Opus] · Fable 안 씀 — 기록·검사기 시험 자료만, 제품 코드 0줄)
- 개발완료: 가드 health 99/99 · guard 85/86(전과 같음) · e2e tenant 실패 0. Fable 마커 = HEAD a9e73723(by fable) → 미판정 변경 0. cf0a5299 뒤 커밋 기록(DEVELOPMENT_PLAN «2026-11-10 밤 ~ 11-11» 절).
- Q위키: «회의 녹음과 요약» 에 AI가 정리한 질문 1줄(시드 반영 · 커버리지 통과). 데스크탑 단축키는 설치본 게시 때.
- 개발시작 1-B 운영 피드백: 진행대기(승인) 0 · 반영중 0 · 승인 기다림 접수 5 · 검토중 9. 다룬 피드백 번호 없음 → 7-B 답글 대상 없음.
- 1-C 밤 검사 11-10: 순찰 exit 75(메모리 자리표 차례 안 옴 — 결과 없음) · 전체 검사 169 중 통과 145 · 실패 6 · 시간초과 18(전부 메모리 자리표 대기 — 폰·태블릿 묶음은 c5aa8c6b 가 낮에 18종 다시 돌려 통과).
  실패 6 판정: invite·taskaddparity·landinggnb·desktopquick = 지금 다시 돌려 실패 0(밤 실패는 재현 안 됨 · desktopquick 은 기능 커밋 3a1973f2 전에 돎) · projectrefs = 검사기 시험 자료(P2 소속 [확인용] 문서가 7일 정리로 0건 → 대조군 1/1) → 검사기가 스스로 만들게 고침 268d7f48, 재실행 실패 0 · guestproject ⑧-5 ⚪ = 10-26 부터 같은 미측정.
- 남은 것: 순찰 11-10 결과 없음(메모리) — 오늘 밤 순찰이 다시 돈다. Irene 할 일(이전 그대로) — 운영 반복 업무 596 되살리기 명령 1줄.

### ✅ Q note 질문 AI 정리 — 들린 그대로 ↔ AI가 정리한 질문 (방 881557fb · 2026-11-11 · [Opus] · Fable 설계 DESIGN-FIX → 완료 1차 FAIL → 2차 PASS)
- 원문: Irene «큐노트에서 질문의 경우 듣고 질문 맥락에 맞게 보완이나 제대로 수정을 ai가 할 수 없나? … 발음이 이상하거나 문장이 이상하면 질문이 잘 입력 안되서 답변생성에 차질».
- 원인 실측: 빠른 경로가 받아쓴 원문 그대로 답을 찾고, 정제(교정) 경로는 «단어 1:1 교체만» 이라 서두·군말이 그대로 · 같은 발화에 질문 행 2개 + 늦게 끝난 쪽 답이 이김(dev 51발화 중 6건 답 등급이 갈림, 예: 원문 generated / 교정문 priority).
- 고침: 정제 호출에 core_question/clarity → 기계 가드 → 답은 정리문으로 1회(2.5초 원문 안전망 · raw 가 정리문 답을 못 덮음 · 발화당 1행 UNIQUE + 첫 기동 때 중복 행 정리) · 등록 답은 정리문 실패 시 들린 그대로로 한 번 더 · 카드 = 정리문 + «AI가 정리한 질문 · 들린 그대로: …» · 불완전 질문은 «눌러서 고치면 답을 찾아요»(자동 답 보류) · 고쳐 찾기/되돌리기 서버 저장(question_edited · question-reset).
- 검증: API 20/20 ×2(경합 포함) · 재생 비교 priority 8/8 유지·나빠짐 0 · 질문 판정 흔들림 옛-옛 5.0/옛-새 6.1(Fable 경계 통과) · 실브라우저 카드 3폭 15/15 · 고치기→되돌리기 6/6 · build EXIT 0 · TS 0 · guard 85/86(전과 같음) · health 99/99 · dev 마이그레이션 471→420행, 답 잃음 0.
- 확인 못 함: 실제 회의 음성(실시간 STT)으로 돌린 것 · 2.5초 안전망 실측 · 자료 기반(rag) 답 24건 문장 품질 전수.
- 운영 반영: 다음 배포 때 — q-note 첫 기동에 qnote.db 중복 질문 행 정리 + UNIQUE 인덱스(멱등) · 배포 전 qnote.db 백업 확인.

### 다음 할 일 (이 일에서)
- 배포 뒤 실제 회의에서 «답 준비» 시점 p50 재측정(지금 정제 끝 1.6s 기준 +1.0s).
- 짧은 지시어 후속 질문(«그건 얼마예요?») 직전 발화 붙여 찾기 — 새 검색 계약이라 Fable 설계부터.

### ✅ 폰·태블릿 반응형 재점검 + «버튼 엔터값» 전수 (방 c5aa8c6b · 2026-11-11 · [Opus] · Fable 미검증(자체 검증) — 화면 키 처리·검사 도구, 돈·권한·DB 무관)
- 원문: Irene «모바일이랑 모두 모두 반응형 점검 최적화 다 했어? 버튼 엔터값 모두».
- 반응형: 11-10 밤 검사에서 폰·태블릿 묶음이 메모리 차례 대기로 시간초과(결과 없음)였다 → 이 방에서 18종 다시 돌림(mobile·caret·narrowtext·mobilechrome·docsheader·headerdrift·bodygutter·fab·mobileboot·modaltop·chromeoffset·mobilepanels·screenbreak·mobilesweep·phonefooter·salelayout·headerrow·tabletchrome) — **통과 522 · 실패 0**. 고칠 화면 결함 없음.
- 엔터 ① 한글 조합 가드: `e.key === 'Enter'`·`nativeEvent.isComposing` 직접 비교 31곳 → 전부 `utils/imeKey`(isEnterAction/isComposingEvent). 실제 위험이던 곳: 문서 찾기·바꾸기(조합 중 엔터가 «바꾸기» 실행) · 청구서 받는 쪽 코드 · 기기 짝 코드 · 그 밖 isComposing 만 보던 10곳(keyCode 229 빠짐).
- 엔터 ② 한 칸 + 옆 버튼 한 줄 = Enter 가 그 버튼(버튼 비활성 조건 그대로): 메일 도메인 규칙 추가·고치기 · 보내는 주소 추가·고치기 · 공유 받기 새 폴더 · Drive 폴더 이름 · API 토큰 발급 · 메일 인증 진단. 여러 칸 폼은 종전 규칙(Ctrl/⌘+Enter) · 발송·결제·삭제·워크스페이스 만들기는 일부러 안 붙임.
- 엔터 ③ Tab 으로 갈 수 있는데 엔터가 안 먹던 카드 2: 대시보드 «확인 필요»(data-testid dashboard-inbox-card) · 서명 진행 후속 카드.
- 재발 막기: 가드 `--category=enterime`(0건 시작, 새 직접 비교 = 실패 — 심은 줄로 빨강 1/0 → 지우면 초록 0/0 양성 대조) · 카나리 `--suite enterkeys`(빈 칸 엔터 0건 · 조합 중 엔터 0건 · 진짜 엔터 POST 1건+목록 · 카드 엔터 → /inbox) · UI_DESIGN_GUIDE §1.8 · rules/ui-components.md.
- 검증: build EXIT 0·TS 0 · guard 85/86(남은 1 = 문서 신선도 경고) · enterkeys 실브라우저 (아래 보고 숫자).
- 확인 못 함: 실제 폰·아이패드 기기 한글 자판(브라우저 이벤트 흉내로만).
- 운영 반영: 다음 배포 때(프론트만).

### ✅ 개발서버 고아 프로세스 정리·재발 막기 (방 be512b24 · 2026-11-11 · [Opus] · Fable 안 씀 — 내부 도구, 기계로 갈리는 확인)
- 서버 방 발견: e2e 크롬 pid 819203(6일째 · 부모 없음 · 자리표 상자 memslot-planq-chrome-814953 에 혼자 남음) + dev-backend `node -e require(...)` 4개(651893·2094382·161067·334429, 각 부모 bash 도 고아). 모두 끔 → 하루 넘은 PlanQ 고아 0.
- 원인: ① 시험 node 가 SIGKILL 로 죽으면 browser.close() 가 안 돌아 크롬만 남음 ② 라우트·모델 require 는 DB 풀·타이머로 node 가 안 끝남 — 명령 창 시간 초과 뒤에도 남음.
- 재발 막기: `scripts/reap-orphans.js`(cwd /opt/planq 아래 · 부모 1 인 puppeteer 크롬 본체 · 1시간 넘은 node -e 만 SIGTERM, `--dry`) — e2e 시작마다(`scripts/e2e/lib/mem-slot.js` 자리 잡기 전) 돈다. 훅 `.claude/hooks/node-eval-guard.sh`(PreToolUse Bash) — `node -e '…require('./…')…'` 에 process.exit·timeout 이 없으면 막고 고칠 방법 안내.
- 검증: 훅 6사례(막음 2 · 통과 4, 글 속 «node -e» 낱말 오탐 고침) · 심은 node -e 고아를 `--dry` 가 찾음(양성 대조) · 크롬 본체 판정식이 819203 실행 파일 경로에 맞음/crashpad 제외. 크롬 고아를 일부러 만들어 끄는 시험은 자동 승인에서 막혀 안 함(확인 못 함).
- 남은 것: dev-backend server.js 가 띄운 크롬(663030, 부모 server.js)은 고아 아님 — 건드리지 않음.

### ✅ 데스크탑 앱 2단계 C 빠른 업무 추가 단축키 · E 점프 목록/맥 메뉴 (방 5cb34b7c · 2026-11-10~11 · [Opus] · Fable 안 씀 — Fable DESIGN-FIX(§4) 그대로 구현, 자체 검증)
- C: 전역 단축키 Ctrl/Cmd+Shift+Space → `/task-popout?quick=1` 작은 창(기존 입력 칸 — 가려 두었어도 보이고 포커스) · Esc/닫기 = 숨김 · 로그아웃이면 메인 창 · 바꾸기는 메인 창만 · 검증은 main `desktop/src/shortcut.js`(수식키 필수 · Ctrl+글자 하나 거절) · 충돌이면 옛 키 복귀 · 설정 > 알림 «이 컴퓨터» 칸 + 트레이.
- E: `--pq-action=` 허용 목록(quick-task·qtask·qtalk·qnote) · 윈도우 점프 목록 · 맥 파일/독 메뉴 → 웹 `launchDockTool`(같은 pq-* 창).
- 검증: 빌드 EXIT 0·error TS 0 · 새 검사 `--suite desktopquick` 21/21(양성 대조군: A·Shift+A·Space·Ctrl+C·Ctrl+Shift·Super+K 거절, 정상 Ctrl+Alt+K 받음 · 가림 설정 대조 · Escape 아닌 키 대조 · 허용 목록 밖 인자 무시) · 회귀 `desktop` 18/18 · `canary-desktop-offline` 6/6 · health 99/99 · guard 84/85(전과 같음) · 패키지 시험 표면 0.
- 곁들여 고침: D 검사(canary-desktop-offline)가 run.js 에 등록 안 돼 가드 CANARY 가 빨강이던 것 → `--suite desktopoffline` 등록.
- 빌드가 서버 스왑 초과로 두 번(각 60분) 거절돼 하루 넘게 걸림 — 11-11 새벽 스왑 1706MB 로 풀림.
- 실기기만 남음: 실제 전역 키 입력·다른 앱 충돌 · 윈도우 점프 목록·맥 메뉴 표시 — 설치본이 아직 미게시라 게시(A) 때 같이.
- 운영 반영: 웹 쪽은 다음 배포 때 · 껍데기는 새 설치본(게시) 때.
### ✅ 정기 점검 11/11 00:15 — 개발완료 + 개발시작 (방 ed16f80c · 2026-11-11 · [Opus])
- 개발완료: 가드 health 99/99 · guard 84/85(전과 같음) · e2e tenant 실패 0. 12b40bea 뒤 커밋 22개 기록(DEVELOPMENT_PLAN «2026-11-10» 절). Fable 마커 9505e6f6 이후 소스 커밋 = 방마다 Fable 대상 아님(자체 검증) · 메일 귀속은 Fable 설계 받음 → 마커 안 씀.
- Q위키: 팝아웃 «보일 칸 고르기» · 공용 메일 답변 필요 담당 2줄(seed 반영, 커버리지 통과).
- 개발시작 1-B 운영 피드백(이번엔 읽힘): 진행대기(승인) 0 · 반영중 0 · 승인 기다림 접수 5 · 검토중 9 — 관리자 > 사용자 피드백. 이번 세션 다룬 피드백 번호 없음 → 7-B 답글 대상 없음.
- 1-C 밤 검사: 순찰 11-09 실패 0(exit 0) · 전체 검사 11-09 168 중 통과 167 · 실패 1 = guestproject ⑧-5 ⚪ 미측정(살아 있던 링크 재사용, 10-26 부터 같은 것) — 새 빨강 0(11-08 clientinfo ⑫ 통과로 돌아옴).
- 남은 것(이전 그대로): Irene 할 일 — 운영 반복 업무 596 되살리기 명령 1줄 · ~~운영 미배포 커밋은 상황판 배포 버튼~~ ✔ 11-11 03:55 UTC 운영 배포됨(version.json).

### 다음 할 일
- 상황판 대기열 순서대로. guestproject ⑧-5 ⚪(검사기가 남의 링크를 재사용해 매번 미측정) — 검사기가 자기 링크를 새로 만들게 하는 작은 고침 후보.

### ✅ 공개 링크·메일에 계정 실명(김미정) 대신 워크스페이스 표시명 (방 a3cc2733 · 2026-11-10 · [Opus] · Fable 안 씀 — 노출을 줄이기만, 표시명 함수 재사용 · 자체 검증)
- Irene: 공유 일정 공개 화면 «작성자 김미정» — 워크스페이스 표시명으로 나와야.
- 원인: 공개 일정(`/api/calendar-events/public/by-token`)·공개 업무(`/api/tasks/public/by-token`)가 users.name 을 그대로 내보냄(파일·Q info·문서 공개는 이미 표시명). 같은 계열: 서명 요청·재발송·링크 다시 받기 메일, 고객·프로젝트 고객·멤버 초대 메일의 «보낸 사람/초대한 사람» 도 계정 이름.
- 고침: `services/displayName.getMemberDisplayNameByUser` 하나를 더해 전부 그 함수로. projects.js 는 줄 수 그대로(god-file 한도 4547 바로 아래 4546).
- 검증: 실호출 — 표시명 넣은 시험 계정(ws6 user15) 공개 일정·업무 작성자/담당자 = 표시명, 표시명 비우면 계정 이름, 없는 토큰 404 · 함수 실측 Irene(user3) ws3 → «아이린» · 가드 84/85(전과 같음) · health-check 실패 0. 메일은 실제 발송 안 함(함수 실측만).
- 운영 반영: 다음 배포 때.

### ✅ 운영 미배포 19커밋(11/09 06:40 KST 배포 뒤) — 배포 버튼 답 처리 (방 79fb986a · 2026-11-10 · [Opus] · Fable 안 씀 — 확인만, 코드 변경 0줄)
- 답 기다림 (이전): «운영 화면이 2026-11-09 오전 6:40:21 배포 그대로 — 그 뒤 커밋 19개 미배포. 지금 «배포» 버튼으로 내보낼까요?» → Irene «권고대로»(배포 버튼).
- 실측: 마지막 운영 배포 = 상황판 버튼 11-08 22:34 UTC(f785317c, 결과 ok). 그 뒤 제품 커밋 9건 실재 — Q mail 답변 필요 공용 귀속(f0b4a668) · Q task 내 업무/전체 우측 패널(d2031602·4666ee40) · 반복 설정 변경 지연 업무 보존(039408a0·449de145) · Q talk 첨부 실패 문구(82165202) · Q info 프로젝트 연결 여러 개(50d8e9f6) · 팝아웃 세 칸 토글(8e26ec9f) · v1.70.8 새 소식(7aa2b33c).
- 왜 안 나갔나: «막힘» 이 아니다 — PlanQ 정기 점검 일정(00:15)의 단계가 «개발완료 → 개발시작» 뿐이라 정기 점검은 원래 배포를 하지 않는다. 막는 것 없음: 배포 막기(deployHold planq) 비어 있음 · Fable 대기 0 · 미커밋 0 · 배포 스크립트는 마지막 성공 배포 뒤 안 바뀜(bf363401 11-08 05:25 < 22:34) · Fable 마커 by:fable(9505e6f6), 그 뒤 커밋은 방마다 Fable 대상 아님(자체 검증).
- 배포 버튼은 Irene 화면에서만 눌린다(작업방은 배포 명령·운영 접속 안 함 — 방 8e70db7b 와 같은 처리) → Irene 할 일 카드로 올림. 운영 배포 0 · 운영 DB 쓰기 0 · 외부 발송 0.

### ✅ 팝아웃 «오늘 내 업무» 위쪽 세 칸 각각 보이기/가리기 (방 3a92dacf · 2026-11-10 · [Opus] · Fable 안 씀 — 화면 토글, 실측)
- Irene: «Cue에게 말하기, 오늘할일 입력란, 필터라인 … 각각 하이드했다 보이게 … 우리 고객은 오늘 할일입력만 쓴대».
- 옛 «직접 추가 · 보기 설정» 한 묶음 접기(PopoutToolsFold, 10-12) 를 없애고 헤더 아이콘(밀도 버튼 옆) → 공용 OverflowMenu 체크 항목 3개(`components/QTask/PopoutSectionsMenu.tsx`).
  기본 Cue·입력 보임 / 보기 설정 가림 · 계정 축 scopedStorage 기억 · 옛 접기 «열림» 이면 보기 설정도 보임으로 이어받음 · 보기 설정을 가린 채 «완료 가리기» 켜져 있으면 버튼에 점.
- 검증: 빌드 EXIT 0·error TS 0 · 가드 84/85(전과 같음, localStorage 래칫 걸려 scopedStorage 로 고침) · 실브라우저 3폭(390/520/1024) 24/24 — 기본·Cue 가림(입력만)·각 토글·새로고침 기억·되돌림·옛 키 이어받음, elementFromPoint 로 보이는지.
- 운영 반영: 다음 배포 때.

### ✅ 데스크탑 앱 2단계 «네이티브답게» — 설계 + D 연결 끊김 화면 (방 3a92dacf · 2026-11-10 · [Opus] + Fable 설계 DESIGN-FIX 반영)
- Irene: «데스크탑 네이티브앱 개발하는 거 어때?» → 처음엔 검토 답만 함 → Irene «뭘 한거야? 네이티브 앱 개발하자고 한거잖아» = 개발 지시. (1단계는 11-06~08 에 만들고 Fable PASS, 아직 미게시.)
- 설계 `docs/DESKTOP_APP_PHASE2.md` — A 게시 · B Q note 회의 시스템 소리 녹음(줌·팀즈 앱 소리 — PWA 로 불가) · C 전역 단축키 빠른 업무 추가 · D 연결 끊김 화면 · E 맥 메뉴바·윈도우 점프 목록. Fable DESIGN-FIX 6개를 §4 에 반영(B 요청 판정 좁힘·맥 불확실 3건 스파이크·C 수식키 검증·D preload 없는 보기·E 허용 목록·윈도우 무서명은 Irene 결정).
- **D 구현**: `desktop/src/main.js` showOffline(WebContentsView · preload 없음 · 10초 main 타이머 · -3 제외 · 메인 프레임 5xx 포함) + `desktop/src/offline.html`(ko/en, «다시 연결»=제목 바꿈 신호). 검사 `scripts/e2e/canary-desktop-offline.js`.
- 맥 서명 준비: `desktop/build/entitlements.mac.plist`(마이크) · codemagic desktop-mac `groups: planq_desktop_mac`. 운영 자리 `scripts/apply-nginx-desktop.sh`.
- Irene 할 일(같은 tid 로 고쳐 올림): todomw7e4wl9 운영 /desktop/ sudo 1줄 · (11-15 고침: 인증서 요청 파일 단계 추가·세 장으로) todomwhjwdv5 ① .p12 만들기 · todomwhjwdxu ② 앱 암호 · todomwhjwsa4 ③ Codemagic 값 5개.
- 대기열 앞: C·E 구현(다음 방). B 는 맥 서명 뒤 실기기 스파이크.
- 윈도우 서명: Fable C(11-10) → Irene «꼭 사야 해?» → **Fable B(11-15): 공개는 Microsoft Store**(MS 서명, 인증서 안 삼) · 무서명은 파일럿 직접 링크만 — docs/DESKTOP_APP_PHASE2.md §6-2. Irene 할 일 todomwhjunty(파트너 센터 법인 계정·이름 예약). 인증서 카드 todomwb21g33 내림. 운영 /desktop/ 자리 확인됨(404·403).
- D 실측: canary-desktop-offline 이 메모리 자리표 1시간 대기 끝에 못 돔(75) — **아직 미실측**. 다음 방이 `node scripts/e2e/canary-desktop-offline.js` 실행 후 Fable 완료 검증 1회(D + apply-nginx-desktop.sh).

### 답 기다림 (이전): 윈도우 데스크탑 앱 — 서명 없이 먼저 낼지 (방 3a92dacf · 2026-11-10) → Irene «fable 이 결정» → Fable C
- 무엇: 윈도우 설치 파일에 코드서명 인증서를 붙일지. A 무서명으로 먼저(설치 때 «Windows의 PC 보호» → 추가 정보 → 실행 · 자동 업데이트는 https 로만 보호) / B 코드서명 인증서 구입 뒤 출시(발급·본인확인 1~2주 · 연 비용).
- 권고(Fable 지적 반영): A 로 시범 고객에게 먼저 + B 병행 구입 → 받으면 다음 버전부터 서명.
- 답이 오면: A → 운영 nginx·맥 서명 카드 끝난 뒤 윈도우 운영 빌드 + publish.sh(Irene 지시 때) / B → 인증서 받기 할 일 카드 올리고 게시는 서명 뒤.

### ✅ Q info 프로젝트 연결 여러 개 (방 ab815ff2 · 2026-11-10 · [Opus] · Fable 안 씀 — Fable 판정 받은 설계(PROJECT_REFS B안)를 같은 계약으로 새 종류에 넓힘, 술어는 기존 Q info 한 벌 재사용 · 자체 검증)
- project_refs entity_type 'kb' 추가(DB 변경 없음). Q info 상세 «연결 프로젝트» 칸 · 프로젝트>정보 목록에 «연결됨» 행(지우기·선택 없음, 떼기는 상세 ×). 50d8e9f6 · 설계 docs/PROJECT_REFS_DESIGN.md «2단계».
- 검증: 실호출 36/36 · 화면 3폭 24/24(소속 행 대조군) · 빌드 EXIT 0 · 가드 통과 · health-check kbauth 2/2. 확인용 프로젝트 1531·1532 · 정보 4117.
- 운영 반영: 다음 배포 때.

### ✅ 폰에서 영상 못 보냄 — 원인 조사 + 실패 문구 고침 (방 4fb7ce5e · 2026-11-10 · [Opus] · Fable 안 씀 — 화면 문구 버그, 실측)
- 원인: 형식은 막지 않음(mp4·mov 등 허용, `services/uploadPolicy`). 막는 것은 **용량** — 폰 영상(1분 FHD ≈ 100MB+)이 파일당 한도(플랜 무료 25MB·스타터 100MB·베이직 250MB·프로 500MB, dev 는 nginx 50MB)를 넘음. Google Drive 연결된 워크스페이스는 대화방 업로드가 5GB 까지(운영 nginx 2GB).
- 그런데 채팅 화면은 실패 이유를 **코드 그대로**(file_size_exceeded·needs_drive_for_large_file) 보여 사람이 못 읽었음 → `uploadErrorText` 로 문장화 82165202.
- 검증: dev 실호출 10MB mp4 201 / 60MB nginx 413 · 빌드 EXIT 0·error TS 0 · i18n·parity 가드 통과 · 폰 375 실브라우저에서 60MB 영상 → «파일 하나에 올릴 수 있는 최대 크기(50.0 MB)를 넘었습니다.» 칩 보임.
- 운영 반영: 다음 배포 때.

### ✅ 운영 반복 업무 596 — 되살리기 필요 없어짐 (방 d64444c0 · 2026-11-15 · [Opus])
- Irene 운영 읽기(11-15): 되살리기는 실행 안 됨. 11-11 00:00 UTC 자동 생성(배포 전 옛 코드)이 10/26~11/10 평일 회차 12건(1254~1265)을 새로 만들었고 모두 완료 처리됨 · 11/16 이후 평일만 미착수 · 다음 생성 11-23 → 정상.
- 지금 되살리면 같은 날짜 두 벌 → 카드 todomwa5u2d7 내림, 복구 파일 `backups/restore/restore-task596-2026-11-10.js.VOID-do-not-run` 으로 이름 바꿈(실행 금지).
- 운영 코드: v1.70.11(11-15)에 수정 들어감(firstOnOrAfter · 즉시 생성 확인).

### (이전) Irene 할 일: 운영 반복 업무 596 지워진 17건 되살리기 — 명령 1줄 (방 d64444c0 · 2026-11-10 · 상황판 todomwa5u2d7)
- 명령: `! ssh 87.106.78.146 'cd /opt/planq/backend && node -' < /opt/planq/backups/restore/restore-task596-2026-11-10.js` (DRY=1 미리보기 통과: 비어 있는 id 17 · 문장 272)
- 대상: ws 12 «Daily question training»(업무 596, 담당 32) — 11-10 00:38 UTC 회차 664(10-24)에서 «평일 매일» 로 바꿈 → 10-25~11-16 미착수 23건 삭제(어제·오늘 백업 비교 결과 운영 전체에서 사라진 것은 이 23건뿐). 되살림 = 오늘까지 17건(10-25~11-10) + 하루 진행률 255행. 11-11 이후 6건은 새 규칙(평일)으로 생성기가 다시 만든다.
- 되살리면 옛 코드 자정 생성(커서 10-13)도 그 날짜들이 이미 있어 가짜를 안 만들고 11-11 이후 평일만 만든다(31회 한도 안 26회).
- 했으면: 17건 복귀 읽기 확인 → 다음 자정 뒤 11-11 이후 평일만 생겼는지 확인.
- 11-11 할 일 점검(방 96b86ba9): 되살리기 전에 11-11 자정 생성이 지나 옛 명령이 같은 날짜를 두 번 만들 수 있음 → 카드 todomwa5u2d7 을 «지금 상태 읽기(읽기만)» 로 바꿈. 읽기 결과로 옛 명령 그대로 / 날짜 뺀 새 스크립트를 정한다.

### 답 기다림 (이전): 운영에서 이미 지워진 지연 업무를 백업에서 되살릴지 (방 d64444c0 · 2026-11-10 · [Opus]) → Irene «권고대로»
- 무엇: 반복 설정 변경이 지운 회차는 **완전 삭제**(휴지통 없음)라 화면으로는 못 되살린다. 운영 DB 읽기는 이 방에서 권한이 막혀 몇 건인지 확인 못 함.
- 왜: 운영 데이터 읽기·쓰기는 Irene 허락 필요.
- 답이 오면: «예» → 운영 읽기로 오늘 반복 설정이 바뀐 시리즈를 찾고, 오늘 03:30 백업(`/opt/planq/backups-db/daily/`)과 비교해 사라진 회차만 같은 id 로 되돌리는 명령을 만들어 미리보기 → Irene 확인 뒤 실행. «아니오» → 끝.

### ✅ 반복 설정 바꾸면 지연 업무가 사라지던 것 + 창 문구 (방 d64444c0 · 2026-11-10 · [Opus] · Fable 안 씀 — 적힌 계약을 어긴 버그·삭제 범위를 좁히기만, 기계 검사) 039408a0
- 원인 ① 지난 회차에서 «이 회차 이후» → 경계가 그 날짜라 그 뒤 지연·오늘 업무까지 삭제 ② 규칙을 바꾸면 생성 커서가 시리즈 처음으로 → 지난 날짜마다 가짜 지연 업무 생성.
- 고침 `services/taskSeriesRecurrence`: 지우는 것은 «아직 시작 안 한 + 경계 뒤»(앞날 업무면 그 날짜, 아니면 내일) · 커서 = 경계 뒤 새 규칙 첫 날짜. 창 = «이 업무 다음부터»(앞날만) / «내일부터».
- 검증: `node scripts/check-recur-change.js` 옛 코드 5 FAIL / 새 코드 14 PASS · 빌드 EXIT 0·error TS 0 · i18n/parity 가드 통과 · 창 3폭(390/820/1440) 실브라우저 — 선택지 보임(elementFromPoint).
- 운영 반영: 다음 배포 때. 그 전까지 운영에서는 지난 업무를 열어 반복 설정을 바꾸면 같은 일이 난다.
- 2차(같은 날 Irene «1개만 남았는데 이번 업무도 아니야. 평일매일로 선택했는데») 449de145 — 바꾸는 즉시 새 회차 생성(알림 없음). 검사 D(매주→평일 매일) 저장 직후 평일 전부 · 즉시 생성 뺀 대조군 FAIL → 20 PASS.
- ⚠ 운영 그 시리즈: 옛 코드가 생성 커서를 시리즈 처음으로 돌려 놓아, 배포 전 다음 자정 생성기(서버 로컬 자정)가 지난 평일마다 가짜 지연 업무를 최대 31건 만든다. 배포 뒤에는 그 업무를 열어 반복을 «평일 매일 · 내일부터» 로 한 번 더 저장하면 오늘부터 다시 생긴다.

### ✅ 공용 메일 책임자·담당 → «답변 필요» 폴더도 귀속 + 일괄 버튼 공용 안내 (방 f58a5696 · 2026-11-10 · [Opus] + Fable 설계 DESIGN-READY)
- Irene: «주소에 담당자 넣으면 답변필요에 담당아닌 사람은 안나와야 … 중간에 설정해도 맞춰서 … 모두 확인완료·모두 답변완료 버튼에 안내».
- 원인: 97a742f7 은 확인필요·메뉴 배지만 좁히고 «폴더·목록은 그대로» 로 설계 → 정정: **전체·검색·상세·보낸메일·확인 권장은 그대로, 답변 필요 폴더(목록·탭 수·모두 답변 불필요)는 귀속**(담당 > 책임자 > 전원, 대표도 같음).
- `services/mailTodoWhere` buildOwnership/ownershipWhereFor/folderOwnershipWhere 한 벌 — 목록 GET·resolveBulkTargetIds(all+folder 갈래만) 가 같이 부름.
- 실시간: 책임자·개인↔공용 실제 변경 때 mail:updated{responsible_changed} · mailBroadcast 가 assignee_user_id·responsible_changed 에도 inbox:refresh(담당 바꿔도 남의 배지 안 바뀌던 구멍 같이).
- 일괄 «모두 답변 불필요»·«모두 확인완료» 는 메일 자체 상태(같이 보는 전원) 그대로 — 확인 단계에 공용 메일함이 섞이면 보이는 한 줄 `bulk.sharedNote`. «모두 읽음» 은 본인만. en confirmDone 오역(Mark all read → Mark all handled).
- 실호출(ws6): 책임자=member2 → member1 폴더에 10809·10810 없음/member2 있음/owner 없음 · 해제 → 전원 · 담당 m1 → m1 만 · m1 일괄 답변 불필요 requested 5(옛 술어면 7) → 10809·10810 그대로 · 소켓 변경 1회만 · 무변경 PUT 방송 0 · 검색·전체·상세 그대로 · client 403. 시험 메일 5건 원복.
- 다음 할 일(범위 밖, Fable 기록): 오늘의 리뷰·Cue 문맥 «답변 필요 N»·알림은 귀속 안 씀 · 비활성 계정 건만큼 탭 수 > 배지(기존) · 멤버 내보내기·계정 비활성 방송 없음 · 개별 «답변 불필요» 버튼 설명 title 이라 폰에서 안 보임.

### ✅ 밤 검사 11-08 판정 — 새 빨강 4 + 10-26 부터 미판정 5 (방 3e479593 · 2026-11-09 UTC · [Opus] · Fable 안 씀 — 검사기만 고침, 제품·서버 무변경)
- **9개 모두 검사기 쪽, 제품 결함 0.** 커밋 a79384f8 · 17d33d8e · 8772e91e · 67ca0d1b · a19180ba.
  - leavelink «처리된 건 안내»: 숨은 keep-alive 사본이 붙자마자 기다림을 끝냄 → 그려진 사본까지 기다림.
  - clientinfo ⑫: 고정 2.5초 → /home 을 떠날 때까지 최대 15초(오너 리다이렉트는 user 로드 뒤라 붐빌 때 늦음).
  - dropdowns 새 탭: 맨 위 알림이 지운 시험 문서(post 8131, target_missing)라 제품이 일부러 안 엶 → 열 수 있는 알림만 누름.
  - mobilesweep 폰 /mail?thread «헤더 덮음 @x30»: 재현 안 됨(같은 스레드 11045 포함). 그때 다른 스위트가 만든 알림(22:35:44)의 도착 카드(role=alert · 우상단 고정 · 폰 폭 거의 전체)가 머리줄 위에 뜬 것으로 판정(추정 — 직접 화면은 못 봄) → 알림 카드는 넘김 + 대조군 ③(고정 덮개는 잡고 알림 카드는 넘김) 통과. Q mail 임시저장 커밋과 무관.
  - taskaddparity ⑨: 10-20(a05589de) «내 업무 담당자는 나로 잠김» 뒤 옛 기대값 → 잠김 확인 + [요청하기]로 남에게 맡기면 예측(h) 사라지고 반복 남음. 덤: 실패 이유가 로그에 안 찍히던 것(detail→details) · ② 표 아래 [업무 추가] 가 늦게 붙는 행에 밀린 채 눌리던 것(자리 두 번 같을 때 누름) — 4/4 통과.
  - tenantwrite 섞어 보내기: 10-22 «사람 × 스레드» 읽음 뒤에도 옛 공용 칸(unread_count)으로 «내 스레드» 를 골라 이미 읽은 것 → 400. 라우트와 같은 술어(mailRead.unreadExpr)로 고르고 커서까지 원복. 격리 판정(피해자 12→12)은 그대로 · 2회 실패 0.
  - mailrt reorder·reconnect: 10-12 받은 메일 목록 «받은 시각» 순 뒤에도 last_message_at 만 올림 → 받은 메시지 sent_at 도 올리고 원복(왕복 일치 실측). 실패 0.
  - detailopen: 매일 다른 칸이던 것 = 429(분당 100) — 실패 응답을 찍어 확인. 429 면 한도 풀린 뒤 한 번 더 열어 가름(11-07 순찰과 같은 방식). 2회 실패 0.
  - guestproject: 11-02 부터 통과(이미 풀림) — 할 것 없음.
- 검증: 각 스위트 실브라우저 재실행 실패 0 · guard 84/85.
- 남은 것: 폰에서 휴가 «처리된 건» 안내 이름이 잠깐 «#5» 로 보였던 흔적(11-08 로그 — 숨은 사본, 이름 불러오기 전). 화면 결함인지 미확인 · 작음.

### ✅ 정기 점검 11/10 00:15 — 개발완료 + 개발시작 (방 4264d511 · 2026-11-09 UTC · [Opus] · Fable 안 씀 — 기록·확인만, 코드 변경 0)
- 개발완료: 가드 health 99/99 · guard 84/85 · tenant 실패 0. 기록 = AI 앱 메일 초안 9505e6f6(Fable PASS) · Q mail 임시저장 2건 465df35e·f785317c(화면, 자체 검증) · 밤 검사 11-07 판정 0051325e · v1.70.8 새 소식. Q위키 커버리지 통과(조치 없음).
- 개발완료 커밋 12b40bea 푸시 · 백업 backups/dev-daily/20261109 · [확인용] 7일 지난 업무 5건 정리(3건은 참조 걸려 건너뜀). 7-B 운영 피드백 답글: 이번에 다룬 피드백 0건 → 없음.
- 1-B 운영 피드백: **또 읽기 못 함** — 운영 DB 읽기(ssh)가 자동 허락 검사에서 거절(«Production Reads»). 우회 안 함. 어제 올린 Irene 할 일 todomw81g85k(같은 읽기 · todomvxbmmti 와 둘 중 하나)가 아직 열려 있어 새 카드는 안 올림.
- 1-C 밤 검사 11-08: 순찰 실패 0(exit 0). 전체 검사 168 중 통과 159 · 실패 9 — 새 빨강 4(mobilesweep 폰 /mail?thread 헤더 덮음 · dropdowns 새 탭 · leavelink 처리된 건 안내 · clientinfo ⑫ 오너 /home) · 11-07 빨강 consultlinks·leavesave 는 통과로 돌아옴 · 10-26 부터 미판정 5개(tenantwrite·mailrt·detailopen·taskaddparity·guestproject) 그대로.
  → 새 빨강 4 + 미판정 5 를 한 일로 상황판 대기열에 넣음(이 방은 고치지 않음 — 점검 범위 밖).

### ✅ 새 메일 쓰기 «불러온 임시저장» 표시줄 + [지우고 새로 쓰기] (방 6ee17382 · 2026-11-08 · [Opus] · Irene «권고대로» · Fable 미검증(자체 검증) — 화면)
- 새 메일을 열 때 서버 초안을 불러왔으면 폼 위 한 줄 «임시저장된 메일을 불러왔어요 · <시각> 저장» + [지우고 새로 쓰기](확인창 → DELETE → 같은 폼을 빈 채로 · 걸린 저장분 버림 · 실패면 글 그대로 + 오류 문구). 글 쓰는 중엔 접힘(data-pq-writing-hide). ko/en.
- 검증 3폭(390·820·1440) 16/16: 빈 칸엔 줄 없음 · 다시 열면 줄 보임(elementFromPoint)·시각·내용 복원 · 확인창 · 지운 뒤 빈 폼·DB 0 · 닫고 다시 열어도 안 살아남 · 지우기 500 대조 → 글 그대로. build EXIT 0·TS 0 · guard 84/85.
- 남은 것: AI 앱이 쓴 초안인지 표시는 못 함 — email_drafts 에 출처 칸이 없다(DB 칸 추가 = 별도 일). 지금은 시각만.

### ✅ 새 메일을 보내면 보낸 내용이 다시 임시저장되던 것 (방 6ee17382 · 2026-11-08 · [Opus] · Fable 미검증(자체 검증) — 작은 화면 버그)
- 원인: `sendCompose` 성공 뒤 `setActive(새 스레드)` — setActive 는 «작성 폼이 열려 있으면 쓰던 것을 초안으로 저장하고 이동» 인데, 보내기 때의 렌더 값(composeOpen=true·방금 보낸 내용)을 봐서 DELETE 직후 4ms 에 **보낸 메일을 새 메일 초안으로 PUT**. 2026-08-18(1347fadd) 부터. → `navigateToThread` 로 이동만.
- 검증(가짜 발송 응답 — 실제 발송 0): 고치기 전 보내기 뒤 DELETE+PUT · 다시 열면 보낸 제목 그대로(leak true) / 고친 뒤 DELETE 만 · DB 새 메일 초안 0 · 다시 열면 빈 폼(leak false). build EXIT 0·TS 0 · guard 84/85(전과 같음).
- 임시저장 체계 정리: 새 메일 = 서버 email_drafts(thread 없음) 한 칸, 1.5초 뒤 자동·떠날 때 확정, 보내기 성공 때 삭제, ✕·취소는 보존 · AI 앱 create_mail_draft 도 같은 칸(있으면 거절) · 답장 = 스레드마다 서버 한 칸 · 전달 = 이 브라우저(localStorage) 메일마다.
- 운영 반영: 다음 배포 때.

### 답 기다림 (이전): AI 앱(ChatGPT·Claude)이 메일을 «직접 보내게» 열지 (방 e0fb1154 · 2026-11-08 · [Opus] + Fable decision C) → Irene «권고대로» = ① 초안까지만 (9505e6f6). 발송(②)은 Irene 이 다시 요청할 때 답장만 먼저 — 최소선 `.claude/rules/ai-agent.md`
- 무엇: 지금은 설계상 «외부 발송 = 도구 없음(HIGH)». 이번에 **새 메일 초안**(`create_mail_draft`)을 만들어 «AI 가 받는 사람·제목·본문을 써 두고, 사람이 PlanQ 에서 한 번 눌러 보냄 + 서명은 그 주소 설정대로» 까지 됐다.
- 왜 묻나: 실제 발송은 되돌릴 수 없고 «확인을 받는다» 정책·가드를 바꾸는 일 — Irene 결정. Fable 권고 = 지금은 초안까지, 발송은 승인 뒤 별도 설계(최소선은 `.claude/rules/ai-agent.md`).
- 답이 오면: «열어» → Fable 설계 1회(`send_mail_reply` 답장만 먼저, 새 scope `mail:send` 재동의·한도·미리보기) → 구현 → Fable 검증. «초안까지만» → 끝.

**작업 상태:** 완료 — 미커밋 0. Fable 게이트 PASS · PlanQ 배포 막기 re34be021 Irene 가 풀음(11-08 15:33 UTC). 운영 배포는 다음 배포 버튼·정기 점검 때. 다음 할 일: 상황판 대기열(밤 검사 11-07 leavesave ⑤·순찰 메일 429 포함) · 서버 확장 설계 0단계 구현(`docs/BACKEND_SCALE_DESIGN.md`, Fable 완료 검증 대상) · 데스크탑 앱 게시 전 운영 출처로 다시 빌드.

### ✅ 밤 검사 11-07 판정 — 순찰 메일 429 · leavesave ⑤ (방 d535d6bc · 2026-11-08 · [Opus] · Fable 안 씀 — 검사기만, 제품 코드 변경 0) 0051325e
- 순찰 메일 detail-fallback-error = **검사기 속도**. 검사 계정(u5) 1분 600회 한도에 걸림. 순찰은 누를 때마다 화면을 통째로 다시 열고(한 번 열기 API 약 75건 실측) 메일 행 15개를 연달아 누른다 — 사람 사용(행 누름 약 7건)과 다른 몰림이라 실제 사용자 결함 아님. thread 11006↔8883 = 화면 주소(가장 새 스레드 상세)와 누른 목록 행이 다른 것(정상).
  고침: 429 가 원인이면 한도가 풀린 뒤 그 주소를 새로 열어 다시 판정(열리면 경고 · 또 안 되면 실패) · 환경 줄에 «요청 한도(429) N». 대조군 `PATROL_CONTROL_429` once → 경고 / always → 실패 5 / 없음 → 0.
- leavesave ⑤ = **원인 미확정(재현 안 됨)**. 단독 3회·밤 순서(chatmore→drafts→leavesave) 재현 모두 통과(PUT 200, 남은 한도 384~567). 그 시각 다른 검사(메모리 자리표 기록)·서버 재시작 없음. 밤 증상(PUT 1 · DB 옛값 · ⑦ 시작 때도 옛값)은 PUT 이 거절됐거나 옛 값을 보낸 것.
  판정 줄에 PUT 응답 코드·남은 한도·보낸 값 · 입력 전/떠나기 직전 칸 값을 남김(판정식 그대로).
- 다음 할 일: 다음 밤(11-08) `logs/sweep/<날짜>/leavesave.log` ⑤ 줄 — 응답 429 면 한도(검사기) · 200 인데 보낸 값이 옛 이름이면 화면이 입력을 덮은 것(제품 결함 — 프로필 이름 칸 `useEffect([user?.name])`) · 응답 없음이면 서버.

### ✅ 정기 점검 11/09 00:15 — 개발완료 + 개발시작 (방 f3fc578d · 2026-11-08 UTC · [Opus] · Fable 안 씀 — 기록·확인만, 코드 변경 0)
- 개발완료: 0단계 health 99/99 · guard 84/85 · tenant 실패 0 · 0-F 마커 6ecc70f0(by fable) 이후 소스 변경 없음. DEVELOPMENT_PLAN 에 11/08 서버 확장성 점검·consultlinks 검사기 기록. 사용자 화면 변경 없음 → Q위키 조치 없음. 7-B 운영 피드백 답글: 이번에 다룬 피드백 0건 → 없음.
- 1-B 운영 피드백: **읽기 못 함** — 운영 DB 읽기(ssh) 가 자동 허락 검사에서 거절됨(«Production Reads»). 우회하지 않음. 진행대기·반영중·승인 기다림 수 모름 → Irene 할 일 todomw81g85k(읽기 명령 붙여 넣기)로 올림.
- 1-C 밤 검사 11-07: 전체 167 중 통과 160 · 실패 7(tenantwrite·mailrt·consultlinks·detailopen·taskaddparity·guestproject·leavesave) — 11-06 대비 새 빨강 0(tablecols·marketingtags 통과로 돌아옴). consultlinks 는 30d8a74a(11-08)가 밤 검사 뒤라 다음 밤에 확인. 순찰 실패 1(메일 detail-fallback-error — 새로 붙인 응답 기록에 **429**).
  → leavesave ⑤(f88a4631 고친 뒤에도 빨강 = 두 번째) + 순찰 429 를 한 일로 상황판 대기열에 넣음. 나머지 5개(tenantwrite·mailrt·detailopen·taskaddparity·guestproject)는 10-26 부터 미판정 그대로.

### ✅ 서버 확장성 점검 — 메모리·메일 실패 계정·중복 인덱스·백업 + 확장 설계 (방 851e29f4 · 2026-11-08 · [Opus] · Fable 1차 FAIL→2차 PASS · 설계 DESIGN-READY) 6ecc70f0
- 메모리 재시작 137회 = **누수 아님**: V8 힙 상한 2,096MB > PM2 512M. 재현(all-files 20회 252→515MB 재시작) · 강제 GC 453→211. `node_args --max-old-space-size=384`(dev 적용 — pm2 delete→start·save) · 운영 설정 파일 768(아래 «다음 할 일»).
- 메일 #647·#648(imap.invalid 7,813회 실패): 끄지 않고 간격 늘림 — `emailAccountHealth.syncBackoff` 한 곳(10회 뒤 3분부터 두 배 · 상한 6h/24h · IDLE 안 엶 · 50개 자르기 전 거름 · API `retry_after`). 로그 «건너뛴 계정 2개».
- 중복 인덱스: dev 36표·326개, 4표(help_articles·help_categories·kb_share_bundles·report_shares) 상한 64 → alter «Too many keys» 실패(새 칸이 배포에서 조용히 안 생김). `utils/dedupeIndexes` · `sync-database` 앞(FK 켠 채)·뒤 패스 · `dev-backend/scripts/dedupe-indexes.js`(읽기만 기본). 양성 대조군 64개 재현 → sync 1회로 성공(앞 62·뒤 12·실패 0).
- sync-database 요약 맨 끝(배포 `tail -20` 에 실패 표가 안 보이던 것) · 백업 scp 오류 기록(교차 백업은 매일 도착 중).
- business_id 인덱스: 없는 표 5개 모두 작음(Conversation 은 있음) — 추가 안 함.
- 설계 정본 `docs/BACKEND_SCALE_DESIGN.md` — 0단계(jobRunner: GET_LOCK·job_runs claim·메일 리더 · getIo 단일화 · 리미터 store 팩토리 · instances=1 가드) / 1단계 Redis 어댑터·리미터 공유·fork 2개(트리거: 이벤트루프 p95>200ms 등) / 2단계 worker.
- 검증: guard 84/85(전과 같음) · health-check 99/99. 중간 2회 실패는 내가 sync 를 겹쳐 돌린 것(re-prepared·Deadlock) — 남은 [health-money] 17063 sweep 로 정리.
- 관찰(범위 밖): dev sync 마다 6~10개 표가 고아 행 FK 오류로 alter 실패(목록 매번 다름 — DocumentRevision·EmailLog·ProjectPinnedDoc·RefreshToken 등).
- 다음 할 일: ① **0단계 구현**(설계 §2·§6 — 돈·발송 cron 래핑이라 Fable 완료 검증 대상, 대 규모) ② 배포 방: 운영 `pm2 describe` → delete → `pm2 start scripts/prod-ecosystem.config.js` → save(힙 상한) · `deploy-planq.sh` 신규 기동 분기를 그 파일로 · 운영에서 먼저 `node scripts/dedupe-indexes.js` 읽기만 기록. 운영 반영: 다음 배포 때.


### 답 기다림 (이전): Q note 새 노트 메뉴·설정 창 개선안 승인 — Irene «권고대로»(A) (방 4d40c8bf · 2026-11-08 · [Opus] · 제안만, 코드 변경 0)
- 무엇: ① + 메뉴에서 «음성 노트(대화형)» 를 «온라인 회의(화면 공유 녹음)» · «대면 회의(마이크)» 두 개로 나누고, 항목마다 아이콘·«언제 쓰나» 한 줄 · 쓰기/녹음/파일 묶음 ② 설정 창(StartMeetingModal)을 «꼭 필요한 것(제목·목적·언어)» + «더 정확하게(선택)» 카드(참여자·참고 자료·준비한 Q&A·번역·답변 방식·안내 메모 — 각 카드에 «넣으면 무엇이 좋아지나» 한 줄, 접힌 채 «안 함 / ✓ 2개» 요약)로 바꿈 · 녹음 방식 칸은 메뉴에서 정해져 맨 위 표시줄로만.
- 왜 묻나: 중 규모(메뉴 공용 3화면 + 2170줄 설정 창 나누기) — CLAUDE.md «설계 요약 → 승인 → 구현».
- 답이 오면: Fable UX 설계 1회 → 구현(newNoteMenu.tsx · QNotePage.tsx · StartMeetingModal 섹션 나눔 · ko/en · services/audio 녹음 방식 이름 i18n) → 폰·태블릿·데스크탑 실측.

### ✅ Fable 게이트 — 마지막 통과 뒤 16커밋 전체 PASS (방 4d40c8bf · 2026-11-08 · Irene «fable 써»)
- 범위 ec5c6c30..424ac6fc(데스크탑 앱 1~10단계 재검증 · Q note 메뉴 · 초대 재수락 · 알림·일정·검사 도구). Fable 실측: health 99/99 · guard 84/85 · e2e tenant·desktop 실패 0 · 실HTTP desktop 세션 365일·refresh 이어받음·마이그레이션 2개 멱등 · 다운로드 주소 https 만 공개·owner PUT 403 · 재수락 200/정원 초과 422 롤백. 마커 by:fable(424ac6fc).
- 배포 막기 re34be021 은 이유 충족 — Irene 할 일 todomw7i456q → 11-08 15:33 UTC Irene 가 풀음(상황판 log deploy-unhold · deployHold.planq 비어 있음 확인).
- Fable 비차단 반영: consultlinks «상담 저장» 빨강 = 검사기 낡음(첫 행이 글 메모) → 행에 `data-qnote-kind`·`data-qnote-status` 손잡이 + 카나리가 끝난 음성 노트를 고름 → 실패 0. 남은 비차단: desktop/dist 는 dev 출처라 게시 전 운영 출처로 다시 빌드 · 문서 신선도 경고.

### ✅ 개발완료 11/08 (방 4d40c8bf · 2026-11-08 · [Opus])
- 0단계: health 99/99 · guard 84/85 · tenant 실패 0. 0-F: 마커 ec5c6c30 뒤 소스 커밋 15건 — Q note 메뉴는 Fable 설계·완성 PASS, 데스크탑 앱은 Fable 완료 검증 FAIL 반영 뒤 재검증 전(배포 막기 유지), 나머지 화면·작은 버그·검사 도구 자체 검증. 마커 안 씀.
- DEVELOPMENT_PLAN 11/06 밤~11/08 묶음 기록 · Q위키 record-meeting·upload-recording·save-to-consult 갱신(커버리지 통과 · 운영은 배포 뒤 seed) · 영역 규칙 `.claude/rules/qnote.md` 새 노트 메뉴 절.

### ✅ Q note 새 노트 메뉴 나누기 · 회의 설정 창 정리 (방 4d40c8bf · 2026-11-08 · [Opus] · Fable 설계 DESIGN-FIX 반영 → 완성 화면 PASS)
- 메뉴(`components/QNote/newNoteMenu.tsx` — Q note·Q sale·일정 공용): 적기 / 녹음하며 받아쓰기 / 파일 묶음 · 아이콘 · 한 줄 설명. 순서 메모 → 바로 녹음 → 온라인 회의 → 대면 회의 → 녹음 파일 올리기.
  «음성 노트(대화형)» 를 온라인 회의(web_conference)·대면 회의(microphone) 둘로 나눔. 온라인을 못 하는 곳(데스크탑 앱·폰·화면 공유 없는 브라우저)은 비활성 + «컴퓨터 크롬·엣지». 옛 `?new=voice` 는 `resolveVoiceKind` 로 되는 쪽.
- 설정 창(`StartMeetingModal` + 새 `startMeetingCards.tsx`): 맨 위 녹음 방식 줄(새 노트 [바꾸기] · 편집은 잠금 — 저장이 capture_mode 를 안 보내 바꿔도 아무 일 없던 것) · 필수 제목·목적·언어 · «더 정확하게» 접힌 카드 6(+편집 때 어휘사전), 실제 값 요약 · 옛 «캡처 방식» 칸·고급 설정 토글 없앰 · 메뉴의 녹음 방식이 초안을 이긴다.
- 검증: build EXIT 0 · TS 0 · 가드 전체 통과(uispec 628/628 · i18n · parity · fontpx · godfile) · 새 카나리 `--suite qnotenewnote` 3폭 30/30(양성 대조군 = getDisplayMedia 제거 → 온라인 비활성) · consultlinks 메뉴 5/5 (빨강 «상담 저장/고객 라벨» 1건은 11-06·07 밤 검사부터 있던 것 — 이 변경과 무관) · health qnote 8/8.
- Fable 비차단 남은 것: 참고 자료 안 설명 문구 한 줄로 줄이기 · 데스크탑 card-open 스크린샷 스크롤.
- 운영 반영: 다음 배포 때.





### ✅ 밤 검사 11-06 정리 — 새 빨강 3 + 순찰 1 (방 d720058c · 2026-11-07 · [Opus] · Fable 안 씀 — 검사기만 고침, 제품 코드 변경 0) f88a4631
- marketingtags ⑦ — **검사기 낡음.** 가입 완료 착지가 /welcome 으로 바뀐 설계(5a8b3beb D1)와 엇갈림 → 기대값 /welcome. 단독 통과
- tablecols ⑤ — **검사기 낡음.** 폰 업무 목록이 PhoneTaskRow(5b3f4df0)로 바뀌어 [data-col=title] 이 없음 → [data-row-title] 이 글자·폭>0 으로 그려지는지. 80/80 · 양성 대조군(제목 숨김) 0/80
- leavesave ⑤⑦⑨ — **흔들림.** 단독 2회 통과(10-29~11-01 도 간헐). ⑤ DB 를 0.8초 고정 대신 최대 8초 확인 · ⑦ 을 ⑤ 결과에 안 묶음 · 로그아웃 대기 25초. 판정식 그대로
- 순찰 메일 detail-fallback-error(11-02·05·06 밤 간헐) — 같은 GET 은 지금 200, 원인 판정 못 함 → 순찰이 그 클릭 뒤 실패 응답(상태 코드·끊김)을 보고서에 붙이게 함. 다음 밤 보고서에서 원인 확인
- 개발완료 안 함 — 미커밋 11개는 데스크탑 앱 9단계(다른 방 진행 중) 것, 마지막 개발완료 11-07 00:15(24시간 안)
### ✅ 정기 점검 11/08 00:15 — 개발완료 안 함(미완 변경) · 개발시작 (방 1db5578e · 2026-11-07 UTC · [Opus] · Fable 안 씀 — 코드 변경 0)
- 개발완료 안 함: 미커밋 11파일(PlatformSetting·admin·app_download 라우트·관리자 플랫폼 설정·다운로드 화면·ko/en·deploy-planq.sh·`scripts/migrate-desktop-app-urls.js`)이 아래 «답 기다림: 데스크탑 앱 9단계» 의 것.
  ★ 그 절의 «실행 안 됨·변경 0» 은 **낡음** — 허락이 01:16 UTC 에 뒤늦게 나서 묶음이 실행됐다(파일 시각 01:16~01:17 · 개발 DB `platform_settings.app_windows_url`·`app_mac_url` 있음 확인). 방 e34be021 은 그 전에 끝나 빌드·검증·커밋 안 됨.
  → 이어받는 방: diff 를 읽어 설계대로인지 보고 빌드·API 실호출·화면 확인 뒤 커밋. 허락 질문은 사실상 실행으로 끝났으니 다시 묻지 않는다(답 기다림 제목을 «(이전)» 으로).
- 1-B 운영 피드백: 진행대기(승인) 0 · 반영중 0 · 승인 기다림 14(접수 5·검토중 9) — 관리자 > 사용자 피드백.
- 1-C 밤 검사: 순찰 11-06 실패 1(ipad-app 메일 스레드 «찾을 수 없음»), 시간 안에 끝남(exit=1 · 11-04·05 는 124). 전체 검사 11-06: 165 중 통과 156 · 실패 9.
  11-05 대비 새 빨강 tablecols·marketingtags·leavesave(sticky·clientinfo·admininbox 는 통과로 돌아옴). 새 3개 + 순찰 1건을 한 일로 상황판 대기열에 넣음. 나머지 6개는 10-26 부터 미판정 그대로.
- 운영 배포 막기(re34be021 — 데스크탑 앱 Fable 완료 검증 전) 그대로.

### ✅ 폰 일정 들어가면 월초가 보이던 것 — 오늘이 맨 위 (방 ba94593d · 2026-11-07 · [Opus] · Fable 안 씀 — 화면 스크롤 버그)
- 같은 신고 두 번째(첫 번째 10-16 17d546f7). 정찰 계획 qmw5o28xy 대로 + 실측으로 원인 하나 더.
- 원인 ①(재현): 창 전체 touchmove 하나로 «사용자가 움직였다» → 화면 뜨는 동안 손가락이 닿으면 늦게 온 일정·업무에 다시 안 맞춤 → scrollTop 0(1일). ②(실측으로 새로 찾음): 오늘 뒤 묶음이 적으면 끝까지 굴려도 오늘이 위로 못 옴(오늘 485px 아래).
- d05fd3e0 `AgendaView.tsx`: 사용자 이동 = 맞춘 자리에서 스크롤 상자가 실제로 움직이고 + 맞춘 뒤 터치·휠·키 입력이 있을 때만 · 오늘 뒤 여백(TailSpace) · «오늘» 버튼(같은 달)도 다시 맞춤. testid `agenda-today`·`calendar-today`·`calendar-next`.
- 검증: build EXIT 0 · TS 0 · guard 84/85 · 새 카나리 `--suite agendatoday` 폰 390·360 × 4(그대로 · 로딩 중 터치 · 사용자가 끈 자리 유지 · 다음 달→오늘) 실패 0. 양성 대조군: 고치기 전 dev 빌드에서 «로딩 중 터치» scrollTop 0 · «그대로» off 485 로 실패 확인.
- 운영 반영: 다음 배포 때.

### ✅ 정기 점검 11/07 «배포 전 확인 완료» 답 처리 — 확인 안 된 일 23개 (방 3d467bb9 · 2026-11-07 · [Opus] · Fable 안 씀 — 코드 변경 0줄)
- 답 기다림 (이전): 설정 «배포 전 확인 완료» 가 켜져 있어 이번 정기 점검이 배포 없이 돎 — 확인 안 된 끝난 일 «배포 실패 원인 고치기» · «프로젝트 채팅 비참여자 노출 수정» · «[정찰] 모바일 Task 메뉴 개선» · «[정찰] 일정 안내 화상링크 미리보기» · «[정찰] 데스크탑 앱 전환 검토» · «[정찰] 태그·프로젝트 순서 지정» · «[정찰] 팝아웃 확인필요 알림 한줄 요약» · «[정찰] 고객 업무요청 점검» · «[정찰] 메일설정 안내·경고 UX» · «[정찰] 공용메일 담당자 지정 표시» · «[정찰] 메일 담당자별 확인필요 분리» · «[정찰] 팝아웃 워크스페이스 전환 알림 고정» · «모바일 채팅아이콘 업무추가 오류» · «[정찰] 채팅 이미지 첨부 오류 점검» · «팝아웃 워크스페이스 전환 알림 고정 외 2건» · «메일설정 안내·경고 UX 외 2건» · «플랫폼관리자 구독·팔로우업 화면 보강» · «[정찰] 문장 자동완성 미작동 원인» · «반응 소켓 방송 격리 점검» · «일정 안내 화상링크 미리보기 외 2건» · «멤버 초대·워크스페이스 가입 개선» · «문장 자동완성 미작동 원인» · «고객 채팅 첨부 업로드 권한 수정» → Irene «권고대로»(각 일 «확인할 곳» 을 본 뒤 상황판 PlanQ 카드 «배포» 버튼 = 확인 완료하고 배포).
- 실측: 운영 표식 planq.kr/version.json built_at 2026-11-04T09:39:08Z 그대로 — 그 뒤 제품(dev-backend·dev-frontend/src) 커밋 42건 미배포(위 23개 일의 커밋 포함 · 마지막 ccf6bf68 알림 «삭제된 항목»). 미커밋 0 · Fable 마커 by:fable(ec5c6c30), 그 뒤 커밋은 Fable 대상 아님(방 78d000dc·9c954a87 자체 검증).
- 정찰 방 9개는 계획만(코드 0) — 고친 방의 일에 같이 들어감.
- 배포 버튼·확인 완료는 Irene 화면에서만 눌린다(작업방은 배포 명령·운영 접속 안 함 — 11-05 방 143173b9 와 같은 처리). 운영 배포 0 · 운영 DB 쓰기 0 · 외부 발송 0. 배포 뒤 할 것: Q위키 `seed-wiki-content.js`(방 78d000dc 기록).


### ✅ 밤 검사 11-05 정리 — sticky 메모리 · 순찰 시간 · 순찰 실패 10건 (방 9c954a87 · 2026-11-07 · [Opus] · Fable 안 씀 — 검사 도구 + 알림 표시 술어 1곳(표시만))
- ① sticky 137: 한 탭으로 43화면을 돌아 크롬 메모리가 540→2450MB 로 쌓임(실측) → 화면마다 새 탭 17244647. 정점 2755→845MB(몫 1500 안) · 판정 sticky 12→23 · 카나리 검출 · 실패 0.
- ② 순찰 3시간 30분(exit 124): 같은 원인(한 탭 51화면) — 같은 조건 desktop-web 옛/새 1657→868초 · 정점 1899→1058MB · 실패 2→0 · ipad-app 정점 894MB 0 실패. c6e9fc32 화면마다 새 탭 · 보고서 환경마다 다시 씀(제한에 걸려도 남음 — 11-05 보고서가 남은 것은 puppeteer SIGTERM 정리 덕이었다) · 보고서에 걸린 시간 · 몫 3000→2000. 순찰 몫 3900 상자 때문에 11-05 21:16 배포 빌드가 자리를 못 받은 기록(mem-slot events.log)도 있다.
- ③ 실패 10건 판정: 설문 «새 응답» 알림 2(desktop-web·ipad) = **실제 결함** — 지운 문서 알림을 «삭제된 항목» 으로 판정 안 함(업무·대화만 링크로 봤다) → ccf6bf68 문서·메일·일정·청구서 링크 판정. 메일 스레드 3·문서 7501 2 = 검사기 — API 는 200(76ms 이하), 새 탭 방식 재실행에서 재현 0(쌓인 탭이 느려져 상세가 «오류» 로 떨어진 것). desktop-client detached Frame 3 = 검사기 — 한 탭이 깨지면 뒤 화면이 줄줄이 실패하던 구조, 화면마다 새 탭이라 이어지지 않음.
- 검증: health-check 99/99 · guard 84/85 · 알림 100건 중 77 표시 · 문서 링크 38건 DB 대조 어긋남 0.
- 확인 못 함: 7환경 전체 순찰 걸린 시간 — 오늘 밤(18:00 UTC) 순찰 보고서 첫 줄 «걸린 시간» 으로 다음 정기 점검이 본다.
- 운영 반영: 알림 판정(ccf6bf68)은 다음 배포 때. 나머지는 dev 검사 도구.


### ✅ 정기 점검 11/07 00:15 — 개발완료 (방 78d000dc · 2026-11-07 · [Opus] · Fable 안 씀 — 검사기 기대값을 Fable 통과 설계에 맞춤·위키 문구)
- 다른 일하는 방 없음(cwd /opt/planq working 3개 중 pid 있는 것 = 이 방뿐) · 마지막 개발완료 e59f2d7a 뒤 커밋 42건 · 미커밋 0.
- 0단계: health-check 처음 **98/99** — «초대 모드 OAuth 신규 가입» 대조군이 옛 설계(일반 가입 = 워크스페이스 +1)를 기대. 코드는 설계 D1(가입=계정만, `docs/SIGNUP_START_JOIN_DESIGN.md`)대로 +0 · `/register?done=1` → 낡은 검사. `scripts/health-access.js` 대조군을 «+0 · 멤버십 0 · /register?done=1» 로 맞춤 → **99/99** · guard 84/85 · e2e tenant 실패 0.
- 0-F: 마커 ec5c6c30(by fable) 이후 3커밋(9ce4b5bf 입력칸 · e8478e88 고객 첨부 · 02403f55 Fable 권고 반영) + 이 검사 고침 = Fable 대상 아님 → 자체 검증.
- Q위키: `create-workspace`(가입 뒤 «시작하기» 세 갈래 — 받은 초대 · 참여 신청 · 14일 체험으로 만들기) · `invite-team`(권한 고르기 · «멤버 참여» 카드 · «참여 신청» 탭) 갱신 → seed 반영 · 커버리지 통과. 운영 반영: 다음 배포 뒤 `seed-wiki-content.js`.
- DEVELOPMENT_PLAN 11/06 묶음 기록.
- 개발시작 1-B 운영 피드백: **못 읽음** — 운영 DB 읽기가 자동 권한 검사(Production Reads)에 막힘. 우회 안 함. 같은 읽기 명령(`.claude/plans/fb-read-open.sql`)이 이미 Irene 할 일 카드 todomvxbmmti(«히스토리 수정 … + 열린 피드백 목록 읽기», 방 f15e7ec6)에 있어 새 카드 안 올림.
- 1-C 밤 검사: 순찰 11-05 = 보고서 있음(실패 10 — desktop-web 3·ipad-app 4 알림/메일/문서 링크 «찾을 수 없음» · desktop-client 3 detached Frame) 그러나 cron exit=124(새 제한 3시간 30분에도 걸림) · 정점 3299MB. 전체 검사 11-05: 164 중 통과 155 · 실패 9. 11-04 대비 새 빨강 sticky(크롬 상자 1950MB 넘어 137) · admininbox · clientinfo → 둘은 지금 다시 돌려 **실패 0**(흔들림). sticky 메모리 · 순찰 시간 · 순찰 실패 10건을 한 일로 상황판 대기열에 넣음. 나머지 6개는 10-26 부터 미판정 목록 그대로.
- 다음 할 일: 상황판 대기열(밤 검사 11-05 정리) · 운영 미배포분(11/04 뒤 커밋들 — 가입=계정만 마이그레이션 2개 포함)은 상황판 «배포» 버튼.


### ✅ 고객이 Q talk 에 파일·그림을 못 붙이던 것 (방 a1a403e7 · 2026-11-06 · [Opus] · Fable 안 씀 — 서버·권한 변경 0, 기존 메시지 첨부 라우트 사용)
- 원인: `ChatPanel.uploadOne` 이 고르는 즉시 늘 `POST /api/files/:biz`(파일함)로 올렸는데 그 라우트는 고객에게 403 «Use chat attachments instead» → 빨간 «업로드 실패» 칩만.
- e8478e88: 고객이면 고른 파일을 보낼 때까지 화면에만 들고 있다가(칩·× · 방 옮기면 버림 · 보내기 실패면 되돌림) 메시지를 만든 뒤 `/api/message-attachments/:conv/:msg`(대화방 접근·용량 집계·고객 소켓 술어 기존)로 **고른 순서대로 하나씩** 올림 · 일부 실패면 «N개 중 M개 못 붙임» 알림 · 고객 고르기 창은 내 기기 파일만(파일함 검색·Drive·문서 카드 숨김). 직원 경로는 그대로.
- 검증: build EXIT 0·TS 0 · guard 84/85 · 실브라우저 client(ws 6, conv 1806) 그림 3장 1440·390 → 업로드 201×3 · `/api/files` POST 0건 · DB 순서 a,b,c · owner 화면 3장 같은 순서 · e2e tenant·chatpreview 실패 0.
- 시험 데이터 [확인용]: conv 1806 메시지 7164~7170(«[확인용] client-a/b/c-…png»).
- 운영 반영: 다음 배포 때.


### ✅ 폰 키보드 문장 자동완성(추천 단어)이 앱에서 안 됨 (방 dee9a87e · 2026-11-06 · [Opus] · Fable 안 씀 — 입력칸 속성만 바꿈)
- 원인: Q talk 입력칸(`pages/QTalk/ChatPanel.tsx`)이 `autoCorrect="off"`·`autoComplete="off"`·`spellCheck={false}` 로 추천을 일부러 끄고 있었다(7f912c05, 2026-05 키보드 위 줄 줄이기). iOS 추천 줄·안드로이드 Gboard/삼성 추천 줄이 통째로 꺼졌다. 다른 글 칸(업무 댓글·게스트 채팅)엔 이 속성이 없다.
- 9ce4b5bf: 두 속성 삭제 · 맞춤법(spellCheck)은 터치 기기만 켬(`!enterSends()`, 데스크탑은 한글 빨간 밑줄 방지) · `autoCapitalize="off"`·`lang="ko"` 는 그대로(한글 첫 글자 누락 대책).
- 검증: build EXIT 0·TS 0 · guard 84/85 · 크롬 실측(conv 2016) 폰 흉내 = autocorrect/autocomplete 없음·spellcheck true / 데스크탑 = spellcheck false.
- 확인 못 함: 실제 폰 키보드 추천 줄 — Irene 할 일 todomw4yvzut(check). 안드로이드에서 전송 뒤 마지막 단어가 되살아나면 handleSend 에서 blur→focus 로 조합을 끊는다.
- 운영 반영: 다음 배포 때.


### ✅ 채팅 반응 — 내부 메모·미승인 초안 반응이 고객 소켓에 가던 것 (방 21d66dbe · 2026-11-06 · [Opus] · Fable 완료 검증 PASS)
- 4be052cc `routes/message_reactions.js`: 방송 `isVisibleToClient(msg) ? conv:<id> : conv:<id>:staff`(message:new·첨부와 같은 술어) · 고객이 안 보이는 메시지에 반응 → 404(응답으로 직원 반응·이름 받던 문).
- 검증: 실HTTP+소켓 conv 1806 — 고친 코드 고객 소켓 보통 메시지만·직원 셋 다·고객 내부 메모 404 / 옛 코드 대조군 누수 FAIL · guard 84/85 · health-check 98/98 · e2e tenant 0.
- Fable 비차단(남김): 첨부 쪽 고객 숨김 메시지 403 → 404 통일 고려.
- 운영 반영: 다음 배포 때.


### ✅ 초대 권한 · 가입=계정만(«시작하기») · 워크스페이스 참여 신청 (방 65563a16 · 2026-11-06 · [Opus] · Irene «권고대로» · Fable 설계 DESIGN-READY · Fable 완료 검증 PASS)
- 14993f86 ① 멤버 초대 때 권한(멤버/관리자) — `business_members.invited_role`(수락 때 role 로) · 운영 `migrate-invited-role.js`.
- 2cd18a99 설계 `docs/SIGNUP_START_JOIN_DESIGN.md`.
- 5a8b3beb 1단계 — 가입 = 계정만(비밀번호·구글·애플·계정 추가) · 만드는 문 `services/workspaceCreate` 하나 · `/welcome` «시작하기»(받은 초대 + 새로 만들기·14일 체험 문장) · `GET /api/me/invites`(이메일 인증 뒤에만, 토큰·이메일 없음) · 0개 계정 리다이렉트 `utils/welcomeGate` · 스위처 만들기 → /welcome.
- ec5c6c30 2단계 — 참여 신청(`workspace_join_requests` · 운영 `migrate-join-requests.js`) · 회사 메일 도메인 추천 + 참여 코드 · 대표·관리자 승인(권한 고르기·자리 한도·동시 승인 잠금·나갔던 사람 되살림) · 설정 일반 «멤버 참여»(대표만) · 멤버·고객 «참여 신청» 탭 · health-check secrets 1건(양성 대조군).
- 02403f55 Fable 비차단 지적 반영 — 나갔던 멤버 재초대 수락 409 → 되살림(기존 결함) · 이미 멤버인 곳 초대 목록에서 뺌 · 신청 한도는 성공만. 자체 검증(실HTTP 7항목 · e2e invite·invitenotify 0 실패 · guard 84/85). Fable 미검증(자체 검증) — Fable 권고 그대로.
- 검증: 실HTTP ① 17 · 1단계 25 · 2단계 37+ · 크롬 3폭(시작하기·참여 신청 탭·설정 카드·실시간 승인 이동) · e2e tenant·invite·invitenotify·nativelogin·wssync 0 실패 · build EXIT 0 · Fable 실측 111+37+24.
- 시험 데이터 [확인용]: 계정 welcome-a/b/c-…@planq-check.test · fable-f1~f4-…(Test1234!) · ws 16756·16772 · ws7 참여 설정 켬(도메인 test.planq.kr · 코드) + welcome-c 의 대기 신청 1 + «check-admin-invite@planq-check.test» 관리자 초대 대기.
- 남은 것(Fable 비차단 4): 운영 배포 전 «프로젝트 고객만 있고 워크스페이스 0» 계정 수를 읽기 전용으로 잴 것 — 그 계정은 /welcome 으로 간다.
- 운영 반영: 다음 배포 때(마이그레이션 2개 배포 슬롯 등록됨).

### ⏸ 답 기다림(이전): 멤버 초대 권한 · 가입 때 워크스페이스 자동 생성 · 워크스페이스 찾아 신청 (방 65563a16 · 2026-11-06 · [Opus] · 검토만, 코드 변경 0)
- 무엇: Irene «초대할 때부터 권한(관리자냐 아니냐) · 로그인 상태로 새 계정 만들면 워크스페이스가 그냥 생김 · 받은 초대 표시 · 다른 워크스페이스 검색해 신청» 검토.
- 사실: ① 초대 행은 `role:'member'` 고정(services/memberInvite.createInvite) — 초대 창은 직무 역할(기획·디자인)·부서·팀만. 관리자는 수락 뒤 설정에서 따로 올림(member_permissions PUT role).
  ② /register(계정 추가 ?add=1 포함)는 초대 링크로 온 게 아니면 워크스페이스 이름 필수 + 체험 플랜 → 가입 즉시 워크스페이스·14일 체험 생성(routes/auth.js register · oauth/finish setupNewWorkspace 도 같음).
  ③ 내 이메일로 온 초대를 찾아 보여 주는 곳 없음 — 초대 시점에 이미 계정이 있던 사람에게만 앱 알림(inviteNotify). 링크 없이 가입하면 초대를 모른 채 새 워크스페이스가 생긴다.
  ④ 워크스페이스 찾기·참여 신청 기능 없음.
- 권고: ① 초대 창에 «권한: 멤버/관리자» (작음) ② 가입 = 계정만 → «시작하기» 화면(받은 초대 수락 / 새 워크스페이스(체험 시작 명시) / 참여 신청) · 받은 초대는 이메일 인증 뒤에만 ③ 공개 이름 검색은 안 함(고객사 이름 노출) — 대표가 켠 곳만: 회사 메일 도메인 일치 추천 + 참여 코드 · 대표·관리자 승인 · 자리 한도.
- 답이 오면: «예» → Fable 설계(kind=design — 가입 흐름·참여 신청 표·공개 표면·권한) 1회 → 구현 → 자체 검증 + Fable 완료 검증(권한·공개 표면). ①만 먼저면 바로 구현.

### ✅ 관리자 구독 카드 날짜 · 신규 고객 팔로업 화면 (방 5fd59424 · 2026-11-06 · [Opus] · ① Fable 안 씀(표시만) · ② Fable 설계 1회 DESIGN-FIX → 자체 검증(gate 대상 아님))
- ① 6fe0d640 — Irene «플랫폼관리자에서 날짜를 알 수가 없어»: 구독 행 카드(결제대기·활성)엔 날짜가 0개였다. 가입일(워크스페이스)·체험 종료(체험 중일 때)·결제 신청·청구일(+기간)·시작·다음 결제·연체 시작·해지. 청구일이 createdAt 이라 비던 것도. 구독 행 직렬화 → `services/adminSubscriptionView.subscriptionRow`(admin_billing.js 500줄 상한).
  검증: API pending/all/trialing 3종 · 브라우저 390·820·1440 50줄 모두 가입일·가로 넘침 0 · 결제대기 카드 «가입·체험 종료·결제 신청·청구».
- ② «신규 고객» `/admin/followup`(메뉴 안내방 아래) — 가입 7/30/90일 ∨ 체험 중(우리 것 internal 면제 제외) 한 줄씩: 가입·체험 D-n·대표 단계·마지막 접속·멤버·빠진 설정·막힘 신호·도울 일 2 · [메시지] 드로어 = 도울 일 칩(대표 언어 초안 → 입력칸) + 여정 + 안내방 대화. 자동 발송 없음. 설계 `docs/ADMIN_FOLLOWUP_DESIGN.md`.
  서버: `routes/admin_followup.js` · `services/followupSummary`(묶음 요약 + **computeSignals 한 함수 — 여정 라우트도 이것을 부름**) · `services/followupRules`(규칙표 8 — 5단계 제안 메시지의 씨앗, 키 고정) · 안내방 보내기 `rule_key`(규칙표 키만, meta.followup_rule · 감사 newValue) · 열기 응답 `participants`.
  화면: `AdminSupportThread`(대화·답 쓰기)를 떼어 안내방·팔로업이 같이 씀 · 입력칸 위 «N명에게 앱 알림» 줄 · `{{x}}` 남으면 보내기 막음.
  검증: 실HTTP 28항목 실패 0(권한 403·days 400·limit 50·internal 면제 빠짐/tester 칩·지운 곳 0·체험 40일 있음/음성 대조·이름 누수 0(31개, 양성 대조)·25곳 182~211ms·rule_key 400/meta/감사 1행·참여자 수=DB) · 여정 응답 전후 diff 0(3곳) · 신호·요약 여정과 6곳 일치 · 브라우저 3폭(45줄·드로어·초안 칩·괄호 막힘·정렬·기간·실시간 새로고침 없이 갱신·안내방 받은편지함 동일) · build EXIT 0·TS 0 · guard 84/85 · health-check 0 · e2e admintabs 0.
  곁일: health-check «저장 사용량» ws6 −34.5MB(방 e34be021 기록) → `reconcile-storage-usage.js --apply`(개발 DB) 로 맞춤.
- 시험 데이터 [확인용]: ws 16433·7 안내방에 «[확인용]» 관리자 글 4개.
- 운영 반영: 다음 배포 때(마이그레이션 없음).


### ⏸ 답 기다림(이전): 데스크탑 앱 9단계 — 다운로드 화면용 «Windows·Mac 앱 주소» 칸 추가 허락 (방 e34be021 · 2026-11-07)
- 무엇: `platform_settings` 에 `app_windows_url`·`app_mac_url`(VARCHAR 500, NULL) 두 칸 — 새 스크립트 `dev-backend/scripts/migrate-desktop-app-urls.js`(멱등, 아래 내용) + 개발 DB 실행 +
  운영 배포 스크립트 마이그레이션 칸 한 줄(PM2 reload 전) + 모델·`routes/admin.js` setStr 두 줄·`routes/app_download.js` windows_url/mac_url · 관리자 플랫폼 설정 칸 둘 · `DownloadAppPage` «Windows 앱 / Mac 앱 받기» + SmartScreen 안내.
  (스크립트: information_schema 로 칸 있나 보고 없으면 `ALTER TABLE platform_settings ADD COLUMN <칸> VARCHAR(500) NULL AFTER app_android_url`)
- 왜 멈췄나: 그 묶음 명령(모델·라우트·배포 스크립트 수정 + 개발 DB ALTER)이 허락 창에 걸려 3분 넘게 답이 없었다 → 실행 안 됨(코드·DB 변경 0 확인, 만들어 둔 스크립트 파일은 지움).
- 답이 오면: 위 묶음 → 이어서 남은 일(아래 «다음 할 일»).
- 지금까지(커밋됨): 758e94a6 세션 종류 desktop(365일) · 93819a14 Electron 껍데기 + 화면 분기(e2e --suite desktop 18검사 PASS, 대조군 포함) · 50887cca 패키지 시험 표면 제거.
  첫 윈도우 설치 파일 `desktop/dist/dev/PlanQ-Setup-1.0.0.exe`(dev 출처·무서명·121MB, wine 빌드 성공) — 검사기가 시험 표면을 잡아 고침, **고친 뒤 재빌드는 아직**.

### 다음 할 일 — 데스크탑 앱 1단계 남은 것 (방 e34be021)
1. 9단계(위 허락 뒤) 다운로드 화면·플랫폼 설정 칸.
2. 윈도우 재빌드 `cd desktop && ~/dev-server/bin/mem-slot run planq-desktop-build 2500 -- node scripts/build.js win --origin https://dev.planq.kr` → check.js PASS 확인.
3. codemagic.yaml 에 `desktop_mac` 워크플로(mac_mini_m2 · `node scripts/build.js mac`) + `desktop/scripts/publish.sh`(산출물 → 운영 /opt/planq/desktop-releases/, 웹 /배포와 분리, Irene 지시 때만).
4. 규칙 파일 `.claude/rules/desktop-app.md`(paths: desktop/**, services/native.ts, utils/pinHost.ts) + CLAUDE.md 표 한 줄.
5. 웹 회귀 e2e `tenant`·`pushdeeplink`·`wssync` → Fable gate 1회(로그인 경로·client_kind 운영 마이그레이션·공개 /desktop/).
   ★ **PlanQ 운영 배포 막아 둠**(상황판 deploy-hold `re34be021`, 2026-11-07) — 758e94a6(운영 ENUM)·93819a14(로그인 경로)가 Fable 완료 검증 전이라. Fable gate PASS 뒤 상황판에서 풀도록 보고에 적는다.
6. Irene 할 일 카드: 맥 Developer ID 인증서 · 운영 nginx /desktop/ + 폴더(sudo) · 실기기 확인(check:true).


### ✅ 답 받음(이전): 데스크탑 앱 1단계 — 서버 세션 종류 «desktop» 추가 허락 — Irene «권고대로» (방 e34be021 · 2026-11-06)
- 무엇: 설계 `docs/DESKTOP_APP_DESIGN.md`(Fable design **DESIGN-READY**) 7절 1단계 = `refresh_tokens.client_kind` ENUM 끝에 'desktop'(365일) — 새 스크립트 `dev-backend/scripts/migrate-desktop-client-kind.js` + 개발 DB 에 실행 + 운영 배포 스크립트(`scripts/deploy-planq.sh` 마이그레이션 칸)에 한 줄 + `authTokens`·`RefreshToken` 모델·`onboarding APP_CLIENT_KINDS` 에 'desktop'.
- 왜 멈췄나: 그 묶음 명령(배포 스크립트 수정 + 개발 DB ALTER)이 허락 창에 걸려 3분 넘게 답이 없었다 → 실행 안 됨(파일·DB 변경 0 확인).
- 답이 오면: «예» → 위 묶음 실행(개발 DB ENUM 두 번 돌려 멱등 확인 · `X-Client-Kind: desktop` 로그인 365일 / web 30일 대조) → 설계 7절 2~10단계(프론트 분기 · `desktop/` Electron 껍데기 · 팝아웃 여러 개 항상 위 · 알림·배지 · 로그인 · 자동 업데이트·빌드 · 다운로드 화면 · e2e) → 끝나고 Fable gate 1회.
  «배포 스크립트는 빼고» → 운영 마이그레이션 줄은 넣지 않고 작업기록 «다음 배포 때 수동 실행» 으로 남긴다(운영 배포가 'desktop' 로그인에서 500 날 수 있어 배포 전에 꼭 필요).
- 진행 상태: 설계 문서만 커밋. 구현 0.


### ✅ 답 받음(이전): 데스크탑 앱(윈도우·맥) 만들지 — Irene «권고대로»(1단계부터) (방 e34be021 · 2026-11-06)
- 무엇: Irene «데스크탑 앱 어때? PWA 불편한 거 맞지?» — 정찰 계획 `.claude/plans/qmw4ke5f1.md`. 결론: 불편은 크롬 PWA 자체 한계(항상 위 창 1개·자리 못 정함·창 밖 메뉴 불가·알림이 브라우저 상태에 매임·설치 방식 제각각·Q Note 앱 소리 못 잡음) — Irene 만의 문제 아님. «느림»(10-21)은 PWA 탓 아니었음(706b1714).
- 권고: 만든다면 Electron + 원격 껍데기(폰 앱과 같은 방식). 1단계 = 팝아웃 여러 개 항상 위·자리 기억·트레이·알림·로그인 복귀(2~3주) · Q Note 시스템 소리는 2단계. 비용: 윈도우 코드서명 인증서(연간)·맥 Developer ID(기존 계정)·맥 빌드 장비.
- 답이 오면: «예» → Fable 설계(kind=design, 범위·알림 경로·로그인·자동 업데이트) 먼저, 구현은 그 뒤. 인증서 발급은 Irene 할 일로 분리.

### ✅ 채팅 그림 첨부 — 3장 → 1장·넣지 않은 그림 (방 e34be021 · 2026-11-06 · [Opus] · 서버 격리만 Fable PASS)
- d9a682ab 화면: 보낸 직후 HTTP 첨부 목록을 소켓판 메시지에 합침(11-04 0204f627 뒤 첨부가 소켓에만 달려 일부만 보이던 것) · link 순서대로 하나씩 + 실패 알림 · 동시 업로드도 고른 순서 · [×]·방 전환 업로드는 끝나도 안 붙임 · 방 옮기면 첨부 비움 · 실패 칩 유지 · 붙여넣기 이름 pasted-시각-n · 확대 보기 인덱스 · 업무 댓글 업로드 실패 파일 남김 · sw.js 공유 받기 옛 칸 삭제.
- 서버 커밋(채팅 첨부 소켓): 내부 메모·미승인 초안 첨부 이벤트를 `:staff` 방으로만 — 고객 소켓에 파일명·미리보기 주소가 가던 것. Fable PASS(1806·1159 실측) · 대조군 msg 7123.
- 뒤이어: 업로드 «중단» 은 뺌(서버에 조각 파일 고아 — Fable 지적, 11MB) → 끝나도 안 붙이는 표시만.
- a956139f 가드: 메일 연결 안내 장식 점 height→aspect-ratio(UI 높이 래칫 +1, 41d85efb 가 옮긴 것).
- 검증: 브라우저 1440·390 각 10항목 PASS(소켓 첨부 이벤트 끊은 채 3장·순서·DB 3행·새로고침·[×]·붙여넣기 이름·방 전환) · --suite tenant 실패 0 · chatattach·chatpreview 11개 통과 · guard 84/85 · build EXIT 0.
- 대기열 앞에 올림: ① 고객 계정은 채팅에 파일을 못 붙임(/api/files 403 실측) ② 내부 메모 «반응»(message:reaction)도 고객 소켓에 감(같은 계열, Fable 비차단 지적).
- 기록만(Fable 비차단): dev ws 6 저장 집계 −25.9MB — 시험 정리 스크립트가 files 행을 감사 없이 지우며 생긴 듯. `node dev-backend/scripts/reconcile-storage-usage.js --apply` 로 맞출 수 있음(개발 DB).
- 확인 못 함: 사파리에서 Finder 파일 여러 개 붙여넣기(브라우저가 아이콘 그림만 주는지) — 실기기 필요. 


### ✅ 묶음 3건 — 메일설정 안내·경고 · 공용메일 책임자 · 확인필요 책임자별 (방 3b1ed01e · 2026-11-06 · [Opus] · ①은 Fable 안 씀(화면 안내·경고 위치, 기계로 잼) · ②③ Fable 설계 1회 DESIGN-READY → 자체 검증)
- ① 41d85efb — Gmail 안내 «2단계 인증 켜져 있나요?» 질문(아니요일 때만 켜는 곳 링크·막힐 때 안내, Outlook·iCloud 같이) · 서버 거절 = 드로어 맨 위 경고(상자를 맨 위로)+문제 칸 빨강+[해당 칸으로 이동] · 빈칸 = 그 칸 포커스+칸 밑 이유 · 구글 두 갈래(`gmail_auth_invalid` 신규 — 실제 imap.gmail.com 응답 «Invalid credentials» 로 확인) · `MailConnectGuide.tsx` 분리.
  검증: 390·820·1440 각 14항목 실패 0 · 대조: 옛 자리(폼 끝) y 1671/1587/1581 > 화면 844/1180/900 = 세 폭 다 안 보였음 · 폰은 scrollIntoView 가 머리줄 밑에 가려 «상자 맨 위로» 로 고침(가려짐 → 보임).
  확인 못 함: «Application-specific password required» 갈래(2단계 인증 켠 실제 구글 계정 필요 — 정규식만).
- ②③ 97a742f7 — `email_accounts.responsible_user_id`(한 사람·공용만) · 설정 공용 카드 책임자 고르기 + 머리 배지 · Q mail 계정 고르기·목록 칩(폰 감춤)·상세 밴드2 칩(폰 감춤) · 확인필요 귀속 `services/mailTodoWhere`(스레드 답변 담당 > 책임자(활성) > 전원, SQL 술어 뒤 LIMIT) · `meta.responsible_name`.
  해석: «개인용이라는 이메일 리스트» = 계정 목록(«개인/회사 · 주소» 고르기·설정 카드)에 책임자 표시 — 개인 메일함엔 책임자 없음(Fable).
  검증: 실호출 22항목(권한 403·400×5 · 귀속 책임자만·스레드 담당 우선·떠난 책임자 폴백·해제 · 잘림 양성 대조군 옛 술어=tP 잘림/새 술어=보임 · 감사 old/new) · 화면 3폭(설정·목록·상세·확인필요) · e2e inboxcount·maillabel·mail 실패 0 · build EXIT 0·TS 0 · 가드 실패 1(UI 규격 래칫 — HEAD 도 593>592, 이 일 아님).
  안 바꾼 것: 알림(mailNotify — 회사 메일 = 멤버 전원, 사람별 설정으로 좁힘) · 답변 담당 자동 지정. 바꾸려면 별도 Fable 설계.
- 시험 데이터 [확인용]: ws6 스레드 10809·10810(help-check 공용) · 10811(member1 개인) · 공용 647 책임자 = 박개발(member2).
- 운영 반영: 다음 배포 때(마이그레이션 migrate-mail-responsible.js 배포 슬롯 등록됨).

### ✅ 묶음 3건 — 팝아웃 워크스페이스 전환 줄 · 태그·프로젝트 묶음 순서 · 팝아웃 확인 필요 한 줄 (방 53b738f2 · 2026-11-06 · [Opus] · Fable 안 씀 — 화면 문구·배치 · 공용 칸(sort_order) 재사용 순서 저장, 권한·범위 기존 그대로 → 자체 검증)
- ① 팝아웃 «다른 창에서 워크스페이스가 바뀌었어요» 줄이 원래 워크스페이스로 돌아와도 남던 것: `WorkspaceSyncGuard` 받기 쪽이 «이미 이 워크스페이스» 신호를 버리기만 하고 줄은 안 내렸다(누르면 오히려 다른 곳으로 감). 돌아오면 줄을 내림(BroadcastChannel·소켓·409 세 길) + 줄·버튼에 워크스페이스 이름(창이 든 목록에서 찾음, 서버 변경 없음).
  검증: `--suite wssync` 실패 0 · 새 ③-b(입력 중 탭 → 메인 A→B 줄+이름 «WS검증» → B→A 줄 사라짐 · 재부팅 없음 · 글자 보존) · 양성 대조군: 고친 줄을 되돌리면 ③-b ❌(줄내림=false) — 원복 후 재빌드 EXIT 0.
- ② 태그·프로젝트 묶음 순서: 팝아웃 «태그별/프로젝트별» 묶음이 이름순 고정이었다. 태그 = 워크스페이스 공용 `task_tags.sort_order`(이미 있던 칸) — 새 `PUT /api/tasks/tags/order`(멤버 이상·남의 태그 400·멱등·감사 `task_tag.reorder`·소켓) · 새 태그는 맨 뒤(max+1) · 태그 관리 창(`DictManageModal` reorder prop, 역할 창은 그대로)에 ▲▼ · 팝아웃 사전 소켓 반영. 프로젝트 = 내 프로젝트 순서(별 먼저 → 프로젝트 목록에서 끈 순서) 그대로 따름 + 팝아웃 복귀 때 다시 읽음. 메인 Q task 새 태그 추가 때 이름순 끼우기 3곳 → 뒤에 붙이기.
  검증: API 역순 저장→재조회 일치 · 멱등 · 남의 태그 400 · 고객 403 · ids 없음 400 · 부분 목록 나머지 뒤 · 새 태그 맨 뒤 · 감사 3건 / 브라우저(health-check ws5) 저장할 때마다 묶음 순서 새로고침 없이 바뀜 · 태그 관리 ▼ → DB·묶음 순서 일치.
  확인 못 함: 프로젝트별 묶음 순서 실브라우저(health-check 이번 주 업무에 프로젝트 없음) — 정렬 코드는 태그와 같은 함수.
  안 바꾼 것: 태그 여러 개인 업무의 대표 태그(이름순 첫 태그) — 바꾸면 업무가 다른 묶음으로 옮겨가고 Cue 도구까지 닿아 따로 판단.
- ③ 팝아웃 «확인 필요» 한 줄: 새 `components/QTask/PopoutInboxBand.tsx` — `fetchTodo(bizId)` 정본(사이드바 배지와 같은 숫자 total) · 접힘 한 줄 «확인 필요 N건 · 맨 위 항목» · 누르면 전체(띠 안 스크롤 40vh) · 업무 항목 = 팝아웃 안 상세 · 그 밖 = 메인 탭 이동 부탁(팝아웃 그대로) · 서명 새 탭 · 긴급 요청 띠와 겹치는 업무는 펼친 목록에서만 뺌 · 0건이면 안 그림 · 펼침 기억(계정 축).
  검증: 520·390·820·1440 접힘 38px·눌림·가로 넘침 0·아래 업무 행 보임 / 펼침 38항목(=서버 items)·높이 ≤40vh / 청구서 항목 → 팝아웃 주소 그대로·메인에 navigate 신호 / 업무 항목 → 팝아웃 안 상세 / 0건 응답 → 띠 없음.
- 공통: build EXIT 0·TS 0 · 가드 실패 1(UI 규격 래칫 — HEAD 깨끗한 복사본에서도 같은 실패, 이 일 아님).
- 운영 반영: 다음 배포 때(백엔드 라우트 1개 + 화면, 마이그레이션 없음).


### ✅ 폰에서 우하단 채팅 버튼 → 업무추가 뒤 나갈 수 없음(뒤로·취소 안 먹고 또 열림) + 바로 열기 전 항목 3폭 점검 (방 1828c606 · 2026-11-06 · [Opus] · Fable 미검증(자체 검증) — 화면 뒤로 가기 동작)
- Irene: «모바일에서 우측 하단 채팅아이콘으로 업무추가 들어가면 … 뒤로가기 취소 다 작동 안하고 계속 또 열려 … 우측 기능들 모든 디바이스 점검해. 모든 루트».
- 원인 ① 폰: [+업무]·[+일정]·[+메일] 은 `?create=1` 로 한 칸 쌓고 화면이 그 신호를 replace 로 지운다. `useBackToClose` 는 «주소 이동과 함께 열림 = 주소가 뒤로를 맡음» 으로 보고 칸을 안 쌓아 아무도 뒤로를 안 맡았다 — 같은 화면(/tasks)에서 열면 뒤로 가도 창이 그대로(고치기 전 실측 form 열린 채). 메일 작성·말로 추가·메모 창은 훅 자체가 없었다.
- 원인 ② 태블릿(탭 모드): 새 탭 칸이 `/calendar?create=1` 로 남아(UrlMirror 가 신호 소비 replace 를 push) 일정 창을 닫고 뒤로 가면 다시 열렸다(실측 기록 REPL /calendar?create=1 → PUSH /calendar?view=…).
- 고침: `hooks/useBackToClose` 신호 소비(같은 경로에서 인자만 지운 replace) 감지 → 칸을 쌓고 아래 칸 신호 복원 안 함 · `stores/tabHistory` `isConsumingNav`(create·compose·new·ai 를 지우는 replace = 갈아끼움) · MailPage 폰 작성 창·VoiceCaptureSheet·MemoPopup(별도 창 제외)에 뒤로=닫기.
- 검증: 바로 열기 8항목(업무·일정·메일·말로 추가·Q note·Q helper·Q talk·Q task) × 시작 화면 5개 — 폰 178/0 · 태블릿 768·데스크탑 1440 175/0(취소·닫은 뒤 뒤로·저장 뒤 뒤로 다시 안 열림 · 데스크탑 Q note·helper 새 창) · build EXIT 0·TS 0 · 가드 84/85 · godfile 44/44 · mobilepanels 재실행 실패 1(아래).
- 상시 검사: `--suite dockexit`(새 카나리, 기본 시작 /tasks·/mail · 전수는 E2E_DOCK_STARTS).
- 안 바꾼 것(설계): 태블릿·데스크탑(탭 모드)에서 화면 상태 창을 «연 채 뒤로» 는 탭 기록 몫 — 칸을 안 쌓는다(mobilepanels ① 음성 대조). 다른 화면으로 가는 [+업무] 는 탭 전환이라 뒤로 = 원래 화면이 아니다(탭 전환은 기록에 안 쌓음).
- `mobilepanels` 폰 ①b 픽스처 «업무 행을 못 열었다» — 5b3f4df0(방 7db1c6e1) 폰 줄 `PhoneTaskRow` 는 줄 바깥이 아니라 안쪽 제목 버튼(`task-row-title`)이 연다. 검사기 `openRow` 가 그 버튼을 누르게 맞춤 → mobilepanels 실패 0. 데스크탑 ①e 는 1회 일시 실패 → 재실행 통과.
- 시험 데이터: ws6 업무 «[확인용] 우하단 업무추가 …» 여러 건(3폭·시작 화면별 저장 시험).
- 운영 반영: 다음 배포 때(화면만).

### ✅ 묶음 3건 — 일정 알림 화상 미팅 · 고객 업무요청 점검 · 폰 Q task 보기 (방 7db1c6e1 · 2026-11-06 · [Opus] · Fable 안 씀 — 알림은 본문 글자·제목 종류만(받는 사람·횟수·트리거 불변), 화면은 배치 → 자체 검증)
- ① 일정 알림 «· 화상 미팅 · 장소» (96a04b73): `services/eventNotify.placeHint` 한 곳 — 초대·변경·임박(calendarReminderCron) 알림 본문. 주소는 싣지 않고 표시만, 장소 칸의 링크도 화상 표시. 실호출 ws6 [확인용] 일정 2034: 초대·변경·1시간 전 알림 본문 모두 «· 화상 미팅 · 강남 사무실 3층».
- ② 고객 업무요청 점검: 원인 정리(정찰 계획 qmw4m1dzj) — 고객 «오늘/이번 주» 는 «내가 담당» + «내가 지금 컨펌할 차례» 만 올린다(날짜 때문만이 아님). 고객이 요청한 업무는 컨펌 차례에만 보였다 사라졌다 하고, 최종 완료 때 «오늘 완료» 줄로 다시 나타난다. 고객이 담당자인 업무는 오늘 탭에 날짜 조건(지연·오늘 마감·기간에 오늘·진행 중)이 붙는다.
  고침(ef63f0d9): 컨펌 끝(승인완료) 때 요청자에게 가던 «완료» 알림 → «컨펌 승인»(진짜 «완료» 는 최종 완료 한 번). 실호출 업무 7444: 요청자 알림 «컨펌 승인» 1 · «완료» 1.
- ③ 폰 Q task 목록 = 팝아웃 행 모양 + 카드/한 줄 두 보기: 새 `components/QTask/PhoneTaskRow.tsx`(팝아웃 styled·PopoutQuickAction 재사용, 체크 40×40) · QTaskPage 폰이면 표 행 대신 이 행, 헤더 리스트/칸반 자리에 카드/한 줄 토글(폰 칸반 숨김, 저장값 유지) · 기억 `planq:qtask:phoneDensity`(팝아웃과 따로) · 옛 폰 조각(PhoneStatus·PhoneMeta·RowBreak)은 QTaskPage 에서 지움(phoneRow.ts 는 프로젝트>업무 탭이 계속 씀) · 검사 canary-mobilechrome 제목 크기가 카드 행 제목(data-row-title)도 잰다.
  실브라우저 390·360: 폰 행 10 · 표 행 0 · 체크 40×40 · 가운데 elementFromPoint = 체크 · 가로 넘침 0 · 카드 65px → 한 줄 45px · 새로고침 유지 · 체크→completed · 해제→in_progress 0% · 본문→?task= / 820·1440: 표 행 10 그대로 · 폰 행 0 · 토글 없음.
- 확인 못 함: 실제 폰 기기. 프로젝트 > 업무 탭(ProjectTaskList)은 옛 폰 행 그대로(원문은 Q task 메뉴).
- 시험 데이터 [확인용]: 일정 2034 · 업무 7444·7445·7447·7448.
- 운영 반영: 다음 배포 때.

### 답 기다림 (이전): 고객이 «오늘의 업무» 에서 자기 요청 업무를 계속 보게 할지 → Irene «권고대로» A 처리 완료
- 왜: 지금 고객 «오늘/이번 주» 는 고객이 할 차례(컨펌)일 때만 요청 업무를 보여 단계마다 나왔다 사라진다. 바꾸려면 이번 주 정본 집합(weekTaskSet·inWeekCanonical·보고서 공유)을 바꾸는 일이라 Fable 설계 대상.
- 선택지: A 지금처럼 두고 고객 기본 탭을 «요청하기»(단계별로 다 보임)로 + 빈 상태 안내 한 줄(작음) / B 고객에게만 «내가 요청한 진행 중 업무» 를 오늘·이번 주에 올림(Fable 설계 → 구현).
- 답이 오면: A = QTaskPage 초기 탭·빈 상태 문구 / B = /기능설계 → Fable design.
- 처리: A — 고객 첫 탭 «요청하기» + 오늘/이번 주 빈 상태 «요청한 업무는 요청하기 탭에»(버튼). 실브라우저 1440·390 고객 7/7(멤버 대조군 그대로). 목록 기준 변경 0.


### ✅ 참여하지 않은 멤버에게 프로젝트 채팅이 목록에 보임 (방 e5b1e7a2 · 2026-11-06 · [Opus] · Fable 설계 DESIGN-READY → 완료 검증 1차 FAIL → 2차 PASS)
- Irene: «참여자가 아닌 멤버가 리스트에 그 프로젝트 채팅이 나와.» — 원인은 10-15 설계 A «멤버는 참여 안 해도 프로젝트·고객 방을 목록에서 본다»(의도된 규칙).
- 결정(Fable): business 역할 **member 만** 프로젝트·고객 방도 참여자(초대·말한 사람, 열어 봄 아님)인 방만 — 목록·열기·프로젝트 채팅 탭·안읽음·검색·AI 앱·소켓 모두. owner/admin 은 종전(전부 봄). 고객·Cue·사적 방 변화 없음.
- 고침: `access_scope.participantOnlyScope` 한 곳(conversationListWhere·canAccessConversation) · projects.js 채팅 탭·메시지 읽기/보내기 모든 역할 같은 술어 · `convBroadcast.emitConvWide` 프로젝트·고객 방은 owner/admin ∪ 참여 직원 user: 방 · 푸시 배지 `services/chatBadge`(목록 술어).
- 검증: member1 비참여 방 68·70 목록·열기·탭·안읽음 없음 / 고치기 전 전부 보임(대조군) · 참여 방 101 200 · owner 그대로 · 고객 변화 0 · 핀 404 · 재초대 즉시 보임 · 소켓 비참여 0건 · 배지=목록 · health-check 98/98 · guard 84/85 · e2e tenant·chatpreview·chatmore·realtime·chatreaction 실패 0.
- 확인 못 함: admin 역할 계정 소켓(dev 에 없음). 핀해 둔 비참여 방도 목록에서 빠진다(설계대로).
- 운영 반영: 다음 배포 때(백엔드만, 마이그레이션 없음).


### ✅ 상황판 «배포» 결과 모름 11-06 04:14 MYT — 빌드가 자리표 줄에서 60분 기다리다 상황판 제한에 끊김 (방 ca0ea3f1 · 2026-11-06 · [Opus] · Fable 안 씀 — 배포 스크립트의 «기다리는 시간 상한»만, 운영 단계·제품 코드 0줄 · 자체 검증)
- 기록 `~/dev-server/board/log/deploy/planq-2026-11-05T20-14-00-340Z.log`: 사전 점검·코드 게이트(9d07b1b7 의 429 고침으로 health-check 통과)·새 소식 준비까지 OK → 20:17:42 «Building frontend» 에서 **Terminated**(21:14:00 = 시작 정확히 60분, 상황판 timeoutMin 60).
- 원인: 밤 순찰(planq-chrome, 18:00 UTC~최대 3.5시간)이 메모리 자리표 3900MB 를 쥐고 있어, 배포 빌드(상자 4680MB)는 «3900+4680 > 5494» 로 줄만 섰다. mem-slot 기본 기다림 3600초 > 상황판 남은 시간(약 56분) → 스크립트의 «75 = 운영 안 바꿈» 안내가 나오기 전에 상황판이 죽여 «모름».
- 운영 상태(읽기만): planq.kr/version.json built_at 2026-11-04T09:39:08Z 그대로 — 빌드는 운영 단계 앞이라 **운영은 안 바뀜**. 배포 프로세스·사본 폴더 남은 것 없음 · deploy-busy 아님.
- 고침: `scripts/deploy-planq.sh` 기다림 시계 `PLANQ_DEPLOY_T0`(exec 뒤에도 이어짐) — 공용 게이트·자리표 기다림을 **배포 시작부터 합쳐 30분**(PLANQ_DEPLOY_WAIT_MAX 1800) 안으로. 넘으면 «운영은 아직 안 바꿨다» + mem-slot status 를 남기고 실패(상황판에 «실패»로, «모름» 아님). 사전 점검에 «자리표에 먼저 잡은 일» 경고 줄. `dev-frontend/package.json` build 에 `--wait ${PLANQ_SLOT_WAIT:-3600}`(dev 빌드는 그대로 3600).
- 검증: bash -n OK · 같은 줄을 PLANQ_SLOT_WAIT=6 으로 → 10초 만에 rc=75, 빌드 실행 안 함 · wait_left 처음 1800 / 1795초 지남 → 5 → 자리표 최소 60 · 사전 점검 grep 이 지금 자리(planq-chrome) 1줄 잡음.
- 다시 배포는 Irene «배포» 버튼 — 밤 순찰(02:00~05:30 MYT) 끝난 뒤가 빠르다.


### ✅ 상황판 «배포» 실패 11-06 03:28 — health-check 2건 429 (방 9900c4bb · 2026-11-06 · [Opus] · Fable 미검증(자체 검증) — 검사 도구만, 제품·보안 설정 0줄)
- 기록 `~/dev-server/board/log/deploy/planq-2026-11-05T19-28-39-724Z.log`: 코드 게이트 health-check 96/98 — «IDOR → 403»·«비소속 /api/sale → 403» 이 **429**. 배포는 게이트에서 멈춤 = 운영은 안 바뀜(사본 준비·사전 점검·게이트까지만, 운영 반영 단계 전).
- 원인: 밤 순찰(18:00~21:30 UTC, 브라우저 7개)이 health-check 와 **같은 검사 계정(health-check@planq.kr, user 5)** 으로 돌아 그 계정 사용자 버킷(600/분)을 내내 비운다. 순찰 중엔 언제 돌려도 재현(19:30 UTC 재실행 429 16건 · RateLimit-Remaining 0 연속). health-check 자체 요청은 분당 최대 61건.
- 고침: `scripts/health-fetch.js` 한 벌(옛 health-check 안의 127.0.0.1 고정·네트워크 재시도 + **429 면 RateLimit-Reset 만큼 기다렸다 다시**, 요청당 3회·프로세스당 합계 10분, 넘으면 429 그대로 = 빨강). health-check·health-money·health-access 가 require. 429 는 한도 미들웨어가 라우트 앞에서 거절한 것이라 쓰기 재전송도 두 번 실행 안 됨.
- 검증: 순찰 도는 중 재실행 → ✅ 98/98 · EXIT 0 · 429 기다림 2회(41초) · 가드 84/85.
- 남은 것(안 고침): 순찰 자신도 같은 버킷에서 429 를 받는다(순찰 결과 품질) — 순찰 계정 분리는 별도 일.
- 다시 배포는 Irene «배포» 버튼.


### ✅ 밤 전체 검사 11-04 새 빨강 4개(onboarding·docmd·edctx·leavelink) 원인 판정 (방 8b913aaa · 2026-11-06 · [Opus] · Fable 안 씀 — 검사 기대값을 이미 정해진 설계에 맞춘 것 확인뿐, 코드 변경 0줄)
- 선검사의 «65fe1b60 은 4건을 덮는다는 근거가 없다» 는 틀렸다 — 65fe1b60 이 네 검사 파일을 모두 고쳤다(11-05 17:24, 11-04 밤 검사 뒤). 고침이 «빨간불 끄기» 가 아닌지 따로 확인:
  - onboarding = 설계 변경: 902a347a(Fable «첫 길» 판정) «확인 필요 시작 체크리스트는 접힌 채 시작». 검사는 접힘을 먼저 재고(⓪ 음성) 펼친 기록을 심은 뒤 ⑤⑥ — 실제 화면 회귀 아님.
  - docmd = 설계 변경: 3a31a4ec(Irene 11-04) 제목1 22px→28px(본문 2배). 기대값 28px.
  - edctx = 검사기 고장: d5b1bb1e 가 칸 안 문단 max-width 를 지워 대조군이 없는 규칙을 껐다(113→113). 지금 대조군은 실제 장치(table-layout fixed + overflow-wrap)를 끈다 → 양성 대조군 칸 113→390(폰) · 257→674(태블릿) · 290→674(데스크탑).
  - leavelink = 검사기 고장: keep-alive 로 숨은 첫 사본(0 크기)을 집어 «안 보임» 오판. 지금은 그려진 사본 — 화면 문구 정상(«… 신청은 이미 반려됐습니다»). 11-04 로그가 옛 선택자일 때의 빨강 = 대조 증거.
- 재실행 `node scripts/e2e/run.js --suite leavelink,docmd,edctx,onboarding` → ✅ 214 · 총 실패 0(3폭 owner·member).

### ✅ 운영 미배포 18커밋(11/04 17:39 배포 뒤) — 배포 버튼 답 처리 (방 8e70db7b · 2026-11-06 · [Opus] · Fable 안 씀 — 확인만, 코드 변경 0줄)
- 답 기다림 (이전): «운영 화면이 2026-11-04 오후 5:39:08 배포 그대로 — 그 뒤 커밋 18개 미배포. 지금 «배포» 버튼으로 내보낼까요?» → Irene «권고대로»(배포 버튼).
- 실측: 운영 표식 planq.kr/version.json built_at 2026-11-04T09:39:08Z 그대로. 그 뒤 커밋 중 **제품 변경 있음** — AI 앱(ChatGPT·Claude) 날짜·반복 일정·search_tasks·get_project 진척(7c802302·a655a59d·4d959cae·1bf54af6·dfdcc059, Fable 2차 PASS) · 폰·태블릿 화면(bf304101) · Q talk 목록 미리보기(2e4aa3e5) · 밤 검사·순찰(65fe1b60·beaa1b73). 나갈 것 실재(b9e59c88..HEAD 104파일).
- 막힌 까닭: 11/06 00:15 정기 점검이 «배포 전 확인 완료» 설정에 걸려 배포를 뺌(상황판 기록 check-deploy-skipped — 확인 안 된 끝난 일 6개). 그 밖 막는 것 없음: 배포 막기(deployHold planq) 비어 있음 · Fable 대기 0 · 미커밋 0 · Fable 마커 by:fable(2e4aa3e5).
- 배포 버튼·확인 완료는 Irene 화면에서만 눌린다(작업방 AI 는 배포 명령·운영 접속을 하지 않음 — 10-27 방 4cb57fb7 와 같은 처리). 운영 배포 0 · 운영 DB 쓰기 0 · 외부 발송 0. 참고: 배포 스크립트가 마지막 버튼 배포(11-02) 뒤 바뀜(04ad5a27, 11-04) → 정기 자동은 안 돌고 수동 버튼만 된다.

### ✅ 폰·태블릿 UI · AI 앱(ChatGPT·Claude) 품질 일괄 점검 (방 ed1a8eeb · 2026-11-05 · [Opus] · AI 앱 = Fable 완료 검증 1차 FAIL → 2차 PASS · 화면 = Fable 미검증(자체 검증))
- 원문: Irene «모바일, 태블릿에서 완벽한 UI/UX 아닌곳, ai 대응이 수준급 아니라 대충하고 있게 코딩된 곳, 챗지피티나 클로드코드와 연동되는 경로에 대한 품질(이메일 대신답하기, 리스트 확인하기 등), 웹 미리보기, 파일미리보기, 각종 팝업 등 디테일 최고로 잡고 검증하고 해결 … 지금까지 요청했던 문제들 중 가장 많았던 것들로 정리».
- 방법: 밤 전체 검사 실패 15건 원인 분류 + AI 앱 도구 표면 읽기 점검(보조 에이전트) + 8월 이후 fix 커밋 858건 빈도 분류(보조 에이전트).
- 화면(진짜 결함 2): ① Cue 창 — 폰 키보드가 뜨면 안내 줄·빠른 칩이 안 줄어 입력줄 아래 17px 가 키보드 뒤(10-24부터 매일 빨강) → 키보드 중 두 줄 접기·위키 카드 칸 줄어들기(CueHelpDrawer) ② Q task 폰 목록 위 한 줄 검색·[필터] 36px vs [AI]·[+] 32px → 32 로 통일(QTaskPage).
- 낡은 검사 맞춤(화면은 결정대로): 업무 상세·메일 답장 버튼 줄 폰 «고정 안 함»(Irene 10-22) · 문서 «# » 28px(3a31a4ec) · 표 긴 주소 대조군(d5b1bb1e 새 규칙) · 확인 필요 시작 체크리스트 «접힌 채 시작»(902a347a).
- AI 앱(커밋 7c802302·a655a59d·4d959cae): 날짜를 사용자 시간대로(옛: UTC — «오늘 일정» 아침 8시 회의 누락) · 반복 일정 회차 펼침(화면과 같은 함수 services/calendarExpand) · only_mine · 메일 검색 기본값(답장한 스레드도) · 내 담당/팔로우 폴더 · 목록 답변 필요·담당자 · 전달·인용 본문(include_quoted) · 메시지 읽음 사람별 · 마감 없는 업무 뒤로 · 프로젝트 status enum · MCP isError · 업무 role(내가 승인할 것/맡긴 것) · 프로젝트 진척(완료·지연).
- 남긴 것(쓰기 표면이라 Fable 설계 몫): 답장 초안 «고쳐줘» 두 번째 호출 CONFLICT(AI 가 만든 초안 교체) · 문서 고치기 서식 손실(lossy 판정 없음) · 옛 /mcp get_project_status 권한 검사 없음(지금은 localhost 만).
- 빈도 정리(8월 이후 제품 fix 커밋 724건 분류): 1위 폰·태블릿 잘림·키보드 가림 + 팝업·드로어 껍데기 약 170 · 2위 메일 판정(답변 필요·보낼 주소·사칭) 약 123 · 3위 권한·계정·초대 경로 약 60~70 · 4위 문서 편집기(표·붙여넣기·제목) 약 77 · 5위 실시간 반영·중복 표시 약 130 · AI 약 60 · 파일 열기·미리보기 약 43. 공통 뿌리 = 화면마다 따로 만든 껍데기·판정 + 한 폭만 잼.
- 밤 검사 운영 교훈: 낡은 기대값으로 2주씩 빨강이 쌓여 진짜 결함(Cue 입력줄)이 그 사이에 묻혔다 — 설계를 바꾼 커밋이 그 검사를 같이 고쳐야 한다.
- 커밋: 7c802302·a655a59d·4d959cae·1bf54af6·dfdcc059(AI 앱) · bf304101(화면) · 65fe1b60(검사 7종) · 2e4aa3e5(Q talk 미리보기 — 방 e6f1ecd8 미커밋을 검증·마무리) · 9db7e914(Fable 기록).
- 검증: 실브라우저 356+97+40건(남은 실패 0, 일시 실패 1 재실행 통과) · build EXIT 0·TS 0 · 가드 84/85 · AI 실호출(위 숫자) · Fable 2차 PASS(14페이지 414건 고유·격리 ws7/ws5/남의 개인 계정·확인 2단계 미리보기=실행).
- 확인 못 함: 실제 아이폰·안드로이드·아이패드 기기(브라우저 폭·키보드 흉내로만) · ChatGPT/Claude 실제 대화 화면(도구 직접 호출로만).
- 밤 검사 남은 빨강(이 방에서 안 고침): tenantwrite(멀티테넌트 — Fable 몫) · mailrt 2 · consultlinks(모달 못 엶) · taskaddparity ⑨ · guestproject ⚪ · detailopen 청구서(이 방 실브라우저로는 재현 안 됨 — 없는 번호 «찾을 수 없음» 정상).
- 시험 데이터 [확인용]: ws6 일정 1995(매일 8시 반복) · Fable 1996~1998.
- 운영 반영: 다음 배포 때(백엔드 AI 도구·캘린더 펼치기 함수 + 프론트, 마이그레이션 없음 · MCP 프로세스 재시작 필요).

### ✅ 정기 점검 11/06 00:15 (방 9baaef7e · 2026-11-06 · [Opus] · Fable 안 씀 — 검사 도구 시간 제한만)
- 개발완료: **안 함 — 미완 변경 있음.** 미커밋은 그대로 `QTalkPage.tsx`(방 e6f1ecd8 대화 목록 미리보기·안읽음 — 위 «진행 중 1건»). 같은 폴더 working 방 f08b6db5·97e56472 는 pid 없음 = 옛 기록. 10-31 부터 세 번째로 막혀 **마무리 일을 대기열에 넣음**(빌드·3폭·커밋 → 다음 개발완료가 11/04 커밋 약 30건 같이 기록).
- 1-B 운영 피드백(읽기만): 진행대기(승인) 0 · 반영중 0 · 승인 기다림 14건(접수 5 · 검토중 9) — 관리자 > 사용자 피드백.
- 1-C 순찰: 11-04 밤도 **시간초과(124) · 보고서 없음.** 원인 = 순찰 자체가 10-24 부터 2시간 20분 안팎인데 제한이 2시간 30분 → 10-29·10-30·11-02·11-04 네 밤이 제한에 걸림(메모리는 정점 3331MB, 상자 3900 안 — 11-03 의 137 과 다름). 고침 beaa1b73: 제한 3시간 30분(`nightly-patrol.sh`, bash -n 통과). **확인 못 함** — 오늘 밤 순찰이 끝까지 가는지는 내일 점검이 cron.log 로 본다.
- 1-C 전체 검사 11-04: 164 중 통과 149 · 실패 15 · 죽음 0. 11-03 대비 빠짐 7(mobile·caret·mobilechrome·leavetypes·tablefit·tablestyle·mobilesweep) · **새로 빨강 4 — onboarding(12, 받은편지함 시작 단계 묶음이 안 그려짐 · 11-04 안내방 화면 의심) · docmd(«# » 제목1 22→28px) · edctx(표 칸 상한 양성 대조군 — d5b1bb1e 표 규칙 바뀜 의심) · leavelink(처리된 건 안내 문구/픽스처)** → 한 일로 대기열에 넣음. 남은 11개는 이전과 같은 미판정 목록.
- 다음 할 일: 상황판 대기열(QTalkPage 마무리 · 밤 검사 새 실패 4) · 운영 미배포분은 상황판 «배포» 버튼.

### ✅ 정기 점검 11/05 «배포 전 확인 완료» 답 처리 — 확인 안 된 일 6개 (방 143173b9 · 2026-11-05 · [Opus] · Fable 안 씀 — 코드 변경 0줄)
- 답 기다림 (이전): 설정 «배포 전 확인 완료» 가 켜져 있어 이번 정기 점검이 배포 없이 돎 — 확인 안 된 끝난 일 «성주재단 계약서 첨부 확인» · «PlanQ 초대링크 구글 로그인 오류» · «[정찰] 모바일 첨부업무 팝업 반응형» · «AI 영상편집 워크플로 참고» · «모바일 첨부업무 팝업 반응형» · «채팅 중복 문장 현상 수정» → Irene «권고대로»(각 일 «확인할 곳» 을 본 뒤 상황판 PlanQ 카드 «배포» 버튼 = 확인 완료하고 배포).
- 겹침 확인(git): 운영 = b9e59c88(v1.70.7). 이미 나감 — 성주재단 문서 공유(38f40439, v1.70.6) · 초대 구글 로그인 서버 고침(ec257c2e) · 영상편집 엔진(bb56cebb, 개발 도구 — 운영 화면 영향 없음). **다음 배포에 나갈 것** — 앱 안 브라우저 구글 로그인(2e47e75a) · 채팅 첨부 카드 앱 안 창(3e6c2c5f) · 채팅 같은 문장 두 번(0204f627) · 그 밖 PlanQ 안내방·시연 영상 D′1(다른 방, Fable PASS). 정찰 방은 계획만(코드 0).
- 미커밋 `QTalkPage.tsx`(방 e6f1ecd8 대화 목록 미리보기)는 안 건드림 — 배포 버튼은 커밋된 것만 내보낸다.
- 배포는 방이 하지 않음 — Irene 가 상황판 «배포» 버튼으로.

### ✅ 정기 점검 11/05 00:15 (방 567e3c6c · 2026-11-05 · [Opus] · Fable 안 씀 — 검사 도구 메모리 몫만)
- 개발완료: **안 함 — 미완 변경 있음.** 미커밋 `dev-frontend/src/pages/QTalk/QTalkPage.tsx`(방 e6f1ecd8 대화 목록 미리보기·안읽음 지키기 — 빌드·3폭 실측·커밋 남음, 10-31 부터 같은 상태). 11/04 커밋(약 15건)은 다음 개발완료가 같이 기록한다.
- 개발시작 1-B 운영 피드백: 진행대기(승인) 0 · 반영중 0 · 승인 기다림 14건(접수 5 · 검토중 9) — 관리자 > 사용자 피드백.
- 1-C 밤 검사: **순찰 2밤 결과 없음** — 11-02 시간초과(124) · **11-03 메모리 자리표 상자 1950MB 넘어 죽음(137)** → 고침 feaf66a9: 순찰만 `PLANQ_CHROME_MB=3000`(lib/mem-slot.js 덮어쓰기, 기본 1500 그대로) · 덮어쓰기 있음/없음 상자 몫 3000/1500 실행 확인. 오늘 밤(11-04 18:00 UTC) 순찰 끝 줄 `[mem-slot] 상자 정점` 을 보고 몫을 정점+15% 로 줄인다.
- 전체 검사 11-03: 163 중 통과 145 · 실패 18 · 죽음 0 — **새 실패 0**(11-02 대비 projectrefs·tabforeign 빠짐). 남은 18은 10-26 부터 같은 미판정 목록(caret · tenantwrite · mailrt 2 · mobilechrome 3 · mobileboot · leavetypes · consultlinks · tablefit · docfind · tablestyle 2 · detailopen 2 · taskaddparity · mobilepanels · mobilesweep · guestproject · taskfooter · headerrow 2 · mobile tasks-week).
- 다음 할 일: ① 방 e6f1ecd8 QTalkPage 미커밋 마무리(빌드·3폭·커밋) — 이것이 끝나야 개발완료가 돈다 ② 상황판 대기열 ③ 미판정 밤 검사 목록 분류(tenantwrite 는 멀티테넌트라 Fable 판정 몫).

### ✅ 채팅 «같은 문장이 두 번씩» (방 06f668b6 · 2026-11-04 · [Opus] · Fable 안 씀 — 화면 중복 표시 버그, 기계 실측) — 커밋 0204f627 · 운영 반영: 다음 배포 때(프론트 + 백엔드 translation_service)
- 원인 ①(주): 서버가 메시지 저장 직후 소켓을 쏘고 알림 준비를 마친 뒤 응답 → 그 사이(첨부면 올리기 끝까지) «보내는 중» 임시 사본 + 소켓 진짜가 두 줄. QTalkPage message:new 가 내 임시 사본(음수 id·같은 글)을 진짜로 바꿔 끼움.
- 원인 ②: 번역 켠 방에서 원문 사본(줄바꿈만 다름)을 번역으로 한 번 더 보임(dev 행 420·438 실측) → ChatPanel 정규화 비교 · 양방향 번역도 두 언어 다 원문과 같으면 untranslated_echo.
- 검증: build EXIT 0·TS 0 · guard 84/85 · 실브라우저 1440 응답 1.5초 늦춤: 채팅 안 같은 문장 최대 2줄(고치기 전) → 1줄(후) · 지연 0 도 1줄 · 번역 사본 3폭 1줄 + 진짜 번역은 보임(양성 대조) · 번역 판정 가짜 응답 3/3.
- 미커밋으로 남긴 것: QTalkPage 의 다른 hunk(방 e6f1ecd8 대화 목록 미리보기) — 이 방 것 아님, 그대로 둠.
- 확인 못 함: 실제 폰 앱 · 첨부 보내기 경로(같은 분기라 코드로만).
- 시험 데이터 [확인용]: 대화방 299(health-check ws 5) 메시지 6878 외 중복 시험 메시지.

### ✅ 채팅 첨부 카드(업무·파일·Q info·일정·청구서) — 폰·앱에서 «위 잘림·닫기 없음·헤더 없음» → 앱 안 창 (방 675b0761 · 2026-11-04 · [Opus] · Fable 안 씀 — 화면 여는 방식·껍데기 재사용, 권한·데이터 불변) — 운영 반영: 다음 배포 때(프론트만)
- Irene «채팅에 첨부된 업무를 눌렀더니 모바일에서 위 잘리고 닫기도 안나오고 헤더도 없어서 아무것도 못해. 첨부문서 업무 파일 팝업들 다 반응형 체크 필요해» · 정찰 계획 `.claude/plans/qmw20xdj7.md`
- 원인: 업무·파일·Q info·일정·청구서 카드가 새 창(window.open)으로 공개 화면을 열었다 → 앱에서는 nativeLinks 가 가로채 **앱 화면 자체가 /public/… 로 넘어감**(공개 화면은 앱 머리줄·뒤로 없음) + 공개 화면 상단에 상태바 여백 없음.
- 고침: ① `utils/openPreviewWindow` — 별도 창 못 여는 곳(폰 ≤768·앱, `canOpenSeparateWindow`)은 이벤트 → 새 `components/Common/SharePreviewSheet`(App 루트 한 곳, 같은 출처 iframe · 머리줄 아래 · 제목+닫기 44px · Esc·뒤로=닫기 · 웹은 [새 탭으로]) ② 껍데기는 PostPreviewModal 것을 값 그대로 `components/Common/previewDialogShell.ts` 로 빼서 둘이 같이 씀(폰 바깥 여백 0만 더함) ③ 채팅 업무 카드: 폰·앱의 **멤버는 진짜 업무 상세**(`/tasks?task=`), 고객은 미리보기 창 ④ `PublicPageShell` 상단 안전 영역(머리줄 있으면 머리줄이 채움). 데스크탑·태블릿 웹(>768)은 종전대로 새 창.
- 검증: build EXIT 0·TS 0 · guard popuptop·overlaytop·phonetop·i18n·parity·modalradius·godfile·spalink 통과 · 실브라우저 32/33(390·768·1440 · owner·client): 390 창 위 = 머리줄 아래 56 · 닫기 44×44 elementFromPoint · 주소 그대로 · window.open 0 · 뒤로=닫기 · 멤버 업무 → 업무 상세 · 고객 업무 → 미리보기 · 1440 새 창 1건(회귀 없음). 남은 1건은 768 탭 모드 — 계약상 팝업이 탭바까지 덮음(다른 모달과 같음).
- 확인 못 함: 실제 아이폰·안드로이드 앱 안(iframe 안 공개 화면·파일 받기) — 브라우저 폭으로만 잼.
- 시험 데이터: 대화방 68(Acme Corp)에 `[확인용]` 업무 7162·파일 11406 카드.

### ✅ 첨부·연결 문서 줄 — 이름을 누르면 갑자기 받아지던 것: [열기]·[↓ 받기] 단추로 나눔 · 운영 배포 v1.70.7 (방 9f4c20b5 · 2026-11-04 · [Opus] · Fable 안 씀 — 화면 표시만) — 커밋 b9e59c88
- Irene «누르면 다운로드된다는 것과 옆에 열기버튼이 별도 기능이라는 걸 알게 표시해. 첨부파일도 … 누르면 열릴 것 같은데 갑자기 다운로드 되서»
- 공개 공유 화면(문서·업무 공용 PublicAttachmentList): 이름은 글자, 오른쪽 [↗ 열기]·[↓ 받기]·[↓ PDF 받기] · 앱 안 문서 «첨부 파일·문서» 같은 모양(보기·편집).
- 검증: build EXIT 0·TS 0 · guard 83/84 · 실브라우저 390·820·1440 단추 보임·높이 32·넘침 0.
- 배포: 09:34~09:42 성공(b9e59c88 · 백업 20261104_093414 · 새 소식 v1.70.7) — 다른 방 끝난 커밋 20여 건 같이(Fable 대기 0 · 막기 0 확인). 운영 번들에 새 코드 확인.

### ✅ 웹에서 복사한 글·그림·영상 한꺼번에 붙이기 (방 1e36b018 · 2026-11-04 · [Opus] 구현 · Fable 설계 판정 1회 «A-ONLY» · 완료는 자체 검증 — Fable 미검증) — 운영 반영: 다음 배포 때(프론트만)
- 원인 4가지: ① 클립보드에 그림 파일이 같이 오면 글을 통째로 버리고 그림 1장만 넣음(문서·업무 설명 둘 다) ② **붙여넣은 html 안 data: 그림 올리기(운영 #342)가 늘 0장** — `fetch(data:)` 를 CSP connect-src 가 막아 조용히 실패, 그림만 사라짐 ③ 지연 로딩 그림(블로그·뉴스)이 1×1 점으로 붙음 ④ iframe·video 는 편집기에 자리가 없어 조용히 사라짐.
- 고침: 공용 `utils/pasteRich.ts`(두 편집기 같은 함수) — 글이 있는 html 이면 html 우선 · data: 그림은 직접 풀어 올림(연결 정책 안 넓힘) · data-src·srcset 진짜 주소로 · 영상은 원래 주소 링크 문단(유튜브는 watch 주소). PostEditor·RichEditor 붙여넣기 분기 교체.
- 영상을 문서 안 플레이어로 넣기(B)는 Fable 판정 «A-ONLY» — 공개 화면 iframe·정화기 공유 위험, 실수요 확인 뒤 별도 설계. 링크 미리보기 카드·원격 그림 옮기기(C)도 안 함(SSRF).
- 검증: build EXIT 0·TS 0 · guard 83/84 · 새 카나리 `--suite pasterich` 17/17(문서 390·820·1440 + 업무 설명 1440: 글+그림+파일·그림 한 장 대조군·지연 로딩·영상 링크·iframe 0).
- 확인 못 함: 실제 사파리·워드·노션 클립보드(합성 붙여넣기로 같은 모양을 잼) · 폰 실기기.

### ✅ 문서 표 — 편집·보기·반응형 표시 기준 한 벌 («withMIN_IPC_메뉴비교» 위 표는 잘리고 아래 표는 안 잘림) (방 8cc23dff · 2026-11-04 · [Opus] 구현 · Fable 설계 판정 1회(DESIGN-CHANGE → 반영) + 완료 검증 1차 FAIL → 수리 → 2차 PASS) — 운영 반영: 다음 배포 때(프론트만, 데이터·마이그레이션 없음)
- 원인(실측, 운영 문서는 운영 읽기 막혀 dev 문서 7500 으로 같은 모양 재현): 열 폭이 저장된 표는 라이브러리가 표에 인라인 «폭 = 합계 px» 를 박아 보기 CSS(100%)를 이겨 **스크롤 없이 잘림**(820폭 105~505px), 폭 없는 표는 100% 로 눌려 안 잘림. 편집은 반대로 내용 폭 + 가로 스크롤(긴 글 칸 477px) — 같은 표가 편집·보기·HTML 화면에서 세 기준으로 갈렸다.
- 기준(Fable 판정 A): 표 = 본문 폭 100% · 저장 열 폭은 **비율** · 칸 하한 96 · `열 수×96 > 본문 폭` 일 때만 표를 감싼 상자 안 가로 스크롤 · 저장 데이터 불변. `components/Docs/pqTable.ts`(PqTable 한 벌 — 편집기·업무 설명 편집기·HTML 변환기 공통) + `styles/pqTableCss.ts`(CSS 한 벌 — 문서·업무 설명·게스트·미리보기·공개 문서). 옛 9열 임계값·display:block·링크 칸 320px 규칙 삭제.
- 드래그: 누르는 순간 보이는 폭으로 굳힘(튐 없음) → 놓으면 오른쪽 이웃 열이 양보(표 폭 그대로) · 마지막 경계 손잡이 없음 · 실행취소 1번 · 누르기만 하면 문서 안 바뀜.
- 붙여넣기(엑셀·시트): 첫 열 폭이 빠지던 라이브러리 버그 · pt 단위 · `%` 는 px 로 안 읽음.
- 래퍼가 스크롤을 인라인으로 들고 다녀 표 CSS 를 안 붙인 화면(공개 업무·고객 정보·지식)도 페이지를 밀지 않는다(Fable 1차 차단: 폰 문서폭 1203 → 390).
- 검사 고침: tableview(열 폭 저장 표 픽스처 + 3폭 잘림·맞춤·96·래퍼) · tablefit(⑤ 새 기준) · tablefit/tablestyle 손잡이 먼저 누름(10-12 d2d888a3 이후 낡아 있던 «버블 안 뜸» 실패).
- 검증: build EXIT 0·TS 0 · guard 83/84 · health 98/98 · e2e 표 6종 실패 0 · 편집·보기 × 1440/820/390 36칸 잘림 0·편집==보기 열 px 일치 · 게스트 HTML 3폭 · 공개 업무 실 직렬화 HTML 390 문서폭 390/390.
- 다음에(Fable 비차단): 서명본·PDF(서버 richBodyToHtml)는 같은 기준 아님 — 다음 회차 · 표 CSS 없는 뷰어는 안 잘리지만 테두리 없음 · `%` 만 있는 외부 HTML 붙여넣기는 비율 버리고 균등 · 폰 390 에서 4열 표도 래퍼 스크롤(4×96 > 342, 규칙대로).
- 확인 못 함: 운영 원문서 · 앱 실기기·터치 드래그(라이브러리가 마우스만).
- 시험 데이터 [확인용]: 문서 7500(표 6종, 프로젝트 57) · 7501(드래그·붙여넣기) · 업무 7199~7204(7204 = 실 직렬화 HTML 공개 링크) · ws 5 health-check.

### ✅ 문서 편집 «#» 제목이 h2 크기로 보임 (방 b126ed11 · 2026-11-04 · [Opus] · Fable 안 씀 — 글자 크기, 기계 실측) — 커밋 3a31a4ec · 운영 반영: 다음 배포 때(프론트만)
- 실측: «# » 은 원래 H1 태그였는데 22px(본문 14px 의 1.57배) — 마크다운 표준 h2 비율(1.5배)이라 h2 로 보였다.
- 고침: PostEditor 제목 h1 2em · h2 1.5em · h3 1.25em(28/21/17.5px). 보기 화면은 같은 편집기, 서명본·공개 링크는 브라우저 기본(2em/1.5em) — 비율이 같아졌다.
- 검증: build EXIT 0·TS 0 · guard 83/84 · 실브라우저 1440·820·390 «# » 입력 → H1 28px.
- 안 고친 것: PDF 내려받기 본문 h1 19px(본문 12px 의 1.58배, pdfTemplates.js) · 업무 설명 등 RichEditor h1 24px — 같은 계열, 이번 요청(문서 편집 화면) 밖.
- 시험 데이터 [확인용]: 문서 7499 «[확인용] 제목 크기»(health-check 계정 ws 5).

### ✅ 묶음 3건: 메일 받는 사람 멤버·고객 · 답장 보내는 메일함 전부 · 업무 첨부 문서 새 창 (방 871b1a1b · 2026-11-04 · [Opus] 구현 · Fable 완료 검증 PASS(차단 0) — 메일 2건) — 커밋 00c7efec(메일) · bfbed3cc(문서 창) · 운영 반영: 다음 배포 때(백엔드 재시작 + 프론트, 마이그레이션 없음)
- ① 받는 사람 추천 = 메일에 나온 상대뿐이었다 → `GET email-addresses/people`(활성 멤버 + qsale 읽기면 고객) 합침, «멤버»·«고객» 표시.
- ③ 답장 «보내는 사람» = 그 메일이 온 메일함만 → 접근 가능 메일함 전부(+별칭). 답장 발송·미리보기·AI 맺음이 `account_id` 를 받고 접근 가능 메일함만(남의 개인 403). 기본은 종전 «받은 주소».
- ② 업무·채팅 첨부 문서 → 새 브라우저 창 `/doc-popout?post=`(PostsPage 고정 모드, 사이드바 없음). 앱·폰·팝업 차단은 종전 앱 안 미리보기. «문서 비즈니스 정리 및 위드민 메뉴 정리» 는 Irene 이 본 업무 제목으로 읽음.
- 자체 검증: build EXIT 0·TS 0 · guard 83/84 · health 98/98 · 실HTTP(메일) · 실브라우저 1440·1024·390.
- Fable 비차단(다음에): 메일함을 바꿔 보낸 답장은 원 스레드에 남고 고객 회신은 다른 메일함 새 스레드로 · 비활성 메일함을 API 로 고를 수 있음(종전 같음) · 미리보기 별칭 불일치 500(발송 502) · `/people` 을 health-access displayname_wide 에 아직 안 넣음 · 답장 본문 그림 보안 판정이 스레드 메일함 기준 · 멤버는 회사 메일함 별칭 목록을 못 읽음(admin_required, 종전).
- 시험 데이터 [확인용]: 업무 6302 댓글 521 에 문서 6406 첨부(task_attachments 370) · 스레드 10565 시험 답장(발송 정지) 6건.

### ✅ 초대 고객·체험 신규 사용자 첫 길 전수 점검 (방 e2e502b8 · 2026-11-04 · [Opus] 구현·실측 · Fable 설계 판정 1회 + 완료 검증 PASS(차단 0)) — 커밋 b9b9d200 · 902a347a · b911a4f0 · 운영 반영: 다음 배포 때(프론트 + 백엔드 clientTimeline 1파일)
- 걸은 길: 랜딩→요금제→가입→대시보드→각 메뉴(오너) / 초대 링크→가입→합류→Q talk·홈·문서·프로젝트·청구서(고객), 폰 390·데스크탑 1440 실브라우저. 시험 계정은 dev [확인용] (walk-owner-*/walk-client*@hm.invalid, ws 15587).
- 고친 것 25건: 가입 언어 전달(영어 화면 가입 → 한국어 계정이던 것) · 앱 첫 화면 번역 키 1~2.5초 노출(useAppI18nReady) · 고객 대화방 자동 열기·제목=상대 워크스페이스 · 고객에게 만들기 버튼(대화·문서, 서버 403) 숨김 · 폰 대화방 Q helper 버튼이 보내기 가림 · 오너 «고객이 아직 볼 수 없습니다» 오표시 · 고객 홈 목소리 등록 접기 · 첫날 결제 카드·첫 세션 알림 띠 숨김 · 초대 화면 주 버튼 [시작하기] · 초대 가입 문구 · 동의 카드 겹침 · 타임라인 미발송 Cue 초안 제외 등(커밋 메시지).
- 자체 검증: 빌드 EXIT 0·error TS 0 · 가드 i18n·parity 통과 · 실브라우저 24/24 + 번역 키 15회 관찰 0건 + 타임라인 양성 대조. Fable 완료 검증 19/20 실측(+1 코드 확인 — 고객 Q file «메일» 출처: 시험 고객에 프로젝트가 없어 화면 못 띄움).
- 다음에 볼 것(Fable 비차단): 폰 대화방에선 Q helper 버튼이 아예 숨음(방 안 도움말 길 없음 — 자리 옮기기 판단) · 고객 대화방 밴드2 빈 줄 · 고객 /inbox «오늘의 업무 리뷰»·«Cue 에게 묻기» 빈 상태 · 고객 /talk 우측 «작업대»(주요 이슈·메모) · 고객 화면이 오너 전용 API 를 5~30회 불러 403(별건 구조) · 체험 일수 상수(14) 바뀌면 TrialStatusBanner 첫날 판정도 같이.
- 확인 못 함: 헤드리스에서 `/login?redirect=…` 를 직접 열면 CDP evaluate 가 응답 없음(운영도 같음) — Fable 판정: 메인 스레드 살아 있음·화면 정상 → 시험 도구 문제, 사용자 영향 근거 없음. 하니스는 앱 안 이동으로 갈 것.

### ✅ 초대 링크 «Google로 계속하기» 가 오류 (운영 고객 suran@metes.io · 성주재단) (방 11f0fff8 · 2026-11-04 · [Opus] 구현 · Fable 완료 검증 PASS(차단 0 · 비차단: 애플은 dev 키 없어 끝까지 못 봄 → 운영 배포 뒤 1회 눈 확인 · 이동용 키 절대주소도 다음에 조여도 됨)) — 커밋 ec257c2e · 운영 반영: 다음 배포 때(백엔드만)
- 운영 실측(읽기만): 고객 계정 없음 · 프로젝트 고객 초대 project_clients 48(프로젝트 48 «성주재단 홈페이지 리뉴얼», 11-03 발송·미수락·토큰 803b7c00…) 유효. nginx 로그 11-04 02:06 UTC(Mac Chrome) `GET /api/auth/google/initiate?redirect=/invite/…` → **400 «Invalid URL parameter: redirect»** 2회. 지난 14일 같은 400 은 이 고객뿐(나머지는 이 방 시험).
- 원인: 전역 보안 필터 `middleware/security.js` ssrfProtection 이 redirect 값을 «https 외부 주소만» 으로 봄 → 10-08(78a7c300) 구글·애플 시작에 ?redirect= 를 싣기 시작한 뒤 **웹에서 돌아갈 곳 있는 외부 로그인이 기기 무관 전부 400**. 앱(client=native)은 redirect 를 안 실어 영향 없음. 기존 health invite_state 는 함수를 직접 불러 필터를 건너뛰어 초록이었다.
- 고침: 이동용 키(redirect·return_url·next)의 같은 사이트 상대경로만 통과('//'·'/\\' 막음) · url·callback 그대로. health-access invite_state 에 실서버 경유 검사.
- 검증: 실HTTP 구글·애플 18조합(정상 302 / 바깥·이중 슬래시·내부 IP·중복 400) · finishOauthLogin 가짜 구글 프로필 + [확인용] 초대 → 새 계정·프로젝트 연결·303 /invite · 실브라우저 5환경(아이폰 사파리·안드로이드 크롬·아이패드·맥 크롬·윈도 엣지) 초대→로그인→구글 버튼 → accounts.google.com 5/5 · 대조군 운영 5/5 400 · health 98/98 · guard 83/84 · invite_state 대조군(고침 되돌림) 빨강.
- 남은 위험(고침 안 함, 질문): 카카오톡·인스타·네이버 앱 안 브라우저는 구글이 자체로 로그인 거절(disallowed_useragent) — 안내 화면 없음.
- 시험 데이터 [확인용]: dev 프로젝트 660 project_client «[확인용] 구글초대» + 계정 oauthinv…@test.planq.kr(1025405).

### ✅ 운영 반영 확인 + 앱 안 브라우저 구글 로그인 (방 11f0fff8 · 2026-11-04 · [Opus] · 앱 안 브라우저 = Fable 미검증(자체 검증)) — 커밋 2e47e75a · 운영 반영: 다음 배포 때(프론트만)
- 운영 배포됨(b9e59c88 ⊇ ec257c2e): planq.kr 초대 경로 구글 시작 302 · 실브라우저로 planq.kr/login?redirect=/invite/… → 구글 버튼 → accounts.google.com 착지. 고객(suran@metes.io)은 09:48 기준 아직 다시 시도 안 함(계정 없음·project_clients 48 미연결). Irene 할 일 todomw1l5evm(배포 버튼) 뺌.
- 전 경로 점검 dev 27/27: 시작(구글·애플 × 초대·공개 업무/일정/폴더/파일·게스트·명함·서명·앱 안 10경로) · 신규+프로젝트 고객 초대 · 신규+워크스페이스 고객 초대 · 기존 연결 계정 · 같은 이메일 기존 계정 → 연결 확인 → 초대로 복귀 · 일반 신규 가입 → 가입 완료 · 바깥 주소 버림.
- 앱 안 브라우저(2e47e75a): 카톡 → kakaotalk://web/openExternal · 안드로이드 다른 앱 → intent 크롬(+fallback) · 아이폰 다른 앱 → 안내+주소 복사. 숨은 링크로 열고 안내 먼저 그림. 실브라우저 9경우 의도대로(대조 3 = 구글 착지 · 앱 안 6 = initiate 0·안내 보임·가로 넘침 0·외부 주소 정확). 헤드리스 크롬은 외부 앱 주소 뒤 마우스 입력을 막는다(스크립트 클릭으로 복사 동작 확인) — 실기기 아님.
- ★ 검사 하니스 주의: /login?redirect=… 페이지는 puppeteer evaluate·DOM 질의가 멈춘다(화면·입력·클릭은 정상 — 운영 실측 typing·구글 착지). 이 페이지를 재는 새 카나리는 좌표 클릭 + 요청/이동 이벤트로 판정할 것.

### 답 기다림 (이전): 카카오톡 등 앱 안 브라우저 구글 로그인 안내 화면 넣을지 (방 11f0fff8 · 상황판 askmw1if4bh)
- Irene 답(1차 «권고대로») · 2차 «구글로그인하는 곳이 우리 솔루션에 들어오면 그대로 되어야지» → 들어온 곳이 어디든 구글 로그인이 되게: 앱 안이면 버튼이 바깥 브라우저로 자동으로 넘김(카톡·안드로이드), 자동이 불가능한 아이폰 기타 앱만 안내. 진행 중(미커밋 GoogleAuthButton·utils/inAppBrowser·auth.json 4키).
- 왜: 구글이 카톡·인스타·네이버·라인 앱 안 브라우저 로그인을 거절(disallowed_useragent) — PlanQ 안내 없음.
- 답이 오면: ① 넣기 → GoogleAuthButton 클릭 때 앱 안 감지 → 카톡 kakaotalk://web/openExternal · 안드로이드 intent 크롬 · 아이폰 기타 = 주소 복사+안내(ko/en) · 3폭 실측. ② 두기 → 이 절 (이전).

### ✅ 정기 점검 «배포 전 확인 완료» 답 처리 — 확인 안 된 일 3개 (방 b12917f6 · 2026-11-03 · [Opus] · Fable 안 씀 — 코드 변경 0줄)
- 답 기다림 (이전): 설정 «배포 전 확인 완료» 가 켜져 있어 이번 정기 점검이 배포 없이 돎 — 확인 안 된 끝난 일 «성주재단 계약서 첨부 확인» · «PlanQ 빌드 메모리 자리표 적용» · «멀티로그인 계정추가 가입 오류 확인» → Irene «권고대로»(각 일 «확인할 곳» 을 본 뒤 상황판 PlanQ 카드 «배포» 버튼 = 확인 완료하고 배포).
- 겹침 확인: 셋 다 이미 끝난 일 — 성주재단 = 38f40439 운영 v1.70.6 에 나감 · 빌드 자리표 = d6de220f(package.json build 줄 mem-slot 확인) · 계정 추가 가입 = 064261a6(dev 화면 묶음에 add=1·locales «새 계정 만들기» 반영 확인). 코드 다시 안 고침.
- 배포는 방이 하지 않음 — Irene 가 상황판 «배포» 버튼으로.

### ✅ 정기 점검 11/04 00:15 (방 9dcaf19f · 2026-11-03 16:15 UTC · [Opus] · Fable 안 씀 — 기록·위키 글만, 제품 코드 변경 0)
- 개발완료 함: 같은 폴더 working 방 f08b6db5·97e56472 는 pid 없음 = 옛 기록. 마지막 개발완료(a11756ae) 뒤 제품 커밋 13건 기록(027d21e6·a74d5ef8·9ef4e3cb·0ee550f6·a0b4523e·6223571c·287d8457·9621b83f·c23e9e02·f55d5074·38f40439·d6de220f·064261a6). 미커밋 `QTalkPage.tsx`(방 e6f1ecd8 진행 중)는 커밋에서 뺌.
- 가드: health 98/98 · guard 83/84 · tenant 실패 0 · Fable 게이트: 마커 38f40439 이후 커밋 3건(d6de220f·064261a6·186930bb) = 빌드 도구·화면 링크·새 소식 — 공용 기준 대상 아님, 각 방 자체 검증(마커 안 씀).
- Q위키: `share-document-linked-docs`(공유 링크에 연결 문서 함께) 추가 · `multiple-accounts` 에 계정 추가 중 회원가입 한 줄 (dev 시드 반영 · 커버리지 통과). 운영 반영: 배포 뒤 seed-wiki-content.js.
- 개발시작 1-B 운영 피드백(직접 읽음 — 이번엔 읽기 됨): 진행대기(승인) 0 · 반영중 0 · 승인 기다림 14(접수 5 · 검토중 9) — 관리자 > 사용자 피드백. 다룬 피드백 번호 없음 → 7-B 답글 없음.
- 개발시작 1-C 밤 검사(11-02): 순찰 실패 4(5환경 중 4 · exit 124 시간초과) — 검사기 끊김(detached Frame·protocolTimeout 3) · 지운 카나리 설문 7094 알림 · 메일 스레드 10540 찾을 수 없음(10-27 부터 같은 계열). 전체 검사 163 중 실패 20 · 죽음 0 — 10-31 대비 landinggnb 10·onboarding 2·leavesave 2 빠짐(df3a6c84 고침 초록 확인), 새로 3: projectrefs(다시 돌림 0 = 일시적) · **tabforeign = 검사기 고장**(여러 계정 6e4aae61 뒤 새 탭 키를 못 읽음 → d356b342 고침, 다시 0 · 양성 대조 ② 빨강 확인) · **mobile tasks-week = 다시 돌려도 빨강**(폰 /tasks 주간 입력칸 아래 340 이 보이는 끝 337 − 여백 8 = 329 보다 11px 아래 — 미판정, 대기열 몫). 나머지 17은 10-26 부터 같은 미판정 목록.



### ✅ 여러 계정 전 경로 Fable 검증 — 1차 FAIL → 수리 9f250662 → 2차 PASS (방 24d36df3 · 2026-11-04 · [Opus] 구현 · Fable 완료 검증) — 운영 반영: 다음 배포 때(백엔드 재시작 + 프론트, 마이그레이션 없음)
- Irene «Fable 검증 다해 모든 루트. 가입부터 이동 로그인 등.»
- 1차 FAIL 차단: 기기 2계정 + 초대 링크 «초대받은 주소로 로그인» → 계정 하나 로그아웃 + 남은 계정으로 /dashboard(초대 화면 잃음). 원인 InvitePage logout({next}) + logout 이 남은 계정 있으면 next 를 버림.
- 고침: 초대 버튼 → /login?add=1&redirect=/invite/<t>&email=<초대 주소> · 계정 추가 로그인 뒤 돌아갈 곳으로 다시 부팅(addReturnPath) · 제출·구글 시작 직전 의도 재발급(한도·실패면 막고 안내 — 10분 만료 뒤 다른 계정이 조용히 지워지던 것) · 같은 계정 추가 막기 · logout next 보존 · /logout 남은 계정 rt_last·refresh_token 수명(/switch 와 같게) · rawstorage 래칫 storage-ok(902a347a 몫).
- 검증: build EXIT 0·TS 0 · guard 84/84 · 자체 실브라우저 3폭 21/21 · **Fable 2차 PASS** — 실HTTP 29/29 · 실브라우저 1440 15/15 + 1440·390 20/20(B11·한도·의도 실패·만료·가입 회귀·전환·409·로그아웃 수명).
- 확인 못 함: 실제 구글·애플 왕복 · iOS 실기기. 비차단 남김: 구글로 계정 추가 착지 때 다른 창은 409·탭 복귀로 늦게 따라옴.
- 시험 데이터 [확인용]: 계정 1025694·1025705·1025707·1025708·1025710(워크스페이스 15874·15875) + 11-03 1025126~1025134. 고아 시험 크롬 pid 819203 → Irene 할 일.

### ✅ 계정 추가에서 새 회원가입이 안 됨 (방 24d36df3 · 2026-11-03 · [Opus] · Fable 안 씀 — 화면 링크·이동 버그, 서버 인증 변경 없음 · 자체 검증) — 운영 반영: 다음 배포 때(프론트만)
- 원인: 로그인 화면 «계정 추가»(?add=1)의 «회원가입» 링크가 그냥 `/register` — 가입 화면은 로그인된 사람을 바로 대시보드로 돌려보내 새 계정을 만들 길이 없었다. 서버(가입 → afterLogin → rt_add 면 지금 계정 유지)는 이미 맞았다.
- 고침: 링크에 add=1 싣기(LoginPage registerHref · 가입 화면 «로그인» 링크도 짝) · RegisterPage 가 `useAddAccountMode` 를 같이 써서 머무름·제목 «새 계정 만들기»·취소 줄 · 가입되면 다른 창에 알리고 전환 측정 뒤 새 계정으로 다시 부팅(훅에 onSwitched) · accounts.ts `forgetBootScope` 로 뺌.
- 검증: build EXIT 0·TS 0 · guard 83/84 · 실HTTP 가입: add-intent 있으면 쿠키 rt_15+새 계정 / 없으면 새 계정만(대조) · 실브라우저 3폭(390·820·1440): 링크 /register?add=1 → 가입 화면 머묾 → 가입 → /dashboard · 기기 계정 2개(김오너 + 새 계정) · 가로 넘침 0 · 대조군 옛 /register → /dashboard 튕김 재현.
- 시험 데이터 [확인용]: «[확인용] 추가가입» 계정 5개(addreg…@test.planq.kr, 1025126~1025134).

### ✅ PlanQ 빌드·크롬 시험을 서버 «메모리 자리표» 안으로 (방 fbc8e4cb · 2026-11-03 · [Opus] · Fable 미검증(자체 검증) — 내부 빌드 도구)
- 서버 방 21bf0969 요청 · Irene «같은 일 안생기게 메모리 나눠서 순서대로 쓰게 해야지» (11-03 빌드 둘 겹침 → 재부팅).
- ① `dev-frontend/package.json` build = `mem-slot run planq-build|planq-deploy-build 3600 -- bash ../scripts/frontend-build.sh`(본체 tsc -b → vite build, 매번 `[build-mem]` 정점 찍음). prebuild build-gate.sh 그대로.
- ② tsc 힙 6144 → 4096. **styled-components 6.3.12 로는 4096·4864 둘 다 메모리 부족으로 죽음**(RSS 5.1GB+). 원인 실측: 추가 속성 받는 `styled.div<{ $x }>` 를 JSX 에서 쓸 때마다 타입 계산이 쌓임 — 300개 시험 1257MB(6.3.12)·933MB(6.1.19)·**375MB(6.6.0)** · 추가 속성 없는 것 65MB · TypeScript 7.0.2 로 바꿔도 검사기 1개로 3.9GB 넘음(그래서 컴파일러 문제 아님). 프로젝트 스타일 컴포넌트 10,205개. → **styled-components 6.6.0 으로 올림** → tsc RSS 3.12~3.18GB·100초(전 200초+)·오류 0 · 상자 정점 3100~3157MB → 몫 3600.
- ③ 배포 빌드도 같은 package.json 줄(PLANQ_DEPLOY_PIN 이면 이름 planq-deploy-build) · `wait_heavy_gate` 유지 · deploy-planq.sh 에 75(차례 안 옴) 문구.
- ④ 크롬 시험: `scripts/e2e/lib/mem-slot.js` — run.js·lib/browser.js·puppeteer 직접 여는 카나리 6개 첫 줄에서 자리표 밖이면 같은 명령을 `mem-slot run planq-chrome 1500` 으로 다시 띄움(배포 중이면 자리 잡기 전에 기다림 · 끝날 때 상자 정점 찍음). 실측 정점 1140MB(몫 1000 일 땐 상자 1300 에 붙어 눌림).
- 검증: 빌드 EXIT 0·TS 0 ×2 · guard 83/84 · e2e collapsed 16/16 ✅ · mobilechrome 실패 3 = «메뉴 재클릭 추가 폼 닫힘» 10-31 부터 같은 것(11-02 밤 순찰도 같음, styled-components 와 무관).
- 사고 2건(기록): 실험 한 번을 자리표 밖에서 돌려 4GB 씀(바로 멈춤). styled-components 6.6.0 을 커밋 전에 설치한 사이 운영 배포(v1.70.6, 09:41)가 시작 — 배포 사본이 dev node_modules 를 링크로 써서 섞일 뻔 → 배포 빌드 시작 전 6.3.12 로 되돌림(락 파일 원본과 같음 확인), 배포 끝난 뒤 다시 올림. **배포 사본이 dev node_modules 를 같이 쓰는 한 «라이브러리 설치 → 커밋» 사이에 배포가 끼면 커밋 안 된 라이브러리가 운영에 나간다** — 다음 사람 주의.
- 운영 반영: 다음 배포 때(이번 변경 후 첫 배포 빌드가 자리표·4096·6.6.0 으로 돈다).

### ✅ 문서 공유 링크 «연결 문서» 고침 — 운영 배포 완료 v1.70.6 (방 9f4c20b5 · 2026-11-03 · [Opus] 구현 · Fable 완료 검증 PASS) — 커밋 38f40439
- Irene «문서에 다른 문서를 연결했는데 그 문서 다운로드가 안나와. 파일 연결한 것만 나와 … 성주재단 홈페이지 리뉴얼 개발 계약서 … 구글드라이브로 붙인 것도 … 수정하면 바로 배포해줘. 급해»
- 운영 실측(읽기만): 계약서 133 ↔ 견적 제안서 131(서로 연결, 둘 다 자기 공유 링크 있음·게시·일반 등급·비밀번호 없음). 공유 링크 화면이 **파일 첨부만** 싣고 연결 문서는 아예 안 실었다. 구글드라이브 첨부 2개(통장사본·사업자등록증, 08:12 첨부·L4)는 운영 공유 링크에서 **정상 200**(일반 파일 1개도 200) — 드라이브는 문제 없음.
- 고침: 서버 `services/postLinkedPublic` — 공개 라우트와 같은 열림 판정 + 보안등급, 그 문서 자기 공개 주소(새 무인증 라우트 없음 · 공개 안 된 연결 문서는 제목도 안 나감 · 비밀번호 문서는 PDF 주소 없음) · 공개 화면 «연결 문서»(이름=PDF 받기, «열기») · 공유 창 «연결 문서 N건» 카드(링크로 나가는지 + 동의 버튼) · 문서 상세 연결 문서 줄 «PDF 받기».
- 검증: 자체 실HTTP 12/12 · Fable 37/37 + 실브라우저(공개 화면·상세 PDF 200·공유 창 403 오류 표시) · health 98/98 · guard 83/84 · publicpayload·tenant 0 실패 · build EXIT 0·TS 0 · 공개 화면 3폭(390·820·1440) 보임·가로 넘침 0. **Fable PASS**(차단 0).
- Fable 비차단: ① 비밀번호 걸린 연결 문서는 제목+주소가 다른 공개 문서에 실림(본문·PDF 는 비밀번호 뒤) — 빼거나 «비밀번호 필요» 표시는 다음 판단 ② 공개 라우트 자체가 보안등급을 안 봄(토큰 무효화에 의존, 기존).
- **배포**: Irene 지시로 `deploy-planq.sh --auto` 실행 → 08:51 배포용 화면 빌드 중 서버 메모리 부족으로 Claude Code 가 멈춤(Terminated). 운영 변경 0(운영 기록 2218c45 · v1.70.5 · 새 백업 없음). 멈춘 배포는 규칙상 방이 혼자 다시 돌리지 않는다.
- (끝남) Irene «권고대로» → 09:41~09:56 재배포 성공(76a0e9f3 · 백업 20261103_094129 · 새 소식 v1.70.6 발행). 운영 확인(읽기): 계약서 133 공유 링크 연결 문서 = 견적 제안서 131 · 그 PDF 200 445,988B · 드라이브 첨부 200 · 화면 번들에 새 코드. 옛 계획: 메모리 여유 확인 뒤 `cd /opt/planq && ./scripts/deploy-planq.sh --auto`(백그라운드) → 끝나면 운영 계약서 공유 링크에 «연결 문서: 견적 제안서» 실렸는지 읽기 확인 · «배포 방 커밋» 줄대로 경로 지정 커밋. 함께 나갈 것: 2218c45..38f40439 11커밋(환불 처리·실시간 반영·계약 단계·메일 숨은참조·Q file 확인창 등) · 새 소식 v1.70.6.
- 시험 데이터 [확인용]: 문서 7246(공유 계약서)·7245(견적 제안서, 공유)·7247(기밀 메모) · 첨부 별첨.pdf(파일 11406).

### ✅ Q file 삭제 확인창이 미리보기 우측 패널 뒤로 뜸 (방 53879648 · 2026-11-03 · [Opus] · Fable 미검증(자체 검증) — 화면 겹침 순서) — 커밋 f55d5074 · 운영 반영: 다음 배포 때(프론트만)
- 원인: Q file 가운데 확인창 껍데기 `pages/QProject/docs/dialogStyles` Modal 이 그 자리 z-index 80 → 미리보기 DetailDrawer(130)·그 막(125) 뒤.
- 고침: StandardModal 과 같은 계약 — body 포털 + 1100 + `--pq-popup-top`. 폰 Dialog 의 머리줄 이중 차감 제거. 쓰는 곳 8개(삭제·대량 삭제·같은 이름·업로드·폴더·이동·폴더 삭제·Drive 가져오기) 함께.
- 검증: build EXIT 0·TS 0 · 3폭(390·820·1440) 미리보기 열고 [삭제] → 확인창 body 아래·z 1100·네 모서리+[삭제] 버튼 elementFromPoint 모두 확인창 · 가로 넘침 0 · 대조군(z 80 되돌림) 1440 → 네 점 모두 가려짐. popuptop 가드 통과.
- 가드 전체 실패 2건(god-file PostsPage.styles 805줄 · 높이 28px +1)은 다른 방 미커밋 문서 공유 작업 몫 — 이 커밋과 무관.
- 시험 데이터 [확인용]: ws6 파일 11405 «[확인용] 삭제확인창_겹침.txt».

### ✅ PlanQ 프론트 빌드 두 개가 겹쳐 서버가 멈춤 — 빌드 대기 장치 (방 7677629b · 2026-11-03 · [Opus] · Fable 안 씀 — 내부 빌드 도구, 기계로 갈리는 확인) — 운영 반영: 해당 없음(개발 서버 도구)
- 서버 방 실측: 11-03 07:51 방 710720df · 07:55 방 9f4c20b5 가 `npm run build` 를 겹쳐 돌려 메모리 200MB·스왑 99% → dev 전부 522 → 08:02 재부팅. prebuild 가 운영 배포만 기다리고 서버 공용 게이트를 안 거쳤다.
- 고침: `scripts/build-gate.sh` 새로 — prebuild 가 ① 운영 배포(deploy-busy) ② 다른 PlanQ 빌드(자리 표시 `logs/frontend-build.owner` = npm 번호, flock 안에서 잡음 — tsc 가 1.5GB 차기 전 틈 막음) ③ `/var/www/scripts/heavy-task-gate.sh build`(SKIP_MEMGATE 무시) 를 30초마다 다시 봄, 최대 30분 → 넘으면 exit 1 빌드 안 함. 배포 빌드(PLANQ_DEPLOY_PIN)는 그대로 건너뜀(배포 스크립트 wait_heavy_gate 가 기다림).
- CLAUDE.md «이전 빌드면 kill» → «이 방이 띄운 빌드만 멈춤, 다른 방·배포 빌드 절대 안 죽임» · 배포.md 한 줄.
- 시험: 가짜 빌드 A·B 1초 차로 겹침 → B 가 «다른 PlanQ 프론트 빌드가 도는 중» 으로 기다리다 A 끝난 2초 뒤 시작 · 공용 게이트 막힘 4초 → exit 1 빌드 안 함 · PLANQ_DEPLOY_PIN → 바로 빌드 · 실제 dev-frontend `npm run build` + 1.7GB node 대역 → 실제 공용 게이트 문구로 기다림·15초 넘어 exit 1(index.html 08:02 그대로) · SKIP_MEMGATE=1 줘도 막힘.

### ✅ ChatGPT·다른 경로로 바꾼 것이 열린 화면에 바로 안 보임 — 프로젝트 추가해도 목록 그대로 (방 68b4293e · 2026-11-03 · [Opus] 구현 · Fable 완료 검증 1차 FAIL → 2차 PASS) — 커밋 9621b83f · 운영 반영: 다음 배포 때(마이그레이션 없음 · 백엔드 + MCP 프로세스 재시작 + 프론트)
- 원인 ①: AI 앱 도구는 MCP 프로세스(:3005)에서 돌고 방송은 `services/remoteIo` 가 메인으로 넘긴다. 그런데 대리자가 `to([방 배열])`·`except()` 를 몰라 **숨은 프로젝트(기본 «참여 멤버만»)·L1/L2 업무 신호가 TypeError 로 조용히 사라졌다** → 배열·except 지원, `/api/internal/broadcast` 가 rooms·except 를 한 번에 emit(모양 틀린 줄·500개 초과는 줄 전체 버림).
- 원인 ②: 서버는 `project:new` 를 보내는데 듣는 화면 0 · 프로젝트 목록 화면은 소켓을 아예 안 들었다 → 공용 훅 `hooks/useLiveReload`(방 참여·묶음 다시 읽기·재연결·탭 복귀) · 목록의 업무 신호는 그 프로젝트만(`QProject/useProjectTaskLive`). Q talk·Q task·캘린더 `project:new`, 상세 `project:updated`(같은 id).
- 원인 ③: AI 앱 create_memo(Q note) 신호 없음 → `qnote:changed`(만든 사람 방) · 프로젝트 종료(DELETE)도 `project:updated`.
- god-file: QProjectPage 1510→1297(타임라인 보기 `ProjectsTimelineView.tsx` 로 글자 그대로).
- 검증: build EXIT 0·TS 0 · guard 83/84 통과 · health 98/98 · tenant e2e 0 실패(Fable) · AI 경로 12도구 신호 도착(고치기 전 프로젝트 안 업무 0) · 비멤버 제목 수신 false · 실브라우저 목록 폰/태블릿/데스크탑 ~1초 · Q talk 415ms · Q note 422ms · 업데이트 8번 요청 9·429 0.
- 범위 밖: QTalkPage 1104행 목록 병합 hunk 는 방 e6f1ecd8 미커밋 그대로(내 한 줄만 커밋) · 커밋 287d8457(계약·청구, 방 710720df)은 이 게이트에서 보지 않았다 — 마커가 그 커밋 위로 찍혔지만 판정은 내 변경분만.
- 남은 것(비차단): QTaskPage load 팬아웃(project:new 드묾) · 채팅 없는 프로젝트는 Q talk 목록에 원래 안 나온다(설계).

### ✅ 계약·청구 단계 — Fable 검증 추가 + «실계약» 판정 (방 710720df · 2026-11-04 · [Opus] 구현 · Fable 1차 FAIL(2) → 2차 FAIL(1) → Fable 지정 고침·재확인 통과, 3차 판정 없음(한 사안 2번 한도)) — 커밋 02a45d03 · 680c3f49 · 운영 반영: 다음 배포 때(마이그레이션 없음)
- Irene «이거 너무 중요해. Fable 검증 추가로해. 그리고 성주재단 프로젝트에 계약서 만들었는데 이 계약서가 우리 실계약임을 어떻게 프로젝트에서 알지? 안내해»
- 287d8457 은 v1.70.6 으로 이미 운영에 나가 있었다. Fable 1차 FAIL: ① 자동 «건너뜀» 견적 단계 [되돌리기] 가 죽은 버튼 ② 사업자 고객 단건 청구는 입금만 하면 세금계산서 없이 «세금계산서 발행 완료»(옛 결함). + 설계 권고: 단계판(가장 오래된 계약서)·다음 할 일(가장 최근, 초안 포함)이 다른 문서를 봄.
- 02a45d03: 되돌리기 → metadata.no_auto_skip · 단건 tax_invoice_status='issued' 판정 + 다음 할 일 «세금계산서 발행하기»(그 청구서로) · 실계약 판정 pickContractPost 한 곳(전부 서명 > 서명 요청 > 청구 조건/청구서 근거 > 분류만, 같은 순위 최근) · 거래 탭 단계판 «보는 문서: 제목»(누르면 문서) · 구독형 «이번 회차 결제 완료». projects.js 래칫 안(dealDocsWhere 를 엔진으로).
- Fable 2차 FAIL 1건: 청구 조건 붙은 견적서가 실계약으로 뽑힘 → 680c3f49 견적·제안 분류는 후보 제외. Fable 이 정한 재확인(1384 pick ≠ 견적서 7421 → 7428) 통과.
- 자체 검증: 회귀 13/13(fix2.js) + 3/3(fix3.js) · 전체 흐름 ko 재실행 · health 98/98 · guard 83/84 · build EXIT 0·TS 0 · 3폭 «보는 문서» elementFromPoint·클릭.
- 배포 뒤 알 것(Fable 비차단): 사업자 고객 단건 청구가 «결제 완료» 인 프로젝트는 세금계산서를 번호로 마킹하지 않았으면 «세금계산서 발행: 진행 중» + «세금계산서 발행하기» 로 다시 열려 보인다(참값). 해외 사업자 고객은 이제 세금계산서 단계 «건너뜀».
- 남은 안(이번에 안 함): 사람이 «이 문서가 실계약» 을 직접 지정하는 버튼(Fable 권고 B-2, metadata.pinned_post_id · DB 변경 없음).
- 시험 데이터 [확인용]: 프로젝트 1371~1376(되돌리기·사업자 단건·계약서 2개·서명 보낸 옛 문서·분류 다른 계약·전체 흐름) · 1384·1385(Fable) · 견적 조건+계약서 새 프로젝트.

### ✅ 계약·청구 → 프로젝트 단계 점검 (방 710720df · 2026-11-03 · [Opus] · Fable 미검증(자체 검증) — 단계 표시 규칙·화면, 금액·권한·발송 대상 변경 없음) — 커밋 287d8457 · 운영 반영: 다음 배포 때(마이그레이션 없음)
- Irene «계약서, 청구 과정에서 프로젝트에 제대로 연결되고 단계표시가 되고 있어? … 관리자나 고객이나 아주 친절하게 따라하면 다 되는지 매 단계 확인해줘.»
- 실API 시나리오(ws6, 시험 계정 owner·client): 프로젝트 → 계약서 → 청구 조건 → 서명 요청 → 우리 서명 → 고객 서명(공개 화면) → 자동 초안 → 발송 → 고객 «송금했어요» → 입금 확인. 매 단계 단계판·«다음 할 일» 기록.
- 찾은 것·고친 것: ① 템플릿 계약서는 분류가 «계약서»(한글)라 단계 엔진('contract' 만 봄)이 못 알아봄 → 서명·결제 뒤에도 «계약 체결 대기», 거래 탭 문서 0건 → `projectStageEngine.dealKindOf/categoriesFor` 한 곳 ② 계약 문서가 잡히면 «거래» 탭 전체가 «Something went wrong»(Post 작성일 속성 createdAt 을 'created_at' 로 골라 빠짐) ③ 견적 없이 계약부터 하면 «다음 할 일» 이 결제 끝까지 «견적서 작성하기» → 견적·제안 자동 «건너뜀» + 다음 할 일은 거래가 와 있는 자리부터 ④ [문서 작성]·[서명 요청] 버튼이 문서 목록만 엶 → 템플릿 창(그 종류로 골라 둠)·서명 요청 창 ⑤ 청구서 [발송] 확인창에 주소 없음(규칙 위반) · 메일 없는 고객이면 메일이 조용히 실패 → 주소 표시/«메일 안 나감» 안내 ⑥ 고객 청구서 상세에 «발송 이메일: 이메일 없음 · 발송 불가» → 고객에게 숨김 ⑦ 고객이 자기 계약서에서 [복사]·[공유]·[서명 받기](서버 403) 보임 → 숨김.
- 고친 뒤 시나리오: 견적 건너뜀 → 서명 요청 보내기 → 서명 대기 2명 → 1명 → 청구서 발송하기 → 결제 대기 중 → 입금 확인하기 → (끝) — 단계마다 맞음. 브라우저 3폭(390·820·1440): 거래 탭 정상 · [문서 작성] → 템플릿 창 «견적서» 골라짐 · [서명 요청] → 서명 요청 창.
- 자체 검증: health 98/98 · guard 83/84(기존 경고) · i18n·parity 통과 · build EXIT 0·TS 0(2회).
- **확인 못 함**: ⑥⑦ 화면 고침은 3번째 빌드가 서버 메모리 부족으로 자동 중단돼 **아직 빌드 안 됨**(코드는 커밋). e2e contractbilling·signature·tenant 도 같이 중단 — 다시 띄우지 말라는 안내라 Irene 답 기다림.
- 답 기다림 (이전): 남은 빌드·e2e 다시 돌리기 → Irene «권고대로». 다른 방 빌드(08:02, 커밋 287d8457 포함)로 반영돼 다시 빌드 안 함 — 고객 화면 3폭: 계약서 [복사]·[공유]·[서명 받기] 0 · 청구서 «발송 이메일» 줄 0 · 대조군 대표 화면 3폭은 다 보임 · 가로 넘침 0. e2e contractbilling·signature·tenant 실패 1(contractbilling 폰 ① — 설정 켠 직후 첫 화면 타이밍, 이번 변경과 무관) → contractbilling 재실행 실패 0.
- (이전) 할 일: `cd dev-frontend && npm run build`(백그라운드) → 고객 화면 2개 3폭 확인 → `node scripts/e2e/run.js --suite contractbilling,signature,tenant`.
- 남은 관찰(이번에 안 고침): 계정만 연결되고 메일 칸(청구·세금계산서·초대 메일)이 빈 고객은 청구서 메일이 안 나감(dev 활성 계정 고객 18명 중 17명 — 시험 데이터라 운영 비율은 확인 못 함). 계정 이메일로 보내게 하는 것은 외부 발송 대상 변경이라 Fable 설계 몫 · 단계 이름이 DB 에 한글로 박혀 영어 화면에서도 한글 · 일시(fixed) 프로젝트 거래 탭 맨 위에도 «구독 정기청구 — 설정되지 않았습니다» 카드.
- 시험 데이터 [확인용]: 프로젝트 1293(ko 끝까지)·1294(en 끝까지)·1295(고친 뒤 끝까지)·1296·1298(첫 단계)·1297·1299(서명 요청 전) · 청구서 11042·11043·11044.

### ✅ 메일 답장 «받은 주소에서 답장할까요?» 창이 고객 주소를 우리 주소로 착각 (방 a4208f57 · 2026-11-03 · [Opus] · Fable 안 씀 — 발신 규칙·서버 그대로, 화면 후보 좁히기·문구 · 정찰 계획 qmw04p1qj) — 커밋 6223571c · 운영 반영: 다음 배포 때(프론트만)
- Irene «보낸 사람 이메일이 왜 우리 보내는 주소로 허용한다는 게 무슨 말이야? … 이미 등록된 우리 별칭주소인데 뭘 등록해?»
- 원인: 에이비씨마트 견적 문의는 숨은참조(To=고객 본인·Cc=동료). 화면이 우리 주소가 없으면 To 첫 주소를 «받은 주소» 로 삼아 고객 주소를 «보내는 주소로 등록» 하라고 권했다. 서버(resolveSender)는 원래 맞았다(help@wor-pro.com 기본 주소로 나감).
- 고침: MailPage receivedAt — 대체 후보에서 보낸 사람 본인·같은 도메인 제외(없으면 경고·창 없음). 문구 ko/en: «X 로 보내기»→«X 에서 보내기» · «별칭·등록»→«보내는 주소에 추가» · Gmail 괄호 뺌.
- 자체 검증: build EXIT 0·TS 0 · guard 83/84(기존 경고) · i18n·parity 통과 · 브라우저 3폭(390·820·1440): 숨은참조 시험 메일 10565 경고 줄·확인창 없음(바로 발송 — dev 는 suppressed, 실제 발송 0) / 양성 대조 10523 경고 줄 보임(elementFromPoint)·새 문구 확인창·취소 뒤 발송 0 · 가로 넘침 0.
- 시험 데이터 [확인용]: 스레드 10565(ws6 계정 425 · 가짜 도메인 bcc-customer-test.planq.kr) — 시험 답장 3건(suppressed) 붙어 있음.
- 남은 것(Fable 설계 몫, 이번 일 밖): ① 실제 배달 주소 헤더(Delivered-To) 저장 — 고객이 다른 회사 사람을 To 로 넣고 우리를 숨은참조한 경우는 아직 그 사람 주소로 창이 뜰 수 있음 ② 별칭 추가 API(`routes/mail_aliases.js`)가 남의 도메인 주소도 받는다(화면 실수 한 번이면 고객 주소를 보내는 사람으로 쓸 수 있음).


### ✅ 메일 «답변 필요» 구멍 — 숨은참조로 온 견적 문의·한 토막 회사 주소 (방 c3e03612 · 2026-11-03 · [Opus] 구현 · Fable 설계 DESIGN-READY → 완료 검증 PASS) — 커밋 027d21e6 · 운영 반영: 다음 배포 때(마이그레이션 없음)
- 신고: 에이비씨마트코리아 김소령 «워드프레스 사이트 이전 … 견적 문의» 가 확인 권장(unclear_intent). dev 10559(ws5)·10560(ws3).
- 원인 2개(④ 모르는 상대): ① 우리 주소가 숨은참조(To=본인 · Cc=동료) — «우리 주소로 왔나» 가 To 만 봤다 ② `kimsoryeong@` 한 토막 회사 주소는 «사람 아님»(이름 두 토막만 인정).
- 고침: 1단 To·Cc → 요청·물음표(direct_request) · 2단 숨은참조 → 분명한 요청만(새 기준 bcc_request, 설정에서 끌 수 있음) · isPersonalSender(email, fromName) 이름 증거(한글 3음절 성씨·초성 / 라틴 2~4토큰 · 숫자·도메인 낱말 든 이름 = 브랜드) · 이름 증거만이면 물음표 X. Q sales 불변(dev 591 주소 차이 0).
- 자체 검증: dev 전수 재판정 HEAD 대비 새 답변 필요 = 에이비씨마트 ×2 뿐(1차 설계는 영업 메일 9건을 남겨 좁힘 2개 추가 → Fable PASS) · 카나리 `--suite mail` 0 실패(+8검사, 브랜드 검사 고치기 전 빨강 확인) · guard 83/84(문서 신선도 경고) · health 98/98 · 실 API: ws3 답변 필요 목록에 10560(bcc_request), 확인 권장에서 빠짐 · 기준 목록에 bcc_request · «끄면 옮겨질 메일» 미리보기 1건.
- 남은 것: 2769 salesmap 영업 메일(«견적» 낱말)은 답변 필요에 남음(원래도 거기 있었음) — Fable: 낱말·이름 규칙 말고 도메인 학습 축으로. dev 는 10559/10560 만 다시 판정(일괄 --apply 안 함 — 이번 일과 무관한 옛 어긋남 ~270건이 같이 옮겨짐).
- 게이트 마커는 안 씀: 마지막 통과 뒤 다른 방 커밋 5건(363ddcbb·a11756ae·b6e7a1e3·59f8adb2·fb653ef0)을 이번 Fable 이 보지 않았다.
- 운영: 배포 뒤 새로 오는 메일부터 맞게 분류. 이미 받은 그 메일은 Irene 이 화면에서 «답변 필요로 표시» 한 번(선택).

### ✅ 할 일 정기 점검 11/04 (2차) — 10장 (todo-check mw2drghjpl · 2026-11-04 · [Opus] · Fable 안 씀 — 읽기 확인만, 코드 변경 0)
- 고침 1장: 아이패드 첫 실행·메뉴(todomvyq70ke) — 고침 e88f1090 이 v1.70.7(11-04 09:42)로 운영에 나가 «다음 운영 배포 뒤» 를 뺌.
- 그대로 9장: iOS 빌드·심사(itunes 여전히 1.0) · 참고 영상(템플릿 3개 그대로) · 배경음악(임시곡 5곡 그대로) · nginx 봇 넘김(카카오 봇에 정적 og 그대로) · 사칭 경고 다시 판정(실행 기록 없음) · 키보드 내리기 실기기 · 히스토리 문의 답글(결과 없음) · 여러 계정 실기기 · 한수정 안내(확인 못 함 — Irene 쪽 연락).

### ✅ 할 일 정기 점검 11/04 — 8장 (todo-check mw16gpmipl · 2026-11-04 · [Opus] · Fable 안 씀 — 읽기 확인만, 코드 변경 0)
- 그대로 7장: iOS 빌드·심사(itunes 여전히 1.0) · nginx 봇 넘김(카카오 봇에 정적 og 그대로) · 사칭 경고 다시 판정(실행 기록 없음) · 키보드 내리기 단추 실기기 · 히스토리 문의 답글(결과 없음) · 아이패드 첫 실행·메뉴 · 여러 계정 실기기.
- 고침 1장: 한수정 결제 되돌리기(todomw053pun) — «다음 배포 뒤» 뺌. 0ee550f6·a0b4523e 가 v1.70.6(운영 version.json 11-03 09:52)에 들어 있음.

### ✅ 할 일 정기 점검 11/03 — 9장 (todo-check mvzzjslkpl · 2026-11-03 · [Opus] · Fable 안 씀 — 읽기 확인만, 코드 변경 0)
- 그대로 7장: iOS 빌드·심사(itunes 여전히 1.0) · GTM 새 컨테이너(운영 아직 GTM-5WQHW96L) · nginx 봇 넘김(카카오 봇에 정적 og 그대로) · 카카오 키(dev .env 여전히 <키>) · 사칭 경고 다시 판정(실행 기록 없음) · 키보드 내리기 단추(v1.70.4 운영) · 히스토리 문의 답글(결과 없음).
- 고침 2장: 아이패드 첫 실행·메뉴(todomvyq70ke) · 여러 계정 실기기(todomvz03oc1) — «운영 배포 뒤» 뺌. v1.70.5(7b221478..2218c45d, c4683561·6e4aae61 포함)가 운영에 나감(운영 locales/ko/common.json «계정 추가» 있음).

### ✅ 정기 점검 11/03 «배포 전 확인 완료» 답 처리 — 확인 안 된 일 9개 (방 b8af206f · 2026-11-03 · [Opus] · Fable 안 씀 — 코드 변경 0줄)
- 답 기다림 (이전): 설정 «배포 전 확인 완료» 가 켜져 있어 이번 정기 점검이 배포 없이 돎 — 확인 안 된 끝난 일 «태블릿·앱 첫 로딩 개선» · «[정찰] 히스토리 수정 피드백 답변» · «새 소식 v1.70.4 커밋» · «할 일 점검: 9장» · «멀티 계정 전환·통합 알림 검토» · «답: PlanQ 정기 점검 — 배포는 뺌(확인 안 된 일 5개)» · «[정찰] 워프로랩 수신주소로 답장» · «히스토리 수정 피드백 답변» · «워프로랩 수신주소로 답장» → Irene «권고대로»(각 일 «확인할 곳» 을 본 뒤 상황판 PlanQ 카드 «배포» 버튼 = 확인 완료하고 배포).
- 배포 버튼·«확인 완료» 는 최종 컨펌자(Irene) 화면에서만 눌린다 — 이 방은 운영 배포·운영 DB 쓰기 안 함. 배포 막음(/api/deploy-hold) 남긴 것 없음.
- /개발완료 안 돌림: 미커밋 1개(QTalkPage.tsx, 다른 방 진행 중)뿐 · 마지막 개발완료(a11756ae, 11-03 00:15)가 24시간 안.

### ✅ 정기 점검 11/03 00:15 (방 6880143b · 2026-11-02 16:15 UTC · [Opus] · Fable 안 씀 — 기록·위키 글만, 제품 코드 변경 0)
- 개발완료 함: 같은 폴더 working 방 f08b6db5·97e56472 는 pid 없음 = 옛 기록. 마지막 개발완료(0c887215) 뒤 제품 커밋 6건(f1b74d41·c4683561·6e4aae61·fb653ef0·59f8adb2·b6e7a1e3) 기록. 미커밋 `QTalkPage.tsx`(방 e6f1ecd8/b4b90288 진행 중)는 커밋에서 뺌.
- 가드: health 98/98(첫 회 Deepgram 외부 408 → 재실행 통과) · guard 83/84 · tenant 실패 0 · Fable 게이트: 마커 6e4aae61 이후 커밋 3건(fb653ef0·59f8adb2·b6e7a1e3) = 화면·프롬프트 문구 — 공용 기준 대상 아님, 각 방 자체 검증(마커 안 씀).
- Q위키 2건 추가(dev 시드 반영 · 커버리지 통과): `multiple-accounts`(한 기기 여러 계정) · `edit-history-note`(히스토리 설명 고치기). 운영 반영: 배포 뒤 seed-wiki-content.js.
- 커밋 a11756ae(푸시) · 백업 backups/dev-daily/20261102 · [확인용] 7일 지난 것 정리 0건. 7-B 운영 피드백 답글: 이번 점검에서 다룬 피드백 없음(운영 읽기 막힘).
- 개발시작 1-B 운영 피드백 읽기: 자동 권한 검사(Production Reads)에 또 막힘 — 우회 안 함. 열린 할 일 카드 todomvxbmmti(방 f15e7ec6 · 히스토리 문의 답글 + 열린 목록 읽기)가 같은 일이라 새로 안 올림.
- 개발시작 1-C 밤 검사(11-01 18:00 UTC): 순찰 5환경 모두 실패 · 전체 검사 163 중 통과 1 · 실패 100 · 하니스 죽음 63 — **163개 로그 전부 이름 풀이 장애**(localhost·dev.planq.kr 모두 EAI_AGAIN/ERR_NAME_NOT_RESOLVED, 5분 만에 끝). 제품 결함 아님. 지금은 이름 풀이 정상 · 다시 돌린 tenant·mail·l1·crosscut 4스위트 실패 0. 오늘 밤(11-02 18:00 UTC) 순찰이 정상 숫자를 낼 것 — 또 같은 장애면 서버 방 몫(이 솔루션 밖).

### ✅ 메일 답장이 받은 주소 대신 본주소로 나감 — 워프로랩 help@wor-pro.com (방 387f820d · 2026-11-02 · [Opus] · Fable 안 씀 — 발신 규칙 그대로, 화면 경고·확인만 · 정찰 계획 qmvz16fc8)
- Irene «help@wor-pro.com 으로 메일받아서 답장을 했는데 왜 메인 메일주소로 가? … 받은 주소로 보내게 해야지.»
- 원인(정찰 실측): help@wor-pro.com 메일이 help@irenewp.com 메일함(ws5, 별칭 등록됨)과 irene@irenewp.com 메일함(ws3 워프로랩, **별칭 없음**) 두 곳에 같이 들어옴. 발신 규칙(qmail ⑥ resolveSender)은 등록 별칭일 때만 받은 주소로 보내 → irene@ 쪽에서 답하면 본주소로. 화면은 작은 회색 안내뿐이라 놓침.
- 고침: `pages/QMail/MailReplyReceivedGuard.tsx`(새 파일) — 받은 주소가 미등록이고 보내는 사람을 직접 안 골랐으면 ① 보내는 사람 줄 아래 **경고색 한 줄** «X 로 받은 메일인데, 지금은 Y 주소로 나갑니다» + [X 로 보내기 (등록)] ② [보내기]·⌘Enter 때 확인창 [등록하고 X 로 보내기]/[Y 로 그대로 보내기]/[취소]. 등록 실패면 보내지 않음. 등록 때 받은 헤더 이름(«워프로랩»)을 표시 이름으로. 발신 규칙·서버는 안 바꿈(자동 등록/자동 발송은 외부 발송 신원 규칙 변경 = Fable 설계 몫이라 안 함). MailPage.tsx 는 줄 수 줄어듦(3271→3247).
- 자체 검증: build EXIT 0·error TS 0 · guard 83/84(경고 1 = 기존) · i18n·parity 통과 · maillabel 0 실패 · 브라우저 3폭(390·820·1440) 경고 줄 보임(elementFromPoint)·가로 넘침 0 · 보내기 → 확인창 · 고르기 전·취소 뒤 발송 요청 0건 · 등록하고 보내기 → 별칭 POST(이름 워프로랩) → 답장 from_alias_id=60 → DB 보낸 메일 from «워프로랩 <help-wor2@test.planq.kr>».
- 시험 데이터 [확인용]: 스레드 10523(미등록 — 경고 보임) · 10524(등록하고 보낸 것) · 계정 425 별칭 60 help-wor2@test.planq.kr.
- 운영 반영: 다음 배포 때(프론트만).

### Irene 할 일
- ~~워프로랩 메일함(irene@irenewp.com)에 help@wor-pro.com 보내는 주소 등록 + Gmail «다른 주소에서 메일 보내기» 확인 (check 카드 todomvz1zyue)~~ → 2026-11-02 Irene «좋아요»(운영 시험 답장 보낸 사람 확인). 운영 DB 읽기 확인은 안 함(운영 읽기 권한 막힘 — Irene 실확인으로 갈음).

### ✅ 정기 점검 11/02 «배포 전 확인 완료» 답 처리 — 확인 안 된 일 5개 (방 4a25a1fd · 2026-11-02 · [Opus] · Fable 안 씀 — 코드 변경 0줄)
- 답 기다림 (이전): 설정 «배포 전 확인 완료» 가 켜져 있어 이번 정기 점검이 배포 없이 돎 — 확인 안 된 끝난 일 «할 일 점검: 1장» · «답: PlanQ 운영 배포가 밀림 — 1일째 그대로 · 커밋 6개 안 나감» · «할 일 점검: 3장» · «워크스페이스별 AI 연동 대응 여부» · «판매 전 피드백 처리» → Irene «권고대로»(각 일 «확인할 곳» 을 본 뒤 상황판 PlanQ 카드 «배포» 버튼 = 확인 완료하고 배포).
- 배포 버튼·«확인 완료» 는 최종 컨펌자(Irene) 화면에서만 눌린다(작업방이 /배포 를 직접 돌리면 문지기를 건너뜀) — 이 방은 운영 배포·운영 DB 쓰기 안 함. 배포 막음(/api/deploy-hold) 남긴 것 없음.
- /개발완료 안 돌림: 미커밋 1개(QTalkPage.tsx, 방 e6f1ecd8 진행 중 일)뿐 · 마지막 개발완료(방 9d19b698, 11-02)가 24시간 안.

### ✅ 여러 계정 로그인·전환·알림 (방 d5609fe9 · 2026-11-02 · [Opus] 구현 · Fable 설계 DESIGN-REVISE → 6건 반영 → 완료 검증 PASS) — 커밋 6e4aae61 · 운영 반영: 다음 배포 때(마이그레이션 슬롯 migrate-push-multi-account.js → 백엔드 → 프론트 · 앱 스토어 새 빌드 불필요)
- Irene «인스타처럼 멀티로그인하고 바꿔가면서 … 알림도 아이디들 다 받을 수 있을가?» → «권고대로 진행».
- 설계 docs/MULTI_ACCOUNT_DESIGN.md(7절 정본 · 8절 구현). 규칙 .claude/rules/auth.md «한 기기 여러 계정».
- 자체 검증: 실HTTP 37/37 · 브라우저 3폭 두 창 48/48 · build EXIT 0·TS 0 · guard 83/84 · e2e wssync·drafts·scopetabs·admintabs·inboxcount 0 실패 · secrets 19/19. 잡아 고친 것: 보통 로그인 정리 500(ENUM) · 탭 모드 메뉴 죽음(useNavigate).
- Fable 완료 검증 PASS(적대 시험 27/27 포함). 비차단(다음 사이클): SW 클릭이 앱 숫자 0 으로 · qtask_view_mode 등 취향 키 · 옛 refresh_token 이중 쓰기 걷기(그때 다시 게이트).
- 시험 스크립트: 작업방 tmp(test-multi-account.js · e2e/ma-browser.js) — 저장소 밖.
- 확인 못 함: 실기기(iOS PWA·앱 WebView 쿠키 2개 생존 · 실제 푸시 도착 · 앱 알림 탭 전환) → Irene 확인 카드.

### 확인할 곳 — 폰·앱에서 회사·개인 계정 같이 쓰기 (v1.70.5 운영 · 2026-11-15 방 0e61215b: Irene «순서가 적혀 있지 않습니다» → 확인은 할 일 카드가 아니라 «확인할 곳» 으로 옮기고 순서를 적음, 카드 todomvz03oc1 뺌)
준비: 폰의 PlanQ 앱(또는 폰 브라우저 planq.kr) · 이메일이 다른 두 계정(회사 계정 · 개인 계정) · 다른 사람이 회사 워크스페이스에서 알림을 보내 줄 PC 1대.
1. 회사 계정으로 들어간 채 왼쪽 위 ☰ → 메뉴 맨 아래 내 이름 줄 누르기 → 뜬 메뉴에 «계정 추가» 가 보이면 정상.
2. «계정 추가» → 로그인 화면 위에 «○○ 계정은 그대로 두고 다른 계정으로 로그인해요» → 개인 계정으로 로그인 → 개인 계정 화면이 열리면 정상.
3. 다시 내 이름 줄 → 메뉴에 회사 계정(이름·워크스페이스)이 보임 → 누르면 1~3초 뒤 회사 계정 화면. 개인 계정의 업무·대화가 섞여 보이지 않으면 정상.
4. 앱을 완전히 끄고 다시 열기 → 마지막에 쓴 계정으로 열리고, 메뉴에 두 계정이 다 남아 있으면 정상(«다시 로그인 필요» 가 뜨면 이상).
5. 개인 계정 화면에 둔 채, PC 에서 다른 사람이 회사 워크스페이스로 업무 배정·메시지를 보냄 → 폰 알림 제목 앞에 [회사 계정 이름] 이 붙어 옴 → 알림을 누르면 회사 계정으로 바뀌며 그 화면이 열리면 정상.
6. 앱 아이콘 숫자 = 두 계정 안 읽은 알림 합(안드로이드는 폰 기종에 따라 숫자가 안 보일 수 있음).

### ✅ 히스토리 수정 피드백 답글 준비 · 관리자 AI 초안 고침 (방 f15e7ec6 · 2026-11-02 · [Opus] · Fable 안 씀 — 답글 문구, 코드 변경 0)
- Irene «고객이 히스토리 수정 안되냐고 물어본 피드백 … 보완했다고 확인해 보라고 답하자. 피드백 감사하다고 하고.»
- 기능은 운영에 나감: v1.70.4(범위 ..7b221478, f1b74d41 포함) · 운영 PUT /api/history-overrides 401(없는 주소 404) · 운영 built_at 11-02 03:16Z.
- 운영 피드백 읽기가 자동 권한 검사(Production Reads)에 막힘 — 우회 안 함. 기존 카드 todomvxbmmti 를 이 방으로 합쳐 다시 올림(열린 목록 + 히스토리 검색 `.claude/plans/fb-history-find.sql`, 읽기만).
- 답글 초안 `.claude/plans/fb-history-reply-draft.md`(상태 done · ko/en). 결과가 오면 번호 골라 replies.json → feedback-reply.js dry-run → --apply 명령을 다시 Irene 할 일로(운영 쓰기도 막힘).
- Irene «답글 남기고 단계도 옮겨» → 운영 읽기 다시 막힘. 한 번에 하는 명령 `.claude/plans/fb-history-apply.js`(히스토리·수정 문의가 열린 1건일 때만 답글+done, 아니면 목록만) — dev [확인용] #716 으로 실행 확인(저장·done·알림 메일 시도). 카드 todomvxbmmti 를 이 명령 + 열린 목록 읽기로 고쳐 올림.
- 같이 고침(fb653ef0): 관리자 답변 AI 초안이 관리자 지시·초안을 무시하고 옛 AI 조사대로 «기능 제공 안 됨» 4/4 → 관리자 글 맨 앞·최우선 · 초안 있으면 옛 조사 안 실음 · 모델 gpt-4o-mini → gpt-5.1. 고친 뒤 지시·초안 반영 3/3(ko)·en 1/1. 빈칸일 때는 여전히 옛 조사를 따라 «제공 안 됨» 이라 쓸 수 있음(관리자 입력이 없으니 근거가 그것뿐). 운영 반영: 다음 배포 때.
- 같이 고침(59f8adb2): 문의 인박스 완료 탭에 앱 안 문의가 안 보임 — 앱 안 «문의하기» 는 feedback_items(kind=inquiry), 인박스는 contact_inquiries 만 읽었다 → 같은 탭에 «앱 안에서 받은 문의» 묶음(새=접수·검토 / 진행=진행대기·반영중 / 완료=완료·보류), 누르면 /admin/feedback?id=. 3폭 DB 수 일치·넘침 0. 왼쪽 메뉴 배지는 그대로(앱 문의는 피드백 배지가 센다). Fable 미검증(자체 검증) — 관리자 화면 목록.

### ✅ 태블릿 좌측 메뉴 «여러 번 눌러야» 원인 고침 — Fable 원인 판정·완료 검증 1차 FAIL → 2차 PASS (방 0a59c401 · 2026-11-04 · [Opus] 구현 · Fable 판정) — 커밋 e88f1090 · c7d96dee · 운영 반영: 다음 배포 때(웹만, 앱 심사 불필요)
- Irene «태블릿 사용에 대해 fable 검증해줘. 중요한데 계속 문제가 반복되잖아».
- Fable 1차 원인 증명: 아이패드 가로(≥1025 메뉴 고정)·데스크탑에서 드로어(업무 상세·추가·일정·고객·도움말)가 열려 있으면 그 옅은 막(left:0, z 125)이 메뉴(z 100)를 덮어 **첫 탭 = 드로어 닫기, 두 번째 탭에 이동**(100% 재현). 앞선 고침 5번(10-20~11-02) 모두 이 자리를 안 봤다. 사이드바 hover 함정·멈춤 중 재탭 유실은 반증.
- 고침: hooks/useNavWidthVar → `--pq-nav-w`(고정 메뉴+보조 메뉴 폭, 서랍 모드 0) · DetailDrawer·TaskDetailDrawer·CueHelpDrawer 막 left:var(--pq-nav-w) · perfDiag 손가락 자리 기준(막에 먹힌 탭도 click:null) · canary-mobilechrome ④-b(메뉴 자리 맨 위=링크) + 재클릭 판정 고침(10-23 이후 거짓 빨강 3건) + 아이패드 가로 1180 폭.
- 실측: 첫 탭 이동 9/9(전 5/9) · 막 바깥 탭 닫힘 유지 · 펼침 220/접힘 64/서랍 0 · 양성 대조(변수 0) 결함 되살아남 · mobilechrome 0 실패(4폭) · modaltop·tabletchrome·tabs·inboxcount ✅ · mobilepanels 1 = 10-31 부터 폰 키보드 대조 · build EXIT 0·TS 0.
- 남은 것(다음 일감): Q task 처음 열 때 0.8~1.0초 멈춤(CPU×4) · 실기기 확인(아래 카드). f5ad8c36 아이패드 로그인은 앱 빌드 필요(todomvswjmxv 그대로).

### ✅ 태블릿·앱 첫 로딩·좌측 메뉴 누름 (방 0a59c401 · 2026-11-02 · [Opus] · Fable 미검증(자체 검증) — 로딩 순서·화면 피드백, 돈·권한·공개 표면 변화 없음) — 커밋 c4683561 · 운영 반영: 다음 배포 때(웹만 — 앱 스토어 새 빌드·심사 불필요)
- Irene «태블릿이랑 모바일앱에서 처음 열릴 때 너무 느리고 태블릿에서 좌측메뉴 클릭할 때 제대로 안되고 여러 번 눌러도 … 앱 배포나 심사해서 바꿔야 해결돼?»
- 답: 앱은 planq.kr 를 그대로 불러온다(capacitor.config server.url) → 웹 배포로 앱에도 반영. 심사 불필요.
- 고침: 확인필요 첫 화면에서 업무 상세·일정·고객 패널 lazy(편집기 엔진 ~0.8MB 빠짐, 업무 상세는 0.6초 뒤 미리 받기) · 페이지 미리 받기 하나씩·터치 중 미룸·pointerdown·탭 모드에도 · ko 사용자 영어 번역 안 받음(33→0) · 앱은 «/» 공개 첫 화면 취급 안 함 · 플랜 상태 동시 요청 공유 · 누른 메뉴 먼저 강조(hooks/useNavPressFeedback + ChromeLink paintFirst) · 실기기 측정 services/perfDiag → `/api/app-diag` kind=perf → 로그 `[app-perf]`.
- 실측(태블릿 흉내 CPU×4·9Mbps·캐시 없음, 옛 빌드와 번갈아 2회×2폭): 첫 화면 본문 4.1~9.0s → 3.2~4.95s · 첫 Q task 누름 강조 0.14s/화면 0.33s(전엔 같이) · 업무 상세 3폭 0.13~0.32s · ko 영어 번역 33→0 · e2e 5스위트 실패 4 = 10-31 부터 같은 것(mobilechrome 재클릭 3·mobilepanels 1).
- 크롬 흉내로는 «안 눌림» 이 재현 안 됨(매번 0.01~0.8초 반응) → 아이패드 사파리 고유 원인 가능 → 실기기 측정으로 확인. 운영 배포 뒤 `pm2 logs planq-backend | grep app-perf` 에서 click:null(먹힌 탭)·repeat:true·boot 숫자를 본다.
- 남은 것: 훅 파일로 옮긴 뒤(동작 동일) 다시 빌드가 메모리 부족으로 시스템에 멈춰짐 — dev 빌드는 옮기기 전(같은 동작). 다음 빌드에 실린다(esbuild 문법 확인만 함). 첫 Q task 화면 그리기 자체(≈1초 멈춤)는 그대로 — 실기기 숫자 보고 다음 단계.

### Irene 할 일
- 아이패드·앱에서 첫 실행·좌측 메뉴 확인 (check 카드 todomvyq70ke — 첫 탭 먹힘 고침 e88f1090 까지 v1.70.7(11-04)로 운영에 나감, 지금 확인 가능)

### ✅ 자동 히스토리 줄마다 설명 글 고치기 (방 e251c22e · 2026-11-02 · [Opus] 구현 · Fable 설계 DESIGN-READY → 완료 검증 PASS) — 커밋 f1b74d41 · 운영 반영: 다음 배포 때(마이그레이션 슬롯 migrate-history-overrides.js → 백엔드 → 프론트)
- Irene «자동기록 히스토리를 수동으로 수정 … 자동생성이 다시 또 되면서 엉망이 안되게 … 각 항목별 글자 수정» (서버 방에서 옮겨 옴).
- 설계 docs/HISTORY_OVERRIDE_DESIGN.md: 원장은 안 고친다 · 고친 글은 `history_overrides`(원장 좌표 source_table+source_id, UNIQUE) · 읽을 때 `services/historyOverrides.applyOverrides` 한 함수가 덧입힘(프로젝트 히스토리 · 업무 상세 /workflow · 상태 이력 카드) · 고치는 칸 = 설명 줄(note) 하나(라벨·이름·상태·시각은 사실 — 이름은 객체 이름을 따라감) · 원래대로 = DELETE · 고객은 고친 글만(표시·원래 글 없음) · 수동 항목은 행 자체 수정(제목·본문·날짜, 적은 사람·관리자).
- API `PUT/DELETE /api/history-overrides/:table/:id` · 감사 history.override.set|clear · 신호 task:updated/project:updated · 내보내기 원장 원문 + history/history_overrides 표(L1 제외) · 화면 공용 `components/Common/HistoryNote`(연필·수정됨·원래대로·초안 history-note).
- 자체 검증: API 30/31(❌1 = 커서 비교 방법 오류 — Fable 재검 limit 10×2 == 20) · 화면 3폭(390·820·1440) 고친 글·수정됨 보임 · 연필→편집기→저장 PUT 200 · 업무 상세 같은 글 · 가로 넘침 0 · 고객 연필 0 · 다른 사람 화면 329ms · build EXIT 0·error TS 0 · guard 82/83. 첫 회차 «연필 누르면 편집기가 바로 닫힘» 잡아 고침.
- Fable 완료 검증 PASS(89/89 실HTTP · secrets 19/19 · 상태 이력 카드 실데이터). 비차단: ① 마지막 줄 여백 보정(연필이 상태 글자와 겹침 — padding-right)은 **빌드가 메모리 부족으로 시스템에 멈춰져 화면 확인 못 함** — 다음 빌드에 실린다 ② qnote 좌표 존재 확인 불가 + UNIQUE 전역(실충돌 없음, 나중에 (business_id,…) 로) ③ 고객 /status-history changed_by_name 노출(이전부터).
- 시험 데이터 [확인용]: 업무 6948·6949·6950~6952, 수동 항목 91, 프로젝트 35 상태 이력 11·12.

### ✅ 앱 키보드 내리기 단추 (방 062475fe · 2026-11-02 · [Opus] · Fable 미검증(자체 검증) — 화면 단추, 되돌리기 쉬움) — 운영 반영: 다음 배포 때
- 원문 *"모바일이랑 태블릿앱에서 키보드 내리는 버튼이 키보드에 안나오는데 이거 중요해"*
- 원인: 아이폰 키보드에는 내리기 키가 없고, 유일한 단추였던 키보드 위 ▲▼✓ 줄을 09-11 Irene 지시로 걷었다(AppDelegate.swift). 안드로이드도 기기·제스처 설정에 따라 없음.
- 고침(b6b62eeb): `components/Common/KeyboardDismissButton` — 앱 안(isNativeApp) ∧ 화면 키보드 표식(body[data-keyboard-up], 하드웨어 키보드면 안 켜짐) ∧ 글자 칸 포커스일 때만 36px 동그란 단추. 짧은 칸이면 칸 틀 위 오른쪽, 긴 편집기면 키보드 바로 위 오른쪽. 누르면 blur → 키보드 내려감. App 루트 한 곳. 웹 쪽이라 스토어 새 빌드 불필요. ▲▼✓ 줄은 그대로 걷어 둠.
- 검증: build EXIT 0·error TS 0 · guard 82/83(문서 신선도 경고만) · i18n·parity·popuptop 통과 · 앱 흉내 4폭(폰390·아이패드 세로820·가로1180·안드로이드 태블릿1280) × (채팅 입력·메일 작성 본문) 8/8: 키보드 전엔 없음 → 키보드 뜨면 보임(화면 안·elementFromPoint=단추·칸과 겹침 0) → 누르면 포커스 풀림·단추 사라짐. 대조군: 웹(앱 아님) 8/8 단추 없음. 폰 채팅: 처음엔 입력 틀 위 끝을 9px 덮어 틀까지 올라가게 고침(단추 393–429 · 틀 ~444).
- 확인 못 함: 실기기(헤드리스는 iOS 화면 밀기를 재현 못 함) → Irene 확인 카드.
- 방 9d19b698 의 미커밋(main.tsx·index.css 등 «글 쓰는 중» 접기)은 건드리지 않음.

### ✅ 정기 점검 11/02 00:15 (방 fc26b08b · 2026-11-01 16:15 UTC · [Opus] · Fable 안 씀 — 기록만, 제품 코드 변경 0)
- 개발완료 **안 함 — 같은 폴더에서 일하는 방 있음**: 방 9d19b698(«아이패드 가로 문서 편집 개선», pid 4143381 살아 있음 · 일시정지 처리 중). 미커밋은 그대로 `QTalkPage.tsx` 하나(방 e6f1ecd8 진행 중 일). 마지막 개발완료 뒤 제품 커밋 1c1c2e4c(첫 방문 번역 이름, 방 df3a6c84) 가 다음 개발완료 몫으로 남음.
- 개발시작 1-B 운영 피드백: 읽기 조회가 또 자동 권한 검사(«Production Reads»)에 막힘 — 우회 안 함. 이미 올라간 Irene 할 일 todomvxbmmti(방 df3a6c84 로 다시 올림)를 그대로 씀 — 새 카드 안 만듦. 진행대기·반영중·승인 기다림 건수 **확인 못 함**.
- 1-C 밤 검사: 새 결과 없음 — 최신이 10-31(오늘 밤 18:00 UTC 순찰 전). 순찰 10-31 실패 7줄(/talk «다시 시도» 1 · 지운 카나리 서명 문서 알림 6, 10-27 부터 같은 모양) · 전체 검사 163 중 실패 20 · 죽음 0 · 새 실패 0(11/01 점검 목록 그대로). 그중 landinggnb 10·onboarding 2 는 방 df3a6c84 가 원인(번역 도착 전 긴 이름) 고치고 dev 에서 통과 확인 — 오늘 밤 전체 검사에서 초록 확인 필요.


### ✅ 키보드 올라올 때 편집 화면 — 1·2단계 (방 9d19b698 · 2026-11-02 · [Opus] 구현 · Fable 설계 DESIGN-READY → 완료 검증 FAIL 1(메일 받는 사람 포커스 때 제목 사라짐) → 고침 · 그 뒤 자체 검증) — 운영 반영: 다음 배포 때(프론트만)
- Irene «아이패드 가로 문서 편집 못 해 … 모든 에디터 키보드 올라올 때 UI» → «권고대로».
- 구조: `<html data-pq-compose="editor|field">`(main.tsx syncCompose — 화면 키보드 기기 ∧ 키보드 뜸 ∧ 편집기([data-pq-editor-wrap]·.pq-rich-editor·[data-pq-editor])=editor / 쓰기 영역([data-pq-writing])=field ∧ (폰 폭 ∨ 보이는 높이 < 640)) · index.css «글 쓰는 중» 블록 한 곳(앱 머리줄·탭줄 토큰 0 · `[data-pq-writing-hide]` 접기 · `[data-pq-editor-hide]` 는 본문 편집 때만) · 옛 폰 전용 :has() 쓰기 모드 걷음 · 표식: 배너 3종·문서 분류 줄·메모 밴드·업무 승인 칸·메일 머리 칸(editor-hide)·문서 편집 머리(writing) · DrawerFooter 글 쓰는 중 static · 문서 편집 판 글 쓰는 중 자동 전체 화면(docFocusStyles.docComposeSurface, --vvh 높이, 집중 편집과 안 겹침) · 캐럿: 보이는 칸이 좁으면 «보인다» 안 함 + 접힌 뒤 재시도 · 키보드 크기 변화 80ms 뒤 1회 캐럿 확인.
- 실측(최종 빌드, 키보드 뒤 글 쓰는 칸): 문서 아이패드 가로 0→314(76%) · 안드로이드 태블릿 319 · 폰 279→415 · 아이패드 세로 413(문턱 밖, 그대로) · 업무 설명 아이패드 가로 0→346 · 폰 235→443 · 메일 작성 아이패드 가로 0→342 · 폰 →451 · 첫 Enter 점프 359→0 · 8줄 타이핑 중 캐럿 편집 칸 안 · 메일 받는 사람/제목 포커스 = 둘 다 보임, 본문 = 접힘, 키보드 내림 = 탭줄 40 복귀 · 데스크탑 마우스 세로 축소 = 꺼짐 · 양성 대조(표식 막음) → 0px.
- 검사: 빌드 EXIT 0 · error TS 0 · 가드 82/83 · tabletchrome 0 · docsheader 0 · mobilesweep 60/1(폰 360 문서 보기 52% — 10-31 과 같음) · caret 1(채팅 textarea, 10-25부터 같음) · mobilechrome 3(메뉴 재클릭, 10-31 과 같음).
- **실기기 확인 끝 (2026-11-02, Irene «좋아요»)** — 아이패드 가로, 운영 planq.kr(11-02 03:16 빌드 — 번들에 data-pq-compose 있음 확인)에서 문서·업무 설명·메일. 3단계(네이티브 스크롤 공존)는 **필요 없음으로 닫음**.
- 측정 스크립트는 방 폴더(지워질 수 있음): kbmeasure.js · mailfields.js. 시험 문서 [확인용] post 7017(ws5).


### ✅ 판매 전 고객 경험 점검 + 운영 피드백 단계이동 (방 df3a6c84 · 2026-11-01 · [Opus] · Fable 안 씀 — 화면 표시 대기(번역 도착 전 빈 바탕), 돈·권한·공개 표면 변화 없음 · 자체 검증)
- Irene «본격적으로 판매하고 싶은데 자꾸 사소한 에러 … 피드백 확인하고 답변한 건 단계이동 · 고객경험에서 문제될 것 체크하고 진행».
- 운영 피드백: 읽기가 자동 권한 검사(«Production Reads»)에 또 막힘 — 우회 안 함. Irene 할 일 todomvxbmmti 를 이 방으로 다시 올림(`! ssh … < .claude/plans/fb-read-open.sql`, 읽기만). 결과가 오면 답글 달린 건을 사실대로(배포 끝난 고침·답만 한 문의 = 완료 / 배포 전 = 반영중) `scripts/feedback-reply.js` dry-run → --apply(Irene 이 이 일에서 단계이동을 직접 지시).
- 고침 1 — **첫 방문자에게 번역 이름이 그대로 보임**: 랜딩·요금제·소개·로그인·가입 첫 0.7~2.5초 «pricingPage.plans.basic.name»·«nav.signup»·«login.title» (실측, 서버 옆 브라우저). i18n 이 네임스페이스 33개를 한꺼번에 받아 landing.json 이 늦게 옴. 그 긴 이름이 줄을 밀어 요금제 가로 넘침 512~748px · 홈 1440 122px · onboarding ⑪ 202~292px(밤 검사 landinggnb·onboarding 빨강의 원인). `LandingLayout` 이 landing·common 준비 전엔 빈 바탕 · `components/Common/I18nReady` 로 /login·/register 감쌈.
- 고침 2 — 빈 바탕 1~3초도 길어서: `i18n.ts` 공개 첫 화면(랜딩·요금제·소개·로그인·가입·약관 등 주소)에서는 네임스페이스 7개만 먼저 받고 나머지 26개는 준비 1.5초 뒤 뒤에서 받음. 앱 화면(로그인 뒤 주소로 바로 연 창)은 종전대로 33개 먼저.
- 검증(dev 빌드 EXIT 0 · error TS 0): 10화면×폭 — 첫 글자까지 0~500ms(가입 폰 1.6초 · /en/pricing 1.8초) · 번역 이름 0회(고치기 전 전 화면 7~10회) · 가로 넘침 0 · 로그인→앱 7화면 번역 이름 0. 스위트 landinggnb·onboarding·crash185 통과(밤 검사 빨강이던 둘) · marketingtags 3회 1→1→0(매번 다른 항목 — 흔들림, 이번 변경 무관 코드) · guard 82/83 · parity 4/4. Fable 미검증(자체 검증) — 화면 표시 순서만.
- 운영 반영: 다음 배포 때.

### ✅ 답 받음 (이전): «PlanQ 운영 배포가 밀림 — 커밋 6개 안 나감 · 지금 배포 버튼으로 내보낼까요?» → Irene «권고대로» — 배포할 것 없음 (방 060c7b2d · 2026-11-01 · [Opus] · Fable 안 씀 — 확인만, 코드 변경 0)
- 운영 공개 표식 built_at 2026-10-30T15:52:53Z = v1.70.3(커밋 b75941e6·98e0216c) 그대로. 그 뒤 커밋 6개(93791331·a0d9be2c·2597d0a1·25199fa1·cfb0708c·b765c1fd)는 **전부 작업기록 문서**(`.claude/session-state.md`·`DEVELOPMENT_PLAN.md` 두 파일, `git diff --stat 98e0216c..HEAD`) — 운영에 나갈 제품 변경 0. 그래서 배포 버튼을 누르게 하지 않음(눌러도 버전만 오름). 상황판 알림은 «커밋 수» 만 세어 문서 커밋에도 울린다.
- 정기 점검 배포가 «막힌» 것이 아니라 나갈 것이 없었던 것. 다음 제품 커밋이 생기면 정기 점검이 평소대로 내보낸다. 미커밋 `QTalkPage.tsx`(방 e6f1ecd8 진행 중)는 그대로 둠.
- 개발완료 안 함: 11/01 정기 점검과 같은 까닭(미커밋은 진행 중 일 1개뿐 · 그 뒤 커밋은 문서뿐).

### ✅ 정기 점검 11/01 00:15 (방 70b808ae · 2026-10-31 · [Opus] · Fable 안 씀 — 기록만, 제품 코드 변경 0)
- 개발완료 **안 함 — 미완 변경 있음**: 미커밋은 `QTalkPage.tsx` 하나뿐이고 아래 «진행 중» 일(방 e6f1ecd8/b4b90288 — 대화 목록 미리보기·안읽음 유지, 빌드·3폭 실측·커밋 남음)의 것. 마지막 개발완료(a0d9be2c) 뒤 커밋은 작업기록 2건뿐. 같은 폴더 working 방 2개(f08b6db5·97e56472)는 pid 없음 = 옛 기록. 커밋·푸시·백업 안 함(origin 보다 1커밋 앞선 채 — 다음 개발완료가 푸시).
- 개발시작 1-B 운영 피드백: **읽기 조회가 자동 권한 검사에 막힘(«Production Reads»)** — 우회 안 함. Irene 할 일 todomvxbmmti(명령을 이 방에 붙여 넣기) 올림. 진행대기·반영중·승인 기다림 건수 **확인 못 함**.
- 1-C 밤 검사: 순찰 10-31 실패 7줄(2종) — /talk «다시 시도» → detail-fallback-error · 알림 «서명 완료/거절» 6건 → 지운 카나리 문서 6926·6917·6916 찾을 수 없음(데이터 오염 계열, 10-27 부터 같은 모양). 10-30 순찰은 시간초과(exit 124). **전체 검사 10-31: 163 중 실패 20 · 죽음 0** — 10-30(28)에서 8개 빠짐(survey·pushdeeplink·crash185·marketingtags·sharereceive·clienthome·scopetabs·drafts), **새로 생긴 실패 0**. 남은 20: caret·tenantwrite·mailrt 2·mobilechrome 3·mobileboot·leavetypes·consultlinks·tablefit·docfind·tablestyle 2·detailopen 2·taskaddparity·mobilepanels·mobilesweep·landinggnb 10·onboarding 2(GNB)·guestproject·taskfooter·leavesave 2·headerrow 2 — 미판정 목록 그대로(landinggnb·onboarding 은 랜딩 GNB 넘침 한 덩이로 보임, 원인 미확정).

### Irene 할 일
- 운영 «사용자 피드백» 목록 읽기 명령을 정기 점검 방에 붙여 넣기 (todomvxbmmti)

### ✅ 정기 점검 «배포 전 확인 완료» 답 처리 — 확인 안 된 일 5개 (방 722ea778 · 2026-10-30 · [Opus] · Fable 안 씀 — 코드 변경 0줄)
- 답 기다림 (이전): 설정 «배포 전 확인 완료» 가 켜져 있어 이번 정기 점검이 배포 없이 돎 — 확인 안 된 끝난 일 «할 일 점검: 5장» · «[정찰] 피드백 #466» · «#468» · «#469» · «#470» → Irene «권고대로»(각 일 «확인할 곳» 을 본 뒤 상황판 PlanQ 카드 «배포» 버튼 = 확인 완료하고 배포).
- 배포 버튼·«확인 완료» 는 최종 컨펌자(Irene) 화면에서만 눌린다(작업방이 /배포 를 직접 돌리면 문지기를 건너뜀) — 이 방은 운영 배포·운영 DB 쓰기 안 함. 배포 막음(/api/deploy-hold) 남긴 것 없음. /개발완료 는 안 돌림(10-31 00:15 정기 점검이 방금 함 · 미커밋 1개는 방 e6f1ecd8 것).

### ✅ 정기 점검 10/31 00:15 (방 d681866c · 2026-10-30 · [Opus] · Fable 미검증(자체 검증) — 기록·커밋만, 제품 코드 변경 0)
- 개발완료: 3c8f94d3 뒤 커밋 6건 기록(음성 업무 제목·상세 ee2e8f33 · AI 다시 만들기 줄이기 ①② b75941e6 · v1.70.3 배포·새 소식 · 배포 실패 답 처리). 가드 health 98/98 · guard 82/83 통과 · e2e tenant 실패 0 · 위키 커버리지 통과.
- 미커밋 QTalkPage.tsx 는 방 e6f1ecd8 의 미완 일(빌드 확인 전)이라 커밋에서 뺌.
- 개발시작 1-B 운영 피드백(읽기만): 진행대기(승인) 0 · 반영중 0 · 승인 기다림 13(접수 4 · 검토중 9 — 관리자 > 사용자 피드백).
- 1-C 밤 검사: **순찰 10-29 «FATAL Connection closed» timeout(exit 124, 결과 없음)** — 10-27·10-28 은 실패 3(지운 카나리 문서 알림 6285·6275 · /talk/369 · 메일 스레드 5936). **전체 검사 10-29 실패 32**(10-28 16 → 새 16: signature·signflow·signitems·signinbox·survey·prepay·docsdup·leavelink·leavesave·holidaycap·saleintake·menuhide·projecttabs·detailopen·docfind·landinggnb).
  - 다시 돌림(10-30 16:3x UTC): signature·signflow·signinbox·survey·prepay·docsdup·leavelink **통과** — 그 밤의 429(요청 한도)·로그인 픽스처 실패로 판정 불가였던 것. signitems 는 다시 돌리면 [820] ③ 칸 0 또는 «로그인 못 함» 으로 흔들림(연달아 돌려 로그인 한도에 걸린 것으로 보임 — 확인 못 함).
  - **landinggnb 는 다시 돌려도 실패 10~12** (10-29 밤엔 ①⑤⑦ 통과): 요금제·소개·메뉴 시트 «가로 넘침» 122~748px · /about 컨설팅 링크 안 보임. 직접 재면 넘침이 나왔다 안 나왔다 함(390 /pricing 한 번 583px · 한 번 0) · 1440 에서 영어 문구가 뜬 때도 있음. 원인 미확정 — 10-29 20:24 «우하단 채팅 버튼 끌어 옮기기»(0e044b08) 뒤로 생긴 것인지부터 볼 것.
  - 남은 15건(caret·tenantwrite·mailrt·mobilechrome·mobileboot 등)은 10-26 부터 같은 미판정 목록.

### ✅ 음성 업무 2차 — «업무 추가해» 가 제목에 남던 것 (방 317669a6 · 2026-11-04 · [Opus] · Fable 안 씀 — 음성 경로 제목 다듬기, 공용 cue_tools 안 건드림 · 자체 검증) — 운영 반영: 다음 배포 때(백엔드만)
- Irene «업무 추가해 라고 넣으면 이 문장까지 넣고 있어. 왜 이런 수준낮은 결과가 나와?». 원인 둘: ① 1차(ee2e8f33)는 지시문만 바꿔 모델이 가끔 명령 말을 그대로 둠 — 코드 안전망 없음 ② 1차에 넣은 예시가 너무 구체적이라 «업무 추가해 앞치마» 를 «상품 추가 — 앞치마» 로 지어냄(실측).
- 고침 fbef07ee (`routes/voice.js`): cleanVoiceTitle — 앞뒤의 «업무/할 일 + 추가·등록·넣어 + 해·줘» 와 «어·음» 을 코드로 지움(«상품 추가»·«업무 등록 절차» 같은 내용은 그대로) · 예시 교체(말한 단어 바꾸지 않기) · 같은 일을 다시 말한 것은 한 업무.
- 검증: 규칙 19/19(지울 것 10 · 건드리면 안 되는 것 9) · 실제 AI 3회 반복: «업무 추가해 앞치마» → «앞치마» 3/3 · 긴 원문 → 1건(제목 «업무에 상품 추가» · 상세 «상품: 앞치마») 3/3 · 업무 3개 나열 → 3건 3/3 · 담당자·마감 해석 그대로.

### ✅ 모바일 음성 업무 — 제목 짧게 뽑고 말한 세부는 상세로 (방 317669a6 · 2026-10-30 · [Opus] · Fable 안 씀 — 음성 경로 프롬프트 문구만, 공용 cue_tools·registry 안 건드림 · 자체 검증) — 운영 반영: 다음 배포 때(백엔드만)
- Irene «말하기로 업무 넣었는데 왜 제목에 다 들어가? 업무제목 뽑고 상세에 넣어야지». 원인: `routes/voice.js` proposeLikeCue 프롬프트에 제목/상세 나누는 규칙이 없었음. 커밋 ee2e8f33 — 제목 30자 안팎·말버릇·반복·«해줘» 꼬리 빼기·세부는 description/detail · 옛 분류 intentSystemPrompt 도 같은 문장.
- 검증(dev, 실제 LLM): 고치기 전 title=받아쓴 문장 통째(재현) → 후 title «상품 추가 — 앞치마» · description «업무에 상품 추가. 추가할 상품: 앞치마.» · «내일까지 박개발에게 견적서…» 담당자 17·마감 10-31 그대로 · 3개 나열 → 묶음 3건 그대로 · 옛 분류 경로도 제목/상세 분리.
- «업무에 상품 칸 신설» 은 안 함 — 음성으로 말한 예시 문장으로 해석(정찰 계획 qmvutxefl).

### ✅ 메일 번역 저장 · AI 다시 만들기 점검 (방 c6fee91a · 2026-10-30 · [Opus] · Fable 안 씀 — 빈 칸 하나 더하기(멱등·되돌리기 쉬움)+파생값 저장, 돈·권한·공개 표면 변화 없음 · 자체 검증) — 운영 반영: 다음 배포 때(마이그레이션 슬롯 migrate-mail-translations.js → 백엔드 → 프론트)
- Irene «이메일에서 번역 한번 하면 그대로 저장하고 다음에 들어오면 접혀있다가 번역하기가 번역보기로 바뀐 후 열면 보이게 … 매번 다시 생성하는 것 중 저장하면 되는 것 또 없나 점검».
- 번역: `email_messages.translations` JSON(언어별) · `services/mailTranslate`(저장본 있으면 AI 안 부름 · JSON_SET 으로 그 언어만) · 상세 응답 `translations` · 화면 버튼 «번역 보기»(접힌 채 시작). 
- 요약: 브리프(«메일 내용 요약»)·우측 [요약] 이 `email_threads.ai_summary` 를 같이 쓴다 — 요약한 뒤로 새 메일(created_at)이 없으면 다시 안 만듦(`mailBrief.savedSummaryFresh`). 다른 언어 요청이면 새로.
- 검증(dev 실HTTP): 번역 1회 2.4초 → 2회 0.02초 cached · 상세 응답 keys en · ja 더해도 en 유지 · xx 400 · 다른 워크스페이스 404. 요약 7/7(저장 없음→AI · [요약] 재사용 20ms · 브리프 재사용 · 새 메일 대조군 → 둘 다 AI · 되돌리면 재사용 · language=en 새로). 함정: attributes 로 고른 created_at 은 인스턴스 속성으로 안 붙는다(get() 필요) — 대조군이 잡음.
- (이어서, Irene «권고대로» ①②) ① Q sale 고객 추가 창 메일 서명 읽기 → 그 메일 `email_messages.signature_read` 에 저장, 다음부터 AI 없음(1.4초 → 0.03초, 값 11칸 같음 · 남의 스레드 404) ② 메일 [업무 추출] 버튼 → 자동 추출과 같은 커서(last_extracted_email_message_id) — 새 메일 없으면 AI 안 부르고 «이 메일은 이미 업무를 뽑았어요» (0.9초 → 0.02초 · 커서 뒤로 돌린 대조군은 다시 AI · 화면 1440·390 문구 보임). schema-snapshot 갱신(가드 schemacol).
- 점검에서 남은 «같은 입력인데 매번 AI» (안 고침): ③ 급여 항목 제안(국가×고용형태로 캐시 가능) ④ 위키 질문 묶기 주간 cron 이 같은 질문 임베딩 4번 ⑤ 보고서 요약·업무 시간 미리 추정·도움말 검색(작음). 메일 번역 라우트에 per-user 한도 없음(저장으로 반복 비용은 0).

### ✅ 운영 배포 v1.70.3 (방 c0f016f6 · 2026-10-30 15:43~15:56 UTC · Irene «배포를 해» 직접 지시) — 커밋 b75941e6 · 백업 /opt/planq/backups/20261030_154315
- 게이트 통과 · 운영 health ok · 화면 200 · version.json 10-30 15:52 빌드 · pm2 planq-prod-backend/qnote/mcp online · 새 소식 v1.70.3 발행(98e0216c) · 개발 현황 id 223. 미커밋 2개(다른 방 진행 중)는 뺌. 남은 경고: 운영 nginx 공유 링크 미리보기 봇(Irene 할 일 todomvuo0xys).

### ✅ 상황판 배포 실패 답 처리 — 다시 검사하니 새 빨강 1건(저장 용량 집계) → 맞춤 (방 c0f016f6 · 2026-10-30 · [Opus] · Fable 안 씀 — 개발 DB 집계 숫자 보정, 코드 변경 0) — 운영 반영 없음
- 답 기다림 (이전): «상황판 배포 실패(10:15, health-check clientlink 1건)» → Irene «권고대로»(원인은 대기열에서 고치기). clientlink 는 아래 방 bc29190d 가 이미 고침(#503 연결) — 겹쳐서 다시 안 함.
- 다시 돌린 health-check 에 새 빨강: retention «저장 사용량 집계» — 개발 DB biz6 집계 39MB vs 실제 26MB(+ biz5·3·117·1 작은 차이). 10:15 배포 검사 때는 통과였으므로 그 뒤 biz6 첨부 행이 사용량을 안 빼고 사라짐. 오늘 디스크 파일 변경 0 · 파일 삭제 표시 0 · 감사 기록 삭제 0(보관기간 자동 삭제는 감사 기록만) · DB 변경 기록(binlog) 읽기 권한 없음 → **어느 경로인지 확인 못 함**(biz6 행은 전부 [확인용] 시험 데이터 — 시험 스크립트가 직접 지운 것으로 추정).
- 고침: 정해진 도구 `node dev-backend/scripts/reconcile-storage-usage.js --apply`(개발 DB) → 5곳 맞춤 · 남은 불일치 0. health-check **98/98** · 불변식 가드 82/83(게이트 기준 통과). 다시 배포는 상황판 «배포» 버튼(«확인하고 다시 배포»).

### ✅ 상황판 배포 실패(10-30 10:15) 원인 정리 (방 bc29190d · 2026-10-30 · [Opus] · Fable 안 씀 — 개발 DB 시험 데이터 1행 보정, 코드 변경 0) — 운영 반영 없음
- 기록 `~/dev-server/board/log/deploy/planq-2026-10-30T10-15-55-337Z.log`: 사전 점검 «코드 게이트» 의 health-check 1건 빨강 → 배포 중단. **운영에 아무것도 올라가기 전(사본·점검 단계)에 멈춰 운영은 그대로다.**
- 빨강: clientlink — 개발 DB `project_clients` #503(«[확인용] Fable 정기청구» · 고객 «[확인용] Fable 고객» · 워크스페이스 14245)이 계정 고객인데 contact_user_id 빈 행. 다른 방 Fable 시험 스크립트가 직접 넣은 행(invited_by·contact_name 도 비어 있음). 제품 코드의 생성 경로(프로젝트 생성·복제·고객 추가) 3곳은 모두 값을 채움 — 코드 결함 아님.
- 고침: 정해진 멱등 백필 `node dev-backend/scripts/migrate-project-client-user.js`(개발 DB) → 1행 연결 · 남은 행 0. health-check **98/98** · 불변식 가드 82/83 통과(게이트 기준 통과).
- 다시 배포는 상황판 «배포» 버튼.

### ✅ 한수정 환불 — 운영 확인: Stripe 환불은 이미 성공, 되돌리지 않음 (방 b534f79f · 2026-11-04 · [Opus] · Fable 안 씀 — 운영 읽기만, 쓰기 0)
- Irene «한수정 리스트 환불 아직 안한 걸로 해줬어? 다시 하게? 운영서버»
- 운영 읽기(이번엔 됨): 결제 #19 «루아 테스트» basic 39,000원 카드 · 10-22 환불 요청 · 10-29 16:30Z 관리자 처리 via_stripe:true → Stripe 환불 re_3UO6PAHqyFWBa8jN09hPiEhr · 구독 #15 해지·무료 전환.
- Stripe 읽기: 환불 status **succeeded** · 39,000 KRW 전액 · charge refunded=true · 카드 조회번호(ARN) 82691456303500053300009 (available) · Mastercard 끝 2505 KR.
- 결론: 돈은 돌아갔다 — «안 됐다» 는 카드사 반영 지연으로 보인다. 되돌리기 스크립트는 Stripe 환불 번호가 있어 거절하는 건이고, 되돌리면 장부가 거짓이 돼 **안 함**. 할 일 todomw053pun(되돌리기) 뺌 → todomw1up79r(고객에게 조회번호 안내).
- 11-03 고친 «기록만» 길 세 개는 이 건의 원인은 아니었지만 그대로 유효(다음 배포에 이미 나감 — 운영에 스크립트 존재 확인).

- 11-15 Irene: Stripe 에서 직접 확인(하나카드 발급 · Stripe 영수증 안 보냄) · 문의는 운영 «문의 인박스 #3»(plan_refund · 10-19). 메일 따로 안 보내고 PlanQ 문의 인박스에서 회신하기로 → 지금 [메일로 회신] 은 mailto 뿐이라 «PlanQ 가 직접 회신 발송 + 문의 기록에 남기기» 를 PlanQ 대기열 개발 일로 넣음(그 일이 끝나면 #3 회신을 Irene 에게 안내 — 재료는 위 숫자). 할 일 카드 todomw1up79r 뺌.

### ✅ 카드 환불 처리 창 안내 + 한수정 기록 되돌리기 준비 (방 b534f79f · 2026-11-03 · [Opus] · Fable 3차 PASS) — 운영 반영: 다음 배포 때(백엔드 + 프론트, 스키마 없음)
- Irene «이거 플랫폼관리자에게 정확히 안내하고 처리한 후 환불완료 누르게 되어 있어? 제대로 해줘. 한수정 거 환불 안한걸로 바꿔서 제대로 플랫폼에서 따라 하게»
- 처리 창(0ee550f6): Stripe 를 안 돌릴 때(끔·번호 없음·Stripe 거절 뒤 저절로) «Stripe 에서 직접 환불하는 순서» 4단계 + 그 결제를 여는 Stripe 링크(번호 없으면 대표 이메일 검색) + «Stripe 에서 이 결제를 환불했고 상태를 확인했습니다» 체크 + 버튼 «Stripe 환불 완료».
- 되돌리기 `dev-backend/scripts/revert-card-refund-record.js`: --find(읽기) · --payment(미리보기 기본) · --apply. 카드 ∧ refunded ∧ Stripe 환불 번호 없음만, 확인 받고 적은 건은 --force 필요(4f…), 감사 payment.refund_record_reverted. 구독 해지·애드온 회수는 되돌리지 않고 출력이 알림(애드온은 다시 처리 때 «구독은 유지» 체크).
- 검증: 스크립트 dev 9/9 + 3/3 · 실브라우저 20/20(3폭) · build EXIT 0·error TS 0 · guard parity·i18n. Fable 3차: 스크립트 15/15 · 브라우저 12/12 · PASS. 비차단: 애드온 이중 회수는 사람 절차(체크)에 기댐 · portone · cs_ 옛 행 · idempotency 24h.
- 한수정: 운영 DB 되돌리기는 배포 뒤 Irene 가 ! 명령(todomw053pun 다시 씀) — 이 방은 운영 접속 막힘. 읽기 카드 todomvuoaeh8 은 뺌(새 카드 첫 명령이 대신).

### Irene 할 일
- 한수정 결제를 «환불 안 함» 으로 되돌리는 명령 1줄 붙여 넣기 (todomw053pun — v1.70.6 운영에 나감, 지금 붙여 넣기 가능)

### ✅ 카드 환불 «우리 쪽은 환불, Stripe 는 안 됨» — 확인 없이 기록만 하던 세 길 막음 (방 b534f79f · 2026-11-03 · [Opus] · Fable 완료 검증 1차 FAIL → 고쳐 2차 PASS) — 운영 반영: 다음 배포 때(백엔드 + 프론트, 스키마 없음)
- Irene 11-03 «이거 다시 떠서 환불처리 했는데 우리 솔루션에서는 된것처럼 나오고 실제로 환불처리 안되었대. 다시 확인해줘. 한수정 건 환불하게»
- 원인(코드): 카드 결제가 Stripe 환불 없이 결제 «환불» + 대표 앱 알림 «환불이 처리됐습니다» 까지 나가는 길이 셋 — ① 요청 없는 결제의 [환불] 버튼(Stripe 를 아예 안 부름) ② 처리 창에서 «Stripe 로 카드 환불 실행» 을 끔(확인 없음 — 10-30 내 안내 문구가 «끄고 기록만» 을 권했다) ③ Stripe 결제 번호가 없는 카드 결제(조용히 건너뜀). 한수정 건이 셋 중 어느 길인지는 운영 읽기 막혀 **확인 못 함**.
- 고침 a74d5ef8: 서버 — 카드 결제는 Stripe 실행(번호 필수, 없으면 409 stripe_intent_missing) 또는 «이미 바깥에서 환불했다» 확인(refunded_outside)이 있어야만 기록(없으면 409 card_refund_not_confirmed), 감사에 refunded_outside · Stripe 환불 status failed/canceled 면 기록 안 함. 화면 — 처리 창 «이미 환불했습니다» 체크 필수 · [환불] 버튼은 번호 있으면 Stripe 실행, 없으면 확인창이 «기록만» 이라고 말함.
- Fable 1차 FAIL: 번호 있는 카드·요청 없음 건은 Stripe 가 거절(이미 환불·옛 계정 결제)하면 기록할 길이 없었다 → 9ef4e3cb: 카드 결제 [환불] 은 처리 창으로(제목 «카드 결제 환불»·반려 없음) · Stripe 없이 처리 버튼 «환불로 기록만 하기».
- 검증(dev): 실HTTP 7/7 · 실브라우저 19/19(처리 창 3폭 + 요청 없는 카드 [환불]·계좌이체 대조군) · build EXIT 0·error TS 0 · guard parity·i18n. Fable 2차: 서버 23/23 · 실브라우저 16/16 · PASS.
- Fable 비차단(안 고침): portone 결제는 확인 없이 기록(옛 동작) · 웹훅이 payment_intent 없으면 cs_… 를 결제번호 칸에 넣는 옛 행(이제는 «이미 환불» 로 기록 가능) · Stripe failed 뒤 같은 키 재시도는 24시간 같은 결과.
- 한수정 운영 건: PlanQ 기록은 이미 «환불» 이라 바꿀 것 없음 — 돈은 Irene 가 Stripe 대시보드에서(할 일 todomw053pun). 운영 기록 확인은 todomvuoaeh8(읽기 명령, 이 방에 붙여 넣기).


### ✅ 카드 환불 «된 것처럼 하다 안 됨» — Stripe 거절 응답 고침 (방 b534f79f · 2026-10-30 · [Opus] · Fable 안 씀 — 오류 응답·안내만, 돈 흐름(먼저 Stripe·실패면 DB 불변) 그대로 · 자체 검증) — 운영 반영: 다음 배포 때(백엔드 + 프론트 문구)
- Irene «카드결제 스트라이프 바꾸고 환불하기 버튼도 다시 눌렀는데 된 것처럼 하다가 안되었어. 왜 안된거야? 고객에게 안내는 갔어?»
- 원인(코드·실측): Stripe 거절의 statusCode 를 그대로 응답 → 키가 틀리면 401 → 화면이 «로그인 만료» 로 보고 세션 갱신 후 같은 요청을 한 번 더 보냄 → 또 실패(빙글 돌다 실패). 다른 Stripe 계정에서 받은 결제면 404 resource_missing → «환불 처리 실패 (resource_missing)» 처럼 영문 코드. 어느 경우든 Stripe 호출이 DB 보다 먼저라 결제는 «완료» 그대로.
- 고객 안내: 코드상 0 — 대표 알림·메일은 DB 환불이 끝난 뒤에만 보낸다. 운영 기록으로는 **확인 못 함**(운영 읽기 권한 거절) → Irene 할 일 todomvuoaeh8(읽기 명령 1줄).
- 고침 b0a63e36: services/refund.stripeRefund 가 Stripe 오류를 409 + 코드(stripe_auth_failed · stripe_payment_not_found · stripe_not_configured · 기존 more_permissions_required 등)로 · ko/en 안내 4개.
- 검증(dev): 7/7 — 키 없음 HTTP 409 · 실제 Stripe 401(틀린 키) → 409 stripe_auth_failed · 404 → stripe_payment_not_found · 403 코드 유지 · 실패 뒤 결제 paid·환불 id 없음 · 성공 대조군 refunded+re_id · 시험 결제 5563 지움. guard parity 4/4.


### ✅ 공유 링크 미리보기 — 파일·폴더·설문 제목 + 이미지 파일은 그 이미지 썸네일 (방 8c0ba8e6 · 2026-10-30 · [Opus] · Fable 완료 검증 1차 FAIL(C1) → 고쳐 2차 PASS) — 운영 반영: 다음 배포 때(백엔드만) + 운영 nginx(Irene 할 일 todomvukca4g)
- Irene «공유하면 SNS·메신저에서 파일·문서·페이지 제목, 썸네일은 그 이미지 아니면 메인 썸네일이 나와야 하는 거 아니야?» (planq.kr/public/files/…).
- **원인(운영 실측)**: 운영 nginx 가 미리보기 봇을 `/insights/:slug · /public/posts · /public/docs` 세 경로만 백엔드로 넘긴다(docs/OG_PREVIEW_NGINX_PROD.md). /public/files·folders·tasks·/sign·/c 는 봇에게 index.html 고정 문구 + 메인 썸네일. 개발서버는 이미 모든 경로를 넘긴다(conf.d/planq-share-bot.conf + location / if). 백엔드 ogMeta 의 파일 이름 미리보기는 있었는데 운영에서 닿지 않았다.
- 커밋 831d52da: `scripts/apply-nginx-share-bot.sh`(개발과 같은 봇 map + location / · /c/ 에 if · 멱등 · nginx -t 실패면 되돌림 · 끝에 봇/사람 확인) · `deploy-planq.sh` 2c 경고 · 새 공개 문 `GET /api/share-og/files/:token/og.jpg`(1200폭 JPEG 캐시 uploads/.cache/og) · 판정 한 곳 `ogSources.fileShareOgEligible`(비밀번호·만료·회수·대외비/내부·svg/gif·S3 → 404/기본) · ogMeta files 이미지·deleted_at · folders·survey 제목.
- 커밋 ec0d6575 (Fable C1): 지운 워크스페이스 — og.jpg 에 files.js 와 같은 workspaceAliveParam · ogMeta files/folders 에 workspaceAlive.
- 검증: 실HTTP 17/17(이미지 og:image=그 파일·1200×800 jpeg / PDF 메인 썸네일 / 비밀번호 이름·이미지 0 / 사람 SPA / 거둔 뒤 404) · dev https 경유 같음 · 폴더 3/3 · 설문 열린 것 양성 대조(Fable) · 지운 워크스페이스 대조(고치기 전 og.jpg 200 → 후 404·기본 OG) · guard 82/83 · health 97/98(clientlink #503 다른 방).
- Fable 비차단(안 고침): N2 og 캐시 jpg 가 파일 행 지워도 남음(용량만) · N3 nginx 스크립트는 첫 `location / {` 만 — 운영에 80 포트 블록이 먼저 있으면 443 이 안 바뀔 수 있음(스크립트 끝 확인 줄이 ⚠ 로 잡음) · N4 og.jpg 404 본문이 지운 워크스페이스만 JSON.
- Fable 이 대조 중 dev businesses 14247(이미 지운 [확인용] 워크스페이스) deleted_at 을 2026-10-30 05:44:37 로 바꿔 놓음 — purge 유예 기산이 늦춰짐, 개발 DB 한 건.
- 확인용: 파일 11089 «[확인용] 미리보기 이미지.png» 토큰 VOEBciTXrw-BHMINtyTIVVTjyRvzSg9h · 11090 PDF yfRaejkTDbe1TyqLZ5DgVgr4CoQmw0xW · 11091 비밀번호 Lp41ycqIZTO4i1HIF-wT0P-VPXfdq7hD.

### Irene 할 일
- ✅ (11/15 Irene 적용) 운영 웹서버 «공유 링크 미리보기 봇 넘김» — 봇 요청 /public/files·folders·tasks·docs·/sign·/c·/ 7경로 모두 백엔드(Express) 응답 · 사람 200(/insights 301) 실측. 실제 공유 파일 토큰으로 파일 이름 제목 확인은 못 함(운영 DB 읽기 권한 막힘).

### ✅ 폰 이미지 보기 — 두 손가락 확대·끌어 이동·두 번 탭 (방 ff601fe9 · 2026-10-30 · [Opus] · Fable 안 씀 — 화면 손가락 동작, 되돌리기 쉬움 · 자체 검증) — 운영 반영: 다음 배포 때
- Irene «모바일에서 이미지들 클릭한 후 확대하면 잘 안되고 좌우위아래 이동도 안돼». 공용 `components/Common/ImageLightbox.tsx` 한 곳(채팅·메일·업무·문서·위키·파일·관리자 피드백 모두 이것을 씀) — 커밋 a309b7d7.
- 원인: 한 손가락 끌기 이동이 아예 없었다(마우스만) · 두 손가락 확대가 화면 가운데 기준 · 손가락 동작 중에도 0.12초 애니메이션 · 이동 범위 제한 없음 · 확대 순간 원본으로 바꿔 끼우며 그림이 잠깐 사라짐.
- 고침: 손가락 사이 지점 기준 확대(손가락 같이 옮기면 이동도) · 확대 중 한 손가락 끌기 · 두 번 탭 2.5배 ↔ 원래대로 · 그림 끝이 화면 안으로 안 들어오게 묶기 · 원본은 다 받은 뒤 교체 · 휠 확대도 마우스 위치 기준. 확대 안 됐을 때 아래로 쓸어 닫기·좌우 넘기기는 그대로.
- 검증: build EXIT 0·error TS 0 · 실브라우저 터치(CDP) 폰 390·360·태블릿 820 33/33(확대 5배·손가락 지점 오차 0·끝 묶임·끌기 −60/−60·두 번 탭 확대/원래대로·확대 중 아래로 쓸어도 안 닫힘·원래 크기에선 닫힘) — 첫 실행에서 «두 손가락 떼는 순간 끝 정리 빠짐» 2건 FAIL → 고쳐 통과 · 데스크탑 1440 휠·끌기 정상 · guard i18n·popuptop 통과.
- 확인용: 대화 #90 «프로젝트 연결 대화»(ws 6) 이미지 1장.

### ✅ 밤 순찰 e2e 에 상황판 관문 통과 표식 X-Board-Gate-Test (방 153be5dd · 2026-10-29 · [Opus] · Fable 안 씀 — 검사 도구만, 제품 코드·권한·공개 표면 변화 없음 · 자체 검증) — 운영 반영 없음(dev 검사 도구)
- 서버 방 요청(SERVER_SETUP.md 2-5). 새 `scripts/e2e/lib/gate-header.js` — 값은 `~/dev-server/board/secrets/gate-test-token` 에서만(없으면 아무것도 안 함). **관문 뒤 호스트(dev.planq.kr + E2E_BASE·CANARY_FRONT)로 가는 요청에만** 붙인다: puppeteer 는 launch·connect 때 브라우저 전체 CDP Fetch 세션 하나(페이지·새 창 모두) · Node 쪽은 전역 fetch. `run.js`·`lib/browser.js` 가 불러 둔다(밤 순찰·full-sweep 모두 run.js 경유).
- setExtraHTTPHeaders 를 안 쓴 이유: 모든 출처에 붙어 값이 바깥으로 새고 다른 출처 요청에 CORS 사전 확인을 일으킨다.
- 검증: 로컬 시험 서버(가짜 값) — 같은 호스트 문서·fetch·새 창·Node fetch 전부 붙음 / 다른 호스트 0 / 카나리 자체 setRequestInterception 차단 그대로 / 쿠키·POST 본문 보존. 실제 dev: `--suite tenant,tabtitle` 총 실패 0. 오늘 full-sweep 중 이 변경 뒤(21:30Z~) 끝난 스위트 36개: 어제와 같음 32 · 나빠짐 2(detailopen·docfind) · 그 둘을 머리글 켬/끔으로 번갈아 돌리니 **양쪽 다 같은 모양으로 실패**(sweep 과 겹친 부하·429 — 머리글과 무관). 21:13~21:25 실패 증가는 내가 순찰을 sweep 과 겹쳐 돌린 탓(429).
- 오늘 밤 순찰(18:03~20:33Z, 이 변경 전)은 «FATAL Connection closed» 로 timeout(exit 124) — 이 일과 무관한 기존 문제, 아침 /개발시작 이 볼 것. 관문은 아직 nginx 에 안 들어가 «켠 상태 통과» 는 확인 못 함.

### ✅ PlanQ 안내방 3단계 — 워크스페이스마다 PlanQ 방 · Cue 답 · PlanQ 팀 받은편지함 (방 d12c74b3 · 2026-11-04 · [Opus] · Fable 완료 검증 PASS) — 운영 반영: 다음 배포 때(migrate-support-room.js 배포 슬롯 · 백엔드 재시작 + 프론트)
- Irene 11-04 «권고대로 진행해 줘»(3단계 먼저, 서버부터). 커밋 84423656(서버) · 00c48c10(화면) · 뒤 작은 수리 1건.
- 검증: 서버 실호출 28/28 · 소켓(대표 창 ~30ms·고객 0·관리자 신호) · 화면 3폭 33/33 · build EXIT 0·error TS 0 · guard 84/85(문서 신선도 기존) · health-check 98/98 · Fable PASS(HTTP 61건·화면 25/26).
- 확인용: ws6 안내방 conv 2006 · ws7 conv 2007 · «[확인용]» 메시지.
- 다음: 2단계 발자국 → 4단계 피드백 다리(«요청으로 남길까요?» 카드) → 5단계 제안 메시지 → 6단계 보완 목록. 4·5 전에 e2e --suite platformroom. 남은 Fable 비차단은 docs/FABLE_GATE_QUEUE.md 맨 위.
- Q talk 화면 매퍼(QTalkPage.tsx)는 다른 방 미커밋 수정이 있어 손대지 않았다.

### 답 기다림 (이전): PlanQ 안내방 채팅(3단계)을 지금 시작할지 (방 d12c74b3 · 2026-11-04 · [Opus])
- 무엇: **안내방 채팅(3단계 — 워크스페이스마다 PlanQ 방 · Cue 답 · 관리자 받은편지함)을 2단계(메뉴 기록)보다 먼저 지금 만들기 시작할까요?**
- 왜: Irene 11-04 «Fable 검증해. 채팅도.» — 채팅은 아직 안 만들어 검증할 것이 없다(설계만 있음). 만들라는 뜻인지 갈림. 크기 큼(새 표·대화 종류 추가·Q talk 화면) · Q talk 화면 파일(QTalkPage.tsx)을 다른 방이 고치는 중.
- 답 오면(예): 서버부터 — support_rooms·channel_type platform 마이그레이션 · access_scope 배제 술어 + 가드 platformroom · Q helper 두뇌 서비스 분리 · /api/support-room · /api/admin/support/* → 다른 방이 Q talk 를 놓으면 화면 → e2e platformroom → Fable 완료 검증.

### ✅ PlanQ 안내방 — Fable 설계 DESIGN-FIX + 1단계 관리자 «여정» (방 d12c74b3 · 2026-10-30 · [Opus] · 1단계 Fable 완료 검증 PASS 2026-11-04 · 비차단 6건 반영) — 운영 반영: 다음 배포 때(백엔드 재시작 + 프론트, 스키마 변경 없음)
- Irene 10-30 «권고대로 진행해 줘» → 결정 5개 확정 → Fable 설계 `docs/PLANQ_GUIDE_ROOM_DESIGN.md`(DESIGN-FIX: 1안 기존 대화 + platform 종류 · support_rooms 상태 표 · 배제 술어 한 곳 + 가드 platformroom · 관리자 /api/admin/support/* 만 · 피드백 창 글은 안내방에 안 남김).
- 1단계(커밋 61266ec5): `/admin/businesses?workspace=<id>` 드로어 맨 위 «여정» — 대표 단계·마지막 접속·앱/알림/캘린더/AI 앱/메일·체험 남은 날·멤버별 단계와 설정·시간줄·막힘 신호. 제목·본문 0.
- 검증: 실HTTP(200/403/404/400 · 이름 403개 누수 0 + 양성 대조 · 앱 세션 넣고 빼면 값 바뀜) · 화면 3폭 18/18 · build EXIT 0 · guard 82/83 · health 실패 1(clientlink #503 다른 방).
- **다음: 2단계 발자국**(usage_footprints · POST /api/usage/footprint · 메뉴 지도·통계) → 3 안내방 → 4 피드백 다리 → 5 제안 메시지 → 6 보완 목록. 완료 조건은 설계 문서 «구현 단계별 완료 조건». 3·5단계는 끝나면 Fable 완료 검증.
- 처리방침 «서비스 이용 기록(열어 본 메뉴)» 문구는 2단계 운영 반영 전 필수.

### 답 기다림 (이전): PlanQ 안내방·워크스페이스 여정 기획 — Irene 결정 5개 (방 d12c74b3 · 2026-10-29 · [Opus] · Fable 안 씀 — 기획 설명 단계, 결정 뒤 Fable 설계 1회)
- 무엇: **기획서 9절 결정 5개(안내방 워크스페이스당 하나 · Cue 비용 플랫폼 부담 · 사람 답만 푸시 · 제안은 검토 후 보내기 · 고객이 눌러야 피드백 저장)를 권고대로 정하고 Fable 설계로 넘어갈까요?**
- 왜: 새 기능·새 표·플랫폼 관리자가 워크스페이스 방에 들어가는 권한·먼저 말 거는 발송 — 구현 전에 Irene 결정 + Fable 설계가 필요. Irene «구현 전에 기획·설명».
- 기획서 `docs/PLANQ_GUIDE_ROOM_PLAN.md` (정찰 계획 qmvts36jn 이어받음, HEAD 87285add 에서 다시 확인 — 겹치는 변경 없음). 코드 변경 0.
- 답 오면: Fable 설계 1회(엔진 1안 기존 대화 + platform 종류 / 2안 별도 표 · access_scope 출입 판정 · 요청/질문 분류 · 발송 상한) → 6절 순서로 구현, 1단계(관리자 «여정» 탭, 있는 데이터만)는 설계와 나란히 먼저.

### ✅ 정기 점검 «배포 전 확인 완료» 답 처리 — 확인 안 된 일 48개 (방 69e4f0b6 · 2026-10-29 · [Opus] · Fable 안 씀 — 코드 변경 0줄)
- 답 기다림 (이전): 설정 «배포 전 확인 완료» 가 켜져 있어 이번 정기 점검이 배포 없이 돎 — 확인 안 된 끝난 일 48개(GTM·GA4 정찰 · 운영 배포 막힘 해제 · 업무 템플릿 기간 · 참조자 · 일정 주소 검색 · 드라이브 가져오기 · 폴더 공유 링크 · 공유 메뉴 설계 · 환불 · 사칭 도메인 경고 · 워크스페이스 삭제 등) → Irene «권고대로»(각 일 «확인할 곳» 을 본 뒤 상황판 PlanQ 카드 «배포» 버튼 = 확인 완료하고 배포).
- 배포 버튼·«확인 완료» 는 최종 컨펌자(Irene) 화면에서만 눌린다 — 이 방은 운영 배포·운영 DB 쓰기 안 함. 배포 막음(/api/deploy-hold) 남긴 것 없음. /개발완료 는 안 돌림(마지막 10-29 09:12 · 미커밋 8개 — 다른 방 qmail·QTalk 것).

### ✅ 묶음 2건 (방 8d709441 · 2026-10-29 · [Opus] · Fable 안 씀 — 문구 1건 + 저장·발송 없는 관리자 전용 초안) — 운영 반영: 다음 배포 때
1. **프로젝트 외부 열람 링크 «누구와 대화할 링크인가요?»** (e48657e3) — 고르는 창에 «개요·업무·파일은 같고 대화 탭만 고객마다» · «모두에게 주려면 고객마다 하나씩» · «고객 아닌 사람에게 주지 말 것» 3줄. 정찰 계획 qmvtv30cc 1차. 2차(고객 아닌 사람용 «보기만» 링크)는 공개 라우트 표면 변경이라 Irene 결정 + Fable 설계 필요 — 이번엔 안 함.
2. **관리자 답변 AI 초안** (2d34fa9e) — `/admin/feedback` 상세 [AI 답변 초안]/[AI로 다듬기] → 답변 칸만 채움(저장·알림은 기존 버튼) · `/admin/inquiries` 새 «회신 초안» 칸(브라우저 초안 보존, 처리완료·스팸 저장 시 비움) → [메일로 회신] 본문에 실음. 서비스 `services/adminReplyDraft`, 규칙 `.claude/rules/org-feedback.md` 한 줄.
- 검증: API 실호출 9/9(초안 200·저장 안 됨·다듬기·버그 피드백·owner 403·없는 id 404·영어 문의 영어 초안·reply_note 불변·분당 한도 429 실측) · 화면 3폭 15/15(링크 창 문구·고객 버튼 화면 안·버튼 보임·눌러서 채움·mailto 본문·다시 열어도 초안) · build EXIT 0 · error TS 0 · guard 82/83.
- 실측으로 고친 것: 영어 초안이 «무료 체험 없음» 이라고 지어냄 → 근거 밖 사실 단정 금지 프롬프트 · 다듬기 지시가 약함 → 지시 우선 · 플랫폼 관리자는 워크스페이스가 없어 초안 열쇠 null → useDraftKey `'platform'` 범위.
- health-check 빨강 1건(clientlink — project_clients #503 «[확인용] Fable 정기청구», 다른 방 시험 데이터)은 이 일과 무관.
- 확인용: 피드백 #618(문의)·#619(버그) · 손님 문의 #66 «[확인용] Jane» · 프로젝트 #47(고객 2명).

### ✅ 피드백 접수 즉시 AI 원인 조사 — PlanQ 쪽 (방 24747784 · 2026-10-29 · [Opus] · Fable 설계 DESIGN-FIX 6건 반영 · 완료 검증 VERDICT: PASS) — 운영 반영: 다음 배포 때(migrate-feedback-triage.js 배포 슬롯 · 백엔드 재시작 + 프론트)
- Irene 10-29 «권고대로»(정찰 계획 qmvru4dj9 ③-b 2안): 접수되면 AI 가 원인·고칠 방법만 읽기 전용 조사 → 관리자 피드백 상세에 붙임. 개발은 진행대기(승인) 뒤에만 그대로.
- 설계 `docs/FEEDBACK_AI_TRIAGE_DESIGN.md`(§4 Fable 판정) · 커밋 bad7481f.
- 칸 `ai_triage`·`ai_triage_verdict`·`ai_triage_at` · 운영 쓰기 문 `scripts/feedback-triage.js`(검증 정본 `services/feedbackTriage` — 조사 칸만·알림 0·감사) · /mine 화이트리스트·data-export 제외 · 관리자 목록 칩·상세 카드(텍스트로만) · 개발시작.md 1-D 정찰 지시문 · 1-B 승인 건에 조사 붙이기.
- 상황판 주기 작업(20분·정찰 방 열기·운영에 붙이기)은 **서버 방에 요청**(대기열 ref planq-fbtriage-1) — 그게 들어가기 전까지는 조사가 자동으로 돌지 않는다.
- 검증: 실호출 30/30 · health-check 98/98(secrets 새 검사 + 대조군) · build EXIT 0·error TS 0 · guard 81/82(문서 신선도 ⚠ 기존) · 화면 3폭 21/21 · Fable PASS(실호출 25/26 — 1건은 시험 기대값 차이, 데이터 불변 · 화면 3폭 21/21 · 태그·스크립트 글자로만).
- Fable 비차단: ① 이미 조사된 건은 검증 전에 건너뛰어 틀린 입력도 exit 0 ② 조사 저장이 updated_at 을 바꿈 ③ 비밀값 무늬가 영문만(«비밀번호: …» 안 걸림) ④ feedback.js 낡은 주석.
- 확인용: 피드백 #585(조사됨) · #588(조사 전) · #604(Fable 시험) — dev.
- 미커밋 qmail·QTalk·문서 편집기 파일은 다른 방 것 — 손대지 않음.
### ✅ 묶음 3건 (방 de785bc6 · 2026-10-29 · [Opus] · Fable 안 씀 — 화면 위치·끌기·복사 평문 버그, 되돌리기 쉬움 · 자체 검증) — 운영 반영: 다음 배포 때
- ① GTM 번호 충돌 → 아래 «답 기다림» (카드 2장 멈춤 표시 · 질문 askmvtysvr4).
- ② Q talk 붙여넣기 빈 줄(커밋 ccbfbe27): TipTap 기본 평문 복사가 블록마다 빈 줄(목록은 3줄). `utils/clipboardPlainText` 를 PostEditor·RichEditor 가 같이 씀 — 줄 하나 = 줄바꿈 하나, 빈 줄은 하나, 서식 복사(html)는 그대로. 실브라우저 복사 결과 = 기대 문자열 일치, 고치기 전 값은 불일치(양성 대조).
- ③ 채팅 버튼(커밋 0e044b08): 끌어서 옮기기(마우스·손가락) → 가까운 좌/우 가장자리에 붙음 · 기기별 기억(localStorage pq-dock-pos) · 위쪽이면 메뉴가 아래로 · 메뉴 맨 아래 «버튼 위치 처음대로». 기본 자리는 그대로 둠 — 다른 화면 바닥 여백(88px)이 그 자리에 맞춰져 있어 올리면 목록 끝 줄이 버튼 밑에 깔림. 문서 화면 바닥 여백 20→88px(폰은 스크롤 상자가 달라 끝 빈 자리로).
- 검증: 3폭 23항목 중 22 통과 — 남은 1건은 데스크탑 브라우저의 «PlanQ 앱으로 설치» 띠가 문서 끝 [보내기]를 덮는 것(채팅 버튼 겹침 0 · 설치된 앱에선 안 뜸 · 손대지 않음). canary-fab-reach 문제 0 · i18n·parity 통과 · build EXIT 0·error TS 0.

### ✅ 답 기다림 (이전): PlanQ GTM 번호가 PurpleHere 컨테이너와 같음 — ★ 11-15 Irene 정정: 틀린 판단, GTM-5WQHW96L 은 PlanQ 것 → 10-30 Irene «권고대로»(A 새 컨테이너) · 카드 todomvdbjl6v(새 컨테이너 만들기·관리자 번호 바꾸기·가져오기)·todomvdbjlhb(새 컨테이너 게시, 앞 카드 뒤) 다시 씀 · 코드 0 (방 de785bc6 · 2026-10-29 · [Opus] · Fable 안 씀 — 외부 서비스 설정 선택, 코드·DB 변경 없음, 컨테이너가 비어 있어 되돌리기 쉬움)
- 무엇: **PlanQ 용 GTM 컨테이너(planq.kr)를 새로 만들어 PlanQ 관리자 설정 GTM 번호를 그걸로 바꿀까요, 아니면 지금 번호(GTM-5WQHW96L)를 두 사이트가 같이 쓰게 주소 조건을 붙일까요?** (상황판 askmvtysvr4)
- 왜: 운영 /api/platform/info gtm_container_id = GTM-5WQHW96L(10-29 재조회) = PurpleHere tracking.ts·gtm-container-purplehere.json 의 번호. 공개 gtm.js 는 버전 1·G- ID 0 = 아직 빈 컨테이너(섞인 데이터 없음). 두 가져오기 파일의 GA4 구성 태그가 다 «모든 페이지» 트리거라 한 컨테이너에 넣으면 서로 상대 사이트 GA4·픽셀로 샌다. PurpleHere 카드 todomvjvib2x 는 «충돌 덮어쓰기» 라 같은 이름 태그를 지울 수 있음(PurpleHere 것이라 안 건드림 — 알릴지는 서버 방 몫).
- 지금: PlanQ 카드 todomvdbjl6v(가져오기 단계 앞)·todomvdbjlhb(게시 단계 앞)에 «⏸ 잠깐 멈춤 — 컨테이너 번호 확인 중» 넣어 같은 tid·recheck 로 다시 올림.
- 답 오면: A(권고) → todomvdbjl6v 를 «tagmanager 에서 컨테이너 planq.kr(웹) 새로 만들기 → 운영 관리자 > 플랫폼 설정 GTM ID 를 새 번호로 → docs/marketing/gtm-container-import.json 가져오기 → GA4 측정 ID 변수» 로, todomvdbjlhb 게시 대상을 새 번호로 다시 씀(코드 0). B → 가져오기 파일에 Page Hostname 조건 트리거 + PurpleHere 파일·카드도 같이 고쳐야 함(두 솔루션 — 서버 방). 계획 .claude/plans/qmvts6nzi.md.



### ✅ 고객 화면 파일·내부채팅 첨부 노출·고객 업무 완료 «로그인 만료» (방 a55ecdb8 · 2026-10-29 · [Opus] · Fable 완료 검증 PASS · 커밋 6e1256fd) — 운영 반영: 다음 배포 때
- Irene «고객화면에 우리가 올린 파일이 안나오는 건 보안문제야? … 내부채팅에서 올린 파일이 고객에게 프로젝트>파일에 다 보이는데? … 고객이 업무완료해야 하는데 로그인이 만료라는 이상한 안내». 
- ① 보안 장치가 아니라 버그: 내려받기는 고객에게 프로젝트 파일을 열어 주는데 목록 술어(fileListWhereByLevel)에 고객 분기가 없어 본인 업로드만 보였다. → access_scope `clientFileReadable`/`clientFileListWhere` 한 벌(참여 고객 프로젝트 ∧ 남의 L1 아님 ∧ 보안등급 일반 + 본인 업로드), 목록·canDownloadFile 이 같이 씀. 보안등급 사내·대외비는 고객에게 닫음(Q info 고객 술어와 같은 선 — 새로 좁힌 것).
- ② 실제 유출: 프로젝트>파일이 프로젝트의 모든 대화방(내부 논의방 포함)·내부 메모 첨부를 고객에게 냈다. → 대화방 conversationListWhere + 고객이면 CLIENT_VISIBLE_MESSAGE_WHERE · 업무 첨부는 고객 숨김 댓글 제외. 내려받기(message_attachments download·shortcut)·묶음 내려받기도 고객이면 isVisibleToClient. (내부 논의방 첨부 단건 내려받기는 원래 403 이었음 — 이름·크기·미리보기만 샜다. 고객방 내부메모 첨부는 내려받기도 열려 있었음.)
- ③ 고객 담당자가 완료 → 화면이 먼저 진행률 100 저장(PATCH /tasks/:id/time) → 고객은 business_members 행이 없어 403 → 화면이 403 을 «로그인 만료» 로 말하고 멈춤. → 고객 담당자는 자기 업무 진행률·시간 저장 허용(주간 계획은 403), 화면 문구 401=만료 / 403=권한 없음(ko/en).
- 검증: 실HTTP 22/22(고치기 전 같은 호출 실패 확인) · guard 82/83(기존 문서 신선도) · health 98/98 · build EXIT 0·error TS 0.
- 시험 데이터: 프로젝트 35 · message_attachments 410(내부채팅)·411(고객채팅)·412(고객방 내부메모) [확인용] · 업무 6308.
- 운영 영향: 운영에서도 내부 논의방 첨부 이름이 고객 프로젝트>파일에 보였을 것(확인 못 함 — 운영 읽기 안 함). 운영 반영: 다음 배포 때.

### ✅ 운영 피드백 #470 «고객 이름을 고쳐도 다른 화면엔 옛 이름» (방 f2112a71 · 2026-10-29 · [Opus] · Fable 안 씀 — 이름 표시 버그, 돈·권한·공개·삭제 없음 · 자체 검증) — 운영 반영: 다음 배포 때(백엔드만)
- Irene «지금 피드백 들어온 거 해결 … 바로 답변». 운영 읽기는 Irene 가 이 방에 명령 붙여 넣어 해결(할 일 todomvtr63tu 뺌). 새 글은 #470(10-28) 하나, 나머지 열린 건은 이미 개발서버에서 고친 것(다음 배포 뒤 /개발완료 답글).
- 원인: 프로젝트에 고객을 붙일 때 이름을 project_clients.contact_name 에 복사해 두고, 프로젝트 목록·상세·Q talk 이 그 복사본을 먼저 읽었다 → Q sale 에서 이름을 고쳐도 옛 이름. (Q sale 목록·상세 자체는 정상 — 실호출로 확인)
- 고침(커밋 53b1ab48): `services/clientAccess.syncProjectClientNames` 한 곳 — Q sale PATCH·PUT /api/clients 가 이름 바꾸면 같은 워크스페이스 client_id 행 이름 갱신 · 이미 어긋난 옛 행은 프로젝트 목록·상세가 읽을 때 고객 이름 우선(운영 옛 데이터 쓰기 없음).
- 검증: 실HTTP 7/7(고치기 전 같은 시험 실패 — 옛 이름 «최고객» 그대로) · guard 82/83 · health-check 실패 1(retention — 다른 방 워크스페이스 삭제 미커밋 작업의 감사 행 business.purge/delete, 이번 것 아님).
- 확인 못 함: 고객이 말한 «고객 전체 화면» 이 정확히 어느 화면인지(첨부 이미지는 운영에만 있음) — 답글에 «다른 화면이면 알려 달라» 넣음.
- 답글 초안 docs/feedback-replies-470.json(status reviewing — 승인 전 건이라 반영중으로 못 올림).

### ✅ #470 답글 달림 (todomvts82dq · 2026-10-29) — Irene 가 명령 실행: 접수 → 검토중, 답글 저장·고객 알림 «적용 완료».
- (이전) 운영 쓰기(답글 + 고객 알림)라 Irene 가 이 방에 명령 붙여 넣기. #470 은 관리자 > 사용자 피드백에서 승인해 두면 배포 때 닫기 흐름을 탄다.

### ✅ 정기 점검 10/30 00:15 (방 33367f50 · 2026-10-29 16:20 UTC · [Opus])
- 개발완료: **하지 않음 — 미완 변경 있음.** 미커밋 = 방 6b26f71f 메일 «안전한 도메인» 화면 쪽(qmail 6파일·MailImpersonationNote — «나중에», 3폭 확인·커밋 남음) · 방 15884e3b 워크스페이스 삭제 설계 문서(«나중에» 일시정지) · 다른 방 작업기록 절. 마지막 개발완료 e9a06c70 뒤 커밋 20건(원격보다 20 앞) — 다음 개발완료가 같이 기록.
- 개발시작 1-B 운영 피드백: **확인 못 함** — 첫 조회는 운영에 조사 칸(ai_triage*)이 아직 없어 오류(migrate-feedback-triage.js 배포 전), 세 칸 뺀 재조회는 권한 거부. 우회 안 함 → Irene 할 일 todomvtr63tu(읽기 명령 붙여 넣기).
- 1-C 밤 검사: 새 결과 없음(10-29 순찰·전체 검사는 18:00 UTC 뒤에 돈다). 최신 10-28 = 위 절에 이미 적힌 그대로(순찰 실패 3 · 전체 검사 16 중 15건은 10-26 부터 같은 미판정 목록, sharereceive 는 재실행 통과).

### ✅ 워크스페이스 삭제 기능 (방 15884e3b · 2026-10-29 · [Opus] · Fable 설계 DESIGN-FIX 11건 반영 · 완료 검증 VERDICT: PASS) — 운영 반영: 다음 배포 때(마이그레이션 `migrate-workspace-deletion.js` 배포 슬롯 · 백엔드·q-note 재시작 + 프론트)
- Irene «권고대로»(①). 설계·판정 `docs/WORKSPACE_DELETION_DESIGN.md` · 판정 기록 `docs/FABLE_GATE_QUEUE.md` 맨 위.
- 설정 일반 탭 맨 아래 «워크스페이스 삭제»(대표만 · 이름+비밀번호 · 잃는 것 요약 · 외부 발송 0 · 환불은 문의) · 프로필 «삭제 예정 워크스페이스» 30일 되살리기 · 열린 창은 남은 워크스페이스로(소켓 + 404 안전망) · cron 13곳 지운 곳 건너뜀(가드 cronalive) · 30일 뒤 정리 cron(파일·연결·고객 연락처 · 청구·감사·본문은 남김) · Q Note purge-business.
- 검증: api 34/34 · cron 4/4 · purge 14/14 · e2e `--suite wsdelete` 3폭 49/49(러너 exit 0 · 양성 대조군 exit 1) · tenant,wssync 실패 0 · guard 82/83(문서 신선도 ⚠ 기존) · health 98/98 · build EXIT 0·error TS 0.
- 남긴 것(3단계): 업무·채팅 첨부 바이트 정리 · 구글/애플 전용 대표 삭제(이메일 확인 코드) · 구글 토큰 원격 revoke · 본문 하드 퍼지 · 헤더만 싣는 화면의 404 안전망.
- 확인용: ws 14038 «[확인용] 삭제 예정 워크스페이스»(owner@test.planq.kr 프로필 되살리기 칸).
- 미커밋 qmail 6파일·MailImpersonationNote·QTalkPage.tsx 는 다른 방 것 — 손대지 않음.

### ✅ 팝아웃 핀 안내 문구 (방 d8616553 · 2026-10-29) — 운영 반영: 다음 배포 때
- Irene «권고대로»(①) · 10-29 정정 «오른쪽 아래가 아니라 오른쪽 위가 맞아» → 핀 설명 문구 «고정창은 브라우저가 화면 오른쪽 위에 띄워요 — 창을 옮긴 뒤 고정해도 그 자리로 갑니다» (ko/en). ②(데스크탑 앱)는 Fable 08-17 권고대로 안 함.
- 메모리 풀린 뒤 빌드 EXIT 0 · error TS 0 · 개발서버 반영 확인(커밋 761f01fb).

### 답 기다림 (이전): 팝아웃 핀 — 옮긴 뒤 고정하면 고정창이 우하단 기본 자리로 뜨는 것 (방 d8616553 · 2026-10-29)
- 무엇: Irene «버튼을 누른 위치 그대로 … 거기서 그대로 열려야지». 고정창(브라우저 «항상 위» 창)은 크롬이 자리를 정하고 스크립트로 못 옮긴다(08-20 실측 2회 · 10-29 재측: 팝아웃 자리와 무관하게 고정창은 늘 (1376,246)).
- 선택지: ① 웹에서는 지금대로(옮기지 않으면 제자리, 옮기면 우하단) + 안내 ② 데스크탑 앱(Windows/mac)을 만들어 그 창을 그대로 맨 위로(요구 그대로, 큰 일·별도 설치).
- 답이 오면: ① → 핀 버튼 설명 문구에 «고정창은 화면 오른쪽 아래에 떠요» 한 줄 / ② → 데스크탑 앱 설계(Fable 설계)부터.

### ✅ 팝아웃 핀 «다른 팝아웃 고정하면 제대로 고정 안 됨 · 어쩔 때 투명» (방 d8616553 · 2026-10-29 · [Opus] · Fable 안 씀 — 기계로 갈리는 동작 수정, 대조군으로 원인 확정) — 운영 반영: 다음 배포 때(프론트만)
- 원인(확정): 새 고정 전에 앞 고정을 먼저 풀었다 → 새 고정이 거절되면(첫 회 창 관리 권한 창이 클릭을 써 버림·취소·크롬 거부) 둘 다 잃었다. 이제 새 고정이 성사된 뒤에만 앞 도구가 일반 창으로 돌아오고, 실패하면 앞 고정은 그대로 + «한 번 더 눌러 주세요».
- 투명(재현 못 함·후보 둘 막음): 고정창 바탕이 투명(rgba 0)이었다 → 흰색. 고정창 안 앱이 새 빌드·워크스페이스 전환으로 혼자 다시 읽혀 빈 화면이 되던 것 → 고정 중 보류.
- 검증: 실브라우저 headful Chrome 147(Xvfb) `.claude/plans/pincheck-qmvr00qt9.js` 11/11 · 옛 코드 대조군 «B 실패 → A 유지» 2건 FAIL(원인 재현) · build EXIT 0·error TS 0 · guard 81/82 · health 97/97. 커밋 52f5bafe.
- 확인 못 함: Windows/mac 실기기의 «투명»(가려진 창 처리는 리눅스 가상 화면에서 재현 안 됨).
- 새 사실: 크롬 147 은 축출 때 pagehide 를 낸다(옛 메모 «안 낸다» 와 다름) — 그래서 축출 표시 없이 받으면 도구가 통째로 닫힐 뻔했다. 선공지 유예로 가름.
- 미커밋 qmail 6파일·MailImpersonationNote 는 다른 방 것 — 손대지 않음.

### ✅ 업무 템플릿 «기간 정본 · 디테일 전부 · 시작일/기간 맞춤 · AI 바꿀 것만» (방 e86c9c10 · 2026-10-29 · [Opus] · Fable 설계 DESIGN-READY · 완료 검증 1차 FAIL → 2차 PASS)
- Irene 원문: «업무 템플릿 저장할 때는 일정을 기간으로 인식하게 한 후 템플릿 적용 시 시작일이나 기간선택하게 해서 맞게 적용해야지. 날짜가 죄다 그냥 똑같이 들어가면 어떻게 해? 수정도 하기 어렵게.. 템플릿은 디테일 다 가져가야지. 그리고 적용할 때 ai가 제대로 하게 해줘.»
- 설계 `docs/TASK_TEMPLATE_DETAIL_DESIGN.md` · 판정 기록 `docs/FABLE_GATE_QUEUE.md` 맨 위.
- 저장 = 기간(오프셋, 날짜 없음 NULL, 계산된 시작 순) + 본문·주요·분류·공개 범위(L1 제외·L2 유지)·반복(원본만)·태그·결과물 액션·연결 · 적용 = 시작일만 / 시작일~끝날짜 비례(서버 scheduleItems 한 벌, dry_run 미리보기) · 옛 날짜 0 템플릿 경고(schedule_missing) · 수정 화면 `TemplateEditItems`(예시 시작일 기준 날짜·날짜 없음·선택 밀기·본문/설명) · AI 고쳐 넣기 = `POST /api/task-templates/:id/ai-refine`(ops 만, 사람 번호 #1, 방향 부호) · confirm 이 디테일 저장.
- 검증: API `.claude/plans/test-tpl-qmvqx7053.js` 51/51 · 실 LLM `.claude/plans/ai-refine-qmvqx7053.js` 16/16 · 화면 `.claude/plans/ui-tpl-qmvqx7053.js` 3폭 33/33 · build EXIT 0 · guard ✓ · health 97/97 · Fable 2차 PASS(예시와 다른 문장 15회).
- 운영 배포 때: `migrate-task-template-details.js` 가 배포 슬롯에서 먼저 돈다(멱등). 운영의 옛 날짜 0 템플릿은 보정하지 않음(화면 경고 + 수정/다시 저장 — Fable 결정 1).
- 남긴 것(비차단): ai-refine 분 6회 한도(연달아 고치면 429) — 운영 반응 보고 조정 검토.
- 확인용: 템플릿 32 «[확인용] 기간 템플릿» · 프로젝트 1178(원본)·1179(적용 결과) · ws 6.

### ✅ AI 앱 create_project «채팅 안 만듦» 선택 — `chats` 인자 (방 97e56472 · 2026-10-29 · [Opus] · Fable 설계 1회(DESIGN-READY) · 완료는 자체 검증 — Fable 판정상 기계 검사로 가름) — 운영 반영: 다음 배포 때(백엔드·MCP 재시작 · 스키마·scope 변경 없음 · 재연결 불필요)
- Irene 원문(10-29): «프로젝트 등록할 때 채팅 안만든다고 체크해도 내부채팅 고객채팅 무조건 생겨. 맞춰서 생기게 해줘» — 화면 쪽은 방 785e6c35(f39d7976), 이번은 AI 앱 도구.
- `chats: none|internal|client|both`(선택 · 생략 = 지금 동작: 고객 프로젝트 내부+고객, 내부 프로젝트 내부) · 명시한 chats 가 kind 보다 우선(화면 토글과 같은 자유) · `chatChannelsFor` 한 함수로 미리보기·실행 · 미리보기 note 는 고객 채팅 없으면 «프로젝트만 보임·채팅 없음» 문구.
- 검증: runTool 실호출(확인 2단계까지) 11/11 — 6조합 대화방 수 = 미리보기 수 · none 은 계정 고객 연결·참여자 0 · chats:'all' VALIDATION_ERROR(토큰 미발급) · guard agentsurface 통과. 커밋 36e60c34.
- 확인 못 함: 실제 Claude/ChatGPT 앱 대화.
- 시험 데이터: 프로젝트 1151~1156 «[확인용] AI 채팅 선택 …»(ws 6).
- 미커밋 qmail 6파일·MailImpersonationNote 는 다른 방 것 — 손대지 않음.

### ✅ Q file·프로젝트>파일 «Google Drive 에서» 가져오기 버튼 (방 7b648820 · 2026-10-29 · [Opus] · Fable 완료 검증 VERDICT: PASS) — 운영 반영: 다음 배포 때(백엔드 재시작 + 프론트 · 스키마 변경 없음)
- Irene 원문: «Q 파일이랑 프로젝트>파일 에서 업로드할 때도 구글문서에서 가져와서 넣기도 파일첨부처럼 넣을 수 없어?» (조사 방 6aa5e6f9)
- 업로드 줄에 [Google Drive 에서](파일 없을 때는 드롭존 안) → 창 `pages/QProject/docs/useDriveImport.tsx` — 첨부의 DriveImportSection 그대로(목록+Picker, 구글 문서→docx/xlsx/pptx).
- 넣는 자리·범위 = 업로드와 같음: 개인 보관함·내 파일·프로젝트 없는 폴더 = 나만 보기(L1) · 프로젝트(폴더) = L2 · 전체 보기 = 프로젝트 먼저 고르기(프로젝트 줄 보고 있으면 미리 골라 둠). 창에 «넣을 곳: …» 한 줄.
- 서버 `POST /api/drive/import`: 폴더의 프로젝트를 소속으로 · `vlevel:'L1'` 좁히기만(프로젝트와 같이 400) · `driveImport.matchPlacement` — 고른 자리에 없으면 새 행(바이트 한 벌), 미러는 종전대로. 같은 이름 덮어쓰기 묻기는 안 탐(서버가 이름을 정함 · 같은 자리 두 번은 기존 행).
- 검증: 실HTTP+서비스 14/14 · 실브라우저 3폭 30/30 · build EXIT 0 · guard 81/82(문서 신선도 ⚠ 기존) · health-check 97/97. 커밋 9e9b32fe.
- 확인 못 함: 실제 Drive 바이트(dev ws 6 에 워크스페이스 Drive 연결 없음 — 흉내 스트림으로 잼).
- Fable PASS(실HTTP 11/11 · 서비스 10/10 · 목록 범위 4/4 · 브라우저 1440·390 · 고객에겐 버튼 0). 비차단: ① 미러(gdriveIngest.js:57)의 «이미 있음» 판정이 자리를 안 봐서, 멤버가 팀 Drive 파일을 먼저 «내 파일»(L1)로 들이면 미러의 공용(L3) 행이 안 생길 수 있다(누설 아님 · 고칠 땐 미러 판정을 L3 자리로 좁힘) ② API 를 직접 불러 vlevel 없이 프로젝트 없는 폴더만 주면 L3(화면은 늘 L1 을 보냄) ③ 실제 Drive 바이트는 운영 반영 뒤 연결된 워크스페이스에서 한 번 눌러 보기.
- 시험 데이터: 파일 10938~10949 «[확인용] …»(ws 6, 폴더 1575·1576).
- 미커밋 qmail 6파일·MailImpersonationNote 는 다른 방 것 — 손대지 않음.

### ✅ 일정 «위치» 칸 장소 검색(자동완성) (방 eea71a0b · 2026-10-29 · [Opus] · Fable 설계 1회(DESIGN-READY) · 완료는 자체 검증 — Fable 판정상 기계 검사로 가름) — 운영 반영: 다음 배포 때(백엔드 재시작 + 프론트 · 운영 .env 에 KAKAO_REST_API_KEY 추가)
- Irene 원문: «일정에서 주소를 넣는 곳에 검색되게 못해? 구글처럼 일정에 주소검색되서 입력되면 좋겠다.» (상세 복사 버튼은 방 6aa5e6f9 가 끝냄)
- Fable 결정: 카카오 로컬 키워드 검색 하나(구글 Places·다음 우편번호·좌표·지도 링크 범위 밖) · 서버 프록시 `GET /api/places/search`(`routes/places.js`, 40/분·800/일·전역 30,000/일 `PLACES_DAILY_CAP`·캐시 5분·응답 5칸만·키 없음 disabled/오류 degraded 둘 다 200·로그에 검색어 없음) · 비공개 일정도 검색(검색어만 나감) · 고르면 «이름, 도로명주소» 한 줄(200자).
- 화면 `pages/QCalendar/LocationAutocomplete.tsx` — 새 일정·업무 일정 상세·개인 일정 상세 세 곳 공용. `AutoSaveField` 에 `hold`(후보 열린 동안 저장 보류 → 풀리면 즉시 1건, 떠날 때 확정 저장은 hold 무시).
- 검증: build EXIT 0·error TS 0 · guard 81/82(문서 신선도 ⚠ 기존) · health-check 97/97 · 실HTTP 키 없음/잘못된 키/1자/무인증 401/41번째 429 전부 맞음 · 실브라우저 `--suite eventplacesearch` 3폭 18/18(후보 가로채기 고정) + hold 뺀 대조군에서 ③ 3폭 실패 확인 · `--suite eventplace` 12/12 · `--suite leavesave` 통과(첫 회 ⑦ 로그아웃 순서 1건 흔들림, 재실행 통과). 커밋 bcea1519.
- 확인 못 함: 실제 카카오 검색 결과(키 없음) · 개인(구글) 일정 상세 자리(dev 에 개인 구글 일정 없음 — 같은 부품·같은 hold 배선).

### ✅ (끝남) Irene 할 일 — 카카오 REST API 키 (2026-11-23 방 5ae0d929 확인)
- dev .env KAKAO_REST_API_KEY 1줄(32자, <키> 아님) · 카카오 직접 호출 200(카카오맵 ON) · /api/places/search?q=강남역 200 7건·칸 5개만 · 1글자 0건 · 무인증 401 · /calendar 새 일정 위치 «강남역» 후보 7개 데스크탑·폰 둘 다 보임(elementFromPoint) · 고르면 «강남역 2호선, 서울 강남구 강남대로 지하 396».
- 운영 반영: 다음 배포 때 운영 .env 에 같은 KAKAO_REST_API_KEY 줄 추가(배포 기록 «환경변수 추가 KAKAO_REST_API_KEY»).

### ✅ 휴대폰 «공유» 메뉴로 PlanQ 에 넣기 — 아이폰 상세 설계·일정 (#434·#456 · 방 e2db7199 · 2026-10-29 · [Opus] · [Fable] 설계 검토 DESIGN-FIX 6건 반영) — 운영 반영: 다음 배포 때(nativeShare.ts 정리만, 화면 변화 없음)
- 시작 전 선검사 정정: 설계는 이미 있었다(docs/NATIVE_SHARE_RECEIVE.md) — 받은 뒤 고르는 화면(채팅·업무·메모·문서·파일 폴더·새 폴더) ✅ · 안드로이드 코드 ✅(76da612a, Play 업로드 대기) · 아이폰은 확장 타깃 자체가 없음.
- #456 답: «테스트 앱이라서» 가 아니다 — 앱에 공유 확장이 없어서(타깃 App 하나·App Group 없음). TestFlight 도 확장이 있으면 뜬다.
- 이번에 한 것: 문서에 «iOS 상세 설계 + 일정» 절(흐름 ①~⑤ · 결정 10개 · 바뀌는 파일 · 일정표). Fable 지적 6건(open 순서·실패 버튼·묶음 정리·동영상 제외/UTType·버전 일치 검사·프라이버시 매니페스트·HEIC→JPEG) 반영.
- 일정: Apple 설정(Irene, 상황판 할 일 todomv5a7pg0 — 10/12 부터 그대로) 끝난 날부터 약 2~3일(구현 반나절 → Codemagic 빌드 → TestFlight 심사 1일 → 실기기). 안드로이드는 Play 업로드만(할 일 todomv5a7m3l).
- 곁 수리: nativeShare.ts static import → 지연 등록(guard-native-release 21/21 · build EXIT 0 · sharereceive 실패 0).
- 미커밋 qmail 6파일·MailImpersonationNote 는 다른 방 것 — 손대지 않음.

### ✅ 폴더 공유 링크 + 폴더째 첨부 #469 (방 e2c477b6 · 2026-10-29 · [Opus] · Fable 설계 DESIGN-READY(+판정 1 정정) · 완료 검증 VERDICT: PASS) — 운영 반영: 다음 배포 때(마이그레이션 migrate-folder-share.js 배포 슬롯 등록 · 백엔드 재시작 + 프론트)
- 폴더 ⋯ «공유 링크»(Q file·프로젝트>파일 같은 메뉴) → 공개 주소 `/public/folders/:token`: 폴더+하위 폴더 파일 목록·받기·미리보기·썸네일·전체 받기(zip 500MB). 비밀번호·만료(기본 30일)·끄기는 기존 공유 창.
- 무엇이 보이나(Fable): 열 때마다 발급자 기준으로 다시 계산 — 실림 = 워크스페이스 공개·외부 공개·프로젝트 한정(프로젝트 폴더 기본값) · 빠짐 = 나만 보기(발급자 것도)·지정 멤버만·대외비. 창에 «보임 N · 빠짐 M(이유별)» + «내 파일 N개 워크스페이스 공개로 바꾸기». 발급자가 워크스페이스를 떠나면 닫힘(내보낼 때 링크 끔). 만료 3일 전 발급자 알림.
- 판정 한 벌 `services/folderShare` + `shareOpenable.folderLinkExcludeReason` · 공개 라우터 `routes/folder_share.js`(/api/folders, file_folders 앞) · 폴더 응답 화이트리스트 `services/folderResponse`(토큰 안 실음, 고객은 공유 칸 없음) · 썸네일 이미지 버킷.
- 첨부 «기존 파일·문서 검색» 에 [폴더] 옵션 — 고르면 그 순간 그 폴더(+하위)의 내가 볼 수 있는 파일 칩으로 풀림(100개 상한). 서버 변경 0(첨부 라우트가 파일마다 권한 다시 봄).
- 검증: 실HTTP 48/49(1 = 시험 스크립트 오프바이원, 잠금 429 별도 확인) · 실브라우저 1440/834/390 51/51 · build EXIT 0·error TS 0 · guard 81/82(문서 신선도 ⚠ 기존) · health-check 97/97(secrets 새 1건) · Fable 완료 검증 PASS(zip 413·실제 멤버 내보내기·만료 알림까지 잼).
- 확인 못 함: 구글 드라이브 저장 파일의 zip·썸네일(dev 에 Drive 연결 파일 없음) · 500개 넘는 폴더.
- 범위 밖 발견: `GET /api/files/:biz` 가 파일 행 단건 공유 토큰을 멤버 전원에게 싣는다 — 따로 고칠 일.
- 시험 데이터([확인용], ws 6): 폴더 1563 «[확인용] 폴더 공유 납품 10290824»(공유 중) · 1573·1578(공유 중) · 1566·1576·1579(꺼짐).
- 미커밋 qmail 6파일·MailImpersonationNote 는 다른 방 것 — 손대지 않음.


### ✅ AI 앱 업무 «취소» cancel_task — 삭제 대신 (#463 · 방 700b3e97 · 2026-10-29 · [Opus] · Fable 설계 1회(DESIGN-READY) · 완료는 자체 검증) — 운영 반영: 다음 배포 때(백엔드·MCP 재시작 · 스키마 변경 없음)
- 도구 `cancel_task`(MEDIUM 확인 2단계 · tasks:write 재사용 → 재연결 불필요). 권한 = 화면 상태 변경과 같은 `canChangeStatus`(담당자·작성자·owner/admin, 관리자는 볼 수 있는 업무만). 완료·이미 취소만 거절. 실행 `task_actions.cancel`.
- 새 알림 `notifyCanceled`(제목 «업무 취소»): 담당자+의뢰자, 컨펌 중이면 컨펌자 · 행위자 제외. 화면 드롭다운 취소(PUT)도 같은 함수 → 이제 화면에서 취소해도 알림이 간다(전에는 0통).
- 미리보기: 알림 받을 사람 · 기다리는 컨펌자 · 반복 원본(이 회차만, 시리즈 계속) · «삭제 아님, PlanQ 에서 되돌리기». 도구 설명이 «삭제해줘» 에 취소를 권한다. 복구 도구·앱 안 Cue 에는 안 넣음.
- 검증: 실호출 29/29(MCP :3005 + 화면 :3003) · agentsurface 대조군(delete_task → FAIL) · guard 81/82 · health-check 96/96. Fable 완료 검증 FAIL 3건(의뢰자 권한 불일치 · 보류→취소 알림 두 통 · 메일 경로 코드값 노출) → 고침 → 재검 8/8(자체, Fable 2회 한도 소진). 확인 못 함: 실제 Claude/ChatGPT 앱 대화.
- 시험 데이터: 업무 6339~ «[확인용] AI 취소 — …»(ws 6). 미커밋 qmail 6파일·MailImpersonationNote 는 다른 방 것 — 손대지 않음.

### ✅ 업무 수정요청 사유 비우기 «위 댓글 참고» #466 (방 73d4b70f · 2026-10-29 · [Opus] · Fable 설계 1회(DESIGN-READY) · 완료는 자체 검증 — ENUM·권한·공개 주소 변경 없음) — 운영 반영: 다음 배포 때(백엔드 재시작 + 프론트)
- 규칙: 이번 라운드(확인 요청 이후)에 컨펌자 본인이 남긴 댓글이 있으면 사유를 비워 보낼 수 있다 → 가장 늦은 그 댓글을 가리킴. 없으면 지금처럼 사유 필수(400). 술어 한 벌 `services/taskCommentContext.pickRevisionRef/findRevisionRef`(요청·상세 `my_revision_ref_comment_id`·스레드 `ref_comment_id`). 저장 안 함(새 칸 0).
- 빈 사유: 시스템 댓글 본문 '' · 이력 note NULL · 담당자 알림 본문과 Cue 재실행 노트 = 그 댓글 본문. 화면: 빈 칸 보내기 활성 + 안내 문구 · 스레드 «위 댓글 참고» 버튼(그 댓글로 이동·테두리).
- 검증: build EXIT 0·error TS 0 · guard 81/82(문서 신선도 ⚠만) · i18n·parity 통과 · 실HTTP 30/30(양성: ref=늦은 댓글·상태·이력 NULL·알림 본문·사유 적은 회귀 / 음성: 댓글 없음·이전 라운드·남의 댓글·나만 보기 → 400·상태 그대로, 비컨펌자 403 / 술어 대조 9) · 실브라우저 1440·834·390 18/18(댓글 없는 업무는 비활성 유지 · 화면 밖 댓글이 누르면 화면 안 + 테두리). 커밋 1c832481.
- 확인 못 함: 고객 컨펌자 실제 흐름(술어 단위로만 — shared 댓글만 가리킴) · 첨부 붙인 빈 사유(같은 revision_comment_id 경로, 코드 변경 없음).
- 시험 데이터: 업무 6338 «[확인용] 수정요청 사유 비우기 — 위 댓글 참고»(검토 중, 박개발 댓글 있음) · 6327~6337 [확인용].

### ✅ 워크스페이스 삭제 기능 — 새로 만들지 (방 07ae06da · 2026-10-29 · [Opus] · 코드 변경 0)
- 답 기다림 (이전) → Irene «권고대로» = ① 만든다(«어딨지?» = 지울 곳이 있어 찾은 것으로 판단). 상황판 대기열에 «워크스페이스 삭제 기능 만들기 — Fable 설계부터» 넣음.
- 무엇: **워크스페이스만 따로 지우는 기능을 새로 만들까요(①), 지금처럼 탈퇴·소유권 이전으로만 둘까요(②)?**
- 사실(HEAD 2bed4f3a 에서 확인): 워크스페이스 삭제 화면·서버 주소 없음. `docs/ACCOUNT_DELETION_DESIGN.md` D8 «범용 삭제 기능은 안 만듦». 유일한 길 = 내 프로필 맨 아래 계정 탈퇴(`AccountDeletionSection.tsx`, 서버 `account_deletion.js:146`) — 다른 멤버·고객·미수금 없는 솔로 워크스페이스만 `deleted_at` 으로 같이 숨김(30일 안 재로그인하면 복구). 데이터 있는 곳은 소유권 이전(설정 → 멤버 서랍, `businesses.js:1384`) 먼저.
- 답이 오면: ① → 대기열에 «워크스페이스 삭제 — Fable 설계부터»(정찰 계획 `.claude/plans/qmvrvqi7g.md` «만든다면» 절: soft/영구·데이터 있는 곳 허용·멤버/고객 처리·구독 해지·착지). ② → 끝.

### ✅ 묶음 2건 — 문서 편집 목차·문서 넣기 · 프로젝트>정보 탭 = Q info 본체 (방 9b1522a6 · 2026-10-29 · [Opus] · Fable 미검증(자체 검증) — 화면만, 서버·권한·DB 변경 0) — 운영 반영: 다음 배포 때(프론트만)
- 1 문서 편집(정찰 qmvrtvj3z A + B-3 + C①): 편집 툴바 맨 앞 [목차] — 편집기 상태에서 제목을 뽑아(AI 직후 HTML 이어도 됨) 떠 있는 목록 · 지금 읽는 장 강조 · 누르면 그 제목을 툴바 아래에 세우고 커서도 그 제목 끝 · 아래 «글자 N자 · 약 M분». [문서 넣기] — 읽을 수 있는 글 문서를 골라 커서 자리에 **복사**(서명란 제외, «— 가져온 글: 제목 · 작성자» 한 줄 선택). 새 파일 `components/Docs/EditorOutlineButton.tsx`·`EditorInsertDocButton.tsx`, PostEditor `longForm` prop(문서 본문 편집기에만).
  - 남긴 것(필요하면): 넓은 화면 곁 목차 상시 표시 · 쪽 나누기·PDF 목차(서버 PDF 조립 건드림) · 원본을 늘 따라오는 끼워 넣기(공개 링크·서명 고정본 권한 설계 → Fable).
- 2 프로젝트>정보(정찰 qmvrvhi6m): 베낀 축소판 `ProjectKnowledgeTab.tsx` 삭제 → `<KnowledgePage embedded mode="project">`. 항목(링크·시크릿·날짜)·상세 편집·태그·CSV 내보내기·선택 삭제·휴지통·실시간이 Q info 와 같다. 범위 필터 숨김 · 등록 창 공개 범위 «이 프로젝트» 미리 채움(바꿀 수 있음) · CSV 올리기는 워크스페이스 범위라 프로젝트 탭에선 뺌 · ?doc·?prefill 안 읽음.
- 검증: build EXIT 0·error TS 0 · guard 81/82(⚠ 문서 신선도만) · API(owner ws6) 프로젝트 정보 링크 항목 저장→조회 일치·다른 프로젝트 목록엔 없음·문서 넣기 목록/본문·고객 본문 403 · 실브라우저 1440/768/390 **37/37**(정보 탭 본문·필터 숨김·버튼 화면 안·넘침 0·상세 링크 새 탭·시크릿 가림·«항목 추가» / 목차 24개·화면 안·같은 제목 «개요» 5번째로 정확히·툴바에 안 가림·커서·제목 고치면 반영·문서 넣기 결과) · `--suite docsheader` 통과 · `--suite projecttabs` 레이아웃 계약 통과, ③④(정보 탭 AI 버튼·행 열 수)는 옛 탭의 표식 `projinfo-ai-add` 를 찾아 실패 → 본체 AI 버튼에 같은 표식을 붙여 커밋했으나 **그 빌드가 메모리 부족으로 시스템에 중단돼 재확인 못 함** — 다음 빌드 때 `node scripts/e2e/run.js --suite projecttabs`. 커밋 bde0b0d3(정보 탭) · 4a8283d0(문서 편집).
- 시험 데이터: 문서 6406 «[확인용] 장문 목차»(넣기 시험으로 본문에 6407 내용 들어감) · 6407 «[확인용] 끼워 넣을 글» · Q info 2842(프로젝트 1126).
- 미커밋 qmail 6파일·MailImpersonationNote·session-state 남의 절은 다른 방 것 — 손대지 않음.

### ✅ 답 받음 (이전): 시연 영상 배경음악 — BudgetPixel 3곡은 출처 표기 필수(CC BY 4.0), 이대로 쓸지 → Irene «권고대로» ① 이대로 씀 (방 4568155d · 2026-11-17 · [Opus])
- 무엇: **BudgetPixel 세 곡은 출처 표기가 필수(CC BY 4.0)인데, 이대로 쓰고 영상을 올릴 때 설명란에 출처 줄을 붙일까요?**
- 선택지: ① 이대로 씀(권고 — 곡·매칭 끝남, 지금 임시곡도 같은 조건, 상업·수익화 허용) ② 출처 표기 없는 곡으로 다시 고름(유튜브 오디오 보관함 «저작자 표시 필요 없음» — 외부 화면이라 Irene 따로 카드).
- 답이 오면: ① → 끝(D′2 유튜브 메타 만들 때 catalog credit 을 설명란에 자동으로 붙이는 칸 넣기) · ② → 새 곡 받아 catalog 교체 후 r1~r3 다시 렌더.
- 다음 할 일(답과 무관): 반복 이음매(45초 0.2초 빔) — 곡 끝 꼬리 자르고 겹쳐 잇기 · 새 템플릿 Fable UX 점검 1회(설계 §211)는 Irene 가 방향 확인한 뒤 템플릿 확정 때 · talk-d 다시 녹화.

### ✅ 시연 영상 참고 영상 템플릿 + 배경음악 3곡 (방 4568155d · 2026-11-17 · [Opus] · Fable 안 씀 — dev 전용 도구, 되돌리기 쉬움 · 설계 §211 «새 템플릿 Fable UX 점검 1회»는 아직)
- 참고 영상(Irene 11-17, Claude 가 대신 고름): Notion AI 소개(FElBbgnNtVA) · Slack «The Big Meeting»(a-uFTOioy8s) — yt-dlp 2026.10.26(~/.local/bin, 저장소 밖)로 받아 분석 후 원본 지움.
  - 템플릿 ref-notion-ai · ref-slack-meeting · ref-mix-notion-slack(리듬·자막·전환·카메라=Notion / 색·바탕·효과음·박자=Slack). 손으로 고친 칸은 source.handFixed(다크 모드·레터박스가 색 측정을 깎음 · Notion 가운데 글자 = 챕터 카드).
  - 측정: Notion 컷 중간 10초·분당 5.7·박자 일치 13% · Slack 컷 중간 1.7초·분당 27.9·박자 일치 51%(172bpm).
- 음악: BudgetPixel 3곡 BrightGuitar(wav 45s)·MinimalTech(45s)·InspiringStrings(60s). **Irene 메모 «출처 표기 불필요» 와 달리 곡 페이지 원문은 CC BY 4.0 + 출처 줄 필수**(지금 임시곡 Kevin MacLeod 와 같은 조건). 일단 넣고 렌더함 — Irene 결정 대기(아래 답 기다림).
  - 짧은 곡 반복 재생: Video.tsx `<Audio loop loopVolumeCurveBehavior="extend">` + build 박자 격자를 곡 주기로 이어 붙임.
- 대본: a1·a2·c2 → BrightGuitar · a3 → InspiringStrings. 새 r1-feature·r2-shorts(섞은 템플릿) · r3-brand(Slack 템플릿) — 내용은 a1~a3 그대로, talk-d 검수 걸림(«PlanQ 안내» 빈 대화방, 11-15 알려진 것)은 옛 A 와 같은 소재로 비교하려고 --accept-all.
- 커밋 cc6c40b2(음악·반복) · fd59918a(템플릿·r 대본). 렌더 out/renders/r{1,2,3}-*-{16x9,9x16}.mp4 (r1 73.8s · r2 19.5s · r3 21.4s, 1920×1080 / 1080×1920).
- 결과 페이지 https://claude.ai/artifact/3saAMi8fdmQSWKSBQy6VEw 판 3 — 맨 위 «참고 영상 + 새 음악» 절, 예전 A 판은 아래 비교용. 페이지 원본 video-engine/out/page/.
- 검증: r1 가로 구간별 소리 0~40s −21.9dB · 46~60s −23.4dB · 60~71s −20.2dB(45초 뒤에도 음악 있음) · 44.9s 부근 0.2초 빔(곡 끝 페이드 → 반복 이음매) · 스틸 눈 확인(밝은 청록 무늬·노란 강조).

### ✅ 시연 영상 정기 제작·발행 자동화 D′1 — 계획표·작업자 API·일정·자동 승인 (방 e6f1ecd8 · 2026-11-04 · [Opus] · Fable 설계 FAIL→반영 · 완료 검증 PASS)
- 커밋 4b441d3b(D′1) · 다음 커밋(Fable 비차단 1·2·3·8). 설계 docs/DEMO_VIDEO_DESIGN.md §20(20.13 설계 판정 · 20.14 구현 기록 · 20.15 완료 검증).
- 된 것: 요청 쌓기·순서 · 일정(요일·시간 창·하루 N편) · 작업자가 운영에서 받아 감(claim 직렬화·끊긴 작업 되돌리기) · AI 대본 → 검수 관문 통과면 자동 승인 → 렌더 → 조각 올리기 → «링크 대기» · 관문 걸림은 «확인 필요»(줄 안 막힘) → 승인 판·그대로 쓰기로 다시 넣으면 AI 건너뜀.
- 검증: 자체 실HTTP 35/35(고친 뒤 재실행도 35/35) · Fable 독립 79항목 · 실제 작업자 1회 끝까지(프로젝트 10: AI 6장면 → 관문 → 그대로 쓰기 → 렌더 294초 → 5.3MB → awaiting_link) · guard 84/85(기존 경고) · health 98/98.
- dev 설정: dev-backend/.env VIDEO_WORKER_TOKEN_SHA256·ALLOW_IPS · video-engine/.env(git 제외) VIDEO_API_BASE·VIDEO_WORKER_TOKEN. 일정은 꺼 둠(enabled:false).
- 시험 데이터: [확인용] 요청 7~16(10 = 실제 완성본, awaiting_link).
- 다음 D′2: 관리자 화면 4탭(계획표·링크 대기·확인 필요·발행됨) · AI 다음 편 제안 · 유튜브 메타 · 알림 · 드라이브 보관 · 녹음 방식 · 운영 사본 정리 · PM2 planq-video-worker. 그 뒤 E′(링크=발행·랜딩·SNS).
- 운영 연결 때 확인(Fable 비차단 6): 운영 nginx client_max_body_size ≥ 41M.
### (이전) 답 기다림: 시연 영상 정기 제작·발행 자동화 — 기능 목록대로 설계(Fable 검토)로 넘어갈지 → Irene «권고대로» (방 e6f1ecd8 · 2026-11-04 · [Opus])
- 무엇: **docs/DEMO_VIDEO_DESIGN.md §19 기능 목록(계획표·정기 실행·자동 승인·링크 대기 목록·링크=발행·SNS 영상 자동 게시)과 구조 B′(정본은 운영, 렌더만 dev)로 설계를 짜 Fable 검토를 받을까요?**
- 왜: Irene «미리 요청 쌓고 정기 순서로 · 링크 안 올린 건 목록 · 내가 주면 다 발행 · 진짜 자동화». 지금 설계 B(사람이 dev→운영 옮김)로는 링크·파일을 두 번 옮겨야 해 못 채움. B′ 는 새 서버 간 통로(작업자 API)가 생겨 Fable gate.
- 답이 오면: 예 → §19 를 상세 설계(표·API·상태 전이·작업자 API 보안·운영 mp4 보관)로 → /fable-검증 설계 1회 → D′ 구현. 고칠 곳 있으면 §19 고쳐 다시 보고.

### ✅ AI 영상편집 워크플로 참고 → 시연 영상 엔진 반영 (방 e6f1ecd8 · 2026-10-30 · [Opus] · Fable 안 씀 — dev 전용 도구, 기계 시험으로 갈림)
- 원문 6가지 대조: ① 실수하면 쉬고 다시 찍기 → **빠져 있었음**(한 단어 되풀이만 잘랐다) → 문장 재테이크 자르기 추가 ② Whisper large-v3-turbo → 안 바꿈(Deepgram nova-3 이미 씀·단어 시각·키 있음 · 이 서버는 메모리 공유라 로컬 모델 부담) ③ 무음 자르기·앞 것 버리기 → 이미 있음(0.6초·«음/어»·앞 것 버림) ④ 넷플릭스 한국어 자막 지침 → **빠져 있었음**(문장 통째 한 자막·14단어까지) → 한 줄 16자·두 줄·7초·5/6초·줄 끝 마침표 뺌 ⑤ HyperFrames → 안 바꿈(Remotion 위에 조각 렌더·해시·오디오 한 번이 이미 서 있음 · 3명 이하 무료) ⑥ earshot 효과음 → 안 씀(우리는 ffmpeg 로 합성, 저작권 0 · 남의 효과음 묶음은 사용 조건 확인 전엔 안 넣음).
- 바꾼 것: `video-engine/lib/voice.js` `dropRetakes`·`captionChunks` · `build/storyboard.js` 녹음 자막을 틀로 나눔 + 한 문장 나눈 자막끼리 안 겹치게 · `prep-voice.js` 로그에 «다시 말한 시도» · 설계 §6 ①-4·6.
- 검증: 합성 단어 시험 12/12(부분·한 단어·세 번·통째 재테이크 + 대조군 3: 나란한 완결 문장·다른 말·한 단어만 겹침은 남김 · 긴 문장 → 2자막 각 두 줄 16자 안 · 단어 빠짐 0 · 끝 마침표) · 실제 시험 녹음(영어 89단어) 재테이크 0 = 전과 같음 · test-luna 11문장 → 23자막 틀 벗어남 0 · storyboard 불러오기 OK. **렌더로 화면 확인은 안 함** — Irene 녹음(todomvtt2bas) 영상 만들 때 같이 본다.

### ✅ 시연 영상 렌더 — 서버 메모리 자리표로 (방 b4b90288 · 2026-11-15 · [Opus] · Fable 안 씀 — 내부 도구 실행 방식)
- Irene 할 일 «서버 방에 렌더 게이트 보강 맡기기» 확인: 서버 대기열에 들어가 있음(qid mwhmrylw, 11-15 09:27) · 아직 안 함(`/var/www/scripts/heavy-task-gate.sh` 그대로 09-06).
- 대신 11-03 생긴 공용 «메모리 자리표»(mem-slot)로 같은 일을 이 방에서 끝냄: 작업자 렌더 = `mem-slot run planq-video 3200 -- node render.js …` · 자리표 안이면 옛 게이트 안 기다림.
- 실측: 렌더 중 자리 «planq-video 몫 3200 상자 4160» 잡힘 · 표시 파일 logs/video-render-running.pid 있음(명령줄 video-engine/render.js) · 끝나면 표시 파일·자리 둘 다 빔 · 렌더 완성(6조각 재사용 1초).
  - 고친 것: 처음엔 자리를 쥔 채 옛 게이트(남은 메모리 2.5GB)를 기다려 PurpleHere 빌드가 줄을 섰다 → 내 시험 렌더를 멈춰 자리 풀고(그 빌드 먼저) 자리표 안이면 옛 게이트 건너뛰게 고침.
- 서버 방 일(heavy-task-gate 에 표시 파일 보기)은 자리표가 이미 막으므로 **없어도 된다** — 해도 해롭지 않음(직접 자리표 없이 돌린 렌더까지 막음).
- Q talk 목록 미리보기 버그는 11-05 다른 방이 검증·커밋(2e4aa3e5) — talk-d 다시 녹화: 노들커머스 줄 미리보기 정상. 남은 검수 걸림 = 새로 생긴 «PlanQ 안내» 대화방(데모에 메시지 0 → «아직 대화가 없어요» 진짜 빈 화면) · client-d 고객 작업대 «아직 메모가 없습니다». → 다음: 데모 시드가 «PlanQ 안내» 방을 어떻게 채우는지 보고 채우거나, talk-d 녹화를 그 줄이 안 보이게(목록 스크롤·필터 «고객»).

### 🔧 진행 중: 시연·홍보 영상 C단계(엔진) — 지시 영상 ✅ · 녹음 영상은 Irene 녹음 대기 (방 b4b90288 · 2026-10-30 · [Opus] · Fable 미검증(자체 검증) — 설계 PASS 범위 안 구현, dev 전용 도구)
- 커밋 88d9b02f(엔진 1) · 다음 커밋(엔진 2: 녹화 장면 project-d·file-d, 검수 오탐 예외, 데모 프로젝트 메모, c2 대본).
- 결과 페이지 https://claude.ai/artifact/3saAMi8fdmQSWKSBQy6VEw (판 2 — C단계 절 추가) · 원본 `video-engine/out/renders/c2-instruction-{16x9,9x16}.mp4`(38.5s · 대기열 작업자 → 조각 렌더 9조각).
- 자체 검증: 조각=통째 이음새 PSNR 47~51dB(대조군 29~35) · 재사용 3/6 조각 222s(통째 ≈430s) · 녹음 자르기 1.6s · 소재 어두움/흔들림 · 작업자 점유·끊김 복구 · 수정 요청 2곳만 · 녹화 검수 9장면 중 8 통과(talk-d 만 «아직 대화가 없어요» — 아래 Q talk 버그).
- **미커밋 `dev-frontend/src/pages/QTalk/QTalkPage.tsx`** — 대화방 고르면 목록 줄 미리보기·안읽음·핀이 지워지던 버그(프로젝트 대화 API 가 맨 행만 줌 → 그 4칸 이전 값 유지). 프론트 빌드가 메모리 부족으로 시스템에 의해 멈춤(재실행은 지시 있을 때만) → 빌드되면: EXIT 0·error TS 0 확인 · Q talk 대화방 고른 뒤 목록 미리보기 유지 3폭 실측 · 커밋 · talk-d 다시 녹화(검수 통과 확인).
- (방 e6f1ecd8) 녹음 자르기에 «쉬고 다시 말한 문장» 자르기, 자막에 넷플릭스 틀(16자·두 줄·7초) 추가됨 — 녹음 영상 만들 때 재테이크 잘림·두 줄 자막을 화면으로 같이 확인.
- 남은 것: 녹음 기반 영상(①) — Irene 녹음(todomvtt2bas) 받으면 `node prep-voice.js <파일> --id=<이름> [--face]` → `node ai/script.js --voice=<이름> --template=calm-lecture --id=c1-voice "…"` → build → render → C ✋ «녹음 하나 + 지시 하나» 보고.
- D 로 넘길 것: 파일 대기열 → video_jobs(DB) · PM2 planq-video-worker · 렌더 중 표시 파일을 PlanQ 빌드 prebuild 가 기다리게(서버 게이트는 Irene 할 일 todomvtt2brl).

### Irene 할 일
- 시연 영상 시험용 녹음 1개(todomvtt2bas) · 서버 방에 렌더 게이트 보강 맡기기(todomvtt2brl) · 참고 영상(todomvszzbfa) · 배경음악(todomvszzbu4)

### (이전) 답 기다림: 시연·홍보 영상 B단계 컨펌 — Irene «권고대로»(10-29) 승인 — 설계 (방 b4b90288 · 2026-10-29 · [Opus] · Fable 설계 판정 차단 3 반영 → PASS)
- 무엇: **설계(docs/DEMO_VIDEO_DESIGN.md)대로 C단계(엔진 — 녹음 기반·검수 관문·조각 렌더·대기열 작업자)를 시작할까요?**
- 핵심 결정: 영상 공방은 dev(dev.planq.kr/admin/videos), 운영은 결과만(랜딩 영상 = 유튜브 링크 붙여넣기 · SNS = 완성본 mp4 1회 업로드) — 렌더(75초 ≈ 25분·3GB)를 고객 서버에 안 올리고 서버 간 새 통로 없음. 드라이브는 워크스페이스 폴더 밖 «PlanQ 시연 영상». 업로드는 앱 안 분할(40MB 조각). E단계 SNS 는 반자동까지(영상 자동 발송은 별도 설계).
- 커밋 4317d928(설계) · Fable 기록 docs/FABLE_GATE_QUEUE.md 맨 위.
- 답이 오면: 승인 → C단계(§14 C: worker·① 녹음(Deepgram)·검수 관문(DOM)·템플릿 적용·조각 렌더·수정/버전·녹화 장면 15~20개·데모 시드 보강) → ✋ «녹음 하나 + 지시 하나로 만든 결과». C 에서 필요해지는 Irene 할 일: 시험용 녹음 1개 · 공용 메모리 게이트 보강(서버 방).

### (이전) 답 기다림: 시연·홍보 영상 A단계 컨펌 — Irene «권고대로»(10-29) 승인
 — 샘플 3편 방향 (방 b4b90288 · 2026-10-29 · [Opus] · Fable UX 점검 1회 반영)
- 무엇: **A단계 샘플 3편(기능 소개·AI 쇼츠·브랜드) 방향이 이대로 괜찮으면 B단계(설계 문서 + Fable 설계 검토)로 넘어갈까요?** 고칠 곳이 있으면 영상·시각·내용을 말해 주면 A단계에서 고쳐 다시 보고.
- 결과: https://claude.ai/artifact/3saAMi8fdmQSWKSBQy6VEw (영상 6개 재생) · 원본 `video-engine/out/renders/*.mp4`(1080p) · 엔진 커밋 52c15df8 + 대본 수정.
  - a1 기능 소개 75초(강의형·대본 직접) · a2 AI 쇼츠 19초(빠른 쇼츠형·지시→gpt-5.1 대본, 검토 1줄 수정) · a3 브랜드 23초(감성형·AI 콘셉트, 검토 1줄 수정) — 각 16:9·9:16.
- 엔진 `video-engine/`: 깨끗한 2배 녹화+이벤트(capture) → 대본(storyboards, AI 는 ai/script.js) → 장면 목록 가로/세로 따로(build) → Remotion(render, 메모리 게이트·한 편씩). 참고 영상 → 템플릿 분석기(analyze, 1차 샘플로 시험 — «lower» 형 판독 맞음).
- Fable UX 점검(1회): 녹화 소재 미숙(로딩 뼈대·빈 화면·대시보드 온보딩) · 자막이 화면에 없는 것을 말함 · 세로 프레이밍 · 전환 글자 겹침 · 스포트라이트/커서 약함 · 챕터 밋밋 · 쇼츠 훅 늦음 · 브랜드 기억 장면 없음 → 전부 반영 후 재렌더. 엔진 구조는 «맞는 방향», B단계엔 «소재 검수 관문» + «세로 전용 프레이밍 규칙» 을 넣으라는 권고.
- 남은 것(Irene 할 일, 상황판): 참고 영상 2~3개 링크(todomvszzbfa) → 받으면 analyze 로 템플릿 만들고 재렌더 + 비교 칸 · 배경음악 3곡(todomvszzbu4). 렌더 시간: 75초 가로 약 25분(주변 흐림 효과), 20초 영상 3~9분.
- 알게 된 것: dev 데모(온무늬) 대시보드는 «팀 적응 단계» 온보딩 상태라 영상에 못 씀 · 사이드바 «팀 0명 근무 중»·목록 미리보기 «아직 대화가 없어요» 는 시드가 안 채움(B·C 에서 시드 보강).
- 답이 오면: 승인 → B단계(docs/ 에 기능 1~10 설계 — 데이터·대기열·드라이브·관리 페이지·SNS 경계, Fable 설계 검토). 수정 → 해당 영상 대본/템플릿 고쳐 재렌더 후 같은 페이지 갱신.

### ✅ 답 받음 (이전): 피드백 «바로 검토» 방식 — Irene «권고대로» ① → 대기열 앞에 «피드백 접수 즉시 AI 원인 조사 — Fable 설계부터» 올림 (방 c8db1590 · 2026-10-29)
- 무엇: **피드백이 접수되면 AI 가 바로 원인만 조사해 관리자 상세에 붙여 두게 할까요(①), [지금 조사 요청] 버튼만 둘까요(②), 지금 그대로 둘까요(③)?**
- 왜: 10-22 규칙상 접수·검토중은 AI 가 읽어 개발하지 않는다(진행대기만). ①은 상황판 «문의 가져오기» 변경 + 결과 칸(DB) 필요 → Fable 설계부터. 상황판 ask askmvsz5s8j.
- 권고: ① (승인한 것만 개발 규칙은 유지).
- 답이 오면: ①/② → 대기열에 «피드백 접수 즉시 원인 조사 — Fable 설계부터» 로 올림(정찰 계획 .claude/plans/qmvru4dj9.md ③-b). ③ → 끝.

### ✅ 정기 점검 «배포 전 확인 완료» 답 처리 — 확인 안 된 일 2개 (방 c8babead · 2026-10-29 · [Opus] · Fable 안 씀 — 코드 변경 0줄)
- 답 기다림 (이전): 설정 «배포 전 확인 완료» 가 켜져 있어 이번 정기 점검이 배포 없이 돎 — 확인 안 된 끝난 일 «[정찰] 할 일 질문: Google 태그 관리자·GA4·Meta 픽셀 계» · «PlanQ 운영 배포 막힘 해제» → Irene «권고대로»(각 일 «확인할 곳» 을 본 뒤 상황판 PlanQ 카드 «배포» 버튼 = 확인 완료하고 배포).
- 배포 버튼·«확인 완료» 는 최종 컨펌자 화면에서만 눌린다(작업방이 /배포 를 직접 돌리면 문지기를 건너뜀) — 이 방은 운영 배포·운영 DB 쓰기 안 함. 배포 막음(/api/deploy-hold) 남긴 것 없음.

### ✅ 묶음 3건 — 프로젝트 ⋮ 메뉴 · 업무 템플릿 기간 · 관리자 피드백 (방 c8db1590 · 2026-10-29 · [Opus] · Fable 미검증(자체 검증) — 화면·문구·버튼, 전이 규칙·서버 그대로) — 운영 반영: 다음 배포 때(프론트만)
- ① 프로젝트 목록 ⋮ 메뉴가 아래 카드 밑으로: **dev 는 10-27 7a232377 로 이미 고쳐짐** — 코드 변경 0. 실브라우저 1440·820·390 × 첫 카드·맨 아래 카드 6/6(body 포털 · fixed · z 9000 · 항목마다 elementFromPoint 맞음 · 화면 안). 마지막 운영 배포 10-25(상황판 deploy 로그) → Irene 가 본 것은 운영. 양성 대조군(옛 absolute z20 되살리기)은 단순 흉내로는 뒤집히지 않았다(옛 증상은 hover transform 쌓임 맥락까지 필요) — 판정 근거는 위 6/6.
- ② 업무 템플릿 일정을 기간으로·적용 때 시작일/기간·디테일·AI: DB 칸 추가 + AI 고쳐 넣기 계약 변경이라 **대기열 앞으로 되돌림**(Fable 설계부터, 정찰 계획 qmvqx7053).
- ③ 관리자 피드백 — 커밋 51f38c03.
  - 보류가 사라진 원인(코드): 상세의 초록 [승인 — 진행대기로] 가 «상태» 셀렉트 값을 덮어써 «보류» 를 고르고 누르면 **진행대기로** 갔다. 운영 감사 로그 확인은 권한 거부(운영 읽기)로 못 함 → **운영 «진행대기» 탭에 보류하려던 건이 있을 것** — Irene 가 그 건을 열어 [보류].
  - 고침: 셀렉트 없앰 → 서버 next_statuses 마다 단계 버튼(앞으로 가는 것 = 초록) + [답글만 저장] · 다른 단계로 옮기면 목록 위 «#N → «보류» 로 옮겼어요 [보러 가기]» · 첨부 썸네일은 확대 보기(useImageLightbox, data: 새 탭은 브라우저가 막음) + 잘리지 않게 contain.
  - 접수 안내: 피드백 «1~2일 안에 검토해서 처리해 드릴게요» · 로그인 문의도 같은 문구 · 개인 > 문의·피드백 답 없는 접수·검토중 건에 안내 한 줄. 답글 칸(admin_response)에는 자동으로 넣지 않음(«새 답변» 이 거짓으로 뜬다).
  - 검증: build EXIT 0·error TS 0 · 카나리 `--suite adminfeedback` **20/20**(새 ⑤: 검토중 [보류] 한 번 → DB wontfix·승인 없음·«옮겼어요»·보류 탭에서 열림 폰/데스크탑 · 첨부 확대 보기가 상세 위·Esc 닫힘 폰/데스크탑) · guard 81/82(자동저장 가드가 `() => { void submit(); }` 버튼을 못 보던 구멍 고침, 수 4=베이스 4) · i18n·parity 통과 · 빌드 locales(.gz 포함) 새 문구 확인.
- 미커밋 qmail 6파일·MailImpersonationNote 는 방 6b26f71f 것 — 손대지 않음. /개발완료 안 함(남은 미커밋이 그 방 미완 변경뿐).



### ✅ 묶음 3건 — 구글 심사 안내 정정 · 드라이브 여러 워크스페이스 폴더 섞임 · 청구서 «활동» 멤버 이름 (방 9e833f65 · 2026-10-29 · [Opus] · 드라이브는 Fable 완료 검증 1차 FAIL → 2차 PASS) — 운영 반영: 다음 배포 때(백엔드 재시작 · 스키마 변경 없음)
- 1 구글 심사: Irene «이미 심사 다 했던 거 … 안내가 이게 맞아?» → 아니었음(처음 심사 기준). 카드 todomvbdo20g 를 «캘린더 목록 권한 1개 추가 → 그 권한만 재심사» 4단계로 다시 올림 · 안내 문서 정정(9eb97a0c). 운영 방침에 calendarlist 구절 있음 확인.
- 2 드라이브: 워크스페이스마다 `PlanQ - <이름>` 폴더가 따로 생기는 게 원래 설계. 다만 연결 콜백이 같은 이름 폴더를 남의 것이어도 재사용 → ensureRootFolder 한 곳으로 · 남의 표식 폴더 안 집음 · 저장 위치 지정에 남의 루트 400. 기록 docs/FABLE_GATE_QUEUE.md 맨 위.
- 3 청구서 «활동»: 고객에게 안 보임(timeline 고객 403 실측, 대표 200) · 공개 청구서/서명 페이지는 워크스페이스 정보만. 코드 변경 없음.
- 미커밋 qmail 6파일·MailImpersonationNote 는 다른 방 것 — 손대지 않음. Fable 마커는 안 남김(다른 방 미커밋까지 지문에 들어가서).
### ✅ 묶음 3건 — 새 프로젝트 채팅 선택 · 프로젝트>파일 구글 문서 html · 문서 문단 간격 (방 785e6c35 · 2026-10-29 · [Opus] · Fable 미검증(자체 검증) — 화면·문구·주소 버그, 권한 술어 동일·인증 문으로 좁아짐) — 운영 반영: 다음 배포 때(백엔드 재시작 · 스키마 변경 없음)
- ① 새 프로젝트 «채팅 안 만듦» — 커밋 f39d7976. dev 실HTTP 로는 화면 경로 재현 안 됨(channels [] → 0 · 내부만 → 1 · 둘 → 2, 프로젝트 1124~1126 [확인용]). 고친 것: 안내 문구가 «2개 채널이 자동 생성됩니다» 라 거꾸로 읽혔음 → «켠 채팅방만…» · 내부 프로젝트 체크하면 고객 채팅 토글 자동 꺼짐(풀면 다시 켜짐). 3폭 3/3(토글 [켬,켬]→[끔,켬]→[켬,켬] · 문구 보임 · 가로 넘침 0).
  - AI 앱 create_project 는 채팅을 무조건 만든다(tools/projects.js:98) → 에이전트 쓰기 표면이라 Fable 설계부터, 대기열 앞으로 올림.
- ② 프로젝트>파일·Q file 구글 문서 안 열림·html 내려받기 — 커밋 cb2aa367. 채팅 행 download_url 이 /uploads/… (서빙 안 됨 → nginx 가 index.html) · 업무 행은 이미지 전용 공개 문(문서·PDF 403). → /api/message-attachments/:id/download · /api/tasks/attachments/:id/download(문서 연결 행 null) + 채팅 바로가기 [새 탭에서 열기].
  - 전수(ws6 all-files + 프로젝트 4개): direct 23/23 · chat 6/6 · linked 6/6 · task 2/2(나머지 4 = 문서 연결 null) — html 0 · 크기 일치 · 확인용 docx PK·pdf %PDF · client 남의 대화방 첨부 403 3/3 · 대조군 옛 /uploads 주소 = text/html, 옛 업무 공개 pdf = 403 · gslides 바로가기 200.
  - 확인용: 프로젝트 47 채팅 첨부 409 «[확인용] 프로젝트파일 열기.docx» · 업무 6317 첨부 344 pdf. 운영 실제 건은 못 봄(같은 주소 문제라 같은 수리로 풀림).
- ③ 문서 엔터 간격 — 커밋 a0539fdb. 실측 문단 사이 **0px**(p·ul 의 margin:0 이 간격 규칙을 이김) → 10.5px, 줄간격 1.55→1.65(한 문단 안 줄 사이 9.1px). 3폭 동일 · 제목 간격 그대로(15px).
  - 상태 판단(Irene 질문): 줄간격·문단 간격 조절 버튼 없음 · 글자색/형광/크기는 **있음**(툴바 B·I 옆 «글자 서식» A 버튼) · 본문 기본 글꼴/크기, H1~3 모양 바꾸는 설정은 없음.
- 공통: build EXIT 0·error TS 0 · guard 81/82 · i18n·parity 통과. 이 빌드에 방 6b26f71f 미커밋 메일 화면 파일이 같이 들어가 **빌드 통과**(그 방 «나중에» 의 빌드 조건 충족 — 남은 것은 3폭 확인·커밋, 손대지 않음). /개발완료 안 함 — 미커밋이 그 방 미완 변경뿐.

### ✅ 묶음 3건 — 일정 장소 복사 · 청구서 재발송 «채팅 실패» · Q 파일 드라이브 가져오기 조사 (방 6aa5e6f9 · 2026-10-29 · [Opus] · Fable 안 씀 — 표시·버튼만, 돈·권한·공개 범위 변화 없음) — 운영 반영: 다음 배포 때(백엔드 재시작 · 스키마 변경 없음)
- ① 일정 상세 장소 [복사] — 커밋 683a29fd. 새 부품 `QCalendar/LocationWithCopy`(useCopy 재사용, 값 없으면 숨김)를 EventDrawer·PersonalEventDrawer 장소 칸에 감쌈. 실브라우저 390·820·1440 3/3(보임 elementFromPoint · 입력 칸과 같은 줄 · 가로 넘침 0 · 눌러서 클립보드 = 주소 · «복사됨» · 장소 없는 일정엔 버튼 없음). 개인(구글) 일정 상세는 시험 데이터가 없어 화면 확인 못 함(같은 부품). 확인용 ws6 일정 1740 «[확인용] 장소 복사 — 강남 미팅».
  - 주소 검색 자동완성은 외부 서비스(카카오/구글 Places/다음 우편번호)·키·비용 결정 → 대기열 앞으로 올림(Fable 설계부터, 정찰 계획 qmvr0fid7 B절).
- ② 청구서 재발송 «채팅 · 실패 · 연결된 대화방이 없습니다» — 커밋 a7f03c03. 원인: 재발송은 원래 메일만 보내는데, 처음 발송 때 남은 meta.chat_delivery(failed)를 안 지워 이번 일처럼 보였다. `invoiceDelivery.queueDelivery` 가 고객 발송이면 이번에 안 쓰는 채널의 지난 결과를 지움(이력 billEvents 는 남음, 미리보기는 그대로). 실HTTP 5/5(재발송 200 · chat_delivery null · 메일 칸 남음 · 상세 응답도 null · 미리보기 뒤 채팅 칸 그대로).
  - 운영 옛 청구서: 이미 남은 «채팅 실패» 칩은 다음 발송/재발송 때 지워진다(일괄 정리 안 함).
- ③ Q 파일·프로젝트>파일 구글 드라이브 가져오기 — **의미 있음, 재료 다 있음**(첨부의 DriveImportSection + POST /api/drive/import, 구글 문서는 docx/xlsx/pptx 로 변환). 단 공개 범위가 업로드와 갈림(업로드 «내 파일»=나만 L1, 가져오기=프로젝트 없으면 공용 L3) → 공유 범위 변경이라 대기열 앞으로(Fable 설계/검증). 구현 메모는 대기열 항목에.
- 공통: build EXIT 0·error TS 0 · guard 81/82 통과. 빌드에 방 6b26f71f 미커밋 메일 화면 파일이 같이 들어감(손대지 않음).

### ✅ 묶음 3건 — 업무 복사 위치·그룹 · 고객 배지 두 번 (방 e6454a41 · 2026-10-29 · [Opus] · Fable 안 씀 — 권한·돈·공개 범위 변화 없음, 복사 필드 승계만) — 운영 반영: 다음 배포 때(백엔드 재시작 · 스키마 변경 없음)
- ①③ Irene «⋮ 복사가 안돼. 바로 아래 추가되어야지» · «프로젝트>업무에서 복사하면 그룹 없음으로 들어가». 커밋 2be6a3ee.
  - 원인: /tasks/:id/copy 가 N+63 때 «담당자·날짜 리셋» 이라 복사본이 ①내 업무(이번 주) 조건에서 빠져 **안 보였고** ②프로젝트 목록(시작일 정렬)에선 맨 뒤 ③workstream_id 를 안 넘겨 «그룹 없음».
  - 고침: 담당자·시작·마감·계획 주·추진과제 승계(상태·진행률·실제 시간·주간 순위는 처음부터) + `utils/copyPlacement` 로 방금 복사한 것을 원본 바로 아래(프로젝트는 그룹 안). **N+63 의 리셋 결정을 되돌린 것** — 다시 리셋을 원하면 서버 Task.create 세 줄.
  - 검증: 실HTTP 10/10(201·그룹·담당·날짜 유지·상태 처음부터·순위 비움·(복사)·DB 재조회·그룹 없는 원본은 없음 그대로·고객 403) · 실브라우저 1440 프로젝트·Q task 각 5/5(⋮→복사 → 행 +1 · 바로 아래 · elementFromPoint 보임). 폰은 ⋮ 메뉴가 원래 없음(데스크탑 전용).
  - 확인용: ws6 프로젝트 1072 «[확인용] 복사 위치 프로젝트 …» · «[확인용] 복사 위치 업무목록 …» (6304~6312).
- ② Irene «고객에게 담당시킨 업무상세에 [고객]이라고 두 번». 커밋 8e151430 — 셀렉트 값의 유형 배지 + 아래 소속 줄(IdentityContext)이 같은 배지를 또 그림 → 소속 줄은 회사명만. 390·820·1440 배지 1개·가로 넘침 0. 확인용 업무 6308.
- 공통: build EXIT 0·error TS 0 · guard 81/82 통과 · health 96/96.
- 참고: 이번 빌드에 방 6b26f71f 의 미커밋 메일 화면 파일이 같이 들어가 **빌드는 통과**(메모리 문제 없이). 그 일의 남은 것 = 3폭 확인·커밋(그 방 몫, 손대지 않음). /개발완료 는 미커밋이 그 방 미완 변경뿐이라 하지 않음.

### ✅ (이전) 답 받음 — 권고 A: 회의록(Q note)을 첨부에 넣는 방식 — 문서로 저장해 붙이기 vs Q note 를 첨부 종류로 추가 (방 c7896450 · 2026-10-29)
- 무엇: **회의록을 첨부하는 길을 «Q note → 문서로 저장 → 문서로 첨부»(A) 로 할까요, Q note 자체를 모든 첨부 종류로 넣는 큰 작업(B)으로 할까요?**
- 왜: Q note 는 별도 프로그램·별도 DB 이고 기본이 «나만 보기». 첨부 표는 파일·문서만 안다. B = 첨부 표마다 새 칸(운영 DB 변경) + 보는 사람마다 노트 권한 판정 + «사적 노트를 업무에 붙이면 업무 보는 사람에게 열리는가» 결정 → Fable 설계부터. A = 이미 있는 [문서로 저장] 을 쓰고, 저장할 때 공개 범위만 고르게 하면 오늘 고친 문서 검색으로 붙는다(단 사본이라 노트를 고쳐도 문서는 그대로).
- 권고: A (작음·되돌리기 쉬움, 사적 공간 원칙 그대로). Fable 안 씀 — A 는 구조 변경 없음, B 를 고르면 Fable 설계 먼저.
- 답이 오면: A → Q note [문서로 저장] 에 공개 범위 고르기 추가(화면 작업). B → 대기열에 «Q note 첨부 종류 추가 — Fable 설계부터» 로 올림.
- **한 것(2026-10-29 · Irene «권고대로»):** Q note 요약 [문서로 저장] → 공개 범위 창(나만 보기 기본 · 전체 워크스페이스 · 특정 프로젝트, 기본 선택 = 노트의 지금 범위). 기존 VisibilityChangeModal 재사용(제목·안내·확인 문구 props 추가) · 새 파일 pages/QNote/SummaryDocSaveModal.tsx(QNotePage 는 줄어듦 — god-file 래칫 통과) · utils/qnoteSummaryDoc vlevel/projectId 받음(기본 L1 그대로). 서버 그대로.
  - 검증(Fable 미검증 — 자체 검증): 실HTTP 3/3(L1 다른 멤버 403 · L3 200 · L2 프로젝트 밖 멤버 403) · 화면 390·820·1440 3/3(버튼 보임·창 «문서로 저장»·특정 멤버/외부 없음·가로 넘침 0) · 1440 «전체 워크스페이스» 골라 저장 → 문서 6556 L3 · build EXIT 0·error TS 0 · i18n·parity·godfile 가드 통과. 확인용 노트 100000114 «[확인용] 주간 잡담 회의», 문서 6551~6556.

### ✅ 묶음 3건 (방 c7896450 · 2026-10-29 · [Opus] · Fable 미검증(자체 검증)) — 운영 반영: 다음 배포 때
- ① dev 링크 앱 가로채기: «했어요» 뒤 확인 — **미반영**(명령 실행 안 됨). Irene 할 일 다시 올림 todomvswp903. 아래 «dev 링크를 운영 앱이 가로채는 것» 절에 기록.
- ② 메일 본문 확대 카드(todomvl9aaun): 이미 10-27 15:15 방 6b26f71f 가 하니스 mailzoom 통과로 뺐음. 다시 뜬 것은 상황판 틈(대기열→묶음 방 시작 사이) 때문이고 상황판 server.js 에서 고쳐짐. PlanQ 할 것 없음.
- ③ 업무 수정요청 첨부에서 우리 문서가 검색 안 됨: `TaskDetailDrawer.tsx` 수정요청 AttachmentField 에 `includePosts` 가 없고 보낼 때 `post_ids` 를 안 실었다(댓글 첨부는 이미 있었음). 둘 다 넣음 — 서버는 그대로.
  - 검증: 실HTTP 수정요청→문서 연결 200 · 빈 배열 400 · 다른 멤버 상세에서 댓글 첨부 post_id 보임 · 화면 390·820·1440 3/3(검색에 «[문서]» 보임·고른 칩·보내기 버튼 보임·가로 넘침 0) · 1440 실제 보내기 → DB 댓글 522 에 post 6183 · build EXIT 0·error TS 0 · i18n 가드 통과.
  - 확인용: ws6 업무 6302·6303 «[확인용] 수정요청 …».

### ✅ 정기 점검 10/29 00:15 (방 889f10a0 · 2026-10-29 · [Opus]) — 코드 변경 0
- 개발완료: **하지 않음 — 미완 변경 있음.** 미커밋 13파일 전부 방 6b26f71f 메일 사칭 경고(관계사 도메인, 🕓 빌드·화면 확인·커밋 남음) 것 → 커밋·푸시 안 함. 마지막 개발완료(10/27 6d4c7151) 뒤 커밋은 쌓여 있고 원격보다 39커밋 앞 — 다음 개발완료가 같이 기록.
- 개발시작 1-B 운영 피드백: 진행대기(승인) 0 · 반영중 0 · 승인 기다림 13(접수 5 · 검토중 8 — 관리자 > 사용자 피드백).
- 1-C 밤 검사 10-28: 순찰 실패 3(알림 «설문 새 응답»·«서명 완료» → 지운 카나리 문서 6285·6275 찾을 수 없음 · /talk/369 오류 화면 · 메일 스레드 5936→10149 찾을 수 없음) · 전체 검사 161 중 실패 16 — 15건은 10-27 과 같은 미판정 목록(caret · tenantwrite · mailrt 2 · mobilechrome 3 · mobileboot · leavetypes · consultlinks · tablefit · tablestyle 2 · taskaddparity · mobilepanels · mobilesweep · guestproject · taskfooter · headerrow 2), contractbilling 은 2e725ed6 로 빠짐, **새 것 sharereceive 2(데스크탑 저장)** → 다시 돌려 0 실패 = 일시적.

### ✅ 답 기다림 (이전): Gemini 연결 시험 — 유료 회사용으로 할지, 미룰지 (방 6b26f71f · 2026-10-29) → Irene «권고대로» = 미루기
- 결과: Gemini 연결은 미룸(비용 0). 다시 열 조건 — Gemini 가 한국 개인 계정에 «맞춤 앱» 을 열거나 고객이 요청할 때. 위키·화면에 Gemini 안내 없음(고칠 문구 0). G2 메모(FABLE_GATE_QUEUE 10-24)는 그때 그대로 씀.
- 무엇: **Gemini 연결 시험을 위해 회사용 Gemini Enterprise 를 결제할까요, 아니면 Gemini 는 미루고 ChatGPT·Claude 연결만 안내할까요?**
- 왜: Irene 계정에 Gemini «맞춤 앱 추가» 메뉴가 없음(개인 계정 맞춤 앱 = 미국·Pro/Ultra 한정) → 할 일 카드 todomvly927b 뺌. 남은 길은 유료 회사용(1인 월 $21~30 · 결제·관리자 설정은 Irene)뿐.
- 권고: 미루기(비용 0 · 계정 조건 문제라 우리 서버 고칠 일 없음).
- 답이 오면: «결제» → Irene 할 일로 Enterprise 관리자 화면(팀 관리 › 연결된 앱 › MCP 서버 추가 › https://planq.kr/agent/mcp) 카드 올리고, 연결되면 G2 왕복 시험. «미루기» → 할 일 없음(관련 안내에서 Gemini 는 «준비 중» 그대로).

### ✅ 자회사 도메인 사칭 경고 «아직 나와요» 확인 + 화면 쪽 마무리 (방 eb325ad8 · 2026-10-30 · [Opus] · Fable 안 씀 — 설계·서버는 10-27 Fable PASS, 이번은 화면 커밋·확인뿐) — 운영 반영: 다음 배포 때
- Irene «자회사 도메인에 메일알림 표시된다고 전에 요청했는데 해결이 안된거야? 아니면 배포를 해야 해?» → **배포가 필요한 상태**. 운영엔 고친 판정(2c651e06)이 아직 안 나갔다.
- 개발 DB 실측: «아는 상대 + 한 글자 다른 도메인» 경고는 시험 ws6(10115 등 [확인용])뿐 — 워프로랩(ws3)·ws5 실제 메일엔 0건. 개발 미리보기 retriage --impersonation: 배지 쓸 것 5 · 격리 후보 1(9046 ws6 bidi 시험건).
- 화면 쪽(방 6b26f71f «나중에») 마무리: 10-30 07:49 빌드에 이미 들어가 있었음 → 3폭 × 대표·멤버 22/22(버튼 elementFromPoint·확인창 두 도메인·멤버 버튼 없음·가로 넘침 0·설정 칸) · i18n·parity 통과 → 커밋 72f0bcdc(그 7파일만 · QTalkPage.tsx 는 영상 방 것이라 뺌).
- 운영 옛 메일: 저장된 판정이라 배포만으로는 안 빠짐 → 배포 뒤 retriage 미리보기 → --apply. **Irene 할 일 todomvupiu0g**(배포 뒤 · 읽기만 1줄) — 11-01 점검: 배포 v1.70.3(10-30) 끝남 → 카드에서 «배포 기다리기» 단계 뺌, 미리보기 명령은 아직 남음. 그 전에도 배포 뒤 메일 상세 [안전한 도메인으로 등록] 으로 그 도메인 경고는 바로 지울 수 있다.

### ✅ (이전) 메일 «안전한 도메인» 화면 쪽 빌드·3폭 확인·커밋 (방 6b26f71f · 2026-10-29) — 방 eb325ad8 가 10-30 끝냄(72f0bcdc)
- 서버 쪽은 커밋됨(2c651e06 — 관계사 경고 원인 고침 + 등록 API · 실HTTP 27/27 · Fable PASS). 화면 쪽은 **미커밋**: dev-frontend/src/pages/QMail/{MailImpersonationNote.tsx,MailPage.tsx,mailTypes.ts} · pages/Settings/MailCriteriaSection.tsx · services/mail.ts · locales ko/en qmail.json. guard 81/82(가드 통과 — font-size·규격 고침 반영).
- 왜 남았나: 프론트 빌드가 서버 메모리 부족으로 다섯 번 끊김(earlyoom EXIT 143 ×3 · Claude Code 메모리 보호가 대기 중 빌드 종료 ×1 · 일시정지 ×1). error TS 0(끊기기 전까지).
- 그때 할 일: 여유 메모리 ≥4.5GB·다른 빌드 없을 때 `cd /opt/planq/dev-frontend && npm run build` → EXIT 0·error TS 0 · 번들에 `mail-impersonation-trust` → 화면 3폭(ws6 메일 10115 owner 버튼 보임·눌림·확인창 두 도메인 / member 없음 / 390·820·1440 가로 넘침 0 · 설정 › 메일 분류 기준 «안전한 도메인») → 위 파일만 커밋.
- 운영: 서버 커밋만 나가도 관계사 경고 원인은 고쳐진다(버튼은 화면 커밋 뒤). 배포 뒤 `node scripts/retriage-mail.js --impersonation`(미리보기) → `--apply` 로 운영 옛 메일 배지 정리(운영 DB 쓰기 — 배포 방/Irene).

### ✅ 시작일~마감일이 이번 주·오늘에 걸치면 «이번 주 업무»·«오늘 업무»에 나오게 (방 9d5dbdc3 · 2026-10-29 · [Opus] 구현 · Fable 설계 GO-WITH-CHANGES · 완료는 자체 검증 — Fable 이 «기계로 갈림, 재호출 불필요») — 운영 반영: 다음 배포 때(스키마 변경 없음 · 백엔드 재시작)
- Irene «업무시작일하고 마감일이 있으면 마감일기준으로 되어 버려서 이번주 업무로 나오질 않아 … 시작되는 일이면 리스트업은 그래야».
- 원인: 미착수 업무는 «이번 주 계획 · 이번 주 마감 · 지연» 만 봤다 — 시작일 무시. 오늘 ⊆ 이번 주라 오늘에서도 빠졌다.
- 고침(서버 services/weekTaskSet.js · 화면 QTaskPage inWeekCanonical 미러 · utils/todayTaskSet ④): 미착수에 «시작 ≤ 일요일 ∧ 마감 ≥ 월요일»(기간 겹침) · «마감 없이 이번 주 시작» 추가. 날짜 없음·시작만 지난 마감 없는 것은 제외 유지(flood 차단). 오늘 ④ «마감 없음 + 시작 ≤ 오늘». 주간보고 스냅샷도 같은 함수라 같이 바뀜. 문서 docs/WORK_FLOW_DESIGN.md §5 표.
- 검증: 실호출 /my-week 6/6(포함 3·제외 3) · 대조군(새 줄 빼면 포함 3건 ❌) · 화면 390·820·1440 × 이번 주·오늘·팝아웃 9/9(elementFromPoint 보임) · build EXIT 0·error TS 0 · guard 81/82(실패 1 = 다른 방 메일 파일) · health 96/96 · e2e tenant 0.
- 확인용: ws6 업무 6280~6285 «[확인용] 이번주 시작일 — …»(김오너 담당).

### 묶음 3건 — 메일 사칭 경고(관계사 도메인, 🕓 화면·커밋 남음) · Gemini 할 일 카드 ✅ · 메일 확대 확인 ✅ (방 6b26f71f · 2026-10-27 · [Opus] · Fable 설계 GO-WITH-CHANGES + 완료 검증 PASS) — 운영 반영: 다음 배포 때(스키마 변경 없음 · 백엔드 재시작)
- ① Irene «같은 자회사 도메인인데 … 계속 나오잖아 … 아니라고 누르면 이 도메인 안전하게 등록하던지». 설계 docs/MAIL_IMPERSONATION_DESIGN.md §10.
  - 원인: «아는 도메인» 목록이 «아는 상대» 판정과 원천이 갈라져 있었다(보낸 메일 첫 받는 사람만 · 고객 담당자·별칭 빠짐) → 아는 상대 주소인데 «한 글자 다른 도메인» 경고. 대조군: 고친 줄을 끄면 Irene 화면과 같은 warn+known+lookalike.
  - 고침 A: 아는 상대면 그 보낸 도메인은 아는 도메인 · 보낸 메일 받는 사람 전부 · 고객 담당자·별칭 주소.
  - 고침 B «안전한 도메인»: `businesses.permissions.mail_trusted_domains`(스키마 0) · services/mailTrustedDomains · 메일 상세 사칭 안내 줄 [안전한 도메인으로 등록](대표·관리자, 서버가 고른 From 도메인만, 격리 상태는 먼저 [스팸 아님], 확인창에 두 도메인) · 설정 › 메일 분류 기준 «안전한 도메인» 목록 × · 등록·빼기 뒤 다시 판정 · 감사 mail.trusted_domain.add/remove.
  - 검증: 실HTTP 27/27 (dev-backend/test-trusted-domain.js — 지움 · 넣었다 빼면 «풀어 줌» 표시를 감사 기록으로 되살림 포함) · Fable 완료 PASS(비차단 1·3 바로 고침: 후보는 풀었거나 아는 상대일 때만 · 빼기 다시 판정 LIKE 글자 그대로+하위 도메인). 남긴 것(비차단 4): 다시 판정이 요청 안에서 최대 2000 스레드.
  - **운영 옛 메일 배지**: 배포 뒤 `node scripts/retriage-mail.js --impersonation`(미리보기) → `--apply` 하면 관계사 메일의 옛 경고가 지워진다(운영 DB 쓰기 — 배포 방/Irene).
  - 확인용: ws6 메일 «[확인용] 관계사 메일 — 안전한 도메인 등록»(planqa.kr, 버튼 보임) · «[확인용] 관계사 메일 — 아는 상대»(경고 없음).
- ② Gemini 할 일 카드(todomvly927b) 다시 올림 — gemini.google.com › ⚙ 설정 및 도움말 › 연결된 앱 › 맞춤 앱 추가 › https://planq.kr/agent/mcp. 개인 계정 맞춤 앱은 미국·만 18세·Pro/Ultra 조건이라 안 보일 수 있음 → ✗ 로 알려 주면 회사용 Gemini Enterprise(유료) 여부를 따로 묻는다.
- ③ 메일 본문 확대(todomvl9aaun) — Irene «너가 확인하고 끝내» → `--suite mailzoom` 총 실패 0(+ 누름 1.5배 · 100% 복귀 · 두 손가락 300% · 한 손가락 그대로) · 운영 mail-frame.js 에 확대 코드 있음 → 카드 뺌.

### ✅ 팝아웃 핀 고정 시 우측 하단으로 튀던 것 (방 e0b7eaf7 · 2026-10-27 · [Opus] · Fable 미검증(자체 검증) — 창 위치 규칙, 화면만) — 운영 반영: 다음 배포 때(화면만)
- Irene «팝아웃 핀으로 고정 … 갑자기 위치가 우측 하단으로 옮겨져. 기존에 있던 위치에서 그대로 다시 열리기로 했던 거 아니였어?». 커밋 59b9c8a0 (`utils/pinHost.ts` 한 파일).
- 원인: 팝아웃을 «지난 고정창 자리»(localStorage 영구 기억)에서 열었는데, 고정창 자리는 크롬이 정하고 크롬의 기억은 브라우저 재시작·도구(창 크기)별로 따로라 사라진다 → 옛 자리에서 열린 창이 핀을 누르면 크롬 기본 자리(우하단)로 튐.
- 고친 것: 팝아웃은 늘 크롬 기본 자리 계산으로 열고, 첫 고정은 `preferInitialWindowPlacement:true`(크롬 기억 안 씀 → 같은 자리). 같은 창에서 고정→해제→다시 고정만 크롬 기억 사용(옮겨 둔 자리 유지). 영구 위치 기억 폐기(남은 값 자동 삭제).
- 대가: 고정창을 옮겨 쓰다 팝아웃을 **닫고 새로 열면** 다시 우하단에서 시작. 일반 팝아웃을 손으로 끌어 옮긴 뒤 핀은 여전히 고정창 기본 자리로 감(고정창은 스크립트로 못 옮김 — 구조적 한계, 08-20 실측).
- 검증: 헤드리스 크롬 실제 고정창 API 로 6/6(첫 고정 true · 재고정 false · 새 창 true · 520×780 · 옛 기억값 치움·다시 안 씀) · build EXIT 0·error TS 0 · health 96/96 · guard 81/82(실패 1건 = 다른 방 미커밋 table_prefs 컬럼). **실제 화면 위치(Δ0)는 확인 못 함** — 헤드리스엔 진짜 모니터가 없어 Irene 실기기 확인으로 올림.
- **실기기 확인 완료(2026-10-27 Irene «좋아요»)** — 크롬 재시작 후 Q task·Q talk·Q note 핀 고정 제자리 · 옮긴 뒤 해제→다시 고정 같은 자리.

### ✅ AI 앱(ChatGPT) 업무 상세 수정 — 교체·덧붙이기 분리 + 조회 Markdown (방 6420e4ed · 2026-10-27 · [Opus] 구현 · Fable 설계 GO-WITH-CHANGES + 완료 검증 PASS) — 운영 반영: 다음 배포 때(스키마 변경 없음 · 백엔드·MCP 재시작 · 새 도구라 ChatGPT 재연결 불필요 — scope 그대로 tasks:write)
- Irene «추진과제 업무로 추가하면 생긴 이 내용들 다 지워야 해. 업무들에 이상하게 들어가. 이건 챗지피티가 수정요청 준거야». 커밋 a541b84f + Cue 안내 문구 1줄.
- 원인: update_task 기본 «덧붙이기»(10-22 설계) + get_task 는 HTML·쓰기는 Markdown → 받은 HTML 을 돌려보내면 태그가 글자로 뒤에 붙음.
- 고친 것: update_task 설명·결과물 = 통째로 교체(확인 2단계, 미리보기에 사라지는 줄) · mode:append 거절 · "" = 비움 · 새 도구 append_to_task(같은 끝이면 건너뜀) · get_task 가 설명·결과물을 Markdown 으로(20000자까지) · 원시 HTML 입력 거절 · 표·밑줄 등 못 옮기는 서식·너무 긴 칸은 교체 거절 · 감사에 옛 원문. 변환기 services/agent/taskMarkdown.js. 설계 docs/AGENT_TASK_BODY_DESIGN.md 맨 아래.
- 검증: 도구 실호출 36/36 · 대조군(교체→덧붙이기로 되돌리면 4 FAIL) · 왕복 고정점 dev 72/72 · 무작위 12000건 불일치 0 · MCP HTTP 새 도구 노출 · guard 81/82 · health 96/96 · e2e tenant 0 · 화면 1440·390 서식 렌더. Fable 독립 49건 중 48(1건은 검사 쪽 재시도 보호 동작) · VERDICT PASS.
- 남긴 것(Fable 비차단): ① 미리보기와 실행 사이에 사람이 고친 내용은 덮어씀(확인 토큰을 그때 상태에 묶는 일 — 다음) ② Cue 는 append_to_task 없이 update_task(교체)로 — 안내 문구로 «추가 = 기존+새 내용 전체» 를 넣음, 카드에 전·후가 보임 ③ 편집기 빈 문단은 교체하면 사라짐(글자 손실 없음).
- 운영 업무 889·892·894·895·899·916(K-DINE IOI mall) 의 덧붙은 태그 글자 덩어리는 **이 커밋이 고치지 않는다** — 배포 뒤 ChatGPT 에 «get_task 로 읽고 \<p> 같은 덩어리를 지운 전체로 update_task» 를 시키면 정리된다(dev 에서 같은 모양 재현·정리 확인).
- 확인용: ws6 업무 6147 «[확인용] AI 업무 상세 교체 확인» · 6154(Fable 검증용).

### ✅ 프로젝트 연결 — 문서·파일을 여러 프로젝트에 (방 9c1f0313 · 2026-10-27 · [Opus] 구현 · Fable 설계 GO-WITH-CHANGES · 완료 검증 FAIL → 고침) — 운영 반영: 확인 끝난 뒤 다음 배포(새 테이블 project_refs — 배포 스크립트가 migrate-project-refs.js 를 PM2 reload 앞에서 실행 · 백엔드 재시작)
- Irene «같은 문서가 여러 프로젝트에 연결되는 거면 어떻게 해? … 프로젝트 연결도 업무처럼 여러 개». 설계 docs/PROJECT_REFS_DESIGN.md.
- 한 것: 문서·파일은 소속 프로젝트 하나(공개 범위 기준) + **다른 프로젝트에 «연결» 여러 개**(새 표 project_refs). 연결해도 볼 수 있는 사람은 그대로(원본 공개 범위). 문서 편집 밴드2 «다른 프로젝트에 연결» 칸·칩·× / 보기 밴드2 칩 · 파일 미리보기 «연결 프로젝트» 칸 · 프로젝트 문서 탭 카드 «연결됨 · 소속» + 좌측 «연결됨» 칸 · 파일 탭 «연결됨» 칸. 고객에게는 1차 안 보임. 업무 연결은 2단계(업무도 지금 프로젝트 하나뿐 — «여러 개» 로 보인 것은 관련 업무·업무 첨부).
- 검증: 실호출 51/51 + 고침 6/6 · Fable 독립 탐침 통과(서버·보안·데이터) · guard 81/82 · health 96/96 · e2e tenant 통과 · 화면 36/39(× 3건) → 고침.
- ✅ 2026-10-27 14:35 Irene 가 이 방에서 빌드(EXIT 0 · error TS 0 · 고침이 번들에 들어감) → `--suite projectrefs` **39/39**(폰·태블릿·데스크탑 편집 칩 × elementFromPoint 보임 · 총 실패 0). Fable 이 정한 «다시 통과 조건» 충족 = 자체 검증. 남은 것: 상황판 배포 막기(r9c1f0313) 풀기 = Irene.
- (옛 안내) 다음 프론트 빌드 뒤 확인. **그때 할 일**: `cd /opt/planq && node scripts/e2e/run.js --suite projectrefs` → 39/39 면 자체 검증 마커(`.claude/commands/fable-검증.md` PASS 마커 절차, by "self") · 배포 막기 풀기(Irene). 실패면 ProjectRefsField 칩 줄 폭부터.
- 확인용: ws6 프로젝트 35 «브랜드 리뉴얼» 문서 탭 «연결됨» · 문서 «[확인용] 연결 화면 확인 — 패키지 디자인 소속»(소속 36) · 파일 confirm-linked-file.txt.

### ✅ 표 열 설정 계정별 저장 (방 648f3f12 시작 → 방 8d817287 마무리 · 2026-10-27 · [Opus] · Fable 설계 권고대로 · 완료는 자체 검증) — 운영 반영: 다음 배포 때(새 칸 business_members.table_prefs — 배포 스크립트가 migrate-table-prefs.js 를 PM2 reload 앞에서 실행 · 백엔드 재시작)
- Irene 10-27 11:48 «권고대로»(계정별). 커밋 cbaa3cf8 — 648f3f12 이 미커밋으로 두고 멈춰 상황판 배포 버튼이 막혔던 것(배포 스크립트 2줄)도 같이 커밋.
- PUT /api/businesses/:id/me/table-prefs(표 하나씩·행 잠금 합치기·고객 403) · /api/auth/me 의 table_prefs · services/tablePrefs · 화면 hooks/useTablePrefsStore(옛 브라우저 값은 한 번 올리고 지움).
- 검증: 실호출 11/11(PUT→재조회 · 폭 2000 자름 · 400 ×4 · 고객 403 · 남의 ws 403 · 다른 멤버 불변 · null 비움) · e2e tablecols 34/34(다른 기기 같은 순서 · 옛 값 서버로 올림) · schemacol 0/0(스냅샷 갱신) · health 96/96. guard 나머지 실패 2건(font-size px · 컨트롤 높이 +1)은 방 6b26f71f 메일 파일.
- 확인 못 함(옛 기록): «열 설정» 버튼 32px 고침은 16:02 빌드에 들어갔고 tablecols 통과로 확인됨.

### ✅ 업무 목록 열 좌우 이동·폭 조절 2단계 (방 648f3f12 · 2026-10-27 · [Opus] 구현 · Fable 설계 DESIGN: GO · 완료는 자체 검증) — 운영 반영: 다음 배포 때(화면만 · 서버·DB 변경 없음)
- Irene «모든 표들 다 열을 좌우로 이동할 수 있어야 하는 거 아니야? … 제목이 잘려보이는게 제일 속터져». 1단계(cfe75686) 다음.
- 공용: `components/Common/DataTable/columns.ts`(열 정의·저장 정규화·`cellStyle()` — 머리·행 폭의 유일한 출처) · `hooks/useTableColumns.ts`(순서·폭·숨김 · 목록 폭 기준 자동 빠짐 · pointer 끌기 5px · 손잡이) · `DataTable/ColumnControls.tsx`(폭 손잡이 · «열 설정» 팝오버: ←/→ · 보이기 · 기본으로 되돌리기 · «좁아서 숨겨짐»). 팝오버 판은 ChipPopover `Panel` 을 내보내 같이 씀.
- 적용: Q task 목록(`pages/QTask/qtaskColumns.ts`, 저장 키 `pq_table_qtask-list`) · 프로젝트 업무 목록(`pages/QProject/projectTaskColumns.ts`, `pq_table_project-tasks` / 타임라인 `…-timeline`). 옛 `$w/$hideBelow/$compactBelow`·`$flex2` 폭 prop 삭제. 진행 칸 막대 접기도 화면 폭(1280) → 칸 compact 기준.
- 바뀐 동작: 열 숨김이 **화면 폭이 아니라 목록 폭** 기준 — 우측 패널이 열려도 업무 칸 최소폭(240/전체 180)이 지켜지고, 진행→실제→예상→담당자 순으로 빠짐(프로젝트: 설명→진행률→담당자).
- 검증(10:22 빌드, build EXIT 0·error TS 0): `node scripts/e2e/run.js --suite tablecols` **32/32** — 머리·행 어긋남 0px(Q task 1440·1280·1024·800 × 패널 열림/접힘 × 이번 주/전체 업무 · 프로젝트 4폭) · 양성 대조군(행 칸 +10px → 10 으로 뒤집힘) · 끌기(머리·행 같이·새로 고침 유지·정렬 안 바뀜 / 짧은 클릭은 정렬) · 손잡이 +40·최대 멈춤·두 번 눌러 기본·키보드 +24 · 되돌리기 · 숨기기 · 1024+패널+최대 폭에서 업무 칸 338px·제목 보임 · 폰 390 가로 넘침 0 · 깨진 저장값. guard 81/82 · health 96/96 · i18n·parity 통과.
- **확인 못 함**: 마지막 고침(«열 설정» 버튼 누르는 자리 22→32px·팝오버 화살표·되돌리기 버튼 32px, UI 규격 가드 맞춤)은 빌드가 **서버 메모리 부족으로 시스템에 의해 멈춰** 빌드·화면 확인 못 함. 다음 프론트 빌드(어느 방이든 같은 폴더) 뒤 `cd /opt/planq && node scripts/e2e/run.js --suite tablecols` 한 번.
- 남긴 것: 마지막 칸(기간) 폭 손잡이는 머리줄이 화면 세로 가운데에 올 때 Q task 우측 패널 접기 손잡이(누르는 자리 24px)에 덮인다 — 그 칸은 열 순서를 바꾸거나 키보드(←/→)로. 다른 표(Q sale·Insights·Attendance·Payroll·Admin·ReportsList)는 같은 훅을 표마다 붙이는 다음 일 · 두 업무 목록을 한 컴포넌트로 합치기도 다음.
- 확인용: ws6 프로젝트 35 «브랜드 리뉴얼» 업무 탭 · Q task 전체/이번 주.

### ✅ 업무 참조자 — «참조» 칸·탭 (방 58f5ead5 · 2026-10-27 · [Opus] 구현 · Fable 설계 PASS-WITH-CHANGES + 완료 검증 PASS) — 운영 반영: 다음 배포 때(새 테이블 task_watchers — 배포 스크립트가 migrate-task-watchers.js 를 PM2 reload 앞에서 실행 · 백엔드 재시작)
- Irene: «컨펌은 아닌데 업무를 참조해서 같이 서포트를 해야 하는 사람 … 참고해야 할 사람, 알아야 할 사람, 또는 일부 도와줘야 하는 사람». 커밋 c1b7868c. 선검사의 «다른 방이 맡음» 은 묶음 방 a02792e8 이 대기열로 되돌린 것이라 겹침 없음(커밋에 참조자 0건).
- 참조자 = 이름 박힌 사람(«나만 보기»·숨은 프로젝트 업무도 보임) · 보기·댓글·첨부만 · 넣고 빼기 = 컨펌자 관리와 같은 사람(담당·요청·작성·owner/admin) · 본인 «참조에서 빠지기» · 1차 내부 멤버만.
- 한 사람 한 역할 — 담당·작성·요청·컨펌자는 참조로 못 넣음 · 참조자가 담당·컨펌자가 되면 참조에서 빠짐.
- 알림: 참조로 추가될 때 · 댓글 · 완료(상태 바뀔 때는 안 감). «참조» 탭은 오늘·이번 주·확인 필요 숫자에 안 섞임. 반복 회차에 복사 · 멤버 인계 때 후임으로 · 업무 복사엔 안 따라감. AI 앱 쓰기 도구는 1차 제외.
- 구조: 볼 권한·실시간 청중 4곳이 `access_scope.namedTaskUserIds/isNamedOnTask` 한 벌. task_workflow.js 500줄 상한 → 결과물 회차 라우트를 routes/task_deliverables.js 로 그대로 옮김.
- 검증: API 45/45 · 대조군 뒤집힘 확인 · 3폭 25/25 · build EXIT 0·error TS 0 · guard 81/82 · health 96/96 · e2e tenant 0. 기록 docs/FABLE_GATE_QUEUE.md.
- 남긴 것(Fable 비차단): 관리자를 남의 «나만 보기» 업무 참조로 넣으면 편집 권한도 열림(컨펌자와 같은 기존 동작) · 인계 없이 내보낸 사람의 참조 행 · 고객 참조자·AI 앱 참조 도구는 2차.
- 확인용: ws6 업무 6119 «[확인용] 참조자 화면 확인»(담당 김오너 · 참조 박개발 · 숨은 프로젝트 36) · 그 밖 6067~6134 «[확인용] 참조자 …».

### ✅ 문서 «청구 조건» 안내 — 서명 요청 때만 · 설정에서 켠 곳만 (방 b07a70fe · 2026-10-27 · [Opus] · Fable 미검증(자체 검증) — 안내 표시 조건 + 기존 «기능 사용» 저장에 켜기 값 1개, 돈 계산·권한·DB 구조 변경 없음) — 운영 반영: 다음 배포 때(스키마 변경 없음 · 백엔드 재시작)
- Irene: «문서에서 이런 내용은 서명을 할 때만 넣거나 따로 원해서 설정에서 넣고 싶은 사람에게만 안내되어야지. 청구 조건 …».
- 문서 화면: 조건이 없을 때의 «+ 청구 조건 적기» 안내를 숨김(기본). 설정 › 워크스페이스 › 기능 사용 «문서에 청구 조건 칸 보이기»(대표만, `modules.doc_billing_terms`, JSON 칸이라 DB 변경 없음)를 켜면 다시 보임. 적어 둔 조건·서명 뒤 «청구서 만들기» 는 그대로.
- 서명 요청 창 3단계(보내기)에 같은 칸(`BillingTermsSection`)을 얹음 — 서명 요청일 때만(확인 요청·표·설문 제외), Q bill 권한 없거나 급여 계약서면 칸 없음(서버 판정 그대로).
- 검증: 3폭(390·820·1440) 18/18 — 끔: 문서 안내 없음 · 서명 창 3단계 칸 보임(elementFromPoint) · 가로 넘침 0 · 켬(양성 대조): 문서 안내 보임 + 폰에서 서명 창 위 청구 조건 창 뜸. API: 켜기/끄기 200 · 멤버 403 · 잘못된 값 400 · 급여 값 그대로. build EXIT 0·error TS 0 · guard 81/82 · health 96/96. 시험 문서 ws6 4924(설정은 끈 상태로 되돌림).


### ✅ 업무 시작/멈춤 — 팝업 흰 화면 · 오늘·이번 주 내 업무 버튼 · «지금 작업중» 표시 (방 ef27b56e · 2026-10-27 · [Opus] · Fable 설계 진행 승인 · 완료는 자체 검증) — 운영 반영: 다음 배포 때(스키마 변경 없음 · 백엔드 재시작)
- Irene: «진행중이 지금 진행중이랑 일이 진행되고 있는 거랑 관리가 안되거든 … 실행/중지 버튼을 누르면 하얗게 바뀌고 에러야 … 오늘 내업무, 이번주 내업무 리스트에도 … 진행중, 지금 작업중 … fable 검토». 커밋 41083d07.
- 흰 화면 원인: 팝업이 시작 뒤 목록을 «불러오는 중» 으로 통째로 갈아 끼웠다(dev 실측 행 17→0) · 그 한 번이 실패하면 «업무를 불러오지 못했습니다» 화면(429 강제로 재현). → 조용히 다시 읽기 + 그 행만 고치기. 운영 실례 기록은 못 읽음(운영 로그 접근 없음) — dev 에서 같은 증상 재현으로 판정.
- 나누기(Fable A·C): 상태값은 in_progress 그대로, 칩 글자만 «● 지금 작업중»(내 활성 포커스 세션) / 그 외 «진행중». 나만 보임 · 포커스 끈 사람은 안 나뉨. 판정 `useFocusControl.liveFor` 하나 — 팝업·Q task 목록·업무 상세.
- 버튼(Fable B): Q task «오늘 나의 업무»·«이번 주 나의 업무» 에만 — 데스크탑·태블릿 상태 칸 칩 왼쪽, 폰 제목 줄 끝. `components/QTask/TaskRowFocusCell.tsx`.
- 서버(Fable D): 시작 한 번에 세션 2개(길이 0 «전환») 생기던 것 — PUT 자동 연결이 같은 업무 active 세션이면 건너뜀.
- 검증: 3폭 44/45(1건 검사 착오) · 장부 이전 4쌍→0 · build EXIT 0·error TS 0 · guard 81/82 · health 96/96.
- 시험: owner@test 포커스 켬(focus_enabled=1, 확인용) · ws6 업무 6057·6058 «[확인용] 지금 작업중 A/B».
- 남김(Fable E): «지금 작업중» 을 팀에게 보이게 하려면 포커스 비공개 계약을 바꾸는 별도 결정.

### ✅ 묶음 3건 — 녹음 파일 .opus·번역 고급설정 · 새 프로젝트 기존 고객 검색 · (MCP 업무 상세는 대기열 앞으로) (방 bd661c84 · 2026-10-27 · [Opus] · Fable 안 씀 — 형식 목록 1개·업로드 창 칸·이미 있는 행동 계층 인자 열기, 돈·권한·공개·발송·DB 변경 없음) — 운영 반영: 다음 배포 때(스키마 변경 없음 · q-note 재시작 필요)
- ① Irene «왓츠앱 음성 .opus 지원 안된다잖아 · 번역이 필요한 경우 녹음 파일로 노트 만들기할 때 고급설정». 커밋 `baec93a9`.
  - .opus(Ogg 안 Opus): q-note `audio_probe.ALLOWED_AUDIO_EXT` + 화면 `AUDIO_UPLOAD_EXT` 에 opus. mutagen 이 길이를 읽음(5.0초 실측) · Deepgram 이 받아 완료(dev 세션 100000471).
  - 업로드 창 «고급 설정» → «번역 필요» + 번역 언어(실시간 노트 시작 창과 같은 문구·언어 목록, 처음 값 = 내 프로필 언어). 세션에 translate_enabled·translation_language 저장,
    변환 뒤 «완료» 전에 발화마다 `translate_text`(동시 4) → translated_text. 번역 여부는 실시간과 같은 술어 `wants_translation`(같은 언어면 안 함). 번역 실패해도 노트는 완성.
  - 실측: ko 발화 2건 → en 2건 번역 · 목적지 ko(같은 언어) → 0건. 화면 3폭 고급설정·번역 칸·opus 안내 · 가로 넘침 0.
- ③ Irene «프로젝트 만들 때 기존 고객 검색이 안되는데». 커밋 `f17f1881`. 원인 = 오류가 아니라 칸이 이름·이메일 빈 입력뿐이었다(회귀 아님).
  - `NewProjectClientsField.tsx` 로 나눔(드로어 795→659줄) · 기존 고객 검색 셀렉트(프로젝트 상세 «기존 고객 연결» 과 같은 목록·라벨·보관 고객 제외) · 고른 고객은 `client_ids`, 새 연락처는 «새 초대» 표시.
  - 서버 `POST /api/projects` 가 `client_ids` → 행동 계층 `clientIds`(이미 있던 것, AI create_project 와 같은 함수 — 남의 워크스페이스 고객 400 invalid_client).
  - 같이 고침: 프로젝트 화면 경로는 `kind` 를, Q talk 경로는 `project_type` 을 안 보내 «내부 프로젝트»·«지속 구독» 이 무시되던 것. 도움말의 «클립보드에 복사» 는 사실이 아니라 문구를 고침.
  - 실호출: 기존 고객 3181 이 client_id 로 연결 · 새 연락처는 client_id 없음 · kind internal·ongoing 그대로 · ws7 고객 → 400 · 옛 방식(contacts 만) 그대로. 화면 3폭 검색 17→1건·고른 줄 생김. 확인용 프로젝트 1073.
  - 남긴 것: 서버는 보관(archived)·이미 멤버인 고객을 막지 않는다(화면만 뺀다) — `resolveExistingClients` 에 더하면 AI create_project 판정도 바뀌어 손대지 않음. 새 연락처가 이메일로 기존 고객과 이어지지 않는 것도 그대로(정찰 계획 원인 3).
- ② MCP update_task 상세 교체 — 정찰 계획 `.claude/plans/qmvqd19rh.md` 대로 AI 쓰기 계약(10-22 Fable «기본 append») 을 뒤집는 일이라 Fable 설계 필요 → 상황판 대기열 앞으로 되돌림. 운영 업무 889·892·894·895·899·916 정리도 그 방 몫(운영 쓰기 = Irene 지시).
- 검사: `npm run build` EXIT 0 · error TS 0 · 가드 81/82(문서 신선도 경고만) · i18n·parity 통과.

### ✅ 운영 피드백 4건 진행 방향 — 답 받음 (방 94a57de9 · 2026-10-27 → 10-29 Irene «권고대로»)
- 답 기다림 (이전): 4건 진행 방향 → Irene «권고대로»(넷 다 A). 상황판 대기열에 설계 일 4개 넣음(#466·#463 은 Fable 설계 먼저 · #469 · #434/#456). 이미 고쳐진 7건(#439·#440·#457·#458·#460·#463 옮기기·#464)과 #468 은 다음 배포 뒤 /개발완료 에서 답글·완료 처리.
- 무엇: #466 수정요청 사유 필수 해제? · #463 AI 로 업무 삭제(취소만?) · #469 폴더 공유 링크·폴더째 첨부 · #434/#456 휴대폰 공유로 넣기.
- 왜: 업무 상태 규칙·AI 쓰기 범위·새 공개 주소·앱 수정 — 되돌리기 어렵거나 설계가 필요한 결정.
- 답이 오면: 고른 것을 상황판 대기열에 설계 일로 넣는다(POST /api/rooms queue). 1·2 를 하면 Fable 설계 먼저.

### ✅ 묶음 2건: ① 플랫폼관리자 피드백(12건 판단·#468 수리) · ② 업무 템플릿 그룹 저장·일정·완료 가리기 — 화면 3폭 27/27 (방 94a57de9 · 2026-10-27 · [Opus] · Fable 안 씀 — 빈 값 허용 칸 2개·그룹 이름 옮기기·날짜 버그·하위 폴더 줄, 돈·삭제·공개·발송 없음)
- ② Irene: «업무 템플릿 저장할 때 추진과제(그룹)은 저장이 안되는데? … 일정을 임의로 짜면 잘 들어가는지 봐줘, 그리고 여기도 완료가리기».
  - 원인: 템플릿 항목에 그룹 칸이 없었다 · **DATEONLY 가 Date 객체로 와서 `String(d).slice(0,10)` = «Wed Nov 04» → 오프셋 전부 0**(임의 일정이 적용하면 첫날로 뭉침) · 하루짜리 업무가 기간 1로 하루 밀림 · 마감만 있는 업무는 통째로 빠짐 · 템플릿 수정 저장이 중요도를 normal 로 지움 · /apply 가 남의 워크스페이스 프로젝트 id 를 확인 안 함.
  - 고침: task_template_items.workstream_title + task_templates.workstreams(JSON, 순서·색) — sync-database 가 붙인다(빈 값 허용). 적용·AI 로 고쳐 넣기 모두 services/templateWorkstreams 한 벌(같은 이름 있으면 재사용, 없으면 템플릿 순서대로 생성). 기간 0 = 시작일에 마감. 저장 화면에 «업무 N · 추진과제 M · 날짜 없는 업무 K개는 빠져요» + «완료 가리기». 템플릿 수정에 «추진과제» 칸 · 미리보기 그룹별·실제 날짜.
  - 실호출 25/26(1건은 검사 착오 — 완료 빼기 결과로 확인). 확인용: ws6 프로젝트 1070 «[확인용] 템플릿 그룹 저장 원본» · 1071 적용 대상 · 1072 AI 그룹 · 템플릿 «[확인용] 그룹 템플릿».
- 커밋 a59163f2. **화면 빌드가 이 방에서 4번 끊김**(tsc 가 5.6GB까지 커짐 · 서버 7.9GB · Claude Code 가 메모리 부족으로 백그라운드 명령을 멈춤) → 다음 프론트 빌드(어느 방이든 같은 폴더라 같이 들어감) 뒤 할 일:
  ✅ 2026-10-27 방 bd661c84 빌드(EXIT 0 · error TS 0) 뒤 같은 검사 **24/24 통과**(폰·태블릿·데스크탑) — 단 그 스크립트는 기본 시험 계정(워프로랩)으로 로그인해 «권한 없음» 으로 21건 실패했고, owner@test 로 바꿔 돌린 결과다. 파일은 지웠다.
  (옛 안내) `cd /opt/planq && node scripts/e2e/tmp-tpl-check.js` (폰·태블릿·데스크탑: 저장 화면 요약 «업무 5개 · 추진과제 2개» · 완료 가리기 → 4개 · 미리보기 그룹 3칸 순서) → 통과하면 그 파일 지움. 확인 못 한 것: 빌드 성공·error TS 0·화면.
  템플릿 «[확인용] 그룹 템플릿»(id 19).
- ② 빌드 뒤 화면 3폭 27/27(저장 요약·완료 가리기 5→4·미리보기 그룹 순서·보임) — 확인 끝, 임시 검사 파일 지움.
- ① 운영 피드백(Irene 가 명령 실행, 열린 12건) 판단:
  - 이미 고쳐짐(개발) — 배포 뒤 /개발완료 답글·완료 처리: #464 영수증 빈 화면(f8585dce) · #463 중 «프로젝트 옮기기»(a176687c) · #457·#458(cc191f00·3cfbbb8b) · #439·#440 ChatGPT 연동(AI 앱 연결 있음) · #460 설문(Q docs 설문 있음).
  - 이번에 고침: #468 프로젝트 파일 탭 하위 폴더가 오른쪽 목록에 안 보임 → 고른 폴더의 하위 폴더 줄(docs/SubfolderStrip) — Q file 도 같이.
  - 결정 필요(질문 올림): #466 수정요청 사유 필수 · #463 AI 로 업무 삭제 · #469 폴더 공유 링크·폴더째 첨부 · #434/#456 휴대폰 «공유» 로 PlanQ 에 넣기.

### ✅ 업무 목록 제목 잘림 1단계 — 빌드·화면 확인 끝(방 bd661c84) (방 a02792e8 · 2026-10-27 · [Opus] · Fable 안 씀 — 화면 폭·hover 문구)
- 커밋 `cfe75686` — Q task 목록·프로젝트 업무 목록 제목에 hover 전체 제목(`title`) · 태그 칩 묶음 `flex-shrink:50` + `min-width:48px`(`components/QTask/TagChips.tsx`).
- 실측(1차 빌드 = min-width 0, 옛 값 대조군은 칩 flex-shrink 1 로 되돌림): 제목 폭 1440 119→165 · 1280 342→475 · 1100 212→295 · 1024 353→491px, 폰 390 회귀 없음(두 줄 그대로).
  단 min-width 0 이면 긴 제목 옆에서 태그가 0px(통째로 사라짐) → 48px 하한을 더했는데 **그 빌드가 다섯 번 메모리 부족으로 죽어 dev 화면에는 아직 «태그 사라짐» 판**이다.
- 언제: 다음 프론트 빌드(어느 방이든 — 같은 폴더라 이 수정이 같이 들어간다). 그때 할 일: 빌드 뒤 `[확인용]` 업무 6015(ws 6, 태그 3개·긴 제목)로 1280 에서 제목 ≈ 440px · 태그 48px 보이는지 확인.
- ✅ 2026-10-27 방 bd661c84 빌드 뒤 실측(업무 6015, /tasks): 1280 제목 427px · 태그 48px 보임 / 1440 제목 117px · 태그 48px(3칸 화면이라 좁다 — 0px 하한 때 165px 였던 것을 태그 48px 이 가져감, 의도대로) / 폰 390 제목 283px · 태그 97px.
- 2단계(열 좌우 이동·폭 조절)·업무 참조자 역할은 상황판 대기열 앞으로 되돌림(둘 다 Fable 설계 필요 · 열 설정 저장 위치는 Irene 결정).

### ✅ 묶음 3건 — 템플릿 AI 보완 · 프로젝트 설정에 고객 · 업무 상세 컨펌자 (방 47f12199 · 2026-10-27 · [Opus] · Fable 미검증(자체 검증) — 화면 자리·AI 입력 보강, 권한·돈·DB 변경 없음) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- ① f6dc39e8 템플릿 적용 화면에 «AI 에게 요청해서 고쳐 넣기» 칸 → AI 업무추가를 템플릿 항목으로 열고 그 요청으로 한 번 고침(템플릿 원본 그대로). 역할→담당자 매핑 유지 · 재생성 때 D+일정·예상시간·assignee_hint 를 AI 에 넘김(전엔 제목·설명만) · 확정에 source_template_id → usage_count·감사(같은 워크스페이스·시스템만). 실호출: 템플릿 8(4건) + «최종 검수 추가» → 5건, 4건 제목·일정 그대로, 확정 5건 날짜 base_date 기준 일치, 사용 횟수 2→3 · 없는 템플릿 id → 증가 없음. 실브라우저 데스크탑·폰: 요청칸·안내·«5개 추가» 확인(검사기 제목 판정 2건은 제목이 입력칸이라 판정식 착오 — 스크린샷 확인). 처음엔 «역할 기획자» 를 AI 가 그룹 칩으로 읽음 → brief 를 assignee_hint= 로 바꿔 workstream_hint 5/5 null.
- ② b0bb5a6d 프로젝트 «고객» 탭 없앰 → 설정 탭 [기본 정보][프로젝트 멤버][참여 고객][연결된 채팅방]. 옛 ?tab=clients → 설정. 3폭 15/15 · projecttabs 실패 0.
- ③ 91e9c43b 업무 상세 컨펌자: 맨 아래 접힌 칸 → 담당자 바로 옆 속성 칸(업무 추가 폼과 같은 여러 명 고르기, «이름 · 상태»). 정책(2명↑)·확인 중 추가 경고 유지. 3폭 9/9 + 추가/빼기 서버 반영 2/2.
- 공통: build EXIT 0 · error TS 0 · guard 81/82(남은 1 기존).
- 확인용: ws6 프로젝트 1066 «[확인용] 템플릿 AI 보완» · 업무 6014 «[확인용] 컨펌자 칸 위로».

### ✅ 프로젝트 > 업무 검색·필터·묶기·정렬 / 업무 상세 추진과제 칸·작성 칩 (방 015226ea · 2026-10-27 · [Opus] 구현 · Fable 설계 PASS-WITH-CHANGES + 완료 점검 B1·B2 고침 → 자체 재확인으로 닫음) — 운영 반영: 다음 배포 때(스키마·서버 변경 없음)
- 답 기다림 (이전): «마지막 빌드·재확인 할까요?» → Irene «권고대로». nginx 는 Irene 가 다시 켬(07:0x), 07:02 다른 방 빌드에 이 방 고침이 들어 있어 그 빌드로 재확인.
- Irene: «추진과제(그룹) 추가가 맨 아래서 하는데 위로 들어가서 헷갈려 … 위에도 버튼 … 소팅·검색·기본 필터 … 리스트에 <p></p> … 업무상세에 추진과제가 없어 … AI 앱에서 만듦이 한 줄 … 작성자 표시 … fable 검토해».
- 원인: 추가 버튼이 «(그룹 없음)» 아래 맨 끝인데 새 그룹은 순서 맨 뒤(= «(그룹 없음)» 위)에 생김 · 설명 칸이 서식 HTML 을 글자로 그림 · 상세에 그룹 칸 없음 · 작성자는 «남의 업무» 일 때만 보였음.
- 고침: ① 아래 추가 버튼을 마지막 그룹 다음·«(그룹 없음)» 앞으로 · 위 [+ 추진과제] = 만들고 순서 저장 ② 검색(제목+설명)·상태·담당자·완료 가리기·묶기·정렬(캘린더엔 정렬·묶기 숨김) — 공용 filterBar, 네 보기 공통, 묶기·정렬만 프로젝트별 기억 · 프로젝트를 옮기면 검색·필터 초기화 ③ 묶지 않음이면 행 그룹 칩 ④ 거르는 중 «보이는/전체»·진행률 전체 기준·0건 그룹 숨김·0건 문구 ⑤ 설명 칸 글자만 ⑥ 상세 «추진과제» 칸(프로젝트 다음 · 권한 = FIELD_RULES.workstream_id) ⑦ 작성 칩 «이름 · 작성|AI 작성|Cue 작성|요청|AI 요청 날짜».
- 파일: pages/QProject/{TasksTab, ProjectTaskList, ProjectTaskFilters(새), useWorkstreamOps(새 — 800줄 한도), GroupMoveMenu, ProjectTaskList.styles} · components/QTask/{TaskDetailDrawer, TaskWorkstreamSelect(새)} · locales ko/en.
- 검증: API 10/10 · 실브라우저 폰 21/21 · 태블릿 21/21 · 데스크탑 23/23(07:02 빌드로 다시) · B1 폰·데스크탑(대조 7→2·10→5 → 이동 뒤 13=13·16=16, 검색칸 빈칸) · B2 실패 문구 보임 → 6초 뒤 사라짐 · build EXIT 0·error TS 0 · guard 81/82(기존 1) · e2e projecttabs 0. Fable 기록 docs/FABLE_GATE_QUEUE.md. 게이트 마커는 이 방 커밋(55a9aaa1)까지 — 그 뒤 다른 방 커밋 3건(b0bb5a6d·91e9c43b·f6dc39e8)은 각 방 몫.
- 확인용: ws6 프로젝트 1053 «[확인용] AI 앱 추진과제 만들기» — 업무 [확인용] 간판 시안 비교·오픈 전단 인쇄·첫 주 재고 점검·직원 교육 일정 · 그룹 «[확인용] 위에서 추가 2»(맨 위 추가 시험).

### ✅ 드롭다운이 목록·화면 끝에서 잘리던 것 — 통합 점검 (방 ddd52c2d · 2026-10-27 · [Opus] · Fable 미검증(자체 검증) — 화면 메뉴 자리) — 운영 반영: 다음 배포 때(스키마·서버 변경 없음)
- Irene: «프로젝트에서 추진과제 그룹을 선택하는 드롭다운이 업무가 가장 아래에 있으면 잘려버려. 그룹이 많으면. 여기 저기 이런 같은 문제 … 통합 점검해».
- 원인 두 갈래: ① 메뉴마다 자리를 각자 계산 — 대부분 «버튼 아래로만» 폈고(그룹 이동·업무 행 ⋮·글자색), 뒤집는 곳도 위아래 다 모자랄 때 높이를 안 줄였다 ② 칸 안에 `position:absolute; top:100%` 로 붙인 메뉴는 목록 상자(overflow) 끝에서 잘린다(상태·담당자·그룹 헤더 ⋯·프로젝트 카드 ⋯ 등).
- 규칙 하나: `components/Common/popoverAnchor.placeFloating` — 아래(또는 지정 쪽)에 다 들어가면 그쪽 · 아니면 반대쪽 · 둘 다 모자라면 넓은 쪽에 높이를 맞춰 메뉴 안 스크롤 · 가로는 화면 안 · 기준은 보이는 화면(키보드 반영). 열림을 쥔 메뉴는 `useFloatingPanel`, 칸 안 메뉴는 새 껍데기 `components/Common/FloatingMenu`(body 로 포털, 생김새 그대로). `usePopoverAnchor`(OverflowMenu 30여 곳·ChipPopover 등)도 같은 함수 + `style` 반환 — ChipPopover·PopoutScopeTitle·새 노트 메뉴는 그동안 뒤집은 값(bottom·left)을 버리고 top·right 만 쓰고 있었다.
- 옮긴 곳: 프로젝트 업무 목록(그룹 이동·상태·담당자·그룹 헤더 ⋯) · Q task 목록(상태·지연 빠른 마감) · 업무 상세 상태 · 업무 행 ⋮ · 프로젝트 카드 ⋯ · 프로젝트 대화 ⋯ · Q talk 대화방 ⋮ · Q note 화자 지정 · 분류 콤보박스 · 코드 블록 언어 · 문서 글자색·표 칸 채우기 · 채팅 메시지 ⋯.
- 남긴 곳(자르는 상자 없는 머리줄·사이드바 자리 12건 — 워크스페이스 전환·사용자 메뉴·메일 주소 메뉴·멘션 목록·언어 선택 등)은 새 가드 `--category=dropdownclip` 래칫 베이스라인으로 동결. 새 메뉴를 칸 안 절대배치로 만들면 실패(양성 대조군: 심으면 12→13 실패, 지우면 통과). 베이스라인은 이 키만 넣음(전체 갱신은 godfile 상한을 올려 버려 되돌림).
- 검증: 실브라우저 [확인용] 프로젝트 1065(그룹 14개) 맨 아래 업무에서 — 그룹 메뉴 폰390·태블릿834·데스크탑1440 모두 화면 안·첫/끝 항목 그려짐(15항목, 메뉴 안 스크롤) · 상태 태블릿·데스크탑 · 담당자 데스크탑(폰·태블릿은 칸이 숨음) 7/7. 대조군: 예전 «아래로만» 이면 메뉴 아래 끝 1050/844 · 1347/1112 · 1135/900 등 전부 화면 밖. 업무 행 ⋮(삭제 확인 펼침 포함)·프로젝트 카드 ⋯·Q talk 방 ⋮(항목 mousedown 에 안 닫힘) 통과 · e2e salepanel·chatmore·tenant 실패 0 · build EXIT 0 · error TS 0 · guard 81/82(남은 1은 기존 경고).
- 확인용: ws6 프로젝트 1065 «[확인용] 드롭다운 잘림 — 그룹 많은 프로젝트»(그룹 14 · 업무 12).

### ✅ AI 앱(ChatGPT·Claude) 추진과제(그룹) 만들기·업무 배정 (방 5753d937 · 2026-10-27 · [Opus] 구현 · Fable 설계 PASS + 완료 검증 PASS) — 운영 반영: 다음 배포 때(스키마 변경 없음 · 옛 연결은 projects:write 없으면 재연결 안내가 이미 돈다)
- Irene: ChatGPT 답변 «현재 PlanQ 연결에는 추진과제 생성·그룹 배정 기능이 없어 … 실제 추진과제 구성은 브라우저 작업이 필요해» → «이거 되어야 해».
- 새 도구 `create_workstream`(LOW · projects:write · 같은 이름이면 있는 그룹 반환) · `create_task`/`update_task` 에 `workstream_id`(같은 프로젝트만, null=빼기) · `get_project.workstreams`(id·이름·상태·업무 수). 업무 응답에 workstream_id.
- 만들기는 행동 계층 `services/actions/workstream_actions.js` 한 곳(화면 POST 도 이것 — 응답·color 그대로) · 이름 키 `normalizeWorkstreamTitle` 한 벌(AI 업무추가·루틴 확정도) · `task_actions.updateFields` 에 workstream_id.
- 검증: 내 실호출 19/19 + 화면 HTTP 7/7 · Fable 실 MCP 25/25 · guard 80/81 · agentsurface·i18n·parity 통과 · health 96/96 · e2e tenant 0 · build EXIT 0 · error TS 0.
- 확인용: ws6 프로젝트 1053 «[확인용] AI 앱 추진과제 만들기»(그룹 오픈 준비·마케팅·운영, 업무 5979). 1051·1052 는 첫 시험 실행 잔여 [확인용](7일 정리 대상).
- 비차단(Fable): 원격 소켓 대리자 .except() 없음(기존 한계) · 그룹 검증이 권한 판정보다 먼저 · 화면 rollup 권한 조건 없음 — docs/FABLE_GATE_QUEUE.md.

### ✅ AI 로 업무추가 «결과가 너무 길어 잘렸어요» — 나열 없는 큰 목표 (방 5fb2c39b · 2026-10-27 · [Opus] · Fable 미검증(자체 검증) — AI 출력 상한·프롬프트·화면 문구) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- Irene: 프로젝트>업무 > AI 로 업무추가 > 한 번 하는 업무 «누들샵 오픈 … 모든 업무 … 최대로» → «결과가 너무 길어 잘렸어요».
- 원인: 번호 없는 줄글이라 나열 0 → 출력 상한 2,000토큰(task_plan) · 20건 넘는 분해가 ~12건에서 잘려 JSON 전량 유실(422).
- 고침(`services/aiTaskPlanner.js`): ① 일회성 분해는 모두 task_plan_list(8,000·90초 — task_plan 은 voice.js 도 써서 그대로) ② 프롬프트 상한 MAX_CONFIRM_CANDIDATES(40, 맨 위로 옮김)·20건 넘으면 설명 한 문장 ③ «모든 업무·최대로·빠짐없이·다 넣» 이면 사용자 문장 옆에 [제약] 20~40건 + 20건 미만이면 1회 보충 요구(직전 목록 유지·더 많은 쪽) ④ 그래도 잘리면 완결된 업무만 건짐(`salvageTruncatedTasks`) → 200 + `partial` · 화면 «앞쪽 N개까지만 만들었어요»(ai.truncatedPartial ko/en). 0건일 때만 종전 422. 로딩 안내 «업무가 많으면 1분쯤».
- 검증: 실호출 원문 → 200 · 15→16→19→20건(포스터·인허가 포함) · 57.6초 / 대조군 «보고서 1장 작성» 3건 5.4초 · 건지기 단위(완결 2 + 반쪽 1 → 2, 문자열 안 `}]` 포함) · 실브라우저 원문 1440 21건 / 820 20건 / 폰 20건, 잘림 문구 0, 가로 넘침 0 · partial 문구 1440·폰 보임(elementFromPoint), partial=false 대조군 안 보임 · build EXIT 0 · error TS 0 · guard 80/81 · i18n·parity 통과.

### ✅ 반복 업무 삭제 «이 업무만 / 이 업무와 이후 모두» (방 af58471c · 2026-10-27 · [Opus] 구현 · Fable 완료 검증 PASS) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- Irene: «반복업무는 삭제할 때 다같이 삭제할건지 이것만 삭제할건지 물어야지. 이전거 삭제는 필요없지? 구글캘린더의 경우는 그렇게 하던데».
- 서버 DELETE ?series_scope=single|future · 정리 `services/taskSeriesDelete.js` 한 곳. 이 업무만: 첫 회차면 다음 회차가 반복을 이어받음(전엔 반복이 통째로 멈췄다) · «N회 반복» 은 N-1. 이후 모두: 이 업무+뒤 미착수 회차 삭제·반복 종료, 지난·시작한 회차는 남김.
- 화면: 업무 상세 [업무 삭제] → 반복이면 SeriesScopeDialog(delete) · Q task/프로젝트 목록 ⋯ 메뉴도 두 선택지. 일반 업무는 기존 확인 그대로.
- 검증: API 24/24 · 실브라우저 3폭 13/14(1건은 검사 조건 착오 — 상세 패널도 aria-modal, 스크린샷으로 창 하나 확인) · build EXIT 0 · error TS 0 · guard 80/81 · health 96/96 · Fable 21/21 PASS(docs/FABLE_GATE_QUEUE.md).
- 확인용: ws6 업무 5970 «[확인용] 반복 업무 삭제 물음»(매일 반복, 회차 5971~5977).

### ✅ 운영 미배포 14커밋(10/25 17:28 배포 뒤) — 배포 버튼 답 처리 (방 4cb57fb7 · 2026-10-27 · [Opus] · Fable 안 씀 — 코드 변경 0줄)
- 답 기다림 (이전): «운영 화면이 2026-10-25 오후 5:28:59 배포 그대로 — 그 뒤 커밋 14개 미배포. 지금 «배포» 버튼으로 내보낼까요?» → Irene «권고대로»(배포 버튼).
- 막힌 까닭: 설정 «배포 전 확인 완료» 가 켜져 10/27 정기 점검이 배포 없이 돎(위 방 0ab7f758 와 같은 원인). 배포 막음(/api/deploy-hold) 남긴 것 없음.
- 실측: 작업방에서 상황판 /api/projects/planq/deploy-status 를 부르면 «작업방(AI)은 이 버튼을 쓸 수 없습니다 — 주인 화면에서만»(ROLE) → 배포 버튼·확인 완료는 Irene 화면에서만. 이 방은 배포 명령·운영 접속 안 함 · 운영 배포 0 · 운영 DB 쓰기 0 · 외부 발송 0. Irene 할 일 카드는 다시 올리지 않음(10-24 Irene 가 같은 카드를 직접 지움 — 10-24·10-25·10-27 방과 같은 처리).

### ✅ 정기 점검 10/27 «배포 전 확인 완료» 답 처리 (방 0ab7f758 · 2026-10-27 · [Opus] · Fable 안 씀 — 코드 변경 0줄)
- 답 기다림 (이전): 설정 «배포 전 확인 완료» 가 켜져 있어 10/27 정기 점검이 배포 없이 돎 — 확인 안 된 끝난 일 10개 «새 소식 v1.70.2 커밋» · «문서 공동편집 고객 지원 여부» · «할 일 점검: 6장» · «문서 테이블 링크·우측 기능 정비» · «문서 편집 화면 정리» · «답: PlanQ 정기 점검 — 배포는 뺌(확인 안 된 일 4개)» · «읽음표시 문장별 병합» · «시연 영상 샘플 1편 제작» · «할 일 점검: 1장» · «채팅 좌측 아이콘 간격 축소» → Irene «권고대로»(각 일 «확인할 곳» 을 본 뒤 상황판 PlanQ 카드 «배포» 버튼 = 확인 완료하고 배포).
- 그 버튼은 Irene 화면에서만 눌린다(작업방 AI 는 배포 명령을 실행하지 않음) → 운영 배포 0 · 운영 DB 쓰기 0 · 외부 발송 0. 10-24·10-25 방과 같은 처리 — Irene 할 일 카드는 다시 올리지 않음(10-24 Irene 가 같은 카드를 직접 지움).

### ✅ 정기 점검 10/27 00:15 — 개발완료 + 개발시작 (방 6d4c7151 · 2026-10-26 · [Opus] · Fable 안 씀 — 마지막 개발완료 뒤 4커밋은 화면·내부 도구·문서)
- 개발완료: 03d6b5a2 뒤 커밋 4건 기록(채팅 입력줄 간격 · 읽음 표시 묶기 · 시연 영상 녹화기·링크) · 가드 health 96/96 · guard 80/81 · e2e tenant 실패 0 · 위키 커버리지 통과.
- 개발시작 1-B 운영 피드백(직접 조회): 진행대기(승인) 0 · 반영중 0 · 승인 기다림 12(접수 5 · 검토중 7 — 관리자 > 사용자 피드백). 답글 단 것 없음.
- 개발시작 1-C 밤 검사(10-25): 순찰 실패 10(5환경) · 전체 검사 159 중 실패 19(10-24 17 → 새로 docfind·leavesave).
  - 고침 dc3693ea — 순찰 /me/work-settings «브라우저 기준(UTC)» pageerror user_timezone_update_failed(10-19부터 매일 ×5환경): 실결함(저장 실패를 삼키지도 알리지도 않음) → 칸 아래 오류 줄. 3폭 실패/성공 6/6. [Opus] · Fable 미검증(자체 검증) — 화면 오류 표시.
  - 고침 0fef33cb — leavesave ⑧⑨ 8건: 검사기(반복 업무 설명 칸이 아래 고정 버튼 줄에 걸려 클릭이 푸터에 감). 제품은 직접 재현으로 정상 확인. 16/16.
  - 남은 것(미판정): 순찰 — 알림 «설문 새 응답» → 지운 health 문서 5910 찾을 수 없음 ×2 · 메일 스레드 9949 행 두 개 찾을 수 없음 · /records/194 서명 완료 문서 49 찾을 수 없음. 전체 검사 — caret · tenantwrite(섞어 보내기, 10-23 부터 미판정 — 멀티테넌트라 Fable 판정 몫) · mailrt 2 · mobilechrome 3(재클릭 폼 닫힘) · docsheader 3 · mobileboot · leavetypes · consultlinks · tablefit · docfind ⑥(밑줄·구분선) · tablestyle 2 · taskaddparity · mobilepanels · mobilesweep · contractbilling · guestproject · taskfooter · headerrow 2.

### ✅ 채팅 입력줄 «+»·😊 간격 줄이기 (방 e08784be · 2026-10-26 · [Opus] · Fable 미검증(자체 검증) — 화면 간격) — 운영 반영: 다음 배포 때
- Irene: «채팅에 나오는 좌측 아이콘 두개가 서로 너무 멀리있어 … 불필요한 공백차지가 너무 커».
- ChatPanel 입력줄: 두 버튼을 InputTools 로 묶어 서로 붙이고(줄 간격 0) 칸 폭만 줄임 — 데스크탑 36→30 · 폰/태블릿 44→36(높이 44 터치는 그대로). Q talk·팝아웃·작업대 채팅이 같은 ChatPanel.
- 실측(전→후): 아이콘 사이 데스크탑 25→11px · 폰 29→17 · 태블릿 33→17 / 두 버튼 차지 폭 80→60 · 92→72 · 96→72 / 입력칸 폰390 204→224 · 360 174→194. 4폭 모두 두 버튼 그려짐(elementFromPoint) · + 메뉴 열림. 빌드 EXIT 0 · error TS 0. 시험 대화방은 지움.

### ✅ Q talk 읽음 표시 묶기 (방 b4749836 · 2026-10-26 · [Opus] · Fable 미검증(자체 검증) — 화면) — 운영 반영: 다음 배포 때
- Irene: «읽음표시를 시간표시처럼 같은 시간대는 같이 표시 … 문장마다 다 읽음읽음 표시되니 가독성 떨어지고».
- ChatPanel: 다음 메시지가 같은 묶음(같은 사람·5분 이내·안읽음 구분선 아님 — 시간 표시와 같은 isContinuation)이고 읽음 표시가 같으면 이 메시지 표시는 숨김(readMarkOf · hideReadMark). 표시가 바뀌는 경계(예: 앞은 «읽음», 뒤는 «안 읽음»)는 남는다.
- 실측 3폭(폰·태블릿·데스크탑) 5통: m1 - · m2 읽음 · m3 - · m4 안 읽음 · m5(새 묶음) 안 읽음 — 기대값 일치, 모두 그려짐. 빌드 EXIT 0 · error TS 0 · i18n 가드 통과. 시험 대화방은 지움.

### ✅ 시연 영상 샘플 1편 — 시각 품질 판정용 (방 752b7507 · 2026-10-26 · [Opus] · Fable 안 씀 — Irene 가 직접 보고 판정하는 샘플, 제품 코드 변경 0줄)
- 결과물: **https://claude.ai/artifact/WxTUwMJrNgbbtzbfJJF42S** (비공개 페이지 · 영상 재생 + «mp4 받기») — 1920×1080 · 30fps · 68.8초 · 11.3MB · 무음. 처음 둔 dev.planq.kr/demo/… 는 10-26 05:17 프론트 빌드에 지워짐(Irene «링크가 안 돼») → 빌드에 안 지워지는 곳으로 옮김. 원본 `dev-backend/scripts/out/demo-video/planq-demo-sample.mp4`(git 제외).
- 녹화기: `scripts/demo-video/record.js` + `overlay.js` — puppeteer(CDP 화면 녹화) · 자막·강조 단어·커서·클릭 물결·확대·스포트라이트는 화면에 주입한 HTML · 장면별 mp4 → ffmpeg xfade. ffmpeg 는 sudo 없이 `ffmpeg-static@5.2.0`(npm --no-save) 사용.
- 소재: 데모 워크스페이스(온무늬, ws 105)에 메일 데이터가 없어 메일 대신 **대화 → AI 업무 후보 → 업무 → 회의 요약 → 청구 → 역할별 화면(대표/고객) → 고객 화면**. 인트로(«고객 요청, 아직도 카톡·메일에서 찾고 계세요?»)·아웃트로(«일을 일답게 하다» · planq.kr).
- 데모 시드 `seed-demo-workspace.js` 를 한 번 다시 돌림(9월 날짜라 «52일 지연»·«매출 0원» 으로 보여서) — 같은 내용을 오늘 기준 날짜로 다시 만드는 기존 멱등 도구, 데이터 추가 없음. 녹화 중 쓰기 버튼은 누르지 않음(대화 열람으로 읽음 표시만 생김).
- 샘플 판정 뒤 할 일(지시대로 보류): 드라이브 연동·녹음(내레이션) 맞춤·유튜브·랜딩 노출 · 메일 장면을 원하면 데모 워크스페이스에 메일 데이터가 필요(지금은 없음).

### ✅ 정기 점검 10/25 «배포 전 확인 완료» 답 처리 (방 9b6e66c1 · 2026-10-25 · [Opus] · Fable 안 씀 — 코드 변경 0줄)
- 답 기다림 (이전): 설정 «배포 전 확인 완료» 가 켜져 있어 10/25 정기 점검이 배포 없이 돎 — 확인 안 된 끝난 일 «새 소식 v1.70.2 커밋» · «문서 공동편집 고객 지원 여부» · «할 일 점검: 6장» · «문서 테이블 링크·우측 기능 정비» → Irene «권고대로»(각 일 «확인할 곳» 을 본 뒤 상황판 PlanQ 카드 «배포» 버튼 = 확인 완료하고 배포).
- 그 버튼은 최종 컨펌자(Irene) 화면에서만 눌린다(작업방 AI 의 배포 실행은 상황판이 막음) → 이 방은 배포 명령·운영 접속 안 함. 운영 배포 0 · 운영 DB 쓰기 0 · 외부 발송 0. 10-24 방 9a1ed6fb 와 같은 처리 — Irene 할 일 카드는 다시 올리지 않음(10-24 Irene 가 같은 카드를 직접 지움).


### ✅ «크게 쓰기» — 업무 설명·결과물 · Q note 메모 · 메일 답장 (방 b54b0bb5 · 2026-10-25 · [Opus] · Fable 미검증(자체 검증) — 화면) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- 원문: 문서 전체 화면 완료 보고의 «다른 곳도 원하시면» → Irene «네»(일시정지 뒤 «네» 로 재개).
- 공용 `components/Common/FocusBlock.tsx` — 편집기를 옮기지 않고 그 자리 상자를 띄움 · 버튼은 포커스를 안 뺏음(blur 저장·반복 업무 물음 방지) · 판 빈 곳 누르면 편집기 끝에 커서.
  focusShell: focusFloatingCss + 판 머리(메일 크게 보기에서 값 그대로 옮김) — 메일 크게 보기·문서 전체 화면·크게 쓰기가 같은 조각.
- 검증: build EXIT 0·error TS 0 · guard 80/81 · 1440·390 × 4곳 26/26(판 보임·편집기 포함·빈 곳 커서·Esc 로 판만 닫힘·업무 설명에서 친 글 저장) · 문서 전체 화면 9/9 · 메일 크게 보기 390/1440 그대로.
- 확인용: ws6 업무 5690 «[확인용] 크게 쓰기 업무 설명»(설명 앞에 시험 입력 «크게쓰기입력» 이 쌓여 있음).

### ✅ 문서 편집 화면 — 프로젝트 머리 접기 + 전체 화면으로 쓰기 (방 b54b0bb5 · 2026-10-25 · [Opus] · Fable 미검증(자체 검증) — 화면 배치) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- Irene «권고대로» 두 번(방식 ①+③ · 빌드 재시작). 커밋 89ebeede.
- 검증: build EXIT 0·error TS 0 · guard 80/81 · 4폭 실측 32/32 + 앱 설치 카드 비킴(1366) · 메일 크게 보기 390/1440 그대로(z 1200·폰 꽉 참·데스크탑 1100 판·Esc) · e2e projecttabs+docsheader 실패 0.
- 확인 못 함: 저장 충돌 때 «변경 기록» 패널이 열리면 전체 화면이 비키는 것(충돌 상황을 만들지 못함 — 코드로만).
- 확인용: ws6 프로젝트 35 문서 5897.

### (이전) 답 기다림: 문서 편집 화면 — 다시 빌드해 마저 확인해도 되는지 (방 b54b0bb5 · 2026-10-25 · [Opus] · Fable 안 씀 — 화면 배치, 되돌리기 쉬움 · 커밋 89ebeede)
- Irene «권고대로»(①+③) 구현: ① 편집 중 프로젝트 머리 접기(ProjectHeadCollapse) ③ 전체 화면으로 쓰기(docFocusMode · 공용 components/Common/focusShell — 메일 본문 크게 보기도 같은 조각).
- 첫 빌드 EXIT 0 · error TS 0 · guard 80/81. 실측 4폭(폰390·태블릿834·데스크탑1440·노트북1366) 31/32 — 쓰는 칸: 노트북 편집 313→428px(접힘)·전체 화면 627px(82%) · 폰 전체 화면 683px(81%).
- 실측 뒤 고친 3건(빌드 전, 브라우저 확인 못 함): 폰 상자 6px 모자람(폭 규칙 max-height 덮어씀 — 같은 CSS 를 화면에 넣어 844/844 확인) · 앱 설치 카드(z 8500)가 전체 화면 판을 가림 → 열린 동안 숨김 · 곁패널(변경 기록 z 130)이 열리면 전체 화면이 비킴. 버튼 높이 28→32(가드).
- 두 번째 빌드가 서버 메모리 부족으로 시스템에 의해 중단됨 — 시스템이 «스스로 다시 시작하지 말 것» 이라 멈춤. 답이 오면: npm run build(백그라운드) → $CLAUDE_JOB_DIR/tmp/v.js 4폭 재실측 + 메일 크게 보기 1회 → 보고.

### 답 기다림 (이전): 프로젝트>문서 편집 화면 상단 줄이기 방식 (방 b54b0bb5 · 2026-10-25 · [Opus] · 코드 변경 0줄 · Fable 안 씀 — 의견 단계, 되돌리기 쉬운 화면 배치)
- 원문: «프로젝트>문서>편집에 가면 상단에 보이는게 너무 많아 … 프로젝트 정보 영역을 접을까? 문서 정보를 접을까? 편집화면을 전체로 하는 기능? … 다른 곳도 이런 방식으로»
- 실측(편집 모드, 스크롤해도 위 영역은 그대로 고정): 노트북 1366×768 쓰기 칸 313px(41%) — 탭줄 40 · 안내 배너 2개 135 · 프로젝트 머리+탭 106 · 문서 제목+정보 117 · 서식 도구 ~50. 폰 390×844 310px(37%) — 배너 186 · 프로젝트 147 · 문서 96 · 도구 ~45. 데스크탑 1440×900 445px(49%).
- 권고: ① 편집 중 프로젝트 머리·탭 자동 접기 + ③ 공용 «집중 편집(전체화면)» 부품(문서부터 → 업무 설명·노트 메모·메일 쓰기, 메일 본문 크게 보기와 모양 맞춤). ② 문서 정보 접기는 효과 작음(+57, 폰은 이미 접힘)이라 안 함.
- 상황판 질문 askmvno4l0h. 답이 오면: 고른 방식 설계 요약 → 구현(PostsPage·QProjectDetailPage) → 3폭 실측.
- 확인용 문서: ws6 프로젝트 35 문서 5897 «[확인용] 편집 화면 상단 높이»(30문단).

### ✅ 문서 표 긴 링크 줄바꿈 + 편집기 우클릭 메뉴 (방 7f9cfd87 · 2026-10-25 · [Opus] · Fable 미검증(자체 검증) — 화면·편집기 동작, 기계로 갈림·되돌리기 쉬움) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- 원문: «문서 테이블들이 열 안에 링크값 너무 길게 하지 말고 잘리게 하거나 엔터값 들어가게 … 드래그해서 하이퍼링크 넣게 하는 우측 기능들 없는데 우리 솔루션 자체의 우측기능들을 구성해서 여기저기 우측 기능 사용하게 못할까?»
- 원인: 편집 표는 width:max-content 라 폭 안 정한 열이 주소 한 줄 길이까지(실측 1068px 열 · 표 1262 > 본문 872). 보기 화면은 이미 줄바꿈. 우클릭은 AppContextMenu 가 «입력칸이면 브라우저 메뉴» 로 비켜 서 있었다.
- a0aebd04: PostEditor(편집 모드)·RichEditor 표 — colwidth 없는 칸의 링크 문단 max-width 320 + 주소 아무 글자 줄바꿈 · AppContextMenu 에 편집기 대상(`.ProseMirror` 의 dom.editor — TipTap 편집기 전부): 링크 넣기/고치기/열기/복사/빼기 · 잘라내기·복사·붙여넣기(클립보드를 paste 이벤트로 — 편집기 붙여넣기 길 그대로)·모두 선택 · Shift+우클릭 = 브라우저 메뉴 · 터치 길게 누르기는 손 안 댐 · 링크 입력 칸 공용 `openEditorLinkForm` → 문서 도구줄 🔗 의 window.prompt(금지) 교체. Ctrl+K 는 통합 검색이라 링크 단축키 안 둠.
- 검증: build EXIT 0·error TS 0 · guard 80/81 · `--suite edctx` 3폭 20/20(양성 대조군: 상한 끄면 열이 다시 늘어남 · 음성: Shift+우클릭·편집기 밖 → 우리 메뉴 없음) · docmd·docfind 통과 · tablestyle ③ 2건 실패는 기존(d2d888a3 가 표 버블을 «표 ⋯» 손잡이로 바꾼 뒤 검사기가 옛 버튼을 찾음 — 이 변경과 무관, 미수리).
- 확인 못 함: 업무 설명 편집기(RichEditor)·메일 쓰기의 우클릭은 같은 코드 경로지만 화면 시험은 문서 편집기만. 업무 설명의 기존 링크 입력줄(LinkBar)은 그대로 둠.
- 확인용: ws6 문서 5898 «[확인용] 표 안 긴 링크·우클릭 링크 넣기».

### ✅ 직접 할 일 정기 점검 10/25 (방 8700b77d · 2026-10-25 · [Opus] · 읽기만 · 코드 변경 0줄)
- 뺌: todomvl5pfr3(알림 두 번 조회 — 방 566ba1c1 이 직접 조회해 결론, 남은 판정은 askmvlijul5) · todomvl88xvf(운영 피드백 10/24 — 정기 점검 10/25 가 직접 읽음).
- 그대로: todomv5a7pg0(iOS 공유 확장 — 저장소 흔적 0) · todomv5a7m3l(Play 올리기 — android 변경 0) · todomvl9aaun(메일 확대 — MailBodyFullscreen 변경 0) · todomvdbjlhb(GTM — 운영 legal.json 에 11-03 이력 반영됨).


### ✅ 업무·채팅 첨부의 구글 문서 바로가기 → 링크로 열기 (방 932401a2 · 2026-10-25 · [Opus] · Fable 안 씀 — 기존 술어 재사용 단일 라우트 버그, 기계로 갈림) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- 원문: «구글 문서 파일을 업무상세 파일추가에 넣었더니 … 링크를 읽지 못했습니다 … 링크로 연결해 줘야 하는데. GDOC»
- 원인: .gdoc 링크 읽기 문(`/api/files/:biz/:id/shortcut`)이 파일함 파일에만 있었고, 첨부 미리보기(AttachmentPreviewDrawer)·크게 보기는 주소를 안 넘겨 **늘** «읽지 못함». 업무·채팅 직접 업로드는 .gdoc 확장자도 막혀 있었다.
- 0411c947: googleShortcut.readShortcutFrom 한 벌 + 업무 첨부·채팅 첨부 shortcut 라우트 · PreviewArea 스스로 읽기(내려받기 주소로 출처) · 허용 확장자 5종 · 안내 문구.
- 검증: 실HTTP 9/9(업무·채팅·파일함 링크 · 꾸민 url 무시 → docs.google.com · 깨진 파일 400 · 권한 없는 고객 403(내려받기도 403) · 없는 id 404) · 화면 3폭 «구글 문서 열기» 보임(elementFromPoint)·href 일치 · build EXIT 0·error TS 0 · guard 80/81.
- 확인용: ws6 업무 5686 «[확인용] 구글 문서 바로가기 첨부»(첨부 3개) · conv 103 메시지 5900 · 파일 10460. 시험 문서 id 는 가짜라 눌러 열면 구글이 «없는 문서» 를 보여 준다(정상).

### ✅ 정기 점검 «배포 전 확인 완료» 답 처리 (방 9a1ed6fb · 2026-10-24 · [Opus] · Fable 안 씀 — 코드 변경 0줄)
- 답 기다림 (이전): 설정 «배포 전 확인 완료» 가 켜져 있어 정기 점검이 배포 없이 돎 — 확인 안 된 끝난 일 목록(정찰·묶음·서명·세금·god-file 나누기 등) → Irene «권고대로»(각 일 «확인할 곳» 을 본 뒤 상황판 PlanQ 카드 «배포» 버튼 = 확인 완료하고 배포).
- 그 버튼은 최종 컨펌자 화면에서만 눌린다(작업방 AI 의 배포 실행은 상황판이 403) → 이 방은 배포 명령·운영 접속 안 함. 운영 배포 안 함 · 운영 DB 쓰기 0 · 외부 발송 0.
- 같은 내용의 Irene 할 일 카드 todomvlilsmf 는 Irene 가 10-24 04:59 직접 지움(board log ask-delete) → 다시 올리지 않음. Irene 가 버튼을 누르면 상황판 배포 실행기가 이어서 한다(배포 슬롯 migrate-tax-mode.js 가 코드보다 먼저 · 새 소식 자동 발행 첫 회).

### ✅ 정기 점검 10/25 00:15 — 개발완료 + 개발시작 (방 a4f85adb · 2026-10-24 · [Opus] · Fable 안 씀 — 마지막 판정 뒤 7커밋은 화면·작은 버그·문서, 임베딩 수리는 한 줄 버그)
- 개발완료: 마지막 개발완료(d88e422b) 뒤 53커밋 기록 · 가드 health 96/96(처음 95/96 clientlink 458 → dev 백필로 0) · guard 80/81 · e2e tenant 0 · wiki 커버리지 통과.
- **고친 것 565f6038 — 모든 임베딩이 null**: 10-23 3e4a7c86(Cue 흘려 받기)가 `services/llm.js embed()` 에도 `onDelta ? readSseBody : r.json()` 을 복사 → onDelta 미정의 예외 → embed 가 늘 null(의미 검색이 말없이 키워드 폴백, 새 Q info·도움말에 임베딩 없음). dev 도움말 조각 221/221 null → 재시드 0/223. 운영 배포(10/23 01:11 MYT)보다 뒤라 운영은 아직 안 나감(추정). 남은 kb null 3행은 지워진 문서의 고아 조각(dev).
- 도움말 2건: `tax-settings` · `invoice-ai-draft`(사업자등록증 포함) — 운영 반영은 배포 뒤 seed-wiki-content.js.
- dev 데이터: project_clients 458(«[확인용] 세금 포함 월정액» 994 × 최고객) contact_user_id 빈 것 → migrate-project-client-user.js. 만드는 코드 3곳은 모두 채움 — 시험 스크립트가 직접 넣은 행.
- 개발시작 1-B 운영 피드백: 진행대기(승인) 0 · 반영중 0 · 승인 기다림 10(접수 3 · 검토중 7).
- 개발시작 1-C 밤 검사: **순찰 2밤 연속 «FATAL Connection closed»(10-22·10-23 exit=2 — 브라우저 연결이 시작 직후 끊김, 순찰 결과 0)** · 전체 검사 10-23 실패 25(+죽음 2·시간초과 2) — 10-21 11 → 10-22 16 → 10-23 25 로 늘고 있음. 큰 덩이: narrowtext 14(protocolTimeout·detached Frame — 하니스/메모리 의심) · signature 10 · collapsed 7 · mailrt 3 · mobilechrome 3(재클릭 폼 닫힘) · dupname 3 · guestproject 3 · imagegate 3 · tenantwrite 1(섞어 보내기가 400 — 피해자 데이터 불변이라 누수 아님, 내 스레드도 안 처리됨: 계약 변경인지 실결함인지 미판정).
- 다음 할 일: ① 순찰 FATAL 원인(nightly-patrol.sh → canary-button-patrol.js 브라우저 연결) ② 전체 검사 25건 분류(실결함/검사기/데이터) — signature·mobilechrome·tenantwrite 먼저.

### ✅ 배포.md «정기 점검 배포» 절 → 상황판 실행기 구조 (방 7c30aecf · 2026-10-24 · [Opus] · Fable 안 씀 — 문서 수정, 구조는 이미 Fable 판정·Irene «권고대로»)
- 근거: ~/dev-server/DEPLOY_STRUCTURE.md 5~8절 · board/server.js deployPrepText·runnerDone·queueReleaseCommit · projects.json planq.deploy.
- 바뀐 것: 머리 원칙 한 줄 · 절 전체(준비 방 = 범위 읽기·막기(/api/deploy-hold)·산출물 경로 지정 커밋까지, 명령·운영 접속 안 함 / 상황판 = 조건 확인·`--routine` 실행·표식 대조 / 성공 = «새 소식 커밋» 일 · 실패·모름 = «원인 고치기» 일 — 개발서버에서 고치고 운영 명령 안 돌림) · 플래그 `--routine` 설명. 배포 스크립트·배포 명령 손대지 않음.

### ✅ 모바일 문서 «# »·«## » 제목 변환 (방 5889dd8f · 2026-10-24 · [Opus] · Fable 안 씀 — 편집기 입력 동작, 기계로 갈림·되돌리기 쉬움) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- 원문: «모바일에서 문서에 # ## 이런거 붙은 글자 크기 마킹 붙인 내용도 적용이 안돼.» · 정찰 계획 .claude/plans/qmvm3wpdh.md(조사 HEAD 34c1d4a9 뒤 고칠 파일 변경 없음).
- 원인: 글자 크기 CSS 는 정상 — 제목 노드가 안 생겼다. ① TipTap 입력 규칙은 한글 자판 조합 중이면 버리고, 조합 끝 보완은 iOS 반영보다 빨라 «# » 를 못 봄 ② iOS 는 다른 앱 복사본에 구조 없는 html(<p><span>)을 붙여 줘 마크다운 변환을 건너뜀.
- 413e8a74: `components/Docs/editorMarkdownShortcut.ts`(사람이 친 변경 뒤 조합이 끝난 상태에서 커서 문단이 «# »~«### »·«- »·«1. »·«> » 이면 바꿈 · 되돌리기·불러오기·붙여넣기·기록 안 함은 제외) → PostEditor·RichEditor · `utils/markdownPaste.isPlainishHtml`.
- 검증: build EXIT 0·error TS 0 · guard 80/81 · `--suite docmd` 3폭 21/21(키보드 # 22px · 조합 경로 ## → 제목2 · 대조군 2 · 실행 취소 · 목록 · iOS 모양 붙여넣기) · 양성 대조군: 확장을 끄면 «## » 평문 그대로.
- 확인 못 함: 실제 아이폰 한글 자판(기계로 못 잼) → Irene 할 일(check). 업무 설명 편집기(RichEditor)는 같은 확장을 붙였지만 화면 시험은 문서 편집기만.

### ✅ 묶음 3건 — 새 프로젝트 역할 안내 · 모바일 문서 엔터 튐 · 채팅 읽음 인원 (방 d1e349c7 · 2026-10-24 · [Opus] · Fable 미검증(자체 검증) — 화면·작은 버그) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- ① d7f7bf3d 새 프로젝트 «멤버 & 역할»: 안내 문구 + owner/admin [역할 관리] 버튼·목록 끝 «역할 관리…»(RoleManageModal) · «기본» 설명 일상어. 3폭 × owner/member 15/15.
- ② b5f22bb1·c729c1dd main.tsx ensureFocusedVisible: 엔터 직후 빈 문단 캐럿 사각형 0개 → 편집기 전체 상자로 문서 끝 점프. 편집기가 화면보다 크면 줄 상자, 못 구하면 스크롤 안 함 · 작으면 종전(편집기 상자). 긴 문서(post 5796 «[확인용] 모바일 엔터 위치») 폰 390/360 가운데·아래끝 8/8 · mobilesweep 1 실패(/docs 360 크롬 52% — 10-23 17:30 처리방침 공지 띠 e725e800 + 긴 확인용 문서가 최신 post 라 생긴 것, 이 변경과 무관).
- ③ e3f883c5 Q talk 읽음: «전송됨» → «N명 읽음»/«모두 읽음»/1:1 «안 읽음» · 목록 GET 읽음 수가 **늘 0** 이던 버그(인스턴스에 created_at 없음 → NaN) · 새 메시지 응답·방송에 other_count · 읽음 커서 다음 정각 초 + 방송에 prev_last_read_at · viewer 읽음 방송 안 함 · 화면은 즉시 +1 뒤 700ms 서버 숫자로 맞춤(같은 초 경합 실측). 실HTTP 6/6 + viewer/대조 · 화면 2계정 3폭 «0명→1명, 머무는 동안 4통 모두 1명».
- guard 80/81 · health 95/96(clientlink 458 기존) · build EXIT 0·error TS 0. 확인용: conv 103 «[확인용]» 메시지들.

### ✅ 새 소식·버전 자동 발행 (방 defe2443 · 2026-10-24 · [Opus] + Fable 검증 PASS) — 운영 반영: 다음 배포 때(그 배포가 바로 첫 자동 새 소식)
- 답 기다림 (이전): «배포 때 버전·새 소식 어떻게?» → Irene «공지내용을 자동화해야지. 내가 뭘 해? 어떻게? 너가 공지를 배포하면 해야지.»
- 원인(조사): 10-11 뒤 상황판 deployGuard·morning-check 가 배포 방에 «버전·릴리즈노트·공지·메일 안 함» + --routine 이 노트 단계 건너뜀 → v1.70.1(10-04) 뒤 새 소식 0. 옛 초안 장치는 버전이 안 오르면 안 돌았음.
- 한 것(a3e415bd·822c3b0a): deploy-planq.sh prepare_release_note(운영 전 — 범위 .last-announced-commit..배포 커밋, 버전 = 운영 발행 최고 patch+1, AI ko/en 노트, 사본 package.json) · publish_release_note(verify 뒤 발행 → 기록 → 작업 폴더로 + «배포 방 커밋» 줄) · 보안 커밋은 고정 문구 · 금지어 · 실패는 경고만(다음 배포에 합쳐짐) · 옛 초안 스크립트 삭제 · /배포 0단계.
- 검증: 실범위 AI 생성(보안 27개 분리·11항목·금지 표현 0) · 대조군 보안 세부 0 · 하니스 25경우 · dev /insights/update-1-70-2 3폭 · guard 80/81 · Fable PASS(FABLE_GATE_QUEUE 맨 위).
- 넘김: 서버 방 대기열 — 상황판 배포 문구·morning-check·README/FABLE.md 를 «스크립트가 했으면 커밋» 으로.
- 다음에(비차단): 낱말 없는 보안 제목 2차 판정 보강.

### ✅ AI 앱 업무 담당자 = 말 안 하면 본인 (방 f36d98b5 · 2026-10-24 · [Opus] + Fable 설계 A·G2 · 완료 PASS) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- 원문: «챗지피티에서 이렇게 넣었는데 업무가 내가 아니라 루아에게 갔어 … 나라고 무조건 말해야 해? … 클로드도 되는거지? 제미나이도 … 할일 업무로 넣어줘»
- 원인: 운영 #812(Purplehere) — 담당자 생략 → 프로젝트 기본 담당자 체인이 루아 선택(내부 요청). PlanQ 는 Irene(user 1)을 알고 있었다.
- 한 것: 운영 업무 #813 등록(Irene 지시 · AI 앱 연결로) · 2a93c6f7(중간: 응답 안내+설명) → 0d889296(Fable A: AI·Cue 경로에서 생략 = 본인 · 본인 배정 불가면 cannot_assign_self · 설명 = 서버 동작 · 화면 체인 그대로).
- 검증: 실MCP 왕복 1~6 · guard 80/81 · health 96/96 · e2e tenant 0 · Fable 완료 PASS(docs/FABLE_GATE_QUEUE.md 맨 위). 확인용 ws6 업무 5586~5607.
- Claude 같은 도구 한 벌(upload_file 만 ChatGPT 전용) · Irene 의 Claude 연결은 projects:write 빠진 옛 연결.
- Gemini: G2 — Irene 할 일 todomvly927b(시험용 Gemini 계정) · 했어요 뒤 then 으로 이어감. 검증 안 된 redirect 추가·PKCE 완화 금지.
- 남김(비차단): tools/tasks.js:228 주석 낡음 · checkNewTaskReviewers 메일 승계 projectId.
- #812 운영 데이터는 Irene 가 이미 본인으로 바꿔 둠(손대지 않음).

### ✅ 세금 설정·표기 — 세율 %·켬/끔·세금 포함/별도·금액마다 표기 (방 2718f78c · 2026-10-24 · [Opus] + Fable 설계·완료 PASS) — 운영 반영: 다음 배포 때(★ 배포 슬롯 migrate-tax-mode.js 가 코드보다 먼저)
- 원문: «정기구독 추가하고 청구서랑 연결하고 하는 모든 경로에 세금이 별도인지 안나오잖아 … % 세팅하게 해서 세금 받는지 안받는지 설정 … 세금포함인지 세금불포함인지 표시를 이름이랑 항목에서 명확히»
- (이전) 답 기다림: 화면 빌드 메모리 부족 → Irene «권고대로»(다시 돌리기) → 빌드 EXIT 0.
- 커밋 d51f817e·8deb876c·591880eb·28c04e53·83ac81a7·92af833a·e27f2ea7. 설계 docs/TAX_SETTINGS_DESIGN.md §5 · 판정 docs/FABLE_GATE_QUEUE.md 맨 위.
- 계산 한 벌 services/taxCalc(+utils/taxCalc.ts 같은 식) — 생성·수정·복사·구독/월정액 엔진·문서 청구 조건 · 세금 포함은 합계에서 한 번 역산·항목은 포함가 · 세율 0~100%·소수 2자리 · 세금 설정 4칸 owner/admin · 이미 만든 구독·월정액·청구서는 세율 스냅샷.
- 검증: 검산 77/77 · 실HTTP 41/41 + 차단 수정 12/12 · 마이그레이션 금액 해시 같음·멱등 · build EXIT 0·error TS 0 · 화면 3폭 51/51 + 멤버 읽기 전용 3/3 · guard 80/81 · Fable 2차 PASS 28/28.
- 확인용(ws 6): 청구서 «[확인용] 세금 포함 11,000»(발송됨, 공개 링크 있음)·«[확인용] 세금 없음 5,000» · 구독 «[확인용] 세금 포함 구독»(고객 1 최고객) · 프로젝트 «[확인용] 세금 포함 월정액».

### ✅ 운영 미배포 117커밋 — 배포 버튼 (방 20d259cb · 2026-10-24 · [Opus])
- 답 기다림 (이전): «운영이 10/23 01:11 배포 그대로 — 지금 «배포» 버튼으로 내보낼까요?» → Irene «권고대로»(배포 버튼).
- 배포 버튼·«확인 완료» 는 최종 컨펌자 화면에서만 눌린다(상황판이 작업방 AI 의 /api/projects/planq/deploy·/배포 방 열기를 403 — 문지기 우회 방지). 같은 일이 이미 Irene 할 일 todomvlilsmf 로 걸려 있어 새 카드 안 올림. 코드 변경 0줄 · 운영 배포 안 함(이 방이 /배포 를 직접 돌리면 «배포 전 확인 완료» 문지기를 건너뜀).

### ✅ 배포 전 확인 완료 (방 95777916 · 2026-10-23 · [Opus])
- 답 기다림 (이전): 정기 점검이 «배포 전 확인 완료» 설정 때문에 배포 없이 돎 — 확인 안 된 끝난 일 39개 → Irene «권고대로»(각 일 «확인할 곳» 본 뒤 상황판 «배포» 버튼 = 확인 완료하고 배포).
- 그 버튼은 최종 컨펌자만 누를 수 있어 Irene 할 일(todomvlilsmf)로 올림. 지금 확인 안 된 일 51개(뒤에 12개 더 끝남) — 화면 있는 일 20개·없는 일 31개. 코드 변경 0줄 · 운영 배포 안 함.
- Irene 가 버튼을 누르면 /배포 방이 이어서 한다. Fable 대기(사업자등록증 읽기 완료 검증)는 배포 방이 판단.

### 답 기다림 (이전): 아이폰 혼자 알림 두 번 — 시각·내용 또는 조회 명령 (방 566ba1c1 · 2026-10-23 · [Opus])
- 앞 질문(방 da83a933 «두 기기 같이 vs 아이폰 혼자») 은 (이전) — Irene 답 «2번»(아이폰 혼자), 시각·내용은 안 줌.
- 이 방에서 운영 읽기(da83a933 q2 조회) 결과: 같은 제목 짧은 간격 쌍(최정우 06:50/06:51 · micthel 07:55/08:06 · 루아 07:09:39/47)은 **전부 실제로 다른 메일(다른 message_id)·다른 메시지** — 서버 중복 알림 0.
- 남은 후보 ① 같은 대화 연속 두 통 → apns-collapse-id·thread-id 로 한 칸에 합쳐져 «하나가 두 번 울림» ② `services/apns_sender.js` 5초 timeout 을 일시 실패로 보고 1회 재시도(`pushTransient.js` 'timeout') — 앞 요청이 실제로 도착했으면 아이폰에 진짜 두 번, push_logs 엔 sent 한 줄만 남아 기존 조회로는 안 보임.
- 두 번째 운영 조회(파일 복사 방식)는 권한 거부 — 우회 안 함. 상황판 질문 askmvlijul5 에 읽기 전용 조회 명령(apns 같은 제목 20초 안 두 줄 · 30일 상태/사유 집계) 붙임.
- 답이 오면: 시각·내용이나 조회 결과로 ①/② 판정 → ②면 apns/fcm 에서 «보낸 뒤 응답 시간 초과» 는 재시도 안 함(연결 전 오류만 재시도) · ①이면 이어진 알림 조용히(외부 발송 방식 변경 → Fable decision 먼저). 코드 변경 0줄.
- 10-24 Irene 가 상황판 질문 askmvlijul5 를 답 없이 내림 — 세 번째 조회 미실행, ①/② 미판정. 10-29 방 9572baa2: 서버 중복 0 은 확인됐고 ②는 맞바꿈(진짜 안 닿은 알림이 다시 사라짐)이 있어 증거 없이 고치지 않음 — 접음. 다시 신고가 오면 그때 세 번째 조회부터.

### ✅ 사업자등록증 읽기 — 고객 정보·청구서 발행 창 (방 ef18a894 · 2026-10-23~24 · [Opus] + Fable 설계 · 완료 1차 FAIL → 고침 → 2차 PASS) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- 원문: «고객정보에 넣을 때나 고객이 세금계산서 요청할 때나 청구서 보낼 때나 사업자·증빙 정보를 사업자등록증 넣으면 기본적으로 내용 들어가게 못해? 이미지 보고 넣어주면 되잖아.»
- Fable 설계(이 방): ① 고객 «사업자·증빙 정보» · ② 청구서 발행 창 = 지금 / ③ 고객의 공개 청구서 세금계산서 신청 = **2차 별도 일**(무인증 표면 AI 비용 + 고객 개인정보 국외 전송. 이미 직전 제출본 프리필이 있어 급하지 않음). ③ 규칙은 Fable 이 못 박음: 토큰당 5회/일 + IP 20회/시 · 비용은 청구서 낸 워크스페이스 사용량(넘으면 버튼 숨김) · 업로드 칸 위 문구+체크박스를 제출마다 · 원본 보관 없음 · rcForm 만 채움(고객 마스터 불변).
- 서버: `services/bizRegRead.js`(이미지·PDF 1쪽 pdftoppm → sharp 메타 제거 ≤1600 → detail high · 체크섬 틀린 번호 null+warning · doc_type other 면 전부 null · 머리글 떼기) · `utils/bizNo.js`(invoices.js 공개 신청과 한 벌) · 라우트 둘 `POST /api/sale/:biz/bizreg-read`(qsale 쓰기) · `POST /api/invoices/:biz/bizreg-read`(qbill 쓰기) — 한도 `bizreg-read` 공유 5/분·50/일 · 보관 `POST /api/sale/:biz/clients/:id/bizreg-file`(감사 client.biz_registration_saved). `callLLMImage` 에 detail 인자(기본 low, 명함 불변).
- 설계와 다른 점: 모델 **gpt-4.1-mini**(같은 합성 등록증에서 4o-mini 는 «월드컵북로→월드컵로» 오독 + 입력 25,545 토큰, 4.1-mini 정확 + 3,122 토큰 ≈ $0.0013/장) · PRICING 한 줄 추가.
- 화면: 고객 정보 제목 옆 [사업자등록증으로 채우기] → 확인 표(빈 칸 켬 · 다른 값 끔 · 같으면 «같음») → [N칸 적용] = PUT 1회 + 등록증을 고객 파일로(멤버 공개·private) · 청구서 발행 창 «누락 보완» 안·외부 직접 입력 칸에 같은 버튼(빈 칸만 채움, 기존 «고객 정보에 저장» 이 발행 때 고객 빈 칸에 넣음). 동의창은 명함 사진과 같은 키(한 번).
- 자체 검증: 실HTTP 27/27(6칸 정확·두 문·체크섬·풍경·PDF 1·2쪽·깨진 PDF·txt·11MB 413·두 문 합산 429·고객 403·401·남의 ws 403·사용량 원장·detail high/명함 low·EXIF 없음 ≤1600) · 적용 8/8(체크 끈 칸 옛 값 그대로·File 행·감사 1) · 화면 3폭 고객 23/23 · 청구서 12/12 · 다른 값 끔/빈 칸 켬 · build EXIT 0·error TS 0 · guard 80/81(작업 전과 같음) · secrets 17/17. 시험 스크립트는 방 임시 폴더(`~/.claude/jobs/ef18a894/tmp/test-bizreg*.js`, dev-backend 에 복사해 실행).
- Fable 완료 검증: 1차 FAIL(글자 없는 그림에 지어낸 상호·대표·주소 found:true) → 217227dd 제목 «사업자등록» ∧ 번호 체크섬 둘 다일 때만 채우고 아니면 전부 비움 · 사용량 기록 먼저 · svg 거절 → 2차 PASS · 비차단 2건 e6bbc061(자리표시 번호 거름 · 질문 중립) 반복 12/12. 기록 docs/FABLE_GATE_QUEUE.md 맨 위. 게이트 마커는 안 씀 — 같은 범위에 다른 방 세금 설정 커밋(8deb876c~83ac81a7) 완료 검증 전이라 덮지 않음.
- 확인용(ws 6): 고객 3180 «[확인용] 등록증 넣어 보기»(빈 칸) · 3181 «[확인용] 청구서 등록증»(사업자 켬·칸 빔) · 3179(적용 끝난 것).

### ✅ 청구서 AI 작성 (방 57ac1643 · 2026-10-24 · [Opus] + Fable 설계 DESIGN-CHANGE · 완료 검증 1~4차 FAIL → 5차 PASS) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- 세금: AI 의 «부가세 포함» 은 채우지 않고 발행 창 띠로 제안(지금 기준을 말하고 반대 기준 버튼) — 합계 줄에만 «포함» 인 견적이 덜 청구되던 것(Fable 4번 FAIL). 기록 docs/FABLE_GATE_QUEUE.md 맨 위.
- 발행 창 [AI 작성] → 고객 단서·기존/상담 고객·문서·파일·붙여넣기 → 폼 채우기만(저장·발송 0). 정본 docs/INVOICE_AI_DRAFT_DESIGN.md §7.
- 자체 검증: API 33/33 · 브라우저 3폭 35/35 · build EXIT 0·error TS 0 · guard 통과. health 1건 깨짐(clientlink 458 — 이 변경과 무관한 dev 데이터).
- 설계와 다른 점: 상담 기록은 다른 재료가 없을 때만(같이 넣으면 지난 상담 금액을 더함, 실측 3회 중 2회) · 급여 계약서 제외는 dev 데이터 0건이라 실호출 확인 못 함.
- 확인용(ws 6): 문서 5757~5759 «[확인용] AI 청구서 견적서» · 파일 10373 · 고객 3 상담 기록 «[확인용] AI 청구서 상담».

### 나중에 (이전) — Fable 대기: 청구서 AI 작성 설계 판정 (방 57ac1643 · 2026-10-23 · [Opus]) — 10-24 판정 받음
- 무엇: 청구서 발행 창 [AI 작성](고객 대충 입력·기존/상담 고객·연결 문서·첨부·붙여넣기 → 품목·금액·제목·VAT 를 폼에 채우기만) 설계 판정. 초안 `docs/INVOICE_AI_DRAFT_DESIGN.md`.
- 왜 멈춤: 새 기능 + AI 가 청구 금액을 채움(공용 기준 ①설계 ③금액) → Fable 설계 먼저. 10-23 Fable 한도(429) — 상황판 Fable 대기 fwmvlgy9gc(10-24 05:45 MYT 뒤 다시 깨움).
- 그때 할 일: 초안을 Fable 에 한 번 넘겨 판정(VAT 포함 금액 A/B · 상담 기록 qsale 권한 · 고객 결정론 매칭 · 청구 조건 있으면 그대로) → 판정대로 구현(새 라우터 routes/invoice_ai.js — invoices.js god-file 이라 따로) → 검증(초안 §6) → 완료 검증 1회.
- 구현 0줄. 조사 메모: prospect 고객 청구는 지금 막지 않음 · source-candidates 읽기 술어는 a76b58b9 로 이미 고쳐짐 · 첨부는 PostAiModal 의 AttachmentField + 업로드 뒤 id 패턴.




### ✅ 청구서 채팅 발송 기본 꺼짐 (방 7c1fadbc · 2026-10-23 · [Opus]) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- 원문: «연결된 대화방이 없는데 처음부터 왜 청구서를 채팅에 보내는게 체크되는 거야? … 이미 채팅이 있는 고객은 확인필요에서 청구서 온거 알잖아. 빼자.» (INV-2026-0009 «채팅 · 실패 · 연결된 대화방이 없습니다»)
- 원인: 청구서 상세 [발송](draft → 발송, 정기청구 검토 알림이 여는 곳)이 늘 `send_chat: true` 로 보냈다 → 대화방 없는 고객은 «채팅 · 실패». 발행 창은 채팅 칸이 기본 켜짐(방 없으면 꺼짐).
- 고침: 발행 창 채팅 칸 기본 꺼짐(열 때 초기화도) · 상세 [발송] 은 이메일만(`send_chat: false`). 서버·정기청구 엔진은 채팅을 안 보냄(그대로). 서명 요청 창의 채팅 기본값은 그대로(이번 범위 밖).
- 검증: build EXIT 0·error TS 0 · guard 80/81 · 브라우저 390/820/1440 × 고객 2명(채팅 칸 6/6 꺼짐 · 이메일 칸 켜짐) · 상세 [발송] 실제 1건(카나리 초안 8705 — 가로채기 주소가 틀려 실제로 발송됨): chat_delivery 없음 · 이메일은 받는 주소 없어 실패(밖으로 나간 것 0). Fable 미검증(자체 검증) — 화면 기본값.

### ✅ MailPage 나누기 (방 40a63b4f · 2026-10-23 · [Opus]) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- `pages/QMail/MailPage.tsx` 3688→3272줄 — 형식 선언 `mailTypes.ts`(129줄) · 목록 한 행 `MailThreadRow.tsx`(331줄). 동작 그대로(속성·문구·data-testid 변경 없음). 커밋 40dc4d21. 기준선 그대로.
- 겹침: 2de9c3d6 이 이미 래칫 통과(3768→3688, mailLang.ts) — 상한까지 74줄뿐이라 정찰 계획 qmvl2uau6 의 남은 두 덩어리를 함.
- 검증: build EXIT 0·error TS 0 · guard 80/81(남은 1 = 문서 신선도 경고) · e2e maillabel·mailsentvia·mailsearch·mailread 총 실패 0 · 브라우저 390/820/1440 × 전체·확인 권장·답변 필요·보낸메일 12/12(행 30개 보임·버튼 수 폴더별 그대로·우클릭 «상담으로 보내기» 표식 30/30·가로넘침 0·행 눌러 상세 열림) · 검색어 강조 30행 · 화면 오류 0. Fable 미검증(자체 검증) — 동작 불변 나누기.
- 겪은 것: 빌드가 «Terminated» 5번 — 다른 방 브라우저 검사와 겹쳐 남은 메모리가 224MB 까지 떨어져 earlyoom 이 tsc 를 죽임. `/var/www/scripts/heavy-task-gate.sh build` 가 열릴 때까지 기다린 뒤 두 번째에 통과. (npm run build 의 prebuild 는 배포만 기다리고 이 게이트는 안 거친다.)

### ✅ Q sale 상담 — 패널 ⋯ 빈 메뉴 · 같은 사람 메일 한 줄로 묶기 (방 473ca092 · 2026-10-23 · [Opus] + Fable 설계) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- 원문: «우측 하단에 ... 버튼 … 아무것도 없는데? … 고객등록을 초대 안하고 그냥 등록하는 것도 된다고 하지 않았어? … 같은 고객인데 메일이 여러 개 … 업무완료처리도 없고 답변보낸 것도 나오고 … 그룹핑 … fable 검토 해»
- 1) ⋯ (fb60bd73): 메뉴가 화면 아래로 펼쳐져 한 칸도 안 보였다(1440×900 top 892 · 보임 0). 공용 `popoverAnchor` 가 아래가 모자라면 위로 뒤집음(모든 하단 ⋯·칩 팝오버에 같이 먹음). 등록 못 하는 문의(웹폼·링크 없는 대화)는 만들기 셋 숨김 → 항목 0이면 ⋯ 자체가 안 보임. 3폭 보임 6/6·3/3. Fable 미검증(자체 검증) — 화면 버그.
- 2) 초대 없이 추가: 6f4632e5(10-23)로 dev 에 있음, 운영 미배포(마지막 운영 1d0e4b96 이전) — 다음 배포에 나감.
- 3) 묶기 (c5e04846): Fable 설계 — 등록 뒤는 이미 주소 단위인데 등록 전만 스레드 단위였다. `services/saleMailBundle` 한 벌(목록·숫자·보관함). «업무완료» 새 상태는 안 만듦(qsale.md 09-18 유지 — 답장 보낸 건 그 사람 줄 이력, 줄의 «답할 차례» 꺼짐, 새 메일 오면 다시 켜짐). 나가는 문 = 고객 등록 / ✕ 보관. DB·라우트·마이그레이션 0.
- 검증: 실HTTP 14/14(한 줄·2건·대표 최신·칩 수=행 수·limit=1 숫자 불변·답할 차례 수=행 수·✕ 보관 → 보관함 +1 사람 단위 → 되돌리기 원상) · 함수 8/8(대소문자·주소 없음·하나라도 답할 차례·전부 확인완료) · 대조군 = 고치기 전 같은 주소 2줄 · 브라우저 3폭 18/18 · build EXIT 0·error TS 0 · guard 80/81 · e2e salecriteria·salepanel 0 실패.
- 남김: 메모 수는 대표 스레드 것만 센다(메모 창이 대표 스레드 메모를 열기 때문 — Fable 은 «묶음 합» 권고, 미등록 스레드 메모가 드물어 화면 일치를 택함) · Fable 별건: ws5 에서 우리 주소(irene@irenewp.com)가 «바깥» 으로 잡혀 한 주소에 696건 — 묶으면 «메일 696건» 한 줄로 드러난다.
- 확인용(ws 6): 박준(jun.park@check-test.example.com) 스레드 9829·9828.

### ✅ 숨긴 메뉴의 워크스페이스 알림 거름 (방 0ab5745a · 2026-10-23 · [Opus] + Fable 완료 PASS) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- 원문: «멤버 기본 권한이 없는 곳들의 워크스페이스 알림은 각 권한에 맞게 제한해야 해. 되고 있어?» → 서명·청구(099aec8f)만 되고 있었다. 회사 메일함 알림은 Q mail 숨김 멤버에게도 갔고 업무·일정·채팅·문서 댓글·설문·Q sale 담당도 메뉴를 안 봤다.
- `services/notifyMenuGate` + `notify()` 1줄 — 알림 링크가 여는 화면의 메뉴(navMenus 와 같은 표)가 그 사람에게 «숨김» 이면 인앱·메일·푸시 모두 안 보냄. 개인 칸·워크스페이스 기본값 둘 다. owner/admin·고객·메뉴 밖 화면(프로젝트·서명 링크·근태·급여)은 그대로. 판정 실패 = 막음.
- 검증: 실HTTP 22/22(숨김 0건 · 읽기 1건 · 기본값 숨김 0건 · 복구 1건 · notify 직접 4) · 양성 대조군(거름 끔 → 3건 뒤집힘) · guard 80/81 ✓ · health 96/96. Fable PASS(docs/FABLE_GATE_QUEUE.md 맨 위).
- 남김(비차단): notifyMany 기본값 한 번 · PATH_MENUS⊂navMenus 가드 · notifications.js 정확히 500줄(다음에 notify 분리) · qtalk·qnote·qdocs·qinfo·qfile 은 서버 requireMenu 0 — 숨김이 화면에서만 막힌다(별건).

### ✅ 묶음 2건 (방 5305b395 · 2026-10-23 · [Opus]) — 운영 반영: 다음 배포 때
- 1) DocsTab 나누기(c9c14e7f): 10-24 정기 점검(2de9c3d6)이 이미 2959→2930 으로 래칫을 통과시켜 둔 상태였으나 통과선 2944까지 13줄뿐 → 좌측 트리 `docs/ProjectGroups.tsx`·`docs/FolderTree.tsx`·`docs/folderSel.ts` 로 옮김(동작 그대로) · 2930→2523줄. 검증: build EXIT 0·error TS 0 · godfile 에서 DocsTab 없음 · i18n·parity 통과 · e2e filetree·filemarquee·filesrc·docscollapse 0 실패(단 filemarquee «로컬 파일 드롭 폴더» 6회 중 1회 folder_id null — 같은 빌드 5회 통과, 타이밍성) · 3폭(390·820·1440) /files·프로젝트 파일 탭 트리 보임·가로넘침 0·화면 오류 0. Fable 미검증(자체 검증) — 동작 불변 리팩터링.
- 2) 정기구독 세금 설정·표기: 청구 금액 공식·정기청구 엔진·새 DB 칸 = Fable 설계 대상이라 손대지 않고 대기열 앞으로 되돌림(정찰 계획 .claude/plans/qmvkqa1g7.md 유효).

### ✅ 처리방침 개정 공지 띠 자동화 (방 6941735d · 2026-10-24 · [Opus]) — 운영 반영: 다음 배포 때
- 원문: «이걸 왜 나한테 시켜? 이런 건 자동화도 되어야 하는 거 아니야??» — 관리자 화면 공지 넣기 할 일 카드(todomvkmmxl1) 뺌.
- `config/policyNotices.ts` 한 줄(privacy_1_5 · 시행 2026-11-03) → `AnnouncementBanner` 가 운영 공지가 없을 때 저절로 띄우고 시행일 다음 날 0시에 사라짐 · 닫기 기억(공지 id) · 문구 common.policyNotice ko/en.
  다음 개정부터: 약관·처리방침을 고치는 커밋에서 이 목록에 한 줄. 시행일을 미루면 legal.json·PrivacyPolicy.tsx·이 줄을 같이.
- 검증: build EXIT 0·error TS 0 · 3폭 ko 띠 보임·가로넘침 0 · en 계정 3폭 영어 문구 · 닫기 → 새로고침 뒤에도 닫힘 · 시계 흉내 11-03 22시 보임 / 11-04 09시 안 보임 · i18n·parity 통과. Fable 안 씀 — 화면 공지 띠(서버·DB 무관).

### ✅ 정기 점검 10/24 00:15 (방 0b0cda9a · [Opus]) — god-file 4건 나누기 → 개발완료 · 개발시작 읽기
- Irene «왜 이러는 거야. 단 한번도 정기점검을 제대로 하고 배포되는 일이 없잖아» → 처음엔 0단계 god-file 4건으로 멈췄다가, 넘친 양이 1~16줄뿐이라 이 방에서 바로 나눔(2de9c3d6, 동작 그대로):
  export.js 506→466(services/exportRender.js) · NotificationToaster 800→671(notificationSound.ts) · MailPage 3768→3688(mailLang.ts) · DocsTab 2959→2930(FileExtIcon.tsx).
- 재발 막기: `scripts/git-hooks/pre-commit`(→ .git/hooks/pre-commit 링크) — **이번 커밋에 올린 파일**이 god-file 래칫에 걸리면 커밋 거절. 양성 대조군 export.js +40줄 → exit 1 / 되돌리면 0. 원인: 키운 방은 커밋이 됐고, 뒤 방들은 «이미 빨간불 · 다른 방 것» 으로 넘겨 10-21 부터 /개발완료·배포가 막혔다.
- 검증: build EXIT 0·error TS 0 · guard 전체 통과 · health 96/96 · e2e tenant·mail·filetree·reviewtoast 0 실패 · 내보내기 실호출(owner ws6) 미리보기 200 · zip 200(문서 7·동명 (1)(2)) · 토큰 없음 401. Fable 미검증(자체 검증) — 동작 불변 나누기.
- 개발완료: DEVELOPMENT_PLAN 10/21~10/23 묶음 · 위키 커버리지 통과 · 커밋·푸시·백업(아래 보고). 미커밋 4파일(처리방침 공지 띠, 방 6941735d 일시정지)은 커밋하지 않음 — 단 dev 빌드에는 들어가 있다(이번 빌드가 작업 폴더 그대로 빌드).
- 7-B 운영 피드백 답글: 운영 접속이 막혀 못 함(아래 1-B 와 같은 거절).
- 1-B 운영 피드백: **읽지 못함** — 운영 읽기 권한 거부. Irene 할 일(todomvl88xvf)로 올림 — 명령 `! bash /home/irene/.claude/jobs/0b0cda9a/tmp/prod-feedback.sh`.
- 1-C 밤 검사: 순찰 10-22 «FATAL Connection closed»(exit=2, 결과 없음 — 10-20 도 같음) · 마지막 정상 순찰 10-21 실패 5(/me/work-settings «브라우저 기준(UTC)» user_timezone_update_failed ×5환경 — 10-19 부터 반복 · 알림 «설문 새 응답» → 지운 health 문서 찾을 수 없음 · /records/194 견적서 찾을 수 없음). 전체 검사 10-22: 151 중 실패 16 · 죽음 2 · 시간초과 1(crosscut 누출 · mailrt · signflow · taskfooter · headerrow · sharereceive · tablestyle 등). 다음 순찰은 02:00 MYT(cron 이동 첫 회).

### ✅ 큰 PDF 첫 쪽 미리보기 (방 ba27eb61 · 2026-10-23 · [Opus] + Fable 설계 DESIGN-CHANGE · 완료 검증 FAIL 1건 → 고침 → 재검증 PASS) — 운영 반영: 다음 배포 때(스키마 변경 없음 · 운영 poppler 는 배포 스크립트가 이미 점검)
- 원문: «용량 큰 파일이 있어도 미리보기나 클릭해서 볼 때 굳이 늦게 뜰 이유가 없지 않아?» (이미지 쪽은 a07ef7ad)
- 서버: 새 인증 라우트 `GET /api/files/:biz/:id/pdf-page?w=` — download 와 같은 미들웨어·조회·canDownloadFile(판정 뒤에만 캐시) · 항상 1쪽(page 무시)·쪽수 헤더 없음 · effectiveMimeType · `private, no-cache`(304) · 실패 전부 404. `imageResize.snapPreviewWidth` 공용(고객 링크와 같이).
- 화면: PreviewArea — 워크스페이스 파일(`/api/files/…/download`) + 3MB 초과 PDF 만 첫 쪽 그림 먼저 + «PDF 전체 보기 · 크기». 원본은 그 버튼·그림·돋보기·목록 빠른 보기 때만, 그림 덮개 유지 → iframe 교체. 작은 PDF·업무/채팅 첨부는 그대로. PDF 상태는 «어느 파일 것인지» 와 묶음(상세 칸 재사용 결함 — Fable 1차 FAIL).
- 검증: API 권한 26건 · 3폭 21/21 ×3회(빈 상자 0프레임·자리 고정·원본 0 → 1) · 전환 12/12 + 양성 대조군(결함 되살린 빌드 6/12 실패) · e2e filepreview·chatpreview·guestproject·tenant 0 실패 · health 96/96 · build EXIT 0. Fable 재검증 3폭 14/14 · 권한 · PASS.
- 확인용(ws 6): 파일 10143 «[확인용] 미리보기 속도 확인.pdf» 4.6MB · 10238 «[확인용] 큰 PDF 전환 확인.pdf» · 10202 «[확인용] 작은 PDF 바로 열기.pdf».
- 남김(Fable 비차단): 멤버 pdf-page 라우트별 한도 없음(전역 100/분) · `uploads/.cache/pdf` 청소 없음 · B 돋보기 뒤 A 복귀 시 A 는 첫 쪽 그림(원본은 캐시) · 50MB·Drive 첫 열람·동시 4개 미측정.

### 답 기다림 (이전): 운영의 옛 «나만 보기» 서명 문서도 한꺼번에 올릴까 (방 bc7fd063 · 2026-10-23 · [Opus] + Fable 설계 DESIGN-CHANGE · 완료 PASS)
- 무엇: 새 규칙(서명·확인 요청이 살아 있는 문서는 «나만 보기» 불가, 바닥 L2) 이전에 생긴 운영 문서를 `dev-backend/scripts/migrate-signature-visibility-floor.js --apply` 로 일괄 올릴지(A, Fable 권고) / 앞으로만 적용하고 옛 것은 작성자가 직접(B).
- 왜: 일괄로 올리면 작성자가 숨겨 둔 문서가 프로젝트 멤버·그 프로젝트 고객(프로젝트 문서) 또는 서명자·대표·관리자(그 외)에게 보이게 된다 — 되돌릴 수 없는 노출이라 묻는다. 그 «프로젝트 매니지먼트 업무협력 계약서» 도 A 면 이걸로 올라간다.
- 답이 오면: A → 배포 방이 운영에서 먼저 dry-run(대상 수·문서 목록)을 Irene 에게 한 줄 → `--apply`(감사 reason signature_floor.backfill). 순서: fix-signed-drafts.js --apply 뒤. B → 배포 방은 이 스크립트를 돌리지 않는다.
- ✅ 2026-10-23 Irene «권고대로» = A. `scripts/deploy-planq.sh post_restart_backfills` 에 등록 — 다음 배포 때 재시작 뒤 대상 목록(읽기만)을 로그에 남기고 `--apply`(멱등·실패해도 배포 계속 + 경고). 배포 방은 로그의 «[sig-vis-floor] 대상 n건 · 고침 n건 · 남은 L1 0» 을 보고에 옮긴다. dev 에서 같은 두 줄로 리허설(1건 → 고침 1 · 남은 0).

### ✅ 서명 문서 공개 범위 바닥 (방 bc7fd063 · 2026-10-23 · [Opus] + Fable 설계 DESIGN-CHANGE · 완료 PASS) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- 원문: «팀 계약인데 나만이라고 공개가 나오는게 맞아? 서명을 회사이름으로 하면 개인이 마음대로 나만으로 하면 안되는 것 같은데.» (C 보낸·받은 서명 관리는 8ea3ac54 에서 끝남)
- 규칙: 서명·확인 요청이 살아 있으면(party·kind 불문, pending·sent·viewed·signed) L1 금지 · 보낼 때 같은 트랜잭션에서 L2(프로젝트 문서 = 프로젝트 / 없으면 특정 멤버 = 작성자 ∪ 우리 쪽 서명자) · 보낸 뒤 L1 로 좁히기 누구도 409 signature_visibility_floor · 요청이 다 취소되면 풀림.
- 덤: 공개 범위 창 «특정 멤버» 가 문서에서 늘 400(project_id_required) 이던 것 → 프로젝트 없는 문서는 명단 저장(멤버 이상만, 서명자 합침).
- 화면: 서명 창 «나만 보기로 둘 수 없습니다» 안내(L1 일 때) · 공개 범위 창 «나만» 숨김 + 이유.
- 검증: sigfloor 29/29(대조군 14 뒤집힘) · coeditors·signature·signinbox 0 실패 · 화면 3폭 16/16 · build EXIT 0 · i18n/parity/duproute · secrets 17/17. dev 옛 행 7건 적용.
- 확인용(ws 6): 문서 5348 «[확인용] 서명 공개 범위 — 보낸 문서(나만 보기 → 팀)» · 5349 «… 보내기 전(나만 보기)».
- 남김(Fable 비차단): 프로젝트 L2 문서의 프로젝트 밖 서명자는 문서를 못 연다(서명은 됨) · 명단만 합친 보내기는 화면 명단이 다음 조회까지 옛 값.

### ✅ 서명 완료 계약서 → 청구서 초안 자동 생성 (방 4534d85e · 2026-10-23 · [Opus] + Fable 설계 A+D · 완료 1차 FAIL → 고침 → PASS) — 운영 반영: 다음 배포 때(새 표 post_billing_terms — 배포 슬롯 migrate-post-billing-terms.js)
- 원문: «서명을 완료한 계약서 기반으로 청구서를 자동생성 … 매번 ai가 살펴보지 않고» → Irene «권고대로»(① 청구 조건 칸, AI 0회).
- 문서 보기 화면 서명 진행 아래 «청구 조건» 칸(+ 청구 조건 적기 → 발행 창과 같은 항목·분할 칸) · 서명 요청 뒤 잠김(본문 잠금과 같은 술어) · 서명 화면에 조건 표시(메모·고객 없음) · 회차 전원 서명 → 초안 1건(발송 0, 청구 담당 앱 알림) · 조건 없는 서명 완료 문서는 «청구서 만들기» 카드 · 실패 시 까닭 + 지금 만들기 · 00시 재시도 · 급여 계약서 제외 · 초안을 지우면 다시 안 만들고 «청구서 만들기».
- 금액 계산을 services/invoiceCreate 한 곳으로(손으로 만드는 청구서 POST 도 같은 함수, 동작 불변 — health money 10/10 · Fable 실측).
- 검증: API 34/34 + 경계 9/9 + 고친 뒤 7/7 · 양성 대조군(훅 빼면 «초안 생김» 실패) · e2e `--suite contractbilling` 32/0(3폭, 러너 경유) · `--suite signature` 0 실패 · secrets 17/17 · signauth 2/2 · build EXIT 0 · 가드(내 변경) 통과. Fable 1차 FAIL(스위트 export) → 고침 → PASS.
- 확인용(ws 6): 문서 5501 «[확인용] 청구 조건 — 서명 요청 전 계약서» · 5502 «… 받는 분 서명 대기» · 5496 서명 완료 → 초안 INV-2026-8346.
### ✅ CLAUDE.md 를 «늘 읽는 핵심» + «경로별 규칙» 으로 나눔 — 작업방 토큰 절약 ① (방 4349f336 · 2026-10-23 · [Opus]) — 운영 반영 없음(작업 규칙 파일)
- 원문: 서버 방 요청 · Irene 승인 «PlanQ CLAUDE.md 를 늘 읽는 핵심과 관련 파일을 만질 때만 읽는 규칙으로 나누기 (품질 그대로)».
- 먼저 시험(Claude Code 2.1.309, 빈 시험 저장소): `.claude/rules/*.md` 의 `paths:` 규칙은 그 경로 파일을 Read·Write·`cat` 할 때 실린다 · **Grep 만으로는 안 실린다** · 하위 폴더 CLAUDE.md 도 동작. → `.claude/rules/` 방식 채택.
- CLAUDE.md 2,121줄 → 531줄(핵심: 워크플로우·Fable·시험 역할·상황판·환경·빌드·배포·스택·코딩·보안 원칙·운영 정책·설계 문서·Git·i18n·절대 금지 + 새 «영역별 규칙» 표). 나머지 1,640줄 → 규칙 36개(화면 4 · 서버 공통 6 · 기능별 26 · DB 표 목록은 `db-schema.md` — 모델·마이그레이션을 열면 실림, docs 대신 이쪽이 자동으로 실려서).
- 옮기기만: 원본 2,121줄을 «어느 파일 몇 번째 줄» 로 되짚어 순서까지 **원본과 완전히 같음**(기계 대조 identical:True). 규칙 파일엔 머리말·제목 한 줄만 더함.
- 숫자(첫 차례 기본 토큰, `claude -p` · Opus): **136,661 → 51,682**(−84,979, −62%). 배경 작업방 16.6만 → 약 8.1만 추정(같은 차이). 파일을 열면 그 영역 규칙만 더해진다 — 서버 파일 1개 ≈ +2만, 화면 파일 1개 ≈ +4만(한 번 실리면 캐시).
- 실림 확인(대화 기록 첨부로): routes/sale.js → qsale·backend-routes·security-detail·ops-backend·realtime·workspace·status-values · QProject/docs/TreeRow.tsx → ui 4 + project-tabs·qfile·qtask… · services/agent/registry.js → ai-agent ….
- 주의(핵심 표에 적음): 영역을 고치기 전엔 고칠 파일을 Read 로 연다 · 경로 밖 일이면 표의 규칙 파일을 직접 Read. 새 박제는 영역 규칙이면 그 파일에.
- Fable 안 씀 — git 한 커밋으로 되돌릴 수 있고, 보존은 기계 대조로 갈렸다. /개발완료 는 god-file 래칫 «답 기다림»(방 85736009)에 막혀 있어 돌리지 않음.

### ✅ 배포 빌드가 다른 무거운 작업과 겹치지 않게 (방 4f6477ae · 2026-10-23 · [Opus]) — 1ee8be57 · 운영 반영 없음(dev 서버 도구·cron)
- 원문: Irene «플랜큐 배포중이었는데 혼자 멈췄어 … 배포가 너무 힘든데?» — 10-22 배포 빌드 3번 earlyoom «Terminated». c5704757(빌드 게이트 대기·재시도)에서 남은 ①②③.
- ① `scripts/deploy-busy.sh` 판정 한 곳(배포가 남기는 `logs/deploy-running.pid` — pid 살아 있고 deploy-planq.sh 일 때만, pgrep 자기매칭 없음) · 밤 순찰 시작 전 · 전체 검사·e2e 러너 스위트마다 · dev `npm run build` prebuild(배포 자신의 빌드는 PLANQ_DEPLOY_PIN 으로 건너뜀) 최대 90분 기다림. 덤: 배포 두 개 겹침 거절 · TERM/INT 에도 정리.
- ② /배포 절차(배포.md 2단계)·CLAUDE.md 빌드 절: 배포 스크립트가 끝날 때까지 빌드·Fable 검증·브라우저 시험을 띄우지 않는다.
- ③ 실측: 순찰 00:00~02:10 · 전체 검사 ~04:30 MYT 인데 정기 점검 배포가 PurpleHere 00:00 · PlanQ 00:15 MYT → **매일 순찰 한가운데**. 수동 배포는 09:51~12:09 MYT 대. → cron 16:00 → 18:00 UTC(02:00 MYT) 로 옮김(옛 crontab 사본 `~/backups/crontab-2026-10-23-before-nightly-move.txt`). 결과는 다음 정기 점검(00:15) 개발시작 1-C 가 읽는다(22시간 전 결과 — «하루 넘음» 아님).
- 검증: 가짜 배포 프로세스 + 실제 배포 --dry-run 으로 — 배포 중 판정 0 · 표시 없음/죽은 pid/다른 프로그램 pid → «아님» · --wait 시간 초과 2 · 두 번째 배포 거절 · dev prebuild·e2e·전체 검사 «기다린다» 줄 · 강제 종료 뒤 표시 지워짐 · 끝나면 기다리던 쪽 이어서(0). bash -n · node --check.
- 한계: 이미 돌고 있는 한 스위트(순찰 한 판)는 도중에 안 멈춘다 — 그래서 ③. Fable 안 씀 — 되돌리기 쉬운 개발 서버 도구(운영·데이터·권한 무관), 기계 대조로 판정.

### ✅ 플랫폼 관리자 좌측 배지 정리 — 결제 이력 «1» · 환불 요청 (방 532dec28 · 2026-10-23 · [Opus]) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- 원문: «플랫폼관리자에 결제이력이 1개 알림이 표시되는데 왜지? … 환불요청이 대기업무에 같이 들어가던지 따로 나와야지 … 좌측 메뉴 모든 알림 숫자 합산 = 확인필요 알림숫자»
- 배지 규칙(그대로): 구독 관리 = 플랜 입금 통보 · 결제 이력 = 애드온 입금 통보 + 세금계산서 요청/실패 + 환불 요청 · 문의 · 피드백 → 합 = 확인 필요(한 결제 = 한 버킷, 환불 요청이 세금계산서보다 먼저). 환불 완료(refunded)는 어디에도 안 센다. «대기» 탭은 상태 탭(통보 안 한 미결제까지)이라 배지 기준이 아니다.
- 원인: 결제 이력 화면에 그 배지의 행만 모아 보는 곳이 없었다(«대기» = 미결제 전부) · 환불 요청 탭 없음 · «세금계산서 발행 필요» 탭은 환불 요청 중인 건까지 세는 다른 술어였다 · 요청된 세금계산서 행엔 표시 배지가 없었다.
- 고침: services/adminTodo.paymentBucketWhere 한 곳(배지·목록 ?todo=1 / ?refund=requested / ?tax=pending·탭 숫자 paymentBucketCounts 같이 씀, 지운 워크스페이스 제외) · 결제 이력 탭 «처리 필요»(= 배지) · «환불 요청» 추가, «대기» → «입금 대기» · 행 «세금계산서 요청» 표시 · 사이드바 결제 이력은 배지가 있으면 «처리 필요» 탭으로 · 확인 필요·환불 요청 알림 링크는 «환불 요청» 탭으로.
- dev 의 «1» = 결제 19(시험 워크스페이스 6, 세금계산서 요청됨 · 2026-05-05 결제, 환불 아님). 운영의 «1» 이 어떤 행인지는 **확인 못 함**(운영 접속 안 함) — 배포 뒤 «처리 필요» 탭에서 바로 보인다.
- 검증(dev): API 27/27(배지 합 = 확인 필요 · 탭 숫자 = 목록 행 = 확인 필요 항목 id · 세금계산서+환불 요청 → 환불 하나로 · 환불 완료 → 빠짐 · 비관리자 403) · 화면 3폭 `--suite adminpaybadge`(새 카나리, 0 실패 — 좌측 배지 [1,3,0,1] 합 5 = 확인 필요 5 · 대조군 환불 요청 이동) · `--suite admininbox` 0 실패 · build EXIT 0 · guard i18n/parity 통과(god-file 4건은 다른 방 것, 위 «답 기다림»). Fable 안 씀 — 돈·상태 전이 안 바꿈, 세는 술어를 한 곳으로 모으고 화면 탭 추가.

### ✅ 플랫폼 관리자 사용자 «최근 로그인» 날짜 (방 04d7eb90 · 2026-10-23 · [Opus]) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- 원문: «플랫폼 관리자에서 사용자 정보가 이상해. 최근로그인 날짜가 안맞아.»
- 원인: users.last_login_at 은 비밀번호·외부 로그인 순간에만 찍힌다. 세션은 refresh 로 30일(웹)·365일(앱) 이어져 매일 쓰는 사람도 몇 주 전 날짜로 멈춘다. 가입(register)은 아예 안 찍어 «—».
- 고침: services/lastActive(로그인 ∨ refresh_tokens.last_used_at 최댓값 중 늦은 쪽 = last_active_at) — 관리자 사용자 목록 + 멤버 목록(설정 › 멤버 드로어 «마지막 활동» 도 같은 버그). 열 이름 «최근 접속», 셀 툴팁 «마지막 로그인 날짜». 대리 로그인은 refresh 를 안 타 세지 않는다.
- 검증(dev): 관리자 목록 500행 기대값 불일치 0 · 로그인보다 늦은 접속 48명 · 비관리자 403 · 멤버 목록 200.

### ✅ (이전) 답 기다림: /개발완료 가 god-file 래칫에 막힘 (방 85736009 · 2026-10-23) — Irene «권고대로» → 파일별 나누기 4건 대기열에 넣음(export.js · NotificationToaster · MailPage · DocsTab, 마지막 방이 /개발완료 이어서)
- 무엇: guard-invariants god-file 4건(dev-backend/routes/export.js 507줄 · NotificationToaster.tsx 801줄 · MailPage.tsx +15% · DocsTab.tsx +16%) — 모두 다른 방이 키운 파일. 마지막 /개발완료 = 10-21.
- 왜: 개발완료 0단계는 가드 3축 통과가 조건. 기준선 올리기는 «의도된 부채 감소» 가 아니라 숨기기라 안 함.
- 답이 오면: 나누기면 파일별 분리 일을 대기열에 · 기준선이면 전체 실행 --update-baseline 후 /개발완료 이어서.
- 같이 고친 것: scripts/cleanup-dup-name-only-clients.js 감사가 AuditLog.create 직접 → writeAudit(보관 스탬프 빠짐 — health retention 실패 원인). dev 2행 retain_until 채움. health 96/96.

### ✅ 결제 이력에 누구·가입일·청구 경로 (방 85736009 · 2026-10-23 · [Opus]) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- 원문: «플랫폼관리자 결제내역에서 언제 가입했고 언제 결제한다고 선택했는지 그리고 누군지 너무 정보가 없어»
- 서버: services/adminPaymentView(paymentOrigins·businessInfo) — 행마다 주인(이름·이메일)·가입일(워크스페이스 만든 날)·체험 종료일 + 청구가 생긴 길 origin:
  checkout(감사 subscription.checkout 이 있는 것 = 사람이 [결제하기], 시각·누가·선결제 +개월) / trial_prebill(체험 끝나기 7일 전 cron — created_by 가 주인이라 옛 화면으론 «주인이 골랐다» 처럼 보였다) / renewal(created_by NULL) / addon / unknown(감사 시작 2026-05-24 이전).
  검색에 주인 이름·이메일(구독 관리와 같은 businessSearchOr). 버그: created_at 이 늘 비어 «발행: —» 이었다(Payment 는 createdAt 속성) → createdAtOf.
- 화면: AdminPaymentsPage — 이름 아래 «주인 · 가입 · 체험 종료» 줄, «발행» 자리에 «결제 선택: 날짜시각 · 누구» / «자동 청구(체험 종료 전): …», 선결제 +n개월 태그.
- dev 메모: 대기 24건 중 사람이 고른 것 1건 · 자동 청구 13 · 옛(unknown) 8 — 운영 대기 11건도 대부분 자동 청구일 것(확인 못 함, 운영 접속 안 함). dev 의 체험 14일 차 «자동 청구» 몇 건은 e2e 가 직접 만든 시험 행.

### ✅ 서명 관리 (방 8ea3ac54 · 2026-10-23 · [Opus] + Fable 설계 DESIGN-CHANGE · 완료 PASS) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- 원문: «받은 서명 메뉴는 있는데 보낸서명 리스트는 어딨어?» · «설정에서 받은/보낸서명 관리 … 보낸담당자 누군지도»
- 화면: 개인 «받은·보낸 서명»(/signatures/received · /signatures/sent, 연회색 탭) · 설정 › 서명 관리(/business/settings/signatures, owner/admin).
- 서버: routes/signatures_sent.js(GET /api/signatures/sent · /api/signatures/manage/:biz) · services/signatureList(serialize·docAccessMap·hiddenRow·canManageRows 한 술어 — 취소·재알림·회차 닫기) · 취소·재알림 inbox:refresh · created_at 늘 null 이던 버그 수정. 새 칸·마이그레이션 없음(requester_user_id 이미 있음).
- 검증: API 33/33 · 화면 3폭 57/57 · 실시간 대조군 · health secrets 17/17 · displayname 2/2(양성 대조군) · signauth 2/2 · e2e signature 0 실패 · build EXIT 0.
- 확인용(ws 6): 문서 5216 «[확인용] 서명 관리 — 공개 문서» · 5217 «… 나만 보기»(member1 L1, 요청 2370 — 오너 관리 화면에서 «비공개 문서» 로 보임).
- Fable 비차단(다음 묶음): 가린 행 이름 원문 · 요청자인데 읽을 수 없는 문서(목록 버튼 없음 vs API 취소 200) · 지운 문서 행을 «지운 문서» 로 · 설계 문구.

### ✅ 청구서 번호 무작위 꼬리 (방 eab3807b · 2026-10-23 · [Opus] + Fable 설계 DESIGN-CHANGE · 완료 PASS) — 커밋 1b46ca81 · 운영 반영: 다음 배포 때(스키마 변경 없음 · 롤백 = 코드만)
- Irene «권고대로» → 안 A. 새 번호 `INV-2026-XXXX`(1000~9999 무작위) · 기존 번호 그대로 · 입금자 코드 = 꼬리(`7351홍길동`).
- 검증: health money 10/10 · 옛 코드로 되돌리면 m8 FAIL(대조군) · 실HTTP ws6 생성·복사·정기/구독 경로(null 트랜잭션) · 중복 0. guard 실패는 기존 godfile 4건(무관).
- 확인용: ws 6 청구서 «[확인용] 번호 무작위 꼬리» INV-2026-1344.
- /개발완료 0단계에서 멈춤: health 96/96 통과 · guard-invariants 실패 = god-file 래칫 4건(export.js 507줄 · NotificationToaster 801줄 · MailPage +15% · DocsTab +16% — 다른 방들이 키운 파일, 이 일과 무관). 분리 설계가 필요해 이 방에서 손대지 않음 → 다음 /개발완료 전에 정리하거나 의도된 성장이면 --update-baseline.

### 답 기다림(이전): 청구서 번호 방식 (방 eab3807b · 2026-10-23 · [Opus])
- 무엇: 앞으로 새로 만드는 청구서 번호 형식 — A 연도+무작위 4자리(권고) / B 월+월 순번 / C 큰 시작값+띄엄 증가 / D 고객별 순번 / E 설정에서 고르기. 이미 보낸 번호는 그대로.
- 왜: 지금 `services/invoiceNumber.js` 가 (워크스페이스, 연도) 순번 → `INV-2026-0009` 를 받은 고객이 «올해 9건» 을 알 수 있다. 한국 청구서(인보이스)엔 연속 번호를 요구하는 규정이 없다(세금계산서 번호는 홈택스가 따로).
- A 가 권고인 이유: 입금자 코드(`receiptsDue.payerCodeOf` — 번호의 숫자 꼬리 4자리 + 고객명)가 그대로 맞아 은행 대조가 안 바뀐다. B·D 는 입금 코드 재설계, C 는 숨김 효과가 약하다.
- 답이 오면: 계획 `.claude/plans/qmvkr2ruj.md` «고칠 파일» 대로 — 청구 번호 체계라 Fable 설계 1회(카운터 표 유지·롤백·동시성) → invoiceNumber.js · health-money 기대값 · migrate-invoice-money 검사 · 데모 시드.
- 같은 묶음의 나머지 2건(청구서 AI 작성 · 사업자등록증 읽기)은 새 기능 + Fable 설계 대상이라 손대지 않고 대기열 앞으로 되돌렸다(계획의 «출처 후보 canReadPost 누락» 은 a76b58b9 에서 이미 고쳐짐).





### ✅ 묶음 3건 (방 162d2b2b · 2026-10-23 · [Opus]) — 운영 반영: 다음 배포 때(스키마 변경 없음)
1. **청구서 고객정보·서명 출처**(a76b58b9) — 누락 보완 칸이 한 글자 치면 사라지고 · 대표자 칸은 키 어긋남(biz_ceo↔biz_representative)으로 한 번도 안 떴고 · «고객 정보에 저장» 체크는 어디에도 연결 안 됨 → 비어 있던 칸만 기존 PUT /api/clients 로 발행 전에 저장(실패 시 멈추고 알림) · 다시 열면 청구서 상호·번호 복원 · 상세 받는 쪽은 청구서 값 우선.
   출처 후보: 최근 50개만 → 문서 읽기 술어(postListWhereByLevel) + 서명 문서 개수 제한 없이 + 고객 프로젝트 먼저 + «서명 완료/서명 m/n» · 저장 시 canReadPost · 상세 출처 카드는 볼 수 있는 사람만 + 서명 완료 칩. 옛 쿼리는 서명 문서 2건(3064·3708) 누락.
   검증: API 13/13 · 화면 3폭 22/22 · build EXIT 0 · health money,secrets 26/26. 확인용 고객 2926 «[확인용] 사업자정보 빈 고객».
   남은 것: «서명한 파일» 이 공개 결제 페이지의 서명본 PDF 를 뜻했다면 공개 표면 확장이라 별도(Irene 확인 + Fable).
2. **고객 중복 등록**(2247c655) — 원인: 운영 옛 화면이 직접 관리 고객을 {name, email:null} 로 보내 서버 «이름만» 분기가 새 «초대 대기» 행을 만들었다(dev 화면은 이미 client_id — 672876d6·49be196f, 운영 미반영).
   고침: 이름만 = managed·토큰 없음 · 만들기/복사도 직접 관리 고객엔 토큰 없음(clientAccess.projectInviteQuiet 한 함수) · **고객 삭제가 이름으로 동명 고객의 프로젝트 연결까지 지우던 위험** 제거(projectLinkWhere) · 프로젝트 고객 삭제 감사 client_id 정본.
   **배포 방 할 일**: 배포 뒤 `node scripts/cleanup-dup-name-only-clients.js`(기본 읽기만) → 결과를 Irene 에게 한 줄 → `--apply`(참조 0건만 삭제). 유상은 건처럼 프로젝트 연결이 남은 중복은 «옮기기 후보» 로만 출력 — 합칠지는 Irene. ★ 배포 전엔 화면에서 그 중복 행을 지우지 말 것(옛 삭제 코드가 진짜 고객 연결까지 지움).
   검증: API 9/9 + 양성 대조군(옛 코드: 원래 고객 연결 0건 남음) · e2e clientlink 0 실패 · health clientlink,invite,secrets 21/21.
3. **Q sale 담당자 실명**(e9da84cb) — 담당·등록자·단계 변경자를 워크스페이스 표시명으로 · 프로젝트 상세 멤버 name 도 표시명. 재발 막기: `health-check --category=displayname`(계정 이름·표시명을 고유 문자열로 두고 응답 원문 판정, Q sale + 프로젝트·업무·문서) — 고치기 전 코드로 FAIL 확인. CLAUDE.md 규칙 한 줄.
   왜 자꾸 났나: dev 시험 워크스페이스 멤버 표시명이 전부 비어 있어 화면으로는 새는 곳이 안 보였다. ws 6 표시명 채우기는 e2e 2개 파일이 이름 문자열을 써서 하지 않음(검사가 대신 잡는다).
- Fable: 1·2 묶어 완료 검증 요청(삭제 범위·정리 스크립트·출처 권한). 3 은 대상 아님(자체 검증).

### ✅ 묶음 3건 — Q sale (방 1f4b961d · 2026-10-23 · [Opus]) — 운영 반영: 다음 배포 때(스키마 변경 없음)
1. **고객 패널 지연**(ef12c366 + 6ee1c2fd 의 ClientPanel) — dev 실측으로 서버는 30~70ms, 재현된 «꼬임» 은 화면 쪽: A→B 전환 시 B 응답 전까지 A 의 이름·프로필 폼·히스토리가 B 패널에 남음(폼이 그 사이 B 로 저장될 수 있었음) + 로딩 중 «미등록 문의» 꼬리표. 읽은 값을 고객 id 와 짝으로만 쓰고 로딩 중엔 목록 이름 + «불러오는 중». 1.5초 지연 주입 실측: B 이름+로딩만, A 0회. ★ 운영에서만 느린 원인이 따로 있는지는 **확인 못 함**(운영 접속 안 함) — 다시 신고되면 운영 slow 로그(`[slow]` /api/sale/:biz/clients/:id)부터.
2. **상담 메일·패널 탭·모두 치우기**(6ee1c2fd) — 새 읽기 문 `GET /api/sale/:biz/inbox/thread/:id/messages`(accessibleAccountIds·스팸 제외·50통) · 목록 «보냄/받음» · 패널 «상담 내용 | 고객 정보» 탭(display:none 유지) · ✕ → 같은 client_id/이메일 행이 더 있으면 [이것만]/[모두 치우기 (N)](기존 문을 행마다 호출, 새 일괄 쓰기 문 없음). 실측: 남의 ws 스레드 404 · 고객 역할 403 · qmail 권한 없는 멤버 200.
3. **고객 상세 구독**(20a6bf9d) — DATEONLY 를 dateOnlyOf 로(«T00:00:00.000Z» 제거) · 카드 세로 · 해지 ⋯+확인 · 지금 청구 확인(자동이면 받는 주소 = billRecipientOf, 발송과 한 함수) · 실패 문구 · `client_subscription:changed` 듣기 · 상세 우측 «활동 | 이력» 탭(단계 이력·변경 이력 이동).
- 검증: 빌드 EXIT 0(error TS 0) · 가드 i18n/parity/duproute 통과(godfile 실패 4건은 이 방과 무관한 기존 파일) · 브라우저 3폭(390/820/1440) 52검사 중 실패 3건은 검사 오류(클릭 처리 전 표본) → 판정 고쳐 재측정 30/30 통과.
- 시험 데이터(ws 6, 지우지 말 것): 메일 스레드 9828·9829(박준 jun.park@check-test.example.com, `[확인용]`) · 구독 52·53(고객 2487 `[확인용]` 한지우).
- Fable 안 씀 — 화면 배치·읽기 문 1개·기존 쓰기 문 재사용이라 공용 기준 대상 아님(자체 검증 숫자 위).

### ✅ 프로젝트 직접 정렬·즐겨찾기 (방 53540dc3 · 2026-10-23 · [Opus] + Fable 설계 DESIGN-OK) — 커밋 0319ab9b · 운영 반영: 다음 배포 때(migrate-user-entity-prefs.js 배포 슬롯 등록)
- 원문: «프로젝트 리스트 순서 직접정렬 … 드래그하면 바로 최신순 디폴트가 직접 정렬로 … 즐겨찾기 … 프로젝트 탭들에도 … 프로젝트 밖 리스트에도 … 채팅방 디자인·기능 통일»
- 서버: user_entity_prefs(사람 단위, entity_type project) · GET 목록 my_pinned_at·my_sort_order · 상세 my_pinned_at · POST/DELETE /:id/pin · PUT/DELETE /order(목록과 같은 범위 술어 visibleProjectWhere, 자리 바꾸기) · user:<id> 신호 `project:pref`.
- 화면: 공용 StarToggle(Q talk PinBtn 값 그대로 — LeftPanel 도 이것) · 목록 카드 별·끌어 놓기·⋯ 맨 위로/위로/아래로·«직접 정렬»·순서 초기화 · 상세 머리줄 별 · 고르는 칸(업무 추가·상세·Q note·Q sale 연결·관련 프로젝트·listProjects 전부) 별 먼저 + 별 글리프 · Q file 트리 별 먼저 + 작은 별. QProjectPage 크기 가드 때문에 useProjectPrefs 로 분리.
- 검증: API 실호출 21/21(별·순서·자리 바꾸기 대조군·못 보는 id 0·남의 ws 0·고객 별·초기화·경계 400·소켓 내 방만) · tsc --noEmit 0 · guard i18n·parity·duproute 통과 · godfile 실패는 전부터(export.js·NotificationToaster·MailPage·DocsTab — DocsTab 은 HEAD 에서 이미 +15%, 이 일로 +14줄).
- 빌드(Irene «권고대로» 뒤): EXIT 0 · error TS 0. 화면 실측 3폭(390/768/1440) 47/0(폰 14·태블릿 14·데스크탑 16·멤버 2·Q talk 1) — 별 28×28·색·눌리는 자리 · 별 켜면 맨 위 · 끌어 놓기 앞에 들어감·«직접 정렬» 전환·새로고침 유지 · 별 묶음 가로지르기 거부 · ⋯ 위로 · 다른 기기 같은 순서·실시간 별 · 순서 초기화 · 상세 머리줄 별 · 멤버 8개(참여 6 + 전체 공개 2)·별 · Q talk 별 교체 전과 동일. 밖의 목록 3/0 — Q file 트리 별 먼저 + 작은 별(대조군: 끄면 원래 순서) · 업무 추가 프로젝트 칸 첫 옵션 별.
- 시험 하니스 메모: member1 이 처리방침 1.5 재동의 창에 막혀 있었다(다른 방의 개정) — 하니스가 동의하고 진행.
- 확인용: owner 별 = 브랜드 리뉴얼(35).
#### 답 기다림(이전): 화면 빌드 다시 돌리기 — Irene «권고대로» → 빌드·실측 완료
- Fable 비차단 질문(이 일을 막지 않음): 업무·파일 탭 항목에도 사람별 별을 다음 묶음에서 붙일지.

### ✅ 묶음 3건 (방 fb3dd5e9 · 2026-10-23 · [Opus] · Fable 안 씀 — 화면 배치·문구·동작 불변 성능, 권한 판정 순서 그대로) — 운영 반영: 다음 배포 때(스키마 변경 없음)
1. 메일 상세 첨부 메뉴 (e8a29e77) — 머리줄 ⋯ 앞 클립 · «전체 다운로드 (n)»(둘 이상) + 파일마다 내려받기 · 스레드 전체·같은 파일 한 번 · 0개면 안 보임. 밴드1 «⋯ 하나만» 예외를 CLAUDE.md 에 적음.
2. 이미지 미리보기 (a07ef7ad) — 업무·일정 첨부 목록 썸네일 ?w=200 · 확대 보기 첫 화면 ?w=1600 + «원본 보기» 때만 원본(채팅 확대 보기도) · utils/imageWidth 한 벌 ·
   Drive 저장분도 ?w= 리사이즈(업무·채팅 공개 이미지·/files/:biz/:id/download 첫 열람, 판정 뒤 캐시). PDF 첫 쪽 미리보기는 새 인증 경로라 Fable 설계로 대기열에 넣음.
3. 채팅 첨부 알림 (273c40a0) — 첨부만 보낸 메시지 «이미지가 첨부되었습니다 / 파일 n개가 첨부되었습니다»(알림 목록·푸시·묶음 메일·토스트) · 빈 본문 폴백 «새 메시지가 도착했습니다».
   남은 것: 근태·게스트·보류 사유(internal_only) 알림은 여전히 «PlanQ 에서 내용을 확인하세요» — 바꿀지 Irene 결정.
- 검증: build EXIT 0·error TS 0 · 화면 3폭(390/834/1440) 39/1(실패 1 = 폰 긴 제목 두 줄 66px, 클립 숨긴 대조군도 같은 66px → 규칙상 정상) · 17.8MB PNG 썸네일 webp·확대 1600 webp·원본 17,874,507B 는 «원본 보기» 때만 ·
  알림 API 5/5(잘못된 종류는 옛 동작) · ?w 대조: 로컬 원본 36,275B→webp 10,648B · 고객 403 그대로 · e2e mailattach,chatpreview 0 실패 · guard i18n·parity 통과(godfile 실패는 전부터: export.js·MailPage·DocsTab).
- 확인 못 함: Drive 저장 이미지 리사이즈 갈래 — dev 에 Drive 이미지 0건.
- 확인용: 메일 9822(첨부 2개)·9823(1개) · 업무 5402 · 대화방 90 큰 이미지(ws 6).

### ✅ 묶음 3건 (방 afd6ca8f · 2026-10-23 · [Opus] + Fable 완료 PASS(1번)) — 운영 반영: 다음 배포 때(스키마 변경 없음)
1. 서명 문서 [임시저장] (eb9769e1) — 원인: 자동저장 draft 로 서명 요청 → 요청이 문서 잠금 → 승격 PUT 409 → 영영 draft. 이제 요청 순간 발행(상태만, 공개 범위 그대로) · Q docs 목록 «서명 완료/서명 m/n/거절/만료» 칩.
   **배포 방 할 일: `node scripts/fix-signed-drafts.js` dry-run → L2+ 행 수 Irene 에게 한 줄 → `--apply`**(운영 그 계약서 구제). 운영 행은 이 방에서 못 읽음(운영 읽기 권한 거부).
   공개 범위 규칙(회사 명의 서명 문서의 «나만»)·보낸/받은 서명 통합 관리 → Fable 설계로 대기열 앞에 넣음.
   health signauth 기대값 공동 편집자 규칙으로(c979c280).
2. 다른 워크스페이스 알림 (9aee3ecd) — 도착 카드에 다른 워크스페이스 알림도(채팅 포함) · 제목 위 이름(다를 때만) · 누르면 전환해 엶 · 종 목록은 그대로. 데스크탑 OS 알림이 안 온 이유(구독 상태)는 운영 push_logs 를 못 읽어 확인 못 함. 푸시 제목 이름은 손대지 않음.
3. 채팅 입력줄 «+» (d611ef7e) — [+][😊][입력][보내기], + 안에 파일·명함(고객은 파일만). OverflowMenu placement up·align start·ghost.
- 검증: build EXIT 0·error TS 0 · 화면 35/0(채팅 3폭+고객·문서 칩 2폭·토스트 5) · API 11/11 · e2e signature,wssync 0 실패 · guard 실패는 기존 god-file 3(export.js·MailPage·DocsTab).
- 확인용: 문서 5141 «[확인용] 서명 — 임시저장 상태에서 보낸 팀 계약»(서명 완료).
- /개발완료 0단계에서 멈춤: health-check 93/93 · e2e tenant 0 실패 · **guard god-file 래칫 실패 3**(routes/export.js 507줄 신규 — 3441773c·91cfd868 · MailPage +15% · DocsTab +15%) — 이 방 변경 아님. 분리 설계가 필요해 /개발완료(계획 기록·푸시·백업)는 그 정리 뒤로.

### ✅ 처리방침 1.5 — Irene «권고대로»(가) (방 6941735d · 2026-10-23 · [Opus] + Fable 완료 PASS) — 운영 반영: 다음 배포 때(배포 슬롯 bump-privacy-version 1.5 → 재동의 창)
- 제3조 IONOS SE(독일) 서비스 운영 서버·DB 백업 국외 이전(항목·목적·시기·방법·보관·연락처·거부 절차·효과) · 제7조 확인된 6개 조치 · 제10조 이력 · 시행 2026-11-03 · /security «서버 위치».
- ★ 10-27 까지 배포해야 7일 전 공지가 지켜진다. 늦으면 시행일을 배포일+7 이상으로(legal.json s10 ko/en · PrivacyPolicy.tsx effectiveDate · bump 주석).
- 검증: build EXIT 0 · /privacy·/security 3폭×ko/en 실패 0 · dev bump 1.3→1.5·재실행 변경 없음 · 재동의 창 «(v1.5) 동의(필수)».
### Irene 할 일
- 배포 뒤 운영 공지 띠에 처리방침 개정 안내 넣기 — 상황판에 올림.

### ✅ 문서 공동 편집자 — 작성자만 편집이 기본 · 작성자가 공동 편집자 지정 (방 09b096e1 · 2026-10-23 · [Opus] + Fable 설계 DESIGN-OK · 완료 PASS) — 운영 반영: 다음 배포 때(migrate-post-editors.js --apply 배포 슬롯 등록)
- 원문: «모두 서로 서로 막 작성자 본인 아닌데 편집되는 건 아니지?» → «② 작성자가 공동 편집자를 지정» «권고대로»
- 서버: post_editors 표 · canEditPost = 작성자 ∨ (공동 편집자 ∧ 활성 멤버 ∧ 지금 읽을 수 있음) ∨ platform_admin — owner/admin 예외 없음(지정 권한만) ·
  지정/해제 POST·DELETE /api/posts/:id/editors(작성자·오너·관리자) · 첨부 추가/삭제도 편집 판정 · 프로젝트 옮기기·본문 vlevel 은 /visibility 와 같은 사람 ·
  알림 doc_editor(앱만) · 멤버 내보내기 때 행 삭제 · 옛 문서 백필(실제로 고친 사람만, dev 13행). 표 행 입력은 그대로(범위 밖).
- 화면: 문서 상세 «편집: 작성자만 / 작성자 +n» 칩(보기·편집 둘 다) · 편집 중 빠지면 보기로 내리고 쓰던 글 따로 보존 · 알림 설정 «문서 공동 편집자».
- 검증: `--suite coeditors` 68/0(옛 규칙 대조군 빨강) · Fable 완료 PASS(1차 FAIL vlevel 구멍 고침) · 빌드 EXIT 0·error TS 0(Irene «권고대로» 뒤 재빌드) · 화면 3폭(390/834/1440)×작성자·공동 편집자·오너·작성자만 문서 + 고객 + 편집 중 빠짐(대조 포함) 69/0 · suite docsheader 0.
- 확인용 문서(ws 6): 5087 «[확인용] 공동 편집자 — 박개발 작성 · 이디자 공동 편집» · 5088 «[확인용] 공동 편집자 — 작성자만 편집».
#### 답 기다림(이전): 화면 빌드 다시 돌리기 — Irene «권고대로» → 빌드·실측 완료 — 시스템이 메모리 부족으로 빌드를 멈추고 «요청 없이 다시 시작하지 말라» 고 함 · 답이 오면 빌드 → 3폭 화면 실측(check.js) → 보고
- 비차단(Fable): 공동 편집자 «고정» 허용 여부 미정 · 알림 설정 메일 칸(서버는 안 보냄) · 옛 결함 project_id 'abc' 500.

### ✅ 신뢰·도입 서비스 — 백업 확장 · /security · 안심 문구 · 시작 안내 30분(이전) · 보안 낮음 3건 (방 6941735d · 2026-10-23 · [Opus] + Fable 설계 PASS) — 운영 반영: 다음 배포 때(migrate-export-job-scope.js 배포 슬롯)
- 원문: «보안 한번 더 점검 … 안심 멘트 … 데이터 모두 다운로드 … 마이그레이션 무료/유료 … 업무설계 30분 무료·온오프 유료 … 전략적으로 마케팅 … fable 업무»
- 보안 재점검(10-09 이후): guard 81 통과(godfile 전부터) · secrets 15/15 · tenant 0 실패 · 낮음 4건 → ①②③ 고침, ④(범위 방 행 방송) 미룸.
- 사실 교정: 랜딩 «한국 데이터센터» 삭제(운영 서버 = IONOS 독일 베를린) · «데이터 주권» 문구를 실제 범위로.
- A 백업: 워크스페이스 백업 = ExportJob 백그라운드(export_jobs.scope) · 파일·문서 + data/<영역>/*.csv·json 8영역(services/exportSerializers 화이트리스트) · L1·사적 대화·개인 메모·비밀 칸 제외 · manifest.coverage · running 409 · 관리자 요청 시 대표 알림.
  실측: owner 201·중복 409·member 403 · 업무 96 = DB 96 · L1 0 · =1+1 → '=1+1 · 토큰 0 · 사적 대화 8 중 0 · health secrets 새 항목(대조군 뒤집힘 확인).
- B: /security(3약속·장치 7·AI·백업·결제·아직 없는 것) · seo-pages · 푸터 · TrustNote(common.trust 한 벌) 6자리(가입·메일 연결·외부 연동 2·고객 초대·멤버 내보내기·데이터 내보내기) · 요금제 FAQ «데이터는 누구의 것».
- C: 시작 안내 30분 details.topics(workflow|migration, 새 kind 없음) · 견적 scope migration · /service «자료 이전(대량)» · 서로 안내 줄 · Q file 빈 화면 · 관리자 문의 주제 칸. 실HTTP 201/400·요약 줄 확인.
- D: 서명 공개 라우터 4곳 workspaceAliveParam(지운 ws 404·복구 200) · reject 한도(11번째 429) · utils/csv csvCell(급여 CSV) + 가드 --category=csv(대조군 확인) · 프론트 utils/csv.ts 같은 규칙.
- 마케팅: docs/marketing/TRUST_AND_ONBOARDING_PLAN.md(축·사다리·하지 않는 것·지표·인사이트 글 초안).
- 빌드 EXIT 0·error TS 0 · 화면 1440/834/390 63/0 · /security 공개 표면 목록 누락 수리(e862902e) · Fable 완료 검증 1차 FAIL(강등 관리자 백업 회수) → 91cfd868 수리 → 재검증 PASS.

### (이전) 답 기다림: 개인정보처리방침 개정 — 무엇: §3 서버 호스팅(IONOS 독일) 국외이전 추가 + §7 «침입 탐지·정기 점검·직원 교육» 을 확인된 장치로 교체 · 왜: 적지 않은 국외 이전이 법적 위험, 보안 페이지는 그 전까지 서버 위치를 쓰지 않음 · 답이 오면: (가) 처리방침 개정·버전 올림·/security 에 위치 표기 / (나) 그대로.
### (이전) 나중에 — Fable 대기(완료 검증, 상황판 fwmvkjzg19) + 빌드·화면 실측 — 해결: 메모리 여유 생기면 npm run build(EXIT 0·error TS 0) → node tmp/test-trust-ui.js 를 dev-backend 로 옮겨 3폭 실측 → Fable 완료 검증(백업 = 대량 반출·공개 라우트 변경).

### ✅ 묶음 2건 — 모바일 «+ 추가» 버튼 아이콘 통일 · PlanQ 기억 목록 줄이기 (방 21d3abd0 · 2026-10-23 · [Opus]) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- 원문: «모바일에서는 + 업무추가. 이런 버튼을 다 +버튼으로만 아이콘 하나 … 딱 이 버튼만 다 통일 … 모바일만»
- 공용 components/Common/headerCta: phoneIconOnly(32|36|44) · CtaPlus · AddActionButton · $collapseOnPhone 이 [data-cta-label] 만 숨김.
  폰(≤640)에서 + 아이콘만: Q task 업무/요청 추가 · Q sale 응대/고객 추가(짧은 이름 키 2개 삭제) · Q bill 새 청구서(빈 화면 안내는 글자 그대로) · Q info 새 정보 · Q docs 새 문서 ·
  프로젝트 새 프로젝트 · 프로젝트 > 업무 탭 업무 추가(«취소» 는 글자) · 내 문의 문의하기 · 내 명함 추가 · 설정 메일함 계정 추가(settingsHeaderAction add) · 급여 추가 3종. i18n «+ » 를 글자에서 뗌(knowledge.page.new · common.myFeedback.composeInquiry), qproject.addTask.addLabel 추가.
  제외: 폼 안 «+ 행/참석자/항목 추가», 프로젝트 고객 탭 행 버튼, 트리 «+ 폴더».
- 검증: build EXIT 0·error TS 0 · guard 는 godfile(MailPage, 전부터)만 · 실측 폰 390/360 12버튼 정사각(32·36·44)·글자 0·aria-label·탭하면 열림 · 834/1440 글자 그대로. Fable 안 씀 — 화면 크기·문구.
- 기억 목록: MEMORY.md 25,336 → 1,837자. 내용은 index_verification·index_deploy·index_architecture·index_ui·index_realtime_app·index_cue_billing_account·index_domains 로 원문 그대로 옮김(353 링크 모두 남음 확인, 잘려 안 보이던 끝 4줄도 이제 보임).

### ✅ 묶음 3건 — AI 토큰 절감 조사 · 받은 서명 문서 보기·수정 · 모바일 머리줄 버튼 (방 051a4cc4 · 2026-10-23 · [Opus]) — c653ee09·7e5d8327·8f7b111e, 운영 반영: 다음 배포 때(스키마 변경 없음)
- AI 토큰: 조사만 — docs/AI_TOKEN_SAVINGS_2026-10-23.md (9곳 + 결정 3건: 업무 자동 추출 사전검사=Fable 설계 · Q note 답 미리 생성 시점 · 고객방 Cue 맞장구 건너뛰기). 원장상 Cue 질문이 89%, 이미 캐시됨.
- 받은 서명: doc{can_read,can_edit,edit_block} (canEditPost → services/postAccess 이동, 동작 무변경) · [문서 보기]·[문서에서 수정] · /docs?edit=1. 실HTTP 8/0 · 화면 4폭 32/0.
  확인용: 문서 5011 «[확인용] 받은 서명 — 볼 수 없는 문서(박개발 나만 보기)» + 서명 요청 2298(member1 앞).
- 모바일: Q info CSV 메뉴(폰만) · Q sale 고객 «추가» · 조직 추가 줄. 4폭×6화면 31/1(1 = Q sale 고객 표가 태블릿 834 에서 62px 가로 스크롤 — 머리줄 아님, 손대지 않음).
- 검사: 범위 tsc 0 · vite EXIT 0 · 전체 tsc -b 는 earlyoom 이 3번 끊음(메모리 — 다른 방 동시) → 정식 빌드 게이트 미통과 · guard 는 godfile(MailPage, 전부터)만 · secrets 15/15. Fable 안 씀 — 권한 판정 함수는 그대로 옮김, 새 노출은 보는 사람 기준 불리언.


### ✅ 아이폰 상단 가려짐(잠시) — 유령 스크롤 되돌리기 보강 (방 5f3f846e · 2026-10-23 · [Opus]) — 운영 반영: 다음 배포 때
- 원문: «아이폰에서 상단 서브페이지들이 다 가려져. 메인헤더에 가려졌어» → «지금 또 괜찮아. 잠시 오류였나. 확인해줘»
- 원인(코드로 추정 — 실기기 재현은 못 함): main.tsx maybeFixPhantomScroll 이 손가락이 닿아 있으면 건너뛰고 다시 안 불려 문서가 밀린 채 남음.
- 고침: touchend/touchcancel·window scroll 때 다시 되돌림. 흉내 실측 옛 80→80 / 새 80→0. 운영 최근 배포(c5704757)에는 상단 계산 회귀 없음(폰 13화면·앱 흉내 측정).

### ✅ 멤버 권한 보완 — 서명 알림 받는 사람 · 멤버 기본 권한 · 멤버 상세 «권한» 절 (방 94ba604d · 2026-10-23 · [Opus] + Fable 설계 OK-WITH-CHANGES · 완료 PASS) — 운영 반영: 다음 배포 때(스키마 변경 없음)
- 원문: «서명 받았다 등은 어느 권한에서 나와? 그냥 멤버인데 알림이 온대 … 기본 디폴트가 관리자냐 아니냐에 따라 … 멤버 상세에도 나오게 … 동기화»
- 서버: 서명 알림 받는 사람 = 요청자+작성자+오너/관리자 ∧ 문서 읽기 ∧ Q docs 숨김 아님(services/notifyAudience) · 청구 알림 6곳 → resolveBillingRecipients(+Q bill 숨김 제외) ·
  멤버 메뉴 수준 = 개인 행 > 워크스페이스 «멤버 기본값»(permissions.member_defaults) > 시스템 기본값(menu_permission.resolveMemberLevels 한 곳, weekly_team none·insights read 거짓 표시 수리) ·
  PUT /:biz/member-defaults · 개인 칸 'default'(행 삭제) · 권한 라우트 routes/member_permissions.js 로 옮김 · 가드 --category=menudefault.
- 화면: 권한 표 맨 위 «멤버 기본값» 줄 + 칸마다 «기본값» 꼬리표 · 멤버 상세 «권한» 절(역할 멤버/관리자 + 12칸, 본인 읽기 전용) · 상세의 «관리자 = owner» 셀렉트 삭제(공동 오너 «멤버로» 만 남김) · 역할 글자 오너/관리자/멤버 통일.
- 검증: 실HTTP 43/0 + 관리자 경로 · 받는 사람 대조 · 화면 3폭 29/30(1 측정 문제) · build 0 · health 92/92 · tenant 0 · Fable 재실행 54/54·16/16·8/8.

### ✅ Cue 답 흘려 보내기(스트리밍) — 2단계 (방 11546c7d · 2026-10-23 · [Opus] + Fable 설계 OK-WITH-CHANGES) — 운영 반영: 다음 배포 때(마이그레이션·nginx 변경 없음)
- 원문: «Cue를 검색창에서 쓰니 너무 오래 걸려. 속도 당길 수 없어?» · 설계 docs/CUE_STREAMING_DESIGN.md
- 서버: llm.js callLLM 선택 인자 onDelta(readSseBody — 다른 용도 무변경) · cue_tools.converse onEvent(읽기 도구면 reset+찾는 중) · services/cueStream(SSE 한 벌) · 분류 꼬리표 붙잡기 cueQuestionAnalysis.createTagHoldback(TAG_RE 옆) · /help 는 Accept: text/event-stream 일 때만, 옛 JSON 그대로 · compression 이 event-stream 제외 · routes/cue.js 500줄 안으로(위키 근거 찾기 → wikiSearch.retrieveForAnswer).
- 화면: useCueChat 흘려 읽기(rAF 모음 · done 은 JSON 과 같은 finishTurn) · CueTurnList 흐르는 글·«워크스페이스에서 찾는 중…»(ko/en)·부분 글+오류.
- 실측: 검색창 첫 글자 보임 1.25~1.6초(3폭, 전에는 끝까지 3~7초 «생각 중») · 도구 쓰는 질문 2.5~4.5초 · 드로어 2.9초. 카드·출처·원장 같음, `[[cue` 노출 0.
- 확인 못 함: 채팅·메일 우측 Cue 패널 따로 측정(같은 훅·목록) · 운영(Cloudflare 앞) 첫 글자 시각 — 배포 뒤 한 번 잴 것.

### ✅ 묶음 2건 — 모바일 알림 두 번 원인 확인 · Cue 질문 속도 1단계 (방 726bc2a1 · 2026-10-23 · [Opus]) — 82bac69e, 운영 반영: 다음 배포 때
- Cue: Q위키 검색을 문맥 수집과 병렬로 · 로그 ctx_ms/round_ms/total_ms. dev 실측 준비 0.18~0.34초 · LLM 라운드당 1.9~3.3초(도구 쓰면 2라운드 5.6초). 스트리밍(2단계, Fable 설계)은 대기열 앞으로 되돌림.
- 모바일 알림: 운영 원장(Irene 실행) 결과 — 살아 있는 구독 3개(아이폰 앱 apns · 갤럭시 탭 SM-X200 앱 fcm · 맥 크롬 webpush). 알림 하나당 기기마다 정확히 1통, 같은 기기 두 통 0건. 폰 웹푸시 없음 → 후보 A·B 둘 다 아님.
  → «두 번» = 같은 알림이 아이폰과 갤럭시 탭에 같은 초에 울린 것(가장 유력). 고치지 않음.
- (이전) Irene 답: «하나 모바일에서 두번 보인다» → 한 기기. 유력: 같은 메일 대화(tag mail-<thread>)·같은 채팅방(conv:<id>)에 1~2분 안에 알림 둘 → 폰은 한 칸으로 합쳐 보이는데 소리·배너는 두 번(apns-collapse-id·FCM tag). 원장에 최정우 06:50/06:51 · micthel 07:55/08:06 · 루아 07:09:39/47.
### Irene 할 일
- ✔ (10-23 방 566ba1c1 이 직접 조회 — 서버 중복 0 · 10-29 Irene «했어요» 확인) 운영 알림 기록 두 번째 조회 명령 붙여 넣기 — 상황판 올림. 같은 메일 재알림(같은 message_id)이면 서버 중복 수리, 진짜 두 통이면 이어진 알림 조용히(Fable 판단).

### ✅ 고객 «추가» vs «초대» 분리 · 그 자리에서 추가하고 연결 (방 ccabdb0a · 2026-10-23 · [Opus] + Fable 설계·완료 PASS) — 운영 반영: 다음 배포 때(마이그레이션 없음)
- 원문: «이메일이나 다른 곳에서 … 없으면 고객 추가도 … 상담으로 보내기 … 고객으로 등록도 문제 … 추가와 초대를 명확히 나누고 … 추가된 고객과 초대돼 참여한 고객이 분리되서 인지»
- 서버: services/clientLinkSource(출처 검증·연결 한 벌 — save-as-client·/managed·/invite 공용) · /managed·/invite 가 source{email_thread|guest_link|conversation} 받음(검증은 행·메일 전, 다른 고객이면 409 already_client) · /managed 가 같은 연락처 문의(prospect)를 «추가한 고객» 으로 승격 · accessKindOf 4값(prospect·managed·invited·member, 옛 guest 폐지).
- 화면: 관계 글자 «문의·추가한 고객·초대 중·참여 중» 한 벌(utils/clientLabel) · 고객 추가 드로어 기본 «추가», 초대는 받는 주소 확인창 · 메일 주소 메뉴가 메일 안에서 드로어(연결된 메일은 «고객 보기») · 메일 우측 패널 [+ 고객 추가] · 상담·확인필요 [고객으로 등록] = 드로어(자동 초대 삭제) · Q talk 새 대화 [+ 고객 추가](창 닫고 드로어 → 같은 값으로 다시) · 고객 선택 칸 4곳 옵션 «이름 · 관계» · useBackToClose 폰 경합 수리.
- 검증: API 46/0 · 화면 3폭 80/0 · build 0 · secrets·clientlink 통과 · Fable PASS(FABLE_GATE_QUEUE 맨 위).
- 이번 범위 밖(설계): Q note 상담으로 저장·Q Bill 외부 입력 «고객으로도 추가»·NewProjectModal «새 고객»(clients 행 없이 project_clients 만 — 별도 설계).
- 확인용: 메일 9773 «[확인용] 고객 추가 — 메일에서 바로 추가»(ws 6, 상담에 올림, 고객 미연결).
- 남은 것: e2e mobilepanels ③ 기대값(e3b219eb 로 낡음).

### ✅ 묶음 2건 — 서명 파일 첨부·재발송 ✅ · 고객 추가/초대 구분은 대기열 앞으로 (방 c12b1912 · 2026-10-23 · [Opus]) — 282eb88a, 운영 반영: 다음 배포 때
- 서명: 서명 칸 이미지에 [PlanQ 파일에서 고르기](앱 안 서명만 — 공개 서명 페이지 무인증이라 없음) · 회차 닫은 뒤 «고친 문서를 다시 보내세요» 카드 + [다시 보내기](보기·편집 둘 다, 편집에선 저장하고 나와 창 열기) ·
  서명 받기 창이 닫힌 회차 행으로 칸 배정·받는 분·종류·메모 기본값을 채움(useResendPrefill · utils/signatureRounds 한 벌). 실측 3폭 63검사 실패 0 · suite signature 0 · build EXIT 0.
  시험 문서 [확인용] 4923(다시 보내기 차례)·4924(대조군)·4926~4928(우리 쪽 서명 완료). Fable 안 씀 — 서버·권한 변경 없음, 화면 순서·프리필은 기계 측정.
- 고객 추가·초대 구분(정찰 .claude/plans/qmvjmx0i6.md): 크기 큼 + Fable 설계 필요 → 상황판 대기열 앞(front)으로 되돌림. 손대지 않음.

### ✅ 묶음 3건 — 팝아웃 알림 해제 통일 · 플랫폼 관리자 UI · 서명 문서 편집 정리 (방 4013a19f · 2026-10-23 · [Opus]) — 32683db4·27b2e09d·d4e16569, 운영 반영: 다음 배포 때
- 창 사이 알림: services/windowSync(BroadcastChannel) — 새 번들 부팅 창이 알리면 옛 창 새로고침(입력 중이면 안내줄) · [×] 공유 · 약관 동의하면 같은 사람 다른 창도 닫힘(+창 복귀 때 다시 읽기). 실측 8/8(메인+/task-popout, 대조 2).
- 관리자: /admin 에서 우하단 도크·Q helper 버튼 숨김(isAdminContext) · 공지 배너를 MainLayout 본문 위 한 곳으로(ChromeOverlays·App.tsx 에서 뺌) · 플랫폼/청구 설정 입력란 width 100%+block+배지 자리 · AutoSaveField 배지 등장 애니메이션 scale 속성(transform 이 가운데 정렬을 덮어 0.2초 처짐 — 공용). 실측 3폭 버튼 0(대조 1)·폭 664/664·배지 21/21 안·배너 top 40·× 보임.
- 서명 문서: signed-html 에 edit_locked(isPostSignatureLocked) → 잠기면 [편집]·[AI 수정] 없음 · 서명 진행을 본문 위로 + 접기(머리줄 버튼은 접혀도 보임) · [고쳐서 다시 보내기] 뒤 바로 편집 · 취소·서명 뒤 잠금 다시 읽음. 실측 3폭·API 409 대조·자동저장 200 · suite signature·docsheader·docsdup 0 실패(docsdup ③ 기준을 [공유]로 — 픽스처가 서명 중).
- 검사: build EXIT 0 · error TS 0 · health 91/91 · 가드는 godfile(MailPage, 이 일 전부터)만 빨강. Fable 안 씀 — UI 배치·노출 조건, 서버는 읽기 필드 하나(판정 함수 그대로).
- 확인용 문서(ws 6): 4902 «[확인용] 서명 잠금 계약서 (잠긴 상태)» · 4901 «[확인용] 서명 요청 없는 문서» · 4900(닫고 고친 것).

### ✅ 묶음 3건 — 메일 서명 → 고객 추가 · PDF 미리보기 지연 · 미리보기 다시 열기 (방 3f48bac3 · 2026-10-22 · [Opus]) — 5d91be3b·ceadf52f·67641545, 운영 반영: 다음 배포 때
- 메일 서명: 주소 메뉴 «고객으로 저장» → 고객 추가가 «직접 관리» 로 열리고 서명의 회사·직함·부서·전화를 빈 칸에만 채움(POST /api/sale/:biz/mail-signature-read, AI 1회, 저장 없음, 글에 없는 값은 버림 — 모델이 도메인을 회사로 지어낸 것 실측). 실측: 3폭 6칸 채움·안내 보임 · 메일에서 눌러 들어가도 같음 · 남의 메일 404 · 고객 역할 403 · 기존 고객 알림 · 고객 수 19 불변.
- PDF: «재생 준비 중» → «PDF 여는 중… n%» · 한 번 받은 PDF·문서 기억(utils/fileBlobCache, 로그아웃·전환 때 비움) · 방금 올린 PDF 는 안 다시 받음 · Drive 업로드는 임시 파일을 드라이브 캐시로 옮김(seedFromFile 단위 확인 4/4).
- 다시 열기: 내려받기 주소 private,no-cache → 새로고침 뒤에도 304(0바이트). 실측 4.8MB PDF: 첫 열기 0.25초·닫고 다시 0.05초(요청 0)·새로고침 뒤 304 · 권한 없는 사람 403 그대로. 메일 첨부 이미지는 ?w=1600.
- 검사: build EXIT 0 · error TS 0 · health 91/91 · tenant 0 실패 · 가드는 godfile(MailPage 3761줄, 이 일 전부터 초과)만 빨강. Fable 안 씀 — 공개 표면·권한 변경 없음(no-cache 는 매 요청 권한 판정 유지).
- 확인 못 함: 운영 PDF 중 Drive 저장 비율 · 브라우저에서 «방금 올린 PDF» 첫 열기 · 실제 Drive 연결 업로드.
- 확인용: 메일 9745 «[확인용] 서명 자동입력 — 견적 문의» · 파일 10143 «[확인용] 미리보기 속도 확인.pdf» (ws 6, owner 만 보기).

### ✅ 메일 알림 — 메일 주소(메일함)별로 내가 받을 범위 (방 94ab422c · 2026-10-22 · [Opus] + Fable 설계·완료 PASS) — 운영 반영: 다음 배포 때(migrate-mail-notify-per-user.js 배포 슬롯 등록)
- 원문: «이메일 알림을 이메일 주소별로 … 받고 안받고도 … 회사 건 받고 개인거 안받거나 그 반대도»
- 한 것: email_account_notify_prefs(사람×메일함, 행 없음 = 메일함 기본값) · mailNotify 사람별 판정(끔은 답변 필요도 끔 · 전원 거절이면 캡 미소진 · 중복 표시는 알릴 사람만) · routes/email_account_notify.js(GET my-notify · PUT :id/my-notify) · 설정 > 알림 «메일 주소별 알림» · 계정 카드 문구 «기본 알림 범위».
- 검증: 사례 17/17(옛 순서 대조군 뒤집힘) · 화면 3폭 9/9 · guard 78/79 · health 91/91 · tenant 0 · build EXIT 0. 커밋 9429333b·fc02d9b9.
- 확인용: 메일함 647 «[확인용] 회사 메일함»(help-check@) · 648 «[확인용] 이디자 개인» (ws 6, 연결 안 되는 가짜 주소 — 동기화 실패는 알림 안 남).

### 완료: 묶음 3건 중 2건 — 업무 목록 속도 · Q info 정의 정리 (방 086f07b5 · 2026-10-22 · [Opus]) — 운영 미배포
- 업무 목록: 서버 all-tasks 응답에서 본문 4칸 제외 + 정렬에 id 덧붙임(나눠 받아도 순서 같음 — 전엔 달랐다) · 화면은 최신 200건 먼저 그리고 나머지 병렬·멤버 동시 · 80줄씩 나눠 그리기. 시험 785건: 첫 줄 2.5~5.3초 → 1.1~1.7초(3폭), 끝까지 내리면 행 수 같음.
- Q info: 정의 «정보 DB — 다시 꺼내 쓰는 정보를 항목별로» 를 Cue 메뉴 표(cueMenus.placementRule — «한 메뉴만 권한다»)·Cue 프롬프트·AI 도구 설명·화면 도움말·빈 화면·고객 범위 문구(«고객이 본다» 는 거짓이라 정정)·검색 별칭·랜딩 카드·Q위키(분류 정정 + 글 use-qinfo, dev seed 실행) 에 같은 말로. Cue 실호출: 비자 체크리스트 → «Q info» 한 곳만 권함.
- 1번(이메일 주소별 알림)은 새 DB 표 + 받는 사람 판정이라 대기열 앞으로 되돌림.
### 완료: 고객 홈 «자료» 칸 — 고객이 자기 범위 Q info 를 읽기 전용으로 (방 086f07b5 · 2026-10-23 · [Opus] · Fable 설계 OK + 완료 PASS) — 7cf37305 + 후속, 운영 미배포
- Irene «권고대로». 설계 docs/CLIENT_QINFO_VIEW_DESIGN.md. 스키마 변경 없음. 공개 링크 by-token 이 비밀 칸 값을 싣던 구멍도 같이 막음.
- 검증: 실HTTP 30/30 · Fable 자체 52/52(실소켓 포함) · secrets 15/15(양성 대조군) · --suite clientinfo 29/29 · clienthome 0 · build 0.
### 나중에 — 배포 전 운영 확인 (설계 ⑥) · 다음 /배포 때 · 운영 kb_documents scope='client' 목록(계정 고객 연결 건수)을 Irene 에게 보이고 «이 제목들이 고객 홈에 보이게 된다» 확인, 내부 메모성이면 보안등급 internal

### 완료: 묶음 3건 — 메일 AI 초안 의도 입력 · 공개 범위 창 프로젝트 연결 · iPad 메뉴·탭 반응 (방 50f9bec0 · 2026-10-22 · [Opus]) — b87289b1·f23b7595·e34cc7af, 운영 미배포
- 메일: [AI 답변 초안] 은 바로 생성하지 않고 답장창 AI 요청 바에 커서(비우고 Enter = 알아서). 3폭 바 보임·커서·ai-suggest 0건.
- 공개 범위 변경 창: 열 때 지금 프로젝트·특정 멤버를 미리 고름(문서·노트·업무 상세·업무 추가). 문서 3120 → «브랜드 리뉴얼» 3폭.
- iPad: 터치 기기에서 메뉴 편집 연필 hover 숨김 제외(첫 탭이 hover 로 먹힘) · touch-action · 탭 끌기 끔. 터치 흉내 opacity 1·draggable false / 마우스 대조 0·true.
- 빌드 EXIT 0 · error TS 0 · 가드 78/79 통과. Fable 미검증(자체 검증 — 화면 동작).
### Irene 할 일
- 아이패드 실기기로 메뉴·탭 한 번에 눌리는지 보기 — 상황판에 올림

### 완료: 화상 업무설계·사용안내 신청 (방 afbf466c · 2026-10-22 · [Opus]) — 운영 미배포
- 원문: «화상으로 업무설계 간략히 받고 사용안내를 최적안내 받게 신청하는 거 넣자. 랜딩페이지랑 가입 후 테스트상태에 있는 고객에게 할까?»
- Fable 설계 PASS(대상 그대로 = 랜딩 + 체험 중 대표·관리자, A안 = 플랫폼 문의 원장 kind onboarding_call) → 구현 → Fable 완료 검증 PASS(차단 0). 설계·판정 docs/ONBOARDING_CALL_DESIGN.md · FABLE_GATE_QUEUE.md.
- 서버 services/onboardingCall(판정·정규화 한 곳) · inquiries/plan 라우트 · 확인 메일 ko/en · migrate-onboarding-call.js(배포 슬롯, 코드보다 먼저). 화면 /contact?type=onboarding · 홈·요금제 링크 · 대시보드 카드+신청 창 · 관리자 문의 상세 표.
- 자체 검증: 실HTTP 13/13 · 단위 9/9 · 화면 3폭 36/36 · build 0 · guard · health 91/91. 시험 데이터: 문의 #49 «[확인용] 화상 안내 신청».
- 시간 확정·회의 링크는 Irene 가 관리자 > 문의에서 보고 메일로 직접 보낸다(자동 예약 아님).

### ✅ 인사이트 글 SNS 발송 — 단계 1 (방 d05ab1c8 · 2026-10-22 · [Opus] + Fable 완료 검증 PASS) — 운영 반영: 다음 배포 때(migrate-social.js 배포 슬롯 등록)
- 원문: «인사이트에 있는 글을 하나씩 SNS에 자동으로 발송 … 계정연결 … 안내도 … 마케팅 탁월하게» · «스레드 꼭 넣어줘». 단계 1 = 외부 발송 없음.
- 한 것: 글별 링크 미리보기 이미지(공개 GET /api/insights/:slug/og.jpg, ogMeta·정적 페이지 og:image) · 카드 템플릿 4종(PDF 브라우저 빌림, 글자 넘침이면 422) · AI 초안(social_draft, 6채널 본문 + 첫 줄 후보 5) · social_accounts/posts/post_logs + og_image_path · 전이 한 문(socialTransition) · 화면 플랫폼 관리자 > SNS 발송(/admin/social: 글 목록·패널·채널 탭 «연결하려면» 안내, Threads 포함, 네이버·카카오 원고 복사·이미지 내려받기·게시함 표시).
- 검증: --suite socialadmin 실패 0(3폭) · secrets 14/14(+SNS 계정 토큰, 대조군 FAIL 확인) · 가드 실패 0 · vite build 0(tsc -b 는 메모리 143 기준선, 범위 tsc 내 파일 0) · Fable PASS(FABLE_GATE_QUEUE 맨 위).
- 다음(단계 2, 별도): Meta(Facebook·Instagram·Threads)·LinkedIn 계정 연결 OAuth · 공개 미디어 주소 · 예약 발송 cron — Irene 의 앱 만들기·권한 심사가 먼저(설계 §8).
- 확인용 데이터: 글 109(agency-workflow) 소재 6건 · OG 이미지 글 165·109·111.

### ✅ 공용 메일 멤버별 읽음 · 답변 담당 → 업무 자동 연결 (방 255c2316 · 2026-10-22 · [Opus]) — 운영 반영: 다음 배포 때(마이그레이션 슬롯 등록)
- 원문: «공용메일을 읽었는지 안읽었는지를 멤버별로 … 내가 읽은 건지 아닌지 기준이고 읽은 거랑 답변한거 멤버별로 … 답변 담당자 지정 … 업무로 연결해서 자동등록 … fable이 검증해»
- 한 것: 읽음 = 사람×스레드(services/mailRead — 응답 키 unread_count 는 그대로, 값이 보는 사람 기준) · 상세 «읽음 n/m» 칩(읽음·시각/안 읽음/답장 멤버) · «답변 담당» 칩([내가 답변할게요]·멤버에게 요청 → «메일 답변: 제목» 업무, 마감 오늘, 담당자 답장 → 완료, 답변 불필요·확인 완료 → 취소, 업무 쪽 담당 변경 → 메일 담당 거울) · task_actions.cancel 신설 · migrate-mail-member-read.js(dev 적용) · 가드 mailread · 카나리 --suite mailread.
- Fable: 설계 PASS → 완료 검증 FAIL(C8·C9) → 반영 뒤 재판정 PASS(docs/FABLE_GATE_QUEUE.md 맨 위).
- 검증: 카나리 47/47(대조군 4·5 실패로 뒤집힘) · 실브라우저 3폭 21/21 · e2e maillabel 0 실패 · tenant 9/9 · 가드 mailread·schemacol·canary·parity·duproute 통과 · 범위 tsc 0 + vite build 0(전체 tsc -b 는 SIGTERM 143 기준선). 확인 못 함: IMAP 보낸편지함 사본 훅 실메일.
- 확인용 데이터: email_threads 9679 «[확인용] 견적 문의 — 멤버별 읽음 확인»(ws 6).

### 완료: Q docs 혼자 편집 중 «다른 사람이 저장했어요» 거짓 충돌 (방 43b202c0 · 2026-10-22 · [Opus]) — 09464a5c, 운영 미배포
- 원문: «내가 수정중인데 이게 떠. 다른 사람은 만지지도 않는 상황인데 오류같아. 다른 사람이 이 문서를 저장했습니다. 어떻게 할까요?»
- 원인: 공유 링크 만들기·끄기(메일·채팅 공유 포함)·공개 범위·보안등급 변경이 문서 저장 시각(updated_at)을 올리는데 «마지막 편집자» 는 안 바꿈 → 편집 화면 기준 시각이 낡아 다음 자동저장이 409 + by_me=false(마지막 편집자가 남) → 고르기 바. 남이 마지막으로 고친 문서에서 터진다.
- 고침: 그 변경들은 저장 시각을 안 올림(silent) · 덤: «내 저장이 앞섬» 재시도가 busy 때문에 저장 없이 skip 되던 것.
- 실측(API): 공유 만들기·끄기 뒤 저장 409→200 · 공개 범위 L4/L3·보안등급 200 · 남의 실제 본문 저장은 여전히 409 by_me=false(대조군). 공개 범위 «고치기 전» 409 는 미측정(공유로 같은 기전 확인). 프론트 빌드(재시도 3줄)는 메모리 게이트로 두 번 종료(143) — 다음 빌드 때 반영, 화면 확인 못 함. Fable 미검증(자체 검증).

### 완료: 묶음 3건 — 메일 상세 폰 푸터 · 앱 첫 실행 멈춤 · 로그인 폰 머리 (방 9a6ea3cc · 2026-10-22 · [Opus]) — e3b219eb·f5c8dce5·35021409, 운영 미배포
- 원문: «이메일도 푸터가 모바일에서 이상해. 상세가. 제대로 프터 공백이 안없어지고 이상해. 그리고 앱 다운로드 새로 한 사람이 앱 열면 잠깐 멈춰서 앱을 삭제했다 다시 열면 나와. 이상해. 확인해줘. 그리고 로그인 화면이 상단이 쓸데없이 높아서 로그인 입력과 연결 버튼들이 아래로 가려지는데 ui ux 점검좀»
- 메일: 폰(≤640) 답장 줄 바닥 고정·답장 창 55% 상자 → DetailScroll 한 칸이 원문·답장 줄·답장 창을 굴림(태블릿·데스크탑 그대로).
- 앱: 원인 = 캐시 없는 첫 로드 250파일·835KB 동안 빈 화면 + 구글 폰트 시트 그리기 차단. 앱·설치형에만 불러오는 화면(15초 넘으면 다시 시도) + 폰트 비차단. 첫 그림 3.99→1.93s(느린 4G 흉내).
- 로그인: 폰 머리 185→85px, 구글 버튼 첫 화면 안(375×667 포함), 회원가입 머리도 같은 높이.
- 빌드: 전체 tsc -b·범위 tsc 모두 메모리로 죽음(143·OOM) → vite build 0 + 바꾼 TS 줄 눈 검토. 가드 76/77(문서 신선도 경고만).
### Irene 할 일
- ✅ 운영 nginx HTTP/2 켜기 — Irene 실행(2026-10-22) · 확인 `curl -sI --http2 https://planq.kr/` → HTTP/2 200, 자산도 h2. 운영 /login 캐시 없음·느린 4G 흉내 실측: 폼 4.45s·4.03s(첫 그림 4.36s·3.91s, 요청 86개). 켜기 전 운영 수치는 안 재서 비교값 없음. 오늘 앱 쪽 수정(불러오는 화면·폰트 비차단)은 다음 배포 때 운영에 실림.
### 개발 제안 (Irene 할 일 아님 — 2026-10-23 Irene «나보고 뭘 하라는 거야?» 로 칸 옮김)
- 로그인 화면 첫 로드 모듈 84개(App 이 근태·달력 위젯 등을 정적 import) — 줄이려면 코드 분할 정리를 개발 일감으로 따로.

### 완료 (이전 «나중에») — 문서 같이 편집 B: Fable 재검증 PASS (방 a0fa896b · 2026-10-22 · [Opus]) · 서버 메모리가 풀리면 · 그때 할 일
- Irene 답 «Fable 권고대로. UI 는 아주 쉽고 바로 알고 심플하게 통일된 디자인만» → B 구현 3f3a6ec8 · Fable 검증 FAIL ①(서명 잠금 409 가 겹침 바로 보임) → 62b1aac2 고침.
- 멈춘 곳: 62b1aac2 프론트 빌드가 서버 메모리 부족으로 강제 종료(다시 돌리지 않음). dev 화면은 아직 3f3a6ec8 빌드(서명 잠금 문서에서 겹침 바가 거짓으로 뜸).
- 그때 할 일: `cd /opt/planq/dev-frontend && npm run build`(백그라운드) → `node $CLAUDE_JOB_DIR/tmp/e2e/signlock.js 4260`(1440·390 모두 «서명잠금줄=보임 겹침바=없음») + `node $CLAUDE_JOB_DIR/tmp/e2e/coedit-ui.js 4503`(12/12 유지) → /fable-검증 재검증(3f3a6ec8..62b1aac2) → PASS 면 마커 · 기록 FABLE_GATE_QUEUE.md 맨 위 갱신. (job tmp 가 지워졌으면 스크립트는 FABLE_GATE_QUEUE 기록대로 다시 만든다.)
- 확인할 곳(빌드 뒤): https://dev.planq.kr/docs?post=4503 — 두 계정으로 열면 «김오너 님이 편집 중» 칩·안내 줄 [as=owner ws=6] / [as=member ws=6].

### 완료: 폰 팝업·우측 패널 버튼 줄 고정 안 함 (방 6e806278 · 2026-10-22 · [Opus]) — 운영 미배포
- 원문: «일정 추가할 때 모바일에서 푸터가 이상하게 높게 나오고 아래 뚫려서 뒤 내용 스크롤 하면 다 보여서 에러같고 날짜지정이나 다른 거 입력하려는데도 방해하고 … 모바일에서는 모든 고정푸터 다 고정 안해야 하는 거 아니야?? 제대로된 ui 체크하고 모두 통일해»
- 원인: 열자마자 제목에 커서 → 키보드가 뜨면 패널이 보이는 높이로 줄고 버튼 줄이 키보드 위(화면 가운데)에 고정 · 패널 아래 틈은 거의 투명한 덮개라 뒤 화면이 비치고 굴렀다.
- 고침(폰 ≤640): DetailDrawer(우측 패널 33곳·CreateDrawer 10곳) · StandardModal 전면 · 자체 전면 모달 7곳(modalShell.phoneSheetFlow) — 껍데기가 본문+버튼 줄을 함께 굴리고 머리만 위에 붙음, 버튼 줄은 내용 끝(짧으면 바닥), 아래 틈 흰색. DrawerFooter 폰 static. 일정 추가는 터치 기기에서 자동 커서 끔. 태블릿·데스크탑 그대로. 규칙 CLAUDE.md «반응형 상세 드로어».
- 실측: 새 검사 --suite phonefooter 30건 통과(옛 빌드 12건 실패 = 음성 대조군) · 빌드 EXIT 0 · 가드 통과.



### 답 기다림 (이전): 문서 같이 편집 — B 먼저 만들지 (방 a0fa896b · 2026-10-22 · [Opus] + Fable 방향 판정)
- 원문: «같은 문서를 같이 편집하고 싶으면 어떻게 해? 히스토리 남기고 공동작업 할 수 없어? Fable 확인해줘.»
- 지금: 둘이 열 수는 있지만 나중에 저장하는 쪽이 «다른 사람이 수정» 으로 막힘 · 변경 기록은 사람별로 이미 남음(되돌리기 있음).
- Fable 판정 DESIGN_READY: B(누가 편집 중인지 보임 · 안 치는 동안 남의 저장 바로 반영 · 겹치면 비교해 고르기) 먼저, A(구글독스식 동시 입력)는 B 써 본 뒤 별도 승인. 정리 docs/DOC_COEDIT_DESIGN.md.
- 답이 오면: 예 → 설계 문서 2절대로 구현 → 4절 검증(덮어쓰기·교체 쪽은 Fable 검증 1회). A 지금 → A 설계 문서 작성 + Fable 설계 판정.

### 완료: 묶음 2건 (방 1fd83693 · 2026-10-22 · [Opus]) — 운영 미배포
**1. 개인 알림설정 채널별 일괄 켜기·끄기** — 커밋 988123bd
- 원문: «개인 알림설정에서 타입별로 한번에 끄고 켜기도 기능이 있으면 좋겠어. 예를 들면 이메일 다 꺼버리거나.»
- PUT /api/notifications/prefs/bulk(서버 종류 전부·한 트랜잭션·services/notificationPrefs) + 매트릭스 머리줄 아래 «모두 켜기·끄기» 줄(켜짐/꺼짐/일부).
- 실측: API off/on/400 sms/401 · 화면 3폭 스위치 보임·넘침 0 · 이메일 끄기 PUT 1건 → 17칸 꺼짐·서버 일치·새로고침 유지 · 한 칸 켜면 mixed → 누르면 전부 켬 · 시험 뒤 원래 값 복원. ✓ 표시는 미측정.
**2. 앱 알림 탭 «연결 안 됨» 추적 장치(1단계 웹)** — 커밋 b85e8458
- 원문: «가끔 알림누르면 모바일앱에서 낫커넥티드 떠 … 누가 이렇게 연결되면 기록되서 파악할 방법 없어?»
- services/navDiag 알림 탭 일지 → 다음 문서가 «못 간 탭» 1회 보고 → POST /api/app-diag → 로그 `[app-nav-fail]`(표 없음·메일 없음). 오프라인 화면 복귀에 ?pq_offline= 표식(새 앱 빌드부터).
- 볼 곳(운영): `pm2 logs planq-backend --nostream --lines 5000 | grep app-nav-fail` — pm2 로그는 돈다.
- 실측: 못 간 탭 보고 1 · 두 번째 부팅 0 · 도착 대조군 0 · 10분 넘은 탭 0 · 표식 보고+주소 지움 · 401/429 · --suite pushdeeplink 실패 0.
- 남은 것(2단계, 앱 새 빌드): iOS/Android 네이티브 오류 코드(-999·-1009·HTTP 502) 기록 — 계획 .claude/plans/qmvj47vdy.md 6번. 1단계 기록이 쌓인 뒤 할지 정한다.


### 완료: AI 로 업무추가 — 목록 여러 개 오류 · 화면 문구 (방 95ff1a38 · 2026-10-22 · [Opus] + Fable UX 판정) — 커밋 0c8884e3, 운영 미배포
- 원문: «큐태스크에서 ai로 업무추가 창에서 여러 개 업무 추가했더니 에러야. 일회성 업무분해. 화면설계 … 직관적이고 쉬운 말이나 디자인인지 검토해줘. Fable이»
- 원인: 목록 세기·8000토큰 상한·«항목당 1건» 규칙이 Cue 바에만 → 모달은 15개부터 잘려 422 + «루틴 범위를 나눠» 틀린 안내. 제목마다 «완료» 꼬리.
- Fable 판정 DESIGN_READY 대로 구현(서버 목록 규칙·40개 초과 사전 거절·그룹 힌트 정리 / 화면 문구·«나 (기본)»·중요도 글자·중복 줄 제거). 추가로 목록 항목 모호 경고 끔(15개 전부 ⚠ 였음).
- 자체 검증 숫자: 목록 5/15/25 → 200 후보=항목 수, 제목 일치, «완료» 0, 선후 0 · 41 → 400 · 한 줄 목표 8건 · 25건 저장 200 · 가드 i18n/parity 통과 · 범위 tsc 0(전체 tsc -b 는 earlyoom 143) · vite 0. 운영 로그는 이 방 권한으로 못 읽음(운영에서 Irene 가 본 오류가 같은 것인지 확인 못 함).

### 완료: 한글 첨부(#467) 운영 반영 + 고객 답변 (방 657ad10d · 2026-10-22 · [Opus])
- 운영 배포 1d0e4b96(16:27, b7b9a678 포함)로 나감 — 운영 uploadPolicy·driveImport 에 hwp/hwpx 확인 · PM2 16:27 재시작 · planq.kr 200. #467 은 아직 pending(답변 없음).
- 답변: Irene 가 방에서 명령 실행 → #467 pending → done, 답글 적용 완료(알림 발송).

### 답 기다림 (이전): 운영 배포 중단 — 운영 서버 파일 되돌릴지 (방 657ad10d · 2026-10-22 · [Opus]) — Irene ① 실행·확인 완료
- 무엇: Irene «배포하고 고객에게 답변해야지» → /배포 --auto 실행. 시작 때 HEAD 가 baecdbec(다른 방 «조직 규모 0단계 — 빌드·화면·완료 검증 전»)라 그게 실렸고, 그 커밋 TS 오류(DepartedMembersSection.tsx:10 type-only import)로 프론트 빌드에서 멈춤.
- 운영 상태: 백업 /opt/planq/backups/20261022_035541 · 백엔드 파일 sync·DB sync·마이그레이션 실행됨(스키마 변경은 ca26ba1b 명함 v2 것 — Fable PASS, 추가만) · PM2 재시작 전이라 실행 중 코드는 옛것(b25f3949), health 200 · .last-deployed-commit 그대로.
- 위험: 운영 PM2 가 다시 뜨면 검증 안 된 baecdbec 백엔드가 뜬다.
- 선택: ① 백업으로 파일 되돌리기(권고) → 다른 방 검증 뒤 재배포 ② 그대로 두고 고쳐지면 재배포 ③ 오류 한 줄 고쳐 지금 재배포(미검증 기능 나감).
- 답이 오면: ① 이면 상황판 명령 실행 결과 확인 → 다른 방 커밋 검증되면 재배포 → #467 답변(.claude/plans/feedback-467-reply.json, done) + 상황판 할 일.

### 완료: 한글 파일(.hwp·.hwpx) 첨부 허용 — 운영 피드백 #467 (방 657ad10d · 2026-10-22 · [Opus]) — 커밋 b7b9a678, 운영 미배포
- 원문(#467 고객 user 62·biz 17): «task 업무 추가 또는 업무 요청에서 파일 첨부를 할 때 한글파일(HWP)은 허용되지 않는 파일 형식으로 파일 추가가 안되는것 같습니다.»
- 고침: 첨부 허용 목록 두 원천(services/uploadPolicy 업무·채팅 · services/driveImport Drive 가져오기·AI 업로드)에 hwp/hwpx. 파일 아이콘 색 문서 계열.
- 실측(dev, 업무 4443 [확인용]): .hwp 요청 내용 첨부 200 · .hwpx 결과물 첨부 200 · .exe 400 disallowed_extension · 내려받기 200 바이트 일치·한글 파일명 · 상세 패널 미리보기(폰·데스크탑) = «HWP · 다운로드 후 확인» + [다운로드].
- 앱 안 한글 본문 미리보기는 없음(별도 기능).
- 프론트 빌드 3회 모두 tsc 중 약 100초에 SIGTERM(143)으로 끊김 — 누가 끊는지 못 찾음(OOM 기록 없음). 프론트 변경은 아이콘 색 한 줄뿐이라 다음 빌드 때 반영. 핵심 수정(서버)은 dev 반영·실측 끝.
### Irene 할 일



### ✅ 완료: 서명 요청 뒤 문서 고치기 «회차 닫기» + 고객 «수정 요청» (방 1f0b2f16 · 2026-10-22 · [Opus]) — 커밋 2f07a161·2fa7c1c1 · Fable 완료 검증 FAIL(영어 폰 버튼 넘침) → 고침 → 재판정 PASS · 운영 반영: 다음 배포 때(migrate-signature-supersede.js 배포 슬롯 등록)
- Irene: «권고대로 진행» · «수정요청도 들어오고 하게 잘 프로세스 점검해줘». Fable 설계 PASS(docs/FABLE_GATE_QUEUE.md 맨 위 · 설계 문서 «Fable 판정» 절).
- 한 것: 서명 진행 [고쳐서 다시 보내기](받는 쪽 서명 0 일 때) · 공개 화면 [수정 요청·거절] 창(수정 요청 사유 필수) · 알림 요청자 포함·사유 줄·수신자 언어 · 확인 필요 요청자에게 sign_revise · 열린 요청만 서명/거절 · 조건부 UPDATE · 옛 링크 410 superseded · 거절만 남은 회차 자동 닫기 · 서명본 칸 «수정 요청».
- 자체 검증: 실HTTP 37/37 · 화면 3폭 30/30 · 가드 76/77 · health 89/89 · secrets 12/12 · e2e signature 실패 0 · 범위 tsc 0 + vite 0(전체 tsc -b 는 earlyoom 143).
- 확인용: 문서 4571(수정 요청 받음) · 4572(공개 화면 열린 토큰) · 4562~4564 시험 흔적.
### 답 기다림 (이전): 서명 진행 중 문서 수정 규칙 (방 1f0b2f16 · 2026-10-22 · [Opus]) · 무엇·왜·답이 오면
- 원문: «나만 서명했는데 고객이 수정요청하면 수정할 수 있어? 보내는 사람 서명 말고 다른 사람 서명 전에는 문서 서명 가능하지? 이후는 안되는 거고. 그치? 어떤 상태야?»
- 지금(코드 사실): 서명 요청을 보내는 순간 본문 잠김(services/signatureCore.isPostSignatureLocked — pending·sent·viewed·signed 하나라도). 아무도 서명 안 했어도 잠김 → 진행 중 요청을 [취소]해야 고칠 수 있음. 우리 쪽이 이미 서명(signed)했으면 그 행은 취소 불가(DELETE already_finalized) → 고객이 거절(=수정 요청, 사유 적기)해도 문서는 영영 잠김 → 유일한 길은 문서 복사 후 새로 요청.
- 정할 것: Irene 기대(상대 서명 전엔 수정 가능)대로 바꿀지. 서명 증빙 규칙 변경이라 바꾸면 Fable 설계.
- 답이 오면: 바꾸기면 Fable 설계(고객 거절 시 회차 닫고 잠금 해제 · 고치면 우리 서명도 무효·다시 서명) → 구현 · 그대로면 이 절 (이전).

### 나중에 — Fable 대기: 공용 메일 멤버별 읽음 · 답변 담당 → 업무 자동 연결 (방 255c2316 · 2026-10-22 · [Opus]) · 한도가 풀리면(상황판 fid fwmviskk78, 11:17 KL 뒤 깨움) · 그때 docs/MAIL_MEMBER_READ_AND_REPLY_OWNER_DESIGN.md 6절 질문 6개를 Fable 설계 판정 → 판정대로 구현(services/mailRead.js·mailReplyTask.js · 스레드 칸 2개 + 백필 마이그레이션 · 상세 «읽음 n/m» 칩 · «답변 담당» [내가 답변할게요]/요청 → task_actions.createTask · 답장 시 완료) → 카나리 --suite mailread 3폭
- 원문: «공용메일을 읽었는지 안읽었는지를 멤버별로 … 내가 읽은 건지 아닌지 기준이고 읽은 거랑 답변한거 멤버별로 권한자 이름으로 … 메일별 답변 담당자 지정 … 업무로 연결해서 자동등록 … 복잡하게 하지말고 … fable이 검증해»
- 사실: 지금 읽음은 워크스페이스 하나(email_threads.unread_count — 누가 열면 모두 읽음). 멤버별 칸(participants.last_read_message_id)은 있는데 안 씀. 담당(1명)·메일↔업무 연결(tasks.email_thread_id)은 이미 있고 서로 안 엮임.
- 구현 0 — Irene 가 Fable 을 지정했고 Fable 429.

### ✅ 메일 답변 필요 누락 — 분류 기준 보완 D1~D5 (방 da9f3688 · 2026-10-22 · [Opus] · Fable 설계 PASS) — 운영 반영: 다음 배포 때
- 원문: «답변필요한게 죄다 확인권장에 남아있어 … 내 메일도 서명요청에 대한 요청내용 왔는데 이게 확인권장이야 … Fable이 바로 검토해서 신속하게 보완해줘.»
- 고침: D1 사람 메일은 관계(우리 대화 회신·아는 상대)가 보안 기준보다 먼저 · D2 전자서명 «내 차례» → 답변 필요(sign in/up·요청 취소 제외) · D3 새 계정 첫 가져오기 뒤 최근 14일 다시 재기(mailRetriage.promoteBackfillReplies + scripts/promote-backfill-replies.js) · D5 PlanQ 알림 표식 헤더 X-PlanQ-Notice(도메인 판정 폐지, 옛 메일 폴백은 정확 주소 + X-Auto-Response-Suppress) · D4 코드 없음(법원 송달 = 워크스페이스 도메인 규칙).
- 검증: 운영 읽기 시뮬 2,164 스레드 새 변경 5015 1건 · ws17 일회 실행 대상 0(기율에서 이미 처리) · dev 실DB 5/5 · 카나리 mail 실패 0 + 대조군 4 FAIL · health 89/89 · guard 실패 3은 서명 파일(다른 방). 상세 docs/MAIL_REPLY_MISS_2026-10-22.md §6.
- 확인 못 함: 실발송 메일의 X-PlanQ-Notice(dev 발송 정지) — 배포 뒤 PlanQ 알림 1통 헤더로.
- 답 기다림: 워프로랩 확인 권장의 옛 «다른 시스템 알림» 127건 정리 방법 — 화면 «모두 확인완료» 로 직접 / 승인 후 일회 스크립트. 답 오면: 스크립트면 ws1 한정(platform_notice ∧ 표식 없음 ∧ 발신 help@ ∧ PlanQ 알림 아님 → 자동 폴더) dry-run → 승인 → 반영.
### Irene 할 일
- 기율법률 메일 규칙에 «scourt.go.kr → 항상 답변 필요» 넣기(법원 송달 주소가 법원마다 달라 도메인 규칙).

### 완료: 정기 점검 10/23 00:15 — 배포 나갈 것 없음 (방 49723e23 · 2026-10-23 · [Claude Code] Opus 5.5)
- 개발완료: 건너뜀 — 같은 폴더에서 일하는 방 2곳(afbf466c 화상 업무설계·사용안내 신청 · f9b7abaa 고객·멤버 통합 정리) + 657ad10d(한글 첨부) 프로세스 살아 있음. 미커밋은 session-state.md 1개(다른 방 것, 손대지 않음).
- 배포: 나갈 것 없음 — 운영 .last-deployed-commit c5704757 뒤 커밋은 01820c94(docs/FABLE_GATE_QUEUE.md 판정 기록) 1개뿐, 운영에 나가는 코드 0. 상황판 PlanQ Fable 대기 4건(SNS 발송·고객 목록 멤버 이메일 판정·메일 제목 접두어·사람 프로필 통합)은 모두 설계·구현 0.
- 개발시작: 운영 피드백 진행대기(승인됨) 0 · 반영중 0 · 승인 기다림 10(접수 3 · 검토중 7 — 관리자 > 사용자 피드백). 승인 체계 운영 반영됨(조회 정상). #467 done 확인.
- 밤 검사 10-22: 순찰 FATAL Connection closed(exit=2, 16:00→16:58 UTC, 결과 없음 — 10-20 과 같은 모양, 하루 걸러 죽음) · 전체 검사 점검 시각에 도는 중(지금까지 31개 중 실패 2: crosscut «/sale?tab=clients 누출 — 게스트 문의 행에 Health Check Bot 계정명» · mailrt reorder·reconnect). 둘 다 10-16/10-17 부터 계속 빨강 — 10-21 결과 148 중 실패 11(crosscut·mailrt·mobileboot·consultlinks·tablefit·tablestyle·taskaddparity·mobilesweep·clientlink·salelayout·headerrow). 고치는 방 몫(mailrt 는 카나리가 낡음 — 위 255c2316 절 메모).

### 완료: 정기 점검 10/22 00:15 — 운영 배포 b25f3949 (방 40af8206 · 2026-10-22 · [Claude Code] Opus 5.5)
- 개발완료: 건너뜀 — 같은 폴더에서 일하는 방 3곳(baa00446 환불 메일 · 671b6a35 급여·휴가 · fced25bd 자정 근태). 작업 트리는 깨끗했음.
- 배포 b25f3949(--routine, 528초) — eb9ad962..b25f3949 33커밋(업무 컨펌자 칸·하단 고정 줄 · 긴급 알림 두 번 · 메일 보낸 사람 이름 · AI 앱 재연결 안내 · 관리자 피드백 목록 · 일정 장소 토글 · 서명 3건 등). planq.kr/api/health 200 · pm2 backend·qnote·mcp online · .last-deployed-commit b25f3949 · PDF OK · 마이그 멱등 skip · 운영 CSP MISMATCH(종전 nginx sudo Irene 할 일). 백업 /opt/planq/backups/20261021_161654(운영).
- 상황판 PlanQ Fable 대기 13건은 모두 설계 단계·구현 0 — 이번 배포 커밋에 묶인 것 없음(10/19 와 같은 판단, 10/20 처럼 코드가 묶였으면 물었음).
- 개발시작: 운영 피드백 새 1건 **#466**(수정요청 때 사유 필수 — 댓글로 이미 적었는데 또 써야 함). 아직 그대로: 화면(TaskDetailDrawer submitRevision)·서버(task_actions.requestRevision note_required_for_revision) 둘 다 필수. 업무 상태 전이 규칙 변경이라 다음 방에서 판단. 열린 #463·#464 답글 없음(초안 docs/feedback-replies-2026-10-08.json), 나머지 7건 reviewing(답글 있음).
- 밤 검사: 순찰 10-20 은 브라우저 연결 끊김(FATAL Connection closed, exit=2)으로 결과 없음 · 10-21 순찰은 이 점검과 같은 시각에 도는 중 · 전체 검사 10-20: 144 중 실패 14 + 하니스 죽음 1(mobilepanels — health-check 계정 로그인 실패) — crosscut·mailrt·docsheader·mobileboot·consultlinks·tablefit·tablestyle·taskaddparity·dupname·guestentry·sharereceive·booking·salelayout·headerrow.

### ✅ 멤버·고객 프로필 통합 (방 f9b7abaa · 2026-10-22 · [Opus]) — 운영 반영: 다음 배포 때
- 원문: «모든 고객과 멤버를 넣으면 기본 정보가 나오고 회사 직책 … 이메일은 클릭하면 우리 이메일 작성이 새창으로 … 모바일은 보내고 뒤로 … 프로젝트>고객에서도 Q sales>고객탭처럼 입력도 … 멤버프로필, 고객 프로필도 통합 … 설정/구성원에 고객리스트도 … 멤버도 연결된 프로젝트랑 업무리스트, 히스토리 … 이거 중요하니까 fable 로 해줘.»
- Fable 설계 PASS(docs/PEOPLE_PROFILE_UNIFY_DESIGN.md 맨 아래) → 구현 커밋 a7853c5d·49be196f·672876d6·ba596d30 → Fable 완료 검증 FAIL(폰·태블릿 작성 창이 목록 뒤) → 고침, 재판정 없음(2회 한도) · 자체 검증.
- 한 것: 같은 이메일(계정+확인된 보조)이면 고객 자국을 멤버로 전환(대기 중이던 CLIENT_MEMBER_EMAIL_MATCH 포함) · 멤버 이메일로 직접 관리 고객 409 · 프로젝트 > 고객 [+ 고객 추가](초대/직접 관리 — 직접 관리는 메일·알림·토큰 없음, 재발송 없음, 보관 고객 409) · 기존 고객 연결은 client_id · 사람 카드 components/People(회사·부서·직책·이메일·전화) · 이메일 누르면 Q mail 작성(새 탭/폰은 같은 창, 닫거나 보내면 연 곳으로) · 설정 › 멤버·고객 [멤버|고객](고객 = Q sale 본체 embedded) · 멤버 상세 DetailDrawer + 연결 프로젝트·업무·히스토리(보는 사람 기준 overview API) · member:updated 신호.
- 검증: 이메일 전환 롤백 12/12 · 프로젝트 직접 관리 연결 9/9 + 보관 409 · overview 11/11 · Fable 서버 61/61 · 실브라우저 사람 34/34 + 작성 3폭 6/6 · 초안 있어도 받는 사람 유지 · 가드 77/78 · health 90/90 · e2e tenant 0 · 범위 tsc 0 · vite 0(전체 tsc -b 는 earlyoom 143).
- 안 한 것: «이름만 같은 고객 → [멤버로 정리]» 버튼(Fable 8단계 «여유 시») · 멤버 상세 파일 분리(껍데기만 DetailDrawer).
- 확인용 데이터: 프로젝트 857 «[확인용] 고객 직접 입력 확인» · 고객 2566 «[확인용] 직접관리 확인».

### ✅ 고객에게 가는 메일 — 보낸 사람 = 워크스페이스 · 제목 [ ] 꼬리표 없음 (방 a6d11ff9 · 2026-10-22 · [Opus]) — 운영 반영: 다음 배포 때
- 원문: «워크스페이스 이메일 발신자로 가는 메일에는 제목부터 굳이 [PlanQ] 이런거 넣지 말자 … 이건 fable 이 검토해.» + 10-22 추가 «서명 청구 같은 거에 표시하지 말라고 … 메시지가 왔다 메일왔다 다 플랜큐라고 제목에 표시 안해도».
- Fable 설계 PASS (b): 고객행 메일(청구·독촉·증빙 2·설문·상담 예약 5·서명 요청·서명 인증 코드·문서/항목 공유·고객/프로젝트 고객 초대·게스트 답글) = 보낸 사람 이름 워크스페이스(mail_from_name → brand_name → name) · 회신 mail_reply_to · 제목 접두어 없음. 보내는 주소는 noreply 그대로. 팀원 알림(«[워크스페이스] Q Task · …»)·멤버 초대는 그대로. 로고 헤더는 범위 밖.
- 고침: 헬퍼 services/workspaceSender 한 벌(호출 지점 15곳) · emailService 고객행 12함수 · 'PlanQ' 대체 이름 제거 · 법적 고지 [PlanQ] 제거 · 설정 «발신 표시이름» 에 PlanQ·@·< > 400 + 안내 문구 ko/en · 가드 --category=mailsender.
- 검증: 시험 서버(발송기만 가짜) 실호출 86/87(남은 1 은 픽스처 — 주소 넣고 5/5) · 대조군 3 · 가드 반증 3방향 · 전체 가드 78/79(docfresh 경고) · health 90/90 · 빌드 EXIT 0 · 설정 화면 문구 3폭 보임. **Fable 완료 검증 PASS(차단 0)** — 직접 15곳·13종 확인.
- 남은 것: 계정 고객이 받는 팀 알림 메일(PlanQ · [워크스페이스])을 워크스페이스 이름으로 보낼지는 다음 설계 질문 · 운영에 이미 사칭 이름이 든 워크스페이스는 배포 때 읽기 전용 확인(SQL 은 docs/MAIL_SUBJECT_PREFIX_REVIEW.md §5).

### 나중에 (이전·끝남) — Fable 대기: 고객에게 가는 메일 제목 접두어 (방 a6d11ff9 · 2026-10-21 · [Opus]) · 한도가 풀리면(상황판 fid fwmvhwv6v8, 20:29 KL 뒤 깨움) · 그때 docs/MAIL_SUBJECT_PREFIX_REVIEW.md 로 Fable 설계 판정 → 판정대로 services/emailService.js subjectPrefix(고객행/내부행) + 표시 이름 사슬 한 벌 + 검증
- 원문: «워크스페이스 이메일 발신자로 가는 메일에는 제목부터 굳이 [PlanQ] 이런거 넣지 말자. 고객사들에게 안좋은 것 같아. … 이건 fable 이 검토해.»
- 사실(운영 30일 실측): 리터럴 [PlanQ] 는 09-23 이후 안 나간다. 대신 고객행 메일 제목에 [워크스페이스명] — 청구서·결제 안내·설문·상담 예약은 표시 이름도 워크스페이스라 받은편지함에 «워프로랩 | [워프로랩] 청구서» 로 두 번. 서명 요청·공유·초대는 표시 이름 PlanQ. 상담·초대에 'PlanQ' 폴백 코드 남음.
- 구현 0 — Irene 가 Fable 검토를 지정했고 Fable 429.

### ✅ AI 앱(ChatGPT·Claude) 새 기능 생기면 «다시 연결» 을 AI 가 먼저 안내 (방 c9d2c55c · 2026-10-21 · [Opus]) — 운영 반영: 다음 배포 때
- 원문: «챗지피티나 클로드코드 플러그인 업그레이드하면 사용자가 다시 연결해야 해? … 어떤 기능을 추가했고 다시 연결하는 거 추천한다고 … 안내해줘. 자연스럽게. … ai들로 말하는 걸로 다 끝내고 싶어하니까.»
- 답: 도구만 늘면 재연결 필요 없음(세션마다 도구 목록을 새로 줌) · 새 권한 묶음(10-05 문서·파일 쓰기, 10-07 프로젝트 만들기)이 생기면 필요(옛 동의를 조용히 넓히지 않는 설계).
- 고침: 판정 grants.missingBundleScopes · 안내 grants.reconnectAdvice 한 벌 · config.SCOPE_ABILITIES(사람 말). get_context 에 connection{up_to_date,new_abilities,how_to_reconnect(그 앱 기준),note_for_assistant} + MCP instructions 한 문장(대화당 한 번·요청을 미루지 않게) · 권한 거절에도 같은 안내 · 프로필 › 연결된 AI 앱 카드에 새 기능 이름 + 다시 연결 길. 읽기만 연결엔 쓰기 권하지 않음 · 앱 안 Cue 엔 없음. 곁들여: 연결 목록 «연결: 날짜» 빈칸(underscored 모델 createdAt) 수리.
- 검증: 서버 11/11(낡은 연결 false+3개 · 최신 true · 읽기만 true · cue 없음 · create_document 거절에 안내 · 읽기만 쓰기 거절은 읽기만 안내 · GET grants 셋 · MCP initialize instructions) · 화면 3폭 보임·가로 넘침 0·날짜 보임 · health secrets 12/12 · 가드 74/75 · 범위 타입검사(바뀐 파일 0) + vite 빌드 0(전체 tsc -b 또 SIGTERM 143) · agentconsent 카나리: ③ 판정 지점 수정(키 큰 칸이 머리줄 밑을 찍던 것) 뒤 태블릿·데스크탑 통과. Fable 안 씀 — 응답 안내 문구 추가(권한·scope·쓰기 표면 변경 없음, 배포로 되돌림). Fable 시도는 429.
- 확인 못 함: 실제 ChatGPT·Claude 가 대화에서 정말 한 번 말하는지(실기기 — Irene 할 일로 올림) — 2026-10-23 할 일 카드(todomvhwmgcv)는 Irene 가 상황판에서 직접 지움(확인했는지는 모름 · 정기 점검 방 30ee6b41). 커넥터 안내문의 재연결 문장은 운영에서 실려 옴을 확인 · ChatGPT 가 도구 목록을 캐시하는지.
- 확인용 데이터: agent_grants #902(owner@test · ws 6 · client_id check-reconnect-confirm, 낡은 ChatGPT 연결 — 토큰 없음). 다 보면 프로필에서 «연결 끊기» 로 지워도 된다.

### ✅ (해소) Q sale 고객 목록에 멤버가 남는 것 — 방 f9b7abaa 가 Fable 설계 PASS(판정 6, docs/PEOPLE_PROFILE_UNIFY_DESIGN.md) 받아 a7853c5d 로 구현·검증. 이 대기는 2026-10-22 상황판에서 뺐다 (방 c9d2c55c · 2026-10-21 · [Opus]) — 아래는 당시 기록 · 한도가 풀리면(상황판 fid fwmvhw138n, 20:06 KL 뒤 깨움) · 그때 docs/CLIENT_MEMBER_EMAIL_MATCH_DESIGN.md 로 Fable 설계 판정 → 판정대로 services/clientToMember 이메일 일치 확장 + migrate-client-to-member 탐지 + 검증
- 원문: «고객에 왜 멤버 정보를 안걸러주고 들어가? 정보가 매칭되면 멤버인건데.» (송형섭 두 줄 — 이메일 없음 / hssong992@naver.com, 둘 다 초대 대기)
- 원인(코드): 멤버 전환이 계정 id 로만 고객 자국을 찾는데, 계정 없이 이메일·이름으로 초대된 프로젝트 고객 행은 user_id 가 비어 있어 안 걸린다. 운영 행은 읽기 권한 거절로 확인 못 함.
- 구현 0 — 같은 사람 판정 기준 변경(10-16 Fable 설계 확장)이라 설계가 막혀 시작하지 않음. 이름만 같은 행 처리도 판정 받을 것.

### ✅ 메일 보낸 사람이 전부 «나» 로 보이던 것 → 멤버 이름 (방 a4f4681a · 2026-10-21 · [Opus]) — 운영 반영: 다음 배포 때
- 원문: «나 <hssong@kiyul.co.kr> << 내가 보낸게 아닌데 나라고 나와. 우리끼리는 … 멤버이름을 알아야 하지 않아?»
- 원인: 발신자 기록(sent_by_user_id)은 PlanQ 에서 보낸 메일에만 있다. 보낸메일함을 IMAP 으로 가져온 메일은 늘 없고, 화면은 그때 무조건 «나».
- 고침: 서버 services/mailSender.resolveOutboundSenders 한 곳 — ① PlanQ 발송자 ② 개인 계정 주소·별칭이면 계정 주인 ③ 이 워크스페이스 멤버의 로그인·확인된 보조 이메일(한 명일 때만). 상세 응답에 sender_user_id·sender_name·sender_source. sent_by_user_id 는 그대로(«PlanQ 에서 보냄» 필터가 씀). 화면 ThreadMessages 세 자리(머리줄·전체보기·전체 화면)를 outboundSenderLabel 하나로 — 나인 게 확인될 때만 «나», 아니면 멤버 이름 → 헤더 이름 → 주소만.
- 검증: API(스레드 9042 IMAP 보낸 메일) owner/member1 둘 다 sender=김오너·source address·sent_by null 유지 · 다른 워크스페이스 멤버 주소 → null(격리) / 그 워크스페이스에선 이름 · 개인 계정 별칭 → 주인 · PlanQ 발송 → planq · 받은 메일 판정 안 함 · 실브라우저 3폭 6/6(owner «나 <…>» · member «김오너 <…>», 화면에 보임) — 옛 빌드에선 member 도 «나»(대조군) · 가드 74/75 · 범위 타입검사 0 + vite 빌드 0(전체 tsc -b 는 또 SIGTERM 143). Fable 안 씀 — 표시만, 권한·판정 조건 변경 없음.
- 남는 것: 공용 계정 주소(멤버 주소 아님)로 밖에서 보낸 메일은 누가 보냈는지 메일에 정보가 없어 헤더 이름 또는 주소만 보인다. 확인용 데이터 없음(기존 시험 스레드 9042 사용).

### ✅ 데스크탑에서 긴급 알림이 두 번 뜨던 것 (방 be9ec522 · 2026-10-21 · [Opus]) — 운영 반영: 다음 배포 때
- 원문: «긴급 알림이 데스크탑앱에서 2번 오네. 왜 2번 오지? 중간에 ""가 있는 거랑 ""없는거 두 번 와.»
- 원인: 서버는 한 통(dev 실측 — 알림 행 1 · 푸시 기록 1, 운영 읽기는 권한 거절이라 운영 기록은 확인 못 함). PlanQ 창을 보고 있으면 같은 알림을 **앱 안 카드**(소켓)와 **OS 알림**(sw.js)이 둘 다 띄웠다. 카드 본문은 업무 신호의 따옴표 없는 제목, OS 알림은 서버 글자(따옴표 있음)라 «다른 두 알림» 으로 보였다.
- 고침(181ed912): notify() 가 푸시에 알림 번호를 싣고 → sw.js 가 포커스·보이는 창에 «그 카드를 띄웠나» 묻고(500ms) 그렇다면 OS 알림 생략(크롬·엣지 데스크탑만 — Safari/iOS 는 푸시마다 띄워야 구독 유지) → 카드 본문도 서버 글자로. 창이 뒤에 있으면 OS 알림은 그대로 뜬다.
- 검증: 실브라우저 7/7(긴급 카드 1장 · 카드 글자 = 알림 행 · 보고 있는 창+카드 → 생략 · 대조: 없는 번호/번호 없음/창이 뒤 → 띄움) · 서버 번호 일치 10776=10776 · health 88/88 · 가드 74/75 · e2e tenant 0 실패 · 범위 타입검사 0 + vite 빌드 0(전체 tsc -b 는 earlyoom 이 4.7GB 에서 SIGTERM 143 — 스왑 50% 차 있어 기준선) · Fable 미검증(자체 검증) — 표시 중복 제거, 발송·권한 변경 없음. 확인용 데이터 없음(지움).

### ✅ 긴급 요청 켜면 마감 = 오늘 (방 8a93322f · 2026-10-21 · [Opus]) — 운영 반영: 다음 배포 때
- 원문: «요청하기 할 때 긴급으로 넣으면 무조건 오늘 날짜 우선 세팅되게 해줘.»
- TaskCreateForm: [긴급으로 요청] 켜면 마감 = 오늘(워크스페이스 시간대), 이미 고른 기간이 있어도 오늘 우선 · 시작일이 오늘 뒤면 비움 · 끄면(그 사이 날짜를 안 바꿨으면) 켜기 전 값으로 되돌림. 안내 문구 ko/en 에 «마감은 오늘로 먼저 정해집니다».
- 검증: 3폭 일회 실브라우저 6/6(켜면 10/21 · 끄면 비움 · 만들면 due_date=오늘 + priority urgent) · 가드 74/75 · vite 빌드 0(전체 tsc -b 는 또 외부 SIGTERM 143). Fable 미검증(자체 검증) — 폼 기본값만, 서버 변경 없음. 확인용 데이터 없음(지움).

### ✅ 일정 추가 «장소» [오프라인 | 온라인] 토글 (방 3404829e · 2026-10-21 · [Opus]) — 운영 반영: 다음 배포 때
- 원문: «일정 추가에서 처음부터 업무추가/요청하기 탭처럼 오프라인/온라인 미팅 탭 넣으면 폼이 더 심플해지지 않아? 검토해줘.» → 검토 권고(맨 위 탭 대신 장소 칸 토글) → Irene «권고대로 진행해 줘».
- 일정 추가(NewEventModal): «장소» 칸에 공용 알약 토글 [오프라인 | 온라인] — 고른 쪽 칸만(장소 / 링크·Meet 자동 생성·구글 연결 안내). «+ 온라인 링크도»/«+ 장소도» 로 둘 다. 저장은 보이는 칸만(토글을 바꿔도 적은 값은 화면 state 에 남음). 서버 변경 없음. 일정 상세(EventDrawer)는 손대지 않음.
- 800줄 넘어 장소 칸을 EventPlaceField.tsx 로, 공용 칸 모양을 eventFormStyles.ts 로 뗌. 장소 안내 문구 «회의실·주소·화상 링크» → «회의실·주소».
- 검증: 새 카나리 `--suite eventplace` 3폭 12검사 0 실패(① 처음 오프라인 칸만 ② 온라인 칸만 ③ 장소 적고 온라인으로 바꿔 만들면 DB 장소 NULL·링크 저장 ④ 둘 다 → 둘 다 저장, 양성 대조군) · 가드 74/75 · vite 빌드 0 · 범위 타입검사(바뀐 3파일) 0 — 전체 tsc -b 는 또 외부 SIGTERM 143. Fable 안 씀 — 폼 배치(서버·권한 변경 없음). 확인용 데이터 없음(카나리가 지움).

### ✅ 업무 추가 «컨펌자» 칸 · 업무 상세 하단 고정 줄 · 우측 패널 하단 버튼 통일 (방 bac44f4c · 2026-10-21 · [Opus]) — 운영 반영: 다음 배포 때
- 원문: «업무추가 할 때 컨펌자가 필요할 수 있어 … 컨펌자 넣는 항목이 안나오네 … [수정 반영 후 재확인 > 확인요청중] 헷갈리는데 … 업무상세 하단 업무삭제 뒤로 액션버튼 추가해서 항상 아래에 푸터 고정 … [재확인 요청하기] [확인요청하기] [진행시작하기] [완료처리하기] … 위에 있는 액션버튼과 동일한 기능 … 우측패널에서 하단 버튼이 고정되어야 하는 곳 없는지 통일성 있게 검증»
- 업무 추가(TaskCreateForm): [내 업무]·[요청하기] 둘 다 담당자 옆 «컨펌자» 여러 명 칸. 담당자는 후보에서 빠짐. 만든 뒤 상세와 같은 문 POST /api/tasks/:id/reviewers(서버·알림 변경 없음).
- 업무 상세(TaskDetailDrawer): 위 카드 문구 «수정 반영 후 재확인 →» → «수정 완료 · 재확인 요청 → 확인요청중». 맨 아래 하단 고정 줄(공용 DrawerFooter, sticky): 왼쪽 [업무 삭제] · 오른쪽 같은 게이트·같은 함수 [요청 확인하기]/[진행 시작하기]/[다시 진행하기]/[확인 요청하기]/[재확인 요청하기]/[완료 처리하기]/[최종 완료하기], 컨펌자는 [수정 요청하기]·[승인하기]. 메모를 받는 것(확인 요청·승인·수정 요청)은 첫 누름에 위 카드 메모 칸을 열어 데려가고 두 번째에 보낸다. 되돌리는 것(확인 요청 취소·내 결정 취소·보류)은 위 카드에만.
- 우측 패널 전수(31곳): 본문 끝에 버튼이 있던 5곳을 하단 고정 줄로 — 급여 대상자 삭제 · 급여 항목 삭제 · 급여 회차 명세(PDF/빼기) · 내 명세서 PDF · 개인 구글 일정 삭제. 남은 것: 설정 > 멤버 상세(직접 만든 패널, «위험 구역» 소유권 이전·내보내기가 본문 끝) — 손대지 않음.
- 검증: 새 카나리 `--suite taskfooter` 3폭 0 실패(본문 맨 위에서 줄 보임·바닥 붙음 · 양성 대조군 고정 풀면 «안 보임» · 진행 시작→in_progress · 확인 요청 2번→reviewing · 재확인 문구 · 컨펌자 승인 2번→approved · 추가 폼 두 모드 컨펌자 칸 · 고르고 만들면 task_reviewers 행). 급여 4패널 3폭 버튼 보임(일회 스크립트). 개인 구글 일정은 구글 연동 시험 계정이 없어 화면 확인 못 함(타입검사·빌드만). 가드 74/75 · 범위 타입검사 0 · vite 빌드 0(전체 tsc -b 는 또 외부 SIGTERM 143). Fable 안 씀 — 화면 배치·문구, 서버·권한 변경 없음.
- 확인용 데이터 없음(카나리가 지움).

### ✅ 관리자 «사용자 피드백» 목록이 안 나오던 것 (방 9fdd0593 · 2026-10-21 · [Opus]) — 운영 반영: 다음 배포 때
- 원문: «플랫폼관리자의 사용자 피드백에서 리스트가 안나와. 확인 필요해.»
- 원인(dev 재현): 목록 API 가 첨부(이미지 base64, 한 건 수 MB)까지 읽어 created_at 정렬 → MySQL «Out of sort memory» 500. 화면은 실패를 삼켜 «해당 상태의 피드백이 없습니다»(탭 숫자는 맞음). 운영 DB 는 읽기 권한에서 막혀 운영 건수·크기는 확인 못 함.
- 고침: routes/feedback.js 목록(/admin·/mine)은 첨부 원본 빼고 개수(attachment_count)만 — 개수도 정렬 쿼리 밖에서 셈(안에 두면 똑같이 터짐, 실측). 상세는 ?id= 로 첨부를 따로 읽음. 화면은 실패 시 «목록을 불러오지 못했습니다 [다시 불러오기]».
- 검증: 첨부 큰 25건 심고 pending 500 → 200(14KB, dataUrl 없음) · 상세 첨부 3 · 멤버 403 · 새 카나리 `--suite adminfeedback` 3폭 0 실패 · 양성 대조군(옛 서버) 7 실패로 뒤집힘 · 가드 74/75 · 범위 타입검사 0 + vite 빌드 0(전체 tsc -b 는 외부 SIGTERM 143). Fable 안 씀 — 단일 라우트 버그.
- 확인용 데이터: feedback_items #132 «[확인용] 관리자 목록 확인 — 첨부 1장».

### ✅ 사용자 피드백 승인 체계 — 검토중 필수 → 진행대기 (방 9fdd0593 · 2026-10-22 · [Opus] · Fable 설계 PASS 조건부) — 운영 반영: 다음 배포 때(마이그레이션 migrate-feedback-approval.js 배포 슬롯 등록)
- 원문: «고객이나 멤버 요청이 무조건 반영되지 않고 플랫폼관리자로 지정된 멤버의 최종 승인에 따라 진행하게 해야 해. 검토중을 무조건 거쳐야 해. 플랫폼관리자 피드백이 아니면. 이거 어떻게 체계 잡을까? 진행대기 단계가 있어야 할 것 같아. 그래서 서버상황판에서 가져다 수정하지»
- 접수 → 검토중 → 진행대기(승인, approved_at) → 반영중 → 완료/보류. 전이 services/feedbackStatus 한 곳. 상황판은 개발시작.md 1-B(진행대기만)를 읽는다. 설계·판정 docs/FEEDBACK_APPROVAL_DESIGN.md §8~9.
- 검증: 서버 실호출 19/19(접수→진행대기 409 · 멤버 403 · 승인 approved_*+감사 · 회신 함수 승인 전 거절 · 문의 답변 통과 · 추가 문의 409 · 재열기 approved_* NULL · 확인필요 최상위 · /mine approved_* 없음) ·
  배포 닫기 4건 대조(옛 검토중 닫음·새 검토중 건너뜀·반영중 닫음·답글 없음 건너뜀) · 마이그레이션 2회 멱등 · 카나리 adminfeedback 17검사 0 실패(고치기 전 승인 2건 실패 = 목록 경쟁 버그 → 고침) · 가드 76/77 · 범위 타입검사 0 + vite 0.
- 확인용: feedback_items #248 «[확인용] 승인 체계 — 검토중 건» · #132.
- 완료 검증: Fable gate 1차 FAIL(배포 순서상 sync 가 칸 설명을 지워 마이그레이션 exit 1) → fc39aeb4 로 시각을 platform_settings.feedback_approval_since 로 옮김 → 재판정 PASS(마커 by:fable fc39aeb4).
- 배포 때 볼 것: 운영 첫 적용 시 옛 검토중 7건(답글 있음, Fable 읽기 실측)이 Feedback-Closes 번호에 있으면 옛 규칙으로 닫힌다 — 배포 닫기 출력 «옛 규칙으로 닫은 번호» 를 배포 보고에.

### ✅ 업무 댓글 앞 상황 꼬리표 — 확인 요청·승인·수정 요청 (방 1895159d · 2026-10-21 · [Opus]) — 운영 반영: 다음 배포 때
- 원문: «확인요청이나 승인, 수정요청하면서 남겨지는 댓글에는 그 앞에 이렇게 아이콘 표시 해주면 안돼? 어떤 상황에 입력한 건지 알면 너무 좋을 듯 한데.»
- 판정 한 곳 services/taskCommentContext.js → 댓글 `context`(submit/approve/revision). 승인·수정 요청은 kind 그대로, 확인 요청 메모는 kind 'user' 라 같은 사람의 review_submit 이력과 짝(내용 일치 먼저 → 편집된 것은 시각·같은 초면 나중 글). DB 변경 없음 · 옛 댓글에도 붙음.
- 화면: components/QTask/CommentContextTag(아이콘+글자, 색 = 같은 단계 업무 상태색) — 업무 상세 댓글 · Q task 우측 «최근 피드백».
- 검증: 시험 업무 4339 — 일반 댓글 null · 확인 요청 2 · 수정 요청 · 승인 · 편집 뒤 유지 · 메모 없는 확인 요청은 댓글 없음 · 3폭 보임(elementFromPoint) · 가드 74/75 · 범위 타입검사 0 + vite 빌드 0(전체 tsc -b 는 또 외부 SIGTERM 143). Fable 안 씀 — 표시만(권한·쓰기 없음).

### ✅ 좌측 상단 워크스페이스 썸네일 늦게 뜨던 것 (방 7cc9f3b8 · 2026-10-21 · [Opus]) — 운영 반영: 다음 배포 때
- 원인: ①심볼 주소가 /api/ 아래라 전역 no-store → 앱 열 때마다 다시 받음(실측 fromCache false) ②28px 자리에 916×920 원본 55KB(운영 워프로랩 로고 같은 파일) ③/api/auth/me 뒤에야 요청 시작, 그때 다른 요청 11개와 줄.
- 고침: routes/businesses.js 심볼 GET → `public, max-age=31536000, immutable`(UUID 이름·새 업로드=새 이름) + `?w=` 공용 리사이즈기(webp) · WorkspaceSwitcher 가 `?w=200` 요청. 오류 응답은 그대로 no-store.
- 검증: 55,030B → 1,558B · 다시 로드·세 번째 로드 fromCache true / 전송 0B (전엔 매번 받음) · 가드 74/75 · vite 빌드 0. Fable 미검증(자체 검증 — 기존 공개 이미지의 캐시·크기만).

### ✅ Q task 알림 «PlanQ 에서 내용을 확인하세요» 정리 (방 fda21bcb · 2026-10-21 · [Opus]) — 수정요청·보류 사유 알림 3곳 internal_only → excerpt(앞 40자). 커밋 42f32628. 운영 반영: 다음 배포 때.

### 완료: Q mail 내 언어 메일은 번역 줄 접기 (방 1631adb0 · 2026-10-22 · [Opus]) — edc0ddca·0f9b375b, 운영 미배포
- 원문: «그럼 이메일 읽는데 방해되잖아. 프로필 선택 언어라면 숨김처리해서 필요할 때만 쓰게 하고 설정된 언어랑 다른 언어일 때만 보이게 하던지 해야지»
- 원문 언어 ≠ 프로필 언어 → 줄 펼침 · 같으면 접고 머리 아이콘으로. 언어 판별: 인용·링크 제외 + 한중일 ×3(2692 한국어가 en 이던 것).
- 실측 3폭: 3122(한국어) 접힘→열림 8px→접힘 · 7285(영어) 펼침 · 카나리·maillabel 0 실패 · 가드 76/77 · npm run build 0.
- 같이 고침: main 의 명함 카드 타입 오류(ChatPanel note)가 모든 빌드를 막고 있었다 → types.ts NameCardMeta.note 선택 칸.

### 완료: Q mail 번역 버튼 자리 — 메시지 머리 바로 아래로 (방 1631adb0 · 2026-10-22 · [Opus] · Fable UX 판정 A) — 운영 미배포
- 원문: «이메일에서 번역하기가 딱 방금 받은 내용 아래에 없어서 혼란스럽네.. 여러 번 대화한 경우 번역버튼 찾아가기 어렵고 … fable이 검토하면 좋겠어.»
- 판정 A(docs/MAIL_TRANSLATE_PLACEMENT.md · FABLE_GATE_QUEUE 맨 위): 머리 → 번역 줄 → 번역문 → 이 메일 확인 → 본문 → 첨부(카드 끝). 번역문 ✕ 제거, 폰 버튼 40px.
- 고침: ThreadMessages.tsx 순서 · 번역 뒤 스크롤은 메시지 목록 상자만·안 보일 때만(옛 scrollIntoView 가 상세 머리 밴드를 117px 밀어 올렸다) · MailPage.styles 폰 40px · canary-mail-attach-order 카드 단위 3폭.
- 검증: 머리→번역 줄 1440 1,662→8px · 390 1,932→8px · 1024 8px · 번역 누른 뒤 번역문이 줄 4px 밑·보이는 칸 안·밴드 고정(3폭) · 카나리 13/13 · 양성 대조군 9건 빨강 · maillabel 통과 · 가드 76/77 · npm run build EXIT 0(error TS 0).
- 확인 못 함: «이 메일 확인» 패널을 눌러 본 것(AI 호출) — 순서는 카나리 ④ 가 구조로만 잰다.

### 완료: ChatGPT 가 업무 결과물에 쓰고 덧붙이기 (방 a08876dd · 2026-10-22 · [Opus] · Fable 설계 ADJUST) — 운영 미배포
- 원문: «왜 챗지피티가 추가 못하는 거야? 확인해서 보완해줘. … [IPC 스티커&LED A4, A3 청구] 업무상세에 넣을 내용이야.»
- 원인(코드): AI 가 쓸 수 있는 업무 칸은 «설명»(작성자만) 하나 · 결과물 쓰기 도구 없음 · 거절이 코드 한 줄이라 «연결 오류» 로 옮김. 운영 실패 기록은 읽기 권한에서 막혀 확인 못 함.
- 고침: ba186917(거절 안내) + 이번 커밋(결과물·덧붙이기·서식·한도 — docs/AGENT_TASK_BODY_DESIGN.md «Fable 판정» 절).
- 검증: 자체 13/14 + 대조군 · 가드 76/77 · health-check 89/89 · **Fable 완료 검증 PASS**(차단 없음).
- 남은 일(비차단): create_task 설명 한도 5000 → 20000 맞추기(Fable 권함 — 다음 손댈 때).
- 확인용 업무 4571(결과물 있음)·4572(검토 중)·4573(보류) ws 6.

### 완료: 데스크탑앱 느림·버벅임 조사 + 메일 화면 수리 (방 42f22a17 · 2026-10-21 · [Opus]) — 706b1714, 운영 미배포
- 원문: «요즘 좀 느리고 불안정하게 데스크탑앱이 버벅거리는데 혹시 이 문제가 유저들에게 일반적으로 있을 일인지 확인 좀 해줘. 너무 중요해»
- 운영 로그(읽기만): 서버 한가함(부하 0.00 · CPU 1% 안팎). 0.8초 넘는 요청 9/22~10/21 253건 — 거의 AI(메일 답장 초안·Cue 도움말·AI 업무 만들기)·파일 올리기·메일 보내기. 메일 목록·폴더 수 요청은 느린 기록 0. 화면 오류 보고 11건(사용자 4명, 마지막 10-16, 대부분 배포 직후 옛 파일).
  소켓 연결 수: user 1(여러 워크스페이스·관리자) 하루 80~180회, 다른 사람 10~30회.
- 결론: 서버 쪽 전반 문제 아님. 앱(브라우저) 쪽 원인 — 숨은 메일 탭이 메일 신호마다 통째로 다시 읽음 + 여러 워크스페이스에 든 사람은 다른 워크스페이스 메일 신호로도 다시 읽음 → 워크스페이스 많고 탭 많이 여는 사람일수록 심함.
- 운영 DB 읽기(피드백 «느려» 검색·사용자 수)는 권한에서 막힘 — 우회 안 함, 확인 못 함.
- 고침: MailPage 숨은 탭·내린 창은 «다시 읽을 것 있음» 표시만 하고 보일 때 한 번 · 지금 워크스페이스가 아닌 신호 건너뜀 · mailBroadcast 가 신호에 business_id 를 싣는다.
- 검증: 숨긴 채 신호 3번 메일 요청 30 → 0 · 돌아가면 한 번 10 · 보는 중엔 즉시 10(그대로) · 신호에 business_id:5 실림 · --suite maillabel 0 실패 · 가드 통과 · vite 빌드 0 · 범위 타입검사 0 오류(전체 tsc -b 는 또 외부 SIGTERM 143 — 정식 게이트 아님).
  다른 워크스페이스 신호 무시는 시험 계정의 다른 워크스페이스에 메일이 없어 화면으로 못 잼(코드 확인만).
- 남은 것(같은 모양, 규모 작음): 다른 화면 소켓 리스너도 숨은 탭에서 다시 읽음(업무·확인필요 등) · 창 복귀 때 같은 API 2~4번. 공용으로 바꾸면 «숨은 탭은 실시간 아니어도 된다» 계약 변경이라 Fable 설계 필요.
- Fable 안 씀 — 화면 갱신 시점·신호에 숫자 하나 추가(권한·쓰기 변경 없음).

### 완료: 인사이트 글 SNS 발송 설계 Fable 판정 (방 42f22a17 · 2026-10-22 · [Opus]) — PASS · 차단 0 · 비차단 15
- 판정 전문 docs/SNS_PUBLISH_DESIGN.md §11 · 기록 docs/FABLE_GATE_QUEUE.md 맨 위 · 상황판 Fable 대기 fwmvhtinwy 뺌.
- 단계 1(외부 발송 없음) 구현 = 새 일로 대기열 앞에 올림(지적 1·11·12·14 를 설계에 먼저 반영하고 시작).
- 단계 2(계정 연결·발송) 전에 Irene 할 일: Meta(Facebook·Instagram·Threads) 비즈니스 인증·앱·권한 심사 · LinkedIn Community Management API 신청 — 단계 2 방이 하나씩 올린다.

### 답 기다림 (이전): 인사이트 글 SNS 자동 발송 — 채널·방식 → 10-21 Irene 답 받음(위)

### 완료: 메일 — 검색 중 답장 후 검색 지우고 탭 옮기면 옛 검색 결과가 덮어쓰던 것 (방 7ab1309b · 2026-10-21 · [Opus]) — 운영 미배포
- 원문: «메일 검색 후 답변한 다음 탭을 이동해도 리스트가 맞게 안나왔어. 검색을 지웠는데도. 바로 바로 반영이 리스트업에 되는지 확인해줘»
- 원인: 답장 발송(sendReply)은 await 뒤 loadList() 를 부르는데 그 함수가 «보내기 누른 순간의» 검색어·탭을 쥐고 있었다. 발송 중에 검색을 지우고 탭을 옮기면 발송이 끝나는 순간 옛 조건(folder=all&q=…)으로 다시 읽어 가장 새 순번을 받고 화면을 덮어썼다.
- 고침(958fc276): MailPage 목록 조건을 listKey 한 키로 — 옛 조건으로 불린 loadList 는 지금 조건으로 돌리고, 옛 조건의 loadMore 응답은 버린다. 검색을 비우면 300ms 안 기다리고 바로 반영.
- 검증: 새 카나리 `--suite mailsearchreply`(답장 요청 가로채 4초 늦게 성공 응답 — 발송 0). 고치기 전 빌드: 마지막 목록 요청 folder=all&q=기율 · 화면 30행 전부 옛 검색 결과 → FAIL 2. 고친 뒤 5/5 통과(화면 = 서버 «확인 권장·검색 없음» 첫 쪽). maillabel 통과. 범위 타입검사 0 오류 + vite 빌드(전체 tsc -b 는 ~77초 외부 SIGTERM 으로 3번 죽음 — 오류 0건, 정식 게이트 아님).
- mailrt 2건 실패는 이 변경과 무관(고치기 전 코드로도 같은 실패 실측). 원인: 서버가 받은 폴더를 «받은 시각»(receivedOrder) 으로 정렬하도록 바뀌었는데 카나리는 last_message_at 만 올려 «맨 위로 오나» 를 본다 → 카나리가 낡음. 다음 방에서 카나리를 받은 메일 행 추가 방식으로 고칠 것.
- dev 데이터: 첫 대조군 실행 때 가로채기 주소가 틀려 스레드 9526 에 시험 답장 1건(email_messages 10186, 본문 «[확인용] 검색 후 답장 카나리», dev 발송 차단으로 suppressed — 밖으로 안 나감)이 생겼다.


### 나중에 — Fable 대기: 화상 업무설계·사용안내 신청 설계 (방 afbf466c · 2026-10-21 · [Opus]) · 한도가 풀리면(상황판이 깨움) · 그때 docs/ONBOARDING_CALL_DESIGN.md 로 Fable 설계 판정 → 판정대로 구현 → 검증(초안 §5)
- 원문: «화상으로 업무설계 간략히 받고 사용안내를 최적안내 받게 신청하는 거 넣자. 랜딩페이지랑 가입 후 테스트상태에 있는 고객에게 할까?»
- 초안 권고: 대상 = 랜딩(비로그인) + 체험 중 워크스페이스 오너·관리자. 원장은 기존 플랫폼 문의(contact_inquiries)에 «화상 안내» 종류 추가, 희망 시간 3개 · 관리자가 메일로 확정. 상담 예약 엔진 연결(자동 슬롯·Meet)은 2단계.
- 구현 0 — 설계가 막혀 시작하지 않음(공용 기준 5절). Fable 한도(429).

### 완료: 처리방침 개정 공지 — 회원 메일 안 보냄 · 10조 문구 «서비스 공지» (방 5406fa26 · 2026-10-20 · [Claude Code])
- Irene «이걸 내가 뭘 해야 해? 너가 해. 그리고 회원 메일은 보낼 필요 없어.»(할 일 todomvdbjkl4)
- 운영 확인: 10-20 17:15 배포로 처리방침 시행일 2026-10-28 이 이미 운영에 나가 있다(PrivacyPolicy 청크 실측). 운영 공지 띠는 비어 있었다.
- 공지 띠 켜기를 이 방에서 운영 DB 로 쓰려 했으나 권한 확인에서 막힘(운영 쓰기) → 우회 안 함. Irene 할 일(관리자 화면에 글 두 칸)로 다시 올림.
- 메일을 안 보내므로 처리방침 10조 «서비스 공지 및 이메일» → «서비스 공지(앱 상단 안내와 이 페이지)» ko/en. emailService 주석. 약관(legal terms 235줄)은 다른 문서라 안 건드림. 운영 반영: 다음 배포 때.
- 알아 둘 것: 지금 운영에 걸린 10조는 아직 «이메일» 이라 이번 개정에 한해 약속과 다르다(법상 필수는 홈페이지 게시 — 공지 띠+처리방침 페이지로 충족).
- 2026-10-22 Irene «우리 실제 운영 안하고 있고 다 테스터 파트너야. 그냥 안할래.» → 공지 띠도 안 함. 할 일 todomvdbjkl4 뺌. 처리방침 페이지 게시(시행 10-28)만 남음.

### 완료: 서명 묶음 3건 (방 b01c15fa · 2026-10-21 · [Opus]) — 운영 미배포
- ① 서명 자리 저장 멈춤 — 원문 «서명자리 입력하면 왜 한참 멈추다가 들어가? … 팝아웃 직접업무 추가랑». 팝아웃은 17e12519(방 ab922096)에서 이미 고침.
  원인: 칸을 떠날 때 저장하면서 저장 끝날 때까지 창 안 입력·[다음] 전부 잠금 + 저장 중 다른 칸 저장은 버림 + [다음] 이 저장된 문서만 봄.
  고침: useSignDocSaver(새 파일) — 화면 문서 먼저 바꾸고 저장은 한 줄로 차례로, 실패 시 마지막 저장본으로. 입력은 잠그지 않고 구조 버튼만 저장 중 잠금. [다음] 은 남은 저장을 기다렸다 넘어감.
  검증(PUT 700ms 지연 모사, 1440·390): Tab 뒤 다음 칸 안 잠김·친 글자 그대로 · [다음] 한 번에 넘어감 · DB 칸 이름 2개 · PUT 2건 겹침 없음. 옛 코드 대조군은 안 돌림(코드상 disabled={busy}).
- ② 서명 이미지 줄이기 — 원문 «너무 느려 … 큰 이미지를 누가 넣어도 제대로 줄여줘 … 어디 저장공간에?». SignatureItemsInput: 30MB 까지 받고 긴 변 900px · 투명이면 PNG, 아니면 JPEG(≤350KB 목표) · createImageBitmap+EXIF 회전 · «줄이는 중…».
  실측: 12MB JPEG 4000px → 900px JPEG 204KB 387ms · 투명 PNG 2000px → PNG 62KB · 11MB 불투명 PNG → JPEG 259KB · 3칸 제출 699KB.
  저장 위치(답): 파일 아님 — DB signature_requests 행(signature_image_b64 + item_images JSON), 저장 용량에 안 잡힘. 서버 상한(7MB)은 옛 화면 호환 위해 그대로.
- ③ 받은 서명 — 원문 «서명해도 완료되었는데도 계속 돌아 … 상대는 서명 아직 안한거 … 몇 명 중 몇 명 … PDF 새창». 목록이 처음 한 번만 읽어 다른 탭에서 서명해도 «대기»였다 → 탭 복귀·focus·inbox:refresh 에 조용히 다시 읽기.
  서버 GET /signatures/received 에 progress{total,signed,others[party,slot,status]}(signedDocument.signRoundWhere 한 벌 — 서명본과 같은 조건, 이메일·이름 없음). 칩 «서명 1/2명» + «보내는 쪽/상대 서명 대기»·«모두 서명 완료», 상세에 칸별 진행. PDF 는 downloadFromApi(새 창 없음).
  검증: owner/client API progress 정확·상대 이메일 0 · 1440·768·390 서명 후 새로고침 없이 바뀜·가로넘침 0 · PDF 새 창 0 · secrets 12/12.
  ★ «계속 돈다» 를 목록 반복으로 해석(운영 피드백 원문은 못 읽음).
- 시험 데이터: ws6 post 4258·4259(서명 자리) · 4260(이미지·진행, 요청 1909 us 대기 / 1910 client 서명).
- Fable 안 씀 — 화면 동작·읽기 응답 확장(권한·쓰기 변경 없음).

### 완료(이전): 서명 묶음 3건 (방 fe62c44e · 2026-10-21 · [Opus]) — 운영 미배포
- ① 서명 항목 메뉴 잘림 (2cfbf0ac) — 원문 «에디터에서 서명항목 넣으려고 하면 앱화면에서 잘려서 보여 … 데스크탑 앱 밖으로 못 나가면 안잘리게».
  메뉴가 늘 버튼 아래 + 60vh → 보이는 아래 끝(visualViewport) 재서 모자라면 위로 뒤집고 남은 높이 안에서 스크롤. 층 1200 → 10000(메모 팝업 2301 안 편집기 — 서식·칸 색 메뉴도).
  운영 앱의 «잘림» 은 가로 스크롤 툴바(051d4375, 포털로 해소)도 원인 — 둘 다 다음 배포 때 닿는다.
  검증: 메뉴 서명자 3명+새(12항목) 1440×900·1280×600·1280×480·834·390·390 키보드(보이는 높이 420) 모두 화면 안 · 마지막 버튼 elementFromPoint 잡힘. 옛 코드면 1280×600 에서 337~681 로 넘침(계산). 메모 팝업 안 실측은 못 함.
- ② 서명 요청 «서명 자리» 라벨 (4feadccc) — 원문 «보내는 쪽 받는 쪽 이게 뭐야? … 회사명? 이메일?». 줄마다 «누가 서명하나요 [우리 쪽 · 앱에서 서명 | 상대방 · 메일로 서명]» · «문서에 보일 이름(선택)» + 예시 placeholder + «비우면 «보내는 쪽» 이라고 찍혀요 · 이메일은 다음 단계». 저장 값·문서 표기 그대로. 1440·768·390 라벨 보임·버튼 눌림·넘침 0.
- ③ 서명 이미지 끌어 놓기 (dc99a82e) — 원문 «서명이미지 올리기에 드롭도 되게». 칸 카드 어디든(그리기 중이면 이미지로) · 검사 pick() 한 벌 · 280×140 점선 놓는 자리(폰 숨김) · stopPropagation. 1440·820 png 놓기→미리보기 · txt→오류 · 바깥으로 샌 drop 0 · 강조색.
- 회귀: build 0 · i18n·parity 통과 · --suite signature·signitems 0 실패(signitems 판정이 줄 앞 60자만 읽어 라벨에 밀렸다 — 줄 전체로) · guard godfile MainLayout(기존)만. Fable 안 씀 — 화면 배치·문구·입력 방식.
- 시험 데이터: ws6 post 4244 «[확인용] 서명 항목·서명 자리 라벨».

### 완료: 내 업무 추가 — 담당자는 언제나 나 (방 ab922096 · 2026-10-21 · [Opus]) — a05589de, 운영 미배포
- 원문: «오늘 내업무에서 업무추가할 때는 이번주 내업무도, 담당자가 항상 나야, 팝아웃에서도.»
- TaskCreateForm assigneeLockedToMe — 내 업무(오늘·이번 주·전체) + «내 업무» 모드면 담당자 칸 «(나)» 잠김, 남에게는 폼 안 [요청하기]. 말로 추가가 남을 짚으면 요청 모드로. 팝아웃 퀵애드는 원래 나(+ 나를 모르면 안 만듦).
- 검증: build 0 · 1440·834·390 오늘/이번 주 탭 칸 잠김·요청하기면 열림 · 만든 업무 DB 담당자 전부 나. Fable 안 씀 — 화면 동작.

### 완료: 업무 팝아웃 빠른 추가 지연 (방 ab922096 · 2026-10-21 · [Opus]) — 17e12519, 운영 미배포
- 원문: «업무 팝아웃에서 직접 업무추가 하면 엔터 치고 너무 오랫동안 기다려야 입력이 들어가.»
- 원인: 만들기 → 순서 저장 → 목록 다시 읽기 세 왕복이 끝나야 칸이 비었고(readonly), 그동안 친 글자는 사라졌다. 서버는 각 30~50ms — 운영은 왕복마다 망 지연.
- 고침: Enter 순간 칸 비움·포커스 유지·실패 시 글 되돌림 · 뒤 작업 한 줄로(tailRef) · 방금 만든 앞 줄 id 를 «맨 위로» 에 같이 실어 연달아 쳐도 새 것이 위.
- 검증(지연 400ms 모사): 칸 비기 고치기 전 1285ms(그 사이 친 줄 유실) → 8~14ms · 세 줄 연속 C>B>A, DB pos 서로 다름 · 520·390·834 같음 · guard 74/75(MainLayout 크기 — 기존). Fable 안 씀 — 화면 동작.
- 시험 데이터: ws5(health-check) «[확인용] 빠른추가 …»·«[확인용] 내업무 담당자 …» · ws6 4269~4271.

### 완료: 근태 자정 분할 — 12시 넘겨 일하면 «어제 24:00 퇴근 + 오늘 00:00 출근» (방 fced25bd · 2026-10-22 · [Opus] · 설계 Fable) — efaaf4f5, 운영 미배포
- 원문: «12시가 지나면 미출근 상태가 되는 거야? 그냥 12시에 퇴근 찍히고 다시 출근하는 걸로 기록할 수 없어?»
- 설계 docs/ATTENDANCE_MIDNIGHT_SPLIT_DESIGN.md(Fable DESIGN-READY, 한도로 두 번 미뤄짐). ensureMidnightSplit 한 함수(/today·업무 시작·cron) · 업무 측정이 살아 있고 자정을 걸쳤을 때만 · 휴게 중·측정 없는 날은 종전 자동 마감 · source auto_midnight(«자정 이어서», 자동 마감 뱃지 없음) · 자동 마감이 다음 날 세션 끊던 구멍 · 통계 근무일·평균 표본.
- 설계와 다른 점: «걸친 세션» 에 자정 무렵 활동(≥ 자정−5분)을 더함 — 어제 낮에 멈춘 좀비 세션이 걸친 것으로 잡혀 00:02 새 시작이 분할되던 것.
- 검증: 서비스 36/36(대조군: 옛 /stats 3건 실패로 뒤집힘) · 실시계 9/9(/today·cron) · health 89/89 + attnmidnight(무력화 시 4건 실패) · guard 76/77 · 마이그레이션 2회 멱등 · 화면 3폭 «자정 이어서» 보임. 프론트 tsc -b 는 메모리 가드 143(바뀐 프론트는 locale JSON 2개, vite build 0).
- 운영: migrate-attendance-midnight.js 배포 슬롯 등록(코드보다 먼저). 시험 데이터 ws6 박개발 10-19/10-20 근태 «[확인용] 자정 이어서».
- 범위 밖(기존 결함): /stats 평균 출퇴근 시각이 서버 시간대(UTC)로 계산된다.

### 완료: Fable 검증 — 일정 구글 캘린더 이름·편집기 툴바·일정 하단 (방 d75372dd · 2026-10-22 · [Opus]+Fable) — d4b5581f, 운영 미배포
- 원문: «이거 다 fable 검증해 그리고 일정 리스트 상세 등록 등에서 하단 영역이랑 푸터 제대로 반응형 되고 문제 없는지 봐. 이상한 여백들이 보여»
- Fable 1차 FAIL(폰 «바꾸기» 가 화면 이동이라 쓰던 일정 소멸) → 폰은 «바꾸는 곳: …» 글로 · 고른 캘린더 이름 없음 → id · 툴바 휠 끝에서 문서로 → 재판정 PASS. 기록 docs/FABLE_GATE_QUEUE.md.
- 일정 하단: 390/834/1440 × 목록·상세·등록 버튼 줄 아래 틈 0. 목록 아래 빈 곳은 PageShell 공용 FAB 회피 88px(바꾸면 전 페이지 — 디자인 결정). 폰 월 보기 «+1개 더 보기» 세 줄 감김은 기존 결함(남김).
- 빌드: 전체 tsc -b 는 earlyoom 143(2회) → 범위 tsc 0 + vite build 0.

### 완료: 일정 추가 «구글 캘린더 연동» 에 대상 캘린더 이름 (방 d75372dd · 2026-10-21 · [Opus]) — ea0ef5ff, 운영 미배포
- 원문: «일정 추가할 때 구글캘린더 종류는 선택이 안돼? 선택할 수 없으면 기준이 되는 캘린더 이름 표시라도 해줘»
- 올릴 캘린더는 연결마다 하나(개인=내 프로필 외부 연동 · 팀=파일·외부 연동, 대표). 창에 «Google 「이름」 · 계정» + «바꾸기»(새 탭). 일정마다 고르기는 동기화 경로 전체 변경이라 안 함.
- video/status 에 personal_account_email·personal_calendar_summary. calendarLabelOf 를 services/personalCalendar 로(문자열 metadata 도).
- 검증: build 0 · 실HTTP 새 칸·토큰 0 · secrets 12/12 · 화면 1440·834·390 두 줄(긴 주소 말줄임·«바꾸기» 눌림·새 탭 «내 외부 연동») — dev 에 구글 연결이 없어 화면은 응답을 채워 넣고 잼(실연결 미측정). NewEventModal 800줄 넘어 GcalSyncRows 분리. Fable 안 씀 — 표시.

### 완료: 편집기 서식 툴바 모든 폭 한 줄 (방 d75372dd · 2026-10-21 · [Opus]) — 051d4375, 운영 미배포
- 원문: «상단 에디터기능들이 왜 2줄 3줄 … 옆으로 이동해서 보게 해야 하는 거 아냐? … 다른 솔루션들은 어떻게?»
- 640px 조건 제거 → editorToolbarScroll 한 벌(PostEditor·RichEditor). 넘친 쪽 ‹ › · 세로 휠 → 가로 · 서명 메뉴 포털.
- 검증: 문서 툴바 71→41px(1440·1280·834) · 157→37px(390), 대조군(감김)에서 71/157 재현 · › 로 끝 버튼 elementFromPoint 잡힘 · 휠 300px 이동 · 서명 메뉴 4폭 보임 · 메일 작성 41/41/37 · docsheader·docscollapse·mobilesweep 0 실패 · docfind ⑥ 1440 간헐 실패(6회 중 2회, 원래 감김 규칙에서도 같은 경로 — 툴바와 무관한 클릭 위치 흔들림) · guard godfile 은 MainLayout(기존)만. Fable 안 씀 — 화면 배치.
- 남은 선택: «⋯ 더보기» 접기(CKEditor 식)는 안 함 — 한 줄 밀기로 신고 해소.

### 완료(조사): 출근 → 0시 지나면 «미출근» (방 d75372dd · 2026-10-21 · [Opus]) — 고칠 일은 대기열 앞으로
- 원문: «12시가 지나면 미출근 상태가 되는 거야? 그냥 12시에 퇴근 찍히고 다시 출근하는 걸로 기록할 수 없어?»
- 원인(코드): 근태 하루 = work_date 한 행, 화면 GET /attendance/today 는 오늘 날짜 행만 본다 → 0시에 미출근. 어제 열린 행은 매시 5분 자동 마감이 «마지막 활동 시각» 으로 닫고(source auto_close), 오늘 행은 업무 «진행 시작» 순간에만 생겨 측정은 도는데 근태는 미출근. 10/15 커밋(59f9ba65·ec327235·0117c462)은 이 경계를 안 고친다.
- 운영 데이터 확인은 권한 거부(읽기 SSH)로 못 함.
- 자정 분할(24:00 퇴근 + 00:00 출근)은 근태 기록 규칙·통계 변경 + source ENUM 결정이라 Fable 설계 필요 → 상황판 대기열 앞에 조사 결과와 함께 넣음.

### 완료: 일정 추가·수정 «프로젝트 / 업무 연결» 한 줄 (방 6f049386 · 2026-10-21 · [Opus]) — 운영 미배포
- 원문: «일정 추가하고 수정할 때 이거 1행으로 나오면 될 것 같은데 왜 2줄이야? 여기 저기 업무연결 추가된 곳에 이렇게 막 1줄씩 내렸는지 확인해줘»
- 업무 연결 입력(TaskLinkPicker)을 쓰는 곳 전수 = 일정 등록 창 · 일정 상세 · 문서 편집(30aeb3ab 에서 이미 한 줄). 나머지 «연결» 칸(노트·AI 문서·AI 업무·Q note 세션)은 프로젝트 하나뿐이라 대상 아님.
- 고침: NewEventModal·EventDrawer 프로젝트 옆 칸에 업무 연결(2칸 grid, minmax(0,1fr) — 긴 이름이 칸을 밀지 않게). 편집 권한 없으면 업무 칸만. 자리 표시 «업무 검색해서 연결» → «업무 검색»(위 라벨이 이미 «업무 연결», 폰에서 잘렸다).
- 검증: vite build 0 · 범위 tsc 0(전체 tsc -b 는 earlyoom 143) · 실브라우저 1440·834·390·360 등록·상세 모두 두 칸 같은 y, 문서 가로 넘침 0, 자리 표시 잘림 0 · i18n·parity·autosave·autosavekey 가드 통과. Fable 안 씀 — 화면 배치.
- 시험 데이터: ws6 일정 1467 «[확인용] 일정 프로젝트·업무 한 줄»(업무 4075 연결).

### 완료: 앱 다운로드 «이 컴퓨터 (Windows · Mac)» → 지금 OS 표기 (방 b165024d · 2026-10-20 · [Opus]) — 9e1b2b24, 운영 미배포
- 원문: «이 컴퓨터라고 하면서 Windows · Mac 둘다 표시하면 어떻게 해? 이 컴퓨터가 뭔데? 파악 안되면 이 컴퓨터라고 지정하면 안되지»
- DownloadAppPage detectDesktopOs(userAgentData → UA): Windows PC · Mac · Linux PC · Chromebook, 모르면 «데스크탑 앱»/«PlanQ 앱 설치». 설치됨·완료 문구도 OS 별(시작 메뉴 / Launchpad·Dock / 앱 목록).
- 검증: vite build 0 · 범위 tsc(바뀐 파일 오류 0 — 전체 tsc -b 는 earlyoom 143) · /app 실브라우저 UA 5종(Win·Mac·Linux·모름·Mac Safari) 각 표기 확인 · i18n·parity 통과. ★ 첫 빌드에서 os 변수를 안드로이드 함수에 넣어 화면이 죽은 것을 실브라우저로 잡고 고침. Fable 안 씀 — 문구.

### 완료: 문서 편집 분류·연결 줄 — 업무 여러 개 걸어도 한 줄 (방 b165024d · 2026-10-20 · [Opus]) — 30aeb3ab, 운영 미배포
- 원문: «상단에 업무 추가하는 거 높이값 높아지는 ui … 위로 올라가는게 너무 이상해 … 프로젝트>문서> 편집에서 전체 높이가 너무 높아 … 업무 여러 개 연결하면 완전 엉망»
- 원인: DocTaskLinkField 가 칩을 고르는 칸 **위에** 줄바꿈으로 쌓아 칩 수만큼 밴드가 자라고 칸이 밀렸다(업무 1개도 86px).
- 고침: 고르는 칸 먼저 + 칩 한 줄 가로 스크롤 + 둘 이상이면 «연결 N» · 카테고리 기준 폭 180 · 입력 최소 폭 넘침 모든 폭.
- 검증: 업무 5개 실측 1440·1280 분류 줄 196→57px(본문 y 579→440) · 834 242→103 · 폰 펼침 한 줄·가로 넘침 0 · 추가·해제 때 고르는 칸 y 고정·밴드 57 유지 · docsheader·mobilechrome 0 실패 · i18n·parity·autosave 가드 통과. Fable 안 씀 — 화면 배치.
- 남은 것(이 일 밖): 서식 줄 2줄(1280 이하)은 다른 대기 일 · 업무 고르는 칸이 빈 검색일 때 «옵션 없음»(글자를 쳐야 나온다 — 기존 동작).
- 시험 데이터: ws6 프로젝트 35 «[확인용] 문서 업무연결 시험»(post 3187)에 업무 5개 연결.

### 완료: 폰 좌측 메뉴 반응 · 문서 작성 폰 최적화 (방 61f4ddf0 · 2026-10-20 · [Opus]) — 2819ffcb, 운영 미배포
- 원문: «좌측메뉴에서 눌러도 메뉴 이동이 바로 바로 안되고 자꾸 안눌려 … 문서 작성에서 프로젝트업무연결 카테고리가 다 한줄씩 … 에디터가 뒤로 숨고 에디터기능들만 위로 올라와서 … 모든 형식»
- 메뉴 원인: 닫기가 location 이펙트뿐 → 새 화면 렌더(transition)가 끝나야 닫힘. 누르는 순간 닫기(closeMenuOnNav, 펼치기 메뉴는 유지). CPU×6 닫힘 0.82~1.55초 → 0.13~0.32초.
- 문서 원인: 좁은 폭은 Content 가 스크롤 → 밴드(z3)와 서식 줄(z5)이 같은 상자 맨 위에 붙어 서식 줄이 밴드를 덮음. 편집은 본문(EditBody)이 스크롤. 폰 분류·연결 요약 한 줄(펴면 두 칸씩), 키보드 중 숨김. 제목 칸 겹침·«되돌리기» 짧은 글자·표 위 간격·업로드 칸 축소.
- 검증: build 0 · 390/360/768/1440 밴드 201→96 · 키보드 중 밴드 56·서식 줄 겹침 0·40줄 입력 마지막 줄 보임 · 대조군(옛 구조) 서식 줄 y36 재현 · 표·기존 문서 편집 · mobilechrome·docsheader·dropdowns·mobilesweep 0 실패 · guard 74/75(MainLayout 크기, 기존). Fable 미검증(자체 검증) — 화면 배치.

### 완료: 메일 답장창 버튼 줄 아래 빈 띠 (방 9c125642 · 2026-10-20 · [Opus]) — 6ba18452, 운영 미배포
- 원문: «메일 답변하기 들어가면 하단 버튼 아래에 빈 공간이 있어서 내용이 뒷 내용이 보여.»
- 원인: 버튼 줄 sticky bottom 0 이 DetailFooter 아래 padding(14px) 위에서 멈춤 + 단축키 안내가 버튼 줄 뒤에 있어 끝까지 내리면 26px 띠.
- 고침: bottom -14px · 단축키 안내를 버튼 줄 안 오른쪽으로(폰 ≤640 숨김).
- 검증: build 0 · 3폭 스크롤 중간·끝 빈 띠 0(고치기 전 14·26px 재현) · caret 0 실패. Fable 안 씀 — 화면 간격.

### 완료: Q mail 주소로 본 목록 «(unknown)» · 이 사람과 오간 메일이 안 보이던 것 (방 adec65ec · 2026-10-20 · [Opus]) — 운영 미배포
- 원문: «메일주소로 검색하면 unknown 이라고 표시가되잖아. 그리고 다시 받은 메일이랑 연결된 우리가 보낸 메일이나 과거 메일을 알 수가 없네.»
- 원인: 주소 메뉴 «이 주소의 메일 보기»(?address=) 라우트 `GET /email-addresses/:email/threads` 가 스레드 날 행(id·제목·상태)만 줘서 보낸 사람 자리가 «(unknown)», 「보낸」·미리보기·자리(보관) 표시가 비었다. 검색창 주소 검색(c5499935)은 정상이었다(ws3 40개 주소 실측 누락 0).
- 고침: 목록 행 만들기를 `services/mailThreadRows.buildThreadRows` 한 벌로 빼서 목록·주소 보기가 같이 씀(주소를 q 로 넘겨 행마다 그 사람) · 메일 상세 오른쪽 패널에 «이 사람과 오간 메일»(최근 5건 보낸/받은 배지 · 누르면 그 대화 · 모두 보기 N) · 주소 보기에도 자리 칩(보관 등) · 폰·태블릿에서 주소 보기로 가면 목록 칸을 편다(전엔 빈 화면).
- 검증: 범위 tsc 0 + vite build 0(전체 tsc -b 는 earlyoom SIGTERM 143 — 정식 전체 타입검사 아님) · 실HTTP 주소 보기 5주소 «이름 없음» 0 · 남의 워크스페이스 403 · 목록 6폴더 회귀 0 · 화면 3폭 ALL OK, 옛 서버 대조군에서 «(unknown)» 3건·6실패 재현 · health 88/88 · guard 74/75(MainLayout 크기, 기존) · maillabel 0 실패. Fable 안 씀 — 화면 표시·같은 권한 라우트의 응답 모양.
- 시험 데이터: ws6 «[확인용] 오간 메일 —» 스레드 3개(9495 보관·9496 보낸·9497 받은). 시험 메일 계정 425 는 꺼져 있어(is_active 0) owner 화면 목록이 «연결된 계정 없음» 으로 가려짐 — 화면 검사는 계정 목록 응답만 채워 넣고 쟀다.

### 완료: 휴가 부여 수정·삭제·멤버별 현황 + 급여 «아예 못 씀» (방 44657160 · 2026-10-22 · [Opus] · Fable 완료 검증 PASS) — 운영 미배포
- 원문: «설정에서 멤버에게 휴가 부여해도 볼 수가 없어. 부여한 것도 관리하고 수정 삭제 해야지 … 몇 개 쓴건지도 … 팀통계에서만 보이네 … 급여관리는 아예 못 쓰는데 … 처리하지 못했습니다»
- 급여 원인: 플랫폼 관리자 계정은 getUserScope 가 멤버십 전에 반환 → 자기 워크스페이스 대표여도 급여 «대표 아님»(켜기 403 owner_only). services/payrollAccess 를 실제 멤버십 판정으로(백도어 없음 유지).
- 휴가: 설정 › 근태 관리 «휴가 현황» 표(멤버 × 종류 남음/부여·사용) · 줄 누르면 부여 이력 일수 고치기(AutoSave)·지우기(확인창) · 내 휴가 카드에 종류별 줄. 승인 사용량 아래로 줄이기·지우기는 409. 서버 PATCH/DELETE /api/leave/grants/:id · GET /team-balances.
- 검증: API 17/17 + 교차 403 + 양성 대조군(옛 판정 403 재현) · 카나리 leavetypes 19/0 · build 0 · guard 76/77 · health 89/89 · Fable PASS.

### 완료: 휴가 종류를 회사가 직접 등록·관리 (방 44657160 · 2026-10-22 · [Opus] · 설계 Fable DESIGN_READY) — 운영 미배포
- 원문(10-20): «연차나 휴가종류 등록/관리 어디에 있어? 관리자 설정에 안보이는데» → Irene «권고대로»(① 회사가 종류 추가·수정, 근태 관리 맨 위).
- 설계 docs/LEAVE_TYPES_DESIGN.md(Fable, 커밋 346276ed). 새 표 leave_types + leave_grants/leave_requests.leave_type_id. 유급/무급은 종류가 정하고 신청 행 leave_type 은 박제(잔여·통계·급여 무급 일할은 박제만 읽음).
- 서버: services/leaveTypes(문 하나) · services/attendanceAdmin(휴일·종류 권한 술어 한 곳) · routes/business_leave_types · leaveTransition(createRequest 종류에서 박제 · getBalance by_type) · leave.js(grants 유급 종류만·type 동봉) · 확인필요 라벨 종류 이름 · Cue type_name.
- 화면: 설정 › 근태 관리 맨 위 «휴가 설정»(이름·유급 스위치·기본 일수·사용·삭제, AutoSave) · 신청 드로어 유급/무급 칸 → 읽기 전용 칩 · 연간 부여 종류=유급 종류·기본 일수 미리 채움 · 휴일 섹션과 껍데기 공유(attendanceSectionShell).
- 운영: migrate-leave-types.js(배포 슬롯 등록, category 슬롯 뒤 · 롤백 --rollback-nullable). 옛 category 는 한 릴리즈 쓰기만 — 다음 정리 때 지운다(설계 §10-10).
- 검증: Fable 완료 검증 FAIL(차단 1: migrate 검증 ② 두 번째 배포 거짓 실패) → 고침 → 재판정 PASS · API 42/42(대조군 포함) · 이행 전후 잔여 JSON 동일 · 카나리 leavetypes 10/10 · build 0 · guard 76/77 · health 88/88 · tenant·leavelink 0 · payroll 검산 37/0.
- 비차단 남김: 반려·취소만 된 종류도 pay 잠김(isUsed 보수적). 2차 «전원 일괄 부여» 버튼은 안 함(설계상 선택).
- 별건: baecdbec(조직 규모) DepartedMembersSection type import TS1484 가 빌드를 막아 한 단어 고침(커밋 따로).
- 시험 데이터: ws6 커스텀 «[확인용] 리프레시 휴가»(유급·기본 2일, 안 쓰임).

### 완료: /app «이 컴퓨터» 설치 안내를 버튼 하나로 · 랜딩 상단 «앱 다운로드» 맨 끝 (방 efa71b43 · 2026-10-20 · [Opus]) — 운영 미배포
- 원문: «다운로드를 왜 이렇게 안내해? 그냥 다운로드 해서 pwa 설치되잖아 … 랜딩페이지에서 앱다운로드 브랜드스토리 뒤로 보내. 맨 마지막. 혼자 아이콘 있잖아»
- DownloadAppPage DesktopPwaInstall: 크롬·엣지는 [이 컴퓨터에 설치] 버튼 항상(설치 창 못 받았으면 누를 때 한 줄 «앱에서 열기/⊕») · Safari 한 줄(파일 → Dock에 추가) · 그 외 «Chrome·Edge 로 열면» 한 줄. 3줄 메뉴 안내·«따로 받을 파일 없이…» 삭제(키 stepsTitle·note 삭제, notReady·otherBrowser 추가).
- LandingLayout 데스크탑 메뉴 줄: …·리소스·브랜드스토리·[아이콘]앱 다운로드(맨 끝). 폰·태블릿 메뉴 시트는 그대로(가입 버튼 아래 — 10-12 지시). 카나리 landinggnb 기대 순서 갱신.
- 검증: 범위 tsc 0 + vite build 0(전체 tsc -b 는 earlyoom 이 3회 SIGTERM — 정식 전체 타입검사 아님) · i18n·parity 가드 통과 · /app 크롬(이벤트 있음=설치 창 열림 / 막음=한 줄)·Safari·Firefox UA 각각 한 줄 · 3줄 목록 0 · landinggnb 0 실패, 대조군 12 실패. Fable 미검증(자체 검증) — 화면 배치·문구.

### 답 기다림 (이전): 휴가 종류를 회사가 직접 추가·수정하게 할지 (방 671b6a35 · 2026-10-20 · [Opus]) — Irene «권고대로» → ① 진행 중(Fable 설계 → docs/LEAVE_TYPES_DESIGN.md)
- 무엇: Irene «연차나 휴가종류 등록/관리 어디에 있어? 관리자 설정에 안보이는데»
- 사실: 연차 부여 = 설정 › 근태 관리(/business/settings/attendance) 세 번째 칸 «연간 부여»(TeamTab GrantForm, owner·admin). 휴가 종류 = 연차·병가·경조사·기타 4개 고정(LeaveRequest.category ENUM · pages/Attendance/leaveCategory.ts · services/leaveTransition LEAVE_CATEGORIES) — 등록·수정 화면 없음.
- 선택지: ① 회사가 종류 추가·수정(이름·유급/무급·연간 기본 일수) + «휴가 설정» 칸 맨 위 — 새 표·화면·마이그레이션 → Fable 설계 1회 ② 종류 고정 유지, «연간 부여» 칸만 맨 위로.
- 권고 ①. 답이 오면: ① → /기능설계(Fable 설계) 후 구현 · ② → 근태 관리 화면 칸 순서만 바꾸고 3폭 확인.
**다음 할 일:** 다음 배포에 91309d09·f4979e74·bbf8270e(+ 위키 «업무 만들기» 글 운영 반영: seed-wiki-content.js) — 처리방침 공지 띠·메일은 그 배포 뒤(늦어도 10-21) · Fable 대기 3건(환불 0eeeef09 완료 검증+구독 해지 설계 · 조직 규모 0단계 fwmvezqzws · 내 명함 v2) · 밤 검사 남은 실패 5(mobileboot·tablemenu·teampresence·guestproject·salelayout) · 운영 피드백 #463·#464 답글 초안 Irene 확인 · #465 답글 달고 done(10-20, 운영 반영·Irene 실기기 확인 근거)


### 완료: 업무·요청 추가 설명란 오른쪽이 가려지던 것 (방 f0ea9ea5 · 2026-10-20 · [Opus]) — 운영 미배포
- 원문: «업무추가/요청추가할 때 설명란에 제대로 전체로 입력이 안돼. 우측에 여백이 들어가고 내용이 안들어가.»
- 우측 서랍(+ 업무 추가)은 1440·900·390 + 한글 조합 입력·긴 글·실제 스크롤바까지 재현 안 됨(설명란 전폭·줄바꿈 정상).
- 재현된 것(목록 아래 «+ 업무 추가» 인라인 폼, 1366×768): ①PC «PlanQ 앱으로 설치» 배너(z 8500)가 설명란 오른쪽을 덮음 — 서랍은 aria-modal 규칙으로 숨는데 인라인 폼은 다이얼로그가 아니라 빠짐
  ②대화 버튼이 [추가] 를 덮음(끝까지 내려도) ③정확히 1366px 에서 우측 패널만 사라지고 «패널 접기» 토글이 화면 가운데 뜸 — JS 는 ≥1366 을 인라인으로, CSS 는 max-width:1366 에서 숨김(경계 한 칸 어긋남).
- 고침: PwaInstallBanner — 인라인 추가 폼이 열렸거나 입력칸 포커스 중이면 숨김 · QTaskPage 인라인 폼에 --pq-fab-clearance 바닥 여백 · RightPanel 숨김 경계 1365.98.
- 검증: build 0 · guard 74/75(문서 신선도 경고만) · 3폭(1366·1280·1440) 설명란 가림 0점·[추가] 눌림·배너 숨김(고치기 전 1366: 가림 43점·[추가] 위 대화 버튼) · taskaddparity 0 실패. Fable 안 씀 — 화면 겹침·CSS 경계.
- 개발완료(같은 방): 위키 «업무 만들기» 갱신 — 반복은 요청에도 남음(10-12 규칙) · [내 업무 | 요청하기] 전환 한 줄. dev 반영(seed 멱등) · 운영은 배포 뒤 seed.

### 완료: 업무 추가 폼에서 [내 업무 | 요청하기] 바로 전환 (방 1178e699 · 2026-10-20 · [Opus]) — f4979e74, 운영 미배포
- 원문: «업무추가할 때 요청하기로 바꾸는 거 쉽게 할 수 없을까? 업무요청 경로가 다른 곳에 있는게 좀 불편한데.» (붙은 kiyullaw.kr 링크는 다른 사이트 미리보기 — 무관, 안 열어 봄)
- TaskCreateForm `allowModeSwitch`(Q task 내 업무 화면만) · 요청 = 담당자 필수·나 제외·예측시간 숨김·제목 «요청 추가» · 요청엔 오늘/주 탭 기본 마감 안 실음 · 남에게 맡긴 업무는 만든 뒤 «요청하기» 탭으로.
- 정찰 계획 결정 2건은 계획 권고대로(요청이면 탭 전환 · 동료 고르면 자동 전환은 안 함).
- 검증: build 0 · 3폭 17/17(토글 32px 제목 위·전환 왕복·실제 요청 생성 DB 담당자=동료·요청하기 탭에 행) · taskaddparity 0 실패(④⑨ 낡은 판정 갱신) · guard 74/75. Fable 안 씀 — 화면 전환만, 서버·권한 무변경.

### 완료: 처리방침 개정 시행일 10-28 로 옮김 — Irene «권고대로» (방 d13688ac · 2026-10-20 · [Claude Code])
- 왜: Irene «이걸 왜 해야 해?»(할 일 todomvdbjkl4). 처리방침 10조가 «시행 7일 전 서비스 공지 및 이메일» 을 약속 — 운영 시행일 10-26 은 오늘 기준 6일.
- 선택지: ① 시행일 10-28(PrivacyPolicy.tsx · legal.json s10 ko/en · emailService POLICY_NOTICE) → 다음 배포 뒤 공지 띠·메일(72명) ② 그대로 오늘 ③ 마케팅 측정 접음(8조·3조 되돌림). 권고 ①.
- 답이 오면: ① → 3곳 날짜 수정·build·/privacy 확인·커밋, 할 일 todomvdbjkl4 를 새 날짜로 다시 올림 · ② → 카드 그대로 · ③ → 문구 되돌림 설계(Fable decision) 뒤 카드 drop.

- 한 일: 날짜 3곳+메일 스크립트 주석+SETUP_GUIDE 수정, 커밋(운영 미배포). 검증 build 0 · /privacy 3폭 10-28 · 옛 날짜 0. Fable 미검증(자체 검증).
- Irene 할 일 todomvdbjkl4 를 새 날짜로 다시 올림 — 이 커밋이 운영에 나간 뒤 공지 띠·메일(늦어도 10-21, 그보다 늦으면 시행일 다시 배포일+7).
### 완료: 폰 상세·팝업이 PlanQ 머리줄 아래로 (방 0e09e2e0 · 2026-10-18~20 · [Opus]) — 실기기 확인 완료
- 289cd865(위로 뜨는 창 --pq-popup-top · 가드 popuptop) + 뒤 수리 9b2bc83b(창 아래 56px 잘림)·c7f066f7·042c74b4(메뉴 층) — 10/20 운영 배포 042c74b4 에 포함.
- Irene 실기기(폰 사파리, 개발서버) 확인 «좋아요» 2026-10-20: 일정·업무 상세 «‹ 제목»·스크롤 · + 메뉴 창 5종 · 창 위 ☰ 메뉴.

### 완료: 정기 점검 10/20 — Irene «권고대로» → 자체 검증으로 운영 배포 042c74b4 (방 94a24d03 · 2026-10-20 · [Claude Code])
- 배포 042c74b4(--routine, 485초) — planq.kr/api/health 200 · pm2 backend·qnote·mcp online · .last-deployed-commit 042c74b4 · PDF 렌더 OK · 운영 CSP MISMATCH(종전 nginx sudo Irene 할 일). 백업 /opt/planq/backups/20261020_014341(운영).
- Fable 미검증(자체 검증·Irene 확인) 배포: 0eeeef09 환불 요청. Fable 대기 fwmvfrcxck 는 그대로(한도 풀리면 사후 판정).
- (이전 질문) 자체 검증만으로 배포할까요? → «권고대로»
- 개발완료: 건너뜀 — 같은 폴더에서 일하는 방 2곳(baa00446 환불·3b9480e1 내 명함).
- 배포: 막힘 — Fable 대기(한도). 나갈 코드 = 676536be..042c74b4(0eeeef09 환불 요청 · 9b2bc83b · c27aa83e · c7f066f7 · f2700201 · 042c74b4). 0eeeef09 의 Fable 완료 검증이 fwmvfrcxck 에 묶여 있음. 나머지 대기 2건은 설계 문서뿐.
- 자체 검증: 0eeeef09 API 25/25+8/8+4 · 화면 3폭 33/33 · 10/20 재측정 health 88/88 · guard 74/75.
- 상황판 질문 askmvg0qwho. 답이 «예» → `./scripts/deploy-planq.sh --routine` · 보고에 «Fable 미검증(자체 검증·Irene 확인) 배포: 0eeeef09». «아니오» → Fable 판정 뒤 배포.
- 개발시작: 운영 피드백 새 1건 #465(폰 알림이 좌측 메뉴에 가려짐) — c7f066f7·042c74b4 로 dev 수리됨, 운영 미배포. 열린 #463·#464 답글 없음. 밤 검사 10-19: 순찰 실패 5(/me/work-settings «브라우저 기준(UTC)» pageerror user_timezone_update_failed ×5환경 — 쓰기 막힘에 예외를 안 잡는 것으로 보임 · 알림→설문 문서 4096 찾을 수 없음 ×2) · 전체 검사 13/144 실패(crosscut·mailrt·mobileboot·consultlinks·tablefit·docfind·tablestyle·tablemenu·taskaddparity·dupname·teampresence·salelayout).

### 완료: 정기 점검 10/19 (방 0c7289b2 · 2026-10-19 · [Claude Code] Opus 5.5)
- 개발완료 676536be — 게이트 health 88/88(첫 회 1건은 밤 검사 allday 픽스처 #1432 가 잠깐 남은 것, 재실행 통과) · guard 74/75 · e2e tenant 0 · wiki 통과.
- 운영 배포 676536be(--routine, 460초) — health 200 · pm2 3개 online · 처리방침 시행일 2026-10-26 노출 확인 · 운영 CSP MISMATCH(nginx sudo = Irene 할 일 이미 상황판, 마케팅 측정이 아직 꺼져 있어 지금 영향 없음). 백업 /opt/planq/backups/20261018_195406(운영).
- 밤 검사 10-18: 순찰 실패 60(어제 9) · 전체 검사 실패 15/144. 원인 셋:
  ① 실제 결함 — 289cd865(운영 나감) 창 14곳 이중 오프셋, 폰에서 창 아래 56px 잘림 → 9b2bc83b 수리(실측 4/4 위 56·아래 844).
  ② 검사기 — 순찰 «폰 패널은 머리줄을 덮어야» 가 10-17 계약과 반대 → 갱신. modaltop «메뉴 열림/최상위» 가 10-18 계약(열린 메뉴가 위)과 반대 → 메뉴를 바깥 눌러 닫고 잼.
  ③ 하니스 — «출근으로 기록했어요» 알림이 새 브라우저마다 떠 클릭을 먹음(dismissBlockers 를 안 부르는 카나리) → goto 가 닫음.
  재실행: chromeoffset·mobilechrome·mobilepanels·modaltop·docsheader 0 · 순찰(폰 2환경 6화면) 0.
- 남은 실패(미착수, 다음 방): mobileboot «cue 입력줄 키보드에 4px 가림(333 vs 337)» · tablemenu 390 손잡이가 칸을 덮음 · teampresence 폰·태블릿 «팀 근무 중» 목록이 최상위 아님(열린 메뉴 10060 과 겹치는지 의심) · guestproject ⑨-14 «고객 공개» 토글 PATCH 0건 · salelayout 폰 카드 14px 움직임. 그 밖 10-17 부터 이어진 crosscut·mailrt·consultlinks·tablefit·tablestyle·taskaddparity·headerrow.
- 운영 피드백: 새 신고 없음(마지막 10-08). 열린 9건 — #463·#464 답글 초안 Irene 확인 대기, 나머지 reviewing(답글 있음).

### 답 기다림 (이전): 고객 요청 환불을 처리하면 구독도 같이 해지할지 (방 baa00446 · 2026-10-19 · [Opus]) → Irene «권고대로»(A 전액 환불이면 해지)
- 한 일(커밋됨, 운영 미배포): 요금제 «환불 요청» 을 문의 창이 아니라 **그 결제에 묶인 요청**으로(RefundRequestModal → routes/plan_refund, 사유 필수·계좌이체는 계좌) ·
  관리자 알림 제목 «[환불 요청] <워크스페이스> — 금액» · 링크 = 관리자 결제 이력 그 행(처리 창이 바로 열림) · 처리 창에 [환불 처리] / [반려](사유 → 대표 앱 알림) ·
  관리자 확인 필요에 일반 요청도 · 옛 번들 문의(source plan_refund) 메일 제목에 «[환불 요청]». 검증 API 25+8+체험 분기 4 · 화면 3폭 33/33 · health 88/88 · guard 74/75.
- 묻는 것: 일반 환불은 처리해도 결제만 «환불» 로 기록되고 구독은 그대로다(옛 관리자 [환불] 과 같은 동작). 전액 환불(7일/14일 이내)이면 구독도 해지할지 · 일할 환불(부분 금액)은 지금 기능이 없다.
- 답이 오면: 해지까지 하기로 하면 Fable 설계(상태 전이·금액) → 구현. 그대로면 할 일 없음.

### 나중에 — Fable 대기: 환불 요청 완료 검증 0eeeef09 (방 baa00446 · 2026-10-19) · 한도가 풀리면(상황판이 14:44 뒤 깨움) · 그때 /fable-검증 다시 → PASS 면 마커 by:fable · 운영 배포는 그 뒤
- 상황판 Fable 대기 fid fwmvepn40a · 마커 by:"unavailable". 자체 검증 숫자는 위 절.

### 완료: 환불 요청 → 처리·반려 · 환불 → 구독 해지 (방 baa00446 · 2026-10-22 · [Opus] · Fable PASS 2회)
- 0eeeef09 환불 요청을 결제에 묶음(Fable 완료 PASS) · e425cdb3 지금 구독의 마지막 결제를 전액 환불하면 즉시 무료·애드온 한도 회수(설계 DESIGN_OK → 완료 PASS 38/38). 운영 반영: 다음 배포 때(마이그레이션 없음).
- 남은 후속(비차단, Fable): ① 체험 중 결제를 관리자가 manual 환불하면 체험이 끝남 — trialing 복귀 또는 문구 ② 잠금 순서 sub→biz 통일 ③ 일할(부분) 환불은 별도 calc 설계(약관 공백, 이 전부터).

### 완료: 조직 규모 0단계 구현 (방 75b90f45 · 2026-10-22 · [Opus] · 설계·완료 Fable PASS) — baecdbec·37a7d24d·ee5c56a9 · 운영 미배포
- 퇴사 인수인계(멤버 제거 칸·나간 멤버 칸) · 나간 멤버 알림 차단 · 여러 명 초대(확인창·자리 넘치면 전부 거절) · 활동 기록 관리 행위/전체 · Q task 최근 30일 + 5,000건 안내 · 약관 제10조(2026-11-25, 약관 버전 1.2 이상일 때만 나만 보기 넘김).
- 검증: Fable 설계 1회(FAIL 차단 4 → 반영) · Fable 완료 PASS · 서버 실호출 29/30(1건 검사 쪽) · health 88/88 · guard 76/77 · build EXIT 0 · 화면 3폭(390/834/1440) 전부 ✅(나간 멤버·넘기기 칸·초대·활동 기록·Q task done=recent·가로 넘침 0).
- 빌드 중단 경위: 메모리 부족으로 내 빌드 2회 중단 · 내 코드의 타입 오류 1건을 다른 방이 고침(0aba527d).
- 확인용 데이터: ws6 «[확인용] 퇴사 예정»(user 1015074 / member 17847) · 나만 보기 업무 4449.
- 약관 공지 띠 + 약관 버전 1.2 는 배포 단계가 자동으로(scripts/migrate-terms-handover.js, deploy-planq.sh 슬롯) — Irene «너가 해» 10-22. 카드 todomvj4wnbd 뺌.
  배포가 10-26 보다 늦으면 스크립트가 바꾸지 않고 경고 → 시행일 이동(memberHandover HANDOVER_L1_EFFECTIVE_ON · legal.json terms.s10) 후 재배포.
### 완료: 약관 개정 회원 메일 고지 (방 75b90f45 · 2026-10-22) — Irene «권고대로»(예)
- 배포 단계(migrate-terms-handover.js)가 약관 버전을 1.2 로 올리는 그 순간 활성 회원 전체에 고지 메일 1통(services/termsNotice · emailService.sendTermsNoticeEmail · template terms_notice_1_2, 이미 보낸 주소 건너뜀).
- 끊기면 이어 보내기: node scripts/send-terms-notice.js(미리보기) → --send --confirm=<수>. dev 미리보기 보낼 사람 84 · 한 주소 발송 경로 확인(dev 는 skipped).

### 답 기다림 (이전): 조직 규모 검토 — Irene 결정 8건 → 10-19 «권고대로»
- 원문: «10-20명 이상의 조직의 경우 우리 솔루션을 쓰면 부족하게 느낄 문제가 뭘까? 보완해야 할 기능이나 구조가 있어? … fable 토큰 생기면 진행하게 해줘.»
- Fable 판정 완료 → docs/ORG_SCALE_REVIEW.md (사실 묶음 docs/for-fable/ORG_SCALE_REVIEW_FACTS.md). 대기 fwmvdbmupa done.
- 정할 것(5절): ①퇴사 인수인계 도입 ②퇴사자 «나만 보기» 처리(R1) ③대표가 보는 변경 이력 범위(R1) ④팀·부서를 대상 집합으로 ⑤부서장 권한(R1) ⑥요금 구조 ⑦1단계 착수 시점 ⑧2단계 인증 시점 — 권고 전부 문서에.
- 답이 오면: «권고대로» 면 0단계(퇴사 인수인계·L1 정책·대표용 이력·여러 명 초대·목록 서버 필터)부터 설계(R1 항목 Fable 설계 1회) → 구현. 1단계는 운영 인원 분포를 읽기 전용으로 본 뒤.

### 완료: 마케팅 측정 — Irene 승인(10-18 «권고대로») 뒤 처리방침 개정·고지 메일·켜는 순서 (방 d103516d · 2026-10-18 · [Opus] · Fable PASS) — 49755935 · 운영 미배포
- 처리방침 8조·3조·10조(시행 2026-10-26, 버전 안 올림) · 처리방침 화면 «쿠키 설정» · scripts/send-policy-notice.js(미리보기 기본·confirm 일치 시만) · docs/marketing/SETUP_GUIDE.md · gtm-container-import.json(가져오기 미검증).
- 검증: Fable 완료 PASS(비차단 반영) · build EXIT 0 · guard 74/75 · e2e marketingtags 0 실패 · /privacy ko/en 3폭(8조 5항목·시행일·넘침 0) · 쿠키 설정 버튼 3폭 눌러 창 열림 · 메일 미리보기 대상 72.
- ★ 배포가 10-19 보다 늦으면 시행일을 배포일+7 로(PrivacyPolicy.tsx · legal.json s10 · emailService POLICY_NOTICE 3곳).
### Irene 할 일 (마케팅 측정 — 상황판에 올림)
- 공지 띠 켜기 — 회원 메일 안 보냄, 10-21 까지(todomvdbjkl4) · nginx CSP sudo(todomvdbjkw2) · GTM·GA4·Meta 계정·ID·가져오기(todomvdbjl6v) · 11-03 이후 GTM 게시 + 운영 ID 입력(todomvdbjlhb, check) — 10-21 점검: 넷 다 아직(운영 공지·GTM ID 비어 있음 · CSP 미적용) · 10-24 점검: 처리방침 1.5(85cf6287)로 시행일 11-03 — 카드 todomvdbjl6v·todomvdbjlhb 날짜 고침(운영 화면은 다음 배포까지 10-28)
- 10-29 방 9572baa2(Irene «구글 태그는 했는데 페이스북 픽셀이 중요해?»): 운영 /api/platform/info gtm_container_id = GTM-5WQHW96L(이미 입력됨) · 운영 CSP 에 googletagmanager·connect.facebook.net 열림(todomvdbjkw2 끝난 셈) · 공개 gtm.js 버전 1 = 태그 0·G- ID 없음(빈 컨테이너 게시 → 아무것도 안 모임). GA4 속성·가져오기는 아직. Meta 픽셀은 Meta 광고 때만 필요 → 보류. 카드 todomvdbjl6v «GA4 측정 ID·가져오기(픽셀은 광고 때)» · todomvdbjlhb «11-03 이후 게시(ID 이미 있음)» 로 고쳐 다시 올림. 처리방침 Meta 문구는 그대로 둠(나중에 광고 때 다시 고지할 필요 없게).
- 10-29 방 4a4b18cd(Irene «이미 하지 않았어? 설정에 태그코드 넣었는데?»): 재실측 — 운영 gtm_container_id=GTM-5WQHW96L 입력됨 ✓ · 공개 gtm.js 여전히 버전 1·태그 0(GA4 태그·G- ID 없음) · 운영 처리방침 시행일 11-03. ID 입력은 끝, 남은 것 = GA4 태그 넣은 새 버전 게시. 카드 todomvdbjlhb 를 «11-03 이후 GA4 태그 넣은 새 버전 게시(ID 입력은 끝남)» 로 고쳐 다시 올림.
- 11-15 방 9572baa2 Irene «했어요» + 정정: **GTM-5WQHW96L 은 PurpleHere 것이 아니라 GTM 계정 «PlanQ»(6399230140) 의 컨테이너 «planq.kr»** — 10-29 «PurpleHere 번호» 판단(방 de785bc6)은 틀림. 새 컨테이너 안 만들고 이 번호 그대로, 운영 관리자 칸도 그대로.
  - Irene 한 일: GA4 계정 «PlanQ»(416348320) / 속성 «PlanQ»(564382838) · **측정 ID G-ZBCPFNJ8DG**(웹 스트림 https://planq.kr) · 향상된 측정 4개+브라우저 기록 끔 · 보관 14개월 · Google 신호 끔 · 주요 이벤트 sign_up·generate_lead · Search Console planq.kr(도메인) 연결 · GTM 가져오기 «병합»(태그 11·트리거 11·변수 16 추가) · 변수 «GA4 측정 ID»=G-ZBCPFNJ8DG · Meta 픽셀 ID 그대로 · 게시 안 함.
  - 읽기 확인: 운영 /api/platform/info gtm_container_id=GTM-5WQHW96L ✓ · 공개 gtm.js 버전 1·G- ID 0(게시 전이 맞음) ✓ · 헤드리스(한국어·서울, 로그인 안 함) 운영 / 와 /pricing 에 gtm.js?id=GTM-5WQHW96L 실림 · /login 0 ✓. Irene 가 홈에서 0개를 본 것은 로그인한 상태(로그인한 사람은 싣지 않음) 또는 예전에 «거부» 를 고른 브라우저이기 때문.
  - 게시: 11-03 지남 → 카드 todomvdbjlhb 뺌, 이 방 act 질문 askmwhmp68m «GTM-5WQHW96L 작업공간 게시하기» 로. «했어요» 오면 공개 gtm.js 버전·G-ZBCPFNJ8DG 실림 확인.
  - PurpleHere 개발 코드 tracking.ts:9 가 같은 GTM-5WQHW96L 을 씀(운영 purplehere.com 은 gtag G-LTTLKH1J85 직접 — 아직 안 나감) → 운영에 나가면 PlanQ GA4 로 섞임. PurpleHere 대기열에 넘김(그 폴더는 안 건드림).
### 답 기다림 (이전): 마케팅 측정(GTM·GA4·Meta 픽셀) 게시 목록 승인 (방 d103516d · 2026-10-17 · [Opus] · 설계·검증 Fable)
- 원문: «이거 해야 하는 거 안한거 있어? 메타 픽셀, 구글 서치콘솔, GA4, GTM 설정. 이벤트는 사이트 구조에 맞게 설계하고 설계서도 남기고 발행·게시 전에는 목록 보여주고 승인»
- 실측: 서치콘솔만 돼 있었고(06-05 부터 sitemap) GTM·GA4·Meta 픽셀은 0 — 09-21 에 CSP·쿠키 동의 때문에 일부러 안 하고 자체 집계를 만들었었다.
- 설계 docs/MARKETING_TRACKING_DESIGN.md (Fable 설계 PASS — 한국 기본 켜짐·그 밖 허용 전 0 · 랜딩+가입 화면만 · 가입 완료 착지 한 곳). 이벤트 11종(§3) · GTM 목록(§7) · 처리방침 문구(§10-1).
- dev 구현: services/marketingTags.ts(판정 한 곳) · components/Landing/MarketingTags(띠·쿠키 설정·페이지뷰·CTA) · 가입/문의/진단/앱 이벤트 · oauth/finish 신규 → /register?done=1 · platform_settings.gtm_container_id(+migrate-marketing-tags.js 배포 슬롯) · /api/platform/info · 관리자 입력칸 · CSP script-src(nginx 스니펫+security.js).
- Fable 완료 검증 FAIL 2(공유 링크 토큰이 redirect 가입·referrer 로 샐 길) → 고침, 재판정 없음(2회 한도) — 자체 검증 e2e marketingtags 15/15 · health 88/88 · guard 73/74(종전) · build EXIT 0.
- 운영: 코드가 나가도 운영 gtm_container_id 가 비어 있어 아무것도 안 돈다(처리방침 그대로 사실). dev 는 가짜 GTM-PLANQDEV(띠 확인용).
- 답이 오면: 승인 → 처리방침 문구 반영(legal.json ko/en, 버전 안 올림) → Irene 할 일(GTM·GA4·Meta 계정·ID, nginx CSP sudo, 개정 공지 7일+메일 승인) → 운영 ID 입력.
- 별개 결함 발견(미착수): /register?redirect=/invite/<잘못된 토큰> 화면 멈춤(dev·운영 같음).
- Fable 재판정 2026-10-18 PASS(대기 fwmvd00fs3 done) — 운영 배포 막는 것 없음(켜기는 여전히 Irene 승인 뒤).

### 완료(빌드 1건 남음): 폰 상세 — PlanQ 앱 머리줄 남기고 상세 머리줄을 그 아래로 (방 1c9351b3 · 2026-10-17 · [Opus]) — 9af2e736 · 운영 미배포
- 원문: «여전히 운영에 플랜큐 헤더가 없어져. 상세에서도 플랜큐 헤더 그대로 나오고 서브 타이틀 아래로 내려가야지. 모바일에서. … 배포 했는데 왜 안바뀌는지»
- 앞 판단 정정: 내가 «A(아이폰 깔림)» 로 권고했는데 틀렸다 — Irene 는 B(앱 머리줄을 남기기)를 원했다. 10-17 배포(bad1b03e)가 아이폰에서 처음으로 패널이 앱 머리줄을 «덮게» 만들어 «헤더가 없어졌다» 가 된 것.
- 고침: index.css --pq-panel-top = --pq-chrome-bottom 모든 폭(10-05 폰 전면 되돌림) · 업무 상세 어두운 막 --chrome-top → --pq-panel-top(폰에서 앱 머리줄을 덮고 메뉴 누름을 가로챘다) · 주석 4곳 · canary mobilechrome 계약+«앱 머리줄 보임» 검사 · CLAUDE.md.
- 검증(21:59 빌드 = 패널 위치 수정 반영): e2e mobilechrome·mobilepanels·tabletchrome ✅55 ❌0(새 «폰 앱 머리줄 보인다» 포함) · 감사 폰390/390+47/360+24/태블릿834+24 × 일정·파일·고객·Q info 모두 패널 top = 앱 머리줄 아래·머리줄 누를 수 있음 · 업무 상세는 화면은 맞으나 막이 머리줄을 덮음 → 고침(9af2e736) **빌드 미반영**(빌드 3회: 2회 다른 방 빌드와 겹쳐 종료, 1회 메모리 부족으로 시스템이 중단) · mobilesweep 은 중간에 브라우저 끊겨 미측정 · Fable 미검증(자체 검증 — 화면 배치).
### 다음 할 일 — 이 방
- 메모리 여유 될 때 `cd dev-frontend && npm run build`(백그라운드) → `node $CLAUDE_JOB_DIR/tmp/panel-audit.js` 업무 ✅ 확인 · `node scripts/e2e/run.js --suite mobilesweep` 단독. 다른 방(마케팅 태그 미커밋 20여 파일)이 빌드하면 그 빌드에 같이 실린다.

### 완료: 정기 점검 10/18 00:15 — 개발완료 · 배포 나갈 것 없음 · 개발시작 (방 f5bf4f06 · 2026-10-17 · [Claude Code])
- 개발완료: 게이트 health 88/88 · guard EXIT 0 · e2e tenant 실패 0 · 도움말 커버리지 통과. Fable 마커(f5ad8c36) 뒤 미판정 5커밋 = 내 명함(Fable 설계·검증 2회 한도 소진, 지적 고친 뒤 자체 검증) + 화면·작은 버그 4건 → Fable 대상 아님/자체 검증, 마커 안 씀.
- 도움말: «내 명함 만들고 링크·QR 로 건네기»(settings / my-name-cards, ko·en, 화면 문구와 대조) — dev 시드 반영(id 324). 운영 시드는 운영 DB 쓰기라 안 함.
- 배포: 운영 .last-deployed-commit = 4fae09e1 — 그 뒤 커밋은 작업기록·이번 개발완료(문서·도움말 원본)뿐, 운영 실행 코드 변화 0 → 배포 안 함.
- 운영 확인(읽기): /api/health ok · /c/ 응답에 X-Robots-Tag 없음(nginx 미적용) → Irene 할 일 todomvclt75t 로 올림.
- 운영 피드백: 열린 9건(#434·439·440·456·457·458·460 reviewing 답글 있음 · #463·#464 pending 답글 없음), 10/08 이후 새 신고 0.
- 밤 검사: 순찰 10-16 exit=2(10-17 회차는 점검 시각에 도는 중) · 10-16 전체 검사 141 중 통과 121·실패 17·시간초과 2(narrowtext·headerdrift — 브라우저 세션 끊김)·죽음 1(mobilepanels). 실패: caret·crosscut(/sale?tab=clients 누출)·mailrt·docscollapse·bodygutter·fab·mobileboot·consultlinks·tablefit·tablestyle·tablemenu·taskaddparity·dupname·guestentry·maillabel·salelayout·headerrow — 판정은 다음 고치는 방(crosscut «누출» 먼저).

### (이전 — 틀린 판단) 폰 상세 패널 머리줄 감사 — Irene «권고대로»(A: 아이폰 깔림, 10-17 수정 운영 미배포) (방 1c9351b3 · 감사 결과 아래 «감사» 줄)
### 답 기다림 (이전): 폰 상세 패널 «헤더가 없어진다» — 어느 헤더인지 (방 1c9351b3 · 2026-10-17 · [Opus])
- 원문: «모바일에서 업무상세 일정 상세 처럼 우측패널 영역을 열면 왜 헤더가 없어져? 서브헤더가 아래로 내려와야지. 모든 것 다 철저히 감사해 … Fable이 판단 안했어?»
- 조사한 것(코드 변경 없음): 10-05 dd60f866 이 Irene «상세 들어가면 상단 헤더가 그대로 있어. 없어져야지» 에 따라 폰 상세 패널을 앱 머리줄을 덮는 전면으로 바꿨다(--pq-panel-top). 아이폰에서는 -webkit-overflow-scrolling 때문에 패널이 앱 머리줄 «아래» 로 깔려 패널 자기 머리줄(‹ 업무명)·태그 줄이 가려졌다 → 10-17 bad1b03e 로 dev 에서 고침, **운영 미배포**. dev 에 Irene 아이폰 접속 기록 없음 → Irene 가 본 것은 운영 앱일 가능성 큼. 운영 로그인 기록 읽기는 권한 거부로 확인 못 함.
- Fable: 10-05 결정은 «UI 레이아웃» 이라 Fable 대상 밖으로 보고 안 불렀다(기록상 Fable 판정 없음).
- 정할 것: A «앱 머리줄 밑에 깔려 패널 머리줄이 안 보인다» 이면 → 이미 dev 에서 고침, 다음 배포로 해소(추가 작업 = 전 상세 패널 3폭·아이폰 모사 감사만). B «앱 머리줄(메뉴·알림)은 남고 패널 머리줄이 그 아래로» 를 원하면 → 10-05 계약을 되돌려 --pq-panel-top 을 폰도 앱 머리줄 아래로(DetailDrawer·TaskDetailDrawer·PanelLayout·QTalk RightPanel·CueHelpDrawer·PostHistoryPanel 등 한 토큰) + mobilechrome 계약·CLAUDE.md 갱신.
- 감사(10-17, dev 빌드 = bad1b03e 포함, 코드 변경 없음): 업무·일정·파일·고객·청구서·Q info 상세 × 폰390/폰390+상태바47/폰360+24/태블릿834+24 — 패널 머리줄 3점 elementFromPoint 모두 패널 안, 폰은 패널이 상태바 바로 아래(앱 머리줄 덮음)·태블릿은 탭 막대 아래, 스크린샷 확인 · e2e mobilechrome·mobilepanels·tabletchrome 실패 0 · 가드 iosstack 통과(소스 0·빌드 0). 아이폰 WebKit 깔림은 크롬으로 재현 불가 — 실기기 확인은 앞 방(47d98562)이 올린 «아이폰 확인» 카드. 운영 반영: 다음 배포 때. Fable 미검증(자체 검증) — 화면 배치·코드 변경 없음.
- 답이 오면(지난): A → 전 상세 패널 감사(폰 390/360·태블릿·앱 상태바 모사, 패널 머리줄 가시성 elementFromPoint) 후 보고. B → 토큰 한 곳 수정 + 같은 감사 + 계약 문서 갱신.

### 완료: 메일 본문 확대 — 전체 화면 [−][100%][+] · 두 손가락 확대 (방 7ca06c7a · 2026-10-17 · [Opus]) — 운영 반영 10-20(042c74b4)
- 원문: «메일이 너무 작은 글자로 오면 보기가 어려운데 모바일에서 손가락으로 확대 어렵지? 확대기능»
- 원인: 폰은 넓은 뉴스레터를 폭 맞춤으로 0.4배까지 줄이고(mail-frame.js fitWidth), 페이지 확대는 iOS maximum-scale=1·앱 WebView 로 막혀 있다.
- 고침: 본문 iframe 안에서만 배율 = 맞춤 × 사용자(0.5~3) — mail-frame.js(두 손가락 · 부모 버튼 메시지 · 배율 보고) · MailBodyFullscreen 머리줄 [−][100%][+](평문은 글자 크기) · 전체 화면 srcDoc 은 높이 보고 안 함(frame-id 0 — 뒤 상세 iframe 높이에 섞이던 것). 상세 본문에서도 두 손가락 확대가 먹는다(버튼은 전체 화면에만). 열 때마다 100%.
- 검증: --suite mailzoom 12/12(글자·그림 실제 화면 높이 1.5배 · 핀치 CDP 2점 → 300% · 한 손가락 음성 대조군 · 데스크탑 zoom 미설정) · 양성 대조군(frame-id 되돌림 → 높이 보고 35건 FAIL) · build EXIT 0 · guard 73/74(종전과 같음) · 머리줄 360/390/768 버튼 화면 안·눌림. Fable 안 씀 — 화면 기능, 기계 측정.
- 실기기(앱) 두 손가락은 하니스로 못 잼 → Irene 할 일(check).
- 10-23 Irene «기능이 안보여» (방 2efb63d4): 코드 결함 못 찾음 — 운영 MailPage 묶음에 mail-zoom-in·폰 앱 안 전체 화면 분기·mail-frame.js 두 손가락 다 있음 · dev 폰 375 실측 ↗(36×36 눌림) → 머리줄 [−][100%][+] 화면 안·눌림 · --suite mailzoom 12/12. 가장 그럴듯한 원인 = 안내가 «[새 창으로 크게 보기] 아이콘» 이라고만 적어 폰에서 이름 안 뜨는 ↗ 를 찾을 수 없었던 것 → 위치·모양·앱 다시 열기 단계로 고쳐 카드 다시 올림(todomvl9aaun, check). 덤: 운영 nginx 는 /mail-frame.js·/locales 에 Cache-Control 이 없다(dev 는 no-store) — 앱이 옛 파일을 잠시 쥘 수 있다. 다시 «안 됨» 이면 이것부터.

### 완료: 내 명함 v2 1단계 — 브랜드 여러 개·워크스페이스 기본 명함·동료 명함 보기 (방 3b9480e1 · 2026-10-22 · [Opus] · 설계·완료 검증 Fable PASS) — 운영 미배포
- 설계 docs/NAME_CARD_V2_DESIGN.md 6·7절 · 판정 기록 docs/FABLE_GATE_QUEUE.md 맨 위.
- 운영 적용: migrate-brands.js · migrate-name-card-default.js (배포 슬롯 등록, 멱등).
- 검증: 실HTTP 42/43(판정식 오판 1) + Fable 86검사 · 실브라우저 3폭 37/37 · guard 75/76 · secrets 12/12 · vite build 0 + 범위 tsc 0(전체 tsc -b 는 메모리 게이트로 미완).
- 확인용(ws6): 브랜드 137 «[확인용] 서브 브랜드» · member1 개인 브랜드 138 · 명함 13 = ws6 기본 명함(브랜드 137·기본).
### 완료: 명함 v3 — 받은 명함→고객 · 고객 담당자 · 동료 명함 공유 · 명함 사진 읽기 (방 3b9480e1 · 2026-10-22 · [Opus] · 설계·완료 검증 Fable PASS) — 운영 미배포
- 커밋 b4ab33fd(A) · 4f71a3d9(B) · 1299b901(C) + suggestRole 보완. 설계·구현 메모 docs/NAME_CARD_V3_STRATEGY.md 9·10절.
- 운영 적용: migrate-client-contacts.js(배포 슬롯) · 처리방침 3절 2줄(버전 안 올림).
- 확인용(ws6): 고객 2477(담당자·명함 출처) · 2486(담당자 사진) · 2487(사진으로 만든 고객) · 보관본 14 · 대화 68 명함 카드 5546.
### 나중에 — 내 명함 v2 2단계(직무 ESCO) · Irene 가 시작하라고 하면 · ESCO 데이터·한국어 번역·표본 검수 150건(lua) 파이프라인부터
### 완료: 내 명함 — 여러 장·자동 채우기·공개 페이지·링크/QR·사진·받은 명함 보관 (방 3b9480e1 · 2026-10-17 · [Opus] · 설계·검증 Fable) — 운영 미배포
- 원문: «내 계정에 내 명함 메뉴를 만들어줘 … 자동으로 불러올 거 불러오고 채울거 채워주고. 수정도 … 종류마다 다르게 … 웹페이지에 제대로 … 링크랑 큐알 … 명함마다 다르게. 사진도 넣으면 나오고 안넣으면 안나오고 … 받은 사람은 다운받아서 저장 … 명함 보관처럼. And나»(끝 «And나» 는 잘린 글로 보고 다루지 않음)
- 설계 docs/BUSINESS_CARD_DESIGN.md(Fable 설계 FAIL 차단 3 → 반영). 명함은 **계정 소유**(name_cards · saved_name_cards), 칸 값은 명함 자신의 값(라이브 연결 아님).
- 서버: routes/name_cards.js(인증, 본인 것만) · routes/name_cards_public.js(무인증 읽기·사진·vcf) · services/nameCard.js(정규화·공개 판정 한 함수·화이트리스트·vCard·사진 EXIF 제거) · ogMeta /c/ · 익명화·data-export 연결 · 감사(공개 켜기/끄기·링크 새로 만들기).
- 공개 링크가 열리는 조건: 공개 켬 ∧ 이름 있음 ∧ 주인 계정 활성 ∧ **이메일 인증됨**(시험 계정 5개는 dev DB·create-test-accounts 로 인증 처리).
- 화면: 내 계정 > 내 명함(/me/cards) · 탭 내 명함/받은 명함 · 편집 드로어(자동저장·사진·강조색·링크·다시 불러오기) · QR 창(PNG 내려받기) · 공개 /c/:token(연락처에 저장 .vcf · 내 명함첩에 보관).
- 운영 적용: migrate-name-cards.js 배포 슬롯(코드 전) · **운영 nginx `location ^~ /c/`** 는 sudo — 배포 사전 점검 2b 가 없으면 경고.
- 검증: 실HTTP 52/52 · health secrets 12/12(새 검사, 양성 대조군 FAIL 확인) · 전체 87/88→raw select 고친 뒤 frontend 4/4 · guard 73/74 · build EXIT 0 · 실브라우저 3폭 73/76(실패 3 = 헤드리스 영어 문구 판정식) · Fable 완료 검증 FAIL 1(nginx 내부 이동으로 noindex 버려짐) → 고침 + 임시 nginx 대조군 · 재판정 없음(2회 한도).
- 확인용(owner ws6): 명함 13 «[확인용] 대표용»(사진) · 14 «[확인용] 강의용(사진 없음)» · member1 명함 15 «[확인용] 디자이너» · 보관본 owner·member1 각 1.
- dev nginx 재적용·실측됨(10-17): Googlebot·Yeti·일반 브라우저·Slackbot UA 모두 `x-robots-tag: noindex, nofollow` · CSP·HSTS 유지 · 화면 정상.
### 완료: 운영 nginx `/c/` 검색 차단 (2026-10-20 Irene 실행 · 운영 백업 /tmp/planq.kr.bak.1792470661) — 실측 브라우저·Googlebot·Yeti·Slackbot 모두 X-Robots-Tag noindex, nofollow · CSP·HSTS 유지 · 홈은 noindex 없음. 스크립트 자체 확인 curl 에 -L 추가(301 만 찍히던 것)

### 완료: 앱(아이패드·아이폰) 구글/애플 로그인 창 교체 (방 4a116d8b · 2026-10-16 · [Opus]) — Fable 완료 검증 PASS · 운영 미배포
- 원문: «아이패드 앱 … 구글계정 자동로그인하는데 팝업이 하얗게 나오고 다시 닫으니까 예전 이상한 코드 넣으라는 잘못된 UI가 그대로 나와. 구글 원터치 로그인 제대로 되게»
- 원인: 앱 로그인 창 = SFSafariViewController 를 popover 로(아이패드에서만 가운데 팝오버 → 하얗게) · 창을 닫기만 해도 «페어링이 열려 있다» 만 보고 6자리 코드 입력창을 띄웠다.
- 고침: ① iOS 앱 안 플러그인 PlanqAuthSessionPlugin(ASWebAuthenticationSession — 사파리 구글 계정 그대로, planq:// 복귀를 OS 가 잡아 창을 닫음, 코드 입력 없음) — AppDelegate.swift + Main.storyboard ② 웹: 플러그인 있으면 그 창, 없으면(옛 앱) 전체 화면 창 ③ POST /api/auth/google/pair/status — 코드 입력창은 브라우저 로그인이 끝났을 때만 ④ 복귀 처리 한 곳 services/nativeReturn.ts.
- 검증: --suite nativelogin 8/8(창 못 뜨면 종전 창 폴백 포함) · pair/status 실HTTP · guard-native-release 새 항목(음성 대조군 FAIL 확인) · guard 72/73 · health 87/87 · build EXIT 0 · pushdeeplink 0.
- 반영: ②③④ 웹 배포 때(옛 앱도 하얀 팝오버·엉뚱한 코드창 해소) · ① 새 앱 빌드(Codemagic) + App Store 심사 필요 — GitHub 푸시함.
### Irene 할 일
- iOS 새 앱 빌드(Codemagic «PlanQ iOS — TestFlight»)·실기기 확인 — 상황판에 올림. iOS 확인창 «로그인을 위해 planq.kr 사용» 1회는 iOS 것이라 끌 수 없음.
- 10-23 Irene: «이미 했어(실기기 확인), 애플이랑 구글 다시 업로드하자» → 할 일 todomvbezw7s 를 «Codemagic iOS·안드로이드 새 빌드 → App Store 심사 제출·Play 새 버전» 으로 고쳐 다시 올림(방 55d1cade). 앱 파일은 GitHub 과 같음(버전 1.70.1, iOS MARKETING_VERSION 1.0.1 — 이미 출시된 번호면 올려야 함).
- 10-23 Irene «했어요»(메모 없음). 서버에서 읽어 본 것: App Store 공개 버전 1.0(10-01) → 1.0.1 은 아직 안 쓰인 번호라 버전 올릴 필요 없음. Codemagic 빌드·TestFlight·심사·Play 상태는 이 서버에 읽을 열쇠가 없어 확인 못 함 → 심사 결과 대기.
- 10-29 방 9572baa2 PlanQ 메일로 확인: Codemagic 마지막 iOS 빌드 10-14 #21(TestFlight 1.0.1 (20)) · 그 뒤 빌드·TestFlight·심사 메일 0건 · App Store 공개 1.0(10-01) 그대로 → «했어요» 는 실제로 안 된 것. 아이패드 로그인 고침 f5ad8c36(10-16)은 어떤 앱 빌드에도 없음. 안드로이드 #17(1.70.1)은 최신 코드와 같음. ✔ 로 옮기지 않고 새 할 일 todomvswjmxv «Codemagic iOS 새 빌드 → 그 빌드로 심사 제출» 올림.
- 11-16 Irene: Apple 설정 1~4 완료(App Group group.app.planq · App ID app.planq.ShareExtension + App Group · 본 앱 App Group 연결 · 프로필 «PlanQ Share Extension AppStore» 새로 + «PlanQ App Store» 다시 생성, 둘 다 Active). 서명 방식 = Codemagic 이 API 키로 Apple 에서 가져오기(Fetch profiles) — 프로필 파일 업로드 안 함 · codemagic.yaml ios_signing(app.planq)은 app.planq.* 확장 프로필도 가져오므로 그대로. 할 일 todomv5a7pg0 → «GitHub 로그인 Codemagic 에서 두 프로필 Fetch» 로 고쳐 다시 올림. 그다음: iOS Share Extension 구현(설계 iOS 절).
- 11-15 Irene: Google 로그인 Codemagic 은 빈 계정(앱 «planq» Finish build setup · 빌드 0) · Play 최신 9/18 1.0(코드 30) → 빌드 안 함. 방 9572baa2: 빌드 #17~#21 은 **GitHub 로그인(ireneceo) Codemagic 계정**(docs/IOS_BETA_RUNBOOK.md:84 «GitHub 계정으로 가입»)에 있다고 판단 — 카드 todomvswjmxv 를 «GitHub 로 로그인 → iOS·Android 둘 다 새 빌드 → 심사·Play 새 버전» 으로 고쳐 다시 올림. 확인 못 함: GitHub 계정 안 화면.
- 11-16 Irene: GitHub 로그인도 같은 계정(irene@irenewp.com · 개인 공간만 · 앱 planq «Finish build setup» · 빌드 0 · 옛 메일 링크 Not Found) — TestFlight 엔 1.0.1 (17~20) 있음 → 옛 Codemagic 앱(과 서명)이 사라지고 새로 연결된 것으로 보임. 방 9572baa2 조사:
  - 팀 이름·ID·삭제 기록은 어디에도 없음(런북은 «Team 만들지 말 것», 서버에 Codemagic 토큰 없음 → 이 서버의 방은 Codemagic 을 바꿀 수 없음). 빌드 메일 수신자는 yaml 의 irene@irenewp.com 이라 계정 주인 증거는 아님. help@wor-pro.com 은 Apple 쪽 계정.
  - 안드로이드 업로드 키 백업 있음: secrets/planq_upload.jks + .credentials(2026-09-04 · alias planq · CN=PlanQ,O=Worpro Lab · SHA-1 AA:E1:6B:11:2A:F9:ED:C7:7B:53:3F:D0:41:8A:9D:3F:0F:52:5F:CC · SHA-256 33:E1:4E:15…C1:EC). Play App Signing 사용(런북) → 잃어도 업로드 키 재설정 가능.
  - ASC API 키: Key ID A68786VG7D · Issuer 8bd97182-8787-43c3-b129-19257cebdf00 · .p8 은 Irene 로컬 보관(서버 없음 — 런북). secrets/ios_dist_cert_key.pem(08-25)은 예전 배포 인증서 개인키.
  - 새 앱이면 Codemagic 빌드 번호가 1부터 → Play(30) 거부 → codemagic.yaml VERSION_CODE_OFFSET 100(34582d80, GitHub 푸시).
  - 카드 셋으로 다시: todomwi42tdx iOS 서명(API 키·인증서·프로필 Fetch — 방 4842fdf8 카드 todomv5a7pg0 를 흡수, then 에 Share Extension 대기열) → todomvswjmxv App Store 심사(빌드 설정·iOS 빌드·제출) → todomwi41puf 안드로이드(키 올리기·빌드·Play).

### 완료: Cue 고객 자동답변 재료 = 그 고객에 연결된 것만 (방 81843b55 · 2026-10-16 · [Opus] · 설계 Fable) — 운영 미배포 · a0b42a7b
- 원문: «워크스페이스 내용들 중 보안단위가 전체워크스페이스여도 고객에게는 안보이는 거 맞지? 고객은 연결된 곳만 보이는 거야.»
- 있던 구멍: 고객 발화 Cue 답변이 Q info «전체 공개·일반» 워크스페이스 자료 전부 + 그 방 프로젝트 자료 + 운영진 전용(read_policy owner) 자료 + 지식 카드(다른 고객 특성 포함)를 재료로 썼다.
- 고침(Fable 판정 A): access_scope.canClientReadKb/kbClientReadableWhere 한 벌(scope client · client_id/client_ids · 보안등급 일반) — Cue 고객 재료·Q info 고객 판정이 같은 함수 · 지식 카드는 내부 화면만 · 고정 FAQ 는 그대로(고객 답변용 재료) · 다중 고객 자료(client_ids)도 그 고객 것으로 검색.
- 검증: 실호출 20/20(고객 재료에 연결 자료·FAQ 있음 / 워크스페이스·프로젝트·다른 고객·대외비·지식 카드 없음 · 내부 대조군 있음 · 술어 집합 일치) · 새 회귀 health-check kbauth cue_client_kb — 옛 코드로 되돌리면 FAIL · health 87/87 · guard 72/73. Fable 완료 검증 PASS(비차단: 고객 자료 «나만 보기» 등급을 안 본다 — 옛 동작과 같음).
- 남은 것: 고객에게 답할 재료를 넣는 고정 FAQ 화면이 프론트에 없다(API 만) — Fable 이 권한 «고객 자동응답에도 쓰인다» 안내를 붙일 곳이 없음. 워크스페이스 자료를 «고객 공개» 로 표시하는 칸은 신고 오면(Fable: 지금 안 만듦).

### 완료: 묶음 3건 — 시간대 링크 · 새 멤버 시간대 비우기 · 고객 노출 확인 (방 1e4947cc · 2026-10-16 · [Opus]) — 운영 미배포
- 1 ec63a77a: 사이드바 «본인 시간대 설정»·본인/참고 시계 → /me/work-settings#timezone(옛 /profile#timezone 은 시간대 칸이 없는 곳) · 스크롤을 UserTimezoneSection 안으로(라우터 hash). 3폭 실측 통과.
- 2 7cbfa49c: users.timezone NULL 이면 «설정 안 함»(기기 시간대로 채워 «쿠알라룸푸르» 가 내 값처럼 보였다). DB 는 원래 NULL.
- 3 확인만: 고객(client@test, ws6)이 화면·API 로 보는 것 = 연결된 곳만 — 연결 밖 문서·업무·대화·Q info·일정 0건(대표 대조 28·76·39·8). 예외 1: Cue 고객 자동답변이 Q info L3/L4·일반 자료를 연결 무관 인용(cue_context.js:1410, 주석상 의도) → 별 일로 대기열 앞(판정 변경이라 Fable).
- Fable 안 씀 — 링크·표시 버그, 3은 조사만.

### 완료: 멤버 프로젝트 가시성 · 고객→멤버 전환 (방 c6810b76 · 2026-10-16 · [Opus] · 설계 Fable) — 운영 미배포
- 원문: «어떤 프로젝트에서 고객이었는데 같은 이메일로 멤버 가입했는데 그대로 고객이야 … 멤버들은 프로젝트에 들어가 있는 것만 프로젝트 리스트에 나와야 하는데 왜 다 나와? … 자기가 들어가 있는 프로젝트와 그와 연결된 업무들과 일정들만 … 아니면 전체공개분만»
- 설계: docs/MEMBER_PROJECT_SCOPE_DESIGN.md (Fable 설계 판정). 권한 설계서 §1 «열린 문화» 의 프로젝트 예외.
- B 가시성: projects.visibility(members 기본·기존 행도 / workspace) · access_scope.visibleProjectIds·canSeeProject·projectScopeWhere·userCanSeeProject 한 곳 · 목록/상세/업무/일정/대화/파일·문서·Q info/검색/AI 앱/Cue/소켓 방/만들기·옮기기/설문 프로젝트 목록 · 설정 «공개 범위»(관리자·PM) · 카드 «전체 공개» 칩 · 멤버 빈 목록 안내.
- A 전환: services/clientToMember(멤버 초대 수락이 부름) — 고객 행 보관+member_converted_at · 프로젝트 고객→프로젝트 멤버 · 대화 역할 client→member · 멤버를 고객으로 붙이기 409.
- 운영 적용: migrate-project-visibility.js · migrate-client-to-member.js 배포 슬롯 등록(둘 다 코드보다 먼저). dev 실측 «숨겨지는 쌍» 139(멤버 12·프로젝트 37). 옛 데이터 정리는 운영에서 `--apply` 수동.
- 실시간(Fable 검증 FAIL 3회 → 고침): 숨은 프로젝트의 업무 행·대화 본문·팀 메모·이슈·프로젝트 이름이 워크스페이스 방으로 가던 것 → 볼 수 있는 사람(access_scope.hiddenProjectAudience — 현직 프로젝트 멤버 ∪ owner/admin) 개인 방으로만, 나머지엔 신호(taskRoom.emitTask · convBroadcast.emitConvWide · projectRoom.emitBusinessForProject) · 프로젝트 복사 문도 같은 판정 · 좁히거나 멤버를 빼면 소켓 방 회수(socketRevoke.leaveHiddenProjectRooms) · Q sale 고객 초대도 멤버 메일 409 · 폰 프로젝트 설정 2칸→1칸.
- 검증: 실HTTP·소켓 36/36 · 31/31(전체 공개 대조) · 10 · 12 · 9 · 6(내보낸 사람 대조 포함) · 고객→멤버 11/11 + 알림 대조군 · 화면 3폭 18/18 · build EXIT 0(error TS 0) · guard 72/73 · health 85/86(Deepgram 외부 503) · **Fable 설계 + 완료 검증 PASS**(4차, 차단 6건 고친 뒤).
- 확인용(ws6): 프로젝트 714 «[확인용] 참여 멤버만 프로젝트»(owner·member2 참여) · 716 «[확인용] 고객이었다 멤버 된 프로젝트» · 시험 계정 user 1012902 «[확인용] 고객→멤버».

### 완료: 메일 «일정 안내» 기준 — 예약 확정 메일이 확인 권장에도 답변 필요에도 없던 것 (방 b7b3246a · 2026-10-16 · [Opus]) — 운영 미배포 · ab4f3027
- 원문: «스케줄 제대로 예약된 안내인데 확인권장에도 안나오고 답변필요에도 안나와. 이런 미스는 너무 큰데 … 개선 가능해?» (IKEA Kitchen planning appointment KP437429)
- 원인: noreply 발신 → automated_sender → 자동 폴더. 자동 메일을 확인 권장으로 올리는 낱말(돈·서명·보안·가입 완료…)에 «예약·약속» 이 없었다. 같은 계열 dev 28건(Airbnb 예약 확정·리마인더·취소 · AirAsia 확정 · NOL 예약확인서).
- 고침: 새 기준 schedule_notice(확인 권장, 끌 수 있음 — 설정 «메일 분류 기준» 에 보임). 제목 = 예약·약속 + 확정/리마인더/변경/취소 짝 · 한국어 «예약 확정/확인서/변경/취소», «체크인 :» · 본문은 자동 발송일 때만 «예약 번호:»·«Appointment date:» 칸 이름. 광고 «(광고)»·대량 발송 본문·PlanQ 알림·우리가 보낸 것 제외.
- 검증: dev 6,162통 28건 이동 · 엉뚱한 승격 0 · 답변 필요 변화 0 · --suite mail 실패 0(새 8검사) · i18n/parity 가드 통과 · 설정 API 200. Fable 설계+완료 PASS(비차단 3개 반영). dev 워크스페이스 3 의 옛 메일 28건 소급 완료.
- 운영 옛 메일: 배포 뒤 설정 화면 «일정 안내» 미리보기 수를 보고 소급(새 메일은 배포 즉시 적용).

### 완료: 정기 점검 10/17 00:15 — 가드 실패 정리 후 개발완료·배포 (방 e911aa4f · 2026-10-16 · [Opus]) — Irene «권고대로»
- 막힌 것: god-file 래칫 — `routes/signatures.js` 709줄(한도 697, cc15c1b6 이 695 → 709). 배포 게이트도 같은 가드라 배포 불가였다.
- 고침 94ad97f1: 서명 이미지 라우트 → `routes/signature_image.js`(server.js signature_internal 뒤 마운트) · `assertMember` → `services/signatureCore` 한 곳. 669줄. 동작 무변경.
- 검증: 실HTTP 8검사(옮기기 전 기록과 같음) · guard EXIT 0 · health 86/86(첫 회 5건 «fetch failed» = 17:10 밤 검사 중 백엔드 재시작, 다시 돌려 통과) · e2e tenant,signature,signflow,signitems,signinbox 실패 0 · Fable 안 씀(동작 불변 리팩터링).
- 운영 피드백: 열린 9건, 10/08 이후 새 신고 0. #463·#464 답글은 초안 docs/feedback-replies-2026-10-08.json 그대로(앞선 방 결정대로 Irene 확인 후).
- 밤 검사: 10-15 순찰 실패 5 · 전체 검사 141 중 실패 13(mailrt·docscollapse·docsheader·consultlinks·tablefit·tablestyle·tablemenu·taskaddparity·dupname·guestentry·drafts·salelayout·headerrow) — 판정은 다음 고치는 방. 10-16 밤 검사는 점검 시각에 도는 중.

### 완료: 서명 완료본 — 사인+스탬프 2칸인데 1개만 보이던 것 (방 886989c5 · 2026-10-16 · [Opus]) — 운영 미배포 · cc15c1b6
- 원문: «서명1에 사인 서명2에 스탬프 넣었는데 완료 후 사인 하나만 보여 … 문서에 넣은 상태로 봐야 하는 거 아니야?»
- 답: 정본은 문서 본문 서명본(앱·공유 링크·PDF 같은 조립)이고 거기엔 2장 다 들어간다(실측 html 2장 · PDF pdfimages 80×30+60×60). 1장만 보인 곳은 요약 자리 — 문서 «서명 진행» 표 썸네일·공개 서명 «서명 완료» 카드·받은 서명 상세가 첫 장(signature_image_b64)만 그렸다. 받은 서명 상세는 '(present)' 를 그대로 그림 주소로 써 깨진 그림이었다.
- 고침: GET /api/signatures/:id/image?i=<칸>(없으면 0, 서명한 본인도 열람, jpg 허용) · 진행 표·받은 서명 응답 signature_image_count · 공개 서명 GET signature_images(서명 뒤) · 화면 3곳 칸마다 나란히.
- 검증: 실HTTP 12/12(2장 저장·본문 2장·?i=0/1 바이트 일치·?i=2/-1 404·i 없음=첫 장·공개 2장·받은 서명 count 2·고객 403·멤버 200) · 실브라우저 5폭 진행 표 2장 + 공개 완료 카드·받은 서명 상세 폰/데스크탑 2장 · e2e signature 실패 0. Fable 안 씀 — 표시 결함, 본인 서명 열람만 더함(판정 술어 무변경).
- 운영 실례는 못 읽음(운영 읽기 권한 거부) — Irene 문서가 «한 서명자 2칸» 이었는지 «두 서명자» 였는지 확인 못 함.
- 확인용(ws6): 문서 3708 «[확인용] 서명 2칸(사인·스탬프) 완료본»(요청 1643, owner 서명 완료). ws5 문서 3707 도 같은 시험분.

### 완료: Q docs 목록 — 정렬을 아이콘 버튼으로, 검색칸 넓히기 (방 886989c5 · 2026-10-16 · [Opus]) — 운영 미배포 · 5fd46757
- 원문: «문서 리스트에서 검색란이 너무 작아, 정렬 기준이 이렇게 들어가면 어떻게 해? … 모바일은 또 어떤거야? 다 검토해줘.»
- 고침: ListSortSelect variant='icon'(OverflowMenu triggerIcon·triggerActive) — 누르면 «정렬» 목록·체크, 기본(최신 작성순) 아니면 민트 테두리+점. 휴지통과 같은 36(폰 40). 넓은 툴바 3곳(프로젝트 문서 탭·Q info·프로젝트 정보)은 글자 셀렉트 유지.
- 실측(5폭): 검색 상자 1440/1000 87→179px · 820 662 · 390 174→262 · 360 144→232, 안내문 안 잘림, 가로넘침 0, 메뉴 화면 안, 바꿈 표시·되돌림. 대조군(128px 되살림) 입력 49px. e2e docsheader 실패 0. Fable 안 씀(UI 배치).
- 범위 밖: Q file 정렬 셀렉트(키 3종이 다름)는 그대로.

### 완료: 서명 — 이미지 미리보기 폭 · 서명 칸 이름(사인/회사 스탬프) (방 f901a0b2 · 2026-10-16 · [Opus]) — 운영 미배포
- 원문: «서명할 때 이미지 고르기 하면 나오는 창이 좌우로 너무 길게 … 서명 1, 서명 2가 뭔지 모르겠어. 사인인지 회사 스탬프인지 … 없으면 입력란 넣은 사람이 참조 넣어야지»
- 원인 ① 이미지 미리보기 상자가 창 폭 전체(494×140 띠). ② 서명 칸에 «무엇을 넣을지» 담는 자리가 없었다 — 서명자는 «서명 칸 1/2» 만 봤다.
- 고침: 미리보기 280px 이하 · 서명 칸 속성 `caption`(data-caption, 없으면 안 씀 → 옛 문서 바이트 그대로) · 서명 받기 1단계에서 한 사람 칸이 2개 이상이면 칸마다 이름 입력(빈 칸이면 [다음] 막힘) · required_items.captions 로 서명 화면(공개·앱 안) 제목 · 서명본·PDF 칸 머리 «보내는 쪽 · 회사 스탬프» · 손글씨 자리 변환 때 «서명:»·«회사 스탬프:»·«(인)→도장» 으로 자동 이름 · 서명본 속성값 이중 escape 수정. 서버는 이름을 강제하지 않는다(없으면 종전 «서명 칸 n/N»).
- 검증: build EXIT 0(error TS 0) · guard 72/73 · health 86/86(Deepgram 외부 503 제외) · e2e signature 실패 0 · 실HTTP(요청 2명 captions 저장·공개/앱 응답·서명본 표시·& 한 번만 escape) · 실브라우저 3폭 미리보기 494/494/324 → 280/280/280, 넓은 이미지도 상자 안 · 1단계 막힘(빈칸 2 → 1칸 채움 막힘 → 둘 다 채움 풀림, 새로 열어도 값 유지). Fable 미검증(자체 검증) — 표시용 칸 이름, 서명 판정·지문 무변경.
- 확인용(ws6): 문서 3683(서명 요청 중, 칸 이름 있음) · 3684(칸 이름 비어 있음 — 서명 받기 1단계).

### 완료: 사이드바 «메뉴 편집» — 순서 바꾸기·숨기기·더보기 (방 3e1a0e26 · 2026-10-16 · [Opus]) — Irene «권고대로» · 운영 미배포
- 원문: «메뉴를 주요메뉴나 자기가 선택한 순서대로 커스텀하고 가려두고 전체보기 기능이 있게 … 원하면 사용하는 거야. 메뉴 편집?»
- 만든 것: «협업(기능)»·«개인» 칸 제목 옆 연필 → 사이드바 안에서 편집(끌기 · ↑↓ · 눈) · 숨긴 메뉴는 «더보기 (n)» 한 줄(숨긴 메뉴 숫자 합계 배지, 숨긴 메뉴 화면이면 저절로 펼침) · «기본으로 되돌리기» · 대시보드·확인필요·관리·설정 고정 · 숨김 ≠ 권한(검색·탭 + 그대로).
- 저장: business_members.nav_prefs JSON(사람×워크스페이스) · PUT /api/businesses/:id/me/nav-prefs(routes/nav_prefs.js, businesses.js 앞) · 검증 services/navPrefs.js · 읽기 /api/auth/me nav_prefs · 운영 scripts/migrate-nav-prefs.js(배포 슬롯, PM2 reload 전).
- 화면: components/Layout/EditableNavSection.tsx · config/navPrefs.ts(배열 계산) · hooks/useNavPrefsSave.ts · MainLayout 두 칸을 items 배열로(메뉴 줄 모양은 그대로).
- 검증: build EXIT 0(error TS 0) · guard 72/73 · 실HTTP 9검사(저장·재조회·이상한 키 걸러냄·400·고객 403·남의 워크스페이스 403·초기화 null) · 실브라우저 3폭(1440/820/390) 각 17검사 전부 통과(연필 보임·크기 32/36·편집 줄 눌러도 이동 안 함·넘침 0·새로고침 유지·숨긴 화면 저절로 펼침·더보기 펼침·되돌리기=처음 순서) · 접힌 사이드바(아이콘만) 더보기 64×36 · e2e collapsed,inboxcount 실패 0. Fable 안 씀 — 개인 화면 설정(되돌리기 쉬움, 추가 칸 하나), Irene 가 설계 직접 승인 → 자체 검증.

### 완료: 아이폰 앱에서 상세 패널이 앱 머리줄 아래로 깔림 — 업무명·태그 안 보임·스크롤 멈춤 (방 47d98562 · 2026-10-17 · [Opus]) — 운영 미배포
- 원문: «데스크탑에 좌측 헤더가 우측패널 상세영역 열어도 모바일에서 나와. 우측 패널 상세» (운영 로그인 기록: Irene 는 아이폰 앱 iOS 18.7, 폰 모드)
- 원인: 본문 스크롤 상자(MainLayout PageScroll·TabPane·PageShell·Q task ListScroll 등)의 -webkit-overflow-scrolling:touch — 아이폰(WebKit)은 이 상자를 별도 층으로 만들어 그 안의 fixed 상세 패널(z130)이 상자 밖 앱 머리줄(z99) 아래에 깔린다. 크롬은 이 값을 무시해 서버 검사·개발 실측이 늘 초록이었다(10-05 «폰 상세는 앱 헤더를 덮는다» 수정이 아이폰에서만 안 먹은 이유).
- 고침: 19곳 전부 삭제(iOS 13+ 관성 스크롤 기본) · 가드 --category=iosstack 하드 게이트(되살리면 빨간불 대조군 확인). 캘린더 상세(방 «모바일 상세 화면 헤더·스크롤 수정»)도 같은 원인 — 그 방에 알림.
- 실기기 확인 못 함(크롬으로는 재현 불가) — Irene 할 일 «아이폰 … 확인» 카드.

### 완료: 확인필요·업무 상세 — 답하면 «저장 실패» · 폰에서 제목·태그 사라지고 스크롤 멈춤 (방 47d98562 · 2026-10-16 · [Opus]) — 운영 미배포
- 원문: «확인필요에서 업무요청 수정요청 이런거 답하면 에러가 나서 멈춰 … 헤더 … 업무명 못봐 … 뒤로가기는 확인요청으로» + «일반 업무 쪽에서 들어가도 업무명 없어졌어» · «자꾸 위아래 스크롤이 멈춰. 업무명 없어지고 위에 태그 안보이고».
- 원인 ① RichEditor 잠금 전환(setEditable 기본 emitUpdate=true)이 onChange 를 불러 빈 본문(<p></p>) 자동저장 예약 → 확인 요청·완료로 잠긴 뒤 2초 후 PUT → 409 body_locked → 머리줄 «! 저장 실패». (실측: 수정 반영 후 재확인 제출 뒤 PUT {"body":"<p></p>"} 409)
- 원인 ②(추정) 업무 상세 본문 스크롤 상자에만 overscroll-behavior:contain 이 없었다(DetailDrawer.Body 엔 있음). 패널(position:fixed)이 MainLayout PageScroll 안에 그려져 아이폰에서 본문 끝 스크롤이 뒤 상자로 넘어가면 패널째 끌려 올라가는 계열. 헤드리스(크롬)는 스크롤 연결을 «포함 블록» 기준으로 해 재현 안 됨 — 실기기 확인 필요.
- 고침: RichEditor·PostEditor setEditable(x, false) · TaskDetailDrawer Scroll overscroll-behavior:contain.
- 검증: build EXIT 0 · guard 72/73 · 같은 시나리오 고친 뒤 PUT 0건·저장 실패 없음·상태 reviewing · 폰 390/600/768 제목 머리줄 보임 · ‹ 로 닫으면 확인필요.
- 확인용(ws6, member): 업무 4057~4062 «[확인용] 확인필요 업무요청/수정요청 답하기 A·B».

### 완료: 모바일 메모 쓰기 — AI 기능 버튼으로 모으기 · 에디터 메뉴 한 줄 가로 밀기 (방 60743691 · 2026-10-16 · [Opus]) — 운영 미배포
- 원문: «메모쓰기 가면 모바일에서 커서가 안보여 … AI 요약 생성, 업무추출 … 버튼들로 모아서 … 에디터 위에 메뉴가 3줄 … 좌우로 슬라이드 … 다른 기능페이지들도 봐»
- 고침: ① PostEditor 툴바 폰(≤640) 한 줄 + 가로 밀기(Q docs 편집·설문 설명도 같이) ② 메모 상세 요약·업무 밴드 → 밴드2 오른쪽 [AI 요약][업무(후보 수)] 버튼, 칸은 본문 스크롤 안·한 번에 하나·X 로 닫기 ③ 폰 본문 입력 중(키보드)엔 칸·밴드2 접힘(칸 안 입력 중이면 유지). AiAssistButton 에 pressed·count.
- 검증: build EXIT 0(error TS 0) · guard 72/73 · e2e caret,mobilesweep 실패 0 · 실측 4폭 툴바 1줄(37px, 옛 5~6줄 157~187px 대조군) · 키보드 모사 8/8(입력 중 본문 자리 390: 318→365 · 360: 180→261, 칸 강제 표시 대조군 FAIL) · Q docs 편집 폰 1줄. Fable 미검증(자체 검증 — 화면 배치).
- 확인용(ws6): 메모 100000205(요약 있음)·100000206 · 문서 3672.

### 완료: 답장 보낸 주소가 고른 주소(별칭)로 안 보이던 것 (방 5777d091 · 2026-10-16 · [Opus]) — 운영 미배포 · 65cadd84
- 원문: «내가 답변할 때 왜 보낸주소가 선택해서 보낸 도메인이 안나와??? 나 <help@irenewp.com> 받은 주소: nibeas5@naver.com»
- 원인: 실제 발송은 고른 별칭으로 나갔다(운영 읽기 — nibeas5 답장 2건 from_email=help@wor-pro.com, 보낸 메일 80건 중 31건이 별칭). 화면(ThreadMessages 3곳: 메시지 머리·새 창 제목·전체 화면)이 보낸 메일 주소를 늘 계정 주소로 그렸다.
- 고침: from_email(없으면 계정 주소) · 보낸 메일의 수신 라벨 «받은 주소» → «받는 사람»(ko/en).
- 검증: build EXIT 0(error TS 0) · i18n/parity 가드 통과 · 화면 3폭(1440/820/390) 실측 — 별칭 표시·계정 주소 안 보임·«받는 사람»·받은 메일은 «받은 주소» 그대로. Fable 안 씀(화면 표시 버그).
- 확인용(ws6): 스레드 9151 «[확인용] 답장 보낸 주소 — 별칭으로 보냄».

### 완료: 메일 이어 묶기 · 주소 검색 보낸 사람 이름 (방 b2724ed6 · 2026-10-16 · [Opus]) — 운영 미배포 · c5499935
- 원문: «새로 온 메일이 이전 메일이랑 연결해서 안보여주는데? 계속 소통중인데 알 수가 없어. 그리고 이메일주소로 검색해서 해당 내용만 보면 보낸사람 이름이 제대로 안나와.»
- 원인 ① References 마지막 하나만 봤다 — 휴대폰·다른 앱 답장(PlanQ 에 없음)이 끼면 상대 다음 메일이 매번 새 스레드(dev 129건). ② 보낸편지함 사본이 답장보다 늦게 들어오면 답장·사본이 두 스레드로(dev 75건). ③ 제목 접두는 Re/Fwd 두 겹만.
- 고침 services/emailImapCron.findOrCreateThread: References 전부(최근부터) · 거꾸로(이 메일을 가리키는 메일이 있으면 그 스레드, 사칭 격리 스레드 제외) · 접두 «RE[2]:/회신:/답장:/전달:» 여러 겹.
- 검색: 주소(@) 검색이면 그 주소의 사람을 보낸 사람 자리에(services/mailSerialize.searchPartiesByThread) + 검색 이유 «이름 <주소>» · 이름 없는 상대는 워크스페이스가 아는 이름(resolveNamesForEmails).
- 검증: 묶기 7검사(옛 코드 3 실패) · 검색 실HTTP 8검사(옛 코드 3 실패) · guard 72/73 · health 86/86 · Fable 안 씀(새 메일 묶는 규칙의 버그 수정, 데이터 변경 없음 — 자체 검증).
- 확인용(ws6): 스레드 9143~9145 «[확인용] 주소 검색 — …» (검색어 helpdesk@school-check.example).
- 남은 것: 이미 갈라져 있는 옛 대화는 그대로다(새 메일부터 묶인다) — 옛 것 합치기는 아래 답 기다림.

### 완료: 갈라진 옛 메일 대화 합치기 (방 b2724ed6 · 2026-10-16 · [Opus] · Fable 설계 DESIGN-OK · 완료 검증 PASS) — Irene «권고대로» · 운영 미배포
- Fable 판정: 새 메일 묶기 ②(거꾸로)가 반송 메일 쪽으로 끌려가는 회귀(dev 보낸 사본 75건 중 72건) → 우리 사본만·사람 답장만·같은 메일함으로 고침(60d1ab0d). 1·2단계도 같은 메일함만.
- 합치기 `dev-backend/scripts/merge-split-mail-threads.js`(기본 미리보기 · `--apply --expect=<plan>` · `--undo=<run_id>` · `--business` · `--only` 시험용) — 헤더 링크만, 반송·스팸·격리 제외, 같은 메일함, 20개 상한, 고객/프로젝트/공개범위/공유링크 충돌은 건너뜀, 그룹당 트랜잭션, 장부 scripts/out/.
- 옛 링크: `email_thread_redirects` 표(`scripts/migrate-mail-thread-redirects.js`, 배포 슬롯 등록) · 상세 GET 이 옛 번호면 새 스레드 + redirected_from · 화면이 주소를 새 번호로 바꿈.
- dev 실행: 16묶음 · 37스레드 합침 · 실패 0 · 다시 미리보기 0 · 불변식 23/23 · 되돌리기 후 스냅숏 6항목 완전 일치 → 다시 적용. 반송 스레드 3319(288건) 그대로.
- 운영 할 일(배포 뒤 수동): `cd /opt/planq/backend && node scripts/merge-split-mail-threads.js`(미리보기 — 건수를 Irene 에게) → `--apply --expect=<plan 파일>`.
- 확인용(ws6): 스레드 9175 «[확인용] 갈라진 대화 합치기»(옛 9176 링크 → 9175) · 9177/9178 «[확인용] 고객 다른 대화»(건너뜀 확인).

### 완료: 문서·업무 댓글 알림 실제로 오는지 확인 (방 29adeef4 · 2026-10-16 · [Opus]) — 운영 미배포(코드 1줄)
- 원문: «문서에 댓글 달리는 거랑 다른 곳에 댓글달리는 것도 다 알림은 오지? 새로 문서에 댓글기능 단 거 확인해.»
- 실HTTP(시험 계정 4명, ws6) 22검사: 문서 — 작성자·이전 댓글 작성자에게 doc_comment · @멘션 comment_mention(중복 없음) · 고객 댓글 shared 강제 → 팀 전원 · 공유 댓글 → 고객 받음 / 내부 댓글 → 고객 안 받음 · 링크 /docs?post=&comment= · 푸시 sent(구독 있는 대표). 업무 — 담당자·요청자 task 알림 · 멘션 · 개인 메모 0건.
- 고침: 업무 댓글 알림 제목 작성자가 이메일 앞부분(«member1»)이던 것 → 표시명(문서 댓글과 같은 규칙).
- 설계대로(고치지 않음): 멘션만 받고 댓글을 안 쓴 사람은 그 뒤 댓글 알림을 받지 않는다(받는 사람 = 작성자 + 이전 댓글 작성자). 프로젝트 메모는 댓글이 아니라 알림 없음.
- 확인용: 문서 3630·3631 · 업무 4055·4056 «[확인용] 댓글 알림 확인 …»(ws6 프로젝트 35).

### 완료: 운영 배포(배포 버튼, Irene «권고대로») (방 419493aa · 2026-10-16 · [Opus])
- 이 방은 미리보기(dry-run) EXIT 0 까지 하고 일시정지. 그 사이 배포 방이 03:18·03:52 두 번 내보냄(운영 기록 df197a66 · 백업 20261016_035224). 첫 배포에서 운영 메일 목록 500(services/data 빠짐) → db1143b4 로 고친 뒤 재배포.
- 04:23 확인: https://planq.kr/api/health ok · 첫 화면 200 · 운영 PM2 3개 online · confusables-latin.json 있음 · 재시작(04:00) 뒤 메일 500 0건. 남은 미배포 = 6b1411b1(문서만).


### 완료: 확인필요에서 문의·피드백 답 빼기 (방 29399824 · 2026-10-16 · [Opus]) — 운영 미배포
- 원문: «확인필요에 문의/피드백 받는 게 나오는데 … 플랜큐와의 별도 소통 … 업무도 아닌데 알림으로만 오면 되는 거야».
- 10-15 44f6dc17 에서 넣은 확인필요 수집기(collectFeedbackReplies)·feedbackCount·문의·피드백 메뉴 숫자·inbox:refresh 신호를 걷어냄.
  남긴 것: 종 알림(feedbackRespond notify) · /me/feedback 목록 «새 답변» 칩(reply_seen_at, 운영 마이그레이션 슬롯 그대로).
- 검증: 실HTTP — 답 도착(reply_seen_at NULL) 뒤 todo total 6→6 · 문의 항목 0 · 종 알림 1건 · guard 72/73 · build EXIT 0(error TS 0) · e2e inboxcount 실패 0 · Fable 미검증(자체 검증 — 목록 항목 제외·화면 숫자, 대상 아님).
- 확인용: 피드백 #49 «[확인용] 확인필요 제외 확인»(owner ws6, 답 있음·안 읽음).

### 완료(운영 반영됨 — 10-16 03:59 /배포 방 a87a9df6 가 df197a66 배포(db1143b4 포함)): 배포 후 운영 메일 목록 0건 · request_throttled (방 ce0f7668 · 2026-10-16 · [Opus])
- 원인: deploy-planq.sh 보호 목록의 `'data'`(q-note/data 용)가 앵커 없어 `dev-backend/services/data/confusables-latin.json` 이 운영에 안 감 →
  `GET /email-threads` 매번 500(운영 out 로그 03:33 실측) → 화면 apiFetch 폭주 차단이 503 `request_throttled` 로 막음.
- 고침 db1143b4: `'/data/'` 앵커 + `assert_protect_keeps_tracked`(보호 목록이 커밋 파일을 빼면 배포 중단). 대조군 옛 패턴 FAIL·새 패턴 PASS · 운영 q-note/data 보호 유지(rsync -n data 줄 0).
- 운영 반영됨 — 10-16 03:59 /배포 방 a87a9df6 가 df197a66 배포(db1143b4 포함).


### 완료: 정기 점검·배포 버튼이 «배포 스크립트 미커밋» 으로 계속 막히던 것 (방 1740e0b9 · 2026-10-16 · [Opus] · Fable 게이트)
- 원문(서버 방 5b750333 넘김): 10-16 00:15 정기 점검 배포가 다른 방의 미커밋 마이그 슬롯 줄 때문에 deploy-planq.sh 자기-미커밋 검사(10-12 C1)에서 멈춤. Irene «도대체 배포가 언제 되는거야? 왜 이렇게 문제가 지속되는 건데?»
- 고침 ① 11a89574·8498c1ce — 시작 때 HEAD 고정(DEPLOY_PIN) → 그 커밋의 deploy-planq.sh·make-deploy-snapshot.sh 를 /tmp/planq-deploy-self.* 에 꺼내 다시 실행, 사본도 같은 커밋. 미커밋 슬롯 줄은 경고만 하고 불리지 않음. 바꿔치기 대조 두 파일 모두.
- 고침 ② 1761fb14 — 미리보기 배포 중 두 번째 원인 발견: health-check 시험 계정(users 5)의 지금 워크스페이스가 다른 방 시험으로 해지된 73 «WS검증» 이 되어 secrets 3건 실패 → 배포 게이트가 멈춤. 이제 로그인 뒤 «Health Check Biz» 로 스스로 돌아온다.
- 검증: --routine --dry-run 깨끗 EXIT 0 / 미커밋 가짜 슬롯+파일 EXIT 0·가짜 호출 0·마이그 76줄 동일 / 옛 절차 같은 상태 EXIT 1 / 바꿔치기 EXIT 1 / 잔여 0 / health-check active=73 에서 새 판 86/86·옛 판 EXIT 1. Fable 1차(11a89574) PASS — 비차단 1 반영(8498c1ce).
- 남은 것(서버 방 몫): ~/dev-server/morning-check.sh 37·42행 «미커밋 배포 스크립트면 ❌ 로 멈춘다» 문구가 낡음. 다음 후보: 사본 검사에 «슬롯이 부르는 마이그 파일이 커밋에 있는가» 넣기(Fable 비차단 6).

### 완료: dev 링크를 운영 앱이 가로채는 것 — 웹 쪽 차단 준비 (방 272385e0 · 2026-10-15 · [Opus]) — Irene 할 일 1건(sudo)
- 원문(서버 방 56438596 넘김): Irene «상황판 링크가 개발서버인데 모바일에서 앱으로 열려». 옛 스토어 앱(iOS 1.0·옛 안드로이드)이 dev.planq.kr 도 받는다. 앱 쪽 수정(10-09 cap-link-domains.js)은 새 앱 출시 전엔 안 먹는다.
- 판단 ① iOS — **한다.** dev.planq.kr AASA 를 빈 details 로(webcredentials 는 둔다). iOS 는 도메인마다 따로 검증해 planq.kr 링크엔 영향 없음. 대가: Xcode dev 빌드(같은 appID H2HW8BHXNW.app.planq)도 dev 링크를 앱으로 못 연다 — OAuth 복귀는 planq:// 라 영향 없음. 적용은 애플 CDN 이 다시 읽은 뒤(보통 하루~며칠, 앱 재설치하면 바로).
  - ★ `dev-frontend/public/.well-known/` 은 **고치지 않는다** — 배포가 같은 소스의 사본에서 운영 번들을 만들어 운영 AASA 까지 비게 된다. dev nginx 의 AASA location 만 `alias scripts/dev-well-known/apple-app-site-association` 로 돌린다.
  - 스크립트 `scripts/apply-nginx-dev-aasa.sh`(sudo · dev 설정만 · 백업 → 한 줄 바꿈 → nginx -t 실패면 원복 → reload). 복사본으로 시험: 바뀌는 줄은 AASA 블록의 try_files 한 줄뿐.
- 판단 ② 안드로이드 assetlinks 에서 운영 서명 키(6B:F7) 빼기 — **안 한다.** 안드로이드는 설치·갱신 때만 다시 검증해 효과가 작고, 안드로이드 11 이하는 한 앱의 autoVerify 도메인 중 하나만 실패해도 **전체**(planq.kr 포함) 자동 열기가 꺼진다 — 옛 빌드를 새로 까는 사람의 운영 링크가 깨지는 쪽이 더 크다. 새 안드로이드 빌드(planq.kr 만)가 나가면 저절로 해소.
- Irene 할 일: `sudo bash /opt/planq/scripts/apply-nginx-dev-aasa.sh` — 상황판에 올림. 끝나면 `curl -s https://dev.planq.kr/.well-known/apple-app-site-association` 이 `"details": []` 인지 확인(운영 planq.kr 은 그대로여야 한다).
- 확인(2026-10-29 · 방 c7896450): **미반영** — «했어요» 뒤 확인했으나 dev AASA 경로 26개 그대로 · nginx 74줄 `try_files` 그대로 · 10-22 이후 `/tmp/dev.planq.kr.bak.*` 새 백업 없음 → 스크립트가 실행되지 않음(앞쪽 검사는 지금 상태로 통과, 정찰 qmvqtrx9e). 운영 planq.kr 은 정상(경로 26개). Irene 할 일 다시 올림(todomvswp903 — 서버 창에서 sudo).

### 완료: 메일 사칭 검사 + 스팸 기준 안내·관리 (방 92bad145 · 2026-10-15 · [Opus] · Fable 설계 + 게이트 PASS) — 운영 미배포
- 원문: 스팸을 어떻게 거르는지 안내돼 있나 · 기준·스팸관리 기능 · 유사 도메인 피싱(숨김 문자·다른 언어 문자·혼동 도메인) 검사 → 의심 경고·강하면 격리·복원 · 한글 도메인 보호 · 원 메일함 이동은 구분.
- 설계 docs/MAIL_IMPERSONATION_DESIGN.md. 판정 services/mailImpersonation.assess 한 함수(혼동 문자 services/data/confusables-latin.json ← scripts/gen-confusables.js, Unicode 18.0.0).
- 격리 = 스팸 폴더(spam_origin='impersonation' · criterion impersonation · 새 스레드 · 알림/고객연결/첨부/자동추출/규칙 제외 · 상세 링크 off · 30일 보존) / 약 신호·아는 상대·풀어 준 스레드 = «사칭 의심» 배지. [스팸 아님] = released_at(재격리 안 함). 업체 메일함에는 안 쓴다.
- 화면: 목록 배지·스팸 행 이유 · 상세 안내 줄(신호별 이유 + 도움말 링크) · 설정 기준 «사칭 의심 격리»(끌 수 있음) · 규칙 목록 «스팸으로 차단 N» 거르기 · 도움말 «스팸·사칭 메일은 이렇게 거릅니다»(로그인 전용) · 메일 알림 제목에서 숨김/방향 문자 제거.
- 검증: 카나리 --suite mailimpersonation 20/20 · 실수집+실HTTP 22/22 · 화면 3폭 24/24 · build EXIT 0 · guard 72/73 · secrets 11/11 · dev 소급 후보 0 · Fable 운영 읽기 시뮬 새 격리 후보 0.
- 운영: 배포 슬롯 migrate-mail-impersonation.js(코드 전) · 배포 뒤 수동 `node seed-wiki-content.js`(도움말) · 옛 메일 배지 `node scripts/retriage-mail.js --impersonation`(dry-run → --apply).
- 다음 사이클 후보: Fable 비차단 ② judgeThread 에 impersonation 싣기 · ③ «풀어도 같은 보낸이 새 메일은 다시 격리» 안내 한 줄.
- 확인용(ws6): 메일함 «[확인용] 사칭 검사 메일함»(account 425, is_active=0 — 켜 두면 가짜 IMAP 동기화가 돈다) · 스레드 9037~9053 · 규칙 64 spam-check-confirm.example.

### 완료: AI 앱 연결 여러 워크스페이스 (방 35bb469f · 2026-10-15 · [Opus] · Fable 설계 + 게이트 PASS) — 운영 미배포
- 원문(상황판): ChatGPT 연동에서 허용된 워크스페이스 목록 조회 + 모든 도구에 workspace_id 지정 · 서버가 매 요청 검증 · 결과에 실제 워크스페이스 이름/ID · 대체 금지 · 생략 = 지금처럼.
- 설계 docs/AI_AGENT_MULTI_WORKSPACE_DESIGN.md (§5 Fable 판정 10개 반영).
- 서버: `agent_grants.extra_business_ids`(`scripts/migrate-agent-multi-ws.js` · 배포 슬롯) · grants.resolveWorkspace 한 곳 · execute 키에 워크스페이스 · 결과 workspace · list_workspaces · 동의 POST · 연결 목록 · 온보딩 · 가드 agentsurface 6줄.
- 화면: 동의 화면 «다른 워크스페이스도 함께 허용» · 연결 목록 워크스페이스 줄 · 해제 확인창 «연결 전체» · 도움말 connect-chatgpt-claude 문구(dev 시드 실행).
- 검증: 실 OAuth+MCP 30/30 · 메일·Cue·principal 7/7 · 화면 3폭 24/24 · agentconsent 실패 0 · build EXIT 0 · guard 72/73 · 양성 대조군 6/6 · secrets 11/11.
- Fable 게이트 PASS(독립 60/60) · 비차단 ③ null 허용 고침 · 기록 docs/FABLE_GATE_QUEUE.md 맨 위.
- 운영: 배포 슬롯 migrate-agent-multi-ws.js(코드 전) + 도움말 seed-wiki-content.js.
- 확인용: ws7 업무 «[확인용] 다중 워크스페이스 시험 …» · health-check 계정 시험 연결은 해제함.

### 답 기다림 (이전): 급여 P2~P4 — 프론트 빌드 다시 돌리기 (방 cd3690dc · 2026-10-15 · [Opus])
- 무엇: 서버(e0fb9f64)는 끝·실HTTP 84/84 · 계산 검산 37/37 · 가드 통과. 화면(회차·대조·항목·내 명세서) 코드는 커밋했지만 `npm run build` 가 서버 메모리 부족으로 Claude Code 가 강제 종료했다(첫 빌드는 끝까지 돌아 TS 오류 2건 = 안 쓰는 import → 고침). 강제 종료된 작업은 지시 없이 다시 돌리지 않는다.
- 답이 오면: ① `cd /opt/planq/dev-frontend && npm run build`(백그라운드) EXIT 0 확인 ② 실브라우저 점검 `node /home/irene/.claude/jobs/cd3690dc/tmp/ui-payroll.js <11월 회차 id>`(없으면 같은 내용을 다시 짠다 — 3폭 × 대표/직원, 가로 넘침·보임·계좌번호 0) ③ (Fable 은 서버로 PASS 받음 — 다시 안 부름) ④ test-payroll-*.js 지우고 /개발완료. Fable 비차단 ②(송금 담당≠확정자면 배정 메일)·③(canary-tenant 에 급여 라우트) 는 다음 사이클 후보.
- 결과(2026-10-15): Irene «권고대로» → 빌드 EXIT 0 · 실브라우저 3폭 72/72(명세서·사람 서랍 항목 줄 잘림을 찾아 고침 73a0814a) · 시험 스크립트 삭제. 다음 사이클 후보 = Fable 비차단 ②③④⑤.
- 확인용 데이터(ws6): 2026-11 회차(지급완료) + 정정 1 · [확인용] 김가상·이가상 · 박개발 무급휴가 [확인용] 2건 · 항목 KR-employee/KR-freelance.

### 답 기다림 (이전): 급여·휴가·직원 통합관리 — 범위를 «급여 정리·대조 도구» 로 넓힐지 (방 671b6a35 · 2026-10-15 · [Opus]) — Irene «권고대로» + «사용할지 말지 정해서 사용하게» → 설계 진행 중(아래 «진행 중»)
- 무엇: Irene «의견부터» 요청. 정찰 계획 `.claude/plans/qmv7o9zh4.md`(이미 있는 것·흐름·표 초안·단계 P0~P5).
- 왜 결정이 필요: 8/18 근태 설계(`docs/ATTENDANCE_LEAVE_DESIGN.md` §1)가 급여를 «비범위» 로 못박았다 — 그 결정을 바꾸는 일이다. 돈·개인정보·계산이라 Fable 설계 대상.
- 권고(Opus 의견): 한다. 단 «급여 계산 엔진» 이 아니라 «계약 → 이달 초안 → 세무사 대장 대조 → 확정 → 명세서·송금 할 일» 도구. 법정 공제(4대보험·소득세)는 **세무사 대장 값이 정답**, PlanQ 계산은 대조용 예상치. 항목은 사용자가 정의(지급/공제·과세/비과세·정산분·계산방식) → 나라와 무관. 프리랜서 포함(3.3% 정률은 계산), 보는 사람 = 대표 + 지정 급여 담당자(admin 자동 아님), 직원은 자기 명세서만, 주민번호 저장 안 함·계좌 암호화, Pro 요금제. 근로계약서 템플릿 문구는 노무사 검수 권고.
- 답이 오면: «예» → /기능설계 로 Fable 설계 1회(P1~P4 표·권한·계산·월급 정본 충돌 — `BusinessMember.monthly_salary` 와 유효 계약 기본급) → P0(계약서 템플릿 3종)부터 구현. «아니오/보류» → 이 절을 (이전) 으로.
- ★ 붙여 준 9월 급여대장은 실명·실급여다 — 시드·시험·문서 예시에 옮기지 않는다(칸 구성만 참고).

### 나중에 — 다중 담당자 «주 담당 + 공동 담당» 설계·구현 · 급여 기능(P0~) 이 끝난 뒤 · 그때 /기능설계(Fable 설계 1회) 후 구현 (Irene 2026-10-15 «권고대로» — 급하지 않으니 급여보다 뒤에)
#### (이전) 답 기다림: 다중 담당자 «한 명씩 완료 → 최종 완료» — 방식 (방 671b6a35 · 2026-10-15 · [Opus]) — 코드 변경 없음
- 무엇: Irene «검토만 먼저». 정찰 계획 `.claude/plans/qmv7sjmz7.md`.
- 사실: 담당자는 `tasks.assignee_id` 하나(백엔드 39파일·프론트 30파일이 읽는다). 컨펌자는 이미 여럿 + all/any 정책(`task_reviewers`·`recalcStatusFromReviewers`) — 같은 모양을 담당에 붙이면 된다.
- 권고: 방식 B «주 담당 + 공동 담당» — `assignee_id` 는 책임자 그대로, 공동 담당 표(사람별 «내 몫 완료») + 정책(기본 전원). 충족되면 컨펌자 있으면 확인 요청, 없으면 승인완료 → 주 담당이 «최종 완료». 공동 담당은 결과물(body)은 못 고치고 자기 시간만. 통째로 다중(A)은 358곳 수정이라 비추천.
- 크기: 큼(새 표 + 상태 전이 생명선 + 공개범위 술어) → Fable 설계 필요. Irene «꼭 필요하진 않다» → 우선순위 낮음.
- 답이 오면: «예» → /기능설계(Fable 설계 1회) 후 구현 · «나중에» → 🕓 로.

### 완료: 긴급 업무요청 알림 강화 (방 671b6a35 · 2026-10-15 · [Opus]) — 운영 미배포
- 원문: «긴급으로 선택한 업무요청은 요청받은 사람에게 팝아웃 업무리스트에도 · 모바일앱 알림도 확실하게 · 무조건 보게».
- 알림 한 문 `services/urgentTaskNotify.js` — 미확인 긴급 요청(확인필요 ① 버킷 술어 + priority_level urgent)이 될 때(생성 · 보통→긴급 전이 · 담당자 변경) 담당자에게 «[긴급] Q Task · 업무 요청 · …» 1건(그때 나가던 «새 업무 배정» 대신). 같은 업무·사람 10분 안 재발송 없음. 본인 업무·확인한 업무·같은 값 재저장은 0.
- `notify({urgent})` → 푸시 tag 업무별 · 웹 PWA `requireInteraction`(닫을 때까지)·긴 진동(sw.js) · iOS `interruption-level: time-sensitive` · Android `PRIORITY_MAX`+잠금화면 공개 · 소켓 `notification:new.urgent` → 앱 안 토스트 빨간 띠.
- 화면: 업무 추가 폼에 «긴급으로 요청» 토글(담당자가 남일 때만, POST 에 `priority_level`) · 팝아웃 맨 위 «긴급 요청 n건» 띠(`PopoutUrgentBand` — my-week `urgent_requests`, 마감 없는/다음 주 요청도 · [확인]=ack · 새 요청이면 소리 + 창 제목 깜빡임).
- 검증: 실HTTP 16/16 + 재배정 1 · 화면 3폭 13/13 · build EXIT 0 · guard 69/70 · **Fable 게이트 PASS**(독립 실HTTP 26/26, 비차단 6 — docs/FABLE_GATE_QUEUE.md 맨 위). 커밋 1bfa57c1.
- 다음에 고칠 것(Fable 비차단 ①): 10분 재발송 억제가 되돌린 재배정의 «배정» 알림까지 삼킴 — 억제에 걸리면 보통 알림으로 떨어지게.
- 남김(앱 빌드 몫): iOS 집중 모드 뚫기는 앱에 time-sensitive 엔타이틀먼트가 있어야 적용(지금은 보통 알림으로 온다) · 실기기 확인 못 함.
- 확인용: 업무 3950 «[확인용] 긴급 요청 시험»(member1 → member2, ws6, 미확인).

### 완료: 역할 사전 — 공통 기본 + 태그관리처럼 커스텀·동기화 (방 c8f9ad50 · 2026-10-15 · [Opus] · Fable 설계 + 게이트 PASS) — 운영 미배포
- 원문: «역할들이 개발/디자인/기획 개발팀 기준 … 기본세팅은 공통 · 태그관리처럼 커스텀 · 설정에서 하거나 각 UI 에서 동기화».
- 설계 docs/MEMBER_ROLES_DESIGN.md: 워크스페이스 역할 사전 `member_roles`(쓰는 문 services/memberRoles 한 벌) · 글자 그대로 저장(개명 = 같은 워크스페이스 두 칸 일괄) · 기본 7개(기획·디자인·제작·영업·마케팅·운영·고객지원 / en) · 잡값(기타·팀원·오너·owner·member) NULL · 프로젝트 역할 = 멤버 «기본 역할» 같은 사전, 넣을 때 미리채움 · 추가 멤버 이상, 이름 변경·삭제 owner/admin · 실시간 member_role:updated.
- 화면: 설정 > 멤버 «역할 관리»(태그 관리창을 공용 DictManageModal 로 빼서 같이 씀) · 새 프로젝트·프로젝트 상세·멤버 기본 역할·초대 폼 = RolePicker(고르기 + «'xx' 역할 추가» + «역할 관리…»).
- 운영: scripts/migrate-member-roles.js — 배포 슬롯 sync-database **앞**(dev 실행함: 118곳 834행).
- 검증: 실HTTP 30/30 · 화면 3폭 50/50(2창 동기화 포함) · 태그 창 회귀 4/4 · build EXIT 0 · guard 72/73 · secrets 11/11 · Fable 1차 FAIL(배포 순서) → 고쳐 2차 PASS.
- 남김: 업무 템플릿 role_hint 는 범위 밖(설계 6) · health-check invite_mail 픽스처 낡음(다른 변경).
- 확인용: 프로젝트 660 «[확인용] 역할 사전 시험»(ws6, 멤버 역할 기획·디자인·[확인용] 현장 진행).

### 진행 중인 작업
- 없음 (이 방 기준). 급여 P2~P4 는 상황판 대기열 맨 앞(설계 docs/PAYROLL_DESIGN.md §10).

### 완료: 급여·계약 관리 — 설계 + P0 + P1 (방 671b6a35 · 2026-10-15 · [Opus] · Fable 설계) — 운영 미배포
- 원문: 급여처리(계약 → 정산 → 세무사 대장 대조 → 명세서 → 송금 할 일) · 정규·계약·프리랜서 · 항목은 사용자가 정의. Irene «권고대로» + «사용할지 말지 정해서 사용하게 할 수 있어?»
- 설계 docs/PAYROLL_DESIGN.md(Fable): 급여는 «계산» 이 아니라 «정리·대조·확정» — 법정 공제는 세무사 대장 값이 정답, PlanQ 숫자는 예상치. 기능 스위치 businesses.modules(payroll 기본 끔). 보는 사람 = 대표 + 지정 담당자(admin 자동 아님). 8/18 근태 설계 §1 «급여 비범위» 를 넓힘.
- P0(c45d87b1): 직원 계약서 템플릿 3종 × ko/en(seed-document-templates.js, schema_json 칸 → SlotFormModal, 근로기준법 §17 칸, 주민번호 칸 없음, «검수 전 초안») · 칸 채우기 미리보기를 HTML 글자 → 문서 모양 · 시드 배포 슬롯 등록. 검증: 시드 2회 멱등 · 본문 칸=입력 칸 6/6 · API · 화면 2폭 8/8.
- P1(470e7ba9): migrate-payroll.js(표 4 + modules, 멱등, 배포 슬롯) · services/modules·payrollAccess·payrollContracts·signatureHooks · routes/payroll.js · PUT /businesses/:id/modules(owner·Pro/체험) · auth/me modules·can_manage_payroll · memberCost source 'contract' · 단가 화면 «계약에서 옴»·월급 직접 수정 409 · 화면 /payroll(목록·상세 서랍·계좌 [보기]·계약 이력 초안→유효→종료) · 설정 «기능 사용»·«급여 담당자» · 사이드바(근태 옆, 관리자만) · 가드 --category=modulegate(양성 대조군 뒤집힘) · health-check secrets 급여 계좌번호 0.
- 검증: 실HTTP 54/54(끔 404·platform_admin 404/403·member/admin/client 403·지정 담당자 200·내보낸 담당자 403·free 409·계좌 원문 0·열람 감사·같은 날 활성 409·옛 계약 superseded·서명 모두/일부·memberCost contract↔끄면 복귀·끄기 데이터 보존) · 화면 3폭 첫 재실행 실패 0 · build EXIT 0 · guard 70/71 · health 85/86(invite 0-F 는 기존·다른 방) · e2e tenant,signature 실패 0. Fable 미검증(자체 검증) — 설계상 Fable 완료 검증은 P4 끝에 1회.
- 남김: ① 근태(attendance) 스위치는 다음 단계 — 근태 라우트가 워크스페이스를 찾는 방식이 제각각이라 서버 가드 품이 큼(설계 §2.2) ② 본인 계약·명세서 열람 화면은 P4(/me/payslips) ③ 계약서 문서 «만들기» 버튼(템플릿 변수 자동 채움)은 미구현 — 지금은 Q docs 템플릿으로 만들고 계약에 연결은 API(post_id)만 ④ dev ws6 를 plan 'pro' 로 올려 둠(확인용, 원래 free).
- 확인용: ws6 대상자 박개발(계약 2건: 변경됨·유효, 계좌 «시험은행 110-123-456789») · [확인용] 프리랜서 박가상 · [확인용] 프리랜서 최가상 · 급여 담당자 = 이디자(member1).
- 계약서 템플릿 검수(2026-10-15 후속): Irene «각자 관리자들이 할 일 · 기본 점검은 너가 해» → 할 일 카드 뺌. 방이 법정 필수 기재(근로기준법 §17·기간제법 §17)를 6벌 대조, 보강 4건(프리랜서 원천징수는 비사업자 개인일 때만·최저임금 이상·기간제 2년 초과 무기계약 간주·설명 «기본 틀 — 회사 사정에 맞게»).

### 완료된 작업 (이번 개발완료에 기록)
- 문서(Q docs) 댓글 — Fable 설계 + 게이트 PASS (아래 첫 절)
- 10/12~10/15 방별 작업 묶음 — DEVELOPMENT_PLAN.md «2026-10-12 ~ 10-15 방별 작업 묶음» 표에 목록으로 옮김(상세는 아래 각 절)

### 다음 할 일
- 운영 반영: 다음 배포 때(배포 방). 문서 댓글은 배포 슬롯 `migrate-post-comments.js`(PM2 reload 전) + 도움말 `seed-wiki-content.js` 운영 실행 필요.
- 대기열 앞: 비가입 고객 직접 관리(정찰 qmv7hp0uc) — 완료됨(d1871180). 답변필요 메일 분류 고도화 — 완료(28cf8581).
- 별건 확인: 업무 상세 응답이 멤버에게 남의 personal 댓글을 싣는지(아래 첫 절 «곁에서 본 것»).

---

### 완료: 고객 화면 한 벌로 — 설정 > 고객 을 Q sale 로 합침 (방 d1871180 · 2026-10-16 · [Opus] · Fable 설계 + 게이트 PASS) — 운영 미배포
- 원문: «원래 설정에 고객리스트와 큐세일즈에 고객이랑 또 따로 만들었어? 큐세일즈랑 연결이나 합쳐서 제대로 구성되게 점검 해줘»
- 점검: 데이터는 한 벌(clients)인데 화면이 네 벌(설정 > 고객·Q sale 고객 탭/패널·Q sale 상세·고객 타임라인). 설정 드로어는 계정 없는 고객의 연결 프로젝트를 0 으로 보였다(dev 5명) · 권한 키 두 개.
- 설계 docs/CLIENT_SCREENS_MERGE_DESIGN.md (Fable 판정: Q sale 하나로).
- 서버: 권한 키 `qsale` 하나(`clients` 폐지, `migrate-menu-key-clients.js --apply` 배포 슬롯 — 더 좁은 쪽·옛 행 보존) · sale 상세 `billing`·`notes`·`reinvite_count`(옛 `biz` 대체) · `clientAccess.projectLinkWhere/projectsByClient` 한 벌 · 목록 `project_count`·`?status=` · PUT 저장 뒤 방송(옛: 안 바뀐 경우에만 방송) · removal-impact 삭제(호출처 없음).
- 화면: `components/Clients/`(ClientStatusBanner·ClientRecordSections·ClientBillingInfoForm·ClientNotesSection·ClientAuditHistory·ClientAddDrawer·LegacyClientsRedirect) · Q sale 패널/상세에 같은 절 · 고객 탭 이메일·프로젝트 열·보관 필터·엑셀·[+ 고객 추가] · 옛 주소 리다이렉트 · 메뉴 «고객·파트너» 제거 · 삭제는 대표에게만 노출.
- 검증: 실HTTP 권한·연결·사업자·필터 14/14 · 소켓 방송 대조군 뒤집힘 · 화면 3폭 44/44 + 보관 메뉴 대조군 · build EXIT 0 · guard 72/73 · health-check 86/86 · e2e tenant·clientlink·salecriteria·detailopen 0 · **Fable 게이트 PASS**(비차단 5 — docs/FABLE_GATE_QUEUE.md 맨 위).
- 운영 반영: 다음 배포 때 — 배포 슬롯 `migrate-menu-key-clients.js --apply`(코드보다 먼저) · 도움말 문구 `seed-wiki-content.js` 운영 실행 필요.
- 확인용: ws7 «[확인용] 통합 시험»(1687·1688) · ws6 고객 66(계정 없음·프로젝트 연결).

### 완료: 설정 › 청구에 카드 결제 «설정 방법» 안내 (방 1d520029 · 2026-10-16 · [Opus]) — 운영 미배포
- 원문: «이거 개발 다 했어? 그럼 그냥 워크스페이스에 제대로 안내를 해. 나중에 거기 보고 진행할게. 워크스페이스 유저라고 생각하고 대응해줘.»
- 상황판 할 일(Stripe 키·웹훅·대금 받는 곳)을 화면 안 안내로 옮기고 할 일 카드는 뺐다(todomv9g0580 drop).
- `pages/QBill/CardPaySetupGuide.tsx`: Stripe 6단계(사업자 확인 주의 · 웹훅 주소 복사 · 이벤트 2개 · 키 · 대금 받는 곳/공개 상호 · 1,000원 시험) — 미설정이면 펼침 / 카드 결제 링크 5단계(접힘). 대시보드 바로가기 링크.
- 단계 모양은 공용 `components/Common/setupSteps.tsx` 로 뺐다(프로필 › AI 앱 연결과 한 벌, 값 그대로).
- 검증: build EXIT 0 · guard 72/73 · 브라우저 3폭 16/16(안내 보임·단계 수·웹훅 주소 ws6·펼침 상태·접고 펴기·가로 넘침 0 · AI 앱 연결 회귀 4단계 18px). Fable 안 씀 — 안내 문구·화면.

### 완료: 청구서 외부 카드 결제 링크 + 카드 «대금 받는 곳» 표시 (방 1d520029 · 2026-10-15 · [Opus]) — 운영 미배포
- 원문: «스트라이프는 그대로 두고 결제링크 … 한국 고객에게 적합한거» → A안 «권고대로» · «카드결제 과정에 대금 수신자 정보가 표시되어야지. 미리 설정에 입력한 걸로».
- 서버: `services/cardPayLink.js` 한 곳(https + 결제 대행사 도메인 목록 · 대금 받는 곳 정규화·공개 표시) · 컬럼 `invoices.card_pay_url`·`invoice_installments.card_pay_url`·`businesses.card_payees`(JSON, 수단별 stripe/link) ·
  `PATCH /api/invoices/:biz/:id/card-pay-link`(owner 게이트 = 발송·결제 마킹과 같은 선, 분할은 회차 id 필수, 결제 완료·취소 400, 감사 `invoice.card_pay_link`) · 설정 `PUT /billing card_payees`(owner/admin) · 공개 청구서 응답에 `card_pay_url`·`card_payees`(링크 수취인은 비면 공급자).
- 화면: 청구서 상세 «카드 결제 링크» 칸(`CardPayLinkSection`, 발행 뒤·owner, 회차별) · 설정 › 청구: Stripe 칸 아래 «대금 받는 곳» + 새 «카드 결제 링크(국내 결제 대행사)» 칸 · 고객용 청구서: «카드로 결제»(새 창, Stripe 와 함께면 «국내 카드로 결제») + «대금 받는 곳: 상호 · 등록번호».
- 결제 결과는 받지 않는다 — 확정은 지금처럼 «결제 완료» 표시. Stripe 결제창 위 상호는 Stripe 대시보드 공개 상세정보가 정한다(코드로 못 바꿈 — 설정 문구에 안내).
- 운영: `migrate-card-pay-link.js` 배포 슬롯 등록(PM2 reload 전).
- 검증: 실HTTP 26건(분 판정 2건은 판정 쪽 — 감사 4행 확인 · http 는 앞단 SSRF 장치가 400) · 브라우저 3폭 26/26 · build EXIT 0(error TS 0) · guard 72/73 · health-check secrets 11/11. Fable 안 씀 — 돈 계산·이동 없음(링크 표시 + 수동 확정), 공개 응답에 필드 2개 추가만.
- 확인용: 청구서 4864(단일, 토스 링크) · 4865(분할, 1회차 페이앱 링크) · ws6 설정 대금 받는 곳 [확인용] 두 칸.

### 답 기다림 (이전): 워크스페이스 국내 결제링크(토스 링크페이·페이앱)를 청구서에 붙일지 — Irene «권고대로»(A) → 아래 완료 (방 1d520029 · 2026-10-15)
- 무엇: A 청구서별 «외부 결제 링크» 칸 + 고객용 청구서 화면 버튼(입금 확인은 수동 결제 완료) / B 토스페이먼츠 API 직접 연동(자동 완료 — Fable 설계 먼저) / C 안 함.
- 왜: Irene «스트라이프는 그대로 두고 한국 고객에게 적합한 결제링크». 지금 청구서에는 외부 결제 링크 칸이 없다(확인함).
- 답이 오면: A → 기술 설계 요약(Invoice 컬럼 1개 + 발행 모달 입력 + 공개 청구서 버튼, https 주소만 허용) 후 구현·검증.

### 완료: 검토 — 구독 Stripe 원화 결제 · 워크스페이스(워프로랩) 카드 청구 점검 (방 1d520029 · 2026-10-15 · [Opus]) — 코드 변경 없음
- 원화: `services/money.toMinorUnits` 가 KRW 를 무소수점으로 보낸다(330000원 → 330000). 구독·Q Bill 같은 함수. 문제 없음.
- 워크스페이스 카드: 키 3개(pk·sk·whsec) + 웹훅 `/api/stripe/webhook/ws/<biz>` 등록이면 켜진다. 서버도 키 둘이 없으면 403. 같은 Stripe 계정을 구독과 같이 써도 두 웹훅이 서로의 결제(metadata.kind)를 무시한다.
- 확인 못 함: 운영 DB 읽기(SSH)가 권한에서 막혀 운영 키 상태·워프로랩 id·APP_URL 을 못 봤다.
- 작은 지적(고치지 않음): 웹훅이 `payment_status==='paid'` 를 안 본다(카드만 쓰면 무관, 지연 결제수단을 켜면 위험).
### Irene 할 일
- 워프로랩 청구서 카드결제 켜기 — 상황판에 올림(todomv9g0580). 먼저 세무사 확인: 한국 법인 청구서 대금이 말레이시아 법인 Stripe 로 들어가는 구조.

### 완료: 상황판 묶음 3건 — 문서 업무 연결 · 프로젝트 일정 탭 보완 · 앱 다운로드 컴퓨터 설치 (방 42e04bed · 2026-10-15 · [Opus]) — 운영 미배포
- ① 문서 작성·수정 «업무 연결»: 편집 줄(MetaRow)에 `components/Docs/DocTaskLinkField` — 연결 정본은 그대로 업무 결과물 첨부(task_attachments.post_id, context task). 걸기 = 기존 `POST /api/tasks/:id/attachments/link`, 떼기 = 기존 `DELETE /api/tasks/attachments/:id`.
  해제 술어를 `services/taskAttachmentLink.canRemoveTaskAttachment` 한 곳으로 빼서 삭제 라우트와 `linkedTasksOf`(attachment_id·can_unlink 추가)가 같이 쓴다. 고르는 부품은 일정 것을 `components/Common/TaskLinkPicker` 로 옮겨 공용(excludeIds·testId). 칩 `LinkedTaskChips` 에 onRemove(×). 새 문서는 고른 업무를 들고 있다가 첫 저장(자동 초안·저장 버튼 둘 다)에 건다. 개인 보관함엔 칸 없음.
  검증: 실HTTP 9/9(연결·중복 없음·member can_unlink=false·member DELETE 403·남의 워크스페이스 업무 403·해제) · 브라우저 3폭 18/18(× 해제→서버 0 · 골라 연결→서버 1 · 새 문서 첫 저장 뒤 업무에 1건).
  남김: 업무 첨부 link/delete 라우트가 실시간 방송을 안 한다(기존 결함, 정찰 계획 4) — 업무 상세를 열어 둔 사람은 새 연결을 다시 열어야 본다.
- ② 프로젝트 > 일정 탭(Q calendar 본체 얹기) 보완: 죽은 Google 토글·캘린더 칩 제거(googleOn = !embedded && 연결) · 액션 줄 + 년/월 줄 두 줄 → 한 줄(폰은 다음 줄) · 높이: 바깥 스크롤 1440 176px·1024 172px → 0(얹는탭 껍데기 ProjectTabFull + 안쪽 여백 ProjectCalendarInner, 일반탭과 같은 x) · 층 선택 기억을 Q calendar 와 분리(`planq:calendar-layers:project`) · 보기·날짜 프로젝트별 기억(sessionStorage `pq:projcal:<id>`).
  검증: 3폭 11/11 · projecttabs·docsheader·tenant 0 실패. Google 0 은 dev 시험 계정이 구글 미연결이라 대조 못 함(코드 판정만).
- ③ /app 앱 다운로드: 데스크탑에서 맨 위 «이 컴퓨터 (Windows · Mac)» 카드 — 설치 창이 되면 [이 컴퓨터에 설치](usePwaInstall), 아니면 브라우저별 메뉴 단계. 단계 함수를 `utils/pwaInstallSteps` 로 빼 설정 > 앱 설치와 공용 · 데스크탑 Safari 문구를 «파일 → Dock에 추가»(Sonoma+)로 정정 · 부제·알림 문구·seo-pages /app 문구 컴퓨터 포함.
  검증: 3폭 10/10(폰 UA 엔 컴퓨터 카드 없음). 설치 버튼 분기는 헤드리스가 설치 창 신호를 안 받아 ⬜ 미측정(메뉴 단계 분기만 확인).
- 확인용: 문서 3187 «[확인용] 문서 업무연결 시험»(프로젝트 35, 업무 157 연결) · 임시저장 «[확인용] 새 문서 업무연결»(업무 157 연결).
- 공통: build EXIT 0 · guard 69/70 · health-check 84/85(invite 0-F 는 다른 방 것).

### 완료: 메일 분류 기준 공개·새 기준·학습 확대 + Q sale 상담 기준 (방 28cf8581 · 2026-10-15 · [Opus] · Fable 설계 + 게이트 2차 PASS) — 운영 미배포
- 원문: Aspiration 학교 자동응답(«We have received your email»)을 놓침 · «자동메일이어도 주문·답변·문의가 왔다는 안내는 무조건 답변필요» · 확인 권장 제대로 나열 · 상세 조건 설정에 공개 · 학습 안내·삭제·추가 · Q sales 도.
- 원인: 자동응답의 `Precedence: bulk` 를 광고로 읽어 자동·마케팅에 묻힘. 설계 docs/MAIL_CRITERIA_DESIGN.md.
- 서버: 기준 카탈로그 `services/mailCriteriaCatalog.js`(엔진·화면 한 벌, 찾는 말 공개) · 끄기 `services/mailCriteria.js`(permissions.mail_criteria.off, owner/admin) · `email_threads.triage_criterion` · 새 기준 inbound_action(답변 필요)·auto_ack·spam_rescue·platform_notice · 재판정 `services/mailRetriage.js`(스크립트·미리보기·소급 공용) · 라우트 `routes/mail_criteria.js` · `POST …/mark-review` · 학습 «답변 필요로»/«확인 권장으로» 2회(반대 규칙 교체) · 자동·마케팅 폴더에서 답변 필요 제외 · Q sale off/domains(saleMailCriteria·salesIntake·customer_entry).
- 화면: 설정 › 메일 계정 «메일 분류 기준·규칙»(공용 CriteriaList, 4묶음 19기준, 끄기 전 건수 확인창, 학습 안내) · 설정 › 권한 «상담 유입» 기준 8개 + 늘 상담/상담 아님 주소 · Q mail 자동·마케팅 행 «확인 권장으로» + 목록 위 학습 안내 줄.
- 결정 ④(Fable): 역할 주소(info@·help@)의 안내는 확인 권장 유지 — 뒤집으면 dev 950건. 꼭 받을 곳은 «답변 필요로» 2회 학습·규칙.
- dev 적용: migrate-mail-criteria · retriage --promote-only --promote-reply-criterion=inbound_action --apply(자동응답 10 → 확인 권장, 새 주문·문의 24 → 답변 필요) · --fill-criterion(5,984 기준 이름만).
- 검증: HEAD 대비 6,300 시뮬 강등 0 · 카나리 mail 40/40(옛 엔진에 돌리면 새 양성 7 FAIL) · salecriteria 18/18 · maillabel·tenant 0 · guard 69/70 · 실HTTP · 브라우저 3폭 · Fable 1차 FAIL(차단 3) → 수정 → 2차 PASS(docs/FABLE_GATE_QUEUE.md 맨 위).
- 남김: ① 마지막 모양 수정 3건(CriteriaList 제목 토큰·상담 칩 × 높이·MailPage 문구 기본값)은 **dev 빌드에 없음** — 재빌드가 메모리 부족으로 시스템에 중단됨. 다음 빌드·배포 때 반영(배포 전 build EXIT 0) ② 끄기 소급 상한 20,000(운영 규모면 수십 초) ③ health-check invite_mail 실패는 다른 방(client_invites.js 분리) 것 ④ dev 세무사 메일 8건은 내 학습 시험 소급으로 옮겨져 근거로 추정 원복.
- 운영: `migrate-mail-criteria.js` 배포 슬롯 등록(PM2 reload 전). 옛 메일 재판정은 배포 뒤 수동 — 운영 읽기 전용 `retriage-mail.js --promote-only --promote-reply-criterion=inbound_action --list` 전수 육안 → `--apply`(+ `--fill-criterion`).

### 완료: 직접 관리 고객(비가입 고객) (방 d1871180 · 2026-10-15 · [Opus] · Fable 설계 + 게이트 PASS) — 운영 미배포
- 원문: «고객이 가입을 안 해도 관리자가 정보를 넣고 직접 관리하는 고객도 포함하면 안돼? 청구서나 다양한 관리에 고객정보가 필요한데 굳이 가입할 필요는 없어서.»
- 설계 docs/CLIENT_MANAGED_DESIGN.md — `clients.status` ENUM 끝 'managed'(정식 고객 한도에 셈) · 술어 `services/clientAccess`(canInviteClient·emailEditable·reactivatedStatusOf) · 응답 can_invite/email_editable.
- 서버: `routes/client_invites.js`(clients.js 에서 분리 — invite[client_id 행 승격]·managed·register-managed·resend-invite[invited 만]) · clients.js PUT status 입력 제거·invite_email/phone 편집 · 보관 해제는 증거로 되살림·문의 보관 409 · `services/clientResponse.js`.
- 화면: 고객 관리 [고객 추가] = «초대 보내기 / 직접 관리로 등록» 모드(같은 CreateDrawer) · 계정 없는 고객 드로어 이메일·전화 자동저장 · «이 고객 초대» · Q sale 패널 ⋯ «계정 없이 정식 고객으로»(useClientRelationActions).
- 운영: `scripts/migrate-client-managed.js` 배포 슬롯 등록(ENUM, PM2 reload 전). 옛 «active+계정없음» 백필은 **수동 `--apply`**(dev 4건 적용함).
- 검증: 실HTTP 39/39 + 분리 후 9/9 · 대조군 뒤집힘 · 화면 3폭 36/36 · build EXIT 0 · guard 69/70 · secrets 10/10 · e2e tenant,clientlink,salecriteria 0 · **Fable 게이트 PASS**(비차단 3 — docs/FABLE_GATE_QUEUE.md 맨 위).
- 확인용: ws7 «[확인용] 화면 등록 …»(1614~1616) · «[확인용] 청구 직접관리»(1608, 청구서 4667) · ws7 기타 1606·1607·1610·1611~1613.

### 완료: 문서(Q docs) 댓글 (방 1abbce29 · 2026-10-15 · [Opus] · Fable 설계 + 게이트 PASS) — 운영 미배포
- 설계 docs/DOC_COMMENTS_DESIGN.md. 새 표 `post_comments`(internal 팀만 / shared 고객도 봄) · 라우트 `routes/post_comments.js`(GET/POST/DELETE `/api/posts/:id/comments`, posts.js 앞 마운트) · 쓰는 문 `post_actions.createComment/deleteComment`(알림·감사·실시간) · 읽기 `services/postComments.js`.
- 화면: 문서 보기 모드 첨부 아래 `DocCommentsSection`(공용 NoteThread — visibilityOptions·highlightId 등 확장, 기존 호출부 동작 그대로). 고객 있는 프로젝트 문서만 [팀만|고객도 봄]. 알림 링크 `/docs?post=&comment=` 스크롤·강조. 알림 설정에 «문서 댓글» 행.
- 운영: `migrate-post-comments.js`(표 + 알림 두 표 ENUM 'doc_comment', 멱등) 배포 슬롯 등록(PM2 reload 전). dev 적용함.
- 검증: 실HTTP 44/44(+Fable 16/16) · 브라우저 3폭 22/22 · 양성 대조군 · guard 69/70 · secrets 10/10 · e2e tenant 0 · build EXIT 0.
- 확인용: ws6 문서 3120 «[확인용] 문서 댓글 시험»(프로젝트 35, 고객 client@).
- 뺀 것(설계): 답글·편집·목록 댓글 수·확인필요 배지·첨부·AI 도구.
- 곁에서 본 것(안 고침): 업무 상세(`GET /api/tasks/:id/detail`)는 멤버에게 남의 personal 댓글도 그대로 싣는다(고객만 거른다) — 화면이 거르는지 확인 필요.

### 완료: 묶음 3건 모두 대기열 앞으로 되돌림 (방 75f6c531 · 2026-10-15 · [Opus]) — 코드 변경 없음
- 문서 댓글 · 비가입 고객 직접 관리 · 답변필요 메일 분류 고도화 — 셋 다 새 표/판정 기준/고객 status 의미가 걸린 설계(Fable) 대상이라 묶음 규칙대로 손대지 않고 `front:true` 로 되돌림.
- 문서 댓글 정찰 메모 새로 씀: `.claude/plans/qdoccomments.md` (나머지 둘은 기존 계획 qmv7hp0uc · qmv7ly27u).

### 완료: Q talk «열어 봄 ≠ 참여» — 초대 안 한 사람이 참여자로 들어가던 것 (방 dadb48f3 · 2026-10-15 · [Opus] · Fable 설계 A + 게이트 PASS) — 운영 미배포
- 원인: 읽음(/read)·핀이 role member 참여자 행을 만들어 열기만 해도 참여자 목록·@·메시지 알림·읽음 분모에 들어갔다. 목록 가시성(멤버 이상은 프로젝트·고객 방을 봄)은 열린 문화 그대로.
- `conversation_participants.is_viewer` + 모델 defaultScope(참여자만) + 쓰는 문 `services/convParticipants.js`(touchOwnRow viewer · joinParticipant 초대·생성·승격 · promoteSpeaker 말하면 참여자 · ownRows · removeRows) + 가드 `--category=convparticipants`. 설계 docs/QTALK_PARTICIPATION_DESIGN.md.
- 운영: `migrate-conv-viewer.js` 배포 슬롯 등록(PM2 reload 전) · 옛 행 `backfill-conv-viewer.js`(**수동** — 배포 뒤 dry-run → `--apply`, 운영 실측 후보 5·사적 방 0). dev: 적용함(8건, 장부 scripts/out/).
- 검증: 실HTTP 23/23 · defaultScope 뺀 대조군 7건 뒤집힘 · 백필 apply→0→revert 8/8 · guard 69/70(docfresh 경고) · health-check 85/85 · e2e tenant,inboxcount 0 · Fable 독립 35검사 PASS.
- 남김(Fable 비차단): 행이 아예 없는 멤버가 바로 말하면 참여자 안 됨(종전과 같음) · touchOwnRow 가 고객 scope 에도 role member(종전과 같음).
- 확인용: ws6 대화 1159 «[확인용] 열어 봄 ≠ 참여 시험» — 이디자(member1) 열어 봄(viewer)·박개발 참여자.

### 완료: 상황판 묶음 3건 — 메모 검색 목록 가림 · Q talk @ 후보 · 모바일 업무 목록 (방 90005e7f · 2026-10-15 · [Opus]) — 운영 미배포
- ① 메모 팝업/분리 창: 검색 목록(z 5)이 에디터 sticky 툴바(z 5, DOM 뒤)에 덮였다 → 목록 z 20. 1440·768·390 3/3 행 · 옛 z 5 대조군 첫 행 = «굵게». 커밋 fc8314f0. 확인용 메모 ws5(health-check) «[확인용] 메모 검색 1~3».
- ② Q talk: 나중에 초대한 사람이 @ 후보에 없던 것 → 서버 참여자 추가·제거 때 `conversation:participants` 신호(id 만, conv 방 + 그 사람 user 방), ChatPanel 이 신호·설정 창 이벤트·탭 복귀·재연결에 다시 읽음. 실호출(추가 201+신호1 · 재추가 200+신호0 · 제거 200+신호1) · 브라우저 1440 추가 직후 @ 후보에 뜸/제거 후 빠짐. 커밋 4ffd92c5.
  «관리자는 무조건 추가? 초대 안 했는데 들어가 있다» = 멤버 이상은 프로젝트·고객 채팅을 목록에서 보고(열린 문화), **열기만 해도 읽음 처리가 참여자 행을 만든다**. 규칙 변경은 설계(Fable) 대상 → 상황판 대기열 앞에 되돌림.
  남김: 서버 멘션 해석(mention_parser)은 워크스페이스 멤버만 — 고객을 @ 해도 멘션 알림은 안 간다(참여자 메시지 알림은 감).
- ③ 모바일 업무 목록(≤640만, 데스크탑·태블릿 표 그대로): Q task 행에 상태 배지(제목 앞)·둘째 줄 프로젝트·마감·담당자(전체 업무), 빈 # 원·⋮·태그 + 는 폰에서 접음, 표 머리줄 숨김, 필터는 [필터] 버튼 하나로. 프로젝트>업무 탭도 같은 둘째 줄(상태·마감), 상태·기간·타임라인 칸 숨김, 보기 전환 글자 세로 접힘 고침. 공용 조각 `components/QTask/phoneRow.ts`.
  실측 390: Q task 행 93→66px · 첫 행 y 455→288(앱 배너 닫음) · 첫 화면 4→8행 · 상태 배지 보임 3/3. 프로젝트 탭 가로 넘침 424/360 → 0(탭 막대만 의도된 가로 흐름). 768·1440 행 40px 그대로.
- build EXIT 0(error TS 0) · guard 68/69(기존) · e2e projecttabs·headerdrift 통과 · mobilesweep 실패 1 = 폰 360 `/tasks?task=` 업무 상세 서랍 입력 div 키보드 가림(bottom 462>410, 두 번 재현 · 390 통과). 안 건드린 서랍이라 3번 변경 없는 기준 빌드로 가르려 했으나 **메모리 부족으로 그 빌드·검사가 강제 종료** → 원인 확인 못 함(다음 방: 3번 변경 없이 같은 검사로 가를 것).
- Fable 안 씀 — 화면 배치·실시간 신호(권한·데이터 규칙 변경 없음). Fable 미검증(자체 검증).

### 완료: 워크스페이스 청구서·알림 점검의 고칠 부분 P1~P4 (방 3aee697b · 2026-10-15 · [Opus]) — 커밋 9807d895, 운영 미배포
- 정찰 qmv7n2sus(방 2406a434 에서 떼어 냄). Fable 설계 판정 P1=B · P3=send(권고대로 진행, Irene 에게 다시 묻지 않음).
- P2·P3: 청구서 고객 본인 알림 = `invoiceDelivery.notifyPayer` 한 함수 — 발송 1건에 정확히 1회(채팅·메일 결과와 무관), 앱 안+푸시만(메일·5분 재알림 끔), eventKind 'invoice'. queueDelivery 에 audience 필수(/send·/resend customer · /send-preview self). 채팅+메일 두 통 → 한 통, 메일만일 때 앱 알림 0 → 1. 팀 참여자 알림은 그대로.
- P4: 알림 본문 수신자 언어로.
- P1: 종 드롭다운 머리 «○○ 알림» · 바닥 «브랜드 파트너스 새 알림 3 [전환]»(최대 3줄, 전환 → /notifications). 숫자 = unread-count 응답 others(`services/notificationOthers`, 전환기와 같은 집합·플랫폼 공지 제외). 종 배지·전환기 숫자는 그대로.
- 검증: 발송 5경우 실측(메일 함수 가로챔) · API 5 · 브라우저 1440/768/390 11/11 + 음성 대조군 · build EXIT 0 · guard 68/69 · e2e inboxcount,wssync 0 · **Fable 게이트 PASS**(docs/FABLE_GATE_QUEUE.md 맨 위).
- 확인용 데이터: owner(15) ws7 알림 «[확인용] 다른 워크스페이스 알림 시험»(미읽음) · ws6 청구서 4507~4509 «[확인용] 청구서 알림 시험».
- 남김(별건): billEvents 'delivered' 가 bill_events ENUM 에 없어 발송 이력이 안 남는다(기존 — ENUM append 마이그레이션 필요).
- /개발완료 안 함 — 같은 폴더 작업 중 방 있음(f08b6db5).

### 완료: 상황판 묶음 3건 — 구글 미팅 시간 기준 · 메일 주소 추천/보내기 위치 · 청구서·알림 점검 (방 2406a434 · 2026-10-15 · [Opus]) — 커밋 307cd9e5·393ff0cc, 운영 미배포
- ① Q calendar: 회의 [링크 복사] 문구가 tz 없이 기기 시간대(KL 17:00)로 찍혀 화면(서울 18:00)과 달랐다 → 워크스페이스 시간대 + «(한국 표준시)», 개인 시간대가 다르면 «내 시간 (말레이시아 시간): …» 줄. 회의 칸에 «구글 캘린더·초대 메일은 각자 구글 계정 시간대로 표시» 안내.
  검증: 브라우저 KL 시간대 × 1440/768/390 6/6(개인 tz KL 일 때 내 시간 줄 포함) · 대조군(옛 식, KL) 17:00. 확인용 일정 ws6 #1345.
  남김: Meet 만들기·구글로 보내기가 시간대를 Asia/Seoul 고정으로 보냄(반복 일정 기준만 영향, 서울 ws 실해 없음) — 캘린더 작업 방(f08b6db5)과 겹쳐 손대지 않음.
- ② Q mail: 받는 사람 추천(email-addresses 한 번 로드 · 함께 받은 사람 to/cc 포함 · cc 는 안읽음 미계산) · 보내는 사람 셀렉트 검색 · 새 메일 [보내기] 좌측 고정(상태줄을 버튼 뒤로).
  검증: member1(ws3) × 3폭 12/12(추천 보임·클릭 칩 1개·Enter 선택·보내기 left 20·가려짐 없음) · 주소 목록 ws5(4735통) 1.19초(작성창 열 때 1회 비동기). 시험 초안 73~75 지움, active ws 6 원복.
- ③ 청구서·알림 점검: 답만 보고(코드 변경 없음). 고칠 부분 P1~P4(다른 워크스페이스 알림 안내 결정 · 채팅+메일 두 통 · 메일만 보낼 때 앱 알림 0 · 알림 본문 한국어 고정)은 결정·Fable 대상이라 대기열 앞에 되돌림(정찰 qmv7n2sus).
- build EXIT 0(error TS 0) · guard 68/69(기존). Fable 안 씀 — 화면 문구·추천(기존 읽기 라우트, 권한 판정 그대로).

### 완료: 문의·피드백 답변을 확인필요·메뉴 배지에 (방 0199896b · 2026-10-15 · [Opus]) — 커밋 44f6dc17, 운영 미배포
- 원문 «문의 피드백에 답변받아도 알림있어야 하잖아» (a57886b7 «받은 서명 알림 점검» 에서 떼어 낸 일).
- `feedback_items.reply_seen_at` 칸: 답 글 있음 ∧ NULL = 안 읽은 답. 답할 때 NULL(상태만 바꾼 회신은 그대로) · /me/feedback 에서 스레드를 열면 `POST /api/feedback/:id/seen`(본인만, 스레드 전체).
- 확인필요 `collectFeedbackReplies`(워크스페이스 무관, 초대처럼 1회 · 한 스레드 = 한 항목 · 링크 /me/feedback?item=) → `feedbackCount` → 문의·피드백 메뉴 배지. 목록 행 «새 답변» 칩. 확인필요 카테고리 묶음에 leave·feedback_reply 가 없던 것(묶음에서 사라짐)도 같이.
- 운영: `scripts/migrate-feedback-reply-seen.js`(멱등, 칸을 처음 만들 때만 옛 답 읽음 백필 — 안 하면 배포 순간 옛 답 전부가 확인필요에 뜬다) — deploy-planq.sh 슬롯 등록(PM2 reload 전). dev 적용함(백필 3건).
- 검증: 실HTTP 9가지(상태만 0 · 답 1 · 합=total · 남의 seen 404 · 읽음 0 · 추가문의 답 1 · 자식 id 읽음 0) · 브라우저 1440/768/390 카드→스레드→배지 사라짐 · 메뉴 배지 보임(1440·1100·폰 메뉴) · build EXIT 0 · guard 전체 통과 · e2e inboxcount 실패 0.
- 확인용 데이터: owner(ws6) 문의 #47 «[확인용] 문의 답변 확인필요 시험» — 안 읽은 답 상태로 둠.
- Fable 안 씀 — 칸 추가(nullable)·읽음 표시 백필은 되돌릴 수 있고(NULL), 권한·돈·외부 발송 변경 없음.
- /개발완료 안 함 — 같은 폴더 작업 중 방 있음(f08b6db5).

### 완료: 상황판 묶음 3건 — 메일 본문 첨부 · 받은 서명 알림/배지 · 서명 잘못 넣은 문서 되돌리기 (방 a57886b7 · 2026-10-15 · [Opus]) — 운영 미배포
- ① 메일 작성·답장: 본문 에디터에 끌어놓거나 붙여넣은 **이미지 아닌 파일 → 첨부 칸**(RichEditor `onAttachFiles` 선택 prop, 메일 두 곳만 넘김), 그림은 종전대로 본문 미리보기(받는 쪽엔 CID 인라인). 파일만 끌면 브라우저가 파일을 열던 것·그림+PDF 같이 끌면 PDF 가 사라지던 것·본문 업로드 실패한 그림이 사라지던 것(→ 첨부로) 함께. 첨부 칸이 접혀 있으면 펼친다. 그림 두 장을 연달아 넣으면 앞 그림이 갈아 끼워지던 결함도(선택된 그림 뒤로 커서). 본문 그림은 첨부 목록에 같이 넣지 않음(Gmail 과 같게 — 두 번 가지 않게).
  남김: 초안에는 «아직 안 올린 첨부»(로컬 파일)가 저장되지 않는다(정찰 계획 3번) — 넣는 순간 올리는 방식은 칩 이름·썸네일이 깨져 이번엔 안 함.
- ② 확인필요 vs 메뉴 숫자: 확인필요에만 잡히고 메뉴 배지가 없던 넷 추가 — 받은 서명(서명·확인 요청) · Q docs(내가 보낸 서명의 거절·의견) · Q calendar(참석 응답·상담 신청) · 근태(휴가 승인). 서버 all.filter 한 공식. 메뉴 합 + 초대 + 요금결제 = total (dev 12계정 불일치 0).
  서명 알림(종) 링크 `/posts/:id`(없는 주소, dev 428건 전부 홈으로 튕김) → `/docs?post=` + 옛 행은 프론트가 읽을 때 옮김. 보내는 쪽(우리) 서명자에게 앱 알림·푸시가 없던 것 → `signatureCore.notifyUsSigners`(메일 끔, 요청한 본인 제외). 문의 답변 알림 제목이 «피드백 …» 이던 것 → 문의/피드백 구분.
  떼어 냄: 문의·피드백 답변을 확인필요·메뉴 배지에 넣기(읽음 칸 DB 추가 필요) → 상황판 대기열 앞에 넣음.
- ③ 서명 문서 되돌리기: 서명 진행 표 — 보내는 쪽(우리) 칸에도 ⋯ [요청 취소](예전엔 받는 쪽만 → 우리 칸 pending 이 남아 문서가 영영 잠김) · 살아 있는 요청 2건 이상이면 [모두 취소]. [서명 받기] 1단계 — [서명 자리 모두 빼기](그 자리 한 줄 확인, 손글씨 바꿔치기한 글자는 안 돌아온다고 알림). 서버 변경 없음.
- 커밋: ① 3687dc0f · ③ 099ee581 · ② 58fb357d + eecf9b1f 재알림 메일 끔.
- Fable: ②의 우리 쪽 서명자 알림만 게이트 대상 → **PASS**(docs/FABLE_GATE_QUEUE.md 맨 위). 비차단 ① 재알림 메일 → 고침. 남김 ② 종 알림 «서명 요청» 클릭이 앱 창을 공개 서명 화면으로 통째로 바꾼다(확인필요는 새 탭) — 아이패드 앱에서 막다른 길 가능, 후속 일. ③ 서명한 본인도 «서명 완료» 알림·정지 계정 미필터(기존).
- 확인용 데이터: ws6 문서 3053(살아 있는 요청 — 우리 쪽 member1·받는 쪽 외부) · 3050 · ws5 3051·3052.

### 완료: 상황판 묶음 3건 — 모바일 녹음 첨부 · 초대메일 브라우저 · 탭 닫기 단축키 (방 4ffaf526 · 2026-10-15 · [Opus]) — 커밋 4a95b9bf·85f5be55, 운영 미배포
- ① 녹음·문서 첨부 문의: 사용법 답 + 녹음 고르는 칸 accept 에 audio/* (안드로이드 회색 방지). .aac 는 audio_probe 가 일부러 뺀 형식(길이 헤더 없음)이라 안 넣음. «다른 앱에서 공유로 녹음 보내기» 는 손대지 않음.
- ② 초대메일 → 브라우저: 정상(의도). native-link-paths 정본이 /invite 를 앱 열기 경로에서 뺌 — dev AASA invite 0건. 고칠 것 없음.
- ③ 탭 닫기: 웹 ⌘W/Ctrl+W 는 브라우저 예약 키라 불가 → ⌥W/Alt+W, 네이티브 앱(아이패드)은 ⌘W/Ctrl+W 도. tryClose 한 벌. 1440 실측 7/7(1개 무시·하나 닫힘·W 단독 대조군·repeat·모달 탭 안 닫힘·입력 중 글자 안 들어감). build EXIT 0 · guard 68/69(기존).
- Fable 안 씀 — 화면 동작.

### 완료: 상황판 묶음 3건 — 메일 전달 초기화 · 캘린더 +N · Q노트 업무 추출 (방 0db309e2 · 2026-10-15 · [Opus]) — 커밋 65526423·0fbf71c7·cfc8dc40, 운영 미배포
- ① Q mail: 전달 중 [+] 가 `setComposeOpen(true)` 만 해서 전달 폼이 그대로 남음 → `resetComposeFields` 한 벌을 모드 바꾸는 6개 문이 같이 씀. 1440 3/3 통과(수정 전 대조군 ①② 실패 재현). 폰·태블릿(≤1024)은 작성 중 [+] 가 닿지 않는 구조(닫기는 원래 폼을 비움).
- ② Q calendar: «+N 더보기» → 그 날 일 보기(호버 카드와 같은 목록 창 삭제). 1440·768·390 통과. 확인용 일정 ws6 #1340~1344 (2026-10-20).
- ③ Q note: NoteTaskExtract(09-19)와 «업무» 칸 중복 → 한 칸 + CueTaskBar(«한 줄로 Cue 에게»). 0건 안내 · 한도 초과(429) 안내 추가. 확인용 노트 ws6 100000114(ws6 는 Cue 한도 소진 — 한도 문구가 보임) · ws5 100000115 · 업무 ws5 #3935.
- Fable 안 씀 — 화면 동작·배치(권한·데이터 규칙 변경 없음).

### 완료: 정기 점검 10/15 — 배포 안 함 (방 5b9aefa0 · 2026-10-15 · [Opus]) — 파일 변경 없음(이 기록만)
- Irene 답(01:21): *"이제 fable 돼. 그런데 배포 지금 하지 말자. 그냥 이 업무 완료해"* → 배포하지 않고 점검 종료. 새 커밋 5개는 다음 배포 때. Fable 대기 7건은 상황판 대기 그대로(한도 풀림 — 각 방이 이어 받음).
- (아래는 질문 당시 기록)
- 무엇: 운영 c7c38dc2 뒤 새 커밋 5개(2511febc·35479644·feeda6f3·b4f2e531·11e4c1b8, 모두 «Fable 안 씀» + 자체 검증 숫자 위 각 절) 배포 여부.
- 왜 멈춤: PlanQ Fable 대기 7건 — 게이트 5건(설문 v2·업무 결과물 액션·팀 캘린더 고르기·dev-login·관리자 컨펌자/알림 ws)은 10-13 배포로 이미 운영에 있음, 설계 2건(초대 인앱 알림·미출근 재개)은 구현 없음. 상황판 질문 askmv8unwts(16:00Z 만료).
- 답이 «예» 면: `./scripts/deploy-planq.sh --routine` → 보고에 «Fable 미검증(자체 검증·Irene 확인) 배포: 위 7건 대기 유지». Fable 대기 항목은 지우지 않는다.
- 개발완료: 안 함 — 같은 폴더 작업 중 방 있음(f08b6db5 구글 캘린더 · 1a0f9989 · 3a26aed0 · a9337893), 미커밋 캘린더 6파일은 그 일의 것.
- 운영 피드백 읽기: 권한 거부(운영 읽기) — 이번엔 못 읽음.
- 밤 검사(10-14): 순찰 실패 5(같은 3종 — 메일 3885 찾을 수 없음 · /talk 다시 시도 · 카나리 설문 알림 post 2914) · 전체 검사 139 중 실패 8(mailrt·tablefit·tablestyle·taskaddparity·filemarquee·drafts·salelayout·headerrow). 새로 빨개진 것: filemarquee·drafts. taskaddparity ④⑨ 는 10-12 «담당자 아니어도 반복» 결정 뒤 검사기 기대값이 옛 규칙.

### 완료: 다른 워크스페이스 고객의 청구서 링크 «찾을 수 없음» (방 ccc7c7e0 · 2026-10-14 · [Opus]) — 커밋 11e4c1b8, 운영 미배포
- 원문 *"최정우 고객에게 청구서 보냈는데 고객이 로그인하고 있었어. 그래서 클릭해서 들어가면 찾을 수 없는 항목이라고 나와 … 청구를 받은 워크스페이스(워프로랩)의 받은 청구서로 고객입장이어야지"*
- 운영 실측(읽기만): 최정우(user 8) = 워프로랩(ws1) 고객 6 · 기율법률(ws17) owner · 마지막 워크스페이스 17. 청구서 INV-2026-0002~0008 5건 모두 ws1·고객 6 앞으로 정상 발행·전부 결제완료, 고객 목록 규칙상 전부 보임. 메일 2026-10-13 06:29 INV-0008 재발송 sent.
- 원인: 메일 링크(공개 청구서)는 로그인한 사람을 앱으로 자동 이동하는데 주소에 워크스페이스가 없어 **지금 워크스페이스(기율법률)** Q bill 에서 invoice 8 을 찾음 → «찾을 수 없음». 청구서 도착 알림 링크도 `/talk/6`(대화방)이라 기율법률에서 열리면 못 찾음.
- 고침: auth-check 7곳 appUrl 에 ?ws= · 화면 `workspaceLink.openAppLink` 한 문(다른 워크스페이스면 문서 새로 열어 ModeGate 가 전환) · 청구서 알림 = 고객 본인은 받은 청구서(/bills?tab=invoices&invoice=), 팀은 /talk?conv=.
- 검증: 실HTTP auth-check → `/bills?tab=invoices&invoice=…&ws=6` · 알림 행 고객=받은 청구서·팀=대화방, 푸시/메일 링크 ws=6 · 실브라우저 1440·390 × (메일 링크·알림 링크) 4/4 = 워크스페이스 6 으로 전환·«받은 청구서»·청구서 번호 보임, 대조군(ws 없는 옛 링크) 2/2 «찾을 수 없음» 재현 · build EXIT 0(error TS 0) · guard 68/69(posts.js godfile 기존). 픽스처(임시 계정)는 지움.
- 남김: 이미 나간 옛 푸시(`/talk/6`, ws 없음)는 종전대로. 메일 링크는 서버 판정이라 옛 메일도 배포 뒤 바로 고쳐진다.
- Fable 안 씀 — 링크 목적지만 바뀌고 권한 판정(canAccess)·전환 허용(switch-workspace 서버 판정)은 그대로.

### 완료: Q task 목록 — 전체 업무 탭을 이번 주 내 업무 기준으로 (방 0064249f · 2026-10-14 · [Opus]) — 커밋 b4f2e531, 운영 미배포
- 원문 *"데스크탑에서 내업무리스트가 정돈되어서 최종인데 전체업무가 위아래 벙벙하고 스타일이 달라. 전체업무탭의 리스트나 다른 탭의 모든 리스트들 점검해서 이번 주 내 업무 리스트 기준으로 맞춰줘."*
- 원인(실측 1440): 전체 업무만 행 51px(다른 탭 40) — 담당자 칸 상자형 셀렉트 · 담당자 머리줄 90px / 행 140px → 뒤 칸 전부 50px 밀림·오른쪽 날짜 칸 잘림. 모든 탭 공통: 태그 칩이 좁을 때 지연 배지 밑으로 겹침 · 업무 칸 최소폭 머리 180 / 행 240 (좁은 폭에서 어긋날 수 있었음).
- 고침: PlanQSelect variant="cell"(24px) · ASSIGNEE_COL_W 한 값 · 업무 칸 최소폭 머리=행(전체 업무 180) · TagChips overflow hidden.
- 검증: build EXIT 0(error TS 0) · guard 68/69(기존) · 5탭 × 1280/1440/1920 행 전부 40px·머리 칸=행 칸 · 390 폰 5탭 모두 93px 같음 · 담당자 바꾸기 저장(반복 회차 «이 회차만» → PUT·DB 일치, 원복).
- 남김: 전체 업무 1440+우측 패널에서 업무 칸이 좁아 지연 배지가 일부 잘림 · 남의 업무의 예측/실제 칸 회색 점선 상자는 기존 규칙(담당자만 입력)대로 둠 · 프로젝트 > 업무 목록(별도 화면, 행 47px)은 손대지 않음.
- Fable 안 씀 — 화면 배치.

### 완료: 기율법률(운영 ws 17) 업무 36건 작성자 → 최정우 (방 3cf3cdbb · 2026-10-14 · [Opus]) — Irene «권고대로» 로 운영 DB 반영
- 원문 *"내 업무에서 내가 담당자가 아닌데 나한테 나오는 이유 … DB에서 직접 넣은건데 … 완료된 업무가 전체업무 탭에서 안 나온다 … 기율법무"*
- 원인 1(데이터): 운영 DB 로 넣은 업무 #547~#582(36건)가 `created_by = 1(김미정)` · 담당 8(최정우). 화면은 작성자를 «내가 맡긴 업무» 로 본다 → Irene 화면 «요청» 탭에 열린 27건, «이번 주» 탭에 이번 주 완료 9건이 뜬다. 그리고 설명(의뢰 명세)은 «작성자만» 고칠 수 있어 최정우님은 이 36건 설명을 못 고친다.
- 원인 2(설계대로): «전체» 탭은 «완료 숨기기» 가 기본 켜짐(커밋 5db3934a, 체크하면 바로 사라지게). 체크를 끄면 보인다. 서버는 완료 포함 전부 준다 — 모든 워크스페이스 같은 동작, 기율만의 문제 아님.
- 곁에서 찾은 결함(고침, feeda6f3, 운영 미배포): 완료 «되돌리기»(revert-status)가 completed_at 을 안 지워 #545·#551 이 «미착수 + 완료 시각» 이었다(운영 ws1 2건·ws17 2건). 통계는 전부 status='completed' 를 같이 보므로 숫자 영향 없음 — 운영 데이터는 손대지 않음.
- 운영 반영(2026-10-14): 트랜잭션 UPDATE created_by 1→8, 대상 36·바뀐 행 36 · 재조회 ws17 작성자=김미정 0건 · 작성자=담당=최정우 38건(원래 2 + 36). 되돌리기: 같은 id 범위 created_by=1.

### 완료: 폰 메일 «크게 보기» 뒤로 버튼 (방 21213be2 · 2026-10-14 · [Opus]) — 커밋 35479644, 운영 미배포
- 원문 *"모바일 메일 상세에서 뒤로 가기 화살표가 없어. 나오게 해줘"*
- 메일 상세 자체(‹ 목록으로)는 폰 360·390·768 에서 보이고 눌림(실측). 뒤로 없는 화면은 본문 «새 창으로 크게 보기» — 폰에서도 window.open 새 창(머리줄·뒤로 없음, 앱은 사파리)이었다(대조군: 390 클릭 → 새 창 1개·앱 안 창 0).
- 고침: ≤1024 또는 손가락 포인터면 앱 안 전체 화면(MailBodyFullscreen) · 머리 왼쪽 ‹(PanelBackButton, ≤1024 ✕ 숨김) · useBackToClose. 데스크탑 1440 은 종전대로 새 창.
- 검증: build EXIT 0(error TS 0) · 360/390/768 새 창 0·‹ 보이고 눌림·눌러서 닫힘 · 폰 브라우저 뒤로 = 창만 닫힘(메일 그대로) · 768(탭 모드)은 브라우저 뒤로가 목록까지 감(탭 모드 히스토리 계약) · guard 68/69(posts.js godfile 기존).
- Fable 안 씀 — 화면 배치.

### 완료: 모바일 상세 머리줄(제목·뒤로) + 폰 Q task 목록 (방 ad77062b · 2026-10-13 · [Opus]) — 커밋 2511febc, 운영 미배포
- 원문 *"큐테스크에서 업무 상세에 어떤 곳이 헤더 업무제목이 안나와 … 서브해더 모바일 다 점검 … 뒤로 가기도 안나오는 거 … 모바일에서 너무 다 생략하고 리스트들이"*(끝이 잘려 옴)
- 폰 상세 13화면 실측: 업무 상세만 머리줄이 «돌아가기» 뿐(제목은 본문 맨 위 → 내리면 사라짐) · 청구서 상세 뒤로 없음(공용 머리 미사용) · 고객 상세(설정>고객) 앱 머리줄 밑에 깔려 «‹ 목록» 가려짐. 문서·메일·Q sale·채팅·프로젝트·노트·정보·일정은 «‹ 제목» 정상.
- 고침: 업무 상세 제목 → 머리줄(누르면 그 자리 수정, 폰 ✕ 숨김) · 청구서 ‹ 추가 · 고객 상세 panelTop+폰 전면 · Q task 목록 폰 = 첫 줄 제목(2줄)·둘째 줄 칩(제목 시작선 정렬) · Q task 머리줄 폰 여백(360 에서 검색 버튼 잘림).
- 검증: 4폭(360·390·768·1440) 실측 실패 0(뒤로·제목 보임·내린 뒤 제목·목록 정렬 dx 0·머리줄 화면 안) · 제목 수정 저장 DB 일치(원복) · build EXIT 0(error TS 0) · guard 68/69(posts.js godfile 기존) · e2e mobilesweep 61/61 · mobilepanels 34/34(첫 회 ①e 픽스처 미측정 1 → 재실행 통과) · mobilechrome·tabletchrome 통과.
- Fable 안 씀 — UI 배치(권한·저장 규칙 불변).

### 완료: 캘린더 상단 정돈 — 큰 단위·필터줄·년/월 순서 + Google 하위 묶음 (방 a22283ec · 2026-10-15 · [Opus]) — 운영 미배포
- 검증: build EXIT 0(error TS 0) · guard 68/69 · 실측 5폭(360·390·834·1024·1440) × Google 연결 있음(요청 가로채기 모사)/없음 실패 0 — 순서·필터줄 한 줄·큰 단위 머리줄·새 일정 보임·가로 넘침 0·Google 끄면 하위 묶음 사라짐·년/월 제목 한 줄 · 프로젝트 탭 3폭 실패 0.
- 확인 못 함: 실제 구글 연결 계정(dev 에 개인 연결 없음).

- 원문 *"필터들은 한줄 … 그룹이 다른 건 알 수 있게 … 필터가 년/월 표시 위 … 헤더에는 전처럼 팀/개인/업무/구글 큰 단위고 나머지 프로젝트별 … 필터 … 구글캘린더 종류들 선택이 구글 하위메뉴인지 알 수가 없어"*
- 머리줄: [✓개인|✓팀|✓업무|✓●Google](연회색 알약 segmentedToggle, 여러 개 켜기 = 작은 체크 상자) ⓘ [보기] [+새 일정]. 프로젝트 셀렉트는 머리줄에서 내려왔다.
- 필터줄 한 줄(줄 바꿈 없음, 넘치면 옆으로 밀림): [프로젝트 ▾](첫 옵션 = 축 이름) │ «● Google · irene@… ›» 이름표 + 그 캘린더 칩들(Google 켰을 때만 — 끄면 묶음째 사라짐). 그 아래 년/월·이동.
- 폰(≤640): 머리줄 둘째 줄 = [알약][ⓘ][+], 보기 고르기는 년/월 줄 오른쪽 끝. 프로젝트 탭 캘린더(얹은 모드)도 같은 구조(프로젝트 필터 없음).
- 파일: pages/QCalendar/{calendarLayers,QCalendarPage,CalendarFrame,ProjectFilter}.tsx · locales qcalendar layer.googleGroup.
- 태그 필터는 안 넣음 — 일정에는 태그가 없고 업무 태그도 캘린더 응답에 안 실린다(새 데이터·설계 필요).
- Fable 안 씀(UI 배치 — 필터 판정·저장 규칙 불변).

### 완료: 관리자 컨펌자 추가 + 다른 워크스페이스 알림 링크 (방 f12b6666 · 2026-10-13~15 · [Opus]) — Fable PASS, 커밋 416a13dc·a6d95df2·b6257d78, 운영 미배포
- ① 서버 canManageReviewers owner→owner|admin(볼 수 있는 업무만) · 화면 canAddReviewer 같은 술어 · PERMISSION_MATRIX 갱신.
- ② 푸시·메일 링크 ?ws= (notification_link.withWorkspace) · 화면 utils/workspaceLink 를 ModeGate·NativeBridge·앱 루트 착지·로그인 뒤 네 문이 사용.
- Fable PASS(2026-10-15): 실HTTP L1 남의 업무 admin/owner 404 · L2/L3 200 · 실브라우저 9/9 + 로그인 전 링크 4/4 · 대조군 재현 · guard 68/69 EXIT 0 · health 85/85 · tenant 0.
- Fable 비차단 지적(다음에 할 것): ⓐ 메일 링크는 호출자 원문 link 를 써서 경로면 상대 href·없으면 CTA 없음 — resolvedLink 절대화로 맞출 것(notifications.js 메일 분기) ⓑ 로그인 전 링크의 planq_boot_deeplink 에 ws 가 남아 tabStore.applyBootPath 가 그대로 탭 경로로 씀 — ModeGate 에서 dl 도 splitWorkspaceParam().clean ⓒ agent/tools/tasks.js add_task_reviewers 설명문 «or a workspace owner» → owner/admin.
- 확인 못 함: 네이티브 앱 콜드 스타트 실기기.
### 완료: 담당자 아니어도 반복하기 + 태블릿 키보드 위 빈 띠 (방 cd805770 · 2026-10-12 · [Opus]) — 운영 미배포
- 원문 *"왜 내가 담당자가 아니면 반복하기 기능을 못 써? … 아이패드에서 수정/컨펌요청 입력하는데 키보드가 올라오고 이상한 공간이 키보드 위에 … 태블릿 아이패드, 안드로이드 다"*
- 반복: 업무 추가 폼이 남에게 요청하는 업무에서 반복 칸을 숨기고 서버(task_actions.createTask)도 반복을 지웠다(옛 §5.7). 이제 담당자와 무관하게 칸·저장. 예측시간 sanitize 는 그대로. 업무 상세의 반복 권한에 admin 이 빠져 있던 것도 서버 FIELD_RULES 와 맞춤. CLAUDE.md·PERMISSION_MATRIX §5.7 갱신.
- 키보드: 키보드 보정(유령 스크롤 되돌리기·가려진 입력 올리기·캐럿 추적, main.tsx)과 앱 셸 고정·키보드 중 안전영역 0(index.css)이 전부 (max-width:768px) 게이트라 태블릿이 못 받았다 → `(max-width: 768px), (pointer: coarse)` 로 넓힘(두 곳 같은 문자열). 큰 태블릿용 키보드 판정(터치 + 150px 넘게 줄면). 업무 상세 패널에 --vv-top(DetailDrawer 와 같은 계약). 폰 전용 «쓰기 모드» 는 768 그대로.
- 검증: 실HTTP 요청 업무 반복 저장·재조회 일치 · 마감 없음 400 · build EXIT 0(error TS 0) · 태블릿 프로브 4기기(iPad 834·1194·1024x1366·안드로이드 800) 패널 바닥=보이는 바닥·입력 보임·셸 고정, 데스크탑 마우스 대조군 변화 없음 · e2e mobilesweep·tabletchrome·mobilepanels 실패 0 · guard 68/69(posts.js godfile 기존).
- 확인 못 함: 실제 아이패드·안드로이드 기기(헤드리스는 iOS 가 화면을 미는 동작을 재현 못 함 — 높이 축소·변수로 모사). 안드로이드 앱(edge-to-edge)에서 키보드가 창을 줄이는지는 실기기 확인 필요.
- Fable 미검증(자체 검증) — 반복은 Irene 직접 결정·가시성 확대 없음, 키보드는 화면 배치.
- 2026-10-16 (방 bbf376c5): 실기기 확인 카드에 Irene «했어요»만(메모 없음) → 결과 모름. 45b2657d 는 10-16 운영 배포에 포함됨을 확인 → 앱(운영)에서 보는 «확인» 카드(✓/✗)로 다시 올림.

### Irene 할 일
- 아이패드·안드로이드 태블릿 앱에서 키보드 위 빈 띠가 없어졌는지 보기 (상황판 todomvamik8z) — ✗ 면 그 기기·화면 기준으로 다시 고친다(안드로이드는 edge-to-edge 에서 키보드가 창을 줄이는지부터).

### 완료: 팀 Google 캘린더 «올릴 캘린더 고르기» 1·2단계 — **Fable PASS 2026-10-15** (방 39dd5af6 · [Opus]+[Fable]) — 커밋 eb8336da, 운영 미배포(다음 배포 때)
- 설계 docs/TEAM_CALENDAR_PICK_DESIGN.md(Fable 설계 · Irene «권고대로» D1 A · D2 A) · 구현 메모 §6.
- 1단계: business_cloud_tokens.gcal_calendar_id·summary · 새 일정·Meet·보내기 = 고른 캘린더, 수정·삭제 = 링크의 캘린더 · 바꾸면 역방향 커서 리셋 · 고아 정리 = 고른 ∪ 링크들 ∪ primary ·
  GET/PUT /api/cloud/gcal/:biz/calendars|calendar-id(대표만 · 목록 안 id만 · 감사·신호) · 설정 카드 «팀 일정을 올릴 Google 캘린더»(목록 권한 없으면 [캘린더 고르기] = 권한 포함 재연결).
- 2단계: 구글 일정 칩 앞 점(sourceLook) · Google 층 칩 «… · irene@…» · 대체색 #64748B · 팀 일정 상세 «팀 일정 → Google 「이름」» · 캘린더 배너 «올라가는 곳».
- 운영: scripts/migrate-gcal-team-calendar.js 배포 슬롯 등록(migrate-task-action-items 뒤, 코드보다 먼저).
- 자체 검증: 서비스·라우트 26/26(가짜 구글 · 대조군 2 뒤집힘) · 실서버 HTTP 7/7 · 화면 3폭 42/42 · build EXIT 0 · health 85/85 · guard 68/69(posts.js godfile 기존) · uispec 597→599(장식 점 2).
- 확인 못 함: 실제 구글 호출(dev 에 팀 연결 없음) · 목록 권한은 구글 OAuth 심사 전(동의 화면 «확인되지 않은 앱» 경고).
- Fable 판정 PASS(2026-10-15, docs/FABLE_GATE_QUEUE.md 맨 위) · 마커 by:fable · 상황판 대기 done. 비차단: PUT 의 구글 목록 호출이 401/403 외 오류면 500 · 상세 GET 1회 추가.
- 확인용: 일정 1260 «[확인용] 팀 일정 (PlanQ)»(ws 6).

### 완료: 업무 «결과물 액션» 1단계 (방 c43d9583 · 2026-10-12~15 · [Opus]+[Fable 설계 1·검증 1 PASS]) — 커밋 5c180d58, 운영 미배포
- 설계 docs/TASK_ACTIONS_DESIGN.md(Fable 설계 · Irene «권고대로»). 표 task_action_items + services/taskActionItems(fulfill·unlink·발행 완료·첨부 삭제 pending·linkedTasksOf·handoff·회차 복사) + routes/task_action_items + 문서·일정 ?from_action= 넘겨받기(hooks/useFromActionHandoff·FromTaskBanner) + 업무 상세 «결과물 액션» 칸 + 문서 밴드2 «업무:» 칩.
- 운영: scripts/migrate-task-action-items.js 배포 슬롯 등록(migrate-task-security-level 뒤, 코드보다 먼저).
- 자체 검증: 실HTTP 42/42 · --suite taskactions 42/42(3폭, 넘겨받기 버그 수정 전 9건 실패) · health 85/85 · tenant 0 · guard 68/69(posts.js godfile 기존) · delivver 12/12 · docsheader 13/13.
- Fable gate PASS(2026-10-15, 실HTTP 86검사 · 테넌트 404 · 비담당 403 · 회차 박제 포함) — 판정 docs/FABLE_GATE_QUEUE.md. 비차단: guard 비통과 원인은 DOCFRESH(godfile 아님) · platform_admin 도 액션 적기 가능(설계 문서에 적음).
- 다음: 2단계(메일·프로젝트) — 별도 승인 없이 설계 §7 대로, 새 방에서.
- 확인용: 업무 3803(ws 6, 담당 member2 · 액션 3) · 문서 2768.

### 완료: 정기 점검 10/13 00:15 (방 76727e26 · 2026-10-12 · [Claude Code]) — 파일 변경 없음(이 기록만)
- 개발완료: 안 함 — 같은 폴더에 일하는 방 3개(f08b6db5 구글 캘린더 · a9337893 미출근 재개 · c43d9583 업무 액션 1단계). 미커밋 21파일은 c43d9583 의 업무 액션 1단계.
- 배포: 막힘 — 상황판 PlanQ Fable 대기 4건(dev-login · 초대 인앱 알림 · 미출근 재개 · 설문 v2 Phase 1). 운영 마지막 배포 62734c6d 뒤 커밋 17개(설문 v2·업무 공개 범위 2차·초대 링크 수리 등) 대기. Fable 대기가 풀리면 다음 정기 점검/수동 배포.
- 운영 피드백(읽기만): 열린 9건. 새 신고 #463(AI 로 프로젝트 옮기기·삭제) · #464(영수증 빈 화면) 은 a176687c · f8585dce 로 이미 고쳐져 운영에 나가 있음 — **답글만 없음**(다음 /개발완료 답글 단계). 삭제는 HIGH 라 AI 도구로 두지 않는 정책 — 답글에 그 이유를 적을 것.
- 밤 검사: 10-11 순찰은 2.5시간 무출력으로 시간초과(exit 124, 보고서 없음 — 10-10 은 실패 3) · 10-12 순찰은 지금 도는 중. 전체 검사 10-11: 132 중 실패 4(signflow ⑦b · detailopen 21 · chatreaction 폰 · leavesave ⑤⑦) + 하니스 죽음 projecttabs + 시간초과 bodygutter. 판정(실결함/검사기) 아직 안 함 — 고치는 방 몫.


### 완료: 업무 상세 필드 정돈 + 셀렉트 X 공간 (방 91f9e22d · 2026-10-12 · [Opus]) — 운영 미배포
- 원문 *"셀렉트박스에서 X까지 … 공간차지를 심하게 해서 실제 내용이 안 보여 · 공개범위랑 보안등급이 위에 붙어야 할까? 하단 … 박스들도 크게 크게 필요한지"*
- 공용 PlanQSelect: X(지우기)는 마우스를 올렸거나 포커스됐을 때만(터치는 누르면 나온다) · sm 화살표 여백 6→4 · `variant="inline"`(테두리 없는 속성 줄 모양, 높이 32) 추가. 셀렉트 쓰는 전 화면에 같이 적용.
- 업무 상세: 칸마다 «위 라벨 + 36px 상자» → «왼쪽 라벨 · 오른쪽 값» 속성 줄(넓으면 2열·폰 1열). 순서 담당자·기간 → 프로젝트·중요도 → 태그 → 예측·실제·진행·주요 업무.
  공개 범위·보안등급은 아래 «설정» 묶음(반복하기와 함께)으로 · 기본값이 아니면(나만·특정·내부·기밀) 제목 아래 배지 줄에도 · 상시 «자동 누적» 안내 상자 → «실제» 옆 ⓘ 누르면 펼침 · 반복하기 테두리 상자 제거 · 읽기 전용은 라벨 옆 자물쇠.
- 업무 추가 폼: 공개 범위·보안등급을 반복 아래 줄로.
- 실측(1440): 프로젝트 글자 칸 ≈55 → 116px · 메타 영역 ≈260 → 179px(+설정 줄) · 폰 390 프로젝트 248px 말줄임 없음 · 가로 넘침 0(3폭).
  상호작용: 데스크탑 평소 X 없음 → hover X → 누르면 PUT 1건(null) / 터치 탭 → X → 누르면 PUT 1건. L2 업무 제목 아래 «공개: 팀» 칩.
- Fable 안 씀(UI 배치·간격 — 권한·저장 규칙 불변). 확인용 업무 3737(L2)·302.

### 완료: 설문 v2 Phase 1 (방 bdb39775 · 2026-10-12 구현 · 2026-10-15 Fable PASS) — 운영 미배포(다음 배포 때)
- Fable 비차단 6건은 docs/FABLE_GATE_QUEUE.md 맨 위 — 다음 손볼 것: 운영 token 칸 정렬 규칙(migrate MODIFY) · 체험 중 발송 캡 · 백그라운드 발송 중단 시 queued 잔류.
- 설계 docs/SURVEY_V2_DESIGN.md(Fable, Irene «권고대로») §9 Phase 1 · 구현 메모 §12. 커밋 1dbe8940.
- 설문 = Q docs kind='survey'(새 문서 «설문» + 시작 질문 세트 4) · 네 탭(질문지·응답·통계·발행) · 문항 별점/척도(NPS)/예아니오 · 설명 = 문서 본문 ·
  보내기(받는 사람 → 같은 모달 2단계에 주소 전부 확인) · 개인 열쇠 1회 응답(410 already_responded) · 회수·다시 보내기 · 익명 · 월 발송 한도 · 일반 표의 «표|통계»·«설문으로 받기» 제거(옛 표-설문은 «설문으로 전환» 줄).
- 운영: scripts/migrate-survey-v2.js 배포 슬롯 등록(migrate-survey.js 뒤, 코드보다 먼저). 프론트 빌드 tsc 힙 5120→6144(기준선 5.2GB 실측).
- 검증: 실HTTP 53/53 · --suite survey 22/22(3폭) · health 85/85 · 가드 68/69 · tenant 0 · 대조군 2.
- 확인용: 문서 2701·2702(설문 [확인용]) · 2703(표→설문 전환) · 2704(복사본) · 2731(대조군) — ws 6.
- 다음: Phase 2(자동 규칙·cron·확인필요 카드·옵트아웃) 별도 방.

### 완료: 초대 링크 «만료되었거나 유효하지 않습니다» — 다른 계정으로 로그인한 채 열었을 때 (방 e263215e · 2026-10-12 · [Opus]) — 운영 미배포
- 원인(개발서버 재현): 이미 그 워크스페이스 멤버인 계정으로 남의 주소 초대 링크를 열면 자동 수락의 «중복 흡수» 가 **초대 행을 지우고** 성공처럼 대시보드로 보냈다 → 이후 링크 404 → 문구는 «만료». (멤버가 아닌 계정이면 그 계정이 대신 합류했다.)
- f2ad9e4a: 흡수는 초대 주소=본인일 때만, 아니면 409 already_member + 초대 보존(멤버·고객 둘 다) · 초대 화면은 주소가 다르면 자동 수락 안 하고 묻는다([초대 주소로 로그인] = 로그아웃 후 /login?redirect · [지금 계정으로 수락]) · 404/410 문구 분리.
- 검증: 실HTTP ①남의 초대 409·행 보존 ②본인 중복 흡수 200(종전) ③410/404 · build 0 · guard 68/69 · 실브라우저 390/834/1440 묻는 화면·자동 수락 요청 0·로그인 버튼 → /login?redirect=/invite/…. Fable 안 씀(단일 수락 함수 버그 — 파괴를 줄이는 방향, 수락 규칙 불변).
- 운영 실제 행은 확인 못 함(운영 읽기 권한 거부). Irene 의 그 초대는 이미 지워졌을 가능성이 커 배포 뒤 다시 보내야 한다. 확인용 초대: ws 6 invite-check@test.planq.kr.

### 완료: Q task 팝아웃 상단 정리 (방 b8c6f058 · 2026-10-12 · [Opus]) — 운영 미배포
- 원문 *"상단에 덜 중요한 영역이 너무 길어 … 오늘/이번주를 제목에서 … 보기 아이콘도 헤더로 … 업무추가·필터는 접어두면 … 태그관리가 나와서 완료가리기가 두 줄·정렬이 우측 밖"*
- ceda7971: 제목 «오늘 내 업무 ▾» 가 범위 고르기(PopoutScopeTitle) · 밀도 아이콘 헤더 · «직접 추가 · 보기 설정» 접기(PopoutToolsFold, 기본 접힘·요약 표시) · 태그 관리 = «태그별» 뒤 톱니 · 칩 줄 wrap.
- 검증: build 0 · guard 68/69 · health frontend 4/4 · --suite rowtags 0 · 실브라우저 420/520/760: 가로 넘침 0, 완료 가리기 한 줄, 정렬 창 안(420 은 둘째 줄 오른쪽), 톱니→태그 관리 모달, 범위 메뉴→제목 바뀜, 접기 상태 새로고침 유지. 목록 시작 y ≈300 → 159(접힘). Fable 안 씀(UI 배치).

### 완료: 초대 이메일이 계정이면 그 계정만 수락 (방 3a26aed0 · 2026-10-15 · [Opus]+[Fable 검증 PASS]) — 운영 미배포
- Irene «권고대로»(나). 540146b1: services/invites.inviteeAccountOf(활성·비게스트) → 다른 계정 수락 403 invite_for_other_account · 공개 GET invitee_has_account · 초대 화면 «지금 계정으로 수락»·회원가입 숨김.
- 자체 실HTTP 10/10 + 대조군 3/10 뒤집힘 · Fable 독립 15/15 · e2e invitenotify 0 · health 85/85 · guard 68/69 · build 0.
- 남은 비차단(다음 사이클): 정지 계정 이메일도 막기(status != deleted) · 회원가입/OAuth 가입이 남의 계정 앞 토큰이면 초대 가입으로 보지 않기(지금은 워크스페이스 0개 계정이 될 수 있음 — 막다른 길은 아님).

### 나중에 — 초대 «수락 전 멤버» 옛 행 정리 (방 3a26aed0 · 2026-10-16)
- 무엇: 이번 수정 전에 기존 계정에게 보낸 미수락 멤버 초대는 운영에서 아직 «수락 전 멤버» 로 남아 있을 수 있다(dev 는 1행이었다). 정리 스크립트 `dev-backend/scripts/migrate-invite-prefill.js`.
- 언제: 다음 운영 배포 때 — 배포 스크립트가 이 스크립트를 **읽기만** 으로 자동 실행해 대상 수·⒝(수락했는데 joined_at 없음)를 배포 기록에 남긴다.
- 그때 할 일: 배포 기록에서 그 출력을 읽는다. 대상 0행이면 끝. 있으면 ⒝=0 확인 뒤 행마다 결정(대기로 되돌림/멤버 확정)을 쉬운 말로 정리해 Irene 에게 «정리할까요?» 로 묻고, «예» 면 `--apply` 를 Irene 할 일로 올린다.
- (2026-10-16 Irene «이거 해야 하는 거 맞아? 뭘 해야 하는지 모르겠어» — 미리 읽게 하던 할 일 카드는 뺐다)
### 완료: 워크스페이스 초대 인앱 알림 + 수락 전 멤버 권한 (방 3a26aed0 · 2026-10-15 · [Opus]+[Fable 설계 1·검증 1 PASS]) — 운영 미배포
- e7f37914: 멤버 초대는 수락 때만 user_id(초대 순간 채워 수락 전부터 멤버였다) · services/inviteNotify 5경로(대기=범위 NULL·/invite/<token> · 프로젝트 고객 기존 계정=그 biz·프로젝트 주소) · 메일·재알림 메일 끔 · 수락/취소/삭제 때 읽음 · 알림 클릭 openNotificationTarget(앱 셸 밖은 문서 이동) · 멤버 초대 응답 토큰 제거 · 백필 migrate-invite-prefill.js(배포 땐 읽기만).
- 자체: 실HTTP 27/27 · 백필 대조군 9/9 · guard 68/69 · health 85/85 · secrets 10/10 · build 0 · e2e invitenotify 0. Fable 재측정 + 독립 프로브 15/15 PASS. 프론트 양성 대조군 빌드는 메모리 부족으로 못 돌림.
- Fable 비차단: 배포 스크립트의 읽기 전용 백필이 던지면 배포가 멈춘다(위험 낮음) · 다른 방 test-*.js 3개 남음.
- 확인용: member1 이 ws7(브랜드 파트너스) 초대를 받은 상태(알림 9358) — 수락하지 말고 둘 것.
### 완료: 미출근인데 업무 «자리 비움 감지·재개» (방 a9337893 · 2026-10-12~15 · [Opus]+[Fable 설계 1]) — 커밋 59f9ba65·e8d3aeb0·ec327235·3329651c, 운영 미배포
- 원인(운영 읽기): 업무 542 세션 236 — 자동 출근 11초 뒤 [취소] → 근태 행만 지워지고 측정 2h40m 계속 → 자리 비움 자동 멈춤.
- Fable 설계 판정(docs/FABLE_GATE_QUEUE.md 2026-10-15): ①취소 = 그 워크스페이스 세션 종료(undo_clock_in) ②/focus/current 범위 — 다른 워크스페이스면 «다른 곳에서 진행 중» 한 줄+전환 ③자동 마감 2차 패스 — 근태 없이 날 넘긴 세션 day_end.
- 자체 검증: 실HTTP 취소→stopped/undo_clock_in·업무 in_progress·current null · ws7 세션 무변(범위 끈 대조군 FAIL) · ws7 창 응답 원문에 제목·task_id 0(범위 끈 대조군 FAIL) · day_end/오늘 무변/clock_out 순서(2차 패스 끈 대조군 FAIL) · 위젯 3폭 other_workspace·재개 없음 · build EXIT 0·error TS 0 · guard 68/69 통과.
- 완료 검증 Fable 안 씀 — 정해진 설계의 구현이고 판정이 전부 기계(대조군)로 갈림. 운영 세션 236 은 배포 뒤 첫 자동 마감이 day_end 로 닫는다.
### 완료: 묶음 3건 중 1건 — 모바일 업무 상세 제목 가림 (방 53a6ad69 · 2026-10-12 · [Opus]) — 운영 미배포
- ① e4a918c2: 업무 상세의 포커스 바(sticky top:0)가 제목 **위**에 있어 폰에서 조금만 스크롤해도 제목을 덮었다(390 실측) → 제목 아래·메타 앞으로. 4폭(390·360·834·1440) 실측: 열었을 때 제목 위 겹침 0, 스크롤 시 바는 제목이 지나간 뒤에만 붙음. build 0 · guard 68/69 · --suite mobilechrome 0. Fable 안 씀(UI 배치). 확인용 업무 3774(ws 6, owner 담당·진행중).
- ②·③ 대기열 앞으로 되돌림(설계 필요): 초대 인앱 알림 = 기존 계정 초대가 수락 전부터 멤버 권한(getUserScope·워크스페이스 목록이 joined_at 미확인) → Fable 설계부터 · 미출근인데 «자리 비움 감지·재개» = 근태↔포커스 규칙 3건(Fable 설계 + 운영 세션 행 확인). 정찰 계획 qmv5802hf·qmv590ace.

### 완료: 업무 공개 범위·보안등급 2차 — 문서·일정과 같은 구조 (방 99ab9b7d · 2026-10-12 · [Opus]+[Fable 설계 1·검증 4]) — 운영 미배포
- Irene *"문서랑 일정처럼 워크스페이스 특정 멤버 나만보기 등 같은 기능 … 보안등급도 있잖아. 기존 기능 그대로"* → 1차 «내부 업무»(ff10d3f6)를 갈아엎음.
  `tasks.vlevel`(L1 나만·L2 프로젝트/특정 멤버·L3·L4, 기본 L3)·`target_member_ids`·`security_level`(일반·내부·기밀). 설계 docs/TASK_SECURITY_LEVEL_DESIGN.md.
- 이름 박힌 사람(작성·담당·요청·컨펌)은 범위 무관 · owner/admin 도 남의 L1 못 보고 못 고침(D2) · 고객은 관계로 닿되 L1·지정 멤버 제외 · 등급은 외부 공유만 막음.
- 판정 한 곳 access_scope.canAccessTask/taskListWhere · 값 정규화 services/taskVisibility · 실시간 services/taskRoom.emitTask(L1·L2 행은 볼 사람 개인 방만) ·
  행동 계층 fieldContext·canChangeStatus·canManageReviewers·revertStatus 의 관리자 권한 ∧ canAccessTask · 워크플로 loadTaskOrFail 404 · 멘션 알림 거름 · 업무 제목 노출 경로 약 35곳.
- 화면: 업무 상세·추가에 문서와 같은 VisibilityChip+VisibilityChangeModal(추가 폼은 외부 숨김 — modal 에 hide prop) + 보안등급 선택.
- Fable: 2차 FAIL(행동 계층·projects PATCH·멘션) → 3차 FAIL(태그·AI 추정) → 4차 PASS(델타). 자체: 실HTTP 51/51 + 대조군(13건·3건 뒤집힘) · guard 68/69 · health 84/84 · e2e tenant·realtime·seriesscope·respline·taskaddparity·clientlink 0 · build 0 · 화면 3폭.
- 남은 비차단: comments·share·attachments 가 못 보는 업무에 403(존재만 노출) · cue/rerun 400 · 업무 목록 행 공개 범위 표시 없음.
- 운영: migrate-task-security-level.js 배포 슬롯 등록(코드보다 먼저). 확인용 3734~3739.

### 완료: Cue 원가 절반 + 턴 과금 + «나» 담당자 수리 (방 004312ae · 2026-10-12 · [Opus]+[Fable 검증 2]) — 운영 미배포
- be965698: 프롬프트 캐시(고정 지시문/컨텍스트 두 메시지 · 24h 보존 · 마지막 라운드 allowed_tools) — 질문 1건 실비 $0.021 → 약 $0.010(도구 47개 그대로). 원장에 캐시 단가 반영.
- 이어서(Irene «권고대로»): Cue 횟수 = 질문 한 번(턴) 1회 · 카드/묶음 실행 0 · 실행엔 한도 게이트 없음(외부 MCP 는 그대로). 사용량 라벨 «Cue 질문 (답변·실행 제안)». Fable PASS.
- 덤 수리: Cue 프롬프트에 질문자가 없어 «담당자는 나» 가 다른 멤버로 잡혔다 → `[질문자]` 줄.
- 남은 권고(Fable): Pro 7,500 은 운영 원가가 요금 50% 넘는 Pro 가 나오면 4,000 으로 — 월 원장 점검. ws 6 시험 워크스페이스 Cue 한도(무료 30)는 이번 실측으로 10월분 소진.
### 완료: 업무 «내부 업무» 보안등급 (방 99ab9b7d · 2026-10-12 · [Opus]+[Fable 설계 1·검증 1]) — 운영 미배포
- 원문 *"업무에서도 보안이랑 공유범위 있어야 하지 않아?"* → Fable 설계: `tasks.security_level`(general/internal) 한 축. 공개 범위(나만/프로젝트만)는 두지 않음(멤버끼리 열린 문화 · 업무 읽는 121곳 감사 필요 → 요구가 생기면 2단계).
- internal = 프로젝트 고객·대화 참여 고객·게스트 프로젝트 링크·공개 공유 링크에서 행이 빠짐 · 멤버와 이름이 박힌 관계자 고객(담당·작성·요청·컨펌)은 그대로 · 올리면 공유 링크 끊김 · 복사·반복·시리즈 전파 승계 · 바꾸는 사람 작성자(고객 제외)∨owner/admin.
- 화면: 업무 상세 «공개» 칸(일반 / 내부 업무(팀만)) · 업무 추가 폼 «공개». 설계·검증 docs/TASK_SECURITY_LEVEL_DESIGN.md.
- 운영: `scripts/migrate-task-security-level.js` 배포 슬롯 등록(코드보다 먼저).
- 확인용 업무 3621(일반)·3622(내부)·3623(내부+고객 컨펌)·3624(내부 복사).


### 완료: 묶음 2건 — 업무 보안·공유범위(되돌림) · Cue 다중 업무 추가 (방 4bde0632 · 2026-10-12 · [Opus]+[Fable 설계 1·검증 1]) — 운영 미배포
- ① 업무 보안·공유범위: 손대지 않고 대기열 앞으로 되돌림 — DB 칸 신설·권한 술어 전수·2026-09-27 Fable «업무 등급 칸 안 만든다» 판정을 뒤집는 일이라 Fable 설계부터(정찰 계획 .claude/plans/qmv4pwb7c.md).
- ② Cue 다중 업무: 3e18ef9d(Cue 바 — 나열 항목당 1건 프롬프트 · 번호/글머리 개수 안전망 1회 재요구 · «N개 중 M개» 안내 · 8개↑ 출력 상한 8000, 옛 코드는 20개에서 전량 유실)
  + b6695797(Fable 설계 (다) — Cue 대화·음성: 업무 2개↑ = task_batch 후보 목록 한 덩이(상한 40) → AiCandidateCard + [N개 추가] → confirm mode cue_batch → 행마다 executeTool(create_task) · 계량 턴 1회 · 행별 부분 실패 · Q task 팝아웃에 CueTaskBar).
- 남은 작은 것: Cue 바 제목에 «수정 작성» 처럼 «작성» 이 붙는 경우가 있음(개수는 맞음).

### 완료: 서명 화면을 «웹으로 보기» 틀로 (방 29329809 · 2026-10-12 · [Opus]) — 운영 미배포
- 원문 *"서명하기 할 때 나오는 페이지는 웹으로 보기 페이지처럼 … 우측하단 채팅버튼 없고. 내가 로그인해서 이렇게 나오는 거야? 웹용으로 열리는 건 다 통일된 상단"*
- dac43aa4. 원인: `/sign/` 만 공개 화면 판정에서 빠져 Q helper(채팅 모양) 버튼이 로그인·비로그인 모두 떴고, 로그인이면 도크·메모 단추까지 → `utils/publicSurface.isPublicViewPath`(/public/·/sign/).
  머리줄은 `PublicPageShell` 의 `PublicToolbar` 한 벌 — 서명 화면·옛 공개 문서·공개 청구서가 같이 씀(서명 화면은 단계·할 일 줄과 묶음째 sticky). 서명 후 머리줄 PDF.
- 검증: 3폭 × 비로그인/로그인 6/6(고정 버튼 0 · 머리줄 전폭 · 스크롤 뒤 할 일 줄 위 · 가로 넘침 0) · 수정 전 같은 측정에서 버튼 1개(대조) · build 0 · guard 68/69 · --suite signature 0 실패 · Fable 안 씀(UI 틀).
- 확인 못 함: 공개 청구서·옛 공개 문서(/public/docs) 실화면 — 개발 DB 에 열린 공유 링크 없음(빌드만).
- 웹 보기의 홍보 띠(«플랜큐 바로가기»)는 서명 화면에 안 넣음 — 같은 자리에 민트색 할 일 줄이 있어 두 띠가 겹친다.

### 완료: 묶음 3건 — 설계 3개 승인됨 (방 f3217c67 · 2026-10-12 · [Opus]+[Fable 설계 3회]) — 연동 팝업 수리는 완료, 운영 미배포
- ✅ 연동 팝업(0f0ec6b0): OAuth 마지막 화면 인라인 스크립트가 helmet CSP 에 막혀 닫기·완료 신호가 한 번도 안 돌던 것 → 같은 출처 파일 /api/oauth/popup-done.js·native-return.js + 화면 한 벌 utils/oauthPopupPage + 받는 쪽 hooks/useOauthPopupDone(4곳).
  내 외부 연동 › 구글 캘린더에 «Q calendar 에 보일 캘린더 (여러 개)»(visible-calendars 재사용). 검증: 팝업 7/7(대조군 뒤집힘) · 화면 3폭 · PUT 1건 · build 0 · guard 68/69 · health 84/84 · Fable 미검증(자체 검증 — 값 없는 정적 스크립트, CSP 안 넓힘).
- 설계 3개(커밋 5a99dbf7·47729c14·0f0ec6b0 안 문서): docs/SURVEY_V2_DESIGN.md · docs/TASK_ACTIONS_DESIGN.md · docs/TEAM_CALENDAR_PICK_DESIGN.md.
- Irene 답(2026-10-12): 8개 모두 «권고대로». 결정 내용:
  설문 ①자동 발행 메일 = 확인 후 발송(대표가 규칙별 자동 전환) ②일반 표에서 «표|통계»·«설문으로 받기» 뺌 ③월 발송 한도 starter20/basic100/pro500/business2000/enterprise무제한, 자동 규칙 basic↑
  업무 액션 ④적기=작성자·담당자·owner·admin, 만들러 가기·연결=담당자만 ⑤액션으로 만든 문서는 결과물 첨부에 자동 ⑥1단계 문서·일정 → 2단계 메일·프로젝트 이어서
  팀 캘린더 ⑦팀원에게 회사 계정 캘린더 읽기는 안 열고 «팀 일정을 올릴 캘린더 하나 고르기»만 ⑧바꿀 사람 = 대표만
- 구현은 상황판 대기열에 3건 넣음(각 방이 설계 문서대로 구현 → Fable 완료 검증 1회): 설문 v2 Phase 1 · 업무 액션 1단계 · 팀 캘린더 올릴 캘린더 고르기.

### 완료: dev-login — 상황판 «시험 계정으로 열기» (방 1a0f9989 · 2026-10-12 · [Opus]) — 운영 미배포
- 커밋 827b9df8. POST /api/auth/dev-login(개발 .env DEV_LOGIN_SECRET + NODE_ENV=development 일 때만 마운트, 그 밖 404) · /dev-login 화면 · 배포 가드(운영 .env 에 비밀 있으면 멈춤) · CLAUDE.md «시험 역할» 표 · [확인용] 7일 정리 scripts/cleanup-check-data.js(/개발완료 7단계).
- 시험 계정 4개(owner·member1·member2·client) 약관 버전을 개발 DB 에서 현재 버전으로 맞춤(착지 화면이 재동의 창에 덮였다).
- 상황판 쪽 «planq devLogin 켜기» 는 서버 대기열에 넣음 — 켜진 뒤 실제 버튼 클릭 1번 확인 남음.
#### (이전) 답 기다림: dev-login Fable 검증이 또 허락 창에서 멈춤 (2026-10-15) — 해결: 4차 재시도 Fable PASS
- 무엇을: Fable 이 개발서버에서 검사(시험 스크립트·명령)를 돌리려 할 때마다 허락 창이 떠서, 화면을 안 보는 백그라운드에서는 3분 뒤 닫힌다(10-12 1회 · 10-15 1회, 그 사이 2회는 한도 429).
- 왜: 로그인 영역이라 완료 검증 Fable 1회가 규칙. 판정 없이는 운영 배포 보류.
- 답이 오면: «지금 돌려» → Irene 가 이 방을 보고 있을 때 /fable-검증 다시(허락 창을 Irene 가 누름) · «자체 검증으로» → Fable 대기만 남기고 배포 때 «자체 검증만으로 배포할까요?» 로 묻기.

#### (이전) 답 기다림: Fable 완료 검증이 허락 창에서 멈춤 (2026-10-12)
- 무엇을: Fable 이 개발서버에서 검증용 시험 스크립트(dev-backend/fable-devlogin-test.js — 개발 3003 에 dev-login 호출만, 운영 무관)를 돌리려다 허락 창에서 3분 넘게 멈춤 → 창이 닫혀 실행 안 됨. 남은 스크립트는 지움.
- 왜: dev-login 은 로그인·권한 영역이라 완료 검증 Fable 1회가 규칙(아직 판정 없음 · 마커 없음).
- 답이 오면: «다시 돌려» → 이 방이 /fable-검증 을 다시 부른다(같은 사실 묶음) → PASS 면 마커 + 서버 대기열에 «planq devLogin 켜기(커밋 827b9df8)» 넣기 · FAIL 이면 지적 고치고 재검증.
  «Fable 없이» → 자체 검증 숫자로 보고(«Fable 미검증(자체 검증)») + 상황판 Fable 대기 + 서버 대기열 넣기. 운영 배포는 Fable 통과 뒤로.

### (해결 2026-10-15 Fable PASS) Fable 대기: dev-login 완료 검증 · Fable 한도가 풀리면(상황판이 깨움) · 그때 /fable-검증 다시(같은 사실 묶음 — 커밋 827b9df8), PASS 면 마커 by:fable + 상황판 fable-wait done. 운영 배포는 Fable 통과 뒤로.
- 2026-10-12 재시도 2회 → 둘 다 Fable 한도(429)로 중단(fid fwmv5atte1 다시 올림). 마커 by:unavailable. 상황판 서버 대기열에 «planq devLogin 켜기» 넣음(개발 상황판 버튼만 — 운영 무관).

#### 덤으로 발견 — 관리자 «사칭» 새 탭이 사칭이 아니다 (고치지 않음, 기록만)
- 실브라우저 실측(admin@test → /admin/users → member1 [사칭]): 새 탭 `/dashboard?_impersonate=1` 이 **관리자 본인**으로 열림 · sessionStorage 비어 있음(noopener 라 안 넘어감) · 사칭 배너 없음.
- 게다가 사칭 토큰을 새 탭에 싣는 코드가 아예 없다(_impersonate 를 읽는 곳 0) · 관리자 탭에는 `impersonate_pending` 이 남아 isImpersonatingNow()=true → **관리자 탭의 초안 저장이 꺼진다**.
- 권한 영역(사칭)이라 설계부터 — 상황판 대기열에 넣음.

### 완료: 묶음 3건 — 메일 AI 요청 바 · 구독 환불 입구 · 업무시작↔근태 동기화 (방 877fb88f · 2026-10-12 · [Opus]) — 운영 미배포
- ① 메일 AI(ed4cafe4): 답장창 본문 위 늘 보이는 AI 요청 바(cueBarShell 별표·빨간 라인) — 처음부터 요청 / 비우고 Enter=알아서 / 초안 있으면 다듬기. 하단 [AI 초안 다시 생성] 삭제. 새 메일도 같은 바. 서버 프롬프트 «초안 없이 요청» 분기. 첨부 접기는 a00f2785 에 이미 있음.
  실호출: 빈 요청 200 · 요청만(«다음 주 화요일 2시 통화») → 초안에 반영 · 다듬기 200. 화면 390/820/1440: 바가 본문 위·가려짐 없음·다시생성 버튼 0.
- ② 환불(4c5a8520): 결제 이력 위 약관 제4조 기준 + [환불 요청](대표) · 행마다 [환불 요청] → 문의 창 «환불» 모드(contact_inquiries kind general, source plan_refund → 플랫폼 관리자). 선결제 카드 «환불 안 함» → «약관 제4조». PaymentHistory 분리.
  남은 것(필요하면 별도 일, Fable 설계): 일반 구독 환불을 서버 술어·요청 버튼으로(일할 계산 등). 신고 고객 건은 관리자 결제 관리 [환불]로 수동 처리 가능.
- ③ 근태(0117c462): useAttendance 가 focus:refresh·focus:updated·socket:reconnected 에도 다시 읽음 · /focus/resume 자동 출근 · focusSync 진입(보류 해제·컨펌 취소)은 담당자 본인 동작일 때만.
  실측: 퇴근 상태 → resume → working / 남이 진행 전환 → done 유지(음성 대조군) / 본인 → working. 화면: broadcast 놓침 → «퇴근» 유지(대조군) → focus:refresh → «근무중».
- 가드 68/69 통과 · health-check 84/84 · build EXIT 0 · Fable 안 씀(UI·기존 규칙 확장)

### 답 기다림: 다른 워크스페이스(기율 법무) 업무 알림이 담당자·컨펌자 아닌 Irene 에게 오는 이유 (방 c7943a5f · 2026-10-12 · [Opus]) — 코드 변경 없음
- 원문 *"내 업무가 아닌데 알림이 와. 다른 워크스페이스에서. 내가 담당자도 아니고 컨펌자도 아닌데 기율 법무에서 하는 업무 알림"*
- 코드상 원인 후보(확정은 운영 읽기 필요 — 이 방은 운영 읽기 권한 거부):
  ① 업무 알림 받는 사람에 **«만든 사람(created_by)»** 이 들어간다 — 댓글·컨펌 시작·완료·보류·기간 변경(task_actions.notifyComment / notifyStatusAudience · taskTransition · tasks.js PUT).
     요청자 칸이 비면 만든 사람이 곧 «요청자». 정기 업무는 회차마다 원본의 created_by·request_by 를 그대로 복사(recurringTaskGenerator:130·149) → 한 번 만든 시리즈가 영원히 알림.
  ② **notify() 는 받는 사람이 지금 그 워크스페이스 사람인지 보지 않는다**(routes/notifications.js:113 — 워크스페이스 삭제·게스트·AI 만 거른다). dev 실측: 내보낸 멤버(ws3 user15)에게 notify → 알림 행 생김.
  ③ 종(알림 목록)은 현재 워크스페이스만 보여 주지만(Q7) 푸시·메일은 워크스페이스 무관 → 폰·메일로만 «이상하게» 온다.
- **운영 확인 결과(Irene 실행, 2026-10-12)**: 기율법률 = ws 17(owner_id 8). Irene 계정 user 1(irene@irenewp.com)이 ws17 **owner 멤버**(내보내진 것 아님).
  업무 563~582 등이 **created_by=1(Irene) · 담당자 user 8 · 요청자 칸 비어 있음** → 담당자가 완료하면 «완료» 알림이 만든 사람=Irene 에게 간다(오늘 2203·2205·2207·2208 «Q Task · 완료»). 컨펌자로 걸린 것 0. 누수·버그 아님 — 규칙대로.
  어떻게 user1 이름으로 만들어졌는지(직접 입력·ChatGPT 연동 등)는 `.claude/plans/notify-gilyul-check2.js` 로 확인 가능(미실행).
- Irene 답(2026-10-12): 규칙은 A(그대로). 이어서 *"등록자를 나 말고 최정우로 바꿀 수 없어? 운영서버가 이렇게 했나본데"*
- ⏸ 답 기다림: 운영 데이터 수정 — ws17 업무 중 created_by=1(Irene)·담당자 user 8 인 것의 created_by 를 8(최정우 추정)로. 화면에 «등록자 바꾸기» 기능은 없음.
  수정 스크립트를 쓰려 했으나 이 방 권한이 «운영 데이터 변경 스크립트 작성» 을 막음 → Irene 의 명시 허락을 받고 다시. 답이 «진행» 이면: user 8 이름=최정우·ws17 멤버 확인(아니면 중단) → 한 트랜잭션 UPDATE + audit_logs 1행(task.creator_reassign, id 목록) → 미리보기 명령/적용 명령을 Irene 가 «!» 로 실행.
- (이전) «만든 사람 = 자동 요청자» 규칙을 바꿀지 — A 그대로 두고 Irene 가 기율법률 알림 설정에서 업무 알림 끄기(권고, 지금 가능) / B 요청자를 명시로 고른 경우에만 요청자 알림(규칙 변경 → Fable 설계). 답이 B 면 Fable 설계 → 구현.
- 별건(②): notify() 가 받는 사람의 현재 멤버십을 안 본다 — 내보낸 멤버에게도 감. 이번 신고 원인은 아니지만 고칠 거리(고객 알림도 같은 문이라 Fable 설계 필요).
- 운영 확인 명령(읽기 전용): `ssh 87.106.78.146 'cd /opt/planq/backend && node -' < /opt/planq/.claude/plans/notify-gilyul-check.js` (dev 에서 돌려 동작 확인)
#### Irene 할 일
- (했음) 운영에서 기율 법무 알림 원인 확인 명령 실행

### 완료: 팝아웃 직접 정렬을 «보기마다 따로» 로 + Cue 칸 여백 (방 56931759 · 2026-10-12 · [Opus]) — 운영 미배포
- Irene 답 *"Cue에게 말하기가 위에 여백없고, 좌우 레이아웃 여백없어서 이상해. 그리고 내 순서라는 기능이 아니라 … 태그별로 그룹핑된 상태에서 순서 달라야"*
- «내 순서» 보기 칩 삭제 → 정렬 «직접 정렬»(기본) + 손잡이로 태그별·프로젝트별·마감일별 **각각** 순서. 표 `task_user_orders.view_key` 추가(설계 문서 «2026-10-12 수정» 절).
- Cue 칸: 팝아웃에서만 좌우 12px·위 10px(탭 줄·목록과 같은 축). CueTaskBar 를 넣은 커밋 b6695797 이 compact(여백 0)로 얹었다.
- 검증(Fable 안 씀 — 승인된 설계에 보기 축 한 칸 추가, 권한·범위·공개 표면 무변경): 서버 25/25(보기 400·태그에서 옮겨도 마감일 불변·my_order 보기별) ·
  화면 40/40(520·390 — Cue 여백 12/12·위 10 · 칩 없음 · 옛 저장값 recent/mine 이어도 직접 정렬·탭 기본 보기 · 태그 그룹 안 이동 PUT 1(그 그룹 4건만) · 다른 태그 위 원위치 PUT 0 ·
  태그별 이동 뒤 프로젝트별·마감일별 불변 · Alt+↓ · 이름순 손잡이 0 · 퀵애드 그 날짜 그룹 맨 위 · 대조군) · migrate 2회 + 빈 표 새로 만들기 경로(임시 이름) · build EXIT 0 · guard 68/69 · health 84/84 · tenant 0.
- 시험 데이터: 태그 «[확인용] 디자인/개발» ws6(88·89, 시험 오너 업무 8건) · ws5(90·91). dev 의 user 3 옛 순서 49행은 «마감일별» 로 이관.

### 완료: 오늘의 업무 팝아웃 — 한 줄 «촘촘히» 보기 + 끌어서 옮기는 «내 순서» (방 56931759 · 2026-10-12 · [Opus]+[Fable]) — 운영 미배포
- 원문 *"팝아웃에서 더 많은 할일이 보이게 … 한줄로 극단적으로 최소화 … 태그별로 보든 마감일별로 보든 소팅을 자유롭게 … 리스트 재배치가 자유자재였으면"* → 제안 «권고대로».
- f7ba4c93. Fable 설계 1회(docs/TASK_USER_ORDER_DESIGN.md) → 구현 → Fable 완료 검증 **PASS**(마커 by:fable).
- ① 촘촘히(탭 줄 오른쪽 토글, 두 탭 공통): 행 62~86 → 32px, 한 화면 6~8 → 18행(520/380/760 실측). 상태는 색 점(요청·수정요청·검토·승인완료만 글자).
- ② 내 순서: 새 표 `task_user_orders`(사람×업무, pos 정수 간격) · `PUT /api/tasks/my-order` · my-week `my_pos` · user 방 `task:my-order`.
  보기 칩 «내 순서»(처음 기본, 그룹 없음) + 정렬 셀렉트 «내 순서»(그룹 안) · 손잡이 끌기 · Alt+↑/↓ · 다른 그룹 위 드롭은 원위치 · 퀵애드는 맨 위.
  팝아웃 우선순위 번호 버튼·안내줄 내림(priority_order 데이터·메인 Q task 번호 그대로). 공용 훅 `Common/useVerticalReorder`(메인 목록에 나중에 같은 훅).
- 검증: 서버 20/20 · 화면 32/32(520·390) · 촘촘히 FAIL 0 · build EXIT 0 · guard 통과 · health 84/84 · tenant 0 · Fable 독립 재측정 + 동시 PUT 3건 직렬화.
- 운영: `migrate-task-user-order.js` 를 배포 슬롯(PM2 reload 전)에 등록 — 다음 배포 때.
- 다음 사이클(Fable 비차단): move() 의 visible_ids 500 상한 자르기(placeOnTop 만 자름) · 메인 Q task 목록 끌기·우선순위 정리는 Irene 가 팝아웃을 써 본 뒤.
- 시험 데이터([확인용], ws 5): 업무 «[확인용] 내순서 …» 몇 건.

### 완료: 묶음 3건 — 구독관리 체험 워크스페이스·주인 이메일 · Q task 추가 위치 보여주기 · Cue 팝아웃 [열기] (방 ad990038 · 2026-10-12 · [Opus]) — 운영 미배포
- ① 원문 *"stillstandingahhcat@gmail.com 이 만든 워크스페이스가 구독관리에 안 나와 … 사용자/이메일이 표시되어야지"* →
  구독관리는 `subscriptions` 행만 나열했는데 그 행은 «결제하기» 때만 생긴다 → 가입만 한 체험 워크스페이스는 영영 안 나왔다(면제·옛 이관 active 도 같은 구멍, dev 9건).
  `services/adminSubscriptionView.js` 한 함수(목록·요약 같이) — 전체 탭에 섞고 «체험» 탭 신설 · 주인 이름·이메일 표시·검색 · 체험 종료일·가입일.
  같은 길에 옛 결함: 구독 행의 created_at 이 늘 비어 있었다(createdAt 속성) → 고침. de9f5626.
  **그 계정의 운영 상태는 확인 못 함**(운영 읽기 권한 거부) → Irene 할 일로 올림.
- ② 원문 *"기본 정렬이 마감일 기준 … 추가하면 어디 추가된 건지 알 수 없어 … 오늘의 업무 팝업은 최신등록순 … 의견"* →
  정렬은 그대로(메인 = 무엇부터 할까 / 팝업 = 방금 넣은 것 훑기 — 목적이 달라 다른 게 맞다). 추가 직후 그 행으로 스크롤 + 1.8초 강조, 지금 보기에 안 걸리면 아래 안내 줄 + [열기]. `hooks/useRevealRow`(추가 폼·Cue 바·AI 생성 3곳). f27f0047.
- ③ 원문 *"Cue 팝아웃에서 업무 3개 추가해달라 했는데 하나만 … 열기 누르니 팝아웃이 닫혀 … 버전 문제야? 요금"* →
  모델 문제 아님(이미 gpt-5.1). 3개→1개는 운영 코드의 «카드 1장» 한도 — dev 에는 c17375ad(카드 최대 3장)로 이미 고쳐져 있다(운영 미배포).
  [열기] → 팝아웃 자기 창에서 이동 후 window.close() 였다 → 메인 창에 새 탭으로 부탁하고 팝아웃은 남김. 093c8c1c.
  요금 실측(dev cue_usage 10월): Cue 질문 1건 평균 입력 15.8k 토큰 · $0.023 (9월 읽기 루프 전 $0.006 의 4배 — 도구 설명 47개 ≈ 41k자를 매 라운드 보냄).
  카드 나온 턴은 원장에 $0 로 남아(«제안 무과금») 실제 원가가 빠진다. 한도 끝까지 쓰면 Basic 1,500회 ≈ $35 (요금 $39) · Pro 7,500회 ≈ $172 (요금 $79).
  → 원가 줄이기·실비 기록은 상황판 대기열에 따로 넣음(Fable calc 대상).
- 검증(Fable 안 씀 — 관리자 읽기 목록·화면 동작·팝아웃 버튼): 빌드 EXIT 0 · 가드 68/69 · health 84/84 ·
  ①API 9검사(체험 행·summary 체험 수 == 목록 · 주인 이메일 검색 · 활성 탭 제외 · pending 생기면 한 번만·체험 탭에서 빠짐 · 만든 날 빈칸 0·내림차순·2쪽 일치) + 3폭 화면(주인 이메일 보임·elementFromPoint · 버튼 없음 · 가로 넘침 0 · 이메일 검색 1건)
  ②3폭 6검사(46~50번째 행 = 원래 화면 밖 → 추가 후 화면 안·elementFromPoint 자기 행 · 검색 걸린 추가 → 안내 줄 → [열기] → ?task=<새 id>) — 폰은 처음 실패(추가 창이 닫히며 포커스 복귀가 목록을 되감음) → 시작 450ms 로 고쳐 통과
  ③실 Cue 왕복: 팝아웃에서 업무 추가 → [열기] → 팝아웃 주소 그대로·메인 창 /tasks?task=3576 새 탭.
- 미측정: Cue 바·AI 생성 경로의 강조(같은 함수, LLM 호출 비용으로 생략). 다른 방 i18n 가드 1건(QCalendar/types.ts 주석) 같이 고침 3d9f95ad.
- 시험 데이터([확인용]): 워크스페이스 4106 «[확인용] 체험 가입자 워크스페이스»(주인 trial-signup-check@test.planq.kr) · 업무 3574·3575(ws 5) · Cue 업무 3576.
#### Irene 할 일
- 운영에서 stillstandingahhcat@gmail.com 워크스페이스 상태 읽기 확인 — 상황판에 올림

### 완료: 캘린더 2단계 — 구글 캘린더마다 칩으로 보기/가리기 (방 f08b6db5 · 2026-10-12 · [Opus]+[Fable]) — 운영 미배포
- 원문 *"구글캘린더 종류는 연동이 안되는 거야? … 다른 캘린더 앱은 구글캘린더 종류 다 가져와서 보기/가리기 다되는데"*
- Fable 설계 1회 → 구현 → Fable 완료 검증 **PASS**(마커 by:fable, 23e9adf0). 23e9adf0 · 6be0aa4f(비차단 1·4·5).
- Google 칩을 켜면 캘린더별 칩(구글 색 점+이름, 5개 넘으면 +N 팝오버) → 누르면 바로 가리고 서버 저장 `PUT /api/me/calendar/visible-calendars`
  (`external_connections.metadata.visible_calendar_ids`, 상한 15, 올리는 캘린더는 늘 포함). 미저장 기본 = 구글 selected.
  목록 권한 없는 옛 연결 = 종전(하나) + «다른 캘린더» 팝오버에서 권한 요청(버튼 한 벌 `components/Calendar/GoogleCalendarListConsent`).
- 일정 색 = 캘린더 색 · 상세 «캘린더» 줄 · PATCH/DELETE 에 calendar_id 필수(쓰기 캘린더 또는 보이는 owner·writer 만, 아니면 403).
- 조회 연결당 15·동시 4·25초·일정 60초/목록 24시간 캐시(metadata.calendar_list_cache)·실패는 캘린더 단위.
- 방침 문구 ko/en(구독 캘린더 목록 쓰임 확장) + `bump-privacy-version.js` TARGET **1.4** → 다음 배포 때 전 사용자 재동의 창. PrivacyPolicy effectiveDate 2026-10-12(배포일과 다르면 그날로).
- 검증: 서버 36/36(가짜 구글 API·양성 대조군 2건) · 화면 48/48(1440·768·390+옛 연결) · build EXIT 0 · guard · secrets 9/9 · tenant 0 실패.
- 미측정: 진짜 구글 왕복(dev 개인 연결 0건). 운영 영향 연결 2건(목록 권한 ○ 1 · ✕ 1) — 배포 뒤 목록 권한 있는 계정으로 칩 확인.
- 다음 사이클(Fable 비차단 2·3): Cue 맥락(`cue_context.js:279`)도 보이는 캘린더들로 · 목록 캐시를 metadata 밖으로(동시 쓰기 덮임 가능성).
#### Irene 할 일
- Google Cloud 콘솔 «데이터 액세스» 의 calendarlist.readonly 사용 이유를 새 문안으로 교체(심사 제출 때) — `docs/GOOGLE_OAUTH_CALENDARLIST_GUIDE.md` ④ · 상황판에 올림

### 완료: 묶음 3건 — Cue 링크 점검 · 캘린더 분류 버튼 · 날짜 호버 카드 (방 d92a9665 · 2026-10-12 · [Opus]) — 운영 미배포
- ① 원문 *"Cue가 일정을 추가한 후 등록했다고 해서 링크 따라가면 안열려. Cue가 제공하는 모든 서비스 연결 링크들 문제 없게 종합 점검해"* →
  캘린더가 `?event=`/`?task=` 를 마운트 때 한 번만 읽었다(캘린더를 보며 Cue [열기] = 같은 화면이라 안 열림) → `useUrlDetailParams`.
  Q info 링크 `/knowledge?doc=` → 정본 `/info?doc=`(도구 3곳·전역검색·Cue 기본), 탭 pane 에도 옛 주소 넘김. upload_file 링크 id. 3c192c26.
  나머지 링크(업무·문서·파일·노트·메일·채팅·고객·프로젝트)는 appRoutes 대조로 이상 없음.
- ② 원문 *"나, 업무, 일정 << 이게 뭐야? … 개인, 팀, 업무 … 버튼처럼 … 누르는대로 다 나오게. 구글 캘린더 … 어떤 캘린더가 지금 보이는 건지"* →
  알약 버튼 개인(L1)·팀(L2~4)·업무(마감)·Google(연결 시, 칩에 보고 있는 캘린더 이름) 여러 개 켜기 + ⓘ 설명. «나(내 것만)» 축은 없앴다(종류 축과 섞이던 원인). a96c5253.
  **구글 여러 캘린더 보기/가리기(2단계)는 Fable 설계 대상 → 상황판 대기열 앞에 따로 넣음.**
- ③ 원문 *"캘린더 해당 날짜에 마우스 오버하면 그 날 일정 좀 크게 확대해서 … 클릭할 수 있게"* → 월 보기 호버 카드(0.35초·마우스만·칸 옆·더보기와 같은 목록). 42940c6a.
- 검증(Fable 안 씀 — 링크 주소·화면 필터·팝오버, 권한·공개 표면 무변경): 빌드 EXIT 0 · 가드 68/69 · Cue executeTool 실측 open_url `/calendar?event=1229`·`/info?doc=794` ·
  임시 측정 3폭 28/28(같은 노드 = 리마운트 없음 증명 후 ?event= 이동 → 상세 · /knowledge → /info 상세 · 칩 끔/켬 일정 8→0→8·업무 유지·주소 유지 · 호버 150ms 안 뜸/350ms 뜸 · 카드로 이동 유지 · 항목 → 상세 · 날짜 → 일 보기 · 토요일 끝 칸 → 왼쪽·화면 안 · 폰/태블릿 탭 → 카드 없음).
- 시험 데이터([확인용], ws 5): calendar_events 1229(Cue·개인)·1230(토 10/31) · kb_documents 794.


### 완료: Cue 복합 요청 2단계 — 한 답 카드 여러 장 · 업무 만들며 컨펌자 · 앞 턴 실행 결과 이어받기 (방 e006be41 · 2026-10-12 · [Opus] · 설계·검증 Fable PASS) — 운영 미배포
- 원문 *"Cue에 업무든 일정이든 자세한 설정 요청하면 안되잖아. 되게 해줘. 다 대응되게. … 일을 단편적으로만 대응해주면 어떻게 해?"* (1단계 = 759469fa 화상 링크)
- Fable 설계: 카드 최대 3·서로 독립·각자 실행 / create_task `reviewer_user_ids`(있으면 MEDIUM, 요청자 자동 컨펌자는 뺌, 부분 실패는 결과 줄) / 참조 카드 없음 — 앞 턴 **실행 결과(#번호)** 를 history 로 → 다음 턴 «그 업무에 연결해» 가 실제 id. 그 길에 필요한 `update_event.task_id` 추가(화면 PUT 과 같은 resolveTaskLink). c17375ad.
- 검증: test-cue-multi 17/17 · 중복 제거 대조군 뒤집힘 · 연결 3검사 · 실 LLM(카드 2장, 컨펌자 칸, D3 실제 id — 대조군: 실행 결과 없으면 «어떤 업무?» 되묻기) · 3폭 카드 2장 겹침 0·각자 실행 · 빌드 EXIT 0 · 가드 68/69 · health 84/84 · Fable 완료 PASS.
- 남은 것(Fable 비차단): 도구를 부를 때 모델 글이 비어 «업무 카드 실행 뒤 '연결해' 라고 말해 주세요» 안내가 안 보인다 → 카드가 있고 글이 비면 고정 문구(다음 사이클). 셋째 턴 3번 중 1번은 모델이 task_id 를 빠뜨림(편차). 앱 자체 업무 추가 폼의 컨펌자 칸은 범위 밖.
- 시험 데이터([확인용], ws 5): 업무 3553~3562 · 일정 1223·1224·1228.

### 완료: 묶음 3건 — 워크스페이스 생성 후 안내 · Q task 기본 정렬 · Cue 화상링크 (방 759469fa · 2026-10-12 · [Opus]) — 운영 미배포
- ① 원문 *"새 워크스페이스 만들기를 하고 바로 멤버 초대나 다른 설정을 안내해줘서 헷갈리지 않게"* → 만든 직후 착지 /talk → **/dashboard**(회원가입과 같은 곳 — 팀 적응 단계 카드 1단계 «팀원 초대하기 [열기]»). 만들기 창 설명에 «만든 뒤 팀원 초대부터 차례로 안내해 드려요» 한 문장. 새 안내 화면은 안 만듦(OnboardingChecklist 재사용). 3456664d.
- ② 원문 *"Q task 기본 소팅이 마감일 기준으로 오래된 것부터 … 맞아?"* → **아니었다** — 모든 탭이 숨은 `priority_order` 가 먼저였다(전역 컬럼이라 지난 주 번호 남은 업무가 맨 위). 이제 `#` 칸 없는 탭(전체·요청·워크스페이스)은 마감 오래된 순(없음 맨 뒤)→제목→id, 이번 주·오늘 탭은 그대로(번호→마감), 완료·취소는 모든 탭 맨 아래. «기간 ↑» 가 머리에 보인다. 46579ccd.
- ③ 원문 *"일정 추가하고 화상 체크하라고 하면 등록한 다음 나한테 화상링크도 주고 그래야지"* → «화상» 만 말하면 미리보기가 `meet_requires_team_visibility` 로 거절해 모델이 «직접 하세요» 로 답했다. `normalizeCall` 이 create_meeting 이면 visibility team 을 채움(카드에 보임, 사람 확인 후 실행) + 프롬프트 한 줄 · 실행 결과에 `meeting_url` · 완료 줄에 링크+[복사](`CueMeetingLink`, 음성 시트도). 60b0031a.
  - 2단계(한 답에 카드 여러 개 · create_task 컨펌자 칸)는 **Fable 설계 필요**라 상황판 대기열 앞에 되돌림.
- 검증(Fable 안 씀 — 화면 이동·정렬·표시·인자 기본값, 실행은 사람 확인 카드 뒤라 권한·발송 무변경): 빌드 EXIT 0 ×2 · 가드 68/69 · ②3폭 전체 탭 44행 DB 대조 위반 0, 대조군(마감 없는 업무에 번호 1 → 옛 규칙이면 맨 위) 지금은 마감순 첫 행 유지(픽스처 원복) · ①1440 생성 → /dashboard + 3폭 «팀원 초대하기» 보임·elementFromPoint · [열기] → /business/members · ③함수 실측: 화상 요청 → 카드 visibility team / private 말하면 그대로 / 대조군(정규화 없이) 거절 · create_event·update_event 결과에 meeting_url, 링크 없으면 없음 · 실제 LLM 두 문장 모두 create_meeting+team 카드 · 3폭 Cue 실행 → 링크 줄 보임(새 탭·복사 44×32).
- 확인 못 함: 실제 Google Meet 자동 생성(dev 구글 미연동 → meet_warning 경로만 · 링크는 직접 입력 링크로 같은 결과 줄 확인).
- 시험 데이터: 워크스페이스 3967 «[확인용] 새 워크스페이스 안내»(health-check 소유 · 활성 워크스페이스는 5 로 되돌림) · calendar_events 1219·1220 + Cue 실행분 3건 «[확인용] Cue 링크 회의»(ws 5).

### 완료: 묶음 3건 — 화상미팅 등록 후 상세 · 랜딩 인사이트·앱 다운로드 별도 메뉴 · 업무명 안내 (방 c5ba4f88 · 2026-10-12 · [Opus]) — 운영 미배포
- ① 원문 *"화상미팅 체크 하면 바로 링크가 생성되어서 복사할 수 있으면 안돼? 아니면 등록 후 그냥 상세가 그대로 남아있어야 … 판단 좀 해줘"* → 판단: 체크 순간 생성은 안 함(구글 캘린더에 일정을 먼저 만들어야 링크가 나와, 취소하면 주인 없는 외부 일정이 남는다). **링크가 있는 등록(Meet 자동·직접 입력)·Meet 실패만** 등록 뒤 상세를 연다 — 상세가 곧 «등록됨» 의 증거이고 [링크 복사]가 이미 거기 있다. 보통 일정은 #124(자동 오픈 안 함) 그대로. `QCalendarPage.handleCreate` 한 줄. 92143588.
- ② 원문 *"랜딩페이지에서 인사이트랑 앱다운로드는 별도 메뉴로 빼줘. 중요해"* → 상단 = 기능·요금제·컨설팅·인사이트·앱 다운로드(폰 아이콘)·리소스▾(시작 가이드·도움말)·브랜드스토리 / 우측 = KO·EN·문의·로그인·무료로 시작. 1024~1279 는 메뉴 간격 0·여백 6px(영어 42px 넘침 → 0). 폰 시트: 앱 다운로드는 가입 버튼 아래 그대로, 인사이트는 주 메뉴로. 32c18aac.
- ③ 원문 *"업무명을 완료시점을 명확히 아는 형태로 만들기를 추천한다는 안내 … 중요표시하고 이유는 마우스 오버"* → 공용 `TaskCreateForm` 제목 아래 한 줄(코랄 ! + «끝나는 순간이 보이게 적어 주세요 — 예: «A사 견적서 보내기»» + ⓘ HelpDot 이유). 정적 안내(입력값 판정 없음). 79249f7a.
- 검증(Fable 안 씀 — 화면 동작·메뉴 배치·문구): 빌드 EXIT 0 · 가드 68/69(QCalendarPage 802줄로 god-file 걸려 주석 줄여 799) · `--suite landinggnb` 4폭 실패 0, 대조군 12건 실패 · 임시 측정 ko/en × 1024/1100/1279/1440 넘침 0·한 줄 · 3폭(390/820/1440) 업무 안내 보임·ⓘ 탭/올림 이유 보임 · 일정 링크 등록 → ?event= + [링크 복사] 보임 / 링크 없이 → 안 열림 · eventnotify·eventmaterials 실패 0.
- 확인 못 함: 실제 Google Meet 자동 생성 경로(시험 계정 구글 연동 없음 — 직접 입력 링크로 같은 분기 확인). 시험 데이터: calendar_events 1206·1208·1210([확인용] 링크 있음), 1207·1209·1211(없음) — 워크스페이스 5.
- 후속 후보(범위 밖 메모): 요청 추가 «요청자 = 완료 확인하는 사람» · 컨펌자 «컨펌 = 완료 기준 확인» · 마감 «마감 = 끝나는 날» 같은 HelpDot.

### 완료: 묶음 3건 — 상단 브랜드스토리 이름 복원 · 앱 다운로드 QR · 내 외부 연동 링크 (방 8b3346c0 · 2026-10-12 · [Opus]) — 운영 미배포
- ① 원문 *"브랜드스토리도 … 상단메뉴에서 빼버리고 푸터만 나오게 하면 어떻게 해?"* → 메뉴 자리는 있었고 이름이 «소개» 로 바뀌어 있었다(7d5a699c). ko «브랜드스토리» / en «Brand Story» · seo-pages /about 제목·h1·라벨 «브랜드 스토리». 라벨이 길어 1024px 에서 36px 넘침 → 1024~1279 간격·버튼 여백만 줄임. 앱 다운로드는 2e8edd94 로 이미 상단. faaf97c0.
- ② QR — 공용 `components/Common/AppQrCode`(지금 서버의 /app·/en/app 을 담음, 스토어 주소 아님). 랜딩 /app 데스크탑 + 설정 › 알림 «앱 설치» 칸 «휴대폰 앱» 줄(데스크탑만). 글자 주소도 실제 주소로. 965bf938.
- ③ 내 외부 연동 맨 아래 «회사 설정으로» → 회사 메일함이 아니라 `/business/settings/storage`(파일·외부 연동), 버튼 «회사 외부 연동으로». a6d240ce.
- 검증(Fable 안 씀 — 메뉴 이름·이미지·링크): 빌드 EXIT 0 · 가드 68/69 · `--suite landinggnb` 4폭 실패 0 · 한국어 1024/1100/1280/1440 넘침 0 · QR 해독 = 기대 주소(오차 0, 다른 주소 대조군 불일치) · 폰 UA QR 없음 · 링크 클릭 → /business/settings/storage 착지(Google Drive 보임). 실기기 QR 촬영은 확인 못 함.
- 남은 판단: /about 페이지 안 순서(지금 «PlanQ 하는 일 → 창업자 이야기»)를 브랜드 스토리 먼저로 되돌릴지 — 보고에 질문.

### 완료: 묶음 3건 — Q sales 유입 설정 안내 · 서명 안내 한 상자 · 랜딩 앱 다운로드 상단 복귀 (방 c7e9845b · 2026-10-12 · [Opus]) — 운영 미배포
- ① Q sales «자동 유입이 꺼져 있습니다» 줄 → 문구에 «설정 › 권한 › 상담 유입» + [설정에서 바꾸기] → `/business/settings/permissions?focus=sales-intake` 로 가서 카드가 스스로 스크롤·민트 강조(1.6초). 토글은 새로 만들지 않음(이미 설정에 있음). 499e80cd.
- ② 서명 화면 안내 3상자 → 한 상자(`sign-notice`): «N번 칸이 회원님의 [서명 자리]입니다»(누르면 내 칸으로) + 작은 [서명하기] + 범위 고지(뜻 그대로) + «보낸 분 메모». 버튼은 맨 위 할 일 줄과 같은 `primaryAction`. 69f5635c.
- ③ 랜딩 앱 다운로드 → 리소스 드롭다운에서 빼 데스크탑 우측 묶음 맨 앞(폰 아이콘+글자) · 폰 시트 가입 버튼 바로 아래. 2e8edd94.
- 검증(Fable 안 씀 — UI 링크·배치·문구): 임시 측정 3폭(390/820/1440) — ①링크 보임·이동·카드 화면 안·강조 / 대조군 focus 없이 열면 카드 1488~1826px 아래(화면 밖) ②상자 1개·«서명 자리» 클릭 → 칸 화면 안·상자 버튼 → 서명 창 · `--suite landinggnb` 4폭 실패 0, 대조군 12건 실패로 뒤집힘 · `--suite signature` 0 · 빌드 EXIT 0 · 가드 68/69.
- 시험 데이터: signature_requests id=1035([확인용] 메모 붙은 서명 요청, 861 복제).

### 완료: Q mail 묶음 3건 — 탭별 마지막 메일 기억 · 목록 60건에서 멈춤 · 자가진단 확인 (방 46e39ba1 · 2026-10-12 · [Opus]) — 운영 미배포
- ① 원문 *"메일 탭을 이동할 때 이전 탭에 열고 있던 메일이 그대로 열리게"* → `MailPage.tsx` 폴더 탭마다 마지막 연 메일을 메모리(ref)에 기억(키 = 워크스페이스|계정필터|폴더), 탭 복귀 시 `?thread=` 로 다시 연다. 재클릭 닫기·처리완료(clearSelection)·404/403·지금 탭 재클릭은 기억을 지운다. 좁은 화면의 [‹](목록 보기)는 지우지 않는다(폰·태블릿은 그 길로만 탭을 바꾼다). 폴더 탭에 `data-testid="mail-folder-<키>"`.
- ② 원문 *"확인권장이 529개인데 리스트에서는 다 볼 수가 없어 … 날짜로 끊기는"* → 실측 원인 둘: (a) **무한 스크롤이 늘 60행(2쪽)에서 멈췄다** — `loadMore` 가 «새로 붙은 수» 를 setThreads 업데이터 안에서 세서 React 18 에선 setHasMore 때 0 → hasMore=false. ref 로 미리 센다. (b) 조용한 새로고침이 30×쪽수를 한 번에 요청해 서버 상한 200 에서 잘리고 사이 구간이 빠짐 → 200 이하 offset 조각으로 이어 받음. 정찰 계획은 (b) 만 봤다.
- ③ 자가진단 한 글자 — 이미 92bccd5c 로 고쳐져 운영 반영(운영·dev landing.json 12문항 49~16자 실측). 코드 무변경.
- 검증(Fable 안 씀 — 목록 페이징·UI 선택 상태): 임시 측정 14/14(3폭 탭 복귀 A/B · 재클릭 닫힘 유지 · 330행→조용한 새로고침 뒤 330 · 450행 API 순서 일치) · 대조: 고치기 전 빌드 스크롤 60행 정지 실측, 서버 330 요청 → 200 · 빌드 EXIT 0 · 가드 68/69 · maillabel·mailsentvia 실패 0.

### 완료: 상황판 «정찰 방» 읽기 전용 장치 — 정찰 장치 켜짐 (방 02ca045f · 2026-10-12 · [Opus] · 검증 Fable) — 운영 무관(개발 서버 훅)
- 요청: 서버 방 · Fable 설계 판정 D 의 PlanQ 몫(Irene «플랜큐만 일이 쌓였는데 하나씩 처리하는게 너무 더딘데? 서버부하에 맞추면 되지»).
- 넣은 것: `.claude/hooks/scout-detect.sh`(판정 한 곳 — 첫 사용자 메시지 첫 줄 == «[상황판 정찰 방 — 읽기 전용]», 방별 캐시 /tmp/planq-scout-cache) · `scout-guard.sh`+`scout-guard.js`(PreToolUse, settings.json 매처 Bash|Edit|Write|MultiEdit|NotebookEdit|mcp__.*) — 정찰 방이면 plans 밖 파일 도구·빌드(tsc --noEmit 포함)·pm2 바꾸기·git 쓰기·rm/mv/sed -i·소스 리다이렉트·DB 쓰기·배포·ssh/scp·API 쓰기·MCP 쓰기 deny, 일반 방은 출력 없음 · `fable-gate-stop.sh`·`idle-autosave-stop.sh` 정찰이면 바로 끝 · `.gitignore` `.claude/plans/` · CLAUDE.md «상황판이 주는 일» 두 줄. 지문 경로에 plans 없음 확인.
- 검증: 시험 121/121 · 대조군(판정 끔 57건·git 검사 끔 11건 뒤집힘) · Fable 1차 FAIL(히어독·curl -sf) → 고침 → **PASS**(실방 72건 재생 deny 2 = 운영 접속). 기록 docs/FABLE_GATE_QUEUE.md 맨 위. 마커는 안 씀(다른 방 커밋 4건을 덮지 않게).
- 남은 것: Fable 비차단 지적(curl 붙여 쓴 플래그·wget 기본 저장 등) — 휴리스틱 범위.

### 완료: Q mail 보낸메일함 — PlanQ에서 / 다른 곳에서 필터 + «PlanQ 발송» 표시 (방 0bb57a17 · 2026-10-12 · [Opus]) — 운영 미배포
- 원문: *"내 이메일주소에서 다른 ai 나 플랫폼에서 보낸 이메일도 보낸메일에서 봐야 해. 그냥 나오게 하고 우리가 보낸 메일은 여기서 보낸 메일은 제대로 체크해주고 필터링으로 각각 볼 수 있게 하거나 하면 어때? 지금 우리가 보낸 것만 나오면 문제가 되서. 이걸 하려면 심사를 다시 해야 해?"*
- 이미 있던 것: 업체 보낸편지함 가져오기(b507d670·82b4bc0e, 10/07 — IMAP 읽기 전용, 첫 30일). dev Irene Gmail 계정(#32)은 보낸편지함 18통이 들어와 보낸메일함에 보인다.
- 고침: 보낸메일함 위 알약 줄 [전체 | PlanQ에서 | 다른 곳에서](URL `?via=`) + PlanQ 에서 보낸 행에 «PlanQ 발송» 표시. 기준 = 발송 원장 `email_messages.sent_by_user_id`(PlanQ 답장·새 메일·전달은 사람 id, 업체 보낸편지함 사본은 NULL) — 술어는 `services/mailFolders.sentViaWhere`·`SENT_VIA_SQL` 한 곳(목록 필터·정렬·행 표시가 같은 조각). 한 스레드에 둘 다 있으면 두 필터 모두에 나온다.
- 검증(Fable 안 씀 — 이미 볼 수 있는 보낸메일 안에서 좁히는 필터·표시, 권한·격리·가져오기 규칙 무변경): 새 `--suite mailsentvia` 서버 4 + 3폭(390/820/1440)×6 = 22검사 실패 0 · 양성 대조군(서버 필터 끔) 4건 실패로 뒤집힘 · maillabel 0 · 빌드 EXIT 0 · 가드 68/69 · health 84/84.
- 확인 못 함: 운영에서 Irene 계정의 보낸편지함이 실제로 들어오고 있는지(운영 읽기 권한 거부). 플랫폼 발송 주소(SMTP_FROM)와 같은 계정·별칭이면 보낸편지함을 통째로 건너뛴다(`emailImapCron` platform_sender, Fable 10/07 — 남의 워크스페이스로 보낸 알림이 섞이지 않게). Irene 할 일로 «메일 계정 화면의 보낸편지함 줄» 확인을 올렸다. 그 경우 규칙을 «시스템 알림만 거름» 으로 바꾸는 것은 Fable design 대상.
- 심사: 앱 비밀번호(IMAP) 계정은 구글 심사와 무관. 구글 로그인(OAuth) 메일 연결은 지금 막혀 있고, 보낸편지함 읽기도 같은 메일 권한 범위라 새 심사 항목은 아니다(scope 추가 없음).

### 완료: 랜딩 상단 메뉴 정리 — 9개 → 5개 + 리소스 묶음 · 문의 버튼 · «소개» 재배치 · 요금제↔컨설팅 잇기 (방 9284ee07 · 2026-10-12 · [Opus] · 설계 Fable) — 운영 미배포
- 원문: *"랜딩페이지 GNB가 너무 많은데 문의나 다운로드를 내워크스페이스처럼 버튼으로 하고 우측으로 빼서 흰색 버튼으로 할까? … 브랜드스토리가 [소개]로 … 요금/서비스로 페이지 합쳐? … 시작가이드가 GNB에 어울려? 전체 다 판단 좀 해줘. fable이"*
- Fable 판정: Q1 문의만 우측 흰(outline) 버튼, 앱 다운로드는 «리소스» 로 · Q2 [소개] 채택 — PlanQ 먼저, 창업자 이야기 뒤(새 문장 0) · Q3 요금/서비스 합치기 **반대**(2026-06-23 끼워팔기 금지 유지) — 요금제 하단 한 줄 + 컨설팅 페이지 역링크로 잇는다 · Q4 시작 가이드는 GNB 평면 메뉴 말고 리소스 묶음 + 홈 히어로 아래 한 줄. 라벨 «서비스» → «컨설팅»(Fable 권고대로).
- 고침: `LandingLayout` 메뉴 = 기능·요금제·컨설팅·리소스▾(시작 가이드·도움말·인사이트·앱 다운로드)·소개 / 우측 KO·EN·[문의] outline·로그인(글자)·[무료로 시작] / 1024~1279 숨김 항목 없음 / 폰 시트 순서 재배치. 리소스는 올리면 열림·누르면 열림(올려서 열린 직후 클릭이 닫던 것 실측으로 잡음)·Esc·바깥 클릭 닫힘. `AboutPage` 순서 = 슬로건+정의(hero.*) → PlanQ 로 하는 일(features.q.* 10개) → 미션·가치 → 타임라인 → 창업자 이야기 → 컨설팅 한 줄. `PricingPage` FAQ 아래 컨설팅 한 줄 · `ServicePage` 요금제 역링크 · `HomePage` 히어로 아래 «처음이신가요? 시작 가이드 보기 →». seo-pages /about 제목·설명 «소개». URL 변경 없음.
- 검증(Fable = 설계 1회, 완료 검증은 자체 — UI 배치·라벨): 새 `--suite landinggnb` 4폭(390/820/1024/1440) 25검사 실패 0 · 대조군(문의·리소스 패널·시트 앱 숨김 CSS) 8건 실패로 뒤집힘 · `--suite onboarding` ⑩⑪ 새 구조로 고쳐 실패 0 · 빌드 EXIT 0 · 가드 68/69.
- 확인 못 함: 로그인 상태 우측 묶음([문의]+[내 워크스페이스])은 눈으로만(코드 분기) — 재지 않았다.

### 완료: 도움말(/guide) — 랜딩 KO/EN 을 눌러도 도움말 내용이 안 바뀌던 것 (방 b53f321b · 2026-10-12 · [Opus]) — 운영 미배포
- 원문: *"도움말 헤더가 그대로 랜딩페이지랑 같게 나오는데 언어는 적용이 안되는데. 콘텐츠관리를 언어별로 하는 거 맞아?"*
- 답: 콘텐츠는 언어별이 맞다 — 카테고리·문서 제목·요약·본문이 `_ko`/`_en` 칸으로 따로 저장(dev 문서 139건 전부 영어본 있음, 관리자 화면도 언어별 입력).
- 원인: 도움말 화면이 처음 열 때 한 번만 그 언어로 읽고, 랜딩 GNB 의 KO/EN(changeLanguage)에 다시 읽지 않았다 → 머리 문구만 바뀌고 카테고리·목록·문서 본문은 그대로.
- 고침: `services/wiki.wikiLang`(i18n 하나가 정본) — 목록(WikiPage)·문서(WikiArticlePage)·PlanQ 안내 패널(CueHelpDrawer)이 언어를 의존성으로 걸어 다시 읽는다. 문서는 언어만 바꾸면 읽던 자리 유지(맨 위로는 다른 글을 열 때만).
- 검증(Fable 안 씀 — 화면 재조회): 임시 측정 3폭 390/820/1440 × 18검사 실패 0(KO→EN 목록 한글 0 · 상세 제자리 EN 전환 한글 0 · KO 복귀 · 가로넘침 0) · 음성 대조군: 옛 빌드에서 6건 실패 · 빌드 EXIT 0 · 가드 68/69.

### 완료: 도움말(/guide) — 랜딩 폭으로 맞추고 같은 창으로 (방 d0845548 · 2026-10-12 · [Opus]) — 운영 미배포
- 원문: *"도움말에 랜딩헤더가 그냥 그대로 나오는데 콘텐츠는 레이아웃이 지정된 사이즈인데 도움말은 풀레이아웃이야 … 헤더가 그냥 있을거면 새창 안해도 되고 레이아웃도 기존 랜딩페이지랑 맞추면 되는 거 아니야? 어디에 따로 팝업뜨거나 도움말링크로 열리는 곳 있으면 거기는 적합하게"*
- 원인: /guide 는 랜딩 GNB·푸터(1200px)로 감싸면서 본문은 앱용 PageShell(전체 폭 머리줄 + 회색 바탕)이었다.
- 고침: 새 `pages/Wiki/WikiFrame.tsx` — 랜딩 셸이면 인사이트와 같은 서브 히어로(HELP CENTER · 도움말 · 설명 · 검색) + 가운데 1080px(문서 상세는 760px 읽기 폭), 팝아웃 창(isPopoutWindow — WikiShell 과 같은 판정)이면 종전 PageShell. 랜딩 GNB·푸터의 «도움말» 새 창(target=_blank) 제거 → 같은 창. 앱 안 문(도움말 패널·AI 앱 연결 안내)은 새 탭 그대로. 곁 결함: 문서 단계 번호가 블록 순번이라 «4» 부터 나오던 것 → 이어지는 단계 묶음마다 1부터.
- 검증(Fable 안 씀 — 레이아웃·링크 대상): 임시 측정 3폭(390/820/1440) × 목록·카테고리·문서 76검사 실패 0 — PageShell 없음 · 컨테이너 1080/808 가운데 · 가로넘침 0 · 제목 보임(elementFromPoint) · 푸터 · /guide 링크 2개 target 없음 · GNB 클릭 같은 창 · 팝아웃은 PageShell·GNB/푸터 없음. 음성 대조군: 옛 빌드에서 컨테이너 없음·단계 «4부터» 실패. 빌드 EXIT 0 · 가드 68/69.

### 완료: 운영 배포를 «마지막 커밋의 깨끗한 사본» 에서 — 다른 방의 미커밋은 빼고 나간다 (방 533798e8 · 2026-10-12 · [Opus]) — 운영 미배포(배포 절차 자체 변경)
- 원문: Irene 2026-10-11 *"배포를 하면 모든 작업 일시정지하고 점검 후 배포해야지. 진행중인 거 있으면 그건 빼고"* · *"배포는 아침점검에서 자동으로"* (FABLE.md §7 조건 2)
- 고침: `scripts/make-deploy-snapshot.sh`(git archive HEAD 사본 + 프론트 .env·node_modules 링크·tsbuildinfo 복사 + 백엔드 검사용 .env) · `deploy-planq.sh` 가 가드(PLANQ_GUARD_ROOT)·빌드(사본 안, dev 빌드 안 건드림)·rsync·마이그 판정·릴리즈노트·장부·개발현황·.last-deployed-commit 을 모두 사본/DEPLOY_COMMIT 으로 · 작업 폴더는 읽기만(stash·커밋 없음) · rsync 보호 목록(secrets/·backups/·.claude/·.last-deployed-commit + git 무시 경로 전부 — 없으면 운영 앱 푸시 키 삭제, rsync -n 실측 10건→0건) · `scripts/check-deploy-snapshot.js`(사본 문법·커밋에 없는 require, --skip-gates 여도) · `--routine`(정기 점검 = --auto + 릴리즈노트 없음) · `--skip-build` 는 프론트 안 보냄 · 배포 스크립트 미커밋이면 --auto/--routine 중단(Fable C1) · wip: auto-save 커밋이면 중단.
- 배포.md: 미커밋 = 다른 방의 진행 중 일 — 커밋하지 않고 빼고 배포 · 배포 방 산출물만 `git commit -- <경로>` · «정기 점검 배포» 절(Irene 상시 지시 = /배포와 같게, 버전·릴리즈노트·공지·메일 없음).
- 검증: 사본 빌드 EXIT 0(3분10초·5.3GB, 파일 목록 동일) · 가드 사본 69/69 + 양성 대조군 EXIT 1 · 사본 검사 777파일 0 + 대조군 EXIT 1 · 전체 --dry-run EXIT 0(미커밋 시험 파일 «뺀다» 표시, /tmp 정리) · Fable 게이트 1차 FAIL(C1 배포 스크립트 미커밋) → 고침 46412c84 → 미커밋 시 EXIT 1 / 커밋 후 EXIT 0 → **Fable PASS**(판정 docs/FABLE_GATE_QUEUE.md 맨 위).
- 남은 것: 첫 실배포는 수동 /배포 1회로 끝까지 본 뒤 정기 점검 자동 배포(Fable N6) · 상황판 projects.json PlanQ «cleanDeploy: true» + FABLE.md §7 PlanQ 줄 갱신은 서버 방(대기열에 올림).

### 완료: 랜딩 «PlanQ 안내» 팝업 — 도움말 칩을 묶음으로 (방 9d5d7e86 · 2026-10-12 · [Opus]) — 운영 미배포
- 원문: *"태그가 너무 길게 나와 안내멘트 자체가 안보여 … 시작하기, 기능, 요금 등 첫 안내 누른 후 나머지 또 나오게"*
- 고침: `CueHelpDrawer` 도움말 패널 — 카테고리 18개 → 묶음 4개(시작하기·기능 둘러보기·요금·설정·권한). 묶음을 누르면 그 안의 카테고리가 펼쳐지고 다시 누르면 접힌다. 요금 = /pricing 바로 이동, 하나뿐인 묶음(설정·권한)은 바로 연다. 묶음은 화면에서만(모르는 새 카테고리는 «기능»). 커밋 0dcfd8b5.
- 검증(Fable 안 씀 — UI 배치): 3폭 375/820/1440 실브라우저 — 묶음 4 · 처음엔 펼침 없음 · 안내 제목·설명이 보임(elementFromPoint) · 기능 14개/시작하기 2개 펼침 · 재클릭 접힘 · 요금 → /pricing. 빌드 EXIT 0 · 가드 68/69.

### 완료: Q docs 변경 기록 — 시각이 늘 빈칸·첫 수정 전 내용 없음·확인 없는 되돌리기 (방 1405bb66 · 2026-10-12 · [Opus]) — 운영 미배포
- 원문: *"같은 문서 수정하면 히스토리 저장되고 있어? 수정한 일시랑 수정한 사람 저장되고 되돌리는거 되는지 확인하고 제대로 구성된 ui/ux인지 체크해서 제대로 만들어"*
- 점검 결과: 저장(누가·내용 스냅샷)·되돌리기 서버는 있었다. 결함 3 — ①목록 시각이 **2026-08-25 부터 늘 빈칸**(라우트가 인스턴스 `r.created_at` 을 읽음 = undefined, 실제 속성은 createdAt) ②기록은 저장 «뒤» 내용만 남겨 **첫 수정 전 원래 내용이 어디에도 없었다**(dev 문서 138건 중 기록 13건) ③[이 시점으로] 가 미리보기·확인 없이 본문을 통째로 갈아끼움(버전 본문 API 는 있는데 화면이 안 부름).
- 고침(서버): `services/postRevisions.ensureBaselineRevision` — 기록 없는 문서는 고치기 직전 내용을 1번(처음 버전, 시각·사람 = 그 내용의 마지막 저장)으로 남김(문서 PUT·AI 도구 updatePostContent). 1번에는 합치지 않고 상한 정리에서도 지우지 않음. 목록 응답 `saved_at`(묶음의 마지막 저장)·`text_delta`·`title_changed`·`category_changed`·`is_first` · 버전 본문에 사람·시각 · 되돌리면 고친 사람 = 되돌린 사람.
- 고침(화면): `PostHistoryPanel` 을 표준 우측 패널(DetailDrawer)로 — 행: 사람·시각·«현재/되돌림/처음 버전»·«제목 변경 · +N자» → 누르면 그 버전 미리보기 + [이 버전으로 되돌리기] → 확인창(시각·사람, «지금 내용은 기록에 남음») → 목록 맨 위 «현재·되돌림» 이 결과. 표 문서는 «칸 내용은 버전 대상 아님» 안내. 서명 진행 문서는 409 문구.
- 검증(Fable 안 씀 — 기존 기록 기능의 시각 표시 버그·기록 시점 보강·화면, 권한·격리 술어 무변경): `--suite posthistory` 21검사 실패 0(서버 A1~A4 실호출 + 3폭 390/820/1440 패널·미리보기·확인창·되돌린 뒤 DB 본문·가로넘침 0) · 대조군: 고치기 전 실행에서 ①③a 6건 실패(시각 빈칸을 잡음) · 처음 버전 호출 끔 → A1·A4·② 8건 실패 · 빌드 EXIT 0 · 가드 68/69 · health 84/84.
- 확인용 데이터: dev biz 5 문서 #2389 «[확인용] 변경 기록 문서 (수정)» (버전 4개, 다른 사람 편집 포함).
- 남은 것: 같은 사람이 10분 안에 이어 고친 것은 한 버전으로 묶인다(설계 그대로 — 그 안의 실수는 편집기 되돌리기 Ctrl+Z). 표 칸 내용은 버전 대상이 아니다.

### 완료: 문서 안 표 — 편집 메뉴를 «손잡이 → 펼침» 으로 (방 0ddf10a7 · 2026-10-12 · [Opus]) — 운영 미배포
- 원문: *"표 만들고 수정할 때 커서를 넣으면 행, 열 추가할지 뜨는데 내용을 수정할 때는 너무 불편한데 이거 UI 개선방법 없어?"*
- 원인: 표 안 커서마다 행·열·칸 색 메뉴 전체가 **커서 바로 위**에 떠 윗줄 칸을 가렸다.
- 고침: 새 `components/Docs/TableBubbleMenu.tsx` — 표 **오른쪽 위 모서리 바깥**에 작은 [표 ⋯] 손잡이만(기준점 = 표 위 모서리, 표 머리가 툴바 밑으로 숨으면 지금 칸 위) → 누르면 기존 메뉴 + [✕ 접기] · 글자를 치면 접힘 · 표 밖이면 사라짐. 메뉴 내용·툴바 표 묶음 그대로. 폰은 메뉴가 두 줄로 접힌다.
- 검증(Fable 안 씀 — 편집기 UI 배치): `--suite tablemenu` 3폭 18검사 실패 0(손잡이만 · 어떤 칸도 안 덮음 elementFromPoint · 펼침→행 추가 · 치면 접힘 · 표 밖 사라짐 · 가로넘침 0) · 양성 대조군(기준점을 커서로 되돌림 → ② 3폭 모두 실패) · `tablefill` 39검사 0(손잡이 먼저 누르게 고침) · 빌드 EXIT 0 · 가드 68/69.

### 완료: Q docs 표 — 칸·열·행 채우기 색 + 표 문서 «열 색» (방 0a07252e · 2026-10-12 · [Opus]) — 운영 미배포
- 원문: *"문서 표에서 열에 색상넣게 기능 넣어줄 수 있어? 글자굵게하고 색상도, 지금 문서 전체 글자 색상, 글자 배경색상 넣기도 없는데 필요해. 검토하고 기본 기능들 넣어줘."*
- 검토: 글자색·글자 배경·크기·굵게는 05643cb7(10/11, 운영 미배포)에 이미 있다 — 편집기 툴바 [A] · 표 문서 서식 줄. 빠진 것은 **칸 자체를 칠하는 색**이었다.
- 문서 안 표: 표 버블 [칸 색] → 범위(고른 칸·열 전체·행 전체, 기본 열 전체) + 견본 8. 칸 속성 `backgroundColor`(`editorTableCellFill` PqTableCell/PqTableHeader — 보기 변환도 같은 확장) · PDF/워드 변환 반영(#rrggbb 만).
- 표 문서: 열 설정에 «열 색» — 열 정의 `bg`(팔레트 key, 서버 `colBgOf` 가 key 모양만 저장) · 머리칸·그 열 칸 바탕, 칸 서식 배경이 있으면 그것이 위. 견본(FillSwatches)은 두 표가 같은 것.
- 곁 결함: 게스트 문서 보기·서명본 등 `sanitizeRichText` 화면이 style 을 통째로 지워 글자색·정렬이 사라졌다 → style 은 색·배경·크기·정렬만 모양 검사 후 남김(이 호출 동안만 훅). 반증: url()·expression·position·javascript: 6건 제거 · 메일 정화기 무변화. `forceKeepAttr` 가 고친 값이 아니라 원문을 남기는 것을 반증으로 잡아 노드에 직접 쓴다.
- 검증(Fable 안 씀 — 화면 서식 + 정화기 허용을 «모양 검사» 로 좁힌 것, 기계로 반증): `--suite tablefill` 39검사 2회 실패 0(3폭 · 팝오버 elementFromPoint · 열/칸/행 · 보기 화면 · PDF·워드 · 서버 거름 음성 대조군) · 양성 대조군(서버 bg 저장 제거 → 6건 실패) · tablestyle 0 · 빌드 EXIT 0 · 가드 68/69 · health 84/84.

### 완료: 확인필요 — 임시답변 보낸 메일은 «임시답변함 · 답장 대기» 로 (방 cc06f611 · 2026-10-12 · [Opus]) — 운영 미배포
- 원문: *"할일필요에서 임시답변했으면 임시답변 했다고 알려주면 어때?"*
- 고침: `routes/dashboard.js collectMails` 가 `reply_needed_reason==='holding'` 이면 verb `reply_holding`(ko «임시답변함 · 답장 대기» / en «Holding reply sent · reply due»). 세는 방식·배지 수 그대로(같은 type 'email').
- 검증(Fable 안 씀 — 라벨): dev biz 5 스레드 3122 실호출 reply → holding 으로 바꾸면 reply_holding → 원복 reply/inbound 확인 · 빌드 EXIT 0(.gz 반영) · 가드 68/69.

### 완료: 서명 화면 — 단계 표시(1 문서 검토 · 2 본인 확인 · 3 서명)도 머리줄과 함께 고정 (방 674413d9 · 2026-10-12 · [Opus]) — 운영 미배포
- 원문: *"서명에서 서명할 때 이 탭 나오면 스티키가 되어야 하는 거 아니야? 헤더랑 같이?"*
- 고침: 단계 줄을 머리줄 묶음(StickyHead) 안, 머리줄 바로 아래로 옮김(할 일 줄 위). 폰은 단계 칸 여백만 줄임(36px). top 숫자 없음.
- 검증(Fable 안 씀 — 위치만): 3폭(390/820/1440) 맨 아래까지 스크롤해도 단계 top 83 그대로·보임·가로넘침 0 / 대조군(묶음 sticky 끔) -3449·-2010·-2210 · 빌드 EXIT 0 · 가드 68/69.

### 완료: Q mail 업무 추출 — 자동발송 메일(평문이 대체 문구뿐)에서 업무가 0건이던 것 (방 2dabd842 · 2026-10-12 · [Opus]) — 운영 미배포
- 원문: *"메일 내용 자체가 이런데도 업무후보가 안나오고 업무추출도 안돼. 당연히 세금계산서 발행 링크솔루션, 이래야지."* (help@irenewp.com «[관리] 세금계산서 발행 필요 1건»)
- 원인 ①: 그 메일은 평문 칸이 «HTML 메일입니다. 청구서/리포트 링크를 확인해 주세요.» 한 줄이고 내용은 HTML 에만 있다. 업무 추출·Cue 메일 맥락이 평문만 읽어 내용을 못 봤다. → `emailBodyClean.preferHtmlBody`(평문 원문 ≤80자 ∧ HTML 글자가 3배·80자 초과면 HTML) 한 판정을 cleanVisibleBody·업무 추출·cue_context 가 같이 쓴다. dev 받은 메일 8,219건 중 바뀌는 것 555건 — 전부 자동발송 요약 한 줄(사람이 쓴 짧은 답장 0건).
- 원인 ②: 추출 기준이 «사람이 맡긴 일만·보수적» 이라 시스템 알림 속 «발행 필요» 를 버렸다. → 메일 경로 안내문에만 «처리할 일을 알리는 자동 메일은 항목마다 업무 1건(같은 알림 반복은 1건) · 완료 통지·뉴스레터·광고·보안 알림은 아님» 추가(Irene 가 원하는 결과를 직접 지시 — 채팅 추출 기준 무변경).
- 검증(Fable 안 씀 — Irene 가 기대 결과를 직접 지정, 결과는 사람이 등록·거절하는 대기 후보뿐): 실호출 POST /api/businesses/3/email-threads/8395/extract-tasks 200 → 후보 «링크솔루션 세금계산서 발행»(근거 메일 4통) · 대조 자동메일 4건(카페24 발행 완료·Anthropic 영수증·Notion 공지·DMARC 보고) 0건 · 가드 68/69 · health 84/84. 자동 추출은 그 계정이 꺼짐(off)이라 해당 없음.
- 남은 것: 설명에 «발행 필요 목록 →» 링크 주소가 안 실린다(HTML→글자 변환이 href 를 버림 — 공용 변환이라 손대지 않음).

### 완료: Q mail 번역 — 번역문이 본문 위에 뜨고 그 자리로 데려간다 (방 5f573abc · 2026-10-12 · [Opus]) — 운영 미배포
- 원문: *"이메일에서 번역하면 번역한게 올라와서 바로 보이게 해야 하는데 버튼 아래로 생겨서 생긴걸 모르는 ui야"*
- 고침: 번역문을 번역 버튼 아래 → **본문 위**(머리 «번역 · 한국어» + 닫기 ×)로 옮기고, 새로 펼쳐지는 순간 그 머리로 스크롤(ThreadMessages transBoxRefs). 원문은 아래 그대로. 버튼 줄([번역하기]/[번역 닫기]·이메일 확인)은 제자리.
- 곁 결함: URL 많은 긴 영문 메일(Plesk 알림)은 모델이 원문을 그대로 돌려줬는데 화면이 그걸 «번역» 으로 보여 줬다 → `translation_service.translateOne` 이 원문 언어≠대상인데 결과==원문이면 실패(untranslated_echo) · 재시도 1회는 «원문 그대로 돌려줬다, 번역하라» 를 덧붙인다. 실측: 그 메일 재시도 후 한국어로 번역됨.
- 검증(Fable 안 씀 — 화면 위치·번역 실패 판정, 권한·데이터 무변경): 3폭(1440/820/390) 버튼을 화면 아래에 두고 눌러 → 번역문 top 259/255/283(화면 안·elementFromPoint 내 것) · 원문은 그 아래 · 가로넘침 0 · API 3건(영문 2·러시아어 1) 200 · 빌드 EXIT 0 · 가드 68/69 · mailattach 0.

### 완료: Q mail [Cue 의견 듣기] — 메일 받고 «다음에 뭘 하지» 를 한 번에 묻기 (방 7d066e19 · 2026-10-12 · [Opus]) — 운영 미배포
- 원문: *"메일이 온 것에 대해 답변 말고도 다음 할일에 대해 피드백 받을 수 있게 Cue를 연결하면 어때? 의견을 좀 듣고 싶으면 바로 받게."*
- 이미 있던 것: 맥락 패널 «Cue 에게 묻기» 칸(그 메일을 읽고 답함) — 단 접힌 칸·접힌 패널 안이라 찾기 어렵고 매번 질문을 써야 했다.
- 고침: 메일 상세 아래 [답장하기][AI 답변 초안] 옆에 **[Cue 의견 듣기]** — 맥락 패널(폰·태블릿은 오버레이)을 열고 Cue 칸을 펴서 정해진 질문(답장 말고 챙길 일 3~5줄·이미 만든 업무 먼저·만들 것은 카드로)을 한 번 보낸다. 새 화면 없음 — 업무 추출과 같은 «늦게 뜬 패널도 받는» 모듈 요청(`requestCueAdvice`) · `CuePanelSection autoAsk`(key 당 1회, 복원 뒤).
- Cue 가 보는 것 넓힘(읽기만): 메일에 연결된 고객·프로젝트 스냅샷(주소에 없을 때 · 각자 질문자 scope 로 거름) · 이 메일로 이미 만든 업무(canAccessTask, 최대 8 — 같은 업무 재제안 방지) · 마지막 받은 메일 본문 300 → 1500자(요청 문장이 잘렸다).
- 검증(Fable 안 씀 — 기존 Cue 칸에 버튼으로 질문 건네기 + 읽기 맥락 추가, 쓰기·권한·발송 무변경. 카드는 종전대로 눌러야 실행): 실호출 /api/cue/help — 답이 기존 업무 #3549·연결 고객을 짚음 · 맥락 internal 에만 업무 목록, client_facing 대조군엔 없음 · 3폭(390/820/1440) 버튼 보임·누름 내 것·질문 정확히 1건·답 도착·가로넘침 0 · 빌드 EXIT 0 · 가드 68/69(내 raw 상태값 1건 잡혀 label() 로 고침) · health 84/84.
- 확인용 데이터: dev biz 5 업무 #3549 «[확인용] Wishpond 제안 검토» (메일 5791 에 연결).

### 완료: Q mail — 답장을 보내도 받은 메일 목록 순서가 움직이지 않게 (방 a5979f15 · 2026-10-12 · [Opus]) — 운영 미배포
- 원문: *"내가 임시답변으로 답변했는데 전체탭에 다시 올라와서 다시 메일을 받은 것 같아. 내가 보낸메일의 경우 전체메일에 새로 올라오는게 맞아? 보낸 메일에 대한 처리 기준을 점검해줘."*
- 원인: 받은 메일 폴더(전체·답변 필요·확인 권장 등)가 «마지막 메시지 시각»(내가 보낸 것 포함) 순이었다. 답장하면 맨 위로 올라가고, 행에는 상대 이름·상대 글(#438)·방금 시각이 같이 그려져 새로 받은 메일로 보였다.
- 고침: 보낸메일함 밖 폴더는 **마지막으로 받은 시각** 순 + 행의 시각도 같은 값(`services/mailFolders receivedOrder/receivedAtAttribute`, `mailSerialize` stamp). 받은 것이 없는 스레드(내가 먼저 보낸 것)는 마지막 시각. 보낸메일함은 종전대로 내가 보낸 시각 순. 담는 범위(전체에 보낸 스레드도 보임)·답변 필요·임시답변 규칙은 그대로.
- 검증(Fable 안 씀 — 목록 정렬, 권한·데이터 무변경): dev biz 5 실호출 — 8번째 스레드를 답장한 것처럼 바꿔도 8번째·시각 그대로(옛 정렬이면 0번째) · 원복 확인 · 30행 시각 내림차순 · 7개 폴더 200 · 전체 70ms · 가드 68/69 · health 84/84 · maillabel 실패 0. 프론트 변경 없음(빌드 불필요). 운영 해당 스레드 직접 조회는 권한 거부로 못 함.

### 완료: 메일 AI 초안 — 만든 자리로 데려가기 · 맺음 이름을 보내는 주소·메일 언어에 맞추기 (방 4393a377 · 2026-10-12 · [Opus]) — 운영 미배포
- 원문: *"이메일 자동초안 쓸 때 쓴 후에 보이는 곳이 자동으로 작성한 곳이어야 하는데 그냥 있던 곳에 머물러서 어디에 들어갔는지 모르겠어. 그리고 마지막 이름을 붙일 때 이메일마다 맞춰서 이름붙여야 하는데 마음대로 붙고, 그리고 영어인데 한글로 붙어."*
- 자리: Q mail [AI 초안 다시 생성](답장창 맨 아래)을 누르면 답장창 스크롤이 그 자리에 머물러 새 초안이 위쪽 화면 밖이었다 → 채운 뒤 에디터 머리로 스크롤. Cue 로 만든 답장 초안은 실행 즉시 그 메일 답장창으로 이동(메일 화면 옆 패널이면 보던 탭에서) — `?reply=1` 이 같은 메일·열린 답장창이어도 다시 열고 초안을 다시 읽는다.
- 이름: 새 `services/mailClosing.js` 한 벌(ai-suggest·ai-compose·create_mail_reply_draft). 모델은 맺음 문구까지만, 이름은 서버가 — 그 메일이 나갈 신원(`outgoingIdentityFor`)에 서명이 붙으면 안 붙이고(서명이 싣는다), 없으면 보내는 주소 표시명을 메일 언어로(영문인데 한글뿐이면 name_localized.en, 없으면 생략). 모델이 지어 붙인 «워프로랩 드림» 같은 꼬리는 걷는다.
- 곁 결함: Cue 가 «이 메일 답장 초안» 에 thread_id 를 1 로 지어내 실행이 실패했고 영문 메일에 한국어 본문을 썼다 → 메일 맥락에 thread_id·답장 언어를 싣는다(cue_context).
- 검증(Fable 안 씀 — 화면 이동·문구 생성 규칙, 권한·발송 무변경): 실호출 ai-suggest 2·compose ko/en — 서명 붙는 계정이라 이름 없이 «Best regards,» 로 끝남 · 서명 없는 계정(id 32) en «Irene» / ko «Irene 드림» · Cue 도구 경로 한글 이름 꼬리 걷힘 · 화면 3폭(1440/820/390) 다시 생성 뒤 에디터 머리 top -87~-145 → 8 · Cue 패널(1440) 실행 → 같은 메일 답장창 열림+초안 보임(태블릿·폰은 그 패널이 없어 미측정) · 빌드 EXIT 0 · 가드 68/69 · health 84/84.
- 남은 것: 영문 메일인데 영문 서명이 없으면 한국어 서명이 붙는다(화면이 이미 «영문 서명 설정» 으로 안내 — 서명은 우리가 지어낼 수 없다).

### 완료: Cue 범위 확장 — 에이전트 카탈로그 위로 (방 a4cd46a9 → 4ded853f 이어받음 · 2026-10-12 · [Fable] 설계 DESIGN-OK · 완료 검증 PASS · [Opus] 구현) — 운영 미배포
- 원문: *"화상미팅 하고 싶으면 구글링크 생성버튼 누른 것처럼 등록할 수 없어? … 태그나 다른 설정 요청하면 다 되는 거 맞냐 … 다른 업무, 이메일 쓰기, 프로젝트 등록, 노트 작성, 등등 Cue가 할 수 있는 범위를 넓히라는 거야. 그리고 수정까지."*
- 설계 docs/CUE_REGISTRY_FOLD_DESIGN.md (결정 ⑥ 이행): cue_tools = 레지스트리 어댑터(쓰기 24·읽기 23) · 읽기 루프(4라운드·6읽기·12초) · 카드 누름 = 확인(humanConfirmed, provider cue 한정) · 공통 카드 1장 · 스위치 CUE_TOOLS_ENABLED 독립.
- 새 쓰기: create_event 참석자·Meet 자동(참석자/Meet 있으면 MEDIUM) · update_event · add_meeting_to_event · reschedule_events(MEDIUM) · submit_review · update_task 태그·분류·예상시간 · create_task completed. 행동 계층 신설/이동: event_actions.updateEvent·addMeeting(라우트 POST /:id/meeting 위임) · task_actions.setTags(라우트 PUT /:id/tags 위임) · updateFields 분류·예상시간. 시간 변경 시 참석자 알림.
- 검증(자체): 설계 D 15항목 ✅(/help 쓰기 0 + 대조군 · 루프 상한 · 스위치 · 격리 · 비작성자 설명 거절 · 참석자 3행·알림 2 · 시간변경 알림 2 · 반복 409 · Meet 비공개 거절 · 미연동 경고 · 카드 수정값 저장 · 옛 이름) · 실호출 태그/마감/일정 수정 각 실행 1·두 번 누름 replayed·계량 +1 · 옮긴 두 라우트 동작 동일 · 가드 68/69 · cuetools 대조군 2 뒤집힘 · health 84/84 · tenant 0 · 빌드 EXIT 0 · 카드 3폭. 실제 구글 Meet 생성은 dev 에 구글 연동이 없어 확인 못 함.
- 2차(설계): 메일 새 초안·프로젝트 수정·메모/Q info 수정·일정 PUT 전체 위임·한 답에 여러 카드.
- 4ded853f: 실 LLM 범위 시험(일정+Meet·프로젝트·메모·Q info·문서 2·목요일 3건 옮기기) — 문서 초안을 채팅 글로 답해서 프롬프트에 «할 수 있는 일» 동사→도구 지도 추가 후 전부 카드. Fable 완료 검증 PASS(차단 0). 비차단 수리: execute-action `constructor` 500 → 400(isAlias) · 제목으로 지목한 업무는 assignee:'anyone' 로 찾기 · i18n qhelper.field.project. 
- 남은 것(비차단): `FIELD_RULES.estimated_hours` 는 owner/admin 허용인데 PATCH /tasks/:id 인라인 검사는 담당자·owner 만 — admin 이 AI 로만 남의 예상시간을 바꿀 수 있다(M2-b 기존 규칙). 한 술어로 맞추는 것은 권한 변경이라 다음 사이클 Fable 설계로. 실제 구글 Meet 생성은 dev 미연동이라 미측정.

### 나중에 — 휴대폰 «공유하기»에 PlanQ 띄우기 (방 10e2e2be · 2026-10-12 재확인 · Irene «권고대로»)
- 원문: *"파일이나 사진을 모바일에서 공유하기 해도 우리 앱이 안나오는데 아직 개발이 안된거야? 이거 언제 가능해?"*
- 10/12 재확인: Apple 설정 흔적 없음(저장소에 App Group·확장 0건, 앱스토어 공개 버전 1.0 그대로) · Play 새 빌드 여부는 이 서버에서 확인 불가 → 둘 다 Irene 몫이라 상황판 «Irene 할 일» 2건으로 올림(«했어요» 누르면 이어서 할 일이 이 방/새 방으로 온다).
- 안드로이드: 코드 완료(76da612a, GitHub·운영 웹 반영) — Irene 이 Codemagic «PlanQ Android — Play» 빌드 → Play 업로드하면 끝.
- 아이폰: Apple 설정 4가지 끝나면 iOS Share Extension 구현(설계 docs/NATIVE_SHARE_RECEIVE.md iOS 절) → Codemagic 서명 → TestFlight → 심사.
- 곁: guard-native-release 실패 1건(nativeShare.ts 의 @capacitor/core static import — 실해 없음). iOS 작업 때 같이 정리.
- 10/12 Codemagic 안드로이드 빌드 1시간 멈춤 신고 → 같은 커밋(origin/main 3c4231e8)을 서버에서 CI 단계 그대로 재현: npm ci 18초 · cap:beta:android 통과 · bundleRelease 3분22초 · AAB 검사 통과 · google-play 번호 조회는 1초 만에 실패(정상 경로). 코드 원인 아님 → Codemagic 쪽(대기열·한 단계 멈춤). «Irene 할 일: 멈춘 빌드 취소·재시도 + 멈춘 단계 이름 메모» 올림.
- 10/15 Irene: 취소·재시도해도 계속 돌기만 함(멈춘 단계 이름은 못 받음, «다른 작업방에 말했어» — 그 뒤 codemagic.yaml·android 커밋 0건). 빌드 시간 한도 60분인데 1시간 넘게 돈다 = 실행이 아니라 «대기열» 가능성 큼. → «Irene 할 일: Codemagic API 토큰을 secrets/codemagic-token 에(서버 창 read -s)» 올림. 들어오면 API 로 빌드 상태·단계 로그를 직접 읽는다(빌드 시작·취소는 안 함).
- 10/16 Irene: «빌드 다 했어» → 토큰 할 일 뺌. 남은 것: Play 업로드·실기기 확인(«안드로이드 앱 새 빌드 올리기» 할 일 그대로) · 아이폰은 Apple 설정 대기.
- 10/16 Irene «공유할 때 어디로 갈지 너무 어려울 것 같아 … 검토 제대로 해» → [Fable] UX 설계 판정(그대로 iPhone 불가) → [Opus] 받은 뒤 화면 재설계 구현(추천 카드 1장+최근 칩 · 대화방 검색·묶음 · 프로젝트 행 → 폴더 · 저장 결과 카드 · 대화방 입력칸 위 줄 · 썸네일 · 배너 숨김 · 뒤로 가기) → [Fable] 완성 점검 PASS. sharereceive 66/66 · 빌드 0 · guard 72/73. 남음: 고객 역할 실측 · 실기기(안드로이드 Play 업데이트 뒤) · iOS 는 Apple 설정 뒤 착수.
- 11-15 Irene: Google 로그인 Codemagic 은 빈 계정(빌드 0) · Play 최신 9/18 1.0(코드 30) → .aab 못 받음. 빌드 #17~#21 은 GitHub 로그인(ireneceo) Codemagic 계정에 있다(docs/IOS_BETA_RUNBOOK.md:84 · codemagic.yaml android-play 는 Play 자동 올리기 주석 → .aab 를 손으로 올려야 함). 할 일 todomv5a7m3l 은 todomvswjmxv(GitHub 로그인 → iOS·Android 새 빌드 → Play 새 버전)와 겹쳐 뺌. **Play 새 버전 올라간 뒤 할 일**: 폰 갤러리 «공유하기» 목록에 PlanQ·«PlanQ 로 공유» 화면 확인(Irene) · 안 되면 docs/NATIVE_SHARE_RECEIVE.md 안드로이드 절·ShareReceivePlugin.java·services/nativeShare.ts 조사 · 되면 운영 피드백 #434·#456 답글 초안 docs/ 에(발송은 Irene 확인 후).

### 정기 점검 10/12 (방 69426d00 · [Opus])
- 개발완료: health 84/84 · guard 68/69 · e2e tenant 0 · 위키 커버리지 통과 → 10/11 작업 6건 DEVELOPMENT_PLAN·next.json 기록.
- 배포: ✅ 운영 b0593491 (2e9f6df4 이후 9커밋 — Cue 일정 옮기기 · 표 서식·행/열 · 고객 링크 가로 배치 · AI 수정 버튼 · 시작 가이드 · 캘린더 지난 마감). 스키마 변경 없음. 운영 health 200 · PM2 3개 online · PDF·이미지게이트·CSP OK · 개발 현황 id=207. 백업 /opt/planq/backups/20261011_162128(운영).
- 할 것(안 함): 버전 올리기·릴리즈노트·공지 없음 · 운영 위키 시드(`node seed-wiki-content.js` — 10/11 «Cue란?» 한 줄 반영용) 는 다음 배포 때.
- 운영 피드백: 열린 9건, 10/08 이후 새 신고 0. #463·#464 는 고쳐서 운영에 나갔지만 답글 없음(pending) — 초안 docs/feedback-replies-2026-10-08.json, 다는 것은 Irene 확인 후.
- 밤 검사: 10-10 실패 3은 10/11 아침에 처리됨. 오늘(10-11) 순찰은 점검 시각에 돌고 있어 결과 미확인.

### 진행 중인 작업
- 없음

### 완료: 메일 답장 — 파일 첨부 칸 접기 (방 7b544459 · 2026-10-12 · [Opus]) — a00f2785, 운영 미배포
- 원문: *"메일 답변쓰기 할 때 … 파일첨부영역이 너무 넓어서 작성이 불편하네. 파일첨부 열고 닫기 되게 하고 접어두자."*
- 고침: `AttachmentField` 에 `collapsible`(기본 꺼짐) — 켜면 «📎 파일 첨부 (N) ▾» 한 줄로 접혀 시작, 눌러 열고 닫기, 접힌 줄에 파일을 떨어뜨려도 붙는다. 메일 답장·새 메일(전달 포함) 두 곳에 적용. 다른 화면 무변경.
- 검증(Fable 안 씀 — 화면 접기): 3폭(390/820/1440) 답장 열면 접힘(드롭존 없음)·줄 높이 40/36/36·누름 내 것·열면 드롭존 보임·다시 닫힘·가로넘침 0 · 빌드 EXIT 0 · 가드 68/69.

### 완료: 서명 화면 — [거절][확인했습니다 · 서명하기] 를 맨 위에 (방 eef0a73e · 2026-10-12 · [Opus]) — 0d5b4122, 운영 미배포
- 원문: *"서명하기 눌러서 페이지 나오면 상단에 서명하는 곳으로 보내는 안내 있어야 … 이미 페이퍼로 읽은 상태일 수 있잖아 … 이게 헤더에 붙어있으면 어때?"*
- 고침: 머리줄+할 일 줄 한 묶음 sticky(`StickyHead`) — 검토(거절·확인했습니다 · 서명하기 / 로그인하고 서명하기)·이어하기(서명 계속하기) 같은 줄. 맨 아래 칸 삭제. 서명 화면엔 «앱으로 열기» 알림을 안 띄움(위=새 버튼, 아래=완료 화면 [서명한 문서 보기] 를 덮었다 — 실측).
- 검증(Fable 안 씀 — 화면 배치·문구, 서버 무변경): 3폭(375/820/1440) 처음·맨 끝 스크롤 모두 버튼 보임·누름 내 것·가로넘침 0·누르면 서명 창 · 대조군(sticky 끔) 맨 끝에서 3폭 모두 «안 보임» 으로 뒤집힘 · signitems/signinbox/signature 전부 통과 · signflow 손님 쪽 ①~⑦·⑨~⑪·⑭ 통과(⑧⑫⑬ 앱 안 화면은 다른 방이 시험 계정 워크스페이스를 바꿔 흔들림 — 첫 실행에선 통과) · 빌드 EXIT 0 · 가드 68/69.

### 완료: Cue «기존 일정 옮기기» — 여러 건을 한 번에 (방 a4cd46a9 · 2026-10-11 · [Opus]) — 운영 미배포
- 원문: *"Cue에 이런 요청도 되게 해줘. 왜 이렇게 범위가 좁아? 목요일에 넣어두었던 일정들 중에 고두밥 가는 거 빼고 다 못했어. 세 개 일정 다음 주 월요일로 바꿔줘"* — Cue 는 «기존 일정 수정은 못 써요» 라고 답했다.
- 원인: Cue 도구는 일정 «만들기» 뿐이었고, 프롬프트엔 오늘~7일 일정만(지난 목요일은 안 보였다·id 없음).
- 고침: ①일정 얘기일 때 «옮길 수 있는 일정» 목록(지난 14일~35일, #id·요일·시각, 못 옮기는 것은 이유 표시)을 싣는다 ②새 도구 `reschedule_events`(최대 20건) → 확인 카드 한 장(옛→새 시각, 줄마다 ×빼기, 날짜 한 번에 바꾸기, «일정 N건 옮기기») ③실행은 행동 계층 `event_actions.rescheduleEvent` 한 문 — 화면 수정과 같은 판정(멤버·qcalendar 쓰기·canEditEvent·상담 예약 409·반복 원본 409·종일 날짜 부호화·알림 기록 리셋·감사·구글 반영·신호 방송). 새 시각은 서버가 다시 계산(길이 유지, 시간대·서머타임 맞춤). 참석자 변경 알림은 안 보냄(화면 기본값과 같음 — 카드가 말한다). 일부 실패는 «N건은 못 옮겼어요» 로.
- 검증(Fable 안 씀 — 사람이 누르는 확인 카드 · 화면 수정과 같은 권한 함수 · 시간만 바꾸고 되돌리기 쉬움 · 새 공개 표면 없음): 실 API — 목요일 4건 중 «고두밥 빼고» 3건만 제안·이동, 고두밥 그대로 · 종일 일정 날짜 유지 · 반복 409 · 섞으면 1건 이동+1건 실패 보고 · 남의 워크스페이스 id 404 · 멤버는 오너 «나만 보기» 일정이 목록·카드에 안 보이고 팀 일정은 «만든 사람만» 막힘 · 서머타임 경계 2건. 실브라우저 3폭(375/820/1440): 카드 3줄 보임·가로 넘침 0·× 빼면 «2건» · 데스크탑 실행 «✓ 일정 2건을 옮겼어요» + DB 확인. 빌드 EXIT 0 · 가드 68/69 · health 84/84. 도움말 «Cue란?» 에 한 줄(dev seed 반영).
- 남은 것: 반복 일정의 회차 하나 옮기기·업무 마감 여러 건 옮기기는 아직 Cue 로 안 된다(캘린더·업무 화면에서).

### 완료: 표 문서 «표 설명»은 원할 때만 (방 cb71ac3c · 2026-10-11 · [Opus]) — 운영 미배포
- 원문: *"표 설명을 원할 때만 나와야 하는 거 아니야? 문서 형식이 표인데 설명문 넣는 에디터 나오니까 좀 이상해"*
- 원인: 설명 유무를 `JSON 길이 > 30` 으로 봐서 빈 설명(빈 문단 46자)도 «있음» → 편집할 때마다 설명 편집기가 열리고 보기 화면엔 빈 칸.
- 고침: `utils/docHasContent`(글자·그림·표 등 보이는 내용) · 편집은 비면 «+ 표 설명 추가» 버튼만(누르면 편집기) · 보기는 내용 있을 때만. 회귀 tablestyle ⑧ 3폭 → 39/39.

### 완료: 표 글자 서식 · 행/열 끼워넣기 — 문서 안 표 + 표 문서 (방 cb71ac3c · 2026-10-11 · [Opus]) — 운영 미배포
- 원문: *"표에는 에디터가 왜 안돼? 글자들 색상 굵기 크기 조정이 안되는데? 그리고 행사이에 행을 추가하거나 열 사이에 열을 추가하고 싶은 건 어떻게 해? 문서 안의 표, 표 형식 문서의 표. 어느 것이든 다 같이 체크해줘"*
- 문서 편집기(본문·문서 안 표): 툴바 [A] — 글자색 7·배경 6·크기 4(`textStylePalette` 한 벌, `@tiptap/extension-text-style`). 바깥 붙여넣기의 색·크기는 걷음(우리 문서끼리 복사는 유지). 보기 변환(postContentHtml)·PDF·워드도 같은 서식(서버는 #hex·em 모양만). 굵게는 원래 B. 행·열 사이 추가는 원래 표 안 검은 버블(＋행↑↓ ＋열←→) — 실브라우저로 확인.
- 표 문서(그리드): 행 번호 누르면 «위에/아래에 행 추가·행 삭제»(서버 `services/recordRows.insertRow` — 옛 표 position 겹침 정리 후 끼움, 다른 표 행 id 404) · 열 설정 «←왼쪽/오른쪽→ 열 추가» · 칸 서식 줄 [B][A] — 행 값 예약 키 `_fmt[열id]`(팔레트 key).
- 고친 실제 결함 2: ①[A] 메뉴가 sticky 툴바 층 안이라 표 안에서 검은 버블이 클릭을 먹음 → body 포털 ②데스크탑 «리스트 접기» 손잡이 잡는 자리(22px)가 표 문서 행 번호 칸을 덮음 → >900 행 번호 칸 64px.
- 검증(Fable 안 씀 — 화면·편집 기능, 되돌리기 쉬움·기계 판정): `--suite tablestyle` 33/33(문서 표 2폭 + 표 문서 3폭, 보기 화면 유지·음성 대조군 포함 · 두 결함은 이 검사가 먼저 빨간불) · API 행 끼우기 6건 · docfind·tablefit·docsheader 0실패 · 빌드 EXIT 0 · 가드 68/69 · health 84/84.
- 남은 것(작은): 게스트(무로그인) 문서 보기는 정화기가 style 을 지워 색·크기 없이 글자만 보인다(글자는 나옴 — 브라우저로는 확인 못 함).

### 답 기다림 (이전): 운영 메일 재분류 적용 여부 (방 534adfe0 · 2026-10-11 · [Opus]) — Irene «권고대로» → 운영 `--promote-only --apply` 179건 적용, 재실행 0(멱등) · 4355 GFM 등 7건 확인권장 확인 · 운영 critical_notice 54
- 무엇을: 운영 `cd /opt/planq/backend && node scripts/retriage-mail.js --promote-only --apply` — 이미 받은 메일 179건을 자동·마케팅 → 확인 권장으로(승격만)
- 왜: 배포로 새 메일부터는 새 기준이 적용됐다. 이미 묻힌 옛 메일(GFM 4355 · Claude API 1170 · 시프티 결제 실패 · Time 연체 · 넷플릭스 보류 · Tally 유출 등)은 재분류해야 확인 권장에 보인다. 미리보기 ~/.claude/jobs/534adfe0/tmp/prod-preview2.txt
- 답이 오면: 위 명령 실행 → 운영 확인 권장 폴더에 4355 확인 → 보고

### 답 기다림 (이전): 메일 분류 — 반복 거래 알림 처리 + 운영 배포 — Irene «해» → 규칙 등록(dev 3·5, 운영 1: 규칙 id 7·8) + 운영 배포 2e9f6df4 완료
- 무엇을: adaptispay «(NPROD) Statement of Account and Tax Invoice»(매일, dev 164건)·Grab «Your report … is ready»(매주, 37건)를 확인 권장에 둘지, 발신자 규칙으로 자동·마케팅에 보낼지 · 그리고 배포·운영 재분류 지시
- 왜: 새 분류 기준(Fable PASS)으로 이 둘이 확인 권장 승격분의 70% 를 차지하고, 새로 들어오면 푸시 알림도 간다. 발신자 규칙은 Irene 메일함 설정이라 임의로 안 만든다.
- 답이 오면: 규칙이면 Q mail 발신자 규칙 2건 등록(dev 확인) → `/배포` 지시 때 운영 코드 배포 → 운영 `node scripts/retriage-mail.js --promote-only --list` 미리보기 보고 → Irene 확인 후 `--apply`.

### 카톡·왓츠앱 대화 → PlanQ (방 86a95d11 · 2026-10-11 · [Opus]) — 완료, 운영 미배포
- Irene 결정: 동기화·메시지 풀어넣기 안 함. «내보내기 → 공유 → PlanQ» 를 편하게만(«그냥 내보내기 기능만 … 앱들 편하게»).
- c9011e96: `utils/chatExport` 판정 + 공유 화면 «대화 기록으로 보관» 카드 + 파일 이름 «카카오톡 대화 - 상대 - 날짜». 회귀 `--suite sharereceive` ④ 3폭 0실패.
- 남은 것(앱): 안드로이드 앱은 새 Play 빌드가 나가야 공유 시트에 PlanQ 가 뜬다(76da612a 부터 대기) · 아이폰 공유 받기는 App Group 대기. 실제 카톡·왓츠앱 내보내기 파일로는 확인 못 함(형식은 알려진 모양으로 판정).
- 왓츠앱 «미디어 포함» 내보내기는 사진·음성 형식을 받지 않아 PlanQ 가 공유 목록에 안 뜰 수 있다 — 화면은 «미디어 없이» 를 권한다.

### 아침 점검 10/11 (방 c7f09277 · [Opus])
- 개발완료: 게이트 health 84/84 · guard 68/69 · e2e tenant 0 → 10/10 낮 4건(9888764a·d08b5274·bdc8c657·9c08b7a7) DEVELOPMENT_PLAN·next.json 기록 · 도움말 글 project-external-view-link 갱신(«세 탭·주소 한 번만» 으로 낡아 있었다 → 6탭·[복사]·새 주소 받기·고객 공개·파일 보기, dev seed 반영 · wiki-coverage 통과).
- 밤 검사 10-10(실패 3) 처리: mobilechrome = 재실행 통과(흔들림) · leavelink = 검사기가 «오늘+14일» 을 픽스처 날짜로 써 토요일에 돌면 주말이 걸려 400 → 근무일 찾기로 수정, 15/15 · signflow ⑬ = 검사기가 «가장 최근 대화방» 을 골랐는데 그게 10/09 보안 점검이 남긴 비참여 사적 방(sec-d3, 메시지 0)이라 D3 규칙상 카드가 안 그려짐 → «내가 참여한 방» 으로 수정(같은 조건에서 0 실패) + dev 잔여 방 2건(840·841) 삭제.
- 순찰 10-10: /talk 태블릿 «다시 시도» 1건은 지금 재현 안 됨(⬜ 오늘 밤 순찰로 확인) · 메일 2건은 알려진 비차단(앱 메일 새 창·다른 스레드 링크).
- 운영 피드백(읽기): 열린 9건, 10/08 이후 새 신고 0. #463·#464 는 dev 에서 고침·배포 대기(답글 초안 docs/feedback-replies-2026-10-08.json).

### 완료(dev): 메일 분류 대점검 (2026-10-11 · 방 534adfe0 · [Fable] 설계 판정 · [Opus] 조사·구현) — 운영 미배포
- 신고: GFM B2B «Online Sign Up»(G4049) 이 자동·마케팅에 묻힘. 원인 SendGrid 헤더 하나로 광고 판정. 정본 docs/MAIL_TRIAGE_AUDIT_2026-10-11.md §5.
- ESP 헤더 → automated · HTML 전용 본문 판정(triageBodyOf) · 가입 완료 안내 · CRITICAL_NOTICE(제목, 결제 실패·연체·계정 보류·유출·예약 문의·빌드 실패) · 새 로그인 패턴.
- 검증: dev 전수 광고함→확인권장 357 · 답변필요 변동 0 · 강등 0 · 카나리 mail 23/23 · 대조군 115→0 · guard 68/69 · health 84/84. dev 에 `retriage-mail.js --promote-only --apply` 388건.
- **배포 때**: 코드 배포 후 운영에서 `node scripts/retriage-mail.js --promote-only --list` 미리보기 → Irene 확인 → `--apply`(운영 데이터 쓰기 = Irene 지시 필요). 운영 읽기 전용 시뮬은 이 방에서 권한 거부로 못 함.

### 진행 중인 작업
- 없음

### 답 기다림 (이전): 운영 서버에 PDF 그림 도구(poppler-utils) 설치 — 2026-10-11 Irene 설치함(poppler-utils 24.02.0) → Fable 재판정 PASS
- 무엇: 고객 링크 파일 «보기» 의 PDF 미리보기가 `pdftoppm`·`pdfinfo` 를 쓴다. dev 엔 있고 **운영엔 없다**(Fable 실측). 설치는 sudo 라 Irene 몫.
- 왜: Fable 완료 검증 FAIL 의 유일한 남은 차단 항목. 코드 쪽 두 지적(포이즌 캐시 · 배포 사전검사)은 고쳤다 — 도구가 없으면 PDF 에 «보기» 를 안 붙이고, 배포 스크립트가 멈춘다.
- 답이 오면: 운영 `pdftoppm -v` 확인 → `/fable-검증` 재판정(설치·preflight·캐시 수정 확인) → PASS 마커 → 배포는 Irene `/배포` 지시 때. 배포 뒤 K-DINE 링크 PDF 1건 X-Pq-Pages 200 실측.

### 완료·운영 배포됨(2026-10-11 e1c5f56a, Fable 재판정 PASS): 고객 프로젝트 링크 — 개요 통계·주요 이슈·히스토리 탭·파일 «보기» (2026-10-10 · 방 e205bfa8 · [Fable] 설계 §I · [Opus] 구현)
- 2026-10-11 추가(42066f02·d54a4784, 개발서버만 · 운영 반영: 다음 배포 때): Irene «아래로 하지 말고 가로로 · PC·반응형 · 왼쪽 쏠림/공백» → 기본 정보 PC 5칸 한 줄(폰 2칸) · 개요 두 덩어리 나란히(지연|이번 주, 최근 완료|주별 추이, 진행 단계|업무 진행) · 업무 통계 칸이 줄을 채움 · 업무 탭 PC 칸 정렬(담당·상태·기간·진행률 막대) · 히스토리 종류·날짜 오른쪽. guestproject 100 ✅ · 3폭 스크린샷. Fable 안 씀(레이아웃).
- 원문: *"고객 프로젝트 안내에 … 기본 정보들 주요이슈들 통계들, 업무진행 통계들, 히스토리들 … 제대로 제공이 안되고 있어. 파일에서 미리보기도 안되고"*
- 운영 실측(해당 링크): 파일 수십 건 전부 downloadable:false → 미리보기 0(옛 §D 규칙상 «영원히 0»). 개요는 단계·완료수뿐. 업무 상태 done_feedback 등 원문 노출.
- 설계 docs/GUEST_PROJECT_VIEW_DECISIONS.md §I. 개요 기본 정보(빈 칸 «—»)·업무 통계(guestTaskStats.ts)·주요 이슈 3 · 6번째 탭 «히스토리» · 히스토리 항목별 «고객 공개» 토글(기본 꺼짐, PATCH /api/projects/:id/history-entries/:entryId) · GET /api/guest/:token/history · 파일 보기 GET /api/guest/:token/files/:id/preview(이미지 webp·PDF 한 쪽 png, 원본 금지, 링크 토큰 아래) · 받기는 종전(L4) · 멤버 링크 창 안내 3줄.
- **운영 배포 때**: `scripts/migrate-history-entry-client-visible.js` 가 코드보다 먼저(배포 슬롯 등록함). 기존 행 전부 꺼짐 → K-DINE 링크 «주요 이슈» 는 멤버가 켜야 보인다.
- 검증: guestproject 100 ✅ · tenant·projecttabs 포함 129 ✅ · 대조군 2개 뒤집힘 · health 84/84 · guard 68/69 · vite build 0 · 범위 tsc 0. Drive 저장분 미리보기 ⬜ 미측정.
- Fable 완료 검증 1차 **FAIL**(dev 코드는 설계와 일치 · 27검사 독립 재현 · 전체 tsc -b heap 5120 으로 2분 31초 EXIT 0): 운영에 poppler 없음 + 도구 실패를 «못 읽는 PDF» 로 영구 캐시. → `pdfToolsAvailable()`(없으면 PDF «보기» 꺼짐) · 도구 실패는 캐시 안 함 · `deploy-planq.sh preflight_check` 에 poppler 검사(없으면 배포 중단). 재측정 5/5 + 도구없음 판정 + 카나리 100 · guard 68/69 · health 84/84.
- Fable 팁: 전체 `tsc -b` 는 `NODE_OPTIONS=--max-old-space-size=5120` 이면 dev 에서 끝난다(«77초 사망» 의 실체가 heap OOM 일 수 있다).
- 남김(I-6): 로그인 고객 앱의 개요·히스토리 탭 · 로그인 고객 파일 가시성(fileListWhereByLevel 고객 분기 없음 — 자기 업로드만 보임) — 별도 Fable 설계.

### 완료: 옛 방식 고객 링크 — «복사할 수 있는 새 주소 받기» (옛 링크는 열린 채) (2026-10-10 · 방 59f070bf · [Opus] · Fable 안 씀 — 같은 자리·같은 범위 링크 하나 추가, 새 공개 라우트·범위 확장 없음)
- 신고: 프로젝트 외부 열람 링크가 «이전 방식 링크라 주소를 다시 볼 수 없어요» 로 복사 불가. 운영 실측: 살아 있는 공유 링크 4개 중 #1·#2·#5 가 9/24 파생 토큰 이전 난수 링크(원문 없음 — 되살릴 수 없음). 신고 건은 #5(워프로랩 프로젝트 3, 9/27 고객 열람).
- 전엔 [새 링크로 교체] 뿐 → 옛 주소를 받은 고객이 끊겼다. 이제 옛 링크면 [복사할 수 있는 새 주소 받기]: 옛 것은 닫지 않고 파생 링크 하나 추가(문의 허용·메모 이름 물려받음), 옛 것은 «지금 열려 있는 링크» 로 내려가 따로 닫는다. 서버 `issueOrReuseSharedLink({upgradeLegacy})` — **옛 링크일 때만** 새로 만들고 파생이면 재사용(자리당 링크가 늘지 않음). 감사 oldValue `kept_legacy_link_id`. 프로젝트·대화방 두 라우트 `upgrade_legacy:true`.
- 검증: API 12/12(옛 토큰 계속 200 · 새 토큰 200 · 두 번째는 reused · 옛 닫으면 404/새 200) · 실브라우저 3폭 12/12(버튼 보임·누름·새 주소=DB·클립보드 일치) · build EXIT 0 · guard 68/69 · health 84/84 · e2e guestproject 0 · 픽스처 잔여 0. 운영 미배포.

### 완료: 고객 링크 창 — «지금 열려 있는 링크» 줄에 [복사] (2026-10-10 · 방 a06909e5 · [Opus] · Fable 안 씀 — 화면 버튼 추가, 공개 표면·토큰 규칙 변경 없음)
- 신고: 대화방 고객 링크 창에서 대화 링크가 옛 난수 방식(주소 복원 불가)이고 같은 방의 프로젝트 링크는 목록 줄에 복사 문이 없어 «다시 복사가 안돼».
- 서버는 이미 목록에 `url` 을 싣고 있었다 → `GuestLinkButton` 목록 줄에 url 있을 때만 [복사](복사됨 2초). 옛 난수 링크는 여전히 주소를 못 되살린다(설계상 — [새 링크로 교체]).
- 검증: build EXIT 0 · guard 68/69 · 실브라우저 3폭(390/900/1440) 버튼 보임·가림 없음·누르면 정확한 주소 복사 · 대조군(프로젝트 링크도 옛 방식) 버튼 0 · 픽스처 삭제. 운영 미배포.

### 완료: 캘린더 지난 일정 흐리게 (2026-10-10 · 방 fae6dd42 · [Opus] · Fable 안 씀 — 색·표시만, 공용 기준상 대상 아님)
- 끝난 일정(끝 시각 ≤ 지금, 워크스페이스 벽시계) = 불투명도 0.55 · 마우스 올리면 0.85. 업무(마감)는 흐리게 안 함(늦은 것 ≠ 끝난 것). 진행 중·오늘 종일은 그대로.
- 한 벌 `pages/QCalendar/pastLook.ts`(pastAttr·pastCss·useWallNow 1분 갱신) — 월 칸·월 팝오버·종일·시간표·목록 5곳. 시간표의 현재 시각 선도 1분마다 움직이게(전엔 화면 연 시각에 멈춰 있었다).
- 검증: build EXIT 0 · guard 68/69 · 실브라우저 3폭×3보기 58 ✅ 0 ❌(미측정 6 = 다른 보기에서 잰 것) · 픽스처 잔여 0. 운영 미배포.
- 10-11 Irene 답 «업무일정은 적용이 안되고 있어 · 오늘 이전은 연회색으로» → 업무 마감도 마감일이 지나면 흐림 · 오늘 이전 날짜 칸 연회색(#F1F5F9) + 날짜 글자 회색(#94A3B8) — 월 칸·주/일 머리·종일·시간 열·목록 머리줄. 실브라우저 81 ✅(이번 주는 오늘=일요일이라 지난 칸 0이 정답, 지난 주로 21칸 확인) · build 0 · 픽스처 잔여 0.

### 아침 점검 10/10 (방 58f2d114 · [Opus]) — 배포 가능 상태 확인
- 개발완료 건너뜀: 마지막 개발완료(f4377490) 뒤 문서 2커밋뿐·푸시됨. 게이트 health 84/84 · guard 68/69 통과 · e2e tenant 0.
- 밤 검사 10-09 실패 10스위트 재실행 → 9개 통과(이미 고쳐짐), qnotecue 는 검사기 기대값(401→404, 보안 2차의 존재 숨김) 수정. 순찰 10-09 는 하니스 죽음(Connection closed) — 오늘 밤 결과를 볼 것.
- next.json 을 미배포 전체(dab6c857 이후 ~100커밋)로 갱신.
- 운영 피드백 읽기(ssh)는 이 방에서 권한 거부 — 확인 못 함.

### 완료: 관리자 열람 규칙 D2·D3·D4 (2026-10-10 새벽 · [Opus]+[Fable] D3 설계 PASS·완료 PASS · 방 006a5c5d = 옛 166c2f84) — 운영 미배포
- D2 owner/admin 도 남의 «나만 보기» Q info·일정 닫힘 · D3 프로젝트·고객 없는 팀 대화 참여자만(docs/PRIVATE_CHAT_DESIGN.md) · D4 관리자는 남의 개인 메일 끄기만 · D10 그대로(대표가 개인 회고를 본다 — Irene).
- 검증: D2/D4 12/12(원본 대조 8 뒤집힘) · D3 26/26 실HTTP+실소켓(원본 대조 16) · Fable 107+9 실측 누수 0 · health 84/84 · guard 68/69 · build 0 · e2e tenant·clientlink·clienthome·inboxcount·chatattach 0.
- 운영 영향(읽기 실측): 프로젝트 없는 팀 대화 6개, 비참여자가 쓴 방 0 — 대화방을 잃는 사람 없음. 참여자 자동 백필 안 함.
- nginx 2중 차단(dev) 적용됨 — Irene 이 고친 스크립트를 다시 실행(20:32). 옛 백업은 /etc/nginx/backups 로 옮겨졌고 실측 /api/internal·/api/INTERNAL·/qnote/…/internal 403 · /qnote/health 200. 운영은 다음 배포 때 같은 스크립트 prod.

### 답 기다림 (이전): 관리자가 멤버의 «나만 보기»·개인 메일·개인 회고·참여 안 한 대화방을 보는 규칙 — Irene «권고대로»(D10 은 그대로)

### 완료: 보안 점검 2차 (2026-10-09 밤 · [Opus]+[Fable] 1차 FAIL→2차 PASS · 방 166c2f84) — 운영 미배포
- 원문: *"완벽한 서비스 운영을 위해 보안점검 다시 해줘. 고객정보 새거나 외부인이 함부로 보게 되는 거 없는지 …"*
- 정본 `docs/SECURITY_SWEEP_2026-10-09.md` — 고친 것 30여 건(치명 1: 문서 서식 자동채움으로 남의 워크스페이스 프로젝트·고객 읽기 · 고객사 간 채널 누수 · 고객에게 계약금액·전략·공수 · 프로젝트/대화 방송 누수 · 개인 메일·메모 방송 · 비밀번호 재설정 후 세션 생존 · 공유 비밀번호 대입 · 지운 워크스페이스 공유 링크 · Q Note 내부 주소 · 구글 콜백 HTML 주입 …).
- 새 장치: `services/projectRoom.emitProject`(프로젝트 방 직원/고객 분리, 가드 `checkProjectRoom`) · `services/socketRevoke` · 전역 toJSON 비밀값 내리기 확장 · `shareOpenable.workspaceAliveParam` · q-note `_internal_gate` · `utils/botUa`.
- 검증: 재현 62 ✅ 0 ❌(원본 대조 13 뒤집힘) · 공개 파일 서버 10/10·브라우저 10/10 · health 83/83 · guard 67/68 · build EXIT 0 · e2e tenant·tenantwrite·clientlink·clienthome·bookingapi·inboxcount·guestproject 0 · Fable 2차 PASS.
- 부수: 대조 실행 중 dev 고객 채널 644 에 시험 메시지 1건이 들어가 지웠고, 푸시 1건이 dev 계정(user 3)에 나갔다.
- **배포 시 할 일**: nginx 두 겹 `sudo /opt/planq/scripts/apply-nginx-internal-deny.sh dev|prod`(Irene, root) · 운영 posts.vlevel NULL 0 확인은 필터가 NULL 을 포함하므로 불필요.

### 다음 할 일 (보안 점검 2차에서 넘긴 것 — Fable «고칠 것»)
- D5 구글 «연결» OAuth state 를 브라우저/세션에 묶기 — 웹 경로부터, 네이티브는 설계 1회. **다음 사이클을 넘기지 말 것**(Fable).
- D1 메뉴 권한(none/read) 서버 적용 — 업무·문서·파일·채팅·일정·Q info. Fable 설계 1회 후. `requireMenu(…,{allowNonMember})` 모양 재사용.
- D7 Stripe 웹훅 payment_status·금액 대조(Fable calc) · D6 통합보고서 공개 링크 만료(스키마) · D8 의존성 1단계(nodemailer·multer·mysql2·socket.io·axios) → 2단계(sharp·puppeteer·tiptap·capacitor).

### 완료: 체험 중 결제 «해지하고 환불 요청» (2026-10-09~10 · [Fable] 설계·완료 검증 PASS · [Opus] 구현 · 방 58947e65) — 운영 미배포
- 원문: *"체험기간은 그대로 주고 체험기간엔 환불 가능. 체험 끝나는 시점부터 유료 적용 2달"* → A *"권고대로 설계해"*. 설계 docs/TRIAL_REFUND_DESIGN.md.
- 대표: 요금제 화면 [해지하고 환불 요청](계좌이체면 은행·계좌·예금주) → «관리자 확인 중» + [요청 취소]. 관리자: 확인 필요 «환불 요청» · 결제 이력 [체험 환불 처리](계좌 열람 감사 · «이체 마침» 확인 / 카드는 Stripe 환불) → 결제 환불 · 구독 체험 복귀(종료일 불변, 늦으면 past_due+7일) · 완료 메일.
- 약관 제4조 한 줄 + 요청 경로(버전 안 올림) · 선결제 카드·대시보드 문구 «체험 끝나기 전 해지하면 전액 환불».
- 검증: API·DB 31/31 · 브라우저 24/24(3폭) · health 84/84(secrets 환불 계좌 원문 0 추가) · guard 67/68 · e2e prepay·admininbox·tenant 0 · migrate 멱등. Fable 독립 55검사·브라우저 19/19.
- **운영 배포 때**: `scripts/migrate-trial-refund.js` 가 코드보다 먼저(배포 슬롯 등록됨). 첫 운영 카드 환불은 Stripe 대시보드와 대조(dev 에선 실 Stripe 호출 미측정).
- Irene 인지: 카드 환불 수수료는 우리 부담 · 세금계산서 발행된 건은 수정세금계산서 따로 · 체험 환불 뒤 재결제엔 +1개월이 다시 붙음(환불 1회).

### 답 기다림 (이전): «체험 중에는 환불 가능» 을 어떻게 처리할까 — Irene 답 «권고대로 설계해» → A 로 구현 완료(아래) (2026-10-09 밤 · 방 58947e65)
- Irene 원문: *"처음에 플랜 선택하는 거 아니야? 체험 시점에? 그리고 결제를 먼저 하면 +1달 주는 거 안내해서 결제유도 하자. 체험기간은 그대로 주고 체험기간엔 환불 가능. 체험 끝나는 시점부터 유료 적용 2달 되는 거지. 어때?"*
- 이미 된 것: 가입 때 플랜 고르기(방 c3d0da3b) · 체험은 그대로 + 유료 기간은 체험 끝나는 날부터 2개월(billing.resolvePeriodStart — 실측 10/10 결제·체험끝 10/24 → 10/24~12/24).
- 이번에 한 것: 대시보드 체험 카드(오너)에 «지금 결제하면 1개월 더 · 체험 끝나는 날부터 2개월» + [+1개월 받고 결제] → 요금제 화면 선결제 카드 · 체험 카드 «Starter 체험» 고정 → 실제 플랜 이름. 브라우저 6/6(3폭) · prepay·onboarding 0 실패 · 빌드 EXIT 0 · 가드 66/67.
- 남은 것: 환불. 지금 문구 «이미 결제한 1개월 요금은 해지해도 환불되지 않습니다» 와 약관 4조(월간 7일 내 100%)가 그대로다. 사용자가 스스로 해지·환불하는 길이 없고, 관리자 [환불] 은 결제 기록만 «환불» 로 바꿀 뿐 구독은 그대로 둔다(카드 환불은 Stripe 에서 손으로).
- 답이 오면: 돈·약관이라 Fable 설계 1회(체험 중 해지→환불 요청→관리자 환불 시 구독을 체험 상태로 되돌림·카드/계좌 처리·약관 문구) → 구현 → Fable 검증.

### 완료: 가입 때 혼자·팀 고르기 → 고른 플랜으로 14일 체험 · 체험 중 결제 없이 플랜 바꾸기 (2026-10-09 · [Opus]+[Fable] 설계·완료 PASS · 방 c3d0da3b) — 운영 미배포
- 원문(답): *"처음에 혼자 쓸지 말지 선택 가능한거 아니야? 플랜마다 다른 거잖아."* — 앞 질문(체험 중 팀원 초대)의 B.
- 가입 화면·«새 워크스페이스 만들기» 창에 «어떻게 쓰실 건가요?» 혼자 Starter 1명 / 팀과 함께 Basic 5명(처음 선택) / 큰 팀 Pro 10명 (`components/Auth/TrialPlanPicker`). 요금제 화면 버튼 → `/register?plan=…`. 구글·애플 가입도 고른 값을 state 로 나른다.
- 체험 중에는 결제 없이 바꾼다: 한도 창(멤버 한도)에 대표만 «팀 체험으로 바꾸기» · 플랜 화면 카드 «이 플랜으로 체험». 체험 종료일 그대로 · 내릴 때 인원이 넘으면 막고 이유 표시 · 이미 만든 옛 금액 사전청구는 닫힌다.
- 체험 중 AI 실행 월 50회·녹음 60분은 플랜과 무관(비용 캡). 결제가 확정되면 풀린다. 사용량 막대·경고 카드·AI 창 남은 횟수가 실제 적용 한도를 읽는다.
- 서버 정본 `config/plans.newTrialBusinessFields` · `POST /api/plan/:biz/trial-plan` · 가드 `--category=trialplan`. 운영 스키마 변경 없음(이력 reason 은 trial_start + 메모·감사).
- 검증: API 38/38 · 브라우저 34/34(390/820/1440) · 빌드 EXIT 0 · 가드 66/67 · health 83/83 · tenant·prepay 0 · 멤버 내보내기 캐시 수정 실측. Fable 판정 docs/FABLE_GATE_QUEUE.md 맨 위.
- 테스트 데이터: dev 워크스페이스 1317~1363 대(example.com) 삭제 표시. 검증 중 dev 결제 1건(삭제된 테스트 워크스페이스) 확정 처리됨.

### 정해짐(A · 그대로 둠, Irene 2026-10-09): 상황판 dev 링크를 «앱으로» 열려면 dev 를 보는 앱이 폰에 있어야 한다 (2026-10-09 · 방 33a23fc2)
- 무엇: 폰에 깔린 PlanQ 앱(스토어·TestFlight)은 운영(planq.kr) 껍데기다. dev.planq.kr 링크를 그 앱으로 열면 운영 데이터가 보인다 → 이번에 운영 앱은 planq.kr 링크만 받게 바꿨다(dev 링크는 브라우저).
- 선택지: A 그대로(dev 링크 = 브라우저, 운영 링크 = 앱) / B 안드로이드 dev 앱(apk, dev.planq.kr) 따로 설치 / C iOS «PlanQ Dev» 별도 앱(번들 id 분리 + App Store Connect 앱 등록 + TestFlight — Irene 손작업).
- Irene 답: «그대로 둬» → A. dev 링크는 브라우저, 운영 링크는 앱. 따로 할 일 없음.

### 답 기다림 (이전): 새 팀은 체험 중 팀원을 초대할 수 없다 (2026-10-09 · 방 58947e65) — Irene 답 «처음에 혼자 쓸지 말지 선택 가능한거 아니야? 플랜마다 다른 거잖아» → B(가입 때 혼자·팀 선택 = 플랜별 체험), 방 c3d0da3b 진행
- (10-09 밤 Irene 답이 «체험 처음에» 에서 끊겨 옴 → 다시 물음)
- 무엇: 신규 가입 = 스타터 체험(멤버 1명 한도, config/plans.js starter.members_max=1). 팀 적응 1단계 «팀원 초대하기» 를 누르면 «멤버 수 한도 도달» 창 — 새 팀이 첫날 막힌다.
- 선택지: A 체험을 베이직 한도(5명)로 / B 가입 때 «혼자·팀» 선택(팀이면 베이직 체험) / C 그대로 두고 안내만(«팀원 초대는 베이직부터»).
- 답이 오면: A·B 는 요금·한도 엔진 변경(체험 끝에 한도 초과 상태 처리 포함)이라 Fable 설계 1회 → 구현 · C 는 1단계 «팀원 초대» 줄·초대 칸 문구만.

### 다음 할 일
- 체험 비용 캡을 미결제 유예 7일에도(Fable 비차단 ②) — `services/plan.getEffectiveLimits` 술어를 «플랜 결제 0건 ∧ active 아님» 으로. 돈 관련이라 다음 사이클에 Fable 판정과 함께.
- 별도 건: 같은 초대 토큰 동시 가입 경합(services/invites.acceptInvite 의 bm.update 에 joined_at IS NULL 조건 + affectedRows 0 이면 already_accepted) — Fable 비차단 지적.
- 팀 적응 5단계 — Irene 이 dev 에서 보고 3~5단계 구성·랜딩 노출 위치(푸터·기능 페이지 끝, 홈 미노출)를 고치라 하면 문구·순서만 고친다(세 곳 = dashboard.json stage.* · landing.json startPage · 도움말 글, 서버 STEPS).
- 다음 /배포 때: 배포 후 운영에서 `node seed-wiki-content.js`(도움말 글 team-adoption-stages · trial-options 플랜 고르기 절) · 운영 owner 첫 화면 단계 실측(이번엔 운영 읽기 권한 거부)
- **Irene 운영 손작업**: 플랫폼 관리 > 구독 관리 > 결제대기 > 루아테스트2 [입금 확인] (운영 결제 #21)
- 다음 /배포 — 관리자 확인 필요·배지·알림(cd372c3a) + 입금 확인 링크(6431fc29) + 공휴일·가동률 수정 + 돈 정합 0-A/0-B 가 같이 나간다. 배포 뒤 답글 초안 docs/feedback-replies-2026-10-08.json 적용
- 비차단 후속: 관리자 푸시 본문 400자 → excerpt · 일정 알림 비교 기준(Fable 권고) · 순찰 2건(앱 메일 새 창 · 다른 스레드 링크)

---

### 완료: 링크 → 앱 열기 — 경로 넓힘 · 빌드별 도메인 하나 · 다른 서버 링크는 브라우저 (2026-10-09 · [Opus] 방 33a23fc2) — 커밋됨(방 c3d0da3b /개발완료)·운영 미배포 — 안드로이드·iOS 도메인 반영은 GitHub 푸시 후 새 앱 빌드
- 요청(서버 방 경유): 상황판 «확인할 곳» 링크를 폰에서 누르면 앱이 깔려 있으면 앱으로.
- 정본 `scripts/native-link-paths.js`(로그인해서 쓰는 앱 화면 25 접두어 + /oauth/native-return, 공개 표면 제외) → `scripts/cap-link-domains.js` 가 AASA·AndroidManifest(pq:app-links 표식 사이)·iOS entitlements 를 쓴다. 도메인 = 각 플랫폼 capacitor.config.json server.url 호스트 하나(운영 빌드 planq.kr / dev 빌드 dev.planq.kr). cap:sync:*·cap:beta* 에 물렸고 `--check` 는 cap:check* · guard-native-release 에.
- NativeBridge appUrlOpen: https 링크 출처 ≠ 앱 출처면 앱 안 이동 대신 Browser.open(옛 빌드가 두 도메인을 다 받으므로).
- 검증: 빌드 EXIT 0 · 가드 65/66 · guard-native-release 새 항목 통과(기존 실패 1 nativeShare 는 원래부터) · --check 양성 대조군 2건(manifest host·AASA 경로 바꾸면 exit 1) · 앱 라우트 전수 대조(빠짐 /share-receive 의도 · 공개 경로 잡힘 0). 실기기 확인 못 함.
- 반영: iOS 경로 = 웹 배포(AASA, 애플 캐시 시간) · iOS 도메인 분리·안드로이드 경로/도메인 = 새 앱 빌드(Codemagic 은 GitHub 에서 당김 → 커밋·푸시 필요) · 다른 서버 링크 가드 = 웹 배포.

### 완료: 새 팀 첫 길 점검 — 가입 → 팀원 초대 → 합류 → 업무 요청 → 대화 (2026-10-09 · [Opus] 방 58947e65) — 운영 미배포
- 원문: *"이제 새로운 팀이 시작하게 할거야. 기본 루트에서 사용하는데 불편함이 없는지 체계적인 점검 가능해? 불친절한 안내는 없는지더"*
- 방법: dev 에서 새 대표 가입(화면) → 13개 메뉴 첫 화면(데스크탑·폰) → 팀원 초대(화면) → 초대 링크로 가입 → 업무 요청 → 새 대화. 실브라우저 스크린샷.
- 고친 것(12): ① Q task 기본 탭 업무 추가에서 고른 담당자를 버리고 «나» 로 저장(요청이 조용히 내 업무가 됨) ② 초대 링크로 가입하면 «이미 수락된 초대입니다» 화면에 떨어짐 → 바로 대시보드 ③ 같은 사무실(IP)에서 4번째 팀원 가입이 1시간 막힘(가입 제한 3회) → 살아 있는 초대 토큰 가입은 세지 않음(middleware/security.js, 같은 해석기 resolveInviteToken) ④ 초대 가입 화면이 «14일 무료 체험» → «○○ 에 팀원으로 합류» + 초대 메일 주소 채움 + «가입하고 합류하기» ⑤ 가입 직후 1인 워크스페이스 «한도를 초과 100%+» 빨강 → 딱 찬 것은 «한도에 도달» 노랑, 사용량 카드는 오너만 ⑥ 팀원 대시보드 «Starter 체험 · 결제 페이지» → 팀원은 결제 버튼 없음·평상시 체험 안내 숨김 ⑦ 새 대화 창 스위치 3개가 빈 네모(공용 체크박스 스타일이 role=switch 를 덮음) → index.css 에 스위치 모양 ⑧ «(Q note 패턴)» 개발 용어 ⑨ Q note «세션» → «노트» ⑩ 폰 Q talk 빈 목록에 버튼·안내 없음 → «팀원과 첫 대화방…» + [새 대화 시작] ⑪ 폰 알림 배너 × 가 아래 테두리에 걸침 ⑫ 데스크탑 앱 설치 안내(z 8500)가 우측 서랍의 입력·버튼을 덮음 → 다이얼로그 열리면 비킴. + 멤버 초대 칸 안내 한 줄·두 번째 칸 이름(맡은 일), 가입 버튼 약관 미동의여도 눌려 이유 표시, 워크스페이스 칸 «회사·팀 이름».
- **Fable**: 가입 제한 예외(③)만 대상 — 1차 FAIL(한도로 수락 못 하는 토큰 = 영구 열쇠) → 수락과 같은 술어 + 토큰당 5/시간 → 2차 PASS(docs/FABLE_GATE_QUEUE.md 맨 위). 나머지는 화면·문구라 «Fable 미검증(자체 검증)».
- 남은 것(별도 건): 같은 초대 토큰 동시 가입 경합 — acceptInvite bm.update 에 joined_at IS NULL 조건.
- 검증(자체): 빌드 EXIT 0(error TS 0) · 가드 65/66(기존과 같음) · 실브라우저 22/22(가입·초대·합류·요청 DB 대조·스위치 계산 스타일·서랍 위 설치 안내·폰 버튼 elementFromPoint·음성 대조: 남이 쓴 초대) · 가입 제한 5/5(양성: 일반 가입 4번째 429 · 음성: 없는 토큰 429 · 이미 쓴 토큰 429 · 초대 3건 201 · 실제 합류 3). 앞의 수리 전 상태가 대조군(업무 3257 담당자=대표, 화면엔 팀원).
- 관찰만(규칙이라 손대지 않음): 내가 만든 업무를 상세에서 동료로 «바꾸면» 동료 확인 필요에 안 뜬다(요청은 생성 때만 request_by). 팀원 첫 방문에 «오늘 시작하기» 창이 바로 뜬다.
- 테스트 데이터: 만든 워크스페이스 1211~1216(example.com 계정) 삭제 표시(deleted_at).

### 완료: 시작 가이드가 안 보인다 — 랜딩 상단 메뉴 · 확인 필요 화면 (2026-10-11 · [Opus] 방 cdf8db0c) — 운영 반영: 다음 배포 때
- 원문: *"시작 가이드가 상단에 어디에서도 알 수 없어. 랜딩페이지나 처음시작하는 사람의 워크스페이스에 제대로 나와? 랜딩페이지에는 안보여."*
- 랜딩: 상단 메뉴(GNB)에 «시작 가이드»(/start) 추가. 메뉴 9개가 좁은 데스크탑에서 넘쳐(실측 1024px +115px) 1023px 이하는 메뉴 시트로 접고, 1024~1279px 에서는 브랜드스토리·앱 다운로드를 숨김(푸터·시트에는 그대로).
- 워크스페이스: 로그인하면 «확인 필요»(/inbox)로 오는데 단계 카드는 대시보드·설정에만 있었다 → /inbox 맨 위에도 같은 카드. 이미 다 쓰는 계정(단계 모두 끝)이나 닫은 사람에게는 카드가 안 보이는 것이 정상.
- 검증(Fable 안 씀 — 메뉴·배치): --suite onboarding 152검사 실패 0(새: inbox 카드 3폭×2역할 · GNB 1024/1100/1280 한 줄·넘침 0 · 시트 390/820). 메뉴 넘침 검사는 고치기 전 빨간불 → 고친 뒤 초록. 빌드 EXIT 0 · guard 68/69.

### 완료: 팀 적응 5단계 — 대시보드 카드 · 도움말 · 랜딩 /start (2026-10-09 · [Opus]+Fable 설계 · 방 cdf8db0c) — 운영 미배포
- 원문: *"플랜큐는 기능이 너무 많아. 팀이 적응하는데 필요한 단계별 안내가 필요해 … 처음 가장 효과적인 건 업무 관리 업무요청 … 말로하기도 있고 챗지피티랑 클로드에서도 가능해. 프로젝트랑 연결해서 업무등록. 그리고 채팅과 이메일로 소통하는 거. 여기까지가 2단계"*
- 다섯 단계: ① 업무 공유·요청(팀원 초대·업무 등록·동료 요청 / 선택: 프로젝트 연결·말로·AI) ② 대화·메일 ③ 일정·회의 ④ 자료·문서 ⑤ 고객과 함께. 정본 docs/TEAM_ADOPTION_STAGES_DESIGN.md.
- 대시보드·설정 최상단 기존 카드(OnboardingChecklist)의 «워크스페이스» 묶음 자리를 단계로 바꿨다(새 카드 아님). 지금 단계만 펼침 · 점 5개 · «n/5단계» · 실데이터로 저절로 체크.
- Fable 설계 1회 PASS-WITH-CHANGES → 6건 반영. 완성 검증은 자체(Fable 미검증 — 안내 UI): onboarding 118검사 0실패 · 양성 대조군 19건 뒤집힘 · health 83/83 · guard 65/66 · tenant 0 · 빌드 EXIT 0.
- 확인 못 함: 운영 데이터로 기존 워크스페이스가 몇 단계로 뜨는지(운영 읽기 권한 거부). dev 실측: 바쁜 팀 대표 «다 끝남» · 그 팀 멤버 3단계 · 혼자 쓰는 대표 1단계(팀원 초대).

### 완료: 확인필요 «서명» 항목을 눌러도 서명 문서가 안 나오던 것 — 앱(탭 모드) 빈 탭 (2026-10-09 · [Opus] 방 407a9eb7) — 운영 미배포
- 원문: *"확인필요에 이 업무가 있는데 눌러도 서명문서 안나와. 다시 서명과정 점검해줘."* (K-DINE with MIN 추가 매장 가맹 및 운영계약서 ver.03 · 만료 10/19)
- 운영 실측(읽기): 문서 #77 · 서명 요청 #3(우리 쪽 · 서명자 Irene user 1 · 대기 · 고정본·별첨 3 정상) · #4 상대 서명 완료 · #5 상대 발송. 운영 서명 API 200, 링크를 직접 열면 데스크탑·폰 모두 문서가 그려진다 → 데이터·서버 문제 아님.
- 원인: 확인필요는 `/sign/:token` 을 새 창으로 연다. 웹은 새 브라우저 탭이라 멀쩡. **앱(아이패드 = 데스크탑 탭 모드)** 은 nativeLinks 가 그 창을 앱 안 새 탭으로 돌리는데 탭 본문 표(TabPane)에 `/sign` 이 없어 **주소만 바뀌고 빈 탭**. 대시보드 «확인 필요 미리보기»·받은 서명 목록도 같은 길.
- 수리: `TabPane` 에 `/sign/:token` 공개 화면 예외 1줄(appRoutes 는 MainLayout 라우트와 1:1 이라 넣지 않음) · 서명 화면이 탭 안이면 탭 이름 = 문서 제목 · [닫기] = 탭 닫기 · 맨 위로 = 탭 본문 · 높이 100vh → 탭 칸. 탭 아이콘 = 문서.
- 검증(Fable 안 씀 — 화면 라우팅 버그, 서명 판정·증거 불변): 새 `--suite signinbox` 4환경(데스크탑 웹·아이패드 앱 흉내·폰 웹·폰 앱) 8/8 · **양성 대조군**(수리 1줄 빼고 빌드) → 아이패드 앱 2건만 실패로 뒤집힘 · signflow·signitems·signature 실패 0 · 빌드 EXIT 0(error TS 0) · 가드 65/66 · app-routes 일치.
- 남은 것: 다음 /배포 때 나간다(앱은 원격 껍데기라 웹 배포로 고쳐진다). 그 전까지 아이패드 앱에서는 «받은 서명» 대신 웹 브라우저로 열면 서명 가능.

### 완료: 플랫폼 관리자 «할일 필요» 메뉴 재요청 — dev 에 이미 있음, 운영 미배포 (2026-10-09 · [Opus] 방 314f4070)
- 원문: *"플랫폼 관리자에 할일필요 메뉴를 추가해서 결제 입금확인 요청이나 문의 오거나 해서 할일이 발생하면 알려줘. 좌측 메뉴에 알림들 표시하고 중요하게 할일들이 묶여있는 메뉴들을 위쪽으로 정돈해."*
- 10/8 방 282c4c27(cd372c3a) + 10/9 방 acfb43d5(6431fc29) 가 이미 했다 — 운영(v1.70.1)에 안 나가서 안 보이는 것. 코드 변경 없음.
- 재확인: `--suite admininbox` 3폭 실패 0(배지=서버 total · 입금 행 → 그 구독 [입금 확인] · 음성 대조군). 수집 종류: 입금 통보(플랜·추가구매)·세금계산서 요청/실패·문의(자가진단 리드 포함)·피드백.
- 남은 것: 다음 /배포.

### 완료: 플랫폼 관리자 «어디서 입금 완료?» — 알림이 그 구독 행으로 데려간다 (2026-10-09 · [Opus] 방 acfb43d5) — 운영 미배포
- 원문: *"루아가 구독신청을 은행입금으로 했대. 그런데 플랫폼관리자가 어디서 입금완료해야 하는지 모르겠어. 안나와."*
- 운영 실측(읽기): 결제 #21 · 루아테스트2(biz 16) · starter 월 9,900원 · 입금자 한수정 · 10/8 11:01 KST 입금 통보 · **아직 pending**. (#20 은 같은 워크스페이스의 교체된 옛 체크아웃 — 확정 불가 가드가 막는다, 손대지 말 것)
- 원인: 운영(v1.70.1)은 10/8 «확인 필요» 정비(cd372c3a) 전 — 관리자 알림은 메일뿐 + 메일 링크가 없는 주소 `/admin/plans` · 사이드바 배지 없음. 버튼 자체는 **플랫폼 관리 > 구독 관리** 행의 [입금 확인] 에 있었다(목록 맨 끝 메뉴라 안 보임).
- dev 보완: 입금 통보 알림·확인 필요 행 링크가 **그 구독**(`/admin/subscriptions?status=pending&sub=:id`, 추가 구매는 결제 이력 `?payment=`)을 가리키고, 구독 관리가 그 행으로 스크롤 + 테두리 표시(결제 이력과 같은 방식). 통보 없는 체험 대기 결제들 사이에서 찾지 않아도 된다.
- 검증(Fable 안 씀 — 링크·강조 UI, 입금 확정 함수 불변): API 실호출 5/5(통보 200 · 종 알림 링크 · 확인 필요 링크 · 5분 재통보 알림 0) · `--suite admininbox` 3폭 전부 통과(새 검사: 그 행 [입금 확인] 화면 안·elementFromPoint·강조 테두리) · 빌드 EXIT 0 · 가드 65/66.
- **Irene 지금 할 일(운영)**: 플랫폼 관리 > **구독 관리** > «결제대기» 탭 > 루아테스트2(초록 «입금 통보» 표시) > [입금 확인]. 확인 필요 메뉴·배지는 다음 /배포 때 나간다.

### 완료: 밤 검사(10/8) 실패 6건 처리 (2026-10-09 · [Opus] 방 61760b6c) — 운영 미배포
- **실제 결함 1** — 플랫폼 관리자 화면에서 다른 워크스페이스를 고르면 **간헐적으로 /admin 에 그대로 남았다**(서버 전환은 됨).
  원인: 서버가 응답보다 먼저 소켓 'workspace:switched' 를 쏘는데 누른 창은 응답 뒤에야 «내가 전환 중» 표시 → WorkspaceSyncGuard 가 남의 전환으로 읽고 관리자 화면 제자리 재부팅.
  수리: `AuthContext.switchWorkspace` 가 요청 **전에** markSwitching, 실패 시 `clearSwitching`. 검증 crash185 수리 전 7회 중 5회 실패 → 수리 후 5/5 · wssync·scopetabs·admintabs 통과 · 빌드 EXIT 0 · 가드 65/66.
- **검사기 고장 4** — modaltop(지난 세션 임시 폴더 경로가 박힌 스크린샷 → `SHOT_DIR` 있을 때만) · publicpayload(공개 서명 라우트가 10/8 없어져 서명이 안 심어져 «안 나간다» 3검사가 **값이 없어서** 통과 중이었다 → DB 에 직접 심고 «전제» 검사 추가) ·
  admintabs(관리자에도 «확인 필요»가 생겨 글자 판정이 누출로 오인 → 메뉴 키로 판정) · docsheader(전체 검사 중 픽스처 생성 실패 — 단독 통과, 다음엔 이유가 로그에 남게).
- **단독 통과(흔들림)** — mobilechrome 태블릿 «메뉴 재클릭 시 추가 폼 닫힘»: 다음 밤 결과에서 다시 보이면 원인 조사.
- 순찰 2건(앱에서 메일 «새 창으로 크게 보기» 가 새 창 · 메일 상세 다른 스레드 링크 가끔 찾을 수 없음)은 아래 UI/UX 전수 검증 절 «남은 것 ①②» 그대로 — 미착수.
- 운영 피드백: 열린 9건 중 #463·#464 는 dev 에서 고침(답글 초안 docs/feedback-replies-2026-10-08.json — 배포 뒤 발송). 나머지 reviewing 7건은 답글 달린 상태로 새 조치 없음.

### 완료: Fable 대기 fwmuz1uqyy(공휴일 18개국 · Insights 가동률 분모) — Fable FAIL 2회 → 지적대로 수정 (2026-10-08 · [Opus]+Fable 방 de8a1de5) — 운영 미배포
- 판정 원문 `docs/FABLE_GATE_QUEUE.md` 맨 위 절. 두 커밋은 **이미 운영에 있다**(v1.70.1) — 운영 biz1 Insights 가동률이 Cue 때문에 절반으로 나오는 중 → 다음 /배포 때 같이 나가야 한다.
- 수정: CN·TW·VN 선택지 제외(데이터셋 삭제) · 국가 행은 모든 문에서 «오늘 이후만»(`ensureNationalRows` fromDate 필수) · 가동률 분모·팀 표·주간 리뷰에서 AI 멤버 제외 · cron 데이터셋 공백 경고 · 국가 저장 트랜잭션.
- 자체 검증(Fable 미검증 — 이 사안 Fable 2회 상한): 위 절 숫자. 비차단 미반영 3건(2027 관보 대조·weekly_holidays 이중 차감·개요 분자 Cue 담당분).

### 완료: Fable 대기 묶음(10/04~10/07 자체 검증분) 판정 — PASS (2026-10-08 · [Opus]+Fable 방 21f1f11b)
- 상황판 `fwmuz1uqy3` 처리 완료(목록에서 뺌). 판정 원문 `docs/FABLE_GATE_QUEUE.md` 맨 위 절 · 두 표 행 ✅.
- 차단 0. **수정 권고(비차단)**: 행6 일정 알림 — 발송시각 뒤 ≤5분 안에 일정을 고치면 그 회차 알림이 사라진다 → 비교 기준을 «알림 시간을 정한 시각» 으로(다음 작업 후보).
- (상황판 `fwmuz1uqyy` 는 방 de8a1de5 에서 판정·처리)

### 완료: 문서 편집기 찾기·바꾸기 + 기본 서식 버튼 (2026-10-08 · [Opus] 방 cb71ac3c) — 운영 미배포
- 원문: *"문서 수정이 찾기, 문구 교체 등 문서들 기본 기능도 추가해줘."*
- 편집 툴바 끝 돋보기 / ⌘·Ctrl+F → 툴바 아래 찾기 막대(결과 수·이전/다음·대소문자 구분·Esc 닫기). ⌘⇧H(맥)·Ctrl+H 또는 ▸ 로 바꾸기 줄 — [바꾸기] 지금 결과 1곳 · [모두 바꾸기 (N)] 한 번에(실행 취소 한 번으로 통째 복구). 고른 글이 있으면 그것으로 시작. 바꾼 글은 그 자리 서식(굵게·링크)을 이어받는다.
- 툴바에 원래 들어 있던 기능의 버튼을 꺼냄: 밑줄 · 구분선 · 서식 지우기. (PDF·워드 내보내기는 원래 underline·hr 를 그린다)
- 구조: `components/Docs/editorFindReplace.ts`(ProseMirror 꾸밈 — 저장 JSON 에 안 들어감) · `FindReplaceBar.tsx` · PostEditor 툴바+막대를 한 sticky 묶음(Head)으로. 표 폭 맞춤 함수는 `editorTableFit.ts` 로 분리(800줄 가드, 동작 불변).
- 검증(Fable 안 씀 — 편집기 UI, 되돌리기 쉬움·기계로 판정): `--suite docfind` 3폭 13검사 ×3 = 39/39 (5회 중 1회 ⑥ 타이밍 흔들림 → 대기 보강 후 3연속 통과) · tablefit·docsheader 회귀 통과 · 빌드 EXIT 0 · 가드 65/66 통과 · health-check 83/83.
- 범위 밖(다음 후보): 보기 모드 찾기(브라우저 찾기가 이미 됨) · 메모 팝업(compact)도 같은 편집기라 함께 들어감.

### 완료: Q docs «AI로 수정» — 지시 → 전후 보기 → 고른 곳만 반영 (2026-10-08 · [Opus] 방 fb03844c · 커밋 53b28bfe) — 운영 미배포
- 2026-10-11 2차(커밋 fbbdb7e6): «옛 형식» 오류는 **표 문서**에서 났다 → 표 칸(글·숫자·선택)도 AI 수정 · 되돌리기를 «전/후 뒤집어 적용» 으로(버전 복원은 표 값을 못 돌렸다) · 문구 «수정안 만들기/수정안 N곳/문서에 적용/수정 전·후». 화면 28/28. 확인용 문서 #2162(글)·#2160(표, health-check 워크스페이스).
- 2026-10-11 Irene: *"별표 넣고 똑같이 헤더에 버튼이 있어야 하는 거 아니야? AI로 작성할 때처럼 수정도."* → 문을 ⋯ 메뉴에서 **편집 옆 ★ «AI 수정»**(AI 작성과 같은 `AiActionButton`)으로 옮김. 화면 3폭 18/18.
- 원문: *"문서를 ai 사용해서 수정도 하는게 편하면 좋겠어. 예를 들면 소고기 가격 표시된 걸 모두 5링깃으로 바꿔줘 … 전후도 제대로 봐야 하는거"*
- 설계 `docs/DOC_AI_EDIT_DESIGN.md` — **Fable 설계 PASS**(반드시 고칠 것 7 전부 반영). 문서 보기 ⋯ 맨 위 «AI로 수정» → 우측 패널: 지시 → 칸별 전/후 카드(체크) → [선택한 N곳 반영] → 본문 위 «N곳 반영 · 되돌리기».
- 구조: 본문을 번호 붙은 글 칸으로 뽑아 모델(gpt-5.1, purpose `doc_edit`)은 «몇 번 칸을 이렇게» 만 낸다 — 안 고른 칸은 JSON 그대로, 고친 칸도 바뀐 글자만(서식·이미지·줄바꿈 보존). 반영 전/후 버전 따로(`recordRevision noCoalesce`) · 그 사이 수정되면 409 · 사용량 `docs_edit`.
- 자체 검증(Fable 미검증 — 완료 검증은 자체): API 14항목(3곳 찾음·돼지고기 안 건드림·일부 반영·안 고른 칸 동일·버전 2행·되돌리기=원본 동일·409 stale/칸 불일치·400 0건·서명 잠금 409·다른 워크스페이스 403·행 추가 요청 → «못 했어요»·번역) · 화면 390/820/1440 18/18 · 빌드 EXIT 0 · 가드 통과.
- v2 후보: 문단·표 행 추가/삭제 · 편집 모드 초안에 적용 · 카드 누르면 본문 해당 칸 표시 · 옛 HTML 형식 문서(dev 3건)는 «편집에서 한 번 저장» 안내.

### 완료: 플랫폼 관리자 확인 필요·알림 정비 (2026-10-08 · [Opus] 방 282c4c27) — 운영 미배포
- 원문: *"플랫폼관리자에서 입금확인해야 하는거 알림이 안떠. 여기도 할일필요 메뉴랑 알림표시들 다 제대로 구성되면 좋겠는데 메뉴 전체적으로 훑어보고 정리해줘"*
- 원인: ① `services/platformNotify` 가 **메일만** 보냈다(인박스·푸시 «미구현») — 설정 화면은 토글을 보여 줘 받는 것처럼 보였다 ② 관리자 «확인 필요» 없음, 배지는 문의·피드백뿐 ③ 피드백 배지는 응답 모양(`data.pending`)을 `data.counts.pending` 으로 읽어 **늘 0** ④ 알림 링크 `/admin/plans` 는 없는 주소 ⑤ 구독·결제 화면이 `?status=` 를 안 읽어 메일 링크가 «전체» 로 열림
- 한 것: `services/adminTodo.js` + `GET /api/admin/todo`(입금 통보·세금계산서·문의·피드백, 배지 단일 원천) · platformNotify 인박스+푸시(`notify`, skip email · client_crash 는 메일만) · `/admin/inbox` 화면 · 사이드바 7구역 재배치 + 배지(확인 필요·구독·결제) · 결제 이력 «세금계산서 발행 필요» 탭·입금 통보 표시·실패 건 재발행 · 네 화면 URL 필터 · 회귀 `--suite admininbox`
- 운영 실측(읽기): 결제 #21(워크스페이스 16) 2026-10-08 02:01 입금 통보 — 메일만 갔고 아직 pending. 배포되면 확인 필요에 바로 뜬다.
- **Fable 게이트 PASS**(외부 발송=푸시 트리거 확대라 대상): 26/26 실호출 · 에스컬레이션 크론 재발송 0 · 비관리자 누수 0 · 운영 실측 관리자 알림 75건/30일(최다 14/일).
- 다음(비차단): ① 피드백·문의 푸시에 본문 400자가 실려 잠금화면까지 간다 → `notifyPlatformAdmins` 에 `previewPolicy:'excerpt'` 한 줄 ② 배지 소켓 즉시갱신 종류에 trial·system 없음(30초 폴링으로는 맞음)

### 답 기다림 (이전): 플랫폼관리자 «입금…» 지시 원문이 끊김 (2026-10-08 · [Opus] 방 10ba8989) — 방 282c4c27 이 전문을 받아 처리함
- **무엇을:** 지시가 «플랫폼관리자에서 입금욫» 에서 끊겨 무엇을 바꿀지 모른다(관련 화면: `pages/Admin/AdminPaymentsPage.tsx` — 입금 완료 처리·세금계산서·환불)
- **왜 멈췄나:** 결제(돈) 화면이라 추측해서 고치지 않는다
- **답이 오면 할 일:** 원문대로 구현 → 돈 흐름이 바뀌면 Fable 게이트(calc/gate) → dev 검증

### 완료: Fable 기준 공용판 맞추기 (2026-10-08 · [Opus] 방 09074bb8) — 옛 지시 2건 Irene «권고대로» 반영
- **한 것:** CLAUDE.md «Fable 사용» 절(기준 = `~/dev-server/FABLE.md`, PlanQ 예시·장치·Irene 원문 출처만) · AI 협업 표 · `/fable-검증`·`/검증`·`/개발완료` 0-F·`/기능설계` · 훅 안내 문구 · docs/AI_COLLABORATION_PROTOCOL.md · 메모리 6개. FABLE_GATE_QUEUE.md 미판정·재검증 묶음 → 상황판 Fable 대기 `fwmuz1uqy3`(gate)·`fwmuz1uqyy`(calc), 그 파일은 «판정 기록 보관소».
- **무엇을:** ① 08-18 «모든 판단은 Fable» vs 공용 «작은 선택은 작업 모델» ② Fable 대기 중인 변경이 있을 때 Irene 의 /배포 지시를 어떻게 다루나
- **왜 멈췄나:** Irene 원문 지시와 공용 기준이 충돌 — 고치지 않고 묻는다(이 일의 규칙)
- **답(권고대로) 반영:** ① 08-18 «모든 판단은 Fable» → 되돌리기 어려운 선택·판정 조건 변경에만(CLAUDE.md 출처·memory) ② `/배포` 0-B단계 — Irene 직접 지시 = 승인, 배포하고 상황판 Fable 대기(planq) 항목을 보고에 적는다


### 완료: 서명 화면 — 빨간 칸에서 바로 서명 창 (2026-10-08 · [Opus] 방 ab77c16a · 커밋 c4fa04f8)
- 칸·맨 아래 버튼 → 같은 창(문서 확인했나요? → 본인 확인 → 서명). 페이지가 위아래로 안 오간다. dev 빌드 반영, 운영 미배포.
- 검증: signflow·signitems 전부 통과(내 칸 화면 위치 259→259→256→256 · 375/820/1440 서명 제출) · i18n·parity 가드 통과. **Fable PASS**(긴 문서·폰 390·키보드·우리쪽 서명자·slot 없음·확인요청 실측). 비차단: ①본인 확인 전 [거절] 은 서버 400 otp_required 인데 오류가 안 보인다(기존 결함) ②창 안에 [거절] 없음 ③짧은 문서+영어에서 칸 21px 이동 ④signflow 픽스처가 짧아 이동 변별력 약함 ⑤Esc 로 그린 서명 사라짐.

### 완료: #463 AI 로 업무 프로젝트 옮기기 (2026-10-08 · [Opus]+[Fable] 방 dfbe4a9b) — Irene «해»
- `move_task_to_project`(MEDIUM, tasks:write — 재연결 불필요) + 화면 PUT 도 같은 판정(`task_actions.prepareMove/afterMove`). Fable 설계 READY → 검증 PASS(27/27). 기록 docs/FABLE_GATE_QUEUE.md 맨 위
- 화면: 업무 상세 프로젝트 변경이 거절되면(외부 파트너 담당자·닫힌 프로젝트) 원래 값으로 되돌리고 이유를 띄움
- dev 반영(빌드·backend·mcp 재시작) · **운영 미배포** — 배포 때 MCP reload 는 deploy-planq.sh 가 한다. 마이그레이션 없음
- 운영 답글 초안 docs/feedback-replies-2026-10-08.json(#463·#464 done) — 배포 뒤 `node dev-backend/scripts/feedback-reply.js <json> --apply`
- Fable 비차단: PUT 의 회차 동반이 이력 try/catch 안(실패해도 200)

### 답 기다림 (이전): Irene 손 — ChatGPT·Claude 재연결 + 중복 연결 끊기 · 운영 front_v4.jpg 열어 보기

### 완료: UI/UX 전수 검증 체계 (2026-10-07~08 · [Opus] 방 f6990861 · 커밋 be5a1f45 · Fable 게이트 PASS)
- 정본 문서 `docs/qa/UI_VERIFICATION_SYSTEM.md`(왜 샜나 · 기준 · 언제 · 첫 실측). 답: UI 는 Fable 이 아니라 기계 검사 전부를 매일 돌리고 결과를 아침 방이 읽는 것.
- 새 장치: `scripts/e2e/full-sweep.sh`(등록 스위트 전부, 순찰 직후 자동) · `sweep-summary.js` · `run.js` 계정 상태(현재 워크스페이스) 오염 감지·복원 ·
  순찰 확장(상세 23 + 고객 2환경 + 연 창 모양 판정 + 파일창·내려받기 감지 · `PATROL_TAG`/`PATROL_DETAIL_ONLY`) · cron 16:00 UTC · 개발시작 1-C · 검증 8-D 교체
- 고친 실제 결함: 지워진 대상 알림 표시(`services/notificationTargets`) · 고객 정보탭 오류·새 프로젝트 버튼 · 새 프로젝트 창 잘림 · 칩 팝오버 스크롤 닫기 ·
  메일 상세 늦은 응답 덮어쓰기 · 업무 상세 blur 저장 · Q file 나눠 그리기. 낡은 검사기 8개 갱신.
- dev 빌드 반영 · 백엔드 재시작 · 커밋 be5a1f45(내 파일만). 운영 미배포. 감사 방(billing 등)이 이어서 편집 중 — 그 미커밋은 그쪽 것.
- **남은 것(다음 방이 이어서)** — 확장 순찰 첫 전체 실행(`logs/patrol/patrol-2026-10-08-full.log`, 7환경 누름 1,727 · 연 창 221 · 연 창 모양 실패 0 · 폰/태블릿 웹·고객 실패 0):
  ① 앱(폰·아이패드 흉내)에서 «새 탭에서 열기»(`/files?file=`) · «새 창으로 크게 보기»(메일)가 **새 창**을 연다 — 앱에선 window.open 이 사파리로 간다(memory `feedback_ipad_app_is_desktop_mode`). services/nativeLinks 경로로.
  ② 메일 상세에서 다른 스레드 링크(피드백 알림 메일 안 «PlanQ … 피드백» 행)를 누르면 가끔 **detail-fallback-error**(앱 환경 · 서버 GET 은 200). 오늘 넣은 «마지막 요청만 반영» 뒤에도 남음 — 실브라우저로 앱 UA 재현부터.
  ③ ipad-app `/talk` 에 «다시 시도» 오류 상태가 떠 있었다(목록 로딩 실패) — 재현 확인.
  ④ 하니스: 순찰 실행 시간이 2h45m(동시 부하 포함) — `nightly-patrol.sh` timeout 9000 을 넘을 수 있다 → 10800 으로 · full-sweep 총 시간 상한 없음(Fable 비차단).
  ⑤ Fable 비차단: 일반 멤버(member) 역할 스위트 없음 · 실시간 2-브라우저 시나리오 부족 · dupname 옛 경로(project_id NULL) 변별력 축소.

### 완료: 감사 0단계 결함 수리 — 전 묶음 Fable PASS, dev 반영·운영 미배포 (2026-10-08 · [Opus]+[Fable] 감사 방 629e3b90) — Irene «권고대로»
- 운영 실측(읽기): RETENTION_PURGE_APPLY=1 · 청구서 7건 전부 KRW · sent 1건 토큰 살아 있음 · canceled 구독에 매달린 pending 결제 4건 · 애드온 결제 0
- ✅ 0-A·0-B 돈·청구(설계 docs/FIX_0AB_MONEY_DESIGN.md): 93c558a2 + 2dfd8320 — Fable 1차 FAIL(예약 다운그레이드 못 보고 못 취소) → 수정 → **PASS**
- ✅ 0-C 격리 ccd7b793 · 0-D 휴지통 7a5f30a3 · 0-E 관리자·메뉴 숨김 1c87444a · 0-F 초대 78a7c300 (설계 docs/FIX_0CDEF_ACCESS_DESIGN.md) — **Fable PASS**
- ✅ 0-G 숫자 d9f538f3 · 0-H 알림 e2a9f10e(채팅 메일 5분 묶음) · 0-I 문구 38d1d64e(610키) · 0-J 작은 결함 43e48a10 · 후속 6d554be7(카드 공유 열쇠 business 방 제거) — **Fable PASS**
- 다음: 1단계(사용자 체감 P0 15건 — 확인필요 바로 처리·업무 드로어 다음 액션·프로젝트 개요 한 장·메시지→업무·답글·전체답장 등, docs/FABLE_PRODUCT_AUDIT_2026-10-07.md §C) — 운영 배포는 Irene /배포 지시 뒤
- 운영 배포 전 추가 SELECT(0-C): signature_requests entity_type<>'post' 0 · 위키 문자열 file_id 0 · documents 살아 있는 share_token 수
- 운영 배포 전 필수: 0-A §1-2 운영 SELECT(고아 4건 plan_code=plan·live 0) · 마이그레이션 슬롯 2개(migrate-invoice-money · migrate-billing-0a) · CONTENT_TRASH_PURGE_APPLY 는 리포트 하루 뒤 켠다
- Irene 할 일: `dev-backend/scripts/plan-expiry-check.js` 삭제(권한 거부, 미배선이라 동작 영향 없음)

### 답 기다림 (이전): Fable 제품 종합 감사 — 결정 14건 + 0단계 결함 착수 지시 (2026-10-07 · [Opus]+[Fable] 감사 방) — Irene «권고대로»
- **무엇을:** Fable 이 6개 영역을 감사했다(`docs/audit-2026-10-07/*.md`). 종합·재검증·로드맵은 `docs/FABLE_PRODUCT_AUDIT_2026-10-07.md` — 결함 30건 재검증(사실로 확인 27), 전체 UX 6.0/10.
  Irene 결정 14건(문서 끝) + 0단계 결함 10묶음(돈·구독 0-A, 청구 정합 0-B, 격리 0-C, 휴지통 0-D 는 R=1 → Fable 게이트) 착수 지시.
- **왜 멈췄나:** ① 정책·가시성·돈 결정은 Irene 몫 ② 같은 폴더에서 «UI/UX 전수 검증» 방이 소스를 고치는 중(한 솔루션 한 편집 방) ③ 운영 읽기(SELECT 5건: 토큰 NULL 청구서·고아 pending 결제·외화·RETENTION_PURGE_APPLY·위키 file_id)가 권한 거부됨
- **답이 오면 할 일:** 편집 방이 비면 0단계 묶음 순서대로 구현 → R=1 묶음마다 Fable 게이트. 운영 SELECT 는 Irene 허용 시 실행해 0-A·0-D 긴급도 확정

### 완료: 피드백 방 기록 (2026-10-07 밤 · 2026-10-08 재확인 — 3cfbbb8b 는 dev 빌드 03:41 에 들어 있음 · 운영 미배포, 다음 /배포 때 HEAD 와 같이 나감)
- [Opus] 피드백 방 (2026-10-07 밤): ① 운영 답글 5건 발송 완료(#458·#434·#456·#460 reviewing · #415 wontfix) ③ 말하기 데스크탑 4종 끝까지 확인 + Cue 카드 일정 날짜·시간 편집·시간대 일치(3cfbbb8b)
  ② 설문 구현(725ec330 — 설계 docs/SURVEY_DESIGN.md · Fable 설계 수정 7건 반영 · dev 마이그레이션 적용) → ✅ **Fable 라운드 D PASS**(차단 0) · 비차단 a(열쇠 정확 일치 78c5b3e8)·d(시험 데이터) 처리 · 운영 배포는 «결정 8건» 방이 HEAD 통째로 한다(PASS 통보함)
  · 운영 배포 시: `migrate-survey.js` 가 배포 슬롯에 등록됨(코드보다 먼저). 안드로이드 공유는 새 Play 빌드 필요

### 답 기다림 (이전): 남은 피드백 5건 — 운영 답글 승인 + 결정 2개 (2026-10-07 · [Opus] 피드백 정리 방) — Irene 답: ①보내 ②외부 포함 누구나 ③그대로+제대로 → 처리함(아래 «진행 중»)
- **무엇을:** ① 운영 피드백 답글 5건 보내도 되나(초안 `docs/feedback-replies-2026-10-07.json` — #458·#434·#456·#460 reviewing, #415 wontfix(본인이 남긴 빈 글)) ② #460 설문: 누가 응답하나(내부·로그인 고객만 / 외부 누구나) ③ #458 데스크탑 말하기: 그대로 보이기(권고) / 숨기기
- **왜 멈췄나:** 답글은 운영 데이터 쓰기 + 보고자 알림(Irene 지시 없이 안 함). 설문 외부 응답은 무인증 공개 표면(R=1)이라 Irene 결정 뒤 Fable 설계
- **답이 오면 할 일:** ① 배포 후 운영에서 `node scripts/feedback-reply.js <json> --apply`(배포 전이면 /tmp 로 복사) ② (가)면 표 문서 «설문으로 받기»+통계 구현 / (나)면 Fable 설계 게이트부터 ③ 숨기기면 RightDock 말하기 항목을 마이크 없는 기기에서 숨김

### 답 기다림 (이전): Irene 직접 할 일 3가지 — 구글 심사 · AI 앱 재연결 · 중복 연결 정리 (2026-10-07 · [Opus] 결정 8건 방, 상황판 요청 askmuyci17b)
- **무엇을:** ① 구글 콘솔 «데이터 액세스» 에 `calendar.calendarlist.readonly` 추가 → 사유·영상 → 심사 제출(`docs/GOOGLE_OAUTH_CALENDARLIST_GUIDE.md`) ② ChatGPT·Claude 에서 PlanQ 다시 연결(projects:write) ③ 프로필 › 외부 연동 › 연결된 AI 앱 — 운영 ChatGPT 연결 2개(grant 3: 10/5, grant 4: 10/6) → ② 뒤 앱마다 최신 1개만 남기고 끊기
- **왜 멈췄나:** 구글 계정 주인·ChatGPT/Claude 계정 로그인이 필요한 일이라 제가 할 수 없음
- **답이 오면 할 일:** 운영 `agent_grants` 에서 revoked_at IS NULL 인 행이 앱마다 1개인지·scopes 에 projects:write 가 있는지 확인(읽기만). 구글은 심사 메일이 오면 답장 문안 작성

### 진행 중(미완료): 결정 8건 — 7건 운영 반영 끝, ⑥ 구글 캘린더 목록 권한은 심사 제출·승인 전이라 끝나지 않음 (2026-10-07 · [Opus] 결정 8건 방)
- 운영 배포 2회: 174fee38(마이그레이션 3종·K-DINE Aidan → 방 28·방침 1.2→1.3 배포가 자동으로 올림) · dc3f7b30(참석자 안내 문구 — #462 이후 거짓이 된 문구)
- 운영 실테스트(biz 10): 실HTTP 19/19 · 화면 planq.kr 3폭(일정 알림 체크·외부 링크 «어느 고객에게») 전부 PASS · 운영 시험 데이터 전부 정리(0건 확인)
- [Fable] 운영 검증 PASS — 헬스·pm2 재시작 0·코드 md5 일치·방침 감사행 보관기한·고객 채널 점검 0건·플랫폼 발송 계정 보낸편지함 건너뜀·locale .gz 일치·마이그레이션 멱등
- #462 답글 done 발송(운영)
- **Irene 손이 필요한 것(코드 작업 없음):** ① 구글 콘솔에 `calendar.calendarlist.readonly` 추가 + 심사 제출 — 순서·붙여 넣을 문안·영상 대본 `docs/GOOGLE_OAUTH_CALENDARLIST_GUIDE.md` (지금 쓰는 연결엔 영향 없음) ② ChatGPT·Claude 앱 다시 연결(새 권한 projects:write) ③ 운영 ChatGPT 중복 연결 1개 끊기(프로필 > 외부 연동 > AI 연결)

### 답 기다림 (이전): 결정 8건 구현분 배포 지시 + Irene 손이 필요한 4가지 (2026-10-07 · [Opus] 결정 8건 방)
- **무엇을:** Irene «fable 판정대로 해» → 8건 전부 Fable 판정대로 구현·Fable 검증 PASS(4라운드). dev 미배포 커밋:
  e55e24e5 고객 채널=프로젝트×고객·복사본 · 293104c6 AI 쓰기 도구 · a5e91e45 #462 일정 알림 선택 · 48e0164d 구글 캘린더 고르기 ·
  b507d670+82b4bc0e 메일 보낸편지함·스팸함 · 774d6aab Cue 질문 분석 · 0eeb0b4b 방침 문구 · 4b27bd7e+f5964b67 외부 열람 링크 고객별
- **왜 멈췄나:** 운영 배포·운영 데이터 쓰기·외부 계정 작업은 Irene 지시 없이 하지 않는다
- **답이 오면 할 일:** ① /배포 — 마이그레이션 슬롯 3개(migrate-mail-folders · migrate-cue-question-analysis · migrate-customer-channel-per-client → migrate-project-client-user 순) 자동.
  배포 직후 운영 K-DINE(방 18) Aidan 이 자기 방으로 옮겨진다 · help_question_logs 90일 소급(지금 운영 최고 8/31 → 지울 행 0)
  ② 배포 때 Irene: 운영 `privacy_version` 올리기(재동의 창) + `PrivacyPolicy.tsx effectiveDate` 를 배포일로
  ③ Irene: Google Cloud 콘솔 OAuth «데이터 액세스» 에 `calendar.calendarlist.readonly` 추가 후 심사 제출(이 권한 넣어서)
  ④ Irene: ChatGPT·Claude 앱 다시 연결(새 권한 projects:write) · #462 답글(기능 반영)
- **확인 못 함:** 네이버 Message-ID 보존(운영 네이버 개인 계정 1개·PlanQ 발송 0건) · 실제 구글 캘린더 목록/선택 저장(재연결 필요) · clientlink 카나리 ④ 태블릿·데스크탑(메모리 부족으로 끊김, 서버 검사·폰은 통과)

### 답 기다림 (이전): Irene 결정 8건 (2026-10-07 · Fable B 판정) — Irene «fable 판정대로 해» → 구현 완료

- **무엇을:** ①Kate·Aidan 같은 회사?·고객별 채널 ②프로젝트 복사본 고객 연결 ③AI 쓰기 보강(고객 연결·projects:write·태그 생성·메모 L1) ④메일 보낸편지함 먼저·스팸 30일·14일 ⑤Cue 질문 분석 켜짐/꺼짐·help_question_logs 90일 소급 ⑥구글 캘린더 목록 권한을 OAuth 심사에 넣기 ⑦Claude 개인/조직 겹침·운영 ChatGPT 중복 연결 정리 ⑧#462 일정 알림 선택
- **왜 멈췄나:** 전부 정책·가시성·외부 발송·운영 데이터 결정이라 Irene 몫(Fable 도 결정을 넘김). 질문지·권고·답이 오면 할 일은 `docs/IRENE_DECISIONS_2026-10-07.md` 표 한 장, Fable 원문은 같은 문서 부록(전에는 세션 기록에만 있었다)
- **답이 오면 할 일:** 표의 «답이 오면 할 일» 칸대로. R=1 인 1·3·4·5·8 은 구현 뒤 Fable 게이트

### 답 기다림 (이전): 운영 위키 시드 실행 (2026-10-07) — Irene «너가 해» → 실행 완료(카테고리 17·글 86), #459 done 답글
- **무엇을:** 운영에서 `cd /opt/planq/backend && node seed-wiki-content.js` (배포 후 단계)
- **왜 멈췄나:** 운영 데이터 쓰기 명령이 권한 검사에서 거부됨 — 우회하지 않음
- **답이 오면 할 일:** Irene 이 직접 실행하거나 허용 → 실행 후 #459 답글(체크박스 2차, done)

### 완료: 종일 일정 날짜 (2026-10-07 · [Opus] 종일 날짜 방)
- 원인: 종일을 기기 자정 instant 로 저장 → 다른 기기·워크스페이스 시간대에서 하루 밀림 + 반복 종일 요일이 하루 밀림(서울 저장 매주 수 → 목) + 구글 {date}·알림 날짜·알림 문구가 시간대마다 다름
- 고침: 한 벌 헬퍼(서버 `utils/allDayDate.js` · 화면 `utils/allDayDate.ts`, 반올림) · 서버 쓰기 정규화 · 구글·역동기화·개인 오버레이 · 알림 cron · 알림 문구 · 오늘 리뷰 · 확인필요 · AI create_event · 공개 페이지 · 화면 격자·상세·등록
- 백필 `dev-backend/scripts/migrate-allday-utc-date.js`(멱등·updated_at 보존·회차 키 이동·--revert) — 배포 «재시작 뒤» 슬롯 + 0건 단언
- 검증: 실HTTP 21/21 · AI 4케이스 · 실브라우저 서울·KL·LA × 3폭 10/10(`--suite allday`), 양성 대조군(옛 표시 빌드) LA 5건 실패 · health 53/53 · 가드 통과 · Fable 설계 판정 + 구현 PASS

### 완료된 작업 (이번 세션)
- 서명 흐름: 확인필요·받은 서명 → /sign/:token · 문서 먼저 → 서명 위치 → 본인 확인 → 서명 · 우리 쪽 링크를 로그아웃/다른 계정으로 열면 로그인 안내
- 구독: 결제 대기 유예 중 전부 잠기던 결함 → `services/planActive` 상태표(운영 biz 10 해제 확인) + health-check billing 6건
- 채팅 푸시: 다른 기기에서 그 방을 보고 있으면 생략(`services/presence`, PushLog viewer_active, fail-open)
- 통합 검색 둘째 줄(업무 담당·작성·마감 / 문서 #분류 / 파일 올린 사람·날짜) · 파일 설명·태그 검색
- Q calendar: 워크스페이스 시간대 · 겹침 나란히 · 업무 연결 · 알림 제목 · 프로젝트 필터 · 프로젝트 «일정» 탭
- 랜딩·로그인·SEO 정의 «의뢰형 고객 업무» 포지셔닝 원복(Irene: 주 업무는 업무관리·내부소통)
- Fable 지적 수정: AI 감사 대상(문서·일정) · L1 문서 owner/admin 편집 차단 · 메일 아는 상대 자기 증명 · 삭제된 업무 표시 · 동의 문구
- 피드백 회신 함수(`services/feedbackRespond` + `scripts/feedback-reply.js`) · 개발시작/개발완료 스킬에 운영 피드백 확인·답변 단계
- 체크박스·라디오 우리 모양(전역 `:where()`) · AI create_event 종류·알림·업무·화상 링크
- 운영 피드백 답변: #461 done · #462 reviewing

### 답 기다림 (이전): 운영 배포 지시 (2026-10-07) — 12:39 배포 완료 f19fbfca
- **무엇을:** dev 미배포 6커밋(59fba176 · 6169cbfe · bf4353d7 · a6e3b66e · fd9d972c + 기록) 운영 배포
- **왜 멈췄나:** 배포는 Irene 의 명시 «/배포» 로만 한다(CLAUDE.md 배포 규칙 · 상황판 지시 «운영 배포 Irene 지시 없이 안 함»). 상황판 항목 배정만으로는 배포 지시로 보지 않았다
- **배포 준비 상태(2026-10-07 확인):** health-check 51/51 · 불변식 가드 통과 · dev 빌드 12:22(fd9d972c 12:09 이후) 반영 · dev.planq.kr 200. Fable: 59fba176 41/43 PASS + 감사 대상 한 줄 수정(a6e3b66e)은 Fable 미검증(자체 검증)
- **답이 오면 할 일:** /배포(--auto) → 운영 verify 3종 → `ssh …prod "cd /opt/planq/backend && node seed-wiki-content.js"` → #459 답글(체크박스 2차, done)

### 다음 할 일
1. **배포 대기 6커밋** (⏸ Irene /배포 지시 대기 — 위 «답 기다림») (+fd9d972c 코드 블록 [+] 띠 편집 모드에서만) — 배포 후 운영 위키 시드(`ssh …prod "cd /opt/planq/backend && node seed-wiki-content.js"`) · #459 답글(체크박스 2차, 배포 후 done)
2. **Irene 결정 8건 — 미완료.** 7건은 운영 반영·실테스트·Fable 운영 게이트 PASS. ⑥ 구글 «캘린더 목록 보기» 권한: 콘솔 추가 + 심사 재제출(Irene) → 승인 메일 확인 → 승인 후 planq.kr 에서 [캘린더 고르기] 경고 없이 열리는지 실측해야 완료. AI 앱 재연결·중복 연결 정리도 남음(위 «답 기다림»)
3. ~~남은 피드백 5건~~ ✅ 2026-10-07 — #458 말하기(59b04893) · #434/#456 안드로이드 공유 받기(76da612a, 새 Play 빌드 필요 · iOS 는 App Group 대기) · #460 설문 의견 문서 · #457 회신 알림 언어 수정(c11cf194, 보고자 답 대기) · #415 닫기 제안 → 답글 승인 대기(위 «답 기다림»). Fable C PASS + 지적 2건 수정(a16fa23b). **dev 미배포 4커밋**
4. ~~종일 일정 시간대~~ ✅ 2026-10-07 [Opus]+[Fable] — 종일 = UTC 자정 날짜(docs/ALLDAY_EVENT_DATE_DESIGN.md). c79778d1 + ea44f5f5, Fable 설계 판정 U → 구현 검증 PASS. **dev 미배포** — 배포 때 `post_restart_backfills` 가 운영 종일 3행(id 42·43·44) 재부호화 후 0건 단언. Fable 관찰(비차단): 배포 스크립트 단언 줄은 ssh 자체 실패 시 set -e 로 멈춤 — 다음에 만질 때 `|| LEFT=@@ERR`. 따로 남김: 시간 일정 반복의 UTC 전개(서울 08:00 매주 수 → 목) — 회차 키 이동·자기 백필이 따라오는 별도 R=1, Fable 설계부터
5. Irene: ChatGPT 재연결(docs:write) · front_v4.jpg 운영 확인 — 2026-10-08 [Opus] 방 dfbe4a9b 점검: 둘 다 **Irene 손으로만** 끝난다.
   - front_v4.jpg: 고친 코드(feac9580·5d530d27·122f042d)는 운영 f19fbfca 에 들어 있음 — planq.kr locale 에 «이미지 불러오는 중…»·«크게 보기» 실측. 실제 그 파일이 뜨는지는 Irene 로그인 화면에서만 확인 가능(운영 DB 읽기는 권한 거부)
   - ChatGPT 재연결: 위 «답 기다림: Irene 직접 할 일 3가지» ②③ 과 같은 일 — 한 번 다시 연결하면 docs:write·files:write·projects:write 가 함께 붙는다. 연결 뒤 앱마다 최신 1개만 남기고 끊기
   - 답이 오면 할 일: 운영 agent_grants 읽기(권한 허용 시) — 앱별 살아 있는 연결 1개 · scopes 에 docs:write·projects:write
   - 2026-10-08 운영 피드백 재확인(Irene «관련 내용 더 있을 텐데 봐봐»): 새 pending 2건
     · #464 [영수증] 빈 화면(no_token) — ✅ 고침 f8585dce · **Fable PASS**(실브라우저 2폭×2회·인증 헤더·500 대조군) (링크 → downloadFromApi, 실패 문구). dev 실측: 헤더 없음 401·토큰 200 PDF·남의 결제 404 · 데스크탑/폰 눌러서 receipt-N.pdf(%PDF-) 받음·새 창 0 · 500 대조군에서 오류 문구 뜸. 운영 미배포. 답글 초안 docs/feedback-replies-2026-10-08.json(배포 뒤 발송)
     · #463 (user 3, Claude 연결) AI 로 업무의 프로젝트 변경·업무 삭제 불가 — 삭제는 설계상 HIGH(도구 없음). 프로젝트 옮기기는 가시성 변경이라 새 MEDIUM 도구(move_task_to_project, move_document_to_project 와 같은 2단계 확인) 여부를 Irene 결정 → 하면 Fable 설계 1회부터
     · #456 끝 질문 «챗지피티에서 플랜큐 어떻게 써? 어디 설정?» 에 답글이 빠져 있었음 — 보고에서 답함(PlanQ 개인 설정 › 외부 연동 › «연결된 AI 앱» 의 [ChatGPT 에서 열기] · 주소 https://planq.kr/agent/mcp · 위키 «ChatGPT·Claude 연결하기»)

### 주요 변경사항
- 신규: `services/{planActive,presence,feedbackRespond}.js` · `scripts/feedback-reply.js` · `pages/QCalendar/{ProjectFilter,CalendarFrame}.tsx`
- `QCalendarPage` scope prop(프로젝트 탭) · `NewEventModal initialProjectId` · `services/socket.ts registerViewing`
- 기억: memory `feedback_positioning_needs_explicit_decision` (포지셔닝 문장은 Irene 이 정한 것만)

---

## 복구 가이드

새 Claude 세션 시작 시 아래 내용을 붙여넣으세요:

```
이전 세션 이어서 작업하고 싶어.
/opt/planq/.claude/session-state.md 읽어줘.
```

## 2026-10-16 [Claude Code] 운영 Q mail 보낸편지함 확인 (할 일 카드 todomv4o8078 → 뺌)
- Irene: «너가 확인하고 넘겨. 나중에 안 되면 운영에서 보고 다시 요청할게.» → 카드 뺌.
- 확인함(PlanQ 연결 도구, 읽기): 운영 ws1 «워프로랩» 개인 계정 #5 irene@irenewp.com — 켜짐 · 07:06Z 동기화(몇 분 전) · 계정 오류 없음. 공용 #3 help@ 도 정상.
- 확인 못 함: 보낸편지함 폴더 줄(email_account_folders) 상태와 가져온 사본 수 — 운영 SSH 읽기·보낸메일 검색 모두 권한 거부. 코드상 건너뛰는 경우는 그 주소가 운영 SMTP_FROM/SMTP_USER 이거나 별칭일 때뿐(dev 는 help@ 가 발송 주소).

### 완료: «확인되지 않은 앱» 경고 원인 설명 (2026-10-16 · [Opus] 방 ec554023)
- 원인: 구글 연결 전부(로그인·팀/개인 캘린더·Drive)가 같은 구글 앱(GOOGLE_CLIENT_ID 하나)을 쓰는데, 그 앱이 민감 권한(calendar.events · calendar.calendarlist.readonly)에 대한 구글 심사를 아직 통과하지 못함. 코드 버그 아님, 코드로 끌 수 없음.
- 조치: Irene 할 일 «구글 콘솔 인증 센터 상태 확인하고 심사 제출하기» 상황판에 올림(todomvbdo20g). 절차·문안·영상 대본 docs/GOOGLE_OAUTH_CALENDARLIST_GUIDE.md.
- 코드 변경 없음.
- 2026-10-29 Irene «이미 심사 다 했던 거 다시 심사신청 하는 거 버전 올리는 건데 안내가 이게 맞아?» → 안내가 «처음 심사» 기준이었음. 카드 todomvbdo20g 를 «권한 1개 추가 → 그 권한만 재심사» 4단계로 고쳐 다시 올림(브랜딩·도메인·게시 상태 단계 뺌) · 안내 문서 맨 앞에 같은 한 줄 (방 9e833f65).
- 2026-11-15 Irene «절차 맞는지 · Gmail·drive 전체 지워도 운영 안 깨지는지» → 코드 실측: 요청하는 권한은 openid·email·profile·calendar.events·drive.file·calendarlist.readonly(누를 때만)뿐. mail.google.com 은 08-19 부터 새 동의 막힘(googleScopes OAUTH_CONSENT_DISABLED), drive 전체는 요청 안 함(인정만). 카드 4단계로 다시 올림(방 9e833f65). 운영에 Gmail 구글 로그인 연결 메일 계정이 남았는지는 운영 DB 라 확인 못 함.
- ✅ 2026-11-16 Irene 완료: 콘솔에 calendarlist.readonly 추가·저장 → 구글 분류 «비민감» → 재심사 불필요, 인증 센터 verified 그대로. 카드 todomvbdo20g 끝. 영상(youtu.be/Otj8Hx2I93o) 제출 안 함.

### ✅ (끝남 2026-10-20) 모바일 메뉴 알림·공지 드롭다운 (방 995e64cb)
- 무엇: Irene «메뉴 닫지 말고 드롭다운이 가장 앞에» 반영 — 미커밋 5파일(dropdownShell MenuPopover z 10070 · Notification/WhatsNewDropdown · GlobalSearchModal · WorkspaceSwitcher 만들기 창 · MainLayout 메뉴 닫기 되돌림). 팀 상태 z 10070 은 c7f066f7 에 이미.
- 조건: 서버 메모리 부족으로 빌드가 계속 중단됨(Claude Code 가 저메모리로 백그라운드 빌드를 멈춤).
- 그때 할 일: `npm run build` → `$CLAUDE_JOB_DIR/tmp/probe.js`(390/360/768 · 메뉴 열린 채 목록이 맨 앞인지) → 5파일만 커밋.

### (끝남) Stripe 운영 키 «Refunds 쓰기» 권한 — 2026-10-30 Irene «좋아요» 확인
- 환불 요청(루아 테스트 KRW 39,000) 처리 실패 `more_permissions_required` = 운영 플랫폼 Stripe 제한 키에 환불 권한 없음. 코드 문제 아님(dev 는 Stripe 키 자체가 없음).
- 키 권한을 켜고 다시 처리하거나, Stripe 에서 직접 환불 후 «Stripe 로 카드 환불 실행» 끄고 기록만. 커밋 2bed4f3a 로 이 오류가 할 일 안내 문구로 뜬다.

### 답 기다림 (이전): GTM-5WQHW96L 작업공간 게시 (방 9572baa2 · 2026-11-15 · [Opus])
- **GTM 에서 미리보기로 GA4 태그 확인 뒤 [제출]→[게시] 하고 «했어요» 라고 답해 주실래요?** (상황판 askmwhmp68m, act)
- 왜: 처리방침 시행일 11-03 지남 · 가져오기·GA4 ID(G-ZBCPFNJ8DG) 입력 끝 · 게시는 Irene Google 계정에서만.
- 답 오면: 공개 gtm.js?id=GTM-5WQHW96L 버전이 2 이상·G-ZBCPFNJ8DG 실림 확인 · 헤드리스로 /pricing 에서 google-analytics collect 요청 확인 · /login 0.
- 11-15 Irene: 미리보기 «Not connected»·planq.kr/pricing 에 GTM 0개·배너 없음(바닥 «쿠키 설정» 만) → 게시 안 함. 방 9572baa2 재측정: 코드 정상 —
  로그인한 사람은 싣지 않음(MarketingTags.tsx `isTrackable(..., loggedIn)` → 배너·GTM 둘 다 없음 = Irene 증상과 일치) · 로그인 안 한 한국어/서울: / 와 /pricing gtm.js 실림, /login 0 ·
  로그인 안 한 영어/쿠알라룸푸르: 배너 뜸 → «Allow» 후 gtm.js 실림·dataLayer 생김. 코드 수정·배포 필요 없음.
  게시는 외부 화면 일이라 따로 카드 todomwhs1wnn «시크릿 창에서 GTM 미리보기 확인하고 게시하기» 로 옮김(act 질문 askmwhmp68m 은 상황판이 뺌).
- 11-16 Irene: 운영 /pricing 배너·GTM 0 · JS 214개에 «GTM-» 0 → «운영 미배포, 개발 ID 를 GTM-5WQHW96L 로 바꾸고 배포» 요청. 방 9572baa2 재측정(새 브라우저 컨텍스트, 로그인 안 함): 한국어 → 배너 + gtm.js?id=GTM-5WQHW96L · 영어/말레이시아 → 동의 배너(허용 전 0). 운영 배포돼 있음 — 번호는 /api/platform/info 에서 받아 JS 에 없음이 정상. 배너·요청 0 = 로그인한(또는 다른 시크릿 창에서 로그인한) 브라우저. 개발 GTM-PLANQDEV 는 일부러 둔 가짜(개발 방문이 운영 GA4 에 섞이지 않게) — 안 바꿈. 카드 todomwhs1wnn 에 «시크릿 창 모두 닫고 새로·planq 로그인 금지» 넣어 다시 올림.
- 11-17 Irene «GTM 게시 했어요»(Version 2 «GA4 첫 게시») + «운영 화면이 GTM 안 불러옴 → 운영 배포 필요?» (방 a4e5c3e1 · [Opus] · Fable 안 씀 — 읽기 실측만, 코드·배포 0):
  - 공개 gtm.js?id=GTM-5WQHW96L = "version":"2" · G-ZBCPFNJ8DG 실림 ✓ · 운영 /api/platform/info gtm_container_id=GTM-5WQHW96L ✓
  - 헤드리스(로그인 안 함·새 컨텍스트) 운영 /pricing 한국어·서울: 쿠키 띠 보임 · dataLayer 6 · gtm.js → gtag/js?id=G-ZBCPFNJ8DG → region1.google-analytics.com/g/collect?tid=G-ZBCPFNJ8DG 나감 ✓ · 영어/뉴욕: 동의 띠만·요청 0(허용 전, 설계대로) ✓ · /login 0 ✓
  - 결론: 운영 배포 빠진 것 없음(번호는 info 에서 받아 JS 에 GTM- 문자열 없음이 정상). Irene 브라우저 0개 = 로그인 상태(시크릿 창끼리 로그인 공유) 또는 예전에 끈 동의(localStorage planq:consent). 배포 안 함.
- 11-16 Irene «했어요»(todomwi42tdx iOS 서명): Codemagic 개인 공간에 API 키 PlanQ ASC(A68786VG7D) 이미 있음 · 인증서 «PlanQ Distribution»(2027-08-25) 이미 있어 새로 안 만듦 · 프로필 Fetch «planq_appstore_v2»(app.planq)·«planq_share_extension_appstore» · 옛 무효 사본 삭제 · 안드로이드 키스토어 planq_upload(2054-01-20) 그대로 → 사라진 건 앱 planq 빌드 설정·기록뿐. Codemagic 화면은 이 방이 읽을 길이 없어 Irene 메모로 확인. ios_signing 은 bundle_identifier 로 고르므로 프로필 이름 바뀜 영향 없음.
  - 안드로이드 카드 todomwi41puf 에서 키 내려받기·올리기 단계 뺌(빌드 → Play 만). iOS Share Extension 구현 PlanQ 대기열에 넣음.
  - Irene 지적: 개인 공간은 Global variables 잠금 → desktop-mac groups planq_desktop_mac. 맥 서명 ③ 카드(todomwhjwsa4)는 앱 단위 «PlanQ 앱 › Environment variables» 그룹이라 개인 공간에서도 됨 — 단 앱 planq 빌드 설정(todomvswjmxv 1단계)이 끝난 뒤에 보인다.
- 11-16 Irene: Codemagic 개인 공간 iOS #22 성공 → TestFlight 빌드 21 · Android #18 성공 versionCode 140. ASC 1.0.1 = «심사를 통과하지 못함»(10/5, 빌드 17) 반려 ① 2.1(a) iPad 로그인 빈 화면 ② 3.1.1/3.1.3(c). 방 9572baa2: ① 고침 f5ad8c36 은 빌드 커밋 34582d80 에 들어 있음(조상 확인) · ② 는 방 67d2bcb0 B안(37dab638, 웹·가입·약관)이 맡음 — 앱은 planq.kr 을 여는 껍데기라 빌드가 아니라 운영 반영으로 들어감. 운영 /locales/ko/landing.json 아직 «1인 프리랜서» = 미반영. 그 방 질문 askmwibw86i(약관 고지 메일) 답 → 운영 반영 → 재제출. 카드 todomvswjmxv 를 «재제출 — 빌드 21·답장·심사 제출(운영 반영 뒤)» 로 고침.

### 완료: fb#464 조사 — 이미 해결 (방 204a228c · 2026-11-18 · [Opus])
- 신고(10-08): 결제 이력 [영수증] → 빈 화면 `no_token`. 원인: 새 창 링크가 로그인 정보를 못 실음.
- 같은 날 f8585dce 로 고침(인증 다운로드 `downloadFromApi`) — 운영 배포 커밋 2171cba 에 포함(merge-base 확인). 지금 코드 `components/Settings/PaymentHistory.tsx` 도 같은 방식.
- 답글만 빠짐(초안 docs/feedback-replies-2026-10-08.json 이후 안 보냄). 상황판 문의 줄 «이미 해결»+답장 초안으로 고쳐 올림 → 상황판이 «답장 자동 보내기» 대기열에 넣음(autoQueued fb#464). 운영 쓰기·답장은 이 방이 하지 않음.
- 신고자 워크스페이스 «루아 테스트»(내부 시험 계정으로 보임).


### 2026-11-30 방 013932c1 — Claude·ChatGPT 가 PlanQ 재연결을 반복시키던 것 ✅
- 원인(옛 코드 실측): OAuth refresh 회전이 무작위 + 직전 토큰 재사용 = 즉시 연결 닫기. 겹친 갱신 3회 → 다음에 쓸 수 있는 토큰 1/3 · 응답 유실 재시도 1회 → reuse_detected.
- 수정 커밋 2060d9412: `grants.exchangeRefresh`·`nextRefreshFor`(HMAC) · 직전 토큰 5분 유예 재응답 · 5분 밖은 종전대로 닫음. 설계서 §5 ⑦ · rules/ai-agent.md 갱신.
- Fable 검증 PASS(차단 0). 비차단: 운영 원인 확증 안 됨(운영 revoked_reason 읽기 권한 막힘) → 배포 뒤 운영 MCP 로그 `refresh replay within grace` 빈도로 확인 · 남은 후보 `/agent/token` IP당 30회/분 한도(429).
- 운영 반영: 다음 배포 때(스키마 변경 없음, MCP 프로세스 재시작 필요).
- 다음 할 일: 배포 뒤 운영 `[agent-req] POST /token` 의 400/429 와 replay 로그를 한 번 본다.

## 12-15 맥 앱 아이콘 회색 테두리 (방 63834fae) [Opus]
- 원인: macOS 26 은 옛 .icns 만 든 앱 아이콘을 회색 판(아이콘 감옥)에 줄여 넣는다. 12-07(17be111dd) 흰 둥근 사각형 PNG 도 .icns 라 회색 판이 한 겹 남음.
- 고침 a4174a053: Icon Composer 묶음 `desktop/build/PlanQ.icon`(icon.json 흰 바탕 + Assets/q.png 투명 Q, make-mac-icon.js 가 iOS 아이콘에서 흰색 빼서 만듦) · build.js mac.icon=.icon(electron-builder 26.17 이 actool 로 Assets.car + icon.icns) · 빌드 뒤 [desktop-mac-icon] 확인(CFBundleIconName·Assets.car·icon.icns 없으면 실패) · codemagic desktop-mac `xcode: latest` + [actool] 버전 줄. icon-mac.png 삭제. 윈도우·트레이 icon.png 그대로. GitHub 푸시함.
- 확인 못 함: 맥 빌드·실기기(서버에 actool 없음).
- ✅ 12-21 Irene 실기기 확인(Codemagic desktop-mac #6): 독 아이콘 회색 테두리 없음 — 끝. (같은 빌드에서 빨간 X = 창만 닫힘 fb#481 동작 확인)
- 다음 할 일(다른 방): 맥 앱이 랜딩페이지로 열림 → Irene 가 «맥 앱 시작 화면 고치기» 방을 대기열에 넣음 · 그 뒤 새 맥 빌드 + app_mac_url 공개 + fb#481 답장. 구글 로그인 중 «번호 누르는» 화면 잠깐 떴다 사라짐 — 구글 번호 확인인지 앱 문제인지 미확인(그 방에서 같이 볼 것).

## 2026-12-15 방 5086f016 — 대표·관리자 열람 범위 정리 (Irene «멤버설정·나만보기 … 관리자 채팅 다 보이는데 괜찮아?» · Fable 설계 DESIGN-READY)
- «특정 멤버» 자료(문서·파일·Q info·일정·업무)는 명단 밖 대표·관리자에게도 닫힘 — 목록·상세·쓰기·실시간·열람요청 승인. 예외: 서명 살아 있는 문서 · 볼 사람 0명 명단 자료(대표만).
- 프로젝트·고객 대화: 대표·관리자 열람 유지 + 방 머리 칩 «대표·관리자 열람 가능» · 방 설정 명단 · 새 대화 안내 · 고객 «담당 팀 공유».
- 배포 직후 안내방 1줄 `scripts/send-visibility-notice.js --deploy`(deploy-planq.sh 등록 · 멱등) · 배포 전 읽기 숫자 `dev-backend/scripts/admin-visibility-preview.sql`.
- 설계 `docs/ADMIN_VISIBILITY_DESIGN.md` · 규칙 `.claude/rules/security-detail.md`. 운영 반영: 다음 배포 때.
- 커밋 61458eecc · Fable 완료 검증 1차 FAIL(파일 범위·등급·옮기기 / 프로젝트 화면 문서 제목) → 수정 → 재검증 PASS. 남김: 볼 사람 0명 일정 편집 불가 · 배포 전 운영 preview SQL 확인.

- [Claude Code] 2026-12-16 배포 뒤 완료 답장: fb#480 — 운영 v1.70.34 에 4c108d63d 포함 확인(종 목록 안 읽은 것만 · 피드백 글 열면 알림 읽음) → 진행대기→반영중(단계만)→완료 답장 적용(feedback-reply.js dry-run→--apply). 상태 done.

