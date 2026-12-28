# 작업 지시서 — entry.planq.kr (Korea Entry Desk)

작성 2026-12-28 · 이 문서 하나만 보고 일할 수 있게 썼다. PlanQ 저장소·서버는 볼 필요가 없고 손대지 않는다.
대상: entry.planq.kr 워드프레스(자체 테마 `korea-entry-desk`) 관리자 권한이 있는 작업자.

## 1. 배경
- 사이트 셋은 **각자 독립**이다. planq.kr = 제품(PlanQ, 업무관리 솔루션) · lab.planq.kr = 업무 철학·연구 · entry.planq.kr = 외국인의 한국 창업·진출. 합치거나 닫지 않는다.
- entry 는 «외국 회사·창업자가 한국에 들어올 때 필요한 정보와 법률·사업 지원» 사이트다. 법률 일은 기율법률사무소(KIYUL LAW), 사업 지원·구독·전자책은 아이린앤컴퍼니/GIT Consulting. **이 정체성과 법률 표시를 그대로 지킨다.**
- 이 작업의 목적: ① entry 가 «한국 창업·진출·운영» 검색에서 자기 힘으로 찾아지게 ② 여정을 **설립에서 끝내지 않고 설립 뒤 운영까지** 잇고 ③ 운영 단계 글에서 PlanQ 를 **쓰임새로** 자연스럽게 소개 — 이 셋.
- Search Console 11-28~12-25 entry 노출은 0 이었다. 글 거의 전부가 12-26~27 에 발행돼 측정 기간에 글이 없었기 때문이다(결함이 아니다). 지금 할 일은 색인 등록부터다.

## 2. 지금 상태 (2026-12-28 밖에서 잰 것)
| 항목 | 값 |
|---|---|
| 주소 수 | 사이트맵(`/wp-sitemap.xml`) 91개 전부 정상 응답 · 대표 주소 일치 · 제목·설명·H1 모두 있음 · 없는 주소 404 |
| 언어 | 기본 영어. 한국어는 페이지 `/ko/…`, 글 `…-ko/`. 지원사업 글 8편과 첫 화면은 중국어·베트남어·러시아어(`/zh/`·`/vi/`·`/ru/`)도 있음. 언어 짝 표시(hreflang)는 대부분 영·한 두 언어, 그 8편만 다섯 언어 |
| 언어 짝 흠 | 영어만 있는 글 5편·분류 3개는 x-default 없음 · 전자책 2쪽(`/book/…`)의 언어 짝이 `?lang=ko` 주소를 가리켜 사이트맵 주소와 다름 · zh·vi·ru 첫 화면의 영어 짝이 홈이 아니라 `/info/` |
| 소유확인 | 구글·네이버·빙 확인 meta **없음**(DNS 로 했을 수는 있음 — 확인 필요) · `/llms.txt` 없음 |
| 분석 도구 | 없음 |
| 글 | 발행일 거의 전부 2026-12-26~27. 제목이 결과 위주(비용·지점 vs 법인·은행 계좌·비자·지원사업)라 좋다. Sources·확인일 있음 |
| 여정 | «How to set up a company in Korea as a foreigner: 7 steps» 가 **7단계 외국인투자기업 등록에서 끝난다.** 설립 뒤(첫 계약·고객·청구·직원) 글은 사실상 없다 — 분류 `contracts-hiring` 에 «How to check a Korean distributor…» 1편뿐 |
| PlanQ 연결 | 바닥글 `https://planq.kr/`(표식 없음 · 영어 방문자도 **한국어** 홈으로 감) · `/with-planq/` 는 «PlanQ events … will be listed here» + «Visit PlanQ» 뿐, 제품이 무엇인지 설명 없음 · 운영 단계 글 → PlanQ 링크 0 |

## 3. 할 일 (이 순서로)

