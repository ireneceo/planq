#!/usr/bin/env node
// 사용 통계 5차(기기 구분 · 많이 연 메뉴) 회귀 — docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «5차» 검산 사례 1~11 + 실제 HTTP.
//   심는 줄은 전부 2031년 — 끝에 지운다. HTTP 사례만 «오늘» 의 시험 계정(member1·ws 6) 줄을 쓴다.
// 사용: node scripts/check-usage-devices.js   (양성 대조 2개 — 7 옛 짝 빼기 · 9 모르는 값 web 으로 접기 — 는 늘 같이 돈다)
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const devices = require('../services/usageAnalytics/devices');
const { recordPing, _clearCache } = require('../services/usageAnalytics/ping');
const { trend } = require('../services/usageAnalytics/trend');
const { menuVolume } = require('../services/usageAnalytics/menuVolume');
const report = require('../services/usageAnalytics/report');
const { localDate } = require('../services/usageAnalytics/tz');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const WS = 6; const WS2 = 7; const M1 = 16; const ADM = 14;
let pass = 0; let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ' — ' + detail : ''}`); if (ok) pass += 1; else fail += 1; };
const q = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
const run = (sql, replacements = {}) => sequelize.query(sql, { replacements });
const kst = (s) => new Date(`${s}+09:00`);
const J = JSON.stringify;
async function cleanup() {
  for (const t of ['usage_daily', 'usage_menu_daily', 'usage_hourly']) await run(`DELETE FROM ${t} WHERE usage_date >= '2031-01-01'`);
}
const U = (i) => 990000000 + i; // 없는 사람 번호 — 실제 사람 줄과 섞이지 않는다
async function seed(rows) {
  for (const [d, b, u, p, v] of rows) {
    await run('INSERT INTO usage_daily (usage_date, business_id, user_id, platform, visits, first_at, last_at) VALUES (:d, :b, :u, :p, :v, :at, :at)', { d, b, u, p, v, at: kst(`${d}T09:00:00`) });
  }
}
async function menu(rows) {
  for (const [d, b, u, k, n, m, p] of rows) {
    await run('INSERT INTO usage_menu_daily (usage_date, business_id, user_id, menu_key, opens, opens_mobile, opens_pc) VALUES (:d, :b, :u, :k, :n, :m, :p)', { d, b, u, k, n, m, p });
  }
}

async function main() {
  await cleanup(); _clearCache();
  // 8. 값 매핑
  const map = [['web', null, 'web'], ['pwa', null, 'app'], ['web', 'xxx', 'web'], ['ios', 'pc', 'ios'], ['android', null, 'android'], ['desktop', 'phone', 'desktop'],
    ['pwa', 'phone', 'mweb'], ['pwa', 'pc', 'pwa'], ['web', 'phone', 'mweb'], ['web', 'tablet', 'mweb'], ['web', 'pc', 'pcweb'], ['zzz', 'pc', 'pcweb'], [null, null, 'web'], ['web', 'toString', 'web']];
  const bad = map.filter(([k, d, w]) => devices.platformOf(k, d) !== w);
  check(`8 값 매핑 ${map.length}가지`, bad.length === 0, J(bad));
  check('8 값은 모두 10자 이하(칸 길이) · 묶음이 있다', devices.PLATFORMS.every((p) => p.length <= 10 && devices.GROUPS.includes(devices.groupOf(p))));

  // 6. 동시 사용
  const ping = (t, k, d, m) => recordPing({ userId: M1, businessId: WS, clientKind: k, device: d, menu: m || null, now: kst(t) });
  await ping('2031-01-06T09:00:00', 'ios', 'phone'); await ping('2031-01-06T09:10:00', 'web', 'pc'); await ping('2031-01-06T09:20:00', 'ios', 'phone'); await ping('2031-01-06T10:00:00', 'ios', 'phone');
  const r6 = Object.fromEntries((await q("SELECT platform p, visits v FROM usage_daily WHERE usage_date = '2031-01-06'")).map((r) => [r.p, Number(r.v)]));
  check('6 동시 사용 — ios 방문 2 · pcweb 1', J(r6) === J({ ios: 2, pcweb: 1 }) || (r6.ios === 2 && r6.pcweb === 1 && Object.keys(r6).length === 2), J(r6));

  // 7. 옮겨 가기 — 옛 값 뒤 30분 안 새 값은 같은 방문
  for (const [i, [oldK, newK, dev, val]] of [['web', 'web', 'pc', 'pcweb'], ['web', 'web', 'phone', 'mweb'], ['pwa', 'ios', 'phone', 'ios'], ['pwa', 'pwa', 'pc', 'pwa'], ['pwa', 'pwa', 'phone', 'mweb']].entries()) {
    const D = `2031-01-1${i}`;
    await ping(`${D}T08:50:00`, oldK, null); const r = await ping(`${D}T09:00:00`, newK, dev);
    const [row] = await q('SELECT platform p, visits v FROM usage_daily WHERE usage_date = :D AND platform = :val', { D, val });
    check(`7 ${oldK}(옛) → ${val}: 새 방문 아님`, r.new_visit === false && row && Number(row.v) === 0, J(r));
  }
  { // 양성 대조 — 옛 짝을 뺀 사본으로 같은 순서를 돌리면 새 방문이 된다
    const pingPath = require.resolve('../services/usageAnalytics/ping'); const keep = devices.visitPeers;
    devices.visitPeers = (p) => [p]; delete require.cache[pingPath];
    const broken = require(pingPath).recordPing;
    await broken({ userId: M1, businessId: WS, clientKind: 'web', now: kst('2031-01-16T08:50:00') });
    const r = await broken({ userId: M1, businessId: WS, clientKind: 'web', device: 'pc', now: kst('2031-01-16T09:00:00') });
    devices.visitPeers = keep; delete require.cache[pingPath];
    check('7 대조: 옛 짝을 빼면 새 방문으로 뒤집힌다', r.new_visit === true, J(r));
  }

  // 10. 메뉴 한 줄 — ios 2 · pcweb 1 · 구분 안 됨 1 + 옛 코드 INSERT
  for (const [t, k, d] of [['09:00', 'ios', 'phone'], ['09:02', 'ios', 'phone'], ['09:04', 'web', 'pc'], ['09:06', 'web', null]]) await ping(`2031-01-20T${t}:00`, k, d, 'task');
  const m10 = async () => (await q("SELECT opens o, opens_mobile m, opens_pc p FROM usage_menu_daily WHERE usage_date = '2031-01-20'"))[0];
  check('10 메뉴 opens 4 · 모바일 2 · PC 1', J(await m10()) === J({ o: 4, m: 2, p: 1 }), J(await m10()));
  await run("INSERT INTO usage_menu_daily (usage_date, business_id, user_id, menu_key, opens) VALUES ('2031-01-20', :b, :u, 'task', 1) ON DUPLICATE KEY UPDATE opens = opens + 1", { b: WS, u: M1 });
  check('10 옛 코드 INSERT 는 opens 만 +1', J(await m10()) === J({ o: 5, m: 2, p: 1 }), J(await m10()));
  await cleanup();

  // 1. 기본
  const exempt = [...(await report.excludedMap()).keys()];
  const [x] = await q('SELECT id FROM businesses WHERE id IN (:ex) AND deleted_at IS NULL LIMIT 1', { ex: [...exempt, 0] });
  if (!x || exempt.includes(WS) || exempt.includes(WS2)) { check('1 사례 준비(면제한 곳 하나 · ws 6·7 은 면제 아님)', false, J({ x, exempt })); return; }
  const E = '2031-03-10'; const P = '2031-03-08'; const now = kst(`${E}T12:00:00`);
  const base = [[P, WS, U(1), 'ios', 3], [E, WS, U(1), 'pcweb', 2], [P, WS, U(2), 'android', 4], [P, WS, U(3), 'pcweb', 5], [P, WS, U(4), 'desktop', 1], [P, WS, U(4), 'pwa', 1], [P, WS, U(5), 'web', 2],
    [E, WS, U(6), 'mweb', 1], [P, WS2, U(6), 'pcweb', 1], [P, WS, U(7), 'ios', 2], [P, WS, U(7), 'web', 1], [P, WS, U(8), 'pcweb', 1], [P, WS, U(9), 'pcweb', 1], [P, WS, U(10), 'pcweb', 1],
    [P, WS, ADM, 'ios', 9], [P, Number(x.id), U(11), 'mweb', 3]];
  await seed(base);
  const opt = { days: 7, now, splitFrom: '2031-01-01' };
  const T = { real: await trend(opt), all: await trend({ ...opt, includeExcluded: true }), excluded: await trend({ ...opt, onlyExcluded: true }) };
  const d = T.real.devices;
  check('1 사람 10 · 모바일 4(40%) · PC 7(70%)', d.people.total === 10 && d.people.mobile === 4 && d.people.pc === 7 && d.mobile_rate === 40 && d.pc_rate === 70, J([d.people, d.mobile_rate, d.pc_rate]));
  check('1 네 칸 둘다 2 · 모바일만 1 · PC만 5 · 구분 안 됨 2(20% — 비율 보임)', J([d.people.both, d.people.mobile_only, d.people.pc_only, d.people.unknown]) === '[2,1,5,2]' && d.rate_hidden === null);
  check('1 방문 10/13/3 = 26 → 38.5/50/11.5%', J(d.visits) === J({ total: 26, mobile: 10, pc: 13, unknown: 3 }) && J(d.visit_share) === J({ mobile: 38.5, pc: 50, unknown: 11.5 }), J([d.visits, d.visit_share]));
  check('1 전체 12명·방문 38 · 제외만 12 · 실고객+제외=전체', T.all.devices.people.total === 12 && T.all.devices.visits.total === 38 && T.excluded.devices.visits.total === 12);
  check('1 값별 합 = 방문 합 · 오늘 모바일 1·PC 1', d.platforms.reduce((a, p) => a + p.visits, 0) === 26 && d.today.mobile === 1 && d.today.pc === 1, J(d.today));
  check('1 날별 묶음 합 = 그 날 방문', T.real.daily.every((r) => Object.values(r.groups).reduce((a, b) => a + b, 0) === r.visits && Object.values(r.platforms).reduce((a, b) => a + b, 0) === r.visits) && T.real.daily.some((r) => r.visits > 0));
  // 2. 분모 미만
  await run("DELETE FROM usage_daily WHERE usage_date >= '2031-01-01' AND user_id = :u", { u: U(10) });
  const d2 = (await trend(opt)).devices;
  check('2 9명이면 비율 — · 사람 수는 보임', d2.people.total === 9 && d2.mobile_rate === null && d2.pc_rate === null && d2.rate_hidden === 'few' && d2.people.mobile === 4, J([d2.people.total, d2.rate_hidden]));
  await seed([[P, WS, U(10), 'pcweb', 1]]);
  // 3. 구분 안 됨 초과
  await run("UPDATE usage_daily SET platform = 'web' WHERE usage_date = :P AND user_id = :u", { P, u: U(3) });
  const d3 = (await trend(opt)).devices;
  check('3 구분 안 됨 3/10 → 비율 —', d3.people.unknown === 3 && d3.rate_hidden === 'unknown' && d3.mobile_rate === null, J(d3.people));
  // 5. 구분 시작 앞 창 · 시작 전
  const d5 = (await trend({ ...opt, splitFrom: '2031-04-01' })).devices; const d5n = (await trend({ ...opt, splitFrom: null })).devices;
  check('5 구분 시작이 창 뒤거나 없으면 숫자 없음', d5.people === undefined && d5n.people === undefined && d5n.split_from === null);
  const d5p = (await trend({ ...opt, splitFrom: E })).devices;
  check('5 창 중간에 시작하면 그 날부터만(1일 · 2명)', d5p.from === E && d5p.days_counted === 1 && d5p.people.total === 2, J(d5p.people));
  // 9. 모르는 값
  await seed([[E, WS, U(12), 'zzz', 6]]);
  const t9 = (await trend(opt)); const l9 = t9.daily[t9.daily.length - 1];
  check('9 모르는 값은 other·구분 안 됨 — web 으로 안 접힘', l9.platforms.other === 6 && l9.platforms.web === 0 && l9.groups.unknown === 6, J(l9.platforms));
  const folded = (await q("SELECT SUM(visits) v FROM usage_daily WHERE usage_date = :E AND platform NOT IN ('app','desktop')", { E }))[0];
  check('9 대조: 옛 «나머지는 web» 식이면 web 이 0 이 아니다', Number(folded.v) > 0 && Number(folded.v) !== l9.platforms.web, String(folded.v));
  await cleanup();
  // 4. 0
  const d4 = (await trend(opt)).devices;
  check('4 줄이 없으면 0·— (NaN 없음)', d4.people.total === 0 && d4.mobile_rate === null && d4.visit_share.mobile === null && !J(d4).includes('NaN'));

  // 11. 많이 연 메뉴
  await menu([[P, WS, U(1), 'task', 1, 1, 0], [P, WS2, U(1), 'task', 1, 1, 0]]);
  let tm = (await menuVolume({ days: 7, now })).top_menus;
  check('11 두 워크스페이스 모바일 task → 횟수 2 · 사람 1 · 몫 —(30 미만)', J(tm.views.mobile.rows) === J([{ menu: 'task', opens: 2, people: 1, share: null, people_rate: null }]) && tm.views.pc.rows.length === 0, J(tm.views.mobile));
  await cleanup();
  await menu([[P, WS, U(1), 'task', 30, 10, 15], [P, WS, U(2), 'talk', 15, 15, 0], [E, WS, U(2), 'mail', 5, 0, 5], [P, WS, ADM, 'docs', 40, 40, 0]]);
  tm = (await menuVolume({ days: 7, now })).top_menus;
  check('11 몫 60/30/10% · 구분 안 됨 5 · 관리자 열기 빠짐', J(tm.views.all.rows.map((r) => [r.menu, r.share])) === J([['task', 60], ['talk', 30], ['mail', 10]]) && tm.unknown_opens === 5, J(tm.views.all.rows));
  check('11 모바일 순위는 따로(talk 15 > task 10) · 모바일 25회라 몫 —', J(tm.views.mobile.rows.map((r) => [r.menu, r.opens, r.share])) === J([['talk', 15, null], ['task', 10, null]]));
  const tall = (await menuVolume({ days: 7, now, includeExcluded: true })).top_menus;
  check('11 전체 보기에는 관리자 열기가 든다', tall.views.all.opens === 90 && tall.views.all.rows[0].menu === 'docs');
  await run("UPDATE usage_menu_daily SET opens = 9 WHERE usage_date = :P AND user_id = :u", { P, u: U(1) });
  tm = (await menuVolume({ days: 7, now })).top_menus;
  check('11 합 29 이면 몫 —', tm.views.all.opens === 29 && tm.views.all.rows.every((r) => r.share === null));
  await cleanup();

  // 실제 HTTP — 폰 브라우저 신호 → 저장 → 관리자 화면 API 가 mweb 으로 읽는다
  const S = process.env.DEV_LOGIN_SECRET;
  const b64u = (b) => Buffer.from(b).toString('base64url');
  const login = async (as, ws) => {
    const payload = b64u(J({ as, scope: ws ? { ws } : {}, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
    const r = await fetch(`${BASE}/api/auth/dev-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: J({ code: `v1.${payload}.${b64u(crypto.createHmac('sha256', S).update(payload).digest())}` }) });
    const j = await r.json(); return j.data.access_token || j.data.accessToken || j.data.token;
  };
  const tok = await login('member', WS); const adm = await login('admin');
  const post = (body) => fetch(`${BASE}/api/usage/ping`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: J(body) });
  const get = async (p, t = adm) => { const r = await fetch(`${BASE}/api/admin/usage-stats${p}`, { headers: { Authorization: `Bearer ${t}` } }); return [r.status, await r.json().catch(() => null)]; };
  const today = localDate(new Date(), 'Asia/Seoul');
  const mrow = async () => (await q("SELECT opens o, opens_mobile m, opens_pc p FROM usage_menu_daily WHERE usage_date = :today AND business_id = :b AND user_id = :u AND menu_key = 'stats'", { today, b: WS, u: M1 }))[0] || { o: 0, m: 0, p: 0 };
  const b0 = await mrow();
  const st = [(await post({ business_id: WS, client_kind: 'web', device: 'phone', menu: 'stats' })).status, (await post({ business_id: WS, client_kind: 'web', device: { x: 1 }, menu: 'stats' })).status];
  const b1 = await mrow();
  check('H 폰 신호 204 → 메뉴 줄 모바일 +1 · 이상한 device 는 구분 안 됨(+opens 만)', st.every((s) => s === 204) && b1.o === b0.o + 2 && b1.m === b0.m + 1 && b1.p === b0.p, J([b0, b1]));
  const [so, on] = await get('/online');
  const me = on.data.workspaces.find((w) => w.business_id === WS).people.find((p) => p.user_id === M1);
  check('H 지금 접속중에 폰 브라우저(mweb)로 보임', so === 200 && me.platforms.some((p) => p.platform === 'mweb'), J(me.platforms));
  const [s1, t1] = await get('/trend?days=7'); const [s2, m1] = await get('/menus?days=7'); const [s3] = await get('/trend?days=7', tok);
  check('H trend·menus 200 · 멤버는 403', s1 === 200 && s2 === 200 && s3 === 403 && !!t1.data.devices && !!m1.data.top_menus, J([s1, s2, s3]));
  const own = await q(`SELECT SUM(opens) n FROM usage_menu_daily WHERE usage_date >= :a AND usage_date <= :b AND business_id IN (SELECT id FROM businesses WHERE purged_at IS NULL AND id NOT IN (:ex)) AND user_id NOT IN (SELECT id FROM users WHERE platform_role = 'platform_admin')`, { a: m1.data.since, b: m1.data.until, ex: [...exempt, 0] });
  check('H 많이 연 메뉴 합 = 손 SQL', Math.abs(Number(own[0].n) - m1.data.top_menus.views.all.opens) === 0, `${own[0].n} vs ${m1.data.top_menus.views.all.opens}`);
}
main().then(async () => { await cleanup(); console.log(`\n${pass} PASS · ${fail} FAIL`); await sequelize.close(); process.exit(fail ? 1 : 0); })
  .catch(async (e) => { console.error(e); await cleanup().catch(() => {}); process.exit(1); });
