// cronalive-exempt: 사람 단위 계정 되찾기 — 워크스페이스 데이터를 고르지 않는다
// services/accountRecovery.js — 두 번째 확인 수단을 모두 잃었을 때 (docs/ACCOUNT_SECURITY_DESIGN.md 3절 7 · 2027-01-01)
//
//   시작하는 사람 = 비밀번호(또는 구글·애플·이메일 코드)를 통과하고 **로그인 이메일도 증명한** 사람. 그 위에 셋 중 하나:
//     backup_email  7일 지난 예비 이메일까지 확인 → 72시간
//     owner         같은 워크스페이스 대표의 «본인 맞음» → 72시간
//     staff         본인이 대표이거나 물어볼 대표가 없음 → PlanQ 운영팀 두 사람 → 72시간
//     not_me        «내가 아닙니다» 를 누른 사람의 계정이 그 로그인 뒤에 2단계로 잠겼을 때 → 72시간(services/securityLinks)
//   ★ 확인해 준 사람은 기다림을 **시작** 시킬 뿐이다. 풀리는 것은 72시간 뒤, 본인이 다시 1차와 로그인 이메일을 통과한 그 순간뿐 — 저절로 풀리지 않는다.
//   ★ 기다리는 동안 모든 이메일·기기·속한 워크스페이스 대표들에게 알리고, 그중 누구든 멈출 수 있다. 본인이 두 번째 확인으로 들어오면 저절로 멈춘다.
//   ★ 풀릴 때 패스키·인증 앱·복구 코드를 모두 지우고 모든 기기에서 로그아웃한다.
'use strict';
const crypto = require('crypto');
const { Op } = require('sequelize');
const store = require('./ephemeralStore');
const second = require('./secondFactor');
const { isStaffAccount } = require('./platformRole');

const WAIT_MS = 72 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000; const ASK_TTL_MS = 14 * DAY_MS;  // 대표·운영팀 확인을 기다리는 기간
const USE_TTL_MS = 7 * 24 * 60 * 60 * 1000;      // 풀 수 있게 된 뒤 쓸 수 있는 기간
const COOL_MS = 24 * 60 * 60 * 1000;             // 누가 멈춘 뒤 다시 시작할 수 있을 때까지
const CODE_KIND = 'recovery_code'; const CODE_TTL_MS = 10 * 60 * 1000; const MAX_TRIES = 5; const MAX_SENDS = 4;
const STAFF_NEEDED = 2;
const LIVE = ['need_owner', 'need_staff', 'waiting'];

const M = () => require('../models');
const seq = () => require('../config/database').sequelize;
const jsonOf = (v) => (typeof v === 'string' ? JSON.parse(v) : v) || [];
const audit = (req, action, userId, newValue, actor = null) => require('./auditService').logAudit(req, { action, targetType: 'User', targetId: userId, userId: actor || userId, businessId: null, newValue });
const tell = (fn, ...a) => { require('./securityNotice')[fn](...a).catch((e) => console.warn(`[recovery notice ${fn}]`, e.message)); };

const active = (userId, t = null) => M().AccountRecoveryRequest.findOne({ where: { user_id: userId, status: { [Op.in]: LIVE }, expires_at: { [Op.gt]: new Date() } }, order: [['id', 'DESC']], transaction: t });
const isReady = (r) => !!r && r.status === 'waiting' && new Date(r.ready_at).getTime() <= Date.now();

// ─── 누구에게 물어보나 ───
/** 이 사람이 속한 워크스페이스의 대표들(본인 제외) — [{ business_id, name, owner_id }]. ownsAny = 본인이 대표인 곳이 있나. */
async function ownersAround(userId) {
  const { BusinessMember, Business, User } = M();
  const mine = await BusinessMember.findAll({ where: { user_id: userId, removed_at: null }, attributes: ['business_id'], raw: true });
  const biz = await Business.findAll({ where: { deleted_at: null, [Op.or]: [{ id: { [Op.in]: mine.map((m) => m.business_id) } }, { owner_id: userId }] }, attributes: ['id', 'name', 'owner_id'], raw: true });
  const others = biz.filter((b) => b.owner_id && b.owner_id !== userId);
  const live = new Set((await User.findAll({ where: { id: { [Op.in]: others.map((b) => b.owner_id) }, status: 'active', is_ai: false }, attributes: ['id'], raw: true })).map((u) => u.id));
  return { ownsAny: biz.some((b) => b.owner_id === userId), owners: others.filter((b) => live.has(b.owner_id)).map((b) => ({ business_id: b.id, name: b.name, owner_id: b.owner_id })) };
}
/** 확인해 줄 사람 — 대표 본인·플랫폼 관리자·물어볼 대표가 없는 사람은 운영팀 두 사람. */
async function pathFor(user) {
  const a = await ownersAround(user.id);
  return { ...a, path: a.ownsAny || isStaffAccount(user) || !a.owners.length ? 'staff' : 'owner' };
}

