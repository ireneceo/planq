// services/workspacePage.js — 워크스페이스 **공개 페이지(고객 창구 «안내»)** 의 데이터 한 벌
//
//   설계: docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §3·§4 (2026-11-20 Irene «권고대로»)
//
// ★ 저장 모양(normalizeEntry)과 밖으로 내보내는 모양(publicView)을 **이 파일 한 곳**이 정한다.
//   - 설정 화면 읽기·쓰기(routes/customer_entry.js) · 창구 «안내» 탭(routes/guest.js) ·
//     로그인 고객 홈(routes/client_home.js) · (P3) 공개 주소·미리 만든 HTML·디렉터리 카드가 전부 이것을 지난다.
//   - 라우트마다 손으로 모양을 쓰면 갈라진다 — 09-25 에 guest.js entryOf 와 customer_entry.js normalizeIntro 가
//     같은 일을 두 벌로 하고 있었다(서비스 120자·6개를 두 곳에 따로 적었다).
// ★ publicView 는 **화이트리스트**다 — 남길 것만 남긴다. 가린 항목은 응답에 **실리지 않는다**
//   (화면에서만 숨기면 API·HTML·JSON-LD 로 샌다). id·owner·plan·permissions 원문은 절대 나가지 않는다.
// ★ 저장 자리는 `businesses.permissions.customer_entry` JSON(새 컬럼·새 표 없음 — 설계 §4).
const crypto = require('crypto');
const { normalizeBooking, bookingOf, normalizeWorkHours, serializeWorkHours } = require('./booking');

const INTRO_MAX = 2000;
const SERVICE_MAX = 12;
const EXTRA_MAX = 8;
const TAG_MAX = 5;

/** 가릴 수 있는 자동 항목 키 — 화면의 «자동으로 들어간 정보» 줄과 같은 목록이다(이 순서로 그린다). */
const AUTO_KEYS = ['tagline', 'industry', 'website', 'phone', 'email', 'address', 'work_hours', 'representative', 'biz_type'];
/** 처음 저장하는 워크스페이스의 기본 가림 — 이메일(주소 수집 대상·문의 폼이 대신한다)·대표자·업태. */
const DEFAULT_HIDDEN_NEW = ['email', 'representative', 'biz_type'];
/** 이미 창구 설정이 있던 워크스페이스 — 지금 보이던 이메일이 조용히 사라지지 않게(설계 §4). 대표자·업태는 원래 안 나갔다. */
const DEFAULT_HIDDEN_EXISTING = ['representative', 'biz_type'];

/** 공개 화면이 읽는 `businesses` 칸 — 화이트리스트가 막지만 **애초에 이것만 읽는다**(guest_link.js·client_home.js 가 같이 쓴다). */
const PROFILE_ATTRS = [
  'id', 'name', 'brand_name', 'brand_name_en', 'brand_logo_url', 'brand_tagline', 'brand_tagline_en',
  'phone', 'email', 'website', 'address', 'address_en', 'representative', 'representative_en',
  'biz_type', 'biz_item', 'work_hours', 'timezone', 'permissions',
  'brand_color', 'industry', 'public_category', 'public_region',
];

/** 서비스 사진·로고 — 우리 심볼 서빙 길만(공개 무인증 · UUID 파일명). 그 밖의 주소는 그리지 않는다. */
const SYMBOL_PATH = /^\/api\/businesses\/symbol\/[0-9a-f-]+\.(png|jpe?g|gif|webp|svg)$/i;

const str = (v, max) => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s ? s.slice(0, max) : '';
};
const orNull = (s) => (s ? s : null);
/** 바깥 주소 — http(s) 만. 임의 스킴(`javascript:`·`data:`)을 공개 화면에 그리지 않는다. */
function webUrl(v) {
  const s = String(v || '').trim().slice(0, 500);
  if (!s) return null;
  try {
    const u = new URL(s);
    return (u.protocol === 'https:' || u.protocol === 'http:') ? u.toString() : null;
  } catch { return null; }
}
/** 예전 창구가 쓰던 규칙 — 홈페이지는 https 만(옛 entryOf 그대로). */
function httpsUrl(v) {
  const u = webUrl(v);
  return u && u.startsWith('https:') ? u : null;
}
/** 브랜드색 — `#rrggbb` 로 맞춘다(3자리는 펼치고 8자리는 투명도를 버린다). 그 밖은 null(화면이 기본색). */
function brandColorOf(biz) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(String((biz && biz.brand_color) || '').trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1].slice(0, 6);
  return `#${h.toLowerCase()}`;
}
/** 업종 — «회사 찾기» 업종이 있으면 그것, 없으면 가입 때 고른 업종. 코드만 준다(이름은 화면 번역). «기타» 는 말해 주는 것이 없어 뺀다. */
function sectorOf(biz) {
  const { isIndustryCode } = require('../config/industries');
  if (biz.public_category !== 'other' && CATEGORIES.includes(biz.public_category)) return { source: 'category', code: biz.public_category };
  if (biz.industry !== 'other' && isIndustryCode(biz.industry)) return { source: 'industry', code: biz.industry };
  return null;
}
const newId = () => crypto.randomBytes(6).toString('hex');

