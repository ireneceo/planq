// TopNoticeStack — 본문 맨 위 띠 묶음(결제 안내·서비스 알림·알림 켜기)과 그 높이 토큰 --pq-notice-h (2026-12-22).
//   모서리 카드(cornerBandShell)·가운데 줄(syncBarShell)은 화면에 떠 있어 띠 자리를 모른다 — «데스크탑 앱에서 열까요?» 카드가
//   서비스 알림 띠의 «자세히 보기»·× 를 덮어 누를 수 없었다. 여기서 실제 높이를 재어 토큰으로 알리고, 떠 있는 것은 그만큼 내려간다.
//   ★ --pq-chrome-bottom 에 더하지 않는다 — 드로어·모달 수십 곳이 같이 내려간다.
//   ★ 상태(useState)로 두지 않는다(MainLayout 을 다시 그리지 않게) · transform/overflow 를 주지 않는다(안의 띠가 fixed 일 수 있다).
import React, { useLayoutEffect, useRef } from 'react';
import styled from 'styled-components';

const TopNoticeStack: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const write = () => root.style.setProperty('--pq-notice-h', `${Math.ceil(el.getBoundingClientRect().height)}px`);
    write();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(write) : null;
    ro?.observe(el);
    return () => { ro?.disconnect(); root.style.removeProperty('--pq-notice-h'); };
  }, []);
  return <Stack ref={ref} data-testid="top-notice-stack">{children}</Stack>;
};

export default TopNoticeStack;

const Stack = styled.div`
  display: flex; flex-direction: column; flex-shrink: 0;
`;
