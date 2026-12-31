// 알림 설정 «알림 받기» 표의 묶음(소제목) — NotificationSettings 가 쓴다(그 파일이 800줄을 넘지 않게 따로 둔다).
// 묶음 — 20줄 한 덩어리를 소제목으로 나눈다(2026-12-17 Irene «권고대로» · Fable 설계 docs/NOTICE_FATIGUE_DESIGN.md §2.1).
//   목록(EVENTS)은 그대로 정본이고 여기서는 «어느 소제목 아래에 그리나» 만 정한다. 묶음에 없는 종류는 «기타» 로 떨어진다 — 조용히 빠지지 않게.
const GROUPS: Array<{ id: string; kinds: string[] }> = [
  { id: 'conversations', kinds: ['message', 'mention', 'comment_mention', 'doc_comment', 'doc_editor'] },
  { id: 'work', kinds: ['task', 'event', 'invite', 'signature', 'invoice', 'tax_invoice', 'sale', 'leave', 'attendance', 'survey', 'payroll', 'share_expiry'] },
  { id: 'mail', kinds: ['mail', 'mail_followup', 'push_fallback'] },
  { id: 'digests', kinds: ['daily_brief', 'digest_report'] },
  { id: 'workspace', kinds: ['workspace_notice'] },
  { id: 'planq', kinds: ['planq_support', 'planq_guide', 'planq_news', 'subscription', 'system'] },
];
export function groupedEvents<K extends string>(shown: K[]): Array<{ id: string; kinds: K[] }> {
  const placed = new Set<K>();
  const out = GROUPS.map(g => {
    const kinds = shown.filter(k => g.kinds.includes(k));
    kinds.forEach(k => placed.add(k));
    return { id: g.id, kinds };
  });
  const rest = shown.filter(k => !placed.has(k));
  if (rest.length) out.push({ id: 'other', kinds: rest });
  return out.filter(g => g.kinds.length > 0);
}
