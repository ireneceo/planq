#!/usr/bin/env node
// scripts/e2e/run.js — 하니스 러너. health-check.js 동급 게이트 (exit 0/1).
//   사용: node scripts/e2e/run.js --suite mobile           # 특정 스위트
//         node scripts/e2e/run.js --suite mobile,crosscut  # 여러 개
//         node scripts/e2e/run.js                          # 전체
//   INSPECTION_PLAYBOOK.md 참조. 신규 스위트는 SUITES 에 등록.
// ★ DB env 를 **러너가** 먼저 싣는다. 안 그러면 DB 를 쓰는 모듈이 나중에 로드되는 순간
//   `dev-backend/config/database.js` 가 스스로 process.exit(1) 한다 — 결과는 "총 실패: 0" 인데
//   **종료코드 1**. 게이트는 종료코드를 보므로 초록 스위트가 빨간불로 읽힌다(2026-09-12 tabletchrome 실측).
//   카나리마다 각자 dotenv 를 부르던 것을 여기 한 곳으로 올린다.
require('./lib/mem-slot'); // 메모리 자리표(planq-chrome) 안에서 돈다 — 맨 처음에 둔다 (lib/mem-slot.js, 2026-11-03)
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
// 상황판 «개발 사이트 로그인 관문» 통과 표식(X-Board-Gate-Test) — 모든 스위트의 브라우저·fetch 에 건다. lib/gate-header.js
require('./lib/gate-header');
// 약관·처리방침 개정 공지 띠를 «닫은 상태» 로 — 시행 전 며칠 동안 모든 화면 맨 위를 밀어 위치 검사를 거짓으로 만든다. lib/quiet-banners.js
require('./lib/quiet-banners');

/** midwidth 의 한 조각 — 조각 번호는 카나리가 도는 순간에 읽는다(MW_PART) */
const midWidthPart = (part) => {
  const m = require('./canary-mid-width');
  return { ...m, run: async (...a) => { const old = process.env.MW_PART; process.env.MW_PART = part; try { return await m.run(...a); } finally { if (old === undefined) delete process.env.MW_PART; else process.env.MW_PART = old; } } };
};

