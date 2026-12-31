// 알림 피로 2단계 — 공지·PlanQ 발 알림 종류 6 + 강한 푸시 칸 + PlanQ 푸시 상한 표 (2026-12-31 · docs/NOTICE_FATIGUE_DESIGN.md §2.1·§2.4 · D54~D56). 멱등.
//   ★ 순서: PM2 reload 보다 먼저 — 모델이 notifications.force_push 를 SELECT 하고, 새 코드가 새 종류로 행을 쓴다(없으면 종·공지 알림이 500·유실).
//   ① notifications·notification_prefs 의 event_kind ENUM **지금 값 목록 끝**에 6개(두 표는 값 순서가 다르다)
//   ② notifications.force_push — 대표 «중요» 공지(개인 푸시 끔을 넘음). 근무 밖이라 잡아 둔 뒤 풀 때도 이 칸을 본다
//   ③ 백필(한 번만) — 이미 끈 사람에게 되살리지 않는다. 끈 줄만 옮긴다(켜는 줄은 만들지 않는다)
//        workspace_notice 푸시        ← 채팅(message) 푸시 끔          (메일은 종류 기본이 꺼짐)
//        planq_support 종·앱안·푸시·메일 ← 채팅(message) 또는 피드백(feedback) 끔
//        digest_report 종·앱안         ← system 끔
//        subscription 푸시            ← payment·trial 푸시 끔(설정 화면의 «계정·결제» 한 줄이 셋을 대표한다)
//        planq_guide 종                ← 안내방 [기능 안내 끄기](support_rooms.nudges_off_at)
//   ④ planq_push_caps — **맨 마지막에 만든다. 이 표의 존재가 «백필 끝» 표시다**(감사 행은 보관기간 뒤 지워져 표시가 못 된다.
//        다시 돌 때 백필하면 나중에 채팅만 끈 사람의 공지까지 꺼진다). 모델이 없어 sync-database 가 먼저 만들지 않는다.
//   되돌리기: 코드만 되돌린다(칸·값·표는 옛 코드에 무해).
require('dotenv').config();
const { sequelize } = require('../config/database');

const TAG = '[migrate-notice-kinds]';
const KINDS = ['workspace_notice', 'planq_support', 'planq_guide', 'planq_news', 'planq_promo', 'digest_report'];
const TABLES = ['notifications', 'notification_prefs'];

async function column(table, col) {
  const [rows] = await sequelize.query(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, { replacements: [col] });
  return rows[0] || null;
}
async function hasTable(table) {
  const [rows] = await sequelize.query(
    'SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', { replacements: [table] });
  return Number(rows[0].n) > 0;
}
function parseEnum(type) {
  const m = String(type).match(/^enum\((.*)\)$/i);
  return m ? [...m[1].matchAll(/'((?:[^']|'')*)'/g)].map((x) => x[1].replace(/''/g, "'")) : null;
}

/** 끈 줄 옮기기 — 새 종류에 그 칸 행이 없을 때만 «꺼짐» 행을 만든다. */
async function copyOff(newKind, sources, channels, transaction) {
  const [, meta] = await sequelize.query(
    `INSERT INTO notification_prefs (user_id, business_id, event_kind, channel, enabled, created_at, updated_at)
     SELECT DISTINCT s.user_id, s.business_id, :k, s.channel, 0, NOW(), NOW()
       FROM notification_prefs s
      WHERE s.event_kind IN (:src) AND s.channel IN (:chs) AND s.enabled = 0 AND s.business_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM (SELECT user_id, business_id, channel FROM notification_prefs WHERE event_kind = :k) x
                         WHERE x.user_id = s.user_id AND x.business_id = s.business_id AND x.channel = s.channel)`,
    { replacements: { k: newKind, src: sources, chs: channels }, transaction });
  return Number((meta && meta.affectedRows) || meta || 0);
}

