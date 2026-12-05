const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

// Cue 학습 루프 2단계 ② — 사람이 Cue 초안을 고친·거절한 원재료(docs/CUE_LEARNING_LOOP_2_DESIGN.md §2·§8).
//   ★ 학습 재료일 뿐 기록이 아니다 — 읽기 API·화면·에이전트 도구 없음. 묶음 처리(mined_at)되면 다음 일일 정리에서 지우고,
//     처리 안 된 행도 60일 지나면 지운다. 대화 영구 삭제·워크스페이스 정리 때 같이 지운다(Fable 차단 6).
//   수집은 고객 채널·사적 방 아님·draft 초안만(services/cueCorrections.js — Fable 차단 5).
class CueCorrection extends Model {}

CueCorrection.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  source_type: { type: DataTypes.ENUM('chat_draft'), allowNull: false, defaultValue: 'chat_draft' },
  source_id: { type: DataTypes.INTEGER, allowNull: false, comment: 'messages.id' },
  conversation_id: { type: DataTypes.INTEGER, allowNull: true },
  action: { type: DataTypes.ENUM('edited', 'rejected'), allowNull: false },
  original_text: { type: DataTypes.TEXT, allowNull: false },
  final_text: { type: DataTypes.TEXT, allowNull: true },
  user_id: { type: DataTypes.INTEGER, allowNull: true },
  mined_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize,
  tableName: 'cue_corrections',
  timestamps: true,
  underscored: true,
  indexes: [
    { name: 'cue_corrections_biz_mined', fields: ['business_id', 'mined_at'] },
    { name: 'cue_corrections_conv', fields: ['conversation_id'] },
    { name: 'cue_corrections_created', fields: ['created_at'] },
  ],
});

module.exports = CueCorrection;
