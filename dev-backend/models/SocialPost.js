// 인사이트 글 SNS 발송 — 채널 한 곳에 나가는 게시물 1건 (docs/SNS_PUBLISH_DESIGN.md §1).
//   상태를 바꾸는 문은 services/social/socialTransition.js 하나다 — status 를 다른 곳에서 update 하지 않는다.
//   반자동 채널(naver·kakao)은 account_id NULL 이고 사람이 [게시함 표시] 로 sent 를 만든다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');
const SocialAccount = require('./SocialAccount');

class SocialPost extends Model {}

SocialPost.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  // 인사이트 글 게시물이면 article_id, 공개 영상 게시물(kind=video)이면 marketing_video_id — 둘 중 하나(§11 · migrate-marketing-videos)
  article_id: { type: DataTypes.INTEGER, allowNull: true },
  marketing_video_id: { type: DataTypes.INTEGER, allowNull: true },
  account_id: { type: DataTypes.INTEGER, allowNull: true },
  provider: { type: DataTypes.ENUM(...SocialAccount.PROVIDERS), allowNull: false },
  // 같은 글을 다른 각도로 다시 쓸 때 1, 2, 3 …
  angle: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
  kind: { type: DataTypes.ENUM('text', 'image', 'carousel', 'video'), allowNull: false, defaultValue: 'image' },
  body: { type: DataTypes.TEXT, allowNull: true },
  first_comment: { type: DataTypes.TEXT, allowNull: true },
  // 서버가 만든다(우리 도메인 + utm) — 화면이 보낸 링크를 그대로 쓰지 않는다
  link_url: { type: DataTypes.STRING(500), allowNull: true },
  // [{ v:2, file, jpg, nfile, njpg, w, h, mime, template, card }] — file·jpg = 순번 없는 본(기본) · nfile·njpg = «n / total» 본(여러 장일 때만)
  //   v 없음 = 옛 행(file 에 순번이 구워져 있다 — SNS_LANG_CAROUSEL §3.1). 경로는 uploads 아래 상대 경로
  media: { type: DataTypes.JSON, allowNull: true },
  status: {
    type: DataTypes.ENUM('draft', 'approved', 'scheduled', 'sending', 'sent', 'failed', 'canceled'),
    allowNull: false, defaultValue: 'draft',
  },
  scheduled_at: { type: DataTypes.DATE, allowNull: true },
  sent_at: { type: DataTypes.DATE, allowNull: true },
  approved_by: { type: DataTypes.INTEGER, allowNull: true },
  approved_at: { type: DataTypes.DATE, allowNull: true },
  external_post_id: { type: DataTypes.STRING(200), allowNull: true },
  external_url: { type: DataTypes.STRING(500), allowNull: true },
  error_message: { type: DataTypes.STRING(500), allowNull: true },
  // 단계 2 자동 발송 — sending 점유 시각 · 진행 신호(어댑터 onProgress). 시한 판정은 둘 중 늦은 것(socialSender.sweepStale)
  sending_at: { type: DataTypes.DATE, allowNull: true },
  heartbeat_at: { type: DataTypes.DATE, allowNull: true },
  // 통합 자동 운영(docs/SNS_AUTOPILOT_DESIGN.md §3.3·§2.3 · migrate-social-autopilot) — 자동 재시도 횟수 · 다음 시도 시각 ·
  //   유튜브 올리기 게시물의 대상 요청(다른 게시물은 NULL)
  attempt_count: { type: DataTypes.TINYINT, allowNull: false, defaultValue: 0 },
  next_attempt_at: { type: DataTypes.DATE, allowNull: true },
  video_project_id: { type: DataTypes.INTEGER, allowNull: true },
  // 2026-12-13 한/영 · 링크 위치 · 첫 답글 · 실제 나간 장수 (docs/SNS_LANG_CAROUSEL_DESIGN.md §2.2·§3.4·§3.5·§4.6 · migrate-social-lang)
  lang: { type: DataTypes.ENUM('ko', 'en'), allowNull: false, defaultValue: 'ko' },
  // body = 보낼 때 본문 끝에 링크 · reply = 본문 게시 뒤 첫 답글로 · none = 링크 없음 · NULL = 옛 행(채널 linkInBody 그대로)
  link_mode: { type: DataTypes.ENUM('body', 'reply', 'none'), allowNull: true },
  // 첫 답글 — 바꾸는 문은 socialTransition.noteReply 하나(status 는 sent 그대로)
  reply_state: { type: DataTypes.ENUM('pending', 'done', 'failed'), allowNull: true },
  reply_external_id: { type: DataTypes.STRING(200), allowNull: true },
  reply_attempts: { type: DataTypes.TINYINT, allowNull: false, defaultValue: 0 },
  reply_error: { type: DataTypes.STRING(300), allowNull: true },
  // 답글을 «지금 보내는 중» 인 실행의 점유 시각(pending 안의 in-flight) — 점유한 실행만 공급자를 부른다 · 끝나면 noteReply 가 비운다
  //   오래 남은 점유(프로세스가 죽음) = 결과 모름 → failed reply_unknown(자동 재발송 없음) · socialReply.followUp
  reply_claimed_at: { type: DataTypes.DATE, allowNull: true },
  // 실제로 나간 카드 장수(캐러셀 N · 단독 대체 1) — markSent 가 적는다
  sent_media_count: { type: DataTypes.TINYINT, allowNull: true },
  // 콘텐츠 자동 공급(2026-12-19 · docs/SNS_MARKETING_STRATEGY.md F3·F5 · migrate-content-supply) —
  //   quality = 상황판 «품질 통과» 기록(표시 — 자동 승인 근거는 서버가 다시 계산한 지문·검사) · supply_key_id = 만든 기계 열쇠(열쇠는 자기 것만) ·
  //   supply_ref = 다시 돌려도 1벌(주·종류·채널·언어·글) · supply_hold = 보류 사유(리듬이 자리에 넣지 않음 · 사람이 풀면 NULL).
  //   리듬 자리 시각은 위 scheduled_at(새 칸·새 상태 없음 — 승인된 것이 시각을 기다릴 뿐).
  quality: { type: DataTypes.JSON, allowNull: true },
  supply_key_id: { type: DataTypes.INTEGER, allowNull: true },
  supply_ref: { type: DataTypes.STRING(120), allowNull: true },
  supply_hold: { type: DataTypes.STRING(60), allowNull: true },
  metrics: { type: DataTypes.JSON, allowNull: true },
  metrics_at: { type: DataTypes.DATE, allowNull: true },
  created_by: { type: DataTypes.INTEGER, allowNull: true },
}, {
  sequelize,
  tableName: 'social_posts',
  timestamps: true,
  underscored: true,
  indexes: [
    { fields: ['article_id', 'lang', 'provider'], name: 'social_posts_article_lang' },
    { fields: ['status', 'scheduled_at'], name: 'social_posts_status' },
    { unique: true, fields: ['marketing_video_id', 'provider', 'lang', 'angle'], name: 'social_posts_video_lang_unique' },
    { unique: true, fields: ['video_project_id', 'provider', 'lang', 'angle'], name: 'social_posts_upload_lang_unique' },
    { unique: true, fields: ['supply_ref'], name: 'social_posts_supply_ref' },
    { fields: ['supply_key_id'], name: 'social_posts_supply_key' },
  ],
});

module.exports = SocialPost;