/** 안내방 [기능 안내 끄기] 를 누른 사람 → 설정의 «기능 안내» 줄도 꺼진 채로. */
async function copyGuideOff(transaction) {
  const [, meta] = await sequelize.query(
    `INSERT INTO notification_prefs (user_id, business_id, event_kind, channel, enabled, created_at, updated_at)
     SELECT sr.user_id, sr.business_id, 'planq_guide', 'inbox', 0, NOW(), NOW()
       FROM support_rooms sr
      WHERE sr.nudges_off_at IS NOT NULL AND sr.user_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM (SELECT user_id, business_id FROM notification_prefs WHERE event_kind = 'planq_guide' AND channel = 'inbox') x
                         WHERE x.user_id = sr.user_id AND x.business_id = sr.business_id)`, { transaction });
  return Number((meta && meta.affectedRows) || meta || 0);
}

async function backfill() {
  return sequelize.transaction(async (transaction) => {
    const out = {};
    out.workspace_notice = await copyOff('workspace_notice', ['message'], ['push'], transaction);
    out.planq_support = await copyOff('planq_support', ['message', 'feedback'], ['inbox', 'chat', 'push', 'email'], transaction);
    out.digest_report = await copyOff('digest_report', ['system'], ['inbox', 'chat'], transaction);
    out.subscription = await copyOff('subscription', ['payment', 'trial'], ['push'], transaction);
    out.planq_guide = await copyGuideOff(transaction);
    return out;
  });
}

async function run() {
  let changed = 0;
  for (const t of TABLES) {
    const cur = await column(t, 'event_kind');
    const values = cur && parseEnum(cur.Type);
    if (!values) throw new Error(`${t}.event_kind 가 ENUM 이 아니다`);
    const add = KINDS.filter((k) => !values.includes(k));
    if (!add.length) continue;
    const list = [...values, ...add].map((x) => `'${x.replace(/'/g, "''")}'`).join(',');
    await sequelize.query(`ALTER TABLE \`${t}\` MODIFY COLUMN event_kind ENUM(${list}) ${cur.Null === 'NO' ? 'NOT NULL' : 'NULL'}, ALGORITHM=INPLACE, LOCK=NONE`);
    console.log(`${TAG} ${t}.event_kind +${add.length}`); changed += 1;
  }
  if (!(await column('notifications', 'force_push'))) {
    await sequelize.query('ALTER TABLE notifications ADD COLUMN force_push TINYINT(1) NOT NULL DEFAULT 0');
    console.log(`${TAG} notifications.force_push 추가`); changed += 1;
  }
  if (!(await hasTable('planq_push_caps'))) {
    const r = await backfill();
    console.log(`${TAG} 끈 설정 옮김 ${JSON.stringify(r)}`);
    await sequelize.query(`CREATE TABLE planq_push_caps (
      user_id INT NOT NULL,
      last_at DATETIME NULL,
      prev_at DATETIME NULL,
      PRIMARY KEY (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log(`${TAG} planq_push_caps 만듦`); changed += 1;
  }
  for (const t of TABLES) {
    const values = parseEnum((await column(t, 'event_kind')).Type);
    for (const k of KINDS) if (!values.includes(k)) throw new Error(`검증 실패 — ${t}.event_kind 에 ${k} 없음`);
  }
  if (!(await column('notifications', 'force_push'))) throw new Error('검증 실패 — notifications.force_push 없음');
  if (!(await hasTable('planq_push_caps'))) throw new Error('검증 실패 — planq_push_caps 없음');
  console.log(`${TAG} OK — ${changed ? `변경 ${changed}건` : '변경 0 (이미 됨)'}`);
}

module.exports = { copyOff, copyGuideOff, backfill };   // 검사(scripts/check-notice-kinds.js)가 백필을 시험 계정으로 잰다

if (require.main === module) {
  run().then(async () => { await sequelize.close(); process.exit(0); })
    .catch((e) => { console.error(`${TAG} 실패:`, e.message); process.exit(1); });
}