### 1) 색인 등록 (가장 먼저)
- Search Console 에 entry 가 잡혀 있는지 확인(planq.kr 도메인 속성이면 포함) → `https://entry.planq.kr/wp-sitemap.xml` 제출 → 핵심 글 10편 색인 요청.
- 한국어 페이지가 있으므로 네이버 서치어드바이저, 영어권용으로 Bing 웹마스터도 등록.
- 4주 뒤(2027-01-25 전후) «페이지» 색인 수와 노출을 적는다 — 이것이 기준선이다.

### 2) 언어 짝 흠 고치기
- 전자책 2쪽의 언어 짝 주소를 사이트맵 주소와 같게.
- 영어만 있는 글·분류에는 자기 자신을 x-default 로(선택).
- 글이 3편 미만인 분류 페이지(`contracts-hiring`)는 3)의 글이 채워질 때까지 검색 제외(noindex)하거나 그대로 두고 먼저 채운다.

### 3) 여정 잇기 — «설립 뒤 운영» 묶음 만들기 (독립 키워드)
entry 의 검색어는 PlanQ 와 겹치지 않는다. 지금 있는 세 묶음(설립·비자·지원사업)에 **네 번째 묶음 «설립 뒤 첫 90일 — 한국에서 회사 운영하기»** 를 더한다.

| 글(영어 제목 안) | 찾는 말(예 — 검색량은 확인할 것) | 누가 확인 | PlanQ 언급 |
|---|---|---|---|
| After registration: your first 90 days running a company in Korea (묶음의 모음 글) | after company registration Korea · running a business in Korea | 사업 지원 | 맨 끝 한 문단 |
| Your first contract with a Korean client or distributor: what to put in writing | contract with Korean company · Korea distributor agreement | **기율(법률)** | 없음 |
| Invoicing Korean customers: tax invoices, VAT and getting paid | Korea tax invoice · invoice Korean company · VAT Korea | **세무 확인 필요** | 운영 팁 한 문단 |
| Hiring your first employee in Korea: contract, four insurances, payroll basics | hiring in Korea foreign company · Korea employment contract | **기율(법률)** | 없음 |
| Working with Korean clients day to day: requests, approvals, records | working with Korean clients · business communication Korea | 사업 지원 | 쓰임새 문단(아래 4) |
| Running projects with a Korean partner or agency from abroad | manage Korea project remotely | 사업 지원 | 쓰임새 문단 |
- «7 steps» 글 끝 «Read next» 에 모음 글을 넣는다 → 모음 글이 나머지로 잇는다 → 운영 팁 글이 `/with-planq/` 로 잇는다. **설립 → 운영 → 도구** 순서다.
- **법률·세무 판단이 들어가는 글은 기율법률사무소(또는 세무 전문가) 확인 없이 발행하지 않는다.** 확인이 안 되면 그 글은 미룬다.
- 기존 글과 같은 형식(Sources · 확인일)을 지킨다. 한국어 짝은 영어 글이 확정된 뒤.

### 4) PlanQ 를 쓰임새로 소개하기
**원칙: PlanQ 는 «한국에서 회사를 운영할 때 쓰는 업무 도구» 로만 나온다. 법률·세무 조언의 일부처럼 보이면 안 된다.**

(가) `/with-planq/` — 지금의 관계 설명과 행사 자리는 그대로 두고, 그 위에 «PlanQ 가 무엇이고 설립 뒤 무엇에 쓰는지» 한 구역을 더한다:

| 쓰임새 | 쓸 수 있는 말(영어 기능 페이지에 있는 내용) | 링크(지금 있는 주소) |
|---|---|---|
| 계약 | 계약서·제안서를 쓰고 관리, 밖의 상대에게 인증 코드로 서명받고 이력이 남음 | `https://planq.kr/en/features/#workspace` |
| 고객 관리 | 고객을 메일로 초대하면 웹 링크로 바로 들어옴 · 고객별 대화·업무·자료·청구가 한 곳에 | `https://planq.kr/en/features/#more` |
| 프로젝트·업무 | 프로젝트별 대화·업무·자료 · 요청 → 진행 → 검토 → 승인 → 완료, 지금 누구 차례인지 보임 | `https://planq.kr/en/features/#q-task` |
| 청구 | 견적 → 계약 → 청구 순서 · 분할 청구 · 다섯 통화(KRW·USD·EUR·JPY·CNY) · 입금 확인 | `https://planq.kr/en/features/#q-bill` |
| 언어 | 화면은 한국어·영어 · 사람마다 언어를 따로 고름 | `https://planq.kr/en/features/#foundation` |
| 시작 | 무료로 시작 · 요금은 요금 페이지에서 | `https://planq.kr/en/pricing/` · `https://planq.kr/en/start/` |

