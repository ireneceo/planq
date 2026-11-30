# 문서 페이지 블록 설계 (Q docs) — 2026-11-30

> Irene: *"문서 기능을 웹페이지(html)처럼 작성하는 기능을 만들자. 어때?"* → 방 93c7b1a3 권고 가) «지금 편집기에 페이지 블록 + 웹페이지로 보기» → Irene *"권고대로 진행해 줘."* (2026-11-30)
> 앞선 판단과 같은 줄기: `docs/DOC_CHART_BLOCK_DESIGN.md`(2026-11-16 «HTML 자유 입력은 넣지 않고 데이터만 저장하는 블록»).
> 상태: **Fable 설계 판정 DESIGN: FIX(2026-11-30) → 7건 반영(9절) · 구현 dev 반영(2026-11-30, 방 93c7b1a3) · 운영 미배포**.

## 1. 기능 정의
| 항목 | 내용 |
|---|---|
| 목적 | 문서를 소개서·제안서·안내 페이지처럼 꾸민다 — 단 나누기, 색 배경 구역, 카드, 버튼, 여백. 코드는 쓰지 않고 블록을 골라 넣는다 |
| 사용자 | 쓰기 = 문서 편집 권한(`canEditPost` 그대로). 보기 = 본문을 볼 수 있는 모든 사람(멤버·고객·게스트·공유 링크·서명자) |
| 유스케이스 | ① 도구줄 [페이지 블록 ▾] → 색 구역 / 2단 / 3단 / 카드 / 버튼 / 여백 중 골라 넣기 ② 블록 안을 눌러 블록 도구줄(색·단 비율·위/아래로·블록 풀기·지우기) ③ 버튼 블록 누르기 → 버튼 창(글자·링크·모양·정렬) ④ 보기 화면 [웹페이지로 보기] → 넓은 화면 전체로 페이지처럼 읽기 |
| 성공 기준 | 같은 블록이 편집기·보기·게스트/공유·PDF·서명본(고정본)·문서 미리보기 7곳에서 같은 모양(폭 좁으면 단이 세로로). 워드 내려받기는 글이 순서대로(단은 위→아래). **사용자 CSS·스크립트 0 · 정화기 style 허용 목록 변경 0 · 새 공개 라우트 0 · DB 변경 0** |
| 비범위 | HTML 코드 직접 쓰기(나) · 공개 웹페이지 발행·주소(다 — 이 위에 나중) · 사용자 지정 색(고정 팔레트만) · 배경 그림 · 4단 이상 · 단 안의 단 · 애니메이션 · 업무 칸(RichEditor)·Q note · AI 앱(ChatGPT·Claude) 도구가 블록을 만드는 문법 |

## 2. API — 없음
블록은 `posts.content_json`(TipTap JSON) 안의 노드다. 저장·권한·공유·이력·복사·템플릿·서명 고정본은 기존 경로를 그대로 따른다.
서버 변경 = 렌더·읽기 소비처뿐(6절 표).

## 3. DB — 변경 없음. 노드 5개
| 노드 | 종류 | attrs (정규화 — 모르는 값은 기본값으로) | 내용 |
|---|---|---|---|
| `pqSection` 색 구역 | 블록 컨테이너 | `tone`: none·gray·mint·blue·amber·rose·ink (기본 gray) · `pad`: s·m·l (기본 m) | 안쪽 블록 1개 이상 |
| `pqColumns` 단 | 블록 컨테이너 | `ratio`: `1:1`·`1:2`·`2:1`(2단) · `1:1:1`(3단) — 단 수는 ratio 로 정해진다 | `pqColumn` 2~3개(ratio 와 개수가 다르면 정규화가 맞춘다) |
| `pqColumn` 한 단 | 블록 컨테이너 | 없음 | 안쪽 블록 1개 이상 |
| `pqCard` 카드 | 블록 컨테이너 | `tone`: (구역과 같은 목록, 기본 none = 흰 바탕 + 테두리) | 안쪽 블록 1개 이상 |
| `pqButton` 버튼 | 블록 atom | `label` ≤ 40자 · `href`(아래 규칙) · `variant`: solid·outline · `align`: left·center·right | 없음 |
| `pqSpacer` 여백 | 블록 atom | `size`: s·m·l (16·32·64px) | 없음 |

**넣을 수 있는 자리(스키마가 막는다 — 화면 규칙이 아니라 구조로)**
- 구역 안: 단·카드·버튼·여백·일반 블록(글·제목·목록·표·그림·차트·서명란·인용·구분선) — **구역 안 구역 X**
- 단 안: 카드·버튼·여백·일반 블록 — **단 안 단 X · 단 안 구역 X**
- 카드 안: 버튼·여백·일반 블록 — **카드 안 카드·단·구역 X**
- 결과: 깊이 최대 구역 → 단 → 카드 → 글 (4겹).