// ─── 로그인 화면의 단계 ───
/** 지금 무엇을 보여 주나. */
async function view(req, token) {
  const s = await second.peek(req, token);
  if (!s) return null;
  const { maskEmail } = require('./stepUp');
  const out = { email: maskEmail(s.user.email), email_ok: !!s.p.email_ok, backup_ok: !!s.p.backup_ok };
  if (!s.p.email_ok) return out;   // 로그인 이메일을 증명하기 전에는 아무것도 더 알려 주지 않는다
  const r = await active(s.user.id);
  if (r) return { ...out, state: isReady(r) ? 'ready' : r.status, path: r.path, ready_at: r.ready_at, approvals: jsonOf(r.approvals).length, needed: r.status === 'need_staff' ? STAFF_NEEDED : 1 };
  const [emails, who] = await Promise.all([require('./backupEmails').usable(s.user.id), pathFor(s.user)]);
  return { ...out, state: 'choose', backup_emails: emails.map((b) => ({ id: b.id, email: maskEmail(b.email) })), other_path: who.path, workspaces: who.path === 'owner' ? who.owners.map((o) => o.name) : [] };
}

async function sendCode(req, token, which, backupId = null) {
  const bad = (code, status = 400) => ({ ok: false, code, status });
  const s = await second.peek(req, token);
  if (!s) return bad('second_factor_expired', 401);
  let to = s.user.email;
  if (which === 'backup') {
    if (!s.p.email_ok) return bad('recovery_email_first', 403);
    const b = (await require('./backupEmails').usable(s.user.id)).find((x) => x.id === Number(backupId));
    if (!b) return bad('not_found', 404);
    to = b.email;
  } else if (which !== 'login') return bad('bad_request');
  // 보낸 횟수 — 표식 하나에 4통, 사람에게 하루 10통
  const sends = Number(s.p.sends || 0);
  const day = `${s.user.id}:${new Date().toISOString().slice(0, 10)}`;
  await store.setIfAbsent('recovery_sends', day, null, 24 * 60 * 60 * 1000);
  if (sends >= MAX_SENDS || (await store.bumpAttempts('recovery_sends', day)) > 10) return bad('recovery_too_many', 429);
  await second.mark(s.key, { ...s.p, sends: sends + 1 });
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const key = `${s.key}:${which}`;
  await store.del(CODE_KIND, key);
  await store.set(CODE_KIND, key, { code: store.hashSecret(`recovery:${key}`, code), to }, CODE_TTL_MS);
  const mail = require('./accountMail');
  mail.devCode(`RECOVERY-${which.toUpperCase()}`, s.user.id, code);
  await mail.sendRecoveryCode({ to, code, name: s.user.name, lang: s.user.language }).catch(() => false);
  return { ok: true };
}

async function checkCode(req, token, which, code) {
  const bad = (c, status = 400) => ({ ok: false, code: c, status });
  const s = await second.peek(req, token);
  if (!s) return bad('second_factor_expired', 401);
  if (which !== 'login' && which !== 'backup') return bad('bad_request');
  const key = `${s.key}:${which}`;
  const seat = await second.reserve(s.user.id, 'recovery');
  if (!seat) return bad('recovery_too_many', 429);
  const row = await store.get(CODE_KIND, key);
  const tries = row ? await store.bumpAttempts(CODE_KIND, key) : 99;
  // 코드를 보낸 뒤 주소가 바뀌었으면 그 코드는 못 쓴다
  const still = row && (which === 'login' ? row.payload.to === s.user.email : (await require('./backupEmails').usable(s.user.id)).some((b) => b.email === row.payload.to));
  if (!still || tries > MAX_TRIES || !store.safeEqual(row.payload.code, store.hashSecret(`recovery:${key}`, String(code || '').trim()))) return bad('code_invalid', 401);
  if ((await store.consume(CODE_KIND, key)) !== 1) return bad('code_invalid', 401);
  await seat.update({ ok: true });
  await second.mark(s.key, { ...s.p, [which === 'login' ? 'email_ok' : 'backup_ok']: true });
  return { ok: true };
}

