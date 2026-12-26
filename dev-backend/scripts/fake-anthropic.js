// 가짜 Anthropic 응답 서버 — 시험 전용(실제 키·비용 0). Messages API 모양만 흉내 낸다.
//   const fake = await require('./fake-anthropic').start(3019); fake.script = async (body, n, headers) => ({ ... }); fake.calls
//   대본이 돌려줄 수 있는 것: { text } · { tools:[{name,input}], text? } · { stop:'refusal'|'max_tokens' } · { status:429|500|529|401 } · { delayMs } · { usage }
//   ★ 진짜 API 처럼 거절하는 것도 흉내 낸다: 앞 대화를 고쳤으면 400 · tool_use 에 tool_result 가 없으면 400 · 강제 tool_choice 400.
'use strict';
const http = require('http');
const crypto = require('crypto');

const USAGE = { input_tokens: 900, cache_creation_input_tokens: 300, cache_read_input_tokens: 2000, output_tokens: 200 };
const send = (res, status, body, id) => { res.writeHead(status, { 'content-type': 'application/json', 'request-id': id }); res.end(JSON.stringify(body)); };
const err = (type, message) => ({ type: 'error', error: { type, message } });

function shapeError(b) {
  if (!b.model || !b.max_tokens || !Array.isArray(b.messages) || !b.messages.length) return 'model, max_tokens, messages required';
  if (b.messages[0].role !== 'user') return 'first message must be user';
  if (b.tool_choice && ['any', 'tool'].includes(b.tool_choice.type)) return 'tool_choice: type "tool" and "any" are not supported for this model.';
  if (b.temperature !== undefined || (b.thinking && b.thinking.type !== 'adaptive')) return 'unsupported parameter';
  for (let i = 0; i < b.messages.length; i += 1) {
    const m = b.messages[i];
    if (i && m.role === b.messages[i - 1].role) return 'roles must alternate';
    const uses = Array.isArray(m.content) && m.role === 'assistant' ? m.content.filter((c) => c.type === 'tool_use').map((c) => c.id) : [];
    if (!uses.length) continue;
    const next = b.messages[i + 1]; const got = next && Array.isArray(next.content) ? next.content.filter((c) => c.type === 'tool_result').map((c) => c.tool_use_id) : [];
    if (uses.some((u) => !got.includes(u))) return `tool_use ids were found without tool_result blocks`;
  }
  const marks = JSON.stringify([b.tools, b.system, b.messages]).split('"cache_control"').length - 1;
  if (marks > 4) return 'A maximum of 4 blocks with cache_control may be provided.';
  return null;
}

async function start(port, { keys = ['sk-ant-test-platform-0000000000000000', 'sk-ant-test-company-00000000000000001'] } = {}) {
  const fake = { calls: [], aborted: 0, billed: [], keys: new Set(keys), script: async () => ({ text: 'ok' }) };
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', async () => {
      const id = `req_${crypto.randomBytes(8).toString('hex')}`;
      const key = req.headers['x-api-key'] || String(req.headers.authorization || '').replace(/^Bearer /, '');   // SDK 1.x 는 Bearer 로 보낸다
      if (!fake.keys.has(key)) return send(res, 401, err('authentication_error', 'invalid x-api-key'), id);
      if (req.method === 'GET' && req.url.startsWith('/v1/models')) return send(res, 200, { data: [{ type: 'model', id: 'claude-haiku-5-5', display_name: 'x', created_at: '2026-01-01T00:00:00Z' }], has_more: false, first_id: null, last_id: null }, id);
      if (req.method !== 'POST' || !req.url.startsWith('/v1/messages')) return send(res, 404, err('not_found_error', 'no'), id);
      const body = JSON.parse(raw);
      const call = { body, key, id, at: Date.now() };
      fake.calls.push(call);
      const bad = shapeError(body);
      if (bad) { call.rejected = bad; return send(res, 400, err('invalid_request_error', bad), id); }
      let closed = false;
      res.on('close', () => { if (!res.writableEnded) { closed = true; fake.aborted += 1; } });
      const out = await fake.script(body, fake.calls.length, req.headers) || {};
      if (out.delayMs) await new Promise((r) => { setTimeout(r, out.delayMs); });
      if (closed) return undefined;
      if (out.status && out.status !== 200) return send(res, out.status, err(out.status === 401 ? 'authentication_error' : out.status === 429 ? 'rate_limit_error' : 'api_error', 'scripted'), id);
      const content = [];
      if (out.text) content.push({ type: 'text', text: out.text });
      for (const t of out.tools || []) content.push({ type: 'tool_use', id: `toolu_${crypto.randomBytes(8).toString('hex')}`, name: t.name, input: t.input || {} });
      const usage = { ...USAGE, ...(out.usage || {}) };
      fake.billed.push({ model: body.model, key, usage, id });
      return send(res, 200, { id: `msg_${id}`, type: 'message', role: 'assistant', model: body.model, content, stop_reason: out.stop || ((out.tools || []).length ? 'tool_use' : 'end_turn'), stop_sequence: null, usage }, id);
    });
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  fake.stop = () => new Promise((r) => { server.closeAllConnections(); server.close(r); });
  return fake;
}

module.exports = { start, USAGE };
