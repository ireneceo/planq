// 접힌 한 줄 — 기본값이 늘 들어 있고 대부분 안 고치는 칸 묶음을 «한 줄 요약 + 누르면 펼침» 으로 (2026-12-31)
//
// Irene: *"간격이 쓸데없이 넓기도 하고 필요할 때 열면 되는데 다 입력란이 되어 있어서 공간차지 많고"* ·
//   *"지금 지적한 UI는 다른 모든 곳에서도 동일해."*
// 메일 답장창의 주소 줄(ReplyAddressBar, 2026-12-30)에서 값 그대로 빼냈다 — 답장창 · 고객응대 내역 · 공개 범위가 같이 쓴다.
//   · 접힌 줄에는 **저장될 값을 글자로** 적는다. 접었다고 모르고 저장되는 값이 없게.
//   · forced = 비었거나 틀린 값이 안에 있다 → 저절로 펼치고 접지 못한다(접힌 칸 안의 문제를 숨기지 않는다).
//   · 칸을 만지는 동안에는 «펼침» 을 붙들어 둔다 — 비어서 저절로 열린 칸에 값을 넣는 순간 닫히면 손을 놓친다.
//   · 펼침은 그 창을 연 동안만 — 기억하지 않는다.
// 대개 비어 있는 드문 칸은 이것이 아니라 이름 칩(QTask/TaskDetailOptionalFields)이다. 규칙 .claude/rules/ui-forms.md
import { useId, useState, type ReactNode } from 'react';
import styled from 'styled-components';

interface Props {
  /** 접힌 줄에 보일 값 — FoldDim(이름) · FoldStrong(값) · FoldPlain · FoldKeep(줄지 않는 값) */
  summary: ReactNode;
  /** 펼쳤을 때 줄 이름 */
  openLabel: string;
  /** 안에 비었거나 틀린 값이 있다 — 저절로 펼친다 */
  forced?: boolean;
  /** 왼쪽 — 접혀 있어도 늘 보이는 칸 */
  lead?: ReactNode;
  /** 요약 오른쪽 — 자주 고르는 단추. 폰은 둘째 줄 */
  side?: ReactNode;
  /** 오른쪽 끝 */
  tail?: ReactNode;
  hoverTitle?: string;
  /** 단추 = `${testId}-toggle` · 펼친 칸 = `${testId}-panel` */
  testId: string;
  /** 펼친 칸 */
  children: ReactNode;
}

export default function FoldLine({ summary, openLabel, forced = false, lead, side, tail, hoverTitle, testId, children }: Props) {
  const [openByUser, setOpenByUser] = useState(false);
  const panelId = useId();
  const open = openByUser || forced;
  return (
    <Wrap>
      <Bar $wrap={!!side}>
        {lead}
        <Summary type="button" data-testid={`${testId}-toggle`} aria-expanded={open} aria-controls={open ? panelId : undefined}
          disabled={forced} title={open ? undefined : hoverTitle} onClick={() => setOpenByUser((v) => !v)}>
          {open ? <FoldStrong>{openLabel}</FoldStrong> : summary}
          <Chev $open={open} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></Chev>
        </Summary>
        {side && <Side data-pq-editor-hide="">{side}</Side>}
        {tail && <Tail>{tail}</Tail>}
      </Bar>
      {open && (
        <Panel id={panelId} data-testid={`${testId}-panel`} data-pq-editor-hide="" onFocusCapture={() => setOpenByUser(true)}>
          {children}
        </Panel>
      )}
    </Wrap>
  );
}

const Wrap = styled.div`display: flex; flex-direction: column; gap: 6px; min-width: 0;`;
const Bar = styled.div<{ $wrap: boolean }>`
  display: flex; align-items: center; gap: 8px;
  ${(p) => (p.$wrap ? 'container-type: inline-size; @media (max-width: 640px) { flex-wrap: wrap; row-gap: 6px; & > button { flex-basis: calc(100% - 60px); } }' : '')}
`;
const Summary = styled.button`
  flex: 1 1 0; min-width: 0;
  display: flex; align-items: center; gap: 10px;
  min-height: 32px; padding: 0 6px; margin-left: -6px;
  border: none; border-radius: 6px; background: none; cursor: pointer; text-align: left;
  font-family: inherit; font-size: 0.8125rem; color: #0F172A;
  &:hover:not(:disabled) { background: #F1F5F9; }
  &:disabled { cursor: default; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: -1px; }
  @media (max-width: 640px) { min-height: 40px; }
`;
const Chev = styled.svg<{ $open: boolean }>`
  width: 14px; aspect-ratio: 1; flex-shrink: 0; color: #64748B;
  transform: rotate(${(p) => (p.$open ? 180 : 0)}deg);
`;
const Side = styled.div`
  flex-shrink: 0;
  @media (max-width: 640px) { order: 3; flex-basis: 100%; }
`;
const Tail = styled.div`flex-shrink: 0; display: flex;`;
const Panel = styled.div`
  display: flex; flex-direction: column; gap: 6px; padding-bottom: 4px;
`;

export const FoldDim = styled.span`flex-shrink: 0; font-size: 0.75rem; color: #64748B;`;
export const FoldStrong = styled.span`font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
export const FoldPlain = styled.span`min-width: 0; color: #475569; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
export const FoldKeep = styled.span`flex-shrink: 0; font-size: 0.75rem; font-weight: 600; color: #475569; white-space: nowrap;`;
