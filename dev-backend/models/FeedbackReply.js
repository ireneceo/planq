const { DataTypes, Model } = require('sequelize');
const { sequelize } = require('../config/database');

// 피드백·문의 답글 기록 — 보낸 답을 하나도 덮어쓰지 않는다 (2026-12-15).
//   Irene: «고객에게 피드백 답변한게 제대로 안들어가고 입력란에만 남아 … 제대로 답글이 가야 해»
//   옛 구조는 답이 feedback_items.admin_response 한 칸이라 두 번째 답(완료 안내)이 첫 답(진행 안내)을 지웠고(#479 — Irene 17:01 답이 19:52 완료 답에 덮임),
//   관리자 화면은 보낸 답을 입력칸에 다시 채워 «보낸 것» 과 «쓰는 중» 이 구별되지 않았다.
//   - 쓰는 문은 services/feedbackRespond 하나(관리자 [답글 저장]·단계 버튼 · scripts/feedback-reply.js 같은 함수).
//   - admin_response 는 «마지막 답» 사본으로 남는다(새 답변 칩·추가 문의 조건·상황판 조회가 그대로 읽는다).
//   - 보고자 응답에는 body·created_at 만(services/feedbackFields REPLY_FIELDS) — 보낸 사람 id 는 싣지 않는다.
//   운영: scripts/migrate-feedback-replies.js(멱등 · 옛 admin_response 를 1줄씩 옮김) — 코드보다 먼저.
class FeedbackReply extends Model {}

FeedbackReply.init({
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  feedback_item_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'feedback_items', key: 'id' }, onDelete: 'CASCADE' },
  body: { type: DataTypes.TEXT, allowNull: false },
  sent_by: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'users', key: 'id' }, onDelete: 'SET NULL' },
  // 이 답과 함께 바뀐 단계(없으면 그대로였음) — 관리자 기록 표시용
  status_after: { type: DataTypes.STRING(20), allowNull: true },
}, {
  sequelize,
  tableName: 'feedback_replies',
  timestamps: true,
  underscored: true,
  indexes: [{ name: 'fr_item_created', fields: ['feedback_item_id', 'created_at'] }],
});

module.exports = FeedbackReply;
