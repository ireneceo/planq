// 개발 AI 비용을 운영으로 보내는 길 검사 — 실제 라우터를 띄워 HTTP 로 잰다 (2026-12-25 · docs/AI_COST_UNIFIED_DESIGN.md)
//   node scripts/check-ai-usage-external.js  — 개발 DB 에서만. AI 호출 0 · 메일 0(알림은 가짜로 바꿔 센다) · 외부표는 돌리기 전 상태로 되돌린다.
//   보는 것: 열쇠·IP 거절 · 받은 것 = 개발 장부 · 두 번 보내도 같음 · 하루 한도에 안 섞임 · 나쁜 자료 거절 · 줄어드는 옛 날짜 지킴 · 알림 단계 · 화면 숫자 · 시험 이름 · 워크스페이스 없음 합
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
if (process.env.NODE_ENV === 'production') { console.error('운영에서는 돌리지 않는다'); process.exit(2); }
const crypto = require('crypto'); const express = require('express');
const TOKEN = crypto.randomBytes(32).toString('hex');
process.env.AI_USAGE_INGEST_TOKEN_SHA256 = crypto.createHash('sha256').update(TOKEN).digest('hex');
process.env.AI_USAGE_INGEST_ALLOW_IPS = '127.0.0.1';
process.env.AI_USAGE_PUSH_TOKEN = TOKEN;
const notified = []; let notifyResult = { sent: 1, skipped: 0 };
require('../services/platformNotify').notifyPlatformAdmins = async (x) => { notified.push(x); return notifyResult; };
const { sequelize } = require('../config/database');
const ext = require('../services/aiUsageExternal'); const push = require('../services/aiUsagePush');
const budget = require('../services/aiBudget'); const ctx = require('../services/aiUsageContext');
const jwt = require('jsonwebtoken');

let pass = 0; let fail = 0;
const ok = (name, c, extra = '') => { if (c) pass += 1; else fail += 1; console.log(`${c ? '✅' : '❌'} ${name}${extra === '' ? '' : ` — ${extra}`}`); };
const q = async (sql, replacements = []) => (await sequelize.query(sql, { replacements }))[0];
const dayMs = 86400000; const today = ext.utcDate(); const old = ext.utcDate(Date.now() - 5 * dayMs);
const own = async () => q("SELECT DATE_FORMAT(usage_date,'%Y-%m-%d') d, SUM(calls) c, SUM(cost_usd) usd FROM ai_usage_daily GROUP BY usage_date ORDER BY usage_date");
const got = async () => q("SELECT DATE_FORMAT(usage_date,'%Y-%m-%d') d, SUM(calls) c, SUM(cost_usd) usd FROM ai_usage_external_daily GROUP BY usage_date ORDER BY usage_date");
const sum = (rows) => rows.reduce((s, r) => s + Math.round(Number(r.usd) * 1e6), 0) / 1e6;

