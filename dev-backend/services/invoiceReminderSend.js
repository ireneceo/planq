// 결제 안내(독촉) 한 통을 보내는 문 — 사람이 누른 것(routes/invoices send-reminder)과 자동(services/autoDunning)이 같이 쓴다.
//   금액·기한은 연체 판정과 같은 곳(services/invoiceOverdue). 기록은 markReminder 한 곳 — meta 는 행 잠금 안에서 읽고 쓴다.
const crypto = require('crypto');
const { Invoice, InvoiceInstallment, Client, Business } = require('../models');
const { sequelize } = require('../config/database');
const { overdueDueDate, nextDueDate, overdueAmount } = require('./invoiceOverdue');
const { appUrl } = require('../utils/appUrl');

async function installmentsOf(invoice) {
  if (invoice.installment_mode !== 'split') return [];
  return InvoiceInstallment.findAll({ where: { invoice_id: invoice.id }, order: [['installment_no', 'ASC']] });
}

const metaOf = (inv) => ((inv.meta && typeof inv.meta === 'object') ? { ...inv.meta } : {});

/** meta 를 잠그고 고친다 — 여러 cron 과 사람이 같은 칸을 통째로 덮어써 서로 지우던 것을 막는다 */
async function changeMeta(invoiceId, fn, extra = {}) {
  return sequelize.transaction(async (t) => {
    const inv = await Invoice.findByPk(invoiceId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!inv) return null;
    const meta = metaOf(inv);
    fn(meta);
    await inv.update({ meta, ...extra }, { transaction: t });
    return inv;
  });
}

/** 한 통 보낸다 → { sent(결과 객체), shareToken, daysOverdue } — 기록은 하지 않는다 */
async function deliverReminder(invoice, { targets, stage, message = '', now = new Date() }) {
  const shareToken = invoice.share_token || crypto.randomBytes(32).toString('hex');
  const [business, client, insts] = await Promise.all([
    Business.findByPk(invoice.business_id),
    invoice.client_id ? Client.findOne({ where: { id: invoice.client_id, business_id: invoice.business_id } }) : null,
    installmentsOf(invoice),
  ]);
  const overdueOn = overdueDueDate(invoice, insts, now);
  const due = overdueOn || nextDueDate(invoice, insts) || (insts.length ? null : invoice.due_date);
  const daysOverdue = overdueOn ? Math.max(0, Math.floor((now.getTime() - new Date(`${overdueOn}T00:00:00Z`).getTime()) / 86400000)) : 0;
  const amount = overdueAmount(invoice, insts, now);
  const isTotal = Math.abs(amount - Number(invoice.grand_total || 0)) < 0.005;
  const sent = await require('./invoiceReminderMail').sendPaymentReminderEmail({
    lang: await require('./invoiceLang').invoiceLangOf(invoice),
    payerCode: require('./receiptsDue').payerCodeOf(invoice, client),
    clientName: require('./invoiceRecipient').recipientOf(invoice, client).name,
    to: targets.to, cc: targets.cc, stage,
    invoiceNumber: invoice.invoice_number, title: invoice.title,
    total: isTotal ? invoice.grand_total : amount, amountKind: isTotal ? 'total' : 'due',
    currency: invoice.currency || 'KRW', dueDate: due, daysOverdue,
    ...require('./workspaceSender').workspaceSender(business),
    message, shareUrl: `${appUrl()}/public/invoices/${shareToken}`,
    businessId: invoice.business_id, invoiceId: invoice.id,
  });
  return { sent, shareToken, daysOverdue };
}

/** 실제로 나간 뒤에만 부른다 → 고친 청구서 */
async function markReminder(invoiceId, { by, shareToken, at = new Date() }) {
  return changeMeta(invoiceId, (m) => {
    m.last_reminder_at = at.toISOString();
    m.reminder_count = (Number(m.reminder_count) || 0) + 1;
    m.last_reminder_by = by;
  }, shareToken ? { share_token: shareToken } : {});
}

module.exports = { installmentsOf, metaOf, changeMeta, deliverReminder, markReminder };
