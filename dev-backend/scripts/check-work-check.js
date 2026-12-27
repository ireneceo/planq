#!/usr/bin/env node
// 무료 «내 업무 점검» 회귀 — 실제 HTTP(3003) + dev DB (docs/diagnosis/WORK_CHECK_DESIGN.md §11·§13)
// 시험 계정(owner·member1·client, ws 6) — dev-login 서명 코드(개발 .env DEV_LOGIN_SECRET).
// 사용: node scripts/check-work-check.js   (바꾼 스레드 칸·알림 행은 끝에 되돌린다. 점검 기록 행은 남긴다 — 확인할 곳에서 보인다)
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const { Op } = require('sequelize');
const M = require('../models');
const { sequelize } = require('../config/database');
const { accessibleAccountIds } = require('../services/mailIdentity');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const store = require('../services/workCheckStore');
const WS = 6;
let fail = 0; let pass = 0;
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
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

(async () => {
  await require('./lib/work-check-fixture').ensureOlder(M, WS);
  const owner = await login('owner', WS);
  const member = await login('member', WS);
  const client = await login('client', WS);

  // ① 상태·모양
  const [s1, g1] = await api(owner.tok, 'GET', `/api/work-check/${WS}`);
  check('owner GET 200', s1 === 200, `state=${g1 && g1.data && g1.data.state}`);
  const d1 = g1.data;
  check('상태값은 셋 중 하나', ['connect', 'reading', 'ready'].includes(d1.state));

  // ② «답변 필요» == Q mail 폴더 수 (같은 사람·같은 시각) — 핵심 대조
  for (const who of [['owner', owner], ['member', member]]) {
    const [, g] = await api(who[1].tok, 'GET', `/api/work-check/${WS}`);
    const [, f] = await api(who[1].tok, 'GET', `/api/businesses/${WS}/email-threads?folder=reply_needed&limit=1`);
    const a = g.data.live ? g.data.live.reply_needed.count : null;
    const b = f && f.pagination ? f.pagination.total : null;
    check(`${who[0]} 답변 필요 수 == Q mail 폴더 수`, a !== null && a === b, `점검 ${a} · 폴더 ${b}`);
  }

  // ③ 범위 — 대표가 보는 메일함에 직원 개인 메일함이 없다
  const memberPersonal = await M.EmailAccount.findAll({ where: { business_id: WS, owner_user_id: member.id }, attributes: ['id'], raw: true });
  const ownerIds = await accessibleAccountIds(WS, owner.id);
  const leak = memberPersonal.filter((a) => ownerIds.includes(a.id));
  check('대표 범위에 직원 개인 메일함 0', leak.length === 0, `직원 개인 ${memberPersonal.length}개 · 섞임 ${leak.length}`);

  // ④ 권한 — 고객 403 · 남의 워크스페이스 403
  const [s4] = await api(client.tok, 'GET', `/api/work-check/${WS}`);
  check('고객 403', s4 === 403, `status ${s4}`);
  const [s5] = await api(member.tok, 'GET', '/api/work-check/7');
  check('남의 워크스페이스 403', s5 === 403, `status ${s5}`);

  // ⑤ 관심 표시 — 허용 키만 · 두 번째는 added=false
  const [s6] = await api(owner.tok, 'POST', `/api/work-check/${WS}/interest`, { key: 'nope' });
  check('모르는 관심 키 400', s6 === 400, `status ${s6}`);
  const [s7, j7] = await api(owner.tok, 'POST', `/api/work-check/${WS}/interest`, { key: 'outlook_waitlist' });
  const [, j8] = await api(owner.tok, 'POST', `/api/work-check/${WS}/interest`, { key: 'outlook_waitlist' });
  check('관심 표시 200 · 중복 안 쌓임', s7 === 200 && j8.data.added === false, `1차 added=${j7.data.added} · 2차 added=${j8.data.added}`);

  // ⑥ 다시 계산 — 하루 1번
  await M.WorkCheckSnapshot.destroy({ where: { business_id: WS, user_id: owner.id, source: 'manual', created_at: { [Op.gte]: new Date(Date.now() - 86400e3) } } });
  const [r1] = await api(owner.tok, 'POST', `/api/work-check/${WS}/run`);
  const [r2] = await api(owner.tok, 'POST', `/api/work-check/${WS}/run`);
  check('다시 계산 1번째 200 · 2번째 429', r1 === 200 && r2 === 429, `${r1} / ${r2}`);
  const snap = await M.WorkCheckSnapshot.findOne({ where: { business_id: WS, user_id: owner.id, source: 'manual' }, order: [['id', 'DESC']], raw: true });
  const mk = Object.keys(typeof snap.metrics === 'string' ? JSON.parse(snap.metrics) : snap.metrics);
  const { METRIC_KEYS } = require('../services/workCheck');
  check('저장 칸은 허용 키만(제목·주소 없음)', mk.every((k) => METRIC_KEYS.includes(k)), mk.join(','));

  // ⑦ «이미 답했어요»(reason dismissed) → 다시 세면 1 줄어든다 · 되돌린다
  const [, g7] = await api(owner.tok, 'GET', `/api/work-check/${WS}`);
  const older = g7.data.live && g7.data.live.older_unanswered;
  if (older && older.count > 0 && older.items.length) {
    const tid = older.items[0].id;
    const th = await M.EmailThread.findByPk(tid);
    const before = { reply_needed: th.reply_needed, reply_needed_reason: th.reply_needed_reason, reply_needed_at: th.reply_needed_at };
    await th.update({ reply_needed: false, reply_needed_reason: 'dismissed', reply_needed_at: null });
    const [, g8] = await api(owner.tok, 'GET', `/api/work-check/${WS}`);
    check('이미 답했어요 → 오래된 미답 1 줄어듦', g8.data.live.older_unanswered.count === older.count - 1, `${older.count} → ${g8.data.live.older_unanswered.count}`);
    await th.update(before);
    const [, g9] = await api(owner.tok, 'GET', `/api/work-check/${WS}`);
    check('되돌리면 원래 수(대조군)', g9.data.live.older_unanswered.count === older.count, `${g9.data.live.older_unanswered.count}`);
  } else {
    console.log('SKIP 이미 답했어요 — ws 6 owner 에 오래된 미답이 없음');
  }

  // ⑨ 정의가 바뀌기 전 기록(def 없음) — GET 한 번에 새 정의로 다시 세고, 표의 옛 행은 두 칸을 비운다. 또 열어도 다시 안 센다
  const oldRow = await M.WorkCheckSnapshot.create({ business_id: WS, user_id: owner.id, source: 'weekly', created_at: new Date(),
    metrics: { waits: 66, replied: 6, replied_24h: 2, within_24h_pct: 3, older_unanswered: 54, median_h: 81.7 } });
  const cnt = () => M.WorkCheckSnapshot.count({ where: { business_id: WS, user_id: owner.id, source: { [Op.in]: store.RESULT_SOURCES } } });
  const c0 = await cnt();
  const [, o1] = await api(owner.tok, 'GET', `/api/work-check/${WS}`);
  const c1 = await cnt();
  await api(owner.tok, 'GET', `/api/work-check/${WS}`);
  const c2 = await cnt();
  const oh = o1.data.history.find((h) => h.id === oldRow.id);
  check('옛 정의 → 한 번만 다시 셈', c1 === c0 + 1 && c2 === c1 && o1.data.latest.metrics.def === 2, `${c0} → ${c1} → ${c2} · def ${o1.data.latest.metrics.def}`);
  check('옛 행의 비율·오래된 미답은 비움', !!oh && oh.metrics.within_24h_pct === null && oh.metrics.older_unanswered === undefined && oh.metrics.median_h === 81.7);
  await M.WorkCheckSnapshot.destroy({ where: { id: [oldRow.id, o1.data.latest.id] } });

  // ⑧ 알림은 앱 안에서만 — 메일·푸시 0 · 재알림 메일 꺼짐
  const since = new Date(Date.now() - 1000);
  await store.notifyInApp({ businessId: WS, userId: owner.id, kind: 'weekly', vars: { n: 3, diff: '-1' } });
  const nrow = await M.Notification.findOne({ where: { user_id: owner.id, business_id: WS, link: '/work-check', created_at: { [Op.gte]: since } }, order: [['id', 'DESC']] });
  check('앱 안 알림 1건', !!nrow);
  check('재알림 메일 꺼짐(email_escalated_at 채움)', !!(nrow && nrow.email_escalated_at));
  const pushN = M.PushLog ? await M.PushLog.count({ where: { user_id: owner.id, created_at: { [Op.gte]: since } } }) : 0;
  const mailN = M.EmailLog ? await M.EmailLog.count({ where: { created_at: { [Op.gte]: since } } }) : 0;
  check('푸시 0 · 메일 0', pushN === 0 && mailN === 0, `push ${pushN} · mail ${mailN}`);
  if (nrow) await nrow.destroy();

  console.log(`\n${pass} PASS · ${fail} FAIL`);
  await sequelize.close();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error(e); try { await sequelize.close(); } catch (_) {} process.exit(1); });
