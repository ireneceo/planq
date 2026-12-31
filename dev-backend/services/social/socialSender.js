// SNS 자동 발송 — cron 한 바퀴 · 시험 1건 보내기 (docs/SNS_PUBLISH_DESIGN.md §2~4 · DEMO_VIDEO_DESIGN §21.4 · §21.8 차단 3·4).
//   켜짐: .env SOCIAL_PUBLISH_ENABLED=1 일 때만(server.js 가 그때만 타이머를 건다 · tick 도 다시 본다).
//   대기열 술어(차단 3) — 예약 시각 없음. 계정마다:
//     그 자리(provider × 계정 lang)가 «자동 발송 준비됨»(socialSettings.ready[provider][lang]) ∧ 계정 active ∧ 그 계정 sending 0 ∧ 오늘(KST) 시도 수 < 하루 몫
//     → 가장 오래 승인된 approved 1건을 socialTransition.claimForSend(조건부 UPDATE 1행)로 점유.
//   점유는 GET_LOCK('social_send') 안에서 직렬(겹친 tick·시험 보내기가 같은 계정을 두 번 집지 않게), 보내기는 잠금 밖(영상은 몇 분 걸린다).
//   보내기 직전 재검사 — 아니면 failed+사유 · 파일만 없으면 approved 로 되돌림(releaseClaim).
//   sending 시한: 영상 30분 · 그 밖 10분(마지막 진행 신호 기준) → failed «result_unknown».
//   실패 분류(docs/SNS_AUTOPILOT_DESIGN.md §3 · socialRetry.classify): retry(밖에 아무것도 안 생김 · 3번까지 approved 로 되돌려 next_attempt_at 뒤 다시) ·
//     final(failed + 알림) · unknown(failed «result_unknown: …» + 알림 — 사람이 채널에서 확인). 실패 뒤 연속 3건이면 채널 자동 꺼짐(socialAutoOff).
//   하루 몫: 채널에 dailyQuota 가 있으면 그것(유튜브 6) · 아니면 설정값. 유튜브 올린 뒤 공개 확인 → 자동 발행은 tick 끝에서 youtubeUpload.followUp.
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
const retry = require('./socialRetry');
const { channelOf } = require('./channels');
const { signal, notifyAdmins } = require('./socialNotify');
const { checkAutoOff } = require('./socialAutoOff');
const { buildCardMedia, publishWithFallback } = require('./socialCarousel');
const socialReply = require('./socialReply');
const cadence = require('./socialCadence');
const scene = require('./socialScene');
// 상황판 공급분의 관문(후보 거르기·자리 시각 고리) — 리듬이 쓰기 전에 한 번 설치(SNS_MARKETING_STRATEGY F3·D5)
require('../content/supplyGate').install();

const LOCK = 'social_send';
const STALE_VIDEO_MS = 30 * 60_000;
const STALE_OTHER_MS = 10 * 60_000;
const FILE_MISSING = 'file_missing';

