// 플랜 엔진 — 비즈니스 플랜 확인 + 권한 체크 + 사용량 집계 통일 경로
// 모든 라우트는 이 파일만 거치게. 하드코딩 금지.

const { Op } = require('sequelize');
const {
  Business, BusinessMember, Client, Project, Conversation,
  File, BusinessStorageUsage, CueUsage, QnoteUsage, BusinessPlanHistory,
} = require('../models');
const { AGENT_WON_MONTHLY, AGENT_WON_TRIAL, getPlan, trialCostCaps, TRIAL_PLAN_CODES, TEAM_TRIAL_PLAN_CODES, memberSeatAi } = require('../config/plans');
const { activeMemberSeatWhere } = require('./inviteExpiry');
const { countedWhere } = require('./conversationLifecycle');
const { billableClientWhere, prospectWhere } = require('./clientQuota');

// ─── 메모리 캐시 (30s TTL) ───
const _planCache = new Map();   // businessId → { data, expires }
const _usageCache = new Map();  // businessId → { data, expires }
const CACHE_TTL_MS = 30_000;

function _cacheGet(map, key) {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expires) { map.delete(key); return null; }
  return entry.data;
}
function _cacheSet(map, key, data) {
  map.set(key, { data, expires: Date.now() + CACHE_TTL_MS });
}
function invalidateBusinessCache(businessId) {
  _planCache.delete(Number(businessId));
  _usageCache.delete(Number(businessId));
}

/**
 * 비즈니스의 현재 플랜 객체
 */
async function getBusinessPlan(businessId) {
  const key = Number(businessId);
  const cached = _cacheGet(_planCache, key);
  if (cached) return cached;

  const biz = await Business.findByPk(key, {
    attributes: [
      'id', 'plan', 'subscription_status', 'plan_expires_at', 'trial_ends_at', 'grace_ends_at',
      // Add-on 슬롯 — plan.limits 위에 더해짐
      'addon_members', 'addon_clients', 'addon_qnote_minutes', 'addon_cue_actions', 'addon_storage_bytes',
      // 결제 면제 (운영 #275) — 판정은 아래 exemptActive 한 곳에서만.
      'billing_exempt', 'billing_exempt_kind', 'billing_exempt_plan', 'billing_exempt_until',
      // 예약 다운그레이드 — /status 표시·cancel-schedule 이 이 객체를 읽는다(빠지면 예약이 화면에 안 보이고 취소가 400).
      'scheduled_plan',
      // 리퍼럴 — 추천한 곳 할인 끝(/status recurring_charge 가 billing.buildRenewalLines 로 할인 줄을 보인다)
      'referral_discount_until',
      ...require('./adminDiscount').FIELDS,   // 관리자 할인 — 청구 내역을 만드는 곳이 꼭 읽어야 하는 칸
    ],
  });
  if (!biz) {
    const result = { plan: getPlan('free'), biz: null, active: false, exempt: false, exemptKind: null, exemptUntil: null };
    _cacheSet(_planCache, key, result);
    return result;
  }
  const now = new Date();

  // ─── 결제 면제 (운영 #275) — 면제 판정의 단일 착지점 ★ ───
  // 내부 워크스페이스·테스터 고객은 만료/유예/강등 사이클을 아예 타지 않는다.
  // 여기서 active=true 로 확정하면 can() 의 `if (!active) subscription_inactive` 가 자동 해소되어
  // 업로드·멤버추가·Cue 등 모든 게이트가 통과한다. 라우트마다 따로 판정하지 말 것
  // (memory feedback_predicate_must_match_both_sides). 설계: docs/BILLING_EXEMPTION_DESIGN.md
  const exemptActive = !!biz.billing_exempt
    && (!biz.billing_exempt_until || new Date(biz.billing_exempt_until) > now);
  if (exemptActive) {
    const exemptCode = biz.billing_exempt_plan || biz.plan || 'free';
    const exemptResult = {
      plan: getPlan(exemptCode),
      biz,
      active: true,
      inTrial: false,
      inGrace: false,
      trialEndsAt: null,
      graceEndsAt: null,
      exempt: true,
      exemptKind: biz.billing_exempt_kind || 'internal',
      exemptUntil: biz.billing_exempt_until || null,
    };
    _cacheSet(_planCache, key, exemptResult);
    return exemptResult;
  }

  // 활성 구독(결제 완료)이면 체험 중이 아니다 — 체험 중 결제 후에도 trial_ends_at 이 남아 있어
  // 배지·배너가 «체험 N일 남음» 을 계속 보였다(2026-10-08 0-G). 잔여 체험일은 첫 기간에 이미 더해진다(0-A ④).
  const inTrial = !!(biz.trial_ends_at && new Date(biz.trial_ends_at) > now)
    && biz.subscription_status !== 'active';
  // 사용 가능 판정·free 강등·유예 여부 — services/planActive 한 곳(health-check 가 같은 함수를 잰다)
  const st = require('./planActive').subscriptionState({
    plan: biz.plan, status: biz.subscription_status,
    planExpiresAt: biz.plan_expires_at, graceEndsAt: biz.grace_ends_at, now,
  });
  const code = st.code;
  const result = {
    plan: getPlan(code),
    biz,
    // 유예(grace) 기간엔 유료 플랜 유지하며 정상 사용 — 결제 대기 버퍼이므로 업로드 등 차단 금지.
    // 만료+유예 후 free 다운그레이드 시에도 free 한도로 사용 가능(code==='free').
    // (옛: !expired 만 봐서 유예 기간에도 '구독 비활성'으로 업로드까지 막히던 운영 버그)
    active: st.active,
    inTrial,
    inGrace: st.inGrace,
    trialEndsAt: biz.trial_ends_at,
    graceEndsAt: biz.grace_ends_at,
    // 비면제 경로 — 소비처가 exempt 를 항상 같은 모양으로 받게 명시 false.
    exempt: false,
    exemptKind: null,
    exemptUntil: null,
  };
  _cacheSet(_planCache, key, result);
  return result;
}

