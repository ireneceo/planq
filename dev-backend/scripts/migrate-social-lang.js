// 2026-12-13 SNS 한/영 계정 · 캐러셀 · 첫 답글 · 글 품질 판 2 (docs/SNS_LANG_CAROUSEL_DESIGN.md §2.2) — 멱등.
//
//   social_accounts.lang ENUM('ko','en') NOT NULL DEFAULT 'ko'      자리 = 채널 × 언어(옛 행 전부 ko — DEFAULT 가 곧 백필)
//   social_accounts.new_account_mode TINYINT(1) NOT NULL DEFAULT 1   새 계정 모드(§4.6 — 팔로워 API 안 읽고 계정별 스위치)
//   social_accounts.reply_ok TINYINT(1) NULL                         첫 답글 권한(NULL 모름 · 1 됨 · 0 거절됨)
//   social_posts.lang ENUM('ko','en') NOT NULL DEFAULT 'ko'
//   social_posts.link_mode ENUM('body','reply','none') NULL          링크 위치(NULL = 옛 방식)
//   social_posts.reply_state ENUM('pending','done','failed') NULL · reply_external_id · reply_attempts · reply_error  (§3.5 첫 답글)
//   social_posts.reply_claimed_at DATETIME NULL                      첫 답글 «보내는 중» 점유(두 실행이 같은 답글을 보내지 않게 — Fable 완료 검증 1)
//   social_posts.sent_media_count TINYINT NULL                        실제로 나간 카드 장수(§3.4)
//   UNIQUE 교체: social_posts_video_lang_unique (marketing_video_id, provider, lang, angle) ·
//                social_posts_upload_lang_unique (video_project_id, provider, lang, angle) 먼저 만들고 → 옛 social_posts_video_unique · social_posts_upload_unique DROP
//   INDEX 교체: social_posts_article_lang (article_id, lang, provider) 만들고 → 옛 social_posts_article DROP
//   새 표 social_draft_sets (소재 세트 — 훅·채널별 hook_index·link_mode·자기검토 결과) UNIQUE (article_id, lang, angle)
//   ephemeral_tokens.kind ENUM 끝에 social_oauth_pick append(옛 순서 유지 — 단계 4 의 고르기 화면용, 지금은 칸만)
//   platform_settings.social_ready — DDL 없음(JSON 모양만 바뀐다 · 읽기 호환은 socialSettings)
//
//   ★ **코드보다 먼저** 돈다(배포 슬롯 — PM2 reload 앞, migrate-social-autopilot.js 뒤). 모델이 새 칸을 SELECT 하므로 코드가 먼저 나가면 SNS 화면이 500.
//   ★ 순서: 칸 → 새 유일키 → 옛 유일키 DROP → 인덱스 교체 → 표 → ENUM. 단계마다 «이미 있음 — skip».
//   롤백: 코드 revert 만. 새 칸·표 잔존은 무해(옛 코드는 lang 을 안 써서 전부 ko 로 들어가고, 새 유일키가 옛 키와 같은 일을 한다).
//
//   사용: node scripts/migrate-social-lang.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');
const { appendEnum } = require('./lib/enumAppend');

const DRY = process.argv.includes('--dry');
const TAG = '[migrate-social-lang]';

async function run(sql) {
  if (DRY) { console.log(`${TAG} (dry) ${sql}`); return; }
  await sequelize.query(sql);
}

async function addColumn(table, column, ddl) {
  const [rows] = await sequelize.query(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, { replacements: [column] });
  if (rows.length) { console.log(`${TAG} ${table}.${column} 이미 있음 — skip`); return false; }
  await run(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${ddl}`);
  console.log(`${TAG} ${table}.${column} 추가`);
  return true;
}

async function hasIndex(table, name) {
  const [rows] = await sequelize.query(`SHOW INDEX FROM \`${table}\` WHERE Key_name = ?`, { replacements: [name] });
  return rows.length > 0;
}

async function addIndex(table, name, cols, unique) {
  if (await hasIndex(table, name)) { console.log(`${TAG} ${table}.${name} 이미 있음 — skip`); return false; }
  await run(`ALTER TABLE \`${table}\` ADD ${unique ? 'UNIQUE ' : ''}INDEX \`${name}\` (${cols.map((c) => `\`${c}\``).join(', ')})`);
  console.log(`${TAG} ${table}.${name} 추가`);
  return true;
}

async function dropIndex(table, name, replacedBy) {
  if (!(await hasIndex(table, name))) { console.log(`${TAG} ${table}.${name} 이미 없음 — skip`); return false; }
  // 새 키가 먼저 있어야 옛 키를 지운다(같은 일을 하는 키가 잠깐이라도 없지 않게)
  if (!DRY && !(await hasIndex(table, replacedBy))) throw new Error(`${table}.${replacedBy} 없이 ${name} 를 지우려 함`);
  await run(`ALTER TABLE \`${table}\` DROP INDEX \`${name}\``);
  console.log(`${TAG} ${table}.${name} DROP (→ ${replacedBy})`);
  return true;
}

