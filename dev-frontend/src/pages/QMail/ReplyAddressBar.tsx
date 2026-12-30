// 답장창 맨 위 — 주소 칸들을 «한 줄 요약 + 누르면 펼침» 으로 (2026-12-30)
//
// Irene: *"간격이 쓸데없이 넓기도 하고 필요할 때 열면 되는데 다 입력란이 되어 있어서 공간차지 많고 …
//   결론은 뭐냐면 메일 내용을 보면서 답장을 쓸 수가 없어."*
//
// 보내는 사람·답장 범위·받는 사람·참조 추가가 늘 펼쳐져 본문 칸 위를 310px(폰 426px) 먹었다. 대부분의 답장은 하나도 안 고친다.
//   · 접힘(기본) = 누구에게 · 어느 주소에서 가는지 한 줄 + 답장 범위 단추 + 크게 쓰기.
//   · 저절로 펼친다 — 받는 사람이 비었거나, 형식이 틀린 주소가 있을 때(접힌 칸 안의 문제를 숨기지 않는다).
//   · 참조·숨은참조가 있으면 접힌 줄에 수를 적는다 — 숨긴 칸에 주소가 들어 있으면 모르고 보낸다(CcField 와 같은 까닭).
//   · 펼침은 이 답장에서만 — 기억하지 않는다.
import { useMemo, useState, type ReactNode } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import VisuallyHidden from '../../components/Common/VisuallyHidden';
import RecipientInput, { type RecipientSuggestion } from './RecipientInput';
import CcField, { ccList, invalidCc } from './CcField';
import type { ReplyMode } from './replyRecipients';
import { ComposerFrom, FromLbl, ReplyAddrLabel, ReplyToRow, ReplyToGrow, AddrAddRow } from './MailPage.styles';

interface Props {
  to: string; onTo: (v: string) => void;
  cc: string; onCc: (v: string) => void;
  bcc: string; onBcc: (v: string) => void;
  suggestions: RecipientSuggestion[];
  /** 주소 → 이름(이 대화에서 본 이름) — 추천 목록이 아직 안 왔을 때도 이름으로 보이게 */
  names: Record<string, string>;
  disabled: boolean;
  /** 지금 실제로 나갈 주소 — 펼친 칸의 선택값과 같은 글자 */
  fromLabel: string;
  /** 보내는 사람 고르기 + 안내(펼쳤을 때만) */
  fromField: ReactNode;
  mode: ReplyMode; onMode: (m: ReplyMode) => void;
  allAvailable: boolean; allCount: number;
  /** 오른쪽 끝 — 크게 쓰기 */
  tail: ReactNode;
}

