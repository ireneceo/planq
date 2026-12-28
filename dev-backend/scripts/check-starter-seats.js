// Starter 멤버 추가(D115 · docs/STARTER_TEAM_DESIGN.md) — 검산 표를 실제 HTTP + 결제 확정으로 돌린다. 개발 DB 전용(1회용 워크스페이스).
//   실행: cd dev-backend && node scripts/check-starter-seats.js
//   기대값은 손으로 적은 금액이다 — config 에서 읽지 않는다(설정이 틀리면 여기서 빨갛게 된다).
const M = require('../models'); const { sequelize } = require('../config/database');
const { withTempBiz } = require('./lib/tempBiz'); const { generateAccessToken } = require('../services/authTokens');
const plan = require('../services/plan'); const billing = require('../services/billing'); const PLANS = require('../config/plans');
require('../services/platformNotify').notifyPlatformAdmins = async () => null;
const API = process.env.CHECK_API || 'http://127.0.0.1:3003';
let fail = 0; let count = 0;
const ok = (c, m) => { count += 1; if (!c) fail += 1; console.log(c ? '  ✓' : '  ✗', m); };
const eq = (got, want, m) => ok(JSON.stringify(got) === JSON.stringify(want), `${m} — ${JSON.stringify(got)}${JSON.stringify(got) === JSON.stringify(want) ? '' : ` ≠ 기대 ${JSON.stringify(want)}`}`);
const DAY = 864e5; const q = async (s, r = []) => (await sequelize.query(s, { replacements: r }))[0];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  await withTempBiz(async (make, { owner, stamp }) => {
    const users = await Promise.all(['member1@test.planq.kr', 'member2@test.planq.kr', 'client@test.planq.kr', 'admin@test.planq.kr'].map((email) => M.User.findOne({ where: { email } })));
    const [m1, m2, m3, admin] = users;
    const tk = (u) => ({ Authorization: `Bearer ${generateAccessToken(u)}`, 'Content-Type': 'application/json' });
    const H = tk(owner); const A = tk(admin);
    const call = async (h, method, path, body) => {
      for (let i = 0; ; i += 1) {
        const r = await fetch(`${API}${path}`, { method, headers: h, body: body && JSON.stringify(body) });
        if (r.status === 429 && i < 4) { await wait(16000); continue; }
        const j = await r.json().catch(() => ({})); return { s: r.status, m: j.message, code: j.code, d: j.data, raw: j };
      }
    };
    const P = (b, m, p, body, h = H) => call(h, m, `/api/plan/${b.id}${p}`, body);
    const seat = (b, u) => M.BusinessMember.create({ business_id: b.id, user_id: u.id, role: 'member' });
    const seats = async (b, n) => { for (const u of [m1, m2, m3].slice(0, n - 1)) await seat(b, u); };
    const sub = (b, code, { cycle = 'monthly', left = 30, status = 'active', price, currency = 'KRW' } = {}) => M.Subscription.create({
      business_id: b.id, plan_code: code, cycle, status, price: price ?? billing.getPlanPrice(code, cycle, currency), currency, bonus_months: 0,
      started_at: new Date(Date.now() - 20 * DAY), current_period_start: new Date(Date.now() - 1 * DAY), current_period_end: new Date(Date.now() + left * DAY - 36e5), next_billing_at: new Date(Date.now() + left * DAY - 36e5),
    });
    const biz = async (b) => (await M.Business.findByPk(b.id)).get({ plain: true });
    const lim = async (b) => { plan.invalidateBusinessCache(b.id); const l = await plan.getEffectiveLimits(b.id); return [l.members_max, l.cue_actions_monthly, l.qnote_minutes_monthly]; };
    const pay = (id) => billing.markPaymentPaid({ paymentId: id, markedByUserId: owner.id, source: 'manual' });
    const renew = async (code, attrs, opt = {}) => { const b = await make({ plan: code, subscription_status: 'past_due', ...attrs }); if (opt.seats) await seats(b, opt.seats); const s = await sub(b, code, { status: 'past_due', left: -2, ...opt }); return { b, s, r: await billing.ensureRenewalPayment(s) }; };
    const amt = async (code, attrs, opt) => Number((await renew(code, attrs, opt)).r.payment.amount);
    const reqAddon = (b, n, h) => P(b, 'POST', '/addons/request', { addon_code: 'member', quantity: n }, h);
    const quote = (b, n) => P(b, 'GET', `/addons/quote?addon_code=member&quantity=${n}`);

    console.log('— 갱신 금액');
    eq([await amt('starter', {}), await amt('starter', { addon_members: 1 }), await amt('starter', { addon_members: 2 })], [9900, 16800, 23700], 'Starter 월 0·1·2명');
    eq([await amt('starter', {}, { cycle: 'yearly' }), await amt('starter', { addon_members: 1 }, { cycle: 'yearly' }), await amt('starter', { addon_members: 2 }, { cycle: 'yearly' })], [99000, 181800, 264600], 'Starter 연');
    eq([await amt('starter', { billing_country: 'US' }, { currency: 'USD' }), await amt('starter', { addon_members: 1, billing_country: 'US' }, { currency: 'USD' }), await amt('starter', { addon_members: 2, billing_country: 'US' }, { currency: 'USD' })], [9, 16, 23], '달러 월');
    eq([await amt('starter', { addon_members: 1, billing_country: 'US' }, { currency: 'USD', cycle: 'yearly' }), await amt('starter', { addon_members: 2, billing_country: 'US' }, { currency: 'USD', cycle: 'yearly' })], [174, 258], '달러 연');
    eq([await amt('basic', { addon_members: 1 }), await amt('pro', { addon_members: 1 })], [43900, 82900], 'Basic +1 4,900 · Pro +1 3,900');
    eq([await amt('basic', { addon_members: 5 }), await amt('pro', { addon_members: 5 }), await amt('pro', { addon_members: 15 }), await amt('basic', { addon_members: 20 }), await amt('pro', { addon_members: 16 }), await amt('basic', { addon_members: 21 })], [63500, 98500, 137500, 137000, 141400, 141900], 'Basic 10명 · Pro 15명 · 25명·26명 견줌');
    eq([await amt('pro', { addon_members: 1 }, { cycle: 'yearly' }), await amt('pro', { addon_members: 3, billing_country: 'US' }, { currency: 'USD' }), await amt('basic', { addon_members: 3, billing_country: 'US' }, { currency: 'USD' })], [836800, 91, 54], 'Pro 연 +1 · 달러 Pro·Basic +3');
    eq(await amt('starter', { addon_members: 2, referral_discount_until: new Date(Date.now() + 60 * DAY) }), 21720, '추천 20%(플랜 값에만)');

    console.log('— 추가 신청');
    const a = await make({ plan: 'starter' }); await sub(a, 'starter', { left: 15 });
    eq(await lim(a), [1, 300, 180], '혼자 한도(멤버·Cue·녹음)');
    const cat = (await P(a, 'GET', '/addons')).d.catalog.find((x) => x.code === 'member');
    eq([cat.price_monthly, cat.max_units, cat.remaining_units, cat.ai_per_unit], [{ KRW: 6900, USD: 7 }, 2, 2, { cue_actions_monthly: 150, qnote_minutes_monthly: 60 }], '추가 구매 화면 값');
    const qa = (await quote(a, 1)).d; eq([qa.charge_amount, qa.monthly_amount], [3450, 6900], '15일 남음 1명 미리보기');
    const ra = await reqAddon(a, 1); eq([ra.s, ra.d && ra.d.charge_amount, await lim(a)], [200, 3450, [2, 450, 240]], '신청 → 청구·한도');
    const c = await make({ plan: 'starter' }); await sub(c, 'starter', { left: 30 });
    const rc = await reqAddon(c, 2); eq([rc.s, rc.d && rc.d.charge_amount, await lim(c)], [200, 13800, [3, 600, 300]], '30일 남음 2명');
    await wait(10500); const c3 = await reqAddon(c, 1); eq([c3.s, c3.m, c3.raw.data], [409, 'addon_max_exceeded', { max: 2, current: 2 }], '2명 보유 + 1 거절');
    eq([(await quote(c, 1)).s, (await P(c, 'GET', '/addons')).d.catalog.find((x) => x.code === 'member').remaining_units], [409, 0], '미리보기도 거절 · 남은 수 0');
    const a2 = await reqAddon(a, 2); eq([a2.s, a2.m], [409, 'addon_max_exceeded'], '1명 보유 + 2 거절');
    const y = await make({ plan: 'starter' }); await sub(y, 'starter', { cycle: 'yearly', left: 200 });
    eq((await quote(y, 1)).d.charge_amount, 46000, '연 결제 200일 남음 1명');
    const adm = await make({ plan: 'starter' });
    const ap = await call(A, 'PUT', `/api/admin/businesses/${adm.id}/addons`, { code: 'member', units: 3 }); eq([ap.s, ap.m, (await biz(adm)).addon_members], [400, 'addon_max_exceeded', 0], '관리자 +3 거절');
    const tr = await make({ plan: 'starter', subscription_status: 'trialing', trial_ends_at: new Date(Date.now() + 9 * DAY) });
    const rt = await reqAddon(tr, 1); eq([rt.s, rt.m, await lim(tr)], [400, 'addon_trial_blocked', [1, 150, 60]], '체험 중 거절 · 체험 한도 그대로');

    console.log('— 초대·수락·해지');
    const mail = (n) => `check-${stamp}-${n}@test.planq.kr`;
    const inv = await call(H, 'POST', `/api/businesses/${a.id}/members/invite`, { email: mail(1) });
    const row = await M.BusinessMember.findOne({ where: { business_id: a.id, invite_email: mail(1) } });
    const acc = row && await call(tk(m1), 'POST', `/api/invites/${row.invite_token}/accept`);
    eq([inv.s, acc && acc.s], [201, 200], '1명 추가 뒤 초대 → 수락');
    const inv2 = await call(H, 'POST', `/api/businesses/${a.id}/members/invite`, { email: mail(2) }); eq([inv2.s, inv2.raw.code || inv2.m], [422, 'members_quota_exceeded'], '둘째 초대 거절(2/2)');
    const k = await make({ plan: 'starter', addon_members: 2 }); await seats(k, 3); await sub(k, 'starter');
    const pk = await billing.createPendingSubscription({ businessId: k.id, planCode: 'starter', cycle: 'monthly', userId: owner.id, currency: 'KRW' });
    eq(Number(pk.payment.amount), 23700, '같은 요금제 미결제 청구');
    const d1 = await P(k, 'DELETE', '/addons/member', { quantity: 1 }); eq([d1.s, d1.m], [409, 'members_in_use'], '3명 쓰는 중 해지 거절');
    await M.BusinessMember.update({ removed_at: new Date() }, { where: { business_id: k.id, user_id: m2.id } });
    const d2 = await P(k, 'DELETE', '/addons/member', { quantity: 1 });
    eq([d2.s, await lim(k), Number((await M.Payment.findByPk(pk.payment.id)).amount)], [200, [2, 450, 240], 16800], '내보낸 뒤 해지 → 한도·미결제 청구');

    console.log('— 요금제 올리기');
    const up = async (to, attrs = {}, cycle = 'monthly') => { const b = await make({ plan: 'starter', addon_members: 2, ...attrs }); await seats(b, 3); await sub(b, 'starter'); const r = await P(b, 'POST', '/checkout', { plan_code: to, cycle }); return { b, r }; };
    const u1 = await up('basic'); eq([u1.r.s, Number(u1.r.d.amount), await lim(u1.b)], [200, 39000, [3, 600, 300]], 'Starter+2 → Basic 청구 · 입금 전 한도 그대로');
    const mv = await P(u1.b, 'DELETE', '/addons/member', { quantity: 1 }); eq(mv.m, 'members_in_use', '쓰는 중이라 해지 거절');
    const one = await make({ plan: 'starter' }); await sub(one, 'starter'); await P(one, 'POST', '/checkout', { plan_code: 'basic', cycle: 'monthly' });
    const pend = await reqAddon(one, 1); eq([pend.s, pend.m], [409, 'plan_change_pending'], 'Basic 청구가 결제 전이면 멤버 추가 거절');
    const cp = async () => (await P(one, 'GET', '/status')).d.pending_payment; eq((await cp()).cancelable, true, '바꾸려다 만 청구 → 취소 가능 표시');
    eq((await P(one, 'POST', '/change/cancel', {}, tk(m1))).s, 403, '남은 취소 못 함');
    const cc = await P(one, 'POST', '/change/cancel'); await wait(300); const again = await P(one, 'POST', '/change/cancel');
    const added = await reqAddon(one, 1); eq([cc.s, await cp(), again.s, added.s, added.d && added.d.charge_amount, (await biz(one)).plan], [200, null, 409, 200, 6900, 'starter'], '취소 → 청구 없음 · 두 번째 409 · 멤버 추가 됨 · 요금제 그대로');
    const nb = await up('basic'); await M.Payment.update({ notify_paid_at: new Date() }, { where: { id: nb.r.d.payment_id } });
    eq([(await P(nb.b, 'POST', '/change/cancel')).s, (await M.Payment.findByPk(nb.r.d.payment_id)).status], [409, 'pending'], '입금 통보한 청구는 취소 안 됨');
    const kn = await make({ plan: 'starter' }); await sub(kn, 'starter', { status: 'past_due', left: -2 }); await billing.ensureRenewalPayment(await M.Subscription.findOne({ where: { business_id: kn.id } }));
    eq([(await P(kn, 'POST', '/change/cancel')).s, (await P(kn, 'GET', '/status')).d.pending_payment.cancelable], [409, false], '갱신 청구는 취소 안 됨');
    await pay(u1.r.d.payment_id); const ub = await biz(u1.b); eq([ub.plan, ub.addon_members, await lim(u1.b)], ['basic', 0, [5, 1500, 900]], '입금 → Basic');
    eq(Number((await up('basic', { addon_clients: 10 })).r.d.amount), 41900, '+ 고객 10');
    eq([Number((await up('pro')).r.d.amount), Number((await up('basic', {}, 'yearly')).r.d.amount)], [79000, 390000], 'Pro 월 · Basic 연');
    const pvu = (await P(one, 'GET', '/change/preview?to_plan=basic')).d; eq([pvu.monthly_total, pvu.no_carryover], [39000, true], '올리기 미리보기');

    console.log('— Basic ↔ Pro (D116)');
    const guests = async (b, n) => { for (let i = 0; i < n; i += 1) await M.BusinessMember.create({ business_id: b.id, user_id: null, role: 'member', invite_email: mail(`g${b.id}-${i}`), invite_token: `chk${stamp}${b.id}x${i}`, invited_at: new Date(), invite_expires_at: new Date(Date.now() + 5 * DAY) }); };
    const team = async (code, n, addon, left = 15) => { const b = await make({ plan: code, addon_members: addon }); await guests(b, n - 1); const s = await sub(b, code, { left }); return { b, s }; };
    for (const [n, addon, want, units] of [[10, 5, 79000, 0], [13, 8, 90700, 3]]) {
      const x = await team('basic', n, addon); const pv2 = (await P(x.b, 'GET', '/change/preview?to_plan=pro')).d;
      const r = await P(x.b, 'POST', '/checkout', { plan_code: 'pro', cycle: 'monthly' }); const add = await reqAddon(x.b, 1);
      eq([pv2.members_used, pv2.monthly_total, pv2.released_member_units, pv2.no_carryover, Number(r.d && r.d.amount), add.s, add.m], [n, want, addon - units, true, want, 409, 'plan_change_pending'], `Basic ${n}명 → Pro 미리보기·청구 · 그동안 추가 거절`);
      if (n === 10) { eq((await P(x.b, 'POST', '/change/cancel')).s, 200, '바꾸지 않기'); const again2 = await reqAddon(x.b, 1); eq([again2.s, again2.d && again2.d.charge_amount], [200, 2450], '그 뒤 Basic 단가로 추가(15일)'); await M.Business.update({ addon_members: 5 }, { where: { id: x.b.id } }); const r2 = await P(x.b, 'POST', '/checkout', { plan_code: 'pro', cycle: 'monthly' }); r.d = r2.d; }
      await pay(r.d.payment_id); const z = await biz(x.b); eq([z.plan, z.addon_members, (await lim(x.b))[0]], ['pro', units, 10 + units], '입금 → 추가 인원·한도');
    }
    const pd = await team('pro', 12, 2, 3); const ppv = (await P(pd.b, 'GET', '/change/preview?to_plan=basic')).d;
    eq([ppv.member_units, ppv.unit_price, ppv.monthly_total, ppv.released_member_units, ppv.no_carryover], [7, 4900, 73300, 0, false], 'Pro 12명 → Basic 미리보기');
    eq((await P(pd.b, 'POST', '/change', { to_plan: 'basic' })).s, 200, '예약');
    const pdr = await billing.ensureRenewalPayment(await M.Subscription.findByPk(pd.s.id)); await pay(pdr.payment.id); const pdb = await biz(pd.b);
    eq([Number(pdr.payment.amount), pdb.plan, pdb.addon_members, (await lim(pd.b))[0]], [73300, 'basic', 7, 12], '갱신 입금 → Basic 12명');
    const lateIn = async (b, n) => { for (let i = 0; i < n; i += 1) await M.BusinessMember.create({ business_id: b.id, user_id: null, role: 'member', invite_email: mail(`late${b.id}-${i}`), invite_token: `lt${stamp}${b.id}x${i}`, invited_at: new Date(), invite_expires_at: new Date(Date.now() + 5 * DAY) }); };
    const nextBill = async (b, code) => { const s = await M.Subscription.findOne({ where: { business_id: b.id, plan_code: code, status: 'active' } }); await s.update({ status: 'past_due', current_period_start: new Date(Date.now() - 32 * DAY), current_period_end: new Date(Date.now() - 2 * DAY) }); return Number((await billing.ensureRenewalPayment(s)).payment.amount); };
    const la = await team('basic', 11, 10); const lr = await P(la.b, 'POST', '/checkout', { plan_code: 'pro', cycle: 'monthly' }); await lateIn(la.b, 4); await pay(lr.d.payment_id);
    eq([Number(lr.d.amount), (await biz(la.b)).addon_members, (await lim(la.b))[0], await nextBill(la.b, 'pro')], [82900, 5, 15, 98500], 'Basic 11명 → Pro 청구 뒤 4명 초대 → 정원 15 · 다음 갱신 98,500');
    const ld = await team('pro', 7, 0, 3); await P(ld.b, 'POST', '/change', { to_plan: 'basic' }); const lp = await billing.ensureRenewalPayment(await M.Subscription.findByPk(ld.s.id)); await lateIn(ld.b, 3); await pay(lp.payment.id);
    eq([Number(lp.payment.amount), (await biz(ld.b)).addon_members, (await lim(ld.b))[0], await nextBill(ld.b, 'basic')], [48800, 5, 10, 63500], 'Pro 7명 → Basic 청구 뒤 3명 초대 → 정원 10 · 다음 갱신 63,500');
    const pa = await team('pro', 3, 0); const q2 = await quote(pa.b, 2); eq([q2.d.charge_amount, q2.d.monthly_amount], [3900, 7800], 'Pro 15일 남음 2명 일할');
    const pc = (await P(pa.b, 'GET', '/addons')).d.catalog.find((e) => e.code === 'member'); eq([pc.price_monthly, pc.max_units], [{ KRW: 3900, USD: 4 }, null], 'Pro 추가 구매 화면 값');
    const cu = await team('pro', 3, 3); const cup = await billing.createPendingSubscription({ businessId: cu.b.id, planCode: 'pro', cycle: 'monthly', userId: owner.id, currency: 'KRW' });
    const c1 = Number(cup.payment.amount); await P(cu.b, 'DELETE', '/addons/member', { quantity: 1 }); eq([c1, Number((await M.Payment.findByPk(cup.payment.id)).amount)], [90700, 86800], '같은 요금제 청구 · 1명 해지');
    const pub = (await call(H, 'GET', '/api/plan/catalog')).d; eq(pub.map((e) => e.extra_member && [e.extra_member.price_monthly.KRW, e.extra_member.max_units]), [null, [6900, 2], [4900, null], [3900, null], null], '요금제 비교표 단가');
    const ab = await team('pro', 12, 2); const abr = await call(A, 'PUT', `/api/admin/businesses/${ab.b.id}/plan`, { to_plan: 'basic' }); eq([abr.s, (await biz(ab.b)).addon_members], [200, 7], '관리자 Pro → Basic');

    console.log('— 요금제 내리기');
    const down = async (n) => { const b = await make({ plan: 'basic' }); await seats(b, n); const s = await sub(b, 'basic', { left: 3 }); return { b, s }; };
    const g = await down(3); const pv = (await P(g.b, 'GET', '/change/preview?to_plan=starter')).d;
    eq([pv.members_used, pv.member_units, pv.unit_price, pv.monthly_total, pv.yearly_total, pv.blocked], [3, 2, 6900, 23700, 264600, false], 'Basic 3명 → Starter 미리보기');
    eq((await P(g.b, 'POST', '/change', { to_plan: 'starter' })).s, 200, '예약');
    const gr = await billing.ensureRenewalPayment(await M.Subscription.findByPk(g.s.id)); await pay(gr.payment.id);
    const gb = await biz(g.b); eq([Number(gr.payment.amount), gb.plan, gb.addon_members, await lim(g.b)], [23700, 'starter', 2, [3, 600, 300]], '갱신 입금 → Starter 3명');
    for (const [n, want] of [[2, 16800], [1, 9900]]) { const x = await down(n); await P(x.b, 'POST', '/change', { to_plan: 'starter' }); eq(Number((await billing.ensureRenewalPayment(await M.Subscription.findByPk(x.s.id))).payment.amount), want, `Basic ${n}명 → Starter`); }
    const h = await down(4); const ch = await P(h.b, 'POST', '/change', { to_plan: 'starter' }); eq([ch.s, ch.m, ch.d.exceeds[0]], [409, 'over_limit', { key: 'members', used: 4, limit: 3 }], '4명 예약 거절');
    const hp = (await P(h.b, 'GET', '/change/preview?to_plan=starter')).d; eq([hp.blocked, hp.monthly_total], [true, null], '4명 미리보기 막힘');
    const hc = await P(h.b, 'POST', '/checkout', { plan_code: 'starter', cycle: 'monthly' }); eq([hc.s, hc.m], [409, 'over_limit'], '4명 Starter 결제 거절');
    const w = await down(3); await P(w.b, 'POST', '/change', { to_plan: 'starter' }); await seat(w.b, m3);
    const wr = await billing.ensureRenewalPayment(await M.Subscription.findByPk(w.s.id)); await billing.ensureRenewalPayment(await M.Subscription.findByPk(w.s.id)); await wait(1500);
    const nt = await q("SELECT COUNT(*) n FROM notifications WHERE business_id = ? AND entity_type = 'plan_downgrade_canceled'", [w.b.id]).catch((e) => [{ n: e.message }]);
    const au = await q("SELECT COUNT(*) n FROM audit_logs WHERE business_id = ? AND action = 'plan.downgrade_canceled_over_limit'", [w.b.id]);
    eq([Number(wr.payment.amount), (await biz(w.b)).scheduled_plan, Number(nt[0].n), Number(au[0].n)], [39000, null, 1, 1], '예약 뒤 4명 → 예약 지움·Basic 금액·알림 1·감사 1');
    const fr = await make({ plan: 'starter', addon_members: 2 }); await sub(fr, 'starter'); await billing.downgradeToFree({ businessId: fr.id, userId: owner.id });
    const fb = await biz(fr); eq([fb.plan, fb.addon_members, await lim(fr)], ['free', 0, [1, 30, 60]], '미결제 무료 전환');

    const aput = (b, to) => call(A, 'PUT', `/api/admin/businesses/${b.id}/plan`, { to_plan: to });
    const ad = await make({ plan: 'starter', addon_members: 2 }); await sub(ad, 'starter'); const ad1 = await aput(ad, 'basic'); const adb = await biz(ad);
    const ae = await down(3); const ad2 = await aput(ae.b, 'starter'); const aeb = await biz(ae.b);
    eq([ad1.s, adb.plan, adb.addon_members, ad2.s, aeb.plan, aeb.addon_members], [200, 'basic', 0, 200, 'starter', 2], '관리자 변경 — Starter 를 떠나면 0 · Starter 로 가면 쓰는 자리만큼');
    eq([(await P(ae.b, 'GET', '/change/preview?to_plan=basic', null, tk(m1))).s, (await P(ad, 'GET', '/change/preview?to_plan=basic', null, tk(m1))).s, (await reqAddon(ae.b, 1, tk(m1))).s], [403, 403, 403], '멤버·남의 워크스페이스는 미리보기·신청 403');
    const race = await make({ plan: 'starter' }); await sub(race, 'starter'); const rr = await Promise.all([1, 2, 3].map(() => reqAddon(race, 1)));
    eq([rr.filter((x) => x.s === 200).length, (await biz(race)).addon_members], [1, 1], '동시에 세 번 눌러도 한 번');
    const net = require('../services/marginAlert').monthlyNetUsd({ plan_code: 'starter', cycle: 'monthly', currency: 'KRW', price: 9900 }, { admin_discount_type: null, plan: 'starter', addon_members: 2 });
    eq(net.toFixed(2), '15.39', '원가 경보 순수입(달러)');

    console.log('— 체험 → 첫 결제');
    const t3 = await make({ plan: 'basic', subscription_status: 'trialing', trial_ends_at: new Date(Date.now() + 5 * DAY) }); await seats(t3, 3);
    const ts = await P(t3, 'POST', '/checkout', { plan_code: 'starter', cycle: 'monthly' }); eq([ts.s, Number(ts.d && ts.d.amount)], [200, 23700], '팀 체험 3명 → Starter 첫 결제');
    const lines = billing.buildRenewalLines({ plan_code: 'starter', cycle: 'monthly', currency: 'KRW', price: 9900 }, { plan: 'basic', admin_discount_type: null }, { memberSeatsUsed: 3, surveyOffer: { pct: 20, expires_at: new Date().toISOString() } });
    console.log('    설문 줄:', JSON.stringify(lines));
    eq(lines.reduce((s, l) => s + Number(l.amount), 0), 21720, '설문 20% 는 플랜 값에만');
    await pay(ts.d.payment_id); eq([(await biz(t3)).addon_members, (await biz(t3)).plan], [2, 'starter'], '확정 → 추가 인원 2');

    console.log('— 프로젝트·대화방 수');
    const conv = (b, n, x = {}) => M.Conversation.bulkCreate(Array.from({ length: n }, (_, i) => ({ business_id: b.id, title: `c${i}`, status: 'active', ...x })));
    const proj = (b, n, x = {}) => M.Project.bulkCreate(Array.from({ length: n }, (_, i) => ({ business_id: b.id, name: `p${i}`, status: 'active', owner_user_id: owner.id, ...x })));
    const newConv = (b) => call(H, 'POST', `/api/conversations/${b.id}`, { title: '[check]' }); const newProj = (b) => call(H, 'POST', '/api/projects', { business_id: b.id, name: '[check]' });
    const s = await make({ plan: 'starter' }); await proj(s, 10); await conv(s, 20);
    const np = await newProj(s); const nc = await newConv(s); ok(np.s < 300 && nc.s < 300, `Starter 11번째 프로젝트 ${np.s} · 21번째 대화방 ${nc.s}`);
    const f = await make({ plan: 'free' }); await conv(f, 4); await conv(f, 10, { status: 'archived', archived_at: new Date() });
    const f1 = await newConv(f); ok(f1.s < 300, `무료 진행 4 + 보관 10 → 새 대화 ${f1.s}`);
    const f2 = await newConv(f); eq(f2.s, 403, '진행 5 → 새 대화 거절');
    const old = await M.Conversation.findOne({ where: { business_id: f.id, status: 'archived' } });
    const un = await call(H, 'POST', `/api/conversations/${f.id}/${old.id}/unarchive`); await old.reload(); eq([un.s, old.status], [403, 'archived'], '보관 풀기 거절');
    eq((await plan.getUsage(f.id)).conversations, 5, '사용량 표시도 진행 중만');
    const cust = await M.Client.create({ business_id: f.id, user_id: m3.id, display_name: '[check] 고객', status: 'active' });
    await old.update({ client_id: cust.id }); await M.ConversationParticipant.create({ conversation_id: old.id, user_id: m3.id, role: 'client' });
    const cm = await call(tk(m3), 'POST', `/api/conversations/${f.id}/${old.id}/messages`, { content: '시험' }); await old.reload();
    plan.invalidateBusinessCache(f.id); eq([cm.s < 300, old.status, (await plan.getUsage(f.id)).conversations], [true, 'active', 6], `고객이 쓰면 한도와 상관없이 다시 열린다(${cm.s} ${cm.m || ''})`);
    const fp = await make({ plan: 'free' }); await proj(fp, 2); const [closed] = await proj(fp, 1, { status: 'closed' });
    const cl = await M.Project.findOne({ where: { business_id: fp.id, status: 'closed' } });
    const ro = await call(H, 'PUT', `/api/projects/${cl.id}`, { status: 'active' }); await cl.reload(); eq([ro.s, ro.raw.code || ro.m, cl.status], [422, 'projects_quota_exceeded', 'closed'], '끝난 프로젝트 다시 열기 거절'); void closed;

    console.log('— 양성 대조: plan_terms 를 지우면 뒤집히는가');
    const keep = PLANS.ADDONS.member.plan_terms; delete PLANS.ADDONS.member.plan_terms;
    const bad = [await amt('starter', { addon_members: 2 }).catch((e) => e.message), PLANS.addonMaxUnits(PLANS.ADDONS.member, 'starter'), PLANS.memberSeatAi('starter', 1).cue];
    PLANS.ADDONS.member.plan_terms = keep; ok(bad[0] !== 23700 && bad[1] !== 2 && bad[2] !== 150, `지우면 ${JSON.stringify(bad)}`);
  });
  console.log(fail ? `FAIL ${fail}/${count}` : `PASS ${count}`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
