// 사이드바 «메뉴 편집» 값 — 검증·정규화 한 곳(2026-10-16, Irene «권고대로»).
//
// 메뉴 키 목록은 화면 표(config/navMenus.ts)에 있다. 서버는 키 **모양**만 본다 —
// 모르는 키(앞으로 생기거나 사라진 메뉴)는 화면이 무시하고, 새 메뉴는 화면이 «보이는 끝» 에 붙인다.
// 숨김은 권한이 아니다(보기 편의) — 이 값으로 아무것도 막지 않는다.

const SECTIONS = ['features', 'personal'];
const KEY_RE = /^[a-z0-9-]{1,40}$/;
const MAX_KEYS = 40;

function cleanKeys(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const k of arr) {
    if (typeof k !== 'string' || !KEY_RE.test(k) || out.includes(k)) continue;
    out.push(k);
    if (out.length >= MAX_KEYS) break;
  }
  return out;
}

/** null/빈 값 → null(기본 그대로). 모양이 틀리면 throw('invalid_nav_prefs'). */
function normalizeNavPrefs(input) {
  if (input === null || input === undefined) return null;
  if (typeof input !== 'object' || Array.isArray(input)) throw new Error('invalid_nav_prefs');
  const src = input.sections;
  if (!src || typeof src !== 'object' || Array.isArray(src)) throw new Error('invalid_nav_prefs');
  const sections = {};
  for (const name of SECTIONS) {
    const sec = src[name];
    if (!sec || typeof sec !== 'object') continue;
    const order = cleanKeys(sec.order);
    const hidden = cleanKeys(sec.hidden);
    if (order.length || hidden.length) sections[name] = { order, hidden };
  }
  if (!Object.keys(sections).length) return null;
  // starter — 처음이라 줄여 둔 값. 메뉴 편집을 저장하면 화면(withSection)이 이 표시 없이 보내 저절로 빠진다.
  // tip — «가린 메뉴는 여기서» 말풍선을 아직 안 봤다(대표가 고르기를 끝낼 때 화면이 싣고, 뜬 순간 뺀다).
  // pick 은 여기서 통과시키지 않는다 — «아직 안 골랐다» 는 서버가 워크스페이스를 만들 때만 심는다(ownerNavPrefs).
  return { v: 1, ...(input.starter === true ? { starter: true } : {}), ...(input.tip === true ? { tip: true } : {}), sections };
}

// 새 가입자의 줄인 메뉴 (docs/FIRST_DAY_DESIGN.md §6 · D147) — 남기는 것: 업무·대화·상담·파일 · 내 문의·근태.
const STARTER_HIDDEN = {
  features: ['mail', 'project', 'calendar', 'note', 'docs', 'info', 'bill'],
  personal: ['personal-vault', 'received-signatures', 'payroll'],
};
function starterNavPrefs() {
  return { v: 1, starter: true, sections: { features: { order: [], hidden: [...STARTER_HIDDEN.features] }, personal: { order: [], hidden: [...STARTER_HIDDEN.personal] } } };
}

/** 새 워크스페이스의 대표 — 줄인 메뉴 + «쓸 기능 고르기»(/first/menus) 를 아직 안 함. 어떤 저장이든 pick 을 지운다. */
function ownerNavPrefs() {
  return { ...starterNavPrefs(), pick: 'pending' };
}

/** 새로 합류한 멤버 행에 줄인 메뉴를 심는다 — 첫날 흐름이 있는 워크스페이스(first_request NOT NULL)만, 이미 고른 메뉴는 덮지 않는다. */
async function seedStarterNav(memberRow, { transaction } = {}) {
  if (!memberRow || memberRow.nav_prefs) return false;
  const { Business } = require('../models');
  const biz = await Business.findByPk(memberRow.business_id, { attributes: ['id', 'first_request'], transaction });
  if (!biz || !biz.first_request) return false;
  await memberRow.update({ nav_prefs: starterNavPrefs() }, { transaction });
  return true;
}

module.exports = { normalizeNavPrefs, starterNavPrefs, ownerNavPrefs, seedStarterNav, NAV_PREF_SECTIONS: SECTIONS };