/**
 * 특정 한도 값 (숫자) — 비교용. Infinity 유지 (비교 시 필요)
 */
async function getLimit(businessId, key) {
  const limits = await getEffectiveLimits(businessId);
  return limits[key];
}

/**
 * Add-on 슬롯이 합산된 effective limits.
 * plan.limits 의 키 중 add-on 으로 보강 가능한 항목만 더함.
 * Infinity (Pro·Enterprise 의 ∞ 값) 은 더해도 Infinity 유지.
 */
async function getEffectiveLimits(businessId) {
  const { plan, biz, exempt } = await getBusinessPlan(businessId);
  const base = { ...plan.limits };
  if (!biz) return base;
  // 체험 중에는 외부 비용이 드는 한도(Cue·Q note 녹음)를 고른 플랜과 무관하게 캡으로 덮는다(2026-10-09 Fable 설계 3).
  //   기본 체험이 Basic 이 되면서 결제 없이 Cue 1,500·녹음 15시간이 열리지 않게. 결제 확정(active)이면 trialing 이 아니라 풀린다.
  //   2026-11-25: 캡은 체험 플랜마다(혼자 Starter 종전 · 팀 Basic·Pro Q Note 5시간·Cue 300) — config/plans.trialCostCaps 한 곳.
  if (biz.subscription_status === 'trialing' && !exempt) {
    for (const [k, cap] of Object.entries(trialCostCaps(plan.code))) {
      if (base[k] == null || base[k] > cap) base[k] = cap;
    }
  }
  // 추가 인원에 딸린 AI 몫(Starter — config/plans memberSeatAi). ★ addon_cue_actions·addon_qnote_minutes 칸에 쓰지 않는다 —
  //   그 칸은 갱신 때 따로 청구되는 상품이라 두 번 내게 된다. 요금제가 Starter 가 아니게 되면 저절로 0.
  if (!(biz.subscription_status === 'trialing' && !exempt)) {
    const seat = memberSeatAi(plan.code, biz.addon_members);
    base.cue_actions_monthly += seat.cue;
    base.qnote_minutes_monthly += seat.qnote;
  }
  const addOrSkip = (key, addonKey) => {
    if (base[key] === Infinity) return;
    const add = Number(biz[addonKey] || 0);
    if (add > 0) base[key] = base[key] + add;
  };
  addOrSkip('members_max', 'addon_members');
  addOrSkip('clients_max', 'addon_clients');
  addOrSkip('qnote_minutes_monthly', 'addon_qnote_minutes');
  addOrSkip('cue_actions_monthly', 'addon_cue_actions');
  addOrSkip('storage_bytes', 'addon_storage_bytes');
  // 한 번 충전한 몫(녹음·Cue) — 남은 만큼만, 산 달의 다음 달 말일까지(services/usageTopup)
  //   Cue 에이전트 사용량(원)은 기능이 켜진 워크스페이스에만 생기는 칸이다(꺼진 곳의 응답은 그대로)
  const agentOn = require('./cueAgentFlag').isOn(businessId);
  if (agentOn) {
    const own = AGENT_WON_MONTHLY[plan.code] || 0;
    base.agent_won_monthly = biz.subscription_status === 'trialing' && !exempt ? Math.min(own, AGENT_WON_TRIAL) : own;
  }
  const extra = await require('./usageTopup').extraFor(businessId, { qnote: base.qnote_minutes_monthly, cue: base.cue_actions_monthly, agent: base.agent_won_monthly });
  if (agentOn && extra.agent) base.agent_won_monthly += extra.agent;
  if (extra.qnote && base.qnote_minutes_monthly !== Infinity) base.qnote_minutes_monthly += extra.qnote;
  if (extra.cue && base.cue_actions_monthly !== Infinity) base.cue_actions_monthly += extra.cue;
  return base;
}

