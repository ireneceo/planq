// 서명·확인 링크 «본문도 인증번호 뒤에» — signature_requests.view_otp · view_unlocks 칸. 멱등. 2026-12-10 (docs/SIGN_VIEW_OTP_DESIGN.md)
//
// ★ 배포 순서: 이 스크립트(DB) → PM2 reload. 모델이 새 칸을 SELECT 하므로 칸 없이 새 백엔드가 뜨면 서명 조회 전체가 500.
// ★ 옛 행은 false(지금과 같다 — 링크로 본문이 보인다). 이 스크립트만으로 바뀌는 동작은 없다.
// ★ 롤백은 코드만. 칸은 남긴다 — models/SignatureRequest.js 선언을 되돌리면 sync alter 가 칸을 DROP 한다.
require('dotenv').config();
const { sequelize } = require('../config/database');

(async () => {
  try {
    const COLS = [
      ['view_otp', 'ADD COLUMN view_otp TINYINT(1) NOT NULL DEFAULT 0'],
      ['view_unlocks', 'ADD COLUMN view_unlocks JSON NULL'],
    ];
    for (const [col, ddl] of COLS) {
      const [rows] = await sequelize.query(
        `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'signature_requests' AND COLUMN_NAME = :col`,
        { replacements: { col } });
      if (Number(rows[0].n) > 0) { console.log(`[migrate-signature-view-otp] = ${col} 이미 있음`); continue; }
      await sequelize.query(`ALTER TABLE signature_requests ${ddl}`);
      console.log(`[migrate-signature-view-otp] + ${col} 추가`);
    }
    await sequelize.close();
    process.exit(0);
  } catch (e) {
    console.error('[migrate-signature-view-otp] ✗', e.message);
    process.exit(1);
  }
})();
