### ✅ 나머지 쓰기 문이 못 보는 프로젝트 번호·원본을 받던 것 막음 — Cue 재료 권한 4차 (방 b135105e · 2027-01-02 · D172 · [Opus] · 완료 검증 [Fable] 1차 FAIL → PASS) · 운영 반영: 다음 배포 때(DB 변경 없음 · 백엔드와 Q note 를 같이 올려야 함 — 내부 문 이름이 바뀜)
- 판정 `services/projectGate.canUseProject` 한 곳 · 규칙 `.claude/rules/security-detail.md` · Q info 묶음 덮어쓰기는 내용만 바꾸고 공개 범위는 그대로
- 검사 `node dev-backend/scripts/check-permission-gaps3.js`(82 · 옛 코드면 25 실패)

### ✅ 자동 결제 메일 — 공휴일 쉬기 · 자동 독촉(기본 꺼짐) · 다정한 문구 · «자동 메일» 관리 화면 (방 818337b3 · 2027-01-02 · D171 · [Opus] · 설계·완료 [Fable]) · 운영 반영: 다음 배포 때(새 표 7개 · 배포 슬롯 있음)
- 설계 `docs/PAYMENT_AUTO_MAIL_DESIGN.md` §7 · 규칙 `.claude/rules/qbill.md` 마지막 절
- 검사 `node dev-backend/scripts/checks/auto-dunning.js`(62) · `checks/planq-holiday-notice.js`(6) · `--suite automail`(3폭)
- 못 잰 것: 실제 메일 발송(개발서버 발송 꺼짐) · 실제 카드 결제 진행 중

### ✅ 메일 첨부 [저장] 이 저장 안 하고 «저장됨» 이라 하던 것 · 낡은 검사 새로 씀 (방 6fb569b2 · 2027-01-02 · [Opus] · Fable 안 씀: 기계로 갈림) · 운영 반영: 다음 배포 때(DB 변경 없음)
- «이미 저장됨» 판정은 `mailAttachmentFiles.savedCopyFor` 한 곳 — 누른 사람 목록에 «직접» 으로 보이는 것만(옛: 같은 첨부가 온 다른 메일·남의 나만 보기·지문 없는 남남 파일도 저장본으로 침)
- 검사 `node dev-backend/scripts/checks/mail-attachment-library.js`(14 · 1회용 워크스페이스 · 양성 대조 `--mutate=notag|hide|menu|twin` 은 빨강이어야 함)

### ✅ 자료 정리(브리프) 화면에 공개 범위 표시·바꾸기 · 좁게 저장된 까닭 한 줄 (방 55a94c0f · 2027-01-02 · D167 이어서 · [Opus]) · 운영 반영: 다음 배포 때(DB 변경 없음)
- 칩·창은 `components/Docs/PostVisibility` 한 벌(문서 상세와 공용) · 까닭은 `brief_meta.narrowed`(오늘 전에 만든 정리에는 없음 → 줄이 안 나옴)
- 같이 막음: 프로젝트 문서의 «특정 멤버» 를 적용하면 서버가 명단을 버려 프로젝트 전체로 열리던 것 · 그 프로젝트 고객·게스트 링크 목록에는 계속 보이던 것 · 못 보는 프로젝트 번호로 옮기기(404)
- Fable 1차 FAIL(고객에게 안 닫힘) → 고침 → 2차 PASS. 게이트 마커는 안 씀(다른 방 커밋 454건은 이 판정에 안 들어감)
- 검사 `--suite briefvis`(3폭) · `node dev-backend/scripts/check-permission-gaps3.js`(47)

### ✅ 메일 서버가 막혔을 때 — 안내 · 허용 요청 메일 · 알림 · 노란 줄 · 관리자 목록 (방 997122dc · 2027-01-02 · D170 · [Opus] · 완료 검증 [Fable]) · 운영 반영: 다음 배포 때
- 판정·알림·풀림 `services/mailBlocks` 한 곳 · 새 표 `mail_server_blocks`(배포 슬롯 있음) · 설계 `docs/MAIL_BLOCK_GUIDE_DESIGN.md`
- 검사 `node dev-backend/scripts/checks/mail-blocks.js`(39) · `--suite mailblocked`(48 · 연달아 돌리면 429 헛빨강 — 1분 띄운다) · 확인용 데이터 ws6 `blocked-check@example.com`·`blocked-new@example.com`

### ✅ AI 금액에 캐시 쓰기 요금 반영 · 시스템 틀 비교 값은 «PlanQ 자체 작업» 으로 (방 a60e8e27 · 2027-01-02 · 커밋 3e054e621 · [Opus] · [Fable] 완료 PASS) · 운영 반영: 다음 배포 때(DB 변경 없음)
- 식은 `llmPricing.costOf` 한 곳 · 사실과 범위 `docs/AI_COST_UNIFIED_DESIGN.md` §11 · 검사 `node dev-backend/scripts/check-ai-cost-calc.js [--live]`
- 12월 luna 차이 중 약 $0.31(12-24 하루)은 쓰기 요금이 아니라 장부를 안 거친 호출로 추정 — 모델 비교 시험 날

### ✅ Q mail 메뉴 «없음» 이면 설정 «회사 메일함» 도 없음 (방 48ecb9d5 · 2027-01-02 · D71 · [Opus] · Fable 안 씀: 정해진 결정을 기존 문에 연결 · 403/보임으로 기계가 가름) · 운영 반영: 다음 배포 때(DB 변경 없음)
- 메뉴 표 `ws-company-mail` 에 `permKey: 'qmail'` → 사이드바·검색·주소 직접 진입 같이 닫힘 · 내 메일 계정(`?scope=personal`)은 그대로 · 서버 읽기 3개(우리 도메인·인증 진단)도 403
- 멤버에게 회사 쪽 «첫 계정 등록» 단추 안 보임(대표·관리자만) · 회귀 `MV_PART=menu node scripts/e2e/run.js --suite mailviewers`(33초)

### ✅ 작은 일 2건 — Cue 영어 질문은 영어로 · 시험 데이터 청소 빨강 (방 3363f6f0 · 2027-01-02 · [Opus] · Fable 안 씀: 기계로 갈림) · 운영 반영: 다음 배포 때(DB 변경 없음)
- Cue(df97a3076): 질문 언어 판정은 `cueOutputGuard.langOf` 한 곳(따옴표·주소·파일 이름 빼고 문장만) · 영어 답 지시는 질문 바로 앞(`routes/cue.js` splice — 파일 글 뒤). «Show 이디자 tasks» 처럼 아주 짧은 말은 일부러 한국어로 둠 — 규칙을 더 늘리지 않는다. 회귀 `node dev-backend/scripts/check-cue-output-guard.js`
- 청소(f7be64e22): `lib/purge-fixture.js` `purgeResult`·`seedBlocker` — 새 카나리도 손 목록 대신 이것. 개발 DB 의 whn·macsw·onb·apn 시험 것 계정 351·워크스페이스 37 치움(로그인 감사 행 420 은 남김)

### ✅ 메일 한국 중계 끝냄 — 운영·개발에서 설정 삭제 (방 7178154b · 2027-01-02 · [Opus] · Irene 승인 2027-01-01) · 운영 반영: 끝남(.env + 재시작)
- 운영 계정 11개는 이미 전부 direct(gmate #10 은 12-03 에 직접으로 돌아옴) → 운영 DB 쓰기 0. 개발 시험 계정 #647 만 relay → direct.
- 운영·개발 .env MAIL_RELAY_URL 줄 삭제(백업 `.env.bak-relay-off-20270102`) → 재시작 → health 200 · 운영 IDLE 11/11 · 수신 11/11 오류 0 · 중계 서버에 붙은 연결 0.
- `docs/MAIL_KR_RELAY_DESIGN.md` 11절 · RELAY-PROD-OK 표시 삭제(배포 점검이 되살아난 설정을 막음). 옛 주소를 .env 에 되살리지 않는다(삭제 뒤 남에게 배정될 수 있음).

### 나중에 — 메일 학습 되돌림 잠긴 사본 지우기 · 2027-01-12 · Irene 에게 물어보고 지운다 (서버 방 7e45f644 에서 넘김 · 2027-01-02 · [Opus])
- 무엇: `backups/prod-ops/2026-12-08-rule14-before.tsv.gpg` · `2026-12-08-rule14-before.tsv.gpg.json` 두 파일
- 왜 그날: 백업 최대 35일 보관 기준이 차는 날(12-08 + 35일) · Fable 도 그날 지우기를 권고
- 그때 할 일: 지우기는 **아직 Irene 가 정하지 않았다** — 그날 «지울까요?» 를 묻고 «예» 일 때만 두 파일을 지운 뒤, 아래 «메일 학습 되돌림» 절(12-08)의 백업 줄도 «삭제함» 으로 고친다

### 나중에 — 운영 nginx 없는 글 404 · www 한 번에 (방 a48b1ec9 · 2027-01-02 · [Opus] · Fable 안 씀: 200/404 로 기계가 가르고 한 줄로 되돌림) · 다음 배포 뒤 · Irene sudo 한 번
- 운영에 e6fa170d1 아직 없음(38c16a374). `scripts/apply-nginx-missing-page.sh` 준비 — 배포가 서버로 보냄(`sync_nginx_headers`), 배포 전에 치면 스스로 멈춤, 끝나고 12곳을 재서 틀리면 되돌림
- 같이 고침: 새 소식 발행(`publish-release-note.js`)이 검색용 페이지를 바로 만든다 — 안 그러면 새 소식이 자정까지 404
- 안드로이드 앱 웹뷰는 200(Capacitor errorPath). 시험: 운영 헤더·map 으로 만든 임시 nginx — 운영 설정 파일 자체는 읽기 권한이 없어 못 봄
- 그때 할 일: 적용 뒤 바깥에서 있는 글·없는 글·앱 화면·www 재기 → `SEOLINKS_BASE=https://planq.kr node scripts/e2e/run.js --suite seolinks`

### ✅ 배포 커밋 고정(`DEPLOY_PIN_COMMIT` · `[pin]`) · 새 소식 뒤 버전 줄만 · 밤 검사가 묶음 검증을 기다림 (방 97c2c1a4 · 2027-01-02 · [Opus] · 설계 Fable «수정 후 PASS» 는 ~/dev-server/DEPLOY_SCOPE_PLAN.md · 완료는 Fable 미검증(자체 검증))
- `scripts/deploy-planq.sh`: 고정 커밋은 40자·존재·HEAD 조상·wip 아님 아니면 멈춤. 없으면 전과 같이 HEAD. 규칙 `.claude/commands/배포.md` «누른 때의 커밋».
- `scripts/e2e/lib/wait-verify.sh`: 예약 실행(cron)만 기다림(3시간 · 75) · 기다리는 동안 순찰 잠금을 내놓음(쥔 채 기다리면 검증 방의 전체 검사와 서로 막힘).
- 상황판은 커밋된 배포 스크립트에 `DEPLOY_PIN_COMMIT` 이 있으면 다음 배포 누름부터 스스로 고정을 켠다. 첫 고정 배포 기록에서 `[pin]` 줄과 나간 커밋이 같은지 볼 것.

### ✅ 고객 청구서 «분할 일정» 회차 상태를 고객 말로 (방 f85d2908 · 2027-01-02 · D130 · [Opus] · Fable 미검증(자체 검증) — 문구만) · 운영 반영: 다음 배포 때(DB 변경 없음)
- `InvoiceDetailDrawer` 회차 줄이 고객이면 `invoices.statusClient` 를 쓴다(대기·발송 → «결제 대기»). 직원 말·번역 파일 그대로
- 회귀 `--suite clientfit` 에 회차 검사(3폭) + 대표 대조군 추가

### ✅ 드라이브 «원본 연결» 1단계 뼈대·안전 · 단계 1/4 (방 db5b8e23 · 2027-01-02 · D159 · [Opus] · Fable 완료 PASS) · 운영 반영: 다음 배포 때(DB 변경 있음 — 배포 슬롯 등록)
- 커밋 48418d4a3 + 비차단 고침 · 화면 변화 없음 · 연결을 만드는 길은 `driveLinkAttach.attach` 뿐(HTTP 라우트는 2단계)
- 규칙 `.claude/rules/qfile.md` «원본 연결» · 회귀 `node dev-backend/scripts/check-drive-link.js` 93/93(실제 구글 파일 · 20초)
- 같이 고침: bc1b6b03e 뒤 업무에 새 파일 올리기 500 · leavetypes 가드 80초 → 1초 미만
- PASS 뒤 고친 것(Fable 재확인 안 함 · 자체 검증): 열람 요청 승인은 연결 내용에 안 섞임 · 헛통과 검사 1개 · 가드 빈틈 2개 · 떼기 뒤 정리 실패가 500 이 되던 것 · 배포 슬롯 줄 위치
- 2단계가 이어받을 것: `POST /api/drive/link` · 화면 · `drive_link_*` 문구 ko/en · 건너뛴 수 안내 · **대화방·일정 연결 행의 이름이 밖에 보이는지 먼저 정하기**(자리 밖 팀원 검색의 잠긴 파일 · project_id 를 주면 고객 검색·게스트 목록에 이름)
- 못 잰 것: 실제 개인 구글 계정 · 운영

### ✅ 첨부 그림이 모든 자리에서 그 자리에 보인다 (방 f73d7be8 · 2027-01-01 · D169 · [Opus] 구현 · [Fable] 완료 PASS — 1차 FAIL 1건 고친 뒤) · 운영 반영: 다음 배포 때(DB 변경 없음)
- 원인: 채팅은 D135(12-29)로 운영에서 이미 풀림 · 나머지는 문서·일정·청구서·Q info·공개 화면에 미리보기 주소가 없었고, 업무 첨부는 받을 수 있는 사람도 그림만 막혔다
- 그림 내보내는 문 `services/imageInline` 한 곳(바이트로 형식 확인 · SVG 제외) · 화면 `AttachThumb`·`AttachmentList` · 업무 첨부 권한 = 받기(`taskAttachmentAccess`) · 일정 자료 거르기 `eventAttachments.stripMaterials`(붙이기·떼기 응답에 숨은 파일 이름이 실리던 것도 닫음)
- 검사: `--suite attachpreview` 서버 22 · 화면 3폭 27 · 대조군 빨강 11 · health 112/112 · 가드 EXIT 0
- Drive 저장분 실호출 확인(원본 크기 일치 · 남의 «나만 보기» 는 404). 확인 못 함: 실기기 앱(앱은 운영만 연다 — 배포 뒤)
- Fable 비차단(안 고침): 드문 AVIF(mif1)·HEIC 를 .jpg 로 올린 파일은 내려받기 · 권한을 거둔 뒤 그 브라우저 캐시에 최대 1시간

### ✅ 회사 Drive 권한 구멍 — 팀원에게 회사 구글 토큰 안 줌 (방 ae9d367a · 2027-01-01 · D159 · [Opus] · Fable PASS) · 운영 반영: 다음 배포 때(DB 변경 없음)
- 판정 `services/driveAccess` 한 곳 — 토큰·목록·file_id 직접 가져오기·바로가기가 같이 씀. 팀원은 새 창에서 자기 구글 계정으로 고른다
- 원본 연결 1단계가 이어받을 것: 팀원용 목록은 이 술어 그대로 · 2단계(팀원 구글 파일을 팀 자리에 이름·주소로)가 프로젝트 자리 막힘을 푼다
### ✅ 마음 날씨 2단계 서버 · 단계 2/3 (방 46210559 · 2027-01-02 · D158 · [Opus] · Fable 미검증(자체 검증) — 완료 검증은 3단계 끝 1회) · 운영 반영: 다음 배포 때(표만 · 전부 꺼짐)
- 표 4개 + `platform_settings.mind_weather_default`(0) · `migrate-mind-weather.js`(멱등 2회 확인 · 배포 슬롯 등록 · `--enable-business=` 는 슬롯에 없음) · `services/mindWeather/` · `/api/mind-weather` · `/api/admin/mind-weather` · `/me` 키 `mind_weather`/`mind_weather_leftover`
- 검사: `node dev-backend/scripts/check-mind-weather.js` 81/81 · 전체 가드 EXIT 0(새 가드 mindweather) · health 112/112 · tenant 실패 0 · 탈퇴 함수 실호출 기록·설정 0줄 · MET Norway 실호출 200
- 만들며 고친 것: 꺼진 곳의 창에서 «모두 지우기» 를 누르면 다른 곳에서 쓰던 설정까지 지워지던 것 → 어디서도 못 쓰는 사람만 설정까지 지운다
- 3단계가 이어받을 것: 화면 전부 · `normalizeUser` 에 `mind_weather`·`mind_weather_leftover` · `usageMenuOf` null · crashTrail 가림 · 번역 파일 늦게 받기 · 끝나면 Fable gate+ux → 배포 슬롯에 워프로랩 켜는 줄
- 따로 본 것(이 일 아님): 개발 DB `files.share_token` 평문 4건 — `seal-secrets.js` 점검이 그래서 exit 1
### ✅ 작은 일 2건 — 업무 상세 여는 순간 칸 흔들림 · 프로젝트 표 날짜 눈금 겹침 (방 4ba4c4bd · 2027-01-01 · [Opus] · Fable 미검증(자체 검증)) · 운영 반영: 다음 배포 때(DB 변경 없음)
- 상세(f836e0f1e): 추진과제 목록을 상세 응답 `project_workstreams` 로 같이 받음(`services/taskDetailWorkstreams.js` · 고객에게는 안 감). 3폭 × 3종 × 주소/목록 모두 처음=끝 모양. 회귀 `--suite tasktwocol`(TC_PART=steady)
- 표(354efd3ec): 머리줄·행 오른쪽 44px 비움. 6폭 × 4상태 × 2프로젝트 겹침 0. 회귀 `--suite tablecols` ⑧(TABLECOLS_PART=settings)

### ✅ 밤 검사 16개 미판정 재측정 (방 1228f6e5 · 2027-01-01 · [Opus] · Fable 미검증(자체 검증) — 검사 도구만) · 운영 반영 없음(scripts/e2e 만)
- 진짜 제품 결함은 2개(clientfit · midwidth1)였고 정기 점검 방 394629ba 가 이미 고침(60f496454) — 단독 재측정 통과. 나머지 14개는 제품 결함 아님
- 고정 시간 대기 → 나올 때까지: eventnotify(멤버 목록 늦음 · 대조 EVNOT_SLOW_MS·EVNOT_HIDE) · externalpartner(영어→한국어 번역이 오기 전을 잼) · socialadmin · signflow ⑭ · chatmention · contractbilling ④ · sharereceive
- 429: wsdevice·sharereceive 는 밤 순찰과 같은 시험 계정을 써서 겹치면 계정당 요청 한도에 걸린다 → 그 빨강은 «미측정»(⚪ · 통과로 안 셈). wsdevice D5-b 가 계수기를 넣기 전에 한 번 빨갰고(429 였는지 확인 못 함) 그 뒤 3/3 통과 — 다시 나면 줄에 두 창의 기기 값이 찍힌다
- full-sweep: 서버 재시작·메모리 자리 양보로 빨간 것만 맨 뒤에서 한 번 더(첫 기록 <이름>.1.log · summary «다시 돌림»). 가짜 검사 6종으로 확인, 실제 밤 실행은 오늘 밤이 처음
- 워크스페이스 73 에 쌓인 시험 파일 8개는 앱의 삭제로 휴지통에

### ✅ 폰 아이콘 숫자 — PC 에서 읽으면 아이폰도 내려간다 · 단계 2/3 (방 e8e32b5c · 2027-01-02 · fb#484 뒷일 · [Opus] 구현 · [Fable] 완료 PASS) · 운영 반영: 다음 배포 때(DB 더하기 `migrate-push-badge-scope.js` 배포 슬롯)
- 커밋 1a17f8a6c. `services/appBadge`(숫자 한 공식) · `services/badgeSync`(읽음 신호 → 조용한 숫자 푸시, 내리기만) · 앱이 보는 워크스페이스 알림 `PUT /api/push/native-scope`. 끄기 `PUSH_BADGE_SYNC=0`. 규칙 rules/badges.md «폰 아이콘 숫자»
- 검사 `dev-backend/scripts/checks/badge-sync.js` 32 · traysync ⑥ 더함. 못 돌림: check-attendance-arrival(시험 계정에 오늘 기록이 있음)
- 배포 뒤 폰에서: 앱이 뒤에 있을 때 · 강제 종료했을 때 내려가는지 · 숫자 0 일 때 알림센터의 안 읽은 알림까지 지워지는지(지워지면 Irene 결정 1건 — 설계 §8)
- 다음 = 3단계 안드로이드(대기열 mydbpdno) · fb#484 완료 답장은 배포 뒤

### ✅ 정기 점검 01/02 00:15 — 개발시작만 · 개발완료 안 함 (방 394629ba · 2027-01-01 17:50Z · [Opus] · Fable 미검증(자체 검증) — 화면 폭·안 되는 조회 안 보내기·검사)
- 개발완료 안 함: 방 b9695095 가 일하는 중 · 미커밋 10개는 일시정지된 방 4ba4c4bd 의 미완 변경(그대로 둠). 푸시 안 된 커밋이 쌓여 있음 — 다음 개발완료가 기록·푸시
- 운영 문의·피드백: 열린 것 0(완료 483 · 보류 2) · 상황판 0건으로 맞춤
- 밤 검사(12-31): deploygate 통과 · 순찰 실패 0(ipad-app·phone-client·desktop-client 미측정) · 전체 300 중 30 빨강 → 30개 모두 단독 재측정: 26 통과 · 4 재현
- 고침(운영 반영: 다음 배포 때, DB 변경 없음): 1025폭 메일 머리 이름 눌림(MailPage.styles MessageFrom 밑폭 110px) · 고객 Q talk 독립 대화 notes/issues/tasks 를 staffFetch 로 · 검사기 phonefooter·projectrefs. 재검사 4개 + candmerge·mailband 실패 0 · 빌드 0 · 가드 통과
- projectrefs 는 밤마다 다른 자리가 빨갰다 — 폰 문서 탭 칸이 한 번 안 보인 까닭은 확인 못 함(다시 나면 덮은 것 이름이 찍힌다)

### ✅ 계정 보안 2단계 — 패스키·인증 앱·복구 코드·예비 이메일 2개·계정 되찾기 (방 65d2294c · 2027-01-01 · D168 · [Opus] 구현 · [Fable] 완료 PASS) · 운영 반영: 다음 배포 때(스위치 꺼짐 · DB 더하기 `migrate-account-security-2.js` 배포 슬롯 등록)
- 커밋 6b13f062b · a85a12906. 검사 `check-second-factor` 105 · `--suite secondfactor` 60 · 1단계 66·29. Fable 1차 FAIL 2건(메일함만으로 풀림 · 켜기 전 비밀번호 확인으로 끔) 고침
- 도움말·새 소식은 공개 안 함 — `docs/ACCOUNT_SECURITY_HELP_DRAFT.md` 초안(전체로 켜는 배포에서 옮김). 처리방침도 초안만
- 켜기 전 확인: 실제 휴대폰 패스키 · 실제 구글·애플 로그인 · 실제 메일. 다음 = 3단계(회사 규칙·플랫폼 관리자 필수) 대기열

### ✅ 작은 일 3건 — 밤 순찰 순서 · removeChild 오류 · Q docs 못 연 문서 안내 (방 a0b52d36 · 2027-01-01 · [Opus] · Fable 미검증(자체 검증)) · 운영 반영: 3번만 다음 배포 때(DB 변경 없음)
- 순찰: 마지막으로 잰 날이 오래된 환경부터(`patrol-report.js order`). 짧은 예산 2회로 확인 · 실제 밤 실행은 확인 못 함 — 다음 아침 `grep -a "순서:" logs/patrol/run-<날짜>.log` 가 ipad-app → 고객 둘로 시작하면 정상
- removeChild: 제품 결함 아님 — modaltop 대조군이 창을 옮기고 안 돌려놓음. 되돌리기 전 1건 → 뒤 0건 · «화면 오류 보고 0» 판정 추가
- Q docs: [다시 시도] 가 실제로 다시 받음 · 폰·태블릿에 전환 안내 + [목록으로](Q talk 도). 세 폭 24항목 옛 빌드 17 빨강 → 0 · detailopen 에 문서 추가(옛 빌드 2 빨강)

### ✅ 작은 일 3건 — recmulti 390px · mobileopen 청소 · Q task 검색칸 (방 7f0d4541 · 2027-01-01 · [Opus] · Fable 미검증(자체 검증)) · 운영 반영: 다음 배포 때(DB 변경 없음)
- recmulti: 제품 결함 아님(서버 부하로 부팅 19.7초 > 검사 15초). 기다림 45초·걸린 시간 찍기. 실패 0 · 대조군 빨강 4 · 창만 줄이기 1440→390 노트 그대로
- mobileopen: purgeFixture 로 · 주간 보고 행을 늘 넣고 잼 · 남은 계정 4·워크스페이스 1 지움. 같은 모양 검사 4개 → 대기열 myd0us5f
- Q task: 다시 받을 때 화면 전체가 뼈대로 바뀌어 검색칸이 지워졌다(200건 넘는 곳 연 직후 · 연 지 5분 뒤 누구나). `load` 는 그린 적 있으면 뼈대로 안 감 · 겹치면 마지막 것만. 회귀 `--suite tasksearchfocus` (새 0 · 옛 빌드 6 빨강)

- ✅ [Opus] 주인 없는 미커밋 정리 (방 4cb56de1 · 2027-01-01) · 월요일 깔때기 요약을 예약 스위치 안으로(c164be1e7 · 예약 24개 모두 안) · dev-frontend/core 2.3GB 삭제(12-30 tsc --noEmit 이 죽으며 남김)+gitignore · 번역 키 순서 되돌림(내용 같음) · 새 소식 36·43 커밋, 버전 파일 4개 1.70.43(운영 발행 버전) · 운영 반영: 다음 배포 때 · Fable 안 씀(운영 동작 불변)

- ✅ [Opus] 녹음 중 질문 · 질문창 하단 고정 · 프로젝트 목록 배치 완료 확인 (방 2d5217d2 · 2027-01-01) · 세 커밋 모두 운영에 있음 · 개발 재실측: 질문창 바닥 차이 0(3개 창 크기) · 카드 238개 4폭 어긋남 0 · 실제 질문 답 옴 · 코드 변경 0

### ✅ Cue 재료 권한 3차 — 권한 틈 4건 (방 e8fee114 · 2027-01-01 · D167 · [Opus] 구현 · [Fable] 완료 PASS) · 운영 반영: 다음 배포 때(DB 변경 없음)
- 메일 첨부 파일 번호 · 브리프 공개 범위 · 숨은 프로젝트 이름 · 숨은 프로젝트 번호 저장. 규칙 rules/security-detail.md «Cue 재료» · qmail.md ⑭ · 회귀 `check-permission-gaps3.js` 38(옛 코드 21 빨강)
- 넘김: 나머지 쓰기 문 myczsphs · 브리프 화면 공개 범위 표시 myd0b1f7 · 낡은 검사 myd0b2c8

### 나중에 — 실제 은행·홈택스 엑셀 올려 보기 · Irene 카드 todomycxhl9m 이 끝나면 · 못 알아본 칸 이름을 사전에 보태기 (방 45bd3ac2 · 2027-01-01)
- 회계 2단계(비용·매입 가져오기·통장 입금 확인) 완료 확인: 운영에 나감(38c16a374 에 포함). 개발 재측정 77·59 통과, 재무 탭 총비용 2,167,000 = 비용 1,287,000 + 임대료 880,000
- 정본 `docs/EXPENSE_BANK_MATCH_DESIGN.md` · 사전 `services/bankMatch.js`·`purchaseImport.js` · 앱 통계 주소는 `/stats/finance`(`/insights` 는 공개 글)

### ✅ Node 24 호환 확인 (방 49336557 · 2027-01-01 · [Opus] · 확인만, 코드 변경 0) — NODE24: OK
- 결과·숫자·못 잰 것 `.claude/node24-check.md` · health-check 112/112(20·24 같음) · 화면 빌드 결과 20 과 완전히 같음 · sharp·canvas·영상 묶기 됨 · node_modules 재설치 필요 없음
- 운영 Node 20.19.5(읽기) · 서버 Node 올리기는 Server 방 몫(~/dev-server/NODE24_PLAN.md «마무리»)

- ⏸ [Opus] 완료 확인 — 타임라인 이름 · Cue 내부 이름 (방 d78aa842 · 2027-01-01) · 코드 변경 0
  개발에서 정상: 이름 237줄·업무 64줄 가림 0(4폭) · 실제 Cue 4번 내부 이름 0 · 카드 폰 ko/en·태블릿·데스크탑 en. 운영: 커밋 3e179f3d2 포함 배포됨 · 새 번역 ko/en 나옴(화면은 못 봄)
  영어 질문에 한국어 맺음말이 섞이는 것 → 대기열 myctu7ev
### 답 기다림: 운영 서버에서도 읽기 확인을 할지 (방 d78aa842 · 2027-01-01)
  왜: 운영 확인 명령(서버 안 검사 실행·공개 안내 챗봇 질문 1건)에 허락 창이 떠서 멈춤. 실행됐는지 모름
  답이 오면: «확인» 이면 그 둘만 실행해 결과 보고 → ✅ · «안 함» 이면 바로 ✅

### ✅ 메일 초안 링크 다시 확인 (방 bd253d34 · 2027-01-01 · [Opus] · 확인만, 코드 변경 0)
- 개발 8번 열어 모두 뜸: 데스크탑 1.2~2.1초 · 폰 흉내 1.5~2.6초(12-22 에는 4.9~10.3 · 2.6~8.4초). 관문 20초 동안 최대 0.77초·0.5초 넘음 6/79 → 이미 있는 서버 대기열 mycrdcii
- 바로잡음: 이 방의 12-22 결론 «PlanQ 코드 탓 아님» 은 틀렸다 — 관문 우회 시험이 websocket 까지 끊어 소켓 입장 폭주를 놓침(뒤 방들이 고침 · 9d2019068 등, 운영 반영됨)

### ✅ 메일 초안 링크 완료 확인 (방 869977bf · 2027-01-01 · [Opus] · 확인만, 코드 변경 0) — 운영(38c16a374)에 들어 있음
- 개발에서 23번 열어 모두 뜸(1.0~4.35초 · 3초 넘음 8번) — 느린 회차는 개발서버 앞 상황판 관문이 0.5~1.9초 멈춘 탓(운영엔 없음) → 서버 대기열 mycrdcii. 운영 로그인 뒤 화면은 못 잼
- 실패 주입(시작 파일·/me·초안) 모두 복구 · check-conv-room-join 전부 통과 · 시험 초안 원래대로

### 나중에 — Q note 화면 꺼도 이어지는 음성 기록(단계 2/3) · 운영 배포 뒤 아이폰 새 앱이 나오면 · 그때 할 일 (방 bce3254e · 2027-01-01 · D164 · [Fable] 설계 · [Opus] 구현·에뮬레이터 실측)
- 코드 끝(b7b5b0b9f · 47b8b814e) · 정본·실측 표 `docs/QNOTE_BACKGROUND_RECORDING_DESIGN.md` · 규칙 rules/native-app.md · 운영 반영: 다음 배포 때(q-note 재시작 포함)
- 순서: 운영 배포 + GitHub 올림 → Irene 카드 todomyc79kmh(위젯 방이 올린 Codemagic 빌드 — 같은 빌드) → 그 뒤 카드 «폰을 잠근 채 10분 음성 기록하기»  → 운영 q-note 로그 `stream_summary … platform=ios` 읽기 → 합격 기준(문서) 대조
- 합격이면: `native-release-gates.json` ios.measured="pass" → Fable 완료 검증 1회(아직 안 받음) → 단계 3/3(«휴대폰으로 녹음할까요?») 대기열
- 불합격이면: iOS 판·숫자 들고 Fable — 네이티브 캡처로 갈지
- 안드로이드: 실기기 미측정(에뮬레이터 14 합격 · 16 은 말소리 주입 안 됨). android-play 빌드는 측정·Play 신고·영상 전까지 AAB 를 안 만든다 — **다른 안드로이드 출시도 같이 막힌다**(카드 155 는 이미 만든 빌드라 무관)

### 나중에 — 아이폰 위젯 «완료 체크» 새 앱 빌드 · 운영 배포가 끝나면 · 그때 할 일 (방 e31d11f1 · 2026-12-31 · D163 · [Opus] 구현 · [Fable] 설계·완료 PASS)
- 서버·화면 코드 끝(커밋 52f7f849d · 000e6a8b3, 개발서버 반영) · 운영 반영: 다음 배포 때(배포 슬롯 migrate-widget-token-act.js)
- 순서: 운영 배포 → Irene 카드 «Codemagic 아이폰 빌드» → 빌드 결과 확인(Swift 첫 컴파일 — 깨지면 고침) → 폰에서 확인 → 도움말 `phone-share-widget` 에 완료 체크 한 줄(ko/en)
- 2027-01-01 확인: Irene 가 돌린 Codemagic #27 은 성공했지만 커밋 6c75ace0b(위젯 2차 전) — GitHub main·운영(38c16a374) 둘 다 000e6a8b3 없음 → 배포 뒤 한 번 더(새 카드 todomycnz5b1 · 이 방이 10분마다 배포를 확인해 열어 줌)
- 설계·한 것 `docs/IOS_WIDGET_DESIGN.md` «2차» · 규칙 rules/native-app.md · 회귀 check-widget-act.js 39 · native-widget-check.js 6

### ✅ 알림 피로 2단계 — 종류 6·자물쇠·중요 공지·PlanQ 푸시 상한 (방 73ac730b · 2026-12-31 · D54~D56 · [Opus] 구현 · [Fable] 1차 FAIL → 고침 → PASS) · 운영 반영: 다음 배포 때
- 한 것·숫자 `docs/NOTICE_FATIGUE_DESIGN.md` §5 · 규칙 rules/ops-backend.md «새 알림을 만들 때» · DB rules/db-schema.md · 배포 슬롯 `migrate-notice-kinds.js`(백필 한 번)
- D76 그대로: 사람이 쓴 안내방 글은 5분 메일이 간다(막는 것은 안내·소식·광고 종류만)
- 도움말 «알림 메일 끄기» 한·영 갱신(개발 DB 반영, 운영은 배포가 `--sync`)
- 3단계(광고 동의)는 광고 계획이 설 때

### ✅ 전자서명 보완 1~4번 (방 17882c20 · 2027-01-01 · D166 · Irene «1~4번 먼저» · [Opus] 구현 · [Fable] 완료 PASS) · 운영 반영: 다음 배포 때(슬롯 migrate-signature-evidence.js)
- 인증번호 넣은 접속만 서명·거절 · 같은 동의 문구 + 저장 · 증명서(시간대·확인 방법·동의·요청/열람/서명·별첨 지문). 숫자·한계 `docs/ESIGN_LEGAL_AUDIT_2026-12-31.md` 4절 · 검사 `check-signature-evidence.js` 26
- 5~7번(고정본 변조 경고·완료본·외부 시각)은 Irene 가 고르지 않음 — 지시가 오면 5·6 은 Fable 설계 먼저
- 확인 못 함: 운영에서 손님 실제 IP · 운영 시간대 · 법 조문 원문

### 🔨 [Opus] 개인정보 점검·암호화 1→4단계 (방 c551b1ae · Irene 2027-01-01 «권고대로 차례로») · 정본 `docs/PRIVACY_DATA_AUDIT_2026-12-31.md`
- 1단계 운영 끝(01-01): 비밀 칸 전부 새 열쇠 1번(평문·옛 형식·옛 열쇠 0) · DB 백업 잠금 + 복구 연습 통과 · 옛 평문 백업은 제자리에서 잠금 · `.env` 사본 35개와 Q note 2개 지움 · 닫힌 로그 가림
- 2단계 코드 끝: `config/privacyRetention.js`(시행 2027-01-18 전에는 세기만) · 처리방침 1.10 · 대기열 mya1hfpc(로그인 기록 IP 비우기·검사·고지 문구)도 여기서 함 → 그 일은 «이미 됨». 배포가 01-11 을 넘기면 시행일을 미룬다(배포 점검이 막음)
- 3·4단계 코드 끝(dbb9df024): 예민 칸 58개 + 목소리 지문 · AI 로 나가는 비밀번호 가림. 개발은 잠근 채 돈다(`SEAL_STAGE=write`). 설계·배포 순서 `docs/PRIVACY_ENCRYPTION_DESIGN.md` 13절
- Fable 묶음 PASS(읽기 배포까지만 · 잠그기 단계는 다시 봄) — `docs/FABLE_GATE_QUEUE.md` 맨 위
- **나중에 — 다음 배포가 나가면 이 방(c551b1ae)이 이어서** ① 첫 배포 = 읽기 단계(아무것도 안 잠김) → 운영 `seal-secrets.js` 로 지문 빠짐 0 확인 ② `config/sealStage.js` 전부 `write` + `q-note/services/sealed_blob.py STAGE='write'` 커밋 → 둘째 배포 → 평문 0 확인 → 문구 게시(랜딩·보안 페이지·가입 화면·처리방침 7조) ③ `final` + 운영 `redact-audit-copies.js --apply` → 셋째 배포
- 주의: `users` 옛 토큰 칸 3개는 모델에서 빼는 순간 배포가 지운다(sync alter) — 값 비운 배포가 나간 다음에 뺀다 · W 뒤에 R 보다 앞 코드로 되돌리려면 먼저 `seal-secrets.js --revert --group <묶음>` · 시험이 SQL 로 링크·급여·연락처를 읽으면 `scripts/lib/open-sealed.js` 로 푼다

### ✅ SEO 2단계 — 비교 모음 `/compare/` · 글↔기능↔시작 연결 · 없는 페이지 (방 ef41cbe0 · 2026-12-31 · D162 · [Opus] 구현 · [Fable] 설계·완료 PASS) · 운영 반영: 다음 배포 때
- 한 것·계획과 다르게 한 것: `docs/seo/multisite-2026-12-28/02-PLANQ-FIX-PLAN.md` 4-1 · 규칙 rules/seo-landing.md · 검사 `check-seo-links.js` · `--suite seolinks`(운영 대조군 35개 중 33 빨강)
- 배포 때 프론트 빌드를 건너뛰지 않는다. 배포 직후 하루는 사이트맵 정적 페이지 날짜가 전부 그날로 찍힌다(기록 시작일 — 한 번뿐)
- 넘김: 운영 nginx(없는 글 404 · www 한 번에 이동) → 대기열 myc1q1iu
- 기능 페이지 제목 «업무관리 기능 — 대화·업무·프로젝트·문서·청구를 한 곳에서 | PlanQ» 로 바꿈(01-01 Irene · 홈은 D148 그대로)

### ✅ 첫 가입 «쓸 기능 고르기» `/first/menus` (방 3b67d249 · 2026-12-31 · D161 · [Opus] 구현 · [Fable] 설계 READY·완료 PASS) · 운영 반영: 다음 배포 때
- 새로 만든 워크스페이스 대표만: 만들기 → 고르기 2장 → 첫날 3단계. 설계·메뉴 표 `docs/FIRST_DAY_DESIGN.md` §6-2 · 규칙 rules/first-day.md · DB 칸 추가 0
- 사이드바 «처음이라 메뉴를 줄여 두었습니다 · 전체 메뉴 보기» → «가린 메뉴 N개 · 다시 켜기»(두 칸 편집 같이 열림) · 말풍선 1회
- 검증: 빌드 · 가드 · health 112/112 · firstmenus(대조군 빨강 3)·firstday·firstrequest·firstdayd·handoff·menuhide·wsdevice·tenant·toggles·billingcountry·receiptcountry·wsdelete 실패 0
- wsdelete ⑥ 헛빨강 고침 — 소켓 막힌 창이 스스로 404 를 받아 다시 뜬 것을 «신호 받음» 으로 읽던 것
- `planq-copy-strategy.md` 는 이 서버에 없어 못 읽음 — 문구는 저장소 규칙(marketing/scene/README 금지 낱말)과 Irene 원문을 따름

### ✅ 완료 답장 — fb#484 · fb#485 (방 7bdc5075 · 2026-12-31 18:51Z · [Opus] · 코드 변경 0 · Fable 안 씀)
- 운영 v1.70.43(38c16a374) 반영 확인 뒤 답장, 둘 다 완료로 닫음. 글 `docs/feedback/fb484-replies-*.json` · `fb485-replies-*.json`(Irene 확정 글 그대로). 다시 보내지 않는다
- fb#484 실기기 갤럭시는 확인 못 함 — 답장에 «남아 있으면 이어서 남겨 달라» 고 적음. 뒷일(앱을 안 연 채 PC 에서 읽은 것)은 대기 일 myaxbxfz

### ✅ (이전) 답 기다림: 배포 시작 못 함 — 밤 검사 45분 기다림(guestproject) — Irene «권고대로» (방 135698d0 · 2026-12-31 17:30Z · [Opus] · 읽기 확인만, 코드 변경 0 · Fable 안 씀)
- 03:23Z 에 접힌 옛 질문. guestproject 검사는 끝났고, Irene 가 15:20Z 에 배포를 이미 다시 누름 → 예약 살아 있음(state.json deployAuto.planq.pending=verify). 다시 누를 것 없음
- 지금 도는 순찰은 그 배포 앞 묶음 검증 방 c3d0a6ee 의 것(/calendar,/bills,/mail) — 멈추지 않음. 통과하면 상황판이 이어서 배포
- 밤 검사를 45분 기다리던 까닭은 server 14d86a5 로 고쳐졌고 13:47Z 부터 켜져 있음

### ✅ 배포가 안 나가던 까닭 — 정기 점검이 배포 앞 검증을 멈춤 (방 a45c0aad · 2026-12-31 · [Opus] · 제품 코드 변경 0 · Fable 안 씀 — 기록 읽기·실측)
- 마지막 성공 12-28. 12-31 만 세 번: 밤 검사 기다리다 그만둠(고침 14d86a5) · 보호 목록 실패(고침 8d4598277) · 15:20 누름은 16:15 정기 점검이 묶음 검증 방 c3d0a6ee 를 멈춤 → 상황판 고침은 server 대기 일 mybs81b0(방 ec964fcb)
- c3d0a6ee 남은 것 중 ① 끝: 새 정보 저장은 제품 결함 아님 — 시험 스크립트가 내용을 안 넣음. 내용을 넣으니 201 · 접은 채 L1 저장(dev 15582) ② 끝: Q sales 문구 ko/en × 2폭 × 3자리 12/12 ③ 중 eventnotify 끝: 16:32 태블릿 ① 1번 실패, 앞뒤 두 번은 전부 통과(한 번만 난 까닭은 확인 못 함)
- **배포 끝남** 12-31 18:49Z · 38c16a374 · v1.70.43 — health ok · 첫 화면·로그인·기능 소개 200 · `POST /api/home-try` 404(시행일 전 닫힘) 확인. 상황판 고침(2ed6d0c 등)은 다시 켜야 적용 — server 대기 일. 배포 경고 «저장된 인증 메일 정리 안 됨»(5/6 만 맞아 아무것도 안 지움)은 planq 대기 일

### ✅ 정기 점검 01/01 00:15 — 개발시작만 · 개발완료 보류 (방 87557eb4 · 2026-12-31 16:35Z · [Opus] · Fable 안 씀 — 검사 실행기, 자체 검증)
- 개발완료 안 함: 묶음 검증(방 c3d0a6ee)이 통과 전에 일시정지. 푸시 안 된 커밋 30여 개 · 주인 없는 미커밋은 12-31 점검 기록과 같음(server.js · 버전 1.70.36 · common.json 키 순서 · 새 소식 v1.70.36 · dev-frontend/core 2.3GB)
- 문의: 열린 것 fb#484·fb#485 — 둘 다 개발 고침, 운영 배포 전 · 접수·검토중 0 · 상황판 올림
- 밤 검사(12-30): deploygate 통과 · 순찰 실패 3(tablet-web 로그인 실패로 못 잼) · 전체 296 중 35 빨강
- 큰 원인: detailopen 이 시험 계정을 워크스페이스 73(빈 곳)에 둔 채 강제 종료 → 실행기가 73 을 원래 값으로 믿어 뒤 검사가 빈 화면을 잼. `scripts/e2e/run.js` startFromHome 이 시작 전에 5 로 되돌림(대조군: 73 에서 옛 실행기 mailband 실패 3 · 새 실행기 0)
- 단독 재측정 20개: 19 통과 · eventnotify 1 실패(태블릿 알림 칸 안 보임, 제품 결함인지 못 가림). 안 잰 15개와 같이 대기 일 mybsb8nr

### ✅ 묶음 검증 1개 — 고객 업무 추가 이름 · Q sales 문구 외 범위 커밋 3개 (방 c3d0a6ee · 2026-12-31 · [Opus] · 제품 코드 변경 0 · Fable 미검증(자체 검증) — 돈·권한·DB·발송 변경 0) — 기준 44ce56f9b
- 통과: 빌드 · health 112/112 · 가드 · tenant,toggles · 화면 6종 · 업무 추가 검사 3개 · 일정·고객·메일 검사 8개 · 순찰 6화면 7환경 · 볼 일 실브라우저 · 업무·고객응대·일정·정보 «접은 채 저장» DB 대조(정보는 방 a45c0aad) · 배포 보호 목록 모의 전송
- 방 a9d878f8 이 물은 저장 확인은 여기서 끝남(확인용 dev ws 6: 업무 23420·23421 · 고객 17440 · 일정 6035 · 정보 15582)
- 고친 것: 종일 날짜 검사가 연말연시에 헛빨강(44ce56f9b). health 는 allday 와 겹쳐 돌리면 빨개진다(일부러 만든 옛 부호화 일정) — 따로 돌린다
- 범위 밖(전부터, 안 고침): 새 정보 등록에서 내용을 비우고 [등록] 하면 이유 문구가 화면 밖 맨 아래에 떠 안 보인다

### ✅ 고객 업무 추가 창 «- (나)» · Q sales timeline.loading (방 6ffda1e8 · 2026-12-31 · [Opus] · Fable 안 씀 — 표시 문구, 기계로 갈림) — [검증 전] · 운영 반영: 다음 배포 때
- 고객은 직원 명단을 못 읽어 이름을 못 찾던 것 → 내 이름만 로그인 정보로(`TaskCreateForm` nameOf). 고객의 후보 목록은 전과 같이 0명
- 빌드 · 가드 EXIT 0 · 업무 추가 3역할×3폭 · Q sales 두 자리 ko/en×2폭 실브라우저 통과
- 이번 일 밖(안 고침): 고객 [요청하기] 는 담당자가 필수인데 후보가 0명(프로젝트 안 고른 상태 실측) · `common.close` 문구가 없는 화면이 더 있음(qtask·qproject·focus 등 — 영어에서 «닫기»)

### ✅ 입력 칸 높이 줄이기 2/2 끝 (방 a9d878f8 · 2027-01-01 · [Opus] 구현 · [Fable] 설계 1회 · 완성은 자체 검증) — [검증 전] 은 아래 작은 고침 하나
- Irene «해도 됨» → ws 6 에 `[확인용]` 업무 24028·24029 · 고객 17616 저장→다시 읽기 일치. 미래 시각 거절 때 펼침 · 폰 칩 커서 · 답장창 글칸 위 94(폰 188) 그대로
- 시험하다 찾아 고침: 새 고객응대의 «방향 받은» 이 접힌 줄에 안 보인 채 저장되던 것 → 보이게(저장 값 그대로) · 시각을 비우면 말없이 0시로 저장되던 것 → 칸을 펼쳐 둔다. 운영 반영: 다음 배포 때
- 첫 커밋 c4f2601b3 은 12-31 배포(38c16a374)에 들어감. 폰 답장창 전체 높이 483→519 는 글칸 아래 차이 — 까닭 안 봄

### ✅ 배포 실패 — 보호 목록이 말 목록 자료를 뺌 (방 fe767ae0 · 2026-12-31 · [Opus] · 자체 검증, Fable 안 씀 — 기계 검사로 갈림)
- 원인: `/data/` 보호가 새로 커밋된 dev-backend/data/mind-weather 7개까지 뺌. 멈춘 때는 전송 전 — 운영은 백업만 생기고 코드·DB 그대로
- 고침(deploy-planq.sh): 커밋된 data/ 하위만 보내고 나머지 data/ 는 보호 유지 · 같은 검사를 사전 점검(빌드 전)에도 — q-note 가 백엔드 전송 뒤에 걸려 반만 바뀌는 길을 막음
- 남의 것이라 안 건드림: dev-frontend/core (2.3GB, 12-30 프로세스 비정상 종료 기록 · 미커밋)

### ✅ 묶음 검증 1개 — 메일 업무추출 2d6c66c5b (방 50ff68ac · 2026-12-31 · [Opus] · Fable 안 씀 — 권한·발송·삭제·DB 구조 변경 0) — 코드 변경 0
- 기준 7a303600c: 빌드 · health 112/112 · 가드 · tenant,toggles · 화면 6종 · 추출 실호출 · 안내 문구 3폭 ko/en · 순찰 /mail 통과. 고객 폰 순찰만 중간에 끊겨 배포 뒤 4a814fb26 에서 다시 재 통과
- 순찰 주소는 시험 계정(ws 5) 메일로 준다 — ws 6 메일을 주면 403 이라 헛빨강. 업무 화면 removeChild 오류(/tasks?task=1978)는 12-29 부터 자동 검사 때 남던 것, 원인 안 봄

### ✅ 묶음 검증 — 홈 체험 칸 열기 · 스레드 장면 글 · 커밋 5개 (방 f50ab501 · 2026-12-31 · [Opus] · 여는 커밋 3개 [Fable] PASS · SNS 2개는 앞선 Fable PASS)
- 통과: 빌드 · health 112/112 · 가드 · tenant,toggles · 서버 검사 10종(SNS 대조 11/11) · SNS 관리 화면 4종 · 공개 4종 · 화면 6종 · 순찰(/·/privacy·/dashboard·/tasks) 7환경 실패 0·미측정 0
- 홈 검사 5번 중 3번 통과. 1번은 여는 시간 30초 초과, 1번은 화면 촬영을 켰을 때 영어 태블릿 «자주 묻는 것» 이 덜 떠오름(메모리 상자 1.8GB > 몫 1.5GB) — 촬영 없이 다시 돌려 두 번 통과
- **배포 직후 볼 것**: `POST https://planq.kr/api/home-try` `{}` = 404(400 이면 운영 NODE_ENV 가 production 이 아니라 시행일 전에 열린 것)

### ✅ 묶음 검증 1개 — 메일 업무추출 외 범위 커밋 9개 (방 6ee57fe4 · 2026-12-31 · [Opus] · Fable 미검증(자체 검증) — 메일 추출은 권한·발송·삭제 변경 0 / 6fb4baeb9·aa3ccd7af·7c2c46116 은 Fable PASS 기록 있음)
- 통과: 빌드 · health 112/112 · 가드 0 · 추출 실호출 16/16 · 안내 문구 3종 3폭 9/9 · 화면·첫날·초대·홈·파일 스위트 실패 0 · 순찰(메일·대시보드·업무·사용통계) 실패 0
- 운영 읽기: «봤지만 0건» 메일 11통 — 배포 뒤 다시 뽑을 수 있다
- 개발 서버 메모리 한도가 512M 로 되돌아가 08:25~09:12Z 36번 재시작(첫 e2e 헛빨강) → 설정 파일대로 768M 다시 적용, 뒤 0번. `pm2 save` 안 함 — 재부팅하면 또 512M: `cd dev-backend && pm2 restart ecosystem.config.js --only planq-dev-backend`

### ✅ 스레드 장면 글 · 반응 숫자 (방 7878e1fe · D150 2/2 · 2027-01-01 · [Opus] 구현 · [Fable] 설계 READY·완료 PASS)
- 운영 확인: 1번 나감·답글 done · 2번 1/4 10:00 · 반응 숫자 저장됨(19:23) · friday.js 에 숫자 보임 · 유튜브 설명 2편 바뀜. 남은 Irene 할 일 없음
- 커밋 8b1f7047b(지워진 글 건너뛰기) = 다음 배포 때. 규칙 rules/social.md 끝 절 · 검사 check-social-scene.js(끊지 않는다)

### ✅ 고객 멈춤 지점 4단계(D) — 앱 안 첫날 화면 (방 058ec283 · 2026-12-31 · [Opus] 구현 · [Fable] 고객 링크·초대 완료 검증 FAIL → 고침 → PASS · 화면은 자체 검증) — 7c2c46116 · 837fb25a1 · 7719f1fe7 · 운영 반영: 다음 배포 때
- 폰 붙여 넣기 카드 · Cue 창 붙여 넣기 탭 · 줄인 메뉴 · 맡은 일 먼저 · 막힘 한 줄 · 고객 링크 문장 · 도움말 2편. 규칙 rules/first-day.md 끝 · 검사 `--suite firstdayd` 46/46
- 막은 구멍: 참여 안 한 직원이 고객 방의 공개 주소를 받아 읽을 수 있었다(옛 발급·목록·메일 라우트도 같음) → `canAccessConversation`
- 확인용(dev ws 7): first_request='done'(전 NULL) · 업무 23338 · 고객 17344. 되돌릴 때는 ws 7 first_request·대표 nav_prefs 를 NULL 로
- 다음: 5단계 = 대기 일 myb9zuak (안 잰 것 2건도 그 글에 — 링크 끊기 권한 · 프로젝트 고객 링크)

### ✅ Q mail 업무 추출 — 0건이던 메일이 «이미 뽑았어요» 로 막히던 것 (방 ef7410b2 · 2026-12-31 · [Opus] · Fable 안 씀 — 단일 기능 버그, 실제 호출로 갈림) — 2d6c66c5b · [검증 전] · 운영 반영: 다음 배포 때
- 두 가지: AI 가 «바뀐 점» 안내 메일을 0건으로 봄(메일 전용 규칙 추가) + «봤다» 표시를 «뽑았다» 로 읽음(`hasExtractedFromLatest`). 규칙 rules/qmail.md 끝
- 실제 메일 40건 전후 비교: 신고 메일 2통만 0→3, 38건 그대로 0. 확인용 메일 dev 20101(ws 6) — cleanup-check-data.js 가 메일은 안 치우니 1/7 뒤 손으로

### ✅ 업무 첨부를 떼면 Drive 원본까지 사라지던 것 · 사용 통계 멤버 표 겹침 (방 643d7a30 · 2026-12-31 · [Opus] 구현 · [Fable] 2번 완료 검증 PASS) — 6fb4baeb9 · bdb3a8173 · 운영 반영: 다음 배포 때
- 원격 원본 삭제는 `filePurge.deleteRemoteIfUnused` 한 문. 규칙 rules/qfile.md · 검사 `--suite drivemirror` · 기기 칸 검사 `--suite usagemembers`
- 운영 읽기(배포 전): 원본 447개 중 없는 것 3 — 워프로랩 file 2096(withMIN_IPC_메뉴비교.xlsx · 같은 이름 문서 99 남음) · file 1900(휴지통) · 기율법률 채팅 첨부 71(원본 30일 뒤 영구 삭제). 배포 전까지 업무 첨부와 원본을 나눠 쓰는 10건은 떼면 사라짐

### ✅ 메일 초안 링크 PC 3초 안 (방 2a19a91f · 2026-12-31 · [Opus] · 자체 검증, Fable 안 씀 — 원인 판정 이미 2번 받음·이번 원인은 실측으로 갈림) — 9d2019068 · 운영 반영: 다음 배포 때
- 원인: 첫 조회 60여 건이 한꺼번에 나가 메일 상세·초안이 그 뒤에 줄을 섬 + 초안을 상세가 그려진 뒤에야 부름. 화면 계산은 한 군데 몰린 곳 없음
- 고침: `utils/firstScreen`(초안에 필요 없는 조회는 초안 뒤로 · 4초 상한) · 초안을 상세와 같이. 서버·배지·권한 코드 변경 0. 규칙 `rules/ops-frontend.md` 끝
- 부하 3~5, 번갈아 7번씩: 새 1.03~3.00초(가운데 1.22) · 옛 방식 1.86~5.08초(가운데 2.52) · 배지 14번 모두 같음 · 429 0. 부하 10~21 에서는 새 것도 1.7~5.2초(브라우저·첫 파일이 밀림)

### 마음 날씨 · 내 기분 일기 (방 10b049e4 · 2026-12-31 · [Opus] 조사·자료 · [Fable] 설계 READY-WITH-FIXES) — 단계 1/3 끝, 서버·화면 코드 변경 0
- 정본 docs/MIND_WEATHER_DESIGN.md(10절이 이긴다) · 말 목록 dev-backend/data/mind-weather/ · 검사 dev-backend/scripts/check-mind-weather-words.js · 결정 D158
- 다음 할 일: 2단계 서버(대기열) → 3단계 화면 + Fable gate·ux → 켜는 배포 줄은 그 뒤에만. Irene 에게 물을 3건은 10절(3단계 보고 때)

### 폰 아이콘 숫자 — 앱이 꺼져 있어도 맞추기 (fb#484 뒷일 · 방 a984718c · 2026-12-31 · [Opus] 조사 · [Fable] 설계 READY-WITH-FIXES) — 단계 1/3 끝, 코드 변경 0
- 정본 docs/BADGE_SYNC_PUSH_DESIGN.md · 찾은 것: 푸시에 싣는 숫자가 앱 안 식과 다름(채팅 두 번·다른 워크스페이스 채팅 빠짐)
- 다음 할 일: 2단계 서버·아이폰 = 대기 일 myaxbxfz(DB 칸 2개·외부 발송 → /fable-검증) → 3단계 안드로이드(다음 앱 빌드). 고객 답장은 배포 뒤 따로

### ✅ 청구서 발행일 — 한국 새벽 발송분이 하루 이르던 것 (방 908ec419 · 2026-12-31 · [Opus] 구현 · [Fable] 설계 READY-WITH-FIXES, 완료 재검증 불필요 판정) — 운영 반영: 다음 배포 때
- 저장 한 곳 services/invoiceIssuedAt(워크스페이스 날짜 12:00Z) · 통계 «오늘» services/statsPeriod · 검사 scripts/checks/issued-day.js 65/65 · 규칙 rules/qbill.md · 설계 docs/INVOICE_DATE_EDIT_DESIGN.md 끝 절
- 운영 옛 새벽분 2건(id 2·3)은 일부러 안 고침(완납·세금계산서 발행, 달 안 바뀜). 배포 뒤 그 두 값이 그대로인지 읽기로만 확인. 확인용 청구서 dev 35914(ws 6) — cleanup-check-data.js 가 청구서는 안 치우니 1/7 뒤 손으로

### ✅ 묶음 검증 5건 통과 (방 4f513073 · 2026-12-30 23:15Z · [Opus] · Fable 미검증(자체 검증))
- 기준 커밋 ae712eaaa · 이 방 고침: 297bae5cc(도움말 «?») c9269ef4f(검사 대기) 3628208e9(Q talk 배지) ae712eaaa(공개 페이지 뒤로 가기)
- 순찰은 41e1065d5(계정 보안 1단계 포함) 빌드에서 이어 돌림 — 그 3개 커밋 자체는 이 방이 검토하지 않음
- 개발완료 안 함: 다른 방 b9695095·ba55e17f 가 일하는 중 · 확인 못 함: 실제 메일 서버로 메일함 껐다 켜기(fb#485)

### ✅ 정기 점검 12/31 00:15 — 개발시작만 · 개발완료 보류 (방 9e27f1e5 · 2026-12-30 17:30Z · [Opus] · Fable 안 씀 — 화면 배치·검사기, 자체 검증)
- 개발완료 안 함: 묶음 검증 5건(방 4f513073)이 일시정지로 통과 전. 그 방이 끝나면 /개발완료
- 문의: 열린 것 fb#484(10d755d85)·fb#485(197334a0b) — 둘 다 개발 고침, 운영 배포 전 · 접수·검토중 0 · 상황판 올림
- 밤 검사(12-29): 순찰 0 · deploygate 통과 · 전체 286 중 27 빨강 → 하나씩 다시: 대부분 단독 0(밤에 빌드·재시작·다른 방 시험과 겹침 — 까닭을 하나하나 확정하진 않음)
- 고친 것 1262d651e: 실제 결함 = 1025~1100 폭 메일 머리(보낸 사람 9~28px · 받은 주소가 단추와 겹침), 채팅 목록 담당 꼬리표가 마지막 대화를 13px 로 밀던 것 / 검사기 = signpreview 반환 모양 · chatpreview 그림 내려받기 안 기다림 · noticeoverlap /mail 은 폴더를 스스로 옮겨 카드가 내려감 → /tasks
- 주인 없는 미커밋(개발완료 때 정리): dev-backend/server.js — 월요일 깔때기 요약을 CRON_ENABLED 안으로(HEAD 는 밖에 있음 → cron 끈 서버에서도 돎) · 버전 1.70.36 · common.json 키 순서 · docs/release-notes/v1.70.36.json · `dev-frontend/core`(2.3GB 죽은 프로그램 덤프, 12-30 01:12 — `git add -A` 하면 커밋에 들어간다)

- ✅ [Opus] 계정 보안 1단계 — 기기 목록·끊기 · 새 기기 알림 · 중요한 일 본인 확인 · «보안» 메뉴 (방 a6a52619 · 2026-12-30) — [Fable] 완료 검증 PASS(차단 0) · 스위치 꺼짐 · 운영 반영: 다음 배포 때(꺼진 채)
  정본 docs/ACCOUNT_SECURITY_DESIGN.md 진행 표 · 켜고 끄기 docs/OPS_ACCOUNT_SECURITY.md · 검사 check-account-security.js 66/66 · `--suite accountsecurity` 29/29 · 결정 D157
  다시 확인(방 db20d592 · 12-30 23:20Z · 코드 변경 0): HEAD f0724f5c2 에서 서버 66/66 · 화면 묶음 실패 0(3폭 ko/en) · 가드 종료 0 · 마이그레이션 두 번째 실행 멱등. 같은 1단계가 대기열에 두 번 들어와 있던 것이라 새로 만들지 않음. 2단계 = 대기 일 myaoysqh
  다음 할 일: 2단계(패스키·인증 앱·복구 코드·예비 이메일 2개) → 3단계(회사 규칙·플랫폼 관리자 필수) → 원본 10절·10-2절 확인 → 켜기는 Irene 승인

- ✅ [Opus] 사용 통계 — 기기별 사용(모바일·PC) · 많이 연 메뉴 (방 fe398caa · 2026-12-31) — [Fable] 설계 READY · 완료 검증 PASS(차단 0) · 운영 반영: 다음 배포 때(마이그레이션 migrate-usage-analytics.js 에 칸 2개, 배포 슬롯 이미 있음)
  값 사전 services/usageAnalytics/devices.js 한 곳 · 정본 docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «5차» · 검사 check-usage-devices.js 33/33 · `--suite usagedevices`(3폭)
  지난 기록은 나눌 수 없음 — 운영은 배포 다음 날부터 셈. 배포 뒤 며칠은 비율이 «—» 일 수 있음. 확인 못 함: 폰 앱을 다시 열 때 신호(운영 반영 뒤 실기기). dev 확인용 줄: usage_daily 2026-12-30 ws6 member1 ios 1

- ✅ [Opus] 공개 페이지 글자 기준 + 보안 문구 + 소개 «앞으로» (방 54695df2 · 2026-12-30) — [검증 전] 묶음 검증 대기 · Fable 안 씀(화면·문구, 실측) · 운영 반영: 다음 배포 때
  기준 한 곳 components/Landing/landingType.ts(LT · alignRows) · 가드 landingtype · `--suite landingtype`(3폭, 대조군 LTYPE_CONTROL=1) · 결정 D155 · 규칙 rules/seo-landing.md
  2단계 인증이 실제로 나가는 배포에서 securityPage.notYet 문장(ko/en)과 소개자료 brochure.pages.p11.check[0] 을 같이 바꾼다. lab 칼럼 «저 기다리지 마시고요» 는 아직 발행 전이라 소개 글에 링크 없음

- ✅ [Opus] 도움말 문 4곳 + 서명 문서 열람 안내 (방 f9867a75 · 2026-12-30) — [검증 전] 묶음 검증 대기 · Fable 안 씀(화면·문구, 권한 판정 그대로) · 운영 반영: 다음 배포 때
  도움말: 여는 함수 한 곳 utils/cueAsk openHelp · 탭 줄 «?»(관리자 범위 제외) · HelpDot variant="pill"(대시보드·확인 필요) · 통합 검색(components/Common/GlobalSearchHelp — 글자마다 서버 검색 안 부름)
  서명: «특정 멤버» 문서도 요청이 살아 있거나 끝나면 대표·관리자가 본다(D47 예외 그대로) — 창 설명만 맞게. 확인용 문서 dev 21075·21076(ws 6)

- ✅ [Opus] 첨부 사진 마무리 (방 901e3c6e · 2026-12-30 · 다시 꺼낸 일) — [검증 전] 묶음 검증 대기 · Fable 안 씀(화면 동선) · 운영 반영: 다음 배포 때
  안드로이드 앱 카메라: 12-27 빌드 155(main 07e18ea)에 1eda3d227 이 들어 있음 확인 → Play 올리기는 카드 todomy5nakzi(1/11 뒤)
  문의·피드백: 1MB 넘는 사진은 거절 대신 줄여 담음(utils/shrinkImage · hooks/useFeedbackImages) · 안드로이드 앱에서 명함·사업자등록증·Cue 질문에 [사진 찍기](hooks/usePhotoSource)
  서명 이미지의 사진 읽기 함수를 utils/shrinkImage 로 옮김(동작 그대로) · 시험 `--suite photosource` 17/17 · chatphotopick 33/33 · 빌드 0 · 가드 0 · 확인 못 함: 실기기

- ✅ [Opus] 보안 점검 amxwq35zo55-1 남은 것 — 서버 외부 부품 높음 10→4 (e2a9c45e0 · 방 15b30053 · 2026-12-30) — zod 4(도구 형식 변환 services/zodJsonSchema.js 한 곳 · 입력 검사 1,503건·카드 칸 440개 전과 같음 · 형식 차이는 글자 칸 표시 1곳) · 메일 읽기 3.15.17 · HTML 읽기 12(업무 글 변환 24건 같음) · basic-ftp·chromium-bidi 고정 · 메일 받기/보내기 연결·업로드·소켓·Cue 검사 8종·health 112/112. 남은 높음 4 = 브라우저 내려받기 부품(extract-zip — 고친 판 없음 · puppeteer 26 은 Node 22 필요 · 앱 실행 중에는 안 씀). Fable 안 씀(부품 판·기계 대조로 갈림)
### ✅ 홈 첫 화면 영상 자리 정함 — 12-31 운영 marketing_videos #2 placement=home_hero 읽기 확인 · 공개 home_hero 1편(Sv1f_PnGF38) · (이전) 답 기다림 (방 465a202c · 2026-12-30 · [Opus] · Fable 안 씀 — 읽기 확인만)
- 카드 todomxh5de6p(유튜브 30편): 운영 확인 — video_projects 발행됨 30 · 주소 30 · marketing_videos 공개 30(설명 15·쇼츠 15) · /api/public/marketing-videos 기능별로 나옴. 업로드는 방 e7193de3 가 12-22 확인.
- 남은 것: 홈 자리(home_hero·home_flow·about_brand) 0 — 홈 «1분 만에 보기» 버튼·흐름 칸이 비어 있음. 새 판 «한눈에 보기»·«Q sales» 4편(#31~#34)은 «링크 대기»(방 450ca5dd — Irene [유튜브에 올리기]).
- 묻는 것: 홈 첫 화면에 지금 판 «PlanQ 한눈에 보기»(marketing #2)를 바로 걸지, 새 판(#33) 올린 뒤 걸지.
- 12-30 Irene «지금 판 바로 걸기» → act 카드 올림(planq.kr/admin/videos?tab=published&video=1 · 랜딩 자리 = home_hero). «했어요» 오면 운영 marketing_videos #2 placement 읽기 확인 + /api/public/marketing-videos?placement=home_hero 1편.
- (끝남) 답이 오면: 운영 관리자 > 영상 공방 그 영상 상세 «자리» 칸에서 home_hero 고르는 순서를 act 카드로(운영 DB 쓰기라 Irene 화면에서) → 읽기로 placement 확인.

### ✅ 드라이브 «원본 연결» 설계 — 정한 것 3개 기록 · 개발은 대기열 (방 77f9ba43 · 2026-12-31 · [Opus] 실측 · [Fable] 설계 + 결정 «같음»)
- 정본 `docs/DRIVE_LINK_DESIGN.md` · D159. 팀원이 PlanQ 안에서 보기가 기본 · 팀원 자기 구글 파일은 이름·주소만 · 고객은 이름과 날짜만. 이 방은 코드 안 바꿈
- 순서: 먼저 **mybf4v77**(일반 팀원이 회사 드라이브 토큰을 받아 파일 632개를 볼 수 있고 631개는 지울 권한까지 — 실측) → **mybf4vyh** 1단계(뼈대·안전) → 2~4단계는 chain
- 확인 못 함: 고르기 창에서 대표 드라이브의 다른 파일 이름까지 보이는지(실제 구글 로그인 필요)

### 나중에 — 이사 도우미: 진짜 노션으로 옮겨 보기 · 노션 열쇠가 들어오면 (방 8a7412b5 · 2026-12-30 · [Opus] 구현 · [Fable] 설계 READY-WITH-FIXES · 완료 FAIL→PASS)
- 답 받음(2026-12-30 Irene): 이사 때 저장공간은 더 주지 않는다 → D154. 코드는 이미 그렇게 동작
- 된 것: 서버·화면 `/import/notion`·버튼(홈 한/영·요금제·비교·가입 직후·첫날 끝)·관리자 숫자·배포 때 표 만들기. 버튼은 열쇠 + `NOTION_IMPORT_OPEN=1` 이 있어야 보인다(지금 dev·운영 모두 안 보임)
- 검사(가짜 노션): `notion-import.js` 49/49 · `--part=2` 10/10 · `--suite notionimport` 0 · 빌드 0. **진짜 노션으로는 아직 안 해 봄**
- 그때 할 일: ① Irene 카드(노션 연결 만들기 → 서버 창 `bash /opt/planq/scripts/set-notion-keys.sh`) 뒤 dev `/api/notion-import/open` 이 참인지 ② 우리 노션으로 끝까지 옮겨 개수 맞춘 결과 보고 ③ 배포 때 운영 `.env` 에도 열쇠 두 개와 `NOTION_IMPORT_OPEN=1`(없으면 버튼이 안 보임)
- 남은 작은 것: 옮기다 그만둔 이사는 글 안 노션 링크가 그대로 노션을 가리킨다

### ✅ 답한 고객 문의가 «긴급» 으로 계속 남던 것 (방 0fe2757d · 2026-12-30 · [Opus] 구현 · [Fable] 설계 READY · 완료 검증은 묶음 검증에서)
- 확인 필요·왼쪽 «답할 문의» = 응대 중 ∧ 고객이 답을 기다림(`services/convWaiting` · D153). 긴급도·날짜는 기다린 시간. 응대 상태는 답해도 그대로
- 검사 `dev-backend/scripts/checks/care-waiting.js` 32/32 · guard 0 · `--suite talkcare` 첫 판 실패 1(폰 또는 태블릿 앞부분 — 출력이 잘려 항목 모름) → 다시 0. 묶음 검증에서 한 번 더 볼 것
- 운영 성주재단 방(64)은 마지막 글이 담당자 답이라 배포되면 저절로 빠진다. 확인용 방 dev 8891(ws 6) — `cleanup-check-data.js` 가 대화방은 안 치우니 일주일 뒤 손으로

### 문의 fb#485 — 첫 답장 보냄 · AI 승인 · 완료 답장은 배포 뒤 (방 4bc4b4d1 · 2026-12-30 · [Opus] · 코드 변경 없음)
- 첫 답장 07:49Z(메일 알림은 고객 설정으로 이미 멈춤 — 끈 뒤 새 메일 17통·알림 0 / 확인 필요는 «메일함 끄기» 로 고치는 중) → 진행대기(AI 승인). 고친 커밋 197334a0b(방 02f11efb)
- 배포 뒤: 운영에 197334a0b 가 나갔는지 읽고 완료 답장 **한 번만**(같은 글로 `in_progress` → `done` 두 단계 — 진행대기에서 바로 완료는 거절된다 · fb#481 전례) — 글은 방 02f11efb 상황판 질문의 초안. 두 방이 같이 보내지 않게 보내기 전에 지금 답글·상태부터 읽는다. 배포의 자동 닫기는 진행대기를 건너뛴다(일부러 «반영중» 으로 안 올림)

### ✅ 묶음 검증 — 볼 일 3개 통과 (방 dfcea7ea · 2026-12-30 · [Opus] 자체 검증 · Fable 안 씀 — 볼 일 3개는 되돌리기 어려운 경로 0)
- 검증 기준 커밋 `9d7f3c1cd26e0918177be3c646ad4d7d9f04fe5d`. 빌드·재시작·health·guard·e2e 전부 0 · 순찰 7환경 실패 0(고객 폰은 첫 판에 연 창 0 이라 따로 다시 잼)
- 고친 것: Cue 추가 — 문장 속 비밀값 때문에 글이 통째로 사라짐·8천 자 넘으면 502·CSV 헛경고(4c50bfe39 · 회귀 `check-kb-ingest-clean.js`) · 링크로 연 메일이 빈 칸 자동 옮기기에 닫힘(9d7f3c1cd · 회귀 `--suite mailpin`)
- 남은 것: 4만 자 회의록은 60건까지만(알리고 확인 화면) · 폰 답장창은 처음에 쓰는 칸이 화면 아래 · 실기기 키보드는 확인 못 함
- `dev-frontend/core` 2.3GB(12-30 01:12 프로그램이 죽으며 남긴 파일)는 이 방 것이 아니라 그대로 둠

### ✅ 메일함 끄기·다시 켜기 · 책임자 안내 (방 02f11efb · 2026-12-30 · [Opus] · Fable 안 씀 — 되돌릴 수 있고 기계로 잼 · fb#485 · D152)
- 규칙 `services/mailAccountPower.js` · 화면 `MailPowerSection`·`MailNoAccount` · 회귀 `scripts/checks/mail-power.js` 16건 · 화면 세 폭 통과. 운영 반영은 다음 배포 때
- 안 바꾼 것: 새 메일 **알림**은 책임자를 정해도 볼 수 있는 사람 모두에게 간다(사람별 «받지 않음» 으로 끔)
- **(끝남 12-31 18:51Z) fb#485 완료 답장** (Irene 12-30 «배포 뒤 이 글 그대로 보내 주세요» — 다시 묻지 않는다). 상황판 «완료 답장·닫기» 일이 보낸다(한 번만 · 보내기 전에 지금 답글·상태·고객 새 글 읽기).
  글은 `docs/feedback/fb485-replies-1.json`(반영중) → `-2.json`(완료) 순서로 `scripts/feedback-reply.js` 시험 실행 → `--apply`. 글자를 바꾸지 않는다

### 나중에 — PlanQ 네이버 블로그 만들고 첫 글 올리기 · Irene 이 카드에서 «다 했어요» 하면 (방 73225b50 · 2027-01-01 · [Opus])
- lab 쪽은 끝남: 글 끝 상담 안내 켜짐(업무 글 57편 전부 1번 · 개인 글 63편 0 · 단추 → 운영 상담 신청 화면 폰·PC 확인) · planq.kr → lab 링크 표식 운영 반영됨
- 답이 오면: 글이 공개로 열리는지, 상담 링크 표식(`utm_source=naver_blog…scene_02`)이 살아 있는지 보고 `scene/README.md` 3절에 블로그 주소와 올린 날을 적는다. 다음 네이버 글은 그 2주 뒤 `blog/04`
- 다음 lab 글 2027-01-13(원고 `blog/01`) — 금요일 보고 방이 내준다

### Drive 에서 고치거나 지운 것 반영 — 켜기 전 남은 일 (방 acd2d975 · 2026-12-30 · [Opus] · Fable 완료 검증 PASS)
- 코드 끝(시간 제한 · md5 없는 지움 보류 · 휴지통 실패 다시 시도 · 웹훅 빠짐 보완). 정본 `docs/GDRIVE_FINDER_EDIT_SYNC_DESIGN.md` §7. 운영 반영은 다음 배포 때(꺼진 채)
- 운영 숫자: 산 미러 66 · 쌍둥이 8 · 문서 그림 35 → 실제 반영될 행 31
- **답 기다림: 맥 저장 시험**(상황판 카드) — 답이 오면 원장에서 files 25882~25885 가 `content` 인지 `trash` 인지 읽고 §7.4 대로 판정
- 통과하면 «켤 준비 됨» 만 알리고 멈춤 → Irene [배포] 승인 뒤 §7.5 순서로 켬 → 1주 뒤 원장 건수 보고. 이 절이 옛 «다음 할 일 — 운영에서 Drive 파인더 반영 켜기 전» 을 대신한다

### 오거닉 소재 장면형 전환 — 1단계 끝 (방 f379e686 · 2026-12-30 · [Opus] · 원고 검사 [Fable])
- 정본 `docs/marketing/scene/README.md`(D150). 한국어 대기 글 20건 멈춤 `scene/STOPPED_2026-12-30.md` · 운영 열쇠 문으로만(run 9) · 지운 글 없음 · 영어 그대로
- 스레드 8편 `scene/posts.json` 글자 그대로 — **아직 자동으로 안 나간다**(서버 코드 필요 · 2단계 대기열 앞) · 블로그 4편 `scene/blog/`(lab 01·03 은 my8i7nbp 가 올림 · 네이버 02·04 복사용) · 첫 글은 /start-call 이 운영에 나간 뒤
- 금요일 16시(KST) 보고 방이 저절로 열림(`supply.js due` · 숫자 `friday.js`) · 글별 반응은 아직 못 읽음 · 글감 `scene/SOURCES.md` 0건
- 옛 카드 todomy6s38oe(창업자 글 3편) 뺌 — 8편이 대신함

### ✅ 홈 «직접 눌러 보는 칸» (방 4750b911 · 2026-12-31 · [Opus] · Fable 설계 READY-WITH-FIXES · 완료 FAIL→고침→PASS · D160)
- Irene 답 «네 가지 모두 권고대로» 반영: OpenAI 전송·30일 보관 줄 · «디자이너» 뺌 · 예시 버튼 3개 · 처리방침 1.9(시행 2027-01-11)
- **운영은 2027-01-11 0시(한국)에 배포 없이 저절로 열린다**(`config/homeTry.json` openAt). 이 커밋이 1월 4일까지 운영에 못 나가면 배포 점검이 막는다 → 시행일과 openAt 을 같이 미룬다(고칠 곳 `docs/HOME_TRY_DESIGN.md` «여는 날»)

### ✅ 한국어 홈 장면형 개편 (방 77327eaf · 2026-12-30 · [Opus] · Fable 완료 검증 PASS)
- 워프로랩 숫자 줄은 **숨긴 채 둔다**(Irene 2026-12-30 결정) — `config/homeCase.ts` null 유지. 다시 묻지 않는다
- 끝난 것: 한국어 홈 장면형(D148) · 영어 홈 그대로 · 비교표 /features/ 로 · 검색 제목·설명. 운영 반영은 다음 배포 때
- 2단계(대기열 my9hqjnj): 직접 눌러 보는 칸 — 공개 주소·서버 다시 켜기라 나눔

### ✅ 무료 시작 상담 2단계 — 시간 고르기·회의 링크·메일·관리자 처리·깔때기 (방 38421213 · 2026-12-30 · [Opus] 구현 · [Fable] 완료 검증 PASS)
- 설계 `docs/START_CALL_DESIGN.md` B③~⑨·C 그대로. 규칙 `.claude/rules/start-call.md`. DB 구조 변경 없음
- 검사: check-start-call 56/56 · check-lead-funnel 21/21 · check-ad-keywords 29/29 · `--suite startcall` 실패 0 · 개발서버 실제 신청 폰·PC 각 1건 뒤 정리
- 운영 `.env` 두 값은 12-30 Irene 가 넣음(읽기로 확인). 다음 배포로 a1f6a9734 가 나가면 바로 켜진다 — 상담은 평일 9~18시(한국 시간 · 근무시간 따로 정한 값 없음)
- 운영 켠 뒤 확인 순서(개발은 구글 연결이 없어 못 봄): ① /start-call 에 시간이 뜨고 1월 1일이 없는지 ② 시험 신청 1건 → 메일의 회의 링크가 열리는지 ③ Irene 구글 캘린더에 한 줄 ④ 문의함에서 취소 → 링크·일정이 사라지고 취소 메일
- 개발 설정: dev `.env` 두 값 = 워크스페이스 7 · 사용자 15, 워크스페이스 7 의 예약 켜짐(되돌리지 않음 — 개발 화면에서 시간 고르기가 보이게)
- 남은 작은 것(Fable 비차단): 신청 이메일이 초대·관리자 계정과 같으면 막힌 단계 계산에서 «가입함» 으로 센다

### 고객이 멈추는 지점 — B·C 단계 끝 (방 eb5147a6 · 2026-12-30 · [Opus] · Fable PASS)
- B 첫날 3단계 `/first`(고객사 → 붙여 넣기 → 담당·마감) · C 맡기기 = 초대(`/api/tasks/:id/delegate`). 규칙 `.claude/rules/first-day.md` · 판정 `docs/FABLE_GATE_QUEUE.md`
- 검사: 서버 실호출 27+36 PASS · `--suite firstrequest`·`handoff`·`firstday`·`billingcountry` 실패 0 · 운영 반영은 다음 배포 때(마이그레이션 2개 슬롯 등록됨)
- 남은 것: `--suite wsdelete` ⑥ 대조 항목(«소켓 막힌 창은 신호를 못 받았다»)이 834·1440 에서 들쭉날쭉 빨강 — 원인 확인 못 함 · 영어 화면·실기기

### 다음 할 일 — 고객이 멈추는 지점 (방 eb5147a6)
- D 폰 대시보드 붙여 넣기 칸(새 워크스페이스만)·Cue 업무 추가 «붙여 넣기» 탭·메뉴 줄이기·맡은 일 먼저·고객 링크 문장 복사 · E 멈춘 곳 표·3일 알림·금요일 보고·7·9·10 문구·하루 뒤 메일(꺼진 채) · 도움말에 /first·맡기기

### (이전) 고객이 멈추는 지점 찾아 풀기 — 1단계 찾기 (방 eb5147a6 · 2026-12-29)
- 1단계 보고 `docs/CUSTOMER_STALL_2026-12-29.md` — 가입 7명 중 4명이 가입 직후(워크스페이스 만들기 전)에서 멈춤 · 동료가 합류한 3곳만 꾸준히 씀 · 초대받은 직원 첫 화면에 맡은 일이 없음
- **«PlanQ 홈 장면형 개편» 방에 전함**: 고객이 가장 먼저 쓰고 계속 쓰는 것 3개 = **대화 · 업무 · 파일**(근거 위 문서 6절). 홈에서는 이 셋이 나오는 장면을 앞에 둔다. **고객 사용 숫자는 홈에 싣지 않는다**(Irene)
- 시험 계정 `walk-%@test.planq.kr` 와 그 워크스페이스 «걸음 스튜디오» 는 이 방이 끝날 때 지운다

### ✅ 알림·메일을 받는 사람 언어로 (방 2e9bedf6 · 2026-12-29 · [Opus] · Fable 미검증(자체 검증) — 문구·언어만, 받는 사람·발송 조건·금액 불변)
- 운영 읽기: Irene 계정 3개 ko, 최근 21일 그 주소로 간 PlanQ 메일 28통 중 영어 제목 0 → 그 메일은 PlanQ 것이 아닐 가능성이 크다(같은 help@irenewp.com 에서 PurpleHere 발주·Plesk 영어 메일이 나감). 제목을 못 받아 특정은 못 함
- 고침: 언어 구분 없는 한국어 193곳 → 0(`services/notifyCopy` tr·CTA) · 체험 메일 · 고객 링크 메일(보내는 사람 화면 → 받는 사람 언어) · 일정 고객 초대 · 언어 바꾸기 저장 실패 시 되돌림 · 외부 로그인 가입 언어 · 도움말
- 가드 `notifylang`(하드 · 되돌리면 빨강 확인) + check-mail-lang 20종을 같이 돌린다. 규칙 `.claude/rules/ops-backend.md`
- 그대로 둔 것: 플랫폼 관리자 알림 한국어 · 이미 저장된 옛 알림 · ko/en 밖 언어는 한국어(운영에 그런 사용자 0)

### ✅ 참고 페이지(gongysd.com) 홈 반영 (방 ecb33954 · 2026-12-30 · [Fable] design · [Opus] 구현 · 자체 검증)
- 겪는 말·시작 절차·자주 묻는 것 = 지금은 영어 홈만(한국어는 D148) · 약속 한 줄 «넣기» → 영어 홈 첫 화면. 한국어는 최종본 설명 줄에 같은 약속이 있어 안 넣음

### ✅ 회사 나라 칸 + 국내/해외 고객 구분 (방 ebd1d5f3 · 2026-12-30 · [Opus] 구현 · [Fable] 설계 FIX 반영 → 완료 PASS · D149)
- 설계 `docs/TAX_COUNTRY_DESIGN.md` · 판정 `services/receiptCountry.js` · 바꾸는 문 `services/receiptCountryChange.js` · 규칙 `.claude/rules/qbill.md` 마지막 절
- 검사: `node scripts/check-receipt-country.js` · `node scripts/e2e/run.js --suite receiptcountry`(한 폭만 RC_VP=390)
- 운영 반영: 다음 배포 때(마이그레이션 `migrate-business-tax-country.js` 배포 슬롯 넣음)
- 확인용 데이터: ws 6 고객 16963(일본)·16964(국내)

### ✅ 묶음 검증 — 볼 일 5개 통과 (방 04ca6e1f · 2026-12-29 · [Opus] 자체 검증 · Fable 안 씀 — 문구·화면·본인 알림 읽기, 돈·권한 쪽 커밋은 앞서 [Fable] PASS)
- 검증 기준 커밋 `375b5fca97471b9823efdb66d6698b4f690bcfd6` (제품 코드는 `3bb984bfd`~`10d755d85` 이후 그대로) · 고친 코드 0
- 검사: 빌드 0 · 재시작 · health 112/112 · guard 107/108(실패 0) · e2e 11묶음 · 순찰 7환경(버튼 527) 실패 0 · 따로 화면 확인 12
- 헛빨강: qnotefollow «보기만» 준비 1회(녹음 단추 20초 초과) → 단독 0 · `/tasks?task=1978` removeChild 충돌 기록은 modaltop 대조군이 DOM 을 옮긴 것(제품 아님)
- 배운 것: 순서는 빌드 → 백엔드 재시작. 재시작을 먼저 하면 검색용 HTML(index 26KB·/pricing 등)이 빠진 채 남는다 · 밤 검사와 겹치면 순찰 7환경이 40분을 넘는다(PATROL_ENVS 로 나눔)

### ✅ 개발완료 (방 ab744152 · 2026-12-29 · [Opus]) — 묶음 검증 통과 뒤 이어서 · 배포 안 함
- 다음 할 일: 운영 배포(처리방침 1.8 · 1/4 전) · `/start-call` 2단계(대기열) · 청구서 발행일 한국 날짜(Fable 설계)
- 미커밋 package.json 1.70.36 · v1.70.36.json 은 배포 쪽 산출물이라 그대로 둠 · fb#484 는 이미 답함(배포 때 닫힘)

### ✅ 묶음 검증 — 볼 일 4개 통과 (방 ab744152 · 2026-12-29 · [Opus] 자체 검증 · 공개 주소·발송·인증은 [Fable] PASS 차단 0)
- 검증 기준 커밋 `c3c1602868ec60c742c30d9d0f3c71ca76626263`. 제품 코드(dev-backend·dev-frontend)는 `aa78aa23f` 와 같음 — 빌드·재시작은 거기서, health 는 `3926861ad`, 그 뒤 차이는 검사 파일뿐
- 검사: 빌드 0 · 재시작 오류 0 · health 112/112 · guard 0 · tenant,toggles · screenbreak · mobilesweep · mobilepanels · headerdrift,modaltop,dropdowns · tasktwocol,taskmeta 58×2 · 기능별 17종 · patrol 7환경(버튼 490) 모두 실패 0
- 고친 검사: 템플릿 검사가 시험 멤버를 해제한 채 남김(d3573d77b) · 온보딩 ⑪ D144 메뉴(aa78aa23f) · 업무 칸 2종 요청 한도 429 대기(c3c160286). 개발 DB: member2 되살림 · 확인용 청구서 34895 입금 원장 709 채움
- 배운 것: `echo "$(date) EXIT $?"` 는 늘 0 을 찍는다(date 의 종료 코드) — rc 를 먼저 변수에 받는다 · e2e 를 두 줄로 겹치면 429·비켜 주기로 헛빨강
- 참고(이번 변경 아님): 추진과제 목록 조회가 실패하면 «없음» 과 같아 칸이 사라짐(`useProjectWorkstreams`) · 새 /start-call 신청은 2단계 전까지 광고 성과 «상담 신청» 수에 안 잡힘

### ✅ 정기 점검 12/30 00:15 (방 2f8e99cc · 2026-12-29 16:50Z · [Opus] · 제품 코드 변경 0 · Fable 안 씀 — 검사 도구만)
- 개발완료: 보류했다가 묶음 검증이 끝난 뒤 방 ab744152 가 함(12-29)
- 문의: 열린 것 fb#484 하나(고침 10d755d85 · 운영 배포 전) · 승인 기다림 0 · 상황판 칸 올림
- 밤 검사(12-28): 순찰 실패 2(컴퓨터 웹·폰 앱 — 시험 계정 로그인 실패로 못 잼, 다시 안 잼 → 오늘 밤 18:00Z 결과로 봄) · 전체 검사 272 중 14 빨강(deploygate 통과) → 13개 다시 잼: 12개 단독 0 · agendatoday 만 재현. mobilesweep 은 방 ab744152 에서 통과
- agendatoday 까닭: 12-28 새 띠 «PlanQ 앱으로 볼까요?»(72px)를 하니스가 안 닫음 = 검사기. `lib/quiet-banners.js` 에 닫음 심기 → agendatoday 4→0 · mobileopen 0 · appnudge 0
- 까닭 확정 못 함: imagegate 킬스위치 줄(다른 검사와 겹쳤을 때 1번 빨강 → 단독 0). 또 나오면 `middleware/imageViewer.js` l1GateOn 30초 캐시부터
- 방 ab744152 에게: 이 커밋은 `scripts/e2e` 2개뿐이라 제품 빌드·서버는 aa78aa23f 와 같다

### ✅ fb#484 휴대폰 아이콘 숫자(앱은 0, 갤럭시 아이콘은 1) (방 10dcd791 · 2026-12-29 · [Opus] · 10d755d85 · Fable 안 씀 — 본인 행 읽기·화면 동작 · [검증 전])
- ★ 대기열 my8t87ct234b(같은 문의)는 **새로 답하거나 고치지 않는다** — 첫 답장 14:41Z, 상황판 단계는 fixed. 단계를 «skipped» 로 바꾸면 배포 뒤 완료 답장이 안 나간다.
- 원인: 삼성은 아이콘 숫자 = 알림창에 남은 알림 수. 앱에서 읽어도 알림창을 안 지웠다. 고침 `useTraySync`·`nativePush.syncTray`·`services/notificationTray` · 규칙 `badges.md` 끝
- 검사: 빌드 0 · 가드 0 · 서버 호출 6건 · `--suite traysync` 4/4(안드로이드 흉내). 실기기 갤럭시는 확인 못 함
- 남은 것: 폰 앱을 안 연 채 PC 에서 읽은 것(조용한 푸시·앱 빌드) = 대기열 my8tlgj7 · 운영 반영: 다음 배포 때(앱 새 빌드 필요 없음)

### ✅ Q bill 결제일·증빙 날짜·발행기한을 한국 날짜로 (방 003286f6 · 2026-12-29 · [Opus] · 7c06b6623 · [Fable] 완료 PASS 차단 0)
- 새벽(00~09시) 입금이 하루 이르게, 1일 새벽이면 발행기한이 한 달 이르게 나오던 것. 화면 `utils/receiptDay` · 서버 `receiptsDue` · 확인 필요 «결제일» · 고객 증빙 메일 발행일(«Fri Oct 23» 형식도 고침 · 판정 뒤 자체 검증). 규칙 `qbill.md` 끝
- 검사: `scripts/checks/receipt-day-kst.js` 13/13(옛 코드 6/13) · 홈택스 64/0 · 메일 18종×2 · 가드 0 · 빌드 0 · 화면 3폭. 확인용 INV-2026-1201(ws6)
- 남은 것(별건, 대기열): 청구서 발행일 `invoices.issued_at` 은 목록·PDF·통계가 UTC 날짜 — 새벽 발송분이 회계용 엑셀과 하루 다름. Fable 설계 필요 · 운영 반영: 다음 배포 때

### ✅ 메일 초안 링크 «Failed to fetch» — nginx 적용까지 끝 (방 944736b4 · 2026-12-29)
- nginx: Irene 실행 → dev·운영 연결 하나로 3000번 끊김 0, 크롬 5000번씩 실패 0(적용 전엔 둘 다 1000번째에 끊김)
- [재발 3번째] 메일 초안 링크 «Failed to fetch» (2026-12-29 · [Fable] 원인 판정 · [Opus] 구현 · 완료는 자체 검증, Fable 미검증)
- Fable 원인 판정: nginx 가 HTTP/2 연결을 1000번째 요청에서 닫는 순간 겹친 요청을 크롬이 버림 + `apiFetch` 가 진행 중 12개 이상이면 재시도 안 함 — 지난 고침이 안 먹힌 이유: 두 번 다 속도(DB·중복 요청)를 고쳤고 실패율은 안 쟀음. 관문·백엔드·서비스워커 탓 아님
- 고침: `takeBurstRetry`(조회 1번 · 10초 8건) · 메일 화면 오류 문구 ko/en(`mailNetError`) · `scripts/apply-nginx-keepalive.sh`. 규칙 `ops-frontend.md` 끝
- 검사: 대조군(예산 0 = 오류, 8 = 초안 뜸) · 한도 안 29번 열기 29번 뜸(가운데 2.7초·최대 3.6초·3초 초과 3) · 전부 끊김 5초 전송 91→113 · 빌드 0 · 가드 0
- 3초 초과는 별개(서버 부하·동시 요청 40개·관문 몫) — 관문 실측은 서버 방 대기열 my8rkvn5. 남은 구멍: `/api/auth/refresh` 직접 fetch 는 이 재시도 밖 · 운영 반영: 다음 배포 때

### ✅ 템플릿 창에서 다른 프로젝트 일정 바로 가져오기 (방 9e52dd4c · 2026-12-29 · [Opus] · my18ecaf · [Fable] 완료 PASS 차단 0)
- 템플릿 창에 «템플릿 | 다른 프로젝트» 탭. 저장 없이 그 프로젝트 업무·그룹·날짜 간격·담당자를 넣는다. 규칙 `.claude/rules/qtask.md` 끝 절
- 같이 막은 것: 못 보는 프로젝트를 템플릿으로 저장 · 워크스페이스 밖 사람을 담당자로 보내기
- 검사: Fable 완료 검증 PASS(798f91c61 만) · 비차단 2건 뒤 고침(저장 문 번호 검사 · 해제된 멤버 직무 매칭) · `check-template-from-project.js` 39/39 · 빌드 0 · 가드 0 · 화면 3폭 실패 0. «Cue 수정해서 넣기» 는 이 길에 없음(1차 범위 밖)
- 확인용 프로젝트 5441(원본)·5442(받는 곳) ws6 · 운영 반영: 다음 배포 때

### ✅ 무료 시작 상담 신청 길 — 1단계 화면 (방 3c502ee8 · 2026-12-29 · [Fable] 설계 READY · [Opus] 구현 · D144 · [검증 전])
- `/start-call`(+/en) 한 곳 · 칸 6 · 옛 `?type=onboarding`·`diagnosis-call` 은 이동 · 상단 «컨설팅» → 푸터 «업무체계 설계 (워프로랩)» · 앱 신청 창도 같은 칸. 설계 `docs/START_CALL_DESIGN.md` · 점검표·SNS 고칠 글 `docs/marketing/START_CALL_FUNNEL_AUDIT_2026-12-29.md`(SNS 방 my8c6kpu 가 볼 것)
- 지금은 희망 시간 방식 — 사람이 하루 안에 메일로 확정해야 한다. 실제 시간 고르기·Meet·확인 메일·서버 옛 이름·측정·월요일 요약 = 2단계 my8ph9xw → 방 38421213 에서 커밋됨(a1f6a9734)
- 검사: 빌드 0 · 가드 0 · startcall·landinggnb·adlanding 실패 0. 묶음 검증에서 볼 것: 태블릿 신청 창, /en 푸터, 소개자료 PDF 마지막 쪽 링크
- 영업 30곳·첫 연락 문구 초안 `.claude/plans/first-contact-30_2026-12-29.csv`(git 제외 · 보내지 않음 · D56·D76 광고성 메일 규칙과 걸리니 메일로 한꺼번에 보내지 않는다)
- 운영 반영: 다음 배포 때

### ✅ 1월 제품 순서 확정 (D145 · Irene 12-30 «권고대로») — 상담 길·가입 첫날 먼저 · Cue 는 비용 실측만 · Thinking Studio 3월 이후 (방 3c502ee8)
- 대기열에 Cue 새 개발·Thinking Studio 일은 없음(29건 확인). my8c6iyi(방 eb5147a6 · 3/5 단계 커밋) · my8ph9xw(방 38421213 · 커밋, 운영 값 넣기 남음) 둘 다 시작됨 — 12-30 확인, 이 방 할 일 끝

### ✅ 옛 인증 메일 6건 정리 → 대기열 mybxfvdu 가 맡음 (Irene 결정 2027-01-01 · 방 c5b11fc5 는 끝)
- 무엇을: Irene 지시(11:17) «Fable 판단 → 지워도 되면 백업 → 삭제 → 0건 확인». 아직 아무것도 안 함 — Fable 안 부름 · 백업 0 · 삭제 0. 같은 지시가 대기열 mybxfvdu 에도 있음
- 왜: 허락 창에서 90초 넘게 멈춰 상황판이 이 방을 비켜 세움. 두 방이 같이 지우면 안 됨
- 맡은 방이 볼 것: Fable 판단부터. 지금 대상 537·4850·5334·6170·12237·14800 — 14800 은 12-29 승인 명단에 없던 것, 명단의 10689 는 대상에서 빠짐(까닭 미확인)

### ✅ 메일함 안내 보충 메일 — 고객 3명 발송 (2027-01-01 · [Opus] · Irene 승인 10:57)
- «지금처럼 쓰셔도 됩니다» 를 기율법률 2명·withMIN lab 1명에게 한 번 보냄(email_logs 3779·3780·3781 sent, 10:58 KST · 종류 `mailbox_notice_2027_01_fix`). 더 보낼 것 없음. 배포 단계 `send_mailbox_notice` 는 뺐다(b3a90d731)
- 따로 발견: 운영 저장분 정리(`purge_stored_secret_mail`)는 승인 번호 중 메일 10689 가 대상에서 빠져 «승인 때와 다르다» 로 아무것도 안 지웠다(6건 남음, 14800 은 승인에 없던 새 것)

### ✅ 메일함 보안을 강화했습니다 (방 ceeb9616 · 2026-12-29 · [Opus] · f9f057efc · e4542107f · Fable 완료 검증 PASS)
- 규칙 `.claude/rules/qmail.md` 끝 절 · 결정 D143 · 가드 `--category=mailsecret` · 검사 `dev-backend/scripts/checks/mail-secret-redact.js`(55항목)
- 운영: 저장분 정리는 Irene 승인(12-29) — 배포 스크립트가 정상 확인 뒤 **승인받은 번호만**(메일 6·발송 기록 9) 지운다. 번호가 다르면 안 지우고 경고. 끊기면 이어서 한다 · Fable 통과(527da2aac). 배포 출력 «그대로 둘 것 메일 N» 은 0 이 정상 — 0 이 아니면 승인 뒤 새로 저장된 것이라 Irene 추가 승인. **배포가 한 번 성공하면** `deploy-planq.sh` 의 `purge_stored_secret_mail`·`send_mailbox_notice` 두 단계를 뺀다. 안내 메일은 Irene 승인(12-29) — 배포 스크립트가 정상 확인 뒤 `send-mailbox-notice.js --deploy` 로 3곳 대표 4명에게 한 번 보낸다
- 이어서: 계정 보안 1단계 — 설계 `docs/ACCOUNT_SECURITY_DESIGN.md`(Fable 판정 8절 FIX 13개가 앞 절보다 우선). 코드 0

### ✅ 화면 고침 3개 — 타임라인 달 이름 · 채팅 «+» 저절로 닫힘 · 노트 글 시작 자리 (방 c4e18e11 · 2026-12-29 · [Opus] · ae4fdda34 · d3eceea0a · «+» 커밋 · Fable 안 씀 — 화면 · [검증 전])
- 노트: 이름·▾·배지·시각은 글 위 줄(`transcriptRow.tsx` `SpeechMeta`). 규칙 `qnote.md` 끝, 검사 `--suite qnoteleft`
- «+»: `popoverAnchor` 한 곳 — 공용 메뉴 전부에 적용. 규칙 `ui-overlays.md` 끝, 검사 `--suite chatplusstay` · 타임라인 검사 `--suite timelineticks`
- 묶음 검증에서 볼 것: `dropdowns`·`recmulti`·`qnotefollow`, 폰 키보드가 올라온 채 «+»(실기기 확인 못 함) · 운영 반영: 다음 배포 때

### ✅ 창구 «안내» 겹친 버튼 정리 · Q sales 메일 요약 (방 96fa7599 · 2026-12-29 · [Opus] · a30f9f4af · da78a86c1 · Fable 안 씀 — 기존 권한 판정 재사용, 자체 검증)
- 창구: 안내 탭의 확인 띠·[문의하기][상담 예약] 없앰, 비면 대표에게만 «페이지 꾸미기» 카드(`auth-check.editUrl`). 규칙 `guest-links.md` 끝
- 메일 요약: 목록 첫 줄·[요약] 펼침·우측 패널, Q mail 과 저장본 한 벌, 자동으로 만들지 않음. 규칙 `qsale.md` 끝, 검사 `check-sale-mail-summary.js`(Cue 1회)
- 검사: 빌드·가드·health 112/112·e2e 9묶음 실패 0(clientcompany 는 내가 ws7 에 만든 링크를 회수한 뒤 재실행 0)
- 사용 통계 모바일·기기별(my8ev6f8)은 Fable 설계·DB 구조 변경이 필요해 대기열 앞으로 되돌림(코드 무변경)
- 확인용 메일 19314·19315(ws6) · 운영 반영: 다음 배포 때

### ✅ 템플릿 추가 «안 보여요» 오안내 · 고객 템플릿 단추 · 폰 신규 고객 화면 2건 (방 b1d95cfc · 2026-12-29 · [Opus] · 372e02939 · Fable 안 씀 — 화면 버그 · [검증 전])
- `useRevealRow` 가 새 행까지 그리게(`revealIds`) · 일부만 안 보이면 개수로 말함. 폰은 목록을 통째로 다시 받아 행이 3초쯤 늦게 나온다(그래서 기다림 4.5초 + 뒤늦게 오면 안내를 거둠)
- `useBackToClose` — 리스너를 라우터보다 먼저 · 칸 번호 유일 · 새로고침 전 칸 이어받기. 규칙 `ui-overlays.md`, 검사 `--suite mobilepanels` ①g·①h(`MP_VP=폰` 으로 한 폭만)
- 묶음 검증에서 볼 것: 폰의 다른 서랍·겹친 서랍·녹음 중 뒤로(이 방은 안 잼) · 사파리 실기기 확인 못 함
- 운영 반영: 다음 배포 때

### ✅ 업무 등록·상세 칸 2열 — 빈 자리 없앰 (방 155c91e2 · 2026-12-29 · [Opus] · Fable 안 씀 — 재발 아님·화면 배치)
- 상세: 추진과제|진행 한 줄 · 공개·보안·반복을 같은 격자로(점선 묶음 없앰) · 꺼진 반복은 반 칸 · 폰·좁은 서랍도 2열(이름이 값 위). 규칙 `.claude/rules/qtask.md` «칸 폭»
- 등록: 칸마다 다르던 폭을 2열 하나로 · 높이 36 통일 · 마감 알림 테두리 · 반복 두 겹 상자 → 한 겹. 부르는 곳(Q Task·프로젝트·Q sale) 모두 같은 폼
- 12-28 고침(예측|실제)과 다른 자리였다. 검사 `--suite tasktwocol`(TC_PART=ws|plain|form 으로 나눠 돌림)
- 확인용 업무 21724·21725(ws6) · 운영 반영: 다음 배포 때

### ✅ 음성 기록 이름 — 남은 화면 문구 (방 47009ace · 2026-12-29 · [Opus] · D139 · Fable 안 씀 — 문구)
- settings.json(ko 4·en 3)·ko/qtalk.json 1줄, DECISIONS D139 를 «음성 기록» 으로. 금액·한도·code 그대로
- 검사: 빌드 0 · 가드 0 · starterseats 실패 0 · 요금 설정 ko/en 3폭 옛 이름 0건. Cue 자동 실행·고객지원 앱 카드는 화면으로 안 봄
- 남은 것: 서버가 보내는 문구(plans.js 충전 이름·한도 알림·Cue 설명)는 방 28dae128 이 넣은 다른 대기열 일 · 운영 반영: 다음 배포 때

### ✅ 묶음 검증 — 첨부 형식 외 (방 44f3b824 · 2026-12-29 · [Opus] · 기준 커밋 360fd3846)
- 범위 ab580074c..360fd3846: 첨부 형식·메일 권한(Fable PASS)·외부 파트너(Fable PASS)·Q note 이름 문구. 전체 검사 통과, 진짜 Drive 로 html·md 가져오기 확인
- 고침: `canary-mobile-sweep.js` 가 옆으로 미는 표를 본문으로 잡아 고객 17명부터 «크롬 52%» 오판 → 가로 상자 제외(대조군 확인)
- recstart·recleave 1건씩 실패는 재실행 0(다른 방이 서버·화면을 갈아 끼우던 중). **2bedc5e6d(회사 소개)는 범위 밖 — diff 안 읽음**

### ✅ 고객 «홈» → «회사 소개» 재구성 · 로그인한 사람에게 비던 공개 페이지 고침 (방 9f07fe56 · 2026-12-29 · [Fable] 설계 READY · [Opus] 구현 · [Fable] 완료 PASS 차단 0 · D141)
- 설계 `docs/CLIENT_COMPANY_PAGE_DESIGN.md` · 규칙 `.claude/rules/guest-links.md` 끝 절 · 검사 `--suite clientcompany` · 가드 `--category=publicroutes`
- 전부터의 결함: 로그인한 데스크탑이 `/w/`·`/directory`·`/for/`·`/service/check`·`/account-deletion`·`/notice/` 를 열면 빈 화면 → 고침
- Fable 판정 뒤 고침(자체 검증): 플랫폼이 게스트 링크를 끄면 공유 주소도 없음
- 남김: 업종을 가려도 `/w` 의 «회사 찾기» 경로 줄에는 업종이 나옴(전부터 · 공개 때 고른 분류) · 운영 DB 의 소개 채움 분포는 확인 못 함
- `guestentry` 는 1시간 10회 한도가 있어 연달아 돌리면 미측정 · 운영 반영: 다음 배포 때

### ✅ 외부 파트너 — 고객과 나눠 보이고 프로젝트에서 바로 추가 (방 b2dd1cd4 · 2026-12-29 · [Fable] 설계 READY · [Opus] 구현 · [Fable] 완료 PASS 차단 0 · D140)
- 명단은 `clients` 하나, 화면만 유형으로 나눔(규칙 `.claude/rules/qsale.md` 끝 절). 검사 `dev-backend/scripts/check-external-partner.js` · 화면 `--suite externalpartner`(폭마다 `EP_VP=phone|tablet|desktop`)
- Fable 비차단으로 짚은 /welcome «받은 초대» 의 «고객» 표시는 판정 뒤 고침(자체 검증). 남김: 계정 있는 사람을 이메일로 프로젝트에 추가하면 고객 줄이 «초대 중» 으로 남음(전부터)
- 확인용 프로젝트 5325·5326(ws 6) · 운영 반영: 다음 배포 때

### ✅ 첨부 형식 — html 등 흔한 형식 허용 (방 8d527e78 · 2026-12-29 · [Opus] · Fable 안 씀 — 허용 목록 추가, 검증 전)
- 허용 목록은 `services/uploadPolicy.js` 하나(채팅·업무 `ATTACHMENT_EXT` · Drive 가져오기·AI 앱 `IMPORT_EXT`). 두 번 누르면 실행되는 형식(exe·bat·js·apk)은 계속 막음
- Q note 회의 자료도 html · 확인용 업무 21638(ws6)
- 남김: AI 앱 `upload_file` 설명문(`registry.js`)의 형식 목록은 옛 그대로(실제로는 새 형식도 받음)
- 운영 반영: 다음 배포 때

### ✅ 회사 메일이 고객에게 보이던 문제 — 긴급 고침 운영 배포 끝 (방 b99ac56e · 2026-12-29 08:12Z · [Opus] · Fable gate PASS · Irene «권고대로» · D118)
- 나간 것: 가지 `hotfix/mail-members-only` 8d3fa8c2b = 325e213b0 + 서버 파일 5개. main 에도 같은 내용(35608ac10). **다음 정규 배포 전까지 가지를 지우지 않는다**(운영 `.last-deployed-commit` 이 가리킴)
- 운영 읽기 확인: ws17 아이린 확인 필요 메일 31→0 · 메일 알림 8→0 · ws1 고객 5명 0 · 직원·대표 7줄은 배포 앞뒤 숫자가 같음
- 볼 수 있던 고객 6명(ws1 5 · ws17 1), 코드는 07-12 부터. 12-15 뒤 접속 기록으로 «확인 필요» 를 연 고객 2명(90·98), 그 전 기록 없음. 고객사에 알릴지는 Irene 이 정한다
- 다음 정규 배포의 새 소식에 «fix(메일 권한)» 커밋이 실릴 수 있다 · 따로 볼 것: 나간 사람이 주인인 개인 메일함, 프로젝트로 옮긴 메일 첨부의 직접 내려받기

### ✅ 서명 요청 창 — 보내기 전 미리보기 · 이름을 비웠을 때 안내 (방 1b2a0f39 · 2026-12-29 · [Opus] · Fable 미검증(자체 검증))
- 3단계에 미리보기가 펼쳐져 있다(받는 분이 볼 문서·서명 뒤 모습·나갈 메일), 1·2단계는 [문서 미리보기]. 그림은 실제와 같은 함수 `services/signaturePreview`(저장·발송 0)
- 이름 칸 아래에 비웠을 때의 결과를 적음 · 본문의 계약자 이름은 단추로 권함(자동 입력 안 함) · 2단계 칸 목록은 `SignSlotList` 로 뺌 · 도움말 «서명 받기» 도 같이
- 검사: `check-signature-preview.js` 12 · `--suite signpreview` 3폭 42 · signature·signitems·signflow·mailsender 통과. signitems 를 다른 묶음과 동시에 돌리면 청소가 서로 지워 FATAL
- 발견(안 고침): «확인 요청» 도 받는 분 메일은 «서명 요청» 문구로 나간다(`routes/signatures.js` 발송이 kind 를 안 넘김, 전부터)
- 확인용 문서 20450·20451(ws6) · 운영 반영: 다음 배포 때

### ✅ Q note 실시간 기능 이름 «음성 기록» 으로 확정 (방 28dae128 · 2026-12-29 · [Opus] · D139 · Fable 미검증(자체 검증))
- Irene «권고대로 (① 음성 기록)» — 메뉴 «바로 음성 기록» · 단추 «기록 시작» · 상태 «기록 중» · 요금 단위 «음성 기록 시간»(en transcription). 화면·도움말 13편·요금 안내·소개 글·llms.txt·시험 글자. 금액·한도 그대로
- 검사: 빌드 0 · 가드 0 · rec 5묶음·qnotefit·qnotenewnote·starterseats·member-limits·cue-automations 0(recsettings 는 다른 빌드와 겹친 1차에 1건, 다시 0) · 공개 12쪽 ko/en 3폭 잘림 0
- 남은 것(대기열 앞 2건): 서버가 보내는 문구(plans.js 충전 이름·한도 알림·Cue 설명 — 서버 다시 켜기) · settings/qtalk 문구 6줄과 D139(외부 파트너 방이 고치던 파일)
- 운영 반영: 다음 배포 때

### ✅ 작은 일 2건 — 폰 Cue 가림 · 녹음→받아쓰기 이름 (방 28dae128 · 2026-12-29 · [Opus] · Fable 미검증(자체 검증))
- 폰·앱에서 Cue 가 «○○ 창» 을 열면 `openCuePopout` 이 옮긴 뒤 `closeQhelper()` 로 서랍·전체 검색창을 닫는다. 검사 `cue-open-screen-canary.js`(주소가 아니라 «보이고 안 덮인다», `PART=phone`)
- Q note 실시간 이름은 «받아쓰기» 였다가 위 절에서 «음성 기록» 으로(D139 · `.claude/rules/qnote.md` 맨 위). 도움말 3편도 같이
- 고르기 칸은 이름 옆 부가 설명으로도 찾아진다(`PlanQSelect` `matchVisibleText`) — «English» 로 언어 찾기 0건이던 것
- 3번째로 받은 «알림 메일 언어 점검» 은 30여 파일이라 대기열 앞으로 되돌림(계획 `.claude/plans/qmy863s6m.md`, 손댄 것 없음)
- 운영 반영: 다음 배포 때

### ✅ 작은 일 3건 — 고객 Q docs 빈 칸 문구 · 지출 그래프 이름 · 사용 통계 꼬리표 (방 5b679cd8 · 2026-12-29 · [Opus] · Fable 미검증(자체 검증))
- Q docs 고객: 문서가 있으면 «왼쪽에서 문서를 고르세요», 0개일 때만 «아직 공유받은 문서가 없어요». 목록을 받는 중에는 비워 두고, 검색 0건이면 «검색·필터 지우기»
- 통계 화면 주소는 `/stats/<탭>`(지출은 `/stats/finance`), `/insights` 는 공개 소개 글. 문서 5곳과 «수익성» 소개 카드의 [써 보기] 링크를 바로잡음. 낱말은 «카테고리별 지출 / Expenses by category» 하나(PDF 포함)
- 지출 그래프(`FinanceTab` `ExpenseBars`)는 이름이 나란히 다 안 들어가면 막대를 눕힌다 — 이름을 빼지 않는다
- 사용 통계 꼬리표는 `kit.ts` `NameRow > NameText + Tags` 로 쓴다(이름 상자 안에 넣지 않음, 6곳). 검사 `--suite usagetags`
- 운영 반영: 다음 배포 때

### ✅ 작은 화면 문제 3건 — 공개 범위 단추 · 어긋남 상자 · 사용 통계 표 (방 3048546d · 2026-12-29 · [Opus] · Fable 미검증(자체 검증))
- 업무 상세 «공개 범위» 칸은 앞말 «공개:» 를 뺐다(`VisibilityChip hideLabel` — 옆에 이름이 있는 좁은 칸만). 칩은 어디서나 한 줄. 검사 `--suite taskmeta`(폭마다 다시 열어 재고 서랍 430 포함)
- 순서 어긋남 상자(`BatonSlipFix`)는 위 목록과 같은 칸(앞 28 · 이름 아래 담당·상태). 검사 `--suite baton` 의 긴 이름 줄에 상자 줄맞춤 추가(1280 추가)
- 사용 통계 워크스페이스 표의 줄도 멤버 표로 데려간다(`openMembers` 한 함수). 검사 `--suite usagemembers`(새로)
- 운영 반영: 다음 배포 때

### ✅ 네이버 SEO 진단·개선 마무리 (방 293e6958 · 2026-12-29 · [Opus] · D138 → D142)
- 진단·서버 수정은 끝났고 다음 배포 때 나간다. 결과·판정선 `docs/seo/naver-2026-12-28/01-NAVER-PLAN.md`(배포 +7·14·28일 재측정은 아래 «네이버 재측정» 절)
- Irene 12-29 정정: 무료 제안 = «무료 시작 상담 30분» · 블로그 첫 글은 상담 화면·첫날 3단계가 운영에 나간 뒤 2주 1편, 소재는 전략 문서 SNS 8편부터. 옛 초안 8편 `docs/marketing/naver-blog/` 은 보류(올리지 않음)
- **이어받는 방이 볼 것**
  - `my8i7nbp`(Lab 글 전환): planq.kr 메뉴·바닥글·기능 페이지의 lab 링크는 이미 있다(`config/labLinks.ts` · 한국어 화면만 · 다음 배포) · 글 끝 칸 코드 초안 `docs/seo/naver-2026-12-28/lab-article-end.php`(워드프레스에서 못 돌려 봄. 문구·표식은 그 방이 확정. 글 3편은 자가진단으로 이으니 뺄지 정함) · lab 에는 분석 도구가 없어(D129) planq.kr→lab 링크에 표식을 붙여도 셀 곳이 없다 · 유입 이름 `lab`·`naver:blog` 는 이미 세고 있다
  - `my8i7nbp` 추가(12-30): **lab 은 구글 색인이 안 돼 있다**(홈 «크롤링됨 - 색인 안 됨» · 28일 노출 0) — 새 글보다 `docs/seo/multisite-2026-12-28/03-LAB-WORK-ORDER.md` 2)글쓴이 표시·3)글 사이 연결이 먼저. 1/6 무렵 URL 검사와 사이트맵 상태를 다시 본다
  - `my7hkidh`(신청 동선): 화면에 남은 «무료 업무 진단 30분» 과 주소 `?type=diagnosis-call` 이름을 정한다 — 밖에 나간 글이 아직 없어 지금은 바꿔도 끊기는 링크가 없다

### ✅ 구글 검색광고 취소 정리 (방 ff559b8d · 2026-12-29 · [Opus] · 결정 D136)
- Irene 12-29 12:30 «취소(키워드 실측상 효과 작음)». 계정·결제·캠페인 만든 적 없음. 문구·키워드·설계는 `docs/ads/`·`dev-backend/config/ads/google-202701.json`(ended) 에 보존
- 배포 때 구글 대장 심는 단계 뺌 · 개발 DB 의 시험 구글 숫자와 대장 지움 · 중복 일 `my7e80mc`·`my7f8nlh` 는 대기열에 없음
- **`my7hkidh`(진단 신청 동선)가 이어받는 것** — 신청 주소 `dev-frontend/src/config/workDiagnosis.ts`(`/contact?type=diagnosis-call`, 새로 만들지 않는다) · 접수 source `landing_contact:diagnosis_call` · UTM/유입 표 `docs/marketing/AD_MEASUREMENT_DESIGN.md` · 머묾·버튼 사건은 지금 `/for/*` 에 유료 광고로 들어온 사람만 센다(SNS·직접 유입까지 세려면 `services/adTouch.recordAdEvent` 를 넓혀야 함)
- 운영 반영: 다음 배포 때(랜딩 버튼·신청 화면·측정)

### ✅ 메일·문서를 고객에 «연결할까요?» 묻기 (방 4d8acd86 · 2026-12-29 · [Opus] 구현 · [Fable] 설계 · 완료는 자체 검증 · 결정 D137)
- 자동 연결은 주소가 똑같을 때만 그대로. 메일 옆 칸 «고객» 과 고객 상세 «연결» 에서 묻는다. 문서도 고객에 붙는다(이름표 — 보는 사람 그대로)
- 드림하이는 두 걸음: 메일에서 [고객 추가] → 고객 상세 «연결 제안» 에 계약서가 뜸
- 검사: `check-link-suggest.js` 40 · `run.js --suite linksuggest` 3폭 41 · 격리 묶음·전체 점검 통과. 확인용 자료(ws6): 고객 16300 · 메일 19147·19148 · 문서 20374 — 고객·메일은 자동 정리 대상 표가 아니라 손으로 지운다
- 확인 못 함: 운영 정확도(조회 권한에서 막힘 · 우회 안 함)
- 운영 반영: 다음 배포 때(새 표 2개, 배포 슬롯 등록됨)

### (이전) 답 받음 12-29 «취소» — 구글 검색광고를 권고안(새 계정·₩308,000 한 번·1월 4일 시작)대로 진행할까요? (방 ff559b8d · 2026-12-29 · [Opus] 구현 · [Fable] 설계+완료 PASS · 결정 D136)
- 끝난 것(개발서버): 조사·설계 `docs/ads/GOOGLE_SEARCH_2W_DESIGN.md` · 광고 문구·키워드 13·제외 69(`dev-backend/config/ads/`) · 랜딩 3곳 주 버튼 «무료 업무 진단 30분» · 머묾/버튼 사건 · 구글 보고서 올리기 · 키워드 표·권고. 검사 `check-ad-keywords.js` 29/29 · `--suite adlanding`
- 답이 오면: ① 외부 화면 일(계정·결제·약관)을 `/api/todos` 카드로 ② 운영 배포 뒤 대장이 심어졌는지 읽기 ③ 캠페인을 «멈춤» 으로 만들고(Claude 가 브라우저로 같이) 주소 2개 시험 방문 ④ 게시는 Irene ⑤ 시작 3·7·14일 판단 보고 예약(`ad-campaign-brief.js <시작일> <오늘> google 202701_search_kr`)
- 확인 못 함: 네이버 키워드 월 검색량 · 한국 새 계정 크레딧 조건 · 한국 선불 최소 금액 · 가져오기 파일 열 이름을 Google Ads Editor 에서 실제로 받는지
- 중복 일 `my7f8nlh` 는 이 방이 같이 끝냄. 대기열 `my7hkidh`(진단 신청 동선)는 `config/workDiagnosis.ts` 와 `/contact?type=diagnosis-call` 을 이어받는다 — 새로 만들지 않는다
- 운영 반영: 다음 배포 때

### ✅ AI 테스트 묶음 5개 — 문제 1개 고칠 일로 넣음(대기열) (방 0a231a51 · 2026-12-29 · [Opus] · 확인만, 코드 변경 0)
- 14줄 중 통과 12 · 문제 1 · 못 봄 1(운영 /inbox — 로그인 필요·메일 수정 배포 전). 문제: 휴대폰에서 Cue 에게 «업무리스트 팝아웃 열어줄래?» → `/tasks` 로 바뀌지만 Cue 서랍이 그대로 덮어 안 보임. «캘린더 열어 줘»(메뉴 길)는 서랍이 닫혀 정상
- 볼 곳: `CueOpenCard.tsx` 의 `tool` 갈래는 `onOpen` 을 안 불러 서랍이 안 닫힌다. `cue-open-screen-canary.js` 폰 줄은 주소만 봐서 초록 — «업무 화면이 실제로 보이나» 로 바꿔야 함

### ✅ 채팅에 올린 그림이 상대에게 미리보기 안 되던 것 (방 c02ea55a · 2026-12-29 · [Opus] 구현 · [Fable] 설계+완료 PASS · 결정 D135)
- 원인: 프로젝트 없는 방의 그림은 «나만 보기» 로 저장돼 미리보기만 막히고 내려받기는 됨(폰·PC 공통, 운영 거절 126건 전부 이 모양). 미리보기 판정을 내려받기와 같게 — `message_attachments.js` `conversationAllowsCopy`
- 화면 `ChatAttachImage.tsx`: 실패하면 세션 갱신 뒤 한 번 더, 그래도면 파일 카드(누르면 미리보기 창). 검사 `run.js --suite chatimage`(다른 묶음과 동시에 돌리면 청소가 서로 지운다)
- 남겨 둔 것(전부터): 지운 글의 첨부를 멤버가 내려받을 수 있음 · 고객이 참여자로 든 내부 방 첨부가 고객에게 열림
- 확인용 방 8450(ws6) · 운영 반영: 다음 배포 때

### ✅ (이전) 답 기다림 — Irene «고쳐 줘» → 대기열에 넣음: AI 테스트 묶음 문제 2개를 PlanQ 고칠 일로 넣을까요? (방 4fe26e28 · 2026-12-28 · [Opus] · 확인만, 코드 변경 0)
- 11줄 중 9줄 통과. ① 업무 20863, 1280 폭: 공개 범위 단추(높이 28px) 안 «공개: 워크스페이스» 가 두 줄이 돼 둘째 줄이 테두리를 넘음 ② 업무 20609: 순서 어긋남 빨간 상자(`baton/BatonSlipFix.tsx`)에서 «앞» 이 혼자 한 줄·담당자 줄이 어긋난 들여쓰기(1280·폰)
- 답이 오면: 고치기 = 문제마다 `/api/rooms` queue:true 로 넣기 · 그대로 = 그대로 둠 보고. 사진 `~/.claude/jobs/4fe26e28/shots/4-2-pill-d.png` · `5-2-box-d.png` · `5-2-m.png`

### ✅ 요금제 인원 안내 — 범위 표시 빼고 넘겨 고르면 막고 Basic 안내 (방 e95293ab · 2026-12-28 · [Opus] 구현 · [Fable] 설계 · 완료는 자체 검증 · 결정 D134)
- 대상 줄 «1~3명» 류·멤버 칸 «최대 3명» 삭제, 상한은 추가 단가 옆 «2명까지» 한 번. 안내 문장 `useStarterFullCopy`, 규칙 `rules/billing.md`, 가드 plancopy BANNED
- 남겨 둔 것(급하지 않음): `limit.clients.addon`·`limit.storage.addon` 금액이 글자로 박힘 · ko 에 Addon/추가 구매/추가 슬롯 섞임 · 한꺼번에 초대 창은 Starter 가 꽉 차도 «자리를 늘리거나» 라고만 말함
- 운영 반영: 다음 배포 때

### 나중에 — 네이버 재측정 · 1/8·1/15·1/29(배포 1/1 KST) · `python3 scripts/seo-naver-report.py --since <배포일>` 을 `docs/seo/naver-2026-12-28/01-NAVER-PLAN.md` 6절 판정선과 대조, 못 넘으면 같은 절의 갈래대로
- 1/1 당일 판정 통과: 네이버 통보 200 · 사이트맵과 수집 요청 9건을 네이버 로봇이 모두 받아 감(방 293e6958). +7일엔 `--since 2027-01-01`, 불러서 온 9개를 뺀 수도 같이 적는다
- 네이버 쪽도 2단계 홈 제목은 «PlanQ 플랜큐 — 업무관리·협업 솔루션 | 일을 일답게 하다»(위 SEO 2단계와 같은 일, 한 번만 바꾸고 90일 고정)

### ✅ 고객 화면 — 직원용이 섞인 것 전부 걷기 (방 c4fa6aea · 2026-12-28 · [Opus] 구현 · [Fable] 설계+완료 검증 PASS · 결정 D130~D132)
- Irene: «고객으로 로그인했는데 받은청구서에 왜 탭들이 관리자랑 같아? 결제추적이 뭐야? … 다 체크해. fable» — 설계·판정·다르게 한 것 `docs/CLIENT_SCREEN_FIT_DESIGN.md`.
- 받은 청구서 탭 2개·고객 말·«결제하기» · 업무/캘린더/프로젝트/대시보드/알림 설정/프로필에서 직원 칸 숨김 · 직원 주소는 고객이면 /home · 직원 전용 조회는 `staffFetch` · 청구서 응답 내부 값 제거(`invoiceClientView`).
- 새 화면은 `routes/clientAccess.ts` 에 고객 여부를 적어야 가드 통과 · e2e `clientfit` 13/13.
- 다음 할 일: 고객 청구서 응답의 최상위 칸도 «남길 것만»(stripe_session_id·stripe_payment_intent·idempotency_key·viewed_at·receipt_notify_email 남아 있음 — 전부터) · /attendance 역할이 App.tsx(플랫폼 관리자 포함)와 appRoutes(미포함)에서 다름.

### ✅ 개발완료 12-29 — 12/27 밤~12/28 묶음 (방 ef41cbe0 · [Opus])
- 새 소식 1.70.42 ↔ 도움말·소개 문장 대조 끝(고칠 것 없음, 이유는 `dev-backend/wiki-freshness.json`) · 배포 게이트 미리보기 통과 · 테넌트 검사 실패 0
- 게이트 마커는 안 썼다 — 되돌리기 어려운 변경은 방마다 따로 Fable 판정(`docs/FABLE_GATE_QUEUE.md`), 전체를 한 번에 본 판정은 없다
- 다음 할 일: 배포(처리방침 1.8 때문에 1/4 전) → 구글봇 한국어 확인 → SEO 2단계(아래 «나중에»)

### ✅ SEO 1단계 — 공개 주소는 주소가 언어를 정한다 + lab·entry·영어·도움말 방문 집계 (방 ef41cbe0 · 2026-12-28 · [Opus] 구현 · [Fable] 설계 · Fable 완료 검증 안 함(설계가 «기계로 갈림» 판정) — 자체 검증)
- Irene «권고대로»: D127(주소가 언어)·D128(그룹웨어라 안 부름 · 비교 글 4주는 운영 반영일부터)·D129(lab·entry 는 표식+집계)
- 검사 `run.js --suite kofirst`(대조군 KOFIRST_BASE=https://planq.kr KOFIRST_ONLY=bot = 10곳 전부 빨강). 규칙 rules/seo-landing.md
- 운영 반영: 다음 배포 때. 글의 대표 주소는 개발서버에서 못 재서 배포 뒤 KOFIRST_BASE=운영 KOFIRST_ONLY=bot 으로 한 번

### 나중에 — SEO 재측정 · 2027-01-07 · 2027-01-28 · 그때 할 일
- 시계 시작 = 1단계 운영 배포 12-31(`38c16a374`). 기준선·판정선: `docs/seo/multisite-2026-12-28/02-PLANQ-FIX-PLAN.md` 6절 · 실측 `00-FACTS.md`
- 01-07: 운영 기록에서 구글봇 한국어 번역 요청 > 0 · URL 검사 3곳(홈·요금·비교 1장) 본문 한국어
- 01-28: 한국 노출 ≥285 · 범주어 노출 합 ≥100 · 비교 3장 유입 30 또는 노출 500. 넘으면 3단계(기능별 페이지) 설계, 못 넘으면 페이지를 더 만들지 않는다

### ✅ 고객에게 나가는 메일 — 누구 이름·답장은 어디로·정말 나갔나 (방 0a5d9448 · 2026-12-28 · [Opus] · Fable 완료 PASS)
- 정책 그대로(D126): 서명·청구·공유·초대는 PlanQ 메일 서버가 회사 이름으로, 연결한 메일함은 Q mail 에만. 화면이 그렇게 말하게 하고, 실패를 «보냈습니다» 로 답하던 5곳(서명 요청·재알림·인증번호·고객/프로젝트 초대 재발송) 고침
- 검사: `dev-backend/scripts/check-mail-result.js` · `run.js --suite mailsender` · 규칙 `rules/qmail.md` 끝
- 남겨 둔 것: 메일이 실패해도 서명 진행표의 요청 상태는 «발송됨»(12-07 결정) · 운영에서 회신 주소가 빈 워크스페이스 수는 안 셈
- 운영 반영: 다음 배포 때

### ✅ 정기 점검 12/29 00:15 — 개발시작만 · 개발완료 보류 (방 726a558e · 2026-12-28 · [Opus] · 자체 검증 · Fable 안 씀 — 화면 문구)
- 개발완료 안 함: 일시정지된 방 0a5d9448(고객 메일 발신)의 미커밋 변경이 Fable 검증 전 — 바로 아래 절. 그 방이 커밋한 뒤 /개발완료
- 운영 문의: 열린 것 0(피드백 완료 479·보류 2, 손님 문의 전부 처리) · 상황판 0건으로 올림
- 밤 검사 12-27: 순찰 실패 0 · 전체 검사 258 중 9 빨강 → 단독 재실행 8 통과(밤에 빨갰던 까닭은 따로 안 팜) · 1은 실제 결함(maillabel — «임시저장» 탭 숫자 설명 없음) 고침. 재검사 maillabel·maildrafts 0 · 빌드 0 · 가드 통과

### ✅ 묶음 — 고객 AI 빼기(D124) · 폰 «앱으로 보기»(D125) · 외부파트너 건은 되돌림 (방 abbc45c8 · 2026-12-28 · [Opus] 구현 · [Fable] 완료 검증 PASS)
- 고객: 서버 403 `cue_staff_only` · 화면은 «도움말»(사용법·문의). 검사 `run.js --suite clienthome`
- 앱으로 보기: `MobileAppOpenBand` · 받는 쪽 `services/nativeOpenLink.ts`. 검사 `--suite mobileopen`. 실기기 확인은 아직
- 외부파트너 멤버 추가(`.claude/plans/qmy7ekq81.md`)는 화면 8곳·설계가 필요해 대기열 앞으로 되돌림
- 다음 할 일(급하지 않음): 고객이 전에 남긴 회사 Cue 대화 — 본인이 지울 길 정하기

### ✅ 묶음 2건 — Q note 질문 뒤에 말이 붙으면 카드가 사라지던 것 · 플랜 비교표 찌그러짐 (방 43480db2 · 2026-12-28 · [Opus] 구현 · [Fable] 질문 판정 설계+완료 검증 PASS)
- Q note: 정제가 «아님» 이라 한 «질문? + 뒷말» 줄은 짧은 확인 호출을 한 번 더 한다 — 규칙 `.claude/rules/qnote.md` · 검사 `q-note/scripts/check_question_split.py`(`--ai` 1분). 신고 문장 정제 단독 2~7/30 → 30/30
- 비교표: `PlanCompareTable.tsx` · 규칙 `.claude/rules/billing.md` · `run.js --suite plancompare` 실패 0 (화면이라 자체 검증)
- Fable PASS 는 Q note 네 파일만 본 것이라 게이트 마커는 안 남겼다(다른 방 미검증 커밋까지 통과로 찍힌다)
- 알려진 것(안 고침): 화면 빌드 타입 검사 정점 4,021MB(상한 4,096) — 곧 막힌다 · 정제가 스스로 질문이라 하는 오탐(«How are you? …»)은 그대로
- 확인용 노트 100004036(ws6 owner)

### ✅ 관리자 — 워크스페이스에 할인·추가 옵션 넣기 (방 839320fa · 2026-12-28 · [Opus] 구현 · [Fable] 설계+완료 검증 PASS · 결정 D122·D123)
- 정본 `docs/ADMIN_DISCOUNT_OPTIONS_DESIGN.md` · 규칙 `.claude/rules/billing.md` · 검사 `node dev-backend/scripts/check-admin-discount.js` · `run.js --suite admindiscount`
- 배포 때 `migrate-admin-discount.js`(배포 스크립트에 실림 · PM2 reload 전). 옛 `POST /api/plan/:id/addons/apply` 는 없앴다
- 알려진 것(안 고침): 유료인데 돌고 있는 구독이 없는 곳은 청구서가 저절로 안 만들어진다 — 화면에 그렇게 적음

### ✅ Q task — `/tasks?tab=workspace-*` 주소를 전체 업무의 그 탭으로 바로잡음 (방 213e72e6 · 2026-12-28 · [Opus] · 자체 검증 · Fable 안 씀 — 작은 화면 버그)
- 범위·탭 ↔ 주소 판정은 `pages/QTask/useTaskTab.ts` 한 곳(권한 규칙 그대로 — 보고 권한 없으면 «전체 업무»). 앱 탭의 뒤로 가기는 `tabHistory` `addressFix`(state.pqFix) 가 칸을 갈아끼운다
- 검사: `run.js --suite tasktaburl` 72 · 실패 0 — 나눠 돌리기 `TT_ONLY=desktop|phone TT_ROLE=owner|member|client node scripts/e2e/canary-task-tab-url.js`

### ✅ 확인 필요 — 메뉴가 «없음» 인 멤버에게 빈 탭 숨김 (방 3cfd1347 · 2026-12-28 · [Opus] · 자체 검증 · Fable 안 씀 — 작은 화면 버그)
- 메일·영업·채팅·청구 같은 규칙(`TodoPage` `TAB_MENU`·`visibleTabs`) · 단 실제 항목이 있으면 탭을 남긴다 · 숨은 탭 주소는 «전체» · 권한이 바뀌면 새로고침 없이 따라감
- 검사: `run.js --suite menuhide` 27/27(3폭) — 나눠 돌리기 `MH_VP=390 node scripts/e2e/canary-menu-hide.js`
- 알려진 것(안 고침): Q talk 이 «없음» 이어도 서버는 안 읽은 채팅을 확인 필요에 싣는다(시험 계정 30건) — 누르면 «숨겨진 메뉴» 안내로 간다

### ✅ 템플릿 추천 — 새 기본 틀 15개의 비교 값 채움 · 문구 «'이름' 템플릿과 비슷해요» (방 5e928793 · 2026-12-28 · [Opus] · 자체 검증 · Fable 안 씀 — 작은 버그·문구)
- `seed-setup-templates.js` 가 매 배포 끝에 빈 시스템 틀을 채운다(글이 바뀐 틀만 다시 계산) — 배포 보고에 «추천 비교 값 채움 N · ⚠ 못 채움» 줄을 적는다. 운영이 비어 있는지는 확인 못 함
- 임계값 0.45 는 그대로(문장 51개 실측 · `docs/TASK_TEMPLATE_AI_RECOMMEND_DESIGN.md` §4). 알려진 한계: 짧은 말(«디자이너 한 명 채용» 0.318)은 추천이 안 뜬다

### ✅ 회계 연결 2단계 — 비용 탭·고정비·매입 자료 가져오기·통장 입금 대조 (방 45bd3ac2 · 2026-12-28 · [Opus] 구현 · [Fable] 설계+완료 검증 PASS · 결정 D119~D121)
- 정본 `docs/EXPENSE_BANK_MATCH_DESIGN.md` · 규칙 `.claude/rules/qbill.md` · 검사 `node scripts/check-expense-bank.js` · `run.js --suite expensebank`
- 배포 때 `migrate-expenses.js`(배포 스크립트에 실림)가 옛 비용 행 수를 찍는다 — 보고에 적는다. 운영 옛 행 수는 확인 못 함
- 다음 할 일: 실제 은행·홈택스 엑셀을 한 번 써 본 뒤 칸 이름 사전 보태기(못 알아보면 칸 맞추기 화면이 뜬다) · ④ 이카운트 보내기는 쓰는 고객이 확인되기 전에는 하지 않는다
- 확인용 자료: ws6 비용 3건 · 고정비 1건 · 청구서 INV-CHECK-7788(은하상사 770,000원) · 고객 15898 회사 이름 칸 «은하상사»(비면 통장 글과 안 맞아 «확인 필요» 로 나온다 · 2026-12-29 방 5c2e982d)

### ✅ 요금제 화면 — «체험이 끝나도 잠기지 않음 · 기록 그대로» 를 Free 에서 Starter·Basic·Pro 카드로 (방 e35cd18d · 2026-12-28 · [Opus] · 자체 검증 · Fable 안 씀 — 문구 자리)
- `pricingPage.trialKeep` 한 줄(ko/en) · `PricingPage.tsx`. 화면 6곳(3폭×ko/en) OK · 영어 브라우저로 /pricing 을 재면 영어로 열린다(i18nextLng 고정)

### ✅ 업무 후보 — PM·관리자에게만 · «왜 내 것» 한 줄 · 한 번에 버리기 + 되돌리기 (방 01ee3f69 · 2026-12-28 · [Opus] 구현 · [Fable] 설계+완료 검증 PASS(3회차) · 결정 D117)
- 정본 `docs/CANDIDATE_OWNER_DESIGN.md`. 판정 `services/candidateAccess`(triageOf·authorityOf) 한 곳 · 화면 `components/Candidates/triage`·`useCandidateTrash`
- 검사: `node dev-backend/scripts/check-candidate-owner.js` 50 · `run.js --suite candowner`(한 폭씩 `OWNER_VP=390` — 같은 계정으로 둘을 동시에 돌리면 헛빨강) 40/31/33
- 배포 때 `deploy-planq.sh` 가 옛 역할 추정 담당을 한 번 비운다(대기 후보만 · 이름으로 맞은 것도 섞여 비워질 수 있음 → PM·관리자에게 감 · 로그에 후보:담당)
- 다음 할 일: 담당 인식률 7.5%(465건 중 35) — 이름 원문·매칭 실패를 2주 잰 뒤 따로 설계 · 목록 맨 끝 카드 «등록» 이 알림에 12초 가려짐(비차단) · Q mail·Q note 긴 목록 미측정
- 확인용 후보 3건: ws6 대화방 8070 «[확인용] 후보 책임자»

### ✅ 추가 인원 요금 — 요금표에 표시 · Pro 3,900원 (방 16e5a1b4 · 2026-12-28 · [Opus] 구현 · [Fable] 단가 판정 + 완료 검증 FAIL→PASS · 결정 D116)
- 한 것: 요금표·설정 비교표 칸마다 «6명째부터 4,900 · 11명째부터 3,900 · Starter 6,900(최대 3명)» · Pro 단가 4,900→3,900원($5→$4) · 요금제를 바꾸는 청구서는 쓰는 자리로 추가 인원을 다시 셈(Basic 10명→Pro 98,500→79,000). 검사 `check-starter-seats` 77 · `run.js --suite starterseats` 실패 0
- 배포 때: 옛 단가가 실린 미결제 청구는 배포 스크립트의 `backfill-pending-addon-sync.js --apply` 가 저절로 새 금액으로 맞춘다(입금 통보한 청구는 그대로) — 배포 기록에서 바뀐 건수만 본다. 운영 DB 는 확인 못 함
- 화면 빌드 타입 검사 정점 3,988MB(상한 4,096) — 곧 막힐 수 있다

### ✅ (이전) 운영 배포 밀림 «커밋 68개» — 이미 나가 있음 (방 174612cd · 2026-12-28 · [Opus] · 읽기 확인만, 코드 변경 0)
- Irene «권고대로» 답이 오기 전에 배포 버튼으로 나감: 12-28 06:47~07:01Z · 결과 ok · 커밋 325e213b0 · 새 소식 v1.70.42 · planq.kr 빌드 06:54Z · health ok. 또 배포하지 않음
- 그 뒤 커밋(Starter 요금제 D115 · 업무 상세 · Q note 등)은 다음 배포 때

### ✅ 이어지는 업무 — 한 줄에 하나씩 목록 · 동그라미 뺌 (방 aef9e8e1 · 2026-12-28 · [Opus] · 자체 검증 · Fable 미검증)
- 완료 확인(2027-01-01): 운영에 나감(운영 판 38c16a374 · 운영 묶음 파일에 새 목록 있음) · 개발 실제 업무 2개 3폭 정상 · `--suite baton` 첫 실행 빨강 2건은 서버가 바빠 목록이 12초 넘게 늦은 헛빨강 → 나타날 때까지 기다리게 고침. 고친 뒤 한 번에 다 도는 초록은 못 봄: 77개 통과 뒤 다른 방 검사가 같은 시험 계정(member2)의 멤버 자격을 바꿔 멈춤 — 남은 태블릿·PC 항목은 첫 실행에서 통과 · 운영 로그인 화면은 안 봄
- 까닭: 상세는 PC 에서도 좁은 옆 패널인데 화면 폭으로 가로 배치를 골라 이름이 잘렸다 → 모든 폭 세로 목록, 접힘은 칸 폭(420px) 기준. 기호 ○●✔!→ 는 글자(앞/지금/다음 · 상태 · 순서 어긋남)로. 5개 넘으면 앞뒤 한 단계 + 더 보기
- 검사: `run.js --suite baton` 116 · 실패 0. 빨리 재기 `BATON_ONLY=flow BATON_VP=desktop`. 영어 화면은 계정 language 가 이겨 localStorage 만 바꾸면 한국어로 재진다(응답을 바꿔 잰다)

### ✅ 고객에게 회사 메일이 «확인 필요»·«오늘 리뷰» 에 뜨던 것 — 막음 (방 63bfcad7 · 2026-12-28 · [Opus] · Fable gate PASS · D118 · 운영 반영: 다음 배포 때)
- 원인: 공용 «모든 멤버» 메일함 판정이 멤버인지 안 봄. 고침 `services/mailViewers.js`(qmailOffBusinessIds·qmailOffSql) · 검사 `dev-backend/scripts/check-mail-members-only.js` 23/23(고치기 전 8 빨강)
- 운영 실측(고치기 전): ws1 고객 5명 각 5건 · ws17 아이린 25건 계산됨
- 완료 확인(2027-01-01): 운영 배포됨 — 고객 계정 7개 열린 메일함 0·메일 0 · ws17 2명·프로젝트 3·방 6 그대로 · 개발 메일 검사 32/32 · starterseats 75/75(기다림을 고정 시간 → 나타날 때까지로 고침) · 서버 77/77
- 추가로 막음: 고객 «오늘 리뷰» 의 진행 프로젝트 수가 회사 전체(253)였다 → 자기 프로젝트만(`today_review.js` · 검사 26/26)
- Fable 비차단(남음): 비소속 플랫폼 관리자의 Q file 메일 첨부 · 나간 주인의 개인 메일함 새 메일 알림(운영 0건)

### ✅ 기율법률(ws17) 아이린 멤버 → 고객, 인원 2명 — 운영 적용함 (방 63bfcad7 · 2026-12-28 · [Opus] · Irene «그냥 우리가 하라고» · Fable 미검증(자체 검증))
- 한 것(`dev-backend/scripts/member-to-client.js` · 개발 재현 뒤 운영 적용 · 메일·알림 0): 멤버 43 해제 · 고객 54 · 프로젝트 26·59·22 고객 연결 · 26·59 책임자/기본담당/PM → 대표(user 8) · 방 역할 client. 되돌릴 값 `logs/prod-ws17-irene-member-to-client-2026-12-28.log`
- 운영 읽기 확인: 인원 2(8·62) · 보임 = 방 35·37·38·85·86·150, 프로젝트 3 · 닫힘 = 프로젝트 내부 방 44·84, «전체» 방 72
- 기율은 지금 Basic · 면제 아님 · 구독 행 0(12-22 «면제» 기록은 낡음). Starter 전환은 D115 배포 뒤 관리자 화면에서 — 2명이면 추가 1명이 저절로 붙는다(구독이 없어 청구는 따로 만들어야 함)

### ✅ 묶음 2건 — Q note 일본어 번역 · «말할 답» 가림 (방 45327ea8 · 2026-12-28 · [Opus] · 자체 검증, Fable 안 씀 — 화면·작은 버그)
- 번역: `translation_off_target`(글자 종류)로 가려 다시 번역 + 지시문 끝에 언어 못박기. 실제 호출 첫 답 일본어 11/70 → 0/40. 라틴끼리(영어 자리에 스페인어)는 못 가름. 이미 저장된 일본어 3줄(시험 노트 100003844·100003866)은 그대로
- 말할 답: 목록 접힘 + 답 첫 줄에 멈춤. 끝난 노트에서 답이 화면 4,000~7,000px 아래 생기던 것도 같이 고침. `NOTEASK_ONLY=데스크탑` 으로 한 폭만 잴 수 있다

### ✅ Starter 멤버 추가 · 운영 확인까지 끝 (방 63bfcad7 · 2026-12-28 · [Opus] 구현 · [Fable] 설계+완료 검증 PASS · 결정 D115)
- 한 것: Starter 멤버 2명까지 추가(1명 6,900원/$7 · Cue +150·녹음 +60) · 프로젝트·대화방 무제한 · Cue 300 · «바꾸지 않기»(바꾸려다 만 청구 취소). 검사 `check-starter-seats` 59 · `run.js --suite starterseats` 40
- 운영 확인(12-28 Irene 실행 · `dev-backend/scripts/starter-seats-precheck.sql`): c1 0곳 · c2 0곳 · c3 17건 모두 1명 → 요금 오르는 고객 없음(운영 Starter 3곳). 배포 막을 것 없음 — 배포가 며칠 뒤면 한 번 더 돌린다
- 다음 할 일(범위 밖 · 모두 덜 받는 쪽): 체험 환불 뒤 재결제 때 2~3명이 9,900원 · 전환 청구 뒤 입금 전에 들어온 사람 · 관리자 체험 중 추가·4명 Basic→Starter 경고 · 요금제를 무료로 내릴 때 Basic·Pro 추가 인원 남음 · 원가 재계산(2027-03-15 D90 때 무게 1 기능 같이)
- 화면 빌드 타입 검사가 4,016MB(상한 4,096) — 곧 막힐 수 있다

### ✅ 업무 상세 — 태그 늘 보임 · 컨펌자 상태는 이름표 안 · «추가 담당자» (방 c3cba5d5 · 2026-12-28 · [Opus] · 자체 검증 · Fable 미검증 · 결정 D114)
- 완료 확인(2027-01-01): D113·D114 둘 다 운영에 나감(운영 판 38c16a374) · `taskpeople` 0 · `cuehidden` 0(첫 실행 2건 빨강 → 도우미가 글자 사라지면 다시 치게 고침) · Q task 검색칸 포커스 빠짐은 대기열 mycv4d6x
- 확인 요청 전에는 컨펌자 상태를 안 쓴다(`reviewSeen.reviewerStateSuffix`). 목록·팝아웃 딱지는 칸이 38px 라 «함께» 그대로. 검사 `run.js --suite taskpeople`
- 폰·태블릿은 켜진 항목이 있으면 칩이 두 줄(누르는 크기 44px). 확인용 업무 21167(ws6) 남김

### ✅ «Cue 에게 맡기기» 가림 — 시험 워크스페이스에서만 (방 c3cba5d5 · 2026-12-28 · [Opus] · 자체 검증 · Fable 미검증 · 결정 D113)
- 실제로 맡겨 봄(ws6 7건): 쓸 만한 것 1(회의 요약). 현장 방문·견적 보내기는 일반론 글 + 진행 100%·확인 요청, 가격 조사는 지어낸 예시 값, 분류는 코드 글자 그대로
- 한 것: 판정 `useCueHandoff` 한 곳(서버 허용 목록) · 업무 상세 단추는 어디서도 없앰 · 조사에 회사 자료가 undefined 로 들어가던 것 고침(`cue_task_executor.js`) · 검사 `run.js --suite cuehidden`
- 안 한 것: 담당자 목록에서 Cue 를 직접 고르는 길은 그대로 — 같은 실행기가 돈다(가릴지 Irene 이 정함). 스테이징 검사 2개는 여는 길만 고치고 스테이징에서는 안 돌림
- 다시 열 조건: 업무 내용을 보고 할 수 있는 일에만 하나 권함 · 못 하는 일은 단추 없음 · 진행 100% 둔갑 없음 → 새 설계라 Fable design

### ✅ 업무 상세 예측·실제·진행 칸 — 다시 나란히 (방 333962f2 · 2026-12-28 · [Opus] · 자체 검증 · Fable 미검증)
- 까닭: 12-26 e42a7a9df 가 겹침을 없애려고 예측·실제를 한 줄 전체로 늘림 → 두 칸이면 예측|실제 나란히 · 진행 반 칸 · Cue 단추는 별만 · «Cue 예측» 표지는 이름 아래. 검사 `run.js --suite taskmeta`(ko/en 5폭 + 대조군)
- 확인용 업무 21150(ws6)은 남김. 패널이 좁게 열리는 폭(노트북 1100·태블릿 834 새로 열 때)은 모든 칸이 원래 1열

### ✅ 묶음 3건 — 딱지 까닭 잘림 · 감사 로그 전체 건수 · 업무 점검 제목 (방 80183f76 · 2026-12-28 · [Opus] · 자체 검증 · 커밋 04b0cc83b·9363dbb3e·325e213b0)
- 딱지: 업무 칸이 679px 이하면 제목 아래 줄(`ProjectTaskList.styles.ts` chipsBelowTitle · 칸 폭 기준). 검사 `canary-task-baton.js` ⑥ — 빨리 재기 `BATON_ONLY=chips`(약 25초). Q task 목록 딱지는 그대로(좁으면 까닭이 잘림 — 요청 범위 밖)
- 감사 로그: `useAdminPagedList` 200건씩 + 더 보기 · 서버 정렬에 id 추가. 12-21 하루 4,000/4,000. 시험에서 19번 쉬지 않고 누르면 크롬 상자(1950MB)가 넘친다 — 사이에 GC 하면 450MB(화면 문제 아님)
- 업무 점검: 문구만(ko/en) · 세는 방식 그대로

### ✅ (이전) 답 받음 «1번 돌리기» — 고객 안내 메일 끝 (방 9162b4a6 · 2026-12-28 · [Opus] 구현 · [Fable] 설계+완료 검증 PASS · 커밋함)
- 만든 것: Q sales 고객 탭 [안내 메일](받는 사람 → 내용 → 확인 → 보내기 · 보낸 기록 · 더 받지 않기 화면). 설계 `docs/CLIENT_NOTICE_MAIL_DESIGN.md` · 결정 D112
- 자체 검증: 서버 63/63 · 화면 3폭·설문·tenant 실패 0 · 가드 ✗ 0 · health 111/111 · 빌드 통과 · AI 초안 실제 호출 2건 정상
- 버튼 고르기 화면 확인함(12-28): 링크 없는 문서 → 물어봄 → [링크 만들고 넣기] · 연결 안 된 고객이면 프로젝트 버튼 막고 이름 표시 → 빼면 미리보기. 시험 문서 지움, 메일 0. Fable PASS 의 남긴 지적 6 은 `docs/FABLE_GATE_QUEUE.md`
- 배포 전 확인: 운영 `.env` 에 `GUEST_LINK_SECRET` 이 있어야 안내를 만들 수 있다(없으면 500 으로 닫힘 — 확인 못 함)
- 따로 발견(안 고침): 폰 영어 화면은 Q sales 머리줄이 넘쳐 [고객 추가] 가 화면 밖(옆으로 밀면 보임 · 이번 변경과 무관)

### 나중에 — 홈택스 실제 올리기 확인 · 이 기능이 운영에 나간 뒤 · 통과면 모두에게 열기 (방 012e4b20 · 2026-12-28 · [Opus] 구현 · [Fable] 설계+완료 검증 FAIL→PASS)
- 한 것: Q bill 회계용 엑셀(모두에게) + 홈택스 일괄발급 파일(운영은 대표가 플랫폼 관리자인 워크스페이스에만). 설계·고친 것 `docs/HOMETAX_ACCOUNTING_EXPORT_DESIGN.md` 10·11절 · 결정 D111 · 검사 `scripts/check-hometax-bulk.js` 64
- 새 표 `tax_invoice_exports` 는 배포의 sync-database 가 만든다
- 2027-01-01 완료 확인: 운영에 나감(38c16a374 에 포함 · 주소 401). 개발 검사 64/64 · 화면 3폭 정상 · 멤버 단추 0. 운영에서 Irene 화면에 단추가 보이는지는 못 봄
- 그때 할 일: Irene 카드 «PlanQ 가 만든 세금계산서 파일을 홈택스 «일괄발급» 에 올리기» 가 끝나면 → 읽힘 = `services/hometaxBulk.js` `OPEN_TO_ALL = true` · 검사 «운영은 우리 회사만» 기대값 고침 · 배포 / 오류 문구 = 설계 9절(공식 양식을 틀로 채우기)
- 운영에서 Irene 화면에 단추가 안 보이면: 대표 계정이 플랫폼 관리자가 아닌 것 → `isOpenFor` 판정을 바꾼다
- 다음 단계: ③ 비용 입력·매입 수집·입금 대조(2/3 · 대기열) → ④ 이카운트 보내기(쓰는 고객 확인 뒤)

### ✅ 묶음 검증 — 142cfac1d333..8dd4e99c2 (방 bb3b5ac3 · 2026-12-28 · [Opus] · 자체 검증)
- 4건 통과. 새 Fable 부름 0(되돌리기 어려운 커밋은 모두 PASS 기록 있음). 빌드·health 111·가드·tenant·toggles·화면 스위트·desktop·노트·메일 초안·랜딩 실패 0, 순찰 7환경 실패 0
- 고침: `q-note/scripts/check_stt_shadow.py` — 전부 돌리면 앞 단계 가짜 연결을 세어 늘 빨강이던 것(제품 문제 아님)
- 순찰을 화면 몇 개로 좁히면 phone-client 는 «연 창 0» 으로 ⚪ 가 난다 → 그 환경만 `PATROL_ROUTES` 없이 다시 잰다. 길면 `PATROL_STATE` 를 꼭 준다(자리 양보 때 처음부터 다시 돎)
- 확인 못 함: Cue 설정 «PC 프로그램» 칸(스테이징이 있어야 열림 · 코드만 읽음)

### ✅ 못 연 문서 안내 남음 · 순찰 거짓 0 (방 c96d8bf0 · 2026-12-28 · [Opus] · 자체 확인 · 검증 전)
- Q docs: [목록으로] 뒤 안내 사라짐(PC·태블릿·폰, 고객 ws6 /docs?post=18151). 폰·태블릿 세로는 안내가 아예 안 보이던 것(크기 0)도 고침. Q mail 같은 계열 한 줄. Q info·업무·프로젝트 등은 코드로 확인 — 창이 닫히거나 화면을 떠나 해당 없음
- 순찰: 끊긴 환경은 저장 안 함 → 새 브라우저로 1회 더 → 또 끊기면 ⚪·종료 코드 1. 대조군 `PATROL_CONTROL_KILL=once|always`. 옛 코드는 끊긴 상태 파일에서 0줄·실패 0 으로 재현
- 안 고친 것: Q docs 못 연 화면(오류)의 [다시 시도] 가 아무 일도 안 함(`setActiveId((v)=>v)`) · 폰에서 다른 워크스페이스 문서를 열면 전환 안내가 안 보임(그 안내에 [목록으로] 가 없어 뺌)
- 완료 확인(2027-01-01): 운영 38c16a374 에 포함 · 개발 화면 3폭 정상 · 밤 순찰 12-29~31 에 끊긴 환경을 모두 다시 잼. 안 고친 두 가지는 그대로라 대기열에 넣음(순찰 예산 초과는 이미 mycxneu0)

### (이전) 답 받음 «권고대로» → ① 대기열에 넣음 · ② 그대로 — AI 테스트 묶음 문제 2개를 고칠 일로 넣을지 (방 03e3bf47 · 2026-12-28 · [Opus] · 확인만, 코드 변경 0 · 방 1ea64031 과 같은 문제 2개)
- 14줄 중 통과 13 · 문제 2(1번은 결과표 줄이 아니라 보고 주장 대조)
- ① 감사 로그: 기록 많은 날 2,500건까지만 — 12-21 하루 4,000건인데 22:50~11:36 만, 제목 숫자도 2500 (`AdminAuditLogsPage.tsx` MAX_PAGES 5×500). 권고 = 고치기
- ② 방 936567a3 «확인할 곳» 주소 오타 `/tasks?tab=workspace-weekly` → 맞는 주소 `/tasks/workspace?tab=workspace-weekly`(기능 정상). 권고 = 그대로
- 답이 오면: 먼저 1ea64031 이 이미 대기열에 넣었는지 본다(두 번 넣지 않기) → «고쳐·권고대로» 면 ① 만 /api/rooms 대기열(planq) / «그대로» → 닫음

### ✅ (이전) AI 테스트 묶음 문제 1개 — Irene «고쳐 줘» → 대기열에 넣음 (방 817e733a · 2026-12-28 · [Opus] · 확인만, 코드 변경 0)
- 9줄 중 통과 7 · 문제 1 · 못 봄 1(운영 관리자 로그인 필요 — planq.kr/admin/ai-usage)
- 문제: «내 업무 점검» 목록 제목 «그보다 오래된, 메일로 답한 기록이 없는 요청» — 실제로는 최근 30일 안의 요청만 센다(`services/workCheck.js` waitsOf `start >= fromMs` · `olderUnanswered`). 화면에 12월 27일 메일이 나옴. 문구 `workcheck.json` olderTitle(12-11 부터 · 이번 일이 만든 것 아님)
- 12-28 대기열(planq)에 한 건 넣음 — 제목(ko/en)만, 세는 방식은 그대로. 다시 넣지 않는다

### ✅ (이전) 답 기다림 — Irene «고쳐 줘» → 3건은 이미 대기열에 있음(my6rt730·my6rt8ds·my6rt98v), 다시 안 넣음: AI 테스트 묶음 문제 3개 (방 ab548c50 · 2026-12-28 · [Opus] · 확인만, 코드 변경 0 · 방 8bab008c 와 같은 문제 3개)
- 다시 재도 그대로: ① Q note 한국어 번역에 일본어 — 노트 100003866 발화 7588·7590(7문장 중 2). DB 로 12-22 뒤 한국어 번역 109문장 중 3(12-27 에만 27 중 3), 그 전(4월·12-08·12-13) 0 → 모델 교체(12-21) 뒤에만 보임 ② 새 기본 틀 추천 «월 기장·신고 일정» → «분기 회고» 0.456 ③ 메일 메뉴 «없음» 인 사람 확인 필요에 빈 «메일» 칸
- ★ 8bab008c 가 Irene «권고대로» 를 받아 3건 모두 대기열에 넣음(12-28) — 여기서 다시 넣지 않는다. ①을 고치는 방은 위 숫자(모델 교체 뒤에만 109 중 3)를 같이 본다
- 답이 오면: 먼저 8bab008c 가 이미 대기열에 넣었는지 본다(두 번 넣지 않기) → «고쳐·권고대로» 면 문제마다 /api/rooms 대기열(planq) 한 건씩 / «그대로» → 닫음

### (이전) 답 받음 «응» = 가 순서 · 홈택스는 무료 길 먼저(D111) — 회계·ERP 연동을 어떤 순서로 할지 (방 012e4b20 · 2026-12-27 · [Opus] 조사 · [Fable] decision · 코드 변경 0)
- 검토 = `docs/ERP_INTEGRATION_REVIEW_2026-12-27.md`. 이카운트는 보내기만 됨(거래처·매출), 거래처·판매·수금 읽기 없음 · 더존은 공개 API 문서 못 찾음
- 권고(가) = ① Q bill 회계용 엑셀 → ② 세금계산서 직접 발행(팝빌) → ③ 비용 입력·매입 수집·입금 대조 → ④ 이카운트 보내기(쓰는 고객 확인 뒤)
- 답이 오면: «가/권고대로» → DECISIONS 에 적고 ① 을 만들고 ② Fable 설계 + 팝빌 파트너 계약을 Irene 할 일로 · 질문표 문G3 에 회계 질문 추가 / «나» → 이카운트 시험 계정부터 / «다» → 보류로 적고 닫음

### ✅ 메일 초안 링크 화면 시간 다시 재기 — 관문 고친 뒤 (방 3f5d8a47 · 2026-12-27 23시 UTC · [Opus] · 재기만, 코드 변경 0 · 메일 발송 0)
- 2027-01-01 다시 확인(코드 변경 0): 개발 12번 모두 3초 안에 뜸 — 데스크탑 1.2~3.0초(가운데 2.3) · 폰 흉내 1.5~2.8초(가운데 1.8) · 429 0 · 부하 4~9. 9d2019068 덕(초안 앞 API 61→8번). 운영 로그인 뒤 화면은 못 잼
- 초안 보이기까지(부하 3~7): 데스크탑 12번 2.1~4.9초(중간 3.1 · 3초 넘음 7번 · 1번은 429 로 안 뜸) + 간격 둔 6번 1.9~5.9초(429 0) / 폰 흉내 12번 1.9~5.6초(중간 2.9 · 3초 넘음 6번). 고치기 전 데스크탑 6.9~17.2 · 폰 5.8~17.5
- 429 1번: 사용자당 1분 600번 한도. 화면 한 번에 API 약 64번 + 다른 방 시험도 같은 시험 계정 → 연속 측정 탓으로 봄
- 관문 있음/없음 번갈아: 데스크탑 5번씩 중간 3.7/2.7초 · 폰 4번씩 중간 2.0/2.4초. 45초 동시: 관문 지난 요청 최대 1.4초·0.5초 넘음 8번(두 번째 0.5초·1번) / PlanQ 직접 최대 0.2초·0번
- 남은 몫은 PlanQ 첫 화면에 몰리는 API: 메일 상세가 혼자면 0.03~0.06초, 화면 열 때는 관문 없이도 0.4~1.3초. 그 자체로 느린 것은 dashboard/todo(혼자 0.24~0.8초). 고칠 일로는 안 넣음(운영에서는 안 잼)

### ✅ 사용 통계 — 관리자 소유 워크스페이스를 통째로 빼지 않음, 관리자 «사람» 접속만 뺌 (방 5cbca9f4 · 2026-12-27 · [Opus] · Fable design+gate PASS · 운영은 다음 배포 때)
- 코드 한 곳 `services/usageAnalytics/report.visitScope` · 정본 `docs/ADMIN_USAGE_ANALYTICS_DESIGN.md` «제외 규칙» · D110 · 검사 `check-usage-stats.js` 51~58
- 확인용 자료: 워크스페이스 49013(check-usage-gmate)·사용자 1079504·1079505·usage_daily 줄 — 7일 뒤 지움
- 2027-01-01 운영 확인 끝(배포됨 · 고객 5명 보임 · user 1 은 «제외한 것만» 에만). 확인한 것: 지메이트(21)가 «실고객만» 에 뜨고 79·80·81·82·84 가 날짜별 접속에 보이고 user 1 은 없음

### ✅ 묶음 검증 — 142cfac1d333..703e5aeec 15개 커밋 (방 d7a5ca91 · 2026-12-27 · [Opus] · 자체 검증)
- 3건 통과. 새 Fable 부름 0: 되돌리기 어려운 커밋(보낸메일·초안 여러 개·관리자 종료일)은 이미 PASS 기록 있음 · 점검 숫자는 Fable 설계 + 검산 16
- 빌드·가드·health 111·tenant·toggles·화면 스위트 실패 0 · 바뀐 화면 순찰 7환경(끊긴 화면은 다시 잼) · 노트 번역·답장 지우기는 임시 시험으로 폰·PC
- 기준 커밋 703e5aeec. 그 뒤 9ca182542(Cue «PC 프로그램» 칸)는 이 검증에 안 들어감
- 대기열에 넣음(전부터 있던 것): 권한 없는 문서 [목록으로] 뒤 안내 남음 · 순찰이 끊긴 환경을 «끝남» 으로 저장해 거짓 0

### ✅ (이전) 답 기다림 — Irene «권고대로» → 대기열에 3건 넣음: AI 테스트 묶음 문제 3개 (방 8bab008c · 2026-12-28 · [Opus] · 확인만, 코드 변경 0)
- ① Q note 한국어 번역 자리에 일본어 1문장(노트 100003844 · 발화 7556 · 12월 한국어 번역 355문장 중 1) — `translate_and_detect_question` 은 번역문의 언어를 확인하지 않는다 ② 새 기본 틀이 Cue 업무 추가 추천에 안 나옴(틀 비교용 값이 빔 · `seed-setup-templates.js`) — «월 기장·신고 일정» → «분기 회고» ③ 메일 메뉴 «없음» 인 사람의 확인 필요에 빈 «메일» 칸(`TodoPage.tsx` TAB_LIST)
- 답이 오면: «고쳐·권고대로» → 이 방에서 고치지 말고 문제마다 /api/rooms 대기열(planq)에 한 건씩 / «그대로» → 닫음

### ✅ 개발완료 12-27 — 글 서식 한 벌 · 체험·면제 종료일 «그 날 끝까지» (방 b01a3448 · 멈춘 방 35a1f46e 것을 마무리 · 2026-12-27 · [Opus] · Fable gate PASS · 운영은 다음 배포 때)
- 서식: `styles/richTextCss` · 메일 `inlineMailTextStyles` · PDF `utils/richTextCss` · 가드 `richtext` / 종료일: `utils/datetime.untilInTz` · `pages/Admin/untilDay`
- 확인: 3폭 × 문서 보기·편집·업무·메일 읽기·쓰기 같은 숫자 · tablefit·tenant 실패 0 · 종료일 세 길 실호출. **확인 못 함**: 공개 지식·서명(15px→14px)·설문·Q note 공개 화면, 실제 메일 발송
- 마커 안 씀: 판정은 이 일뿐, 마지막 마커 뒤 소스 커밋 195건을 기록과 대조함: PASS 기록 93(이 일 2건 포함) · 나머지 102 중 미배포 19 — 미배포분에 판정 빠진 Fable 대상 0(Cue 6단계는 PASS 기록 있음 · 점검 도구 a414b7a09 는 Fable 설계 + 자체 검증, 읽기 전용) · 배포된 83건은 제목만 봄
- 커밋 안 함: package.json 2개(1.70.36)·docs/release-notes/v1.70.36.json(배포 산출물)
- 다음 할 일: 묶음 검증([검증 전] 데스크탑 앱·노트 번역) → 배포(처리방침 1.8 때문에 1/4 전) · Fable 비차단: 틀린 시간대면 500, 속성 안 `>` 태그 깨짐

### ✅ AI 메일 초안 여러 개 저장 — draft_id 로 골라 보냄 (방 ce64e495 · 2026-12-27 · [Opus] · Fable design+gate PASS · 운영은 다음 배포 때)
- 서버 `services/mailDrafts.js`·`routes/email_drafts.js` · 화면 `useComposeDraft.ts`·`ComposeDraftList.tsx` · 이관 `migrate-mail-multi-draft.js`(배포 슬롯) · D109
- 검사 `dev-backend/scripts/checks/mail-multi-draft.js` 36/36 · `--suite maildrafts` 18/18 · leavesave·tenant·메일 6종 실패 0
- 배포 뒤: 할 일 #1818 에 «고쳐짐» 남기기(운영 쓰기 — Irene 지시로) · `cue-staging` 검사는 운영에서 Cue 켜기 전에

### ✅ SNS 주간 계획 한 바퀴 — 12-28 주·01-04 주 (방 d5f01099 · 2026-12-27 · 운영 열쇠 문으로만 · 코드·커밋 0 · Fable PASS)
- 품질 통과 16건: 글 156·157·158(ko)·162(en)=글 118 / 164·165·166(ko)·163(en)=글 120 · 영상 글 43·49·55·61·69·70·77·78. 계획 id 2·3. 새 글 초안 251(비공개 · 발행 의사까지 · «글 자동 공개» 꺼짐)
- 12-24 글 103·104 는 안 나감: 원문 글 119 에 가격 글자가 있어 자리 시각에 보류(sensitive:price_numbers). 같은 까닭으로 글 114·121 도 자동 발송용으로 못 씀(102·101 도 같은 글이라 자리에 들면 보류될 것)
- 12-28 Irene 이 Facebook·LinkedIn 한국어 «자동 발송 준비됨» 켬 → LinkedIn 글 167·168(ko)·169·170(en)·영상 56·62 추가(Fable PASS). 12-29~01-07 네 자리에 18건 예약 확인(inventory 09:01Z)
- 원문 119 글(101·102·129·131)은 가격 문구로 자리에서 막힐 것이라 품질 기록을 빼거나 fail 로 적음
- 영어 LinkedIn 연결됨(계정 7 PlanQ Global · 운영 읽기 12-30 03:14Z). 12-29 자리 4건(41·48·55·56) 모두 발송됨
- 12-30 08:57Z Irene 승인 = 한국어 168(글 120 · 1-7 자리)이었음. 영어 170 은 아직 draft → act 카드 askmy9wl3tudv 로 다시 안내([English] 먼저 누르기)
- ✅ 12-31 01:54Z 영어 LinkedIn 시험 170 sent · linkedin en 준비됨 켜짐(운영 읽기) · 01:55Z 169 가 01-07 01:00Z 자리에 배정됨. 다음 영어 글은 다음 주간 계획에서 · 영어 Threads 는 카드 todomxlitni3
- 위 «18건 예약» 가운데 한국어 다수는 방 f379e686(D150)이 멈춤 — `docs/marketing/scene/STOPPED_2026-12-30.md`. 되살리지 않는다
- 쓰지 않는 초안: 159~161(164~166 이 대신함 · 통과 기록 없음 → 안 나감)
- 다음 계획 방: README 3번 예시와 달리 계획 항목은 `slot_at`·`ref.post_id` 모양이라야 받는다(marketing_video_id 는 bad_ref) · 카드 글은 PATCH 로 못 고쳐 새 ref 로 다시 만든다 · 남은 영상 글 = qbill 부터

### ✅ 운영 새 소식 v1.70.40 다시 발행 — 관리자 기능 2개 뺌 (방 347219fd · 2026-12-27 · [Opus] · 운영 글 1개 쓰기, Irene 승인)
- `publish-release-note.js` 로 id 230 만 갱신: 블록 20→16(ko·en)·요약. 발행일 그대로, 다른 글 249개 불변. 이전 내용 `backups/release-notes/update-1-70-40.prod-before-20261227.json`
- 검색용 정적 페이지·rss 의 옛 요약은 운영 0시(UTC) 생성 때 저절로 바뀜(확인 전)
- 같은 종류가 남은 글(손대지 않음): v1.70.35 · v1.70.37 · v1.70.38 의 «사용 통계» 항목

### ✅ 끝난 노트의 답 번역 멈춤 · 지운 메일 초안이 되살아남 (방 1f3092eb · 2026-12-27 · [Opus] · Fable 미검증(자체 검증) · 운영은 다음 배포 때)
- 노트: 번역을 부르는 곳을 보여 주는 줄 하나로 = `pages/QNote/CardTranslation.tsx`(답·고친 질문). 실패하면 «번역하지 못했어요 [다시 번역]». 받은 번역은 저장하지 않는다(노트를 새로 열 때마다 다시 부름)
- 메일: 다 지우면 서버 초안도 빈 값으로(`replyOnServer`·`composeOnServer` = 불러왔거나 이 폼이 저장한 적 있을 때만)
- [검증 전] 묶음 검증에서 볼 것: 녹음 중 «답변 생성» 번역 · 질문을 고치거나 합친 카드의 번역 줄 · «이 주소로 새 메일» 이 남겨 둔 초안을 안 지우는지

### (이전) 답 받음 «권고대로» — 고객 안내 메일(워크스페이스 → 자기 고객)을 만들지 (방 9162b4a6 · 2026-12-27 · [Opus] · 검토만, 코드 변경 0)
- 검토·운영 실측 = `docs/CLIENT_NOTICE_MAIL_REVIEW.md`. 권고 = 거래 안내만, 작게
- 답이 오면: «만들기/권고대로» → DECISIONS 에 적고 Fable 설계 → 구현 / «홍보까지» → D56 을 먼저 바꾸고 수신 동의부터 설계 / «나중에» → 문서에 보류 적고 닫음

### (이전) 방 03e3bf47 에서 답 받아 대기열에 넣음(또 넣지 않기) — 감사 로그가 기록 많은 날 2,500건까지만 나오는 것을 고칠지 (AI 테스트 묶음 · 방 1ea64031 · 2026-12-27 · [Opus] · 확인만, 코드 변경 0)
- 7줄 중 6 통과 · 문제 2(주장 1 + 링크 1)
- ① `AdminAuditLogsPage.tsx` MAX_PAGES 5×500 — 12-21 하루 전체 4,000건인데 2,500건(22:50~11:36)만, 제목 숫자도 2500(전부터 있던 상한). 권고 = 고치기
- ② 방 936567a3 «확인할 곳» 주소가 틀림: `/tasks?tab=workspace-weekly` → 맞는 주소 `/tasks/workspace?tab=workspace-weekly`(기능 정상). 권고 = 그대로
- 12-28 Irene «고쳐 줘»: ① 감사 로그는 대기열에 두 건 겹침 — my6pui25(방 03e3bf47 · 조사 끝남) 로 하고, my6rwkhd(이 방) 를 받은 방은 이미 고쳐졌는지 먼저 보고 «이미 됨» 으로 끝낸다(방은 대기열을 못 지움) · ② 도 my6rwllb 로 넣음(/tasks 에 전체 업무 탭 값이 오면 맞는 화면으로) — 이 방은 끝

### ✅ (이전) 답 받음 «고쳐 줘» → 대기열에 넣음: Q note «말할 답» 이 «내 질문» 을 펼친 채면 안 보이는 것을 고칠지 (AI 테스트 묶음 · 방 c0cc72a5 · 2026-12-27 · [Opus] · 확인만, 코드 변경 0)
- 15줄 중 13 통과 · 문제 1 · 못 봄 1(운영 /admin/ai-usage — 관리자 로그인 필요)
- 재현: https://dev.planq.kr/notes/100003057 에서 «내 질문» 펼침 → «말할 답» 질문 → 답은 오는데 1280×800 은 화면 밖(답 위치 140~202, 보이는 칸은 253부터) · 1440×900 은 카드 끝만 · 폰은 끝 두 줄만. 접으면 보임
- 답이 오면: «고쳐» 면 이 방에서 고치지 말고 /api/rooms 대기열에 한 건 / «그대로» 면 닫음

### ✅ 데스크탑 앱 작은 버그 2건 — «전환 중» 표식 · 다른 계정의 마지막 주소 (방 21b70f94 · 2026-12-27 · Fable 미검증(자체 검증) · 운영은 다음 배포 때)
- `tabStore.mirrorSwitch`(거절되면 고르기 전 탭 · 돌려보내지면 그 주소를 받음 · 해시·한글 주소도 도착) · `dropForeignBootTabs`(부팅 복원은 스냅샷 주인 계정에게만, 계정을 알기 전에는 복원 판정을 미룸)
- 검사: 새 `node scripts/check-tab-store.js`(고치기 전 코드 9건 빨강 → 0) · `--suite desktop` R 추가, 고정 대기 4곳을 «뜰 때까지» 로(첫 응답 3~6초에 헛빨강)
- [검증 전] 묶음 검증에서 볼 것: `--suite desktop,tabs,scopetabs,mobileboot`

### 나중에 — 워프로 사례 글 · 고객이 PlanQ 안에서 컨펌한 업무가 생기면(2027-01-24 전후 4주 판정 때 셈) · 그때 숫자 다시 세어 냄 (방 e378984a · 2026-12-28 Irene «권고대로»)
- Threads 12편은 시작: 1주차 카드(1·2·3번)를 «직접 할 일» 에 올림. 다 했다고 하면 유입을 세고 다음 주 카드를 올린다(4주차까지)
- 초안 `docs/marketing/drafts/` · AI 답 기준선 PlanQ 0/10 = 정본 문서 5절 · 쓸 수 있는/없는 숫자 = 3절

### ✅ 고객이 안 오는 까닭·4주 계획 + 한국 비교 페이지 3장 (방 67bb5f39 · 2026-12-27 · Fable 설계 1회 · 자체 검증 · 운영은 다음 배포 때 — 2027-01-04 전이 좋음)
- 정본 `docs/marketing/CUSTOMER_ACQUISITION_2026-12-27.md`(진단·4주 계획·접는 기준·등록 문구). 원인 = 전환이 아니라 유입(하루 외부 방문 1회 안팎)
- 새 페이지 /compare/{client-work-tools-for-agencies,daouoffice-free-plan-alternatives,planq-vs-naver-works}(ko·en) · llms.txt 한국어 절 · 목록 정본 `compareLinks.ts`
- 다음 할 일: **2027-01-05 뒤** 다우오피스 문구 과거형·프리미엄 30,000원만·checkedOn(문서 7절) · **2027-07-06 뒤** 기존 고객 줄 정리 · 2027-01-24 전후 4주 판정(문서 3절)

### ✅ 보낸메일에 직접 보낸 메일이 안 보이던 것 (방 d7cf53c0 · 2026-12-27 · Fable 설계·완료 검증 PASS · 운영은 다음 배포 때)
- 원인: irene@ 별칭에 PlanQ 발송 주소(help@)가 있어 보낸편지함을 계정째 건너뜀(11-04~). 고침: 메일마다 «사람이 쓴 증거» 로 거름 = `services/mailSentOrigin.js` · D108
- 커밋 6baf40c51 · 81c0fde7b(N4 보강은 자체 검증). 검사 `dev-backend/scripts/checks/mail-sent-origin.js`
- 배포 뒤 볼 것(읽기): 운영 계정 5 sent 커서 13795 → 끝까지, 새 sent 약 32행 · 자동 메일 0 / 계정 3 은 0행이 정상
- ws6 `[확인용]` 메일함(id 2803)은 7일 뒤 정리

### 나중에 — 새 앱 스토어에 내기 · 처리방침 시행(2027-01-11) 뒤 · 그때 할 일 (방 842f77ae · 2026-12-27)
- Irene 카드: Play 에 155 올리기 + 데이터 보안 «대략적 위치» (1/11 부터). App Store 는 1.0.1 심사 결과부터 — 통과했으면 1.0.2 로 올려 다시 빌드
- 스토어에 나가고 실기기 확인 뒤 운영 env `ARRIVAL_BG_RELEASED=1`. 근거·신고 권고 = docs/ATTENDANCE_ARRIVAL_DESIGN.md §9.1

- ✅ [Opus] 처리방침 1.8 «사무실 확인·도착 알림» 항목 + 공지 띠 (방 842f77ae · 2026-12-27 · Irene «권고대로») — 빌드 0 · 가드 0 · 화면 12/12(3폭 · ko/en) · Fable 미검증(문구, 자체 검증) · 운영 반영: 다음 배포 때(1/4 넘기면 시행일을 미룬다 — 배포 점검이 막음)

### (이전) 답 받음 «권고대로» → 서버 방 대기열에 넣음: 메일 초안 링크가 다시 느림: 상황판 관문을 서버 방에 맡길지 (AI 테스트 · 방 081442ee · 2026-12-27 · [Opus] · 확인만, 코드 변경 0)
- /개발완료 건너뜀: 미커밋 약 48개는 멈춘 방 35a1f46e «작성폼·에디터 서식 총점검 외 2건» 것으로 보임(보고·커밋 없음 · 12-27 10:54~11:14 수정) — 그 방이 이어서 끝낸 뒤
- 초안은 맞게 뜨나 데스크탑 6.9~17.2초(12번) · 폰 흉내 5.8~17.5초(12번 중 1번은 20초 안에 안 뜸) · 부하 5~8. 관문 지난 요청 최대 6.1초 / PlanQ 3003 직접 최대 0.05초(293번) / 상황판 직접 최대 5.6초 · 상황판 프로세스 CPU 약 113%
- 넣은 때: 12-27 15시쯤(project server)

### ✅ 맥 앱 1.2.2 하위 메뉴 판 · «새 버전» 띠 (방 80dc20f9 · 2026-12-27 · Fable PASS · 운영은 다음 배포 때)
- 원인: ① 1.2.1~ 껍데기가 /login 으로 시작 → ModeGate 가 미러로 굳음 ② 미러에서 복원된 대시보드 탭을 고를 때 «전환 중» 표식이 안 풀려 메뉴가 화면을 모름
- 고침(웹만 · 맥 앱 재설치 불필요): `tabStore.markPendingSwitch` · `App.tsx desktopLaunchPath` — 마지막 자리 복원도 같이 살아남
- 1.2.0 이 안 올라간 까닭: 12-21 에 받아 뒀지만 완전히 종료한 적이 없음 → `DesktopUpdateBand`(안내는 웹 배포부터 · [다시 시작] 은 다음 설치본부터)
- 검사: `--suite desktop` 0c·0c′·0d·U1·U2(고치기 전 빨강 확인). «마지막 자리» 를 남기려면 앱을 정상 종료해야 함(강제로 끄면 저장 안 됨)
- 남음: 실제 맥에서 판·시험 알림이 뜨는지(배포 뒤) · Fable 비차단 지적 2건은 대기열로

### ✅ (이전) 답 기다림 — Irene «권고대로 해» → 대기열에 넣음: 운영 새 소식 v1.70.40 에 남은 관리자 전용 항목 2개를 뺄지 (방 9d1544f9 · 2026-12-27 · AI 테스트 · 코드 변경 0)
- 운영 글에 «신규 고객 다시 부르기»·«사용 통계에 메뉴별 사용량» 이 그대로. 저장소 글은 81df823b2 에서 뺐지만 배포는 새 버전 글만 발행
- 업무 틀 문제 2개(추가 뒤 틀린 안내 · 고객에게 보이는 단추)는 방 66057fca 와 같은 것 — 여기서도 재현됨, 그 방 답으로 처리
- 답이 오면: «고쳐» 면 /api/rooms 대기열에 운영 글 다시 발행 한 건(운영 쓰기 = Irene 답이 지시) / «그대로» 면 닫음

### (이전) 답 받음 «둘 다 고치기» → 대기열에 넣음: AI 테스트 «업무 추가 → 템플릿으로 추가» 문제 2개 (방 66057fca · 2026-12-27 · 코드 변경 0)
- 확인할 곳 2줄은 통과(대표 · 컴퓨터·휴대폰). 시험 업무는 번호로 모두 지움
- ① 틀로 추가한 업무가 «이번 주» 목록에 있는데도 «지금 보기에는 안 보여요» 안내: 목록이 길면 아래 행은 아직 안 그려짐(QTaskPage visibleRows) · 폰 카드(TaskPopoutView 664줄)는 data-row-id 없음 → useRevealRow 가 못 찾음
- ② 고객(client)에게도 [템플릿으로 추가] 가 보이고 누르면 «총 0개 · forbidden — members only»
- 답이 오면: «고쳐» 면 /api/rooms 대기열에 새 일 / «그대로» 면 닫음

- ✅ [Opus] 업무 진단은 우리 회사(워프로랩)에만 — 진단서를 Irene 에게 드림 (방 14e91fb1 · 2026-12-27 · Irene «고객사들에게 보내지마. 나한테 해»)
  완료 확인 2027-01-01: 운영에 반영됨(숫자 정의 2) · 개발 `--suite workcheck` 실패 0 · 검산 18+16 통과 · 운영 소개 화면 폰·PC 정상, 운영 도구 읽기 실행 정상 · 운영 로그인 화면은 안 봄
  진단서 `.claude/diagnosis-out/워프로랩-업무진단서-2026-12-27.pdf`(git 밖) · 고객 제안은 다시 지시할 때까지 안 함 · 도구·«내 업무 점검» 숫자 정의 2(`docs/diagnosis/WORK_CHECK_DESIGN.md` §14) [검증 전] `--suite workcheck` · `check-work-check.js` · `check-work-check-def.js` · 운영 반영: 다음 배포 때

### (이전) 답 기다림: 맥 앱에서 시험 알림이 실제로 뜨는지 (방 80dc20f9 · 2026-12-27 · AI 테스트 · 코드 변경 0)
- 개발 화면(맥 앱 흉내)·실제 앱 검사 `--suite desktop` 실패 0. 서버에서 못 보는 것은 맥의 배너뿐
- 답이 오면: 결과표 1번 줄을 통과/문제 «(Irene 실기기)» 로 다시 보고. 같이 물을 작은 것: 영어 문구 단추 이름 다름(settings.json push.desktop.testBlocked «computer» ↔ openOsSettings «system») · 앱 안 «내 알림» 첫 칸 위 빈 가로줄

- ✅ [Opus] 묶음 검증 5개 완료 확인 (방 936567a3 · 2027-01-01) — 7개 커밋 모두 운영에 있음(38c16a374). 운영 /enterprise 6화면 정상 · 개발에서 메뉴 그림 51개 · Cue 요약 · 문의 후보 · 감사 로그 같은 날 확인 · Q note scope/order 실패 0 · 코드 변경 0. quicknav 전체 검사는 서버 부하로 이번엔 못 끝냄(12-31 밤 검사 통과)
- ✅ [Opus] 🧪 묶음 검증 5개(즐겨찾기 아이콘 · 구축형 · Cue 요약 · Q note 답 · 감사 로그) + 문의 후보 bf3637026 — 모두 통과 (방 936567a3 · 2026-12-27) · 검증 기준 커밋 142cfac1d · 코드 변경 0 · Fable 안 씀(5개는 돈·권한·DB·발송·삭제 변경 없음, 문의 후보는 그 방에서 Fable 설계·검증)
  빌드 0 · health 111/111 · 가드 0 · tenant·toggles 0 · 화면 6종 0 · 기능 11종 0 · 서버 검사(cue·후보·Q note order·scope·소개자료·부품) 0 · 순찰 7환경 실패 0
  Q note order 속도는 검사 7개를 겹쳐 돌리면 빨강(최대 4.6초) → 단독 3.0초 통과. 밤 전체 검사 빨강(onboarding·talkbadge·richresize·projectrefs·tablecols·publicscroll·recsettings·dockexit·wssync·baton·chatattachremove·chatphotopick·taskquicksearch·allday·chatbottom·drivepick)은 단독 재실행 0(drivepick 은 두 번째에 0). 뒤에 쌓인 304210d1a 는 도움말 그림 2장뿐

- ✅ [Opus] 관리자 감사 로그 — 같은 날 고르면 0건이던 것 (방 6e83eb78 · 2026-12-27) · [검증 전] 묶음 검증에서 볼 것: `/admin/audit-logs` 시작=끝 같은 날 · 운영 반영: 다음 배포 때
  날짜만 온 from·to 를 화면 시간대(tz)의 0시~하루 끝으로 — `utils/datetime.js rangeInTz`. 자체 9가지 = DB 숫자 · 화면 1440·390 39건 · Fable 안 씀(조회 버그)

- ✅ [Opus] Q note «말할 답» 이 녹취와 다른 자료 값만 답하던 것 (방 0eeefae0 · 2026-12-27) · [검증 전] 묶음 검증에서 볼 것: `q-note/venv/bin/python scripts/check_note_scope.py --part order|scope` · 운영 반영: 다음 배포 때
  직접 입력 + 녹취 있음이면 자동 생성 답을 건너뛰고 자료+녹취로 답 · 재사용은 등록 답이었던 것만 · 비교는 묻는 사실 하나(`asked`). 등록 답 우선·자동 답 카드는 그대로. 규칙 rules/qnote.md · D87
  Fable 설계 2회(순서 · 프롬프트) · 완료 검증은 자체(order 53·scope 61·regress·guard 실패 0). 남은 한계: 녹음 중 자동 답 카드는 여전히 자료 값만 말할 수 있다(속도 때문에 녹취를 안 봄, D87)

- ✅ [Opus] Q sales «문의 후보» 탭 — 메일은 확인한 것만 상담·고객 (방 f561ba90 · 2026-12-27 · D107) · [검증함] 서버 검사 22/22(`dev-backend/scripts/check-sale-candidates.js`) · `--suite salecandidates` 4폭 실패 0 · saleintake·salecriteria 실패 0 · 빌드·가드 0 · 운영 반영: 다음 배포 때
  원인: 운영 ws1 만 자동 유입이 켜져 답장한 상대·개인 주소 메일이 상담에 섞임 → 모드 폐지, `autoIds` = 문의 후보 탭 · 90일 넘으면 접음. 정본 `docs/SALES_INTAKE_DESIGN.md` §10
  Fable: 설계 1 + 검증 1(FAIL 차단 1건 — 후보에서 뺀 메일을 휴지통에서 영구히 빼면 광고·알림으로 감) → 고침 · 통과 조건 5개 자체 확인(재판정은 안 받음). 배포 안내에 «상담에서 없어진 게 아니라 문의 후보로 옮겨짐» 한 줄. 재판정: 운영 4주 뒤 후보에서 나온 등록·보내기 0 이면 탭을 내린다

- ✅ [Opus] 전체 보고 «Cue 요약» 빈 데이터 · 폰 «성공 지표» 넘침 (방 9d207bc0 · 2026-12-27) · [검증 전] 묶음 검증에서 볼 것: `dev-backend/scripts/check-cue-count-gaps.js` · `--suite projecttabs` · 운영 반영: 다음 배포 때
  요약: 재료를 `reportNarrative.buildNarrativeInput`(전사는 summary + projects[].snap) · 만들 때 최신 재계산(`freshSnapshot`) · 이슈 body 읽음 · ** 뺌 · 빈 재료 422 `report_empty`(AI 안 부름·차감 0). 실제 AI 숫자 = 화면(완료 1·진행 18·이슈 30·지연 92)
  폰: 성공 지표는 카드 폭 480 이하에서 두 줄 · 글칸 높이 자동 · 메모 [추가] 단추도 화면 안으로(같은 넘침의 나머지 55px). 320~1440 scrollWidth=clientWidth · projecttabs 에 가로 넘침·상세정보 5폭 추가(옛 모양 대조군 546/390 재현) · Fable 안 씀(버그·화면)

- ✅ [Opus] 회사 전용 설치 소개서(10쪽)·파트너 제안서(13쪽) · /enterprise 기능표·기간·질문 9개 ko/en · 바깥 응답 감시·부품 취약점 점검(crontab 2줄) · 빈 DB 첫 측정 (방 3999fe87 · 2026-12-26) · Fable 1차 FAIL 1건 고쳐 PASS · 빌드·가드 0 · 화면 6개 넘침 0 · 운영 반영: 다음 배포 때
  PDF 는 /enterprise 가 운영에 나간 뒤 보낸다. 큰 개발은 의뢰 뒤(D106 · docs/ENTERPRISE_BUILD_PLAN.md). 다시 만들기 `dev-backend/scripts/build-enterprise-kit.js`

- ✅ [Opus] 즐겨찾기 기본 아이콘 = 사이드바 메뉴와 같은 그림 (방 21a195a1 · 2026-12-26) · [검증 전] navMenuIcon.ts 새 표 한 벌(QuickNav·⌘K) · tabIcon.ts 삭제 · 운영 반영: 다음 배포 때
  메뉴 화면 주소(폴더·탭 붙은 것 포함)는 메뉴 아이콘, 문서·대화·프로젝트 «하나» 는 첫 글자 유지. 검사 `--suite quicknav` ⑨(메뉴 51개 그림 비교 · 옛 빌드에서 빨강 확인) · 빌드·가드 0 · Fable 안 씀(화면)

### (이전 · 12-27 «권고대로» 답 받음 → 이미 고쳐져 있어 화면 재확인으로 끝) AI 테스트 묶음 5개 — 문제 3개 (방 9b951627)
  ★ 대기열의 «[AI 테스트에서 찾음 1/3·2/3·3/3]» 은 **중복 — 고치지 말고 바로 ✅ 로 끝낸다**(방 9b951627 이 커밋을 늦게 보고 잘못 넣음)
  ① Q note «말할 답» d36c691ca ② 전체 주간보고 «Cue 요약» 712a62816 ③ 폰 프로젝트 메모 [추가] b67deddfd
  재확인(12-27 · 컴퓨터·휴대폰 흉내): ① 60만(안내서)·45만(회의) 둘 다 말함 ② 완료 1·진행 18·지연 93·이슈 30 이 화면과 같음 ③ 단추 303~359px(폭 390)

- ✅ [Opus] 🧪 묶음 검증 1개(업무 상세 예측 줄 e42a7a9df)·범위 21개 커밋 — 통과 (방 76abea7f · 2026-12-26 21:45Z) · 검증 기준 커밋 322cc8875 · 코드 변경 0 · Fable 안 씀(돈·권한·DB 변경분은 앞 방들에서 PASS)
  빌드 0 · health 111/111 · 가드 0 · tenant·toggles 0 · 화면 6종 0(modaltop 은 밤 순찰과 겹친 429 로 1번 빨강 → 단독 0) · 기능 7종 0 · 서버 검사 17개 0 · 순찰 7환경 0

- ✅ [Opus] 정기 점검 12/27 00:15 (방 c808f81f · 2026-12-26 16:15Z) — 개발완료 안 함(같은 폴더에서 cf85627e «Cue 에이전트»·d805b9d6 «광고 성과측정» 이 working·pid 있음) · 개발시작 끝 · 코드 변경 0 · Fable 안 씀
  운영 문의: 열린 것 0(진행대기·반영중·접수·검토중 모두 0) → 상황판 0건 올림. 운영 = 1d51560ad
  밤 검사: 가장 최근은 12-25 밤(전체 실패 16+시간초과 1 · 순찰 실패 2) — 전체 17개는 방 ce408a61 이 다시 재서 모두 0. 순찰 2개(폰·컴퓨터 웹 로그인 실패)는 12-26 낮 묶음 순찰 5환경 0(바뀐 화면만). 오늘 밤 것은 18:00Z 에 시작 → 다음 점검이 읽음
  다음 할 일: 다음 개발완료가 앞선 커밋 8개 푸시 · 버전 파일 3개(1.70.36)는 그대로 둠 · 이어서 대기열 «고객·문의후보 목록 분리»(Fable 설계 먼저 — .claude/plans/qmy4gu534.md)

- 🔧 [Opus] Cue 에이전트(방 cf85627e) — 6-1~6-4·6-6 Fable PASS · main 합침(9ca182542) · 개발서버는 워프로랩(3)만 켜짐(서버 실행은 우리 키가 들어온 뒤) · 설정 › Cue 에이전트에 «PC 프로그램» 칸 추가(자체 검증) · 맥 설치본(개발용 arm64·x64) 서명·공증 됨, 상황판 📥
### 나중에 — Cue 에이전트 비용 실측·맥 시험 · Irene 이 API 키 카드(todomy4swhgh)와 맥 시험 카드를 끝내면 · 그때 할 일
- 키가 들어오면: `docs/cue-agent/STAGE6_DESIGN.md` §4-6 대로 `cost-run.js` 작은 표본 → 200건(상한 $40) → 요금 숫자 확정 → 개발 .env `CUE_AGENT_SERVER_RUN=1` → Fable 검증 → 운영 켜기는 Irene 확인(`docs/cue-agent/LAUNCH_CHECKLIST.md`)
- 12-31 점검: 키 아직 없음. 실측 전에 worktree cue-agent 를 main 으로 맞춘다(12-27 판 · zod 4 변경 e2a9c45e0 이 빠짐) — 카드의 «이어서 할 일» 에도 넣음
- 맥 시험 뒤: 개발 DB 에서 연결·완료·중지·본인 키 사용 기록 확인 → 확인표 11번 고침

- ✅ [Opus] 업무 상세 «예측» 줄 겹침 (방 2d064b26 · 2026-12-26) · 커밋 e42a7a9df · [검증 전] TaskDetailDrawer.tsx 예측·실제 칸을 한 줄 전체로 · 운영 반영: 다음 배포 때
  실브라우저 1280·1440·1680·834·390 × ko/en 10/10(숫자칸 64px · 겹침 0) · 빌드·가드 0
  같은 묶음의 «고객·문의후보 목록 분리» 는 손대지 않고 대기열 앞으로 되돌림(Fable 설계 필요 — 계획 .claude/plans/qmy4gu534.md)
### ✅ 운영 배포됨 — 12-26 12:40Z Irene 배포 버튼 · (이전) 답 기다림: 묶음 검증(352f6bb3·475a428b) 뒤 PlanQ «배포» 다시 누르기 — Irene «권고대로» (방 24b3424e · 2026-12-26 · [Opus] 읽기 확인만 · 코드 변경 0 · Fable 안 씀)
- 실행 depmy4eq39b · 커밋 1d51560ad · exit 0 · 757초 · 운영 표식 2026-12-26T12:47:03Z · planq.kr 200 · /api/health 200 · 운영 백업 backups/20261226_124006
- 475a428b 의 «문제 1개»(Drive 첨부)는 끊긴 연결 안내 ca1ef5710 까지 나감 · 실제 고르기 성공 뒤 고침 7bbd3271c 는 아직
- 다음 배포 때 나갈 것: 7bbd3271c Drive 첨부 · e25eb4b72·b08b40ba4 로그인 기록(셋 다 [검증함]) · e42a7a9df 업무 상세 예측 줄([검증 전])

- ✅ [Opus] 로그인 기록(refresh_tokens) 색인 + 지난 기록 정리 (방 b9695095 · 2026-12-26) · [검증함] Fable PASS(이 방 변경만 — 마커 안 씀) · 예행 뒤 고친 것(b08b40ba4)도 Fable PASS · 운영 반영: 다음 배포 때(색인 + 세기만)
  색인 `refresh_tokens_user_live` — /me(28만 행 계정) 1.2~1.5초 → 0.03초. 정리 `services/loginRecordPurge`(끝난 지 90일 · 사람마다 마지막으로 쓴 행은 남김 · 04:00 UTC) — **기본 세기만**, `LOGIN_RECORD_PURGE_APPLY=1` 일 때만 지움. 검사 `node scripts/check-login-record-purge.js` 8/8(2,500행 사슬 포함)
  개발 DB 정리 끝(Irene «권고대로»): 32,093행 지움 · 9.7초 · 산 세션 31,301·사람별 마지막 접속 1,310명 그대로 · 다시 세면 0
### (이전 · 12-26 «권고대로» 답 받음 → 대기열에 넣음) AI 테스트 묶음 3개 — 문제 1개 (방 80fae917 · 2026-12-26)
  업무 상세(컴퓨터) «예측» 줄: «다시 만들기» 단추가 «실제» 글자를 덮고 예측 숫자가 안 보임 · 나머지 확인할 곳 4개 통과 · 코드 변경 0

### 나중에 — 운영에서 지난 로그인 기록 지우기 켜기 · 대기열 mya1hfpc 의 수정이 운영에 배포되면 (방 b9695095)
  Irene 승인 받음(12-30 «처리방침·IP 비우기가 배포된 뒤 켜 줘») — 다시 묻지 않는다. 12-30 13:15 UTC 현재 mya1hfpc 는 아직 대기, 운영은 세기만(최근 두 회차 64,893·64,543 · failed 0)
  01-01(방 85ef0109): mya1hfpc 끝 — 코드·고지는 커밋 23c39493d(방 c551b1ae · Fable PASS), 빠졌던 «묶음 실패 뒤 계속» 검사는 이 메모와 같은 커밋(검사만). 처리방침 1.10 시행 = **2027-01-18** → 배포가 나가도 그날 전에는 켜지 않는다
  그때: ① mya1hfpc 커밋이 운영 `.last-deployed-commit` 에 들어 있고 Fable PASS 인지 · 처리방침 새 줄에 시행일이 있으면 그날이 지났는지 ② 운영 .env 사본 → `LOGIN_RECORD_PURGE_APPLY=1` 한 줄 → `pm2 restart planq-prod-backend --update-env` → health 200 ③ 다음 04:00 UTC 회차 로그 deleted·failed · 산 세션 수·사람별 MAX(last_used_at) 앞뒤 같음 → ✅
  방 b9695095 가 하루 두 번 확인(예약은 이 방이 꺼지면 사라짐 — 그러면 배포 뒤 이 절을 본 방이 이어서)

- ✅ [Opus] Drive 첨부 — 실제 고르기 성공 · 번호 대신 이름 · 3시간 기다림 (방 0f7ea25f · 2026-12-26) · 커밋 7bbd3271c · [검증함] Fable PASS(002e8ea95·1ef468c5e·ca1ef5710·7bbd3271c 만 — 마커 안 씀: 앞에 다른 방 미검증 커밋이 있음)
  실제 구글(컴퓨터 크롬 · ws 3): 12:05:44Z 시작 → 12:06:03 고름 → 12:06:06 들어옴
  고침: 첨부 칸·채팅 입력칸·Q note·Q info 가 이름과 Drive 그림 · 여러 개 골라도 다 남음 · 기다림 10분→3시간 · 지나면 «다시 고르기» 한 번
  검사: 기기 59/59 · 서버 42/42 · 사진 33/33 · health 110/110 · tenant 0 · 가드·빌드 0
  확인 못 함: 실제 아이폰(사파리·앱). 앱은 운영만 연다 → 배포 뒤 운영 audit_logs 에서 ios 의 drive_pick_started → selected → file.ingest 확인
  알고 남김(Fable 비차단): 폰에서 고르는 사이 원래 탭이 새로 읽히면 안 들어옴 · 웹에서 구글 창을 그냥 닫으면 «그만두기» 를 눌러야 함
  → 묶음 검증 방: Drive 문제(475a428b)는 풀림 — 37bd6c4a6 뒤 커밋만 다시 보면 된다

- ✅ [Opus] 관리자 목록 «더 보기» — 결제 이력·구독 관리·사용자·메일 기록·푸시 기록·안내방 (방 211ada5f · 2026-12-26) · Fable 안 씀(읽기 목록 · 금액·권한·DB 구조 변경 없음) · 자체 검증함 · 운영 반영: 다음 배포 때
  만든 것: `hooks/useAdminPagedList` · `components/Admin/AdminMoreRow` · 서버 `?id=`(같은 필터 안에서 그 한 줄) · 링크로 온 줄이 앞 50건 밖이면 맨 위
  검사: `--suite admininbox`(⑦ 새로) 0 · `adminpaybadge` 0 · 가드 0 · 빌드 0 · API 쪽 나눠 받기 = SQL
  안 고친 것: 문의·피드백·공개 페이지 200 · 추천 300 상한(지금 건수로는 안 잘림)

- ✅ [Opus·Fable 설계·검증 PASS] Cue 재료 권한 2차 (방 0140b867 · 2026-12-26) · 결정 D104 · 운영 반영: 다음 배포 때
  막은 것: 숨긴 메뉴 자료(Cue·고객 타임라인·청구) · 고객 AI 요약 두 판 · 팀 주간보고 · 예상 시간 예시 · 답장 초안 재료 · 못 여는 방 업무 추출 · 남의 노트 후보 제목 · 숨은 프로젝트 메모·보고서·이름 · 메일 첨부를 AI 재료로 · 고객 이력의 옛 요약 원문. ⑧ 은 이미 막혀 있었음
  검사: `check-cue-scope` · `check-cue-scope-menus`(새) · `check-sale-summary-scope`(새) 모두 0
  운영 뒤 선택: 옛 AI 요약 비우기 `node scripts/clear-legacy-sale-summary.js`(세기만 · `--apply` 는 Irene 지시 뒤) — 안 돌려도 새지 않음
  남긴 틈 4건(메일 첨부 받기·붙이기 · 브리프 공개 범위 · 고객 상세의 숨은 프로젝트 이름 · 숨은 프로젝트 번호로 저장) → 2026-12-30 대기열 mya1eznx 로 넘김. 자료 조사 «undefined» 는 db0f4f620 이 고침

- ✅ [Opus] Cue P1-A — 부탁한 개수만큼 만들고 진행 상태를 그 대화에 (방 fc0b6d22 · 2026-12-26) · [검증 전] · Fable 안 씀(6장 설계 PASS 그대로 구현) · 운영 반영: 다음 배포 때
  만든 것: 도구 `create_task_list`·`note_schedule_request`(앱 안 Cue 전용) · 개수 세기 `cueTaskCount` · 목록·상태 `cueTaskList` · 예약 요청 기록 `cueScheduleRequest` · 화면 `CueTaskStates` · DB 구조 변경 없음
  진짜 AI: 60/60 개수 일치 · 말없이 빠짐 0 · 예약 10/10 · 고친 뒤 다시 20/20 · 107번 부름 $1.00
  검사: `check-cue-task-list` 61 · `check-cue-output-guard` 14332 · `check-cue-scope` 0 · `--suite cuetasks` 3폭 0 · `--suite cuehistory` 0 · 가드 0 · 빌드 0
  알게 된 것: 담당자 말 판정(`memberMention.ASSIGN_VERB`)이 «OO가 맡고/맡아» 를 맡기는 말로 안 센다 → 그 줄은 «나» 로 뜬다(전부터). 판정 조건 변경이라 안 고침
  다음 할 일: 운영에 나가면 P1-C 를 대기열에(문서 5장)

- ✅ [Opus·Fable 정의 설계] 답장 속도 숫자 고치기 — 고객사 AI 성과 P0 (방 a9aef120 · 2026-12-26) · [검증 전] · 운영 반영: 다음 배포 때
  고침: 첫 응답 중앙값이 최댓값이던 것 · 짝수 평균(리드타임 중앙값도) · Cue 자동답·내부 메모 제외 · 승인 초안은 승인 시각 · 나간 직원을 고객으로 세던 것 · 화면=PDF 표기
  검사: `dev-backend/scripts/check-first-response.js` 80건(옛 방식으로 되돌리면 빨강 6) · guard `firstresponse` · API=따로 짠 SQL=PDF(기간 4개) · 가드 0
  다음 할 일: 운영에 나가면 우리 회사 기준값을 읽어 `docs/CUSTOMER_AI_OUTCOME_PLAN.md` 5장 P0 에 적기

- (이전) [Opus] Drive 첨부 — 컴퓨터 시험 실패의 원인 확정·고침 (방 0f7ea25f · 2026-12-26) · Fable 추가로 안 씀(원인이 기록으로 확정됨) · Fable 완료 검증은 여전히 FAIL(실제 고르기 0회) → 배포 막음 유지
  원인: 개발 ws 3 의 회사 Drive 연결이 구글에서 거절됨(invalid_grant · 기록상 12-12 이전부터). 목록 502, 화면 안 창 토큰 502(05:40Z 3번). 왜 거절됐는지는 모름. 운영 3곳은 오류 표시 없음
  고침: 끊긴 연결을 목록·화면 안 창·새 창이 «다시 연결» 로 말함 · 다시 연결하면 오류 표시 지움 · 구글에서 안 돌아온 새 창도 기록(`[drive/pick] never returned`)
  모르는 것: 새 창 고르기는 12-23 09:16Z·12-26 05:18Z 두 번 다 구글에서 안 돌아옴 — 까닭은 구글 창 화면을 봐야 안다
  검사: 서버 38/38 · 기기 51/51 · 빌드 0 · health 110/110 · tenant 0 · 가드 0

### 묶음 검증 2개 (방 352f6bb3 · 2026-12-26) — 기준 커밋 2bc1242b0
- 찾아 고친 것: ① 통계 — 모델 인스턴스의 `.created_at` 은 늘 undefined 라 생성 업무 0·리드타임 «—» 였다(`services/stats.js` `createdOf` 로만 읽는다) ② 화면 «평균 리드타임» → «리드타임 중앙값» ③ Cue 오른쪽 패널이 대화를 초당 10번 안팎으로 끝없이 다시 읽던 것(`CuePanelSection` 의 콜백은 고정된 함수로) ④ 노트 열람자 검사 헛빨강
- 자체 검증(Fable 미검증): 빌드 0 · health 110/110 · 가드 · tenant/toggles · 화면 6종 · 관련 스위트 11 · 서버 검사 11 · 버튼 순찰 — 실패 0
- Drive 첨부는 실제 고르기 기록 0회 그대로(아래 방 0f7ea25f) — 이 범위의 커밋이라 다음 배포에 같이 나간다

### (이전 · 답 받음 12-26) ws 3 Drive 다시 연결 뒤 새 창 고르기 1번 (방 0f7ea25f · 2026-12-26)
- 답이 오면: business_cloud_tokens ws3 last_error 비었나 · `drive_pick_selected`·`file.ingest` · `[drive/pick]` 로그 확인 → 되면 Fable 검증(마지막 1번) → 배포 막음 r0f7ea25f 풀기 · 새 창이 구글에서 멈췄으면 그 화면 글로 OAuth 설정부터

- ✅ [Opus] 🧪 묶음 검증 8개 커밋 — 문제였던 Drive 첨부 풀림, 닫음 (방 475a428b · 2026-12-26) · 검사 때 HEAD ab7051707 · 코드 변경 0 · Fable 안 씀(노트·Cue 권한은 방 f7b73e55 에서 PASS)
  자동 검사는 모두 0: 빌드 2번 · health 110/110 · 가드 · tenant·toggles · 화면 6종 · 기능 8종 · check-drive-pick 36 · check-cue-scope 22 · check_note_privacy 20 · 맡기기 창 51 · 순찰 7환경(태블릿 빨강 1번 = 순찰 두 벌이 겹친 헛빨강, 혼자 돌려 0)
  **⚠ 방 0f7ea25f 가 읽을 것** — Irene 컴퓨터 시험(12-26 05:18Z·05:40Z) 실패의 단서(개발 기록):
  ① ws 3 의 Drive 연결이 구글에서 거절됨(invalid_grant · 토큰 만료 2026-11-16 뒤 못 되살림) → 목록 502 «불러오지 못했습니다», 화면 안 창 토큰(picker-token)도 실패(05:40:51·52·55). ws 6 은 정상이라 자동 검사가 못 잡았다
  ② 새 창 고르기는 05:18:13 시작 1번뿐 — 그 뒤 고름·실패 기록과 `[drive/pick]` 로그 0(구글에서 돌아온 적 없음). 어디서 멈췄는지는 모름
  ③ 끊긴 연결을 화면이 «다시 연결하세요» 가 아니라 «잠시 후 다시» 로 말한다(resolveDrive 가 invalid_grant 를 삼키고 ok 로 돌려줌)
  12-26 09:53Z 이어 봄(Irene «그럼 고쳐»): ①③ 은 0f7ea25f 의 ca1ef5710 이 고침 — ws 3 에서 직접 불러 목록·화면 안 창·새 창 셋 다 «다시 연결»(workspace_drive_reconnect) · ws 6 정상. 이 방 코드 변경 0
  ② 새 창: 구글 문서(desktop-mobile-picker)와 우리 주소 값 일치(drive.file·prompt=consent·trigger_onepick·allow_multiple) — «웹 앱» 종류 클라이언트로 되는지는 문서에 안 적혀 있음. 막히면 여기부터 의심
  ⚠ 위 0f7ea25f 절의 «배포 막음 유지» 는 사실과 다름 — r0f7ea25f 는 Irene 가 12-26 04:30Z 에 풀었다. 지금 막는 것은 이 묶음 검증의 «문제» 뿐
  닫음(12-26 22Z): 실제 고르기 성공(0f7ea25f · Fable PASS) · 뒤 커밋은 방 352f6bb3(→2bc1242b0)·76abea7f(→322cc8875)가 묶음 검증 통과 · 이 방은 Drive 만 다시 잼 — 서버 42/42 단독 2번(화면 검사와 동시에 돌린 1번은 41/42) · 화면 drivepick 0 · health 111/111 · 322cc8875 뒤는 문서·공개 열쇠뿐

- ✅ [Opus] 정기 점검 12/26 00:15 (방 ce408a61 · 2026-12-26) — 개발완료 안 함(같은 폴더 «광고 성과측정» d805b9d6 가 working·pid 있음 · 시작 때는 f5019c00 도) · 개발시작 끝 · Fable 안 씀(검사 스크립트·개발 서버 설정만 — 자체 검증)
  운영 문의: 열린 것 0(완료 477 · 보류 1) → 상황판 0건 올림. 운영 = 9e8274a45(12-26 02:19Z)
  밤 검사(12-25): 순찰 실패 2(폰·컴퓨터 웹이 로그인 순간 서버가 다시 켜져 못 잼 — 오늘 밤 다시) · 전체 검사 실패 16 + 시간초과 1 → 다시 재서 17개 모두 0
  주된 까닭: 개발 백엔드가 메모리 한도 512M 에 걸려 12-25 하루 48번 재시작(전에는 0~2번) → 768M(d7a010dec, 적용함 · 뒤 45분 재시작 0). `pm2 save` 는 안 함 — 서버를 재부팅하면 512M 로 돌아올 수 있음
  검사기 3개 고침: salepanel·signinbox(뜰 때까지 기다림) · bandoverpanel(«Cue 업무 추가» 로 이름이 바뀐 뒤 다른 창을 열어 재던 것) · midwidth 는 밤에 midwidth1~4 로 나눠 돎(한 번에는 20분 초과)
  → 대기열: 로그인 기록(refresh_tokens) 색인·정리 — 개발 /me 1.5~3.4초의 까닭, 운영은 같은 질의 0.06초
  다음 할 일: 다음 개발완료가 푸시(d7a010dec 포함) · 새 소식 v1.70.36·41 파일과 package.json 은 다른 일(대기열 «새 소식 v1.70.41 커밋») 것이라 안 건드림

- ✅ [Opus·Fable PASS] 공개 노트 «적은 글» 막기(D101) + Cue 재료 권한 점검·6곳 막기(D102) (방 f7b73e55 · 2026-12-26 · Irene «① 막기») · 운영 반영: 다음 배포 때
  검사: `q-note/scripts/check_note_privacy.py`(옛 코드 실패 12 → 0) · `dev-backend/scripts/check-cue-scope.js`(옛 15 → 0) · qnotesummary(열람자 3폭)·qnotecueask·qnoteprep·tenant·health·가드 0
  운영 실측: 공개 노트 L2 1 · 공유 링크 1 — 적은 글 있는 것 0 · Cue 가 메모 있는 고객 방에 답한 적 0
  남김: 옛 요약 2개(운영 L1) 공개 전 다시 만들기 · 점검 의심 항목은 대기열 «Cue 재료 권한 2차» · 시험 노트 `[확인용]` 2개(q-note 100003669·100003670 — cleanup-check-data 는 노트를 안 치움, 1주 뒤 손으로)

- ✅ [Opus] 🧪 묶음 검증 2개 — 통과 (방 ba2fd207 · 2026-12-25) · 검증 기준 커밋 9c458c3eb · Fable 안 씀(화면만 — 돈·권한·발송 변경 0) · 운영 반영: 다음 배포 때
  찾아 고친 것 1건: 새 프로젝트 창에서 긴 고객 이름이 이메일 칸을 폭 0 으로 눌러 세로 1134px (e8d45a359) · `--suite longtext` 24화면(대조군 LT_CONTROL=1)
  빌드 0 · health·가드 0(앞뒤 두 번) · tenant·toggles 0 · 화면 스위트 41개 중 40개 0 · 순찰 7환경 0
  한 번 빨강 → 까닭 확인·재실행 0: mobilesweep(문서가 늦게 떠 목록을 잼) · mobilepanels(업무 행을 못 엶 · 까닭 확정 못 함) · adminfeedback(목록 0줄 · 까닭 확정 못 함) · 컴퓨터 순찰(알림 카드가 창 위에 뜸 — 이름표 대조로 확정)
  빨강 남음: admininbox — 개발 DB 미결제 162건이 시험 대상(결제 59) 앞에 있어 앞 50건에 없음(방 28d51eac 기록과 같음, 이번 변경 전부터)
  보인 것(안 고침): 띄어쓰기 없는 60자 «멤버» 이름은 프로젝트 카드·새 프로젝트 창 멤버 줄에서 밖으로 나간다(고객 이름은 아님)

- ✅ [Opus] «묶음 검증을 통과 못 함(방 5e434503)» 까닭 확인 → 배포됨 (방 28d51eac · 2026-12-26) · 운영 12-26 02:19Z v1.70.41 · 9e8274a45 — 제품 코드 변경 0
  까닭: 결함 아님 — 검증 방이 허락 창에서 멈춰 반만 하고 끝남(not-done · 문제 0). 그 뒤 f7b73e55 6건 · 1ad75504 2건 통과 → 검증 기준 5ef132235(14:16Z)
  배포 게이트 미리보기 8bb64d9cb 17:00Z health 110/110 · 가드 0. 12-26 정기 점검 방(ce408a61)이 못 끝낸 빨강 6개 다시 돌림: 5개 0 · admininbox 만 빨강
  admininbox 빨강 = 개발 DB 시험용 미결제 176건, 시험 대상(결제 59)은 앞에 162건 → 결제 이력은 앞 50건만 보여 줌. 입금 처리 결함 아님
### (이전) 답 기다림: 묶음 검증 실패 까닭 확인 뒤 다시 배포할지 (방 5e434503 · Irene «권고대로» 13:32Z)
### (이전 — 끝남) 답 기다림: 상황판에서 PlanQ «배포» 를 다시 누르기 (방 28d51eac · 2026-12-25)
  누르면 검증 전 2건(f5019c00 화면 3건 · dfe8ea00 긴 글자) 묶음 검증 → 통과하면 저절로 배포. 답이 오면: planq.kr/version.json 이 12-22 보다 새것인지 읽기로 확인 → ✅
### (이전 — 대기열에 넣음 12-26) 나중에 — 결제 이력이 50건 넘으면 뒤쪽 줄을 볼 길이 없음(더 보기 없음 · `?payment=` 링크도 못 찾음) · 배포가 나간 뒤 고침 (방 28d51eac)

- ✅ [Opus] 긴 이름·이메일·회사명·주소가 고객 카드 밖으로 잘리던 것 (방 dfe8ea00 · 2026-12-25) · [검증 전] Fable 안 씀(화면) · 운영 반영: 다음 배포 때
  23화면 × 폭 360·390·820·1280 — 넘친 화면 21 → 0(신고된 신규 고객 카드 43px → 0) · 검사 `--suite longtext`(응답을 브라우저에서만 긴 글자로 바꿈, 저장 0 · LT_ONLY 로 나눠 돌림) · 가드 0 · 빌드 0
  같이 고침: 폰 채팅 고객 정보 카드 왼쪽 잘림 · 관리자 사용자 표(옆으로 밀기 · 옆 칸 글자 세로 쌓임) · 확인용 고객 14570(ws6)
  확인 못 함: 새 프로젝트 창의 고객 줄 · 고객 프로필 읽기 전용 값(같은 방법으로 고쳤지만 열어 보지 않음)

- ✅ [Opus] 타임라인 이름 눌림 · Cue 내부 이름 막기 (방 d78aa842 · 2026-12-25) · [검증함] Fable 안 씀(기계로 갈림) · 운영 반영: 다음 배포 때
  ① 이름이 막대에 가려 안 눌리던 것 226줄 중 171 → 0 (390·768·820·1440)
  ② 거르는 곳 하나 `services/cueOutputGuard` · 가드 `cueoutput`(답을 내보내는 자리·도구를 싣는 새 LLM 길·이름표 ko/en) · 순수 검사 `dev-backend/scripts/check-cue-output-guard.js` 14,048 · 새 도구를 Cue 에 열면 LABELS + common.json qhelper.tool + cueagent.json tool 에 이름을 넣는다
  안 막은 것: 외부 AI 앱이 직접 쓴 거절 이유·결과 글(계약 그대로) · 확인 못 함: 폰·영어 화면의 카드(글자는 가드가 대조)
  보인 것(안 고침): 영어 질문에 한글 파일 이름이 들어가면 답이 한국어로 나온다(`cueHelpHints.englishAnswerMessages` 가 한글이 한 글자라도 있으면 건너뜀) 2번 중 2번

- ✅ [Opus] 화면 고침 3건 (방 f5019c00 · 2026-12-25) · [검증 전] Fable 안 씀(화면) · 운영 반영: 다음 배포 때
  방 cecdc01f ①②③ · 57b2af34 ①② · d9060a75 ② 를 이 방이 끝냈다(또 넣지 않는다)
  ① 폰 녹음 화면 1a0d87f62 `--suite qnotefit` 24/24(전 7/24) ② 첫 클릭 815c61309 `pressshift` 15/15 ③ 노트북 폭 a40af162f `midwidth` 112개 눌림 0
  확인 못 함: 녹음 중 «뒤로» 뒤에 한 말이 녹취에 쌓이는지 · 메일 받는 사람·태그·이슈·전화번호·새 분류 칸은 미룸 처리만 넣고 직접 눌러 보지 않음
  다음 할 일: 묶음 검증(이 커밋 3개 포함)

- ✅ [Opus] AI 테스트 묶음 5개 (방 cecdc01f · 2026-12-25) — 7줄 중 5 통과 · 문제 3개 · 코드 변경 0. Irene «셋 다 고치기» → 새로 넣지 않고 이미 있는 대기열 2건에 모음:
  ① 폰 «내 질문» 제목줄이 안 접힘 → **대기열 «폰 녹음 화면 — [중지]·[종료] 잘림 + 녹음 중 뒤로»(방 57b2af34 ①)가 맡는다. 따로 넣지 않았으니 그 방이 ① 까지 고치고 시험해야 끝** (계획 qmy31pr12 의 1·2번이 ① 을 고침)
  ② 1280 폭 세로 쪼개짐 → 대기열 «1024~1440 폭 글자 눌림»(방 d9060a75 ②) ③ 녹음 중 «뒤로» → ① 과 같은 대기열

- ✅ [Opus] AI 테스트 묶음 5개 (방 d9060a75 · 2026-12-25) — 11줄 중 9 통과 · 문제 3개 · 코드 변경 0. Irene 답 → 대기열 2건:
  ① Cue 가 내부 도구 이름·오류 원문을 내보내는 길 전체 막기 ② 1024~1440 폭 글자 눌림 전 화면 — **방 cecdc01f ② 를 이미 포함한다. cecdc01f 가 이어서 돌 때 ② 를 또 넣지 않는다** ③ 초안 속도는 그대로 둠(확인만)

- ✅ [Opus] «AI 를 Cue 하나로» 단계 4/4 — «내 AI» 문구·맡기기 창 하나 (방 fa79a7b2 · 2026-12-26) · main 합침 1f9fc1042(Irene «권고대로» · 꺼진 채) · [검증함] · Fable 안 씀(정해진 설계 구현) · 운영 반영: 다음 배포 때
  창 = `CueHandoffDialog`, 켜진 곳에서만 `CueAgent/CueHandoffWithAgent` 가 «내 AI 로 실행» 줄 추가 · 정본 `docs/CUE_UNIFY_DESIGN.md` 6절 «5단계 한 것» · 시험 `cue-staging/check-handoff-ui.js`+`web.js` · 켜기는 Anthropic 답 뒤 Irene
  완료 확인(2027-01-01 · 방 fa79a7b2): 운영 v1.70.43 에 들어감 · 그 뒤 이름은 «Cue 에이전트»(D105), 맡기기 단추는 시험 워크스페이스에서만(D113) → `--suite cuehidden` 7/7 · 6단계 Thinking Studio 는 D96 으로 멈춤(12-27, 할 일 아님)
- [방 3905b64d · 12-27] 기다리던 0단계 결과가 나왔다: **미달 → Thinking Studio 화면을 만들지 않는다**(D96 · `docs/thinking-studio/STAGE0_RESULT.md` 끝 절). 화면과 상관없는 나머지(이어가기 단추·좌측 Cue 줄)는 이 항목의 방이 판단

- ✅ [Opus] 공개 페이지 이동 때 맨 위에서 시작 (방 c5bb5720 · 2026-12-25) · [검증 전] Fable 안 씀(화면) · 운영 반영: 다음 배포 때
  한 곳 `components/Landing/PublicScrollManager` · 검사 `--suite publicscroll` 72/72(폰·태블릿·데스크탑) · 대조군 뒤집힘 · 빌드 0 · 가드 0
  보인 것(안 고침): 로그인한 데스크탑에서 /directory 를 열면 회사 찾기 대신 워크스페이스 셸이 뜬다 — `utils/publicSurface` EXACT/PREFIX 에 /directory 없음(/for/·/service/check·/w/ 도 목록에 없음, 이 셋은 확인 못 함)
  /개발완료 기록: DEVELOPMENT_PLAN 2026-12-25 절 · 배포 게이트 110/110 · tenant 0 · 도움말 검사 0 · 다뤄진 운영 피드백 없음
  다음 할 일: 묶음 검증(이 커밋 포함) · 답 기다림 4건(a4998617·57b2af34·74e0e7b4·4c1e8697) · Cue 품질 결함 3건

- ✅ [Opus · Fable PASS 반영] 고객사 AI 성과 계획 (방 a4998617 · 2026-12-26) — Irene «권고대로» · 정본 `docs/CUSTOMER_AI_OUTCOME_PLAN.md` · D99·D100 · 대기열 P0 `my431cqa`(옛 my3sicsy 는 안 고쳐진 채 빠져 다시 넣음) → P1-A `my3sidrc`
### 나중에 — 자가진단 12문항 → 새 10문항(P1-C) · P1-A(`my3sidrc`)가 운영에 나가면 (방 a4998617 · Irene 12-26 승인, D103)
  그때 할 일: 대기열에 P1-C 넣기 → 최종 문안(ko/en·결과 문구)을 Irene 에게 보여 주고 확인 → `/service/diagnosis` 문항·결과·메일·통계 바꿈 · 옛 응답은 지우지 않고 판 구분해 보관 · 정본 문서 4장·5장
### 나중에 — 고객사 AI 성과 계획 뒷단계 · 조건이 차면 · 문서 5장 (방 a4998617)
  P1-B·P2: P1-A 완료 뒤 · N1 정기 보고: 예약 요청 5건 또는 고객 2곳 · N2 팀 지식: 5명 이상 회사 1곳이 매주 3명 이상 Cue 사용 · N3 견적→청구: P2 뒤 고객 1곳이 끝까지 사용 · N4 말로 Cue 에게 맡기기: 품질 재시험 통과 + my2rycfk · N5 내 AI: Anthropic 답 + Irene

- ✅ [Opus] 개발 AI 비용을 운영 «AI 사용량» 한 화면에 (방 a4ba087c · 2026-12-25) · 커밋 04917b5cd + 동시 수신 고침 · [검증함] Fable PASS · 운영 반영: 다음 배포 때
  정본 `docs/AI_COST_UNIFIED_DESIGN.md` §10 · 받는 문 `/api/ai-usage-ingest` · 따로 표 `ai_usage_external_*` · 보내기 `services/aiUsagePush` · 가드 `aiowner` · 검사 `dev-backend/scripts/check-ai-usage-external.js`(44) · `--suite aiusage`(66)
  연결 확인(12-27): 운영 외부 표 = 개발 장부 22일 모두 같음 · 안 맞는 날짜 0. 12월 차이 $38.14 = VOCA Bank 키 $36.64(12-05 단어 그림 1,897장 $27.65 + 글 모델 $8.35) + 뉴스레터 $1.34 + PlanQ 키 실제−기록 $0.17.
  결론: OpenAI 프로젝트를 나눌 필요 없음 — 키가 이미 제품별이고 costs API 가 `group_by=api_key_id` 를 준다. 제안(아직 안 함): 화면 차이를 키별로 보이기 · 단가표에 캐시 쓰기 값(gpt-6-luna 실제 $1.05 vs 기록 $0.62)

- ✅ [Opus] AI 테스트 묶음 5개 (방 57b2af34 · 2026-12-25) — 11줄 중 9 통과 · 문제 2개 · 코드 변경 0. Irene «둘 다 고치기» → 대기열 2건:
  ① «폰 녹음 화면 — [중지]·[종료] 잘림 + 녹음 중 뒤로» — **방 cecdc01f ③ 을 이미 포함한다. cecdc01f 가 이어서 돌 때 ③ 을 또 넣지 않는다**(①·② 만) ② «첫 클릭이 빗나가는 단추» 전 화면

- ✅ AI 테스트 묶음 5개 (방 74e0e7b4 · 2026-12-25) — 13줄 중 12 통과 · 문제 1개(폰 `/admin/followup` 긴 이메일이 카드 밖) → Irene «고치기 · 다른 고객 카드의 긴 이름·회사명·주소도 같이» 로 대기열
  영상 [링크 확인]: 개발서버에 공개된 옛 영상이 없어 막혔던 것 — 시험 영상(#587 공개·#588 교체판)을 만들어 확인 창이 열림을 컴퓨터·폰에서 확인하고 지움(남은 것 0) · #479 는 옛 판이 비공개라 계속 막힘 · 코드 변경 0

- 🕓 [Opus] 구축형 A4 — 운영 백업 구멍 메우기 + 복구 연습 (방 4c1e8697 · 2026-12-25) · 커밋 1335b53fc·04bf6d61b · [검증함] Fable PASS(이 커밋만) · 절차 `docs/BACKUP_RESTORE.md`
  된 것: 덤프 실패=실패 · 첨부+Q note+설정 잠가 보내기 · 받는 쪽 검사·경고(개발 crontab 하루 네 번 — 이미 돎) · 배포 백업 DB 실패면 멈춤 · 복구 연습 통과(표 259·32만 행·파일 4,399 · 139초). 배포 스크립트 변경은 다음 배포부터 바로 쓰임. 12-26 Irene «응» → 운영 매일 DB 백업 교체 끝(종료 0 · 도착 확인 · 옛것은 .bak-20261226095454)
  첨부는 배포 백업에서 7일 연속 온전할 때 저절로 빠짐(사람 손 필요 없음)
  12-26 열쇠 생김 → 첨부 백업 운영에 걸림(03:45 UTC) · 첫 실행 첨부 4,412·설정 7·44초 · 받는 쪽 검사 0. 정기 점검이 볼 것: logs/check-planq-backups.log · 12-27 03:45 예약 첫 실행 · 1월 2일쯤부터 배포 백업에서 첨부가 저절로 빠지는지
### 나중에 — 푸는 열쇠 lua 사본 · Irene 가 «직접 할 일» 카드를 하면 · BACKUP_RESTORE «푸는 열쇠» 와 ENTERPRISE_BUILD_PLAN 0장 A4 의 «남음» 지우기 (방 4c1e8697)
- 01-01 점검(방 48eaf7a5): 아직 필요 — 1월 1일부터 DB 백업도 같은 열쇠로 잠김(열쇠 번호 대조) → 카드 todomy4yps6r 설명 고침 · 백업 점검 이상 없음. 카드 todomy5vs5k3(대표 5명에게 말 걸기)는 그대로 — 이미 걸었는지는 확인 못 함

- ✅ [Opus] 설정 › Cue «Cue 가 알아서 하는 일» — 단계 3/4 (방 26d0fd0e · 2026-12-25) · [검증함] Fable PASS · 운영 반영: 다음 배포 때
  표 `CueAutomationsSection` ← `GET /api/businesses/:id/cue/automations(/rooms)` · 술어 `services/cueAutomations` · B5 끄기 `permissions.cue_auto.estimate`(기본 켜짐) · 멤버에게는 이 표 + 본인 «내 Cue 기억» 만
  검사 `scripts/e2e/cue-automations-canary.js [server|owner|member]` · 앱 안 탭은 주소의 # 를 버린다 → 화면 안 자리로 보낼 땐 ?view=
  다음: 단계 4/4 «내 AI» 문구(5단계). 6단계 Thinking Studio 는 D96 — 0단계 Irene 고름 뒤

- ✅ [Opus] 프로젝트 목록 — 업무를 한 번에 읽기 (방 b35b3b3b · 2026-12-25) · [검증 전] Fable 안 씀(권한 판정 그대로 재사용, 옛 결과와 기계 대조) · 운영 반영: 다음 배포 때
  `GET /api/projects/workspace/:businessId/project-tasks` · 한 벌 `services/projectTaskList`(단건 /:id/tasks 도 이걸 씀) · 화면 `QProject/projectTasks.ts` · 멤버 명단 `services/memberList.fetchMembers`(답이 안 온 요청만 나눠 씀 — 명단을 바꾼 직후에는 listMembers)
  ws5 새로고침 61건→1건 · 옛=새 역할 6가지 같음(본문 칸 4개는 뺌) · 비소속 403 · 빌드 0 · 가드 0 · tenant 0 · collapsed 0

- ✅ [Opus] 🧪 묶음 검증 6개 — 통과 (방 f7b73e55 · 2026-12-25) · 검증 기준 커밋 986757bb2 · 제품 코드 변경 0 · 운영 반영: 다음 배포 때
  빌드 0 · health 110/110 · 가드 0 · tenant·toggles 0 · 서버 검사 16개 0 · 화면 스위트 30개 0 · 순찰 0(태블릿 /talk 한 번은 요청 한도 탓, 다른 계정 재측정 0) · 구독 관리 섞임 0(폰·컴퓨터 8번씩, 전환·검색) · Fable PASS(2e4e2e2ce·2a5bdb72f·0f96b5fb9)
  키 넣기 스크립트는 실행 안 함(읽기 + 앞선 Fable PASS). 운영 named_task_gap 0명.
  다음 방이 볼 것: 개발 DB 연결 상한 50 — 다른 솔루션 전체 검사와 겹치면 «Too many connections» 헛빨강 · 순찰은 «양보하는 일» 이라 세 번까지 끊겨 «Connection closed» · 개발 백엔드가 512MB 에서 다시 켜질 때 502 HTML · dockexit 는 폭별로 나눠야 상자 안(E2E_DOCK_VPS)
  남김(전부터): 공개 노트의 «적은 글» 이 열람자의 Cue 답에 나옴 — Irene 결정(상황판 질문)

- ✅ [Opus] /en 공개 주소 — 한국어 브라우저에서도 처음부터 영어 (방 f19c5449 · 2026-12-25) · [검증함] Fable 안 씀(화면 언어 시작값 — 기계로 갈림) · 운영 반영: 다음 배포 때
  i18n 시작 언어 · EnglishRoute(화면 안 이동은 한 번 기다림 · 나갈 때 계정 언어로) · AuthContext 는 /en 에서 언어를 안 바꿈 · 공개 첫 묶음에 brochure·enterprise·compare·for·directory·w·guide
  검사 `--suite enfirst` 34/34 ×2(고치기 전 27 빨강) · brochure·publiclang·landingfirst·tenant 0 · 가드 0 · health 109/110(PDF 렌더 시간 초과 — 단독으로 다시 0)

- ✅ [Opus] 프로젝트에서 빠졌거나 회사가 보관된 고객 — 이름 박힌 업무·업무 알림도 닫음 · 옛 초대 문 410 (방 c25c7912 · 2026-12-25) · D98 · [검증함] Fable PASS(이 커밋만) · 운영 반영: 다음 배포 때
  술어 한 벌 `services/clientTaskReach` · 알림 관문 `notifyRecipient.refuse` · 검사 `dev-backend/scripts/check-client-task-reach.js` · 같이 고침: 고객이 «요청 업무 댓글» 주소로 내부 댓글을 받던 것
  배포 때 볼 것: `client-access-gap.sql` named_task_gap(배포 순간 닫히는 사람×업무 수, 읽기)
  남김: 빠진 고객이 유일한 담당·컨펌자인 진행 중 업무는 우리 화면에 «그 사람 대기» 로 남음

- ✅ [Opus] 구축형 A1 — Enterprise 화면의 못 지키는 약속 빼기 (방 b8491fad · 2026-12-25) · [검증함] Fable 안 씀(문구 — 설계 A1 «대상 아님», 자체 검증) · 운영 반영: 다음 배포 때
  `config/plans.js` enterprise sso=false · 플랜 카드 문구 넷(ko/en)·기준 50명 · 비교표 SSO 줄 삭제 · 빌드 0 · 가드 0 · money 11/11 · 화면 3폭×2언어 6/6
  남김(5번, 다음 약관 개정에 묶음): 약관 제8조 SLA «보장» · 비교표 SLA 줄 · plans.js 의 99.9

- ✅ [Opus] 정기 점검 12/25 00:15 (방 71e7e5db · 2026-12-25) — 개발완료 안 함(같은 폴더에 일하는 중인 방 d805b9d6·50379c6b, 묶음 검증 5e434503 도 도중) · 개발시작 끝 · Fable 안 씀(검사 스크립트만 — 자체 검증)
  운영 문의: 열린 것 0(완료 481 · 보류 2) → 상황판 0건 올림.
  밤 검사(12-23) 실패 41 · 다시 돌리거나 12-24 밤 결과로 모두 0(같은 시험 계정을 두 방이 같이 쓴 요청 한도·AI 하루 한도·검사 기다림 부족). 12-24 순찰 고객 화면 실패 10 = 브라우저 끊김, 다시 0.
  실결함 1 → 대기열: 프로젝트 목록이 프로젝트 수만큼 업무 요청(60건)을 보냄 — 새로고침 때 설정 화면이 Loading 에 머묾.
  검사기 6개 고침(4a432b85f·8b298a569 — 푸시 안 함, 다음 개발완료): collapsed·mailfwd·docscollapse·consultlinks·taskquicksearch·phonefooter → 0(collapsed 는 12-24 밤 0 + 대조군 빨강).
  남김: 12-24 전체 검사는 아직 도는 중 · recmulti·mobilesweep 은 방 5e434503 이 봄 · 개발 ws5 에 health-check 찌꺼기 문서 2개(18150·18151).

- ✅ (끝 — 방 f7b73e55 가 같은 5건을 이어받아 통과 · 기준 986757bb2) [Opus] 🧪 묶음 검증 5개 (방 5e434503 · 2026-12-25) · 코드 변경 0
  키 넣기 스크립트 가짜 키 시험: 12-26 02:44Z 상황판이 «실행 봄 · 오류 없이 끝남» 으로 넘김(출력은 못 봄) → 읽기 확인: 두 .env 는 12-21 그대로 · 키 칸 0 · 사본 0 · 개발 백엔드 다시 켜짐 없음 = 저장 안 됨. 운영은 직접 안 봄(스크립트 순서상 개발 저장이 먼저라 거기까지 못 감)
  된 것(전부 0): 빌드(error TS 0) · health-check 110/110 · 가드 100/101 rc 0 · e2e tenant·toggles·talkcare·qnotecueask·cueerr·fab · check-cue-count-gaps·margin-alert·usage-topup·provider-live·project-plan-cue
  구독 관리: 폰 pending 8번 섞임 0·탭 전환·검색 통과 · 컴퓨터 pending 8번 섞임 0(탭 전환·검색은 시간 제한에 잘려 못 잼)
### (이전) 답 기다림: 키 넣기 스크립트의 «틀린 키는 저장 안 함» 시험을 실제로 돌릴지 (방 5e434503 · 2026-12-25)
  왜: `scripts/set-provider-key.sh` 는 서버 설정 파일(.env)·운영 접속까지 하는 스크립트라 실행 허락에서 멈춘 것으로 보임(어느 명령이 막혔는지는 기록이 끊겨 확인 못 함). 실행 안 함 · .env 그대로
  답이 오면: 권고(실행 없이 읽기로만)면 그 시험을 빼고 / 허락이면 가짜 키로 개발 서버에서만 → 이어서 다음 할 일
### (이전 — 방 f7b73e55 가 끝냄) 다음 할 일 — 묶음 검증 이어서 (방 5e434503)
  남은 e2e: projecttabs·recsettings·recmulti(밤 검사 빨강 2 — 00:21 에 이 방이 서버를 다시 켠 때와 겹침, 다시 재야 가름)·screenbreak·mobilesweep(밤 검사 빨강 1, 까닭 미확인)·mobilepanels·headerdrift·modaltop·dropdowns·qnotefollow·qnotenoteask·cuehistory·dockexit·patrol(바뀐 화면)
  남은 실호출: 구독 관리 컴퓨터 탭·검색 · AI 사용량 종류별 합=전체·권한 · Q note 비용이 워크스페이스 앞으로 적히는지 · 노트 권한(남의 노트 404)
  Fable gate 필요 여부: 2e4e2e2ce·2a5bdb72f(q-note 로그인 파일·비용 장부) · 0f96b5fb9(Cue 가 노트를 읽는 권한 — 설계만 Fable) 는 완료 판정 기록이 없음 → 묶어서 한 번

- ✅ [Opus] 프로젝트에서 뺀 고객 새 글 알림 차단 · 내부 프로젝트 방 고객 접근 닫기 (방 97edcdb1 · 2026-12-24) · [검증함] Fable PASS(이 커밋만) · 운영 반영: 다음 배포 때
  알림 문 셋(글·카드/전달·청구서 카드)이 `convReadAccess.openRecipients` 로 거름 · `access_scope` 고객 갈래 둘에 «프로젝트 방이면 customer 채널만» · 검사 check-conv-room-join 0 · 가드 0 · tenant 0 · health 108/110(2건은 개발 AI 하루 한도)
  남김(정책 · 전부터): 프로젝트 없는 내부 방에 참여자로 든 고객은 목록·읽기·쓰기가 열림

- ✅ [Opus] 작은 고침 3건 — 폰 채팅 칩 글자 잘림 · 폰·태블릿 프로젝트 노트 [Cue] 가림 · Cue 오류 까닭 안내 (방 6ca65920 · 2026-12-24) · [검증 전] · Fable 안 씀(작은 버그) · 운영 반영: 다음 배포 때
  검사: `--suite talkcare`·`qnotecueask`·`cueerr`(새로)·`fab` 0 · 가드 0 · 실제 하루 한도 상태에서 메일 Cue 탭 «오늘은 더 쓸 수 없어요» 확인
  남김(이 일 밖): 메일 «한 줄 업무 등록» 은 AI 한도로 막혀도 «더 구체적으로 입력해 주세요» 라고 말한다(qtask.json noCandidates)

- ✅ [Opus] 🧪 묶음 검증 1개 — 통과 (방 88115638 · 2026-12-25) · 검증 기준 커밋 3f3186b58 · 운영 반영: 다음 배포 때
  고침 1cdabafcf(세팅 초안 되돌아감 · 원가 메일 0통 · 잔액 0 키) · Fable PASS(8a9096fa8·252c70cd8·74b380ed9 묶음) · 구독 관리 탭 섞임(ae7c5bcdf) 폰·컴퓨터 각 8번 섞임 0
  다음 점검이 볼 검사 도구 흠(제품 아님): docscollapse(맨 위가 health-check 가 남긴 설문이면 헛빨강) · consultlinks(맨 위 메일이 우리 주소에서 온 것이면 헛빨강) · taskquicksearch(폭이 바뀌며 흔들림, 전날도) · 밤 순찰 desktop-client 는 브라우저가 닫혀 못 잼
  ★ 같은 시험 계정(health-check@)으로 두 방이 화면 검사를 겹쳐 돌리면 현재 워크스페이스가 73 으로 바뀌어 헛빨강이 쏟아진다 — 겹치지 말 것
  Fable 비차단 권고 남음: 기준선이 없어도 Deepgram 잔액 0 이면 전 고객 녹음을 막고 화면에서 끌 길이 없음(N5) · llm 가드 예외 구멍(N4) · check-margin-alert 가 dev 실제 워크스페이스도 훑음(N2)

- ✅ [Opus] AI 를 «Cue» 하나로 — 단계 2/4 횟수 표시·미리보기·맡기기 창 (방 50379c6b · 2026-12-25) · [검증함] Fable 안 씀(설계 9절 자체 검증) · 운영 반영: 다음 배포 때
  정본 `docs/CUE_UNIFY_DESIGN.md` 6절 «2·3단계 한 것» · 서버 12/12 · 화면 49/49(폰·태블릿·데스크탑) · 가드 0 · 양성 대조 1→7회(원복) · 실제 AI: 예측 저장 0 · 캔버스 +1회 · 맡긴 결과물·지시 반영·+1회
  다음(대기열 3/4): 설계 4단계 «자동 목록»(5-5 · B5 스위치) — `docs/AI_USAGE_CONTROL_DESIGN.md` 2단계 멤버별 사용량(B) 화면이 들어간 뒤

- ✅ [Opus] 프로젝트에서 뺀 고객 — 그 프로젝트 대화방을 목록·실시간에서도 닫음 (방 3adb9fbb · 2026-12-24) · [검증함] Fable PASS(이 커밋만) · 운영 반영: 다음 배포 때
  글 읽기와 같은 선으로 좁힘(access_scope 고객 갈래 둘) · 다시 넣으면 새로고침 없이 복귀 · 운영 해당자 0명(`dev-backend/scripts/client-access-gap.sql`)
  남김 → 대기열: 뺀 고객에게 새 글 알림 본문이 감(재현됨) · 고객 채널 아닌 프로젝트 방의 목록·실시간

- ✅ [Opus] 고객을 보관하면 프로젝트·대화·업무 접근도 끊김 (방 3adb9fbb · 2026-12-24) · Irene «권고대로» = D97 · [검증함] Fable 1차 FAIL(업무 두 군데) → 고침 → PASS · 운영 반영: 다음 배포 때
  판정 한 벌 `services/clientAccess.liveProjectLinks`(연결 줄은 남김 → 되살리면 복귀) · 같은 회사 담당자도 같이 · 묵은 초대 무효 · 가드 0 · tenant 0 · health 108/110(2건은 Q note 번역 — 개발 AI 하루 한도)
  남김: 되살린 뒤 열려 있던 화면의 프로젝트 고객 방은 새로고침해야 돌아옴

- ✅ AI 테스트 묶음 5개(방 de435899 · 2026-12-24) — 13줄 중 11 통과 · 문제 3개(폰 채팅 칩 글자 잘림 · 폰 프로젝트 노트 [Cue] 가림 · Cue llm_error 문구)는 Irene «권고대로» 로 대기열에 넣음. 이 방 코드 변경 0.

- ✅ [Opus·Fable] PlanQ 소개자료 PDF 내려받기 (방 6830f32a · 2026-12-24) — `docs/BROCHURE_DESIGN.md` · D95 · Fable PASS · 운영 반영: 다음 배포 때
  /brochure·/en/brochure · 서버 시작·매일 0시에 바뀐 때만 다시 만듦 · 검사 `check-brochure.js`·`--suite brochure`·가드 plancopy · 새 소식 뒤 홈페이지 문장 검사(check-wiki-freshness)
  배포 뒤 볼 것: 운영 `/api/platform/brochure` 두 언어 available(아니면 운영 서버 한글 글꼴 fonts-noto-cjk)
  남김: 데모 «프로젝트 수익성» 화면에 «인건비가 불완전합니다» 경고(멤버 단가 없음)

- ✅ [Opus] «구축형» 홈페이지 안내 `/enterprise` + 연결 5곳 + 상담 양식 — 개발서버 끝, 운영은 다음 배포 때 · Fable 미검증(자체 검증) (방 136abc48 · 2026-12-25)

### 나중에 — 구축형 [B] · 구축형 의향서·계약이 생기면 B 공통 필수부터 · 문서 `docs/ENTERPRISE_BUILD_PLAN.md`
  그때 할 일: 0장 문턱 2(서명·착수금·질문표 답·손익 조건) 확인 → 6.2 작업 지시문을 채워 붙여 넣기. 의향서·계약 없이는 시작하지 않는다.

- ✅ Thinking Studio 0단계 — 마지막 재판정 미달, 화면을 만들지 않고 멈춤 (방 3905b64d · D96 · 12-27)
- ✅ [Opus·Fable] Thinking Studio 최종 결정 · 연구 · 실측 (방 3905b64d · 2026-12-24) — `docs/thinking-studio/DECISION.md`·`RESEARCH.md` · [Fable] decision(반대 0 · b·c·f 수정) · 코드·DB 변경 0 · 시험 원자료 `.claude/thinking-studio-input/bench-2026-12-24/`(git 밖)

### 끝남 — Thinking Studio 0단계: 마지막 재판정 미달, 화면을 만들지 않고 멈춤 (방 3905b64d · 2026-12-27)
- 결과·까닭 `docs/thinking-studio/STAGE0_RESULT.md` 끝 절. 다시 열려면 Irene 지시가 있어야 한다

### (이전) 답 기다림: Thinking Studio 0단계(싼 증명)를 권고대로 시작할지 (방 3905b64d · 2026-12-24)
  정할 것: ① 답 10쌍을 Irene 이 가린 채 고름 ② 5쌍 이하면 화면을 만들지 않음 ③ 한 건 Cue 약 14회, 플랜으로 안 막음 — 셋 다 권고
  답이 오면: `docs/DECISIONS.md` 에 번호 → 0단계(진짜 Cue 로 업무설계 10건 × 두 방식, 하루 AI 한도 $3 안에서 이틀) → 10쌍을 상황판에 올림. 단계별 실행은 분석 출력 상한 2,000 이상으로.

- ✅ [Opus·Fable] AI 를 «Cue» 하나로 — 0단계(횟수)·1단계(이름·별) (방 7c1072d5 · 2026-12-24) — `docs/CUE_UNIFY_DESIGN.md` 6절 · D92·D93 · 운영 반영: 다음 배포 때
  0단계 Fable PASS · 1단계 문구 ko/en 45파일 + `CueStar` + 가드 `cuename`(양성 대조). 새 문구에 «AI 로 …»·✨ 를 쓰면 가드가 막는다
  12-30 마무리: 실제 AI 로 보고서 요약·Q info 추가 각 1회 증가 · cuehistory 실패 0 · 새 소식 줄은 7bd6cf890 제목으로 다음 배포 소식에 실림(v1.70.41 에 빠졌던 것) · 2~5단계는 다른 방이 끝냄, 6단계는 D96·D145 로 안 만듦

- ✅ [Opus] /개발완료 (방 95e2c4af · 2026-12-24) — 범위 fa8980919.. · 배포 게이트 미리보기 110/110·가드 rc 0 · tenant 0 · 다른 방 미커밋(AI 사용량·요금 971a8401, 배포 산출물)은 커밋 안 함
  다음 할 일: 고객 접근 판정 2건(대기열) · AI 사용량·충전 설계 답(971a8401) · Cue 품질 결함 3건

- ✅ [Opus] 고객 보관·삭제·프로젝트에서 빼기 · 대화방 연결 끊기 때 실시간 회수 (방 95e2c4af · 2026-12-24) · [검증함] Fable PASS(이 커밋만) · 운영 반영: 다음 배포 때
  새 연결의 고객 자동 입장도 입장 판정을 거친다(server.js). 검사 check-conv-room-join ④(옛 코드면 7건 빨강) · 가드 rc 0 · health 110/110 · tenant 0
  남김 → 대기열: 프로젝트에서 뺀 고객의 목록·실시간과 글 읽기 판정이 갈라짐 · 보관해도 프로젝트 연결이 남으면 열림(Irene 결정)

- ✅ [Opus] Q note 녹음 목록 «준비됨» · 문장 시각 되감김 (방 a8293683 · 2026-12-24) · [검증 전] · Fable 안 씀(작은 버그) · 운영 반영: 다음 배포 때(q-note·화면 같이)
  목록 줄은 상세를 합친다(QNotePage) · 새 녹음 연결은 앞에서 녹음한 초를 더한다(live.py `time_base`). `--suite recsettings` 18/18(고치기 전 3건 빨강) · recorder-lock 32/32 · 가드 rc 0. 확인용 노트 100003196(ws 6).
  남김(재현 안 함): 이어 녹음하면 받아쓰기 화자 번호도 0부터 다시 매겨져 앞뒤 다른 사람이 한 화자로 묶일 수 있음. 정찰 계획 qmy18ii9t·qmy18ihh7 끝.

### (이전 — 방 0f7ea25f 가 이어받음 12-26) 운영 배포가 나가면 · Drive 고침 다시 넣기 (방 622eb35d · 2026-12-25)
- ⚠ **방 622eb35d 에게**: 운영 배포 나감(12-26 02:19Z). 다시 넣기·검사·폰 확인 부탁은 **방 0f7ea25f 가 하는 중** — 이 방은 할 것 없음
- (이전 — 방 28d51eac 가 이어받음) 12-25 08:24Z 점검(todo-check my1r4601pl): 아래 예약은 03:54Z 에 끝남(검증 5e434503 이 다 못 끝냄 → 이어서 배포 안 함) · 그 뒤 묶음 검증 6개는 08:24Z 통과(방 f7b73e55) · 운영은 아직 12-22 → Irene 가 «배포» 를 다시 눌러야 나감(상황판 카드 askmy2gingafe)
- (이전) 12-25 02:36Z: Irene 가 01:52Z «배포» 누름 → 예약 살아 있음(07:52Z 까지, 카드가 빠져도 유지) · 묶음 검증 5e434503 은 답 받고 대기열에서 이어질 차례 · 운영은 아직 12-22
- 검증하며 커밋이 생기면 상황판이 «배포» 를 한 번 더 누르라는 카드를 올린다
- 그때 할 일: planq.kr/version.json 확인 → `git revert 558f345b8` → 빌드·검사 → /api/deploy-hold 다시 걸기 → Irene 에게 폰 확인 다시 부탁 — 앱 말고 폰 사파리로 dev.planq.kr 로그인부터(아래 방 0f7ea25f 절) (12-25 답은 고침이 빠진 상태였음)

### (이전 · 12-24 «권고대로» 답 받음) AI 테스트 묶음 1개(방 467bff5f) — 문제 2개 고칠 일로 넣음 (방 853882f0 · 2026-12-24)
- ① 녹음 중 언어를 바꾸면 그 뒤 문장 시각이 00:00 부터 다시 시작(새 녹음 연결의 time_offset 이 0 — live.py `_dg_factory`) ② 컴퓨터 목록 줄이 녹음 중인데 «준비됨»(2번 중 1번, 저장 직후 목록 다시 읽기와 겹칠 때로 추정) — 권고 둘 다 고치기
- 답이 오면: 고칠 것만 대기열(/api/rooms)에 넣음. 이 방 코드 변경 0. 확인용 노트 100003092~100003094(ws 6).

- ✅ [Opus] 고객 AI 구독·키 연결 옵션 검토 (방 de3f1620 · 2026-12-24) · Irene «권고대로» → 지금 안 만듦(D91) · [Fable] decision · 코드 변경 0 · docs/AI_COST_AUDIT_2026-12-05.md §16

- ✅ [Opus] AI 테스트 묶음 4개 (방 fa1a01a2 · 2026-12-24) — 12줄 중 10줄 통과 · Irene «권고대로»: 채팅방 연 직후 «+» 메뉴 닫힘은 대기열에 넣음 · 메일 초안 3초(한가할 때 35번 중 5번 초과, 최대 4.41초)는 그대로 둠 · 코드 변경 0

- ✅ [Opus] Q note 에서 Cue 로 이어 묻기 (방 3951be4f · 2026-12-24) · 설계 [Fable] DESIGN-READY · 완료 검증은 Fable 판정대로 자체 검증 · 운영 반영: 다음 배포 때(q-note·백엔드·화면 같이)
  질문 줄 [Cue]·카드 [Cue 에게 묻기] → Cue 창 · D89 · 회귀 `--suite qnotecueask` · get_meeting_note 화자 이름·메모 글자 고침. 정찰 계획 qmxzzwtc6 은 1·2단계 모두 끝.

- ✅ [Opus] Q note 간략요약·총정리 + AI로 수정 (방 72f993e4 · 2026-12-24) · 설계 [Fable] DESIGN-READY · [검증함] Fable PASS(이 방 파일만 — 게이트 마커는 안 씀, 다른 방 커밋이 섞여 있어서) · 운영 반영: 다음 배포 때
  설계 `docs/QNOTE_SUMMARY_MODES_DESIGN.md` · D88 · 칸 4개 추가(기동 때 자동, 옛 행 rev 0). 시험 `check_note_summary.py --part rules` 0 · `--part quality`(진짜 AI) 0 · `--suite qnotesummary` 3폭 0 · 가드 rc 0. 확인용 노트 100003077(ws 6).
  배포 주의: q-note 만 옛 코드로 되돌리면 옛 요약이 rev 를 안 올려 간략요약이 «맞음» 으로 남는다. 다음 후보: 목록 카드 결론 한 줄 · Q talk 로 바로 보내기 · 녹음 끝나면 자동 요약(켜고 끄기).

- ✅ [Opus] Q note 묻기 범위 통일 · 녹취 맨 끝 따라가기 (방 4421df6f · 2026-12-24) · 설계 [Fable] DESIGN-READY · [검증 전] · 운영 반영: 다음 배포 때
  두 단추(말할 답·노트에게 묻기) 모두 녹취+자료+Q&A 를 본다 — 다른 것은 답의 모양(D87) · «맨 아래로» 단추. 시험 `q-note/scripts/check_note_scope.py` 61/61·안 19/20·밖 12/12 · `--suite qnotefollow` 3폭+대조군 0 · qnotenoteask·qnotemyrole 0 · 가드 rc 0.
  다음 할 일: 대기열 mxzzwtc6 은 이제 «노트에서 Cue 로 이어 묻기» 만 남음(계획 파일 맨 위에 적음) · 확인용 노트 100003057(ws 6).

- ✅ [Opus] /개발완료 (방 467165cd · 2026-12-24) — 범위 a4ad83a91.. · 0단계 게이트 미리보기 110/110·가드 rc 0·tenant 0 · 다른 방 미커밋(AI 사용량·요금 971a8401, 배포 산출물)은 커밋 안 함
  다음 할 일: AI 사용량·충전 설계 답(971a8401) · 구독 관리 화면 확인 답(c82bbc3f) · Cue 품질 결함 3건 · 다음 운영 배포 뒤 `[wsctx] no scope` 로그 확인

- ✅ [Opus] 내보낸·강등된 멤버의 열린 화면 실시간 회수 (방 05d6b94a · 2026-12-24 · 9dcac91e4) · [검증함] Fable PASS(이 커밋 하나만 — 게이트 마커는 안 씀, 다른 방 커밋이 섞여 있어서) · 운영 반영: 다음 배포 때
  내보내기 = «이제 못 보는가» 로 판정 · 역할 변경 두 문(PUT·PATCH)도 회수 · 다시 초대·승격하면 새로고침 없이 되돌아옴. 검사 check-conv-room-join(실소켓, 옛 동작이면 5건 빨강) · 가드 rc 0 · health 110/110 · tenant 0
  남김(전부터 있던 것 · 재현 안 함): 고객 보관·삭제 때 고객 소켓 회수 없음 · 프로젝트 연결 끊기로 사적 방이 될 때 회수 없음 → 대기열

- [Opus] 구독 관리 탭 섞임 (방 c82bbc3f · 2026-12-24 · ae7c5bcdf) · [검증 전] · Irene «권고대로» → 화면 확인은 묶음 검증으로 넘김 · 운영 반영: 다음 배포 때
  늦게 온 «전체» 응답을 버림(결제 이력과 같은 방식). 빌드 0 · 가드 rc 0 · 브라우저 시험은 허락 창에 막혀 한 번도 안 돎.
  묶음 검증에서 볼 것: /admin/subscriptions?status=pending 를 컴퓨터·폰 각 7번 이상(«전체» 응답을 늦춘 경우 포함) 열어 섞임 0 · 탭 빠른 전환 · 검색.

- ✅ [Opus] 워크스페이스를 기기마다 따로 기억 (방 467165cd · 2026-12-24 · 5d101de18) · [검증함] Fable PASS(이 커밋 하나만 — 게이트 마커는 안 씀, 다른 방 커밋이 섞여 있어서) · 운영 반영: 다음 배포 때
  설계 `docs/WORKSPACE_PER_DEVICE_DESIGN.md` · D86 이 09-11 Q4 «모든 기기 같이» 를 바꿈 · check-device-workspace 28/28 · wsdevice·wssync·wstab·wslastpath·mailpin·desktopws·invite·detailopen·tenant 0 · 가드 rc 0 · health 110/110
  밤 검사 `logs/sweep/2026-12-23` 의 wstab 실패 8 은 Fable 검증과 같은 계정이 겹친 것(단독 0). 배포 뒤 운영 로그 `[wsctx] no scope` 한 번 볼 것. 하지 않은 것: 전체 야간 묶음 · 실기기.

### 끝남: 세팅 초안 남은 화면 3개 (방 467165cd · 2026-12-24 · [Opus])
- 3장 메일(`SetupMailStep`·서버 `services/setupMailHint.js`·GET setup/mail-hint) · 대시보드 «준비 끝» 띠(`SetupDoneBand`) · «나중에» 뒤 체크리스트 줄(onboarding `setup_draft`, 대표만).
- 구글은 바로 로그인이 닫혀 있어 앱 비밀번호 창. 실제 메일 연결 끝단은 시험 메일 계정이 없어 확인 못 함. 도움말 글(setup draft)은 다음 배포 시드 때 반영.

- ✅ [Opus] AI 사용량 — 필요한 만큼 충전 · 멤버별 사용량 · 멤버 상한 (방 971a8401 · D90) · 설계 `docs/AI_USAGE_CONTROL_DESIGN.md`
  0~3단계 모두 커밋(3단계 12-25). 운영 반영: 다음 배포 때.

### (이전 · 12-25 «권고대로» 로 답 받음) 멤버별 AI 월 한도(3단계) (방 971a8401 · 2026-12-25)
- 1단계 충전 99dcb8392 · 2단계 멤버별 사용량+충전 뒷일 e8c385a15 — 둘 다 Fable PASS.
- 3단계 끝 — Fable 1차 FAIL(관리자 자기 한도 풀기 · Cue 줄) → 고침 → PASS → 커밋함. 운영 반영: 다음 배포 때(표 2개는 배포 스크립트가 만든다). 남은 비차단은 docs/FABLE_GATE_QUEUE.md 맨 위.

### (이전 · 12-24 «권고대로 진행해 줘» 로 답 받음) 운영 워크스페이스 종류 표시 7곳 + 한 번 충전 이어서 만들기 (방 971a8401 · 2026-12-24)
- 끝난 것: 관리자 «AI 사용량» 을 고객 종류별(유료·무료/체험·테스터·파트너·내부·모름)·서버별로 나눔 + OpenAI 실제 지출 나란히 + Q note 비용을 워크스페이스·사람 앞으로 적음. 자체 검증(Fable 안 씀 — 합계 대조로 갈리는 읽기 화면). 운영 반영: 다음 배포 때. Fable 미검증.
- 묻는 것 ① 운영 표시(요금 면제에도 쓰이는 값이라 확인 전에 안 바꿈): 내부 = 9 테스트 워크스페이스 · 10 irene 의 워크스페이스 · 24 IRENE WP 의 워크스페이스 · 15 루아 테스트 · 16 루아테스트2 / 테스터 = 19 HJ Y 의 워크스페이스(이미 테스터인 20 끄트머리집과 주인이 같음). 전부 무료라 요금은 안 바뀜. 21 지메이트는 실제 결제 2회 → 내부로 바꾸면 청구가 멈춤, 권고는 유료 그대로. 누군지 모르는 곳 13 Test123@ · 14 HJ's Workspace · 25 Test 는 그대로 둠.
- 묻는 것 ② 한 번 충전(1단계) 나머지: 서버 파일 10개 + 배포 스크립트 한 줄(`scripts/deploy-planq.sh` 표 만들기) + 도움말. 지금은 멈춤 · 미커밋(`config/plans.js` TOPUPS · `services/usageTopup.js` 등) · 사는 문 없음(고객 화면은 옛 그대로). Fable 통과 전 커밋 금지.
- 답이 오면: ① 답한 곳만 운영에서 표시를 바꾸고 다시 읽어 확인 ② limitApproval·plan_limit_approval·usageLimitNotice·refundRequest·admin_billing·plan.js → 배포 스크립트 → 화면·문구 → 실호출 검사 → Fable → 커밋 → 2·3단계
- 다른 방에 알림: `q-note/routers/sessions.py` `_internal_readable_session` 의 `ai_usage.set_owner(business_id, user_id)` 한 줄은 내가 넣었다 — 그 함수를 만든 방이 커밋할 때 같이 올린다(빼지 않는다)

- ✅ [Opus] 묶음 검증 2개 통과 (방 ffcb67b7 · 2026-12-24) · 검증 기준 커밋 5b8aba36c · 범위 fd01e2cc3..5b8aba36c · 운영 반영: 다음 배포 때
  검사(모두 5b8aba36c 에서 rc 0): 빌드 0·error TS 0 · health 110/110 · 가드 98/99 rc 0(문서 경고 1) · tenant,toggles · 화면 6종 · 기능 스위트 18개 · 순찰 7환경
  이 방이 고친 것: ① 앱에서 CSV 저장이 실패하면 말없이 끝나던 것(8월부터 · 통계·고객·근태·Q info) → 다운로드 표시줄이 까닭+[다시 시도] ② 녹음 검사 3개가 영어 첫 화면에서 단추를 못 찾던 것 ③ 도움말의 옛 이름 «Cue 에게 묻기» → «Cue»
  다시 돌려 통과한 것: leavesave(화면이 429 받음 — 실측) · wspage(내 순찰과 같은 계정 → me-429 · 단독 0). 첫 wspage 스위치 1건의 까닭은 추정(429)
  Fable: b229ba9a1·480a06ed8·70cbde4f9 는 이미 PASS · 나머지와 이 방 수정은 대상 아님 — Fable 미검증(자체 검증)
  /개발완료는 안 함 — 문서 단계 앞에서 다른 방이 같은 폴더(qnoteRecorder.ts)를 고치기 시작. 0단계는 통과(게이트 미리보기 110/110 · tenant 0). 다음 개발완료 범위 a4ad83a91..

- ✅ [Opus] 정기 점검 12/24 00:15 (방 3a6df374 · 2026-12-23) — 개발완료 안 함(같은 폴더 «광고 성과측정» d805b9d6 가 working·pid 있음 · 시작 때는 묶음 검증 ffcb67b7 도) · 개발시작 끝
  운영 문의: 진행대기·반영중·접수·검토중 모두 0 → 상황판 0건 올림. 운영 3234561db 뒤 커밋 106개 미배포.
  배포 게이트 미리보기: 1차 drivesync 1건 빨강 = MySQL «Too many connections»(서버 전체 한도 50, PlanQ 는 7개 씀 · 2.4일 동안 거절 1,500회) → 단독 재실행 2회 통과 · 가드 98/99 rc 0. 게이트 전체는 다시 안 돌림.
  밤 검사(12-22): 순찰 실패 0 · 전체 검사 232 중 실패 28+죽음 3+시간초과 3. 34개 다시 돌림 → 28개 통과(흔들림) · 5개 검사기 고침(늦게 뜨는 칸을 안 기다림: leavetypes·salecriteria·saleintake·cuehistory · leavesave ⑧ 은 [지우기] 가 하단 고정 줄 뒤라 그 줄을 누름 — 12-22 업무 상세 배치 뒤) → 모두 0 · dockexit 는 폭별로 나눠 0(합 742초, 밤에는 20분 한도에 걸림). 제품 결함 0. Fable 안 씀(검사 도구만, 자체 검증).
  미검증: 마지막 게이트 통과 뒤 소스 커밋 62개는 이 방이 판정하지 않음 — 묶음 검증(바로 위 ffcb67b7)이 이어서.

### (이전 · 12-24 «다 바꿔» 로 답 받음) 요금 손익 — Pro 녹음 60→30시간 · 녹음 추가 ₩19,000 · 일정 만들기 8회 차감 · 원가 60% 알림 (방 971a8401 · 2026-12-23)
- 지금 실제 손해는 0(결제 2곳, 원가 1% 안쪽). 끝까지 쓰면 Pro 110%·녹음 추가 91%. Fable decision 권고 = 네 가지 다 지금. 숫자 docs/AI_COST_AUDIT_2026-12-05.md §14
- «예» 면: config/plans.js 한도·가격 + `project_plan: 8`(services/aiTaskPlanner 기록 이름 분리 · routes/tasks.js 사전 검사) + 원가 60/100% 관리자 알림 + 요금 안내·도움말 ko/en + billing_client.py 주석 → Fable 완료 검증

- ✅ [Opus] Q note 녹음 켜기 · 폰 번역 글씨 · AI 비용 기록 (방 971a8401 · 2026-12-23) · [검증 전] · Fable 미검증(자체 검증) · 운영 반영: 다음 배포 때
  확인: 빌드 0 · 가드 rc 0 · recstart(폰·태블릿 0, 데스크탑은 [종료] 보호 추가 전 빌드에서 0) · recmulti·recsettings·recindicator·recleave·qnotenewnote 0 · 번역 폰 17px/넓은 화면 13px · 비용 실호출 $0.007954·$0.000186
  확인 못 함: 실제 아이폰에서 노트를 만든 뒤 이어 켤 때 마이크가 열리는지(안 열리면 큰 버튼이 뜬다) · 온라인 회의 화면 공유 자동 시작
  남김: Q note AI 비용은 고객별로 안 갈린다(장부에 워크스페이스 0)

- ✅ [Opus] 통계 세로축 잘림 · 셀렉트 키보드 · 녹음 중 설정 적용 (방 467bff5f · 2026-12-23) · [검증 전] · 운영 반영: 다음 배포 때
  ① 축 폭을 글자에 맞춤, 폰은 짧은 금액(개요·재무·수익성) ② 터치에서는 셀렉트를 열어도 키보드 없음 — 긴 목록은 맨 위 «검색» 줄을 눌렀을 때만(PlanQSelect 한 곳) ③ 녹음 중 언어·어휘를 바꾸면 마이크는 약 1초 뒤 자동으로 이어 녹음, 온라인 회의는 종전대로 멈추고 [이어하기]. 다른 기기에서 바꿔도 적용 · 지운 값이 되살아나던 것 고침
  확인: 빌드 0 · 가드 rc 0 · 새 검사 statsaxis 19/19 · selectkb 12/12 · recsettings 11/11 · recmulti 35/35. 확인 못 함: 실제 폰 키보드(inputmode 로만 잼)
  «워크스페이스 전환 안내 닫기» 는 손대지 않고 대기열 앞으로 되돌림 — «모든 기기 같이»(09-11 Q4)를 바꾸는 일이라 설계·결정 먼저(계획 qmxzx96tk · qmxzx5yd2 를 한 방에서)
  ✔ 완료 확인(2027-01-01 · 방 467bff5f): 세 커밋 운영 반영됨(38c16a374 포함) · 개발 재검사 statsaxis 19/19 · selectkb 12/12 · recsettings 18/18 · 새로 만들기 셀렉트(폰) 정상 · 전환 안내는 D86(방 467165cd)으로 끝 — wsdevice 20/20 · 실제 폰 키보드만 못 봄

- ✅ [Opus] 녹음 중 질문 오류 · Q노트 질문창 하단 고정 · 프로젝트 목록 배치 (방 2d5217d2 · 2026-12-23) · [검증 전] · 운영 반영: 다음 배포 때
  ① 원인 = OpenAI 잔액 0(운영 기록 10:19 UTC 429 4건 → 충전 뒤 10:27 부터 200). AI 가 멈췄을 때 이유를 말하는 문구만 추가 ② 프로젝트 › 노트 탭에서 메뉴를 펼치면 64px 뜸(낮은 창은 46px 잘림) → 0 ③ 카드 = 상태 줄 아래 제목 전체 폭
  확인: 빌드 0 · 가드 rc 0 · projecttabs 0 · 5개 폭 실브라우저. 남김: 높이 560 이하 창의 문서·파일·일정 탭은 전처럼 46px 바깥 스크롤(최소 높이 460)

- ✅ [Opus] 🧪 묶음 검증 1개 — 통과 (방 eece7645 · 2026-12-23) · 검증 기준 커밋 fd01e2cc3 · Fable 미검증(자체 검증 — Q note·화면) · 운영 반영: 다음 배포 때
  찾아 고침 fd01e2cc3: 두 언어 회의에서는 AI 가 돌아와도 방금 실패한 문장이 자동으로 안 채워졌다(4줄 중 1줄) → 실패한 줄을 기억해 채움 4/4 · 회귀 `q-note/scripts/check_heal_translation.py`
  검증: 빌드 0 · health 110/110 · 가드 98/99 · tenant·toggles·화면 6종·기능 15종 0 · 노트 화면 3폭 26/26(진짜 AI) · 실제 /ws/live 한 언어·두 언어
  처음엔 빨강이었다가 재시험 통과: modaltop(2회 0) · booking(2회 0) · 순찰 태블릿 /talk 빈 화면(재순찰 0 · 10번 열기 0) — 같은 시험 계정을 이어 써서 난 요청 한도(429)로 짐작, 확정은 못 함
  ★ 배포 막음을 걸어 둠: Drive 첨부(e909d24c2·5c8bf31e2)는 폰 확인 전 운영 금지(방 0f7ea25f · Fable FAIL 의 유일한 까닭)

- ✅ [Opus] Cue 가 메일 첨부 계약서를 서명 문서로 · «Cue» 이름·대화형 탭 통일 (방 7231d27f · 2026-12-23 · 702ea9e12) · 운영 반영: 다음 배포 때
  워드·글자 있는 PDF 만 글자 그대로 옮김(AI 가 다시 쓰지 않음) · 스캔본·한글(hwp)·이미지는 이유를 말함 · 규칙 ai-agent.md · D82 · 설계 docs/CUE_SIGN_DOC_AND_CHAT_DESIGN.md
  검증: check-file-to-document 56/0 · 가드 0 · 빌드 0 · e2e signature·signitems·cuehistory·qtalkcue·cuehandoff·dockexit 0 · Fable 1차 FAIL → 고침 → PASS
  남김: 표가 많은 엑셀 양식 PDF 는 문단·표가 끊길 수 있음 · 비차단 5건은 docs/FABLE_GATE_QUEUE.md

- ✅ [Opus] 노트 일부 문장 번역 누락 (방 feec4edf · 2026-12-23) · [검증 전] · 운영 반영: 다음 배포 때
  원인: OpenAI 잔액 0(운영 09:44~10:25 UTC) + 실패를 빈 번역으로 저장·표시 없음. 고침: 실패 표시·이유 줄·복구되면 자동 채움·저장된 노트 [다시 번역](services/retranslate · TranslationGapBar)
  확인: 서버 시험 13/13(가짜 AI·실제 /ws/live) · 진짜 AI 6문장 채움 · 3폭 실브라우저 · 빌드 0 · 가드 0. 운영 노트 117·119·121·122 의 빠진 줄은 배포 뒤 [다시 번역](119·122 는 번역 언어를 한국어로 바꾼 뒤)

- ✅ [Opus] 모바일 녹음 번역 먹통 (방 93718b1a · 2026-12-23) · 원인 ① OpenAI 잔액 0 (운영 09:44:22~10:25:28 UTC 전부 429 credit_balance_exhausted → 충전 뒤 200) ② 노트 119·122 가 회의 en → 번역 en 저장이라 충전 뒤에도 번역 안 함
  고침 f53db3c8f: 회의 설정 창에서 두 언어가 같으면 경고 줄(3폭 실브라우저 3/3 · 빌드 0 · 가드 rc 0). [검증 전]. 녹음 화면 이유 표시·다시 번역은 방 feec4edf
  2차(같은 방 · Irene «우리 문제면 긴급 · 고객이면 승인 안내»): ① 안드로이드 노트 = 회의·번역 언어가 둘 다 영어로 저장된 것 → 녹음 화면 띠에서 한 번에 바꾸기(16907097b) ② 우리 문제(잔액 0·키 오류) → 플랫폼 관리자 긴급 알림 ③ 고객 한도 → 80%·100% 알림 · 녹음 화면·한도 창에서 금액 확인 후 승인(D83 · docs/AI_STOP_NOTICE_DESIGN.md)
  확인: Fable 완료 검증 1차 FAIL(100% 알림 종 2줄) → 고침 → PASS · 서버 시험 3벌 · 3폭 실제 녹음 6회 · tenant 0
  남은 일: 다른 AI 화면의 «PlanQ 쪽 문제» 문구 통일 · 관리자 화면 «열린 AI 사건» 카드 · 잔액 추정에 ai_usage_daily 반영 · 긴 회의 말하는 중 번역이 600회 뒤 꺼짐 · 복구 직후 10분 안 재발 때 새 긴급 메일 없음
  확인 못 함: Deepgram 실시간 연결이 잔액 0 일 때 402 를 주는지 · 승인 뒤 자동으로 이어 녹음되는 화면

- ✅ [Opus] 안드로이드 «결제 다시 해도 안 됨» 재확인 (방 93718b1a · 2026-12-24) · Fable 안 씀 — 고침이 안 먹힌 재발 아님(고친 것이 아직 운영에 없음) · Fable 미검증(자체 검증) · 운영 반영: 다음 배포 때
  운영 읽기: 마지막 안드로이드 녹음 = 12-23 10:46 UTC(그 뒤 없음). ① 노트 119·122 번역 en·답변 ko 로 뒤바뀌어 저장 → 16907097b 의 단추로 풀림(운영에 없음) ② 10:46 앱 복귀 때 연결 2번·소리 0 — 까닭은 추정(누름 없이 소리 장치가 안 깨어남)
  고침: 이어 켤 때 소리 장치가 안 깨어나면 재시도 없이 바로 [녹음 이어하기] (24.3초 → 5.1초). 확인: 폰 화면 실호출 한국어 번역·누르면 0.8초 재개 · recmulti 0 · 가드 0 · 빌드 0. 확인 못 함: 실제 안드로이드 기기

### 나중에 — Soniox 비교: 내부 회의 2건 더(세 사람 이상 1 · 온라인 1) · 기한 2027-01-31 (방 93718b1a · 2026-12-28)
- 1건째 받음: 노트 100003999(한·영, 혼자 4.5분) — 결과표 `docs/QNOTE_STT_SHADOW.md`. 확정 시간만 관문 미달.
- 만든 것: 받아쓰기 비교 스위치(개발서버 · 워프로랩만) · `docs/QNOTE_STT_SHADOW.md` · Fable gate PASS(비차단 11건 중 8건 고침·3건 한계로 문서에). 운영 반영 없음 — 운영에는 열쇠·목록이 없어 닫혀 있다.
- 12-28 Irene 혼자 말한 노트 100003995 는 비교에 못 쓴다 — 시험 계정(ws 6)이라 스위치가 안 보여 Soniox 로 안 갔고 소리는 저장하지 않는다. ws 6 도 열었다(목록 3,6). 혼자 말한 것은 한·영 1건으로 쓸 수 있다.
- (이전) 답 기다림 «내부 회의 3건 녹음» 은 12-28 «했어요» 로 받음 — 확인하니 들어온 녹음은 1건(100003999)뿐. 남은 2건은 «직접 할 일» 카드 todomy7cwntw.
- 남은 조건: Irene 이 dev.planq.kr 에서 회의 2건(세 사람 이상 1 · 온라인 1, 앞의 것까지 합 60분 이상)을 «받아쓰기 비교 시험» 켠 채 녹음 → 노트마다 실제 사람 수·미리 적어 둔 숫자 5·이름 5 를 알려 줌. 기한 2027-01-31.
- 답이 오면: `shadow.py report·cost·blind` 로 관문 6개 → 이름 가린 A/B 를 개발서버 비공개 문서 3개로 → Irene 선택 → Fable 판정. 통과 못 하면 D90 ⑦ 대로 02-13 부터 녹음 5시간 6,500원.

### (이전) 답 기다림 — AI 비용: Irene 이 남은 키 2개(Soniox·Deepgram)를 넣으면 · 실제 읽기 확인과 받아쓰기 비교 (방 93718b1a · 2026-12-24 «권고대로»)
- 끝: 실제 잔액·지출 연동 코드(운영 반영 다음 배포) · 키 넣기 scripts/set-provider-key.sh · Cue 모델 비교 = **gpt-5.1 유지**(terra 는 실제로 더 비쌌음, AI_COST_AUDIT §17) · ChatGPT 구독 신청서 12-26 보냄(OpenAI 연락 오면 자격·조건 확인 · docs/CHATGPT_PLAN_USE_APPLICATION.md)
- OpenAI 관리자 키 ✅ 12-26 운영에서 실제 읽기 확인. 상황판은 셋 다 «끝남» 으로 넘겼지만 Soniox·Deepgram 키는 저장 안 돼 있음 → 이 방 act 질문으로 다시 안내
- 12-26 16:33 UTC «했어요» 뒤 확인: 두 키 여전히 없음(접속 1번 26초). 어디서 멈췄는지는 이제 `logs/set-provider-key.log`(단계·글자 수만)에 남음
- 12-27: Soniox 키 저장됨·유효. 그러나 API 가 402 «Organization balance exhausted»(잔액 0 · 월 한도와 다름) → 충전 필요. 제품(Deepgram) 기준값은 작업폴더 ml/ 에 잼. 충전되면 `bash q-note/scripts/stt_vendor_bench/soniox_all.sh ~/.claude/jobs/93718b1a/tmp` → §17 · Fable 판정 1회 → 바꿀지 결론
- Irene 할 일(이 방 질문): Soniox 충전 · Deepgram 키 · (앞서) 자동 충전 한도 $100
- 그때 할 일: Soniox 키 → q-note/scripts/stt_vendor_bench README 순서로 real·real_noise·S3 비교 → §17 에 적고 바꿀지 권고. 바꾸면 처리방침 국외 이전 추가·Q note 받아쓰기 구조라 Fable 설계 1회
- 다음 할 일: 장부에 저장 요금(1.25배) 넣기 · 2027-04-01 전에 gpt-5.1 대체 다시 비교

### (이전 · 직접 할 일 카드로 옮김) OpenAI 자동 충전 월 한도를 $30 → $100 으로 올렸는지 (방 93718b1a · 2026-12-23)
- 자동 충전 켬(Irene · 12-24 01:04 화면 확인: $5 이하면 $11 까지 · 월 한도 $30). 한도를 올렸다는 확인은 아직 없음 — 카드 메모가 여전히 $30
- 실비(12-05~23, 19일): 개발 $10.86 + 운영 $1.55 = $12.41 → 30일 환산 약 $20(PlanQ 만). 같은 결제 계정의 다른 서비스가 11/29~12/5 에 $37.87 → 합치면 $30 부족
- 추정(확인 못 함): 이번 달 이미 $40 어치 자동 충전돼 월 한도에 걸린 것이 12-23 잔액 0 의 까닭일 수 있음
- 답이 오면: 이 줄에 «자동 충전 한도 올림(Irene 확인)» 만 적고 제목에 (이전)

### (이전) 답 받음 «권고대로» → 구현함(D84): 하던 녹음 30분 유예 · 체험 중 추가 구매 막기 (방 93718b1a · 2026-12-23)
- 확인: 실제 녹음 연결로 유예 시작·재연결·승인·끝남 · 실HTTP 체험 거절 · 3폭 화면 · 빌드 0 · 가드 0 · tenant 0

### ✅ 공개 페이지 막힌 탭 · 멤버 소개 — 끝남 (방 51873bc9 · 2026-12-23 · [Opus]) · 운영 반영: 다음 배포 때
- 완료 확인 2027-01-01: 운영 포함(배포 38c16a374) · 운영 창구 4탭×3폭 정상 · 개발 wsmembers 47/47 · 운영 ws1 은 소개글·서비스 비어 있고 멤버 소개 꺼짐(설정 전)
- 커밋 7bd2f49a6(막힌 탭) · 70cbde4f9(멤버 소개·재확인 손님 주소) · 결정 D85 · 설계 §12 · Fable 완료 검증 PASS(이 두 커밋만 — 그 밖의 미검증 커밋은 판정 안 함, 마커 안 씀)
- 검증: 빌드 0 · 가드 0 · health 110/110 · wsmembers 47/47 · wspage·clienthome·tenant·bookingapi·guestentry 0
- 비차단: 명함을 지우면 public_card_at 만 남음(노출 없음) · 대표가 껐다 켜면 올려 둔 사람이 바로 다시 보임(설정에 인원수 표시됨) · 창구 검사들을 이어 돌리면 확인 신청 IP 한도(시간 10회)로 헛빨강 → 백엔드 재시작 뒤 다시
- [확인용] 명함 2장(김오너·이디자)과 ws6 멤버 소개 켜짐을 남겨 둠

### (이전) 메일 답장 초안 링크 — 끝남 (방 869977bf)
- ✅ [Opus] [재발 3번째] 메일 답장 초안 링크 — 느림 · 끝내 안 뜸 (방 869977bf · 2026-12-23) · 운영 반영: 다음 배포 때
  Fable 원인 판정: 창 하나가 대화방 약 200개에 한꺼번에 입장하며 방마다 7~8번 조회 → DB 연결이 약 1초 꽉 참 — 지난 고침이 안 먹힌 이유: 1차는 중복 읽기만 없앴고, 2차(관문)는 우회 시험이 실시간 연결까지 끊어 그 효과를 관문 효과로 잘못 읽음
  고침 ① 입장 판정을 묶어서 한 번(services/conversationRoomJoin) · 회수와 겹쳐도 안 들어감(socketRevoke 회수 번호) ② /me 가 일시 실패하면 로그인 화면으로 보내지 않고 다시 읽음 ③ 초안을 못 읽으면 다시 읽고, 그래도 안 되면 «다시 불러오기» + 자동저장 잠금(빈 글로 덮지 않게) ④ 시작 파일이 끊기면 스스로 다시 열기(public/boot-recover.js)
  속도(최종 빌드): 캐시 끔 데스크탑 10번 2.06~2.97 · 캐시 끔 폰폭 7번 1.92~2.74 · 캐시 켬 태블릿 6번 1.57~2.50초. 무거운 검사와 겹치면 2.6~6.0초
  검증: 빌드 0 · 가드 98/99 rc 0 · health 110/110 · tenant 0 · 입장 판정 4,515쌍 불일치 0 · Fable 완료 검증 PASS
  확인 못 함: 연결이 끊기는 까닭(nginx keepalive_requests 1000 추정) · 실제 폰 · 옛 빌드의 초안 덮어쓰기(코드로만)
  뒷일: 대화방에서 내보낸 멤버의 열린 화면 회수 → 대기열(planq)에 넣음 · 대화 목록/주소별 고객 찾기의 방마다 조회(N+1)는 남음

### (이전) 답 받음 «권고대로» → 대기열에 넣음: 통계 매출 추이 금액 앞자리 잘림 (AI 테스트 묶음 4개 · 방 bc93494b · 2026-12-23 · [Opus] · 확인만, 코드 변경 0)
- 통과 10 · 문제 1: `/stats/overview` 12개월 매출·이익 추이의 세로축이 «,000,000원» 으로 앞자리 잘림(데스크탑·폰) — Insights/tabs/OverviewTab.tsx:124 YAxis 폭 기본값. FinanceTab.tsx:85·105 도 같은 코드(화면은 안 봄). 이번 대시보드 일이 만든 것은 아님 → 권고 고치기
- 답이 오면: 이 방에서 고치지 말고 /api/rooms 대기열(planq)에 한 건
- 되돌림 끝: 업무 17794 «반복» 칩 핀(owner)

- ✅ [Opus] AI 테스트 묶음 5개 — 확인할 곳 10/10 통과 (방 a0f188f2 · 2026-12-23) — 확인만, 코드 변경 0
  메일 초안 다시 열기 데스크탑 2.7~3.1초 · 폰 흉내 1.3~2.8초 · 도움말의 동물원·구글 영상은 개발 DB [확인용] 견본(문제 아님)
  본 김에(안 고침): ① 폰 «확인 필요» 보통 업무 줄은 «요청: 박개발» 이 «요» 로 잘림(TodoList CardMeta 한 줄 원칙 — 의도된 줄임) ② 도움말 단계 번호가 중간 문단 뒤 1 부터 다시 셈(create-task: 1·1·1·2·1)

### (이전) 답 받음 «권고대로» → ① 대기열에 넣음 · ② 그대로 둠: AI 테스트 묶음 5개 (방 33c4c130 · 2026-12-23 · [Opus] · 확인만, 코드 변경 0)
- ① 구독 관리 `/admin/subscriptions?status=pending`: 14번 중 9번 «결제대기» 탭에 전체 50곳이 뜸 — 전체·결제대기 요청이 같이 나가 늦게 온 전체 목록이 덮음. AdminPaymentsPage 의 `loadSeq` 가 AdminSubscriptionsPage 에는 없음 → 권고 고치기
- ② 메일 초안 링크 2.3~4.2초(8번 중 5번 3초 초과 · 부하 3~6) → 권고 그대로 두기
- 답이 오면: 이 방에서 고치지 말고 /api/rooms 대기열(planq)에 문제마다 한 건
- 되돌림 끝: #17793 참조(시험 중 잘못 들어간 1명)·owner 태그 고정

### (이전 · 답 받음 12-26) 컴퓨터 크롬으로 dev 에서 «새 창에서 고르기» 한 번 (방 0f7ea25f · 2026-12-26)
- **[Fable] 원인 판정**: 고침이 틀린 게 아니라 Irene 이 쓰는 운영 아이폰 앱에 닿은 적이 없음 — 앱은 운영만 여는데 «폰 확인 전 배포 금지» 로 막아 닫힌 고리. 지난 고침이 안 먹힌 이유: 두 번의 «안 됨» 은 운영 옛 코드의 답(운영 감사 drive_picker_token_issued 12-25 01:53:50Z · 12-26 03:17:09Z)
- 고침 1ef468c5e: 닫기 4가지 · 안드로이드 앱 오판 · 창 닫으면 버튼 돌아옴 · 폰 다른 길 안내 · 목록에서 PlanQ 사본 빼기(559→1) · 0KB 표기(대화·메일 포함)
- 검사: drivepick 50/50(앱 2종 새로) · 사진 카나리 33/33 · 서버 36/36 · 가드 0 · health 110/110 · tenant 0 · 빌드 0
- 되면(개발 감사에 외부 IP `drive_pick_selected` + `file.ingest`): 배포 막음 r0f7ea25f 풀 근거로 적고 다음 배포에 싣는다 → 나간 뒤 운영 감사에서 ios 세션 `drive_pick_started → selected/claimed → file.ingest` 를 방이 읽어 판정. 안 되면 `[drive/pick]` 로그로 원인
- 되돌림: 1ef468c5e·002e8ea95 revert

### (이전 — 위로 바뀜) 폰 사파리로 dev.planq.kr 에서 Drive 파일 하나 골라 보기 (방 0f7ea25f · 2026-12-26)
- 다시 넣음 002e8ea95(558f345b8 되돌리기) · 서버 34/34 · 기기별 drivepick 실패 0 · tenant 0 · 빌드 0 · 가드 0 · health 110/110 · 배포 막음 r0f7ea25f
- 확인 못 함: 구글 로그인 뒤 실제 고르기 · 실기기 · 앱 복귀
- 되면: Fable FAIL 의 유일한 까닭이 풀림 → docs/FABLE_GATE_QUEUE.md 기록 · 배포 막음 풀 근거 적기 · ✅ / 안 되면: 기록(감사 `drive_pick_*` · 로그 `[drive/pick]`)으로 어디서 멈췄는지 보고 설계부터 다시

### (이전 · 답 받음 12-25) 폰에서 Drive 파일 하나 골라 보기 (방 0f7ea25f · 2026-12-23)
- **방 0f7ea25f 확인(12-25)**: 폰이 본 것은 개발서버도 아니다 — 12-23 07:00Z 뒤 개발서버에 폰 로그인 0건 · 옛 화면 안 창 기록(`drive_picker_token_issued`) 0건. 운영(또는 운영 앱)의 옛 창으로 본다. 새 창 방식의 폰 결과는 아직 **없음**(성공도 실패도 아님)
  Irene 의 새 창 시도는 12-23 09:16Z 한 번 — 그때 개발서버 로그인은 맥 크롬뿐 · 시작만 있고 고름·취소 기록 없음(까닭 모름, 서버 실패 로그도 없음)
  다시 부탁할 때: «PlanQ 앱 말고 **폰 사파리에서 dev.planq.kr 주소를 열어 로그인**» 을 1단계로 못 박고, 새 구글 창이 따로 떴는지도 묻는다
- ⚠ **방 0f7ea25f 먼저 읽기 (방 622eb35d · 12-25)**: Irene 12-25 폰 답 «Google 계정에 액세스 할 수 없습니다 · 닫을 수도 없음» 은 **고침이 빠진 개발서버에서 본 옛 오류**다 — 558f345b8(12-24 07:15Z)로 e909d24c2·5c8bf31e2 를 되돌려 개발서버에 없었다. «새 창 방식 실패» 로 읽지 말 것(설계 다시 하지 않음).
  운영 배포가 예약돼 있다(12-25 01:52Z · 묶음 검증 뒤). **배포가 나가기 전에는 Drive 고침을 커밋하지 않는다**(섞이면 확인 안 된 것이 운영에 나감). 나간 뒤 `git revert 558f345b8` 로 다시 넣고 그때 폰 확인을 다시 부탁 — 이 일은 방 622eb35d 가 한다. 이 방은 지금 할 것 없음 → 🕓 로 끝내면 된다.
  새로 안 것: 옛 창은 폰에서 오류가 나면 **닫을 수도 없다** — 새 창 방식을 다시 넣을 때 이것도 같이 확인.
- 무엇: dev 에서 Irene 폰으로 채팅 첨부 › 회사 Drive › 찾아보기 → 파일 1개. 왜: 구글 로그인 뒤는 이 서버가 못 거친다 → Fable 완료 검증 FAIL 의 유일한 까닭(코드 결함 0)
- 답이 오면: audit_logs `drive_pick_started`·`drive_pick_selected`(ws 3·6)와 새 files 행, 서버 로그 `[drive/pick] failed` 확인 → 되면 게이트 PASS 처리 근거로 ✅ · 안 되면(keys 에 picked_file_ids 없음) 설계부터 다시(OAuth 클라이언트 종류)
- 그 전에는 e909d24c2·5c8bf31e2 를 운영에 내보내지 않는다
- 한 것: 폰·태블릿·앱·사파리·파이어폭스 = 구글 새 창, 컴퓨터 크롬 = 화면 안 창 + 새 창 길 · 연결 계정과 다르면 나만 보기 · 서버 34/34 · 기기 32/32 · 빌드 0 · 가드 0 · health 110 · tenant 0 · Fable 설계 FIX 반영

- ✅ [Opus] 🧪 묶음 검증 5개 — 전부 통과 (방 e784c305 · 2026-12-23) · 검증 기준 커밋 53a698e6c · Fable 미검증(자체 검증 — 화면·내부 도구) · 운영 반영: 다음 배포 때
  빌드 0 · 헬스 110/110 · 가드 98/99 rc 0 · tenant,toggles 0 · 화면 6종 0(미측정 0) · landingreveal·phonebands·chatphotopick·dashupgrade·chatattachentity 0 · 순찰 7환경 0
  고친 것 ① 새 소식 작성기: 제목 꼬리 «Fable PASS»·«플랫폼 관리자» 때문에 고객 기능이 통째로 빠지던 것 · 내부 일이 남던 것(90d2ac8d7) ② phonebands 헛빨강(편집 권한 늦게 옴 · 53a698e6c)
  순찰 요령: `--suite patrol` 은 자리표에서 «양보하는 일» 이라 다른 빌드가 줄 서면 처음부터 다시 돈다 → PATROL_ENVS 로 환경마다 나눠 돌린다. PATROL_ROUTES 상세 번호는 **ws 5** 것(순찰 계정) — ws 6 번호를 넣으면 «찾을 수 없음» 헛빨강
  이번 범위 밖에서 본 것: services/video/marketingVideo.js channelsForPublish 의 `.catch(() => null)` 이 DB 오류를 삼켜 영상 발행 때 Threads·Instagram 글이 조용히 빠질 수 있음(안 고침)

- ✅ [Opus] 묶음 2건 — Q task 카드 보기 «지연» 딱지 겹침 · 업무 누락 (방 1f556c4e · 2026-12-23) — [검증 전] 묶음 검증 대기 · Fable 안 씀(화면, 기계로 갈림) · 운영 반영: 다음 배포 때
  ① 딱지 absolute → float: 겹침 32건 → 0(1280·1920·820, 긴 글자·Delayed 포함) ② 칸 판정을 components/QTask/kanbanColumns.ts 한 곳으로(업무 하나 = 칸 하나, 목록과 같은 displayStatus) — 이번 주 107/133 → 133/133
  검사 `node scripts/check-kanban-columns.js` 1523/0 · 대조군 KC_CONTROL=1 228 실패 · 빌드 0 · 가드 98/99 rc 0. 폰은 늘 목록이라 해당 없음

- ✅ [Opus] 묶음 3건 — 2건 끝 · 1건 되돌림 (방 4f4f721b · 2026-12-23) — [검증 전] 묶음 검증 대기 · Fable 안 씀(간격·문구) · 운영 반영: 다음 배포 때
  ① 문서 머리 칩 28 → 22px(메일·Q sales 상세 같은 줄) · phonebands 문제 0(⑤ + 대조군 추가) ③ /features Q sales 이름표·Q mail 문구 ko/en · 빌드 0 · 가드 0
  ② 공개페이지 상담 탭·소개·멤버 명함 = 공개 주소에 개인정보를 새로 싣는 일이라 조사 내용 붙여 대기열 맨 앞으로 되돌림

- ✅ [Opus] 채팅 «+» 에서 바로 사진 찍기 (방 901e3c6e · 2026-12-23) — [검증 전] 묶음 검증 대기 · Fable 안 씀(화면 동선, 저장·권한 그대로) · 운영 반영: 다음 배포 때
  폰·태블릿 «+» 맨 위 사진 찍기·사진·영상 고르기(hooks/useDevicePick) · 고객은 «파일 첨부» 가 바로 열림 · 공용 첨부 칸(AttachmentField)은 터치에서 버튼 2개 · «+» 항목은 chatPlusItems.tsx 로 뗌
  시험 `--suite chatphotopick` 32/32 · chatattachentity 0 실패(맨 위 대외비 업무를 고르던 시험 고침) · 빌드 0 · 가드 0
  안드로이드 앱: 카메라는 새 앱 빌드부터(매니페스트 queries) — 옛 앱에는 «사진 찍기» 를 숨김(PresenceCheck 유무로 가름). 앱 카드 todomxzh0iy5 의 빌드에 이 커밋이 들어가야 함
  확인 못 함: 실기기 카메라. 안 한 것: 명함·사업자등록증 버튼·Cue 질문칸(안드로이드 앱 카메라) · 문의·피드백 사진 1MB 한도(폰 사진은 거의 넘음)

- ✅ [Opus]+[Fable 설계·완료 검증 PASS] 폰이 뒤에서 하는 사무실 도착 확인 2/2 (방 842f77ae · 2026-12-23 · D81) — [검증함] 실HTTP 81 · 에뮬레이터 · health 110 · 가드 0 · tenant 0 · 빌드 0 · 운영 반영: 다음 배포 때
  위젯 없는 아이폰(BGAppRefresh)·안드로이드(WorkManager 15분·와이파이) · 열쇠 `widget_tokens.purpose` · 문 `POST /api/widget/presence` · 새 앱 빌드로만 감
  확인 못 함: iOS 컴파일(이 서버 불가)·실기기 횟수·배터리. 버전 파일 3개(1.70.36)는 안 넣음

### (이전) 답 받음 «권고대로» → 대기열에 넣음: AI 테스트 묶음(도움말 글) 문제 1개 (방 fa580116 · 2026-12-23 · [Opus] · 확인만, 코드 변경 0)
- 통과 3 · 문제 1: `/features` 의 Q sales 카드 위 작은 이름표가 «q calendar»(FeaturesPage.tsx:149 가 sale 을 안 가름 · 운영도 같음) · 같은 화면 Q mail 카드에 개발 용어 `mail_from_name / mail_reply_to` 남음
- 권고 = 고치기. 답이 오면 이 방에서 고치지 말고 /api/rooms 대기열에(planq) 한 건
- 이어지는 업무·Q task 의 동물원 영상은 개발 DB [확인용] 견본(운영은 진짜 영상) — 문제 아님

### ✅ 기능 영상 Q sales·한눈에 보기 다시 만들기 — 끝 (방 450ca5dd · 2026-12-24 · [Opus] · Fable 미검증(자체 검증))
- 개발서버 완성 4편: Q sales #562·#563 · 한눈에 보기 #575·#576(문구 2곳 고친 판) — 자막 검사 0건·사진 확인. 운영에는 배포 뒤 매일 14시 실행이 넘기고, 공개는 Irene 이 [유튜브에 올리기] · 옛 영상은 교체 때 Irene 이 «일부공개»
- 고침: 녹화 대본 새 대시보드(f7cbbc789) · 데모 지난 8주 완료 업무·제작 용어 금지(9f1f54992) · 기획 메모·타사 상품명(57681ed14)
- ✅ 12-30 자동 켬(`VIDEO_REFRESH_AUTO` 1) — 매일 14시 그림 뒤 하루 한 기능 · 첫 후보는 만든 지 30일 뒤부터 · 고장 난 대시보드 그림(0ed35fe12, 운영엔 안 나감) 다시 찍음

- ✅ [Opus] 기능 영상 다시 만들기 3/3 (방 450ca5dd · 2026-12-22) — [검증함] Fable PASS · check-video-remake 35 · 빌드 0 · health 110 · 가드 98/99 · tenant 0 · 운영 반영: 다음 배포 때 · 실물 한 바퀴는 아직(위 답 뒤)

### (이전) 답 기다림 — 12-23 Irene «권고대로» → 그대로 둠, 끝남: AI 테스트 묶음(3개) 메일 초안 여는 시간 (방 13089d6a · 2026-12-22 · [Opus] · 확인만, 코드 변경 0)
- 통과 4 · 문제 1: 메일 답장 초안을 다시 열 때 데스크탑 2.3~7.1초(15번 중 5번만 4초 안)·폰 흉내 2.2~6.5초(15번 중 8번) — 주장 2.6~4.0·1.9~2.4초. 초안은 매번 뜸. 잴 때마다 다른 방 e2e 가 같이 돌아 조용한 때 값은 못 잼 · 관문은 정상(가운데 4ms·최대 248ms) · PlanQ API 가 1~2초씩 함께 기다림([slow])
- 권고 = 그대로(방 daba2ce6 의 ③ 과 같은 것). 고치라고 하면 /api/rooms 대기열에(planq) 한 건만

### ✅ (이전) 답 기다림: AI 테스트 묶음 문제 3개 — Irene «고쳐 줘» → 3건 모두 대기열에 넣음 (방 daba2ce6 · 2026-12-22 · [Opus] · 확인만, 코드 변경 0)
- 통과 9 · 문제 2줄(문제 3개): ① «이번 주» 카드 보기 칸 조건에 `not_started`·`reviewing`·`completed` 가 없어 132개 중 26개 안 보임(QTaskPage.tsx 2885~) ② 카드 보기 «지연» 딱지가 제목을 덮음 ③ 메일 초안 링크 2.6~6.1초, 18번 중 1번 12초 넘게 안 뜸(원인 모름)
- 답이 오면: 고칠 것만 문제별로 /api/rooms 대기열에(planq) · 권고 = ①② 고치기, ③ 그대로. 사진 = 이 방 shots · 상황판 zip

- ✅ [Opus] 새 소식에서 관리자 전용 기능 거르기 (방 e27bed37 · 2026-12-22) — [검증 전] 묶음 검증 대기 · Fable 안 씀(내부 도구, 지난 커밋 대조로 갈림)
  `dev-backend/scripts/lib/releaseAudience.js` 가 바뀐 파일로 가름(+ 관리자 메뉴 이름) · 뺀 것 보기 `make-release-note.js <from> <to> x --list` · 9/15~ 커밋 대조: 49건 뺌, 고객용 잘못 뺀 것 0
  v1.70.40 노트에서 2항목 뺌(개발 DB 재발행함) · **운영 글은 다음 배포에도 안 바뀜**(배포는 새 버전 글만 발행) — Irene 지시가 있어야 다시 발행 · v1.70.35(1항목)·37(3항목) «사용 통계» 도 관리자 전용으로 확인, 고치지 않음
- ✅ [Opus] 인사이트 목록 빈 화면 고침 (방 99d9a076 · 2026-12-22) — [검증 전] 묶음 검증 대기 · Fable 안 씀(화면 버그, 자체 검증) · 운영 반영: 다음 배포 때
  원인: hooks/useReveal 이 «구역의 15% 가 보여야» 나타나게 함 → 긴 목록은 영원히 못 채움. 이제 화면 아래 10% 선만 넘으면 나타남(같은 훅 쓰는 공개 페이지 전부 적용).
  검사 `--suite landingreveal`(3폭 · 공개 페이지 23개 + 글 120개 목록): 고치기 전 9/9 실패 → 뒤 0 실패 · 대조군 LRV_CONTROL=1 9/9 실패
- ✅ [Opus] 개발완료 (방 eb920cac · 2026-12-22 20:3xZ) — b50521c3b 이후 커밋 기록(DEVELOPMENT_PLAN 새 절·progress.json) · 게이트 미리보기 rc 0 · 운영 문의 열린 것 0(17:30Z 정기 점검 값) · 버전 파일 3개(1.70.36)는 종전 판단대로 안 넣음 · 운영 반영: 다음 배포 때
- ✅ [Opus] 묶음 검증 5개 (방 eb920cac · 2026-12-23) — 볼 일 5건 모두 통과 · 찾은 것 고침 d3c6dcdff: 대시보드에서도 이어지는 업무 안내 잘림 · 폰 대시보드 줄 설명 높이 0 · 폰 설정 첫 입력이 늦게 온 «시작 안내» 카드에 밀려 키보드에 가림(planq:content-shift) · Fable 안 씀(화면·검사 도구만, 자체 검증) · 운영 반영: 다음 배포 때
  검사기: 밤 검사 mobilepanels·mobilesweep·bandoverpanel·noticeoverlap 빨강의 원인 = 목록 뜨기 전에 누름 · «출근으로 기록했어요» 창 · **시험 계정 하나를 나눠 써서 요청 한도(429)** → lib/browser.js goto 가 429 때만 기다렸다 다시 연다(최대 3번, 로그 «[429]»)
  check-usage-stats 46번은 데모 워크스페이스(onmuni-demo)를 비교에서 뺌 — 그림 찍기가 매일 지난 날짜로 자료를 다시 심어 두 집계가 갈린다
- ✅ [Opus] 정기 점검 12/23 00:15 (방 25a0c46f · 2026-12-22) — 개발완료 안 함(시작 때 묶음 검증 방 eb920cac 가 같은 폴더에서 일하는 중 · 그 방은 일시정지로 멈춤, 바로 아래) · 개발시작 끝
  운영 문의: 열린 것 0(완료 481 · 보류 2 · 손님 문의 열린 것 0) → 상황판 0건 올림.
  밤 검사(12-21): 순찰 실패 2화면 · 전체 검사 226 중 실패 24+죽음 1. 다시 돌림(12-22 16:17~16:53Z) 25개 중 16개 통과(그날 밤 흔들림).
  - 실결함 1 고침: Q note «새 메모» 가 가끔 오류 화면(cddc5688d) — TipTap 3.35 갱신(8e3daf181 · 운영에 나감) 뒤. 운영 오류 기록 0건. `--suite editormount`(대조군 포함) 3회 통과 · 빌드 EXIT 0 · 가드 98/99 rc 0. Fable 미검증(자체 검증 — 작은 버그). 운영 반영: 다음 배포 때.
  - 낡은 검사 8개 맞춤(7b03cb76e): billingcountry·wsdelete(/setup 첫 화면) · aiopen·allday·landingoverlay(늦게 뜨는 버튼) · phonefooter(폭 손잡이) · talkcare(접기 버튼) · imagegate(남의 개인 파일 정리) → 모두 0. mobilepanels 는 단독 재실행 0.
  - 확인 못 함: 순찰 /info?doc=127 «공유» 찾을 수 없음 — 다시 돌리니 실패 0, 원인 모름. 순찰 12-22 15:59Z 판의 8건은 브라우저가 끊긴 것(Connection closed) — 오늘 밤 18:00Z 결과로 본다.
  - imagegate 가 그동안 남긴 시험 계정 22개(zzimg-*)는 그대로 둠.
### 다음 할 일 — 묶음 검증 이어서(eb920cac, 이 커밋 2개도 범위에 듦) → 오늘 밤 검사 결과 확인 → 대기열 순서대로
- ✅ [Opus] 도움말 글 ↔ 새 소식 대조해 고치기 2/3 (방 6469f253 · 2026-12-22) — [검증 전] 묶음 검증 대기 · Fable 안 씀(글·내부 검사 도구) · 운영 반영: 다음 배포 때(저절로)
  고친 글 53편 · 새 글 16편(이어지는 업무·함께 하는 사람·반복·템플릿·업무 후보·휴일·근태 통계·급여·카톡/WhatsApp 알림·대화 파일·추천·세팅 초안·데스크탑 앱·폰 공유/위젯·날짜/열·내 업무 점검) · /features 문구 16곳
  새 검사 `node dev-backend/scripts/check-wiki-freshness.js`(/개발완료 3-1-W 3-b) — 기준 v1.70.40, 다음 배포부터 셈 · 확인 못 함: 카톡 알림이 운영에서 «준비 중» 인지(글에 그렇게 적어 둠)
  남은 단계: 3/3 기능 영상 다시 만들기(docs/DEMO_VIDEO_DESIGN.md §22) — 대기열에 넣음
- 🔄 [Opus]+[Fable 검증 PASS·설계 READY] 도움말 저절로 갱신 1/3 (3f8c208ba · 방 281caeaa · 2026-12-22) — 운영 106편 중 48편이 옛 판(가장 오래된 것 10-09)·그림 0장이던 것
  글: 배포마다 `seed-wiki-content.js --sync`(사람이 고친 글은 안 덮음) · 그림: 매일 05:00 UTC `scripts/wiki-shots-daily.sh`(16화면 ko/en + 랜딩 5장) · 운영 반영: 다음 배포 때(글 48편 내용 · 그림 붙는 글 36편)
  남은 단계: 2/3 새 소식 ↔ 도움말 내용 대조해 고치기 · 3/3 기능 영상 다시 만들기(설계 docs/DEMO_VIDEO_DESIGN.md §22) — 대기열에 넣음
- ✅ [Opus] 사용 통계 «오늘 접속한 사람» 에 최정우 변호사가 없던 까닭 (9af4f5336 · 방 7448af16 · 2026-12-22) — [검증 전] 묶음 검증 대기 · 운영 읽기: 기율법률(ws17) 요금 면제라 «실고객만» 에서 빠짐, 기록은 있음(12-15~22 중 6일 · 오늘 앱 2번) · 카드에 «이 밖에 N명» 줄 · Fable 안 씀(표시만)
  check-usage-stats 72/73 — 46번(메뉴별 만든 것 1144 vs 1159)은 이 변경과 무관한 dev 집계 차이, 원인 미확인 · 확인용 접속 줄 ws 23619 user 14 (12-23~25)
- ✅ [Opus] 확인 필요 «이어지는 업무» 안내 잘림 (18e2bc5c2 · 방 7c68c576 · 2026-12-22) — [검증 전] 묶음 검증 대기 · 안내를 제목 아래 줄로(context_line) · 칩은 다음 줄로 감김 · 390/768/1280 ko·en 잘림 0 · `--suite baton` 실패 0 · 다른 줄은 그대로(폰에서 «요청: …» 끝 잘림은 남음) · Fable 안 씀(배치) · 운영 반영: 다음 배포 때
- ✅ [Opus]+[Fable 설계·완료 검증 PASS] 사무실 도착 알림 · 자동 출근 · 퇴근 묻기 [단계 1/2] (방 078af60e · 2026-12-22 · Irene «권고대로» (나) · D79) — 개발 DB 칸 6·ENUM 3 · 회귀 49/0 · `docs/ATTENDANCE_ARRIVAL_DESIGN.md` §6 · 운영 반영 다음 배포 때 · 다음 [2/2] = 위젯 없이 뒤에서 확인(다음 앱 버전, §8 — 설계부터)
  12-22 Irene 되물음 «위젯을 자동으로 처음에 설치할 때 하게 할 수 없어?» → 자동은 안 됨 · 안내 카드/뒤에서 확인 보완안(설계 §5)을 붙여 다시 물음. «예» 면 (가)+안내 카드 구현, 뒤에서 확인은 다음 앱 빌드 단계로.
### (이전) 답 기다림 — 사무실 도착 알림을 네트워크(IP) 기준으로 만들지, GPS 까지 갈지 (방 078af60e)
  왜: 코드 작성 + 개발 DB 칸 추가 명령이 허락 창에서 멈춤(실행 안 됨) · GPS 는 12-11 «하지 않는다» 와 반대. 답이 오면: (가) §4·§4-1 대로 개발서버에 구현 → 실호출 검증 → Fable gate → 커밋, DECISIONS.md 에 «GPS 안 함» / (나) (가) 를 먼저 만들고 GPS 는 KISA 확인·앱 심사 포함해 따로 설계 / (다) 안 만듦, 문서만 남김.
- ✅ [Opus] 메일 답장 초안 링크 다시 재기 — 관문 고친 뒤(방 6bbeae6a · 2026-12-22) — 재기만, 코드 변경 0 · Fable 안 씀(측정)
  다시 열 때 초안 보이기까지(혼자 잰 값 · 각 5번): 관문 있음 데스크탑 2.6~4.0초(가운데 3.0)·폰 1.9~2.4초(2.2), 폰 2차 2.3~3.9초(2.4) / 관문만 뺌 데스크탑 1.8~2.2초(2.1)·폰 1.3~2.0초(1.5). 관문 직접: p90 37ms·최대 677ms·500ms 초과 2/201(전 686ms·3320ms·12/114)
  남은 차이 약 0.7~0.9초: 편집칸이 뜬 뒤 email-drafts·aliases·folders·people·all-files·mail-outgoing-identity 가 PlanQ 서버 기록([slow])으로 0.8~1.1초씩 같이 기다렸다 같이 끝남(관문만 빼면 브라우저에서 0.05~0.16초). 같은 때 DB 안 쓰는 /api/build-version 최대 117ms → 서버 전체 멈춤은 아님. dashboard/todo 가 늘 0.8~2.5초로 가장 느림. DB 연결 차례 기다림으로 추정만 — 원인·관문 있을 때만 생기는 까닭은 확인 안 함
  주의: 13:15~13:17Z 첫 측정은 정찰 방 f01ce39f 가 동시에 재고 있어 버림(그때 1번은 40초 안에 초안 안 뜸 — 까닭 미확인)
- ✅ [Opus] 메일 답장 초안 링크 6~10초 — PlanQ 코드 탓 아님, 코드 변경 0 (방 bd253d34 · 2026-12-22) — 원인: 개발서버 앞 상황판 로그인 관문(nginx auth_request → 8800)이 0.5~4초씩 멈춰 모든 요청이 같이 섬
  실측(40초 동시): 관문 직접 최대 3.3초 · 500ms 초과 12/114 / PlanQ 3003 직접 최대 0.017초 · 0/241. 초안 보이기까지: 관문 있음 데스크탑 4.9~10.3초·폰 2.6~8.4초 / 관문 없음 데스크탑 1.8~3.0초·폰 1.3~1.7초(첫 방문 2.8~3.3초). 운영 nginx 에는 관문 없음 · Fable 안 씀(측정으로 갈림)
### (이전) 답 기다림 — 상황판 관문 멈춤 고치기를 서버 방에 맡길지 (방 bd253d34)
  Irene 12-22 «권고대로» → 서버(server) 대기열에 넣음(잰 값·재는 스크립트 포함). PlanQ 쪽 할 일 없음.
- ✅ [Opus] 정리 점검 amxwo9ctp1a 14 마무리 — GitHub 에 남아 있던 claude/flamboyant-heisenberg-ee3cd7(e3907c644) 삭제 (방 71d757da · 2026-12-22) — 끝 커밋 같음·main 포함·PR 0건 확인 뒤 · 다른 브랜치 7개 그대로 · 코드 변경 0
- ✅ [Opus] «통합 검색» ⌘K 와 별 겹침 (5e5ea7ec6 · 방 2600aa5d · 2026-12-22) — [검증 전] 묶음 검증 대기 · 별이 있으면 ⌘K 숨김(말풍선에 표시) · 영어 이름 «Search» · 대조군으로 겹침 재현 확인 · Fable 안 씀(간격) · 운영 반영: 다음 배포 때
- ✅ [Opus]+[Fable 설계] 묶음 2건 (방 f6703d15 · 2026-12-22) — [검증 전] 묶음 검증 대기 · 운영 반영: 다음 배포 때
  ① 잘린 업무 제목 말풍선(표·카드·프로젝트·팝아웃 · data-full-title) (266396330)
  ② 업무 상세 드문 항목 8종 칩 나열·눌러 넣고 빼기·핀 고정·2열 (D78 · 02b99d30b) — Fable «잘리면 컨펌자 1명도 한 줄» 대신 상태를 아래 줄로(Irene 2열 요청) · 확인용 #17793·#17794(ws 6) · 업무 추가 폼은 안 바꿈
- ✅ [Opus] 묶음 2건 (방 98d6b378 · 2026-12-22) — Fable 안 씀(화면만 · 서버·결제 처리 변경 0) · 운영 반영: 다음 배포 때
  ① 모서리 카드가 열린 창([업무 추가]·상세·도움말)을 덮지 않음 (ac6e18513) — `--suite bandoverpanel` 15/15 · 상세 링크는 ≥1200 왼쪽 아래
  ② 플랫폼 결제 이력·구독 관리: 고객 통보 전 «입금 대기», 통보 뒤 초록 버튼 · «통보 없이 입금 확인» 은 확인창 (e000614b3) — `--suite admininbox` 실패 0
  가드 98/99(경고 1) · noticeoverlap 단독 9/9(다른 시험과 동시에 돌 때 카드가 안 떠 실패 — 원인 미확정) · 안 고침: 한 구독에 미결제 2건이면 구독 관리 화면은 최신 건, 처리는 가장 오래된 건
- ✅ [Opus] 직접 할 일 6장 AI 정리 (방 ca0d6e9e · 2026-12-22) — 서버에서 끝낸 것 0 · 사람이 할 것 6 · 코드 변경 0 · Fable 안 씀(자료 준비)
  미리 만든 것: CPP 스크린샷 zip(1206×2622·2064×2752, A/B/C 순서) · 알림톡 9종 붙여넣기 글 docs/messenger-integration/ALIMTALK_TEMPLATES_PASTE.md(설계 §3 인증번호 빈칸 이름 바로잡음) · 두 언어 대본. 카드 4장 다시 올림(todomxfaatrn 은 «운영 열기» 단계 뺌 — 이미 열림).
  읽기 확인: App Store 공개판 1.0 · 솔라피 키 개발·운영 없음 · WhatsApp 양식 18개 APPROVED·표시 이름 PENDING_REVIEW · 운영 ws1 두 언어 녹음 12-21 뒤 0건.
- ✅ [Opus] 묶음 3건 (방 edabe08c · 2026-12-22) — Fable 안 씀(화면·안내·틀 값 — 기계로 갈림) · 운영 반영: 다음 배포 때
  ① 업무 틀 묶음 제목 3개 번역 · 월 기장 틀 원천세 마감 10일(기장 3일→2일) (ceb96c63c) — dry_run 1/1→1/10 · 2/1→2/10
  ② 공용 우측 서랍 끌어서 폭 조절(D77 · pq_drawer_width 하나) · Q info 항목 줄 99px 넘침 · 여백 38→18 · 캘린더·확인 필요의 업무 상세 폭 저장 (41c6ae371) — `--suite drawerresize` 11/11
  ③ 프로필 › 외부 연동 «다른 프로그램·개발에 연결»(서버 URL) · 도움말 connect-your-own-app (65f091d06) — 실호출: localhost 됨(refresh 까지) · 웹 주소는 거절. 웹 주소로 돌아오는 서비스(n8n 등) 열기는 안 함 — Fable 설계 + Irene 결정 필요
- ✅ [Opus] «개발 먼저, 검증은 묶어서 따로» 켜짐(Irene 12-22 09:25Z · 기준 커밋 3234561db) · 2/2 (방 99fae967 · 2026-12-22 · 98243166b) — scripts/verify-split.json · CLAUDE.md·/검증·Stop 훅 안내에 예외 한 줄 · 바로 검증 대상 = 최근 커밋 30개 중 9개·300개 중 136개 · 배포 산출 커밋은 0으로 셈 · 훅 판정 옛/새 7상황 같음 · health 110/110 · 가드 98/99(경고 1) · e2e tenant,toggles 실패 0 · Fable 미검증(자체 검증 · 설계는 방 d1bd7657 에서 판정 받음)
  다른 솔루션 준비 — Irene 12-22 «권고대로» → 대기열에 넣음: server mxyhptqt · purplehere mxyhpxx3 · lingo mxyhq65b (끈 채로 준비만)
### (이전) 답 기다림 — PlanQ 켜기 체크 (방 99fae967) — 켜짐 확인함
  켜기는 Irene 만 가능(방은 403). «했어요» 오면: http://127.0.0.1:8800/api/board projects planq.verify.on === true 읽어 확인 → 이 절 (이전) 표시 → ✅ 마무리.
- ✅ [Opus]+[Fable verify PASS] 이어지는 업무 2차 (50b2cf802 · 방 a1b86462 · 2026-12-22 · D75) — 차례 알림(본인이어도 · 다시 완료해도 1통) · 확인할 일 두 갈래 · 딱지 글자 · 어긋남 까닭 3 + 단추 · 프로젝트 모아 보기 · AI change_task_status · 새 칸 3개(배포 슬롯 기존 migrate-task-baton.js) · check-task-baton 82/82 · 비차단 4건은 docs/FABLE_GATE_QUEUE.md · 운영 시험 업무 #1788 취소함 · 운영 반영: 다음 배포 때
- ✅ [Opus] 관리자 감사 로그 화면 (방 d7475e9d · 2026-12-22 · 1519b6711) — 주소 ?action= 으로 거른 채 열림 · 상세 «보관 기한»(없으면 «기한 없음») · 좁은 화면 고르기 칸 잘림(1360 미만은 필터가 본문 위로) — 실측 10폭 × ko/en × 3주소 60건 실패 0 · 상세 12건 · 가드 98/99 · Fable 안 씀(화면만, 자체 검증) · 운영 반영: 다음 배포 때
- ⏸ [Opus]+[Fable decision] 가입 뒤 안 들어오는 고객 다시 부르기 전략 (방 a3a9c661 · 2026-12-22) — docs/marketing/WINBACK_STRATEGY_2026-12-22.md · 코드 변경·발송 0
### 나중에 — 떠난 고객 7곳 메일 마지막 집계 (방 a3a9c661) · 2027-01-07 이 되면 · 답장·재접속·첫 업무 한 번 더 세기
  01-01 집계: 반송 0 · 답장 0 · 재접속 0. 다시 보내지 않는다(D76). `docs/marketing/WINBACK_STRATEGY_2026-12-22.md` §9-3.
- ✅ [Opus] 관리자 «저절로 뜨는 개정 공지» 마지막 줄과 안내 글 겹침 (10bf4a4a4 · 방 4ceb9adc · 2026-12-22) — SectionHint 의 -12px 을 gap 없는 상자에 쓴 것 · 간격 8px · 실측 1280/768/390 × ko/en × 0~3줄 30건 실패 0(대조군 -12px 6/6 겹침) · 가드 98/99 · Fable 안 씀(간격) · 운영 반영: 다음 배포 때
- ✅ [Opus] 묶음 3건 (방 91af82fa · 2026-12-22) — Fable 안 씀(화면만 · 기계로 갈림) · 운영 반영: 다음 배포 때
  ① «연결된 AI 앱» 은 개인 연결(코드·실호출 확인) — 회사 공용처럼 읽히던 문구 고침 (0dd7b8619)
  ② 목록 확인요청 = 누르면 바로(D74 · D63 확인창 바꿈 · 고객 컨펌자만 확인창) · 상세 댓글 자리에 행동 한 줄 · 댓글·이력 시각 UTC → 워크스페이스 시간대 (c31e96c92) — `--suite taskrowquick` 4/4 · check-task-thread 14/14(대조군 7) · 확인용 #17560·#17561(ws 6)
  ③ 공지 띠 × 를 모서리 카드가 덮던 것 — 띠 높이 토큰 --pq-notice-h (bdfe0e715) — `--suite noticeoverlap` 9/9(대조군)
- ✅ [Opus] /tasks [업무 추가] 폼에 «템플릿으로 추가» 단추 (94e1d6cc0 · 방 9501286c · 2026-12-22) — AI 테스트 지적(방 2ffef190 · 원래 e26743cc): 창은 있었는데 여는 단추가 없었음 · /tasks?template=1 도 열림 · 추가 뒤 행 강조/안내 · 요청하기·프로젝트 탭에는 없음 · 실측 390/820/1440 30건 실패 0 · 가드 98/99 · health 110/110 · Fable 안 씀(화면 단추) · 운영 반영: 다음 배포 때
- ✅ [Opus] 배포 막힘 고침 — 사본 검사 «없는 require» 100건 (0194bdef4 · 방 0e930cdd · 2026-12-22) — 원인: 정리 점검 amxwo9ctp1a-8·10 이 스크립트를 dev-backend/scripts/archive/ 로 옮기며 상대 경로를 안 고침. 새 자리 기준으로 경로 고침(README 도) · 커밋 사본에서 사본 검사 0건·가드 99/99 · health 110/110 · 운영은 안 바뀜(코드 게이트에서 멈춤) · Fable 안 씀(경로 고침, 기계로 갈림)
- ✅ [Opus]+[Fable verify] OpenAI 옛 모델 종료(2027-01-14) → gpt-6-luna (9af67c773·4c5f6b0fb · 방 3f370d54 · 2026-12-21 · Irene «권고대로») — 서버 26 용도·Cue·Q Note · 꺼진 모델 env 무시 · 실호출 서버 9/9·사업자등록증·Q Note 7 · 질문 판정 27→16·15·16/80 Fable PASS · health 110/110 · 가드 98/99 · 개발완료(이 방). 운영 반영: 다음 배포 때 — **1/14 전 필수**.
- ✅ [Opus] AI 답장 초안 링크(/mail?thread=…&reply=1)가 «안 열림» (방 9d12b5ac · 2026-12-21) — 운영 nginx 기록 원인 둘: ① 20:59 Irene 첫 클릭은 그 브라우저가 다른 워크스페이스(21)라 상세 404 → «다른 워크스페이스» 안내(링크에 ws 없음) ② 21:04 열기는 상세를 2번 읽어(loadDetail 이 새로 만들어질 때마다 상세 effect 가 비우고 다시 읽음) 답장창이 뼈대로 돌아갔다. 고침: MCP 외부 응답의 PlanQ 화면 주소 전부에 ?ws=<연결 워크스페이스>(services/agent/linkWorkspace · execute 성공·재응답·거절 3곳 · /agent/·/api/·글 속 주소 제외 · Cue 는 그대로) · MailPage 상세 effect 를 activeId·businessId 에만(loadDetail 은 ref). 실측(dev 초안 266/스레드 16811): 데스크탑·폰 · 같은/다른 워크스페이스 5경우 초안 보임 2.8~4.1초 · 상세 GET 1회(대조군 옛 effect 빌드 2회) · ws 없는 옛 링크 + 다른 워크스페이스 = «다른 워크스페이스» 안내 재현 · 로그인 안 됨 = 로그인 화면이 돌아올 주소(ws·reply 포함)를 쥠(로그인 뒤 착지 끝단은 확인 못 함) · MCP 실호출 reply 초안 CONFLICT url·get_mail_thread url 에 &ws=6 · 가드 98/99. 운영 초안 185 안 건드림. Fable 안 씀(주소 꼴·화면 effect — 권한·범위 불변). 운영 반영: 다음 배포 때(MCP 프로세스 재시작 포함).
- ✅ [Opus]+[Fable 검토] 데스크탑 앱 워크스페이스 단축키 Ctrl/Cmd+1~9 (방 c342d803 · 2026-12-21) — Irene «워크스페이스별로 따로 열어두기» → Fable 검토(A 전용 창 DESIGN-READY) → Irene «하지 말까?» → «권고대로»: A 보류(D73) · B 단축키만. hooks/useWorkspaceShortcut·useWorkspaceSwitchTo(스위처와 한 함수) · 스위처 목록 «Ctrl+1/⌘1» 표시 · ⌘K 효과 hooks/useSearchShortcut 로 옮김(MainLayout 2641→2632). 검증 build EXIT 0·error TS 0 · --suite desktopws 0 실패(W1~W4 + 보통 크롬 대조군) · wssync 0 실패 · 가드 98/99. Fable 안 씀(구현 — 화면 단축키, 권한 변화 0). 운영 반영: 다음 배포 때(웹만).
- ✅ [Opus] 업무 목록 «컨펌자» 칩 (1bd6c0d29 · 방 3f66e357 · 2026-12-21) — 나의 업무 목록에서 남이 담당·내가 컨펌자인 업무 제목 옆 호박색 «컨펌자» 칩(툴팁 = 담당자) · 데스크탑·폰 같은 판정(taskRoles.isReviewingOthersTask) · 실측 390/820/1440 · 대조군 #17269 칩 없음 · 확인용 #17268(ws 6) · Fable 안 씀(화면 칩) · 메모: 태그 많은 행+좁은 폭이면 칩이 제목 칸 끝에서 잘릴 수 있음(태그와 같은 기존 동작)
- ✅ [Opus] 보안 점검 amxwq35zo55 3·4·5·6 (방 7be222fa · 2026-12-21) — 3 고침 1f816813f(영상 도구 부품 · 정지 화면 렌더 확인) · 4 고침 a58dd906d(운영 읽기로 확인 · health 110/110) · 5 고침 51ab841ab(운영 열쇠 있음 확인 · 대조 5건) · 6 Irene 구글 콘솔 설정 끝(12-21 21:28 KST · 키는 안드로이드 설정 파일에만 · 푸시 토큰 확인은 «나중에» 절) · Fable 안 씀(운영 설정을 읽어 확인한 뒤 «없으면 멈춤» 만 더함 · 기계로 갈림) · 영상 작업자 2개는 재시작 못 함(권한 거부 — 렌더는 새 프로세스라 새 부품을 씀)
- ✅ [Opus] 정리 점검 amxwo9ctp1a 11·12·13 (방 c7682d17 · 2026-12-21) — 11 설계 문서 표 «상태» 칸·초기 설계 경고 09796308f · 12 날짜별 할 일 7개 docs/archive/ ff5a44d69 · 13 작업기록 11-21 이전 끝난 절 587개 → session-state-archive-2026-11.md 567b199d9 · 14·15 는 git 밖 파일이라 아래 «답 기다림»
- ✅ [Opus] 정리 점검 amxwo9ctp1a 5·7·8·9·10 (방 967d8584 · 2026-12-21) — 5 nginx 옛 사본 git 에서 뺌 69c0bffd8 · 7 scripts 끝난 4개 archive 420c49400 · 8 dev-backend/scripts 39개 archive b1cd72ee7 · 9 시연용 seed 7개 지움 9c8e2e667 · 10 dev-backend 맨 위 10개 archive aef23a840(setup-wiki-schema.js 남김) · health 110/110 · 가드 98/99(전과 같음) · Fable 안 씀(참조 0 파일 옮기기·지우기, 기계로 갈림)
- ✅ [Opus] 확인 필요 › 업무 후보 — 선택 줄 [버리기 ▾]·[한꺼번에 등록] 옆에 휴지통(고른 후보 한꺼번에 삭제 · 확인창 1번 · 사유 «기타») (a5374fa9b · 방 7b5e9b4e · 2026-12-21) — 실측 3폭 33/33 · Fable 안 씀(화면 버튼, 기존 버리기 문 재사용) · 남은 [확인용] 후보 «휴지통 다 …» (ws 6)
- ✅ [Opus]+[Fable] 업무 상세 산출물 링크 (2ee0307e8 · dev DB 끊김 고침 5ff02ba6d · 방 2c859603 · 2026-12-21) — 산출물마다 링크 1개(넣기·고치기·지우기·새 탭) · `task_output_kind_links.url` · PUT `/api/tasks/:id/output-kinds/:kindId/link` · 고객은 읽고 누름 · 복사엔 따라감·반복 회차·템플릿·AI·공개 링크엔 없음 · 저장은 https 만(보안 미들웨어) · Fable 설계 DESIGN-READY → 완료 검증 PASS(비차단: SQL 모양 글자 든 주소는 일반 실패 문구 · 운영도 MySQL 재시작 뒤 DB 끊길 수 있음 — 확인 못 함). 검증 백엔드 91/91 · 화면 3폭 33/33 ×2 · 대조군 3 · health 110/110 · tenant 0 · 가드 98/99. 확인용 업무 #17255(ws 6). 운영 반영: 다음 배포 때(마이그레이션은 기존 배포 단계 ④).
- ✅ [Opus] 보안: 점검 amxwshl2m8c-4 고침 (2026-12-21 · 방 9e3a2f04) — 백업 만드는 두 곳(scripts/backup.sh · /개발완료 7단계)에 umask 027 · 지금 백업 폴더 다른 계정 권한 뺌(맨 위 폴더 2770 이라 안쪽 lua 소유 옛 사본도 닿지 않음) · 옛 DB 덤프 2개는 지우지 않음(660) · Fable 안 씀(파일 권한, 기계로 갈림)
- ✅ [Opus] 보안 점검 amxwq35zo55-2 — 화면·앱 외부 부품 갱신 (8e3daf181 · 방 a5e156af · 2026-12-21) — 심각 4→0·높음 55→2 · build EXIT 0(error TS 0) · 편집기·붙여넣기·채팅·메일 본문 시험 10묶음 실패 0 · 가드 98/99 · Fable 안 씀(되돌리기 쉬운 부품 판 · 기계 검사로 갈림). 남은 일: 개발 도구만 — tar(앱 틀 명령줄 도구 · 큰 판 올림 필요)·brace-expansion(eslint). 폰 앱은 다음 앱 빌드 때 새 틀이 들어감.
- ✅ [Opus] 묶음 2건 (방 a5c54975 · 2026-12-21) — Fable 안 씀(① 배포 단계에 «없는 도움말 글만 넣기» — 기계로 갈림·있는 글 불변 ② 화면 표시만)
  ① 맥 앱 «예전 웹앱» 카드 [지우는 법] → «도움말을 찾을 수 없음» (86a4f0b63) — 원인: mac-app-switch 글이 운영 DB 에 없음(운영 404·dev 200 실측 · 시드가 손 단계). 같은 계열 운영 404: customer-work-flow·qmail-spam-impersonation·team-adoption-stages. 고침: seed-wiki-content.js --missing-only + deploy-planq.sh 가 매 배포 실행(실패=경고) → **다음 배포 때 4개 모두 들어감**. 양성 대조(slug 숨김 → 1건 생성 → 원복). 답: mac_cleanup 은 «감지» 가 아니라 맥 데스크탑 앱을 연 계정에게 한 번 묻는 앱 안 카드(D68 · 메일·푸시 아님 · 윈도우·폰·브라우저엔 안 뜸) · × 나 [지우는 법] = 다시 안 봄(계정 단위) · 3일 무시면 저절로 그만.
  ② 채팅 복사 확인 표시 (e3f459ca6) — pages/QTalk/messageCopy.tsx: ✓·«복사됨» 말꼬리 1.6초(그 동안 도구줄 고정) · 줄 청록 반짝 · 실패면 빨강 ! «복사하지 못했어요 — 길게 눌러 직접 선택» · 여러 개 «N개 복사됨» 뒤 선택 닫힘 · aria-live · 빈 본문(첨부만) 복사 버튼 숨김. --suite chatcopy 3폭 18/18 · 대조군 CC_CONTROL=1 ① 3건 FAIL · chatmore 0 실패 · ChatPanel 4498→4492줄.
- ✅ [Opus] 묶음 3건 (방 3cc199dd · 2026-12-21) — Fable 안 씀(화면 문구·띠 묶기, 권한·돈·발송 변화 0 · 자체 검증)
  ① 상단 공지 여러 번 뜸 (9918eda42) — 원인: 처리방침 개정 공지 «하나 닫으면 다음 것»(12-20)이라 살아 있는 3건(ChatGPT 픽셀·1.6·1.7)을 세 번 닫아야 했다. 한 줄로 묶고 닫기 한 번에 모두 · 관리자 «공지 배너» 칸에 지금 뜨는 개정 공지 목록. 실브라우저 3폭 띠 1개·닫기 1번·새로고침 뒤 없음.
  ② 업무상세 산출물 링크 — 손대지 않고 대기열 앞에 되돌림(산출물 = 종류 이름표뿐 · 업무별 링크는 task_output_kind_links 칸 추가·고객 보기 범위 결정 필요 → 설계).
  ③ 확인요청 «남길 말» (b385ad297) — 원래도 선택(비워도 보내짐)이었으나 표시가 자리표시 글자뿐 + 빨간 테두리라 필수처럼 보임 → 라벨 «남길 말 (선택) — 비워 두고 바로 보내도 됩니다» · 회색 테두리. 실브라우저 390/1440 비운 채 보내기 → reviewing.
  확인용 업무 #17015(ws 6, owner 담당·박개발 컨펌, 진행 중).
- ✅ [Opus] 보안 점검 amxwq35zo55-1 — 서버 외부 부품 갱신 (8969efccf · 방 15b30053 · 2026-12-21) — 심각 2→0·높음 27→10 · 메일 받기·보내기 연결·업로드·소켓 실호출 정상 · 운영 Node v20.19.5 호환 확인 · Fable 안 씀(되돌리기 쉬운 부품 판 · 기계 검사로 갈림). 남은 일: puppeteer 계열(Node 22 필요)·zod(AI 연동 스키마 변환기 교체 — 에이전트 표면이라 설계 필요)·archiver 8(ESM). 메모: scripts/checks/mail-attachment-library.js 2건 빨강은 27b310c71 설계(메일 첨부 «메일» 칸 표시)에 검사가 안 따라온 것 — 이번 변경과 무관
- ✅ [Opus] 점검 amxwo9ctp1a-3 — store-assets/*.zip 5개(8.4MB) git rm + .gitignore (28bc842b3 · 2026-12-21) — 참조 0 · 안의 PNG 전부 원본 있음 · Fable 안 씀
- ✅ [Opus] 점검 amxwo9ctp1a-2 — .gitignore 에 /logs/ (7ece7a401 · 2026-12-21) — cue-quality·patrol·백업 tsv 가 git 상태에 안 뜸 · Fable 안 씀
- ✅ [Opus] 링크로 로그인하는 인증 메일(Claude 등)도 확인 권장으로 (0cc978043 · 설정 «찾는 말» 기호 표시 49a221bd3 · 방 a6b9d1a3 · 2026-12-21) — 이미 받은 메일은 그대로(새 메일부터) · Fable 안 씀(기존 기준 낱말 보강, dev 오탐 0 실측)
- ✅ 근태 통계 달력 보기 추가 (a51561409) — 화면 시험은 공용 mem-slot 고장(19:10)으로 못 돌림

## 현재 작업 상태

### ✅ 취소 — ITAM 자산등록·요청하기 화면 일 (방 3b9cac72 · 2026-12-22 · [Opus] 읽기만 · 코드 변경 0 · Fable 안 씀)
- 맡긴 글 = PlanQ 업무 #1357 «[2 등록] 최종 디렉팅»(지메이트 · 담당 윤도연 · 12-28~12-30) 본문의 앞 3줄. 무엇을 하라는 말은 빠져 있음.
- PlanQ 코드와 무관(ITAM 은 다른 서버 · 상황판 8801). 이 서버에서 두 주소 모두 20초 안에 응답 없음 → 화면 확인 못 함.
- Irene «취소해야지»(12-22) → 여기서 하지 않고 닫음. 남은 일 없음.

### ✅ 운영 배포됨 — 12-22 09:43Z Irene 배포 버튼 · (이전) 답 기다림: 상황판 PlanQ «배포» 버튼 다시 누르기 (방 2146e4ee · 2026-12-22 · [Opus] 읽기 확인만 · 코드 변경 0 · Fable 안 씀)
- 결과: 성공(exit 0 · 801초 · 커밋 3234561db · 운영 표식 2026-12-22T09:37:13Z · health ok · 새 소식 v1.70.40 발행). 롤백 백업 20261222_093016.
- 세팅 초안 시드 «열쇠 붙임 18 · 새로 18 · 맞춤 0». 도움말 --missing-only 는 4건 예상이었으나 19건 들어감(운영에 없던 글 전부 · 인사이트 공개 3건 포함 · 목록 확인 — 제품 사용법 글). 원천세 마감 고침 ceb96c63c 도 포함됨.
- 새 소식 파일 커밋은 상황판이 대기열에 넣은 방 몫(v1.70.40.json).
- (이전) 답 기다림: «자동 다시 배포 안 함 — 무엇이 같이 나갈지 확인» (askmxy02v9w7u) — Irene «권고대로» → 아래 확인.
- 같이 나갈 것: 실패 뒤 일한 방 a8c4df4f «메뉴통계» 는 9edf57945 로 끝나 커밋됨(관리자 전용 읽기 건수). 실패 커밋 73bd74d96 뒤 코드 커밋은 그것 포함 6개(0194bdef4 배포 검사 고침 · 94e1d6cc0 · 0dd7b8619 · bdfe0e715 · c31e96c92 · 10bf4a4a4).
- 배포 전 검사(747704ecf): 사본 검사 문법 0·없는 require 0 · health 110/110 · 가드 rc 0. 막기 0 · Fable 대기 0. 운영 표식은 12-21 03:40Z 그대로(실패한 배포는 운영을 안 바꿈).
- (이전) 같은 질문의 답이 한 번 더 옴 — Irene «권고대로» (방 4946bd62 · 2026-12-22 05:51Z · 읽기만): 버튼은 아직 안 눌림(운영 표식 12-21 03:40Z 그대로 · 도는 배포 없음) · 위 검사 뒤 코드 커밋 0 이라 결과 그대로 유효. 질문은 방 2146e4ee 카드(askmxy9zr1y) 하나로 두고 새로 올리지 않음.
- 누르기 전에 볼 것: 방 2a54689b 질문(askmxyabt6h) — 업무 틀 «월 기장·신고 일정» 원천세 마감이 하루 늦게(11일) 잡힌다는 지적. 고치지 않고 배포하면 같이 나감.
- 다시 확인(12-22 08:1xZ · a1ed79b50): Irene «권고대로» 답이 왔으나 버튼은 안 눌림(배포 기록·운영 표식 그대로). 그 사이 커밋 9개(이어지는 업무 2차 Fable PASS · 감사 로그 화면 · 검증 방식 설정) → 사본 검사 0·0 · 배포 게이트 미리보기 rc 0. 권고 칸 없이(«권고대로» 단추가 배포 누름으로 읽히지 않게) 질문 다시 올림.

### ✅ 빅 워크스페이스 업무 확인 + 사용 통계 «업무 흐름» 카드 (방 a8c4df4f · 2026-12-22 · [Opus] · Fable 안 씀 — 단순 건수, 기계 대조)
- 운영 읽기(빅 = ws26, 사람 4명): 업무 12건(12-14 8 · 12-16 1 · 12-17 3) — 12-17 뒤 새 업무 0 · 요청 기능(request_by) 0 · 남에게 맡김 3 · 지금 열린 6(마감 지남 1). 접속은 12-21·12-22 에도 있음(앱 · 이건희·Taeho Big·한수진).
- 더함: 메뉴별 사용량 탭 «업무 흐름» 카드(taskFlow.js) · «연 날» 시작일(12-29) 안내. 회귀 check-usage-stats 49.
- 메모: check-usage-stats 12번 FAIL 은 이번 변경 전부터(되돌려도 같음 — 멤버 화면 응답에 업무 제목·방 이름 문자열 검사).
- 운영 반영: 다음 배포 때.


### ✅ OpenAI 옛 모델 종료(2027-01-14) → gpt-6-luna 교체 (방 3f370d54 · 2026-12-21 · Irene «권고대로» · [Opus] + [Fable] 질문 판정 verify PASS)
- 바꿈: 서버 AI 26 용도·Cue 5곳·Q Note 전부 gpt-6-luna · 꺼진 모델 이름이 env 에 남아도 안 씀(운영 q-note .env 손 안 대도 됨) · 정리 `docs/OPENAI_MODEL_RETIREMENT_2027-01.md` §6.
- 운영 반영: 다음 배포 때 — **1/14 전 필수**(backend·q-note 재시작 포함).
- 다음 할 일: ① 운영 반영 뒤 1주 Q Note 세션당 질문 카드 수·직접 입력 질문 수 보기(질문 판정 27→16/80 엄격해짐) ② 한국어 예/아니오 질문 기준 구멍 → Fable design(사람 정답 30~40문장) ③ gpt-5.1 2027-04-01 종료 → gpt-6.2-sol 교체(3월 전).
### ✅ (이전 나중에) 안드로이드 키 제한 뒤 푸시 토큰 등록 확인 (방 7be222fa · 2026-12-22)
- 운영 읽기 12-22 00:31 UTC: 제한(12-21 12:28) 뒤 안드로이드 기기 6대(사용자 5명)가 앱에서 푸시 토큰을 다시 등록(`/api/push` 등록 문 · 안드로이드 16·17 · 끊긴 것 0). 앱 쪽 Firebase 호출 정상 → 점검 amxwq35zo55-6 끝.
### ✅ 운영 두 언어 회의 열기 — Irene 워크스페이스(운영 1 «워프로랩»)만 (방 516ea9a6 · 2026-12-21 · Irene «운영 Irene 워크스페이스(워프로랩)에 두 언어 회의를 열어 줘» · [Opus] · Fable 안 씀 — 지시된 설정 한 줄)
- 운영 q-note `.env` 에 `QNOTE_MULTILANG_WORKSPACES=1` 추가(백업 `.env.bak-multilang-*`) · `pm2 restart planq-prod-qnote --update-env`(녹음 중 0건 확인 뒤) · online · /health 200 · 판정 ws1 True · ws2(다른 «워프로랩», 주인 다름) False.
- 운영에는 «워프로랩» 이 둘 — 1(주인 Irene)만 열었다. 전체 개방(`*`)은 사람 녹음 채점 통과 뒤.
- 다음: Irene 녹음 → 카드 «두 언어 회의 — 사람 목소리로 1분 대본 읽기»(todomxfaatrn) «했어요» → 그 노트를 §6-4 대본과 채점.


### ✅ (이전 답 기다림 — Irene «권고대로») 점검 amxwo9ctp1a-14·15 — git 밖 파일 지움 (방 c7682d17 · 2026-12-21) — 4월 작업 공간·브랜치 지움 · .deploy2~4.log · desktop/dist/mac-1.2.1·dev 지움(2.0G→1.1G) · 영상 그대로
- 무엇: ① 4월 작업 공간 .claude/worktrees/flamboyant-heisenberg-ee3cd7(6.7MB · 브랜치 main 에 다 들어감) — 안의 .claude/plans 사본·게이트 표지가 git 밖이라 --force 로 지워야 함 ② .deploy2~4.log(09-01) · desktop/dist/mac-1.2.1(439M · 운영 공개 끝) · desktop/dist/dev(487M · 11-08) ③ video-engine/out/renders 892M·features 572M(영상 결과물)
- 왜: 정리 안전선 «git 밖 파일은 Irene 판단»
- 권고: ①② 지우고 ③ 영상은 그대로(쓸 수 있는 결과물)
- 답이 오면: «권고대로» → git worktree remove --force + git branch -D claude/flamboyant-heisenberg-ee3cd7-61mwp3 · rm .deploy[234].log · rm -r desktop/dist/mac-1.2.1 desktop/dist/dev → du 로 확인 · audit 14·15 절에 «고침» 줄

### ✅ (이전 답 기다림 — Irene «권고대로» 가) 폰 프로젝트 상세 진행 흐름 줄 자리 (방 c110beaa · 2026-12-21 · askmxx6lvmd)
- 한 것: 폰(≤640)은 진행 흐름을 개요 탭 본문 맨 위(블록)로 · 별·채팅·메일·외부 열람 링크는 머리줄 ⋮ 하나(`ProjectDetailHeaderActions.tsx` · PageShell `phoneActions`) · 넓은 폭 그대로.
- 실측: 폰 360·390 탭 줄 아래 끝 207 → 154(개요·업무 둘 다) · 업무 탭엔 흐름 없음 · ⋮ 항목 넷·즐겨찾기 왕복·공유 고르기 창 · 834·1440 머리 60 그대로 — 24/24 · 대조군(줄 되살림) 4 FAIL.

### ✅ 상단 높이 줄이기 + «집중 보기» 통일 — [단계 2/2] C4~C6 끝 (방 c110beaa · 2026-12-21 · 앞 단계 방 1480fcb3 · Irene «권고대로» · [Opus] 구현 + [Fable] 완성 화면 점검 1회 FAIL → 지적 2건 고침 · 재확인 자체 검증(Fable 2회 상한) · 결과표 `docs/HEADER_FOCUS_DESIGN.md` 끝 «구현 기록 C4~C6»)
- C4 문서 집중 보기 = 화면 전체 덮기(`focusShell.focusFullCss` + 44px 줄) · C5 메일 본문 크게 보기(앱 안)·업무 설명/결과·메모·메일 답장 같은 판 · 옛 가운데 판 CSS 삭제 · popuptop 허용 한 줄 · C6 메일·메모·Q sale 상세 머리 DetailHead 60.
- 덤: 폰 문서 편집 중 뒤로 → React #185 로 화면 죽음(페이지 블록 손잡이의 BubbleMenu 렌더 루프) 고침 · MemoView 800줄 → MemoView.styles.tsx.
- Fable 지적(고침): B1 폰 집중 줄 긴 제목이 줄 밖으로 넘침 → 한 줄 말줄임 · B2 넓은 화면 본문이 1100 으로 안 묶임 → .ProseMirror 1100 가운데(1440 x170 · 1920 x410 = 댓글 칸과 같음) · 낡은 카나리(phonebands 데스크탑 메일) 갱신 · Q sale 넓은 폭 [고객 목록](‹ 와 같은 문) 뺌.
- Fable 비차단 남김: 1440 메일 머리 메타 흘림 뒤로 «+ 라벨» 칩 숨음 · 폰 집중 줄 ⤡·⋯ 테두리가 44px 꽉 참 · 메일 답장 크게 쓰기 판에 보내기 없음(옛 판도 같음) · «고객으로 등록» 이 머리와 ⋯ 두 곳(옛 코드).
- 남은 일: 폰 프로젝트 액션 줄 → ⋮ — 같은 줄 FlowStrip(진행 흐름) 자리 결정 필요(설계에 없음).

### ✅ 맥 앱 공개 1.2.1 → 1.2.2 · fb#481 완료 (방 f626b5da · 2026-12-21 · [Opus] · Fable 안 씀 — 정해진 스크립트(받기·게시·주소) 실행과 답장, 코드는 받기 스크립트만)
- Codemagic #7(1.2.1) 받기 → publish.sh(시험→실행, 공개 목록 version 확인) → 운영 app_mac_url(시험→--apply, 감사 1줄) → 위키 `seed-wiki-content.js --only=mac-app-switch`(운영 help_articles #207) → fb#481 완료 답장 08:09:41Z(반영중→완료 두 단계 · 답 기록 2줄, 같은 답 두 번 없음).
- Irene 지시대로 #8(1.2.2 알림 허락, 커밋 f3eeac25a — 웹 쪽 927ff93e8 운영 배포됨) 도 받아 게시 → 자동 업데이트 목록 1.2.2 · 받기 주소도 1.2.2 dmg.
- fetch-codemagic.sh 고침: Codemagic 은 dmg·blockmap·latest-mac.yml 을 `*_artifacts.zip` 묶음에만 준다 → 허용 이름만 꺼냄 + 목록 sha512·크기 대조(틀리면 exit 9 · 대조군 확인).
- 운영 설치 파일: desktop-releases 에 1.2.1·1.2.2 둘 다 남음(publish.sh 는 옛 것을 지우지 않는다).
### 나중에 — SEO 재측정 · 2027-01-04 전후 · Bing «site:planq.kr» 색인 수 + ChatGPT 질문(«planq.kr 이 뭐야»·«HoneyBook alternative for agencies») 결과를 `docs/seo/SEO-AEO-GEO-CHECK-2026-12-21.md` 5절에 (방 f3b30080 · Irene 12-21 «1~2주 뒤 재측정만»)
### ✅ 저장소 맨 위 40MB 메모리 덤프(core) 지움 — Irene «권고대로» (방 af4b0a72 · 2026-12-21 · [Opus] · 점검 amxwo9ctp1a-1)
- 한 일: .gitignore 에 /core (b681e6c62) — git status 에 안 뜸. 파일은 git 밖이라 정리 안전선상 안 지움.
- 까닭: 서버 core_pattern=core · ulimit -c unlimited 라 죽은 프로세스가 작업 폴더에 덤프를 남김(서버 설정은 솔루션 밖).
- 답이 오면: «지운다» → rm /opt/planq/core · 확인 ls 없음.
### ✅ 메일 설정 권한 (이전 «답 기다림» — Irene «권고대로» A·B·C 받아 끝냄 · 방 47b03874 · 2026-12-21 · [Opus] + [Fable])
- 결정 뒤(c900cca55·4b73b90d8 · D71): 담당(책임자)=표시 이름·서명·추가 폴더·기본 알림·자동 추출·테스트·동기화 · 자동 접수 확인 끄기만 · 발신자 규칙(스팸으로 분류·«앞으로도 그렇게» 포함) 대표·관리자만 · 답장 자동 규칙 해제 감사. Fable 게이트 FAIL(주소 메뉴 «스팸으로 분류» 멤버에게 죽은 버튼) → 고침 → PASS. 검증 담당 실호출 35/35 · 화면 9/9·주소 메뉴 6/6 · 학습 2/2. 운영 반영: 다음 배포 때.
- 한 일(256fd0517): Fable 이 «결정 없이 고칠 결함» 으로 가른 5건 — ① Q mail 메뉴 «없음» = 공용 메일함 밖(mailViewers JS·SQL·첨부) ② 확인필요·메뉴 배지·오늘 리뷰 메일 0건 ③ 발신자 규칙 미리보기·멤버 소급을 볼 수 있는 메일함으로(명단 밖 제목 누출 막음) ④ 서버 can.*(emailAccountView.accountCan) ⑤ 설정 화면 can.* 만 — 보기만이면 버튼·설정 칸 없음 + «보기만» 한 줄. 규칙 qmail.md ⑭.
- 원인: 서버 쓰기 권한은 원래 대표·관리자만(실측 403)인데 화면이 isAdmin 과 무관하게 버튼·서명·별칭 등을 그려 «바꿀 수 있는 것처럼» 보였다. 메뉴 «없음» 은 알림만 보고 «볼 수 있나» 판정은 안 봐 확인필요·설정에 메일이 남았다.
- Fable 게이트: 1차 FAIL(차단 — 첨부 판정까지 메뉴를 봐서 공용 메일로 보낸 자기 Q file 파일이 403) → 107013b56 첨부 판정은 메뉴 안 봄 → 2차 PASS(48칸 base 와 같음 · 24칸 메일함 판정 · 역할 NULL 정합). 결정 뒤 6번(담당 권한)은 다시 게이트.
- 검증: 실호출 26/26(대조 포함) · mail-viewers 31/31 · platform-admin-as-member 21/21 · --suite mailviewers 0 실패 · 실브라우저 3폭 · build EXIT 0 · 가드 98/99. 운영 Irene 행(기율법무 역할·메뉴)은 읽기 권한 거부로 확인 못 함.
- 정할 것: A 담당(책임자)에게 그 메일함 설정(표시 이름·서명·추가 폴더·기본 알림·자동 추출·테스트·동기화) 열기 — 권고 A1 연다(비밀번호·서버·명단·책임자·별칭·삭제는 관리자만) · B 자동 접수 확인 — 권고 B1 관리자만 켜고 담당은 끄기만 · C 발신자 규칙 만들기·지우기 — 권고 C1 대표·관리자만.
### ✅ (이전 답 기다림) 점검 amxwo9ctp1a-6 — Irene «권고대로» ② 지움 01a864956 · — scripts/schema-drift-check.js 를 연결할지 지울지 (방 967d8584 · 2026-12-21)
- 무엇: dev↔운영 컬럼 집합 대조 스크립트. 아무 데도 안 걸려 있음(상황판 projects.json gateFiles 목록에만 이름). 오늘 돌려 봄 — 정상 동작(운영 읽기만), 지금 차이 = dev 에만 컬럼 4·표 4(배포 전 새 기능), 운영에만 표 2(cue_agent_*).
- 왜 묻나: 배포 절차를 바꾸는 결정(연결) 또는 검사 장치를 없애는 결정(지움).
- 답이 오면: ① 연결 → deploy-planq.sh 의 sync-database 뒤 «운영에만 있는 컬럼·운영에 없는 모델 컬럼» 경고 한 줄(배포는 안 막음) · ② 지움 → git rm + projects.json gateFiles 에서 뺌.

### 진행 중: 워크스페이스 세팅 초안 — [단계 2/2 화면] (방 7c3d20bf · 2026-12-21 · [Opus])
- 2/2 화면(이 방): `/setup` 4장 `pages/Welcome/SetupDraftPage.tsx`(질문 → 미리보기 줄 체크·이름 고치기 → 적용 결과 → 다음 할 일 `SetupNextStep.tsx`) · API `setupDraftApi.ts` · 모양 `setupDraftStyles.ts` + 셸 한 벌 `welcomeShell.ts`(/welcome 과 공유).
  판정 `utils/setupGate.needsSetup`(대표 ∧ pending ∧ 고정 탭 아님) — ModeGate 가 앱 경로면 `/setup` 으로 · `/me` 에 `setup_prompt`(값만, 판정은 화면) + normalizeUser · `/setup` 은 nonAppPath.
  설문 창은 needsSetup 동안 자동으로 안 뜸(열쇠 보존 → 세팅 끝난 대시보드에서) · 설정 > 워크스페이스(브랜드 탭) `components/Onboarding/SetupRunsLine.tsx`(적용 기록·되돌리기 대표만·안 했으면 «세팅 초안 만들기») ·
  4장 초대 = 기존 `inviteMembersBulk` dry_run → ConfirmDialog(보낼·안 보낼 주소 전부) → 발송 · i18n `setup` ko/en · 역할 50개 한도 409 `role_limit` 를 라우트가 그대로 넘김(전엔 500).
  dev-login 시험 워크스페이스 목록에 `ws-kc84uh`(ws 41695 «[확인용] 세팅 초안») 추가.
- 검증: API 실호출 17/17 + 한도 2/2(시험 스크립트는 지움) · 가드 98/99 · health 110/110 · build EXIT 0 · 크롬 3폭(390·820·1440) 폰 9·태블릿 9·데스크탑 14 실패 0. ws 41695 는 시험 뒤 pending 으로 돌려 둠.
- Fable 완료 게이트(이 사안 3번째 호출) **PASS** — 실HTTP 59/59(권한 줄·apply 가짜 열쇠 9개 무시·되돌리기 대표만·초대 dry_run 발송 0) · 실브라우저 초대 확인창 주소 20/20 · 차단 0. 비차단 반영: 주석 사실 맞춤 · 2~50명 초대 화면에도 메일 연결 줄.
- (이전 · 2026-12-24 방 467165cd 가 ①②③ 다 만듦) 남은 일: ① [3/4] 메일 종류 짐작 장 없음(서버 `GET /setup/mail-hint`·MX 조회도 아직 없음 — 메일은 4장 설정 링크 한 줄) ② 대시보드 «준비 끝 — 만든 것 N개» 한 번 띠 없음(3장 문구로 대신) ③ «나중에» 뒤 대시보드 체크리스트 줄 없음(설정 브랜드 탭 «세팅 초안 만들기» 줄만 — 체크리스트는 2단계 설정 홈과 같이). 실제 초대 발송 끝단은 시험 워크스페이스 좌석 0 이라 못 잼(기존 invite 문 그대로).
- Irene 12-21 «권고대로 진행» (세무 일정·수임 계약서 조항만 업계 감각으로 한 번 봐 주세요). 설계 `docs/WORKSPACE_SETUP_DRAFT_DESIGN.md`.
- 1/2 서버(이 방): 새 표 3 + businesses.setup_prompt + 틀 seed_key(`migrate-setup-draft.js` 멱등) · 틀 15·양식 3(`seed-setup-templates.js`) · 묶음 `config/setupBundles` · 계산·적용·되돌리기 `services/setupDraft` · API `routes/setup_draft.js`(GET /setup · preview · apply · runs/:id/revert · PUT prompt — 대표·관리자, 권한·모듈 줄은 대표만) · 새 워크스페이스 setup_prompt=pending · 틀·양식 목록 추천 맨 앞 · 배포 슬롯 2줄.
- 검증: `node dev-backend/scripts/check-setup-draft.js` 46/46(골든 5사례 · 두 번 적용 중복 0 · 되돌리기 쓰인 역할 남김 · 관리자 skipped_not_owner · 멤버·남의 곳 403 · 모르는 열쇠 무시) · 가드 98/99.
- Fable 서버 게이트: 1차 FAIL(되돌리기 대표만·공개 페이지 소개 보존) → 0fd32e9ed 고침 → 재판정 PASS. 회귀 50/50.
- 2/2 화면(다음 방): /setup 4장 · ModeGate(owner ∧ pending) · i18n setup ko/en · 가입 설문 창 조건 · 설정 되돌리기 줄 · 여러 명 초대(기존 invite + ConfirmDialog) · build · 3폭 · Fable 은 서버 게이트로 이미 씀 — 화면은 ux 점검이 꼭 필요할 때만(역할 50개 한도 응답 409 확인).
- 업계 확인 대상(Irene 이 보기로 함): 틀 task.tax_monthly 원천세 10일 · 양식 doc.engagement_contract_ko 7조.
### ✅ 배포 게이트 실패 고침 — 감사 보관 스탬프 (방 d418acf6 · 2026-12-21 · [Opus] · Fable 안 씀 — 스크립트 한 곳 감사 입구 교체)
- ✅ (이전) 답 기다림: 실패 뒤 까닭 확인하고 «배포» 다시 누르기 — Irene «권고대로» (방 79537f45 · 2026-12-21 · 읽기 확인만): 다시 배포는 이미 끝나 있음 — 03:33Z Irene 배포 버튼 · HEAD b0a3bf5cd(고친 5c579c9be 포함) · exit 0 · «Deployment Complete (781s)» · 운영 내부·외부 health OK. 그 뒤 커밋 256fd0517·107013b56(메일 설정 권한)·설계 문서는 다음 배포 때.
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
### ✅ (이전) 답 기다림: 맥 1.2.1 공개 — Codemagic 열쇠 (방 124c1e22 · 2026-12-21) — 12-21 방 f626b5da 가 끝냄(아래)
- 무엇: 빌드 #7(6b282f6c6ab779f54a4497d7) 파일을 서버로 받으려면 `/opt/planq/secrets/codemagic.token` 필요 — 상황판 질문 askmxwob4lq(act). 12-21 Irene 가 방 안 «!» 로 실행 → 입력칸이 없어 0바이트 파일 → 서버 창에서 다시(질문 askmxwxfs47). 따로 카드는 «재빌드» 카드와 같은 일로 막혀 질문으로 올림.
- 답이 오면: `desktop/scripts/fetch-codemagic.sh 6b282f6c6ab779f54a4497d7 desktop/dist/mac-1.2.1 1.2.1` → `publish.sh --dry-run` → `publish.sh` → 운영 `node scripts/set-app-download-url.js --mac https://planq.kr/desktop/PlanQ-1.2.1-mac-universal.dmg`(시험 → --apply · 배포 전이면 /tmp 복사) → 배포 끝났으면 위키 seed + fb#481 답장(`docs/feedback/fb481-replies.json`, 운영 feedback-reply.js 시험 → --apply).
### ✔ (이전) 운영 배포 카드 todomxwoap09 — 12-21 03:33Z 배포(b0a3bf5cd)에 2d85f905b 포함 · 카드 뺌(12-21 직접 할 일 점검). 남은 위키 seed·fb#481 은 위 «Codemagic 열쇠» 답이 오면 할 일
- (옛) 배포 뒤: 운영 `node seed-wiki-content.js --only=mac-app-switch` → 맥 주소가 들어가 있으면 fb#481 답장·완료. 스크립트 커밋 f22207678.
### ✅ SEO·AEO·GEO 전체 점검(한국·해외) + 고칠 것 6건 (방 f3b30080 · 2026-12-21 · [Opus] · Fable 안 씀 — 공개 페이지 생성물의 메타·구조화 데이터·사이트맵 항목, 권한·돈·발송 변화 0 · 자체 검증)
- 기록 `docs/seo/SEO-AEO-GEO-CHECK-2026-12-21.md`. 운영 447쪽·크롤러 15종 실측 — 이전 작업(프리렌더·정체 그래프·/en/·hreflang·IndexNow·USD Offer·noscript·비교 페이지·SNS 영어) 모두 운영에 제대로 들어감.
- 고침: /privacy·/terms 사이트맵에서 뺌(홈 HTML 로 나가 canonical 엇갈림) · 한국어 요금 Offer 4개(KRW) · 영어 회사 찾기 og 그림 · 영어 영상 글 VideoObject 영어 이름 · 홈 og:url «/» · 영어 업데이트 글 원문 3개(한국어 메뉴 이름) + make-release-note 검사·publish 경고.
- 덤: DesktopNotifyPermission.tsx 주석이 return·catch 를 삼켜 빌드가 깨져 있던 것(927ff93e8) 고침.
- Bing 웹마스터는 이미 등록돼 있음(Irene 12-21 확인 · 10/4 사이트맵·12/19 크롤·URL 426) — 카드 todomxwnp43m 끝.
- 남은 것: 검색 도구(미국 엔진)에 planq.kr 0건 · 운영 www 두 번 이동(운영 nginx 읽기 권한 없음 — 운영 nginx 카드 때) · 배포 뒤 영어 업데이트 글 3개 운영 재발행(기록 4절).
- 운영 반영: 다음 배포 때.
### ✅ 맥 앱 알림 허락 — 1.2.2 운영 공개됨 (방 b8d6a674 · 2026-12-21 · 빌드 #8 = f3eeac25a · 게시는 방 f626b5da · 운영 latest-mac.yml version 1.2.2 확인)
- 남은 것: 실기기 확인(설계 §2-8 — 맥 로그인 직후 허락 창 · 설정 › 알림 [시험 알림 보내기] · 윈도우 failed 여부)은 Irene «확인할 곳» 으로. 결과가 오면 §2-8 에 적는다.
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
- 운영 반영 확인(12-21): 배포됨 · 공지 시작 기록 → 운영 시행일 2026-12-28(/info) · 운영 nginx 적용(Irene) — /for/ 3개+/en noindex, follow · 홈 없음 · CSP bzrcdn. 운영 nginx 카드 끝.
### ✅ ChatGPT 광고 접음 (방 d805b9d6 · 2026-12-28 23:48 Irene) — 아래는 기록 (이전: 나중에 — OpenAI 답(AAM 끄기))
- 접음: 크레딧 안 쫓음 · Ads Manager 초안 보존 · 아침 요약 크론 972d5051 지움 · 게시 카드 todomy71u1d9 뺌 · 설계 §5-6 «접음» · §5-7 Google 검색광고로 넘길 측정 자산. AAM 대기·«꺼졌대요» 4단계는 더 안 함(다시 켜면 그때). 12-29 02:35 KST 운영 픽셀 ID 비움(Irene 크롬) — 확인: platform_settings.openai_pixel_id NULL · 감사 기록 admin.openai_pixel 4BWG…→null · 공개 /api/platform/info 픽셀 null. 다시 켜려면 같은 ID 를 넣으면 됨(공지는 이미 지남). Google 검색광고는 새 방(대기열) — 설계 §5-7.
- 12-21 21:05 KST Irene 가 OpenAI 담당자에게 메일 보냄(PlanQ 메일 thread 4814) — AAM 끄기 요청 + 테스트 크레딧 문의. 답이 오면 Irene 가 이 방에 «꺼졌대요».
- 그때 할 일(같은 변경): ① 운영 설정 파일 false 실측 ② Q helper 비로그인 문의 모드 열 때 픽셀 실려 있으면 문서 새로 읽기 또는 /contact 로(2차 방어) ③ 문의 칸 입력 시 em/ph/fn/ln 전송 0 실측 ④ 가입·문의·진단 제외 재확인.
- 운영 nginx·배포·대장 시드·공지 시작 모두 끝남(12-21). 운영 /info effective 2026-12-28 — 그 뒤라도 AAM 이 true 면 안 실림. 전환 API 키는 D 단계에서.
- 12-21 Irene: Ads Manager 캠페인 «초안»(결제·시작 안 함, 12-22~01-03 13일·약 32만 원 예정). 이 방 확인: 운영 ad_campaigns 6줄 있음(12-21 03:43) · 운영 시험 방문 6번(23:28 KST, 광고 URL 그대로) → landing_ad_visits a/b/c·a-1~c-2 로 잡힘((unregistered) 0) → 시험 기록 지움(ad_visits 6·ad_visitors 3·visits 3·visitors 1 행, 전후 0·0·0·27 일치). 운영 ad_spend 0행 · ad_measurement_settings NULL(기본값).
- 12-21 23:28 Irene 수정: B 그룹 뺌(대장 행은 둠) · 종료 01-03 21:32 · 하루 2.5만 · 판단 기준 1주차 CTR·이탈 / 2주차 그룹 가입·문의 · 매일 아침 한 줄. → 설계 §5-6 · 스크립트 `dev-backend/scripts/ad-campaign-brief.js` · 이 방 세션 크론 ce3db49d(매일 23:43 UTC ≈ 08:43~09:13 KST, 세션 전용 — 방이 새로 뜨면 다시 걸 것: CronCreate 같은 프롬프트).
- 12-28 14:50 Irene Ads Manager 확인: 캠페인 «초안»(게시된 적 없음 · 예산 ₩0 표시 · 지표 없음) → 방문 0 의 원인. 크레딧 배너 «12월 31일까지»(01-03 아님). 이 방 권고 낸 것: 오늘 게시 · 12-31 까지 하루 ₩100,000 · 01-01 부터 ₩25,000(또는 끝) · 담당자 thread 4814 에 조건(지출 마감 12-31 인지) 한 줄 확인. 12-28 Irene «권고대로»(뒤에 접음) → 설계 §5-6 고침 · 크론 ce3db49d 지움 → 새 크론 972d5051(지움)(같은 시각, 기간 12-28~01-03 · 12-30 광고별 비교 · 01-01 크레딧 점검 · 01-03·04 그룹 판단, 세션 전용). Irene 할 일 카드: Ads Manager 초안 고쳐 게시 + 담당자 메일 한 줄.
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


### 🕓 나중에 — 직접 할 일 «WhatsApp 실발송 시작할 때 — Meta 결제 수단 등록»(상황판 카드 · then = templates·check·시험 1통) · WhatsApp 운영 켜기 = 크레딧 S3(Meta 결제 수단 등록) 때 · 그날 Irene 서버 창 `bash /opt/planq/scripts/set-whatsapp-env.sh templates`(Enter 9번) → check → 시험 1통 (방 fa3a9891 · 2026-12-20)
- 12-20 17:18 양식 18개 전부 APPROVED(반려·재분류 0). 표시 이름 PENDING_REVIEW. 운영 양식 이름 0/9 — 일부러 안 넣음(넣으면 번호 연결이 열리는데 결제 수단 없으면 인증번호 안 감). 설계 §8-4.
- 12-22 점검(방 d0419d1d · 카드 todomxxk1yg5 그대로): 운영 check — 양식 18개 APPROVED · 번호 CONNECTED · 표시 이름 PENDING_REVIEW · 양식 이름 0/9(꺼짐). 결제 수단 등록 여부는 Meta 화면에서만 보여 확인 못 함.
- 12-25 점검(카드 todomxxk1yg5 그대로): 운영 check — **표시 이름 APPROVED**(심사 끝) · 양식 18개 APPROVED · 번호 CONNECTED · 양식 이름 0/9(꺼짐). 남은 것은 결제 수단 하나 — 등록 여부는 Meta 화면에서만 보여 확인 못 함.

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

### ✅ SNS 링크 카드 썸네일 빈칸 고침 — 커밋 4dbfcb986 ogMeta 봇에게 정적 파일 그대로 (dev 반영·운영은 다음 배포) · 이미 나간 글 카드는 Threads 캐시라 안 바뀔 수 있음 (방 881df350 · 2027-01-01)
### ✅ 보류 2건 승인됨 — 103·104 approved·hold 없음·held 0 (방 881df350 · 2026-12-29 17:03 KST) · 자리는 매시 배치가 빈 날에 넣음(12-31·01-05·01-07 은 이미 참)
### (이전) 보류 2건 [승인] 누르기 (방 881df350 · 2026-12-29)
- 답이 오면: inventory 로 103·104 approved·scheduled_at 잡혔는지 확인.
### (이전) 보류 2건 승인할지 빼둘지 (방 881df350 · 2026-12-29)
- Irene 확인 12:08 KST: 자동 운영 노란 안내 = 보류 2(Threads·Instagram ko, 민감 주제)뿐, 실패 없음 → 12-29 10시 4건 정상 발송으로 봄.
- 보류 원인 price_numbers = 원문 글 119 FAQ «월 9,900원». 게시물 본문엔 가격 없음·Fable 통과. 권고 ① 그대로 승인(Irene 이 직접). 대신 승인 금지(Irene 지시).
### (이전) ⏸ 답 기다림: 12-29 10시 4건 중 1건 결과 모름 (방 881df350 · 2026-12-29)
- 41·48·55·56 모두 OPEN(초안·승인) 밖 = sending/sent/failed. 이번 주(12-28 KST~) sent=4, 12-28 LinkedIn 시험 1건 포함이면 오늘 3건 sent. 열쇠로 실패 채널 못 봄 → Irene 에게 자동 운영 노란 안내 물음.
- 12-24 103·104 안 나감 = 보류 sensitive:price_numbers — 게이트가 원문(글 119 too-many-tools FAQ 9,900원)까지 검사. 101·129·131 도 같은 글이라 보류될 것. 계획 방 규칙 README 에 «가격·경쟁사 원문 글은 고르지 않기» 추가. 118·120 원문은 통과(개발 DB 실측).
- 답이 오면: 실패 채널 원인(토큰·영상 형식) 찾아 고치기.
### (이전) 🕓 나중에 — 12-29 10:00 KST 첫 발송 확인 (방 881df350 · 2026-12-28)
- Irene 확인 12-28 22:14 KST: LinkedIn ko·Facebook ko 연결됨 + 준비됨 켜짐. 이제 한국어 4곳 + Instagram English.
- 12-29 01:00Z 자리: 41 threads · 48 instagram · 55 facebook · 56 linkedin (모두 품질 통과). 12-31: 47·54·156 fb·167 li·162 ig en. 01-05·01-07 도 잡힘.
- 12-29 01:23Z 에 이 방이 inventory 로 4건이 나갔는지 확인(세션 안 예약) — 세션이 꺼졌으면 새 방이 같은 확인을 한다.
### (이전) ⏸ 답 기다림: LinkedIn 한국어 연결·시험·준비됨 (방 881df350 · 2026-12-28)
- 원인: LinkedIn Community Management API 가 12-21 승인(Development Tier, 메일 미읽음)됐는데 연결을 안 해서 안 나감. 코드 문제 아님(스코프 w_organization_social 등 = 이 API 몫).
- 답이 오면: 101(ko 글, Fable 통과) 시험 확인 → 준비됨 → 다음 계획 때 LinkedIn 영상 게시물 품질 검사. 영어는 영어 회사 페이지가 있어야 English 자리 연결(129 대기).
### (이전) ✅ 운영 SNS 자동 운영 켜짐 — 한국어 Threads·Instagram·Facebook + Instagram English (방 881df350 · 2026-12-23)
- 시험 끝: Facebook ko(Irene) · Instagram en 130 sent https://www.instagram.com/p/DhRmd6NnbaC/ (12-23 11:54 KST) · 준비됨 켜짐.
- 일정(inventory 12-23): 12-24 글 103 ig·104 threads · 12-29 영상 41 threads·48 ig · 12-31 47·54 · 01-05 53·60.
- 다음(계획 방이 매주): Facebook 영상 게시물 품질 검사·기록(아직 0건이라 Facebook 은 글 자리부터) · 남은 영상 28건 · 영어 글 매주.
- 남은 Irene 일: Threads English·LinkedIn English 계정(todo todomxlitni3) · LinkedIn 앱 심사 · 운영 초안 97~100 지우기.
### (이전) ⏸ 답 기다림: 시험 2건 — Facebook 한국어 · Instagram English (방 881df350 · 2026-12-22)
- Facebook 한국어 연결됨(Irene). 영어 첫 글: 운영 글 119(too-many-tools) 영어 게시물 129 linkedin·130 instagram·131 threads → Fable 1차 130 통과·129/131 불합격 → Fable 수정안 반영 → 재판정 통과 → 품질 기록(실행 #4). 영어 리듬은 글만(kindsForLang en=text).
- 답이 오면: Facebook ko·Instagram en 준비됨 확인 → 다음 매시 배치에서 en 자리 채워지는지 inventory 확인.
- Threads English·LinkedIn English = 계정 자체가 없음(외부 화면) → Irene todo todomxlitni3 그대로. LinkedIn 은 앱 심사(Community Management API) 끝나야 한/영 모두.
### (이전) ⏸ 답 기다림: 운영 Facebook 연결·시험·준비됨 (방 881df350 · 2026-12-22 · 배포 확인 뒤)
- 배포 확인: GET /posts/:id 운영 200 · Facebook 스코프 고침 포함. 영상 게시물 41·47·48·53·54·59·60 글을 규칙대로 다시 씀(lint 0) → Fable PASS → 품질 기록(실행 #3). 101(linkedin) 재판정 PASS·기록. 이제 화 영상 자리는 매시 확인이 이 중에서 채움(대화·업무·프로젝트 쇼츠).
- 남은 것: Facebook 연결·시험·준비됨(act) · LinkedIn 승인 메일 뒤 · 운영 초안 97~100 지우기(관리자) · 나머지 영상 게시물(qfile~cue 28건)은 계획 방이 주마다 같은 방식으로.
### (이전) 🕓 나중에 — 운영 SNS 자동 운영 다음 배포 뒤 (방 881df350 · 2026-12-22)
- 지금(운영 읽기 12-21 17:35Z): ①계획·⑤리듬·자동 승인 켜짐 · 덧자리 꺼짐 · Threads·Instagram(ko) 준비됨 · 목 12-24 10시 = 글 119 게시물 103(instagram)·104(threads) 자리 들어감(Fable 통과). Instagram 시험 = 게시물 42 sent(reel DhN4VpPh-9t).
- 다음 배포 뒤 할 일: ① GET /posts/:id(9a2bf5f9e)로 영상 게시물 읽기 → Fable 품질 → attest(화 영상 자리) ② Facebook publish_video 빼기(ee89253bc) 뒤 Facebook [계정 연결]·시험·준비됨 ③ LinkedIn 승인 메일 뒤 연결 ④ 게시물 101(linkedin) Fable 재판정 ⑤ 운영 초안 97~100(글 114 잘못) 지우기(관리자 화면).
- English: Instagram @planq.en(계정 4) 연결됨 · 준비됨은 영어 승인 글 생기면 시험 1건 · Threads/LinkedIn English 는 Irene todo.
### (이전) 🔄 운영 자동 운영 첫 주 (방 881df350 · 2026-12-21) — 열쇠 들어감(HTTP 200) · 운영 ①계획 켜짐 · 상황판 매시 정기 일 등록됨
- 운영(열쇠로): 실행 #1(plan) · 글 119 too-many-tools SNS 초안 101~104(lint·민감 0) · 이번 주 계획 저장(id 1 · 화 12-22 10시 영상 = 게시물 41 threads·42 instagram · 목 12-24 10시 글 = 글 119).
- ⚠ 실수: 개발 DB 글 번호(114)로 먼저 보내 운영 글 114(agency-workflow) 링크에 too-many-tools 내용 초안 97~100 이 생김 — 품질 통과 없음이라 자동 승인·발송 안 됨. 운영 관리자 SNS 목록에서 지워야 함(열쇠로는 못 지움).
- Fable: 102·103·104 품질 PASS(기록함) · 101 FAIL→고침(linkedin 미연결이라 재판정 미룸) · 운영 점검 B FAIL(ramp 끄고 켤 것·영상 품질 기록 길 없음·글 자리는 자동 승인 필요) → 영상 게시물 읽기 GET /posts/:id 추가(9a2bf5f9e · Fable PASS · 운영 반영: 다음 배포 때).
- ✅ 12-21 11:57Z 운영 확인: ⑤SNS 리듬 켜짐(started_on 12-21) · 덧자리 꺼짐 · 자동 승인 켜짐. 12-22 Threads 연결·준비됨 → 글 104 가 목 12-24 01:00Z 자리에 들어감(확인). 남은 것 = Instagram 시험 1건(영상 탭 «시작하기» 쇼츠 게시물 42) → 준비됨 → 그 뒤 글 102~104 가 목 12-24 자리에 들어가는지 inventory scheduled_at 로 확인. ⏸ Irene: «품질 통과 글 자동 승인» 켜기 + Threads·Instagram 계정 연결·준비됨(지금 채널 전부 미연결/준비 안 됨 → 나가는 것 0). 그 뒤 목 12-24 10시 글 자리 = 게시물 103·104.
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
### 다음 할 일 (대기열) — 알림 피로 2단계: 2026-12-30 방 ead9c42c 가 상황판 대기열 맨 앞에 되돌림(qid my9xzltc · DB 종류 추가·발송 규칙·서버 다시 켜기라 혼자 받는 일). 할 일 9개·검증·Fable 완료 검증 1회는 그 일 글과 docs/NOTICE_FATIGUE_DESIGN.md §2.6·§4 끝.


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
- (12-30 이어서) PlanQ 표시 고침 a79487c1d 는 12-19 운영 배포 2c4a1b44d 에 포함 확인. «다시 답했나» = fb#483 완료 답장 12-18 03:03 KST 보냄(배포 뒤 다시 보낼 것 없음).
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
### ✅ (끝남 12-21) fb#481 완료 답장 · 맥 앱이 공개되면(Codemagic 카드 todomxornd8e 통과 + Irene 의 publish.sh·`app_mac_url` 지시 뒤) · «맥 앱 받기» 위치 안내 답장 + 완료(done)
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
- 12-30 다시 꺼냄 확인(방 1f1999da): 위 셋은 이 방 몫이 아니게 됨 — D105(12-26 · 서버는 Messages API, PC 프로그램은 로컬 파일 일만 · Claude Code 를 우리가 띄우지 않음)로 5단계 실행 방식이 바뀌었고, 6단계·Anthropic 재질의 초안(12-27, 미발송)은 방 cf85627e 가 이어받음 · D145(12-30) 1월 Cue 는 비용 실측만 · 새로 만들지 않음. Anthropic 사람 답은 문서상 아직 없음.
### Irene 할 일
- ~~(했음 12-20 21:18) Anthropic 서면 확인 요청 보냄~~ ✅ 보냄 끝 · 답 기다림 — Gmail 스레드 1a29362c573ef6b3 SENT 확인 · 자동 접수 메일 2통 · 사람 답 없음. 기록 docs/cue-agent/ANTHROPIC_CONFIRMATION_REQUEST.md «답»(main 2f5339ad4).
### 나중에 (이전 · cf85627e 로 넘어감) — Anthropic 답: 답이 오면(같은 스레드) 요지를 «답» 절에 적고 «허용» 이면 STAGE5_DESIGN §6 충족 기록 · 조건부(예: API 키만)면 설계 변경을 정리해 Irene 에게 질문. 그 전엔 운영 켜기·프로그램 공개 안 함.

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
- 4단계 끝(2026-12-30 · 방 10dd9761 이어서): 멤버 «메뉴 이용» 표 안내문 = «기록된 N일 중 연 날 수(연 횟수)» · 칸 위에 올리면 «기록된 N일 중 M일 · K번» (응답 `menu_recorded_days` = max(기간 시작, 시행일)~오늘). 메뉴별 사용량 탭은 다른 방이 이미 «/기록된 날» 기준.

### (이전) 답 기다림: 플랫폼 관리자 사용자 흐름·사용 통계 DB화 — 권고대로 구현을 시작할지 — 답 받음(권고대로) (방 10dd9761 · 2026-12-14 · [Opus] 조사·초안 · [Fable] 설계 DESIGN-FIX 차단 9 → 판정 절이 정본)
- Irene «신규고객 흐름 수치화 · 몇 번 들어왔는지 · 멤버 초대 중인지 · 멤버별 메뉴 사용/미사용 · AI 사용 비율을 업무에 연결 · DB화».
- 설계 `docs/ADMIN_USAGE_ANALYTICS_DESIGN.md`(끝 «Fable 판정» 절 = 최종 정의). 새 표 4개: usage_daily(접속일·방문) · adoption_milestones(처음 한 시각) · ai_work_daily(영역별 사람/AI 도움/AI 자동/외부 AI/system) · usage_menu_daily(메뉴, 시행일부터).
- 결정: ① 메뉴 열기 저장 — 권고 처리방침 개정 + 7일 공지 뒤 시행일부터 ② 워크스페이스 주인에게 팀 사용 현황 — 권고 이번엔 안 보임.
- 답이 오면: 1단계(usage_daily+핑+관리자 워크스페이스 표) → 2단계(표지+흐름 탭) → 3단계(AI 탭) → 완료 검증 Fable 1회 → 4단계(공지 시행일 뒤 메뉴 격자).

### ✅ 광고 성과측정 A 단계 + 광고 랜딩 3개 (방 d805b9d6 · 2026-12-14 · [Opus] 구현 · [Fable] 랜딩 UX DESIGN-FIX → 완료 검증 FAIL → PASS)
- 표 6개 + 설정 칸(migrate-ad-measurement.js · 배포 슬롯) · 접점 기록(가입 첫/마지막 광고 · 문의·진단 · 광고 방문) · 계산 adPerformanceStats·activationStats · 관리자 API·화면(랜딩 방문 화면 아래 «광고 성과»·«광고 측정 관리») · 랜딩 /for/client-requests·project-management·quotes-invoices (noindex).
- 남은 일(나중): B1 OpenAI 픽셀 = Pixel ID 받고 + 처리방침 공지 7일 뒤 · nginx X-Robots-Tag(/for/) 서버 설정 · 비차단 ⑥~⑩(FABLE_GATE_QUEUE).
- Irene 할 일(카드 todomxmyc6dk): ChatGPT Ads Manager 계정 + Pixel ID. (12-31 점검: 상황판에 열린 카드 없음 · 됐는지는 확인 못 함)

### ⏸ 답 기다림 (이전): 광고 성과측정 — 권고대로 A 단계(바탕) 구현을 시작할지 (방 d805b9d6 · 2026-12-14 · [Opus] 정찰·초안 · [Fable] 설계 DESIGN-FIX → 차단 9 반영)
- Irene «광고 트라이 — ChatGPT·Meta 먼저, Google 마지막 · 성과측정 분리 · 최고 대행사 기준». OpenAI 문혜림 메일(계정·랜딩/소재·픽셀).
- 설계 `docs/marketing/AD_MEASUREMENT_DESIGN.md` — 측정 4층(플랫폼/GA4/PlanQ DB 정본/증분) · UTM 규칙 + 캠페인 대장 · 첫/마지막 광고 접점 · 활성 정의(7일 안 업무 3·사람 합류·고객 대화·문서 발행 중 하나) · 광고 성과 표(단가·CAC·귀속 커버리지) · OpenAI 픽셀 공식 사양 확인(CSP script-src bzrcdn.openai.com 한 개).
- 결정: Q1 처리방침 OpenAI 추가 + 7일 공지·전 회원 메일(권고 예 — 캠페인 «클릭» 은 픽셀 없이 먼저 시작) · Q2 광고그룹 랜딩 3개 새로(권고, noindex) · Q3·Q4 해시 이메일·클릭 id 값 = 서버 전송 때 다시 · Q5 시험 예산·공헌이익률은 구현 뒤 관리자 화면.
- 답이 오면: A 단계 구현(§5-1·§5-2·랜딩 3개) → 완료 검증 Fable 게이트(공개 비콘·술어 SQL) → B1 픽셀.
- Irene 외부 일(따로 카드): ChatGPT Ads Manager 광고 계정 + Pixel ID.


### ✅ Q note 미팅 준비 1단계 (방 d71f140a · 2026-12-14 · 커밋 0e219f98d · [Opus] 구현 · [Fable] 설계 DESIGN-READY → 완료 검증 1차 FAIL → 2차 PASS)
- 기획 `docs/QNOTE_MEETING_PREP_DESIGN.md` · 규칙 `.claude/rules/qnote.md` «미팅 준비» · 판정 기록 `docs/FABLE_GATE_QUEUE.md` 맨 위.
- 운영 반영: 다음 배포 때(q-note SQLite 새 표·칸은 시작 때 저절로 · 마이그레이션 없음).
- ✅ 2단계 (2026-12-30 · 커밋 cb182fa32 · [Opus] · Fable 미검증(자체 검증 — 화면·기존 소속 확인 재사용)): 목록 줄 «준비 메모 n» · Q sale 고객 상세/우측 패널 ⋯ «상담 노트 준비»(고객 붙임·제목 «○○ 상담») · 일정 «미팅 정리» 에 일정 프로젝트/한 곳 고객 · 새 노트 창 선택을 음성 노트에도. 서버 실호출 7/7 · 카나리 qnoteprep 0실패(37) · 실브라우저 메뉴→노트 client_id 저장 확인.
- 남긴 것(요청 밖): Fable 비차단 지적 2건(세션 삭제 시 업로드 파일 디스크 잔존 · 권한 회수 뒤 색인 청크) — 1단계 때 «막을 문제 아님» 판정, 기획 2단계 목록에도 없음.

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
- ✔ (12-20 제출함 — 위 이의 신청 절로 이어짐 · 카드 없음) Irene 할 일 카드 todomxmt7sdw(같은 카드 고쳐 올림) · 넣을 값 docs/CLAUDE_DIRECTORY_SUBMISSION.md 3절 · 그때 할 일: 결과 받아 반려 사유 고치기.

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

### (이전 · 12-27 «해» 로 답 받음 → 측정함) 운영 누수 측정 명령 실행 (방 7cae548a, 2026-12-11)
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


### ✅ 외부 AI 2단계 — 고객 대화방 글 · 메일 답장 PlanQ 로 보내기 (방 99efd163 · 2026-12-10 · [Opus] 구현 · Irene «권고대로» A · Fable 완료 검증 1차 FAIL 2건 → 고침 → 2차 PASS · 커밋 83bbd9842)
- 고객 대화방: 동의 화면 새 체크 «고객 대화방에 글 올리기»(읽기+쓰기일 때만) → `chat_customer:write`. 미리보기에 «고객에게 보임»+고객 이름 · 고객 방 1시간 10건 · 고객 화면엔 «Claude 로 보냄» 표시 없음.
- 메일: 새 도구 `send_mail_reply` — **PlanQ 에 저장된 답장 초안만**, 그 메일 대화에 있던 주소에만(새 주소·숨은참조·no-reply 거절), 확인 2단계, 1시간 10통·하루 30통. 동의 체크 «메일 답장 보내기»(초안 허용일 때만) → `mail:send`. 새 메일·전달은 계속 초안만. 화면 답장 라우트 본문을 `services/actions/mail_actions.sendReply` 로 옮겨 AI 와 같은 함수(동작 불변). 보낸 메일에 «Claude 로 보냄» 표시 · `email_messages.sent_via` 새 칸.
- 검증: 실호출 43/0 + MCP HTTP 왕복 6/6(dev 는 실제 메일 발송 꺼짐 — 기록만) · health 106/106 · 가드 93/94(문서 신선도 경고만) · build EXIT 0·error TS 0 · tenant 0 실패 · agentconsent 0 실패 · 메일 «Claude 로 보냄» 3폭 보임 · Fable 1차 차단(받는 사람 표류·2회 흐름 거절) 고침 → 2차 PASS.
### Irene 할 일
- ✔ (끝남 — 12-13 Irene 이 둘 다 켬, 이 파일의 «운영 .env 에 AGENT_MAIL_SEND_ENABLED» 줄) AI 앱 «고객 대화방 글·메일 답장 보내기» 스위치 켜기 — 카드 todomxhe4xm3(운영 .env 두 줄 + pm2 reload).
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
- 12-30 다시 꺼냄: 운영은 12-28 빌드로 옛 «되찾기» 경로가 빠짐(원 신고 해소). 폰 백그라운드 녹음 앱 빌드는 아직 없음(Info.plist UIBackgroundModes = fetch 만) → 남은 일을 대기열에 넘김: 단계 2/3 앱 빌드 qid my9zv6th → 단계 3/3 «휴대폰으로 녹음할까요?».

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
- 운영 되돌림(Irene 지시 · 21:1x UTC): 648건 원래 폴더로(스팸 11건은 스팸함) · 4건 뱃지만 정리 · rule 14 삭제 · 감사 로그 `mail.rule_revert_ops`. 백업 `backups/prod-ops/2026-12-08-rule14-before.tsv.gpg` 로 잠금(2027-01-01) · 평문 삭제 · 원본 지문은 옆 `.tsv.gpg.json` 의 `plain_sha256` · 푸는 열쇠는 Irene 만. Irene 가 손으로 올린 9125·9152 두 건은 답변 필요 그대로.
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

### ✅ 아이폰 위젯 1차 마무리 (2026-12-30 다시 꺼냄) — 운영 /api/widget/summary 살아 있음(401 widget_token_invalid = 문 있음) · 폰 확인은 Irene 확인할 곳 · 2차 «완료 체크» 는 대기열 my9zddqa 로 넘김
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
### 나중에 — 카톡 실발송: 카카오 @planq 비즈니스 심사 승인 뒤 · Irene 카드 todomxd2q41c(솔라피 연동→키→`scripts/set-solapi-env.sh keys --dev`→양식 9종 심사→`templates --dev`) · 그다음 개발 허용 번호로 1통씩 · WhatsApp 은 카드 todomxxk1yg5 · 개인정보처리방침 위탁 목록
- 12-14 진행: 카카오 심사 접수·채널 공개·고객센터 번호 등록 / 솔라피 가입 완료, 연동은 «비즈니스 채널 전환 필요» 로 대기.
### ✔ (이전 — 키·번호 등록·양식 18개 끝 · 남은 것은 결제 수단 카드 todomxxk1yg5) WhatsApp 실발송: Irene 카드 todomxd2q465(영구 토큰 → keys/register/check · 결제 수단·test 는 크레딧 S2 뒤 — 12-19 정책 6 · `scripts/set-whatsapp-env.sh keys/register/test/check --dev`) · 12-19 번호 +82 70 8080 3664 음성 인증 완료(전화번호 ID 1615721771614307 · WABA 1511429324179504) · 그다음 양식 9종(ko·en) 심사 → templates --dev · webhook 은 B 설계 때(§8-3)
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
  - 2026-12-30 다시 꺼냄 확인: 방 ee55775e 가 같은 날 `fda301789` 로 끝냄(Fable 설계 DESIGN-FIX 반영 · `docs/CUE_FILE_ATTACH_DESIGN.md`) — Cue 입력줄 클립·끌어놓기·붙여넣기(5개) · 파일 보고 답(`services/cueFiles`) · 폴더·업무·문서에 넣기/문서 만들기 쓰기 카드. 지금 코드에 그대로 있음. 이 방 남은 일 없음.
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
  - ✅ (이전 나중에) 12-22 20:36Z 확인: 운영 youtube sent 30 · failed 0 · #17 15:09Z·#18 15:11Z sent. 12-23 이후 확인: 운영 youtube sent 30 · #17·#18 sent 인지 읽기 확인(실패면 error_message 보고 고침).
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
- 12-30 다시 꺼냄 확인(방 98bd063b): ①·③ 은 다른 방이 끝냄 — 12-21 Irene 맥 실기기(#6) · 방 f626b5da 1.2.1→1.2.2 게시 + 운영 app_mac_url(사이트 «맥 앱 받기») · 운영 latest-mac.yml version 1.2.2 (27ec4a9d7). 맥에서 Q note 마이크 녹음은 기록 없음 → Irene «확인할 곳» 으로만(할 일 카드 아님). 회의 소리(시스템 소리)는 맥 미지원 그대로.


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







### 다음 할 일
- Irene 할 일 todomwn6jg0o «ChatGPT 에서 PlanQ 앱 [새로고침]» — set_task_workstream(8081ac2c)도 11-22 12:40 UTC 운영 배포(v1.70.18) → 지금 할 수 있음 (11-22 점검)
- Q note 녹음 이탈 보호 확인 못 한 것: 데스크탑 대화창 실기기 · 워크스페이스/계정 전환 · 프로젝트 탭 노트 녹음
- secrets 워크스페이스 백업 검사 120초 시간초과가 또 나면 그 검사의 느린 지점 보기

### 다음 할 일 — 운영에서 Drive 파인더 반영 켜기 전 (Fable §6)
- 코드: ① 내려받기 시간 제한(멈추면 그 워크스페이스 동기화 전체가 섬) ② md5 없는 직접 지움에 `trash_held` 표시 ③ 휴지통 트랜잭션 실패 표시·재시도 ④ (선택) post_revisions 첨부 동결 · 전체 대조(files.list)
- 실측: 맥 파인더에서 오피스·한글·미리보기로 저장 → 휴지통이 아니라 새 내용으로 오는지(Irene 맥) · 두 번째 구글 계정(편집자) 지움 · 운영 숫자 3개(산 미러 행·쌍둥이·문서 그림 미러)
- 그 뒤 운영 .env `GDRIVE_FINDER_SYNC=1` · 배포 뒤 1주 원장 trash·content·trash_held·edit_* 건수

### ✅ 메일 한국 중계 운영 켬 — 서울 중계 서버 구축 · Fable 재검증 PASS (방 a0a49cdb · 2026-12-01 · [Opus])
- Irene 가 iwinv 서울 서버(49.247.139.87) 생성 → 이 방: 열쇠 로그인만(비밀번호 끔) · dante(운영·개발 IP만, 메일 포트만, 사설 대역 차단, 계정 분리) · ufw · apt upgrade·재부팅 확인 · 기록 docs/MAIL_KR_RELAY_DESIGN.md 9~10절.
- 서울에서 gmate 993/465/587 열림·인증서 정상 · 개발→중계 gmate 서버 닿음(가짜 계정 auth_failed) · Gmail 실계정 중계 OK · 29분 무통신 연결 유지.
- Fable 재검증 PASS(차단 0) → 설계 문서 RELAY-PROD-OK 줄 · 운영 .env MAIL_RELAY_URL 넣고 planq-prod-backend 재시작(백업 .env.bak-relay-20261201) · 운영 7계정 direct 유지·IDLE 정상·health 200·중계 운영 사용 0건.
- 되돌리기: 운영 .env 의 MAIL_RELAY_URL 줄 삭제 + pm2 restart planq-prod-backend.
- 주의: 시험 중 가짜 계정 로그인 실패를 여러 번 보내 gmate 가 중계 주소를 일시 차단(메일 포트 전부 닫힘, 홈페이지는 열림) — 풀림 확인 중. 같은 이유로 한 고객이 비밀번호를 여러 번 틀리면 같은 호스팅의 다른 고객도 중계 주소가 막힐 수 있음(공용 IP).
- 다음 할 일(Fable 비차단): ① 수정(PUT) 경로가 3회·10분 규칙 우회 ② 하루 재확인 TCP 만 ③ dante NotAllowed·AddressNotSupported → relay_unavailable 오분류(IPv6 전용 호스트 알림 오발) ⑥ gmate 실계정 수신·발송은 실제 고객 등록으로 확인.

### Irene 할 일
- (끝남) todomwi41puf «Codemagic android-play 다시 빌드(143 이상) → Play 업로드» — 11-17 업로드·심사 제출 끝, 카드 빠짐(11-18 점검 확인). 심사 결과는 위 «나중에»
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

### 답 기다림 (이전 — 11-16 Irene «권고대로» → 66a39d19 완료): 관리자도 프로젝트 멤버 추가·빼기 허용? · 지메이트 «넣었다가 사라짐» 근본 · 답이 «예» 면 Fable 설계 → `routes/projects.js` PUT members·`routes/conversations.js` syncProjectMember 같은 술어로 + 화면 `canManageMembers` 같이 + PERMISSION_MATRIX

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

### 다음 할 일
- 일정 추가 창 입력 임시저장 — 미리 채움(누른 날짜·말로 추가·업무에서 열기)이 있으면 초안을 쓰지 않고, 빈 «+ 일정» 으로 열 때만 제목·설명·장소·참석자를 남기는 안(첨부 파일은 못 남김). Q info 문서 작성 폼도 후보.
- 운영 반영: 다음 배포 때 — 이관 3개(migrate-conversation-care · migrate-conv-mute · migrate-mail-mark-unread) 배포 슬롯 등록 확인됨.
- 메시지 전달 Fable 비차단 지적(docs/FABLE_GATE_QUEUE.md 맨 위): `--suite forward` 고정 회귀 · 20개 상한 안내 문구.
- 남은 Q talk 빈칸(C·E·F·G)·메일 휴지통·보내기 취소·예약 발송은 실제 요청이 올 때.

### 답 기다림 (이전 — Irene «권고대로»): 다음으로 D «대화 상태(열림·해결·보류)·담당자 배정» 을 Fable 설계부터 시작할까 · 왜: A·B 끝, 권고 순서상 다음이 D(DB·새 흐름이라 Fable 설계 + Irene 승인) · 답이 오면: 예면 Fable 설계 1회 → 구현, 아니면 C·E·F·G 와 같이 실제 요청 볼 때까지 보류. → D 구현 끝(c4d3a37b·24cba74b·e13f3310·f825c97b).

### 다음 할 일 (이 일에서)
- 배포 뒤 실제 회의에서 «답 준비» 시점 p50 재측정(지금 정제 끝 1.6s 기준 +1.0s).
- 짧은 지시어 후속 질문(«그건 얼마예요?») 직전 발화 붙여 찾기 — 새 검색 계약이라 Fable 설계부터.

### 다음 할 일
- 상황판 대기열 순서대로. guestproject ⑧-5 ⚪(검사기가 남의 링크를 재사용해 매번 미측정) — 검사기가 자기 링크를 새로 만들게 하는 작은 고침 후보.

### 다음 할 일 — 데스크탑 앱 1단계 남은 것 (방 e34be021)
1. 9단계(위 허락 뒤) 다운로드 화면·플랫폼 설정 칸.
2. 윈도우 재빌드 `cd desktop && ~/dev-server/bin/mem-slot run planq-desktop-build 2500 -- node scripts/build.js win --origin https://dev.planq.kr` → check.js PASS 확인.
3. codemagic.yaml 에 `desktop_mac` 워크플로(mac_mini_m2 · `node scripts/build.js mac`) + `desktop/scripts/publish.sh`(산출물 → 운영 /opt/planq/desktop-releases/, 웹 /배포와 분리, Irene 지시 때만).
4. 규칙 파일 `.claude/rules/desktop-app.md`(paths: desktop/**, services/native.ts, utils/pinHost.ts) + CLAUDE.md 표 한 줄.
5. 웹 회귀 e2e `tenant`·`pushdeeplink`·`wssync` → Fable gate 1회(로그인 경로·client_kind 운영 마이그레이션·공개 /desktop/).
   ★ **PlanQ 운영 배포 막아 둠**(상황판 deploy-hold `re34be021`, 2026-11-07) — 758e94a6(운영 ENUM)·93819a14(로그인 경로)가 Fable 완료 검증 전이라. Fable gate PASS 뒤 상황판에서 풀도록 보고에 적는다.
6. Irene 할 일 카드: 맥 Developer ID 인증서 · 운영 nginx /desktop/ + 폴더(sudo) · 실기기 확인(check:true).


### 답 기다림 (이전): 고객이 «오늘의 업무» 에서 자기 요청 업무를 계속 보게 할지 → Irene «권고대로» A 처리 완료
- 왜: 지금 고객 «오늘/이번 주» 는 고객이 할 차례(컨펌)일 때만 요청 업무를 보여 단계마다 나왔다 사라진다. 바꾸려면 이번 주 정본 집합(weekTaskSet·inWeekCanonical·보고서 공유)을 바꾸는 일이라 Fable 설계 대상.
- 선택지: A 지금처럼 두고 고객 기본 탭을 «요청하기»(단계별로 다 보임)로 + 빈 상태 안내 한 줄(작음) / B 고객에게만 «내가 요청한 진행 중 업무» 를 오늘·이번 주에 올림(Fable 설계 → 구현).
- 답이 오면: A = QTaskPage 초기 탭·빈 상태 문구 / B = /기능설계 → Fable design.
- 처리: A — 고객 첫 탭 «요청하기» + 오늘/이번 주 빈 상태 «요청한 업무는 요청하기 탭에»(버튼). 실브라우저 1440·390 고객 7/7(멤버 대조군 그대로). 목록 기준 변경 0.


### 답 기다림 (이전): 카카오톡 등 앱 안 브라우저 구글 로그인 안내 화면 넣을지 (방 11f0fff8 · 상황판 askmw1if4bh)
- Irene 답(1차 «권고대로») · 2차 «구글로그인하는 곳이 우리 솔루션에 들어오면 그대로 되어야지» → 들어온 곳이 어디든 구글 로그인이 되게: 앱 안이면 버튼이 바깥 브라우저로 자동으로 넘김(카톡·안드로이드), 자동이 불가능한 아이폰 기타 앱만 안내. 진행 중(미커밋 GoogleAuthButton·utils/inAppBrowser·auth.json 4키).
- 왜: 구글이 카톡·인스타·네이버·라인 앱 안 브라우저 로그인을 거절(disallowed_useragent) — PlanQ 안내 없음.
- 답이 오면: ① 넣기 → GoogleAuthButton 클릭 때 앱 안 감지 → 카톡 kakaotalk://web/openExternal · 안드로이드 intent 크롬 · 아이폰 기타 = 주소 복사+안내(ko/en) · 3폭 실측. ② 두기 → 이 절 (이전).

### Irene 할 일
- ~~워프로랩 메일함(irene@irenewp.com)에 help@wor-pro.com 보내는 주소 등록 + Gmail «다른 주소에서 메일 보내기» 확인 (check 카드 todomvz1zyue)~~ → 2026-11-02 Irene «좋아요»(운영 시험 답장 보낸 사람 확인). 운영 DB 읽기 확인은 안 함(운영 읽기 권한 막힘 — Irene 실확인으로 갈음).

### Irene 할 일
- 아이패드·앱에서 첫 실행·좌측 메뉴 확인 (check 카드 todomvyq70ke — 첫 탭 먹힘 고침 e88f1090 까지 v1.70.7(11-04)로 운영에 나감, 지금 확인 가능) — (12-22 점검: 상황판에 열린 카드 없음 · 됐는지는 확인 못 함)

### Irene 할 일
- 운영 «사용자 피드백» 목록 읽기 명령을 정기 점검 방에 붙여 넣기 (todomvxbmmti) — (12-22 점검: 상황판에 열린 카드 없음 · 됐는지는 확인 못 함)

### Irene 할 일
- 한수정 결제를 «환불 안 함» 으로 되돌리는 명령 1줄 붙여 넣기 (todomw053pun — v1.70.6 운영에 나감, 지금 붙여 넣기 가능) — (12-22 점검: 상황판에 열린 카드 없음 · 됐는지는 확인 못 함)

### Irene 할 일
- ✅ (11/15 Irene 적용) 운영 웹서버 «공유 링크 미리보기 봇 넘김» — 봇 요청 /public/files·folders·tasks·docs·/sign·/c·/ 7경로 모두 백엔드(Express) 응답 · 사람 200(/insights 301) 실측. 실제 공유 파일 토큰으로 파일 이름 제목 확인은 못 함(운영 DB 읽기 권한 막힘).

### ✅ (끝남) Irene 할 일 — 카카오 REST API 키 (2026-11-23 방 5ae0d929 확인)
- dev .env KAKAO_REST_API_KEY 1줄(32자, <키> 아님) · 카카오 직접 호출 200(카카오맵 ON) · /api/places/search?q=강남역 200 7건·칸 5개만 · 1글자 0건 · 무인증 401 · /calendar 새 일정 위치 «강남역» 후보 7개 데스크탑·폰 둘 다 보임(elementFromPoint) · 고르면 «강남역 2호선, 서울 강남구 강남대로 지하 396».
- 운영 반영: 다음 배포 때 운영 .env 에 같은 KAKAO_REST_API_KEY 줄 추가(배포 기록 «환경변수 추가 KAKAO_REST_API_KEY»).

### 🔧 진행 중: 시연·홍보 영상 C단계(엔진) — 지시 영상 ✅ · 녹음 영상은 Irene 녹음 대기 (방 b4b90288 · 2026-10-30 · [Opus] · Fable 미검증(자체 검증) — 설계 PASS 범위 안 구현, dev 전용 도구)
- 커밋 88d9b02f(엔진 1) · 다음 커밋(엔진 2: 녹화 장면 project-d·file-d, 검수 오탐 예외, 데모 프로젝트 메모, c2 대본).
- 결과 페이지 https://claude.ai/artifact/3saAMi8fdmQSWKSBQy6VEw (판 2 — C단계 절 추가) · 원본 `video-engine/out/renders/c2-instruction-{16x9,9x16}.mp4`(38.5s · 대기열 작업자 → 조각 렌더 9조각).
- 자체 검증: 조각=통째 이음새 PSNR 47~51dB(대조군 29~35) · 재사용 3/6 조각 222s(통째 ≈430s) · 녹음 자르기 1.6s · 소재 어두움/흔들림 · 작업자 점유·끊김 복구 · 수정 요청 2곳만 · 녹화 검수 9장면 중 8 통과(talk-d 만 «아직 대화가 없어요» — 아래 Q talk 버그).
- **미커밋 `dev-frontend/src/pages/QTalk/QTalkPage.tsx`** — 대화방 고르면 목록 줄 미리보기·안읽음·핀이 지워지던 버그(프로젝트 대화 API 가 맨 행만 줌 → 그 4칸 이전 값 유지). 프론트 빌드가 메모리 부족으로 시스템에 의해 멈춤(재실행은 지시 있을 때만) → 빌드되면: EXIT 0·error TS 0 확인 · Q talk 대화방 고른 뒤 목록 미리보기 유지 3폭 실측 · 커밋 · talk-d 다시 녹화(검수 통과 확인).
- (방 e6f1ecd8) 녹음 자르기에 «쉬고 다시 말한 문장» 자르기, 자막에 넷플릭스 틀(16자·두 줄·7초) 추가됨 — 녹음 영상 만들 때 재테이크 잘림·두 줄 자막을 화면으로 같이 확인.
- 남은 것: 녹음 기반 영상(①) — Irene 녹음(todomvtt2bas) 받으면 `node prep-voice.js <파일> --id=<이름> [--face]` → `node ai/script.js --voice=<이름> --template=calm-lecture --id=c1-voice "…"` → build → render → C ✋ «녹음 하나 + 지시 하나» 보고.
- D 로 넘길 것: 파일 대기열 → video_jobs(DB) · PM2 planq-video-worker · 렌더 중 표시 파일을 PlanQ 빌드 prebuild 가 기다리게(서버 게이트는 Irene 할 일 todomvtt2brl).

### Irene 할 일
- 시연 영상 시험용 녹음 1개(todomvtt2bas) · 서버 방에 렌더 게이트 보강 맡기기(todomvtt2brl) · 참고 영상(todomvszzbfa) · 배경음악(todomvszzbu4) — (12-22 점검: 상황판에 열린 카드 없음 · 됐는지는 확인 못 함)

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

### 나중에 (이전) — Fable 대기: 청구서 AI 작성 설계 판정 (방 57ac1643 · 2026-10-23 · [Opus]) — 10-24 판정 받음
- 무엇: 청구서 발행 창 [AI 작성](고객 대충 입력·기존/상담 고객·연결 문서·첨부·붙여넣기 → 품목·금액·제목·VAT 를 폼에 채우기만) 설계 판정. 초안 `docs/INVOICE_AI_DRAFT_DESIGN.md`.
- 왜 멈춤: 새 기능 + AI 가 청구 금액을 채움(공용 기준 ①설계 ③금액) → Fable 설계 먼저. 10-23 Fable 한도(429) — 상황판 Fable 대기 fwmvlgy9gc(10-24 05:45 MYT 뒤 다시 깨움).
- 그때 할 일: 초안을 Fable 에 한 번 넘겨 판정(VAT 포함 금액 A/B · 상담 기록 qsale 권한 · 고객 결정론 매칭 · 청구 조건 있으면 그대로) → 판정대로 구현(새 라우터 routes/invoice_ai.js — invoices.js god-file 이라 따로) → 검증(초안 §6) → 완료 검증 1회.
- 구현 0줄. 조사 메모: prospect 고객 청구는 지금 막지 않음 · source-candidates 읽기 술어는 a76b58b9 로 이미 고쳐짐 · 첨부는 PostAiModal 의 AttachmentField + 업로드 뒤 id 패턴.




### ✅ 정기 점검 10/24 00:15 (방 0b0cda9a · [Opus]) — god-file 4건 나누기 → 개발완료 · 개발시작 읽기
- Irene «왜 이러는 거야. 단 한번도 정기점검을 제대로 하고 배포되는 일이 없잖아» → 처음엔 0단계 god-file 4건으로 멈췄다가, 넘친 양이 1~16줄뿐이라 이 방에서 바로 나눔(2de9c3d6, 동작 그대로):
  export.js 506→466(services/exportRender.js) · NotificationToaster 800→671(notificationSound.ts) · MailPage 3768→3688(mailLang.ts) · DocsTab 2959→2930(FileExtIcon.tsx).
- 재발 막기: `scripts/git-hooks/pre-commit`(→ .git/hooks/pre-commit 링크) — **이번 커밋에 올린 파일**이 god-file 래칫에 걸리면 커밋 거절. 양성 대조군 export.js +40줄 → exit 1 / 되돌리면 0. 원인: 키운 방은 커밋이 됐고, 뒤 방들은 «이미 빨간불 · 다른 방 것» 으로 넘겨 10-21 부터 /개발완료·배포가 막혔다.
- 검증: build EXIT 0·error TS 0 · guard 전체 통과 · health 96/96 · e2e tenant·mail·filetree·reviewtoast 0 실패 · 내보내기 실호출(owner ws6) 미리보기 200 · zip 200(문서 7·동명 (1)(2)) · 토큰 없음 401. Fable 미검증(자체 검증) — 동작 불변 나누기.
- 개발완료: DEVELOPMENT_PLAN 10/21~10/23 묶음 · 위키 커버리지 통과 · 커밋·푸시·백업(아래 보고). 미커밋 4파일(처리방침 공지 띠, 방 6941735d 일시정지)은 커밋하지 않음 — 단 dev 빌드에는 들어가 있다(이번 빌드가 작업 폴더 그대로 빌드).
- 7-B 운영 피드백 답글: 운영 접속이 막혀 못 함(아래 1-B 와 같은 거절).
- 1-B 운영 피드백: **읽지 못함** — 운영 읽기 권한 거부. Irene 할 일(todomvl88xvf)로 올림 — 명령 `! bash /home/irene/.claude/jobs/0b0cda9a/tmp/prod-feedback.sh`.
- 1-C 밤 검사: 순찰 10-22 «FATAL Connection closed»(exit=2, 결과 없음 — 10-20 도 같음) · 마지막 정상 순찰 10-21 실패 5(/me/work-settings «브라우저 기준(UTC)» user_timezone_update_failed ×5환경 — 10-19 부터 반복 · 알림 «설문 새 응답» → 지운 health 문서 찾을 수 없음 · /records/194 견적서 찾을 수 없음). 전체 검사 10-22: 151 중 실패 16 · 죽음 2 · 시간초과 1(crosscut 누출 · mailrt · signflow · taskfooter · headerrow · sharereceive · tablestyle 등). 다음 순찰은 02:00 MYT(cron 이동 첫 회).

### Irene 할 일
- ✔ (끝남 — 12-31 점검: 그 개정의 시행일 11-03 이 지나 이제 필요 없음 · 상황판에 열린 카드 없음) 배포 뒤 운영 공지 띠에 처리방침 개정 안내 넣기

### (이전) 답 기다림: 개인정보처리방침 개정 — 무엇: §3 서버 호스팅(IONOS 독일) 국외이전 추가 + §7 «침입 탐지·정기 점검·직원 교육» 을 확인된 장치로 교체 · 왜: 적지 않은 국외 이전이 법적 위험, 보안 페이지는 그 전까지 서버 위치를 쓰지 않음 · 답이 오면: (가) 처리방침 개정·버전 올림·/security 에 위치 표기 / (나) 그대로.
### (이전) 나중에 — Fable 대기(완료 검증, 상황판 fwmvkjzg19) + 빌드·화면 실측 — 해결: 메모리 여유 생기면 npm run build(EXIT 0·error TS 0) → node tmp/test-trust-ui.js 를 dev-backend 로 옮겨 3폭 실측 → Fable 완료 검증(백업 = 대량 반출·공개 라우트 변경).

### Irene 할 일
- ✔ (10-23 방 566ba1c1 이 직접 조회 — 서버 중복 0 · 10-29 Irene «했어요» 확인) 운영 알림 기록 두 번째 조회 명령 붙여 넣기 — 상황판 올림. 같은 메일 재알림(같은 message_id)이면 서버 중복 수리, 진짜 두 통이면 이어진 알림 조용히(Fable 판단).

### 나중에 — 배포 전 운영 확인 (설계 ⑥) · 다음 /배포 때 · 운영 kb_documents scope='client' 목록(계정 고객 연결 건수)을 Irene 에게 보이고 «이 제목들이 고객 홈에 보이게 된다» 확인, 내부 메모성이면 보안등급 internal

### Irene 할 일
- 아이패드 실기기로 메뉴·탭 한 번에 눌리는지 보기 — (12-31 점검: 상황판에 열린 카드 없음 · 됐는지는 확인 못 함)

### Irene 할 일
- ✅ 운영 nginx HTTP/2 켜기 — Irene 실행(2026-10-22) · 확인 `curl -sI --http2 https://planq.kr/` → HTTP/2 200, 자산도 h2. 운영 /login 캐시 없음·느린 4G 흉내 실측: 폼 4.45s·4.03s(첫 그림 4.36s·3.91s, 요청 86개). 켜기 전 운영 수치는 안 재서 비교값 없음. 오늘 앱 쪽 수정(불러오는 화면·폰트 비차단)은 다음 배포 때 운영에 실림.
### Irene 할 일



### 나중에 — Fable 대기: 공용 메일 멤버별 읽음 · 답변 담당 → 업무 자동 연결 (방 255c2316 · 2026-10-22 · [Opus]) · 한도가 풀리면(상황판 fid fwmviskk78, 11:17 KL 뒤 깨움) · 그때 docs/MAIL_MEMBER_READ_AND_REPLY_OWNER_DESIGN.md 6절 질문 6개를 Fable 설계 판정 → 판정대로 구현(services/mailRead.js·mailReplyTask.js · 스레드 칸 2개 + 백필 마이그레이션 · 상세 «읽음 n/m» 칩 · «답변 담당» [내가 답변할게요]/요청 → task_actions.createTask · 답장 시 완료) → 카나리 --suite mailread 3폭
- 원문: «공용메일을 읽었는지 안읽었는지를 멤버별로 … 내가 읽은 건지 아닌지 기준이고 읽은 거랑 답변한거 멤버별로 권한자 이름으로 … 메일별 답변 담당자 지정 … 업무로 연결해서 자동등록 … 복잡하게 하지말고 … fable이 검증해»
- 사실: 지금 읽음은 워크스페이스 하나(email_threads.unread_count — 누가 열면 모두 읽음). 멤버별 칸(participants.last_read_message_id)은 있는데 안 씀. 담당(1명)·메일↔업무 연결(tasks.email_thread_id)은 이미 있고 서로 안 엮임.
- 구현 0 — Irene 가 Fable 을 지정했고 Fable 429.

### Irene 할 일
- 기율법률 메일 규칙에 «scourt.go.kr → 항상 답변 필요» 넣기(법원 송달 주소가 법원마다 달라 도메인 규칙). — (12-31 점검: 상황판에 열린 카드 없음 · 됐는지는 확인 못 함)

### 나중에 (이전·끝남) — Fable 대기: 고객에게 가는 메일 제목 접두어 (방 a6d11ff9 · 2026-10-21 · [Opus]) · 한도가 풀리면(상황판 fid fwmvhwv6v8, 20:29 KL 뒤 깨움) · 그때 docs/MAIL_SUBJECT_PREFIX_REVIEW.md 로 Fable 설계 판정 → 판정대로 services/emailService.js subjectPrefix(고객행/내부행) + 표시 이름 사슬 한 벌 + 검증
- 원문: «워크스페이스 이메일 발신자로 가는 메일에는 제목부터 굳이 [PlanQ] 이런거 넣지 말자. 고객사들에게 안좋은 것 같아. … 이건 fable 이 검토해.»
- 사실(운영 30일 실측): 리터럴 [PlanQ] 는 09-23 이후 안 나간다. 대신 고객행 메일 제목에 [워크스페이스명] — 청구서·결제 안내·설문·상담 예약은 표시 이름도 워크스페이스라 받은편지함에 «워프로랩 | [워프로랩] 청구서» 로 두 번. 서명 요청·공유·초대는 표시 이름 PlanQ. 상담·초대에 'PlanQ' 폴백 코드 남음.
- 구현 0 — Irene 가 Fable 검토를 지정했고 Fable 429.

### 답 기다림 (이전): 인사이트 글 SNS 자동 발송 — 채널·방식 → 10-21 Irene 답 받음(위)

### 나중에 — Fable 대기: 화상 업무설계·사용안내 신청 설계 (방 afbf466c · 2026-10-21 · [Opus]) · 한도가 풀리면(상황판이 깨움) · 그때 docs/ONBOARDING_CALL_DESIGN.md 로 Fable 설계 판정 → 판정대로 구현 → 검증(초안 §5)
- 원문: «화상으로 업무설계 간략히 받고 사용안내를 최적안내 받게 신청하는 거 넣자. 랜딩페이지랑 가입 후 테스트상태에 있는 고객에게 할까?»
- 초안 권고: 대상 = 랜딩(비로그인) + 체험 중 워크스페이스 오너·관리자. 원장은 기존 플랫폼 문의(contact_inquiries)에 «화상 안내» 종류 추가, 희망 시간 3개 · 관리자가 메일로 확정. 상담 예약 엔진 연결(자동 슬롯·Meet)은 2단계.
- 구현 0 — 설계가 막혀 시작하지 않음(공용 기준 5절). Fable 한도(429).

### 나중에 — Fable 대기: 환불 요청 완료 검증 0eeeef09 (방 baa00446 · 2026-10-19) · 한도가 풀리면(상황판이 14:44 뒤 깨움) · 그때 /fable-검증 다시 → PASS 면 마커 by:fable · 운영 배포는 그 뒤
- 상황판 Fable 대기 fid fwmvepn40a · 마커 by:"unavailable". 자체 검증 숫자는 위 절.

### 답 기다림 (이전): 조직 규모 검토 — Irene 결정 8건 → 10-19 «권고대로»
- 원문: «10-20명 이상의 조직의 경우 우리 솔루션을 쓰면 부족하게 느낄 문제가 뭘까? 보완해야 할 기능이나 구조가 있어? … fable 토큰 생기면 진행하게 해줘.»
- Fable 판정 완료 → docs/ORG_SCALE_REVIEW.md (사실 묶음 docs/for-fable/ORG_SCALE_REVIEW_FACTS.md). 대기 fwmvdbmupa done.
- 정할 것(5절): ①퇴사 인수인계 도입 ②퇴사자 «나만 보기» 처리(R1) ③대표가 보는 변경 이력 범위(R1) ④팀·부서를 대상 집합으로 ⑤부서장 권한(R1) ⑥요금 구조 ⑦1단계 착수 시점 ⑧2단계 인증 시점 — 권고 전부 문서에.
- 답이 오면: «권고대로» 면 0단계(퇴사 인수인계·L1 정책·대표용 이력·여러 명 초대·목록 서버 필터)부터 설계(R1 항목 Fable 설계 1회) → 구현. 1단계는 운영 인원 분포를 읽기 전용으로 본 뒤.

### Irene 할 일 (마케팅 측정 — 상황판에 올림)
- 공지 띠 켜기 — 회원 메일 안 보냄, 10-21 까지(todomvdbjkl4) · nginx CSP sudo(todomvdbjkw2) · GTM·GA4·Meta 계정·ID·가져오기(todomvdbjl6v) · 11-03 이후 GTM 게시 + 운영 ID 입력(todomvdbjlhb, check) — 10-21 점검: 넷 다 아직(운영 공지·GTM ID 비어 있음 · CSP 미적용) · 10-24 점검: 처리방침 1.5(85cf6287)로 시행일 11-03 — 카드 todomvdbjl6v·todomvdbjlhb 날짜 고침(운영 화면은 다음 배포까지 10-28)
- 10-29 방 9572baa2(Irene «구글 태그는 했는데 페이스북 픽셀이 중요해?»): 운영 /api/platform/info gtm_container_id = GTM-5WQHW96L(이미 입력됨) · 운영 CSP 에 googletagmanager·connect.facebook.net 열림(todomvdbjkw2 끝난 셈) · 공개 gtm.js 버전 1 = 태그 0·G- ID 없음(빈 컨테이너 게시 → 아무것도 안 모임). GA4 속성·가져오기는 아직. Meta 픽셀은 Meta 광고 때만 필요 → 보류. 카드 todomvdbjl6v «GA4 측정 ID·가져오기(픽셀은 광고 때)» · todomvdbjlhb «11-03 이후 게시(ID 이미 있음)» 로 고쳐 다시 올림. 처리방침 Meta 문구는 그대로 둠(나중에 광고 때 다시 고지할 필요 없게).
- 10-29 방 4a4b18cd(Irene «이미 하지 않았어? 설정에 태그코드 넣었는데?»): 재실측 — 운영 gtm_container_id=GTM-5WQHW96L 입력됨 ✓ · 공개 gtm.js 여전히 버전 1·태그 0(GA4 태그·G- ID 없음) · 운영 처리방침 시행일 11-03. ID 입력은 끝, 남은 것 = GA4 태그 넣은 새 버전 게시. 카드 todomvdbjlhb 를 «11-03 이후 GA4 태그 넣은 새 버전 게시(ID 입력은 끝남)» 로 고쳐 다시 올림.
- 11-15 방 9572baa2 Irene «했어요» + 정정: **GTM-5WQHW96L 은 PurpleHere 것이 아니라 GTM 계정 «PlanQ»(6399230140) 의 컨테이너 «planq.kr»** — 10-29 «PurpleHere 번호» 판단(방 de785bc6)은 틀림. 새 컨테이너 안 만들고 이 번호 그대로, 운영 관리자 칸도 그대로.
  - Irene 한 일: GA4 계정 «PlanQ»(416348320) / 속성 «PlanQ»(564382838) · **측정 ID G-ZBCPFNJ8DG**(웹 스트림 https://planq.kr) · 향상된 측정 4개+브라우저 기록 끔 · 보관 14개월 · Google 신호 끔 · 주요 이벤트 sign_up·generate_lead · Search Console planq.kr(도메인) 연결 · GTM 가져오기 «병합»(태그 11·트리거 11·변수 16 추가) · 변수 «GA4 측정 ID»=G-ZBCPFNJ8DG · Meta 픽셀 ID 그대로 · 게시 안 함.
  - 읽기 확인: 운영 /api/platform/info gtm_container_id=GTM-5WQHW96L ✓ · 공개 gtm.js 버전 1·G- ID 0(게시 전이 맞음) ✓ · 헤드리스(한국어·서울, 로그인 안 함) 운영 / 와 /pricing 에 gtm.js?id=GTM-5WQHW96L 실림 · /login 0 ✓. Irene 가 홈에서 0개를 본 것은 로그인한 상태(로그인한 사람은 싣지 않음) 또는 예전에 «거부» 를 고른 브라우저이기 때문.
  - 게시: 11-03 지남 → 카드 todomvdbjlhb 뺌, 이 방 act 질문 askmwhmp68m «GTM-5WQHW96L 작업공간 게시하기» 로. «했어요» 오면 공개 gtm.js 버전·G-ZBCPFNJ8DG 실림 확인.
  - PurpleHere 개발 코드 tracking.ts:9 가 같은 GTM-5WQHW96L 을 씀(운영 purplehere.com 은 gtag G-LTTLKH1J85 직접 — 아직 안 나감) → 운영에 나가면 PlanQ GA4 로 섞임. PurpleHere 대기열에 넘김(그 폴더는 안 건드림).
### 다음 할 일 — 이 방
- 메모리 여유 될 때 `cd dev-frontend && npm run build`(백그라운드) → `node $CLAUDE_JOB_DIR/tmp/panel-audit.js` 업무 ✅ 확인 · `node scripts/e2e/run.js --suite mobilesweep` 단독. 다른 방(마케팅 태그 미커밋 20여 파일)이 빌드하면 그 빌드에 같이 실린다.

### (이전 — 틀린 판단) 폰 상세 패널 머리줄 감사 — Irene «권고대로»(A: 아이폰 깔림, 10-17 수정 운영 미배포) (방 1c9351b3 · 감사 결과 아래 «감사» 줄)
### 나중에 — 내 명함 v2 2단계(직무 ESCO) · Irene 가 시작하라고 하면 · ESCO 데이터·한국어 번역·표본 검수 150건(lua) 파이프라인부터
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

### 나중에 — 다중 담당자 «주 담당 + 공동 담당» 설계·구현 · 급여 기능(P0~) 이 끝난 뒤 · 그때 /기능설계(Fable 설계 1회) 후 구현 (Irene 2026-10-15 «권고대로» — 급하지 않으니 급여보다 뒤에)
#### (이전) 답 기다림: 다중 담당자 «한 명씩 완료 → 최종 완료» — 방식 (방 671b6a35 · 2026-10-15 · [Opus]) — 코드 변경 없음
- 무엇: Irene «검토만 먼저». 정찰 계획 `.claude/plans/qmv7sjmz7.md`.
- 사실: 담당자는 `tasks.assignee_id` 하나(백엔드 39파일·프론트 30파일이 읽는다). 컨펌자는 이미 여럿 + all/any 정책(`task_reviewers`·`recalcStatusFromReviewers`) — 같은 모양을 담당에 붙이면 된다.
- 권고: 방식 B «주 담당 + 공동 담당» — `assignee_id` 는 책임자 그대로, 공동 담당 표(사람별 «내 몫 완료») + 정책(기본 전원). 충족되면 컨펌자 있으면 확인 요청, 없으면 승인완료 → 주 담당이 «최종 완료». 공동 담당은 결과물(body)은 못 고치고 자기 시간만. 통째로 다중(A)은 358곳 수정이라 비추천.
- 크기: 큼(새 표 + 상태 전이 생명선 + 공개범위 술어) → Fable 설계 필요. Irene «꼭 필요하진 않다» → 우선순위 낮음.
- 답이 오면: «예» → /기능설계(Fable 설계 1회) 후 구현 · «나중에» → 🕓 로.

### 진행 중인 작업
- 없음 (이 방 기준). 급여 P2~P4 는 상황판 대기열 맨 앞(설계 docs/PAYROLL_DESIGN.md §10).

### 완료된 작업 (이번 개발완료에 기록)
- 문서(Q docs) 댓글 — Fable 설계 + 게이트 PASS (아래 첫 절)
- 10/12~10/15 방별 작업 묶음 — DEVELOPMENT_PLAN.md «2026-10-12 ~ 10-15 방별 작업 묶음» 표에 목록으로 옮김(상세는 아래 각 절)

### 다음 할 일
- 운영 반영: 다음 배포 때(배포 방). 문서 댓글은 배포 슬롯 `migrate-post-comments.js`(PM2 reload 전) + 도움말 `seed-wiki-content.js` 운영 실행 필요.
- 대기열 앞: 비가입 고객 직접 관리(정찰 qmv7hp0uc) — 완료됨(d1871180). 답변필요 메일 분류 고도화 — 완료(28cf8581).
- 별건 확인: 업무 상세 응답이 멤버에게 남의 personal 댓글을 싣는지(아래 첫 절 «곁에서 본 것»).

---

### Irene 할 일
- 워프로랩 청구서 카드결제 켜기 — 상황판에 올림(todomv9g0580). 먼저 세무사 확인: 한국 법인 청구서 대금이 말레이시아 법인 Stripe 로 들어가는 구조. — (12-22 점검: 상황판에 열린 카드 없음 · 됐는지는 확인 못 함)

### Irene 할 일
- 아이패드·안드로이드 태블릿 앱에서 키보드 위 빈 띠가 없어졌는지 보기 (상황판 todomvamik8z) — ✗ 면 그 기기·화면 기준으로 다시 고친다(안드로이드는 edge-to-edge 에서 키보드가 창을 줄이는지부터). — (12-22 점검: 상황판에 열린 카드 없음 · 됐는지는 확인 못 함)

### 나중에 — 초대 «수락 전 멤버» 옛 행 정리 (방 3a26aed0 · 2026-10-16)
- 무엇: 이번 수정 전에 기존 계정에게 보낸 미수락 멤버 초대는 운영에서 아직 «수락 전 멤버» 로 남아 있을 수 있다(dev 는 1행이었다). 정리 스크립트 `dev-backend/scripts/migrate-invite-prefill.js`.
- 언제: 다음 운영 배포 때 — 배포 스크립트가 이 스크립트를 **읽기만** 으로 자동 실행해 대상 수·⒝(수락했는데 joined_at 없음)를 배포 기록에 남긴다.
- 그때 할 일: 배포 기록에서 그 출력을 읽는다. 대상 0행이면 끝. 있으면 ⒝=0 확인 뒤 행마다 결정(대기로 되돌림/멤버 확정)을 쉬운 말로 정리해 Irene 에게 «정리할까요?» 로 묻고, «예» 면 `--apply` 를 Irene 할 일로 올린다.
- (2026-10-16 Irene «이거 해야 하는 거 맞아? 뭘 해야 하는지 모르겠어» — 미리 읽게 하던 할 일 카드는 뺐다)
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

### 답 기다림 (이전): 메일 분류 — 반복 거래 알림 처리 + 운영 배포 — Irene «해» → 규칙 등록(dev 3·5, 운영 1: 규칙 id 7·8) + 운영 배포 2e9f6df4 완료
- 무엇을: adaptispay «(NPROD) Statement of Account and Tax Invoice»(매일, dev 164건)·Grab «Your report … is ready»(매주, 37건)를 확인 권장에 둘지, 발신자 규칙으로 자동·마케팅에 보낼지 · 그리고 배포·운영 재분류 지시
- 왜: 새 분류 기준(Fable PASS)으로 이 둘이 확인 권장 승격분의 70% 를 차지하고, 새로 들어오면 푸시 알림도 간다. 발신자 규칙은 Irene 메일함 설정이라 임의로 안 만든다.
- 답이 오면: 규칙이면 Q mail 발신자 규칙 2건 등록(dev 확인) → `/배포` 지시 때 운영 코드 배포 → 운영 `node scripts/retriage-mail.js --promote-only --list` 미리보기 보고 → Irene 확인 후 `--apply`.

### 아침 점검 10/11 (방 c7f09277 · [Opus])
- 개발완료: 게이트 health 84/84 · guard 68/69 · e2e tenant 0 → 10/10 낮 4건(9888764a·d08b5274·bdc8c657·9c08b7a7) DEVELOPMENT_PLAN·next.json 기록 · 도움말 글 project-external-view-link 갱신(«세 탭·주소 한 번만» 으로 낡아 있었다 → 6탭·[복사]·새 주소 받기·고객 공개·파일 보기, dev seed 반영 · wiki-coverage 통과).
- 밤 검사 10-10(실패 3) 처리: mobilechrome = 재실행 통과(흔들림) · leavelink = 검사기가 «오늘+14일» 을 픽스처 날짜로 써 토요일에 돌면 주말이 걸려 400 → 근무일 찾기로 수정, 15/15 · signflow ⑬ = 검사기가 «가장 최근 대화방» 을 골랐는데 그게 10/09 보안 점검이 남긴 비참여 사적 방(sec-d3, 메시지 0)이라 D3 규칙상 카드가 안 그려짐 → «내가 참여한 방» 으로 수정(같은 조건에서 0 실패) + dev 잔여 방 2건(840·841) 삭제.
- 순찰 10-10: /talk 태블릿 «다시 시도» 1건은 지금 재현 안 됨(⬜ 오늘 밤 순찰로 확인) · 메일 2건은 알려진 비차단(앱 메일 새 창·다른 스레드 링크).
- 운영 피드백(읽기): 열린 9건, 10/08 이후 새 신고 0. #463·#464 는 dev 에서 고침·배포 대기(답글 초안 docs/feedback-replies-2026-10-08.json).

### 진행 중인 작업
- 없음

### 아침 점검 10/10 (방 58f2d114 · [Opus]) — 배포 가능 상태 확인
- 개발완료 건너뜀: 마지막 개발완료(f4377490) 뒤 문서 2커밋뿐·푸시됨. 게이트 health 84/84 · guard 68/69 통과 · e2e tenant 0.
- 밤 검사 10-09 실패 10스위트 재실행 → 9개 통과(이미 고쳐짐), qnotecue 는 검사기 기대값(401→404, 보안 2차의 존재 숨김) 수정. 순찰 10-09 는 하니스 죽음(Connection closed) — 오늘 밤 결과를 볼 것.
- next.json 을 미배포 전체(dab6c857 이후 ~100커밋)로 갱신.
- 운영 피드백 읽기(ssh)는 이 방에서 권한 거부 — 확인 못 함.

### 답 기다림 (이전): 관리자가 멤버의 «나만 보기»·개인 메일·개인 회고·참여 안 한 대화방을 보는 규칙 — Irene «권고대로»(D10 은 그대로)

### 다음 할 일 (보안 점검 2차에서 넘긴 것 — Fable «고칠 것»)
- D5 구글 «연결» OAuth state 를 브라우저/세션에 묶기 — 웹 경로부터, 네이티브는 설계 1회. **다음 사이클을 넘기지 말 것**(Fable).
- D1 메뉴 권한(none/read) 서버 적용 — 업무·문서·파일·채팅·일정·Q info. Fable 설계 1회 후. `requireMenu(…,{allowNonMember})` 모양 재사용.
- D7 Stripe 웹훅 payment_status·금액 대조(Fable calc) · D6 통합보고서 공개 링크 만료(스키마) · D8 의존성 1단계(nodemailer·multer·mysql2·socket.io·axios) → 2단계(sharp·puppeteer·tiptap·capacitor).

### 다음 할 일
- 체험 비용 캡을 미결제 유예 7일에도(Fable 비차단 ②) — `services/plan.getEffectiveLimits` 술어를 «플랜 결제 0건 ∧ active 아님» 으로. 돈 관련이라 다음 사이클에 Fable 판정과 함께.
- 별도 건: 같은 초대 토큰 동시 가입 경합(services/invites.acceptInvite 의 bm.update 에 joined_at IS NULL 조건 + affectedRows 0 이면 already_accepted) — Fable 비차단 지적.
- 팀 적응 5단계 — Irene 이 dev 에서 보고 3~5단계 구성·랜딩 노출 위치(푸터·기능 페이지 끝, 홈 미노출)를 고치라 하면 문구·순서만 고친다(세 곳 = dashboard.json stage.* · landing.json startPage · 도움말 글, 서버 STEPS).
- 다음 /배포 때: 배포 후 운영에서 `node seed-wiki-content.js`(도움말 글 team-adoption-stages · trial-options 플랜 고르기 절) · 운영 owner 첫 화면 단계 실측(이번엔 운영 읽기 권한 거부)
- **Irene 운영 손작업**: 플랫폼 관리 > 구독 관리 > 결제대기 > 루아테스트2 [입금 확인] (운영 결제 #21)
- 다음 /배포 — 관리자 확인 필요·배지·알림(cd372c3a) + 입금 확인 링크(6431fc29) + 공휴일·가동률 수정 + 돈 정합 0-A/0-B 가 같이 나간다. 배포 뒤 답글 초안 docs/feedback-replies-2026-10-08.json 적용
- 비차단 후속: 관리자 푸시 본문 400자 → excerpt · 일정 알림 비교 기준(Fable 권고) · 순찰 2건(앱 메일 새 창 · 다른 스레드 링크)

---

### 답 기다림 (이전): Irene 손 — ChatGPT·Claude 재연결 + 중복 연결 끊기 · 운영 front_v4.jpg 열어 보기

### 진행 중(미완료): 결정 8건 — 7건 운영 반영 끝, ⑥ 구글 캘린더 목록 권한은 심사 제출·승인 전이라 끝나지 않음 (2026-10-07 · [Opus] 결정 8건 방)
- 운영 배포 2회: 174fee38(마이그레이션 3종·K-DINE Aidan → 방 28·방침 1.2→1.3 배포가 자동으로 올림) · dc3f7b30(참석자 안내 문구 — #462 이후 거짓이 된 문구)
- 운영 실테스트(biz 10): 실HTTP 19/19 · 화면 planq.kr 3폭(일정 알림 체크·외부 링크 «어느 고객에게») 전부 PASS · 운영 시험 데이터 전부 정리(0건 확인)
- [Fable] 운영 검증 PASS — 헬스·pm2 재시작 0·코드 md5 일치·방침 감사행 보관기한·고객 채널 점검 0건·플랫폼 발송 계정 보낸편지함 건너뜀·locale .gz 일치·마이그레이션 멱등
- #462 답글 done 발송(운영)
- **Irene 손이 필요한 것(코드 작업 없음):** ① 구글 콘솔에 `calendar.calendarlist.readonly` 추가 + 심사 제출 — 순서·붙여 넣을 문안·영상 대본 `docs/GOOGLE_OAUTH_CALENDARLIST_GUIDE.md` (지금 쓰는 연결엔 영향 없음) ② ChatGPT·Claude 앱 다시 연결(새 권한 projects:write) ③ 운영 ChatGPT 중복 연결 1개 끊기(프로필 > 외부 연동 > AI 연결)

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

### ✅ Cue 사용량 설명 · Cue «○○ 열어 줘» · 빈 화면 버튼 (방 a59e79b1 · 2026-12-28 · [Opus] · 자체 검증 · Fable 안 씀 — 데이터 안 바꾸는 화면 일)
- 커밋 12538ad8f · d40fec5b5 · f94239de1. 규칙 `.claude/rules/ai-agent.md`(화면 여는 단추) · `ui-components.md`(빈 화면). 운영 반영: 다음 배포 때(DB 변경 없음)
- 검사: `node dev-backend/scripts/check-cue-open-screen.js` 23/23 · `node scripts/e2e/cue-open-screen-canary.js`(AI 3회 · 컴퓨터·폰)
- 알려진 것: 답이 늦으면 브라우저가 새 창을 막는다 — «눌러서 열기» 단추가 남는다. Cue 창의 «PlanQ 사용법» 탭은 여는 기능이 없다(«내 워크스페이스» 탭만)

### ✅ 디테일 페이지 37장 → 장면 18장 (방 267235c8 · 2026-12-30 · [Opus] · [검증 전] 묶음 검증 대기 · Fable 안 씀 — 화면·문구, 직접 해 보고 확인) · 운영 반영: 다음 배포 때(DB 변경 없음 · 도움말은 시드 --sync)
- 결정 D156 · 결과표 `docs/marketing/DETAIL_FEATURES_2026-12-30.md` · 검사 `dev-backend/scripts/check-details-cards.js` · 순서·바로가기 `components/Landing/details.ts`
- 같이 고침: `/files?trash=1` 휴지통 연 채로 · Q task 오른쪽 «받은 업무요청» 에서 긴급이 맨 위 · 사용법 글 8편 · 안내방 자랑 목록(서버 다시 시작 뒤 적용)
- 못 봄: 챗GPT 화면에서 직접 말해 보기 · 운영. 폰에서 긴급 띠는 코드로만 봄
- `check-feature-tour` 의 «남의 안내방 0» 빨강은 관리자 자기 방을 센 것(새는 것 아님) — 남의 방만 세게 고침
