// 청구서 메일 참조(CC) — 읽기·저장·발송 전 확인 (2026-12-03 Irene «참조인들 있어야 하면» · Fable 설계 docs/INVOICE_CC_DESIGN.md)
//
//   정본 값: 등록 고객 = clients.invoice_cc_emails(그 고객의 모든 청구서 메일, 자동 정기청구 포함) / 외부 수신 = invoices.cc_emails.
//   «누가 받나» 는 invoiceRecipient.mailTargetsOf 한 함수 — 여기는 그 값을 보여 주고 고치고, 발송 직전에 확인 창이 본 값과 같은지만 본다.
//   ★ 확인 창(TOCTOU): 창에 A 를 보여 주고 그 사이 다른 사람이 B 로 바꾸면 확인 없이 B 로 나간다 →
//     send/resend/reminder 가 cc_confirmed 를 받고 지금 값과 다르면 409 cc_changed(지금 값 동봉 — 화면이 창을 다시 그린다).
const { Client, Invoice } = require('../models');
const { mailTargetsOf, normalizeCc, sameCc, CcError, CC_MAX, recipientOf, RECIPIENT_CLIENT_ATTRS } = require('./invoiceRecipient');

// 화면에 줄 값 — {to, cc, scope: 'client'|'invoice', max}
async function ccView(invoice) {
  const { to, cc } = await mailTargetsOf(invoice);
  return { to, cc, scope: invoice.client_id ? 'client' : 'invoice', max: CC_MAX };
}

// 고객 하나 기준(Q sale 고객 상세) — 받는 주소는 recipientOf 와 같은 순서(청구서 없이 고객 값만)
async function clientCcView(client) {
  const to = recipientOf({ client_id: client.id }, client).email;
  const cc = normalizeCc(client.invoice_cc_emails || [], to, { strict: false });
  return { to, cc, scope: 'client', max: CC_MAX };
}

// 참조 후보 — 그 고객의 추가 담당자·청구 담당·세금계산서·초대 메일(받는 주소 제외). Q sale 읽기 권한이 있을 때만 부른다.
async function suggestionsFor(businessId, clientId, to) {
  const out = [];
  const seen = new Set([String(to || '').toLowerCase()]);
  const push = (email, name) => {
    const e = String(email || '').trim().toLowerCase();
    if (!e || seen.has(e)) return;
    seen.add(e); out.push({ email: e, name: name || null });
  };
  const c = await Client.findOne({ where: { id: clientId, business_id: businessId }, attributes: [...RECIPIENT_CLIENT_ATTRS, 'billing_contact_name'] });
  if (!c) return out;
  push(c.billing_contact_email, c.billing_contact_name);
  push(c.tax_invoice_email, null);
  push(c.invite_email, c.display_name);
  const contacts = await require('./clientContacts').listForClient(businessId, clientId);
  for (const k of contacts) push(k.email, k.name);
  return out;
}

// 저장 — 등록 고객이면 고객 칸, 외부 수신이면 청구서 칸. strict 정규화(형식 불량·차단·6개 이상 = CcError).
//   돌려주는 값: { before, after } (감사 로그용)
async function saveForInvoice(invoice, list) {
  const { to } = await mailTargetsOf(invoice);
  const next = normalizeCc(list, to, { strict: true });
  if (invoice.client_id) {
    const client = await Client.findOne({ where: { id: invoice.client_id, business_id: invoice.business_id } });
    if (!client) throw new CcError('client_not_found');
    const before = client.invoice_cc_emails || [];
    await client.update({ invoice_cc_emails: next.length ? next : null });
    return { before, after: next, clientId: client.id };
  }
  const before = invoice.cc_emails || [];
  await Invoice.update({ cc_emails: next.length ? next : null }, { where: { id: invoice.id, business_id: invoice.business_id } });
  return { before, after: next, clientId: null };
}

async function saveForClient(client, list) {
  const to = recipientOf({ client_id: client.id }, client).email;
  const next = normalizeCc(list, to, { strict: true });
  const before = client.invoice_cc_emails || [];
  await client.update({ invoice_cc_emails: next.length ? next : null });
  return { before, after: next };
}

// 발송 직전 확인 — 다르면 409 를 보내고 null. 같으면(또는 옛 화면이라 값이 없으면) {to, cc}.
async function confirmOr409(req, res, invoice) {
  const targets = await mailTargetsOf(invoice);
  const confirmed = req.body ? req.body.cc_confirmed : undefined;
  if (!sameCc(confirmed, targets.cc)) {
    res.status(409).json({ success: false, message: 'cc_changed', data: { to: targets.to, cc: targets.cc } });
    return null;
  }
  return targets;
}

function ccErrorStatus(err) {
  if (!(err instanceof CcError)) return null;
  return err.code === 'client_not_found' ? 404 : 400;
}

module.exports = { ccView, clientCcView, suggestionsFor, saveForInvoice, saveForClient, confirmOr409, ccErrorStatus, CcError };
