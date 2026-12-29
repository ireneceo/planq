// VisibilityChip — "공개: 팀" 형태의 공개범위 칩 (N+88 통일).
// Q docs 문서 상세 상단의 VisChip 패턴을 공통화 — Q Note 리뷰·메모, Q docs 가 같은 칩 사용.
// (작은 아이콘 배지는 VisibilityBadge, 클릭형 라벨 칩은 이 컴포넌트)
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import type { VLevel } from './VisibilityBadge';

interface Props {
  level: VLevel;
  onClick?: () => void;     // 있으면 클릭 가능 (변경 모달 트리거)
  disabled?: boolean;
  className?: string;
  /** 바로 옆에 이미 «공개 범위» 이름이 있는 좁은 칸 — «공개:» 앞말을 화면에서만 뺀다(읽어 주는 이름에는 남긴다) */
  hideLabel?: boolean;
  /** 검사 하니스 손잡이 (CLAUDE.md §17) — 위치·문구 휴리스틱으로 집으면 화면이 바뀔 때 검사가 거짓말한다 */
  'data-testid'?: string;
}

const VisibilityChip: React.FC<Props> = ({ level, onClick, disabled, className, hideLabel, 'data-testid': testId }) => {
  const { t } = useTranslation('common');
  const lv = level || 'L3';
  const label = t(`vault.vis.${lv}`, { defaultValue: { L1: '나만', L2: '팀', L3: '워크스페이스', L4: '외부' }[lv] }) as string;
  const openLabel = t('vault.visOpenLabel', { defaultValue: '공개' }) as string;
  return (
    <Chip type="button" data-testid={testId} $level={lv} onClick={onClick} disabled={disabled || !onClick}
      aria-label={`${openLabel}: ${label}`}
      title={t('vault.visChangeHint', { defaultValue: '공개 범위 변경' }) as string} className={className}>
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="3" /><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
      </svg>
      <ChipText>{hideLabel ? label : `${openLabel}: ${label}`}</ChipText>
    </Chip>
  );
};

export default VisibilityChip;

const Chip = styled.button<{ $level: NonNullable<VLevel> }>`
  display: inline-flex; align-items: center; gap: 5px;
  height: 28px; padding: 0 10px; min-width: 0; max-width: 100%; white-space: nowrap;
  svg { flex-shrink: 0; }
  background: ${p => p.$level === 'L1' ? '#F1F5F9' : p.$level === 'L2' ? '#FEF3C7' : p.$level === 'L4' ? '#FCE7F3' : '#CCFBF1'};
  color: ${p => p.$level === 'L1' ? '#475569' : p.$level === 'L2' ? '#92400E' : p.$level === 'L4' ? '#9F1239' : '#0F766E'};
  border: 1px solid ${p => p.$level === 'L1' ? '#CBD5E1' : p.$level === 'L2' ? '#FDE68A' : p.$level === 'L4' ? '#FBCFE8' : '#5EEAD4'};
  border-radius: 999px;
  font-size: 0.75rem; font-weight: 600;
  cursor: pointer;
  transition: filter 0.12s;
  &:hover:not(:disabled) { filter: brightness(0.97); }
  &:disabled { cursor: default; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 1px; }
`;
const ChipText = styled.span`min-width: 0; overflow: hidden; text-overflow: ellipsis;`;
