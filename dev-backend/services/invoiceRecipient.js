// 청구서 «받는 쪽» 한 벌 — 상세 화면·발송·재발송·독촉·PDF 가 같은 값을 쓴다 (2026-10-23).
//
// 규칙: 등록 고객이면 **지금 고객 정보**(Q sale·고객 상세에서 고친 값)가 먼저다.
//   청구서에 적힌 recipient_* 는 고객에게 그 칸이 없을 때만 메운다(발행 창 «누락 보완» 값).
//   외부 수신(client 없음)이면 청구서에 적힌 값이 전부다.
// 왜: 옛 발행 창이 고객 값을 청구서에 그대로 복사해 두어, 나중에 Q sale 에서 상호·메일을 고쳐도
//   상세 화면은 옛 상호를, 발송은 옛 메일 주소를 썼다 — 공개 페이지·증빙은 이미 고객 값을 먼저 읽어 화면끼리 갈렸다.
//   (공개 페이지 PublicInvoicePage · 증빙 resolveReceiptProfile 이 이미 이 순서다.)

// 이 함수가 읽는 고객 칸 — include 할 때 이 목록을 쓴다(빠지면 조용히 청구서 값으로 떨어진다)
const RECIPIENT_CLIENT_ATTRS = [
  'biz_name', 'company_name', 'display_name', 'biz_tax_id', 'biz_ceo', 'biz_address', 'biz_address_en',
  'tax_invoice_email', 'billing_contact_email', 'invite_email',
];

function recipientOf(invoice, client) {
  const inv = invoice || {};
  const c = client || null;
  if (!c) {
    return {
      name: inv.recipient_business_name || null,
      tax_id: inv.recipient_business_number || null,
      ceo: null,
      address: null,
      email: inv.recipient_email || null,
    };
  }
  return {
    name: c.biz_name || inv.recipient_business_name || c.company_name || c.display_name || null,
    tax_id: c.biz_tax_id || inv.recipient_business_number || null,
    ceo: c.biz_ceo || null,
    address: c.biz_address || c.biz_address_en || null,
    email: c.tax_invoice_email || c.billing_contact_email || c.invite_email || inv.recipient_email || null,
  };
}

// 발송용 — 고객 행을 직접 읽는다(호출부가 include 를 빼먹어도 옛 주소로 떨어지지 않게)
async function recipientEmailOf(invoice) {
  if (!invoice) return null;
  if (!invoice.client_id) return invoice.recipient_email || null;
  const { Client } = require('../models');
  const cl = await Client.findOne({
    where: { id: invoice.client_id, business_id: invoice.business_id },
    attributes: RECIPIENT_CLIENT_ATTRS,
  });
  return recipientOf(invoice, cl).email;
}

// ── 참조(CC) — 2026-12-03 Irene «참조인들 있어야 하면» · Fable 설계(docs/INVOICE_CC_DESIGN.md) ──
//   정본: 등록 고객이면 clients.invoice_cc_emails(그 고객의 모든 청구서 메일 — 자동 정기청구 포함),
//         외부 수신이면 invoices.cc_emails. 청구서 메일 5길(발송·재발송·독촉·정기청구·구독청구)이 mailTargetsOf 하나만 쓴다.
const CC_MAX = 5;
class CcError extends Error {
  constructor(code, detail) { super(code); this.code = code; this.detail = detail || null; }
}

// 저장·발송 공용 정규화 — 소문자·trim·중복 제거·받는 주소(to) 제외·≤5.
//   strict(저장): 형식 불량·차단 주소·6개 이상이면 CcError 를 던진다(400).
//   strict:false(발송·읽기): 던지지 않고 거른다 — 옛 값이 깨져 있어도 to 는 나간다.
function normalizeCc(list, to, { strict = true } = {}) {
  const { emailBlockReason } = require('./emailService');
  const { isSingleAddress } = require('./emailService');
  const arr = Array.isArray(list) ? list : (list == null || list === '' ? [] : [list]);
  const toL = String(to || '').trim().toLowerCase();
  const out = [];
  // ★ 원소 하나에 주소 여러 개(«a@x,b@y»)를 넣으면 상한·중복·받는 주소 제외를 통째로 뚫었다(Fable 2026-12-03 차단 2) —
  //   먼저 쪼개고, 조각 하나가 정확히 주소 하나여야 한다(이름<주소>·괄호·254자 초과 = 형식 불량).
  for (const raw of arr) {
    if (raw != null && typeof raw !== 'string') { if (strict) throw new CcError('cc_invalid', String(raw)); continue; }
    for (const part of String(raw == null ? '' : raw).split(/[,;\s]+/)) {
      const a = part.trim().toLowerCase();
      if (!a) continue;
      if (!isSingleAddress(a) || emailBlockReason(a)) {
        if (strict) throw new CcError('cc_invalid', a);
        continue;
      }
      if (a === toL || out.includes(a)) continue;
      out.push(a);
    }
  }
  if (out.length > CC_MAX) {
    if (strict) throw new CcError('cc_too_many', CC_MAX);
    out.length = CC_MAX;
  }
  return out;
}

// 저장된 원본(받는 주소 제외 전) — 등록 고객이면 고객 칸, 아니면 청구서 칸
function storedCcOf(invoice, client) {
  if (invoice && invoice.client_id) return (client && client.invoice_cc_emails) || [];
  return (invoice && invoice.cc_emails) || [];
}

// 메일 한 통의 받는 쪽 { to, cc } — 고객 행을 직접 읽는다(business_id 조건). 발송 5길의 유일한 입구.
async function mailTargetsOf(invoice) {
  if (!invoice) return { to: null, cc: [] };
  let client = null;
  if (invoice.client_id) {
    const { Client } = require('../models');
    client = await Client.findOne({
      where: { id: invoice.client_id, business_id: invoice.business_id },
      attributes: [...RECIPIENT_CLIENT_ATTRS, 'invoice_cc_emails'],
    });
  }
  const to = recipientOf(invoice, client).email;
  const cc = to ? normalizeCc(storedCcOf(invoice, client), to, { strict: false }) : [];
  return { to, cc };
}

// 확인 창이 본 참조와 지금 서버 값이 같은가 — 순서 무관(Fable ③ TOCTOU). confirmed 가 undefined 면 옛 화면 → 검사 안 함.
function sameCc(confirmed, current) {
  if (confirmed === undefined) return true;
  const a = normalizeCc(confirmed, null, { strict: false }).slice().sort();
  const b = (current || []).slice().sort();
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

module.exports = { recipientOf, recipientEmailOf, RECIPIENT_CLIENT_ATTRS, normalizeCc, mailTargetsOf, storedCcOf, sameCc, CcError, CC_MAX };
