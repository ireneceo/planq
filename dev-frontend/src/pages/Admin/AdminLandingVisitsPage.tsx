// 플랫폼 관리자 > 랜딩 방문 (2026-09-21) — 쿠키 없는 우리 집계. 서버: dev-backend/routes/landing_visits.js
//   Irene: "방문자가 왜 이렇게 적어" → 잴 도구가 없었다. 랜딩(공개 소개·인사이트·Q위키)만 센다.
//   «들어온 방문» 은 사이트 안 이동을 뺀 것, 페이지별은 사이트 안 이동까지 센다(어느 페이지가 읽히는지).
import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PageShell from '../../components/Layout/PageShell';
import EmptyState from '../../components/Common/EmptyState';
import PlanQSelect, { type PlanQSelectOption } from '../../components/Common/PlanQSelect';
import { apiFetch } from '../../contexts/AuthContext';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import AdPerformanceCard from './AdPerformanceCard';
import AdManageCard from './AdManageCard';
import LeadFunnelTab from './LeadFunnelTab';
import { Tabs, Tab } from '../../components/Common/TabComponents';

interface Row { key: string; views: number }
interface Data {
  days: number; since: string;
  totals: { entries: number; visitor_days: number };
  daily: Array<{ date: string; views: number; visitors: number }>;
  pages: Row[]; sources: Row[]; devices: Row[];
  // 같은 기간 가입자의 처음 들어온 곳 — key null = 기록 이전 가입 또는 출처 미상
  signups?: { key: string | null; count: number }[];
  // 나라별(2026-12-08) — 정의는 dev-backend/services/landingCountryStats.js 머리말(Fable 판정). 비율 null = 분모 10 미만·'ZZ'
  countries?: {
    rows: CountryRow[];
    other: { countries: number; views: number; visitors: number } | null;
    unknown: CountryRow | null;
  };
}
interface CountryRow {
  country: string; views: number; visitors: number; signups: number; paid: number;
  signup_rate: number | null; paid_rate: number | null;
}

