const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { User, Business, BusinessMember, Client, RefreshToken } = require('../models');
const { USER_SENSITIVE_FIELDS } = require('../utils/userFields');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { authenticateToken } = require('../middleware/auth');
const { sequelize } = require('../config/database');

// 세션 토큰·쿠키 정책은 services/authTokens 단일 원천 (라우팅 ≠ 세션 정책).
//   auth_oauth.js 도 같은 규칙을 쓴다 — 두 벌로 두면 반드시 어긋난다.
const {
  hashRefreshToken, TTL_MS_BY_KIND, resolveClientKind, createRefreshTokenRow,
  generateAccessToken, generateRefreshToken, authWarn,
  SESSION_HINT, setSessionHint, setRefreshCookies, DELIVERY_EPOCH_MS,
  setImageCookie, clearImageCookie, cookieSecure,
} = require('../services/authTokens');
const authAudit = require('../services/authAudit');
const deviceAccounts = require('../services/deviceAccounts');



// ============================================
// Helper: 사용자 + 모든 소속 Workspace (멤버 + 고객)
// ============================================
//
// 한 사용자가 여러 워크스페이스에 속할 수 있고(자기 회사 = 멤버, 거래처 = 고객),
// 각 워크스페이스에서 다른 역할(owner / member / client)을 가짐.
//
// 반환 구조:
//   userData.workspaces = [
//     { business_id, brand_name, slug, role: 'owner'|'member'|'client', plan, is_active },
//     ...
//   ]
//   userData.business_id   = active workspace 의 id (없으면 첫 항목)
//   userData.business_name = active workspace 의 brand_name
//   userData.business_role = active workspace 에서의 역할
//
// active workspace 는 users.active_business_id 로 영구 저장. 없으면 첫 워크스페이스 fallback.
// ============================================
/**
 * 현재 워크스페이스 판정 — **단일 원천** (워크스페이스 단일 정본 설계 C1).
 *   저장값이 사용 가능한 워크스페이스(멤버십·활성 고객, 삭제 제외)면 그것, 아니면 첫 워크스페이스, 없으면 null.
 *   /auth/me · refresh · 전환 · (다음 단계) 요청별 워크스페이스 판정이 **모두 이 함수**를 쓴다 —
 *   같은 판정을 두 곳에 쓰면 "화면은 A, 서버는 NULL" 같은 어긋남이 다시 생긴다.
 * @param {number|null} storedId  users.active_business_id
 * @param {number[]} availableIds  이 사용자가 쓸 수 있는 워크스페이스 id (오름차순)
 */
function pickActiveBusinessId(storedId, availableIds) {
  const ids = (availableIds || []).map(Number);
  if (storedId && ids.includes(Number(storedId))) return Number(storedId);
  return ids.length ? ids[0] : null;
}

