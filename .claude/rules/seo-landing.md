---
paths:
  - "dev-backend/services/seoArtifacts.js"
  - "dev-backend/services/seoFeeds.js"
  - "dev-backend/scripts/indexnow-ping.js"
  - "dev-backend/services/publicContent.js"
  - "dev-backend/services/ogSources.js"
  - "dev-backend/routes/landing_visits.js"
  - "dev-backend/routes/og.js"
  - "dev-backend/routes/insights.js"
  - "dev-backend/routes/blog.js"
  - "dev-frontend/public/seo-pages.json"
  - "dev-frontend/src/utils/englishPath.ts"
  - "dev-frontend/src/utils/langPreference.ts"
  - "dev-backend/services/adChannel.js"
  - "dev-frontend/index*.html"
  - "dev-frontend/src/pages/Landing/**"
  - "dev-frontend/src/components/Landing/**"
  - "dev-frontend/src/pages/Insights/**"
  - "dev-backend/services/brochure/**"
  - "dev-backend/routes/platform_public.js"
---

<!-- CLAUDE.md 에서 옮긴 규칙 (2026-10-23). 이 경로의 파일을 읽거나 고칠 때 자동으로 실린다. 문장은 옮기기만 했다. -->
# 랜딩 SEO·방문 집계

**랜딩 SEO · 방문 집계 (2026-09-21):** 대상은 **랜딩(공개 소개·인사이트·Q위키)뿐** — 워크스페이스는 대상 아니다.
공개 페이지 정본 `dev-frontend/public/seo-pages.json`(새 공개 페이지를 만들면 한 줄 추가). `services/seoArtifacts.js` 가
**운영 DB 기준으로 운영에서** 페이지별 HTML·`sitemap.xml`·`rss.xml` 을 만든다(배포 직후·서버 시작·매일 0시) — dev 빌드에서 만들면
dev 에만 있는 글이 운영에 샌다(그래서 배포 rsync 가 생성물을 뺀다). nginx 무변경: `/x` → `/x/` → `x/index.html`.
**Google OAuth 심사 목적 문장**(`hero.purpose1·2`)은 홈 화면 본문·검색용 HTML·index.html noscript 세 곳에, `naver-site-verification` meta 는 네이버 소유확인 — **지우지 말 것.**
(2026-12-30 부터 한국어 홈 description 은 Irene 최종본 문구다 — 심사 문장은 화면 맨 아래 `home-purpose` 구역이 맡는다.)
**홈은 두 벌이다 (2026-12-30 · D148 · `docs/HOME_SCENE_DESIGN.md`)** — 한국어 `HomeKoPage`(장면형 · 문구 `homeKo` 는 글자 그대로) · 영어 `HomePage`(종전). 갈리는 곳 `RootRoute`.
seo-pages.json 의 `sectionsKo` 는 한국어 화면의 구역이 영어와 다를 때만 쓴다(홈·기능). 비교표는 한국어 `/features/#compare` · 영어 홈 — 부품 `HomeCompare` 하나.
★ 2026-09-22 — **본문도 HTML 에 싣는다.** 네이버·AI 크롤러(GPTBot·Perplexity·Claude)는 JS 를 대개 안 돌려 그동안 제목 한 줄만 봤다
(홈 513자·요금제 151자). 이제 `<div id="root">` 안 시각숨김 `<main id="seo-prerender">` 에 **화면과 같은 문구**
(`seo-pages.json` 의 `sections` = landing.json 키 · `faq` = FAQPage · `list` = 글 링크)를 넣고, 앱이 뜨면 React 가 갈아끼운다.
홈도 생성한다 — 빌드 원본은 `index.template.html` 로 보관. ★ nginx `gzip_static` 이라 **`.gz` 도 같이 쓴다**(옛 압축본이 있으면
구글봇·브라우저는 새 파일 대신 그것을 받는다 — curl 로 재면 멀쩡해 보인다).
방문 집계 `landing_visits`(숫자만)·`landing_visitors`(하루 비밀 해시) — 쿠키·IP·UA 저장 없음, 무인증 `POST /api/landing-visits` 는
랜딩 주소만·봇 제외·IP 분당 60. 조회는 플랫폼 관리자 > 랜딩 방문.

