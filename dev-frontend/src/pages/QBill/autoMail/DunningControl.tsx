// 고객별·청구서별 자동 독촉 켬/끔 한 칸 — 청구서 상세와 고객 «증빙 정보» 가 같이 쓴다
import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PlanQSelect, { type PlanQSelectOption } from '../../../components/Common/PlanQSelect';
import { onSocket } from '../../../services/socket';
import { actDunning, getDunning, setDunning, type AutoMailError, type DunningMode, type DunningStateView } from '../../../services/autoMail';
import EnableDunningModal from './EnableDunningModal';
import { Muted, Note, SmallBtn, useAutoMailError, useSendTime } from './ui';

interface Props { businessId: number; scope: 'client' | 'invoice'; refId: number; canEdit: boolean; /** 이 값이 바뀌면 다시 읽는다(청구서 updated_at 등) */ rev?: string | null }

export default function DunningControl({ businessId, scope, refId, canEdit: allowed, rev }: Props) {
  const { t } = useTranslation('qbill');
  const when = useSendTime();
  const errorText = useAutoMailError();
  const [st, setSt] = useState<DunningStateView | null>(null);
  const [ask, setAsk] = useState<DunningMode | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(() => { getDunning(businessId, scope, refId).then(setSt).catch(() => setSt(null)); }, [businessId, scope, refId]);
  useEffect(() => { load(); return onSocket('auto_mail:updated', load); }, [load, rev]);
  if (!st) return null;
  const canEdit = allowed && st.can_edit;

  // autosave-exempt: 켤 때는 확인 창을 거쳐야 해서 고르는 즉시 저장하지 않는다
  const save = async (mode: DunningMode, confirmed = false) => {
    setBusy(true); setError('');
    try { setSt(await setDunning(businessId, scope, refId, mode, confirmed)); setAsk(null); }
    catch (e) { if ((e as AutoMailError).code === 'confirm_required') setAsk(mode); else { setAsk(null); setError(errorText(e)); } }
    finally { setBusy(false); }
  };
  const act = async (id: number, kind: 'exclude' | 'resume') => {
    setBusy(true); setError('');
    try { await actDunning(businessId, id, kind); } catch (e) { setError(errorText(e)); } finally { setBusy(false); load(); }
  };
  const options: PlanQSelectOption[] = [
    { value: 'inherit', label: t('autoMail.control.inherit', { state: t(st.workspace_on ? 'autoMail.state.on' : 'autoMail.state.off') }) as string },
    { value: 'on', label: t('autoMail.control.on') as string }, { value: 'off', label: t('autoMail.control.off') as string },
  ];
  const next = st.rows.find((r) => r.status === 'planned' || r.status === 'held');
  const sent = st.rows.filter((r) => r.status === 'sent').length;
  return (
    <Wrap data-testid={`auto-dunning-${scope}`}>
      <Line>
        <Label>{t('autoMail.control.label')}</Label>
        <Sel><PlanQSelect size="sm" isDisabled={!canEdit || busy} options={options} value={options.find((o) => o.value === st.mode) || null}
          onChange={(o) => { const m = (o as PlanQSelectOption | null)?.value as DunningMode | undefined; if (m && m !== st.mode) void save(m); }} /></Sel>
      </Line>
      {scope === 'client' && <Muted>{t(st.on ? 'autoMail.control.clientOn' : 'autoMail.control.clientOff')}</Muted>}
      {scope === 'invoice' && next && (
        <Line>
          <Muted data-testid="auto-dunning-next">{next.status === 'held' ? t('autoMail.upcoming.held', { reason: t(`autoMail.reason.${next.reason}`, { defaultValue: next.reason || '' }) }) : t('autoMail.nextSend', { when: when(next.send_at) })}</Muted>
          {canEdit && next.status === 'held' && next.reason !== 'no_staff' && next.reason !== 'no_recipient' && <SmallBtn type="button" disabled={busy} onClick={() => act(next.id, 'resume')}>{t('autoMail.upcoming.resume')}</SmallBtn>}
          {canEdit && <SmallBtn type="button" disabled={busy} onClick={() => act(next.id, 'exclude')}>{t('autoMail.upcoming.exclude')}</SmallBtn>}
        </Line>
      )}
      {scope === 'invoice' && !next && st.on && <Muted>{t(sent >= st.max ? 'autoMail.control.doneMax' : st.rows.some((r) => r.status === 'skipped') ? 'autoMail.control.stopped' : 'autoMail.control.noNext', { n: sent })}</Muted>}
      {scope === 'invoice' && st.mode === 'off' && st.rows.some((r) => r.reason === 'payment_undone') && <Muted data-testid="auto-dunning-undone">{t('autoMail.control.undone')}</Muted>}
      {error && <Note $tone="warn">{error}</Note>}
      {ask && <EnableDunningModal businessId={businessId} scope={scope} refId={refId} busy={busy} onClose={() => setAsk(null)} onConfirm={() => save(ask, true)} />}
    </Wrap>
  );
}

const Wrap = styled.div`display: flex; flex-direction: column; gap: 6px; margin-top: 8px;`;
const Line = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap;`;
const Label = styled.span`font-size: 0.75rem; font-weight: 600; color: #475569;`;
const Sel = styled.div`min-width: 210px; max-width: 100%;`;
