// pqPageBlocks.js 의 타입 — 화면(dev-frontend)이 빌드 때 가져온다(2026-11-30, docs/DOC_PAGE_BLOCKS_DESIGN.md).
export type PageBlockType = 'pqSection' | 'pqColumns' | 'pqColumn' | 'pqCard' | 'pqButton' | 'pqSpacer';
export type PageTone = 'none' | 'gray' | 'mint' | 'blue' | 'amber' | 'rose' | 'ink';
export type PageRatio = '1:1' | '1:2' | '2:1' | '1:1:1';
export type PageSize = 's' | 'm' | 'l';
export interface PageButtonAttrs { label: string; href: string; variant: 'solid' | 'outline'; align: 'left' | 'center' | 'right' }
declare const api: {
  TYPES: PageBlockType[];
  TONES: PageTone[];
  PADS: PageSize[];
  RATIOS: PageRatio[];
  SIZES: PageSize[];
  VARIANTS: Array<'solid' | 'outline'>;
  ALIGNS: Array<'left' | 'center' | 'right'>;
  LABEL_MAX: number;
  safeButtonHref(raw: unknown): string;
  normalizePageBlock(type: string, raw: unknown): Record<string, string>;
  columnCount(ratio: unknown): number;
  blockAttrs(type: string, raw: unknown): Array<[string, string]>;
  buttonLinkAttrs(href: string): Array<[string, string]>;
  pageBlockHtml(type: string, raw: unknown, inner: string, opt?: { absolutize?: (href: string) => string }): string;
  pageBlockText(node: unknown): string;
  PAGE_CSS: string;
  repairPageDoc<T>(doc: T): T;
};
export default api;
