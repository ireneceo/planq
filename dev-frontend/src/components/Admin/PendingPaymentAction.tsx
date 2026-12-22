// 미결제 행의 오른쪽 자리 — 결제 이력·구독 관리가 같이 쓴다 (2026-12-22)
//   Irene: «입금완료처리 버튼은 입금했다고 고객에게 액션 받을 때 나오게 하고 그 전엔 입금대기로»
//   고객이 «입금했어요» 를 눌렀으면(notify_paid_at) children(= 그 화면의 초록 버튼), 아니면 «입금 대기» 표시.
//   ★ 약한 글자 버튼은 남긴다 — 이체만 하고 «입금했어요» 를 안 누른 고객을 처리할 길이 없어진다. 부르는 쪽이 확인창을 띄운다.
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

interface Props {
  notified: boolean;
  /** 계좌이체로 받을 청구인가 — 카드·달러는 «입금» 이 아니라 «결제» 를 기다린다 */
  deposit: boolean;
  disabled?: boolean;
  testId: string;
  onForce: () => void;
  children: React.ReactNode;
}

const PendingPaymentAction: React.FC<Props> = ({ notified, deposit, disabled, testId, onForce, children }) => {
  const { t } = useTranslation('admin');
  if (notified) return <>{children}</>;
  return (
    <Waiting>
      <Chip data-testid={`${testId}-waiting`}>
        {deposit ? t('payments.waitingDeposit', '입금 대기') : t('payments.waitingPayment', '결제 대기')}
      </Chip>
      <Force type="button" disabled={disabled} onClick={onForce} data-testid={`${testId}-force`}>
        {t('payments.markPaidWithoutNotice', '통보 없이 입금 확인')}
      </Force>
    </Waiting>
  );
};

export default PendingPaymentAction;

const Waiting = styled.div`
  display: flex; flex-direction: column; align-items: center; gap: 2px;
  /* 행이 세로로 접히는 폭(두 화면 Row 와 같은 값) — 왼쪽에 나란히 */
  @media (max-width: 768px) { flex-direction: row; gap: 6px; }
`;
const Chip = styled.span`
  padding: 6px 12px; font-size: 0.8125rem; font-weight: 600; white-space: nowrap;
  background: #F1F5F9; color: #64748B; border-radius: 8px;
`;
const Force = styled.button`
  padding: 6px 8px; font-size: 0.75rem; font-weight: 500; white-space: nowrap;
  background: transparent; color: #64748B; border: none; border-radius: 6px; cursor: pointer;
  text-decoration: underline; text-underline-offset: 2px;
  &:hover:not(:disabled) { color: #0F766E; }
  &:focus-visible { outline: 2px solid rgba(15, 118, 110, 0.5); outline-offset: 2px; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
