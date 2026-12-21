// hooks/useDetailOpenSignal.ts — 얹힌 화면(프로젝트 탭 안의 문서·노트)이 «상세가 열려 있다» 를 부모에 알린다 (2026-12-21)
// 프로젝트 상세가 이 신호로 머리(제목·탭 막대)를 한 줄로 접는다(pages/QProject/ProjectHeadCollapse). 떠날 때(언마운트)는 «닫힘» 으로 돌려놓는다.
import { useEffect } from 'react';

export function useDetailOpenSignal(open: boolean, onChange?: (open: boolean) => void): void {
  useEffect(() => { onChange?.(open); }, [open, onChange]);
  useEffect(() => () => { onChange?.(false); }, [onChange]);
}
