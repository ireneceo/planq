// «새 일정» 단추 — QCalendarPage 에서 뺐다(800줄 문턱). 폰에서는 아이콘만.
import React from 'react';
import styled from 'styled-components';

const NewEventButton: React.FC<{ label: string; onClick: () => void }> = ({ label, onClick }) => (
  <Btn onClick={onClick} type="button" title={label} aria-label={label} data-testid="calendar-new-event">
    <Icon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
      <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
    </Icon>
    <Text>{label}</Text>
  </Btn>
);

export default NewEventButton;

const Btn = styled.button`
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  padding: 0 12px; height: 32px; border-radius: 8px; font-size: 0.8125rem; font-weight: 600;
  background: #14B8A6; color: #fff; border: none; cursor: pointer; white-space: nowrap;
  &:hover { background: #0F766E; }
  @media (max-width: 640px) { width: 32px; padding: 0; }
`;
const Icon = styled.svg`
  width: 16px; height: 16px; flex-shrink: 0;
`;
const Text = styled.span`
  @media (max-width: 640px) { display: none; }
`;
