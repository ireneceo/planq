// 이번 달 녹음 시간이 다 돼 갈 때·다 썼을 때 — «AI 받아쓰기만 멈추고 나머지는 그대로» + 승인.
//   Irene 2026-12-23 «그냥 작동이 꺼지면 안되고 이제 ai 사용이 멈춘다 승인하라고 알려야지. 사용은 가능하다고»
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import LimitApproveAction from '../../components/Common/LimitApproveAction';

/** null = 여유 있음 · 0 = 다 써서 멈춤 · N = 약 N초 뒤 멈춤 */
export type QuotaLeft = number | null;

interface Props { left: QuotaLeft; businessId: number | null | undefined; onApproved: () => void }

const QuotaBar: React.FC<Props> = ({ left, businessId, onApproved }) => {
  const { t } = useTranslation('qnote');
  if (left === null || !businessId) return null;
  const minutes = Math.ceil(left / 60);
  return (
    <Bar role="alert" data-testid="qnote-quota-bar" data-left={left}>
      <span>{left > 0 ? t('page.quota.soon', { minutes }) : t('page.quota.stopped')}</span>
      <LimitApproveAction businessId={businessId} kind="qnote" showReset onApproved={onApproved} />
    </Bar>
  );
};

export default QuotaBar;

const Bar = styled.div`
  display: flex; flex-direction: column; gap: 8px;
  margin: 12px 32px 0; padding: 12px 14px;
  background: #fffbeb; color: #92400e; border: 1px solid #fde68a; border-radius: 8px;
  font-size: 0.8125rem; line-height: 1.5;
  @media (max-width: 768px) { margin: 12px 16px 0; }
`;
