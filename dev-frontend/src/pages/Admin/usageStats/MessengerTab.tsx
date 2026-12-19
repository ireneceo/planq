// 관리자 > 사용 통계 > 메신저 알림 — 이 달 종류별·워크스페이스별 건수·크레딧·원가(추정) · 켠 워크스페이스 수
//   서버: GET /api/admin/usage-stats/messenger?month=YYYY-MM (services/messenger/usage.adminMonth). 설계 docs/messenger-integration/STEP1_CREDITS_DESIGN.md §3-12.
//   원가는 단가표(config/messengerRates) 추정값 — 실제 청구서와의 대조는 실발송(S3) 때.
import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import EmptyState from '../../../components/Common/EmptyState';
import { SegmentedToggle, SegmentedBtn } from '../../../components/Common/segmentedToggle';
import { apiFetch } from '../../../contexts/AuthContext';
import { useVisibilityRefresh } from '../../../hooks/useVisibilityRefresh';
import { Card, CardTitle, Dim, ErrLine, Head, Hint, Key, Note, Num, Row, Stat, StatLabel, StatNum, Stats, n } from './kit';

interface Data {
  period: string;
  total: { sent: number; cost_krw: number; credits: number };
  by_kind: Array<{ kind: string; channel: string; sent: number; cost_krw: number; credits: number }>;
  enabled_workspaces: number;
  credit_revenue_krw: number;
  credit_revenue_usd?: number;   // 달러 충전(카드) — 원화와 따로
  workspaces: Array<{ business_id: number; name: string | null; sent: number; credits: number; cost_krw: number }>;
}
const KIND_COLS = 'minmax(0, 1fr) 64px 72px 84px';
const WS_COLS = 'minmax(0, 1fr) 64px 72px 84px';

// KST 이 달·지난 달 'YYYY-MM'
function months(): string[] {
  const k = new Date(Date.now() + 9 * 3600 * 1000);
  const y = k.getUTCFullYear(); const m = k.getUTCMonth();
  const prev = new Date(Date.UTC(y, m - 1, 1));
  return [`${y}-${String(m + 1).padStart(2, '0')}`, `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, '0')}`];
}

export default function MessengerTab() {
  const { t } = useTranslation('admin');
  const [cur, prev] = months();
  const [month, setMonth] = useState(cur);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/admin/usage-stats/messenger?month=${month}`);
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setErr(j?.message || `HTTP ${r.status}`); return; }
      setData(j.data); setErr(null);
    } finally { setLoading(false); }
  }, [month]);
  useEffect(() => { setLoading(true); void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });
  const won = (v: number) => t('usageStats.messenger.won', { v: n(v) });

  return (
    <>
      <Note>{t('usageStats.messenger.note')}</Note>
      <MonthRow><SegmentedToggle role="radiogroup" aria-label={t('usageStats.messenger.month') as string}>
        {[cur, prev].map((m) => (
          <SegmentedBtn key={m} type="button" role="radio" aria-checked={month === m} $active={month === m} onClick={() => setMonth(m)} data-testid={`us-msg-month-${m}`}>
            {m === cur ? t('usageStats.messenger.thisMonth') : t('usageStats.messenger.lastMonth')} · {m}
          </SegmentedBtn>
        ))}
      </SegmentedToggle></MonthRow>
      {err && <ErrLine>{err}</ErrLine>}
      {loading && !data ? <Dim>{t('usageStats.loading')}</Dim> : !data ? null : (
        <>
          <Stats data-testid="us-msg-stats">
            <Stat><StatNum>{n(data.total.sent)}</StatNum><StatLabel>{t('usageStats.messenger.sent')}</StatLabel></Stat>
            <Stat><StatNum>{won(data.total.cost_krw)}</StatNum><StatLabel>{t('usageStats.messenger.cost')}</StatLabel></Stat>
            <Stat><StatNum>{n(data.total.credits)}</StatNum><StatLabel>{t('usageStats.messenger.credits')}</StatLabel></Stat>
            <Stat><StatNum>{n(data.enabled_workspaces)}</StatNum><StatLabel>{t('usageStats.messenger.enabled')}</StatLabel></Stat>
            <Stat><StatNum>{won(data.credit_revenue_krw)}{data.credit_revenue_usd ? ` + $${data.credit_revenue_usd.toLocaleString()}` : ''}</StatNum><StatLabel>{t('usageStats.messenger.revenue')}</StatLabel></Stat>
          </Stats>
          {data.total.sent === 0 ? (
            <EmptyState title={t('usageStats.messenger.emptyTitle') as string} description={t('usageStats.messenger.emptyDesc') as string} />
          ) : (
            <>
              <Card data-testid="us-msg-kinds">
                <CardTitle>{t('usageStats.messenger.byKind')}</CardTitle>
                <Hint>{t('usageStats.messenger.byKindHint')}</Hint>
                <Head $cols={KIND_COLS}><span>{t('usageStats.messenger.colKind')}</span><Num as="span">{t('usageStats.messenger.colSent')}</Num><Num as="span">{t('usageStats.messenger.colCredits')}</Num><Num as="span">{t('usageStats.messenger.colCost')}</Num></Head>
                {data.by_kind.map((k) => (
                  <Row key={`${k.kind}-${k.channel}`} $cols={KIND_COLS}>
                    <Key>{t(`usageStats.messenger.kind.${k.kind}`, { defaultValue: k.kind })} · {t(`usageStats.messenger.ch.${k.channel}`, { defaultValue: k.channel })}</Key>
                    <Num>{n(k.sent)}</Num><Num>{n(k.credits)}</Num><Num $strong>{won(k.cost_krw)}</Num>
                  </Row>
                ))}
              </Card>
              <Card data-testid="us-msg-workspaces">
                <CardTitle>{t('usageStats.messenger.byWorkspace')}</CardTitle>
                <Head $cols={WS_COLS}><span>{t('usageStats.messenger.colWorkspace')}</span><Num as="span">{t('usageStats.messenger.colSent')}</Num><Num as="span">{t('usageStats.messenger.colCredits')}</Num><Num as="span">{t('usageStats.messenger.colCost')}</Num></Head>
                {data.workspaces.length === 0 ? <Dim>{t('usageStats.messenger.noWorkspace')}</Dim> : data.workspaces.map((w) => (
                  <Row key={w.business_id} $cols={WS_COLS}>
                    <Key>{w.name || `#${w.business_id}`}</Key>
                    <Num>{n(w.sent)}</Num><Num>{n(w.credits)}</Num><Num $strong>{won(w.cost_krw)}</Num>
                  </Row>
                ))}
              </Card>
            </>
          )}
        </>
      )}
    </>
  );
}

const MonthRow = styled.div`margin-bottom: 14px;`;
