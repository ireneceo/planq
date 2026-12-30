// 메일 머리의 «받은 주소 · 참조» 한 줄 (2026-12-30, Irene «답장을 쓸 때 이 영역이 너무 쓸데없이 높아 … 3행이 되는 경우가 일반적»)
//   평소에는 늘 한 줄 — 첫 주소와 «외 N» 만. ▾ 를 누르면 전부 펼친다. 참조가 있다는 사실은 접혀도 보인다
//   (2026-11-12 «메일에 참조가 없오» 로 생긴 표시라 숨기지 않는다).
//   칸이 좁으면(메일 머리 폭 480 이하) 참조는 첫 주소 대신 «N명» — 받은 주소가 먼저 읽혀야 한다.
import React, { useState } from 'react';
import styled from 'styled-components';
import type { TFunction } from 'i18next';
import { MSG_HEAD_NARROW, MSG_HEAD_TINY } from './MailPage.styles';

interface Part { key: 'to' | 'cc' | 'bcc'; label: string; list: string[]; testId?: string }
interface Props {
  parts: Part[];
  renderAddrs: (list: string[]) => React.ReactNode;
  t: TFunction;
}

export default function MessageAddrLine({ parts, renderAddrs, t }: Props) {
  const [open, setOpen] = useState(false);
  const shown = parts.filter((p) => p.list.length > 0);
  if (!shown.length) return null;
  const canOpen = shown.length > 1 || shown[0].list.length > 1;
  const toggleLabel = (open
    ? t('detail.addrsLess', { defaultValue: '주소 접기' })
    : t('detail.addrsMore', { defaultValue: '주소 모두 보기' })) as string;
  return (
    <Line $open={open} data-testid="mail-msg-addrs" title={open ? undefined : shown.map((p) => `${p.label}: ${p.list.join(', ')}`).join('\n')}>
      {shown.map((p) => (
        <PartBox key={p.key} $open={open} $fixed={p.key !== 'to'} data-testid={p.testId}>
          <PartLabel>{p.label}:</PartLabel>
          {open ? <All>{renderAddrs(p.list)}</All> : (
            <>
              <First $secondary={p.key !== 'to'}>{renderAddrs(p.list.slice(0, 1))}</First>
              {p.list.length > 1 && (
                <More $secondary={p.key !== 'to'}>{t('detail.addrsRest', { n: p.list.length - 1, defaultValue: '외 {{n}}' }) as string}</More>
              )}
              {p.key !== 'to' && <Count>{t('detail.addrsCount', { n: p.list.length, defaultValue: '{{n}}명' }) as string}</Count>}
            </>
          )}
        </PartBox>
      ))}
      {canOpen && (
        <Toggle type="button" data-testid="mail-msg-addrs-toggle" aria-expanded={open} aria-label={toggleLabel} title={toggleLabel}
          /* 머리 전체가 메일 접기/펼치기라 여기서 끊는다 */
          onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}
          onKeyDown={(e) => e.stopPropagation()}>
          <Chev $open={open} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></Chev>
        </Toggle>
      )}
    </Line>
  );
}

const Line = styled.div<{ $open: boolean }>`
  order: 4; flex: 1 0 100%; min-width: 0;
  display: flex; align-items: ${(p) => (p.$open ? 'flex-start' : 'center')}; gap: 0 10px;
  flex-wrap: ${(p) => (p.$open ? 'wrap' : 'nowrap')};
  font-size: 0.6875rem; line-height: 1.45; color: #94A3B8; font-weight: 500;
  @container (max-width: ${MSG_HEAD_NARROW}px) { flex: 1 1 0; order: 1; }
  @container (max-width: ${MSG_HEAD_TINY}px) { flex: 1 0 100%; }
`;
const PartBox = styled.div<{ $open: boolean; $fixed: boolean }>`
  display: flex; align-items: baseline; gap: 4px; min-width: 0;
  flex: ${(p) => (p.$open ? '1 0 100%' : '0 1 auto')};
  @container (max-width: ${MSG_HEAD_NARROW}px) { ${(p) => (!p.$open && p.$fixed ? 'flex-shrink: 0;' : '')} }
`;
const PartLabel = styled.span`flex-shrink: 0;`;
const All = styled.span`min-width: 0; overflow-wrap: anywhere;`;
/* 주소 메뉴 버튼은 inline-flex 라 바깥의 말줄임이 닿지 않는다 — 버튼 자신이 줄어들며 «…» 를 찍는다 */
const First = styled.span<{ $secondary: boolean }>`
  display: flex; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  & > span { min-width: 0; max-width: 100%; }
  & > span > button { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  @container (max-width: ${MSG_HEAD_NARROW}px) { ${(p) => (p.$secondary ? 'display: none;' : '')} }
`;
const More = styled.span<{ $secondary: boolean }>`
  flex-shrink: 0;
  @container (max-width: ${MSG_HEAD_NARROW}px) { ${(p) => (p.$secondary ? 'display: none;' : '')} }
`;
const Count = styled.span`
  display: none; flex-shrink: 0;
  @container (max-width: ${MSG_HEAD_NARROW}px) { display: inline; }
`;
const Toggle = styled.button`
  flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center;
  padding: 3px 8px; margin: 0 0 0 -6px; border: none; border-radius: 6px; background: none; color: #64748B; cursor: pointer;
  &:hover { background: #F1F5F9; color: #0F172A; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: -1px; }
  @media (max-width: 640px) { padding: 12px 10px; }
`;
const Chev = styled.svg<{ $open: boolean }>`
  width: 12px; aspect-ratio: 1; transform: rotate(${(p) => (p.$open ? 180 : 0)}deg);
`;
