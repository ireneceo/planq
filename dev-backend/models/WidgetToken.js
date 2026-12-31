// 위젯 열쇠 — 아이폰 홈·잠금 화면 위젯이 «오늘 요약» 하나만 읽는 자격 (2026-12-08 · docs/IOS_WIDGET_DESIGN.md · Fable 설계 DESIGN-FIX).
//   위젯 확장은 앱 밖 프로세스라 로그인 쿠키·JS 토큰을 못 쓴다 → 앱이 로그인한 채로 이 열쇠를 받아 키체인에 넣는다.
//   ★ api_tokens(MCP 읽기) 를 쓰지 않는다 — mcp/server.js 가 scopes 를 보지 않아 위젯 열쇠가 MCP 전체 읽기 열쇠가 된다.
//   열쇠 = (사람 × 워크스페이스 × 기기). 평문은 발급 응답에 1회만, DB 엔 sha256. 받는 문은 GET /api/widget/summary 와, can_act 열쇠만 POST /api/widget/tasks/:id/check(2026-12-31).
//   판정·회수는 services/widgetTokens.js 한 곳.
//   purpose(2026-12-23) — 'widget' = 요약(GET /summary)만 · 'presence' = 뒤에서 하는 사무실 도착 확인(POST /presence)만. 서로의 문은 못 연다.
//     docs/ATTENDANCE_ARRIVAL_DESIGN.md §9 (Fable 설계)
const { Model, DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

class WidgetToken extends Model {}

WidgetToken.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'users', key: 'id' } },
  business_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'businesses', key: 'id' } },
  device_id: { type: DataTypes.STRING(64), allowNull: false },   // 앱이 만든 무작위 값(키체인) — 같은 기기 재발급 = 옛 행 회수
  login_device_id: { type: DataTypes.INTEGER, allowNull: true },   // 발급받은 로그인 기기 — 그 기기를 끊으면 같이 닫는다
  purpose: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'widget' },
  can_act: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },   // 위젯 «완료 체크» 를 누를 수 있는 열쇠(새 앱이 act 로 받은 것만) — 옛 열쇠는 읽기만
  token_hash: { type: DataTypes.STRING(64), allowNull: false },  // sha256(평문). 평문은 DB 에 없다
  expires_at: { type: DataTypes.DATE, allowNull: false },        // 발급 + 30일 (앱을 열면 다시 발급)
  last_used_at: { type: DataTypes.DATE, allowNull: true },
  revoked_at: { type: DataTypes.DATE, allowNull: true },
  revoked_reason: { type: DataTypes.STRING(32), allowNull: true }, // logout·rotated·password_reset·suspended·account_deleted·anonymized·admin
}, {
  sequelize,
  tableName: 'widget_tokens',
  timestamps: true,
  underscored: true,
  indexes: [
    { unique: true, fields: ['token_hash'] },
    { fields: ['user_id', 'device_id'] },
    { name: 'widget_tokens_user_device_purpose', fields: ['user_id', 'device_id', 'purpose'] },
  ],
});

module.exports = WidgetToken;
