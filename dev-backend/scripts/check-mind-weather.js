#!/usr/bin/env node
// 마음 날씨 음성 시험 — 본인 말고는 아무도 못 본다를 실제 HTTP 로 (docs/MIND_WEATHER_DESIGN.md 3절 끝 · D158)
//   node scripts/check-mind-weather.js     별도 포트에 서버를 잠깐 띄우고, 시험 계정·시험 워크스페이스를 만들어 재고 지운다.
//   ★ 개발 DB 에서만. 기본값(mind_weather_default)을 잠깐 켰다가 원래대로 돌린다. 메일·AI·외부 요청 0(날씨는 가짜 응답으로 잰다).
'use strict';
require('dotenv').config({ quiet: true });
if (process.env.NODE_ENV === 'production') { console.error('운영에서는 돌리지 않는다'); process.exit(2); }
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const jwt = require('jsonwebtoken');
const { io: ioClient } = (() => { try { return require('socket.io-client'); } catch { return require('../../dev-frontend/node_modules/socket.io-client'); } })();

const PORT = Number(process.env.MW_PORT || 3096); const B = `http://127.0.0.1:${PORT}`;
const TAG = `planq-check-mw-${PORT}`; const TMP = process.env.CLAUDE_JOB_DIR ? `${process.env.CLAUDE_JOB_DIR}/tmp` : os.tmpdir();
const LOG = `${TMP}/check-mw-${PORT}.log`; const RING = `${TMP}/check-mw-ring-${PORT}.json`;
const MARK = `표지${crypto.randomBytes(5).toString('hex')}`;   // 이 글자가 본인 응답 밖 어디에서든 보이면 샌 것이다
const SQLISH = `${MARK} ' or '1`;
let pass = 0; const fails = [];
const ok = (name, cond, got) => { if (cond) { pass += 1; console.log('  ✅', name); } else { fails.push(name); console.log('  ❌', name, got === undefined ? '' : JSON.stringify(got).slice(0, 400)); } };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

