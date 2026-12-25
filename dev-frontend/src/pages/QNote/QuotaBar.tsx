// 이번 달 녹음 시간이 다 돼 갈 때·다 썼을 때 — «AI 받아쓰기만 멈추고 나머지는 그대로» + 승인.
//   Irene 2026-12-23 «그냥 작동이 꺼지면 안되고 이제 ai 사용이 멈춘다 승인하라고 알려야지. 사용은 가능하다고»
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import LimitApproveAction from '../../components/Common/LimitApproveAction';
import MemberCapAction from '../../components/Common/MemberCapAction';

/** null = 여유 있음 · seconds 0 = 멈춤 · N = 약 N초 뒤 한도 끝(grace 면 한도는 이미 끝났고 N초 뒤 멈춤 — 하던 녹음 30분 유예) */
export type QuotaLeft = { seconds: number; grace?: boolean; member?: boolean } | null;   // member = 워크스페이스가 아니라 관리자가 정한 내 한도

interface Props { left: QuotaLeft; businessId: number | null | undefined; onApproved: () => void }

const QuotaBar: React.FC<Props> = ({ left, businessId, onApproved }) => {
  const { t } = useTranslation('qnote');
  if (left === null || !businessId) return null;
  const minutes = Math.ceil(left.seconds / 60);
  const key = left.seconds <= 0 ? 'stopped' : left.grace ? 'grace' : 'soon';
  return (
    <Bar role="alert" data-testid="qnote-quota-bar" data-left={left.seconds} data-grace={left.grace ? 1 : 0}>
      <span>{t(`page.quota.${key}${left.member ? 'Member' : ''}`, { minutes })}</span>
      {left.member
        ? <MemberCapAction businessId={businessId} kind="qnote" />
        : <LimitApproveAction businessId={businessId} kind="qnote" showReset onApproved={onApproved} />}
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
