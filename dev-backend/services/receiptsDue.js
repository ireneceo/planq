// 증빙(세금계산서 · 현금영수증) 발행 의무 — 단일 진실 원천 (Single Source of Truth)
//
// 증빙 큐(QBill 탭)와 대시보드 인박스가 "발행해야 할 증빙"을 각자 다르게 계산하던 회귀를 차단한다.
// 두 곳 모두 이 헬퍼를 거쳐 같은 행/숫자를 본다 (CLAUDE.md §16 실시간 일관성).
//
// 핵심 도메인 규칙 (한국):
//  - 세금계산서: 법정 발행 기한 = 공급일이 속한 달의 다음 달 10일. (우리 모델은 입금후발행 → 공급일 ≈ 결제일)
//  - 현금영수증: 거래 시점 즉시 발급이 원칙 → 권장 기한 = 결제일 + 7일 (법정 문구 아님, 운영 가이드용).
//  - 발행 대상 판정: invoice.receipt_type 우선. 레거시(none)는 한국 사업자 고객이면 세금계산서로 fallback.
//  - 발행 시점 기본은 "입금완료(paid)" 후(입금후발행). 분할은 회차별 paid 기준.
//  - 예외: 세금계산서 «결제 전 발행»(선발행, 2026-12-07 Fable 설계 docs/TAX_INVOICE_PRE_ISSUE_DESIGN.md) — receiptTimingOf 가
//    before_payment 면 미결제 청구서(회차)도 «발행 필요» 로 오른다. 기한은 법정이 아니라 «권장»(due_kind 'pre_payment').
//    PlanQ 는 공급시기를 모른다 — 법 판정(적법·가산세)을 말하지 않고 «발행 후 N일 미입금» 만 중립으로 알린다.

const { Op } = require('sequelize');
const { resolveReceiptNotifyEmailSync } = require('./receiptNotify');
const { roundMoney } = require('./money');
const { splitTax } = require('./taxCalc');
const { dateStrInTz } = require('../utils/datetime');
const { blockOf, receiptCountryBlockOf, issuedKindOf, attachSellerCountry } = require('./receiptCountry');

// 결제일·발행기한의 날짜 = 한국 날짜 (홈택스 파일·회계용 엑셀과 같은 기준). 서버 시계(UTC)로 달을 가르면
//   한국 1일 00~09시 입금이 전달 결제가 되어 기한이 한 달 이르게 나온다(2026-12-29).
const RECEIPT_TZ = 'Asia/Seoul';
const endOfKstDay = (ymd) => new Date(`${ymd}T23:59:59+09:00`);

/** 세금계산서 법정 기한: 결제일이 속한 달의 다음 달 10일 23:59:59 (한국 시각) */
function taxInvoiceDueDate(paidAt) {
  if (!paidAt) return null;
  const d = new Date(paidAt);
  if (isNaN(d.getTime())) return null;
  const [y, m] = dateStrInTz(d, RECEIPT_TZ).split('-').map(Number);
  return endOfKstDay(m === 12 ? `${y + 1}-01-10` : `${y}-${String(m + 1).padStart(2, '0')}-10`);
}

/** 현금영수증 권장 기한: 결제일 + 7일 */
function cashReceiptDueDate(paidAt) {
  if (!paidAt) return null;
  const d = new Date(paidAt);
  if (isNaN(d.getTime())) return null;
  return new Date(d.getTime() + 7 * 86400 * 1000);
}

