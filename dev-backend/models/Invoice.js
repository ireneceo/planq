const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class Invoice extends Model {
  // 참조(CC) 주소는 응답에 통째로 싣지 않는다 — 고객 역할·공개 페이지·AI 가 행을 그대로 받는 길이 있다(Fable 2026-12-03 ⑦).
  //   직원 화면은 상세 GET 의 payload.recipient.cc 로만 받는다(invoiceRecipient.mailTargetsOf).
  // 참조(CC) 주소는 어떤 응답에도 싣지 않는다 — 고객 역할 상세·목록이 meta 를 그대로 내보내 발송 이력의 cc 가 샜다(Fable 2026-12-03 완료 검증 차단 1).
  //   직원 화면의 지금 참조는 상세 GET recipient.cc(invoiceRecipient.mailTargetsOf) · 보낸 이력은 email_logs.cc_emails · 감사 로그에 있다.
  toJSON() {
    const o = super.toJSON();
    delete o.cc_emails;
    const ed = o.meta && o.meta.email_delivery;
    if (ed && typeof ed === 'object' && ('cc' in ed || 'cc_dropped' in ed)) {
      const { cc: _cc, cc_dropped: _dropped, ...rest } = ed;
      o.meta = { ...o.meta, email_delivery: rest };
    }
    return o;
  }
}

