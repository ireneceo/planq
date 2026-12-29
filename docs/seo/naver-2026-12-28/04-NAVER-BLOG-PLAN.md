# 네이버 블로그 8주 · planq.kr ↔ PlanQ Lab 잇기 (2026-12-29 · Irene 결정 D138)

## 1. 세 곳의 역할
| 곳 | 싣는 것 | 싣지 않는 것 |
|---|---|---|
| **lab.planq.kr** (정본) | 업무 연구 — 왜 그런가, 어떻게 설계하나 | 제품 기능·요금 |
| **planq.kr 인사이트** | 제품 업데이트 · 도입을 돕는 글(업종별·비교 — 이미 있는 것) | 새 업무 연구 글 — lab 에 쓴다 |
| **네이버 블로그** | lab 글 하나를 찾는 말에 맞춰 **새로 쓴** 실무판 + 원문 링크 + 진단 신청 | lab·planq.kr 글을 그대로 옮긴 것 |
같은 글을 두 곳에 두지 않는다. 그래서 글마다 대표 주소는 저절로 하나다. 네이버 블로그에는 대표 주소 표시를 넣을 수 없어, 겹치지 않게 새로 쓰는 것이 유일한 방법이다.

## 2. 8주 순서
**시작 조건: PlanQ 운영 배포로 «무료 업무 진단 30분» 신청 화면이 planq.kr 에서 열린 것.** 지금 운영에서는 그 주소가 보통 문의 화면으로 열린다. 배포가 늦으면 날짜를 통째로 민다. 매주 수요일 오전.
| 주 | 날짜(안) | 초안 | 찾는 말(검색량 미확인) | lab 원문 |
|---|---|---|---|---|
| 1 | 1/6 | `01-handover` | 업무 인수인계 체크리스트 | client-document-handover |
| 2 | 1/13 | `02-status_inquiry` | 고객 문의 관리 | customer-status-inquiry |
| 3 | 1/20 | `03-checklist` | 업무 체크리스트 · 매뉴얼 만들기 | rn-2026-002 |
| 4 | 1/27 | `04-done_criteria` | 업무 지시 · 완료 기준 | both-agree-completion-criteria-before-starting |
| 5 | 2/3 | `05-onboarding` | 신입 교육 · 업무 매뉴얼 | onboarding-goes-beyond-the-first-answer |
| 6 | 2/10 | `06-double_entry` | 주간보고 · 보고서 줄이기 | duplicate-entry-reporting |
| 7 | 2/17 | `07-meeting_owner` | 회의 줄이기 | rn-2026-001 |
| 8 | 2/24 | `08-automation_order` | 업무 자동화 | automation-order |
초안 8편은 `docs/marketing/naver-blog/`. 원문과 글자를 견줘 15자 이상 똑같은 조각이 1편에서만 1곳(0.2%)이다.

## 3. 올리는 법 (매주 10분)
1. 초안의 제목·본문·태그를 붙여 넣는다. `|` 로 된 표는 편집기의 «표» 로, `**` 는 굵게로.
2. 그림 1장 — 그 글의 표를 화면 캡처해 맨 위에. lab 글의 그림을 그대로 쓰지 않는다.
3. 링크 2개(원문·진단 신청)는 고치지 않는다. 진단 신청 주소의 표식으로 어느 글에서 왔는지 센다.
4. 올린 뒤 글 내용을 자주 바꾸지 않는다. 다른 블로그와 서로 이웃·공감을 주고받는 일은 하지 않는다.
블로그 이름 «PlanQ 플랜큐 — 일을 일답게 하다», 소개 «고객사와 함께 일하는 팀을 위한 업무관리·협업 솔루션 PlanQ의 공식 블로그», 홈페이지 `https://planq.kr/`.

## 4. 링크 표식
| 어디서 | 주소 |
|---|---|
| 네이버 블로그 → 진단 | `https://planq.kr/contact/?type=diagnosis-call&utm_source=naver_blog&utm_medium=referral&utm_campaign=naver_blog_8w&utm_content=<초안 이름>` |
| lab 글 끝 → 진단 | 같은 주소에 `utm_source=lab&utm_campaign=article_cta&utm_content=<글 주소 이름>` |
| 네이버 블로그 → lab | 표식 없음(lab 에는 분석 도구가 없다 D129). lab 을 거쳐 온 사람은 `lab` 으로 센다 |
표식 `naver_blog` 와 «blog.naver.com 에서 옴» 은 같은 이름 **네이버 블로그**(`naver:blog`)로 합쳐 센다(`services/adChannel` UTM_ALIAS).

## 5. 재는 법과 8주 뒤 판정
| 단계 | 보는 곳(관리자 › 랜딩 방문) |
|---|---|
| 방문 | 유입 표의 `lab` · `네이버 블로그` |
| 진단 신청 | 광고 성과 › 광고 아닌 유입 › «진단 신청» 칸 |
| 가입 · 활성 | 같은 줄 |
세 단계를 한 줄로 보는 표는 «진단 신청 동선 구축»(대기열 my7hkidh 5번)이 만든다 — 여기서 따로 만들지 않는다.

**8편째 올리고 1주 뒤(3/3 무렵) 판정** — 선은 추정이다:
- 네이버 블로그 방문 ≥ 40 **또는** 진단 신청 ≥ 1 → 계속(주 1편).
- 둘 다 못 넘고 블로그 글 조회도 편당 20 미만 → 멈춤. 글은 남긴다.
- 조회는 있는데 넘어오지 않음 → 찾는 말은 맞고 이어 주는 글이 약하다 → 끝부분만 바꿔 4주 더.

## 6. lab 쪽에서 할 일 (워드프레스 관리자)
1. 글 끝 신청 칸 — `lab-article-end.php` 를 코드 스니펫 플러그인(WPCode 등)에 넣고 켠다. **진단 신청 화면이 운영에 나간 뒤에.** 문법만 확인했고 실제 워드프레스에서는 돌려 보지 못했다 — 켠 뒤 글 2편(`client-document-handover`, `expense-approval-scope`)을 연다. 앞은 신청 단추와 PlanQ 링크, 뒤는 신청 단추만 보여야 한다.
2. 머리 메뉴나 바닥글에 `https://planq.kr/?utm_source=lab&utm_medium=referral&utm_campaign=nav` «PlanQ» 를 하나 둔다. 지금 바닥 카드는 그대로.
3. 나머지(색인 확인·글쓴이 표시·글 사이 연결)는 `02-LAB-NAVER.md` 와 `../multisite-2026-12-28/03-LAB-WORK-ORDER.md`. 03 문서 4절의 «글 하나에 PlanQ 링크 하나» 는 이 문서로 바뀐다 — 신청 단추 1 + 관련 페이지 1.
4. 2024년 이전 개인 글·책 리뷰는 이미 검색 제외(noindex)이고 사이트맵에도 없다 — 할 것 없음. 신청 칸도 그 글에는 안 붙게 했다.
