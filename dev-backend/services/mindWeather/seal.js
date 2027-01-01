// 마음 날씨 — 잠그기·풀기 한 곳 (용도 mind · docs/MIND_WEATHER_DESIGN.md 2절)
//   추가 인증 값에 사람·날짜가 들어간다 — 남의 줄이나 다른 날짜의 암호문을 옮겨 붙이면 풀리지 않는다.
//   길이는 256바이트 단위로 채운다 — 암호문 길이로 «많이 쓴 날» 을 짐작하지 못하게. (JSON 뒤 빈칸은 읽을 때 무시된다)
'use strict';
const keyring = require('../keyring');

const BLOCK = 256;
const entryAad = (userId, date) => `mind_weather_entries.body|${Number(userId)}|${date}`;
const helpsAad = (userId) => `mind_weather_prefs.helps|${Number(userId)}`;

function sealJson(obj, aad) {
  const s = JSON.stringify(obj);
  const n = Buffer.byteLength(s, 'utf8');
  return keyring.seal(s + ' '.repeat((BLOCK - (n % BLOCK)) % BLOCK), 'mind', aad);
}
const openJson = (blob, aad) => JSON.parse(keyring.open(blob, 'mind', aad));

module.exports = {
  sealEntry: (body, userId, date) => sealJson(body, entryAad(userId, date)),
  openEntry: (blob, userId, date) => openJson(blob, entryAad(userId, date)),
  sealHelps: (text, userId) => sealJson({ text }, helpsAad(userId)),
  openHelps: (blob, userId) => openJson(blob, helpsAad(userId)).text,
  /** 점검·열쇠 회전(scripts/seal-secrets.js) — 내용을 보지 않고 추가 인증 값만 알려 준다 */
  aadOfRow: (table, row) => (table === 'mind_weather_entries' ? entryAad(row.user_id, row.entry_date) : helpsAad(row.user_id)),
};
