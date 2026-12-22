// 공개 영상 1편 1행 — 랜딩·도움말 카테고리 머리·블로그 글·인사이트 카드가 같이 읽는다 (docs/DEMO_VIDEO_DESIGN.md §10 · §21.8 차단 1).
//   «공개인가» 술어는 services/video/marketingVideo.publishedWhere 한 함수(공개 API·JSON-LD·SNS 재검사 같이).
//   placement 는 사람이 고르는 랜딩 자리만 — 도움말·기능 페이지·인사이트는 feature_key(+variant) 로 푼다.
//   운영 칸: scripts/migrate-marketing-videos.js
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class MarketingVideo extends Model {}

MarketingVideo.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  title_ko: { type: DataTypes.STRING(200), allowNull: false },
  title_en: { type: DataTypes.STRING(200), allowNull: true },
  summary_ko: { type: DataTypes.STRING(600), allowNull: true },
  summary_en: { type: DataTypes.STRING(600), allowNull: true },
  // 발행 취소하면 비운다(링크를 다른 요청·새 링크 재발행에 쓰게 — 옛 id 는 감사 기록에)
  youtube_video_id: { type: DataTypes.STRING(20), allowNull: true },
  aspect: { type: DataTypes.ENUM('landscape', 'portrait'), allowNull: false, defaultValue: 'landscape' },
  placement: { type: DataTypes.ENUM('home_hero', 'home_flow', 'about_brand'), allowNull: true },
  feature_key: { type: DataTypes.STRING(40), allowNull: true },
  variant: { type: DataTypes.ENUM('explainer', 'short'), allowNull: true },
  video_project_id: { type: DataTypes.INTEGER, allowNull: true },
  sort: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  published: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  published_at: { type: DataTypes.DATE, allowNull: true },
  duration_seconds: { type: DataTypes.INTEGER, allowNull: true },
  // 교체판(§22) — 같은 행의 유튜브 id 만 바꾼다. 앞 영상 id 와 바꾼 때
  prev_youtube_video_id: { type: DataTypes.STRING(20), allowNull: true },
  replaced_at: { type: DataTypes.DATE, allowNull: true },
  created_by: { type: DataTypes.INTEGER, allowNull: true },
}, {
  sequelize,
  tableName: 'marketing_videos',
  timestamps: true,
  underscored: true,
  indexes: [
    { unique: true, fields: ['youtube_video_id'], name: 'marketing_videos_youtube' },
    { unique: true, fields: ['video_project_id'], name: 'marketing_videos_project' },
    { fields: ['feature_key', 'variant', 'published'], name: 'marketing_videos_feature' },
    { fields: ['placement', 'published'], name: 'marketing_videos_placement' },
  ],
});

module.exports = MarketingVideo;