Invoice.init({
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  business_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'businesses', key: 'id' }
  },
  client_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'clients', key: 'id' }
  },
  invoice_number: {
    type: DataTypes.STRING(20),
    allowNull: false,
  },
  title: {
    type: DataTypes.STRING(200),
    allowNull: false
  },
  total_amount: {
    type: DataTypes.DECIMAL(14, 2),
    defaultValue: 0
  },
  tax_amount: {
    type: DataTypes.DECIMAL(14, 2),
    defaultValue: 0
  },
  grand_total: {
    type: DataTypes.DECIMAL(14, 2),
    defaultValue: 0
  },
  status: {
    type: DataTypes.ENUM('draft', 'sent', 'partially_paid', 'paid', 'overdue', 'canceled'),
    defaultValue: 'draft'
  },
  // 분할 결제 모드 — split 시 invoice_installments 와 함께 사용
  installment_mode: {
    type: DataTypes.ENUM('single', 'split'),
    defaultValue: 'single',
    allowNull: false,
  },
  // ─── 결제수단 · 증빙(세금계산서/현금영수증) (2026-06-13) ───
  // 결제수단 — 현재는 bank_transfer(계좌이체) 기본. card 는 운영 시작 시 PortOne. 발행 모달에서 선택.
  payment_method: {
    type: DataTypes.ENUM('bank_transfer', 'card', 'other'),
    defaultValue: 'bank_transfer',
    allowNull: false,
  },
  // 증빙 유형 — 사업자=세금계산서, 개인=현금영수증. 결제수단과 별개 축.
  receipt_type: {
    type: DataTypes.ENUM('none', 'tax_invoice', 'cash_receipt'),
    defaultValue: 'none',
    allowNull: false,
  },
  // 고객이 공개 결제 페이지에서 직접 입력·확인한 증빙 정보 (외부 고객 포함, 오타·세무 리스크 차단).
  //   { biz_type:'business'|'individual',
  //     biz_name, biz_tax_id, biz_ceo, biz_category(업태), biz_item(종목), biz_address, tax_email,   // 세금계산서
  //     cr_purpose:'income_deduction'|'expense_proof', cr_identifier,                                  // 현금영수증
  //     requested_by_name }
  receipt_profile: { type: DataTypes.JSON, allowNull: true },
  receipt_requested_at: { type: DataTypes.DATE, allowNull: true, comment: '고객이 증빙 신청·확인한 시각' },
  // 현금영수증 발행 상태 (세금계산서 tax_invoice_status 와 대칭)
  cash_receipt_status: {
    type: DataTypes.ENUM('none', 'pending', 'issued', 'failed', 'canceled'),
    defaultValue: 'none',
  },
  cash_receipt_no: { type: DataTypes.STRING(50), allowNull: true },
  cash_receipt_issued_at: { type: DataTypes.DATE, allowNull: true },
  // #77 — 발행한 현금영수증 파일 첨부
  cash_receipt_file_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'files', key: 'id' } },
  // 발행 시점 워크스페이스 계좌 정보 스냅샷 (사용자 계좌 변경되어도 발행 청구서는 보존)
  bank_snapshot: {
    type: DataTypes.JSON,
    allowNull: true,
    comment: '{bank_name, account_no, account_holder} — 발행 시점 보존',
  },
  issued_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  due_date: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  paid_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  recipient_email: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  recipient_business_name: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  recipient_business_number: {
    type: DataTypes.STRING(50),
    allowNull: true
  },
  notes: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  sent_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  created_by: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'users', key: 'id' }
  },
  // ─── 담당자 정책 (사이클 N+9, 2026-05-11) — project_invoice_signature_owner ───
  // owner_user_id = 청구서 담당자. 인박스 알림·대시보드 분기 기준.
  // 기본값: created_by 와 동일 (백필). 발행 모달에서 다른 멤버로 변경 가능.
  owner_user_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'users', key: 'id' },
  },
  // ─── Q Bill (Phase 0) — 확장 ───
  // 프로젝트 연결 (프로젝트 Bill 탭·수익성 계산)
  project_id: { type: DataTypes.BIGINT, allowNull: true, references: { model: 'projects', key: 'id' } },
  // 견적서에서 전환된 경우 원본 참조 (legacy quotes 테이블)
  quote_id: { type: DataTypes.BIGINT, allowNull: true },
  // 출처 문서 (Q docs post: kind in [contract, quote, sow, proposal]) — 청구서 ↔ 계약/견적 연결
  // 한 출처 문서로 여러 회차 청구 가능 (1:N)
  source_post_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'posts', key: 'id' },
    comment: '출처 문서 (계약/견적/SOW/제안)',
  },
  // 통화 (KRW/USD/EUR 등)
  currency: { type: DataTypes.STRING(3), defaultValue: 'KRW' },
  // 세부 금액 (total_amount 는 legacy 유지, 신규 계산은 subtotal + vat)
  subtotal: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
  vat_rate: { type: DataTypes.DECIMAL(5, 4), defaultValue: 0.100 },
  // 세금 기준 스냅샷 (2026-10-24) — inclusive 면 항목 금액·단가는 세금 포함가, 공급가·세액은 합계에서 한 번 역산(services/taxCalc)
  tax_mode: { type: DataTypes.ENUM('exclusive', 'inclusive'), allowNull: false, defaultValue: 'exclusive' },
  // 누적 수금액 (부분결제 지원). paid_amount >= grand_total 이면 status='paid'.
  paid_amount: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
  payment_terms: { type: DataTypes.TEXT, allowNull: true },
  // 공개 공유 링크 토큰 (고객이 로그인 없이 청구서 조회·결제)
  share_token: { type: DataTypes.STRING(255), allowNull: true },
  share_token_hash: { type: DataTypes.STRING(80), allowNull: true },   // 링크 찾기용 지문(services/sealedAttrs)
  // N+43 — share_token 만료. NULL = 무제한 (legacy). 만료 시 공개 endpoint 410 + 친절한 만료 페이지. revoke = share_token=NULL.
  share_expires_at: { type: DataTypes.DATE, allowNull: true },
  viewed_at: { type: DataTypes.DATE, allowNull: true, comment: '첫 열람 시각' },
  // 세금계산서 (팝빌)
  tax_invoice_status: {
    type: DataTypes.ENUM('none', 'pending', 'issued', 'failed', 'canceled'),
    defaultValue: 'none',
  },
  tax_invoice_external_id: { type: DataTypes.STRING(100), allowNull: true },
  tax_invoice_url: { type: DataTypes.STRING(500), allowNull: true },
  tax_invoice_issued_at: { type: DataTypes.DATE, allowNull: true },
  // #77 — 발행한 세금계산서 파일 첨부
  tax_invoice_file_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'files', key: 'id' } },
  // Phase C — 공개 결제 페이지 송금 완료 알림 (단일 발행용)
  notify_paid_at: { type: DataTypes.DATE, allowNull: true, comment: '고객이 송금 완료 알림 누른 시각' },
  notify_payer_name: { type: DataTypes.STRING(80), allowNull: true, comment: '입금자명 (고객 자기보고)' },
  // Q Bill 워크스페이스 카드결제 (Stripe) — 단일 발행(installment 없음) invoice 용. 분할은 installment 에 저장.
  stripe_session_id: { type: DataTypes.STRING(255), allowNull: true, comment: 'Stripe Checkout 세션 id (열린 세션 재사용, 단일 발행)' },
  // 외부 카드 결제 링크(국내 결제 대행사에서 만든 주소, 단일 발행) — 검증 services/cardPayLink (2026-10-15)
  card_pay_url: { type: DataTypes.STRING(500), allowNull: true, comment: '외부 카드 결제 링크(단일)' },
  stripe_payment_intent: { type: DataTypes.STRING(255), allowNull: true, comment: 'Stripe PaymentIntent id (webhook 착지 기록, 단일 발행)' },
  // 연체 알림 단계 등 보조 정보
  meta: { type: DataTypes.JSON, allowNull: true, comment: 'last_overdue_notify_stage / paused_due_to_invoice 등 보조 정보' },
  // 외부 수신(client 없음) 청구서의 메일 참조(CC). 등록 고객이면 clients.invoice_cc_emails 를 쓴다 — 정본 invoiceRecipient.mailTargetsOf.
  //   ★ meta 에 두지 않는다: 재발송·독촉·연체 처리가 읽어 둔 meta 를 통째로 다시 써서 조용히 지워진다(Fable 2026-12-03 ①).
  cc_emails: { type: DataTypes.JSON, allowNull: true, comment: '외부 수신 청구서 메일 참조 주소 배열(≤5)' },

  // 정기청구 멱등키 — "이 구독/프로젝트의 이 회차는 청구서 한 장" 을 DB 가 보장한다.
  //   sub:{subscription_id}:{period}  (고객 구독 정기청구)
  //   proj:{project_id}:{period}      (프로젝트 월정액 정기청구)
  // 여태 유일한 방어가 invoice_number UNIQUE(지금은 (business_id, invoice_number) — B-②) 였는데, 충돌 시 번호를 새로 뽑아 재시도하는 코드가
  // 그 방어를 무력화해서 동시 실행 시 청구서가 2장 발행됐다(실증). 수동 발행 청구서는 NULL.
  //   ★ 컬럼 레벨 `unique: true` 를 쓰면 안 된다 — sync-database 가 실행할 때마다 UNIQUE 인덱스를
  //     새로 만들어 쌓는다(idempotency_key, _2, _3 …). 배포 스크립트가 운영에서도 sync 를 돌리므로
  //     매 배포마다 인덱스 +1 → MySQL 64키 한도에 닿는 순간 배포가 "Too many keys" 로 사망한다.
  //     (Business.slug 실사고와 같은 계열) → 아래 indexes 배열에 이름을 박아 선언한다.
  idempotency_key: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
}, {
  sequelize,
  tableName: 'invoices',
  timestamps: true,
  underscored: true,
  indexes: [
    { unique: true, fields: ['share_token_hash'], name: 'invoices_share_token_hash_unique' },
    
    // 번호는 워크스페이스 축이다(FIX_0AB B-②) — UNIQUE 는 (business_id, invoice_number). 단일 UNIQUE 는
    //   migrate-invoice-money.js 가 지운다(sync 는 인덱스를 지우지 않는다). 여기서 다시 선언하면 다음 sync 가 되살린다.
    { unique: true, fields: ['business_id', 'invoice_number'], name: 'invoices_biz_invoice_number_unique' },
    { fields: ['invoice_number'], name: 'invoices_invoice_number_idx' },
    { unique: true, fields: ['share_token'], name: 'invoices_share_token_unique' },
    // 마이그레이션(scripts/archive/add-invoice-idempotency.js)이 만드는 인덱스명과 동일해야 sync 가 중복 생성하지 않는다.
    { unique: true, fields: ['idempotency_key'], name: 'invoices_idempotency_key' },
  ],
});

