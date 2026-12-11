// 받은 메일 «접수 확인» 자동 회신 — email_accounts 칸 7개 + 장부 mail_auto_acks. 멱등.
//
// 설계 docs/MAIL_AUTOACK_DESIGN.md (Fable design 2026-12-11 · Irene «권고대로 진행»).
//   · 기본 꺼짐(auto_ack_enabled=0) — 백필 없음. 이 마이그레이션만으로는 한 통도 나가지 않는다.
//   · 장부 = 메일당 1회(UNIQUE inbound_message_id) · 상대별 빈도 · 메일함 상한 · 화면 표시 · 보낸편지함 사본 대조 한 표.
//   · 자동 회신은 email_messages 에 행을 만들지 않는다(설계 D1) — 스레드·메시지 칸 불변.
//   · 지움: 메일함·워크스페이스·스레드·받은 메일이 지워지면 FK CASCADE 로 같이 지운다(따로 cron 없음).
const { sequelize } = require('../config/database');

async function hasColumn(table, col) {
  const [r] = await sequelize.query(
    `SELECT COUNT(*) n FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=:t AND COLUMN_NAME=:c`,
    { replacements: { t: table, c: col } });
  return Number(r[0].n) > 0;
}
async function hasTable(table) {
  const [r] = await sequelize.query(
    'SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=:t',
    { replacements: { t: table } });
  return Number(r[0].n) > 0;
}

const COLS = [
  ['auto_ack_enabled', 'TINYINT(1) NOT NULL DEFAULT 0'],
  ['auto_ack_body_ko', 'TEXT NULL'],
  ['auto_ack_body_en', 'TEXT NULL'],
  ['auto_ack_enabled_by', 'INT NULL'],
  ['auto_ack_enabled_at', 'DATETIME NULL'],
  ['auto_ack_off_reason', 'VARCHAR(30) NULL'],
  ['auto_ack_off_at', 'DATETIME NULL'],
];

(async () => {
  let changed = 0;
  for (const [col, def] of COLS) {
    if (await hasColumn('email_accounts', col)) { console.log(`✓ email_accounts.${col} 이미 존재 — skip`); continue; }
    await sequelize.query(`ALTER TABLE email_accounts ADD COLUMN ${col} ${def}`);
    console.log(`+ email_accounts.${col}`);
    changed += 1;
  }
  if (await hasTable('mail_auto_acks')) {
    console.log('✓ mail_auto_acks 이미 존재 — skip');
  } else {
    await sequelize.query(`
      CREATE TABLE mail_auto_acks (
        id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        business_id INT NOT NULL,
        account_id INT NOT NULL,
        thread_id INT NOT NULL,
        inbound_message_id INT NOT NULL,
        to_email VARCHAR(255) NOT NULL,
        from_email VARCHAR(255) NULL,
        subject VARCHAR(500) NULL,
        body_text TEXT NULL,
        lang VARCHAR(5) NULL,
        status VARCHAR(20) NOT NULL,
        sent_message_id VARCHAR(500) NULL,
        error VARCHAR(255) NULL,
        created_at DATETIME NOT NULL,
        sent_at DATETIME NULL,
        UNIQUE KEY mail_auto_acks_inbound_unique (inbound_message_id),
        KEY mail_auto_acks_acct_to_created (account_id, to_email, created_at),
        KEY mail_auto_acks_acct_created (account_id, created_at),
        KEY mail_auto_acks_biz_sentmsg (business_id, sent_message_id(191)),
        KEY mail_auto_acks_thread (thread_id),
        CONSTRAINT fk_mail_auto_acks_business FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
        CONSTRAINT fk_mail_auto_acks_account FOREIGN KEY (account_id) REFERENCES email_accounts(id) ON DELETE CASCADE,
        CONSTRAINT fk_mail_auto_acks_thread FOREIGN KEY (thread_id) REFERENCES email_threads(id) ON DELETE CASCADE,
        CONSTRAINT fk_mail_auto_acks_inbound FOREIGN KEY (inbound_message_id) REFERENCES email_messages(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log('+ mail_auto_acks 표');
    changed += 1;
  }
  // 2026-12-11 Fable DEFECT — 메일함을 꺼도 자동 회신 칸이 켜진 채 남던 행 정리(멱등). 메일함을 다시 켜도 저절로 켜지지 않게
  //   사유 account_off 로 끈다(코드는 이제 메일함 끄는 문에서 같이 끈다 — services/mailAutoAck.offWithAccount).
  const [fx] = await sequelize.query(
    "UPDATE email_accounts SET auto_ack_enabled = 0, auto_ack_off_reason = 'account_off', auto_ack_off_at = NOW() WHERE is_active = 0 AND auto_ack_enabled = 1");
  const fixed = Number((fx && fx.affectedRows) || 0);
  console.log(`· 꺼진 메일함인데 자동 회신 켜짐 → 끔: ${fixed}건 (두 번째 실행부터 0)`);
  changed += fixed;
  const [d] = await sequelize.query('SELECT COUNT(*) c FROM email_accounts WHERE auto_ack_enabled = 1');
  console.log(`· 검산: 자동 회신 켜진 메일함 ${d[0].c} (첫 실행 뒤 0 이어야 함 — 기본 꺼짐)`);
  console.log(`[migrate-mail-auto-ack] 완료 — 변경 ${changed}건 (멱등)`);
  process.exit(0);
})().catch((e) => { console.error('FATAL', e.message); process.exit(1); });
