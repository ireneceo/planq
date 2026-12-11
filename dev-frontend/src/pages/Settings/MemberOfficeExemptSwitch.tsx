// 설정 › 근태 관리 › 근무 일정 «사람별» 줄의 «사무실 확인 안 함» 스위치 (docs/ATTENDANCE_OFFICE_NETWORK_DESIGN.md §4)
//   «출퇴근 기록»(MemberTrackingSwitch) 옆 · 사무실 네트워크 확인이 켜졌을 때만 보인다(부모가 정한다).
//   켜면 그 사람 출근에는 장소를 붙이지 않는다(외근직·원격 근무자). 바로 적용 — 자동저장 토글.
//   ★ 자기 것은 대표만 바꾼다(서버 setExempt 와 같은 규칙 · tracking 과 같다).
import { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import AutoSaveField from '../../components/Common/AutoSaveField';
import { Switch, SwitchKnob } from '../../components/Common/switchShell';

interface Props { businessId: number; userId: number; exempt: boolean; onChanged: () => void }

export default function MemberOfficeExemptSwitch({ businessId, userId, exempt, onChanged }: Props) {
  const { t } = useTranslation('attendance');
  const { user } = useAuth();
  const locked = Number(user?.id) === userId && user?.business_role !== 'owner';
  const [on, setOn] = useState(exempt);
  const wantRef = useRef(exempt);
  const serverRef = useRef(exempt);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setOn(exempt); wantRef.current = exempt; serverRef.current = exempt; }, [exempt]);

  const persist = async () => {
    const next = wantRef.current;
    if (next === serverRef.current) return;
    const r = await apiFetch(`/api/attendance/members/${userId}/office-exempt`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ business_id: businessId, exempt: next }),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.success) {
      wantRef.current = serverRef.current; setOn(serverRef.current);
      setError(t(`office.err.${j?.message || 'generic'}`, { defaultValue: t('office.err.generic') }) as string);
      throw new Error(j?.message || 'save_failed');
    }
    serverRef.current = next; setError(null);
    onChanged();
  };

  return (
    <Wrap>
      <Label id={`attn-office-exempt-label-${userId}`}>{t('office.exempt')}</Label>
      <AutoSaveField key={`attn-office-exempt-${businessId}-${userId}`} type="toggle" onSave={persist}>
        <Switch type="button" role="switch" aria-checked={on} aria-labelledby={`attn-office-exempt-label-${userId}`}
          data-testid={`attn-office-exempt-${userId}`} $on={on} disabled={locked}
          title={locked ? (t('tracking.selfLocked') as string) : undefined}
          onClick={() => { const n = !on; wantRef.current = n; setOn(n); }}>
          <SwitchKnob $on={on} />
        </Switch>
      </AutoSaveField>
      {error && <Err role="alert">{error}</Err>}
    </Wrap>
  );
}

const Wrap = styled.div`display: flex; align-items: center; gap: 6px; flex: 0 0 auto; flex-wrap: wrap;`;
const Label = styled.span`font-size: 0.75rem; color: #475569; white-space: nowrap;`;
const Err = styled.span`flex-basis: 100%; font-size: 0.6875rem; color: #BE123C;`;
