// 보고자에게 내보낼 피드백 칸 — **남길 것만 적는다**(화이트리스트, 2026-10-29 · 2026-12-15 내보내기도 이것으로).
//   열거식(exclude)은 새 칸(ai_triage*·approved_via·approval_note 같은 관리자 전용)을 그대로 흘린다.
//   첨부·승인(approved_*)·AI 조사(ai_triage*)·접수 확인(ack_sent_at)은 빠진다. 새 칸을 보고자에게 보이려면 여기에 더한다.
//   쓰는 곳: routes/feedback(/mine) · routes/admin(계정 내보내기 — 본인 첨부는 더한다).
const MINE_FIELDS = ['id', 'user_id', 'business_id', 'parent_id', 'kind', 'category', 'priority', 'title', 'body',
  'page_url', 'error_context', 'user_agent', 'client_env', 'is_popout', 'status', 'admin_response',
  'responded_by', 'responded_at', 'reply_seen_at', 'created_at', 'updated_at'];
const EXPORT_FIELDS = [...MINE_FIELDS, 'attachments'];
// 보낸 답 기록(feedback_replies) 중 보고자에게 보일 칸 — 글과 시각만(보낸 사람 id·단계는 운영 쪽 기록).
const REPLY_FIELDS = ['id', 'body', 'created_at'];
const pickFields = (fields) => (row) => {
  const o = row && typeof row.toJSON === 'function' ? row.toJSON() : row;
  const out = {}; for (const k of fields) if (k in o) out[k] = o[k]; return out;
};
const pickReply = pickFields(REPLY_FIELDS);

/**
 * 피드백 행들에 보낸 답 기록을 붙인다 — 보고자(/mine)·내보내기·관리자 스레드가 같이 쓴다.
 *   기록이 없는데 admin_response 가 있으면(마이그레이션 전 행) 그 한 줄로 대신한다.
 * @param {object[]} objs toJSON 된 피드백 객체(id·admin_response·responded_at)
 * @param {{ full?: boolean }} [opts] full — 관리자용(보낸 사람·단계까지)
 */
async function attachResponses(objs, { full = false } = {}) {
  const { FeedbackReply, User } = require('../models');
  const ids = objs.map((o) => o.id).filter(Boolean);
  const rows = ids.length ? await FeedbackReply.findAll({
    where: { feedback_item_id: ids },
    include: full ? [{ model: User, as: 'sender', attributes: ['id', 'name'] }] : [],
    order: [['created_at', 'ASC'], ['id', 'ASC']],
  }) : [];
  const by = {};
  rows.forEach((r) => {
    const j = r.toJSON();
    (by[j.feedback_item_id] = by[j.feedback_item_id] || []).push(full
      ? { id: j.id, body: j.body, created_at: j.created_at, status_after: j.status_after, sender: j.sender ? { id: j.sender.id, name: j.sender.name } : null }
      : pickReply(j));
  });
  // 기록 밖에서 admin_response 가 바뀐 경우(옛 코드로 답한 배포 틈·롤백) — 마지막 기록과 다르면 그 답을 한 줄 보탠다(Fable 완료 검증 비차단 2)
  objs.forEach((o) => {
    const last = String(o.admin_response || '').trim();
    const list = by[o.id] || [];
    if (last && (!list.length || String(list[list.length - 1].body || '').trim() !== last)) {
      list.push({ id: null, body: o.admin_response, created_at: o.responded_at || null });
    }
    o.responses = list;
  });
  return objs;
}

module.exports = { MINE_FIELDS, EXPORT_FIELDS, REPLY_FIELDS, pickMine: pickFields(MINE_FIELDS), pickExport: pickFields(EXPORT_FIELDS), attachResponses };
