// 상황판 연결 열쇠(플랫폼 범위 기계 열쇠) — 발급·끊기·판정 한 곳 (docs/SNS_MARKETING_STRATEGY.md §3.4 · Fable 판정 F1 D1 · F3-8).
//   값 = 32바이트 난수 64 hex — 발급 응답에 한 번만. DB 에는 sha256(token_hash)만. 로그·감사·응답 어디에도 값을 적지 않는다.
//   판정(authenticate 미들웨어): Bearer 64hex → sha256 조회 → 끊기지 않음 ∧ 만료 전 ∧ 접속 IP 가 허용 목록(영상 작업자와 같은 normIp — utils/workerAuth)
//     → 실패는 모두 **같은 401 본문**(열거 방지). 범위 밖은 403 scope. 분당 60회 · 하루 쓰기 500회(열쇠마다).
//   만료 90일(F3-8) · 끊기는 화면에서(감사 content.key_revoke) · 마지막 사용 시각·IP 를 남긴다.
//   허용 IP 기본 = 개발서버(87.106.11.184 — 상황판이 도는 곳). 운영 .env `CONTENT_SUPPLY_ALLOW_IPS`(쉼표)로 바꾼다.
const crypto = require('crypto');
const { MachineKey } = require('../../models');
const { normIp } = require('../../utils/workerAuth');
const { writeAudit } = require('../auditService');

const SCOPES = Object.freeze(['supply:read', 'plan:write', 'drafts:write', 'quality:attest', 'report:write', 'metrics:read']);
const TTL_DAYS = 90;
const PER_MIN = 60;
const WRITES_PER_DAY = 500;
const DEFAULT_IPS = ['87.106.11.184'];

const sha = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
const allowIpsDefault = () => {
  const env = String(process.env.CONTENT_SUPPLY_ALLOW_IPS || '').split(',').map((s) => s.trim()).filter(Boolean);
  return env.length ? env : DEFAULT_IPS;
};

/**
 * 발급 — 사람 화면(비밀번호 다시 입력한 뒤)·시험 하니스만 부른다. 값은 반환값에만.
 * @returns {{id, name, token, scopes, allow_ips, expires_at}}
 */
async function issue({ userId, name, scopes = SCOPES, allowIps = null, ttlDays = TTL_DAYS } = {}) {
  const sc = (Array.isArray(scopes) ? scopes : []).filter((s) => SCOPES.includes(s));
  if (!sc.length) { const e = new Error('bad_scopes'); e.code = 'bad_scopes'; e.status = 400; throw e; }
  const token = crypto.randomBytes(32).toString('hex');
  const nm = String(name || '상황판').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 60) || '상황판';
  const ips = Array.isArray(allowIps) && allowIps.length ? allowIps.map(String).slice(0, 10) : allowIpsDefault();
  const row = await MachineKey.create({
    name: nm, token_hash: sha(token), scopes: sc, allow_ips: ips, created_by: userId || null,
    expires_at: new Date(Date.now() + ttlDays * 86_400_000),
  });
  await writeAudit({ userId: userId || null, businessId: null, action: 'content.key_issue', targetType: 'machine_key', targetId: row.id, newValue: { name: nm, scopes: sc, allow_ips: ips, expires_at: row.expires_at } });
  return { id: row.id, name: nm, token, scopes: sc, allow_ips: ips, expires_at: row.expires_at };
}

async function revoke(id, userId) {
  const row = await MachineKey.findByPk(id);
  if (!row) return { ok: false, code: 'not_found', status: 404 };
  if (row.revoked_at) return { ok: true, unchanged: true };
  await row.update({ revoked_at: new Date(), revoked_by: userId || null });
  await writeAudit({ userId: userId || null, businessId: null, action: 'content.key_revoke', targetType: 'machine_key', targetId: id, oldValue: { revoked_at: null }, newValue: { revoked_at: row.revoked_at } });
  return { ok: true };
}

