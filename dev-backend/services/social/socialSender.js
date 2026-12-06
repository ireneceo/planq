// SNS 자동 발송 — cron 한 바퀴 · 시험 1건 보내기 (docs/SNS_PUBLISH_DESIGN.md §2~4 · DEMO_VIDEO_DESIGN §21.4 · §21.8 차단 3·4).
//   켜짐: .env SOCIAL_PUBLISH_ENABLED=1 일 때만(server.js 가 그때만 타이머를 건다 · tick 도 다시 본다).
//   대기열 술어(차단 3) — 예약 시각 없음. 계정마다:
//     그 provider 가 «자동 발송 준비됨»(socialSettings.ready) ∧ 계정 active ∧ 그 계정 sending 0 ∧ 오늘(KST) 시도 수 < 하루 몫
//     → 가장 오래 승인된 approved 1건을 socialTransition.claimForSend(조건부 UPDATE 1행)로 점유.
//   점유는 GET_LOCK('social_send') 안에서 직렬(겹친 tick·시험 보내기가 같은 계정을 두 번 집지 않게), 보내기는 잠금 밖(영상은 몇 분 걸린다).
//   보내기 직전 재검사 — 아니면 failed+사유 · 파일만 없으면 approved 로 되돌림(releaseClaim).
//   sending 시한: 영상 30분 · 그 밖 10분(마지막 진행 신호 기준) → failed «result_unknown». 자동 재시도 없음.
//   cronalive-exempt: 플랫폼 마케팅 도구 — business_id 없는 표(social_*)만 고른다. 워크스페이스 행을 다루지 않는다.
const { Op } = require('sequelize');
const { sequelize } = require('../../config/database');
const { SocialAccount, SocialPost, HelpArticle, VideoProject, MarketingVideo } = require('../../models');
const { BLOG_WHERE } = require('../publicContent');
const T = require('./socialTransition');
const settings = require('./socialSettings');
const tokens = require('./socialTokens');
const media = require('./socialMedia');
const adapters = require('./adapters');
const { scrub } = require('./socialHttp');

const LOCK = 'social_send';
const STALE_VIDEO_MS = 30 * 60_000;
const STALE_OTHER_MS = 10 * 60_000;
const FILE_MISSING = 'file_missing';

function kstMidnight(now = new Date()) {
  const k = new Date(now.getTime() + 9 * 3600_000);
  return new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - 9 * 3600_000);
}

function signal(payload) {
  try {
    const io = global.__planqIo;
    if (!io) return;
    require('../../models').User.findAll({ where: { platform_role: 'platform_admin', status: 'active' }, attributes: ['id'] })
      .then((admins) => { for (const a of admins) io.to(`user:${a.id}`).emit('social:changed', payload); }).catch(() => {});
  } catch { /* 신호 실패는 무시 */ }
}

async function notifyAdmins(title, body) {
  try {
    const { notifyPlatformAdmins } = require('../platformNotify');
    await notifyPlatformAdmins({ eventKind: 'system', title, body, link: '/admin/social', ctaLabel: 'SNS 발송 열기' });
  } catch { /* 알림 실패가 발송 판정을 바꾸지 않는다 */ }
}

/** 시한 넘긴 sending → failed result_unknown */
async function sweepStale(now = new Date()) {
  const rows = await SocialPost.findAll({ where: { status: 'sending' }, attributes: ['id', 'kind', 'sending_at', 'heartbeat_at'] });
  let n = 0;
  for (const p of rows) {
    const last = Math.max(new Date(p.heartbeat_at || 0).getTime(), new Date(p.sending_at || 0).getTime());
    if (now.getTime() - last > (p.kind === 'video' ? STALE_VIDEO_MS : STALE_OTHER_MS)) {
      if (await T.failStale(p.id)) { n += 1; signal({ post_id: p.id }); }
    }
  }
  if (n) await notifyAdmins(`[SNS] 결과 확인 안 된 게시물 ${n}건`, '보내는 중에 멈춘 게시물이 있습니다. 채널에서 실제로 올라갔는지 확인한 뒤 다시 보내 주세요.');
  return n;
}

/** 계정 하나의 다음 후보(점유 안 함) — 잠금 안에서 부른다 */
async function nextCandidate(account, quota, singleOfProvider, t, now = new Date()) {
  const busy = await SocialPost.count({ where: { account_id: account.id, status: 'sending' }, transaction: t });
  if (busy) return { why: 'sending' };
  const today = await SocialPost.count({ where: { account_id: account.id, sending_at: { [Op.gte]: kstMidnight(now) }, status: ['sending', 'sent', 'failed'] }, transaction: t });
  if (today >= quota) return { why: 'quota' };
  const ownership = singleOfProvider ? { [Op.or]: [{ account_id: account.id }, { account_id: null }] } : { account_id: account.id };
  const post = await SocialPost.findOne({
    where: {
      status: 'approved', provider: account.provider,
      [Op.and]: [
        ownership,
        // 파일이 없어 되돌린 것은 1시간 쉰다(매 바퀴 같은 것만 붙잡지 않게) — NULL 안전하게 OR 로
        { [Op.or]: [{ error_message: null }, { error_message: { [Op.ne]: FILE_MISSING } }, { updated_at: { [Op.lte]: new Date(now.getTime() - 3600_000) } }] },
      ],
    },
    order: [['approved_at', 'ASC'], ['id', 'ASC']], transaction: t,
  });
  return post ? { post } : { why: 'empty' };
}

