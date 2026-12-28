# 세 사이트 유입·전환 구조 (2026-12-28 · [Fable] 설계)

짝 문서: `02-PLANQ-FIX-PLAN.md`(planq.kr 수정) · `03`·`04`(lab·entry 지시서). 표식 규칙은 `docs/marketing/AD_MEASUREMENT_DESIGN.md` §3 과 같은 틀이다.

## 1. 세 사이트의 자리와 동선
```
검색·SNS·AI 답변
   │
   ├─ lab.planq.kr   «왜·어떻게 설계하나»   한국어 · 대표·운영 책임자
   │      └─ 글 끝 한 줄(맞을 때만) ─────────►  planq.kr  /service/diagnosis/ · /service/ · 기능 자리 · 관련 글
   │
   ├─ entry.planq.kr «한국에 회사 세우고 운영하기» 영어(+한·중·베·러) · 외국 창업자
   │      └─ 설립 글 → 운영 글 → /with-planq/ ─►  planq.kr  /en/ · /en/features/ · /en/pricing/ · /en/start/
   │
   └─ planq.kr       «무엇으로 하나»        제품·비교·요금·사용법
          ├─ 가입(/register) · 문의(/contact) · 자가진단(/service/diagnosis/)   ← 전환은 여기서만 센다
          └─ /service/ → lab 글 1~2개 · /about/ → lab 소개     (읽을거리를 건네는 링크 — 전환 아님)
```
- 전환(가입·문의·진단)은 **planq.kr 에서만** 일어난다. lab·entry 는 자기 독자를 위한 사이트이고, PlanQ 로 넘어오는 것은 덤이다.
- 링크는 «그 글을 읽던 사람에게 다음에 쓸모 있는 한 곳» 일 때만 단다. 바닥글에 세 사이트를 서로 나열하는 링크는 만들지 않는다(lab 의 지금 바닥 카드는 lab 이 누구의 연구소인지 밝히는 것이라 유지).
- lab ↔ entry 는 잇지 않는다(독자·언어가 다르다).

## 2. 유입 목적 → 랜딩 대응표 (지금 있는 주소만)
| 어디서 | 읽던 것(목적) | 보내는 곳 | 그다음 |
|---|---|---|---|
| lab | 운영체계·업무설계 개념 | `https://planq.kr/service/diagnosis/` | 5분 자가진단 → 문의 |
| lab | 흐름·자동화·AI 순서 | `https://planq.kr/service/` | 진단 신청·견적 문의 |
| lab | 고객 요청·진행 문의 | `https://planq.kr/insights/scattered-client-requests/` | 기능 → 가입 |
| lab | 요청 책임·완료 기준 | `https://planq.kr/features/#q-task` | 가입 |
| lab | 지시·합의 기록 | `https://planq.kr/features/#q-talk` | 가입 |
| lab | 자료 인수인계 | `https://planq.kr/features/#q-file` | 가입 |
| lab | 회의 | `https://planq.kr/insights/meeting-notes-to-tasks/` | 가입 |
| lab | 도구 중복 | `https://planq.kr/insights/too-many-tools/` | 비교 글 → 가입 |
| lab | 바닥 카드(전 페이지) | `https://planq.kr/`(지금 그대로) | — |
| entry(영·중·베·러) | 바닥글·«Visit PlanQ» | `https://planq.kr/en/` | 기능 → 가입 |
| entry(영) | 계약·고객·업무·청구 쓰임새 | `https://planq.kr/en/features/#workspace` · `#more` · `#q-task` · `#q-bill` | 요금 → 가입 |
| entry(영) | 시작·요금 | `https://planq.kr/en/start/` · `https://planq.kr/en/pricing/` | 가입 |
| entry(한) | 위와 같은 것 | 같은 경로에서 `/en` 뺀 주소 | 가입 |
| planq.kr `/service/` | 설계 방법의 바탕 | lab 글 2편(lab 쪽이 골라 줌 — 후보 `what-is-operating-system`·`flow-before-tools`) | 읽고 돌아옴 |
| planq.kr `/about/` | 만든 사람 | `https://lab.planq.kr/irene-kim/` | — |
planq.kr 반영 뒤에 쓸 주소(지금은 없음): 비교 모음 `/compare/`·`/en/compare/` · 기능별 페이지 · 외국인 창업자용 안내 페이지. 생기면 `03`·`04` 작업자에게 알린다.
planq.kr → entry 링크는 지금 만들지 않는다 — PlanQ 영어 방문자 가운데 «한국에 회사를 세우려는 사람» 이 얼마나 되는지 근거가 없다. entry 유입이 잡히기 시작하면 `/en/about/` 한 곳에 넣을지 다시 본다.

