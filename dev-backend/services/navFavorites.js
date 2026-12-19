// 사이드바 «빠른 이동» 즐겨찾기 — 검증·정규화 한 곳 (2026-12-19, Irene «권고대로» · Fable 설계 판정).
// 설계: docs/SIDEBAR_QUICKNAV_DESIGN.md §3·§4.
//
// 저장: business_members.nav_favorites (사람 × 워크스페이스). 메뉴 편집(nav_prefs)과 **칸을 가른다** —
//   nav_prefs PUT 은 값을 통째로 덮고 sections 가 비면 null 이 되므로, 한 JSON 에 넣으면 «기본으로» 가 즐겨찾기를 지운다(Fable).
// 즐겨찾기는 권한이 아니다 — 여는 순간 그 화면이 평소처럼 권한을 본다. 이 값으로 아무것도 열어 주지 않는다.
//
// ★ 주소(path) 는 금지 목록이 아니라 **허용 목록**으로 거른다 — 워크스페이스 안 화면의 첫 마디만 받는다.
//   같은 출처로 해석해 «경로+쿼리» 만 남기고(호스트·해시 버림), 디코드 뒤 `//`·`\`·제어문자를 다시 본다.
//   토큰류 쿼리(token·code·state·key·sig…)는 지운다 — 즐겨찾기 주소가 비밀값을 들고 다니지 않게.

const MAX_ITEMS = 12;
const ID_RE = /^f_[a-z0-9]{2,16}$/;
const KEY_RE = /^[a-z0-9-]{1,40}$/;
const KIND_RE = /^[a-zA-Z]{1,20}$/;
const COLORS = ['white', 'mint', 'yellow', 'pink', 'blue', 'purple'];
const LABEL_MAX = 60;
const PATH_MAX = 300;

// 워크스페이스 앱 화면의 첫 마디(App.tsx 경로). 공개·게스트·팝아웃·관리자·로그인 계열은 없다.
const ALLOWED_FIRST = new Set([
  'dashboard', 'inbox', 'talk', 'mail', 'sale', 'tasks', 'projects', 'calendar', 'notes', 'docs', 'info',
  'files', 'bills', 'knowledge', 'records', 'memo', 'personal-vault', 'signatures', 'me', 'attendance',
  'payroll', 'stats', 'business', 'profile', 'settings', 'notifications', 'whats-new', 'wiki', 'access-requests',
]);
const SECRET_QUERY_RE = /^(token|code|state|key|sig|signature|secret|password|otp|auth|session|sessionid|sid|apikey|api_key|access_key)$|token|secret|jwt/i;
// eslint-disable-next-line no-control-regex
const CTRL_RE = /[\u0000-\u001f\u007f]/;
// 폭 0·방향 전환 문자 — 이름·이모지 둘 다 거절(보이는 것과 다른 글자가 숨는다)
const INVISIBLE_RE = /[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/;

/** 저장 가능한 워크스페이스 안 주소로 정리한다. 받을 수 없으면 null. */
function cleanPath(input) {
  if (typeof input !== 'string') return null;
  const raw = input.trim();
  if (!raw || raw.length > PATH_MAX * 2) return null;
  if (raw[0] !== '/' || raw.startsWith('//') || raw.includes('\\') || CTRL_RE.test(raw)) return null;
  let u;
  try { u = new URL(raw, 'https://planq.invalid'); } catch { return null; }
  if (u.origin !== 'https://planq.invalid') return null;
  let decoded;
  try { decoded = decodeURIComponent(u.pathname); } catch { return null; }
  if (decoded.startsWith('//') || decoded.includes('\\') || CTRL_RE.test(decoded) || decoded.includes('/../') || decoded.endsWith('/..')) return null;
  const first = u.pathname.split('/')[1] || '';
  if (!ALLOWED_FIRST.has(first)) return null;
  for (const k of [...u.searchParams.keys()]) {
    if (SECRET_QUERY_RE.test(k)) u.searchParams.delete(k);
  }
  const qs = u.searchParams.toString();
  const out = u.pathname + (qs ? `?${qs}` : '');
  return out.length <= PATH_MAX ? out : null;
}

/** 그림 문자 한 개(그래핌 1개)인가 — 글자·숫자·방향 전환·폭 0 문자는 아니다. */
function isSingleEmoji(s) {
  if (typeof s !== 'string' || !s || s.length > 16 || INVISIBLE_RE.test(s.replace(/\u200d/g, ''))) return false;
  const seg = new Intl.Segmenter('en', { granularity: 'grapheme' });
  const parts = [...seg.segment(s)];
  if (parts.length !== 1) return false;
  return /\p{Extended_Pictographic}/u.test(s) || /^\p{Regional_Indicator}{2}$/u.test(s);
}

function cleanLabel(v) {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string') return null;
  const s = v.replace(/\s+/g, ' ').trim();
  if (!s || CTRL_RE.test(s) || INVISIBLE_RE.test(s)) return null;
  return [...s].slice(0, LABEL_MAX).join('');
}

function cleanIcon(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  if (typeof v.emoji === 'string') return isSingleEmoji(v.emoji) ? { emoji: v.emoji } : undefined;
  if (typeof v.menu === 'string') return KEY_RE.test(v.menu) ? { menu: v.menu } : undefined;
  return null;
}

/** null/빈 값 → null. 모양이 틀리면 throw('invalid_nav_favorites'). 항목 하나가 틀리면 전체를 거절한다(조용히 빠지면 «저장됐는데 없다»). */
function normalizeNavFavorites(input) {
  if (input === null || input === undefined) return null;
  if (typeof input !== 'object' || Array.isArray(input) || !Array.isArray(input.items)) throw new Error('invalid_nav_favorites');
  if (input.items.length > MAX_ITEMS) throw new Error('too_many');
  const items = [];
  const ids = new Set();
  const seen = new Set();
  for (const it of input.items) {
    if (!it || typeof it !== 'object') throw new Error('invalid_nav_favorites');
    if (typeof it.id !== 'string' || !ID_RE.test(it.id) || ids.has(it.id)) throw new Error('invalid_nav_favorites');
    const icon = cleanIcon(it.icon);
    if (icon === undefined) throw new Error('invalid_icon');
    const color = it.color == null ? null : (COLORS.includes(it.color) ? it.color : undefined);
    if (color === undefined) throw new Error('invalid_nav_favorites');
    if (it.label != null && cleanLabel(it.label) === null) throw new Error('invalid_label');
    const label = cleanLabel(it.label);
    let row;
    if (it.type === 'menu') {
      if (typeof it.key !== 'string' || !KEY_RE.test(it.key)) throw new Error('invalid_nav_favorites');
      const dedupe = `m:${it.key}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      row = { id: it.id, type: 'menu', key: it.key, label, icon, color };
    } else if (it.type === 'path') {
      const path = cleanPath(it.path);
      if (!path) throw new Error('invalid_path');
      const dedupe = `p:${path}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      const kind = typeof it.kind === 'string' && KIND_RE.test(it.kind) ? it.kind : null;
      row = { id: it.id, type: 'path', path, kind, label, icon, color };
    } else {
      throw new Error('invalid_nav_favorites');
    }
    ids.add(it.id);
    items.push(row);
  }
  return items.length ? { v: 1, items } : null;
}

module.exports = { normalizeNavFavorites, cleanPath, isSingleEmoji, NAV_FAV_MAX: MAX_ITEMS, NAV_FAV_COLORS: COLORS, NAV_FAV_ALLOWED_FIRST: ALLOWED_FIRST };
