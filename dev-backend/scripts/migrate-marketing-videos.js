// 2026-12-06 영상 발행 E′ (docs/DEMO_VIDEO_DESIGN.md §10 · §20.5 · §21.3 · §21.8) — 멱등.
//
//   ① marketing_videos 표 — 공개 영상 1편 1행(유튜브 id UNIQUE · feature_key+variant · placement 는 사람이 고르는 랜딩 자리만)
//   ② social_posts.marketing_video_id + article_id NULL 허용 + UNIQUE(marketing_video_id, provider, angle)
//   ③ help_articles.marketing_video_id(블로그 자동 글 머리 영상) · help_articles.feature_keys(인사이트 글 관련 기능 ≤2)
//   ④ help_categories slug 'videos'(영상 자동 글 전용 — 위키 목록·검색에서 updates 처럼 거른다)
//   ★ 코드보다 먼저(배포 슬롯) — 모델이 새 칸을 SELECT 한다. 롤백: 코드 revert 만(표·칸 잔존 무해).
//   사용: node scripts/migrate-marketing-videos.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');

const DRY = process.argv.includes('--dry');
const TAG = '[migrate-marketing-videos]';

async function q(sql, rep) { const [r] = await sequelize.query(sql, rep ? { replacements: rep } : undefined); return r; }
async function addColumn(table, column, ddl) {
  if ((await q(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, [column])).length) { console.log(`${TAG} ${table}.${column} 이미 있음 — skip`); return; }
  if (DRY) { console.log(`${TAG} (dry) ${table}.${column} 추가`); return; }
  await q(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${ddl}`);
  console.log(`${TAG} ${table}.${column} 추가`);
}
async function addIndex(table, name, ddl) {
  if ((await q(`SHOW INDEX FROM \`${table}\` WHERE Key_name = ?`, [name])).length) { console.log(`${TAG} ${table} 색인 ${name} 이미 있음 — skip`); return; }
  if (DRY) { console.log(`${TAG} (dry) ${table} 색인 ${name}`); return; }
  await q(`ALTER TABLE \`${table}\` ADD ${ddl}`);
  console.log(`${TAG} ${table} 색인 ${name} 추가`);
}

(async () => {
  try {
    if (!(await q("SHOW TABLES LIKE 'marketing_videos'")).length) {
      if (DRY) console.log(`${TAG} (dry) CREATE TABLE marketing_videos`);
      else {
        await q(`CREATE TABLE IF NOT EXISTS marketing_videos (
          id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
          title_ko VARCHAR(200) NOT NULL,
          title_en VARCHAR(200) NULL,
          summary_ko VARCHAR(600) NULL,
          summary_en VARCHAR(600) NULL,
          youtube_video_id VARCHAR(20) NULL,
          aspect ENUM('landscape','portrait') NOT NULL DEFAULT 'landscape',
          placement ENUM('home_hero','home_flow','about_brand') NULL,
          feature_key VARCHAR(40) NULL,
          variant ENUM('explainer','short') NULL,
          video_project_id INT NULL,
          sort INT NOT NULL DEFAULT 0,
          published TINYINT(1) NOT NULL DEFAULT 0,
          published_at DATETIME NULL,
          duration_seconds INT NULL,
          created_by INT NULL,
          created_at DATETIME NOT NULL,
          updated_at DATETIME NOT NULL,
          UNIQUE KEY marketing_videos_youtube (youtube_video_id),
          UNIQUE KEY marketing_videos_project (video_project_id),
          KEY marketing_videos_feature (feature_key, variant, published),
          KEY marketing_videos_placement (placement, published)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
        console.log(`${TAG} marketing_videos 생성`);
      }
    } else {
      console.log(`${TAG} marketing_videos 이미 있음 — skip`);
      // 발행 취소가 유튜브 id 를 비워 다른 요청·같은 요청 재발행에 쓰게 한다(Fable 완료 검증 차단 2) — NULL 허용으로
      const col = await q("SELECT IS_NULLABLE n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'marketing_videos' AND COLUMN_NAME = 'youtube_video_id'");
      if (col.length && col[0].n === 'NO') {
        if (DRY) console.log(`${TAG} (dry) youtube_video_id NULL 허용`);
        else { await q('ALTER TABLE marketing_videos MODIFY youtube_video_id VARCHAR(20) NULL'); console.log(`${TAG} youtube_video_id NULL 허용`); }
      } else console.log(`${TAG} youtube_video_id NULL 허용 이미 — skip`);
    }

    // 2026-12-22 §22 교체판 — 바로 앞 유튜브 id 와 바꾼 때(행은 그대로, 유튜브 id 만 바뀐다)
    await addColumn('marketing_videos', 'prev_youtube_video_id', 'VARCHAR(20) NULL');
    await addColumn('marketing_videos', 'replaced_at', 'DATETIME NULL');

    await addColumn('social_posts', 'marketing_video_id', 'INT NULL AFTER article_id');
    const [col] = await q("SHOW COLUMNS FROM social_posts LIKE 'article_id'");
    if (col && col.Null === 'NO') {
      if (DRY) console.log(`${TAG} (dry) social_posts.article_id NULL 허용`);
      else { await q('ALTER TABLE social_posts MODIFY article_id INT NULL'); console.log(`${TAG} social_posts.article_id NULL 허용`); }
    } else console.log(`${TAG} social_posts.article_id 이미 NULL 허용 — skip`);
    // 2026-12-13 migrate-social-lang.js 가 (marketing_video_id, provider, lang, angle) 로 바꿨으면 옛 키를 되살리지 않는다(배포마다 다시 돈다)
    const langKey = await q("SHOW INDEX FROM social_posts WHERE Key_name = 'social_posts_video_lang_unique'");
    if (langKey.length) console.log(`${TAG} social_posts_video_lang_unique 있음(migrate-social-lang) — 옛 키 skip`);
    else await addIndex('social_posts', 'social_posts_video_unique', 'UNIQUE KEY social_posts_video_unique (marketing_video_id, provider, angle)');

    await addColumn('help_articles', 'marketing_video_id', 'INT NULL');
    await addColumn('help_articles', 'feature_keys', 'JSON NULL');

    if (!(await q("SELECT id FROM help_categories WHERE slug = 'videos'")).length) {
      if (DRY) console.log(`${TAG} (dry) help_categories videos 추가`);
      else {
        await q(`INSERT INTO help_categories (slug, title_ko, title_en, summary_ko, summary_en, icon, sort_order, created_at, updated_at)
                 VALUES ('videos', '기능 영상', 'Feature videos', 'PlanQ 기능을 영상으로 봅니다.', 'Watch PlanQ features in action.', 'video', 900, NOW(), NOW())`);
        console.log(`${TAG} help_categories videos 추가`);
      }
    } else console.log(`${TAG} help_categories videos 이미 있음 — skip`);
    console.log(`${TAG} 끝`);
    process.exit(0);
  } catch (e) { console.error(`${TAG} 실패`, e.message); process.exit(1); }
})();
