// 멤버별 AI 월 한도 — 읽기·판정·설정 **한 곳**. 설계: Fable docs/AI_USAGE_CONTROL_DESIGN.md C (D90 ⑥)
//
//  - 워크스페이스 한도가 먼저다(그쪽 사유가 이긴다). 여기는 그 뒤에 «이 사람 몫» 만 본다.
//  - 행 없음·NULL = 제한 없음 · 0 = 끔 · 대표와 Cue(role ai)에는 걸 수 없고, 대표가 된 사람의 옛 한도는 무시한다. 자기 한도는 스스로 못 바꾼다.
//  - 사람이 시키지 않은 일(자동 답변·Cue 가 맡은 업무·정기 처리)은 대상이 아니다 — 부르는 쪽이 automatic 을 주거나 사람이 0 이다.
//  - 사용량은 멤버별 화면과 같은 원장(cue_usage_member · qnote_usage_events). 화면 숫자와 막히는 숫자가 갈라지지 않는다.
//  - 문은 둘이고 판정은 이 함수 하나: plan.can(use_cue·use_qnote) · cue_orchestrator.checkUsageLimit(메일·번역·추출 등 약 25곳).
//  - 읽기에 실패하면 막지 않는다(표가 아직 없는 배포 틈 포함).
const { sequelize } = require('../config/database');

const KINDS = ['cue', 'qnote'];
const MAX_CAP = { cue: 1000000, qnote: 100000 };
const HEADER = 'X-Planq-Member-Cap';
const ym = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const q = async (sql, rep) => (await sequelize.query(sql, { replacements: rep }))[0];
function err(code, statusCode) { const e = new Error(code); e.code = code; e.statusCode = statusCode; return e; }

/** 이번 달 이 사람이 쓴 양 — cue 횟수 / qnote 초 */
async function usedBy(businessId, userId, kind, now = new Date()) {
  const [r] = kind === 'cue'
    ? await q('SELECT COALESCE(SUM(action_count), 0) v FROM cue_usage_member WHERE business_id = ? AND year_month_key = ? AND user_id = ?', [businessId, ym(now), userId])
    : await q('SELECT COALESCE(SUM(seconds), 0) v FROM qnote_usage_events WHERE business_id = ? AND user_id = ? AND created_at >= ?', [businessId, userId, new Date(now.getFullYear(), now.getMonth(), 1)]);
  return Number(r.v);
}

/** 이 사람에게 걸린 한도 — 없으면 null. 대표·나간 사람은 언제나 null */
async function capOf(businessId, userId, kind) {
  const [r] = await q(
    `SELECT l.monthly_cap cap FROM ai_member_limits l JOIN business_members m ON m.business_id = l.business_id AND m.user_id = l.user_id
      WHERE l.business_id = ? AND l.user_id = ? AND l.kind = ? AND l.monthly_cap IS NOT NULL AND m.removed_at IS NULL AND m.role <> 'owner' LIMIT 1`, [businessId, userId, kind]);
  return r ? Number(r.cap) : null;
}

/**
 * 이 사람이 needed(cue 횟수 / qnote 초) 만큼 더 써도 되나.
 *   넘으면 { ok:false, reason:'member_cap_exceeded', kind, limit, current, off } — limit·current 는 cue 횟수 / qnote 분.
 *   한도가 있고 남았으면 { ok:true, left }, 대상이 아니면 { ok:true }.
 */
async function check(businessId, userId, kind, needed) {
  const uid = Number(userId) || 0;
  if (!uid || !(needed > 0)) return { ok: true };
  try {
    const cap = await capOf(businessId, uid, kind);
    if (cap === null) return { ok: true };
    const unit = kind === 'qnote' ? 60 : 1;
    const used = await usedBy(businessId, uid, kind);
    if (used + needed > cap * unit) {
      const r = { ok: false, reason: 'member_cap_exceeded', kind, limit: cap, current: Math.floor(used / unit), off: cap === 0 };
      mark(r);
      return r;
    }
    return { ok: true, left: cap * unit - used };
  } catch (e) { console.warn('[memberLimit] check', businessId, e.message); return { ok: true }; }
}

