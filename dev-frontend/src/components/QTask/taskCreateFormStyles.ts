// 업무 추가 폼의 칸 조각 — TaskCreateForm 과 그 «설정» 줄(TaskCreateSettingsRow)이 같이 쓴다.
import styled from 'styled-components';

export const AddOptRow = styled.div`display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;align-items:start;`;
export const AddOptField = styled.div<{ $full?: boolean }>`${(p) => (p.$full ? 'grid-column:1 / -1;' : '')}min-width:0;display:flex;flex-direction:column;gap:3px;`;
export const AddOptLabel = styled.label`font-size:0.6875rem;color:#64748B;font-weight:600;`;
