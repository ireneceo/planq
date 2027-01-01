// Q note 목소리 지문용 열쇠 파일 만들기 — 으뜸 열쇠에서 목소리용만 계산해 쓴다(으뜸 열쇠는 Q note 에 주지 않는다). 2027-01-01
//   node scripts/qnote-bio-key.js --write     파일을 쓴다(600). 이미 같으면 그대로. 값은 출력하지 않는다.
//   node scripts/qnote-bio-key.js --test-blob  교차 검사용 시험 암호문(hex) 한 개
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const { bioKeys } = require('../services/keyring');

const FILE = process.env.QNOTE_BIO_KEY_FILE || '/opt/planq/secrets/qnote-bio.json';
const ring = bioKeys();
if (process.argv.includes('--test-blob')) {
  const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', ring.keys[ring.current], iv);
  c.setAAD(Buffer.from('bio|voice_fingerprints.embedding'));
  const body = Buffer.concat([c.update(Buffer.alloc(1024, 7)), c.final()]);
  console.log(Buffer.concat([Buffer.from('PQ1B'), Buffer.from([ring.current]), iv, body, c.getAuthTag()]).toString('hex'));
} else if (process.argv.includes('--write')) {
  const text = JSON.stringify({ current: ring.current, keys: Object.fromEntries(Object.entries(ring.keys).map(([k, v]) => [k, v.toString('hex')])) });
  const had = fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8') : null;
  if (had !== text) {
    fs.mkdirSync(path.dirname(FILE), { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${FILE}.part`, text, { mode: 0o600 }); fs.renameSync(`${FILE}.part`, FILE);
  }
  fs.chmodSync(FILE, 0o600);
  console.log(`[qnote-bio-key] ${had === text ? '그대로' : '씀'} — 현재 번호 ${ring.current} · 번호 ${Object.keys(ring.keys).length}개`);
} else { console.log('쓰는 법: --write | --test-blob'); process.exit(2); }
