// 플랫폼 관리자 > 사용 통계 (2026-12-14, Irene «신규 고객에서 숫자로 … 몇 번 들어왔는지, 실 멤버 초대 중인지, 어떤 메뉴를 썼는지 멤버 기준 …
//   AI 사용도 관련 업무에 연결해서 어떤 비율로»). 설계·정의 docs/ADMIN_USAGE_ANALYTICS_DESIGN.md (Fable 판정이 정본).
//   탭: 워크스페이스(접속·멤버·초대·단계·AI 비율 → 줄을 누르면 멤버별) · 날짜별 접속(사람 × 날짜, 3차) · 메뉴별 사용량(만든 것·손댄 것·쓴 날, 4차) · 흐름(7·14·30일 도달) · AI(영역별 AI 몫·비용).
//   대표·멤버에게는 보이지 않는다(Irene 결정 ②) — 서버 라우트가 platform_admin 만 받는다.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PageShell from '../../components/Layout/PageShell';
import PlanQSelect, { type PlanQSelectOption } from '../../components/Common/PlanQSelect';
import { Tabs, Tab } from '../../components/Common/TabComponents';
import WorkspacesTab from './usageStats/WorkspacesTab';
import FunnelTab from './usageStats/FunnelTab';
import AiTab from './usageStats/AiTab';
import DailyTab from './usageStats/DailyTab';
import MenuVolumeTab from './usageStats/MenuVolumeTab';
import MessengerTab from './usageStats/MessengerTab';
import { SelWrap } from './usageStats/kit';

type TabKey = 'workspaces' | 'daily' | 'menus' | 'funnel' | 'ai' | 'messenger';
const TABS: TabKey[] = ['workspaces', 'daily', 'menus', 'funnel', 'ai', 'messenger'];
// 흐름은 «그 기간에 만들어진 곳» 이라 30일 창이 다 지나려면 기간이 길어야 한다 — 기본을 따로 둔다.
// 1 = «오늘»(서울 날짜 하루) · 날짜별 접속은 칸이 날마다라 60일까지(서버 상한 90).
const DAY_OPTIONS: Record<TabKey, number[]> = { workspaces: [1, 7, 30, 90], daily: [7, 14, 30, 60], menus: [7, 30, 90], funnel: [30, 90, 180, 365], ai: [7, 30, 90], messenger: [30] };
const DEFAULT_DAYS: Record<TabKey, number> = { workspaces: 30, daily: 14, menus: 30, funnel: 90, ai: 30, messenger: 30 };

export default function AdminUsageStatsPage() {
  const { t } = useTranslation('admin');
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab') as TabKey | null;
  const tab: TabKey = raw && TABS.includes(raw) ? raw : 'workspaces';
  const [daysBy, setDaysBy] = useState<Record<TabKey, number>>(DEFAULT_DAYS);
  const [includeExcluded, setIncludeExcluded] = useState(false);
  const days = daysBy[tab];

  const options: PlanQSelectOption[] = DAY_OPTIONS[tab].map((d) => ({ value: String(d), label: (d === 1 ? t('usageStats.todayOption') : t('usageStats.lastDays', { count: d })) as string }));
  const go = (k: TabKey) => {
    const next = new URLSearchParams(params);
    if (k === 'workspaces') next.delete('tab'); else next.set('tab', k);
    setParams(next, { replace: true });
  };

  return (
    <PageShell
      title={t('usageStats.title') as string}
      actions={tab === 'messenger' ? undefined : (   // 메신저 탭은 달 단위(탭 안 이 달/지난 달)
        <SelWrap>
          <PlanQSelect size="sm" isSearchable={false} isClearable={false}
            value={options.find((o) => o.value === String(days))} options={options}
            onChange={(o) => setDaysBy((p) => ({ ...p, [tab]: Number((o as PlanQSelectOption)?.value) || DEFAULT_DAYS[tab] }))} />
        </SelWrap>
      )}
    >
      <Tabs>
        {TABS.map((k) => <Tab key={k} active={tab === k} onClick={() => go(k)}>{t(`usageStats.tab.${k}`)}</Tab>)}
      </Tabs>
      {tab === 'workspaces' && <WorkspacesTab days={days} includeExcluded={includeExcluded} onToggleExcluded={() => setIncludeExcluded((v) => !v)} />}
      {tab === 'daily' && <DailyTab days={days} includeExcluded={includeExcluded} onToggleExcluded={() => setIncludeExcluded((v) => !v)} />}
      {tab === 'menus' && <MenuVolumeTab days={days} includeExcluded={includeExcluded} onToggleExcluded={() => setIncludeExcluded((v) => !v)} />}
      {tab === 'funnel' && <FunnelTab days={days} />}
      {tab === 'ai' && <AiTab days={days} />}
      {tab === 'messenger' && <MessengerTab />}
    </PageShell>
  );
}