/**
 * 저장값 → 정본 모양. 읽기·쓰기 모두 이 함수를 지난다. 모르는 키는 버린다.
 * `hadSaved` = 이 워크스페이스에 창구 설정이 이미 있었나 — `hidden` 기본값을 가른다.
 */
function normalizeEntry(raw, { hadSaved = true } = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const hidden = Array.isArray(src.hidden)
    ? [...new Set(src.hidden.filter((k) => AUTO_KEYS.includes(k)))]
    : (hadSaved ? DEFAULT_HIDDEN_EXISTING : DEFAULT_HIDDEN_NEW).slice();

  // 서비스 — 옛 모양(문자열 배열)은 `{ name }` 으로 올린다(마이그레이션 없음, 저장 때 새 모양).
  const seen = new Set();
  const services = (Array.isArray(src.services) ? src.services : [])
    .map((s) => (typeof s === 'string' ? { name: s } : s))
    .filter((s) => s && typeof s === 'object')
    .map((s) => {
      let id = typeof s.id === 'string' && /^[0-9a-f]{6,24}$/.test(s.id) ? s.id : newId();
      if (seen.has(id)) id = newId();
      seen.add(id);
      return {
        id,
        name: str(s.name, 40),
        name_en: str(s.name_en, 40),
        summary: str(s.summary, 200),
        summary_en: str(s.summary_en, 200),
        price_text: str(s.price_text, 40),
        price_text_en: str(s.price_text_en, 40),
        image_url: typeof s.image_url === 'string' && SYMBOL_PATH.test(s.image_url) ? s.image_url : '',
      };
    })
    // 이름이 비면 버린다 — 빈 카드가 목록에 남으면 고장으로 보인다. 단 편집 중 «새 카드» 는 화면이 들고 있다.
    .filter((s) => s.name)
    .slice(0, SERVICE_MAX);

  const extras = (Array.isArray(src.extras) ? src.extras : [])
    .filter((x) => x && typeof x === 'object')
    .map((x) => ({
      label: str(x.label, 30), label_en: str(x.label_en, 30),
      value: str(x.value, 200), value_en: str(x.value_en, 200),
    }))
    .filter((x) => x.label && x.value)
    .slice(0, EXTRA_MAX);

  const tags = [...new Set((Array.isArray(src.tags) ? src.tags : [])
    .map((t) => str(t, 20)).filter(Boolean))].slice(0, TAG_MAX);

  const f = src.form && typeof src.form === 'object' ? src.form : {};
  return {
    intro: str(src.intro, INTRO_MAX),
    intro_en: str(src.intro_en, INTRO_MAX),
    hidden,
    services,
    extras,
    tags,
    // 문의 폼(P2) — 기본 켜짐. 전화·회사명은 워크스페이스가 켰을 때만 묻는다.
    form: { enabled: f.enabled !== false, ask_phone: f.ask_phone === true, ask_company: f.ask_company === true },
    // 상담 예약 — 모양은 services/booking.js normalizeBooking 한 곳.
    booking: normalizeBooking(src.booking),
    // 멤버 소개 — 기본 꺼짐. 켜도 본인이 명함을 올린 멤버만 보인다(services/workspaceMembersPublic). publicView 에는 싣지 않는다.
    show_members: src.show_members === true,
  };
}

/** 저장된 창구 설정(없으면 null). */
function savedEntryOf(biz) {
  const p = biz && biz.permissions && typeof biz.permissions === 'object' ? biz.permissions : {};
  return p.customer_entry && typeof p.customer_entry === 'object' ? p.customer_entry : null;
}

