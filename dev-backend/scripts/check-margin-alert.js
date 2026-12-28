// 원가 경보 회귀 (services/marginAlert · D90) — dev 전용. 1회용 워크스페이스를 만들고 끝에 지운다. 메일은 가로챈다.
//   실행: cd dev-backend && node scripts/check-margin-alert.js
const mails = []; let failSend = false; let noneSent = false;
require('../services/platformNotify').notifyPlatformAdmins = async (a) => { if (failSend) return { error: 'x' }; if (noneSent) return { sent: 0, skipped: 1 }; mails.push(a); return { sent: 1 }; };
const M = require('../models'); const { sequelize } = require('../config/database');
const A = require('../services/marginAlert'); const { MARGIN_POLICY, PLANS } = require('../config/plans');
const { withTempBiz } = require('./lib/tempBiz');
let fail = 0; const ok = (c, m) => { if (!c) fail += 1; console.log(c ? '  ✓' : '  ✗', m); };
const near = (a, b) => Math.abs(a - b) < 0.0002;
const NOW = new Date(2026, 11, 15, 9); const YM = '2026-12';

(async () => {
  await withTempBiz(async (make) => {
    const biz = await (await make({ plan: 'pro', subscription_status: 'active' })).reload();
    const sub = await M.Subscription.create({ business_id: biz.id, plan_code: 'pro', cycle: 'monthly', status: 'active', price: PLANS.pro.price_monthly.KRW, currency: 'KRW', bonus_months: 0 });
    const net = PLANS.pro.price_monthly.KRW / 1.1 / 1400;
    ok(near(A.monthlyNetUsd(sub, biz), net), `순수입 월 $${net.toFixed(2)}`);
    const yearly = M.Subscription.build({ business_id: biz.id, plan_code: 'pro', cycle: 'yearly', price: PLANS.pro.price_monthly.KRW * 12, currency: 'KRW' });
    ok(near(A.monthlyNetUsd(yearly, biz), net), '연 결제는 12로 나눈다');
    const ev = (min, day, over = {}) => sequelize.query(
      'INSERT INTO qnote_usage_events (stream_id, segment_seq, session_id, business_id, user_id, seconds, stt_seconds, created_at) VALUES (UUID(),0,1,?,1,?,?,?)',
      { replacements: [biz.id, over.seconds ?? min * 60, min * 60, day] });
    const mine = (r) => r.alerts.filter((x) => x.business_id === biz.id);
    ok(mine(await A.run(NOW)).length === 0, '사용 0 → 알림 0');
    const minutesFor = (pct) => Math.ceil((net * pct / 100) / MARGIN_POLICY.recording_usd_per_min[0].usd);
    await ev(minutesFor(65), '2026-12-03 10:00:00', { seconds: 60 });   // 한도 차감 초는 1분 — 실제 처리한 초로 세야 한다
    failSend = true; ok(mine(await A.run(NOW)).length === 0, '발송 실패 → 알림으로 안 침'); failSend = false;
    noneSent = true; ok(mine(await A.run(NOW)).length === 0, '한 통도 안 나감 → 알림으로 안 침(다음에 다시)'); noneSent = false;
    let r = mine(await A.run(NOW)); ok(r.length === 1 && r[0].stage === 60, `65% → 60 단계 1통 (${JSON.stringify(r)})`);
    ok(mine(await A.run(NOW)).length === 0, '다시 돌려도 0통');
    await sequelize.query("INSERT INTO cue_usage (business_id, `year_month`, action_type, action_count, token_input, token_output, cost_usd, created_at, updated_at) VALUES (?,?,'help',1,0,0,?,NOW(),NOW())", { replacements: [biz.id, YM, net * 0.5] });
    r = mine(await A.run(NOW)); ok(r.length === 1 && r[0].stage === 100, `AI 실비 더해 115% → 100 단계 1통 (${JSON.stringify(r)})`);
    ok(mine(await A.run(NOW)).length === 0, '다시 돌려도 0통');
    const m = mails.filter((x) => x.relatedEntityId === biz.id);
    ok(m.length === 2 && m.every((x) => x.emailOnly && x.eventKind === 'payment'), '메일만 · 모두 2통');
    // 1일에는 지난달도 — 새 곳에서 100% 를 바로 넘으면 한 통만(60 은 같이 쥔다)
    const b2 = await make({ plan: 'pro', subscription_status: 'active' });
    await M.Subscription.create({ business_id: b2.id, plan_code: 'pro', cycle: 'monthly', status: 'past_due', price: PLANS.pro.price_monthly.KRW, currency: 'KRW', bonus_months: 0 });
    await sequelize.query("INSERT INTO cue_usage (business_id, `year_month`, action_type, action_count, token_input, token_output, cost_usd, created_at, updated_at) VALUES (?,?,'help',1,0,0,?,NOW(),NOW())", { replacements: [b2.id, YM, net * 1.2] });
    r = (await A.run(new Date(2027, 0, 1, 9))).alerts.filter((x) => x.business_id === b2.id);
    ok(r.length === 1 && r[0].stage === 100 && r[0].ym === YM, `1월 1일 → 12월 100% 한 통 (${JSON.stringify(r)})`);
    ok((await A.run(NOW)).alerts.filter((x) => x.business_id === b2.id).length === 0, '60 이 뒤늦게 안 온다');
    // 2027-02-13 부터 비싼 단가
    await ev(100, '2027-02-12 10:00:00'); await ev(100, '2027-02-13 10:00:00');
    const c = await A.monthlyCostUsd(biz.id, '2027-02'); ok(near(c.recording, 0.98 + 1.27) && c.minutes === 200, `단가가 날짜로 갈린다 $${c.recording.toFixed(2)}`);
    // 면제
    const b3 = await make({ plan: 'pro', subscription_status: 'active', billing_exempt: true });
    await M.Subscription.create({ business_id: b3.id, plan_code: 'pro', cycle: 'monthly', status: 'active', price: PLANS.pro.price_monthly.KRW, currency: 'KRW', bonus_months: 0 });
    await sequelize.query("INSERT INTO cue_usage (business_id, `year_month`, action_type, action_count, token_input, token_output, cost_usd, created_at, updated_at) VALUES (?,?,'help',1,0,0,99,NOW(),NOW())", { replacements: [b3.id, YM] });
    ok((await A.run(NOW)).alerts.every((x) => x.business_id !== b3.id), '면제 → 0통');
  });
  console.log(fail ? `FAIL ${fail}` : 'PASS'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
