// Cue 에이전트 — 대표·관리자에게 가는 알림(사용 요청 · 한도 요청 · 멤버 일 멈춤 · 회사 키 오류) (docs/cue-agent/STAGE6_DESIGN.md §2-9·§5-1)
//   종·푸시만(메일 없음). 결제를 말하지 않는다(앱에서도 보이는 글). 같은 요청은 사람당 하루 1번 — usage_limit_notices 열쇠를 같이 쓴다.
'use strict';
const { claim, managers } = require('../usageLimitNotice');

const PAGE = '/business/settings/cue-agent';
const COPY = {
  ko: {
    cta: '확인하기',
    access: (who, note) => [`${who} 님이 Cue 에이전트를 쓰고 싶어 해요`, note || '설정에서 켜 줄 수 있어요.'],
    limit: (who) => [`${who} 님이 Cue 에이전트를 더 쓰게 해 달라고 요청했어요`, '그 사람의 한도를 설정에서 바꿀 수 있어요.'],
    stopped: (who, n) => [`${who} 님의 Cue 에이전트 일 ${n}건을 멈췄어요`, '사용 권한이 꺼져서 멈췄어요. 만들어 둔 초안과 메모는 그대로 있어요.'],
    key: () => ['회사 API 키로 Cue 에이전트를 쓸 수 없어요', '키가 거절됐어요. 새 키를 넣을 때까지 새 일을 받지 않아요. PlanQ 사용량으로 대신 처리하지 않습니다.'],
  },
  en: {
    cta: 'Review',
    access: (who, note) => [`${who} would like to use the Cue agent`, note || 'You can turn it on in settings.'],
    limit: (who) => [`${who} asked for a higher Cue agent limit`, 'You can change their limit in settings.'],
    stopped: (who, n) => [`Stopped ${n} Cue agent job${n === 1 ? '' : 's'} for ${who}`, 'Their access was turned off. Drafts and notes already created are kept.'],
    key: () => ['The Cue agent can’t use your company API key', 'The key was rejected. No new jobs will start until you add a new key. We don’t switch to your PlanQ allowance.'],
  },
};

async function nameOf(businessId, userId) {
  const { User, BusinessMember } = require('../../models');
  const [m, u] = await Promise.all([
    BusinessMember.findOne({ where: { business_id: businessId, user_id: userId }, attributes: ['name'], order: [['id', 'DESC']] }),
    User.findByPk(userId, { attributes: ['name'] }),
  ]);
  return (m && m.name) || (u && u.name) || 'PlanQ';
}

async function toManagers(businessId, key, args, { exceptUserId = null, link = PAGE, tag }) {
  const { notify } = require('../../routes/notifications');
  let n = 0;
  for (const u of await managers(businessId)) {
    if (Number(u.id) === Number(exceptUserId)) continue;
    const L = String(u.language || 'ko').startsWith('en') ? COPY.en : COPY.ko;
    const [title, body] = L[key](...args);
    await notify({ userId: u.id, businessId, eventKind: 'system', title, body, link, ctaLabel: L.cta, tag, skipChannels: ['email', 'kakao', 'whatsapp'], suppressEscalation: true })
      .then(() => { n += 1; }).catch((e) => console.warn('[agentNotify]', e.message));
  }
  return n;
}

const today = () => require('./agentMeter').dayOf(new Date());
async function accessRequest(businessId, userId, note) {
  if (!(await claim(businessId, 'agent', `a${userId}`, 0, today()))) return { sent: false };
  await toManagers(businessId, 'access', [await nameOf(businessId, userId), note], { exceptUserId: userId, link: `${PAGE}?tab=members&member=${userId}`, tag: `cue-agent-access-${businessId}-${userId}` });
  return { sent: true };
}
async function limitRequest(businessId, userId) {
  if (!(await claim(businessId, 'agent', `m${userId}`, 0, today()))) return { sent: false };
  await toManagers(businessId, 'limit', [await nameOf(businessId, userId)], { exceptUserId: userId, link: `${PAGE}?tab=members&member=${userId}`, tag: `cue-agent-limit-${businessId}-${userId}` });
  return { sent: true };
}
const memberStopped = async (businessId, userId, n) => toManagers(businessId, 'stopped', [await nameOf(businessId, userId), n], { exceptUserId: userId, tag: `cue-agent-stopped-${businessId}-${userId}` });
const keyRejected = (businessId) => toManagers(businessId, 'key', [], { tag: `cue-agent-key-${businessId}` });

module.exports = { accessRequest, limitRequest, memberStopped, keyRejected, nameOf };
