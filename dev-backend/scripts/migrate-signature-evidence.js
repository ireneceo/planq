// 서명 근거 — signature_requests.signed_consent_text · requested_signer_name 칸. 멱등. 2027-01-01 (docs/ESIGN_LEGAL_AUDIT_2026-12-31.md ③④)
//
// ★ 배포 순서: 이 스크립트(DB) → PM2 reload. 모델이 새 칸을 SELECT 하므로 칸 없이 새 백엔드가 뜨면 서명 조회 전체가 500.
// ★ 백필 없음 — 옛 서명은 어떤 문구에 동의했는지 알 수 없다(증명서가 «문구 기록 전» 으로 적는다).
// ★ 롤백은 코드만. 칸은 남긴다 — 모델 선언을 되돌리면 sync alter 가 칸을 DROP 한다.
require('dotenv').config();
const { sequelize } = require('../config/database');

(async () => {
  try {
    const COLS = [
      ['signed_consent_text', 'ADD COLUMN signed_consent_text VARCHAR(300) NULL'],
      ['requested_signer_name', 'ADD COLUMN requested_signer_name VARCHAR(100) NULL'],
    ];
    for (const [col, ddl] of COLS) {
      const [rows] = await sequelize.query(
        `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'signature_requests' AND COLUMN_NAME = :col`,
        { replacements: { col } });
      if (Number(rows[0].n) > 0) { console.log(`[migrate-signature-evidence] = ${col} 이미 있음`); continue; }
      await sequelize.query(`ALTER TABLE signature_requests ${ddl}`);
      console.log(`[migrate-signature-evidence] + ${col} 추가`);
    }
    await sequelize.close();
    process.exit(0);
  } catch (e) {
    console.error('[migrate-signature-evidence] ✗', e.message);
    process.exit(1);
  }
})();
