// AI 로 나가는 비밀번호 가림 검사 (D165) — 가짜 OpenAI·가짜 Anthropic 을 띄워 **실제로 나간 본문**을 본다. 과금 없음.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const http = require('http');
let bad = 0; const t = (n, ok, x = '') => { if (!ok) bad += 1; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : String(x).slice(0, 300)); };
const SECRETS = ['Sunny2024!', 'sk-abcdefghijklmnop1234', '4111 1111 1111 1111', '900101-1234567', '-----BEGIN PRIVATE KEY-----\nMIIabcDEF\n-----END PRIVATE KEY-----'];
const TEXT = `와이파이 비밀번호: ${SECRETS[0]} 이고 키는 ${SECRETS[1]}, 카드 ${SECRETS[2]} 주민 ${SECRETS[3]} 입니다. ${SECRETS[4]} 끝`;
const PLAIN = '2027-01-01 13:30 회의 · 합계 1 234 567 890 123 원 · 계좌 3333-01-1234567 · 데이터를 암호화해서 보관 · 비밀번호는 8자 이상 · https://planq.kr/s/0123456789abcdef4111111111111111?token=abc12345 · shipping 010-1234-5678';
(async () => {
  let seen = ''; let reply = (b) => b.messages.at(-1).content;
  const srv = http.createServer((q, r) => { let d = ''; q.on('data', (c) => { d += c; }); q.on('end', () => {
    seen = d; const b = JSON.parse(d || '{}'); r.setHeader('content-type', 'application/json');
    if (/embeddings/.test(q.url)) return r.end(JSON.stringify({ data: [{ embedding: [1] }], usage: {} }));
    if (/v1\/messages/.test(q.url)) return r.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } }));
    const c = reply(b);
    if (b.stream) { r.setHeader('content-type', 'text/event-stream'); for (const ch of c.match(/[\s\S]{1,2}/g)) r.write(`data: ${JSON.stringify({ choices: [{ delta: { content: ch } }] })}\n\n`); return r.end('data: [DONE]\n\n'); }
    return r.end(JSON.stringify({ choices: [{ message: { content: c }, finish_reason: 'stop' }], usage: {} }));
  }); }).listen(0);
  await new Promise((r) => srv.once('listening', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  process.env.ANTHROPIC_BASE_URL = base; process.env.OPENAI_API_KEY = 'x';
  const real = global.fetch; global.fetch = (u, o) => real(String(u).replace(/^https:\/\/api\.openai\.com/, base), o);
  const llm = require('../services/llm'); const S = require('../services/secretMask');
  require('../services/aiBudget').record = () => {};
  const clean = (s) => SECRETS.every((v) => !s.includes(v) && !s.includes('MIIabcDEF')); const ctx = { platform: true };
  let r = await llm.callLLM({ purpose: 'generic', ctx, messages: [{ role: 'system', content: '요약' }, { role: 'user', content: TEXT }] });
  t('요약: 나간 본문에 없음', seen && clean(seen), seen); t('요약: 답에도 없음', clean(r.content)); t('가렸다고 알림', /가렸습니다/.test(seen));
  r = await llm.callLLM({ purpose: 'translation', ctx, messages: [{ role: 'system', content: '번역' }, { role: 'user', content: TEXT }] });
  t('번역: 나간 본문에 없음', clean(seen), seen); t('번역: 값이 돌아옴', r.content === TEXT, r.content);
  reply = (b) => JSON.stringify({ t: b.messages.at(-1).content });
  r = await llm.callLLM({ purpose: 'translation', json: true, ctx, messages: [{ role: 'user', content: 'password: a"b\\1c' + ' / ' + TEXT }] });
  t('번역(JSON): 깨지지 않음', (() => { try { return JSON.parse(r.content).t.includes(SECRETS[0]); } catch { return false; } })(), r.content);
  reply = (b) => b.messages.at(-1).content; let got = '';
  await llm.callLLM({ purpose: 'translation', ctx, onDelta: (d) => { got += d; }, messages: [{ role: 'user', content: TEXT }] });
  t('번역(흘려 받기): 값이 돌아옴', got === TEXT, got);
  await llm.embed(TEXT, { ctx }); t('임베딩: 나간 본문에 없음', clean(seen), seen);
  await llm.callLLM({ purpose: 'generic', ctx, messages: [{ role: 'user', content: PLAIN }] });
  t('보통 글은 그대로', JSON.parse(seen).messages.at(-1).content === PLAIN && !/가렸습니다/.test(seen), seen);
  const c = require('../services/cueAgent/agentClient').clientFor('k');
  await c.messages.create({ model: 'x', max_tokens: 5, messages: [{ role: 'user', content: TEXT }, { role: 'assistant', content: [{ type: 'text', text: 'a' }] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'u', content: TEXT }] }] }).withResponse();
  t('에이전트(Anthropic): 나간 본문에 없음', clean(seen) && seen.includes('가림'), seen);
  const d = S.maskDeep({ ok: true, url: 'https://planq.kr/s/4111111111111111', id: '4111111111111111', body: TEXT });
  t('외부 AI 앱 응답: 글만 가리고 링크·번호는 그대로', clean(d.body) && d.url.endsWith('4111111111111111') && d.id === '4111111111111111');
  const w = await require('../services/agent/execute').runTool({ provider: 'x', businessId: 1, userId: 1, scopes: [] }, 'update_document', { body: `a ${S.MASK}` });
  t('가려진 글 되쓰기 거절', w.ok === false && /masked_secret/.test(JSON.stringify(w)), JSON.stringify(w));
  t('양성 대조(가림을 안 거치면 보임)', !clean(JSON.stringify({ c: TEXT })));
  console.log(`[ai-mask] 실패 ${bad}`); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
