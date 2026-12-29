// 업무 마감 알림 고르기 (2026-12-15 · Irene «중요한 건 일정처럼 알림설정» · Fable 설계 docs/TASK_REMINDER_DESIGN.md §10)
//   마감일 09:00(워크스페이스 시간대) 기준 — 라벨·값은 일정 알림과 한 벌(pages/QCalendar/reminderOptions).
//   마감일이 없으면 비활성 + 이유(칸 안 문구 — 아래 줄로 한 번 더 쓰지 않는다) · 발송 시각이 이미 지난 선택지는 비활성 · 권한 없으면 읽기 전용 · 고객에게는 그리지 않는다(부모가 거른다).
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import styled from 'styled-components';
import PlanQSelect from '../Common/PlanQSelect';
import { REMINDER_NONE, TASK_REMINDER_PRESETS, reminderLabel, taskReminderAt } from '../../pages/QCalendar/reminderOptions';
import { useTimezones } from '../../hooks/useTimezones';

interface Props {
  dueDate: string | null | undefined;
  value: number | null | undefined;
  canEdit: boolean;
  onChange: (v: number | null) => void;
  /** 방금 아래 항목 칩으로 꺼낸 칸 — 고르기 메뉴를 바로 연다 */
  autoOpen?: boolean;
  /** 업무 추가 폼 — 옆 칸들과 같은 테두리 상자 */
  boxed?: boolean;
}

const TaskReminderField: React.FC<Props> = ({ dueDate, value, canEdit, onChange, autoOpen, boxed }) => {
  const { t } = useTranslation('qtask');
  const { t: tCal } = useTranslation('qcalendar');
  const { workspaceTz } = useTimezones();
  const hasDue = !!dueDate;
  const cur = value == null ? REMINDER_NONE : Number(value);
  const now = Date.now();
  const values = [...TASK_REMINDER_PRESETS];
  if (cur !== REMINDER_NONE && !values.includes(cur)) values.unshift(cur);
  const options = [
    ...values.map((v) => {
      const at = taskReminderAt(dueDate, v, workspaceTz);
      return { value: String(v), label: reminderLabel(v, true, tCal as unknown as TFunction), isDisabled: v !== cur && (at == null || at <= now) };
    }),
    { value: String(REMINDER_NONE), label: reminderLabel(REMINDER_NONE, true, tCal as unknown as TFunction) },
  ];
  const selected = options.find((o) => o.value === String(cur)) || null;
  const curAt = cur !== REMINDER_NONE ? taskReminderAt(dueDate, cur, workspaceTz) : null;
  return (
    <Wrap data-testid="task-detail-reminder">
      <PlanQSelect size="sm" variant={boxed ? 'box' : 'inline'} isSearchable={false}
        isDisabled={!canEdit || !hasDue} {...(autoOpen && canEdit && hasDue ? { openMenuOnFocus: true } : {})}
        aria-label={t('reminder.label', '마감 알림') as string}
        value={hasDue ? selected : null}
        placeholder={hasDue ? reminderLabel(REMINDER_NONE, true, tCal as unknown as TFunction) : t('reminder.needDue', '마감일을 먼저 정하세요') as string}
        options={options}
        isOptionDisabled={(o) => !!(o as { isDisabled?: boolean }).isDisabled}
        onChange={(o) => {
          const v = Number((o as { value?: string } | null)?.value ?? REMINDER_NONE);
          onChange(v === REMINDER_NONE ? null : v);
        }} />
      {hasDue && curAt != null && curAt <= now && (
        <Hint data-testid="task-detail-reminder-passed">{t('reminder.passed', '알림 시각이 지났어요')}</Hint>
      )}
    </Wrap>
  );
};

const Wrap = styled.div`display:flex;flex-direction:column;gap:2px;min-width:0;`;
const Hint = styled.span`font-size:0.6875rem;color:#94A3B8;line-height:1.35;`;

export default TaskReminderField;