/** 잠금 안에서 점유 — onlyAccountId·postId 가 있으면 시험 보내기(준비됨 스위치·하루 몫을 보지 않는다, sending 0 은 본다) */
async function claimRound({ onlyAccountId = null, postId = null, userId = null } = {}) {
  return sequelize.transaction(async (t) => {
    const [[row]] = await sequelize.query(`SELECT GET_LOCK('${LOCK}', 5) AS got`, { transaction: t });
    if (!row || Number(row.got) !== 1) return { claimed: [], why: 'locked' };
    try {
      const claimed = [];
      const accounts = await SocialAccount.findAll({ where: { status: 'active', provider: Object.keys(adapters), ...(onlyAccountId ? { id: onlyAccountId } : {}) }, order: [['id', 'ASC']], transaction: t });
      if (onlyAccountId) {
        const a = accounts[0];
        if (!a || !a.getDataValue('access_token_enc')) return { claimed, why: 'account_inactive' };
        const busy = await SocialPost.count({ where: { account_id: a.id, status: 'sending' }, transaction: t });
        if (busy) return { claimed, why: 'sending' };
        const p = await T.claimForSend(postId, a.id, { by: 'test', userId }, t);
        if (!p) return { claimed, why: 'not_claimable' };
        claimed.push({ post: p, account: a });
        return { claimed };
      }
      const s = await settings.getSettings();
      for (const a of accounts) {
        if (!s.ready[a.provider] || !a.getDataValue('access_token_enc')) continue;
        const nActive = await SocialAccount.count({ where: { status: 'active', provider: a.provider }, transaction: t });
        const c = await nextCandidate(a, s.daily_quota, nActive === 1, t);
        if (!c.post) continue;
        const p = await T.claimForSend(c.post.id, a.id, { by: 'cron', userId: null }, t);
        if (p) claimed.push({ post: p, account: a });
      }
      return { claimed };
    } finally {
      await sequelize.query(`SELECT RELEASE_LOCK('${LOCK}')`, { transaction: t });
    }
  });
}

/** 보내기 직전 재검사 — {ok, title?} | {fail} | {release} */
async function recheck(post, account) {
  await account.reload();
  if (account.status !== 'active' || !account.getDataValue('access_token_enc')) return { fail: 'account_inactive' };
  if (account.provider !== post.provider) return { fail: 'account_mismatch' };
  if (post.kind === 'video') {
    const m = post.media && !Array.isArray(post.media) ? post.media : {};
    const proj = m.video_project_id ? await VideoProject.findByPk(Number(m.video_project_id), { attributes: ['id', 'status'] }) : null;
    if (!proj || proj.status !== 'published') return { fail: 'video_unpublished' };
    const { publishedWhere } = require('../video/marketingVideo');
    const mv = post.marketing_video_id ? await MarketingVideo.findOne({ where: publishedWhere({ id: post.marketing_video_id }) }) : null;
    if (!mv) return { fail: 'video_unpublished' };
    if (!m.approved_youtube_id || mv.youtube_video_id !== m.approved_youtube_id) return { fail: 'youtube_changed' };
    if (!(await media.fileFor(post, { type: 'video' }))) return { release: FILE_MISSING };
    return { ok: true, title: mv.title_ko };
  }
  const art = post.article_id ? await HelpArticle.findOne({ where: { ...BLOG_WHERE, id: post.article_id }, attributes: ['id', 'title_ko'] }) : null;
  if (!art) return { fail: 'article_unpublished' };
  return { ok: true, title: art.title_ko };
}

/** 어댑터에 넘길 미디어 — {type, url?, file?} 또는 {fail} */
async function buildMedia(post, adapter) {
  if (post.kind === 'video') {
    const file = await media.fileFor(post, { type: 'video' });
    if (adapter.needsFile) return { type: 'video', file };
    const issued = await media.issue(post, { type: 'video' });
    return issued ? { type: 'video', url: issued.url, file } : { release: FILE_MISSING };
  }
  if (post.kind === 'image' || post.kind === 'carousel') {
    // 카드 여러 장(carousel)이어도 지금은 첫 장 1장 — 캐러셀 게시는 아직 어댑터에 없다
    const fmt = adapter.imageFormat === 'jpg' ? 'jpg' : 'png';
    const file = await media.fileFor(post, { type: 'image', index: 0, fmt });
    if (!file) return { fail: fmt === 'jpg' ? 'jpg_missing' : 'media_missing' };
    if (adapter.needsFile) return { type: 'image', file };
    const issued = await media.issue(post, { type: 'image', index: 0, fmt });
    return issued ? { type: 'image', url: issued.url, file } : { fail: 'media_missing' };
  }
  return { type: 'text' };
}

