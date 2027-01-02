// «자동 메일» 화면의 목록 한 판 — 고객에게 자동으로 나가는 메일 전부 (docs/PAYMENT_AUTO_MAIL_DESIGN.md §5)
//   화면 문구(이름·언제 나가는지)는 key 로 i18n 에서 찾는다. 여기는 사실(켜짐·마지막·다음)만 준다.
const { Op, fn, col } = require('sequelize');
const { EmailLog, Project, ClientSubscription, Client, Invoice, DunningSend, AutoMailDeferral, AutoMailTemplate, EmailAccount, MailAutoAck } = require('../models');
const C = require('./autoMailCopy');
const R = require('./autoDunningRules');
const H = require('./payHoliday');
const { ymd, addDaysStr } = require('../utils/datetime');
const { recipientOf } = require('./invoiceRecipient');

const iso = (d) => (d ? new Date(d).toISOString() : null);

async function lastByTemplate(businessId, where) {
  const r = await EmailLog.findOne({ where: { business_id: businessId, status: 'sent', ...where }, attributes: [[fn('MAX', col('created_at')), 'at']], raw: true });
  return iso(r && r.at);
}

/** 정기청구(프로젝트 월정액 + 고객 구독) — 켜진 수와 다음 나갈 시각 */
async function recurringState(businessId, biz) {
  const [projects, subs, waiting] = await Promise.all([
    Project.findAll({ where: { business_id: businessId, status: 'active', billing_type: 'subscription', auto_invoice_enabled: true, auto_invoice_mode: 'auto', paused_at: null, monthly_fee: { [Op.gt]: 0 } }, attributes: ['id', 'invoice_billing_day', 'last_auto_invoice_at'] }),
    ClientSubscription.findAll({ where: { business_id: businessId, status: 'active', auto_mode: 'auto' }, attributes: ['id', 'next_billing_at'] }),
    AutoMailDeferral.findAll({ where: { business_id: businessId, status: 'pending', kind: { [Op.in]: ['project_invoice', 'client_subscription'] } }, attributes: ['send_at'] }),
  ]);
  const today = H.localDay(biz);
  const days = subs.map((s) => ymd(s.next_billing_at)).filter((d) => d && d >= today);
  for (const p of projects) {
    if (!p.invoice_billing_day) continue;
    for (let d = today, i = 0; i < 62; i += 1, d = addDaysStr(d, 1)) {
      const [y, m, dd] = d.split('-').map(Number);
      const last = p.last_auto_invoice_at ? new Date(p.last_auto_invoice_at).toISOString().slice(0, 7) : '';
      if (dd === Math.min(p.invoice_billing_day, new Date(Date.UTC(y, m, 0)).getUTCDate()) && d.slice(0, 7) !== last) { days.push(d); break; }
    }
  }
  const next = days.length ? H.atNine(biz, await H.nextOpenDay(biz, days.sort()[0])) : null;
  const all = [next, ...waiting.map((w) => new Date(w.send_at))].filter(Boolean).sort((a, b) => a - b);
  return { count: projects.length + subs.length, next_at: iso(all[0]) };
}

