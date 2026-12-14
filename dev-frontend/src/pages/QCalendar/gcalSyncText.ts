// 일정 저장 뒤 «구글엔 안 올라갔다» 한 줄 — 서버 gcal_sync(고정 코드)를 문장으로(docs/CALENDAR_DEFAULT_DEST_DESIGN.md §3).
//   연결 고장(권한 끊김·동기화 꺼짐·보내기 실패)만 말한다. 구글을 아예 안 쓰는 사람(no_connection)·체크를 끈 일정(sync_off)은 말하지 않는다 —
//   매번 뜨면 소음이다. 나만 보기 + 내 구글 없음은 저장 전에 새 일정 창이 미리 말한다(CalendarDefaultHint).
import type { GcalSyncResult } from '../../services/calendar';
import { inviteResultText } from './EventInviteField';

export { inviteResultText };

export function gcalSyncText(t: (k: string, o?: Record<string, unknown>) => string, res: unknown): string | null {
  const g = (res as { gcal_sync?: GcalSyncResult } | null)?.gcal_sync;
  if (!g) return null;
  if (g.failed_targets && g.failed_targets.length && g.synced_to.length) return t('gcalResult.partial');
  switch (g.not_synced_reason) {
    case 'push_failed': return t('gcalResult.pushFailed');
    case 'scope_missing': return t('gcalResult.scopeMissing');
    case 'sync_disabled': return t('gcalResult.syncDisabled');
    default: return null;
  }
}

// 새 일정 저장 뒤 한 줄 — 고객 초대 결과가 먼저, 없으면 구글 반영 문제.
export function createdResultText(t: (k: string, o?: Record<string, unknown>) => string, res: unknown): string | null {
  return inviteResultText(t, res) || gcalSyncText(t, res);
}
