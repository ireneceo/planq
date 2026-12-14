// 가입 귀속 — 가입자마다 «첫 접점» 과 «마지막 광고 접점» 두 줄 (2026-12-14 · docs/marketing/AD_MEASUREMENT_DESIGN.md §5-1).
//   쓰는 문은 routes/landing_visits.js POST /signup-source 하나(가입 24시간 안 · (user_id,touch) 한 번만).
//   개인정보 없음 — 광고 캠페인 이름·경로·클릭 id 의 «종류» 만. 값 판정은 services/adChannel 한 곳.
//   users.signup_source(첫 접점 한 칸)는 뜻 그대로 따로 남는다(옛 «가입 출처» 카드).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class SignupAttribution extends Model {}

SignupAttribution.init({
  user_id: { type: DataTypes.INTEGER, primaryKey: true, allowNull: false },
  touch: { type: DataTypes.ENUM('first', 'last_paid'), primaryKey: true, allowNull: false },
  channel: { type: DataTypes.STRING(80), allowNull: true },     // classify 결과(paid:chatgpt · chatgpt.com · 리퍼러 종류)
  source: { type: DataTypes.STRING(60), allowNull: true },
  medium: { type: DataTypes.STRING(60), allowNull: true },
  campaign: { type: DataTypes.STRING(60), allowNull: true },
  adgroup: { type: DataTypes.STRING(60), allowNull: true },
  creative: { type: DataTypes.STRING(60), allowNull: true },
  term: { type: DataTypes.STRING(60), allowNull: true },
  landing_path: { type: DataTypes.STRING(200), allowNull: true },
  click_id_kind: { type: DataTypes.STRING(10), allowNull: true },
  event_id: { type: DataTypes.STRING(40), allowNull: true },     // 가입 이벤트 id(su_…) — 서버 전송(D) 때 픽셀과 짝
  touched_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize,
  tableName: 'signup_attributions',
  timestamps: true,
  updatedAt: false,
  underscored: true,
  indexes: [{ fields: ['source', 'campaign', 'adgroup'], name: 'idx_sa_campaign' }],
});

module.exports = SignupAttribution;
