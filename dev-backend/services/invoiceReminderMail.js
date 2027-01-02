// 결제 안내(독촉) 메일 — 사람이 누른 것과 자동으로 나가는 것이 같은 함수·같은 모양이다.
//   글은 services/autoMailCopy, 금액·기한 상자와 버튼은 여기 틀이 그린다(문구를 고쳐도 안 빠진다).
const { defaultCopy, resolveCopy } = require('./autoMailCopy');

const FRAME = {
  ko: { total: '총액', amountDue: '결제할 금액', due: (d) => `결제 기한 ${d}`, cta: '청구서 확인하기' },
  en: { total: 'Total', amountDue: 'Amount due', due: (d) => `Due ${d}`, cta: 'View invoice' },
};

/** 몇 번째 안내인가 — 기한 전이면 reminder_before, 지났으면 1~3차(넘으면 3차 글). */
function kindOf({ daysOverdue, stage }) {
  if (!(Number(daysOverdue) > 0)) return 'reminder_before';
  return `dunning_${Math.min(3, Math.max(1, Number(stage) || 1))}`;
}

function paragraphs(text, escapeHtml) {
  return String(text || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    .map((p) => `<div style="font-size:14px;color:#475569;line-height:1.7;margin-top:10px;">${escapeHtml(p).replace(/\n/g, '<br>')}</div>`).join('');
}

/** → { subject, html } */
function buildReminder(a) {
  const M = require('./emailService');
  const L = M.mailLang(a.lang); const F = FRAME[L];
  const amount = require('./money').formatMoney(Number(a.total) || 0, a.currency || 'KRW', L);
  const due = a.dueDate ? String(a.dueDate).slice(0, 10) : '';
  const contact = M.contactOf(a.replyTo);
  const copy = a.copy || defaultCopy(kindOf(a), L, { hasReply: !!contact });
  const t = resolveCopy(copy, { number: a.invoiceNumber, client: a.clientName, title: a.title, amount, due, company: a.workspaceName }, L);
  const esc = M.escapeHtml;
  const body = `
    <div style="font-size:17px;font-weight:700;color:#0F172A;line-height:1.5;">${esc(t.heading)}</div>
    ${paragraphs(t.intro, esc)}
    <div style="font-size:11px;font-weight:700;color:#64748B;letter-spacing:0.4px;font-family:ui-monospace,monospace;margin-top:18px;">${esc(a.invoiceNumber || '')}</div>
    <div style="font-size:18px;font-weight:700;color:#0F172A;line-height:1.4;margin-top:4px;">${esc(a.title || '')}</div>
    <div style="margin-top:14px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:14px 16px;">
      <div style="font-size:11px;color:#64748B;letter-spacing:0.4px;font-weight:700;">${a.amountKind === 'due' ? F.amountDue : F.total}</div>
      <div style="font-size:24px;font-weight:800;color:#0F172A;letter-spacing:-0.3px;margin-top:2px;">${esc(amount)}</div>
      ${due ? `<div style="font-size:12px;color:#475569;margin-top:6px;font-weight:500;">${F.due(due)}</div>` : ''}
    </div>
    ${a.payerCode ? `<div style="margin-top:10px;font-size:13px;color:#334155;line-height:1.6;">${M.payerCodeLine(a.payerCode, L)}</div>` : ''}
    ${M.quoteBlock(a.message)}
    <div style="margin-top:20px;text-align:center;">${M.ctaButton(a.shareUrl, F.cta)}</div>
    ${paragraphs(t.outro, esc)}
    ${M.fallbackLink(a.shareUrl, L)}`;
  // 받은편지함 미리보기 줄 — 첫 문장. 며칠 지났는지는 적지 않는다.
  return { subject: t.subject, html: M.emailWrap({ title: t.subject, body, preheader: t.intro.split('\n')[0], footerOptions: { workspaceName: a.workspaceName, workspaceContact: contact }, lang: L }) };
}

const paymentReminderEmailHtml = (a) => buildReminder(a).html;

// 돌려주는 값: sendInvoiceEmail 과 같은 결과 객체({ status, error, cc, cc_dropped })
async function sendPaymentReminderEmail(a) {
  const M = require('./emailService');
  M.requireCc(a.cc, 'sendPaymentReminderEmail');
  if (!a.to) return { status: 'failed', error: 'no_recipient', cc: [], cc_dropped: [] };
  const copy = a.copy || await require('./autoMailTemplates').storedCopy(a.businessId, kindOf(a), M.mailLang(a.lang));
  const { subject, html } = buildReminder({ ...a, copy });
  return M.deliverInvoiceMail({
    to: a.to, cc: a.cc, subject, html, fromName: a.fromName, replyTo: a.replyTo,
    template: 'payment_reminder', relatedEntityType: 'invoice', relatedEntityId: a.invoiceId, businessId: a.businessId,
  });
}

module.exports = { kindOf, buildReminder, paymentReminderEmailHtml, sendPaymentReminderEmail };
