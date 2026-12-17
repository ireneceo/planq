// 채팅 «비밀값으로 보내기» — 잠그기·열기·지우기·표지·미리보기 한 곳 (2026-12-17 · docs/CHAT_SECRET_MESSAGE_DESIGN.md · Fable DESIGN-FIX)
//
// ★ 값은 messages 행에 두지 않는다 — message_secrets.value_enc(pq1, 용도 vault) 하나. 메시지에는 표지 meta.secret = { v:1, state } 만.
//   그래서 목록·검색·번역·알림·내보내기·Cue·외부 AI 는 값을 «가질 수가 없다». 이 파일은 그 길들이 «비밀 메시지» 를 알아보게 하는 표지·미리보기만 준다.
// ★ 여는 판정 = 그 메시지를 볼 수 있는 사람과 정확히 같다(Fable ②) — canAccessConversation + (직원 아니면) isVisibleToClient + 안 지워짐.
// ★ AAD 에 워크스페이스·대화·메시지 번호 — 암호문을 다른 행으로 옮겨 붙이면 열리지 않는다.
'use strict';
// platformroom-exempt: 방을 세지 않는다 — 번호로 한 방을 찾고, 판정은 canAccessConversation(안내방은 주인만)이 한다. 보내기 문은 안내방을 따로 막는다.

const keyring = require('./keyring');

const LABEL_MAX = 200;
const VALUE_MAX = 2000;

function aad(businessId, conversationId, messageId) {
  return `message_secrets|b${Number(businessId)}|c${Number(conversationId)}|m${Number(messageId)}`;
}

/** 메시지(행 또는 JSON)가 비밀 메시지인가 */
function isSecretMessage(m) {
  const meta = m && m.meta;
  return !!(meta && typeof meta === 'object' && meta.secret && Number(meta.secret.v) === 1);
}

function secretState(m) {
  return isSecretMessage(m) ? (m.meta.secret.state === 'erased' ? 'erased' : 'active') : null;
}

/** 비밀 메시지의 «밖으로 나가는 한 줄» — 알림·목록 미리보기·내보내기·외부 AI·Cue 문맥이 같이 쓴다(Fable FIX 6).
 *  설명(content)은 평문이라 실어도 된다(설명 칸에는 비밀이 들어가지 않게 만들 때 막는다 — FIX 9). */
function secretPreview(m, lang = 'ko') {
  const en = String(lang || '').toLowerCase().startsWith('en');
  const tag = en ? '🔒 Secret value' : '🔒 비밀값';
  const label = String((m && m.content) || '').trim();
  return label ? `${tag} · ${label}` : tag;
}

/** 내보내기·AI 문맥용 꼬리표 — 값 자리에 둘 글 */
function secretPlaceholder(lang = 'ko') {
  return String(lang || '').toLowerCase().startsWith('en') ? '[Secret value — not included]' : '[비밀값 — 포함하지 않음]';
}

/** 입력 검사 — 값·설명. 실패는 { ok:false, code } (값은 어디에도 싣지 않는다) */
/** 설명만 고칠 때 — 값은 서버만 알므로 «설명에 값이 들어 있나» 는 보지 않고 모양만 본다(Fable 완료 검증 비차단 1). */
function validateLabel(label) {
  const { looksSecret } = require('../utils/secretPatterns');
  const l = String(label || '').trim();
  if (l.length > LABEL_MAX) return { ok: false, code: 'label_too_long' };
  if (l && looksSecret(l)) return { ok: false, code: 'label_looks_secret' };
  return { ok: true, label: l };
}

function validateInput({ label, value }) {
  const { looksSecret } = require('../utils/secretPatterns');
  if (typeof value !== 'string') return { ok: false, code: 'secret_value_required' };
  const v = value.replace(/\r\n/g, '\n');
  if (!v.trim()) return { ok: false, code: 'secret_value_required' };
  if (v.length > VALUE_MAX) return { ok: false, code: 'secret_value_too_long' };
  const l = label == null ? '' : String(label).trim();
  if (l.length > LABEL_MAX) return { ok: false, code: 'label_too_long' };
  if (l && (looksSecret(l) || l.includes(v.trim()))) return { ok: false, code: 'label_looks_secret' };
  return { ok: true, label: l, value: v };
}

/** 표지(meta) — 다른 meta 칸을 지우지 않고 병합 */
function withSecretMeta(meta, state) {
  const base = meta && typeof meta === 'object' ? { ...meta } : {};
  base.secret = { v: 1, state };
  return base;
}

/** 만들기 — postChatMessage 가 메시지와 같은 트랜잭션 안에서 부른다 */
async function sealForMessage({ businessId, conversationId, messageId, senderId, value }, transaction) {
  const { MessageSecret } = require('../models');
  const enc = keyring.seal(value, 'vault', aad(businessId, conversationId, messageId));
  return MessageSecret.create({
    business_id: businessId, conversation_id: conversationId, message_id: messageId, sender_id: senderId, value_enc: enc,
  }, { transaction });
}

/**
 * 열 수 있나 — 메시지를 볼 수 있는 사람과 같은 술어.
 * @returns {Promise<{ok:true, conv, msg, staff:boolean}|{ok:false, http:number, code:string}>}
 */
async function loadForUser(req, { businessId, conversationId, messageId }) {
  const { Conversation, Message } = require('../models');
  const { canAccessConversation, getUserScope } = require('../middleware/access_scope');
  const { isVisibleToClient } = require('../utils/messageVisibility');
  const { isStaffScope } = require('./cueHandoff');
  // 사람 로그인만 — 대리 로그인(사칭)으로는 비밀값을 열지·지우지·기록을 보지 못한다(Fable FIX 4).
  if (req.user && req.user.impersonator) return { ok: false, http: 403, code: 'impersonation_forbidden' };
  const conv = await Conversation.findOne({ where: { id: conversationId, business_id: businessId } });
  if (!conv) return { ok: false, http: 404, code: 'conversation_not_found' };
  const scope = await getUserScope(req.user.id, conv.business_id);
  if (!(await canAccessConversation(req.user.id, conv, scope))) return { ok: false, http: 404, code: 'message_not_found' };
  const msg = await Message.findOne({ where: { id: messageId, conversation_id: conv.id } });
  if (!msg || !isSecretMessage(msg)) return { ok: false, http: 404, code: 'message_not_found' };
  const staff = isStaffScope(scope);
  if (!staff && !isVisibleToClient(msg.toJSON())) return { ok: false, http: 404, code: 'message_not_found' };
  return { ok: true, conv, msg, staff, scope };
}

/** 값 지우기 — 보낸 사람(직원·고객) · 대표·관리자. 메시지 삭제 때도 같은 함수(같은 트랜잭션) */
async function eraseForMessage(msg, { userId, transaction } = {}) {
  const { MessageSecret } = require('../models');
  await MessageSecret.update({ value_enc: null, erased_at: new Date(), erased_by: userId || null },
    { where: { message_id: msg.id, erased_at: null }, transaction });
  // 표지 병합 갱신 — meta 를 통째로 덮지 않는다(via·첨부 표지 보존)
  await msg.update({ meta: withSecretMeta(msg.meta, 'erased') }, { transaction });
}

module.exports = {
  LABEL_MAX, VALUE_MAX,
  aad, isSecretMessage, secretState, secretPreview, secretPlaceholder, validateInput, validateLabel, withSecretMeta,
  sealForMessage, loadForUser, eraseForMessage,
};
