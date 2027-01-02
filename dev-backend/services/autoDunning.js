// 자동 독촉 실행 — 계획(다음 차례 적기) → 전날 담당자 알림 → 그날 확인하고 발송 (docs/PAYMENT_AUTO_MAIL_DESIGN.md §3·§7)
//   장부 dunning_sends 한 줄 = 한 차례. 10분마다 돈다. 규칙은 services/autoDunningRules, 메일은 services/invoiceReminderSend.
// cronalive-exempt: 워크스페이스마다 workspaceAlive.aliveBusinessIds 로 거른다
const { Op } = require('sequelize');
const { Invoice, InvoiceInstallment, DunningSend, AutoMailSetting, AutoDunningOverride } = require('../models');
const R = require('./autoDunningRules');
const H = require('./payHoliday');
const { ymd, addDaysStr } = require('../utils/datetime');
const { installmentsOf, metaOf, deliverReminder, markReminder } = require('./invoiceReminderSend');
const { overdueDueDate } = require('./invoiceOverdue');
const { tr, CTA } = require('./notifyCopy');

let ioRef = null;
const setIo = (io) => { ioRef = io; };
const SENDING_MS = 15 * 60000;
const HELD_ASK_DAYS = 3;
const LIVE = ['planned', 'held'];
const plusDay = (biz, day) => H.nextOpenDay(biz, addDaysStr(day, 1));

const REASON = {
  customer_reply: tr('고객 답장이 와 있습니다. 내용을 확인해 주세요.', 'The client has replied. Please read it first.'),
  bank_match: tr('통장 대조에서 이 청구서로 보이는 입금이 나왔습니다.', 'A bank deposit that looks like this invoice was found.'),
  card_in_progress: tr('고객이 카드 결제 창을 열어 둔 상태입니다.', 'The client has a card payment page open.'),
  card_unknown: tr('카드 결제 상태를 확인하지 못했습니다.', 'The card payment status could not be checked.'),
  no_staff: tr('미리 알릴 담당자가 없습니다.', 'There is no one to notify first.'),
  no_recipient: tr('받는 메일 주소가 없습니다.', 'There is no recipient email address.'),
  customer_notified: tr('고객이 입금했다고 알려 왔습니다. 통장을 확인해 주세요.', 'The client says they have paid. Please check your bank account.'),
  partly_paid: tr('일부만 입금된 기록이 있습니다.', 'A partial payment is recorded.'),
  send_failed: tr('메일이 나가지 않았습니다.', 'The email could not be sent.'),
  unknown: tr('메일이 나갔는지 확인하지 못했습니다. 다시 보내지 않았습니다.', 'We could not confirm whether the email went out, so it was not sent again.'),
};

async function staffOf(invoice) { return require('./billingRecipients').resolveBillingRecipients(invoice); }

async function tellStaff(invoice, title, body) {
  const { userIds, workspaceName } = await staffOf(invoice);
  if (!userIds.length) return 0;
  await require('../routes/notifications').notifyMany({
    userIds, businessId: invoice.business_id, eventKind: 'invoice', title, body, workspaceName,
    link: `/bills?tab=invoices&invoice=${invoice.id}`, ctaLabel: CTA.viewInvoice, entityType: 'invoice', entityId: invoice.id,
  });
  return userIds.length;
}
const tellStopped = (invoice, reason) => tellStaff(invoice,
  (l) => tr(`자동 독촉을 멈췄습니다 — ${invoice.invoice_number}`, `Automatic reminder paused — ${invoice.invoice_number}`)(l),
  (l) => `${invoice.title || invoice.invoice_number} · ${(REASON[reason] || REASON.unknown)(l)}`);

function signal(businessId, invoiceId) {
  if (ioRef) ioRef.to(`business:${businessId}`).emit('invoice:updated', { id: invoiceId, business_id: businessId });
}

// ── 1. 계획 ──

