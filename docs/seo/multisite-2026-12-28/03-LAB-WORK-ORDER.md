# 작업 지시서 — lab.planq.kr (IRENE Lab)

작성 2026-12-28 · 이 문서 하나만 보고 일할 수 있게 썼다. PlanQ 저장소·서버는 볼 필요가 없고 손대지 않는다.
대상: lab.planq.kr 워드프레스(Elementor · Rank Math) 관리자 권한이 있는 작업자.

## 1. 배경
- 사이트 셋은 **각자 독립**이다. planq.kr = 제품(PlanQ 업무관리 솔루션) · lab.planq.kr = 업무 철학·연구(IRENE Lab) · entry.planq.kr = 외국인 한국 창업. 합치거나 닫지 않는다.
- lab 은 «제품 소개 사이트가 아니다 — PlanQ 를 만드는 사람의 연구소» 라는 지금의 정체성을 **그대로 지킨다.** 이 작업의 목적은 ① lab 자체가 검색에서 찾아지고 전문성이 드러나게 ② 글을 읽고 «그럼 이걸 실제로 어떻게 돌리나» 가 궁금한 사람에게 맞는 PlanQ 페이지를 하나 건네는 것 — 이 둘뿐이다.
- 구글 Search Console 에서 11-28~12-25 lab 노출이 0 이었다. 글은 8월부터 있는데 0 인 까닭은 아직 모른다. **그래서 1번 일이 «확인» 이다.**

## 2. 지금 상태 (2026-12-28 밖에서 잰 것)
| 항목 | 값 |
|---|---|
| 주소 수 | 사이트맵 33개(글 25 · 페이지 8) 전부 정상 응답, 대표 주소 일치, 검색 제외 표시 없음, robots 정상, 없는 주소는 404 |
| 소유확인 | 구글·네이버 meta 있음. `/llms.txt` 없음(404) |
| 분석 도구 | 없음(GA4·GTM 0) |
| 글쓴이 표시 | 검색엔진용 데이터(구조화 데이터)에 글쓴이가 **로그인 이름**으로 나간다 — 글은 «irene», 홈은 «aurora», `/planq/` 등은 이름 없음. 화면에는 `/irene-kim/` 소개 페이지가 따로 있다. 홈이 «글(Article)» 로도 표시된다 |
| 글 사이 연결 | 글 대부분이 다른 글에서 1~2번만 링크받는다 |
| 제목 | 주장형 문장(«진행 문의가 대표에게 몰리는 것은 기록에 답이 없어서다»). 사람들이 검색창에 치는 말(업무 인수인계·업무 매뉴얼·승인 절차·회의 줄이기 등)이 제목 앞에 드물다. RN 번호가 제목 맨 앞 |
| 얇은 페이지 | `/subscribe/`·`/manage-subscription/` 색인 허용 · 설명·H1 없음. 한글 긴 주소 글 1편(«일 잘하는 변호사님…») 설명 없음 |
| PlanQ 로 가는 길 | ① 모든 페이지 바닥 카드 → `https://planq.kr/?utm_source=lab&utm_medium=referral&utm_campaign=footer_card`(33쪽 모두 같은 홈) ② `/planq/`·`/contact/`·`/irene-kim/` 의 표식 없는 `https://planq.kr` ③ 글 내용에 맞는 PlanQ 페이지 링크 0 |

## 3. 할 일 (이 순서로)

### 1) 먼저 확인 — 색인이 됐는가 (고치기 전에)
Search Console(lab 속성 또는 planq.kr 도메인 속성에서 lab 으로 거르기)에서:
- «페이지» — 색인된 수 / «발견됨 — 색인 안 됨»·«크롤링됨 — 색인 안 됨» 수와 예시
- «Sitemaps» — `https://lab.planq.kr/sitemap_index.xml` 제출·읽힘 상태
- 구글에서 `site:lab.planq.kr` 결과 수, 네이버 서치어드바이저 수집 현황
결과를 적어 둔다. 갈래:
> **12-30 결과: 첫 갈래다.** 홈이 «크롤링됨 - 색인 안 됨», 28일 노출 0, 사이트맵은 구글에서 «Temporary processing error»(이 서버에서 열면 정상). 홈 색인 요청은 넣었다. 2)·3)을 먼저 하고 제목은 나중.

