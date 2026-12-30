// 사용 통계 — 기기 값 사전 · 묶음 · 기기별 사용 셈 한 곳 (2026-12-30 · docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «5차» · Fable 설계)
//   Irene «모바일은 안뜨는데 … 디바이스별로도 사용률 따로» — ios·android·pwa 를 «앱» 하나로, 폰·PC 브라우저를 «웹» 하나로 접어 폰인지 알 수 없었다.
//   usage_daily.platform 값:
//     ios·android(네이티브 앱) · mweb(폰·태블릿 브라우저와 거기 설치한 웹앱) → 모바일
//     pcweb(PC 브라우저) · pwa(PC 에 설치한 웹앱) · desktop(데스크탑 앱)       → PC
//     web·app = 구분 안 됨(옛 줄 + device 를 안 보내는 옛 화면) — «PC» 로 세지 않는다. 사전 밖 값도 구분 안 됨.
// ★ User-Agent 로 추정하지 않는다(아이패드가 맥이라고 자칭한다) — 화면의 판정(recorderDevice.getDeviceKind)만 받는다.
// ★ 저장은 종류 값·묶음까지만 — 기기 모델·기기 id·OS 판을 넣으면 처리방침 1.6 문구를 벗어난다.
const PLATFORMS = ['ios', 'android', 'mweb', 'pcweb', 'pwa', 'desktop', 'web', 'app'];
const GROUPS = ['mobile', 'pc', 'unknown'];
const GROUP_OF = { ios: 'mobile', android: 'mobile', mweb: 'mobile', pcweb: 'pc', pwa: 'pc', desktop: 'pc' };
const DEVICES = ['phone', 'tablet', 'pc'];
const SPLIT_VALUES = ['ios', 'android', 'mweb', 'pcweb', 'pwa']; // 이 값이 처음 생긴 날 = 새 화면이 나간 날
// 값이 갈라지기 전에 같은 기기가 쓰던 값 — 방문(30분) 판정에서만 같이 본다. 안 보면 배포 날 모두 방문 +1 이 된다.
const LEGACY_OF = { pcweb: ['web'], mweb: ['web', 'app'], pwa: ['app'], ios: ['app'], android: ['app'] };
const MIN_DENOM = 10;
const MAX_UNKNOWN = 0.2;

const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
const groupOf = (platform) => own(GROUP_OF, String(platform)) || 'unknown';
const deviceOf = (v) => (DEVICES.includes(v) ? v : null);

/** (화면이 말한 종류, 기기) → 저장 값 */
function platformOf(kind, device) {
  const k = String(kind || '').toLowerCase();
  if (k === 'desktop' || k === 'ios' || k === 'android') return k;
  const d = deviceOf(device);
  if (d === 'phone' || d === 'tablet') return 'mweb';
  if (k === 'pwa') return d === 'pc' ? 'pwa' : 'app';
  return d === 'pc' ? 'pcweb' : 'web';
}

/** 방문 판정에 같이 볼 값들(자기 값 + 옛 짝) */
const visitPeers = (platform) => [platform, ...(own(LEGACY_OF, platform) || [])];

const pct = (n, d) => Math.round((n / d) * 1000) / 10;

/**
 * 기기별 사용 — rows: {d, uid, platform, visits}(보기 범위를 이미 거친 usage_daily 줄).
 *   창 = [max(since, splitFrom), end]. 사람마다 모바일·PC·구분 안 됨 줄이 있는지로 네 칸(합 = 전체 사람).
 *   모바일(PC) 사용률 = 그 기기로 한 번이라도 온 사람 ÷ 전체 사람 — 둘 다 쓰는 사람이 있어 합이 100% 를 넘을 수 있다.
 *   비율 null: 전체 10명 미만(few) · 구분 안 됨이 20% 를 넘음(unknown).
 */
function deviceUsage(rows, { since, end, splitFrom }) {
  const out = { split_from: splitFrom || null, from: null, days_counted: 0 };
  if (!splitFrom || splitFrom > end) return out;
  const from = since > splitFrom ? since : splitFrom;
  out.from = from;
  out.days_counted = Math.round((Date.parse(end) - Date.parse(from)) / 86400000) + 1;
  const flags = new Map(); // uid → Set(묶음)
  const today = { mobile: new Set(), pc: new Set() };
  const per = new Map(PLATFORMS.map((p) => [p, { users: new Set(), visits: 0 }]));
  const visits = { mobile: 0, pc: 0, unknown: 0 };
  for (const r of rows) {
    if (r.d < from || r.d > end) continue;
    const uid = Number(r.uid); const g = groupOf(r.platform); const v = Number(r.visits) || 0;
    if (!flags.has(uid)) flags.set(uid, new Set());
    flags.get(uid).add(g);
    visits[g] += v;
    if (!per.has(r.platform)) per.set(r.platform, { users: new Set(), visits: 0 });
    per.get(r.platform).users.add(uid);
    per.get(r.platform).visits += v;
    if (r.d === end && today[g]) today[g].add(uid);
  }
  const people = { total: flags.size, mobile: 0, pc: 0, both: 0, mobile_only: 0, pc_only: 0, unknown: 0 };
  for (const f of flags.values()) {
    const m = f.has('mobile'); const p = f.has('pc'); const u = f.has('unknown');
    if (m) people.mobile += 1;
    if (p) people.pc += 1;
    if (m && p) people.both += 1;
    else if (m && !u) people.mobile_only += 1;
    else if (p && !u) people.pc_only += 1;
    else people.unknown += 1;
  }
  const N = people.total; const V = visits.mobile + visits.pc + visits.unknown;
  const why = N < MIN_DENOM ? 'few' : people.unknown / N > MAX_UNKNOWN ? 'unknown' : null;
  const share = (v) => (V >= MIN_DENOM ? pct(v, V) : null);
  return {
    ...out, people, rate_hidden: why,
    mobile_rate: why ? null : pct(people.mobile, N), pc_rate: why ? null : pct(people.pc, N),
    visits: { total: V, ...visits }, visit_share: { mobile: share(visits.mobile), pc: share(visits.pc), unknown: share(visits.unknown) },
    platforms: [...per.entries()].map(([platform, o]) => ({ platform, group: groupOf(platform), people: o.users.size, visits: o.visits, share: share(o.visits) })),
    today: { mobile: today.mobile.size, pc: today.pc.size },
  };
}

/** 기기 구분을 세기 시작하는 날 = 새 값이 처음 생긴 날의 다음 날(그 날은 한 사람에게 옛 줄·새 줄이 섞인다). 없으면 null */
async function splitFromDate(now = new Date()) {
  const { QueryTypes } = require('sequelize');
  const { sequelize } = require('../../config/database');
  const { addDays, localDate } = require('./tz');
  const [r] = await sequelize.query("SELECT DATE_FORMAT(MIN(usage_date), '%Y-%m-%d') d FROM usage_daily WHERE platform IN (:v) AND usage_date >= '2020-01-01' AND usage_date <= :until",
    { replacements: { v: SPLIT_VALUES, until: addDays(localDate(now, 'Asia/Seoul'), 1) }, type: QueryTypes.SELECT });
  return r && r.d ? addDays(r.d, 1) : null;
}

module.exports = { PLATFORMS, GROUPS, DEVICES, platformOf, groupOf, deviceOf, visitPeers, deviceUsage, splitFromDate };
