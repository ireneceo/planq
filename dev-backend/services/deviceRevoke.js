// services/deviceRevoke.js — 로그인을 **끊는 한 곳** (docs/ACCOUNT_SECURITY_DESIGN.md 2-2 · FIX-1·7·8 · 2026-12-30)
//
//   revokeDevice  기기 하나          revokeLegacy  기기 표식이 없던 예전 로그인 묶음
//   revokeOthers  지금 기기만 남김    revokeAll     전부(재설정·정지·탈퇴·«내가 아닙니다»)
//   순서: 기기 행 → refresh 행 → 접속 토큰(메모리 — 바로 401) → 실시간 연결 → 푸시 주소·위젯 열쇠 → Q Note(음성 노트 서버)
//
//   ★ 사람 단위로 RefreshToken 을 닫는 코드를 다른 파일에 새로 쓰지 않는다(가드 loginfunnel) — 쓰면 접속 토큰·Q Note·푸시가 빠진다.
//   ★ 로그아웃은 여기를 부르지 않는다 — 그 기기의 refresh 행만 닫고 기기는 «아는 기기» 로 남긴다(FIX-3).
'use strict';
const { Op } = require('sequelize');
const access = require('./accessToken');
// ★ 접속 토큰을 끊는 시각은 행을 다 닫은 **뒤** 다시 잰다 — 닫는 데 1초가 넘으면 그사이 나간 토큰이 살아남는다.

const ioOf = () => global.__planqIo || null;

function sendToQnote(body, attempt = 0) {
  const key = process.env.INTERNAL_API_KEY;
  if (!key) return Promise.resolve(false);
  const base = process.env.QNOTE_INTERNAL_URL || 'http://localhost:8000';
  return fetch(`${base}/api/internal/session-cut`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-internal-api-key': key },
    body: JSON.stringify(body), signal: AbortSignal.timeout(4000),
  }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return true; })
    .catch((e) => {
      console.warn('%s [deviceRevoke] qnote 전달 실패 user=%s 시도=%d %s', new Date().toISOString(), body.user_id, attempt + 1, e.message);
      if (attempt >= 1) return false;
      return new Promise((resolve) => { setTimeout(() => resolve(sendToQnote(body, attempt + 1)), 3000).unref(); });
    });
}

/** 실시간 연결 끊기 — keepDid 를 주면 그 기기만 남긴다. onlyDid 를 주면 그 기기 + 표식 없는 연결만. */
async function dropSockets(userId, { keepDid = null, onlyDid = null, legacyOnly = false } = {}) {
  const io = ioOf();
  if (!io) return;
  try {
    const sockets = await io.in(`user:${userId}`).fetchSockets();
    for (const s of sockets) {
      const did = s.data && s.data.did ? Number(s.data.did) : null;
      if (keepDid && did === Number(keepDid)) continue;
      if (onlyDid && did && did !== Number(onlyDid)) continue;
      if (legacyOnly && did) continue;
      s.disconnect(true);
    }
  } catch (e) { console.warn('[deviceRevoke] sockets', e.message); }
}

/** 푸시 주소·위젯 열쇠 닫기. where 는 login_device_id 조건(전부면 비움). */
async function closeSideKeys(userId, didWhere, reason) {
  const { PushSubscription, WidgetToken } = require('../models');
  try {
    const subs = await PushSubscription.findAll({ where: { user_id: userId, expired_at: null, ...didWhere } });
    for (const s of subs) await require('./pushHealth').markExpired(s);
  } catch (e) { console.warn('[deviceRevoke] push', e.message); }
  try {
    if (!Object.keys(didWhere).length) await require('./widgetTokens').revokeForUser(userId, reason);
    else await WidgetToken.update({ revoked_at: new Date(), revoked_reason: String(reason).slice(0, 32) }, { where: { user_id: userId, revoked_at: null, ...didWhere } });
  } catch (e) { console.warn('[deviceRevoke] widget', e.message); }
}

const closeDevices = (where, reason, at) => require('../models').LoginDevice.update(
  { revoked_at: at, revoked_reason: String(reason).slice(0, 32), step_up_at: null, trusted_until: null }, { where: { ...where, revoked_at: null } });
