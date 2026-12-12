// 영상 공방 «채널 결과» — 요청 하나가 채널마다 어디까지 갔나 (docs/SNS_AUTOPILOT_DESIGN.md §6).
//   유튜브 = 그 요청의 유튜브 올리기 게시물(video_project_id) 최신 angle 1줄 · 채널 = 그 요청의 marketing_videos 에 달린 게시물 중 채널별 최신 angle.
//   목록(snsCounts)은 쿼리 2번으로 묶어 센다(줄마다 조회 금지) — 취소된 것은 세지 않는다.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const { SocialPost } = require('../../models');
const { serializePost } = require('../social/postView');

/** [{project_id, post}] 에서 (요청, 채널)별 최신 angle 만 */
function latestPerChannel(rows) {
  const best = new Map();
  for (const r of rows) {
    const k = `${r.project_id}|${r.post.provider}`;
    const cur = best.get(k);
    if (!cur || r.post.angle > cur.post.angle || (r.post.angle === cur.post.angle && r.post.id > cur.post.id)) best.set(k, r);
  }
  return [...best.values()];
}

async function rowsFor(projectIds) {
  if (!projectIds.length) return [];
  const yt = await SocialPost.findAll({ where: { video_project_id: projectIds, provider: 'youtube' } });
  const ch = await sequelize.query(
    `SELECT sp.id, mv.video_project_id AS project_id FROM social_posts sp
       JOIN marketing_videos mv ON mv.id = sp.marketing_video_id
      WHERE mv.video_project_id IN (:ids) AND sp.provider <> 'youtube'`,
    { replacements: { ids: projectIds }, type: QueryTypes.SELECT },
  );
  const chPosts = ch.length ? await SocialPost.findAll({ where: { id: ch.map((x) => x.id) } }) : [];
  const projOf = new Map(ch.map((x) => [x.id, x.project_id]));
  return latestPerChannel([
    ...yt.map((post) => ({ project_id: post.video_project_id, post })),
    ...chPosts.map((post) => ({ project_id: projOf.get(post.id), post })),
  ]);
}

/** 상세 — 채널마다 1줄(유튜브 먼저) */
async function channelsForProject(projectId) {
  const rows = await rowsFor([projectId]);
  return rows.map((r) => serializePost(r.post)).sort((a, b) => (a.provider === 'youtube' ? -1 : b.provider === 'youtube' ? 1 : a.provider.localeCompare(b.provider)));
}

/** 목록 — 요청마다 { sent, total, failed } (취소 제외) */
async function snsCounts(projectIds) {
  const out = {};
  if (!projectIds.length) return out;
  const yt = await SocialPost.findAll({ where: { video_project_id: projectIds, provider: 'youtube' }, attributes: ['id', 'provider', 'angle', 'status', 'video_project_id'], raw: true });
  const ch = await sequelize.query(
    `SELECT sp.id, sp.provider, sp.angle, sp.status, mv.video_project_id AS project_id FROM social_posts sp
       JOIN marketing_videos mv ON mv.id = sp.marketing_video_id
      WHERE mv.video_project_id IN (:ids) AND sp.provider <> 'youtube'`,
    { replacements: { ids: projectIds }, type: QueryTypes.SELECT },
  );
  const rows = latestPerChannel([
    ...yt.map((p) => ({ project_id: p.video_project_id, post: p })),
    ...ch.map((p) => ({ project_id: p.project_id, post: p })),
  ]);
  for (const { project_id: pid, post } of rows) {
    if (post.status === 'canceled') continue;
    const c = out[pid] || (out[pid] = { sent: 0, total: 0, failed: 0 });
    c.total += 1;
    if (post.status === 'sent') c.sent += 1;
    if (post.status === 'failed') c.failed += 1;
  }
  return out;
}

module.exports = { channelsForProject, snsCounts };
