// cronalive-exempt: 플랫폼 전체 외부 API 잔액·지출 읽기 — 워크스페이스 단위 아님
// 외부 AI 회사의 «실제» 숫자 읽기 (2026-12-24, Irene «얼마가 충전돼 있고 얼마가 남았는지 연동해서 … 실제 사용량도»)
//   Deepgram — 남은 잔액: GET /v1/projects/{id}/balances (키 권한 billing:read)      → DEEPGRAM_BILLING_KEY
//   OpenAI   — 실제 쓴 돈: GET /v1/organization/costs (관리자 키, 하루 단위·프로젝트별) → OPENAI_ADMIN_KEY
//              남은 잔액을 주는 공식 주소는 없다 → 넣은 잔액 − 실제 쓴 돈(services/providerCredit)
//   ★ 읽기(GET)만 한다. 관리자 키는 이 파일 밖에서 쓰지 않는다. 키·응답 원문을 로그에 남기지 않는다.
//   ★ 키가 없거나 읽기에 실패하면 null — 부르는 쪽은 옛 추정으로 돌아간다. 외부 조회가 서비스를 막지 않는다.
const DG_BASE = process.env.DEEPGRAM_API_BASE || 'https://api.deepgram.com';
const OA_BASE = process.env.OPENAI_ADMIN_BASE || 'https://api.openai.com';
const KEY_ENV = { deepgram: 'DEEPGRAM_BILLING_KEY', openai: 'OPENAI_ADMIN_KEY' };
const OK_MS = 10 * 60_000;        // 성공값을 새로 읽는 간격
const FAIL_MS = 2 * 60_000;       // 실패 뒤 다시 해 보는 간격
const STALE_MS = 60 * 60_000;     // 이보다 오래된 성공값은 쓰지 않는다(옛 잔액으로 «남음» 이라고 하지 않게)
const DAY = 86400;

const cache = {};   // provider → { value, okAt, triedAt, error, inflight }
const hasKey = (p) => !!process.env[KEY_ENV[p]];

async function getJson(url, headers) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`http_${r.status}`);
  return r.json();
}
const finite = (v, what) => { const n = Number(v); if (v == null || v === '' || !Number.isFinite(n)) throw new Error(`bad_${what}`); return n; };

async function readDeepgram() {
  const h = { Authorization: `Token ${process.env.DEEPGRAM_BILLING_KEY}` };
  const ps = (await getJson(`${DG_BASE}/v1/projects`, h)).projects || [];
  if (!ps.length) throw new Error('no_project');
  let usd = 0; let n = 0;
  for (const p of ps) {
    const b = (await getJson(`${DG_BASE}/v1/projects/${encodeURIComponent(p.project_id)}/balances`, h)).balances || [];
    for (const x of b) if (String(x.units || '').toLowerCase() === 'usd') { usd += finite(x.amount, 'amount'); n += 1; }
  }
  // 빈 목록을 0 으로 읽으면 «소진» 으로 보고 고객 녹음을 막는다 — 모르는 것은 실패다
  if (!n) throw new Error('no_usd_balance');
  return { balance_usd: usd };
}

const utcDay = (d) => Math.floor(d.getTime() / 1000 / DAY) * DAY;
/** 하루 × 프로젝트 지출. sinceSec 부터 오늘까지. */
async function readOpenai(since) {
  const h = { Authorization: `Bearer ${process.env.OPENAI_ADMIN_KEY}` };
  const now = new Date();
  const month = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) / 1000;
  const start = Math.min(month, utcDay(now) - 30 * DAY, since ? utcDay(new Date(since)) : Infinity);
  const days = []; let page = null;
  for (let i = 0; ; i += 1) {
    if (i >= 12) throw new Error('too_many_pages');   // 잘린 합계를 전체인 것처럼 내지 않는다
    const q = new URLSearchParams({ start_time: String(start), bucket_width: '1d', limit: '180' });
    q.append('group_by', 'project_id');
    if (page) q.set('page', page);
    const j = await getJson(`${OA_BASE}/v1/organization/costs?${q}`, h);
    if (!Array.isArray(j.data)) throw new Error('bad_shape');
    for (const b of j.data) for (const r of b.results || []) {
      if (String(r.amount?.currency || '').toLowerCase() !== 'usd') throw new Error('bad_currency');
      days.push({ t: finite(b.start_time, 'time'), usd: finite(r.amount.value, 'amount'), project_id: r.project_id || null });
    }
    if (!j.has_more) break;
    if (!j.next_page) throw new Error('bad_page');
    page = j.next_page;
  }
  const names = {};
  try { for (const p of (await getJson(`${OA_BASE}/v1/organization/projects?limit=100&include_archived=true`, h)).data || []) names[p.id] = p.name; } catch { /* 이름은 없어도 된다 — id 를 보인다 */ }
  const sum = (from, to = Infinity) => days.reduce((s, d) => (d.t >= from && d.t < to ? s + d.usd : s), 0);
  const today = utcDay(now);
  const by = {};
  for (const d of days) if (d.t >= month) by[d.project_id || ''] = (by[d.project_id || ''] || 0) + d.usd;
  return {
    month_usd: sum(month),
    today_usd: sum(today),
    daily_usd: sum(today - 14 * DAY, today) / 14,       // 오늘은 덜 끝난 날이라 뺀다
    since: since ? new Date(since).toISOString() : null,
    since_usd: since ? sum(utcDay(new Date(since))) : null,   // 넣은 날 하루를 통째로 센다 — 잔액이 많아 보이는 쪽으로 틀리지 않게
    projects: Object.entries(by).map(([id, usd]) => ({ name: names[id] || id || null, usd })).sort((a, b) => b.usd - a.usd),
  };
}

/**
 * 실제 값. 키가 없거나 못 읽으면 null.
 * @param {{since?:Date, wait?:boolean}} opt  wait=false 면 있는 값만 바로 돌려주고 뒤에서 새로 읽는다(녹음 시작 길처럼 기다리면 안 되는 곳)
 */
async function getLive(provider, { since = null, wait = true } = {}) {
  if (!hasKey(provider)) return null;
  const key = since ? new Date(since).toISOString() : '';
  const prev = cache[provider];
  const c = prev && prev.key === key ? prev : (cache[provider] = { key, value: null, okAt: 0, triedAt: 0, error: null, inflight: null });
  const now = Date.now();
  const due = c.error ? now - c.triedAt > FAIL_MS : now - c.okAt > OK_MS;
  if (due && !c.inflight) {
    c.triedAt = now;
    c.inflight = (provider === 'deepgram' ? readDeepgram() : readOpenai(since))
      .then((v) => { c.value = v; c.okAt = Date.now(); c.error = null; })
      .catch((e) => { c.error = String(e.message || e).slice(0, 60); console.warn(`[providerLive] ${provider} 읽기 실패: ${c.error}`); })
      .finally(() => { c.inflight = null; });
  }
  if (wait && c.inflight) await c.inflight;
  if (!c.value || Date.now() - c.okAt > STALE_MS) return null;
  return { ...c.value, at: new Date(c.okAt).toISOString() };
}
const lastError = (p) => (cache[p] ? cache[p].error : null);
const reset = () => { for (const k of Object.keys(cache)) delete cache[k]; };

module.exports = { getLive, hasKey, lastError, reset, KEY_ENV };