function kstMidnight(now = new Date()) {
  const k = new Date(now.getTime() + 9 * 3600_000);
  return new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - 9 * 3600_000);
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
async function nextCandidate(account, quota, singleOfProvider, t, now = new Date(), cs = null) {
  const busy = await SocialPost.count({ where: { account_id: account.id, status: 'sending' }, transaction: t });
  if (busy) return { why: 'sending' };
  const today = await SocialPost.count({ where: { account_id: account.id, sending_at: { [Op.gte]: kstMidnight(now) }, status: ['sending', 'sent', 'failed'] }, transaction: t });
  if (today >= quota) return { why: 'quota' };
  // 리듬(SNS_MARKETING_STRATEGY F5) — 켜진 SNS 자리는 계정당 주 상한(KST 월~일 · sending_at)
  const cadenceOn = !!(cs && cs.cadence.enabled && cadence.isCadenceProvider(account.provider));
  if (cadenceOn && (await cadence.weekUsed(account.provider, account.lang || 'ko', now, t)) >= cs.weekly_cap.per_account) return { why: 'week_cap' };
  const ownership = singleOfProvider ? { [Op.or]: [{ account_id: account.id }, { account_id: null }] } : { account_id: account.id };
  const post = await SocialPost.findOne({
    where: {
      // 언어 자리 — 계정의 언어와 같은 게시물만(SNS_LANG_CAROUSEL §2.4 · 점유 claimForSend 도 lang 조건)
      status: 'approved', provider: account.provider, lang: account.lang || 'ko',
      [Op.and]: [
        ownership,
        // 파일이 없어 되돌린 것은 1시간 쉰다(매 바퀴 같은 것만 붙잡지 않게) — NULL 안전하게 OR 로
        { [Op.or]: [{ error_message: null }, { error_message: { [Op.ne]: FILE_MISSING } }, { updated_at: { [Op.lte]: new Date(now.getTime() - 3600_000) } }] },
        // 자동 재시도 예약 — 그 시각 전에는 집지 않는다(SNS_AUTOPILOT §3.3)
        { [Op.or]: [{ next_attempt_at: null }, { next_attempt_at: { [Op.lte]: now } }] },
        // 보류(상황판 공급 · 민감 주제 · [이번엔 빼기])는 집지 않는다 — 사람이 풀면 NULL
        { supply_hold: null },
        // 발송 조건 한 곳 — 리듬 켜진 자리는 자리 시각이 된 것만(6시간 넘게 놓친 첫 시도는 안 보낸다) · 꺼지면 {}
        cadence.sendableWhere(account, now, cs),
        // 영상은 유튜브에만 자동으로(D150) — 리듬·재시도와 무관하게 여기서 막는다. 사람이 누르는 시험 보내기만 남는다
        account.provider === 'youtube' ? {} : { kind: { [Op.ne]: 'video' } },
        // 스레드 장면 글 — 순서·관문이 맞는 그 1건만(리듬이 꺼져도 막힌다)
        await scene.sendWhere(account, now, cs, t),
      ],
    },
    order: cadenceOn ? [['scheduled_at', 'ASC'], ['id', 'ASC']] : [['approved_at', 'ASC'], ['id', 'ASC']], transaction: t,
  });
  return post ? { post } : { why: 'empty' };
}

/** 잠금 안에서 점유 — onlyAccountId·postId 가 있으면 시험 보내기(준비됨 스위치·하루 몫을 보지 않는다, sending 0 은 본다) */
async function claimRound({ onlyAccountId = null, postId = null, userId = null, now = null } = {}) {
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
        const p = await T.claimForSend(postId, a.id, { by: 'test', userId }, t, a.lang || 'ko');
        if (!p) return { claimed, why: 'not_claimable' };
        claimed.push({ post: p, account: a });
        return { claimed };
      }
      const s = await settings.getSettings();
      const cs = await require('../content/contentSettings').get();
      const at = now || new Date();
      for (const a of accounts) {
        const lang = a.lang || 'ko';
        if (!settings.readyOf(s.ready, a.provider, lang) || !a.getDataValue('access_token_enc')) continue;
        // «주인 없는 게시물도 집는다» = 그 자리(provider, lang)의 active 계정이 정확히 1개일 때
        const nActive = await SocialAccount.count({ where: { status: 'active', provider: a.provider, lang }, transaction: t });
        const ch = channelOf(a.provider);
        const c = await nextCandidate(a, (ch && ch.dailyQuota) || s.daily_quota, nActive === 1, t, at, cs);
        if (!c.post) continue;
        const p = await T.claimForSend(c.post.id, a.id, { by: 'cron', userId: null, now: at }, t, lang);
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
  if (account.provider !== post.provider || (account.lang || 'ko') !== (post.lang || 'ko')) return { fail: 'account_mismatch' };
  // 유튜브 올리기 — 요청이 아직 링크 대기 ∧ 승인한 판 그대로 ∧ 그 요청에 공개 영상 없음(SNS_AUTOPILOT §2.4)
  if (post.provider === 'youtube') {
    const m = post.media && !Array.isArray(post.media) ? post.media : {};
    const proj = post.video_project_id ? await VideoProject.findByPk(post.video_project_id, { attributes: ['id', 'status', 'approved_version_id'] }) : null;
    if (!proj || proj.status !== 'awaiting_link' || Number(proj.approved_version_id) !== Number(m.version_id)) return { fail: 'video_state_changed' };
    const { publishedWhere } = require('../video/marketingVideo');
    if (await MarketingVideo.findOne({ where: publishedWhere({ video_project_id: proj.id }), attributes: ['id'] })) return { fail: 'video_state_changed' };
    // 교체판 — 줄 서 있는 사이 옛 영상이 내려갔으면 올리지 않는다(§22)
    const rep = await require('../video/remake').replacement(await VideoProject.findByPk(proj.id));
    if (rep && rep.problem) return { fail: rep.problem };
    if (!(await media.fileFor(post, { type: 'video' }))) return { release: FILE_MISSING };
    return { ok: true, title: (m.yt && m.yt.title) || null };
  }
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
  // 장면 글 — 원문 글이 없다. 파일과 글자까지 같을 때만 나간다
  if (scene.isScene(post)) return scene.matchesFile(post) ? { ok: true, title: post.supply_ref } : { fail: 'scene_changed' };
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
  // 카드 — 여러 장(순번 본) + 대체용 1장(순번 없는 본) 또는 1장(순번 없는 본) · socialCarousel (SNS_LANG_CAROUSEL §3.2)
  if (post.kind === 'image' || post.kind === 'carousel') return buildCardMedia(post, adapter);
  return { type: 'text' };
}

