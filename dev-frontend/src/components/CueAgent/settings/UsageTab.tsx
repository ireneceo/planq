/** 사용량 — 이번 달 쓴 양/쓸 수 있는 양 + [충전] · 사람별 · 날짜별. 멤버는 자기 줄만(서버가 그렇게 준다). 충전 창은 공용 TopupDialog. */
import { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import ActionButton from '../../Common/ActionButton';
import EmptyState from '../../Common/EmptyState';
import TopupDialog from '../../Common/TopupDialog';
import { useVisibilityRefresh } from '../../../hooks/useVisibilityRefresh';
import { canPurchaseInApp } from '../../../utils/purchase';
import { cueAgentAdminApi, type CueUsage } from '../../../services/cueAgentAdmin';
import { useCueT, won } from '../common';
import { Bar, Card, Fill, H, Hint } from './shell';

const shift = (ym: string, d: number) => { const [y, m] = ym.split('-').map(Number); const x = new Date(Date.UTC(y, m - 1 + d, 1)); return x.toISOString().slice(0, 7); };

export default function UsageTab({ biz, manager, tick }: { biz: number; manager: boolean; tick: number }) {
  const { t } = useCueT();
  const [month, setMonth] = useState<string | undefined>(undefined);
  const [thisMonth, setThisMonth] = useState<string | null>(null);
  const [data, setData] = useState<CueUsage | null>(null);
  const [failed, setFailed] = useState(false);
  const [topup, setTopup] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const my = (seq.current += 1);
    try { const r = await cueAgentAdminApi.usage(biz, month); if (my !== seq.current) return; setData(r); setFailed(false); if (!month) setThisMonth(r.month); }
    catch { if (my === seq.current) setFailed(true); }
  }, [biz, month]);
  useEffect(() => { void load(); }, [load, tick]);
  useVisibilityRefresh(load);

  if (!data) return <Card>{failed ? <EmptyState size="sm" title={t('set.loadFail')} ctaLabel={t('set.retry')} onCta={() => void load()} /> : <Hint aria-busy="true">…</Hint>}</Card>;
  const p = data.pool;
  const pct = p && p.limit_won > 0 ? Math.min(100, Math.round((p.used_won / p.limit_won) * 100)) : p && p.used_won > 0 ? 100 : 0;
  const total = data.members.reduce((a, m) => a + m.used_won, 0) + data.former_members_won;
  const people = [...data.members].sort((a, b) => Number(b.state === 'enabled') - Number(a.state === 'enabled') || b.used_won - a.used_won);   // 쓰는 사람 먼저
  const max = Math.max(1, ...data.days.map((d) => d.used_won));
  const isNow = !thisMonth || data.month === thisMonth;
  const cur = data.month;
  return (
    <>
      <Card data-testid="cue-usage">
        <Head>
          <H style={{ margin: 0 }}>{isNow ? t('set.monthUsed') : cur}</H>
          <Nav>
            <NavBtn type="button" aria-label={t('set.prevMonth')} onClick={() => setMonth(shift(cur, -1))}>‹</NavBtn>
            <span>{cur}</span>
            <NavBtn type="button" aria-label={t('set.nextMonth')} disabled={isNow} onClick={() => { const n = shift(cur, 1); setMonth(n === thisMonth ? undefined : n); }}>›</NavBtn>
          </Nav>
        </Head>
        {p && data.key_mode !== 'workspace' ? (
          <>
            <Big data-testid="cue-usage-pool">{t('set.monthOf', { used: won(p.used_won), limit: won(p.limit_won) })}</Big>
            <Bar role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t('set.monthUsed')}><Fill $pct={pct} /></Bar>
            <Foot>
              <Hint>{t('set.left', { won: won(p.left_won) })}{p.approx_jobs != null ? ` · ${t('set.approx', { n: p.approx_jobs })}` : ''}{p.cap_won != null ? ` · ${t('set.capLine', { won: won(p.cap_won) })}` : ''} · {t('set.refill')}</Hint>
              {manager && canPurchaseInApp() && <ActionButton tone="primary" size="sm" data-testid="cue-usage-topup" onClick={() => { setMsg(null); setTopup(true); }}>{t('set.topUp')}</ActionButton>}
            </Foot>
            {manager && <Hint>{t('set.included')}</Hint>}
          </>
        ) : (
          <><Big data-testid="cue-usage-total">{won(total)}</Big>{data.key_mode === 'workspace' && <Hint>{t('set.keyMode')}</Hint>}</>
        )}
        {msg && <Hint role="status" style={{ marginTop: 8, color: '#0F766E' }}>{msg}</Hint>}
      </Card>

      <Card>
        <H>{t('set.byPerson')}</H>
        <Scroll>
          <Table data-testid="cue-usage-members">
            <thead><tr><th scope="col">{t('set.colName')}</th><th scope="col">{t('set.colUsed')}</th><th scope="col">{t('set.colJobs')}</th><th scope="col">{t('set.colDaily')}</th><th scope="col">{t('set.colOn')}</th></tr></thead>
            <tbody>
              {people.map((m) => (
                <tr key={m.user_id}><th scope="row">{m.name}</th><td>{won(m.used_won)}</td><td>{m.jobs}</td><td>{m.state === 'enabled' && m.daily_cap_won != null ? won(m.daily_cap_won) : '—'}</td><td>{t(m.state === 'enabled' ? 'set.on' : 'set.off')}</td></tr>
              ))}
              {data.former_members_won > 0 && <tr><th scope="row">{t('set.former')}</th><td>{won(data.former_members_won)}</td><td>—</td><td>—</td><td>—</td></tr>}
            </tbody>
          </Table>
        </Scroll>
        {total > (p?.used_won ?? total) && data.key_mode !== 'workspace' && <Hint style={{ marginTop: 8 }}>{t('set.usedNote')}</Hint>}
      </Card>

      <Card>
        <H>{t('set.byDay')}</H>
        {data.days.length === 0 ? <Hint>{t('set.noUse')}</Hint> : (
          <Days data-testid="cue-usage-days">
            {data.days.map((d) => <li key={d.day}><span>{d.day.slice(5).replace('-', '/')}</span><Track><DayFill style={{ width: `${Math.max(2, (d.used_won / max) * 100)}%` }} /></Track><b>{won(d.used_won)}</b></li>)}
          </Days>
        )}
      </Card>
      {topup && <TopupDialog businessId={biz} kind="agent" onClose={() => setTopup(false)} onDone={(m) => { setTopup(false); setMsg(m); void load(); }} />}
    </>
  );
}
const Head = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px;`;
const Nav = styled.div`display: flex; align-items: center; gap: 4px; font-size: 0.8125rem; color: #475569; font-variant-numeric: tabular-nums;`;
const NavBtn = styled.button`
  width: 32px; height: 32px; border: 1px solid #E2E8F0; border-radius: 8px; background: #FFFFFF; color: #334155; font-size: 1rem; cursor: pointer;
  &:disabled { color: #CBD5E1; cursor: default; } &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 1px; }
  @media (max-width: 640px) { width: 44px; height: 44px; }
`;
const Big = styled.div`font-size: 1.25rem; font-weight: 700; color: #0F172A; font-variant-numeric: tabular-nums;`;
const Foot = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;`;
const Scroll = styled.div`overflow-x: auto; margin-top: 8px;`;
const Table = styled.table`
  width: 100%; border-collapse: collapse; font-size: 0.8125rem; color: #0F172A; font-variant-numeric: tabular-nums;
  th, td { padding: 10px 8px; text-align: right; white-space: nowrap; border-bottom: 1px solid #F1F5F9; font-weight: 500; }
  th:first-child { text-align: left; padding-left: 0; white-space: normal; overflow-wrap: anywhere; min-width: 72px; } thead th { font-size: 0.75rem; color: #64748B; }
  td:last-child, th:last-child { padding-right: 0; }
`;
const Days = styled.ul`
  list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; font-size: 0.75rem; color: #64748B;
  li { display: grid; grid-template-columns: 44px 1fr 72px; align-items: center; gap: 8px; } b { text-align: right; font-weight: 600; color: #0F172A; font-variant-numeric: tabular-nums; }
`;
const Track = styled.span`height: 8px; border-radius: 4px; background: #F1F5F9; overflow: hidden;`;
const DayFill = styled.span`display: block; height: 100%; border-radius: 4px; background: #14B8A6;`;
