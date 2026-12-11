// 무료 «내 업무 점검» 결과 표 work_check_snapshots — 멱등 (2026-12-11 · docs/diagnosis/WORK_CHECK_DESIGN.md §4)
//   ★ 배포 슬롯에서 sync-database **앞**에 돈다(Fable 완료 검증 FAIL — sync 가 모델로 먼저 만들면 FK·인덱스 없는 표).
//     표가 이미 있으면(sync 가 먼저 만든 경우 포함) 빠진 인덱스·FK 를 채운다 — 이중 방어.
//   지움: 멤버 내보내기(workCheckStore.forgetMember) · 워크스페이스 퍼지(workspacePurge) · 계정 익명화(accountAnonymize).
//     FK CASCADE 는 행 자체가 지워질 때만(워크스페이스 삭제는 soft 라 CASCADE 가 안 돈다 — 그래서 위 세 곳이 지운다).
const { sequelize } = require('../config/database');

const q = (sql, r) => sequelize.query(sql, { replacements: r });
async function one(sql, r) { const [rows] = await q(sql, r); return rows[0] || {}; }
const hasTable = async (t) => Number((await one('SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=?', [t])).n) > 0;
const hasIndex = async (t, i) => Number((await one('SELECT COUNT(*) n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME=?', [t, i])).n) > 0;
const hasFk = async (t, col) => Number((await one(
  "SELECT COUNT(*) n FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=? AND REFERENCED_TABLE_NAME IS NOT NULL", [t, col])).n) > 0;

(async () => {
  const T = 'work_check_snapshots';
  if (!(await hasTable(T))) {
    await q(`
      CREATE TABLE ${T} (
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
    console.log(`+ ${T}`);
  } else {
    console.log(`✓ ${T} 이미 존재 — 빠진 인덱스·FK 확인`);
    if (!(await hasIndex(T, 'wcs_biz_user_time'))) { await q(`ALTER TABLE ${T} ADD KEY wcs_biz_user_time (business_id, user_id, created_at)`); console.log('  + 인덱스 wcs_biz_user_time'); }
    // FK 전에 고아 행을 걷는다(지워진 워크스페이스·사용자 — 있으면 FK 추가가 실패한다)
    await q(`DELETE w FROM ${T} w LEFT JOIN businesses b ON b.id = w.business_id WHERE b.id IS NULL`);
    await q(`DELETE w FROM ${T} w LEFT JOIN users u ON u.id = w.user_id WHERE u.id IS NULL`);
    if (!(await hasFk(T, 'business_id'))) { await q(`ALTER TABLE ${T} ADD CONSTRAINT fk_wcs_biz FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE`); console.log('  + FK fk_wcs_biz'); }
    if (!(await hasFk(T, 'user_id'))) { await q(`ALTER TABLE ${T} ADD CONSTRAINT fk_wcs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`); console.log('  + FK fk_wcs_user'); }
  }
  await sequelize.close();
})().catch(async (e) => { console.error('migrate-work-check 실패:', e.message); try { await sequelize.close(); } catch (_) {} process.exit(1); });
