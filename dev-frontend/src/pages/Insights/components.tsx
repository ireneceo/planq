// Insights 통계 탭들의 공통 styled 컴포넌트.
import React from 'react';
import styled from 'styled-components';
import i18n from '../../i18n';

// 인사이트 박스 — 가로 풀폭 1col, 안에서 가로 inline (제목 · 값 · 힌트 · 액션)
// 좌우 여백 최소화 (Irene 피드백 2026-04-30)
export const InsightRow = styled.div`
  display: flex; flex-direction: column; gap: 8px; margin-bottom: 24px;
`;

export const InsightCard = styled.div<{ $severity: string; $clickable?: boolean }>`
  display: flex; align-items: stretch;
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 10px;
  overflow: hidden; min-height: 56px;
  ${(p) => p.$clickable && 'cursor: pointer; &:hover { border-color: #14B8A6; box-shadow: 0 2px 8px rgba(20,184,166,0.08); }'}
`;

export const InsightStripe = styled.div<{ $severity: string }>`
  width: 4px; flex-shrink: 0;
  background: ${(p) =>
    p.$severity === 'urgent' ? '#EF4444' :
    p.$severity === 'warning' ? '#F59E0B' :
    '#14B8A6'};
`;

export const InsightBody = styled.div`
  flex: 1; min-width: 0;
  display: flex; align-items: center; gap: 12px;
  padding: 10px 16px;
  flex-wrap: wrap;
  /* 폰 — 여러 줄로 흐르는 편이 자연스럽다(가운데 정렬이면 줄마다 들쭉날쭉) */
  @media (max-width: 640px) {
    align-items: flex-start;
    gap: 4px 10px;
    padding: 10px 12px;
  }
`;
export const InsightTitle = styled.div`
  font-size: 0.75rem; font-weight: 700; color: #64748B;
  text-transform: uppercase; letter-spacing: 0.3px;
  flex-shrink: 0;
`;
export const InsightValue = styled.div`
  font-size: 0.875rem; font-weight: 700; color: #0F172A;
  /* 운영 #395 — 값 자리에 숫자가 아니라 문장이 오는 인사이트가 있다("프로젝트 수금·비용 기록 후 표시").
     flex-shrink:0 이면 그 문장이 폭을 통째로 차지해 뒤의 힌트가 몇 px 로 찌그러진다.
     줄어들 수 있게 두되(0 1 auto) 줄바꿈은 허용한다 — 숫자 값은 짧아서 종전과 동일하게 보인다. */
  flex: 0 1 auto; min-width: 0;
  overflow-wrap: anywhere;
`;
export const InsightHint = styled.div`
  font-size: 0.75rem; color: #64748B; line-height: 1.4;
  /* ★ flex: 1 은 basis 0 이라 **남은 공간이 몇 px 이든 거기에 들어간다** — 그래서 폰에서
     "청구서·비용 입력하시면 분석 시작" 이 23px 폭에 한 글자씩 세로로 쌓였다(실측 23×134).
     basis 를 주면 그만큼 못 받을 때 wrap 이 발동해 **다음 줄로 내려간다**(부모가 flex-wrap: wrap).
     대상은 :first-child 같은 위치가 아니라 역할로 지목한다 — memory flex_wrap_basis_not_content. */
  flex: 1 1 200px; min-width: 160px;
`;
export const InsightAction = styled.div`
  font-size: 0.75rem; font-weight: 600; color: #0F766E;
  flex-shrink: 0; margin-left: auto;
`;

const KpiGridBase = styled.div<{ $cols: number; $span: number; $cols3: number; $span3: number; $span2: number }>`
  /* minmax(0,1fr): 트랙이 콘텐츠보다 못 줄어 가로 오버플로우 나던 것 차단 (긴 문구 대응) */
  display: grid; grid-template-columns: repeat(${(p) => p.$cols}, minmax(0, 1fr)); gap: 12px; margin-bottom: 28px;
  /* 마지막 줄에 한두 장만 남으면 **남은 칸을 채운다.** 빈 칸을 남기면 그것이 바로
     "1행 6개, 2행 1개" 로 보이던 그 모양이다(Irene 2026-09-10). */
  & > *:last-child { grid-column: span ${(p) => p.$span}; }
  /* 좁은 데스크탑 — 4열이면 카드가 127px 까지 줄어 금액이 카드를 넘친다(실측 1025px).
     열을 3으로 줄이고 마지막 줄은 다시 채운다. */
  @media (max-width: 1320px) {
    grid-template-columns: repeat(${(p) => p.$cols3}, minmax(0, 1fr));
    & > *:last-child { grid-column: span ${(p) => p.$span3}; }
  }
  @media (max-width: 1024px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    & > *:last-child { grid-column: span ${(p) => p.$span2}; }
  }
`;

