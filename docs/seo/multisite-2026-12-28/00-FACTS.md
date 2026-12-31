# 사실 모음 — PlanQ·Lab·Entry 검색 노출 조사 (2026-12-28 · [Opus] 실측 · 판단은 여기 없음)

측정 대상은 운영(https://planq.kr, 배포 325e213b0 · 12-28 07:01 UTC). 읽기만 했다. Search Console·GA4 화면은 이 서버에서 열 수 없다 — 그 숫자는 Irene 이 준 것이다.

## A. 구글봇이 보는 언어 (가장 큰 사실)
- A1. 서버가 주는 첫 HTML 은 한국어 주소면 한국어다(사이트맵 534개 전부 200 · 대표 주소 일치 · 제목/설명 중복 0 · 구조화 데이터 오류 0). 일반 크롬·구글봇(PC/모바일)·네이버·빙에게 주는 HTML 이 바이트까지 같다. Accept-Language 를 바꿔도 같다.
- A2. 자바스크립트가 돌면 화면 언어는 «저장값 → 브라우저 언어» 로 정한다(`dev-frontend/src/i18n.ts` detection.order). 주소가 `/en` 이면 영어로 고정하지만(12-25), **한국어 주소를 한국어로 고정하는 규칙은 없다.**
- A3. 재현: 구글봇 이름 + 영어 브라우저(en-US)로 운영을 그리면 한국어 주소가 영어가 된다. `/` 한글 28자·영문 6,452자, 제목 «PlanQ — Client work, in one place | …» / `/pricing/` «Pricing — Start free…» / `/compare/client-work-tools-for-agencies/` «Work tools for small client-service teams, compared» / `/insights/`·글·`/service/`·`/about/`·`/features/` 모두 같다. 대표 주소는 한국어 주소 그대로, `<html lang>` 은 en 으로 바뀐다. 한국어 브라우저면 정상(`/` 한글 2,537자).
  제목·설명도 `hooks/useSeoHead.ts` 가 화면 언어로 덮는다. 도움말 글은 제목은 한국어·본문은 영어로 섞인다.
- A4. 실제 구글봇(66.249.*) 15일 기록(12-14~28): 번역 파일 요청 **영어 943 · 한국어 0**. 빙 영어 634 · 한국어 0. 네이버 한국어 120 · 영어 0. 한국어 주소(`/`·`/start/`·`/brochure/`·`/insights/update-…/`·`/guide/a/…/`)를 그리면서 `locales/en/landing.json` 을 받은 기록이 있다.
- A5. 구글 문서: 구글봇은 Accept-Language 를 보내지 않는다(locale-adaptive-pages) · 페이지 언어는 «보이는 내용» 으로 정하고 lang 속성은 안 쓴다 · 언어별 주소를 따로 쓰고, 추측한 언어로 자동으로 바꾸지 말라(managing-multi-regional-sites) · 구글은 그려진 HTML 에 보이는 것만 본다(javascript-seo-basics).
- A6. 언어 전환 KO·EN 은 `<button>`(LandingLayout.tsx 199·201)이고 주소가 안 바뀐다. 한국어 ↔ 영어 주소를 잇는 `<a>` 가 없다(hreflang 만 있음). x-default 는 영어 주소(12-09 Irene 승인).
- A7. 언제부터: `order:['localStorage','navigator']` 는 04-08 첫 커밋부터. /en 주소는 10-04 부터라 그 뒤로 한국어·영어 주소가 구글에게 같은 영어 본문이다.
- 확인 못 함: 구글이 실제로 색인에 저장한 본문(URL 검사 «크롤링된 페이지 보기» 로 볼 수 있음).

## B. 비교 페이지가 «발견 안 됨» 이던 것
- B1. `/compare/daouoffice-free-plan-alternatives/`·`/compare/client-work-tools-for-agencies/`·`/compare/planq-vs-naver-works/` 는 12-27 13:24 UTC 커밋(85c3eb0a3), 운영에 폴더가 처음 생긴 것이 **12-28 07:00 UTC(16:00 KST)**. 측정 기간(~12-25)에는 없던 주소다.
- B2. 배포 당일 구글봇이 세 페이지 ko·en 6개를 모두 받아 갔다(200). ~~빙·네이버도 받았다.~~ **[고침 12-28]** 네이버·빙 이름의 요청은 우리 개발서버의 시험이었다 — 진짜 네이버 로봇은 비교 페이지를 한 번도 안 열었다(`../naver-2026-12-28/00-FACTS.md` B3). 먼저 있던 4쌍(honeybook 등, 12-09)은 구글봇이 12-15 부터 여러 번 받았다.
- B3. 구글봇이 화면을 영어로 그리므로 한국어 비교 페이지의 화면 속 링크는 `/en/compare/…` 로 나간다(HomePage.tsx 254 · ComparePage.tsx 97). 그려진 화면에 한국어 비교 주소로 가는 링크가 0. (첫 HTML 의 nav 에는 267쪽 모두 링크가 있다.)
- B4. `/compare/`·`/en/compare/`·`/guide/a/`·`/en/guide/a/` 는 **403**(하위 폴더만 있고 index 가 없음). 비교 목록 페이지는 없다. 바닥글·머리줄에 비교 페이지 링크 없음(홈 본문에만).
- B5. 구글봇의 sitemap.xml 요청은 15일에 3번(12-15·24·25). 새 페이지는 사이트맵이 아니라 첫 HTML 링크/렌더로 찾은 것으로 보인다.
- B6. 사이트맵에서 정적 페이지 46개(ko·en)는 lastmod 가 없다. 글에는 있다.

## C. 색인·중복·크롤링
- C1. 없는 주소도 전부 200 + 홈 HTML(대표 주소 = 홈). 화면이 뜨면 `/` 로 옮긴다(App.tsx 950). 없는 글은 `/insights/zzz-none/` 그대로 빈 화면·noindex 없음. nginx `try_files … /index.html`.
- C2. planq.kr 에는 옛 워드프레스(기획·디자인 글)가 있었다 — 지금도 `/기획노하우3기획과-계획의-차이/`(15일 23회) `/기획노하우5기획-프로세스-6단계/`(21회) `/mz세대-제대로-알아보기/`(6회) 등이 요청되고 200 + 홈이 나간다. 구글봇도 2개를 2번씩 요청했다. `/wp-content/uploads/…` 그림 요청도 온다(main 참조). `/pos`·`/demo`·`/mobile/with-min-cafe`·`/referral-program`·`/pricing?tab=restaurant` 같은 다른 제품 옛 주소도 구글봇이 요청(200 + 홈).
- C3. main.planq.kr 은 지금 **모든 주소가 https://planq.kr/ 홈으로 301**(없는 주소도). 구글 문서: 관련 없는 옛 주소 여럿을 홈으로 보내면 소프트 404 로 볼 수 있다. 언제부터인지 확인 못 함(12-28 이전 main 참조 그림 요청 788건이 있어 최근으로 보임). main 정리는 이번 범위 밖.
- C4. /privacy·/terms·/login·/register 의 첫 HTML 은 홈 것(대표 주소 = 홈). /privacy·/terms 는 구글 심사 등록 주소라 못 바꾼다.
- C5. www → http://planq.kr → https 두 번 이동(운영 nginx 설정은 읽기 권한이 없어 원인 확인 못 함 · 저장소 `scripts/nginx-planq.kr.conf` 는 한 번에 https).
- C6. 화면 속 링크는 `/pricing` 처럼 끝 `/` 가 없어 매번 301 을 거친다. 구글봇 301 120건.
- C7. 구글봇 요청 10,659건 중 앱 파일(js) 8,948(84%)·번역 json 970·페이지 615(6%). 공개 페이지 하나를 그리는 데 요청 247~279건(js 223~244개).
- C8. 401: 공개 화면이 `/api/auth/refresh` 를 불러 401 이 난다(로그인 안 한 사람 정상 동작). 구글봇에게는 15일 페이지 401 0건. 네이버 6건은 전부 이것. Search Console 의 401 표시가 어느 주소인지는 확인 못 함.
- C9. noindex 는 광고 랜딩 3개(응답 머리)·업종 회사 목록뿐 — 의도대로.
- C10. robots.txt 정상(검색·AI 허용, /api 만 막음).
- C11. 인사이트 136개 중 업데이트 소식 107 · 영상 15 · 검색 의도형 글은 약 10(에이전시·개발사·컨설팅·제작사 업무관리, 회의록 정리, 프로젝트 수익성, 고객 요청 흩어짐, 도구 합치기). 도움말 108. «휴지통 복구» 같은 도움말 글이 일반 검색어로 노출된다(Irene 숫자).

## D. 정체성·이름
- D1. 홈 제목이 세 벌: 첫 HTML «PlanQ — 일을 일답게 하다» · 화면이 뜬 뒤 «PlanQ — 일을 일답게 하다 | 대화·업무·자료·청구를 한 곳에서»(seo-pages.json) · 영어로 그리면 영어. 홈 머리는 index.html 이 정본이고 설명문은 Google 로그인 심사 문장 + 영어가 한 줄에 붙어 있다(**설명문은 지우지 말 것**).
- D2. 홈 H1 도 갈린다: 첫 HTML «PlanQ — 일이 일이 되지 않게» · 화면 «하나로 연결해 시간을 돈으로 바꾸는 수익성 엔진». 제품 범주어(업무관리·협업)가 제목·H1 에 없다. 기능 페이지 제목은 «기능 — Q talk·Q task…», H1 «필요한 건 전부 여기 있습니다.», 홈의 h1 문구에 «업무관리» 없음.
- D3. 정의 문장 정본 `seo-pages.json definition`(10-07 Irene «주 업무는 업무관리·내부소통»): «…비즈니스 업무관리 및 협업 플랫폼…». Organization alternateName 플랜큐·PlanQ 업무관리, legalName·전화·주소·sameAs 앱스토어 2개. lab·entry 를 잇는 구조화 데이터 없음.
- D4. `planq circular workplace partner` = 네덜란드 순환 가구 회사 Planq(planqwebsite.squarespace.com). 그 말은 우리 페이지 어디에도 없다. 다른 동명: 크몽 «PlanQ» 기획·디자인 구독(운영 워프로) · BetaList 노션 틀 · 암호화폐.
- D5. 미국 웹 검색 도구로 «플랜큐 PlanQ 업무관리…»·lab·entry 이름 검색 — planq.kr·lab·entry 모두 0건(구글 색인과 같은 뜻 아님).
- D6. 이미 정한 전략(`docs/marketing/CUSTOMER_ACQUISITION_2026-12-27.md`, Fable design · Irene 승인): 1차 고객 «고객 일을 받는 2~10명 대행사·스튜디오 대표» · 이길 검색어 «고객사와 같이 쓰는 협업툴·대행사 업무툴…» · **«그룹웨어 추천·무료 그룹웨어·전자결재» 는 버림(없는 기능) · 우리를 그룹웨어라 부르지 않음** · 비교 페이지 3장이 4주 뒤 유입 30/노출 500 미달이면 더 안 만든다 · 랜딩/요금 다시 꾸미기 금지. 이번 요청(그룹웨어 노출 부족, 업무설계·업무운영 기업용 통합 솔루션으로 인식)과 일부 부딪힌다.
- D7. `/service/`(업무체계 설계 및 시스템 구축)·`/service/diagnosis/`(5분 자가진단)·`/enterprise/`(구축형)가 이미 있다.

## E. 측정 (GA4·자체 집계)
- E1. GTM GTM-5WQHW96L 게시 버전 2, GA4 G-ZBCPFNJ8DG — 랜딩+가입 화면만, 한국 방문자 기본 켜짐·그 밖은 허용 뒤. Meta 픽셀 ID 는 000000000000000(빈 값). `services/marketingTags.ts` 의 목록에 `/service/check`·`/compare`(목록)·`/directory` 없음.
- E2. lab·entry 에는 GA4·GTM 이 **없다**(lab 33쪽·entry 91쪽 HTML 에 0건. 자바스크립트로 나중에 싣는지는 안 봄).
- E3. lab 바닥 카드 링크 `https://planq.kr/?utm_source=lab&utm_medium=referral&utm_campaign=footer_card`(33쪽 전부 같은 홈). entry 는 `https://planq.kr/` 표식 없음(91쪽).
- E4. 자체 방문 집계는 lab·entry 에서 온 방문을 버린다: `services/adChannel.js sourceOf` 가 `*.planq.kr` 을 'internal' 로 보고, 관리자 «들어온 방문» 은 internal 을 뺀다. 방문 집계는 광고(paid_*)가 아니면 utm_source 도 안 본다(`classify`→`sourceOf(b.r)`). 가입 출처(`signupSourceOf`)는 utm_source 가 있으면 `utm:lab` 으로 남지만 entry(utm 없음)는 'direct' 가 된다.
- E5. 자체 집계가 **영어 페이지와 도움말 글을 한 번도 세지 않았다**: `routes/landing_visits.js` `ARTICLE_RE` 가 옛 `/wiki/a/` 만 알고, `/en/…` 을 벗기는 곳이 없다. 운영 DB: `/en/%` 0행 · `/guide/a/%` 0행(9-22~지금). 같은 기간 접속 기록에는 구글에서 `/en/` 10회, `/guide/a/…` 로 온 방문이 있다.
- E6. 11-28~12-28 자체 집계 들어온 방문: direct 217 · google 9 · naver 5 · facebook 6 · chatgpt.com 3. 가입 출처: direct 10 · google 2.
- E7. 구글 문서: 하위 도메인도 도메인 연결 설정을 권함(self-referral 이 생길 수 있어서). 같은 도메인·하위 도메인은 추천 유입으로 세지 않음(그래서 utm 없이는 lab·entry 구분이 안 됨).
- E8. 개인정보처리방침 제8조가 쿠키·분석 도구를 다룬다 — 다른 사이트에 GA4 를 넣으려면 그 사이트 처리방침도 필요. entry 처리방침은 기율법률사무소(KIYUL LAW)가 처리자.

## F. lab.planq.kr (워드프레스 7.2 · Elementor · Rank Math)
- 사이트맵 33개(글 25·페이지 8) 전부 200, 대표 주소 일치, noindex 0, robots 정상, 없는 주소 404 정상. 구글·네이버 소유확인 meta 있음. llms.txt 없음. 화면 언어 갈림 없음(한국어 고정).
- 글이 8-12 부터(대부분 11-20 이후 수정). 글쓴이가 구조화 데이터에 로그인 이름으로 나간다 — **글은 «irene», 홈은 «aurora», `/planq/` 등 일부 페이지는 이름 없는 Person**(이름·이력·sameAs 없음 · 글쓴이 페이지 `/author/irene/`·`/author/aurora/` 는 noindex) [Fable 재확인으로 고침 — 처음엔 «aurora» 하나로 적었다] — 화면에는 Irene Kim 소개 페이지가 따로 있다. 홈은 Article 로도 표시됨.
- 내부 링크: 글 대부분이 다른 쪽에서 1~2개만 링크받는다. `/subscribe/`·`/manage-subscription/` 색인 허용(설명·H1 없음, 둘은 얇다). 한국어 긴 슬러그 글 1개는 설명 없음.
- 제목이 주장형 문장(«진행 문의가 대표에게 몰리는 것은 기록에 답이 없어서다») — 찾는 말(업무 인수인계·업무 매뉴얼·승인 절차 등)이 제목 앞에 드물다. RN 번호가 제목 맨 앞.
- PlanQ 로 가는 길은 바닥 카드(홈 하나)와 `/planq/`. 글 내용에 맞는 PlanQ 기능 페이지로 가는 링크 0. `/planq/` 는 «제품 소개 사이트가 아닙니다 · 저는 PlanQ 를 만드는 사람입니다» 라고 밝힌다(독립 정체성·이해관계 공개 — 유지).
- 메뉴 분류: Research(운영체계 설계·Workflow·SOP·AI·Automation·Decision)·Case Studies(Legal·Startup).

## G. entry.planq.kr (워드프레스 · 자체 테마)
- 사이트맵 91개 전부 200, 대표 주소 일치, 제목·설명·H1 모두 있음, hreflang 은 **페이지마다 다르다 — 대부분 en·ko 두 언어, 지원사업 글 8편과 언어별 첫 화면만 5개 언어(en·ko·zh·vi·ru)** [Fable 재확인으로 고침]. zh·vi·ru 첫 화면의 영어 짝은 홈이 아니라 `/info/`. 83쪽 상호 일치 오류 0 · x-default 있음(글 5편·분류 3개는 영어만이라 없음 · 전자책 2쪽은 `?lang=ko` 주소를 가리켜 사이트맵과 다름). 구글/네이버/빙 소유확인 meta 없음(DNS 확인일 수는 있음). llms.txt 없음. 없는 주소 404 정상.
- 글 거의 전부가 **12-26 발행·수정**, 페이지는 12-07. 측정 기간(11-28~12-25)에 글이 거의 없었다 — 노출 0 의 가장 직접적인 사실.
- 글이 아니라 결과 위주 검색어에 맞는 제목(비용·지점/법인·은행 계좌·비자·지원사업). Sources·확인일 있음.
- 법률 = 기율법률사무소(변호사 광고 표시), 사업 지원·구독·전자책 = 아이린앤컴퍼니/GIT Consulting. 법률 내용·표시는 건드리면 안 된다.
- PlanQ 연결: `/with-planq/` 는 행사 안내 자리(«행사가 여기 올라옵니다») + «Visit PlanQ» 뿐, 제품 설명 없음. 바닥 링크는 한국어 홈 `https://planq.kr/`(영어 방문자도) · utm 없음. 설립 뒤 운영 단계 글 → PlanQ 기능 링크 0.
- 여정: 설립 7단계 글이 «외국인투자기업 등록» 에서 끝난다. 설립 뒤(첫 계약·고객·청구·직원 근태/급여) 글은 사실상 0편(`contracts-hiring` 분류에 «유통사 확인하는 법» 1편뿐).

## H. 두 사이트 노출 0 에 대해 이 서버에서 못 본 것
Search Console 의 lab·entry 색인 수·사이트맵 상태, 속성 종류(도메인 속성이면 하위 도메인 포함). lab 은 8월부터 글이 있는데 0 — 색인 자체가 됐는지부터 봐야 한다.
원자료: 방 tmp(지워짐) · 재측정 방법은 이 문서의 각 항목 문장.

### H-1. Search Console 값 (2026-12-30 00:3x KST · Irene 크롬으로 Claude 가 읽음 · 방 293e6958 이 기록)
**고치기 전 기준선이다** — 이때 운영은 12-28 06:54Z 빌드라 1단계(d5e23a3af, 12-28 18:00Z)가 아직 안 나갔다.
| 속성 `sc-domain:planq.kr` (하위 도메인 포함) | 값 |
|---|---|
| 색인 | 441 |
| 미색인 | 1,024 = 대표 주소가 따로 있는 대체 페이지 585 · 크롤링됨-미색인 159 · 발견됨-미색인 150 · noindex 70 · 이동 36 · soft 404 13 · 404 8 · 4xx·403·401 각 1 (합이 맞음 → 빠진 까닭 없음) |
| 최근 28일 | 클릭 21 · 노출 1,960 · CTR 1.1% · 평균 순위 16.3 |
| 상위 검색어(클릭/노출) | planq 6/238 · plan q 1/53 · 기획 0/286 · planq circular workplace partner 0/175 · 백서 0/64 · 기획 뜻 0/53 · 백서 뜻 0/49 · planq zaloguj·logowanie(폴란드의 다른 PlanQ) |
| 속성 `entry.planq.kr` | 색인 4 · 미색인 43 (글이 12-26~27 발행이라 아직 이름) |

읽은 것:
- **확인** — «중복, Google 이 다른 표준을 선택» 이 까닭 목록에 **없다(0건)**. 01 문서 원인 2(한·영이 같은 글로 겹쳐 한쪽이 빠진다)는 이 화면으로는 뒷받침되지 않는다. 원인 1(구글봇이 한국어 주소를 영어로 봄)은 재현으로 확인된 것이라 그대로다.
- 대체 페이지 585 — 처음에는 원인 8(없는 주소가 200 + 홈)로 추정했으나 **예시 주소가 다르다. 추정 철회**(아래 표 2).
- **확인** — 노출 위 검색어에 «업무관리·협업툴·프로젝트 관리» 가 없다. 일반어(기획·백서)와 동명 회사 검색이 크다 — 원인 4·7 그대로.
- 색인 441 은 main·lab·entry 가 섞인 값이라 사이트맵 536 개와 바로 견주지 않는다.

**둘째 확인 (12-30 11:30 KST · 운영은 여전히 12-28 06:54Z 빌드 = 고치기 전)**
| # | 본 것 | 값 | 뜻 |
|---|---|---|---|
| 1 | URL 검사 `https://planq.kr/pricing/` | 색인됨 · 저장된 HTML `<html lang="en">` · `noscript` 안은 한국어 | **구글은 영어 화면을 저장했다 — 원인 1 확정** |
| 2 | 대체 페이지 585 예시 | `entry…/ko/ask/?service=…` · `/register?plan=pro` · `/contact/?type=onboarding` · `?type=quote` · `/login?redirect=…` · `main.planq.kr/…?nocache=…&jet_blog_ajax=1` 다수 | 물음표 붙은 주소와 옛 main 주소. 대표 주소를 제대로 따른 **정상 처리** — 고칠 것 없음. 사이트맵에 있는 주소는 예시에 없음 |
| 3 | 28일 · `https://planq.kr/` 포함 · 대한민국 | 클릭 3 · 노출 190 · CTR 1.6% · 순위 24.9 | 02 문서 6절 «한국 노출 +50%» 의 기준 → **판정선 285** |
| 4 | 28일 · `lab.planq.kr` 포함 | 클릭 0 · 노출 0 | — |
| 5 | URL 검사 `https://lab.planq.kr/` | «크롤링됨 - 현재 색인 생성되지 않음» · 사이트맵 «Temporary processing error» · 색인 요청 넣음 | 노출 0 의 까닭은 제목이 아니라 **색인이 안 된 것** → 03 지시서 2)·3) 갈래 |