const closeTokens = (where, at, rowReason = 'device_revoked') => require('../models').RefreshToken.update(
  { revoked_at: at, revoked_reason: rowReason }, { where: { ...where, revoked_at: null } });
/** 회전되며 이미 닫힌 행(rotated)은 유예 창에서 후속을 살릴 수 있다 — 후속이 닫히면 같이 막히므로 따로 건드리지 않는다. */

async function revokeDevice(userId, did, reason = 'user') {
  const { LoginDevice } = require('../models');
  const device = await LoginDevice.findOne({ where: { id: Number(did) || 0, user_id: userId } });
  if (!device) return null;
  const at = new Date(access.nowSec() * 1000);
  await closeDevices({ id: device.id, user_id: userId }, reason, at);
  await closeTokens({ user_id: userId, login_device_id: device.id }, at);
  const cut = access.nowSec();
  access.cutDevice(device.id, cut); access.cutNoDid(userId, cut);
  await dropSockets(userId, { onlyDid: device.id });
  await closeSideKeys(userId, { login_device_id: device.id }, 'device_revoked');
  sendToQnote({ user_id: userId, did: device.id, cutoff: cut, scope: 'device' });
  return device;
}

async function revokeLegacy(userId, clientKind = null) {
  const at = new Date(access.nowSec() * 1000);
  const [n] = await closeTokens({ user_id: userId, login_device_id: null, ...(clientKind ? { client_kind: clientKind } : {}) }, at);
  const cut = access.nowSec();
  access.cutNoDid(userId, cut);
  await dropSockets(userId, { legacyOnly: true });
  await closeSideKeys(userId, { login_device_id: null }, 'device_revoked');
  sendToQnote({ user_id: userId, did: null, cutoff: cut, scope: 'no_device' });
  return n;
}

/** 지금 기기만 남기고 전부. 부른 쪽은 응답에 새 접속 토큰을 실어 준다(지금 것도 iat 로 닫힌다). */
async function revokeOthers(userId, keepDid, reason = 'user') {
  if (!keepDid) throw new Error('revokeOthers: keepDid required');
  const { User } = require('../models');
  const at = new Date(access.nowSec() * 1000);
  const notMe = { [Op.or]: [{ [Op.ne]: Number(keepDid) }, { [Op.is]: null }] };
  await closeDevices({ user_id: userId, id: { [Op.ne]: Number(keepDid) } }, reason, at);
  // 비밀번호·로그인 이메일을 바꿨으면 지금 기기도 «기억» 은 사라진다 — 다음 로그인에서 두 번째 확인을 다시 묻는다(2단계를 켠 사람)
  if (reason !== 'user') await require('../models').LoginDevice.update({ trusted_until: null }, { where: { id: Number(keepDid), user_id: userId } });
  const [n] = await closeTokens({ user_id: userId, login_device_id: notMe }, at);
  await User.update({ sessions_valid_from: at }, { where: { id: userId } });
  const cut = access.nowSec();
  access.cutUser(userId, cut);
  await dropSockets(userId, { keepDid });
  await closeSideKeys(userId, { login_device_id: notMe }, 'device_revoked');
  sendToQnote({ user_id: userId, did: Number(keepDid), cutoff: cut, scope: 'others' });
  return n;
}

/**
 * 전부. rowReason — refresh 행에 남길 이유(정지·재설정은 종전 'admin').
 */
async function revokeAll(userId, reason = 'admin', { rowReason = 'device_revoked' } = {}) {
  const { User } = require('../models');
  const at = new Date(access.nowSec() * 1000);
  await closeDevices({ user_id: userId }, reason, at);
  const [n] = await closeTokens({ user_id: userId }, at, rowReason);
  await User.update({ sessions_valid_from: at }, { where: { id: userId } });
  const cut = access.nowSec();
  access.cutUser(userId, cut);
  try { require('./socketRevoke').disconnectUser(ioOf(), userId); } catch { /* 소켓 없음 */ }
  await closeSideKeys(userId, {}, reason);
  sendToQnote({ user_id: userId, did: null, cutoff: cut, scope: 'all' });
  return n;
}

module.exports = { revokeDevice, revokeLegacy, revokeOthers, revokeAll, _test: { sendToQnote } };
