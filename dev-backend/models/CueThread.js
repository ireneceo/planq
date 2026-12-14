const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

// Cue·도움말 대화 묶음 — **본인만 보는 사적 기록** (2026-12-14 · Fable 설계 docs/CUE_HISTORY_SYNC_DESIGN.md §1-2).
//   kind workspace = 사용자 × 워크스페이스 · kind help = 사용자(business_id 항상 NULL — 워크스페이스 무관 «전체 동기화»).
//   surface drawer = 드로어/팝아웃(대화 여러 개) · talk/mail = 우측 패널(그 대화방/메일 스레드마다 1개, subject_id).
//   읽는 코드는 services/cueHistory · routes/cue_history · routes/cue(저장·카드) · 정리 3곳뿐(분석·관리자·에이전트 0).
class CueThread extends Model {}

CueThread.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
  kind: { type: DataTypes.ENUM('workspace', 'help'), allowNull: false },
  business_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE', comment: 'workspace 면 필수 · help 면 항상 NULL' },
  surface: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'drawer', comment: 'drawer · talk · mail' },
  subject_id: { type: DataTypes.INTEGER, allowNull: true, comment: 'talk = 대화방 id · mail = 메일 스레드 id · drawer = NULL' },
  title: { type: DataTypes.STRING(120), allowNull: false },
  turn_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  last_turn_at: { type: DataTypes.DATE, allowNull: false },
}, {
  sequelize,
  tableName: 'cue_threads',
  timestamps: true,
  underscored: true,
  indexes: [
    { fields: ['user_id', 'kind', 'business_id', 'surface', 'last_turn_at'], name: 'idx_cue_threads_list' },
    { fields: ['business_id'], name: 'idx_cue_threads_biz' },
    { unique: true, fields: ['user_id', 'business_id', 'surface', 'subject_id'], name: 'uq_cue_threads_subject' },
  ],
});

module.exports = CueThread;
