// 드라이브 «원본 연결» 1단계 — storage_provider 값 'gdrive_link' · files.link_* 5칸 · task_attachments.file_id. 멱등 · 더하기만.
//   docs/DRIVE_LINK_DESIGN.md §4-1
// ★ 순서: PM2 reload 보다 먼저 — File·TaskAttachment 모델이 새 칸을 SELECT 하므로 없으면 파일함·업무 첨부 조회가 전부 500.
// 되돌리기: 코드만 되돌린다 — 칸·값이 남아도 옛 코드는 그대로 돈다(기존 행은 한 줄도 안 바뀐다).
require('dotenv').config();
const { sequelize } = require('../config/database');
const TAG = '[migrate-drive-link]';

async function columnType(table, column) {
  const [rows] = await sequelize.query(
    `SELECT COLUMN_TYPE t, IS_NULLABLE n, COLUMN_DEFAULT d FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table AND COLUMN_NAME = :column`,
    { replacements: { table, column } });
  return rows[0] || null;
}

const COLUMNS = [
  ['files', 'link_audience', "ENUM('planq','google') NULL"],
  ['files', 'link_account', "ENUM('workspace','personal') NULL"],
  ['files', 'link_status', "ENUM('ok','trashed','no_access','reconnect') NULL"],
  ['files', 'link_modified_at', 'DATETIME NULL'],
  ['files', 'link_checked_at', 'DATETIME NULL'],
  ['task_attachments', 'file_id', 'INT NULL'],
];

(async () => {
  try {
    for (const table of ['files', 'task_attachments', 'message_attachments']) {
      const col = await columnType(table, 'storage_provider');
      if (!col) throw new Error(`${table}.storage_provider 없음`);
      if (/'gdrive_link'/.test(col.t)) { console.log(TAG, `${table}.storage_provider 이미 있음`); continue; }
      // 지금 DB 의 값 목록 **끝에** 붙인다 — 목록을 여기 다시 적으면 DB 에만 있는 값이 사라진다. 끝에 붙이면 기존 행의 저장값은 그대로다.
      const type = col.t.replace(/\)\s*$/, ",'gdrive_link')");
      const nul = col.n === 'YES' ? 'NULL' : 'NOT NULL';
      const def = col.d == null ? '' : ` DEFAULT ${sequelize.escape(col.d)}`;
      await sequelize.query(`ALTER TABLE ${table} MODIFY COLUMN storage_provider ${type} ${nul}${def}`);
      console.log(TAG, `${table}.storage_provider 에 gdrive_link 더함`);
    }
    for (const [table, column, ddl] of COLUMNS) {
      if (await columnType(table, column)) { console.log(TAG, `${table}.${column} 이미 있음`); continue; }
      await sequelize.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
      console.log(TAG, `${table}.${column} 만듦`);
    }
    const [idx] = await sequelize.query("SHOW INDEX FROM task_attachments WHERE Key_name = 'task_attachments_file_id'");
    if (idx.length) console.log(TAG, 'task_attachments_file_id 이미 있음');
    else { await sequelize.query('CREATE INDEX task_attachments_file_id ON task_attachments (file_id)'); console.log(TAG, 'task_attachments_file_id 만듦'); }
    // 변경 알림·삭제 그물이 Drive id 로 찾는다 — 그물은 워크스페이스를 모르고 찾으므로 external_id 가 맨 앞이어야 한다
    const [ext] = await sequelize.query("SHOW INDEX FROM files WHERE Column_name = 'external_id' AND Seq_in_index = 1");
    if (ext.length) console.log(TAG, `files.external_id 인덱스 이미 있음(${ext[0].Key_name})`);
    else { await sequelize.query('CREATE INDEX files_external_id ON files (external_id)'); console.log(TAG, 'files_external_id 만듦'); }

    for (const table of ['files', 'task_attachments', 'message_attachments']) {
      if (!/'gdrive_link'/.test((await columnType(table, 'storage_provider')).t)) throw new Error(`${table} 값 없음`);
    }
    for (const [table, column] of COLUMNS) if (!(await columnType(table, column))) throw new Error(`${table}.${column} 없음`);
    console.log(TAG, 'OK'); process.exit(0);
  } catch (e) { console.error(TAG, 'FAIL', e.message); process.exit(1); }
})();
