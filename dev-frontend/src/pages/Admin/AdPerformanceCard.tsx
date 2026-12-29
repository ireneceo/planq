// 광고 성과 표 — 플랫폼 관리자 > 랜딩 방문 (2026-12-14 · docs/marketing/AD_MEASUREMENT_DESIGN.md §5-2)
//   숫자는 서버 한 곳(dev-backend/services/adPerformanceStats.js)이 만든다 — 화면은 계산하지 않고 그리기만 한다.
//   null = 표본 10 미만이거나 아직 집계 중(«—»). 경고 = 도착률 70% 미만 · 귀속 커버리지 60% 미만.
import { useCallback, useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';

export interface PerfRow {
  level: 'source' | 'campaign' | 'adgroup' | 'creative' | 'natural';
  source: string | null; campaign: string | null; adgroup: string | null; creative: string | null; channel: string | null;
  visits: number; visitors: number; leads: number;
  signups: number; signup_rate: number | null;
  active: number; active_base: number; active_rate: number | null;
  paid: number; paid_base: number; paid_rate: number | null; paid_pending: boolean;
  revenue: number; revenue_other_n: number; revenue_open: boolean;
  spend: number | null; signup_cost: number | null; activation_cost: number | null; cac: number | null; roas: number | null;
  clicks: number | null; arrival_rate: number | null; platform_conversions: number | null; coverage: number | null;
  // 2026-12-29 검색광고 — 매체 숫자(노출·클릭)와 광고 화면에서 한 일(이탈·버튼), 전환한 사람 수
  impressions: number | null; ctr: number | null; cpc: number | null;
  bounce_rate: number | null; ad_visitors: number; cta: number; calls: number;
  conversions: number; conversion_cost: number | null; lead_cost: number | null;
  warn_arrival: boolean; warn_coverage: boolean;
}
export interface KeywordRow {
  source: string; campaign: string; adgroup: string; code: string; keyword: string | null; match_type: string | null;
  impressions: number | null; clicks: number | null; ctr: number | null; cpc: number | null; cost: number | null;
  visitors: number; bounce_rate: number | null; cta: number; leads: number; signups: number;
  conversions: number; conversion_cost: number | null; verdict: 'keep' | 'stop' | 'insufficient' | null;
}
interface Perf {
  from: string; to: string; attr: 'last' | 'first';
  matured: { active_until: string; paid_until: string; paid_mature_days: number; revenue_days: number };
  thresholds: {
    avg_monthly_payment: number | null; payment_sample: number;
    allowed_cac: number | null; allowed_activation_cost: number | null; allowed_signup_cost: number | null;
    signup_to_paid: number | null; active_to_paid: number | null; assumed: boolean; needs_margin: boolean;
  };
  rows: PerfRow[];
  keywords: KeywordRow[];
  warnings: { unregistered_visits: number };
}

const kstDate = (t: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(t); // datefmt-exempt: 서버 조회 키(한국 날짜 YYYY-MM-DD) — 화면 표시용 아님
const num = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString());
const won = (v: number | null | undefined) => (v == null ? '—' : `₩${v.toLocaleString()}`);
const pct = (v: number | null | undefined) => (v == null ? '—' : `${v}%`);

/** 나무 순서 — 매체 › 캠페인 › 광고그룹 › 소재. 서버는 층별로 주므로 화면이 부모 밑에 꿰어 그린다. */
function treeOrder(rows: PerfRow[]): PerfRow[] {
  const by = (lv: PerfRow['level']) => rows.filter((r) => r.level === lv);
  const out: PerfRow[] = [];
  for (const s of by('source')) {
    out.push(s);
    for (const c of by('campaign').filter((r) => r.source === s.source)) {
      out.push(c);
      for (const g of by('adgroup').filter((r) => r.source === s.source && r.campaign === c.campaign)) {
        // «(없음)» 자식 줄은 부모와 숫자가 같다 — 그리지 않는다(대장에 없는 캠페인 밑 등)
        if (g.adgroup !== '(none)') out.push(g);
        out.push(...by('creative').filter((r) => r.source === s.source && r.campaign === c.campaign && r.adgroup === g.adgroup && r.creative !== '(none)'));
      }
    }
  }
  return out;
}

export default function AdPerformanceCard({ days }: { days: number }) {
  const { t } = useTranslation('admin');
  const [attr, setAttr] = useState<'last' | 'first'>('last');
  const [data, setData] = useState<Perf | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const range = useMemo(() => ({ from: kstDate(new Date(Date.now() - (days - 1) * 86400000)), to: kstDate(new Date()) }), [days]);

  const load = useCallback(async () => {
    const r = await apiFetch(`/api/admin/ad-measurement/performance?from=${range.from}&to=${range.to}&attr=${attr}`);
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.success) { setErr(j?.message || `HTTP ${r.status}`); return; }
    setData(j.data); setErr(null);
  }, [range, attr]);
  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });
  useEffect(() => {
    const on = () => { void load(); };
    window.addEventListener('ad-measurement:changed', on);
    return () => window.removeEventListener('ad-measurement:changed', on);
  }, [load]);

  const paidRows = data ? treeOrder(data.rows) : [];
  const naturalRows = data ? data.rows.filter((r) => r.level === 'natural') : [];
  const label = (r: PerfRow) => {
    if (r.level === 'natural') return r.channel || '—';
    const v = r.level === 'source' ? r.source : r.level === 'campaign' ? r.campaign : r.level === 'adgroup' ? r.adgroup : r.creative;
    if (v === '(unregistered)') return t('adPerf.unregistered') as string;
    if (v === '(none)') return t('adPerf.none') as string;
    return v || '—';
  };
  const th = data?.thresholds;

  const adOnly = (r: PerfRow, v: string) => (r.level === 'natural' ? '—' : v);
  const kwName = (k: KeywordRow) => (k.match_type === 'default' ? t('adPerf.kwDefault') as string : k.keyword || (k.code === '(unregistered)' ? t('adPerf.unregistered') as string : t('adPerf.kwNoCode') as string));

  const row = (r: PerfRow, i: number) => (
    <tr key={`${r.level}-${i}`} data-level={r.level}>
      <Name $depth={{ source: 0, campaign: 1, adgroup: 2, creative: 3, natural: 0 }[r.level]} title={label(r)}>{label(r)}</Name>
      <Num>{num(r.impressions)}</Num>
      <Num>{num(r.clicks)}</Num>
      <Num>{pct(r.ctr)}</Num>
      <Num>{won(r.cpc)}</Num>
      {/* 방문은 광고 진입만 센다(landing_ad_visits) — 광고 아닌 줄은 «—» */}
      <Num>{r.level === 'natural' ? '—' : num(r.visits)}</Num>
      <Num>{adOnly(r, pct(r.bounce_rate))}</Num>
      <Num>{adOnly(r, num(r.cta))}</Num>
      <Num>{num(r.leads)}</Num>
      <Num>{num(r.calls)}</Num>
      <Num>{num(r.signups)}</Num>
      <Num>{pct(r.signup_rate)}</Num>
      <Num title={t('adPerf.activeBase', { count: r.active_base }) as string}>{r.active_base ? num(r.active) : '—'}</Num>
      <Num>{pct(r.active_rate)}</Num>
      <Num>{r.paid_pending ? <Pending>{t('adPerf.pending')}</Pending> : num(r.paid)}</Num>
      <Num>{num(r.conversions)}</Num>
      <Num>{won(r.spend)}</Num>
      <Num>{won(r.conversion_cost)}</Num>
      <Num>{won(r.lead_cost)}</Num>
      <Num $warn={r.signup_cost != null && th?.allowed_signup_cost != null && r.signup_cost > th.allowed_signup_cost}>{won(r.signup_cost)}</Num>
      <Num $warn={r.activation_cost != null && th?.allowed_activation_cost != null && r.activation_cost > th.allowed_activation_cost}>{won(r.activation_cost)}</Num>
      <Num $warn={r.cac != null && th?.allowed_cac != null && r.cac > th.allowed_cac}>{won(r.cac)}</Num>
      <Num>{r.revenue ? won(r.revenue) : '—'}{r.revenue_open && r.revenue ? <Pending>*</Pending> : null}</Num>
      <Num $warn={r.warn_arrival} title={r.warn_arrival ? t('adPerf.warnArrival') as string : undefined}>{pct(r.arrival_rate)}</Num>
      <Num $warn={r.warn_coverage} title={r.warn_coverage ? t('adPerf.warnCoverage') as string : undefined}>{pct(r.coverage)}</Num>
    </tr>
  );
  const head = (first: string) => (
    <tr>
      <HName>{first}</HName>
      <HNum>{t('adPerf.col.impressions')}</HNum><HNum>{t('adPerf.col.clicks')}</HNum><HNum>{t('adPerf.col.ctr')}</HNum><HNum>{t('adPerf.col.cpc')}</HNum>
      <HNum>{t('adPerf.col.visits')}</HNum><HNum>{t('adPerf.col.bounce')}</HNum><HNum>{t('adPerf.col.cta')}</HNum>
      <HNum>{t('adPerf.col.leads')}</HNum><HNum>{t('adPerf.col.calls')}</HNum>
      <HNum>{t('adPerf.col.signups')}</HNum><HNum>{t('adPerf.col.signupRate')}</HNum>
      <HNum>{t('adPerf.col.active')}</HNum><HNum>{t('adPerf.col.activeRate')}</HNum>
      <HNum>{t('adPerf.col.paid')}</HNum><HNum>{t('adPerf.col.conversions')}</HNum><HNum>{t('adPerf.col.spend')}</HNum>
      <HNum>{t('adPerf.col.conversionCost')}</HNum><HNum>{t('adPerf.col.leadCost')}</HNum>
      <HNum>{t('adPerf.col.signupCost')}</HNum><HNum>{t('adPerf.col.activationCost')}</HNum><HNum>{t('adPerf.col.cac')}</HNum>
      <HNum>{t('adPerf.col.revenue')}</HNum><HNum>{t('adPerf.col.arrival')}</HNum><HNum>{t('adPerf.col.coverage')}</HNum>
    </tr>
  );

  return (
    <Card data-testid="ad-performance">
      <Top>
        <Title>{t('adPerf.title')}</Title>
        <SegmentedToggle role="tablist" aria-label={t('adPerf.attrLabel') as string}>
          <SegmentedBtn type="button" $active={attr === 'last'} onClick={() => setAttr('last')} data-testid="ad-attr-last">{t('adPerf.attrLast')}</SegmentedBtn>
          <SegmentedBtn type="button" $active={attr === 'first'} onClick={() => setAttr('first')} data-testid="ad-attr-first">{t('adPerf.attrFirst')}</SegmentedBtn>
        </SegmentedToggle>
      </Top>
      {err && <Err>{err}</Err>}
      {th && (
        <Limits data-testid="ad-thresholds">
          <Limit><LimitNum>{won(th.allowed_cac)}</LimitNum><LimitLabel>{t('adPerf.allowedCac')}</LimitLabel></Limit>
          <Limit><LimitNum>{won(th.allowed_activation_cost)}</LimitNum><LimitLabel>{t('adPerf.allowedActivation')}</LimitLabel></Limit>
          <Limit><LimitNum>{won(th.allowed_signup_cost)}</LimitNum><LimitLabel>{t('adPerf.allowedSignup')}</LimitLabel></Limit>
          <Limit><LimitNum>{won(th.avg_monthly_payment)}</LimitNum><LimitLabel>{t('adPerf.avgMonthly', { count: th.payment_sample })}</LimitLabel></Limit>
        </Limits>
      )}
      {th?.needs_margin && <Hint>{t('adPerf.needsMargin')}</Hint>}
      {th && !th.needs_margin && th.assumed && <Hint>{t('adPerf.assumed')}</Hint>}
      {data && data.warnings.unregistered_visits > 0 && <Warn>{t('adPerf.warnUnregistered', { count: data.warnings.unregistered_visits })}</Warn>}

      {!data ? <Dim>{t('landingVisits.loading')}</Dim> : (
        <>
          <Sub>{t('adPerf.paidTitle')}</Sub>
          {paidRows.length === 0 ? <Dim>{t('adPerf.paidEmpty')}</Dim> : (
            <Scroll><Tbl><thead>{head(t('adPerf.col.name') as string)}</thead><tbody>{paidRows.map(row)}</tbody></Tbl></Scroll>
          )}
          {data.keywords.length > 0 && (
            <>
              <Sub>{t('adPerf.kwTitle')}</Sub>
              <Scroll><Tbl data-testid="ad-keywords"><thead><tr>
                <HName>{t('adPerf.col.keyword')}</HName><HNum>{t('adPerf.col.match')}</HNum>
                <HNum>{t('adPerf.col.impressions')}</HNum><HNum>{t('adPerf.col.clicks')}</HNum><HNum>{t('adPerf.col.ctr')}</HNum><HNum>{t('adPerf.col.cpc')}</HNum><HNum>{t('adPerf.col.cost')}</HNum>
                <HNum>{t('adPerf.col.visits')}</HNum><HNum>{t('adPerf.col.bounce')}</HNum><HNum>{t('adPerf.col.cta')}</HNum><HNum>{t('adPerf.col.leads')}</HNum><HNum>{t('adPerf.col.signups')}</HNum>
                <HNum>{t('adPerf.col.conversions')}</HNum><HNum>{t('adPerf.col.conversionCost')}</HNum><HNum>{t('adPerf.col.verdict')}</HNum>
              </tr></thead><tbody>
                {data.keywords.map((k) => (
                  <tr key={`${k.source}|${k.campaign}|${k.adgroup}|${k.code}`} data-code={k.code}>
                    <Name $depth={0} title={`${k.campaign} · ${k.adgroup} · ${k.code || '—'}`}>{kwName(k)}</Name>
                    <Num>{k.match_type && k.match_type !== 'default' ? t(`adPerf.match.${k.match_type}`) : '—'}</Num>
                    <Num>{num(k.impressions)}</Num><Num>{num(k.clicks)}</Num><Num>{pct(k.ctr)}</Num><Num>{won(k.cpc)}</Num><Num>{won(k.cost)}</Num>
                    <Num>{num(k.visitors)}</Num><Num>{pct(k.bounce_rate)}</Num><Num>{num(k.cta)}</Num><Num>{num(k.leads)}</Num><Num>{num(k.signups)}</Num>
                    <Num>{num(k.conversions)}</Num><Num>{won(k.conversion_cost)}</Num>
                    <Num $warn={k.verdict === 'stop'}>{k.verdict ? t(`adPerf.verdict.${k.verdict}`) : '—'}</Num>
                  </tr>
                ))}
              </tbody></Tbl></Scroll>
              <Note>{t('adPerf.noteKw')}</Note>
            </>
          )}
          <Sub>{t('adPerf.naturalTitle')}</Sub>
          {naturalRows.length === 0 ? <Dim>{t('adPerf.naturalEmpty')}</Dim> : (
            <Scroll><Tbl><thead>{head(t('adPerf.col.channel') as string)}</thead><tbody>{naturalRows.map(row)}</tbody></Tbl></Scroll>
          )}
          <Note>{t('adPerf.noteDefs', { active: data.matured.active_until, paid: data.matured.paid_until, days: data.matured.paid_mature_days })}</Note>
          <Note>{t('adPerf.noteAds')}</Note>
          <Note>{t('adPerf.noteRevenue', { days: data.matured.revenue_days })}</Note>
        </>
      )}
    </Card>
  );
}

