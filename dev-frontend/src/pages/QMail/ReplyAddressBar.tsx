// 답장창 맨 위 — 주소 칸들을 «한 줄 요약 + 누르면 펼침» 으로 (2026-12-30)
//
// Irene: *"간격이 쓸데없이 넓기도 하고 필요할 때 열면 되는데 다 입력란이 되어 있어서 공간차지 많고 …
//   결론은 뭐냐면 메일 내용을 보면서 답장을 쓸 수가 없어."*
//
// 보내는 사람·답장 범위·받는 사람·참조 추가가 늘 펼쳐져 본문 칸 위를 310px(폰 426px) 먹었다. 대부분의 답장은 하나도 안 고친다.
//   · 접힘(기본) = 누구에게 · 어느 주소에서 가는지 한 줄 + 답장 범위 단추 + 크게 쓰기.
//   · 저절로 펼친다 — 받는 사람이 비었거나, 형식이 틀린 주소가 있을 때(접힌 칸 안의 문제를 숨기지 않는다).
//   · 참조·숨은참조가 있으면 접힌 줄에 수를 적는다 — 숨긴 칸에 주소가 들어 있으면 모르고 보낸다(CcField 와 같은 까닭).
//   · 펼침은 이 답장에서만 — 기억하지 않는다. 접고 펴는 껍데기는 공용 Common/FoldLine(2026-12-31).
import { useMemo, type ReactNode } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import FoldLine, { FoldDim, FoldKeep, FoldPlain, FoldStrong } from '../../components/Common/FoldLine';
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
  const tos = useMemo(() => ccList(p.to), [p.to]);
  const ccN = ccList(p.cc).length;
  const bccN = ccList(p.bcc).length;
  const forced = !tos.length || !!invalidCc(p.to).length || !!invalidCc(p.cc).length || !!invalidCc(p.bcc).length;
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
    <FoldLine testId="reply-addr" forced={forced} hoverTitle={title}
      openLabel={t('reply.addrEdit', { defaultValue: '받는 사람 · 보내는 사람' }) as string}
      summary={(
        <>
          <Who data-testid="reply-to">
            <FoldDim>{toLabel}</FoldDim>
            <FoldStrong>{nameOf(tos[0] || '')}</FoldStrong>
            {tos.length > 1 && <FoldKeep>{t('detail.addrsRest', { n: tos.length - 1, defaultValue: '외 {{n}}' }) as string}</FoldKeep>}
            <VisuallyHidden>{tos.join(', ')}</VisuallyHidden>
          </Who>
          {ccN > 0 && <FoldKeep data-testid="reply-cc-count">{t('reply.ccCount', { n: ccN, defaultValue: '참조 {{n}}' }) as string}</FoldKeep>}
          {bccN > 0 && <FoldKeep data-testid="reply-bcc-count">{t('reply.bccCount', { n: bccN, defaultValue: '숨은참조 {{n}}' }) as string}</FoldKeep>}
          <Who data-testid="reply-from-summary" $from $yield={p.allAvailable}>
            <FoldDim>{t('reply.from', { defaultValue: '보내는 사람' }) as string}</FoldDim>
            <FoldPlain>{fromAddr}</FoldPlain>
          </Who>
        </>
      )}
      /* 답장 범위 — 고를 일이 잦아 접혀 있어도 보인다(2026-11-13 «모두에게 가게 할지 … 선택»). 폰은 둘째 줄. */
      side={p.allAvailable && (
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
      )}
      tail={p.tail}>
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
    </FoldLine>
  );
}

/* 칸이 좁고 답장 범위 단추까지 있으면 보내는 주소가 자리를 비킨다 — 받는 사람 이름이 먼저다. 나가는 주소는 아래 «서명 · 주소» 줄에 늘 있다. */
const Who = styled.span<{ $from?: boolean; $yield?: boolean }>`
  display: flex; align-items: baseline; gap: 6px; min-width: 0;
  flex: 0 ${(p) => (p.$from ? 3 : 1)} auto; overflow: hidden;
  ${(p) => (p.$yield ? '@container (max-width: 700px) { display: none; }' : '')}
`;