/**
 * 이 워크스페이스의 창구 설정 — 저장된 값 + 기본값.
 * ★ 읽을 때 저장값이 없으면 **지금까지의 표시**(이메일 보임)로 읽는다 — 창구 링크만 있고 설정을 저장한 적 없는
 *   워크스페이스(dev ws6 실측)의 이메일이 배포 순간 조용히 사라지지 않게(설계 §4).
 *   새 기본값(이메일 가림)은 «처음 꾸미는» 순간에 저장으로 박는다 — 창구 링크를 처음 만들 때·링크 없이 처음 저장할 때
 *   (routes/customer_entry.js 가 `newDefaults` 로 부른다).
 */
function entryOf(biz) {
  return normalizeEntry(savedEntryOf(biz), { hadSaved: true });
}
/** 처음 꾸미는 워크스페이스의 저장값 — 새 기본 가림(이메일·대표자·업태). */
function newDefaults() {
  return normalizeEntry(null, { hadSaved: false });
}

/**
 * 밖으로 내보내는 모양 — **화이트리스트.** 가린 항목·빈 값은 키 자체가 null 이다.
 * lang = 'en' 이면 `_en` 칸을 쓰고, 비어 있으면 한국어 값으로 떨어진다.
 *
 * 돌려주는 키는 기존 창구 응답(`tagline·intro·services·contact·booking`)을 **넓힌 것**이다 —
 * 옛 화면 번들이 같은 키를 읽어도 깨지지 않게 `contact` 모양을 유지한다.
 */
function publicView(biz, { lang = 'ko' } = {}) {
  if (!biz) return null;
  const e = entryOf(biz);
  const en = lang === 'en';
  const pick = (ko, enV) => (en && enV ? enV : ko);
  const shown = (k) => !e.hidden.includes(k);

  const wh = shown('work_hours') ? serializeWorkHours(biz.work_hours) : null;
  const bizType = shown('biz_type') ? [str(biz.biz_type, 100), str(biz.biz_item, 100)].filter(Boolean).join(' · ') : '';
  const bk = bookingOf(biz);

  return {
    tagline: shown('tagline') ? orNull(str(pick(biz.brand_tagline, biz.brand_tagline_en), 200)) : null,
    // 회사가 고른 사실 두 가지 — 소개글이 비었을 때 화면이 문장을 짓는 재료(문장은 서버가 만들지 않는다 · CLIENT_COMPANY_PAGE_DESIGN §3)
    sector: shown('industry') ? sectorOf(biz) : null,
    region: REGIONS.includes(biz.public_region) ? biz.public_region : null,
    intro: orNull(pick(e.intro, e.intro_en)),
    services: e.services.map((s) => ({
      id: s.id,
      name: pick(s.name, s.name_en),
      summary: orNull(pick(s.summary, s.summary_en)),
      price_text: orNull(pick(s.price_text, s.price_text_en)),
      image_url: orNull(s.image_url),
    })),
    contact: {
      phone: shown('phone') ? orNull(str(biz.phone, 50)) : null,
      email: shown('email') ? orNull(str(biz.email, 200)) : null,
      website: shown('website') ? httpsUrl(biz.website) : null,
      address: shown('address') ? orNull(str(pick(biz.address, biz.address_en), 500)) : null,
    },
    // 근무시간 — booking.js 가 정한 모양({mon:[9,18],…})이 **저장된 경우에만**. 모양 없는 원문·기본값은 싣지 않는다.
    work_hours: wh,
    timezone: wh ? (str(biz.timezone, 50) || 'Asia/Seoul') : null,
    representative: shown('representative') ? orNull(str(pick(biz.representative, biz.representative_en), 100)) : null,
    biz_type: orNull(bizType),
    extras: e.extras.map((x) => {
      const value = pick(x.value, x.value_en);
      return { label: pick(x.label, x.label_en), value, href: webUrl(value) };
    }),
    // 상담 예약 탭을 보일지·한 번 길이 — 두 값만(담당 멤버·상한·리드타임은 싣지 않는다).
    booking: { enabled: bk.enabled, duration_minutes: bk.duration },
    // 문의 폼(P2) — 켜짐 여부와 묻는 칸만.
    form: { ...e.form },
  };
}

/** 설정 화면의 «자동으로 들어간 정보» — 원천 값(가림 여부와 무관하게, 멤버 이상 인증 응답에서만 쓴다). */
function autoValuesOf(biz) {
  const hoursSet = !!normalizeWorkHours(biz.work_hours);
  return {
    name: biz.brand_name || biz.name || '',
    logo_url: biz.brand_logo_url && SYMBOL_PATH.test(biz.brand_logo_url) ? biz.brand_logo_url : null,
    color: brandColorOf(biz),
    tagline: biz.brand_tagline || '',
    industry: sectorOf(biz),
    website: biz.website || '',
    phone: biz.phone || '',
    email: biz.email || '',
    address: biz.address || '',
    work_hours: hoursSet ? serializeWorkHours(biz.work_hours) : null,
    representative: biz.representative || '',
    biz_type: [biz.biz_type, biz.biz_item].filter(Boolean).join(' · '),
  };
}

