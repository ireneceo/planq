/**
 * DetailDrawer — 우측 상세/편집 드로어 공통 프리미티브
 *
 * 반응형 정책:
 *  - 데스크탑 (≥1025px): 기본 **480px** 사이드 드로어 — 왼쪽 끝을 끌어 넓히고 좁힌다(360~1000).
 *    2026-12-22 부터. 폭은 **모든 서랍이 하나를 나눠 쓴다**(hooks/useDrawerWidth) — 한 곳에서 바꾸면 전부 같이 바뀐다.
 *
 * ★ 2026-09-13 — 폭은 **여기 하나가 정한다.** Irene: *"솔루션 우측패널들 가로 사이즈가 왜 달라?
 *   다 똑같이 통일해야 하는 거 아니야?"* 실측 결과 호출부 19곳이 420·440·460·480·520·560
 *   **여섯 가지**로 갈라져 있었다 — 화면을 옮길 때마다 패널 폭이 바뀌어 "이랬다 저랬다" 로 보였다.
 *   `width` prop 을 없앴다. 규격을 prop 으로 열어 두면 반드시 다시 갈라진다
 *   (memory `feedback_shared_wrapper_is_not_enforcement` — 공용 컴포넌트가 있다 ≠ 강제된다).
 *   정말 다른 폭이 필요한 화면이 생기면 **여기에 변형을 정의**하고 이유를 적는다.
 *  - 태블릿 (641~1024px): 90vw, 최대 560px
 *  - 폰 (≤640px): 100vw 풀스크린 오버레이 (border-radius 제거)
 *
 * 기본 동작:
 *  - Backdrop 클릭 닫기, Esc 닫기 (props 로 비활성 가능)
 *  - **뒤 화면 스크롤은 막지 않는다** (2026-09-13 계약 변경 — 아래 참조)
 *  - 열림 시 슬라이드 인 애니메이션
 *
 * ★ 2026-09-13 — 우측 곁패널은 **뒤 화면 스크롤을 잠그지 않는다.**
 *   Irene: *"우측패널들 열려있어도 좌측에 나오는 화면은 스크롤 반응하게 해. 고정할 필요 있어?
 *   어둡게 했으면 됐지. 리스트들이든 뭐든 스크롤 반응은 막지마."*
 *   목록을 보면서 패널을 함께 보는 것이 이 패널의 용도다 — 잠그면 "옆 목록에서 다음 것을 찾는" 동선이 끊긴다.
 *
 *   막는 것이 **두 겹**이었다. 하나만 풀면 여전히 안 움직인다:
 *     ① `useBodyScrollLock` — 문서 스크롤을 잠갔다 (제거)
 *     ② 백드롭이 화면을 **덮고 있다** — 휠은 백드롭의 스크롤 조상(= body)을 찾으므로,
 *        패널 안이 아닌 실제 목록(overflow:auto 인 안쪽 div)은 한 픽셀도 안 움직인다.
 *        그래서 백드롭이 받은 휠·터치를 **밑에 있는 스크롤 가능한 요소로 넘긴다.**
 *   백드롭의 클릭(=닫기)은 그대로 둔다 — 포털로 뜨는 팝오버·모달은 백드롭보다 위에 그려져
 *   자기 클릭을 직접 받으므로 영향이 없다.
 *
 *   ★ 가운데 모달(components/UI/Modal)은 이 변경에서 **제외**다 — 전면을 덮는 창은 뒤가 움직이면 안 된다.
 *
 * 사용 예:
 *   <DetailDrawer open={!!selected} onClose={close} ariaLabel="일정 상세">
 *     <DetailDrawer.Header onClose={close}>
 *       <Title>제목</Title>
 *     </DetailDrawer.Header>
 *     <DetailDrawer.Body>...</DetailDrawer.Body>
 *     <DetailDrawer.Footer>...</DetailDrawer.Footer>
 *   </DetailDrawer>
 */
