// 찾기·필터 결과가 0건 — «아직 없다»(시작 안내)와 다른 상태다. 만들기 버튼 대신 조건을 푸는 버튼을 준다.
//   자료가 있는데 «시작해 보세요» 가 뜨면 사라진 것으로 읽힌다(2026-12-28 빈 화면 점검).
import React from 'react';
import { useTranslation } from 'react-i18next';
import EmptyState from './EmptyState';

const FilteredEmpty: React.FC<{ onClear: () => void; size?: 'sm' | 'md' }> = ({ onClear, size }) => {
  const { t } = useTranslation('common');
  return (
    <EmptyState
      size={size}
      icon={(
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      )}
      title={t('emptyFiltered.title')}
      description={t('emptyFiltered.desc')}
      secondaryCtaLabel={t('emptyFiltered.clear') as string}
      onSecondaryCta={onClear}
    />
  );
};

export default FilteredEmpty;