/** Date|string → ISO 문자열 (Sequelize DATE 가 Date 객체라 sort/JSON 일관성 위해 정규화) */
function iso(v) {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

/** 발행 전 행의 긴급도: overdue(기한지남) / soon(3일 이내) / normal */
function urgencyOf(dueAt) {
  if (!dueAt) return 'normal';
  const ms = dueAt.getTime() - Date.now();
  if (ms < 0) return 'overdue';
  if (ms < 3 * 86400 * 1000) return 'soon';
  return 'normal';
}

/**
 * 한 invoice 의 receipt 종류 판정.
 *   나라로 막히면(우리 회사 또는 고객이 해외) 이미 발행한 것만 남긴다 — services/receiptCountry (2026-12-30).
 *   막히지 않으면 옛 식 그대로다. 파는 쪽 나라는 부르는 쪽이 attachSellerCountry 로 붙인다.
 * @returns 'tax' | 'cash' | null
 */
function receiptKindOf(inv, client) {
  if (receiptCountryBlockOf(inv, client)) return issuedKindOf(inv);
  if (inv.receipt_type === 'tax_invoice') return 'tax';
  if (inv.receipt_type === 'cash_receipt') return 'cash';
  // 레거시: receipt_type 미지정인데 한국 사업자 고객이면 세금계산서 대상으로 본다 (과거 동작 보존, 보수적).
  if ((!inv.receipt_type || inv.receipt_type === 'none') && client && client.is_business
      && (client.country === 'KR' || !client.country)) {
    return 'tax';
  }
  return null;
}

/**
 * 청구서 **생성 시점**에 기본으로 넣을 receipt_type 판정 — 정기청구 엔진 전용 단일 원천.
 *
 * 왜 필요한가 (운영 피드백, 2026-08-03 Irene):
 *   정기 청구서는 매달 자동 생성되는데 `recurring_invoice.js` / `clientSubscriptionBilling.js` 의
 *   payload 에 `receipt_type` 이 아예 없어 모델 기본값 `'none'` 으로 떨어졌다. 고객이 한국 사업자로
 *   등록돼 있고 사업자번호·세금계산서 이메일까지 DB 에 다 있는데도 화면엔 "발행 대상 아님" 이 떴다.
 *
 * 술어를 여기 두는 이유: 위 `receiptKindOf()` 와 **같은 파일·같은 기준**이어야 한다.
 *   판정이 갈라지면 "목록엔 증빙 대기인데 상세엔 대상 아님" 같은 모순이 생긴다.
 *
 * 설계 결정 (Fable 설계 게이트):
 *   - `biz_tax_id` 는 **게이트에 넣지 않는다.** 사업자번호는 "결제 후 고객이 공개 페이지에서 직접
 *     입력"하는 정식 흐름이 있다(routes/invoices.js 의 public receipt-request). 발행 의향과
 *     데이터 완비는 별개 축이다.
 *   - 개인 고객(is_business=false)은 `'none'`. 현금영수증은 식별번호(휴대폰)가 필요해 고객 제출로만
 *     세팅된다 — 엔진이 임의로 cash 를 찍으면 안 된다.
 *   - 외화는 한국 세금계산서 발행 대상이 아니다(수동 모달의 `canTax` 와 동일 기준).
 *   - 우리 회사(sellerCountry = businesses.tax_country) 또는 고객이 해외면 대상이 아니다.
 *
 * @returns 'tax_invoice' | 'none'
 */
function defaultReceiptTypeFor(client, currency, sellerCountry) {
  if (blockOf(sellerCountry, client)) return 'none';
  if ((currency || 'KRW') !== 'KRW') return 'none';
  if (!client || !client.is_business) return 'none';
  return 'tax_invoice';
}

/** 수취자명 / 식별번호 resolve (receipt_profile → Client → recipient_* 순) */
function resolveRecipient(inv, client, kind) {
  const p = inv.receipt_profile || null;
  if (kind === 'tax') {
    const recipient_name = (p && p.biz_name)
      || (client && (client.biz_name || client.company_name || client.display_name))
      || inv.recipient_business_name || inv.recipient_email || null;
    const tax_id = (p && p.biz_tax_id) || (client && client.biz_tax_id)
      || inv.recipient_business_number || null;
    return { recipient_name, tax_id };
  }
  // cash receipt — 개인/지출증빙
  const recipient_name = (p && p.requested_by_name)
    || (client && (client.display_name || client.company_name))
    || inv.recipient_email || null;
  const tax_id = (p && p.cr_identifier) || null; // 휴대폰/사업자번호 등 식별번호
  return { recipient_name, tax_id };
}

/** 회차별 공급가 — 마지막 회차 이외는 회차 금액을 청구서 세율로 역산(services/taxCalc), 마지막이 나머지 */
function installmentSupplies(inv, installments) {
  const out = new Map();
  if (!installments.length) return out;
  const cur = inv.currency || 'KRW';
  const rate = Number(inv.vat_rate ?? 0);
  const total = Number(inv.subtotal ?? 0);
  const sorted = [...installments].sort((a, b) => Number(a.installment_no) - Number(b.installment_no));
  let used = 0;
  sorted.forEach((ins, i) => {
    const s = i < sorted.length - 1
      ? splitTax({ amount: Number(ins.amount || 0), rate, mode: 'inclusive', currency: cur }).subtotal
      : roundMoney(total - used, cur);
    used = roundMoney(used + s, cur);
    out.set(ins.id, s);
  });
  return out;
}

/**
 * 분할 청구서의 세금계산서 발행 방식 — 'per_installment'(회차마다, 기본) | 'once'(완납 뒤 총액 1장).
 *   저장은 invoices.meta.receipt_issue = { mode, by:'client'|'issuer', at } (receipt_profile 은 제출마다 덮이고
 *   다른 청구서 prefill 로 번져서 쓰지 않는다 — Fable 설계 2026-12-01).
 *   ★ 회차 하나라도 세금계산서가 발행됐으면 값과 무관하게 회차마다(읽기 쪽 방어 — 이중 발행 차단).
 *   분할이 아니거나 세금계산서가 아니면 null(선택 대상 아님 — 현금영수증은 결제 때마다).
 */
const RECEIPT_ISSUE_MODES = ['per_installment', 'once'];
function receiptIssueModeOf(inv, installments, kind) {
  if (!inv || inv.installment_mode !== 'split') return null;
  const k = kind !== undefined ? kind : receiptKindOf(inv, inv.Client || inv.client || null);
  if (k !== 'tax') return null;
  const list = installments || inv.installments || [];
  if (list.some((i) => !!i.tax_invoice_no)) return 'per_installment';
  // 청구서 단위(총액) 발행이 이미 있으면 한 번에 — 옛 코드가 분할에도 청구서 단위 마킹을 허용했다(Fable 검증 비차단 2).
  if (inv.tax_invoice_status === 'issued' || inv.tax_invoice_external_id) return 'once';
  const meta = inv.meta && typeof inv.meta === 'object' ? inv.meta : {};
  return meta.receipt_issue && meta.receipt_issue.mode === 'once' ? 'once' : 'per_installment';
}

/**
 * 발행 방식을 바꿀 수 없는 이유 — null 이면 바꿀 수 있다. who: 'client' | 'issuer'.
 *   ① 회차 발행 있음 → 회차마다 고정 ② 청구서 단위 발행 있음 → 한 번에 고정 ③ 발행자가 정했으면 고객은 못 바꿈
 */
function receiptIssueLockOf(inv, installments, who) {
  const list = installments || inv.installments || [];
  if (list.some((i) => !!i.tax_invoice_no)) return 'installment_issued';
  if (inv.tax_invoice_status === 'issued' || inv.tax_invoice_external_id) return 'invoice_issued';
  const meta = inv.meta && typeof inv.meta === 'object' ? inv.meta : {};
  if (who === 'client' && meta.receipt_issue && meta.receipt_issue.by === 'issuer') return 'issuer_decided';
  return null;
}

/**
 * 세금계산서 발행 시점 — 'after_payment'(입금 후, 기본) | 'before_payment'(결제 전 발행 = 선발행).
 *   순서(Fable 2026-12-07): 청구서 발행자 확정(meta.receipt_timing by issuer) > 청구서 고객 희망(by client)
 *     > 고객 기본값 clients.tax_invoice_before_payment(**생성 때 복사하지 않고 지금 값**) > after.
 *   세금계산서가 아니면 null(현금영수증·외화·개인은 대상 아님 — receiptKindOf 가 거른다).
 * @returns {{ mode: 'after_payment'|'before_payment', by: 'issuer'|'client'|'client_default'|null, at: string|null } | null}
 */
const RECEIPT_TIMINGS = ['after_payment', 'before_payment'];
function receiptTimingOf(inv, client, kind) {
  if (!inv) return null;
  const c = client !== undefined ? client : (inv.Client || inv.client || null);
  const k = kind !== undefined ? kind : receiptKindOf(inv, c);
  if (k !== 'tax') return null;
  if (inv.currency && inv.currency !== 'KRW') return null; // 외화 청구서는 선발행 대상 아님(설계 §6)
  const meta = inv.meta && typeof inv.meta === 'object' ? inv.meta : {};
  const rt = meta.receipt_timing;
  if (rt && RECEIPT_TIMINGS.includes(rt.mode) && rt.by === 'issuer') return { mode: rt.mode, by: 'issuer', at: rt.at || null };
  if (rt && RECEIPT_TIMINGS.includes(rt.mode) && rt.by === 'client') return { mode: rt.mode, by: 'client', at: rt.at || null };
  if (c && (c.tax_invoice_before_payment === true || c.tax_invoice_before_payment === 1)) return { mode: 'before_payment', by: 'client_default', at: null };
  return { mode: 'after_payment', by: null, at: null };
}

/** 분할 «한 번에»(총액 1장) 선발행은 발행자가 그 방식을 확정했을 때만 — 고객 희망 once 만으로는 총액을 미리 발행 대상으로 올리지 않는다(Fable 완료 검증 3). */
function onceConfirmedByIssuer(inv) {
  const meta = inv && inv.meta && typeof inv.meta === 'object' ? inv.meta : {};
  return !!(meta.receipt_issue && meta.receipt_issue.mode === 'once' && meta.receipt_issue.by === 'issuer');
}
/** DATE·DATEONLY 값 → 'YYYY-MM-DD' (Date 는 로컬 날짜) */
function ymdOf(v) {
  if (!v) return null;
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return null;
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  }
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v));
  return m ? m[1] : null;
}