/** 지금 살아 있나(끊기지 않음 ∧ 만료 전) — 자동 승인 직전에 다시 본다(F3-4 «끊긴 열쇠의 통과 기록으로 승인 0») */
async function isAlive(id, now = new Date()) {
  if (!id) return false;
  const k = await MachineKey.findByPk(id, { attributes: ['id', 'revoked_at', 'expires_at'] });
  return !!(k && !k.revoked_at && new Date(k.expires_at) > now);
}

// 분당·하루 쓰기 세기(프로세스 메모리 — pm2 한 프로세스. 다시 켜지면 0 부터지만 상한은 남용 방지이지 회계가 아니다)
const minuteHits = new Map();
const dayWrites = new Map();
function overRate(keyId, isWrite) {
  const now = Date.now();
  const m = minuteHits.get(keyId) || { from: now, n: 0 };
  if (now - m.from >= 60_000) { m.from = now; m.n = 0; }
  m.n += 1; minuteHits.set(keyId, m);
  if (m.n > PER_MIN) return 'rate_minute';
  if (isWrite) {
    const day = new Date(now + 9 * 3600_000).toISOString().slice(0, 10);
    const d = dayWrites.get(keyId) || { day, n: 0 };
    if (d.day !== day) { d.day = day; d.n = 0; }
    d.n += 1; dayWrites.set(keyId, d);
    if (d.n > WRITES_PER_DAY) return 'rate_day';
  }
  return null;
}

const DENY = { success: false, message: 'unauthorized' };

/** 판정 미들웨어 — 통과하면 req.machineKey = {id, scopes} (값·해시는 싣지 않는다) */
async function authenticate(req, res, next) {
  const ip = normIp(req.ip);
  const deny = (why) => { console.warn(`[content-supply] 401 ${why} ip=${ip}`); return res.status(401).json(DENY); };
  try {
    const m = /^Bearer ([0-9a-f]{64})$/i.exec(req.get('authorization') || '');
    if (!m) return deny('format');
    const row = await MachineKey.findOne({ where: { token_hash: sha(m[1].toLowerCase()) } });
    if (!row) return deny('unknown');
    if (row.revoked_at) return deny('revoked');
    if (new Date(row.expires_at) <= new Date()) return deny('expired');
    const ips = Array.isArray(row.allow_ips) ? row.allow_ips : [];
    if (!ips.includes(ip)) return deny('ip');
    const over = overRate(row.id, req.method !== 'GET');
    if (over) return res.status(429).json({ success: false, message: over });
    req.machineKey = { id: row.id, scopes: Array.isArray(row.scopes) ? row.scopes : [] };
    MachineKey.update({ last_used_at: new Date(), last_ip: ip.slice(0, 64) }, { where: { id: row.id } }).catch(() => {});
    return next();
  } catch (e) {
    console.warn('[content-supply] auth error', e.message);
    return deny('error');
  }
}

/** 범위 검사 — 범위 밖은 403 scope(열쇠가 있다는 것은 이미 알려진 뒤다) */
const requireScope = (scope) => (req, res, next) => (req.machineKey && req.machineKey.scopes.includes(scope) ? next() : res.status(403).json({ success: false, message: 'scope' }));

/** 열쇠가 한 쓰기의 감사 — 행위자는 사람이 아니라 열쇠(key_id). 값은 적지 않는다 */
async function audit(req, action, targetType, targetId, newValue = null, oldValue = null) {
  await writeAudit({ userId: null, businessId: null, action, targetType, targetId: targetId || null, oldValue, newValue: { ...(newValue || {}), key_id: req.machineKey.id }, ipAddress: normIp(req.ip).slice(0, 45) });
}

module.exports = { issue, revoke, isAlive, authenticate, requireScope, audit, SCOPES, TTL_DAYS, sha, _resetRateForTest: () => { minuteHits.clear(); dayWrites.clear(); } };
