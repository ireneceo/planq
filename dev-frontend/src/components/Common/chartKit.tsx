// 그래프 공용(2026-12-16 관리자 > 사용 통계에서 시작 · 2026-12-22 대시보드와 같이 쓰려고 옮김). recharts(Insights 탭과 같은 라이브러리).
//   색: 여러 줄 = 고정 순서 3색(파랑·주황·청록 — 색약 구분 검증된 순서), 한 줄 = 브랜드 청록. 글자는 글자 색(줄 색 X).
//   ResponsiveContainer 는 부모 높이가 0 이면 안 그려진다 — ChartBox 가 높이를 직접 준다.
import type { ReactNode } from 'react';
import styled from 'styled-components';

export const SERIES = ['#257de0', '#f47230', '#00b894'] as const;
export const ONE = '#0d9488';
export const GRID = '#e2e8f0';
export const AXIS = { fontSize: '0.6875rem', fill: '#64748b' };
export const TIP = {
  contentStyle: { fontSize: '0.75rem', borderRadius: 8, border: '1px solid #e2e8f0', boxShadow: '0 4px 12px rgba(15,23,42,0.08)' },
  labelStyle: { color: '#0f172a', fontWeight: 600 },
  itemStyle: { color: '#334155' },
};
export const shortDate = (d: string) => d.slice(5).replace('-', '/');

export const ChartBox = styled.div<{ $h?: number }>`width: 100%; height: ${(p) => p.$h || 220}px; min-width: 0;`;
export const ChartGrid = styled.div`display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px;
  @media (max-width: 900px) { grid-template-columns: minmax(0, 1fr); }
  > * { margin-bottom: 0; }`;

export function LegendRow({ items }: { items: Array<{ color: string; label: ReactNode }> }) {
  return <Leg>{items.map((it, i) => <LegItem key={i}><Sw $c={it.color} />{it.label}</LegItem>)}</Leg>;
}
const Leg = styled.div`display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 0 0 8px; font-size: 0.6875rem; color: #475569;`;
const LegItem = styled.span`display: inline-flex; align-items: center; gap: 5px;`;
const Sw = styled.span<{ $c: string }>`width: 12px; height: 3px; border-radius: 2px; background: ${(p) => p.$c};`;

// 활동 시간 표기 — 초 → «1시간 5분» · «12분» · «1분 미만»(0초도 접속 줄이 있으면 1분 미만)
export function useDur(t: (k: string, o?: Record<string, unknown>) => unknown) {
  return (sec: number | null | undefined) => {
    if (sec === null || sec === undefined) return '—';
    const m = Math.floor(sec / 60);
    if (m < 1) return t('usageStats.active.lessMin') as string;
    const h = Math.floor(m / 60);
    return (h ? t('usageStats.active.hm', { h, m: m % 60 }) : t('usageStats.active.m', { m })) as string;
  };
}

// 순차 색(한 색 밝음→진함) — 0 은 바탕 회색
const LO = [204, 251, 241]; const HI = [15, 118, 110];
export function seqColor(v: number, max: number) {
  if (!v || max <= 0) return '#f1f5f9';
  const r = Math.min(1, 0.15 + 0.85 * (v / max));
  const c = LO.map((lo, i) => Math.round(lo + (HI[i] - lo) * r));
  return `rgb(${c.join(',')})`;
}

/** 24칸 시간 띠 — values[0..23] 초 · title 로 칸마다 값 */
export function HourBand({ values, max, label, height = 10 }: { values: number[]; max?: number; label: (h: number, v: number) => string; height?: number }) {
  const top = max ?? Math.max(...values, 0);
  return (
    <Band role="img" aria-label={values.map((v, h) => label(h, v)).join(', ')}>
      {values.map((v, h) => <Cell key={h} $h={height} style={{ background: seqColor(v, top) }} title={label(h, v)} />)}
    </Band>
  );
}
const Band = styled.div`display: grid; grid-template-columns: repeat(24, minmax(0, 1fr)); gap: 1px; min-width: 120px;`;
const Cell = styled.span<{ $h: number }>`height: ${(p) => p.$h}px; border-radius: 2px;`;
