const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

// Cue·도움말 대화의 한 턴(질문 + 최종 답) — 본인만 보는 사적 기록 (docs/CUE_HISTORY_SYNC_DESIGN.md §1-2).
//   user_id·business_id 는 대화의 사본 — 조회마다 턴에서도 `user_id = 나` 를 건다. created_at = 카드 만료 기준.
class CueTurn extends Model {}

CueTurn.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  thread_id: { type: DataTypes.BIGINT, allowNull: false, references: { model: 'cue_threads', key: 'id' }, onDelete: 'CASCADE' },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
  business_id: { type: DataTypes.INTEGER, allowNull: true },
  q: { type: DataTypes.TEXT, allowNull: false },
  a: { type: DataTypes.TEXT('medium'), allowNull: false },
  sources: { type: DataTypes.JSON, allowNull: true },
  actions: { type: DataTypes.JSON, allowNull: true, comment: '[{proposal,status,result?}] 최대 3' },
  files: { type: DataTypes.JSON, allowNull: true, comment: '[{id,name}] — 번호·이름만' },
  log_id: { type: DataTypes.INTEGER, allowNull: true, comment: 'help_question_logs.id (도움말 피드백 대상)' },
  feedback: { type: DataTypes.ENUM('helpful', 'not_helpful'), allowNull: true },
  correction: { type: DataTypes.ENUM('active', 'pending'), allowNull: true },
}, {
  sequelize,
  tableName: 'cue_turns',
  timestamps: true,
  updatedAt: false,
  underscored: true,
  indexes: [{ fields: ['thread_id', 'id'], name: 'idx_cue_turns_thread' }],
});

module.exports = CueTurn;
