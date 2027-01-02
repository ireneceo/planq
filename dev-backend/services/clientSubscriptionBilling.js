// cronalive-exempt: 청구 직전 business.deleted_at 이면 건너뛴다
// 고객 정기 구독청구 엔진 (사이클 N+83) — ClientSubscription 이 next_billing_at 도달 시 Invoice 자동 생성.
//   recurring_invoice(billOneProject) 패턴 재사용: Invoice+Item, share_token 공개결제, VAT, 이메일/PDF, auto/draft.
//   멱등: 발행 후 next_billing_at 을 interval 만큼 전진 → 같은 날 재실행/과거 누적분도 1회만 발행하고 미래로 resync.
const crypto = require('crypto');
const { Op } = require('sequelize');
const { ClientSubscription, Client, Business, Invoice, InvoiceItem, BusinessMember } = require('../models');
const { recurringMetaForSub } = require('./invoiceRecurring');
const { defaultReceiptTypeFor } = require('./receiptsDue');
const { sequelize } = require('../config/database');

// invoice_number 는 services/invoiceNumber.js 한 곳에서 뽑는다(워크스페이스×연도 카운터 — FIX_0AB B-②).
const { withInvoiceNumber } = require('./invoiceNumber');
const { issuedAtFor } = require('./invoiceIssuedAt');
const { singleLineInvoice, percentToFraction } = require('./taxCalc');
const { appUrl } = require('../utils/appUrl');

// DATEONLY 값(Date | string) → 'YYYY-MM-DD' 문자열 정규화
function toDateStr(v) {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

// 날짜(YYYY-MM-DD) 를 interval 만큼 전진. 월/분기/연은 일자 유지(월말 clamp).
function advanceDate(dateInput, interval) {
  const dateStr = toDateStr(dateInput);
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (interval === 'weekly') {
    d.setUTCDate(d.getUTCDate() + 7);
  } else if (interval === 'biweekly') {
    d.setUTCDate(d.getUTCDate() + 14);
  } else {
    const months = interval === 'monthly' ? 1 : interval === 'quarterly' ? 3 : interval === 'semiannual' ? 6 : 12;
    const anchorDay = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + months);
    const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(anchorDay, lastDay));
  }
  return d.toISOString().slice(0, 10);
}

function todayStr(today = new Date()) {
  return new Date(today).toISOString().slice(0, 10);
}

// 라벨 — 발행 시점 회차 표기 (예: "월 유지보수 (2026-06)")
function periodLabel(planName, dateInput, interval) {
  const dateStr = toDateStr(dateInput) || '';
  const tag = interval === 'weekly' ? dateStr : dateStr.slice(0, 7);
  return `${planName} (${tag})`;
}

// Invoice.created_by(notNull) 용 creator 해석 — 구독 생성자 > 청구담당 > owner 멤버
async function resolveCreator(sub, business) {
  if (sub.created_by) return sub.created_by;
  if (business.default_billing_owner_id) return business.default_billing_owner_id;
  const owner = await BusinessMember.findOne({ where: { business_id: business.id, role: 'owner', removed_at: null }, attributes: ['user_id'] });
  return owner?.user_id || null;
}

