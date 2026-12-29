// 녹취 한 줄의 껍데기 — 화자 줄은 글 **위에**, 글은 늘 같은 왼쪽 자리에서 시작한다.
//
// 2026-12-29 Irene «화자를 선택하는 버튼이 있어서 글이 좌측 정렬에서 계속 뒤로 이동하는데 보기 너무 어려워. 좌측 위치는 변함없어야 해»
//   옛 모양은 글 앞(같은 줄)에 이름·[자동]·▾ 가 끼어, 말하는 중 → 확정 → 이름 붙음 때마다 글 시작이 오른쪽으로 밀렸다.
//   ★ 글 왼쪽에 아무것도 두지 않는다 — 이름·단추·배지·시각은 모두 SpeechMeta 안에. 검사 `--suite qnoteleft`.
import styled from 'styled-components';

export const SpeechBlockWrap = styled.div<{ $dimmed?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  opacity: ${(p) => (p.$dimmed ? 0.45 : 1)};
`;

/** 화자 줄 — 이름이 없어도 높이를 지킨다(▾ 단추 높이) */
export const SpeechMeta = styled.div<{ $live?: boolean }>`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  min-height: 22px;
  min-width: 0;
  ${(p) => p.$live && 'font-size: 0.75rem; color: #94a3b8;'}
`;

export const SpeakerInline = styled.span<{ $self: boolean }>`
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 0.75rem;
  font-weight: 700;
  color: ${(p) => (p.$self ? '#0d9488' : '#6366f1')};
`;

export const InlineTime = styled.span`
  font-size: 0.6875rem;
  color: #cbd5e1;
  white-space: nowrap;
  flex-shrink: 0;
`;

export const SpeakerAssignWrap = styled.span`
  position: relative;
  display: inline-flex;
  flex-shrink: 0;
`;

export const SpeakerAssignBtn = styled.button`
  font-size: 0.6875rem;
  color: #94a3b8;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 4px;
  cursor: pointer;
  padding: 2px 6px;
  white-space: nowrap;
  &:hover { color: #0d9488; border-color: #99f6e4; background: #f0fdfa; }
`;

export const AutoMark = styled.span`
  display: inline-flex; align-items: center; padding: 1px 5px; line-height: 14px;
  border-radius: 4px; background: #F0FDFA; color: #0F766E; font-size: 0.625rem; font-weight: 700;
  vertical-align: middle; cursor: help;
`;

// ─── 질문 카드 ─
// 듣는 쪽 카드는 답을 찾아도 회색 그대로(빨강 = 내가 답할 것 · b4a79eb2f 약속) — 답 유무로 배경을 가르지 않는다.
//   2026-12-10 고침: 옛 식 `$heard && !$answered` 는 답을 찾는 순간 흰색이 됐다. 카나리 qnotemyrole ⑥ 이 잰다.
// 좌우 음수 여백 = 테두리 + 안쪽 여백 — 카드 글도 일반 발화와 같은 x 에서 시작한다(녹취 상자 좌우 여백 32 안이라 안 잘린다).
export const QuestionCard = styled.div<{ $heard?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0 -17px 0 -20px;
  background: ${(p) => (p.$heard ? '#f8fafc' : '#ffffff')};
  border: 1px solid ${(p) => (p.$heard ? '#e2e8f0' : '#fecdd3')};
  border-left: 4px solid ${(p) => (p.$heard ? '#94a3b8' : '#f43f5e')};
  border-radius: 10px;
  padding: 12px 16px;
  box-shadow: ${(p) => (p.$heard ? 'none' : '0 1px 3px rgba(244, 63, 94, 0.06)')};
`;

export const QuestionBodyCol = styled.div`
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

export const QuestionTopActions = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  justify-content: flex-end;
  margin-left: auto;
`;

export const ManualBadge = styled.span<{ $tone?: 'accent' | 'muted' }>`
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  font-size: 0.625rem;
  font-weight: 700;
  color: ${(p) => (p.$tone === 'muted' ? '#475569' : '#ffffff')};
  background: ${(p) => (p.$tone === 'muted' ? '#e2e8f0' : '#F43F5E')};
  border-radius: 10px;
  letter-spacing: 0.03em;
  flex-shrink: 0;
`;
