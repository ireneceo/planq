// services/accessToken.js — 접속 토큰(15분)을 **내고 확인하는 한 곳** (docs/ACCOUNT_SECURITY_DESIGN.md 2-2 · FIX-2 · 2026-12-30)
//
//   서명만 보면 «끊은 기기» 가 15분 동안 계속 읽고 쓴다. 그래서 방금 끊긴 기기·사람을 메모리에 들고 토큰의 iat 와 견준다.
//     deviceCut   기기 id → 끊은 시각(초)
//     userCut     사람 id → 이 시각까지 나간 토큰은 전부 무효(모두 끊기 · users.sessions_valid_from)
//     noDidCut    사람 id → 기기 표식이 없는 옛 토큰만 무효
//   기록은 가장 긴 토큰 수명 + 1분만 들고 있으면 된다(그 뒤에는 토큰이 스스로 죽는다). 서버가 다시 뜨면 boot() 가 표에서 읽는다.
//   ★ 프로세스가 하나(PM2 fork)라 메모리로 충분하다. cluster 로 늘리면 이 목록이 갈라진다 — docs/OPS_ACCOUNT_SECURITY.md
//   ★ 접속 토큰을 확인하는 새 자리는 jwt.verify 를 직접 부르지 말고 verifyAccess 를 부른다(가드 loginfunnel).
'use strict';
const jwt = require('jsonwebtoken');

const EXPIRES_IN = () => process.env.JWT_EXPIRES_IN || '15m';
function ttlSec() {
  const m = /^(\d+)\s*(s|m|h|d)?$/.exec(String(EXPIRES_IN()).trim());
  if (!m) return 900;
  return Number(m[1]) * ({ s: 1, m: 60, h: 3600, d: 86400 }[m[2] || 's']);
}
// 기록을 들고 있는 시간 — 가장 오래 사는 접속 토큰(관리자 대리 로그인 30분) + 1분
const keepSec = () => Math.max(ttlSec(), 30 * 60) + 60;
const nowSec = () => Math.floor(Date.now() / 1000);

const deviceCut = new Map();
const userCut = new Map();
const noDidCut = new Map();

function put(map, key, sec) {
  const k = Number(key);
  if (!k) return;
  map.set(k, Math.max(sec, map.get(k) || 0));
  const old = nowSec() - keepSec();
  for (const [id, s] of map) if (s < old) map.delete(id);
}
const cutDevice = (did, sec = nowSec()) => put(deviceCut, did, sec);
const cutUser = (uid, sec = nowSec()) => put(userCut, uid, sec);
const cutNoDid = (uid, sec = nowSec()) => put(noDidCut, uid, sec);

function cutoffFor(userId, did) {
  return Math.max(
    userCut.get(Number(userId)) || 0,
    did ? (deviceCut.get(Number(did)) || 0) : (noDidCut.get(Number(userId)) || 0),
  );
}

/** 접속 토큰 발급. did = 로그인 기기 행 id(없으면 싣지 않는다 — 본인 확인을 통과할 수 없는 토큰이 된다). */
function signAccess(user, did = null) {
  const payload = { userId: user.id, email: user.email };
  if (did) payload.did = Number(did);
  // 같은 초에 끊고 다시 로그인하면 iat 가 끊은 시각과 같아 새 토큰까지 거절된다 → 끊은 시각 다음 초로 낸다.
  const cut = cutoffFor(user.id, did);
  if (cut >= nowSec()) payload.iat = cut + 1;
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: EXPIRES_IN() });
}

function revokedError() { return new jwt.TokenExpiredError('session revoked', new Date()); }

/** 이미 푼 토큰이 끊긴 것인가. */
function isCut(decoded) {
  const uid = decoded.userId || decoded.id;
  const cut = cutoffFor(uid, decoded.did);
  return cut > 0 && Number(decoded.iat || 0) <= cut;
}

/**
 * 접속 토큰 확인. 실패는 jsonwebtoken 과 같은 모양으로 던진다.
 *   끊긴 토큰 = TokenExpiredError → 화면이 새로고침을 해 보고, 그것도 거절되면 로그인 화면으로 간다.
 *   용도가 박힌 토큰(kind·purpose — 이미지·앱 복귀 코드)은 e.code = 'wrong_token_kind'.
 */
function verifyAccess(token) {
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  if (decoded && (decoded.kind || decoded.purpose)) {
    const e = new jwt.JsonWebTokenError('wrong token kind'); e.code = 'wrong_token_kind'; throw e;
  }
  if (isCut(decoded)) throw revokedError();
  return decoded;
}

// cronalive-exempt: 사람·기기 단위 로그인 끊기 목록이다 — 워크스페이스 데이터가 아니다
/** 서버 시작 때 — 방금(토큰 수명 안) 끊긴 것을 표에서 다시 읽는다. */
async function boot() {
  const { Op } = require('sequelize');
  const { LoginDevice, User } = require('../models');
  const since = new Date(Date.now() - keepSec() * 1000);
  const [ds, us] = await Promise.all([
    LoginDevice.findAll({ where: { revoked_at: { [Op.gte]: since } }, attributes: ['id', 'user_id', 'revoked_at'], raw: true }),
    User.findAll({ where: { sessions_valid_from: { [Op.gte]: since } }, attributes: ['id', 'sessions_valid_from'], raw: true }),
  ]);
  for (const d of ds) cutDevice(d.id, Math.floor(new Date(d.revoked_at).getTime() / 1000));
  for (const u of us) cutUser(u.id, Math.floor(new Date(u.sessions_valid_from).getTime() / 1000));
  if (ds.length || us.length) console.log(`[accessToken] 방금 끊긴 기기 ${ds.length} · 사람 ${us.length} 다시 읽음`);
}

/** Q Note 가 시작할 때 받아 가는 목록(내부 문). */
function snapshot() {
  const list = (m) => [...m].map(([id, cutoff]) => ({ id, cutoff }));
  return { devices: list(deviceCut), users: list(userCut), no_device: list(noDidCut), ttl_sec: keepSec() };
}

module.exports = { signAccess, verifyAccess, isCut, cutDevice, cutUser, cutNoDid, boot, snapshot, nowSec, ttlSec };
