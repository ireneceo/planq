// scripts/e2e/lib/dev-login.js — 시험 역할(owner·member·admin …)로 한 번에 들어가기 (2026-12-25)
//   카나리마다 devCode 를 베껴 쓰던 것을 한 곳으로. 새 카나리는 이것을 쓴다. 약속: ~/dev-server/kit/DEV-LOGIN.md
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const crypto = require('crypto');
const b = require('./browser');
const b64u = (x) => Buffer.from(x).toString('base64url');

function devCode(as, next = '/', ws = 6) {
  const p = b64u(JSON.stringify({ as, ...(as === 'admin' ? {} : { scope: { ws } }), exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
/** 로그인된 채 next 를 연다. 못 들어가면 false */
async function devLogin(page, as, next) {
  await page.goto(`${b.BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { try { localStorage.setItem('pq_desktop_links', 'browser'); } catch { /* */ } });
  await page.goto(`${b.BASE}/dev-login#code=${devCode(as, next)}`, { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 40 && /dev-login|\/login/.test(page.url()); i++) await b.sleep(500);
  if (/login/.test(page.url())) return false;
  await b.sleep(2500);
  await b.dismissBlockers(page).catch(() => null);
  return true;
}
module.exports = { devCode, devLogin };
