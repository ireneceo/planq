// 청구서 응답 — 고객(받는 쪽)이 보면 우리 안쪽 기록을 뺀다 (2026-12-28 · docs/CLIENT_SCREEN_FIT_DESIGN.md D).
//   빼는 것: 누가 만들고 맡고 표시했는지(직원 번호), 연체를 몇 번 물었는지, 메일·대화방 전송 기록 등 meta 의 운영 값.
//   meta 는 «남길 것만» 남긴다 — 빼는 쪽을 적으면 새 키가 생길 때마다 조용히 샌다. 직원 응답은 그대로다.
const { isMemberOrAbove } = require('../middleware/access_scope');

const META_KEEP = ['payer_label', 'receipt_issue', 'receipt_timing'];
const INTERNAL = ['created_by', 'owner_user_id', 'creator'];
const INSTALLMENT_INTERNAL = ['marked_by_user_id', 'tax_invoice_marked_by', 'cash_receipt_marked_by'];

const omit = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

/** payload 는 toJSON() 을 거친 보통 객체 */
function invoiceForViewer(scope, payload) {
  if (isMemberOrAbove(scope)) return payload;
  const out = omit(payload, INTERNAL);
  if (out.meta && typeof out.meta === 'object') {
    out.meta = Object.fromEntries(Object.entries(out.meta).filter(([k]) => META_KEEP.includes(k)));
  }
  if (Array.isArray(out.installments)) out.installments = out.installments.map((i) => omit(i, INSTALLMENT_INTERNAL));
  return out;
}

module.exports = { invoiceForViewer };
