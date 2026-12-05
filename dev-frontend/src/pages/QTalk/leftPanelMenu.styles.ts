// Q talk 좌측 목록 행의 ⋮ 채팅방 관리 메뉴 스타일 — LeftPanel.tsx 가 컴포넌트 800줄 상한에 닿아 분리(2026-12-05). 값은 옮기기만 했다.
import styled from 'styled-components';

// ⋮ 채팅방 관리 메뉴 — workspace owner / project owner / platform admin 만 노출.
// 데스크탑: hover-only 노이즈 최소. 모바일: 상시 노출 (별 버튼 패턴 일치).
// 사이클 N+22: 별 옆에 바짝 붙임 — 옛 ChatRow gap:10px 만큼 떨어져있던 거리를 -6px negative margin 으로 보정.
export const MenuRoot = styled.div`
  position: relative;
  flex-shrink: 0;
  align-self: center;
  margin-left: -6px;
`;

// 사이클 N+15-E — 상시 노출. 옛 hover-only 는 사용자가 발견하지 못함 + 호버 깜빡임 노이즈.
// 평소 연회색, 호버/오픈 시 진한 색 + 배경 tint.
export const MenuBtn = styled.button<{ $open: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin: 0;
  padding: 0;
  background: ${(p) => (p.$open ? '#F1F5F9' : 'transparent')};
  border: none;
  border-radius: 6px;
  cursor: pointer;
  color: ${(p) => (p.$open ? '#14B8A6' : '#CBD5E1')};
  transition: background 0.15s, color 0.15s;
  &:hover { background: #F1F5F9; color: #0F172A; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 1px; }
`;

// Popover — Linear/Slack 패턴. 우측 정렬해서 ⋮ 바로 아래 펼침.
export const Popover = styled.div`
  /* 자리(fixed·위아래·높이)는 FloatingMenu(공용 placeFloating) 가 준다 — 2026-10-27 드롭다운 잘림 통합 */
  min-width: 200px;
  background: #FFFFFF;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.08);
  padding: 4px;
  animation: pq-popover-in 0.12s ease-out;
  @keyframes pq-popover-in {
    from { opacity: 0; transform: translateY(-4px); }
    to { opacity: 1; transform: translateY(0); }
  }
`;

export const MenuItem = styled.button<{ $danger?: boolean }>`
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  background: transparent;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-size: 0.8125rem;
  font-weight: 500;
  color: ${(p) => (p.$danger ? '#B91C1C' : '#334155')};
  text-align: left;
  white-space: nowrap;
  transition: background 0.1s;
  &:hover { background: ${(p) => (p.$danger ? '#FEF2F2' : '#F8FAFC')}; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: -2px; }
`;

export const MenuIcon = styled.svg`
  width: 14px;
  height: 14px;
  flex-shrink: 0;
`;

export const MenuDivider = styled.div`
  height: 1px;
  background: #F1F5F9;
  margin: 4px 0;
`;
