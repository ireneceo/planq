// 이어지는 업무 칩 — 목록 제목 옆 «앞 업무 대기 중 / 시작 가능 / 순서 어긋남» (docs/TASK_BATON_DESIGN.md §6-3)
//   값은 서버 계산(baton_state) 그대로 그린다. 모르는 값은 그리지 않되 개발 로그에 남긴다(.claude/rules/status-values.md).
//   색만으로 뜻을 전하지 않게 글자를 늘 같이 둔다.
import React from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { BATON_STATES, type BatonState } from '../../../services/taskBaton';

interface Props {
  state?: string | null;
  /** 폰 줄처럼 좁은 곳 — 조금 작게 */
  compact?: boolean;
  onClick?: (e: React.MouseEvent) => void;
}

const warned = new Set<string>();

const BatonChip: React.FC<Props> = ({ state, compact, onClick }) => {
  const { t } = useTranslation('qtask');
  if (!state) return null;
  if (!BATON_STATES.includes(state as BatonState)) {
    if (import.meta.env.DEV && !warned.has(state)) { warned.add(state); console.warn('[BatonChip] unknown baton_state', state); }
    return null;
  }
  const label = t(`baton.chip.${state}`);
  const hint = t(`baton.chip.${state}Hint`);
  return (
    <Chip $s={state as BatonState} $compact={!!compact} title={hint} data-testid={`baton-chip-${state}`}
      as={onClick ? 'button' : 'span'} type={onClick ? 'button' : undefined}
      onClick={onClick}>
      {label}
    </Chip>
  );
};

export default BatonChip;

const TONE: Record<BatonState, { bg: string; fg: string; bd: string }> = {
  locked: { bg: '#F1F5F9', fg: '#475569', bd: '#E2E8F0' },
  ready: { bg: '#F0FDF4', fg: '#166534', bd: '#BBF7D0' },
  slip: { bg: '#FEF2F2', fg: '#B91C1C', bd: '#FECACA' },
};

const Chip = styled.span<{ $s: BatonState; $compact: boolean }>`
  display: inline-flex; align-items: center; flex-shrink: 0;
  height: ${(p) => (p.$compact ? 18 : 20)}px; padding: 0 ${(p) => (p.$compact ? 6 : 8)}px;
  border-radius: 10px; border: 1px solid ${(p) => TONE[p.$s].bd};
  background: ${(p) => TONE[p.$s].bg}; color: ${(p) => TONE[p.$s].fg};
  font-size: ${(p) => (p.$compact ? '0.6875rem' : '0.71875rem')}; font-weight: 600; line-height: 1;
  white-space: nowrap; font-family: inherit; cursor: ${(p) => (p.onClick ? 'pointer' : 'default')};
`;
