// 비교 페이지 목록 정본 — 주소 slug → landing.json `comparePages.<key>`. 홈의 «자세한 비교» 와 비교 페이지가 같이 쓴다.
// ★ 한국어 화면은 한국에서 찾는 상대를, 영어 화면은 해외 상대를 앞에 둔다 (2026-12-27 · docs/marketing/CUSTOMER_ACQUISITION_2026-12-27.md).
const KR: [slug: string, key: string][] = [
  ['client-work-tools-for-agencies', 'agencyTools'],
  ['daouoffice-free-plan-alternatives', 'daouFree'],
  ['planq-vs-naver-works', 'naverworks'],
];
const GLOBAL: [slug: string, key: string][] = [
  ['planq-vs-honeybook', 'honeybook'],
  ['planq-vs-dubsado', 'dubsado'],
  ['planq-vs-bonsai', 'bonsai'],
  ['honeybook-alternatives', 'alternatives'],
];

export const COMPARE_GROUPS = { kr: KR, global: GLOBAL };
export const compareLinks = (isEn: boolean) => (isEn ? [...GLOBAL, ...KR] : [...KR, ...GLOBAL]);
export const compareKey = (slug: string) => [...KR, ...GLOBAL].find(([s]) => s === slug)?.[1];
