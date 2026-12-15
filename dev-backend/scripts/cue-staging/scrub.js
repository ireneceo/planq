// Cue 에이전트 스테이징 DB 사본에서 자격을 비운다 (docs/cue-agent/CUE_AGENT_DESIGN.md §5-2 조건 ③)
//
//   ★ DB_NAME 이 planq_cue_staging_db 가 아니면 아무것도 하지 않고 멈춘다(개발·운영 DB 보호).
//   비우는 것: 이름이 자격 꼴인 칸 전부(…_encrypted · …_enc · token · secret · refresh · password · api_key · access_key)를 NULL 로.
//     열거 대신 이름 꼴로 고른다 — 칸이 늘어도 빠지지 않게. 예외는 users.password_hash(시험 계정 로그인용) 하나.
//     NULL 을 못 받는 칸은 행마다 다른 무작위 값으로(UNIQUE 칸이 많다). 그래도 못 바꾼 칸은 목록으로 보이고 exit 1.
//   지우는 것: push_subscriptions 행 전부(사본이 실제 기기로 푸시를 보내지 않게).
require('dotenv').config();
const { sequelize } = require('../../config/database');

const STAGING_DB = 'planq_cue_staging_db';
const PATTERN = /(_encrypted$|_enc$|token|secret|refresh|password|api_key|access_key|private_key)/i;
const KEEP = new Set(['users.password_hash']);

(async () => {
  const [[db]] = await sequelize.query('SELECT DATABASE() d');
  if (db.d !== STAGING_DB) throw new Error(`DB 가 ${db.d} — ${STAGING_DB} 에서만 돈다`);
  const [cols] = await sequelize.query(
    `SELECT TABLE_NAME t, COLUMN_NAME c, IS_NULLABLE n, DATA_TYPE d, CHARACTER_MAXIMUM_LENGTH m FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE='BASE TABLE')`);
  const failed = [];
  let cleared = 0;
  for (const { t, c, n, d, m } of cols) {
    if (!PATTERN.test(c) || KEEP.has(`${t}.${c}`)) continue;
    const textish = /char|text|blob|binary|json/.test(d);
    if (!textish && n !== 'YES') continue;            // 숫자·날짜 NOT NULL(예: token_expires_at) 은 자격이 아니다
    if (/date|time/.test(d)) continue;
    // NOT NULL 칸은 행마다 다른 무작위 값으로 덮는다(UNIQUE 칸이 많다 — 같은 '' 를 넣으면 거절된다).
    const val = n === 'YES' ? 'NULL' : (d === 'json' ? "'null'" : `LEFT(SHA2(UUID(), 256), GREATEST(1, LEAST(64, ${Number(m) || 64})))`);
    try {
      const [r] = await sequelize.query(`UPDATE \`${t}\` SET \`${c}\` = ${val} WHERE \`${c}\` IS NOT NULL`);
      cleared += Number(r.affectedRows || 0);
    } catch (e) { failed.push(`${t}.${c}: ${e.message}`); }
  }
  const [del] = await sequelize.query('DELETE FROM push_subscriptions');
  console.log(`[scrub] 자격 칸 비움 ${cleared}행 · 푸시 구독 지움 ${del.affectedRows || 0}행`);
  if (failed.length) { console.error(failed.join('\n')); process.exit(1); }
  await sequelize.close();
})().catch(async (e) => { console.error('[scrub] 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
