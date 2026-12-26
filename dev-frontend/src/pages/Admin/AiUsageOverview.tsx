// AI 사용량 맨 위 — 운영 / 개발 / 합계 / OpenAI 실제 / 차이, «개발» 을 누르면 날짜·용도(시험 이름)·모델 (2026-12-25)
//   서버: routes/admin_ai_usage_overview.js. OpenAI 몫끼리만 견준다. 모르는 값은 0 이 아니라 말로 적는다.
import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { Card, CardTitle, Hint, Head, Row, RowBtn, Who, Key, Num, Off, Sub2, Mail, Dim, ErrLine, P_COLS, O_COLS, money, n } from './aiUsageKit';

type Pair = { today: number | null; month: number | null } | null;
interface Overview {
  server: 'production' | 'development'; day: string; month_since: string;
  production: Pair; development: Pair; total: Pair; openai: Pair; diff: Pair;
  dev_sync: { last_received_at: string | null; pending_dates: number } | null;
  cue_agent?: Pair;   // Cue 에이전트(서버 실행)를 켠 서버에서만 온다
  openai_connected: boolean; openai_projects: Array<{ name: string | null; usd: number }>;
}
interface DevRow { date: string; source: string; purpose: string; test: string | null; model: string; calls: number; cost_usd: number }
interface Dev { days: number; capped: boolean; cost_usd: number; calls: number; daily: Array<{ date: string; calls: number; cost_usd: number }>; rows: DevRow[] }

const COLS = 'minmax(0, 1fr) 84px 84px';
const STALE_MS = 3600e3;

async function getJson<T>(url: string): Promise<T | null> {
  const r = await apiFetch(url).catch(() => null);
  const j = r && r.ok ? await r.json().catch(() => null) : null;
  return j?.success ? j.data as T : null;
}

