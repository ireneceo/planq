// 접힌 사이드바 아래칸의 상태 표시 — 근태·업무 흐름 (2026-12-05)
//   옛 모양은 색 점 하나(근태 8px · 업무 흐름 12px)라 무엇인지 알 수 없었다
//   (Irene «좌측 메뉴 접으면 메뉴들 아래에 점 두개는 뭐야?»). 메뉴와 같은 크기의 아이콘에
//   상태 색 점을 모서리에 얹고, 누르면 사이드바를 펼쳐 전체 위젯을 보여 준다.
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';

interface Props {
  icon: React.ReactNode;
  /** 상태 점 색 */
  color: string;
  /** «근태 · 근무중» 처럼 무엇이고 지금 어떤지 */
  label: string;
  testid: string;
}

const CollapsedStatusIcon: React.FC<Props> = ({ icon, color, label, testid }) => {
  const { t } = useTranslation('layout');
  const expand = () => window.dispatchEvent(new CustomEvent('pq:sidebar-expand'));
  return (
    <Btn type="button" onClick={expand} data-testid={testid}
      title={`${label} — ${t('nav.expandSidebar', '사이드바 펼치기')}`} aria-label={label}>
      {icon}
      <StateDot $color={color} aria-hidden="true" />
    </Btn>
  );
};

export default CollapsedStatusIcon;

const Btn = styled.button`
  position: relative;
  width: 36px; height: 36px; margin: 0 auto 4px;
  display: flex; align-items: center; justify-content: center;
  background: transparent; border: none; border-radius: 8px; cursor: pointer; padding: 0;
  color: #5EEAD4;
  &:hover { background: rgba(255, 255, 255, 0.08); }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 1px; }
  svg { width: 16px; height: 16px; }
`;
const StateDot = styled.span<{ $color: string }>`
  position: absolute; right: 7px; bottom: 7px;
  width: 8px; height: 8px; border-radius: 50%;
  background: ${p => p.$color};
  box-shadow: 0 0 0 2px #134E4A;   /* 사이드바 바닥색으로 테를 둘러 아이콘 선과 떨어져 보이게 */
`;
