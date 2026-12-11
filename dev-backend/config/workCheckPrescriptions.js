// config/workCheckPrescriptions.js — 무료 «내 업무 점검» 처방·자동화 후보 표 (2026-12-11)
// 정본 문서 docs/diagnosis/PRESCRIPTIONS.md — 처방은 이 표에서 고른다(AI 없음 · 없는 기능 추천 0).
// 문구는 화면 i18n `workcheck:rx.<key>.*` · `workcheck:auto.<key>.*`. 주소는 기존 화면만.
// when(m) 의 m = 점검 숫자(services/workCheck — 실시간 칸 reply_needed·older_unanswered 포함).

const PRESCRIPTIONS = [
  { key: 'reply_needed', priority: 1, path: '/mail?folder=reply_needed',
    when: (m) => (m.reply_needed || 0) >= 1 },
  { key: 'older_unanswered', priority: 2, path: '/work-check#older',
    when: (m) => (m.older_unanswered || 0) >= 1 },
  { key: 'slow_reply', priority: 3, path: '/business/settings/mail-accounts',
    when: (m) => m.within_24h_pct !== null && m.within_24h_pct !== undefined && m.within_24h_pct < 70 },
  { key: 'overdue_tasks', priority: 4, path: '/tasks',
    when: (m) => (m.my_overdue_tasks || 0) >= 1 },
  { key: 'meetings_heavy', priority: 5, path: '/notes',
    when: (m) => (m.meeting_hours_week || 0) >= 15 },
  { key: 'no_calendar', priority: 6, path: '/profile/integrations',
    when: (m) => !m.meetings },
];

const AUTOMATIONS = [
  { key: 'auto_assign_mail', when: (m) => (m.waits || 0) >= 5 },
  { key: 'remind_unanswered', when: (m) => (m.reply_needed_over_3d || 0) >= 1 || (m.older_unanswered || 0) >= 1 },
  { key: 'meeting_to_tasks', when: (m) => (m.meetings || 0) >= 4 },
  { key: 'overdue_digest', when: (m) => (m.my_overdue_tasks || 0) >= 1 },
  { key: 'invoice_reminder', when: () => true },
  { key: 'client_followup', when: () => true },
];

// 관심 표시로 받을 수 있는 키(허용 목록) — 자동화 후보 + 아웃룩 연결 알림
const INTEREST_KEYS = new Set([...AUTOMATIONS.map((a) => a.key), 'outlook_waitlist', 'paid_diagnosis']);

function pickPrescriptions(m, n = 3) {
  return PRESCRIPTIONS.filter((p) => { try { return p.when(m); } catch { return false; } })
    .sort((a, b) => a.priority - b.priority).slice(0, n).map((p) => ({ key: p.key, path: p.path }));
}
function pickAutomations(m, n = 3) {
  return AUTOMATIONS.filter((a) => { try { return a.when(m); } catch { return false; } }).slice(0, n).map((a) => ({ key: a.key }));
}

module.exports = { PRESCRIPTIONS, AUTOMATIONS, INTEREST_KEYS, pickPrescriptions, pickAutomations };
