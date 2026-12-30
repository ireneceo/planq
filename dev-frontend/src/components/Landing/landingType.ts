// 공개 페이지(홈·기능·보안·요금 …) 글자 기준 — 여기 하나뿐이다 (2026-12-30 · Irene «소제목이 너무 작은데 전체 기준이 잘못 된건가봐»).
//
//   왜: 공개 페이지가 앱 화면용 크기(theme/tokens TYPE — 본문 13)를 그대로 써서 36px 구역 제목 바로 아래가 15px 소제목 · 13px 본문이었다.
//   ★ pages/Landing · components/Landing 안에서는 `font-size:` 를 직접 쓰지 않는다 — 이 조각만 보간한다. 가드 --category=landingtype 이 막고,
//     실제로 그려진 크기는 `node scripts/e2e/run.js --suite landingtype` 이 잰다.
//   ★ 앱 안쪽 화면은 theme/tokens 그대로다. 단위는 rem(글자 배율을 따라간다).
//   쓰는 법: styled.h3`${LT.card} font-weight: 700; …` — 폰 크기까지 조각 안에 들어 있으니 따로 @media 로 고치지 않는다.
const rem = (px: number) => `${px / 16}rem`;
const size = (pc: number, phone: number = pc): string => (
  pc === phone ? `font-size: ${rem(pc)};` : `font-size: ${rem(pc)}; @media (max-width: 767px) { font-size: ${rem(phone)}; }`
);

/**
 * 같은 줄에 놓인 카드끼리 제목·본문 시작 높이를 맞춘다 — 격자(부모)에 쓴다. 소제목이 20px 로 커져 한 장만 두 줄이 되면 그 옆 카드의 본문이 위로 떠 보였다.
 *   n = 카드 안 줄 수(꼬리표·제목·본문 …) · gap = 그 줄 사이 · from = 이 폭부터(한 줄에 여러 장인 폭). wrap = 카드를 감싼 것(<Reveal>·링크)이 있을 때 그 선택자.
 */
export const alignRows = (n: number, gap = 10, from = 641, wrap = '.reveal'): string => `
  @media (min-width: ${from}px) {
    @supports (grid-template-rows: subgrid) {
      && > *, && > ${wrap} > * { display: grid; grid-row: span ${n}; grid-template-rows: subgrid; row-gap: ${gap}px; }
    }
  }
`;

export const LT = {
  /** 첫 제목(h1) */
  hero: size(48, 32),
  /** 구역 제목(h2) · 글 제목 · 요금 숫자 */
  section: size(36, 28),
  /** 큰 카드 제목 */
  cardLg: size(24, 20),
  /** 카드 소제목(h3) · 자주 묻는 것의 질문 */
  card: size(20, 18),
  /** 제목 바로 아래 도입 문장 */
  lead: size(18, 17),
  /** 카드 본문 · 목록 · 큰 버튼 · 입력칸 */
  body: size(16),
  /** 칩 · 각주 · 꼬리표 · 메뉴 — 이보다 작은 글자는 쓰지 않는다 */
  small: size(14),
} as const;

