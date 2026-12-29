// 회사 브랜드색 → 화면에 쓰는 네 가지 색 (docs/CLIENT_COMPANY_PAGE_DESIGN.md §2.4)
//   쓰는 곳은 세 곳뿐 — 회사 머리 띠 · 로고 없는 첫 글자 · 사진 없는 서비스 자리. 버튼·글자색에는 쓰지 않는다
//   (어떤 색을 골라도 글이 안 읽히는 일이 없게). `color-mix` 대신 여기서 섞는다(구형 앱 브라우저).
const FALLBACK = '#14B8A6';

function rgbOf(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1].slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}
const toHex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mixWhite = (c: number[], ratio: number) => toHex(c.map((v) => v * ratio + 255 * (1 - ratio)));
/** 흰 글자와의 대비(WCAG) */
function contrastWithWhite(c: number[]): number {
  const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

export type BrandTone = { solid: string; tintStrong: string; tintSoft: string; onSolid: string };
export function brandTone(hex?: string | null): BrandTone {
  const c = (hex && rgbOf(hex)) || (rgbOf(FALLBACK) as [number, number, number]);
  return {
    solid: toHex(c), tintStrong: mixWhite(c, 0.18), tintSoft: mixWhite(c, 0.06),
    onSolid: contrastWithWhite(c) >= 4.5 ? '#ffffff' : '#0F172A',
  };
}
