const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

// KNOWLEDGE_LOOP 축1 — Cue 워크스페이스 지식 카드 (docs/KNOWLEDGE_LOOP_DESIGN.md)
//   자동 채굴(work_pattern 통계)은 pending 제안 → 사람이 수락해야 active (승인 게이트).
//   active 카드만 buildCueContext 에 주입된다.
class CueKnowledge extends Model {}

CueKnowledge.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' } },
  // 2026-12-05 학습 루프 2단계(docs/CUE_LEARNING_LOOP_2_DESIGN.md §8 Fable 차단 2) —
  //   workspace = 팀 카드(내부 화면 Cue 에 실림) · personal = 그 사람 선호(그 사람이 묻는 Q helper 에만, 대표도 못 봄).
  //   ★ 읽고 쓰는 모든 곳이 scope 를 술어에 넣는다. 개인 판정을 user_id IS NULL 로 하지 않는다.
  scope: { type: DataTypes.ENUM('workspace', 'personal'), allowNull: false, defaultValue: 'workspace' },
  user_id: { type: DataTypes.INTEGER, allowNull: true, comment: 'scope=personal 일 때 주인' },
  kind: {
    type: DataTypes.ENUM('work_pattern', 'client_trait', 'terminology', 'decision', 'custom', 'preference', 'reply_style'),
    allowNull: false,
    defaultValue: 'custom',
  },
  title: { type: DataTypes.STRING(200), allowNull: false },
  body: { type: DataTypes.TEXT, allowNull: false, comment: 'Cue 프롬프트 주입 단위 — 간결한 사실 서술' },
  source: { type: DataTypes.ENUM('auto_mined', 'user', 'cue_chat', 'correction', 'feedback'), allowNull: false, defaultValue: 'user' },
  status: { type: DataTypes.ENUM('pending', 'active', 'rejected'), allowNull: false, defaultValue: 'active' },
  meta: { type: DataTypes.JSON, allowNull: true, comment: '채굴 근거 (통계 수치·기준 category 등)' },
  created_by: { type: DataTypes.INTEGER, allowNull: true },
  decided_by: { type: DataTypes.INTEGER, allowNull: true },
  decided_at: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize,
  tableName: 'cue_knowledge',
  timestamps: true,
  underscored: true,
  // 불변식: personal ⇔ user_id 있음 ⇔ kind='preference' (Fable 차단 2 — 핸들러도 같은 검사)
  validate: {
    personalInvariant() {
      const personal = this.scope === 'personal';
      if (personal !== (this.user_id != null) || personal !== (this.kind === 'preference')) {
        throw new Error('cue_knowledge_scope_invariant');
      }
    },
  },
  indexes: [
    { fields: ['business_id', 'status'] },
    { name: 'cue_knowledge_biz_scope_user_status', fields: ['business_id', 'scope', 'user_id', 'status'] },
    { fields: ['business_id', 'kind'] },
  ],
});

module.exports = CueKnowledge;
