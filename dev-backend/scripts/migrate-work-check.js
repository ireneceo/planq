// 무료 «내 업무 점검» 결과 표 work_check_snapshots — 멱등 (2026-12-11 · docs/diagnosis/WORK_CHECK_DESIGN.md §4)
//   지움: 워크스페이스·사용자가 지워지면 FK CASCADE. 멤버가 나가면 services/workCheckStore.forgetMember 가 지운다.
const { sequelize } = require('../config/database');

async function hasTable(table) {
  const [r] = await sequelize.query(
    'SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=:t',
    { replacements: { t: table } });
  return Number(r[0].n) > 0;
}

(async () => {
  if (await hasTable('work_check_snapshots')) {
    console.log('✓ work_check_snapshots 이미 존재 — skip');
  } else {
    await sequelize.query(`
      CREATE TABLE work_check_snapshots (
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        business_id INT NOT NULL,
        user_id INT NOT NULL,
        source VARCHAR(20) NOT NULL,
        period_start DATETIME NULL,
        period_end DATETIME NULL,
        metrics JSON NULL,
        prescriptions JSON NULL,
        interests JSON NULL,
        created_at DATETIME NOT NULL,
        KEY wcs_biz_user_time (business_id, user_id, created_at),
        CONSTRAINT fk_wcs_biz FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
        CONSTRAINT fk_wcs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log('+ work_check_snapshots');
  }
  await sequelize.close();
})().catch(async (e) => { console.error('migrate-work-check 실패:', e.message); try { await sequelize.close(); } catch (_) {} process.exit(1); });