/**
 * JSON 직렬화 안전 변환 — Infinity → null
 */
/**
 * 체험 중 플랜 전환이 가능한가 (2026-10-09 Fable 설계 3) — /status 의 trial_plan_switch 와
 * POST /api/plan/:biz/trial-plan 이 **이 함수 하나**를 쓴다(화면이 따로 판정하면 버튼이 거짓말을 한다).
 * 체험 중 ∧ 체험 기간 안 ∧ 플랜 결제 0건 ∧ 면제 아님. 역할(owner) 판정은 라우트가 한다 — 여기는 워크스페이스 상태만.
 * 반환: { available, reason } — reason: not_trialing | trial_ended | already_paid | exempt | not_found
 */
async function canSwitchTrialPlan(businessId) {
  const { biz, exempt } = await getBusinessPlan(businessId);
  if (!biz) return { available: false, reason: 'not_found' };
  if (exempt) return { available: false, reason: 'exempt' };
  if (biz.subscription_status !== 'trialing') return { available: false, reason: 'not_trialing' };
  if (!biz.trial_ends_at || new Date(biz.trial_ends_at) <= new Date()) return { available: false, reason: 'trial_ended' };
  const { isFirstPlanPayment } = require('./billing');   // billing 이 plan 을 불러 순환 — 지연 로드
  if (!(await isFirstPlanPayment(businessId))) return { available: false, reason: 'already_paid' };
  return { available: true, reason: null };
}

/**
 * 지금 사용량이 목표 플랜 한도를 넘는 항목 — 체험 플랜을 내릴 때 서버가 막는 근거(화면 경고만 두면
 * 3명 팀이 Starter 체험 → 9,900원 사전청구가 된다). add-on 슬롯은 목표 한도에도 더한다.
 * 반환: [{ key, used, limit }]
 */
async function usageExceedsPlan(businessId, targetCode) {
  const target = getPlan(targetCode);
  const { biz } = await getBusinessPlan(businessId);
  const usage = await getUsage(businessId);
  const pairs = [
    ['members', 'members_max', 'addon_members'],
    ['clients', 'clients_max', 'addon_clients'],
    ['prospects', 'prospects_max', null],
    ['projects', 'projects_max', null],
    ['conversations', 'conversations_max', null],
    ['storage_bytes', 'storage_bytes', 'addon_storage_bytes'],
  ];
  const out = [];
  for (const [uKey, lKey, addonKey] of pairs) {
    let limit = target.limits[lKey];
    if (limit == null || limit === Infinity) continue;
    // 목표 플랜에서 살 수 없는 추가 구매는 한도에 더하지 않는다(체험 플랜 바꾸기가 그 칸을 비운다 — routes/plan_trial)
    if (addonKey && biz && !require('../config/plans').unavailableAddonFields(biz, targetCode, { trial: true }).includes(addonKey)) limit += Number(biz[addonKey] || 0);
    const used = Number(usage[uKey] || 0);
    if (used > limit) out.push({ key: uKey, used, limit });
  }
  return out;
}

function isTrialPlanCode(code) { return TRIAL_PLAN_CODES.includes(code); }

/**
 * 무료 워크스페이스가 «30일 팀 체험» 을 시작할 수 있는가 (2026-11-25 · docs/FREE_PLAN_PROPOSAL_2026-11-25.md §7).
 * /status 의 team_trial 과 POST /api/plan/:biz/trial-plan(무료 → basic·pro)이 **이 함수 하나**를 쓴다.
 *   무료 ∧ 면제 아님 ∧ 플랜 결제 0건(써 본 유료 고객에게 다시 체험을 주지 않는다) ∧ 팀 체험 이력 0건.
 *   팀 체험 이력 = 플랜 이력에 Basic·Pro 가 체험 시작(trial_start → to) 또는 체험 끝(trial_end ← from)으로 남은 것.
 *   (첫 체험이 Basic 이었으면 끝날 때 trial_end from=basic 이 남는다 — trial.js expireTrialToFree)
 * 반환: { available, reason } — reason: not_found | exempt | not_free | already_paid | team_trial_used
 */
async function teamTrialAvailability(businessId) {
  const { biz, exempt } = await getBusinessPlan(businessId);
  if (!biz) return { available: false, reason: 'not_found' };
  if (exempt) return { available: false, reason: 'exempt' };
  if (biz.plan !== 'free') return { available: false, reason: 'not_free' };
  const { isFirstPlanPayment } = require('./billing');   // billing 이 plan 을 불러 순환 — 지연 로드
  if (!(await isFirstPlanPayment(businessId))) return { available: false, reason: 'already_paid' };
  const used = await BusinessPlanHistory.count({
    where: {
      business_id: businessId,
      [Op.or]: [
        { reason: 'trial_start', to_plan: { [Op.in]: TEAM_TRIAL_PLAN_CODES } },
        { reason: 'trial_end', from_plan: { [Op.in]: TEAM_TRIAL_PLAN_CODES } },
      ],
    },
  });
  if (used > 0) return { available: false, reason: 'team_trial_used' };
  return { available: true, reason: null };
}

