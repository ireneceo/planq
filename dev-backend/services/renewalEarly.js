// 갱신 미리 청구 — 기간 끝 전에 청구서·안내 (2026-12-17 · Fable 판정 A · docs/RENEWAL_EARLY_BILL_DESIGN.md)
//
// 지메이트(ws21) 실측: 카드로 첫 달을 냈는데 기간 끝까지 다음 청구가 없었고, 끝난 뒤에야 계좌 안내만 갔다.
// 그래서 체험 사전청구처럼 **기간 끝 N일 전(월간 7 · 연간 14)** 에 갱신 청구를 만들고 «다음 기간» 으로 알린다.
//   - 자동 결제가 아니다(D5 살아 있음). 미리 내면 billing.resolvePeriodStart 가 옛 기간 끝에서 잇는다 — 날짜 손실 0.
//   - 예약 플랜 변경이 걸린 곳은 미리 청구하지 않고 안내만(새 pending 구독은 «지금» 시작 + 옛 기간을 자른다).
//   - 안내 셋(멱등 키 = 결제 번호): upcoming(청구 생성) · last_day(D-1) · overdue(기간 끝 — 미리 청구가 있으면
//     4단계가 청구를 새로 안 만들어 연체 메일이 0통이 되던 빈틈).
// cronalive-exempt: 고르는 행은 billing.runDailyBillingCron 이 filterAliveRows 로 거른 뒤 넘긴다(runEarlyStep 도 자체로 거른다).

const { Op } = require('sequelize');
const { Subscription, Payment, Business, BusinessMember, User, Notification, EmailLog } = require('../models');

const RENEWAL_EARLY_DAYS = { monthly: 7, yearly: 14 };
const DAY = 86400 * 1000;
const GRACE_DAYS = 7;   // billing.GRACE_DAYS 와 같은 값(유예 7일) — 문구의 «기간 끝 7일 뒤» 만 쓴다
const OVERDUE_FRESH_MS = 2 * DAY;   // 연체 안내는 막 넘어간 구독에만(배포 순간 옛 유예 구독에 한꺼번에 가지 않게)

function earlyDaysFor(cycle) { return RENEWAL_EARLY_DAYS[cycle] || RENEWAL_EARLY_DAYS.monthly; }

// 구독 상태로 안내 단계를 정한다 — 화면(/status.pending_payment.stage)과 메일이 같은 함수.
function stageOf(sub, now = new Date()) {
  if (!sub) return 'first';
  if (sub.status === 'active' && sub.current_period_end && new Date(sub.current_period_end) > now && sub.started_at) return 'upcoming';
  if (sub.status === 'past_due' || sub.status === 'grace') return 'overdue';
  return 'first';
}

// 기한 — upcoming 은 지금 기간 끝, overdue 는 유예 끝(없으면 기간 끝 + 7일).
function dueAtOf(sub, stage) {
  if (!sub) return null;
  const end = sub.current_period_end ? new Date(sub.current_period_end) : null;
  if (stage === 'overdue') {
    if (sub.grace_ends_at) return new Date(sub.grace_ends_at);
    const base = sub.past_due_at ? new Date(sub.past_due_at) : end;
    return base ? new Date(base.getTime() + GRACE_DAYS * DAY) : null;
  }
  return end;
}

function renewalMailFields(periodSub, stage) {
  return {
    stage,
    periodEnd: periodSub && periodSub.current_period_end ? new Date(periodSub.current_period_end) : null,
    dueAt: dueAtOf(periodSub, stage === 'last_day' ? 'upcoming' : stage),
  };
}

// 예약 플랜으로 만든 갱신 pending 구독(created_by NULL · 시스템 생성)이면 기간을 가진 옛 구독(past_due·grace)을 찾는다.
//   첫 체크아웃·업그레이드 체크아웃(사람이 만든 것)은 null → 종전 문구.
async function periodSubFor(pendingSub) {
  if (!pendingSub || pendingSub.created_by) return null;
  return Subscription.findOne({
    where: { business_id: pendingSub.business_id, status: { [Op.in]: ['past_due', 'grace'] }, id: { [Op.ne]: pendingSub.id } },
    order: [['current_period_end', 'DESC']],
  });
}

