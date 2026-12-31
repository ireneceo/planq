// 워크스페이스를 만드는 **유일한 문** (2026-11-06 · docs/SIGNUP_START_JOIN_DESIGN.md D1, Fable 설계).
//   가입(비밀번호·구글·애플·계정 추가)은 계정만 만든다 — Irene «모르는 새 그냥 만들어지면 안되잖아».
//   만들기는 «시작하기»(/welcome) 에서 «14일 무료 체험이 시작됩니다» 를 읽고 누르는 명시적 행동이고,
//   그 버튼이 POST /api/businesses → 이 함수 하나를 부른다. 옛 세 벌(register · oauth setupNewWorkspace ·
//   businesses POST)은 지웠다. 체험 필드는 config/plans.newTrialBusinessFields 하나(가드 trialplan).
const bcrypt = require('bcryptjs');
const { Business, BusinessMember, BusinessPlanHistory, User } = require('../models');

async function uniqueSlug(name, transaction) {
  // slug 자동 생성 (한글 등 비ASCII 면 ws-랜덤). 충돌 시 -2, -3 …
  const base = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
    || ('ws-' + Math.random().toString(36).slice(2, 8));
  let slug = base; let n = 1;
  while (await Business.findOne({ where: { slug }, transaction })) { n += 1; slug = base.slice(0, 38) + '-' + n; }
  return slug;
}

/**
 * @param {number} userId 만드는 사람(= 대표)
 * @param {{ name: string, brand_name_en?: string|null, lang?: 'ko'|'en', plan_code?: string|null }} input
 * @param {{ transaction }} opts 호출부 트랜잭션(커밋·롤백은 호출부)
 * @returns {Promise<Business>}
 */
/**
 * 만들기 입력 검사 — 상호(이름)·업종 필수, 사업자등록번호는 선택(2026-11-16 · App Store 3.1.1 «사업자 전용 판매»).
 * @returns {{ error: string } | { name: string, industry: string, tax_id: string|null }}
 */
function validateWorkspaceInput(body = {}) {
  const name = String(body.brand_name || body.name || '').trim();
  if (!name) return { error: 'workspace_name_required' };
  const industry = String(body.industry || '').trim();
  if (!require('../config/industries').isIndustryCode(industry)) return { error: 'industry_required' };
  const taxId = String(body.tax_id || '').trim();
  if (taxId && !/^[0-9A-Za-z\- ]{4,50}$/.test(taxId)) return { error: 'tax_id_invalid' };
  return { name, industry, tax_id: taxId || null };
}

// 만드는 사람 브라우저 시간대(IANA) — 실제로 있는 이름일 때만. 아니면 undefined(모델 기본 Asia/Seoul).
//   2026-12-08 외국인 사용성 점검 P1: 해외 팀의 알림·근태·주간회고가 서울 시각으로 돌던 것.
function validTimeZone(tz) {
  const v = String(tz || '').trim();
  if (!v || v.length > 64 || !/^[A-Za-z_+\-0-9]+(\/[A-Za-z_+\-0-9]+){0,2}$/.test(v)) return undefined;
  try { new Intl.DateTimeFormat('en-US', { timeZone: v }); return v; } catch { return undefined; }
}

async function createWorkspace(userId, { name, brand_name_en = null, lang = 'ko', plan_code = null, industry = null, tax_id = null, referral_code = null, timezone = null }, { transaction }) {
  const bName = String(name || '').trim();
  const language = lang === 'en' ? 'en' : 'ko';
  const slug = await uniqueSlug(bName, transaction);
  // 새 워크스페이스 = 고른 플랜으로 체험(혼자 14일 · 팀 30일 · 모르는 값 → starter)
  const trialFields = require('../config/plans').newTrialBusinessFields(plan_code);
  const business = await Business.create({
    name: bName, brand_name: bName,
    brand_name_en: language === 'ko' ? (brand_name_en || null) : null,
    slug, owner_id: userId, default_language: language,
    industry: industry || null, tax_id: tax_id || null,
    cue_mode: 'auto', cue_paused: false,
    // 세팅 초안 첫 화면 — 새 워크스페이스만 pending(옛 곳은 NULL = 안 뜸). docs/WORKSPACE_SETUP_DRAFT_DESIGN.md
    setup_prompt: 'pending',
    // 첫날 3단계(/first) — 새 워크스페이스만 pending. 이 값이 있으면 /setup 은 저절로 안 뜨고 대시보드 카드로(docs/FIRST_DAY_DESIGN.md §3)
    first_request: 'pending',
    ...(validTimeZone(timezone) ? { timezone: validTimeZone(timezone) } : {}),
    // 청구서(Q Bill) 기본값 — 구독 통화와 같은 «해외» 술어(언어 ko·시간대 Asia/Seoul → 원화·부가세 10%, 아니면 USD·세금 없음).
    //   시간대가 안 오면 모델 기본값 Asia/Seoul → 원화(지금과 같은 결과). 2026-12-09 Fable 설계 · services/invoiceDefaults
    ...require('./invoiceDefaults').invoiceDefaultsFor({ default_language: language, timezone: validTimeZone(timezone) || 'Asia/Seoul' }),
    ...trialFields,
  }, { transaction });

  await BusinessMember.create({
    business_id: business.id, user_id: userId, role: 'owner', joined_at: new Date(),
    nav_prefs: require('./navPrefs').ownerNavPrefs(),   // 줄인 메뉴 + «쓸 기능 고르기» 를 아직 안 함(utils/firstGate.needsPick)
  }, { transaction });
  // 체험 시작 이력 — planEngine.teamTrialAvailability 가 «팀 체험을 이미 썼나» 를 이력으로 읽는다(2026-11-25 Fable 비차단 ②:
  //   Basic 으로 시작해 체험 중 Starter 로 바꾼 뒤 끝나면 팀 체험을 한 번 더 받던 틈).
  await BusinessPlanHistory.create({
    business_id: business.id, from_plan: null, to_plan: trialFields.plan, reason: 'trial_start',
    changed_by: userId, note: '가입 체험 시작',
  }, { transaction });

  // Cue 시스템 계정 (AI 팀원) — 워크스페이스 필수
  const cueHash = await bcrypt.hash(Math.random().toString(36) + Date.now(), 12);
  const cueUser = await User.create({
    email: `cue+${business.id}@system.planq.kr`, password_hash: cueHash,
    name: 'Cue', avatar_url: '/static/cue.svg', is_ai: true, platform_role: 'user', status: 'active', language,
  }, { transaction });
  await business.update({ cue_user_id: cueUser.id }, { transaction });
  await BusinessMember.create({
    business_id: business.id, user_id: cueUser.id, role: 'ai', joined_at: new Date(),
  }, { transaction });

  // 리퍼럴 귀속 — 추천 링크 코드 또는 «우리 업체가 초대한 고객» (services/referral 한 곳 · 같은 트랜잭션)
  await require('./referral').attributeNewWorkspace({ business, userId, code: referral_code, transaction });

  // 만든 사람의 지금 워크스페이스를 새 워크스페이스로
  await User.update({ active_business_id: business.id }, { where: { id: userId }, transaction });
  return business;
}

module.exports = { createWorkspace, validateWorkspaceInput };
