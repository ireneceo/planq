// 채팅 본문의 @멘션 — 강조 + 누르면 그 사람 프로필 카드 (ChatPanel 에서 나눔, 2026-12-09)
//   Irene «채팅에서 사람을 @로 부르면 색상을 살짝 넣어줘 … 클릭하면 프로필카드 여기도 나와야 하는 거 아니야? 왓츠앱은 나오는데»
//   옛 정규식은 이름 글자를 [A-Za-z0-9_가-힣.-] 로만 받아 «Irene Kim» 처럼 띄어쓰기·다른 글자가 든 이름은
//   강조가 통째로 빠졌다(본문과 같은 검정). 이제 아는 이름 목록 자체로 맞춘다 —
//   긴 이름 먼저(«김오너» 보다 «김오너 대표» 를 먼저 집게). 이름 바로 뒤가 영문·숫자면 다른 단어로 보고(@Irene ≠ @Irenelee),
//   한글은 붙어도 된다 — «@김오너님»·«@박개발에게» 처럼 조사·호칭이 붙는다.
import React from 'react';
import styled from 'styled-components';
import { isEnterAction } from '../../utils/imeKey';

export interface MentionPerson { user_id: number; name: string }
export interface MentionMatcher { byName: Map<string, number>; re: RegExp | null }

/** 이름 → 사람 번호 + 이름들로 만든 정규식. 같은 이름이면 뒤(이 대화 참여자)가 이긴다 */
export function buildMentionMatcher(...groups: MentionPerson[][]): MentionMatcher {
  const byName = new Map<string, number>();
  for (const g of groups) for (const x of g) if (x.name && x.user_id) byName.set(x.name, x.user_id);
  const names = [...byName.keys()].filter((n) => n.trim().length > 0).sort((a, b) => b.length - a.length);
  if (names.length === 0) return { byName, re: null };
  const esc = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return { byName, re: new RegExp(`@(${esc.join('|')})(?![A-Za-z0-9_])`, 'g') };
}

/** 평문 한 조각에서 @이름 을 강조로 바꾼다. onOpen 은 아바타와 같은 사람 카드를 연다.
 *  onOpen 이 null 이면(보는 사람이 고객) 색만 — 카드가 읽는 사람 정보가 직원 전용이라 «볼 권한이 없어요» 만 뜬다(PersonName 과 같은 규칙) */
export function renderMentions(
  seg: string, keyBase: string, m: MentionMatcher, title: string,
  onOpen: ((userId: number, el: HTMLElement) => void) | null,
): React.ReactNode[] {
  if (!seg || !seg.includes('@') || !m.re) return [seg];
  const re = new RegExp(m.re.source, 'g');
  const out: React.ReactNode[] = [];
  let last = 0; let mm: RegExpExecArray | null;
  while ((mm = re.exec(seg)) !== null) {
    const uid = m.byName.get(mm[1]);
    if (!uid) continue;
    if (mm.index > last) out.push(seg.slice(last, mm.index));
    if (!onOpen) { out.push(<Mention key={`${keyBase}-${mm.index}`} data-testid="chat-mention" $plain>@{mm[1]}</Mention>); last = mm.index + mm[0].length; continue; }
    out.push(
      <Mention key={`${keyBase}-${mm.index}`} role="button" tabIndex={0} data-testid="chat-mention" title={title}
        onClick={(e) => { e.stopPropagation(); onOpen(uid, e.currentTarget); }}
        onKeyDown={(e) => { if (isEnterAction(e) || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onOpen(uid, e.currentTarget); } }}>
        @{mm[1]}
      </Mention>,
    );
    last = mm.index + mm[0].length;
  }
  if (last < seg.length) out.push(seg.slice(last));
  return out.length > 0 ? out : [seg];
}

/** 본문보다 한 톤 진한 청록 + 옅은 바탕 — 말풍선(내 것 #E0F7F4 · 남의 것 #F1F5F9) 어느 쪽에서도 보이게 */
const Mention = styled.span<{ $plain?: boolean }>`
  color: #0F766E;
  font-weight: 600;
  background: rgba(20, 184, 166, 0.12);
  border-radius: 4px;
  padding: 0 3px;
  cursor: ${(p) => (p.$plain ? 'text' : 'pointer')};
  ${(p) => !p.$plain && '&:hover { background: rgba(20, 184, 166, 0.22); text-decoration: underline; }'}
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 1px; }
`;
