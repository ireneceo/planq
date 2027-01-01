// users.refresh_token · reset_token · reset_token_expires 옛 칸의 값을 비운다. 멱등. 2027-01-01 (개인정보 점검 2단계)
//   읽는 코드가 없고(refresh_tokens·password_reset_token 으로 옮김) 모델에서도 뺐다. **칸은 아직 지우지 않는다** —
//   되돌리기(롤백)로 옛 코드가 돌아오면 모델이 이 칸을 SELECT 해 로그인이 500 이 된다.
require('dotenv').config({ quiet: true });
const { sequelize } = require('../config/database');

const TAG = '[migrate-clear-old-user-tokens]';
const COLS = ['refresh_token', 'reset_token', 'reset_token_expires'];
(async () => {
  try {
    const [cols] = await sequelize.query('SHOW COLUMNS FROM users');
    const have = COLS.filter((c) => cols.some((x) => x.Field === c));
    if (!have.length) { console.log(`${TAG} OK — 칸 없음`); process.exit(0); }
    const where = have.map((c) => `${c} IS NOT NULL`).join(' OR ');
    const [r] = await sequelize.query(`UPDATE users SET ${have.map((c) => `${c} = NULL`).join(', ')} WHERE ${where}`);
    const [[left]] = await sequelize.query(`SELECT COUNT(*) n FROM users WHERE ${where}`);
    if (Number(left.n)) throw new Error(`아직 ${left.n}행 남음`);
    console.log(`${TAG} OK — ${r.affectedRows}행 비움`);
    process.exit(0);
  } catch (e) { console.error(`${TAG} 실패:`, e.message); process.exit(1); }
})();
