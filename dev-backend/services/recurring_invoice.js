// 정기청구 자동 발행 서비스 — daily cron 으로 호출.
//
// 흐름:
//   1) Project 가 active && billing_type='subscription' && auto_invoice_enabled=true && monthly_fee > 0
//   2) 오늘이 invoice_billing_day (또는 마지막 1~3일 동안 누락된 경우 catch-up)
//   3) 같은 달에 이미 자동 발행된 적 없으면 (last_auto_invoice_at YYYY-MM 다름)
//   4) mode='auto'         → invoice + 이메일 자동 발송
//      mode='draft_review' → draft invoice + 워크스페이스 owner/member notify
//   5) last_auto_invoice_at = NOW
//
// 멱등: 같은 날 여러 번 호출돼도 안전 (last_auto_invoice_at 검사로 중복 방지)
// 안전: 한 프로젝트 실패해도 나머지는 계속 진행 (try/catch per project)

const { Op } = require('sequelize');
const crypto = require('crypto');
const { Project, Business, Client, Invoice, InvoiceItem, User, BusinessMember } = require('../models');
const { sequelize } = require('../config/database');
const { recurringMetaForProject } = require('./invoiceRecurring');
const { defaultReceiptTypeFor } = require('./receiptsDue');
const { withInvoiceNumber } = require('./invoiceNumber');
const { issuedAtFor } = require('./invoiceIssuedAt');
const { singleLineInvoice, workspaceTaxDefaults } = require('./taxCalc');
const { appUrl } = require('../utils/appUrl');

// invoice_number 는 services/invoiceNumber.js 한 곳에서 뽑는다(워크스페이스×연도 카운터 — FIX_0AB B-②).

// 오늘이 billing_day 인지 (월 말일 보정 — 31 설정인데 그달은 30일 → 30일에 발행)
function isBillingDayToday(billingDay, today = new Date()) {
  const todayDate = today.getDate();
  if (billingDay >= 1 && billingDay <= 28) return todayDate === billingDay;
  // 29-31 의 경우: 그 달 마지막 날에 발행
  const lastDayOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  return todayDate === Math.min(billingDay, lastDayOfMonth);
}

// 같은 달에 이미 자동 발행된 적 있는가?
function alreadyBilledThisMonth(lastAt, today = new Date()) {
  if (!lastAt) return false;
  const last = new Date(lastAt);
  return last.getFullYear() === today.getFullYear() && last.getMonth() === today.getMonth();
}

