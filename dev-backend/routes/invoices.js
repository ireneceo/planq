const express = require('express');
const { appUrl } = require('../utils/appUrl');
const { tr, CTA, receiptKindLabel: kindLabelOf } = require('../services/notifyCopy');
const router = express.Router();
// 공개 링크 — 워크스페이스가 지워졌으면 이 라우터의 모든 :token 주소(하위 PDF·다운로드 포함)가 닫힌다(services/shareOpenable).
router.param('token', (req, res, next, token) => {
  const M = require('../models');
  return require('../services/shareOpenable').workspaceAliveParam([[M.Invoice, 'share_token']])(req, res, next, token);
});
const { Invoice, InvoiceItem, InvoiceInstallment, InvoicePayment, Client, User, Business, Post, Conversation, Message, ReceiptCorrection } = require('../models');
const { resolveRecurringInfo } = require('../services/invoiceRecurring');
// 청구서 PDF 빌더 — 라우트·정기청구 2엔진 공용 단일 착지점 (services/invoicePdf.js).
const { buildInvoicePdf } = require('../services/invoicePdf');
// 증빙 종류 판정 단일 원천 — 증빙 큐(대시보드 인박스·Q Bill 증빙 탭)와 상세 표시가 갈라지지 않게 공용.
const { receiptKindOf, payerCodeOf, resolveReceiptProfile, loadPriorReceiptProfiles, installmentSupplies, receiptIssueModeOf, receiptIssueLockOf, RECEIPT_ISSUE_MODES, RECEIPT_TIMINGS } = require('../services/receiptsDue');
// 공급자(보내는 쪽) 정보 — 청구서 응답·PDF·메일이 **같은 함수**를 쓴다 (2026-09-03)
const { senderBlockOf, SENDER_ATTRIBUTES } = require('../services/invoiceSender');
const { logBillEvent, listBillEvents } = require('../services/billEvents');
const { isStripeEnabled } = require('../services/stripeService'); // Q Bill 워크스페이스 카드결제 활성 판정
const { normalizeCardPayUrl, payeesForPublic } = require('../services/cardPayLink'); // 외부 카드 결제 링크 + 대금 받는 곳
const { authenticateToken, optionalAuth, checkBusinessAccess } = require('../middleware/auth');
const { requireMenu } = require('../middleware/menu_permission');

// 회차 결제 확정(단일 착지점) + 상태 전이 history + 채팅 카드 동기 — 서비스로 이관(Stripe webhook 공용).
//   호출부는 아래 이름 그대로 사용(무변경). 정의는 services/invoicePayments.js.
const { markInstallmentPaid, markInvoicePaid, recordInvoiceStatusChange, updateInvoiceChatCards } = require('../services/invoicePayments');
const { openStatusOf, overdueDueDate, nextDueDate, overdueAmount } = require('../services/invoiceOverdue');
const { invoiceForViewer } = require('../services/invoiceClientView');
const { attachWorkspaceScope, invoiceListWhere, canAccessInvoice, isMemberOrAbove } = require('../middleware/access_scope');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { sequelize } = require('../config/database');
// 금액 반올림(통화별) · 청구서 번호 · 테넌트 참조 검증 — 각각 한 곳 (docs/FIX_0AB_MONEY_DESIGN.md B-①②③)
const { roundMoney } = require('../services/money');
const { splitTax, taxInputError } = require('../services/taxCalc');
const { withInvoiceNumber } = require('../services/invoiceNumber');
const { assertClientInBusiness, assertProjectInBusiness, assertClientInProject, isClientInProject } = require('../services/tenantRef');
const { Op } = require('sequelize');
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = require('express-rate-limit');

// 결제 독촉(리마인더) — 외부 메일 발송 라우트. per-user rate-limit (운영 안정성 1번).
//   IP 기준 X (NAT 뒤 여러 사용자 차단 방지). 같은 청구서 도배는 라우트 내 쿨다운으로 별도 차단.
const reminderLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1시간
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req.user?.id ? `invoice-remind-u${req.user.id}` : `invoice-remind-ip${ipKeyGenerator(req.ip)}`),
  message: { success: false, message: 'too_many_reminders' },
});
const REMINDER_COOLDOWN_MS = 6 * 60 * 60 * 1000; // 같은 청구서 6시간 쿨다운

const { isValidKrBizNo } = require('../utils/bizNo'); // 사업자등록번호 10자리 + 체크섬 — 사업자등록증 읽기와 한 벌

// N+38 — 실시간 동기화 (CLAUDE.md 운영 안정성 16번 박제).
function broadcastInvoice(req, invoice, event = 'invoice:updated') {
  const io = req.app.get('io');
  if (!io) return;
  // 신호만(id·소속·상태) — 행 전체를 뿌리면 금액·고객·공유 토큰이 Q Bill 권한 없는(none) 멤버에게도 간다
  //   (2026-10-09 보안점검). 받는 화면은 전부 다시 읽는다(QBill 목록·개요·확인필요·상세 드로어).
  if (invoice.business_id) io.to(`business:${invoice.business_id}`).emit(event, invoiceSignal(invoice));
}
function invoiceSignal(inv) {
  return { id: inv.id, business_id: inv.business_id, status: inv.status ?? null };
}

// 사이클 N+5 — PERMISSION_MATRIX §5.10 재무 mutation 가드.
// invoice 발행·결제 마킹·세금계산서·환불·삭제는 owner OR platform_admin 만. member 차단.
// (draft 생성/편집은 별개 — checkBusinessAccess 통과한 member 도 허용)
const { assertInvoiceMutationOwner } = require('../utils/moneyOwner');   // 비용·입금 대조와 같은 술어

// #77 — 발행 증빙 첨부 파일 검증. 워크스페이스 소유 + 미삭제 File 만 허용(cross-tenant 차단).
// body.file_id 없으면 undefined 반환(update 미포함 → 재마킹 시 기존 파일 보존).
async function resolveReceiptFileId(fileId, businessId) {
  if (fileId === undefined || fileId === null || fileId === '') return undefined;
  const { File } = require('../models');
  const f = await File.findOne({
    where: { id: Number(fileId), business_id: businessId, deleted_at: null },
    attributes: ['id', 'storage_provider'],
  });
  if (require('../services/fileOrigin').isDriveLink(f)) throw Object.assign(new Error('drive_link_not_allowed'), { statusCode: 400, code: 'drive_link_not_allowed' });
  return f ? f.id : undefined; // 유효치 않으면 무시(첨부 없이 발행 마킹은 정상)
}

// PDF 다운로드 helper — 공통
// 열람(viewed) 신뢰성 — 봇/이메일스캐너/프리페치가 공개 링크를 여는 걸 '고객 열람'으로 오인 방지.
//   Gmail 이미지프록시·MS SafeLinks·기업 메일보안(Proofpoint/Mimecast 등)·크롤러·CLI 툴·헤드리스는 실 고객 아님.
//   UA 없음/비정상도 제외 (실 브라우저는 항상 UA 를 보냄).
const { isBotOrScanner } = require('../utils/botUa');   // 공개 링크 «열람» 판정 한 벌 (docs.js 와 공유)

// buildInvoicePdf 는 services/invoicePdf.js 로 이관 — 상단에서 import.
//   라우트 안에만 있어 export 되지 않은 탓에 정기청구 2엔진이 없는 모듈을 require 하고
//   빈 catch 에 삼켜져 자동 발송 메일 PDF 첨부가 통째로 죽어 있었다.

// 공개 결제 카드 (kind='card', meta.card_type='invoice', meta.invoice_id=:id) 메타 갱신
// invoice 상태가 바뀔 때 채팅방의 카드도 함께 갱신해서 새로고침 / Socket.IO 동기.
// (updateInvoiceChatCards 는 services/invoicePayments.js 로 이관 — 상단에서 import)

// 청구서 번호는 services/invoiceNumber.js 한 곳에서 뽑는다(연도 + 무작위 꼬리, B-② · 2026-10-23).

// 품목 금액 입력 검증·분할 회차 검증·초안 만들기 — services/invoiceCreate 한 곳(서명 완료 자동 초안과 같은 계산).
const { itemsAmountsValid, installmentsError, insertDraftInvoice, computeAmounts } = require('../services/invoiceCreate');
const { attachSellerCountry, receiptCountryBlockOf, storableReceiptType } = require('../services/receiptCountry');
const { taxMarksOf, issuerIssueView, publicIssueView, receiptTimingLockOf, issuerTimingView, publicTimingView } = require('../services/receiptIssue');

// ─── 공개 결제 페이지 (인증 없음 — share_token 기반) ───
// /:businessId 매칭보다 먼저 와야 함

// GET /api/invoices/public/:token — 익명 청구서 조회 (계좌 + 분할 + 발신/고객 + 알림 상태)
router.get('/public/:token', optionalAuth, async (req, res, next) => {
  try {
    const invoice = await require('../services/sealedAttrs').findByToken(Invoice, 'share_token', req.params.token, {
      
      include: [
        { model: InvoiceItem, as: 'items' },
        { model: InvoiceInstallment, as: 'installments', separate: true, order: [['installment_no', 'ASC']] },
        { model: Client, attributes: ['id', 'display_name', 'company_name', 'biz_name', 'biz_ceo', 'biz_tax_id', 'biz_type', 'biz_item', 'biz_address', 'tax_invoice_email', 'billing_contact_name', 'billing_contact_email', 'billing_contact_phone', 'is_business', 'country', 'tax_invoice_before_payment'] },
      ],
    });
    if (!invoice) return errorResponse(res, 'not_found', 404);
    // ★ 열림 판정은 `services/shareOpenable` — 채팅 카드와 **같은 함수**.
    {
      const { shareOpenReason } = require('../services/shareOpenable');
      const why = shareOpenReason('invoice', invoice);
      if (why === 'not_issued') return errorResponse(res, 'not_available', 404);
      if (why && why !== 'expired') return errorResponse(res, 'not_found', 404);
    }
    // N+43: 만료 검사
    if (invoice.share_expires_at && new Date(invoice.share_expires_at) < new Date()) {
      return res.status(410).json({
        success: false,
        code: 'share_expired',
        message: 'This share link has expired.',
        expired_at: invoice.share_expires_at,
      });
    }
    // 내부(발신 측) 조회는 '열람'으로 기록하지 않음 — 발신자 본인/멤버가 링크를 열어도
    // 고객 열람으로 오인되던 문제 방지. optionalAuth 로 토큰이 있으면 req.user 세팅됨.
    let isInternalViewer = false;
    if (req.user) {
      if (req.user.platform_role === 'platform_admin') {
        isInternalViewer = true;
      } else {
        const bm = await require('../models').BusinessMember.findOne({
          where: { user_id: req.user.id, business_id: invoice.business_id },
        });
        if (bm) isInternalViewer = true;
      }
    }
    // 첫 열람 기록 — 실제 외부(고객) 조회만. 내부 멤버 + 봇/이메일스캐너/프리페치 제외.
    const isBot = isBotOrScanner(req);
    const skipViewed = isInternalViewer || isBot;
    const isFirstView = !invoice.viewed_at;
    if (isFirstView && !skipViewed) {
      try { await invoice.update({ viewed_at: new Date() }); } catch {}
    }
    // Q Bill 타임라인 — 고객 열람만. 60분 dedupe 로 새로고침 도배 collapse.
    if (!skipViewed) {
      await logBillEvent('invoice', invoice.id, 'viewed', { detail: { first: isFirstView }, dedupeWindowMs: 60 * 60 * 1000 });
    }
    // 발신자 워크스페이스 (공개 페이지 용 최소 정보)
    // ★ 읽어오는 컬럼 목록도 공용이다 — 여기가 진짜 원인이었다.
    //   tax_id·address·phone·email·biz_type·biz_item 을 **조회조차 하지 않아서**
    //   senderBlockOf 가 아무리 잘 만들어도 값이 undefined 였다.
    //   (memory feedback_column_reference_must_exist — 안 읽은 컬럼은 조용히 없는 값이 된다)
    const business = await Business.findByPk(invoice.business_id, {
      attributes: ['id', ...SENDER_ATTRIBUTES, 'card_payees'],
    });
    const senderBlock = senderBlockOf(business);
    // 증빙 정보 — 상세·목록과 같은 함수에 같은 입력(직전 제출본 포함, B-⑤)
    const publicPrior = await loadPriorReceiptProfiles([invoice]);
    const publicRp = resolveReceiptProfile(invoice, invoice.Client || null, publicPrior(invoice));
    // 분할 회차의 공급가·세액(증빙 큐와 같은 함수) + 세금계산서 발행 방식
    const publicInsts = invoice.installments || [];
    await attachSellerCountry(invoice);
    const publicSupplies = installmentSupplies(invoice, publicInsts);
    const publicIssue = publicIssueView(invoice, publicInsts, receiptKindOf(invoice, invoice.Client || null));
    // 세금계산서 발행 시점(결제 전 발행) — 판정은 receiptsDue.receiptTimingOf 한 곳. 고객 기본값 칸 자체는 싣지 않는다.
    const publicTiming = publicTimingView(invoice, invoice.Client || null, publicInsts, receiptKindOf(invoice, invoice.Client || null));
    // 출처 문서 (있다면 제목만) — 그 문서의 공유 토큰은 싣지 않는다(B-④: 청구서 링크 소지자가 문서까지 열게 된다)
    let sourcePost = null;
    if (invoice.source_post_id) {
      const p = await Post.findByPk(invoice.source_post_id, { attributes: ['id', 'category', 'title'] });
      if (p) sourcePost = { id: p.id, category: p.category, title: p.title };
    }
    const safe = {
      id: invoice.id,
      invoice_number: invoice.invoice_number,
      // #274 — 입금 코드는 **서버가 한 번** 계산한다(드로어·공개페이지·메일이 각자 조립하면 갈라진다).
      //   결제 안내 값이므로 증빙(receipt) 안이 아니라 최상위에 둔다 — 목록·상세 응답과 같은 위치.
      payer_code: payerCodeOf(invoice, invoice.Client || null),
      title: invoice.title,
      status: invoice.status,
      installment_mode: invoice.installment_mode,
      grand_total: invoice.grand_total,
      // 금액 표기(세금 포함/별도·세율·공급가·세액) — 받는 사람도 같은 청구서 내역을 본다(2026-10-24, docs/TAX_SETTINGS_DESIGN.md)
      subtotal: invoice.subtotal, tax_amount: invoice.tax_amount, vat_rate: invoice.vat_rate, tax_mode: invoice.tax_mode,
      paid_amount: invoice.paid_amount,
      currency: invoice.currency,
      issued_at: invoice.issued_at,
      due_date: invoice.due_date,
      paid_at: invoice.paid_at,
      notes: invoice.notes,
      payment_terms: invoice.payment_terms,
      recurring: await resolveRecurringInfo(invoice),   // #92 — 정기 발송 기준(구독)
      // 카드결제(Stripe) 활성 여부 — 워크스페이스가 Stripe 키를 설정했을 때만 "카드로 결제" 노출.
      stripe_enabled: await isStripeEnabled('workspace', invoice.business_id),
      // 외부 카드 결제 링크(국내 결제 대행사 주소) — 결제 결과는 받지 않는다(확정은 발행자). services/cardPayLink
      card_pay_url: invoice.card_pay_url || null,
      // 카드 결제 «대금 받는 곳» — 수단별(Stripe / 외부 링크). 설정값, 링크는 비면 공급자.
      card_payees: payeesForPublic(business, senderBlock),
      notify_paid_at: invoice.notify_paid_at,
      notify_payer_name: invoice.notify_payer_name,
      items: (invoice.items || []).map(it => ({
        id: it.id, description: it.description, detail: it.detail,
        quantity: it.quantity, unit_price: it.unit_price, amount: it.amount,
      })),
      installments: (invoice.installments || []).map(i => ({
        id: i.id, installment_no: i.installment_no, label: i.label,
        percent: i.percent, amount: i.amount, due_date: i.due_date,
        status: i.status, paid_at: i.paid_at,
        notify_paid_at: i.notify_paid_at, notify_payer_name: i.notify_payer_name,
        card_pay_url: i.card_pay_url || null,
        // #77 — 발행된 증빙 파일 존재 여부 (다운로드 버튼 표시)
        tax_invoice_file: !!i.tax_invoice_file_id, cash_receipt_file: !!i.cash_receipt_file_id,
        // 회차 증빙 상태 — 발행 여부·날짜만(승인번호는 내보내지 않는다). 공급가·세액은 증빙 큐와 같은 함수(installmentSupplies).
        tax_issued: !!i.tax_invoice_no, tax_invoice_at: i.tax_invoice_no ? i.tax_invoice_at : null,
        cash_issued: !!i.cash_receipt_no,
        supply: publicSupplies.has(i.id) ? publicSupplies.get(i.id) : null,
        vat: publicSupplies.has(i.id) ? roundMoney(Number(i.amount || 0) - publicSupplies.get(i.id), invoice.currency || 'KRW') : null,
      })),
      client: invoice.Client ? {
        display_name: invoice.Client.display_name,
        company_name: invoice.Client.company_name,
        biz_name: invoice.Client.biz_name,
      } : null,
      // 외부 직접입력 수신(클라이언트 없음) 의 표시명 — 헤더 "발신 › 수신" 에서 사용
      recipient_business_name: invoice.recipient_business_name || null,
      // ─── 증빙(세금계산서/현금영수증) — 고객이 공개 페이지에서 직접 입력·확인 (송금완료 알림과 같은 자리) ───
      // 등록 고객은 Client 값으로 prefill, 외부 고객은 invoice.receipt_profile 또는 빈 폼.
      receipt: {
        payment_method: invoice.payment_method,
        receipt_type: invoice.receipt_type,
        // receipt_kind — 증빙 큐(receiptsDue) 와 **같은 술어**로 서버가 판정해 내려준다.
        //   프론트가 tax_invoice_status 를 직접 읽어 자체 판정하면, 옛 데이터나 정기청구처럼
        //   receipt_type 이 'none' 인 건에 대해 큐(대기중)와 상세(발행 대상 아님)가 갈라진다.
        //   → 표시 판정을 서버 단일 원천으로 통일 (운영 피드백 2026-08-03).
        receipt_kind: receiptKindOf(invoice, invoice.Client || null),
        // 이 청구서에서 한국 증빙을 신청할 수 있나 — 우리 회사나 고객이 해외면 신청 칸을 숨긴다(발행된 파일 받기는 그대로)
        applicable: !receiptCountryBlockOf(invoice, invoice.Client || null),
        tax_invoice_status: invoice.tax_invoice_status,
        cash_receipt_status: invoice.cash_receipt_status,
        requested_at: invoice.receipt_requested_at,
        // 고객이 이미 제출한 값(있으면) — 없으면 등록 고객 Client 값으로 prefill 힌트.
        //   ★ 공식은 services/receiptsDue.resolveReceiptProfile 하나뿐이다 (2026-09-01).
        //     여기에 사본을 두면 상세 화면·증빙 큐와 조용히 갈라진다.
        profile: publicRp.profile,
        profile_source: publicRp.source,
        is_registered_client: !!invoice.client_id,
        client_country: invoice.Client?.country || null,
        // #77 — 발행된 증빙 파일 존재 여부 (invoice 레벨, 다운로드 버튼 표시)
        tax_invoice_file: !!invoice.tax_invoice_file_id,
        cash_receipt_file: !!invoice.cash_receipt_file_id,
        // 분할 + 세금계산서 — 발행 방식(회차마다 / 완납 뒤 한 번에). 고객은 «희망», 발행자가 확정(Fable 설계 2026-12-01).
        //   mode null = 선택 대상 아님. 프론트는 이 값만 읽는다(tax_invoice_status 직독 금지).
        issue: publicIssue,
        // 세금계산서 결제 전 발행 — confirmed(발행자 확정·고객 기본값 → «먼저 발행해 드립니다») / requested(고객 희망 → «요청 전달») / can_choose
        timing: publicTiming,
      },
      // ★ 공급자 정보 공식은 services/invoiceSender.senderBlockOf 하나뿐이다 (2026-09-03).
      //   여기에 사본을 두면 PDF·메일과 조용히 갈라진다 — 실제로 갈라져 있었다:
      //   주소·전화·이메일·업태·종목·사업자등록번호가 이 응답에만 없어서 화면이 그릴 수가 없었다.
      sender: senderBlock,
      source_post: sourcePost,
      // 첨부 — «고객에게 보이기» 를 켰고 원본이 지금도 내보낼 수 있는 것만(services/invoiceAttachments 한 곳)
      attachments: await require('../services/invoiceAttachments').publicList(invoice, req.params.token),
    };
    successResponse(res, safe);
  } catch (error) { next(error); }
});