/** 결제 전 발행 대상이 되는 청구서 상태 — 발송된 미결제(부분 결제·연체 포함). 초안·취소·완납은 아님. */
const PRE_PAY_STATUSES = ['sent', 'partially_paid', 'overdue'];

const DAY_MS = 86400 * 1000;
/** DATEONLY('YYYY-MM-DD')|Date → 그날 23:59:59 (한국 시각) */
function endOfDay(v) {
  const day = ymdOf(v);
  const d = day ? endOfKstDay(day) : null;
  return d && !isNaN(d.getTime()) ? d : null;
}
/** 결제 전 발행 권장 기한 = max(발송일+3일, 지급기한−7일). 지급기한이 없으면 발송일+3일. (법정 기한 아님) */
function prePaymentDueDate(sentAt, dueDate) {
  const sent = sentAt ? new Date(sentAt) : null;
  const a = sent && !isNaN(sent.getTime()) ? new Date(sent.getTime() + 3 * DAY_MS) : null;
  const due = endOfDay(dueDate);
  const b = due ? new Date(due.getTime() - 7 * DAY_MS) : null;
  if (a && b) return a > b ? a : b;
  return a || b || null;
}

/**
 * 선발행 «회차마다» 에서 지금 발행 필요로 올릴 회차 — 발송 때 모든 회차가 한꺼번에 sent 가 되므로 status 로 못 가른다(Fable).
 *   미결제·미발행·미취소 회차 중 지급기한 ≤ 오늘+14일. 지급기한 없는 회차는 가장 앞선 미결제 회차일 때만.
 */
const PRE_PAY_WINDOW_DAYS = 14;
function prePayInstallments(installments, now = new Date()) {
  const open = [...(installments || [])]
    .filter((i) => i.status !== 'paid' && i.status !== 'canceled' && !i.tax_invoice_no)
    .sort((a, b) => Number(a.installment_no) - Number(b.installment_no));
  const limit = new Date(now.getTime() + PRE_PAY_WINDOW_DAYS * DAY_MS);
  return open.filter((i, idx) => {
    const d = endOfDay(i.due_date);
    if (!d) return idx === 0;
    return d.getTime() - DAY_MS < limit.getTime(); // 그날 00:00 기준 ≤ 오늘+14일
  });
}