// 단일 프로젝트 처리 — 결과 반환
// deferred = 공휴일에 미뤘던 줄을 지금 내보내는 중(services/autoMailDefer) — today 는 «원래 청구일», now 가 실제 지금이다.
async function billOneProject(project, today = new Date(), { deferred = false, now = new Date() } = {}) {
  if (project.last_auto_invoice_at && alreadyBilledThisMonth(project.last_auto_invoice_at, today)) {
    return { project_id: project.id, skipped: 'already_billed_this_month' };
  }
  const fee = Number(project.monthly_fee || 0);
  if (fee <= 0) return { project_id: project.id, skipped: 'no_monthly_fee' };

  // 청구 대상 client — 프로젝트 소속 첫 번째 client
  const { ProjectClient } = require('../models');
  const projClient = await ProjectClient.findOne({
    where: { project_id: project.id },
    attributes: ['client_id'],
  });
  if (!projClient?.client_id) {
    return { project_id: project.id, skipped: 'no_client' };
  }

  const client = await Client.findByPk(projClient.client_id);
  if (!client) return { project_id: project.id, skipped: 'client_not_found' };

  const business = await Business.findByPk(project.business_id);
  if (!business) return { project_id: project.id, skipped: 'business_not_found' };

  // 자동 발행만 공휴일에 쉰다(초안은 고객에게 안 나간다) — 다음 «공휴일 아닌 날» 오전 9시에 같은 달 청구서로 나간다
  if (!deferred && project.auto_invoice_mode === 'auto') {
    const row = await require('./autoMailDefer').deferIfHoliday({ businessId: project.business_id, kind: 'project_invoice', refId: project.id, originalDate: today.toISOString().slice(0, 10), now });
    if (row) return { project_id: project.id, skipped: 'holiday_deferred', send_at: row.send_at };
  }

  // Invoice.created_by(notNull) — 청구담당 > owner 멤버 (cron 은 user context 없음)
  let creatorId = business.default_billing_owner_id || null;
  if (!creatorId) {
    const owner = await BusinessMember.findOne({ where: { business_id: business.id, role: 'owner', removed_at: null }, attributes: ['user_id'] });
    creatorId = owner?.user_id || null;
  }
  if (!creatorId) return { project_id: project.id, skipped: 'no_creator' };

  const ym = today.toISOString().slice(0, 7); // YYYY-MM
  const dueDate = new Date(today);
  dueDate.setDate(today.getDate() + (business.default_due_days || 14));

  const isAuto = project.auto_invoice_mode === 'auto';
  let dueStr = dueDate.toISOString().slice(0, 10);
  let dueMoved = false;
  if (deferred) ({ due: dueStr, moved: dueMoved } = require('./autoMailDefer').dueAfterDefer(dueStr, require('./payHoliday').localDay(business, now)));

  let invoiceNumber = null;
  const currencyForRound = business.default_currency || 'KRW';
  // 세율·기준은 프로젝트 스냅샷(구독과 같다 — 워크스페이스 설정을 바꿔도 이미 정한 월정액은 그대로). 옛 행(NULL)만 워크스페이스 기본.
  //   `||` 는 숫자 0 을 10% 로 바꾼다 → `??`(Fable 고칠 점 1). 금액 칸 + 항목 한 줄은 고객 구독 엔진과 같은 함수.
  const vatRate = project.monthly_vat_rate != null ? Number(project.monthly_vat_rate) : workspaceTaxDefaults(business).rate;
  const line = singleLineInvoice({ fee, rate: vatRate, mode: project.monthly_tax_mode, currency: currencyForRound });
  const grandTotal = line.invoice.grand_total;

  const shareToken = crypto.randomBytes(24).toString('hex');

  // 증빙 의향 — receiptsDue 단일 원천 술어 (KRW + 한국 사업자 고객)
  const currency = business.default_currency || 'KRW';
  const receiptType = defaultReceiptTypeFor(client, currency, business.tax_country);

  const bankSnapshot = {
    bank_name: business.bank_name || null,
    account_number: business.bank_account_number || null,
    account_holder: business.bank_account_name || business.brand_name || business.name || null,
  };

  // 받는 사람 언어 — 청구서 제목·항목·메일이 같은 언어(services/invoiceLang · 2026-12-08). 저장되는 제목이라 만들 때 정한다.
  const invLang = await require('./invoiceLang').invoiceLangOf({ business_id: project.business_id, client_id: client.id, currency });
  const feeLabel = invLang === 'en' ? `${project.name} ${ym} monthly fee` : `${project.name} ${ym} 월 사용료`;

  // 멱등키 — 이 프로젝트의 이 달은 청구서 한 장. 동시 실행이 겹쳐도 DB UNIQUE 가 두 번째를 거부한다.
  const idemKey = `proj:${project.id}:${ym}`;
  const existing = await Invoice.findOne({ where: { idempotency_key: idemKey }, attributes: ['id', 'invoice_number'] });
  if (existing) {
    return { project_id: project.id, skipped: 'already_billed', invoice_id: existing.id };
  }

  const payload = (number) => ({
    business_id: project.business_id,
    project_id: project.id,
    client_id: client.id,
    invoice_number: number,
    idempotency_key: idemKey,
    title: feeLabel,
    due_date: dueStr,
    notes: invLang === 'en' ? 'Recurring invoice (monthly)' : '정기 자동 청구 (월정액)',
    created_by: creatorId,
    owner_user_id: creatorId,
    installment_mode: 'single',
    bank_snapshot: bankSnapshot,
    meta: { ...recurringMetaForProject(project), ...(deferred ? { holiday_deferred_from: today.toISOString().slice(0, 10), holiday_due_moved: dueMoved } : {}) },   // #92 — 정기 발송 기준 표시용 스냅샷
    ...line.invoice,   // vat_rate·tax_mode·subtotal·tax_amount·grand_total·total_amount
    currency: business.default_currency || 'KRW',
    share_token: shareToken,
    // 증빙 의향 — 등록 고객이 한국 사업자면 세금계산서 대상으로 생성한다.
    //   여태 이 두 필드가 payload 에 아예 없어 모델 기본값 'none' 으로 떨어졌고, 고객의 사업자
    //   정보가 DB 에 다 있는데도 화면에 "발행 대상 아님" 이 떴다 (운영 피드백 2026-08-03).
    //   술어는 receiptsDue 단일 원천 — 목록(증빙 큐)과 상세 표시가 갈라지지 않게.
    //   'pending' = 발행 의향 표시. 큐 편입은 여전히 paid 게이트라 조기 독촉·큐 오염 없음
    //   (수동 생성 경로 routes/invoices.js 와 같은 컨벤션).
    //   receipt_profile 은 **찍지 않는다** — 그 컬럼의 의미는 "고객이 직접 입력·확인한 정보"다.
    receipt_type: receiptType,
    tax_invoice_status: receiptType === 'tax_invoice' ? 'pending' : 'none',
    // mode=auto 면 즉시 sent, draft_review 면 draft
    status: isAuto ? 'sent' : 'draft',
    sent_at: isAuto ? new Date() : null,
    issued_at: isAuto ? issuedAtFor(new Date(), business.timezone) : null,   // 발행일 = 워크스페이스 날짜
  });

  // 위 findOne 은 경합을 못 막는다(둘 다 "없음"을 볼 수 있음). 실제 방어는 DB UNIQUE.
  //   - idempotency_key 충돌 → 다른 실행이 이미 발행함 → 조용히 종료 (에러 아님)
  //   - invoice_number 충돌 → withInvoiceNumber 가 새 번호로 3회까지 재시도(카운터 트랜잭션 안 채번)
  let invoice = null;
  try {
    invoice = await withInvoiceNumber(project.business_id, null, (number, t) => Invoice.create(payload(number), { transaction: t }));
  } catch (e) {
    if (e?.name !== 'SequelizeUniqueConstraintError') throw e;
    const dup = await Invoice.findOne({ where: { idempotency_key: idemKey }, attributes: ['id'] });
    if (dup) return { project_id: project.id, skipped: 'already_billed', invoice_id: dup.id };
    throw e;
  }
  invoiceNumber = invoice.invoice_number;

  await InvoiceItem.create({
    invoice_id: invoice.id,
    description: feeLabel,
    ...line.item,
    sort_order: 0,
  });

  // 자동 발행/검토 알림 — 메인 cron 흐름 차단 방지 위해 fan-out 은 setImmediate.
  // 결과 추적은 EmailLog (best-effort recordLog) 와 console.warn 으로. cron 응답 시간이
  // SMTP/알림 처리 시간과 무관해야 다음 프로젝트 청구가 안 막힘.
  const emailResult = isAuto ? 'queued' : 'draft_notified';
  if (isAuto) {
    setImmediate(async () => {
      try {
        const { sendInvoiceEmail } = require('./emailService');
        // 받는 주소·참조 — 수동 발송과 같은 한 함수(invoiceRecipient.mailTargetsOf · 2026-12-03 Fable ⑥)
        const { to: recipient, cc } = await require('./invoiceRecipient').mailTargetsOf(invoice);
        if (!recipient) {
          console.warn('[recurring_invoice email] proj', project.id, 'no recipient');
          return;
        }
        const shareUrl = `${appUrl()}/public/invoices/${shareToken}`;
        // PDF 첨부 — 실패해도 메일 자체는 보낸다(수동 발송 라우트와 동일 정책).
        //   본문 shareUrl 로 고객이 청구서에 도달할 수 있어, 첨부 실패로 청구를 막으면 수금만 멈춘다.
        //   단 **조용히 넘어가지 않는다** — 빈 catch 가 이 기능을 통째로 지웠던 전례(pdfBuilder 오타).
        let attachments = null;
        try {
          const { buildInvoicePdf } = require('./invoicePdf');
          const { pdf } = await buildInvoicePdf(invoice.id);
          attachments = [{ filename: `${invoiceNumber}.pdf`, content: pdf, contentType: 'application/pdf' }];
        } catch (e) {
          console.warn('[recurring_invoice pdf] inv', invoice.id, invoiceNumber, e.message);
          // 야간 cron 실패는 pm2 로그만으로는 무증상 — 운영자에게 표면화 (운영 안정성 #8).
          try {
            const { notifyPlatformAdmins } = require('./platformNotify');
            await notifyPlatformAdmins({
              eventKind: 'feedback',
              title: '정기청구 메일 PDF 첨부 실패',
              body: `청구서 ${invoiceNumber}(id ${invoice.id}) PDF 생성 실패 — 첨부 없이 발송됨: ${String(e.message || '').slice(0, 200)}`,
            }).catch(() => {});
          } catch { /* 알림 실패가 발송을 막지 않는다 */ }
        }
        await sendInvoiceEmail({
          to: recipient,
          cc,
          businessId: invoice.business_id,
          invoiceId: invoice.id,
          invoiceNumber,
          title: invoice.title,
          total: grandTotal,
          currency: invoice.currency,
          dueDate: invoice.due_date,
          senderName: business.brand_name || business.name || '',
          ...require('./workspaceSender').workspaceSender(business),
          // 첨부 유무에 따라 문구 분기 — 첨부가 없는데 "첨부된 청구서를 참고" 라고 하면 고객에게 거짓 안내.
          lang: invLang,
          message: invLang === 'en'
            ? (attachments
              ? 'This is your recurring invoice. Payment details are in the attached invoice.'
              : 'This is your recurring invoice. Use the button below to view it and see how to pay.')
            : (attachments
              ? '정기 자동 청구 메일입니다. 결제 안내는 본 메일에 첨부된 청구서를 참고해주세요.'
              : '정기 자동 청구 메일입니다. 아래 버튼으로 청구서를 확인하고 결제 안내를 참고해주세요.'),
          shareUrl,
          attachments,
        });
      } catch (e) {
        console.warn('[recurring_invoice email async] proj', project.id, e.message);
      }
    });
  } else {
    setImmediate(async () => {
      try {
        // 받는 사람 = 청구를 처리할 수 있는 사람(owner/admin·청구 담당) — 일반 멤버 전원이 아니다(2026-10-23 D1)
        const { userIds } = await require('./billingRecipients').resolveBillingRecipients(invoice);
        const { notifyMany } = require('../routes/notifications');
        await notifyMany({
          userIds,
          businessId: project.business_id,
          eventKind: 'invoice',
          // 받는 멤버 언어로(notify 가 함수를 그 사람 users.language 로 푼다)
          title: (l) => (l === 'en' ? 'Recurring invoice ready for review' : '정기 청구서 검토 요청'),
          body: (l) => (l === 'en'
            ? `A draft invoice "${feeLabel}" was created. Review it and send.`
            : `${feeLabel} 초안이 생성되었습니다. 검토 후 발송해주세요.`),
          link: `${appUrl()}/bills?tab=invoices&invoice=${invoice.id}`,
          ctaLabel: (l) => (l === 'en' ? 'Review' : '검토하기'),
          workspaceName: business.brand_name || business.name || null,
        });
      } catch (e) {
        console.warn('[recurring_invoice notify async] proj', project.id, e.message);
      }
    });
  }

  // 미룬 발행은 원래 청구일로 적는다 — 달을 넘겨 나가면 «이번 달은 이미 청구» 로 다음 달 청구서가 통째로 빠진다
  await project.update({ last_auto_invoice_at: deferred ? today : new Date() });

  return {
    project_id: project.id,
    invoice_id: invoice.id,
    mode: project.auto_invoice_mode,
    email_sent: emailResult,
  };
}

