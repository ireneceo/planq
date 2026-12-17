const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class TaskCandidate extends Model {}

TaskCandidate.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  // 독립 대화 + (N+87 Phase B) 메일 스레드 후보 지원 → conversation_id nullable.
  //   스코프 = conversation_id OR email_thread_id (택일).
  project_id: { type: DataTypes.BIGINT, allowNull: true },
  conversation_id: { type: DataTypes.INTEGER, allowNull: true },
  email_thread_id: { type: DataTypes.INTEGER, allowNull: true }, // N+87 — 메일 스레드 후보
  // N+88 — Q Note 세션 후보 (cross-DB: qnote 는 SQLite). business_id 직접 저장 (tenant 격리 — 다른 스코프는 linked 엔티티로 해석하지만 qnote 는 MySQL 에 없음).
  qnote_session_id: { type: DataTypes.INTEGER, allowNull: true },
  business_id: { type: DataTypes.BIGINT, allowNull: true },
  // 2026-12-17 대화 내보내기 파일 후보(docs/messenger-integration/STEP2_INBOUND_FOUNDATION_DESIGN.md §11) — 출처 = 그 파일. business_id 직접 저장.
  //   보기 = 뽑은 사람만 ∧ 지금도 그 파일을 읽음 ∧ 파일 살아 있음(services/candidateAccess). 운영 칸: scripts/migrate-chat-export-extract.js
  source_file_id: { type: DataTypes.INTEGER, allowNull: true },
  extracted_at: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  extracted_by_user_id: { type: DataTypes.INTEGER, allowNull: true },
  // Q note 후보의 세션 주인(뽑을 때 q-note 가 «이 사람 것» 이라고 답했을 때만 = 뽑은 사람). 공유받은 노트에서 남이 뽑으면 NULL —
  //   주인 목록에 남이 넣은 후보가 끼지 않는다. 판정 services/noteCandidateAccess (2026-12-07 Phase 2 ①).
  owner_user_id: { type: DataTypes.INTEGER, allowNull: true },
  source_message_ids: { type: DataTypes.JSON, allowNull: true },  // 채팅 메시지 id (email 이면 null)
  source_email_message_ids: { type: DataTypes.JSON, allowNull: true }, // N+87 — 메일 메시지 id
  source_line_keys: { type: DataTypes.JSON, allowNull: true },  // 대화 파일 줄 지문 ['f:…'] (services/chatExportParse.lineKey)
  title: { type: DataTypes.STRING(300), allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: true },
  guessed_role: { type: DataTypes.STRING(50), allowNull: true },
  guessed_assignee_user_id: { type: DataTypes.INTEGER, allowNull: true },
  guessed_due_date: { type: DataTypes.DATEONLY, allowNull: true },
  similar_task_id: { type: DataTypes.INTEGER, allowNull: true },
  recurrence_hint: { type: DataTypes.STRING(20), allowNull: true },
  status: {
    type: DataTypes.ENUM('pending', 'registered', 'merged', 'rejected'),
    defaultValue: 'pending',
  },
  registered_task_id: { type: DataTypes.INTEGER, allowNull: true },
  resolved_at: { type: DataTypes.DATE, allowNull: true },
  resolved_by_user_id: { type: DataTypes.INTEGER, allowNull: true },
  // N+36 옵션 D — 만료 정책. 30일 이전 pending 후보는 cron 이 hidden_at 마크 (기본 list 에서 숨김).
  // 90일 이전 + status='rejected' 또는 hidden_at>60일 → cron 이 hard delete.
  // "이전 후보 보기" 토글로 hidden_at 무관 회복 가능.
  hidden_at: { type: DataTypes.DATE, allowNull: true },
  // 2026-12-07 덩어리 제안 (docs/TASK_CANDIDATE_MERGE_DESIGN.md B) — 같은 추출 묶음 안에서 «한 가지 일로 보이는» 후보끼리 같은 값.
  //   AI 는 제안만, 합치기는 사람이 확정(POST /api/task-candidates/merge-register). 운영 칸: scripts/migrate-candidate-bundle.js
  bundle_key: { type: DataTypes.STRING(64), allowNull: true },
  bundle_title: { type: DataTypes.STRING(300), allowNull: true },
  // 2026-12-07 2-C 정리 재료(PHASE2_2C_CANDIDATES_DESIGN.md R9) — 행은 90일 뒤 지워지고 사유·고친 칸은 work_events 에 2년 남는다.
  //   운영 칸: scripts/migrate-candidate-triage.js
  reject_reason: { type: DataTypes.STRING(20), allowNull: true },   // done | not_task | duplicate | other (candidateActions.REJECT_REASONS)
  edited_fields: { type: DataTypes.STRING(60), allowNull: true },   // title,assignee,due
}, {
  sequelize,
  tableName: 'task_candidates',
  timestamps: false,
  underscored: true,
});

module.exports = TaskCandidate;
