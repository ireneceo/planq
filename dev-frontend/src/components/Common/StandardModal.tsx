// 표준 센터 모달 — Backdrop + Dialog + Header + Body + Footer.
// 모든 모달이 같은 visual 로 통일.
// (기존 components/Common/Modal.tsx 는 폼 위젯 모음 — 별도 유지)
//
// 사용:
//   <StandardModal open={open} onClose={close} title="제목" size="md">
//     <StandardModal.Body>...</StandardModal.Body>
//     <StandardModal.Footer>
//       <Button variant="secondary" onClick={close}>취소</Button>
//       <Button variant="primary" onClick={save}>저장</Button>
//     </StandardModal.Footer>
//   </StandardModal>
//
// 또는 단순 (자동 wrap):
//   <StandardModal open={open} onClose={close} title="제목" footer={<Button>OK</Button>}>
//     본문
//   </StandardModal>
import React from 'react';
import { createPortal } from 'react-dom';
import styled from 'styled-components';
import { modalFooterRadius, MODAL_RADIUS } from './modalShell';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useEscapeStack } from '../../hooks/useEscapeStack';
import { useTabActive } from '../../contexts/TabActiveContext';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | 'full';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  size?: ModalSize;
  children: React.ReactNode;
  footer?: React.ReactNode;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  headerExtra?: React.ReactNode;
  hideCloseButton?: boolean;
  ariaLabel?: string;
}

const SIZE_MAP: Record<ModalSize, string> = {
  sm: '420px',
  md: '560px',
  lg: '720px',
  xl: '880px',
  // 크게 보기(파일 미리보기 확대 등) — 화면 거의 전체. 높이도 채운다(Dialog $full).
  full: '96vw',
};

const Body = styled.div`
  flex: 1; overflow-y: auto; min-height: 0;
  padding: 16px 22px;
  display: flex; flex-direction: column; gap: 14px;
`;
const Footer = styled.div`
  display: flex; gap: 8px; align-items: center; justify-content: flex-end;
  padding: 14px 22px;
  border-top: 1px solid #F1F5F9;
  background: #fff;
  flex-shrink: 0;
  /* ★ Dialog 의 14px 라운드를 흰 사각 배경으로 덮어 **아래만 각지게** 보이던 것
     (Irene 2026-09-07: "라운드가 위에만 있고 아래는 라운드가 없어서"). 헤더는 배경이
     없어 Dialog 의 라운드가 그대로 보이므로 위만 둥글었다. Dialog 에 overflow:hidden 을
     주면 안쪽 팝오버까지 잘리므로 **마지막 조각만 같은 값으로 깎는다.** */
  ${modalFooterRadius}
`;

