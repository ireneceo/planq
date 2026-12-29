// 첫날 기록 — 어느 화면을 열고 무엇을 골랐나 (docs/FIRST_DAY_DESIGN.md §8). 쓰는 문은 services/onboardingEvents 하나.
// ★ 표는 scripts/migrate-onboarding-events.js 가 만든다(FK CASCADE). sync 로 만들지 않는다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class OnboardingEvent extends Model {}

OnboardingEvent.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: true },
  business_id: { type: DataTypes.INTEGER, allowNull: true },
  kind: { type: DataTypes.STRING(40), allowNull: false },
  surface: { type: DataTypes.ENUM('web', 'ios', 'android'), allowNull: false, defaultValue: 'web' },
  meta: { type: DataTypes.JSON, allowNull: true },
  created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, {
  sequelize,
  modelName: 'OnboardingEvent',
  tableName: 'onboarding_events',
  timestamps: false,
  underscored: true,
});

module.exports = OnboardingEvent;