/** 실패 한 건 뒤처리 — 분류(socialRetry)대로 재시도 예약 · failed + 알림 · 연속 실패 자동 꺼짐 */
async function onSendError(e, post, account, adapter, title) {
  if (e && e.tokenInvalid) {
    await tokens.markTokenInvalid(account, e.message);
    await notifyAdmins(`[SNS] ${account.provider} 연결이 끊겼습니다`, `${account.display_name || account.external_id} 계정의 토큰이 만료·철회됐습니다. SNS 발송 화면에서 다시 연결해 주세요.`);
  }
  const why = scrub(`${e && e.step ? `${e.step}: ` : ''}${(e && e.message) || 'error'}`);
  const kind = retry.classify(e, adapter);
  const cur = await SocialPost.findByPk(post.id, { attributes: ['id', 'attempt_count'] });
  const attempts = (cur && cur.attempt_count) || 0;
  if (kind === 'retry' && attempts < retry.MAX_ATTEMPTS) {
    return T.releaseForRetry(post.id, why, retry.nextAttemptAt(attempts, e), (e && e.status) || null);
  }
  const msg = kind === 'retry' ? `retry_exhausted: ${why}` : (kind === 'unknown' ? `result_unknown: ${why}` : why);
  const done = await T.markFailed(post.id, msg, e && e.status ? e.status : null);
  const name = `${post.provider}${title ? ` «${String(title).slice(0, 80)}»` : ''}`;
  if (kind === 'unknown') await notifyAdmins('[SNS] 결과 확인 안 된 게시물 1건', `${name} — 보내는 중에 응답을 확인하지 못했습니다(${why.slice(0, 160)}). 채널에서 실제로 올라갔는지 확인한 뒤 [올라가 있음] 또는 [다시 보내기]를 눌러 주세요.`);
  else if (!(e && e.tokenInvalid)) await notifyAdmins(`[SNS] 게시 실패 — ${post.provider}`, `${name} — ${msg.slice(0, 200)}`);
  await checkAutoOff(account).catch(() => false);
  return done;
}

/** 재검사·준비 단계 실패 — 밖에 아무것도 안 나갔다(사람 몫 · 재시도 안 함) */
async function failNow(post, account, reason) {
  const done = await T.markFailed(post.id, reason);
  await notifyAdmins(`[SNS] 게시 실패 — ${post.provider}`, `${post.provider} 게시물 #${post.id} — ${reason}`);
  await checkAutoOff(account).catch(() => false);
  return done;
}

