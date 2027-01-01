// 마음 날씨 — 하루 한 줄, 주인은 사람(워크스페이스가 아니다). docs/MIND_WEATHER_DESIGN.md 2절 · D158
//   ★ 이 표를 읽고 쓰는 곳은 services/mindWeather 뿐이다(가드 --category=mindweather). 대표·관리자·AI·통계·검색·내보내기에서 부르지 않는다.
//   body_enc 하나에 날씨·말·한마디·이유·도시가 전부 들어 있다(services/mindWeather/seal) — 표를 직접 봐도 무슨 날씨였는지 모른다.
//   business_id 는 «그날 어디서 썼나» 일 뿐 권한 조건이 아니다. 외래 키를 걸지 않는다 — 워크스페이스가 지워져도 기록은 남는다.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class MindWeatherEntry extends Model {}

MindWeatherEntry.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' }, onDelete: 'CASCADE' },
  entry_date: { type: DataTypes.DATEONLY, allowNull: false },
  business_id: { type: DataTypes.INTEGER, allowNull: true },
  body_enc: { type: DataTypes.TEXT, allowNull: false },
  catalog_version: { type: DataTypes.STRING(20), allowNull: false },
}, {
  sequelize, tableName: 'mind_weather_entries', timestamps: true, underscored: true,
  indexes: [{ name: 'mind_weather_entries_day', unique: true, fields: ['user_id', 'entry_date'] }],
});

module.exports = MindWeatherEntry;