**버튼 링크 `href`** — `https:` · `http:` · `mailto:` · `tel:` · 우리 앱 안 경로(`/` 로 시작, `//` 아님)만. 그 밖은 빈 링크(버튼은 보이되 눌리지 않음 + 편집기에서 «링크 없음» 표시). 서버 `safeHref` · 화면 정화기 `RICH_URI_RE` 와 같은 판정. 새 탭(`target=_blank rel="noopener noreferrer"`), 앱 안 경로는 같은 탭.

**정규화 `normalizePageBlock(type, attrs)` 한 함수**(서버·화면 공용 파일 — 차트 `chartSvg.js` 와 같은 방식) — 편집기 parseHTML·서버 렌더가 이 함수를 지난 값만 쓴다.

## 4. 그리는 방식 = data 속성 + 공용 CSS 한 벌 (style 을 쓰지 않는다)
출력 HTML(편집기 renderHTML · 보기 generateHTML · 서버 PDF `nodeToHtml` 이 **같은 문자열**):
```html
<div data-pq-section data-tone="mint" data-pad="m">…</div>
<div data-pq-columns data-ratio="1:2"><div data-pq-column>…</div><div data-pq-column>…</div></div>
<div data-pq-card data-tone="none">…</div>
<div data-pq-button data-variant="solid" data-align="center"><a href="https://…" target="_blank" rel="noopener noreferrer">신청하기</a></div>
<div data-pq-spacer data-size="m"></div>
```
- 모양은 **공용 CSS 문자열 `pqPageCss` 한 벌**이 속성 선택자(`[data-pq-section][data-tone="mint"]{…}`)로 정한다. 모르는 값 = 어떤 규칙에도 안 맞음 = 무늬 없는 상자(안전하게 망가짐).
- 정화기: `div`·`a` 는 이미 허용 · **추가는 data 속성 이름 9개뿐**(`data-pq-section/columns/column/card/button/spacer` · `data-tone` · `data-ratio` · `data-pad` · `data-size` · `data-variant` · `data-align`) — 실행되는 값이 없다. `style` 허용 목록은 그대로.
- 색 = 고정 팔레트(밝음/어두움 테마 둘 다 정의 — 앱 테마 변수 아닌 고정 hex, PDF·공유 링크에서도 같은 색). `ink` 는 어두운 바탕 + 흰 글자(안쪽 글자색을 따로 칠한 글은 그 색 유지).
- (확인한 사실) 앱 iOS 최소 14.0 — container query 는 Safari 16+. 그래서 **`@supports not (container-type:inline-size)` 일 때 `@media (max-width:640px)` 로 세로** 받침을 같이 둔다. PDF Chromium(puppeteer 24.42) 은 지원.
- 반응형: 단 묶음에 `container-type:inline-size` → **상자 폭 560px 미만이면 단이 세로로**(화면 폭이 아니라 그 자리 폭 — 곁패널·미리보기·폰 같은 규칙). 구역·카드 안쪽 여백도 좁으면 줄어든다. PDF(A4 본문 약 680px)는 단 유지.
- 공용 파일 위치: `dev-backend/utils/pqPageBlocks.js`(CJS · 의존성 없음) = `normalizePageBlock` · `PAGE_BLOCK_TYPES` · `pqPageCss` · `pageBlockText(node)`. 화면은 `components/Docs/pageBlocks.ts` 한 곳에서 import(차트와 같은 길, `.d.ts` 옆에). `--skip-build` 배포에 이 파일 변경이 끼면 멈추는 기존 장치에 이름을 더한다.

