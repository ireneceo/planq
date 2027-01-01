// 마음 날씨 — 시작·그만두기·묻기·도시·«나에게 잘 듣는 방법» (docs/MIND_WEATHER_DESIGN.md 2·4절)
'use strict';
const catalog = require('./catalog');
const seal = require('./seal');
const entries = require('./entries');
const { hasRecords } = require('./flag');
const { MindError } = require('./errors');

const M = () => require('../../models');
const CONSENT_VERSION = 'mw-2027-01';   // 처음 안내 글의 판 — 글이 바뀌면 올린다
const MODES = ['today', 'diary'];
const HELPS_MAX = 2000;

const find = (userId) => M().MindWeatherPref.findByPk(userId);

/** 시작한 사람의 설정. 시작 전이면 409 — 아무것도 저장하지 않는다. */
async function started(userId) {
  const p = await find(userId);
  if (!p || !p.started_at) throw new MindError('not_started', 409);
  return p;
}

async function view(ctx) {
  const p = await find(ctx.userId);
  const on = !!(p && p.started_at);
  return {
    started: on, consent_version: CONSENT_VERSION,
    mode: on ? p.mode : 'today', ask_on: on ? !!p.ask_on : true, city_key: on ? p.city_key : null,
    has_helps: !!(p && p.helps_enc), has_records: await hasRecords(ctx.userId),
  };
}

async function start(ctx, { mode, consent_version: consent }) {
  if (!MODES.includes(mode)) throw new MindError('invalid_mode');
  if (consent !== CONSENT_VERSION) throw new MindError('consent_outdated', 409);   // 옛 안내를 보고 누른 것 — 새 글을 다시 보인다
  const { MindWeatherPref } = M();
  const now = new Date();
  const values = { started_at: now, mode, consent_version: consent, consent_at: now, ask_on: true };
  const [p, created] = await MindWeatherPref.findOrCreate({ where: { user_id: ctx.userId }, defaults: { user_id: ctx.userId, ...values } });
  if (!created) await p.update(p.started_at ? { mode, consent_version: consent, consent_at: now } : values);
  return view(ctx);
}

/** 그만 쓰기 — 기록은 두거나(erase:false) 전부 지운다. */
async function stop(ctx, { erase = false }) {
  const p = await started(ctx.userId);
  if (erase === true) await entries.wipeUser(ctx.userId);
  else await p.update({ started_at: null });
  return view(ctx);
}

async function update(ctx, body) {
  const p = await started(ctx.userId);
  const patch = {};
  if (body.mode !== undefined) { if (!MODES.includes(body.mode)) throw new MindError('invalid_mode'); patch.mode = body.mode; }
  if (body.ask_on !== undefined) {
    if (typeof body.ask_on !== 'boolean') throw new MindError('invalid_ask_on');
    patch.ask_on = body.ask_on;
    if (body.ask_on) patch.missed_days = 0;
  }
  if (body.city_key !== undefined) {
    if (body.city_key !== null && !catalog.cityOf(body.city_key)) throw new MindError('invalid_city');
    patch.city_key = body.city_key;
  }
  if (Object.keys(patch).length) await p.update(patch);
  return view(ctx);
}

async function getHelps(ctx) {
  const p = await started(ctx.userId);
  if (!p.helps_enc) return { helps: null };
  try { return { helps: seal.openHelps(p.helps_enc, ctx.userId) }; } catch { return { helps: null, unreadable: true }; }
}
async function setHelps(ctx, { helps }) {
  const p = await started(ctx.userId);
  if (helps !== null && typeof helps !== 'string') throw new MindError('invalid_helps');
  const s = (helps || '').trim();
  if (s.length > HELPS_MAX) throw new MindError('helps_too_long');
  await p.update({ helps_enc: s ? seal.sealHelps(s, ctx.userId) : null });
  return { helps: s || null };
}

module.exports = { started, view, start, stop, update, getHelps, setHelps, CONSENT_VERSION };