// ─── 앱 안 알림 문구 (받는 사람 언어) ───
function fmtDate(d, en) {
  if (!d) return '';
  return en
    ? new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    : new Date(d).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' });
}
function appText(stage, f, en, extra = {}) {
  const end = fmtDate(f.periodEnd, en); const due = fmtDate(f.dueAt, en);
  if (stage === 'scheduled_change') {
    return en
      ? { title: `Your plan changes to ${extra.planName} on ${end}`, body: `The bill for the new plan will be issued that day. Nothing is charged automatically.` }
      : { title: `${end}에 ${extra.planName} 플랜으로 바뀝니다`, body: '새 플랜 청구서는 그날 나옵니다. 자동으로 결제되지 않습니다.' };
  }
  if (stage === 'overdue') {
    return en
      ? { title: 'Your plan period has ended', body: `Pay by ${due} to keep using it. If unpaid, the workspace moves to the Free plan (your data stays).` }
      : { title: '이용 기간이 끝났습니다', body: `${due}까지 결제하면 그대로 이어서 씁니다. 결제하지 않으면 무료 플랜으로 바뀌며 자료는 그대로 남습니다.` };
  }
  const title = stage === 'last_day'
    ? (en ? `Your plan period ends on ${end}` : `이용 기간이 ${end}에 끝납니다`)
    : (en ? 'Bill for your next period is ready' : '다음 이용 기간 청구서가 나왔습니다');
  return {
    title,
    body: en
      ? `Pay by ${end} to continue without interruption. Nothing is charged automatically.`
      : `${end}까지 결제하면 끊김 없이 이어집니다. 자동으로 결제되지 않습니다.`,
  };
}

async function ownerRows(businessId) {
  return BusinessMember.findAll({
    where: { business_id: businessId, role: 'owner', removed_at: null },
    include: [{ model: User, as: 'user', attributes: ['id', 'language'] }],
  });
}

async function sendAppNotice({ businessId, stage, entityId, fields, extra, link }) {
  const owners = await ownerRows(businessId);
  if (!owners.length) return 0;
  const biz = await Business.findByPk(businessId, { attributes: ['name', 'brand_name'] });
  const { notify } = require('../routes/notifications');
  let n = 0;
  for (const m of owners) {
    if (!m.user_id) continue;
    const en = String(m.user?.language || '').startsWith('en');
    const txt = appText(stage, fields, en, extra);
    await notify({
      userId: m.user_id,
      businessId,
      eventKind: 'subscription',
      title: txt.title,
      body: txt.body,
      link: link || '/business/settings/plan?pay=1',
      ctaLabel: en ? 'Open billing' : '결제 화면 열기',
      workspaceName: biz?.brand_name || biz?.name || null,
      entityType: `renewal_${stage}`,
      entityId,
      skipChannels: ['email'],   // 메일은 결제 안내 메일 한 통(계좌·카드 버튼 포함)으로 따로 간다
    }).catch((e) => console.warn('[renewalEarly] notify', businessId, e.message));
    n += 1;
  }
  return n;
}

// 한 단계 안내(메일 + 앱) — 멱등. 메일 = EmailLog(template plan_renewal_<stage> · 그 결제), 앱 = Notification(renewal_<stage> · 결제 번호).
//   sub = 기간을 가진 구독(단계·날짜의 출처) · billSub = 청구가 매달린 구독(플랜 이름 — 보통 같은 것).
async function notifyRenewalStage({ sub, billSub, pay, stage }) {
  if (!pay) return { mail: false, app: false };
  const billing = require('./billing');
  if (!['upcoming', 'last_day', 'overdue'].includes(stage)) {
    await billing.notifyRenewalDue(billSub || sub, pay, { stage: 'first' });
    return { mail: true, app: false };
  }
  const template = `plan_renewal_${stage}`;
  // 실패(failed) 행은 «보냄» 으로 세지 않는다 — 다음 cron 이 다시 보낸다(Fable 비차단 5). skipped(개발 발송 꺼짐·차단 주소)는 보낸 것으로 본다.
  const mailWhere = { related_entity_type: 'payment', related_entity_id: pay.id, template, status: { [Op.ne]: 'failed' } };
  let mailDone = !!(await EmailLog.findOne({ where: mailWhere, attributes: ['id'] }));
  if (!mailDone && stage === 'overdue' && sub.past_due_at) {
    // 기간이 끝난 뒤 만든 청구는 종전 안내(plan_request)가 이미 갔다 — 같은 내용을 또 보내지 않는다(ws21 #36 같은 옛 건).
    mailDone = !!(await EmailLog.findOne({
      where: { related_entity_type: 'payment', related_entity_id: pay.id, template: 'plan_request', status: { [Op.ne]: 'failed' }, created_at: { [Op.gte]: new Date(sub.past_due_at) } },
      attributes: ['id'],
    }));
  }
  const appDone = !!(await Notification.findOne({
    where: { business_id: pay.business_id, entity_type: `renewal_${stage}`, entity_id: pay.id }, attributes: ['id'],
  }));
  if (mailDone && appDone) return { mail: false, app: false };
  const fields = renewalMailFields(sub, stage);
  if (!mailDone) await billing.notifyRenewalDue(billSub || sub, pay, fields);
  if (!appDone) await sendAppNotice({ businessId: pay.business_id, stage, entityId: pay.id, fields });
  return { mail: !mailDone, app: !appDone };
}

