// 근태 «사무실 네트워크 확인» — 새 표 3 + 칸(businesses 3 · business_members 2 · attendance_events 4 · attendance_days 3). 멱등. 2026-12-11.
//   docs/ATTENDANCE_OFFICE_NETWORK_DESIGN.md §2 — 기본 off/NULL = 지금 동작 그대로(판정 안 함). 백필 없음.
//   ★ 순서: PM2 reload 보다 먼저 — 모델이 새 칸을 SELECT 하므로 없으면 로그인·워크스페이스·근태 조회 전체가 500.
// 롤백: additive(기본값 있음·NULL 허용)라 옛 코드에 무해. 코드만 되돌리고 칸·표는 남긴다(sync 가 DROP 하면 판정 기록이 사라진다).
require('dotenv').config();
const { sequelize } = require('../config/database');

const TAG = '[migrate-attendance-office]';
async function hasCol(table, col) {
  const [rows] = await sequelize.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    { replacements: [table, col] });
  return rows.length > 0;
}
async function hasTable(table) {
  const [rows] = await sequelize.query(
    `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`, { replacements: [table] });
  return rows.length > 0;
}
async function addCol(table, col, ddl) {
  if (await hasCol(table, col)) { console.log(`${TAG} ${table}.${col} 이미 있음 — skip`); return; }
  await sequelize.query(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
  console.log(`${TAG} ${table}.${col} 추가`);
}
async function createTable(table, ddl) {
  if (await hasTable(table)) { console.log(`${TAG} ${table} 이미 있음 — skip`); return; }
  await sequelize.query(ddl);
  console.log(`${TAG} ${table} 만듦`);
}

const COLS = [
  ['businesses', 'attendance_office_mode', "ENUM('off','mark','reason') NOT NULL DEFAULT 'off'"],
  ['businesses', 'attendance_office_scope', "ENUM('in','in_out') NOT NULL DEFAULT 'in'"],
  ['businesses', 'attendance_office_enabled_at', 'DATETIME NULL'],
  ['business_members', 'attendance_office_exempt', 'TINYINT(1) NOT NULL DEFAULT 0'],
  ['business_members', 'attendance_office_notice_at', 'DATETIME NULL'],
  ['attendance_events', 'place', "ENUM('office','outside','unknown') NULL"],
  ['attendance_events', 'office_network_id', 'INT NULL'],
  ['attendance_events', 'place_reason', "ENUM('remote','field','trip') NULL"],
  ['attendance_events', 'place_reason_due', 'TINYINT(1) NULL'],
  ['attendance_days', 'place', "ENUM('office','outside','unknown') NULL"],
  ['attendance_days', 'place_reason', "ENUM('remote','field','trip') NULL"],
  ['attendance_days', 'place_reason_due', 'TINYINT(1) NULL'],
];

(async () => {
  try {
    await createTable('attendance_office_networks', `CREATE TABLE attendance_office_networks (
      id INT AUTO_INCREMENT PRIMARY KEY, business_id INT NOT NULL, name VARCHAR(60) NOT NULL, cidr VARCHAR(49) NOT NULL,
      created_by INT NULL, removed_at DATETIME NULL, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL,
      KEY att_office_net_biz (business_id, removed_at),
      CONSTRAINT att_office_net_biz_fk FOREIGN KEY (business_id) REFERENCES businesses(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await createTable('attendance_office_sightings', `CREATE TABLE attendance_office_sightings (
      id INT AUTO_INCREMENT PRIMARY KEY, business_id INT NOT NULL, cidr_hash VARCHAR(64) NOT NULL, user_id INT NOT NULL,
      work_date DATE NOT NULL, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL,
      UNIQUE KEY att_office_sight_uniq (business_id, cidr_hash, user_id, work_date),
      KEY att_office_sight_biz_date (business_id, work_date),
      CONSTRAINT att_office_sight_biz_fk FOREIGN KEY (business_id) REFERENCES businesses(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await createTable('attendance_office_dismissals', `CREATE TABLE attendance_office_dismissals (
      id INT AUTO_INCREMENT PRIMARY KEY, business_id INT NOT NULL, cidr_hash VARCHAR(64) NOT NULL, until DATETIME NOT NULL,
      created_by INT NULL, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL,
      UNIQUE KEY att_office_dismiss_uniq (business_id, cidr_hash),
      CONSTRAINT att_office_dismiss_biz_fk FOREIGN KEY (business_id) REFERENCES businesses(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    for (const [t, c, d] of COLS) await addCol(t, c, d);
    // 검증 — 다시 읽어 하나라도 없으면 실패
    for (const [t, c] of COLS) if (!(await hasCol(t, c))) { console.error(`${TAG} 검증 실패 — ${t}.${c} 없음`); process.exit(1); }
    for (const t of ['attendance_office_networks', 'attendance_office_sightings', 'attendance_office_dismissals']) {
      if (!(await hasTable(t))) { console.error(`${TAG} 검증 실패 — ${t} 없음`); process.exit(1); }
    }
    const [[c]] = await sequelize.query("SELECT SUM(attendance_office_mode <> 'off') AS on_cnt, COUNT(*) AS total FROM businesses");
    console.log(`${TAG} OK — 사무실 확인 켠 워크스페이스 ${c.on_cnt || 0} / ${c.total}`);
    await sequelize.close();
    process.exit(0);
  } catch (e) {
    console.error(`${TAG} 실패:`, e.message);
    process.exit(1);
  }
})();
