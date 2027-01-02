// PlanQ 이용 요금 자동 안내(체험·갱신·면제·메신저)도 공휴일엔 쉬고, 하루 안에 끝나는 것은 바로 (docs/PAYMENT_AUTO_MAIL_DESIGN.md §2)
//   1회용 계정·워크스페이스를 만들고 지운다. 메일은 가짜 전송기. 다른 워크스페이스는 findAll 을 좁혀 건드리지 않는다.
if (process.env.NODE_ENV === 'production') { console.error('개발 DB 에서만'); process.exit(2); }
require('dotenv').config({ quiet: true });
const mails = [];
require('nodemailer').createTransport = () => ({ sendMail: async (m) => { mails.push(m); return { messageId: `t-${mails.length}`, accepted: [m.to] }; }, verify: async () => true });
require('web-push').sendNotification = async () => ({ statusCode: 201 });
Object.assign(process.env, { EMAIL_SENDING_ENABLED: 'true', SMTP_HOST: 'sink.invalid', SMTP_USER: 'x', SMTP_PASSWORD: 'x' });
const M = require('../../models');
const trial = require('../../services/trial');
const Defer = require('../../services/autoMailDefer');
const H = require('../../services/payHoliday');
require('../../services/platformNotify').notifyPlatformAdmins = async () => null;   // 운영자 알림 행을 남기지 않는다
const DAY = 86400000;
let pass = 0; let fail = 0;
const ok = (n, c, g) => { if (c) pass += 1; else fail += 1; console.log(`${c ? 'PASS' : 'FAIL'} ${n}${c ? '' : ` — ${JSON.stringify(g)}`}`); };

(async () => {
  const email = `holiday-x-${Date.now()}@test.planq.kr`;
  const u = await M.User.create({ name: '공휴일 시험', email, password_hash: 'x', language: 'ko', status: 'active' });
  const b = await M.Business.create({ name: '[시험] 공휴일', brand_name: '[시험] 공휴일', slug: `holiday-${Date.now()}`, owner_id: u.id, plan: 'basic', subscription_status: 'trialing', timezone: 'Asia/Seoul', trial_ends_at: new Date(Date.now() + 5 * DAY) });
  await M.BusinessMember.create({ business_id: b.id, user_id: u.id, role: 'owner', joined_at: new Date() });
  const findAll = M.Business.findAll.bind(M.Business);
  M.Business.findAll = (o = {}) => findAll({ ...o, where: { [require('sequelize').Op.and]: [o.where || {}, { id: b.id }] } });
  const today = H.localDay({ timezone: 'Asia/Seoul' });
  const subs = () => M.Subscription.count({ where: { business_id: b.id } });
  const mine = () => mails.filter((m) => String(m.to).includes(email));
  const settle = () => new Promise((r) => setTimeout(r, 1200));
  const hol = await M.WorkspaceHoliday.create({ business_id: b.id, date: today, name: '시험 휴일', is_off: true });
  try {
    const s1 = await trial.runDailyTrialCron(); await settle();
    ok('공휴일: D-5 청구·안내 안 나감', s1.holiday_waited === 1 && (await subs()) === 0 && mine().length === 0, [s1, mine().length]);
    const A = require('../../services/messenger/account');
    ok('공휴일: 메신저 D-7 안내 안 만듦', (await A.queueTrialEndAlerts(new Date())) === 0);
    await b.update({ trial_ends_at: new Date(Date.now() + 20 * 3600000) });
    const s2 = await trial.runDailyTrialCron(); await settle();
    ok('공휴일이라도 하루 안에 끝나면 바로', !s2.holiday_waited && (await subs()) === 1 && mine().length > 0, [s2, mine().map((m) => m.subject)]);
    await M.Payment.destroy({ where: { business_id: b.id } }); await M.Subscription.destroy({ where: { business_id: b.id } });
    await b.reload(); await b.update({ plan: 'basic', subscription_status: 'trialing', trial_ends_at: new Date(Date.now() + 5 * DAY) });
    console.log('  나간 제목:', mine().map((m) => m.subject)); mails.length = 0; await hol.update({ is_off: false });
    const s3 = await trial.runDailyTrialCron(); await trial.runDailyTrialCron(); await settle();
    ok('공휴일 아닌 날: 한 번만 나감(크론 두 번)', s3.pre_billed === 1 && (await subs()) === 1 && new Set(mine().map((m) => m.subject)).size === mine().length, [s3, mine().map((m) => m.subject)]);
    // 체험 종료 — 플랜은 바로, 안내는 다음 날
    await M.Payment.destroy({ where: { business_id: b.id } }); await M.Subscription.destroy({ where: { business_id: b.id } });
    await hol.update({ is_off: true }); mails.length = 0;
    await b.reload(); await b.update({ plan: 'basic', subscription_status: 'trialing', trial_ends_at: new Date(Date.now() - 3600000) });
    await trial.runDailyTrialCron(); await settle(); await b.reload();
    const row = await M.AutoMailDeferral.findOne({ where: { business_id: b.id } });
    ok('체험 종료: 플랜은 바로 · 안내는 미룸', b.plan === 'free' && mine().length === 0 && row && row.status === 'pending', [b.plan, mine().length, row]);
    const due = new Date(new Date(row.send_at).getTime() + 300000);
    const all = M.AutoMailDeferral.findAll.bind(M.AutoMailDeferral); M.AutoMailDeferral.findAll = (o) => all({ ...o, where: { ...o.where, business_id: b.id } });
    await Defer.runDeferralTick(due); await Defer.runDeferralTick(due); await settle();
    ok('다음 날 9시에 한 통(두 번 돌려도)', mine().length === 1 && (await row.reload()).status === 'done', [mine().length, row.status]);
  } catch (e) { ok('끝까지 돎', false, e.stack); } finally {
    await M.AutoMailDeferral.destroy({ where: { business_id: b.id } }); await M.WorkspaceHoliday.destroy({ where: { business_id: b.id } });
    M.Business.findAll = findAll;
    await require('../../../scripts/e2e/lib/purge-fixture').purgeFixture([u.id]).catch((e) => ok('정리', false, e.message));
  }
  console.log(`\n${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
