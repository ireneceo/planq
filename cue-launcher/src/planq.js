// PlanQ 연결 — 브라우저에서 한 번 허락(OAuth + PKCE · 이 PC 안 주소로 돌아옴) → 도구 부르기 (STAGE5 §3-3 · STAGE6 §1-2)
//   ★ 토큰은 store(맥 키체인으로 잠근 파일)에만 둔다. 주소·기록·오류 글에 넣지 않는다.
//   ★ 새로 받기는 한 번에 하나 — 겹치면 옛 토큰을 두 번 써서 연결이 통째로 닫힌다(서버의 탈취 의심 규칙).
'use strict';
const crypto = require('crypto');
const http = require('http');

const b64 = (b) => b.toString('base64url');
class NeedConnect extends Error { constructor(why) { super('connection_required'); this.why = why; } }
class Unreachable extends Error {}

function createPlanq({ origin, store, publicId, fetchImpl = globalThis.fetch, now = () => Date.now() }) {
  const issuer = String(origin.issuer).replace(/\/+$/, '');
  const resource = origin.resource || origin.mcp;   // 시험 서버만 다르다
  let refreshing = null; let rpc = 0;

  async function post(url, body, { form, headers, signal } = {}) {
    try {
      return await fetchImpl(url, {
        method: 'POST', signal: signal || AbortSignal.timeout(60000),
        headers: { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json', Accept: 'application/json, text/event-stream', ...headers },
        body: form ? new URLSearchParams(body).toString() : JSON.stringify(body),
      });
    } catch (e) { if (signal && signal.aborted) throw e; throw new Unreachable('network'); }
  }
  const keep = (client, t) => store.set('planq', { client_id: client, access: t.access_token, refresh: t.refresh_token, until: now() + (Number(t.expires_in) || 900) * 1000 });

  /** 브라우저로 한 번 허락받기. open(url) 은 껍데기가 준다. */
  async function connect({ open, timeoutMs = 5 * 60 * 1000 }) {
    const verifier = b64(crypto.randomBytes(48)); const state = b64(crypto.randomBytes(24));
    let done; const got = new Promise((r) => { done = r; });
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      const mine = u.pathname === '/callback' && u.searchParams.get('state') === state;   // 다른 창이 보낸 답은 버린다
      res.writeHead(mine ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' });
      res.end(mine ? '<meta charset="utf-8"><title>PlanQ Cue</title><p style="font:16px sans-serif;margin:40px">PlanQ Cue — 이 창을 닫아도 돼요. / You can close this window.</p>' : '');
      if (mine) done({ code: u.searchParams.get('code') });
    });
    await new Promise((ok, no) => { server.once('error', no); server.listen(0, '127.0.0.1', ok); });
    const redirect = `http://127.0.0.1:${server.address().port}/callback`;
    const timer = setTimeout(() => done({ code: null }), timeoutMs);
    try {
      const reg = await post(`${issuer}/register`, { client_name: 'PlanQ Cue', redirect_uris: [redirect], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] });
      if (!reg.ok) throw new Unreachable(`register_${reg.status}`);
      const { client_id: client } = await reg.json();
      const q = new URLSearchParams({ response_type: 'code', client_id: client, redirect_uri: redirect, state, code_challenge: b64(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', resource });
      await open(`${issuer}/authorize?${q}`);
      const { code } = await got;
      if (!code) return { ok: false };
      const t = await post(`${issuer}/token`, { grant_type: 'authorization_code', code, code_verifier: verifier, client_id: client, redirect_uri: redirect, resource }, { form: true });
      if (!t.ok) return { ok: false };
      keep(client, await t.json());
      return { ok: true };
    } finally { clearTimeout(timer); server.close(); server.closeAllConnections(); }
  }

  async function refresh() {
    const cur = store.get('planq');
    if (!cur || !cur.refresh) throw new NeedConnect('none');
    const t = await post(`${issuer}/token`, { grant_type: 'refresh_token', refresh_token: cur.refresh, client_id: cur.client_id, resource }, { form: true });
    if (t.status === 400 || t.status === 401) { store.set('planq', null); throw new NeedConnect('refused'); }
    if (!t.ok) throw new Unreachable(`token_${t.status}`);
    keep(cur.client_id, await t.json());
  }
  async function access(force) {
    const cur = store.get('planq');
    if (!cur) throw new NeedConnect('none');
    if (!force && cur.until - now() > 60000) return cur.access;
    refreshing = refreshing || refresh().finally(() => { refreshing = null; });
    await refreshing;
    return store.get('planq').access;
  }

  async function ask(method, params, { signal, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
    for (let n = 0; ; n += 1) {
      const r = await post(origin.mcp, { jsonrpc: '2.0', id: (rpc += 1), method, params }, { signal, headers: { Authorization: `Bearer ${await access(n > 0 && n < 2)}`, 'X-PlanQ-Launcher': publicId() || '' } });
      if (r.status === 401 && n < 1) continue;
      if (r.status === 401) throw new NeedConnect('refused');
      if (r.status === 429 && n < 4) { await wait(15000); continue; }
      if (!r.ok) throw new Unreachable(`mcp_${r.status}`);
      const raw = await r.text();
      const line = raw.startsWith('{') ? raw : (raw.split('\n').find((l) => l.startsWith('data:')) || '').slice(5);
      let j; try { j = JSON.parse(line); } catch { throw new Unreachable('mcp_body'); }
      if (j.error) throw new Unreachable(`rpc_${j.error.code}`);
      return j.result;
    }
  }
  return {
    connect,
    connected: () => !!store.get('planq'),
    forget: () => store.set('planq', null),
    tools: async (o) => (await ask('tools/list', {}, o)).tools || [],
    /** 도구 한 번 — PlanQ 답 봉투 { ok, … } 그대로 */
    call: async (name, args, o) => {
      const r = await ask('tools/call', { name, arguments: args || {} }, o);
      if (r.structuredContent) return r.structuredContent;
      try { return JSON.parse(r.content[0].text); } catch { return { ok: false, error: { code: 'VALIDATION_ERROR', message: String((r.content && r.content[0] && r.content[0].text) || 'failed').slice(0, 500) } }; }
    },
  };
}
module.exports = { createPlanq, NeedConnect, Unreachable };
