// 고객 채팅방 저절로 안 만들기 — project_clients.join_conversation_id 칸 1개. 멱등. 2026-12-14 (docs/CUSTOMER_ROOM_CREATION_DESIGN.md §6·§7)
//
// ★ 배포 순서: 이 스크립트(DB) → PM2 reload. ProjectClient 모델이 새 칸을 SELECT 하므로 칸 없이 새 백엔드가 뜨면 프로젝트 고객 조회가 500.
// ★ 데이터 백필 없음 — NULL = «골라 둔 방 없음».
// ★ 롤백은 코드만. 칸은 남긴다 — 모델 선언을 되돌리면 sync alter 가 칸을 DROP 한다.
require('dotenv').config();
const { sequelize } = require('../config/database');
const TAG = '[migrate-project-client-join-room]';

(async () => {
  try {
    const [rows] = await sequelize.query(
      `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'project_clients' AND COLUMN_NAME = 'join_conversation_id'`);
    if (Number(rows[0].n) > 0) {
      console.log(`${TAG} = project_clients.join_conversation_id 이미 있음`);
    } else {
      await sequelize.query('ALTER TABLE project_clients ADD COLUMN join_conversation_id BIGINT NULL');
      console.log(`${TAG} + project_clients.join_conversation_id 추가`);
    }
    console.log(`${TAG} done`);
    process.exit(0);
  } catch (e) {
    console.error(`${TAG} FAIL`, e.message);
    process.exit(1);
  }
})();
