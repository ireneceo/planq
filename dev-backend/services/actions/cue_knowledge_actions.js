// 행동 계층 — Cue 지식 카드 만들기·고치기 한 문 (2026-12-05 · docs/CUE_LEARNING_LOOP_2_DESIGN.md §8 Fable 차단 2·3·7·Q2).
//
//   설정 화면 POST/PUT · Cue «기억해 둬»(remember_for_cue) · 답 «틀렸어요»(/api/cue/correction) 가 모두 이 문을 지난다.
//   ★ active/pending 은 서버가 역할로 정한다 — 부르는 쪽(도구 입력·화면)에서 status 를 받지 않는다.
//     · 개인(scope=personal, kind=preference) = 본인 것, 즉시 active.
//     · reply_style = 누가 만들든 pending(고객에게 가는 답에 쓰이므로 대표·관리자가 확인창을 보고 수락 — Q2).
//     · 그 밖의 워크스페이스 카드 = 대표·관리자면 active, 멤버면 pending.
//   ★ 고객(client)·AI 사용자·비멤버는 만들 수 없다.
'use strict';
const { Op } = require('sequelize');
const { fail, done } = require('./_subject');

// 감사 — createAuditLog 는 경로에 따라 Promise 가 아닐 수 있다(undefined.catch 로 저장 뒤 500 이 났다). 실패해도 본 동작은 산다.
function audit(entry) {
  try {
    const { createAuditLog } = require('../auditService');
    const p = createAuditLog(entry);
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch { /* 감사 실패는 본 동작을 막지 않는다 */ }
}

const WS_KINDS = ['work_pattern', 'client_trait', 'terminology', 'decision', 'custom', 'reply_style'];
const SOURCES = ['auto_mined', 'user', 'cue_chat', 'correction', 'feedback'];

// ── 비밀값 모양 (Fable 차단 7 — 카드는 제목·본문뿐이라 칸 이름 기반 검사를 못 쓴다) ──
//   ① 비밀 이름 뒤에 값이 붙는 모양(«비밀번호: abc123», «api key = …»)
//   ② 잘 알려진 키 접두(sk-, ghp_, xox?-, AKIA…) · «Bearer <긴 값>» · JWT(eyJ….….)
//   ③ 공백 없는 24자 이상 무작위열(영문 대소문자·숫자가 섞인 것)
//   음성 대조: «비밀번호는 각자 관리한다»(값 없음) · «견적서에 VAT 별도» · URL(경로 단어) · 한글 긴 문장은 통과.
const SECRET_NAME = '(비밀번호|비번|패스워드|암호|password|passwd|pwd|\\bpw\\b|secret|시크릿|api[\\s_-]?(key|키)|access[\\s_-]?key|token|토큰|인증키)';
const SECRET_PATTERNS = [
  // 이름 뒤 값 — 구분자(:=)·조사(은는이가)·«is» 는 있어도 없어도 된다(«서버 비밀번호는 Abc12345!», «와이파이 비번 planq2026!!»).
  //   값 = 공백 없는 ASCII 6자 이상 + 글자와 (숫자 또는 특수문자)가 섞인 것 — «비밀번호는 각자 관리한다»(한글 값)는 통과한다.
  new RegExp(`${SECRET_NAME}\\s*(은|는|이|가|을|를)?\\s*(:|=|：|is|was)?\\s*(?=[!-~]*[A-Za-z])(?=[!-~]*[0-9!@#$%^&*_+=~?-])[!-~]{6,}`, 'i'),
  // 숫자만 된 값(«와이파이 비밀번호는 12345678», «금고 비번 4821 이다») — 바로 뒤가 숫자 4자+ 이고 단위 글자(일·개·자리…)가 붙지 않을 때(Fable 2차 비차단)
  new RegExp(`${SECRET_NAME}\\s*(은|는|이|가|을|를)?\\s*(:|=|：|is|was)?\\s*\\d{4,}(?![\\d가-힣A-Za-z])`, 'i'),
  /\b(sk|pk|rk)-[A-Za-z0-9_-]{16,}/,
  /\b(ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]{20,}/,
  /\bxox[abpr]-[A-Za-z0-9-]{10,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}/i,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/,
];
function looksSecret(text) {
  const s = String(text || '');
  if (SECRET_PATTERNS.some((re) => re.test(s))) return true;
  // 긴 무작위열 — URL 안은 빼고 잰다(경로·쿼리는 길어도 비밀이 아니다)
  const noUrl = s.replace(/https?:\/\/\S+/gi, ' ');
  return (noUrl.match(/[A-Za-z0-9+/_=-]{24,}/g) || [])
    .some((w) => /[a-z]/.test(w) && /[A-Z]/.test(w) && /\d/.test(w));
}

// ── 고객에게 가는 카드(reply_style) — 개별 사실 금지(Q2): 이메일·전화·URL·금액 ──
const CUSTOMER_FACT_PATTERNS = [
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/,                       // 이메일
  /(\+?\d{1,3}[\s.-]?)?\(?0?\d{1,3}\)?[\s.-]?\d{3,4}[\s.-]?\d{4}/,          // 전화
  /https?:\/\/|www\.[A-Za-z0-9-]+\.|\b[a-z0-9-]+\.(com|net|kr|co|io|org)\b/i, // 주소
  // 금액 — 한글 단위 뒤에는 \b 를 쓰지 않는다(JS \b 는 ASCII 경계라 «50,000원 이라고» 가 빠졌다 — Fable 완료 검증 차단 2)
  /[₩$€¥£]\s?\d|\d[\d,.]*\s?(만\s?원|천\s?원|원|억|만|달러|유로|엔)|\d[\d,.]*\s?(usd|krw|eur|jpy|won)\b/i,
];
function hasCustomerFact(text) {
  const s = String(text || '');
  return CUSTOMER_FACT_PATTERNS.some((re) => re.test(s));
}

/** 이 워크스페이스에서의 역할 — 'owner'|'admin'|'member'|null(고객·AI·비멤버·나간 멤버). */
async function staffRoleOf(businessId, userId, platformRole = null) {
  if (!businessId || !userId) return null;
  const { Business, BusinessMember, User } = require('../../models');
  const u = await User.findByPk(userId, { attributes: ['id', 'is_ai', 'platform_role'] });
  if (!u || u.is_ai) return null;
  const biz = await Business.findOne({ where: { id: businessId, deleted_at: null }, attributes: ['id', 'owner_id'] });
  if (!biz) return null;
  if (Number(biz.owner_id) === Number(userId)) return 'owner';
  const bm = await BusinessMember.findOne({ where: { business_id: businessId, user_id: userId, removed_at: null }, attributes: ['role'] });
  if (bm && ['owner', 'admin'].includes(bm.role)) return bm.role === 'owner' ? 'owner' : 'admin';
  if (bm && bm.role === 'member') return 'member';
  if ((platformRole || u.platform_role) === 'platform_admin' && bm) return 'admin';
  return null;
}
const isAdminRole = (r) => r === 'owner' || r === 'admin';

/** 처음 상태 — 서버가 정한다(Fable 차단 3). */
function initialStatus({ scope, kind, role }) {
  if (scope === 'personal') return 'active';
  if (kind === 'reply_style') return 'pending';
  return isAdminRole(role) ? 'active' : 'pending';
}

function cleanText(title, body) {
  const t = String(title || '').trim().slice(0, 200);
  const b = String(body || '').trim().slice(0, 2000);
  return { title: t, body: b };
}

/**
 * 카드 만들기 — 한 문.
 * @param {{userId:number, platformRole?:string}} who 손을 움직인 사람(Cue 카드면 위임자)
 * @param {object} p { businessId, scope:'workspace'|'personal', kind, title, body, source, meta }
 */
async function createCard(who, p = {}) {
  const businessId = Number(p.businessId);
  const role = await staffRoleOf(businessId, who?.userId, who?.platformRole);
  if (!role) return fail('staff_only', 403);
  const scope = p.scope === 'personal' ? 'personal' : 'workspace';
  const kind = scope === 'personal' ? 'preference' : (WS_KINDS.includes(p.kind) ? p.kind : 'custom');
  const source = SOURCES.includes(p.source) ? p.source : 'user';
  const { title, body } = cleanText(p.title, p.body);
  if (!title || !body) return fail('title_body_required', 400);
  if (looksSecret(`${title}\n${body}`)) return fail('secret_not_allowed', 400);
  if (kind === 'reply_style' && hasCustomerFact(`${title}\n${body}`)) return fail('reply_style_has_fact', 400);
  const status = initialStatus({ scope, kind, role });
  const { CueKnowledge } = require('../../models');
  const row = await CueKnowledge.create({
    business_id: businessId, scope, user_id: scope === 'personal' ? who.userId : null,
    kind, title, body, source, status,
    meta: p.meta && typeof p.meta === 'object' ? p.meta : null,
    created_by: who.userId,
    ...(status === 'active' && scope === 'workspace' ? { decided_by: who.userId, decided_at: new Date() } : {}),
  });
  audit({
    userId: who.userId, businessId, action: 'cue_knowledge.create', targetType: 'CueKnowledge', targetId: row.id,
    // 개인 카드는 제목도 싣지 않는다(대표도 못 보는 계약 — 감사 화면으로 새지 않게)
    newValue: scope === 'personal' ? { scope, source } : { scope, kind, source, status, title: row.title },
  });
  return done({ card: row, status, scope, role });
}

/**
 * 워크스페이스 카드 고치기·수락·거절 — 대표·관리자만. scope='workspace' 술어 고정(남의 개인 카드 id 를 넣으면 404).
 *   reply_style 로 수락·변경하려면 confirm_customer_facing:true 가 있어야 한다(화면 ConfirmDialog — Q2).
 */
async function updateWorkspaceCard(who, businessId, id, b = {}) {
  const role = await staffRoleOf(businessId, who?.userId, who?.platformRole);
  if (!isAdminRole(role)) return fail('admin_required', 403);
  const { CueKnowledge } = require('../../models');
  const row = await CueKnowledge.findOne({ where: { id, business_id: businessId, scope: 'workspace' } });
  if (!row) return fail('not_found', 404);
  const patch = {};
  if (b.title !== undefined) patch.title = String(b.title).trim().slice(0, 200);
  if (b.body !== undefined) patch.body = String(b.body).trim().slice(0, 2000);
  if (b.kind !== undefined && WS_KINDS.includes(b.kind)) patch.kind = b.kind;
  if (b.status !== undefined && ['pending', 'active', 'rejected'].includes(b.status)) {
    patch.status = b.status; patch.decided_by = who.userId; patch.decided_at = new Date();
  }
  const next = { title: patch.title ?? row.title, body: patch.body ?? row.body, kind: patch.kind ?? row.kind, status: patch.status ?? row.status };
  if ((patch.title !== undefined && !patch.title) || (patch.body !== undefined && !patch.body)) return fail('title_body_required', 400);
  if (looksSecret(`${next.title}\n${next.body}`)) return fail('secret_not_allowed', 400);
  const customerFacing = next.kind === 'reply_style';
  if (customerFacing) {
    if (hasCustomerFact(`${next.title}\n${next.body}`)) return fail('reply_style_has_fact', 400);
    const turnsOn = next.status === 'active' && (row.kind !== 'reply_style' || row.status !== 'active' || patch.title !== undefined || patch.body !== undefined);
    if (turnsOn && b.confirm_customer_facing !== true) return fail('customer_facing_confirm_required', 409);
    // 내부 카드가 라벨만 바꿔 고객 경로에 실리지 않게 — kind 를 reply_style 로 바꾸면서 수락하지 않으면 pending 으로 되돌린다
    if (row.kind !== 'reply_style' && patch.kind === 'reply_style' && patch.status === undefined) {
      patch.status = 'pending'; patch.decided_by = null; patch.decided_at = null;
    }
  }
  await row.update(patch);
  audit({
    userId: who.userId, businessId, action: 'cue_knowledge.update', targetType: 'CueKnowledge', targetId: row.id,
    newValue: { fields: Object.keys(patch), status: row.status, kind: row.kind, ...(customerFacing ? { customer_facing: true } : {}) },
  });
  return done(row);
}

async function deleteWorkspaceCard(who, businessId, id) {
  const role = await staffRoleOf(businessId, who?.userId, who?.platformRole);
  if (!isAdminRole(role)) return fail('admin_required', 403);
  const { CueKnowledge } = require('../../models');
  const row = await CueKnowledge.findOne({ where: { id, business_id: businessId, scope: 'workspace' } });
  if (!row) return fail('not_found', 404);
  await row.destroy();
  audit({ userId: who.userId, businessId, action: 'cue_knowledge.delete', targetType: 'CueKnowledge', targetId: Number(id) });
  return done(null);
}

// ── 개인 카드 — 항상 scope='personal' AND user_id=:me AND business_id=:bid ──
const personalWhere = (businessId, userId) => ({ business_id: businessId, scope: 'personal', user_id: userId });

async function listMine(who, businessId) {
  const role = await staffRoleOf(businessId, who?.userId, who?.platformRole);
  if (!role) return fail('staff_only', 403);
  const { CueKnowledge } = require('../../models');
  return done(await CueKnowledge.findAll({ where: personalWhere(businessId, who.userId), order: [['updated_at', 'DESC']], limit: 100 }));
}
async function updateMine(who, businessId, id, b = {}) {
  const role = await staffRoleOf(businessId, who?.userId, who?.platformRole);
  if (!role) return fail('staff_only', 403);
  const { CueKnowledge } = require('../../models');
  const row = await CueKnowledge.findOne({ where: { id, ...personalWhere(businessId, who.userId) } });
  if (!row) return fail('not_found', 404);
  const { title, body } = cleanText(b.title ?? row.title, b.body ?? row.body);
  if (!title || !body) return fail('title_body_required', 400);
  if (looksSecret(`${title}\n${body}`)) return fail('secret_not_allowed', 400);
  await row.update({ title, body });
  audit({ userId: who.userId, businessId, action: 'cue_knowledge.update', targetType: 'CueKnowledge', targetId: row.id, newValue: { scope: 'personal' } });
  return done(row);
}
async function deleteMine(who, businessId, id) {
  const role = await staffRoleOf(businessId, who?.userId, who?.platformRole);
  if (!role) return fail('staff_only', 403);
  const { CueKnowledge } = require('../../models');
  const n = await CueKnowledge.destroy({ where: { id, ...personalWhere(businessId, who.userId) } });
  if (n) audit({ userId: who.userId, businessId, action: 'cue_knowledge.delete', targetType: 'CueKnowledge', targetId: Number(id), newValue: { scope: 'personal' } });
  return n ? done(null) : fail('not_found', 404);
}

/** 멤버가 워크스페이스에서 나가거나 워크스페이스를 정리할 때 개인 카드 정리(Fable 차단 6). */
async function purgePersonalCards(businessId, userId = null) {
  const { CueKnowledge } = require('../../models');
  const where = { business_id: businessId, scope: 'personal', ...(userId ? { user_id: userId } : { user_id: { [Op.ne]: null } }) };
  return CueKnowledge.destroy({ where });
}

module.exports = {
  createCard, updateWorkspaceCard, deleteWorkspaceCard,
  listMine, updateMine, deleteMine, purgePersonalCards,
  staffRoleOf, initialStatus, looksSecret, hasCustomerFact, WS_KINDS,
};
