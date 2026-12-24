// 프로젝트 전체 일정 = Cue 8회 (D90) — 실제 HTTP. dev 전용 · 실제 AI 1~2번 부른다. 실행: cd dev-backend && node scripts/check-project-plan-cue.js
const M = require('../models'); const { sequelize } = require('../config/database');
const { withTempBiz } = require('./lib/tempBiz'); const { generateAccessToken } = require('../services/authTokens');
let fail = 0; const ok = (c, m) => { if (!c) fail += 1; console.log(c ? '  ✓' : '  ✗', m); };
(async () => {
  await withTempBiz(async (make, { owner }) => {
    const biz = await make({ plan: 'basic' }); const small = await make({ plan: 'basic' });
    const H = { Authorization: `Bearer ${generateAccessToken(owner)}`, 'Content-Type': 'application/json' };
    const call = async (b, body) => { const r = await fetch('http://127.0.0.1:3003/api/tasks/ai-create', { method: 'POST', headers: H, body: JSON.stringify({ business_id: b, language: 'ko', ...body }) }); return { status: r.status, body: await r.json() }; };
    const project = (b) => M.Project.create({ business_id: b, name: '[check] 카페 개업', owner_user_id: owner.id, status: 'active', start_date: '2026-12-28', end_date: '2027-02-10' });
    const p = await project(biz.id); const p2 = await project(small.id);
    const setUsed = (b, n) => sequelize.query("INSERT INTO cue_usage (business_id, `year_month`, action_type, action_count, token_input, token_output, cost_usd, created_at, updated_at) VALUES (?, DATE_FORMAT(NOW(),'%Y-%m'), 'help', ?, 0,0,0,NOW(),NOW())", { replacements: [b, n] });
    const rows = async (b) => (await sequelize.query('SELECT action_type t, action_count n FROM cue_usage WHERE business_id=?', { replacements: [b] }))[0];
    await setUsed(small.id, 1495);   // Basic 1,500 → 5회 남음
    const [blocked, plan, quick] = await Promise.all([
      call(small.id, { project_id: p2.id, prompt: '작은 카페 개업 준비' }),
      call(biz.id, { project_id: p.id, prompt: '작은 카페 개업 준비' }),
      call(small.id, { prompt: '카페 메뉴판 만들기', mode: 'quick' }),
    ]);
    ok(blocked.status === 422 && blocked.body.needed === 8 && blocked.body.limit - blocked.body.current === 5, `5회 남음 + 전체 일정 → 422 필요 ${blocked.body.needed} (${blocked.body.current}/${blocked.body.limit})`);
    ok(!(await rows(small.id)).some((r) => r.t === 'project_plan'), '막힌 요청은 깎지 않는다');
    ok(quick.status === 200, `같은 5회 남음에서 한 건 만들기는 된다 (${quick.status})`);
    const r = await rows(biz.id);
    ok(plan.status === 200 && r.length === 1 && r[0].t === 'project_plan' && r[0].n === 8, `전체 일정 → 8회 차감 ${JSON.stringify(r)} · ${plan.status}`);
  });
  console.log(fail ? `FAIL ${fail}` : 'PASS'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