/**
 * 카드 수에 맞는 **균형 잡힌 열 수**. 한 행 상한은 폭에 따라 4 또는 3이다.
 *
 * ★ 2026-09-10 (Irene): "개요페이지에 위에 카드형 통계가 1행은 6개, 2행은 1개 있는 것처럼
 *   엉망인 ui/ux 없게 해주고. 숫자 다 잘리게 6개나 넣지 말고 가로사이즈에 맞게 갯수 맞춰."
 *   실측(1440px): 개요 [6+1] · 팀 [6+2]. 열 수가 **6 고정**이라 카드 수와 무관했고,
 *   6열이면 카드 폭이 190px 로 좁아 금액이 두 줄로 접혔다.
 *   → 행 수를 먼저 정하고(ceil(n/상한)) 그 행에 고르게 나눈다: 6→3+3 · 7→4+3 · 8→4+4 · 5→3+2.
 *   호출부는 아무것도 안 넘긴다 — 카드 수를 화면이 세면 두 곳이 갈라질 일이 없다.
 */
function balancedCols(n: number, maxPerRow: number): number {
  if (n <= 1) return 1;
  const rows = Math.ceil(n / maxPerRow);
  return Math.min(n, Math.ceil(n / rows));
}
/** 마지막 카드가 남은 칸까지 차지할 폭 (딱 떨어지면 1) */
function lastSpan(n: number, cols: number): number {
  if (cols <= 1) return 1;
  const rest = n % cols;
  return rest === 0 ? 1 : cols - rest + 1;
}

export const KpiGrid: React.FC<{ children?: React.ReactNode; $cols?: number }> = ({ children, $cols }) => {
  const n = React.Children.toArray(children).filter(Boolean).length;
  const cols = $cols || balancedCols(n, 4);
  const cols3 = Math.min(cols, balancedCols(n, 3));
  return (
    <KpiGridBase
      $cols={cols} $span={lastSpan(n, cols)}
      $cols3={cols3} $span3={lastSpan(n, cols3)}
      $span2={lastSpan(n, 2)}
    >{children}</KpiGridBase>
  );
};

// data-kpi-card — 검사기가 **코드와 같은 렌즈로** 집기 위한 표식.
//   구조 휴리스틱(자식 수·높이 범위)으로 잡으면 엉뚱한 요소를 재고, 그러면 모든 뷰포트에서
//   같은 값이 나와도 이상한 줄 모른다(2026-09-10 실제로 1680px 에서도 114px 이 나왔다).
export const KpiCard = styled.div.attrs({ 'data-kpi-card': '' } as Record<string, string>)`
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px;
  padding: 16px; display: flex; flex-direction: column; gap: 4px;
  min-width: 0;  /* grid child 가 콘텐츠 min-size 밑으로 줄 수 있게 (오버플로우 차단) */
`;

export const KpiLabel = styled.div`font-size: 0.6875rem; font-weight: 700; color: #64748B; text-transform: uppercase; letter-spacing: 0.4px; word-break: keep-all;`;
/* 숫자는 **접지도 자르지도 않는다** — 폭이 좁으면 글자 크기가 줄어든다.
   (Irene 2026-09-10: "숫자 다 잘리게 6개나 넣지 말고". 접히면 금액이 두 줄로 쪼개져 읽기 어렵고,
    ellipsis 로 자르면 값이 거짓이 된다. tabular-nums 로 자리도 고정한다.) */
export const KpiValueBig = styled.div`
  font-size: clamp(1.125rem, 1.35vw, 1.5rem); font-weight: 700; color: #0F172A; line-height: 1.15;
  white-space: nowrap; font-variant-numeric: tabular-nums; letter-spacing: -0.3px;
`;
export const KpiHint = styled.div`font-size: 0.6875rem; color: #94A3B8;`;

export const SectionLabel = styled.h2`
  font-size: 0.75rem; font-weight: 700; color: #64748B;
  text-transform: uppercase; letter-spacing: 0.4px; margin: 0 0 8px;
`;

export const ChartCard = styled.div`
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px;
  padding: 16px; min-height: 200px;
`;

export const ChartEmpty = styled.div`
  display: flex; align-items: center; justify-content: center;
  min-height: 240px; color: #94A3B8; font-size: 0.8125rem; text-align: center; padding: 16px;
`;

export const TableWrap = styled.div`
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px;
  overflow-x: auto;
`;

