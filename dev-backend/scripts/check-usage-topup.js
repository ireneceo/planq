// 필요한 만큼 한 번 충전(녹음 5시간 · Cue 200회 · D90) — 실제 HTTP + 월 정산 계산. dev 전용(1회용 워크스페이스).
//   실행: cd dev-backend && node scripts/check-usage-topup.js
const M = require('../models'); const { sequelize } = require('../config/database');
const { withTempBiz } = require('./lib/tempBiz'); const { generateAccessToken } = require('../services/authTokens');
const topup = require('../services/usageTopup'); const plan = require('../services/plan');
let fail = 0; const ok = (c, m) => { if (!c) fail += 1; console.log(c ? '  ✓' : '  ✗', m); };
const q = async (sql, rep = []) => (await sequelize.query(sql, { replacements: rep }))[0];
const ym = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
(async () => {
  await withTempBiz(async (make, { owner }) => {
    const tk = (u) => ({ Authorization: `Bearer ${generateAccessToken(u)}`, 'Content-Type': 'application/json' });
    const [member, client, admin] = await Promise.all(['member1@test.planq.kr', 'client@test.planq.kr', 'admin@test.planq.kr'].map((email) => M.User.findOne({ where: { email } })));
    const H = tk(owner);
    const call = async (h, method, path, body) => { const r = await fetch(`http://127.0.0.1:3003${path}`, { method, headers: h, body: body && JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { s: r.status, m: j.message, d: j.data }; };
    const see = (b, kind, n, h = H) => call(h, 'GET', `/api/plan/${b.id}/limit-approval?kind=${kind}${n ? `&quantity=${n}` : ''}`);
    const buy = (b, kind, quote, h = H) => call(h, 'POST', `/api/plan/${b.id}/limit-approval/approve`, { kind, quote });
    const limitOf = async (b, k) => { plan.invalidateBusinessCache(b.id); return (await plan.getEffectiveLimits(b.id))[k]; };
    const setQnote = (b, sec, month = ym()) => q('INSERT INTO qnote_usage (business_id, `year_month`, seconds_used, created_at, updated_at) VALUES (?,?,?,NOW(),NOW()) ON DUPLICATE KEY UPDATE seconds_used = VALUES(seconds_used)', [b.id, month, sec]);

    console.log('— 권장 수량·신청·한도');
    const a = await make({ plan: 'basic' });
    await M.BusinessMember.create({ business_id: a.id, user_id: member.id, role: 'member' });
    await setQnote(a, 850 * 60);   // Basic 900분 중 850분
    const v = await see(a, 'qnote'); const u = v.d.quote && v.d.quote.usage;
    const now = new Date(); const D = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(); const d = now.getDate();
    const S = d <= 3 ? 0 : Math.max(0, Math.round(850 + (850 / d) * (D - d) - 900)); const n = Math.min(4, Math.max(1, Math.ceil(S / 300)));
    ok(v.s === 200 && v.d.approvable && u.used === 850 && u.short === S && v.d.quote.quantity === n && v.d.quote.charge_amount === n * 5000, `850분 사용 → 모자람 ${u.short}분(손계산 ${S}) · 권장 ${v.d.quote.quantity}묶음 ${v.d.quote.charge_amount}원`);
    const two = (await see(a, 'qnote', 2)).d.quote;
    ok(two.quantity === 2 && two.charge_amount === 10000 && two.units === 600 && two.max_quantity === 4, '수량 2 → 600분 · 10,000원');
    const mv = await see(a, 'qnote', null, tk(member));
    ok(mv.s === 200 && !mv.d.approvable && mv.d.quote === null && mv.d.can_request === true && !JSON.stringify(mv.d).includes('5000'), '멤버에게는 금액 없이 요청만');
    ok((await buy(a, 'qnote', two, tk(member))).s === 403, '멤버 신청 403');
    ok((await see(a, 'qnote', null, tk(client))).s === 403, '남(그 워크스페이스 밖 사람) 조회 403');
    const wrong = await buy(a, 'qnote', { ...two, charge_amount: 5000 });
    ok(wrong.s === 409 && wrong.m === 'quote_changed', `본 금액이 다르면 거절 (${wrong.s} ${wrong.m})`);
    ok((await buy(a, 'qnote', { ...two, quantity: 5 })).s === 409 && (await buy(a, 'qnote', { ...two, quantity: 0 })).s === 400, '수량 5·0 거절');
    const before = await limitOf(a, 'qnote_minutes_monthly');
    const twice = await Promise.all([buy(a, 'qnote', two), buy(a, 'qnote', two), buy(a, 'qnote', two)]);
    const good = twice.filter((r) => r.s === 200);
    ok(good.length === 1, `동시에 세 번 눌러도 하나만 (${twice.map((r) => `${r.s}${r.m ? ` ${r.m}` : ''}`).join(' · ')})`);
    ok(before === 900 && (await limitOf(a, 'qnote_minutes_monthly')) === 1500, '한도 900 → 1,500분, 입금 전에 바로');
    const http = await call(H, 'GET', `/api/plan/${a.id}/addons`);
    ok(http.d.topups.find((x) => x.kind === 'qnote').remaining === 600 && !http.d.catalog.some((x) => ['qnote_10h', 'cue_200'].includes(x.code)), '설정 화면: 남은 충전 600분 · 옛 매달형은 안 판다');
    const pid = good[0].d.payment_id; const pay = await M.Payment.findByPk(pid);
    ok(pay.kind === 'topup' && pay.status === 'pending' && Number(pay.amount) === 10000 && pay.cycle === 'once' && pay.subscription_id === null, '청구서: 10,000원 · 1회 · 구독과 무관');
    const st = await call(H, 'GET', `/api/plan/${a.id}/status`);
    ok(st.d.pending_addon_payments.some((p) => p.id === pid && p.kind === 'topup'), '플랜 화면 미결제 목록에 나온다');
    const unpaid = await see(a, 'cue');
    ok(!unpaid.d.approvable && unpaid.d.blocked_reason === 'topup_unpaid', '미결제가 있으면 새 충전 거절(다른 종류도)');
    ok((await call(H, 'POST', `/api/plan/${a.id}/addons/request`, { addon_code: 'qnote_10h', quantity: 1 })).s >= 400, '옛 10시간 매달형 신청 거절');

    console.log('— 입금 통보 → 관리자 확인');
    const A = tk(admin);
    ok((await call(H, 'POST', `/api/plan/${a.id}/payments/${pid}/notify-paid`, { payer_name: '시험' })).s === 200, '«입금했어요»');
    ok((await call(H, 'POST', `/api/admin/payments/${pid}/mark-paid`, {})).s === 403, '대표가 스스로 결제 완료로 못 바꾼다');
    const paid = await call(A, 'POST', `/api/admin/payments/${pid}/mark-paid`, {});
    const biz = await M.Business.findByPk(a.id); await pay.reload();
    ok(paid.s === 200 && pay.status === 'paid' && biz.plan === 'basic' && (await limitOf(a, 'qnote_minutes_monthly')) === 1500, '확인 뒤 결제 완료 · 플랜·한도 그대로(두 번 안 늘어남)');
    const list = await call(A, 'GET', `/api/admin/payments?business_id=${a.id}&status=paid`); const row = (list.d.items || list.d.payments || list.d || []).find((p) => p.id === pid);
    ok(row && row.refund_topup && row.refund_topup.units === 600 && row.refund_topup.left === 600 && row.origin.kind === 'topup', `관리자 목록 ${JSON.stringify(row && row.refund_topup)}`);

    console.log('— 한 달 4묶음 · 권장 상한');
    const cap = (await see(a, 'qnote')).d.quote;
    ok(cap.max_quantity === 2 && cap.recommended.packs <= 2, '2묶음 산 뒤 남은 수량 2');
    const r2 = await buy(a, 'qnote', (await see(a, 'qnote', 2)).d.quote);
    await call(A, 'POST', `/api/admin/payments/${r2.d.payment_id}/mark-paid`, {});
    const full = await see(a, 'qnote'); const cueOk = await see(a, 'cue');
    ok(full.d.blocked_reason === 'topup_month_limit' && cueOk.d.approvable, '4묶음 뒤 녹음은 거절 · Cue 는 따로 센다');
    ok((await limitOf(a, 'qnote_minutes_monthly')) === 2100, '한도 2,100분');

    console.log('— 환불');
    await setQnote(a, 1000 * 60);   // 기본 900 + 100 을 충전분에서
    const mid = await call(A, 'GET', `/api/admin/payments?business_id=${a.id}&status=paid`); const lefts = (mid.d.items || mid.d.payments || mid.d).filter((p) => p.refund_topup && Number(p.business_id ?? p.business?.id) === a.id).map((p) => p.refund_topup.left).sort((x, y) => x - y);
    ok(lefts.join() === '500,600', `100분 쓴 만큼 먼저 산 것에서 빠져 보인다 (${lefts})`);
    const keep = await call(A, 'POST', `/api/admin/payments/${r2.d.payment_id}/refund`, { reason: '시험', keep_subscription: true });
    ok(keep.s === 200 && (await limitOf(a, 'qnote_minutes_monthly')) === 2100, '보상성 환불 → 충전분 유지');
    const ref = await call(A, 'POST', `/api/admin/payments/${pid}/refund`, { reason: '시험' });
    const bz = await M.Business.findByPk(a.id);
    ok(ref.s === 200 && (await limitOf(a, 'qnote_minutes_monthly')) === 1500 && bz.plan === 'basic' && bz.subscription_status === 'active', '환불 → 600분 빠짐 · 구독 그대로');

    console.log('— 못 사는 곳');
    const no = [await make({ plan: 'free' }), await make({ plan: 'basic', subscription_status: 'trialing', trial_ends_at: new Date(Date.now() + 9e8) }), await make({ plan: 'pro', billing_exempt: 1 })];
    for (const [b, why] of [[no[0], 'free_plan'], [no[1], 'trial'], [no[2], 'exempt']]) {
      const r = await see(b, 'cue'); const f = await buy(b, 'cue', { ...cueOk.d.quote, quantity: 1 });
      ok(r.d.blocked_reason === why && f.s === 409 && f.m === why, `${why}: 조회·신청 모두 거절`);
    }

    console.log('— 달이 바뀔 때 정산(시계를 돌려 계산)');
    const b = await make({ plan: 'basic' }); const base = { qnote: 900, cue: 1500 };
    const dec = new Date(2026, 11, 28, 10); const jan = new Date(2027, 0, 5, 10); const feb = new Date(2027, 1, 1, 0, 0, 1);
    await topup.order({ businessId: b.id, kind: 'qnote', quantity: 1, userId: owner.id, now: dec });
    await q("UPDATE payments SET status='paid' WHERE business_id=?", [b.id]);
    await topup.extraFor(b.id, base, dec);
    await setQnote(b, 1020 * 60, '2026-12');   // 900 넘겨 120분
    ok((await topup.extraFor(b.id, base, dec)).qnote === 300, '산 달에는 300분 전부 한도에');
    const both = await Promise.all([1, 2, 3, 4].map(() => topup.extraFor(b.id, base, jan)));
    const [t1] = await q('SELECT used_units FROM usage_topups WHERE business_id=?', [b.id]);
    ok(Number(t1.used_units) === 120 && (await topup.extraFor(b.id, base, jan)).qnote === 180, `1월: 넘긴 120분만 한 번 빠져 180분 남음 (동시에 네 번 물어도 ${both.map((x) => x.qnote)})`);
    ok((await topup.extraFor(b.id, base, new Date(2027, 0, 31, 23, 59))).qnote === 180 && (await topup.extraFor(b.id, base, feb)).qnote === 0, '1월 31일 밤까지 쓰고 2월 1일에 끝');
    const c = await make({ plan: 'basic' });
    await topup.order({ businessId: c.id, kind: 'cue', quantity: 1, userId: owner.id, now: dec });
    await topup.extraFor(c.id, base, dec); await topup.extraFor(c.id, { qnote: 180, cue: 150 }, dec);   // 달 중간에 플랜을 내림
    await q("INSERT INTO cue_usage (business_id, `year_month`, action_type, action_count, token_input, token_output, cost_usd, created_at, updated_at) VALUES (?, '2026-12', 'help', 1400, 0,0,0,NOW(),NOW())", [c.id]);
    ok((await topup.extraFor(c.id, { qnote: 180, cue: 150 }, jan)).cue === 200, '달 중간에 플랜을 내려도 이미 쓴 기본 몫을 충전분에서 안 뺀다');
    await q("UPDATE payments SET status='canceled' WHERE business_id=?", [c.id]);
    ok((await topup.extraFor(c.id, base, jan)).cue === 0, '미결제 충전이 취소되면 한도에서 빠진다');
  });
  console.log(fail ? `FAIL ${fail}` : 'PASS'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
