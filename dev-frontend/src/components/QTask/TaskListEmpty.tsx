// Q task 목록·칸반의 빈 화면 한 벌 — 버튼은 머리줄과 같은 이름·같은 동작(업무/요청 추가 · Cue 업무 추가).
//   옛: 보조 버튼 «Cue» 가 화면 도움말을 묻는 버튼이라 머리줄 «Cue 업무 추가» 와 헷갈렸고, 칸반에는 없었다(2026-12-28).
import React from 'react';
import { useTranslation } from 'react-i18next';
import EmptyState from '../Common/EmptyState';
import FilteredEmpty from '../Common/FilteredEmpty';

interface Props {
  /** 검색·상태·태그·담당자·Cue 필터가 걸려 0건 */
  filtered: boolean;
  onClearFilter: () => void;
  /** 참조 탭 — 남이 나를 넣어 준 업무만 온다. 여기서 추가해도 이 탭에 안 들어온다 */
  watching: boolean;
  requesting: boolean;
  onAdd: () => void;
  /** 없으면 단추를 안 그린다(고객 — D124) */
  onAddWithCue?: () => void;
}

const TaskListEmpty: React.FC<Props> = ({ filtered, onClearFilter, watching, requesting, onAdd, onAddWithCue }) => {
  const { t } = useTranslation('qtask');
  if (filtered) return <FilteredEmpty onClear={onClearFilter} />;
  const icon = (
    <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </svg>
  );
  if (watching) return <EmptyState icon={icon} title={t('empty.watchingTitle')} description={t('empty.watchingDesc')} />;
  return (
    <EmptyState
      icon={icon}
      title={t('empty.title')}
      description={<>{t('empty.line1')}<br />{t('empty.line2')}</>}
      ctaLabel={t(requesting ? 'add.reqBtn' : 'add.btn') as string}
      ctaIcon={(
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      )}
      onCta={onAdd}
      ctaTestId="qtask-empty-add"
      secondaryCtaLabel={onAddWithCue ? t('ai.btnShort') as string : undefined}
      onSecondaryCta={onAddWithCue}
    />
  );
};

export default TaskListEmpty;