async function listFor(businessId) {
  const biz = await H.loadBiz(businessId);
  const [settings, overrides, edited, planned, stepLast, rec] = await Promise.all([
    R.settingsOf(businessId), R.overridesOf(businessId),
    AutoMailTemplate.findAll({ where: { business_id: businessId }, attributes: ['kind', 'lang'], raw: true }),
    DunningSend.findAll({ where: { business_id: businessId, status: 'planned' }, attributes: ['step', 'send_at'], raw: true }),
    DunningSend.findAll({ where: { business_id: businessId, status: 'sent' }, attributes: ['step', [fn('MAX', col('sent_at')), 'at']], group: ['step'], raw: true }),
    recurringState(businessId, biz),
  ]);
  const [lastInvoice, lastIssued, lastCorrected, lastBooking, lastInquiry, lastGuest, acks, lastAck] = await Promise.all([
    lastByTemplate(businessId, { template: 'invoice' }), lastByTemplate(businessId, { template: 'receipt_issued' }), lastByTemplate(businessId, { template: 'receipt_correction' }),
    lastByTemplate(businessId, { template: { [Op.like]: 'guest_booking_%' } }), lastByTemplate(businessId, { template: 'workspace_inquiry_ack' }), lastByTemplate(businessId, { template: 'guest_reply_notify' }),
    EmailAccount.count({ where: { business_id: businessId, is_active: true, auto_ack_enabled: true } }),
    MailAutoAck.findOne({ where: { business_id: businessId, status: 'sent' }, attributes: [[fn('MAX', col('sent_at')), 'at']], raw: true }),
  ]);
  const langs = (kind) => edited.filter((e) => e.kind === kind).map((e) => e.lang);
  const row = (key, kind, state, extra = {}) => ({ key, template_kind: kind, edited_langs: kind ? langs(kind) : [], state, last_at: null, next_at: null, ...extra });
  const someOn = overrides.some((o) => o.mode === 'on');
  const dunning = [0, 1, 2].map((i) => {
    const mine = planned.filter((p) => (i === 2 ? p.step >= 3 : p.step === i + 1)).map((p) => new Date(p.send_at)).sort((a, b) => a - b);
    const lasts = stepLast.filter((s) => (i === 2 ? s.step >= 3 : s.step === i + 1)).map((s) => new Date(s.at)).sort((a, b) => b - a);
    const active = settings.dunning_max > i;
    return row(`dunning_${i + 1}`, `dunning_${i + 1}`, active && settings.dunning_enabled ? 'on' : active && someOn ? 'some' : 'off', {
      days: active ? (settings.dunning_steps[i] || null) : null, last_at: iso(lasts[0]), next_at: iso(mine[0]),
    });
  });
  const cc = H.countryOf(biz);
  return {
    settings: { ...settings, timezone: biz.timezone, country: cc, country_from: cc ? (cc === biz.holiday_country ? 'holiday' : cc === biz.tax_country ? 'tax' : 'timezone') : null },
    items: [
      row('invoice', 'invoice', 'always', { last_at: lastInvoice }),
      row('recurring', 'invoice', rec.count ? 'on' : 'off', { count: rec.count, next_at: rec.next_at }),
      row('reminder_before', 'reminder_before', 'manual'),
      ...dunning,
      row('receipt_tax', 'receipt_tax', 'always', { last_at: lastIssued }),
      row('receipt_cash', 'receipt_cash', 'always', { last_at: lastIssued }),
      row('correction_tax', 'correction_tax', 'always', { last_at: lastCorrected }),
      row('correction_cancel', 'correction_cancel', 'always', { last_at: lastCorrected }),
      row('correction_cash', 'correction_cash', 'always', { last_at: lastCorrected }),
      row('booking', null, 'elsewhere', { last_at: lastBooking }),
      row('inquiry_ack', null, 'elsewhere', { last_at: lastInquiry }),
      row('mail_ack', null, acks ? 'on' : 'off', { count: acks, last_at: iso(lastAck && lastAck.at) }),
      row('guest_reply', null, 'always', { last_at: lastGuest }),
    ],
  };
}

const clientName = (inv) => recipientOf(inv, inv.Client || null).name || '';

/** 앞으로 나갈 독촉·멈춘 독촉·공휴일에 미뤄진 발행 */
async function upcoming(businessId) {
  const [sends, waits] = await Promise.all([
    DunningSend.findAll({ where: { business_id: businessId, status: { [Op.in]: ['planned', 'held'] } }, order: [['send_at', 'ASC'], ['id', 'ASC']], limit: 200 }),
    AutoMailDeferral.findAll({ where: { business_id: businessId, status: 'pending' }, order: [['send_at', 'ASC']], limit: 200 }),
  ]);
  const invs = new Map((sends.length ? await Invoice.findAll({ where: { id: { [Op.in]: sends.map((s) => s.invoice_id) }, business_id: businessId }, include: [{ model: Client }] }) : []).map((i) => [i.id, i]));
  const ids = (k) => waits.filter((w) => w.kind === k).map((w) => w.ref_id);
  const [ps, ss] = await Promise.all([
    ids('project_invoice').length ? Project.findAll({ where: { id: { [Op.in]: ids('project_invoice') }, business_id: businessId }, attributes: ['id', 'name'] }) : [],
    ids('client_subscription').length ? ClientSubscription.findAll({ where: { id: { [Op.in]: ids('client_subscription') }, business_id: businessId }, attributes: ['id', 'plan_name'] }) : [],
  ]);
  const nameOf = (w) => (w.kind === 'project_invoice' ? (ps.find((p) => p.id === w.ref_id) || {}).name : (ss.find((s) => s.id === w.ref_id) || {}).plan_name) || '';
  return {
    dunning: sends.filter((s) => invs.has(s.invoice_id)).map((s) => {
      const inv = invs.get(s.invoice_id);
      return { id: s.id, invoice_id: inv.id, invoice_number: inv.invoice_number, title: inv.title, client_name: clientName(inv), due_date: ymd(s.due_date), step: s.step, status: s.status, reason: s.reason, send_at: iso(s.send_at), noticed: !!s.notice_at };
    }),
    deferred: waits.filter((w) => w.kind !== 'trial_expired').map((w) => ({ id: w.id, kind: w.kind, ref_id: w.ref_id, name: nameOf(w), original_date: ymd(w.original_date), send_at: iso(w.send_at) })),
  };
}

