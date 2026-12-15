#!/usr/bin/env node
// 업무 마감 알림 회귀 검사 — 실제 HTTP(3003) + 크론 함수 직접 호출(now 주입) (docs/TASK_REMINDER_DESIGN.md §13)
//
// Irene 2026-12-15: «업무마다 알림설정도 되나? 중요한 건 일정처럼 알림설정 넣으면 어때?» → Fable 설계 DESIGN-READY
// 시험 계정(owner·member1·member2, ws 6) — dev-login 서명 코드(개발 .env DEV_LOGIN_SECRET).
// «[확인용]» 업무를 만들고 끝에 지운다(--keep 이면 남긴다). 사용: node scripts/check-task-reminder.js [--keep]
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const { Op } = require('sequelize');
const M = require('../models');
const { sequelize } = require('../config/database');
const { runTaskReminderCron } = require('../services/taskReminderCron');
const { remindAtFor } = require('../services/taskReminder');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const KEEP = process.argv.includes('--keep');
const WS = 6;
let fail = 0; let pass = 0;
const made = [];
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${!ok && detail ? ' — ' + detail : ''}`);
  if (ok) pass += 1; else fail += 1;
}
function devCode(as, ws) {
  const S = process.env.DEV_LOGIN_SECRET;
  const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payload = b64u(JSON.stringify({ as, scope: ws ? { ws } : {}, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
  return `v1.${payload}.${b64u(crypto.createHmac('sha256', S).update(payload).digest())}`;
}
async function api(tok, m, p, b) {
  const r = await fetch(BASE + p, {
    method: m,
    headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
    body: b ? JSON.stringify(b) : undefined,
  });
  return [r.status, await r.json().catch(() => null)];
}
async function login(as, ws) {
  const [s, j] = await api(null, 'POST', '/api/auth/dev-login', { code: devCode(as, ws) });
  if (s !== 200) throw new Error(`dev-login ${as} ${s} ${JSON.stringify(j)}`);
  const d = j.data;
  return { tok: d.access_token || d.accessToken || d.token, id: Number((d.user || d.userData || {}).id) };
}
const DAY = 86400e3;
const kstDate = (offsetDays = 0) => new Date(Date.now() + 9 * 3600e3 + offsetDays * DAY).toISOString().slice(0, 10);
const reload = (id) => M.Task.findByPk(id);
const since = new Date(Date.now() - 1000);
async function notes(taskId, userId) {
  return M.Notification.count({ where: { entity_type: 'task', entity_id: taskId, ...(userId ? { user_id: userId } : {}), created_at: { [Op.gte]: since }, title: { [Op.like]: '%마감%' } } });
}
async function notesAny(taskId) {
  return M.Notification.count({ where: { entity_type: 'task', entity_id: taskId, created_at: { [Op.gte]: since }, [Op.or]: [{ title: { [Op.like]: '%마감%' } }, { title: { [Op.like]: '%Due%' } }] } });
}

(async () => {
  const owner = await login('owner', WS);
  const m1 = await login('member', WS);
  const m2 = await login('member2', WS);
  const biz = await M.Business.findByPk(WS, { attributes: ['timezone'] });
  const tz = biz?.timezone || 'Asia/Seoul';
  // 업무 하나 만들기 — owner 가 m1 에게 배정(요청 아님 → 컨펌자 없음)
  async function mk(title, due, extra = {}) {
    const [s, j] = await api(owner.tok, 'POST', '/api/tasks', { business_id: WS, title: `[확인용] 알림시험 ${title.replace(/마감/g, 'D')}`, assignee_id: m1.id, due_date: due, ...extra });
    if (s !== 200 && s !== 201) throw new Error(`create ${s} ${JSON.stringify(j)}`);
    made.push(j.data.id);
    return j.data.id;
  }
  const put = (u, id, body) => api(u.tok, 'PUT', `/api/tasks/by-business/${WS}/${id}`, body);
  try {
    // ── (a) 저장·권한·검증 ──
    const due3 = kstDate(3);
    const t1 = await mk('마감 알림 A', due3);
    let [s] = await put(m1, t1, { reminder_minutes: 1440 });
    check('(a) 담당자가 켬 200', s === 200, String(s));
    let r = await reload(t1);
    check('(a) 저장 → 재조회 1440 · 켠 사람 = 담당자 · 아직 안 보냄', r.reminder_minutes === 1440 && r.reminder_set_by === m1.id && r.reminder_sent_at === null,
      JSON.stringify([r.reminder_minutes, r.reminder_set_by, r.reminder_sent_at]));
    const [sd, dj] = await api(m1.tok, 'GET', `/api/tasks/${t1}/detail`);
    const dd = dj?.data?.task || dj?.data;
    check('(a) 상세 응답에 reminder_minutes', sd === 200 && dd && dd.reminder_minutes === 1440, `${sd} ${dd && dd.reminder_minutes}`);
    [s] = await put(m2, t1, { reminder_minutes: 2880 });
    check('(a) 무관한 멤버 403', s === 403, String(s));
    [s] = await put(m1, t1, { reminder_minutes: 30 });
    check('(a) 허용 밖 값 400', s === 400, String(s));
    const tNoDue = await mk('마감 없음', null);
    [s] = await put(owner, tNoDue, { reminder_minutes: 1440 });
    check('(a) 마감일 없이 켜기 400', s === 400, String(s));

    // owner 가 다시 켬 → 켠 사람 owner, 받는 사람 = m1(담당) + owner
    [s] = await put(owner, t1, { reminder_minutes: 1440 });
    r = await reload(t1);
    check('(a) owner 가 켜면 켠 사람 = owner', s === 200 && r.reminder_set_by === owner.id, `${s} ${r.reminder_set_by}`);

    // ── (b) 정상 발송 + 두 번째 실행 0 + (j) updated_at 불변 ──
    const at1 = remindAtFor(due3, 1440, tz);
    await new Promise((res) => setTimeout(res, 3000));   // 직전 PUT 의 뒤처리(비동기 저장)가 끝난 뒤를 기준으로
    const upBefore = new Date((await reload(t1)).updatedAt).getTime();
    let st = await runTaskReminderCron(new Date(at1.getTime() - 60e3));
    check('(b) 발송 시각 1분 전 → 0건', (await notes(t1)) === 0, JSON.stringify(st));
    st = await runTaskReminderCron(new Date(at1.getTime() + 60e3));
    const n1 = await notes(t1, m1.id); const no = await notes(t1, owner.id);
    check('(b) 발송 시각 직후 → 담당자 1 · 켠 사람 1', n1 === 1 && no === 1, `m1=${n1} owner=${no} ${JSON.stringify(st)}`);
    const nt = await M.Notification.findOne({ where: { entity_type: 'task', entity_id: t1, user_id: m1.id }, order: [['id', 'DESC']] });
    check('(b) 제목 «2일 뒤 마감 · "제목"» 꼴(발송 시각 기준 남은 날) · 본문 마감일', !!nt && /마감/.test(nt.title) && /마감 /.test(nt.body || ''), nt && `${nt.title} | ${nt.body}`);
    st = await runTaskReminderCron(new Date(at1.getTime() + 120e3));
    check('(b) 두 번째 실행 → 새 알림 0', (await notes(t1)) === 2, JSON.stringify(st));
    const upAfter = new Date((await reload(t1)).updatedAt).getTime();
    check('(j) 크론 발송 뒤 updated_at 불변', upAfter === upBefore, `${new Date(upBefore).toISOString()} → ${new Date(upAfter).toISOString()}`);

    // ── (d) 마감일을 뒤로 → 다시 보낼 몫 ──
    const due5 = kstDate(5);
    [s] = await put(owner, t1, { due_date: due5 });
    r = await reload(t1);
    check('(d) 마감일 변경 → reminder_sent_at 비워짐', s === 200 && r.reminder_sent_at === null, `${s} ${r.reminder_sent_at}`);
    const at1b = remindAtFor(due5, 1440, tz);
    await runTaskReminderCron(new Date(at1b.getTime() + 60e3));
    check('(d) 새 시각에 다시 발송(m1 누적 2)', (await notes(t1, m1.id)) === 2, String(await notes(t1, m1.id)));

    // ── (c) 저장 때 이미 지난 시각 → 보내지 않음 ──
    const t2 = await mk('오늘 마감 1일 전', kstDate(0));
    [s] = await put(owner, t2, { reminder_minutes: 1440 });
    r = await reload(t2);
    check('(c) 오늘 마감 + 1일 전 → 저장 즉시 닫힘', s === 200 && r.reminder_sent_at !== null, `${s} ${r.reminder_sent_at}`);
    await runTaskReminderCron(new Date());
    check('(c) 크론 → 0건', (await notesAny(t2)) === 0);
    // (k) 양성 대조 — 훅을 우회해 몫을 비우면 즉시 나간다(= 막는 것은 저장 판정)
    await sequelize.query('UPDATE tasks SET reminder_sent_at = NULL WHERE id = ?', { replacements: [t2] });
    await runTaskReminderCron(new Date());
    check('(k) 양성 대조: 저장 판정 우회 → 즉시 발송됨', (await notesAny(t2)) >= 1, String(await notesAny(t2)));

    // ── (e) 완료·확인 중은 건너뜀 · 다시 열면 보냄 · 마감 지나면 닫힘 ──
    const due2 = kstDate(2);
    const t3 = await mk('완료 건너뜀', due2);
    await put(owner, t3, { reminder_minutes: 1440 });
    [s] = await put(m1, t3, { status: 'completed' });
    const at3 = remindAtFor(due2, 1440, tz);
    await runTaskReminderCron(new Date(at3.getTime() + 60e3));
    r = await reload(t3);
    check('(e) 완료 → 0건 · 몫 안 닫힘', s === 200 && (await notesAny(t3)) === 0 && r.reminder_sent_at === null, `${s} ${r.reminder_sent_at}`);
    [s] = await put(m1, t3, { status: 'in_progress' });
    await runTaskReminderCron(new Date(at3.getTime() + 3600e3));
    check('(e) 다시 진행 → 마감일 안이면 늦게라도 1건(담당+켠 사람)', s === 200 && (await notesAny(t3)) === 2, `${s} ${await notesAny(t3)}`);
    const t4 = await mk('마감 지남 닫힘', due2);
    await put(owner, t4, { reminder_minutes: 1 });
    const endOfDue = new Date(require('../utils/wallClock').wallToUtc(kstDate(3), 1, tz).getTime());
    await runTaskReminderCron(endOfDue);
    r = await reload(t4);
    check('(e) 마감일이 끝난 뒤 → 0건 + 닫힘', (await notesAny(t4)) === 0 && r.reminder_sent_at !== null, String(r.reminder_sent_at));

    // ── (f) 켠 사람이 멤버가 아니면 그 사람은 0건 ──
    const t5 = await mk('외부 켠 사람', due2);
    await put(owner, t5, { reminder_minutes: 1440 });
    const outsider = await M.User.findOne({ where: { id: { [Op.notIn]: (await M.BusinessMember.findAll({ where: { business_id: WS }, attributes: ['user_id'] })).map((x) => x.user_id).filter(Boolean) } }, attributes: ['id'] });
    await sequelize.query('UPDATE tasks SET reminder_set_by = ? WHERE id = ?', { replacements: [outsider.id, t5] });
    await runTaskReminderCron(new Date(at3.getTime() + 60e3));
    const nOut = await M.Notification.count({ where: { entity_type: 'task', entity_id: t5, user_id: outsider.id } });
    check('(f) 비멤버 켠 사람 0 · 담당자 1', nOut === 0 && (await notes(t5, m1.id)) === 1, `out=${nOut} m1=${await notes(t5, m1.id)}`);

    // ── (g) «업무» 알림(종)을 끈 사람은 0 ──
    const t6 = await mk('알림 끈 사람', due2);
    await put(m1, t6, { reminder_minutes: 1440 });   // 켠 사람 = 담당자 → 받는 사람 m1 하나
    [s] = await api(m1.tok, 'PUT', '/api/notifications/prefs', { business_id: WS, event_kind: 'task', channel: 'inbox', enabled: false });
    await runTaskReminderCron(new Date(at3.getTime() + 60e3));
    const nOff = await notesAny(t6);
    await api(m1.tok, 'PUT', '/api/notifications/prefs', { business_id: WS, event_kind: 'task', channel: 'inbox', enabled: true });
    check('(g) 업무 알림 끈 사람 종 0건', s === 200 && nOff === 0, `${s} ${nOff}`);

    // ── (h) 시간대 ──
    const seoul = remindAtFor('2026-12-20', 1, 'Asia/Seoul');
    const la = remindAtFor('2026-12-20', 1, 'America/Los_Angeles');
    check('(h) 당일 아침 = 각자 08:59', seoul.toISOString() === '2026-12-19T23:59:00.000Z' && la.toISOString() === '2026-12-20T16:59:00.000Z', `${seoul.toISOString()} ${la.toISOString()}`);

    // ── (i) 반복 회차 승계 · 마감일 지우면 세 칸 null ──
    const parent = await reload(t1);
    const occId = await require('../services/recurringTaskGenerator').createOccurrence(parent, kstDate(7), null, null);
    if (occId) made.push(occId);
    const occR = occId && await reload(occId);
    check('(i) 회차가 설정을 물려받고 몫은 비어 있음', !!occR && occR.reminder_minutes === 1440 && occR.reminder_sent_at === null && occR.reminder_set_by === owner.id,
      occR ? JSON.stringify([occR.reminder_minutes, occR.reminder_sent_at, occR.reminder_set_by]) : 'no occurrence');
    [s] = await put(owner, t1, { due_date: null });
    r = await reload(t1);
    check('(i) 마감일 지우면 세 칸 null', s === 200 && r.reminder_minutes === null && r.reminder_sent_at === null && r.reminder_set_by === null,
      `${s} ${JSON.stringify([r.reminder_minutes, r.reminder_sent_at, r.reminder_set_by])}`);
    // ── (b2) 크론 두 개가 동시에 돌아도 1건(선점) ──
    const t7 = await mk('동시 실행', due2);
    await put(m1, t7, { reminder_minutes: 1440 });
    // 시각을 1초씩 다르게 — 같은 값이면 MySQL 이 «바뀐 행 0» 을 돌려 선점 조건 없이도 막힌 것처럼 보인다(양성 대조에서 확인)
    await Promise.all([0, 1, 2].map((k) => runTaskReminderCron(new Date(at3.getTime() + 60e3 + k * 1000))));
    check('(b2) 동시 3회 실행 → 담당자 1건', (await notes(t7, m1.id)) === 1, String(await notes(t7, m1.id)));

    // ── (a2) 고객은 못 켠다 ──
    const pc = await M.ProjectClient.findOne({ where: { contact_user_id: { [Op.ne]: null } },
      include: [{ model: M.Project, where: { business_id: WS }, required: true }], order: [['id', 'ASC']] });
    const cu = pc && await M.User.findByPk(pc.contact_user_id);
    const isMemberRow = cu && await M.BusinessMember.count({ where: { business_id: WS, user_id: cu.id } });
    if (cu && !isMemberRow) {
      const client = { tok: require('../services/authTokens').generateAccessToken(cu) };
      const t8 = await mk('고객 프로젝트', due2, { project_id: pc.project_id, client_id: pc.client_id || undefined });
      const [cs] = await put(client, t8, { reminder_minutes: 1440 });
      check('(a2) 고객 403/404', cs === 403 || cs === 404, String(cs));
    } else check('(a2) 고객 연락처 있는 시험 프로젝트', false, '없음');

    // ── (a3) 만들 때 켜기 · 마감 없이 켜면 400 ──
    {
      const [cs, cj] = await api(owner.tok, 'POST', '/api/tasks', { business_id: WS, title: '[확인용] 알림시험 만들 때', assignee_id: m1.id, due_date: due2, reminder_minutes: 2880 });
      if (cj?.data?.id) made.push(cj.data.id);
      const cr = cj?.data?.id && await reload(cj.data.id);
      check('(a3) 만들 때 2880 저장 · 켠 사람 = 만든 사람', (cs === 200 || cs === 201) && cr && cr.reminder_minutes === 2880 && cr.reminder_set_by === owner.id, `${cs} ${cr && cr.reminder_minutes}`);
      const [ns] = await api(owner.tok, 'POST', '/api/tasks', { business_id: WS, title: '[확인용] 알림시험 마감없음', assignee_id: m1.id, reminder_minutes: 1440 });
      check('(a3) 마감 없이 만들며 켜기 400', ns === 400, String(ns));
    }

    // 끄기
    [s] = await put(owner, t3, { reminder_minutes: null });
    r = await reload(t3);
    check('(a) 끄기 → 세 칸 null', s === 200 && r.reminder_minutes === null && r.reminder_set_by === null && r.reminder_sent_at === null);
  } catch (e) {
    check('예외 없이 끝남', false, e.stack);
  } finally {
    if (!KEEP && made.length) {
      await M.Notification.destroy({ where: { entity_type: 'task', entity_id: { [Op.in]: made } } });
      // 회차(나중에 만든 것)가 부모를 가리키므로 뒤에서부터 지운다 · 실패는 숨기지 않는다
      for (const id of [...made].reverse()) {
        await M.Task.destroy({ where: { id } }).catch((e) => console.log(`정리 실패 task ${id}: ${e.message}`));
      }
    }
    console.log(`\n합계 ${pass + fail} · 통과 ${pass} · 실패 ${fail}`);
    await sequelize.close().catch(() => {});
    process.exit(fail ? 1 : 0);
  }
})();