**★ 2026-11-20 — 공개를 켜고 PlanQ 가 승인한 워크스페이스 페이지(/w/<주소>)와 회사 찾기(/directory·/directory/<업종>)도 대상이다** (docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §8 · Irene «권고대로»).
위 «워크스페이스는 대상 아니다» 의 예외는 이것 하나 — 켜지 않은 워크스페이스는 그대로 대상 아니다.
- 생성은 `services/seoWorkspacePages.buildWorkspacePages`(seoArtifacts 가 부른다 · 같은 목록 파일이라 끄면 다음 생성에서 지워진다) — **끄기·내리기·주소 바꾸기는 그 요청 안에서** `removeWorkspacePageFiles` 로 HTML·.gz 를 지운다.
- «공개인가» = `services/workspacePage.isPubliclyListed` 한 술어(상태 public ∧ 삭제 안 됨 ∧ 전체 스위치 ∧ 노출 자격 plan.can('public_listing')). API·HTML·디렉터리·공개 문의가 같이 쓴다.
- 공개 회사 3곳 미만 업종 목록은 noindex + 사이트맵 제외. 영어 회사 페이지는 영어 소개글이 있을 때만(hreflang 짝).
- **배포 rsync 는 `/w/`·`/directory/`·`/en/w/`·`/en/directory/` 와 하위 index.html.gz 를 뺀다**(dev 시험 회사가 운영에 새지 않게 — 생성은 운영 DB 로 운영에서).
- 랜딩 머리줄은 9번째 항목 자리가 없다(1280~1440 에서 넘침 실측) — «회사 찾기» 는 리소스 첫 줄 + 바닥글.

**★ 2026-12-08 — 방문·가입 나라(세 번째 언어를 데이터로 고르기, Fable 설계 PASS)** — `landing_visits.country`(고유키 5열)·`landing_visitors.country`·`users.signup_country` 두 글자.
나라는 서버가 `services/geoCountry.countryOf(req.ip)` 로만 정한다(DB-IP Country Lite mmdb · 패키지 버전 고정 · 요청 본문에서 받지 않음) — **IP 는 저장하지 않는다**, 모르면 'ZZ'(절대 throw 안 함).
가입 나라는 계정을 만드는 그 요청에서(`routes/auth.js` 이메일 · `routes/oauth/finish.js` 구글·애플). `signup_country`·`signup_source` 는 전역 toJSON 이 응답에서 내린다(관리자 집계 SQL 만 읽음).
나라별 표 정의(유료 = 가입 코호트 · owner · plan paid is_revenue)는 `services/landingCountryStats.js` 머리말 — 바꾸려면 Fable calc. 출처 표기 «IP Geolocation by DB-IP» 는 관리자 카드 아래.

### SNS 공유 미리보기 언어 (2026-12-12, Irene «글로벌 서비스하려면 영어로도 표시되어야 하지 않아?»)
- 정본 `dev-backend/middleware/ogMeta.js` 하나. **공유 링크 = 공유한 워크스페이스의 `default_language`** · 명함 = 주인 `users.language` · 랜딩·그 외 = 주소(`/en/…`).
  크롤러의 Accept-Language 는 받는 사람의 언어가 아니다 — 쓰지 않는다. 사용자가 쓴 제목은 그대로, 우리가 붙이는 꼬리표·설명·썸네일(`og-default-en.png`)만 바꾼다.
  문구는 그 파일 `OG_TEXT` ko/en 한 벌 — 새 공유 종류를 더하면 두 언어를 같이 쓴다. `platform_settings.seo_*`·`og_image_url` 은 한국어 기본용이라 영어에 쓰지 않는다.
- **랜딩·공개 페이지는 미리 만든 HTML 을 수집기에게도 그대로 준다**(`prerenderedFile`) — 전에는 수집기(페이스북·카카오 등)에게 `/en/`·`/features/` 까지 한국어 기본 카드가 나갔다(사람·구글만 페이지별 OG 를 받았다).

