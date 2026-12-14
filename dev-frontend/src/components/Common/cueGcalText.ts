// Cue 결과 줄 «구글 캘린더» 한 줄 — 서버 google_calendar(고정 코드)를 문장으로(docs/CALENDAR_DEFAULT_DEST_DESIGN.md · Fable 완료 검증 1).
//   Cue 로 만든 일정은 사람이 새 일정 창을 안 보므로 화면과 달리 «올라간 곳» 도 말한다(Irene «넣은 일정이 구글에 제대로 가는지»).
type G = { synced_to: string[]; failed_targets: string[]; not_synced_reason: string | null };
type T = (k: string, o?: Record<string, unknown>) => string;

export function cueGcalText(t: T, g: G): string {
  const where = (xs: string[]) => xs.map((x) => t(x === 'workspace' ? 'qhelper.gcal.team' : x === 'personal' ? 'qhelper.gcal.mine' : 'qhelper.gcal.unknown')).join(', ');
  if (g.synced_to.length && g.failed_targets.length) return t('qhelper.gcal.partial', { ok: where(g.synced_to), failed: where(g.failed_targets) });
  if (g.synced_to.length) return t('qhelper.gcal.synced', { where: where(g.synced_to) });
  switch (g.not_synced_reason) {
    case 'push_failed': return t('qhelper.gcal.pushFailed');
    case 'sync_off': return t('qhelper.gcal.syncOff');
    case 'private_no_personal_connection': return t('qhelper.gcal.privateNoMine');
    case 'scope_missing': return t('qhelper.gcal.scopeMissing');
    case 'sync_disabled': return t('qhelper.gcal.syncDisabled');
    default: return t('qhelper.gcal.noConnection');
  }
}
