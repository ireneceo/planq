// 상황판이 읽는 지표 — 숫자와 정해진 값만 (docs/SNS_MARKETING_STRATEGY.md F2-7 · F3-7).
//   방문 = landing_ad_visits(출처 source · 캠페인) · 가입 = users.signup_source. 리퍼러 host·utm 원문·댓글 본문은 주지 않는다.
//   출처는 우리 채널 목록(threads·instagram·facebook·linkedin·youtube) 중 하나로 접고, 그 밖은 'other'.
//   캠페인은 ^(video|insight|scene)_[a-z0-9-]+$ 만 그대로, 그 밖은 'other'. 주 = KST 월~일.
const { Op } = require('sequelize');
const M = require('../../models');

const CHANNELS = ['threads', 'instagram', 'facebook', 'linkedin', 'youtube'];
const CAMPAIGN_RE = /^(video|insight|scene)_[a-z0-9-]{1,80}$/;
const MATCH = [
  ['threads', /threads/], ['instagram', /instagram|^ig$|l\.instagram/], ['facebook', /facebook|^fb$|fb\.com|l\.facebook/],
  ['linkedin', /linkedin|lnkd/], ['youtube', /youtube|youtu\.be/],
];

function channelOf(source) {
  const s = String(source || '').toLowerCase().replace(/^utm:/, '');
  for (const [ch, re] of MATCH) if (re.test(s)) return ch;
  return 'other';
}
const campaignOf = (c) => (CAMPAIGN_RE.test(String(c || '')) ? String(c) : 'other');

async function summary({ weeks = 4, now = new Date() } = {}) {
  const { weekStart } = require('../social/socialCadence');
  const from = new Date(weekStart(now).getTime() - (weeks - 1) * 7 * 86_400_000);
  const fromDay = new Date(from.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
  const visits = await M.LandingAdVisit.findAll({ where: { visit_date: { [Op.gte]: fromDay } }, attributes: ['visit_date', 'source', 'campaign', 'views'] });
  const users = await M.User.findAll({ where: { created_at: { [Op.gte]: from }, signup_source: { [Op.ne]: null } }, attributes: ['signup_source', 'created_at'] });
  const by = (n) => Object.fromEntries([...CHANNELS, 'other'].map((c) => [c, n]));
  const visitsBy = by(0);
  const campaigns = {};
  for (const v of visits) {
    const ch = channelOf(v.source);
    visitsBy[ch] += Number(v.views) || 0;
    const cp = campaignOf(v.campaign);
    if (ch !== 'other' && cp !== 'other') campaigns[cp] = (campaigns[cp] || 0) + (Number(v.views) || 0);
  }
  const signupsBy = by(0);
  for (const u of users) signupsBy[channelOf(u.signup_source)] += 1;
  const sent = await M.SocialPost.count({ where: { status: 'sent', sent_at: { [Op.gte]: from } } }).catch(() => null);
  const held = await M.SocialPost.count({ where: { supply_hold: { [Op.ne]: null }, status: ['draft', 'approved'] } });
  return { from: from.toISOString(), weeks, visits: visitsBy, signups: signupsBy, campaigns, sent, held };
}

module.exports = { summary, channelOf, campaignOf, CHANNELS, CAMPAIGN_RE };
