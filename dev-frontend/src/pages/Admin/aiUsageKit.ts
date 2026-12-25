// AI 사용량 화면의 표·카드 모양 한 벌 — AdminAiUsagePage · AiUsageOverview · AiNoWorkspaceCard 가 같이 쓴다 (2026-12-25 에 나눔, 모양은 그대로)
import styled from 'styled-components';

export const money = (v: number) => `${v < 0 ? '-' : ''}$${Math.abs(v) >= 1 ? Math.abs(v).toFixed(2) : Math.abs(v).toFixed(4)}`;
export const n = (v: number) => v.toLocaleString();

export const WS_COLS = 'minmax(0, 1fr) 48px 64px 72px 84px';
export const USER_COLS = 'minmax(0, 1.2fr) minmax(0, 1fr) 64px 72px 84px';
export const P_COLS = 'minmax(0, 1fr) 56px 84px';
export const O_COLS = 'minmax(0, 1fr) auto';
export const NARROW = '@media (max-width: 640px)';

export const SelWrap = styled.div`min-width: 130px;`;
export const Note = styled.p`margin: 0 0 14px; font-size: 0.75rem; color: #64748b; line-height: 1.5;`;
export const ServerLine = styled.div`display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin: 0 0 8px; font-size: 0.75rem; color: #64748b; line-height: 1.5;`;
export const ServerTag = styled.span<{ $prod: boolean }>`padding: 2px 10px; border-radius: 999px; font-weight: 700; white-space: nowrap;
  color: ${(p) => (p.$prod ? '#0f766e' : '#92400e')}; background: ${(p) => (p.$prod ? '#f0fdfa' : '#fef3c7')};`;
export const Off = styled.span`font-size: 0.75rem; color: #94a3b8; text-align: right;`;
export const Hint = styled.p`margin: 0 0 8px; font-size: 0.6875rem; color: #94a3b8; line-height: 1.5;`;
export const Sub = styled.div`margin: -4px 0 8px; font-size: 0.75rem; color: #475569; font-variant-numeric: tabular-nums;`;
export const ErrLine = styled.div`margin-bottom: 12px; font-size: 0.8125rem; color: #b91c1c;`;
export const Dim = styled.div`padding: 20px 0; text-align: center; color: #94a3b8; font-size: 0.8125rem;`;
export const Stats = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 14px;`;
export const Stat = styled.div`background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; min-width: 0;`;
export const StatNum = styled.div<{ $warn?: boolean }>`font-size: 1.5rem; font-weight: 700; color: ${(p) => (p.$warn ? '#b45309' : '#0f172a')}; font-variant-numeric: tabular-nums;`;
export const StatLabel = styled.div`font-size: 0.75rem; color: #64748b; margin-top: 2px; overflow-wrap: anywhere;`;
export const Card = styled.div`background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; margin-bottom: 14px; min-width: 0;`;
export const TitleRow = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px;
  & > div { margin: 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`;
export const CardTitle = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0f172a; margin: 0 0 8px;`;
export const LinkBtn = styled.button`flex-shrink: 0; background: none; border: none; padding: 4px 0; color: #0d9488; font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover { text-decoration: underline; }`;
export const Grid = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px;`;
// 폰 폭에서는 HideNarrow 칸(토큰·사용자 표의 워크스페이스)을 뺀 칸만 남긴다
export const NARROW_COLS: Record<string, string> = {
  [WS_COLS]: 'minmax(0, 1fr) 40px 56px 76px',
  [USER_COLS]: 'minmax(0, 1fr) 56px 76px',
};
export const colsFor = (cols: string) => NARROW_COLS[cols] || cols;
export const gridRow = (cols: string) => `display: grid; grid-template-columns: ${cols}; gap: 8px; align-items: center; ${NARROW} { grid-template-columns: ${colsFor(cols)}; }`;
export const Head = styled.div<{ $cols: string }>`${(p) => gridRow(p.$cols)} padding: 0 0 6px; font-size: 0.6875rem; color: #94a3b8; border-bottom: 1px solid #e2e8f0;
  & > *:not(:first-child) { text-align: right; }
  & > *:nth-child(2) { ${(p) => (p.$cols === USER_COLS ? 'text-align: left;' : '')} }`;
export const Row = styled.div<{ $cols: string }>`${(p) => gridRow(p.$cols)} padding: 7px 0; border-bottom: 1px solid #f1f5f9; font-size: 0.8125rem; &:last-child { border-bottom: none; }`;
export const RowBtn = styled.button<{ $cols: string; $on: boolean }>`${(p) => gridRow(p.$cols)} width: 100%; text-align: left; font: inherit; font-size: 0.8125rem;
  padding: 7px 6px; margin: 0 -6px; width: calc(100% + 12px); border: none; border-bottom: 1px solid #f1f5f9; border-radius: 6px; cursor: pointer;
  background: ${(p) => (p.$on ? '#f0fdfa' : 'transparent')}; box-shadow: ${(p) => (p.$on ? 'inset 3px 0 0 #14b8a6' : 'none')};
  &:hover { background: ${(p) => (p.$on ? '#f0fdfa' : '#f8fafc')}; }
  &:focus-visible { outline: 2px solid #14b8a6; outline-offset: -2px; }`;
export const HideNarrow = styled.span`${NARROW} { display: none; }`;
export const Who = styled.div`display: flex; flex-direction: column; min-width: 0;`;
export const Key = styled.span<{ $muted?: boolean }>`color: ${(p) => (p.$muted ? '#94a3b8' : '#334155')}; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
export const Sub2 = styled.span`padding-left: 12px; color: #475569; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
export const Mail = styled.span`font-size: 0.6875rem; color: #94a3b8; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
export const Num = styled.span<{ $strong?: boolean }>`color: #0f172a; font-weight: ${(p) => (p.$strong ? 700 : 500)}; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap;`;
export const Bars = styled.div`display: flex; flex-direction: column; gap: 4px;`;
export const BarRow = styled.div`display: grid; grid-template-columns: 44px minmax(0, 1fr) 72px; align-items: center; gap: 8px; font-size: 0.75rem;`;
export const BarDate = styled.span`color: #64748b; font-variant-numeric: tabular-nums;`;
export const BarTrack = styled.div`height: 8px; background: #f1f5f9; border-radius: 4px; overflow: hidden;`;
export const BarFill = styled.div`height: 100%; background: #14b8a6; border-radius: 4px;`;
export const BarNum = styled.span`text-align: right; font-weight: 600; color: #0f172a; font-variant-numeric: tabular-nums;`;
export const NumNarrow = styled(Num)`${NARROW} { display: none; }`;
export const KeyNarrow = styled(Key)`${NARROW} { display: none; }`;