// opts.viewBusinessId — **고정 창**(메일 팝아웃, 2026-11-17 Irene «권고대로» · Fable 설계 2단계)이 «이 창의 워크스페이스» 로
//   응답을 받는다. 그 워크스페이스의 **직원 멤버(대표·관리자·멤버)** 일 때만이다 — 고객·AI·비소속·삭제면
//   `{ view_denied: true }` 만 돌려준다(창이 정본으로 돌아간다). 정본(active_business_id)·is_active 는 바꾸지 않는다.
// opts.viewScope 'device' — **기기별 워크스페이스**(2026-12-24 Irene «권고대로» · docs/WORKSPACE_PER_DEVICE_DESIGN.md).
//   이 기기가 마지막에 고른 곳으로 답한다. 고정 창이 아니라 «그 기기의 보통 창» 이라 view_pinned·canonical_business_id 를 싣지 않고
//   is_active 도 응답 범위 기준이다. 못 들어가는 곳이면 거절하지 않고 정본으로 답한다 — `view_scope:'device'` 표식으로
//   화면이 «물은 값 ≠ 받은 값» 을 보고 기기 값을 고친다.
const VIEW_ROLES = ['owner', 'admin', 'member'];
const getUserWithBusiness = async (userId, opts = {}) => {
  const user = await User.findByPk(userId, {
    attributes: { exclude: USER_SENSITIVE_FIELDS }   // utils/userFields — 목록은 한 곳에서만
  });
  if (!user) return null;

  // 1) 멤버십 (owner / member) — name/name_localized 도 가져와서 워크스페이스별 표시명 fallback 으로
  // ★ 삭제된 워크스페이스·해제된 멤버십은 제외한다 (Fable 치명-1).
  //   여기가 **워크스페이스 전환기의 실제 데이터 원천**이다 — 프론트 WorkspaceSwitcher 는
  //   /api/businesses 가 아니라 로그인·me 응답의 user.workspaces 를 렌더한다.
  //   여기를 안 거르면 삭제한 워크스페이스가 스위처에 남아 누르면 404 가 나는,
  //   바로 그 "목록엔 보이는데 열리지 않는" 상태가 된다.
  //   removed_at 도 같이 건다 — 여태 select 만 하고 쓰지 않아 제거된 멤버십이 남아 있었다.
  const memberships = await BusinessMember.findAll({
    where: { user_id: userId, removed_at: null },
    attributes: ['business_id', 'role', 'name', 'name_localized', 'removed_at', 'nav_prefs', 'table_prefs', 'nav_favorites'],
    include: [{
      model: Business,
      required: true,
      where: { deleted_at: null },
      attributes: ['id', 'name', 'slug', 'plan', 'brand_name', 'brand_logo_url', 'timezone', 'reference_timezones', 'owner_id'],
    }]
  });

  // 2) 고객 (client) — 활성 상태만. display_name 도 가져와 표시명 fallback
  const clientRows = await Client.findAll({
    where: { user_id: userId, status: 'active' },
    attributes: ['id', 'business_id', 'display_name', 'display_name_localized'],
    include: [{
      model: Business,
      required: true,
      where: { deleted_at: null },
      attributes: ['id', 'name', 'slug', 'plan', 'brand_name', 'brand_logo_url', 'timezone', 'reference_timezones'],
    }]
  });

  // 3) workspaces 배열 빌드 — 같은 business 에 둘 다 있으면 멤버십 우선
  const map = new Map();
  for (const m of memberships) {
    if (!m.Business) continue;
    map.set(m.business_id, {
      business_id: m.business_id,
      brand_name: m.Business.brand_name || m.Business.name,
      brand_logo_url: m.Business.brand_logo_url || null,
      slug: m.Business.slug,
      plan: m.Business.plan,
      // 운영 #14/#36 — businesses.owner_id 본인이면 BM role 이 'owner' 로 안 박혀있어도 owner 로 표시.
      // 백엔드 getUserScope 와 동일 기준 → 프론트 canEdit(title/description/project 등) 플래그 정합.
      role: (m.Business.owner_id === userId) ? 'owner' : m.role,  // 'owner' | 'admin' | 'member' | 'ai'
      timezone: m.Business.timezone || 'Asia/Seoul',
      reference_timezones: Array.isArray(m.Business.reference_timezones) ? m.Business.reference_timezones : [],
      // 워크스페이스별 표시명 (메모 project_account_workspace_profile_split)
      member_name: m.name || null,
      member_name_localized: m.name_localized || null,
      // 사이드바 «메뉴 편집»(services/navPrefs) — 사람×워크스페이스. 고객은 없다(편집 안 함)
      nav_prefs: m.nav_prefs || null,
      // 표 열 설정(services/tablePrefs) — 같은 축. 고객은 서버 저장 없음
      table_prefs: m.table_prefs || null,
      // 사이드바 «빠른 이동» 즐겨찾기(services/navFavorites) — 같은 축. 멤버 행에서만 온다
      nav_favorites: m.nav_favorites || null,
    });
  }
  for (const c of clientRows) {
    if (!c.Business) continue;
    if (!map.has(c.business_id)) {
      map.set(c.business_id, {
        business_id: c.business_id,
        brand_name: c.Business.brand_name || c.Business.name,
        brand_logo_url: c.Business.brand_logo_url || null,
        slug: c.Business.slug,
        plan: c.Business.plan,
        role: 'client',
        timezone: c.Business.timezone || 'Asia/Seoul',
        reference_timezones: Array.isArray(c.Business.reference_timezones) ? c.Business.reference_timezones : [],
        // Client 의 워크스페이스 표시명
        member_name: c.display_name || null,
        member_name_localized: c.display_name_localized || null,
      });
    }
  }

  const workspaces = Array.from(map.values()).sort((a, b) => a.business_id - b.business_id);

  // 4) active workspace 결정 — 판정은 pickActiveBusinessId 한 곳(아래 export).
  //   ★ active_business_id 가 삭제된 워크스페이스를 가리키면 map 에 없으므로 첫 워크스페이스로
  //     떨어진다(위에서 걸렀기 때문). 안 거르면 로그인 직후 삭제본에 착지해 화면 전체가 404 가 된다.
  const activeId = pickActiveBusinessId(user.active_business_id, workspaces.map((w) => w.business_id));
  const activeWs = activeId ? map.get(activeId) : null;

  // ★ 2026-09-11 (워크스페이스 단일 정본 설계 C1 · Fable 설계 게이트 치명-1) — **정본을 자가 치유한다.**
  //   로그인은 이 컬럼을 쓰지 않는다(쓰는 곳: 가입·생성·전환 셋). 그래서 컬럼이 NULL 이거나
  //   해제된 멤버십을 가리키는 사용자는 **화면은 첫 워크스페이스, 서버 컬럼은 NULL** 로 갈라져 있었다
  //   (dev 실측 NULL 88명 · 멤버십 보유 45명). 컬럼을 정본으로 쓰려면 해석값과 같아야 한다 —
  //   로그인·me·refresh 가 모두 이 함수를 지나므로 여기 한 곳에서 맞춘다(멱등, 다를 때만 UPDATE).
  if ((activeId || null) !== (user.active_business_id || null)) {
    try {
      await User.update({ active_business_id: activeId || null }, { where: { id: userId } });
      user.active_business_id = activeId || null;
    } catch (e) { console.warn('[auth] active_business_id self-heal failed:', e.message); }
  }

  // 5-b) 고정 창 — 응답 범위만 그 워크스페이스로(위 opts 주석). 판정은 여기 한 곳.
  let scopeWs = activeWs;
  // 숫자 글자만 받는다 — Number('0x7')·Number(' 7')·배열 같은 느슨한 변환을 막는다(Fable 검증 비차단 2)
  const viewId = (typeof opts.viewBusinessId === 'string' && /^\d{1,10}$/.test(opts.viewBusinessId)) || Number.isInteger(opts.viewBusinessId)
    ? Number(opts.viewBusinessId) : null;
  const deviceScope = opts.viewScope === 'device' && opts.viewBusinessId != null;
  if (opts.viewBusinessId != null) {
    const vw = Number.isInteger(viewId) && viewId > 0 ? map.get(viewId) : null;
    // 탭 고정(opts.viewScope 'tab' — 브라우저 탭으로 연 다른 워크스페이스 링크)은 들어갈 수 있는 모든 역할(고객 포함).
    //   전환(switch-workspace)이 받는 범위와 같다 — 새 접근 권한 0. 메일 팝아웃(기본)은 직원만 그대로.
    if (deviceScope) {
      if (vw) scopeWs = vw;   // 못 들어가면 정본 그대로(위 opts 주석)
    } else {
      const roleOk = opts.viewScope === 'tab' ? !!vw : !!vw && VIEW_ROLES.includes(vw.role);
      if (!roleOk) return { view_denied: true };
      scopeWs = vw;
    }
  }

  // 5) is_active 플래그 부착 — 고정 창이면 정본 기준(스위처의 «지금» 은 정본), 기기 범위면 이 응답의 워크스페이스
  const shownId = deviceScope ? (scopeWs ? scopeWs.business_id : null) : activeId;
  for (const w of workspaces) w.is_active = (w.business_id === shownId);

  const userData = user.toJSON();
  userData.workspaces = workspaces;
  if (deviceScope) userData.view_scope = 'device';
  else if (opts.viewBusinessId != null) {
    userData.view_pinned = true;
    userData.canonical_business_id = activeId || null;
  }
  const activeWs_ = scopeWs;
  if (activeWs_) {
    userData.business_id = activeWs_.business_id;
    userData.business_name = activeWs_.brand_name;
    userData.business_role = activeWs_.role;
    // 메뉴 권한(none/read/write) — 화면이 «숨김» 을 따른다(0-E E-2). owner/admin 은 전부 'write'. 고객·없음은 null.
    try {
      userData.menu_levels = (await require('../middleware/menu_permission').getMemberMenuLevels(activeWs_.business_id, user.id))?.menus || null;
    } catch (e) { userData.menu_levels = null; console.warn('[auth] menu_levels failed:', e.message); }
    // 워크스페이스 기능 켜기/끄기(services/modules — 메뉴가 서버 가드와 같은 값을 본다) + 급여 관리자 여부(메뉴 노출용)
    try {
      const { Business } = require('../models');
      const bizRow = await Business.findByPk(activeWs_.business_id, { attributes: ['id', 'modules', 'permissions', 'setup_prompt', 'first_request'] });
      const mods = require('../services/modules').modulesOf(bizRow);
      // 세팅 초안 첫 화면(/setup) 상태 — 값만 싣는다(비밀 아님). «대표 ∧ pending» 판정은 화면 utils/setupGate 한 곳
      //   (ModeGate · 설문 창) · API 는 routes/setup_draft.js 가 대표·관리자로 다시 막는다(docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §5-1)
      userData.setup_prompt = bizRow?.setup_prompt || null;
      userData.first_request = bizRow?.first_request || null;   // 첫날 3단계 — 판정은 화면 utils/firstGate 한 곳
      userData.modules = mods;
      userData.can_manage_payroll = mods.payroll
        ? await require('../services/payrollAccess').canManagePayroll(user.id, activeWs_.business_id, user.platform_role, bizRow)
        : false;
    } catch (e) { userData.modules = null; userData.can_manage_payroll = false; console.warn('[auth] modules failed:', e.message); }
    // Cue 에이전트(내 PC) — 켜진 워크스페이스의 직원에게만 키가 생긴다. 꺼지면 키 자체가 없다(env 첫 줄 · DB 조회 0 · 4단계 B1).
    if (process.env.CUE_AGENT_ENABLED === '1') {
      const cueFlag = require('../services/cueAgentFlag');
      if (cueFlag.isOn(activeWs_.business_id) && ['owner', 'admin', 'member'].includes(activeWs_.role) && !user.is_guest) userData.cue_agent = true;
    }
    // 이 워크스페이스에서 출퇴근을 기록하는가(멤버별 «출퇴근 안 함» — services/attendanceTracking). false 면 출퇴근 위젯·묻기 창이 숨는다.
    try {
      userData.attendance_tracked = await require('../services/attendanceTracking').isTracked(activeWs_.business_id, user.id);
    } catch (e) { userData.attendance_tracked = true; console.warn('[auth] attendance_tracked failed:', e.message); }
    userData.workspace_timezone = activeWs_.timezone;
    userData.workspace_reference_timezones = activeWs_.reference_timezones || [];
    // 워크스페이스 컨텍스트의 표시명 — 사이드바 등 UI 가 active workspace 의 이름을 보여주도록.
    // 메모 project_account_workspace_profile_split: 계정 (User.name) vs 워크스페이스 (BusinessMember.name) 분리.
    userData.nav_prefs = activeWs_.nav_prefs || null;
    userData.table_prefs = activeWs_.table_prefs || null;
    // 즐겨찾기 — 고객에게는 내려주지 않는다(줄도 안 그림 · Fable)
    userData.nav_favorites = activeWs_.role === 'client' ? null : (activeWs_.nav_favorites || null);
    userData.display_name = activeWs_.member_name || user.name;
    userData.display_name_localized = activeWs_.member_name_localized || user.name_localized || null;
  } else {
    userData.business_id = null;
    userData.business_name = null;
    userData.business_role = null;
    userData.menu_levels = null;
    userData.nav_prefs = null;
    userData.table_prefs = null;
    userData.nav_favorites = null;
    userData.modules = null;
    userData.attendance_tracked = true;
    userData.can_manage_payroll = false;
    userData.display_name = user.name;
    userData.display_name_localized = user.name_localized || null;
    userData.workspace_timezone = null;
    userData.workspace_reference_timezones = [];
  }

  // 공지 배너 + 약관 버전 — **세션 payload 의 일부로 여기서 한 번에** 붙인다.
  //   여태 /me 라우트 안에만 있었다. 그래서 부팅 때 프론트가 refresh 로 user 를 받고도
  //   platform 이 없어 /me 를 한 번 더 불러야 했다(왕복 2회). 같은 값의 공식이 두 벌이면
  //   반드시 갈라지므로 라우트별로 덧붙이지 않고 **이 단일 원천에서** 만든다.
  await attachPlatform(userData);
  // 브라우저 «데스크탑 앱에서 열기» 띠를 보여도 되는가 — 받을 수 있는 데스크탑 세션이 살아 있다(services/desktopOpenLinks · 2026-11-25).
  //   부팅은 /me 가 아니라 refresh 응답의 사용자를 쓰므로 단일 원천인 여기에 싣는다.
  userData.desktop_open_links = await require('../services/desktopOpenLinks').hasOpenLinksDesktop(user.id);
  return userData;
};

// 플랫폼 공통 설정(공지·약관 버전) 부착. 실패해도 세션 payload 를 죽이지 않는다.
const attachPlatform = async (userData) => {
  try {
    const { PlatformSetting } = require('../models');
    const ps = await PlatformSetting.findOne({ order: [['id', 'ASC']] });
    if (!ps) return;
    userData.platform = {
      announcement_text: ps.announcement_text || null,
      // 영어 공지 — 비어 있으면 프론트가 한국어로 폴백한다(빈 배너를 띄우지 않기 위해).
      announcement_text_en: ps.announcement_text_en || null,
      announcement_dismissible: !!ps.announcement_dismissible,
      announcement_severity: ps.announcement_severity || 'info',
      current_terms_version: ps.terms_version || '1.0',
      current_privacy_version: ps.privacy_version || '1.0',
      // 처리방침 개정 공지 띠(ChatGPT 광고 측정 픽셀) — 시행일은 공지 시작 + 7일이라 날짜가 서버에 있다(config/policyNotices 의 동적 한 줄).
      privacy_openai_effective: require('../services/openaiPixel').pixelState(ps).effective,
    };
  } catch { /* skip */ }
};