1번을 «내용은 한국어» 로 읽으면 안 되는 까닭 — 서버가 처음 주는 것은 `lang="ko"` 이고, `en` 은 화면이 뜬 뒤 앱(`i18n.ts:150`)만 넣는다. `noscript` 는 화면에 안 그려지고 언어가 바뀌어도 그대로 남는다. 같은 날 운영을 직접 그려 봤다: 영어 브라우저 = `lang="en"` · H1 «Start free, scale as needed» · 보이는 한글 28자·영문 5,106자 · `noscript` 는 한국어(구글 저장본과 같은 모양) / 한국어 브라우저 = `lang="ko"` · 한글 1,987자. **그래서 판정선을 낮추지 않는다.**
5번 사이트맵 — 이 서버에서는 정상(12-30): `robots.txt`·`sitemap_index.xml`·`post-sitemap.xml`·`page-sitemap.xml` 모두 200, 형식 정상, 홈은 색인 허용. 우리 쪽 결함은 못 찾았다. 구글 쪽 일시 오류일 수 있으나 확정 못 함 — 며칠 뒤 다시 본다.
- **확인 (12-30 다시 잼 · 방 ef41cbe0)** — 운영 배포본은 8d3fa8c2b(12-29 08:11Z)로 바뀌었지만 1단계(d5e23a3af)는 들어 있지 않다. 구글봇 재현 10곳이 아직 전부 영어라 위 값은 «고치기 전» 기준선으로 쓸 수 있다. 저장된 본문은 영어로 확인됐다(위 H절 `/pricing/` · 7dc22b0d3) — 02 문서 6절 판정선은 **그대로 둔다**.
- **확인 (12-31 20:39Z · 방 ef41cbe0)** — 1단계(d5e23a3af)가 운영에 나갔다(배포본 38c16a374 · 12-31 18:49Z). 운영 구글봇 재현 10곳 모두 한국어, 실패 0. **비교 글 4주 판정 시계는 여기서 시작**한다(1차 확인 2027-01-07 · 판정 2027-01-28).

