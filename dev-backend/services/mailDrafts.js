// Q mail 초안(email_drafts) 쓰기 — **한 벌** (2026-10-04, AI 에이전트 M3-c · 설계 docs/AI_AGENT_M3_DESIGN.md §3.4).
//
//   답장 초안 = (business × user × thread) 한 칸 — findDraft·upsertDraft·deleteDraft (threadId 필수).
//   새 메일 초안 = **여러 개**, id 로 고른다 (2026-12-27 · docs/MAIL_MULTI_DRAFT_DESIGN.md §7 Fable 판정) — *ComposeDraft*·withSendLock.
//     ★ thread_id NULL 로 «한꺼번에» 고치거나 지우지 않는다 — AI 가 하나를 보내면서 사용자가 쓰던 초안까지 지우게 된다.
//   사람의 자동저장과 AI 앱의 초안 도구가 **이 함수**를 지난다 — 라우트 안에 두면 AI 도구가 모델을 직접 쓰게 된다
//   (행동 계층 규약 · 가드 agentsurface ①).
//   ★ 초안은 개인 칸이다 — 방송하지 않는다. 발송은 email_messages 가 원장이다(여기서 보내지 않는다).
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const { EmailDraft } = require('../models');

function draftThreadKey(v) { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; }
function replyThread(v) {
  const tid = draftThreadKey(v);
  if (!tid) throw new Error('mailDrafts: 답장 초안은 thread_id 가 있어야 한다(새 메일 초안은 *ComposeDraft 함수)');
  return tid;
}

// ── 답장 초안 (스레드당 하나) ──────────────────────────────

/** 본인 답장 초안 1건(없으면 null) */
async function findDraft({ businessId, userId, threadId }) {
  return EmailDraft.findOne({ where: { business_id: businessId, user_id: userId, thread_id: replyThread(threadId) } });
}

/** upsert — 있으면 fields 로 덮고, 없으면 만든다. createdVia 는 만들 때만 적는다. @returns {Promise<EmailDraft>} */
async function upsertDraft({ businessId, userId, threadId, fields, createdVia = null }) {
  const tid = replyThread(threadId);
  const [draft, created] = await EmailDraft.findOrCreate({
    where: { business_id: businessId, user_id: userId, thread_id: tid },
    defaults: { business_id: businessId, user_id: userId, thread_id: tid, ...fields, created_via: createdVia },
  });
  if (!created) await draft.update(fields);
  return draft;
}

/** 초안 본문이 «비어 있는가» — 태그·공백·&nbsp; 만 있으면 빈 것(답장 폼이 빈 에디터를 <p></p> 로 저장한다). */
function isBlankHtml(html) {
  if (html == null) return true;
  return !String(html).replace(/<[^>]*>/g, '').replace(/&nbsp;| /g, ' ').trim();
}

/** 본인 답장 초안 지우기 — 발송한 초안 정리(AI 답장 보내기 뒤 · 화면은 DELETE /email-drafts?thread_id=). @returns {Promise<number>} */
async function deleteDraft({ businessId, userId, threadId }) {
  return EmailDraft.destroy({ where: { business_id: businessId, user_id: userId, thread_id: replyThread(threadId) } });
}

// ── 새 메일 초안 (여러 개) ──────────────────────────────────

