// Cue 에이전트를 «쓸 수 있나» — 판정 한 곳 (docs/cue-agent/STAGE6_DESIGN.md §4-3 1 · §2-9)
//   기본은 «아무도 못 씀». 회사 설정(마법사)을 끝냈고, 관리자가 켠 사람이고, 지금도 그 회사 사람이며, 무료 요금제가 아니어야 한다.
//   일감 만들 때 · 다시 할 때 · 서버 실행이 도구를 부를 때마다 같은 함수를 본다 → 빼면 다음 도구에서 바로 멈춘다.
'use strict';
const flag = require('../cueAgentFlag');

const M = () => ({ Setting: require('../../models/CueAgentSetting'), Member: require('../../models/CueAgentMember') });
const settingsOf = (businessId) => M().Setting.findByPk(businessId);
const memberRow = (businessId, userId) => M().Member.findOne({ where: { business_id: businessId, user_id: userId } });

async function isStaff(businessId, userId) {
  return (await require('../agent_oauth/grants').canConnect(userId, businessId)).ok;   // AI·고객·정지·탈퇴·지운 워크스페이스를 한 번에 거른다
}

/** { ok, reason, settings, member } — reason 은 화면이 i18n 키로 옮긴다 */
async function canRun(businessId, userId, { keySource = null } = {}) {
  if (!flag.isOn(businessId)) return { ok: false, reason: 'agent_off' };
  const [settings, member] = await Promise.all([settingsOf(businessId), memberRow(businessId, userId)]);
  const no = (reason) => ({ ok: false, reason, settings, member });
  if (!settings || !settings.setup_completed_at) return no('agent_setup_required');
  if (!member || member.state !== 'enabled') return no('agent_member_not_enabled');
  if (!(await isStaff(businessId, userId))) return no('agent_member_left');
  const { plan, active } = await require('../plan').getBusinessPlan(businessId);
  if (!active || plan.code === 'free') return no('agent_plan_unsupported');
  if (keySource === 'workspace' && settings.api_key_status !== 'ok') return no('agent_key_invalid');
  return { ok: true, reason: null, settings, member };
}

/**
 * 멤버 빼기 — 하던 일을 멈추고 기다리던 일을 취소하고 그 사람 PC 연결을 끊는다(같은 요청 안에서 끝낸다).
 *   만들어 둔 초안·메모와 «결과 확인» 을 기다리는 일감은 그대로 둔다 — 이미 끝난 일이다.
 */
async function disableMember(businessId, userId, { byUserId = null, transaction } = {}) {
  await M().Member.update({ state: 'disabled', decided_by_user_id: byUserId, decided_at: new Date() }, { where: { business_id: businessId, user_id: userId }, transaction });
}
async function stopMemberWork(businessId, userId, byUserId) {
  const stopped = await require('./hooks').stopAndRevokeWhere({ business_id: businessId, run_as_user_id: userId }, 'member_disabled', byUserId, { keepReview: true });
  if (stopped) await require('./agentNotify').memberStopped(businessId, userId, stopped);
  return stopped;
}

module.exports = { settingsOf, memberRow, canRun, isStaff, disableMember, stopMemberWork };