// ============================================
// POST /api/auth/register
// ============================================
router.post('/register', async (req, res, next) => {
  const transaction = await sequelize.transaction();
  try {
    const {
      email,
      password,
      name,
      username,
      // 신규: 워크스페이스 이름(브랜드) — 레거시 호환 위해 business_name 도 허용
      workspace_name,
      business_name,
      default_language,
      // 약관 동의 (필수, 2026-05-05)
      terms_accepted,
      privacy_accepted,
      // 초대 기반 가입 — 토큰 있으면 워크스페이스 생성 안 함 (초대된 워크스페이스에 고객으로 바로 합류)
      invite_token,
    } = req.body;

    const brandName = workspace_name || business_name;
    const lang = default_language === 'en' ? 'en' : 'ko';

    // 초대 토큰 유효성 — ProjectClient/Client/BusinessMember invite_token 매칭 시 워크스페이스 미생성
    //   판정은 수락과 같은 해석기(services/invites.resolveInviteToken — 0-F F-1)
    const inviteResolved = invite_token ? await require('../services/invites').resolveInviteToken(String(invite_token)) : null;

    // Validation — 초대 가입은 워크스페이스명 불필요
    if (!email || !password || !name) {
      await transaction.rollback();
      return errorResponse(res, 'Email, password, and name are required', 400);
    }
    // 시스템 계정 주소(Cue·서버 AI)는 사람 가입에 쓰지 않는다(Fable FIX-5 — 계정 식별을 주소에 맡기지 않지만 겹침 자체를 막는다)
    if (/@system\.planq\.kr$/i.test(String(email).trim())) {
      await transaction.rollback();
      return errorResponse(res, 'email_reserved', 400);
    }
    // 약관 동의 필수 — 한국 개인정보보호법 + GDPR 명시 동의
    if (!terms_accepted || !privacy_accepted) {
      await transaction.rollback();
      return errorResponse(res, 'terms_and_privacy_required', 400);
    }

    // username 검증 (선택 — 안 주면 이메일 prefix 로 자동 생성, 충돌 시 _2, _3... )
    const RESERVED_USERNAMES = new Set([
      'admin', 'administrator', 'root', 'system', 'support', 'help', 'api',
      'planq', 'cue', 'null', 'undefined', 'me', 'profile', 'settings',
    ]);
    let finalUsername = null;
    if (username !== undefined && username !== null && username !== '') {
      const u = String(username).toLowerCase().trim();
      if (!/^[a-z0-9_-]{3,30}$/.test(u)) {
        await transaction.rollback();
        return errorResponse(res, 'invalid_username_format', 400);
      }
      if (RESERVED_USERNAMES.has(u)) {
        await transaction.rollback();
        return errorResponse(res, 'username_reserved', 409);
      }
      const dup = await User.findOne({ where: { username: u }, transaction });
      if (dup) {
        await transaction.rollback();
        return errorResponse(res, 'username_taken', 409);
      }
      finalUsername = u;
    }

    if (password.length < 8) {
      await transaction.rollback();
      return errorResponse(res, 'Password must be at least 8 characters', 400);
    }

    if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
      await transaction.rollback();
      return errorResponse(res, 'Password must contain both letters and numbers', 400);
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      await transaction.rollback();
      return errorResponse(res, 'Invalid email format', 400);
    }

    // Cue 시스템 이메일 차단 (일반 가입에서 사용 불가)
    if (/^cue\+\d+@system\.planq\.kr$/.test(email)) {
      await transaction.rollback();
      return errorResponse(res, 'Reserved email address', 400);
    }

    // Check duplicate
    const existing = await User.findOne({ where: { email }, transaction });
    if (existing) {
      await transaction.rollback();
      return errorResponse(res, 'Email already registered', 409);
    }

    // 1. Create human User
    // username 미입력 시 이메일 prefix 로 자동 생성 (충돌 시 _2, _3 ...)
    if (!finalUsername) {
      const base = String(email).split('@')[0]
        .toLowerCase().replace(/[^a-z0-9_-]/g, '_')
        .replace(/_+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || `user_${Date.now()}`;
      let candidate = base.length >= 3 ? base : (base + '___').slice(0, 3);
      let n = 1;
      while (n < 100) {
        const exists = await User.findOne({ where: { username: candidate }, transaction });
        if (!exists) { finalUsername = candidate; break; }
        n += 1;
        const suffix = `_${n}`;
        candidate = base.slice(0, 30 - suffix.length) + suffix;
      }
    }

    const password_hash = await bcrypt.hash(password, 12);
    // 약관 버전 — platform_settings 의 현재 버전 기록
    let termsVersion = '1.0';
    let privacyVersion = '1.0';
    try {
      const { PlatformSetting } = require('../models');
      const ps = await PlatformSetting.findOne({ order: [['id', 'ASC']], transaction });
      if (ps) {
        termsVersion = ps.terms_version || '1.0';
        privacyVersion = ps.privacy_version || '1.0';
      }
    } catch { /* fallback default */ }
    // 회원가입 이메일 인증 토큰 (raw 는 메일에만, DB 는 sha256 hash)
    const crypto = require('crypto');
    const verifyTokenRaw = crypto.randomBytes(32).toString('hex');
    const verifyTokenHash = crypto.createHash('sha256').update(verifyTokenRaw).digest('hex');
    const verifyExpires = new Date(Date.now() + 72 * 60 * 60 * 1000); // 72h
    const user = await User.create({
      email, password_hash, name, username: finalUsername, language: lang, is_ai: false,
      terms_accepted_at: new Date(),
      terms_version: termsVersion,
      privacy_accepted_at: new Date(),
      privacy_version: privacyVersion,
      email_verify_token: verifyTokenHash,
      email_verify_expires: verifyExpires,
      // 가입 요청의 접속 나라(IP 미보관) — 세 번째 언어 고르기용 집계(2026-12-08)
      signup_country: require('../services/geoCountry').countryOf(req.ip),
    }, { transaction });

    // 2. 워크스페이스는 만들지 않는다 (2026-11-06 · docs/SIGNUP_START_JOIN_DESIGN.md D1) — Irene «모르는 새 그냥 만들어지면 안되잖아».
    //   가입 = 계정만. 만들기는 «시작하기»(/welcome) 에서 체험 안내를 읽고 누르는 명시적 행동(POST /api/businesses →
    //   services/workspaceCreate 한 문). 옛 번들이 workspace_name·plan_code 를 실어 와도 쓰지 않는다(아래 집계 로그).
    if (brandName || req.body?.plan_code) {
      console.log('[register] legacy workspace fields ignored', JSON.stringify({ name: !!brandName, plan: !!req.body?.plan_code }));
    }
    //  연결(초대 수락)은 커밋 **뒤** acceptInvite 를 best-effort 로 부른다(0-F F-1). 실패해도 가입은 성공 —
    //  프론트가 /invite/:token 으로 가서 자동 수락을 한 번 더 시도하고, 실패 이유(쿼터 등)를 그 화면이 말한다.

    // 5. Generate tokens
    // remember=true (default): pwa=365일 / web=30일 persistent cookie — sliding renewal 로 활동 시 자동 연장
    // remember=false (공용 PC OFF): session cookie — 브라우저 닫으면 자동 로그아웃
    //   #244 — remember 를 토큰 발급보다 먼저 읽어 persist claim 에 실어 보낸다 (회전 시 승격 차단).
    const remember = req.body?.remember !== false;
    const clientKind = resolveClientKind(req);
    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user, clientKind, remember);

    // 6. Save refresh token row (다중 디바이스 세션 — 신규 row, 기존 row 영향 X)
    const regRow = await createRefreshTokenRow(user, refreshToken, req, transaction, { clientKind });

    await transaction.commit();
    // 가입 = 곧 첫 로그인(세션을 준다). commit **뒤**에 쓴다 — 롤백된 가입에 로그인 기록이 남지 않게.
    authAudit.signInOk(req, user, { method: 'register', clientKind, remember });
    if (inviteResolved) {
      try {
        await require('../services/invites').acceptInvite(user, inviteResolved, { io: req.app.get('io'), actorReq: { user: { id: user.id }, ip: req.ip, headers: req.headers, body: {} } });
      } catch (e) { console.warn('[register invite accept]', e.code || e.message); }
    }

    // 6. 세션 쿠키 한 벌(rt_<id>·rt_last·옛 refresh_token·힌트·이미지) — setRefreshCookies 한 곳 + 기기 계정 묶음 정리
    setRefreshCookies(res, refreshToken, regRow, remember);
    await deviceAccounts.afterLogin(req, res, user.id, remember ? TTL_MS_BY_KIND[clientKind] : undefined);

    // ★ 2026-09-08 — 여기서 user 객체를 **손으로 다시 만들면서 workspaces 를 빼먹고 있었다.**
    //   WorkspaceSwitcher 는 /api/businesses 가 아니라 이 응답의 user.workspaces 를 렌더한다
    //   (위 getUserWithBusiness 주석의 계약). 빈 배열이면 '워크스페이스 없음 · 눌러서 새로 만들기'.
    //   그래서 **가입 직후 첫 화면이 방금 만든 워크스페이스를 없다고 말했다**(재현 2/2).
    //   로그인하면 정상으로 보였다 — 로그인은 이 함수를 쓰기 때문이다.
    //   신규 고객이 보는 맨 첫 장면이라 두 벌로 두지 않는다. 로그인과 **같은 함수**를 부른다.
    //   초대 가입(business 없음)도 같이 좋아진다 — 고객으로 합류한 워크스페이스가 그대로 실린다.
    const userData = await getUserWithBusiness(user.id);

    successResponse(res, {
      token: accessToken,
      user: userData,
    }, 'Registration successful', 201);

    // 플랫폼 관리자 알림 + 회원가입 이메일 인증 메일 — fan-out 비동기 (응답 지연 X)
    setImmediate(() => {
      const { notifyPlatformAdmins, APP_URL } = require('../services/platformNotify');
      // 플랫폼 관리자 «신규 워크스페이스» 알림은 이제 만들기(POST /api/businesses) 쪽이 보낸다 — 가입은 계정만.
      // 신규 가입자에게 이메일 인증 메일 자동 발송
      const emailService = require('../services/emailService');
      emailService.sendSignupVerifyEmail({
        to: user.email,
        name: user.name,
        verifyToken: verifyTokenRaw,
        ttlHours: 72,
        lang: user.language,
      }).catch(() => null);
    });
  } catch (error) {
    await transaction.rollback();
    // Race: 두 요청이 동시에 같은 email/username 으로 가입 시도 시 UNIQUE constraint 발동.
    // findOne 검증을 통과해도 DB 레벨에서 마지막 1건만 살고 나머지는 여기서 catch.
    if (error?.name === 'SequelizeUniqueConstraintError') {
      const fields = error.errors?.map((e) => e.path) || [];
      if (fields.includes('email')) return errorResponse(res, 'Email already registered', 409);
      if (fields.includes('username')) return errorResponse(res, 'username_taken', 409);
      if (fields.includes('slug')) return errorResponse(res, 'workspace_slug_taken', 409);
      return errorResponse(res, 'duplicate_constraint', 409);
    }
    next(error);
  }
});