(나) 운영 단계 글(3의 «쓰임새 문단» 표시 글) — 글 끝에 한 문단 + 링크 1개. 예: «Many small teams here keep client requests, approvals and invoices in one place. PlanQ is one such tool — see how it handles client work →».

**PlanQ 에 대해 쓸 수 있는 말의 기준**: 글을 쓰는 날 `https://planq.kr/en/features/` 와 `https://planq.kr/en/pricing/` 에 적혀 있는 내용만. 금액은 본문에 적지 않고 요금 페이지로 링크한다(바뀐다).

**쓰지 않는 말(없는 기능·보증할 수 없는 것)**
- 세금계산서를 PlanQ 가 발행한다(실제: 밖에서 발행한 것을 기록·추적)
- 전자서명의 법적 효력 보증 · 법률·세무·회계 처리 · 급여 계산 · 4대 보험 신고
- 중국어·베트남어·러시아어 화면(화면은 한·영)
- 그룹웨어 · 전자결재 · 회사 메일 발급 · ERP
- «Korea's No.1»·«best» 같은 최상급 · 다른 제품 비방

### 5) 링크 주소와 표식(utm)
**언어에 맞는 주소로 보낸다.** 영어·중국어·베트남어·러시아어 페이지 → `https://planq.kr/en/…` · 한국어 페이지(`/ko/…`·`…-ko/`) → `https://planq.kr/…`(같은 경로에서 `/en` 만 뺀 것).
```
<PlanQ 주소>?utm_source=entry&utm_medium=referral&utm_campaign=<자리>&utm_content=<이 페이지의 주소 이름>
```
| 칸 | 값 |
|---|---|
| `utm_source` | `entry` (고정) |
| `utm_medium` | `referral` (고정 — `paid_` 로 시작하는 값은 광고용이라 절대 쓰지 않는다) |
| `utm_campaign` | 자리 이름: `footer`(바닥글) · `with_planq`(`/with-planq/` 안) · `ops_guide`(운영 단계 글 끝 문단) · `inline`(본문 문장 속) |
| `utm_content` | 그 페이지의 주소 이름(예 `korea-company-setup-steps`). 영문 소문자·숫자·`-`·`_` 만, 60자 이내, `__`(밑줄 두 개) 금지. 영어가 아닌 페이지는 앞에 언어를 붙인다(`ko_with-planq` · `zh_k-startup-grand-challenge`). 바닥글은 비워 둔다 |
- `#` 자리가 있는 주소는 표식을 `#` 앞에. 주소 끝 `/` 를 지킨다.
- 바닥글(영·중·베·러): `https://planq.kr/en/?utm_source=entry&utm_medium=referral&utm_campaign=footer`
- 바닥글(한국어): `https://planq.kr/?utm_source=entry&utm_medium=referral&utm_campaign=footer`
- `/with-planq/` 의 «Visit PlanQ»: `https://planq.kr/en/?utm_source=entry&utm_medium=referral&utm_campaign=with_planq&utm_content=with-planq`
- 쓰임새 예: `https://planq.kr/en/features/?utm_source=entry&utm_medium=referral&utm_campaign=with_planq&utm_content=with-planq#q-bill`
- 보통 링크로 단다(nofollow·sponsored 붙이지 않음).
- 참고: planq.kr 쪽 집계가 entry 방문을 따로 세는 것은 planq.kr 수정이 운영에 나간 뒤부터다. 링크는 지금 고쳐도 된다.

