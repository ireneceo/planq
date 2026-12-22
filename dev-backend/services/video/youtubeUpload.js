// 영상 공방 → 유튜브 자동 올리기 · 올린 뒤 공개 확인 → 자동 발행 (docs/SNS_AUTOPILOT_DESIGN.md §2.3 · §2.5).
//   올리기 = 발행 의사: [유튜브에 올리기] 확인 창을 누른 관리자가 곧 publishOne 의 «[발행]을 누른 관리자»(approved_by).
//   새 큐를 만들지 않는다 — social_posts(provider=youtube, video_project_id) 한 줄을 approved 로 만들면 기존 발송 큐(socialSender)가
//   하루 몫(채널 dailyQuota 6)·준비됨 스위치·점유·시한·원장 그대로 올린다. 제목·설명·태그는 승인 순간에 media.yt 로 찍어 둔다.
//   올린 뒤(followUp, tick 끝에서 한 번): 유튜브 API 로 실제 상태를 읽어 요청값과 같을 때만 발행 — publish_state 는 noteFollowUp 한 문(pending 한 번만).
const { Op } = require('sequelize');
const { sequelize } = require('../../config/database');
const { VideoProject, SocialAccount, SocialPost, MarketingVideo } = require('../../models');
const VT = require('./videoTransition');
const FC = require('./featureCatalog');
const remake = require('./remake');
const ST = require('../social/socialTransition');
const media = require('../social/socialMedia');
const tokens = require('../social/socialTokens');
const { request, scrub } = require('../social/socialHttp');
const { HOSTS } = require('../social/socialProviders');
const { guideUrlFor } = require('../social/channels');
const { toHashtags, fitWithTags } = require('../social/hashtags');
const { signal, notifyAdmins } = require('../social/socialNotify');
const { videoSignal } = require('./videoSignal');

const SITE = 'https://planq.kr';
const MAX_ITEMS = 40;
const GIVE_UP_MS = 24 * 3600_000;

class UploadError extends Error { constructor(code, status = 409) { super(code); this.code = code; this.status = status; } }

// 설명 «첫 링크» 줄 머리말 — 시청자가 그 기능 도움말로 가는 길(docs/SNS_MARKETING_STRATEGY.md §3.8-1 · F5 S1)
const GUIDE_LINE = '사용법 자세히 보기:';
/**
 * 유튜브 설명 — 메타 설명(끝 줄 planq.kr) + 빈 줄 + 해시태그 3개. 5,000바이트 안으로(해시태그 → 본문 끝 순으로 버림 · 링크는 남김).
 *   featureKey 가 기능 목록에 있으면 첫 줄(시청자의 문제) 바로 아래에 그 기능 도움말 + utm(youtube/video) 줄을 넣는다 — 설명의 첫 링크.
 *   승인 순간 media.yt 에 찍히므로 이미 줄 선·올라간 영상은 바뀌지 않는다(그 편들은 S6 videos.update 로 한 번).
 */
