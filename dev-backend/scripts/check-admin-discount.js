// 관리자 할인·추가 옵션(D122·D123 · docs/ADMIN_DISCOUNT_OPTIONS_DESIGN.md §4) — 검산 표를 실제 HTTP + 청구 생성·결제 확정으로 돌린다. 개발 DB 전용(1회용 워크스페이스).
//   실행: cd dev-backend && node scripts/check-admin-discount.js     기대 금액은 손으로 적었다 — config 에서 읽지 않는다.
const M = require('../models'); const { withTempBiz } = require('./lib/tempBiz'); const { generateAccessToken } = require('../services/authTokens');
const plan = require('../services/plan'); const billing = require('../services/billing'); const disc = require('../services/adminDiscount');
require('../services/platformNotify').notifyPlatformAdmins = async () => null;
const API = process.env.CHECK_API || 'http://127.0.0.1:3003';
let fail = 0; let count = 0;
const eq = (got, want, m) => { const ok = JSON.stringify(got) === JSON.stringify(want); count += 1; if (!ok) fail += 1; console.log(ok ? '  ✓' : '  ✗', `${m} — ${JSON.stringify(got)}${ok ? '' : ` ≠ 기대 ${JSON.stringify(want)}`}`); };
const DAY = 864e5; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (v, until = null) => ({ admin_discount_type: 'percent', admin_discount_value: v, admin_discount_until: until });
const won = (v, c = 'KRW') => ({ admin_discount_type: 'amount', admin_discount_value: v, admin_discount_currency: c });
const day = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);

