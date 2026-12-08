// Q note 다국어 회의 — qnote_usage_events.stream_count · stt_seconds 칸 (멱등 · 매 배포 실행 안전). 2026-12-08
//   설계: docs/QNOTE_MULTILANG_MEETING.md §3-3 (Fable DESIGN-READY) · 배율 1.5 = Irene 결정(2026-12-08 «권고대로»).
//   언어 2개 회의는 받아쓰기 스트림이 2개다. 녹음 한도는 1.5배로 차감하고(seconds), 원가는 실제 스트림 수로 센다.
//   «왜 1.5배인가» 를 행으로 설명할 수 있게 연결 시점의 스트림 수를 남긴다(NULL = 옛 행 = 1).
//   ★ PM2 reload 앞 — 새 코드가 이 칸에 쓴다.
// 롤백: 코드만 revert. 칸은 남긴다(옛 코드는 안 읽는다).
require('dotenv').config();
const { sequelize } = require('../config/database');

async function hasCol(table, col) {
  const [rows] = await sequelize.query(
    'SELECT COUNT(*) n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    { replacements: [table, col] });
  return Number(rows[0].n) > 0;
}

async function run() {
  if (!(await hasCol('qnote_usage_events', 'stream_count'))) {
    await sequelize.query(
      "ALTER TABLE qnote_usage_events ADD COLUMN stream_count TINYINT UNSIGNED NULL DEFAULT 1 COMMENT '받아쓰기 언어 스트림 수 (NULL=옛 행=1)' AFTER is_stereo");
  }
  // 실제 처리 초 — 선불 크레딧 추정(providerCredit.deepgramSeconds)이 읽는다. NULL = 옛 행 = seconds (Fable 차단 1)
  if (!(await hasCol('qnote_usage_events', 'stt_seconds'))) {
    await sequelize.query(
      "ALTER TABLE qnote_usage_events ADD COLUMN stt_seconds INT NULL COMMENT 'Deepgram 실제 처리 초(채널×언어 스트림) · NULL=옛 행=seconds' AFTER stream_count");
  }
  for (const c of ['stream_count', 'stt_seconds']) {
    if (!(await hasCol('qnote_usage_events', c))) throw new Error(`ALTER 는 돌았는데 ${c} 칸이 없다 — 판정 실패`);
  }
  console.log('[migration] qnote_usage_events.stream_count · stt_seconds 있음 — OK');
}

run()
  .then(() => sequelize.close())
  .catch(async (e) => { console.error('[migration] qnote_usage_events.stream_count 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