## 5. 화면(UI)
| 곳 | 무엇 |
|---|---|
| `components/Docs/PageBlocks.ts` (새) | TipTap 노드 5개(+ 스키마 자리 규칙). 컨테이너는 NodeView 없이 renderHTML + contentDOM(편집 그대로) · 버튼·여백은 atom NodeView(버튼: 편집 중 클릭해도 링크로 안 감 → 선택) |
| `components/Docs/PageBlockMenu.tsx` (새) | 도구줄 [페이지 블록 ▾] 넣기 메뉴(6개, 아이콘 + 이름) — 커서 자리에 넣고, 안 되는 자리면 그 바깥 최상위 블록 뒤에 넣는다 |
| `components/Docs/PageBlockBubble.tsx` (새) | 커서가 블록 안에 있을 때 블록 도구줄: 색(구역·카드) · 비율(단) · 크기(여백) · [위로][아래로] · [블록 풀기](안의 글은 남김) · [지우기]. 폰 = 같은 줄을 아래 시트로(기존 TableBubbleMenu 폰 모양 따름) |
| `components/Docs/PageButtonModal.tsx` (새) | `StandardModal` — 글자 · 링크(검사 + 이유 문구) · 모양(solid/outline 알약) · 정렬 · 미리보기 |
| `PostEditor.tsx` | 확장 목록 + 도구줄 메뉴 + `pqPageCss` 를 편집 영역 CSS 에 (편집 중엔 빈 단·카드에 점선 테두리 — 편집 전용 규칙) |
| `utils/postContentHtml.ts` | EXTENSIONS 에 노드 5개(빠지면 보기·게스트에서 블록 안 글이 사라진다 — 서명란·차트와 같은 계열) |
| `styles/postContentView.ts` | HTML 로 그리는 곳(게스트·미리보기)에 `pqPageCss` 붙임 |
| `docFocusMode.tsx` 옆 [웹페이지로 보기] | 보기 화면 머리 줄 버튼(문서에 페이지 블록이 있을 때만 보임). 전체 화면 읽기(focusShell 같은 껍데기) — 본문 폭 1040px · 구역은 그 폭 끝까지 · 제목·메타·댓글 없이 본문만 · Esc/닫기. 저장되는 설정 없음 |
| i18n | `qdocs` ko/en `editor.page.*` |
| 반응형 | 폰 375 · 태블릿 820 · 데스크탑 1440 — 편집·보기·웹페이지 보기 셋 다 잰다 |

## 6. 소비처 (빠지면 조용히 사라지는 곳 — 차트 때 목록 기준)
| 소비처 | 지금 | 할 일 |
|---|---|---|
| 서버 PDF·서명본·공유 서명 화면 `pdfTemplates.nodeToHtml` | 모르는 노드 = 안의 내용만(default) | 5 노드 case → 같은 HTML · BASE_CSS 에 `pqPageCss` · 실패는 그 블록 내용만(throw 금지) |
| 워드 `docxService.blockXml` | default = 안의 내용 순서대로 | 버튼만 case(«글자 (링크)» 한 문단) · 여백 = 빈 문단 · 나머지는 default 그대로(단은 위→아래) |
| 검색 `extractText` · 공유/AI 읽기 `extractBlockText` | 글 노드는 재귀로 잡힘 | 버튼 `label`(+링크)을 글자로 |
| 문서 AI 수정 `docAiEdit.extractBlocks` | 재귀로 안쪽 문단을 찾는다 | 변경 없음 — 안쪽 문단만 바꾸고 블록 노드는 바이트 그대로(검증 사례 추가) |
| AI 고쳐쓰기 `ai-generate` base_html 왕복 | HTML → 노드 | parseHTML 이 data 속성으로 되읽음 · 프롬프트에 «data-pq-* 상자는 그대로» 한 줄 · 재생성 뒤 블록 수가 줄면 알림 |
| 옛 화면(배포 전 번들) | 모르는 노드 → 안 내용 잃고 저장하면 지워짐(차트 실측) | `GUARDED_NODES`(서버)·`EDITOR_NODES`(화면)에 5개 더함 → 옛 화면 저장 409 `editor_outdated` |
| 서명란 `signatureField` | 문서 어디든 `data-signature-field` 로 끼움 | **단 안 서명란 허용**(갑·을 나란히) — signedDocument 는 HTML 정규식(`FIELD_RE`)으로 끼우고 `readSignatureFields` 는 재귀라 위치 무관(확인). 단 `findManualSignatureSpots`(«서명:____» 글 자리 찾기)는 **최상위 블록 index** 기준 — 블록 안 글 자리는 못 찾거나 index 가 어긋난다 → 블록 안은 찾지 않도록(최상위만) 명시하고 검증 |
| 복사·템플릿·휴지통 복원 | content_json 통째 | 변경 없음(검증만) |

## 7. 검증 계획
- 단위: `normalizePageBlock` — 모르는 tone/ratio/size → 기본값 · href `javascript:`·`data:`·`//evil`·`  java\tscript:` → 빈 링크 · label 41자 → 40 · ratio 와 단 개수 불일치 맞춤.
- 같은 HTML 증명: 같은 content_json → 화면 `postContentToHtml` == 서버 `nodeToHtml`(블록 부분 문자열 일치).
- 스키마: 구역 안 구역·단 안 단·카드 안 카드 붙여넣기 → 안 들어가고 바깥으로 풀림.
- 실호출: dev 문서 저장 → 재조회 일치 · 게스트 링크(무로그인) · PDF(pdftotext 글 순서 + 스크린샷 단 나란히) · 서명 요청 고정본(단 안 서명란에 서명 끼워짐) · 워드 · 복사 · 옛 화면 표시 없이 저장 → 409 · 정화기 반증(`<div data-pq-section style="background:url(x)" onclick=…>` → style·onclick 사라짐).
- 화면 3폭 × (편집기 삽입·도구줄·버튼 창 · 보기 · 게스트 · 웹페이지로 보기) — `elementFromPoint` + 스크린샷.
- 가드: `npm run build` · `guard-invariants` · `--suite signature` · `--suite tenant`.

