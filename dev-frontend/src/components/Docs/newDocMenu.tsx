// 「새 문서」 — 만드는 방법 목록을 한 곳에 둔다. ＋ 메뉴 두 벌(워크스페이스·프로젝트 탭)과 빈 화면 세 벌이 같이 쓴다.
//   옛: 메뉴는 네 가지인데 빈 화면은 «빈 문서 · 표» 둘뿐이라 설문·템플릿이 빠져 있었다(2026-12-28).
import React from 'react';
import { useTranslation } from 'react-i18next';
import EmptyState, { type EmptyChoice } from '../Common/EmptyState';
import FilteredEmpty from '../Common/FilteredEmpty';
import { NewDropdown, NewItem, NewItemTitle, NewItemDesc } from './PostsPage.styles';

export type NewDocKind = 'blank' | 'table' | 'survey' | 'template';
const KINDS: NewDocKind[] = ['blank', 'table', 'survey', 'template'];

export const NewDocMenu: React.FC<{ onPick: (kind: NewDocKind) => void; onClose: () => void }> = ({ onPick, onClose }) => {
  const { t } = useTranslation('qdocs');
  return (
    <NewDropdown onMouseLeave={onClose}>
      {KINDS.map((k) => (
        <NewItem key={k} type="button" data-testid={`docs-new-${k}`} onClick={() => { onClose(); onPick(k); }}>
          <NewItemTitle>{t(`newDropdown.${k}Label`) as string}</NewItemTitle>
          <NewItemDesc>{t(`newDropdown.${k}Desc`) as string}</NewItemDesc>
        </NewItem>
      ))}
    </NewDropdown>
  );
};

interface EmptyProps {
  /** 고객은 문서를 만들지 않는다(서버 403) — 시작 카드를 보이지 않는다 */
  isClient: boolean;
  onPick: (kind: NewDocKind) => void;
  /** 검색·필터 때문에 0건이면 푸는 함수를 준다 */
  onClearFilter?: () => void;
  /** 옆에 기존 문서 목록이 보이는 자리 */
  besideList?: boolean;
  /** 옆 칸이 이미 시작 카드를 보여 주는 좁은 목록 칸 — 글만 */
  compact?: boolean;
}

export const DocsEmpty: React.FC<EmptyProps> = ({ isClient, onPick, onClearFilter, besideList, compact }) => {
  const { t } = useTranslation('qdocs');
  if (onClearFilter) return <FilteredEmpty onClear={onClearFilter} size={compact ? 'sm' : 'md'} />;
  const choices: EmptyChoice[] | undefined = isClient || compact ? undefined : KINDS.map((k) => ({
    key: k,
    label: t(`newDropdown.${k}Label`) as string,
    desc: t(`newDropdown.${k}Desc`) as string,
    testId: `empty-docs-new-${k}`,
    onPick: () => onPick(k),
  }));
  return (
    <EmptyState
      size={compact ? 'sm' : 'md'}
      icon={(
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" />
        </svg>
      )}
      title={t(isClient ? (besideList ? 'empty.clientPickTitle' : 'empty.clientTitle') : compact ? 'empty.listTitle' : 'empty.title') as string}
      description={isClient ? t(besideList ? 'empty.clientPickLine' : 'empty.clientLine') as string : compact ? undefined : (
        <>{t('empty.line1')}{besideList && <><br />{t('empty.line2')}</>}</>
      )}
      choices={choices}
    />
  );
};
