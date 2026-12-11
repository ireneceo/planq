// 요청자 쪽 안내 — 담당자가 지금 «근무 시간에만 알림» 의 근무 밖이면 한 줄로 알린다 (2026-12-11 · docs/WORK_HOURS_NOTIFY_DESIGN.md §5-2)
//   보통: «알림은 다음 근무가 시작될 때 전달» · 긴급: «긴급이라 바로 알림이 갑니다». 막지 않는다(안내만).
//   서버 GET /api/notifications/work-hours/status 는 불리언만 준다(시간표·사유는 남에게 보이지 않는다).
//   담당자·워크스페이스가 바뀔 때만 다시 묻는다(연타 금지). 담당자가 나면 그리지 않는다.
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';

interface Props { businessId: number | null; assigneeId: number | null; myId: number | null; name: string; urgent: boolean }

const AssigneeOffHoursHint: React.FC<Props> = ({ businessId, assigneeId, myId, name, urgent }) => {
  const { t } = useTranslation('qtask');
  const [off, setOff] = useState(false);
  useEffect(() => {
    setOff(false);
    if (!businessId || !assigneeId || assigneeId === myId) return undefined;
    let alive = true;
    apiFetch(`/api/notifications/work-hours/status?business_id=${businessId}&user_ids=${assigneeId}`)
      .then((r) => r.json())
      .then((j) => { if (alive && j?.success) setOff(!!(j.data || []).find((x: { user_id: number; off_now: boolean }) => x.user_id === assigneeId)?.off_now); })
      .catch(() => { /* 안내일 뿐 — 실패하면 안 그린다 */ });
    return () => { alive = false; };
  }, [businessId, assigneeId, myId]);
  if (!off) return null;
  return (
    <Hint $urgent={urgent} data-testid="assignee-offhours-hint" role="note">
      {urgent ? t('offHours.urgent', { name }) : t('offHours.normal', { name })}
    </Hint>
  );
};
export default AssigneeOffHoursHint;

const Hint = styled.div<{ $urgent: boolean }>`
  margin-top: 6px; font-size: 0.75rem; line-height: 1.5; padding: 6px 10px; border-radius: 8px;
  background: ${(p) => (p.$urgent ? '#FEF2F2' : '#F8FAFC')};
  color: ${(p) => (p.$urgent ? '#B91C1C' : '#475569')};
  border: 1px solid ${(p) => (p.$urgent ? '#FECACA' : '#E2E8F0')};
`;