**★ 2026-12-22 — 스크롤하면 나타나는 구역(`hooks/useReveal`)의 조건은 «화면 아래 10% 선을 넘었나» 하나다.** «구역의 몇 % 가 보이면» 으로 되돌리지 않는다 —
글이 쌓여 구역이 화면의 몇 배로 길어지면 그 비율이 화면에 들어올 수 없어 운영 /insights 가 통째로 비었다. 검사 `node scripts/e2e/run.js --suite landingreveal`(대조군 `LRV_CONTROL=1`).

**소개자료 PDF (2026-12-24 · D95 · `docs/BROCHURE_DESIGN.md`)** — 정본은 `landing.json` 의 `brochure.*`(+ 보안·비교·단계 문구 재사용)·`config/plans.js`·`wiki-img` 그림·새 소식. `services/brochure` 가
서버 시작·매일 0시에 **바뀐 때만** 다시 만든다(`dev-backend/generated/brochure`, git 제외). ★ 공개 주소는 만들어 둔 파일만 읽는다 — 요청이 크롬·DB 를 부르게 하지 않는다.
★ 소개자료 문구에 금액을 글자로 적지 않는다(`{{basic.price}}` · 가드 plancopy). 한 쪽이라도 넘치면 새 파일을 버리고 옛 파일을 둔다 → 문구를 고친 뒤 `node dev-backend/scripts/check-brochure.js`.

**★ 2026-12-28 — 공개 주소는 «주소가 언어를 정한다»: `/en/…` = 영어, 그 밖의 검색 대상 공개 주소 = 한국어 (D127).** 브라우저 언어·저장값·계정 언어로 바꾸지 않는다 —
브라우저 언어를 따르던 동안 구글봇(영어 브라우저)이 한국어 주소를 전부 영어로 보았다(15일간 번역 요청 en 943 · ko 0). 봇만 따로 대하지 않는다(사람과 봇에게 다른 것을 주는 일).
- 판정은 `utils/englishPath.ts` 하나(`publicPathLang`·`publicPathFor`). 첫 화면 `i18n.ts`(`startLang`) · 화면 안 이동 `PathLanguage`(ShellApp Routes 를 감싼 한 곳 — 전의 EnglishRoute) · 제목 `useSeoHead`.
- **주소 때문에 정한 언어는 저장하지 않는다.** 저장(i18nextLng)은 사람이 고른 때와 계정 언어뿐 — `utils/langPreference` `rememberLanguage`. 공개 화면을 나가면 계정 → 고른 언어 → 브라우저 언어로 되돌린다.
- 공개 화면의 링크는 react-router `Link` 대신 `components/Landing/PublicLink`(언어 접두어 + 끝 «/»). 앱·로그인·공유 화면에서 공개 페이지를 열 때는 `utils/uiPublicPath`.
- 언어가 다른 사람에게는 맨 위 띠(`LanguageBand`)로 권한다 — 자동으로 옮기지 않는다. 폰·데스크탑 앱과 팝아웃은 종전대로 앱 언어.
- 새 공개 페이지를 만들면 `englishPath.ts` `PAIRED` 와 `i18n.ts` `isPublicFirstPath` 두 목록에 넣는다 — 앞이 빠지면 구글봇에게 영어로 보이고, 뒤가 빠지면 번역 37개를 다 받고서야 글자가 나온다(그 페이지만 쓰는 묶음은 `publicFirstNs`).
- 검사 `node scripts/e2e/run.js --suite kofirst`(대조군 `KOFIRST_BASE=<고치기 전 서버> KOFIRST_ONLY=bot`) · `--suite enfirst`.
- 방문 집계: 영어 주소·도움말 글(`/guide/a/`)도 센다. `lab.planq.kr`·`entry.planq.kr` 은 «사이트 안» 이 아니라 유입 `lab`·`entry`(`services/adChannel` 한 곳 — 방문·가입·문의 같은 판정).

