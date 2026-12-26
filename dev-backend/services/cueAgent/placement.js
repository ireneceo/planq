// 새 일감이 «어디서 · 누구 키로» 도나 — 판정 한 곳 (docs/cue-agent/STAGE6_DESIGN.md §2-1·§4-3)
//   실행 자리는 사람이 고른 값이고 만든 뒤 바뀌지 않는다. 모델이 정하지 않는다.
'use strict';
const flag = require('../cueAgentFlag');
const cfg = require('../../config/cueAgentRun');
const access = require('./agentAccess');
const meter = require('./agentMeter');

const no = (reason, status = 409) => ({ ok: false, reason, status });
const STATUS = { agent_member_not_enabled: 403, agent_member_left: 403 };

async function forNewJob({ businessId, userId, execPlace }) {
  if (execPlace !== undefined && execPlace !== null && !['server', 'pc'].includes(execPlace)) return no('exec_place_invalid', 400);
  const serverOn = flag.serverRunOn();
  const place = execPlace || (serverOn ? 'server' : 'pc');   // 서버 실행이 꺼진 동안은 1~5단계 그대로(PC)
  const a = await access.canRun(businessId, userId);
  if (!a.ok) return no(a.reason, STATUS[a.reason] || 409);
  if (place === 'pc') {
    if (execPlace === 'pc' && serverOn && !(await hasLauncher(businessId, userId))) return no('launcher_required');
    return { ok: true, execPlace: 'pc', keySource: 'personal' };
  }
  if (!serverOn) return no('agent_server_off');
  const CueAgentConsent = require('../../models/CueAgentConsent');
  if (!(await CueAgentConsent.findOne({ where: { business_id: businessId, user_id: userId, consent_kind: 'server_run', text_version: cfg.CONSENT_VERSION, revoked_at: null } }))) return no('agent_consent_required');
  const keySource = await meter.pickKeySource(businessId, a.settings);
  const c = await meter.check({ businessId, userId, keySource });
  return c.ok ? { ok: true, execPlace: 'server', keySource } : no(c.reason);
}

/** 다시 하기 — 자리와 키는 처음 정한 그대로, 지금도 쓸 수 있는지만 다시 본다 */
async function forResume(job) {
  const a = job.exec_place === 'server'
    ? await meter.check({ businessId: job.business_id, userId: job.run_as_user_id, keySource: job.key_source })
    : await access.canRun(job.business_id, job.run_as_user_id);
  return a.ok ? { ok: true } : no(a.reason, STATUS[a.reason] || 409);
}

async function hasLauncher(businessId, userId) {
  return !!(await require('../../models/CueAgentLauncher').findOne({ where: { business_id: businessId, user_id: userId, state: 'confirmed', revoked_at: null }, attributes: ['id'] }));
}

module.exports = { forNewJob, forResume };