// 예약 플랜 변경이 걸려 미리 청구하지 않은 곳 — 그 기간에 앱 안내 1회(멱등 키 = 구독 번호 × 기간 끝 날짜는 entity_id 하나라 구독 번호만).
async function notifyScheduledChange(sub, targetPlan) {
  // 기간마다 한 번 — 같은 구독에서 다음 기간에 다시 예약하면 또 알린다(Fable 비차단 6)
  const done = await Notification.findOne({
    where: { business_id: sub.business_id, entity_type: 'renewal_scheduled_change', entity_id: sub.id,
      ...(sub.current_period_start ? { created_at: { [Op.gte]: new Date(sub.current_period_start) } } : {}) },
    attributes: ['id'],
  });
  if (done) return false;
  const PLANS = require('../config/plans');
  const plan = PLANS.PLANS?.[targetPlan] || PLANS[targetPlan];
  const fields = renewalMailFields(sub, 'upcoming');
  const owners = await ownerRows(sub.business_id);
  if (!owners.length) return false;
  // 플랜 이름은 받는 사람 언어마다 다르다 — 한 사람씩
  const biz = await Business.findByPk(sub.business_id, { attributes: ['name', 'brand_name'] });
  const { notify } = require('../routes/notifications');
  for (const m of owners) {
    if (!m.user_id) continue;
    const en = String(m.user?.language || '').startsWith('en');
    const planName = plan ? (en ? (plan.name || plan.name_ko) : (plan.name_ko || plan.name)) : targetPlan;
    const txt = appText('scheduled_change', fields, en, { planName });
    await notify({
      userId: m.user_id, businessId: sub.business_id, eventKind: 'subscription',
      title: txt.title, body: txt.body, link: '/business/settings/plan',
      ctaLabel: en ? 'Open billing' : '결제 화면 열기', workspaceName: biz?.brand_name || biz?.name || null,
      entityType: 'renewal_scheduled_change', entityId: sub.id, skipChannels: ['email'],
    }).catch((e) => console.warn('[renewalEarly] sched notify', sub.business_id, e.message));
  }
  return true;
}

