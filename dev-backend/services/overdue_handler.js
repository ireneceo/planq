// 연체 처리 cron — 마감일이 지난 미결제 청구서를 "청구 담당자에게 물어보는" 단계까지만 자동화.
//
// 정책 (2026-07-11, Irene 확정):
//   결제 마킹이 수동이라 "고객은 입금했는데 아직 마킹 안 된" 상태가 정상적으로 존재한다.
//   그 상태에서 시스템이 스스로 독촉 메일을 보내면 이미 낸 고객을 재촉하는 사고가 난다.
//   → 고객에게 나가는 것(독촉 메일)은 사람이 "결제 독촉 보내기"를 눌렀을 때만 — 이 cron 은 지금도 그렇다.
//     2027-01-01 Irene: 워크스페이스가 «자동 독촉» 을 켜면 services/autoDunning 이 전날 알리고 다시 확인한 뒤 보낸다(기본 꺼짐).
//     그쪽이 맡고 있는 청구서는 여기서 묻지 않는다(willHandle). 멈췄거나 실패한 것은 여기서 다시 묻는다.
//   → cron 은 담당자에게 "마감 지났습니다. 독촉 보낼까요?" 알림만 보낸다.
//   (옛 동작: 마감 다음날 자동 독촉 메일 + 유예 도달 시 project.paused_at 자동 설정 + "정지되었습니다"
//    고객 메일. 자동 정지도 제거 — 결제 마킹이 수동이라 "입금했는데 마킹 전" 고객의 프로젝트를
//    시스템이 멋대로 멈출 수 있었다. 정지 여부는 사람이 판단한다.
//    ★ paused_at 은 죽은 필드가 아니다 — recurring_invoice.js 가 `paused_at: null` 로 필터해
//    정기 자동청구를 실제로 멈춘다. 다만 화면에서 수동으로 정지하는 경로는 아직 없다(설계 부채).
//    옛 paused_at 은 결제 마킹 시 unpauseProjectIfApplicable 가 정리한다.)
//
// 흐름 (daily):
//   - 열린 청구서(sent·partially_paid·overdue) 중 services/invoiceOverdue 판정으로 연체인 것
//     (단건 = 청구서 기한 · 분할 = 미결제 회차 기한 — 2026-12-19). 연체가 아닌데 «연체» 로 남은 것은 되돌린다.
//   - status = 'overdue' 로 마킹 (사실 기록 — 외부로 나가지 않음)
//   - 청구 담당자(owner/admin + 청구서 담당자 + 워크스페이스 기본 청구담당)에게 알림
//   - 유예기간(overdue_grace_days) 초과분은 "장기 연체" 톤으로 강조
//
// 재알림/도배 방지:
//   - meta.last_overdue_notify_at (마지막 제안 알림) / meta.last_reminder_at (마지막 실제 독촉 발송)
//     둘 중 최근 시각으로부터 REASK_DAYS(7일) 지나야 다시 묻는다.
//     → 담당자가 독촉을 보내면 그 자체가 7일 스누즈로 동작한다.
//   - meta.overdue_notify_off = true 면 이 청구서는 더 묻지 않는다 (청구서 상세에서 끄기).

const { Op } = require('sequelize');
const { Project, Invoice, InvoiceInstallment } = require('../models');
const { overdueDueDate, openStatusOf } = require('./invoiceOverdue');
const { resolveBillingRecipients } = require('./billingRecipients');
const { appUrl } = require('../utils/appUrl');

// 같은 청구서를 다시 묻기까지의 최소 간격
const REASK_DAYS = 7;
const REASK_MS = REASK_DAYS * 86400000;

// «기한이 지났나» 한 술어 — cron 과 날짜 고치기 라우트(routes/invoice_dates.js)가 같이 쓴다.
//   기준은 UTC 날짜(cron 이 매일 UTC 날짜로 고르는 것과 같다). 따로 계산하면 KST 00~09시에 둘이 갈린다(Fable 2026-12-01).
function utcDateStr(now = new Date()) {
  return now.toISOString().slice(0, 10);
}
function isPastDue(dueDate, now = new Date()) {
  if (!dueDate) return false;
  return String(dueDate).slice(0, 10) < utcDateStr(now);
}

// 회차를 읽어 둔다(분할 판정 재료) — 목록에서 이미 실었으면 그대로
async function installmentsOf(invoice) {
  if (Array.isArray(invoice.installments)) return invoice.installments;
  if (invoice.installment_mode !== 'split') return [];
  return InvoiceInstallment.findAll({ where: { invoice_id: invoice.id }, order: [['installment_no', 'ASC']] });
}

