// 사용 통계 4차 — 감사 기록(audit_logs) 행동 → 메뉴 사전 (한 곳 · docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «4차» · Fable 차단 4·5)
//
// ★ «손댄 것» = 그 날 사람이 손댄 «대상 수»((target_type, target_id) 중복 제거) — 감사 «행 수» 가 아니다(문서 1개 저장 = 10행).
// ★ 사전 밖 접두어는 'other' 로 센다 — 조용히 버리지 않는다. 새 접두어는 «그 행동을 하는 화면이 어느 메뉴인가» 로 넣는다.
// ★ 대화(message·conversation·chat)는 여기 없다 — 대화의 정본은 messages 표(«만든 것»). 대화·Q Note·출퇴근의 «손댄 것» 은 «—».
// ★ 열람·알림 부수·자동 처리·로그인은 «사용» 이 아니다 — isExcludedAction 한 곳.
const PREFIX_MENU = {
  task: 'task', task_comment: 'task', task_candidate: 'task', task_attachment: 'task', task_link: 'task', task_template: 'task', task_tag: 'task',
  mail: 'mail', email_account: 'mail', mail_domain_rule: 'mail', mail_criteria: 'mail',
  event: 'calendar', calendar: 'calendar', calendar_category: 'calendar', booking: 'calendar',
  post: 'docs', document: 'docs', signature: 'docs', survey: 'docs', record: 'docs', // record = q_record(표·설문) — 문서 쪽(Fable 차단 5)
  kb: 'info', cue_knowledge: 'info',
  file: 'files', file_folder: 'files',
  invoice: 'bill', payment: 'bill', client_subscription: 'bill',
  client: 'sale', customer_entry: 'sale', sale: 'sale',
  project: 'project', project_note: 'project', project_issue: 'project', project_ref: 'project',
  attendance: 'attendance', leave: 'attendance', leave_type: 'attendance', holiday: 'attendance', payroll: 'attendance',
  business: 'settings', business_member: 'settings', member_permission: 'settings', member_role: 'settings',
  workspace: 'settings', agent_grant: 'settings', guest_link: 'settings',
};

// 사전에서 일부러 뺀 접두어 — 'other' 에도 넣지 않는다(이유가 있는 것만)
//   auth = 로그인 · retention = 보관 정리(시스템) · message/conversation/chat = 대화는 messages 표가 정본
//   agent·cue = AI 몫은 아래 규칙으로 따로 센다
//   create = 접두어 없는 옛 대화 만들기 기록(target_type conversation) — 대화와 같은 이유로 뺀다(Fable 완료 검증 N3)
const SKIP_PREFIXES = new Set(['auth', 'retention', 'message', 'conversation', 'chat', 'agent', 'cue', 'create']);

// 외부 AI(agent.*) 쓰기 행동의 대상 종류 → 메뉴 (target_type='business' 는 빼고 · 'message' 는 대화라 뺀다)
const AGENT_TARGET_MENU = {
  task: 'task', task_comment: 'task',
  calendar_event: 'calendar',
  file: 'files', folder: 'files', file_folder: 'files',
  project: 'project', project_note: 'project',
  post: 'docs', document: 'docs',
  email_draft: 'mail', email_message: 'mail', email_thread: 'mail',
  client: 'sale', client_interaction: 'sale',
  KbDocument: 'info', kb_document: 'info',
};

// 열람·내보내기·알림 부수·자동 처리 — «사용» 으로 세지 않는다(닫힌 목록)
const EXCLUDED_SUFFIX = /(_reveal|_view|_export|_read|_reads|_notified|purge)$/;
const EXCLUDED_EXACT = new Set(['reminder', 'ingest', 'chat_extract', 'midnight_split']);

function prefixOf(action) {
  const s = String(action || '');
  const i = s.indexOf('.');
  return i < 0 ? s : s.slice(0, i);
}
function suffixOf(action) {
  const s = String(action || '');
  const i = s.indexOf('.');
  return i < 0 ? '' : s.slice(i + 1);
}

/** 사용으로 세지 않는 행동인가 */
function isExcludedAction(action) {
  const p = prefixOf(action);
  if (p === 'auth' || p === 'retention') return true;
  const s = suffixOf(action);
  if (!s) return false;
  if (EXCLUDED_EXACT.has(s) || EXCLUDED_SUFFIX.test(s)) return true;
  // 자동 처리(auto_ack_sent·auto_create·auto_join …) — 사람이 자동을 «되돌린» 것(undo_auto_*)은 사람 행동이라 남긴다
  if ((/(^|_)auto_/.test(s) || /_auto$/.test(s)) && !s.startsWith('undo_')) return true; // …_auto(invoice_defaults_auto)도 자동
  return false;
}

/** 외부 AI 쓰기 행동인가(읽기 get_·search_·list_ 는 사용이 아니다) */
function isAgentWrite(action) {
  if (prefixOf(action) !== 'agent') return false;
  return !/^(get_|search_|list_)/.test(suffixOf(action));
}

/** 사람 행동의 메뉴 — 사전 밖이면 'other', 일부러 뺀 접두어면 null */
function menuOfAction(action) {
  const p = prefixOf(action);
  if (SKIP_PREFIXES.has(p)) return null;
  return PREFIX_MENU[p] || 'other';
}

/** 외부 AI 쓰기의 메뉴 — 대상 종류로. business·message·모르는 종류는 null(세지 않음) */
function menuOfAgentTarget(targetType) {
  const t = String(targetType || '');
  return AGENT_TARGET_MENU[t] || AGENT_TARGET_MENU[t.toLowerCase()] || null;
}

/** 대상 키 — 감사 기록은 같은 대상을 'post' 와 'Post' 처럼 대소문자를 달리 적는다(signature.request 가 'Post').
 *  대소문자를 합쳐 한 대상으로 센다(Fable 완료 검증 B1). target_id 가 없는 일괄 처리 행은 «그 행동» 하나로 센다(N4 — 행마다 1 이 아니라). */
function targetKey(targetType, targetId, action) {
  const tt = String(targetType || '').toLowerCase();
  return targetId === null || targetId === undefined ? `${tt}:act:${String(action || '').toLowerCase()}` : `${tt}:${targetId}`;
}

module.exports = { targetKey, PREFIX_MENU, SKIP_PREFIXES, AGENT_TARGET_MENU, prefixOf, isExcludedAction, isAgentWrite, menuOfAction, menuOfAgentTarget };