import React, { useEffect, useRef } from 'react';
import { useCloseOnTabStripClick } from '../../hooks/useCloseOnTabStripClick';
import styled, { keyframes } from 'styled-components';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useEscapeStack } from '../../hooks/useEscapeStack';
import { useBackToClose } from '../../hooks/useBackToClose';
import { useDrawerWidth, DRAWER_STRIP } from '../../hooks/useDrawerWidth';
import { mediaPhone } from '../../theme/breakpoints';
import { backButtonLook, BackChevron } from '../Layout/PanelHeader';
import PanelResizeHandle from '../Layout/PanelResizeHandle';

/** 우측 곁패널 기본 폭 — 태블릿은 이 값 그대로, 데스크탑은 사람이 정한 폭(useDrawerWidth), 폰은 전체 폭. */
const DRAWER_W = 480;

interface DetailDrawerProps {
  open: boolean;
  onClose: () => void;
  ariaLabel?: string;
  closeOnBackdrop?: boolean;      // default true
  closeOnEsc?: boolean;           // default true
  children: React.ReactNode;
}

const DetailDrawerRoot: React.FC<DetailDrawerProps> = ({
  open, onClose, ariaLabel,
  closeOnBackdrop = true, closeOnEsc = true,
  children,
}) => {
  const panelRef = useRef<HTMLElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  useEscapeStack(open && closeOnEsc, onClose);
  // 뒤로 가기 = 이 패널 닫기 (#437 — 모든 우측패널이 여기서 한 번에)
  useBackToClose(open, onClose);
  useFocusTrap(panelRef, open);
  // 백드롭이 먹은 스크롤을 **밑으로 넘긴다** (위 머리말 ②)
  usePassThroughScroll(backdropRef, open);
  // 탭 막대 클릭도 «바깥» 이다 — 덮개가 탭 아래부터라 못 받는 것을 따로 받는다
  useCloseOnTabStripClick(open && closeOnBackdrop, onClose);

  const { width, startResize } = useDrawerWidth();

  if (!open) return null;

  return (
    <>
      <Backdrop ref={backdropRef} onClick={closeOnBackdrop ? onClose : undefined} />
      <Panel
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        /* 스크롤 통과가 **패널 자신을 굴리지 않게** 하는 표식 (usePassThroughScroll) */
        data-pq-drawer-panel=""
        $width={DRAWER_W}
        style={{ '--pq-drawer-w': `${width}px` } as React.CSSProperties}
      >
        {/* 맨 앞에 둔다 — 맨 뒤면 본문의 «내가 마지막이면 안전영역 여백»(:last-child) 이 깨진다 */}
        <DrawerResize $side="right" data-testid="drawer-resize" aria-hidden="true" onPointerDown={startResize} />
        {children}
      </Panel>
    </>
  );
};

// ─── 서브 컴포넌트 ───
interface HeaderProps {
  onClose: () => void;
  children: React.ReactNode;
}
const Header: React.FC<HeaderProps> = ({ onClose, children }) => (
  <HeaderWrap>
    {/* ★ 2026-08-25 (Irene: "일정에서 상세 들어가면 뒤로가기 화살표도 안나와")
        폰에서 이 드로어는 전체화면이라 "닫기 X" 가 아니라 **뒤로가기**로 읽힌다.
        다른 화면(PanelBackButton)과 같은 자리·같은 모양으로 좌측 상단에 둔다.
        공용 프리미티브에 넣었으므로 일정·업무·고객 상세가 한 번에 통일된다. */}
    <BackBtn type="button" onClick={onClose} aria-label="back">
      <BackChevron />
    </BackBtn>
    <HeaderContent>{children}</HeaderContent>
    <CloseBtn type="button" onClick={onClose} aria-label="close">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <line x1="18" y1="6" x2="6" y2="18" />
        <line x1="6" y1="6" x2="18" y2="18" />
      </svg>
    </CloseBtn>
  </HeaderWrap>
);

