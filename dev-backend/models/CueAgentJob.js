// Cue 에이전트 일감 — 맡긴 일 1건 (docs/cue-agent/CUE_AGENT_DESIGN.md §2-2)
//   ★ 표는 scripts/migrate-cue-agent.js 가 sync 앞에서 만든다(CHECK 2개는 Sequelize 가 선언하지 못한다).
//     UNIQUE·인덱스 이름은 그 스크립트와 같다 — 바꾸면 둘 다 바꾼다.
//   ★ 상태 전이는 services/cueAgent/jobState.js 한 곳만 쓴다(직접 update 금지).
//   active_task_id·active_device_id = 활성 상태일 때만 값이 있다 → UNIQUE 로 «업무당 활성 일감 1건»·«기기당 잡은 일감 1건».
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class CueAgentJob extends Model {}

CueAgentJob.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  task_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'tasks', key: 'id' }, onDelete: 'SET NULL' },
  candidate_id: { type: DataTypes.BIGINT, allowNull: true, references: { model: 'task_candidates', key: 'id' }, onDelete: 'SET NULL' },
  requested_by_user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
  run_as_user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
  status: {
    type: DataTypes.ENUM('queued', 'waiting_device', 'claimed', 'running', 'waiting_user',
      'waiting_approval', 'review', 'done', 'declined', 'failed', 'stopped'),
    allowNull: false, defaultValue: 'queued',
  },
  active_task_id: { type: DataTypes.INTEGER, allowNull: true },
  active_device_id: { type: DataTypes.BIGINT, allowNull: true },
  device_id: { type: DataTypes.BIGINT, allowNull: true, references: { model: 'cue_agent_devices', key: 'id' }, onDelete: 'SET NULL' },
  // 잡기 열쇠 — PC 에는 평문을 한 번만 주고, 여기에는 sha256 만 둔다(config/dataClassification.js S1b)
  claim_token_hash: { type: DataTypes.CHAR(64), allowNull: true },
  claimed_at: { type: DataTypes.DATE, allowNull: true },
  heartbeat_at: { type: DataTypes.DATE, allowNull: true },
  started_at: { type: DataTypes.DATE, allowNull: true },
  finished_at: { type: DataTypes.DATE, allowNull: true },
  attempt: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  trigger_type: { type: DataTypes.ENUM('chat', 'launcher', 'routine'), allowNull: false },
  ai_mode: { type: DataTypes.ENUM('cloud', 'protected', 'local'), allowNull: false, defaultValue: 'cloud' },
  connection_type: { type: DataTypes.ENUM('subscription', 'api_key', 'local_model'), allowNull: true },
  instruction: { type: DataTypes.TEXT, allowNull: true },
  instruction_template: { type: DataTypes.STRING(40), allowNull: true },
  reference_refs: { type: DataTypes.JSON, allowNull: true },
  result_summary: { type: DataTypes.TEXT, allowNull: true },
  result_refs: { type: DataTypes.JSON, allowNull: true },
  decline_reason: { type: DataTypes.STRING(500), allowNull: true },
  decline_alternatives: { type: DataTypes.JSON, allowNull: true },
  estimated_hours_saved: { type: DataTypes.DECIMAL(5, 2), allowNull: true },
  stop_requested_at: { type: DataTypes.DATE, allowNull: true },
  stop_requested_by_user_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
  stop_reason: { type: DataTypes.STRING(40), allowNull: true },
  // 6단계 — 서버 실행(docs/cue-agent/STAGE6_DESIGN.md §3). exec_place 는 만들 때 정해지고 바뀌지 않는다
  exec_place: { type: DataTypes.ENUM('server', 'pc'), allowNull: false, defaultValue: 'pc' },
  key_source: { type: DataTypes.ENUM('platform', 'workspace', 'personal'), allowNull: true },
  model_tier: { type: DataTypes.ENUM('light', 'standard'), allowNull: true },
  seg: { type: DataTypes.TINYINT, allowNull: false, defaultValue: 0 },
  turns_used: { type: DataTypes.SMALLINT, allowNull: false, defaultValue: 0 },
  cost_usd: { type: DataTypes.DECIMAL(12, 6), allowNull: false, defaultValue: 0 },
  cost_base_usd: { type: DataTypes.DECIMAL(12, 6), allowNull: false, defaultValue: 0 },   // 사람이 «다시» 를 누른 때의 cost_usd — 건당 상한은 (cost_usd − 이 값)
  metered_won: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
  tainted: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  run_log: { type: DataTypes.JSON, allowNull: true },
  fail_code: { type: DataTypes.STRING(40), allowNull: true },
  not_before: { type: DataTypes.DATE, allowNull: true },
}, {
  sequelize, tableName: 'cue_agent_jobs', timestamps: true, underscored: true,
  indexes: [
    { name: 'uq_cue_job_active_task', unique: true, fields: ['active_task_id'] },
    { name: 'uq_cue_job_active_device', unique: true, fields: ['active_device_id'] },
    { name: 'ix_cue_job_runas', fields: ['business_id', 'run_as_user_id', 'status'] },
    { name: 'ix_cue_job_task', fields: ['task_id'] },
    { name: 'ix_cue_job_server', fields: ['exec_place', 'status', 'id'] },
  ],
});

module.exports = CueAgentJob;