const SUITES = {
  mobile: () => require('./mobile-keyboard'),
  // 타이핑 **중** 캐럿 가시성 — mobile 스위트는 focus 만 보고 타이핑을 안 해서 이 계열이 통째로 샜다
  caret: () => require('./canary-caret-visible'),
  // Q bill 분할 결제 마킹·결제 추적 같은 상세·회차/목록 빠른 버튼·발행번호 창(고객 알림 끔) — 2026-12-15
  qbillquick: () => require('./canary-qbill-quick'),
  // 대시보드 업그레이드(띠·2칸·회사 현황 역할) · 통계 «PDF 보고서» 버튼 — 2026-12-15
  dashupgrade: () => require('./canary-dashboard-upgrade'),
  // 에디터 업로드 주소 — 프론트 문자열과 백엔드 라우트를 컴파일러가 안 이어준다(#378 실측 404)
  editorupload: () => require('./canary-editor-upload'),
  // RichEditor(Q info·Q Task) 이미지 크기 조절 — Q docs 는 imgresize 가 따로 본다(#378 통일)
  richresize: () => require('./canary-richeditor-resize'),
  narrowtext: () => require('./narrow-text-audit'),   // 세로로 쌓인 텍스트 (제목 붕괴)
  crosscut: () => require('./canary-crawl'),   // 표시명(계정명) 누출 카나리 크롤
  aiusage: () => require('./canary-ai-usage'),   // 관리자 AI 사용량 — 운영·개발·OpenAI 한 화면(3폭×ko/en)
  usagemembers: () => require('./canary-usage-members'),   // 사용 통계 — 줄을 누르면 멤버 표가 화면 안에(3폭) (2026-12-29)
  usagetags: () => require('./canary-usage-tags'),   // 사용 통계 — 이름이 길어도 꼬리표는 온전(3폭·대조군) (2026-12-29)
  usagedevices: () => require('./canary-usage-devices'),   // 사용 통계 — 기기별 사용 카드·많이 연 메뉴(3폭) · 신호의 device 값 (2026-12-30)
  l1: () => require('./canary-l1'),             // L1 개인자원 누출 카나리 (백엔드 API 크롤)
  tenant: () => require('./canary-tenant'),     // 멀티테넌트 격리 카나리 (비멤버 biz 403 실증) — **GET 전용**
  // 일괄 **쓰기** 격리 (2026-09-17 Fable 22차 소견). 정적 문자열 검사는 우회된다 —
  //   `resolveBulkTargetIds` 앞에 한 줄 끼우면 카나리는 초록인데 남의 메시지 34→0 이었다.
  //   판정은 응답이 아니라 **DB** 다: 실제 결함이 `updated:0` 이라고 답하면서 데이터를 고쳤다.
  tenantwrite: () => require('./canary-tenant-write'),
  mail: () => require('./canary-mail-triage'),  // 메일 판정 카나리 (실 mailparser 헤더 — 조용히 눈감는 계열)
  mailimpersonation: () => require('./canary-mail-impersonation'),  // 메일 사칭 판정 (양성 8·음성 8·반증 2 — docs/MAIL_IMPERSONATION_DESIGN.md §8)
  // 메일 **검색**이 조용히 누락하지 않는가 (2026-09-15 Irene: "보낸 사람 이름으로 검색해도 안 나와").
  //   흔한 단어가 섞이면 옛 LIMIT 1000(무정렬)이 27% 를 잘라내고 있었다 — 오류 없이.
  mailsearch: () => require('./canary-mail-search'),
  // 검색 중 답장을 보내고 그사이 검색을 지우고 탭을 옮겨도 목록이 지금 조건인가 (2026-10-21 Irene 신고 — 발송 후 옛 조건 loadList 가 덮어썼다)
  mailsearchreply: () => require('./canary-mail-search-reply'),
  mailrt: () => require('./canary-mail-realtime'), // #205 실시간 반영 — 한 탭에서 내린 행이 다른 탭에서도 사라지는가
  handles: () => require('./canary-panel-handles'), // 패널 토글 화살표 중복 카나리 (접힘 상태에서만 드러남)
  mobilechrome: () => require('./canary-mobilechrome'),  // 폰 상단 크롬 충돌 계열(제목 크기·빈 줄·오버레이·드로어·메뉴 재클릭)
  tabs: () => require('./canary-tabs'),
  tabtitle: () => require('./canary-tab-title'),
  collapsed: () => require('./canary-collapsed'),        // 좌측 메뉴 접힘 × 전 루트 빈 화면
  docscollapse: () => require('./canary-docs-collapse'), // 문서 **편집 중** 리스트 접기 — 보기 모드에서는 재현 안 됨
  gdrivesync: () => require('./canary-gdrive-sync'),    // Drive 역방향 종단 — 실제 Drive 파일을 만들고 고쳐서 본다
 // 탭 이름이 내용으로 유지되는가 — LRU 정지(alive:false)로 pane 이 언마운트돼도 되돌아가면 안 된다
         // ⑥ 멀티탭 트리 스왑(형제 라우터 무크래시·keep-alive·shell 무회귀)
  hlock: () => require('./canary-qtalk-hlock'), // #245 Q Talk 가로 잠금 — overflow-y:auto 만 두면 반대축이 auto 로 강제(grep 불가)
  // 서브헤더가 스크롤 후 **실제로 붙어 있고 안 가려지는가** (2026-09-03 Irene: "스티키 기능 안되고 헤더 아래로 들어간다").
  //   hlock 과 같은 계열의 반대쪽이다 — 저기는 가로가 세로를 잠그는 것을, 여기는 그 결과로 sticky 가
  //   엉뚱한 스크롤러에 묶이는 것을 본다. 둘 다 CSS grep 으로는 안 잡힌다(선언은 정상으로 보인다).
  sticky: () => require('./canary-sticky'),
  // Q docs 머리줄·두 밴드가 스크롤에 **딸려 올라가지 않는가** (2026-09-15 Irene 신고).
  //   ★ 위 sticky 스위트는 **computed position 이 sticky 인 요소만** 훑는다. 이 결함에서는
  //     좌측 머리줄이 애초에 sticky 가 아니고 우측 밴드는 데스크탑에서 static 이라
  //     훑을 대상이 0건 → 아무 말 없이 초록이었다. 그래서 선언이 아니라 **결과(y)** 를 잰다.
  docsheader: () => require('./canary-docs-header'),
  // 같은 결함이 **다른 화면에도** 있는가 — 전 앱 라우트 × 3폭 머리줄 드리프트 (Irene 2026-09-15:
  //   "다른 모든 곳도 체크해"). 화면마다 눈으로 보는 것은 답이 아니다 — 기계가 전수로 센다.
  headerdrift: () => require('./canary-header-drift'),
  bodygutter: () => require('./canary-body-gutter'),
  fab: () => require('./canary-fab-reach'),
  mailfwd: () => require('./canary-mail-forward'),   // 전달 컴포저 — 원문 미리보기가 **실제 높이**를 갖는가
  // 메일 상세에서 **첨부가 본문 바로 아래**인가 (2026-09-18 신고).
  //   DOM 순서가 아니라 **화면 y** 로 잰다 — JSX 순서만 보면 CSS 로 뒤집혀 있어도 초록이다.
  mailattach: () => require('./canary-mail-attach-order'),
  mailzoom: () => require('./canary-mail-zoom'),
  mailimage: () => require('./canary-mail-image'),   // #378 메일 본문 이미지 — 드래그가 무시되는지 눈으로 구별이 안 되는 계열
  dropdowns: () => require('./canary-dropdowns'),   // 알림↔새소식 규격 일치 + 새 탭으로 열기
  // 초대 인앱 알림 클릭(/invite 는 앱 셸 밖) — 탭 모드에서 빈 탭이 되지 않고 수락 화면이 보이는가 (2026-10-15 Fable D4-4)
  invitenotify: () => require('./canary-invite-notify'),
  imgresize: () => require('./canary-image-resize'),
  mobileboot: () => require('./canary-mobile-boot'), // 콜드스타트 착지 · 재진입 즉시표시 · Cue 키보드 (저장소+뷰포트+키보드가 합쳐진 뒤에만 존재)
  trash: () => require('./canary-file-trash'),
  // 서명란·서명본·우리 측 서명 (2026-09-22). API 가 맞는데 **화면에 안 보이는** 계열이라
  //   rect + elementFromPoint + 실제 테두리 색으로 잰다. 대조군: 동의 전 제출 막힘 · 남의 칸은 강조 아님.
  signature: () => require('./canary-signature-field'),
  // 멤버 메뉴 권한 «숨김» 을 화면이 따른다(0-E E-2) — 사이드바·검색·주소 직접 진입·새로고침 없는 복귀 · 3폭
  menuhide: () => require('./canary-menu-hide'),
  // 고객행 메일 — 누구 이름·답장은 어디로·정말 나갔나를 화면이 사실대로 말한다 (ws 6 회신 있음 / ws 7 없음 · 3폭)
  mailsender: () => require('./canary-mail-sender'),
  // Q task 주소 ↔ 탭 — /tasks?tab=workspace-* 를 전체 업무로 바로잡는다 · 새로고침·뒤로 가기 · 역할 3 × 2폭
  tasktaburl: () => require('./canary-task-tab-url'),
  // 초대 링크 → 로그인/가입·구글 시작이 돌아갈 곳(redirect)을 잃지 않는다 · 409 우리 문장(0-F F-2) · 3폭
  invite: () => require('./canary-invite'),
  // 서명 **전체 여정** — 멤버 서명 → 고객이 링크·인증번호로 서명 → 완료 → 고정본·PDF.
  //   조각별 검사(signature)와 다른 축이다: 끝까지 걸어야 «중간에 막히는» 것이 드러난다.
  signflow: () => require('./canary-signature-flow'),
  // 서명 항목(2026-10-05) — 손으로 적은 자리 바꾸기 · 자리 없는 문서 막힘 · 칸 2개(그리기+이미지) · 3폭
  signitems: () => require('./canary-signature-items'),
  // 서명 요청 «보내기 전 미리보기» · 이름을 비웠을 때의 결과 안내 · 문서에서 찾은 이름 — 끝까지 걸어 보내기 직전까지, 발송 0 · 3폭 (2026-12-29)
  signpreview: () => require('./canary-sign-preview'),
  // 확인필요 «서명» 항목 → 서명 화면에 문서가 보인다 · 웹(새 창) + 앱 흉내(아이패드 탭 모드 · 폰) (2026-10-09)
  signinbox: () => require('./canary-sign-inbox-open'),
  // 서명 문서 공개 범위 바닥(2026-10-23 Fable) — 서명·확인 요청이 살아 있으면 «나만 보기» 금지 · 보낼 때 L2 로 올림 · 좁히기 409 · 실 HTTP(화면 없음)
  sigfloor: () => require('./canary-signature-visibility-floor'),
  // 앱 구글 로그인 창(2026-10-16) — 새 앱: iOS 로그인 창 · 취소 시 묻지 않음 / 옛 앱: 전체 화면 · 로그인 전 닫으면 코드 입력창 안 뜸(+양성 대조군)
  nativelogin: () => require('./canary-native-login'),
  // 문서 복사 + 상단 버튼 정리 (2026-09-22). 복사본에 서명·공유 링크가 따라가면 원본인 척하게 된다.
  docsdup: () => require('./canary-docs-duplicate'),
  // 설문 v2 Phase 1(2026-10-12) — 새 문서 «설문» · 네 탭 · 보내기 확인 단계에 주소 · 개인 링크 1회 응답 · NPS 카드 · 일반 표에 통계 없음 · 3폭
  survey: () => require('./canary-survey'),
  // 고객 안내 메일(2026-12-28) — 대표만 단추 · 3단계 · 미리보기 주소 전부 · 확인창 · 기록 = DB · 더 받지 않기 화면(열기만으로 0줄) · 3폭
  clientnotice: () => require('./canary-client-notice'),
  intake: () => require('./canary-intake'),
  // 「지금 결제하면 1개월 추가」(2026-09-23) — 선불 2개월. 카드가 보이는가·문구가 서버 개월과 같은가·
  //   모달이 «2개월» 을 말하는가. 자격 없는 계정에서는 **안 보이는 것이 정답**이라 그대로 판정한다.
  prepay: () => require('./canary-prepay-bonus'),
  // 해외 결제 화면(2026-12-08) — 영어+해외 = $·원화 흔적 0 · 결제창 카드만 · 대조군 한국 고르면 ₩ · 한국어면 원. 3폭.
  billingcountry: () => require('./canary-billing-country'),
  // 휴가 알림 딥링크(#424) — 서버가 만든 `?leave=<id>` 를 **읽는 곳이 0곳**이었다.
  //   ★ 탭 keep-alive 로 같은 data-row-id 가 둘이 될 수 있어 «보이는 것» 으로 판정한다.
  //   ★ 이미 처리된 신청도 막다른 길이 아닌지 같이 잰다(대기 목록엔 없다).
  leavelink: () => require('./canary-leave-deeplink'),
  leavetypes: () => require('./canary-leave-types'),
  // Q sale 우측 패널이 **한 벌인가** — 문의로 열어도 고객 액션이 있는가 · 이름 중복 · 푸터 한 줄 ·
  //   저장 액션이 묻고 나서 나가는가 · **패널이 열려도 뒤 목록이 스크롤되는가**(2026-09-13 계약 변경).
  //   전부 CSS·런타임이 합쳐진 뒤에만 존재하는 종류라 정적 검사로는 안 잡힌다.
  salepanel: () => require('./canary-sale-panel'),
  // 프로젝트 상세 탭 — 순서·노트 탭이 Q Note 본체인가·정보 탭이 Q info 규격인가·고객 프로필 연결.
  //   순서와 색은 **렌더 뒤에만 존재**한다(배열 grep 은 화면 순서를 증명하지 못한다).
  projecttabs: () => require('./canary-project-tabs'),
  // 업무 목록 열 좌우 이동·폭 조절 — 머리·행 정렬(양성 대조) · 끌기 · 폭 · 목록 폭 기준 자동 빠짐 · 폰 · 깨진 저장값 (2026-10-27)
  tablecols: () => require('./canary-table-columns'),
  projectrefs: () => require('./canary-project-refs'),   // 문서·파일 다른 프로젝트 연결(2026-10-27, docs/PROJECT_REFS_DESIGN.md)
  // 프로젝트 «자료» 탭(문서·노트·파일)이 **같은 디자인**인가 — 바탕색·여백·시작점 3폭.
  //   2026-09-13 에 「했다」고 적어 두고 화면은 달랐다. 글이 아니라 기계가 센다.
  projtabstyle: () => require('./canary-project-tab-style'),
  consultlinks: () => require('./canary-consult-links'),
  // 알림을 눌러 **그 화면에 닿는가** + 오프라인 폴백에서 서버로 돌아오는가 (앱이 좌초하던 계열)
  pushdeeplink: () => require('./canary-push-deeplink'),
  traysync: () => require('./canary-tray-sync'),   // 앱에서 읽은 알림이 휴대폰 알림창(삼성 아이콘 숫자)에서도 지워지는가(fb#484)
  // 데스크탑 앱(Electron, desktop/) — 실제 앱을 xvfb 로 띄워 팝아웃 다중 고정·알림 1회·로그인 복귀·탐색 잠금(docs/DESKTOP_APP_DESIGN.md §8)
  desktop: () => require('./canary-desktop'),
  // 데스크탑 앱 2단계 C·E — 빠른 업무 추가 단축키(수식키 검증 양성 대조군)·점프 목록 허용 목록(docs/DESKTOP_APP_PHASE2.md §4-3·§4-5)
  desktopquick: () => require('./canary-desktop-quick'),
  // 데스크탑 앱 2단계 D — 연결 끊김 화면(서버 없음·502 대조군·자동 복귀·다시 연결)
  desktopoffline: () => require('./canary-desktop-offline'),
  // 데스크탑 앱 Ctrl/Cmd+1~9 워크스페이스 바로 전환 + 보통 크롬 대조군(2026-12-21)
  desktopws: () => require('./canary-desktop-wsswitch'),
  // 문서 표 [폭 맞춤] — 누른 뒤 오른쪽에 빈 여백이 남지 않는가 · 열이 균등한가.
  //   colgroup·CSS·컨테이너 폭이 합쳐진 뒤에만 존재하는 종류라 정적 검사로는 못 잡는다.
  tablefit: () => require('./canary-table-fit'),
  // 문서 편집기 찾기·바꾸기(⌘F·⌘⇧H) + 밑줄·구분선 — 3폭 · 서식 보존 · 실행 취소 한 번
  docfind: () => require('./canary-doc-find'),
  docmd: () => require('./canary-doc-md-shortcut'),   // 모바일 «# » 변환·iOS 붙여넣기(2026-10-24)
  pasterich: () => require('./canary-paste-rich'),   // 글+그림+영상 한꺼번에 붙이기(2026-11-04)
  edctx: () => require('./canary-editor-ctx'),   // 문서 표 긴 링크 줄바꿈 + 편집기 우클릭 메뉴(2026-10-25)
  // 표 글자 서식(색·크기·굵게) + 행/열 끼워넣기 — 문서 안 표(편집기) 2폭 · 표 문서(그리드) 3폭
  tablestyle: () => require('./canary-table-style'),
  tablefill: () => require('./canary-table-fill'),
  tablemenu: () => require('./canary-table-menu'),
  posthistory: () => require('./canary-post-history'),
  // 저장된 문서 **보기** 화면의 표 — 테두리가 중간에 끊기지 않는가.
  //   tablefit(편집기)과 **일부러 가른 스위트**다. 한 런에 넣으면 편집 초안 때문에
  //   페이지 이탈이 끝나지 않아 검사가 멈춘다(2026-09-13 실측 17분 행).
  tableview: () => require('./canary-table-view'),
  publiclang: () => require('./canary-public-lang'),
  detailopen: () => require('./canary-detail-open'), // 상세가 실제로 열리는가 — 딥링크 소생 + "없음" 을 말하는가(침묵 금지)   // 파일 휴지통 — 삭제를 되돌릴 수 있는가(백엔드 아닌 **화면**에서)

  aiopen: () => require('./canary-ai-open'),    // AI 진입 모달이 **눌러서 뜨는가** (early return 아래 훅 = React #310, 런타임에만 드러남)
  rowtags: () => require('./canary-row-tags'),  // 행 태그 버튼이 **눌리는가** (존재 검사로는 button-in-button 을 못 잡는다)     // 우하단 도크 FAB 도달성 — 겹침은 두 파일 CSS 가 합쳐진 뒤에만 존재(정적 검사 불가)
  toggles: () => require('./canary-toggles'),  // 자동저장 토글이 **눌러서 저장되는가** — API 직접 호출 테스트는 화면이 그 API 를 안 부르는 것을 못 잡는다
  csp: () => require('./canary-csp'),
  // 상단 크롬 9 뷰포트 — 탭 게이트·두 겹 여부·탭바 오프셋·사이드바 도달성. 세 CSS 파일이
  // 합쳐진 뒤에만 존재하는 종류라 정적 검사로는 안 잡힌다(2026-09-06 태블릿 96px 겹침).
  // 모달이 **어떤 층 안에서도 최상위로 보이는가** — z-index 숫자는 조상이 층을 만들면 무의미하다.
  //   사이드바 안에서 그려진 모달이 우측 상세 패널 뒤로 깔리던 계열(2026-09-07 Irene 신고).
  //   정적 검사(guard --category=modalportal)는 "포털을 쓰는가" 만 본다 — 실제로 보이는지는 여기서.
  modaltop: () => require('./canary-modal-top'),
  // 메일 본문 iframe 이 내용만큼 커지는가 — srcdoc 은 부모 CSP 를 물려받아서
  //   인라인 스크립트가 조용히 죽으면 높이가 추정치에 고정된다(2026-09-07 운영 신고).
  mailframe: () => require('./canary-mail-frame'),
  // 다른 기기에서 바꾼 것이 **보고 있는 화면에 즉시** 오는가 (CLAUDE.md §16).
  //   근태는 되는데 포커스만 소켓 리스너가 없어 30초 폴링에 의존하고 있었다 —
  //   같은 계열에서 한쪽만 빠지면 "어떤 건 되고 어떤 건 안 되는" 것으로 보인다. 둘을 같이 잰다.
  realtime: () => require('./canary-realtime'),
  // 상세 밴드2 — 폰에서 **몇 줄이고 칩이 성한가**. 줄 수만 보면 2026-09-06 의 음절분해 회귀를
  //   다시 부르고, 칩만 보면 "항상 2줄" 로 되돌아간다. 둘을 한 검사에 묶는다.
  mailband: () => require('./canary-detail-band'),
  crash185: () => require('./canary-crash-185'),
  chromeoffset: () => require('./canary-chrome-offset'),
  // 업무 책임선이 **화면에서도** 지켜지는가 — description=작성자만 / body=담당자만.
  //   서버만 막으면 화면은 열려 있고 저장만 403 이 되는 "저장 실패" 가 된다.
  //   임시 platform_admin 계정으로 본다(기본 하니스 계정은 owner 라 옛 백도어를 안 밟아
  //   양성 대조군이 안 뒤집혔다 — 2026-09-07 실측).
  respline: () => require('./canary-responsibility-line'),
  // 확인 필요 ↔ Q Task 배지가 **같은 것을 세는가** (2026-09-07 신고: 3건인데 2건, Q Task 는 배지 자체가 없음).
  //   '보낸 업무요청' 수집기가 아예 없었다. 실호출 + 양성/음성 대조군으로 잰다 —
  //   시드를 넣으면 오르고 지우면 돌아와야 하며, 내가 컨펌자인 업무는 두 번 세면 안 된다.
  inboxcount: () => require('./canary-inbox-count'),
  talkbadge: () => require('./canary-talk-badge'),   // 채팅 읽음 → 좌측 Q talk 배지 실시간 · 응대 중 문의는 배지에 안 섞임(2026-12-09)
  // "업무 추가" 가 **어디서 열어도 같은가** (2026-09-12 Irene: "업무추가 팝업이 왜 새거야?").
  //   존재 검사로는 안 잡힌다 — 세 벌이 다 있었고 내용이 달랐다. 필드 집합을 **서로** 비교한다.
  taskaddparity: () => require('./canary-task-add-parity'),
  // 파일을 폴더로 끌어다 놓기 — 서버 이동 API 는 있었는데 화면에 드롭 존이 없었다.
  //   ★ 전용 MIME 으로만 받는지도 같이 잰다(text/plain 으로 받으면 아무 텍스트나 이동이 된다).
  folderdnd: () => require('./canary-folder-dnd'),
  // 업로드 배치가 조용히 잘리지 않는가 (2026-09-24). 429 를 «대기» 로 읽고 스스로 이어서 올리는가 ·
  //   끝내 실패했을 때 [전체 재시도]·[실패 목록 지우기] 로 **한 번에** 조치할 수 있는가.
  //   ★ 429 는 network 계층에서 주입한다 — 실제로 상한을 때리면 느리고 잔여가 남는다.
  uploadretry: () => require('./canary-upload-retry'),
  // 폴더 삭제가 «묻는가» · 폴더째 업로드 손잡이 · 같은 이름이면 «묻는가» (2026-09-24).
  //   서버 문은 실 API 로 따로 확인했다 — 여기서 재는 것은 «그 문이 화면에서 열리는가» 다.
  folderops: () => require('./canary-folder-ops'),
  // 같은 이름 재업로드 — **폴더 계열과 분리한다**(2026-09-24). 한 브라우저에서 이어 붙이면
  //   앞 구간이 화면을 옮기고 트리를 접어 뒤 구간이 무너졌다(실측: 같은 코드로 17/4 ↔ 15/타임아웃).
  dupname: () => require('./canary-dupname'),
  // 게스트 링크가 **누가 보낸 것인지 말하는가** (2026-09-24, CLIENT_ENTRY P0-①) — 이 무인증 표면을 재는
  //   첫 검사. 응답 원문 화이트리스트 · 외부 로고 차단 · 3폭 가시성 · workspace 제거 대조군 · 회수 404.
  guestentry: () => require('./canary-guest-entry'),
  // 워크스페이스 공개 페이지 P1 — 설정 탭·창구 안내·Q sale [우리 페이지] 3폭 + 가림 대조군 (docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §10)
  wspage: () => require('./canary-wspage'),
  // 공개 페이지 «멤버 소개» — 대표 스위치 ∧ 본인이 올린 명함 · 네 문 · 키 8개 · 하나씩 뒤집기 · 창구 재확인 주소 (2026-12-23)
  wsmembers: () => require('./canary-workspace-members'),
  // 폰·태블릿 우측패널 뒤로=닫기 · 메뉴 맨 위 · 메일 쓰기 모드 · 폴더 전체 선택 (2026-09-29, #437·#441·#436·#427)
  mobilepanels: () => require('./canary-mobile-panels'),
  // 우하단 바로 열기 8항목 × 3폭 — 열기·취소·뒤로·저장 뒤 «다시 안 열림» (2026-11-06, 폰 업무추가에서 못 나가던 것)
  dockexit: () => require('./canary-dock-exit'),
  cuehistory: () => require('./canary-cue-history'),
  cuetasks: () => require('./canary-cue-tasks'),   // Cue 업무 목록·지금 상태(2026-12-26 P1-A)
  // 화면 깨짐 전수 점검 — 주요 18화면 × 3폭 가로 넘침·버튼 겹침·안 그려진 버튼 (2026-09-29, 대조군 포함)
  screenbreak: () => require('./canary-screen-break'),
  // 폰 전 화면 — 상단 헤더 통일 · 크롬(헤더+서브헤더+필터) 비율 · 입력 누르기 전/중/후 복원 (2026-09-30)
  mobilesweep: () => require('./canary-mobile-sweep'),
  noticesettings: () => require('./canary-notice-settings'),   // 알림 설정 묶음·자물쇠 · 안내방 알림 끄기 · 중요 공지 · 체험 띠 접기 · 멘션 놓침 3폭(2026-12-31)
  teampresence: () => require('./canary-team-presence'),   // #429 동료 오늘 상태 — 고객 403·3폭·실시간
  attntracking: () => require('./canary-attn-tracking'),   // 멤버별 «출퇴근 안 함» — 설정 스위치·확인창·멤버 화면 3폭(2026-11-24)
  attnswitchlabel: () => require('./canary-attn-switch-label'),   // 내 근태 스위치 3줄 — 글자를 눌러도 저장까지 되는가(2026-12-22)
  attnpromptroles: () => require('./canary-attn-prompt-roles'),   // 출근 묻기 창 역할별 — 대표 나만 끄기·설정 / 멤버 없음 / 플랫폼 관리 화면 없음(2026-12-07)
  candmerge: () => require('./canary-candidate-merge'),   // 업무 후보 합치기 — 체크·바·창·제안 띠·합친 뒤 DB (2026-12-07)
  candowner: () => require('./canary-candidate-owner'),   // 업무 후보 — 왜 내 것·한 번에 버리기·되돌리기·남의 것은 개수만 (2026-12-28)
  chatfileextract: () => require('./canary-chat-file-extract'),   // 대화 내보내기 파일 «업무 찾기» 칸·창 3폭 · 대화 아닌 파일 대조군 (2026-12-17 · LLM 안 부름)
  landingfirst: () => require('./canary-landing-firstvisit'),   // 공개 페이지 캐시 없는 첫 방문 크래시(returnObjects 레이스)
  marketingtags: () => require('./canary-marketingtags'),   // 랜딩 마케팅 측정(GTM) — 랜딩·가입만 싣기·동의(한국 기본/그 밖 허용 전 0)·범위 밖 새로 읽기·가입 전환 1회·ID 스위치
  openaipixel: () => require('./canary-openaipixel'),   // OpenAI(ChatGPT 광고) 픽셀 — 랜딩 3개·홈만 · 입력 화면 0 · 주소 안 실림 · 동의 끄기 · 공지 7일 (OPX_CONTROL=1 대조군)
  adlanding: () => require('./canary-adlanding'),   // 광고 랜딩 — 진단·가입 버튼 첫 화면(360·820·1440 · ko/en) · 머묾/신청 사건 · gclid 값 0 (2026-12-29)
  kofirst: () => require('./canary-ko-first'),   // 구글봇(영어 브라우저)도 한국어 주소를 한국어로 · 링크 언어 전수 · 띠·KO/EN·로그인·앱 (2026-12-28 · 대조군 KOFIRST_BASE=https://planq.kr KOFIRST_ONLY=bot)
  seolinks: () => require('./canary-seo-links'),   // 비교 모음 3폭 ko/en · 글↔기능↔시작 링크 = 검색용 규칙 · 없는 페이지 noindex(로그인·앱은 종전대로) (2026-12-31 · 대조군 SEOLINKS_BASE=https://planq.kr)
  enfirst: () => require('./canary-en-first'),   // 한국어 브라우저로 /en/… 를 열어도 첫 프레임부터 영어 · KO/EN·한국어 주소·로그인 그대로 (2026-12-25)
  startcall: () => require('./canary-startcall'),   // 무료 시작 상담 30분 신청 화면 — 칸 6·옛 주소 이동·들어가는 길·완료 글(보내기는 가로챔, 2026-12-29)
  receiptcountry: () => require('./canary-receipt-country'),   // 회사가 사업자등록한 나라·국내/해외 고객 3폭 — 대조군 = 국내 고객·한국 회사 (2026-12-30 · D149)
  notionimport: () => require('./canary-notion-import'),   // 노션에서 옮기기 — 연결→견적→옮기기→맞춰 보기→되돌리기 3폭(가짜 노션) · 공개 버튼 열림/닫힘(대조군)
  homestory: () => require('./canary-home-story'),   // 홈 «겪는 말 6장·시작 절차·자주 묻는 것» · 상담 링크 4곳 · 폰 길이(대조군 HS_CONTROL=1, 2026-12-29)
  brochure: () => require('./canary-brochure'),   // 소개자료 PDF 내려받기 — 공개 주소·PDF 구조·/brochure 3폭·들어가는 길 (BROCHURE_CONTROL=1 대조군, 2026-12-24)
  publicscroll: () => require('./canary-public-scroll'),   // 공개 페이지 이동 스크롤(2026-12-25) — 새 화면 맨 위·뒤로 보던 자리·#항목 3폭 (PSCROLL_CONTROL=1 대조군)
  landinggnb: () => require('./canary-landing-gnb'),   // 랜딩 상단 메뉴 정리(2026-10-12 Fable) — 메뉴 5·리소스·문의 버튼·시트·소개 순서 4폭 (LGNB_CONTROL=1 대조군)
  landingreveal: () => require('./canary-landing-reveal'),   // 공개 페이지 스크롤 등장 구역 — 긴 목록·전 페이지 3폭 (2026-12-22 /insights 빈 화면) (LRV_CONTROL=1 대조군)
  landingtype: () => require('./canary-landing-type'),   // 공개 페이지 글자 크기 = landingType.ts 기준값만 · 넘침 · 같은 줄 카드 높이 3폭 ko/en (LTYPE_CONTROL=1 대조군, 2026-12-30)
  landingoverlay: () => require('./canary-landing-overlay'),   // 랜딩 폰·태블릿 펼침 메뉴 ↔ 동의 띠·설정 창·Q helper 순서(2026-12-17) 4폭 (LOV_CONTROL=1 대조군)
  accountsecurity: () => require('./account-security-canary'),   // «보안» 화면·본인 확인 창·보안 메일 링크 3폭 ko/en — 스위치 켠 서버를 따로 띄운다 (2026-12-30)
  secondfactor: () => require('./second-factor-canary'),   // «보안» 화면·본인 확인 창·보안 메일 링크 3폭 ko/en — 스위치 켠 서버를 따로 띄운다 (2026-12-30)
  mailblocked: () => require('./canary-mail-blocked'),   // 메일 서버 막힘 안내 — 등록·설정 카드·초안·노란 줄·풀림·관리자 3폭 (2027-01-02) (MBK_CONTROL=1 대조군)
  mailviewers: () => require('./canary-mailviewers'),   // 공용 메일함 «볼 수 있는 사람» 3폭·확인창 수·실시간 (2026-12-19) (MV_CONTROL=1 대조군)
  quicknav: () => require('./canary-quicknav'),   // 사이드바 «빠른 이동» 즐겨찾기 줄 6폭 (2026-12-19) (QN_CONTROL=1 대조군)
  diagnosis: () => require('./canary-diagnosis'),   // #426 무료 자가진단 — 3폭 진입·12문항·결과·서버 합계
  // M3-d 시작 안내 체크리스트 — 묶음·자격·단계 양성/음성·사람별 닫기(실 HTTP) · 대시보드/설정 최상단 3폭
  onboarding: () => require('./canary-onboarding'),
  // 가입 직후(/welcome)·막힘 한 줄 (2026-12-29 docs/FIRST_DAY_DESIGN.md) (FD_CONTROL=1 대조군)
  firstday: () => require('./canary-firstday'),
  // 첫날 3단계(/first) — 고객사 → 붙여 넣기 → 담당·마감 (2026-12-30) (FR_CONTROL=1 대조군 · 진짜 AI 3회)
  // 쓸 기능 고르기 — 새 워크스페이스 대표만 · 미리 체크 · 말풍선 1회 · 다시 켜기 (2026-12-31)
  firstmenus: () => require('./canary-firstmenus'),
  firstrequest: () => require('./canary-firstrequest'),
  // 맡기기 = 초대 — 완료 화면·업무 상세에서 이메일로 맡기기 → 초대 화면 → 합류 착지 (2026-12-30) (HO_CONTROL=1 대조군)
  handoff: () => require('./canary-handoff'),
  // 첫날 앱 안 화면 — 붙여 넣기 카드·줄인 메뉴·맡은 일·막힘·고객 링크 + 옛 워크스페이스 대조군 (2026-12-31) (FDD_CONTROL=1 · 진짜 AI 3회)
  firstdayd: () => require('./canary-firstday-d'),
  briefvis: () => require('./canary-brief-visibility'),   // 자료 정리 화면의 공개 범위 표시·바꾸기·좁게 저장된 까닭 (3폭 · AI 호출 0)
  projectlink: () => require('./canary-project-link-access'),
  // 알림 켠 직후 «근무 시간에만 받을까요?» 한 번 (2026-12-15 · Fable UX 설계)
  workhoursnudge: () => require('./canary-workhours-nudge'),
  // 앱 설치 권유(데스크탑 앱·폰 앱) — 노출 매트릭스·쉼·양보·데스크탑 앱 안 폰 QR·폰 배너 주소 (2026-12-15 · Fable UX 설계)
  appnudge: () => require('./canary-app-nudge'),
  mobileopen: () => require('./canary-mobile-open'),   // 폰 브라우저 «앱으로 보기» 띠 · planq://open 받기 (2026-12-28 · D125)
  macswitch: () => require('./canary-mac-switch'),
  agentconsent: () => require('./canary-agent-consent'),   // #439 AI 앱 연결 — 동의 화면 3폭·연결 이동·연결된 AI 앱
  saleextract: () => require('./canary-sale-extract'),   // #382 상담 기록 → 업무 추출 — 3폭 보임 · AI 창에 기록 전문
  eventnotify: () => require('./canary-event-notify'),   // #462 일정 알림 선택 — 등록 체크·변경 확인창·알리지 않음 0·알리기 1(양성 대조군)
  eventplace: () => require('./canary-event-place'),   // 일정 추가 장소 [오프라인|온라인] 토글 — 3폭 칸 보임·보이는 칸만 저장·둘 다(양성 대조군)
  eventplacesearch: () => require('./canary-event-place-search'),   // 일정 위치 장소 자동완성 — 3폭 목록·고르기·hold 0건/대조군 1건·닫을 때 저장
  phonefooter: () => require('./canary-phone-footer'),   // 폰 전면 패널·팝업 버튼 줄 고정 안 함 — 3화면 × 4폭 · 키보드 흉내 · 아래 틈 픽셀
  eventmaterials: () => require('./canary-event-materials'),   // #411 일정 미팅자료 — 3폭·추가·떼기·«알릴까요» · 안 누르면 0건
  holidaycap: () => require('./canary-holiday-capacity'),   // #424 근무일·휴일 — Q task 가용시간 3폭·서버 일치·실시간
  salecandidates: () => require('./canary-sale-candidates'),   // 문의 후보 탭 — 3폭 단추 보임·처리·되돌리기·오래된 메일·빈 화면(2026-12-26 D107)
  linksuggest: () => require('./canary-link-suggest'),   // 연결 제안 — 3폭 묻는 줄·연결·아니요·되돌리기·문서 연결(2026-12-29 D137)
  saleintake: () => require('./canary-sale-intake'),   // #449·#450 상담 유입 — 설정 카드·상담에 안 섞임·메일 표시·폰 문 3폭
  // 공유 받기 (#434 ①) — SW 캐시를 채워 같은 입구로: 파일→프로젝트 폴더(새 폴더) · 채팅→대화방 · 문서. 만든 것 정리.
  sharereceive: () => require('./canary-share-receive'),
  // Q task 헤더 «전체 업무에서 찾기» (#430) — 3폭 버튼 가시성 · 끝난/남의 업무 검색 · 눌러서 상세 · 빈 상태 대조
  taskquicksearch: () => require('./canary-task-quick-search'),
  // 고객 창구 상담 예약 (2026-09-25, CLIENT_ENTRY P2) — 방문자 신청(3폭) → 팀 승인(확인창이 받는 주소를 말하는가)
  //   → 방문자 «확정» · 설정 카드 3폭 · 끄면 탭이 없다(음성 대조). 서버 판정은 실 HTTP 검사가 따로 잰다.
  // 종일 일정 날짜 (2026-10-07, docs/ALLDAY_EVENT_DATE_DESIGN.md) — 기기 시간대 3개(서울·KL·LA) × 폭: 하루·이틀·매주 반복·옛 부호화·업무 마감이
  //   기대 칸에만 · 상세 날짜 글자 동일 · LA 기기 등록 창 «오늘» = DB 날짜. 양성 대조군: E2E_CONTROL_DIR=<옛 빌드>.
  allday: () => require('./canary-allday-date'),
  // 폰 일정 목록 보기 «오늘» 맨 위 (2026-11-07 두 번째 신고) — 그대로 · 로딩 중 손가락 닿음(양성 대조군: 옛 코드 실패) · 사용자가 끈 자리 유지 · 다음 달→오늘. 폰 390·360.
  agendatoday: () => require('./canary-agenda-today'),
  qnotenewnote: () => require('./canary-qnote-newnote'),
  // 편집기 처음 그리기 — 없앤 편집기를 만져 «새 메모» 가 오류 화면으로 죽지 않는가(대조군 포함 · 2026-12-22)
  editormount: () => require('./canary-editor-mount'),
  qnotemyrole: () => require('./canary-qnote-myrole'),    // Q note «내 역할» 답하는 쪽/듣는 쪽(2026-12-08) — 설정 창 칩·노트 토글·카드 배지 3폭 · 실제 말소리 wav(STT 1분 미만)
  qnoteprep: () => require('./canary-qnote-prep'),      // Q note 미팅 준비 — 사전 메모·옆 패널/드로어·«다음 물어볼 것»·점검 칸 3폭(2026-12-14)
  qnotesummary: () => require('./canary-qnote-summary'),   // Q note 간략요약/총정리 · AI로 수정 · 되돌리기 · 열람자 · 공유 링크(2026-12-24) · 진짜 AI 1회
  qnotefollow: () => require('./canary-qnote-follow'),   // Q note 녹음 중 맨 끝 따라가기·«맨 아래로» 단추(2026-12-24) · 대조군 포함 · STT 과금 2~3분
  qnotenoteask: () => require('./canary-qnote-noteask'),  // Q note «노트에게 묻기»(2026-12-08) — 기본 모드 3조합·묻기 묶음·근거 칩→블록·새로고침 3폭 · 실제 말소리 wav + 묻기 LLM 3회
  qnotefit: () => require('./canary-qnote-fit'),   // 폰 녹음 화면 넘침 0(띠×질문×녹음) · 녹음 중 «뒤로» = 목록·녹음 유지(2026-12-25) · 가짜 마이크 1분
  recleave: () => require('./canary-rec-leave'),   // Q note 녹음 중 이탈 보호(2026-11-19) — 가짜 마이크 실제 녹음 · STT 과금 몇 분
  statsaxis: () => require('./canary-stats-axis'),   // 통계 그래프 세로축 금액 잘림(2026-12-23)
  recsettings: () => require('./canary-rec-settings'),   // Q note 녹음 중 설정 변경이 녹음에 먹는가(2026-12-23) · STT 과금 1분
  recstart: () => require('./canary-rec-start'),   // Q note 녹음 켜기 — 한 번에 켜짐·연타·떠나기·거부·폰 버튼 크기(2026-12-23) · STT 과금 2분
  pressshift: () => require('./canary-press-shift'),   // 누르는 순간 단추가 움직여 첫 클릭이 빗나가지 않는다(2026-12-25)
  taskmeta: () => require('./canary-task-meta-fit'),   // 업무 상세 예측|실제 나란히·진행 반 칸·겹침 0 — 5폭 ko/en (2026-12-28)
  tasksearchfocus: () => require('./canary-task-search-focus'),   // Q task 검색칸 — 목록을 다시 받는 동안 친 글자·포커스 유지 3폭 (2027-01-01)
  cuehidden: () => require('./canary-cue-handoff-hidden'),   // «Cue 에게 맡기기» 는 시험 워크스페이스에서만 — 상세·목록 ⋮ 0 + 대조군 (2026-12-28 · D113)
  tasktwocol: () => require('./canary-task-two-col'),   // 업무 등록·상세 칸 2열·빈 자리 0(추진과제·태그·드문 칸 차례로 · 6폭) (2026-12-29)
  taskpeople: () => require('./canary-task-people'),   // 컨펌자 상태는 이름표 안(요청 전엔 없음)·태그 늘 보임·칩 한 줄 (2026-12-28 · D114)
  starterseats: () => require('./canary-starter-seats'),   // Starter 멤버 추가 카드·내리기/올리기 확인 창·한도 창·요금표 — 3폭 ko/en (2026-12-28 · D115)
  plancompare: () => require('./canary-plan-compare'),   // 요금제 비교표 4개 나란히·줄 일치·넘침(2026-12-28) — PC_VPS=390 PC_LANG=en 로 나눠 돌릴 수 있다
  midwidth: () => require('./canary-mid-width'),   // 노트북 폭 1024~1440 전 화면 글자·입력칸 눌림(2026-12-25) — MW_PART=1/3 로 나눠 돌릴 수 있다
  // 위를 넷으로 나눈 것 — 화면 110여 개 × 7폭은 한 번에 20분(밤 검사 상한)을 넘어 매번 «시간초과» 였다(12-25). 밤 검사는 이 넷만 돈다(full-sweep.sh EXCLUDE)
  midwidth1: () => midWidthPart('1/4'),
  midwidth2: () => midWidthPart('2/4'),
  midwidth3: () => midWidthPart('3/4'),
  midwidth4: () => midWidthPart('4/4'),
  longtext: () => require('./canary-long-text'),   // 긴 이름·이메일·회사명·주소가 고객 카드 밖으로 안 나감 24화면 × 360·390·820·1280 (2026-12-25)
  selectkb: () => require('./canary-select-keyboard'),   // 터치에서 셀렉트를 열어도 키보드가 안 올라온다(2026-12-23)
  recmulti: () => require('./canary-rec-multidevice'),   // Q note 여러 기기 녹음(2026-12-08) — 보는 기기·옮겨 녹음·다시 잇기 · 실제 말소리 wav · STT 과금 몇 분
  recindicator: () => require('./canary-rec-indicator'),   // Q note «녹음 중» 상시 표시(탭바·메뉴) + 노트 새 창·옮겨 녹음(2026-12-11) · 실제 말소리 wav · STT 과금 1~2분
  booking: () => require('./canary-booking'),
  // 같은 기능의 **서버 판정** 실 HTTP 검사(화면 없음) — 슬롯 모양·한도·전이·한 건=한 버킷·메일 시도·수정/삭제 409.
  bookingapi: () => require('./canary-booking-api'),
  // 무료 «내 업무 점검»(2026-12-11, docs/diagnosis/WORK_CHECK_DESIGN.md) — 결과·연결 전·소개 3폭 · «이미 답했어요» 수 -1 후 원복. 서버 판정은 dev-backend/scripts/check-work-check.js
  workcheck: () => require('./canary-work-check'),
  // 문서 공동 편집자 (2026-10-23, docs/DOC_COEDITORS_DESIGN.md) — 작성자만 편집이 기본 · 지정·해제 · 같은 술어 전수 · 금지 행위 · 내보내기 정리(실 HTTP)
  coeditors: () => require('./canary-doc-coeditors'),
  // 서명 완료 계약서 → 청구서 초안 (2026-10-23, docs/CONTRACT_AUTO_INVOICE_DESIGN.md) — 문서 «청구 조건» 칸·창 · 서명 완료 [청구서 열기] ·
  //   서명 화면 청구 조건(메모 없음) · 발행 창 공용 항목 칸 합계 · 3폭 가로 넘침. 대조: 조건 없는 문서엔 [청구서 열기] 없음.
  contractbilling: () => require('./canary-contract-billing'),
  automail: () => require('./canary-automail'),   // Q bill 설정 «자동 메일» · 청구서별 자동 독촉 · 예정 창 (3폭)
  expensebank: () => require('./canary-expense-bank'),   // 비용 탭·매입 가져오기·통장 입금 대조 화면
  // 로그인 고객 홈 /home (2026-09-25, CLIENT_ENTRY P3) — 고객만 200 · 계정 고객 예약(같은 함수) → 팀 승인 → 앱 알림 ·
  //   로그인 착지 /home · 3폭 탭 · 사이드바 «홈» · 오너는 /dashboard(음성) · 예약 끄면 탭 없음(음성).
  clienthome: () => require('./canary-client-home'),
  // 고객이 보는 «회사 소개» — 빈 회사 자동 소개 · 가림 · 링크 공유 4경우 · 회사색 (D141)
  clientcompany: () => require('./canary-client-company'),
  // 고객 화면에 직원용이 섞이지 않았나 (2026-12-28, CLIENT_SCREEN_FIT) — 고객에게 여는 주소 전부 3폭(서버 거절 0·권한 문구 0·넘침 0) ·
  //   막는 주소 → /home · 받은 청구서 탭 2개 · 대표는 «결제 추적» 그대로(대조군).
  externalpartner: () => require('./canary-external-partner'),   // 고객/외부 파트너 나눠 보이기 3폭 (2026-12-29, D140)
  clientfit: () => require('./canary-client-fit'),
  // 워크스페이스 삭제 (2026-10-29, WORKSPACE_DELETION) — 대표만 칸 보임(멤버 DOM 없음) · 이름 틀리면 비활성(음성) · 실제 삭제 →
  //   대표 남는 곳 착지 · 멤버 창 소켓 재부팅 · 소켓 막힌 창 404 안전망 · 프로필 되살리기. 3폭.
  wsdelete: () => require('./canary-workspace-delete'),
  // 고객 홈 «자료» 칸 (2026-10-23, CLIENT_QINFO_VIEW ⑦) — 0건 탭 없음 · 3폭 탭·카드·시트 · 비밀 칸 값 화면 0 ·
  //   링크 새 탭 · 버튼은 닫기뿐 · 실시간(이 고객 자료 +1 / 다른 고객 불변 / 내부용이면 사라짐) · 오너 /home 음성.
  clientinfo: () => require('./canary-client-info'),
  // 고객용 프로젝트 링크의 탭·카드·필터·등록 문 (2026-09-24, GUEST_PROJECT_VIEW §C~G · §H 가 요구).
  //   다섯 탭 기둥 left 3폭 · 카드 열 · preview_url 4케이스 · 필터 중 요청 0 · 개요 파생 · 시트·redirect 착지.
  guestproject: () => require('./canary-guest-project'),
  // 프로젝트 «보기 전용» 링크(scope=project_view, 2026-12-05) — 고르기 줄 보임 · 링크 창(문의 허용·메일 없음) · 게스트 대화 탭·문의·등록 없음 · ?tab=chat → 개요 · 고객 A 링크 대조. 3폭.
  guestprojectview: () => require('./canary-guest-project-view'),
  // 이미지 보안 Stage 2a — 개인(L1) 이미지는 올린 사람만 (docs/IMAGE_STAGE2_DECISIONS.md). HTTP 만.
  //   익명·다른 멤버 404 / 올린 사람·platform_admin 200 · L3/L4 불변 · 캐시 앞 게이트 · 만료 쿠키 · 킬스위치 왕복.
  imagegate: () => require('./canary-image-gate'),
  imagectx: () => require('./canary-image-ctx'),

  // 끌어서 여러 개 고르기 + 선택한 것 통째로 폴더 이동 (2026-09-20).
  //   ★ folderdnd 와 다른 축이다 — 그쪽은 «한 건을 끌어 옮기는가», 여기는 «여러 건을 고르고
  //     그 전부가 옮겨지는가». 선택모드가 드래그를 꺼 버리던 결함이 여기서 잡힌다.
  filemarquee: () => require('./canary-file-marquee'),
  filepreview: () => require('./canary-file-preview'),
  // 좌측 트리 — 프로젝트가 **한 줄**인가(폴더 섹션에 같은 이름이 또 나오지 않는가) ·
  //   캐럿으로 하위 폴더가 열리는가 · 그 클릭이 파일 목록을 바꾸지 않는가.
  filetree: () => require('./canary-file-tree'),
  // 컨펌 요청이 **요청자에게도** 닿는가. 여태 컨펌자에게만 갔다 —
  //   요청자는 자기가 시킨 일이 결과물까지 온 것을 모르고 지나갔다.
  //   요청자==컨펌자일 때 두 번 울리지 않는 것까지 같이 잰다.
  reviewnotify: () => require('./canary-review-notify'),
  // 결과물을 **댓글이 아니라 회차로** 남길 수 있는가. 여태 버전이 생기는 문이
  //   "확인 요청" 하나뿐이라 중간 결과가 댓글로 갔다. 버튼 가시성 + 실제 박제 + 입력란 비움까지 잰다.
  delivver: () => require('./canary-deliverable-version'),
  // 업무 «결과물 액션»(2026-10-12, docs/TASK_ACTIONS_DESIGN.md) — 3폭: 담당자 버튼 보임·비담당 비활성 · 문서 화면 띠·제목 ·
  //   데스크탑 새 탭(업무 화면 유지) · 첫 자동저장 = 작성 중(DB) · 업무 칸 소켓 갱신 · 발행 = 완료 · 문서 «업무:» 칩 · 대조군 2.
  taskactions: () => require('./canary-task-actions'),
  taskfooter: () => require('./canary-task-footer'),
  reviewtoast: () => require('./canary-review-toast-repeat'),   // 2026-10-06 컨펌 대기 업무 수정만으로 «검토 요청» 토스트 재발 — 양성 대조군 확인
  clientlink: () => require('./canary-client-project-link'),   // 2026-10-06 고객 초대 수락 후 연결 프로젝트·채팅방이 고객 화면에 보이는가 — 대조군 FAIL 확인
  chatattach: () => require('./canary-chat-attach-download'),
  chatpreview: () => require('./canary-chat-preview'),   // 채팅 첨부 미리보기 — 받는 쪽(소켓)까지 잰다
  chatimage: () => require('./canary-chat-image-access'),   // 채팅 그림이 같은 방 상대에게도 보이는가(권한 12축 + 화면 3폭 · 실패 뒤 다시 시도) 2026-12-29
  attachpreview: () => require('./canary-attach-preview'),   // 첨부 그림이 모든 자리에서 그 자리에 보이는가 · 그림인 척 html/svg 는 내려받기 · 권한 = 받기 (화면 3폭) 2027-01-01 D169
  salecriteria: () => require('./canary-sale-criteria'), // Q sale 상담 유입 기준 + 사람이 올리는 문
  mailrowlayout: () => require('./canary-mail-row-layout'),   // 2026-12-10 메일 목록 행 «표시 + 버튼» 줄 배치 3폭(넘침·잘림·표시 위·버튼 오른쪽·한 줄) + nowrap 대조군
  maillabel: () => require('./canary-maillabel'),        // 메일 팔로우 폴더 범위 + 목록 문구 충돌(상태 vs 행위)
  mailread: () => require('./canary-mail-member-read'),   // 공용 메일 멤버별 읽음 · 답변 담당 → 업무(실HTTP · dev-login)
  mailpin: () => require('./canary-mail-popout-pin'),   // 메일 팝아웃 연 워크스페이스 고정 — 메인 전환 무시·창 안 전환·비소속 폴백 (workspace.md 3항 예외)
  mailsentvia: () => require('./canary-mail-sent-via'),   // 보낸메일함 PlanQ에서/다른 곳에서 필터 · PlanQ 발송 표시(2026-10-12)
  // Drive 미러 생명주기 전 전이 — [파인더 공유]가 그 폴더를 «남에게 열리는 면» 으로 바꿨다.
  //   경로를 하나씩 고치다 게이트에서 여섯 번 막혔다(2026-09-17). 경로가 아니라 **표**로 건다.
  drivemirror: () => require('./canary-drive-mirror'),
  filesrc: () => require('./canary-file-source-tags'),
  fileindex: () => require('./canary-file-index'),
  crashreport: () => require('./canary-crash-report'),
  officetext: () => require('./canary-office-text'),
  qnotecue: () => require('./canary-qnote-cue'),
  cueerr: () => require('./canary-cue-errors'),   // 2026-12-24 Cue 가 못 답할 때 까닭 글 — 코드·영어 원문·«처리 중 오류 (…)» 0 (LLM 0)
  qnotecueask: () => require('./canary-qnote-cueask'),   // 2026-12-24 노트에서 Cue 로 이어 묻기 — 누구에게 실리나 10 + 화면 3폭·노트 새 창 (LLM 0)
  reviewentry: () => require('./canary-review-entry'),
  mailbrief: () => require('./canary-mail-brief'),
  mailplain: () => require('./canary-mail-plaintext'),
  seriesscope: () => require('./canary-series-scope'),
  admincrawl: () => require('./canary-admin-crawl'),
  // 관리자 «확인 필요»·메뉴 배지 — 입금 통보가 보이는가 (2026-10-08 신고: "입금확인해야 하는거 알림이 안떠")
  admininbox: () => require('./canary-admin-inbox'),
  adminpaybadge: () => require('./canary-admin-pay-badge'),
  // 관리자 «사용자 피드백» 목록이 보이는가 (2026-10-21 신고: "리스트가 안나와" — 첨부 큰 행 정렬 500 을 화면이 «없습니다» 로 삼켰다)
  adminfeedback: () => require('./canary-admin-feedback-list'),
  // 관리자 워크스페이스 상세 — 할인·추가 옵션 넣기 → 다음 청구 합계 → 고객 화면 «할인 20%» 줄 3폭 (2026-12-28 D122·D123)
  admindiscount: () => require('./canary-admin-discount'),
  socialadmin: () => require('./canary-social-admin'),          // SNS 발송 단계 1 — 목록·패널·채널 3폭 + 자동저장·승인·게시함 표시 전이
  socialautopilot: () => require('./canary-social-autopilot'),  // SNS 통합 자동 운영 화면 3폭 — 유튜브 카드·올리기 비활성/확인 창(dry 0행)·채널 결과 «두 번 게시» 경고·순서대로 내보내기 (SNS_AUTOPILOT §8-12 · 양성 대조 E2E_SA_CONTROL=1)
  sociallang: () => require('./canary-social-lang'),            // SNS 한/영 자리 화면 3폭 — 채널 카드 «한국어/English» 줄 · 유튜브 English 잠금 줄 · 페이스북 English 없음 · ?pick= 고르기 창(후보 2·연결 → 닫힘) (SNS_LANG_CAROUSEL 단계 4 · 양성 대조 E2E_SL_CONTROL=1)
  autoops: () => require('./canary-auto-ops'),                  // SNS «자동 운영» 화면 3폭 — 탭 맨 앞·요약·단계 카드 6장(elementFromPoint)·SNS 상세 다음에 나갈 것 전문·리듬 켜기 확인 창 취소·[이번엔 빼기]·[모두 멈추기] DB (SNS_MARKETING_STRATEGY S2 · F4 · 양성 대조 E2E_AO_CONTROL=1)
  // 개발 현황이 **내용을 보여주는가** (2026-09-18 신고: "다 비어서 나와").
  //   JSON 의 모양과 화면이 읽는 필드가 **합쳐진 뒤에만** 존재하는 결함이라 정적 검사로 안 잡힌다.
  //   '—' 가 아니라 심은 문장이 실제로 보이는지로 판정한다(발행 검증 양성/음성 대조군 포함).
  devstatus: () => require('./canary-dev-status'),
  // rawkey — 번역 키가 화면에 그대로 나오는가. 정적 가드는 `t(\`status.${x}\`)` 같은 **동적 키**를
  //   구조적으로 못 본다(뒤가 런타임 값이라 대조할 대상이 없다). 판정을 화면으로 옮긴다.
  //   ★ 반증 완료(2026-09-07): 소스 로케일에서 status.* 를 지우고 **재빌드**하면 폰·데스크탑
  //     두 뷰포트 모두 `status.active` 를 잡는다. 앞서 안 뒤집힌 것은 빌드 산출물만 고치고
  //     재빌드를 안 해서였다 — 대조군은 **소스에서** 만들어야 한다.
  rawkey: () => require('./canary-rawkey'),
  // 상단 탭이 **지금 있는 자리**의 것만인가 — 워크스페이스·플랫폼 관리자 전환(2026-09-08 신고).
  //   저장 키가 갈려 있어도 **키 안의 내용**이 섞이던 계열이라 키 존재 검사로는 안 잡힌다.
  scopetabs: () => require('./canary-scope-tabs'),
  // 관리자 **탭**이 제 이름을 갖고 제 범위에 머무는가 (2026-09-10 신고).
  //   scopetabs 는 이 신고를 구조적으로 못 잡는다 — snap() 이 탭의 path 만 담고 **title 을 버리며**,
  //   탭을 여는 문(`+`)을 한 번도 안 누른다. 여기서 제목과 그 문을 잰다(양성 대조군 포함).
  admintabs: () => require('./canary-admin-tabs'),
  // 지운 Q info 항목을 **화면에서** 되돌릴 수 있는가 (운영 #408).
  //   값은 원래 지워지지 않고 있었다(머지 저장) — 없던 것은 그 값을 꺼낼 화면이다.
  //   그래서 라우트가 아니라 박스가 실제로 보이는지·버튼이 눌리는지를 본다. 음성 대조군 포함.
  qinfoundo: () => require('./canary-qinfo-undo'),
  // 우측 서랍 폭 끌기·본문 여백·Q info 항목 줄 (2026-12-22)
  drawerresize: () => require('./canary-drawer-resize'),
  // 무인증 공개 응답이 화면이 안 쓰는 것까지 싣고 있지 않은가 (2026-09-09).
  //   렌더가 아니라 **응답 raw** 를 스캔한다 — 보이지 않는 것과 나가지 않는 것은 다르다.
  publicpayload: () => require('./canary-public-payload'),
  // 한글 IME 조합 — 자모가 분리되던 운영 #299·#389 계열.
  //   ★ 파일은 2026-08 부터 있었는데 **여기 등록이 빠져 한 번도 안 돌았다**(2026-09-09 발견).
  //     게다가 반환이 배열이 아니라 러너 계약도 안 맞았고, 안 보이는 입력창을 클릭해 죽고 있었다.
  //     셋 다 고쳤다 — 가드는 있는데 부르는 곳이 없으면 없는 가드다.
  hangulime: () => require('./canary-hangul-ime'),
  // 남의 워크스페이스 탭이 떠오르지 않는가 (운영 신고 2026-09-09).
  //   경로만 보는 청소로는 /docs?post=12 가 어느 워크스페이스 것인지 알 수 없다 — 도장으로 본다.
  tabforeign: () => require('./canary-tab-foreign'),
  // 채팅방을 열면 마지막 메시지가 **눈에 보이는가** (2026-09-10 신고: "이상한 위치로 데려가").
  //   바닥 고정 판정이 시간창·증감방향 같은 추정이라 조건이 어긋나면 조용히 풀렸다.
  //   스크롤 호출 여부가 아니라 좌표·가시성으로 재고, 위로 올린 뒤에는 안 끌어내리는지도 본다.
  chatbottom: () => require('./canary-chat-bottom'),
  // 메시지 반응 — 3폭에서 «가만히 있으면 안 보임·겹침 없음·고르는 줄이 글자를 밀지도 덮지도 않음» (2026-09-28)
  chatreaction: () => require('./canary-chat-reaction'),
  chatreply: () => require('./canary-chat-reply'),
  // 내가 보낸 글은 오른쪽(카톡식) — 4폭 좌표 + 대조군 (2026-11-27)
  chatmine: () => require('./canary-chat-mine-right'),
  chattoolbar: () => require('./canary-chat-toolbar-long'), // 긴 글 도구줄이 목록 안에 보이는가 (2026-12-01)
  guestupload: () => require('./canary-guest-upload'),
  // Q talk 고객 문의 «응대 상태 · 담당자» — 밴드2 칩·팝오버·«답할 문의» 세그먼트 3폭 (2026-11-12 · docs/QTALK_CARE_DESIGN.md)
  talkcare: () => require('./canary-talk-care'),
  qtalkautojoin: () => require('./canary-qtalk-autojoin'),   // 2026-11-24 프로젝트 방 «자동 참여» 스위치·확인창 3폭
  qtalkcue: () => require('./canary-qtalk-cue'),   // 2026-12-09 고객방 «Cue 답변» 4택·«Cue 꺼짐» 칩 3폭·멤버·고객
  cuehandoff: () => require('./canary-cue-handoff'),   // 2026-12-16 Cue 넘김 표시 — 직원 목록·상세엔 있고 고객 응답 원문엔 0 (LLM 0)
  // 메시지 [더보기] 반복 — 갱신 함수 안 e.currentTarget(null) 로 화면이 죽던 운영 크래시 (2026-10-05)
  chatmore: () => require('./canary-chat-more-menu'),
  // 메시지 [복사] — ✓·«복사됨» 말꼬리·줄 반짝·실패 안내·여러 개 «N개 복사됨» (2026-12-21) · 대조군 CC_CONTROL=1
  chatcopy: () => require('./canary-chat-copy'),
  outputlinks: () => require('./canary-output-links'),
  // «모든 버튼 눌러보기» 순찰 — 화면 × 폰·태블릿·PC 웹 + 폰·아이패드 앱 흉내. 쓰기 요청은 전부 막는다(데이터 불변). 매일 밤 cron.
  patrol: () => require('./canary-button-patrol'),
  // 한 칸 + 옆 버튼 한 줄 «엔터 = 그 버튼» · 한글 조합 중 엔터 무시 · 키보드로 카드 열기 (2026-11-11)
  enterkeys: () => require('./canary-enter-keys'),
  // 쓰다 만 글이 남는가 · 남의 글과 섞이지 않는가 (DRAFT_PERSISTENCE_DESIGN D-C6). 창 두 개·같은 문서 두 탭·
  //   로그아웃·사칭·옛 키 이관을 실브라우저로 — 인스턴스끼리 덮어쓰는 유실은 한 창 검사로는 안 드러난다.
  drafts: () => require('./canary-drafts'),
  // 메일 계정 등록 폼 — 닫기·새로고침·연결 실패에도 입력이 남는가 · 비밀번호는 저장소에 0건 (2026-11-14)
  maildraft: () => require('./canary-mail-account-draft'),
  maildrafts: () => require('./canary-mail-drafts'),   // 새 메일 임시저장 여러 개 — 열기만 하면 저장 안 함 · 보낸 초안 안 되살아남 · 3폭 (2026-12-27)
  tabpanel: () => require('./canary-tab-panel-keep'),
  // 입력하고 debounce 안에 떠나도(화면 이동·✕·새로고침·로그아웃) 저장이 나가는가 (D-C3 라운드 1B).
  //   "떠나기 전 0건 + 떠난 뒤 1건" 을 같이 잰다 — 늦게 터진 debounce 와 떠날 때 보낸 것을 가른다.
  leavesave: () => require('./canary-leave-save'),
  wstab: () => require('./canary-workspace-tab'),   // 다른 워크스페이스 링크는 그 브라우저 탭만 고정 — 정본·데스크탑 앱 그대로 (2026-12-15)
  wssync: () => require('./canary-workspace-sync'),   // 워크스페이스 전환이 모든 창·팝아웃에 전해지는가 (WORKSPACE_SCOPE_DESIGN C4)
  wsdevice: () => require('./canary-workspace-device'),   // 워크스페이스는 기기마다 따로 — 다른 기기의 전환을 따라가지 않는다 (docs/WORKSPACE_PER_DEVICE_DESIGN.md)
  phonebands: () => require('./canary-phone-bands'),
  personcard: () => require('./canary-person-card'),   // 이름 → 사람 카드 · 행 상세 안 열림(대조군) · 계정 없는 고객 · 고객 계정은 그냥 글자 (2026-12-06)   // 폰 상세 밴드2 한 줄 · 버튼 1개 · 나머지 ⋯ · 문서 내용만 보기 · 업무 속성 접기 (2026-11-27)
  baton: () => require('./canary-task-baton'),   // 이어지는 업무 — 알림 띠·흐름 줄(폰 세로·넓은 폭 가로·지금 칸 화면 안)·목록 칩·고객 대조 3폭 (2026-12-19)
  chatmention: () => require('./canary-chat-mention'),   // 채팅 @멘션 색 · 누르면 사람 카드(직원) · 고객은 색만 · 모르는 이름 대조군 (2026-12-09)
  taskrowquick: () => require('./canary-task-row-quick'),   // 업무 목록 앞자리 «요청 확인» 체크 · 행에서 확인요청 바로 보냄(연타 1건 · 고객 컨펌자만 확인창 · D74) · 제목 좌측선 — 폰·태블릿·데스크탑·팝아웃 (2026-12-19 · D63)
  noticeoverlap: () => require('./canary-notice-overlap'),   // 본문 위 띠의 × 를 모서리 카드가 덮지 않는가(대조군 토큰 0) — 폰·태블릿·데스크탑 (2026-12-22)
  bandoverpanel: () => require('./canary-band-over-panel'),   // 모서리 카드가 열린 창(업무 추가·상세·도움말)을 덮지 않는가 · 닫으면 다시 · 숨은 탭의 창은 안 셈 · 대조군 (2026-12-22)
  chatattachentity: () => require('./canary-chat-attach-entity'),   // 채팅 «+» 업무·일정 첨부(이미 있는 것을 골라 카드로) · 옛 «추가» 없음 · 데스크탑 카드 0→1 (2026-12-09)
  chatattachremove: () => require('./canary-chat-attach-remove'),   // 채팅 첨부 하나씩·모두 삭제(3폭 · 남의 창 실시간 · 남의 글 × 없음) + 새 대화 참여자 1명 이상(운영 «탁부장님 1:1» 2026-12-14)
  chatphotopick: () => require('./canary-chat-photo-pick'),   // 채팅 «+» 사진 찍기·고르기 바로 열림(폰·태블릿) · 고객 파일 바로 · 데스크탑 종전 시트 (2026-12-23)
  photosource: () => require('./canary-photo-source'),   // 문의·피드백 큰 사진 줄여 담기 · 안드로이드 앱 명함·Cue 에서 사진 찍기(옛 앱·폰 브라우저 대조) (2026-12-30)
  chatplusstay: () => require('./canary-chat-plus-stay'),   // 채팅 «+» 메뉴가 저절로 안 닫힘(방 뜨자마자·새 메시지) · 사람이 굴리면 닫힘 · 행 메뉴 대조 3폭 (2026-12-29)
  timelineticks: () => require('./canary-timeline-ticks'),   // 프로젝트 타임라인 달 이름 겹침 0 · 막대=세로선 4폭+창 줄이기 (2026-12-29)
  qnoteleft: () => require('./canary-qnote-textleft'),   // 노트 녹취 글의 왼쪽 시작 자리 고정(말하는 중·확정·이름·질문 카드) 3폭 · 실제 말소리(STT 30초) (2026-12-29)
  drivepick: () => require('./canary-drive-pick'),   // 첨부 «Drive 에서 찾아보기» — 기기별 여는 방식(폰·사파리·앱은 새 창) · 취소·숫자·완료 반영 (2026-12-23)
  chatmeeting: () => require('./canary-chat-meeting'),   // 채팅 «+» 화상 미팅 — 연결 없음/둘 다(계정 라디오)/고객 방 안내 · 카드 «참여하기» 3폭 (2026-12-14)
  wslastpath: () => require('./canary-ws-last-path'),   // 워크스페이스를 바꾸면 그 워크스페이스에서 마지막에 보던 화면으로 (2026-11-26)
  // Q sale 2차 신고 15건의 화면 계약 — 필터줄·헤더 배치·행 액션·메모판. 폰·태블릿·데스크탑 3폭.
  //   ★ 폭을 하나만 재면 거짓 통과한다(2026-09-14 프로젝트 탭 실측: 데스크탑만 0, 태블릿 20, 폰 398).
  salelayout: () => require('./canary-sale-layout'),
  headerrow: () => require('./canary-header-row'),   // 머리줄 컨트롤 높이 한 값 — CSS 합성 뒤에만 존재하는 값이라 정적 검사 불가
  tabletchrome: () => require('./canary-tablet-chrome'),  // CSP 가 앱을 깨뜨리지 않는가 — 정책은 브라우저가 집행해야만 드러난다(정적 검사 불가)
  // chrome: () => require('./chrome-suppression'),
};

