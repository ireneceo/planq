// PlanQ 보조 AI 버튼 — 파스텔 민트. 단일 소스.
//
// AI 버튼은 두 단계로 나눈다:
//  - AiActionButton (별 + Coral)  : 그 화면의 주 AI 액션 (답변 초안 쓰기, 문서 자동 작성, 지식 자동 추가)
//  - AiAssistButton (별 + 파스텔 민트) : 패널 안에서 거드는 보조 액션 (요약 생성, 업무 추출)
// 보조까지 전부 Coral 이면 화면이 빨간 버튼투성이가 되어 정작 주 액션이 안 보인다.
//
// 원본: Q Talk ChatPanel 의 업무 추출 버튼 (운영 라이브 디자인) — 그대로 박제.
import styled, { keyframes } from 'styled-components';
import CueStar from './CueStar';
import { useCueButton, type CueUnit } from '../../hooks/useCueCost';

interface Props {
  onClick: () => void;
  label: string;
  title?: string;
  disabled?: boolean;
  loading?: boolean;
  /** 패널을 여닫는 버튼이면 열림 상태(aria-pressed + 진한 바탕). */
  pressed?: boolean;
  /** 라벨 뒤 작은 숫자(예: 업무 후보 수). 0·없음이면 안 그린다. */
  count?: number;
  /** 이 단추가 바로 쓰는 Cue 기능 이름(서버 action) — 주면 «Cue N회» 가 말풍선·진행 글자에 붙는다. 창을 여는 단추에는 주지 않는다(창 안 실행 단추 옆 CueHint) */
  cueAction?: string;
  cueUnit?: CueUnit;
  testId?: string;
}

export default function AiAssistButton({ onClick, label, title, disabled, loading, pressed, count, testId, cueAction, cueUnit }: Props) {
  const cue = useCueButton({ action: cueAction, unit: cueUnit, title, loading });
  return (
    <Btn type="button" onClick={onClick} {...cue.tip} disabled={disabled || loading}
      aria-pressed={pressed === undefined ? undefined : pressed} data-testid={testId}>
      {loading ? <Spinner aria-hidden="true" /> : <CueStar size={12} />}
      {label}{cue.suffix}
      {!!count && count > 0 && <Count>{count}</Count>}
    </Btn>
  );
}

const spin = keyframes`to { transform: rotate(360deg); }`;

const Spinner = styled.span`
  width: 12px; height: 12px; flex-shrink: 0;
  border: 2px solid #99F6E4;
  border-top-color: #0F766E;
  border-radius: 50%;
  animation: ${spin} 0.6s linear infinite;
  @media (prefers-reduced-motion: reduce) { animation-duration: 2s; }
`;

const Btn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  background: #F0FDFA;
  color: #0F766E;
  border: 1px solid #99F6E4;
  border-radius: 6px;
  font-size: 0.6875rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.15s ease;
  &:hover:not(:disabled) { background: #CCFBF1; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
  &:disabled { opacity: 0.6; cursor: not-allowed; }
  &[aria-pressed='true'] { background: #CCFBF1; border-color: #14B8A6; }
`;

const Count = styled.span`
  min-width: 16px; height: 16px; padding: 0 4px; box-sizing: border-box;
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: 8px; background: #14B8A6; color: #FFFFFF;
  font-size: 0.625rem; font-weight: 700;
`;
