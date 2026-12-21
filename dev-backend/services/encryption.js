// services/encryption.js — AES-256-GCM 암호화 헬퍼 (Q Mail M1)
//
// 사용처: EmailAccount.imap_password / smtp_password 같은 워크스페이스 외부 자격증명.
// master key — env EMAIL_ENCRYPTION_KEY (32 bytes / 64 hex chars).
//   미설정 시 자동 생성 + warn 로그 (개발 편의, 운영은 명시 설정 필수).
//
// 형식: base64( iv(12) || ciphertext || authTag(16) )
//   GCM 은 authenticity 검증 — 다른 키로 복호화 시 throw.
const crypto = require('crypto');

const ALGO = 'aes-256-gcm';
const IV_LEN = 12;
const TAG_LEN = 16;

let _fallbackWarned = false;

// ★ 2026-12-14 — 새로 잠그는 값은 services/keyring 의 pq1 형식(열쇠 번호가 붙는다)으로 쓴다.
//   이 파일의 옛 형식(머리말 없는 base64)은 **읽기만** 한다 — 옛 행은 그대로 풀리고, 다시 저장하면 pq1 이 된다.
//   docs/PLATFORM_SECURITY_DESIGN.md 3-2.
const keyring = require('./keyring');

// 지금 새로 잠그는 열쇠가 «JWT_SECRET 파생 임시 열쇠» 인가 — 결제 시크릿은 그 열쇠로 저장 금지(F3).
//   열쇠 파일(keyring.json)이 있으면 새 값은 그 열쇠로 잠그므로 임시 열쇠가 아니다.
function usingFallbackKey() {
  if (keyring.currentKeyId() > 0) return false;
  const hex = process.env.EMAIL_ENCRYPTION_KEY;
  return !hex || hex.length < 64;
}

// 옛 형식(머리말 없는 base64)을 푸는 열쇠 — keyring 의 0번과 같다. «새로 잠그는 열쇠» 판정(usingFallbackKey)과 섞지 않는다
//   (섞으면 열쇠 파일이 생기는 순간 옛 암호문을 못 푼다 — 2026-12-14 자체 점검에서 잡음).
function legacyKeyIsFallback() {
  const hex = process.env.EMAIL_ENCRYPTION_KEY;
  return !hex || hex.length < 64;
}

function getKey() {
  keyring.assertProductionKey();   // 운영은 열쇠 없으면 멈춤(점검 amxwq35zo55-5)
  if (legacyKeyIsFallback()) {
    // 개발 fallback — JWT_SECRET 의 SHA-256 derive. ⚠️ 운영은 EMAIL_ENCRYPTION_KEY 명시 필수.
    // 위험: JWT_SECRET 유출=복호화 / JWT_SECRET 회전=기존 blob 전부 복호화 불가(무통보) → F3.
    if (!_fallbackWarned) {
      console.warn('[encryption] ⚠️ EMAIL_ENCRYPTION_KEY 미설정 — JWT_SECRET 파생 fallback 사용 중. 운영/결제 시크릿 저장 전 반드시 설정.');
      _fallbackWarned = true;
    }
    const seed = process.env.JWT_SECRET || 'planq-dev-fallback';
    return crypto.createHash('sha256').update(seed).digest();
  }
  return Buffer.from(process.env.EMAIL_ENCRYPTION_KEY.slice(0, 64), 'hex');
}

function encrypt(plain) {
  if (plain == null || plain === '') return null;
  // 새 형식(pq1 · 용도 cred). 칸 이름을 모르는 옛 호출부라 추가 인증 값은 비운다.
  return keyring.seal(String(plain), 'cred', '');
}

function decrypt(blob) {
  if (!blob) return null;
  if (keyring.isSealed(blob)) {
    try { return keyring.open(blob, 'cred', ''); } catch (e) {
      console.error('[encryption] pq1 decrypt failed:', e.message);
      return null;
    }
  }
  try {
    const buf = Buffer.from(blob, 'base64');
    if (buf.length < IV_LEN + TAG_LEN) throw new Error('invalid_blob');
    const iv = buf.slice(0, IV_LEN);
    const tag = buf.slice(buf.length - TAG_LEN);
    const ciphertext = buf.slice(IV_LEN, buf.length - TAG_LEN);
    const key = getKey();
    const decipher = crypto.createDecipheriv(ALGO, key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plain.toString('utf8');
  } catch (e) {
    // 키 mismatch 또는 손상 — null 반환 + 로그 (운영에서 알림 발생)
    console.error('[encryption] decrypt failed:', e.message);
    return null;
  }
}

module.exports = { encrypt, decrypt, usingFallbackKey, isSealed: keyring.isSealed };
