// 외부 AI 실제 잔액·지출 읽기 검사 — 가짜 회사 서버로 잰다(외부 호출 0 · DB 쓰기 0). node scripts/check-provider-live.js
const http = require('http');
const assert = require('assert');
const DAY = 86400; const today = Math.floor(Date.now() / 1000 / DAY) * DAY;
let mode = 'ok'; let hits = 0; const seen = [];
const srv = http.createServer((q, r) => {
  hits += 1; seen.push(q.method);
  const send = (c, b) => { r.writeHead(c, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(b)); };
  if (mode === 'down') return send(500, {});
  if (mode === 'hang') return undefined;
  const u = new URL(q.url, 'http://x');
  if (u.pathname === '/v1/projects') return send(200, { projects: [{ project_id: 'p' }] });
  if (u.pathname.endsWith('/balances')) return send(200, { balances: mode === 'empty' ? [] : [{ amount: mode === 'zero' ? 0 : 171.5, units: 'usd' }] });
  if (u.pathname.endsWith('/organization/projects')) return send(200, { data: [{ id: 'a', name: 'PlanQ' }] });
  const res = (v, id) => ({ amount: { value: v, currency: 'usd' }, project_id: id });
  if (!u.searchParams.get('page')) return send(200, { data: [{ start_time: today - DAY, results: [res(1.5, 'a'), res(2, 'b')] }], has_more: true, next_page: 'n2' });
  return send(200, { data: [{ start_time: today, results: [res(0.5, 'a')] }], has_more: false });
});
srv.listen(0, '127.0.0.1', async () => {
  const base = `http://127.0.0.1:${srv.address().port}`;
  Object.assign(process.env, { DEEPGRAM_API_BASE: base, OPENAI_ADMIN_BASE: base });
  delete process.env.DEEPGRAM_BILLING_KEY; delete process.env.OPENAI_ADMIN_KEY;
  require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
  delete process.env.DEEPGRAM_BILLING_KEY; delete process.env.OPENAI_ADMIN_KEY;
  const pc = require('../services/providerCredit'); const live = require('../services/providerLive');
  const { ProviderCredit } = require('../models');
  let row = null; ProviderCredit.findOne = async () => row;     // DB 행 대신 — 쓰지 않는다
  const mk = (usd) => ({ balance_start_usd: usd, balance_start_at: new Date((today - DAY) * 1000 + 3600e3), baseline_spent_usd: 0, block_on_empty: true, unit_price_usd: null });
  let n = 0; const ok = (name, c) => { assert(c, name); n += 1; console.log('✅', name); };
  let code = 0;
  try {
    row = mk(1e6); let s = await pc.status('deepgram');
    ok('키 없음 → 외부 호출 0 · 옛 추정', hits === 0 && !s.live && s.balance_start_usd === 1e6);
    process.env.DEEPGRAM_BILLING_KEY = 'k'; process.env.OPENAI_ADMIN_KEY = 'k';
    row = null; s = await pc.status('deepgram');
    ok('Deepgram 실제 잔액 171.5 (넣은 값 없어도)', s.live && s.configured && s.remaining_usd === 171.5 && !s.blocked);
    live.reset(); mode = 'zero'; row = mk(100); s = await pc.status('deepgram');
    ok('Deepgram 실제 0 → 막음 · 추정 100 을 이긴다', s.blocked && !(await pc.allow('deepgram')).ok);
    live.reset(); mode = 'empty'; row = mk(1e6); s = await pc.status('deepgram');
    ok('빈 잔액 목록 → 0 이 아니라 추정', !s.live && s.live_key_set && !s.blocked);
    live.reset(); mode = 'down'; ok('회사 오류 → 추정 · 녹음 안 막음', (await pc.allow('deepgram')).ok && !(await pc.status('deepgram')).live);
    live.reset(); mode = 'hang'; const t = Date.now(); const a = await pc.allow('deepgram');
    ok(`응답 없음 → 녹음 시작 길은 안 기다림(${Date.now() - t}ms)`, a.ok && Date.now() - t < 1500);
    live.reset(); mode = 'ok'; row = mk(10); s = await pc.status('openai');
    ok('OpenAI 두 쪽 합 4 → 남음 6', s.live && s.spent_usd === 4 && s.remaining_usd === 6 && s.days_left > 0);
    ok('프로젝트 이름·합', s.projects.reduce((x, p) => x + p.usd, 0) === s.month_usd && s.projects.some((p) => p.name === 'PlanQ') && s.projects.some((p) => p.name === 'b'));
    row = mk(3); s = await pc.status('openai');
    ok('넣은 잔액보다 많이 씀 = 충전됨 → 남음 모름 · 경보 없음', s.topped_up && s.remaining_usd === null && !s.blocked && pc.alertStageFor(s.days_left, s.remaining_usd) === null);
    ok('대조군: 0 이면 경보 단계 0', pc.alertStageFor(null, 0) === 0);
    ok('읽기(GET)만', seen.every((m) => m === 'GET'));
    console.log(`통과 ${n}`);
  } catch (e) { code = 1; console.error('❌', e.message); }
  process.exit(code);
});
