// 전화번호 — E.164 정규화·가리기·해시 (메신저 알림 번호 연결). 번호 원문은 messenger_contacts 에만 둔다.
const crypto = require('crypto');

// 입력 → '+821012345678'. 한국 국내형(010-…)은 +82 로. 실패면 null.
function normalizePhone(input, defaultCc = '82') {
  if (input == null) return null;
  let s = String(input).trim().replace(/[\s().-]/g, '');
  if (!s) return null;
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (!s.startsWith('+')) {
    if (!/^\d+$/.test(s)) return null;
    s = s.startsWith('0') ? `+${defaultCc}${s.slice(1)}` : `+${defaultCc}${s}`;
  }
  if (!/^\+[1-9]\d{7,14}$/.test(s)) return null;
  // 한국 번호는 휴대폰(10·11로 시작)만 — 메신저는 휴대폰 번호로 묶인다
  if (s.startsWith('+82') && !/^\+821[0-9]\d{7,8}$/.test(s)) return null;
  return s;
}

// '+821012345678' → '+82 ••••5678' (응답·화면·감사 로그에 쓰는 유일한 모양)
function maskPhone(e164) {
  if (!e164) return null;
  const cc = e164.startsWith('+82') ? '+82' : '+';
  return cc === '+' ? `+••••${e164.slice(-4)}` : `${cc} ••••${e164.slice(-4)}`;
}

// 같은 번호 찾기·번호 기준 한도용 — 서버 비밀값을 섞어 원문을 거꾸로 못 찾게
function phoneHash(e164) {
  const pepper = process.env.MESSENGER_PHONE_PEPPER || process.env.JWT_SECRET || 'planq';
  return crypto.createHmac('sha256', pepper).update(String(e164)).digest('hex');
}

function codeHash(userId, code) {
  const pepper = process.env.JWT_SECRET || 'planq';
  return crypto.createHmac('sha256', pepper).update(`${userId}:${code}`).digest('hex');
}

module.exports = { normalizePhone, maskPhone, phoneHash, codeHash };
