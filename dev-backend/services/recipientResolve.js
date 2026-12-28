// 여러 고객에게 한 사람씩 보내는 메일의 «받는 사람 정리» — 한 벌(설문 services/surveyIssue · 고객 안내 메일 services/clientNotice).
//   ★ 다른 워크스페이스 고객·이메일 없는 고객이 섞이면 **조용히 빼지 않고 400** 으로 알린다.
//   ★ 보내는 주소를 정하는 함수는 services/clientContact.primaryEmailOf 하나.
const { primaryEmailOf, displayNameOf, cleanEmail } = require('./clientContact');

const MAX_RECIPIENTS = 500;   // 한 번에 받는 사람 상한(부르는 쪽이 더 좁힐 수 있다)

class RecipientError extends Error {
  constructor(code, status, extra) { super(code); this.code = code; this.status = status; this.extra = extra || null; }
}

/**
 * 받는 사람 정리 — client_ids(이 워크스페이스 고객만) + 직접 적은 emails. 이메일 기준으로 겹치면 하나.
 * @returns {Promise<Array<{client_id:number|null,email:string,display_name:string|null}>>}
 */
async function resolveRecipients(businessId, { clientIds = [], emails = [] } = {}) {
  const { Client } = require('../models');
  const ids = [...new Set((Array.isArray(clientIds) ? clientIds : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const out = []; const seen = new Set();
  if (ids.length) {
    const clients = await Client.findAll({ where: { id: ids } });
    if (clients.length !== ids.length || clients.some((c) => c.business_id !== businessId)) {
      throw new RecipientError('client_not_in_workspace', 400);
    }
    const noEmail = [];
    for (const c of clients) {
      const email = await primaryEmailOf(c);
      if (!email) { noEmail.push(c.id); continue; }
      const key = email.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ client_id: c.id, email, display_name: displayNameOf(c) || null });
    }
    if (noEmail.length) throw new RecipientError('client_no_email', 400, { client_ids: noEmail });
  }
  for (const raw of (Array.isArray(emails) ? emails : [])) {
    const email = cleanEmail(raw);
    if (!email) throw new RecipientError('invalid_email', 400, { email: String(raw).slice(0, 254) });
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ client_id: null, email, display_name: null });
  }
  if (!out.length) throw new RecipientError('no_recipients', 400);
  if (out.length > MAX_RECIPIENTS) throw new RecipientError('too_many_recipients', 400, { max: MAX_RECIPIENTS });
  return out;
}

module.exports = { RecipientError, MAX_RECIPIENTS, resolveRecipients };