- **색인 0~몇 개** → 2)·3)이 급하다(사이트맵 다시 제출 · 주요 글 5개 색인 요청 · 내부 연결). 제목은 나중.
- **색인은 됐는데 노출 0** → 5) 제목이 급하다.
- **lab 속성이 없다** → 속성부터 만들고(구글 meta 는 이미 있음) 2주 뒤 다시 본다.

### 2) 글쓴이·사이트 정체 (전문성 표시)
- 워드프레스 사용자 «irene»·«aurora» 의 **표시 이름을 «Irene Kim»** 으로(로그인 이름 노출 중지). 한 사람이라면 글쓴이를 하나로.
- Rank Math 의 글쓴이(Person) 데이터: 이름 Irene Kim · 주소 `https://lab.planq.kr/irene-kim/` · 하는 일 한 줄 · 실제로 있는 외부 프로필만 `sameAs`. PlanQ 와의 관계는 «PlanQ(https://planq.kr) 를 만드는 사람» 한 줄로(지금 `/planq/` 가 밝히는 그대로).
- 홈의 데이터 종류를 «글» 이 아니라 사이트·페이지로.
- `/manage-subscription/` 은 검색 제외(noindex). `/subscribe/` 는 H1·설명을 넣거나 검색 제외.
- 설명이 빈 글 1편에 설명을 쓴다.

### 3) 글 사이 연결 (독자가 다음 글을 찾게)
- 주제 묶음 5개를 정하고 묶음마다 모음 페이지(지금의 분류 페이지나 `/framework/`)를 둔다: **운영체계 설계 · 업무 흐름과 기준 문서 · 의사결정과 권한 · AI·자동화 · 측정과 보고**.
- 글마다 본문 안에서 같은 묶음의 글 2~3개를 **문장 속 링크**로 잇고, 모음 페이지로 돌아가는 링크 1개.
- 기준: 어떤 글이든 다른 글 3곳 이상에서 링크받는다.

### 4) PlanQ 로 이어 주기 (글 내용에 맞을 때만)
> **2026-12-29 바뀜(D138 → D142)** — 글 끝에는 «무료 시작 상담 30분» 단추 + 관련 PlanQ 페이지 1개를 단다. 넣는 법·글별 짝은 `../naver-2026-12-28/04-NAVER-BLOG-PLAN.md` 6절. 아래의 «글 하나에 하나» 보다 그 문서가 우선이다.
- 지금의 바닥 카드는 그대로 둔다(«IRENE Lab 이 만드는 업무 시스템»).
- **글이 다루는 문제를 PlanQ 가 실제로 푸는 경우에만**, 글 끝(바닥 카드 위)에 한 줄을 더한다: «이 글의 문제를 제품에서는 이렇게 다룹니다 → (링크)». **글 하나에 하나**, 본문 중간에 끼워 넣지 않는다. 맞는 기능이 없으면 달지 않는다.
- 아래 표는 제안이다 — 글을 읽고 안 맞으면 달지 않는다. 주소는 **2026-12-28 지금 있는 것만** 적었다.

| lab 글(주소 이름) | 이어 줄 PlanQ 페이지 | 까닭 |
|---|---|---|
| `what-is-operating-system` · `ax-is-operating-system-design` · `framework` · `no-saving-rate-report` | `https://planq.kr/service/diagnosis/` | 업무체계 5분 자가진단 |
| `flow-before-tools` · `automation-order` · `three-decisions-before-ai` · `rn-2026-003` | `https://planq.kr/service/` | 업무체계 설계 → 그 위에 자동화 |
| `customer-status-inquiry` | `https://planq.kr/insights/scattered-client-requests/` | 고객 요청·진행 상황을 한 곳에 |
| `forwarding-requests-does-not-transfer-responsibility` · `rn-2026-004` | `https://planq.kr/features/#q-task` | 요청이 담당자·마감 있는 업무가 됨 · 컨펌 |
| `work-order-change-record` | `https://planq.kr/features/#q-talk` | 대화에서 나온 합의가 기록으로 남음 |
| `client-document-handover` | `https://planq.kr/features/#q-file` | 자료 관리 |
| `customer-record-ownership` | `https://planq.kr/features/#more` | 고객 관리 |
| `rn-2026-001` | `https://planq.kr/insights/meeting-notes-to-tasks/` | 회의 → 후속 업무 |
| `duplicate-entry-reporting` | `https://planq.kr/insights/too-many-tools/` | 도구가 흩어져 생기는 중복 |
| `lead-time-before-after` · `rework-rate-beyond-task-counts` | `https://planq.kr/insights/project-profitability/` | 숫자로 재는 법(글 내용과 맞을 때만) |
| `rn-2026-002` · `onboarding-goes-beyond-the-first-answer` · `substitute-duties-depend-on-three-conditions` · `three-essentials-for-resolution-records` | `https://planq.kr/features/#more` | 다시 꺼내 쓰는 정보·체크리스트(맞을 때만) |
| `expense-approval-scope` · `exception-records-require-judgment-not-approval` · `required-fields-basis` | **달지 않는다** | PlanQ 에 결재선 있는 전자결재가 없다 — 없는 기능으로 이어 주지 않는다 |
| 한글 주소 글(변호사 관찰기) | `https://planq.kr/insights/consulting-workflow/`(맞을 때만) | 전문 서비스 업무 |

**아직 없는 주소(planq.kr 반영 뒤에 쓸 것 — 연락이 오기 전에는 쓰지 않는다)**: 비교 모음 `https://planq.kr/compare/` · 기능별 페이지 `https://planq.kr/features/<기능>/`.

### 링크 표식(utm) — 꼭 이 모양으로
```
<PlanQ 주소>?utm_source=lab&utm_medium=referral&utm_campaign=<자리>&utm_content=<이 글의 주소 이름>
```
| 칸 | 값 |
|---|---|
| `utm_source` | `lab` (고정) |
| `utm_medium` | `referral` (고정 — `paid_` 로 시작하는 값은 광고용이라 절대 쓰지 않는다) |
| `utm_campaign` | 자리 이름: `footer_card`(바닥 카드 — 지금 그대로) · `article_cta`(글 끝 한 줄) · `inline`(본문 문장 속) · `planq_page`(`/planq/`·`/contact/`·`/irene-kim/` 의 링크) |
| `utm_content` | 그 글의 주소 이름(예 `customer-status-inquiry`). 영문 소문자·숫자·`-`·`_` 만, 60자 이내, `__`(밑줄 두 개) 금지. 한글 주소 글은 `lawyer-observation` 처럼 영문 별칭. 바닥 카드는 비워 둔다 |
- `#` 자리가 있는 주소는 표식을 `#` 앞에: `https://planq.kr/features/?utm_source=lab&utm_medium=referral&utm_campaign=article_cta&utm_content=client-document-handover#q-file`
- 주소 끝 `/` 를 지킨다(`/service/diagnosis/`). 없으면 한 번 더 돌아간다.
- 예: `https://planq.kr/service/diagnosis/?utm_source=lab&utm_medium=referral&utm_campaign=article_cta&utm_content=what-is-operating-system`
- `/planq/`·`/contact/`·`/irene-kim/` 의 표식 없는 `https://planq.kr` 도 `https://planq.kr/?utm_source=lab&utm_medium=referral&utm_campaign=planq_page` 로.
- 보통 링크로 단다(nofollow·sponsored 붙이지 않음 — 같은 운영자의 사이트이고 광고가 아니다).
- 참고: planq.kr 쪽 집계가 lab 방문을 따로 세는 것은 planq.kr 수정이 운영에 나간 뒤부터다. 링크는 지금 달아도 된다.

### 5) 제목 — 찾는 말을 앞에 (1)의 결과를 본 뒤, 나눠서)
- **화면의 큰 제목(H1)과 주소는 바꾸지 않는다.** Rank Math 의 «SEO 제목» 만 바꾼다: `찾는 말 — 지금 제목 | IRENE Lab`.
- 한꺼번에 바꾸지 않는다. **먼저 5편**만 바꾸고 2~3주 뒤 Search Console 에서 그 5편의 노출을 나머지와 견준 뒤 이어 간다.
- 예시(검색량은 확인하지 못했다 — 네이버 검색광고 키워드 도구로 확인하고 고를 것):

| 글 | SEO 제목 안 |
|---|---|
| `client-document-handover` | 업무 인수인계 — 파일이 아니라 자료의 상태를 넘기는 일 \| IRENE Lab |
| `rn-2026-001` | 회의가 길어지는 이유 — 의제가 아니라 권한이다 (RN-2026-001) \| IRENE Lab |
| `rn-2026-002` | 업무 체크리스트 만드는 법 — 기억이 아니라 설계다 (RN-2026-002) \| IRENE Lab |
| `onboarding-goes-beyond-the-first-answer` | 신입 교육·온보딩 — 답변 한 번으로 끝나지 않는다 \| IRENE Lab |
| `automation-order` | 업무 자동화 순서 — 없앨 일, 줄일 일, 그다음에 맡길 일 \| IRENE Lab |

### 6) planq.kr 과 겹치지 않기 (검색 의도 나누기)
| | lab 이 쓰는 것 | lab 이 쓰지 않는 것 |
|---|---|---|
| 각도 | 왜 그런가 · 어떻게 설계하나 — 원칙·관찰·사례·기준 | 무엇으로 하나 — 제품 기능·요금·사용법·«○○ 툴 추천/비교» |
| 예 | «진행 문의가 대표에게 몰리는 까닭» | «고객 요청 관리 툴 비교» |
- planq.kr 인사이트에 이미 있는 주제(같은 제목·같은 찾는 말로 쓰지 않는다): 에이전시·디자인 스튜디오 업무관리 / 외주 개발사 프로젝트 관리 / 컨설팅 업무관리 / 영상 제작사 업무관리 / 고객 요청이 흩어질 때 / 도구를 하나로 합칠지 정하는 기준 / 프로젝트 수익성 계산 / 회의록 자동 정리.
- 주제가 가까우면 lab 은 원칙, planq.kr 은 실행 방법으로 각도를 나누고 **서로 링크**한다. 한쪽 글을 다른 쪽에 복사하지 않는다(요약 한 문단 + 링크).

### 7) (선택) `/llms.txt`
AI 검색용 안내 파일. 넣는다면: 사이트 한 줄 소개 · 글쓴이 · 묶음별 대표 글 주소. 꾸미지 않는다.

## 4. 건드리지 말 것
- 글의 주소(슬러그) · 화면 큰 제목(H1) · 글의 주장과 본문 논지
- `/planq/` 의 «제품 소개 사이트가 아닙니다 · 저는 PlanQ 를 만드는 사람입니다» 문장(이해관계 공개 — 지킨다)
- 구글·네이버 소유확인 meta · 사이트맵 주소 · robots
- 분석 도구(GA4 등) 설치 — 아직 정하지 않았다. 넣지 않는다
- PlanQ 광고처럼 보이는 것: 글 본문 중간 배너 · 한 글에 PlanQ 링크 2개 이상 · 없는 기능 언급(전자결재·회사 메일 발급·ERP) · «그룹웨어» 라고 부르기 · 최상급 표현
- planq.kr·entry.planq.kr 쪽 어떤 것도

## 5. 검수 기준
1. 1)의 확인 결과(색인 수·사이트맵 상태·`site:` 결과)가 적혀 있다.
2. 글 3편을 열어 구조화 데이터의 글쓴이 이름이 «Irene Kim», 주소가 `/irene-kim/` 이다. «irene»·«aurora» 0.
3. 모든 글이 다른 글 3곳 이상에서 링크받는다(전수 크롤로 셈).
4. lab 안의 `planq.kr` 링크 전수: 모두 `utm_source=lab`·`utm_medium=referral`·`utm_campaign` 있음 · 눌렀을 때 404·홈으로 튕김 0 · 글 하나에 글 끝 링크 최대 1.
5. 전자결재·지출 승인 계열 글 3편에는 PlanQ 글 끝 링크가 없다.
6. `/manage-subscription/` 검색 제외 · 설명 빈 글 0.
7. 제목은 5편만 바뀌었고 바꾼 날짜가 적혀 있다.

## 6. 이 문서로 부족하면 물을 것
- Search Console 에 lab 이 어떻게 등록돼 있는지(따로 속성인지, planq.kr 도메인 속성 안인지) · 접근 권한
- «irene» 과 «aurora» 가 같은 사람인지, 글쓴이를 하나로 합쳐도 되는지
- `sameAs` 에 넣을 외부 프로필(LinkedIn 등) 주소
- 글 끝 한 줄의 문구(한 가지로 통일할지)
- planq.kr 쪽에서 lab 글을 링크하려 한다(«이 방법의 바탕이 된 글») — 가장 기초가 되는 글 2편을 골라 알려 줄 것(후보: `what-is-operating-system` · `flow-before-tools`)