**지금 쓸 수 있는 PlanQ 주소(2026-12-28 확인)**: `/en/` · `/en/features/`(자리 `#q-talk` `#q-task` `#q-note` `#q-file` `#q-bill` `#workspace` `#ai` `#foundation` `#more`) · `/en/pricing/` · `/en/start/` · `/en/security/` · `/en/app/` · `/en/brochure/` · `/en/contact/` · `/en/insights/agency-workflow/` · `/en/insights/consulting-workflow/` · `/en/insights/scattered-client-requests/` · `/en/insights/project-profitability/` · `/en/insights/planq-faq/` — 한국어는 같은 경로에서 `/en` 을 뺀다.
**아직 없는 주소(planq.kr 반영 뒤에 — 연락이 오기 전에는 쓰지 않는다)**: `/en/compare/`(비교 모음) · `/en/features/<기능>/`(기능별 페이지) · 외국인 창업자용 PlanQ 안내 페이지.

### 6) (선택) `/llms.txt`
AI 검색용 안내 파일. 사이트 한 줄 소개 · 법률은 기율, 사업 지원은 아이린앤컴퍼니 구분 · 묶음별 대표 글 주소.

## 4. 건드리지 말 것
- **법률 내용 전부와 변호사 광고 표시** · `/disclaimer/` · `/privacy/`(처리자 = 기율법률사무소) · `/terms/` · `/sale-terms/`
- 법률 글(설립·비자·상표·계약 법률) 본문 안에 PlanQ 문단·배너를 넣지 않는다. PlanQ 는 바닥글 · `/with-planq/` · 사업 지원 쪽 운영 글 끝 문단 — 세 곳뿐
- 글·페이지 주소(슬러그) · 언어 구조(`/ko/`·`-ko/`·`/zh/` 등)
- 분석 도구(GA4 등)·쿠키를 쓰는 어떤 것 — 아직 정하지 않았다. 처리방침과 해외 방문자 동의가 걸린다. 넣지 않는다
- 구독·전자책 판매 흐름
- planq.kr·lab.planq.kr 쪽 어떤 것도

## 5. 검수 기준
1. Search Console·네이버·Bing 등록과 사이트맵 제출이 끝났고 제출일·색인 수가 적혀 있다.
2. entry 안의 `planq.kr` 링크 전수: 모두 `utm_source=entry`·`utm_medium=referral`·`utm_campaign` 있음 · 영·중·베·러 페이지의 링크는 전부 `/en/` 주소 · 한국어 페이지는 `/en/` 없음 · 눌렀을 때 404·홈으로 튕김 0.
3. «7 steps» 글에서 모음 글로, 모음 글에서 운영 글로, 운영 글에서 `/with-planq/` 로 이어진다(눌러서 확인).
4. `/with-planq/` 에 PlanQ 가 무엇인지 설명이 있고, 적힌 기능이 모두 `https://planq.kr/en/features/` 에서 찾아진다. «쓰지 않는 말» 목록의 표현 0.
5. 법률 글 본문에 `planq.kr` 링크 0(바닥글 제외).
6. 법률·세무 확인이 필요한 글은 확인한 사람·날짜가 적혀 있거나 발행되지 않았다.
7. 전자책 2쪽 언어 짝이 사이트맵 주소와 같다.

## 6. 이 문서로 부족하면 물을 것
- Search Console·네이버·Bing 접근 권한, 소유확인을 DNS 로 이미 했는지
- 운영 묶음 글 중 법률·세무 글을 누가 쓰고 누가 확인하는지(기율 담당자) · 일정
- `/with-planq/` 새 구역의 영어 문구 최종본(초안을 써서 보여 줄 것) · 한국어 짝
- PlanQ 기능 중 표에 없는 것을 쓰고 싶을 때(급여·근태·회의 녹음 등) — 먼저 묻는다
- 외국인 창업자용 PlanQ 안내 페이지가 planq.kr 에 생기는지(생기면 `/with-planq/` 의 첫 링크를 그쪽으로)
