#!/usr/bin/env node
// 멱등 — conversations.cue_reply_mode ENUM('auto','draft') NULL 칸을 더한다. NULL = 워크스페이스 설정을 따름.
//   방마다 Cue 답변 방식(바로 답변 / 초안만) — «답하지 않음» 은 기존 cue_enabled=false (2026-12-09 Fable 설계 · services/cueReplyMode).
//   데이터는 쓰지 않는다(모든 방 NULL = 종전처럼 워크스페이스 설정). 모델이 이 칸을 SELECT 하므로 코드보다 먼저 돈다(배포 슬롯).
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { sequelize } = require('../config/database');
(async () => {
  const [cols] = await sequelize.query("SELECT COUNT(*) n FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='conversations' AND column_name='cue_reply_mode'");
  if (!Number(cols[0].n)) {
    await sequelize.query("ALTER TABLE conversations ADD COLUMN cue_reply_mode ENUM('auto','draft') NULL DEFAULT NULL COMMENT '방별 Cue 답변 방식(NULL=워크스페이스 설정 따름)' AFTER cue_enabled");
    console.log('[migrate-conversation-cue-reply-mode] 칸 추가');
  } else {
    console.log('[migrate-conversation-cue-reply-mode] 이미 있음 — 할 일 없음');
  }
  await sequelize.close();
})().catch((e) => { console.error(e); process.exit(1); });
