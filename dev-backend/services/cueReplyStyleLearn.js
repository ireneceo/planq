// Cue 학습 — 고객방 초안을 사람이 어떻게 고치는가 → «고객 답장 방식»(reply_style) 제안 카드
//   (2026-12-05 · docs/CUE_LEARNING_LOOP_2_DESIGN.md §3 ② · §8 Fable Q2·차단 4).
//   · 주 1회, 살아 있는 워크스페이스마다 안 쓴 고침이 3건 이상일 때만 LLM(gpt-4o-mini) 1회.
//   · 입력 최대 20건 × 600자. 결과는 pending 카드 최대 3장(대표·관리자가 확인창을 보고 켠다).
//   · 개별 사실(이메일·전화·주소·금액)이 든 제안은 버린다 — 카드 만들기 한 문(createCard 와 같은 hasCustomerFact)이 다시 거른다.
//   · 쓴 행은 mined_at 을 찍고(다음 날 정리가 지운다), 사용 원장에 비용만 남긴다(count 0 — 사람 질문 한도를 먹지 않는다).
'use strict';
const { Op } = require('sequelize');

const MIN_ROWS = 3;
const MAX_ROWS = 20;
const MAX_CHARS = 600;
const MAX_CARDS = 3;
const PENDING_CAP = 3;   // 이미 확인 기다리는 reply_style 이 이만큼이면 더 만들지 않는다

const SYSTEM = `너는 한 회사의 고객 응대 문체를 정리하는 편집자다.
아래는 AI 가 쓴 고객 답장 초안과, 직원이 그것을 고쳐 보낸 글(또는 거절한 초안)이다.
직원들이 초안을 «어떻게» 고치는지에서 반복되는 **말투·형식·순서 규칙**만 뽑아라.
- 최대 3개. 근거가 2건 이상 반복된 것만. 없으면 빈 배열.
- 고객 이름·회사·연락처·이메일·전화·주소·URL·금액·날짜·상품명 같은 개별 사실은 절대 쓰지 마라.
- 각 규칙은 title(20자 이내)과 body(한두 문장, 150자 이내).
JSON 으로만 답하라: {"rules":[{"title":"…","body":"…"}]}`;

async function learnForBusiness(businessId) {
  const { CueCorrection, CueKnowledge } = require('../models');
  const rows = await CueCorrection.findAll({
    where: { business_id: businessId, mined_at: null }, order: [['created_at', 'DESC']], limit: MAX_ROWS,
  });
  if (rows.length < MIN_ROWS) return { businessId, skipped: 'few_rows', rows: rows.length };
  const pendingNow = await CueKnowledge.count({ where: { business_id: businessId, scope: 'workspace', kind: 'reply_style', status: 'pending' } });
  if (pendingNow >= PENDING_CAP) return { businessId, skipped: 'pending_cap' };
  const planEngine = require('./plan');
  const can = await planEngine.can(businessId, 'use_cue', { actions: 1, automatic: true });
  if (!can.ok) return { businessId, skipped: 'plan_limit' };

  const sample = rows.map((r, i) => (r.action === 'edited'
    ? `#${i + 1} [고쳐 보냄]\n초안: ${String(r.original_text).slice(0, MAX_CHARS)}\n보낸 글: ${String(r.final_text || '').slice(0, MAX_CHARS)}`
    : `#${i + 1} [거절]\n초안: ${String(r.original_text).slice(0, MAX_CHARS)}`)).join('\n\n');
  const { callLLM } = require('./llm');
  const out = await callLLM({ ctx: { businessId }, purpose: 'cue_learn', json: true, fallback: '', messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: sample }] });
  if (out.fallback) return { businessId, skipped: 'llm_failed' };
  try {
    await require('./cue_orchestrator').recordUsage(businessId, 'cue_learn', out.model, out.input_tokens || 0, out.output_tokens || 0, { count: 0 });
  } catch (e) { console.warn('[cueReplyStyleLearn] usage', e.message); }

  let rules = [];
  try { rules = (JSON.parse(out.content || '{}').rules || []).slice(0, MAX_CARDS); } catch { rules = []; }
  const { hasCustomerFact, looksSecret } = require('./actions/cue_knowledge_actions');
  const { Business } = require('../models');
  const biz = await Business.findByPk(businessId, { attributes: ['owner_id'] });
  let created = 0;
  for (const r of rules.slice(0, PENDING_CAP - pendingNow)) {
    const title = String(r.title || '').trim().slice(0, 200);
    const body = String(r.body || '').trim().slice(0, 2000);
    if (!title || !body) continue;
    const txt = `${title}\n${body}`;
    if (hasCustomerFact(txt) || looksSecret(txt)) continue;   // 사실이 섞인 제안은 버린다(고치지 않는다)
    await CueKnowledge.create({
      business_id: businessId, scope: 'workspace', kind: 'reply_style', title, body,
      source: 'correction', status: 'pending', created_by: biz?.owner_id || null,
      meta: { from_rows: rows.length },
    });
    created++;
  }
  await CueCorrection.update({ mined_at: new Date() }, { where: { id: { [Op.in]: rows.map((r) => r.id) } } });
  return { businessId, rows: rows.length, created };
}

async function runReplyStyleLearning() {
  const { CueCorrection, Business } = require('../models');
  const { sequelize } = require('../config/database');
  const ids = (await CueCorrection.findAll({
    attributes: ['business_id', [sequelize.fn('COUNT', sequelize.col('id')), 'n']],
    where: { mined_at: null }, group: ['business_id'], raw: true,
  })).filter((r) => Number(r.n) >= MIN_ROWS).map((r) => r.business_id);
  // 지운 워크스페이스는 LLM 을 부르지 않는다
  const alive = (await Business.findAll({ where: { id: { [Op.in]: ids.length ? ids : [0] }, deleted_at: null }, attributes: ['id'], raw: true })).map((b) => b.id);
  const results = [];
  for (const id of alive) {
    try { results.push(await learnForBusiness(id)); } catch (e) { console.warn('[cueReplyStyleLearn] biz', id, e.message); }
  }
  const created = results.reduce((s, r) => s + (r.created || 0), 0);
  console.log(`[cueReplyStyleLearn] ${alive.length} biz, reply_style 제안 ${created}건`);
  return { businesses: alive.length, created, results };
}

module.exports = { learnForBusiness, runReplyStyleLearning, MIN_ROWS };