/** 발행했는데 아직 입금 전인 일수(발행일 기준). 입금됐거나 발행 안 됐으면 null. */
function unpaidDaysSinceIssue(issuedAt, paid, now = new Date()) {
  if (paid || !issuedAt) return null;
  const d = new Date(issuedAt);
  if (isNaN(d.getTime())) return null;
  return Math.max(0, Math.floor((now.getTime() - d.getTime()) / DAY_MS));
}
const UNPAID_AFTER_ISSUE_WARN_DAYS = 7;

/**
 * 세금계산서 미발행 «발행 단위» — 증빙 큐·프로젝트 단계·거래 요약이 같은 술어를 쓴다(Fable 검증 2026-12-01 차단 지적).
 *   분할 + 회차마다: 결제된 회차 중 발행번호 없는 것 / 분할 + 한 번에 · 단건: 완납인데 청구서 단위 미발행.
 * @returns {{ paid: number, pending: number, target: object|null }} target = 다음에 발행할 회차(없으면 null = 청구서 단위)
 */
function taxIssueUnitsOf(inv, client) {
  const c = client !== undefined ? client : (inv.Client || inv.client || null);
  const insts = inv.installments || [];
  // 나라로 막힌 거래는 이미 세금계산서를 발행한 것만 센다(증빙 목록과 같은 판정)
  if (receiptCountryBlockOf(inv, c) && issuedKindOf(inv) !== 'tax') return { paid: 0, pending: 0, pre: 0, target: null };
  // 종류는 증빙 목록과 같은 판정(receiptKindOf) — 현금영수증·개인·해외·외화는 선발행 0 (Fable 완료 검증 2)
  const timing = receiptTimingOf(inv, c);
  const before = !!timing && timing.mode === 'before_payment' && PRE_PAY_STATUSES.includes(inv.status);
  const perInst = inv.installment_mode === 'split' && insts.length > 0
    && receiptIssueModeOf(inv, insts, 'tax') !== 'once';
  if (perInst) {
    const paid = insts.filter((i) => i.status === 'paid');
    const pend = paid.filter((i) => !i.tax_invoice_no);
    // 결제 전 발행 — 지급기한 창 안의 미결제 회차(prePayInstallments)를 더한다. pending 은 «지금 발행할 단위» 전부.
    const pre = before ? prePayInstallments(insts) : [];
    return { paid: paid.length, pending: pend.length + pre.length, pre: pre.length, target: pend[0] || pre[0] || null };
  }
  // 발행 판정은 증빙 큐(buildReceiptRows 단건 분기)와 같은 술어 — 상태값 또는 발행번호
  const issued = inv.tax_invoice_status === 'issued' || !!inv.tax_invoice_external_id;
  if (inv.status !== 'paid') {
    const onceBlocked = inv.installment_mode === 'split' && insts.length > 0 && !onceConfirmedByIssuer(inv);
    if (before && !issued && !onceBlocked) return { paid: 0, pending: 1, pre: 1, target: null };
    return { paid: 0, pending: 0, pre: 0, target: null };
  }
  return { paid: 1, pending: issued ? 0 : 1, pre: 0, target: null };
}

/**
 * 순수 builder — 이미 fetch 된 invoices(Client + installments include) → 증빙 행 배열.
 * 발행대기(pending) + 발행완료(issued) 모두 포함. 호출측이 tab 으로 필터.
 */
