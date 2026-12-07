// 업무 사건 기록 (work_events) — 업무 판단 재료. Phase 2 단계 ① (docs/ai-work-automation/PHASE2_WORK_EVENT_DESIGN.md §2)
//
// ★ 파생 기록이다 — 업무 상태의 정본은 tasks.status + task_status_history. 권한·상태 판정에 이 표를 읽지 않는다.
// ★ 쓰는 문은 services/workEvents.record 하나(사전 밖 kind 거절 · meta 화이트리스트 · dedupe_key 멱등).
// ★ kind 는 VARCHAR — ENUM 이면 새 값이 트랜잭션 안에서 실패해 사용자의 완료 자체가 롤백된다(Phase 1 E1 과 같은 꼴).
// ★ task_id 에 외래키를 걸지 않는다 — 업무를 지워도 사건은 남는다(본문 없음, id·시각·코드만).
// 보관: 기록 후 2년 고정(Irene 2026-12-07 «권고대로» D2). 워크스페이스 삭제 정리 때 같이 지운다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class WorkEvent extends Model {}

WorkEvent.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  occurred_at: { type: DataTypes.DATE, allowNull: false },
  business_id: { type: DataTypes.INTEGER, allowNull: false },
  kind: { type: DataTypes.STRING(40), allowNull: false },
  actor_kind: { type: DataTypes.STRING(12), allowNull: false },
  actor_user_id: { type: DataTypes.INTEGER, allowNull: true },
  on_behalf_of_user_id: { type: DataTypes.INTEGER, allowNull: true },
  via: { type: DataTypes.STRING(40), allowNull: true },
  task_id: { type: DataTypes.INTEGER, allowNull: true },
  project_id: { type: DataTypes.INTEGER, allowNull: true },
  client_id: { type: DataTypes.INTEGER, allowNull: true },
  source_type: { type: DataTypes.STRING(30), allowNull: true },
  source_id: { type: DataTypes.BIGINT, allowNull: true },
  from_value: { type: DataTypes.STRING(40), allowNull: true },
  to_value: { type: DataTypes.STRING(40), allowNull: true },
  meta: { type: DataTypes.JSON, allowNull: true },
  dedupe_key: { type: DataTypes.STRING(80), allowNull: false },
}, {
  sequelize,
  tableName: 'work_events',
  timestamps: true,
  updatedAt: false,
  underscored: true,
  indexes: [
    { unique: true, fields: ['business_id', 'dedupe_key'], name: 'uq_work_events_dedupe' },
    { fields: ['business_id', 'task_id', 'occurred_at'], name: 'idx_work_events_task' },
    { fields: ['business_id', 'kind', 'occurred_at'], name: 'idx_work_events_kind' },
    { fields: ['source_type', 'source_id'], name: 'idx_work_events_source' },
    // 2년 정리·대조 시작점(MIN created_at) — 운영은 sync 가 마이그레이션보다 먼저 표를 만들므로 모델에도 있어야 한다(Fable 2-A N1)
    { fields: ['created_at'], name: 'idx_work_events_created' },
  ],
});

module.exports = WorkEvent;
