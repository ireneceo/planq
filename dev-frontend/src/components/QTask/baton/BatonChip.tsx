// 이어지는 업무 칩 — 목록 제목 옆 «잠김 · 앞 업무 이름 / 시작 가능 / 순서 어긋남 · 까닭» (docs/TASK_BATON_DESIGN.md §6-3 · §12-2)
//   값은 서버 계산(baton_state) 그대로 그린다. 모르는 값은 그리지 않되 개발 로그에 남긴다(.claude/rules/status-values.md).
//   색만으로 뜻을 전하지 않게 글자를 늘 같이 둔다.
import React from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { BATON_STATES, type BatonFields, type BatonState } from '../../../services/taskBaton';

interface Props {
  /** 업무(서버가 붙인 baton_* 칸) */
  task?: BatonFields | null;
  /** 폰 줄처럼 좁은 곳 — 조금 작게 */
  compact?: boolean;
  onClick?: (e: React.MouseEvent) => void;
}

const warned = new Set<string>();

const BatonChip: React.FC<Props> = ({ task, compact, onClick }) => {
  const { t } = useTranslation('qtask');
  const state = task?.baton_state;
  if (!state) return null;
  if (!BATON_STATES.includes(state as BatonState)) {
    if (import.meta.env.DEV && !warned.has(state)) { warned.add(state); console.warn('[BatonChip] unknown baton_state', state); }
    return null;
  }
  const label = t(`baton.chip.${state}`);
  // 글자로 — 잠김은 무엇을 기다리는지(앞 업무 이름), 어긋남은 까닭. 이름은 볼 수 있는 업무일 때만 서버가 준다.
  const blocker = task?.baton_blocker;
  const more = state === 'locked' ? (blocker && !blocker.hidden ? blocker.title : null)
    : state === 'slip' && task?.baton_reason ? t(`baton.reasonShort.${task.baton_reason}`) : null;
  const hint = `${t(`baton.chip.${state}Hint`)}${blocker && !blocker.hidden && blocker.title ? ` — ${blocker.title}` : ''}`;
  return (
    <Chip $s={state as BatonState} $compact={!!compact} title={hint} data-testid={`baton-chip-${state}`}
      as={onClick ? 'button' : 'span'} type={onClick ? 'button' : undefined}
      onClick={onClick}>
      <ChipState>{label}</ChipState>{more && <ChipMore data-testid="baton-chip-more">· {more}</ChipMore>}
    </Chip>
  );
};

export default BatonChip;

const TONE: Record<BatonState, { bg: string; fg: string; bd: string }> = {
  locked: { bg: '#F1F5F9', fg: '#475569', bd: '#E2E8F0' },
  ready: { bg: '#F0FDF4', fg: '#166534', bd: '#BBF7D0' },
  slip: { bg: '#FEF2F2', fg: '#B91C1C', bd: '#FECACA' },
};

/* 좁은 줄에서는 업무 제목이 먼저다 — 칩은 상태 글자만 남을 때까지 줄어든다(전체는 툴팁·상세) */
const MIN_W: Record<BatonState, number> = { locked: 42, ready: 66, slip: 78 };

const Chip = styled.span<{ $s: BatonState; $compact: boolean }>`
  display: inline-flex; align-items: center; gap: 3px; flex: 0 6 auto; min-width: ${(p) => MIN_W[p.$s]}px; box-sizing: border-box;
  max-width: ${(p) => (p.$compact ? '190px' : '240px')};
  @media (max-width: 640px) { max-width: ${(p) => (p.$compact ? '190px' : '150px')}; }
  height: ${(p) => (p.$compact ? 18 : 20)}px; padding: 0 ${(p) => (p.$compact ? 6 : 8)}px;
  border-radius: 10px; border: 1px solid ${(p) => TONE[p.$s].bd};
  background: ${(p) => TONE[p.$s].bg}; color: ${(p) => TONE[p.$s].fg};
  font-size: ${(p) => (p.$compact ? '0.6875rem' : '0.71875rem')}; font-weight: 600; line-height: 1;
  white-space: nowrap; overflow: hidden; font-family: inherit; cursor: ${(p) => (p.onClick ? 'pointer' : 'default')};
`;
const ChipState = styled.span`flex-shrink: 0;`;
const ChipMore = styled.span`min-width: 0; overflow: hidden; text-overflow: ellipsis; font-weight: 500; line-height: 1.3;`;