## 8. Fable 에 묻는 것
1. 모양을 `style` 이 아니라 **data 속성 + 공용 CSS 한 벌**로 싣는 것 — 정화기·PDF·공유 링크 관점에서 맞는가(인라인 style 허용 확장 대신).
2. 자리 규칙(구역>단>카드, 같은 것 중첩 금지)이 너무 좁거나 넓은가. 단 안 서명란 허용이 서명 흐름(SignatureSpotsStep·고정본)에 문제 없는가.
3. 반응형 기준을 화면 폭이 아닌 **container query(상자 폭 560px)** 로 — PDF(Chromium)·옛 브라우저(앱 웹뷰) 위험.
4. [웹페이지로 보기] 를 저장 없는 보기 모드로만 두는 것(공유 링크·게스트는 보통 문서 폭) — 다)로 갈 길을 막지 않는가.
5. 빠진 소비처·검증.

## 9. Fable 설계 판정 반영 (2026-11-30 DESIGN: FIX → 반영 · 재판정 없이 구현)
| # | 지적 | 반영 |
|---|---|---|
| 1 | `group:'block'` 이면 인용·목록·표 칸이 페이지 블록을 받아 자리 규칙이 샌다 | 6 노드는 그룹 `pqPage`(block 아님) · 내용식을 이름으로: section `(block|pqColumns|pqCard|pqButton|pqSpacer)+` · column `(block|pqCard|pqButton|pqSpacer)+` · card `(block|pqButton|pqSpacer)+` · Document `(block|pqPage)+`(StarterKit `document:false`) — **PostEditor·postContentHtml 이 같은 한 벌**(`pageBlockExtensions()` 한 함수). 검증: 표 칸·인용·목록 안 삽입/붙여넣기 거절 |
| 2 | 멤버 보기(`PostEditor editable=false`)는 정화기를 안 지난다 · PUT·에이전트로 임의 attrs | 화면 `renderHTML`·NodeView 도 `normalizePageBlock` 을 지난 값만 쓴다(차트 `normalizeChart` 와 같음) |
| 3 | href 판정이 safeHref·RICH_URI_RE 와 다르다 | `pqPageBlocks.safeButtonHref` 전용 — 제어문자·공백 제거 뒤 `https?:`·`mailto:`·`tel:`·`/x`(단 `//`·`/\` 거절)만. PDF 는 base 가 없어 `/경로` 를 공개 앱 주소로 절대화 |
| 4 | container query 는 자기 모양을 못 바꾼다 | 단 묶음 `display:flex;flex-wrap:wrap` + `@container (max-width:559px){[data-pq-column]{flex-basis:100%}}` · `[data-pq-column]{min-width:0}` · 비율은 `flex-grow` |
| 5 | 컨테이너에서 나가는 길이 없다(폰) | 블록 도구줄 [위에 줄 넣기][아래에 줄 넣기] · 컨테이너 `isolating`·`defining` · 단 수 ≠ ratio 를 맞추는 `appendTransaction` |
| 6 | 색은 바탕·글자 짝 | 모든 tone 이 background + color 를 함께 · ink 안의 카드(none)·표 머리·인용·코드·링크·서명 상자 규칙 · 3폭 스크린샷에 ink>카드/표/서명란 |
| 7 | 노드는 6개(`pqColumn`) | GUARDED_NODES·EDITOR_NODES·EXTENSIONS·nodeToHtml·배포 가드 모두 6개 |
비차단 반영: PDF 카드·버튼 `break-inside:avoid` · HTML 왕복(JSON→HTML→JSON) 검증 · DOMPurify data-* 반증 시험 · 앱 안 경로 버튼은 보기 HTML 에서 라우터 이동(클릭 위임) · 3단 서명란 스크린샷 · 에이전트 replace 로 블록 통째 삭제는 범위 밖(차트와 같은 기존 위험) · **옛 번들은 저장만 409, 보기는 빈 본문 — 감수(차트와 같음)** · 웹페이지 보기는 `postContentToSafeHtml` + `pqPageCss` 로 그린다(나중 공개 발행이 같은 조각).