// ============================================
// 비밀번호 로그인과 같은 세션 발급 — access 토큰 + refresh 행·쿠키 + 세션 힌트 + 이미지 쿠키 + 감사.
//   /login 과 dev-login 이 같이 쓴다(두 벌이면 쿠키 한쪽이 빠져 «dev 에서만 이미지가 안 뜨는» 식으로 갈라진다).
// ============================================
async function issueLoginSession(req, res, user, { method = 'password' } = {}) {
  // remember=true (default): pwa=365일 / web=30일 persistent cookie — sliding renewal
  // remember=false (공용 PC): session cookie — 브라우저 닫으면 자동 로그아웃
  //   #244 — remember 를 발급 전에 읽어 persist claim 으로 실어 보낸다 (회전 시 영구쿠키 승격 차단).
  const remember = req.body?.remember !== false;
  const clientKind = resolveClientKind(req);
  const accessToken = generateAccessToken(user);
  const refreshToken = generateRefreshToken(user, clientKind, remember);

  // 다중 디바이스 — 신규 row 추가 (기존 디바이스 row 들 영향 X)
  const row = await createRefreshTokenRow(user, refreshToken, req, null, { clientKind });
  await user.update({ last_login_at: new Date() });

  // 세션 쿠키 한 벌(rt_<id>·rt_last·옛 refresh_token·힌트·이미지)은 setRefreshCookies 한 곳.
  //   그 뒤 기기 계정 묶음 — «계정 추가» 의도가 없으면 이 기기의 다른 계정은 정리(공용 PC, MULTI_ACCOUNT_DESIGN 7절 2).
  setRefreshCookies(res, refreshToken, row, remember);
  await deviceAccounts.afterLogin(req, res, user.id, remember ? TTL_MS_BY_KIND[clientKind] : undefined);

  // Get user with business info
  const userData = await getUserWithBusiness(user.id);

  authAudit.signInOk(req, user, { method, clientKind, remember });
  return { accessToken, userData };
}

// ============================================
// POST /api/auth/login
// ============================================
router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return errorResponse(res, 'Email and password required', 400);
    }

    // 이메일 또는 username으로 로그인
    const { Op } = require('sequelize');
    const isEmail = email.includes('@');
    const user = await User.findOne({
      where: isEmail ? { email } : { username: email }
    });
    if (!user) {
      // 없는 계정은 감사 행을 만들지 않는다(무인증 INSERT·열거 흔적) — 경고 한 줄만. 입력값은 싣지 않는다.
      authWarn('login 401 no_account ip=%s', req.ip);
      return errorResponse(res, 'Invalid email or password', 401);
    }

    // AI 계정(Cue) 로그인 차단
    // #259 — 게스트 그림자 계정도 같이 막는다. 로그인용이 아니라 **메시지 작성자 자리**를 채우는
    //   계정이다(messages.sender_id NOT NULL). 뚫리면 그 고객 명의로 워크스페이스에 들어온다.
    if (user.is_ai || user.is_guest) {
      authAudit.signInFail(req, user, 'blocked_account', { clientKind: resolveClientKind(req) });
      return errorResponse(res, 'Invalid email or password', 401);
    }

    const isValid = await bcrypt.compare(password, user.password_hash);
    if (!isValid) {
      authAudit.signInFail(req, user, 'bad_password', { clientKind: resolveClientKind(req) });
      return errorResponse(res, 'Invalid email or password', 401);
    }

    // ★ 상태 검사는 비밀번호 검증 뒤에 (enumeration 방지 — Fable 🟠3).
    //   탈퇴 유예 중이면 복구 안내 code 로 구분(프론트가 suspended 와 다르게 "복구하시겠습니까" 표시).
    if (user.status === 'deleted') {
      const pending = user.deletion_scheduled_at && new Date(user.deletion_scheduled_at) > new Date();
      if (pending) {
        authAudit.signInFail(req, user, 'deleted_pending', { clientKind: resolveClientKind(req) });
        return res.status(403).json({
          success: false, message: 'Account pending deletion', code: 'account_deleted_pending',
          recoverable: true, grace_until: user.deletion_scheduled_at,
        });
      }
      authAudit.signInFail(req, user, 'deleted', { clientKind: resolveClientKind(req) });
      return errorResponse(res, 'Account deleted', 403, 'account_deleted');
    }
    if (user.status !== 'active') {
      authAudit.signInFail(req, user, 'suspended', { clientKind: resolveClientKind(req) });
      return errorResponse(res, 'Account suspended', 403, 'account_suspended');
    }

    // 세션 발급은 issueLoginSession 한 곳 — dev-login(routes/auth_dev_login.js)도 같은 함수를 쓴다.
    const { accessToken, userData } = await issueLoginSession(req, res, user, { method: 'password' });
    successResponse(res, {
      token: accessToken,
      user: userData
    }, 'Login successful');
  } catch (error) {
    next(error);
  }
});

// refresh 본문의 device_ws({ "<계정id>": 워크스페이스 }) — 이 기기가 계정마다 마지막에 고른 곳(localStorage).
//   화면은 부팅 순간 자기가 어느 계정인지 모르므로 지도째 싣고, 서버가 쿠키로 정해진 계정 값만 고른다(왕복 1회 절약).
//   판정은 getUserWithBusiness 의 멤버·고객 지도 — 값이 이상하면 정본으로 답할 뿐 새 권한은 없다.
function deviceViewOpts(req, userId) {
  const m = req.body && req.body.device_ws;
  if (!m || typeof m !== 'object' || Array.isArray(m)) return {};
  const key = String(userId);
  if (!Object.prototype.hasOwnProperty.call(m, key)) return {};
  const v = Number(m[key]);
  return Number.isInteger(v) && v > 0 ? { viewBusinessId: v, viewScope: 'device' } : {};
}

