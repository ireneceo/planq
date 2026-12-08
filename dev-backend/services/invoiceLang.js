// 청구서를 받는 사람의 언어 한 곳 — 청구서 메일·결제 안내·증빙 메일·청구서 PDF 가 같이 쓴다 (2026-12-08).
//
// 옛 규칙: PDF 는 «통화» 로 갈렸고(원화면 한국어), 메일은 늘 한국어였다 —
//   원화로 청구받는 외국 고객도 한국어 PDF·메일을 받았다(docs/FOREIGN_USER_AUDIT_2026-12-08.md P1).
// 새 규칙(앞에서 정해지면 끝):
//   ① 고객에 계정이 붙어 있으면 그 사람 users.language
//   ② 받는 주소로 가입한 계정이 있으면 그 사람 users.language
//   ③ 원화가 아닌 청구서면 영어 (옛 PDF 규칙 — 외화 청구를 받는 쪽은 대개 해외)
//   ④ 워크스페이스 기본 언어(businesses.default_language)
//   ⑤ 한국어
// 미리보기(«나에게 보내기»)도 고객이 받을 언어로 만든다 — 받는 주소가 아니라 청구서로 판정한다.
// 금액·세금 계산은 바꾸지 않는다 — 글자·표기 언어만.

function norm(v) { return /^en\b/i.test(String(v || '')) ? 'en' : (/^ko\b/i.test(String(v || '')) ? 'ko' : null); }

async function invoiceLangOf(invoice) {
  if (!invoice) return 'ko';
  try {
    const { Client, User, Business } = require('../models');
    let client = null;
    if (invoice.client_id) {
      const { RECIPIENT_CLIENT_ATTRS } = require('./invoiceRecipient');
      client = await Client.findOne({
        where: { id: invoice.client_id, business_id: invoice.business_id },
        attributes: [...RECIPIENT_CLIENT_ATTRS, 'user_id'],
      });
    }
    if (client && client.user_id) {
      const u = await User.findByPk(client.user_id, { attributes: ['language'] });
      const l = norm(u && u.language);
      if (l) return l;
    }
    const email = require('./invoiceRecipient').recipientOf(invoice, client).email;
    if (email) {
      const u = await User.findOne({ where: { email: String(email).toLowerCase().trim() }, attributes: ['language'] });
      const l = norm(u && u.language);
      if (l) return l;
    }
    if (invoice.currency && String(invoice.currency).toUpperCase() !== 'KRW') return 'en';
    if (invoice.business_id) {
      const b = await Business.findByPk(invoice.business_id, { attributes: ['default_language'] });
      const l = norm(b && b.default_language);
      if (l) return l;
    }
  } catch (e) {
    console.warn('[invoiceLang] fallback ko:', e.message);
  }
  return 'ko';
}

module.exports = { invoiceLangOf };