const Body = styled.div`
  flex: 1; overflow-y: auto; overflow-x: hidden;
  /* ★ 패널 **안**을 끝까지 굴렸을 때 그 힘이 뒤 화면으로 넘어가지 않게(scroll chaining).
     배경 잠금을 푼 뒤로는 이것이 없으면 패널 목록 끝에서 뒤 화면이 딸려 움직인다 —
     폰에서는 드로어가 전체화면이라 **보이지도 않는 채** 뒤 스크롤 위치가 바뀐다.
     뒤 화면을 **일부러** 굴리는 것(백드롭 위에서)은 그대로 된다. */
  overscroll-behavior: contain;
  padding: 18px;
  display: flex; flex-direction: column; gap: 18px;
  /* iOS safe-area 하단 여유 — **본문이 맨 아래일 때만.**
     ★ 운영 #446 — 아래에 버튼 줄(Footer·DrawerFooter)이 있으면 그 줄이 안전영역을 이미 보정한다.
       본문에도 더하면 앱(아이폰 34px)에서 본문 끝과 버튼 줄 사이에 빈 띠가 생겼다. */
  padding-bottom: 18px;
  &:last-child { padding-bottom: calc(18px + var(--pq-safe-bottom, 0px)); }
  /* ★ 폰 좌우 여백은 페이지 본문(PageShell 폰 14px)과 같은 값 — 패널만 넓으면 화면을 오갈 때 튄다(#446). */
  @media (max-width: 640px) { padding-left: 14px; padding-right: 14px; }
  /* ★ 폰 — 본문은 스스로 굴리지 않는다. 패널(Panel)이 본문+버튼 줄을 **한 상자로** 굴린다(아래 Panel 머리말).
     flex 1 0 auto: 내용이 짧으면 버튼 줄을 화면 바닥으로 밀고, 길면 내용 뒤에 버튼 줄이 온다. */
  ${mediaPhone} { flex: 1 0 auto; overflow: visible; }
`;

const Footer = styled.div`
  padding: 12px 18px; border-top: 1px solid #E2E8F0;
  display: flex; justify-content: flex-end; gap: 8px; align-items: center;
  flex-shrink: 0; background: #fff;
  padding-bottom: calc(12px + var(--pq-safe-bottom, 0px));  @media (max-width: 640px) { padding-left: 14px; padding-right: 14px; }
`;

type DetailDrawerType = React.FC<DetailDrawerProps> & {
  Header: React.FC<HeaderProps>;
  Body: typeof Body;
  Footer: typeof Footer;
};
const DetailDrawer = DetailDrawerRoot as DetailDrawerType;
DetailDrawer.Header = Header;
DetailDrawer.Body = Body;
DetailDrawer.Footer = Footer;

export default DetailDrawer;

// ─── styled ───
const fadeIn = keyframes`
  from { opacity: 0; }
  to   { opacity: 1; }
`;
const slideInRight = keyframes`
  from { transform: translateX(100%); }
  to   { transform: translateX(0); }
`;

/** 좌표 (x,y) 밑에서 **실제로 스크롤될 수 있는** 첫 요소를 찾아 굴린다.
 *
 *  ★ 백드롭 자신과 드로어 패널은 건너뛴다. `elementsFromPoint` 는 위에서부터 주므로
 *    목록 행 → 목록 → 패널 셸 순으로 내려가며 처음 만나는 스크롤 컨테이너가 정답이다.
 *  ★ 조상 중에 스크롤 컨테이너가 없으면 문서가 받게 둔다(false 를 돌려 기본 동작 유지) —
 *    좁은 폭에서는 패널이 아니라 **바깥 셸이 스크롤**하는 화면이 있다.
 */
