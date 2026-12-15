// Cue 에이전트 이벤트(진행 로그·질문·답·Cue 방 글) 쓰기 — 이 파일 한 곳 (§2-1)
//   seq = 방(business,user)별 증가. UNIQUE(business_id,user_id,seq) 에 부딪히면 다시 매겨 넣는다(최대 5번).
//   글만 받는다 — 2000자로 자르고, meta 는 허용한 키만.
'use strict';
const CueAgentJobEvent = require('../../models/CueAgentJobEvent');
const { sequelize } = require('../../config/database');

const META_KEYS = ['reason', 'from', 'to', 'template', 'options', 'approval_id', 'decision'];
function cleanMeta(meta) {
  if (!meta || typeof meta !== 'object') return null;
  const out = {};
  for (const k of META_KEYS) if (meta[k] !== undefined) out[k] = meta[k];
  return Object.keys(out).length ? out : null;
}

async function append({ businessId, userId, jobId = null, kind, actor, text = null, meta = null, transaction }) {
  const row = {
    business_id: businessId, user_id: userId, job_id: jobId, kind, actor,
    text: text == null ? null : String(text).slice(0, 2000), meta: cleanMeta(meta),
  };
  for (let i = 0; i < 5; i += 1) {
    const [[m]] = await sequelize.query(
      'SELECT COALESCE(MAX(seq),0) s FROM cue_agent_job_events WHERE business_id=? AND user_id=?',
      { replacements: [businessId, userId], transaction });
    try {
      return await CueAgentJobEvent.create({ ...row, seq: Number(m.s) + 1 }, { transaction });
    } catch (e) {
      if (e.name !== 'SequelizeUniqueConstraintError') throw e;
    }
  }
  throw new Error('cue_event_seq_busy');
}

function serialize(ev) {
  return { id: ev.id, job_id: ev.job_id, seq: Number(ev.seq), kind: ev.kind, actor: ev.actor, text: ev.text, meta: ev.meta, created_at: ev.created_at };
}

module.exports = { append, serialize };
