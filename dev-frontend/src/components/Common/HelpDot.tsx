// HelpDot — 페이지/섹션 헤더 옆 작은 ⓘ (도움말 인지 보조).
// 30년차 UX 원칙:
//   - 노이즈 0: hover 전엔 거의 안 보일 만큼 옅게
//   - 컨텍스트 우선: 그 화면·그 섹션의 정보만
//   - Cue 출구: 정적 안내로 안 풀리면 Cue 에게 자연어 질의로 연결 (askCue prop)
//   - 모바일: tap 으로 popover 토글, outside 탭 닫힘
//   - Portal 렌더 — 부모의 overflow:hidden 에 잘리지 않음 (Q Note 사이드바 등)
//   - Popover 본문 줄바꿈 (\n) 그대로 표시 (white-space: pre-line)
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { askCue as askCueTo, openHelp } from '../../utils/cueAsk';
import { useIsClientHere } from '../../hooks/useWorkspaceCue';
import { useFloatingPanel } from './popoverAnchor';
import { IconHelpMark } from '../Layout/navIcons';

export interface HelpDotProps {
  /** popover 본문. \n 으로 줄바꿈 가능 */
  children: React.ReactNode;
  /** "Q helper 에 묻기" prefill 텍스트 (Q위키/Cue 탭 입력란에 채워짐) */
  askCue?: string;
  /**
   * "Q helper 에 묻기" 클릭 시 진입 탭 (F6).
   * 'wiki' = Q위키(PlanQ 사용법 매뉴얼, 기본값) / 'cue' = Cue(워크스페이스 데이터, 로그인 전용).
   * HelpDot 은 "이 기능이 어떻게 작동하는지" 사용법 질의가 기본이므로 Q위키로 보낸다.
   */
  askTab?: 'wiki' | 'cue';
  /** 작은 화면 자동 정렬 — 'top'|'bottom' 강제 시 하단 잘림 방지 */
  placement?: 'top' | 'bottom' | 'auto';
  /** 호출 위치 식별 — 추후 분석 연결 */
  topic?: string;
  className?: string;
  /**
   * 'dot'(기본) = 옅은 ⓘ, 누르면 설명 풍선 / 'pill' = 물음표 + «도움말» 글자, 누르면 바로 도움말 창(PlanQ 사용법).
   * pill 은 첫 화면 머리줄용(대시보드·확인 필요, 2026-12-30 Irene «고객이 못찾아»). 설명 풍선은 마우스를 올릴 때만.
   */
  variant?: 'dot' | 'pill';
}

const POPOVER_GAP = 8;

const HelpDot: React.FC<HelpDotProps> = ({ children, askCue, askTab = 'wiki', placement = 'auto', className, variant = 'dot' }) => {
  const { t } = useTranslation('common');
  const { t: tNav } = useTranslation('layout');
  const isClient = useIsClientHere();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const hoverOpenedRef = useRef(false);   // 지금 열린 것이 «올려서» 열린 것인가 — 바로 뒤 누름이 닫지 않게

  // 자리는 공용 placeFloating 한 벌 — 아래가 모자라면 위로 · 둘 다 모자라면 높이를 맞춰 안에서 스크롤 · 가로는 화면 안 (2026-11-23).
  //   옛 계산은 위로 펼 때 `calc(top - 100%)` 를 썼는데 fixed 요소의 100% 는 **화면 높이**라 화면 밖으로 날아갔고,
  //   아래로 펼 때는 높이를 재지 않아(«200px 이면 되겠지») 긴 도움말이 화면 아래에서 잘렸다.
  const { ref: popoverRef, style: floatStyle } = useFloatingPanel<HTMLDivElement>(open ? triggerRef.current : null, {
    align: 'start', gap: POPOVER_GAP, prefer: placement === 'top' ? 'up' : 'down', zIndex: 9999,
  });

  // 외부 클릭/Esc 닫기 + 스크롤·리사이즈 시 닫기
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (triggerRef.current?.contains(e.target as Node)) return;
      if (popoverRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onScroll = () => setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [open]);

  const handleAskCue = () => {
    if (!askCue) return;
    // F6 — Q helper 드로어의 진입 탭 지정 (기본 Q위키). 드로어가 detail.tab 으로 분기.
    askCueTo(askCue, askTab);
    setOpen(false);
  };

  return (
    <Anchor className={className}>
      {variant === 'pill' ? (
        // 누르면 풍선은 닫고 도움말 창을 연다. 폰은 탭 한 번에 mouseenter·click 이 같이 와도 결과가 같다.
        <Pill ref={triggerRef} type="button" data-testid="help-pill"
          onClick={() => { setOpen(false); openHelp(); }}
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={(e) => { if (!popoverRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false); }}>
          <IconHelpMark size={14} />{tNav('nav.helpShort')}
        </Pill>
      ) : (
      <Trigger
        ref={triggerRef}
        type="button"
        // ★ 2026-10-05 — 올리면 열고(hover) 누르면 뒤집기(toggle)였다. 마우스로 누르면 «올림→열림→누름→닫힘» 이라
        //   아무 일도 없는 버튼이 됐고, **폰은 탭 한 번에 mouseenter·click 이 같이 와서 한 번도 안 열렸다.**
        //   (버튼 순찰 «눌러도 반응 없음» 이 잡았다.) 올려서 막 열린 직후의 누름은 «닫기» 가 아니라 «그대로 두기» 다.
        onClick={() => {
          if (hoverOpenedRef.current) { hoverOpenedRef.current = false; setOpen(true); return; }
          setOpen(v => !v);
        }}
        onMouseEnter={() => { if (!open) hoverOpenedRef.current = true; setOpen(true); }}
        onMouseLeave={() => { hoverOpenedRef.current = false; }}
        aria-label={t('helpDot.ariaLabel', '도움말') as string}
        aria-expanded={open}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="8" x2="12" y2="13" />
          <circle cx="12" cy="16.5" r="0.5" fill="currentColor" />
        </svg>
      </Trigger>
      )}
      {open && createPortal(
        <Popover
          ref={popoverRef}
          role="tooltip"
          style={floatStyle}
          onMouseLeave={() => setOpen(false)}
        >
          <Body>{children}</Body>
          {askCue && (
            <AskCueLink type="button" onClick={handleAskCue}>
              <span>{isClient ? t('helpDot.askHelp') : t('helpDot.askQhelper', 'Cue 에게 자세히 묻기')}</span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6"/></svg>
            </AskCueLink>
          )}
        </Popover>,
        document.body
      )}
    </Anchor>
  );
};