function scrollBeneath(x: number, y: number, dx: number, dy: number, skip: Element[]): boolean {
  const stack = document.elementsFromPoint(x, y);
  for (const el of stack) {
    if (skip.some((s) => s === el || s.contains(el))) continue;
    if (!(el instanceof HTMLElement)) continue;
    const st = window.getComputedStyle(el);
    const canY = /(auto|scroll)/.test(st.overflowY) && el.scrollHeight > el.clientHeight;
    const canX = /(auto|scroll)/.test(st.overflowX) && el.scrollWidth > el.clientWidth;
    if (canY || canX) {
      el.scrollBy({ top: canY ? dy : 0, left: canX ? dx : 0, behavior: 'instant' as ScrollBehavior });
      return true;
    }
  }
  return false;
}

/** 백드롭이 받은 휠·터치를 밑으로 넘긴다.
 *  ★ React 의 onWheel/onTouchMove 는 **passive** 로 붙어 preventDefault 가 통하지 않는다 —
 *    그대로 두면 우리가 굴린 만큼 문서도 같이 굴러 두 번 움직인다. 그래서 직접 붙인다. */
function usePassThroughScroll(ref: React.RefObject<HTMLDivElement | null>, open: boolean) {
  useEffect(() => {
    const node = ref.current;
    if (!open || !node) return undefined;
    const skip = () => [node, ...Array.from(document.querySelectorAll('[data-pq-drawer-panel]'))];
    const onWheel = (e: WheelEvent) => {
      if (scrollBeneath(e.clientX, e.clientY, e.deltaX, e.deltaY, skip())) e.preventDefault();
    };
    let lastY = 0; let lastX = 0;
    const onTouchStart = (e: TouchEvent) => {
      const tch = e.touches[0]; if (!tch) return;
      lastY = tch.clientY; lastX = tch.clientX;
    };
    const onTouchMove = (e: TouchEvent) => {
      const tch = e.touches[0]; if (!tch) return;
      const dy = lastY - tch.clientY; const dx = lastX - tch.clientX;
      lastY = tch.clientY; lastX = tch.clientX;
      if (scrollBeneath(tch.clientX, tch.clientY, dx, dy, skip())) e.preventDefault();
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    node.addEventListener('touchstart', onTouchStart, { passive: true });
    node.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      node.removeEventListener('wheel', onWheel);
      node.removeEventListener('touchstart', onTouchStart);
      node.removeEventListener('touchmove', onTouchMove);
    };
  }, [ref, open]);
}

const Backdrop = styled.div`
  /* ★ 2026-09-17 — 기준선을 **상단 크롬 전체 아래**(--pq-chrome-bottom)로 올린다.
     Irene: *"모바일에서 업무추가 버튼 누르면 서브헤더가 위로 붙어서 안보여. 헤더 아래로 나오게 해줘."*
     여태 --chrome-top(탭바 아래)이라 **미러 모드(폰)에서는 0** 이었다 — 드로어가 모바일 헤더까지
     통째로 덮어, 드로어 제목이 화면 맨 위에 붙고 위에 아무것도 없어 «어디인지» 를 잃었다.
     --pq-chrome-bottom 은 탭 모드=탭바 아래 / 폰=모바일 헤더 아래 / 그 외 0 이라
     **데스크탑 탭 모드 동작은 그대로**고 폰에서만 헤더가 남는다.
     숫자를 적지 않는다 — 상태바 인셋이 있는 기기에서 거짓이 된다. */
  /* ★ 기준선은 --pq-panel-top: 모든 폭에서 상단 크롬 아래(2026-10-17 — 폰도 앱 머리줄을 남긴다, index.css). */
  /* ★ 2026-11-04 — 왼쪽은 고정 메뉴 폭만큼 비운다(--pq-nav-w, hooks/useNavWidthVar). 0 이면 아이패드 가로·데스크탑에서
     막이 메뉴를 덮어 첫 탭이 «드로어 닫기» 로 먹혔다(«여러 번 눌러야 이동», Fable 실측). */
  position: fixed; top: var(--pq-panel-top, 0px); left: var(--pq-nav-w, 0px); right: 0; bottom: 0;
  background: rgba(15, 23, 42, 0.08);
  /* RightDock FAB(z-index 120) 위로 — 드로어 열리면 우하단 퀵메뉴가 드로어를 뚫고 나오지 않게.
     위계: 페이지크롬(99·100) < FAB(120) < 드로어(125·130) < 센터모달(1000+). */
  z-index: 125;
  animation: ${fadeIn} 0.22s ease-out;
  @media (prefers-reduced-motion: reduce) { animation: none; }
`;

