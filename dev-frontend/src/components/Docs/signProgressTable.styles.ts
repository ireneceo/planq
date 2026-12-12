// 서명 진행표의 표 껍데기 — SignatureProgressSection(800줄 문턱)에서 뺐다(2026-12-12, 폰 두 줄 배치를 넣으며). 값은 옮기기만 했다.
import styled from 'styled-components';

export const Table = styled.div`
  display: flex; flex-direction: column;
  border: 1px solid #E2E8F0; border-radius: 10px; overflow: hidden;
  background: #fff;
`;
export const THead = styled.div`
  display: flex; padding: 8px 12px;
  background: #F8FAFC; border-bottom: 1px solid #E2E8F0;
  font-size: 0.6875rem; font-weight: 700; color: #64748B;
  text-transform: uppercase; letter-spacing: 0.4px;
  @media (max-width: 640px) { display: none; }
`;
export const Th = styled.div``;
export const TBody = styled.div`display:flex;flex-direction:column;`;
export const Tr = styled.div<{ $rejected?: boolean; $signed?: boolean }>`
  display: flex; align-items: flex-start; padding: 12px;
  font-size: 0.8125rem; color: #0F172A;
  background: ${p => p.$rejected ? '#FEF2F2' : p.$signed ? '#F0FDFA' : '#fff'};
  & + & { border-top: 1px solid #E2E8F0; }
  transition: background 0.15s;
  &:hover { background: ${p => p.$rejected ? '#FEE2E2' : p.$signed ? '#CCFBF1' : '#F8FAFC'}; }
  /* 폰 — 칸 다섯을 한 줄에 두면 상태 알약·재발송·시간이 2~3글자 폭으로 꺾이고 이메일이 옆 칸 밑으로 잘렸다(2026-12-12).
     첫 줄 = 서명자 + 액션(⋮), 둘째 줄 = 상태·시간·서명(아바타 밑으로 들여서). 머리줄은 숨긴다(값이 스스로 읽힌다). */
  @media (max-width: 640px) {
    display: grid; grid-template-columns: 42px auto auto 1fr auto; row-gap: 6px; align-items: center;
    & > :nth-child(1) { grid-column: 1 / 5; grid-row: 1; }
    & > :nth-child(5) { grid-column: 5; grid-row: 1; display: flex; align-items: center; gap: 6px; }
    & > :nth-child(2) { grid-column: 2; grid-row: 2; display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; margin-right: 10px; }
    & > :nth-child(2) > * { margin-top: 0; white-space: nowrap; }
    & > :nth-child(3) { grid-column: 3; grid-row: 2; white-space: nowrap; margin-right: 10px; }
    & > :nth-child(4) { grid-column: 4; grid-row: 2; justify-self: start; }
  }
`;
export const Td = styled.div`min-width: 0;`;