## I. Fable 재확인 (2026-12-28 · 직접 다시 잰 것)
- I1. **A3 을 직접 다시 그려 봤다(운영, 구글봇 이름 + 영어 브라우저)** — `/` 한글 28자·영문 6,470자, 제목 «PlanQ — Client work, in one place | …», H1 «Client work, in one place.» · `/compare/client-work-tools-for-agencies/`·`/features/` 도 영어. 대표 주소는 한국어 주소 그대로, 받은 번역 파일은 `en` 뿐. 그려진 화면에서 한국어 비교 주소 링크 0 · 영어 비교 주소 링크 7(홈). 한국어 브라우저 대조는 이번엔 못 했다(시험 브라우저가 영어로만 떴다) — 한국어 대조는 A3 의 작업 모델 값을 쓴다.
- I2. **(새 사실) 머리줄·바닥글 링크에는 언어 구분이 없다** — `LandingLayout.tsx` 의 메뉴·바닥글 링크는 `/features` 처럼 한국어 주소만 쓴다. 영어 주소(`/en/…`)에서 메뉴를 누르면 한국어 주소로 나간다(지금은 저장된 언어 때문에 화면은 영어로 남는다). `/en` 을 붙이는 곳은 인사이트·도움말·비교·회사 찾기·광고 랜딩 화면 안의 링크뿐.
- I3. **(새 사실) 사이트 안에서 말이 엇갈린다** — 비교 글 3장과 llms.txt 는 «PlanQ 는 그룹웨어가 아닙니다» 라고 쓰는데, `/service/` 는 «PlanQ 그룹웨어» 라고 쓴다(`landing.json` servicePage.layers.platform.tags·process.s3.desc 등 4곳).
- I4. 상태 코드 다시 잼 — `/compare/`·`/en/compare/`·`/guide/a/` 403 · 없는 주소 200 + 홈(26,046바이트 동일) · `www` → `http://planq.kr` → `https` 두 번 · `/pricing` → `/pricing/` 301 · `main.planq.kr/abc` → 홈 301 · 광고 랜딩 응답 머리 `x-robots-tag: noindex, follow` — 모두 사실 문서와 같다.
- I5. 사이트맵 534개 · lastmod 없는 것 46개 · 인사이트 136개 중 업데이트·영상이 아닌 글 14개(그중 검색 의도형 8개: 업종 4 + 고객 요청 흩어짐·도구 합치기·수익성·회의록) — C11 의 «약 10» 과 맞는다.
- I6. E7 확인 — 구글 도움말 원문: 같은 도메인·하위 도메인에서 온 방문은 추천 유입으로 세지 않는다(answer/10327750). 하위 도메인끼리 쿠키 도메인이 다를 때만 자기 추천이 생긴다(answer/10071811). 사실 문서 그대로.
- I7. lab·entry 실측 다시 — lab 33개·entry 91개 주소, lab 바닥 카드 주소·entry `https://planq.kr/`(표식 없음)·GA 0건·entry 소유확인 meta 없음·lab `/llms.txt` 404 — 사실 문서와 같다. lab `/planq/`·`/contact/`·`/irene-kim/` 에는 표식 없는 `https://planq.kr` 링크가 하나씩 더 있다.
- I8. 영어 주소 22개(`/en/`, `/en/features/`, `/en/pricing/`, `/en/start/`, `/en/service/`, `/en/service/diagnosis/`, `/en/insights/<업종·주제 글>/` 등) 모두 200 · 영어 제목 — entry 지시서가 쓰는 주소는 지금 다 있다.