/**
 * 쓰는 자리 수 — **한 곳**. 화면 숫자(getUsage)·초대 게이트(can add_member)·청구서 인원(memberSeats)·해지 검사가 모두 이것을 센다.
 *   AI 시스템 멤버·제거된 멤버·만료된 미수락 초대는 빼고, 안 끝난 초대는 센다(services/inviteExpiry).
 */
async function countMemberSeats(businessId, { transaction, excludeMemberId } = {}) {
  const where = { business_id: Number(businessId), removed_at: null, role: { [Op.ne]: 'ai' }, ...activeMemberSeatWhere() };
  if (excludeMemberId) where.id = { [Op.ne]: excludeMemberId };
  return BusinessMember.count({ where, transaction });
}

function limitForJson(v) {
  return v === Infinity ? null : v;
}

/**
 * 사용량 집계 — 모든 키를 한 번에 (성능 우선, 30s 캐시)
 */
async function getUsage(businessId) {
  const key = Number(businessId);
  const cached = _cacheGet(_usageCache, key);
  if (cached) return cached;

  // 멤버 카운트 정책 (2026-05-11 fix):
  //   - AI 시스템 멤버는 제외 (role='ai' — 모든 워크스페이스에 자동 생성. 한도와 무관)
  //   - 제거된 멤버 제외 (removed_at NOT NULL)
  //   회귀 fix: getUsage().members 가 모든 row 를 count 해서 "8/5 160%" 같은 잘못된 표시 발생.
  //   add_member 가드와 일관 정책 (아래 case 'add_member' 도 동일).
  const [memberCount, clientCount, prospectCount, projectCount, conversationCount, storageRow, cueThisMonth, cueByType, qnoteThisMonth] = await Promise.all([
    // F2 — 만료된 미수락 초대는 세지 않는다. 게이트(add_member)와 **같은 집합**이어야
    //   화면 숫자와 실제 가능 여부가 갈라지지 않는다.
    countMemberSeats(key),
    // 정식 고객 / 문의 고객 — 게이트(add_client·add_prospect)와 같은 술어(services/clientQuota)
    Client.count({ where: billableClientWhere(key) }),
    Client.count({ where: prospectWhere(key) }),
    Project.count({ where: { business_id: key, status: { [Op.in]: ['active', 'paused'] } } }),
    // 열려 있는 방만(보관·PlanQ 안내방 제외) — 게이트(create_conversation)와 같은 술어(conversationLifecycle.countedWhere)
    Conversation.count({ where: countedWhere(key) }),
    BusinessStorageUsage.findOne({ where: { business_id: key } }),
    getCueActionsThisMonth(key),
    getCueActionsByTypeThisMonth(key),
    getQnoteMinutesThisMonth(key),
  ]);

  const result = {
    members: memberCount,
    clients: clientCount,
    prospects: prospectCount,
    projects: projectCount,
    conversations: conversationCount,
    storage_bytes: storageRow ? Number(storageRow.bytes_used) : 0,
    file_count: storageRow ? storageRow.file_count : 0,
    cue_actions_this_month: cueThisMonth,
    // 사이클 N+20 — Cue 사용량 action_type 별 breakdown.
    // 예: { ai_estimate: 12, task_summarize: 5, qnote_answer: 30, post_draft: 8, ... }
    cue_actions_by_type: cueByType,
    qnote_minutes_this_month: qnoteThisMonth,
  };
  _cacheSet(_usageCache, key, result);
  return result;
}

async function getSurveySendsThisMonth(businessId) {
  const { SurveyRecipient } = require('../models');
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  return SurveyRecipient.count({ where: { business_id: businessId, sent_at: { [Op.gte]: start } } });
}

async function getCueActionsThisMonth(businessId) {
  // CueUsage: (business_id, year_month 'YYYY-MM', action_type, action_count) 월 집계 구조
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  try {
    const rows = await CueUsage.findAll({
      where: { business_id: businessId, year_month: ym },
      attributes: ['action_count']
    });
    return rows.reduce((sum, r) => sum + (r.action_count || 0), 0);
  } catch (e) {
    console.error('[plan] getCueActionsThisMonth failed:', e.message);
    return 0;
  }
}

// 사이클 N+20 — action_type 별 breakdown. UsageWarningCard / PlanSettings #usage 에서 사용.
async function getCueActionsByTypeThisMonth(businessId) {
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  try {
    const rows = await CueUsage.findAll({
      where: { business_id: businessId, year_month: ym },
      attributes: ['action_type', 'action_count'],
    });
    const out = {};
    for (const r of rows) out[r.action_type] = (out[r.action_type] || 0) + (r.action_count || 0);
    // 횟수 0 행(실비만 남긴 카드 턴 'help_card')은 «기능별 횟수» 표에 «0» 으로 뜨지 않게 뺀다
    for (const k of Object.keys(out)) if (!out[k]) delete out[k];
    return out;
  } catch (e) {
    console.error('[plan] getCueActionsByTypeThisMonth failed:', e.message);
    return {};
  }
}