// ★ **«못 쟀다» 를 «통과» 로 세지 않는다** (2026-09-17, Fable 12·13차 지적).
//   카나리가 `push(name, true, '미측정')` 으로 넘기면 `leaked:false` 라 여기서 통과로 세어졌다.
//   실제로 셀렉터 두 개를 깨뜨리자 **12검사 → 9검사, 전부 ✅, «총 실패 0»** 이 나왔다 —
//   검사가 조용히 사라지는데 초록이다. 픽스처는 우리 통제 안이므로 «못 쟀다» 는 곧 «검사가 깨졌다» 다.
//   → 행에 `unmeasured: true` 를 달면 ⚪ 로 표시하고 **게이트 실패로 센다**(fail-closed).
//   데이터가 정말 비어도 되는 검사만 `optional: true` 를 **명시**했을 때 예외로 둔다.
function printSuite(name, results) {
  let fail = 0, fatal = 0, unmeasured = 0;
  console.log(`\n=== ${name} ===`);
  for (const r of results) {
    const unm = (r.unmeasured && !r.optional) ? 1 : 0;
    const bad = (r.fail || 0) + (r.blank ? 1 : 0) + (r.leaked ? 1 : 0) + (r.overblock ? 1 : 0) + (r.error ? 1 : 0) + unm;
    const status = (r.fatal > 0) ? '🔥'
      : (r.unmeasured ? '⚪'
        : (bad > 0 ? '❌' : (r.inputs === 0 && !r.hasCanary && r.route === undefined ? '⚪' : '✅')));
    const metric = (r.path !== undefined)
      ? `(${r.path}) — 입력 ${r.inputs} · 통과 ${r.pass} · 실패 ${r.fail}${r.blank ? ' · 흰화면' : ''}${r.fatal ? ' · FATAL ' + r.fatal : ''}`
      : (r.route !== undefined ? (r.detail || (r.leaked ? '— 누출' : '')) : '');
    console.log(`${status} ${r.name || r.route} ${metric}`);
    (r.details || []).forEach((d) => console.log('     └ ' + d));
    if (r.snippet && r.leaked) console.log('     └ ' + r.snippet);
    fail += bad; fatal += (r.fatal || 0); unmeasured += (r.unmeasured ? 1 : 0);
  }
  if (unmeasured) console.log(`  ⚪ 미측정 ${unmeasured}건 — 통과로 세지 않는다(검사가 깨졌을 수 있다)`);
  return fail + fatal;  // FATAL(하니스 환경 오염)도 게이트 실패로 취급 — 판정 자체를 신뢰 못 함
}