/** 청구서 한 장의 «다음 차례» 줄을 지금 규칙에 맞춘다. 멱등. */
async function planInvoice(invoice, ctx) {
  const insts = Array.isArray(invoice.installments) ? invoice.installments : await installmentsOf(invoice);
  const all = ctx.rows || await DunningSend.findAll({ where: { invoice_id: invoice.id } });
  const on = R.judge(ctx.settings, ctx.overrides, invoice);
  const units = on.on ? R.dunnableUnits(invoice, insts) : [];
  const keep = new Set();
  for (const unit of units) {
    const key = R.unitKey(unit);
    const rows = all.filter((r) => r.unit === key && ymd(r.due_date) === unit.due);
    const next = await R.nextStep({ biz: ctx.biz, settings: ctx.settings, since: on.since, unit, rows, meta: metaOf(invoice), pause: ctx.settings.holiday_pause });
    if (!next) continue;
    const live = rows.find((r) => LIVE.includes(r.status) && r.step === next.step);
    if (live) {
      keep.add(live.id);
      // 더 늦춰진 것만 따라간다. 이미 알린 뒤 날짜가 밀렸으면 그 전날 다시 알린다
      if (live.status === 'planned' && (!live.send_at || next.send_at > live.send_at || (!live.notice_at && next.send_at.getTime() !== new Date(live.send_at).getTime()))) await live.update({ send_at: next.send_at, notice_at: null });
      continue;
    }
    const dead = rows.find((r) => r.step === next.step && r.status === 'canceled');
    if (dead) { await dead.update({ status: 'planned', reason: null, send_at: next.send_at, notice_at: null, held_at: null }); keep.add(dead.id); continue; }
    if (rows.some((r) => r.step === next.step)) continue;   // 지금 보내는 중
    const [row] = await DunningSend.findOrCreate({
      where: { invoice_id: invoice.id, unit: key, due_date: unit.due, step: next.step },
      defaults: { business_id: invoice.business_id, send_at: next.send_at },
    });
    keep.add(row.id);
  }
  for (const r of all) if (LIVE.includes(r.status) && !keep.has(r.id)) await r.update({ status: 'canceled', reason: null });
}

async function contextOf(businessId) {
  const [biz, settings, overrides] = await Promise.all([H.loadBiz(businessId), R.settingsOf(businessId), R.overridesOf(businessId)]);
  return { biz, settings, overrides };
}

async function planBusiness(businessId) {
  const ctx = await contextOf(businessId);
  const active = ctx.settings.dunning_enabled || ctx.overrides.some((o) => o.mode === 'on');
  const live = await DunningSend.findAll({ where: { business_id: businessId } });
  if (!active) { for (const r of live) if (LIVE.includes(r.status)) await r.update({ status: 'canceled', reason: null }); return 0; }
  const byInv = new Map();
  for (const r of live) byInv.set(r.invoice_id, [...(byInv.get(r.invoice_id) || []), r]);
  const liveIds = live.filter((r) => LIVE.includes(r.status)).map((r) => r.invoice_id);
  const invoices = await Invoice.findAll({
    where: { business_id: businessId, [Op.or]: [{ status: { [Op.in]: R.SEND_STATUSES } }, { id: { [Op.in]: liveIds.length ? liveIds : [0] } }] },
    include: [{ model: InvoiceInstallment, as: 'installments', separate: true, order: [['installment_no', 'ASC']] }],
  });
  for (const inv of invoices) await planInvoice(inv, { ...ctx, rows: byInv.get(inv.id) || [] });
  return invoices.length;
}

async function replanInvoice(businessId, invoiceId) {
  const inv = await Invoice.findOne({ where: { id: invoiceId, business_id: businessId } });
  if (inv) await planInvoice(inv, await contextOf(businessId));
}

// ── 2. 전날 알림 ──