// ============================================
// POST /api/auth/refresh
// ============================================
router.post('/refresh', async (req, res, next) => {
  try {
    // 여러 계정(MULTI_ACCOUNT_DESIGN 7절 3) — 미뤄 둔 «보통 로그인» 정리 먼저, 그다음 지금 계정(rt_last) 쿠키를 고른다.
    //   창이 자기 계정(user_id)을 실어 왔는데 기기의 지금 계정과 다르면 409 — 회전·이미지 쿠키 발급 없이(늦게 깬 창이 rt_last·pq_img 를 뒤집지 않게).
    const bundle = await deviceAccounts.housekeep(req, res);
    const activeId = deviceAccounts.activeUid(req, bundle);
    const wantId = Number(req.body?.user_id || 0);
    if (wantId && activeId && wantId !== activeId) {
      return errorResponse(res, 'Account switched on this device', 409, 'account_stale');
    }
    const refreshToken = activeId ? bundle[activeId] : null;
    if (!refreshToken) {
      // #244 (D3) — 동반 쿠키로 "게스트 부팅"과 "refresh_token 표적 소실"을 갈라 기록한다.
      //   hint=1 인데 refresh_token 이 없다 = 세션이 있어야 정상인데 사라졌다 → 진짜 사고.
      //   hint 도 없다 = jar 전체 삭제 또는 그냥 게스트/크롤러 → 정상일 수 있음(노이즈).
      const hint = req.cookies?.[SESSION_HINT] === '1';
      authWarn(
        'refresh 401 no_cookie session_hint=%s ua=%s ip=%s',
        hint ? 'PRESENT(세션 증발 의심)' : 'absent',
        (req.headers['user-agent'] || '').slice(0, 80), req.ip
      );
      return errorResponse(res, 'Refresh token required', 401, 'no_cookie');
    }

    // 1. JWT 시그니처 / 만료 검증
    let decoded;
    try {
      decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    } catch (err) {
      authWarn('refresh 401 jwt_invalid name=%s', err.name);
      return errorResponse(res, 'Invalid or expired refresh token', 401, 'jwt_invalid');
    }

    // 2. refresh_tokens row 조회 — token_hash 매칭
    const tokenHash = hashRefreshToken(refreshToken);
    const tokenRow = await RefreshToken.findOne({ where: { token_hash: tokenHash } });

    // 3. row 없음 또는 user_id 불일치 — 위조/탈취 의심
    if (!tokenRow || tokenRow.user_id !== decoded.userId) {
      authWarn('refresh 401 no_row user=%s row_exists=%s', decoded.userId, !!tokenRow);
      return errorResponse(res, 'Invalid refresh token', 401, 'no_row');
    }

    // 4. 이미 revoked — 재사용 시도.
    //    grace window (15분) 내 + 후속 row active → 정상 race (다중 탭 / PWA wake / bfcache) 로 간주.
    //    → 새 access token 만 발급 (cookie 미갱신). 도난 방어 유지하면서 멀쩡한 사용자 강제 logout 회귀 차단.
    //
    //    grace 변경 사이클별:
    //      30s → 5min (N+7, PWA wake-up 흡수)
    //      → 15min (N+17, Chrome bfcache + 14분 idle 후 stale tab 시나리오 실 발생 박제)
    //
    //    [중요 변경 — 사이클 N+17] chain follow 자체 폐지.
    //      이전 동작: revoke grace 밖이면 successor chain 끝까지 따라가 active row 들도 reuse_detected.
    //      문제: 다중 탭 / bfcache / 다른 디바이스 race 가 정상 사용자의 마지막 active token 까지 죽임.
    //            Irene 실 사례 (#1451) — 14분 idle 후 옛 cookie 호출 → chain 따라 active 까지 죽음 → logout.
    //      신 동작: grace 밖이어도 chain 안 따라감. 호출된 stale row 만 audit log 남기고 401.
    //              정상 사용자의 다른 active row 보존 → cookie 살아있는 한 다음 호출은 정상 통과.
    //      도난 trade-off: 도난자가 stale token 으로 한 번 401 받지만 chain 차단 없음.
    //                     PlanQ 의 실제 도난 의심 0건 vs race-induced logout 빈도 vs UX 안정성 trade-off.
    if (tokenRow.revoked_at) {
      const ROTATION_GRACE_MS = 15 * 60 * 1000;  // 5min → 15min
      const revokedAgo = Date.now() - new Date(tokenRow.revoked_at).getTime();

      // ── #244 수령 확인(delivery-confirmation) 회전 ───────────────────────────
      //
      //   사망 기전(운영 실측): 회전은 서버에 커밋됐는데 응답의 Set-Cookie 가 브라우저에
      //   착지하지 못하면 jar 에는 **이미 revoke 된 옛 쿠키**만 남는다. 그 쿠키는 grace 15분이
      //   지나는 순간 영구 401 이 된다. 실제 사망 3건의 경과는 23분/44분/89분 — **전부 창 밖**이었다.
      //   Mac Chrome 은 PWA 창과 탭이 jar 를 공유하므로 한 번 독이 되면 전부 연쇄로 죽는다.
      //
      //   ★ 시간 창을 늘리는 것은 대리 지표를 늘리는 것일 뿐이다.
      //     진짜 질문은 **"클라이언트가 후속 토큰을 실제로 받았는가"** 이고,
      //     그 답은 **후속 row 가 한 번이라도 사용됐는가**(first_used_at)로 알 수 있다.
      //
      //   후속이 **한 번도 안 쓰였다** = 클라이언트가 못 받았다 → 우리 잘못이므로 **치유**한다.
      //     이때 안 쓰인 후속은 폐기(superseded_undelivered)하고 새 토큰을 발급해 fork 를 막는다.
      //   후속이 **이미 쓰였다** = 클라이언트가 받았다 → 옛 것을 내미는 건 정상 race(창 안) 이거나
      //     도난이다 → 창 안이면 옛 동작(access token 만), 창 밖이면 401.
      //
      //   도난 상한: 후속 미사용이어도 revoke 후 72시간이 지나면 치유하지 않는다.
      //     수령 실패는 즉시 다음 요청에서 드러나므로 72h 면 충분히 넉넉하고,
      //     오래 전 유출된 쿠키가 영구 유효해지는 것을 막는다.
      //
      //   ★ 순서가 계약이다 — **grace 창 안(무쓰기 경로)이 먼저**다.
      //     치유를 앞에 두면 같은 쿠키로 들어온 병렬 요청 10발이 전부 쓰기를 시도해
      //     서로의 후속을 폐기하며 경합한다(실측: 200 이 10/10 → 5/10 으로 붕괴).
      //     in-flight race 는 옛 grace 경로가 쓰기 없이 흡수하고,
      //     치유는 **창을 넘긴 진짜 독(poison) 상태**에서만 발동한다.
      const DELIVERY_HEAL_MAX_MS = 72 * 60 * 60 * 1000;
      if (tokenRow.revoked_reason === 'rotated' && tokenRow.replaced_by_id
        && revokedAgo >= ROTATION_GRACE_MS && revokedAgo < DELIVERY_HEAL_MAX_MS) {
        const succ = await RefreshToken.findByPk(tokenRow.replaced_by_id);
        // first_used_at 이 NULL 이고 succ 가 아직 살아있을 때만 = "못 받은 것이 확실"
        //   ★ 배포 직후 옛 row 는 전부 first_used_at=NULL 이다. 그래서 `succ.created_at` 이
        //     컬럼 도입 이전이면 판단 근거가 없다고 보고 이 경로를 타지 않는다(옛 시간 grace 로 폴백).
        //   ★ `succ.created_at` 로 읽으면 안 된다 — 이 모델은 underscored 라 **인스턴스 속성은
        //     `createdAt`** 이다. `created_at` 은 undefined → NaN 비교 → 가드가 **항상 거짓**이 되어
        //     치유 경로가 통째로 죽는다(이 저장소의 알려진 ORM 표면 함정).
        const succCreatedMs = new Date(succ && (succ.createdAt || succ.created_at) || 0).getTime();
        const succUnused = succ && !succ.revoked_at && !succ.first_used_at
          && succCreatedMs >= DELIVERY_EPOCH_MS;
        if (succUnused) {
          const user = await User.findByPk(tokenRow.user_id);
          if (user && user.status === 'active' && !user.is_ai && !user.is_guest) {
            const persist = decoded.persist !== false;
            const inheritKind = tokenRow.client_kind || 'web';
            const accessTok = generateAccessToken(user);
            const healToken = generateRefreshToken(user, inheritKind, persist);
            const healRow = await createRefreshTokenRow(user, healToken, req, null, { clientKind: inheritKind, openLinks: tokenRow.open_links === true });
            // 미수령 후속은 폐기 — 놔두면 회전마다 체인이 갈라져 활성 row 가 무한 증식한다.
            await succ.update({ revoked_at: new Date(), revoked_reason: 'superseded_undelivered', replaced_by_id: healRow.id });
            await tokenRow.update({ replaced_by_id: healRow.id });
            setRefreshCookies(res, healToken, healRow, persist);
            authWarn(
              'refresh delivery_heal user=%d stale_row=%d undelivered_row=%d new_row=%d revoked_ago_min=%d kind=%s',
              user.id, tokenRow.id, succ.id, healRow.id, Math.round(revokedAgo / 60000), inheritKind
            );
            const userData = await getUserWithBusiness(user.id, deviceViewOpts(req, user.id));
            return successResponse(res, { token: accessTok, user: userData });
          }
        }
      }

      if (
        tokenRow.revoked_reason === 'rotated' &&
        tokenRow.replaced_by_id &&
        revokedAgo < ROTATION_GRACE_MS
      ) {
        const successor = await RefreshToken.findByPk(tokenRow.replaced_by_id);
        if (successor && !successor.revoked_at) {
          const user = await User.findByPk(tokenRow.user_id);
          if (user && user.status === 'active' && !user.is_ai && !user.is_guest) {
            // ── #244 (D2) grace 창 쿠키 자가치유 ──────────────────────────────
            //
            //   왜: 여기 도달했다는 건 브라우저가 **이미 회전된 옛 쿠키**를 아직 들고 있다는 뜻이다
            //   (회전 응답의 Set-Cookie 유실 — 응답 중단·탭 종료·경합). 종전 동작은 access token 만
            //   주고 쿠키를 고쳐주지 않아, 그 쿠키는 grace 15분이 지나는 순간 **영구히 401** 이 됐다.
            //   → 사용자는 아무 잘못 없이 강제 로그아웃. 누적 stale_reuse 267건이 그 흔적이다.
            //   서버는 raw 토큰을 해시로만 보관하므로 후속 토큰을 다시 내려줄 수 없다 →
            //   **새 토큰을 발급해 쿠키를 고쳐주는 것이 유일한 치유법**이다.
            //
            //   캡: stale row 당 1회. 도난된 stale 쿠키 하나로 365일 체인을 반복 분기시키는 것을 막는다.
            //   2회차부터는 종전 동작(access token 만, 쿠키 미갱신)으로 폴백 — 무회귀.
            const persist = decoded.persist !== false;
            const accessTok = generateAccessToken(user);
            const userData = await getUserWithBusiness(user.id, deviceViewOpts(req, user.id));

            if (!tokenRow.grace_successor_id) {
              const inheritKind = tokenRow.client_kind || 'web';
              const healToken = generateRefreshToken(user, inheritKind, persist);
              const healRow = await createRefreshTokenRow(user, healToken, req, null, { clientKind: inheritKind, openLinks: tokenRow.open_links === true });
              await tokenRow.update({ grace_successor_id: healRow.id });
              setRefreshCookies(res, healToken, healRow, persist);
              authWarn(
                'refresh grace_reissue user=%d stale_row=%d new_row=%d revoked_ago_s=%d kind=%s',
                user.id, tokenRow.id, healRow.id, Math.round(revokedAgo / 1000), inheritKind
              );
            } else {
              // 캡 발동 — 이미 이 stale row 로 한 번 치유했다. 종전 동작 유지.
              authWarn(
                'refresh grace_cap user=%d stale_row=%d already_reissued_row=%d',
                user.id, tokenRow.id, tokenRow.grace_successor_id
              );
            }
            return successResponse(res, { token: accessTok, user: userData });
          }
        }
      }
      // grace 밖 — audit log 만 (chain follow 폐지)
      authWarn(
        'refresh 401 stale_reuse user=%d row=%d revoked_ago_min=%d reason=%s',
        tokenRow.user_id, tokenRow.id, Math.round(revokedAgo / 60000), tokenRow.revoked_reason
      );
      authAudit.refreshReuse(req, tokenRow.user_id, { revokedReason: tokenRow.revoked_reason });
      return errorResponse(res, 'Refresh token reuse detected', 401, 'stale_reuse');
    }

    // 5. 만료
    if (tokenRow.expires_at && new Date(tokenRow.expires_at) < new Date()) {
      await tokenRow.update({ revoked_at: new Date(), revoked_reason: 'expired' });
      return errorResponse(res, 'Expired refresh token', 401, 'expired');
    }

    // 6. user 검증
    const user = await User.findByPk(tokenRow.user_id);
    // #259 — 게스트 그림자 계정은 refresh 로도 세션을 살릴 수 없다.
    //   정상 경로로 그 row 가 생길 방법은 지금 없지만, heal 2곳만 막고 본경로를 비워 두면
    //   나중에 어떤 경로로든 row 가 생기는 날 그대로 뚫린다(설계에 명시된 항목).
    if (!user || user.status !== 'active' || user.is_ai || user.is_guest) {
      return errorResponse(res, 'Invalid user', 401, 'invalid_user');
    }

    // 7. Rotate — 옛 row revoke (rotated) + 새 row 생성 + 새 cookie
    //    옛 row 의 replaced_by_id 에 새 row id 저장 (다중 탭 race 흡수에 사용)
    //    client_kind 는 옛 row 그대로 따라감 (PWA·폰 앱·데스크탑 앱은 365일 유지, 데스크탑 브라우저는 30일).
    //    sliding renewal — createRefreshTokenRow 가 NOW + TTL_MS_BY_KIND[kind] 로 새 만료 갱신.
    //    persist 는 최초 로그인의 remember 를 그대로 승계 (#244 — 세션쿠키가 영구쿠키로 승격되던 것 차단).
    // #244 — **수령 확인 기록**. 이 토큰이 클라이언트에 실제로 도달했다는 유일한 증거다.
    //   최초 1회만 쓴다(이후 회전마다 UPDATE 하지 않는다 — 쓰기 증폭 방지).
    if (!tokenRow.first_used_at) await tokenRow.update({ first_used_at: new Date() });

    const inheritKind = tokenRow.client_kind || 'web';
    const persist = decoded.persist !== false;
    const newAccessToken = generateAccessToken(user);
    const newRefreshToken = generateRefreshToken(user, inheritKind, persist);

    const successorRow = await createRefreshTokenRow(user, newRefreshToken, req, null, { clientKind: inheritKind, openLinks: tokenRow.open_links === true });
    await tokenRow.update({
      revoked_at: new Date(),
      revoked_reason: 'rotated',
      replaced_by_id: successorRow.id,
    });

    // Rolling renewal — DB 새 row 의 expires_at 과 cookie maxAge 를 동기화.
    // 회귀 fix: 이전엔 옛 row.expires_at 기준이라 DB(매번 새로 갱신)와 cookie(점진 감소)가
    // 불일치 → 만료 전인데도 cookie 가 먼저 사라져 자주 로그아웃. 새 row 의 만료시각으로 통일.
    setRefreshCookies(res, newRefreshToken, successorRow, persist);

    const userData = await getUserWithBusiness(user.id, deviceViewOpts(req, user.id));
    successResponse(res, { token: newAccessToken, user: userData });
  } catch (error) {
    next(error);
  }
});