// ★ 검사 계정 상태 오염 감지 (2026-10-07 전체 검사 실측). 어떤 스위트가 검사 계정의 **현재 워크스페이스**를
//   바꿔 놓고 되돌리지 않아, 뒤에 돈 docsheader·mailfwd·mobileboot 가 엉뚱한 워크스페이스(73)를 보고 «기능 고장» 으로 빨개졌다.
//   스위트마다 전후를 비교해 **되돌리고, 남긴 스위트를 실패로 센다**(조용히 고치면 범인이 영영 안 보인다).
async function accountState() {
  try {
    const { sequelize } = require('/opt/planq/dev-backend/config/database');
    const email = process.env.E2E_EMAIL || 'health-check@planq.kr';
    const [u] = await sequelize.query('SELECT id, active_business_id FROM users WHERE email = ?', { replacements: [email], type: 'SELECT' });
    return u || null;
  } catch { return null; }
}
// ★ 스위트가 도중에 **강제 종료**되면(메모리 양보·시간초과) 위 되돌리기가 안 돈다. 그러면 다음 스위트가 옮겨진 값(73, 빈 워크스페이스)을
//   «원래 값» 으로 믿고 되돌리기도 그 값으로 해서, 밤새 남은 검사가 빈 화면을 재며 빨개졌다(2026-12-30 — detailopen 이 끊긴 뒤 실패 다수).
//   → 스위트를 띄우기 **전에** 기본 검사 계정은 늘 제 워크스페이스에서 시작하게 맞춘다. 실패로 세지는 않는다(지금 스위트 탓이 아니다) — 줄로 남긴다.
const HOME_ACCOUNT = 'health-check@planq.kr', HOME_BIZ = 5;
async function startFromHome(key) {
  const st = await accountState();
  if (!st || (process.env.E2E_EMAIL || HOME_ACCOUNT) !== HOME_ACCOUNT || st.active_business_id === HOME_BIZ) return st;
  const { sequelize } = require('/opt/planq/dev-backend/config/database');
  await sequelize.query('UPDATE users SET active_business_id = ? WHERE id = ?', { replacements: [HOME_BIZ, st.id] });
  console.log(`[state] ${key} 시작 전 — 검사 계정 워크스페이스가 ${st.active_business_id} 로 남아 있어 ${HOME_BIZ} 로 되돌림(앞 검사가 도중에 끊긴 흔적)`);
  return { ...st, active_business_id: HOME_BIZ };
}
async function restoreAccountState(key, before) {
  if (!before) return 0;
  const after = await accountState();
  if (!after || after.active_business_id === before.active_business_id) return 0;
  try {
    const { sequelize } = require('/opt/planq/dev-backend/config/database');
    await sequelize.query('UPDATE users SET active_business_id = ? WHERE id = ?', { replacements: [before.active_business_id, before.id] });
  } catch { /* 되돌리기 실패도 아래 줄로 드러난다 */ }
  return printSuite(`state:${key}`, [{ name: `검사 계정 현재 워크스페이스를 바꿔 놓고 안 되돌림 (${before.active_business_id} → ${after.active_business_id}) — 되돌림`, fail: 1 }]);
}

