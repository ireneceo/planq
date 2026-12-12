// SNS 게시물 응답 모양 한 벌 — SNS 발송 화면(routes/admin_social)과 영상 공방 «채널 결과»(routes/admin_videos)가 같이 쓴다
//   (docs/SNS_AUTOPILOT_DESIGN.md §6). 화이트리스트 — 토큰·로컬 경로·세션 주소 없음(새 칸은 여기 한 줄씩 더한다).
const { channelOf } = require('./channels');

function serializePost(p) {
  const ch = channelOf(p.provider);
  const m = p.media && !Array.isArray(p.media) ? p.media : null;
  return {
    id: p.id, article_id: p.article_id, marketing_video_id: p.marketing_video_id || null, video_project_id: p.video_project_id || null,
    provider: p.provider, mode: ch ? ch.mode : null, angle: p.angle, kind: p.kind,
    // 영상 게시물 — 완성본 받기는 영상 공방 문(관리자 전용)을 그대로 쓴다
    video_file_url: p.kind === 'video' && m && m.version_id ? `/api/admin/videos/outputs/${Number(m.version_id)}/${m.aspect === 'portrait' ? 'portrait' : 'landscape'}` : null,
    body: p.body, first_comment: p.first_comment, link_url: p.link_url,
    media: (Array.isArray(p.media) ? p.media : []).map((x, i) => ({ index: i, w: x.w, h: x.h, template: x.template, has_jpg: !!x.jpg })),
    status: p.status, approved_at: p.approved_at, sent_at: p.sent_at, sending_at: p.sending_at || null, account_id: p.account_id || null, external_url: p.external_url,
    error_message: p.error_message, attempt_count: p.attempt_count || 0, next_attempt_at: p.next_attempt_at || null,
    // 유튜브 올리기 게시물 — 올린 뒤 발행 단계(pending·done·locked_private·rejected·gave_up·publish_failed) · 찍어 둔 제목·공개 범위
    publish_state: m && m.yt ? m.yt.publish_state || null : null,
    yt_title: m && m.yt ? m.yt.title || null : null,
    yt_privacy: m && m.yt ? m.yt.privacy || null : null,
    created_at: p.createdAt, updated_at: p.updatedAt,
  };
}

module.exports = { serializePost };
