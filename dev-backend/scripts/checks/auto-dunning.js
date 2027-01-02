// 자동 결제 메일 회귀 — 공휴일 미루기 · 자동 독촉 일정과 멈춤 (docs/PAYMENT_AUTO_MAIL_DESIGN.md)
//   시각을 넣어 돌린다. 메일은 밖으로 나가지 않는다(nodemailer·web-push 를 바꿔치기). 개발 DB 시험 워크스페이스 6 에 만들고 지운다.
//   node scripts/checks/auto-dunning.js
if (process.env.NODE_ENV === 'production') { console.error('개발 DB 에서만'); process.exit(2); }
require('dotenv').config({ quiet: true });
const mails = [];
require('nodemailer').createTransport = () => ({ sendMail: async (m) => { if (global.failMail) throw new Error('smtp down'); mails.push(m); return { messageId: `t-${mails.length}`, accepted: [m.to] }; }, verify: async () => true });
require('web-push').sendNotification = async () => ({ statusCode: 201 });
Object.assign(process.env, { EMAIL_SENDING_ENABLED: 'true', SMTP_HOST: 'sink.invalid', SMTP_USER: 'x', SMTP_PASSWORD: 'x' });
const M = require('../../models');
const { sequelize } = require('../../config/database');
const D = require('../../services/autoDunning');
const R = require('../../services/autoDunningRules');
const H = require('../../services/payHoliday');
const Defer = require('../../services/autoMailDefer');
const { ymd } = require('../../utils/datetime');
// --mutate=block : 보내기 직전 확인을 없앤다 → 3번 묶음이 빨강이어야 한다(검사가 정말 재는지)
if (process.argv.includes('--mutate=block')) R.blockOf = async () => null;
const WS = 6;
const at = (d, h = 9, m = 5) => new Date(`${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+09:00`);
let pass = 0; let fail = 0;
const ok = (name, cond, got) => { if (cond) pass += 1; else fail += 1; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ` — ${JSON.stringify(got)}`}`); };
const made = { inv: [], cl: [], proj: [], sub: [], thread: [], conv: [] };
const tag = Date.now().toString(36);
let owner; let seq = 0; let savedSettings = null; const t0 = new Date();

async function client() {
  seq += 1;
  const c = await M.Client.create({ business_id: WS, display_name: `[시험] 독촉 ${tag}-${seq}`, invite_email: `dun-${tag}-${seq}@auto-dunning.planq-check.dev`, status: 'active' });
  made.cl.push(c.id);
  return c;
}
async function invoice(c, due, extra = {}, insts = null) {
  seq += 1;
  const inv = await M.Invoice.create({ business_id: WS, client_id: c.id, invoice_number: `T-${tag}-${seq}`, title: `시험 청구 ${seq}`, status: 'sent', due_date: due, grand_total: 110000, total_amount: 110000, subtotal: 100000, tax_amount: 10000, currency: 'KRW', created_by: owner, installment_mode: insts ? 'split' : 'single', ...extra });
  made.inv.push(inv.id);
  let n = 0;
  for (const i of insts || []) { n += 1; await M.InvoiceInstallment.create({ invoice_id: inv.id, installment_no: n, label: `${n}회차`, percent: 50, amount: 55000, status: 'sent', ...i }); }
  return inv;
}
const enable = async (c, since = '2027-02-01') => M.AutoDunningOverride.create({ business_id: WS, scope: 'client', ref_id: c.id, mode: 'on', enabled_at: at(since, 0), updated_by: owner });
const tick = (d, h, m) => D.runDunningTick(at(d, h, m), { onlyBusinessId: WS });
const to = (c) => mails.filter((m) => String(m.to).includes(c.invite_email));
const rows = (inv) => M.DunningSend.findAll({ where: { invoice_id: inv.id }, order: [['id', 'ASC']] });
const last = async (inv) => (await rows(inv)).pop();
const notices = (inv) => M.Notification.count({ where: { business_id: WS, entity_type: 'invoice', entity_id: inv.id } });
// 기한 3/9 → 전날(3/9) 알림 → 3/10 발송 직전까지
const upTo = async (inv, notice = '2027-03-09') => { await tick(notice, 9); return last(inv); };

(async () => {
  owner = (await M.Business.findByPk(WS)).owner_id;
  savedSettings = await M.AutoMailSetting.findByPk(WS, { raw: true });
  await M.AutoMailSetting.upsert({ business_id: WS, holiday_pause: true, dunning_enabled: false, dunning_steps: [1, 7, 14], dunning_max: 3 });

  // ── 1. 일정대로 3번, 그 뒤 없음 ──
  { const c = await client(); await enable(c); const inv = await invoice(c, '2027-03-09');
    await tick('2027-03-08', 10); ok('1 기한 전날엔 알림·메일 없음', !(await last(inv)).notice_at && to(c).length === 0);
    const r = await upTo(inv); ok('1 기한 날 담당자 전날 알림', !!r.notice_at && to(c).length === 0, r);
    const n = await M.Notification.findOne({ where: { business_id: WS, entity_type: 'auto_dunning', user_id: owner }, order: [['id', 'DESC']] });
    ok('1 알림 글 «내일 독촉 메일 N건»', n && /내일 독촉 메일 \d+건/.test(n.title), n && n.title);
    await tick('2027-03-09', 17, 50); ok('1 알린 날에는 안 나감', to(c).length === 0);
    await tick('2027-03-10', 8, 50); ok('1 오전 9시 전에는 안 나감', to(c).length === 0);
    await Promise.all([tick('2027-03-10', 9), tick('2027-03-10', 9), tick('2027-03-10', 9)]); ok('1 D+1 에 한 통(동시에 세 번 돌려도)', to(c).length === 1, to(c).length);
    ok('1 1차 제목 · 연체·일수 없음', /결제 확인 부탁드려요/.test(to(c)[0].subject) && !/연체|경과/.test(to(c)[0].subject + to(c)[0].html), to(c)[0].subject);
    const f = await M.Invoice.findByPk(inv.id); ok('1 청구서 기록', f.meta.reminder_count === 1 && f.meta.last_reminder_by === 'auto' && !!f.meta.last_reminder_at, f.meta);
    for (const d of ['11', '12', '13', '14']) await tick(`2027-03-${d}`, 9); ok('1 사이엔 안 나감', to(c).length === 1);
    await tick('2027-03-15', 9); await tick('2027-03-16', 9); ok('1 D+7 2차', to(c).length === 2 && /다시 한 번/.test(to(c)[1].subject + to(c)[1].html), to(c).length);
    await tick('2027-03-22', 9); await tick('2027-03-23', 9); ok('1 D+14 3차', to(c).length === 3 && /어려움/.test(to(c)[2].html), to(c).length);
    for (const d of ['24', '29', '30', '31']) await tick(`2027-03-${d}`, 9); ok('1 최대 3번 뒤 없음', to(c).length === 3, to(c).length); }

  // ── 2. 공휴일(3/1) · 연휴 ──
  { const c = await client(); await enable(c); const inv = await invoice(c, '2027-02-28');
    await tick('2027-02-28', 10); const r = await last(inv); ok('2 3/1 공휴일이면 3/2 오전 9시로', r.notice_at && new Date(r.send_at).getTime() === at('2027-03-02', 9, 0).getTime(), r);
    await tick('2027-03-01', 10); ok('2 공휴일엔 0통', to(c).length === 0); await tick('2027-03-02', 9); ok('2 다음 날 1통', to(c).length === 1);
    const c2 = await client(); await enable(c2); const i2 = await invoice(c2, '2027-02-07');   // 설 연휴 안에 D+1
    for (const d of ['06', '07', '08', '09']) await tick(`2027-02-${d}`, 10);
    ok('2 연휴 동안 메일·알림 0', to(c2).length === 0 && !(await last(i2)).notice_at, await last(i2));
    await tick('2027-02-10', 10); ok('2 연휴 뒤 첫날은 알림만', to(c2).length === 0 && !!(await last(i2)).notice_at); await tick('2027-02-11', 9); ok('2 둘째 날 1통', to(c2).length === 1);
    const c3 = await client(); await enable(c3); await invoice(c3, '2027-03-12'); await tick('2027-03-12', 9); await tick('2027-03-13', 9); ok('2 토요일은 평소처럼 나감', to(c3).length === 1); }

  // ── 3. 보내기 직전 멈춤 ──
  const stop = async (name, change, status, reason = null) => {
    const c = await client(); await enable(c); const inv = await invoice(c, '2027-03-09'); await upTo(inv);
    await change(inv, c); await tick('2027-03-10', 9); const r = await last(inv);
    ok(`3 ${name} → 0통 · ${status}`, to(c).length === 0 && r.status === status && (!reason || r.reason === reason), { n: to(c).length, s: r.status, r: r.reason });
    return { c, inv };
  };
  await stop('결제 완료', (i) => i.update({ status: 'paid', paid_amount: 110000, paid_at: new Date() }), 'canceled');
  await stop('청구서 취소', (i) => i.update({ status: 'canceled' }), 'canceled');
  await stop('기한을 뒤로 고침', (i) => i.update({ due_date: '2027-04-20' }), 'planned');
  const sk = await stop('고객이 «입금했어요»', (i) => i.update({ notify_paid_at: at('2027-03-09', 12) }), 'skipped', 'customer_notified');
  ok('3 «입금했어요» 면 횟수 그대로 · 담당자 알림', !((await M.Invoice.findByPk(sk.inv.id)).meta || {}).reminder_count && await notices(sk.inv) >= 1);
  await stop('일부 입금 기록', (i) => i.update({ status: 'partially_paid', paid_amount: 1000 }), 'skipped', 'partly_paid');
  const bk = await stop('통장 대조 후보', (i) => R.holdForBank(WS, [i.id], at('2027-03-09', 12)), 'held', 'bank_match');
  await stop('카드 결제 진행 중(확인 불가)', (i) => i.update({ stripe_session_id: 'cs_test_none' }), 'held', 'card_unknown');
  await stop('받는 주소 없음', (i, c) => c.update({ invite_email: null }), 'held', 'no_recipient');
  await stop('고객 답장(대화)', async (i, c) => {
    const u = await M.User.findOne({ where: { email: 'client@test.planq.kr' } });
    const v = await M.Conversation.create({ business_id: WS, title: `[시험] ${tag}`, client_id: c.id, channel_type: 'customer' }); made.conv.push(v.id);
    await M.Message.create({ conversation_id: v.id, sender_id: u.id, content: '확인해 볼게요', createdAt: at('2027-03-09', 15) });
  }, 'held', 'customer_reply');
  const acc = await M.EmailAccount.findOne({ where: { business_id: WS } });
  const mail = async (c, headers, day = '2027-03-09') => { const t = await M.EmailThread.create({ business_id: WS, account_id: acc.id, subject: '[시험] 답장', client_id: c.id }); made.thread.push(t.id);
    await M.EmailMessage.create({ thread_id: t.id, business_id: WS, direction: 'inbound', message_id: `<${tag}-${Math.random()}@t>`, from_email: c.invite_email, to_emails: [], subject: '답장', body_text: '네', sent_at: at(day, 15), triage_headers: headers }); };
  const rp = await stop('고객 답장(메일)', (i, c) => mail(c, {}), 'held', 'customer_reply');
  { const c = await client(); await enable(c); const inv = await invoice(c, '2027-03-09'); await upTo(inv); await mail(c, { 'auto-submitted': 'auto-replied' }); await tick('2027-03-10', 9); ok('3 부재중 자동 답장은 멈추지 않음', to(c).length === 1); }
  await stop('[이번만 빼기]', async (i) => D.exclude(WS, (await last(i)).id, owner), 'planned');
  await stop('고객별 끄기', (i, c) => M.AutoDunningOverride.update({ mode: 'off' }, { where: { business_id: WS, scope: 'client', ref_id: c.id } }), 'canceled');
  { const c = await client(); await enable(c); const inv = await invoice(c, '2027-03-09', { card_pay_url: 'https://pay.example.com/x' }); await upTo(inv); await tick('2027-03-10', 9); ok('3 외부 카드 링크 청구서는 대상 아님', (await rows(inv)).length === 0 && to(c).length === 0); }

  // ── 4. 멈춤 풀기 ──
  { await D.resume(WS, (await last(rp.inv)).id, owner, at('2027-03-10', 11)); ok('4 [계속 보내기] 는 다시 전날 알림부터', !(await last(rp.inv)).notice_at); await tick('2027-03-10', 12); ok('4 누른 날엔 0통', to(rp.c).length === 0); await tick('2027-03-11', 9); ok('4 다음 날 1통', to(rp.c).length === 1, await last(rp.inv));
    for (const d of ['12', '15', '16']) await tick(`2027-03-${d}`, 9); ok('4 통장 대조 7일 안에는 그대로 멈춤', to(bk.c).length === 0, await last(bk.inv)); await tick('2027-03-17', 10); await tick('2027-03-18', 9); await tick('2027-03-19', 9); ok('4 7일 뒤 풀려 1통', to(bk.c).length === 1, await last(bk.inv)); }

  // ── 5. 수동 독촉 → 밀림 ──
  { const c = await client(); await enable(c); const inv = await invoice(c, '2027-03-09'); await upTo(inv);
    await require('../../services/invoiceReminderSend').markReminder(inv.id, { by: 'manual', at: at('2027-03-10', 8) }); await D.recordSent(await M.Invoice.findByPk(inv.id), [], { at: at('2027-03-10', 9, 1), actorUserId: owner });
    await tick('2027-03-10', 9); ok('5 수동 직후 자동 0통', to(c).length === 0); for (const d of ['11', '14', '15']) await tick(`2027-03-${d}`, 9); ok('5 2차는 수동 뒤 6일(3/16)', to(c).length === 0); await tick('2027-03-16', 9); ok('5 3/16 에 2차 글로', to(c).length === 1 && /다시 한 번/.test(to(c)[0].html), to(c).length); }

  // ── 6. 켜기 전에 지난 것 · 분할 · 발송 실패 · 결과 모름 ──
  { const c = await client(); const inv = await invoice(c, '2027-01-10'); await enable(c, '2027-03-10'); for (const d of ['10', '11', '12', '20']) await tick(`2027-03-${d}`, 10); ok('6 켠 날 이전에 지나간 차례는 안 보냄', to(c).length === 0 && (await rows(inv)).length === 0, await rows(inv));
    const s = await client(); await enable(s); const si = await invoice(s, '2027-02-20', { status: 'partially_paid', paid_amount: 55000 }, [{ status: 'paid', marked_at: at('2027-02-19'), due_date: '2027-02-20' }, { due_date: '2027-03-09' }]); await upTo(si); await tick('2027-03-10', 9);
    ok('6 앞 회차를 낸 분할 — 남은 회차만큼 1통', to(s).length === 1 && /55,000/.test(to(s)[0].html) && !/110,000/.test(to(s)[0].html), to(s).length);
    const x = await client(); await enable(x); const xi = await invoice(x, '2027-03-09'); await upTo(xi); global.failMail = true; await tick('2027-03-10', 9); global.failMail = false; const xr = await last(xi);
    ok('6 발송 실패 → failed · 횟수 그대로 · 담당자 알림', xr.status === 'failed' && !((await M.Invoice.findByPk(xi.id)).meta || {}).reminder_count && await notices(xi) >= 1, xr);
    const k = await client(); await enable(k); const ki = await invoice(k, '2027-03-09'); await upTo(ki); await M.DunningSend.update({ status: 'sending', claimed_at: at('2027-03-10', 9) }, { where: { invoice_id: ki.id } }); await tick('2027-03-10', 9, 30);
    ok('6 보내다 꺼졌으면 다시 안 보냄(모름)', (await rows(ki))[0].status === 'unknown' && to(k).length === 0); }

  // ── 6-2. 결제 완료 → 결제 취소(실제 API) — 사람이 다시 켜기 전에는 0통 ──
  { const jwt = require('jsonwebtoken'); const H1 = { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt.sign({ userId: owner }, process.env.JWT_SECRET, { expiresIn: '5m' })}` };
    const call = (m, path, body) => fetch(`http://127.0.0.1:${process.env.PORT || 3003}/api/invoices/${WS}/${path}`, { method: m, headers: H1, body: JSON.stringify(body || {}) }).then((r) => r.status);
    const O = require('../../services/overdue_handler');
    for (const split of [false, true]) {
      const c = await client(); await enable(c); const inv = await invoice(c, '2027-03-09', {}, split ? [{ due_date: '2027-03-09' }, { due_date: '2027-04-20' }] : undefined); await upTo(inv);
      const inst = split ? (await M.InvoiceInstallment.findAll({ where: { invoice_id: inv.id }, order: [['installment_no', 'ASC']] }))[0] : null;
      const a = split ? await call('POST', `${inv.id}/installments/${inst.id}/mark-paid`) : await call('PATCH', `${inv.id}/status`, { status: 'paid' }); await tick('2027-03-10', 9);
      const b = await call('POST', split ? `${inv.id}/installments/${inst.id}/unmark-paid` : `${inv.id}/unmark-paid`);
      for (const d of ['10', '11', '12', '16', '17', '23', '24']) await tick(`2027-03-${d}`, 10);
      ok(`6-2 ${split ? '분할 ' : ''}결제 취소 뒤 자동 0통`, a === 200 && b === 200 && to(c).length === 0 && (await rows(inv)).every((r) => r.status === 'canceled'), { a, b, n: to(c).length });
      const q = await O.handleOverdueInvoice(await M.Invoice.findByPk(inv.id), at('2027-03-24', 9)); ok(`6-2 ${split ? '분할 ' : ''}담당자에게 다시 묻는다`, q.skipped !== 'auto_dunning', q);
      await M.AutoDunningOverride.update({ mode: 'on', enabled_at: at('2027-03-22', 9) }, { where: { scope: 'invoice', ref_id: inv.id } }); await tick('2027-03-22', 10); await tick('2027-03-23', 10); ok(`6-2 ${split ? '분할 ' : ''}다시 켜면 다음 차례 1통`, to(c).length === 1, await rows(inv)); } }
  // 늦게 켠 청구서 — 기한 3/1, 3/5 에 켬 → 3/8 · 3/15 두 번뿐(지나간 1차가 뒤로 밀리지 않는다)
  { const c = await client(); const inv = await invoice(c, '2027-03-01'); await enable(c, '2027-03-05'); const on = [];
    for (let d = 5; d <= 31; d += 1) { const n = to(c).length; await tick(`2027-03-${String(d).padStart(2, '0')}`, 9); if (to(c).length > n) on.push(d); }
    ok('6-3 늦게 켠 청구서는 3/8 · 3/15 두 번', on.join() === '8,15', on); }

  // ── 7. 연체 물음과 겹치지 않기 ──
  { const c = await client(); await enable(c); const inv = await invoice(c, '2027-03-09', { status: 'overdue' }); await upTo(inv); const O = require('../../services/overdue_handler');
    if (O.handleOverdueInvoice) { const r = await O.handleOverdueInvoice(await M.Invoice.findByPk(inv.id), at('2027-03-10', 9)); ok('7 자동 독촉이 잡혀 있으면 묻지 않음', r.skipped === 'auto_dunning', r);
      const r2 = await O.handleOverdueInvoice(await M.Invoice.findByPk(sk.inv.id), at('2027-03-14', 9)); ok('7 «입금했어요» 로 멈춘 것은 다시 묻는다', !r2.skipped || r2.skipped !== 'auto_dunning', r2); } else ok('7 handleOverdueInvoice 내보냄', false); }

  // ── 8. 정기 발행 미루기 ──
  { const c = await client(); const p = await M.Project.create({ business_id: WS, name: `[시험] 정기 ${tag}`, status: 'active', billing_type: 'subscription', monthly_fee: 100000, auto_invoice_enabled: true, auto_invoice_mode: 'auto', invoice_billing_day: 1, owner_user_id: owner }); made.proj.push(p.id);
    await M.ProjectClient.create({ project_id: p.id, client_id: c.id });
    const B = require('../../services/recurring_invoice'); const r = await B.billOneProject(p, new Date('2027-03-01T00:00:00Z'), { now: at('2027-03-01', 9) });
    ok('8 3/1 발행은 3/2 오전 9시로', r.skipped === 'holiday_deferred' && new Date(r.send_at).getTime() === at('2027-03-02', 9, 0).getTime(), r);
    await Defer.runDeferralTick(at('2027-03-01', 20)); ok('8 공휴일 밤엔 청구서 없음', await M.Invoice.count({ where: { project_id: p.id } }) === 0);
    await Promise.all([Defer.runDeferralTick(at('2027-03-02', 9)), Defer.runDeferralTick(at('2027-03-02', 9))]); await new Promise((s) => setTimeout(s, 6000));
    const inv = await M.Invoice.findAll({ where: { project_id: p.id } }); inv.forEach((i) => made.inv.push(i.id)); const days = (await M.Business.findByPk(WS)).default_due_days || 14;
    ok('8 3/2 한 장 · 마감일은 3/1 기준 그대로 · 메일 1통', inv.length === 1 && ymd(inv[0].due_date) === new Date(Date.UTC(2027, 2, 1 + days)).toISOString().slice(0, 10) && to(c).length === 1, { n: inv.length, due: inv[0] && inv[0].due_date, m: to(c).length });
    await p.reload(); const r2 = await B.billOneProject(p, new Date('2027-04-01T00:00:00Z'), { now: at('2027-04-01', 9) }); if (r2.invoice_id) made.inv.push(r2.invoice_id); ok('8 다음 달은 정상 발행', !!r2.invoice_id, r2);
    await M.AutoMailSetting.update({ holiday_pause: false }, { where: { business_id: WS } }); ok('8 «쉬기» 를 끄면 미루지 않음', (await H.restNow(WS, at('2027-03-01', 9))) === null); await M.AutoMailSetting.update({ holiday_pause: true }, { where: { business_id: WS } });
    const s = await M.ClientSubscription.create({ business_id: WS, client_id: c.id, plan_name: `[시험] 구독 ${tag}`, amount: 50000, auto_mode: 'auto', start_date: '2027-03-01', next_billing_at: '2027-03-01', created_by: owner }); made.sub.push(s.id);
    const S = require('../../services/clientSubscriptionBilling'); const a = await S.billOneSubscription(s, new Date('2027-03-01T00:00:00Z'), { now: at('2027-03-01', 9) }); ok('8 고객 구독도 미룸', a.skipped === 'holiday_deferred', a);
    await Defer.runDeferralTick(at('2027-03-02', 9)); await new Promise((q) => setTimeout(q, 4000)); await s.reload(); ok('8 구독 3/2 발행 · 다음 회차 4/1', ymd(s.next_billing_at) === '2027-04-01', s.next_billing_at); }
})().catch((e) => { fail += 1; console.error('CRASH', e); }).finally(async () => {
  await new Promise((r) => setTimeout(r, 2000));
  const { Op } = require('sequelize'); const inv = [...new Set([...made.inv, ...(made.cl.length ? (await M.Invoice.findAll({ where: { client_id: made.cl }, attributes: ['id'] })).map((i) => i.id) : [])])];
  const del = (model, where) => model.destroy({ where, force: true }).catch((e) => console.warn('cleanup', model.name, e.message));
  if (inv.length) await sequelize.query('DELETE FROM invoice_status_history WHERE invoice_id IN (:inv)', { replacements: { inv } });
  for (const [m, w] of [[M.DunningSend, { invoice_id: inv }], [M.DunningHold, { invoice_id: inv }], [M.AutoDunningOverride, { scope: 'client', ref_id: made.cl }], [M.AutoDunningOverride, { scope: 'invoice', ref_id: inv }], [M.AuditLog, { action: { [Op.like]: 'invoice.%' }, target_id: inv, created_at: { [Op.gte]: t0 } }], [M.AutoMailDeferral, { kind: 'project_invoice', ref_id: made.proj }], [M.AutoMailDeferral, { kind: 'client_subscription', ref_id: made.sub }],
    [M.Notification, { business_id: WS, entity_type: 'auto_dunning', created_at: { [Op.gte]: t0 } }], [M.Notification, { entity_type: 'invoice', entity_id: inv }], [M.EmailLog, { related_entity_type: 'invoice', related_entity_id: inv }],
    [M.InvoiceItem, { invoice_id: inv }], [M.InvoiceInstallment, { invoice_id: inv }], [M.BillEvent, { entity_type: 'invoice', entity_id: inv }], [M.Message, { conversation_id: made.conv }], [M.Conversation, { id: made.conv }], [M.EmailMessage, { thread_id: made.thread }], [M.EmailThread, { id: made.thread }], [M.ClientSubscription, { id: made.sub }], [M.Invoice, { id: inv }], [M.ProjectClient, { project_id: made.proj }], [M.Project, { id: made.proj }], [M.Client, { id: made.cl }]]) if (m) await del(m, w);
  if (savedSettings) await M.AutoMailSetting.upsert(savedSettings); else await M.AutoMailSetting.destroy({ where: { business_id: WS } });
  console.log(`\n${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail} · 가짜 수신함 ${mails.length}통`);
  await sequelize.close(); process.exit(fail ? 1 : 0);
});
