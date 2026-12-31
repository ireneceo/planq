// 주간 계획 — 상황판 열쇠가 보내는 «이 자리에 무엇을» 을 검증해 저장하고, 화면 «다음 주 계획» 표로 돌려준다
//   (docs/SNS_MARKETING_STRATEGY.md §3.3 content_plans.items 모양 · F3-2).
//   items = [{slot_at, provider?, kind, ref:{post_id|article_id|video_project_id}, pillar?, hook_type?}] — 읽는 곳은 socialCadence.plannedIds 하나.
//   ⓐ slot_at 은 그 주(week_start = KST 월요일)의 실제 리듬 자리 시각만 ⓑ provider 는 리듬 채널만 ⓒ ref 는 정수 id 하나 —
//     게시물은 열쇠가 닿는 것(supplyPosts.reachable), 글은 공개 인사이트 글 또는 이 열쇠 글, 영상은 있는 영상 계획
//   ⓓ 그 주 계획이 이미 있고 이 열쇠 것이 아니면(사람이 만든 것 포함) 덮지 않는다(404 — 남의 것은 없는 것과 같다).
//   cronalive-exempt: 플랫폼 마케팅 도구 — business_id 없는 표만.
const { Op } = require('sequelize');
const M = require('../../models');
const { BLOG_WHERE } = require('../publicContent');
const cadence = require('../social/socialCadence');
const contentSettings = require('./contentSettings');
const { SupplyError } = require('./supplyArticles');

const DAY = 86_400_000;
const MAX_ITEMS = 12;
const HOOKS = new Set(['scene', 'myth', 'loss', 'number', 'question']);
const PILLAR_RE = /^[a-z][a-z0-9_]{0,29}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

const intId = (v) => (Number.isInteger(v) && v > 0 ? v : null);

/** 그 주 월요일(KST) Date — week_start 가 월요일이 아니면 null */
function weekDate(ws) {
  if (!DATE_RE.test(String(ws || ''))) return null;
  const d = new Date(`${ws}T00:00:00+09:00`);
  if (Number.isNaN(d.getTime())) return null;
  return cadence.kstDay(cadence.weekStart(d)) === ws ? d : null;
}

async function checkRef(keyId, kind, ref) {
  const r = ref && typeof ref === 'object' ? ref : {};
  const given = ['post_id', 'article_id', 'video_project_id'].filter((k) => r[k] !== undefined && r[k] !== null);
  if (given.length !== 1) throw new SupplyError('bad_ref');
  const k = given[0];
  const id = intId(r[k]);
  if (!id) throw new SupplyError('bad_ref');
  if (k === 'post_id') {
    const p = await require('./supplyPosts').reachable(keyId, id);   // 남의 것·사람이 고친 것은 404
    if ((p.kind === 'video') !== (kind === 'video')) throw new SupplyError('kind_mismatch');
  } else if (k === 'article_id') {
    if (kind !== 'text') throw new SupplyError('kind_mismatch');
    const a = await M.HelpArticle.findOne({ where: { id, [Op.or]: [BLOG_WHERE, { supply_key_id: keyId }] }, attributes: ['id'] });
    if (!a) throw new SupplyError('not_found', 404);
  } else {
    if (kind !== 'video') throw new SupplyError('kind_mismatch');
    if (!(await M.VideoProject.count({ where: { id } }))) throw new SupplyError('not_found', 404);
  }
  return { [k]: id };
}

/** 저장 — {row, items} */
async function save(keyId, b) {
  const ws = String((b && b.week_start) || '');
  const from = weekDate(ws);
  if (!from) throw new SupplyError('bad_week_start');
  if (from.getTime() < cadence.weekStart(new Date()).getTime()) throw new SupplyError('past_week');
  const raw = Array.isArray(b.items) ? b.items : [];
  if (raw.length > MAX_ITEMS) throw new SupplyError('too_many_items');
  const s = await contentSettings.get();
  const to = new Date(from.getTime() + 7 * DAY);
  const keysOf = (list) => list.map((x) => `${x.at.getTime()}:${x.kind}`);
  const common = keysOf(cadence.slotsBetween(s, from, to));
  const slotTimes = new Set(common);
  const threadsTimes = new Set([...common, ...keysOf(cadence.slotsFor('threads', 'ko', s, from, to))]);   // 스레드 ko 는 자기 자리(월·수·금) · 스레드 en 은 공용 자리
  const items = [];
  for (const x of raw) {
    if (!x || typeof x !== 'object') throw new SupplyError('bad_item');
    const kind = x.kind === 'video' || x.kind === 'text' ? x.kind : null;
    if (!kind) throw new SupplyError('bad_kind');
    if (!ISO_RE.test(String(x.slot_at || ''))) throw new SupplyError('bad_slot_at');
    const at = new Date(x.slot_at);
    if (Number.isNaN(at.getTime()) || !(x.provider === 'threads' ? threadsTimes : slotTimes).has(`${at.getTime()}:${kind}`)) throw new SupplyError('not_a_slot');
    let provider = null;
    if (x.provider != null) {
      if (typeof x.provider !== 'string' || !cadence.isCadenceProvider(x.provider)) throw new SupplyError('bad_provider');
      provider = x.provider;
    }
    const ref = await checkRef(keyId, kind, x.ref);
    const pillar = typeof x.pillar === 'string' && PILLAR_RE.test(x.pillar) ? x.pillar : null;
    const hook_type = HOOKS.has(x.hook_type) ? x.hook_type : null;
    items.push({ slot_at: at.toISOString(), provider, kind, ref, pillar, hook_type });
  }
  const had = await M.ContentPlan.findOne({ where: { week_start: ws } });
  if (had && had.created_by_key !== keyId) throw new SupplyError('not_found', 404);   // ⓓ 사람·다른 열쇠 계획은 덮지 않는다
  const row = had ? await had.update({ items, status: 'ready' }) : await M.ContentPlan.create({ week_start: ws, items, status: 'ready', created_by_key: keyId });
  return { row, items };
}