// ─── 발행 시각 보장 ────────────────────────────────────────────────────────
// `issued_at` 은 "언제 발행했는가" 이고, **발행 청구액 집계의 기준축**이다
// (services/stats.js: `where issued_at between …`). 비어 있으면 그 청구서는
// 금액이 멀쩡한데도 통계에서 **조용히 빠진다**.
//
// 여태 이 값을 채우는 곳이 흩어져 있었다:
//   · POST /:id/send        → 채운다
//   · PATCH /:id/status     → `status==='sent' && !sent_at` 일 때만 → **sent_at 이 이미 있으면 안 채운다**
//   · overdue_handler       → status 만 바꾼다
//   · unmark-paid           → status 만 되돌린다
// 그래서 "draft 를 벗어났는데 발행 시각이 없는" 행이 생긴다(dev 실측 2건, 운영 0건).
// 같은 값의 공식이 여러 벌이면 이미 갈라져 있다 → **여기 한 곳에서 보장**한다.
//
// ★ 시각은 `new Date()` 가 아니라 sent_at → created_at 순으로 고른다.
//   옛 행을 아무 이유로 저장할 때 '지금' 을 박으면 **과거 발행분이 이번 달 매출로 옮겨간다.**
// ★ canceled 는 제외 — 발행하지 않고 취소할 수 있다.
// ★ 인스턴스 훅이라 `Model.update(...)` 같은 bulk 에는 걸리지 않는다. 현재 status 를 bulk 로
//   바꾸는 경로는 없다(확인함). 생기면 `individualHooks: true` 를 주거나 여기에 bulk 훅을 더할 것.
const ISSUED_STATES = ['sent', 'partially_paid', 'paid', 'overdue'];

// ★ 저장값은 그 시각의 워크스페이스 날짜 + UTC 정오(services/invoiceIssuedAt 한 곳). 이미 있는 값은 건드리지 않는다.
Invoice.addHook('beforeSave', async (invoice, options) => {
  if (!ISSUED_STATES.includes(invoice.status)) return;
  if (invoice.issued_at) return;
  const at = invoice.sent_at || invoice.get('created_at') || invoice.createdAt || new Date();
  const { issuedAtFor, issuedAtForBusiness } = require('../services/invoiceIssuedAt');
  invoice.issued_at = await issuedAtForBusiness(invoice.business_id, at, { transaction: options && options.transaction })
    .catch(() => issuedAtFor(at, null));
});

module.exports = Invoice;
