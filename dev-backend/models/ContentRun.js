// 상황판이 보고하는 실행 결과 — «자동 운영» 화면 «마지막 실행» (docs/SNS_MARKETING_STRATEGY.md §3.3).
//   kind plan(주간 계획) · attest(품질 검사) · report(주간 보고). attest 는 같은 열쇠가 24시간 안에 연 실행을 가리켜야 받는다(F3-4).
//   message 는 상황판이 쓴 글 — 화면은 글자로만 그린다(HTML 아님). counts 는 숫자만.
const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

class ContentRun extends Model {}

ContentRun.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  kind: { type: DataTypes.ENUM('plan', 'attest', 'report'), allowNull: false },
  key_id: { type: DataTypes.INTEGER, allowNull: true },
  started_at: { type: DataTypes.DATE, allowNull: false },
  finished_at: { type: DataTypes.DATE, allowNull: true },
  ok: { type: DataTypes.BOOLEAN, allowNull: true },
  counts: { type: DataTypes.JSON, allowNull: true },
  message: { type: DataTypes.TEXT, allowNull: true },
}, {
  sequelize,
  tableName: 'content_runs',
  timestamps: true,
  underscored: true,
  indexes: [{ fields: ['kind', 'started_at'], name: 'content_runs_kind_started' }, { fields: ['key_id'], name: 'content_runs_key' }],
});

module.exports = ContentRun;
