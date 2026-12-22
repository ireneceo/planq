// 기능 영상 «다시 만들기» — 교체 판정과 요청 넣기 한 곳 (docs/DEMO_VIDEO_DESIGN.md §22).
//   원칙: 공개된 marketing_videos 행은 그대로 두고 유튜브 id 만 바꾼다(도움말·랜딩·블로그 연결 불변) · 교체 발행은 SNS 게시물을 만들지 않는다 ·
//         옛 유튜브 영상은 지우지 않는다. 발행 자체는 marketingVideo.publishOne 의 갈래가 한다.
const { Op } = require('sequelize');
const { sequelize } = require('../../config/database');
const { VideoProject, MarketingVideo, SocialPost } = require('../../models');
const { writeAudit } = require('../auditService');
const { videoSignal } = require('./videoSignal');
const T = require('./videoTransition');
const FC = require('./featureCatalog');

const MAX_ITEMS = 4;
const REV_RE = /^\d{8}-[a-z0-9]{4,12}$/;
const UNSENT = ['draft', 'approved', 'scheduled', 'sending'];

/**
 * 이 요청이 «지금 교체판» 인가 — null(보통 발행) | { old, mv, problem }.
 *   이미 교체를 끝낸 요청(그 행이 이 요청을 가리킴)은 null — 발행 취소 뒤 다시 발행은 보통 길로 간다.
 *   problem: remake_target_gone(옛 영상이 공개 상태가 아님) · remake_sns_pending(옛 영상의 SNS 게시물이 아직 안 나감 — 지금 바꾸면 그 게시물이 youtube_changed 로 죽는다)
 */
async function replacement(p, { t, lock = false } = {}) {
  if (!p || !p.remake_of_id) return null;
  const L = lock && t ? { transaction: t, lock: t.LOCK.UPDATE } : { transaction: t };
  if (await MarketingVideo.findOne({ where: { video_project_id: p.id }, attributes: ['id'], transaction: t })) return null;
  const old = await VideoProject.findByPk(p.remake_of_id, L);
  if (!old || old.status !== 'published') return { old: old || null, mv: null, problem: 'remake_target_gone' };
  const mv = await MarketingVideo.findOne({ where: { video_project_id: old.id, published: true, published_at: { [Op.ne]: null } }, ...L });
  if (!mv) return { old, mv: null, problem: 'remake_target_gone' };
  const unsent = await SocialPost.count({ where: { marketing_video_id: mv.id, provider: { [Op.ne]: 'youtube' }, status: UNSENT }, transaction: t });
  return { old, mv, problem: unsent ? 'remake_sns_pending' : null };
}

/** 화면용 — {project_id, title} | null (목록은 교체 요청만 묶어 푼다) */
async function replacesOf(projects) {
  const list = projects.filter((p) => p.remake_of_id);
  if (!list.length) return {};
  const done = new Set((await MarketingVideo.findAll({ where: { video_project_id: list.map((p) => p.id) }, attributes: ['video_project_id'], raw: true })).map((r) => r.video_project_id));
  const olds = await VideoProject.findAll({ where: { id: list.map((p) => p.remake_of_id) }, attributes: ['id', 'title'], paranoid: false, raw: true });
  const byId = new Map(olds.map((o) => [o.id, o]));
  const out = {};
  for (const p of list) if (!done.has(p.id)) out[p.id] = { project_id: p.remake_of_id, title: (byId.get(p.remake_of_id) || {}).title || null };
  return out;
}

/** 입력 정리 — 모르는 기능·판·표 모양이 하나라도 있으면 null(부분 실행하지 않는다) */
function cleanItems(list) {
  if (!Array.isArray(list) || !list.length || list.length > MAX_ITEMS) return null;
  const seen = new Set();
  const out = [];
  for (const o of list) {
    if (!o || !FC.isFeatureKey(o.feature_key) || !FC.isVariant(o.variant) || !REV_RE.test(String(o.rev || ''))) return null;
    const k = `${o.feature_key}|${o.variant}`;
    if (seen.has(k)) return null;
    seen.add(k);
    out.push({ feature_key: o.feature_key, variant: o.variant, rev: String(o.rev) });
  }
  return out;
}

