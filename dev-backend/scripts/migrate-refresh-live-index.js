// refresh_tokens (user_id, client_kind, revoked_at, expires_at) 묶음 색인 (2026-12-26, 멱등).
//   왜: «이 사람에게 살아 있는 <종류> 세션이 있나»(services/desktopOpenLinks — GET /auth/me 가 매번 · services/installedApps ·
//   followupSummary)가 user_id 색인만으로는 그 사람의 **모든** 행을 읽었다. 개발 실측: 28만 행 계정의 /me 1.2~1.5초.
//   ★ 색인 추가만 — 데이터 불변. MySQL 8 은 잠금 없이(INPLACE, LOCK=NONE) 만든다.
//   롤백: DROP INDEX refresh_tokens_user_live ON refresh_tokens (코드는 색인 없이도 같은 결과).
const { sequelize } = require('../config/database');

const NAME = 'refresh_tokens_user_live';

async function run() {
  const [rows] = await sequelize.query(`SHOW INDEX FROM refresh_tokens WHERE Key_name = '${NAME}'`);
  if (rows.length) {
    console.log('[refresh-live-index] 이미 있음 — skip');
    return;
  }
  await sequelize.query(`ALTER TABLE refresh_tokens ADD INDEX ${NAME} (user_id, client_kind, revoked_at, expires_at), ALGORITHM=INPLACE, LOCK=NONE`);
  console.log(`[refresh-live-index] ${NAME} (user_id, client_kind, revoked_at, expires_at) 추가`);
}

run()
  .then(() => process.exit(0))
  .catch((e) => { console.error('[refresh-live-index] 실패:', e); process.exit(1); });
