// 그 도시의 낮 날씨 하루 한 번 — MET Norway Locationforecast (docs/MIND_WEATHER_DESIGN.md 8절)
// cronalive-exempt: 도시 축 — 고른 도시 목록만 읽고 사람·워크스페이스로 나가는 것이 없다
//   약속: 식별되는 User-Agent(서비스 이름과 공개 주소만) · Expires 전에 다시 안 부름 · 좌표 소수 4자리 이하 · 정각을 피함.
//   보내는 것은 도시 좌표뿐이다. 못 받은 날은 비워 둔다 — 지난 날짜를 나중에 채우지 않는다. 화면에는 «날씨 자료: MET Norway (CC BY 4.0)».
'use strict';
const cron = require('node-cron');
const { Op } = require('sequelize');
const { dateStrInTz } = require('../../utils/datetime');
const catalog = require('./catalog');

const M = () => require('../../models');
const SOURCE = 'met_norway';
const API = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
const UA = 'PlanQ/1.0 https://planq.kr';
const HOURS = new Set([12, 13, 14]);   // 현지 낮 12시대에 한 번, 실패하면 2시대까지만 다시
const expires = new Map();   // 도시 → 이 시각 전에는 다시 부르지 않는다

/** symbol_code → 맑음·흐림·비·눈. 모르는 값은 null(지어내지 않는다). 진눈깨비는 눈으로 본다. */
function conditionOf(symbol) {
  const s = String(symbol || '').replace(/_(day|night|polartwilight)$/, '');
  if (/snow|sleet/.test(s)) return 'snow';
  if (/rain|thunder/.test(s)) return 'rain';
  if (s === 'clearsky' || s === 'fair') return 'clear';
  if (s === 'partlycloudy' || s === 'cloudy' || s === 'fog') return 'cloudy';
  return null;
}

/** 지금 시각의 값 하나 — 이미 지난 가장 가까운 시각(없으면 첫 값). */
function pick(json, now) {
  const ts = (json && json.properties && json.properties.timeseries) || [];
  const cur = ts.filter((x) => new Date(x.time) <= now).pop() || ts[0];
  if (!cur || Math.abs(new Date(cur.time) - now) > 3 * 3600 * 1000) return null;
  const next = cur.data.next_1_hours || cur.data.next_6_hours;
  const condition = conditionOf(next && next.summary && next.summary.symbol_code);
  const temp = cur.data.instant && cur.data.instant.details ? cur.data.instant.details.air_temperature : null;
  return condition ? { condition, temp: Number.isFinite(temp) ? temp : null } : null;
}

const hourIn = (tz, now) => Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(now));

async function run({ now = new Date(), fetchFn = fetch, gapMs = 400 } = {}) {
  const { MindWeatherPref, CityWeatherDay } = M();
  const picked = await MindWeatherPref.findAll({ where: { city_key: { [Op.ne]: null }, started_at: { [Op.ne]: null } }, attributes: ['city_key'], group: ['city_key'], raw: true });
  const r = { due: 0, saved: 0, failed: 0 };
  for (const { city_key: key } of picked) {
    const c = catalog.cityOf(key);
    if (!c || !HOURS.has(hourIn(c.tz, now))) continue;
    const date = dateStrInTz(now, c.tz);
    if (await CityWeatherDay.findOne({ where: { city_key: key, date, source: SOURCE }, attributes: ['id'] })) continue;
    if ((expires.get(key) || 0) > now.getTime()) continue;
    r.due += 1;
    try {
      const res = await fetchFn(`${API}?lat=${c.lat}&lon=${c.lon}`, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
      const exp = Date.parse(res.headers.get('expires') || '');
      if (Number.isFinite(exp)) expires.set(key, exp);
      if (res.status === 429 || res.status === 403) { r.failed += 1; console.warn('[mind-weather] MET', res.status, '— 이번 회차 멈춤'); break; }
      const got = res.ok ? pick(await res.json(), now) : null;
      if (!got) { r.failed += 1; continue; }
      await CityWeatherDay.bulkCreate([{ city_key: key, date, weather_condition: got.condition, temp: got.temp, source: SOURCE }], { ignoreDuplicates: true });
      r.saved += 1;
    } catch (e) { r.failed += 1; console.warn('[mind-weather] MET', e.code || e.name); }
    await new Promise((ok) => { setTimeout(ok, gapMs); });
  }
  return r;
}

function initCityWeatherCron() {
  cron.schedule('17 * * * *', () => {
    run().then((r) => { if (r.due) console.log('[mind-weather] city', JSON.stringify(r)); }).catch((e) => console.warn('[mind-weather] city', e.code || e.name));
  });
}

module.exports = { initCityWeatherCron, run, conditionOf, pick, _forget: () => expires.clear() };
