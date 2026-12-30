#!/usr/bin/env node
// 무료 시작 상담 30분 — 서버 검사 (docs/START_CALL_DESIGN.md B⑧ 1·2·3·4·5·6·8·9). 개발 DB 에서만.
//   메일·관리자 알림·구글은 전부 가로챈다(실제 발송 0 · 구글 호출 0). 시험 회사·사람을 새로 만들고 끝나면 지운다.
//   진짜 라우터(routes/inquiries.js)에 HTTP 로 넣는다 — 서비스만 부르면 숨긴 칸·주소 한도·응답 칸을 못 잰다.
//   node scripts/check-start-call.js
require('dotenv').config();
if (process.env.NODE_ENV === 'production') { console.error('운영에서는 돌리지 않는다'); process.exit(2); }
const { sequelize } = require('../config/database');
const M = require('../models');
const mail = require('../services/emailService');
const pn = require('../services/platformNotify');
const sync = require('../services/calendarSync');
const pc = require('../services/personalCalendar');
const booking = require('../services/booking');

const box = { mails: [], admin: [], received: [], meetInputs: [], removed: [], reconciled: 0 };
const ctl = { mailOk: true, meet: 'none', google: [], googleFail: false };
mail.sendEmail = async (o) => { box.mails.push(o); return ctl.mailOk; };
mail.sendInquiryReceivedEmail = async (o) => { box.received.push(o); return true; };
pn.notifyPlatformAdmins = async (o) => { box.admin.push(o); return { sent: 0 }; };
sync.resolveMeetSource = async ({ prefer }) => (ctl.meet === 'none' ? { kind: null, reason: 'meet_source_unavailable' } : { kind: 'personal', conn: { id: 1 }, prefer });
sync.createMeeting = async (_s, input) => { if (ctl.meet === 'fail') throw new Error('zz meet'); box.meetInputs.push(input); return { id: 'zzg', meetUrl: 'https://meet.google.com/zzz-test-zzz' }; };
sync.linkMeeting = async () => null; sync.recordMeetError = async () => null;
sync.reconcile = async () => { box.reconciled += 1; };
sync.removeEverywhere = async (id) => { box.removed.push(id); return 1; };
const realFindConn = M.ExternalConnection.findAll.bind(M.ExternalConnection);
M.ExternalConnection.findAll = async (o) => (o?.where?.provider === 'google_calendar' && o.where.user_id === ctl.host ? [{ id: 990001, metadata: {}, account_email: 'zz@example.com', scope: '' }] : realFindConn(o));
pc.readableCalendars = async () => null;
pc.listEvents = async (conn) => { if (ctl.googleFail) throw new Error('zz google'); return ctl.google.map((e) => pc.normalize(e, conn)); };

