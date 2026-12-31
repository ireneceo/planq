// 줄 세운 게시물이 언제 끝나나(하루 몫·마지막 날) — 유튜브 올리기 확인 창이 쓴다 (docs/SNS_AUTOPILOT_DESIGN.md §5).
//   ★ 쌓인 영상을 다른 채널로 «순서대로 내보내기» 는 닫았다(2026-12-31 · D150 — 기능 설명 영상은 유튜브에만). 문(POST /backfill)은 409 video_spread_off, 수는 0.
const { Op } = require('sequelize');
const { SocialPost } = require('../../models');
const settings = require('./socialSettings');
const { channelOf } = require('./channels');

class BackfillError extends Error { constructor(code, status = 409) { super(code); this.code = code; this.status = status; } }

/** overview 의 채널별 backlog 수 — 내보낼 영상 없음 */
const backlogCounts = async (providers) => Object.fromEntries(providers.map((p) => [p, 0]));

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

async function backfill() { throw new BackfillError('video_spread_off'); }

module.exports = { backlogCounts, backfill, lastDateFor, quotaFor, BackfillError };