// ============================================
// POST /api/auth/session-diag  — #244 (D3) 세션 종결 비콘
// ============================================
//
//   왜 필요한가: #244 조사에서 서버 로그만으로는 "쿠키가 사라졌다"까지밖에 못 갔다. 무엇이
//   지웠는지, 그 순간 클라이언트가 어떤 상태였는지를 알 방법이 전혀 없었다. 다음 재발 때는
//   원인이 바로 특정되도록, 세션이 끝나는 그 시점의 클라이언트 상태를 한 줄 남긴다.
//
//   인증을 요구하지 않는다 — 세션이 끝났다는 사실 자체가 이 요청의 내용이다.
//   부작용이 없고(로그만) 비용 라우트도 아니지만, 로그 폭주는 그 자체가 사고이므로
//   IP 당 60초 1건으로 조인다. 본문은 화이트리스트 필드만, 길이도 잘라서 받는다.
const diagSeen = new Map();   // ip → 마지막 수신 ms
function diagThrottled(ip) {
  const now = Date.now();
  const last = diagSeen.get(ip) || 0;
  if (now - last < 60 * 1000) return true;
  diagSeen.set(ip, now);
  if (diagSeen.size > 500) {  // 무한 증식 방지 — 오래된 항목 정리
    for (const [k, t] of diagSeen) if (now - t > 10 * 60 * 1000) diagSeen.delete(k);
  }
  return false;
}
const trunc = (v, n) => String(v == null ? '' : v).slice(0, n);

// audit-exempt: 세션 종료 진단 로그(authWarn)만 남긴다 — 저장·변경 없음
router.post('/session-diag', (req, res) => {
  try {
    if (diagThrottled(req.ip)) return successResponse(res, null);
    const hint = req.cookies?.[SESSION_HINT] === '1';
    const hasRefresh = !!req.cookies?.refresh_token;
    authWarn(
      'session_end reason=%s code=%s last_success=%s kind=%s standalone=%s ' +
      'cookies(refresh=%s hint=%s) ua=%s ip=%s',
      // 40 — `api_401_then_refresh_unauthorized` 가 32 에서 잘려 마지막 글자가 사라지고 있었다.
      //   진단 로그에서 사유가 잘리면 grep 집계가 어긋난다.
      trunc(req.body?.reason, 40),
      trunc(req.body?.code, 32),
      trunc(req.body?.last_success_at, 32),
      trunc(req.body?.client_kind, 16),
      req.body?.standalone === true ? 'yes' : 'no',
      hasRefresh, hint,
      (req.headers['user-agent'] || '').slice(0, 80), req.ip
    );
    return successResponse(res, null);
  } catch {
    return successResponse(res, null);   // 진단이 사용자 흐름을 막으면 안 된다
  }
});

