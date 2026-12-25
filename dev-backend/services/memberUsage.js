// 멤버별·기능별 AI 사용량(월 합계) — 기록과 읽기 **한 곳**. 설계: Fable docs/AI_USAGE_CONTROL_DESIGN.md B (D90 ⑤)
//
//  - 한도는 여기서 정하지 않는다. 한도 원장은 cue_usage·qnote_usage 이고, 이 표는 같은 횟수를 «누가» 로 나눠 셀 뿐이다.
//  - 사람이 시키지 않은 일(자동 답변·Cue 가 맡은 업무·정기 처리)은 user_id 0 «자동 처리» 에 둔다. 시킨 사람에게 붙이지 않는다.
//  - 월 합계만 낸다. 날짜·시각·제목·금액·토큰은 응답에 넣지 않는다(감시 화면이 아니다).
const { sequelize } = require('../config/database');

// 화면 묶음 — 표에 없는 종류는 «그 밖» 으로 보인다(조용히 빠지지 않는다)
const GROUPS = {
  ask: ['help', 'qnote_answer'],
  docs: ['docs_generate', 'docs_edit', 'post_draft', 'canvas_draft', 'ai_template_refine', 'brief'],
  tasks: ['ai_task_create', 'project_plan', 'ai_routine_plan', 'task_extraction', 'task_execute', 'ai_estimate', 'task_estimate', 'tool_call', 'voice_capture'],
  comm: ['answer', 'email_reply', 'email_compose', 'chat_compose', 'cue_learn'],
  digest: ['thread_summary', 'summary', 'task_summarize', 'translation', 'report_summary'],
};
const GROUP_KEYS = [...Object.keys(GROUPS), 'other'];
const groupOf = (type) => Object.keys(GROUPS).find((g) => GROUPS[g].includes(type)) || 'other';
// 누가 보고 있었든 Cue 가 스스로 한 일
const AUTOMATIC = new Set(['answer', 'task_execute']);

const ymOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** cue_orchestrator.recordUsage 가 cue_usage 에 더한 바로 그 횟수로 부른다. 실패해도 본 일·한도는 그대로. */
async function record(businessId, actionType, count, userId = null) {
  if (!(count > 0)) return;
  const uid = AUTOMATIC.has(actionType) || userId === 0 ? 0 : (Number(userId) || require('./aiUsageContext').currentOwner().userId || 0);
  try {
    await sequelize.query(
      `INSERT INTO cue_usage_member (business_id, year_month_key, user_id, action_type, action_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, NOW(), NOW()) ON DUPLICATE KEY UPDATE action_count = action_count + VALUES(action_count), updated_at = NOW()`,
      { replacements: [businessId, ymOf(new Date()), uid, actionType, count] });
  } catch (e) { console.warn('[memberUsage] record', businessId, e.message); }
}

const emptyCue = () => ({ total: 0, groups: Object.fromEntries(GROUP_KEYS.map((k) => [k, 0])) });

/**
 * 한 달 멤버별 합계. onlyUserId 를 주면 그 사람 한 줄만(멤버 본인 화면) — 남의 줄·자동 처리·전체 합은 응답에 없다.
 *   last = true 면 지난달.
 */
async function summary(businessId, { onlyUserId = null, viewerId = null, last = false, now = new Date() } = {}) {
  const from = new Date(now.getFullYear(), now.getMonth() - (last ? 1 : 0), 1);
  const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);
  const ym = ymOf(from);
  const q = async (sql, rep) => (await sequelize.query(sql, { replacements: rep }))[0];
  const caps = await require('./memberLimit').capsFor(businessId, onlyUserId);
  const [members, cue, rec, [total], [first]] = await Promise.all([
    q(`SELECT m.user_id, m.role, m.removed_at, m.name AS display_name, m.name_localized AS display_name_localized, u.name, u.name_localized
         FROM business_members m JOIN users u ON u.id = m.user_id WHERE m.business_id = ? ORDER BY m.id`, [businessId]),
    q('SELECT user_id, action_type, action_count n FROM cue_usage_member WHERE business_id = ? AND year_month_key = ? AND action_count > 0', [businessId, ym]),
    q(`SELECT COALESCE(user_id, 0) user_id, SUM(seconds) s, COUNT(DISTINCT COALESCE(session_id, stream_id)) n FROM qnote_usage_events
        WHERE business_id = ? AND created_at >= ? AND created_at < ? GROUP BY COALESCE(user_id, 0)`, [businessId, from, to]),
    q('SELECT COALESCE(SUM(action_count), 0) n FROM cue_usage WHERE business_id = ? AND `year_month` = ?', [businessId, ym]),
    q('SELECT MIN(created_at) d FROM cue_usage_member WHERE business_id = ?', [businessId]),
  ]);
  const json = (v) => { if (typeof v !== 'string') return v || null; try { return JSON.parse(v); } catch { return null; } };
  const line = () => ({ cue: emptyCue(), qnote: { seconds: 0, meetings: 0 } });
  const auto = line();
  const rows = new Map(members.map((m) => [Number(m.user_id), {
    user_id: Number(m.user_id), name: m.name, name_localized: json(m.name_localized),
    display_name: m.display_name, display_name_localized: json(m.display_name_localized), left: !!m.removed_at, ...line(),
    limitable: !m.removed_at && !['owner', 'ai'].includes(m.role) && Number(m.user_id) !== Number(viewerId),   // 대표·Cue 에는 못 걸고, 자기 한도는 못 바꾼다(setCap 과 같은 규칙)
    caps: (m.role !== 'owner' && caps.get(Number(m.user_id))) || { cue: null, qnote: null },
  }]));
  const rowOf = (uid) => rows.get(Number(uid)) || auto;   // 멤버가 아닌 사람(고객 화면이 부른 번역 등)은 «자동 처리» 에
  let counted = 0;
  for (const c of cue) { const n = Number(c.n); const r = rowOf(c.user_id); r.cue.total += n; r.cue.groups[groupOf(c.action_type)] += n; counted += n; }
  for (const r of rec) { const t = rowOf(r.user_id); t.qnote.seconds += Number(r.s); t.qnote.meetings += Number(r.n); }
  const base = { month: ym, last, groups: GROUP_KEYS };
  if (onlyUserId) return { ...base, scope: 'self', members: [...rows.values()].filter((r) => r.user_id === Number(onlyUserId)) };
  return {
    ...base, scope: 'all',
    members: [...rows.values()].filter((r) => !r.left || r.cue.total || r.qnote.seconds),
    auto, before: Math.max(0, Number(total.n) - counted), since: first && first.d ? new Date(first.d).toISOString() : null,
  };
}

module.exports = { record, summary, groupOf, GROUPS, GROUP_KEYS, AUTOMATIC };
