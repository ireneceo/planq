#!/usr/bin/env node
// 멱등 — businesses.invoice_defaults_set_at 칸을 더하고, 칸이 생기기 전에 사람이 청구서 기본값을 바꾼 곳(다섯 칸 중 하나라도 모델 기본값과 다름)에 NOW 를 채운다.
//   그래야 결제창 자동 맞춤·해외 백필이 «일부러 고른 값» 을 덮지 않는다. (2026-12-09 Fable 설계 · services/invoiceDefaults)
//   모델이 이 칸을 SELECT 하므로 코드보다 먼저 돈다(배포 슬롯).
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { sequelize } = require('../config/database');
(async () => {
  const [cols] = await sequelize.query("SELECT COUNT(*) n FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='businesses' AND column_name='invoice_defaults_set_at'");
  if (!Number(cols[0].n)) {
    await sequelize.query("ALTER TABLE businesses ADD COLUMN invoice_defaults_set_at DATETIME NULL COMMENT '청구서 기본값을 사람이 정한 시각(NULL=추정값)'");
    console.log('[migrate-invoice-defaults-set-at] 칸 추가');
    const [r] = await sequelize.query(`UPDATE businesses SET invoice_defaults_set_at = NOW()
      WHERE invoice_defaults_set_at IS NULL AND (
        COALESCE(default_currency,'KRW') <> 'KRW' OR COALESCE(tax_enabled,1) <> 1 OR ABS(COALESCE(default_vat_rate,0.1) - 0.1) > 0.000001
        OR (tax_label IS NOT NULL AND tax_label <> '') OR COALESCE(default_tax_mode,'exclusive') <> 'exclusive')`);
    console.log(`[migrate-invoice-defaults-set-at] 이미 손댄 워크스페이스 ${r.affectedRows ?? r.changedRows ?? 0}곳 표시`);
  } else {
    console.log('[migrate-invoice-defaults-set-at] 이미 있음 — 할 일 없음');
  }
  await sequelize.close();
})().catch((e) => { console.error(e); process.exit(1); });