async function getQnoteSecondsThisMonth(businessId) {
  // QnoteUsage.seconds_used 가 source of truth (초 단위 — 분 반올림 유실 차단).
  // q-note live.py 가 5분마다 POST /api/internal/qnote/usage 로 누적 (C1, 2026-07-03).
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  try {
    const row = await QnoteUsage.findOne({
      where: { business_id: businessId, year_month: ym },
      attributes: ['seconds_used']
    });
    return row ? Number(row.seconds_used || 0) : 0;
  } catch (e) {
    console.error('[plan] getQnoteSecondsThisMonth failed:', e.message);
    return 0;
  }
}

async function getQnoteMinutesThisMonth(businessId) {
  // 표시용 — seconds_used 에서 파생(floor). getUsage() 요약 등에서 사용.
  const seconds = await getQnoteSecondsThisMonth(businessId);
  return Math.floor(seconds / 60);
}

/**
 * 권한 체크 — can(businessId, action, ctx)
 * 반환: { ok: boolean, reason?: string, limit?, current? }
 */
// ─── 공개 can() — 실패 결과에 exempt 를 얹는 얇은 래퍼 ───
// 결제 면제 워크스페이스에서 한도를 넘으면 "업그레이드하세요" 가 막다른 길이 된다
// (체크아웃이 서버에서 400 billing_exempt). 실패 결과에 exempt 를 실어 보내
// buildQuotaError → LimitReachedDialog 가 관리자 문의로 안내하게 한다 (Fable M6).
// ★ 여기서 exempt 를 다시 판정하지 않고 getBusinessPlan 이 준 값을 그대로 나른다.
async function can(businessId, action, ctx = {}) {
  const result = await canInner(businessId, action, ctx);
  if (result && result.ok) return result;
  const { exempt } = await getBusinessPlan(businessId);
  return { ...result, exempt: !!exempt };
}

// 멤버별 월 한도(services/memberLimit) — 워크스페이스 한도를 통과한 뒤에만. ctx.automatic = 사람이 시키지 않은 일.
function memberGate(businessId, kind, needed, ctx) {
  if (ctx.automatic) return { ok: true };
  return require('./memberLimit').check(businessId, ctx.userId || require('./aiUsageContext').currentOwner().userId, kind, needed);
}