/**
 * 다시 만들기 요청 넣기 — 줄마다 {ok, project_id?, existing?, error?}. dry = 판정만(쓰기 0).
 *   requirePublished(운영) = 공개된 원본이 있어야 하고, 링크 대기까지 «열린 것» 으로 본다(Irene 이 올리기 전에 또 쌓이지 않게).
 *   개발서버 = 발행이 없다 — 링크 대기가 끝이므로 옛 요청으로 보고 보관한다.
 *   같은 rev 가 이미 있으면 새로 만들지 않고 그것을 돌려준다(넘기기 응답이 끊겨 다시 불러도 한 번).
 */
async function planRemake({ items, requirePublished = true, userId = null, keyId = null, dry = false } = {}) {
  const list = cleanItems(items);
  if (!list) throw Object.assign(new Error('bad_remake'), { code: 'bad_remake', status: 400 });
  const openStates = ['planned', 'producing', 'needs_review', ...(requirePublished ? ['awaiting_link'] : [])];
  return sequelize.transaction(async (t) => {
    const rows = [];
    const created = [];
    for (const it of list) {
      const base = { feature_key: it.feature_key, variant: it.variant, rev: it.rev };
      const all = await VideoProject.findAll({ where: { feature_key: it.feature_key, variant: it.variant }, order: [['id', 'ASC']], transaction: t, ...(dry ? {} : { lock: t.LOCK.UPDATE }) });
      const same = all.find((p) => p.remake_rev === it.rev);
      if (same) { rows.push({ ...base, ok: true, existing: true, project_id: same.id }); continue; }
      if (all.some((p) => p.remake_rev && openStates.includes(p.status))) { rows.push({ ...base, ok: false, error: 'remake_open' }); continue; }
      let origin;
      if (requirePublished) {
        const mv = await MarketingVideo.findOne({ where: { feature_key: it.feature_key, variant: it.variant, published: true, published_at: { [Op.ne]: null }, video_project_id: { [Op.ne]: null } }, order: [['id', 'DESC']], transaction: t });
        origin = mv && all.find((p) => p.id === mv.video_project_id && p.status === 'published');
        if (!origin) { rows.push({ ...base, ok: false, error: 'not_published' }); continue; }
      } else {
        // 첫 제작이 아직 끝나지 않은 기능은 다시 만들 것이 없다
        if (all.some((p) => ['planned', 'producing', 'needs_review'].includes(p.status))) { rows.push({ ...base, ok: false, error: 'remake_open' }); continue; }
        origin = [...all].reverse().find((p) => p.status !== 'archived') || all[all.length - 1];
        if (!origin) { rows.push({ ...base, ok: false, error: 'no_original' }); continue; }
      }
      if (dry) { rows.push({ ...base, ok: true, replaces: origin.id }); continue; }
      // 세 번 실패로 끝난 앞 다시 만들기(어디서나) · 개발서버의 옛 링크 대기 요청은 보관한다
      for (const p of all) {
        if ((p.remake_rev && p.status === 'failed') || (!requirePublished && ['awaiting_link', 'failed'].includes(p.status))) await T.move(p, 'archived', { userId, reason: 'remake' }, t);
      }
      const p = await VideoProject.create({
        ...FC.projectFields(FC.byKey[it.feature_key], it.variant), remake_of_id: origin.id, remake_rev: it.rev,
        status: 'planned', plan_order: await T.topOrder(t), created_by: userId,
      }, { transaction: t });
      created.push(p.id);
      rows.push({ ...base, ok: true, project_id: p.id });
    }
    if (created.length) {
      await writeAudit({ userId, businessId: null, action: 'video.plan_remake', targetType: 'video_project', targetId: created[0], newValue: { added: created, items: list, ...(keyId ? { key_id: keyId } : {}) } }, { transaction: t });
      videoSignal({ planned: created.length }, t);
    }
    return { added: created.length, rows };
  });
}

module.exports = { planRemake, replacement, replacesOf, cleanItems, MAX_ITEMS, REV_RE, UNSENT };