export default function AdminLandingVisitsPage() {
  const { t, i18n } = useTranslation('admin');
  const [params, setParams] = useSearchParams();
  const funnel = params.get('tab') === 'funnel';   // 탭은 주소에 — 월요일 요약 메일이 이 탭을 바로 연다
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/landing-visits/admin?days=${days}`);
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setErr(j?.message || `HTTP ${r.status}`); return; }
      setData(j.data); setErr(null);
    } finally { setLoading(false); }
  }, [days]);
  useEffect(() => { setLoading(true); void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });

  const dayOptions: PlanQSelectOption[] = [7, 30, 90, 180].map((d) => ({ value: String(d), label: t('landingVisits.lastDays', { count: d }) as string }));
  const max = Math.max(1, ...(data?.daily || []).map((d) => d.views));
  const srcLabel = (k: string) => (['direct', 'naver', 'naver:blog', 'naver:cafe', 'naver:etc', 'google', 'daum/kakao', 'bing', 'lab', 'entry'].includes(k) ? t(`landingVisits.src.${k.replace(/[/:]/g, '_')}`) as string : k);
  const signupLabel = (k: string | null) => (k === null
    ? t('landingVisits.signupUnknown') as string
    : k.startsWith('utm:') ? `UTM · ${k.slice(4)}` : srcLabel(k));

  // 나라 이름은 브라우저가 아는 지역 이름(Intl) — 문구를 따로 두지 않는다. 모르는 코드는 코드 그대로.
  const regionNames = (() => { try { return new Intl.DisplayNames([i18n.language || 'ko'], { type: 'region' }); } catch { return null; } })();
  const countryLabel = (c: string) => {
    if (c === 'ZZ') return t('landingVisits.countries.unknown') as string;
    try { return regionNames?.of(c) || c; } catch { return c; }
  };
  const pct = (v: number | null) => (v === null ? '—' : `${v}%`);
  const countryRow = (r: CountryRow) => (
    <CRow key={r.country} data-testid={`lv-country-${r.country}`}>
      <CName title={r.country}>{countryLabel(r.country)}</CName>
      <CNum>{r.visitors.toLocaleString()}</CNum>
      <CNum>{r.signups.toLocaleString()}</CNum>
      <CNum $rate>{pct(r.signup_rate)}</CNum>
      <CNum>{r.paid.toLocaleString()}</CNum>
      <CNum $rate>{pct(r.paid_rate)}</CNum>
    </CRow>
  );

  return (
    <PageShell
      title={t('landingVisits.title') as string}
      actions={funnel ? undefined : (
        <SelWrap>
          <PlanQSelect size="sm" isSearchable={false} isClearable={false}
            value={dayOptions.find((o) => o.value === String(days))} options={dayOptions}
            onChange={(o) => setDays(Number((o as PlanQSelectOption)?.value) || 30)} />
        </SelWrap>
      )}
    >
      <Tabs>
        <Tab active={!funnel} onClick={() => setParams({}, { replace: true })}>{t('landingVisits.tabVisits')}</Tab>
        <Tab active={funnel} onClick={() => setParams({ tab: 'funnel' }, { replace: true })}>{t('landingVisits.tabFunnel')}</Tab>
      </Tabs>
      {funnel ? <LeadFunnelTab /> : (<>
      <Note>{t('landingVisits.note')}</Note>
      {err && <ErrLine>{err}</ErrLine>}
      {loading && !data ? (
        <Dim>{t('landingVisits.loading')}</Dim>
      ) : !data || data.daily.length === 0 ? (
        <EmptyState title={t('landingVisits.emptyTitle') as string} description={t('landingVisits.emptyDesc') as string} />
      ) : (
        <>
          <Stats>
            <Stat data-testid="lv-entries"><StatNum>{data.totals.entries.toLocaleString()}</StatNum><StatLabel>{t('landingVisits.entries')}</StatLabel></Stat>
            <Stat data-testid="lv-visitors"><StatNum>{data.totals.visitor_days.toLocaleString()}</StatNum><StatLabel>{t('landingVisits.visitors')}</StatLabel></Stat>
          </Stats>

          <Card>
            <CardTitle>{t('landingVisits.daily')}</CardTitle>
            <Bars>
              {data.daily.map((d) => (
                <BarRow key={d.date}>
                  <BarDate>{d.date.slice(5)}</BarDate>
                  <BarTrack><BarFill style={{ width: `${Math.round((d.views / max) * 100)}%` }} /></BarTrack>
                  <BarNum>{d.views}</BarNum>
                  <BarSub>{t('landingVisits.visitorsShort', { count: d.visitors })}</BarSub>
                </BarRow>
              ))}
            </Bars>
          </Card>

          <Grid>
            <Card>
              <CardTitle>{t('landingVisits.topPages')}</CardTitle>
              <Table>{data.pages.map((r) => <TRow key={r.key}><TKey title={r.key}>{r.key}</TKey><TNum>{r.views}</TNum></TRow>)}</Table>
            </Card>
            <Card>
              <CardTitle>{t('landingVisits.sources')}</CardTitle>
              <Table>{data.sources.map((r) => <TRow key={r.key}><TKey title={r.key}>{signupLabel(r.key)}</TKey><TNum>{r.views}</TNum></TRow>)}</Table>
              <CardTitle $gap>{t('landingVisits.devices')}</CardTitle>
              <Table>{data.devices.map((r) => <TRow key={r.key}><TKey>{t(`landingVisits.dev.${r.key}`)}</TKey><TNum>{r.views}</TNum></TRow>)}</Table>
            </Card>
            {/* 2026-10-01 — 방문만 세면 «Threads 방문 65» 가 가입으로 이어졌는지 알 수 없다. 같은 판정(sourceOf)으로 센 가입 출처. */}
            <Card data-testid="lv-signups">
              <CardTitle>{t('landingVisits.signups')}</CardTitle>
              {(data.signups || []).length === 0
                ? <Dim>{t('landingVisits.signupsEmpty')}</Dim>
                : <Table>{(data.signups || []).map((r) => (
                    <TRow key={r.key ?? '__unknown'}><TKey title={r.key ?? ''}>{signupLabel(r.key)}</TKey><TNum>{r.count}</TNum></TRow>
                  ))}</Table>}
            </Card>
          </Grid>

          {/* 2026-12-08 — 세 번째 언어를 데이터로 고르기(나라별 방문·가입·유료). 'ZZ' 는 맨 아래 고정. */}
          {data.countries && (
            <Card data-testid="lv-countries">
              <CardTitle>{t('landingVisits.countries.title')}</CardTitle>
              {data.countries.rows.length === 0 && !data.countries.unknown
                ? <Dim>{t('landingVisits.countries.empty')}</Dim>
                : (
                  <>
                    <CRow $head>
                      <CName>{t('landingVisits.countries.country')}</CName>
                      <CNum>{t('landingVisits.countries.visitors')}</CNum>
                      <CNum>{t('landingVisits.countries.signups')}</CNum>
                      <CNum $rate>{t('landingVisits.countries.signupRate')}</CNum>
                      <CNum>{t('landingVisits.countries.paid')}</CNum>
                      <CNum $rate>{t('landingVisits.countries.paidRate')}</CNum>
                    </CRow>
                    {data.countries.rows.map(countryRow)}
                    {data.countries.other && (
                      <CRow>
                        <CName>{t('landingVisits.countries.other', { count: data.countries.other.countries })}</CName>
                        <CNum>{data.countries.other.visitors.toLocaleString()}</CNum>
                        <CNum>0</CNum><CNum $rate>—</CNum><CNum>0</CNum><CNum $rate>—</CNum>
                      </CRow>
                    )}
                    {data.countries.unknown && countryRow(data.countries.unknown)}
                  </>
                )}
              <CNote>{t('landingVisits.countries.note')}</CNote>
              <CNote>{t('landingVisits.countries.credit')}</CNote>
            </Card>
          )}
        </>
      )}
      {/* 2026-12-14 광고 성과측정 — 방문 표와 따로 서버 한 곳(services/adPerformanceStats)이 숫자를 만든다. 같은 기간 선택을 따른다. */}
      <AdPerformanceCard days={days} />
      <AdManageCard />
      </>)}
    </PageShell>
  );
}

const SelWrap = styled.div`min-width: 130px;`;
const Note = styled.p`margin: 0 0 14px; font-size: 0.75rem; color: #64748b; line-height: 1.5;`;
const ErrLine = styled.div`margin-bottom: 12px; font-size: 0.8125rem; color: #b91c1c;`;
const Dim = styled.div`padding: 40px 0; text-align: center; color: #94a3b8; font-size: 0.8125rem;`;
const Stats = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; margin-bottom: 14px;`;
const Stat = styled.div`background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px;`;
const StatNum = styled.div`font-size: 1.5rem; font-weight: 700; color: #0f172a; font-variant-numeric: tabular-nums;`;
const StatLabel = styled.div`font-size: 0.75rem; color: #64748b; margin-top: 2px;`;
const Card = styled.div`background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; margin-bottom: 14px; min-width: 0;`;
const CardTitle = styled.div<{ $gap?: boolean }>`font-size: 0.8125rem; font-weight: 700; color: #0f172a; margin: ${(p) => (p.$gap ? '14px 0 8px' : '0 0 8px')};`;
const Bars = styled.div`display: flex; flex-direction: column; gap: 4px;`;
const BarRow = styled.div`display: grid; grid-template-columns: 44px minmax(0, 1fr) 40px 64px; align-items: center; gap: 8px; font-size: 0.75rem;`;
const BarDate = styled.span`color: #64748b; font-variant-numeric: tabular-nums;`;
const BarTrack = styled.div`height: 8px; background: #f1f5f9; border-radius: 4px; overflow: hidden;`;
const BarFill = styled.div`height: 100%; background: #14b8a6; border-radius: 4px;`;
const BarNum = styled.span`text-align: right; font-weight: 600; color: #0f172a; font-variant-numeric: tabular-nums;`;
const BarSub = styled.span`color: #94a3b8; font-variant-numeric: tabular-nums;`;
const Grid = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px;`;
const Table = styled.div`display: flex; flex-direction: column;`;
const TRow = styled.div`display: flex; justify-content: space-between; gap: 12px; padding: 6px 0; border-bottom: 1px solid #f1f5f9; font-size: 0.8125rem; &:last-child { border-bottom: none; }`;
const TKey = styled.span`color: #334155; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
// 나라별 표 — 폰(<600px)에서는 비율 두 칸을 숨긴다(나라·순방문자·가입·유료 4칸).
const CRow = styled.div<{ $head?: boolean }>`
  display: grid; grid-template-columns: minmax(0, 1fr) repeat(5, 72px); gap: 8px; align-items: center;
  padding: 6px 0; border-bottom: 1px solid #f1f5f9; font-size: 0.8125rem;
  ${(p) => (p.$head ? 'font-size: 0.75rem; color: #64748b; font-weight: 600;' : '')}
  &:last-of-type { border-bottom: none; }
  @media (max-width: 599px) {
    grid-template-columns: minmax(0, 1fr) repeat(3, 56px);
  }
`;
const CName = styled.span`color: #334155; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const CNum = styled.span<{ $rate?: boolean }>`
  text-align: right; font-variant-numeric: tabular-nums; color: inherit;
  @media (max-width: 599px) { ${(p) => (p.$rate ? 'display: none;' : '')} }
`;
const CNote = styled.p`margin: 10px 0 0; font-size: 0.6875rem; color: #94a3b8; line-height: 1.5;`;
const TNum = styled.span`color: #0f172a; font-weight: 600; font-variant-numeric: tabular-nums; flex-shrink: 0;`;