// ─── cron 0단계 — 기간 끝 N일 전 미리 청구 + D-1 안내 ───
async function runEarlyStep(now = new Date(), stats = {}) {
  const { filterAliveRows } = require('./workspaceAlive');
  const billing = require('./billing');
  stats.renewal_early_created = 0; stats.renewal_early_deferred = 0; stats.renewal_last_day = 0;
  const maxDays = Math.max(...Object.values(RENEWAL_EARLY_DAYS));
  const subs = await filterAliveRows(await Subscription.findAll({
    where: {
      status: 'active',
      plan_code: { [Op.ne]: 'free' },
      started_at: { [Op.ne]: null },
      current_period_end: { [Op.gt]: now, [Op.lte]: new Date(now.getTime() + maxDays * DAY) },
    },
  }));
  for (const s of subs) {
    try {
      const end = new Date(s.current_period_end);
      if (end.getTime() > now.getTime() + earlyDaysFor(s.cycle) * DAY) continue;
      // 공휴일이면 청구 만들기부터 내일로 — 하루 안에 끝나는 것은 미루지 않는다
      if (await require('./payHoliday').restsUnlessUrgent(s.business_id, end, now)) { stats.renewal_holiday_waited = (stats.renewal_holiday_waited || 0) + 1; continue; }
      const r = await billing.ensureRenewalPayment(s, { early: true });
      if (r.created) stats.renewal_early_created += 1;
      if (r.skipped === 'scheduled_change_deferred') {
        if (await notifyScheduledChange(s, r.targetPlan)) stats.renewal_early_deferred += 1;
        continue;
      }
      // D-1 — 마지막 날 한 번 더(아직 안 냈으면)
      //   방금 만든 청구면 건너뛴다 — upcoming 과 last_day 가 같은 밤에 연달아 가지 않게(Fable 비차단 1)
      if (!r.created && r.payment && r.payment.status === 'pending' && end.getTime() <= now.getTime() + DAY) {
        const res = await notifyRenewalStage({ sub: s, billSub: s, pay: r.payment, stage: 'last_day' });
        if (res.mail || res.app) stats.renewal_last_day += 1;
      }
    } catch (e) {
      console.warn('[renewalEarly] early bill failed', s.business_id, e.message);
    }
  }
  return stats;
}

// ─── cron 2단계(past_due → grace) 직후 — 미리 만든 청구가 있으면 «기간 끝남» 안내 1회 ───
//   청구가 없으면 4단계(ensureRenewalPayment)가 만들면서 같은 안내를 보낸다.
async function notifyOverdueIfBilled(sub, now = new Date()) {
  if (!sub.past_due_at || now.getTime() - new Date(sub.past_due_at).getTime() > OVERDUE_FRESH_MS) return { mail: false, app: false };
  const pay = await Payment.findOne({ where: { subscription_id: sub.id, kind: 'plan', status: 'pending' }, order: [['created_at', 'DESC']] });
  if (!pay) return { mail: false, app: false };
  return notifyRenewalStage({ sub, billSub: sub, pay, stage: 'overdue' });
}

// ─── 다운그레이드 예약 — 미리 만든 같은 플랜 청구를 닫는다 (Fable 2) ───
//   카드 결제창이 열려 있으면 먼저 만료 시도(expireReplaceableSessions — complete 면 card_payment_in_progress throw).
//   입금 통보가 있으면 409. 반환 { closed }.
async function closeEarlyRenewalForSchedule(businessId) {
  const sub = await Subscription.findOne({
    where: { business_id: businessId, status: 'active', current_period_end: { [Op.gt]: new Date() } },
    order: [['current_period_end', 'DESC']],
  });
  if (!sub) return { closed: 0 };
  const pays = await Payment.findAll({ where: { subscription_id: sub.id, kind: 'plan', status: 'pending' } });
  if (!pays.length) return { closed: 0 };
  if (pays.some((p) => p.notify_paid_at)) {
    const e = new Error('renewal_payment_in_progress'); e.code = 'renewal_payment_in_progress'; e.statusCode = 409; throw e;
  }
  if (pays.some((p) => p.stripe_session_id)) {
    try { await require('./pendingPlanSync').expireReplaceableSessions(businessId); } catch (err) {
      const e = new Error('renewal_payment_in_progress'); e.code = 'renewal_payment_in_progress'; e.statusCode = 409; e.cause = err; throw e;
    }
  }
  const [n] = await Payment.update(
    { status: 'canceled', cancel_reason: 'scheduled_change' },
    { where: { id: { [Op.in]: pays.map((p) => p.id) }, status: 'pending', notify_paid_at: null, stripe_session_id: null } },
  );
  // 덜 닫혔으면(카드 키가 없어 결제창을 못 닫음 등) 예약하지 않는다 — 남은 청구가 옛 플랜으로 확정될 수 있다(Fable 비차단 2)
  if (n < pays.length) { const e = new Error('renewal_payment_in_progress'); e.code = 'renewal_payment_in_progress'; e.statusCode = 409; throw e; }
  return { closed: n };
}

module.exports = {
  RENEWAL_EARLY_DAYS,
  earlyDaysFor,
  stageOf,
  dueAtOf,
  renewalMailFields,
  periodSubFor,
  notifyRenewalStage,
  notifyScheduledChange,
  notifyOverdueIfBilled,
  runEarlyStep,
  closeEarlyRenewalForSchedule,
};