(async () => {
  // 돌리기 전 상태 보관
  const keepD = await q('SELECT * FROM ai_usage_external_daily'); const keepS = await q('SELECT * FROM ai_usage_external_sync');
  const keepA = (await q("SELECT DATE_FORMAT(alert_date,'%Y-%m-%d') d, level FROM ai_budget_alerts WHERE level LIKE 'dev\\_%'")).map((r) => `${r.d}|${r.level}`);
  await q('DELETE FROM ai_usage_external_daily'); await q('DELETE FROM ai_usage_external_sync');

  const app = express(); app.set('trust proxy', 1); app.use(express.json({ limit: '10mb' }));
  app.use('/api/ai-usage-ingest', require('../routes/ai_usage_ingest')); app.use('/api/admin/ai-usage', require('../routes/admin_ai_usage'));
  app.use(require('../middleware/errorHandler').errorHandler || ((e, _q, r, _n) => r.status(500).json({ message: e.message })));
  const srv = app.listen(0, '127.0.0.1'); await new Promise((r) => { srv.once('listening', r); });
  const base = `http://127.0.0.1:${srv.address().port}`; process.env.AI_USAGE_PUSH_URL = `${base}/api/ai-usage-ingest`;
  const post = async (body, h = {}) => { const r = await fetch(process.env.AI_USAGE_PUSH_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}`, ...h }, body: JSON.stringify(body) }); return { s: r.status, j: await r.json().catch(() => null) }; };
  const row = (o = {}) => ({ source: 'backend', provider: 'openai', purpose: 'x', model: 'm', calls: 1, blocked_calls: 0, tokens_in: 1, tokens_cached: 0, tokens_out: 1, cost_usd: '0.5', ...o });
  const one = (date, rows, sent = Date.now()) => post({ server: 'development', sent_ms: sent, day: { date, rows } });

  try {
    ok('열쇠가 틀리면 401', (await post({}, { Authorization: `Bearer ${'0'.repeat(64)}` })).s === 401);
    ok('열쇠가 없으면 401', (await post({}, { Authorization: '' })).s === 401);
    ok('허용 안 된 주소면 401', (await post({}, { 'X-Forwarded-For': '203.0.113.9' })).s === 401);
    ok('거절된 동안 저장 0', (await got()).length === 0);

    const spentBefore = (await q('SELECT SUM(cost_usd) v FROM ai_usage_daily WHERE usage_date = ?', [today]))[0].v;
    const r1 = await push.pushOnce(); const a = await own(); const b = await got();
    ok('첫 연결에 옛 기록까지 옮김', r1.sent === a.length && r1.stale === a.length, JSON.stringify(r1));
    ok('날짜마다 받은 금액·횟수 = 개발 장부', JSON.stringify(a) === JSON.stringify(b), `$${sum(b)} · ${b.length}일 (${a[0].d} ~ ${a[a.length - 1].d})`);
    const cols = (await q('SHOW COLUMNS FROM ai_usage_external_daily')).map((c) => c.Field);
    ok('회사·사람 칸이 없음', !cols.some((c) => /business|user/.test(c)));
    const r2 = await push.pushOnce();
    ok('다시 보내면 보낼 것 없음', r2.stale === 0 || a[a.length - 1].d === today, JSON.stringify(r2));
    const d = await push.buildDay(old); await one(old, d.rows); await one(old, d.rows);
    ok('같은 하루를 두 번 더 보내도 금액 그대로', JSON.stringify((await got()).filter((x) => x.d === old)) === JSON.stringify(a.filter((x) => x.d === old)));
    const t0 = Date.now(); const many = await Promise.all(Array.from({ length: 12 }, () => one(old, d.rows, t0)));
    ok('같은 하루 12번을 동시에 보내도 모두 받고 금액 그대로', many.every((x) => x.s === 200) && JSON.stringify((await got()).filter((x) => x.d === old)) === JSON.stringify(a.filter((x) => x.d === old)), many.map((x) => x.s).join(','));
    const spentAfter = (await q('SELECT SUM(cost_usd) v FROM ai_usage_daily WHERE usage_date = ?', [today]))[0].v;
    ok('하루 한도가 더하는 표는 그대로', Number(spentAfter) - Number(spentBefore) < 0.5 , `${spentBefore} → ${spentAfter}`);
    ok('한도 코드가 외부표를 읽지 않음', !/external/.test(require('fs').readFileSync(require.resolve('../services/aiBudget'), 'utf8')));

    const before = JSON.stringify(await got());
    for (const [name, rows, date] of [['음수', [row({ cost_usd: -1 })], old], ['숫자 아님', [row({ calls: 'a' })], old], ['이름에 못 쓰는 글자', [row({ purpose: "x';--" })], old],
      ['같은 줄 두 개', [row(), row()], old], ['먼 미래', [row()], '2030-01-01'], ['없는 날짜', [row()], '2026-12-32'], ['줄이 너무 많음', Array.from({ length: 1001 }, (_, i) => row({ purpose: `p${i}` })), old]]) {
      ok(`나쁜 자료 거절: ${name}`, (await one(date, rows)).s === 400);
    }
    ok('다른 서버 이름 거절', (await post({ server: 'production', sent_ms: Date.now(), index: [] })).s === 400);
    ok('줄어드는 옛 날짜는 지킴', (await one(old, [row({ cost_usd: '0.000001' })])).j.data.ignored === 'smaller');
    ok('늦게 온 옛 묶음은 버림', (await one(today, [row()], Date.now() - 3600e3)).j.data.ignored === 'older');
    ok('거절된 뒤에도 금액 그대로', JSON.stringify(await got()) === before);

    // 알림 — 표시를 비우고 단계별로
    await q("DELETE FROM ai_budget_alerts WHERE alert_date IN (?, ?) AND level LIKE 'dev\\_%'", [today, old]);
    const setDay = async (usd, date = today) => { await q("DELETE FROM ai_usage_external_daily WHERE usage_date = ?", [date]); await q("INSERT INTO ai_usage_external_daily (server, usage_date, source, provider, purpose, model, calls, cost_usd, created_at) VALUES ('development', ?, 'backend', 'openai', 'x@t', 'm', 1, ?, NOW())", [date, usd]); notified.length = 0; const r = await ext.alertIfReached('development', date); return [r, notified.length]; };
    ok('$0.99 → 알림 0', (await setDay(0.99))[1] === 0);
    notifyResult = { sent: 0, skipped: 0, error: 'x' }; ok('발송이 통째로 실패하면 표시를 남기지 않음', (await setDay(1))[0] === null);
    notifyResult = { sent: 1, skipped: 0 }; ok('$1 → 알림 1(다시 시도됨)', (await setDay(1))[1] === 1);
    ok('$1 을 또 받아도 0', (await setDay(1.5))[1] === 0);
    ok('$3 → 알림 1', (await setDay(3))[1] === 1 && notified[0].title.includes('$3'), notified[0] && notified[0].title);
    ok('$3 을 또 받아도 0', (await setDay(9))[1] === 0);
    await q("DELETE FROM ai_budget_alerts WHERE alert_date = ? AND level LIKE 'dev\\_%'", [today]);
    ok('한 번에 $3 을 넘으면 $3 것 하나만', (await setDay(5))[1] === 1 && (await setDay(5))[1] === 0);
    ok('옛 날짜는 알리지 않음', (await setDay(50, old))[1] === 0);
    await q("UPDATE ai_usage_external_sync SET last_received_at = UTC_TIMESTAMP() - INTERVAL 13 HOUR"); notified.length = 0; await ext.alertIfSilent(); await ext.alertIfSilent();
    ok('13시간 끊기면 알림 1번만', notified.length === 1);
    await q('DELETE FROM ai_usage_external_daily'); await q('DELETE FROM ai_usage_external_sync'); await push.pushOnce();

    // 화면이 읽는 숫자
    const [[admin]] = [await q("SELECT id FROM users WHERE email = 'admin@test.planq.kr'")]; const [[owner]] = [await q("SELECT id FROM users WHERE email = 'owner@test.planq.kr'")];
    const u = async (id) => { const { User } = require('../models'); const x = await User.findByPk(id); return jwt.sign({ userId: x.id, id: x.id, email: x.email, platform_role: x.platform_role, tv: x.token_version }, process.env.JWT_SECRET, { expiresIn: '5m' }); };
    const get = async (p, tok) => { const r = await fetch(`${base}/api/admin/ai-usage${p}`, { headers: tok ? { Authorization: `Bearer ${tok}` } : {} }); return { s: r.status, d: (await r.json().catch(() => ({}))).data }; };
    const at = await u(admin.id); const ot = await u(owner.id);
    for (const p of ['/overview', '/dev', '']) ok(`권한: ${p || '/'} 로그인 없음 401 · 고객 대표 403`, (await get(p)).s === 401 && (await get(p, ot)).s === 403);
    const devView = (await get('/overview', at)).d;
    ok('개발 서버에서는 운영·합계 = 모름', devView.production === null && devView.total === null && devView.development.month > 0);
    process.env.NODE_ENV = 'production';
    const pv = (await get('/overview', at)).d; const pd = (await get('/dev?days=60', at)).d;
    process.env.NODE_ENV = 'development';
    ok('운영 모양: 합계 = 운영 + 개발', Math.abs(pv.total.month - pv.production.month - pv.development.month) < 1e-6, JSON.stringify([pv.production, pv.development, pv.total]));
    ok('운영 모양: 개발 이번 달 = 개발 장부', Math.abs(pv.development.month - devView.development.month) < 0.3, `${pv.development.month} vs ${devView.development.month}`);
    ok('개발 상세 줄 합 = 총액', Math.abs(pd.rows.reduce((s, r) => s + r.cost_usd, 0) - pd.cost_usd) < 1e-6 && Math.abs(pd.cost_usd - sum(await got())) < 1e-6, `$${pd.cost_usd}`);
    ok('OpenAI 키가 없으면 실제·차이 = 모름', pv.openai_connected || (pv.openai === null && pv.diff === null));
    const main = (await get('?days=90', at)).d; const zero = main.workspaces.find((w) => w.business_id === 0);
    ok('워크스페이스 없음 세 줄 합 = 0번 줄', Math.abs(main.no_workspace.reduce((s, k) => s + k.cost_usd, 0) - zero.cost_usd) < 1e-5, main.no_workspace.map((k) => `${k.key} $${k.cost_usd.toFixed(4)}`).join(' · '));

    // 누구 몫·시험 이름
    const as = (req, f) => ctx._als.run({ req }, f);
    const req = { businessId: 6, user: { id: 9 }, headers: { 'x-planq-ai-test': 'Voice-A' } };
    ok('명시한 회사가 이김 · 우리 일은 0', as(req, () => ctx.currentOwner({ businessId: 7 }).businessId === 7 && ctx.currentOwner({}).businessId === 6 && ctx.currentOwner({ platform: true }).businessId === 0));
    ok('우리 일은 장부 이름이 갈림', ctx.currentOwner({ platform: true }).ledgerName('kb_help') === 'pf_kb_help' && ctx.currentOwner({}).ledgerName('kb_help') === 'kb_help');
    ok('시험 이름은 머리글에서', as(req, () => ctx.currentTest()) === 'voice-a' && ctx.testNameOf("a';--") === null && ctx.currentTest() === 'check-ai-usage-external');
  } finally {
    process.env.NODE_ENV = 'development';
    await q('DELETE FROM ai_usage_external_daily'); await q('DELETE FROM ai_usage_external_sync');
    const back = async (t, rows) => { for (const r of rows) await q(`INSERT INTO ${t} (${Object.keys(r).join(',')}) VALUES (${Object.keys(r).map(() => '?').join(',')})`, Object.values(r)); };
    await back('ai_usage_external_daily', keepD); await back('ai_usage_external_sync', keepS);
    for (const r of await q("SELECT DATE_FORMAT(alert_date,'%Y-%m-%d') d, level FROM ai_budget_alerts WHERE level LIKE 'dev\\_%'")) if (!keepA.includes(`${r.d}|${r.level}`)) await q('DELETE FROM ai_budget_alerts WHERE alert_date = ? AND level = ?', [r.d, r.level]);
  }
  console.log(`\n통과 ${pass} · 실패 ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('❌ 멈춤:', e); process.exit(1); });
