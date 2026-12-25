// cronalive-exempt: 플랫폼 전체 AI 비용(다른 서버 몫) — 워크스페이스 단위 작업이 아니다
// 다른 서버(개발)가 쓴 AI 비용 받기·읽기·알림 — 운영 관리자 «AI 사용량» 맨 위 (2026-12-25 · docs/AI_COST_UNIFIED_DESIGN.md)
//   ★ ai_usage_daily 에 섞지 않는다 — 운영 하루 한도(services/aiBudget)가 그 표를 더하므로 섞으면 개발 비용 때문에 고객 AI 가 멈춘다.
//   ★ 더하지 않고 **날짜를 통째로 바꾼다** — 같은 자료를 몇 번 보내도 금액이 그대로다.
//   ★ 회사·사람·질문 내용은 받지 않는다(모르는 칸이 오면 버린다).
const { sequelize } = require('../config/database');

const SERVERS = ['development'];
const FIRST_DAY = '2026-12-01';
const MAX_ROWS = 1000;
const STALE_HOURS = 12;
const ALERT_USD = [3, 1];   // 큰 것부터
const DAY = 86400000;
const utcDate = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);
const INTS = ['calls', 'blocked_calls', 'tokens_in', 'tokens_cached', 'tokens_out'];
const LIMIT = { source: 16, provider: 24, purpose: 80, model: 60 };
const NAME = /^[A-Za-z0-9_.:@-]+$/;

const bad = (code) => Object.assign(new Error(code), { code400: code });
function dateOf(v) {
  const s = String(v || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)) || utcDate(Date.parse(s)) !== s) throw bad('bad_date');
  if (s < FIRST_DAY || s > utcDate(Date.now() + DAY)) throw bad('date_out_of_range');
  return s;
}
function intOf(v, max = 1e13) {
  const n = Number(v == null ? 0 : v);
  if (!Number.isInteger(n) || n < 0 || n > max) throw bad('bad_number');
  return n;
}
function moneyOf(v) {
  const n = Number(v == null ? 0 : v);
  if (!Number.isFinite(n) || n < 0 || n > 99999) throw bad('bad_cost');
  return n.toFixed(6);
}
function rowOf(r) {
  if (!r || typeof r !== 'object') throw bad('bad_row');
  const out = {};
  for (const [k, max] of Object.entries(LIMIT)) {
    const s = String(r[k] || '');
    if (!s || s.length > max || !NAME.test(s)) throw bad(`bad_${k}`);
    out[k] = s;
  }
  for (const k of INTS) out[k] = intOf(r[k], k.startsWith('tokens') ? 1e13 : 4e9);
  out.cost_usd = moneyOf(r.cost_usd);
  return out;
}

async function storedTotals(server, transaction) {
  const [rows] = await sequelize.query(
    `SELECT DATE_FORMAT(usage_date, '%Y-%m-%d') d, SUM(calls) calls, SUM(blocked_calls) blocked, SUM(cost_usd) cost
       FROM ai_usage_external_daily WHERE server = ? GROUP BY usage_date`, { replacements: [server], transaction });
  return new Map(rows.map((r) => [r.d, { calls: Number(r.calls), blocked: Number(r.blocked), cost: Number(r.cost).toFixed(6) }]));
}
// 그저께까지는 «쓴 돈은 사실» — 개발 DB 를 옛 시점으로 되돌려 합계가 줄어든 날짜는 받은 값을 지킨다
const shrinks = (date, cost, had) => !!had && date < utcDate(Date.now() - DAY) && Number(cost) < Number(had.cost);

/**
 * 한 번 받기 — index(날짜별 합계)를 주면 다른 날짜를 돌려주고, day(하루 전체)를 주면 그 날짜를 통째로 바꾼다.
 * 잘못된 값이면 code400 을 던진다(아무것도 저장하지 않음).
 */