export const Table = styled.table`width: 100%; border-collapse: collapse; font-size: 0.8125rem;`;
export const Tr = styled.tr<{ $clickable?: boolean }>`
  border-bottom: 1px solid #F1F5F9;
  ${(p) => p.$clickable && 'cursor: pointer; &:hover { background: #F8FAFC; }'}
  &:last-child { border-bottom: none; }
`;
export const Th = styled.th<{ $num?: boolean }>`
  text-align: ${(p) => (p.$num ? 'right' : 'left')};
  padding: 10px 14px; background: #F8FAFC;
  font-size: 0.6875rem; font-weight: 700; color: #64748B; text-transform: uppercase; letter-spacing: 0.3px;
  white-space: nowrap;  /* 좁으면 표가 옆으로 굴러간다(TableWrap) — 머리글이 한 글자씩 서지 않게 */
`;
export const Td = styled.td<{ $num?: boolean }>`
  padding: 12px 14px; color: #0F172A;
  text-align: ${(p) => (p.$num ? 'right' : 'left')};
  ${(p) => p.$num && 'font-variant-numeric: tabular-nums;'}
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 280px;
`;

export const SkeletonGrid = styled.div`
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px;
  @media (max-width: 1024px) { grid-template-columns: 1fr; }
`;
export const SkeletonCard = styled.div`
  height: 120px; background: #F1F5F9; border-radius: 12px;
  animation: pulse 1.6s ease-in-out infinite;
  @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
`;

export const ErrorBanner = styled.div`
  padding: 12px 16px; background: #FEE2E2; border: 1px solid #FECACA;
  color: #991B1B; border-radius: 10px; font-size: 0.8125rem; margin-bottom: 16px;
`;

export const SectionRow = styled.div`
  display: flex; align-items: center; justify-content: space-between;
  margin: 0 0 8px 0;
`;

export const DownloadBtn = styled.button`
  display: inline-flex; align-items: center; gap: 6px;
  padding: 6px 12px; background: #FFFFFF; color: #0F766E;
  border: 1px solid #CBD5E1; border-radius: 8px;
  font-size: 0.75rem; font-weight: 600; cursor: pointer;
  transition: all 0.15s;
  &:hover:not(:disabled) { border-color: #0F766E; background: #F0FDFA; }
  &:disabled { color: #94A3B8; cursor: not-allowed; }
  &:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.3); }
`;

export const DownloadIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </svg>
);

// helpers
// 운영 #393 — "매출이 딱 제대로된 숫자가 아니고 올림이 되는 것 같아. 정확히 표시되는지 확인해."
//   맞다. 옛 구현은 만원 단위로 **반올림**했다: 434,000원 → "43만원"(4,000원 증발),
//   125,000,000원 → "1.3억원". 돈은 요약해서 보여줄 값이 아니다 — 사용자가 장부와 대조하는 숫자다.
//   축약이 필요한 자리가 생기면 compact 를 명시적으로 켤 것(기본은 언제나 정확값).
// ★ '원' 은 한국어 단어다 — 영어로 보는 사용자에게는 통화 기호로 쓴다(₩1,234,567).
//   실측(2026-09-10): 언어를 en 으로 바꿔도 KPI 가 "0원" 으로 남아, 바로 위 인사이트 카드만
//   영어이고 그 아래 숫자는 한국어인 화면이 됐다. 억/만원 축약도 같은 이유로 ko 에서만 쓴다.
const isEn = () => (i18n.language || 'ko').slice(0, 2) === 'en';

export const fmtKRW = (v: number | null | undefined, opts?: { compact?: boolean }): string => {
  if (v == null || isNaN(v)) return '—';
  if (isEn()) {
    // en 은 축약하지 않는다 — '억/만' 은 번역할 단위가 아니라 세는 방식 자체가 다르다
    return `₩${Math.round(v).toLocaleString('en-US')}`;
  }
  if (opts?.compact) {
    if (Math.abs(v) >= 100000000) return `${(v / 100000000).toFixed(1)}억원`;
    if (Math.abs(v) >= 10000) return `${(v / 10000).toFixed(0)}만원`;
  }
  return `${Math.round(v).toLocaleString()}원`;
};

export const fmtNum = (v: number | null | undefined, suffix = ''): string => {
  if (v == null || isNaN(v)) return '—';
  return v.toLocaleString() + suffix;
};

export const fmtPct = (v: number | null | undefined, opts?: { signed?: boolean }): string => {
  if (v == null || isNaN(v)) return '—';
  const s = v.toFixed(1) + '%';
  return opts?.signed && v > 0 ? '+' + s : s;
};