export default HelpDot;

// 제목 글자 바로 옆에 붙도록 — 작은 간격 + 정확한 vertical 정렬
const Anchor = styled.span`
  position: relative;
  display: inline-flex;
  align-items: center;
  vertical-align: middle;
  margin-left: 4px;
  flex-shrink: 0;
  line-height: 1;
`;
const Trigger = styled.button`
  width: 18px; height: 18px;
  display: inline-flex; align-items: center; justify-content: center;
  background: transparent;
  border: none; border-radius: 50%;
  color: #94A3B8;
  cursor: pointer;
  padding: 0;
  line-height: 1;
  transition: color 0.15s, background 0.15s;
  &:hover { color: #14B8A6; background: #F0FDFA; }
  &:focus-visible { outline: 2px solid rgba(20,184,166,0.3); outline-offset: 2px; }
  svg { display: block; width: 14px; height: 14px; }

  /* 폰 실측(375px)에서 18x18 이었다 — 손가락으로 누르기엔 너무 작다(WCAG 2.5.5 · iOS HIG 44).
     ★ 보이는 크기는 그대로 둔다. 라벨 옆 인라인이라 원이 커지면 글줄이 어색해진다.
       손가락 기기에서만 **누르는 영역**을 44 로 넓힌다(투명 영역이라 화면은 안 바뀐다).
       마우스에는 적용하지 않는다 — 44 짜리 투명 영역이 옆 요소 클릭을 삼킬 수 있다. */
  position: relative;
  @media (pointer: coarse) {
    &::after {
      content: '';
      position: absolute;
      top: 50%; left: 50%;
      transform: translate(-50%, -50%);
      width: 44px; height: 44px;
    }
  }
`;
const Pill = styled.button`
  position: relative;
  display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0;
  height: 32px; padding: 0 12px 0 10px;
  background: #F0FDFA; color: #0F766E;
  border: 1px solid #99F6E4; border-radius: 999px;
  font-family: inherit; font-size: 0.75rem; font-weight: 600; line-height: 1; white-space: nowrap;
  cursor: pointer; transition: background 0.15s;
  &:hover { background: #CCFBF1; }
  &:focus-visible { outline: 2px solid rgba(20,184,166,0.4); outline-offset: 2px; }
  svg { display: block; flex-shrink: 0; }
  /* 손가락 기기 — 보이는 크기는 두고 누르는 영역만 세로 44 */
  @media (pointer: coarse) {
    &::after { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 44px; transform: translateY(-50%); }
  }
`;
const Popover = styled.div`
  position: fixed;
  width: 280px;
  background: #FFFFFF;
  border: 1px solid #E2E8F0;
  border-radius: 10px;
  padding: 14px 16px;
  box-shadow: 0 4px 16px rgba(15,23,42,0.10);
  z-index: 9999;
  font-size: 0.78125rem;
  color: #334155;
  line-height: 1.65;
  text-align: left;
  cursor: default;
`;
const Body = styled.div`
  margin: 0;
  white-space: pre-line;
  word-break: keep-all;
`;
const AskCueLink = styled.button`
  display: inline-flex; align-items: center; gap: 4px;
  margin-top: 10px; padding: 0;
  background: transparent; border: none;
  font-size: 0.75rem; font-weight: 600;
  color: #0D9488;
  cursor: pointer;
  &:hover { color: #0F766E; text-decoration: underline; }
`;
