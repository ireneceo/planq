// 관리자 > 사용 통계 — 세 탭이 같이 쓰는 모양·숫자 표기(AdminAiUsagePage 와 같은 결).
import styled, { css } from 'styled-components';

export const NARROW = '@media (max-width: 640px)';
export const n = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v.toLocaleString());
export const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${v}%`);
export const ymd = (s: string | null | undefined) => (s ? String(s).slice(0, 10) : '—');

export const SelWrap = styled.div`min-width: 130px;`;
export const Note = styled.p`margin: 0 0 14px; font-size: 0.75rem; color: #64748b; line-height: 1.5;`;
export const ErrLine = styled.div`margin-bottom: 12px; font-size: 0.8125rem; color: #b91c1c;`;
export const Dim = styled.div`padding: 20px 0; text-align: center; color: #94a3b8; font-size: 0.8125rem;`;
export const Stats = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 12px; margin-bottom: 14px;`;
export const Stat = styled.div`background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; min-width: 0;`;
export const StatNum = styled.div`font-size: 1.5rem; font-weight: 700; color: #0f172a; font-variant-numeric: tabular-nums;`;
export const StatLabel = styled.div`font-size: 0.75rem; color: #64748b; margin-top: 2px; overflow-wrap: anywhere;`;
export const Card = styled.div`background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; margin-bottom: 14px; min-width: 0;`;
export const TitleRow = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; flex-wrap: wrap;`;
export const CardTitle = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0f172a;`;
export const LinkBtn = styled.button`flex-shrink: 0; background: none; border: none; padding: 4px 0; color: #0d9488; font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover { text-decoration: underline; }`;
export const Hint = styled.p`margin: 0 0 8px; font-size: 0.6875rem; color: #94a3b8; line-height: 1.5;`;

const gridRow = (cols: string) => css`display: grid; grid-template-columns: ${cols}; align-items: center; gap: 10px;`;
export const Head = styled.div<{ $cols: string; $narrow?: string }>`${(p) => gridRow(p.$cols)} padding: 0 0 6px; font-size: 0.6875rem; color: #94a3b8;
  border-bottom: 1px solid #e2e8f0; ${(p) => p.$narrow && css`${NARROW} { grid-template-columns: ${p.$narrow}; }`}`;
export const Row = styled.div<{ $cols: string; $narrow?: string }>`${(p) => gridRow(p.$cols)} padding: 8px 0; border-bottom: 1px solid #f1f5f9; font-size: 0.8125rem;
  &:last-child { border-bottom: none; } ${(p) => p.$narrow && css`${NARROW} { grid-template-columns: ${p.$narrow}; }`}`;
export const RowBtn = styled.button<{ $cols: string; $narrow?: string; $on: boolean }>`${(p) => gridRow(p.$cols)} width: 100%; text-align: left; font: inherit;
  font-size: 0.8125rem; padding: 8px 6px; margin: 0 -6px; width: calc(100% + 12px); border: none; border-bottom: 1px solid #f1f5f9; border-radius: 6px; cursor: pointer;
  background: ${(p) => (p.$on ? '#f0fdfa' : 'transparent')}; &:hover { background: #f8fafc; }
  ${(p) => p.$narrow && css`${NARROW} { grid-template-columns: ${p.$narrow}; }`}`;
export const HideNarrow = styled.span`min-width: 0; ${NARROW} { display: none; }`;
export const Who = styled.div`display: flex; flex-direction: column; min-width: 0;`;
export const Key = styled.span<{ $muted?: boolean }>`color: ${(p) => (p.$muted ? '#94a3b8' : '#334155')}; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
export const Sub = styled.span`font-size: 0.6875rem; color: #94a3b8; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
// 기기 목록 — 칸 안에서 기기 단위로 줄을 바꾼다. Sub 는 HideNarrow(span) 안에서 inline 이라 말줄임이 안 듣고 옆 칸을 덮었다(2026-12-31).
export const DeviceList = styled.span`display: flex; flex-wrap: wrap; gap: 0 8px; min-width: 0; font-size: 0.6875rem; line-height: 1.4; color: #94a3b8;
  > span { min-width: 0; overflow-wrap: anywhere; }`;
export const Num = styled.span<{ $strong?: boolean }>`color: #0f172a; font-weight: ${(p) => (p.$strong ? 700 : 500)}; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap;`;
export const Tag = styled.span<{ $tone?: 'gray' | 'red' | 'amber' }>`display: inline-block; margin-left: 6px; padding: 0 6px; border-radius: 8px; font-size: 0.625rem; font-weight: 600; vertical-align: middle;
  background: ${(p) => (p.$tone === 'red' ? '#fee2e2' : p.$tone === 'amber' ? '#fef3c7' : '#f1f5f9')};
  color: ${(p) => (p.$tone === 'red' ? '#b91c1c' : p.$tone === 'amber' ? '#b45309' : '#64748b')};`;
