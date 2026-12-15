// 보고자에게 내보낼 피드백 칸 — **남길 것만 적는다**(화이트리스트, 2026-10-29 · 2026-12-15 내보내기도 이것으로).
//   열거식(exclude)은 새 칸(ai_triage*·approved_via·approval_note 같은 관리자 전용)을 그대로 흘린다.
//   첨부·승인(approved_*)·AI 조사(ai_triage*)·접수 확인(ack_sent_at)은 빠진다. 새 칸을 보고자에게 보이려면 여기에 더한다.
//   쓰는 곳: routes/feedback(/mine) · routes/admin(계정 내보내기 — 본인 첨부는 더한다).
const MINE_FIELDS = ['id', 'user_id', 'business_id', 'parent_id', 'kind', 'category', 'priority', 'title', 'body',
  'page_url', 'error_context', 'user_agent', 'client_env', 'is_popout', 'status', 'admin_response',
  'responded_by', 'responded_at', 'reply_seen_at', 'created_at', 'updated_at'];
const EXPORT_FIELDS = [...MINE_FIELDS, 'attachments'];
const pickFields = (fields) => (row) => {
  const o = row && typeof row.toJSON === 'function' ? row.toJSON() : row;
  const out = {}; for (const k of fields) if (k in o) out[k] = o[k]; return out;
};
module.exports = { MINE_FIELDS, EXPORT_FIELDS, pickMine: pickFields(MINE_FIELDS), pickExport: pickFields(EXPORT_FIELDS) };
