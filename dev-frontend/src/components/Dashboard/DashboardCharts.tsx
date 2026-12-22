// 대시보드 그래프(recharts) — 주간 완료 막대 · 달별 수금 막대 (2026-12-22 · docs/DASHBOARD_ROLE_CHARTS_DESIGN.md)
//   ★ 이 파일은 DashboardChartSlot 이 lazyRetry 로만 부른다. 다른 곳에서 바로 import 하면 recharts 가
//     로그인 첫 화면 묶음에 들어온다. 높이는 부르는 쪽 자리(ChartSlot)가 쥔다 — 늦게 떠도 화면이 밀리지 않게.
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS, GRID, ONE, TIP } from '../Common/chartKit';

export interface BarPoint { key: string; label: string; full: string; value: number }
interface Props {
  points: BarPoint[];
  /** 막대에 올렸을 때 값 표기 */
  format: (v: number) => string;
  /** 왼쪽 눈금 — 건수는 보이고 금액은 숨긴다(값은 툴팁) */
  showY?: boolean;
  ariaLabel: string;
}

export default function DashboardBars({ points, format, showY = false, ariaLabel }: Props) {
  const last = points.length - 1;
  return (
    <div role="img" aria-label={`${ariaLabel} — ${points.map((p) => `${p.full} ${format(p.value)}`).join(', ')}`} style={{ width: '100%', height: '100%' }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={points} margin={{ top: 8, right: 4, bottom: 0, left: showY ? 0 : 4 }} barCategoryGap="20%" accessibilityLayer={false}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} interval={0} />
          <YAxis hide={!showY} width={26} tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
          <Tooltip {...TIP} cursor={{ fill: '#f1f5f9' }} separator=""
            formatter={(v) => [format(Number(v)), '']}
            labelFormatter={(l, payload) => (payload?.[0]?.payload as BarPoint | undefined)?.full ?? l} />
          {/* 마지막 칸은 아직 끝나지 않은 기간 — 옅게 */}
          <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false}>
            {points.map((p, i) => <Cell key={p.key} fill={ONE} fillOpacity={i === last ? 0.55 : 1} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
