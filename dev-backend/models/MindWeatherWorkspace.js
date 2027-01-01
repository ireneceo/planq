// 마음 날씨 — 워크스페이스별로 따로 정한 켬/끔. 행이 없으면 플랫폼 기본값(platform_settings.mind_weather_default)을 따른다.
//   businesses 칸으로 두지 않는다 — 워크스페이스 응답을 통째로 내주는 길로 이름이 샌다. 판정은 services/mindWeather/flag 한 곳.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class MindWeatherWorkspace extends Model {}

MindWeatherWorkspace.init({
  business_id: { type: DataTypes.INTEGER, primaryKey: true, references: { model: 'businesses', key: 'id' }, onDelete: 'CASCADE' },
  enabled: { type: DataTypes.BOOLEAN, allowNull: false },
  updated_by: { type: DataTypes.INTEGER, allowNull: true },
}, {
  sequelize, tableName: 'mind_weather_workspaces', timestamps: true, underscored: true,
});

module.exports = MindWeatherWorkspace;