// 공통 드로어 폭 규칙 — 항상 왼쪽 56px strip 남겨 햄버거 패턴처럼 바깥 탭 = 닫기
// 모바일 키보드 대응(#79): 높이를 bottom:0(레이아웃 뷰포트) 대신 --vvh(visual viewport)에 바운드.
//   키보드가 올라오면 --vvh 가 줄어 Panel 이 같이 줄고 → Body(flex:1) 스크롤 + Footer(액션바)가
//   항상 키보드 위에 유지된다. 데스크탑은 --vvh = 전체 높이라 무변경.
const Panel = styled.aside<{ $width: number }>`
  /* --vv-top: iOS 가 키보드를 올리며 visual viewport 를 밀어낸 양(main.tsx 가 sync).
     이걸 안 더하면 fixed 패널이 화면 위로 밀려 **헤더와 제목이 잘려 나간다**.
     키보드 없음/데스크탑 = 0 → 기존과 동일. */
  position: fixed; top: calc(var(--pq-panel-top, 0px) + var(--vv-top, 0px)); right: 0;
  height: calc(var(--vvh, 100dvh) - var(--pq-panel-top, 0px));
  z-index: 130;
  background: #fff;
  display: flex; flex-direction: column;
  border-left: 1px solid #E2E8F0;
  box-shadow: -16px 0 40px rgba(15, 23, 42, 0.14);
  animation: ${slideInRight} 0.28s cubic-bezier(0.22, 1, 0.36, 1);
  width: min(${({ $width }) => $width}px, calc(100vw - ${DRAWER_STRIP}px));
  @media (min-width: 1025px) { width: min(var(--pq-drawer-w), calc(100vw - var(--pq-nav-w, 0px) - ${DRAWER_STRIP}px)); }
  /* ≤640px — 문서화된 계약(파일 상단 §)대로 100vw 풀스크린. 여태 min(width,100vw-56)만 있어
     폰에서도 56px 조각이 남아 뒤 화면이 비쳤다(새 일정 드로어 왼쪽 달력 노출). 풀스크린이면
     좌측 border·그림자도 불필요, 하단 safe-area 확보. DetailDrawer 쓰는 모든 드로어에 일괄 적용. */
  /* ★ 운영 #266 — 여기에 padding-bottom: var(--pq-safe-bottom, 0px) 를 두지 말 것.
     Body(L~90)와 Footer(L~96), 그리고 공용 DrawerFooter 가 **각자** safe-area 를 이미 보정한다.
     Panel 에도 주면 iPhone 에서 푸터 아래에 34px 짜리 빈 흰 띠가 한 겹 더 생긴다
     (Irene: "하단에 푸터부분이 너무 넓어. 여백이 많아"). 하단 보정은 안쪽 요소가 책임진다. */
  ${mediaPhone} {
    width: 100vw;
    border-left: none;
    /* ★ 2026-10-22 — 폰에서 버튼 줄(취소·저장)을 **화면에 고정하지 않는다.**
       Irene: *"일정 추가할 때 모바일에서 푸터가 이상하게 높게 나오고 아래 뚫려서 뒤 내용 스크롤 하면 다 보여서
       에러같고 날짜지정이나 다른 거 입력하려는데도 방해 … 모바일에서는 모든 고정푸터 다 고정 안해야 하는 거 아니야?"*
       키보드가 뜨면 패널이 보이는 높이(--vvh)로 줄고, 고정된 버튼 줄이 키보드 바로 위 — 화면 한가운데 — 에 떠서
       입력 칸·날짜 고르기를 덮었다. 이제 패널 자신이 스크롤 상자이고 버튼 줄은 내용 끝(짧으면 바닥)에 온다.
       머리(뒤로·제목)만 위에 붙는다(HeaderWrap sticky).
       ★ 아래 «뚫림» — 패널 바닥(= 보이는 높이)과 실제 화면 바닥 사이가 비면(키보드가 내려가는 중 · iOS 가 보이는
       영역을 미는 동안 · 브라우저 하단 막대) 거의 투명한 덮개 너머로 뒤 화면이 보이고 굴렀다. 흰색을 아래로
       이어 그려 그 틈을 막는다(스크롤 상자라 ::after 는 잘리므로 그림자로 — 옆으로 번지는 쪽은 화면 밖). */
    overflow-y: auto; overflow-x: hidden;
    overscroll-behavior: contain;
    box-shadow: 0 100vh 0 100vh #fff;
  }
  @media (prefers-reduced-motion: reduce) { animation: none; }
`;