// Cron 진입점 — 모든 적격 프로젝트 처리
async function runDailyRecurringBilling(today = new Date()) {
  // billing_day 후보 — 오늘 일자 OR 월 말일 (29~31 처리용)
  const todayDate = today.getDate();
  const lastDayOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const eligibleDays = [todayDate];
  if (todayDate === lastDayOfMonth) {
    // 마지막 날엔 29-31 설정 모두 발행
    for (let d = lastDayOfMonth; d <= 31; d++) eligibleDays.push(d);
  }

  // 지운 워크스페이스는 건너뛴다 — 고객에게 청구서 메일이 나간다(WORKSPACE_DELETION ⑦)
  const { filterAliveRows } = require('./workspaceAlive');
  const projects = await filterAliveRows(await Project.findAll({
    where: {
      status: 'active',
      billing_type: 'subscription',
      auto_invoice_enabled: true,
      paused_at: null,
      monthly_fee: { [Op.gt]: 0 },
      invoice_billing_day: { [Op.in]: eligibleDays },
    },
  }));

  const out = { ok: 0, skip: 0, fail: 0, results: [] };
  for (const p of projects) {
    try {
      const r = await billOneProject(p, today);
      if (r.invoice_id) out.ok += 1;
      else out.skip += 1;
      out.results.push(r);
    } catch (e) {
      console.warn('[recurring_invoice] project', p.id, 'crash', e.message);
      out.fail += 1;
      out.results.push({ project_id: p.id, error: e.message });
    }
  }
  return out;
}

module.exports = {
  runDailyRecurringBilling,
  billOneProject,
  isBillingDayToday,
  alreadyBilledThisMonth,
};
