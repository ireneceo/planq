# 영어 첫 화면·비교 페이지 문구 초안 (2026-12-09 · 방 adcbb16a · [Opus] 초안 · 화면 반영 전)

> Irene «권고대로» (2026-12-09) — ③ 첫 화면 문구·비교 페이지·해외 검색 기본 주소는 **초안을 만들어 보여 드린 뒤** 고른 것만 반영한다.
> 근거: 같은 날 Fable 전수검사 C(포지셔닝)·D(AEO) 지적. 지금 문구는 `dev-frontend/public/locales/en/landing.json` `hero`·`compare`·`target`.

## 1. 첫 화면(히어로)

**지금**
- WORK, JUST WORK
- Tasks, projects, people, time, clients, billing — One connected flow that **turns time into money** — your profitability engine
- (아래) Google 캘린더 연동 안내 문단(구글 심사용)이 소개 자리에 있음

**문제** — 영어권 방문자가 3초 안에 «누구를 위한, 무엇을 대신하는 도구인지» 를 못 읽는다. «profitability engine» 은 회계 도구로 읽힌다.

**초안 A (권고 — 누구·무엇·차별점)**
- 작은 머리: For agencies, studios and consultants
- 제목: **Client work, in one place.**
- 부제: Chat with clients, run tasks, send contracts and invoices, and record meetings — in one workspace. Clients join by link. No signup for them.
- 단추: Start free · See pricing

**초안 B (대체하는 도구를 앞에)**
- 제목: **Replace five client tools with one.**
- 부제: Client portal, team chat, tasks, e-signatures and meeting notes — connected. Built for service businesses that work with clients every day.

**초안 C (지금 문장을 살림)**
- 제목: **Turn client work into profit.**
- 부제: Every request becomes a task, every hour is tracked, every project ends in an invoice — in one connected flow.

- 구글 캘린더 안내 문단은 히어로 아래 «연동» 칸으로 옮긴다(구글 심사 문구는 페이지에 그대로 남김).

## 2. 비교 칸(Why PlanQ)

**지금** «Why PlanQ instead of Slack or Notion?»
**초안** — **«Replaces your client portal, chat, docs and meeting notes»**
- 줄 이름(Before → PlanQ)은 그대로 두고, 표 머리만 «Before: HoneyBook / Dubsado + Slack + Notion + Otter» 처럼 **분야 이름**으로.
- ★ 경쟁사 이름은 «분야 대표 예» 로만 쓰고 가격·기능 비교 숫자는 넣지 않는다(틀리면 신뢰를 잃고, 바뀌면 낡는다).

## 3. 요금표 한 줄
- 카드 아래: **«Only clients who accept an invite count toward your limit.»** (사실: 무료 «입장한 고객 3»)

## 4. 업종 목록(For Teams) — 영어판만
- 지금: Ad agencies · Dev shops · Branding studios · **Construction · Interior** · Consulting · Accounting · Legal · IP
- 초안: Creative & marketing agencies · Software studios · Design & branding studios · Consultants · Video & content studios · Accountants & lawyers
  (건설·인테리어는 한국 시장 업종 — 영어판에서 뺌)

## 5. 비교 페이지(새 공개 페이지 — 검색·AI 답변용)
- 주소: `/en/compare/planq-vs-honeybook/` · `/en/compare/planq-vs-dubsado/` · `/en/compare/planq-vs-bonsai/` · `/en/alternatives/honeybook/`
- 한 쪽 구성: 40~60단어 결론 → 표(무엇을 한 곳에서 하나 · 고객 계정 필요 여부 · 회의 녹음 · 가격 시작점) → «이럴 땐 X, 이럴 땐 PlanQ» → 자주 묻는 질문 3개(FAQPage)
- ★ 상대 제품 사실(가격·기능)은 **공식 페이지를 직접 확인한 날짜**와 함께 적는다 — 확인 안 된 칸은 비운다.
- 새 공개 주소라 만들 때 Fable 확인 1회.

## 6. 해외 검색 기본 주소(x-default)
- 지금: 언어가 안 맞는 검색 방문자 → 한국어 주소
- 초안: x-default → `/en/` (한국어 사용자는 hreflang ko 로 그대로 한국어 주소)
- 영향: 한국어 검색에는 변화 없음(hreflang ko 가 우선). 운영 배포 뒤 Search Console 에서 2주 지켜본다.

## Irene 결정할 것
1. 첫 화면 A · B · C 중 하나(또는 고칠 말)
2. 비교 칸·요금표 한 줄·업종 목록 그대로 반영해도 되는지
3. 비교 페이지 4개 만들기(상대 제품 사실 확인 포함 — 반나절 분량)
4. x-default 를 /en/ 으로
