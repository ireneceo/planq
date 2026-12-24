// 결제 — 한 Subscription 에 N개의 Payment.
// 정책: 1순위 자체 결제 (계좌이체 mark-paid), 2순위 PortOne (P-7).
//
// 흐름:
//   pending  → user 가 입금
//   marked   → admin (workspace owner) 이 mark-paid (자체 결제 트랙)
//   captured → portone webhook 또는 admin mark-paid (정상 처리)
//   refunded / failed / canceled
//
// PortOne 연동 시 portone_imp_uid · portone_status 컬럼 사용.

const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class Payment extends Model {}

Payment.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: {
    type: DataTypes.INTEGER, allowNull: false,
    references: { model: 'businesses', key: 'id' },
  },
  // plan 결제는 NOT NULL, addon 단발 결제는 NULL 허용 (2026-05-05 add-on 흐름)
  subscription_id: {
    type: DataTypes.INTEGER, allowNull: true,
    references: { model: 'subscriptions', key: 'id' },
  },

  // 결제 종류: 'plan' (구독료) · 'addon' (추가 슬롯 1회 결제) · 'credit' (메신저 알림 크레딧 충전 — 2026-12-19,
  //   subscription_id NULL · cycle 'once' · 묶음은 line_items[0] {kind:'credit', code, credits} 스냅샷 · 착지 services/messenger/creditPurchase)
  kind: {
    type: DataTypes.ENUM('plan', 'addon', 'credit', 'topup'),
    allowNull: false, defaultValue: 'plan',
  },
  // addon 인 경우 카탈로그 코드 (config/plans.js ADDONS) + 수량
  addon_code: { type: DataTypes.STRING(32), allowNull: true },
  addon_quantity: { type: DataTypes.INTEGER, allowNull: true },

  // 결제 방식: bank_transfer (계좌이체), card (카드), portone (외부 PG)
  method: {
    type: DataTypes.ENUM('bank_transfer', 'card', 'portone', 'stripe', 'manual_adjust'),
    allowNull: false,
  },
  status: {
    type: DataTypes.ENUM('pending', 'paid', 'failed', 'refunded', 'canceled'),
    allowNull: false, defaultValue: 'pending',
  },

  amount: { type: DataTypes.DECIMAL(15, 2), allowNull: false },
  currency: { type: DataTypes.STRING(3), allowNull: false, defaultValue: 'KRW' },
  // 금액 내역 — 플랜 줄 + 애드온 줄들(FIX_0AB A-④). 영수증·결제 이력이 «왜 이 금액인가» 를 말한다. 옛 행은 NULL(한 줄 취급).
  line_items: { type: DataTypes.JSON, allowNull: true },

  // 주기 및 청구 기간 (스냅샷)
  cycle: { type: DataTypes.ENUM('monthly', 'yearly', 'once'), allowNull: false },   // once = 크레딧 충전(기간 없음)
  period_start: { type: DataTypes.DATE, allowNull: true },
  period_end: { type: DataTypes.DATE, allowNull: true },

  // 자체 결제 트랙
  payer_name: { type: DataTypes.STRING(80), allowNull: true },     // 입금자명 (사용자가 알림)
  payer_memo: { type: DataTypes.STRING(255), allowNull: true },
  marked_by: {
    type: DataTypes.INTEGER, allowNull: true,
    references: { model: 'users', key: 'id' },
  },                                                               // mark-paid 한 admin (workspace owner)
  marked_at: { type: DataTypes.DATE, allowNull: true },

  // 고객 송금 통보 트랙 (Irene 결정 2026-06-08)
  // owner 가 "입금했어요" 통보 → 상태 "입금 확인 대기중". 실제 활성화(mark-paid)는 platform_admin 만.
  notify_paid_at: { type: DataTypes.DATE, allowNull: true },       // owner 가 입금 통보 누른 시각
  notify_payer_name: { type: DataTypes.STRING(80), allowNull: true }, // 통보 시 입금자명

  // PortOne 트랙 (P-7)
  portone_imp_uid: { type: DataTypes.STRING(64), allowNull: true },
  portone_merchant_uid: { type: DataTypes.STRING(64), allowNull: true },
  portone_status: { type: DataTypes.STRING(32), allowNull: true },
  portone_meta: { type: DataTypes.JSON, allowNull: true },
  // Stripe (카드 PG) — Hosted Checkout 세션·결제·고객 id. webhook 이 진실원천.
  stripe_session_id: { type: DataTypes.STRING(255), allowNull: true },
  stripe_payment_intent: { type: DataTypes.STRING(255), allowNull: true },
  stripe_customer_id: { type: DataTypes.STRING(255), allowNull: true },

  paid_at: { type: DataTypes.DATE, allowNull: true },
  refunded_at: { type: DataTypes.DATE, allowNull: true },
  refund_reason: { type: DataTypes.STRING(500), allowNull: true },
  // 취소 사유 (status='canceled'). refund_reason 은 refunded 전용이라 별개 컬럼.
  cancel_reason: { type: DataTypes.STRING(255), allowNull: true },

  // ─── 체험 중 결제 환불 요청 (2026-10-09, docs/TRIAL_REFUND_DESIGN.md §2) ───
  // «요청 중» = status='paid' ∧ refund_requested_at 있음 — 돈은 아직 우리에게 있고 서비스도 그대로다.
  //   되돌리는 것은 관리자 [환불](services/refund.refundPayment) 한 번뿐. 계좌는 암호문(_enc → 전역 toJSON 이 응답에서 내린다),
  //   처리·취소 때 NULL 로 파기한다.
  refund_requested_at: { type: DataTypes.DATE, allowNull: true },
  refund_requested_by: { type: DataTypes.INTEGER, allowNull: true },
  refund_request_note: { type: DataTypes.STRING(255), allowNull: true },
  refund_account_enc: { type: DataTypes.TEXT, allowNull: true },
  refund_kind: { type: DataTypes.ENUM('trial', 'manual'), allowNull: true },
  stripe_refund_id: { type: DataTypes.STRING(255), allowNull: true },

  // ─── 매출 계상 여부 (운영 #275) ───
  // false = 내부/테스터 워크스페이스의 결제 테스트. 플랫폼 매출로 집계하지 않는다.
  // ★ 결제 확정 시점(markPaymentPaid / markAddonPaid)에 그때의 billing_exempt 로 박제한다.
  //   Business 플래그로 조인 판정하면 면제를 끄는 순간 과거 내부결제가 매출로 되살아난다(시점 오염).
  is_revenue: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },

  // 영수증
  receipt_url: { type: DataTypes.STRING(500), allowNull: true },

  // 세금계산서 (한국 사업자 자동 발행, 팝빌 연동 — businesses.popbill_*)
  // tax_invoice_data JSON: { biz_no, biz_name, ceo_name, address, email }
  tax_invoice_requested: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  tax_invoice_data: { type: DataTypes.JSON, allowNull: true },
  tax_invoice_status: {
    type: DataTypes.ENUM('none', 'requested', 'issued', 'failed'),
    allowNull: false, defaultValue: 'none',
  },
  tax_invoice_issued_at: { type: DataTypes.DATE, allowNull: true },
  tax_invoice_error: { type: DataTypes.STRING(500), allowNull: true },

  created_by: {
    type: DataTypes.INTEGER, allowNull: true,
    references: { model: 'users', key: 'id' },
  },
}, {
  sequelize,
  tableName: 'payments',
  timestamps: true,
  underscored: true,
  indexes: [
    { fields: ['business_id', 'status'] },
    { fields: ['subscription_id'] },
    { fields: ['paid_at'] },
  ],
});

module.exports = Payment;
