# PlanQ SEO·AEO·GEO 전체 점검 — 2026-12-21 (한국·해외)

[Opus] 실측 · Irene «SEO AEO GEO 검증하고 이전에 작업했던 거 다 제대로 된건지 확인해. 한국/해외 모두.»
대상: 운영 https://planq.kr (배포 a39c064dd) — 사이트맵 440개 + 추가 7개, 크롤러 15종. 측정 스크립트는 일회용(방 tmp).

## 1. 이전 작업이 운영에 제대로 들어갔나

| 이전 작업 | 커밋 | 운영 | 실측 |
|---|---|---|---|
| 본문 미리 싣기(프리렌더) | 09-22 | ✅ | 447쪽 모두 `#seo-prerender` 있음 · 200자 미만은 noindex 회사 찾기뿐 |
| 정체 그래프(운영사·앱스토어)·정의 한 문장·hreflang·IndexNow | a39a5b963 (10-04) | ✅ | Organization 443쪽 · legalName·연락처·sameAs(앱스토어 2) · IndexNow 배포마다 200(최근 414개) |
| 영어 페이지 /en/ | 10-04·12-08 | ✅ | /en/ 쪽 lang=en · 제목·설명 한국어 0 · hreflang 짝 오류 0 |
| 영어 요금 Offer(USD)·운영사 설명 영어·₩→$ | 9ccf006c5 | ✅ | /en/pricing/ Offer 4개 USD |
| noscript 한국어 홈 요약 | 985f0fae5 | ✅ | /en/ noscript 한국어 0(업데이트 글 1건은 본문 문제 — 아래 B4) |
| 영어 첫 화면·비교 페이지·x-default→영어 | 1cc97c4b0 | ✅ | 비교 4쌍 ko/en 200 · x-default=영어 |
| SNS 미리보기 영어 | 00419de7d | ✅ | /en/ og:image 영어(회사 찾기 1곳만 예외 — 아래 B3) |
| 광고 랜딩 noindex(nginx) | 1c8a6f346 | ⏳ 배포 전 | 개발 nginx 적용 확인 · 운영은 카드 todomxwd2uh5 |
| .gz 사본 일치 | 09-22 | ✅ | 447쪽 압축본·원본 같음 |

크롤러(Googlebot·bingbot·네이버 Yeti·Daum·OAI-SearchBot·GPTBot·ChatGPT-User·ClaudeBot·Claude-SearchBot·PerplexityBot·Google-Extended·Applebot·메타·페이스북·카카오) 15종 모두 / · /en/ · /pricing/ · 영어 글 200 + 본문 받음.
robots.txt: 검색·AI 검색 허용, 학습 크롤러는 공유 문서만 막음(의도 그대로). llms.txt 요금·녹음 시간 = config/plans.js 와 일치.
canonical 불일치 0(아래 B1 제외) · title/description 중복 0(B1 제외) · JSON-LD 파싱 오류 0 · h1 한 개.

## 2. 찾은 문제와 처리

| # | 문제 | 처리 |
|---|---|---|
| B1 | /privacy·/terms 가 사이트맵에 있는데 페이지는 홈 HTML(canonical=/, 홈 제목) — 검색엔진에 엇갈린 신호 | **고침** — 사이트맵에서 뺌(주소는 Google 심사 등록 주소라 그대로) |
| B2 | 한국어 페이지 요금 구조화 데이터가 «무료 체험 0원» 한 줄 — 영어판만 Offer 4개 | **고침** — 한국어도 Free·Starter·Basic·Pro KRW(같은 config/plans.js) |
| B3 | 영어 회사 찾기 SNS 그림이 한국어 슬로건 그림 | **고침** — og-default-en.png |
| B4 | 영어 업데이트 글 5개 본문에 한국어 메뉴 이름(«공개 페이지»·[AI 작성] 등) | **원문 고침**(v1.70.2·14·18) + 자동 작성기가 다시 쓰게 검사 + 발행 스크립트 경고. 운영 글은 아래 3절 명령으로 |
| B5 | 영어 영상 글 10개의 VideoObject 이름·설명이 한국어 | **고침** — 영어 이름, 영상에 영어 제목 없으면 그 글의 영어 제목 |
| B6 | 홈 og:url 끝 «/» 없음(canonical 과 다름) | **고침** |
| B7 | https://www.planq.kr → http://planq.kr → https 두 번 이동(저장소 설정은 한 번에 https 로) | 운영 nginx 파일 읽기 권한 없음 — 확인 못 함. 운영 nginx 카드 때 같이 볼 것 |
| B8 | 없는 주소(/insights/없는글/)도 200 + 홈(소프트 404) | 그대로 — SPA 구조. canonical=/ 라 해는 작음 |
| B9 | 한국어 업데이트 글 130개 설명이 50자 미만, 영어 긴 제목 20개 | 그대로 — 오류 아님(검색 결과에서 잘릴 뿐) |

## 3. 가장 큰 문제 — 검색엔진에 우리가 안 보인다 (GEO, 10월과 같음)

미국 검색 «planq.kr» · «PlanQ client work in one place» · «PlanQ 플랜큐 업무관리 협업 플랫폼» → **planq.kr 0건**.
대신 암호화폐 Planq(PLQ) · 크몽 «PlanQ» 기획·디자인 구독(운영 «워프로» 표기) · 노션 템플릿 PlanQ(BetaList).
기술 쪽(크롤러 접근·본문·구조화·hreflang·IndexNow)은 다 됐다 — 남은 것은 **색인 등록과 외부 언급**이다.
- ~~Bing 웹마스터 등록~~ → **이미 돼 있음**(12-21 Irene 확인 — 10/4 사이트맵 제출 · 12/19 크롤 성공 · URL 426개 · lab.planq.kr 사이트맵 2개 포함 합계 676 · 클릭 기록 10월부터). 이 방 점검이 «안 됨» 으로 잘못 적었다(저장소에 msvalidate 흔적이 없어 추정 — 외부 화면은 확인 못 했다).
  → 위 «0건» 은 이 방 검색 도구(미국 엔진) 기준이다. Bing 색인과 같은 뜻이 아니다. 재측정: 2027-01-04 전후 Bing «site:planq.kr» 색인 수 · ChatGPT «planq.kr 이 뭐야» · «HoneyBook alternative for agencies» 결과를 이 파일 5절에.
- 크몽 «PlanQ» 글이 우리(워프로) 것이면 설명에 planq.kr 링크를 넣으면 «같은 PlanQ» 근거가 된다
- 외부 언급(Capterra·G2·AlternativeTo·LinkedIn·YouTube 채널)은 sameAs 에도 넣을 수 있다 — 지금 sameAs 는 앱스토어 2개뿐

## 4. 운영 반영
다음 배포 때 자동(생성은 운영에서 seoArtifacts). 영어 업데이트 글 3개(B4)는 이미 운영 DB 에 있는 글이라 배포 뒤 한 번:
배포 스크립트의 새 소식 발행과 같은 길 — 세 파일을 운영 /tmp 로 보내고 `cd /opt/planq/backend && node scripts/publish-release-note.js /tmp/v<버전>.json --publish`(파일의 date 를 써서 발행일은 그대로).
(1.52.0·1.52.5 의 한국어는 «1,000,000원»·«세금계산서» 같은 예시라 그대로.)
