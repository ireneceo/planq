// 가입 설문 + 첫 결제 할인 — 판정·저장·할인 줄·기한 알림 한 곳 (2026-12-15)
//   Irene: «어디서 가입했는지, 지금 니즈가 뭔지 물어보고 답하면 체험기간 후 첫달 20% 할인해주자» → «권고대로 진행해 줘»
//   설계 정본: docs/marketing/SIGNUP_SURVEY_OFFER_DESIGN.md §9 (Fable 설계 검토 반영)
//
//   ★ 할인 = 첫 플랜 결제의 «1개월 정가» × offer_pct (연간이어도 1개월치). 숫자는 config/plans.SIGNUP_SURVEY_POLICY 한 곳.
//   ★ «썼나» 는 결제 기록이 정본(billing.isFirstPlanPayment) — 상태 칸을 따로 두지 않는다(정본 둘 금지 · Fable 막는 것 2).
//   ★ 기한은 «청구서를 만든 시각» 기준 — 만든 뒤 입금이 늦어도 그 청구의 할인은 유지(pendingPlanSync 가 pay.created_at 을 넘긴다).
//   ★ 겹침: 보너스 달(선결제·추천 중 하나)과는 겹친다 · % 할인(추천한 곳 20%)과는 안 겹친다(billing.buildRenewalLines).
const { Op } = require('sequelize');
// lazy — config/plans 와 서비스 사이 순환 로딩에서 값이 비는 것을 막는다(처음 부를 때 읽는다)
const plans = () => require('../config/plans');

// 질문 선택지 — 코드만 저장한다(문구는 화면 i18n). 바꾸면 화면 locales(welcome.survey.*)·관리자 표를 같이.
const SOURCES = ['naver', 'google', 'ai', 'referral_person', 'client_invite', 'social', 'community', 'app_store', 'dont_remember', 'other'];
const SEARCH_SOURCES = ['naver', 'google', 'ai'];      // 이 셋이면 «무엇을 검색·질문했나» 칸을 받는다
const PAINS = ['requests_scattered', 'who_does_what', 'missed_deadlines', 'quote_contract_billing', 'meeting_notes', 'finding_files', 'team_allocation', 'other'];
const TOOLS = ['kakao', 'spreadsheet', 'notion', 'slack_jandi', 'trello_asana', 'email_only', 'nothing', 'other'];
const HELPS = ['self', 'later', 'call'];
const VIAS = ['welcome', 'dashboard'];
const MAX_PAINS = 2;

class SurveyError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}

function cleanText(v, max) {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : null;
}

/** 요청 본문 → 저장할 값. 모르는 코드는 거절(400) — 조용히 버리면 분석 표가 거짓말한다. */
function normalize(body, { teamTrial }) {
  const b = body || {};
  if (!SOURCES.includes(b.source)) throw new SurveyError('invalid_source');
  const pains = Array.isArray(b.pains) ? [...new Set(b.pains)] : [];
  if (!pains.length || pains.length > MAX_PAINS || pains.some((x) => !PAINS.includes(x))) throw new SurveyError('invalid_pains');
  const tools = Array.isArray(b.tools) ? [...new Set(b.tools)] : [];
  if (tools.some((x) => !TOOLS.includes(x))) throw new SurveyError('invalid_tools');
  let help = null;
  if (teamTrial && b.help != null) {
    if (!HELPS.includes(b.help)) throw new SurveyError('invalid_help');
    help = b.help;
  }
  return {
    source: b.source,
    source_other: b.source === 'other' ? cleanText(b.source_other, 80) : null,
    search_text: SEARCH_SOURCES.includes(b.source) ? cleanText(b.search_text, 120) : null,
    pains,
    pain_other: pains.includes('other') ? cleanText(b.pain_other, 80) : null,
    tools,
    help,
    answered_via: VIAS.includes(b.via) ? b.via : 'welcome',
  };
}

/** 이 사람이 이 워크스페이스 말고 대표였던 워크스페이스가 있나(지운 것 포함) — 새 워크스페이스로 혜택 반복 받기 막기(추천 not_new_customer 와 같은 뜻). */
async function ownedOtherWorkspace(userId, businessId, transaction) {
  const { Business } = require('../models');
  const n = await Business.count({ where: { owner_id: userId, id: { [Op.ne]: businessId } }, transaction });
  return n > 0;
}

/**
 * 설문 상태 — /status.signup_survey 와 제출 라우트가 같이 쓴다.
 * can_answer = 대표 ∧ 아직 안 답함 ∧ 면제 아님 ∧ 플랜 결제 0건
 * offer = 쓸 수 있는 할인(기한 안 ∧ 아직 첫 플랜 결제 전) — 화면은 이 값만 본다.
 */
