// 나갈 예정·멈춘 독촉과 공휴일에 미뤄진 발행 — 설정 «자동 메일» 과 전날 알림에서 여는 창이 같은 목록을 쓴다
import { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../../../components/Common/StandardModal';
import { onSocket } from '../../../services/socket';
import { useVisibilityRefresh } from '../../../hooks/useVisibilityRefresh';
import { actDunning, getUpcoming, type UpcomingView } from '../../../services/autoMail';
import { Muted, Note, SmallBtn, useAutoMailError, useSendTime } from './ui';

export default function UpcomingReminders({ businessId, onChanged }: { businessId: number; onChanged?: () => void }) {
  const { t } = useTranslation('qbill');
  const when = useSendTime();
  const errorText = useAutoMailError();
  const [data, setData] = useState<UpcomingView | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const load = useCallback(() => { getUpcoming(businessId).then((d) => { setData(d); setError(''); }).catch((e) => setError(errorText(e))); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [businessId]);
  useEffect(() => {
    load();
    const later = () => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(load, 250); };
    const offs = [onSocket('auto_mail:updated', later), onSocket('invoice:updated', later)];
    return () => { if (timer.current) clearTimeout(timer.current); offs.forEach((f) => f()); };
  }, [load]);
  useVisibilityRefresh(load);

  const act = async (id: number, kind: 'exclude' | 'resume') => {
    if (busy) return;
    setBusy(id);
    try { setData(await actDunning(businessId, id, kind)); setError(''); onChanged?.(); } catch (e) { load(); setError(errorText(e)); } finally { setBusy(null); }
  };
  if (!data) return error ? <Note $tone="warn">{error}</Note> : <Muted>{t('autoMail.loading')}</Muted>;
  return (
    <div data-testid="auto-mail-upcoming">
      {error && <Note $tone="warn">{error}</Note>}
      {!data.dunning.length && !data.deferred.length && <Muted>{t('autoMail.upcoming.empty')}</Muted>}
      {data.dunning.map((d) => (
        <Row key={`d${d.id}`} data-testid={`auto-dunning-row-${d.id}`}>
          <Main>
            <b>{d.client_name ? `${d.client_name} · ${d.title || d.invoice_number}` : d.title || d.invoice_number}</b>
            <span>{d.status === 'held'
              ? t('autoMail.upcoming.held', { reason: t(`autoMail.reason.${d.reason}`, { defaultValue: d.reason || '' }) })
              : t('autoMail.nextSend', { when: when(d.send_at) })}</span>
          </Main>
          {data.can_edit && (
            <Acts>
              {d.status === 'held' && d.reason !== 'no_staff' && d.reason !== 'no_recipient' && <SmallBtn type="button" disabled={busy !== null} onClick={() => act(d.id, 'resume')}>{t('autoMail.upcoming.resume')}</SmallBtn>}
              <SmallBtn type="button" disabled={busy !== null} onClick={() => act(d.id, 'exclude')} data-testid={`auto-dunning-exclude-${d.id}`}>{t('autoMail.upcoming.exclude')}</SmallBtn>
            </Acts>
          )}
        </Row>
      ))}
      {data.deferred.map((d) => (
        <Row key={`h${d.id}`}><Main><b>{d.name}</b><span>{t('autoMail.upcoming.deferred', { when: when(d.send_at) })}</span></Main></Row>
      ))}
    </div>
  );
}

export function UpcomingRemindersModal({ businessId, onClose }: { businessId: number; onClose: () => void }) {
  const { t } = useTranslation('qbill');
  return (
    <StandardModal open onClose={onClose} title={t('autoMail.upcoming.title') as string} size="md">
      <Muted>{t('autoMail.upcoming.desc')}</Muted>
      <UpcomingReminders businessId={businessId} />
    </StandardModal>
  );
}

const Row = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 10px 0; border-bottom: 1px solid #F1F5F9;
  &:last-child { border-bottom: none; }
`;
const Main = styled.div`
  display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1 1 220px;
  b { font-size: 0.8125rem; font-weight: 600; color: #0F172A; overflow-wrap: anywhere; } span { font-size: 0.75rem; color: #64748B; line-height: 1.5; }
`;
const Acts = styled.div`display: flex; gap: 6px; flex-wrap: wrap;`;
