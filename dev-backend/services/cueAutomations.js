// «Cue 가 알아서 하는 일» — 자동으로 도는 것의 상태 한 벌 (docs/CUE_UNIFY_DESIGN.md 5-5 · 2026-12-25)
//   새 권한 0: 목록에는 «이 사람이 이미 바꿀 수 있는 방» 만 싣고, 나머지는 개수만 준다.
//     보이는 방 = access_scope.conversationListWhere (Q talk 목록과 같은 술어)
//     바꿀 수 있는 방 = 그 방의 저장 라우트와 같은 선 — 추출·번역 PATCH /api/projects/conversations/:id(프로젝트 방은 canSeeProject),
//                       고객 답변 PUT /api/conversations/:businessId/:id/cue(보이는 고객 방)
//   메일함은 «볼 수 없는 공용 메일함은 있다는 것도 알리지 않는다»(rules/qmail ⑬)가 먼저라 볼 수 있는 것만 센다.
'use strict';
const { Op } = require('sequelize');

const ROOM_KINDS = ['reply', 'extract', 'translation'];

/** 업무 예측 시간 자동 채우기 — 기본 켜짐. businesses.permissions JSON 의 cue_auto.estimate === false 일 때만 끔. 읽는 곳은 이 함수 하나. */
function autoEstimateOn(permissions) {
  return !(permissions && typeof permissions === 'object' && permissions.cue_auto && permissions.cue_auto.estimate === false);
}
/** 저장용 — 같은 JSON 에 사는 다른 설정은 그대로 둔다 */
function withAutoEstimate(permissions, on) {
  const base = permissions && typeof permissions === 'object' ? permissions : {};
  return { ...base, cue_auto: { ...(base.cue_auto && typeof base.cue_auto === 'object' ? base.cue_auto : {}), estimate: !!on } };
}

// 켜진 방 조건 — 안내방(platform)은 어느 줄에도 들어가지 않는다
function onWhere(kind, businessId) {
  const base = { business_id: businessId, status: 'active', archived_at: null };
  if (kind === 'reply') return { ...base, channel_type: 'customer', cue_enabled: true };
  const col = kind === 'extract' ? 'auto_extract_enabled' : 'translation_enabled';
  return { [Op.and]: [{ ...base, [col]: true }, require('../middleware/access_scope').notPlatformConversation()] };
}

/** 켜진 방 — { rooms: 바꿀 수 있는 방, others: 그 밖에 켜진 방 개수 } */
async function roomsFor(kind, { userId, businessId, scope }) {
  const { Conversation, Project, Business } = require('../models');
  const { conversationListWhere, canSeeProject } = require('../middleware/access_scope');
  const where = onWhere(kind, businessId);
  const total = await Conversation.count({ where });
  const visible = await conversationListWhere(userId, businessId, scope);
  const rows = visible ? await Conversation.findAll({
    where: { [Op.and]: [visible, where] },
    attributes: ['id', 'title', 'display_name', 'project_id', 'channel_type', 'cue_enabled', 'cue_reply_mode'],
    order: [['last_message_at', 'DESC']],
  }) : [];
  // 플랫폼 관리자가 들어가 있지 않은 워크스페이스 — 저장 라우트(추출·번역)가 멤버만 받는다
  const member = scope.isOwner || scope.isAdmin || scope.isMember;
  const mine = rows.filter((c) => (kind === 'reply' ? true : member && canSeeProject(scope, c.project_id)));
  const pids = [...new Set(mine.map((c) => c.project_id).filter(Boolean))];
  const names = new Map((pids.length ? await Project.findAll({ where: { id: { [Op.in]: pids }, business_id: businessId }, attributes: ['id', 'name'], raw: true }) : []).map((p) => [p.id, p.name]));
  const team = (await Business.findByPk(businessId, { attributes: ['team_conversation_id'], raw: true }))?.team_conversation_id;
  const { roomChoice } = require('./cueReplyMode');
  return {
    rooms: mine.map((c) => ({
      id: c.id, name: c.display_name || c.title || null, is_team: !!team && Number(team) === Number(c.id),
      // 프로젝트 이름은 그 프로젝트를 볼 수 있을 때만(방에만 초대된 멤버에게 알리지 않는다)
      project_name: c.project_id && canSeeProject(scope, c.project_id) ? names.get(c.project_id) || null : null,
      ...(kind === 'reply' ? { room_mode: roomChoice(c) } : {}),
    })),
    others: Math.max(0, total - mine.length),
  };
}

async function mailboxesOn({ userId, businessId, scope }) {
  const { EmailAccount } = require('../models');
  const ids = await require('./mailIdentity').accessibleAccountIds(businessId, userId);
  const or = [{ id: { [Op.in]: ids.length ? ids : [-1] } }];
  if (scope.isOwner || scope.isAdmin) or.push({ owner_user_id: null });   // 메일 계정 화면이 대표·관리자에게 보이는 목록과 같다
  return EmailAccount.count({ where: { business_id: businessId, is_active: true, auto_extract_scope: { [Op.ne]: 'off' }, [Op.or]: or } });
}

/** 표 한 장 — 숫자와 켜짐만(방 이름은 roomsFor 가 줄을 펼칠 때) */
async function overview(business, ctx) {
  const { Conversation } = require('../models');
  const count = (k) => Conversation.count({ where: onWhere(k, business.id) });
  const [reply, extract, translation, mail] = await Promise.all([count('reply'), count('extract'), count('translation'), mailboxesOn(ctx)]);
  return {
    reply: { mode: require('./cueReplyMode').normalizeWorkspaceMode(business.cue_mode), paused: !!business.cue_paused, rooms_on: reply },
    extract: { rooms_on: extract },
    mail: { accounts_on: mail, daily_cap: require('./mailAutoExtract').DAILY_THREAD_CAP },
    translation: { rooms_on: translation },
    estimate: { on: autoEstimateOn(business.permissions) },
  };
}

module.exports = { ROOM_KINDS, autoEstimateOn, withAutoEstimate, roomsFor, overview };
