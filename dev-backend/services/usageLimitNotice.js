// cronalive-exempt: 사용량이 오른 바로 그 워크스페이스 하나만 본다(행을 고르지 않는다) — 지운 워크스페이스는 check 가 거른다
// 고객 월 한도(Q note 녹음 · Cue)가 차 갈 때·찼을 때 대표·관리자에게 알리고, 멤버의 «승인 요청» 을 전한다 — **한 곳**.
//
// Irene 2026-12-23: «고객이 문제면 그냥 작동이 꺼지면 안되고 이제 ai 사용이 멈춘다 승인하라고 알려야지. 사용은 가능하다고»
//   여태는 대시보드 노란 카드(80%)와 막힌 뒤 창뿐이라, 대시보드를 안 보면 갑자기 꺼졌다. 설계: Fable (docs/AI_STOP_NOTICE_DESIGN.md §3 ②)
//
//  - 단계 80 = 종·푸시(충전할 수 있는 곳은 메일도 — 쓴 양·권장 수량) · 100 = 종·푸시·메일 · request(멤버 요청) = 종·푸시, 하루 1번.
//  - usage_limit_notices UNIQUE(워크스페이스·달·종류·단계·한도값·날) INSERT IGNORE 가 된 쪽만 보낸다 → 같은 달 반복 0.
//    한도값이 열쇠에 있어 추가 구매로 한도가 바뀌면 새 한도에서 다시 알린다.
//  - 여기서 한도를 바꾸지 않는다. 승인은 services/limitApproval → usageTopup.order 하나뿐.
//  - 앱에서도 보이는 종·푸시 글에는 구매를 말하지 않는다(App Store 3.1.1). «승인하면» 은 메일에만.
const { sequelize } = require('../config/database');
const { BusinessMember, User, Business } = require('../models');
const { Op } = require('sequelize');

const LINK = '/business/settings/plan';
const KINDS = {
  qnote: { limitKey: 'qnote_minutes_monthly', reason: 'qnote_quota_exceeded', addonCode: 'qnote_5h' },
  cue: { limitKey: 'cue_actions_monthly', reason: 'cue_quota_exceeded', addonCode: 'cue_200_once' },
  agent: { limitKey: 'agent_won_monthly', reason: 'agent_pool_exceeded', addonCode: 'agent_10k' },   // Cue 에이전트 — 켜진 워크스페이스만
};
const kindOfReason = (reason) => Object.keys(KINDS).find((k) => KINDS[k].reason === reason) || null;
const affected = (res) => Number(res && (res.affectedRows != null ? res.affectedRows : res)) || 0;
const yearMonth = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** 이번 달 { used, limit } — 단위는 녹음=초, Cue=횟수, 에이전트=원. 한도 없음이면 null. */
async function usageOf(businessId, kind) {
  const planEngine = require('./plan');
  const limit = await planEngine.getLimit(businessId, KINDS[kind].limitKey);
  if (limit == null || limit === Infinity) return null;
  if (kind === 'agent') return { used: await require('./usageTopup').usedIn(businessId, 'agent', yearMonth()), limit };
  return kind === 'qnote'
    ? { used: await planEngine.getQnoteSecondsThisMonth(businessId), limit: limit * 60 }
    : { used: await planEngine.getCueActionsThisMonth(businessId), limit };
}

// 에이전트는 «시작 여유» 보다 적게 남으면 이미 새 일을 받지 않는다 — 그때가 «다 씀» 이다(100% 를 기다리면 조용히 막힌다)
const spent = (kind, u) => kind === 'agent' && u.limit - u.used < require('../config/cueAgentRun').START_RESERVE_WON;

async function claim(businessId, kind, stage, limit, dayKey = '') {
  const [res] = await sequelize.query(
    `INSERT IGNORE INTO usage_limit_notices (business_id, year_month_key, kind, stage, limit_value, day_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, NOW())`, { replacements: [businessId, yearMonth(), kind, stage, limit, dayKey] });
  return affected(res) > 0;
}