## 3. 표식(utm) 규칙 — 광고 규칙과 같은 틀
| 칸 | lab | entry | 규칙 |
|---|---|---|---|
| `utm_source` | `lab` | `entry` | 사이트 이름 고정 |
| `utm_medium` | `referral` | `referral` | 자연 유입이다 — **`paid_` 로 시작하는 값 금지**(광고 판정에 걸린다) |
| `utm_campaign` | `footer_card` · `article_cta` · `inline` · `planq_page` | `footer` · `with_planq` · `ops_guide` · `inline` | 링크가 놓인 **자리** |
| `utm_content` | 글의 주소 이름 | 페이지의 주소 이름(영어가 아니면 `ko_`·`zh_` 등 앞에) | 어느 글에서 왔나. 바닥 링크는 비움 |
| `utm_term` | 비움 | 비움 | |
값 모양: 소문자·숫자·`-`·`_`, 60자 이내, `__` 금지(광고 규칙에서 `__` 는 «광고그룹__소재» 를 가르는 표시). 모양이 안 맞으면 그 칸만 `(invalid)` 로 남는다.
planq.kr → lab 으로 나가는 링크에는 `utm_source=planq&utm_medium=referral&utm_campaign=service_page`(lab 이 나중에 무엇으로 재든 구분되게).

### planq.kr 쪽 판정 고치기 (지금은 lab·entry 방문을 버린다)
바꿀 곳: `dev-backend/services/adChannel.js`(판정 한 곳) · `dev-backend/routes/landing_visits.js`. 이 절이 정의의 정본이다.

**유입 이름을 정하는 순서(방문 집계·가입 출처·문의 출처 모두 같은 함수)**
1. `utm_medium` 이 `paid_…` → `paid:<source>` (그대로)
2. 구글 광고 클릭 표시 → `paid:google` (그대로)
3. ChatGPT 인용 → `chatgpt.com` (그대로)
4. **(새로) 자매 사이트 — `utm_source` 가 `lab`·`entry` 이거나, 표식이 없어도 온 곳이 `lab.planq.kr`·`entry.planq.kr` → `lab` · `entry`**
5. 그 밖의 `utm_source` → `utm:<source>` (**방문 집계도** 이 줄을 쓴다 — 지금은 가입 출처만 쓰고 방문은 무시해 두 표가 다른 말을 한다)
6. 온 곳의 종류(google·naver·…) · 없으면 direct

**«사이트 안» 으로 보는 범위** — `planq.kr` 자신과 그 밖의 하위 도메인. `lab.planq.kr`·`entry.planq.kr` 은 사이트 안이 아니다.
**세는 주소** — 지금 빠져 있는 영어 주소(`/en/…` 는 `/en` 을 벗겨 같은 목록으로 판정하되 **저장은 `/en/…` 그대로**) · 도움말 글(`/guide/a/<글>/`) · 2단계에서 생길 `/compare/`.
**옛 숫자** — 고치지 않는다. 관리자 표에 «2027-MM-DD 부터 lab·entry·영어 주소·도움말을 센다» 한 줄(그 전과 견줄 때 틀린 결론을 막는다).
이 변경은 돈·권한이 아니라 집계 이름이고 되돌릴 수 있다 — 구현 뒤 기계 검증(5절)으로 충분하다.

## 4. 분석 도구와 개인정보 — 무엇으로 재나
지금: planq.kr 만 GA4(GTM-5WQHW96L · G-ZBCPFNJ8DG, 랜딩·가입 화면, 한국 방문자 기본 켜짐·그 밖은 동의 뒤)와 자체 집계(쿠키·IP 저장 없음). lab·entry 에는 분석 도구가 없다.
구글 안내: 같은 도메인의 하위 도메인에서 넘어온 방문은 «추천 유입» 으로 세지 않는다 → **표식(utm)이 없으면 GA4 에서도 lab·entry 가 구분되지 않는다.** 그래서 어느 쪽을 고르든 3절 표식이 필요하다.

