// 공휴일에 걸린 자동 발행·안내를 다음 «공휴일 아닌 날» 오전 9시로 미룬다 (docs/PAYMENT_AUTO_MAIL_DESIGN.md §2)
//   미루는 것은 «나가는 날» 뿐이다 — 회차 월·제목·멱등키·결제 기한은 원래 날짜로 만든다.
// cronalive-exempt: 줄마다 workspaceAlive.isBusinessAlive 를 본다
const { Op } = require('sequelize');
const { AutoMailDeferral, Project, ClientSubscription, Business } = require('../models');
const { restNow, loadBiz, localDay, localHour, SEND_HOUR, SEND_UNTIL } = require('./payHoliday');
const { ymd, addDaysStr } = require('../utils/datetime');

const STALE_DAYS = 7;          // 이보다 오래 묵은 줄은 보내지 않고 사람에게 알린다
const RUNNING_MS = 15 * 60000;

const pendingOf = (kind, refId) => AutoMailDeferral.findOne({ where: { kind, ref_id: refId, status: { [Op.in]: ['pending', 'running'] } }, order: [['id', 'DESC']] });

/** 오늘이 쉬는 날이면 줄을 만들고 그 줄을 돌려준다. 아니면 null(그대로 진행). */
async function deferIfHoliday({ businessId, kind, refId, originalDate, now = new Date() }) {
  const rest = await restNow(businessId, now);
  if (!rest) return null;
  const [row] = await AutoMailDeferral.findOrCreate({
    where: { kind, ref_id: refId, original_date: originalDate },
    defaults: { business_id: businessId, send_at: rest.restUntil },
  });
  return row;
}

/** 미룬 발행의 결제 기한 = 원래 날짜 + 기한일. 늦게 나가 이미 지난 날짜가 되면 발행일로 올린다(받자마자 연체가 되지 않게). */
function dueAfterDefer(due, todayLocal) {
  return due < todayLocal ? { due: todayLocal, moved: true } : { due, moved: false };
}

/** 화면 «다음 발송» — 미뤄 둔 줄이 있으면 그 시각, 다음 청구일이 공휴일이면 실제로 나갈 시각, 아니면 null */
async function holidaySendAt(businessId, kind, refId, day) {
  const row = await pendingOf(kind, refId);
  if (row) return row.send_at;
  const H = require('./payHoliday');
  if (!day) return null;
  const biz = await loadBiz(businessId);
  const open = await H.nextOpenDay(biz, day);
  return open === day ? null : H.atNine(biz, open);
}

async function notifyStaff(businessId, title, body) {
  const { userIds, workspaceName } = await require('./billingRecipients').resolveBillingRecipients({ business_id: businessId });
  if (!userIds.length) return;
  const { CTA } = require('./notifyCopy');
  await require('../routes/notifications').notifyMany({ userIds, businessId, eventKind: 'invoice', title, body, link: '/bills?tab=invoices&reminders=1', ctaLabel: CTA.review, workspaceName });
}

async function runProject(row, now) {
  const p = await Project.findByPk(row.ref_id);
  if (!p || p.status !== 'active' || p.billing_type !== 'subscription' || !p.auto_invoice_enabled || p.paused_at || !(Number(p.monthly_fee) > 0)) return { canceled: 'stopped' };
  const r = await require('./recurring_invoice').billOneProject(p, new Date(`${ymd(row.original_date)}T00:00:00Z`), { deferred: true, now });
  return r.skipped ? { canceled: r.skipped } : { done: true };
}

async function runSubscription(row, now) {
  const s = await ClientSubscription.findByPk(row.ref_id);
  if (!s || s.status !== 'active' || ymd(s.next_billing_at) > ymd(row.original_date)) return { canceled: 'stopped' };
  const r = await require('./clientSubscriptionBilling').billOneSubscription(s, new Date(`${ymd(row.original_date)}T00:00:00Z`), { deferred: true, now });
  return r.skipped ? { canceled: r.skipped } : { done: true };
}