// 단일 구독 1회 발행
// 멱등키의 기간 문자열 — 반드시 YYYY-MM-DD.
//   next_billing_at 은 DATEONLY 라 문자열일 때도, 코드가 advanceDate 로 밀어 Date 객체일 때도 있다.
//   String(Date) 는 "Tue Aug 11 2026 …" 라서 앞 10자를 자르면 "Tue Aug 11" 같은 쓰레기 키가 되고,
//   훗날 엉뚱하게 충돌해 정상 청구를 막을 수 있다. (DATEONLY 함정)
function toPeriodStr(v) {
  if (!v) return null;
  if (typeof v === 'string') return /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

// 청구서는 만들어졌는데 next_billing_at 을 밀기 전에 프로세스가 죽으면(배포 중 재시작 등),
// 이후 모든 cron 이 같은 회차를 due 로 보고 → 멱등키에 막혀 skip → 그 구독은 영원히 청구가 멈춘다.
// 중복 청구는 눈에 보이지만 이건 조용한 매출 손실이라 더 위험하다.
// → skip 경로에서도 "청구서는 이미 있는데 아직 안 밀린" 상태면 전진을 마저 수행한다 (자가 치유).
//   fresh 로 다시 읽어 이미 밀렸으면 아무 것도 하지 않는다 (동시 실행의 loser 가 이중 증가시키지 않게).
async function ensureAdvancedAfterBilling(subId, billedPeriod, today) {
  const { ClientSubscription } = require('../models');
  const fresh = await ClientSubscription.findByPk(subId);
  if (!fresh) return false;
  if (toPeriodStr(fresh.next_billing_at) !== billedPeriod) return false;   // 이미 전진 완료

  let next = advanceDate(fresh.next_billing_at, fresh.interval);
  const t = todayStr(today);
  let guard = 0;
  while (next <= t && guard < 120) { next = advanceDate(next, fresh.interval); guard += 1; }

  const occ = Number(fresh.occurrences_count || 0) + 1;
  let ended = false;
  if (fresh.end_mode === 'after_count' && fresh.max_occurrences && occ >= Number(fresh.max_occurrences)) ended = true;
  else if (fresh.end_mode === 'until_date' && fresh.end_date && next > toDateStr(fresh.end_date)) ended = true;

  await fresh.update({
    next_billing_at: next,
    last_invoiced_at: fresh.last_invoiced_at || new Date(),
    occurrences_count: occ,
    ...(ended ? { status: 'completed', canceled_at: new Date() } : {}),
  });
  console.warn('[clientSub] 전진 자가치유 — sub', subId, 'period', billedPeriod, '→', next);
  return true;
}

// deferred = 공휴일에 미뤘던 줄을 지금 내보내는 중(services/autoMailDefer) — today 는 «원래 청구일», now 가 실제 지금이다.
async function billOneSubscription(sub, today = new Date(), { deferred = false, now = new Date() } = {}) {
  const client = await Client.findByPk(sub.client_id);
  if (!client) return { subscription_id: sub.id, skipped: 'client_not_found' };
  const business = await Business.findByPk(sub.business_id);
  if (!business) return { subscription_id: sub.id, skipped: 'business_not_found' };
  // 계정 삭제로 soft-delete 된 워크스페이스는 청구 중단 — 삭제된 워크스페이스의 활성 구독이
  //   계속 청구서 생성+고객 이메일 발송하는 것 차단 (ACCOUNT_DELETION_DESIGN, access_scope 관문 밖 cron).
  if (business.deleted_at) return { subscription_id: sub.id, skipped: 'business_deleted' };
  const creatorId = await resolveCreator(sub, business);
  if (!creatorId) return { subscription_id: sub.id, skipped: 'no_creator' };

  // 회차 자동 종료 — until_date 이고 이번 발행 예정일이 이미 종료일을 넘었으면 발행 없이 정상 만료.
  if (sub.end_mode === 'until_date' && sub.end_date && toDateStr(sub.next_billing_at) > toDateStr(sub.end_date)) {
    await sub.update({ status: 'completed', canceled_at: new Date() });
    return { subscription_id: sub.id, skipped: 'past_end_date', completed: true };
  }

  const isAuto = sub.auto_mode === 'auto';
  if (!deferred && isAuto) {
    // 공휴일이면 다음 «공휴일 아닌 날» 오전 9시로. 이미 미룬 줄이 있으면 그 줄이 낸다(연휴 둘째 날 cron 이 또 만들지 않게)
    const defer = require('./autoMailDefer');
    const row = (await defer.pendingOf('client_subscription', sub.id))
      || (await defer.deferIfHoliday({ businessId: sub.business_id, kind: 'client_subscription', refId: sub.id, originalDate: todayStr(today), now }));
    if (row) return { subscription_id: sub.id, skipped: 'holiday_deferred', send_at: row.send_at };
  }
  const fee = Number(sub.amount || 0);
  if (fee <= 0) return { subscription_id: sub.id, skipped: 'no_amount' };
  const curForRound = sub.currency || business.default_currency || 'KRW';
  // 금액 칸 + 항목 한 줄 — 월정액 엔진과 같은 함수. 구독 세율은 퍼센트(10) → 분수로 바꿔 넘긴다(services/taxCalc)
  const line = singleLineInvoice({ fee, rate: percentToFraction(sub.vat_rate), mode: sub.tax_mode, currency: curForRound });
  let invoiceNumber = null;
  const shareToken = crypto.randomBytes(24).toString('hex');
  const title = periodLabel(sub.plan_name, sub.next_billing_at, sub.interval);

  const dueDate = new Date(today);
  dueDate.setDate(dueDate.getDate() + Number(sub.due_days || 14));

  let dueStr = dueDate.toISOString().slice(0, 10);
  let dueMoved = false;
  if (deferred) ({ due: dueStr, moved: dueMoved } = require('./autoMailDefer').dueAfterDefer(dueStr, require('./payHoliday').localDay(business, now)));

  const bankSnapshot = {
    bank_name: business.bank_name || null,
    account_number: business.bank_account_number || null,
    account_holder: business.bank_account_name || business.brand_name || business.name || null,
  };

  // 멱등키 — 이 구독의 이 회차는 청구서 한 장 (period = next_billing_at 기준일).
  //   여태 유일한 방어가 invoice_number UNIQUE 였는데, 아래 재시도 루프가 충돌 시 번호를 새로 뽑아
  //   다시 INSERT 해서 그 방어를 무력화했다 → 동시 실행 시 청구서 2장 발행(실증). DB UNIQUE 로 못 박는다.
  const period = toPeriodStr(sub.next_billing_at);
  if (!period) return { subscription_id: sub.id, skipped: 'invalid_next_billing_at' };
  const idemKey = `sub:${sub.id}:${period}`;
  const already = await Invoice.findOne({ where: { idempotency_key: idemKey }, attributes: ['id'] });
  if (already) {
    // 크래시로 전진이 누락된 상태면 여기서 마저 민다 (안 그러면 이 구독은 영원히 청구 정지)
    const healed = await ensureAdvancedAfterBilling(sub.id, period, today);
    return { subscription_id: sub.id, skipped: 'already_billed', invoice_id: already.id, healed };
  }

  // 받는 사람 언어 — 청구서 메모(PDF 에 찍힘)·메일이 같은 언어(services/invoiceLang · 2026-12-08)
  const invLang = await require('./invoiceLang').invoiceLangOf({ business_id: sub.business_id, client_id: client.id, currency: sub.currency || business.default_currency || 'KRW' });

  const invoicePayload = (number) => ({
    business_id: sub.business_id,
    project_id: null,
    client_id: client.id,
    invoice_number: number,
    idempotency_key: idemKey,
    title,
    due_date: dueStr,
    notes: invLang === 'en' ? 'Recurring subscription invoice' : '정기 구독 자동 청구',
    created_by: creatorId,
    owner_user_id: creatorId,
    installment_mode: 'single',
    bank_snapshot: bankSnapshot,
    meta: { ...recurringMetaForSub(sub), ...(deferred ? { holiday_deferred_from: todayStr(today), holiday_due_moved: dueMoved } : {}) },   // #92 — 정기 발송 기준 표시용 스냅샷
    ...line.invoice,   // vat_rate(분수)·tax_mode·subtotal·tax_amount·grand_total·total_amount
    currency: sub.currency || business.default_currency || 'KRW',
    share_token: shareToken,
    // 증빙 의향 — 정기 청구 엔진과 동일. receiptsDue 단일 원천 술어.
    //   여태 이 두 필드가 없어 모델 기본값 'none' 으로 떨어졌다(정기청구와 같은 결손).
    //   'pending' = 발행 의향. 큐 편입은 paid 게이트라 조기 독촉 없음. receipt_profile 은 미기록.
    receipt_type: defaultReceiptTypeFor(client, sub.currency || business.default_currency || 'KRW', business.tax_country),
    tax_invoice_status:
      defaultReceiptTypeFor(client, sub.currency || business.default_currency || 'KRW', business.tax_country) === 'tax_invoice'
        ? 'pending' : 'none',
    status: isAuto ? 'sent' : 'draft',
    sent_at: isAuto ? new Date() : null,
    issued_at: isAuto ? issuedAtFor(new Date(), business.timezone) : null,   // 발행일 = 워크스페이스 날짜
  });
  // unique 충돌 분기 (재시도 대상은 '번호' 뿐 — 멱등키 충돌은 재시도하면 안 된다):
  //   - idempotency_key 충돌 → 다른 실행이 이 회차를 이미 발행 → 조용히 종료
  //   - invoice_number 충돌 → withInvoiceNumber 가 새 번호로 3회까지 재시도(카운터 트랜잭션 안 채번)
  let invoice = null;
  try {
    invoice = await withInvoiceNumber(sub.business_id, null, (number, tx) => Invoice.create(invoicePayload(number), { transaction: tx }));
  } catch (e) {
    if (e?.name !== 'SequelizeUniqueConstraintError') throw e;
    const dup = await Invoice.findOne({ where: { idempotency_key: idemKey }, attributes: ['id'] });
    if (dup) {
      const healed = await ensureAdvancedAfterBilling(sub.id, period, today);
      return { subscription_id: sub.id, skipped: 'already_billed', invoice_id: dup.id, healed };
    }
    throw e;
  }
  invoiceNumber = invoice.invoice_number;
  await InvoiceItem.create({
    invoice_id: invoice.id,
    description: title,
    ...line.item,
    sort_order: 0,
  });

  // 발행 후 next_billing_at 전진 (과거 누적분은 미래로 resync — 1회만 발행)
  let next = advanceDate(sub.next_billing_at, sub.interval);
  const t = todayStr(today);
  let guard = 0;
  while (next <= t && guard < 120) { next = advanceDate(next, sub.interval); guard++; }

  // 회차 자동 종료 (운영) — 이번 발행으로 누적 회차 +1 후 종료 조건 평가.
  const occ = Number(sub.occurrences_count || 0) + 1;
  let ended = false;
  if (sub.end_mode === 'after_count' && sub.max_occurrences && occ >= Number(sub.max_occurrences)) {
    ended = true;  // 목표 회차 도달
  } else if (sub.end_mode === 'until_date' && sub.end_date && next > toDateStr(sub.end_date)) {
    ended = true;  // 다음 발행일이 종료일을 넘김 → 더 이상 발행 안 함
  }
  await sub.update({
    next_billing_at: next,
    last_invoiced_at: new Date(),
    occurrences_count: occ,
    ...(ended ? { status: 'completed', canceled_at: new Date() } : {}),
  });

  // 이메일(auto) / 멤버 검토 알림(draft) — cron 차단 방지 위해 setImmediate
  if (isAuto) {
    setImmediate(async () => {
      try {
        const { sendInvoiceEmail } = require('./emailService');
        // 받는 주소·참조 — 수동 발송과 같은 한 함수(invoiceRecipient.mailTargetsOf · 2026-12-03 Fable ⑥)
        const { to: recipient, cc } = await require('./invoiceRecipient').mailTargetsOf(invoice);
        if (!recipient) { console.warn('[clientSub email] sub', sub.id, 'no recipient'); return; }
        const shareUrl = `${appUrl()}/public/invoices/${shareToken}`;
        // PDF 첨부 — 실패해도 메일은 발송(수동 발송 라우트와 동일 정책). 조용히 넘어가지 않는다.
        let attachments = null;
        try {
          const { buildInvoicePdf } = require('./invoicePdf');
          const { pdf } = await buildInvoicePdf(invoice.id);
          attachments = [{ filename: `${invoiceNumber}.pdf`, content: pdf, contentType: 'application/pdf' }];
        } catch (e) {
          console.warn('[clientSub pdf] sub', sub.id, 'inv', invoice.id, invoiceNumber, e.message);
          try {
            const { notifyPlatformAdmins } = require('./platformNotify');
            await notifyPlatformAdmins({
              eventKind: 'feedback',
              title: '정기 구독 청구 메일 PDF 첨부 실패',
              body: `청구서 ${invoiceNumber}(id ${invoice.id}, 구독 ${sub.id}) PDF 생성 실패 — 첨부 없이 발송됨: ${String(e.message || '').slice(0, 200)}`,
            }).catch(() => {});
          } catch { /* 알림 실패가 발송을 막지 않는다 */ }
        }
        await sendInvoiceEmail({
          to: recipient, cc, businessId: invoice.business_id, invoiceId: invoice.id,
          invoiceNumber, title, total: line.invoice.grand_total, currency: invoice.currency,
          dueDate: invoice.due_date, senderName: business.brand_name || business.name || '',
          ...require('./workspaceSender').workspaceSender(business),
          // 첨부 유무 분기 — 첨부 없이 "첨부된 청구서" 라고 안내하면 거짓.
          lang: invLang,
          message: invLang === 'en'
            ? (attachments
              ? 'This is your subscription invoice. Payment details are in the attached invoice.'
              : 'This is your subscription invoice. Use the button below to view it and see how to pay.')
            : (attachments
              ? '정기 구독 자동 청구 메일입니다. 결제 안내는 첨부된 청구서를 참고해주세요.'
              : '정기 구독 자동 청구 메일입니다. 아래 버튼으로 청구서를 확인하고 결제 안내를 참고해주세요.'),
          shareUrl, attachments,
        });
      } catch (e) { console.warn('[clientSub email async] sub', sub.id, e.message); }
    });
  } else {
    setImmediate(async () => {
      try {
        // 받는 사람 = 청구를 처리할 수 있는 사람(owner/admin·청구 담당) — 일반 멤버 전원이 아니다(2026-10-23 D1)
        const { userIds: billIds } = await require('./billingRecipients').resolveBillingRecipients(invoice);
        const members = billIds.map((user_id) => ({ user_id }));
        const { notifyMany } = require('../routes/notifications');
        await notifyMany({
          userIds: members.map((m) => m.user_id), businessId: sub.business_id, eventKind: 'invoice',
          // 받는 멤버 언어로(notify 가 함수를 그 사람 users.language 로 푼다)
          title: (l) => (l === 'en' ? 'Subscription invoice ready for review' : '정기 구독 청구서 검토 요청'),
          body: (l) => (l === 'en'
            ? `A draft invoice "${title}" was created. Review it and send.`
            : `${title} 초안이 생성되었습니다. 검토 후 발송해주세요.`),
          link: `${appUrl()}/bills?tab=invoices&invoice=${invoice.id}`,
          ctaLabel: (l) => (l === 'en' ? 'Review' : '검토하기'), workspaceName: business.brand_name || business.name || null,
        });
      } catch (e) { console.warn('[clientSub notify async] sub', sub.id, e.message); }
    });
  }

  return { subscription_id: sub.id, invoice_id: invoice.id, mode: sub.auto_mode, next_billing_at: next };
}

// Cron 진입점 — next_billing_at 도달한 active 구독 모두 처리
async function runClientSubscriptionBilling(today = new Date()) {
  const due = await ClientSubscription.findAll({
    where: { status: 'active', next_billing_at: { [Op.lte]: todayStr(today) } },
  });
  const results = [];
  for (const sub of due) {
    try { results.push(await billOneSubscription(sub, today)); }
    catch (e) { console.warn('[clientSubscriptionBilling] sub', sub.id, e.message); results.push({ subscription_id: sub.id, error: e.message }); }
  }
  // skip 결과도 invoice_id 를 담으므로 그것만 세면 "이미 발행됨" 을 신규 발행으로 오집계한다.
  // 로그가 거짓말하면 다음 사고를 못 본다 → 신규 발행만 billed 로 센다.
  const billed = results.filter((r) => r.invoice_id && !r.skipped).length;
  const skipped = results.filter((r) => r.skipped).length;
  if (due.length) console.log(`[clientSubscriptionBilling] ${due.length} due, ${billed} invoiced, ${skipped} skipped`);
  return { due: due.length, billed, skipped, results };
}

/** 정기 구독 청구 메일의 받는 주소 — 발송과 확인창이 같이 쓴다(확인한 주소 = 실제 보낸 주소) */
function billRecipientOf(client) {
  if (!client) return null;
  return client.tax_invoice_email || client.billing_contact_email || client.invite_email || null;
}

module.exports = { runClientSubscriptionBilling, billOneSubscription, advanceDate, billRecipientOf };