/** 공휴일이 아닌 날 오전 9시~오후 6시에, 다음 «공휴일 아닌 날» 에 나갈 것을 한 번에 알린다. 알린 다음 그날로 발송일을 맞춘다. */
async function noticeBusiness(businessId, ctx, now) {
  const hour = H.localHour(ctx.biz, now);
  if (hour < H.SEND_HOUR || hour >= H.SEND_UNTIL) return 0;
  const today = H.localDay(ctx.biz, now);
  if ((await H.nextOpenDay(ctx.biz, today)) !== today) return 0;
  const sendDay = await plusDay(ctx.biz, today);
  const sendAt = H.atNine(ctx.biz, sendDay);
  const rows = await DunningSend.findAll({ where: { business_id: businessId, status: 'planned', notice_at: null, send_at: { [Op.lte]: sendAt } } });
  if (!rows.length) return 0;
  const invoices = new Map((await Invoice.findAll({ where: { id: { [Op.in]: rows.map((r) => r.invoice_id) }, business_id: businessId } })).map((i) => [i.id, i]));
  const byUser = new Map();
  let workspaceName = null;
  let n = 0;
  for (const r of rows) {
    const inv = invoices.get(r.invoice_id);
    if (!inv) continue;
    const s = await staffOf(inv);
    workspaceName = s.workspaceName;
    if (!s.userIds.length) { await r.update({ status: 'held', reason: 'no_staff', held_at: now }); continue; }
    const [took] = await DunningSend.update({ notice_at: now, send_at: sendAt }, { where: { id: r.id, status: 'planned', notice_at: null } });
    if (!took) continue;
    n += 1;
    for (const u of s.userIds) byUser.set(u, [...(byUser.get(u) || []), inv]);
  }
  const { notify } = require('../routes/notifications');
  for (const [userId, list] of byUser) {
    const names = [...new Set(list.map((i) => i.title || i.invoice_number))];
    const head = names.slice(0, 3).join(', ');
    const tomorrow = sendDay === addDaysStr(today, 1);
    await notify({
      userId, businessId, eventKind: 'invoice', workspaceName,
      title: tr(`${tomorrow ? '내일' : sendDay} 독촉 메일 ${list.length}건이 나갑니다`, `${list.length} payment reminder${list.length > 1 ? 's' : ''} will be sent ${tomorrow ? 'tomorrow' : `on ${sendDay}`}`),
      body: tr(`${head}${names.length > 3 ? ` 외 ${names.length - 3}건` : ''} · 이미 입금됐다면 빼 주세요.`, `${head}${names.length > 3 ? ` and ${names.length - 3} more` : ''} · Remove any that are already paid.`),
      link: '/bills?tab=invoices&reminders=1', ctaLabel: tr('확인하고 빼기', 'Review and remove'), entityType: 'auto_dunning', entityId: businessId,
    }).catch((e) => console.warn('[autoDunning] notice', businessId, e.message));
  }
  return n;
}

// ── 3. 발송 ──

async function settle(row, patch) { await DunningSend.update({ claimed_at: null, ...patch }, { where: { id: row.id, status: 'sending' } }); }

async function sendOne(row, ctx, now) {
  const [took] = await DunningSend.update({ status: 'sending', claimed_at: now }, { where: { id: row.id, status: 'planned' } });
  if (!took) return 'taken';
  const invoice = await Invoice.findOne({ where: { id: row.invoice_id, business_id: row.business_id } });
  if (!invoice) { await settle(row, { status: 'canceled' }); return 'canceled'; }
  const insts = await installmentsOf(invoice);
  const fresh = await contextOf(row.business_id);
  const on = R.judge(fresh.settings, fresh.overrides, invoice);
  const unit = R.dunnableUnits(invoice, insts).find((u) => R.unitKey(u) === row.unit && u.due === ymd(row.due_date));
  if (!on.on || !unit) { await settle(row, { status: 'canceled' }); return 'canceled'; }
  const meta = metaOf(invoice);
  const today = H.localDay(ctx.biz, now);
  // 방금 사람이 독촉을 눌렀을 수 있다 — 저장해 둔 날짜를 믿지 않고 지금 기록으로 다시 계산한다
  const rows = (await DunningSend.findAll({ where: { invoice_id: invoice.id, unit: row.unit, due_date: row.due_date } })).filter((r) => r.id !== row.id);
  const next = await R.nextStep({ biz: ctx.biz, settings: fresh.settings, since: on.since, unit, rows, meta });
  if (!next) { await settle(row, { status: 'canceled' }); return 'canceled'; }
  if (next.day > today || !overdueDueDate(invoice, insts, now)) {
    const at = next.day > today ? next.send_at : H.atNine(ctx.biz, await plusDay(ctx.biz, today));
    await settle(row, { status: 'planned', send_at: at, notice_at: null });
    return 'moved';
  }
  const block = await R.blockOf({ invoice, installments: insts, unit, biz: ctx.biz, meta, now });
  if (block) {
    await settle(row, { ...block, held_at: now, send_at: H.atNine(ctx.biz, await plusDay(ctx.biz, today)) });
    await tellStopped(invoice, block.reason);
    return block.status;
  }
  const targets = await require('./invoiceRecipient').mailTargetsOf(invoice);
  // 마지막 확인 — 위 조회(카드·메일)가 도는 사이 결제 완료·취소·다른 독촉이 들어왔나
  const last = await Invoice.findByPk(invoice.id);
  if (last.status !== invoice.status || Number(last.paid_amount || 0) !== Number(invoice.paid_amount || 0) || String(last.notify_paid_at || '') !== String(invoice.notify_paid_at || '') || metaOf(last).last_reminder_at !== meta.last_reminder_at) {
    await settle(row, { status: 'planned' });
    return 'changed';
  }
  const { sent, shareToken, daysOverdue } = await deliverReminder(last, { targets, stage: next.stage, now });
  if (sent.status !== 'sent') {
    await settle(row, { status: 'failed', reason: 'send_failed' });
    await tellStopped(invoice, 'send_failed');
    return 'failed';
  }
  await settle(row, { status: 'sent', sent_at: now });
  await markReminder(invoice.id, { by: 'auto', shareToken, at: now });
  await recordSent(invoice, insts, { at: now, source: 'auto', exceptUnit: row.unit });
  await require('./billEvents').logBillEvent('invoice', invoice.id, 'commented', { detail: { kind: 'auto_reminder', step: next.stage } });
  require('./auditService').createAuditLog({
    businessId: invoice.business_id, userId: null, action: 'invoice.auto_reminder', targetType: 'invoice', targetId: invoice.id,
    newValue: { invoice_number: invoice.invoice_number, recipient: targets.to, cc: sent.cc, days_overdue: daysOverdue, step: next.stage },
  });
  signal(invoice.business_id, invoice.id);
  return 'sent';
}

