// services/totp.js — 인증 앱 6자리(RFC 6238 · SHA1 · 30초) 계산만. 저장·한 번만 쓰기는 services/twoFactor (docs/ACCOUNT_SECURITY_DESIGN.md 3절 4)
'use strict';
const crypto = require('crypto');

const STEP_SEC = 30;
const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function toBase32(buf) {
  let bits = 0; let acc = 0; let out = '';
  for (const b of buf) { acc = (acc << 8) | b; bits += 8; while (bits >= 5) { bits -= 5; out += ALPHA[(acc >> bits) & 31]; acc &= (1 << bits) - 1; } }
  if (bits) out += ALPHA[(acc << (5 - bits)) & 31];
  return out;
}
function fromBase32(s) {
  let bits = 0; let acc = 0; const out = [];
  for (const c of String(s).toUpperCase().replace(/[^A-Z2-7]/g, '')) { acc = (acc << 5) | ALPHA.indexOf(c); bits += 5; if (bits >= 8) { bits -= 8; out.push((acc >> bits) & 255); acc &= (1 << bits) - 1; } }
  return Buffer.from(out);
}
const newSecret = () => toBase32(crypto.randomBytes(20));
const stepNow = (at = Date.now()) => Math.floor(at / 1000 / STEP_SEC);

function codeAt(secret, step) {
  const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', fromBase32(secret)).update(c).digest();
  const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1000000).padStart(6, '0');
}
/** 맞는 30초 칸 번호(앞뒤 1칸까지) — 없으면 null. 세 칸을 늘 다 견준다. */
function matchStep(secret, code, at = Date.now()) {
  const c = Buffer.from(String(code || '').replace(/\s/g, ''));
  let hit = null;
  for (const d of [-1, 0, 1]) {
    const want = Buffer.from(codeAt(secret, stepNow(at) + d));
    if (c.length === want.length && crypto.timingSafeEqual(c, want)) hit = stepNow(at) + d;
  }
  return hit;
}
/** QR 에 넣을 주소 — 비밀값이 들어 있으므로 연결하는 그 화면에 한 번만 준다. */
const otpauthUrl = (secret, email) => `otpauth://totp/${encodeURIComponent(`PlanQ:${email}`)}?secret=${secret}&issuer=PlanQ&algorithm=SHA1&digits=6&period=${STEP_SEC}`;

module.exports = { newSecret, codeAt, matchStep, stepNow, otpauthUrl, STEP_SEC };