async function canInner(businessId, action, ctx = {}) {
  const { plan, biz, active, inTrial } = await getBusinessPlan(businessId);
  if (!biz) return { ok: false, reason: 'business_not_found' };
  if (!active) return { ok: false, reason: 'subscription_inactive' };

  // Add-on 합산된 effective limits — quota 검사는 모두 이걸로
  const limits = await getEffectiveLimits(businessId);
  const features = plan.features;

  switch (action) {
    case 'upload_file': {
      const size = Number(ctx.size || 0);
      // 외부 클라우드(Drive)로 라우팅되는 경우 — 자체 플랜 사이즈 한도/쿼터 모두 skip.
      // 영상 같은 큰 파일도 5GB 단일 상한까지 허용 (Google Drive 단일 업로드 한도 고려).
      if (ctx.external) {
        const externalCap = 5 * 1024 * 1024 * 1024;
        if (size > externalCap) {
          return { ok: false, reason: 'file_size_exceeded', limit: externalCap, current: size };
        }
        return { ok: true };
      }
      if (size > limits.file_size_max_bytes) {
        return { ok: false, reason: 'file_size_exceeded', limit: limits.file_size_max_bytes, current: size };
      }
      const usage = await getUsage(businessId);
      if (usage.storage_bytes + size > limits.storage_bytes) {
        return { ok: false, reason: 'storage_quota_exceeded', limit: limits.storage_bytes, current: usage.storage_bytes };
      }
      return { ok: true };
    }
    case 'add_member': {
      // getUsage().members 와 동일 정책 — AI 시스템 멤버 + 제거된 멤버 제외.
      // ★ ctx.excludeMemberId — 이 게이트가 묻는 것은 "한 자리를 **새로** 쓸 수 있나" 다.
      //   초대 수락은 자리를 새로 쓰는 게 아니라 **발행 때 이미 만들어진 pending 행을 채우는 것**이라,
      //   그 행 자신을 세면 자기 자신과 한도를 다툰다(cur 에 이미 자신이 포함된 채 +1 → 이중 계산).
      //   그래서 한도 5인 워크스페이스가 실질 4명에서 잠겼다 — 발행은 통과(pending 행 생성 前),
      //   수락은 422(pending 행 생성 後). 운영 실측 재현: limit 5 / current 5 로 마지막 자리 거부.
      //   ★ race 가드는 그대로 산다: 자신만 제외하므로 발행~수락 사이 남이 자리를 채웠다면
      //     실멤버 5 + 자신 = cur 5 → 5+1 > 5 로 여전히 차단된다.
      // F2 — 만료된 미수락 초대는 자리를 잡지 않는다(수락이 이미 410 으로 거부되는 행이다).
      //   getUsage().members 와 동일 집합 — services/inviteExpiry 단일 원천.
      const cur = await countMemberSeats(businessId, { excludeMemberId: ctx.excludeMemberId });
      if (cur + 1 > limits.members_max) {
        return { ok: false, reason: 'members_quota_exceeded', limit: limits.members_max, current: cur };
      }
      return { ok: true };
    }
    case 'add_client': {
      // 정식 고객 생성·초대(문의 → 초대 승격 포함). 문의 고객은 세지 않는다 — getUsage().clients 와 같은 술어
      //   ★ 승격은 이미 있는 행이 prospect → invited 로 바뀌므로 +1 이 맞다(그 행은 지금 cur 에 없다).
      const cur = await Client.count({ where: billableClientWhere(businessId) });
      if (cur + 1 > limits.clients_max) {
        return { ok: false, reason: 'clients_quota_exceeded', limit: limits.clients_max, current: cur };
      }
      return { ok: true };
    }
    case 'add_prospect': {
      // Q sale 문의 고객 생성("고객으로 저장"·"+ 문의 추가"). 플랜에 값이 없으면 무제한으로 본다
      const max = limits.prospects_max === undefined ? Infinity : limits.prospects_max;
      const cur = await Client.count({ where: prospectWhere(businessId) });
      if (cur + 1 > max) {
        return { ok: false, reason: 'prospects_quota_exceeded', limit: max, current: cur };
      }
      return { ok: true };
    }
    case 'create_project': {
      // 진행중(active/paused) 만 카운트 — closed 는 한도에서 제외 (2026-05-05).
      const cur = await Project.count({
        where: { business_id: businessId, status: { [Op.in]: ['active', 'paused'] } },
      });
      if (cur + 1 > limits.projects_max) {
        return { ok: false, reason: 'projects_quota_exceeded', limit: limits.projects_max, current: cur };
      }
      return { ok: true };
    }
    case 'create_conversation': {
      const cur = await Conversation.count({ where: countedWhere(businessId) });
      if (cur + 1 > limits.conversations_max) {
        return { ok: false, reason: 'conversations_quota_exceeded', limit: limits.conversations_max, current: cur };
      }
      return { ok: true };
    }
    case 'use_payroll': {
      // 급여·계약 관리(docs/PAYROLL_DESIGN.md §2.1·§4) — Pro 이상, 또는 체험 중. 면제(billing_exempt)는 그 플랜 코드로 판정된다.
      //   쓰기 자격이다 — 읽기 라우트는 이것을 보지 않는다(내려가도 명세서·이력은 남아야 한다).
      if (inTrial || require('../config/plans').planAtLeast(plan.code, 'pro')) return { ok: true };
      return { ok: false, reason: 'plan_required', required: 'pro' };
    }
    case 'use_cue': {
      // ctx.actionType 이 있으면 그 기능의 무게(config/plans.cueWeight — 기록과 같은 표)로 센다. 없으면 종전대로 1.
      const needed = Number(ctx.actions || 1) * (ctx.actionType ? require('../config/plans').cueWeight(ctx.actionType) : 1);
      const cur = await getCueActionsThisMonth(businessId);
      if (cur + needed > limits.cue_actions_monthly) {
        return { ok: false, reason: 'cue_quota_exceeded', limit: limits.cue_actions_monthly, current: cur, needed };
      }
      const mine = await memberGate(businessId, 'cue', needed, ctx);
      return mine.ok ? { ok: true } : mine;
    }
    case 'send_survey': {
      // 설문 발송 월 한도 — 받는 사람 1명 = 1건(수동·자동 공통, docs/SURVEY_V2_DESIGN.md §7.4).
      //   이번 달 sent_at 이 찍힌 받는 사람을 센다(실패도 한 번 보낸 시도로 센다 — 재시도로 한도를 우회하지 않게).
      const needed = Math.max(1, Number(ctx.count || 1));
      const max = limits.survey_sends_monthly === undefined ? Infinity : limits.survey_sends_monthly;
      const cur = await getSurveySendsThisMonth(businessId);
      if (cur + needed > max) {
        return { ok: false, reason: 'survey_quota_exceeded', limit: max, current: cur };
      }
      return { ok: true, limit: max, current: cur };
    }
    case 'use_qnote': {
      // ctx.seconds 우선(정밀). 없으면 ctx.minutes(기본 1) → 초 환산. 한도는 분 단위라 *60 비교.
      const neededSeconds = ctx.seconds != null ? Number(ctx.seconds) : Number(ctx.minutes || 1) * 60;
      const curSeconds = await getQnoteSecondsThisMonth(businessId);
      const limitMinutes = limits.qnote_minutes_monthly;
      const limitSeconds = limitMinutes === Infinity ? Infinity : limitMinutes * 60;
      if (curSeconds + neededSeconds > limitSeconds) {
        return { ok: false, reason: 'qnote_quota_exceeded', limit: limitMinutes, current: Math.floor(curSeconds / 60) };
      }
      // 남은 시간(차감 초) — 녹음 화면이 «곧 멈춰요» 를 미리 알린다(q-note live). 한도가 없으면 null
      const mine = await memberGate(businessId, 'qnote', neededSeconds, ctx);
      if (!mine.ok) return mine;
      const left = limitSeconds === Infinity ? null : Math.max(0, limitSeconds - curSeconds);
      // 이 멤버 몫이 먼저 끝나면 그 시간으로 — 화면이 «충전» 이 아니라 «내 한도» 를 말하게 scope 를 같이 준다
      if (mine.left != null && (left == null || mine.left < left)) return { ok: true, remaining_seconds: mine.left, scope: 'member' };
      return { ok: true, remaining_seconds: left };
    }
    case 'public_listing': {
      // PlanQ «회사 찾기»·공개 주소(/w/) 노출 자격 (2026-11-20 · docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §6.5 · Irene 결정 ⑤ 가)
      //   = 유료 플랜 + 체험 중. 무료면 내려간다(창구 링크·문의 폼은 모든 플랜에 그대로 — 그쪽은 이 판정을 보지 않는다).
      if (inTrial || plan.code !== 'free') return { ok: true };
      return { ok: false, reason: 'plan_required', required: 'paid_or_trial' };
    }
    case 'feature': {
      const key = ctx.feature;
      if (!features[key]) {
        return { ok: false, reason: 'feature_not_in_plan', feature: key };
      }
      return { ok: true };
    }
    default:
      return { ok: true };
  }
}

