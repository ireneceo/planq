// 관리자 할인 — 플랫폼 관리자가 워크스페이스에 거는 정기 요금 할인의 계산·판정 **한 곳** (2026-12-28 · D122 · docs/ADMIN_DISCOUNT_OPTIONS_DESIGN.md)
//   percent = 정기 청구서(플랜 + 매달 옵션)의 % · amount = 월 얼마(연 결제는 ×12, 저장한 통화의 청구서에만).
//   할인액은 청구서의 max_pct 까지 — 0원 청구는 만들지 않는다(0원은 결제 면제로). 일할·충전 청구에는 붙지 않는다.
//   추천·설문 할인과는 겹치지 않고 큰 쪽 하나만(billing.buildRenewalLines). 쓰는 문은 services/adminBilling.setDiscount 하나.
const { ADMIN_DISCOUNT_POLICY: P } = require('../config/plans');
const { roundMoney } = require('./money');

// 청구 내역을 만드는 곳이 biz 에서 꼭 읽어야 하는 칸 — 속성 목록에 이 배열을 펼쳐 넣는다
const FIELDS = ['admin_discount_type', 'admin_discount_value', 'admin_discount_currency', 'admin_discount_until'];

const isExpired = (biz, now = new Date()) => !!biz.admin_discount_until && !(now < new Date(biz.admin_discount_until));

/** 청구 내역 줄(동기) — lines 는 플랜·애드온 줄. keep = 이미 이 할인이 실린 미결제 청구를 다시 맞출 때(종료일이 지나도 유지) */
function discountLine(lines, biz, { cycle, currency = 'KRW', keep = false, now = new Date() }) {
  if (!biz || biz.admin_discount_type === undefined) throw new Error('admin_discount_attrs_required');   // 칸을 안 읽은 호출 — 조용히 정가 금지
  const type = biz.admin_discount_type;
  const value = Number(biz.admin_discount_value) || 0;
  if (!type || !(value > 0) || (isExpired(biz, now) && !keep)) return null;
  if (type === 'amount' && biz.admin_discount_currency !== currency) return null;
  const base = lines.reduce((a, l) => a + (l.kind === 'plan' || l.kind === 'addon' ? Number(l.amount || 0) : 0), 0);
  const raw = type === 'percent' ? base * value / 100 : value * (cycle === 'yearly' ? 12 : 1);
  const amount = roundMoney(Math.min(raw, base * P.max_pct / 100), currency);
  if (!(amount > 0)) return null;
  return {
    kind: 'admin_discount', code: 'admin', label: type === 'percent' ? `할인 ${value}%` : '할인',
    ...(type === 'percent' ? { pct: value } : { monthly_amount: value }),
    until: biz.admin_discount_until ? new Date(biz.admin_discount_until).toISOString() : null,
    amount: -amount,
  };
}

const hasLine = (lines) => Array.isArray(lines) && lines.some((l) => l && l.kind === 'admin_discount');

module.exports = { FIELDS, discountLine, hasLine, isExpired };
