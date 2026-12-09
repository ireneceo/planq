const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class Conversation extends Model {}

Conversation.init({
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  business_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'businesses', key: 'id' }
  },
  client_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'clients', key: 'id' }
  },
  title: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  status: {
    type: DataTypes.ENUM('active', 'archived'),
    defaultValue: 'active'
  },
  last_message_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  // ─── Cue 제어 ───
  // 이 대화방에서 Cue 활동 여부 (사람이 명시적으로 멈추면 false)
  cue_enabled: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
    allowNull: false
  },
  // 방별 Cue 답변 방식 — NULL = 워크스페이스 설정(businesses.cue_mode) 따름. «답하지 않음» 은 cue_enabled=false.
  //   판정은 services/cueReplyMode.resolveCueReplyMode 한 곳(2026-12-09 Fable 설계). 고객 응답에는 싣지 않는다.
  cue_reply_mode: {
    type: DataTypes.ENUM('auto', 'draft'),
    allowNull: true,
    defaultValue: null
  },
  // 사람이 타이핑 중일 때 해당 턴 스킵용 임시 억제 타임스탬프
  cue_suppressed_until: {
    type: DataTypes.DATE,
    allowNull: true
  },
  // 고객 히스토리 자동 요약 마지막 갱신 시점
  last_ai_summary_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  // ─── Phase 5 프로젝트 중심 확장 ───
  project_id: {
    type: DataTypes.BIGINT,
    allowNull: true
  },
  // 'platform' = PlanQ 안내방(워크스페이스당 하나, 2026-11-04) — 판정은 access_scope.isPlatformConversation 한 곳.
  // 프로젝트 방에서만 뜻이 있다 — 1 = «이 프로젝트 멤버는 모두 이 방에 들어온다»(멤버가 되는 순간·켜는 순간에만 넣는다).
  //   0 = 직접 초대한 사람만. 고객방·따로 만든 방은 기본 0 (2026-11-24 docs/PROJECT_ROOM_MEMBERSHIP_DESIGN.md · Fable 판정).
  project_auto_join: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false
  },
  channel_type: {
    type: DataTypes.ENUM('customer', 'internal', 'group', 'platform'),
    defaultValue: 'internal'
  },
  display_name: {
    type: DataTypes.STRING(200),
    allowNull: true
  },
  auto_extract_enabled: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  last_extracted_message_id: {
    type: DataTypes.BIGINT,
    allowNull: true
  },
  last_extracted_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  extraction_in_progress_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  // 번역 표시 — 토글 ON 시 발송 시점부터 신규 메시지만 자동 번역 (Q note 패턴).
  // 과거 메시지는 번역 안 함 (단순 정책).
  translation_enabled: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false
  },
  // 정확히 2-원소 배열, 서로 다른 언어. 예: ["ko","en"]
  translation_languages: {
    type: DataTypes.JSON,
    allowNull: true
  },
  // 채팅방 soft delete — 메시지 정책 (is_deleted) 과 동일 패턴.
  // NOT NULL 이면 list/검색에서 제외, 메시지/참가자 row 보존 (감사 + 복구 여지).
  // hard delete 는 platform_admin 별도 도구 (현재 미제공).
  archived_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  archived_by_user_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'users', key: 'id' },
  },
}, {
  sequelize,
  tableName: 'conversations',
  timestamps: true,
  underscored: true
});

module.exports = Conversation;
