// «삭제된 파일 N개» 자리표시 — 원본 파일을 휴지통에 넣어 채팅에서 빠진 첨부 (2026-12-08 · Fable 설계 qmxee0csz 1).
//   이름·주소 없이 개수만. 서버가 직원 응답에만 removed_attachment_count 를 싣고, 화면도 고객에게는 그리지 않는다.
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

const RemovedAttachNote: React.FC<{ count?: number }> = ({ count }) => {
  const { t } = useTranslation('qtalk');
  if (!count || count <= 0) return null;
  return (
    <Note data-testid="chat-attach-removed">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" />
      </svg>
      {t('chat.attachRemoved', { count, defaultValue: '삭제된 파일 {{count}}개' })}
    </Note>
  );
};

const Note = styled.div`
  display: inline-flex; align-items: center; gap: 6px; margin-top: 6px;
  padding: 6px 10px; border: 1px dashed #CBD5E1; border-radius: 8px;
  color: #64748B; font-size: 0.75rem; background: #F8FAFC;
`;

export default RemovedAttachNote;