// 연체가 아닌데 «연체» 로 남은 청구서를 되돌린다(2026-12-19 — 분할 청구서가 선금 결제 뒤에도 연체로 남던 것).
//   외부 발송 없음. 다음 연체는 새 사건이라 «독촉할까요» 스누즈 기록도 지운다(끄기·실제 독촉 기록은 둔다).
async function clearStaleOverdue(invoice, installments, today) {
  const next = openStatusOf(invoice, installments, today);
  // 풀어서 가는 곳은 «보냄·부분 결제» 뿐 — 완납(paid)은 결제 표시(원장·감사)만 만든다
  if (!['sent', 'partially_paid'].includes(next) || next === invoice.status) return null;
  const prev = invoice.status;
  await require('./invoiceReminderSend').changeMeta(invoice.id, (m) => { delete m.last_overdue_notify_at; delete m.overdue_notify_count; }, { status: next });
  invoice.set({ status: next });
  const { recordInvoiceStatusChange, updateInvoiceChatCards } = require('./invoicePayments');
  await recordInvoiceStatusChange(invoice, prev, next, null, 'overdue cron — not past due');
  await updateInvoiceChatCards(invoice.id, { status: next });
  return { invoice_id: invoice.id, action: 'cleared', from: prev, to: next };
}

// 단일 invoice 처리
async function handleOverdueInvoice(invoice, today = new Date(), ioApp = null) {
  if (invoice.status === 'paid') return { invoice_id: invoice.id, skipped: 'paid' };
  const installments = await installmentsOf(invoice);

  // 연체 판정은 services/invoiceOverdue 한 곳 — 분할은 회차 기한으로 본다(청구서 전체 기한 아님)
  const overdueOn = overdueDueDate(invoice, installments, today);
  if (!overdueOn) {
    if (invoice.status === 'overdue') return (await clearStaleOverdue(invoice, installments, today)) || { invoice_id: invoice.id, skipped: 'not_overdue' };
    return { invoice_id: invoice.id, skipped: 'not_overdue_yet' };
  }
  const dueDate = new Date(`${overdueOn}T00:00:00Z`);
  const daysOverdue = Math.floor((today - dueDate) / 86400000);
  if (daysOverdue < 1) return { invoice_id: invoice.id, skipped: 'not_overdue_yet' };

  const meta = (invoice.meta && typeof invoice.meta === 'object') ? { ...invoice.meta } : {};

  // 연체 사실 기록 — 외부 발송 아님. 상태만 갱신하고 알림 판단으로 넘어간다.
  if (invoice.status !== 'overdue') {
    const prev = invoice.status;
    await invoice.update({ status: 'overdue' });
    require('./invoicePayments').recordInvoiceStatusChange(invoice, prev, 'overdue', null, 'overdue cron').catch(() => null);
  }

  if (meta.overdue_notify_off) {
    return { invoice_id: invoice.id, skipped: 'notify_off', days_overdue: daysOverdue };
  }

  // 최근에 물었거나(제안 알림) 최근에 실제 독촉을 보냈으면 조용히 넘어간다.
  const touchedAt = [meta.last_overdue_notify_at, meta.last_reminder_at]
    .filter(Boolean)
    .map((v) => new Date(v).getTime())
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => b - a)[0] || null;
  if (touchedAt && (today.getTime() - touchedAt) < REASK_MS) {
    return { invoice_id: invoice.id, skipped: 'recently_asked', days_overdue: daysOverdue };
  }

  if (await require('./autoDunning').willHandle(invoice.id, today)) return { invoice_id: invoice.id, skipped: 'auto_dunning', days_overdue: daysOverdue };

  const { userIds, business, workspaceName } = await resolveBillingRecipients(invoice);
  if (!business) return { invoice_id: invoice.id, skipped: 'business_not_found' };
  if (userIds.length === 0) return { invoice_id: invoice.id, skipped: 'no_recipient' };

  const graceDays = Number(business.overdue_grace_days || 7);
  const isLongOverdue = daysOverdue >= graceDays;
  const remindable = Boolean(invoice.client_id);
  const totalStr = (l) => require('./money').formatMoney(Number(invoice.grand_total || 0), invoice.currency || 'KRW', l);
  const project = invoice.project_id ? await Project.findByPk(invoice.project_id, { attributes: ['id', 'name'] }) : null;

  // 받는 멤버 언어로 — notify 가 함수를 그 사람 users.language 로 푼다(2026-12-08 외국인 사용성 P1)
  const dayWord = (n) => `${n} day${n === 1 ? '' : 's'}`;
  const title = (l) => (l === 'en'
    ? (isLongOverdue ? `Long overdue (${dayWord(daysOverdue)}) — ${invoice.invoice_number}` : `${dayWord(daysOverdue)} past due — ${invoice.invoice_number}`)
    : (isLongOverdue ? `장기 연체 ${daysOverdue}일 — ${invoice.invoice_number}` : `결제 기한 ${daysOverdue}일 지남 — ${invoice.invoice_number}`));

  const askLine = (l) => (remindable
    ? (l === 'en' ? 'Decide whether to send a payment reminder. If it is already paid, mark it as paid.' : '독촉 메일을 보낼지 확인해주세요. 이미 입금된 건이면 결제 완료로 표시하면 됩니다.')
    : (l === 'en' ? 'No customer email, so a reminder cannot be sent. Check the recipient email on the invoice.' : '고객 이메일이 없어 독촉 메일을 보낼 수 없습니다. 청구서에서 수신 이메일을 확인해주세요.'));

  const bodyOf = (l) => [
    `${invoice.title || invoice.invoice_number} · ${totalStr(l)}`,
    project ? (l === 'en' ? `Project "${project.name}"` : `프로젝트 "${project.name}"`) : null,
    `${l === 'en' ? 'Due' : '결제 기한'} ${overdueOn}`,
    askLine(l),
  ].filter(Boolean).join(' · ');

  const { notifyMany } = require('../routes/notifications');
  await notifyMany({
    userIds,
    businessId: invoice.business_id,
    eventKind: 'invoice',
    title,
    body: bodyOf,
    link: `${appUrl()}/bills?tab=invoices&invoice=${invoice.id}`,
    ctaLabel: (l) => (remindable ? (l === 'en' ? 'Review reminder' : '독촉 보낼지 확인') : (l === 'en' ? 'View invoice' : '청구서 보기')),
    workspaceName,
    entityType: 'invoice',
    entityId: invoice.id,
    ioApp,
  });

  await require('./invoiceReminderSend').changeMeta(invoice.id, (m) => {
    m.last_overdue_notify_at = today.toISOString();
    m.overdue_notify_count = (Number(m.overdue_notify_count) || 0) + 1;
  });

  return {
    invoice_id: invoice.id,
    project_id: invoice.project_id,
    action: 'asked',
    long_overdue: isLongOverdue,
    days_overdue: daysOverdue,
    notified: userIds.length,
  };
}

