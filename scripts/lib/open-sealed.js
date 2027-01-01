// 시험이 SQL 로 읽은 잠긴 칸을 푼다 (D165) — 링크·금액은 DB 에 암호문이라 그대로는 못 쓴다. 평문이면 그대로.
//   openSealed('signature_requests.token', 값)
const path = require('path');
const BE = path.join(__dirname, '../../dev-backend');
function openSealed(key, value) {
  if (!process.env.PLANQ_KEYRING_FILE && !process.env.EMAIL_ENCRYPTION_KEY) require(path.join(BE, 'node_modules/dotenv')).config({ path: path.join(BE, '.env'), quiet: true });
  const e = require(path.join(BE, 'config/dataClassification')).COLUMNS[key];
  if (!e || e.how !== 'attr') throw new Error(`잠긴 칸이 아님: ${key}`);
  return require(path.join(BE, 'services/sealedAttrs')).openValue(value, { ...e, key });
}
module.exports = { openSealed };