// ── 다통화 표시 ──
// 홈 통화(KRW)는 기존 fmtKRW 축약(억/만원)을 그대로 유지 → all-KRW 워크스페이스 렌더 동일(회귀 0).
// 외화는 통화 기호 + 통화별 소수 자릿수(KRW/JPY 0, USD/EUR/CNY 2)로 표기.
const CUR_SYMBOL: Record<string, string> = { KRW: '₩', USD: '$', EUR: '€', JPY: '¥', CNY: '¥' };
const CUR_DECIMALS: Record<string, number> = { KRW: 0, JPY: 0, USD: 2, EUR: 2, CNY: 2 };

export const fmtMoney = (v: number | null | undefined, currency = 'KRW'): string => {
  if (v == null || isNaN(v)) return '—';
  const cur = currency || 'KRW';
  if (cur === 'KRW') return fmtKRW(v); // 홈=KRW 는 기존 축약 그대로 → all-KRW 렌더 동일(회귀 0)
  const dec = CUR_DECIMALS[cur] ?? 2;
  const sym = CUR_SYMBOL[cur] || `${cur} `;
  return sym + v.toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec });
};

// 그래프 세로축 전용 금액. 컴퓨터·태블릿은 정확값 그대로(축 폭은 YAxis width="auto" 가 글자에 맞춘다).
//   폰은 «16,000,000원» 이 그래프 폭의 1/4 을 먹어 줄여 쓴다 — 눈금 값이 바뀌지 않게 소수 3자리까지 남긴다
//   (fmtKRW compact 는 25,000 → «3만원» 처럼 반올림해 값을 바꾼다 — 운영 #393). 정확한 금액은 툴팁·표에 있다.
export const fmtMoneyAxis = (v: number, currency = 'KRW', short = false): string => {
  if (!short) return fmtMoney(v, currency);
  const cur = currency || 'KRW';
  const en = isEn();
  const num = new Intl.NumberFormat(en ? 'en' : 'ko', { notation: 'compact', minimumFractionDigits: 0, maximumFractionDigits: 3 }).format(Math.abs(v));
  const sign = v < 0 ? '-' : '';
  if (cur === 'KRW' && !en) return sign + fmtKRW(0).replace('0', num);   // 단위 글자는 fmtKRW 한 곳
  return `${sign}${CUR_SYMBOL[cur] || `${cur} `}${num}`;
};

const BreakdownRow = styled.div`
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 8px;
`;
const BreakdownLabel = styled.span`
  font-size: 0.6875rem; font-weight: 500; color: #94A3B8;
`;
const BreakdownChip = styled.span`
  display: inline-flex; align-items: center; padding: 2px 8px;
  font-size: 0.75rem; font-weight: 600; color: #334155;
  background: #F1F5F9; border: 1px solid #E2E8F0; border-radius: 16px;
`;

// 외화 존재 시 항상 렌더(선택 아님, Fable 필수조건). map 이 비면 null. label 은 호출부에서 t() 전달.
export const CurrencyBreakdown = ({ map, label }: { map?: Record<string, number> | null; label?: string }) => {
  if (!map || Object.keys(map).length === 0) return null;
  return (
    <BreakdownRow>
      {label ? <BreakdownLabel>{label}</BreakdownLabel> : null}
      {Object.entries(map).map(([cur, val]) => (
        <BreakdownChip key={cur}>{fmtMoney(val, cur)}</BreakdownChip>
      ))}
    </BreakdownRow>
  );
};

// P&L 표/버블에서 외화 매출이 있는 행 표시 — revenue 0 으로 조용히 사라지는 오정보 차단.
// 운영 #211 — 인건비가 불완전한 행 표시(단가 미입력 멤버의 시간이 빠짐).
//   숫자만 보면 "비용이 적다 = 이익이 크다" 로 오독한다. 그 옆에서 사실을 말해야 한다.
export const PartialBadge = styled.span`
  display: inline-flex; align-items: center; padding: 1px 6px; margin-left: 6px;
  font-size: 0.625rem; font-weight: 600; color: #B45309;
  background: #FFFBEB; border: 1px solid #FDE68A; border-radius: 10px;
  vertical-align: middle; cursor: help;
`;
export const ForeignBadge = styled.span`
  display: inline-flex; align-items: center; padding: 1px 6px; margin-left: 6px;
  font-size: 0.625rem; font-weight: 600; color: #F43F5E;
  background: #FFF1F2; border: 1px solid #FECDD3; border-radius: 10px;
  vertical-align: middle;
`;