const Card = styled.div`background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; margin-bottom: 14px; min-width: 0;`;
const Top = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 10px;`;
const Title = styled.div`font-size: 0.9375rem; font-weight: 700; color: #0f172a;`;
const Sub = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0f172a; margin: 16px 0 6px;`;
const Err = styled.div`margin-bottom: 10px; font-size: 0.8125rem; color: #b91c1c;`;
const Limits = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px;`;
const Limit = styled.div`background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px;`;
const LimitNum = styled.div`font-size: 1.0625rem; font-weight: 700; color: #0f172a; font-variant-numeric: tabular-nums;`;
const LimitLabel = styled.div`font-size: 0.6875rem; color: #64748b; margin-top: 2px;`;
const Hint = styled.p`margin: 8px 0 0; font-size: 0.75rem; color: #64748b; line-height: 1.5;`;
const Warn = styled.p`margin: 8px 0 0; font-size: 0.75rem; color: #b45309; line-height: 1.5;`;
const Dim = styled.div`padding: 16px 0; text-align: center; color: #94a3b8; font-size: 0.8125rem;`;
const Scroll = styled.div`overflow-x: auto;`;
const Tbl = styled.table`width: 100%; min-width: 1100px; border-collapse: collapse; font-size: 0.8125rem;
  td, th { padding: 6px 8px; border-bottom: 1px solid #f1f5f9; white-space: nowrap; }
  tr[data-level='source'] td { font-weight: 700; background: #f8fafc; }
  tr[data-level='creative'] td { color: #64748b; }
`;
const HName = styled.th`text-align: left; font-size: 0.75rem; color: #64748b; font-weight: 600; position: sticky; left: 0; background: #fff;`;
const HNum = styled.th`text-align: right; font-size: 0.75rem; color: #64748b; font-weight: 600;`;
const Name = styled.td<{ $depth: number }>`text-align: left; padding-left: ${(p) => 8 + p.$depth * 14}px !important; max-width: 220px; overflow: hidden; text-overflow: ellipsis; color: #334155; position: sticky; left: 0; background: inherit;`;
const Num = styled.td<{ $warn?: boolean }>`text-align: right; font-variant-numeric: tabular-nums; color: ${(p) => (p.$warn ? '#b45309' : '#0f172a')}; ${(p) => (p.$warn ? 'font-weight: 700;' : '')}`;
const Pending = styled.span`color: #94a3b8; font-size: 0.75rem; margin-left: 2px;`;
const Note = styled.p`margin: 10px 0 0; font-size: 0.6875rem; color: #94a3b8; line-height: 1.5;`;