// 이름 + 꼬리표 한 줄 — 이름만 줄고(말줄임) 꼬리표는 늘 온전하다. 자리가 없으면 꼬리표가 다음 줄로 내려간다.
//   꼬리표를 말줄임 상자(Key·NameText) 안에 넣지 않는다 — 긴 이름 뒤에서 통째로 잘렸다(2026-12-29).
export const NameRow = styled.span`display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; min-width: 0;`;
export const NameText = styled(Key)`flex: 1 1 88px; max-width: max-content;`;
export const Tags = styled.span`display: flex; flex-wrap: wrap; gap: 2px 4px; min-width: 0; max-width: 100%;
  > ${Tag} { margin-left: 0; max-width: 100%; box-sizing: border-box; }`;
export const BarTrack = styled.div`height: 8px; background: #f1f5f9; border-radius: 4px; overflow: hidden; display: flex;`;
export const BarSeg = styled.div<{ $c: string; $w: number }>`height: 100%; width: ${(p) => p.$w}%; background: ${(p) => p.$c};`;

// AI 다섯 통 색(사람 = 회색 · 자동 처리 = 연회색 · AI 셋 = 청록 계열)
export const KIND_COLOR: Record<string, string> = {
  external_ai: '#0f766e', ai_auto: '#14b8a6', ai_assisted: '#5eead4', system: '#e2e8f0', human: '#94a3b8',
};
export const KINDS = ['external_ai', 'ai_auto', 'ai_assisted', 'system', 'human'] as const;
export const SmallNum = styled.small`display: block; font-size: 0.625rem; color: #94a3b8; font-weight: 400;`;
export const Muted = styled.span`color: #cbd5e1; font-weight: 400;`;
/** 활동 시간 시행일 전인가(보는 사람 날짜 기준 — 하루 어긋나도 «기록 전/—» 표기만 다르다) */
export const beforeActive = (from: string | null | undefined) => !!from && new Date().toISOString().slice(0, 10) < from;

// ─── 보기 범위 · 정렬 (2026-12-19 Irene «제외한 곳도 보기 … 전체보기야? / 소팅도 되게 · 이해되게») ─────────────
/** 보기 범위 — real = 실고객만(기본) · all = 제외한 곳까지 전체 · excluded = 제외한 곳만. 서버 ?scope= 와 같은 값. */
export type Scope = 'real' | 'all' | 'excluded';
export const SCOPES: Scope[] = ['real', 'all', 'excluded'];
export const scopeQs = (s: Scope) => (s === 'real' ? '' : `&scope=${s}`);
/** 제외 꼬리표 — 서버가 이유를 준다: 워크스페이스는 'exempt'(요금 면제)뿐, 'platform_admin' 은 사람 줄에만. 옛 값(true)이면 그냥 «제외». */
export const excludedKey = (v: unknown) => (v === 'exempt' || v === 'platform_admin' ? `usageStats.excludedReason.${v}` : 'usageStats.excluded');

export type SortDir = 'asc' | 'desc';
export type SortVal = string | number | null | undefined;
/** 앞단 정렬(서버 500줄 상한 안) — 빈 값(null·'')은 방향과 상관없이 맨 아래. 같으면 원래 순서. */
export function sortRows<T>(rows: T[], get: (r: T) => SortVal, dir: SortDir): T[] {
  const empty = (v: SortVal) => v === null || v === undefined || v === '';
  return rows.map((r, i) => ({ r, i, v: get(r) })).sort((a, b) => {
    if (empty(a.v) || empty(b.v)) return empty(a.v) === empty(b.v) ? a.i - b.i : empty(a.v) ? 1 : -1;
    const c = typeof a.v === 'number' && typeof b.v === 'number' ? a.v - b.v : String(a.v).localeCompare(String(b.v), undefined, { numeric: true });
    return (dir === 'asc' ? c : -c) || a.i - b.i;
  }).map((x) => x.r);
}

/** 정렬되는 머리 칸 — 누르면 그 칸으로(처음엔 desc, 다시 누르면 뒤집음). */
export const SortBtn = styled.button<{ $on: boolean; $right?: boolean }>`
  display: inline-flex; align-items: center; gap: 2px; width: 100%; justify-content: ${(p) => (p.$right ? 'flex-end' : 'flex-start')};
  background: none; border: none; padding: 2px 0; margin: 0; font: inherit; font-size: 0.6875rem; cursor: pointer; white-space: nowrap;
  color: ${(p) => (p.$on ? '#0f172a' : '#94a3b8')}; font-weight: ${(p) => (p.$on ? 700 : 500)};
  &:hover { color: #0f172a; }
  &:focus-visible { outline: 2px solid #14b8a6; outline-offset: 1px; border-radius: 4px; }
`;
export const Defs = styled.ul`margin: 0 0 10px; padding-left: 18px; font-size: 0.75rem; color: #475569; line-height: 1.6;
  li { margin: 0; } b { color: #0f172a; font-weight: 600; }`;