// ══════════════════════════════════════════════════════════════════════════
// P3 — 공개 주소(/w/<주소>) · PlanQ 회사 찾기(/directory) (설계 §3·§6 · Irene 결정 ④ 첫 공개 승인 · ⑤ 유료+체험)
// ══════════════════════════════════════════════════════════════════════════

/** 업종 16개 — 고정 목록(키는 영문). 라벨은 i18n wspage.category.<key>. 워크스페이스가 새 업종을 만들지 못한다(§6.2). */
const CATEGORIES = ['design', 'marketing', 'development', 'media', 'consulting', 'accounting', 'legal', 'translation',
  'education', 'interior', 'manufacturing', 'events', 'realestate', 'healthcare', 'lifestyle', 'other'];
/** 지역 — 시·도 17 + 전국/온라인. 라벨은 i18n wspage.region.<key>. */
const REGIONS = ['seoul', 'busan', 'daegu', 'incheon', 'gwangju', 'daejeon', 'ulsan', 'sejong', 'gyeonggi', 'gangwon',
  'chungbuk', 'chungnam', 'jeonbuk', 'jeonnam', 'gyeongbuk', 'gyeongnam', 'jeju', 'nationwide'];
const PUBLIC_STATUSES = ['off', 'pending', 'public', 'blocked'];

/** 회사 주소(slug) 규칙 — 영문 소문자·숫자·`-` 3~40자 · 예약어 금지(§3). */
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/;
const RESERVED_SLUGS = new Set(['admin', 'api', 'planq', 'www', 'directory', 'login', 'register', 'w', 'g', 'c', 'public',
  'app', 'en', 'help', 'guide', 'support', 'mail', 'static', 'assets', 'about', 'pricing', 'features', 'insights', 'blog',
  'contact', 'security', 'terms', 'privacy', 'start', 'service', 'sign', 'invite', 'dashboard', 'settings']);
function slugProblem(slug) {
  const v = String(slug || '');
  if (!SLUG_RE.test(v) || v.includes('--')) return 'invalid_slug';
  if (RESERVED_SLUGS.has(v)) return 'reserved_slug';
  return null;
}

/** 전체 끄기 스위치 — 30초 캐시(사고 때 끄면 30초 안에 모든 공개 표면이 닫힌다). */
let _switch = { at: 0, on: true };
async function publicPagesOn() {
  if (Date.now() - _switch.at < 30000) return _switch.on;
  try {
    const { PlatformSetting } = require('../models');
    const row = await PlatformSetting.findOne({ attributes: ['public_pages_enabled'] });
    _switch = { at: Date.now(), on: !row || row.public_pages_enabled !== false };
  } catch { _switch = { at: Date.now(), on: false }; }   // 못 읽으면 닫는다(fail-closed)
  return _switch.on;
}
function invalidatePublicSwitch() { _switch.at = 0; }

/** 노출 자격 — 판정은 services/plan.can('public_listing') 한 곳(유료 + 체험 중). */
async function listingEligible(businessId) {
  try {
    const r = await require('./plan').can(businessId, 'public_listing');
    return !!(r && r.ok);
  } catch { return false; }
}

/**
 * «공개인가» — **한 술어**(§10 하지 말 것). API·미리 만든 HTML·디렉터리·공개 문의가 같이 부른다.
 * 공개 상태 + 삭제 안 됨 + 전체 스위치 + 노출 자격. 아니면 «없는 주소» 와 같은 404 다(구별 불가).
 */
async function isPubliclyListed(biz) {
  if (!biz || biz.deleted_at || biz.public_page_status !== 'public') return false;
  if (!(await publicPagesOn())) return false;
  return listingEligible(biz.id);
}

/** 공개 최소 기준(§6.3) — 못 채우면 공개 신청 스위치가 비활성 + 이유. */
function criteriaOf(biz, { ownerEmailVerified = false } = {}) {
  const e = entryOf(biz);
  const list = [
    ['name', !!(biz.brand_name || biz.name)],
    ['tagline', !!(biz.brand_tagline && String(biz.brand_tagline).trim())],
    ['intro', (e.intro || '').length >= 100],
    ['services', e.services.length >= 1],
    ['category', CATEGORIES.includes(biz.public_category)],
    ['contact', e.form.enabled || !!(biz.phone && !e.hidden.includes('phone'))],
    ['owner_email', !!ownerEmailVerified],
  ];
  return list.map(([key, ok]) => ({ key, ok }));
}

