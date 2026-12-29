// PlanQ Lab(lab.planq.kr) — 업무 연구 사이트로 가는 길 (2026-12-29 Irene · D138 · docs/seo/naver-2026-12-28/04-NAVER-BLOG-PLAN.md).
//   글이 한국어뿐이라 한국어 화면에서만 보인다. 제목·한 줄은 landing.json `labLinks.items.<key>` 에 있다.
//   ★ 글을 바꿀 때는 lab 에 실제로 있는 주소인지 먼저 열어 본다 — 밖의 사이트라 우리 검사가 404 를 잡지 못한다.
//   같은 목록이 검색 로봇용 본문(public/seo-pages.json 의 /features/ labArticles)에도 있다 — 같이 고친다.
export const LAB_URL = 'https://lab.planq.kr/';
export const FEATURE_LAB_ARTICLES = [
  { key: 'talk', url: `${LAB_URL}customer-status-inquiry/` },
  { key: 'task', url: `${LAB_URL}both-agree-completion-criteria-before-starting/` },
  { key: 'file', url: `${LAB_URL}client-document-handover/` },
] as const;
