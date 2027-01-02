// 결제 알림이 쉬는 날 — 한 곳 (docs/PAYMENT_AUTO_MAIL_DESIGN.md §1, Irene 2027-01-01 «기준은 공휴일만»)
//   주말은 보지 않는다. 공휴일이면 «다음 공휴일 아닌 날» 오전 9시(워크스페이스 시간대).
//   근무 달력(workspaceHolidays)과 일부러 나눈다 — 거기는 근무 요일에 떨어진 휴일만 세고, 나라를 시간대로 짐작하지 않는다.
//   여기서 나라를 잘못 짚어도 결과는 «하루 늦게 나감» 이라 짐작을 허용한다. 화면에는 어느 나라 기준인지 적는다.
const { Op } = require('sequelize');
const { Business, WorkspaceHoliday, AutoMailSetting } = require('../models');
const { datasetYear, isSupportedCountry, SUPPORTED_COUNTRIES } = require('./workspaceHolidays');
const { ymd, addDaysStr, dateStrInTz, startOfDayInTz } = require('../utils/datetime');

const SEND_HOUR = 9;
const SEND_UNTIL = 18;
const BIZ_ATTRS = ['id', 'timezone', 'holiday_country', 'tax_country'];
const tzOf = (biz) => (biz && biz.timezone) || 'Asia/Seoul';

function countryOf(biz) {
  for (const cc of [biz.holiday_country, biz.tax_country, tzOf(biz) === 'Asia/Seoul' ? 'KR' : null]) if (isSupportedCountry(cc)) return cc;
  return null;
}

const localDay = (biz, at = new Date()) => dateStrInTz(at, tzOf(biz));
const localHour = (biz, at = new Date()) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: tzOf(biz), hour: '2-digit', hourCycle: 'h23' }).format(at));
function atNine(biz, day) {
  const t = new Date(startOfDayInTz(day, tzOf(biz)).getTime() + SEND_HOUR * 3600000);
  return new Date(t.getTime() + (SEND_HOUR - localHour(biz, t)) * 3600000);   // 서머타임이 바뀌는 날 1시간 보정
}

async function loadBiz(bizOrId) {
  if (bizOrId && typeof bizOrId === 'object' && bizOrId.timezone !== undefined && bizOrId.holiday_country !== undefined) return bizOrId;
  return Business.findByPk(typeof bizOrId === 'object' ? bizOrId.id : bizOrId, { attributes: BIZ_ATTRS });
}

/** day 부터 45일 안의 공휴일 이름표 — 그 워크스페이스에서 고친 행(직접 추가·끔)이 나라 목록을 이긴다. */
async function holidayMap(biz, from, days = 45) {
  const to = addDaysStr(from, days);
  const map = new Map();
  const cc = countryOf(biz);
  if (cc) for (const y of new Set([from.slice(0, 4), to.slice(0, 4)])) for (const h of datasetYear(cc, y)) map.set(h.date, { ko: h.name, en: h.name_en || h.name });
  const rows = await WorkspaceHoliday.findAll({ where: { business_id: biz.id, date: { [Op.between]: [from, to] } }, raw: true });
  for (const r of rows) { const d = ymd(r.date); if (r.is_off) map.set(d, { ko: r.name, en: r.name_en || r.name }); else map.delete(d); }
  return map;
}

async function pauseOn(businessId) {
  const s = await AutoMailSetting.findByPk(businessId, { attributes: ['holiday_pause'] });
  return !s || s.holiday_pause !== false;
}

/** day 이후(그날 포함) 첫 «공휴일 아닌 날». 쉬기를 껐으면 그날 그대로. map 을 주면 다시 읽지 않는다. */
async function nextOpenDay(bizOrId, day, { map = null, pause = null } = {}) {
  const biz = await loadBiz(bizOrId);
  if (!(pause === null ? await pauseOn(biz.id) : pause)) return day;
  const m = map || await holidayMap(biz, day);
  let d = day;
  for (let i = 0; i < 40 && m.has(d); i += 1) d = addDaysStr(d, 1);
  return d;
}

/** 지금이 쉬는 날이면 { restUntil: Date, day, name }, 아니면 null */
async function restNow(bizOrId, now = new Date()) {
  const biz = await loadBiz(bizOrId);
  if (!biz || !(await pauseOn(biz.id))) return null;
  const today = localDay(biz, now);
  const map = await holidayMap(biz, today);
  if (!map.has(today)) return null;
  const day = await nextOpenDay(biz, today, { map, pause: true });
  return { restUntil: atNine(biz, day), day, name: map.get(today) };
}

/** PlanQ 자체 안내(체험·갱신·면제) — 쉬는 날이고 하루 넘게 남았으면 그 단계를 내일로 미룬다. */
async function restsUnlessUrgent(bizOrId, deadline, now = new Date()) {
  if (deadline && new Date(deadline).getTime() - now.getTime() <= 86400000 && new Date(deadline) > now) return false;
  return !!(await restNow(bizOrId, now));
}

/** 공휴일 자료에 올해(11월부터는 내년)가 없으면 «공휴일 아님» 으로 조용히 지나간다 — 매달 1일에 운영자에게 알린다. */
async function warnMissingYears(now = new Date()) {
  if (now.getUTCDate() !== 1) return [];
  const y = now.getUTCFullYear();
  const years = now.getUTCMonth() >= 10 ? [y, y + 1] : [y];
  const missing = SUPPORTED_COUNTRIES.flatMap((cc) => years.filter((yy) => !datasetYear(cc, yy).length).map((yy) => `${cc} ${yy}`));
  if (missing.length) {
    // notifylang-exempt: 플랫폼 운영자에게만 간다
    await require('./platformNotify').notifyPlatformAdmins({ eventKind: 'feedback', emailOnly: true, title: '[운영] 공휴일 자료가 비어 있습니다',
      body: `${missing.join(', ')} 공휴일 자료가 없어 그 해에는 결제 알림이 공휴일에도 나갑니다. config/holidays 를 채워 주세요.` }).catch((e) => console.warn('[payHoliday] admin notice', e.message));
  }
  return missing;
}

module.exports = { SEND_HOUR, SEND_UNTIL, BIZ_ATTRS, countryOf, localDay, localHour, atNine, loadBiz, holidayMap, pauseOn, nextOpenDay, restNow, restsUnlessUrgent, warnMissingYears };
