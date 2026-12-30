// 입금 계좌를 바꿀 때만 본인 확인 — 설정 화면은 계좌 칸을 늘 함께 보내므로 «값이 달라졌는가» 로 본다 (docs/ACCOUNT_SECURITY_DESIGN.md 2-4)
'use strict';
const FIELDS = ['bank_name', 'bank_account_name', 'bank_account_number', 'swift_code', 'bank_name_en', 'bank_account_name_en'];
const norm = (v, k) => { const s = String(v ?? '').trim(); return k === 'swift_code' ? s.toUpperCase() : s; };

module.exports = async function bankStepUp(req, res, business) {
  const changed = FIELDS.some((k) => req.body[k] !== undefined && norm(req.body[k], k) !== norm(business[k], k));
  return changed ? require('./stepUp').guard(req, res, 'bank') : true;
};