/** 나간 독촉을 장부에 — 메일 한 통이 지난 기한을 모두 말하므로 기한 지난 회차마다 한 줄씩. 수동 독촉도 여기로 들어와 횟수·간격이 같이 세진다. */
async function recordSent(invoice, insts, { at = new Date(), source = 'manual', actorUserId = null, exceptUnit = null } = {}) {
  const { openDueUnits } = require('./invoiceOverdue');
  const today = at.toISOString().slice(0, 10);
  for (const u of openDueUnits(invoice, insts)) {
    const key = R.unitKey(u);
    if (!u.due || u.due >= today || key === exceptUnit) continue;
    const rows = await DunningSend.findAll({ where: { invoice_id: invoice.id, unit: key, due_date: u.due } });
    const live = rows.find((r) => LIVE.includes(r.status));
    const patch = { status: 'sent', source, sent_at: at, reason: null, actor_user_id: actorUserId };
    if (live) await live.update(patch);
    else await DunningSend.create({ business_id: invoice.business_id, invoice_id: invoice.id, unit: key, due_date: u.due, step: Math.max(0, ...rows.map((r) => r.step)) + 1, ...patch });
  }
}

async function sendBusiness(businessId, ctx, now, out) {
  const hour = H.localHour(ctx.biz, now);
  const today = H.localDay(ctx.biz, now);
  const open = hour >= H.SEND_HOUR && hour < H.SEND_UNTIL && (await H.nextOpenDay(ctx.biz, today)) === today;
  if (!open) return;
  // 멈춘 것 — 하루에 한 번 다시 본다. 까닭이 사라졌으면 처음처럼 전날 알림부터
  for (const r of await DunningSend.findAll({ where: { business_id: businessId, status: 'held', send_at: { [Op.lte]: now } } })) {
    const invoice = await Invoice.findByPk(r.invoice_id);
    const insts = await installmentsOf(invoice);
    const unit = R.dunnableUnits(invoice, insts).find((u) => R.unitKey(u) === r.unit && u.due === ymd(r.due_date));
    if (!unit) { await r.update({ status: 'canceled' }); continue; }
    const block = await R.blockOf({ invoice, installments: insts, unit, biz: ctx.biz, meta: metaOf(invoice), now });
    const at = H.atNine(ctx.biz, await plusDay(ctx.biz, today));
    if (!block) await r.update({ status: 'planned', reason: null, held_at: null, notice_at: null, send_at: at });
    else await r.update({ status: block.status, reason: block.reason, send_at: at });
  }
  const rows = await DunningSend.findAll({ where: { business_id: businessId, status: 'planned', send_at: { [Op.lte]: now }, notice_at: { [Op.ne]: null } }, order: [['send_at', 'ASC'], ['id', 'ASC']], limit: 200 });
  for (const row of rows) {
    if (H.localDay(ctx.biz, new Date(row.notice_at)) >= today) continue;   // 알린 날에는 보내지 않는다
    const r = await sendOne(row, ctx, now).catch(async (e) => {
      console.warn('[autoDunning] send', row.id, e.message);
      return 'error';   // 줄은 sending 으로 남아 15분 뒤 «모름» 이 된다 — 다시 보내지 않는다
    });
    out[r] = (out[r] || 0) + 1;
  }
}

