// services/backupEmails.js — 예비 이메일(최대 2개)을 쓰는 한 곳 (docs/ACCOUNT_SECURITY_DESIGN.md 3절 8 · 2027-01-01)
//
//   정본은 user_backup_emails. 첫째(slot 1)는 users.secondary_email 에 거울로 적는다 — 초대 매칭이 그 칸을 읽는다.
//   ★ 계정을 되찾을 때와 보안 알림에만 쓴다. 이 주소로는 로그인할 수 없다(로그인·이메일 코드·구글·애플 어디에도 쓰지 않는다).
//   ★ 새로 확인한 주소는 7일 뒤부터 계정을 되찾는 데 쓸 수 있다 — 남이 넣은 주소로 바로 되찾지 못하게.
'use strict';
const crypto = require('crypto');
const { Op } = require('sequelize');
const store = require('./ephemeralStore');

const MAX = 2;
const WAIT_MS = 7 * 24 * 60 * 60 * 1000;
const KIND = 'backup_email_code'; const CODE_TTL_MS = 10 * 60 * 1000; const MAX_TRIES = 5;
const RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const norm = (e) => String(e || '').trim().toLowerCase();
const M = () => require('../models');

const list = (userId, transaction = null) => M().UserBackupEmail.findAll({ where: { user_id: userId }, order: [['slot', 'ASC']], transaction });
const usable = async (userId) => (await list(userId)).filter((b) => new Date(b.usable_at).getTime() <= Date.now());
/** 누군가의 확인된 예비 이메일인가(구글·애플 로그인이 본다). */
const isBackupOf = async (email) => !!(await M().UserBackupEmail.findOne({ where: { email: norm(email) }, attributes: ['id'] }));

/** 넣어도 되는 주소인가 — null 이면 됨. */
async function refuse(user, email) {
  const { User, EmailAccount } = M();
  if (!RE.test(email) || email.length > 100) return 'invalid_email_format';
  if (/@system\.planq\.kr$/.test(email)) return 'reserved_email';
  if (email === norm(user.email)) return 'same_as_primary';
  if (await User.findOne({ where: { email, id: { [Op.ne]: user.id } }, attributes: ['id'] })) return 'email_already_used';
  // PlanQ 에 연결된 공용 메일함은 동료·AI 가 같이 읽는다 — 계정을 되찾는 열쇠로 두지 않는다
  if (await EmailAccount.findOne({ where: { email, owner_user_id: null, is_active: true }, attributes: ['id'] })) return 'connected_mailbox';
  return null;
}

async function mirror(userId, t) {
  const first = (await list(userId, t))[0];
  await M().User.update({ secondary_email: first ? first.email : null, secondary_email_verified_at: first ? first.verified_at : null }, { where: { id: userId }, transaction: t });
}
const locked = (userId, fn) => require('../config/database').sequelize.transaction(async (t) => { await M().User.findByPk(userId, { attributes: ['id'], lock: t.LOCK.UPDATE, transaction: t }); return fn(t); });

/** 확인된 주소를 적는다. slot 을 주면 그 자리를 바꾸고, 없으면 빈 자리. 돌려주는 것 = { ok, old } */
async function put(userId, email, { slot = null } = {}) {
  const e = norm(email);
  return locked(userId, async (t) => {
    const rows = await list(userId, t);
    const same = rows.find((r) => r.email === e);
    if (same) { await mirror(userId, t); return { ok: true, old: null }; }
    const at = slot || [1, 2].find((n) => !rows.some((r) => r.slot === n));
    if (!at) return { ok: false, code: 'backup_email_limit' };
    const prev = rows.find((r) => r.slot === at);
    const vals = { email: e, verified_at: new Date(), usable_at: new Date(Date.now() + WAIT_MS) };
    if (prev) { const old = prev.email; await prev.update(vals, { transaction: t }); await mirror(userId, t); return { ok: true, old }; }
    await M().UserBackupEmail.create({ user_id: userId, slot: at, ...vals }, { transaction: t });
    await mirror(userId, t);
    return { ok: true, old: null };
  });
}
/** 지우기 — 첫째를 지우면 둘째가 첫째가 된다. */
async function remove(userId, { id = null, slot = null }) {
  return locked(userId, async (t) => {
    const row = (await list(userId, t)).find((r) => (id ? r.id === Number(id) : r.slot === slot));
    if (row) {
      const gone = row.slot; await row.destroy({ transaction: t });
      if (gone === 1) await M().UserBackupEmail.update({ slot: 1 }, { where: { user_id: userId, slot: 2 }, transaction: t });
    }
    await mirror(userId, t);
    return { ok: !!row, email: row ? row.email : null };
  });
}

// ─── 확인 코드 ───
const keyOf = (userId, did) => `${userId}:${did || 0}`;
async function request(user, did, email) {
  const e = norm(email);
  const why = await refuse(user, e);
  if (why) return { ok: false, code: why };
  const rows = await list(user.id);
  if (rows.some((r) => r.email === e)) return { ok: false, code: 'same_as_current' };
  if (rows.length >= MAX) return { ok: false, code: 'backup_email_limit' };
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await store.del(KIND, keyOf(user.id, did));   // 횟수도 새로
  await store.set(KIND, keyOf(user.id, did), { email: e, code: store.hashSecret(`backup:${user.id}:${e}`, code) }, CODE_TTL_MS);
  require('./accountMail').devCode('BACKUP-EMAIL', user.id, code);
  await require('./emailService').sendVerificationCodeEmail({ to: e, code, ttlMinutes: 10, userName: user.name || '', lang: user.language }).catch(() => false);
  return { ok: true, email: e, ttl_minutes: 10 };
}
async function confirm(user, did, code) {
  const key = keyOf(user.id, did);
  const row = await store.get(KIND, key);
  if (!row) return { ok: false, code: 'code_expired' };
  if ((await store.bumpAttempts(KIND, key)) > MAX_TRIES) { await store.del(KIND, key); return { ok: false, code: 'code_expired' }; }
  const e = row.payload.email;
  if (!store.safeEqual(row.payload.code, store.hashSecret(`backup:${user.id}:${e}`, String(code || '').trim()))) return { ok: false, code: 'code_invalid' };
  if ((await store.consume(KIND, key)) !== 1) return { ok: false, code: 'code_expired' };
  const why = await refuse(user, e);   // 기다리는 사이 누가 그 주소로 가입했을 수 있다
  if (why) return { ok: false, code: why };
  return { ...(await put(user.id, e)), email: e };
}

module.exports = { list, usable, isBackupOf, refuse, put, remove, request, confirm, MAX, WAIT_MS };
