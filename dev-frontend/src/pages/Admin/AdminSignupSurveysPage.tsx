// /admin/signup-surveys — 가입 설문 결과 (2026-12-15 · 설계 docs/marketing/SIGNUP_SURVEY_OFFER_DESIGN.md §9 Fable 판정)
//   «어떻게 알고 왔나» 를 답한 사람 기준으로 — 답·활성·첫 결제·할인 사용·할인액, 기계 출처(signup_source)와 교차표, 직접 적은 말.
//   맨 위 판정 숫자(응답률 ≥60% · 기계로 모르던 출처를 채운 수 · 모호한 답 ≤20%)가 «설문을 계속 둘까» 의 기준이다.
//   숫자는 서버 services/signupSurveyStats 한 곳 — 이 화면은 그리기만 한다(텍스트로만 렌더).
import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PageShell from '../../components/Layout/PageShell';
import EmptyState from '../../components/Common/EmptyState';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import { apiFetch } from '../../contexts/AuthContext';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { formatDay } from '../../utils/dateFormat';

interface Agg { answered: number; active: number; first_paid: number; discount_used: number; discount_amount: number }
interface Stats {
  range: { from: string; to: string };
  verdict: {
    created: number; answered: number; response_rate: number | null;
    machine_unknown: number; filled_unknown: number; vague: number; vague_rate: number | null; offered: number;
  };
  total: Agg;
  by_source: Array<Agg & { key: string }>;
  by_pain: Array<Agg & { key: string }>;
  tools: Array<{ key: string; n: number }>;
  help: Array<{ key: string; n: number }>;
  cross: Array<{ machine: string; counts: Record<string, number>; n: number }>;
  texts: Array<{ at: string; source: string; search_text: string | null; source_other: string | null; pain_other: string | null }>;
}

const DAY = 86400000;
const kstDay = (d: Date) => new Date(d.getTime() + 9 * 3600000).toISOString().slice(0, 10);

