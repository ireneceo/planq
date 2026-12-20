// Cue 연결 프로그램(PC 에서 신호만 받는 쪽) — 짝 1개 = 1행 (docs/cue-agent/STAGE5_DESIGN.md §2-1)
//   ★ 열쇠 평문은 저장하지 않는다(token_hash·pair_code_hash 만) — 응답에 이 행을 통째로 싣지 않는다(화면은 services/cueAgent/launchers.view 한 곳).
//   ★ 깨우기·중지는 순번(wake_seq/stop_seq) — 프로그램이 ack 로 받은 데까지만 비운다(at-least-once).
//   지연 require 로만 쓴다(models/index 에 올리지 않는다 — 다른 Cue 표와 같다).
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class CueAgentLauncher extends Model {}

CueAgentLauncher.init({
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  business_id: { type: DataTypes.INTEGER, allowNull: false },
  user_id: { type: DataTypes.INTEGER, allowNull: false },
  public_id: { type: DataTypes.STRING(40), allowNull: false },
  token_hash: { type: DataTypes.CHAR(64), allowNull: true },
  state: { type: DataTypes.ENUM('pending', 'confirmed', 'revoked'), allowNull: false, defaultValue: 'pending' },
  pair_code_hash: { type: DataTypes.CHAR(64), allowNull: true },
  pair_expires_at: { type: DataTypes.DATE, allowNull: true },
  device_id: { type: DataTypes.BIGINT, allowNull: true },
  platform: { type: DataTypes.ENUM('mac', 'windows', 'linux', 'other'), allowNull: false, defaultValue: 'other' },
  app_version: { type: DataTypes.STRING(40), allowNull: true },
  label: { type: DataTypes.STRING(80), allowNull: true },
  wake_seq: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  acked_seq: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  wake_reason: { type: DataTypes.STRING(20), allowNull: true },
  stop_seq: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  stop_acked_seq: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  run_state: { type: DataTypes.ENUM('idle', 'running'), allowNull: false, defaultValue: 'idle' },
  last_wait_at: { type: DataTypes.DATE, allowNull: true },
  last_result: { type: DataTypes.STRING(30), allowNull: true },
  last_result_at: { type: DataTypes.DATE, allowNull: true },
  fail_streak: { type: DataTypes.TINYINT, allowNull: false, defaultValue: 0 },
  confirmed_at: { type: DataTypes.DATE, allowNull: true },
  revoked_at: { type: DataTypes.DATE, allowNull: true },
}, { sequelize, tableName: 'cue_agent_launchers', timestamps: true, underscored: true });

module.exports = CueAgentLauncher;