/** 막힌 응답에 표지를 붙인다 — 화면 공용 fetch 가 이 표지로 «내 한도» 창을 띄운다(오류 응답일 때만). 라우트 25곳이 저마다 사유를 나르지 않게. */
function mark(r) {
  try {
    const store = require('./aiUsageContext')._als.getStore();
    const res = store && store.req && store.req.res;
    if (res && !res.headersSent) res.set(HEADER, `${r.kind};${r.limit};${r.current}`);
  } catch { /* 표지가 없어도 막는 것은 그대로 */ }
}

/** 멤버별 화면용 — { userId: { cue, qnote } } */
async function capsFor(businessId, onlyUserId = null) {
  const out = new Map();
  try {
    const rows = await q(`SELECT user_id, kind, monthly_cap FROM ai_member_limits WHERE business_id = ?${onlyUserId ? ' AND user_id = ?' : ''}`, onlyUserId ? [businessId, onlyUserId] : [businessId]);
    for (const r of rows) out.set(Number(r.user_id), { ...(out.get(Number(r.user_id)) || { cue: null, qnote: null }), [r.kind]: r.monthly_cap === null ? null : Number(r.monthly_cap) });
  } catch (e) { console.warn('[memberLimit] capsFor', businessId, e.message); }
  return out;
}

/** 한도 정하기 — 라우트가 대표·관리자임을 확인한 뒤 부른다. cap null = 제한 없음 */
async function setCap({ businessId, userId, kind, cap, actorId, ip = null }) {
  if (!KINDS.includes(kind)) throw err('invalid_kind', 400);
  if (cap !== null && !(Number.isInteger(cap) && cap >= 0 && cap <= MAX_CAP[kind])) throw err('invalid_cap', 400);
  return sequelize.transaction(async (t) => {
    const opt = (replacements) => ({ replacements, transaction: t });
    const [[m]] = await sequelize.query("SELECT role = 'owner' AS is_owner, role = 'ai' AS is_ai FROM business_members WHERE business_id = ? AND user_id = ? AND removed_at IS NULL FOR UPDATE", opt([businessId, userId]));
    if (!m) throw err('member_not_found', 404);
    if (Number(m.is_ai)) throw err('ai_not_limitable', 409);   // Cue·서버 AI 줄 — 자동 처리는 한도 대상이 아니라 저장돼도 아무것도 안 막는다
    if (Number(m.is_owner)) throw err('owner_not_limitable', 409);   // 부른 사람의 권한이 아니라 «대상이 대표인가»
    if (Number(userId) === Number(actorId)) throw err('own_limit', 403);   // 관리자도 걸린 당사자면 스스로 못 푼다 — 대표나 다른 관리자가 바꾼다
    const [[old]] = await sequelize.query('SELECT monthly_cap FROM ai_member_limits WHERE business_id = ? AND user_id = ? AND kind = ?', opt([businessId, userId, kind]));
    const before = old && old.monthly_cap !== null ? Number(old.monthly_cap) : null;
    if (before === cap) return { user_id: userId, kind, monthly_cap: cap, changed: false };
    await sequelize.query(
      `INSERT INTO ai_member_limits (business_id, user_id, kind, monthly_cap, set_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NOW(), NOW())
       ON DUPLICATE KEY UPDATE monthly_cap = VALUES(monthly_cap), set_by = VALUES(set_by), updated_at = NOW()`, opt([businessId, userId, kind, cap, actorId]));
    await require('./auditService').writeAudit({
      userId: actorId, businessId, action: 'ai_limit.set', targetType: 'user', targetId: userId, ipAddress: ip,
      oldValue: { kind, monthly_cap: before }, newValue: { kind, monthly_cap: cap },
    }, { transaction: t });
    return { user_id: userId, kind, monthly_cap: cap, changed: true };
  });
}

/** 늘려 달라고 요청할 만한가 — 한도의 80% 부터(꺼진 것 포함) */
async function nearCap(businessId, userId, kind) {
  const cap = await capOf(businessId, userId, kind);
  if (cap === null) return null;
  const used = await usedBy(businessId, userId, kind) / (kind === 'qnote' ? 60 : 1);
  return { cap, used: Math.floor(used), near: used >= cap * 0.8 };
}

module.exports = { KINDS, HEADER, check, capOf, capsFor, setCap, nearCap };