const sc = require('../services/startCall');
const { render } = require('../services/startCallMail');
let n = 0; let bad = 0;
const ok = (name, pass, d) => { n += 1; if (!pass) bad += 1; console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ` — ${JSON.stringify(d === undefined ? null : d)}`}`); };
const q = async (sql, r = []) => (await sequelize.query(sql, { replacements: r }))[0];
const MARK = 'zzstartcall';
const made = { biz: null, biz2: null, user: null };
const kst = (iso) => new Date(new Date(iso).getTime() + 9 * 3600000);
const ymd = (iso) => kst(iso).toISOString().slice(0, 10);

async function clean() {
  const ids = (await q(`SELECT id FROM contact_inquiries WHERE from_email LIKE '${MARK}%'`)).map((r) => r.id);
  if (ids.length) {
    await q('DELETE FROM lead_attributions WHERE lead_kind = \'inquiry\' AND lead_id IN (?)', [ids]);
    await q("DELETE FROM audit_logs WHERE target_type = 'inquiry' AND target_id IN (?)", [ids]);
    await q('DELETE FROM contact_inquiries WHERE id IN (?)', [ids]);
  }
  for (const b of await q(`SELECT id FROM businesses WHERE slug LIKE '${MARK}%'`)) {
    await q('DELETE FROM calendar_events WHERE business_id = ?', [b.id]);
    await q('DELETE FROM calendar_categories WHERE business_id = ?', [b.id]);
    await q('DELETE FROM business_members WHERE business_id = ?', [b.id]);
    await q('DELETE FROM businesses WHERE id = ?', [b.id]);
  }
  await q(`DELETE FROM users WHERE email LIKE '${MARK}%'`);
}

(async () => {
  await clean();
  const cols = (await q('SHOW COLUMNS FROM users')).map((c) => c.Field);
  const pwCol = cols.includes('password_hash') ? 'password_hash' : 'password';
  const [uid] = await sequelize.query(`INSERT INTO users (email,name,${pwCol},created_at,updated_at) VALUES ('${MARK}-host@example.com','zz담당','x',NOW(),NOW())`);
  ctl.host = uid;
  const hours = JSON.stringify({ mon: [9, 18], tue: [9, 18], wed: [9, 18], thu: [9, 18], fri: [9, 18], sat: [9, 18], sun: [9, 18] });
  const mkBiz = async (slug) => {
    const [id] = await sequelize.query("INSERT INTO businesses (slug,name,owner_id,timezone,work_hours,permissions,created_at,updated_at) VALUES (?,?,?,'Asia/Seoul',?,?,NOW(),NOW())",
      { replacements: [slug, slug, uid, hours, JSON.stringify({ customer_entry: { booking: { enabled: true, duration: 60, daily_max: 4, lead_hours: 24 } } })] });
    await q("INSERT INTO business_members (business_id,user_id,role,created_at,updated_at) VALUES (?,?,'owner',NOW(),NOW())", [id, uid]);
    return id;
  };
  const biz = await mkBiz(`${MARK}-a`); const biz2 = await mkBiz(`${MARK}-b`);
  process.env.START_CALL_BUSINESS_ID = String(biz); process.env.START_CALL_HOST_USER_ID = String(uid);

  const express = require('express'); const app = express(); app.set('trust proxy', 1); app.use(express.json());
  app.use('/x', require('../routes/inquiries'));
  app.use((e, _q, r, _n) => { console.error(e); r.status(500).json({ success: false, message: e.message }); });
  const srv = await new Promise((r) => { const x = app.listen(0, '127.0.0.1', () => r(x)); });
  const base = `http://127.0.0.1:${srv.address().port}/x`;
  const slots = async (fresh = true) => { if (fresh) sc.invalidate(); return (await (await fetch(`${base}/start-call/slots`)).json()).data; };
  let seq = 0;
  const post = async (over = {}, ip) => {
    seq += 1; const { details, ...rest } = over;
    const r = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip || `203.0.113.${seq}` },
      body: JSON.stringify({ kind: 'onboarding_call', source: 'start_call', from_name: '김확인', from_email: `${MARK}${seq}@example.com`, from_company: '확인스튜디오', timezone: 'Asia/Seoul', locale: 'ko', form_ms: 9000, ...rest, details: { topics: ['workflow'], team_size: '6_20', focus: '견적 답장', ...details } }) });
    return { s: r.status, ...(await r.json()) };
  };
  const rows = async () => Number((await q(`SELECT COUNT(*) n FROM contact_inquiries WHERE from_email LIKE '${MARK}%'`))[0].n);
  const evs = async () => q('SELECT * FROM calendar_events WHERE business_id = ? ORDER BY id', [biz]);
  const settle = () => new Promise((r) => { setTimeout(r, 400); });
  // 하루 6건·IP 한도를 시험마다 새로 — 감사 줄을 어제로 민다(신청 행은 그대로)
  const resetCaps = () => q("UPDATE audit_logs SET created_at = created_at - INTERVAL 3 DAY WHERE action = 'start_call.book' AND target_id IN (SELECT id FROM contact_inquiries WHERE from_email LIKE ?)", [`${MARK}%`]);
  const others = Number((await q("SELECT COUNT(*) n FROM audit_logs WHERE action = 'start_call.book' AND created_at > NOW() - INTERVAL 1 DAY"))[0].n);
  if (others) console.log(`※ 다른 자동 확정 ${others}건이 오늘 있다 — 하루 상한 시험이 그만큼 일찍 걸린다`);

  // ① 무인증 응답 모양
  const s1 = await slots();
  ok('① 응답 칸은 mode·slots·duration·timezone 뿐', JSON.stringify(Object.keys(s1).sort()) === JSON.stringify(['duration', 'mode', 'slots', 'timezone']) && s1.mode === 'slots' && s1.duration === 30 && s1.timezone === 'Asia/Seoul', s1);
  ok('① 슬롯은 시각 문자열뿐 · 지금+24시간 뒤 · 14일 안', s1.slots.length > 0 && s1.slots.every((x) => typeof x === 'string' && new Date(x) - Date.now() >= 86400000 - 5000 && new Date(x) - Date.now() < 15 * 86400000), s1.slots);
  const perHalf = {}; s1.slots.forEach((x) => { const k = `${ymd(x)}${kst(x).getUTCHours() < 12 ? 'am' : 'pm'}`; perHalf[k] = (perHalf[k] || 0) + 1; });
  ok('① 하루 최대 4개 — 오전 2 · 오후 2', Math.max(...Object.values(perHalf)) === 2, perHalf);

  // ③ 구글 일정이 막는다 · «한가함»·거절한 초대는 안 막는다 · 종일 · 읽기 실패 → request
  const first = s1.slots.find((x) => kst(x).getUTCHours() < 12 && s1.slots.filter((y) => ymd(y) === ymd(x)).length === 4);
  const g = (o) => ({ id: 'zz', summary: '비밀', start: { dateTime: first }, end: { dateTime: new Date(+new Date(first) + 1800000).toISOString() }, ...o });
  ctl.google = [g()]; ok('③ 구글 일정이 있는 시각은 빠진다', !(await slots()).slots.includes(first));
  ctl.google = [g({ transparency: 'transparent' })]; ok('③ 구글 «한가함» 일정은 안 막는다', (await slots()).slots.includes(first));
  ctl.google = [g({ attendees: [{ self: true, responseStatus: 'declined' }] })]; ok('③ 거절한 초대는 안 막는다', (await slots()).slots.includes(first));
  const next = new Date(+new Date(`${ymd(first)}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  ctl.google = [{ id: 'zz', start: { date: ymd(first) }, end: { date: next } }];
  const s3 = await slots(); ok('③ 구글 종일 일정은 한국 날짜 그날만 막는다', !s3.slots.some((x) => ymd(x) === ymd(first)) && s3.slots.some((x) => ymd(x) === next), s3.slots);
  ctl.google = [];
  await M.CalendarEvent.create({ business_id: biz2, title: 'zz', start_at: new Date(first), end_at: new Date(+new Date(first) + 1800000), created_by: uid, all_day: false });
  ok('③ 담당자의 다른 워크스페이스 일정도 막는다', !(await slots()).slots.includes(first));
  await q('DELETE FROM calendar_events WHERE business_id = ?', [biz2]);
  ctl.googleFail = true;
  const sf = await slots(); ok('③ 구글 읽기 실패 → request · 슬롯 0', sf.mode === 'request' && sf.slots.length === 0, sf);
  const pf = await post({ details: { start_at: first } }); ok('③ 읽기 실패 중 시간 잡기 → 409 request_only · 행 0', pf.s === 409 && pf.message === 'request_only' && pf.data.mode === 'request' && (await rows()) === 0, pf);
  ctl.googleFail = false;

  // ⑤ 기존 고객 예약 결과 불변 — extraBusy 를 안 넘긴 것과 옛 계산
  const bizRow = await M.Business.findByPk(biz);
  const now = new Date(); const a = await booking.computeSlots(bizRow, { now }); const b = await booking.computeSlots(bizRow, { now, extraBusy: [] });
  ok('⑤ 고객 예약 슬롯은 그대로(60분·21일)', a.duration === 60 && a.slots.length > 0 && JSON.stringify(a) === JSON.stringify(b));

  // ② 동시 두 명
  const two = await Promise.all([post({ details: { start_at: first } }), post({ details: { start_at: first } })]);
  const win = two.find((x) => x.s === 201); const lose = two.find((x) => x.s === 409);
  ok('② 같은 시각 동시 2건 → 201 하나 · 409 slot_taken 하나 + 새 슬롯', !!win && lose?.message === 'slot_taken' && lose.data.slots.length > 0 && !lose.data.slots.includes(first), two);
  ok('② 일정 1행 · 문의 1행', (await evs()).length === 1 && (await rows()) === 1, [(await evs()).length, await rows()]);
  ok('②-b 409 응답 칸도 네 칸뿐', JSON.stringify(Object.keys(lose?.data || {}).sort()) === JSON.stringify(['duration', 'mode', 'slots', 'timezone']));

  // ⑤ 두 원장
  await settle();
  const inq = await M.ContactInquiry.findByPk(win.data.id); const ev = (await evs())[0];
  ok('⑤ 문의 행 — 담당 워크스페이스 번호 없음 · v2 · booked', inq.business_id === null && inq.details.v === 2 && inq.details.mode === 'slot' && inq.details.call_status === 'booked' && inq.details.event_id === ev.id && inq.details.end_at, inq.details);
  ok('⑤ 일정 — booking_status 없음 · created_via start_call · 본인만 · 워크스페이스 구글 안 올림', ev.booking_status === null && ev.created_via === 'start_call' && ev.vlevel === 'L1' && ev.created_by === uid && !ev.gcal_sync_workspace, ev);
  ok('⑤ 일정에 이메일·적은 글이 없다', !new RegExp(`${MARK}|견적 답장`).test(`${ev.title}${ev.description}`) && ev.description.includes(`#${inq.id}`), [ev.title, ev.description]);
  const side = {};
  for (const [t, w] of [['clients', 'business_id'], ['conversations', 'business_id'], ['guest_links', 'business_id'], ['client_interactions', 'business_id']]) side[t] = Number((await q(`SELECT COUNT(*) n FROM ${t} WHERE ${w} = ?`, [biz]))[0].n);
  side.attendees = Number((await q('SELECT COUNT(*) n FROM calendar_event_attendees WHERE event_id = ?', [ev.id]))[0].n);
  ok('⑤ 고객·대화방·게스트 링크·상담 기록·참석자 증가 0', Object.values(side).every((x) => x === 0), side);
  await q('UPDATE calendar_events SET start_at = NOW() - INTERVAL 2 DAY, end_at = NOW() - INTERVAL 47 HOUR WHERE id = ?', [ev.id]);
  await booking.recordFinishedBookings();
  ok('⑤ 끝난 예약 기록(cron)에 안 잡힌다', Number((await q('SELECT COUNT(*) n FROM client_interactions WHERE calendar_event_id = ?', [ev.id]))[0].n) === 0);
  await q('UPDATE calendar_events SET start_at = ?, end_at = ? WHERE id = ?', [new Date(first), new Date(+new Date(first) + 1800000), ev.id]);

  // ⑥⑧ 회의 링크 없음 갈래(개발과 같은 상태)
  ok('⑧ 회의 링크 없음 → meet false · 화면에 링크 안 줌', win.data.meet === false && win.data.meeting_url === null && win.data.mail === true, win.data);
  const m0 = box.mails[0];
  ok('⑥ 링크 없는 메일 — «하루 안에 따로» · «아래 링크로» 없음', /회의 링크는 하루 안에 이 주소로 따로 보내 드립니다\./.test(m0.html) && !/아래 링크로/.test(m0.html), m0.subject);
  ok('⑥ 답장 주소 = 플랫폼 문의 주소 · «발신 전용» 문구 없음', m0.replyTo === (await mail.getPlatform()).supportEmail && !/발신 전용/.test(m0.html), m0.replyTo);
  ok('⑧ 관리자 알림 제목 «[시작 상담·회의 링크 없음]» 1건 · 접수 메일 0', box.admin.length === 1 && /^\[시작 상담·회의 링크 없음\] /.test(box.admin[0].title) && box.received.length === 0, box.admin);

  // ④ 남용
  const free = (await slots()).slots;
  const dup = await post({ from_email: inq.from_email, details: { start_at: free[0] } });
  ok('④ 같은 이메일 두 번째 → 409 already_booked(날짜 안 알려 줌)', dup.s === 409 && dup.message === 'already_booked' && !dup.data, dup);
  const cnt = await rows(); const mc = box.mails.length;
  const traps = [await post({ pq_note2: 'http://x', details: { start_at: free[0] } }), await post({ form_ms: 900, details: { start_at: free[0] } }), await post({ form_ms: undefined, details: { start_at: free[0] } }), await post({ form_ms: 'abc', details: { start_at: free[0] } }), await post({ pq_note2: 'x', details: { slots: [{ date: next, part: 'morning' }] } })];
  await settle();
  ok('④ 숨긴 칸·3초 미만·시간 없음 5가지 → 201 흉내 · 행 0 · 메일 0 · 알림 0', traps.every((x) => x.s === 201 && x.data.id === null) && (await rows()) === cnt && box.mails.length === mc && box.admin.length === 1, traps.map((x) => x.s));
  await resetCaps(); const IP = '198.51.100.7'; const ipr = [];
  for (let i = 0; i < 3; i += 1) ipr.push(await post({ details: { start_at: (await slots()).slots.slice(-1 - i * 5)[0] } }, IP));
  ok('④ 한 IP 의 세 번째 자동 확정 → 409 request_only', ipr[0].s === 201 && ipr[1].s === 201 && ipr[2].s === 409 && ipr[2].message === 'request_only', ipr.map((x) => [x.s, x.message]));
  await resetCaps(); const days = {};
  const S = (await slots()).slots; const d0 = Object.keys(S.reduce((o, x) => { o[ymd(x)] = (o[ymd(x)] || 0) + 1; return o; }, {})).find((d) => S.filter((x) => ymd(x) === d).length === 4);
  const day = S.filter((x) => ymd(x) === d0); const d1 = await post({ details: { start_at: day[0] } }); const d2 = await post({ details: { start_at: day[2] } });
  ok('④ 상담 2건이 찬 날은 슬롯에서 통째로 빠진다', !(await slots()).slots.some((x) => ymd(x) === d0), d0);
  let made6 = [d1, d2].filter((x) => x.s === 201).length;
  for (const x of (await slots()).slots) { if (made6 >= 6) break; if ((days[ymd(x)] || 0) >= 1) continue; days[ymd(x)] = 1; const r = await post({ details: { start_at: x } }); if (r.s === 201) made6 += 1; else break; }
  const capped = await slots(); const over = await post({ details: { start_at: S[S.length - 1] } });
  ok('④ 하루 6건 뒤 → GET 도 request · POST 도 request_only', made6 === 6 && capped.mode === 'request' && over.s === 409 && over.message === 'request_only', { made6, capped, over: over.message });
  const rq = await post({ details: { slots: [{ date: next, part: 'morning' }] } }); await settle();
  ok('④ 그때도 희망 시간 신청은 받는다 · 접수 메일 1통 · 제목 «[시작 상담 30분]»', rq.s === 201 && rq.data.mode === 'request' && box.received.length === 1 && /^\[시작 상담 30분\] /.test(box.admin.at(-1).title), rq);
  const old = await post({ form_ms: undefined, details: { slots: [{ date: next, part: 'evening' }] } });
  ok('④ 옛 화면(보낸 시간 없음)의 희망 시간 신청도 받는다', old.s === 201 && old.data.id > 0);
  await resetCaps();

  // ⑥ 정상 갈래 — 원본 문구 글자 대조
  ctl.meet = 'ok'; box.mails.length = 0;
  const st = (await slots()).slots.at(-1); const good = await post({ details: { start_at: st } }); await settle();
  const K = kst(st); const dow = '일월화수목금토'[K.getUTCDay()]; const h = K.getUTCHours();
  const D = `${K.getUTCMonth() + 1}월 ${K.getUTCDate()}일(${dow})`; const T = `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(K.getUTCMinutes()).padStart(2, '0')}`;
  const url = 'https://meet.google.com/zzz-test-zzz';
  const r1 = render('confirm', { name: '김확인', company: '확인스튜디오', startAt: st, meetingUrl: url, locale: 'ko', userTz: 'Asia/Seoul' });
  ok('⑥ 확인 메일 제목·본문 = 원본 글자 그대로(한국어)', good.s === 201 && good.data.meet && good.data.mail && good.data.meeting_url === null && box.mails[0].subject === `${D} ${T}, PlanQ 시작 상담 안내`
    && r1.lines.join('|') === `김확인님, 신청 고맙습니다.|${D} ${T}에 아래 링크로 들어오시면 됩니다.|${url}|30분 동안 확인스튜디오에서 자주 놓치는 일 하나를 PlanQ에 같이 올려 보겠습니다. 따로 준비하실 자료는 없습니다.|시간을 바꾸시려면 이 메일에 답장해 주세요.|PlanQ 드림`
    && box.mails[0].html === r1.html, { s: box.mails[0]?.subject, l: r1.lines, d: good.data });
  const e1 = render('confirm', { name: 'Kim', company: 'Acme', startAt: '2027-01-04T01:00:00Z', meetingUrl: url, locale: 'en', userTz: 'Asia/Seoul' });
  ok('⑥ 영어 원본', e1.subject === 'Mon, Jan 4 10:00 AM (KST) — your PlanQ kickoff call' && e1.lines.join('|') === `Hi Kim, thanks for booking.|Join with the link below on Mon, Jan 4 at 10:00 AM (KST).|${url}|In 30 minutes we'll take one thing that often slips at Acme and put it into PlanQ together. There's nothing to prepare.|To change the time, just reply to this email.|— PlanQ`, e1);
  const x1 = render('confirm', { name: '<b>https://evil.com</b>', company: 'www.evil.com', startAt: st, meetingUrl: null, locale: 'ko' });
  ok('⑥ 이름·회사에 넣은 주소·태그는 링크가 되지 않는다', !/https?:\/\/evil|www\.evil|<b>/.test(x1.html), x1.lines);
  ok('⑥ 구글 초대 메일 0 — 회의에 참석자를 넣지 않고 메일 주소도 안 실린다', box.meetInputs.length === 1 && !('attendees' in box.meetInputs[0]) && !JSON.stringify(box.meetInputs).includes('@'), box.meetInputs);
  ctl.mailOk = false; const mf = await post({ details: { start_at: (await slots()).slots.at(-1) } });
  ok('⑥ 메일 실패 → 응답에만 회의 링크', mf.s === 201 && mf.data.mail === false && mf.data.meeting_url === url, mf);
  await settle(); ok('⑥ 메일 실패를 관리자 알림이 말한다', /확인 메일이 나가지 않았습니다/.test(box.admin.at(-1).body)); ctl.mailOk = true;

  // ⑨ 관리자 처리
  await resetCaps(); const id = good.data.id; const evId = (await M.ContactInquiry.findByPk(id)).details.event_id; box.mails.length = 0;
  const act = (i, body) => sc.adminAction(i, body, { userId: uid }).then((r) => ({ d: r.inquiry.details, s: r.inquiry.status, mail: r.mail, meet: r.meet }), (e) => ({ e: e.code || e.message }));
  ok('⑨ 아직 안 온 상담은 «안 옴» 으로 못 닫는다', (await act(id, { action: 'no_show' })).e === 'call_state_invalid');
  const as = await sc.adminSlots(id); const to = as.slots.find((x) => x !== st);
  ok('⑨ 관리자 슬롯은 줄이지 않는다 · 자기 시각은 비어 있다고 본다', as.slots.length > S.length && as.slots.includes(st));
  const mv = await act(id, { action: 'reschedule', start_at: to }); const evMoved = await M.CalendarEvent.findByPk(evId);
  ok('⑨ 시간 변경 — 일정·문의·회의 링크 유지·메일 1', mv.d?.start_at === to && +evMoved.start_at === +new Date(to) && evMoved.meeting_url === url && mv.mail === true && box.mails.length === 1 && /바뀌었습니다\. 회의 링크는 그대로입니다\./.test(box.mails[0].html) && mv.d.call_log.at(-1).from === st, mv);
  ok('⑨ 겹치는 시각으로는 못 옮긴다', (await act(id, { action: 'reschedule', start_at: new Date(+new Date(to) + 60000).toISOString() })).e === 'slot_taken');
  const cx = await act(id, { action: 'cancel' });
  ok('⑨ 취소 — 구글 사본·일정 삭제 · 처리 완료 · 메일 1', cx.d?.call_status === 'canceled' && cx.s === 'resolved' && box.removed.includes(evId) && !(await M.CalendarEvent.findByPk(evId)) && box.mails.length === 2 && /상담이 취소되었습니다\. 다시 잡으시려면/.test(box.mails[1].html), cx);
  ok('⑨ 취소한 것을 또 취소·변경 못 한다', (await act(id, { action: 'cancel' })).e === 'call_state_invalid' && (await act(id, { action: 'reschedule', start_at: to })).e === 'call_state_invalid' && box.mails.length === 2);
  const again = await post({ from_email: `${MARK}${Number(/\d+/.exec((await M.ContactInquiry.findByPk(id)).from_email)[0])}@example.com`, details: { start_at: (await slots()).slots.at(-1) } });
  ok('⑨ 취소 뒤 같은 이메일로 다시 잡을 수 있다', again.s === 201, again);
  box.mails.length = 0; const rm = await act(win.data.id, { action: 'remake_meet' });
  ok('⑨ 회의 링크 다시 만들기 → 원본 확인 메일', rm.meet === 'created' && rm.mail === true && /아래 링크로 들어오시면/.test(box.mails[0].html) && rm.d.meet === 'created', rm);
  ok('⑨ 이미 있으면 다시 안 만든다', (await act(win.data.id, { action: 'remake_meet' })).e === 'call_state_invalid' && box.mails.length === 1);
  ok('⑨ 아직 안 온 상담은 «완료» 로도 못 닫는다', (await act(win.data.id, { action: 'done' })).e === 'call_state_invalid');
  await q("UPDATE contact_inquiries SET details = JSON_SET(details, '$.start_at', ?) WHERE id = ?", [new Date(Date.now() - 3600000).toISOString(), win.data.id]);
  const dn = await act(win.data.id, { action: 'done', linked_business_id: biz2 });
  ok('⑨ 상담 완료 + 워크스페이스 연결 — 메일 없음', dn.d?.call_status === 'done' && dn.d.linked_business_id === biz2 && dn.s === 'resolved' && dn.mail === null, dn);
  ok('⑨ 없는 워크스페이스로는 연결 못 한다', (await act(win.data.id, { action: 'done', linked_business_id: 999999999 })).e === 'linked_business_invalid');
  ok('⑨ 희망 시간 신청 — 완료는 되고 취소·변경은 안 된다', (await act(rq.data.id, { action: 'cancel' })).e === 'call_state_invalid' && (await act(rq.data.id, { action: 'done' })).d?.call_status === 'done');
  const logs = (await q("SELECT action, COUNT(*) n FROM audit_logs WHERE target_type='inquiry' AND target_id IN (?,?) AND user_id = ? GROUP BY action", [id, win.data.id, uid])).map((r) => r.action).sort();
  ok('⑨ 감사 로그 — 변경·취소·다시 만들기·완료', JSON.stringify(logs) === JSON.stringify(['start_call.cancel', 'start_call.done', 'start_call.remake_meet', 'start_call.reschedule']), logs);
  for (const p of [`/admin/${id}/call`, `/admin/${id}/call-slots`, '/admin/start-call/status']) { const r = await fetch(base + p); ok(`⑨ ${p.replace(String(id), ':id')} 로그인 없이 401`, r.status === 401, r.status); }

  // ⑧ 스위치·.env
  await q("UPDATE businesses SET permissions = JSON_SET(permissions, '$.customer_entry.booking.enabled', false) WHERE id = ?", [biz]);
  sc.invalidate(); ok('⑧ 예약 스위치 끄면 request · 관리자에게 까닭', (await slots()).mode === 'request' && (await sc.status()).reason === 'switch_off');
  delete process.env.START_CALL_BUSINESS_ID;
  sc.invalidate(); const ne = await slots(); ok('⑧ .env 값이 없으면 request', ne.mode === 'request' && (await sc.status()).reason === 'env_missing');
  const nr = await post({ details: { slots: [{ date: next, part: 'afternoon' }] } }); ok('⑧ .env 없이도 희망 시간 신청 201', nr.s === 201);
  srv.close();
})().catch((e) => { bad += 1; console.error('FAIL 멈춤', e.stack); })
  .finally(async () => { await clean().catch((e) => { bad += 1; console.error('FAIL 정리', e.message); }); console.log(`\n${bad ? 'FAIL' : 'PASS'} ${n - bad}/${n}`); process.exit(bad ? 1 : 0); });