/** 화면 «다음 주 계획» — 이번 주·다음 주 계획 행. 항목마다 이름과 그 자리에 실제로 들었는지(placed) */
async function weeksView(now) {
  const thisWeek = cadence.kstDay(cadence.weekStart(now));
  const plans = await M.ContentPlan.findAll({ where: { week_start: { [Op.gte]: thisWeek } }, order: [['week_start', 'ASC']], limit: 2 });
  const all = plans.flatMap((p) => (Array.isArray(p.items) ? p.items : []));
  const ids = (k) => [...new Set(all.map((it) => it && it.ref && it.ref[k]).filter(Number.isInteger))];
  const [posts, arts, projs] = await Promise.all([
    ids('post_id').length ? M.SocialPost.findAll({ where: { id: ids('post_id') }, attributes: ['id', 'provider', 'body', 'scheduled_at', 'sending_at', 'status'] }) : [],
    ids('article_id').length ? M.HelpArticle.findAll({ where: { id: ids('article_id') }, attributes: ['id', 'title_ko', 'title_en'] }) : [],
    ids('video_project_id').length ? M.VideoProject.findAll({ where: { id: ids('video_project_id') }, attributes: ['id', 'title'] }) : [],
  ]);
  const aById = new Map(arts.map((a) => [a.id, a]));
  const vById = new Map(projs.map((v) => [v.id, v]));
  const pById = new Map(posts.map((p) => [p.id, p]));
  // 그 자리(시각)에 실제로 든 게시물 — 계획 항목과 맞는 것만
  const slotTimes = [...new Set(all.map((it) => it && it.slot_at).filter(Boolean))].map((x) => new Date(x));
  const placedRows = slotTimes.length ? await M.SocialPost.findAll({
    where: { scheduled_at: slotTimes, status: ['draft', 'approved', 'sending', 'sent'] },
    attributes: ['id', 'provider', 'article_id', 'marketing_video_id', 'scheduled_at'],
  }) : [];
  const mvIds = [...new Set(placedRows.map((p) => p.marketing_video_id).filter(Boolean))];
  const mvs = mvIds.length ? await M.MarketingVideo.findAll({ where: { id: mvIds }, attributes: ['id', 'video_project_id'] }) : [];
  const projOfMv = new Map(mvs.map((m) => [m.id, m.video_project_id]));
  const item = (it) => {
    const ref = it.ref || {};
    let label = null;
    if (ref.post_id) { const p = pById.get(ref.post_id); label = p ? String(p.body || '').split('\n')[0].slice(0, 60) : null; }
    if (ref.article_id) { const a = aById.get(ref.article_id); label = a ? (a.title_ko || a.title_en) : null; }
    if (ref.video_project_id) { const v = vById.get(ref.video_project_id); label = v ? v.title : null; }
    const at = new Date(it.slot_at).getTime();
    const placed = placedRows.filter((p) => new Date(p.scheduled_at).getTime() === at && (!it.provider || p.provider === it.provider) && (
      (ref.post_id && p.id === ref.post_id) || (ref.article_id && p.article_id === ref.article_id)
      || (ref.video_project_id && projOfMv.get(p.marketing_video_id) === ref.video_project_id))).map((p) => p.provider);
    return {
      slot_at: it.slot_at, kind: it.kind, provider: it.provider || null,
      ref_type: ref.post_id ? 'post' : ref.article_id ? 'article' : ref.video_project_id ? 'video' : null,
      ref_id: ref.post_id || ref.article_id || ref.video_project_id || null, label, placed: [...new Set(placed)],
    };
  };
  return plans.map((p) => ({ week_start: p.week_start, status: p.status, by_board: !!p.created_by_key, items: (Array.isArray(p.items) ? p.items : []).filter((it) => it && it.slot_at).map(item).sort((a, b) => new Date(a.slot_at) - new Date(b.slot_at)) }));
}

module.exports = { save, weeksView, weekDate, MAX_ITEMS };
