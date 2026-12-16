// 업무 «함께 하는 사람» 칸 — 업무 상세(TaskDetailDrawer)의 사람 영역(담당자 → 함께 → 컨펌자 → 참조자).
//   Irene 2026-12-05 «업무담당자가 2명 이상인 경우도 있는데» → «권고대로» · Fable 설계 docs/TASK_COLLABORATORS_DESIGN.md 2.6
//   · 고르기는 참조자와 같은 TaskWatcherSelect(role="collaborator") — 후보·이름 규칙이 같다(베끼지 않는다).
//   · 사람마다 적은 시간을 보여 준다(0 이면 숨김). 본인이 함께 하는 사람이면 «내가 쓴 시간» 을 적는다(자동저장).
//   · 업무 자체의 예측/실제 시간·상태·결과물은 대표 담당 몫 그대로 — 여기서 합산하지 않는다.
//   · 상세 파일이 god-file 래칫(동결 + 15%) 안에 있어 칸 내용은 여기 둔다. 칸 테두리·라벨은 상세가 그린다.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import TaskWatcherSelect from './TaskWatcherSelect';
import AutoSaveField from '../Common/AutoSaveField';
import { apiFetch } from '../../contexts/AuthContext';
import { sameHours } from '../../utils/hours';

export interface CollaboratorRow { id: number; user_id: number; actual_hours: number; user?: { id: number; name: string } }

interface Props {
  taskId: number;
  businessId: number | null;
  myId: number | null;
  rows: CollaboratorRow[];
  /** 관리 권한(담당·요청·작성·owner/admin — 서버 canManageReviewers 와 같은 술어) */
  canManage: boolean;
  /** 이 업무에 이미 담당·컨펌으로 이름 박힌 사람 — 후보에서 뺀다(작성자·요청자는 함께 될 수 있다) */
  excludeIds: Array<number | null | undefined>;
  /** 지금 참조자인 사람 — 고르면 참조에서 옮겨진다(서버 승격) */
  watcherIds: number[];
  /** 저장이 끝나면 부모가 워크플로를 다시 읽는다 */
  onChanged: () => void;
  /** 방금 «+ 항목 추가» 로 꺼낸 칸 — 고르기 메뉴를 바로 연다 */
  autoOpen?: boolean;
}

export default function TaskCollaboratorsField({ taskId, businessId, myId, rows, canManage, excludeIds, watcherIds, onChanged, autoOpen }: Props) {
  const { t } = useTranslation('qtask');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const mine = rows.find((r) => r.user_id === myId);
  const [hoursDraft, setHoursDraft] = useState<string>(mine && mine.actual_hours > 0 ? String(mine.actual_hours) : '');

  const errText = (code?: string) => t(`collab.err.${code}`, { defaultValue: t('collab.err.default', '처리하지 못했어요. 잠시 후 다시 해 주세요.') as string }) as string;
  const send = async (path: string, method: 'POST' | 'DELETE', body?: unknown) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await apiFetch(path, {
        method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
      });
      const j = await r.json().catch(() => null);
      setErr(j?.success ? null : errText(j?.message));
      if (j?.success) {
        onChanged();
        try { window.dispatchEvent(new CustomEvent('inbox:refresh')); } catch { /* noop */ }
      }
    } finally { setBusy(false); }
  };
  const change = (next: number[]) => {
    const added = next.find((id) => !rows.some((r) => r.user_id === id));
    const removed = rows.find((r) => !next.includes(r.user_id));
    if (added != null) void send(`/api/tasks/${taskId}/collaborators`, 'POST', { user_id: added });
    else if (removed) void send(`/api/tasks/${taskId}/collaborators/${removed.user_id}`, 'DELETE');
  };
  const saveHours = async () => {
    const v = hoursDraft.trim() === '' ? 0 : Number(hoursDraft);
    if (!Number.isFinite(v) || v < 0 || v > 999.99) throw new Error('invalid_hours');
    if (sameHours(String(v), String(mine?.actual_hours ?? 0))) return;
    const r = await apiFetch(`/api/tasks/${taskId}/collaborators/me/hours`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actual_hours: v }),
    });
    const j = await r.json().catch(() => null);
    if (!j?.success) throw new Error(j?.message || 'save_failed');   // 던져야 ! 배지가 뜬다(ui-forms)
    onChanged();
  };

  const withHours = rows.filter((r) => Number(r.actual_hours) > 0);
  return (
    <Wrap>
      <TaskWatcherSelect variant="inline" businessId={businessId} myId={myId} disabled={!canManage || busy}
        placeholder={(canManage ? t('collab.placeholder', '선택 — 이 일을 같이 하는 사람') : t('collab.empty', '없음')) as string}
        value={rows.map((r) => r.user_id)} names={Object.fromEntries(rows.map((r) => [r.user_id, r.user?.name || '']))}
        excludeIds={excludeIds} onChange={change} autoOpen={autoOpen} />
      {canManage && watcherIds.length > 0 && (
        <Hint>{t('collab.fromWatcherHint', '참조자를 고르면 참조에서 옮겨져요')}</Hint>
      )}
      {withHours.length > 0 && (
        <HoursList data-testid="task-detail-collab-hours">
          {withHours.map((r) => (
            <span key={r.user_id}>{t('collab.hoursOf', '{{name}} {{h}}시간', { name: r.user?.name || `user ${r.user_id}`, h: Number(r.actual_hours) })}</span>
          ))}
        </HoursList>
      )}
      {mine && (
        <MyHours>
          <label htmlFor={`collab-hours-${taskId}`}>{t('collab.myHours', '내가 쓴 시간')}</label>
          <AutoSaveField key={`collab-hours-${taskId}`} type="input" onSave={saveHours}>
            <HoursInput id={`collab-hours-${taskId}`} data-testid="task-detail-collab-my-hours" type="number" min={0} max={999.99} step={0.5}
              inputMode="decimal" placeholder="0" value={hoursDraft} onChange={(e) => setHoursDraft(e.target.value)} />
          </AutoSaveField>
          {!canManage && (
            <LeaveBtn type="button" data-testid="task-detail-collab-leave" disabled={busy}
              onClick={() => void send(`/api/tasks/${taskId}/collaborators/${myId}`, 'DELETE')}>
              {t('collab.leave', '함께 하기에서 빠지기')}
            </LeaveBtn>
          )}
        </MyHours>
      )}
      {err && <Err role="alert">{err}</Err>}
    </Wrap>
  );
}

const Wrap = styled.div`display:flex;flex-direction:column;gap:4px;min-width:0;`;
const Hint = styled.div`font-size:0.6875rem;color:#64748B;`;
const HoursList = styled.div`display:flex;flex-wrap:wrap;gap:4px 10px;font-size:0.75rem;color:#475569;`;
const MyHours = styled.div`display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:0.75rem;color:#334155;
  label{font-weight:600;white-space:nowrap;}`;
const HoursInput = styled.input`width:72px;height:32px;padding:0 8px;border:1px solid #CBD5E1;border-radius:6px;font-size:0.8125rem;
  &:focus{outline:none;border-color:#14B8A6;box-shadow:0 0 0 2px rgba(20,184,166,0.15);}`;
const LeaveBtn = styled.button`padding:0;border:none;background:none;font-size:0.6875rem;font-weight:600;color:#64748B;cursor:pointer;text-decoration:underline;
  &:hover{color:#0F766E;}&:disabled{cursor:not-allowed;opacity:0.5;}`;
const Err = styled.div`font-size:0.6875rem;color:#B91C1C;`;
