---
paths:
  - "dev-backend/routes/post*.js"
  - "dev-backend/routes/sign*.js"
  - "dev-backend/routes/survey*.js"
  - "dev-backend/routes/records.js"
  - "dev-backend/routes/docs.js"
  - "dev-backend/services/post*"
  - "dev-backend/services/sign*"
  - "dev-backend/services/survey*"
  - "dev-backend/services/actions/post_actions.js"
  - "dev-frontend/src/components/Docs/**"
  - "dev-frontend/src/pages/QDocs/**"
  - "dev-frontend/src/pages/Signatures/**"
  - "dev-frontend/src/components/Signatures/**"
  - "dev-frontend/src/pages/Public/**"
  - "dev-frontend/src/pages/Records/**"
  - "dev-frontend/src/pages/Settings/SignatureManageSection.tsx"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# Q docs — 댓글·서명·설문

**설문 (#460, 2026-10-07):** 새 표 없음 — **표 문서(`kind='table'`)의 «응답 받기» 문**이다. 문항 = 표 칸, 응답 1건 = 표 1줄(`created_by` NULL = 외부 응답), 통계 = 칸별 집계. 설계 docs/SURVEY_DESIGN.md
- 열쇠 `q_records.survey_token` 은 **쓰기만** 된다(문서 공유 열쇠와 따로). 응답을 읽는 공개 경로는 없다. 열쇠는 `GET /api/records/:id/survey`(켤 수 있는 사람)에서만 내리고 상세·목록은 `stripRecordSecrets` 로 뺀다 — 회귀 `health-check --category=secrets`.
- 무인증 표면 `routes/survey_public.js`(`/api/survey/:token`) — 판정은 매 요청 `services/survey.resolveSurveyToken` **한 함수**(문서 생존·워크스페이스 생존·`blocksExternalShare`·게시·마감·정원·하드캡 5,000). 레이트리밋 주 키 = 토큰. 화면 `/public/survey/:token`.
- 켜기 = 멤버 이상 ∧ `canEditPost`(L1 은 작성자만) · 보안등급 일반 아니면 켤 수 없고, 올리면 열쇠 회수. 운영 `migrate-survey.js`(배포 슬롯).

## 서명본은 **서버 한 곳에서 조립한다** (2026-09-22 박제)

> Irene: *"문서에 서명이 어떻게 나오는지 알 수 없어서 서명란을 입력하게 된다고 했는데"* → *"고쳐줘."*
> 설계·검증 정본: `docs/SIGNATURE_FIELD_DESIGN.md`

- **서명본 = 고정본(요청 때 동결한 본문) + 서명.** 조립은 `services/signedDocument.js` **한 함수**다 —
  앱 문서(`/api/posts/:id/signed-html`) · 공유 링크 · 공개 서명 화면 · PDF 넷이 같은 결과를 쓴다.
  화면이 각자 끼우면 네 곳이 갈라진다.
- **증명서 장(이메일·IP)은 멤버 PDF 에만.** 링크 소지자 누구나 여는 공개 PDF·공개 페이지에는 넣지 않는다
  (`postPdfHtml(..., { cert })`). 실측으로 확인한다 — HTML 에 없다고 PDF 에도 없는 것이 아니다(`pdftotext`).
- ★ **«볼 수 있는가» 는 본문과 같은 술어**(`routes/posts.js canReadPost`). 서명본만 `assertMember` 로
  막았더니 **고객이 자기 계약서를 열면 본문은 보이는데 서명 칸만 «서명 전»** 이었다 — 사용자에게는
  "서명했는데 안 들어갔다" 로 읽힌다(2026-09-22 실측 403 → 200).
- **보내는 쪽(우리)은 메일이 아니라 로그인으로 서명한다** — `routes/signature_internal.js`.
  증거(동의·시각·IP·UA·고정본 재해시·감사·알림·단계진행)는 공개 서명과 **같은 것**을 남긴다.
  메일이 안 나가므로 요청 상태는 `sent` 가 아니라 `pending` 이다.
- **서명자별 링크를 여러 사람이 보는 방에 올리지 않는다** — 채팅 카드에서 `sign_url` 을 뺐고,
  [서명하기] 는 본인 이메일로 보낸다(`POST /api/sign/request-link`, 무인증 · 10분 5회 ·
  명단에 없어도 **같은 응답**). 옛 카드에 남은 `sign_url` 도 화면이 읽지 않는다.
- 회귀: `node scripts/e2e/run.js --suite signature` (16검사 · 반증으로 5건 뒤집힘 확인).
- **서명 목록은 세 벌이 한 조각을 쓴다**(2026-10-23, Irene «보낸서명 리스트는 어딨어? … 설정에서 받은/보낸서명 관리 … 보낸담당자») — 개인 «받은·보낸 서명»(`/signatures/received`·`/sent`) ·
  설정 › 서명 관리(`/business/settings/signatures`, owner/admin). 응답 모양 `services/signatureList`(serialize·docAccessMap·hiddenRow) · API `routes/signatures_sent.js`.
  취소·재알림·회차 닫기 권한은 **`canManageRows` 한 술어**(요청자 ∨ 편집자 ∨ owner/admin ∧ 읽기 가능) — 읽을 수 없는 문서의 행은 가린다(제목·이메일·IP 없음, 검색도 읽을 수 있는 문서 안에서만).
  하드 삭제 없음(«삭제» = 요청 취소). 설계 `docs/SIGNATURE_MANAGE_DESIGN.md`.
- **서명·확인 요청이 살아 있는 문서는 «나만 보기»(L1) 가 될 수 없다 — 바닥 L2**(2026-10-23, Irene «서명을 회사이름으로 하면 개인이 마음대로 나만으로 하면 안되는 것 같은데» · Fable 설계 DESIGN-CHANGE) —
  party·kind 불문 · 살아 있음 = `SIGNATURE_ACTIVE_STATUSES`(서명 잠금과 같은 상수). 보낼 때 같은 트랜잭션에서 L2 로 올린다(프로젝트 문서 = 프로젝트, 없으면 특정 멤버 = 작성자 ∪ 우리 쪽 서명자) ·
  보낸 뒤 L1 로 좁히기는 **누구도** 못 한다(두 문 모두 409 `signature_visibility_floor`). 판정 `services/signatureCore.signatureVisibilityFloor` 한 곳 — 공개 범위를 바꾸는 새 문은 `blockIfBelowSignatureFloor` 를 부른다.
  옛 행 `scripts/migrate-signature-visibility-floor.js`(기본 읽기만). 회귀 `--suite sigfloor`. 설계 `docs/SIGNATURE_VISIBILITY_FLOOR_DESIGN.md`.
- **서명 완료 문서 «파일로 저장» → 프로젝트 > 파일** (2026-11-27, Irene «보안은 기본 이상 등급으로 … 구글드라이브에 연결된 경우 이중백업» · Fable 설계 DESIGN-OK) — 문서 ⋯ «PDF 다운로드» 아래(멤버 · 서명이 다 끝난 문서만).
  `POST /api/posts/:id/save-signed-pdf` → `services/signedPdfSave` 한 곳: 공개 범위 L2(문서의 프로젝트) · 보안 등급 = 문서 것 그대로(바닥 일반 — 일반이면 Drive 미러가 프로젝트 폴더로, 내부·기밀은 Drive 안 감) ·
  **저장본엔 증명서 장(이메일·IP)이 없다**(프로젝트 파일은 고객·공유·Drive 로 나가는 자리 — 증명서 포함본은 «PDF 다운로드») · 프로젝트 없는 문서 409 `project_required` · 회차당 1건(`files.source_key`, 재서명 = 새 파일, 덮어쓰기 없음) ·
  권한 멤버 ∧ `canReadPost` ∧ `userCanSeeProject` · 자동 저장 안 함. 바이트 → 파일은 `driveImport.ingestDownloadedFile` 한 벌.
- **서명 완료 계약서 → 청구서 초안은 «청구 조건» 이 있을 때만** (2026-10-23, Irene «매번 ai가 살펴보지 않고» · Fable 설계 A+D) — 본문을 읽지 않는다. 문서 `post_billing_terms`(고객·항목·VAT·통화·분할)를 서명 요청 전에 적고,
  회차(signRoundWhere)가 전부 signed 가 되는 순간 `services/contractBilling.createFromTerms` 가 **초안 1건**(문서당 평생 1건, `idempotency_key 'post-terms:<post_id>'`)을 만든다. 발송 0.
  조건 잠금 = 본문 잠금(`isPostSignatureLocked`) · 서명 화면에 조건이 보인다(`publicView`) · 급여 계약서 제외 · 금액 계산은 `services/invoiceCreate.computeAmounts` 한 곳(손으로 만드는 청구서와 같다). 설계 `docs/CONTRACT_AUTO_INVOICE_DESIGN.md`.
  **빈 칸 안내(«+ 청구 조건 적기»)는 서명 요청 창 3단계에서만** 보인다(2026-10-27, Irene «서명을 할 때만 넣거나 따로 원해서 설정에서 넣고 싶은 사람에게만») — 문서 화면은 설정 › 기능 사용
  «문서에 청구 조건 칸 보이기»(`modules.doc_billing_terms`, 기본 끔 · API 는 막지 않는다)를 켠 워크스페이스만. 적어 둔 조건·서명 뒤 «청구서 만들기» 는 늘 보인다. 칸은 같은 `BillingTermsSection`(`offerEmpty`).

- **서명·거절은 인증번호를 넣은 접속만** (2027-01-01, Irene «1~4번을 고쳐 줘» · D166 · `docs/ESIGN_LEGAL_AUDIT_2026-12-31.md`) — 판정 `signViewKey.signingProof` 한 곳(모든 받는 쪽 요청). `otp_verified_at` 만 보면 본인 인증 뒤 링크를 연 다른 사람이 서명한다.
  동의 문구는 `qdocs.signConsent.text` 한 벌 = `services/signEvidence.CONSENT_TEXTS`(바꿀 때는 줄을 **더한다**). 증명서 장은 `services/signCertificate`(보낸 쪽 PDF 만 · 없는 기록은 «기록 없음» · 시각은 `fmtZoned` 로 시간대까지). 검사 `node scripts/check-signature-evidence.js`.
- **서명 요청 창의 미리보기는 실제와 같은 함수로만 그린다** (2026-12-29, Irene «문서가 어떻게 보내지는지 알아야지») — `services/signaturePreview`(문서 = `injectSignatures` · 메일 = `emailService.buildSignatureRequestEmail`). 요청 저장·메일 모양을 바꾸면 미리보기도 같이 바뀌어야 한다 — `node scripts/check-signature-preview.js` 가 «미리보기 = 보낸 뒤 받는 화면» 을 글자까지 견준다.
  선택 칸은 **비웠을 때의 결과를 그 칸 아래에 적는다**(이름 → `sign.nameResult.*`). 본문에서 찾은 계약자 이름은 단추로 권하기만 한다(`utils/contractNames`, 자동 입력 금지). 회귀 `--suite signpreview`. 설계 `docs/SIGNATURE_ITEMS_DESIGN.md` §10.

## 차트 블록 = 데이터 노드, 실행 코드 없음 (2026-11-16 · 설계 `docs/DOC_CHART_BLOCK_DESIGN.md` · Fable 설계 FIX 반영)
> Irene: *"문서에 html로 작성하는 기능도 넣을까? 그래프들 못 넣어서 답답해"* → HTML 자유 입력 대신 차트 블록(«권고대로»).
- 노드 `pqChart` attrs.chart = `{v,kind,title,labels,series,unit}` 뿐. 그림은 **`dev-backend/utils/chartSvg.js` 한 벌**(서버 require · 화면 `components/Docs/chartData.ts` 가 빌드 때 가져옴) → `<img src="data:image/svg+xml">`. 정화기에 svg 태그를 넣지 않는다.
- 렌더 소비처를 늘리면 같이: 편집기·`postContentHtml` EXTENSIONS(화면) · `pdfTemplates.nodeToHtml`(PDF·서명본) · `docxService.blockXml`(워드=데이터 표) · `posts.js extractText/extractBlockText`(검색·공유 본문).
- 서버로 보내는 HTML(`postContentToHtml` — AI 고쳐쓰기·템플릿)은 그림 없는 조각만. 그림 함수 뜻이 바뀌면 `v` 를 올린다(서명 고정본 그림).
- **옛 화면 보호** — 새로 그리는 노드를 만들면 `routes/posts.js GUARDED_NODES` 와 `services/posts.ts EDITOR_NODES` 에 같이 넣는다(옛 번들이 빈 본문으로 저장해 지우는 것을 409 `editor_outdated` 로 막는다).
- `--skip-build` 배포에 `chartSvg.js` 변경이 끼면 배포 스크립트가 멈춘다.

## 페이지 블록 = data 속성 + 공용 CSS 한 벌, HTML·style 입력 없음 (2026-11-30 · 설계 `docs/DOC_PAGE_BLOCKS_DESIGN.md` · Fable 설계 FIX 7건 반영)
> Irene: *"문서 기능을 웹페이지(html)처럼 작성하는 기능을 만들자"* → 권고 가) 지금 편집기에 블록(«권고대로»).
- 노드 6개 `pqSection`(색 구역)·`pqColumns`/`pqColumn`(2·3단)·`pqCard`·`pqButton`·`pqSpacer` — 그룹 `pqPage`(**block 아님** — 인용·목록·표 칸이 받지 않는다). 자리 규칙은 내용식: 구역 > 단 > 카드 > 글, 같은 것 중첩 없음. 문서 내용식 `(block|pqPage)+` 는 `PageBlocks.pageBlockExtensions()` **한 벌**을 편집기(PostEditor)와 보기 변환기(postContentHtml)가 같이 쓴다 — 갈리면 변환기가 문서 전체를 빈 문자열로 만든다.
- 값·모양·링크 판정은 **`dev-backend/utils/pqPageBlocks.js` 한 파일**(서버 require · 화면 `components/Docs/pageBlockApi.ts` 가 빌드 때 가져옴 — 파일 이름이 `PageBlocks.ts` 와 대소문자만 다르면 빌드가 깨진다). 그릴 때는 언제나 `normalizePageBlock` 을 지난 값(멤버 보기는 정화기를 안 지난다).
- 모양은 `data-tone/ratio/pad/size/variant/align` + `PAGE_CSS`(pqTableCss·PDF BASE_CSS 가 붙인다). style 허용 목록은 늘리지 않는다. 버튼 링크는 `safeButtonHref`(https/http/mailto/tel·«/경로», `//`·`/\` 거절) · PDF 의 «/경로» 는 `utils/appUrl` 로 절대화.
- ★ 편집기·보기의 글자색·밑줄 규칙(`.화면 .ProseMirror h2{color}` = 0,2,1)이 상자 색을 덮는다 — PAGE_CSS 는 속성 선택자를 겹쳐 세기를 올린다(SEC·CARD·BTN). 어두운 구역(ink)에 새 요소 종류를 넣으면 «흰 바탕 상자는 진한 글자로 되돌리기» 목록에 더한다.
- 소비처를 늘리면 같이: `nodeToHtml`(PDF·서명본) · `docxService`(버튼 «글자 (링크)») · `extractText/extractBlockText` · `GUARDED_NODES`/`EDITOR_NODES`(6개) · AI 고쳐쓰기 프롬프트 한 줄 · 배포 `--skip-build` 가드.
- «웹페이지로 보기» = 문서 ⋯ 메뉴(블록이 있는 문서만) · `DocWebView` = postContentToSafeHtml + 같은 CSS(나중 공개 발행이 같은 조각을 쓴다). 저장되는 설정 없음.

**못 연 문서의 안내 (2027-01-01):** «못 열었다» 상태 목록은 `PostsPage` 의 `detailBlocked` **한 곳** — 안내 그리기와 `hasDetail`(900px 이하에서 상세 자리를 보일지)이 같은 값을 쓴다. 따로 적었다가 `other_workspace` 가 빠져 폰·태블릿에서 안내가 숨었다.
[다시 시도] 는 `retry` 를 올려 읽기 effect 를 다시 돌린다(같은 id 를 다시 넣는 것은 아무 일도 안 한다). 전환 안내(`OtherWorkspaceNotice`)를 쓰는 화면은 좁은 폭에서 갇히지 않게 `onBack` 을 준다. 회귀 `--suite detailopen`.
