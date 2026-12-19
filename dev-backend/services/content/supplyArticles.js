// 상황판이 쓰는 인사이트 글 — 초안 만들기·고치기·발행 의사·자동 공개 한 곳 (docs/SNS_MARKETING_STRATEGY.md D2 · F3-6).
//   ⓐ 열쇠는 blog_category='insights' 초안(is_published=false)만 만든다 — 공개·공개 범위·slug 는 서버가 정한다(slug 겹치면 409)
//   ⓑ 본문은 허용 블록(text·heading·step)만 · HTML(«<»)·주소·그림 0 · 길이 범위 ⓒ sources(근거 도움말 글 id·기능 key) 필수
//   ⓓ 공개 전 재검사(지문·민감·주소·주 1편) ⓔ 공개 뒤에는 열쇠가 못 고친다 ⓕ 공개 직후 검색용 페이지 다시 굽기 ⓖ 관리자 알림 1건.
//   cronalive-exempt: 플랫폼 마케팅 도구 — business_id 없는 표만.
const crypto = require('crypto');
const { Op } = require('sequelize');
const M = require('../../models');
const { sequelize } = require('../../config/database');
const { BLOG_WHERE } = require('../publicContent');
const FC = require('../video/featureCatalog');
const sensitive = require('../social/socialSensitive');