/** 10분마다 */
async function runDunningTick(now = new Date(), { onlyBusinessId = null } = {}) {
  const out = { planned: 0, noticed: 0 };
  const scope = onlyBusinessId ? { business_id: onlyBusinessId } : {};
  const stuck = await DunningSend.findAll({ where: { ...scope, status: 'sending', claimed_at: { [Op.lt]: new Date(now.getTime() - SENDING_MS) } } });
  for (const r of stuck) {
    const [n] = await DunningSend.update({ status: 'unknown', reason: 'unknown', sent_at: r.claimed_at }, { where: { id: r.id, status: 'sending' } });
    if (n) { const inv = await Invoice.findByPk(r.invoice_id); if (inv) await tellStopped(inv, 'unknown'); }
  }
  const [a, b, c] = await Promise.all([
    AutoMailSetting.findAll({ where: { ...scope, dunning_enabled: true }, attributes: ['business_id'], raw: true }),
    AutoDunningOverride.findAll({ where: { ...scope, mode: 'on' }, attributes: ['business_id'], raw: true }),
    DunningSend.findAll({ where: { ...scope, status: { [Op.in]: LIVE } }, attributes: ['business_id'], group: ['business_id'], raw: true }),
  ]);
  const alive = await require('./workspaceAlive').aliveBusinessIds([...a, ...b, ...c].map((r) => r.business_id));
  for (const id of alive) {
    try {
      out.planned += await planBusiness(id);
      const ctx = await contextOf(id);
      await sendBusiness(id, ctx, now, out);
      out.noticed += await noticeBusiness(id, ctx, now);
    } catch (e) { console.warn('[autoDunning]', id, e.message); }
  }
  return out;
}

/** 연체 cron 이 «독촉 보낼까요?» 를 물어야 하나 — 앞으로 나갈 차례가 잡혀 있거나 막 멈춘(이유를 이미 알린) 것이면 묻지 않는다 */
async function willHandle(invoiceId, now = new Date()) {
  const n = await DunningSend.count({ where: { invoice_id: invoiceId, [Op.or]: [
    { status: 'planned', send_at: { [Op.gt]: new Date(now.getTime() - HELD_ASK_DAYS * 86400000) } }, { status: 'sending' },   // 연휴 뒤에는 알림을 먼저 보내느라 하루 늦는다
    { status: 'held', held_at: { [Op.gt]: new Date(now.getTime() - HELD_ASK_DAYS * 86400000) } },
  ] } });
  return n > 0;
}

// ── 사람이 누르는 것 ──

/** 결제 완료를 취소해 다시 열린 청구서 — 자동 독촉을 이 청구서만 끈다. 사람이 다시 켜야 나간다(결제 취소와 같은 트랜잭션). */
async function stopAfterUnpaid(invoice, userId, transaction) {
  const { settings, overrides } = await contextOf(invoice.business_id);
  if (!R.judge(settings, overrides, invoice).on) return false;
  const key = { business_id: invoice.business_id, scope: 'invoice', ref_id: invoice.id };
  const [o] = await AutoDunningOverride.findOrCreate({ where: key, defaults: { ...key, mode: 'off', updated_by: userId }, transaction });
  if (o.mode !== 'off') await o.update({ mode: 'off', updated_by: userId }, { transaction });
  await DunningSend.update({ status: 'canceled', reason: 'payment_undone' }, { where: { invoice_id: invoice.id, status: { [Op.in]: [...LIVE, 'canceled'] } }, transaction });
  return true;
}

/** [이번만 빼기] — 그 차례만 건너뛴다. 이미 나가는 중이면 false */
async function exclude(businessId, sendId, userId) {
  const [n] = await DunningSend.update({ status: 'excluded', actor_user_id: userId }, { where: { id: sendId, business_id: businessId, status: { [Op.in]: LIVE } } });
  if (!n) return null;
  const row = await DunningSend.findByPk(sendId);
  await replanInvoice(businessId, row.invoice_id);
  return row;
}

/** [계속 보내기] — 답장·입금 후보를 사람이 확인했다. 전날 알림부터 다시 밟는다. */
async function resume(businessId, sendId, userId, now = new Date()) {
  const row = await DunningSend.findOne({ where: { id: sendId, business_id: businessId, status: 'held' } });
  if (!row) return null;
  const { DunningHold } = require('../models');
  await DunningHold.upsert({ invoice_id: row.invoice_id, business_id: businessId, bank_until: null, reply_ok_at: now });
  const biz = await H.loadBiz(businessId);
  await row.update({ status: 'planned', reason: null, held_at: null, notice_at: null, actor_user_id: userId, send_at: H.atNine(biz, await plusDay(biz, H.localDay(biz, now))) });
  return row;
}

module.exports = { setIo, runDunningTick, planBusiness, replanInvoice, recordSent, willHandle, exclude, resume, stopAfterUnpaid, contextOf, LIVE, REASON };