function buildReceiptRows(invoices, corrections = {}) {
  const rows = [];
  for (const inv of invoices || []) {
    if (inv.status === 'draft') continue; // 초안은 증빙 의무 없음
    const isCanceled = inv.status === 'canceled'; // 취소건은 발행된 증빙만 정정 추적용으로 노출
    const client = inv.Client || inv.client || null;
    const kind = receiptKindOf(inv, client);
    if (!kind) continue;

    const { recipient_name, tax_id } = resolveRecipient(inv, client, kind);
    const base = {
      invoice_id: inv.id,
      business_id: inv.business_id,
      project_id: inv.project_id || null,
      invoice_number: inv.invoice_number,
      currency: inv.currency || 'KRW',
      kind, // 'tax' | 'cash'
      recipient_name,
      tax_id,
      receipt_requested_at: iso(inv.receipt_requested_at),
      sent_at: iso(inv.sent_at),
      // 발송 함수와 **같은 함수**로 계산한다. 화면이 보여주는 주소와 실제 발송 주소가 갈라지면 안 된다.
      //   null 이면 화면이 "등록된 수신 주소 없음" 으로 안내하고 발송 체크박스를 잠근다
      //   (여태는 조용히 안 나가서 사용자가 몰랐다).
      receipt_notify_email: resolveReceiptNotifyEmailSync(inv, client),
      _canceled: isCanceled,
    };
    // 세금계산서 발행 시점 — 결제 전 발행(선발행)이면 미결제도 «발행 필요» 로 오른다(receiptTimingOf 한 곳).
    const timing = kind === 'tax' ? receiptTimingOf(inv, client, kind) : null;
    const beforePay = !!timing && timing.mode === 'before_payment' && PRE_PAY_STATUSES.includes(inv.status);
    if (timing) {
      base.timing = timing.mode;
      base.timing_by = timing.by;
    }

    // 분할 + 세금계산서 «한 번에» 면 회차 분기를 건너뛰고 아래 단건 분기를 그대로 탄다(완납 뒤 총액 1장, 청구서 단위 칸).
    const issueOnce = receiptIssueModeOf(inv, inv.installments || [], kind) === 'once';
    const installments = issueOnce ? [] : (inv.installments || []);
    // 증빙에 적을 공급가·세액 — 단건은 청구서 칸 그대로. 분할은 회차 금액(세금 포함)을 같은 세율로 역산하고
    //   **마지막 회차가 청구서 공급가와의 차이를 흡수**한다(회차 공급가 합 = 청구서 공급가, Fable 고칠 점 9).
    const supplyOf = installmentSupplies(inv, installments);

    if (installments.length > 0) {
      // 분할 — 회차별 (paid 회차 발행 대상 + 발행된 증빙은 취소건에서도 정정 추적용 노출).
      //   결제 전 발행이면 지급기한 창 안의 미결제 회차도 발행 대상(prePayInstallments — taxIssueUnitsOf 와 같은 술어).
      const preIds = beforePay ? new Set(prePayInstallments(installments).map((i) => i.id)) : new Set();
      for (const ins of installments) {
        const insIssuedNo = kind === 'tax' ? ins.tax_invoice_no : ins.cash_receipt_no;
        const prePay = preIds.has(ins.id) && ins.status !== 'paid' && !insIssuedNo;
        if (ins.status !== 'paid' && !insIssuedNo && !prePay) continue;
        if (kind === 'tax') {
          const issued = !!ins.tax_invoice_no;
          const insPaid = ins.status === 'paid';
          const dueAt = prePay ? prePaymentDueDate(inv.sent_at, ins.due_date) : taxInvoiceDueDate(ins.paid_at);
          rows.push({
            ...base,
            installment_id: ins.id, installment_no: ins.installment_no, installment_label: ins.label || null,
            amount: Number(ins.amount || 0), supply: supplyOf.get(ins.id), vat: roundMoney(Number(ins.amount || 0) - supplyOf.get(ins.id), inv.currency), paid_at: iso(ins.paid_at),
            status: issued ? 'issued' : 'pending',
            issued_no: ins.tax_invoice_no || null, issued_at: iso(ins.tax_invoice_at),
            due_at: dueAt ? dueAt.toISOString() : null, due_kind: prePay ? 'pre_payment' : 'legal',
            urgency: issued ? 'done' : urgencyOf(dueAt),
            stage: prePay ? 'before_payment' : null,
            pay_due_date: ymdOf(ins.due_date),
            unpaid_days_after_issue: issued && !isCanceled ? unpaidDaysSinceIssue(ins.tax_invoice_at, insPaid) : null,
          });
        } else {
          const dueAt = cashReceiptDueDate(ins.paid_at);
          const issued = !!ins.cash_receipt_no;
          rows.push({
            ...base,
            installment_id: ins.id, installment_no: ins.installment_no, installment_label: ins.label || null,
            amount: Number(ins.amount || 0), supply: supplyOf.get(ins.id), vat: roundMoney(Number(ins.amount || 0) - supplyOf.get(ins.id), inv.currency), paid_at: iso(ins.paid_at),
            status: issued ? 'issued' : 'pending',
            issued_no: ins.cash_receipt_no || null, issued_at: iso(ins.cash_receipt_at),
            due_at: dueAt ? dueAt.toISOString() : null, due_kind: 'recommended',
            urgency: issued ? 'done' : urgencyOf(dueAt),
          });
        }
      }
    } else {
      // invoice-level — 단건(분할 아님). 완납(paid) 발행대상 + 발행된 증빙은 취소건에서도 정정 추적용 노출.
      const invIssuedNo = kind === 'tax' ? inv.tax_invoice_external_id : inv.cash_receipt_no;
      const taxIssuedInv = kind === 'tax' && (inv.tax_invoice_status === 'issued' || !!inv.tax_invoice_external_id);
      // 결제 전 발행(단건·분할 «한 번에» = 총액 1장 먼저) — 미결제여도 미발행이면 발행 대상
      const prePay = beforePay && kind === 'tax' && inv.status !== 'paid' && !taxIssuedInv
        && !(issueOnce && !onceConfirmedByIssuer(inv));
      if (inv.status !== 'paid' && !invIssuedNo && !prePay) continue;
      const amount = Number(inv.grand_total || inv.total_amount || 0);
      if (kind === 'tax') {
        const dueAt = prePay ? prePaymentDueDate(inv.sent_at, inv.due_date) : taxInvoiceDueDate(inv.paid_at);
        const issued = taxIssuedInv;
        rows.push({
          ...base,
          installment_id: null, installment_no: null, installment_label: null,
          amount, supply: Number(inv.subtotal ?? amount), vat: Number(inv.tax_amount ?? 0), paid_at: iso(inv.paid_at),
          status: issued ? 'issued' : 'pending',
          issued_no: inv.tax_invoice_external_id || null,
          issued_at: iso(inv.tax_invoice_issued_at),
          due_at: dueAt ? dueAt.toISOString() : null,
          due_kind: prePay ? 'pre_payment' : 'legal',
          urgency: issued ? 'done' : urgencyOf(dueAt),
          stage: prePay ? 'before_payment' : null,
          pay_due_date: ymdOf(inv.due_date),
          unpaid_days_after_issue: issued && !isCanceled ? unpaidDaysSinceIssue(inv.tax_invoice_issued_at, inv.status === 'paid') : null,
          ...(issueOnce ? { issue_mode: 'once' } : {}),
        });
      } else {
        const dueAt = cashReceiptDueDate(inv.paid_at);
        const issued = inv.cash_receipt_status === 'issued' || !!inv.cash_receipt_no;
        rows.push({
          ...base,
          installment_id: null, installment_no: null, installment_label: null,
          amount, supply: Number(inv.subtotal ?? amount), vat: Number(inv.tax_amount ?? 0), paid_at: iso(inv.paid_at),
          status: issued ? 'issued' : 'pending',
          issued_no: inv.cash_receipt_no || null,
          issued_at: iso(inv.cash_receipt_issued_at),
          due_at: dueAt ? dueAt.toISOString() : null,
          due_kind: 'recommended',
          urgency: issued ? 'done' : urgencyOf(dueAt),
        });
      }
    }
  }

  // 정정 오버레이 — receipt_corrections 가 있으면 유효상태(corrected/canceled/amended) 파생.
  //   취소된 청구서의 발행 증빙인데 아직 정정 안 됐으면 correction_pending(수정 필요).
  for (const row of rows) {
    const key = `${row.invoice_id}:${row.installment_id || 'inv'}:${row.kind}`;
    const corr = corrections[key] || null;
    if (corr) {
      row.correction = {
        reason: corr.reason,
        corrected_no: corr.corrected_no,
        written_at: iso(corr.written_at),
        amount_delta: corr.amount_delta != null ? Number(corr.amount_delta) : null,
      };
      row.effective = (corr.reason === 'cancel' || corr.reason === 'duplicate') ? 'canceled'
        : (corr.reason === 'amount_change' || corr.reason === 'return') ? 'amended' : 'corrected';
      row.urgency = 'done';
    } else if (row._canceled && row.status === 'issued') {
      row.effective = 'correction_pending';
      row.urgency = 'correction_pending';
    } else {
      row.effective = row.status; // 'pending' | 'issued'
    }
    delete row._canceled;
  }

  // 정렬: 수정필요 → 발행대기(긴급순) → 발행완료/정정완료(최근순)
  const prio = (r) => {
    if (r.urgency === 'correction_pending') return 0;
    if (r.status === 'pending') return 1 + (({ overdue: 0, soon: 1, normal: 2 })[r.urgency] ?? 2) / 10;
    return 5;
  };
  rows.sort((a, b) => {
    const pa = prio(a), pb = prio(b);
    if (pa !== pb) return pa - pb;
    if (pa >= 5) return (b.issued_at || '').localeCompare(a.issued_at || '');
    return (a.due_at || '').localeCompare(b.due_at || '');
  });
  return rows;
}

