// services/cueTaskHandoff.js — «Cue 에게 맡기기» 창이 담당자 변경(PUT)에 얹어 보내는 두 값의 검사 (docs/CUE_UNIFY_DESIGN.md 5-3)
//   cue_kind(무엇을 할까) · cue_instruction(직접 지시). 담당자가 **이번에 Cue 로 바뀔 때만** 읽는다 — 그 밖의 저장에서는 무시한다.
//   실행·권한·횟수는 그대로 cue_task_executor 한 곳(맡긴 업무 작성자의 권한). 여기서는 실행하지 않는다.
const { Business } = require('../models');

const CUE_KINDS = ['summarize', 'draft_reply', 'categorize', 'research'];
const MAX_INSTRUCTION = 2000;

/** @returns {Promise<{ok:true, updates:object, instruction:string|null}|{ok:false, code:string}>} */
async function readHandoff(task, nextAssigneeId, body, { isClient = false } = {}) {
  const none = { ok: true, updates: {}, instruction: null };
  const { cue_kind: kind, cue_instruction: raw } = body || {};
  if (kind === undefined && raw === undefined) return none;
  if (!nextAssigneeId || Number(nextAssigneeId) === Number(task.assignee_id)) return none;
  const biz = await Business.findByPk(task.business_id, { attributes: ['cue_user_id'] });
  if (!biz?.cue_user_id || Number(biz.cue_user_id) !== Number(nextAssigneeId)) return none;
  if (isClient) return { ok: false, code: 'member_only' };
  if (kind !== undefined && !CUE_KINDS.includes(kind)) return { ok: false, code: 'invalid_cue_kind' };
  if (raw !== undefined && raw !== null && typeof raw !== 'string') return { ok: false, code: 'invalid_cue_instruction' };
  const updates = {};
  if (kind) updates.cue_kind = kind;
  // 담당만 Cue 로 바뀌고 결과가 안 오는 일을 막는다 — 실행기가 조용히 건너뛸 것을 여기서 먼저 말한다(판정은 실행기와 같은 함수)
  const executor = require('./cue_task_executor');
  if (kind === 'summarize' && !executor.hasSummaryMaterial(task)) return { ok: false, code: 'cue_needs_content' };
  if (kind === 'draft_reply') {
    // 답장 초안은 대화가 있어야 쓴다 — 업무가 나온 대화를 이어 준다. 볼 수 있나는 실행 때 작성자 권한으로 다시 본다.
    const ref = task.cue_context_ref && typeof task.cue_context_ref === 'object' ? task.cue_context_ref : {};
    if (!ref.conversation_id) {
      if (!task.conversation_id) return { ok: false, code: 'cue_needs_conversation' };
      updates.cue_context_ref = { ...ref, conversation_id: task.conversation_id };
    }
  }
  return { ok: true, updates, instruction: (raw || '').trim().slice(0, MAX_INSTRUCTION) || null };
}

module.exports = { readHandoff, CUE_KINDS };
