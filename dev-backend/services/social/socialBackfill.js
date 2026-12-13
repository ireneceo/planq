// 나중에 연결된 채널 — 쌓인 영상 게시물을 순서대로 내보내기 (docs/SNS_AUTOPILOT_DESIGN.md §5).
//   대상 술어 한 함수(targets): 그 채널의 «공개 중인 영상 ∧ 그 영상·채널의 최신 angle ∧ kind=video ∧ draft».
//   연결하는 순간 자동으로 내보내지 않는다 — 관리자가 확인 창(계정 이름·건수·마지막 날)을 보고 누른다(외부 발송 = 확인).
//   승인은 발행 의사 문(approveByPublishIntent) 그대로 — 본문 검사에 걸린 것은 draft 로 남기고 사유를 돌려준다.
//   하루 몫·마지막 날 계산(lastDateFor)은 유튜브 올리기 확인 창도 같이 쓴다.
//   언어 자리(SNS_LANG_CAROUSEL §2.1·§2.4): 영상 계열은 ko 전용(Irene 결정 1 = A) — 부르는 곳은 lang 'ko' 로 부른다. 수 세기·계정 찾기 모두 lang 조건.
const { Op } = require('sequelize');
const { SocialPost, SocialAccount, MarketingVideo } = require('../../models');
const T = require('./socialTransition');
const settings = require('./socialSettings');
const { channelOf } = require('./channels');
const { writeAudit } = require('../auditService');

class BackfillError extends Error { constructor(code, status = 409) { super(code); this.code = code; this.status = status; } }

// 시험 하니스만 — 대상 영상을 [확인용] 행으로 좁힌다(dev 의 다른 발행 영상 게시물을 건드리지 않게). 운영에서는 무시.
const testScope = (ids) => (process.env.NODE_ENV !== 'production' && Array.isArray(ids) ? { id: ids } : {});

/** 대상 게시물(게시물 id 순 = 발행 순) — [{post, mv}] */
async function targets(provider, { onlyMarketingVideoIds, lang = 'ko' } = {}) {
  const { publishedWhere } = require('../video/marketingVideo');
  const mvs = await MarketingVideo.findAll({ where: publishedWhere(testScope(onlyMarketingVideoIds)), attributes: ['id', 'youtube_video_id'] });
  if (!mvs.length) return [];
  const byId = new Map(mvs.map((m) => [m.id, m]));
  const posts = await SocialPost.findAll({ where: { provider, lang, kind: 'video', marketing_video_id: [...byId.keys()] }, order: [['id', 'ASC']] });
  const latest = new Map();
  for (const p of posts) if (!latest.has(p.marketing_video_id) || p.angle > latest.get(p.marketing_video_id)) latest.set(p.marketing_video_id, p.angle);
  return posts.filter((p) => p.status === 'draft' && p.angle === latest.get(p.marketing_video_id)).map((post) => ({ post, mv: byId.get(post.marketing_video_id) }));
}

/** overview 의 채널별 backlog 수 */
async function backlogCounts(providers) {
  const out = {};
  for (const p of providers) out[p] = (await targets(p, { lang: 'ko' })).length;
  return out;
}

const kstDay = (d) => new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);

/** 하루 몫 — 채널에 dailyQuota 가 있으면 그것(유튜브 6), 아니면 설정값(계정당 1~5) */
async function quotaFor(provider) {
  const ch = channelOf(provider);
  if (ch && ch.dailyQuota) return ch.dailyQuota;
  return (await settings.getSettings()).daily_quota;
}

/**
 * N건을 더 줄 세우면 마지막이 나가는 날(KST YYYY-MM-DD) — 지금 approved 로 기다리는 것 + 오늘 이미 쓴 몫을 앞에 센다.
 *   준비됨이 꺼져 있으면 그 뒤로 밀린다(확인 창이 따로 알린다).
 */
async function lastDateFor(provider, adding, now = new Date(), lang = 'ko') {
  const quota = await quotaFor(provider);
  const { kstMidnight } = require('./socialSender');
  const ahead = await SocialPost.count({ where: { provider, lang, status: 'approved' } });
  const usedToday = await SocialPost.count({ where: { provider, lang, sending_at: { [Op.gte]: kstMidnight(now) }, status: ['sending', 'sent', 'failed'] } });
  const total = usedToday + ahead + Math.max(0, adding);
  const offset = Math.max(0, Math.ceil(total / quota) - 1);
  return { daily_quota: quota, last_date: kstDay(new Date(now.getTime() + offset * 86_400_000)), ahead };
}

async function onlyAccount(provider, lang = 'ko') {
  const accs = await SocialAccount.findAll({ where: { provider, lang, status: 'active' }, attributes: ['id', 'display_name', 'external_id'] });
  if (accs.length !== 1) throw new BackfillError(accs.length ? 'many_accounts' : 'not_connected');
  return accs[0];
}

/**
 * 순서대로 내보내기. dry = 세기만(확인 창 문구용).
 * @returns {{provider, account:{id, display_name}, count, daily_quota, last_date, ready, results?}}
 */
async function backfill(provider, userId, { dry = false, onlyMarketingVideoIds } = {}) {
  const { AUTO_PROVIDERS } = require('./socialProviders');
  if (!AUTO_PROVIDERS.includes(provider) || (channelOf(provider) || {}).videoOnly) throw new BackfillError('unknown_provider', 400);
  const acc = await onlyAccount(provider, 'ko');
  const list = await targets(provider, { onlyMarketingVideoIds, lang: 'ko' });
  const s = await settings.getSettings();
  const eta = await lastDateFor(provider, list.length, new Date(), 'ko');
  const head = { provider, lang: 'ko', account: { id: acc.id, display_name: acc.display_name || acc.external_id }, count: list.length, daily_quota: eta.daily_quota, last_date: eta.last_date, ready: settings.readyOf(s.ready, provider, 'ko') };
  if (dry) return { ...head, post_ids: list.map((x) => x.post.id) };
  const results = [];
  for (const { post, mv } of list) {
    try {
      const r = await T.approveByPublishIntent(post.id, userId, mv.youtube_video_id);
      results.push({ post_id: post.id, ok: r.ok, reason: r.ok ? null : r.reason });
    } catch (e) { results.push({ post_id: post.id, ok: false, reason: e.code || 'failed' }); }
  }
  await writeAudit({ userId, businessId: null, action: 'social.backfill', targetType: 'social_post', targetId: null, newValue: { provider, account_id: acc.id, count: results.filter((r) => r.ok).length, post_ids: results.filter((r) => r.ok).map((r) => r.post_id) } });
  return { ...head, approved: results.filter((r) => r.ok).length, results };
}

module.exports = { targets, backlogCounts, backfill, lastDateFor, quotaFor, BackfillError };
