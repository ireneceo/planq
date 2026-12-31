---
paths:
  - "dev-backend/routes/guest*.js"
  - "dev-backend/services/guest*"
  - "dev-frontend/src/pages/Guest/**"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# 게스트 링크(guest_links)

**게스트 링크 (1):** **guest_links** — 무로그인 링크(#259). **2026-09-05: `scope` ENUM('conversation','project') 추가, 기본값 `conversation`.** 이 컬럼이 곧 **여는 것의 상한**이다 — `conversation` 토큰으로 프로젝트 탭 라우트(`/api/guest/:token/tasks` 등)를 부르면 **404**. 기본값을 conversation 으로 둔 이유: **이미 나가 있는 링크가 조용히 넓어지면 안 된다**(운영 기존 행은 전부 conversation 으로 남는다). 운영 적용은 `dev-backend/scripts/migrate-guest-link-scope.js`(멱등) — **코드 배포 전에** 실행한다(컬럼이 없으면 500). 발급 가능 판정은 `services/guest_link.js assertGuestLinkIssuable` **한 함수**(대화방·프로젝트 두 라우트가 같이 부른다 — 복사했다가 한쪽에서 죽은 코드가 된 전례). 설계 docs/PROJECT_EXTERNAL_VIEW_DESIGN.md


**프로젝트 «보기 전용» 링크 — `scope='project_view'` (2026-12-05, Irene «보기만 되는 거 원래 되지 않아?» → «권고대로» · Fable 설계 DESIGN-READY)**
- 고객 2명 이상 프로젝트의 고르기 창 맨 아래 «고객 지정 없음 — 보기 전용». 개요·업무·히스토리·문서·파일만 — **방·고객이 없다**(conversation_id·client_id NULL, can_write 0). 탭 내용은 고객별 프로젝트 링크와 같다(탭 라우트는 고객 축을 쓰지 않는다).
- 종류는 **scope 값**으로 가른다 — «방 없음(NULL)» 에 뜻을 싣지 않는다(방이 비게 된 고객 링크가 보기 전용으로 살아나면 안 된다). `resolveGuestToken`: 방 없이 사는 scope 는 `ROOMLESS_SCOPES`(workspace·project_view) 뿐 · project_view 에 방·고객·쓰기가 붙어 있으면 **닫는다**.
- 프로젝트 탭을 여는 scope 목록은 `services/guestPost.PROJECT_SCOPES`/`opensProject` 한 곳(ctx 진행·탭 라우트·auth-check). `link.scope === 'project'` 를 새로 쓰지 않는다.
- 쓰기 문은 `routes/guest_common.attachGuest` 한 줄이 닫는다 — project_view 는 **GET 아닌 요청 전부 404**(메시지·첨부·계정 요청·답글 알림 OTP 메일·예약·문의·앞으로 생길 쓰기). GET 대화 문은 `requireRoom`.
- 발급 `POST /api/projects/:id/guest-links {view_only:true}` — 방을 만들지 않고 body 의 can_write·client_id 는 무시. 목록은 `?view_only=1` 일 때만(기본·`?client_id` 목록에 안 섞인다). `findLiveSharedLink` 의 project 분기는 방이 없으면 null(아무 고객 링크나 재사용하던 잠복 구멍).
- 운영 `dev-backend/scripts/migrate-guest-link-scope-project-view.js`(ENUM 끝 append · 멱등 · 배포 슬롯, PM2 reload 전). 회귀 `node dev-backend/scripts/check-guest-project-view.js`(37개 · 대조군 포함).

**워크스페이스 공개 페이지(창구 «안내») — 데이터 한 벌 (2026-11-20, 설계 docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md · Irene «권고대로»)**
- 저장 모양·기본값·밖으로 나가는 모양은 `services/workspacePage.js` **한 곳**(`normalizeEntry`·`entryOf`·`publicView`·`PROFILE_ATTRS`). 창구 안내 탭·로그인 고객 홈·설정 미리 보기·(P3) 공개 주소가 같은 `publicView` 를 지난다 — 라우트에서 손으로 모양을 쓰지 않는다.
- **가린 항목은 응답에 싣지 않는다**(화면에서 숨기지 않는다). 기본 가림: 처음 꾸미는 워크스페이스 = 이메일·대표자·업태 / 저장값 없이 창구 링크만 있던 곳 = 대표자·업태(지금까지 보이던 이메일 유지). 새 기본은 창구 링크를 처음 만들 때·링크 없이 처음 저장할 때 저장으로 박는다.
- 서비스 카드 사진은 브랜드 로고와 같은 길(`/api/businesses/symbol/<uuid>`, PNG·JPG·WEBP 3MB, SVG 거절) — 그 밖의 주소는 저장 때 버린다.
- **멤버 소개(2026-12-23 · D85)** — 보이는 술어는 `services/workspaceMembersPublic` **한 곳**: 대표 스위치(`customer_entry.show_members`, 기본 꺼짐) ∧ 활성 멤버 ∧ **본인이 올린** 명함(`business_members.public_card_id`) ∧ 그 명함이 본인 것이고 링크가 열림. 기본 명함(`default_card_id`)으로 대신하지 않는다. 응답 키 8개(연락처·id 없음)·no-store·noindex. `publicView`·검색용 HTML 에 사람을 넣지 않는다. 회귀 `--suite wsmembers`
- **창구(scope='workspace') 재확인은 개인 토큰을 다시 준다**(파생값 — 회전 아님). 다른 scope 는 첫 확인 때만.
- 화면: 설정 «공개 페이지» 탭(`components/WorkspacePage/WorkspacePageSettings`) · 작은 창 `PageLinkDialog`(Q sale 머리 · 워크스페이스 메뉴). 회귀 `--suite wspage`(3폭 + 가림 대조군) · `--suite guestentry`(응답 키 11개·기본 가림 null).

**고객의 «회사 소개»(/home) — 2026-12-29 · D141 · 설계 docs/CLIENT_COMPANY_PAGE_DESIGN.md**
- 머리 카드는 `components/WorkspacePage/WorkspaceHero` 한 벌(/home·/w·설정 미리 보기), 본문은 `EntryInfoView`(`surface` 필수). 회사색은 `utils/brandTone` 을 지나 머리 띠·첫 글자·사진 없는 서비스 자리에만 — 버튼·글자에 쓰지 않는다.
- 소개글이 없을 때의 문장은 **화면**이 `pages/Guest/autoIntro.ts` 에서 응답 값(`sector`·서비스 이름·폼·예약)만으로 짓는다. 서버가 만들거나 저장하지 않는다 — `criteriaOf`·검색용 HTML 에 영향이 없어야 한다. 평가·경력 문구 금지.
- 로그인 없이 여는 새 화면은 `utils/publicSurface.ts`(또는 `nonAppPath.ts`)에 넣는다 — 빠지면 로그인한 데스크탑에서 빈 화면(2026-12-29 `/w/` 등 7개). 가드 `--category=publicroutes`.
- 고객이 받는 공유 주소는 `workspacePage.shareTargetOf` 한 곳(찾기만 — 발급 없음). 개인·프로젝트 링크를 넣지 않는다. 회귀 `--suite clientcompany,clienthome,wspage,guestentry`.

**창구 «안내» 탭은 버튼을 겹치지 않는다 (2026-12-29, Irene «안내 탭에 버튼들만 죄다 겹쳐 있잖아»)**
- 신원 띠는 확인 전에는 「문의하기」 탭(문의 폼 위)에만, 확인을 마친 개인 링크에서는 늘(메일 `?unsub=1` 이 여기로 온다). 본문 [문의하기][상담 예약] 은 탭과 같은 일이라 `hideActions`.
- 비어 있는 칸(소개글·서비스)은 고칠 수 있는 사람에게만 말한다 — `auth-check.editUrl`(기준 = `customer_entry.assertEntryAdmin`). 무인증 응답(`GET /:token`)에는 싣지 않는다. 회귀 `--suite guestentry`.

**할 일 화면의 «고객에게 링크 보내기» 도 대화방 링크다** (2026-12-31 · D147) — `POST /api/conversations/:businessId/client-link/:clientId`(직원만) → `services/guestClientLink.linkForClient`. 발급은 위와 같은 두 함수를 지난다. 다른 고객이 있는 방·**누른 사람이 못 읽는 방**에는 내지 않고, 맞는 방이 없으면 고객 행을 잡고 하나 만든다. 목록·발급·메일도 `canAccessConversation` 으로 막는다(참여 안 한 직원이 주소로 읽던 구멍 · Fable). 검사 `--suite firstdayd`.
