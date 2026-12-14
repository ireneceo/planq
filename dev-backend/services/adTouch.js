// 광고 접점 기록 — 광고 방문 세부 집계 · 가입 귀속 · 문의 귀속 (2026-12-14 · docs/marketing/AD_MEASUREMENT_DESIGN.md §3-3·§5-1).
//   판정은 services/adChannel 한 곳. 이 파일은 «무엇을 어디에 한 번만 쓰나» 만 맡는다.
//
// 브라우저가 보내는 접점 모양(dev-frontend/src/services/firstTouch.ts):
//   touches = { first: T, last_paid?: T }, event_id?: 'su_<16자>'
//   T = { r: 리퍼러 출처(origin), u: {source,medium,campaign,content,term}, c: 클릭 id 종류, p: 처음 연 경로, at: ms }
// ★ 모두 브라우저 값이다 — 모양 검사로 자르고, 시각은 [기준−30일, 기준] 밖이면 버린다(Fable 차단 8).
const adChannel = require('./adChannel');

const WINDOW_MS = 30 * 24 * 3600 * 1000;
const PATH_RE = /^\/[a-z0-9/_-]{0,190}$/i;
const EVENT_ID_RE = /^su_[a-z0-9]{16}$/i;

// ── 캠페인 대장 캐시(60초) — 공개 비콘이 매번 표를 읽지 않게 ──
let regCache = { at: 0, map: null };
async function registry() {
  if (regCache.map && Date.now() - regCache.at < 60 * 1000) return regCache.map;
  const { AdCampaign } = require('../models');
  const rows = await AdCampaign.findAll({ attributes: ['source', 'campaign', 'adgroup', 'creative'], raw: true });
  const map = new Map();   // `${source}|${campaign}` → Map(adgroup → Set(creative))
  for (const r of rows) {
    const k = `${r.source}|${r.campaign}`;
    if (!map.has(k)) map.set(k, new Map());
    const g = map.get(k);
    if (!g.has(r.adgroup)) g.set(r.adgroup, new Set());
    g.get(r.adgroup).add(r.creative);
  }
  regCache = { at: Date.now(), map };
  return map;
}
function invalidateRegistry() { regCache = { at: 0, map: null }; }

/** 대장에 없는 값은 한 양동이로 — 임의 문자열로 행을 불리는 것·오타를 한 번에 막는다(Fable 차단 4). */
async function bucket(utm) {
  const U = adChannel.UNREGISTERED;
  const { adgroup, creative } = adChannel.splitContent(utm.content);
  const reg = await registry();
  const g = reg.get(`${utm.source}|${utm.campaign}`);
  if (!g) return { source: reg.size && [...reg.keys()].some((k) => k.startsWith(`${utm.source}|`)) ? utm.source : U, campaign: U, adgroup: '', creative: '' };
  const ag = adgroup || '';
  if (!g.has(ag)) return { source: utm.source, campaign: utm.campaign, adgroup: U, creative: '' };
  const cr = creative || '';
  return { source: utm.source, campaign: utm.campaign, adgroup: ag, creative: g.get(ag).has(cr) ? cr : U };
}

/** 광고 진입 방문 한 번 — 집계 행 +1, 순방문자(하루·캠페인·광고그룹) INSERT IGNORE. */
async function recordAdVisit({ date, path, utm, hash }) {
  const { sequelize } = require('../config/database');
  const k = await bucket(utm);
  await sequelize.query(
    `INSERT INTO landing_ad_visits (visit_date, source, campaign, adgroup, creative, path, views, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, NOW(), NOW()) ON DUPLICATE KEY UPDATE views = views + 1, updated_at = NOW()`,
    { replacements: [date, k.source, k.campaign, k.adgroup, k.creative, path] },
  );
  await sequelize.query(
    `INSERT IGNORE INTO landing_ad_visitors (visit_date, visitor_hash, source, campaign, adgroup, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, NOW(), NOW())`,
    { replacements: [date, hash, k.source, k.campaign, k.adgroup] },
  );
}

/** 브라우저 접점 하나 → 저장할 칸(모양이 아니면 null). base = 기준 시각(가입·문의 시각, ms). */
function normalizeTouch(t, base) {
  if (!t || typeof t !== 'object') return null;
  const at = Number(t.at);
  if (!Number.isFinite(at) || at > base + 60 * 1000 || at < base - WINDOW_MS) return null;
  const utm = adChannel.cleanUtm(t.u);
  const clickKind = adChannel.cleanClickKind(t.c);
  const referrer = typeof t.r === 'string' ? t.r.slice(0, 200) : '';
  const { adgroup, creative } = adChannel.splitContent(utm.content);
  const p = typeof t.p === 'string' && PATH_RE.test(t.p) ? t.p.toLowerCase() : null;
  return {
    channel: adChannel.channelOf({ utm, referrer, clickKind }),
    source: utm.source, medium: utm.medium, campaign: utm.campaign,
    adgroup, creative, term: utm.term,
    landing_path: p, click_id_kind: clickKind, touched_at: new Date(at),
  };
}

/** 브라우저 묶음 → [{touch, row}] (last_paid 는 광고일 때만 인정). */
function touchesOf(body, base) {
  const out = [];
  const ts = body && typeof body.touches === 'object' && body.touches ? body.touches : null;
  if (!ts) return out;
  const f = normalizeTouch(ts.first, base);
  if (f) out.push({ touch: 'first', row: f });
  const l = normalizeTouch(ts.last_paid, base);
  if (l && adChannel.isPaidMedium(l.medium)) out.push({ touch: 'last_paid', row: l });
  return out;
}

/** 가입 귀속 — (user_id, touch) 한 번만(INSERT IGNORE). */
async function recordSignupTouches(userId, createdMs, body) {
  const list = touchesOf(body, createdMs);
  if (!list.length) return 0;
  const { SignupAttribution } = require('../models');
  const eventId = typeof body.event_id === 'string' && EVENT_ID_RE.test(body.event_id) ? body.event_id : null;
  await SignupAttribution.bulkCreate(
    list.map(({ touch, row }) => ({ user_id: userId, touch, ...row, event_id: eventId })),
    { ignoreDuplicates: true },
  );
  return list.length;
}

/** 문의 귀속 — 문의·진단 행이 만들어진 직후 한 번. 실패해도 문의 접수와 무관(호출부가 삼킨다). */
async function recordLeadTouches(kind, leadId, body) {
  const list = touchesOf(body, Date.now());
  if (!list.length || !leadId) return 0;
  const { LeadAttribution } = require('../models');
  await LeadAttribution.bulkCreate(
    list.map(({ touch, row }) => ({ lead_kind: kind, lead_id: leadId, touch, ...row })),
    { ignoreDuplicates: true },
  );
  return list.length;
}

module.exports = { registry, recordAdVisit, recordSignupTouches, recordLeadTouches, normalizeTouch, touchesOf, bucket, invalidateRegistry };
