// 업무 상세의 «받은 원문» — 붙여 넣어 만든 업무에만, 접힌 채 읽기 전용 (docs/FIRST_DAY_DESIGN.md §5)
//   서버가 직원에게만 싣는다(received_source). 지우기는 작성자·대표·관리자 — 확인창을 한 번 거친다(되돌릴 수 없다).
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import ConfirmDialog from '../Common/ConfirmDialog';

export interface ReceivedSourceValue { text: string; created_at: string; can_delete: boolean }

const ReceivedSource: React.FC<{ taskId: number; value: ReceivedSourceValue; onDeleted: () => void }> = ({ taskId, value, onDeleted }) => {
  const { t } = useTranslation('qtask');
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const remove = async () => {
    setAsking(false);
    const r = await apiFetch(`/api/tasks/${taskId}/source`, { method: 'DELETE' }).catch(() => null);
    if (r?.ok) onDeleted(); else setFailed(true);
  };
  return (
    <Wrap data-testid="received-source">
      <Toggle type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid="received-source-toggle">
        {t('receivedSource.title')} <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </Toggle>
      {open && <>
        <Text data-testid="received-source-text">{value.text}</Text>
        {value.can_delete && <Del type="button" onClick={() => setAsking(true)} data-testid="received-source-delete">{t('receivedSource.delete')}</Del>}
        {failed && <Fail role="alert">{t('receivedSource.failed')}</Fail>}
      </>}
      <ConfirmDialog isOpen={asking} onClose={() => setAsking(false)} onConfirm={() => { void remove(); }}
        title={t('receivedSource.confirmTitle') as string} message={t('receivedSource.confirmBody') as string} confirmText={t('receivedSource.delete') as string} variant="danger" />
    </Wrap>
  );
};
export default ReceivedSource;

const Wrap = styled.div`margin-top: 8px;`;
const Toggle = styled.button`
  background: none; border: none; padding: 0; min-height: 36px; cursor: pointer; font-size: 0.8125rem; font-weight: 600; color: #475569;
  &:hover { color: #0F766E; }
`;
const Text = styled.div`
  white-space: pre-wrap; overflow-wrap: anywhere; font-size: 0.8125rem; line-height: 1.6; color: #334155;
  background: #F8FAFC; border-left: 3px solid #CBD5E1; border-radius: 4px; padding: 10px 12px;
`;
const Del = styled.button`
  background: none; border: none; padding: 0; min-height: 36px; cursor: pointer; font-size: 0.75rem; font-weight: 600; color: #64748B;
  &:hover { color: #DC2626; }
`;
const Fail = styled.div`font-size: 0.75rem; color: #DC2626;`;
