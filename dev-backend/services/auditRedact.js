// services/auditRedact.js — 감사 기록에 예민 칸의 **값**을 남기지 않는다 (D165 · docs/PRIVACY_ENCRYPTION_DESIGN.md 6절)
//   원본 칸을 암호화해도 감사 사본이 평문이면 소용없다. «무엇이 바뀌었나»(칸 이름)는 남기고 값만 [sealed] 로.
//   ★ 대상(target_type)별로만 가린다 — payment.amount · 청구서 notes 는 관리자 화면이 읽는다.
//   쓰기(auditService)와 옛 행 정리(scripts/redact-audit-copies.js)가 이 함수 하나를 쓴다.
'use strict';

const MARK = '[sealed]';
const MONEY = /(^|_)(amount|total|salary|hourly_rate|note)$|^totals_by_currency$|^statement_(warnings|extract_json)$/;
const CONTACT = /^(phone|mobile|billing_contact_phone|notes|memo|address)$/;
const PHONE = /^(phone|from_phone|phone_e164|mobile)$/;
const SIGN = /^(signature_data|signature_image_b64|signature_image|item_images)$/;
const BY_TARGET = {
  employment_contract: MONEY, payroll_run: MONEY, payroll_entry: MONEY, payroll_entry_line: MONEY, payroll_person: MONEY,
  business_member: MONEY,
  client: CONTACT, client_contact: CONTACT,
  user: PHONE, messenger_contact: PHONE, workspace_inquiry: PHONE, contact_inquiry: PHONE,
  signature_request: SIGN, document: SIGN,
};
// 대상이 워크스페이스로 적히지만 내용은 고객인 동작
const BY_ACTION = { 'agent.create_client_inquiry': CONTACT };

function walk(v, re) {
  if (typeof v === 'string') return v.startsWith('pq1:') ? '***' : v;   // 암호문이 기록에 실려도 남기지 않는다
  if (!v || typeof v !== 'object' || v instanceof Date) return v;
  if (Array.isArray(v)) return v.map((x) => walk(x, re));
  const src = typeof v.toJSON === 'function' ? v.toJSON() : v;
  const out = {};
  for (const [k, x] of Object.entries(src)) out[k] = re && re.test(k) && x !== null && x !== undefined && x !== '' ? MARK : walk(x, re);
  return out;
}
function redactAudit(targetType, action, value) {
  const t = String(targetType || '').toLowerCase();
  return walk(value, BY_ACTION[action] || BY_TARGET[t] || null);
}
module.exports = { redactAudit, MARK, BY_TARGET, BY_ACTION };
