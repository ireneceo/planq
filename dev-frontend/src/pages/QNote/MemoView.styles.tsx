// MemoView 모양 — 컴포넌트 파일 800줄 래칫으로 나눴다(2026-12-21 · 값은 그대로 옮김).
import styled from 'styled-components';
import { PanelHeaderBar, DetailMetaBar } from '../../components/Layout/PanelHeader';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';
// ─── styled ───
export const Wrap = styled.div`
  flex: 1; min-height: 0;
  display: flex; flex-direction: column;
  background: #FFFFFF;
`;
// 요약·업무 칸 — 본문 스크롤 안, 에디터 위. 버튼으로 열 때만 그린다.
export const AiPanelSection = styled.section`
  flex-shrink: 0;
  padding: 14px 20px;
  border-bottom: 1px solid #E2E8F0;
  background: #F8FAFC;
  @media (max-width: 768px) {
    padding: 12px 14px;
    /* 폰에서 본문을 쓰는 중(키보드 위)에는 접는다 — 칸 안 입력(Cue 한 줄·재요약)을 쓰는 중이면 그대로 둔다. */
    body[data-keyboard-up='1'] &:not(:focus-within) { display: none; }
  }
`;
export const PanelClose = styled.button`
  width: 32px; height: 32px; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: transparent; color: #64748B;
  border: none; border-radius: 6px; cursor: pointer;
  &:hover { background: #E2E8F0; color: #0F172A; }
  &:focus-visible { outline: 2px solid rgba(15,118,110,0.5); outline-offset: 2px; }
  @media (max-width: 640px) { width: 36px; height: 36px; }
`;
export const MemoSummaryRetry = styled.div`margin-top: 8px;`;
export const SummaryIcon = (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
    <line x1="4" y1="6" x2="20" y2="6" /><line x1="4" y1="12" x2="16" y2="12" /><line x1="4" y1="18" x2="12" y2="18" />
  </svg>
);
export const MemoSummaryTop = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  margin-bottom: 8px;
`;
export const MemoSummaryTitle = styled.h3`
  margin: 0; font-size: 0.8125rem; font-weight: 700; color: #0F172A; letter-spacing: -0.2px;
  display: flex; align-items: center; gap: 8px;
  &::before { content: ''; width: 3px; height: 14px; background: #14B8A6; border-radius: 2px; }
`;
export const MemoSummaryRegen = styled.button`
  border: 1px solid #E2E8F0; background: #FFFFFF; color: #475569;
  font-size: 0.75rem; font-weight: 600; padding: 6px 12px; border-radius: 8px; cursor: pointer;
  transition: all 0.15s ease;
  &:hover:not(:disabled) { border-color: #CBD5E1; background: #F8FAFC; }
  &:disabled { opacity: 0.5; cursor: default; }
`;
export const MemoTaskQuickAdd = styled.div`
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
`;
export const MemoTaskList = styled.div`
  display: flex; flex-direction: column; gap: 10px;
`;
export const MemoSummaryActions = styled.div`
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
`;
export const MemoReRow = styled.div`
  display: flex; align-items: center; gap: 8px; margin: 4px 0 10px; flex-wrap: wrap;
`;
export const MemoReInput = styled.input`
  flex: 1; min-width: 180px; height: 32px; padding: 0 12px;
  border: 1px solid #CBD5E1; border-radius: 8px; font-size: 0.8125rem; color: #0F172A;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
  &::placeholder { color: #94A3B8; }
`;
export const MemoSummaryDocBtn = styled.button`
  border: 1px solid #14B8A6; background: #F0FDFA; color: #0F766E;
  font-size: 0.75rem; font-weight: 600; padding: 6px 12px; border-radius: 8px; cursor: pointer;
  transition: all 0.15s ease;
  &:hover:not(:disabled) { background: #CCFBF1; }
  &:disabled { opacity: 0.5; cursor: default; }
`;
export const MemoSummarySaved = styled.div`
  display: inline-flex; align-items: center; gap: 8px;
`;
export const MemoSummarySavedText = styled.span`
  font-size: 0.75rem; font-weight: 600; color: #0F766E;
`;
export const MemoSummaryLink = styled.button`
  border: none; background: transparent; color: #0D9488;
  font-size: 0.75rem; font-weight: 600; text-decoration: underline; cursor: pointer; padding: 0;
`;
// 요약 목록·본문 모양은 components/QNote/summaryView 한 곳
export const MemoSummaryHint = styled.div`
  font-size: 0.8125rem; color: #64748B;
`;
export const MemoSummaryError = styled.div`
  font-size: 0.75rem; color: #B91C1C; margin-top: 8px; flex-basis: 100%;
`;
// ★ 규격은 공용 PanelHeaderBar 에서 온다 — 여기서 60px·padding 을 다시 쓰지 않는다.
//   각자 쓰면 반드시 갈라진다(Q Note 음성 세션 헤더가 그렇게 갈라져 있었다).
export const Header = styled(PanelHeaderBar)``;
// 밴드2 — 규격은 공용 DetailMetaBar. 메타는 한 줄이고, 넘치면 가로로 흘린다.
export const MetaBand = styled(DetailMetaBar)`
  justify-content: flex-start;
  gap: 10px;
  /* 폰에서 본문을 쓰는 중(키보드 위)에는 접는다 — 좁은 폰(360)에선 이 밴드가 두 줄(81px)이라 본문 자리를 먹는다.
     분류·태그 입력을 쓰는 중이면 그대로 둔다. 키보드를 내리면 돌아온다. */
  @media (max-width: 768px) {
    body[data-keyboard-up='1'] &:not(:focus-within) { display: none; }
  }
`;
export const TitleArea = styled.div`
  flex: 1 1 0; min-width: 0;
  display: flex; align-items: center; gap: 8px;
`;
export const Title = styled.h2`
  margin: 0;
  font-size: 1rem; font-weight: 700; color: #0F172A;
  letter-spacing: -0.2px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
`;
export const Status = styled.div`
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 0.6875rem; color: #94A3B8;
`;
export const Dot = styled.span<{ $tone: SaveState }>`
  display: inline-block;
  width: 6px; height: 6px; border-radius: 50%;
  background: ${(p) =>
    p.$tone === 'saved' ? '#22C55E' :
    p.$tone === 'saving' ? '#F59E0B' :
    p.$tone === 'error' ? '#EF4444' :
    '#CBD5E1'};
`;
export const HeaderActions = styled.div`
  display: flex; align-items: center; gap: 4px;
  flex-shrink: 0;
`;
export const IconBtn = styled.button`
  width: 32px; height: 32px;
  display: inline-flex; align-items: center; justify-content: center;
  background: transparent; color: #64748B;
  border: none; border-radius: 8px; cursor: pointer;
  transition: background 0.15s, color 0.15s;
  &:hover { background: #F1F5F9; color: #0F172A; }
  &:focus-visible { outline: 2px solid rgba(15,118,110,0.5); outline-offset: 2px; }
`;
export const Body = styled.div`
  flex: 1; min-height: 0;
  display: flex; flex-direction: column;
  /* #127 — 풀블리드(카드 없음). 좌우 0 — 에디터 툴바가 좌우 끝까지 풀폭. 글자 안쪽 여백은 에디터 본문이 24px 담당. */
  padding: 0;
  background: #fff;
  overflow-y: auto;
`;
export const EditorLoading = styled.div`
  display: flex; align-items: center; justify-content: center;
  height: 100%; min-height: 200px;
  font-size: 0.8125rem; color: #94A3B8;
`;

// 삭제 확인
export const ConfirmBackdrop = styled.div`
  position: fixed; inset: var(--pq-popup-top, 0px) 0 0;
  background: rgba(15, 23, 42, 0.45);
  z-index: 2400;
  display: flex; align-items: center; justify-content: center;
`;
export const ConfirmDialog = styled.div`
  background: #FFFFFF; border-radius: 12px;
  padding: 20px 24px;
  width: min(420px, 90vw);
  box-shadow: 0 20px 50px -12px rgba(15,23,42,0.3);
`;
export const ConfirmTitle = styled.div`
  font-size: 0.9375rem; font-weight: 700; color: #0F172A; margin-bottom: 8px;
`;
export const ConfirmDesc = styled.div`
  font-size: 0.8125rem; color: #64748B; line-height: 1.55; margin-bottom: 16px;
`;
export const ConfirmActions = styled.div`
  display: flex; justify-content: flex-end; gap: 8px;
`;
export const SecondaryBtn = styled.button`
  padding: 8px 16px;
  font-size: 0.8125rem; font-weight: 600; color: #475569;
  background: transparent; border: 1px solid #E2E8F0;
  border-radius: 6px; cursor: pointer;
  &:hover { background: #F8FAFC; border-color: #CBD5E1; }
`;
export const DangerBtn = styled.button`
  padding: 8px 16px;
  font-size: 0.8125rem; font-weight: 600; color: #FFFFFF;
  background: #EF4444; border: 1px solid #EF4444;
  border-radius: 6px; cursor: pointer;
  &:hover { background: #DC2626; border-color: #DC2626; }
`;