// Cron 진입 — 모든 미결제 연체 invoice 처리
async function runDailyOverdueCron(today = new Date(), ioApp = null) {
  const todayStr = utcDateStr(today);
  // 지운 워크스페이스는 건너뛴다 — 독촉이 고객에게 나간다(WORKSPACE_DELETION ⑦)
  const { filterAliveRows } = require('./workspaceAlive');
  // 고르는 조건: 단건은 청구서 기한이 지난 것 · 분할은 회차 기한으로 보므로 열린 분할 전부 · 이미 «연체» 인 것은 되돌림 판단용으로 전부.
  //   «연체인가» 자체는 아래 handleOverdueInvoice 가 services/invoiceOverdue 로 정한다(이 조건은 후보만 줄인다).
  const invoices = await filterAliveRows(await Invoice.findAll({
    where: {
      status: { [Op.in]: ['sent', 'partially_paid', 'overdue'] },
      [Op.or]: [
        { due_date: { [Op.lt]: todayStr } },
        { installment_mode: 'split' },
        { status: 'overdue' },
      ],
    },
    attributes: ['id', 'business_id', 'project_id', 'client_id', 'owner_user_id', 'invoice_number', 'title', 'due_date', 'grand_total', 'paid_amount', 'currency', 'share_token', 'status', 'meta', 'installment_mode'],
    include: [{ model: InvoiceInstallment, as: 'installments', separate: true, order: [['installment_no', 'ASC']] }],
  }));

  const out = { asked: 0, long_overdue: 0, cleared: 0, skip: 0, fail: 0, total: invoices.length };
  for (const inv of invoices) {
    try {
      const r = await handleOverdueInvoice(inv, today, ioApp);
      if (r.action === 'asked') {
        out.asked += 1;
        if (r.long_overdue) out.long_overdue += 1;
      } else if (r.action === 'cleared') out.cleared += 1;
      else out.skip += 1;
    } catch (e) {
      console.warn('[overdue] invoice', inv.id, 'crash', e.message);
      out.fail += 1;
    }
  }
  return out;
}

// 결제 마킹 시 호출 — 옛 자동정지(paused_at)가 남아 있으면 정리.
// 자동 정지는 폐지됐지만, 폐지 전에 정지된 프로젝트가 결제 후에도 묶여 있으면 안 되므로 유지.
async function unpauseProjectIfApplicable(invoice) {
  if (!invoice?.project_id) return null;
  const project = await Project.findByPk(invoice.project_id);
  if (!project || !project.paused_at) return null;
  // 미결제 invoice 더 있는지
  const stillUnpaid = await Invoice.count({
    where: {
      project_id: project.id,
      status: { [Op.notIn]: ['paid', 'canceled', 'draft'] },
    },
  });
  if (stillUnpaid > 0) return { unpaused: false, remaining: stillUnpaid };
  await project.update({ paused_at: null });
  return { unpaused: true };
}

module.exports = {
  runDailyOverdueCron,
  handleOverdueInvoice,
  unpauseProjectIfApplicable,
  utcDateStr,
  isPastDue,
  REASK_DAYS,
};
