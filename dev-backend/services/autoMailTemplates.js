// 워크스페이스가 고친 메일 글 — 읽기·저장·되돌리기·미리보기·시험 발송 (docs/PAYMENT_AUTO_MAIL_DESIGN.md §5)
//   고친 글이 없으면 null 을 돌려주고 메일은 기본 문구 그대로 나간다.
const { AutoMailTemplate, AutoMailTemplateLog, User, Business } = require('../models');
const { sequelize } = require('../config/database');
const C = require('./autoMailCopy');

const FIELDS = ['subject', 'heading', 'intro', 'outro'];
const pick = (r) => Object.fromEntries(FIELDS.map((f) => [f, r[f] || '']));
const langOf = (l) => (String(l || '').startsWith('en') ? 'en' : 'ko');

async function storedCopy(businessId, kind, lang) {
  if (!businessId) return null;
  const r = await AutoMailTemplate.findOne({ where: { business_id: businessId, kind, lang: langOf(lang) } });
  return r ? pick(r) : null;
}

/** 청구서·증빙 메일이 부른다 — 고친 글이 있으면 칸까지 채운 글, 없으면 null */
async function resolvedCustom(kind, { businessId, invoiceId, L, title, number, company, amount = '', due = null }) {
  const copy = await storedCopy(businessId, kind, L);
  if (!copy) return null;
  let client = '';
  if (FIELDS.some((f) => copy[f].includes('{client}')) && invoiceId) {
    const { Invoice, Client } = require('../models');
    const inv = await Invoice.findOne({ where: { id: invoiceId, business_id: businessId } });
    const cl = inv && inv.client_id ? await Client.findOne({ where: { id: inv.client_id, business_id: businessId }, paranoid: false }) : null;
    client = inv ? require('./invoiceRecipient').recipientOf(inv, cl).name || '' : '';
  }
  return C.resolveCopy(copy, { client, title, number, company, amount, due: due ? String(due).slice(0, 10) : '' }, L);
}

async function hasReplyOf(businessId) {
  return !!(await require('./workspaceSender').loadWorkspaceSender(businessId)).replyTo;
}

async function nameOf(businessId, userId) {
  if (!userId) return null;
  const u = await User.findByPk(userId, { attributes: ['id', 'name'] });
  return u ? (await require('./displayName').getMemberDisplayName(businessId, userId, u.name)).name : null;
}

/** 화면에는 칸을 사람 말로 보인다 — {company} → {회사}. 저장 때 normalizeCopy 가 되돌린다. */
const named = (copy, L) => Object.fromEntries(FIELDS.map((f) => [f, String(copy[f] || '').replace(/\{(\w+)\}/g, (m, k) => (C.TOKENS[k] ? `{${C.TOKENS[k][L]}}` : m))]));

/** 수정 창 한 판 — 지금 글·기본 글·넣을 수 있는 칸·고친 기록 */
async function view(businessId, kind, lang) {
  const L = langOf(lang);
  const [stored, logs, hasReply] = await Promise.all([
    storedCopy(businessId, kind, L),
    AutoMailTemplateLog.findAll({ where: { business_id: businessId, kind, lang: L }, order: [['id', 'DESC']], limit: 10 }),
    hasReplyOf(businessId),
  ]);
  const base = C.defaultCopy(kind, L, { hasReply });
  return {
    kind, lang: L, copy: named(stored || base, L), default_copy: named(base, L), edited: !!stored,
    tokens: C.tokensOf(kind).map((key) => ({ key, label: C.TOKENS[key][L] })), limits: C.LIMITS,
    logs: await Promise.all(logs.map(async (l) => ({ id: l.id, action: l.action, at: l.createdAt, user_name: await nameOf(businessId, l.user_id) }))),
  };
}

const same = (a, b) => FIELDS.every((f) => String(a[f] || '') === String(b[f] || ''));

async function save(businessId, kind, lang, input, userId) {
  const r = C.normalizeCopy(input, kind);
  if (r.error) return r;
  const L = langOf(lang);
  // 기본 글과 똑같으면 «고친 글» 로 남기지 않는다 — 기본 문구가 좋아지면 같이 좋아지게
  if (same(r.copy, C.defaultCopy(kind, L, { hasReply: await hasReplyOf(businessId) }))) { await reset(businessId, kind, L, userId); return r; }
  await sequelize.transaction(async (t) => {
    await AutoMailTemplate.upsert({ business_id: businessId, kind, lang: L, ...r.copy, updated_by: userId }, { transaction: t });
    await AutoMailTemplateLog.create({ business_id: businessId, kind, lang: L, action: 'edit', copy_json: r.copy, user_id: userId }, { transaction: t });
  });
  return r;
}

