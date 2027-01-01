// services/keyring.js — 열쇠 묶음 + 꼬리표 붙은 암호문(pq1) (docs/PLATFORM_SECURITY_DESIGN.md 3-2 · 2026-12-14)
//
// 왜
//   옛 `services/encryption.js` 는 열쇠 하나(EMAIL_ENCRYPTION_KEY, 없으면 JWT_SECRET 파생)로 모든 비밀을 잠갔고,
//   암호문에 «어느 열쇠로 잠갔는지» 표시가 없었다. 그래서 «풀어 보고 안 되면 평문» 이라는 추측이 생겼고,
//   열쇠를 바꾸는 일은 순서 하나 틀리면 전부 못 푸는 작업이었다.
//
// 형식  pq1:<열쇠 번호>:<용도>:<base64(iv12 ‖ 암호문 ‖ 태그16)>
//   · 머리말이 있으면 **반드시** 암호문이다 — 풀기 실패는 오류로 올린다(조용히 평문으로 보지 않는다).
//   · 용도별 열쇠 = HKDF(으뜸 열쇠, 용도). 용도와 칸 이름(aad)을 GCM 추가 인증 값으로 묶는다 —
//     다른 칸의 암호문을 복사해 붙이면 풀리지 않는다.
//
// 열쇠가 있는 곳
//   · 0번 = 옛 열쇠(encryption.js 의 getKey 그대로). 열쇠 파일이 없으면 0번으로 잠근다 —
//     운영에 열쇠 파일이 생기기 전에도 배포가 멈추지 않게(그 뒤 회전으로 옮긴다).
//   · 1번~ = 열쇠 파일 `PLANQ_KEYRING_PATH`(기본 /opt/planq/secrets/keyring.json · 600 · 저장소 밖 .gitignore)
//       { "current": 1, "keys": { "1": "<64 hex>" } }
//   · PLANQ_KEYRING_REQUIRED=1 이면 열쇠 파일 없이는 켜지지 않는다(운영 열쇠 파일 + 오프라인 사본이 생긴 뒤 켠다).
'use strict';

const crypto = require('crypto');
const fs = require('fs');

const PREFIX = 'pq1:';
const PURPOSES = new Set(['cred', 'vault', 'pii', 'index', 'bio', 'link', 'mind']);   // mind = 마음 날씨(services/mindWeather/seal)
const IV_LEN = 12;
const TAG_LEN = 16;
const DEFAULT_PATH = '/opt/planq/secrets/keyring.json';

let _ring = null;   // { current: number, keys: Map<number, Buffer> }

// 보안(점검 amxwq35zo55-5 · 2026-12-21): 운영(NODE_ENV=production)에서는 로그인 비밀에서 열쇠를 만들지 않는다 —
//   열쇠가 없거나 모양이 틀리면 멈춘다. server.js 가 시작할 때 부르고, 열쇠를 쓰는 순간(스크립트 포함)에도 같은 검사를 한다.
function assertProductionKey() {
  if (process.env.NODE_ENV !== 'production') return;
  const hex = process.env.EMAIL_ENCRYPTION_KEY || '';
  if (!/^[0-9a-fA-F]{64}/.test(hex)) {
    throw new Error('[keyring] 운영인데 EMAIL_ENCRYPTION_KEY(16진수 64자)가 없다 — 시작하지 않는다');
  }
}

function legacyKey() {
  // encryption.js 와 같은 규칙 — 순환 require 를 피하려고 여기서 직접 계산한다.
  assertProductionKey();
  const hex = process.env.EMAIL_ENCRYPTION_KEY;
  if (hex && hex.length >= 64) return Buffer.from(hex.slice(0, 64), 'hex');
  return crypto.createHash('sha256').update(process.env.JWT_SECRET || 'planq-dev-fallback').digest();
}

function loadRing() {
  if (_ring) return _ring;
  const keys = new Map([[0, legacyKey()]]);
  let current = 0;
  const path = process.env.PLANQ_KEYRING_PATH || DEFAULT_PATH;
  let raw = null;
  try { raw = fs.readFileSync(path, 'utf8'); } catch (e) {
    if (e.code !== 'ENOENT') throw new Error(`[keyring] 열쇠 파일을 읽지 못함: ${e.code}`);
  }
  if (raw) {
    const j = JSON.parse(raw);
    for (const [k, v] of Object.entries(j.keys || {})) {
      const id = Number(k);
      if (!Number.isInteger(id) || id < 1) throw new Error(`[keyring] 열쇠 번호가 이상함: ${k}`);
      if (!/^[0-9a-f]{64}$/i.test(String(v))) throw new Error(`[keyring] 열쇠 ${k} 형식이 64 hex 가 아님`);
      keys.set(id, Buffer.from(v, 'hex'));
    }
    current = Number(j.current);
    if (!keys.has(current) || current < 1) throw new Error('[keyring] current 열쇠가 묶음에 없음');
  } else if (process.env.PLANQ_KEYRING_REQUIRED === '1') {
    throw new Error('[keyring] PLANQ_KEYRING_REQUIRED=1 인데 열쇠 파일이 없음 — 켜지지 않는다');
  }
  _ring = { current, keys };
  return _ring;
}

/** 시험·회전 스크립트용 — 열쇠 묶음을 다시 읽게 한다. */
function _reset() { _ring = null; }

