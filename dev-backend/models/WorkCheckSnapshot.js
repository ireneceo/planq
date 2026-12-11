// 무료 «내 업무 점검» 결과 기록 (2026-12-11 · docs/diagnosis/WORK_CHECK_DESIGN.md §4·§13)
//   보는 사람별 · 주별 전·후 비교용. metrics 는 허용 키(services/workCheck.METRIC_KEYS)만 — 제목·주소·본문 없음.
//   source: first(첫 결과) · weekly(월요일 갱신) · manual(다시 계산) · interest(관심 표시만 — 연결 전에도 기록, §13-5)
// ★ 표는 scripts/migrate-work-check.js 가 만든다(FK CASCADE). sync 로 만들지 않는다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class WorkCheckSnapshot extends Model {}

WorkCheckSnapshot.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  source: { type: DataTypes.STRING(20), allowNull: false },
  period_start: { type: DataTypes.DATE, allowNull: true },
  period_end: { type: DataTypes.DATE, allowNull: true },
  metrics: { type: DataTypes.JSON, allowNull: true },
  prescriptions: { type: DataTypes.JSON, allowNull: true },
  interests: { type: DataTypes.JSON, allowNull: true },
  created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, {
  sequelize,
  modelName: 'WorkCheckSnapshot',
  tableName: 'work_check_snapshots',
  timestamps: false,
  underscored: true,
});

module.exports = WorkCheckSnapshot;