async function managers(businessId) {
  const rows = await BusinessMember.findAll({
    where: { business_id: businessId, removed_at: null, user_id: { [Op.ne]: null }, role: { [Op.in]: ['owner', 'admin'] } },
    attributes: ['user_id'],
  });
  const ids = [...new Set(rows.map((r) => r.user_id))];
  return ids.length ? User.findAll({ where: { id: { [Op.in]: ids }, status: 'active' }, attributes: ['id', 'language'] }) : [];
}

const COPY = {
  ko: {
    qnote: { name: 'Q note 음성 기록 시간', obj: '을', stops: '음성 기록이 멈춥니다', keep: '하던 음성 기록은 30분까지 더 이어지고, 메모와 지금까지의 기록, 나머지 기능은 그대로 쓸 수 있어요.' },
    cue: { name: 'Cue 사용량', obj: '을', stops: 'Cue 답변과 자동 처리(요약·추출 등)가 멈춥니다', keep: '업무·대화·문서 등 나머지 기능은 그대로 쓸 수 있어요.' },
    agent: { name: 'Cue 에이전트 사용량', obj: '을', stops: 'Cue 에이전트가 새 일을 받지 않고, 하던 일은 초안을 남기고 멈춥니다', keep: 'Cue 답변과 업무·대화·문서 등 나머지 기능은 그대로 쓸 수 있어요.' },
    t80: (c) => `이번 달 ${c.name} 80% 를 썼어요`,
    b80: (c, day) => `다 쓰면 ${c.stops}. ${c.keep} ${day}에 다시 채워집니다. 지금 확인해 두면 끊기지 않게 준비할 수 있어요.`,
    t100: (c) => `이번 달 ${c.name}${c.obj} 다 썼어요 — AI 사용이 멈춥니다`,
    b100: (c, day) => `${c.stops}. ${c.keep} ${day}에 다시 채워집니다.`,
    approve: (q) => `\n${q.used} 사용 · ${q.short ? `이 속도면 말일까지 약 ${q.short} 더 필요해요 → ` : ''}${q.pack} ${q.n}개(${q.amount})를 권해요. ${q.until}까지 쓸 수 있고, 다음 달에 자동으로 결제되지 않아요. 수량과 금액은 다음 화면에서 확인한 뒤 결정합니다.`,
    amountOf: (kind, v) => (kind === 'agent' ? `${Math.round(v).toLocaleString()}원` : kind === 'cue' ? `${v.toLocaleString()}회` : `${v >= 60 ? `${Math.floor(v / 60)}시간` : ''}${v >= 60 && v % 60 ? ' ' : ''}${v % 60 || v < 60 ? `${v % 60}분` : ''}`),
    pack: (v) => `${v} 묶음`,
    cta: '확인하기',
    tReq: (c, who) => `${who} 님이 ${c.name}${c.obj} 더 쓰게 해 달라고 요청했어요`,
    bReq: (c, day) => `한도에 닿으면 ${c.stops}. ${c.keep} ${day}에 다시 채워집니다.`,
    day: (d) => `${d.getMonth() + 1}월 ${d.getDate()}일`,
  },
  en: {
    qnote: { name: 'Q note transcription time', stops: 'Transcription stops', keep: 'A transcription already in progress continues for up to 30 more minutes, and notes, existing records and everything else keep working.' },
    cue: { name: 'Cue allowance', stops: 'Cue answers and automatic work (summaries, extraction) stop', keep: 'Tasks, chats, documents and everything else keep working.' },
    agent: { name: 'Cue agent usage', stops: 'Cue agent jobs stop with their drafts saved, and no new jobs start', keep: 'Cue answers, tasks, chats, documents and everything else keep working.' },
    t80: (c) => `You've used 80% of this month's ${c.name}`,
    b80: (c, day) => `When it runs out, ${c.stops}. ${c.keep} It refills on ${day}. Take a look now to avoid an interruption.`,
    t100: (c) => `This month's ${c.name} is used up — AI use stops`,
    b100: (c, day) => `${c.stops}. ${c.keep} It refills on ${day}.`,
    approve: (q) => `\n${q.used} used so far${q.short ? ` · at this pace you'll need about ${q.short} more` : ''} → we suggest ${q.n} × ${q.pack} (${q.amount}). Valid until ${q.until}. No automatic charge next month. You can review the quantity and amount on the next screen before deciding.`,
    amountOf: (kind, v) => (kind === 'agent' ? `$${(v / 1000).toFixed(2)}` : kind === 'cue' ? `${v.toLocaleString()} Cue actions` : `${v >= 60 ? `${Math.floor(v / 60)}h` : ''}${v >= 60 && v % 60 ? ' ' : ''}${v % 60 || v < 60 ? `${v % 60}m` : ''}`),
    pack: (v) => `pack of ${v}`,
    cta: 'Review',
    tReq: (c, who) => `${who} asked for more ${c.name}`,
    bReq: (c, day) => `When the limit is reached, ${c.stops}. ${c.keep} It refills on ${day}.`,
    day: (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
  },
};

// 메일에만 붙는 «쓴 양 → 권장 충전» 숫자 — 확인창과 같은 quote 값(다시 계산하지 않는다)
function offerText(L, kind, q, lang) {
  return {
    used: L.amountOf(kind, q.usage.used), short: q.usage.short ? L.amountOf(kind, q.usage.short) : '',
    n: q.quantity, pack: L.pack(L.amountOf(kind, q.pack_units)), until: L.day(new Date(q.last_day)),
    amount: require('./money').formatMoney(q.charge_amount, q.currency, lang),
  };
}

async function send(businessId, kind, stage, { requester = null } = {}) {
  const { notify } = require('../routes/notifications');
  const users = await managers(businessId);
  if (!users.length) return 0;
  // 승인을 말해도 되는 곳인가 — 무료·체험·면제·우리 장애에는 «승인» 을 말하지 않는다(눌러도 안 되는 것을 권하지 않는다)
  const st = await require('./limitApproval').state(businessId, kind);
  const now = new Date();
  const refill = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  for (const u of users) {
    const L = String(u.language || 'ko').startsWith('en') ? COPY.en : COPY.ko;
    const c = L[kind];
    const day = L.day(refill);
    const title = stage === '80' ? L.t80(c) : stage === '100' ? L.t100(c) : L.tReq(c, requester);
    const body = stage === '80' ? L.b80(c, day) : stage === '100' ? L.b100(c, day) : L.bReq(c, day);
    const link = st.approvable ? `${LINK}?approve=${KINDS[kind].addonCode}` : `${LINK}#usage`;
    const base = { userId: u.id, businessId, eventKind: 'system', title, link };
    // 한 사람에게 한 번만 부른다 — notify 는 종(inbox) 건너뛰기가 없어, 메일용으로 또 부르면 종이 두 줄이 된다(Fable 2026-12-23 차단).
    //   승인 안내는 메일에만 붙는 줄(emailExtra)로 — 폰 앱의 종·푸시에는 실리지 않는다.
    await notify({
      ...base, body, ctaLabel: L.cta, tag: `limit-${businessId}-${kind}`,
      // 80% 메일은 «미리 충전할 수 있는 곳» 에만 — 살 수 없는 곳은 지금처럼 종·푸시만(설계 A-3)
      skipChannels: stage === '100' || (stage === '80' && st.approvable) ? [] : ['email'],
      emailExtra: stage !== 'request' && st.approvable ? () => L.approve(offerText(L, kind, st.quote, u.language)) : undefined,
    }).catch((e) => console.warn('[usageLimitNotice]', e.message));
  }
  return users.length;
}

async function alive(businessId) {
  return !!(await Business.findOne({ where: { id: businessId, deleted_at: null }, attributes: ['id'] }));
}

/**
 * 사용량이 오른 직후(또는 막힌 순간 blocked=true) 부른다. 기다리지 않아도 된다 — 실패해도 본 흐름은 그대로.
 *   blocked — 무게가 큰 요청은 100% 전에 막힌다(198/200 인데 5가 필요). 막힌 순간이 고객에게는 «멈춘» 순간이다.
 */
async function check(businessId, kind, { blocked = false } = {}) {
  try {
    if (!businessId || !KINDS[kind]) return null;
    const u = await usageOf(businessId, kind);
    if (!u || !(u.limit > 0)) return null;
    const ratio = u.used / u.limit;
    const stage = ratio >= 1 || spent(kind, u) || (blocked && (kind === 'agent' || ratio >= 0.8)) ? '100' : ratio >= 0.8 ? '80' : null;
    if (!stage || !(await alive(businessId))) return null;
    if (!(await claim(businessId, kind, stage, u.limit))) return null;
    await send(businessId, kind, stage);
    return stage;
  } catch (e) {
    console.warn('[usageLimitNotice]', e.message);
    return null;
  }
}

/** 멤버의 승인 요청 — 워크스페이스·종류당 하루 1번. 반환 { sent } (이미 오늘 보냈으면 sent:false) */
async function request(businessId, kind, requesterName) {
  const u = await usageOf(businessId, kind);
  if (!u) return { sent: false };
  const day = new Date().toISOString().slice(0, 10);
  if (!(await claim(businessId, kind, 'request', u.limit, day))) return { sent: false };
  await send(businessId, kind, 'request', { requester: requesterName });
  return { sent: true };
}

const MEMBER_COPY = {
  ko: { cue: 'Cue', qnote: 'Q note 음성 기록', t: (n, k) => `${n} 님이 ${k} 월 한도를 늘려 달라고 요청했어요`,
    b: (cap, used) => (cap ? `지금 한도 ${cap} · 이번 달 ${used} 사용. 멤버별 사용량에서 한도를 바꿀 수 있어요.` : '지금은 꺼져 있어요. 멤버별 사용량에서 켤 수 있어요.') },
  en: { cue: 'Cue', qnote: 'Q note transcription', t: (n, k) => `${n} asked for a higher monthly ${k} limit`,
    b: (cap, used) => (cap ? `Current limit ${cap} · ${used} used this month. You can change it under usage by member.` : 'It is turned off now. You can turn it on under usage by member.') },
};
/** 멤버가 «내 한도» 를 늘려 달라고 — 그 사람·종류·한도당 하루 1번. 결제는 말하지 않는다(워크스페이스 몫은 남아 있다). */
async function memberRequest(businessId, userId, kind, { cap, used }) {
  if (!(await claim(businessId, kind, `m${userId}`, cap, new Date().toISOString().slice(0, 10)))) return { sent: false };
  const { notify } = require('../routes/notifications');
  const me = await User.findByPk(userId, { attributes: ['name'] });
  const m = await BusinessMember.findOne({ where: { business_id: businessId, user_id: userId }, attributes: ['name'] });
  const who = (m && m.name) || (me && me.name) || 'PlanQ';
  for (const u of (await managers(businessId)).filter((x) => x.id !== userId)) {
    const lang = String(u.language || 'ko').startsWith('en') ? 'en' : 'ko'; const L = MEMBER_COPY[lang]; const amount = (v) => COPY[lang].amountOf(kind, v);
    await notify({
      userId: u.id, businessId, eventKind: 'system', title: L.t(who, L[kind]), body: L.b(cap ? amount(cap) : '', amount(used)),
      link: `${LINK}?usage=members`, ctaLabel: COPY[lang].cta, tag: `member-limit-${businessId}-${userId}-${kind}`, skipChannels: ['email'],
    }).catch((e) => console.warn('[usageLimitNotice]', e.message));
  }
  return { sent: true };
}

module.exports = { claim, managers, KINDS, kindOfReason, usageOf, spent, check, request, memberRequest };
