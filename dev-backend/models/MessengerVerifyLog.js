// 인증 코드 발송 기록 — 받는 번호(해시) 기준 하루 3회 · 계정 분 1·하루 5 · 플랫폼 하루 상한을 DB 로 센다(설계 §11 B5).
//   메모리 한도(costGuard)는 재시작하면 0 이고 번호 축이 없다 — 남의 번호로 코드를 계속 보내는 문이 된다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class MessengerVerifyLog extends Model {}

MessengerVerifyLog.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  channel: { type: DataTypes.ENUM('kakao', 'whatsapp'), allowNull: false },
  phone_hash: { type: DataTypes.STRING(64), allowNull: false },
  status: { type: DataTypes.ENUM('sent', 'failed', 'skipped'), allowNull: false },
  branch: { type: DataTypes.STRING(10), allowNull: true },   // 'paid' | 'trial' — 체험 갈래 하루 몫을 따로 센다(v3 · Fable 차단 2)
}, {
  sequelize, tableName: 'messenger_verify_logs', timestamps: true, underscored: true, updatedAt: false,
  indexes: [{ fields: ['phone_hash', 'created_at'] }, { fields: ['user_id', 'created_at'] }, { fields: ['created_at'] }],
});

module.exports = MessengerVerifyLog;
