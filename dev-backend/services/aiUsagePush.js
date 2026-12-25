// cronalive-exempt: 서버 전체 AI 비용 합계 보내기 — 워크스페이스 단위 작업이 아니다
// 개발 서버의 AI 비용 «합계» 를 운영으로 보낸다 — 10분마다 (2026-12-25 · docs/AI_COST_UNIFIED_DESIGN.md §2)
//   회사·사람 번호는 접어서 뺀다. 날짜별 합계(index)를 먼저 보내 운영이 «다르다» 고 한 날짜만 하루치를 통째로 보낸다 —
//   처음 연결하면 12-05 이후 옛 기록도 같은 길로 가고, 놓친 날도 다음 회차에 스스로 맞는다.
//   켜지는 조건: 운영이 아님 + .env AI_USAGE_PUSH_URL·AI_USAGE_PUSH_TOKEN. 실패해도 개발은 그대로(다음 회차).
const { sequelize } = require('../config/database');
const { MAX_ROWS, NAME, LIMIT, INTS } = require('./aiUsageExternal');

const SERVER = 'development';
const enabled = () => process.env.NODE_ENV !== 'production' && !!process.env.AI_USAGE_PUSH_URL && !!process.env.AI_USAGE_PUSH_TOKEN;

async function buildIndex() {
  const [rows] = await sequelize.query(
    `SELECT DATE_FORMAT(usage_date, '%Y-%m-%d') date, SUM(calls) calls, SUM(blocked_calls) blocked_calls, SUM(cost_usd) cost_usd
       FROM ai_usage_daily GROUP BY usage_date ORDER BY usage_date DESC LIMIT 800`);
  return rows.map((r) => ({ date: r.date, calls: Number(r.calls), blocked_calls: Number(r.blocked_calls), cost_usd: String(r.cost_usd) }));
}

const clean = (v, k) => { const s = String(v || 'unknown').slice(0, LIMIT[k]); return NAME.test(s) ? s : (s.replace(/[^A-Za-z0-9_.:@-]/g, '-') || 'unknown'); };
async function buildDay(date) {
  const names = Object.keys(LIMIT);
  const [raw] = await sequelize.query(
    `SELECT ${names.join(', ')}, ${INTS.map((c) => `SUM(${c}) ${c}`).join(', ')}, SUM(cost_usd) cost_usd
       FROM ai_usage_daily WHERE usage_date = ? GROUP BY ${names.join(', ')} ORDER BY SUM(cost_usd) DESC, SUM(calls) DESC`, { replacements: [date] });
  const out = new Map();
  raw.forEach((r, i) => {
    // 줄이 너무 많으면 작은 것부터 «other» 로 접는다 — 합계는 지킨다
    const row = i < MAX_ROWS - 50 ? Object.fromEntries(names.map((k) => [k, clean(r[k], k)]))
      : { source: clean(r.source, 'source'), provider: clean(r.provider, 'provider'), purpose: 'other', model: 'other' };
    const key = names.map((k) => row[k]).join('|').toLowerCase();
    const cur = out.get(key) || { ...row, ...Object.fromEntries(INTS.map((c) => [c, 0])), micro: 0 };
    for (const c of INTS) cur[c] += Number(r[c]);
    cur.micro += Math.round(Number(r.cost_usd) * 1e6);
    out.set(key, cur);
  });
  return { date, rows: [...out.values()].map(({ micro, ...r }) => ({ ...r, cost_usd: (micro / 1e6).toFixed(6) })) };
}

async function post(payload) {
  const r = await fetch(process.env.AI_USAGE_PUSH_URL, {
    method: 'POST', signal: AbortSignal.timeout(20000), redirect: 'error',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.AI_USAGE_PUSH_TOKEN}` },
    body: JSON.stringify({ server: SERVER, sent_ms: Date.now(), ...payload }),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || !j.success) throw Object.assign(new Error(`http_${r.status} ${(j && j.message) || ''}`.trim()), { status: r.status });
  return j.data;
}

let running = false;
async function pushOnce() {
  if (!enabled() || running) return null;
  running = true;
  try {
    const { stale_dates: stale = [] } = await post({ index: await buildIndex() });
    let sent = 0;
    for (const date of stale) {   // 최신 날짜부터 · 하나가 거절돼도 나머지는 간다
      try { await post({ day: await buildDay(date) }); sent += 1; } catch (e) {
        if (e.status !== 400) throw e;
        console.warn(`[aiUsagePush] ${date} 거절됨: ${e.message}`);
      }
    }
    if (stale.length) await post({ index: await buildIndex() });   // 남은 «안 맞은 날짜» 수를 화면에 남긴다
    return { stale: stale.length, sent };
  } catch (e) {
    console.warn('[aiUsagePush] 보내기 실패(다음 회차에 다시):', e.message);
    return { error: e.message };
  } finally { running = false; }
}

function initAiUsagePushCron() {
  if (!enabled()) return;
  require('node-cron').schedule('*/10 * * * *', () => { pushOnce(); });
  setTimeout(() => { pushOnce(); }, 60_000).unref();
}

module.exports = { pushOnce, buildIndex, buildDay, initAiUsagePushCron };
