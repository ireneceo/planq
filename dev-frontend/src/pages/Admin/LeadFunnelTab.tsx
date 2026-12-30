// 관리자 «유입 › 깔때기» — 방문 → 상담 신청 → 상담 완료 → 가입 → 첫 부탁 → 2주째 → 유료 (docs/START_CALL_DESIGN.md C).
//   숫자·정의·권고 문장은 서버 services/leadFunnel 한 곳. 월요일 요약 메일과 같은 값이다.
import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { apiFetch } from '../../contexts/AuthContext';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { mapApiError } from '../../utils/apiError';
import { StartCallEngineNote } from './AdminStartCallPanel';

interface Step { n: number; base: number; open: number; rate: number | null }
interface Path { signups: number; called: number; first_request: Step; week2: Step; paid: Step }
interface Slice {
  from: string; to: string; visits: number; start_call_views: number;
  requests: { n: number; slot: number; request: number; app: number; signed_up: number };
  call_done: Step; call: Path; direct: Path;
}
interface Pair { step: string; front: number; back: number; lost: number; held: boolean }
interface Advice { ko: string; en: string }
interface Funnel {
  weeks: Slice[]; cumulative: Slice;
  channels: { from: string; visitor_days: number; rows: { group: string; visits: number; requests: number; signups: number; first_request: number; paid: number }[] };
  blocked: { key: string; advice: Advice; pairs: Pair[] }; no_leads: Advice | null;
  pending: { unhandled: number; waiting: number }; paid_mature_days: number;
}

const LeadFunnelTab: React.FC = () => {
  const { t, i18n } = useTranslation('admin');
  const { t: tErr } = useTranslation('errors');
  const T = (k: string, o?: Record<string, unknown>) => t(`landingVisits.funnel.${k}`, o) as string;
  const [data, setData] = useState<Funnel | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const r = await apiFetch('/api/landing-visits/admin/funnel');
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) throw new Error(j?.message || `HTTP ${r.status}`);
      setData(j.data); setErr(null);
    } catch (e) { setErr(mapApiError(e, tErr)); }
  }, [tErr]);
  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });

  if (!data) return err ? <Err role="alert">{err}</Err> : <Dim>{t('landingVisits.loading')}</Dim>;
  const say = (a: Advice) => (i18n.language?.startsWith('en') ? a.en : a.ko);
  // 분모가 있는 단계 — «완료 / 대상», 비율은 분모 10 이상만. 창이 안 끝난 곳만 있으면 «집계 중».
  const cell = (s: Step) => (s.base === 0 ? (s.open > 0 ? <Soft>{T('open')}</Soft> : '0') : <>{s.n}<Soft> / {s.base}{s.rate !== null ? ` · ${s.rate}%` : ''}</Soft></>);
  const cols = [...data.weeks.slice(-4), data.cumulative];
  const rows: { key: string; head?: boolean; render: (s: Slice) => React.ReactNode }[] = [
    { key: 'visits', render: (s) => s.visits.toLocaleString() },
    { key: 'startCallViews', render: (s) => s.start_call_views.toLocaleString() },
    { key: 'requests', render: (s) => <>{s.requests.n}{s.requests.n > 0 && <Soft> {T('requestSplit', { slot: s.requests.slot, request: s.requests.request })}</Soft>}</> },
    { key: 'callDone', render: (s) => cell(s.call_done) },
    { key: 'pathCall', head: true, render: () => null },
    { key: 'signups', render: (s) => s.call.signups },
    { key: 'firstRequest', render: (s) => cell(s.call.first_request) },
    { key: 'week2', render: (s) => cell(s.call.week2) },
    { key: 'paid', render: (s) => cell(s.call.paid) },
    { key: 'pathDirect', head: true, render: () => null },
    { key: 'signups', render: (s) => <>{s.direct.signups}{s.direct.called > 0 && <Soft> {T('called', { count: s.direct.called })}</Soft>}</> },
    { key: 'firstRequest', render: (s) => cell(s.direct.first_request) },
    { key: 'week2', render: (s) => cell(s.direct.week2) },
    { key: 'paid', render: (s) => cell(s.direct.paid) },
  ];
  const stuck = data.blocked.pairs.find((p) => p.step === data.blocked.key);
  const short = (d: string) => d.slice(5).replace('-', '/');

  return (
    <div data-testid="lead-funnel">
      <Note>{T('note', { days: data.paid_mature_days })}</Note>
      {err && <Err role="alert">{err}</Err>}
      <StartCallEngineNote />
      <Card data-testid="funnel-stuck">
        <CardTitle>{T('stuckTitle')}</CardTitle>
        <Stuck>{stuck ? T(`pair.${stuck.step}`) : T(`stuck.${data.blocked.key}`)}</Stuck>
        {stuck && <Line>{T('lost', { front: stuck.front, lost: stuck.lost })}</Line>}
        <Line>{say(data.blocked.advice)}</Line>
        {data.no_leads && <Line $warn data-testid="funnel-noleads"><b>{T('noLeads')}</b> {say(data.no_leads)}</Line>}
        <Line>
          {T('pending', { unhandled: data.pending.unhandled, waiting: data.pending.waiting })}{' '}
          {(data.pending.unhandled > 0 || data.pending.waiting > 0) && <Link to="/admin/inquiries?kind=onboarding_call">{T('openInbox')}</Link>}
        </Line>
      </Card>

      <Card>
        <CardTitle>{T('weekly')}</CardTitle>
        <Scroll>
          <Grid data-testid="funnel-weeks">
            <thead><tr><th scope="col">{T('step')}</th>{cols.map((c, i) => (
              <th scope="col" key={c.from + i}>{i === cols.length - 1 ? T('cumulative', { from: short(c.from) }) : i === cols.length - 2 ? T('thisWeek') : `${short(c.from)}~${short(c.to)}`}</th>
            ))}</tr></thead>
            <tbody>{rows.map((r, i) => (r.head
              ? <tr key={i}><HeadCell colSpan={cols.length + 1} scope="colgroup">{T(`row.${r.key}`)}</HeadCell></tr>
              : <tr key={i}><th scope="row">{T(`row.${r.key}`)}</th>{cols.map((c, k) => <td key={k}>{r.render(c)}</td>)}</tr>))}</tbody>
          </Grid>
        </Scroll>
      </Card>

      <Card>
        <CardTitle>{T('pairs')}</CardTitle>
        <Scroll>
          <Grid>
            <thead><tr><th scope="col">{T('step')}</th><th scope="col">{T('front')}</th><th scope="col">{T('back')}</th><th scope="col">{T('lostCol')}</th></tr></thead>
            <tbody>{data.blocked.pairs.map((p) => (
              <tr key={p.step}><th scope="row">{T(`pair.${p.step}`)}</th><td>{p.front}</td><td>{p.back}</td><td>{p.held ? <Soft>{T('held')}</Soft> : p.lost}</td></tr>
            ))}</tbody>
          </Grid>
        </Scroll>
      </Card>

      <Card>
        <CardTitle>{T('channels', { from: short(data.channels.from) })}</CardTitle>
        <Scroll>
          <Grid data-testid="funnel-channels">
            <thead><tr><th scope="col">{T('channel')}</th>{['visits', 'requests', 'signups', 'firstRequest', 'paid'].map((k) => <th scope="col" key={k}>{T(`row.${k}`)}</th>)}</tr></thead>
            <tbody>{data.channels.rows.map((c) => (
              <tr key={c.group}><th scope="row">{T(`group.${c.group}`)}</th><td>{c.visits.toLocaleString()}</td><td>{c.requests}</td><td>{c.signups}</td><td>{c.first_request}</td><td>{c.paid}</td></tr>
            ))}</tbody>
          </Grid>
        </Scroll>
        <Note>{T('channelNote', { count: data.channels.visitor_days })}</Note>
      </Card>
    </div>
  );
};
export default LeadFunnelTab;