async function reset(businessId, kind, lang, userId) {
  const L = langOf(lang);
  return sequelize.transaction(async (t) => {
    const n = await AutoMailTemplate.destroy({ where: { business_id: businessId, kind, lang: L }, transaction: t });
    if (n) await AutoMailTemplateLog.create({ business_id: businessId, kind, lang: L, action: 'reset', user_id: userId }, { transaction: t });
    return n > 0;
  });
}

// 미리보기·시험 발송에 넣는 보기 값 — 실제 고객 자료를 쓰지 않는다
const SAMPLE = {
  ko: { client: '홍길동', title: '1월 디자인 작업비', number: 'INV-2027-0001', receiptNo: '20270105-00000000-12345678' },
  en: { client: 'Alex Kim', title: 'January design work', number: 'INV-2027-0001', receiptNo: '20270105-00000000-12345678' },
};

/** 실제 발송과 같은 틀로 그린다 → { subject, html } */
async function preview(businessId, kind, lang, { copy: draft = null } = {}) {
  const L = langOf(lang);
  const M = require('./emailService');
  const H = M._mailLangTest;
  const S = SAMPLE[L];
  const biz = await Business.findByPk(businessId);
  const sender = require('./workspaceSender').workspaceSender(biz);
  const copy = draft || await storedCopy(businessId, kind, L);
  const { addDaysStr } = require('../utils/datetime');
  const { localDay } = require('./payHoliday');
  const currency = biz.default_currency || 'KRW';
  const total = currency === 'KRW' ? 1100000 : 1100;
  const before = kind === 'reminder_before' || kind === 'invoice';
  const due = addDaysStr(localDay(biz), before ? 7 : -1);
  const shareUrl = require('../utils/appUrl').appUrl();
  if (C.REMINDER_KINDS.includes(kind)) {
    return require('./invoiceReminderMail').buildReminder({
      lang: L, copy, invoiceNumber: S.number, title: S.title, clientName: S.client, total, currency, dueDate: due,
      daysOverdue: before ? 0 : 1, stage: Number(kind.split('_')[1]) || 1, shareUrl, ...sender,
    });
  }
  const t = copy ? C.resolveCopy(copy, { client: S.client, title: S.title, number: S.number, company: sender.workspaceName, due, amount: require('./money').formatMoney(total, currency, L) }, L) : null;
  const common = { lang: L, copy: t, invoiceNumber: S.number, title: S.title, workspaceName: sender.workspaceName, workspaceContact: M.contactOf(sender.replyTo), shareUrl };
  const T = M.INVOICE_MAIL_TEXT[L];
  const cash = kind.endsWith('_cash');
  if (kind === 'invoice') return { subject: t ? t.subject : T.invSubject(S.number, S.title), html: H.invoiceEmailHtml({ ...common, total, currency, dueDate: due, senderName: sender.workspaceName, workspaceName: '' }) };
  if (kind.startsWith('receipt_')) return { subject: t ? t.subject : T.rcptSubject(cash, S.number, S.title), html: H.receiptIssuedEmailHtml({ ...common, kind: cash ? 'cash' : 'tax', receiptNo: S.receiptNo, issuedAt: new Date() }) };
  return { subject: t ? t.subject : T.corrSubject(cash, S.number, S.title), html: H.receiptCorrectionEmailHtml({ ...common, kind: cash ? 'cash' : 'tax', reason: kind === 'correction_cancel' ? 'cancel' : 'amount_change', correctedNo: S.receiptNo, writtenAt: localDay(biz) }) };
}

/** 화면용 — 메일에 붙여 보내는 로고(cid)는 브라우저가 못 연다. 같은 그림을 글 안에 넣는다. */
async function previewForScreen(businessId, kind, lang, opts) {
  const r = await preview(businessId, kind, lang, opts);
  const M = require('./emailService');
  const logo = M.getLogoAttachment();
  if (!logo) return r;
  const src = `data:image/png;base64,${(await require('fs').promises.readFile(logo.path)).toString('base64')}`;
  return { subject: r.subject, html: r.html.split(`cid:${M.LOGO_CID}`).join(src) };
}

/** 누른 사람 본인 주소로만 나간다 — 받는 주소를 인자로 받지 않는다. */
async function sendTest(businessId, kind, lang, { copy, userId }) {
  const u = await User.findByPk(userId, { attributes: ['email'] });
  const { subject, html } = await preview(businessId, kind, lang, { copy });
  const s = await require('./workspaceSender').loadWorkspaceSender(businessId);
  const r = await require('./emailService').deliverInvoiceMail({
    to: u.email, subject: `${langOf(lang) === 'en' ? '[Test]' : '[시험]'} ${subject}`, html, fromName: s.fromName, replyTo: s.replyTo,
    template: 'auto_mail_test', businessId,
  });
  return { status: r.status, to: u.email };
}

module.exports = { storedCopy, resolvedCustom, view, save, reset, preview, previewForScreen, sendTest };