**★ 2026-12-28 — 네이버는 따로 잰다 (`docs/seo/naver-2026-12-28/01-NAVER-PLAN.md`).** 막힌 것이 아니라 거의 안 읽는다 — 15일에 9쪽, 제품·비교·업종 글 0(구글봇 328쪽).
- 측정 `python3 scripts/seo-naver-report.py` — **역조회가 `.naver.com` 인 요청만** 센다. 우리 시험이 Yeti 이름을 써서 «네이버가 비교 글을 받았다» 고 잘못 적은 적이 있다. 시험할 때 검색 로봇 이름을 그대로 쓰지 않는다.
- IndexNow 는 **글자가 바뀐 주소만**(본문 지문 `services/seoFeeds.fingerprintOf` — 청크 이름·메뉴·구조화 데이터를 넣지 않는다, 넣으면 배포마다 전부 «바뀜»). 보낸 기록은 곳마다 따로.
- `sitemap-ko.xml`(네이버 제출용)·`rss.xml`(본문 전체 · 업데이트 5개까지) 도 같은 생성기가 만든다. 생성물을 새로 더하면 배포 rsync 제외(`SEO_EXCLUDES`)에도 넣는다 — 안 넣으면 dev 글이 운영에 샌다.
- 공개 페이지를 `seo-pages.json` 에 더할 때 `sections` 를 빼면 본문이 한 줄뿐인 페이지가 나간다(자가진단 29자 실사례).
- 유입 `naver` = 네이버 검색. 블로그·카페·그 밖은 `naver:blog`·`naver:cafe`·`naver:etc` — 네이버 전체는 합이다(12-28 이전 `naver` 줄은 갈래 없이 네이버 전체).
- 검사 `node dev-backend/scripts/check-seo-feeds.js`.
- **역할(D138, 2026-12-29)**: 업무 연구 글 = lab.planq.kr(정본) · 네이버 블로그 = 새로 쓴 실무판 · planq.kr 인사이트 = 제품 업데이트. 새 업무 연구 글을 인사이트에 쓰지 않는다. lab 링크는 `config/labLinks.ts` 와 `seo-pages.json`(`lab`·`labArticles`) 두 곳 — 한국어 화면에만.
- **lab 글 규칙(D151)** `docs/marketing/lab/README.md` — 2주 1편·글 모양·나가기 전 검사(`scripts/content-supply/lab.js`)·공통 끝맺음. planq.kr 화면에서 lab 으로 가는 링크는 `labHref()` 로 표식을 붙이고, 검색용 본문(`seo-pages.json`)에는 붙이지 않는다.
- **★ PlanQ 무료 제안 이름은 «무료 시작 상담 30분»(D142, 2026-12-29)** — «진단» 은 워프로랩 유료 서비스 이름이라 PlanQ 화면·메일·블로그·lab 끝맺음에 쓰지 않는다. 문구 원본은 전략 문서 `claude/planq-copy-strategy.md`(방에서 새로 짓지 않는다).

**★ 2026-12-25 — 공개 페이지 이동의 스크롤은 `components/Landing/PublicScrollManager` 한 곳.** 새 화면 = 맨 위 · 뒤로/앞으로 = 보던 자리(본문이 늦게 와도 다시 맞춤) ·
주소의 `#id` = 그 항목 · 같은 화면의 거르기(`?q=`)와 언어(/en)만 바뀜 = 그대로. 페이지에 `window.scrollTo(0,0)` 을 넣지 않는다(뒤로 와도 맨 위로 튄다).
경로가 바뀌는 거르기는 `navigate(…, { state: KEEP_SCROLL })`. 대상 경로 판정 `utils/publicSurface` `isDocumentScrollPath`(로그인 뒤 앱 화면·팝아웃은 아님). 검사 `--suite publicscroll`.

