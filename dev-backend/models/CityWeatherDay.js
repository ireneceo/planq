// 도시의 그날 낮 날씨 하나 — 사람과 묶이지 않는다. 받는 곳 services/mindWeather/cityWeather (MET Norway · CC BY 4.0)
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class CityWeatherDay extends Model {}

CityWeatherDay.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  city_key: { type: DataTypes.STRING(40), allowNull: false },
  date: { type: DataTypes.DATEONLY, allowNull: false },
  weather_condition: { type: DataTypes.ENUM('clear', 'cloudy', 'rain', 'snow'), allowNull: false },
  temp: { type: DataTypes.DECIMAL(4, 1), allowNull: true },   // 그 시각 기온 하나(℃)
  source: { type: DataTypes.STRING(20), allowNull: false },
}, {
  sequelize, tableName: 'city_weather_days', timestamps: true, underscored: true,
  indexes: [{ name: 'city_weather_days_day', unique: true, fields: ['city_key', 'date', 'source'] }],
});

module.exports = CityWeatherDay;
