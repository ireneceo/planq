// 2027-01-02 자동 결제 메일 (docs/PAYMENT_AUTO_MAIL_DESIGN.md) — 표 7개, 멱등. 옛 행은 건드리지 않는다.
//   행이 없으면 «공휴일엔 쉬기 켬 · 자동 독촉 꺼짐 · 기본 문구» 다. ★ 코드보다 먼저 돈다 — 모델이 선언한다.
//   롤백: 코드만 되돌린다(표는 남아도 무해). 단 auto_mail_deferrals 의 pending 줄은 되돌린 코드가 보내지 않는다 — 수를 먼저 본다.
//   사용: node scripts/migrate-auto-mail.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');

const DRY = process.argv.includes('--dry');
const TAG = '[migrate-auto-mail]';
const TAIL = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
const biz = (name) => `CONSTRAINT ${name} FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE`;
const inv = (name) => `CONSTRAINT ${name} FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE`;
const TS = 'created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL';

const TABLES = {
  auto_mail_settings: `business_id INT NOT NULL PRIMARY KEY,
    holiday_pause TINYINT(1) NOT NULL DEFAULT 1,
    dunning_enabled TINYINT(1) NOT NULL DEFAULT 0,
    dunning_enabled_at DATETIME NULL,
    dunning_steps JSON NULL,
    dunning_max INT NOT NULL DEFAULT 3,
    updated_by INT NULL, ${TS}, ${biz('auto_mail_settings_biz_fk')}`,
  auto_mail_deferrals: `id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    business_id INT NOT NULL,
    kind ENUM('project_invoice','client_subscription','trial_expired') NOT NULL,
    ref_id INT NOT NULL,
    original_date DATE NOT NULL,
    send_at DATETIME NOT NULL,
    status ENUM('pending','running','done','canceled','expired','failed') NOT NULL DEFAULT 'pending',
    note VARCHAR(200) NULL, ${TS},
    UNIQUE KEY uq_auto_mail_deferral (kind, ref_id, original_date),
    INDEX auto_mail_deferral_due (status, send_at),
    INDEX auto_mail_deferral_biz (business_id, status), ${biz('auto_mail_deferral_biz_fk')}`,
  auto_dunning_overrides: `id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    business_id INT NOT NULL,
    scope ENUM('client','invoice') NOT NULL,
    ref_id INT NOT NULL,
    mode ENUM('on','off') NOT NULL,
    enabled_at DATETIME NULL,
    updated_by INT NULL, ${TS},
    UNIQUE KEY uq_auto_dunning_override (business_id, scope, ref_id), ${biz('auto_dunning_override_biz_fk')}`,
  dunning_sends: `id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    business_id INT NOT NULL,
    invoice_id INT NOT NULL,
    unit VARCHAR(30) NOT NULL,
    due_date DATE NOT NULL,
    step INT NOT NULL,
    source ENUM('auto','manual') NOT NULL DEFAULT 'auto',
    send_at DATETIME NULL,
    notice_at DATETIME NULL,
    claimed_at DATETIME NULL,
    held_at DATETIME NULL,
    sent_at DATETIME NULL,
    status ENUM('planned','sending','sent','held','skipped','excluded','failed','unknown','canceled') NOT NULL DEFAULT 'planned',
    reason VARCHAR(60) NULL,
    actor_user_id INT NULL, ${TS},
    UNIQUE KEY uq_dunning_send (invoice_id, unit, due_date, step),
    INDEX dunning_send_due (status, send_at),
    INDEX dunning_send_biz (business_id, status), ${biz('dunning_send_biz_fk')}, ${inv('dunning_send_inv_fk')}`,
  dunning_holds: `invoice_id INT NOT NULL PRIMARY KEY,
    business_id INT NOT NULL,
    bank_until DATETIME NULL,
    reply_ok_at DATETIME NULL, ${TS}, ${biz('dunning_hold_biz_fk')}, ${inv('dunning_hold_inv_fk')}`,
  auto_mail_templates: `id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    business_id INT NOT NULL,
    kind VARCHAR(40) NOT NULL,
    lang ENUM('ko','en') NOT NULL,
    subject VARCHAR(200) NOT NULL,
    heading VARCHAR(200) NOT NULL,
    intro TEXT NOT NULL,
    outro TEXT NOT NULL,
    updated_by INT NULL, ${TS},
    UNIQUE KEY uq_auto_mail_template (business_id, kind, lang), ${biz('auto_mail_template_biz_fk')}`,
  auto_mail_template_logs: `id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    business_id INT NOT NULL,
    kind VARCHAR(40) NOT NULL,
    lang ENUM('ko','en') NOT NULL,
    action ENUM('edit','reset') NOT NULL,
    copy_json JSON NULL,
    user_id INT NULL, ${TS},
    INDEX auto_mail_template_log_biz (business_id, kind, lang), ${biz('auto_mail_template_log_biz_fk')}`,
};

(async () => {
  for (const [name, cols] of Object.entries(TABLES)) {
    const [t] = await sequelize.query(`SHOW TABLES LIKE '${name}'`);
    if (t.length) { console.log(`${TAG} ${name} 이미 있음 — skip`); continue; }
    if (DRY) { console.log(`${TAG} (dry) ${name} 생성`); continue; }
    await sequelize.query(`CREATE TABLE IF NOT EXISTS ${name} (${cols}) ${TAIL}`);
    console.log(`${TAG} ${name} 생성`);
  }
  if (!DRY) {
    const [r] = await sequelize.query(`SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN (${Object.keys(TABLES).map((n) => `'${n}'`).join(',')})`);
    if (Number(r[0].n) !== Object.keys(TABLES).length) throw new Error(`표 ${r[0].n}/${Object.keys(TABLES).length}`);
    console.log(`${TAG} 검증 OK — 표 ${r[0].n}개`);
  }
  process.exit(0);
})().catch((e) => { console.error(TAG, e.message); process.exit(1); });