(async () => {
  await withTempBiz(async (make, { owner }) => {
    const users = await Promise.all(['member1@test.planq.kr', 'member2@test.planq.kr', 'client@test.planq.kr', 'admin@test.planq.kr'].map((email) => M.User.findOne({ where: { email } })));
    const tk = (u) => ({ Authorization: `Bearer ${generateAccessToken(u)}`, 'Content-Type': 'application/json' });
    const H = tk(owner); const A = tk(users[3]);
    const call = async (h, method, path, body) => {
      for (let i = 0; ; i += 1) {
        const r = await fetch(`${API}${path}`, { method, headers: h, body: body && JSON.stringify(body) });
        if (r.status === 429 && i < 4) { await wait(16000); continue; }
        const j = await r.json().catch(() => ({})); return { s: r.status, m: j.message, d: j.data };
      }
    };
    const adm = (b, method, p, body) => call(A, method, `/api/admin/businesses/${b.id}${p}`, body);
    const sub = (b, code, { cycle = 'monthly', left = -2, status = 'past_due', currency = 'KRW' } = {}) => M.Subscription.create({
      business_id: b.id, plan_code: code, cycle, status, price: billing.getPlanPrice(code, cycle, currency), currency, bonus_months: 0,
      started_at: new Date(Date.now() - 20 * DAY), current_period_start: new Date(Date.now() - DAY), current_period_end: new Date(Date.now() + left * DAY), next_billing_at: new Date(Date.now() + left * DAY),
    });
    const renew = async (code, attrs, opt) => { const b = await make({ plan: code, subscription_status: 'past_due', ...attrs }); const s = await sub(b, code, opt); return { b, s, p: (await billing.ensureRenewalPayment(s)).payment }; };
    const amt = async (...a) => Number((await renew(...a)).p.amount);
    const payOf = async (id) => Number((await M.Payment.findByPk(id)).amount);
    const usd = { currency: 'USD' }; const US = { billing_country: 'US' };

    console.log('— 갱신 청구 금액(실제 청구서)');
    const ref = { referral_discount_until: new Date(Date.now() + 60 * DAY) };
    for (const [name, args, want] of [
      ['1 Basic 월 20%', ['basic', pct(20)], 31200],
      ['2 +멤버2+고객10 20%', ['basic', { addon_members: 2, addon_clients: 10, ...pct(20) }], 41360],
      ['3 Basic 연+멤버2 15%', ['basic', { addon_members: 2, ...pct(15) }, { cycle: 'yearly' }], 431460],
      ['4 Pro 월 USD 15%', ['pro', { ...US, ...pct(15) }, usd], 67.15],
      ['5 Basic 월 USD+멤버1 33%', ['basic', { ...US, addon_members: 1, ...pct(33) }, usd], 29.48],
      ['6 월 9,000원', ['basic', won(9000)], 30000],
      ['6 월 9,000원 연 결제', ['basic', won(9000), { cycle: 'yearly' }], 282000],
      ['7 Pro 연 USD 월 $10', ['pro', { ...US, ...won(10, 'USD') }, { ...usd, cycle: 'yearly' }], 670],
      ['7 통화 다르면 할인 없음', ['pro', { ...US, ...won(9000) }, usd], 79],
      ['8 무료 좌석(멤버2 − 9,800)', ['basic', { addon_members: 2, ...won(9800) }], 39000],
      ['9 90% 상한', ['starter', won(20000)], 990],
      ['10 90%', ['basic', pct(90)], 3900],
      ['11 추천 20% > 관리자 10%', ['basic', { addon_members: 2, ...ref, ...pct(10) }], 41000],
      ['12 관리자 20% > 추천', ['basic', { addon_members: 2, ...ref, ...pct(20) }], 39040],
      ['13 동액이면 하나만', ['basic', { ...ref, ...pct(20) }], 31200],
      ['대조군 할인 없음', ['basic', {}], 39000],
      ['16 종료일 지남', ['basic', pct(20, new Date(Date.now() - 1000))], 39000],
      ['16 종료일 전', ['basic', pct(20, new Date(Date.now() + 60000))], 31200],
    ]) eq(await amt(...args), want, name);
    const sv = (v) => billing.buildRenewalLines({ plan_code: 'basic', cycle: 'yearly', currency: 'KRW', price: null }, { plan: 'basic', admin_discount_until: null, ...pct(v) }, { surveyOffer: { pct: 20, expires_at: new Date().toISOString() } }).reduce((a, l) => a + l.amount, 0);
    eq([sv(5), sv(1)], [370500, 382200], '14 설문 할인과 큰 쪽');
    let threw = null; try { billing.buildRenewalLines({ plan_code: 'basic', cycle: 'monthly', price: null }, { plan: 'basic' }); } catch (e) { threw = e.message; }
    eq(threw, 'admin_discount_attrs_required', '칸을 안 읽은 호출은 던진다');

    console.log('— 관리자 할인 문');
    const a = await renew('basic', {});
    let r = await adm(a.b, 'POST', '/billing-preview', { discount: { type: 'percent', value: 20, until: null } });
    eq([r.s, r.d.recurring.amount, r.d.pending.amount, r.d.pending.amount_after, r.d.discount, await payOf(a.p.id)], [200, 31200, 39000, 31200, null, 39000], '미리보기는 저장하지 않는다');
    r = await adm(a.b, 'PUT', '/discount', { type: 'percent', value: 20, until: day(30), note: '비밀메모' });
    eq([r.s, r.d.pending, await payOf(a.p.id)], [200, { amount: 31200, frozen: false }, 31200], '저장 → 미결제 청구 바로 반영');
    const g = await adm(a.b, 'GET', '/billing-preview');
    eq([g.d.discount.note, new Date(g.d.discount.until).toISOString().slice(11, 19)], ['비밀메모', '14:59:59'], '종료일 = 서울 그 날 끝');
    const mine = await call(H, 'GET', `/api/businesses/${a.b.id}`); eq([mine.s, JSON.stringify(mine.d).includes('비밀메모')], [200, false], '메모는 고객 응답에 없다');
    const st = await call(H, 'GET', `/api/plan/${a.b.id}/status`);
    eq([st.d.recurring_charge.amount, st.d.recurring_charge.line_items.map((l) => l.kind), st.d.pending_payment.line_items.at(-1).amount], [31200, ['plan', 'admin_discount'], -7800], '고객 화면 내역에 할인 줄');
    await M.Business.update({ admin_discount_until: new Date(Date.now() - DAY) }, { where: { id: a.b.id } });
    r = await adm(a.b, 'PUT', '/addons', { code: 'member', units: 1 });
    eq([r.s, await payOf(a.p.id)], [200, 35120], '17 종료일이 지나도 이미 할인된 청구는 유지(43,900 − 20%)');
    r = await adm(a.b, 'PUT', '/discount', { type: null });
    eq([r.s, await payOf(a.p.id)], [200, 43900], '18 해제하면 정가로');
    await M.Payment.update({ notify_paid_at: new Date() }, { where: { id: a.p.id } });
    r = await adm(a.b, 'PUT', '/discount', { type: 'percent', value: 50 });
    eq([r.d.pending, await payOf(a.p.id)], [{ amount: 43900, frozen: true }, 43900], '19 입금 통보된 청구는 그대로');
    const paid = await billing.markPaymentPaid({ paymentId: a.p.id, markedByUserId: owner.id, source: 'manual' }); eq(paid.payment.status, 'paid', '결제 확정');
    const pdf = await billing.buildReceiptPdf((await (async () => { const x = await renew('basic', pct(20)); await billing.markPaymentPaid({ paymentId: x.p.id, markedByUserId: owner.id }); return x.p; })()).id).then((b) => b.length > 1000, (e) => e.message);
    eq(pdf, true, '할인 결제 영수증 PDF');
    const c = await make({ plan: 'basic' });
    const put = async (body) => { const x = await adm(c, 'PUT', '/discount', body); return [x.s, x.m]; };
    eq(await put({ type: 'percent', value: 91 }), [400, 'invalid_percent'], '91% 거절'); eq(await put({ type: 'percent', value: 12.5 }), [400, 'invalid_percent'], '12.5% 거절');
    eq(await put({ type: 'amount', value: 35101 }), [400, 'discount_too_large'], '월 35,101원 거절'); eq((await put({ type: 'amount', value: 35100 }))[0], 200, '35,100원은 됨');
    eq(await put({ type: 'amount', value: 100.5 }), [400, 'invalid_amount'], '원화 소수 거절'); eq(await put({ type: 'percent', value: 10, until: day(-3) }), [400, 'invalid_until'], '지난 종료일 거절'); eq(await put({ type: 'x', value: 1 }), [400, 'invalid_type'], '모르는 방식');
    eq([(await call(H, 'PUT', `/api/admin/businesses/${c.id}/discount`, { type: 'percent', value: 50 })).s, (await call(H, 'PUT', `/api/admin/businesses/${c.id}/addons`, { code: 'member', units: 1 })).s, (await call(H, 'GET', `/api/admin/businesses/${c.id}/billing-preview`)).s], [403, 403, 403], '대표는 못 한다');
    eq((await call(A, 'POST', `/api/plan/${c.id}/addons/apply`, { field: 'addon_members', delta: 1 })).s, 404, '옛 문은 없다');
    eq([await put({}), await put([]), await put({ type: 'percent', value: true }), await put({ type: 'percent', value: 10, until: 12345 }), await put({ type: 'percent', value: 10, until: '99999-12-31' })],
      [[400, 'invalid_type'], [400, 'invalid_type'], [400, 'invalid_percent'], [400, 'invalid_until'], [400, 'invalid_until']], '빠지거나 이상한 값은 400(해제로 보지 않는다)');
    eq((await call(A, 'GET', '/api/admin/businesses/abc/billing-preview')).s, 404, '번호가 아닌 주소 404');
    const cu = await make({ plan: 'pro', ...US }); await sub(cu, 'pro', { status: 'active', left: 20, ...usd });
    eq([(await adm(cu, 'PUT', '/discount', { type: 'amount', value: 71.11 })).s, (await adm(cu, 'PUT', '/discount', { type: 'amount', value: 71.1 })).s], [400, 200], 'USD 정확히 90%($71.10)는 됨');
    const en = await make({ plan: 'basic' }); await sub(en, 'basic', { status: 'active', left: 60 });
    const nextOf = async (n) => { await adm(en, 'PUT', '/discount', { type: 'percent', value: 20, until: day(n) }); const x = (await adm(en, 'GET', '/billing-preview')).d; const y = (await call(H, 'GET', `/api/plan/${en.id}/status`)).d; return [x.recurring.amount, x.discount_ends_before_next, y.recurring_charge.amount]; };
    eq([await nextOf(10), await nextOf(56)], [[39000, true, 39000], [31200, false, 31200]], '다음 청구서(기간 끝 7일 전) 전에 끝나는 할인은 다음 청구에 안 싣는다');
    const ex = await make({ plan: 'basic', billing_exempt: true, billing_exempt_kind: 'tester' });
    r = await adm(ex, 'PUT', '/discount', { type: 'percent', value: 20 }); const eg = await adm(ex, 'GET', '/billing-preview'); eq([r.s, eg.d.recurring, eg.d.recurring_reason], [200, null, 'exempt'], '20 면제 중에도 설정 · 청구 없음');

    console.log('— 추가 옵션 문');
    const units = async (b, code, n) => { const x = await adm(b, 'PUT', '/addons', { code, units: n }); return [x.s, x.m && x.s >= 400 ? x.m : (x.d && x.d.units)]; };
    const lim = async (b) => { plan.invalidateBusinessCache(b.id); return (await plan.getEffectiveLimits(b.id)); };
    const t = await make({ plan: 'basic', subscription_status: 'trialing', trial_ends_at: new Date(Date.now() + 5 * DAY) });
    eq([await units(t, 'member', 3), (await lim(t)).members_max, await M.Payment.count({ where: { business_id: t.id } })], [[200, 3], 8, 0], '21 체험 Basic 멤버 +3 → 한도 8 · 지금 청구 0');
    const co = await call(H, 'POST', `/api/plan/${t.id}/checkout`, { plan_code: 'basic', cycle: 'monthly' }); eq([co.s, await payOf(co.d.payment_id)], [200, 53700], '21 첫 결제 53,700');
    await adm(t, 'PUT', '/discount', { type: 'percent', value: 20 }); eq(await payOf(co.d.payment_id), 42960, '21 20% 걸면 42,960');
    const u = await make({ plan: 'basic' }); await sub(u, 'basic', { status: 'active', left: 20 });
    eq([await units(u, 'member', 1), await M.Payment.count({ where: { business_id: u.id } })], [[200, 1], 0], '22 기간 중 일할 청구 없음');
    const gp = (await adm(u, 'GET', '/billing-preview')).d; eq([gp.recurring.amount, gp.billing_source], [43900, 'renewal'], '22 다음 갱신 43,900');
    eq([(await adm(await make({ plan: 'basic' }), 'GET', '/billing-preview')).d.billing_source], ['manual'], '구독 없이 active 면 «저절로 안 나감»');
    eq([await units(u, 'clients_10', 2), (await lim(u)).clients_max, await units(u, 'storage_5gb', 1), (await lim(u)).storage_bytes], [[200, 2], 40, [200, 1], 10 * 1024 ** 3], '고객 +20명 · 저장 +5GB');
    const s = await make({ plan: 'starter' }); eq([await units(s, 'member', 3), await units(s, 'member', 2)], [[400, 'addon_max_exceeded'], [200, 2]], '23 Starter 상한 2');
    const w = await make({ plan: 'basic', addon_members: 3 });
    for (const x of users.slice(0, 3)) await M.BusinessMember.create({ business_id: w.id, user_id: x.id, role: 'member' });
    const more = await M.User.findAll({ where: { is_ai: false }, order: [['id', 'DESC']], limit: 20 });
    for (const x of more.filter((y) => ![owner.id, ...users.map((z) => z.id)].includes(y.id)).slice(0, 3)) await M.BusinessMember.create({ business_id: w.id, user_id: x.id, role: 'member' });
    eq([await units(w, 'member', 1), await units(w, 'member', 2)], [[409, 'in_use'], [200, 2]], '24 7명 사용 중 3→1 거절 · 3→2 됨');
    eq([await units(await make({ plan: 'free' }), 'member', 1), await units(await make({ plan: 'starter', subscription_status: 'trialing', trial_ends_at: new Date(Date.now() + 5 * DAY) }), 'member', 1)], [[400, 'addon_unavailable'], [400, 'addon_unavailable']], '25 무료·체험 Starter 거절');
    eq([await units(u, 'cue_200', 1), await units(u, 'member', -1), await units(u, 'member', 1.5)], [[400, 'invalid_addon_code'], [400, 'invalid_units'], [400, 'invalid_units']], '안 파는 옵션·이상한 수 거절');
    const mv = await make({ plan: 'basic', addon_members: 1, ...pct(20) }); await sub(mv, 'basic', { status: 'active', left: 20 });
    const mc = await call(H, 'POST', `/api/plan/${mv.id}/checkout`, { plan_code: 'pro', cycle: 'monthly' });
    eq([mc.s, await payOf(mc.d.payment_id), await units(mv, 'member', 2)], [200, 63200, [409, 'plan_change_pending']], '15 Pro 로 바꿔도 20% 유지(79,000 → 63,200) · 그동안 멤버 추가 거절');
    await wait(400);
    eq(await M.AuditLog.count({ where: { business_id: a.b.id, action: 'business.admin_discount' } }), 3, '감사 3줄');
    const au = await M.AuditLog.findAll({ where: { business_id: a.b.id, action: 'business.admin_discount' }, order: [['id', 'ASC']] });
    const val = (x) => { const o = typeof x === 'string' ? JSON.parse(x) : x; return o.admin_discount_value === null ? null : Number(o.admin_discount_value); };
    eq(au.map((x) => [val(x.old_value), val(x.new_value)]), [[null, 20], [20, null], [null, 50]], '감사에 이전 값 → 새 값');
    const n = await M.Notification.findAll({ where: { business_id: a.b.id, title: ['요금 할인이 적용되었습니다', 'A discount has been applied'] } }); eq(n.length, 2, `대표 알림 2번(설정·재설정) «${n[0] && n[0].body}»`);
  });
  console.log(fail ? `✗ ${fail}/${count} 실패` : `✓ ${count}건 모두 통과`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
