// Cue 에이전트 — Anthropic API 손잡이 **한 곳** (docs/cue-agent/STAGE6_DESIGN.md §1-1 · Messages API, Claude Code 아님)
//   우리 키 = 서버 env ANTHROPIC_API_KEY. 회사 키 = 설정 표의 암호문을 쓰는 순간에만 푼다(캐시 없음).
//   ANTHROPIC_BASE_URL 은 시험(가짜 응답 서버)용 — 운영에서는 무시한다.
//   ★ authToken·프로필 자동 읽기를 끈다 — 이 서버에 다른 용도로 로그인된 자격을 제품이 집어 쓰지 않게.
'use strict';
const { default: Anthropic } = require('@anthropic-ai/sdk');
const { LIMITS } = require('../../config/cueAgentRun');
const { maskPrecise } = require('../secretMask');

const OFFICIAL = 'https://api.anthropic.com';
const baseURL = () => (process.env.NODE_ENV !== 'production' && process.env.ANTHROPIC_BASE_URL) || OFFICIAL;

function clientFor(apiKey, opts = {}) {
  if (!apiKey) { const e = new Error('agent_key_missing'); e.code = 'agent_key_missing'; throw e; }
  const client = new Anthropic({ apiKey, authToken: null, baseURL: baseURL(), maxRetries: LIMITS.sdkRetries, timeout: LIMITS.requestMs, ...opts });
  // 비밀번호·키는 내보내지 않는다(D165). 모델이 쓴 글(assistant)은 서명된 블록이 있어 건드리지 않는다 — 받은 적 없는 값은 쓸 수도 없다.
  const create = client.messages.create.bind(client.messages);
  client.messages.create = (params, o) => create({ ...params, messages: (params.messages || []).map(maskTurn) }, o);
  return client;
}
function maskTurn(m) {
  if (m.role === 'assistant') return m;
  const one = (t) => maskPrecise(t).text;
  const part = (b) => {
    if (b.type === 'text') return { ...b, text: one(b.text) };
    if (b.type === 'tool_result') return { ...b, content: typeof b.content === 'string' ? one(b.content) : Array.isArray(b.content) ? b.content.map(part) : b.content };
    return b;
  };
  return { ...m, content: typeof m.content === 'string' ? one(m.content) : (m.content || []).map(part) };
}

/** 키가 살아 있나 — 모델 목록 1회(과금 없음). 'ok' | 'invalid' | 'unknown'(그쪽 장애·끊김 — 키 탓으로 돌리지 않는다) */
async function checkKey(apiKey) {
  try {
    await clientFor(apiKey, { maxRetries: 1, timeout: 15000 }).models.list({ limit: 1 });
    return 'ok';
  } catch (e) {
    return e instanceof Anthropic.APIError && (e.status === 401 || e.status === 403) ? 'invalid' : 'unknown';
  }
}

module.exports = { maskTurn, Anthropic, clientFor, checkKey };