**★ 2026-12-29 — 광고 랜딩(`/for/*`)의 주 버튼은 «무료 시작 상담 30분 신청», 가입은 보조 (Irene · D136 · `docs/ads/GOOGLE_SEARCH_2W_DESIGN.md`).**
- 신청 주소는 `config/startCall.ts` 한 줄(`/start-call`). 접수는 kind `onboarding_call` + source `start_call`(옛 `landing_contact:diagnosis_call`·`landing_contact:onboarding` 은 읽기만).
- 광고로 들어온 사람의 머묾·버튼은 같은 비콘 주소에 `ev` 로 보낸다(`services/adTouch.recordAdEvent` 한 곳) — 대장에 없는 값은 `(unregistered)`, 방문 없는 사건은 버린다. gclid 값은 저장·전송하지 않는다.
- 광고 문구·키워드 정본 `dev-backend/config/ads/google-*.json`. 요금·글자 폭은 가드 `--category=adcopy` 가 본다. 광고 화면에는 `scripts/export-google-ads.js` 가 만든 것만 넣는다.
- 검사 `node dev-backend/scripts/check-ad-keywords.js` · `--suite adlanding`.

**★ 2026-12-29 — 무료 시작 상담 신청은 `/start-call` 한 곳 (D144 · `docs/START_CALL_DESIGN.md`).** 상담 버튼을 새로 달 때는 `START_CALL_URL` 만 쓴다(`/contact?type=…` 금지 — 옛 주소는 옮겨 주기만 한다).
- 칸은 여섯, 문구는 Irene 확정 원본(`landing.json` `startCall`). 앱 대시보드 신청 창과 칸 부품(`OnboardingCallFields`)이 같다.
- ★ 자동으로 시간이 잡히기 전(희망 시간 방식)에는 «시간 잡았습니다»·«회의 링크를 보냈습니다» 라고 쓰지 않는다.
- 도입 사례는 공개 허락을 받은 것만 `startCall.cases` 에 넣는다 — 비어 있으면 자리가 안 보인다.
- 상단 메뉴에 `/service`(워프로랩 유료)를 되돌리지 않는다 — 푸터 «업무체계 설계 (워프로랩)» 하나. 검사 `--suite startcall` · `--suite landinggnb`.

**★ 2026-12-30 — 공개 페이지 글자 기준은 `components/Landing/landingType.ts` 한 곳 (D155).** 첫 제목 48/32 · 구역 36/28 · 큰 카드 24/20 · 카드 소제목 20/18 · 도입 18/17 · 본문 16 · 보조 14(PC/폰).
- `pages/Landing`·`components/Landing` 에서 `font-size:` 를 직접 쓰지 않는다 — `${LT.card}` 처럼 조각만 보간한다(폰 크기 포함). 가드 `--category=landingtype`. 앱 화면은 `theme/tokens` 그대로다.
- 본문 굵기 400 이상, 흰 바탕 본문 회색은 #475569. 같은 줄 카드는 격자에 `alignRows(줄 수)` 를 걸어 제목·본문 시작 높이를 맞춘다.
- 앱과 같이 쓰는 부품(신청 칸·고르기 칸)은 부품을 고치지 말고 공개 페이지 쪽 껍데기에서 크기를 올린다(StartCallPage `CallFields`).
- 그려진 크기·넘침·카드 높이는 `node scripts/e2e/run.js --suite landingtype`(대조군 `LTYPE_CONTROL=1` · `LTYPE_PATHS`·`LTYPE_SIZE` 로 좁힘).
- 보안 페이지: 쉬운 말 먼저, 기술 이름(bcrypt·AES-256)은 괄호로. 없는 것의 사실은 «알아 두실 점» 에만.

