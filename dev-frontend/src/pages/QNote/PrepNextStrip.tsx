// 폰·태블릿 녹음 중 «다음 물어볼 것» 한 줄 (2026-12-14 · docs/QNOTE_MEETING_PREP_DESIGN.md §3.3)
//   패널을 열지 않고 체크 → 다음 항목으로. 줄(▸)을 누르면 패널이 열린다. 폰 밴드에 버튼을 더하지 않는다(11-27).
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import type { PrepNotesApi } from './usePrepNotes';

interface Props {
  api: PrepNotesApi;
  materialsCount: number;
  onOpen: () => void;
}

const PrepNextStrip: React.FC<Props> = ({ api, materialsCount, onOpen }) => {
  const { t } = useTranslation('qnote');
  const { items, asks_total: total, asks_checked: done } = api.list;
  if (!api.loaded || (items.length === 0 && materialsCount === 0)) return null;
  const next = items.find((i) => i.kind === 'ask' && !i.checked);
  const notes = items.filter((i) => i.kind === 'note').length;
  return (
    <Strip data-testid="qnote-prep-next">
      {next ? (
        <>
          <Check type="checkbox" checked={false} data-testid="qnote-prep-next-check"
            aria-label={t('prep.item.checkAria', { text: next.text }) as string}
            onChange={() => { void api.update(next.id, { checked: true }); }} />
          <Label>{t('prep.next.label')}</Label>
          <Text>{next.text}</Text>
        </>
      ) : (
        <Text>{total > 0 ? t('prep.next.allDone', { count: total }) : t('prep.next.summary', { notes, materials: materialsCount })}</Text>
      )}
      <OpenBtn type="button" onClick={onOpen} data-testid="qnote-prep-next-open" aria-label={t('prep.open') as string}>
        {total > 0 ? `${done}/${total}` : ''} ▸
      </OpenBtn>
    </Strip>
  );
};

export default PrepNextStrip;

const Strip = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 16px 8px;
  padding: 8px 10px;
  background: #fff1f2;
  border: 1px solid #fecdd3;
  border-radius: 10px;
  flex-shrink: 0;
  /* 글 쓰는 동안(폰 키보드)엔 접어 입력 칸 자리를 지킨다 */
  @media (max-width: 768px) { body[data-keyboard-up='1'] & { display: none; } }
`;
// 체크 칸 — 기본 체크박스를 키워 쓴다(높이 숫자를 따로 박지 않는다)
const Check = styled.input.attrs({ type: 'checkbox' })`
  flex-shrink: 0;
  margin: 4px;
  padding: 0;
  transform: scale(1.3);
  accent-color: #F43F5E;
  cursor: pointer;
`;
const Label = styled.span`
  font-size: 0.6875rem;
  font-weight: 600;
  color: #be123c;
  white-space: nowrap;
`;
const Text = styled.span`
  flex: 1;
  min-width: 0;
  font-size: 0.8125rem;
  color: #0f172a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;
const OpenBtn = styled.button`
  min-width: 44px;
  height: 32px;
  padding: 0 8px;
  border: none;
  background: transparent;
  color: #be123c;
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
`;
