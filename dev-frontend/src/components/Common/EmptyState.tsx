// 빈 상태 공용 컴포넌트.
// 디자인 기준 (Q Note 현재 값) — 모든 페이지 동일:
//   아이콘 원: 72×72, bg #F0FDFA, fg #0D9488
//   제목: 22px / 700 / #0F172A
//   설명: 14px / #64748B / line-height 1.6
//   CTA: height 44, padding 0 28, bg #14B8A6→#0D9488 hover, 14px/600
import React from 'react';
import styled from 'styled-components';

/** 시작 방법이 셋 이상인 화면의 선택지 — 그 화면 «+» 메뉴와 **같은 목록**에서 만들어 넘긴다(따로 적으면 메뉴가 바뀔 때 어긋난다). */
export interface EmptyChoice {
  key: string;
  label: React.ReactNode;
  desc?: React.ReactNode;              // disabled 면 여기에 이유를 적는다
  icon?: React.ReactNode;
  disabled?: boolean;
  testId?: string;
  onPick: () => void;
}

export interface EmptyStateProps {
  // 36×36 SVG 권장 (lg/md). sm 에선 비활성/optional
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;       // 한 줄 또는 <>line1<br/>line2</>
  ctaLabel?: string;
  ctaIcon?: React.ReactNode;
  onCta?: () => void;
  // 보조 CTA (예: "Cue 에게 묻기") — 30년차 디자인: 1차 액션 + 2차 도움말 분리
  secondaryCtaLabel?: string;
  onSecondaryCta?: () => void;
  choices?: EmptyChoice[];             // 있으면 버튼 대신 카드로 그린다
  size?: 'sm' | 'md';                  // sm: 리스트 row 작은 빈 상태, md: 페이지 전체 빈 상태
  className?: string;
  // 하니스 계약(CLAUDE.md §17) — CTA 버튼에 붙는 앵커. rest props 를 흘리지 않는 컴포넌트라
  //   호출부에서 data-testid 를 줘도 DOM 에 닿지 않는다. 명시 prop 으로 받는다.
  ctaTestId?: string;
}

const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, description, ctaLabel, ctaIcon, onCta, secondaryCtaLabel, onSecondaryCta, choices, size = 'md', className, ctaTestId }) => {
  return (
    <Wrap className={className} $size={size}>
      {icon && size === 'md' && <IconCircle>{icon}</IconCircle>}
      <Title $size={size}>{title}</Title>
      {description && <Desc $size={size}>{description}</Desc>}
      {!!choices?.length && (
        <ChoiceGrid data-testid="empty-choices">
          {choices.map((c) => (
            <Choice key={c.key} type="button" disabled={c.disabled} onClick={c.onPick} data-testid={c.testId}>
              {c.icon && <ChoiceIcon aria-hidden="true">{c.icon}</ChoiceIcon>}
              <ChoiceText>
                <ChoiceLabel>{c.label}</ChoiceLabel>
                {c.desc && <ChoiceDesc>{c.desc}</ChoiceDesc>}
              </ChoiceText>
            </Choice>
          ))}
        </ChoiceGrid>
      )}
      {(ctaLabel || secondaryCtaLabel) && (
        <CtaRow>
          {ctaLabel && onCta && (
            <Cta type="button" onClick={onCta} data-testid={ctaTestId}>
              {ctaIcon}
              <span>{ctaLabel}</span>
            </Cta>
          )}
          {secondaryCtaLabel && onSecondaryCta && (
            <SecondaryCta type="button" onClick={onSecondaryCta}>
              <span>{secondaryCtaLabel}</span>
            </SecondaryCta>
          )}
        </CtaRow>
      )}
    </Wrap>
  );
};

export default EmptyState;

const Wrap = styled.div<{ $size: 'sm' | 'md' }>`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  width: 100%;
  /* 사이클 N+22 — 부모가 grid item 이어도 자체 너비 100% + 가운데 보장.
     min-height 로 빈 컨테이너에서도 시각적으로 안정된 높이 확보. */
  ${p => p.$size === 'md'
    ? `flex: 1; padding: 40px; min-height: 280px; grid-column: 1 / -1;`
    : `padding: 20px 16px;`}
`;
const IconCircle = styled.div`
  width: 72px;
  height: 72px;
  border-radius: 50%;
  background: #F0FDFA;
  color: #0D9488;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 20px;
`;
const Title = styled.h2<{ $size: 'sm' | 'md' }>`
  font-size: ${p => p.$size === 'md' ? '1.375rem' : '0.8125rem'};
  font-weight: ${p => p.$size === 'md' ? '700' : '600'};
  color: ${p => p.$size === 'md' ? '#0F766E' : '#64748B'};
  margin: 0 0 ${p => p.$size === 'md' ? '8px' : '4px'};
`;
const Desc = styled.p<{ $size: 'sm' | 'md' }>`
  font-size: ${p => p.$size === 'md' ? '0.875rem' : '0.75rem'};
  color: #94A3B8;
  margin: 0 0 ${p => p.$size === 'md' ? '24px' : '8px'};
  line-height: 1.6;
`;
const CtaRow = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 12px;
`;
const Cta = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 44px;
  padding: 0 28px;
  background: #14B8A6;
  color: #FFFFFF;
  border: none;
  border-radius: 10px;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s;
  &:hover { background: #0D9488; }
`;
const SecondaryCta = styled.button`
  display: inline-flex;
  align-items: center;
  height: 44px;
  padding: 0 20px;
  background: transparent;
  color: #0D9488;
  border: 1px solid #99F6E4;
  border-radius: 10px;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
  &:hover { background: #F0FDFA; border-color: #14B8A6; }
`;
/* 넓은 칸 두 줄, 좁은 칸(목록 패널·폰) 한 줄 — 화면 폭이 아니라 놓인 칸의 폭으로 갈린다. */
const ChoiceGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
  gap: 10px;
  width: 100%;
  max-width: 560px;
`;
const Choice = styled.button`
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
  min-height: 56px;
  padding: 12px 14px;
  text-align: left;
  background: #FFFFFF;
  border: 1px solid #E2E8F0;
  border-radius: 10px;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
  &:hover:not(:disabled) { background: #F0FDFA; border-color: #14B8A6; }
  &:focus-visible { outline: 2px solid #0D9488; outline-offset: 2px; }
  &:disabled { cursor: not-allowed; opacity: 0.55; }
`;
const ChoiceIcon = styled.span`flex-shrink: 0; display: inline-flex;`;
const ChoiceText = styled.span`display: block; min-width: 0; flex: 1;`;
const ChoiceLabel = styled.span`display: block; font-size: 0.875rem; font-weight: 600; color: #0F172A;`;
const ChoiceDesc = styled.span`display: block; margin-top: 2px; font-size: 0.75rem; line-height: 1.5; color: #64748B;`;
