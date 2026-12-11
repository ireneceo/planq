// PlanQ 안내방 상태 — 워크스페이스당 하나(2026-11-04, docs/PLANQ_GUIDE_ROOM_DESIGN.md §1).
// 대화 자체는 conversations(channel_type 'platform')에 있고, 이 표는 그 방의 «운영 상태» 만 든다.
// 쓰는 곳은 services/supportRoom.js 하나. 운영 스키마는 scripts/migrate-support-room.js.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class SupportRoom extends Model {}

SupportRoom.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, unique: 'uq_support_rooms_business' },
  conversation_id: { type: DataTypes.INTEGER, allowNull: false, unique: 'uq_support_rooms_conversation' },
  human_requested_at: { type: DataTypes.DATE, allowNull: true, comment: '고객이 «사람에게 묻기» 를 누른 시각 — 관리자가 답하면 비운다' },
  cue_muted_until: { type: DataTypes.DATE, allowNull: true, comment: '관리자가 말한 뒤 Cue 가 끼어들지 않는 시각' },
  nudges_off_at: { type: DataTypes.DATE, allowNull: true, comment: '«기능 안내 끄기» — PlanQ 가 먼저 거는 말 전부(기능 안내 + 앞으로의 제안 메시지)를 멈춘다' },
  admin_last_read_at: { type: DataTypes.DATE, allowNull: true },
  // «기능 안내»(2026-12-11, docs/GUIDE_ROOM_FEATURE_TOUR_DESIGN.md) — 운영 스키마 scripts/migrate-support-room-tour.js
  tour_intro_at: { type: DataTypes.DATE, allowNull: true, comment: '첫 말 걸기(tour_intro)를 쓴 시각 — 조건부 UPDATE 로 한 번만' },
  last_tip_at: { type: DataTypes.DATE, allowNull: true, comment: 'Cue 기능 안내 마지막 한 줄 — 방당 하루 1줄의 원자적 문' },
  tour_tips_sent: { type: DataTypes.JSON, allowNull: true, comment: '보낸 메뉴 팁 키 배열(방 단위 · 누가 열었는지 없음)' },
}, {
  sequelize,
  tableName: 'support_rooms',
  timestamps: true,
  underscored: true,
});

module.exports = SupportRoom;