const StandardModal: React.FC<Props> & {
  Body: typeof Body;
  Footer: typeof Footer;
} = ({
  open, onClose, title, size = 'md', children, footer,
  closeOnBackdrop = true, closeOnEscape = true,
  headerExtra, hideCloseButton, ariaLabel,
}) => {
  // ★ 2026-12-05 — 숨은 앱탭의 창은 그리지 않는다. 창은 body 로 포털되어 탭이 숨어도 화면 위에 남았다
  //   (Irene: 2291 탭에서 연 «아직 고객이 없어요» 창이 47 탭 위에 떠 «고객 2명인데 0명» 으로 보였다).
  //   열림 상태는 그대로 두므로 그 탭으로 돌아오면 다시 보인다. 단일탭(Provider 없음)은 늘 true.
  const tabActive = useTabActive();
  const shown = open && tabActive;
  useBodyScrollLock(shown);
  useEscapeStack(shown && closeOnEscape, onClose);
  if (!shown) return null;

  // children 이 .Body / .Footer 컴포넌트 포함이면 그대로, 아니면 Body 로 wrap
  const childArr = React.Children.toArray(children);
  const hasStructuredChild = childArr.some((c) => {
    const el = c as React.ReactElement | null;
    return !!el && (el.type === Body || el.type === Footer);
  });
  const bodyContent = hasStructuredChild ? children : <Body>{children}</Body>;

  // ★ 2026-09-07 — **모달은 body 로 포털한다.**
  //   z-index 1100 은 "조상이 층을 만들지 않았을 때만" 최상위다. 사이드바는
  //   `position:fixed; z-index:100` 이고 태블릿 이하에서는 `transform` 까지 걸린다
  //   (MainLayout.tsx Sidebar). 그 안에서 그려진 이 모달은
  //     · 데스크탑: 사이드바의 100 층에 갇혀 업무 상세 드로어(z-index 130) **뒤로** 깔리고
  //     · 태블릿·폰: transform 이 containing block 이 되어 백드롭이 사이드바(240px) 안에 그려진다
  //       — 사이드바가 닫혀 있으면(translateX(-100%)) 화면 밖이라 **아예 안 보인다.**
  //   (Irene 2026-09-07: "이게 우측패널 뒤로 떠. 모든 팝업은 무조건 최상위 아니야?")
  //   숫자를 올려서 될 일이 아니다 — 층 밖으로 나가야 한다.
  const tree = (
    <Backdrop $compact={size === 'sm'} onClick={() => closeOnBackdrop && onClose()}>
      <Dialog
        $compact={size === 'sm'}
        $full={size === 'full'}
        $maxWidth={SIZE_MAP[size]}
        onClick={e => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-label={ariaLabel || title}
      >
        <Header>
          <Title>{title}</Title>
          {headerExtra}
          {!hideCloseButton && (
            <CloseBtn type="button" onClick={onClose} aria-label="close">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </CloseBtn>
          )}
        </Header>
        {bodyContent}
        {footer && <Footer>{footer}</Footer>}
      </Dialog>
    </Backdrop>
  );
  return typeof document === 'undefined' ? tree : createPortal(tree, document.body);
};

StandardModal.Body = Body;
StandardModal.Footer = Footer;

export default StandardModal;

// ─── styled ───
// 모바일(≤640):
//   · md 이상 — 풀스크린. 단 **상태바 자리는 비운다**(--pq-safe-top). 그 자리에 모달 머리가 들어가
//     «팝업이 헤더 위까지 들어간다» 로 보였다(#433).
//   · sm — 풀스크린으로 키우지 않고 가운데 카드. 한두 줄짜리 확인(출근 기록 등)이 화면 전체를 덮으면
//     보던 화면을 통째로 잃은 것처럼 보인다(#433).
const Backdrop = styled.div<{ $compact?: boolean }>`
  position: fixed; inset: var(--pq-popup-top, 0px) 0 0; background: rgba(15,23,42,0.4);
  display: flex; align-items: center; justify-content: center; z-index: 1100;
  padding: 20px;
  /* 모바일: 키보드가 올라오면 visual viewport(--vvh)로 줄여 하단 입력·버튼이 안 가리게 (운영 #23). */
  @media (max-width: 640px) {
    height: calc(var(--vvh, 100vh) - var(--pq-popup-top, 0px)); bottom: auto;
    ${p => p.$compact
      ? 'padding: calc(var(--pq-popup-safe-pad, 0px) + 16px) 16px 16px;'
      : 'align-items: stretch; padding: var(--pq-popup-safe-pad, 0px) 0 0;'}
  }
`;
const Dialog = styled.div<{ $maxWidth: string; $compact?: boolean; $full?: boolean }>`
  background: #fff; border-radius: 14px;
  width: 100%; max-width: ${p => p.$maxWidth};
  max-height: 90vh; display: flex; flex-direction: column;
  ${p => (p.$full ? 'height: 92vh; max-height: 92vh;' : '')}
  box-shadow: 0 24px 48px rgba(15,23,42,0.18);
  @media (max-width: 640px) {
    ${p => p.$compact
      /* ★ 2026-12-12 — sm 은 폰에서도 가운데 둥근 카드다. 버튼 줄의 modalFooterRadius 는 «폰 = 전면» 이라
         아래 모서리를 0 으로 깎아 카드 아랫부분만 각졌다(Irene: «출퇴근 팝업이 모바일에서 아래부분이 라운드가 아니야»). */
      ? `max-height: 100%;
         & > ${Footer} { border-radius: 0 0 ${MODAL_RADIUS} ${MODAL_RADIUS}; }`
      /* ★ 2026-10-22 — 전면이면 버튼 줄을 화면에 고정하지 않는다(DetailDrawer Panel 머리말과 같은 규칙).
         Dialog 가 스크롤 상자 · 머리만 위에 붙고 · 버튼 줄은 내용 끝(짧으면 바닥). 아래 틈은 흰색으로 잇는다
         (Backdrop 이 보이는 높이(--vvh)까지라 그 아래가 비면 뒤 화면이 그대로 보였다). */
      : `max-height: 100%; height: 100%; border-radius: 0;
         overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain;
         box-shadow: 0 100vh 0 100vh #fff;
         & > ${Header} { position: sticky; top: 0; z-index: 3; background: #fff; }
         & > ${Body} { flex: 1 0 auto; overflow: visible; }`}
  }
`;
const Header = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 18px 22px 14px;
  border-bottom: 1px solid #F1F5F9;
  flex-shrink: 0;
  @media (max-width: 640px) { padding: 14px 16px 12px; }
`;
const Title = styled.h2`
  font-size: 1rem; font-weight: 700; color: #0F172A; margin: 0;
  flex: 1; min-width: 0;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
`;
// ★ 폰에서는 터치 타깃 44 (theme/tokens CONTROL.touchMin) — 28px 은 손가락으로 누르기 어렵다.
//   모달 닫기는 **항상 우상단**이 정본이다(전 모달 공통).
const CloseBtn = styled.button`
  width: 28px; height: 28px;
  @media (max-width: 640px) { width: 44px; height: 44px; margin: -8px -10px -8px 0; }
  display: inline-flex; align-items: center; justify-content: center;
  background: transparent; border: none; border-radius: 6px;
  color: #64748B; cursor: pointer;
  flex-shrink: 0;
  &:hover { background: #F1F5F9; color: #0F172A; }
  &:focus-visible { outline: 2px solid rgba(20,184,166,0.3); outline-offset: 2px; }
`;

/**
 * 자체 마크업을 쓰는 모달이 **같은 헤더 규격**을 쓸 수 있게 내보낸다.
 * (18개 모달이 각자 헤더를 만들어 높이·닫기 위치·제목 크기가 제각각이었다 — 2026-08-25 실측)
 * 구조 전환이 어려운 모달은 최소한 이 세 조각만이라도 재사용한다.
 */
export { Header as ModalHeaderBar, Title as ModalTitleText, CloseBtn as ModalCloseButton };