// ============================================
// POST /api/auth/logout
// ============================================
router.post('/logout', async (req, res, next) => {
  try {
    // 여러 계정(MULTI_ACCOUNT_DESIGN 7절 5) — body { user_id | all, endpoint?, native?{kind,token} }.
    //   아무것도 없으면(옛 화면) 지금 계정 하나. 폐기하는 계정 × **이 기기** 푸시 행만 지운다 — 다른 계정 푸시·다른 기기 세션은 그대로.
    const bundle = deviceAccounts.readBundle(req);
    const activeId = deviceAccounts.activeUid(req, bundle);
    const all = req.body?.all === true;
    const want = Number(req.body?.user_id || 0) || activeId;
    const targets = all ? Object.keys(bundle).map(Number) : (want && bundle[want] ? [want] : []);
    const hadCookie = targets.length > 0;

    let revokedCount = 0;
    for (const uid of targets) {
      authAudit.signOut(req, uid);
      revokedCount += await deviceAccounts.revokeRaw(bundle[uid], 'logout');
      deviceAccounts.clearAccountCookie(res, uid);
    }
    // 이 기기의 그 계정 푸시 구독 — endpoint(웹) 또는 kind:token(앱)
    const nat = req.body?.native;
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.slice(0, 500)
      : (nat && ['apns', 'fcm'].includes(nat.kind) && nat.token ? `${nat.kind}:${String(nat.token).slice(0, 255)}` : null);
    let pushRemoved = 0;
    if (endpoint && targets.length) {
      pushRemoved = await require('../models').PushSubscription.destroy({ where: { endpoint, user_id: targets } });
    }
    const remaining = Object.keys(bundle).map(Number).filter((id) => !targets.includes(id));

    // #244 관측 — **이 라우트가 쿠키를 지우는 유일한 서버 경로인데 호출 기록이 없었다.** 사실을 남긴다.
    authWarn(
      'logout called had_cookie=%s revoked=%d accounts=%d remaining=%d push_removed=%d ua=%s ip=%s',
      hadCookie ? 'yes' : 'no', revokedCount, targets.length, remaining.length, pushRemoved,
      (req.headers['user-agent'] || '').slice(0, 80), req.ip
    );

    if (remaining.length === 0) {
      // 기기의 마지막 계정 — 종전처럼 전부 지운다
      deviceAccounts.clearAllCookies(req, res);
      res.clearCookie('refresh_token', { path: '/api/auth' });
      clearImageCookie(res);   // 로그아웃하면 이미지 신원도 같이 사라져야 한다
      res.clearCookie('refresh_token', { path: '/' });
      // 동반 힌트도 같이 — 안 지우면 정상 로그아웃이 "세션 증발"로 오탐 기록된다 (#244 D3).
      res.clearCookie(SESSION_HINT, { path: '/' });
      return successResponse(res, { remaining: [] }, 'Logged out');
    }
    // 남은 계정이 있다 — 지금 계정을 지웠으면 다음 계정을 지금 계정으로(옛 refresh_token 도 그 계정 것으로 · has_session 유지).
    if (targets.includes(activeId)) {
      const nextId = remaining[0];
      // 수명은 /switch 와 같게 — 그 계정 refresh 행이 끝나는 때까지. 세션 쿠키로 두면 브라우저를 껐다 켤 때
      //   rt_last 가 사라져 «지금 계정» 이 첫 쿠키로 떨어진다(Fable 2026-11-04 비차단 3).
      const nextChk = await deviceAccounts.inspectRaw(nextId, bundle[nextId]);
      const nextMaxAge = nextChk.row && nextChk.row.expires_at
        ? Math.max(0, new Date(nextChk.row.expires_at).getTime() - Date.now()) : undefined;
      deviceAccounts.setLast(res, nextId, nextMaxAge);
      res.cookie('refresh_token', bundle[nextId], { httpOnly: true, secure: cookieSecure(res), sameSite: 'lax', path: '/api/auth',
        ...(nextMaxAge != null ? { maxAge: nextMaxAge } : {}) });
      clearImageCookie(res);   // 다음 계정 이미지 쿠키는 그 계정 refresh 가 다시 준다
    }
    return successResponse(res, { remaining }, 'Logged out');
  } catch (error) {
    next(error);
  }
});

// ============================================
// GET /api/auth/me
// ============================================
router.get('/me', authenticateToken, async (req, res, next) => {
  try {
    // ?view_ws=N — 고정 창(메일 팝아웃)이 자기 워크스페이스 범위로 받는다. 직원 멤버가 아니면 403(창이 정본으로 돌아간다).
    //   &view_scope=tab — 브라우저 탭 고정(다른 워크스페이스 링크, 2026-12-15) · 고객 포함 · 사칭 중이면 거절.
    //   &view_scope=device — 이 기기가 고른 워크스페이스(2026-12-24) · 못 들어가면 거절 대신 정본으로 답한다 · 사칭 중이면 거절.
    const hasView = req.query.view_ws !== undefined;
    const viewScope = ['tab', 'device'].includes(req.query.view_scope) ? req.query.view_scope : null;
    if (hasView && viewScope && req.user.impersonator) {
      return res.status(403).json({ success: false, code: 'view_ws_denied', message: 'view_ws_denied' });
    }
    const userData = await getUserWithBusiness(req.user.id, hasView ? { viewBusinessId: req.query.view_ws, viewScope } : {});
    if (!userData) {
      return errorResponse(res, 'User not found', 404);
    }
    if (userData.view_denied) {
      return res.status(403).json({ success: false, code: 'view_ws_denied', message: 'view_ws_denied' });
    }
    // platform(공지·약관 버전)은 getUserWithBusiness 가 이미 붙였다 — 단일 원천.
    successResponse(res, userData);
  } catch (error) {
    next(error);
  }
});

// ============================================
// POST /api/auth/switch-workspace { business_id }
// 사용자가 속한 워크스페이스 중 하나로 active 전환.
// 권한: 본인이 멤버 또는 클라이언트로 속한 워크스페이스만 가능.
// 응답: 갱신된 user 객체 (workspaces[] + 새 active 정보 포함)
// ============================================
// audit-exempt: 세션 범위(active_business_id) 전환 — 업무 데이터·권한 변경 아님
router.post('/switch-workspace', authenticateToken, async (req, res, next) => {
  try {
    const { business_id } = req.body || {};
    const targetId = Number(business_id);
    if (!targetId || Number.isNaN(targetId)) {
      return errorResponse(res, 'business_id is required', 400);
    }
    // ★ 2026-09-11 (워크스페이스 단일 정본 설계 C4) — 사칭 중에는 전환하지 않는다.
    //   전환은 **대상 사용자의** 정본(마지막에 고른 곳 — 새 기기의 첫 착지)을 바꾼다(Fable 설계 게이트 지적).
    if (req.user.impersonator) {
      return errorResponse(res, 'impersonation_cannot_switch_workspace', 403);
    }

    // ★ 삭제된 워크스페이스로는 전환할 수 없다 (Fable 치명-3).
    //   안 막으면 스위처를 우회한 직접 호출로 삭제본이 active 가 되어 로그인 후 계속 그리로 착지한다.
    // 권한 체크: 멤버(해제되지 않은) 또는 활성 클라이언트 — 브라우저 탭 고정(workspaceContext.adoptPinned)과 같은 술어 한 벌
    const entry = await require('../services/workspaceMembership').entryStatus(req.user.id, targetId);
    if (entry === 'not_found') {
      return errorResponse(res, 'Workspace not found', 404);
    }
    if (entry !== 'ok') {
      return errorResponse(res, 'You do not have access to this workspace', 403);
    }

    await User.update({ active_business_id: targetId }, { where: { id: req.user.id } });

    // ★ 2026-12-24 (D-기기별) — 다른 기기에 알리지 않는다. 정본은 «마지막에 고른 곳» 일 뿐이고, 기기마다 자기 값을 기억한다
    //   (docs/WORKSPACE_PER_DEVICE_DESIGN.md). 같은 브라우저의 다른 창은 화면의 BroadcastChannel·storage 로 따라온다.

    const userData = await getUserWithBusiness(req.user.id);
    successResponse(res, userData);
  } catch (error) {
    next(error);
  }
});

// ============================================
// POST /api/auth/forgot-password
// ============================================
// 이메일 받아서 reset_token 발급 + 메일. 보안: 이메일 존재 여부 누설 X (항상 200).
router.post('/forgot-password', async (req, res, next) => {
  try {
    const { email } = req.body || {};
    if (!email || typeof email !== 'string') return errorResponse(res, 'email_required', 400);
    const cleanEmail = email.trim().toLowerCase();
    const user = await User.findOne({ where: { email: cleanEmail } });
    // #259 — 게스트 그림자 계정은 비밀번호 재설정으로도 살아나면 안 된다.
    //   (응답은 아래 기존 분기가 "메일 보냈다" 로 통일해 계정 존재를 노출하지 않는다.)
    if (user && (user.is_ai || user.is_guest)) {
      return successResponse(res, null, 'If the email exists, a reset link has been sent');
    }
    // 이메일 존재 여부 누설 방지 — 무조건 200 + 동일 메시지
    if (user && user.status === 'active') {
      const crypto = require('crypto');
      const tokenRaw = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(tokenRaw).digest('hex');
      const expires = new Date(Date.now() + 60 * 60 * 1000); // 1시간
      await user.update({
        password_reset_token: tokenHash,
        password_reset_expires: expires,
      });
      const emailService = require('../services/emailService');
      emailService.sendPasswordResetEmail({
        to: user.email, name: user.name, resetToken: tokenRaw, ttlMinutes: 60, lang: user.language,
      }).catch(() => null);
      // 감사 — 있는 활성 계정일 때만 쓴다(없는 이메일은 행을 만들지 않는다 — 열거 흔적·무인증 INSERT 방지). 이메일·토큰은 싣지 않는다.
      require('../services/auditService').logAudit(req, { action: 'auth.password_reset_request', targetType: 'User', targetId: user.id, userId: user.id, businessId: null });
    }
    return successResponse(res, { sent: true }, '이메일을 발송했습니다. 받은편지함을 확인해주세요. (메일이 안 오면 입력한 이메일이 가입돼있지 않을 수 있습니다.)');
  } catch (err) { next(err); }
});

