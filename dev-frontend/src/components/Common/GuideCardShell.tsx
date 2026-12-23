// 본문 흐름 안의 안내 카드 껍데기 — 위젯 놓기(WidgetGuideCard)·도착 확인(ArrivalCheckNotice)이 같이 쓴다.
import styled from 'styled-components';

export const Card = styled.section`
  margin: 10px 12px; padding: 12px 14px; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px;
  body[data-keyboard-up='1'] & { display: none; }
`;
export const Title = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
export const Desc = styled.div`margin-top: 4px; font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
export const Row = styled.div`display: flex; gap: 8px; justify-content: flex-end; margin-top: 10px; @media (max-width: 480px) { button { min-height: 44px; } }`;