async function createDraftSets() {
  const [rows] = await sequelize.query("SHOW TABLES LIKE 'social_draft_sets'");
  if (rows.length) { console.log(`${TAG} social_draft_sets 이미 있음 — skip`); return false; }
  await run(`CREATE TABLE \`social_draft_sets\` (
    \`id\` INT NOT NULL AUTO_INCREMENT,
    \`article_id\` INT NOT NULL,
    \`lang\` ENUM('ko','en') NOT NULL DEFAULT 'ko',
    \`angle\` INT NOT NULL,
    \`hooks\` JSON NULL,
    \`channels\` JSON NULL,
    \`tags\` JSON NULL,
    \`self_check\` JSON NULL,
    \`prompt_version\` VARCHAR(20) NULL,
    \`created_by\` INT NULL,
    \`created_at\` DATETIME NOT NULL,
    \`updated_at\` DATETIME NOT NULL,
    PRIMARY KEY (\`id\`),
    UNIQUE KEY \`social_draft_sets_article_lang_angle\` (\`article_id\`, \`lang\`, \`angle\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  console.log(`${TAG} social_draft_sets 표 생성`);
  return true;
}

(async () => {
  try {
    // ① 칸
    await addColumn('social_accounts', 'lang', "ENUM('ko','en') NOT NULL DEFAULT 'ko'");
    await addColumn('social_accounts', 'new_account_mode', 'TINYINT(1) NOT NULL DEFAULT 1');
    await addColumn('social_accounts', 'reply_ok', 'TINYINT(1) NULL');
    await addColumn('social_posts', 'lang', "ENUM('ko','en') NOT NULL DEFAULT 'ko'");
    await addColumn('social_posts', 'link_mode', "ENUM('body','reply','none') NULL");
    await addColumn('social_posts', 'reply_state', "ENUM('pending','done','failed') NULL");
    await addColumn('social_posts', 'reply_external_id', 'VARCHAR(200) NULL');
    await addColumn('social_posts', 'reply_attempts', 'TINYINT NOT NULL DEFAULT 0');
    await addColumn('social_posts', 'reply_error', 'VARCHAR(300) NULL');
    await addColumn('social_posts', 'reply_claimed_at', 'DATETIME NULL');
    await addColumn('social_posts', 'sent_media_count', 'TINYINT NULL');
    // ② 새 유일키 → ③ 옛 유일키 DROP
    await addIndex('social_posts', 'social_posts_video_lang_unique', ['marketing_video_id', 'provider', 'lang', 'angle'], true);
    await addIndex('social_posts', 'social_posts_upload_lang_unique', ['video_project_id', 'provider', 'lang', 'angle'], true);
    await dropIndex('social_posts', 'social_posts_video_unique', 'social_posts_video_lang_unique');
    await dropIndex('social_posts', 'social_posts_upload_unique', 'social_posts_upload_lang_unique');
    // ④ 인덱스 교체
    await addIndex('social_posts', 'social_posts_article_lang', ['article_id', 'lang', 'provider'], false);
    await dropIndex('social_posts', 'social_posts_article', 'social_posts_article_lang');
    // ⑤ 표
    await createDraftSets();
    // ⑥ ENUM append
    await appendEnum(sequelize, { table: 'ephemeral_tokens', column: 'kind', value: 'social_oauth_pick' }, { dry: DRY, tag: 'migrate-social-lang' });

    // 검증 출력 — 운영에서는 en 0 이어야 한다
    if (!DRY) {
      const [a] = await sequelize.query('SELECT lang, COUNT(*) n FROM social_accounts GROUP BY lang');
      const [p] = await sequelize.query('SELECT lang, COUNT(*) n FROM social_posts GROUP BY lang');
      console.log(`${TAG} social_accounts lang:`, a.map((r) => `${r.lang}=${r.n}`).join(' ') || '(0행)');
      console.log(`${TAG} social_posts lang:`, p.map((r) => `${r.lang}=${r.n}`).join(' ') || '(0행)');
    }
    console.log(`${TAG} 끝${DRY ? ' (dry)' : ''}`);
    process.exit(0);
  } catch (e) {
    console.error(`${TAG} 실패:`, e.message);
    process.exit(1);
  }
})();