async function status(businessId, userId) {
  const { Business, SignupSurvey } = require('../models');
  const billing = require('./billing');
  const planEngine = require('./plan');
  const bid = Number(businessId);
  const [biz, row, bp, first] = await Promise.all([
    Business.findByPk(bid, { attributes: ['id', 'owner_id'] }),
    SignupSurvey.findByPk(bid, { attributes: ['business_id', 'created_at', 'offer_expires_at', 'offer_skip_reason'] }),
    planEngine.getBusinessPlan(bid),
    billing.isFirstPlanPayment(bid),
  ]);
  const isOwner = !!(biz && userId && Number(biz.owner_id) === Number(userId));
  const exempt = !!(bp && bp.exempt);
  const planCode = bp && bp.plan ? bp.plan.code : null;
  const now = new Date();
  const exp = row && row.offer_expires_at ? new Date(row.offer_expires_at) : null;
  const offerLive = !!(exp && exp > now && first && !exempt);
  return {
    answered: !!row,
    answered_at: row ? row.created_at : null,
    can_answer: !row && isOwner && !exempt && first,
    // 팀 체험(Basic·Pro 체험 중)만 «업무 설계 도움» 문항을 본다 — 혼자 체험은 도움말로(onboardingCall solo_trial 과 같은 선)
    ask_help: !!(bp && bp.inTrial && require('../config/plans').TEAM_TRIAL_PLAN_CODES.includes(planCode)),
    policy: { pct: plans().SIGNUP_SURVEY_POLICY.offer_pct, valid_days: plans().SIGNUP_SURVEY_POLICY.offer_valid_days },
    offer: offerLive ? {
      pct: plans().SIGNUP_SURVEY_POLICY.offer_pct,
      expires_at: exp.toISOString(),
      days_left: Math.max(0, Math.ceil((exp - now) / 86400000)),
    } : null,
  };
}

/** 제출 — 한 번만. 자격이면 같은 트랜잭션에서 할인 기한을 연다. 반환: { offer_expires_at, offer_skip_reason } */
async function submit({ businessId, userId, body }) {
  const { Business, SignupSurvey } = require('../models');
  const { sequelize } = require('../config/database');
  const billing = require('./billing');
  const planEngine = require('./plan');
  const bid = Number(businessId);
  const st = await status(bid, userId);
  if (st.answered) throw new SurveyError('already_answered', 409);
  const biz = await Business.findByPk(bid, { attributes: ['id', 'owner_id', 'deleted_at'] });
  if (!biz || biz.deleted_at) throw new SurveyError('not_found', 404);
  if (Number(biz.owner_id) !== Number(userId)) throw new SurveyError('owner_only', 403);
  const values = normalize(body, { teamTrial: st.ask_help });

  const t = await sequelize.transaction();
  try {
    const bp = await planEngine.getBusinessPlan(bid);
    let skip = null;
    if (bp && bp.exempt) skip = 'exempt';
    else if (!(await billing.isFirstPlanPayment(bid, t))) skip = 'paid';
    else if (await ownedOtherWorkspace(userId, bid, t)) skip = 'not_new_customer';
    const now = new Date();
    const expires = skip ? null : new Date(now.getTime() + plans().SIGNUP_SURVEY_POLICY.offer_valid_days * 86400000);
    await SignupSurvey.create({
      business_id: bid, user_id: userId, ...values,
      offer_expires_at: expires, offer_skip_reason: skip,
    }, { transaction: t });
    // 미결제 첫 청구가 이미 있으면 할인 줄을 지금 싣는다(불변식: 얼지 않은 미결제 플랜 청구 = 내역 함수 합)
    const sync = expires ? await require('./pendingPlanSync').syncPendingPlanAmount(bid, { transaction: t, userId }) : null;
    await require('./auditService').writeAudit({
      userId, businessId: bid, action: 'signup_survey.submitted', targetType: 'business', targetId: bid,
      newValue: { source: values.source, pains: values.pains, offer_expires_at: expires, offer_skip_reason: skip },
    }, { transaction: t });
    await t.commit();
    if (sync) require('./pendingPlanSync').notifyIfChanged(sync);
    return { offer_expires_at: expires, offer_skip_reason: skip };
  } catch (e) {
    if (!t.finished) await t.rollback();
    if (e && e.name === 'SequelizeUniqueConstraintError') throw new SurveyError('already_answered', 409);
    throw e;
  }
}