/** 요청을 연다. viaBackup 이면 예비 이메일 확인으로, 아니면 대표·운영팀에게 물어본다. */
async function start(req, token, { viaBackup = false } = {}) {
  const bad = (code, status = 400) => ({ ok: false, code, status });
  const s = await second.peek(req, token);
  if (!s) return bad('second_factor_expired', 401);
  if (!s.p.email_ok) return bad('recovery_email_first', 403);
  if (viaBackup && !s.p.backup_ok) return bad('recovery_backup_first', 403);
  const who = await pathFor(s.user);
  const path = viaBackup ? 'backup_email' : who.path;
  const r = await seq().transaction(async (t) => {
    await M().User.findByPk(s.user.id, { attributes: ['id'], lock: t.LOCK.UPDATE, transaction: t });
    if (await active(s.user.id, t)) return 'recovery_exists';
    const stopped = await M().AccountRecoveryRequest.findOne({ where: { user_id: s.user.id, status: 'cancelled', closed_how: { [Op.ne]: 'signed_in' }, closed_at: { [Op.gt]: new Date(Date.now() - COOL_MS) } }, attributes: ['id'], transaction: t });
    if (stopped) return 'recovery_stopped';
    return create(s.user.id, path, t);
  });
  if (typeof r === 'string') return bad(r, 409);
  audit(req, 'security.recovery_start', s.user.id, { request_id: r.id, path });
  tell('recovery', req, s.user, r, 'started');
  if (r.status === 'need_owner' || r.status === 'waiting') tell('recoveryOwners', s.user, r, who.owners);
  if (r.status === 'need_staff') tell('recoveryStaff', s.user, r);
  return { ok: true };
}
function create(userId, path, t) {
  const now = Date.now(); const waits = path === 'backup_email' || path === 'not_me';
  return M().AccountRecoveryRequest.create({
    user_id: userId, path, status: waits ? 'waiting' : path === 'owner' ? 'need_owner' : 'need_staff',
    ready_at: waits ? new Date(now + WAIT_MS) : null, expires_at: new Date(now + (waits ? WAIT_MS + USE_TTL_MS : ASK_TTL_MS)), approvals: [],
  }, { transaction: t });
}
/** «내가 아닙니다» — 그 로그인 뒤에 2단계가 켜졌다면 바로 풀지 않고 72시간을 시작한다(메일함만 가진 사람이 바로 풀지 못하게). */
async function startNotMe(req, user) {
  const r = await seq().transaction(async (t) => {
    await M().User.findByPk(user.id, { attributes: ['id'], lock: t.LOCK.UPDATE, transaction: t });
    return (await active(user.id, t)) ? null : create(user.id, 'not_me', t);
  });
  if (!r) return;
  audit(req, 'security.recovery_start', user.id, { request_id: r.id, path: 'not_me' });
  tell('recovery', req, user, r, 'started');
  tell('recoveryOwners', user, r, (await ownersAround(user.id)).owners);
}

