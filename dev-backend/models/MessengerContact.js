// 메신저(카카오톡·WhatsApp) 알림 받을 번호 — 사람 단위(워크스페이스 무관). 켜고 끄기는 워크스페이스별 notification_prefs.
//   설계 docs/messenger-integration/STEP1_OUTBOUND_NOTIFY_DESIGN.md §3 · §11 B5.
//   ★ 번호 전체는 응답으로 내보내지 않는다 — services/messenger/phone.maskPhone 만. 인증 코드는 해시로만.
//   (user_id, channel) 살아 있는 행(revoked_at NULL)은 1개 — 서비스가 지킨다(MySQL 은 NULL 낀 unique 를 못 건다).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class MessengerContact extends Model {}

MessengerContact.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
  channel: { type: DataTypes.ENUM('kakao', 'whatsapp'), allowNull: false },
  phone_e164: { type: DataTypes.STRING(255), allowNull: false },
  phone_hash: { type: DataTypes.STRING(64), allowNull: false },   // 같은 번호 찾기·번호 기준 한도(원문 없이)
  consent_at: { type: DataTypes.DATE, allowNull: true },
  verified_at: { type: DataTypes.DATE, allowNull: true },          // NULL = 코드 확인 전
  verify_code_hash: { type: DataTypes.STRING(64), allowNull: true },
  verify_expires_at: { type: DataTypes.DATE, allowNull: true },
  verify_attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  fail_streak: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },   // 받는 쪽 문제로 연속 실패 — 3이면 needs_check
  needs_check: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  revoked_at: { type: DataTypes.DATE, allowNull: true },
  revoked_reason: { type: DataTypes.STRING(40), allowNull: true },  // user · taken_over · account_deleted
}, {
  sequelize, tableName: 'messenger_contacts', timestamps: true, underscored: true,
  indexes: [
    { fields: ['user_id', 'channel'] },
    { fields: ['phone_hash', 'channel'] },
  ],
});

module.exports = MessengerContact;
