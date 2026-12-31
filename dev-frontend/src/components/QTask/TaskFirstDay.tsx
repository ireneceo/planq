// 업무 상세의 첫날 도움 — 고객 링크 문장 복사 · 초대로 막 들어온 사람의 «여기서 막히셨나요?».
//   첫날 흐름이 있는 워크스페이스(first_request)의 직원에게만. 이미 쓰는 곳에는 아무것도 더하지 않는다(D147).
import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { inFirstDayWorkspace } from '../../utils/firstGate';
import StuckHelp from '../Common/StuckHelp';
import ClientLinkLine from './ClientLinkLine';

const TaskFirstDay: React.FC<{ taskId: number; clientId?: number | null }> = ({ taskId, clientId }) => {
  const { user } = useAuth();
  const [invited] = useState(() => new URLSearchParams(window.location.search).get('from') === 'invite');
  const bizId = Number(user?.business_id) || 0;
  if (!bizId || !inFirstDayWorkspace(user)) return null;
  return (
    <>
      {clientId ? <ClientLinkLine key={`cl-${taskId}`} businessId={bizId} clientId={clientId} /> : null}
      {invited && <StuckHelp screen="invited" businessId={bizId} />}
    </>
  );
};
export default TaskFirstDay;