function ytDescription(meta, featureKey = null) {
  const d = String((meta && meta.description) || '').trim();
  const lines = d.split('\n');
  const hasSite = lines.length && lines[lines.length - 1].trim() === SITE;
  let body = hasSite ? lines.slice(0, -1).join('\n').trim() : d;
  const guide = featureKey ? guideUrlFor(featureKey, 'youtube', { medium: 'video' }) : null;
  if (guide && !body.includes(guide)) {
    const bl = body ? body.split('\n') : [];
    body = (bl.length ? [bl[0], '', `${GUIDE_LINE} ${guide}`, ...(bl.length > 1 ? ['', ...bl.slice(1)] : [])] : [`${GUIDE_LINE} ${guide}`]).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  return fitWithTags({ body, link: hasSite ? SITE : null, tags: toHashtags(meta && meta.tags).slice(0, 3), max: 5000, bytes: true });
}

/** 유튜브 태그 — 메타 태그 그대로, 합 500자를 넘으면 뒤에서 버린다 */
function ytTags(tags) {
  const out = (Array.isArray(tags) ? tags : []).map((t) => String(t || '').trim()).filter(Boolean);
  while (out.length && out.join(',').length > 500) out.pop();
  return out;
}

/** 승인된 판의 그 종류 완성본(쇼츠 = 세로 · 설명 = 가로) */
const aspectOf = (p) => (p.variant === 'short' ? 'portrait' : 'landscape');

/** §2.3 1번 검사 — 상태·파일·메타. 문제 코드 또는 null */
async function uploadProblem(p, t) {
  if (p.status !== 'awaiting_link') return `status_${p.status}`;
  const file = p.approved_version_id ? await media.fileFor({ kind: 'video', media: { version_id: p.approved_version_id, aspect: aspectOf(p), video_project_id: p.id } }, { type: 'video' }) : null;
  if (!file) return 'file_missing';
  const meta = p.youtube_meta || {};
  if (!String(meta.title || '').trim() || !String(meta.description || '').trim()) return 'meta_missing';
  // 교체판(§22-D) — 바꿀 옛 영상이 내려갔거나 그 영상의 SNS 게시물이 아직 안 나갔으면 올리지 않는다(올린 뒤 못 바꾸면 채널에 영상만 남는다)
  const rep = await remake.replacement(p, { t });
  return rep ? rep.problem : null;
}

/** [다시 보내기](requeueFailed) 가 부른다 — 트랜잭션 안에서 요청을 다시 본다 */
async function uploadProblemFor(projectId, t) {
  const p = await VideoProject.findByPk(projectId, { transaction: t });
  return p ? uploadProblem(p, t) : 'not_found';
}

// 유튜브는 ko 자리만(SNS_LANG_CAROUSEL §2.1 — Irene 결정 1 의 A · channels.js youtube langs ['ko'])
async function youtubeAccount(lang = 'ko') {
  const accs = await SocialAccount.findAll({ where: { provider: 'youtube', lang, status: 'active' }, attributes: ['id', 'display_name', 'external_id'] });
  if (!accs.length) throw new UploadError('youtube_not_connected');
  if (accs.length > 1) throw new UploadError('youtube_many_accounts');
  return accs[0];
}

/** §2.3 3번 — 그 요청의 최신 유튜브 게시물이 막는가. {error, external_url?} | null */
async function existingBlock(projectId, t) {
  const prev = await SocialPost.findOne({ where: { video_project_id: projectId, provider: 'youtube' }, order: [['angle', 'DESC']], transaction: t, ...(t ? { lock: t.LOCK.UPDATE } : {}) });
  if (!prev) return null;
  if (['draft', 'approved', 'scheduled', 'sending'].includes(prev.status)) return { error: 'already_queued', post_id: prev.id };
  if (prev.status === 'sent') return { error: 'already_uploaded', post_id: prev.id, external_url: prev.external_url || (prev.external_post_id ? `https://www.youtube.com/watch?v=${prev.external_post_id}` : null) };
  if (prev.status === 'failed') return { error: 'use_retry', post_id: prev.id };
  return null;
}

/** 일괄 순서 — 기능 목록 순서로 한 기능의 설명 → 쇼츠, 기능 없는 것은 뒤에(id 순) */
function orderKey(p) {
  const fi = FC.FEATURES.findIndex((f) => f.key === p.feature_key);
  return [fi < 0 ? 9999 : fi, p.variant === 'short' ? 1 : 0, p.id];
}
const cmp = (a, b) => { const x = orderKey(a); const y = orderKey(b); for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };

/**
 * POST /api/admin/videos/youtube-upload — dry 는 세기만(확인 창: 채널 이름 · N편 · 하루 6편 → 마지막 날 · 줄별 거절 사유).
 * @returns {{channel, privacy, count, daily_quota, last_date, ready, rows:[{project_id, title, variant, ok, error?, external_url?, post_id?}]}}
 */
async function uploadProjects({ project_ids, privacy }, userId, { dry = false } = {}) {
  const ids = [...new Set((Array.isArray(project_ids) ? project_ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, MAX_ITEMS);
  if (!ids.length) throw new UploadError('no_items', 400);
  const priv = privacy === 'unlisted' ? 'unlisted' : (privacy === undefined || privacy === null || privacy === 'public' ? 'public' : null);
  if (!priv) throw new UploadError('bad_privacy', 400);
  const acc = await youtubeAccount('ko');
  const found = await VideoProject.findAll({ where: { id: ids } });
  const rows = [];
  for (const id of ids) if (!found.some((p) => p.id === id)) rows.push({ project_id: id, ok: false, error: 'not_found' });
  const ordered = [...found].sort(cmp);
  const okIds = [];
  const replaces = await remake.replacesOf(ordered);
  for (const p of ordered) {
    const base = { project_id: p.id, title: p.title, variant: p.variant || null, feature_key: p.feature_key || null, ...(replaces[p.id] ? { replaces: replaces[p.id] } : {}) };
    const why = await uploadProblem(p);
    if (why) { rows.push({ ...base, ok: false, error: why }); continue; }
    const block = await existingBlock(p.id);
    if (block) { rows.push({ ...base, ok: false, ...block }); continue; }
    rows.push({ ...base, ok: true });
    okIds.push(p.id);
  }
  const { lastDateFor } = require('../social/socialBackfill');
  const { getSettings } = require('../social/socialSettings');
  const eta = await lastDateFor('youtube', okIds.length, new Date(), 'ko');
  const head = { channel: { account_id: acc.id, display_name: acc.display_name || acc.external_id }, privacy: priv, daily_quota: eta.daily_quota, last_date: eta.last_date, ready: require('../social/socialSettings').readyOf((await getSettings()).ready, 'youtube', 'ko') };
  if (dry) return { ...head, count: okIds.length, rows };

  // 실제 줄 세우기 — 한 편씩 트랜잭션(한 줄 실패가 나머지를 막지 않는다) · 요청 잠금 안에서 같은 검사를 다시
  const now = new Date();
  const out = [];
  for (const r of rows) {
    if (!r.ok) { out.push(r); continue; }
    try {
      const post = await sequelize.transaction(async (t) => {
        const p = await VT.lockProject(r.project_id, t);
        const why = await uploadProblem(p, t);
        if (why) throw new UploadError(why);
        const block = await existingBlock(p.id, t);
        if (block) throw Object.assign(new UploadError(block.error), { extra: block });
        // 교체판은 옛 영상의 유튜브 게시물과 같은 marketing_video_id 를 갖게 된다 — UNIQUE(marketing_video_id, provider, lang, angle) 에 걸리지 않게 이어 센다(§22)
        const rep = await remake.replacement(p, { t });
        const mine = { video_project_id: p.id };
        const maxAngle = (await SocialPost.max('angle', { where: { provider: 'youtube', ...(rep && rep.mv ? { [Op.or]: [mine, { marketing_video_id: rep.mv.id }] } : mine) }, transaction: t })) || 0;
        const meta = p.youtube_meta || {};
        return ST.createYoutubeUpload({
          video_project_id: p.id, account_id: acc.id, angle: maxAngle + 1, approved_at: now,
          body: ytDescription(meta, p.feature_key), link_url: null, marketing_video_id: null, article_id: null,
          media: { aspect: aspectOf(p), video_project_id: p.id, version_id: p.approved_version_id, yt: { title: String(meta.title).trim(), tags: ytTags(meta.tags), privacy: priv, publish_state: 'pending' } },
        }, userId, t);
      });
      out.push({ ...r, post_id: post.id });
    } catch (e) {
      // 같은 요청을 두 번 줄 세우려는 경합은 UNIQUE(video_project_id, provider, angle)가 막는다
      if (!e.code && e.name !== 'SequelizeUniqueConstraintError') throw e;
      out.push({ ...r, ok: false, error: e.code || 'already_queued', ...(e.extra || {}) });
    }
  }
  const queued = out.filter((x) => x.ok).length;
  if (queued) signal({ youtube_upload: queued });
  return { ...head, count: queued, rows: out };
}

// ── 올린 뒤 — 공개 확인 → 자동 발행 (§2.5) ─────────────────────────────────

const pendingWhere = () => ({
  provider: 'youtube', status: 'sent', external_post_id: { [Op.ne]: null },
  [Op.and]: [sequelize.where(sequelize.literal("JSON_UNQUOTE(JSON_EXTRACT(`media`, '$.yt.publish_state'))"), 'pending')],
});

async function note(post, state, message, alert) {
  const changed = await ST.noteFollowUp(post.id, state, message);
  if (changed && alert) await notifyAdmins(alert.title, alert.body);
  if (changed) signal({ post_id: post.id, video_project_id: post.video_project_id });
  return changed;
}

/** 한 줄 */
async function followOne(post, { seo, now }) {
  const m = post.media || {};
  const want = (m.yt && m.yt.privacy) || 'public';
  const proj = await VideoProject.findByPk(post.video_project_id, { attributes: ['id', 'title', 'status'] });
  if (!proj || proj.status !== 'awaiting_link') { await note(post, 'done', `project_${proj ? proj.status : 'missing'}`); return 'done'; }
  const name = `«${String((m.yt && m.yt.title) || proj.title).slice(0, 80)}»`;
  const account = post.account_id ? await SocialAccount.findByPk(post.account_id) : null;
  if (!account || account.status !== 'active') return 'waiting';
  let item;
  try {
    const token = await tokens.freshAccessToken(account);
    const r = await request('GET', `${HOSTS.gApi}/youtube/v3/videos`, { query: { part: 'status,processingDetails', id: post.external_post_id }, headers: { Authorization: `Bearer ${token}` }, step: 'yt_status' });
    item = r.body && Array.isArray(r.body.items) ? r.body.items[0] : null;
  } catch (e) {
    if (e.tokenInvalid) {
      await tokens.markTokenInvalid(account, e.message);
      await notifyAdmins('[SNS] youtube 연결이 끊겼습니다', `${account.display_name || account.external_id} 계정의 토큰이 만료·철회됐습니다. SNS 발송 화면에서 다시 연결해 주세요.`);
    }
    console.warn('[youtube-follow]', post.id, scrub(e.message));
    return 'waiting';
  }
  const st = (item && item.status) || {};
  if (!item || ['rejected', 'failed', 'deleted'].includes(st.uploadStatus)) {
    const why = st.rejectionReason || st.failureReason || (item ? st.uploadStatus : 'not_found');
    await note(post, 'rejected', why, { title: '[SNS] 유튜브가 영상을 받지 않았습니다', body: `${name} — ${why}. 영상 공방에서 확인해 주세요(자동 발행 안 함).` });
    return 'rejected';
  }
  if (st.uploadStatus === 'processed' && st.privacyStatus === want) {
    const MV = require('./marketingVideo');
    try {
      const r = await MV.publishOne({ project_id: proj.id, youtube_video_id: post.external_post_id }, post.approved_by);
      await ST.noteFollowUp(post.id, 'done', `published:${r.marketing_video_id}`, { patch: { marketing_video_id: r.marketing_video_id } });
      if (seo) setImmediate(() => { require('../seoArtifacts').generateSeoArtifacts({ log: console }).catch((e) => console.error('[video] seo', e.message)); });
      videoSignal({ id: proj.id, status: 'published' });
      signal({ post_id: post.id, video_project_id: proj.id, marketing_video_id: r.marketing_video_id });
      return 'published';
    } catch (e) {
      const code = e.code || 'failed';
      if (/^status_/.test(code)) { await note(post, 'done', code); return 'done'; }
      await note(post, 'publish_failed', code, { title: '[SNS] 유튜브 영상 자동 발행 실패', body: `${name} — ${code}. 영상 공방에서 [이 주소로 발행] 을 눌러 주세요.` });
      return 'publish_failed';
    }
  }
  if (st.privacyStatus === 'private' && want !== 'private') {
    await note(post, 'locked_private', 'privacy_private', { title: '[SNS] 유튜브가 영상을 비공개로 잠갔습니다', body: `${name} — 유튜브 스튜디오에서 공개로 바꾼 뒤 영상 공방에서 [이 주소로 발행] 을 눌러 주세요.` });
    return 'locked_private';
  }
  if (post.sent_at && now.getTime() - new Date(post.sent_at).getTime() > GIVE_UP_MS) {
    await note(post, 'gave_up', `upload_${st.uploadStatus || 'unknown'}`, { title: '[SNS] 유튜브 처리가 24시간 넘게 안 끝났습니다', body: `${name} — 유튜브 스튜디오에서 상태를 확인한 뒤 영상 공방에서 [이 주소로 발행] 을 눌러 주세요.` });
    return 'gave_up';
  }
  return 'waiting';
}

/** socialSender.tick 끝에서 한 번(running 가드 안). seo=false 는 시험 하니스만. */
async function followUp({ seo = true, now = new Date() } = {}) {
  const rows = await SocialPost.findAll({ where: pendingWhere(), order: [['id', 'ASC']], limit: 50 });
  const res = { seen: rows.length };
  for (const post of rows) {
    const k = await followOne(post, { seo, now }).catch((e) => { console.warn('[youtube-follow]', post.id, scrub(e.message)); return 'error'; });
    res[k] = (res[k] || 0) + 1;
  }
  return res;
}

module.exports = { uploadProjects, uploadProblem, uploadProblemFor, followUp, ytDescription, ytTags, UploadError, pendingWhere };
