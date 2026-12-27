/**
 * 설정 › Cue 에이전트 (`/business/settings/cue-agent` · docs/cue-agent/STAGE6_DESIGN.md §5-2·§5-3)
 *   아직 안 켰으면: 대표·관리자 = 마법사, 멤버 = 까닭 + [관리자에게 사용 요청].
 *   켠 뒤: 사용량(멤버는 자기 줄) · 쓸 사람·한도 · 기록 — 뒤 둘은 대표·관리자만. 어느 탭인지는 주소 `?tab=`.
 * ★ 에이전트가 켜진 워크스페이스에서만 실린다(lazy.tsx).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import ActionButton from '../../Common/ActionButton';
import EmptyState from '../../Common/EmptyState';
import { SegmentedToggle, SegmentedBtn } from '../../Common/segmentedToggle';
import { useCueAgentMe } from '../../../hooks/useCueAgentMe';
import { useCueAgentJobs } from '../../../hooks/useCueAgentJobs';
import { cueAgentAdminApi, type CueSettings } from '../../../services/cueAgentAdmin';
import { useCueT, errorText } from '../common';
import { Card, Desc, H, Hint } from './shell';
import Wizard from './Wizard';
import MembersTab from './MembersTab';
import UsageTab from './UsageTab';
import LogTab from './LogTab';
import CueLauncherSection from '../CueLauncherSection';

const TABS = ['usage', 'members', 'log'] as const;
type Tab = typeof TABS[number];

export default function CueAgentSettings({ businessId }: { businessId: number }) {
  const { t, ready } = useCueT();
  const { search, pathname } = useLocation();
  const navigate = useNavigate();
  const snap = useCueAgentJobs(businessId);
  const { me, error, reload } = useCueAgentMe(businessId, snap.tick);
  const [data, setData] = useState<CueSettings | null>(null);
  const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState<string | null>(null);
  const seq = useRef(0);
  const manager = !!me?.can_manage;
  const load = useCallback(async () => {
    const my = (seq.current += 1);
    try { const r = await cueAgentAdminApi.settings(businessId); if (my === seq.current) { setData(r); setFailed(false); } } catch { if (my === seq.current) setFailed(true); }
  }, [businessId]);
  useEffect(() => { if (manager) void load(); }, [manager, load]);

  const sp = new URLSearchParams(search);
  const want = sp.get('tab') as Tab | null;
  const tab: Tab = manager && want && TABS.includes(want) ? want : 'usage';
  const go = (k: Tab) => navigate(`${pathname}?tab=${k}`, { replace: true });

  if (!ready) return null;
  if ((error && !me) || (failed && !data)) return <Card><EmptyState size="sm" title={t('set.loadFail')} ctaLabel={t('set.retry')} onCta={() => { void reload(); if (manager) void load(); }} /></Card>;
  if (!me || (manager && !data)) return <Card><Hint aria-busy="true">…</Hint></Card>;

  if (!me.setup_done || (!manager && me.state !== 'enabled')) {
    if (manager && data) return <><Card><H>{t('name')}</H><Desc style={{ margin: 0 }}>{t('set.intro')}</Desc></Card><Wizard biz={businessId} data={data} onReload={load} onDone={async () => { await Promise.all([load(), reload()]); go('usage'); }} /></>;
    return (
      <Card data-testid="cue-ask-access">
        <H>{t('name')}</H>
        <Desc>{t('set.intro')}</Desc>
        <Desc>{t(me.setup_done ? 'set.memberOff' : 'error.agent_setup_required')}</Desc>
        <ActionButton tone="primary" size="md" disabled={!!asked} data-testid="cue-ask-access-btn"
          onClick={async () => { try { const r = await cueAgentAdminApi.requestAccess(businessId); setAsked(t(r.already_today ? 'handoff.requestedToday' : 'handoff.requested')); } catch (e) { setAsked(errorText(t, e)); void reload(); } }}>
          {asked || t('handoff.request')}
        </ActionButton>
      </Card>
    );
  }
  return (
    <div data-testid="cue-agent-settings">
      {manager && (
        <SegmentedToggle role="tablist" style={{ marginBottom: 16 }}>
          {TABS.map((k) => <SegmentedBtn key={k} type="button" role="tab" aria-selected={tab === k} $active={tab === k} data-testid={`cue-tab-${k}`} onClick={() => go(k)}>{t(`set.tab.${k}`)}</SegmentedBtn>)}
        </SegmentedToggle>
      )}
      {tab === 'usage' && <UsageTab biz={businessId} manager={manager} tick={snap.tick} />}
      {/* PC 프로그램이 «설정 › Cue 에이전트 › PC 프로그램» 에서 코드를 받으라고 안내한다 — 이 자리를 없애려면 cue-launcher 문구도 같이 */}
      {tab === 'usage' && me.can_run && <Card><CueLauncherSection biz={businessId} /></Card>}
      {tab === 'members' && data && <MembersTab biz={businessId} data={data} focusUserId={Number(sp.get('member')) || null} onReload={async () => { await Promise.all([load(), reload()]); }} />}
      {tab === 'log' && data && <LogTab biz={businessId} members={data.members} />}
    </div>
  );
}
