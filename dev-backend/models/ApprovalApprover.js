// 결재자 지정 (2026-12-07) — 휴가 · 근태 본인 수정 · 참여 신청을 «누가 결정하나». 설계 docs/APPROVERS_DESIGN.md
//
// ★ 행이 0개면 그 종류는 지금 그대로(대표·관리자 누구나). 판정은 services/approvers.js 한 곳 — 라우트가 이 표를 직접 읽지 않는다.
// ★ 유효 결재자 = 지정 ∩ 지금 활성 owner/admin. 나가거나 member 로 내려간 사람의 행은 남지만 읽을 때 빠진다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class ApprovalApprover extends Model {}

ApprovalApprover.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' } },
  // 'leave' | 'attendance_fix' | 'join' — 서버 화이트리스트(services/approvers.KINDS). ENUM 이 아닌 까닭: 운영 ENUM ALTER 를 피한다.
  kind: { type: DataTypes.STRING(32), allowNull: false },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' } },
  created_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' } },
}, {
  sequelize,
  modelName: 'ApprovalApprover',
  tableName: 'approval_approvers',
  timestamps: true,
  updatedAt: false,
  underscored: true,
  indexes: [{ unique: true, fields: ['business_id', 'kind', 'user_id'], name: 'approval_approvers_biz_kind_user' }],
});

module.exports = ApprovalApprover;