export default function ReplyAddressBar(p: Props) {
  const { t } = useTranslation('qmail');
  const [openByUser, setOpenByUser] = useState(false);
  const tos = useMemo(() => ccList(p.to), [p.to]);
  const ccN = ccList(p.cc).length;
  const bccN = ccList(p.bcc).length;
  const forced = !tos.length || !!invalidCc(p.to).length || !!invalidCc(p.cc).length || !!invalidCc(p.bcc).length;
  const open = openByUser || forced;
  const nameOf = (email: string) => {
    const e = email.toLowerCase();
    return p.names[e] || p.suggestions.find((s) => s.email.toLowerCase() === e)?.name || email;
  };
  const fromAddr = /<([^>]+)>/.exec(p.fromLabel)?.[1] || p.fromLabel;
  const toLabel = t('reply.to', { defaultValue: '받는 사람' }) as string;
  const modeLabel = t('reply.modeLabel', { defaultValue: '답장 범위' }) as string;
  const title = [
    `${toLabel}: ${tos.join(', ')}`,
    ccN ? `${t('compose.cc', { defaultValue: '참조' })}: ${ccList(p.cc).join(', ')}` : '',
    bccN ? `${t('compose.bcc', { defaultValue: '숨은참조' })}: ${ccList(p.bcc).join(', ')}` : '',
    `${t('reply.from', { defaultValue: '보내는 사람' })}: ${p.fromLabel}`,
  ].filter(Boolean).join('\n');

  return (
    <Wrap>
      <Bar>
        <Summary type="button" data-testid="reply-addr-toggle" aria-expanded={open} disabled={forced} title={open ? undefined : title}
          onClick={() => setOpenByUser((v) => !v)}>
          {open ? (
            <Strong>{t('reply.addrEdit', { defaultValue: '받는 사람 · 보내는 사람' }) as string}</Strong>
          ) : (
            <>
              <Who data-testid="reply-to">
                <Dim>{toLabel}</Dim>
                <Strong>{nameOf(tos[0])}</Strong>
                {tos.length > 1 && <Keep>{t('detail.addrsRest', { n: tos.length - 1, defaultValue: '외 {{n}}' }) as string}</Keep>}
                <VisuallyHidden>{tos.join(', ')}</VisuallyHidden>
              </Who>
              {ccN > 0 && <Keep data-testid="reply-cc-count">{t('reply.ccCount', { n: ccN, defaultValue: '참조 {{n}}' }) as string}</Keep>}
              {bccN > 0 && <Keep data-testid="reply-bcc-count">{t('reply.bccCount', { n: bccN, defaultValue: '숨은참조 {{n}}' }) as string}</Keep>}
              <Who data-testid="reply-from-summary" $from $yield={p.allAvailable}>
                <Dim>{t('reply.from', { defaultValue: '보내는 사람' }) as string}</Dim>
                <Plain>{fromAddr}</Plain>
              </Who>
            </>
          )}
          <Chev $open={open} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></Chev>
        </Summary>
        {/* 답장 범위 — 고를 일이 잦아 접혀 있어도 보인다(2026-11-13 «모두에게 가게 할지 … 선택»). 폰은 둘째 줄. */}
        {p.allAvailable && (
          <ModeSlot data-pq-editor-hide="">
            <SegmentedToggle role="radiogroup" aria-label={modeLabel}>
              <SegmentedBtn type="button" role="radio" aria-checked={p.mode === 'sender'} $active={p.mode === 'sender'}
                data-testid="reply-mode-sender" disabled={p.disabled} onClick={() => p.onMode('sender')}>
                {t('reply.modeSender', { defaultValue: '보낸 사람에게만' }) as string}
              </SegmentedBtn>
              <SegmentedBtn type="button" role="radio" aria-checked={p.mode === 'all'} $active={p.mode === 'all'}
                data-testid="reply-mode-all" disabled={p.disabled} onClick={() => p.onMode('all')}
                title={t('reply.modeAllHint', { defaultValue: '받은 메일의 받는 사람·참조에 있던 사람도 함께 받아요' }) as string}>
                {t('reply.modeAll', { n: p.allCount, defaultValue: '전체 답장 ({{n}}명)' }) as string}
              </SegmentedBtn>
            </SegmentedToggle>
          </ModeSlot>
        )}
        <Tail>{p.tail}</Tail>
      </Bar>
      {open && (
        /* 칸을 만지는 동안에는 «펼침» 을 붙들어 둔다 — 비어서 저절로 열린 칸에 주소를 넣는 순간 닫히면 손을 놓친다 */
        <Panel data-testid="reply-addr-panel" data-pq-editor-hide="" onFocusCapture={() => setOpenByUser(true)}>
          <ReplyToRow>
            <ReplyAddrLabel>{toLabel}</ReplyAddrLabel>
            <ReplyToGrow>
              <RecipientInput data-testid="reply-to" value={p.to} onChange={p.onTo} placeholder="name@example.com" suggestions={p.suggestions} disabled={p.disabled} />
            </ReplyToGrow>
          </ReplyToRow>
          <AddrAddRow>
            <CcField testId="reply-cc" variant="inline" value={p.cc} onChange={p.onCc} suggestions={p.suggestions} disabled={p.disabled} />
            <CcField testId="reply-bcc" kind="bcc" variant="inline" value={p.bcc} onChange={p.onBcc} suggestions={p.suggestions} disabled={p.disabled} />
          </AddrAddRow>
          <ComposerFrom>
            <FromLbl>{t('reply.from', { defaultValue: '보내는 사람' }) as string}</FromLbl>
            {p.fromField}
          </ComposerFrom>
        </Panel>
      )}
    </Wrap>
  );
}

const Wrap = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const Bar = styled.div`
  container-type: inline-size;
  display: flex; align-items: center; gap: 8px;
  @media (max-width: 640px) { flex-wrap: wrap; row-gap: 6px; }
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
  @media (max-width: 640px) { flex-basis: calc(100% - 60px); min-height: 40px; }
`;
/* 칸이 좁고 답장 범위 단추까지 있으면 보내는 주소가 자리를 비킨다 — 받는 사람 이름이 먼저다. 나가는 주소는 아래 «서명 · 주소» 줄에 늘 있다. */
const Who = styled.span<{ $from?: boolean; $yield?: boolean }>`
  display: flex; align-items: baseline; gap: 6px; min-width: 0;
  flex: 0 ${(p) => (p.$from ? 3 : 1)} auto; overflow: hidden;
  ${(p) => (p.$yield ? '@container (max-width: 700px) { display: none; }' : '')}
`;
const Dim = styled.span`flex-shrink: 0; font-size: 0.75rem; color: #64748B;`;
const Strong = styled.span`font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const Plain = styled.span`min-width: 0; color: #475569; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const Keep = styled.span`flex-shrink: 0; font-size: 0.75rem; font-weight: 600; color: #475569; white-space: nowrap;`;
const Chev = styled.svg<{ $open: boolean }>`
  width: 14px; aspect-ratio: 1; flex-shrink: 0; color: #64748B;
  transform: rotate(${(p) => (p.$open ? 180 : 0)}deg);
`;
const ModeSlot = styled.div`
  flex-shrink: 0;
  @media (max-width: 640px) { order: 3; flex-basis: 100%; }
`;
const Tail = styled.div`flex-shrink: 0; display: flex;`;
const Panel = styled.div`
  display: flex; flex-direction: column; gap: 6px; padding-bottom: 4px;
`;
