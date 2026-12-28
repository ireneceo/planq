// 돈을 움직이거나 회사 비용을 보는 문 = 워크스페이스 대표 또는 플랫폼 관리자만.
//   routes/invoices.js 안에 있던 것을 옮겼다(2026-12-28) — 비용·입금 대조가 같은 술어를 쓴다. 복사하지 않는다.
const { errorResponse } = require('../middleware/errorHandler');

const isMoneyOwner = (req) => req.businessRole === 'owner' || req.user?.platform_role === 'platform_admin';

function assertInvoiceMutationOwner(req, res) {
  if (isMoneyOwner(req)) return true;
  // 코드만 보낸다 — 문장을 실으면 화면이 그대로 띄워 한국어 설정에서도 영어가 나왔다(2026-10-16). 화면이 qbill:errors.ownerOnly 로 옮긴다.
  errorResponse(res, 'owner_only', 403);
  return false;
}
const moneyOwnerOnly = (req, res, next) => { if (assertInvoiceMutationOwner(req, res)) next(); };

module.exports = { isMoneyOwner, assertInvoiceMutationOwner, moneyOwnerOnly };
