// 가입 설문 — 워크스페이스당 한 행 (2026-12-15 · 설계 docs/marketing/SIGNUP_SURVEY_OFFER_DESIGN.md §9)
//   ★ 쓰는 문은 services/signupSurvey.js 하나. 첫 답이 정본(고치기 없음).
//   ★ 첫 결제 할인은 원장이 아니라 offer_expires_at 칸 하나 — «썼나» 는 결제 기록(isFirstPlanPayment)이 정본이다.
//     관리자 회수 = 이 칸 비우기. 환불되면 첫 결제가 없어지므로 기한 안이면 저절로 다시 쓸 수 있다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class SignupSurvey extends Model {}

SignupSurvey.init({
  business_id: { type: DataTypes.INTEGER, primaryKey: true, allowNull: false },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  source: { type: DataTypes.STRING(30), allowNull: false },          // 코드 — services/signupSurvey SOURCES
  source_other: { type: DataTypes.STRING(80), allowNull: true },
  search_text: { type: DataTypes.STRING(120), allowNull: true },     // 검색어·AI 에 물은 말(선택)
  pains: { type: DataTypes.JSON, allowNull: false },                 // 코드 1~2
  pain_other: { type: DataTypes.STRING(80), allowNull: true },
  tools: { type: DataTypes.JSON, allowNull: true },                  // 코드 0~
  help: { type: DataTypes.STRING(10), allowNull: true },             // self·later·call (팀 체험만 묻는다)
  answered_via: { type: DataTypes.STRING(12), allowNull: false, defaultValue: 'welcome' },
  offer_expires_at: { type: DataTypes.DATE, allowNull: true },
  offer_skip_reason: { type: DataTypes.STRING(30), allowNull: true }, // 혜택을 안 준 까닭(not_new_customer·paid·exempt)
  offer_reminded_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize,
  tableName: 'signup_surveys',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  underscored: true,
  indexes: [{ fields: ['created_at'] }, { fields: ['offer_expires_at'] }],
});

module.exports = SignupSurvey;
