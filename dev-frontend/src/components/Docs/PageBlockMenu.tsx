// 도구줄 [페이지 블록 ▾] — 색 구역·2단·3단·카드·버튼·여백 넣기 (2026-11-30, docs/DOC_PAGE_BLOCKS_DESIGN.md)
//   메뉴 껍데기는 공용 OverflowMenu(떠 있는 자리·바깥 클릭·Esc 가 이미 있다). 넣는 규칙은 PageBlocks.insertPageBlock 한 곳.
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { Editor } from '@tiptap/react';
import OverflowMenu, { type OverflowItem } from '../Common/OverflowMenu';
import { insertPageBlock, type PageInsertKind } from './PageBlocks';

const icon = (d: React.ReactNode) => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const ICONS: Record<PageInsertKind, React.ReactNode> = {
  section: icon(<><rect x="3" y="5" width="18" height="14" rx="2" fill="currentColor" fillOpacity="0.15" /><line x1="7" y1="10" x2="17" y2="10" /><line x1="7" y1="14" x2="14" y2="14" /></>),
  columns2: icon(<><rect x="3" y="4" width="8" height="16" rx="1.5" /><rect x="13" y="4" width="8" height="16" rx="1.5" /></>),
  columns3: icon(<><rect x="2" y="4" width="5.5" height="16" rx="1" /><rect x="9.25" y="4" width="5.5" height="16" rx="1" /><rect x="16.5" y="4" width="5.5" height="16" rx="1" /></>),
  card: icon(<><rect x="4" y="4" width="16" height="16" rx="3" /><line x1="8" y1="9" x2="16" y2="9" /><line x1="8" y1="13" x2="13" y2="13" /></>),
  button: icon(<><rect x="3" y="8" width="18" height="8" rx="4" /><line x1="9" y1="12" x2="15" y2="12" /></>),
  spacer: icon(<><line x1="4" y1="5" x2="20" y2="5" /><line x1="4" y1="19" x2="20" y2="19" /><polyline points="9 9 12 6 15 9" /><polyline points="9 15 12 18 15 15" /></>),
};
const KINDS: PageInsertKind[] = ['section', 'columns2', 'columns3', 'card', 'button', 'spacer'];

const PageBlockMenu: React.FC<{ editor: Editor; onButtonInserted?: (pos: number) => void }> = ({ editor, onButtonInserted }) => {
  const { t } = useTranslation('qdocs');
  const items: OverflowItem[] = KINDS.map((k) => ({
    key: k,
    label: t(`editor.page.insert.${k}`) as string,
    icon: ICONS[k],
    testId: `doc-page-insert-${k}`,
    onClick: () => {
      editor.commands.focus();
      const pos = insertPageBlock(editor.state, editor.view.dispatch, k, t('editor.page.button.defaultLabel') as string);
      if (k === 'button' && pos >= 0) onButtonInserted?.(pos);
    },
  }));
  return (
    <OverflowMenu
      items={items}
      label={t('editor.page.insertTitle') as string}
      triggerIcon={ICONS.section}
      triggerVariant="ghost"
      align="start"
      data-testid="doc-page-insert"
    />
  );
};

export default PageBlockMenu;