/** 켜기 전 확인 창 — 누구에게 · 언제 · 어떤 글이 나가나 */
async function enablePreview(businessId, { scope = 'workspace', refId = null } = {}) {
  const biz = await H.loadBiz(businessId);
  const settings = await R.settingsOf(businessId);
  const { mailTargetsOf } = require('./invoiceRecipient');
  const { invoiceLangOf } = require('./invoiceLang');
  const { InvoiceInstallment } = require('../models');
  const where = { business_id: businessId, status: { [Op.in]: R.SEND_STATUSES }, client_id: { [Op.ne]: null } };
  if (scope === 'invoice') where.id = refId;
  if (scope === 'client') where.client_id = refId;
  const invoices = await Invoice.findAll({ where, include: [{ model: Client }, { model: InvoiceInstallment, as: 'installments', separate: true }], order: [['id', 'DESC']], limit: 500 });
  const overrides = await R.overridesOf(businessId);
  const targets = new Map();
  let count = 0; let external = 0; let noAddress = 0; let lang = null;
  for (const inv of invoices) {
    if (scope === 'workspace' && overrides.some((o) => o.mode === 'off' && ((o.scope === 'invoice' && o.ref_id === inv.id) || (o.scope === 'client' && o.ref_id === inv.client_id)))) continue;
    if (!R.dunnableUnits(inv, inv.installments || []).length) { if (inv.card_pay_url || (inv.installments || []).some((i) => i.card_pay_url)) external += 1; continue; }
    const t = await mailTargetsOf(inv);
    if (!t.to) { noAddress += 1; continue; }
    count += 1;
    lang = lang || await invoiceLangOf(inv);
    const key = t.to.toLowerCase();
    if (!targets.has(key)) targets.set(key, { name: clientName(inv), to: t.to, cc: t.cc, invoices: 0 });
    targets.get(key).invoices += 1;
  }
  // 등록 고객만 켜는데 열린 청구서가 없을 때도 «누구에게» 는 보여 준다
  if (scope === 'client' && !targets.size) {
    const c = await Client.findOne({ where: { id: refId, business_id: businessId } });
    const t = await mailTargetsOf({ client_id: refId, business_id: businessId });
    if (t.to) targets.set(t.to, { name: recipientOf({}, c).name || '', to: t.to, cc: t.cc, invoices: 0 });
    lang = await invoiceLangOf({ client_id: refId, business_id: businessId });
  }
  const sender = await require('./workspaceSender').loadWorkspaceSender(businessId);
  const { storedCopy } = require('./autoMailTemplates');
  const L = lang || 'ko';
  const copies = [];
  for (let i = 1; i <= Math.min(3, settings.dunning_max); i += 1) copies.push({ kind: `dunning_${i}`, ...(await storedCopy(businessId, `dunning_${i}`, L) || C.defaultCopy(`dunning_${i}`, L, { hasReply: !!sender.replyTo })) });
  const list = [...targets.values()];
  return {
    scope, lang: L, steps: settings.dunning_steps.slice(0, settings.dunning_max), max: settings.dunning_max, invoice_count: count,
    recipients: list.slice(0, 20), recipient_count: list.length, external_card_count: external, no_address_count: noAddress,
    from_name: sender.fromName || null, reply_to: sender.replyTo || null, copies,
    token_labels: Object.fromEntries(C.tokensOf('dunning_1').map((k) => [k, C.TOKENS[k]])),
  };
}

module.exports = { listFor, upcoming, enablePreview };
