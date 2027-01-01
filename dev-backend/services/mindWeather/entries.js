// 마음 날씨 기록 — 하루 한 줄, 주인은 사람. 조건은 언제나 user_id = 로그인한 사람 (docs/MIND_WEATHER_DESIGN.md 2절)
//   ★ 저장·지움을 감사 기록에 남기지 않는다(D158 — «모든 CUD 감사» 의 예외). 내용은 로그에 찍지 않는다.
'use strict';
const { Op } = require('sequelize');
const { sequelize } = require('../../config/database');
const { ymd, todayInTz } = require('../../utils/datetime');
const catalog = require('./catalog');
const seal = require('./seal');
const { MindError } = require('./errors');

const M = () => require('../../models');
const NOTE_MAX = 500;
const REASON_TEXT_MAX = 200;
const FIRST_DAY = '2000-01-01';

function readDate(v) {
  const s = String(v || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || s < FIRST_DAY) throw new MindError('invalid_date');
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) throw new MindError('invalid_date');
  return s;
}

const ids = (v, ok, code) => {
  if (!Array.isArray(v) || v.length > 200 || v.some((x) => typeof x !== 'string' || !ok(x))) throw new MindError(code);
  return [...new Set(v)];
};
const text = (v, max, code) => {
  if (v === null) return null;
  if (typeof v !== 'string') throw new MindError(code);
  const s = v.trim();
  if (s.length > max) throw new MindError(`${code}_too_long`);
  return s || null;
};

/** 보낸 칸만 바꾼다. 이미 있던 말(다른 언어로 골랐거나 목록에서 뺀 말)은 그대로 둘 수 있다. */
function merge(prev, patch, lang) {
  const b = { ...prev };
  const has = (k) => Object.prototype.hasOwnProperty.call(patch, k);
  if (has('weather')) {
    if (patch.weather !== null && !(typeof patch.weather === 'string' && catalog.isWeather(patch.weather))) throw new MindError('invalid_weather');
    b.weather = patch.weather;
  }
  if (has('words')) {
    const kept = new Set(prev.words);
    b.words = ids(patch.words, (x) => kept.has(x) || catalog.isPickable(x, lang), 'invalid_words');
  }
  if (has('reasons')) b.reasons = ids(patch.reasons, catalog.isReason, 'invalid_reasons');
  if (has('note')) b.note = text(patch.note, NOTE_MAX, 'note');
  if (has('reason_text')) b.reason_text = text(patch.reason_text, REASON_TEXT_MAX, 'reason_text');
  return b;
}

const EMPTY = { weather: null, words: [], reasons: [], note: null, reason_text: null, lang: null, city: null };

/** 화면으로 나가는 모양 — 암호문·판 번호는 싣지 않는다 */
const viewOf = (date, b) => ({
  date, weather: b.weather, words: b.words, reasons: b.reasons, note: b.note, reason_text: b.reason_text, lang: b.lang, city: b.city,
});

const RETRY = new Set(['SequelizeUniqueConstraintError', 'ER_LOCK_DEADLOCK']);

/** 남기기·고치기. 같은 날짜가 있으면 고치기다(처음 쓴 워크스페이스는 바뀌지 않는다). */
async function save(ctx, rawDate, patch, { cityKey = null } = {}) {
  const date = readDate(rawDate);
  const { MindWeatherEntry } = M();
  for (let n = 1; ; n += 1) {
    try {
      return await sequelize.transaction(async (t) => {
        const row = await MindWeatherEntry.findOne({ where: { user_id: ctx.userId, entry_date: date }, transaction: t, lock: t.LOCK.UPDATE });
        if (!row && date > todayInTz(ctx.tz)) throw new MindError('future_date');
        let prev = EMPTY;
        if (row) {
          // 못 푸는 줄 위에 새 글을 덮으면 원래 기록이 사라진다 — 지우기만 된다
          try { prev = seal.openEntry(row.body_enc, ctx.userId, date); } catch { throw new MindError('unreadable', 409); }
        }
        const b = merge(prev, patch, ctx.lang);
        b.lang = Object.prototype.hasOwnProperty.call(patch, 'words') || !b.lang ? ctx.lang : b.lang;
        b.city = b.city || cityKey;
        const values = { body_enc: seal.sealEntry(b, ctx.userId, date), catalog_version: catalog.versionOf(ctx.lang) };
        if (row) await row.update(values, { transaction: t });
        else await MindWeatherEntry.create({ user_id: ctx.userId, entry_date: date, business_id: ctx.businessId, ...values }, { transaction: t });
        return viewOf(date, b);
      });
    } catch (e) {
      // 두 기기가 같은 날을 동시에 처음 남겼다 — 진 쪽이 다시 읽고 합친다
      if (n < 4 && (RETRY.has(e.name) || RETRY.has(e.parent && e.parent.code))) continue;
      throw e;
    }
  }
}

/** 풀어서 읽기. 못 푼 줄은 조용히 빼지 않고 수로 알린다. rows 는 안에서만 쓴다(business_id 포함). */
async function readRange(userId, { from = null, to = null } = {}) {
  const where = { user_id: userId };
  if (from || to) where.entry_date = { ...(from ? { [Op.gte]: readDate(from) } : {}), ...(to ? { [Op.lte]: readDate(to) } : {}) };
  const raw = await M().MindWeatherEntry.findAll({ where, order: [['entry_date', 'ASC']], raw: true });
  const rows = []; let unreadable = 0;
  for (const r of raw) {
    const date = ymd(r.entry_date);
    try { rows.push({ ...viewOf(date, seal.openEntry(r.body_enc, userId, date)), business_id: r.business_id }); } catch { unreadable += 1; }
  }
  return { rows, unreadable };
}

const strip = ({ business_id, ...e }) => e;   // eslint-disable-line no-unused-vars

async function list(ctx, range) {
  const { rows, unreadable } = await readRange(ctx.userId, range);
  return { entries: rows.map(strip), unreadable, extra_words: catalog.extraWords(rows.flatMap((r) => r.words), ctx.lang) };
}

async function getOne(ctx, rawDate) {
  const date = readDate(rawDate);
  const { rows, unreadable } = await readRange(ctx.userId, { from: date, to: date });
  if (unreadable) return { entry: null, unreadable: true, extra_words: {} };
  if (!rows.length) return { entry: null, unreadable: false, extra_words: {} };
  return { entry: strip(rows[0]), row: rows[0], unreadable: false, extra_words: catalog.extraWords(rows[0].words, ctx.lang) };
}

async function removeOne(ctx, rawDate) {
  return M().MindWeatherEntry.destroy({ where: { user_id: ctx.userId, entry_date: readDate(rawDate) } });
}
const removeAll = (userId) => M().MindWeatherEntry.destroy({ where: { user_id: userId } });

/** 탈퇴 · 꺼진 뒤 «지난 기록 지우기» — 기록과 설정을 행째 */
async function wipeUser(userId, transaction) {
  const { MindWeatherEntry, MindWeatherPref } = M();
  const n = await MindWeatherEntry.destroy({ where: { user_id: userId }, transaction });
  await MindWeatherPref.destroy({ where: { user_id: userId }, transaction });
  return n;
}

module.exports = { save, list, getOne, readRange, removeOne, removeAll, wipeUser, readDate };