## 디테일 페이지(/details/) — 장면 18장 (2026-12-30 · D156)
- 카드 = 겪은 장면(제목) → PlanQ 가 하는 일(본문). 메뉴·기능 이름을 제목에 쓰지 않는다. 문구 `landing.json detailsPage.items`(ko/en 같이), 순서·묶음·바로가기 `components/Landing/details.ts`.
- 카드를 더하거나 문구를 바꾸면 `dev-backend/scripts/check-details-cards.js` 와 `docs/marketing/DETAIL_FEATURES_2026-12-30.md` 를 같이 고친다. 해 보기 전에 «됨» 이라고 적지 않는다.
- `app` 은 카드가 말한 자리가 바로 열리는 주소만. 메뉴 첫 화면이면 비운다(단추가 빠진다).
- 목록이 바뀌면 HOME_DETAIL_IDS · `config/featureHighlights.js` · `check-wiki-freshness.js` LANDING_AREAS · seo-pages.json · llms.txt 를 같이 맞춘다.

## 홈 «직접 눌러 보는 칸» — 공개 AI 주소 (2026-12-31 · D148 · `docs/HOME_TRY_DESIGN.md`)
- 방문자가 적은 글은 우리 쪽 어디에도 안 남긴다. 이 길에 로그·오류 문구·집계를 더할 때 글(또는 `err.message`)을 넣지 않는다. 새 비회원 AI 용도는 `llm.js` `sensitive: true`.
- 여는 날(`openAt`)·예시 글은 `dev-backend/config/homeTry.json` 한 곳(서버·화면 공용 → 바뀌면 --skip-build 금지). `openAt` 은 처리방침 1.9 시행일과 같이 움직인다(배포 점검이 막음). «저장하지 않습니다» 와 OpenAI 보관 줄은 늘 같이 보인다.
- 실제 결과에 직무·담당을 짐작해 붙이지 않는다. 준비된 결과에는 늘 «예시» 를 적는다. 검사 `node dev-backend/scripts/check-home-try.js`.

## 이어서 보기·비교 모음·없는 페이지 (2026-12-31 · `docs/seo/multisite-2026-12-28/02-PLANQ-FIX-PLAN.md` 4-1)
- 공개 페이지끼리의 링크 정본은 `dev-backend/config/contentLinks.json` + `landing.json` `relatedLinks` — 화면(`components/Landing/RelatedLinks.tsx`)과 검색용 HTML(`services/contentLinks.js`)이 같이 읽는다. 화면에만 더하지 않는다. 기능 페이지의 자리 이름(`#q-task` …)을 바꾸면 이 파일도 고친다.
- 비교 글을 더하면: `compareLinks.ts` · `seo-pages.json` · `comparePages.<key>` · `compareHub.leads.<key>`.
- 인사이트 순서(의도형 글 → 그 밖 → 업데이트)는 `contentLinks.sortInsights` 한 곳 — 목록 API 와 검색용 목록이 같이 쓴다.
- 없는 주소: 로그인 안 한 사람에게 `NotFoundPage`(noindex · 대표 주소 뗌). 로그인·앱은 종전대로. ★ `useNoindex` 는 서버가 404 라고 답했을 때만 — 연결 실패에 쓰면 멀쩡한 글이 검색에서 빠진다.
- 글을 발행·고침·내림 하는 새 길을 만들면 `regenerateSoon()` 을 부른다(안 부르면 자정까지 검색용 페이지가 옛것).
- ★ 운영 nginx 는 `/insights/<글>/`·`/guide/a/<글>/`·`/compare/<글>/`(+`/en/`)에 **파일이 없으면 404** 를 준다(2027-01-02 · `scripts/apply-nginx-missing-page.sh`, 켜진 뒤부터). 이 세 자리 밑에 새 화면을 만들면 `seo-pages.json` 이나 생성기에 파일을 만들게 한다. 서버 밖에서 도는 발행 스크립트도 `generateSeoArtifacts` 를 부른다.
  안드로이드 앱 웹뷰(`; wv)`)에만 200 — 첫 문서가 404 면 Capacitor 가 오프라인 화면으로 바꾼다. 이 예외를 지우지 않는다.
- 사이트맵 lastmod = 글은 고친 날, 정적 페이지는 글자가 바뀐 날(지문). 배포한 날을 쓰지 않는다.
- 검사 `node dev-backend/scripts/check-seo-links.js` · `node scripts/e2e/run.js --suite seolinks`(대조군 `SEOLINKS_BASE=https://planq.kr`).
