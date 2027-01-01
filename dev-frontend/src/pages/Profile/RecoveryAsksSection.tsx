// 내 계정 > 보안 — 계정 되찾기: 내 계정의 진행 중인 요청(멈추기) · 대표·운영팀이 확인해 줄 요청
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from '../../components/Common/ActionButton';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { Section, SectionTitle, SectionSub, ConnList, ConnRow, ConnInfo, ConnTitle, ConnMeta, ConnActions, DangerBtn } from './integrationStyles';
import { callSecurity, type OwnRecovery, type RecoveryAsk } from './securityApi';

interface Props { own: OwnRecovery | null; asks: RecoveryAsk[]; onChanged: () => void; say: (ok: boolean, text: string) => void }
const RecoveryAsksSection: React.FC<Props> = ({ own, asks, onChanged, say }) => {
  const { t } = useTranslation('profile');
  const { formatDateTime } = useTimeFormat();
  const [ask, setAsk] = useState<{ row: RecoveryAsk; kind: 'approve' | 'stop' } | null>(null);
  const call = async (path: string, done: string) => {
    const r = await callSecurity(path);
    if (r.ok) say(true, t(`security.recovery.done.${done}`) as string); else if (!r.cancelled) say(false, t(r.code === 'recovery_already_handled' || r.code === 'not_found' ? 'security.recovery.gone' : 'security.failed') as string);
    if (!r.cancelled) onChanged();
  };
  const run = () => { const a = ask; setAsk(null); if (a) void call(`/api/auth/security/recovery-asks/${a.row.id}/${a.kind}`, a.kind); };
  return (
    <>
      {own && (
        <Alert role="alert" data-testid="own-recovery">
          <div><strong>{t('security.recovery.ownTitle')}</strong><p>{t(own.ready_at ? 'security.recovery.ownWait' : 'security.recovery.ownAsk', { at: own.ready_at ? formatDateTime(own.ready_at) : '' })}</p></div>
          <ActionButton tone="danger" size="sm" data-testid="own-recovery-stop" onClick={() => { void call('/api/auth/security/recovery/stop', 'stop'); }}>{t('security.recovery.stop')}</ActionButton>
        </Alert>
      )}
      {asks.length > 0 && (
        <Section data-testid="recovery-asks">
          <SectionTitle>{t('security.recovery.title')}</SectionTitle>
          <SectionSub>{t('security.recovery.sub')}</SectionSub>
          <ConnList>
            {asks.map((r) => (
              <ConnRow key={r.id} data-testid="recovery-ask">
                <ConnInfo>
                  <ConnTitle>{r.name}{r.workspace ? ` · ${r.workspace}` : ''}</ConnTitle>
                  <ConnMeta style={{ overflowWrap: 'anywhere' }}>{r.email} · {t('security.recovery.askedAt', { at: formatDateTime(r.asked_at) })}</ConnMeta>
                  <ConnMeta>{t(`security.recovery.status.${r.status}`, { at: r.ready_at ? formatDateTime(r.ready_at) : '', done: r.approvals, needed: r.needed })}</ConnMeta>
                </ConnInfo>
                <ConnActions>
                  <DangerBtn type="button" data-testid="recovery-stop" onClick={() => setAsk({ row: r, kind: 'stop' })}>{t('security.recovery.stop')}</DangerBtn>
                  {r.can_approve && <ActionButton size="sm" data-testid="recovery-approve" onClick={() => setAsk({ row: r, kind: 'approve' })}>{t('security.recovery.approve')}</ActionButton>}
                </ConnActions>
              </ConnRow>
            ))}
          </ConnList>
        </Section>
      )}
      <ConfirmDialog isOpen={!!ask} variant={ask?.kind === 'stop' ? 'danger' : 'info'} title={t(`security.recovery.${ask?.kind || 'stop'}Ask`, { name: ask?.row.name }) as string} message={t(`security.recovery.${ask?.kind || 'stop'}Msg`, { name: ask?.row.name }) as string}
        confirmText={t(`security.recovery.${ask?.kind || 'stop'}`) as string} onClose={() => setAsk(null)} onConfirm={run} />
    </>
  );
};
export default RecoveryAsksSection;
const Alert = styled.div`display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; padding: 14px 16px; margin-bottom: 16px; background: #FEF2F2; border: 1px solid #FECACA; border-radius: 12px; font-size: 0.8125rem; color: #7F1D1D; line-height: 1.6; > div { flex: 1 1 260px; min-width: 0; } strong { font-size: 0.875rem; } p { margin: 4px 0 0; }`;