/**
 * 워크스페이스의 증빙 행 조회 (fetch + build).
 * @param {object} models - { Invoice, Client, InvoiceInstallment }
 * @param {object} where  - Invoice where 절 (접근제어 포함). 최소 { business_id }
 */
async function fetchReceiptRows(models, where) {
  const { Invoice, Client, InvoiceInstallment } = models;
  const ReceiptCorrection = models.ReceiptCorrection || require('../models').ReceiptCorrection;
  // 취소건도 포함 — 발행된 증빙의 정정 추적(correction_pending/corrected)을 큐에 노출. 초안만 제외.
  const invoices = await Invoice.findAll({
    where: { ...where, status: { [Op.ne]: 'draft' } },
    include: [
      {
        model: Client,
        // #217 — 증빙 탭에서 마킹 **전에** "이 메일이 누구에게 가는지" 를 보여주려면 수신자 후보가 필요하다.
        //   이미 join 하고 있는 Client 라 컬럼만 늘리면 되고 추가 쿼리는 없다.
        attributes: ['id', 'display_name', 'company_name', 'biz_name', 'biz_tax_id', 'is_business', 'country',
          'tax_invoice_email', 'billing_contact_email', 'invite_email', 'tax_invoice_before_payment'],
        required: false,
      },
      { model: InvoiceInstallment, as: 'installments', separate: true, order: [['installment_no', 'ASC']] },
    ],
    order: [['created_at', 'DESC']],
    limit: 1000,
  });
  await attachSellerCountry(invoices);
  // 정정 이력 로드 → 키별 최신 1건 맵 (${invoice_id}:${installment_id|'inv'}:${kind})
  const corrections = {};
  if (invoices.length) {
    const invIds = invoices.map((i) => i.id);
    const corrRows = await ReceiptCorrection.findAll({
      where: { invoice_id: { [Op.in]: invIds } },
      order: [['created_at', 'DESC']],
    });
    for (const c of corrRows) {
      const key = `${c.invoice_id}:${c.installment_id || 'inv'}:${c.kind}`;
      if (!corrections[key]) corrections[key] = c; // 최신(DESC 첫 건)
    }
  }
  return buildReceiptRows(invoices, corrections);
}

