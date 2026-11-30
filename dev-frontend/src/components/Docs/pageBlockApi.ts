// 문서 페이지 블록 — 화면 쪽 입구 (2026-11-30, docs/DOC_PAGE_BLOCKS_DESIGN.md)
//
// ★ 정규화·링크 판정·모양(CSS)은 서버와 **같은 파일 하나**(dev-backend/utils/pqPageBlocks.js)다. 여기서 다시 쓰지 않는다 —
//   두 벌이면 편집기·보기 화면과 PDF·서명본이 다른 모양이 된다(차트 chartData.ts 와 같은 길). 타입은 옆의 .d.ts.
import pageApi from '../../../../dev-backend/utils/pqPageBlocks.js';
import type { PageBlockType, PageTone, PageRatio, PageSize, PageButtonAttrs } from '../../../../dev-backend/utils/pqPageBlocks.js';

export type { PageBlockType, PageTone, PageRatio, PageSize, PageButtonAttrs };

export const PAGE_BLOCK_TYPES = pageApi.TYPES;
export const PAGE_TONES = pageApi.TONES;
export const PAGE_RATIOS = pageApi.RATIOS;
export const PAGE_SIZES = pageApi.SIZES;
export const PAGE_LABEL_MAX = pageApi.LABEL_MAX;
export const normalizePageBlock = pageApi.normalizePageBlock;
export const safeButtonHref = pageApi.safeButtonHref;
export const columnCount = pageApi.columnCount;
export const PAGE_CSS = pageApi.PAGE_CSS;
/** 화면에 넣기 전 페이지 블록 구조 고치기(단 수·자리 규칙) — 편집기·보기 변환기가 같이 쓴다. 던지지 않는다 */
export const repairPageDoc = pageApi.repairPageDoc;

/** 블록 바깥 상자의 data 속성 — renderHTML 이 쓰는 객체(순서 = 서버 문자열과 같게) */
export function pageBlockDomAttrs(type: PageBlockType, attrs: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  pageApi.blockAttrs(type, attrs).forEach(([k, v]) => { out[k] = v; });
  return out;
}
export function buttonLinkDomAttrs(href: string): Record<string, string> {
  const out: Record<string, string> = {};
  pageApi.buttonLinkAttrs(href).forEach(([k, v]) => { out[k] = v; });
  return out;
}

/** 문서에 페이지 블록이 하나라도 있나 — [웹페이지로 보기] 를 보일지 */
export function hasPageBlocks(contentJson: unknown): boolean {
  try {
    const s = typeof contentJson === 'string' ? contentJson : JSON.stringify(contentJson || '');
    return /"type":"pq(Section|Columns|Card|Button|Spacer)"/.test(s);
  } catch { return false; }
}