const _derived = new WeakMap();   // 으뜸 열쇠 → { 용도: 열쇠 } — 목록 화면은 한 번에 수백 값을 푼다
function purposeKey(master, purpose) {
  let m = _derived.get(master);
  if (!m) { m = {}; _derived.set(master, m); }
  if (!m[purpose]) m[purpose] = Buffer.from(crypto.hkdfSync('sha256', master, Buffer.from('planq-keyring-v1'), Buffer.from(purpose), 32));
  return m[purpose];
}

function aadOf(purpose, aad) { return Buffer.from(`${purpose}|${aad || ''}`, 'utf8'); }

function isSealed(v) { return typeof v === 'string' && v.startsWith(PREFIX); }

/** 평문 → pq1 암호문. 빈 값은 null. 이미 pq1 이면 그대로(두 번 잠그지 않는다). */
function seal(plain, purpose, aad, opts = {}) {
  if (plain == null || plain === '') return null;
  // ★ 'pq1:' 로 시작해도 그대로 돌려주지 않는다 — 사람이 보낸 값은 언제나 평문이다(Fable 12-14: 남의 암호문을 그대로
  //   저장시켜 «보기»·메일 연결로 풀게 하는 복호화 창구). «이미 잠겼으면 건너뛰기» 는 부르는 쪽이 직전 DB 값과 비교해 정한다.
  if (!PURPOSES.has(purpose)) throw new Error(`[keyring] 모르는 용도: ${purpose}`);
  const ring = loadRing();
  const kid = opts.kid != null ? Number(opts.kid) : ring.current;
  const master = ring.keys.get(kid);
  if (!master) throw new Error(`[keyring] 열쇠 ${kid} 없음`);
  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv('aes-256-gcm', purposeKey(master, purpose), iv);
  cipher.setAAD(aadOf(purpose, aad));
  const ct = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return `${PREFIX}${kid}:${purpose}:${Buffer.concat([iv, ct, cipher.getAuthTag()]).toString('base64')}`;
}

function parse(blob) {
  if (!isSealed(blob)) return null;
  const rest = blob.slice(PREFIX.length);
  const a = rest.indexOf(':');
  const b = rest.indexOf(':', a + 1);
  if (a < 0 || b < 0) return null;
  return { kid: Number(rest.slice(0, a)), purpose: rest.slice(a + 1, b), body: rest.slice(b + 1) };
}

/** pq1 암호문 → 평문. 머리말이 없거나 풀리지 않으면 **던진다**(조용한 null 금지). */
function open(blob, purpose, aad) {
  const p = parse(blob);
  if (!p) throw new Error('[keyring] pq1 암호문이 아님');
  if (p.purpose !== purpose) throw new Error(`[keyring] 용도가 다름(${p.purpose} ≠ ${purpose})`);
  const master = loadRing().keys.get(p.kid);
  if (!master) throw new Error(`[keyring] 열쇠 ${p.kid} 없음`);
  const buf = Buffer.from(p.body, 'base64');
  if (buf.length < IV_LEN + TAG_LEN) throw new Error('[keyring] 암호문이 짧음');
  const decipher = crypto.createDecipheriv('aes-256-gcm', purposeKey(master, purpose), buf.subarray(0, IV_LEN));
  decipher.setAAD(aadOf(purpose, aad));
  decipher.setAuthTag(buf.subarray(buf.length - TAG_LEN));
  return Buffer.concat([decipher.update(buf.subarray(IV_LEN, buf.length - TAG_LEN)), decipher.final()]).toString('utf8');
}

/** 옛 평문이 남아 있을 수 있는 칸 — pq1 이면 풀고, 아니면 평문 그대로(legacy=true). 판정은 머리말 하나. */
function openOrLegacy(v, purpose, aad) {
  if (v == null || v === '') return { value: null, legacy: false };
  if (isSealed(v)) return { value: open(v, purpose, aad), legacy: false };
  return { value: String(v), legacy: true };
}

// 찾기용 지문 — 열쇠 섞은 해시라 DB 만으로는 전화번호를 하나씩 대 볼 수 없다. 모양 '<열쇠 번호>.<hex 64>'
function fp(kid, master, value, aad) {
  return `${kid}.${crypto.createHmac('sha256', purposeKey(master, 'index')).update(`${aad}|${value}`, 'utf8').digest('hex')}`;
}
function fingerprint(value, aad) { const r = loadRing(); return fp(r.current, r.keys.get(r.current), value, aad); }
/** 모든 열쇠 번호의 지문 — 열쇠를 바꾸는 중에도 찾히게 */
function fingerprints(value, aad) { return [...loadRing().keys].map(([kid, m]) => fp(kid, m, value, aad)); }

function keyIdOf(blob) { const p = parse(blob); return p ? p.kid : null; }
function currentKeyId() { return loadRing().current; }

// PLANQ_KEYRING_REQUIRED=1 이면 **부팅 때** 읽는다 — 첫 사용 때가 아니라 켜지는 순간 멈춰야 «켜지지 않는다» 가 사실이다(Fable 12-14).
if (process.env.PLANQ_KEYRING_REQUIRED === '1') loadRing();

/** Q note(파이썬)에 줄 목소리용 열쇠만 — scripts/qnote-bio-key.js 전용. 으뜸 열쇠는 내보내지 않는다. */
function bioKeys() {
  const r = loadRing();
  return { current: Number(r.current), keys: Object.fromEntries([...r.keys].map(([k, m]) => [k, purposeKey(m, 'bio')])) };
}

module.exports = { bioKeys, fingerprint, fingerprints, seal, open, openOrLegacy, isSealed, keyIdOf, currentKeyId, assertProductionKey, PREFIX, _reset };
