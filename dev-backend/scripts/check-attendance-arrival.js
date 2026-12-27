#!/usr/bin/env node
// 사무실 도착 알림 · 자동 출근 · 퇴근 묻기 회귀 검사 — 실제 HTTP(3003) + dev DB (docs/ATTENDANCE_ARRIVAL_DESIGN.md)
//   ws 6 시험 계정(owner·member·member2). 잠깐 바꿨다 되돌리는 것: ws 6 의 시간대·근무시간·사무실 확인 설정 · 시험 사무실 주소 1건 · 시험 멤버의 «유연» 근무 일정 1줄 ·
//   member2 의 오늘 근태·활동·근태 알림(오늘 기록이 없는 시험 멤버만 고른다) · member2 의 근태 설정 두 칸.
//   접속 주소는 X-Forwarded-For 로 흉내 낸다(서버 trust proxy 1). 사용: node scripts/check-attendance-arrival.js
//   SIGNAL=presence 를 주면 첫 실제 신호를 위젯 대신 «뒤에서 하는 확인»(POST /presence)으로 보낸다 — 서버가 사람마다 5분에 한 번만 봐서 한 번에 하나만 잰다.
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const { Op } = require('sequelize');
const M = require('../models');
const { sequelize } = require('../config/database');

if (process.env.NODE_ENV === 'production') { console.error('개발 DB 에서만'); process.exit(2); }
const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const WS = 6;
const IN = '52.95.110.7'; const OUT = '52.95.111.7'; const CIDR = '52.95.110.0/24';
let pass = 0; let fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d !== undefined ? ` — ${d}` : ''}`); if (ok) pass += 1; else fail += 1; };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

function devCode(as) {
  const b64u = (b) => Buffer.from(b).toString('base64url');
  const p = b64u(JSON.stringify({ as, scope: { ws: WS }, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
async function api(tok, m, p, b, ip) {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}), ...(ip ? { 'X-Forwarded-For': ip } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch { /* 본문 없음 */ }
  return { s: r.status, d: j && j.data, msg: j && j.message, text };
}
async function login(as) {
  const r = await api(null, 'POST', '/api/auth/dev-login', { code: devCode(as) });
  if (r.s !== 200) throw new Error(`dev-login ${as} ${r.s} ${r.msg}`);
  return { tok: r.d.access_token || r.d.accessToken || r.d.token, id: Number((r.d.user || {}).id) };
}
/** 지금이 근무일 10시쯤인 시간대 — 언제 돌려도 «묻는 시간» 이 되게 */
function daytimeZone() {
  const all = ['Asia/Seoul', 'Asia/Dubai', 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Pacific/Auckland', 'Asia/Kolkata', 'America/Sao_Paulo', 'Pacific/Honolulu', 'Australia/Sydney'];
  const hour = (z) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: z, hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  return all.map((z) => ({ z, h: hour(z) })).filter((x) => x.h >= 8 && x.h <= 15).sort((a, b) => Math.abs(a.h - 10) - Math.abs(b.h - 10))[0].z;
}

(async () => {
  const owner = await login('owner');
  // 오늘 기록이 없는 시험 멤버를 고른다(있는 기록은 건드리지 않는다)
  const zone = daytimeZone();
  const zoneToday = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date());
  let m2 = null;
  for (const as of ['member2', 'member', 'owner']) {
    const c = as === 'owner' ? owner : await login(as);
    if (!(await M.AttendanceDay.count({ where: { business_id: WS, user_id: c.id, work_date: zoneToday } }))) { m2 = c; console.log(`시험 계정 ${as} · ${zone} ${zoneToday}`); break; }
  }
  if (!m2) { console.error('시험 계정 모두 오늘 기록이 있다 — 지우지 않고 멈춘다'); process.exit(2); }
  // 5분 안에 다시 돌리면 서버의 신호 간격·발급 한도에 걸려 헛빨강이 난다 — 재지 않고 멈춘다
  if (await M.WidgetToken.count({ where: { user_id: m2.id, device_id: { [Op.like]: 'chk%' }, created_at: { [Op.gte]: new Date(Date.now() - 5 * 60000) } } })) { console.error('미측정 — 5분 안에 이미 돌렸다. 5분 뒤 다시'); process.exit(2); }
  const biz = await M.Business.findByPk(WS);
  const saved = {}; ['timezone', 'work_hours', 'attendance_office_mode', 'attendance_office_scope', 'attendance_office_enabled_at', 'attendance_office_arrival', 'attendance_office_arrival_at'].forEach((k) => { saved[k] = biz.get(k); });
  const u2 = await M.User.findByPk(m2.id); const savedU = { attendance_prompt_on: u2.attendance_prompt_on, attendance_auto_office: u2.attendance_auto_office };
  const arr = require('../services/attendanceArrival'); const A = require('../services/attendanceTransition');
  const t0 = new Date(Date.now() - 1000);
  let netId = null; let flexId = null; const device = `chk${crypto.randomBytes(8).toString('hex')}`; let workDate = null; let clean = false;
  const mine = () => ({ business_id: WS, user_id: m2.id, work_date: workDate });
  const notes = (type) => M.Notification.findAll({ where: { user_id: m2.id, event_kind: 'attendance', entity_type: type, created_at: { [Op.gte]: t0 } } });
  const wipeDay = async () => {
    const d = await M.AttendanceDay.findOne({ where: mine() });
    if (d) { await M.AttendanceEvent.destroy({ where: { attendance_day_id: d.id } }); await d.destroy(); }
    await M.AttendanceActivity.destroy({ where: mine() });
    await M.Notification.destroy({ where: { user_id: m2.id, event_kind: 'attendance', created_at: { [Op.gte]: t0 } } });
  };
  const svc = (ip, now) => { arr._lastSignal.clear(); return arr.onWidgetSignal({ businessId: WS, userId: m2.id, ip, now }); };
  const setBiz = (p) => M.Business.update(p, { where: { id: WS } });
  const setU = (p) => M.User.update(p, { where: { id: m2.id } });
  try {
    // 기본 근무 요일은 월~금 — 주말에 돌리면 «쉬는 날» 이라 묻지 않아 헛빨강 5건(2026-12-27 일요일). 주말이면 매일 근무로 둔다(9시 시작 → 묻는 창 07~20시 = 기본과 같음)
    const weekend = [0, 6].includes(new Date(`${zoneToday}T00:00:00Z`).getUTCDay());
    await setBiz({ timezone: zone, work_hours: weekend ? Object.fromEntries(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((d) => [d, [9, 20]])) : null });
    workDate = await A.todayFor(WS);
    if (await M.AttendanceDay.count({ where: mine() })) throw new Error('오늘 기록이 이미 있다 — 지우지 않고 멈춘다');
    clean = true; await wipeDay();
    // 시험 워크스페이스에 고정 근무(월~금)가 걸려 있으면 그쪽이 먼저라 위 근무시간이 안 먹는다 — 도는 동안 이 멤버만 «유연»
    if (await M.AttendanceSchedule.count({ where: { business_id: WS, user_id: m2.id } })) throw new Error('이 멤버에게 따로 정한 근무 일정이 있다 — 건드리지 않고 멈춘다');
    flexId = (await M.AttendanceSchedule.create({ business_id: WS, user_id: m2.id, effective_from: workDate, mode: 'flex', created_by: owner.id })).id;
    await setU({ attendance_prompt_on: true, attendance_auto_office: false });
    await setBiz({ attendance_office_mode: 'off', attendance_office_arrival: false });

    // ── 설정 문
    const put = (tok, b) => api(tok, 'PUT', '/api/attendance/office-settings', { business_id: WS, ...b });
    const net = await api(owner.tok, 'POST', '/api/attendance/office-networks', { business_id: WS, name: '[확인용] 도착 시험', cidr: CIDR });
    const row = await M.sequelize?.models?.AttendanceOfficeNetwork?.findOne?.({ where: { business_id: WS, name: '[확인용] 도착 시험' } }).catch(() => null);
    const ov = await api(owner.tok, 'GET', `/api/attendance/office-settings?business_id=${WS}`);
    netId = (ov.d.networks.find((n) => n.name === '[확인용] 도착 시험') || row || {}).id;
    check('시험 사무실 등록', net.s < 300 && !!netId, net.msg);
    check('확인 꺼짐이면 도착 켜기 거절', (await put(owner.tok, { arrival: true })).msg === 'office_off');
    check('멤버는 설정 못 바꿈(403)', (await put(m2.tok, { arrival: true })).s === 403);
    check('확인 켜고 도착 켜기', (await put(owner.tok, { mode: 'mark', scope: 'in' })).s === 200 && (await put(owner.tok, { arrival: true })).s === 200);
    check('잘못된 값 거절', (await put(owner.tok, { arrival: 'yes' })).s === 400);
    const today0 = await api(m2.tok, 'GET', `/api/attendance/today?business_id=${WS}`, null, OUT);
    check('직원 안내가 뜬다(도착 포함)', today0.d.office.notice === true && today0.d.office.arrival === true);

    // ── A 위젯 신호(실제 HTTP)
    const tk = await api(m2.tok, 'POST', '/api/widget/token', { business_id: WS, device_id: device });
    const sum = (ip) => api(tk.d.token, 'GET', '/api/widget/summary', null, ip);
    // 서버는 사람마다 5분에 한 번만 신호를 본다 — 5분 안에 다시 돌리면 이 줄이 FAIL 로 보인다(pm2 restart 뒤 다시)
    const viaPresence = process.env.SIGNAL === 'presence';
    if (viaPresence) {   // 위젯을 먼저 부르면 서버의 5분 간격을 써 버린다 — 확인이 먼저다
      const k = await api(m2.tok, 'POST', '/api/widget/token', { business_id: WS, device_id: device, purpose: 'presence' });
      const p = await api(k.d.token, 'POST', '/api/widget/presence', null, IN); check('실제 확인 호출 200', p.s === 200 && p.d.next_after_sec >= 900, p.text);
    }
    const s0 = await sum(IN);
    await sleep(1500);
    const viaHttp = await notes('attendance_arrival');
    const pushed = await M.PushLog.count({ where: { user_id: m2.id, created_at: { [Op.gte]: t0 } } });
    check(`실제 ${viaPresence ? '확인' : '위젯'} 호출 → 알림 1건`, s0.s === 200 && viaHttp.length === 1, `종 ${viaHttp.length} · 기기 발송 기록 ${pushed}`);
    await wipeDay();
    check('대조: 밖 주소', (await svc(OUT)) === 'not_office');
    await setBiz({ attendance_office_arrival: false }); check('대조: 도착 꺼짐', (await svc(IN)) === 'not_office');
    await setBiz({ attendance_office_arrival: true, attendance_office_mode: 'mark' }); await put(owner.tok, { mode: 'off' }); await put(owner.tok, { mode: 'mark' });
    check('확인을 껐다 켜도 도착 알림은 되살아나지 않음', (await M.Business.findByPk(WS)).attendance_office_arrival === false);
    await setBiz({ attendance_office_arrival: true, attendance_office_mode: 'off' }); check('대조: 확인 꺼짐', (await svc(IN)) === 'not_office');
    await setBiz({ attendance_office_mode: 'mark' });
    await setU({ attendance_prompt_on: false }); check('대조: 개인 «묻기» 끔', (await svc(IN)) === 'not_asking:off'); await setU({ attendance_prompt_on: true });
    check('대조: 묻는 시간 밖(+13시간)', /not_asking|has_day/.test(await svc(IN, new Date(Date.now() + 13 * 3600000))));
    await api(m2.tok, 'POST', '/api/attendance/prompt-answer', { business_id: WS, answer: 'not_today' });
    check('대조: «오늘은 안 해요»', (await svc(IN)) === 'not_asking:not_today');
    await api(m2.tok, 'POST', '/api/attendance/prompt-answer', { business_id: WS, answer: 'ask_again' });
    const bm = await M.BusinessMember.findOne({ where: { business_id: WS, user_id: m2.id } }); const tr = bm.attendance_tracked;
    await bm.update({ attendance_tracked: false }); check('대조: «출퇴근 안 함»', (await svc(IN)) !== 'sent'); await bm.update({ attendance_tracked: tr });
    check('여기까지 알림 0', (await notes('attendance_arrival')).length === 0);
    const five = await Promise.all([0, 1, 2, 3, 4].map(() => svc(IN)));
    check('동시 5번 → 한 번만 보냄', five.filter((x) => x === 'sent').length === 1, five.join(','));
    const more = []; for (let i = 0; i < 5; i += 1) more.push(await svc(IN));
    check('다시 불러도 안 보냄', more.every((x) => x === 'already'), [...new Set(more)].join(','));
    await sleep(800); let n = await notes('attendance_arrival');
    check('종 알림 1건 · 링크 /attendance', n.length === 1 && /\/attendance$/.test(n[0].link || ''), n[0] && `${n[0].title} / ${n[0].body}`);
    check('알림·활동·원장에 주소 0', !JSON.stringify([n, await M.AttendanceActivity.findAll({ where: mine() })]).includes('52.95.'));
    check('위젯으로 출근 기록 0', (await M.AttendanceDay.count({ where: mine() })) === 0);
    const s1 = await sum(IN);
    check('위젯 응답 모양 그대로', s1.s === 200 && JSON.stringify(Object.keys(s0.d)) === JSON.stringify(Object.keys(s1.d)));

    // ── D 폰이 뒤에서 하는 확인(위젯 없이 · §9) — 열쇠 격리·회전·회수·다음 확인 시각
    {
      const issue = (tok, b) => api(tok, 'POST', '/api/widget/token', { business_id: WS, device_id: device, ...b });
      const ping = (k, ip = OUT) => api(k, 'POST', '/api/widget/presence', null, ip);
      const live = (purpose) => M.WidgetToken.count({ where: { user_id: m2.id, device_id: device, purpose, revoked_at: null } });
      await M.WidgetToken.update({ last_used_at: null }, { where: { user_id: m2.id, purpose: 'widget' } });
      await wipeDay();
      const p1 = await issue(m2.tok, { purpose: 'presence' });
      check('확인 열쇠 발급', p1.s === 201 && /^planq_prs_/.test(p1.d.token), p1.msg);
      check('확인 열쇠를 받아도 위젯 열쇠는 산다', (await live('widget')) === 1 && (await sum(OUT)).s === 200);
      await M.WidgetToken.update({ last_used_at: null }, { where: { user_id: m2.id, purpose: 'widget' } });
      const w2 = await issue(m2.tok, {});
      check('위젯 열쇠를 다시 받아도 확인 열쇠는 산다', w2.s === 201 && (await live('presence')) === 1 && (await live('widget')) === 1);
      const p2 = await issue(m2.tok, { purpose: 'presence' });
      check('같은 종류는 옛 것이 끊긴다', (await ping(p1.d.token)).s === 401 && (await live('presence')) === 1);
      const ok = await ping(p2.d.token);
      check('확인 → 200 · 칸 둘뿐', ok.s === 200 && JSON.stringify(Object.keys(ok.d).sort()) === '["enabled","next_after_sec"]' && ok.d.enabled === true, ok.text);
      await sleep(300);
      check('확인을 써도 «위젯 쓴 적» 아님', (await api(m2.tok, 'GET', `/api/widget/used?business_id=${WS}`)).d.used === false);
      check('격리: 확인 열쇠로 요약 401', (await api(p2.d.token, 'GET', '/api/widget/summary')).s === 401);
      check('격리: 위젯 열쇠·JWT 로 확인 401', (await ping(w2.d.token)).s === 401 && (await ping(m2.tok)).s === 401);
      const others = await Promise.all([api(p2.d.token, 'GET', `/api/tasks/my-week?business_id=${WS}`), api(p2.d.token, 'GET', `/api/attendance/today?business_id=${WS}`), api(p2.d.token, 'POST', '/api/widget/token', { business_id: WS, device_id: device })]);
      check('격리: 확인 열쇠로 다른 문 401', others.every((x) => x.s === 401), others.map((x) => x.s).join(','));
      check('모르는 종류·배열 값 거절', (await issue(m2.tok, { purpose: 'admin' })).s === 400 && (await issue(m2.tok, { purpose: ['presence'] })).s === 400);

      // 대상이 아니면 열쇠가 없다
      const denied = async (n, set, undo) => { await set(); const r = await issue(m2.tok, { purpose: 'presence' }); await undo(); check(`발급 거절 409: ${n}`, r.s === 409 && r.msg === 'arrival_off', `${r.s} ${r.msg}`); };
      await denied('도착 꺼짐', () => setBiz({ attendance_office_arrival: false }), () => setBiz({ attendance_office_arrival: true }));
      await denied('«묻기» 끔', () => setU({ attendance_prompt_on: false }), () => setU({ attendance_prompt_on: true }));
      await denied('예외 멤버', () => bm.update({ attendance_office_exempt: true }), () => bm.update({ attendance_office_exempt: false }));
      await denied('«출퇴근 안 함»', () => bm.update({ attendance_tracked: false }), () => bm.update({ attendance_tracked: tr }));

      // 다음 확인 시각 — 창은 기본 07~20시
      const P = require('../services/attendancePrompt'); const tz = await P.tzOf(WS);
      const win = await P.workWindow({ businessId: WS, userId: m2.id, workDate, tz });
      const { addDaysStr } = require('../utils/datetime');
      let nextStart = null; for (let i = 1; i <= 7 && !nextStart; i += 1) { const w = await P.workWindow({ businessId: WS, userId: m2.id, workDate: addDaysStr(workDate, i), tz }); if (w) [nextStart] = w; }
      const H = 3600000; const after = (now) => arr.nextAfterSec({ businessId: WS, userId: m2.id, now });
      const toNext = (now) => Math.min(259200, Math.ceil((nextStart - now) / 1000));
      const near = (x, y) => Math.abs(x - y) <= 2;
      const at = (h) => new Date(win[0].getTime() + h * H);
      check('시간 전 → 창 시작까지', near(await after(at(-2)), 7200), String(await after(at(-2))));
      check('묻는 중 처음 4시간 → 15분', (await after(at(1))) === 900);
      check('그 뒤 → 1시간', (await after(at(6))) === 3600);
      const lateT = new Date(win[1].getTime() - 600000);
      check('창 끝을 넘기면 다음 근무일', near(await after(lateT), toNext(lateT)));
      const over = new Date(win[1].getTime() + 600000);
      check('시간 지남 → 다음 근무일', near(await after(over), toNext(over)));
      await api(m2.tok, 'POST', '/api/attendance/prompt-answer', { business_id: WS, answer: 'later' });
      const nowS = new Date(); const sn = await after(nowS); check('미룸 → 미룸 끝까지', sn > 3500 && sn <= 3600, String(sn));
      await api(m2.tok, 'POST', '/api/attendance/prompt-answer', { business_id: WS, answer: 'not_today' });
      check('«오늘은 안 해요» → 다음 근무일', near(await after(nowS), toNext(nowS)));
      await api(m2.tok, 'POST', '/api/attendance/prompt-answer', { business_id: WS, answer: 'ask_again' });
      const pres = (ip) => { arr._lastSignal.clear(); return arr.onPresenceSignal({ businessId: WS, userId: m2.id, ip }); };
      const o = await pres(OUT); check('밖 → 알림 0', o.reason === 'not_office' && (await notes('attendance_arrival')).length === 0);
      const mix = await Promise.all([pres(IN), svc(IN), pres(IN)]);
      await sleep(800);
      check('확인·위젯 신호가 섞여도 하루 알림 1건', (await notes('attendance_arrival')).length === 1, mix.map((x) => x.reason || x).join(','));
      const done = await pres(IN); check('알린 뒤 → 다음 근무일', done.reason === 'already' && near(done.next_after_sec, toNext(new Date())), String(done.next_after_sec));
      check('확인으로 출근 기록 0', (await M.AttendanceDay.count({ where: mine() })) === 0);

      // 꺼지면 열쇠도 끊긴다 · 한도 · 로그아웃·일괄 회수
      await setBiz({ attendance_office_arrival: false });
      const off = await ping(p2.d.token); const off2 = await ping(p2.d.token); await setBiz({ attendance_office_arrival: true });
      check('도착을 끄면 enabled:false + 열쇠 끊김', off.s === 200 && JSON.stringify(off.d) === '{"enabled":false}' && off2.s === 401);
      const au = await M.AuditLog.findOne({ where: { user_id: m2.id, action: 'widget_token.revoke' }, order: [['id', 'DESC']] });
      check('끊은 기록 남음 · 주소 없음', !!au && /arrival_off/.test(JSON.stringify(au.new_value)) && !JSON.stringify(au).includes('52.95.'));
      check('위젯 열쇠는 그대로', (await live('widget')) === 1);
      const p3 = await issue(m2.tok, { purpose: 'presence' });
      const burst = []; for (let i = 0; i < 11; i += 1) burst.push((await ping(p3.d.token)).s);
      check('10분에 10번 넘으면 429', burst.slice(0, 10).every((x) => x === 200) && burst[10] === 429, burst.join(','));
      await api(m2.tok, 'DELETE', '/api/widget/token', { device_id: device });
      check('로그아웃 회수 = 둘 다', (await live('widget')) + (await live('presence')) === 0);
      await issue(m2.tok, {}); await issue(m2.tok, { purpose: 'presence' });
      // 사람 단위 회수 — 시험 계정의 다른 기기 열쇠도 끊긴다(앱이 다음에 다시 받는다)
      await require('../services/widgetTokens').revokeForUser(m2.id, 'admin');
      check('사람 단위 회수 = 둘 다', (await live('widget')) + (await live('presence')) === 0);
      const again = await issue(m2.tok, {}); tk.d.token = again.d.token; await sum(OUT);
    }

    // ── 보이는 화면
    const today = (q, ip = IN) => api(m2.tok, 'GET', `/api/attendance/today?business_id=${WS}${q}`, null, ip);
    let t = await today('&visible=1');
    check('보이는 화면 → 묻는 창에 at_office', !!t.d.prompt && t.d.prompt.at_office === true && !t.d.day);
    t = await today('&visible=1', OUT); check('밖이면 at_office 없음', !!t.d.prompt && !t.d.prompt.at_office);
    t = await today('&visible=1&active=1'); check('자동 출근 꺼짐이면 안 찍음', !t.d.day);

    // ── B 자동 출근
    const st = await api(m2.tok, 'PUT', '/api/attendance/settings', { attendance_auto_office: true });
    const st2 = await api(m2.tok, 'GET', `/api/attendance/settings?business_id=${WS}`);
    check('자동 출근 켜기 저장·조회', st.d.attendance_auto_office === true && st2.d.attendance_auto_office === true && st2.d.office_arrival === true);
    check('남의 워크스페이스로 설정 조회 거절', (await api(m2.tok, 'GET', '/api/attendance/settings?business_id=1')).s === 403);
    await api(m2.tok, 'POST', '/api/attendance/prompt-answer', { business_id: WS, answer: 'not_today' });
    t = await today('&visible=1&active=1'); check('«오늘은 안 해요» 면 자동 출근도 안 함', !t.d.day);
    await api(m2.tok, 'POST', '/api/attendance/prompt-answer', { business_id: WS, answer: 'ask_again' });
    await api(m2.tok, 'POST', '/api/attendance/prompt-answer', { business_id: WS, answer: 'later' });
    t = await today('&visible=1'); check('«아직이에요»(어제 퇴근 창 닫기 포함)는 자동 출근을 막지 않음', t.d.auto_office_waiting === true);
    await api(m2.tok, 'POST', '/api/attendance/prompt-answer', { business_id: WS, answer: 'ask_again' });
    t = await today('&active=1'); check('숨은 화면은 안 찍음', !t.d.day);
    t = await today('&visible=1'); check('손 안 댄 화면은 기다림', !t.d.day && !t.d.prompt && t.d.auto_office_waiting === true);
    t = await today('&visible=1&active=1', OUT); check('밖이면 안 찍음', !t.d.day);
    const par = await Promise.all([1, 2, 3].map(() => today('&visible=1&active=1')));
    const day = await M.AttendanceDay.findOne({ where: mine() });
    const ev = day ? await M.AttendanceEvent.findAll({ where: { attendance_day_id: day.id } }) : [];
    check('손댄 화면 → 출근 1행(동시 3번)', ev.length === 1 && ev[0].source === 'auto_office' && ev[0].place === 'office', ev.map((e) => `${e.source}/${e.place}`).join(','));
    check('동시에 온 창에 묻는 창 안 뜸', par.every((x) => !x.d.prompt));
    t = await today('&visible=1'); check('알림 창 source·되돌리기', t.d.auto_notice && t.d.auto_notice.source === 'auto_office' && t.d.auto_notice.can_undo);
    await sleep(500); n = await notes('attendance_arrival'); check('출근하면 도착 알림 읽음', n.length === 1 && !!n[0].read_at);
    const un = await api(m2.tok, 'POST', '/api/attendance/undo-auto-clock-in', { business_id: WS });
    check('되돌리기', un.s === 200 && (await M.AttendanceDay.count({ where: mine() })) === 0, un.msg);
    await M.AttendanceActivity.update({ auto_office_at: new Date(Date.now() - 60000) }, { where: mine() });
    t = await today('&visible=1&active=1'); check('되돌린 날은 다시 안 찍고 묻는다', !t.d.day && !!t.d.prompt);

    // ── C 퇴근 묻기 (시간대 끝 = 기본 창)
    await api(m2.tok, 'POST', '/api/attendance/clock-in', { business_id: WS }, IN);
    const P = require('../services/attendancePrompt');
    const win = await P.workWindow({ businessId: WS, userId: m2.id, workDate, tz: await P.tzOf(WS) });
    const only = { onlyUserIds: [m2.id] };
    const at = (min) => new Date(win[1].getTime() + min * 60000);
    check('끝+20분에는 안 묻음', (await arr.askLeave(at(20), only)) === 0);
    const d2 = await M.AttendanceDay.findOne({ where: mine() });
    const e2 = await M.AttendanceEvent.findOne({ where: { attendance_day_id: d2.id, kind: 'clock_in' } }); const at0 = e2.at;
    await e2.update({ at: at(5) }); check('시간대 끝난 뒤 출근한 사람은 안 묻음', (await arr.askLeave(at(40), only)) === 0); await e2.update({ at: at0 });
    await setU({ attendance_prompt_on: false }); check('«묻기» 끈 사람은 안 묻음', (await arr.askLeave(at(40), only)) === 0); await setU({ attendance_prompt_on: true });
    await setBiz({ deleted_at: new Date() }); const dead = await arr.askLeave(at(40), only); await setBiz({ deleted_at: null });
    check('지운 워크스페이스 0', dead === 0);
    const lv = await Promise.all([arr.askLeave(at(40), only), arr.askLeave(at(40), only)]);
    check('끝+40분 1번만(동시 2번)', lv[0] + lv[1] === 1, lv.join(','));
    check('다음 시간에도 안 보냄', (await arr.askLeave(at(100), only)) === 0);
    await sleep(800); let l = await notes('attendance_leave'); check('퇴근 묻기 종 1건', l.length === 1, l[0] && `${l[0].title} / ${l[0].body}`);
    await api(m2.tok, 'POST', '/api/attendance/clock-out', { business_id: WS }); await sleep(500);
    l = await notes('attendance_leave'); check('퇴근하면 읽음', l.length === 1 && !!l[0].read_at);

    // ── 알림 설정 · 위젯 안내
    const pr = await api(m2.tok, 'GET', `/api/notifications/prefs?business_id=${WS}`);
    check('알림 설정에 근태 줄 · 메일 칸 없음', !!(pr.d && pr.d.matrix && pr.d.matrix.attendance) && !Object.keys(pr.d.matrix.attendance).includes('email') || /attendance/.test(JSON.stringify(pr.d && pr.d.unsupported)), pr.d && JSON.stringify([pr.d.matrix && pr.d.matrix.attendance, pr.d.unsupported && pr.d.unsupported.attendance]));
    const us = await api(m2.tok, 'GET', `/api/widget/used?business_id=${WS}`);
    check('위젯 쓴 사람은 안내 안 뜸(used)', us.s === 200 && us.d.used === true && us.d.arrival === true);
    check('남의 워크스페이스 used 거절', (await api(m2.tok, 'GET', '/api/widget/used?business_id=1')).s === 403);
  } catch (e) { fail += 1; console.error('FAIL 중단', e.message); } finally {
    if (clean) await wipeDay();
    if (flexId) await M.AttendanceSchedule.destroy({ where: { id: flexId } });
    if (netId) await api(owner.tok, 'DELETE', `/api/attendance/office-networks/${netId}`, { business_id: WS });
    await setBiz(saved); await setU(savedU);
    await M.WidgetToken.update({ revoked_at: new Date(), revoked_reason: 'admin' }, { where: { user_id: m2.id, device_id: device } });
    console.log(`\n${pass} PASS · ${fail} FAIL`);
    await sequelize.close().catch(() => null);
    process.exit(fail ? 1 : 0);
  }
})();