/**
 * 청구서를 만드는(또는 다시 맞추는) 순간 쓸 수 있는 할인 — 결제 서비스가 부른다.
 *   at = 그 청구서를 만든 시각(새 청구면 지금). 첫 플랜 결제가 아니면 null.
 */
async function offerForInvoice(businessId, { transaction = null, at = new Date() } = {}) {
  const { SignupSurvey } = require('../models');
  const row = await SignupSurvey.findByPk(Number(businessId), { attributes: ['offer_expires_at'], transaction });
  if (!row || !row.offer_expires_at) return null;
  const exp = new Date(row.offer_expires_at);
  if (!(new Date(at) < exp)) return null;
  if (!(await require('./billing').isFirstPlanPayment(businessId, transaction))) return null;
  return { pct: plans().SIGNUP_SURVEY_POLICY.offer_pct, expires_at: exp.toISOString() };
}

/** 청구 내역 줄(동기) — billing.buildRenewalLines 가 부른다. 1개월 정가 × pct, 플랜 줄 금액을 넘지 않는다. */
function discountLine(planLine, sub, offer) {
  if (!offer || !planLine || !(Number(planLine.amount) > 0)) return null;
  const currency = sub.currency || 'KRW';
  const monthly = Number(require('./billing').getPlanPrice(sub.plan_code, 'monthly', currency) || 0);
  if (!(monthly > 0)) return null;   // 그 통화의 월 정가가 없으면 할인하지 않는다(연간 금액의 20% 로 새지 않게)
  const base = Math.min(Number(planLine.amount), monthly);
  const { roundMoney } = require('./money');
  const amount = roundMoney(base * Number(offer.pct) / 100, currency);
  if (!(amount > 0)) return null;
  return {
    kind: 'survey_discount', code: 'signup_survey', label: `가입 설문 할인 ${offer.pct}%`,
    pct: Number(offer.pct), until: offer.expires_at, amount: -amount,
  };
}

/** 매일 cron — 기한 7일 전 앱 안 알림 1회(메일 없음 · 광고성 메일 동의 문제). */
async function remindDue(now = new Date()) {
  const { SignupSurvey } = require('../models');
  const { filterAliveRows } = require('./workspaceAlive');
  const billing = require('./billing');
  const until = new Date(now.getTime() + plans().SIGNUP_SURVEY_POLICY.remind_days_before * 86400000);
  const rows = await filterAliveRows(await SignupSurvey.findAll({
    where: { offer_expires_at: { [Op.gt]: now, [Op.lte]: until }, offer_reminded_at: null },
    attributes: ['business_id', 'user_id', 'offer_expires_at'],
  }));
  let sent = 0;
  for (const r of rows) {
    try {
      // 먼저 표시(조건부) — 두 cron 이 겹쳐도 한 번만
      const [n] = await SignupSurvey.update({ offer_reminded_at: now }, { where: { business_id: r.business_id, offer_reminded_at: null } });
      if (!n) continue;
      if (!(await billing.isFirstPlanPayment(r.business_id))) continue;   // 이미 결제함 — 알릴 것 없음
      const { notify } = require('../routes/notifications');
      const day = new Date(r.offer_expires_at).toISOString().slice(0, 10);
      const pct = plans().SIGNUP_SURVEY_POLICY.offer_pct;
      await notify({
        userId: r.user_id, businessId: r.business_id, eventKind: 'subscription',
        // 받는 사람 언어로(notify 가 함수를 언어로 부른다)
        title: (lang) => (lang === 'en'
          ? `Your ${pct}% first-payment discount ends on ${day}`
          : `첫 결제 ${pct}% 할인이 ${day} 에 끝나요`),
        body: (lang) => (lang === 'en'
          ? 'Signup survey offer — until that day, one month\'s worth is discounted on your first plan payment.'
          : '가입 설문 혜택 — 그날까지 첫 결제에 1개월치 할인이 적용됩니다.'),   // 사실만 — 권유 문장을 섞지 않는다(D56 · 2026-12-17)
        link: '/business/settings/plan', ctaLabel: (lang) => (lang === 'en' ? 'View plan' : '요금제 보기'),
        entityType: 'signup_survey_offer', entityId: r.business_id,
        skipChannels: ['email'], suppressEscalation: true,
      });
      sent += 1;
    } catch (e) { console.warn('[signup-survey remind]', r.business_id, e.message); }
  }
  return { checked: rows.length, sent };
}

module.exports = {
  SOURCES, SEARCH_SOURCES, PAINS, TOOLS, HELPS, MAX_PAINS, SurveyError,
  normalize, status, submit, offerForInvoice, discountLine, remindDue,
};