const BLOCK_TYPES = new Set(['text', 'heading', 'step']);
const MAX_BLOCKS = 60;
const MAX_BLOCK_CHARS = 1200;
const MIN_TOTAL = 600;
const MAX_TOTAL = 12000;
const URLISH = /(https?:\/\/|www\.|(?:^|[\s(])(?:[a-z0-9-]+\.)+(?:com|net|org|kr|io|co|me|ai|app|dev|ly)\b)/i;
const WEEK_CAP = 1;

class SupplyError extends Error { constructor(code, status = 400) { super(code); this.code = code; this.status = status; } }

/** 글 안 주소 — 게시물과 같은 판정(socialTransition.urlProblem: 스킴 없는 evil.xyz/abc 도) + 옛 패턴. 글에는 planq.kr 주소도 넣지 않는다(링크는 서버가 붙인다) */
function hasLink(t) {
  if (URLISH.test(t)) return true;
  const { urlProblem } = require('../social/socialTransition');
  if (urlProblem(t, null)) return true;
  return /(?:^|[\s(])(?:www\.)?planq\.kr\b/i.test(t);
}

const slugify = (s) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70);

function cleanText(v, max) {
  const s = String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim();
  if (s.length > max) throw new SupplyError('too_long');
  return s;
}

/** 본문 블록 — 허용 종류·글자만 남기지 않고, 어기면 거절(고쳐서 다시 보내게) */
function cleanBlocks(body, lang) {
  if (!Array.isArray(body) || !body.length || body.length > MAX_BLOCKS) throw new SupplyError('bad_body');
  let total = 0;
  const out = body.map((b) => {
    if (!b || typeof b !== 'object' || !BLOCK_TYPES.has(b.type)) throw new SupplyError('bad_block_type');
    const t = cleanText(b[`text_${lang}`] ?? b.text, MAX_BLOCK_CHARS);
    if (!t) throw new SupplyError('empty_block');
    if (t.includes('<') || t.includes('>')) throw new SupplyError('html_not_allowed');
    if (hasLink(t)) throw new SupplyError('link_not_allowed');
    if (/!\[|\]\(/.test(t)) throw new SupplyError('image_not_allowed');
    total += t.length;
    return { type: b.type, [`text_${lang}`]: t };
  });
  if (total < MIN_TOTAL || total > MAX_TOTAL) throw new SupplyError('body_length');
  return out;
}

async function cleanSources(src) {
  const s = src && typeof src === 'object' ? src : {};
  const ids = (Array.isArray(s.article_ids) ? s.article_ids : []).map(Number).filter(Number.isInteger).slice(0, 10);
  const keys = (Array.isArray(s.feature_keys) ? s.feature_keys : []).filter((k) => FC.isFeatureKey(k)).slice(0, 10);
  const okIds = ids.length ? (await M.HelpArticle.findAll({ where: { id: ids, is_published: true }, attributes: ['id'] })).map((a) => a.id) : [];
  if (!okIds.length && !keys.length) throw new SupplyError('sources_required');
  return { article_ids: okIds, feature_keys: keys };
}

/**
 * 글 칸 불변식 — 만들기·고치기(합친 결과)·공개 직전 재검사가 같은 함수를 쓴다.
 * 제목(ko 필수 · en 에 영문 · slug 8자 이상이 되는 제목) · 요약 · 본문 ko 필수(블록 규칙) · 본문 en 은 있으면 블록 규칙. 어기면 SupplyError.
 */
function checkFields(f) {
  const title_ko = cleanText(f.title_ko, 120);
  const title_en = cleanText(f.title_en, 160);
  if (!title_ko || !title_en || !/[a-z]/i.test(title_en)) throw new SupplyError('title_required');
  if (/[<>]/.test(title_ko + title_en) || hasLink(title_ko) || hasLink(title_en)) throw new SupplyError('bad_title');
  if (slugify(title_en).length < 8) throw new SupplyError('bad_title');
  const sk = f.summary_ko == null ? '' : cleanText(f.summary_ko, 300);
  const se = f.summary_en == null ? '' : cleanText(f.summary_en, 400);
  if (/[<>]/.test(sk + se) || (sk && hasLink(sk)) || (se && hasLink(se))) throw new SupplyError('link_not_allowed');
  if (f.body_ko == null) throw new SupplyError('bad_body');
  cleanBlocks(f.body_ko, 'ko');
  if (f.body_en != null) cleanBlocks(f.body_en, 'en');
  return true;
}

let fieldsCheck = checkFields;
/** 시험 전용 — 양성 대조(불변식 검사를 끄면 하니스가 FAIL 하는지) */
function _setFieldsCheckForTest(fn) { fieldsCheck = fn || checkFields; }

/** 글 지문 — 제목·요약·본문(정해진 순서) */
function articleHash(a) {
  return crypto.createHash('sha256').update(JSON.stringify([a.title_ko, a.title_en, a.summary_ko, a.summary_en, a.body_ko, a.body_en])).digest('hex');
}

function textsOf(a) {
  const blocks = (x) => (Array.isArray(x) ? x.map((b) => b && (b.text_ko || b.text_en || b.text)) : []);
  return [a.title_ko, a.title_en, a.summary_ko, a.summary_en, ...blocks(a.body_ko), ...blocks(a.body_en)].filter(Boolean);
}

const kstWeekStart = (now) => require('../social/socialCadence').weekStart(now);

async function insightsCategoryId() {
  const c = await M.HelpCategory.findOne({ where: { slug: 'insights' }, attributes: ['id'] });
  if (!c) throw new SupplyError('no_insights_category', 500);
  return c.id;
}

/** 열쇠가 만든 글(이 열쇠 것만 — 남의 것·사람 것은 없는 것과 같다) */
async function ownArticle(keyId, id, t) {
  const a = await M.HelpArticle.findOne({ where: { id: Number(id) || 0, supply_key_id: keyId }, transaction: t, lock: t ? t.LOCK.UPDATE : undefined });
  if (!a) throw new SupplyError('not_found', 404);
  return a;
}

/** 초안 만들기 — 같은 ref 면 그 글(다시 돌려도 1편) */
async function create(keyId, b) {
  const ref = b.ref ? cleanText(b.ref, 100) : null;
  if (ref) {
    const had = await M.HelpArticle.findOne({ where: { supply_ref: `${keyId}:${ref}` } });
    if (had) {
      if (had.supply_key_id !== keyId) throw new SupplyError('not_found', 404);
      return { article: had, created: false };
    }
  }
  const now = new Date();
  const weekMade = await M.HelpArticle.count({ where: { supply_key_id: { [Op.ne]: null }, created_at: { [Op.gte]: kstWeekStart(now) } } });
  if (weekMade >= WEEK_CAP) throw new SupplyError('week_cap', 429);   // 새 글은 주 1편(D2 · F5 «주 2편째 거절»)
  const title_ko = cleanText(b.title_ko, 120);
  const title_en = cleanText(b.title_en || b.title_ko, 160);
  const summary_ko = b.summary_ko ? cleanText(b.summary_ko, 300) : null;
  const summary_en = b.summary_en ? cleanText(b.summary_en, 400) : null;
  if (b.body_ko == null) throw new SupplyError('bad_body');
  const body_ko = cleanBlocks(b.body_ko, 'ko');
  const body_en = b.body_en ? cleanBlocks(b.body_en, 'en') : null;
  checkFields({ title_ko, title_en, summary_ko, summary_en, body_ko, body_en });
  const sources = await cleanSources(b.sources);
  const slug = slugify(title_en);
  if (await M.HelpArticle.count({ where: { slug } })) throw new SupplyError('slug_taken', 409);
  const fields = { title_ko, title_en, summary_ko, summary_en, body_ko, body_en };
  const article = await M.HelpArticle.create({
    slug, category_id: await insightsCategoryId(), ...fields,
    visibility: 'public', is_published: false, blog_published_at: null, blog_category: 'insights', sort_order: 0,
    supply_key_id: keyId, supply_ref: ref ? `${keyId}:${ref}` : null,
    supply_meta: { sources, content_sha256: articleHash(fields), publish_intent: false },
  });
  return { article, created: true };
}

/** 고치기 — 공개 전에만(ⓔ) · 고치면 발행 의사·품질이 풀린다 */
async function edit(keyId, id, b) {
  return sequelize.transaction(async (t) => {
    const a = await ownArticle(keyId, id, t);
    if (a.is_published || a.blog_published_at) throw new SupplyError('published_locked', 409);
    const next = {};
    if (b.title_ko !== undefined) next.title_ko = cleanText(b.title_ko, 120);
    if (b.title_en !== undefined) next.title_en = cleanText(b.title_en, 160);
    if (b.summary_ko !== undefined) next.summary_ko = b.summary_ko ? cleanText(b.summary_ko, 300) : null;
    if (b.summary_en !== undefined) next.summary_en = b.summary_en ? cleanText(b.summary_en, 400) : null;
    if (b.body_ko !== undefined) {
      if (b.body_ko == null) throw new SupplyError('bad_body');   // 본문 ko 는 지울 수 없다(만들기와 같은 불변식)
      next.body_ko = cleanBlocks(b.body_ko, 'ko');
    }
    if (b.body_en !== undefined) next.body_en = b.body_en ? cleanBlocks(b.body_en, 'en') : null;
    const meta = { ...(a.supply_meta || {}) };
    if (b.sources !== undefined) meta.sources = await cleanSources(b.sources);
    const merged = { title_ko: a.title_ko, title_en: a.title_en, summary_ko: a.summary_ko, summary_en: a.summary_en, body_ko: a.body_ko, body_en: a.body_en, ...next };
    fieldsCheck(merged);   // 합친 결과로 — 제목 비우기·영문 없애기·slug 가 안 되는 제목도 만들기처럼 거절
    meta.content_sha256 = articleHash(merged);
    meta.publish_intent = false;
    meta.attested_sha256 = null;
    await a.update({ ...next, supply_meta: meta }, { transaction: t });
    return a;
  });
}

/** 발행 의사 — 상황판이 본 지문을 되돌려 보낸다(다르면 409 stale_content) */
async function publishIntent(keyId, id, { content_sha256 } = {}) {
  return sequelize.transaction(async (t) => {
    const a = await ownArticle(keyId, id, t);
    if (a.is_published) throw new SupplyError('published_locked', 409);
    fieldsCheck(a);   // 빈 본문·빈 제목 글은 발행 의사도 받지 않는다
    const now = articleHash(a);
    if (!content_sha256 || content_sha256 !== now) throw new SupplyError('stale_content', 409);
    const sc = sensitive.check(textsOf(a));
    const meta = { ...(a.supply_meta || {}), publish_intent: true, attested_sha256: now, hold: sc.ok ? null : sc.hold };
    await a.update({ supply_meta: meta }, { transaction: t });
    return { article: a, hold: meta.hold };
  });
}

let seoHook = () => setImmediate(() => { require('../seoArtifacts').generateSeoArtifacts({ log: console }).catch((e) => console.error('[supply] seo', e.message)); });
function _setSeoForTest(fn) { seoHook = fn; }

/** 공개 직전 재검사 — 이유(문자열) 또는 null */
async function publishProblem(a, now) {
  const meta = a.supply_meta || {};
  if (!meta.publish_intent) return 'no_intent';
  if (meta.hold) return meta.hold;
  if (!meta.attested_sha256 || meta.attested_sha256 !== articleHash(a)) return 'stale_content';
  if (!(await require('./machineKeys').isAlive(a.supply_key_id, now))) return 'key_revoked';
  const sc = sensitive.check(textsOf(a));
  if (!sc.ok) return sc.hold;
  try { fieldsCheck(a); } catch (e) { return e.code || 'bad_body'; }   // 빈 본문·빈 제목·주소 — 만들기와 같은 불변식
  if (a.blog_category !== 'insights' || a.visibility !== 'public') return 'bad_article';
  if (!meta.sources || (!(meta.sources.article_ids || []).length && !(meta.sources.feature_keys || []).length)) return 'sources_required';
  const weekPub = await M.HelpArticle.count({ where: { supply_key_id: { [Op.ne]: null }, blog_published_at: { [Op.gte]: kstWeekStart(now) } } });
  if (weekPub >= WEEK_CAP) return 'week_cap';
  return null;
}

/**
 * 자동 공개 — 그 글의 게시물이 24시간 안 자리에 들었을 때(슬롯 하루 전). article_auto_publish 가 켜져 있을 때만.
 * @returns 공개한 수
 */
async function publishDue(now, s) {
  if (!s || !s.article_auto_publish || !s.article_auto_publish.enabled) return 0;
  const arts = await M.HelpArticle.findAll({ where: { supply_key_id: { [Op.ne]: null }, is_published: false, blog_published_at: null }, limit: 20 });
  let n = 0;
  for (const a of arts) {
    if (!(a.supply_meta && a.supply_meta.publish_intent)) continue;
    const soon = await M.SocialPost.count({ where: { article_id: a.id, status: ['draft', 'approved'], scheduled_at: { [Op.ne]: null, [Op.lte]: new Date(now.getTime() + 24 * 3_600_000) } } });
    if (!soon) continue;
    const why = await publishProblem(a, now);
    if (why) {
      if (why !== 'week_cap') {
        await a.update({ supply_meta: { ...(a.supply_meta || {}), hold: why, publish_intent: false } });
        await M.SocialPost.update({ scheduled_at: null }, { where: { article_id: a.id, status: ['draft', 'approved'] } });
      }
      continue;
    }
    // 조건부 — 둘이 같이 와도 한 번만
    const [cnt] = await M.HelpArticle.update({ is_published: true, visibility: 'public', blog_published_at: now }, { where: { id: a.id, is_published: false, blog_published_at: null } });
    if (!cnt) continue;
    n += 1;
    await require('../auditService').writeAudit({ userId: null, businessId: null, action: 'content.article_auto_publish', targetType: 'help_article', targetId: a.id, newValue: { key_id: a.supply_key_id, slug: a.slug, content_sha256: articleHash(a) } });
    seoHook(a);
    try {
      require('../platformNotify').notifyPlatformAdmins({
        eventKind: 'system', title: `새 인사이트 글이 자동 공개됨 — ${a.title_ko}`,
        body: '상황판이 쓴 글이 자리 하루 전에 공개됐습니다. 내리려면 도움말 관리에서 비공개로 바꾸세요.',
        link: `/admin/wiki?article=${a.id}`, ctaLabel: '글 보기', relatedEntityId: a.id,
      }).catch(() => null);
    } catch { /* 알림 실패가 공개 판정을 바꾸지 않는다 */ }
  }
  return n;
}

/** 응답 모양 — 숫자·정해진 값·우리가 만든 값만 */
function view(a) {
  const m = a.supply_meta || {};
  return { id: a.id, slug: a.slug, is_published: !!a.is_published, content_sha256: articleHash(a), publish_intent: !!m.publish_intent, hold: m.hold || null };
}

module.exports = { checkFields, hasLink, _setFieldsCheckForTest, create, edit, publishIntent, publishDue, publishProblem, articleHash, view, cleanBlocks, SupplyError, WEEK_CAP, _setSeoForTest, ownArticle, textsOf };
