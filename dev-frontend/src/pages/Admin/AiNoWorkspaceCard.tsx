// «워크스페이스 없음» 을 사람 말로 — 회의 기록(예전) / PlanQ 자체 작업 / 회사 확인 안 됨 (2026-12-25)
//   나누는 술어는 서버 services/aiUsageNoWorkspace. 셋의 합 = 워크스페이스 표의 «워크스페이스 없음» 줄.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardTitle, Hint, Head, RowBtn, Row, Who, Key, Num, Sub2, P_COLS, money, n } from './aiUsageKit';

export interface NoWorkspaceKind {
  key: 'meeting_old' | 'platform' | 'unresolved'; cost_usd: number; calls: number; blocked_calls: number;
  purposes: Array<{ source: string; purpose: string; calls: number; cost_usd: number }>;
}

export default function AiNoWorkspaceCard({ kinds }: { kinds: NoWorkspaceKind[] }) {
  const { t } = useTranslation('admin');
  const [open, setOpen] = useState<string | null>(null);
  if (!kinds.some((k) => k.calls + k.blocked_calls > 0)) return null;
  return (
    <Card data-testid="aiu-nows">
      <CardTitle>{t('aiUsage.nows.title')}</CardTitle>
      <Hint>{t('aiUsage.nows.hint')}</Hint>
      <Head $cols={P_COLS}><span>{t('aiUsage.colGroup')}</span><span>{t('aiUsage.calls')}</span><span>{t('aiUsage.cost')}</span></Head>
      {kinds.map((k) => {
        const on = open === k.key;
        return (
          <div key={k.key}>
            <RowBtn type="button" $cols={P_COLS} $on={on} aria-expanded={on} data-testid={`aiu-nows-${k.key}`} onClick={() => setOpen(on ? null : k.key)}>
              <Who><Key $muted={k.calls === 0}>{t(`aiUsage.nows.${k.key}`)}</Key><Hint style={{ margin: 0 }}>{t(`aiUsage.nows.${k.key}Hint`)}</Hint></Who>
              <Num>{n(k.calls)}</Num>
              <Num $strong>{money(k.cost_usd)}</Num>
            </RowBtn>
            {on && k.purposes.map((p) => (
              <Row key={`${p.source}-${p.purpose}`} $cols={P_COLS}>
                <Sub2 title={p.purpose}>{p.source === 'qnote' ? `${t('aiUsage.qnote')} · ${p.purpose}` : p.purpose}</Sub2>
                <Num>{n(p.calls)}</Num>
                <Num>{money(p.cost_usd)}</Num>
              </Row>
            ))}
          </div>
        );
      })}
    </Card>
  );
}