| | (가) 표식 + planq.kr 집계 + Search Console **(권고)** | (나) 세 사이트에 같은 GA4 | (다) 사이트마다 따로 GA4 |
|---|---|---|---|
| 볼 수 있는 것 | lab·entry 에서 planq.kr 로 온 방문·그 랜딩·가입·문의 / 각 사이트 검색 노출·클릭(Search Console) | 왼쪽 + 한 사람이 세 사이트를 오간 길 | 왼쪽 + 각 사이트 안의 이동 |
| 못 보는 것 | lab·entry 안에서 무엇을 읽고 나갔는지 | — | 사이트를 넘는 한 사람의 길 |
| 개인정보 | **바꿀 것 없음** — 표식에는 글 이름만 있다. planq.kr 처리방침 제8조 그대로 | lab·entry 처리방침에 분석 도구·쿠키 항목 추가 · entry 는 해외(유럽 포함) 방문자가 많아 **동의 창이 먼저** · entry 처리자인 기율법률사무소 확인 | (나)와 같음 |
| 일 | planq.kr 3절 수정 + 링크 표식 | 위 + 두 사이트 설치·동의 창·처리방침 | 위와 같음 |
| 주의 | — | 같은 GA4 안에서 표식 붙은 링크를 누르면 그 뒤 전환이 «lab 추천» 으로 잡히고 처음 검색으로 왔다는 사실은 랜딩 주소로만 보인다 | — |
권고 (가): 지금 세 사이트의 유입이 하루 몇 건 수준이라 «사이트 안에서의 이동» 을 봐도 판단할 양이 안 된다. 개인정보 문서와 법률사무소 확인을 건드리지 않고 필요한 숫자(넘어온 방문·가입)를 다 얻는다. lab·entry 유입이 월 수백 건이 되면 (다)를 다시 본다.

## 5. 검증 순서
개발서버에서(planq.kr 3절 수정 뒤):
1. 표식 주소 `…/service/?utm_source=lab&utm_medium=referral&utm_campaign=article_cta&utm_content=test-a` 로 열기 → 관리자 «들어온 방문» 에 `lab` 1.
2. 표식 없이 온 곳만 `https://entry.planq.kr/` 인 방문 → `entry` 1. 온 곳이 `https://planq.kr/` → 세지 않음(사이트 안).
3. `utm_medium=paid_social&utm_source=lab` → 광고가 먼저(`paid:lab`) — 순서 확인. `utm_content=A__B!` → `(invalid)`.
4. 그 브라우저로 가입 → 가입 출처 `lab`. 문의 → 문의 출처 `lab`.
5. `/en/pricing/`·`/guide/a/<있는 글>/` 방문이 표에 생김. 봇 이름으로 보내면 0. 로그인한 사람은 0(종전).
6. 옛 줄(고치기 전 날짜)은 값이 그대로.
운영 반영 뒤:
7. lab 글 끝 링크 1개 · entry 바닥글 1개를 실제로 눌러 관리자 표에 각각 1.
8. GA4 실시간에서 그 방문의 소스가 `lab`·`entry`.
9. lab·entry 를 크롤해 `planq.kr` 링크 전수 — 표식 세 칸 있음 · 404 0 · entry 영어 페이지는 `/en/`(각 지시서 검수 기준과 같다).

## 6. 성과표 (월 1회 한 장 — 숫자의 뜻)
| 숫자 | 뜻(정의) | 보는 곳 |
|---|---|---|
| 검색 노출·클릭 | 사이트별 4주 합 | Search Console(사이트로 거름) |
| 색인 수 | 색인된 주소 수 | Search Console «페이지» |
| 넘어온 방문 | planq.kr 진입 방문 가운데 유입 이름이 `lab`/`entry` 인 것의 합(자리별·글별은 GA4 의 캠페인·콘텐츠) | 관리자 «들어온 방문» |
| 랜딩 | 그 방문이 처음 연 planq.kr 주소 | 같은 표의 주소 칸 |
| 가입 | 첫 접점(30일)이 `lab`/`entry` 인 새 계정 수 | 관리자 가입 출처 |
| 문의·진단 | 첫 접점이 `lab`/`entry` 인 문의·자가진단 제출 수 | 관리자 문의 출처 |
| 전환율 | 가입 ÷ 넘어온 방문 (방문이 30 미만이면 비율을 쓰지 않고 건수만) | 계산 |
- 광고 접점이 있으면 광고에 먼저 귀속하는 지금 규칙(광고 측정 설계 §3-3)은 그대로다 — lab·entry 는 «첫 접점» 칸에서 본다.
- **첫 4주는 목표 없이 기준선만 적는다.** lab·entry 의 검색 유입이 0 에서 시작하므로 지금 목표 숫자를 정하면 근거 없는 숫자가 된다. 4주 뒤 넘어온 방문이 사이트당 10 미만이면 링크를 늘리지 않고 각 사이트 자체의 색인·노출(지시서 1번)에 힘을 쓴다.