// #77 — 공개 청구서 페이지에서 발행된 증빙 파일(세금계산서/현금영수증) 다운로드.
// 인증 = share_token (공개 청구서와 동일). kind=tax|cash, installId 있으면 회차별.
router.get('/public/:token/receipt-file', async (req, res, next) => {
  try {
    const invoice = await require('../services/sealedAttrs').findByToken(Invoice, 'share_token', req.params.token);
    if (!invoice || invoice.status === 'draft' || invoice.status === 'canceled') {
      return errorResponse(res, 'not_found', 404);
    }
    if (invoice.share_expires_at && new Date(invoice.share_expires_at) < new Date()) {
      return errorResponse(res, 'share_expired', 410);
    }
    const kind = req.query.kind === 'cash' ? 'cash' : 'tax';
    const installId = req.query.installId ? Number(req.query.installId) : null;
    let fileId = null;
    if (installId) {
      const inst = await InvoiceInstallment.findOne({
        where: { id: installId, invoice_id: invoice.id },
        attributes: ['tax_invoice_file_id', 'cash_receipt_file_id'],
      });
      if (inst) fileId = kind === 'cash' ? inst.cash_receipt_file_id : inst.tax_invoice_file_id;
    } else {
      fileId = kind === 'cash' ? invoice.cash_receipt_file_id : invoice.tax_invoice_file_id;
    }
    if (!fileId) return errorResponse(res, 'receipt_file_not_found', 404);

    const { File } = require('../models');
    const file = await File.findOne({ where: { id: fileId, business_id: invoice.business_id, deleted_at: null } });
    if (!file) return errorResponse(res, 'file_not_found', 404);

    const fs = require('fs');
    const path = require('path');
    const abs = path.isAbsolute(file.file_path) ? file.file_path : path.join(__dirname, '..', file.file_path);
    if (!fs.existsSync(abs)) return errorResponse(res, 'file_missing_on_disk', 410);
    res.setHeader('Content-Type', file.mime_type || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.file_name)}`);
    fs.createReadStream(abs).pipe(res);
  } catch (error) { next(error); }
});

// 고객 송금완료 알림 → 발행자(owner/admin/청구담당자)에게 실제 알림(OS push + 알림함) 발송.
// feedback_notify_trigger_required — 옛 notify-paid 는 inbox:refresh socket 만 보내 알림이 영영 0 이던 회귀.
async function notifyOwnerPaymentNotified(invoice, { label, payerName, ioApp }) {
  try {
    const { notifyMany } = require('./notifications');
    const { resolveBillingRecipients } = require('../services/billingRecipients');
    // 수신자: owner/admin 멤버 + 청구 담당자(owner_user_id) + 워크스페이스 기본 청구담당자
    const { userIds, workspaceName } = await resolveBillingRecipients(invoice);
    if (userIds.length === 0) return;
    await notifyMany({
      userIds,
      businessId: invoice.business_id, eventKind: 'invoice', bypassQuiet: 'always',   // 고객 입금 소식은 «청구·결제» 줄 — payment 는 PlanQ 요금(못 끄는 칸)
      titleSpec: { feature: 'bill', action: 'bill_payment_notice' },
      body: tr(`${invoice.invoice_number}${label ? ` ${label}` : ''} — ${payerName ? `${payerName} 님이` : '고객이'} 송금 완료를 알렸습니다. 입금 확인 후 처리해주세요.`,
        `${invoice.invoice_number}${label ? ` ${label}` : ''} — ${payerName || 'The client'} says the transfer is done. Please confirm the deposit.`),
      link: `${appUrl()}/bills?tab=invoices&invoice=${invoice.id}`,
      ctaLabel: CTA.viewInvoice,
      workspaceName,
      entityType: 'invoice', entityId: invoice.id, ioApp,
    });
  } catch (e) { console.warn('[notify-paid owner notify]', e.message); }
}

// POST /api/invoices/public/:token/notify-paid — 익명 송금 완료 알림
// body: { installment_id?, payer_name?, payer_memo? }
router.post('/public/:token/notify-paid', async (req, res, next) => { // audit-exempt: 고객 입금 통보는 bill_events(payment_notified) 가 원장 — 확정은 mark-paid 가 기록
  try {
    const invoice = await require('../services/sealedAttrs').findByToken(Invoice, 'share_token', req.params.token);
    if (!invoice) return errorResponse(res, 'not_found', 404);
    if (invoice.status === 'draft' || invoice.status === 'canceled' || invoice.status === 'paid') {
      return errorResponse(res, 'not_available', 400);
    }
    if (invoice.share_expires_at && new Date(invoice.share_expires_at) < new Date()) {
      return res.status(410).json({ success: false, code: 'share_expired', message: 'This share link has expired.' });
    }
    const installmentId = req.body?.installment_id ? Number(req.body.installment_id) : null;
    const payerName = req.body?.payer_name ? String(req.body.payer_name).slice(0, 80).trim() : null;
    const payerMemo = req.body?.payer_memo ? String(req.body.payer_memo).slice(0, 200).trim() : null;

    if (installmentId) {
      const inst = await InvoiceInstallment.findOne({ where: { id: installmentId, invoice_id: invoice.id } });
      if (!inst) return errorResponse(res, 'installment_not_found', 404);
      if (inst.status === 'paid' || inst.status === 'canceled') {
        return errorResponse(res, 'installment_not_available', 400);
      }
      // 동일 5분 내 중복 클릭은 silently 성공 (1회만 기록 + 1회만 알림)
      const recentMs = inst.notify_paid_at ? Date.now() - new Date(inst.notify_paid_at).getTime() : Infinity;
      const isFresh = recentMs > 5 * 60 * 1000;
      if (isFresh) {
        await inst.update({
          notify_paid_at: new Date(),
          notify_payer_name: payerName,
          payer_memo: payerMemo || inst.payer_memo,
        });
      }
      // 카드 메타 갱신 (notified)
      await updateInvoiceChatCards(invoice.id, {
        last_notify_at: new Date().toISOString(),
        last_notify_installment_id: inst.id,
        last_notify_label: inst.label,
        status: invoice.status,
      });
      // 확인필요 자동 갱신 (발행자 측)
      const io = req.app.get('io');
      if (io) io.to(`business:${invoice.business_id}`).emit('inbox:refresh', { reason: 'invoice_notify_paid', invoice_id: invoice.id, installment_id: inst.id });
      // 발행자 알림 — 중복 클릭 spam 방지: 신규 알림일 때만 (recentMs 가드 안)
      if (isFresh) {
        await notifyOwnerPaymentNotified(invoice, { label: inst.label, payerName, ioApp: req.app });
        // Q Bill 타임라인 — 고객 입금 통보(미확정. owner mark-paid 시 paid_partial/full). actor=null(고객).
        await logBillEvent('invoice', invoice.id, 'commented', { detail: { kind: 'payment_notified', installment_no: inst.installment_no, label: inst.label, payer_name: payerName, amount: inst.amount } });
      }
      return successResponse(res, { notified: true, installment_id: inst.id }, 'Notified');
    }

    // 단일 발행 (또는 분할인데 회차 미지정 시 invoice 자체 마킹)
    const recentMs = invoice.notify_paid_at ? Date.now() - new Date(invoice.notify_paid_at).getTime() : Infinity;
    const isFresh = recentMs > 5 * 60 * 1000;
    if (isFresh) {
      await invoice.update({
        notify_paid_at: new Date(),
        notify_payer_name: payerName,
      });
    }
    await updateInvoiceChatCards(invoice.id, {
      last_notify_at: new Date().toISOString(),
      last_notify_installment_id: null,
      status: invoice.status,
    });
    const io = req.app.get('io');
    if (io) io.to(`business:${invoice.business_id}`).emit('inbox:refresh', { reason: 'invoice_notify_paid', invoice_id: invoice.id });
    // 발행자 알림 — 중복 클릭 spam 방지: 신규 알림일 때만
    if (isFresh) {
      await notifyOwnerPaymentNotified(invoice, { label: null, payerName, ioApp: req.app });
      // Q Bill 타임라인 — 고객 입금 통보(미확정). actor=null(고객).
      await logBillEvent('invoice', invoice.id, 'commented', { detail: { kind: 'payment_notified', payer_name: payerName, amount: invoice.grand_total } });
    }
    return successResponse(res, { notified: true }, 'Notified');
  } catch (error) { next(error); }
});

// ─── 공개 카드결제 (Stripe Hosted Checkout) — 워크스페이스 merchant ───
// POST /api/invoices/public/:token/stripe-checkout  body: { installment_id }
//   비인증(share_token). 회차 단위 결제. 성공은 워크스페이스 webhook 이 markInstallmentPaid 로 착지(진실원천).
//   외부 Stripe API 호출(세션 생성) → 남용 방지 per-IP rate-limit (운영 안정성 1번).
const publicStripeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1시간
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `pub-stripe-${ipKeyGenerator(req.ip)}`,
  message: { success: false, message: 'too_many_requests' },
});
router.post('/public/:token/stripe-checkout', publicStripeLimiter, async (req, res, next) => { // audit-exempt: 세션 시작은 bill_events(stripe_checkout_started) 가 원장 — 확정은 webhook 이 기록
  try {
    const invoice = await require('../services/sealedAttrs').findByToken(Invoice, 'share_token', req.params.token);
    if (!invoice) return errorResponse(res, 'not_found', 404);
    if (invoice.status === 'draft' || invoice.status === 'canceled' || invoice.status === 'paid') {
      return errorResponse(res, 'not_available', 400);
    }
    if (invoice.share_expires_at && new Date(invoice.share_expires_at) < new Date()) {
      return res.status(410).json({ success: false, code: 'share_expired', message: 'This share link has expired.' });
    }
    // 분할이면 회차(installment) 단위, 단일 발행이면 invoice 단위. 회차/invoice 에 세션 저장(이중결제 재사용 가드).
    const isSplit = invoice.installment_mode === 'split';
    let inst = null, amount, productName, existingSessionId;
    if (isSplit) {
      const installmentId = req.body?.installment_id ? Number(req.body.installment_id) : null;
      if (!installmentId) return errorResponse(res, 'installment_id_required', 400);
      inst = await InvoiceInstallment.findOne({ where: { id: installmentId, invoice_id: invoice.id } });
      if (!inst) return errorResponse(res, 'installment_not_found', 404);
      if (inst.status === 'paid' || inst.status === 'canceled') return errorResponse(res, 'installment_not_available', 400);
      amount = Number(inst.amount);
      productName = `${invoice.invoice_number || 'Invoice'} · ${inst.label}`;
      existingSessionId = inst.stripe_session_id;
    } else {
      amount = Number(invoice.grand_total);
      productName = `${invoice.invoice_number || 'Invoice'}`;
      existingSessionId = invoice.stripe_session_id;
    }

    // ★ 2026-09-15 — 여기도 게이트가 없었다. 목록 응답(`stripe_enabled`)으로 버튼만 숨기고 있어,
    //   **웹훅 비밀이 없는 상태**에서도 세션이 만들어졌다 — 고객은 카드로 냈는데 확정 경로가 없어
    //   청구서는 영영 미결제로 남는다(이 파일 위쪽 `isStripeEnabled` 주석이 경고하던 바로 그 모양).
    //   화면과 **같은 술어**를 서버에서도 건다.
    const { isStripeEnabled: cardOn } = require('../services/stripeService');
    if (!(await cardOn('workspace', invoice.business_id))) {
      return errorResponse(res, 'card_payment_disabled', 403);
    }

    const { startWorkspaceInvoiceCheckout } = require('../services/stripeCheckoutService');
    const APP_URL = appUrl();
    const back = `${APP_URL}/public/invoices/${invoice.share_token}`;
    try {
      const { url, session_id } = await startWorkspaceInvoiceCheckout({
        businessId: invoice.business_id,
        invoiceId: invoice.id,
        installmentId: inst ? inst.id : null,
        amount,
        currency: invoice.currency || 'KRW',
        productName,
        existingSessionId,
        successUrl: `${back}?stripe=success`,
        cancelUrl: `${back}?stripe=cancel`,
      });
      // 세션 id 저장 — 분할=회차, 단일=invoice
      if (inst) await inst.update({ stripe_session_id: session_id });
      else await invoice.update({ stripe_session_id: session_id });
      // 타임라인 — 카드결제 세션 시작(고객). actor=null. 확정은 webhook 의 paid_full/partial.
      await logBillEvent('invoice', invoice.id, 'commented', {
        detail: { kind: 'stripe_checkout_started', installment_no: inst ? inst.installment_no : null, label: inst ? inst.label : null, amount },
      });
      return successResponse(res, { url, session_id });
    } catch (e) {
      if (e.code === 'STRIPE_NOT_CONFIGURED') return errorResponse(res, 'stripe_not_configured', 400);
      if (e.code === 'INVALID_AMOUNT') return errorResponse(res, 'invalid_amount', 400);
      throw e;
    }
  } catch (error) { next(error); }
});

// POST /api/invoices/public/:token/receipt-request — 익명 증빙(세금계산서/현금영수증) 신청·확인
// 고객이 공개 결제 페이지에서 자기 증빙정보를 직접 입력·확인 → owner 가 확인된 정보로 발행 (오타·세무 리스크 차단)
// body: { biz_type:'business'|'individual',
//         biz_name, biz_tax_id, biz_ceo, biz_category, biz_item, biz_address, tax_email,   // 사업자(세금계산서)
//         cr_purpose:'income_deduction'|'expense_proof', cr_identifier,                     // 개인(현금영수증)
//         requested_by_name }
// 무인증인데 제출마다 팀 알림(notifyMany → 푸시·메일)이 나간다 → 전용 per-IP 한도(운영 안정성 1번).
//   고객이 오타를 고쳐 다시 내는 몇 번은 넉넉히 통과하고, 스크립트 반복은 막는다.
const publicReceiptLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1시간
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `pub-receipt-${ipKeyGenerator(req.ip)}`,
  message: { success: false, message: 'too_many_requests' },
});
router.post('/public/:token/receipt-request', publicReceiptLimiter, async (req, res, next) => {
  try {
    const invoice = await require('../services/sealedAttrs').findByToken(Invoice, 'share_token', req.params.token);
    if (!invoice) return errorResponse(res, 'not_found', 404);
    if (invoice.status === 'draft' || invoice.status === 'canceled') {
      return errorResponse(res, 'not_available', 400);
    }
    if (invoice.share_expires_at && new Date(invoice.share_expires_at) < new Date()) {
      return res.status(410).json({ success: false, code: 'share_expired', message: 'This share link has expired.' });
    }
    // 받아 놓고 증빙 목록에 안 뜨는 신청을 만들지 않는다 — 해외 회사·해외 고객
    await attachSellerCountry(invoice);
    const buyer = invoice.client_id ? await Client.findOne({ where: { id: invoice.client_id, business_id: invoice.business_id }, attributes: ['id', 'country'] }) : null;
    if (receiptCountryBlockOf(invoice, buyer)) return errorResponse(res, 'receipt_not_applicable', 400);
    const b = req.body || {};
    const bizType = b.biz_type === 'individual' ? 'individual' : 'business';
    const s = (v, n) => (v == null ? null : String(v).trim().slice(0, n) || null);
    const digits = (v) => (v == null ? '' : String(v).replace(/[^0-9]/g, ''));

    let profile, receiptType, statusPatch;
    if (bizType === 'business') {
      const taxId = digits(b.biz_tax_id);
      if (!isValidKrBizNo(taxId)) return errorResponse(res, 'invalid_biz_tax_id', 400); // 사업자등록번호 10자리 + 체크섬
      if (!s(b.biz_name, 200)) return errorResponse(res, 'biz_name_required', 400);
      const taxEmail = s(b.tax_email, 200);
      if (taxEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(taxEmail)) return errorResponse(res, 'invalid_tax_email', 400);
      profile = {
        biz_type: 'business',
        biz_name: s(b.biz_name, 200),
        biz_tax_id: taxId,
        biz_ceo: s(b.biz_ceo, 100),
        biz_category: s(b.biz_category, 100), // 업태
        biz_item: s(b.biz_item, 100),         // 종목
        biz_address: s(b.biz_address, 500),
        tax_email: taxEmail,
        requested_by_name: s(b.requested_by_name, 80), // 담당자명
        contact_phone: s(b.contact_phone, 40),          // 담당자 연락처
      };
      receiptType = 'tax_invoice';
      // 이미 발행된 증빙을 «대기» 로 되돌리지 않는다 — 고객이 정보를 다시 내도 발행 사실은 그대로(Fable 2026-12-01 실측:
      //   발행 뒤 재제출로 status 가 pending 이 되어 증빙 큐(발행번호로 판정)와 프로젝트 단계(상태로 판정)가 갈라졌다).
      statusPatch = (invoice.tax_invoice_status === 'issued' || invoice.tax_invoice_external_id) ? {} : { tax_invoice_status: 'pending' };
    } else {
      const ident = digits(b.cr_identifier);
      if (ident.length < 8) return errorResponse(res, 'invalid_cr_identifier', 400); // 휴대폰/사업자번호
      profile = {
        biz_type: 'individual',
        cr_purpose: b.cr_purpose === 'expense_proof' ? 'expense_proof' : 'income_deduction',
        cr_identifier: ident,
        requested_by_name: s(b.requested_by_name, 80),
      };
      receiptType = 'cash_receipt';
      statusPatch = (invoice.cash_receipt_status === 'issued' || invoice.cash_receipt_no) ? {} : { cash_receipt_status: 'pending' };
    }

    // 분할 + 세금계산서면 고객의 «희망» 발행 방식(회차마다 / 완납 뒤 한 번에)을 같이 받는다 — 발행자가 최종 확정.
    //   잠겼으면(이미 발행·발행자가 정함) 조용히 무시하고 증빙 정보 제출은 그대로 받는다(제출을 실패시키면 정보까지 잃는다).
    // meta 는 통째로 덮이므로 receipt_issue·receipt_timing 을 한 객체에 모아 **한 번의 update** 로 쓴다(Fable 2026-12-07).
    let nextMeta = null;
    let issueModeIgnored = false;
    const wantMode = RECEIPT_ISSUE_MODES.includes(b.issue_mode) ? b.issue_mode : null;
    const needInsts = (wantMode && receiptType === 'tax_invoice' && invoice.installment_mode === 'split')
      || (receiptType === 'tax_invoice' && b.timing !== undefined);
    const insts = needInsts ? await taxMarksOf(invoice) : [];
    if (wantMode && receiptType === 'tax_invoice' && invoice.installment_mode === 'split') {
      if (receiptIssueLockOf(invoice, insts, 'client') || await require('../services/hometaxBulk').hasOpenLine(invoice.id)) issueModeIgnored = true;
      else nextMeta = { ...(invoice.meta || {}), receipt_issue: { mode: wantMode, by: 'client', at: new Date().toISOString() } };
    }
    const issueChosen = nextMeta ? nextMeta.receipt_issue.mode : null;
    // 세금계산서 발행 시점 «희망» — 화이트리스트 2값. 발행자가 정했거나·이미 발행·미결제 발송 상태가 아니면 조용히 무시(제출은 받는다).
    //   고객 기본값(clients)은 여기서 절대 바꾸지 않는다(링크 소지자 누구나 부를 수 있다 — FIX_0AB B-⑤).
    let timingIgnored = false;
    const wantTiming = RECEIPT_TIMINGS.includes(b.timing) ? b.timing : null;
    if (wantTiming && receiptType === 'tax_invoice') {
      if (receiptTimingLockOf(invoice, insts, 'client')) timingIgnored = true;
      else nextMeta = { ...(nextMeta || invoice.meta || {}), receipt_timing: { mode: wantTiming, by: 'client', at: new Date().toISOString() } };
    }
    const timingChosen = nextMeta && nextMeta.receipt_timing && !timingIgnored && wantTiming ? wantTiming : null;
    const issuePatch = nextMeta ? { meta: nextMeta } : {};

    await invoice.update({
      receipt_type: receiptType,
      receipt_profile: profile,
      receipt_requested_at: new Date(),
      ...statusPatch,
      ...issuePatch,
    });

    // ★ 고객 마스터(clients)는 고치지 않는다(FIX_0AB B-⑤) — 링크가 전달되면 제3자가 고객 정보·세금계산서 수신 메일을
    //   바꿀 수 있었다. 재입력 방지는 같은 고객의 **직전 제출본**으로 채운다(receiptsDue.loadPriorReceiptProfiles).
    //   마스터 갱신은 멤버 화면(고객 상세)의 몫이다.

    // owner/멤버 알림 — 증빙 신청 도착
    try {
      const { Op } = require('sequelize');
      const { BusinessMember, Business } = require('../models');
      const { notifyMany } = require('./notifications');
      const biz = await Business.findByPk(invoice.business_id, { attributes: ['name', 'brand_name'] });
      // 받는 사람 = 청구를 처리할 수 있는 사람(owner/admin·청구 담당) — 일반 멤버 전원이 아니다(2026-10-23 D1)
      const { userIds: billIds } = await require('../services/billingRecipients').resolveBillingRecipients(invoice);
      const members = billIds.map((user_id) => ({ user_id }));
      const kindL = kindLabelOf(receiptType === 'tax_invoice' ? 'tax' : 'cash');
      notifyMany({
        userIds: members.map((m) => m.user_id),
        businessId: invoice.business_id, eventKind: 'tax_invoice',
        title: tr(`${kindL.ko} 발행 요청 도착`, `${kindL.en} requested`),
        // 분할 발행 방식 희망이 바뀌면 증빙 큐의 회차 행이 들어가거나 빠진다 — 발행자가 알 수 있게 알림에 같이 적는다
        body: tr(`${invoice.invoice_number} — 고객이 ${kindL.ko} 정보를 확인·제출했습니다${issueChosen ? ` (희망 발행 방식: ${issueChosen === 'once' ? '한 번에' : '회차마다'})` : ''}${timingChosen === 'before_payment' ? ' · 결제 전에 세금계산서를 먼저 받기를 요청했습니다' : ''}`,
          `${invoice.invoice_number} — the client confirmed and submitted their ${kindL.en.toLowerCase()} details${issueChosen ? ` (preferred: ${issueChosen === 'once' ? 'all at once' : 'one per installment'})` : ''}${timingChosen === 'before_payment' ? ' · they asked to receive the tax invoice before paying' : ''}`),
        link: `${appUrl()}/bills?tab=invoices&invoice=${invoice.id}`,
        ctaLabel: CTA.viewInvoice,
        workspaceName: biz?.brand_name || biz?.name || null,
      }).catch((e) => console.warn('[notify receipt]', e.message));
    } catch (e) { console.warn('[receipt notify outer]', e.message); }

    const io = req.app.get('io');
    if (io) io.to(`business:${invoice.business_id}`).emit('inbox:refresh', { reason: 'receipt_requested', invoice_id: invoice.id });

    require('../services/auditService').logAudit(req, { action: 'invoice.receipt_request', targetType: 'invoice', targetId: invoice.id, businessId: invoice.business_id, newValue: { receipt_type: receiptType, client_id: invoice.client_id || null, ...(issueChosen ? { issue_mode: issueChosen } : {}), ...(timingChosen ? { timing: timingChosen } : {}) } }); // 무인증 — 번호·식별값은 싣지 않는다
    return successResponse(res, { receipt_type: receiptType, requested: true, ...(issueModeIgnored ? { issue_mode_ignored: true } : {}), ...(timingIgnored ? { timing_ignored: true } : {}) }, 'Receipt requested');
  } catch (error) { next(error); }
});

// ─── PDF 다운로드 (멤버) — /:businessId 매칭보다 먼저 ───
// 라우트 등록 순서 때문에 위에 (public/* 와 같이 :businessId 매칭 회피)

// ─── PDF 다운로드 (익명 — share_token) ───
// /:businessId 매칭보다 먼저
router.get('/public/:token/pdf', async (req, res, next) => {
  try {
    const inv = await require('../services/sealedAttrs').findByToken(Invoice, 'share_token', req.params.token);
    if (!inv) return errorResponse(res, 'not_found', 404);
    {
      const { shareOpenReason } = require('../services/shareOpenable');
      const why = shareOpenReason('invoice', inv);
      if (why === 'expired') {
        return res.status(410).json({ success: false, code: 'share_expired', message: 'This share link has expired.' });
      }
      if (why === 'not_issued') return errorResponse(res, 'not_available', 404);
      if (why) return errorResponse(res, 'not_found', 404);
    }
    const { pdf, invoice } = await buildInvoicePdf(inv.id);
    res.setHeader('Content-Type', 'application/pdf');
    const asciiName = (invoice.invoice_number || 'invoice').replace(/[^\w-]/g, '_').slice(0, 80) || 'invoice';
    res.setHeader('Content-Disposition', `attachment; filename="${asciiName}.pdf"`);
    res.send(pdf);
  } catch (err) { next(err); }
});

// N+47 — Smart Routing auth-check. 멤버 또는 invoice 의 client_id 본인이면 in-app 진입.
// /:businessId 매칭보다 먼저 등록 — public/* 패턴 우선.
// ★ appUrl 에 청구서의 워크스페이스(?ws=)를 싣는다 (2026-10-14 운영 신고) — 경로뿐이면 화면은 **지금** 워크스페이스에서
//   그 id 를 찾는다. 고객 최정우님(자기 워크스페이스 기율법률 owner)이 워프로랩 청구서 링크를 열자 기율법률의 Q bill 로 가서
//   «찾을 수 없음» 이었다. 화면(utils/workspaceLink.openAppLink)이 먼저 그 워크스페이스로 전환하고 연다. 다른 auth-check 도 같다.
router.get('/public/:token/auth-check', authenticateToken, async (req, res, next) => {
  try {
    const invoice = await require('../services/sealedAttrs').findByToken(Invoice, 'share_token', req.params.token);
    if (!invoice) return errorResponse(res, 'not_found', 404);
    const { checkShareExpiry } = require('../services/share_helper');
    if (checkShareExpiry(invoice, res)) return;
    // 멤버 또는 platform_admin → in-app 청구서 탭
    const isPlatformAdmin = req.user.platform_role === 'platform_admin';
    const bm = isPlatformAdmin ? null : await require('../models').BusinessMember.findOne({
      where: { user_id: req.user.id, business_id: invoice.business_id },
    });
    let canAccess = isPlatformAdmin || !!bm;
    // 또는 client 본인 — client_id 매칭
    if (!canAccess && invoice.client_id) {
      const client = await require('../models').Client.findOne({
        where: { id: invoice.client_id, user_id: req.user.id, status: 'active' },
      });
      if (client) canAccess = true;
    }
    return successResponse(res, {
      canAccess,
      appUrl: canAccess ? require('../services/notification_link').withWorkspace(`/bills?tab=invoices&invoice=${invoice.id}`, invoice.business_id) : null,
    });
  } catch (err) { next(err); }
});

// List invoices — client 면 자기 client_id 의 invoice 만
router.get('/:businessId', authenticateToken, attachWorkspaceScope(), requireMenu('qbill', 'read', { allowNonMember: true }), async (req, res, next) => {
  try {
    const baseWhere = await invoiceListWhere(req.user.id, Number(req.params.businessId), req.scope);
    if (!baseWhere) return errorResponse(res, 'forbidden', 403);
    // 운영 #274 — 사용자 필터를 **교집합**으로 얹는다. `where.status = ...` 로 대입하면
    //   invoiceListWhere 가 심은 가시성 술어(고객에게 draft 숨김)를 통째로 덮어써서
    //   `?status=draft` 한 방으로 우회된다(Fable 게이트 실측 유출). 접근 제어는 항상 AND 다.
    // 운영 #274 — 사용자 필터는 **교집합**으로 얹는다. `where.status = ...` 대입은
    //   가시성 술어를 덮어써 `?status=draft` 우회를 만든다(Fable 게이트 실측).
    //   술어 자체도 Op.and 안에 있어 대입으로는 지워지지 않지만, 여기서도 AND 로 얹어 이중으로 막는다.
    const where = { ...baseWhere };
    if (req.query.status) {
      where[Op.and] = [...(where[Op.and] || []), { status: String(req.query.status) }];
    }

    const invoices = await Invoice.findAll({
      where,
      include: [
        // `country` 는 receiptKindOf 술어의 입력이다 — 빼면 비KR 사업자가 `!client.country` 분기로
        //   흘러 목록만 'tax' 로 판정된다(상세와 불일치). 술어 입력은 전 라우트에서 같아야 한다.
        // tax_invoice_before_payment 는 receiptTimingOf(결제 전 발행) 술어의 입력 — 목록 행의 «발행번호 입력» 버튼이 상세와 같은 판정을 쓴다
        { model: Client, attributes: ['id', 'display_name', 'company_name', 'biz_name', 'biz_tax_id', 'is_business', 'country', 'tax_invoice_before_payment', 'tax_invoice_email', 'billing_contact_email', 'invite_email'] },
        { model: InvoiceItem, as: 'items' },
        { model: InvoiceInstallment, as: 'installments', separate: true, order: [['installment_no', 'ASC']] },
        { model: Post, as: 'sourcePost', attributes: ['id', 'category', 'title', 'status', 'share_token'], required: false },
      ],
      order: [['created_at', 'DESC']]
    });
    // 드로어는 목록 행을 initialInvoice 로 먼저 그린다 — 여기에 receipt_kind 가 없으면
    //   상세 응답이 도착하기 전까지 "발행 대상 아님" 이 깜빡인다. 상세와 같은 술어로 파생.
    await attachSellerCountry(invoices);
    const priorOf = await loadPriorReceiptProfiles(invoices);   // B-⑤ 직전 제출본(배치 한 쿼리)
    successResponse(res, invoices.map((inv) => {
      const j = inv.toJSON();
      j.receipt_kind = receiptKindOf(inv, inv.Client || null);
      j.payer_code = payerCodeOf(inv, inv.Client || null);   // #274
      // 목록·결제 추적의 바로 처리 버튼(결제 완료·발행번호 입력)이 상세와 같은 판정을 쓰게 — 상세 GET 과 같은 두 함수
      j.receipt_issue = issuerIssueView(inv, inv.installments || [], j.receipt_kind);
      j.receipt_timing = issuerTimingView(inv, inv.Client || null, inv.installments || [], j.receipt_kind);
      // 발행번호 입력 창이 «받는 곳» 을 적는다(외부 발송 확인 규칙) — 증빙 탭·발송과 같은 함수
      j.receipt_notify_email = resolveReceiptNotifyEmailSync(inv, inv.Client || null);
      const rp = resolveReceiptProfile(inv, inv.Client || null, priorOf(inv));
      j.receipt_profile_effective = rp.profile;
      j.receipt_profile_source = rp.source;
      // 연체 기준일·다음 기한 — 분할은 회차로 본다(services/invoiceOverdue 한 곳). 화면의 «N일 지남» 은 이것으로 센다.
      j.overdue_due_date = overdueDueDate(inv, inv.installments || []);
      j.next_due_date = nextDueDate(inv, inv.installments || []);
      return invoiceForViewer(req.scope, j);
    }));
  } catch (error) {
    next(error);
  }
});

// Create invoice (Invoice + Items 를 단일 transaction 으로 원자화)
// ─── 청구서 복사 (2026-09-22) ───
// POST /api/invoices/:businessId/:id/duplicate
//
// Irene: *"다른 메뉴도 복사해야 하는데 … 전체적으로 통일해서 넣어줘."*
// 계약은 문서·업무와 **같다** (CLAUDE.md 「복사는 내용만 가져오고 이력은 두고 온다」):
//
//   따라간다 — 고객 · 제목 · 품목 · 금액/세율/통화 · 메모 · 결제조건 · 받는 사람 정보 ·
//             담당자 · 프로젝트/출처 문서 연결 · 증빙 의향(receipt_type) · 분할 «계획»(회차·라벨·비율·금액)
//   두고 온다 — **번호(새로 채번)** · 발행/전송/열람/입금 시각 · 결제 상태·입금액 ·
//             세금계산서·현금영수증 번호와 발급 이력 · 공유 토큰 · Stripe 세션 · 알림 기록 · 멱등키 · 상태 이력
//
// ★ 번호를 그대로 복사하면 **같은 번호의 청구서가 둘**이 된다 — 회계에서 그건 중복 발행이다.
// ★ 회차의 «계획»(몇 회에 얼마)은 내용이고, 회차의 «결제·증빙 마킹»은 이력이다. 계획만 가져온다.
// ★ 복사본은 항상 `draft` 로 시작한다. 발행은 사람이 다시 누른다(증빙·메일이 나가는 행위다).
// 사업자등록증 읽기 — 청구서 발행 창의 «누락 보완»·외부 수신 칸을 채운다(저장 없음). 본문·한도는 services/bizRegRead 한 벌
//   (고객 정보 문 POST /api/sale/:biz/bizreg-read 와 같은 하루 몫). 권한은 청구서 쓰기 — qsale 쓰기와 포함 관계가 아니라 문이 둘이다.
// audit-exempt: 읽기만 한다 — 등록증을 AI 로 읽어 값을 돌려줄 뿐 저장·변경이 없다
router.post('/:businessId/bizreg-read', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), ...require('../services/bizRegRead').readMiddlewares);

router.post('/:businessId/:id/duplicate', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const src = await Invoice.findOne({
      where: { id: req.params.id, business_id: req.params.businessId },
      include: [{ model: InvoiceItem, as: 'items' }],
      transaction: t,
    });
    if (!src) { await t.rollback(); return errorResponse(res, 'not_found', 404); }

    // ★ 계좌 스냅샷은 **발행 시점의 사실**이다 — 원본 것을 물려주면 그 사이 계좌를 바꿨을 때
    //   복사본이 옛 계좌를 그대로 고객에게 보낸다. 생성 라우트와 같은 방식으로 지금 시점에 다시 뜬다.
    const business = await Business.findByPk(req.params.businessId, { transaction: t });
    const bank_snapshot = business ? {
      bank_name: business.bank_name,
      account_number: business.bank_account_number,
      account_holder: business.bank_account_name || business.name,
    } : src.bank_snapshot;

    const copyReceipt = await storableReceiptType({ businessId: src.business_id, clientId: src.client_id, receiptType: src.receipt_type, transaction: t });
    // 번호 충돌(스냅샷 밖에서 같은 꼬리가 커밋된 희귀한 경우)은 SAVEPOINT 로 새 번호 재시도 — 500 이 아니다(Fable 2026-10-23).
    const copy = await withInvoiceNumber(Number(req.params.businessId), t, (invoice_number, sp) => Invoice.create({
      business_id: src.business_id,
      client_id: src.client_id,
      invoice_number,                      // ★ 새 번호
      title: `${String(src.title || '').slice(0, 180)} (복사)`.slice(0, 200),
      due_date: null,                      // 날짜는 리셋 — 업무 복사와 같은 규칙
      recipient_email: src.recipient_email,
      recipient_business_name: src.recipient_business_name,
      recipient_business_number: src.recipient_business_number,
      notes: src.notes,
      payment_terms: src.payment_terms,
      created_by: req.user.id,
      owner_user_id: src.owner_user_id || req.user.id,
      installment_mode: src.installment_mode,
      bank_snapshot,
      vat_rate: src.vat_rate,
      tax_mode: src.tax_mode,              // ★ 기준도 옮긴다 — 안 옮기면 세금 포함 청구서가 별도로 복사돼 금액이 커진다(Fable 고칠 점 8)
      // 금액은 아래에서 품목으로 **재계산**해 덮어쓴다(생성 라우트와 같은 공식).
      //   원본 금액을 그대로 옮기면 원본이 어긋나 있을 때 그 오류까지 복사된다.
      subtotal: 0, total_amount: 0, tax_amount: 0, grand_total: 0,
      source_post_id: src.source_post_id,
      project_id: src.project_id,
      quote_id: src.quote_id,
      currency: src.currency,
      receipt_type: copyReceipt,
      receipt_profile: src.receipt_profile,
      status: 'draft',                     // ★ 발행은 사람이 다시 누른다
      paid_amount: 0,
      ...(copyReceipt === 'tax_invoice' ? { tax_invoice_status: 'pending' } : {}),
      ...(copyReceipt === 'cash_receipt' ? { cash_receipt_status: 'pending' } : {}),
    }, { transaction: sp }));

    // 품목 — 내용이므로 그대로. 금액은 생성 라우트와 **같은 공식**으로 다시 센다.
    const items = src.items || [];
    const cur = src.currency || 'KRW';
    let subtotal = 0;
    for (const it of items) {
      const unitPrice = roundMoney(it.unit_price || 0, cur);
      const amount = roundMoney(Number(it.quantity || 1) * unitPrice, cur);
      subtotal = roundMoney(subtotal + amount, cur);
      await InvoiceItem.create({
        invoice_id: copy.id,
        description: it.description, detail: it.detail,
        quantity: it.quantity, unit_price: unitPrice, amount,
        sort_order: it.sort_order,
      }, { transaction: t });
    }
    const vatRateNum = Number(src.vat_rate ?? 0.1);
    // 항목 합 → 공급가·세액·합계 (services/taxCalc 한 함수 — 생성·수정과 같은 규칙)
    const split = splitTax({ amount: subtotal, rate: vatRateNum, mode: src.tax_mode, currency: cur });
    const taxAmount = split.tax;
    const grandTotal = split.total;
    subtotal = split.subtotal;
    await copy.update({ subtotal, total_amount: subtotal, tax_amount: taxAmount, grand_total: grandTotal }, { transaction: t });

    // 회차 — **계획만** 가져오고 결제·증빙 마킹은 두고 온다
    let instCount = 0;
    let instAllocated = 0;
    // 범위는 **부모가 이미 걸었다** — `src` 는 위에서 `business_id: req.params.businessId` 로 찾은 청구서다.
    //   그 id 로만 좁히므로 남의 워크스페이스 회차가 섞일 수 없다(business_id 를 여기 또 적지 않는다).
    const srcInst = await InvoiceInstallment.findAll({
      where: { invoice_id: src.id, /* business_id: 부모 청구서가 이미 확인함 */ },
      order: [['installment_no', 'ASC']], transaction: t,
    });
    for (let k = 0; k < srcInst.length; k += 1) {
      const inst = srcInst[k];
      // 마지막 회차가 잔여를 흡수한다(생성·수정 라우트와 같은 규칙) — 회차 합 == grand_total
      const instAmount = k < srcInst.length - 1
        ? roundMoney(grandTotal * Number(inst.percent || 0) / 100, cur)
        : roundMoney(grandTotal - instAllocated, cur);
      instAllocated = roundMoney(instAllocated + instAmount, cur);
      await InvoiceInstallment.create({
        invoice_id: copy.id,
        installment_no: inst.installment_no,
        label: inst.label,
        percent: inst.percent,
        amount: instAmount,
        due_date: null,                    // 날짜 리셋
        milestone_ref: inst.milestone_ref,
        status: 'pending',
      }, { transaction: t });
      instCount += 1;
    }
    // 첨부 연결도 따라간다(복사 계약) — 포인터 행만, 지워졌거나 복사하는 사람이 못 읽는 원본은 건너뛴다
    await require('../services/invoiceAttachments').copyForDuplicate({ srcInvoiceId: src.id, copy, user: req.user, transaction: t });

    await t.commit();

    const full = await Invoice.findByPk(copy.id, { include: [{ model: InvoiceItem, as: 'items' }] });
    // 감사 기록 — 이 파일이 쓰는 헬퍼와 같은 것(`logAudit`). 문서·업무 복사와 같은 계열로 남긴다.
    require('../services/auditService').logAudit(req, {
      action: 'invoice.duplicate',
      targetType: 'invoice',
      targetId: copy.id,
      businessId: copy.business_id,
      newValue: { from_invoice_id: src.id, invoice_number: copy.invoice_number, items: items.length, installments: instCount },
    });
    // 생성 라우트가 부르는 후속을 **같이** 부른다 — 하나만 빠지면 복사본만 타임라인·거래단계에서 빠진다
    if (copy.project_id) {
      require('../services/projectStageEngine').onInvoiceChanged(copy.id).catch(() => null);
    }
    try { await logBillEvent('invoice', copy.id, 'created', { actorUserId: req.user.id, detail: { from_invoice_id: src.id } }); }
    catch (e) { console.warn('[invoice.duplicate] billEvent 실패', e.message); }
    // 실시간 반영 — 생성 라우트와 **같은 헬퍼**를 쓴다(직접 emit 하면 payload 가 갈라진다)
    broadcastInvoice(req, full, 'invoice:new');
    return successResponse(res, full, 'Invoice duplicated', 201);
  } catch (err) {
    try { await t.rollback(); } catch { /* 이미 끝난 트랜잭션 */ }
    next(err);
  }
});

router.post('/:businessId', authenticateToken, checkBusinessAccess, requireMenu('qbill','write'), async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const {
      title, client_id, due_date, recipient_email, recipient_business_name, recipient_business_number,
      notes, items, vat_rate, tax_mode, installment_mode, installments,
      source_post_id, project_id, currency, receipt_type,
    } = req.body;
    if (!title) { await t.rollback(); return errorResponse(res, 'Title required', 400); }
    // 세율 0~100%(소수 2자리)·기준 두 값 — 같은 검사 한 벌(services/taxCalc)
    const taxErr = taxInputError(req.body);
    if (taxErr) { await t.rollback(); return errorResponse(res, taxErr, 400); }
    // 금액 입력 검증 — 유한수·≥0 이 아니면 400 (Number(x)||0 으로 삼키지 않는다, B-①)
    if (!itemsAmountsValid(items)) { await t.rollback(); return errorResponse(res, 'invalid_amount', 400); }
    // 증빙 발행 의향 (선택) — 발행 모달 '세금계산서 발행' 토글. 결제 후 증빙 큐(receiptsDue) 편입.
    const receiptType = ['tax_invoice', 'cash_receipt'].includes(receipt_type) ? receipt_type : 'none';

    // 출처 post 검증 — 같은 business 의 published 게시물만 허용 (category 는 자유 분류라 검증 X)
    let sourcePostId = null;
    let sourceProjectId = null;
    if (source_post_id) {
      const sp = await Post.findOne({
        where: { id: Number(source_post_id), business_id: req.params.businessId },
        transaction: t,
      });
      // 붙일 때 원본 읽기 권한(공유 규칙 5) — 못 읽는 문서(남의 «나만 보기» 등)는 없는 것과 같다
      if (!sp || !(await require('../services/postAccess').canReadPost(req.user, sp))) { await t.rollback(); return errorResponse(res, 'invalid source_post_id', 400); }
      if (sp.status !== 'published') {
        await t.rollback();
        return errorResponse(res, 'source post must be published', 400);
      }
      sourcePostId = sp.id;
      sourceProjectId = sp.project_id || null;
    }

    // 분할 모드 검증
    const mode = installment_mode === 'split' ? 'split' : 'single';
    const instErr = installmentsError(mode, installments);
    if (instErr) { await t.rollback(); return errorResponse(res, instErr, 400); }

    // 참조 칸은 이 워크스페이스의 것만 — 남의 client_id 를 넣으면 그 고객 정보가 응답·메일로 나간다(B-③)
    const clientIdChecked = await assertClientInBusiness(client_id, req.params.businessId, { transaction: t });
    // 프로젝트를 안 골랐는데 출처 문서가 프로젝트 문서면 그 프로젝트로 — 프로젝트 «거래» 탭에서 빠지지 않게.
    //   단 그 프로젝트에 고른 고객이 연결돼 있을 때만(아니면 묻지 않고 붙이지 않는다 — 사람이 고른 값이 아니다).
    const derivedProjectId = (!project_id && sourceProjectId && await isClientInProject(clientIdChecked, sourceProjectId, req.params.businessId, { transaction: t }))
      ? sourceProjectId : null;
    const projectIdChecked = await assertProjectInBusiness(project_id || derivedProjectId, req.params.businessId, { transaction: t });
    await assertClientInProject(clientIdChecked, projectIdChecked, req.params.businessId, { transaction: t });

    // 초안·항목·분할 회차·번호 — services/invoiceCreate 한 곳(계좌 스냅샷·통화별 반올림·잔여 흡수 포함)
    const invoice = await insertDraftInvoice({
      businessId: req.params.businessId, actorUserId: req.user.id,
      title, clientId: clientIdChecked, projectId: projectIdChecked, sourcePostId,
      dueDate: due_date, recipientEmail: recipient_email,
      recipientBusinessName: recipient_business_name, recipientBusinessNumber: recipient_business_number,
      notes, vatRate: vat_rate, taxMode: tax_mode, currency, receiptType,
      installmentMode: mode, installments, items,
    }, { transaction: t });
    // 첨부(파일·문서) — 같은 트랜잭션. 검증에 실패하면 생성 전체가 취소된다(services/invoiceAttachments)
    if (Array.isArray(req.body.attachments) && req.body.attachments.length) {
      const att = require('../services/invoiceAttachments');
      try { await att.setOnCreate({ invoice, list: req.body.attachments, user: req.user, transaction: t }); }
      catch (e) { if (e instanceof att.AttachError) { await t.rollback(); return errorResponse(res, e.code, e.status); } throw e; }
    }

    await t.commit();

    const result = await Invoice.findByPk(invoice.id, {
      include: [
        { model: InvoiceItem, as: 'items' },
        { model: InvoiceInstallment, as: 'installments', separate: true, order: [['installment_no', 'ASC']] },
        { model: Post, as: 'sourcePost', attributes: ['id', 'category', 'title', 'status', 'share_token', 'project_id'], required: false },
        { model: Client, attributes: ['id', 'display_name', 'company_name', 'biz_name', 'biz_tax_id', 'biz_ceo', 'biz_address', 'is_business', 'country', 'tax_invoice_email', 'billing_contact_email', 'invite_email'] },
      ],
    });
    // Phase D+1: project stage 자동 진행
    if (result?.project_id) require('../services/projectStageEngine').onInvoiceChanged(result.id).catch(() => null);
    broadcastInvoice(req, result, 'invoice:new');
    // 사이클 N+51 — audit 보강. 청구서 생성 = 재무 mutation
    require('../services/auditService').logAudit(req, {
      action: 'invoice.create',
      targetType: 'invoice',
      targetId: result.id,
      newValue: {
        invoice_number: result.invoice_number,
        title: result.title,
        client_id: result.client_id,
        project_id: result.project_id,
        currency: result.currency,
        grand_total: result.grand_total,
        installment_mode: result.installment_mode,
        source_post_id: result.source_post_id,
      },
    });
    // Q Bill 타임라인 — 청구서 생성(draft)
    await logBillEvent('invoice', result.id, 'created', { actorUserId: req.user?.id, detail: { invoice_number: result.invoice_number, grand_total: result.grand_total, currency: result.currency } });
    successResponse(res, result, 'Invoice created', 201);
  } catch (error) {
    await t.rollback();
    next(error);
  }
});

// ─── 출처 후보: 청구서 발행 모달용 (발행된 post 목록) ───
// GET /:businessId/source-candidates?category=&client_id=
// /:id 라우트보다 위에 정의해야 매칭됨 (Express 등록 순서)
router.get('/:businessId/source-candidates', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'read'), async (req, res, next) => {
  try {
    // ★ 2026-10-23 (Irene «출처문서에서 서명을 한 파일이 안 나와») — 옛 코드는 워크스페이스 최근 게시 50개만 줬다.
    //   ① 서명한 문서가 50개 밖이면 못 골랐고 ② 고른 고객(client_id)을 무시했고 ③ 서명 여부가 없어 구별이 안 됐고
    //   ④ 읽기 술어가 없어 남의 «나만 보기» 문서 제목이 나왔다(공유 규칙 5 «참조는 붙일 때 원본 읽기 권한»).
    //   이제: 문서 목록과 같은 술어(postListWhereByLevel) · 서명 요청이 있는 문서는 개수 제한 없이 · 그 고객 프로젝트 문서 먼저 ·
    //   서명 상태(sign)를 싣는다(문서 목록과 같은 signProgressByEntities).
    if (req.businessRole === 'client') return errorResponse(res, 'forbidden', 403);
    const businessId = Number(req.params.businessId);
    const { getUserScope, postListWhereByLevel } = require('../middleware/access_scope');
    const scope = await getUserScope(req.user.id, businessId, req.user.platform_role);
    const base = { [Op.and]: [postListWhereByLevel(scope), { business_id: businessId, status: 'published' }] };
    if (req.query.category) base[Op.and].push({ category: String(req.query.category) });
    const attrs = ['id', 'business_id', 'category', 'title', 'status', 'project_id', 'created_at', 'shared_at'];
    const { SignatureRequest } = require('../models');
    const signedIds = (await SignatureRequest.findAll({
      where: { business_id: businessId, entity_type: 'post' }, attributes: ['entity_id'], group: ['entity_id'], raw: true,
    })).map((r) => r.entity_id);
    // 고른 고객에 연결된 프로젝트 — Q sale 과 같은 술어(clientAccess.projectsByClient)
    let clientProjectIds = [];
    const clientId = Number(req.query.client_id || 0);
    if (clientId) {
      const cl = await Client.findOne({ where: { id: clientId, business_id: businessId }, attributes: ['id', 'user_id'] });
      if (cl) {
        const linked = await require('../services/clientAccess').projectsByClient(businessId, [cl]);
        clientProjectIds = (linked.get(cl.id) || []).map((p) => p.id);
      }
    }
    const extraOr = [
      ...(signedIds.length ? [{ id: { [Op.in]: signedIds } }] : []),
      ...(clientProjectIds.length ? [{ project_id: { [Op.in]: clientProjectIds } }] : []),
    ];
    const [recent, extra] = await Promise.all([
      Post.findAll({ where: base, attributes: attrs, order: [['created_at', 'DESC']], limit: 50 }),
      extraOr.length
        ? Post.findAll({ where: { [Op.and]: [base, { [Op.or]: extraOr }] }, attributes: attrs, order: [['created_at', 'DESC']], limit: 300 })
        : [],
    ]);
    const byId = new Map();
    for (const p of [...extra, ...recent]) if (!byId.has(p.id)) byId.set(p.id, p.toJSON());
    const items = [...byId.values()];
    const sign = await require('../services/signedDocument').signProgressByEntities('post', items.map((p) => p.id));
    for (const it of items) {
      const reqs = sign.get(`${it.business_id}:${it.id}`);
      if (reqs && reqs.length) {
        const signed = reqs.filter((r) => r.status === 'signed').length;
        const state = signed === reqs.length ? 'completed'
          : reqs.some((r) => r.status === 'rejected') ? 'rejected'
            : reqs.some((r) => r.status === 'expired') ? 'expired' : 'in_progress';
        it.sign = { total: reqs.length, signed, state };
      } else it.sign = null;
      it.for_client = clientProjectIds.includes(it.project_id);
      delete it.business_id;
    }
    // 그 고객 프로젝트 문서 → 서명 완료 → 나머지, 같은 묶음 안에서는 최신순
    const rank = (it) => (it.for_client ? 0 : 2) + (it.sign && it.sign.state === 'completed' ? 0 : 1);
    items.sort((x, y) => rank(x) - rank(y) || new Date(y.created_at) - new Date(x.created_at));
    successResponse(res, items);
  } catch (error) { next(error); }
});

// ─── 발행 창 고객 목록 (2026-10-16) ───
// GET /:businessId/client-options — 청구서 발행 창의 «받는 고객» 고르기 전용.
//   옛 화면은 GET /api/clients/:biz(Q sale 읽기 권한)를 불러, Q sale 권한이 없는 청구 담당자는 고객을 못 골랐다.
//   여기서는 청구서 작성에 필요한 칸만 내리고(메모·영업 단계·연락처 이력 없음), 연결 프로젝트를 같이 싣는다 —
//   발행 창이 «이 고객의 프로젝트» 를 고르게 하기 위해. 연결 술어는 Q sale 과 같은 clientAccess.projectsByClient.
router.get('/:businessId/client-options', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), async (req, res, next) => {
  try {
    if (req.businessRole === 'client') return errorResponse(res, 'forbidden', 403);
    const businessId = Number(req.params.businessId);
    const clients = await Client.findAll({
      where: { business_id: businessId },
      attributes: ['id', 'user_id', 'status', 'display_name', 'company_name', 'biz_name', 'biz_tax_id', 'biz_ceo',
        'biz_address', 'biz_address_en', 'is_business', 'country', 'tax_invoice_email', 'billing_contact_email', 'invite_email'],
      order: [['created_at', 'DESC']],
    });
    const { projectsByClient } = require('../services/clientAccess');
    const linked = await projectsByClient(businessId, clients);
    const out = clients.map((c) => ({
      id: c.id, user_id: c.user_id, status: c.status,
      display_name: c.display_name, company_name: c.company_name,
      biz_name: c.biz_name, biz_tax_id: c.biz_tax_id, biz_ceo: c.biz_ceo,
      biz_address: c.biz_address, biz_address_en: c.biz_address_en,
      is_business: !!c.is_business, country: c.country,
      tax_invoice_email: c.tax_invoice_email, billing_contact_email: c.billing_contact_email, invite_email: c.invite_email,
      projects: (linked.get(c.id) || []).map((p) => ({ id: p.id, name: p.name, status: p.status })),
    }));
    successResponse(res, out);
  } catch (error) { next(error); }
});

// ─── 채팅방 자동 검색 ───
// GET /:businessId/find-conversation?client_id=X&project_id=Y
router.get('/:businessId/find-conversation', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'read'), async (req, res, next) => {
  try {
    const clientId = req.query.client_id ? Number(req.query.client_id) : null;
    const projectId = req.query.project_id ? Number(req.query.project_id) : null;
    if (!clientId) return errorResponse(res, 'client_id required', 400);
    // ★ 실제 배달(services/invoiceDelivery.deliverChat)과 **같은 함수** — 표시와 발송이 갈리면 확인이 거짓이 된다.
    const { chatTargetWithReason } = require('../services/invoiceDelivery');
    const { conversation: found, reason } = await chatTargetWithReason({ business_id: Number(req.params.businessId), project_id: projectId, client_id: clientId });
    const conv = found ? { id: found.id, title: found.title, project_id: found.project_id, last_message_at: found.last_message_at } : null;
    // reason 'room_shared' = 이 고객의 방에 다른 고객이 있어 카드는 안 보낸다(메일은 나감 · docs/CUSTOMER_ROOM_CREATION_DESIGN.md §3)
    successResponse(res, { conversation: conv, suggest_create: !conv && reason !== 'room_shared', reason: conv ? null : reason });
  } catch (error) { next(error); }
});

// ─── 증빙(세금계산서·현금영수증) 발행 의무 큐 — 단일 진실 원천 ───
//   대시보드 인박스(dashboard.js collectTaxInvoices)와 동일 헬퍼(services/receiptsDue)를 거쳐 숫자 일치.
//   /:businessId/:id 보다 먼저 정의 (literal 우선, memory feedback_express_route_order).
router.get('/:businessId/receipts-due', authenticateToken, attachWorkspaceScope(), requireMenu('qbill', 'read', { allowNonMember: true }), async (req, res, next) => {
  try {
    const baseWhere = await invoiceListWhere(req.user.id, Number(req.params.businessId), req.scope);
    if (!baseWhere) return errorResponse(res, 'forbidden', 403);
    const { fetchReceiptRows } = require('../services/receiptsDue');
    const rows = await fetchReceiptRows({ Invoice, Client, InvoiceInstallment }, baseWhere);
    successResponse(res, rows);
  } catch (error) { next(error); }
});

// ─── 매출 원장 (2026-10-08 0-G) — Q Bill 개요 KPI·추이 ───
//   인사이트와 같은 services/stats.ledgerRevenueEvents. 가시성은 목록과 같은 invoiceListWhere.
//   /:businessId/:id 보다 먼저(literal 우선).
router.get('/:businessId/revenue-ledger', authenticateToken, attachWorkspaceScope(), requireMenu('qbill', 'read', { allowNonMember: true }), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const baseWhere = await invoiceListWhere(req.user.id, businessId, req.scope);
    if (!baseWhere) return errorResponse(res, 'forbidden', 403);
    const months = Math.min(24, Math.max(1, Number(req.query.months) || 13));
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);
    const data = await require('../services/stats').ledgerRevenueEvents(businessId, { from, invoiceWhere: baseWhere });
    successResponse(res, data);
  } catch (error) { next(error); }
});

// #75 — 세금계산서 발행 내역 (공급자·공급받는자·품목·금액 분해). 발행자가 홈택스/팝빌에 그대로 옮겨적게.
router.get('/:businessId/:id/tax-breakdown', authenticateToken, attachWorkspaceScope(), requireMenu('qbill', 'read', { allowNonMember: true }), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const inv = await Invoice.findOne({
      where: { id: req.params.id, business_id: businessId },
      include: [
        { model: InvoiceItem, as: 'items' },
        { model: Client, attributes: ['id', 'display_name', 'company_name', 'biz_name', 'biz_ceo', 'biz_tax_id', 'biz_type', 'biz_item', 'biz_address', 'tax_invoice_email', 'billing_contact_email'] },
      ],
    });
    if (!inv) return errorResponse(res, 'not_found', 404);
    if (!isMemberOrAbove(req.scope)) return errorResponse(res, 'forbidden', 403);

    const biz = await Business.findByPk(businessId, {
      attributes: ['legal_name', 'brand_name', 'name', 'tax_id', 'representative', 'address', 'phone', 'biz_type', 'biz_item'],
    });
    // 공급자(을) — 워크스페이스 법인정보
    const supplier = {
      name: biz?.legal_name || biz?.brand_name || biz?.name || null,
      tax_id: biz?.tax_id || null,
      ceo: biz?.representative || null,
      address: biz?.address || null,
      phone: biz?.phone || null,
      biz_type: biz?.biz_type || null,
      biz_item: biz?.biz_item || null,
    };
    // 공급받는자(갑) — receipt_profile 우선, 없으면 Client
    const p = inv.receipt_profile || null;
    const c = inv.Client || null;
    const recipient = {
      name: (p && p.biz_name) || c?.biz_name || c?.company_name || c?.display_name || inv.recipient_business_name || null,
      tax_id: (p && p.biz_tax_id) || c?.biz_tax_id || inv.recipient_business_number || null,
      ceo: (p && p.biz_ceo) || c?.biz_ceo || null,
      address: (p && p.biz_address) || c?.biz_address || null,
      biz_type: (p && p.biz_category) || c?.biz_type || null,
      biz_item: (p && p.biz_item) || c?.biz_item || null,
      tax_email: (p && p.tax_email) || c?.tax_invoice_email || c?.billing_contact_email || inv.recipient_email || null,
    };
    const { items, amounts } = require('../services/taxBreakdown').taxBreakdownOf(inv);   // 홈택스 파일과 같은 함수(2026-12-28)
    return successResponse(res, {
      invoice_number: inv.invoice_number,
      currency: inv.currency,
      supply_date: inv.issued_at || inv.created_at,
      supplier, recipient, items,
      amounts,
      tax_mode: inv.tax_mode || 'exclusive',   // inclusive 면 items[].amount·unit_price 는 세금 포함가 — 줄마다 supply·vat 를 쓴다
    });
  } catch (err) { next(err); }
});

// ─── 상태 변경 이력 (기본 히스토리 — draft/sent/paid/void 전이 타임라인) ───
router.get('/:businessId/:id/status-history', authenticateToken, attachWorkspaceScope(), requireMenu('qbill', 'read', { allowNonMember: true }), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const inv = await Invoice.findOne({ where: { id: req.params.id, business_id: businessId }, attributes: ['id'] });
    if (!inv) return errorResponse(res, 'not_found', 404);
    if (!isMemberOrAbove(req.scope)) return errorResponse(res, 'forbidden', 403);
    const { InvoiceStatusHistory } = require('../models');
    const { applyMemberDisplayName } = require('../services/displayName');
    const rows = await InvoiceStatusHistory.findAll({
      where: { invoice_id: inv.id, business_id: businessId },
      include: [{ model: User, as: 'changer', attributes: ['id', 'name', 'name_localized'] }],
      order: [['created_at', 'ASC']],
    });
    const data = rows.map((r) => ({
      id: r.id,
      from_status: r.from_status,
      to_status: r.to_status,
      // ★ note 칸에는 사람이 쓴 사유가 아니라 «어느 길로 바뀌었나» 내부 표시만 들어 있다
      //   (recordInvoiceStatusChange 호출부: 'send invoice'·'mark-paid'·'PATCH /:id/status' …).
      //   그대로 내보내면 화면 상태 이력에 영어 코드가 보인다(2026-12-05) — 화면에는 내보내지 않는다.
      note: null,
      created_at: r.createdAt, // underscored 모델 — 인스턴스 접근자는 createdAt (created_at 컬럼 매핑)
      changer: r.changer ? { id: r.changer.id, name: r.changer.name, name_localized: r.changer.name_localized } : null,
    }));
    await applyMemberDisplayName(data, businessId, ['changer']);
    return successResponse(res, data.map((d) => ({
      id: d.id, from_status: d.from_status, to_status: d.to_status, note: d.note,
      created_at: d.created_at, changed_by_name: d.changer ? (d.changer.name || null) : null,
    })));
  } catch (err) { next(err); }
});

// ─── Q Bill 이벤트 타임라인 (생애주기: 생성→발행→고객열람→(부분)결제→증빙→정정/취소) ───
//   재무 가시성 자원 → 멤버 이상만(client 차단). status-history 와 별개(고객 행위·결제까지 포함).
router.get('/:businessId/:id/timeline', authenticateToken, attachWorkspaceScope(), requireMenu('qbill', 'read', { allowNonMember: true }), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const inv = await Invoice.findOne({ where: { id: req.params.id, business_id: businessId }, attributes: ['id'] });
    if (!inv) return errorResponse(res, 'not_found', 404);
    if (!isMemberOrAbove(req.scope)) return errorResponse(res, 'forbidden', 403);
    const events = await listBillEvents('invoice', inv.id, businessId);
    return successResponse(res, events);
  } catch (err) { next(err); }
});

// ─── PDF 다운로드 (멤버) ───
router.get('/:businessId/:id/pdf', authenticateToken, attachWorkspaceScope(), requireMenu('qbill', 'read', { allowNonMember: true }), async (req, res, next) => {
  try {
    const inv = await Invoice.findOne({ where: { id: req.params.id, business_id: req.params.businessId } });
    if (!inv) return errorResponse(res, 'not_found', 404);
    if (!(await canAccessInvoice(req.user.id, inv, req.scope))) return errorResponse(res, 'forbidden', 403);
    const { pdf, invoice } = await buildInvoicePdf(inv.id);
    res.setHeader('Content-Type', 'application/pdf');
    const asciiName = (invoice.invoice_number || 'invoice').replace(/[^\w-]/g, '_').slice(0, 80) || 'invoice';
    res.setHeader('Content-Disposition', `attachment; filename="${asciiName}.pdf"`);
    res.send(pdf);
  } catch (err) { next(err); }
});

// Get invoice detail — client 도 자기 invoice 면 통과
router.get('/:businessId/:id', authenticateToken, attachWorkspaceScope(), requireMenu('qbill', 'read', { allowNonMember: true }), async (req, res, next) => {
  try {
    const invoice = await Invoice.findOne({
      where: { id: req.params.id, business_id: req.params.businessId },
      include: [
        { model: InvoiceItem, as: 'items', order: [['sort_order', 'ASC']] },
        { model: InvoiceInstallment, as: 'installments', separate: true, order: [['installment_no', 'ASC']] },
        { model: Client, attributes: ['id', 'display_name', 'company_name', 'biz_name', 'biz_tax_id', 'biz_ceo', 'biz_address', 'biz_address_en', 'biz_type', 'biz_item', 'is_business', 'country', 'tax_invoice_email', 'billing_contact_email', 'invite_email', 'tax_invoice_before_payment'] },
        { model: User, as: 'creator', attributes: ['id', 'name', 'name_localized'] },
        { model: Post, as: 'sourcePost', attributes: ['id', 'category', 'title', 'status', 'share_token', 'project_id', 'shared_at', 'vlevel', 'author_id', 'target_member_ids', 'security_level'], required: false },
      ]
    });
    if (!invoice) return errorResponse(res, 'Invoice not found', 404);
    if (!(await canAccessInvoice(req.user.id, invoice, req.scope))) return errorResponse(res, 'forbidden', 403);
    const payload = invoice.toJSON();
    await attachSellerCountry(invoice);
    payload.recurring = await resolveRecurringInfo(invoice);   // #92 — 정기 발송 기준
    // 증빙 종류는 receiptsDue 단일 원천 술어로 파생한다 — 드로어가 `tax_invoice_status` 를 직독하면
    //   레거시(receipt_type='none' + 한국 사업자) 건에 "발행 대상 아님" 이 뜬다(운영 피드백 2026-08-03).
    payload.receipt_kind = receiptKindOf(invoice, invoice.Client || null);
    payload.receipt_country_block = receiptCountryBlockOf(invoice, invoice.Client || null);   // 해외 회사·해외 고객이면 증빙 칸을 그리지 않는다
    payload.payer_code = payerCodeOf(invoice, invoice.Client || null);   // #274
    // 분할 세금계산서 발행 방식 — 판정은 receiptsDue 한 곳. by = 누가 정했나(client 희망 / issuer 확정 / null 기본값)
    payload.receipt_issue = issuerIssueView(invoice, invoice.installments || [], payload.receipt_kind);
    // 세금계산서 발행 시점(결제 전 발행) — 판정은 receiptsDue.receiptTimingOf 한 곳
    payload.receipt_timing = issuerTimingView(invoice, invoice.Client || null, invoice.installments || [], payload.receipt_kind);
    payload.receipt_notify_email = resolveReceiptNotifyEmailSync(invoice, invoice.Client || null);
    // ★ 증빙 정보(공급받는자) — receipt_profile 은 **고객이 공개 페이지에서 입력한** 값이라
    //   계좌이체만 하는 정기 구독 고객은 영영 NULL 이다. 화면이 그것만 보면 사업자 정보가
    //   저장돼 있어도 아무것도 안 뜬다 (운영 2026-09-01, 고객 #6 청구서 4건 전부 NULL).
    //   서버가 폴백까지 끝낸 값을 내려준다 — 증빙 큐·PDF·메일과 같은 공식.
    const priorDetail = await loadPriorReceiptProfiles([invoice]);   // B-⑤ 직전 제출본
    const rpDetail = resolveReceiptProfile(invoice, invoice.Client || null, priorDetail(invoice));
    payload.receipt_profile_effective = rpDetail.profile;
    payload.receipt_profile_source = rpDetail.source;
    payload.overdue_due_date = overdueDueDate(invoice, invoice.installments || []);
    payload.next_due_date = nextDueDate(invoice, invoice.installments || []);
    // 받는 쪽 표시값 — 발송·PDF 와 같은 함수(등록 고객이면 지금 고객 값이 먼저). 화면은 이것을 그대로 그린다.
    payload.recipient = require('../services/invoiceRecipient').recipientOf(invoice, invoice.Client || null);
    if (isMemberOrAbove(req.scope)) payload.recipient.cc = (await require('../services/invoiceRecipient').mailTargetsOf(invoice)).cc;   // 참조 — 직원만(고객 역할 응답에 싣지 않는다)
    // 세금 이름(워크스페이스 설정) — 금액 표기 «VAT 포함/별도» 에 쓴다(PDF·공개 페이지와 같은 값, 2026-10-24)
    payload.tax_label = (await Business.findByPk(invoice.business_id, { attributes: ['tax_label'] }))?.tax_label || null;
    // 출처 문서 — 보여줄 때 보는 사람 기준(공유 규칙 5): 못 읽는 문서는 카드째 뺀다. 서명 상태는 문서 목록과 같은 함수.
    if (payload.sourcePost && invoice.sourcePost) {
      const readable = await require('../services/postAccess').canReadPost(req.user, { ...invoice.sourcePost.toJSON(), business_id: invoice.business_id });
      if (!readable) payload.sourcePost = null;
      else {
        const reqs = (await require('../services/signedDocument').signProgressByEntities('post', [invoice.sourcePost.id]))
          .get(`${invoice.business_id}:${invoice.sourcePost.id}`) || [];
        const signed = reqs.filter((r) => r.status === 'signed').length;
        payload.sourcePost.sign = reqs.length ? { total: reqs.length, signed, state: signed === reqs.length ? 'completed' : 'in_progress' } : null;
      }
    }
    successResponse(res, invoiceForViewer(req.scope, payload));
  } catch (error) {
    next(error);
  }
});

// ─── Invoice 편집 (PUT) — draft 상태만 (임시저장 재편집) ───
// 발송 전 draft 만 수정 가능. 발신/항목/분할/세금계산서 의향 전체 교체 + 합계 재계산.
// member 도 허용 (draft 생성/편집은 권한 동일 — line 64 정책). 발송·결제 마킹만 owner only.
router.put('/:businessId/:id', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const invoice = await Invoice.findOne({
      where: { id: req.params.id, business_id: req.params.businessId },
      transaction: t,
    });
    if (!invoice) { await t.rollback(); return errorResponse(res, 'Invoice not found', 404); }
    // draft 외에 canceled 도 재편집 허용 — 취소한 청구서를 고쳐 재발행. 편집 시 draft 로 되살림.
    if (!['draft', 'canceled'].includes(invoice.status)) {
      await t.rollback(); return errorResponse(res, 'only draft or canceled can be edited', 400);
    }
    const wasCanceled = invoice.status === 'canceled';

    const {
      title, client_id, due_date, recipient_email, recipient_business_name, recipient_business_number,
      notes, items, vat_rate, tax_mode, installment_mode, installments, source_post_id, currency, receipt_type,
    } = req.body;
    // project_id 는 보낸 경우에만 바꾼다(안 보낸 옛 화면이 연결을 지우지 않게) — 임시 저장본에서 프로젝트를 고칠 수 있게 2026-10-16 추가
    const hasProject = Object.prototype.hasOwnProperty.call(req.body, 'project_id');
    if (!title) { await t.rollback(); return errorResponse(res, 'Title required', 400); }
    if (!itemsAmountsValid(items)) { await t.rollback(); return errorResponse(res, 'invalid_amount', 400); }
    const taxErr = taxInputError(req.body);
    if (taxErr) { await t.rollback(); return errorResponse(res, taxErr, 400); }
    const receiptAsked = ['tax_invoice', 'cash_receipt'].includes(receipt_type) ? receipt_type : 'none';

    // 출처 post 검증 (생성과 동일)
    let sourcePostId = null;
    if (source_post_id) {
      const sp = await Post.findOne({
        where: { id: Number(source_post_id), business_id: req.params.businessId },
        transaction: t,
      });
      // 붙일 때 원본 읽기 권한(공유 규칙 5) — 못 읽는 문서(남의 «나만 보기» 등)는 없는 것과 같다
      if (!sp || !(await require('../services/postAccess').canReadPost(req.user, sp))) { await t.rollback(); return errorResponse(res, 'invalid source_post_id', 400); }
      if (sp.status !== 'published') { await t.rollback(); return errorResponse(res, 'source post must be published', 400); }
      sourcePostId = sp.id;
    }

    // 분할 검증 (생성과 동일)
    const mode = installment_mode === 'split' ? 'split' : 'single';
    if (mode === 'split') {
      if (!Array.isArray(installments) || installments.length === 0) {
        await t.rollback(); return errorResponse(res, 'installments required for split mode', 400);
      }
      const sum = installments.reduce((s, x) => s + Number(x.percent || 0), 0);
      if (Math.abs(sum - 100) > 0.01) {
        await t.rollback(); return errorResponse(res, `installment percent sum must be 100 (got ${sum})`, 400);
      }
      for (const inst of installments) {
        if (!inst.label || !Number.isFinite(Number(inst.percent))) {
          await t.rollback(); return errorResponse(res, 'each installment requires label and percent', 400);
        }
      }
      if (installments.length > 12) {
        await t.rollback(); return errorResponse(res, 'too many installments (max 12)', 400);
      }
    }

    const vatRateNum = vat_rate !== undefined ? Number(vat_rate) : Number(invoice.vat_rate);
    const taxModeNext = tax_mode !== undefined && tax_mode !== null ? tax_mode : invoice.tax_mode;   // 안 보내면 지금 기준 그대로
    const cur = currency || invoice.currency || 'KRW';
    // 참조 칸 테넌트 검증(B-③) — 생성 라우트와 같은 함수
    const clientIdChecked = await assertClientInBusiness(client_id, req.params.businessId, { transaction: t });
    const projectIdNext = hasProject
      ? await assertProjectInBusiness(req.body.project_id, req.params.businessId, { transaction: t })
      : invoice.project_id;
    await assertClientInProject(clientIdChecked, projectIdNext, req.params.businessId, { transaction: t });
    const receiptType = await storableReceiptType({ businessId: Number(req.params.businessId), clientId: clientIdChecked, receiptType: receiptAsked, transaction: t });

    await invoice.update({
      client_id: clientIdChecked,
      project_id: projectIdNext,
      title,
      due_date: due_date || null,
      recipient_email: recipient_email || null,
      recipient_business_name: recipient_business_name || null,
      recipient_business_number: recipient_business_number || null,
      notes: notes || null,
      installment_mode: mode,
      vat_rate: vatRateNum,
      tax_mode: taxModeNext,
      source_post_id: sourcePostId,
      currency: currency || invoice.currency,
      receipt_type: receiptType,
      tax_invoice_status: receiptType === 'tax_invoice' ? 'pending' : 'none',
      cash_receipt_status: receiptType === 'cash_receipt' ? 'pending' : 'none',
      // 취소 청구서 재편집 → draft 로 되살림 (재발행 가능). 발송/조회 시점 초기화.
      ...(wasCanceled ? { status: 'draft', sent_at: null, viewed_at: null } : {}),
    }, { transaction: t });

    // 항목 전체 교체 + 합계 재계산 — 생성과 같은 함수(services/invoiceCreate.computeAmounts · 세금 기준 포함)
    await InvoiceItem.destroy({ where: { invoice_id: invoice.id }, transaction: t });
    const amt = computeAmounts({ items, vatRate: vatRateNum, taxMode: taxModeNext, currency: cur, installmentMode: 'single' });
    if (amt.itemRows.length > 0) {
      await InvoiceItem.bulkCreate(amt.itemRows.map((r) => ({ ...r, invoice_id: invoice.id })), { transaction: t });
    }
    const { subtotal, taxAmount, grandTotal } = amt;
    await invoice.update({
      total_amount: subtotal, subtotal, tax_amount: taxAmount, grand_total: grandTotal,
    }, { transaction: t });

    // 분할 일정 전체 교체 (생성과 동일 분배 로직)
    await InvoiceInstallment.destroy({ where: { invoice_id: invoice.id }, transaction: t });
    if (mode === 'split') {
      const insts = installments.map((inst, idx) => ({
        invoice_id: invoice.id,
        installment_no: idx + 1,
        label: String(inst.label).slice(0, 40),
        percent: Number(inst.percent),
        amount: 0,
        due_date: inst.due_date || null,
        milestone_ref: inst.milestone_ref ? String(inst.milestone_ref).slice(0, 100) : null,
        status: 'pending',
      }));
      let allocated = 0;
      for (let i = 0; i < insts.length; i++) {
        if (i < insts.length - 1) {
          const a = roundMoney(grandTotal * (insts[i].percent / 100), cur);
          insts[i].amount = a; allocated = roundMoney(allocated + a, cur);
        } else {
          insts[i].amount = roundMoney(grandTotal - allocated, cur);
        }
      }
      await InvoiceInstallment.bulkCreate(insts, { transaction: t });
    }

    await t.commit();

    const result = await Invoice.findByPk(invoice.id, {
      include: [
        { model: InvoiceItem, as: 'items' },
        { model: InvoiceInstallment, as: 'installments', separate: true, order: [['installment_no', 'ASC']] },
        { model: Post, as: 'sourcePost', attributes: ['id', 'category', 'title', 'status', 'share_token', 'project_id'], required: false },
        { model: Client, attributes: ['id', 'display_name', 'company_name', 'biz_name', 'biz_tax_id', 'biz_ceo', 'biz_address', 'is_business', 'country', 'tax_invoice_email', 'billing_contact_email', 'invite_email'] },
      ],
    });
    if (result?.project_id) require('../services/projectStageEngine').onInvoiceChanged(result.id).catch(() => null);
    broadcastInvoice(req, result, 'invoice:updated');
    require('../services/auditService').logAudit(req, {
      action: 'invoice.update',
      targetType: 'invoice',
      targetId: result.id,
      newValue: { title: result.title, grand_total: result.grand_total, installment_mode: result.installment_mode },
    });
    successResponse(res, result, 'Invoice updated');
  } catch (error) {
    await t.rollback();
    next(error);
  }
});

// ─── Invoice 발송 (draft → sent) ───
// 발송 시 invoice + installments status='sent' 동시
// body: { send_chat?: boolean, send_email?: boolean, message?: string }
//  - send_chat: 해당 client/project 의 기존 conversation 자동 검색 → 결제 요청 카드 메시지 (없으면 무시)
//  - send_email: 공개 링크 + 메모로 이메일 발송 (recipient_email 또는 client.email)
//  - 새 채팅방 자동 생성 금지
router.post('/:businessId/:id/send', authenticateToken, checkBusinessAccess, requireMenu('qbill','write'), async (req, res, next) => {
  if (!assertInvoiceMutationOwner(req, res)) return;
  const t = await sequelize.transaction();
  try {
    const { send_chat = false, send_email = false, message = '', expires_in_days } = req.body || {};

    const invoice = await Invoice.findOne({
      where: { id: req.params.id, business_id: req.params.businessId },
      transaction: t,
    });
    if (!invoice) { await t.rollback(); return errorResponse(res, 'Invoice not found', 404); }
    if (invoice.status !== 'draft') { await t.rollback(); return errorResponse(res, 'invalid_state — only draft can be sent', 400); }
    // 확인 창이 본 참조와 지금 값이 다르면 409(services/invoiceCc · Fable 2026-12-03 ③)
    if (send_email && !(await require('../services/invoiceCc').confirmOr409(req, res, invoice))) { await t.rollback(); return; }
    const crypto = require('crypto');
    const prevStatus = invoice.status;
    const updates = { status: 'sent', issued_at: await require('../services/invoiceIssuedAt').issuedAtForBusiness(invoice.business_id, new Date(), { transaction: t }), sent_at: new Date() };
    if (!invoice.share_token) updates.share_token = crypto.randomBytes(32).toString('hex');
    // N+43: share_token 만료 — 청구서는 due_date 와 무관하게 default 무제한 (사용자가 받은 결제 링크가
    // 만료되어 결제 못 하면 사고). 사용자가 명시적 expires_in_days 줬을 때만 적용.
    // cron(shareTokenCleanup)은 sent/overdue/partially_paid 를 건드리지 않는다(FIX_0AB A-①).
    if (Number.isFinite(Number(expires_in_days)) && Number(expires_in_days) > 0) {
      updates.share_expires_at = new Date(Date.now() + Number(expires_in_days) * 86400 * 1000);
    }
    await invoice.update(updates, { transaction: t });
    // 사이클 N+21 — status history 박제 (트랜잭션 outside, best-effort)
    setImmediate(() => recordInvoiceStatusChange(invoice, prevStatus, 'sent', req.user.id, 'send invoice'));
    if (invoice.installment_mode === 'split') {
      await InvoiceInstallment.update(
        { status: 'sent' },
        { where: { invoice_id: invoice.id, status: 'pending' }, transaction: t }
      );
    }
    await t.commit();

    // 발송 채널 처리 — ★ **응답 뒤 백그라운드**로 돈다 (services/invoiceDelivery.js).
    //   여태 여기서 PDF(2.6초)와 SMTP(타임아웃 최대 30초)를 await 해서, 메일 서버가 느리면
    //   사용자가 30~50초를 빈 화면 앞에서 기다렸다(Irene: "발송 누르면 계속 로딩되고 있어").
    //   상태 전이는 위 트랜잭션에서 이미 끝났다 — 기다릴 이유가 없는 대기였다.
    const APP_URL = appUrl();
    const shareUrl = `${APP_URL}/public/invoices/${invoice.share_token}`;
    const { queueDelivery } = require('../services/invoiceDelivery');
    const deliver = queueDelivery({
      invoiceId: invoice.id,
      actorUserId: req.user.id,
      sendChat: !!send_chat,
      sendEmail: !!send_email,
      message,
      shareUrl,
      io: req.app.get('io'),
      audience: 'customer',
    });

    const refreshed = await Invoice.findByPk(invoice.id, {
      include: [
        { model: InvoiceInstallment, as: 'installments', separate: true, order: [['installment_no', 'ASC']] },
        { model: Post, as: 'sourcePost', attributes: ['id', 'category', 'title', 'status'], required: false },
      ],
    });
    if (refreshed?.project_id) require('../services/projectStageEngine').onInvoiceChanged(refreshed.id).catch(() => null);
    require('../services/auditService').logAudit(req, {
      action: 'invoice.send',
      targetType: 'invoice',
      targetId: invoice.id,
      oldValue: { status: 'draft' },
      newValue: {
        status: 'sent',
        invoice_number: invoice.invoice_number,
        deliver_chat: !!send_chat,
        deliver_email: !!send_email,
        share_expires_at: invoice.share_expires_at,
      },
    });
    // Q Bill 타임라인 — 발행(draft → sent). 어디로 나갔는지는 발송이 끝난 뒤
    // invoiceDelivery 가 'delivered' 이벤트로 따로 남긴다(그때가 되어야 사실이다).
    await logBillEvent('invoice', invoice.id, 'sent', { actorUserId: req.user?.id, detail: {
      chat_requested: !!send_chat, email_requested: !!send_email,
    } });
    broadcastInvoice(req, refreshed, 'invoice:updated');
    successResponse(res, { invoice: refreshed, deliver }, 'Invoice sent');
  } catch (error) { try { await t.rollback(); } catch {} next(error); }
});

// (이동됨: source-candidates / find-conversation 은 라우트 매칭 순서를 위해 위(GET /:businessId 다음)로 이동)

// ─── 나에게 미리보기 발송 — 고객에게 보내기 전, 발행자 본인 이메일로 청구서 PDF 미리보기 ───
//   status/공유토큰/sent_at 무변경(draft 유지). 구독·정기 청구서 검토 흐름용 (사용자 요청).
router.post('/:businessId/:id/send-preview', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), async (req, res, next) => {
  if (!assertInvoiceMutationOwner(req, res)) return;
  try {
    const invoice = await Invoice.findOne({ where: { id: req.params.id, business_id: req.params.businessId } });
    if (!invoice) return errorResponse(res, 'not_found', 404);
    const me = await User.findByPk(req.user.id, { attributes: ['email', 'name'] });
    if (!me?.email) return errorResponse(res, 'no_email — 본인 이메일이 없어 미리보기를 보낼 수 없습니다', 400);
    const { getMemberDisplayName: getMemberDispName } = require('../services/displayName');
    const meDisp = await getMemberDispName(Number(req.params.businessId), req.user.id, me.name);
    const business = await Business.findByPk(req.params.businessId, { attributes: ['name', 'brand_name', 'mail_from_name', 'mail_reply_to'] });
    // ★ /send · /resend 와 같은 착지점. 여기서도 PDF(2.6초)+SMTP(최대 30초)를 await 하면
    //   "미리보기 보내기" 를 누른 사용자가 똑같이 멈춰 있는다.
    require('../services/invoiceDelivery').queueDelivery({
      invoiceId: invoice.id,
      actorUserId: req.user.id,
      sendChat: false,
      sendEmail: true,
      emailTo: me.email,                       // 고객이 아니라 **본인에게**
      message: '고객에게 발송하기 전 미리보기입니다. 첨부 PDF 로 내용을 확인한 뒤, 이상 없으면 "발송"으로 고객에게 보내세요.',
      shareUrl: null,                          // 미리보기에는 공개 결제 링크를 넣지 않는다
      io: req.app.get('io'),
      audience: 'self',                        // 고객에게 앱 알림을 보내지 않는다
    });
    require('../services/auditService').logAudit(req, {
      action: 'invoice.send_preview', targetType: 'invoice', targetId: invoice.id,
      newValue: { to: me.email, invoice_number: invoice.invoice_number },
    });
    return successResponse(res, { queued: true, to: me.email }, 'preview_queued');
  } catch (err) { next(err); }
});

// ─── 결제 독촉(리마인더) 수동 발송 — 미결제 청구서에 운영자가 직접 발송 ───
// overdue_handler 자동 단계 발송과 별개. qbill write 권한자(owner/admin/member) 사용.
router.post('/:businessId/:id/send-reminder', authenticateToken, reminderLimiter, checkBusinessAccess, requireMenu('qbill', 'write'), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const invoice = await Invoice.findOne({ where: { id: req.params.id, business_id: businessId } });
    if (!invoice) return errorResponse(res, 'Invoice not found', 404);
    // 미결제 상태만 독촉 가능 (draft/paid/canceled 제외)
    if (!['sent', 'partially_paid', 'overdue'].includes(invoice.status)) {
      return errorResponse(res, 'not_remindable', 400);
    }
    if (!invoice.client_id) return errorResponse(res, 'no_client', 400);
    // 받는 주소·참조 — 발송·재발송과 같은 함수(invoiceRecipient.mailTargetsOf) + 확인 창이 본 참조와 같은지(409)
    const targets = await require('../services/invoiceCc').confirmOr409(req, res, invoice);
    if (!targets) return;
    const recipient = targets.to;
    if (!recipient) return errorResponse(res, 'no_recipient', 400);

    // 같은 청구서 도배 방지 — 6시간 쿨다운
    const meta = (invoice.meta && typeof invoice.meta === 'object') ? { ...invoice.meta } : {};
    if (meta.last_reminder_at) {
      const elapsed = Date.now() - new Date(meta.last_reminder_at).getTime();
      if (elapsed < REMINDER_COOLDOWN_MS) {
        const retryMin = Math.ceil((REMINDER_COOLDOWN_MS - elapsed) / 60000);
        return res.status(429).json({ success: false, message: 'reminder_cooldown', retry_after_minutes: retryMin });
      }
    }

    // share_token 보장 (없으면 발급)
    let shareToken = invoice.share_token;
    if (!shareToken) {
      shareToken = require('crypto').randomBytes(32).toString('hex');
    }

    const business = await Business.findByPk(businessId);
    const wsSender = require('../services/workspaceSender').workspaceSender(business);
    // 기한·금액은 연체 판정과 같은 곳(services/invoiceOverdue) — 분할이면 회차 기준.
    //   옛 줄은 청구서 전체 기한·총액을 적어, 선금을 낸 분할 청구서에도 «총액 · N일 지남» 이 나갔다(2026-12-19).
    const remInsts = invoice.installment_mode === 'split'
      ? await InvoiceInstallment.findAll({ where: { invoice_id: invoice.id }, order: [['installment_no', 'ASC']] })
      : [];
    const overdueOn = overdueDueDate(invoice, remInsts);
    const remDue = overdueOn || nextDueDate(invoice, remInsts) || (remInsts.length ? null : invoice.due_date);
    const daysOverdue = overdueOn
      ? Math.max(0, Math.floor((Date.now() - new Date(`${overdueOn}T00:00:00Z`).getTime()) / 86400000))
      : 0;
    const remAmount = overdueAmount(invoice, remInsts);
    const remAmountIsTotal = Math.abs(remAmount - Number(invoice.grand_total || 0)) < 0.005;
    const shareUrl = `${appUrl()}/public/invoices/${shareToken}`;
    const customMsg = req.body?.message ? String(req.body.message).slice(0, 1000) : '';

    const { sendPaymentReminderEmail } = require('../services/emailService');
    // #274 — 독촉 메일이야말로 입금자명 코드가 필요하다(Fable 재게이트 지적).
    //   이 라우트는 client 를 이미 로드해 두므로 폴백 불요.
    const sent = await sendPaymentReminderEmail({
      lang: await require('../services/invoiceLang').invoiceLangOf(invoice),
      // ★ 2026-12-03 고침 — 옛 줄 `invoice.Client || client` 의 client 가 어디에도 없어 독촉이 늘 500(ReferenceError)이었다
      payerCode: payerCodeOf(invoice, await Client.findOne({ where: { id: invoice.client_id, business_id: businessId } })),
      to: recipient,
      cc: targets.cc,
      invoiceNumber: invoice.invoice_number,
      title: invoice.title,
      total: remAmountIsTotal ? invoice.grand_total : remAmount,
      amountKind: remAmountIsTotal ? 'total' : 'due',
      currency: invoice.currency || 'KRW',
      dueDate: remDue,
      daysOverdue,
      ...wsSender,
      message: customMsg,
      shareUrl,
      businessId,
      invoiceId: invoice.id,
    });
    if (sent.status !== 'sent') return errorResponse(res, 'email_send_failed', 502);

    meta.last_reminder_at = new Date().toISOString();
    meta.reminder_count = (Number(meta.reminder_count) || 0) + 1;
    await invoice.update({ meta, share_token: shareToken });

    require('../services/auditService').logAudit(req, {
      action: 'invoice.send_reminder',
      targetType: 'invoice',
      targetId: invoice.id,
      newValue: { invoice_number: invoice.invoice_number, recipient, cc: sent.cc, cc_dropped: sent.cc_dropped, days_overdue: daysOverdue, reminder_count: meta.reminder_count },
    });
    const io = req.app.get('io');
    if (io) io.to(`business:${businessId}`).emit('invoice:updated', invoiceSignal(invoice));

    return successResponse(res, { sent: true, last_reminder_at: meta.last_reminder_at, reminder_count: meta.reminder_count }, 'reminder_sent');
  } catch (error) { next(error); }
});

// ─── 연체 알림 끄기/켜기 — cron 이 "독촉 보낼까요?" 를 이 청구서로 더 묻지 않게 ───
//   고객에게 나가는 것이 아니라, 내부 담당자 알림만 끈다. 연체 상태 기록은 그대로 유지.
router.post('/:businessId/:id/overdue-notify', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const invoice = await Invoice.findOne({ where: { id: req.params.id, business_id: businessId } });
    if (!invoice) return errorResponse(res, 'Invoice not found', 404);

    const enabled = req.body?.enabled !== false;
    const meta = (invoice.meta && typeof invoice.meta === 'object') ? { ...invoice.meta } : {};
    if (enabled) {
      delete meta.overdue_notify_off;
      // 다시 켜면 즉시 물어볼 수 있게 최근 알림 시각도 비운다.
      delete meta.last_overdue_notify_at;
    } else {
      meta.overdue_notify_off = true;
    }
    await invoice.update({ meta });

    require('../services/auditService').logAudit(req, {
      action: 'invoice.overdue_notify',
      targetType: 'invoice',
      targetId: invoice.id,
      newValue: { invoice_number: invoice.invoice_number, enabled },
    });
    const io = req.app.get('io');
    if (io) io.to(`business:${businessId}`).emit('invoice:updated', invoiceSignal(invoice));

    return successResponse(res, { enabled }, 'overdue_notify_updated');
  } catch (error) { next(error); }
});

// ─── 재발송 — 이미 보낸 청구서를 "원본 그대로"(PDF 첨부, 독촉 톤 없음) 고객에게 다시 발송 ───
//   독촉(send-reminder)과 별개. 상태 무변경(draft→sent 전환 안 함). draft/canceled 제외.
//   용도: 고객이 메일을 못 받았거나 분실한 경우 깔끔하게 원본만 다시.
router.post('/:businessId/:id/resend', authenticateToken, reminderLimiter, checkBusinessAccess, requireMenu('qbill', 'write'), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const invoice = await Invoice.findOne({ where: { id: req.params.id, business_id: businessId } });
    if (!invoice) return errorResponse(res, 'Invoice not found', 404);
    if (invoice.status === 'draft' || invoice.status === 'canceled') return errorResponse(res, 'not_resendable', 400);
    // 수신자·참조 — 발송 라우트와 같은 함수(invoiceRecipient.mailTargetsOf) + 확인 창이 본 참조와 같은지(409)
    const targets = await require('../services/invoiceCc').confirmOr409(req, res, invoice);
    if (!targets) return;
    const recipient = targets.to;
    if (!recipient) return errorResponse(res, 'no_recipient', 400);
    // share_token 보장
    let shareToken = invoice.share_token;
    if (!shareToken) { shareToken = require('crypto').randomBytes(32).toString('hex'); await invoice.update({ share_token: shareToken }); }
    const shareUrl = `${appUrl()}/public/invoices/${shareToken}`;

    // ★ 발송은 /send 와 **같은 착지점**을 쓴다. 세 경로(send·resend·preview)가 각자 PDF 를 만들고
    //   각자 SMTP 를 부르면 반드시 갈라진다 — 실제로 입금자명 코드 폴백이 세 벌로 복사돼 있었다.
    require('../services/invoiceDelivery').queueDelivery({
      invoiceId: invoice.id,
      actorUserId: req.user.id,
      sendChat: false,
      sendEmail: true,
      message: req.body?.message ? String(req.body.message).slice(0, 1000) : '',
      shareUrl,
      io: req.app.get('io'),
      audience: 'customer',
    });

    // 추적 (상태 무변경)
    const meta = (invoice.meta && typeof invoice.meta === 'object') ? { ...invoice.meta } : {};
    meta.last_resent_at = new Date().toISOString();
    meta.resend_count = (Number(meta.resend_count) || 0) + 1;
    await invoice.update({ meta });
    require('../services/auditService').logAudit(req, {
      action: 'invoice.resend', targetType: 'invoice', targetId: invoice.id,
      newValue: { invoice_number: invoice.invoice_number, recipient, cc: targets.cc, resend_count: meta.resend_count },
    });
    const io = req.app.get('io');
    if (io) io.to(`business:${businessId}`).emit('invoice:updated', invoiceSignal(invoice));
    // sent:true 는 '보내기를 걸었다' 는 뜻이다 — 실제 도달 여부는 meta.email_delivery 가 말한다.
    return successResponse(res, { queued: true, to: recipient, cc: targets.cc, resend_count: meta.resend_count }, 'resend_queued');
  } catch (error) { next(error); }
});

// ─── Installment: 결제 완료 마킹 ───
// audit-exempt: 감사는 services/invoicePayments.markInstallmentPaid 안(트랜잭션 안, `invoice.installment.paid`) 한 곳
router.post('/:businessId/:id/installments/:installId/mark-paid', authenticateToken, checkBusinessAccess, requireMenu('qbill','write'), async (req, res, next) => {
  if (!assertInvoiceMutationOwner(req, res)) return;
  try {
    const paidAt = req.body?.paid_at ? new Date(req.body.paid_at) : new Date();
    const memo = req.body?.payer_memo ? String(req.body.payer_memo).slice(0, 200) : null;
    // 단일 착지점(services/invoicePayments.markInstallmentPaid) 위임 — Stripe webhook 과 동일 코어.
    //   부작용(status history·채팅 카드·socket·stage·overdue·bill event)은 서비스가 수행.
    let result;
    try {
      result = await markInstallmentPaid({
        businessId: Number(req.params.businessId),
        invoiceId: Number(req.params.id),
        installmentId: Number(req.params.installId),
        paidAt, payerMemo: memo,
        markedByUserId: req.user.id,
        method: 'bank_transfer',
        io: req.app.get('io'),
        source: 'manual', actor: { userId: req.user.id, ip: req.ip },
      });
    } catch (e) {
      if (e.code === 'NOT_FOUND') return errorResponse(res, e.message === 'invoice_not_found' ? 'Invoice not found' : 'Installment not found', 404);
      if (e.code === 'INVALID_STATE') return errorResponse(res, 'invalid_state', 400);
      throw e;
    }
    if (result.alreadyPaid) return errorResponse(res, 'invalid_state', 400);
    const { invoice: refreshed } = result;
    // 감사는 services/invoicePayments.markInstallmentPaid 안(트랜잭션 안, `invoice.installment.paid`) 한 곳 — 여기서 또 쓰면 두 줄이 된다.
    successResponse(res, refreshed, 'Installment paid');
  } catch (error) { next(error); }
});

// ─── Installment: 결제 완료 마킹 취소 ───
router.post('/:businessId/:id/installments/:installId/unmark-paid', authenticateToken, checkBusinessAccess, requireMenu('qbill','write'), async (req, res, next) => {
  if (!assertInvoiceMutationOwner(req, res)) return;
  const t = await sequelize.transaction();
  try {
    const invoice = await Invoice.findOne({
      where: { id: req.params.id, business_id: req.params.businessId }, transaction: t,
    });
    if (!invoice) { await t.rollback(); return errorResponse(res, 'Invoice not found', 404); }
    const inst = await InvoiceInstallment.findOne({
      where: { id: req.params.installId, invoice_id: invoice.id }, transaction: t,
    });
    if (!inst || inst.status !== 'paid') { await t.rollback(); return errorResponse(res, 'not_paid', 400); }
    await inst.update({ status: 'sent', paid_at: null, marked_by_user_id: null, marked_at: null, payer_memo: null }, { transaction: t });
    // ★ 결제 원장 회수 (D3) — 결제 취소는 "받은 적 없음"이므로 그 회차 payment 삭제.
    //   회차 status='paid' ↔ payment 존재 불변식 유지. 삭제 전 스냅샷을 잡아 audit 로 이력 보존
    //   (payment hard delete 로 pg_transaction_id 등이 사라지므로 — Fable 🟠2).
    const removedPayments = await InvoicePayment.findAll({ where: { invoice_id: invoice.id, installment_id: inst.id }, transaction: t });
    const removedSnapshot = removedPayments.map((p) => ({ id: p.id, amount: Number(p.amount), method: p.method, pg_provider: p.pg_provider, pg_transaction_id: p.pg_transaction_id, paid_at: p.paid_at }));
    await InvoicePayment.destroy({ where: { invoice_id: invoice.id, installment_id: inst.id }, transaction: t });
    const all = await InvoiceInstallment.findAll({ where: { invoice_id: invoice.id }, transaction: t });
    const paidSum = all.filter(i => i.status === 'paid').reduce((s, i) => s + Number(i.amount), 0);
    const totalSum = all.reduce((s, i) => s + Number(i.amount), 0);
    const prevStatus = invoice.status;
    // 열린 상태는 services/invoiceOverdue 한 곳(남은 회차 기한이 지났으면 «연체», 아니면 부분 결제·보냄)
    const newStatus = paidSum >= totalSum ? 'paid' : openStatusOf({ ...invoice.get({ plain: true }), status: 'sent' }, all);
    await invoice.update({ paid_amount: paidSum, status: newStatus, paid_at: newStatus === 'paid' ? invoice.paid_at : null }, { transaction: t });
    await t.commit();
    // 사이클 N+21 — status history
    setImmediate(() => recordInvoiceStatusChange(invoice, prevStatus, newStatus, req.user.id, 'installment unmark-paid'));
    const refreshed = await Invoice.findByPk(invoice.id, {
      include: [{ model: InvoiceInstallment, as: 'installments', separate: true, order: [['installment_no', 'ASC']] }],
    });
    // 채팅 카드 동기 (best-effort)
    await updateInvoiceChatCards(invoice.id, {
      status: refreshed.status,
      paid_at: refreshed.paid_at ? new Date(refreshed.paid_at).toISOString() : null,
      paid_amount: Number(refreshed.paid_amount || 0),
    });
    const io = req.app.get('io');
    if (io) io.to(`business:${invoice.business_id}`).emit('inbox:refresh', { reason: 'installment_unpaid', invoice_id: invoice.id });
    if (refreshed?.project_id) require('../services/projectStageEngine').onInvoiceChanged(refreshed.id).catch(() => null);
    require('../services/auditService').logAudit(req, {
      action: 'invoice.installment.unmark_paid',
      targetType: 'invoice_installment',
      targetId: inst.id,
      // 삭제된 payment 스냅샷을 audit 에 보존 (Fable 🟠2 — hard delete 로 pg_transaction_id 등이 사라지므로).
      //   bill_events.event_type 은 ENUM 이라 'payment_unmarked' 가 없어 audit 로 이력을 남긴다.
      newValue: { invoice_id: invoice.id, installment_no: inst.installment_no, invoice_status: newStatus, removed_payments: removedSnapshot },
    });
    successResponse(res, refreshed, 'Installment payment unmarked');
  } catch (error) { try { await t.rollback(); } catch {} next(error); }
});

// ─── 단일 invoice 결제 취소 (unmark-paid) — 회차 unmark 의 단일 버전 (Fable 🟠1) ───
//   실수로 "결제 확인" 한 단일 청구서를 되돌린다. paid → sent + payment 원장 회수.
//   split invoice 는 회차별 unmark 를 쓰므로 여기선 400. owner-only.
router.post('/:businessId/:id/unmark-paid', authenticateToken, checkBusinessAccess, requireMenu('qbill','write'), async (req, res, next) => {
  if (!assertInvoiceMutationOwner(req, res)) return;
  const t = await sequelize.transaction();
  try {
    const invoice = await Invoice.findOne({
      where: { id: req.params.id, business_id: req.params.businessId }, transaction: t, lock: t.LOCK.UPDATE,
    });
    if (!invoice) { await t.rollback(); return errorResponse(res, 'Invoice not found', 404); }
    if (invoice.installment_mode === 'split') { await t.rollback(); return errorResponse(res, 'use_installment_unmark — 분할 청구서는 회차별로 결제 취소하세요', 400); }
    if (invoice.status !== 'paid') { await t.rollback(); return errorResponse(res, 'not_paid', 400); }

    // 결제 원장 회수 — 삭제 전 스냅샷 보존(audit). 단일은 installment_id NULL.
    const removedPayments = await InvoicePayment.findAll({ where: { invoice_id: invoice.id, installment_id: null }, transaction: t });
    const removedSnapshot = removedPayments.map((p) => ({ id: p.id, amount: Number(p.amount), method: p.method, pg_provider: p.pg_provider, pg_transaction_id: p.pg_transaction_id, paid_at: p.paid_at }));
    await InvoicePayment.destroy({ where: { invoice_id: invoice.id, installment_id: null }, transaction: t });

    const prevStatus = invoice.status;
    // 기한이 이미 지났으면 «연체» 로 돌아간다(services/invoiceOverdue 한 곳 — cron 이 다음 날 바꾸던 것을 바로)
    const backTo = openStatusOf({ ...invoice.get({ plain: true }), status: 'sent', paid_amount: 0 }, []);
    await invoice.update({ status: backTo, paid_at: null, paid_amount: 0 }, { transaction: t });
    await t.commit();

    setImmediate(() => recordInvoiceStatusChange(invoice, prevStatus, backTo, req.user.id, 'invoice unmark-paid'));
    await updateInvoiceChatCards(invoice.id, { status: backTo, paid_at: null, paid_amount: 0 });
    const io = req.app.get('io');
    if (io) io.to(`business:${invoice.business_id}`).emit('inbox:refresh', { reason: 'invoice_status', invoice_id: invoice.id, status: backTo });
    if (invoice.project_id) require('../services/projectStageEngine').onInvoiceChanged(invoice.id).catch(() => null);
    require('../services/auditService').logAudit(req, {
      action: 'invoice.unmark_paid', targetType: 'invoice', targetId: invoice.id,
      newValue: { from: prevStatus, to: backTo, removed_payments: removedSnapshot },
    });
    const refreshed = await Invoice.findByPk(invoice.id);
    return successResponse(res, refreshed, 'Invoice payment unmarked');
  } catch (error) { try { await t.rollback(); } catch {} next(error); }
});

// ─── Installment: 세금계산서 발행 마킹 ───
router.post('/:businessId/:id/installments/:installId/mark-tax-invoice', authenticateToken, checkBusinessAccess, requireMenu('qbill','write'), async (req, res, next) => {
  if (!assertInvoiceMutationOwner(req, res)) return;
  try {
    const invoice = await Invoice.findOne({
      where: { id: req.params.id, business_id: req.params.businessId },
    });
    if (!invoice) return errorResponse(res, 'Invoice not found', 404);
    const inst = await InvoiceInstallment.findOne({
      where: { id: req.params.installId, invoice_id: invoice.id },
    });
    if (!inst) return errorResponse(res, 'Installment not found', 404);
    // 이중 발행 차단 — «완납 뒤 한 번에» 로 정한 청구서는 회차에 세금계산서를 달 수 없다(청구서 단위로 1장).
    {
      const allInsts = await taxMarksOf(invoice);
      if (receiptIssueModeOf(invoice, allInsts, 'tax') === 'once') return errorResponse(res, 'receipt_issue_once — 한 번에(총액 1장) 발행으로 정한 청구서입니다', 400);
      if (invoice.tax_invoice_status === 'issued' || invoice.tax_invoice_external_id) return errorResponse(res, 'invoice_tax_issued — 청구서 단위 세금계산서가 이미 발행됐습니다', 400);
    }
    const no = req.body?.tax_invoice_no ? String(req.body.tax_invoice_no).slice(0, 50) : null;
    const at = req.body?.tax_invoice_at ? new Date(req.body.tax_invoice_at) : new Date();
    if (!no) return errorResponse(res, 'tax_invoice_no required', 400);
    const taxFileId = await resolveReceiptFileId(req.body?.file_id, invoice.business_id);
    await inst.update({ tax_invoice_no: no, tax_invoice_at: at, tax_invoice_marked_by: req.user.id, ...(taxFileId !== undefined ? { tax_invoice_file_id: taxFileId } : {}) });
    // 사이클 N+51 — audit. 세금계산서 발행 마킹 (한국 사업자 컴플라이언스)
    require('../services/auditService').logAudit(req, {
      action: 'invoice.installment.mark_tax_invoice',
      targetType: 'invoice_installment',
      targetId: inst.id,
      newValue: {
        invoice_id: invoice.id,
        invoice_number: invoice.invoice_number,
        installment_no: inst.installment_no,
        tax_invoice_no: no,
        tax_invoice_at: at,
      },
    });
    const io = req.app.get('io');
    if (io) io.to(`business:${invoice.business_id}`).emit('inbox:refresh', { reason: 'tax_invoice_issued', invoice_id: invoice.id });
    if (invoice?.project_id) require('../services/projectStageEngine').onInvoiceChanged(invoice.id).catch(() => null);

    // 멤버 알림 — 세금계산서 발행 마킹
    try {
      const { Op } = require('sequelize');
      const { BusinessMember, Business } = require('../models');
      const { notifyMany } = require('./notifications');
      const biz = await Business.findByPk(invoice.business_id, { attributes: ['name', 'brand_name'] });
      // 받는 사람 = 청구를 처리할 수 있는 사람(owner/admin·청구 담당) — 일반 멤버 전원이 아니다(2026-10-23 D1)
      const { userIds: billIds } = await require('../services/billingRecipients').resolveBillingRecipients(invoice);
      const members = billIds.map((user_id) => ({ user_id }));
      notifyMany({
        userIds: members.map((m) => m.user_id),
        businessId: invoice.business_id, eventKind: 'tax_invoice',
        titleSpec: { feature: 'bill', action: 'bill_receipt_issued' },
        body: tr(`${invoice.invoice_number} ${inst.label || ''} 회차 발행번호 ${no}`, `${invoice.invoice_number} installment ${inst.label || ''} · issue no. ${no}`),
        link: `${appUrl()}/bills?tab=invoices&invoice=${invoice.id}`,
        ctaLabel: CTA.viewInvoice,
        workspaceName: biz?.brand_name || biz?.name || null,
        excludeUserId: req.user.id,
      }).catch((e) => console.warn('[notify tax_invoice]', e.message));
    } catch (e) { console.warn('[tax_invoice notify outer]', e.message); }

    if (wantsCustomerNotify(req)) await notifyCustomerReceiptIssued(req, invoice, 'tax', no, at);
    // Q Bill 타임라인 — 세금계산서 발행(회차)
    await logBillEvent('invoice', invoice.id, 'tax_issued', { actorUserId: req.user?.id, detail: { kind: 'tax', installment_no: inst.installment_no, label: inst.label, no } });
    successResponse(res, inst, 'Tax invoice marked');
  } catch (error) { next(error); }
});

// 회차별 현금영수증 발행 마킹 — 분할 결제는 회차마다 입금 시점 발급(현금영수증 거래 건별 원칙).
router.post('/:businessId/:id/installments/:installId/mark-cash-receipt', authenticateToken, checkBusinessAccess, requireMenu('qbill','write'), async (req, res, next) => {
  if (!assertInvoiceMutationOwner(req, res)) return;
  try {
    const invoice = await Invoice.findOne({ where: { id: req.params.id, business_id: req.params.businessId } });
    if (!invoice) return errorResponse(res, 'Invoice not found', 404);
    const inst = await InvoiceInstallment.findOne({ where: { id: req.params.installId, invoice_id: invoice.id } });
    if (!inst) return errorResponse(res, 'Installment not found', 404);
    const no = req.body?.cash_receipt_no ? String(req.body.cash_receipt_no).slice(0, 50) : null;
    const at = req.body?.cash_receipt_at ? new Date(req.body.cash_receipt_at) : new Date();
    if (!no) return errorResponse(res, 'cash_receipt_no required', 400);
    const cashFileId = await resolveReceiptFileId(req.body?.file_id, invoice.business_id);
    await inst.update({ cash_receipt_no: no, cash_receipt_at: at, cash_receipt_marked_by: req.user.id, ...(cashFileId !== undefined ? { cash_receipt_file_id: cashFileId } : {}) });
    require('../services/auditService').logAudit(req, {
      action: 'invoice.installment.mark_cash_receipt',
      targetType: 'invoice_installment',
      targetId: inst.id,
      newValue: { invoice_id: invoice.id, invoice_number: invoice.invoice_number, installment_no: inst.installment_no, cash_receipt_no: no, cash_receipt_at: at },
    });
    const io = req.app.get('io');
    if (io) io.to(`business:${invoice.business_id}`).emit('inbox:refresh', { reason: 'cash_receipt_issued', invoice_id: invoice.id });

    // 멤버 알림 — 현금영수증 발행 마킹
    try {
      const { Op } = require('sequelize');
      const { BusinessMember, Business } = require('../models');
      const { notifyMany } = require('./notifications');
      const biz = await Business.findByPk(invoice.business_id, { attributes: ['name', 'brand_name'] });
      // 받는 사람 = 청구를 처리할 수 있는 사람(owner/admin·청구 담당) — 일반 멤버 전원이 아니다(2026-10-23 D1)
      const { userIds: billIds } = await require('../services/billingRecipients').resolveBillingRecipients(invoice);
      const members = billIds.map((user_id) => ({ user_id }));
      notifyMany({
        userIds: members.map((m) => m.user_id),
        businessId: invoice.business_id, eventKind: 'tax_invoice',
        title: tr('현금영수증 발행 완료', 'Cash receipt issued'),
        body: tr(`${invoice.invoice_number} ${inst.label || ''} 회차 승인번호 ${no}`, `${invoice.invoice_number} installment ${inst.label || ''} · approval no. ${no}`),
        link: `${appUrl()}/bills?tab=invoices&invoice=${invoice.id}`,
        ctaLabel: CTA.viewInvoice,
        workspaceName: biz?.brand_name || biz?.name || null,
        excludeUserId: req.user.id,
      }).catch((e) => console.warn('[notify cash_receipt]', e.message));
    } catch (e) { console.warn('[cash_receipt notify outer]', e.message); }

    if (wantsCustomerNotify(req)) await notifyCustomerReceiptIssued(req, invoice, 'cash', no, at);
    // Q Bill 타임라인 — 현금영수증 발행(회차)
    await logBillEvent('invoice', invoice.id, 'tax_issued', { actorUserId: req.user?.id, detail: { kind: 'cash', installment_no: inst.installment_no, label: inst.label, no } });
    successResponse(res, inst, 'Cash receipt marked');
  } catch (error) { next(error); }
});

// ─── 단건 청구서 증빙 발행 마킹 (분할 아님) — 세금계산서 / 현금영수증 ───
// 외부 발행(홈택스/팝빌) 후 발행번호 수동 마킹. 재무 mutation → owner_only (assertInvoiceMutationOwner).
async function notifyReceiptIssued(req, invoice, kind, no) {
  const kindL = kindLabelOf(kind);
  try {
    const { Op } = require('sequelize');
    const { BusinessMember, Business } = require('../models');
    const { notifyMany } = require('./notifications');
    const biz = await Business.findByPk(invoice.business_id, { attributes: ['name', 'brand_name'] });
    // 받는 사람 = 청구를 처리할 수 있는 사람(owner/admin·청구 담당) — 일반 멤버 전원이 아니다(2026-10-23 D1)
    const { userIds: billIds } = await require('../services/billingRecipients').resolveBillingRecipients(invoice);
    const members = billIds.map((user_id) => ({ user_id }));
    notifyMany({
      userIds: members.map((m) => m.user_id),
      businessId: invoice.business_id, eventKind: 'tax_invoice',
      title: tr(`${kindL.ko} 발행 완료`, `${kindL.en} issued`),
      body: tr(`${invoice.invoice_number} 발행번호 ${no}`, `${invoice.invoice_number} · issue no. ${no}`),
      link: `${appUrl()}/bills?tab=invoices&invoice=${invoice.id}`,
      ctaLabel: CTA.viewInvoice,
      workspaceName: biz?.brand_name || biz?.name || null,
      excludeUserId: req.user.id,
    }).catch((e) => console.warn('[notify receipt issued]', e.message));
  } catch (e) { console.warn('[receipt issued notify outer]', e.message); }
}

// 증빙 발행 완료 → 고객에게 메일 통지 (신뢰 루프 완성). kind: 'tax'|'cash'.
//   수신자 우선순위: receipt_profile.tax_email > Client 세금/청구/초대 이메일 > invoice.recipient_email.
//   형식 검증 통과 + 명시적 수신자만 발송 (미인증 자동메일 금지 — memory feedback_no_automail_unverified).
// 증빙 통지 수신자·형식 검증은 services/receiptNotify.js 단일 원천 (증빙 큐 화면도 같은 함수를 쓴다).
const { EMAIL_RE, resolveReceiptNotifyEmail, resolveReceiptNotifyEmailSync } = require('../services/receiptNotify');

/** 고객 통지 여부 — 프론트가 명시적으로 `false` 를 보낼 때만 끈다.
 *  미전달은 발송(기존 동작 유지) — 옛 스크립트·외부 호출 호환. */
function wantsCustomerNotify(req) {
  return req?.body?.notify_customer !== false;
}

async function notifyCustomerReceiptIssued(req, invoice, kind, no, issuedAt) {
  try {
    const { Business } = require('../models');
    const to = await resolveReceiptNotifyEmail(invoice);
    if (!to) return; // 명시적 수신자 + 형식 검증
    const biz = await Business.findByPk(invoice.business_id, { attributes: ['name', 'brand_name', 'mail_from_name', 'mail_reply_to'] });
    const APP_URL = appUrl();
    const shareUrl = invoice.share_token ? `${APP_URL}/public/invoices/${invoice.share_token}` : null;
    const { sendReceiptIssuedEmail } = require('../services/emailService');
    await sendReceiptIssuedEmail({
      to, kind,
      lang: await require('../services/invoiceLang').invoiceLangOf(invoice),
      invoiceNumber: invoice.invoice_number,
      title: invoice.title || '',
      receiptNo: no,
      issuedAt: issuedAt || new Date(),
      ...require('../services/workspaceSender').workspaceSender(biz),
      shareUrl,
      businessId: invoice.business_id,
      invoiceId: invoice.id,
    });
  } catch (e) { console.warn('[receipt issued customer mail]', e.message); }
}

// 청구서 취소 시, 이미 발행된 증빙이 있으면 owner/admin 에게 "수정세금계산서/현금영수증 취소 필요" 알림 + audit.
//   자동 발행/취소는 하지 않음 — 외부(홈택스/팝빌) 수동 처리. 컴플라이언스 안전망(놓침 방지).
async function notifyReceiptCorrectionNeeded(req, invoice) {
  try {
    const hadTax = invoice.tax_invoice_status === 'issued' || !!invoice.tax_invoice_external_id;
    const hadCash = invoice.cash_receipt_status === 'issued' || !!invoice.cash_receipt_no;
    const insts = await InvoiceInstallment.findAll({ where: { invoice_id: invoice.id }, attributes: ['tax_invoice_no'] });
    const hadInstTax = insts.some((i) => !!i.tax_invoice_no);
    if (!hadTax && !hadCash && !hadInstTax) return; // 발행된 증빙 없으면 안내 불필요

    const kindL = kindLabelOf((hadCash && !hadTax && !hadInstTax) ? 'cash' : 'tax');
    require('../services/auditService').logAudit(req, {
      action: 'invoice.receipt_correction_needed', targetType: 'invoice', targetId: invoice.id,
      newValue: { invoice_number: invoice.invoice_number, had_tax: hadTax || hadInstTax, had_cash: hadCash },
    });
    const { Op } = require('sequelize');
    const { BusinessMember, Business } = require('../models');
    const { notifyMany } = require('./notifications');
    const biz = await Business.findByPk(invoice.business_id, { attributes: ['name', 'brand_name'] });
    const members = await BusinessMember.findAll({
      where: { business_id: invoice.business_id, removed_at: null, role: { [Op.in]: ['owner', 'admin'] } },
      attributes: ['user_id'],
    });
    await notifyMany({
      userIds: members.map((m) => m.user_id),
      businessId: invoice.business_id, eventKind: 'tax_invoice',
      title: tr(`${kindL.ko} 취소·수정 필요`, `${kindL.en} needs to be canceled or amended`),
      body: tr(`${invoice.invoice_number} 청구서가 취소되었습니다. 이미 발행된 ${kindL.ko}는 홈택스/팝빌에서 ${hadCash && !hadTax && !hadInstTax ? '취소' : '수정(수정세금계산서)'} 처리가 필요합니다.`,
        `Invoice ${invoice.invoice_number} was canceled. The ${kindL.en.toLowerCase()} already issued must be ${hadCash && !hadTax && !hadInstTax ? 'canceled' : 'amended (amended tax invoice)'} in Hometax/Popbill.`),
      link: `${appUrl()}/bills?tab=invoices&invoice=${invoice.id}`,
      ctaLabel: CTA.viewInvoice,
      workspaceName: biz?.brand_name || biz?.name || null,
    }).catch((e) => console.warn('[receipt correction notify]', e.message));
  } catch (e) { console.warn('[receipt correction outer]', e.message); }
}

router.post('/:businessId/:id/mark-tax-invoice', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), async (req, res, next) => {
  if (!assertInvoiceMutationOwner(req, res)) return;
  try {
    const invoice = await Invoice.findOne({ where: { id: req.params.id, business_id: req.params.businessId } });
    if (!invoice) return errorResponse(res, 'Invoice not found', 404);
    // 이중 발행 차단 — 분할 청구서는 «완납 뒤 한 번에» 일 때만 청구서 단위 1장. 회차마다면 회차에 단다.
    if (invoice.installment_mode === 'split') {
      const allInsts = await taxMarksOf(invoice);
      if (receiptIssueModeOf(invoice, allInsts, 'tax') !== 'once') return errorResponse(res, 'receipt_issue_per_installment — 분할 청구서는 회차마다 발행합니다', 400);
    }
    const no = req.body?.tax_invoice_no ? String(req.body.tax_invoice_no).slice(0, 50) : null;
    const at = req.body?.tax_invoice_at ? new Date(req.body.tax_invoice_at) : new Date();
    if (!no) return errorResponse(res, 'tax_invoice_no required', 400);
    const taxFileId = await resolveReceiptFileId(req.body?.file_id, invoice.business_id);
    await invoice.update({ tax_invoice_status: 'issued', tax_invoice_external_id: no, tax_invoice_issued_at: at, ...(taxFileId !== undefined ? { tax_invoice_file_id: taxFileId } : {}) });
    require('../services/auditService').logAudit(req, {
      action: 'invoice.mark_tax_invoice', targetType: 'invoice', targetId: invoice.id,
      newValue: { invoice_number: invoice.invoice_number, tax_invoice_no: no, tax_invoice_at: at },
    });
    const io = req.app.get('io');
    if (io) io.to(`business:${invoice.business_id}`).emit('inbox:refresh', { reason: 'tax_invoice_issued', invoice_id: invoice.id });
    if (invoice?.project_id) require('../services/projectStageEngine').onInvoiceChanged(invoice.id).catch(() => null);
    await notifyReceiptIssued(req, invoice, 'tax', no);
    if (wantsCustomerNotify(req)) await notifyCustomerReceiptIssued(req, invoice, 'tax', no, at);
    // Q Bill 타임라인 — 세금계산서 발행(단건)
    await logBillEvent('invoice', invoice.id, 'tax_issued', { actorUserId: req.user?.id, detail: { kind: 'tax', no } });
    successResponse(res, invoice, 'Tax invoice marked');
  } catch (error) { next(error); }
});

router.post('/:businessId/:id/mark-cash-receipt', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), async (req, res, next) => {
  if (!assertInvoiceMutationOwner(req, res)) return;
  try {
    const invoice = await Invoice.findOne({ where: { id: req.params.id, business_id: req.params.businessId } });
    if (!invoice) return errorResponse(res, 'Invoice not found', 404);
    const no = req.body?.cash_receipt_no ? String(req.body.cash_receipt_no).slice(0, 50) : null;
    const at = req.body?.cash_receipt_at ? new Date(req.body.cash_receipt_at) : new Date();
    if (!no) return errorResponse(res, 'cash_receipt_no required', 400);
    const cashFileId = await resolveReceiptFileId(req.body?.file_id, invoice.business_id);
    await invoice.update({ cash_receipt_status: 'issued', cash_receipt_no: no, cash_receipt_issued_at: at, ...(cashFileId !== undefined ? { cash_receipt_file_id: cashFileId } : {}) });
    require('../services/auditService').logAudit(req, {
      action: 'invoice.mark_cash_receipt', targetType: 'invoice', targetId: invoice.id,
      newValue: { invoice_number: invoice.invoice_number, cash_receipt_no: no, cash_receipt_at: at },
    });
    const io = req.app.get('io');
    if (io) io.to(`business:${invoice.business_id}`).emit('inbox:refresh', { reason: 'cash_receipt_issued', invoice_id: invoice.id });
    await notifyReceiptIssued(req, invoice, 'cash', no);
    if (wantsCustomerNotify(req)) await notifyCustomerReceiptIssued(req, invoice, 'cash', no, at);
    // Q Bill 타임라인 — 현금영수증 발행(단건)
    await logBillEvent('invoice', invoice.id, 'tax_issued', { actorUserId: req.user?.id, detail: { kind: 'cash', no } });
    successResponse(res, invoice, 'Cash receipt marked');
  } catch (error) { next(error); }
});

// ─── 증빙 수정·취소 마킹 (수정세금계산서 / 현금영수증 취소) — RECEIPT_CORRECTION_DESIGN ───
//   외부(홈택스/팝빌) 수정발행/취소 후 결과 마킹. 재무 mutation → owner_only.
const CORRECTION_REASONS = ['clerical', 'amount_change', 'return', 'cancel', 'duplicate', 'other'];

// 고객에게 증빙 정정 통지 (발행 통지와 동일 수신자 우선순위 + 형식검증)
async function notifyCustomerReceiptCorrected(req, invoice, corr) {
  try {
    const to = await resolveReceiptNotifyEmail(invoice);
    if (!to) return;
    const biz = await Business.findByPk(invoice.business_id, { attributes: ['name', 'brand_name', 'mail_from_name', 'mail_reply_to'] });
    const APP_URL = appUrl();
    const shareUrl = invoice.share_token ? `${APP_URL}/public/invoices/${invoice.share_token}` : null;
    const { sendReceiptCorrectionEmail } = require('../services/emailService');
    await sendReceiptCorrectionEmail({
      to, kind: corr.kind, reason: corr.reason,
      lang: await require('../services/invoiceLang').invoiceLangOf(invoice),
      invoiceNumber: invoice.invoice_number, title: invoice.title || '',
      correctedNo: corr.corrected_no, writtenAt: corr.written_at,
      ...require('../services/workspaceSender').workspaceSender(biz),
      shareUrl, customerNote: corr.customer_note || null,
      businessId: invoice.business_id, invoiceId: invoice.id,
    });
    await corr.update({ customer_notified_at: new Date() }).catch(() => {});
  } catch (e) { console.warn('[receipt correction customer mail]', e.message); }
}

// 멤버 알림 — 증빙 정정
async function notifyMembersReceiptCorrected(req, invoice, corr) {
  try {
    const { Op } = require('sequelize');
    const { BusinessMember, Business } = require('../models');
    const { notifyMany } = require('./notifications');
    const biz = await Business.findByPk(invoice.business_id, { attributes: ['name', 'brand_name'] });
    // 받는 사람 = 청구를 처리할 수 있는 사람(owner/admin·청구 담당) — 일반 멤버 전원이 아니다(2026-10-23 D1)
    const { userIds: billIds } = await require('../services/billingRecipients').resolveBillingRecipients(invoice);
    const members = billIds.map((user_id) => ({ user_id }));
    const kindL = kindLabelOf(corr.kind);
    const canceled = corr.reason === 'cancel' || corr.reason === 'duplicate';
    await notifyMany({
      userIds: members.map((m) => m.user_id),
      businessId: invoice.business_id, eventKind: 'tax_invoice',
      title: tr(`${kindL.ko} ${canceled ? '취소' : '수정'} 발행`, `${kindL.en} ${canceled ? 'canceled' : 'amended'}`),
      body: tr(`${invoice.invoice_number} ${kindL.ko} ${canceled ? '취소' : '수정'} — 번호 ${corr.corrected_no}`, `${invoice.invoice_number} ${kindL.en.toLowerCase()} ${canceled ? 'canceled' : 'amended'} — no. ${corr.corrected_no}`),
      link: `${appUrl()}/bills?tab=invoices&invoice=${invoice.id}`,
      ctaLabel: CTA.viewInvoice,
      workspaceName: biz?.brand_name || biz?.name || null,
      excludeUserId: req.user.id,
    }).catch((e) => console.warn('[notify correction]', e.message));
  } catch (e) { console.warn('[correction notify outer]', e.message); }
}

async function recordCorrection(req, res, { installmentId }) {
  if (!assertInvoiceMutationOwner(req, res)) return;
  const invoice = await Invoice.findOne({ where: { id: req.params.id, business_id: req.params.businessId } });
  if (!invoice) return errorResponse(res, 'Invoice not found', 404);
  let inst = null;
  if (installmentId) {
    inst = await InvoiceInstallment.findOne({ where: { id: installmentId, invoice_id: invoice.id } });
    if (!inst) return errorResponse(res, 'Installment not found', 404);
  }
  const b = req.body || {};
  const kind = b.kind === 'cash' ? 'cash' : 'tax';
  const reason = CORRECTION_REASONS.includes(b.reason) ? b.reason : null;
  if (!reason) return errorResponse(res, 'invalid_reason', 400);
  const correctedNo = b.corrected_no ? String(b.corrected_no).slice(0, 50) : null;
  if (!correctedNo) return errorResponse(res, 'corrected_no required', 400);
  const writtenAt = b.written_at ? new Date(b.written_at) : new Date();
  const amountDelta = (b.amount_delta != null && b.amount_delta !== '') ? Number(b.amount_delta) : null;
  // 원 발행 번호 snapshot
  const originalNo = inst
    ? (kind === 'cash' ? inst.cash_receipt_no : inst.tax_invoice_no)
    : (kind === 'cash' ? invoice.cash_receipt_no : invoice.tax_invoice_external_id);

  const corr = await ReceiptCorrection.create({
    business_id: invoice.business_id,
    invoice_id: invoice.id,
    installment_id: inst ? inst.id : null,
    kind, reason,
    original_no: originalNo || null,
    corrected_no: correctedNo,
    written_at: writtenAt,
    amount_delta: amountDelta,
    currency: invoice.currency || 'KRW',
    customer_note: b.customer_note ? String(b.customer_note).slice(0, 300) : null,
    marked_by: req.user.id,
  });

  require('../services/auditService').logAudit(req, {
    action: inst ? 'invoice.installment.receipt.correction' : 'invoice.receipt.correction',
    targetType: inst ? 'invoice_installment' : 'invoice',
    targetId: inst ? inst.id : invoice.id,
    newValue: { invoice_number: invoice.invoice_number, kind, reason, corrected_no: correctedNo, amount_delta: amountDelta },
  });
  const io = req.app.get('io');
  if (io) io.to(`business:${invoice.business_id}`).emit('inbox:refresh', { reason: 'receipt_corrected', invoice_id: invoice.id });
  await notifyMembersReceiptCorrected(req, invoice, corr);
  if (wantsCustomerNotify(req)) await notifyCustomerReceiptCorrected(req, invoice, corr);
  // Q Bill 타임라인 — 증빙 정정/취소 (수정세금계산서·현금영수증 취소)
  await logBillEvent('invoice', invoice.id, 'commented', { actorUserId: req.user?.id, detail: { kind: 'correction', correction_kind: kind, reason, corrected_no: correctedNo, installment_no: inst ? inst.installment_no : null } });
  return successResponse(res, corr, 'Correction recorded');
}

// audit-exempt: 감사는 recordCorrection() 이 쓴다(invoice[.installment].receipt.correction)
router.post('/:businessId/:id/corrections', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), async (req, res, next) => {
  try { await recordCorrection(req, res, { installmentId: null }); } catch (error) { next(error); }
});
// audit-exempt: 감사는 recordCorrection() 이 쓴다(invoice[.installment].receipt.correction)
router.post('/:businessId/:id/installments/:installId/corrections', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), async (req, res, next) => {
  try { await recordCorrection(req, res, { installmentId: req.params.installId }); } catch (error) { next(error); }
});
// 정정 이력 조회 (read)
router.get('/:businessId/:id/corrections', authenticateToken, attachWorkspaceScope(), requireMenu('qbill', 'read', { allowNonMember: true }), async (req, res, next) => {
  try {
    const invoice = await Invoice.findOne({ where: { id: req.params.id, business_id: req.params.businessId } });
    if (!invoice) return errorResponse(res, 'Invoice not found', 404);
    if (!(await canAccessInvoice(req.user.id, invoice, req.scope))) return errorResponse(res, 'forbidden', 403);
    const rows = await ReceiptCorrection.findAll({ where: { invoice_id: invoice.id }, order: [['created_at', 'DESC']] });
    return successResponse(res, rows);
  } catch (error) { next(error); }
});

// ─── Invoice: 삭제 (draft / canceled 만 허용) ───
router.delete('/:businessId/:id', authenticateToken, checkBusinessAccess, requireMenu('qbill','write'), async (req, res, next) => {
  if (!assertInvoiceMutationOwner(req, res)) return;
  try {
    const invoice = await Invoice.findOne({
      where: { id: req.params.id, business_id: req.params.businessId },
    });
    if (!invoice) return errorResponse(res, 'Invoice not found', 404);
    if (!['draft', 'canceled'].includes(invoice.status)) {
      return errorResponse(res, 'only_draft_or_canceled_can_be_deleted', 400, { current_status: invoice.status });
    }
    // installments + items + invoice 삭제 (cascade 안 되어 있으면 명시)
    // FK 정책: invoice_items / invoice_installments / invoice_status_history / receipt_corrections
    //   모두 ON DELETE 미명시 → 명시 삭제 필요. (status_history 누락 시 발송/취소 청구서 삭제가 FK 로 막힘 — 운영 버그 fix)
    await InvoiceInstallment.destroy({ where: { invoice_id: invoice.id } });
    await InvoiceItem.destroy({ where: { invoice_id: invoice.id } });
    await sequelize.query('DELETE FROM invoice_status_history WHERE invoice_id = ?', { replacements: [invoice.id] }).catch(() => {});
    await sequelize.query('DELETE FROM receipt_corrections WHERE invoice_id = ?', { replacements: [invoice.id] }).catch(() => {});
    await require('../models').InvoiceAttachment.destroy({ where: { invoice_id: invoice.id } });   // 연결만(원본 파일·문서는 그대로)
    const snap = {
      id: invoice.id,
      business_id: invoice.business_id,
      invoice_number: invoice.invoice_number,
      title: invoice.title,
      status: invoice.status,
      grand_total: invoice.grand_total,
      currency: invoice.currency,
    };
    await invoice.destroy();
    broadcastInvoice(req, snap, 'invoice:deleted');
    // 사이클 N+51 — audit. 청구서 삭제 = 재무 mutation
    require('../services/auditService').logAudit(req, {
      action: 'invoice.delete',
      targetType: 'invoice',
      targetId: snap.id,
      oldValue: snap,
    });
    return successResponse(res, { deleted: true });
  } catch (err) { next(err); }
});

// ─── Installment: 취소 ───
router.delete('/:businessId/:id/installments/:installId', authenticateToken, checkBusinessAccess, requireMenu('qbill','write'), async (req, res, next) => {
  if (!assertInvoiceMutationOwner(req, res)) return;
  try {
    const invoice = await Invoice.findOne({
      where: { id: req.params.id, business_id: req.params.businessId },
    });
    if (!invoice) return errorResponse(res, 'Invoice not found', 404);
    const inst = await InvoiceInstallment.findOne({
      where: { id: req.params.installId, invoice_id: invoice.id },
    });
    if (!inst) return errorResponse(res, 'Installment not found', 404);
    if (inst.status === 'paid') return errorResponse(res, 'cannot_cancel_paid', 400);
    const prevStatus = inst.status;
    await inst.update({ status: 'canceled' });
    // 사이클 N+51 — audit. installment 취소
    require('../services/auditService').logAudit(req, {
      action: 'invoice.installment.cancel',
      targetType: 'invoice_installment',
      targetId: inst.id,
      oldValue: { status: prevStatus },
      newValue: {
        status: 'canceled',
        invoice_id: invoice.id,
        invoice_number: invoice.invoice_number,
        installment_no: inst.installment_no,
        amount: inst.amount,
      },
    });
    // 실시간 반영 (CLAUDE.md §16 (b)) — 이 라우트만 broadcast 를 안 불러서, 회차를 취소해도
    //   다른 탭·다른 사용자 화면의 청구서 리스트가 그대로 남아 있었다.
    //   `invoice` 인스턴스로 부른다 — 이 스코프에 갱신본 변수는 없고, broadcastInvoice 는 business_id 만 쓴다.
    broadcastInvoice(req, invoice, 'invoice:updated');
    successResponse(res, inst, 'Installment canceled');
  } catch (error) { next(error); }
});

// 증빙 설정 꼬리 경로(receipt-issue-mode · receipt-timing · payer-label)는 routes/invoice_receipt_settings.js (2026-12-07 god-file 나눔)

// ─── 외부 카드 결제 링크 (2026-10-15) ───
// PATCH /:businessId/:id/card-pay-link  body: { url, installment_id? }
//   국내 결제 대행사(토스페이먼츠 링크페이·페이앱 등)에서 만든 주소를 청구서(단일) 또는 회차(분할)에 건다.
//   고객용 청구서 화면에 «카드로 결제» 버튼으로 보인다. 결제 결과는 받지 않는다 — 확정은 발행자(mark-paid).
//   돈이 들어갈 길을 바꾸는 일이라 계좌·발송·결제 마킹과 같은 owner 게이트. 발행 뒤에도 걸 수 있다(링크는 금액을 알고 만든다).
//   빈 값 = 링크 떼기. 검증은 services/cardPayLink 한 곳(https + 결제 대행사 도메인).
router.patch('/:businessId/:id/card-pay-link', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), async (req, res, next) => {
  if (!assertInvoiceMutationOwner(req, res)) return;
  try {
    const invoice = await Invoice.findOne({ where: { id: req.params.id, business_id: req.params.businessId } });
    if (!invoice) return errorResponse(res, 'Invoice not found', 404);
    if (invoice.status === 'paid' || invoice.status === 'canceled') return errorResponse(res, 'invoice_closed', 400);
    const norm = normalizeCardPayUrl(req.body ? req.body.url : undefined);
    if (norm.error) return errorResponse(res, `card_pay_url_${norm.error}`, 400);

    const isSplit = invoice.installment_mode === 'split';
    const instId = req.body && req.body.installment_id ? Number(req.body.installment_id) : null;
    let target = invoice;
    if (isSplit) {
      if (!instId) return errorResponse(res, 'installment_id_required', 400);
      const inst = await InvoiceInstallment.findOne({ where: { id: instId, invoice_id: invoice.id } });
      if (!inst) return errorResponse(res, 'installment_not_found', 404);
      if (inst.status === 'paid' || inst.status === 'canceled') return errorResponse(res, 'installment_closed', 400);
      target = inst;
    } else if (instId) {
      return errorResponse(res, 'not_split', 400);
    }
    const prev = target.card_pay_url || null;
    if (prev !== norm.url) {
      await target.update({ card_pay_url: norm.url });
      require('../services/auditService').logAudit(req, {
        action: 'invoice.card_pay_link',
        targetType: 'invoice',
        targetId: invoice.id,
        businessId: invoice.business_id,
        oldValue: { card_pay_url: prev, installment_id: isSplit ? target.id : null },
        newValue: { card_pay_url: norm.url, installment_id: isSplit ? target.id : null },
      });
      broadcastInvoice(req, invoice);
    }
    return successResponse(res, { card_pay_url: norm.url, installment_id: isSplit ? target.id : null });
  } catch (error) { next(error); }
});

// Update invoice status
router.patch('/:businessId/:id/status', authenticateToken, checkBusinessAccess, requireMenu('qbill','write'), async (req, res, next) => {
  try {
    // 인보이스 상태 변경(특히 'paid')은 owner 또는 platform_admin 만
    if (req.businessRole !== 'owner' && req.user.platform_role !== 'platform_admin') {
      return errorResponse(res, 'owner_only', 403);
    }
    const invoice = await Invoice.findOne({
      where: { id: req.params.id, business_id: req.params.businessId }
    });
    if (!invoice) return errorResponse(res, 'Invoice not found', 404);

    const { status } = req.body;
    const validStatuses = ['draft', 'sent', 'paid', 'overdue', 'canceled'];
    if (!validStatuses.includes(status)) {
      return errorResponse(res, 'Invalid status', 400);
    }

    const prevStatus = invoice.status;

    // ★ status='paid' 는 결제 원장 단일 착지점(markInvoicePaid)으로 위임한다 (R6/D2).
    //   - split invoice 는 회차별 mark-paid 로만 결제 — PATCH paid 를 막아 원장 누락(매출 0)·불변식 위반 차단.
    //   - 단일 invoice 는 markInvoicePaid 가 트랜잭션+락+원장 append + 부작용(chat card·overdue·bill event·
    //     socket·status history)을 모두 수행하므로, 라우트는 audit 만 남기고 즉시 반환(부작용 중복 방지).
    if (status === 'paid') {
      if (invoice.installment_mode === 'split') {
        return errorResponse(res, 'use_installment_mark_paid — split invoice 는 회차별로 결제 처리하세요', 400);
      }
      // draft/canceled 는 결제 불가 — markInvoicePaid 의 INVALID_STATE 를 400 으로 표면화 (🟠3, 기본 500 방지).
      if (invoice.status === 'draft' || invoice.status === 'canceled') {
        return errorResponse(res, 'invoice_not_payable — draft/canceled 는 결제할 수 없습니다', 400);
      }
      const result = await markInvoicePaid({
        businessId: Number(req.params.businessId),
        invoiceId: invoice.id,
        markedByUserId: req.user.id,
        method: 'bank_transfer',
        io: req.app.get('io'),
        source: 'manual', actor: { userId: req.user.id, ip: req.ip },
      });
      // 감사는 markInvoicePaid 안(트랜잭션 안, `invoice.paid`) 한 곳이다. 이미 paid(멱등)면 사건이 아니라 0행.
      return successResponse(res, result.invoice || invoice);
    }

    // ★ 여기 도달하는 status = draft/sent/overdue/canceled (paid 는 위에서 위임 처리).
    //   받은 돈(status='paid' OR paid_amount>0 OR paid 회차)이 있는 청구서를 paid 밖으로 되돌리면
    //   payment 원장이 남은 채 재-paid 시 이중계상된다(Fable 🔴). 되돌리기 전 unmark-paid 강제.
    //   status='paid' 조건 포함 → 레거시 paid_amount=0 인 옛 paid 건도 차단(🟠1).
    const paidInstCount = await InvoiceInstallment.count({ where: { invoice_id: invoice.id, status: 'paid' } });
    const hasReceivedMoney = invoice.status === 'paid' || Number(invoice.paid_amount || 0) > 0 || paidInstCount > 0;
    if (hasReceivedMoney) {
      return errorResponse(res, 'cannot_change_paid — 결제된 청구서는 되돌리기/취소 전 회차별 unmark-paid 가 필요합니다', 400);
    }

    const updates = { status };
    if (status === 'sent' && !invoice.sent_at) {
      updates.sent_at = new Date();
      updates.issued_at = await require('../services/invoiceIssuedAt').issuedAtForBusiness(invoice.business_id);
    }
    if (status === 'canceled') updates.paid_at = null;

    await invoice.update(updates);
    // 사이클 N+21 — status history
    setImmediate(() => recordInvoiceStatusChange(invoice, prevStatus, status, req.user.id, 'PATCH /:id/status'));

    require('../services/auditService').logAudit(req, {
      action: 'invoice.status.change',
      targetType: 'invoice',
      targetId: invoice.id,
      oldValue: { status: prevStatus },
      newValue: { status },
    });

    // 채팅 카드 동기 (단일 발행 청구서의 PATCH status 도 카드 갱신)
    await updateInvoiceChatCards(invoice.id, {
      status: invoice.status,
      paid_at: invoice.paid_at ? new Date(invoice.paid_at).toISOString() : null,
      paid_amount: Number(invoice.paid_amount || 0),
    });

    const io = req.app.get('io');
    if (io) io.to(`business:${invoice.business_id}`).emit('inbox:refresh', { reason: 'invoice_status', invoice_id: invoice.id, status });

    if (status === 'paid') {
      require('../services/overdue_handler').unpauseProjectIfApplicable(invoice).catch(() => null);
    }
    if (status === 'canceled' && prevStatus !== 'canceled') {
      await notifyReceiptCorrectionNeeded(req, invoice);
    }

    // Q Bill 타임라인 — 단일 청구서 상태 전이 (paid_full/canceled/overdue)
    if (prevStatus !== status) {
      const evMap = { paid: 'paid_full', canceled: 'canceled', overdue: 'overdue' };
      if (evMap[status]) {
        await logBillEvent('invoice', invoice.id, evMap[status], {
          actorUserId: req.user?.id,
          detail: { from: prevStatus, amount: invoice.grand_total },
        });
      }
    }

    successResponse(res, invoice);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
// 재무 변경 판정 한 벌 — routes/invoice_dates.js 도 이 함수를 쓴다(판정을 다시 쓰지 않는다)
module.exports.assertInvoiceMutationOwner = assertInvoiceMutationOwner;
module.exports.broadcastInvoice = broadcastInvoice;
