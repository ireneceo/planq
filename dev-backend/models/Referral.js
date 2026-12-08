// 리퍼럴(추천) 한 건 = 추천받아 새로 만든 워크스페이스 하나 (2026-12-08 · docs/REFERRAL_PROPOSAL_2026-12-08.md §6)
//   상태: signed_up(귀속됨, 신규 혜택 대기) → qualifying(결제 조건 충족, hold 기간 대기) → rewarded(추천한 곳 20% 시작)
//         held(자동 지급 보류 — 관리자 확인) · void(무효: 혜택 기간 지남·관리자 무효)
//   ★ 쓰는 문은 services/referral.js 하나. invitee_business_id 고유 — 한 워크스페이스는 한 번만 귀속된다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class Referral extends Model {}

Referral.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  referrer_business_id: { type: DataTypes.INTEGER, allowNull: false },
  invitee_business_id: { type: DataTypes.INTEGER, allowNull: false, unique: 'uq_referrals_invitee' },
  invitee_user_id: { type: DataTypes.INTEGER, allowNull: false },
  source: { type: DataTypes.ENUM('link', 'code', 'client_invite'), allowNull: false },
  status: { type: DataTypes.ENUM('signed_up', 'qualifying', 'rewarded', 'held', 'void'), allowNull: false, defaultValue: 'signed_up' },
  qualify_at: { type: DataTypes.DATE, allowNull: true },        // 이 시각 뒤 cron 이 추천한 곳에 20% 를 연다
  rewarded_at: { type: DataTypes.DATE, allowNull: true },
  reward_until: { type: DataTypes.DATE, allowNull: true },      // 지급 때 추천한 곳 할인 끝(기록용)
  hold_reason: { type: DataTypes.STRING(40), allowNull: true },
  void_reason: { type: DataTypes.STRING(40), allowNull: true },
  decided_by: { type: DataTypes.INTEGER, allowNull: true },     // 관리자 승인·무효
}, {
  sequelize,
  tableName: 'referrals',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  underscored: true,
  indexes: [
    { fields: ['referrer_business_id', 'status'] },
    { fields: ['status', 'qualify_at'] },
  ],
});

module.exports = Referral;
