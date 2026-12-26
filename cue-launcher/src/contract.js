// 서버 계약(STAGE5_DESIGN §2) — 짝짓기·기다리기·결과·멈추기·짝 끊기. Electron 없이 Node 로 돈다(스테이징 시험이 같은 모듈을 쓴다).
//   ★ 열쇠는 Authorization 머리로만 보낸다(주소·쿼리 금지). 응답 원문은 이 모듈 밖으로 내보내지 않는다 — 결과만.
'use strict';

const KINDS = ['ok', 'unauthorized', 'pending', 'rate_limited', 'not_found', 'failed', 'network'];

function createContract({ api, getToken, fetchImpl = globalThis.fetch, userAgent = 'PlanQCue/0.1' }) {
  const base = String(api).replace(/\/+$/, '') + '/api/cue-agent';
  async function send(method, path, { body, signal, auth = true } = {}) {
    const headers = { Accept: 'application/json', 'User-Agent': userAgent };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth) {
      const tok = await getToken();
      if (!tok) return { kind: 'unauthorized', status: 0, data: null, text: '' };
      headers.Authorization = `Bearer ${tok}`;
    }
    let r;
    try { r = await fetchImpl(base + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal }); }
    catch (e) {
      if (e && e.name === 'AbortError') return { kind: 'network', aborted: true, status: 0, data: null, text: '' };
      return { kind: 'network', status: 0, data: null, text: '', error: String(e && e.message || e) };
    }
    const text = await r.text().catch(() => '');
    let j = {}; try { j = JSON.parse(text); } catch (_) { /* 본문 없음 */ }
    const code = j.code || j.message || null;
    let kind = 'failed';
    if (r.status >= 200 && r.status < 300 && j.success) kind = 'ok';
    else if (r.status === 401) kind = 'unauthorized';
    else if (r.status === 403 && code === 'launcher_pending') kind = 'pending';
    else if (r.status === 429) kind = 'rate_limited';
    else if (r.status === 404) kind = 'not_found';
    return { kind, status: r.status, code, data: j.data ?? null, retryAfter: Number(j.retry_after ?? (j.data && j.data.retry_after)) || null, text };
  }
  return {
    pair: (code, { platform, appVersion, label } = {}) => send('POST', '/launcher/pair', { auth: false, body: { code, platform, app_version: appVersion, label } }),
    wait: ({ state = 'idle', ack = 0, stopAck = 0, signal } = {}) =>
      send('GET', `/launcher/wait?state=${state === 'running' ? 'running' : 'idle'}&ack=${Number(ack) || 0}&stop_ack=${Number(stopAck) || 0}`, { signal }),
    ran: (result, durationS) => send('POST', '/launcher/ran', { body: { result, duration_s: durationS } }),
    stop: () => send('POST', '/launcher/stop', { body: {} }),
    usage: (row) => send('POST', '/launcher/usage', { body: row }),
    unpair: () => send('POST', '/launcher/unpair', { body: {} }),
  };
}

module.exports = { createContract, KINDS };