module.exports = {
  buildReceiptRows,
  fetchReceiptRows,
  taxInvoiceDueDate,
  cashReceiptDueDate,
  urgencyOf,
  receiptKindOf,
  defaultReceiptTypeFor,
  installmentSupplies,
  receiptIssueModeOf,
  receiptIssueLockOf,
  RECEIPT_ISSUE_MODES,
  taxIssueUnitsOf,
  receiptTimingOf,
  RECEIPT_TIMINGS,
  PRE_PAY_STATUSES,
  prePaymentDueDate,
  prePayInstallments,
  unpaidDaysSinceIssue,
  UNPAID_AFTER_ISSUE_WARN_DAYS,
  onceConfirmedByIssuer,
};

// ─────────────────────────────────────────────
// 운영 #274 — 입금자명에 넣을 **입금 코드** 단일 원천
//
// 왜 서버에서 만드나: 이 문자열을 드로어·공개 결제 페이지·발송 메일 **세 곳이 각자 조립**하고 있었고
//   이미 서로 달랐다(공개 페이지만 수신처 라벨이 하나 더 붙었다). 같은 값의 공식이 여러 벌이면
//   반드시 갈라진다 — 서버가 한 번 계산해 내려주고 세 표면이 그대로 쓴다.
//
// 형식 `7351퍼플히어` (번호 숫자 꼬리 — 2026-10-23 부터 무작위 4자리, 옛 번호는 순번 — + 이름(아래 «이름 꼬리»), 분할이면 `0042-2퍼플히어`):
//   국내 은행 "받는 분 통장 표시" 는 통상 한글 5~8자에서 **뒷부분이 잘린다**.
//   현행 `INV-2026-0042 상호명` 은 번호만 13자라 **이름이 나오기도 전에 잘렸다**.
//   절단이 꼬리에서 일어나므로 식별번호를 **선두**에 둔다 — 한글 7자로 잘려도 `0042홍길` 까지 남아
//   어느 청구서인지 특정된다. 꼬리는 **워크스페이스별** 연도 내 유일(services/invoiceNumber, INV-YYYY-꼬리 —
//   입금 코드는 그 워크스페이스 계좌로 들어오므로 축이 맞다, FIX_0AB B-②).
//   정확 매칭의 정본은 어차피 '송금 완료 알림' 이며 문구가 그 채널을 함께 안내한다.
// ─────────────────────────────────────────────
//
// 이름 꼬리 (2026-10-23 Irene «회사이름이 있으면 회사이름 … 사장이 자기 이름 꼭 넣어서 경리직원에게
//   돈을 보내라고 시키게 만드는 일» 이 없게):
//   ① 발행자가 그 청구서에서 직접 고친 이름(invoice.meta.payer_label) ② 회사 이름(주식회사·(주) 등 법인 표기 뺌)
//   ③ 사람 이름. 송금은 경리 직원이 하는 일이 많다 — 담당자 개인 이름을 먼저 쓰지 않는다.
// ─────────────────────────────────────────────
// 앞·뒤에 붙는 법인 형태 표기. 은행 표시 글자 수를 먹고 식별에 보탬이 없다.
const CORP_MARKS = [
  '주식회사', '유한회사', '유한책임회사', '합자회사', '합명회사', '사단법인', '재단법인', '농업회사법인', '협동조합',
  '\\(\\s*주\\s*\\)', '\\(\\s*유\\s*\\)', '\\(\\s*사\\s*\\)', '\\(\\s*재\\s*\\)', '\\(\\s*합\\s*\\)', '㈜', '㈔', '㈕',
];
const CORP_HEAD = new RegExp(`^(?:\\s*(?:${CORP_MARKS.join('|')})\\s*)+`);
const CORP_TAIL = new RegExp(`(?:\\s*(?:${CORP_MARKS.join('|')})\\s*)+$`);
const CORP_TAIL_EN = /[\s,]+(?:co\.?,?\s*ltd\.?|inc\.?|corp\.?|corporation|ltd\.?|llc\.?|limited)$/i;

function stripCorpMarks(name) {
  let s = String(name || '').trim().replace(/\s+/g, ' ');
  for (let i = 0; i < 2; i++) {   // «(주) 퍼플 주식회사» 같은 겹침까지
    s = s.replace(CORP_HEAD, '').replace(CORP_TAIL, '').replace(CORP_TAIL_EN, '').trim();
  }
  return s;
}

const PAYER_LABEL_MAX = 20;
function normalizePayerLabel(v) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, PAYER_LABEL_MAX);
}

function payerNameOf(invoice, client) {
  const custom = normalizePayerLabel(invoice?.meta?.payer_label);
  if (custom) return custom;
  const company = stripCorpMarks(client?.biz_name || client?.company_name || (client ? '' : invoice?.recipient_business_name));
  if (company) return company;
  return String(client?.display_name || '').trim();
}

function payerCodeOf(invoice, client, installmentNo = null) {
  if (!invoice) return '';
  const num = String(invoice.invoice_number || '');
  // INV-2026-0042 → 0042. 형식이 달라져도 숫자 꼬리 4자리로 떨어진다.
  const m = /-(\d+)$/.exec(num);
  const seq = m ? m[1] : num.replace(/\D/g, '').slice(-4);
  const head = installmentNo ? `${seq}-${installmentNo}` : seq;
  return `${head}${payerNameOf(invoice, client)}`;
}

module.exports.payerCodeOf = payerCodeOf;
module.exports.stripCorpMarks = stripCorpMarks;
module.exports.normalizePayerLabel = normalizePayerLabel;
module.exports.PAYER_LABEL_MAX = PAYER_LABEL_MAX;

