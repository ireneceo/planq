// 2026-12-06 SNS 발송 단계 2 (docs/SNS_PUBLISH_DESIGN.md §3~5 · docs/DEMO_VIDEO_DESIGN.md §21.4·§21.8 차단 3·4) — 멱등.
//
//   ① social_posts.sending_at · heartbeat_at (sending 점유 시각 · 진행 신호 — 시한 판정)
//   ② platform_settings.social_ready JSON · social_daily_quota INT (채널별 «자동 발송 준비됨» · 계정당 하루 몫)
//   ③ ephemeral_tokens.kind ENUM 끝에 social_oauth_state · social_media append (옛 값 순서 유지)
//   ★ **코드보다 먼저** 돈다(배포 슬롯 — PM2 reload 앞, migrate-social.js · migrate-marketing-videos.js 뒤).
//     모델이 새 칸을 SELECT 하므로 코드가 먼저 나가면 SNS 화면·platform_settings 읽기가 500 이 된다.
//   롤백: 코드 revert 만. 칸·ENUM 값 잔존은 무해.
//
//   사용: node scripts/migrate-social-stage2.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');

const DRY = process.argv.includes('--dry');
const TAG = '[migrate-social-stage2]';
const KINDS = ['social_oauth_state', 'social_media'];

async function addColumn(table, column, ddl) {
  const [rows] = await sequelize.query(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, { replacements: [column] });
  if (rows.length) { console.log(`${TAG} ${table}.${column} 이미 있음 — skip`); return false; }
  const sql = `ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${ddl}`;
  if (DRY) { console.log(`${TAG} (dry) ${sql}`); return true; }
  await sequelize.query(sql);
  console.log(`${TAG} ${table}.${column} 추가`);
  return true;
}

async function colType(table, col) {
  const [rows] = await sequelize.query(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, { replacements: [table, col] });
  return rows[0] ? String(rows[0].COLUMN_TYPE) : null;
}

(async () => {
  try {
    await addColumn('social_posts', 'sending_at', 'DATETIME NULL');
    await addColumn('social_posts', 'heartbeat_at', 'DATETIME NULL');
    await addColumn('platform_settings', 'social_ready', 'JSON NULL');
    await addColumn('platform_settings', 'social_daily_quota', 'INT NOT NULL DEFAULT 1');

    const k = await colType('ephemeral_tokens', 'kind');
    if (!k) throw new Error('ephemeral_tokens.kind 없음');
    const add = KINDS.filter((x) => !k.includes(`'${x}'`));
    if (add.length) {
      const vals = k.replace(/^enum\(/i, '').replace(/\)$/, '');
      const sql = `ALTER TABLE ephemeral_tokens MODIFY COLUMN kind ENUM(${vals},${add.map((x) => `'${x}'`).join(',')}) NOT NULL`;
      if (DRY) console.log(`${TAG} (dry) ${sql}`);
      else { await sequelize.query(sql); console.log(`${TAG} ephemeral_tokens.kind 추가:`, add.join(', ')); }
    } else console.log(`${TAG} ephemeral kind 이미 있음 — skip`);
    console.log(`${TAG} 끝${DRY ? ' (dry)' : ''}`);
    process.exit(0);
  } catch (e) {
    console.error(`${TAG} 실패:`, e.message);
    process.exit(1);
  }
})();
