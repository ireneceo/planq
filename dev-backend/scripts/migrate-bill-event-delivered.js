// 2026-12-07 bill_events.event_type ENUM 끝에 'delivered' 추가 — 멱등.
//   services/invoiceDelivery 가 청구서 전달 결과(채팅·메일 sent/failed)를 이 값으로 쓰는데
//   ENUM 에 없어 매번 저장이 실패했다(조용히, 0행). 끝에 붙이기만 하므로 기존 행·순서 불변.
//   ★ 코드보다 먼저 돌려도 되고 나중이어도 된다(그 전까지는 지금처럼 기록만 실패).
//   사용: node scripts/migrate-bill-event-delivered.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');

const DRY = process.argv.includes('--dry');
const TAG = '[migrate-bill-event-delivered]';

(async () => {
  try {
    const [rows] = await sequelize.query("SHOW COLUMNS FROM `bill_events` LIKE 'event_type'");
    const type = rows[0] && rows[0].Type;
    if (!type) throw new Error('bill_events.event_type 없음');
    if (type.includes("'delivered'")) { console.log(`${TAG} 이미 있음 — skip`); process.exit(0); }
    const next = type.replace(/\)\s*$/, ",'delivered')");
    if (DRY) { console.log(`${TAG} (dry) ${type} → ${next}`); process.exit(0); }
    await sequelize.query(`ALTER TABLE \`bill_events\` MODIFY COLUMN \`event_type\` ${next} NOT NULL`);
    console.log(`${TAG} 추가 완료`);
    process.exit(0);
  } catch (e) {
    console.error(`${TAG} 실패:`, e.message);
    process.exit(1);
  }
})();
