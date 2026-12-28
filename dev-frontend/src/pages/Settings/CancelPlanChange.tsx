// 요금제를 바꾸려다 만 미결제 청구 취소 — 버튼 + 확인 창 (2026-12-28 D115 · 서버 services/planChangeCancel)
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { cancelPendingChange } from '../../services/plan';

const CancelPlanChange: React.FC<{ businessId: number; planName: string; onDone: () => Promise<void> | void }> = ({ businessId, planName, onDone }) => {
  const { t } = useTranslation('plan');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    setError('');
    const e = await cancelPendingChange(businessId);
    if (e) setError(t(e === 'card_payment_in_progress' ? 'checkout.errors.cardInProgress' : e === 'card_session_check_failed' ? 'checkout.errors.cardCheckFailed' : 'changeCancel.failed') as string);
    await onDone();
  };
  return (
    <Wrap>
      <Btn type="button" data-testid="plan-change-cancel" onClick={() => setOpen(true)}>{t('changeCancel.cta')}</Btn>
      {error && <Err role="alert">{error}</Err>}
      {open && (
        <ConfirmDialog isOpen title={t('changeCancel.title') as string} message={t('changeCancel.message', { plan: planName }) as string}
          confirmText={t('changeCancel.ok') as string} variant="info" onConfirm={run} onClose={() => setOpen(false)} />
      )}
    </Wrap>
  );
};
export default CancelPlanChange;

const Wrap = styled.div`display: flex; flex-direction: column; align-items: center; gap: 4px;`;
const Btn = styled.button`
  min-height: 36px; padding: 0 10px; border: none; background: transparent; cursor: pointer;
  color: #475569; font-size: 0.8125rem; font-weight: 600; text-decoration: underline; white-space: nowrap;
  &:hover { color: #0F172A; }
`;
const Err = styled.div`font-size: 0.75rem; color: #B91C1C;`;
