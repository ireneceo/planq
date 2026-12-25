// 한 번 충전 뒷일(D90) — 미결제 취소 · 80% 메일 숫자 · 원가 경보 순수입. dev 전용(1회용 워크스페이스). 실행: cd dev-backend && node scripts/check-topup-followup.js
require('dotenv').config();
const M = require('../models'); const { sequelize } = require('../config/database');
const { withTempBiz } = require('./lib/tempBiz'); const { generateAccessToken } = require('../services/authTokens');
const topup = require('../services/usageTopup'); const planEngine = require('../services/plan');
let fail = 0; const ok = (c, m) => { if (!c) fail += 1; console.log(c ? '  ✓' : '  ✗', m); };
const q = async (sql, rep = []) => (await sequelize.query(sql, { replacements: rep }))[0];
(async () => {
  await withTempBiz(async (make, { owner }) => {
    const [member, admin] = await Promise.all(['member1@test.planq.kr', 'admin@test.planq.kr'].map((email) => M.User.findOne({ where: { email } })));
    const call = async (u, method, path, body) => {
      const r = await fetch(`http://127.0.0.1:3003${path}`, { method, headers: { Authorization: `Bearer ${generateAccessToken(u)}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const j = await r.json(); return { s: r.status, m: j.message, d: j.data };
    };
    const order = (b, now) => topup.order({ businessId: b.id, kind: 'qnote', quantity: 1, userId: owner.id, now });
    const limit = async (b) => { planEngine.invalidateBusinessCache(b.id); return (await planEngine.getEffectiveLimits(b.id)).qnote_minutes_monthly; };
    const statusOf = async (id) => (await q('SELECT status s, cancel_reason r FROM payments WHERE id=?', [id]))[0];
    const useQ = (b, sec, ym) => q(`INSERT INTO qnote_usage (business_id, \`year_month\`, seconds_used, created_at, updated_at) VALUES (?, ${ym ? '?' : "DATE_FORMAT(NOW(),'%Y-%m')"}, ?, NOW(), NOW()) ON DUPLICATE KEY UPDATE seconds_used = VALUES(seconds_used)`, ym ? [b.id, ym, sec] : [b.id, sec]);
    const cancel = (u, b, id) => call(u, 'POST', `/api/plan/${b.id}/topups/${id}/cancel`, {});

    console.log('— 대표 취소');
    const a = await make({ plan: 'basic' }); const other = await make({ plan: 'basic' });
    await M.BusinessMember.create({ business_id: a.id, user_id: member.id, role: 'member' });
    const p1 = await order(a);
    ok(await limit(a) === 1200, '신청 → 한도 1,200분');
    ok((await cancel(member, a, p1.id)).s === 403 && (await cancel(owner, other, p1.id)).s === 404 && (await statusOf(p1.id)).s === 'pending', '멤버 403 · 남의 워크스페이스 주소로는 404');
    ok((await call(owner, 'POST', `/api/plan/${a.id}/topups/abc/cancel`, {})).s === 404 && (await call(admin, 'POST', '/api/admin/payments/abc/cancel-topup')).s === 404, '번호가 아닌 주소는 404');
    const many = await Promise.all([1, 2, 3].map(() => cancel(owner, a, p1.id)));
    ok(many.filter((r) => r.s === 200).length === 1 && await limit(a) === 900, `동시에 세 번 → 한 번만 취소(${many.map((r) => r.s)}) · 한도 900분`);
    const seen = await call(owner, 'GET', `/api/plan/${a.id}/limit-approval?kind=qnote`);
    ok(seen.d.approvable === true && seen.d.quote.max_quantity === 4, '취소 뒤 다시 충전할 수 있다');
    ok((await q("SELECT COUNT(*) n FROM audit_logs WHERE business_id=? AND action='usage_topup.cancel'", [a.id]))[0].n === 1, '감사 1줄');
    const p2 = await order(a); await useQ(a, 901 * 60);
    const used = await cancel(owner, a, p2.id);
    ok(used.s === 409 && used.m === 'topup_used' && await limit(a) === 1200, '1분이라도 쓴 충전은 대표가 취소 못 한다(공짜 막기)');
    await useQ(a, 0); await q('UPDATE payments SET notify_paid_at=NOW() WHERE id=?', [p2.id]);
    ok((await cancel(owner, a, p2.id)).m === 'topup_notified', '입금 통보한 것은 취소 못 한다');
    await q("UPDATE payments SET status='paid', paid_at=NOW(), notify_paid_at=NULL WHERE id=?", [p2.id]);
    ok((await cancel(owner, a, p2.id)).m === 'not_pending', '결제 끝난 것은 취소 못 한다(환불로)');

    console.log('— 만료된 미결제');
    const old = await make({ plan: 'basic' }); const n = new Date(); const sept = new Date(n.getFullYear(), n.getMonth() - 3, 20, 10);
    const nextYm = `${new Date(sept.getFullYear(), sept.getMonth() + 1, 1).getFullYear()}-${String(new Date(sept.getFullYear(), sept.getMonth() + 1, 1).getMonth() + 1).padStart(2, '0')}`;
    const p3 = await order(old, sept);
    await topup.extraFor(old.id, { qnote: 900, cue: 1500 }, new Date(sept.getFullYear(), sept.getMonth() + 1, 10));
    await useQ(old, 950 * 60, nextYm);   // 마지막 달에 50분 쓰고 만료 — 정산 전
    const late = await cancel(owner, old, p3.id);
    ok(late.s === 409 && late.m === 'topup_used', '만료 전에 쓴 몫을 정산하고 판정한다');

    console.log('— 관리자 닫기');
    ok((await call(owner, 'POST', `/api/admin/payments/${p3.id}/cancel-topup`)).s === 403, '워크스페이스 대표는 관리자 문 403');
    const shut = await call(admin, 'POST', `/api/admin/payments/${p3.id}/cancel-topup`);
    ok(shut.s === 200 && shut.d.used_units === 50 && (await statusOf(p3.id)).r === 'topup_not_paid', '쓴 것도 미입금으로 닫는다 · 쓴 50분이 기록에 남음');
    ok((await call(owner, 'GET', `/api/plan/${old.id}/limit-approval?kind=qnote`)).d.approvable === true, '닫으면 다시 충전할 수 있다');
    const plan = await M.Payment.create({ business_id: old.id, kind: 'plan', method: 'bank_transfer', status: 'pending', amount: 39000, currency: 'KRW', cycle: 'monthly', period_start: n, period_end: n });
    ok((await call(admin, 'POST', `/api/admin/payments/${plan.id}/cancel-topup`)).s === 404 && (await statusOf(plan.id)).s === 'pending', '플랜 결제는 이 문으로 안 닫힌다');

    console.log('— 80% 알림 메일');
    const mailed = []; require('../routes/notifications').notify = async (x) => { mailed.push(x); };
    const notice = require('../services/usageLimitNotice');
    const e = await make({ plan: 'basic' }); await useQ(e, 730 * 60); planEngine.invalidateBusinessCache(e.id);
    ok(await notice.check(e.id, 'qnote') === '80' && mailed.length === 1 && !mailed[0].skipChannels.includes('email'), '살 수 있는 곳 80% → 메일도');
    const extra = mailed[0].emailExtra ? mailed[0].emailExtra() : '';
    ok(/12시간 10분|12h 10m/.test(extra) && /5,000/.test(extra), `메일에 쓴 양·권장 금액: ${extra.trim()}`);
    ok(!/5,000|충전|권해|top-up/i.test(`${mailed[0].title} ${mailed[0].body}`), '종·푸시 글에는 구매를 말하지 않는다');
    const f = await make({ plan: 'free' }); mailed.length = 0;
    const fl = (await planEngine.getEffectiveLimits(f.id)).qnote_minutes_monthly;
    await useQ(f, Math.ceil(fl * 60 * 0.85)); await notice.check(f.id, 'qnote');
    ok(mailed.length === 1 && mailed[0].skipChannels.includes('email') && !mailed[0].emailExtra, `무료(${fl}분) 80% → 종·푸시만`);

    console.log('— 원가 경보 순수입');
    const margin = require('../services/marginAlert'); const { MARGIN_POLICY } = require('../config/plans');
    const g = await make({ plan: 'basic' }); const p5 = await order(g); const ym = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;
    ok(await margin.monthlyTopupNetUsd(g.id, ym) === 0, '미결제 충전은 매출로 안 센다');
    await q("UPDATE payments SET status='paid' WHERE id=?", [p5.id]);
    const net = await margin.monthlyTopupNetUsd(g.id, ym);
    ok(Math.abs(net - 5000 / MARGIN_POLICY.krw_vat_divisor / MARGIN_POLICY.krw_per_usd) < 1e-9, `결제하면 부가세 뺀 $${net.toFixed(2)} 를 더한다`);
  });
  console.log(fail ? `FAIL ${fail}` : 'PASS'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