/**
 * Express 미들웨어 팩토리 — requirePlan('pro'), requireFeature('api_access') 등
 */
function requireFeature(featureKey) {
  return async (req, res, next) => {
    const bizId = req.params.businessId || req.body.business_id || req.query.business_id;
    if (!bizId) return res.status(400).json({ success: false, message: 'business_id required' });
    const r = await can(bizId, 'feature', { feature: featureKey });
    if (!r.ok) return res.status(403).json({ success: false, message: `feature_not_in_plan: ${featureKey}` });
    next();
  };
}

/**
 * 플랜 변경 + 이력 기록 (트랜잭션 안전)
 * reason: 'upgrade' | 'downgrade' | 'trial_start' | 'trial_end' | 'expire' | 'admin_adjust' | 'payment_failed' | 'refund'
 */
async function changePlan(businessId, { toPlan, reason, changedBy = null, note = null, expiresAt = null, trialEndsAt = null, graceEndsAt = null, scheduledPlan = null, subscriptionStatus = null, transaction = null }) {
  const biz = await Business.findByPk(businessId, { transaction });
  if (!biz) throw new Error('business_not_found');
  const fromPlan = biz.plan;
  const patch = { plan: toPlan };
  if (expiresAt !== null) patch.plan_expires_at = expiresAt;
  if (trialEndsAt !== null) patch.trial_ends_at = trialEndsAt;
  if (graceEndsAt !== null) patch.grace_ends_at = graceEndsAt;
  if (scheduledPlan !== null) patch.scheduled_plan = scheduledPlan;
  if (subscriptionStatus !== null) patch.subscription_status = subscriptionStatus;   // 관리자 보정이 잠금을 풀 수 있게(FIX_0AB A-② 변경 5)
  // 요금제가 바뀌면 추가 인원 수를 다시 정한다(services/memberSeats 한 곳). 결제 확정(billing.markPaymentPaid)은 «낸 만큼» 이라 따로다.
  const units = await require('./memberSeats').memberUnitsAfterChange({
    businessId, fromPlan, toPlan, trialing: (subscriptionStatus || biz.subscription_status) === 'trialing', transaction,
  });
  if (units !== undefined) patch.addon_members = units;
  await biz.update(patch, { transaction });
  await BusinessPlanHistory.create({
    business_id: businessId,
    from_plan: fromPlan,
    to_plan: toPlan,
    reason,
    changed_by: changedBy,
    note,
    effective_at: new Date(),
  }, { transaction });
  invalidateBusinessCache(businessId);
  return biz;
}

/**
 * 플랜 쿼터 초과 에러 응답 생성 헬퍼 — 표준 포맷
 */
// 운영 #267 — "왜 비디오는 못해?" 실제로는 형식 제한이 아니라 **파일당 용량 한도**에 걸린 것이었다.
//   그런데 안내가 "파일이 너무 큽니다" 뿐이라 한도도 내 파일 크기도 알 수 없어, 사용자는
//   "동영상은 안 되는 기능" 으로 읽는다. 숫자를 적어 준다.
function fmtMB(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n >= 1024 * 1024 * 1024
    ? `${Math.round((n / (1024 * 1024 * 1024)) * 10) / 10}GB`
    : `${Math.round(n / (1024 * 1024))}MB`;
}

