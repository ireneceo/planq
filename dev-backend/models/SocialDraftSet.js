// SNS 소재 세트 — 인사이트 글 하나 · 언어 하나 · angle 하나를 만들 때의 훅 5개·채널별 선택·자기검토 결과 (docs/SNS_LANG_CAROUSEL_DESIGN.md §2.2·§4.1).
//   게시물(social_posts)은 (article_id, lang, angle) 로 이 세트를 찾는다. 옛 소재(판 1)는 세트 없이 그대로 보인다.
//   channels = { <provider>: { hook_index, link_mode, new_account } } · self_check = { passed, rounds, checks, lint_before, lint_after }.
//   플랫폼 마케팅 도구 — business_id 없음 · platform_admin 전용. 운영 migrate-social-lang.js(배포 슬롯).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class SocialDraftSet extends Model {}

SocialDraftSet.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  article_id: { type: DataTypes.INTEGER, allowNull: false },
  lang: { type: DataTypes.ENUM('ko', 'en'), allowNull: false, defaultValue: 'ko' },
  angle: { type: DataTypes.INTEGER, allowNull: false },
  hooks: { type: DataTypes.JSON, allowNull: true },
  channels: { type: DataTypes.JSON, allowNull: true },
  tags: { type: DataTypes.JSON, allowNull: true },
  self_check: { type: DataTypes.JSON, allowNull: true },
  prompt_version: { type: DataTypes.STRING(20), allowNull: true },
  created_by: { type: DataTypes.INTEGER, allowNull: true },
}, {
  sequelize,
  tableName: 'social_draft_sets',
  timestamps: true,
  underscored: true,
  indexes: [{ unique: true, fields: ['article_id', 'lang', 'angle'], name: 'social_draft_sets_article_lang_angle' }],
});

module.exports = SocialDraftSet;