const LEGACY_KEY = 'legacy';       // 옛 화면(/email-drafts, thread_id 없음)이 쓰는 고정 한 칸 — 서버 전용 이름
const HUMAN_DRAFT_MAX = 100;       // 사람이 만든 것
const AGENT_DRAFT_MAX = 30;        // AI 가 만든 것 — 따로 센다(AI 초안이 쌓여도 사람의 자동저장은 막히지 않는다)
const LOCK_STALE_MIN = 15;         // 발송 잠금이 이보다 오래 남으면 «발송 확인 안 됨» — nodemailer 기본 대기(연결 2분 + 인사 30초 + 소켓 10분)보다 길게
const REF_KEY_RE = /^k-[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STALE = `sending_at < NOW() - INTERVAL ${LOCK_STALE_MIN} MINUTE`;

/** 화면이 부르는 초안 이름 → { id } | { key } | null(형식 틀림). 'legacy' 는 받지 않는다. */
function parseDraftRef(ref) {
  const s = String(ref == null ? '' : ref).trim();
  if (/^[1-9]\d{0,9}$/.test(s)) return { id: Number(s) };
  if (REF_KEY_RE.test(s)) return { key: s.toLowerCase() };
  return null;
}
const scopeOf = ({ businessId, userId }) => ({ business_id: businessId, user_id: userId, thread_id: null });
const refWhere = (o, ref) => ({ ...scopeOf(o), ...(ref.id ? { id: ref.id } : { client_key: ref.key }) });
const LOCK_ATTRS = [
  [sequelize.literal('sending_at IS NOT NULL'), 'is_sending'],
  [sequelize.literal(`COALESCE(${STALE}, 0)`), 'is_stuck'],
];
const lockOf = (d) => (!Number(d.get('is_sending')) ? null : Number(d.get('is_stuck')) ? 'stuck' : 'sending');

/** 아무것도 안 적힌 초안인가 — 그림만 있는 본문은 빈 것이 아니다 */
function isEmptyComposeDraft(d) {
  const has = (v) => Array.isArray(v) && v.length > 0;
  return isBlankHtml(d.body_html) && !/<img/i.test(String(d.body_html || '')) && !String(d.subject || '').trim()
    && !has(d.to_emails) && !has(d.cc_emails) && !has(d.bcc_emails) && !has(d.attachment_file_ids);
}

/** 새 메일 초안 1건 — ref {id}|{key}. 돌려준 행의 lock = null | 'sending' | 'stuck' */
async function getComposeDraft(o, ref) {
  const d = await EmailDraft.findOne({ where: refWhere(o, ref), attributes: { include: LOCK_ATTRS } });
  if (d) d.lock = lockOf(d);
  return d;
}

/**
 * 새 메일 초안 목록(고친 순) — 빈 것은 빼고, 하루 지난 빈 행은 치운다.
 *   본문은 앞부분만 읽는다(본문에 박힌 그림이 크다).
 */
async function listComposeDrafts(o) {
  const rows = await EmailDraft.findAll({
    where: scopeOf(o),
    attributes: ['id', 'account_id', 'to_emails', 'cc_emails', 'bcc_emails', 'subject', 'attachment_file_ids', 'created_via', 'updated_at', 'sending_at',
      [sequelize.fn('LEFT', sequelize.col('body_html'), 4000), 'body_html'], ...LOCK_ATTRS],
    order: [['updated_at', 'DESC'], ['id', 'DESC']],
    limit: HUMAN_DRAFT_MAX * 2 + AGENT_DRAFT_MAX,
  });
  const empties = rows.filter(isEmptyComposeDraft);
  const old = empties.filter((d) => !d.sending_at && Date.now() - new Date(d.get('updated_at')).getTime() > 24 * 3600 * 1000).map((d) => d.id);
  if (old.length) {
    await EmailDraft.destroy({ where: { ...scopeOf(o), id: old, sending_at: null, updated_at: { [Op.lt]: new Date(Date.now() - 24 * 3600 * 1000) } } });
  }
  return rows.filter((d) => !empties.includes(d)).map((d) => { d.lock = lockOf(d); return d; });
}

/** 새 행 만들기 — createdVia 가 있으면 AI 몫(30), 없으면 사람 몫(100). 반환 { ok, draft } | { ok:false, code, http } */
async function createComposeDraft(o, { fields, createdVia = null, clientKey = null }) {
  const mine = (await listComposeDrafts(o)).filter((d) => !!d.created_via === !!createdVia).length;
  if (mine >= (createdVia ? AGENT_DRAFT_MAX : HUMAN_DRAFT_MAX)) return { ok: false, code: 'too_many_drafts', http: 409 };
  const draft = await EmailDraft.create({ ...scopeOf(o), ...fields, created_via: createdVia, client_key: clientKey });
  return { ok: true, draft };
}

/**
 * 사람의 자동저장 — ref {id} 는 있을 때만 고친다(없으면 draft_gone: 보낸 초안이 되살아나지 않는다), {key} 는 없으면 만든다.
 *   보내는 중이면 draft_sending. 잠금이 오래 남은 것은 사람이 저장하는 순간 넘겨받는다(잠금 해제).
 */
async function saveComposeDraft(o, ref, fields) {
  if (ref.key) {
    const found = await EmailDraft.findOne({ where: refWhere(o, ref), attributes: ['id'] });
    if (!found) {
      try { return await createComposeDraft(o, { fields, clientKey: ref.key }); }
      catch (e) { if (e.name !== 'SequelizeUniqueConstraintError') throw e; }   // 자동저장과 창 닫기 저장이 겹쳤다 — 아래에서 고친다
    }
  }
  // 한 문장으로 — 읽고 쓰는 사이에 AI 발송이 잠그면 보내는 중인 초안을 고치게 된다
  const [n] = await EmailDraft.update({ ...fields, sending_at: null }, {
    where: { ...refWhere(o, ref), [Op.or]: [{ sending_at: null }, sequelize.literal(STALE)] },
  });
  const draft = await getComposeDraft(o, ref);
  if (!draft) return { ok: false, code: 'draft_gone', http: 404 };
  if (!n && draft.lock) return { ok: false, code: 'draft_sending', http: 409 };
  return { ok: true, draft };
}

/** 사람이 지우기 — 그 하나만. 보내는 중이면 거절, 이미 없으면 0. */
async function deleteComposeDraft(o, ref) {
  const n = await EmailDraft.destroy({ where: { ...refWhere(o, ref), [Op.or]: [{ sending_at: null }, sequelize.literal(STALE)] } });
  if (!n && await getComposeDraft(o, ref)) return { ok: false, code: 'draft_sending', http: 409 };
  return { ok: true, deleted: n };
}

/**
 * 발송 잠금 — 초안 하나는 한 번만 나간다. 화면 [보내기] 와 AI send_mail_draft 가 같이 쓴다.
 *   fn(draft) 은 잠근 뒤 다시 읽은 행을 받는다(key 인데 행이 없으면 null = 저장된 적 없는 폼).
 *   { ok:true }  → 그 id 만 지운다(못 지우면 잠금을 남긴다 — 풀어 두면 또 나간다)
 *   { ok:false } → 안 나갔다. 잠금을 푼다
 *   예외         → 나갔는지 모른다. 잠금을 남긴다(사람이 보낸메일함을 보고 정한다)
 *   ★ 잠금·해제는 updated_at 을 건드리지 않는다 — draft_version 이 그 값을 본다.
 */
async function withSendLock(o, ref, { human = false }, fn) {
  const row = await EmailDraft.findOne({ where: refWhere(o, ref), attributes: ['id'] });
  if (!row) return ref.key ? fn(null) : { ok: false, code: 'draft_gone', http: 409 };
  const run = async (sql, replacements) => {
    const [, meta] = await sequelize.query(sql, { replacements });
    return Number(meta && meta.affectedRows) || 0;
  };
  const claimed = await run(
    `UPDATE email_drafts SET sending_at = NOW() WHERE id = ? AND business_id = ? AND user_id = ? AND thread_id IS NULL AND (sending_at IS NULL${human ? ` OR ${STALE}` : ''})`,
    [row.id, o.businessId, o.userId],
  );
  if (!claimed) {
    const now = await getComposeDraft(o, { id: row.id });
    if (!now) return { ok: false, code: 'draft_gone', http: 409 };
    return { ok: false, code: now.lock === 'stuck' ? 'draft_send_unconfirmed' : 'draft_sending', http: 409 };
  }
  const draft = await getComposeDraft(o, { id: row.id });
  if (!draft) return { ok: false, code: 'draft_gone', http: 409 };
  const r = await fn(draft);
  if (!r || !r.ok) {
    await run('UPDATE email_drafts SET sending_at = NULL WHERE id = ?', [row.id]);
    return r;
  }
  for (let i = 0; ; i++) {
    try { await EmailDraft.destroy({ where: { ...scopeOf(o), id: row.id } }); break; }
    catch (e) {
      if (i < 1) continue;
      console.error('[mailDrafts] 보낸 초안을 못 지움 — 잠금을 남긴다', row.id, e.message);
      break;
    }
  }
  return r;
}

module.exports = {
  draftThreadKey, findDraft, upsertDraft, isBlankHtml, deleteDraft,
  LEGACY_KEY, HUMAN_DRAFT_MAX, AGENT_DRAFT_MAX, LOCK_STALE_MIN, parseDraftRef, isEmptyComposeDraft,
  getComposeDraft, listComposeDrafts, createComposeDraft, saveComposeDraft, deleteComposeDraft, withSendLock,
};