/** 점유된 게시물 1건 보내기 — 끝 상태의 게시물을 돌려준다 */
async function sendClaimed(post, account, opts = {}) {
  const adapter = adapters[post.provider];
  let title = null;
  let sent = null;
  try {
    if (!adapter) return await failNow(post, account, 'no_adapter');
    const rc = await recheck(post, account);
    if (rc.release) return await T.releaseClaim(post.id, rc.release);
    if (rc.fail) return await failNow(post, account, rc.fail);
    title = rc.title;
    const m = await buildMedia(post, adapter);
    if (m.release) return await T.releaseClaim(post.id, m.release);
    if (m.fail) return await failNow(post, account, m.fail);
    const accessToken = await tokens.freshAccessToken(account);
    const { r, mediaCount } = await publishWithFallback(adapter, {
      account, post, media: m, accessToken, title: rc.title, opts: opts.adapter || {},
      onProgress: async (p) => { await T.heartbeat(post.id, { containerId: p && p.container_id, step: p && p.step }); },
    });
    sent = await T.markSent(post.id, r, { mediaCount: m.type === 'text' ? null : mediaCount });
  } catch (e) {
    try { return await onSendError(e, post, account, adapter, title); } catch { return null; }
  } finally { signal({ post_id: post.id, article_id: post.article_id, marketing_video_id: post.marketing_video_id, video_project_id: post.video_project_id || null }); }
  // 첫 답글(링크) — 본문과 다른 외부 발송. 실패해도 본문은 sent 그대로(§3.5)
  if (sent && sent.reply_state === 'pending') {
    try { await socialReply.run(sent, account, opts); } catch { /* followUp 이 다시 본다 */ }
    return SocialPost.findByPk(post.id);
  }
  return sent;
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
    // 리듬(SNS_MARKETING_STRATEGY §3.6) — 놓친 자리 비우기 · 시각이 된 자리 처리 · 앞으로 14일 자리 넣기. 꺼져 있으면 아무것도 안 한다
    const rhythm = await cadence.tick(opts.now || new Date()).catch((e) => ({ error: scrub(e.message) }));
    const { claimed, why } = await claimRound({ now: opts.now || null });
    const results = [];
    for (const { post, account } of claimed) {
      const done = await sendClaimed(post, account, opts);
      results.push({ id: post.id, provider: post.provider, status: done ? done.status : 'unknown' });
    }
    // 유튜브 올린 뒤 — 공개 확인 → 자동 발행(SNS_AUTOPILOT §2.5). running 가드 안에서 한 번.
    const follow = await require('../video/youtubeUpload').followUp(opts.followUp || {}).catch((e) => ({ error: scrub(e.message) }));
    // 남은 첫 답글(SNS_LANG_CAROUSEL §3.5) — 본문과 따로, 실패해도 자동 꺼짐·하루 몫에 안 센다
    const replies = await socialReply.followUp(new Date(), opts).catch((e) => ({ error: scrub(e.message) }));
    // 스레드 글 반응 숫자(6시간마다) — 발송과 무관, 실패해도 아무것도 바꾸지 않는다
    const metrics = await require('./socialMetrics').collectIfDue().catch((e) => ({ error: scrub(e.message) }));
    return { stale, rhythm, metrics, claimed: claimed.length, why: why || null, results, follow, replies };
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
  if (scene.isScene(post)) return { ok: false, reason: 'scene_auto' };   // 순서·관문을 건너뛰는 길을 두지 않는다
  if (post.provider !== account.provider) return { ok: false, reason: 'provider_mismatch' };
  if ((post.lang || 'ko') !== (account.lang || 'ko')) return { ok: false, reason: 'lang_mismatch' };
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
  timer = setInterval(() => { tick().then((r) => { if (r && (r.claimed || r.stale || (r.follow && r.follow.seen))) console.log('[social-send]', JSON.stringify(r)); }).catch((e) => console.warn('[social-send]', scrub(e.message))); }, intervalMs);
  if (timer.unref) timer.unref();
  return true;
}

module.exports = { tick, testSend, sendClaimed, claimRound, recheck, sweepStale, kstMidnight, initSocialSendCron, nextCandidate };