const PUBLIC_ATTRS = [...PROFILE_ATTRS, 'slug', 'deleted_at', 'public_page_status', 'public_published_at', 'updatedAt'];

/** 공개 주소 화면의 모양 — publicView + 머리(이름·로고·업종·지역·주소) + 창구 링크(예약·채팅으로 보낼 곳). */
function publicPageView(biz, { lang = 'ko', entryUrl = null } = {}) {
  const v = publicView(biz, { lang });
  return {
    ...v,
    name: (lang === 'en' && biz.brand_name_en) || biz.brand_name || biz.name,
    logo_url: biz.brand_logo_url && SYMBOL_PATH.test(biz.brand_logo_url) ? biz.brand_logo_url : null,
    color: brandColorOf(biz),
    slug: biz.slug,
    category: CATEGORIES.includes(biz.public_category) ? biz.public_category : null,
    // 예약·채팅은 인증 뒤 창구에서 — 창구 링크가 없으면 null(버튼 자체가 없다)
    entry_url: entryUrl || null,
  };
}

/**
 * 고객이 남에게 건넬 수 있는 이 회사 주소 — 공개 주소 > 살아 있는 창구 **공유** 링크 > 없음(null).
 *   찾기만 한다. 발급·교체는 대표만(routes/customer_entry.js) · 개인 링크·프로젝트 링크는 절대 주지 않는다.
 *   `biz` 는 PUBLIC_ATTRS + guest_links_enabled 가 실린 행.
 */
async function shareTargetOf(biz) {
  if (!biz) return null;
  if (await isPubliclyListed(biz)) {
    const origin = String(require('./platformNotify').APP_URL).replace(/\/$/, '');
    return { url: `${origin}/w/${biz.slug}`, kind: 'public' };
  }
  if (biz.guest_links_enabled === false) return null;
  // 플랫폼 전체 스위치가 꺼졌으면 창구가 열리지 않는다 — 죽은 주소를 건네지 않는다(guest_link 해석과 같은 조건)
  const platform = await require('../models').PlatformSetting.findOne({ attributes: ['guest_links_enabled'] });
  if (!platform || platform.guest_links_enabled !== true) return null;
  const { findLiveSharedLink, urlForSharedLink } = require('./guest_link');
  const live = await findLiveSharedLink({ businessId: biz.id, scope: 'workspace' });
  const url = live ? urlForSharedLink(live) : null;
  return url ? { url, kind: 'entry' } : null;
}

/** 회사 찾기 카드 — 공개 주소 화면의 부분집합. */
function directoryCard(biz, { lang = 'ko' } = {}) {
  const v = publicPageView(biz, { lang });
  return {
    slug: v.slug, name: v.name, logo_url: v.logo_url, tagline: v.tagline,
    category: v.category, region: v.region,
    services: v.services.slice(0, 2).map((s) => s.name), services_total: v.services.length,
  };
}

/** 검색 — 이름·한 줄 소개·소개글·서비스 이름/설명·키워드 부분 일치(공개 500곳 넘으면 전문 색인으로 — §6.6). */
function matchesQuery(biz, q) {
  const needle = String(q || '').toLowerCase().replace(/\s+/g, '');
  if (!needle) return true;
  const e = entryOf(biz);
  const hay = [biz.brand_name, biz.name, biz.brand_name_en, biz.brand_tagline, biz.brand_tagline_en, e.intro, e.intro_en,
    ...e.tags, ...e.services.flatMap((s) => [s.name, s.name_en, s.summary, s.summary_en])]
    .filter(Boolean).join(' ').toLowerCase().replace(/\s+/g, '');
  return hay.includes(needle);
}

module.exports = {
  AUTO_KEYS, PROFILE_ATTRS, SYMBOL_PATH, SERVICE_MAX, EXTRA_MAX, TAG_MAX, INTRO_MAX,
  normalizeEntry, entryOf, savedEntryOf, newDefaults, publicView, autoValuesOf, webUrl,
  CATEGORIES, REGIONS, PUBLIC_STATUSES, PUBLIC_ATTRS, slugProblem, publicPagesOn, invalidatePublicSwitch,
  listingEligible, isPubliclyListed, criteriaOf, publicPageView, directoryCard, matchesQuery,
  brandColorOf, shareTargetOf,
};
