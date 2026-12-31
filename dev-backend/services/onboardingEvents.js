// 첫날 기록을 쓰는 한 곳 (docs/FIRST_DAY_DESIGN.md §8) — «멈춘 곳» 을 셀 때 모름을 없애려고 남긴다.
//   ★ 사전에 있는 kind 와 meta 값만 받는다. 자유 글·IP·기기 문자열은 받지 않는다.
//   보관 1년(usageAnalytics/retention.pruneUsage) · 계정·워크스페이스를 지우면 같이 지운다.
const SURFACES = ['web', 'ios', 'android'];
const oneOf = (list) => (v) => (list.includes(v) ? v : undefined);
const intIn = (min, max) => (v) => (Number.isInteger(v) && v >= min && v <= max ? v : undefined);
const bool = (v) => (typeof v === 'boolean' ? v : undefined);
const SCREENS = ['welcome', 'setup', 'menus', 'first', 'dashboard', 'tasks', 'invited'];

const KINDS = {
  welcome_view: { invites: intIn(0, 99), verified: bool },
  welcome_choice: { choice: oneOf(['create', 'invite', 'join']), step: oneOf(['start', 'submit']) },
  // 쓸 기능 고르기(/first/menus) — a 고객 일 · b 팀 프로젝트 · c 견적·계약·청구
  pick_view: { n: intIn(1, 2) },
  pick_done: { choice: oneOf(['start', 'all', 'skip']), a: bool, b: bool, c: bool, hidden: intIn(0, 20) },
  first_view: { n: intIn(1, 4) },
  first_skip: { n: intIn(1, 4) },
  first_done: {},
  paste_open: {},
  paste_done: { count: intIn(0, 99), ms: intIn(0, 3600000) },
  delegate_sent: {},
  plan_view: {},
  stuck_sent: { screen: oneOf(SCREENS) },
  // 이사 도우미(docs/NOTION_IMPORT_DESIGN.md §10) — 로그인 전 누름은 user_id 가 없어 하루짜리 방문 표식(v)으로 사람을 센다
  import_click: { place: oneOf(['home', 'pricing', 'compare', 'welcome', 'first']), v: (x) => (/^[0-9a-f]{32}$/.test(x) ? x : undefined) },
  import_view: {},
  import_connected: {},
  import_estimate_view: {},
  import_move: {},
  import_done: {},
};
const KEEP_DAYS = 365;

/** 아는 kind 면 { kind, surface, meta }, 아니면 null. 모르는 meta 칸은 버린다. */
function normalizeEvent({ kind, surface, meta }) {
  const spec = Object.prototype.hasOwnProperty.call(KINDS, kind) ? KINDS[kind] : null;
  if (!spec) return null;
  const out = {};
  for (const [k, pick] of Object.entries(spec)) {
    const v = pick((meta || {})[k]);
    if (v !== undefined) out[k] = v;
  }
  return { kind, surface: SURFACES.includes(surface) ? surface : 'web', meta: Object.keys(out).length ? out : null };
}

async function recordOnboardingEvent({ userId = null, businessId = null, kind, surface, meta }) {
  const e = normalizeEvent({ kind, surface, meta });
  if (!e) return null;
  const { OnboardingEvent } = require('../models');
  return OnboardingEvent.create({ user_id: userId, business_id: businessId, ...e, created_at: new Date() });
}

module.exports = { recordOnboardingEvent, normalizeEvent, KINDS, SCREENS, KEEP_DAYS };