/** 폭 손잡이 — 데스크탑만(≤1024 숨김은 PanelResizeHandle). 본문 안의 붙박이 줄·미리보기보다 위에 있어야 잡힌다. */
const DrawerResize = styled(PanelResizeHandle)`
  z-index: 20; touch-action: none;
`;

const HeaderWrap = styled.div`
  display: flex; align-items: flex-start; gap: 10px;
  padding: 16px 18px 14px;
  border-bottom: 1px solid #E2E8F0;
  flex-shrink: 0;
  /* iOS safe-area 상단 여유 — 상태바 영역.
     ★ 운영 #435 (2026-09-28) — Irene: *"우측패널 업무상세가 상단에 모바일에서 여백이 생겨. 왜 우측패널들
       이런 문제가 있는 거야?"* 패널은 이미 --pq-chrome-bottom(= 모바일 헤더 + 상태바) 아래에서 시작하는데
       여기서 상태바를 **한 번 더** 더해, 앱(아이폰 47px)에서 모든 우측패널 머리에 빈 띠가 생겼다.
       브라우저는 safe-top 이 0 이라 보이지 않았다. 크롬이 상태바를 이미 덮은 만큼은 빼고, 크롬이 없을 때
       (넓은 폭 미러 모드 = chrome-bottom 0)만 상태바 자리를 비운다. */
  padding-top: calc(16px + max(0px, var(--pq-safe-top, 0px) - var(--pq-panel-top, 0px)));
  @media (max-width: 640px) { padding-left: 14px; padding-right: 14px; }
  /* 폰 — 패널이 통째로 구르므로 머리(뒤로·제목·닫기)만 위에 붙인다(Panel 머리말 2026-10-22). */
  ${mediaPhone} { position: sticky; top: 0; z-index: 3; background: #fff; }
`;

const HeaderContent = styled.div` flex: 1; min-width: 0; `;

const BackBtn = styled.button`
  /* 데스크탑에는 옆에 목록이 그대로 보이므로 필요 없다 — 폰·태블릿에서만.
     모양은 공용 뒤로 버튼(backButtonLook) 그대로 — 채팅·메일·업무 상세와 같은 ‹ (2026-10-19). */
  ${backButtonLook}
  display: none;
  @media (max-width: 1024px) { display: inline-flex; }
`;

const CloseBtn = styled.button`
  /* touch-target-44: 폰 터치 타깃 (theme/tokens CONTROL.touchMin). 데스크탑 크기는 그대로. */
  @media (max-width: 640px) { min-width: 44px; min-height: 44px; }

  width: 34px; height: 34px; border: none; background: transparent;
  color: #64748B; border-radius: 8px; cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0;
  &:hover { background: #F1F5F9; color: #0F172A; }
  /* 폰은 ✕ 를 그리지 않는다 — 왼쪽 ‹ 가 같은 일을 한다(업무 상세와 같은 규칙, 2026-10-19).
     둘 다 그리면 이 패널만 «‹ 와 ✕» 두 개가 보여 다른 폰 상세와 모양이 달랐다(문의 인박스 신고). */
  @media (max-width: 640px) { display: none; }
`;