const Card = styled.section`background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px; padding: 14px 16px; margin-bottom: 14px; min-width: 0;`;
const CardTitle = styled.h3`margin: 0 0 8px; font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
const Stuck = styled.div`font-size: 1.125rem; font-weight: 700; color: #0F172A; margin-bottom: 4px;`;
const Line = styled.div<{ $warn?: boolean }>`font-size: 0.8125rem; line-height: 1.6; color: ${(p) => (p.$warn ? '#B91C1C' : '#334155')}; a { color: #0D9488; font-weight: 600; }`;
const Note = styled.p`margin: 0 0 14px; font-size: 0.75rem; color: #64748B; line-height: 1.6;`;
const Err = styled.div`margin-bottom: 12px; font-size: 0.8125rem; color: #B91C1C;`;
const Dim = styled.div`padding: 40px 0; text-align: center; color: #94A3B8; font-size: 0.8125rem;`;
const Soft = styled.span`font-size: 0.75rem; font-weight: 400; color: #64748B;`;
const Scroll = styled.div`overflow-x: auto; margin-bottom: 8px;`;
const Grid = styled.table`
  width: 100%; border-collapse: collapse; font-size: 0.8125rem; color: #0F172A; font-variant-numeric: tabular-nums;
  th, td { padding: 7px 10px; text-align: right; white-space: nowrap; border-bottom: 1px solid #F1F5F9; }
  thead th { font-size: 0.75rem; font-weight: 600; color: #64748B; }
  th:first-child { text-align: left; position: sticky; left: 0; background: #FFFFFF; font-weight: 500; color: #334155; }
  td { font-weight: 600; }
`;
const HeadCell = styled.th`&&& { padding-top: 14px; font-weight: 700; color: #0F766E; }`;
