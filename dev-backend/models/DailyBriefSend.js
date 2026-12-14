// 매일 아침 요약 알림 장부 (2026-12-14 · docs/DAILY_BRIEF_DESIGN.md §7)
//
// ★ (사람 × 워크스페이스 × 그 워크스페이스 날짜) 하루 한 번만 평가한다 — UNIQUE 로 먼저 자리를 잡고, 잡았을 때만 보낸다(at-most-once).
//   0건이어도 skipped_zero 로 남긴다(09:05 에 0 → 09:35 에 1 이라고 뒤늦게 보내지 않는다).
// ★ 표는 scripts/migrate-daily-brief.js 가 만든다(배포 슬롯은 sync-database 앞). 표가 이미 있어도 빠진 UNIQUE·인덱스를 채운다.
// status: sent | skipped_zero | skipped_leave | skipped_rollout | skipped_off
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class DailyBriefSend extends Model {}

DailyBriefSend.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  business_id: { type: DataTypes.INTEGER, allowNull: false },
  brief_date: { type: DataTypes.DATEONLY, allowNull: false },
  status: { type: DataTypes.STRING(20), allowNull: false },
  counts: { type: DataTypes.JSON, allowNull: true },
  created_at: { type: DataTypes.DATE, allowNull: false },
}, {
  sequelize,
  modelName: 'DailyBriefSend',
  tableName: 'daily_brief_sends',
  timestamps: false,
  underscored: true,
  // ★ 인덱스를 모델에도 둔다 (Fable 완료 검증 FAIL 2026-12-14) — 배포의 sync-database 가 이 모델로 표를 먼저 만들면
  //   UNIQUE 없는 표가 되어 «먼저 자리 잡기(at-most-once)» 가 운영에서만 무너졌다. 마이그레이션과 같은 이름.
  indexes: [
    { name: 'uq_daily_brief', unique: true, fields: ['user_id', 'business_id', 'brief_date'] },
    { name: 'idx_daily_brief_recent', fields: ['user_id', 'business_id', 'created_at'] },
    { name: 'idx_daily_brief_created', fields: ['created_at'] },
  ],
});

module.exports = DailyBriefSend;
