// 본인 API 키로 부르는 Anthropic Client SDK — 주소 고정(환경 변수로 다른 곳에 키를 보내지 못한다)
'use strict';
const sdk = require('@anthropic-ai/sdk');
const Anthropic = sdk.Anthropic || sdk.default || sdk;
const BASE = 'https://api.anthropic.com';

const makeClient = (apiKey, { baseURL = BASE } = {}) => new Anthropic({ apiKey, authToken: null, baseURL, maxRetries: 2, timeout: 120 * 1000 });

/** 키 확인 — 돈이 들지 않는 모델 목록 한 번. 'ok' | 'invalid' | 'unreachable' */
async function checkKey(apiKey, opts) {
  if (!/^sk-ant-[\w-]{20,}$/.test(apiKey)) return 'invalid';
  try { await makeClient(apiKey, opts).models.list({ limit: 1 }); return 'ok'; } catch (e) { return [401, 403].includes(e.status) ? 'invalid' : 'unreachable'; }
}
module.exports = { makeClient, checkKey };