/** 점유된 게시물 1건 보내기 — 끝 상태의 게시물을 돌려준다 */
async function sendClaimed(post, account, opts = {}) {
  const adapter = adapters[post.provider];
  try {
    if (!adapter) return await T.markFailed(post.id, 'no_adapter');
    const rc = await recheck(post, account);
    if (rc.release) return await T.releaseClaim(post.id, rc.release);
    if (rc.fail) return await T.markFailed(post.id, rc.fail);
    const m = await buildMedia(post, adapter);
    if (m.release) return await T.releaseClaim(post.id, m.release);
    if (m.fail) return await T.markFailed(post.id, m.fail);
    const accessToken = tokens.accessTokenOf(account);
    const r = await adapter.publish({
      account, post, media: m, accessToken, title: rc.title, opts: opts.adapter || {},
      onProgress: async (p) => { await T.heartbeat(post.id, { containerId: p && p.container_id, step: p && p.step }); },
    });
    return await T.markSent(post.id, r);
  } catch (e) {
    if (e.tokenInvalid) {
      await tokens.markTokenInvalid(account, e.message);
      await notifyAdmins(`[SNS] ${account.provider} 연결이 끊겼습니다`, `${account.display_name || account.external_id} 계정의 토큰이 만료·철회됐습니다. SNS 발송 화면에서 다시 연결해 주세요.`);
    }
    const msg = scrub(`${e.step ? `${e.step}: ` : ''}${e.message || 'error'}`);
    try { return await T.markFailed(post.id, msg, e.status || null); } catch { return null; }
  } finally { signal({ post_id: post.id, article_id: post.article_id, marketing_video_id: post.marketing_video_id }); }
}

let running = false;
let lastRefresh = 0;
/** cron 한 바퀴 */
async function tick(opts = {}) {
  if (!settings.publishEnabled()) return { skipped: 'disabled' };
  if (running) return { skipped: 'running' };
  running = true;
  try {
    const stale = await sweepStale();
    if (Date.now() - lastRefresh > 6 * 3600_000) {
      lastRefresh = Date.now();
      const r = await tokens.refreshExpiring().catch((e) => ({ error: e.message, expiring: [], failed: [] }));
      const warn = [...(r.expiring || []), ...(r.failed || [])];
      if (warn.length) await notifyAdmins('[SNS] 곧 만료되는 연결', `${warn.map((a) => `${a.provider} ${a.display_name || a.external_id}`).join(', ')} — 7일 안에 만료됩니다. 다시 연결해 주세요.`);
    }
    const { claimed, why } = await claimRound();
    const results = [];
    for (const { post, account } of claimed) {
      const done = await sendClaimed(post, account, opts);
      results.push({ id: post.id, provider: post.provider, status: done ? done.status : 'unknown' });
    }
    return { stale, claimed: claimed.length, why: why || null, results };
  } finally { running = false; }
}

/**
 * 시험 1건 보내기(관리자) — 관리자가 고른 approved 게시물 1건을 지금 그 계정으로. 준비됨 스위치·하루 몫은 보지 않는다.
 *   점유까지 동기로 확인하고, 실제 보내기는 뒤에서(영상은 몇 분) — 끝나면 social:changed 신호.
 */
async function testSend(accountId, postId, userId, opts = {}) {
  if (!settings.publishEnabled()) return { ok: false, reason: 'publish_disabled' };
  const account = await SocialAccount.findByPk(accountId);
  if (!account || account.status !== 'active') return { ok: false, reason: 'account_inactive' };
  const post = await SocialPost.findByPk(postId);
  if (!post) return { ok: false, reason: 'post_not_found' };
  if (post.provider !== account.provider) return { ok: false, reason: 'provider_mismatch' };
  if (post.status !== 'approved') return { ok: false, reason: `not_approved_${post.status}` };
  if (post.account_id && post.account_id !== account.id) return { ok: false, reason: 'other_account' };
  const { claimed, why } = await claimRound({ onlyAccountId: account.id, postId: post.id, userId });
  if (!claimed.length) return { ok: false, reason: why || 'not_claimable' };
  const job = sendClaimed(claimed[0].post, claimed[0].account, opts);
  if (opts.wait) return { ok: true, post: await job };
  job.catch(() => {});
  return { ok: true, post: claimed[0].post };
}

let timer = null;
function initSocialSendCron(intervalMs = 2 * 60_000) {
  if (!settings.publishEnabled() || timer) return false;
  timer = setInterval(() => { tick().then((r) => { if (r && (r.claimed || r.stale)) console.log('[social-send]', JSON.stringify(r)); }).catch((e) => console.warn('[social-send]', scrub(e.message))); }, intervalMs);
  if (timer.unref) timer.unref();
  return true;
}

module.exports = { tick, testSend, sendClaimed, claimRound, recheck, sweepStale, kstMidnight, initSocialSendCron };