/** 72시간이 지난 요청으로 풀고 로그인한다. */
async function release(req, res, token, trust = false) {
  const bad = (code, status = 400) => ({ ok: false, code, status });
  const s = await second.peek(req, token);
  if (!s) return bad('second_factor_expired', 401);
  if (!s.p.email_ok) return bad('recovery_email_first', 403);
  const cur = await active(s.user.id);
  if (!isReady(cur)) return bad('recovery_not_ready', 409);
  if (!(await second.consume(s.key))) return bad('second_factor_expired', 401);
  const done = await seq().transaction(async (t) => {
    await M().User.findByPk(s.user.id, { attributes: ['id'], lock: t.LOCK.UPDATE, transaction: t });
    const [n] = await M().AccountRecoveryRequest.update({ status: 'done', closed_at: new Date(), closed_how: 'released' },
      { where: { id: cur.id, status: 'waiting', ready_at: { [Op.lte]: new Date() }, expires_at: { [Op.gt]: new Date() } }, transaction: t });
    if (!n) return false;
    await require('./twoFactor').wipe(s.user.id, t);
    return true;
  });
  if (!done) return bad('recovery_not_ready', 409);
  await require('./deviceRevoke').revokeAll(s.user.id, 'account_recovery');
  audit(req, 'security.recovery_done', s.user.id, { request_id: cur.id, path: cur.path });
  tell('recovery', req, s.user, cur, 'released');
  const user = await M().User.findByPk(s.user.id);
  return { ok: true, user, ...(await second.open(req, res, user, s.p, 'recovery', trust)) };
}

// ─── 멈추기 ───
async function close(id, { by = null, how }) {
  const [n] = await M().AccountRecoveryRequest.update({ status: 'cancelled', closed_at: new Date(), closed_by: by, closed_how: how }, { where: { id, status: { [Op.in]: LIVE } } });
  return n === 1;
}
async function cancel(req, r, { by = null, how }) {
  if (!(await close(r.id, { by, how }))) return false;
  const user = await M().User.findByPk(r.user_id);
  audit(req, 'security.recovery_cancel', r.user_id, { request_id: r.id, how }, by);
  if (user) tell('recovery', req, user, r, 'cancelled');
  return true;
}
/** 본인이 두 번째 확인으로 들어왔다 — 잃어버리지 않았다는 뜻이므로 남의 요청일 수 있다. */
async function onSignedIn(req, userId) {
  const r = await active(userId);
  if (r) await cancel(req, r, { by: userId, how: 'signed_in' });
}