async function receive(body) {
  const b = body && typeof body === 'object' ? body : {};
  if (!SERVERS.includes(b.server)) throw bad('bad_server');
  const sentMs = intOf(b.sent_ms, Date.now() + 10 * 60000);
  if (!sentMs) throw bad('bad_sent_ms');
  const index = b.index == null ? null : b.index;
  if (index && (!Array.isArray(index) || index.length > 800)) throw bad('bad_index');
  const idx = (index || []).map((x) => ({ date: dateOf(x && x.date), calls: intOf(x.calls), blocked: intOf(x.blocked_calls), cost: moneyOf(x.cost_usd) }));
  let day = null;
  if (b.day != null) {
    if (!Array.isArray(b.day.rows) || b.day.rows.length > MAX_ROWS) throw bad('bad_day');
    day = { date: dateOf(b.day.date), rows: b.day.rows.map(rowOf) };
    const keys = new Set(day.rows.map((r) => `${r.source}|${r.provider}|${r.purpose}|${r.model}`.toLowerCase()));
    if (keys.size !== day.rows.length) throw bad('duplicate_row');
  }
  if (!index && !day) throw bad('empty');

  // 거래 밖에서 만든다 — 안에서 하면 공유 잠금을 쥔 채 FOR UPDATE 로 올리다 동시에 온 두 요청이 서로 막힌다(교착)
  await sequelize.query('INSERT IGNORE INTO ai_usage_external_sync (server) VALUES (?)', { replacements: [b.server] });
  const out = await sequelize.transaction(async (transaction) => {
    const q = (sql, replacements) => sequelize.query(sql, { replacements, transaction });
    const [[sync]] = await q('SELECT last_sent_ms FROM ai_usage_external_sync WHERE server = ? FOR UPDATE', [b.server]);
    if (sentMs < Number(sync.last_sent_ms)) return { ignored: 'older' };
    const have = await storedTotals(b.server, transaction);
    const res = {};
    if (day) {
      const cost = day.rows.reduce((s, r) => s + Number(r.cost_usd), 0).toFixed(6);
      if (shrinks(day.date, cost, have.get(day.date))) res.ignored = 'smaller';
      else {
        await q('DELETE FROM ai_usage_external_daily WHERE server = ? AND usage_date = ?', [b.server, day.date]);
        if (day.rows.length) {
          const cols = [...Object.keys(LIMIT), ...INTS, 'cost_usd'];
          await q(`INSERT INTO ai_usage_external_daily (server, usage_date, ${cols.join(', ')}, created_at)
            VALUES ${day.rows.map(() => `(?, ?, ${cols.map(() => '?').join(', ')}, UTC_TIMESTAMP())`).join(', ')}`,
          day.rows.flatMap((r) => [b.server, day.date, ...cols.map((c) => r[c])]));
        }
        res.stored = day.rows.length;
      }
    }
    if (index) {
      res.stale_dates = idx.filter((x) => {
        const h = have.get(x.date);
        if (h && h.calls === x.calls && h.blocked === x.blocked && h.cost === x.cost) return false;
        return !shrinks(x.date, x.cost, h);
      }).map((x) => x.date).sort().reverse();
    }
    await q(`UPDATE ai_usage_external_sync SET last_received_at = UTC_TIMESTAMP(), last_sent_ms = ?${index ? ', pending_dates = ?' : ''} WHERE server = ?`,
      index ? [sentMs, res.stale_dates.length, b.server] : [sentMs, b.server]);
    return res;
  });
  if (day && out.stored != null) alertIfReached(b.server, day.date).catch((e) => console.warn('[aiUsageExternal] 알림 실패:', e.message));
  return out;
}

// ─── 알림 (운영에서만 부르는 셈 — 개발은 메일이 꺼져 있다). 하루·단계마다 한 번, 개발을 멈추지 않는다 ───
async function claim(date, level, total) {
  const [r] = await sequelize.query('INSERT IGNORE INTO ai_budget_alerts (alert_date, level, total_usd, created_at) VALUES (?, ?, ?, NOW())',
    { replacements: [date, level, Number(total).toFixed(6)] });
  return Number(r && r.affectedRows != null ? r.affectedRows : r) > 0;
}
const unclaim = (date, level) => sequelize.query('DELETE FROM ai_budget_alerts WHERE alert_date = ? AND level = ?', { replacements: [date, level] });
async function sendOnce(date, level, total, title, lines) {
  if (!await claim(date, level, total)) return false;
  const r = await require('./platformNotify').notifyPlatformAdmins({ eventKind: 'payment', title, body: lines.join('\n'), link: '/admin/ai-usage' });
  // 보낸 사람이 하나도 없으면(오류·관리자 0명) 표시를 지워 다음 회차에 다시 시도한다
  if (!r || r.error || !(r.sent || r.skipped)) { await unclaim(date, level); return false; }
  return true;
}

