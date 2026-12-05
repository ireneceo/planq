// Cue 초안 고침 기록 — «사람이 Cue 초안을 어떻게 고치는가» 학습 재료 (2026-12-05 · docs/CUE_LEARNING_LOOP_2_DESIGN.md §2·§3 ② · Fable 차단 4·6).
//   · 모으는 곳: 고객 대화방 초안 승인(고쳐서 보냄)·사람 거절 두 곳만. 자동 정리(supersede)는 사람 판단이 아니라 안 모은다.
//   · 조건: ai_mode_used='draft' ∧ 고객 채널(channel_type customer) ∧ 사적 방 아님. 원문은 갱신 **전에** 읽어 넘긴다(승인이 content 를 덮어쓴다).
//   · 읽기 API·화면·도구 없음. 묶음 학습(주 1회)만 읽는다. 60일 지나면(또는 학습에 쓰이면) 지운다.
//   · 대화를 영구 삭제하면 그 대화 행도 지운다(deleteForConversation) · 워크스페이스 정리는 FK CASCADE + purge.
'use strict';
const { Op } = require('sequelize');

const MAX_TEXT = 2000;
const RETENTION_DAYS = 60;

async function eligible(msg, conv) {
  if (!msg || !conv) return false;
  if (msg.ai_mode_used !== 'draft') return false;
  if (conv.channel_type !== 'customer') return false;
  const { isPrivateConversation } = require('../middleware/access_scope');
  if (await isPrivateConversation(conv)) return false;
  return true;
}

/**
 * @param {'edited'|'rejected'} action
 * @param {{msg, conv, originalText:string, finalText?:string|null, userId:number}} p
 *   edited 는 trim 한 두 글이 다를 때만 남긴다(그대로 승인은 고침이 아니다).
 */
async function recordDraftCorrection(action, { msg, conv, originalText, finalText = null, userId }) {
  try {
    if (!(await eligible(msg, conv))) return null;
    const orig = String(originalText || '').trim();
    if (!orig) return null;
    const fin = finalText == null ? null : String(finalText).trim();
    if (action === 'edited' && (!fin || fin === orig)) return null;
    const { CueCorrection } = require('../models');
    return await CueCorrection.create({
      business_id: conv.business_id, source_type: 'chat_draft', source_id: msg.id, conversation_id: conv.id,
      action, original_text: orig.slice(0, MAX_TEXT), final_text: action === 'edited' ? fin.slice(0, MAX_TEXT) : null,
      user_id: userId || null,
    });
  } catch (e) {
    console.warn('[cueCorrections] record failed:', e.message);   // 학습 재료 실패가 승인·거절을 막지 않는다
    return null;
  }
}

async function deleteForConversation(conversationId) {
  const { CueCorrection } = require('../models');
  return CueCorrection.destroy({ where: { conversation_id: conversationId } });
}

/** 매일 — 학습에 쓰인 행 + 60일 지난 행 지우기. */
async function cleanupCorrections() {
  const { CueCorrection } = require('../models');
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 86400000);
  return CueCorrection.destroy({ where: { [Op.or]: [{ mined_at: { [Op.ne]: null } }, { created_at: { [Op.lt]: cutoff } }] } });
}

module.exports = { recordDraftCorrection, deleteForConversation, cleanupCorrections, RETENTION_DAYS };