// ─── 확인해 줄 사람의 화면 ───
async function inboxWhere(me) {
  const { Business, BusinessMember, AccountRecoveryRequest } = M();
  const open = await AccountRecoveryRequest.findAll({ where: { status: { [Op.in]: LIVE }, expires_at: { [Op.gt]: new Date() }, user_id: { [Op.ne]: me.id } }, limit: 200, order: [['id', 'DESC']] });
  if (!open.length) return [];
  const mine = await Business.findAll({ where: { owner_id: me.id, deleted_at: null }, attributes: ['id', 'name'], raw: true });
  const mem = mine.length ? await BusinessMember.findAll({ where: { business_id: { [Op.in]: mine.map((b) => b.id) }, user_id: { [Op.in]: open.map((r) => r.user_id) }, removed_at: null }, attributes: ['business_id', 'user_id'], raw: true }) : [];
  return open.map((r) => {
    const at = mem.find((m) => m.user_id === r.user_id);
    const staff = isStaffAccount(me) && r.path === 'staff';
    if (!at && !staff) return null;
    return { r, staff, business: at ? mine.find((b) => b.id === at.business_id) : null };
  }).filter(Boolean);
}
const meOf = (id) => M().User.findByPk(id, { attributes: ['id', 'platform_role'] });
async function hasInbox(userId) {
  if (!(await M().AccountRecoveryRequest.count({ where: { status: { [Op.in]: LIVE }, expires_at: { [Op.gt]: new Date() } } }))) return false;
  return (await inboxWhere(await meOf(userId))).length > 0;
}
/** 내가 확인하거나 멈출 수 있는 요청. */
async function inbox(userId) {
  const rows = await inboxWhere(await meOf(userId));
  const users = await M().User.findAll({ where: { id: { [Op.in]: rows.map((x) => x.r.user_id) } }, attributes: ['id', 'name', 'email'], raw: true });
  // 대표는 그 워크스페이스에서 부르는 이름으로 안다(계정 이름이 아니라)
  const called = await Promise.all(rows.map(({ r, business }) => (business ? require('./displayName').getMemberDisplayNameByUser(business.id, r.user_id) : null)));
  return rows.map(({ r, staff, business }, i) => {
    const u = users.find((x) => x.id === r.user_id) || {};
    const ok = jsonOf(r.approvals);
    return {
      id: r.id, name: (called[i] && called[i].name) || u.name, email: u.email, workspace: business ? business.name : null, asked_at: r.get('createdAt'), status: r.status, ready_at: r.ready_at, role: staff ? 'staff' : 'owner',
      approvals: ok.length, needed: r.path === 'staff' ? STAFF_NEEDED : 1,
      can_approve: (r.status === 'need_owner' && !staff && !!business) || (r.status === 'need_staff' && staff && !ok.some((a) => a.by === userId)),
    };
  });
}
/** «본인 맞음». 대표 한 사람 · 운영팀은 서로 다른 두 사람. */
async function approve(req, userId, id) {
  const hit = (await inboxWhere(await meOf(userId))).find((x) => x.r.id === Number(id));
  if (!hit) return { ok: false, code: 'not_found', status: 404 };
  const r = await seq().transaction(async (t) => {
    const row = await M().AccountRecoveryRequest.findByPk(hit.r.id, { lock: t.LOCK.UPDATE, transaction: t });
    const staff = row.status === 'need_staff';
    if (!['need_owner', 'need_staff'].includes(row.status) || (staff ? !hit.staff : !hit.business)) return null;
    const list = [...jsonOf(row.approvals)];   // 새 배열 — 같은 배열을 고치면 모델이 바뀐 줄 모른다
    if (list.some((a) => a.by === userId)) return null;
    list.push({ by: userId, role: staff ? 'staff' : 'owner', business_id: hit.business && !staff ? hit.business.id : null, at: new Date().toISOString() });
    const go = list.length >= (staff ? STAFF_NEEDED : 1);
    await row.update({ approvals: list, ...(go ? { status: 'waiting', ready_at: new Date(Date.now() + WAIT_MS), expires_at: new Date(Date.now() + WAIT_MS + USE_TTL_MS) } : {}) }, { transaction: t });
    return row;
  });
  if (!r) return { ok: false, code: 'recovery_already_handled', status: 409 };
  audit(req, 'security.recovery_approve', r.user_id, { request_id: r.id, status: r.status }, userId);
  if (r.status === 'waiting') {
    const user = await M().User.findByPk(r.user_id);
    tell('recovery', req, user, r, 'approved');
    tell('recoveryOwners', user, r, (await ownersAround(user.id)).owners.filter((o) => o.owner_id !== userId));
  }
  return { ok: true, status: r.status };
}
async function stopByApprover(req, userId, id) {
  const hit = (await inboxWhere(await meOf(userId))).find((x) => x.r.id === Number(id));
  if (!hit) return { ok: false, code: 'not_found', status: 404 };
  return (await cancel(req, hit.r, { by: userId, how: hit.staff ? 'staff' : 'owner' })) ? { ok: true } : { ok: false, code: 'recovery_already_handled', status: 409 };
}

/** 한 시간마다 — 기간이 지난 요청을 닫고, 풀 수 있게 된 사람에게 한 번 알린다. */
async function tick() {
  const { AccountRecoveryRequest, User } = M();
  await AccountRecoveryRequest.update({ status: 'expired', closed_at: new Date(), closed_how: 'expired' }, { where: { status: { [Op.in]: LIVE }, expires_at: { [Op.lte]: new Date() } } });
  const due = await AccountRecoveryRequest.findAll({ where: { status: 'waiting', ready_at: { [Op.lte]: new Date() }, ready_noticed_at: null }, limit: 100 });
  for (const r of due) {
    const [n] = await AccountRecoveryRequest.update({ ready_noticed_at: new Date() }, { where: { id: r.id, ready_noticed_at: null } });
    const user = n ? await User.findByPk(r.user_id) : null;
    if (user && user.status === 'active') tell('recovery', null, user, r, 'ready');
  }
  return due.length;
}
function initAccountRecoveryCron() {
  setInterval(() => { tick().catch((e) => console.warn('[account recovery tick]', e.message)); }, 60 * 60 * 1000).unref();
}

module.exports = { view, sendCode, checkCode, start, startNotMe, release, cancel, onSignedIn, active, isReady, inbox, hasInbox, approve, stopByApprover, tick, initAccountRecoveryCron, WAIT_MS, STAFF_NEEDED };
