// PlanQ Lab(lab.planq.kr) — 업무 연구 사이트로 가는 길 (2026-12-29 Irene · D138 · docs/seo/naver-2026-12-28/04-NAVER-BLOG-PLAN.md).
//   글이 한국어뿐이라 한국어 화면에서만 보인다. 제목·한 줄은 landing.json `labLinks.items.<key>` 에 있다.
//   ★ 글을 바꿀 때는 lab 에 실제로 있는 주소인지 먼저 열어 본다 — 밖의 사이트라 우리 검사가 404 를 잡지 못한다.
//   같은 목록이 검색 로봇용 본문(public/seo-pages.json 의 /features/ labArticles)에도 있다 — 같이 고친다.
export const LAB_URL = 'https://lab.planq.kr/';
//   누른 자리 표식 — lab 서버 접속 기록에서 어디서 왔는지 갈라 본다. 검색용 본문(seo-pages.json)에는 붙이지 않는다(대표 주소 그대로).
export const labHref = (url: string, place: 'menu' | 'footer' | 'features' | 'service_page') => `${url}?utm_source=planq&utm_medium=referral&utm_campaign=${place}`;
export const FEATURE_LAB_ARTICLES = [
  { key: 'talk', url: `${LAB_URL}customer-status-inquiry/` },
  { key: 'task', url: `${LAB_URL}both-agree-completion-criteria-before-starting/` },
  { key: 'file', url: `${LAB_URL}client-document-handover/` },
] as const;
// 업무체계 설계 페이지(/service/) — 설계 방법의 바탕이 되는 글 2개 (2026-12-31 · docs/seo/multisite-2026-12-28/05-CONVERSION-FLOW.md)
export const SERVICE_LAB_ARTICLES = [
  { key: 'os', url: `${LAB_URL}what-is-operating-system/` },
  { key: 'flow', url: `${LAB_URL}flow-before-tools/` },
] as const;