// ============================================
// POST /api/auth/reset-password
// ============================================
router.post('/reset-password', async (req, res, next) => {
  try {
    const { token, password } = req.body || {};
    if (!token || !password) return errorResponse(res, 'token_and_password_required', 400);
    if (String(password).length < 8) return errorResponse(res, 'password_too_short', 400);
    const crypto = require('crypto');
    const tokenHash = crypto.createHash('sha256').update(String(token)).digest('hex');
    const user = await User.findOne({
      where: {
        password_reset_token: tokenHash,
        password_reset_expires: { [require('sequelize').Op.gt]: new Date() },
      },
    });
    if (!user) return errorResponse(res, 'invalid_or_expired_token', 400);
    const password_hash = await bcrypt.hash(password, 12);
    await user.update({
      password_hash,
      password_reset_token: null,
      password_reset_expires: null,
    });
    // ★ 살아 있는 로그인을 전부 끊는다 — 비밀번호를 바꾸는 가장 흔한 이유가 «누가 내 계정을 쓰는 것 같다» 다.
    //   여태 새로 정해도 훔쳐 간 refresh 쿠키(웹 30일·앱 365일)는 그대로 살았다(2026-10-09 보안점검).
    //   grace·수령치유 두 경로 모두 «후속 row 가 살아 있을 것» 을 요구하므로 전부 revoke 하면 둘 다 닫힌다.
    //   ENUM 확장 없이 기존 값 'admin'(사람이 명시적으로 끊음)을 쓴다.
    await RefreshToken.update(
      { revoked_at: new Date(), revoked_reason: 'admin' },
      { where: { user_id: user.id, revoked_at: null } },
    );
    require('../services/socketRevoke').disconnectUser(req.app.get('io'), user.id);
    // 살아 있는 이메일 로그인 코드도 닫는다(docs/EMAIL_CODE_LOGIN_DESIGN.md · Fable FIX 5)
    await require('../services/loginCode').revokeForUser(user.id);
    // 아이폰 위젯 열쇠도 — 비밀번호를 바꾼 사람의 홈 화면 요약이 옛 열쇠로 계속 읽히지 않게(docs/IOS_WIDGET_DESIGN.md 필수 1)
    await require('../services/widgetTokens').revokeForUser(user.id, 'password_reset');
    // 감사 — 비밀번호 재설정은 계정 탈취의 마지막 단계와 모양이 같다. 누구 계정이 언제 어디서 바뀌었나(비밀번호·토큰은 싣지 않는다).
    require('../services/auditService').logAudit(req, { action: 'auth.password_reset', targetType: 'User', targetId: user.id, userId: user.id, businessId: null });
    return successResponse(res, { reset: true }, 'password_reset_success');
  } catch (err) { next(err); }
});

// ============================================
// POST /api/auth/verify-email-confirm
// ============================================
router.post('/verify-email-confirm', async (req, res, next) => {
  try {
    const { token } = req.body || {};
    if (!token) return errorResponse(res, 'token_required', 400);
    const crypto = require('crypto');
    const tokenHash = crypto.createHash('sha256').update(String(token)).digest('hex');
    const user = await User.findOne({
      where: {
        email_verify_token: tokenHash,
        email_verify_expires: { [require('sequelize').Op.gt]: new Date() },
      },
    });
    if (!user) return errorResponse(res, 'invalid_or_expired_token', 400);
    const wasVerified = !!user.email_verified_at;
    await user.update({
      email_verified_at: new Date(),
      email_verify_token: null,
      email_verify_expires: null,
    });
    if (!wasVerified) require('../services/auditService').logAudit(req, { action: 'user.email_verified', targetType: 'User', targetId: user.id, userId: user.id, businessId: null, newValue: { email: user.email, method: 'signup_link' } });
    return successResponse(res, { verified: true, email: user.email }, 'email_verified');
  } catch (err) { next(err); }
});

// ============================================
// POST /api/auth/resend-verify-email
// ============================================
// «시작하기»(/welcome) 배너가 버튼을 내놓으므로 사람당 3회/시간 (docs/SIGNUP_START_JOIN_DESIGN.md §6-5)
const resendVerifyLimit = require('../middleware/costGuard').perUserLimiter('resend-verify', {
  windowMs: 60 * 60 * 1000, max: 3, message: 'too_many_verify_emails',
});
// audit-exempt: 인증 메일 재발송 요청만 — 확정은 verify-email-confirm 이 남긴다
router.post('/resend-verify-email', authenticateToken, resendVerifyLimit, async (req, res, next) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) return errorResponse(res, 'user_not_found', 404);
    if (user.email_verified_at) return successResponse(res, { already_verified: true });
    const crypto = require('crypto');
    const tokenRaw = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(tokenRaw).digest('hex');
    const expires = new Date(Date.now() + 72 * 60 * 60 * 1000);
    await user.update({ email_verify_token: tokenHash, email_verify_expires: expires });
    const emailService = require('../services/emailService');
    emailService.sendSignupVerifyEmail({
      to: user.email, name: user.name, verifyToken: tokenRaw, ttlHours: 72, lang: user.language,
    }).catch(() => null);
    return successResponse(res, { sent: true });
  } catch (err) { next(err); }
});

// 계정 탈퇴 유예 중 복구 — 공개 라우트 (deleted 는 토큰을 못 얻으므로 인증 불가, Fable 🔴2).
//   이메일+비밀번호 재인증 → status='active' + membership/워크스페이스 원복. login 과 동일 rate-limit(security.js).
router.post('/deletion-recover', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return errorResponse(res, 'email_password_required', 400);
    const user = await User.findOne({ where: { email: String(email).toLowerCase().trim() } });
    // 존재/상태 노출 최소화 — 일관된 실패 메시지
    const fail = () => errorResponse(res, 'Cannot recover this account', 403, 'recover_failed');
    if (!user || user.is_ai || user.status !== 'deleted') return fail();
    const pending = user.deletion_scheduled_at && new Date(user.deletion_scheduled_at) > new Date();
    if (!pending) return fail(); // 유예 만료(익명화됨) → 복구 불가
    const isOauthOnly = user.password_hash && user.password_hash.startsWith('$2a$12$oauth_no_password_set');
    if (isOauthOnly) return errorResponse(res, 'oauth_otp_required', 400, 'oauth_otp_required');
    const ok = await bcrypt.compare(String(password), user.password_hash);
    if (!ok) return fail();

    const { sequelize } = require('../config/database');
    const { BusinessMember, Business } = require('../models');
    const requestedAt = user.deletion_requested_at;
    const t = await sequelize.transaction();
    try {
      await user.update({ status: 'active', deletion_requested_at: null, deletion_scheduled_at: null }, { transaction: t });
      // 이 탈퇴로 removed 된 membership 만 원복 (🔴B — removed_reason 마커로 구분)
      await BusinessMember.update(
        { removed_at: null, removed_by: null, removed_reason: null },
        { where: { user_id: user.id, removed_reason: 'account_deletion', removed_at: requestedAt ? { [require('sequelize').Op.gte]: requestedAt } : { [require('sequelize').Op.ne]: null } }, transaction: t });
      // 동반 삭제됐던 솔로 워크스페이스 복원 (내가 owner + deleted_at >= 요청시각)
      //   + 그 워크스페이스의 Cue 계정도 active 복원 (request 가 deleted 마크했으므로 — 🟠1).
      if (requestedAt) {
        const restoredWs = await Business.findAll({
          // ★ 사유 'account_deletion' 만 — 대표가 따로 지운 워크스페이스(owner_request)는 계정 복구가 되살리지 않는다(WORKSPACE_DELETION ⑥)
          where: { owner_id: user.id, deletion_reason: 'account_deletion', deleted_at: { [require('sequelize').Op.gte]: requestedAt } },
          attributes: ['cue_user_id'], transaction: t,
        });
        await Business.update({ deleted_at: null, deletion_reason: null, deleted_by: null },
          { where: { owner_id: user.id, deletion_reason: 'account_deletion', deleted_at: { [require('sequelize').Op.gte]: requestedAt } }, transaction: t });
        const cueIds = restoredWs.map((b) => b.cue_user_id).filter(Boolean);
        if (cueIds.length) {
          const { User: UserModel } = require('../models');
          await UserModel.update({ status: 'active' },
            { where: { id: { [require('sequelize').Op.in]: cueIds }, is_ai: true }, transaction: t });
        }
      }
      await t.commit();
    } catch (e) { await t.rollback().catch(() => {}); throw e; }
    require('../middleware/workspaceAlive').invalidate();   // 되살린 워크스페이스를 30초 캐시가 막지 않게

    require('../services/auditService').logAudit(req, {
      action: 'user.deletion_recover', targetType: 'user', targetId: user.id, newValue: { recovered: true },
    });
    return successResponse(res, { recovered: true });
  } catch (err) { next(err); }
});

module.exports = router;
// N+70 — auth_oauth.js 에서 재사용 (OAuth callback 도 같은 refresh_token cookie 패턴)
module.exports.helpers = {
  // dev-login(routes/auth_dev_login.js) — 로그인 응답의 user 를 같은 함수로 만든다.
  getUserWithBusiness,
  issueLoginSession,
  createRefreshTokenRow,
  generateAccessToken,
  generateRefreshToken,
  resolveClientKind,
  TTL_MS_BY_KIND,
  // #244 — 동반 세션 힌트 쿠키. OAuth 로그인도 같은 한 벌을 내려야
  //   "세션이 있어야 정상인데 refresh_token 만 사라졌다"는 판정이 성립한다.
  setSessionHint,
  SESSION_HINT,
  // 보안 Stage 1 — OAuth 콜백도 이미지 쿠키를 같이 내려야 한다.
  //   여기 빠뜨리면 `helpers.setImageCookie is not a function` 으로 **구글 로그인 자체가 깨진다.**
  setImageCookie,
  clearImageCookie,
};