async function alertIfReached(server, date) {
  if (date < utcDate(Date.now() - DAY)) return null;   // 옛 기록을 옮기는 것은 알리지 않는다
  const total = Number((await storedTotals(server)).get(date)?.cost || 0);
  const hit = ALERT_USD.find((u) => total >= u);
  if (!hit) return null;
  const [top] = await sequelize.query(
    `SELECT purpose, model, ROUND(SUM(cost_usd), 4) usd, SUM(calls) calls FROM ai_usage_external_daily
      WHERE server = ? AND usage_date = ? GROUP BY purpose, model ORDER BY SUM(cost_usd) DESC LIMIT 3`, { replacements: [server, date] });
  const sent = await sendOnce(date, `dev_${hit}`, total, `개발하면서 쓴 AI 비용이 하루 $${hit} 를 넘었습니다`, [
    `개발 서버 · ${date}(UTC) 지금까지 $${total.toFixed(2)}`, '', '가장 많이 쓴 용도:',
    ...top.map((r) => `- ${r.purpose} (${r.model}) $${r.usd} · ${r.calls}회`), '',
    '개발은 멈추지 않았습니다(개발 서버의 하루 한도 $3 는 그대로입니다). 고객 AI 에는 영향이 없습니다.']);
  if (sent) for (const u of ALERT_USD.filter((x) => x < hit)) await claim(date, `dev_${u}`, total);   // $3 을 알렸으면 $1 은 따로 보내지 않는다
  return sent ? hit : null;
}

/** 오래 안 오면 알린다 — 연결이 끊기면 위 알림도 조용해진다. 끊긴 사건마다 한 번(마지막으로 받은 날짜가 열쇠). */
async function alertIfSilent() {
  const [rows] = await sequelize.query(
    `SELECT server, DATE_FORMAT(last_received_at, '%Y-%m-%dT%H:%i:%sZ') at FROM ai_usage_external_sync
      WHERE last_received_at < UTC_TIMESTAMP() - INTERVAL ${STALE_HOURS} HOUR`);
  for (const r of rows) {
    await sendOnce(r.at.slice(0, 10), 'dev_stale', 0, `개발 서버의 AI 비용이 ${STALE_HOURS}시간 넘게 안 들어오고 있습니다`, [
      `마지막으로 받은 시각: ${r.at.slice(0, 16).replace('T', ' ')} UTC`, '',
      '그동안 «AI 사용량» 화면의 개발 금액과 $1·$3 알림이 멈춰 있습니다. 개발 서버가 꺼졌거나 연결 키가 바뀌었는지 확인해 주세요.']);
  }
}
function initAiUsageExternalCron() {
  if (!require('../utils/workerAuth').configured('AI_USAGE_INGEST')) return;
  require('node-cron').schedule('23 * * * *', () => { alertIfSilent().catch((e) => console.warn('[aiUsageExternal] 끊김 확인 실패:', e.message)); });
}

async function syncState(server) {
  const [[r]] = await sequelize.query(
    "SELECT DATE_FORMAT(last_received_at, '%Y-%m-%dT%H:%i:%sZ') at, pending_dates FROM ai_usage_external_sync WHERE server = ?", { replacements: [server] });
  return { last_received_at: (r && r.at) || null, pending_dates: r ? Number(r.pending_dates) : 0 };
}

module.exports = { receive, alertIfReached, alertIfSilent, initAiUsageExternalCron, syncState, utcDate, MAX_ROWS, NAME, LIMIT, INTS };
