// 메신저 알림 개인 설정 — 안 읽으면 몇 분 뒤 · 밤 10시~아침 8시 안 받기 (설계 §11 비차단 5). 행이 없으면 기본(5분·끔).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class MessengerSetting extends Model {}

MessengerSetting.init({
  user_id: { type: DataTypes.INTEGER, primaryKey: true, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
  delay_min: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 5 },   // 1 · 5 · 30
  quiet_on: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false }, // 22~08 (users.timezone, 없으면 Asia/Seoul)
  account_on: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }, // 결제·체험 안내(대표) — 기본 켬, 끌 수 있음(v3 §1 · Irene 12-14 «권고대로»)
}, { sequelize, tableName: 'messenger_settings', timestamps: true, underscored: true });

MessengerSetting.DELAYS = [1, 5, 30];

module.exports = MessengerSetting;