function buildQuotaError(checkResult, businessId) {
  // 막힌 순간 대표·관리자에게(월·종류·한도당 1번) — 무게가 큰 요청은 100% 전에 막혀 사용량만 봐서는 놓친다
  const notice = require('./usageLimitNotice');
  const limitKind = businessId ? notice.kindOfReason(checkResult.reason) : null;
  if (limitKind) notice.check(businessId, limitKind, { blocked: true });
  const lim = fmtMB(checkResult.limit);
  const cur = fmtMB(checkResult.current);
  const sizeDetail = lim
    ? (cur ? ` (올리신 파일 ${cur} · 현재 플랜 한도 ${lim})` : ` (현재 플랜 한도 ${lim})`)
    : '';
  const sizeDetailEn = lim
    ? (cur ? ` (your file ${cur} · plan limit ${lim})` : ` (plan limit ${lim})`)
    : '';
  const MESSAGE_MAP = {
    file_size_exceeded: {
      // 형식 때문이 아니라는 점을 먼저 말한다 — 오해가 이 문장에서 생겼다.
      message: `파일 형식은 제한이 없어요. 용량이 한도를 넘었습니다${sizeDetail}. Google Drive 를 연결하면 영상 같은 큰 파일도 올릴 수 있어요.`,
      message_en: `Any file type is allowed — this file just exceeds the size limit${sizeDetailEn}. Connect Google Drive to upload videos and large files.`,
      alternatives: ['Google Drive 연결 → 5GB 까지 업로드 가능'],
    },
    storage_quota_exceeded: {
      message: '워크스페이스 저장소가 가득 찼어요. Google Drive 를 연결하면 자체 용량과 무관하게 보관됩니다.',
      message_en: 'Workspace storage is full. Connect Google Drive to bypass the local quota.',
      alternatives: ['Google Drive 연결 시 자체 스토리지 쿼터 영향 없음'],
    },
    members_quota_exceeded: { message: '멤버 수 한도 초과', message_en: 'Member limit exceeded' },
    clients_quota_exceeded: { message: '고객 수 한도 초과', message_en: 'Client limit exceeded' },
    prospects_quota_exceeded: { message: '문의 고객 수 한도 초과', message_en: 'Inquiry customer limit exceeded' },
    projects_quota_exceeded: { message: '프로젝트 수 한도 초과', message_en: 'Project limit exceeded' },
    conversations_quota_exceeded: { message: '대화방 수 한도 초과', message_en: 'Conversation limit exceeded' },
    cue_quota_exceeded: { message: 'Cue AI 월 사용 한도 초과', message_en: 'Cue monthly limit exceeded' },
    qnote_quota_exceeded: { message: 'Q Note 월 음성 기록 시간 한도 초과', message_en: 'Q Note monthly transcription time exceeded' },
    member_cap_exceeded: checkResult.off
      ? { message: '관리자가 이 기능을 꺼 두었어요.', message_en: 'Your admin has turned this off for you.' }
      : { message: '이번 달 내 사용 한도를 다 썼어요. 한도는 워크스페이스 관리자가 정해요.', message_en: "You've used your allowance for this month. Your workspace admin sets this limit." },
    feature_not_in_plan: { message: '현재 플랜에서 지원되지 않는 기능', message_en: 'Feature not in your plan' },
    subscription_inactive: { message: '구독이 비활성화 상태입니다', message_en: 'Subscription is inactive' },
  };
  const m = MESSAGE_MAP[checkResult.reason] || { message: checkResult.reason, message_en: checkResult.reason };
  return {
    success: false,
    code: checkResult.reason,
    message: m.message,
    message_en: m.message_en,
    limit: checkResult.limit === Infinity ? null : checkResult.limit,
    current: checkResult.current,
    // 이 일이 쓰는 횟수 — 남은 몫보다 크면 화면이 «다 썼다» 가 아니라 «N회 필요한데 M회 남았다» 고 말한다
    ...(checkResult.needed > 1 ? { needed: checkResult.needed } : {}),
    upgrade_url: `/business/settings/plan`,
    alternatives: m.alternatives || [],
    // 결제 면제 워크스페이스 — 프론트가 업그레이드 CTA 대신 관리자 문의를 안내한다 (운영 #275).
    exempt: !!checkResult.exempt,
  };
}

module.exports = {
  countMemberSeats,
  canSwitchTrialPlan,
  usageExceedsPlan,
  isTrialPlanCode,
  getBusinessPlan,
  getLimit,
  getEffectiveLimits,
  teamTrialAvailability,
  getUsage,
  getSurveySendsThisMonth,
  can,
  requireFeature,
  changePlan,
  invalidateBusinessCache,
  getCueActionsThisMonth,
  getQnoteSecondsThisMonth,
  limitForJson,
  buildQuotaError,
};