let ipN = 1;
const tokenOf = (u, extra = {}) => jwt.sign({ userId: u.id, id: u.id, email: u.email, ...extra }, process.env.JWT_SECRET, { expiresIn: '30m' });
let WS = null;   // 기본 워크스페이스(A) — 화면처럼 머리말로 보낸다
async function call(tok, method, path, body, { ws = WS } = {}) {
  ipN += 1;
  const r = await fetch(B + path, {
    method, headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.78.${ipN >> 8}.${ipN & 255}`, ...(tok ? { Authorization: `Bearer ${tok}` } : {}), ...(ws ? { 'X-Workspace-Id': String(ws), 'X-Workspace-Pinned': '1' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch { /* JSON 아님 */ }
  return { s: r.status, text, j, d: j && j.data, code: j && j.code, cache: r.headers.get('cache-control') };
}

async function main() {
  const M = require('../models'); const { sequelize } = require('../config/database');
  const { todayInTz, addDaysStr } = require('../utils/datetime');
  const TZ = 'Asia/Seoul'; const today = todayInTz(TZ); const day = (n) => addDaysStr(today, -n);
  const P = '/api/mind-weather';
  const made = []; const biz = [];
  const mk = async (tag, attrs = {}) => { const u = await M.User.create({ email: `mw-check-${tag}-${Date.now()}@test.planq.kr`, name: `[확인용] ${tag}`, password_hash: 'x', language: 'ko', status: 'active', platform_role: 'user', email_verified_at: new Date(), ...attrs }); made.push(u.id); return u; };
  const mkBiz = async (owner, tag) => { const b = await M.Business.create({ name: `[확인용] 마음날씨 ${tag} ${MARK.slice(2, 6)}`, slug: `mw-check-${tag}-${Date.now()}`, owner_id: owner.id, timezone: TZ }); biz.push(b.id); await join(b, owner, 'owner'); return b; };
  const join = (b, u, role) => M.BusinessMember.create({ business_id: b.id, user_id: u.id, role, joined_at: new Date() });
  const pm2 = (args) => execFileSync('pm2', args, { cwd: `${__dirname}/..`, stdio: 'pipe', env: { ...process.env, PORT: String(PORT), BIND_HOST: '127.0.0.1', PLANQ_CRON_DISABLED: '1' } });
  const ps = await M.PlatformSetting.findOne({ order: [['id', 'ASC']], attributes: ['id', 'mind_weather_default'] });
  const before = !!ps.mind_weather_default;
  const pref = (u) => M.MindWeatherPref.findByPk(u.id);

  try {
    fs.rmSync(LOG, { force: true });
    pm2(['start', 'server.js', '--name', TAG, '--no-autorestart', '--output', LOG, '--error', LOG]);
    for (let i = 0; i < 80; i += 1) { try { if ((await fetch(`${B}/api/health`)).ok) break; } catch { /* 아직 */ } await sleep(500); }

    const owner = await mk('owner'); const admin = await mk('admin'); const mate = await mk('mate'); const me = await mk('me');
    const guest = await mk('client'); const plat = await mk('plat', { platform_role: 'platform_admin' }); const en = await mk('en', { language: 'en' });
    const A = await mkBiz(owner, 'A'); const Z = await mkBiz(owner, 'Z'); WS = A.id;   // A = 켬 · Z = 정하지 않음(기본값)
    await join(A, admin, 'admin'); await join(A, mate, 'member'); await join(A, me, 'member'); await join(Z, me, 'member'); await join(A, en, 'member');
    await M.Client.create({ business_id: A.id, user_id: guest.id, display_name: '[확인용] 고객', status: 'active' });
    await M.User.update({ active_business_id: A.id }, { where: { id: [owner.id, admin.id, mate.id, me.id, guest.id, en.id] } });
    const T = Object.fromEntries(Object.entries({ owner, admin, mate, me, guest, plat, en }).map(([k, u]) => [k, tokenOf(u)]));
    T.imp = tokenOf(me, { impersonator: plat.id });
    const meKeys = async (t, ws) => { const r = await call(t, 'GET', `/api/auth/me${ws ? `?view_ws=${ws}&view_scope=device` : ''}`); return Object.fromEntries(Object.entries(r.d || { bad: r.s }).filter(([k]) => /mind|bad/.test(k))); };
    const DOORS = [['GET', '/catalog'], ['GET', '/cities'], ['GET', '/settings'], ['POST', '/start', { mode: 'diary' }], ['POST', '/stop', {}], ['PUT', '/settings', { ask_on: true }], ['GET', '/helps'], ['PUT', '/helps', { helps: 'x' }],
      ['GET', '/today'], ['POST', '/today', { action: 'closed' }], ['GET', '/entries'], ['GET', `/entries/${today}`], ['PUT', `/entries/${today}`, { weather: 'weather.gust' }], ['DELETE', `/entries/${today}`], ['DELETE', '/entries'], ['GET', '/summary'], ['GET', '/together']];
    const closed = async (t, ws) => { const out = []; for (const [m, p, b] of DOORS) { const r = await call(t, m, P + p, b, { ws }); if (r.s !== 404) out.push(`${m} ${p} ${r.s}`); } return out; };

    console.log('① 꺼져 있을 때 — 없는 것과 같다');
    ok('정하지 않은 워크스페이스·기본값 «사용 안 함» — 모든 문 404', !before && (await closed(T.me, A.id)).length === 0, { before });
    const ghost = await call(T.me, 'GET', '/api/mind-weatherx/today'); const off = await call(T.me, 'GET', `${P}/today`);
    ok('답이 없는 주소와 똑같다', ghost.s === 404 && off.s === ghost.s && off.text.replace('/mind-weather/', '/mind-weatherx/') === ghost.text, { g: ghost.text, o: off.text });
    ok('/me 에 키가 없다', Object.keys(await meKeys(T.me)).length === 0);

    console.log('② 관리자 스위치');
    const AD = '/api/admin/mind-weather';
    ok('플랫폼 관리자가 아니면 403', (await Promise.all(['owner', 'admin', 'mate', 'guest'].map((k) => call(T[k], 'GET', AD)))).every((r) => r.s === 403));
    ok('로그인 없이 401', (await call(null, 'GET', AD)).s === 401 && (await call(null, 'GET', `${P}/today`)).s === 401);
    const o0 = await call(T.plat, 'GET', AD);
    ok('첫 화면 — 기본값·따르는 곳 수', o0.s === 200 && o0.d.default_on === false && o0.d.following_count > 0, o0.d);
    const find = await call(T.plat, 'GET', `${AD}/workspaces?q=${encodeURIComponent(A.name)}`);
    ok('이름으로 찾기 — 기본값 따름', find.s === 200 && find.d.length === 1 && find.d[0].id === A.id && find.d[0].state === 'follow', find.d);
    const sw = await call(T.plat, 'PUT', `${AD}/workspaces/${A.id}`, { state: 'on' });
    const o1 = await call(T.plat, 'GET', AD);
    ok('켬 — 따로 정한 곳에 보이고 따르는 수가 하나 준다', sw.s === 200 && o1.d.workspaces.some((w) => w.id === A.id && w.state === 'on') && o1.d.following_count === o0.d.following_count - 1, o1.d);
    ok('엉뚱한 값 400 · 없는 곳 404', (await call(T.plat, 'PUT', `${AD}/workspaces/${A.id}`, { state: 'yes' })).s === 400 && (await call(T.plat, 'PUT', `${AD}/workspaces/999999999`, { state: 'on' })).s === 404 && (await call(T.plat, 'PUT', `${AD}/default`, { enabled: 1 })).s === 400);
    const au = await M.AuditLog.findOne({ where: { action: 'mind_weather.workspace', target_id: A.id }, order: [['id', 'DESC']] });
    ok('누가·전/후가 플랫폼 기록으로 남는다(워크스페이스 원장이 아님)', !!au && au.user_id === plat.id && au.business_id === null && au.old_value.state === 'follow' && au.new_value.state === 'on', au && au.toJSON());

    console.log('③ 켠 뒤 — 쓸 수 있는 사람만');
    ok('/me = available(직원) · 키 없음(고객·대리 로그인·영어 화면)', (await meKeys(T.me)).mind_weather === 'available' && (await Promise.all([T.guest, T.imp, T.en].map((t) => meKeys(t)))).every((k) => Object.keys(k).length === 0));
    const cat = await call(T.me, 'GET', `${P}/catalog`);
    ok('말 목록 — 날씨 13 · 말 78 · 조사 값·칸 없음 · 저장 금지 머리말', cat.s === 200 && cat.d.weathers.length === 13 && cat.d.words.length === 78 && !/valence|arousal|"box"|"base"|"source"/.test(cat.text) && /no-store/.test(cat.cache), cat.text.slice(0, 200));
    ok('시작 전 — 기록·묻기 409, 아무것도 안 생김', (await call(T.me, 'PUT', `${P}/entries/${today}`, { weather: 'weather.gust' })).code === 'not_started' && (await call(T.me, 'GET', `${P}/today`)).code === 'not_started' && !(await pref(me)));
    const set0 = await call(T.me, 'GET', `${P}/settings`);
    ok('옛 안내로 시작 409 · 없는 방식 400', (await call(T.me, 'POST', `${P}/start`, { mode: 'today', consent_version: 'old' })).code === 'consent_outdated' && (await call(T.me, 'POST', `${P}/start`, { mode: 'x', consent_version: set0.d.consent_version })).s === 400);
    const go = (t, mode) => call(t, 'POST', `${P}/start`, { mode, consent_version: set0.d.consent_version });
    const st = await go(T.me, 'today');
    ok('시작(오늘만) — 동의 판·시각 저장 · /me = started · 다른 워크스페이스 Z 에서는 키 없음', st.d.started && st.d.mode === 'today' && !!(await pref(me)).consent_at && (await meKeys(T.me)).mind_weather === 'started' && !('mind_weather' in await meKeys(T.me, Z.id)));

    console.log('④ «오늘만» 은 저장하지 않는다 · 묻기');
    ok('오늘만 — 기록 저장 409 · 줄 0', (await call(T.me, 'PUT', `${P}/entries/${today}`, { weather: 'weather.gust', note: MARK })).code === 'mode_today' && await M.MindWeatherEntry.count({ where: { user_id: me.id } }) === 0);
    const attOn = await require('../services/modules').moduleOnFor(A.id, 'attendance');
    if (attOn) {
      ok('출근 전에는 묻지 않는다', (await call(T.me, 'GET', `${P}/today`)).d.ask === null);
      await M.AttendanceDay.create({ business_id: A.id, user_id: me.id, work_date: today, state: 'working', clock_in_at: new Date(), work_total_sec: 0, break_total_sec: 0 });
    }
    ok(`묻는다(출퇴근 ${attOn ? '켜짐 · 출근 찍힘' : '꺼짐'})`, (await call(T.me, 'GET', `${P}/today`)).d.ask === 'mood');
    await call(T.me, 'POST', `${P}/today`, { action: 'shown' });
    ok('보였어도 안 닫았으면 그날은 계속 묻는다', (await call(T.me, 'GET', `${P}/today`)).d.ask === 'mood');
    const c1 = await call(T.me, 'POST', `${P}/today`, { action: 'closed' }); await call(T.me, 'POST', `${P}/today`, { action: 'closed' });
    ok('닫으면 그날 끝 · 두 번 닫아도 하루', c1.d.ask === null && (await pref(me)).missed_days === 1);
    const set = (v) => M.MindWeatherPref.update({ closed_date: null, answered_date: null, shown_date: null, shown_at: null, ...v }, { where: { user_id: me.id } });
    await set({ missed_days: 3 }); await call(T.me, 'POST', `${P}/today`, { action: 'passed' });
    ok('저절로 사라진 날 — 그날은 안 묻고 세지 않는다', (await pref(me)).missed_days === 3 && (await call(T.me, 'GET', `${P}/today`)).d.ask === null);
    await set({ shown_date: day(1), shown_at: new Date(Date.now() - 3600e3) }); const gap = (await call(T.me, 'GET', `${P}/today`)).d.ask;
    await set({ shown_date: day(1), shown_at: new Date(Date.now() - 13 * 3600e3) });
    ok('직전에 물은 지 12시간 안이면 날짜가 달라도 안 묻고, 지나면 묻는다', gap === null && (await call(T.me, 'GET', `${P}/today`)).d.ask === 'mood');
    await set({ answered_date: addDaysStr(today, 1) });
    ok('다른 시간대의 «내일» 에 이미 답했으면 오늘도 안 묻는다', (await call(T.me, 'GET', `${P}/today`)).d.ask === null);
    await set({ missed_days: 5 }); const five = (await call(T.me, 'GET', `${P}/today`)).d.ask; const keep = await call(T.me, 'POST', `${P}/today`, { action: 'keep' });
    await set({ missed_days: 5 });
    ok('다섯 번 닫으면 «그만 물어볼까요?» — 평생 한 번', five === 'stop' && keep.d.ask === null && (await call(T.me, 'GET', `${P}/today`)).d.ask === 'mood');
    const ans = await call(T.me, 'POST', `${P}/today`, { action: 'answered', weather: 'weather.gust', note: MARK });
    ok('답함 — 셈 0 · 무엇인지는 어디에도 없다', ans.d.answered && (await pref(me)).missed_days === 0 && !JSON.stringify((await pref(me)).toJSON()).includes('gust'));
    await set({ stop_asked_at: null, missed_days: 5 }); await call(T.me, 'POST', `${P}/today`, { action: 'stop' }); await set({});
    ok('그만 — 다음 날도 안 묻고, 내 계정에서 다시 켜면 묻는다', (await call(T.me, 'GET', `${P}/today`)).d.ask === null && (await call(T.me, 'PUT', `${P}/settings`, { ask_on: true })).d.ask_on && (await call(T.me, 'GET', `${P}/today`)).d.ask === 'mood');
    ok('엉뚱한 알림 400', (await call(T.me, 'POST', `${P}/today`, { action: 'x' })).s === 400);

    console.log('⑤ 일기 — 저장·고치기·읽기');
    await call(T.me, 'PUT', `${P}/settings`, { mode: 'diary', city_key: 'kr.seoul' });
    const live = []; const spy = [];   // 내 다른 기기 · 대리 로그인 창
    const sock = async (tok, into) => { const s = ioClient(B, { auth: { token: tok }, transports: ['websocket'], reconnection: false }); s.on('mind_weather:changed', (...a) => into.push(a)); await new Promise((r) => { s.on('connect', r); s.on('connect_error', r); setTimeout(r, 4000); }); return s; };
    const s1 = await sock(T.me, live); const s2 = await sock(T.imp, spy); await sleep(500);
    const put = (d, b, t = T.me, o) => call(t, 'PUT', `${P}/entries/${d}`, b, o);
    const w1 = await put(today, { weather: 'weather.gust' });
    const w2 = await put(today, { words: ['ko.w001', 'ko.w078', 'ko.w001'], note: SQLISH, reasons: ['reason.work'], reason_text: `${MARK} 이유` });
    await sleep(400);
    ok('날씨만 먼저, 말·한마디는 나중에 — 앞 것이 남는다(한마디에 \' or \'1)', w1.s === 200 && w2.s === 200 && w2.d.entry.weather === 'weather.gust' && w2.d.entry.words.length === 2 && w2.d.entry.note === SQLISH && w2.d.entry.city === 'kr.seoul', w2.text);
    const rd = await call(T.me, 'GET', `${P}/entries/${today}`);
    ok('다시 읽으면 같다 · 그날 사실이 곁들여진다', rd.d.entry.note === SQLISH && rd.d.entry.reason_text === `${MARK} 이유` && rd.d.facts && 'meetings' in rd.d.facts && /no-store/.test(rd.cache), rd.text);
    ok('내 다른 기기에는 내용 없는 신호, 대리 로그인 창에는 0', s1.connected && s2.connected && live.length >= 2 && live.every((a) => a.length === 0) && spy.length === 0, { c1: s1.connected, c2: s2.connected, live: live.length, spy: spy.length });
    s1.close(); s2.close();
    ok('답한 날로 표시된다', (await call(T.me, 'GET', `${P}/today`)).d.answered);
    const bads = [[day(-1), { weather: 'weather.gust' }], ['2026-02-30', {}], [today, { weather: 'weather.x' }], [today, { words: ['ko.w999'] }], [today, { words: ['en.w001'] }], [today, { words: 'ko.w001' }], [today, { reasons: ['x'] }], [today, { note: 'a'.repeat(501) }], [today, { note: { a: 1 } }]];
    ok('앞날·없는 날·없는 번호·준비 안 된 언어의 말·긴 글 전부 400', (await Promise.all(bads.map(([d, b]) => put(d, b)))).every((r) => r.s === 400));
    ok('앞날은 줄이 안 생긴다', await M.MindWeatherEntry.count({ where: { user_id: me.id } }) === 1);
    const race = await Promise.all([put(day(1), { weather: 'weather.breeze' }), put(day(1), { words: ['ko.w002'] }), put(day(1), { note: `${MARK} 겹침` })]);
    const r1 = (await call(T.me, 'GET', `${P}/entries/${day(1)}`)).d.entry;
    ok('세 기기가 같은 날을 동시에 처음 남겨도 다 남는다', race.every((r) => r.s === 200) && r1.weather === 'weather.breeze' && r1.words.length === 1 && !!r1.note, { s: race.map((r) => r.s), r1 });
    await put(day(2), { weather: null, words: [] });   // 잘 모르겠어요
    const hp = await call(T.me, 'PUT', `${P}/helps`, { helps: `${MARK} 산책 ' or '1` });
    ok('나에게 잘 듣는 방법 — 저장·읽기', hp.s === 200 && (await call(T.me, 'GET', `${P}/helps`)).d.helps.includes(MARK));
    const empty = await call(T.me, 'DELETE', `${P}/entries/${day(300)}`);
    ok('없는 날 지우기 404', empty.s === 404 && empty.code === 'not_found');

    console.log('⑥ 남이 부르면 — 내 기록 0');
    for (const k of ['owner', 'admin', 'mate']) await go(T[k], 'diary');
    const leak = async (t, paths) => { const out = []; for (const [m, p, b] of paths) { const r = await call(t, m, p, b); if (r.text.includes(MARK) || r.s >= 500) out.push(`${m} ${p} ${r.s}`); } return out; };
    const reads = ['/entries', `/entries/${today}`, '/summary', '/together', '/today', '/helps', '/settings', `/entries?user_id=${me.id}`, `/entries/${today}?user_id=${me.id}&userId=${me.id}`].map((p) => ['GET', P + p]);
    for (const k of ['owner', 'admin', 'mate']) {
      const own = await call(T[k], 'GET', `${P}/entries?user_id=${me.id}`);
      ok(`${k} — 자기 일기만(0줄) · 표지 0`, own.s === 200 && own.d.entries.length === 0 && (await leak(T[k], reads)).length === 0, own.text);
    }
    ok('동료가 내 날짜를 지워도 404 · 내 줄은 그대로', (await call(T.mate, 'DELETE', `${P}/entries/${today}?user_id=${me.id}`)).s === 404 && await M.MindWeatherEntry.count({ where: { user_id: me.id } }) === 3);
    await put(today, { weather: 'weather.sunshine', user_id: me.id, userId: me.id }, T.mate);
    ok('동료가 내 번호를 넣어 저장해도 내 것은 안 바뀐다', (await call(T.me, 'GET', `${P}/entries/${today}`)).d.entry.weather === 'weather.gust');
    for (const k of ['guest', 'plat', 'imp', 'en']) ok(`${{ guest: '고객', plat: '플랫폼 관리자', imp: '대리 로그인', en: '영어 화면' }[k]} — 모든 문 404`, (await closed(T[k], A.id)).length === 0, await closed(T[k], A.id));
    ok('대리 로그인이 모두 지우기를 불러도 기록 그대로', await M.MindWeatherEntry.count({ where: { user_id: me.id } }) === 3);
    ok('꺼진 워크스페이스 Z 를 가리키면 내 것도 404(지우기 문은 따로 잰다)', (await Promise.all(DOORS.filter(([m, p]) => !(m === 'DELETE' && p === '/entries')).map(([m, p, b]) => call(T.me, m, P + p, b, { ws: Z.id })))).every((r) => r.s === 404));

    await call(T.me, 'PUT', `${P}/settings`, { ask_on: false }); await put(day(9), { weather: 'weather.gust' });
    const keepRows = await M.MindWeatherEntry.findAll({ where: { user_id: me.id }, raw: true });
    const fromOff = await call(T.me, 'DELETE', `${P}/entries`, undefined, { ws: Z.id });
    ok('꺼진 곳의 창에서 모두 지워도 다른 곳에서 쓰는 설정은 남는다', fromOff.s === 200 && fromOff.d.removed === 4 && !!(await pref(me)) && !!(await pref(me)).helps_enc, fromOff.text);
    await M.MindWeatherEntry.bulkCreate(keepRows.filter((r) => String(require('../utils/datetime').ymd(r.entry_date)) !== day(9)));

    console.log('⑦ 다른 화면·로그·DB 로 새는가');
    const q = encodeURIComponent(MARK);
    const other = [['GET', `/api/search?business_id=${A.id}&q=${q}`], ['GET', `/api/activity/${A.id}?limit=100`], ['GET', `/api/export/${A.id}/me/preview`], ['GET', `/api/export/${A.id}/workspace/preview`], ['GET', `/api/businesses/${A.id}`], ['GET', `/api/businesses/${A.id}/members`], ['GET', '/api/auth/me']];
    const plats = [['GET', `/api/admin/users/${me.id}/data-export`], ['GET', '/api/admin/audit-logs?limit=100'], ['GET', `/api/admin/usage-stats/workspaces/${A.id}`], ['GET', `/api/admin/usage-stats/workspaces/${A.id}/members/${me.id}`], ['GET', AD]];
    const WORDY = /weather\.(gust|breeze)|mind_weather_entries|body_enc|helps_enc/;
    const seen = []; const codes = {};
    for (const [t, list] of [[T.owner, other], [T.admin, other], [T.mate, other], [T.plat, [...plats, ...other]]]) for (const [m, p] of list) { const r = await call(t, m, p); codes[`${p.split('?')[0]}`] = (codes[p.split('?')[0]] || []).concat(r.s); if (r.text.replaceAll(q, '').includes(MARK) || WORDY.test(r.text)) seen.push(p); }
    const opened = Object.entries(codes).filter(([, v]) => v.includes(200)).length;
    ok(`검색·활동·내보내기·멤버·사용 통계·회원 자료 — 표지 0 (열린 주소 ${opened}/${Object.keys(codes).length})`, seen.length === 0 && opened === Object.keys(codes).length, { seen, codes });
    ok('감사 기록 — 내 기록·설정에 대한 줄 0', await M.AuditLog.count({ where: { user_id: me.id } }) === 0);
    const acts = await call(T.owner, 'GET', `/api/activity/${A.id}?limit=100`);
    ok('활동 기록에 이 기능 이름이 없다', !/mind_weather/.test(acts.text));
    const dump = (tables) => execFileSync('mysqldump', ['--no-tablespaces', '--single-transaction', '--skip-lock-tables', '--default-character-set=utf8mb4', '-h', process.env.DB_HOST || '127.0.0.1', '-u', process.env.DB_USER, process.env.DB_NAME, ...tables], { env: { ...process.env, MYSQL_PWD: process.env.DB_PASSWORD }, maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8');
    const d1 = dump(['mind_weather_entries', 'mind_weather_prefs', 'audit_logs', 'users']);
    ok('DB 덤프 — 줄은 있고 평문 표지·날씨 번호·말 번호 0', d1.includes(`,${me.id},'${today}'`) && !d1.includes(MARK) && !/weather\.gust|ko\.w0/.test(d1));
    const lens = (await M.MindWeatherEntry.findAll({ where: { user_id: me.id }, raw: true })).map((r) => r.body_enc.length);
    ok('암호문 길이가 내용 길이를 드러내지 않는다(256바이트 단위)', new Set(lens).size <= 2, lens);
    await sleep(300); const log = fs.readFileSync(LOG, 'utf8');
    ok(`서버 로그 — 표지 0 (로그 ${log.length}자)`, log.length > 0 && !log.includes(MARK));
    const plain = await call(T.me, 'PUT', `/api/mind-weatherx/entries/${today}`, { note: "x' or '1" });
    ok('(대조) 다른 주소에서는 입력 검사가 그대로 막는다', plain.s === 400, plain.text);

    console.log('⑧ 함께 나타난 모습');
    const { build } = require('../services/mindWeather/together');
    const R = (date, weather, words = []) => ({ date, weather, words }); const F = (o) => ({ meetings: null, done: null, work_sec: null, sky: null, ...o });
    const h = 3600; const rows = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => R(`2026-06-0${i + 1}`, i % 2 ? 'weather.gust' : 'weather.breeze', ['ko.w001']));
    const secs = [4 * h - 1, 4 * h, 8 * h - 1, 8 * h, 10 * h - 1, 10 * h, null, null]; const meets = [0, 0, 0, 1, 2, 2, 3, null];
    const ax = build(rows, new Map(rows.map((r, i) => [r.date, F({ work_sec: secs[i], meetings: meets[i], done: [0, 2, 3, 5, 6, 6, 6, 1][i], sky: i < 3 ? 'rain' : null })])));
    const cell = (a, k) => ax[a].cells.find((c) => c.key === k);
    ok('회의 수 — 0회 3일 · 1~2회 3일 · 3회 이상은 가림 · 모르는 날 1', cell('meetings', '0').days === 3 && cell('meetings', '1-2').days === 3 && cell('meetings', '3+').few === true && !('days' in cell('meetings', '3+')) && ax.meetings.unknown_days === 1, ax.meetings);
    ok('일한 시간 경계 — 4시간은 4~8, 10시간은 10 이상 · 모르는 날 2', ax.hours.unknown_days === 2 && ax.hours.cells.every((c) => c.few), ax.hours);
    ok('끝낸 일 6개 이상 3일 · 비 온 날 3일(바람 2·돌풍 1)', cell('done', '6+').days === 3 && cell('sky', 'rain').days === 3 && cell('sky', 'rain').weathers[0].count === 2 && ax.sky.unknown_days === 5);
    ok('월요일=1 · 해마다 따로인 월', ax.weekday.cells[0].key === '1' && ax.month.cells[0].key === '2026-06' && ax.month.cells[0].days === 8);
    // 실제 값: 어제 회의 2(하나는 반복) + 빼야 할 넷, 완료 업무 1, 근무 5시간, 비
    const y = day(1); const at = (d, hh) => new Date(`${d}T${hh}:00:00+09:00`);
    const ev = async (o, who = me, resp) => { const e = await M.CalendarEvent.create({ business_id: A.id, title: '[확인용] 회의', start_at: at(y, '10'), end_at: at(y, '11'), all_day: false, created_by: owner.id, visibility: 'business', ...o }); if (who) await M.CalendarEventAttendee.create({ event_id: e.id, user_id: who.id, ...(resp ? { response: resp } : {}) }); return e; };
    await ev({}); await ev({ start_at: at(day(8), '15'), end_at: at(day(8), '16'), rrule: 'FREQ=WEEKLY' });
    await ev({ all_day: true }); await ev({ booking_status: 'canceled' }); await ev({}, mate); await ev({}, me, 'declined'); await ev({ start_at: at(day(1), '00'), end_at: at(day(1), '00'), created_by: me.id }, null);
    await M.Task.create({ business_id: A.id, title: '[확인용] 끝낸 일', assignee_id: me.id, created_by: me.id, status: 'completed', completed_at: at(y, '18') });
    await M.Task.create({ business_id: A.id, title: '[확인용] 남의 일', assignee_id: mate.id, created_by: me.id, status: 'completed', completed_at: at(y, '18') });
    await M.AttendanceDay.create({ business_id: A.id, user_id: me.id, work_date: y, state: 'done', clock_in_at: at(y, '09'), clock_out_at: at(y, '14'), work_total_sec: 5 * h, break_total_sec: 0 });
    await M.CityWeatherDay.bulkCreate([{ city_key: 'kr.seoul', date: y, weather_condition: 'rain', temp: 3.5, source: 'check' }]);
    const fx = (await call(T.me, 'GET', `${P}/entries/${y}`)).d.facts;
    ok('어제 — 회의 2 · 끝낸 일 1 · 근무 5시간 · 비 3.5도', fx.meetings === 2 && fx.done === 1 && fx.sky === 'rain' && fx.temp === 3.5 && (attOn ? fx.work_sec === 5 * h : fx.work_sec === null), fx);
    const tg = await call(T.me, 'GET', `${P}/together?from=${day(30)}&to=${today}`); const sm = await call(T.me, 'GET', `${P}/summary`);
    ok('이틀뿐이면 전부 가림 · «잘 모르겠어요» 날은 안 셈 · 글(한마디) 안 실림', tg.s === 200 && tg.d.days === 2 && Object.values(tg.d.axes).every((a) => a.cells.every((c) => c.few)) && sm.d.few === true && !tg.text.includes(MARK), { t: tg.d && tg.d.days, sm: sm.d });
    await put(day(3), { weather: 'weather.breeze' }); const sm3 = await call(T.me, 'GET', `${P}/summary`);
    ok('사흘이면 한 줄 — 며칠·가장 자주 고른 날씨', sm3.d.days === 3 && sm3.d.top.join() === 'weather.breeze', sm3.d);

    console.log('⑨ 암호 — 옮겨 붙이기·열쇠 회전·못 푸는 줄');
    const e0 = await M.MindWeatherEntry.findOne({ where: { user_id: me.id, entry_date: today } });
    const m0 = await M.MindWeatherEntry.findOne({ where: { user_id: mate.id, entry_date: today } }); const keepEnc = m0.body_enc;
    await m0.update({ body_enc: e0.body_enc }); const stolen = await call(T.mate, 'GET', `${P}/entries`);
    ok('남의 암호문을 자기 줄에 붙여도 안 풀린다 — «읽지 못한 기록 1일»', stolen.d.unreadable === 1 && stolen.d.entries.length === 0 && !stolen.text.includes(MARK), stolen.text);
    ok('못 푸는 줄 위에 덮어쓰지 않는다 409', (await put(today, { note: 'x' }, T.mate)).code === 'unreadable'); await m0.update({ body_enc: keepEnc });
    const keyring = require('../services/keyring'); const seal = require('../services/mindWeather/seal');
    let ring = { keys: {} }; try { ring = JSON.parse(fs.readFileSync(process.env.PLANQ_KEYRING_PATH || '/opt/planq/secrets/keyring.json', 'utf8')); } catch { /* 열쇠 파일 없음 */ }
    const nid = Math.max(0, ...Object.keys(ring.keys).map(Number)) + 1;
    fs.writeFileSync(RING, JSON.stringify({ current: nid, keys: { ...ring.keys, [nid]: crypto.randomBytes(32).toString('hex') } }), { mode: 0o600 });
    const realEnc = await M.MindWeatherEntry.findAll({ raw: true }); const realHelps = await M.MindWeatherPref.findAll({ raw: true });
    try {
      for (const t of ['mind_weather_entries', 'mind_weather_prefs']) execFileSync('node', ['scripts/seal-secrets.js', '--rotate', '--table', t], { cwd: `${__dirname}/..`, env: { ...process.env, PLANQ_KEYRING_PATH: RING }, stdio: 'pipe' });
      process.env.PLANQ_KEYRING_PATH = RING; keyring._reset();
      const after = await M.MindWeatherEntry.findAll({ where: { user_id: me.id }, raw: true }); const pa = await pref(me);
      ok(`열쇠 회전 — ${after.length}줄·«잘 듣는 방법» 이 새 열쇠(${nid})로 잠기고 그대로 풀린다`, after.every((r) => keyring.keyIdOf(r.body_enc) === nid) && seal.openEntry(after.find((r) => require('../utils/datetime').ymd(r.entry_date) === today).body_enc, me.id, today).note === SQLISH && keyring.keyIdOf(pa.helps_enc) === nid && seal.openHelps(pa.helps_enc, me.id).includes(MARK));
    } finally {   // 시험 열쇠로 잠근 줄을 원래 암호문으로 — 다른 사람(개발 서버에서 쓰는 사람) 줄도 함께 돌려놓는다
      for (const r of realEnc) await sequelize.query('UPDATE mind_weather_entries SET body_enc = ? WHERE id = ?', { replacements: [r.body_enc, r.id] });
      for (const r of realHelps) if (r.helps_enc) await sequelize.query('UPDATE mind_weather_prefs SET helps_enc = ? WHERE user_id = ?', { replacements: [r.helps_enc, r.user_id] });
      delete process.env.PLANQ_KEYRING_PATH; keyring._reset(); fs.rmSync(RING, { force: true });
    }
    ok('돌려놓은 뒤 서버에서도 그대로 읽힌다', (await call(T.me, 'GET', `${P}/entries/${today}`)).d.entry.note === SQLISH);

    console.log('⑩ 껐다 켜도 남고, 본인은 언제든 지운다');
    await call(T.plat, 'PUT', `${AD}/workspaces/${A.id}`, { state: 'follow' });
    ok('기본값 따름 = 꺼짐 — 404 · 키는 leftover 만', (await call(T.me, 'GET', `${P}/entries`)).s === 404 && JSON.stringify(await meKeys(T.me)) === '{"mind_weather_leftover":true}');
    ok('남은 기록이 없는 사람은 leftover 도 없다 · 지우기 404', Object.keys(await meKeys(T.owner)).length === 0 && (await call(T.owner, 'DELETE', `${P}/entries`)).s === 404);
    const don = await call(T.plat, 'PUT', `${AD}/default`, { enabled: true });
    ok('기본값 «사용» — 정하지 않은 Z 에서도 열리고 기록이 그대로다(사람 것)', don.s === 200 && (await call(T.me, 'GET', `${P}/entries`, undefined, { ws: Z.id })).d.entries.length === 4, don.text);
    await call(T.plat, 'PUT', `${AD}/workspaces/${A.id}`, { state: 'off' });
    ok('따로 끈 곳은 기본값이 «사용» 이어도 꺼짐 · 다른 곳에서 쓰는 사람에겐 leftover 를 안 보인다', (await call(T.me, 'GET', `${P}/entries`, undefined, { ws: A.id })).s === 404 && Object.keys(await meKeys(T.me)).length === 0, await meKeys(T.me));
    await call(T.plat, 'PUT', `${AD}/default`, { enabled: before });
    ok('꺼져도 대리 로그인은 못 지운다', (await call(T.imp, 'DELETE', `${P}/entries`)).s === 404 && await M.MindWeatherEntry.count({ where: { user_id: me.id } }) === 4);
    await M.BusinessMember.update({ removed_at: new Date() }, { where: { user_id: me.id } });
    const wipe = await call(T.me, 'DELETE', `${P}/entries`);
    ok('회사를 다 나간 뒤에도 본인이 모두 지운다 — 기록 4줄·설정까지 · 다시 부르면 404', wipe.s === 200 && wipe.d.removed === 4 && !(await pref(me)) && (await call(T.me, 'DELETE', `${P}/entries`)).s === 404, wipe.text);

    console.log('⑪ 탈퇴·그만두기');
    await call(T.plat, 'PUT', `${AD}/workspaces/${A.id}`, { state: 'on' });
    await put(today, { weather: 'weather.gust' }, T.admin); await put(today, { weather: 'weather.gust' }, T.owner);
    await call(T.owner, 'POST', `${P}/stop`, {}); const kept = await M.MindWeatherEntry.count({ where: { user_id: owner.id } }); await go(T.owner, 'diary'); await call(T.owner, 'POST', `${P}/stop`, { erase: true });
    ok('그만 쓰기 — 두기(1줄 남음)와 지우기(0줄)', kept === 1 && await M.MindWeatherEntry.count({ where: { user_id: owner.id } }) === 0 && !(await pref(owner)) && (await meKeys(T.owner)).mind_weather === 'available');
    await sequelize.transaction((t) => require('../services/mindWeather/entries').wipeUser(admin.id, t));
    ok('탈퇴 정리 함수 — 기록·설정 행째 0', await M.MindWeatherEntry.count({ where: { user_id: admin.id } }) === 0 && !(await pref(admin)));

    console.log('⑫ 도시 날씨(가짜 응답)');
    const cw = require('../services/mindWeather/cityWeather'); cw._forget();
    await M.MindWeatherPref.update({ city_key: 'kr.jeju' }, { where: { user_id: mate.id } });
    const noon = new Date('2031-03-02T03:17:00Z'); const calls = [];
    const fake = (status, symbol, t = 7.3) => async (url, o) => { calls.push([url, o.headers['User-Agent']]); return { ok: status === 200, status, headers: new Map([['expires', new Date(noon.getTime() + 1800e3).toUTCString()]]), json: async () => ({ properties: { timeseries: [{ time: '2031-03-02T03:00:00Z', data: { instant: { details: { air_temperature: t } }, next_1_hours: { summary: { symbol_code: symbol } } } }] } }) }; };
    const row = () => M.CityWeatherDay.findOne({ where: { city_key: 'kr.jeju', date: '2031-03-02' } });
    await cw.run({ now: new Date('2031-03-02T00:17:00Z'), fetchFn: fake(200, 'rain'), gapMs: 0 });
    ok('현지 낮이 아니면 부르지 않는다', calls.length === 0);
    await cw.run({ now: noon, fetchFn: fake(200, 'mystery'), gapMs: 0 }); const un = await row(); const n1 = calls.length;
    await cw.run({ now: noon, fetchFn: fake(200, 'lightrainshowers_day'), gapMs: 0 });
    ok('모르는 값은 비워 두고, Expires 전에는 다시 안 부른다', !un && n1 >= 1 && calls.length === n1);
    cw._forget(); await cw.run({ now: noon, fetchFn: fake(200, 'lightrainshowers_day'), gapMs: 0 }); const rw = await row(); const n2 = calls.length; cw._forget(); await cw.run({ now: noon, fetchFn: fake(200, 'rain'), gapMs: 0 });
    ok('비·7.3도 저장 · 그날은 더 안 부른다', rw && rw.weather_condition === 'rain' && Number(rw.temp) === 7.3 && calls.length === n2, rw && rw.toJSON());
    ok('나가는 것은 좌표뿐 · User-Agent 에 이메일 없음', calls.every(([u, a]) => /\?lat=-?\d+(\.\d{1,4})?&lon=-?\d+(\.\d{1,4})?$/.test(u) && /planq\.kr/.test(a) && !a.includes('@')), calls[0]);
    ok('날씨 기호 나누기', ['clearsky_day:clear', 'fair_night:clear', 'partlycloudy_day:cloudy', 'fog:cloudy', 'heavyrainandthunder:rain', 'lightsleet:snow', 'snowshowers_night:snow'].every((x) => { const [a, b] = x.split(':'); return cw.conditionOf(a) === b; }) && cw.conditionOf('x') === null);
    const errs = fs.readFileSync(LOG, 'utf8').split('\n').filter((l) => /\[mind-weather\]/.test(l));
    ok('서버 쪽 마음 날씨 오류 0', errs.length === 0, errs.slice(0, 3));
  } finally {
    try { pm2(['delete', TAG]); } catch { /* 이미 없음 */ }
    await M.PlatformSetting.update({ mind_weather_default: before }, { where: { id: ps.id } });
    await M.CityWeatherDay.destroy({ where: { source: 'check' } }); await M.CityWeatherDay.destroy({ where: { city_key: 'kr.jeju', date: '2031-03-02' } });
    const del = async (sql, r) => { try { await sequelize.query(sql, { replacements: r }); } catch (e) { console.log('  (정리)', sql.slice(0, 60), e.message.slice(0, 120)); } };
    if (biz.length) {
      await del('DELETE a FROM calendar_event_attendees a JOIN calendar_events e ON e.id = a.event_id WHERE e.business_id IN (?)', [biz]);
      for (const t of ['calendar_events', 'tasks', 'attendance_days', 'clients', 'mind_weather_workspaces', 'audit_logs', 'business_members']) await del(`DELETE FROM ${t} WHERE business_id IN (?)`, [biz]);
      await del("DELETE FROM audit_logs WHERE action LIKE 'mind_weather.%' AND user_id IN (?)", [made]);
      await del('UPDATE users SET active_business_id = NULL WHERE id IN (?)', [made]); await del('DELETE FROM businesses WHERE id IN (?)', [biz]);
    }
    if (made.length) { await del('DELETE FROM audit_logs WHERE user_id IN (?)', [made]); await del('DELETE FROM users WHERE id IN (?)', [made]); }
    const left = await M.User.count({ where: { id: made } }) + await M.Business.count({ where: { id: biz } });
    ok('시험 계정·워크스페이스를 다 지웠다', left === 0, left);
    fs.rmSync(RING, { force: true });
  }
  console.log(`\n${fails.length ? '❌' : '✅'} 통과 ${pass} · 실패 ${fails.length}${fails.length ? `\n  - ${fails.join('\n  - ')}` : ''}`);
  process.exit(fails.length ? 1 : 0);
}
main().catch((e) => { console.error('시험이 멈춤:', e); try { execFileSync('pm2', ['delete', TAG], { stdio: 'pipe' }); } catch { /* 없음 */ } process.exit(1); });
