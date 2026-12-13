// 2026-12-12 SNS 통합 자동 운영 (docs/SNS_AUTOPILOT_DESIGN.md §7) — 멱등.
//
//   social_posts.attempt_count TINYINT NOT NULL DEFAULT 0   자동 재시도 횟수(§3.3)
//   social_posts.next_attempt_at DATETIME NULL              다음 시도 시각(§3.3)
//   social_posts.video_project_id INT NULL + UNIQUE social_posts_upload_unique (video_project_id, provider, angle)
//                                                           유튜브 올리기 게시물의 대상 요청(§2.3 — 다른 게시물은 NULL 이라 UNIQUE 에 안 걸린다)
//   ENUM 은 안 바꾼다 — social_accounts.provider·social_posts.provider 에 'youtube' 가 처음부터 있다(migrate-social.js).
//   ★ **코드보다 먼저** 돈다(배포 슬롯 — PM2 reload 앞, migrate-social-stage2.js 뒤). 모델이 새 칸을 SELECT 하므로 코드가 먼저 나가면 SNS 화면이 500.
//   롤백: 코드 revert 만. 칸·인덱스 잔존은 무해.
//
//   사용: node scripts/migrate-social-autopilot.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');

const DRY = process.argv.includes('--dry');
const TAG = '[migrate-social-autopilot]';

async function addColumn(table, column, ddl) {
  const [rows] = await sequelize.query(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, { replacements: [column] });
  if (rows.length) { console.log(`${TAG} ${table}.${column} 이미 있음 — skip`); return false; }
  const sql = `ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${ddl}`;
  if (DRY) { console.log(`${TAG} (dry) ${sql}`); return true; }
  await sequelize.query(sql);
  console.log(`${TAG} ${table}.${column} 추가`);
  return true;
}

async function addUnique(table, name, cols) {
  const [rows] = await sequelize.query(`SHOW INDEX FROM \`${table}\` WHERE Key_name = ?`, { replacements: [name] });
  if (rows.length) { console.log(`${TAG} ${table}.${name} 이미 있음 — skip`); return false; }
  const sql = `ALTER TABLE \`${table}\` ADD UNIQUE INDEX \`${name}\` (${cols.map((c) => `\`${c}\``).join(', ')})`;
  if (DRY) { console.log(`${TAG} (dry) ${sql}`); return true; }
  await sequelize.query(sql);
  console.log(`${TAG} ${table}.${name} 추가`);
  return true;
}

(async () => {
  try {
    await addColumn('social_posts', 'attempt_count', 'TINYINT NOT NULL DEFAULT 0');
    await addColumn('social_posts', 'next_attempt_at', 'DATETIME NULL');
    await addColumn('social_posts', 'video_project_id', 'INT NULL');
    // 2026-12-13 migrate-social-lang.js 가 이 키를 (video_project_id, provider, lang, angle) 로 바꿨으면 옛 키를 되살리지 않는다
    //   (배포마다 이 스크립트가 다시 돌아 옛 키를 다시 만들면 같은 영상의 ko·en 두 행이 막힌다).
    const [langKey] = await sequelize.query("SHOW INDEX FROM `social_posts` WHERE Key_name = 'social_posts_upload_lang_unique'");
    if (langKey.length) console.log(`${TAG} social_posts_upload_lang_unique 있음(migrate-social-lang) — 옛 키 skip`);
    else await addUnique('social_posts', 'social_posts_upload_unique', ['video_project_id', 'provider', 'angle']);
    console.log(`${TAG} 끝${DRY ? ' (dry)' : ''}`);
    process.exit(0);
  } catch (e) {
    console.error(`${TAG} 실패:`, e.message);
    process.exit(1);
  }
})();
