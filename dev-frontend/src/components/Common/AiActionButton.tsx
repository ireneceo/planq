// PlanQ 표준 AI 액션 버튼 — 단일 소스. 모든 AI 진입점은 이 컴포넌트 재사용.
// 디자인 룰: Coral→Pink 그라디언트 + 5각 별 + 흰글자. 절대 변경 금지.
// 원본: components/Docs/PostsPage.tsx 의 AiBtn (운영 라이브 디자인).
//
// 사용자는 "누르면 AI 가 써준다" 를 색·아이콘만 보고 바로 알아야 한다. 그래서 화면마다
// 회색 secondary 로 흩어져 있던 AI 진입점(메일 답변 초안, 맥락 요약, 지식 자동 추가,
// 문서 자동 작성)을 전부 이 하나로 모은다. 새 AI 기능도 반드시 이걸 쓴다.
//
// size: sm(32px — **머리줄**) / filter(36px — **필터줄**) / md(40px — 폼·컴포저에서 ActionButton md 와 정렬)
//   ★ 2026-09-15 — 'filter' 를 더했다. 머리줄과 필터줄은 기준 높이가 다르다(32 vs 36 —
//     memory `feedback_uiux_unified_master`). 프로젝트 문서·정보 탭 툴바에서 이 버튼만 32 라
//     검색칸(36)·정렬 셀렉트(36)와 줄이 어긋났다(실측). sm 을 36 으로 바꾸면 머리줄 쓰는 곳이
//     같이 틀어지므로 **변형을 정의**한다(DetailDrawer 폭과 같은 방식).
import styled, { keyframes } from 'styled-components';
import CueStar from './CueStar';
import { useCueButton, type CueUnit } from '../../hooks/useCueCost';
import { useIsClientHere } from '../../hooks/useWorkspaceCue';

interface Props {
  onClick: () => void;
  label: string;          // 화면에 보이는 버튼 문구 (호출부에서 t() 로 넘긴다)
  title?: string;         // 호버 힌트
  disabled?: boolean;
  loading?: boolean;      // 생성 중 — 별 자리에 스피너 + 클릭 차단
  size?: 'sm' | 'filter' | 'md';
  /** 이 단추가 바로 쓰는 Cue 기능 이름(서버 action) — 주면 «Cue N회» 가 말풍선·진행 글자에 붙는다. 창을 여는 단추에는 주지 않는다(창 안 실행 단추 옆 CueHint) */
  cueAction?: string;
  cueUnit?: CueUnit;
  className?: string;
  testId?: string;        // CLAUDE.md §17 — 모달/드로어 오프너는 data-testid 필수 (하니스 안정성)
}

export default function AiActionButton({
  onClick, label, title, disabled, loading, size = 'sm', className, testId, cueAction, cueUnit,
}: Props) {
  const cue = useCueButton({ action: cueAction, unit: cueUnit, title, loading });
  // 고객에게는 워크스페이스 AI 가 없다(D124) — 화면마다 조건을 달지 않고 단추 한 곳에서 안 그린다
  if (useIsClientHere()) return null;
  return (
    <Btn
      type="button"
      onClick={onClick}
      {...cue.tip}
      disabled={disabled || loading}
      $size={size}
      className={className}
      data-testid={testId}
    >
      {loading ? (
        <Spinner aria-hidden="true" />
      ) : (
        <CueStar size={size === 'md' ? 14 : 12} />
      )}
      {label}{cue.suffix}
    </Btn>
  );
}

const spin = keyframes`to { transform: rotate(360deg); }`;

const Spinner = styled.span`
  width: 12px; height: 12px; flex-shrink: 0;
  border: 2px solid rgba(255, 255, 255, 0.45);
  border-top-color: #fff;
  border-radius: 50%;
  animation: ${spin} 0.7s linear infinite;
  @media (prefers-reduced-motion: reduce) { animation-duration: 2s; }
`;

const Btn = styled.button<{ $size: 'sm' | 'filter' | 'md' }>`
  height: ${(p) => (p.$size === 'md' ? 40 : p.$size === 'filter' ? 36 : 32)}px;
  padding: 0 ${(p) => (p.$size === 'md' ? 16 : 12)}px;
  display: inline-flex; align-items: center; justify-content: center;
  gap: ${(p) => (p.$size === 'md' ? 6 : 4)}px;
  font-size: ${(p) => (p.$size === 'md' ? 13 : 12) / 16}rem;
  font-weight: 700; color: #fff; white-space: nowrap;
  background: linear-gradient(135deg, #F43F5E 0%, #BE185D 100%);
  border: none; border-radius: 8px; cursor: pointer;
  transition: opacity 0.15s, transform 0.15s;
  &:hover:not(:disabled) { transform: translateY(-1px); }
  &:focus-visible { outline: 2px solid #F43F5E; outline-offset: 2px; }
  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;