// 운영 배포가 도는 동안은 스위트를 띄우지 않는다(2026-10-22 — 배포 빌드가 4.7GB 까지 커져 브라우저 검사와 겹치면
//   earlyoom 이 빌드를 죽였다). 시작 때만 보면 도중에 시작한 배포를 못 보므로 스위트마다 본다. 판정은 scripts/deploy-busy.sh 한 곳.
//   배포가 90분 넘게 안 끝나면 러너를 멈춘다(겹쳐 돌리지 않는다).
function waitDeployIdle(key) {
  const { spawnSync } = require('child_process');
  const r = spawnSync('/opt/planq/scripts/deploy-busy.sh', ['--wait', '5400', `e2e:${key}`], { stdio: ['ignore', 'ignore', 'inherit'] });
  if (r.status === 2) { console.log(`⛔ 운영 배포가 90분 넘게 안 끝나 ${key} 부터 돌리지 않는다`); process.exit(3); }
}

const NAMED_BY_USER = !!process.env.PLANQ_AI_TEST;
async function main() {
  const arg = (process.argv.find((s) => s.startsWith('--suite=')) || '').split('=')[1]
    || (process.argv.includes('--suite') ? process.argv[process.argv.indexOf('--suite') + 1] : '')
    || 'all';
  const want = arg === 'all' ? Object.keys(SUITES) : arg.split(',').map((s) => s.trim());
  let totalFail = 0;
  for (const key of want) {
    const load = SUITES[key];
    if (!load) { console.log(`⚠️ 알 수 없는 스위트: ${key} (가능: ${Object.keys(SUITES).join(', ')})`); continue; }
    waitDeployIdle(key);
    if (!NAMED_BY_USER) process.env.PLANQ_AI_TEST = key;   // 이 스위트가 쓴 AI 비용에 이름이 남는다(lib/gate-header)
    const before = await startFromHome(key);
    const suite = load();
    const results = await suite.run();
    totalFail += printSuite(suite.name || key, results);
    totalFail += await restoreAccountState(key, before);
  }
  // ★ 카나리 잔여 **일괄 청소** (2026-09-23). 각자 치우게 해 뒀는데 쌓였다 —
  //   실측: 복사 카나리가 5회 돌며 프로젝트 10개, 문서 48건이 dev 에 남아 있었다.
  //   예외로 빠져나가거나 러너가 끊기면 각자 청소는 실행되지 않는다. 여기서 한 번 더 쓸어낸다.
  //   남으면 **실패로 센다** — 조용히 쌓이던 것이 지금까지의 문제였다.
  try {
    const { sweepCanaryLeftovers } = require('./lib/cleanup');
    const swept = await sweepCanaryLeftovers();
    totalFail += printSuite('cleanup', [swept]);
  } catch (e) { console.log(`⚠️ 잔여 청소를 돌리지 못했다: ${e.message}`); totalFail += 1; }

  console.log(`\n━━━ 총 실패: ${totalFail} ━━━`);
  // ★ DB 풀은 **여기서 한 번만** 닫는다. 카나리가 각자 닫으면 뒤 스위트가
  //   "connection manager was closed" 로 죽는다(2026-09-07 실측). 안 닫으면 프로세스가 안 끝난다.
  try { require('/opt/planq/dev-backend/config/database').sequelize.close(); } catch { /* 안 쓴 실행 */ }
  process.exit(totalFail > 0 ? 1 : 0);
}

main().catch((e) => { console.error('FATAL', e.message); process.exit(2); });
