// 새 일정 창 «공개 범위» 아래 한 줄 — ① 이 창의 기본값을 바꾸는 곳 ② 이 조합이면 구글에 안 올라간다는 사실.
//   docs/CALENDAR_DEFAULT_DEST_DESIGN.md §2·Fable 11. NewEventModal 800줄 문턱이라 뺐다.
//   «바꾸는 곳» 은 GcalSyncRows 와 같은 규칙 — 탭 모드는 새 탭(쓰던 일정을 잃지 않게), 미러 모드(폰)는 글로만.
import React, { useSyncExternalStore } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { tabStore } from '../../stores/tabStore';

interface Props {
  isPrivateVis: boolean;
  workspaceCanWrite: boolean;
  personalCalWritable: boolean;
  gcalSyncPersonal: boolean;
}

const CalendarDefaultHint: React.FC<Props> = ({ isPrivateVis, workspaceCanWrite, personalCalWritable, gcalSyncPersonal }) => {
  const { t } = useTranslation('qcalendar');
  const mirror = useSyncExternalStore(tabStore.subscribe, () => tabStore.getSnapshot().mirror);
  // 나만 보기는 내 구글 캘린더로만 간다(#126). 팀 구글은 쓰는데 내 구글이 없으면 이 일정은 구글 어디에도 없다.
  const nowhere = isPrivateVis && ((workspaceCanWrite && !personalCalWritable) || (personalCalWritable && !gcalSyncPersonal));
  return (
    <>
      {nowhere && (
        <Warn data-testid="event-new-gcal-nowhere">
          {t(personalCalWritable ? 'form.privateGcalOff' : 'form.privateNoPersonalGcal')}
        </Warn>
      )}
      <Line data-testid="event-new-default-hint">
        {mirror
          ? t('form.defaultWhere')
          : (
            <Link type="button" onClick={(e) => { e.preventDefault(); tabStore.openInNewTab('/me/work-settings#calendar-default'); }}>
              {t('form.defaultChange')}
            </Link>
          )}
      </Line>
    </>
  );
};

export default CalendarDefaultHint;

const Line = styled.div`
  margin-top: 6px;
  font-size: 0.75rem;
  color: #64748b;
`;
const Link = styled.button`
  padding: 0;
  border: 0;
  background: none;
  color: #0d9488;
  font-size: 0.75rem;
  cursor: pointer;
  &:hover { text-decoration: underline; }
`;
const Warn = styled.div`
  margin-top: 6px;
  font-size: 0.75rem;
  line-height: 1.5;
  color: #b45309;
`;
