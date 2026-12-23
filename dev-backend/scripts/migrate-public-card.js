// 공개 페이지 «멤버 소개» 본인 동의 — business_members.public_card_id INT NULL(FK name_cards ON DELETE SET NULL) · public_card_at DATETIME NULL. 멱등. 2026-12-23
//   설계 docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §12. 백필 없음 — 배포 순간 공개되는 사람 0.
//   모델(BusinessMember)이 SELECT 하므로 PM2 reload 전. name_cards 표가 먼저(migrate-name-cards.js 다음 슬롯).
//   롤백: 코드만 되돌리고 칸은 남긴다.
require('dotenv').config();
const { sequelize } = require('../config/database');

async function has(sql, rep) { const [rows] = await sequelize.query(sql, { replacements: rep }); return rows.length > 0; }
const col = (name) => has("SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='business_members' AND COLUMN_NAME=?", [name]);

(async () => {
  try {
    for (const [name, ddl] of [['public_card_id', 'INT NULL'], ['public_card_at', 'DATETIME NULL']]) {
      if (await col(name)) { console.log(`[migrate-public-card] ${name} 이미 있음 — skip`); continue; }
      await sequelize.query(`ALTER TABLE business_members ADD COLUMN ${name} ${ddl}`);
      console.log(`[migrate-public-card] business_members.${name} 추가`);
    }
    const fk = await has("SELECT 1 FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME='bm_public_card_fk'");
    if (!fk) {
      await sequelize.query('ALTER TABLE business_members ADD CONSTRAINT bm_public_card_fk FOREIGN KEY (public_card_id) REFERENCES name_cards(id) ON DELETE SET NULL');
      console.log('[migrate-public-card] FK 추가');
    }
    if (!(await col('public_card_id')) || !(await col('public_card_at'))) { console.error('[migrate-public-card] 검증 실패 — 칸 없음'); process.exit(1); }
    console.log('[migrate-public-card] OK');
    await sequelize.close();
    process.exit(0);
  } catch (e) {
    console.error('[migrate-public-card] 실패:', e.message);
    process.exit(1);
  }
})();