async function runTrialExpired(row) {
  const biz = await Business.findByPk(row.ref_id);
  if (!biz || biz.plan !== 'free') return { canceled: 'plan_changed' };
  await require('./trial').safeNotify(biz, 'expired');
  return { done: true };
}

const RUN = { project_invoice: runProject, client_subscription: runSubscription, trial_expired: runTrialExpired };

/** 10분마다 — 때가 된 줄을 하나씩 선점해 처리한다. */
async function runDeferralTick(now = new Date()) {
  const out = { done: 0, canceled: 0, moved: 0, expired: 0, failed: 0 };
  // 발행은 멱등키가 있어 다시 돌려도 한 장이다. 체험 안내는 나갔는지 모르므로 다시 보내지 않는다.
  const stuck = { status: 'running', updated_at: { [Op.lt]: new Date(now.getTime() - RUNNING_MS) } };
  await AutoMailDeferral.update({ status: 'failed', note: 'unknown_result' }, { where: { ...stuck, kind: 'trial_expired' } });
  await AutoMailDeferral.update({ status: 'pending' }, { where: stuck });
  const rows = await AutoMailDeferral.findAll({ where: { status: 'pending', send_at: { [Op.lte]: now } }, order: [['send_at', 'ASC']], limit: 500 });
  for (const row of rows) {
    try {
      const [n] = await AutoMailDeferral.update({ status: 'running' }, { where: { id: row.id, status: 'pending' } });
      if (!n) continue;
      if (!(await require('./workspaceAlive').isBusinessAlive(row.business_id))) { await row.update({ status: 'canceled', note: 'workspace_deleted' }); out.canceled += 1; continue; }
      const biz = await loadBiz(row.business_id);
      const hour = localHour(biz, now);      // 서버가 쉬었다 밤에 깨어나도 밤에 보내지 않는다 — 다음 아침에
      if (hour < SEND_HOUR || hour >= SEND_UNTIL) { await AutoMailDeferral.update({ status: 'pending' }, { where: { id: row.id } }); continue; }
      const rest = await restNow(biz, now);   // 그 사이 공휴일을 더 넣었을 수 있다
      if (rest) { await AutoMailDeferral.update({ status: 'pending', send_at: rest.restUntil }, { where: { id: row.id } }); out.moved += 1; continue; }
      if (addDaysStr(ymd(row.send_at), STALE_DAYS) < localDay(biz, now)) {
        await AutoMailDeferral.update({ status: 'expired' }, { where: { id: row.id } });
        out.expired += 1;
        if (row.kind !== 'trial_expired') {
          const { tr } = require('./notifyCopy');
          await notifyStaff(row.business_id, tr('정기 청구서가 나가지 않았습니다', 'A recurring invoice was not sent'),
            tr(`${ymd(row.original_date)} 정기 청구서를 제때 보내지 못했습니다. 청구서를 직접 발행해 주세요.`, `The recurring invoice for ${ymd(row.original_date)} could not be sent in time. Please issue it yourself.`));
        }
        continue;
      }
      const r = await RUN[row.kind](row, now);
      await AutoMailDeferral.update(r.canceled ? { status: 'canceled', note: String(r.canceled).slice(0, 200) } : { status: 'done' }, { where: { id: row.id } });
      out[r.canceled ? 'canceled' : 'done'] += 1;
    } catch (e) {
      console.warn('[autoMailDefer]', row.id, row.kind, e.message);
      await AutoMailDeferral.update({ status: 'failed', note: String(e.message || '').slice(0, 200) }, { where: { id: row.id } }).catch(() => null);
      out.failed += 1;
      const { tr } = require('./notifyCopy');
      if (row.kind !== 'trial_expired') await notifyStaff(row.business_id, tr('정기 청구서 발행에 실패했습니다', 'A recurring invoice failed'), tr(`${ymd(row.original_date)} 정기 청구서를 만들지 못했습니다. 직접 발행해 주세요.`, `The recurring invoice for ${ymd(row.original_date)} could not be created. Please issue it yourself.`)).catch(() => null);
    }
  }
  return out;
}

module.exports = { holidaySendAt, deferIfHoliday, pendingOf, dueAfterDefer, runDeferralTick, STALE_DAYS };
