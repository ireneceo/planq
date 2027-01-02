// 자동 독촉 — «언제 나가나» 와 «지금 보내도 되나» (docs/PAYMENT_AUTO_MAIL_DESIGN.md §3·§7)
//   이미 낸 고객을 재촉하는 것이 가장 나쁜 사고다 → 모르면 보내지 않는다(held).
const { Op, QueryTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const { AutoMailSetting, AutoDunningOverride, DunningHold, Client } = require('../models');
const { ymd, addDaysStr, startOfDayInTz } = require('../utils/datetime');
const { openDueUnits } = require('./invoiceOverdue');
const { localDay, nextOpenDay, atNine } = require('./payHoliday');

const DEFAULT_STEPS = [1, 7, 14];
const SEND_STATUSES = ['sent', 'partially_paid', 'overdue'];
const MAX_TIMES = 5;

/** 저장값 정리 — 1~90 사이 오름차순, 최대 5단계 */
function normalizeSteps(v) {
  const arr = Array.isArray(v) ? v.map(Number) : [];
  const ok = arr.length >= 1 && arr.length <= MAX_TIMES && arr.every((n, i) => Number.isInteger(n) && n >= 1 && n <= 90 && (i === 0 || n > arr[i - 1]));
  return ok ? arr : null;
}

async function settingsOf(businessId) {
  const s = await AutoMailSetting.findByPk(businessId);
  return {
    holiday_pause: !s || s.holiday_pause !== false,
    dunning_enabled: !!(s && s.dunning_enabled),
    dunning_enabled_at: (s && s.dunning_enabled_at) || null,
    dunning_steps: normalizeSteps(s && s.dunning_steps) || DEFAULT_STEPS,
    dunning_max: Math.min(MAX_TIMES, Math.max(1, Number(s && s.dunning_max) || 3)),
  };
}

/** 켬 판정 — 청구서 > 고객 > 워크스페이스. → { on, from, since } */
function judge(settings, overrides, invoice) {
  const find = (scope, id) => (id ? overrides.find((o) => o.scope === scope && Number(o.ref_id) === Number(id)) : null);
  const o = find('invoice', invoice.id) || find('client', invoice.client_id);
  if (o) return { on: o.mode === 'on', from: o.scope, since: o.enabled_at };
  return { on: settings.dunning_enabled, from: 'workspace', since: settings.dunning_enabled_at };
}

const overridesOf = (businessId) => AutoDunningOverride.findAll({ where: { business_id: businessId }, raw: true });

const offsetAt = (steps, i) => {
  if (i < steps.length) return steps[i];
  const gap = steps.length > 1 ? steps[steps.length - 1] - steps[steps.length - 2] : 7;
  return steps[steps.length - 1] + (i - steps.length + 1) * gap;
};
// 수동 독촉을 누르면 그날부터 한 칸 간격을 다시 센다
const gapAt = (steps, i) => (i > 0 ? offsetAt(steps, i) - offsetAt(steps, i - 1) : offsetAt(steps, 1) - offsetAt(steps, 0));

const unitKey = (u) => (u.installment_id ? `inst:${u.installment_id}` : 'inv');
const DONE = ['sent', 'unknown', 'excluded', 'failed'];      // 자리를 쓴 단계
const MAILED = ['sent', 'unknown'];                          // 고객이 받았을 수 있는 단계

/**
 * 한 기한의 다음 독촉 → { step, day, stage } 또는 null(더 없음)
 *   rows = 그 (청구서·회차·기한) 의 장부. 장부가 생기기 전 수동 독촉은 meta 로 센다.
 */
async function nextStep({ biz, settings, since, unit, rows, meta, pause = null }) {
  if (rows.some((r) => r.status === 'skipped')) return null;   // 고객이 입금했다고 알림 — 사람이 본다
  const last = meta.last_reminder_at ? new Date(meta.last_reminder_at) : null;
  const lastDay = last && !Number.isNaN(last.getTime()) ? localDay(biz, last) : null;
  const old = !rows.some((r) => MAILED.includes(r.status)) && lastDay && lastDay > unit.due ? Number(meta.reminder_count) || 0 : 0;
  const mailed = rows.filter((r) => MAILED.includes(r.status)).length + old;
  if (mailed >= settings.dunning_max) return null;
  const sinceDay = since ? localDay(biz, new Date(since)) : localDay(biz);
  // 켜기 전에 지나간 차례는 자리를 쓴 것으로 친다 — 켠 뒤 쓴 차례는 그 다음 자리부터(뒤로 밀려 하나 더 나가지 않게)
  const steps = settings.dunning_steps;
  let passed = 0;
  while (passed < settings.dunning_max && addDaysStr(unit.due, offsetAt(steps, passed)) < sinceDay) passed += 1;
  const done = rows.filter((r) => DONE.includes(r.status));
  const after = done.filter((r) => localDay(biz, new Date(r.sent_at || r.send_at || r.updated_at)) >= sinceDay).length;
  const used = Math.max(done.length + old, passed + after);
  for (let i = used; i < settings.dunning_max; i += 1) {
    let day = addDaysStr(unit.due, offsetAt(settings.dunning_steps, i));
    if (lastDay) { const after = addDaysStr(lastDay, gapAt(settings.dunning_steps, i)); if (after > day) day = after; }
    if (day < sinceDay) continue;   // 켜기 전에 지나간 차례는 보내지 않는다 — 켠 날 밀린 독촉이 쏟아지지 않게
    day = await nextOpenDay(biz, day, { pause });
    return { step: Math.max(0, ...rows.filter((r) => DONE.includes(r.status)).map((r) => r.step)) + 1, day, send_at: atNine(biz, day), stage: Math.min(3, mailed + 1) };
  }
  return null;
}

/** 이 청구서에서 자동 독촉을 걸 수 있는 기한들. 외부 카드 결제 링크가 붙은 것은 결과를 우리가 모르므로 뺀다. */
function dunnableUnits(invoice, installments) {
  if (!SEND_STATUSES.includes(invoice.status) || !invoice.client_id || invoice.card_pay_url) return [];
  return openDueUnits(invoice, installments)
    .filter((u) => u.due && u.amount > 0 && !(installments.find((i) => i.id === u.installment_id) || {}).card_pay_url);
}

// ── 보내기 직전 확인 ──

/** 고객이 «입금했어요» 를 눌렀나 — 분할에서 회차 없이 누른 것은 그 뒤 낸 회차가 있으면 지난 일로 본다 */
function customerNotified(invoice, installments, unit) {
  const inst = installments.find((i) => i.id === unit.installment_id);
  if (inst && inst.notify_paid_at) return true;
  if (!invoice.notify_paid_at) return false;
  const at = new Date(invoice.notify_paid_at).getTime();
  return !installments.some((i) => i.status === 'paid' && new Date(i.marked_at || i.paid_at || 0).getTime() > at);
}

async function cardState(invoice, inst) {
  const sid = (inst && inst.stripe_session_id) || invoice.stripe_session_id;
  if (!sid) return null;
  try {
    const stripe = await require('./stripeService').getStripeForMerchant('workspace', invoice.business_id);
    const s = await stripe.checkout.sessions.retrieve(sid);
    return s && s.status === 'expired' ? null : 'card_in_progress';
  } catch (e) { console.warn('[autoDunning] card state', invoice.id, e.message); return 'card_unknown'; }
}

/** 마지막 독촉(없으면 기한) 뒤 그 고객에게서 온 사람 메일·대화가 있나. 자동 회신·대량 메일은 세지 않는다. */
async function customerReplied(invoice, biz, unit, meta, okAt) {
  const base = meta.last_reminder_at ? new Date(meta.last_reminder_at) : startOfDayInTz(unit.due, biz.timezone || 'Asia/Seoul');
  const since = okAt && new Date(okAt) > base ? new Date(okAt) : base;
  const c = await Client.findOne({ where: { id: invoice.client_id, business_id: invoice.business_id }, paranoid: false });
  if (!c) return false;
  const addrs = [...new Set([c.invite_email, c.billing_contact_email, c.tax_invoice_email, ...(Array.isArray(c.email_aliases) ? c.email_aliases : []), ...(Array.isArray(c.invoice_cc_emails) ? c.invoice_cc_emails : [])]
    .filter((a) => typeof a === 'string' && a.includes('@')).map((a) => a.trim().toLowerCase()))];
  const mails = await sequelize.query(
    `SELECT m.triage_headers AS h, m.from_email AS f, m.subject AS s FROM email_messages m JOIN email_threads t ON t.id = m.thread_id
      WHERE m.business_id = :b AND m.direction = 'inbound' AND GREATEST(m.sent_at, m.created_at) > :since
        AND (t.client_id = :c ${addrs.length ? 'OR LOWER(m.from_email) IN (:addrs)' : ''}) ORDER BY m.id DESC LIMIT 50`,
    { replacements: { b: invoice.business_id, c: c.id, since, addrs }, type: QueryTypes.SELECT });
  const T = require('./emailTriage');
  const auto = (m) => {
    const h = (typeof m.h === 'string' ? JSON.parse(m.h || '{}') : m.h) || {};
    const sub = String(h['auto-submitted'] || '').toLowerCase();
    return (sub && sub !== 'no') || h['x-autoreply'] || h['x-autorespond'] || h['list-id'] || h['list-unsubscribe']
      || /\b(bulk|junk|list|auto_reply)\b/i.test(String(h.precedence || '')) || T.isBounce(m.f, m.s);
  };
  if (mails.some((m) => !auto(m))) return true;
  const [chat] = await sequelize.query(
    `SELECT m.id FROM messages m JOIN conversations v ON v.id = m.conversation_id
      WHERE v.business_id = :b AND m.created_at > :since AND m.is_ai = 0 AND m.kind <> 'system'
        AND (v.client_id = :c ${c.user_id ? 'OR m.sender_id = :u' : ''})
        AND m.sender_id NOT IN (SELECT bm.user_id FROM business_members bm WHERE bm.business_id = :b AND bm.removed_at IS NULL AND bm.user_id IS NOT NULL) LIMIT 1`,
    { replacements: { b: invoice.business_id, c: c.id, u: c.user_id, since }, type: QueryTypes.SELECT });
  return !!chat;
}

/** 지금 보내도 되나 → null(됨) 또는 { status, reason }. invoice·installments 는 방금 읽은 것이어야 한다. */
async function blockOf({ invoice, installments, unit, biz, meta, now = new Date() }) {
  if (customerNotified(invoice, installments, unit)) return { status: 'skipped', reason: 'customer_notified' };
  if (invoice.installment_mode !== 'split' && Number(invoice.paid_amount || 0) > 0) return { status: 'skipped', reason: 'partly_paid' };
  const hold = await DunningHold.findByPk(invoice.id);
  if (hold && hold.bank_until && new Date(hold.bank_until) > now) return { status: 'held', reason: 'bank_match' };
  const card = await cardState(invoice, installments.find((i) => i.id === unit.installment_id));
  if (card) return { status: 'held', reason: card };
  if (!(await require('./invoiceRecipient').mailTargetsOf(invoice)).to) return { status: 'held', reason: 'no_recipient' };
  if (await customerReplied(invoice, biz, unit, meta, hold && hold.reply_ok_at)) return { status: 'held', reason: 'customer_reply' };
  return null;
}

/** 통장 대조에서 후보로 나온 청구서 — 7일 동안 자동 독촉을 멈춘다. 번호와 기한만 적는다(통장 내용은 저장하지 않는다). */
async function holdForBank(businessId, invoiceIds, now = new Date()) {
  for (const id of [...new Set(invoiceIds)]) await DunningHold.upsert({ invoice_id: id, business_id: businessId, bank_until: new Date(now.getTime() + 7 * 86400000) });
}

module.exports = {
  Op, DEFAULT_STEPS, MAX_TIMES, SEND_STATUSES, DONE, MAILED, ymd,
  normalizeSteps, settingsOf, overridesOf, judge, nextStep, dunnableUnits, unitKey, blockOf, holdForBank,
};
