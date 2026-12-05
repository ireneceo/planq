#!/usr/bin/env node
// 프로젝트 «보기 전용» 외부 링크(scope='project_view') 회귀 검사 — 실제 HTTP(3003) + dev DB
//   Irene 2026-12-05 «보기만 되는 거 원래 되지 않아?» → «권고대로» · Fable 설계(DESIGN-READY) §6 실측 목록.
//   시험 프로젝트: ws 6 의 고객 2명 프로젝트(기본 47). 만든 링크는 끝에 회수한다(--keep 이면 보기 전용 1개를 남긴다).
// 사용: node scripts/check-guest-project-view.js [--project=47] [--keep]
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const M = require('../models');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const KEEP = process.argv.includes('--keep');
const PID = Number((process.argv.find((a) => a.startsWith('--project=')) || '--project=47').split('=')[1]);
let fail = 0; let pass = 0;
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
    method: m, redirect: 'manual',
    headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
    body: b ? JSON.stringify(b) : undefined,
  });
  return [r.status, await r.json().catch(() => null)];
}
async function login(as, ws) {
  const [s, j] = await api(null, 'POST', '/api/auth/dev-login', { code: devCode(as, ws) });
  if (s !== 200) throw new Error(`dev-login ${as} ${s}`);
  const d = j.data;
  return d.access_token || d.accessToken || d.token;
}
const tokOf = (url) => String(url || '').split('/g/')[1];
const ids = (j) => (j?.data || []).map((x) => x.id).sort((a, b) => a - b).join(',');

