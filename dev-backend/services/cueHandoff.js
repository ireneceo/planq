// Cue 가 답하지 않고 넘긴(handoff) 고객 글 — 직원 전용 표시 (2026-12-15 · Fable 원인 판정 docs/CUE_SILENCE_CAUSE_2026-12-15.md 2·3번)
//
// 11-25 설계 뒤 handoff 는 메시지 0·소켓 0 이라 직원 화면에도 흔적이 없었고 «Cue 꺼짐» 과 구별되지 않았다(«이제 안 해»).
// 그래서 넘김을 **직원에게만** 보인다:
//   - 원천은 감사 행 cue.no_reply(decision=handoff, target = 고객 글) 하나 — Message 행을 만들지 않는다(안읽음·미리보기·고객 응답 0).
//   - 조회: 직원 응답에만 `cue_handoff: { reason, at }` 를 붙인다(attachCueHandoffs). 고객·게스트 응답엔 키가 없다.
//   - 실시간: `conv:<id>:staff` 방에만 `cue:handoff` 신호(번호·사유 코드만, 본문 없음).
//   - none(인사·감사)은 표시하지 않는다.
// reason 은 고정 목록이다(Fable 확정). 목록 밖 값(옛 자유 문구)은 화면에 «기타» 로 보이게 둔다(status-values 규약).

const { Op } = require('sequelize');

const HANDOFF_REASONS = ['no_source', 'needs_person_action', 'needs_promise', 'sensitive', 'unparsed', 'llm_failed'];
const REASON_SET = new Set(HANDOFF_REASONS);

// LLM 이 준 handoff 사유 → 고정 목록. 목록 밖이면 unparsed(형식을 안 지킨 출력) — 원문은 감사에 raw_reason 으로 남긴다.
function normalizeHandoffReason(raw) {
  const r = String(raw || '').trim();
  return REASON_SET.has(r) ? r : 'unparsed';
}

// 직원 응답 메시지 배열에 cue_handoff 를 붙인다. messages 는 toJSON 뒤 평범한 객체.
async function attachCueHandoffs(messages, businessId) {
  if (!Array.isArray(messages) || !messages.length || !businessId) return messages;
  const ids = messages.filter((m) => m && !m.is_ai && m.id > 0).map((m) => m.id);
  if (!ids.length) return messages;
  const { AuditLog } = require('../models');
  const rows = await AuditLog.findAll({
    where: { business_id: businessId, action: 'cue.no_reply', target_type: 'Message', target_id: { [Op.in]: ids } },
    attributes: ['target_id', 'new_value', 'created_at'],
    order: [['id', 'ASC']],
    raw: true,
  }).catch(() => []);
  const byId = new Map();
  for (const r of rows) {
    let v = r.new_value;
    if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
    if (!v) continue;
    // 같은 글에 판정이 여러 번(재시도)이면 마지막 것이 이긴다 — 마지막이 none 이면 표시를 지운다.
    if (v.decision === 'handoff') byId.set(Number(r.target_id), { reason: REASON_SET.has(v.reason) ? v.reason : 'other', at: r.created_at });
    else byId.delete(Number(r.target_id));
  }
  for (const m of messages) {
    const h = byId.get(m.id);
    if (h) m.cue_handoff = h;
  }
  return messages;
}

// 직원인가 — 대표·관리자·멤버·플랫폼 관리자만. «고객이 아님» 으로 판정하지 않는다
//   (게스트 그림자·비소속 참여자는 isClient=false 이지만 직원이 아니다 — 열린 쪽으로 떨어지지 않게).
function isStaffScope(scope) {
  return !!(scope && (scope.isOwner || scope.isAdmin || scope.isMember || scope.isPlatformAdmin));
}

// 넘김 신호 — 직원 방에만. 본문 없이 번호·사유만.
function emitCueHandoff(conversationId, messageId, reason) {
  const io = global.__planqIo;
  if (!io || !conversationId || !messageId) return;
  try {
    io.to(`conv:${conversationId}:staff`).emit('cue:handoff', {
      conversation_id: conversationId, message_id: messageId, reason, at: new Date().toISOString(),
    });
  } catch { /* non-fatal */ }
}

module.exports = { HANDOFF_REASONS, normalizeHandoffReason, attachCueHandoffs, emitCueHandoff, isStaffScope };
