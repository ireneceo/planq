// 업무 상세 담당자 칸 아래 — 초대 수락을 기다리는 꼬리 + «이메일로 맡기기»(접힘). 규칙은 DelegateByEmail·서버 task_delegate.
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import DelegateByEmail from './DelegateByEmail';

export interface PendingAssign { email: string; ended: boolean }

const DelegateRow: React.FC<{ task: { id: number; title: string }; pending?: PendingAssign | null; canInvite: boolean; workspaceName: string; onChanged: () => void }> = ({ task, pending, canInvite, workspaceName, onChanged }) => {
  const { t } = useTranslation('qtask');
  const [open, setOpen] = useState(false);
  if (!pending && !canInvite) return null;
  return (
    <Wrap>
      {pending && <Tail data-testid="delegate-pending">{t(pending.ended ? 'delegate.ended' : 'delegate.waiting', { email: pending.email, interpolation: { escapeValue: false } })}</Tail>}
      {canInvite && (!pending || pending.ended) && (open
        ? <DelegateByEmail tasks={[task]} workspaceName={workspaceName} autoFocus onDone={() => { setOpen(false); onChanged(); }} />
        : <Opener type="button" onClick={() => setOpen(true)} data-testid="delegate-open">{t('delegate.open')}</Opener>)}
    </Wrap>
  );
};
export default DelegateRow;

const Wrap = styled.div`grid-column: 1 / -1; display: flex; flex-direction: column; gap: 4px; min-width: 0;`;
const Tail = styled.div`font-size: 0.75rem; color: #92400E; line-height: 1.5; overflow-wrap: anywhere;`;
const Opener = styled.button`
  align-self: flex-start; background: none; border: none; padding: 0; min-height: 32px; cursor: pointer;
  font-size: 0.75rem; font-weight: 600; color: #0F766E; &:hover { text-decoration: underline; }
`;