(async () => {
  const owner = await login('owner', 6);
  const client = await login('client', 6);
  const made = [];
  const pcs = await M.ProjectClient.findAll({ where: { project_id: PID }, attributes: ['client_id'] });
  const cids = [...new Set(pcs.map((r) => r.client_id).filter(Boolean))];
  check('시험 프로젝트에 고객 2명 이상', cids.length >= 2, `n=${cids.length}`);

  // 대조: 고객 없이 보통 발급은 지금처럼 400 client_required
  let [s, j] = await api(owner, 'POST', `/api/projects/${PID}/guest-links`, { can_write: false });
  check('고객 안 고른 보통 발급 = 400 client_required', s === 400 && j?.message === 'client_required', `${s} ${j?.message}`);

  // 고객은 보기 전용도 못 만든다
  [s] = await api(client, 'POST', `/api/projects/${PID}/guest-links`, { view_only: true });
  check('고객 역할 발급 403', s === 403, s);

  // ── 양성: 보기 전용 발급
  [s, j] = await api(owner, 'POST', `/api/projects/${PID}/guest-links`, { view_only: true, can_write: true, client_id: cids[0] });
  check('보기 전용 발급 201(또는 이미 있으면 200)', s === 201 || s === 200, s);
  const V = j?.data; const vTok = tokOf(V?.url);
  if (s === 201) made.push(V.id);
  const row = await M.GuestLink.findByPk(V.id);
  check('행 = project_view · 방 NULL · 고객 NULL · 쓰기 0 (요청의 can_write·client_id 무시)',
    row.scope === 'project_view' && row.conversation_id === null && row.client_id === null && row.can_write === false,
    JSON.stringify({ sc: row.scope, c: row.conversation_id, cl: row.client_id, w: row.can_write }));
  [s, j] = await api(owner, 'POST', `/api/projects/${PID}/guest-links`, { view_only: true });
  check('다시 발급 = 200 reused · 같은 id', s === 200 && j?.data?.id === V.id, `${s} ${j?.data?.id}`);

  // 고객 A 링크(비교용)
  [s, j] = await api(owner, 'POST', `/api/projects/${PID}/guest-links`, { client_id: cids[0] });
  const A = j?.data; const aTok = tokOf(A?.url);
  if (s === 201) made.push(A.id);
  check('교차: 고객 A 발급은 보기 전용과 다른 id', A && A.id !== V.id && A.scope === 'project', `${s} ${A?.id} ${A?.scope}`);

  // ── 양성: 탭 라우트 200 + 고객 A 링크와 같은 집합
  [s, j] = await api(null, 'GET', `/api/guest/${vTok}`);
  const ctx = j?.data;
  check('ctx 200 · scope project_view · 방 null · 쓰기 false · 업로드 꺼짐',
    s === 200 && ctx.scope === 'project_view' && ctx.conversation === null && ctx.can_write === false && ctx.upload?.enabled === false && ctx.client_name === null,
    `${s} ${JSON.stringify({ sc: ctx?.scope, cv: ctx?.conversation, w: ctx?.can_write, up: ctx?.upload?.enabled, cn: ctx?.client_name })}`);
  const [, ja] = await api(null, 'GET', `/api/guest/${aTok}`);
  check('ctx 프로젝트 블록(단계·업무 숫자) = 고객 A 링크와 같다',
    JSON.stringify(ctx?.project) === JSON.stringify(ja?.data?.project), '');
  for (const p of ['tasks', 'posts', 'files', 'history']) {
    const [sv, jv] = await api(null, 'GET', `/api/guest/${vTok}/${p}`);
    const [sa, jA] = await api(null, 'GET', `/api/guest/${aTok}/${p}`);
    const a = p === 'files' || p === 'posts' || p === 'history' ? JSON.stringify(jA?.data) : ids(jA);
    const v = p === 'files' || p === 'posts' || p === 'history' ? JSON.stringify(jv?.data) : ids(jv);
    check(`${p} 200 · 고객 A 링크와 같은 내용`, sv === 200 && sa === 200 && a === v, `${sv}/${sa}`);
  }

  // ── 음성: 대화·쓰기 문은 전부 404
  const neg = [
    ['GET', 'messages'], ['POST', 'messages', { content: 'x', guest_name: 'x' }],
    ['POST', 'messages/upload'], ['POST', 'account-request', { email: 'a@b.invalid' }],
    ['GET', 'messages/1/open'], ['GET', 'attachments/1/preview'],
    ['POST', 'notify/request', { email: 'pv-check@hm.invalid', name: 'x', consent: true }],
    ['POST', 'notify/verify', { email: 'pv-check@hm.invalid', code: '000000' }],
    ['GET', 'booking/slots'], ['POST', 'booking', {}], ['POST', 'inquiries', {}],
  ];
  for (const [m, p, b] of neg) {
    const [sn] = await api(null, m, `/api/guest/${vTok}/${p}`, b);
    check(`음성 ${m} ${p} = 404`, sn === 404, sn);
  }
  const kids = await M.GuestLink.count({ where: { parent_link_id: V.id } });
  check('답글 알림 신청 뒤 개인 링크 0', kids === 0, kids);
  [s] = await api(owner, 'POST', `/api/projects/${PID}/guest-links/${V.id}/email`, {});
  check('메일 보내기 라우트 404(받는 사람 없음)', s === 404 || s === 400, s);

  // ── 목록 분리
  [s, j] = await api(owner, 'GET', `/api/projects/${PID}/guest-links`);
  check('기본 목록에 보기 전용 없음', s === 200 && !(j.data || []).some((x) => x.id === V.id), s);
  [, j] = await api(owner, 'GET', `/api/projects/${PID}/guest-links?client_id=${cids[0]}`);
  check('?client_id 목록에 보기 전용 없음', !(j.data || []).some((x) => x.id === V.id));
  [, j] = await api(owner, 'GET', `/api/projects/${PID}/guest-links?view_only=1`);
  check('?view_only=1 목록 = 보기 전용만 · url 다시 보기 · 받는 사람 null',
    (j.data || []).length >= 1 && j.data.every((x) => x.scope === 'project_view') && j.data[0].url && j.data[0].recipient === null,
    JSON.stringify((j.data || []).map((x) => [x.id, x.scope, !!x.url, x.recipient])));

  // ── 대조군(판정이 뒤집히는가)
  const aRow0 = await M.GuestLink.findByPk(A.id);
  await row.update({ conversation_id: aRow0.conversation_id });
  [s] = await api(null, 'GET', `/api/guest/${vTok}`);
  check('대조: 보기 전용 행에 방을 넣으면 404', s === 404, s);
  await row.update({ conversation_id: null, can_write: true });
  [s] = await api(null, 'GET', `/api/guest/${vTok}/tasks`);
  check('대조: 보기 전용 행 쓰기=1 이면 닫힘(404)', s === 404, s);
  await row.update({ can_write: false });
  [s] = await api(null, 'GET', `/api/guest/${vTok}/tasks`);
  check('대조 원복 → 다시 200', s === 200, s);
  const aRow = await M.GuestLink.findByPk(A.id);
  const aConv = aRow.conversation_id;
  await aRow.update({ conversation_id: null });
  [s] = await api(null, 'GET', `/api/guest/${aTok}`);
  check('대조: 고객 링크(project)의 방을 비우면 여전히 404(보기 전용으로 살아나지 않음)', s === 404, s);
  await aRow.update({ conversation_id: aConv });
  [s] = await api(null, 'GET', `/api/guest/${aTok}/messages`);
  check('고객 A 링크 대화 200(원복)', s === 200, s);

  // ── 회수
  if (!KEEP) {
    [s] = await api(owner, 'DELETE', `/api/projects/${PID}/guest-links/${V.id}`);
    check('보기 전용 회수 200', s === 200, s);
    [s] = await api(null, 'GET', `/api/guest/${vTok}/tasks`);
    check('회수 뒤 404', s === 404, s);
    [s] = await api(null, 'GET', `/api/guest/${aTok}/tasks`);
    check('회수 뒤 고객 A 링크는 살아 있음', s === 200, s);
  }
  for (const id of made.filter((x) => x !== V.id || !KEEP)) {
    if (id === V.id) continue;
    await api(owner, 'DELETE', `/api/projects/${PID}/guest-links/${id}`);
  }
  console.log(`\n${pass} PASS · ${fail} FAIL${KEEP ? ` · 남긴 보기 전용 링크 ${V.url}` : ''}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
