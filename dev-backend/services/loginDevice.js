// services/loginDevice.js — 로그인한 기기: 브라우저 표식(쿠키 pq_dev)과 login_devices 행 (docs/ACCOUNT_SECURITY_DESIGN.md 2-1 · FIX-3·4·6)
//
//   pq_dev = `v1.<browser_id>.<서명>` · HttpOnly · /api/auth · 400일. 이 값만으로는 아무 데도 못 들어간다 — «전에 보던 브라우저인가» 만 답한다.
//   로그인 = findOrCreate(없으면 새 기기, 끊긴 것이면 되살림) · 새로고침 = attachToRow(옛 로그인에 조용히 붙임, 알림 없음).
'use strict';
const crypto = require('crypto');
const { cookieSecure, resolveClientKind } = require('./authTokens');

const COOKIE = 'pq_dev';
const COOKIE_PATH = '/api/auth';
const COOKIE_TTL_MS = 400 * 24 * 60 * 60 * 1000;   // 브라우저가 허용하는 가장 긴 수명
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// 파생 열쇠 — JWT_SECRET 을 그대로 쓰지 않는다(pq_img·pq_device 선례)
const KEY = crypto.createHmac('sha256', String(process.env.JWT_SECRET || '')).update('pq_dev/v1').digest();
const mac = (id) => crypto.createHmac('sha256', KEY).update(id).digest('base64url');

const newBrowserId = () => crypto.randomUUID();
const isBrowserId = (v) => typeof v === 'string' && UUID_RE.test(v);

/** 이 요청이 실어 온 브라우저 표식(서명이 맞을 때만). */
function readBrowserId(req) {
  const m = /^v1\.([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})$/.exec(String(req?.cookies?.[COOKIE] || ''));
  if (!m || !isBrowserId(m[1])) return null;
  const a = Buffer.from(m[2]); const b = Buffer.from(mac(m[1]));
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? m[1] : null;
}
function writeCookie(res, browserId) {
  res.cookie(COOKIE, `v1.${browserId}.${mac(browserId)}`, {
    httpOnly: true, secure: cookieSecure(res), sameSite: 'lax', path: COOKIE_PATH, maxAge: COOKIE_TTL_MS,
  });
}
/** 구글·애플로 나가기 전 — 돌아오는 요청에 쿠키가 안 실릴 수 있어(애플 form_post) 표식을 미리 심고 값을 돌려준다. */
function ensureBrowserId(req, res) {
  const id = readBrowserId(req) || newBrowserId();
  writeCookie(res, id);
  return id;
}

const uaOf = (req) => String(req?.headers?.['user-agent'] || '').slice(0, 500);
function countryOf(req) {
  const c = require('./geoCountry').countryOf(req?.ip);
  return c === 'ZZ' ? null : c;
}
const isDup = (e) => e && (e.name === 'SequelizeUniqueConstraintError' || (e.parent && e.parent.code === 'ER_DUP_ENTRY'));

function rowValues(req, { clientKind, method }) {
  const now = new Date();
  return {
    client_kind: clientKind || resolveClientKind(req), user_agent: uaOf(req), country: countryOf(req),
    login_method: method ? String(method).slice(0, 24) : null, last_seen_at: now,
  };
}

/**
 * 로그인한 순간의 기기. fresh = 처음 보거나 끊겼던 기기(새 기기 알림 대상).
 * @returns {{ device, fresh:boolean }}
 */
async function findOrCreate(req, userId, { browserId, clientKind, method, transaction = null }) {
  const { LoginDevice } = require('../models');
  const where = { user_id: userId, browser_id: browserId };
  const vals = rowValues(req, { clientKind, method });
  let device = await LoginDevice.findOne({ where, transaction });
  if (!device) {
    try {
      device = await LoginDevice.create({ ...where, ...vals, first_seen_at: vals.last_seen_at }, { transaction });
      return { device, fresh: true };
    } catch (e) {
      if (!isDup(e)) throw e;
      device = await LoginDevice.findOne({ where, transaction, ...(transaction ? { lock: transaction.LOCK.UPDATE } : {}) });
      if (!device) throw e;
    }
  }
  const revived = !!device.revoked_at;
  // 로그인할 때마다 본인 확인은 비운다. 끊겼던 기기는 «처음 보는 기기» 로 되돌린다.
  await device.update({
    ...vals, step_up_at: null, step_up_method: null,
    ...(revived ? { revoked_at: null, revoked_reason: null, alerted_at: null, trusted_until: null } : {}),
  }, { transaction });
  return { device, fresh: revived };
}