const AdminSignupSurveysPage: React.FC = () => {
  const { t } = useTranslation('admin');
  const { t: tc } = useTranslation('common');
  const [from, setFrom] = useState(() => kstDay(new Date(Date.now() - 55 * DAY)));
  const [to, setTo] = useState(() => kstDay(new Date()));
  const [tab, setTab] = useState<'source' | 'pain'>('source');
  const [data, setData] = useState<Stats | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/admin/signup-surveys?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
      const j = await r.json();
      if (!r.ok || !j?.success) throw new Error('load');
      setData(j.data); setErr('');
    } catch { setErr(t('signupSurveys.loadFailed', '불러오지 못했습니다.') as string); }
  }, [from, to, t]);
  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });

  const srcLabel = (k: string) => tc(`signupSurvey.source.${k}`, k);
  const painLabel = (k: string) => tc(`signupSurvey.pain.${k}`, k);
  const pct = (v: number | null) => (v == null ? '—' : `${v}%`);
  const rows = data ? (tab === 'source' ? data.by_source : data.by_pain) : [];
  const v = data?.verdict;

  return (
    <PageShell title={t('signupSurveys.title', '가입 설문')} count={v?.answered}>
      <Bar>
        <DateLabel>
          {t('signupSurveys.from', '시작')}
          <DateInput type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} data-testid="admin-survey-from" />
        </DateLabel>
        <DateLabel>
          {t('signupSurveys.to', '끝')}
          <DateInput type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} data-testid="admin-survey-to" />
        </DateLabel>
      </Bar>
      <Hint>{t('signupSurveys.hint', '기간 = 워크스페이스를 만든 날(한국 시간). 시험·결제 면제 워크스페이스는 빠집니다.')}</Hint>
      {err && <Err>{err}</Err>}

      {v && (
        <Tiles data-testid="admin-survey-verdict">
          <Tile>
            <TileLabel>{t('signupSurveys.v.response', '응답률 (목표 60% 이상)')}</TileLabel>
            <TileValue $bad={v.response_rate != null && v.response_rate < 60}>{pct(v.response_rate)}</TileValue>
            <TileSub>{t('signupSurveys.v.responseSub', { answered: v.answered, created: v.created, defaultValue: '{{answered}} / 새 워크스페이스 {{created}}' })}</TileSub>
          </Tile>
          <Tile>
            <TileLabel>{t('signupSurveys.v.filled', '기계로 모르던 출처를 채움')}</TileLabel>
            <TileValue>{v.filled_unknown}</TileValue>
            <TileSub>{t('signupSurveys.v.filledSub', { n: v.machine_unknown, defaultValue: '기계 출처 모름 {{n}}건 중' })}</TileSub>
          </Tile>
          <Tile>
            <TileLabel>{t('signupSurveys.v.vague', '모호한 답 (목표 20% 이하)')}</TileLabel>
            <TileValue $bad={v.vague_rate != null && v.vague_rate > 20}>{pct(v.vague_rate)}</TileValue>
            <TileSub>{t('signupSurveys.v.vagueSub', { n: v.vague, defaultValue: '기억 안 남·기타 {{n}}건' })}</TileSub>
          </Tile>
          <Tile>
            <TileLabel>{t('signupSurveys.v.discount', '할인 사용')}</TileLabel>
            <TileValue>{data?.total.discount_used ?? 0}</TileValue>
            <TileSub>{t('signupSurveys.v.discountSub', { offered: v.offered, amount: (data?.total.discount_amount ?? 0).toLocaleString(), defaultValue: '할인 받을 자격 {{offered}} · 할인액 {{amount}}' })}</TileSub>
          </Tile>
        </Tiles>
      )}

      {data && data.verdict.answered === 0 && <EmptyState title={t('signupSurveys.empty', '이 기간에 답한 곳이 없습니다.') as string} />}

      {data && data.verdict.answered > 0 && (
        <>
          <Bar>
            <SegmentedToggle>
              <SegmentedBtn type="button" $active={tab === 'source'} onClick={() => setTab('source')} data-testid="admin-survey-tab-source">{t('signupSurveys.bySource', '어떻게 알고 왔나')}</SegmentedBtn>
              <SegmentedBtn type="button" $active={tab === 'pain'} onClick={() => setTab('pain')} data-testid="admin-survey-tab-pain">{t('signupSurveys.byPain', '가장 불편한 것')}</SegmentedBtn>
            </SegmentedToggle>
          </Bar>
          <TableWrap>
            <Table data-testid="admin-survey-table">
              <thead>
                <tr>
                  <th>{tab === 'source' ? t('signupSurveys.col.source', '출처') : t('signupSurveys.col.pain', '불편한 것')}</th>
                  <th>{t('signupSurveys.col.answered', '답')}</th>
                  <th>{t('signupSurveys.col.active', '활성')}</th>
                  <th>{t('signupSurveys.col.firstPaid', '첫 결제')}</th>
                  <th>{t('signupSurveys.col.discountUsed', '할인 사용')}</th>
                  <th>{t('signupSurveys.col.discountAmount', '할인액')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.filter((r) => r.answered > 0).map((r) => (
                  <tr key={r.key}>
                    <td>{tab === 'source' ? srcLabel(r.key) : painLabel(r.key)}</td>
                    <td>{r.answered}</td><td>{r.active}</td><td>{r.first_paid}</td><td>{r.discount_used}</td>
                    <td>{r.discount_amount.toLocaleString()}</td>
                  </tr>
                ))}
                <tr className="sum">
                  <td>{t('signupSurveys.col.total', '합계')}</td>
                  <td>{data.total.answered}</td><td>{data.total.active}</td><td>{data.total.first_paid}</td>
                  <td>{data.total.discount_used}</td><td>{data.total.discount_amount.toLocaleString()}</td>
                </tr>
              </tbody>
            </Table>
          </TableWrap>
          {tab === 'pain' && <Note>{t('signupSurveys.painNote', '불편한 것은 최대 2개를 고르므로 줄의 합이 답 수보다 클 수 있습니다.')}</Note>}

          <SubTitle>{t('signupSurveys.toolsHelp', '지금 쓰는 도구 · 안내 받고 싶은 방식')}</SubTitle>
          <Pills>
            {data.tools.filter((x) => x.n > 0).map((x) => <Pill key={x.key}>{tc(`signupSurvey.tool.${x.key}`, x.key)} {x.n}</Pill>)}
            {data.help.filter((x) => x.n > 0).map((x) => <Pill key={`h-${x.key}`} $alt>{tc(`signupSurvey.help.${x.key}`, x.key)} {x.n}</Pill>)}
          </Pills>

          <SubTitle>{t('signupSurveys.cross', '기계 출처 × 설문 답')}</SubTitle>
          <TableWrap>
            <Table data-testid="admin-survey-cross">
              <thead><tr><th>{t('signupSurveys.col.machine', '기계 출처')}</th><th>{t('signupSurveys.col.answers', '설문 답')}</th></tr></thead>
              <tbody>
                {data.cross.map((c) => (
                  <tr key={c.machine}>
                    <td>{c.machine === '(unknown)' ? t('signupSurveys.unknown', '(모름)') : c.machine}</td>
                    <td>{Object.entries(c.counts).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${srcLabel(k)} ${n}`).join(' · ')}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>

          <SubTitle>{t('signupSurveys.texts', '직접 적은 말')}</SubTitle>
          {data.texts.length === 0 && <Note>{t('signupSurveys.noTexts', '직접 적은 말이 없습니다.')}</Note>}
          <TextList>
            {data.texts.map((x, i) => (
              <li key={i}>
                <span className="meta">{formatDay(x.at)} · {srcLabel(x.source)}</span>
                {x.search_text && <span>{t('signupSurveys.searched', { text: x.search_text, defaultValue: '검색어: {{text}}' })}</span>}
                {x.source_other && <span>{t('signupSurveys.sourceOther', { text: x.source_other, defaultValue: '출처: {{text}}' })}</span>}
                {x.pain_other && <span>{t('signupSurveys.painOther', { text: x.pain_other, defaultValue: '불편: {{text}}' })}</span>}
              </li>
            ))}
          </TextList>
        </>
      )}
    </PageShell>
  );
};

export default AdminSignupSurveysPage;

const Bar = styled.div`display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;`;
const DateLabel = styled.label`display:flex;align-items:center;gap:6px;font-size:0.8125rem;color:#475569;`;
const DateInput = styled.input`
  height:36px;padding:0 10px;font-size:0.8125rem;color:#0F172A;border:1px solid #E2E8F0;border-radius:8px;background:#fff;
  &:focus{outline:none;border-color:#14B8A6;}
  @media (max-width:640px){font-size:1rem;}
`;
const Hint = styled.p`margin:0 0 12px;font-size:0.75rem;color:#64748B;`;
const Err = styled.div`font-size:0.8125rem;color:#DC2626;margin-bottom:10px;`;
const Tiles = styled.div`display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin-bottom:16px;`;
const Tile = styled.div`background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:4px;`;
const TileLabel = styled.div`font-size:0.75rem;color:#64748B;`;
const TileValue = styled.div<{ $bad?: boolean }>`font-size:1.375rem;font-weight:700;color:${(p) => (p.$bad ? '#C2410C' : '#0F172A')};`;
const TileSub = styled.div`font-size:0.75rem;color:#94A3B8;`;
const TableWrap = styled.div`overflow-x:auto;background:#fff;border:1px solid #E2E8F0;border-radius:12px;margin-bottom:8px;`;
const Table = styled.table`
  width:100%;border-collapse:collapse;font-size:0.8125rem;color:#0F172A;
  th,td{padding:9px 12px;text-align:right;border-bottom:1px solid #F1F5F9;white-space:nowrap;}
  th:first-child,td:first-child{text-align:left;}
  th{font-size:0.75rem;font-weight:600;color:#64748B;background:#F8FAFC;}
  tr.sum td{font-weight:700;background:#F8FAFC;}
  td:last-child{white-space:normal;}
`;
const Note = styled.p`margin:4px 0 12px;font-size:0.75rem;color:#94A3B8;`;
const SubTitle = styled.h3`margin:18px 0 8px;font-size:0.875rem;font-weight:700;color:#0F172A;`;
const Pills = styled.div`display:flex;flex-wrap:wrap;gap:6px;`;
const Pill = styled.span<{ $alt?: boolean }>`
  font-size:0.75rem;padding:4px 10px;border-radius:999px;
  background:${(p) => (p.$alt ? '#EFF6FF' : '#F1F5F9')};color:${(p) => (p.$alt ? '#1D4ED8' : '#334155')};
`;
const TextList = styled.ul`
  list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;
  li{background:#fff;border:1px solid #E2E8F0;border-radius:10px;padding:8px 12px;display:flex;flex-wrap:wrap;gap:4px 12px;font-size:0.8125rem;color:#0F172A;word-break:break-word;}
  .meta{color:#94A3B8;font-size:0.75rem;}
`;
