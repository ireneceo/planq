// components/Common/focusShell.tsx — «크게 보기·집중 편집» 공용 껍데기 (2026-10-25)
//
// Irene: "프로젝트>문서>편집에 가면 상단에 보이는게 너무 많아 … 편집화면을 전체로 하는 기능 …
//         다른 곳도 이런 방식으로 같이 좋게 활용할 UI/UX" → «권고대로»(메일 본문 크게 보기와 모양을 맞춘다).
//
// 2026-12-21 바뀜(Fable 설계 C4·C5) — 옛 «어두운 막 + 가운데 판» 대신 **화면 전체 덮기**(focusFullCss) + 44px 집중 줄(FocusBar).
// 쓰는 곳: 문서 보기·편집(docFocusStyles) · 메일 본문 크게 보기 · FocusBlock(업무 설명·결과물 · Q note 메모 · 메일 답장).
// 베끼면 한쪽만 고쳐진다(.claude/rules/ui-components.md «껍데기는 빼서 같이 쓴다»).
//   · 닫는 문은 ⤡ · Esc · 뒤로 가기 — useFocusShellExit 한 줄. 켠 상태는 기억하지 않는다.
// 새로 «크게 보기/집중 편집» 을 붙이는 화면은 이 조각과 FocusModeIcon 을 쓴다.
import { useEffect, useRef } from 'react';
import styled, { css } from 'styled-components';
import { useEscapeStack } from '../../hooks/useEscapeStack';
import { useBackToClose } from '../../hooks/useBackToClose';
import { useActiveTabPath } from '../../hooks/useTabStore';
import { useTabActive } from '../../contexts/TabActiveContext';

/** 집중 보기 판의 층 — 앱 크롬(≤100)·곁패널(≤130)·폰 앱 머리줄 위, 그 안에서 여는 창(모달 1000~1200·메뉴 10000) 아래. */
export const FOCUS_Z = 900;

/** ★ 집중 보기 = 화면 전체 덮기 (2026-12-21 Fable 설계 B · docs/HEADER_FOCUS_DESIGN.md · Irene «권고대로»)
 *  옛 «어두운 막 + 가운데 1100px 판»(focusFloatingCss·focusBackdropCss)을 대신한다 — 사이드바·탭줄·앱 머리줄·목록·우측 패널을
 *  CSS 로 건드리지 않고 **위에서 덮는다**(MainLayout 크롬 그대로). 막·모서리·그림자 없음.
 *  ★ 폰에서도 PlanQ 앱 머리줄(56)을 덮는다 — 10-18 «팝업이 머리줄을 가리면 안 돼» 의 예외(사용자가 직접 켠 이 판만).
 *    상태바 자리는 판이 비운다(padding-top --pq-safe-top). 높이는 보이는 영역(--vvh) — 키보드가 떠도 판 바닥이 보인다.
 *  z-index 는 쓰는 곳이 정한다(보통 FOCUS_Z+1 · 메일 본문 크게 보기 1200). */
export const focusFullCss = css`
  position: fixed; top: 0; left: 0; right: 0; bottom: auto;
  width: 100%; margin: 0; box-sizing: border-box;
  height: var(--vvh, 100dvh);
  padding-top: var(--pq-safe-top, 0px);
  padding-bottom: var(--pq-safe-bottom, 0px);
  background: #fff; border-radius: 0; box-shadow: none; overflow: hidden;
  display: flex; flex-direction: column;
`;

/** 집중 줄(44px) — ⤡ 끝내기 · 제목 · (쓰는 곳의 버튼) · ⋮. 판 맨 위 한 줄. */
export const FocusBar = styled.div`
  flex-shrink: 0; display: flex; align-items: center; gap: 8px;
  height: 44px; padding: 0 8px 0 6px;
  background: #fff; border-bottom: 1px solid #e2e8f0;
`;
export const FocusBarTitle = styled.div`
  flex: 1 1 0; min-width: 0;
  font-size: 0.9375rem; font-weight: 700; letter-spacing: -0.2px; color: #0F172A;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  > small { margin-left: 8px; font-size: 0.75rem; font-weight: 500; color: #64748B; }
`;
/** ⤡ 끝내기(그리고 ⤢ 켜기) — 겉 36, 누르는 영역은 사방 5px 넓혀 44(Fable 2026-11-28 S4 와 같은 방식). */
export const FocusIconBtn = styled.button`
  position: relative; flex-shrink: 0; width: 36px; height: 36px; padding: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: transparent; border: none; border-radius: 8px;
  color: #475569; cursor: pointer;
  &::after { content: ''; position: absolute; inset: -5px; }
  &:hover { background: #F1F5F9; color: #0F172A; }
  &:focus-visible { outline: 2px solid rgba(15,118,110,0.5); outline-offset: 2px; }
`;

/** 여닫는 문 — Esc(가장 위 창만) · 폰 뒤로 가기. 열린 동안 body[data-focus-shell='1'] —
 *  떠 있는 홍보 카드(앱 설치 z 8500)처럼 이 판보다 위에 앉는 것이 비켜서는 신호다. */
export function useFocusShellExit(open: boolean, onClose: () => void): void {
  useEscapeStack(open, onClose);
  useBackToClose(open, onClose);
  // 다른 곳으로 가면 저절로 끝낸다(Fable 설계 B «이동 시 자동») — 이 탭이 뒤로 가거나(탭 모드 여러 판) 주소의 경로가 바뀌면.
  //   크롬 아래에서도 쓰이므로 react-router 훅 대신 탭 경로(useActiveTabPath)를 본다(memory feedback_global_chrome_two_modes).
  const tabActive = useTabActive();
  const path = useActiveTabPath().split('?')[0];
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const openedAt = useRef<string | null>(null);
  useEffect(() => { openedAt.current = open ? path : null; }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    if (!tabActive || (openedAt.current !== null && openedAt.current !== path)) closeRef.current();
  }, [open, tabActive, path]);
  useEffect(() => {
    if (!open) return;
    document.body.dataset.focusShell = '1';
    return () => { delete document.body.dataset.focusShell; };
  }, [open]);
}

/** 크게 보기 켜기(바깥 화살표) / 끄기(안쪽 화살표) 아이콘. */
export function FocusModeIcon({ on, size = 16 }: { on: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {on ? (
        <>
          <polyline points="4 14 10 14 10 20" /><polyline points="20 10 14 10 14 4" />
          <line x1="14" y1="10" x2="21" y2="3" /><line x1="3" y1="21" x2="10" y2="14" />
        </>
      ) : (
        <>
          <polyline points="15 3 21 3 21 9" /><polyline points="9 21 3 21 3 15" />
          <line x1="21" y1="3" x2="14" y2="10" /><line x1="3" y1="21" x2="10" y2="14" />
        </>
      )}
    </svg>
  );
}