/**
 * 새로고침·계정 전환 — 이 refresh 행의 기기. 행에 이미 있으면 그것이 정본이고, 없으면 붙인다(알림 없음 = 아는 기기).
 *   순서(FIX-6): 후속 행의 기기 → 쿠키 pq_dev → 새로. 행을 잠그고 하므로 동시에 온 다른 창은 먼저 붙은 것을 쓴다.
 *   ★ 실패해도 새로고침을 막지 않는다 — null 을 돌려주면 did 없는 토큰이 나간다(본인 확인만 못 한다).
 * @returns {number|null} login_devices.id
 */
async function attachToRow(req, res, row) {
  try {
    const { sequelize } = require('../config/database');
    const { RefreshToken, LoginDevice } = require('../models');
    const cookieId = readBrowserId(req);
    let device = row.login_device_id ? await LoginDevice.findByPk(row.login_device_id) : null;
    if (!device) {
      device = await sequelize.transaction(async (t) => {
        const locked = await RefreshToken.findByPk(row.id, { transaction: t, lock: t.LOCK.UPDATE });
        if (!locked) return null;
        for (const id of [locked.login_device_id]) if (id) { const d = await LoginDevice.findByPk(id, { transaction: t }); if (d) return d; }
        for (const nextId of [locked.replaced_by_id, locked.grace_successor_id]) {
          const next = nextId ? await RefreshToken.findByPk(nextId, { attributes: ['login_device_id'], transaction: t }) : null;
          const d = next && next.login_device_id ? await LoginDevice.findByPk(next.login_device_id, { transaction: t }) : null;
          if (d) { await locked.update({ login_device_id: d.id }, { transaction: t }); return d; }
        }
        // 쿠키의 기기가 끊긴 것이면 물려받지 않는다 — 옛 로그인이 끊은 기기를 되살리면 안 된다
        let browserId = cookieId;
        if (browserId) {
          const known = await LoginDevice.findOne({ where: { user_id: row.user_id, browser_id: browserId }, attributes: ['id', 'revoked_at'], transaction: t });
          if (known && known.revoked_at) browserId = null;
        }
        const { device: made } = await findOrCreate(req, row.user_id, {
          browserId: browserId || newBrowserId(), clientKind: locked.client_kind, method: null, transaction: t,
        });
        await locked.update({ login_device_id: made.id }, { transaction: t });
        return made;
      });
    }
    if (!device) return null;
    row.login_device_id = device.id;
    if (cookieId !== device.browser_id) writeCookie(res, device.browser_id);   // 행의 기기가 정본(FIX-4)
    if (Date.now() - new Date(device.last_seen_at).getTime() > 60 * 1000) {
      const c = countryOf(req);
      await device.update({ last_seen_at: new Date(), user_agent: uaOf(req) || device.user_agent, ...(c ? { country: c } : {}) });
    }
    return device.id;
  } catch (e) {
    console.warn('%s [auth] device attach failed row=%s %s', new Date().toISOString(), row && row.id, e.message);
    return null;
  }
}

/** 화면·메일에 보일 기기 이름 재료 — 브라우저·운영체제(모르면 null). */
function describe(userAgent, clientKind) {
  const s = String(userAgent || '');
  const pick = (table) => (table.find(([re]) => re.test(s)) || [])[1] || null;
  const os = pick([[/iPad/, 'iPad'], [/iPhone|iPod/, 'iPhone'], [/Android/, 'Android'], [/Windows/, 'Windows'],
    [/Macintosh|Mac OS X/, 'Mac'], [/CrOS/, 'ChromeOS'], [/Linux/, 'Linux']]);
  const app = ['ios', 'android', 'desktop'].includes(clientKind);
  const browser = app ? null : pick([[/Whale\//, 'Whale'], [/SamsungBrowser\//, 'Samsung Internet'], [/Edg(e|A|iOS)?\//, 'Edge'],
    [/OPR\/|Opera/, 'Opera'], [/Firefox\/|FxiOS\//, 'Firefox'], [/Chrome\/|CriOS\//, 'Chrome'], [/Safari\//, 'Safari']]);
  return { kind: clientKind || 'web', os, browser };
}

module.exports = {
  COOKIE, readBrowserId, writeCookie, ensureBrowserId, newBrowserId, isBrowserId,
  findOrCreate, attachToRow, describe, countryOf,
};
