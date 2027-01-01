// 마음 날씨 — 개인 설정과 «오늘 물었나» 표시(무엇을 골랐는지는 없다). docs/MIND_WEATHER_DESIGN.md 2절
//   ★ services/mindWeather 밖에서 읽지 않는다(가드 --category=mindweather).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class MindWeatherPref extends Model {}

MindWeatherPref.init({
  user_id: { type: DataTypes.INTEGER, primaryKey: true, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
  started_at: { type: DataTypes.DATE, allowNull: true },
  mode: { type: DataTypes.ENUM('today', 'diary'), allowNull: false, defaultValue: 'today' },   // today = 서버에 저장하지 않는다
  consent_version: { type: DataTypes.STRING(20), allowNull: true },
  consent_at: { type: DataTypes.DATE, allowNull: true },
  ask_on: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
  stop_asked_at: { type: DataTypes.DATE, allowNull: true },   // «그만 물어볼까요?» 는 평생 한 번
  shown_date: { type: DataTypes.DATEONLY, allowNull: true },
  shown_at: { type: DataTypes.DATE, allowNull: true },
  closed_date: { type: DataTypes.DATEONLY, allowNull: true },
  answered_date: { type: DataTypes.DATEONLY, allowNull: true },
  missed_days: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },   // 직접 닫은 날만 센다
  city_key: { type: DataTypes.STRING(40), allowNull: true },
  helps_enc: { type: DataTypes.TEXT, allowNull: true },   // «나에게 잘 듣는 방법»
}, {
  sequelize, tableName: 'mind_weather_prefs', timestamps: true, underscored: true,
});

module.exports = MindWeatherPref;