/**
 * 증빙 정보(공급받는자) 단일 resolve — **표시·발행에 쓰는 값은 여기 하나에서 나온다.**
 *
 * ★ 2026-09-01 (Irene: "이미 몇 개월 결제 중인 구독 고객인데 세금계산서 정보가 왜 안 나와?")
 *   `invoice.receipt_profile` 은 **고객이 공개 결제 페이지에서 직접 입력·확인한** 값이라,
 *   계좌이체로만 결제하는 정기 구독 고객은 그 페이지를 한 번도 거치지 않아 영영 NULL 이다.
 *   운영 실측: 고객 #6(기율 법률사무소, 사업자번호 저장돼 있음)의 청구서 4건(6~9월) **전부 NULL**.
 *   서버는 이미 증빙 큐·PDF·메일·공개페이지 4곳에서 Client 로 폴백하고 있었는데
 *   **청구서 상세 화면만** 그 폴백이 없어 정보 상자 자체가 안 그려졌다 —
 *   "저장했으면 사업자 정보가 나와야지" 가 맞다. 공식이 갈라지지 않게 여기로 모은다.
 *
 * ★ 2026-10-08 (FIX_0AB B-⑤) — 순서 customer → **history** → client → recipient.
 *   공개 receipt-request 는 더 이상 고객 마스터(clients)를 고치지 않는다(링크 소지자 누구나 쓸 수 있었다).
 *   재입력 방지는 **같은 고객(같은 워크스페이스)의 직전 제출본**으로 채운다 — loadPriorReceiptProfiles.
 *
 * @returns {{ profile: object|null, source: 'customer'|'history'|'client'|'recipient'|null }}
 *   source — 어디서 온 값인지. 화면이 "고객 확인 정보"(customer) 와
 *   "고객 등록 정보"(client) 를 구분해 말할 수 있어야 사용자가 신뢰 여부를 판단한다.
 */
function resolveReceiptProfile(inv, client, priorProfile = null) {
  if (!inv) return { profile: null, source: null };
  if (inv.receipt_profile) return { profile: inv.receipt_profile, source: 'customer' };
  if (inv.client_id && priorProfile) return { profile: priorProfile, source: 'history' };
  if (client) {
    return {
      source: 'client',
      profile: {
        biz_type: client.is_business ? 'business' : 'individual',
        biz_name: client.biz_name || client.company_name || null,
        biz_tax_id: client.biz_tax_id || inv.recipient_business_number || null,
        biz_ceo: client.biz_ceo || null,
        biz_category: client.biz_type || null,
        biz_item: client.biz_item || null,
        biz_address: client.biz_address || null,
        tax_email: client.tax_invoice_email || client.billing_contact_email || null,
        requested_by_name: client.billing_contact_name || null,
        contact_phone: client.billing_contact_phone || null,
        // 개인(현금영수증) 식별번호 — 지난 신청 시 저장한 연락처를 다음에도 자동 채움
        cr_identifier: !client.is_business ? (client.billing_contact_phone || null) : null,
      },
    };
  }
  // 등록 고객이 아닌 외부 수신자 — 청구서에 직접 적어 넣은 상호·사업자번호
  if (inv.recipient_business_name || inv.recipient_business_number) {
    return {
      source: 'recipient',
      profile: {
        biz_type: 'business',
        biz_name: inv.recipient_business_name || null,
        biz_tax_id: inv.recipient_business_number || null,
      },
    };
  }
  return { profile: null, source: null };
}

module.exports.resolveReceiptProfile = resolveReceiptProfile;

/**
 * 같은 고객의 직전 증빙 제출본 — 공개·상세·목록 세 표면이 **같은 함수에 같은 입력**을 넘긴다(B-⑤).
 *   키는 `${business_id}:${client_id}` — 다른 워크스페이스 청구서의 제출본은 섞이지 않는다.
 *   자기 자신의 제출본은 history 로 치지 않는다(그건 이미 customer 다).
 * @param {Array} invoices — business_id·client_id·id 가 있는 청구서들
 * @returns {Promise<(inv) => object|null>} 청구서 → 직전 제출본
 */
async function loadPriorReceiptProfiles(invoices) {
  const list = (invoices || []).filter((i) => i && i.client_id && i.business_id);
  const empty = () => null;
  if (!list.length) return empty;
  const { Op } = require('sequelize');
  const { Invoice } = require('../models');
  const bizIds = [...new Set(list.map((i) => Number(i.business_id)))];
  const clientIds = [...new Set(list.map((i) => Number(i.client_id)))];
  const rows = await Invoice.findAll({
    where: {
      business_id: { [Op.in]: bizIds },
      client_id: { [Op.in]: clientIds },
      receipt_profile: { [Op.ne]: null },
    },
    attributes: ['id', 'business_id', 'client_id', 'receipt_profile', 'receipt_requested_at'],
    order: [['receipt_requested_at', 'DESC'], ['id', 'DESC']],
    limit: 1000,
  });
  const byKey = new Map();
  for (const r of rows) {
    const k = `${r.business_id}:${r.client_id}`;
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(r);
  }
  return (inv) => {
    if (!inv || !inv.client_id) return null;
    const arr = byKey.get(`${inv.business_id}:${inv.client_id}`) || [];
    const hit = arr.find((r) => r.id !== inv.id);
    return hit ? hit.receipt_profile : null;
  };
}

module.exports.loadPriorReceiptProfiles = loadPriorReceiptProfiles;