export default function AiUsageOverview() {
  const { t } = useTranslation('admin');
  const { formatDateTime } = useTimeFormat();
  const [ov, setOv] = useState<Overview | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [dev, setDev] = useState<Dev | null>(null);
  const [devFailed, setDevFailed] = useState(false);
  const [day, setDay] = useState<string | null>(null);

  const load = useCallback(async () => {
    const d = await getJson<Overview>('/api/admin/ai-usage/overview');
    if (d) setOv(d);
    setFailed(!d);
  }, []);
  const loadDev = useCallback(async () => {
    const d = await getJson<Dev>('/api/admin/ai-usage/dev?days=31');
    if (d) setDev(d);
    setDevFailed(!d);
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (open) void loadDev(); }, [open, loadDev]);
  useVisibilityRefresh(() => { void load(); if (open) void loadDev(); });

  if (!ov) return <Card data-testid="aiu-overview">{failed ? <ErrLine>{t('aiUsage.ov.failed')}</ErrLine> : <Dim>{t('aiUsage.loading')}</Dim>}</Card>;

  const cells = (p: Pair, none: string, strong = false) => (['today', 'month'] as const).map((k) => (
    p && p[k] !== null ? <Num key={k} $strong={strong}>{money(p[k] as number)}</Num> : <Off key={k}>{none}</Off>
  ));
  const unknown = t('aiUsage.ov.unknown') as string;
  const openaiNone = (ov.openai_connected ? t('aiUsage.openai.failed') : t('aiUsage.openai.off')) as string;
  const at = ov.dev_sync?.last_received_at || null;
  const stale = !!at && Date.now() - new Date(at).getTime() > STALE_MS;

  return (
    <Card data-testid="aiu-overview">
      <CardTitle>{t('aiUsage.ov.title')}</CardTitle>
      <Hint>{t('aiUsage.ov.hint')}</Hint>
      {failed && <ErrLine>{t('aiUsage.ov.failed')}</ErrLine>}
      <Head $cols={COLS}><span>{t('aiUsage.ov.where')}</span><span>{t('aiUsage.today')}</span><span>{t('aiUsage.ov.month')}</span></Head>
      <Row $cols={COLS} data-testid="aiu-ov-production"><Label>{t('aiUsage.ov.production')}</Label>{cells(ov.production, unknown)}</Row>
      <RowBtn type="button" $cols={COLS} $on={open} aria-expanded={open} data-testid="aiu-ov-development" onClick={() => setOpen(!open)}>
        <Who><Label>{t('aiUsage.ov.development')}</Label><Open>{open ? t('aiUsage.ov.close') : t('aiUsage.ov.open')}</Open></Who>
        {cells(ov.development, ov.dev_sync && !at ? t('aiUsage.openai.off') as string : unknown)}
      </RowBtn>
      <Row $cols={COLS} data-testid="aiu-ov-total"><Label>{t('aiUsage.ov.total')}</Label>{cells(ov.total, unknown, true)}</Row>
      <Row $cols={COLS} data-testid="aiu-ov-openai"><Who><Label>{t('aiUsage.ov.openai')}</Label>{ov.openai_connected && <Wrap>{t('aiUsage.ov.openaiHint')}</Wrap>}</Who>{cells(ov.openai, openaiNone, true)}</Row>
      {ov.openai_projects.map((p, i) => (
        <Row key={`${p.name}-${i}`} $cols={O_COLS}><Sub2 title={p.name || undefined}>{p.name || t('aiUsage.openai.noProject')}</Sub2><Num>{money(p.usd)}</Num></Row>
      ))}
      <Row $cols={COLS} data-testid="aiu-ov-diff"><Who><Label>{t('aiUsage.ov.diff')}</Label><Wrap>{t('aiUsage.ov.diffHint')}</Wrap></Who>{cells(ov.diff, unknown)}</Row>
      {ov.cue_agent && (
        <Row $cols={COLS} data-testid="aiu-ov-cue-agent"><Who><Label>{t('aiUsage.ov.cueAgent')}</Label><Wrap>{t('aiUsage.ov.cueAgentHint')}</Wrap></Who>{cells(ov.cue_agent, unknown)}</Row>
      )}
      <Foot $warn={stale || !!ov.dev_sync?.pending_dates} data-testid="aiu-ov-sync">
        {ov.server === 'development' ? t('aiUsage.ov.devServer')
          : !at ? t('aiUsage.ov.neverReceived')
            : `${t('aiUsage.ov.received', { at: formatDateTime(at) })}${stale ? ` · ${t('aiUsage.ov.stale')}` : ''}${ov.dev_sync?.pending_dates ? ` · ${t('aiUsage.ov.pending', { count: ov.dev_sync.pending_dates })}` : ''}`}
      </Foot>

      {open && (
        <Detail data-testid="aiu-dev">
          <CardTitle>{t('aiUsage.ov.devTitle')}{dev ? ` · ${money(dev.cost_usd)} · ${t('aiUsage.calls')} ${n(dev.calls)}` : ''}</CardTitle>
          <Hint>{t('aiUsage.ov.devHint')}</Hint>
          {devFailed && <ErrLine>{t('aiUsage.ov.failed')}</ErrLine>}
          {!dev ? (!devFailed && <Dim>{t('aiUsage.loading')}</Dim>) : dev.daily.length === 0 ? <Dim>{t('aiUsage.emptyTitle')}</Dim> : (
            <>
              <Head $cols={P_COLS}><span>{t('aiUsage.ov.date')}</span><span>{t('aiUsage.calls')}</span><span>{t('aiUsage.cost')}</span></Head>
              {dev.daily.map((d) => {
                const on = day === d.date;
                return (
                  <div key={d.date}>
                    <RowBtn type="button" $cols={P_COLS} $on={on} aria-expanded={on} data-testid={`aiu-dev-${d.date}`} onClick={() => setDay(on ? null : d.date)}>
                      <Key>{d.date}</Key><Num>{n(d.calls)}</Num><Num $strong>{money(d.cost_usd)}</Num>
                    </RowBtn>
                    {on && dev.rows.filter((r) => r.date === d.date).map((r) => (
                      <Row key={`${r.source}-${r.purpose}-${r.test}-${r.model}`} $cols={P_COLS}>
                        <Who>
                          <Sub2 title={r.purpose}>{r.source === 'qnote' ? `${t('aiUsage.qnote')} · ${r.purpose}` : r.purpose}</Sub2>
                          <Indent><Mail title={r.model}>{r.model} · {r.test ? t('aiUsage.ov.test', { name: r.test }) : t('aiUsage.ov.noTest')}</Mail></Indent>
                        </Who>
                        <Num>{n(r.calls)}</Num>
                        <Num>{money(r.cost_usd)}</Num>
                      </Row>
                    ))}
                  </div>
                );
              })}
              {dev.capped && <Hint>{t('aiUsage.ov.capped')}</Hint>}
            </>
          )}
        </Detail>
      )}
    </Card>
  );
}

const Label = styled.span`color: #334155; min-width: 0; overflow-wrap: anywhere; line-height: 1.35;`;
const Open = styled.span`font-size: 0.6875rem; font-weight: 600; color: #0d9488;`;
const Wrap = styled.span`font-size: 0.6875rem; color: #94a3b8; line-height: 1.4; overflow-wrap: anywhere;`;
const Foot = styled.div<{ $warn: boolean }>`padding-top: 8px; font-size: 0.75rem; line-height: 1.5; color: ${(p) => (p.$warn ? '#b45309' : '#64748b')}; font-weight: ${(p) => (p.$warn ? 600 : 400)};`;
const Detail = styled.div`margin-top: 14px; padding-top: 14px; border-top: 1px solid #e2e8f0;`;
const Indent = styled.span`display: flex; padding-left: 12px; min-width: 0;`;
