// 2026-12-14 일정 Meet 링크 미리 만들기 · 고객 초대 메일/대화방 (docs/CALENDAR_INVITE_DESIGN.md · Fable 설계 판정) — 멱등.
//
//   ephemeral_tokens.kind ENUM 끝에 meet_draft · chat_meeting append — 저장 전 만든 Meet 링크 초안(서버가 기억 · 2시간 뒤 청소).
//   calendar_event_attendees.invite_mail_to VARCHAR(200) NULL   — 초대 메일을 받은 주소(변경·취소 메일은 이 주소로만)
//   calendar_event_attendees.invite_mail_at DATETIME NULL        — 마지막으로 보낸 때
//   calendar_event_attendees.invite_mail_fp VARCHAR(64) NULL     — 그때 일정 지문(시간·종일·장소·화상 주소) — 같은 지문은 다시 안 보냄
//   calendar_event_attendees.invite_mail_seq INT NOT NULL DEFAULT 0 — .ics SEQUENCE(변경마다 +1)
//
//   ★ 코드보다 먼저(배포 슬롯 — PM2 reload 앞). 모델이 새 칸을 SELECT 하므로 코드가 먼저 나가면 일정 화면이 500.
//   롤백: 코드 revert 만. 새 칸·ENUM 값 잔존은 무해.
//
//   사용: node scripts/migrate-event-invite.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');
const { appendEnum } = require('./lib/enumAppend');

const DRY = process.argv.includes('--dry');
const TAG = 'migrate-event-invite';

async function addColumn(table, column, ddl) {
  const [rows] = await sequelize.query(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, { replacements: [column] });
  if (rows.length) { console.log(`[${TAG}] ${table}.${column} 이미 있음 — skip`); return; }
  const sql = `ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${ddl}`;
  if (DRY) { console.log(`[${TAG}] (dry) ${sql}`); return; }
  await sequelize.query(sql);
  console.log(`[${TAG}] ${table}.${column} 추가`);
}

(async () => {
  try {
    await appendEnum(sequelize, { table: 'ephemeral_tokens', column: 'kind', value: 'meet_draft' }, { dry: DRY, tag: TAG });
    // 2026-12-14 채팅 «+ 화상 미팅»(docs/CHAT_MEETING_DESIGN.md) — 요청 원장
    await appendEnum(sequelize, { table: 'ephemeral_tokens', column: 'kind', value: 'chat_meeting' }, { dry: DRY, tag: TAG });
    await addColumn('calendar_event_attendees', 'invite_mail_to', 'VARCHAR(200) NULL');
    await addColumn('calendar_event_attendees', 'invite_mail_at', 'DATETIME NULL');
    await addColumn('calendar_event_attendees', 'invite_mail_fp', 'VARCHAR(64) NULL');
    await addColumn('calendar_event_attendees', 'invite_mail_seq', 'INT NOT NULL DEFAULT 0');
    console.log(`[${TAG}] 끝`);
    process.exit(0);
  } catch (e) {
    console.error(`[${TAG}] 실패:`, e.message);
    process.exit(1);
  }
})();
