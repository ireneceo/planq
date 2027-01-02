// AI 금액 계산 검사 — 캐시 쓰기 요금 · 시스템 틀 비교 값의 «누구 몫» (2027-01-02 · docs/AI_COST_UNIFIED_DESIGN.md §11)
//   node scripts/check-ai-cost-calc.js          1부 = 손계산 대조(비용 0)
//   node scripts/check-ai-cost-calc.js --live   2부 = 진짜 호출 3번 + 임베딩 1번(약 $0.001) 뒤 장부 줄과 요금표 손계산 대조 · 개발에서만
const path = require('path');
process.chdir(path.join(__dirname, '..'));
process.env.PLANQ_AI_TEST = `cost-calc-${Date.now().toString(36)}`;   // 이 실행만의 장부 줄
require('dotenv').config({ quiet: true });
const { costOf } = require('../services/llmPricing');

let bad = 0;
const eq = (name, got, want, eps = 1e-12) => { const ok = Math.abs(got - want) <= eps; if (!ok) bad += 1; console.log(`${ok ? '✅' : '❌'} ${name} — ${got} (손계산 ${want})`); };
const M = 1e6;

// 1부 — 금액은 숫자로 직접 적는다(표를 읽어 계산하면 표가 틀려도 초록이다)
eq('luna 쓰기 2122 + 일반 3 + 출력 4', costOf('gpt-6-luna', 2125, 0, 4, { cacheWriteTokens: 2122 }), (3 * 0.10 + 2122 * 0.125 + 4 * 0.50) / M);
eq('luna 적중 2122', costOf('gpt-6-luna', 2125, 2122, 4), (3 * 0.10 + 2122 * 0.01 + 4 * 0.50) / M);
eq('terra 적중 1000 + 쓰기 500 + 일반 100', costOf('gpt-6.1-terra', 1600, 1000, 10, { cacheWriteTokens: 500 }), (100 * 1 + 1000 * 0.05 + 500 * 1.25 + 10 * 5) / M);
eq('쓰기 칸 없음 = 예전 금액', costOf('gpt-5.1', 2120, 1000, 10), (1120 * 1.25 + 1000 * 0.125 + 10 * 10) / M);
eq('0 토큰', costOf('gpt-6-luna', 0, 0, 0, { cacheWriteTokens: 0 }), 0);
eq('음수·글자는 0', costOf('gpt-6-luna', 100, 0, 0, { cacheWriteTokens: -5 }) + costOf('gpt-6-luna', 100, 0, 0, { cacheWriteTokens: 'x' }), 200 * 0.10 / M);
eq('적중+쓰기가 입력보다 크면 입력까지만', costOf('gpt-6-luna', 100, 60, 0, { cacheWriteTokens: 90 }), (60 * 0.01 + 40 * 0.125) / M);
eq('모르는 모델·한도 원장 = 0', costOf('nope', 100, 0, 0, { cacheWriteTokens: 100, unknown: 'zero' }), 0);
eq('모르는 모델·장부 = 가장 비싼 단가의 1.25배', costOf('nope', 100, 0, 0, { cacheWriteTokens: 100 }), 100 * 2.5 * 1.25 / M);

async function live() {
  if (process.env.NODE_ENV === 'production') throw new Error('운영에서는 --live 를 돌리지 않는다');
  const { sequelize } = require('../config/database'); sequelize.options.logging = false;
  const q = async (s, r) => (await sequelize.query(s, { replacements: r }))[0];
  const test = `%@${process.env.PLANQ_AI_TEST}`;
  // 게이트웨이가 받은 응답의 usage 를 그대로 엿듣는다 — 우리 코드가 읽은 값이 아니라 OpenAI 가 준 값으로 손계산한다
  const usages = []; const real = global.fetch;
  global.fetch = async (...a) => {
    const r = await real(...a);
    if (String(a[0]).includes('/chat/completions')) {
      const t = await r.clone().text();
      for (const l of t.startsWith('{') ? [t] : t.split('\n').filter((x) => x.startsWith('data: {')).map((x) => x.slice(6))) { const u = JSON.parse(l).usage; if (u) usages.push(u); }
    }
    return r;
  };
  const { callLLM } = require('../services/llm');
  const long = `${process.env.PLANQ_AI_TEST} ${Array.from({ length: 300 }, (_, i) => `item ${i} alpha beta gamma.`).join(' ')}`;
  const messages = (k) => [{ role: 'system', content: k + long }, { role: 'user', content: 'say ok' }];
  const first = await callLLM({ purpose: 'generic', messages: messages('a'), ctx: { platform: true } });
  await new Promise((r) => setTimeout(r, 1500));
  await callLLM({ purpose: 'generic', messages: messages('a'), ctx: { platform: true } });
  await callLLM({ purpose: 'generic', messages: messages('b'), ctx: { platform: true }, onDelta: () => {} });   // 흘려 받기
  await new Promise((r) => setTimeout(r, 1000));
  const hand = usages.reduce((s, u) => { const d = u.prompt_tokens_details; return s + ((u.prompt_tokens - d.cached_tokens - d.cache_write_tokens) * 0.10 + d.cached_tokens * 0.01 + d.cache_write_tokens * 0.125 + u.completion_tokens * 0.50) / M; }, 0);
  const writes = usages.map((u) => u.prompt_tokens_details.cache_write_tokens);
  console.log('   호출별 쓰기·적중:', writes.join('/'), '·', usages.map((u) => u.prompt_tokens_details.cached_tokens).join('/'));
  if (usages.length !== 3 || !(writes[0] > 1000 && writes[2] > 1000)) { bad += 1; console.log('❌ 쓰기가 일어나지 않아 재지 못함'); }
  if (!(first.cache_write_tokens > 1000)) { bad += 1; console.log('❌ 게이트웨이 반환에 cache_write_tokens 가 없다'); }
  const [led] = await q('SELECT SUM(cost_usd) usd, SUM(calls) calls FROM ai_usage_daily WHERE purpose LIKE ? AND model = ?', [test, 'gpt-6-luna']);
  eq(`장부(${led.calls}회) = OpenAI usage 손계산`, Number(led.usd), hand, 0.0000016);   // 장부는 호출마다 소수 6자리 반올림

  // 시스템 틀 하나 다시 계산 → pf_embed · 회사 0
  const { TaskTemplate } = require('../models');
  const tpl = await TaskTemplate.findOne({ where: { is_system: true, business_id: null } });
  const ok = tpl && await require('../services/templateEmbedding').recomputeTemplateEmbedding(tpl.id);
  await new Promise((r) => setTimeout(r, 500));
  const rows = await q("SELECT business_id, purpose, calls FROM ai_usage_daily WHERE purpose LIKE ? AND model LIKE 'text-embedding%'", [test]);
  const good = ok && rows.length === 1 && rows[0].business_id === 0 && rows[0].purpose.startsWith('pf_embed@');
  if (!good) bad += 1;
  console.log(`${good ? '✅' : '❌'} 시스템 틀 ${tpl && tpl.id} 비교 값 →`, JSON.stringify(rows));
  await sequelize.close();
}

(async () => {
  if (process.argv.includes('--live')) await live();
  console.log(bad ? `❌ ${bad}건` : '✅ 모두 맞음'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
