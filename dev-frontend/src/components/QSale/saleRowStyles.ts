// saleRowStyles — Q sales 목록 한 줄의 모양. **상담 탭과 문의 후보 탭이 같이 쓴다**(2026-12-26 SaleInboxList 에서 옮김, 값 무변경).
//   폰(≤640)은 세로로 쌓고 액션은 오른쪽에 감긴다(#445). 새 줄 모양을 따로 그리지 않는다.
import styled from 'styled-components';

export const ErrorBar = styled.div`
  margin-bottom: 8px; padding: 8px 12px; border-radius: 8px;
  background: #FEF2F2; color: #B91C1C; font-size: 0.8125rem;
`;
export const Center = styled.div`padding: 48px 0; text-align: center; color: #94A3B8; font-size: 0.8125rem;`;
export const EmptyBox = styled.div`padding: 56px 20px; text-align: center;`;
export const EmptyTitle = styled.div`font-size: 0.9375rem; font-weight: 700; color: #0F172A;`;
export const EmptyDesc = styled.div`margin-top: 6px; font-size: 0.8125rem; color: #64748B;`;
export const List = styled.div`display: flex; flex-direction: column; gap: 8px;`;
export const RowWrap = styled.div`display: flex; flex-direction: column;`;
export const Row = styled.div`
  display: flex; align-items: flex-start; gap: 12px;
  padding: 12px 14px; border: 1px solid #E2E8F0; border-radius: 10px; background: #FFFFFF;
  &:hover { border-color: #CBD5E1; }
  /* 폰 — 세로로 쌓을 때 본문이 카드 폭에 맞춰져야 한다(stretch). flex-start 면 내용 길이만큼 늘어나
     시각·미리보기가 카드 밖으로 나갔다(#445). */
  @media (max-width: 640px) { flex-direction: column; align-items: stretch; gap: 8px; }
`;
export const RowMain = styled.button<{ $sel?: boolean }>`
  display: flex; align-items: flex-start; gap: 12px; flex: 1; min-width: 0;
  background: none; border: none; padding: 0; text-align: left; cursor: pointer; font-family: inherit;
  /* 선택된 행 — 우측 패널이 무엇을 보여주는지 목록에서 알 수 있게 */
  ${(p) => (p.$sel ? 'outline: 2px solid #99F6E4; outline-offset: 4px; border-radius: 6px;' : '')}
`;
export const RowBody = styled.div`flex: 1; min-width: 0;`;
export const RowTop = styled.div`display: flex; align-items: center; gap: 6px; flex-wrap: wrap;`;
export const Who = styled.span`font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
export const ReplyTag = styled.span`
  font-size: 0.6875rem; font-weight: 700; padding: 1px 7px; border-radius: 999px;
  color: #BE123C; background: #FFF1F2;
`;
export const HandledTag = styled.span`
  font-size: 0.6875rem; font-weight: 700; padding: 1px 7px; border-radius: 999px;
  color: #64748B; background: #F1F5F9;
`;
export const At = styled.span`margin-left: auto; font-size: 0.6875rem; color: #94A3B8; white-space: nowrap;`;
export const Title = styled.div`
  margin-top: 2px; font-size: 0.8125rem; color: #334155;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
`;
export const Preview = styled.div<{ $lead?: boolean; $muted?: boolean }>`
  margin-top: ${(p) => (p.$lead ? '0' : '2px')};
  font-size: ${(p) => (p.$lead ? '0.8125rem' : '0.75rem')};
  color: ${(p) => (p.$muted ? '#CBD5E1' : p.$lead ? '#334155' : '#94A3B8')};
  font-style: ${(p) => (p.$muted ? 'italic' : 'normal')};
  line-height: 1.5;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
`;
/** 미리보기 자리에 저장된 Cue 요약 첫 줄이 올 때의 앞 표지 */
export const SumMark = styled.span`
  display: inline-block; margin-right: 6px; padding: 0 6px; border-radius: 4px;
  font-size: 0.6875rem; font-weight: 700; line-height: 1.5; background: #F0FDFA; color: #0F766E;
`;
/** 줄 아래로 펼치는 자리 — 카드 밖이라 카드는 움직이지 않는다 */
export const RowPane = styled.div`width: 100%; margin: 4px 0 2px; box-sizing: border-box;`;
export const RowActions = styled.div`
  display: flex; align-items: center; gap: 6px;
  justify-content: flex-end; flex-wrap: wrap;
  margin-left: auto; min-width: 0;
  @media (max-width: 640px) { width: 100%; }
`;
export const DirMark = styled.span<{ $out: boolean }>`
  display: inline-block; margin-right: 6px; padding: 0 6px; border-radius: 4px;
  font-size: 0.6875rem; font-weight: 700; line-height: 1.5;
  background: ${(p) => (p.$out ? '#F0FDFA' : '#EFF6FF')}; color: ${(p) => (p.$out ? '#0F766E' : '#1D4ED8')};
`;
