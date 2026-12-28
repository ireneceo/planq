#!/usr/bin/env node
// 고객 안내 메일 회귀 검사 — dev DB + 실제 HTTP(3003). 설계 docs/CLIENT_NOTICE_MAIL_DESIGN.md §12 (AI 호출 0)
//   개발서버는 메일을 안 보낸다(EMAIL_SENDING_ENABLED=false) — email_logs 의 skipped 줄 + 만든 HTML + 줄 상태로 판정한다. 실제 도착은 이 검사가 답하지 못한다.
//   ★ 서버의 작업자가 끼어들지 않게 같은 이름 잠금을 이 검사가 쥐고, 여기 박자(tick)는 다른 잠금 이름으로 돈다.
//   만드는 것: 이름 «[확인용 notice] …» 의 워크스페이스·고객·문서·프로젝트 — 끝에 전부 지운다. 사용: node scripts/check-client-notice.js
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { sequelize } = require('../config/database');
const M = require('../models');
const svc = require('../services/clientNotice');
const worker = require('../services/clientNoticeWorker');
const optout = require('../services/clientNoticeOptout');
const mailer = require('../services/emailService');

if (process.env.NODE_ENV === 'production' || !mailer.emailSendingDisabled()) { console.error('개발서버(메일 발송 꺼짐)에서만 돈다'); process.exit(2); }

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const RUN = crypto.randomBytes(3).toString('hex');
const TAG = '[확인용 notice]';
const H = 3600e3;
let pass = 0; let fail = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ` — ${detail}` : ''}`); if (ok) pass += 1; else fail += 1; };
const q = async (sql, r) => (await sequelize.query(sql, { replacements: r }))[0];
const code = async (p) => { try { await p; return 'ok'; } catch (e) { if (!(e instanceof svc.NoticeError)) throw e; code.last = e; return e.code; } };
const made = { biz: [], users: [] };
const LOCK = `check_client_notice_${RUN}`;
const tick = (o = {}) => worker.tick({ gapMs: 0, lockName: LOCK, ...o });
async function drain(o) { for (let i = 0; i < 60; i += 1) { const r = await tick(o); if (r.idle || r.paused) return r; } return null; }
const addr = (x) => `notice-${RUN}-${x}@test.planq.kr`;
const rowsOf = (id) => M.ClientNoticeRecipient.findAll({ where: { notice_id: id }, order: [['id', 'ASC']] });
const logsOf = async (ids) => (ids.length ? Number((await q("SELECT COUNT(*) n FROM email_logs WHERE related_entity_type='client_notice_recipient' AND related_entity_id IN (:ids)", { ids }))[0].n) : 0);
async function api(tok, m, p, b) {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch { /* */ }
  return { s: r.status, j, text };
}
const signFor = (u) => jwt.sign({ userId: u.id, email: u.email }, process.env.JWT_SECRET, { expiresIn: '15m' });

async function mkBiz(label, owner, extra = {}) {
  const b = await M.Business.create({ name: `${TAG} ${label}`, brand_name: `${TAG} ${label}`, slug: `notice-check-${RUN}-${label}`, owner_id: owner.id, plan: 'pro', mail_reply_to: `reply-${RUN}@test.planq.kr`, ...extra });
  made.biz.push(b.id);
  await M.BusinessMember.create({ business_id: b.id, user_id: owner.id, role: 'owner' });
  return b;
}
const mkUser = async (label) => { const u = await M.User.create({ email: addr(label), password_hash: 'x', name: `${TAG} ${label}`, status: 'active' }); made.users.push(u.id); return u; };
const mkClient = (biz, label, extra = {}) => M.Client.create({ business_id: biz.id, display_name: `${TAG} ${label}`, invite_email: addr(label), status: 'managed', ...extra });
let seq = 0;
const draft = (o = {}) => { seq += 1; return { idempotency_key: `chk-${RUN}-${seq}`, subject: '연말 휴무 안내', body: '12월 31일은 쉽니다.\n1월 2일부터 평소대로 운영합니다.', lang: 'ko', buttons: [], client_ids: [], emails: [], ...o }; };

async function main() {
  const owner = await mkUser('owner'); const member = await mkUser('member'); const cu = await mkUser('cuser');
  const B = await mkBiz('main', owner); const B2 = await mkBiz('other', owner);
  await M.BusinessMember.create({ business_id: B.id, user_id: member.id, role: 'member' });
  const c1 = await mkClient(B, 'c1'); const c2 = await mkClient(B, 'c2'); const c3 = await mkClient(B, 'c3', { invite_email: null });
  const cAcc = await mkClient(B, 'cacc', { user_id: cu.id, status: 'active', invite_email: cu.email });
  const other = await mkClient(B2, 'x1');
  const two = [c1.id, c2.id];

  // ── 발송·중복
  check('1 주소 없는 고객 → client_no_email', await code(svc.create(owner, B.id, draft({ client_ids: [...two, c3.id] }))) === 'client_no_email');
  const sent = [];
  const spy = async (opts, url) => { sent.push({ opts, url }); return mailer.deliverClientNotice(opts, url); };
  const n1 = (await svc.create(owner, B.id, draft({ client_ids: two }))).notice;
  await drain({ send: spy });
  let rs = await rowsOf(n1.id); await n1.reload();
  check('1 2명 → 줄 2 · 둘 다 sent(dev_suppressed) · 기록 2 · 안내 done', rs.length === 2 && rs.every((r) => r.status === 'sent' && r.reason === 'dev_suppressed' && r.email_log_id) && await logsOf(rs.map((r) => r.id)) === 2 && n1.status === 'done', rs.map((r) => `${r.status}/${r.reason}`).join(','));
  check('1 서로의 주소가 상대 메일에 없음', sent.length === 2 && !sent[0].opts.html.includes(c2.invite_email) && !sent[1].opts.html.includes(c1.invite_email) && sent.every((s) => !String(s.opts.to).includes(',') && !s.opts.cc));

  const d2 = draft({ client_ids: two });
  const both = await Promise.all([svc.create(owner, B.id, d2), svc.create(owner, B.id, d2)]);
  check('2 같은 열쇠 동시 2번 → 안내 1건 · 줄 2', both[0].notice.id === both[1].notice.id && (await rowsOf(both[0].notice.id)).length === 2 && both.filter((x) => x.created).length === 1);

  // 3 — 집기: 같은 줄을 동시에 5번 집으면 1번만 이긴다. 대조군 = 조건을 뺀 사본.
  const [r3, r3b] = await rowsOf(both[0].notice.id);
  const wins = (await Promise.all([1, 2, 3, 4, 5].map(() => worker.claim(r3.id)))).filter(Boolean).length;
  const noGuard = async (id) => { const [res] = await sequelize.query("UPDATE client_notice_recipients SET status='sending', claimed_at=UTC_TIMESTAMP(), attempt=attempt+1 WHERE id=?", { replacements: [id] }); return Number(res.affectedRows) === 1; };
  const badWins = (await Promise.all([1, 2, 3, 4, 5].map(() => noGuard(r3b.id)))).filter(Boolean).length;
  check('3 동시에 5번 집기 → 1번만 (대조군: 조건 빼면 2번 이상)', wins === 1 && badWins >= 2, `조건 있음 ${wins} · 뺀 사본 ${badWins}`);
  await q("UPDATE client_notice_recipients SET status='queued', attempt=0, claimed_at=NULL WHERE notice_id=?", [both[0].notice.id]);
  await Promise.all([1, 2, 3, 4, 5].map((i) => worker.tick({ gapMs: 0, lockName: `${LOCK}_${i}` }))); await drain();
  rs = await rowsOf(both[0].notice.id);
  check('3 박자 여러 번 → 줄당 기록 1건', await logsOf(rs.map((r) => r.id)) === 2 && rs.every((r) => r.attempt === 1));

  // 4 — 보내다 끊긴 줄
  const n4 = (await svc.create(owner, B.id, draft({ client_ids: two }))).notice; rs = await rowsOf(n4.id);
  const old = new Date(Date.now() - 15 * 60e3);
  await q("UPDATE client_notice_recipients SET status='sending', attempt=1, claimed_at=? WHERE notice_id=?", [old, n4.id]);
  await M.EmailLog.create({ to_email: rs[1].email, subject: 'x', template: 'client_notice', business_id: B.id, related_entity_type: 'client_notice_recipient', related_entity_id: rs[1].id, status: 'sent' });
  for (let i = 0; i < 10; i += 1) await tick();
  rs = await rowsOf(n4.id); await n4.reload();
  check('4 끊긴 줄: 기록 없음 = unknown · 있음 = sent · 10박자 뒤 추가 발송 0', rs[0].status === 'unknown' && rs[1].status === 'sent' && await logsOf(rs.map((r) => r.id)) === 1 && n4.status === 'done', rs.map((r) => r.status).join(','));

  // 5 — 만료
  const n5 = (await svc.create(owner, B.id, draft({ client_ids: two }))).notice;
  await q('UPDATE client_notice_recipients SET queued_at=? WHERE notice_id=?', [new Date(Date.now() - 7 * H), n5.id]);
  await tick(); rs = await rowsOf(n5.id); await n5.reload();
  check('5 7시간 묵은 줄 → failed/expired · 안내 stopped', rs.every((r) => r.status === 'failed' && r.reason === 'expired') && n5.stop_reason === 'expired' && await logsOf(rs.map((r) => r.id)) === 0);

  // 6 — 연속 실패
  const more = []; for (const x of ['m1', 'm2', 'm3', 'm4', 'm5']) more.push((await mkClient(B, x)).id);
  const n6 = (await svc.create(owner, B.id, draft({ client_ids: more }))).notice;
  let calls = 0; const bad = async () => { calls += 1; return { status: 'failed', error: 'Connection refused' }; };
  await drain({ send: bad }); rs = await rowsOf(n6.id); await n6.reload();
  check('6 3번 연속 실패 → 멈춤 · 남은 줄 failed/stopped · 발송 시도 3', n6.status === 'stopped' && n6.stop_reason === 'send_fail' && rs.filter((r) => r.reason === 'stopped').length === 2 && calls === 3, `시도 ${calls}`);

  // 7 — 다시 보내기
  await svc.resend(owner, B.id, n4.id, [(await rowsOf(n4.id))[0].id]); await drain(); rs = await rowsOf(n4.id);
  check('7 unknown 을 골라 다시 보내기 → sent', rs[0].status === 'sent' && rs[0].attempt === 2);
  await q("UPDATE client_notice_recipients SET status='unknown' WHERE id=?", [rs[0].id]);
  check('7 안 고르면 unknown 은 안 보낸다', await code(svc.resend(owner, B.id, n4.id, undefined)) === 'no_recipients');
  await q("UPDATE client_notice_recipients SET attempt=3 WHERE id=?", [rs[0].id]);
  check('7 3번 넘으면 attempt_limit', await code(svc.resend(owner, B.id, n4.id, [rs[0].id])) === 'attempt_limit');

  // ── 한도
  const Bs = await mkBiz('starter', owner, { plan: 'starter' }); const sc = [];
  for (const x of ['s1', 's2']) sc.push((await mkClient(Bs, x)).id);
  const seed = await M.ClientNotice.create({ business_id: Bs.id, created_by: owner.id, idempotency_key: `chk-${RUN}-seed`, subject: 's', body: 's', buttons: [], status: 'done', recipient_count: 99 });
  await M.ClientNoticeRecipient.bulkCreate(Array.from({ length: 99 }, (_, i) => ({ notice_id: seed.id, business_id: Bs.id, email: addr(`seed${i}`), email_norm: addr(`seed${i}`), status: 'sent', attempt: 1, queued_at: new Date() })));
  const cnt = async (b) => Number((await q('SELECT COUNT(*) n FROM client_notice_recipients WHERE business_id=?', [b]))[0].n);
  check('8 99/100 쓴 뒤 2명 → quota_exceeded · 줄 0', await code(svc.create(owner, Bs.id, draft({ client_ids: sc }))) === 'quota_exceeded' && await cnt(Bs.id) === 99, JSON.stringify(code.last.extra));
  check('8 1명은 됨', (await svc.create(owner, Bs.id, draft({ client_ids: [sc[0]] }))).created);
  await drain();

  const Bt = await mkBiz('trial', owner, { plan: 'basic', subscription_status: 'trialing', trial_ends_at: new Date(Date.now() + 5 * 24 * H) }); const tc = [];
  for (let i = 0; i < 31; i += 1) tc.push((await mkClient(Bt, `t${i}`)).id);
  check('9 체험: 31명 → too_many_recipients(30)', await code(svc.preview(owner, Bt.id, draft({ client_ids: tc }))) === 'too_many_recipients' && code.last.extra.max === 30);
  check('9 체험: 직접 주소 → direct_not_allowed', await code(svc.preview(owner, Bt.id, draft({ emails: [addr('direct')] }))) === 'direct_not_allowed');
  const Bf = await mkBiz('free', owner, { plan: 'free' }); const fc = await mkClient(Bf, 'f1');
  check('9 무료: plan_required · 줄 0', await code(svc.create(owner, Bf.id, draft({ client_ids: [fc.id] }))) === 'plan_required' && await cnt(Bf.id) === 0);

  const before = await cnt(B.id);
  process.env.CLIENT_NOTICE_PLATFORM_24H = '1';
  check('10 플랫폼 상한 → platform_busy · 줄 0(부분 발송 없음)', await code(svc.create(owner, B.id, draft({ client_ids: two }))) === 'platform_busy' && await cnt(B.id) === before);
  delete process.env.CLIENT_NOTICE_PLATFORM_24H;
  const n10 = (await svc.create(owner, B.id, draft({ client_ids: [more[0]] }))).notice;
  process.env.CLIENT_NOTICE_TOTAL_STOP = '0'; const p10 = await tick(); delete process.env.CLIENT_NOTICE_TOTAL_STOP;
  check('10 전체 발송 상한 → 작업자 멈춤 · 줄은 queued 그대로', p10.paused === 'total' && (await rowsOf(n10.id))[0].status === 'queued');
  process.env.CLIENT_NOTICE_DISABLED = '1'; const p10b = await tick();
  check('10 끄기 스위치 → 만들기 거절 · 작업자 멈춤', p10b.paused === 'disabled' && await code(svc.create(owner, B.id, draft({ client_ids: two }))) === 'notice_disabled');
  delete process.env.CLIENT_NOTICE_DISABLED; await drain();
  const f1 = await mkClient(B, 'freq');
  for (let i = 0; i < 5; i += 1) { await svc.create(owner, B.id, draft({ client_ids: [f1.id] })); await drain(); }
  const n11 = (await svc.create(owner, B.id, draft({ client_ids: [f1.id, more[4]] }))).notice; rs = await rowsOf(n11.id);
  check('11 같은 주소 6번째 → skipped/too_frequent · 다른 사람은 그대로', rs.some((r) => r.client_id === f1.id && r.status === 'skipped' && r.reason === 'too_frequent') && rs.some((r) => r.client_id === more[4] && r.status === 'queued'));
  await drain();
  // 아래 검사용 새 주소 — 같은 주소 5통 규칙에 안 걸리게
  const e1 = await mkClient(B, 'e1'); const e2 = await mkClient(B, 'e2'); const pair = [e1.id, e2.id];

  // ── 권한·격리 (실제 HTTP)
  const tO = signFor(owner); const tM = signFor(member); const tC = signFor(cu);
  const P = `/api/client-notices/${B.id}`;
  check('12 대표 후보 200', (await api(tO, 'GET', `${P}/candidates`)).s === 200);
  check('12 멤버 403 · 고객 403 · 로그인 없음 401', (await api(tM, 'GET', `${P}/candidates`)).s === 403 && (await api(tC, 'GET', `${P}/candidates`)).s === 403 && (await api(null, 'GET', P)).s === 401);
  check('12 멤버 보내기 403', (await api(tM, 'POST', P, draft({ client_ids: pair }))).s === 403);
  check('12 남의 고객 → client_not_in_workspace', await code(svc.preview(owner, B.id, draft({ client_ids: [other.id] }))) === 'client_not_in_workspace');
  check('12 남의 워크스페이스 403 · 남의 안내 404', (await api(tM, 'GET', `/api/client-notices/${B2.id}`)).s === 403 && (await api(tO, 'GET', `/api/client-notices/${B2.id}/${n1.id}`)).s === 404);
  await M.Client.update({ status: 'archived' }, { where: { id: e2.id } });
  check('12 보관된 고객 → client_archived', await code(svc.preview(owner, B.id, draft({ client_ids: pair }))) === 'client_archived');
  await M.Client.update({ status: 'managed' }, { where: { id: e2.id } });

  // ── 버튼: 주소
  const url = (u, label = '열기') => svc.preview(owner, B.id, draft({ client_ids: [e1.id], buttons: [{ kind: 'url', label, url: u }] }));
  const badUrls = ['javascript:alert(1)', 'http://example.com', 'https://user@x.com', 'https://127.0.0.1', 'https://2130706433', 'https://localhost', 'https://x.com:8443', `https://x.com/${'a'.repeat(500)}`, 'https://x.com/a b', '//x.com', 'data:text/html,x', 'https://[::1]/'];
  const got = []; for (const u of badUrls) got.push(await code(url(u)));
  check('14 나쁜 주소 전부 거절', got.every((g) => g === 'button_url_invalid'), got.filter((g) => g !== 'button_url_invalid').join() || `${badUrls.length}개`);
  const okP = await url('https://example.com/a?b=c');
  check('14 정상 주소 통과 · 호스트 글자 보임', okP.html.includes('https://example.com/a?b=c') && okP.html.includes('연결: example.com'));
  check('14 문구가 주소인 척 → 거절', await code(url('https://example.com', 'www.bank.com')) === 'button_label_looks_like_url');
  const evil = await svc.preview(owner, B.id, draft({ client_ids: [e1.id], subject: '<img src=x>제목', body: '<b>굵게</b>', buttons: [{ kind: 'url', label: '"><img src=x>', url: 'https://example.com/?q="><img/src=x>' }] })).catch((e) => e);
  check('15 본문·문구의 태그가 글자로만', evil.html && !/<img[ /]src=x/.test(evil.html) && !evil.html.includes('<b>굵게') && evil.html.includes('&lt;b&gt;'), evil.code);

  // ── 버튼: 문서
  const post = await M.Post.create({ business_id: B.id, author_id: owner.id, title: `${TAG} 문서`, status: 'published', vlevel: 'L3' });
  const pb = () => svc.preview(owner, B.id, draft({ client_ids: [e1.id], buttons: [{ kind: 'post', label: '문서 보기', ref_id: post.id }] }));
  check('16 공유 링크 없음 → no_token · 링크를 대신 만들지 않음', await code(pb()) === 'post_not_openable' && code.last.extra.reason === 'no_token' && !(await post.reload()).share_token, code.last.extra && code.last.extra.reason);
  await post.update({ share_token: crypto.randomBytes(32).toString('hex') });
  check('16 공유 링크 있음 → 열림', (await pb()).html.includes(`/public/posts/${post.share_token}`));
  await post.update({ security_level: 'internal' });
  check('16 보안등급 → security_blocked', await code(pb()) === 'post_not_openable' && code.last.extra.reason === 'security_blocked', code.last.extra.reason);
  await post.update({ security_level: 'general' });
  const priv = await M.Post.create({ business_id: B.id, author_id: member.id, title: `${TAG} 개인`, status: 'published', vlevel: 'L1', share_token: crypto.randomBytes(32).toString('hex') });
  check('16 못 읽는 개인 문서 → post_forbidden', await code(svc.preview(owner, B.id, draft({ client_ids: [e1.id], buttons: [{ kind: 'post', label: '문서', ref_id: priv.id }] }))) === 'post_forbidden');
  const n16 = (await svc.create(owner, B.id, draft({ client_ids: [e1.id], buttons: [{ kind: 'post', label: '문서 보기', ref_id: post.id }] }))).notice;
  check('16 저장된 버튼에 풀린 주소 없음', !JSON.stringify((await n16.reload()).buttons).includes(post.share_token));
  await post.update({ security_level: 'confidential' }); await drain();
  check('16 만든 뒤 등급 올림 → failed/link_closed · 발송 0', (await rowsOf(n16.id))[0].reason === 'link_closed' && await logsOf([(await rowsOf(n16.id))[0].id]) === 0);

  // ── 버튼: 프로젝트
  const proj = await M.Project.create({ business_id: B.id, name: `${TAG} 프로젝트`, owner_user_id: owner.id, status: 'active' });
  const pj = (o) => svc.preview(owner, B.id, draft({ buttons: [{ kind: 'project', label: '프로젝트 열기', ref_id: proj.id }], ...o }));
  check('17 연결 안 됨 → not_linked', await code(pj({ client_ids: [cAcc.id] })) === 'project_button_recipients' && code.last.extra.not_linked[0] === cAcc.id);
  await M.ProjectClient.create({ project_id: proj.id, client_id: cAcc.id, contact_user_id: cu.id });
  check('17 연결된 고객 → 앱 주소', (await pj({ client_ids: [cAcc.id] })).html.includes(`/projects/p/${proj.id}"`));
  check('17 계정 없는 고객·직접 주소 섞임 → 각 목록', await code(pj({ client_ids: [cAcc.id, e1.id], emails: [addr('dir')] })) === 'project_button_recipients' && code.last.extra.no_account[0] === e1.id && code.last.extra.direct.length === 1, JSON.stringify(code.last.extra));
  await proj.update({ status: 'closed' });
  check('17 닫힌 프로젝트 → project_closed', await code(pj({ client_ids: [cAcc.id] })) === 'project_closed'); await proj.update({ status: 'active' });

  // ── 버튼: 우리 게스트 링크
  const { issueGuestLink } = require('../services/guest_link');
  const conv = await M.Conversation.create({ business_id: B.id, title: `${TAG} 방`, channel_type: 'customer', client_id: e1.id });
  const gl = await issueGuestLink({ businessId: B.id, conversationId: conv.id, createdBy: owner.id });
  const gurl = `${require('../utils/appUrl').appUrl()}/g/${gl.token}`;
  check('18 고객 방 링크 + 2명 → guest_link_personal · 1명은 됨', await code(svc.preview(owner, B.id, draft({ client_ids: pair, buttons: [{ kind: 'url', label: '열기', url: gurl }] }))) === 'guest_link_personal' && await code(url(gurl)) === 'ok');
  const e3 = await mkClient(B2, 'e3');
  check('18 다른 워크스페이스의 링크 → guest_link_invalid', await code(svc.preview(owner, B2.id, draft({ client_ids: [e3.id], buttons: [{ kind: 'url', label: '열기', url: gurl }] }))) === 'guest_link_invalid');
  check('18 없는 링크 → guest_link_invalid', await code(url(gurl.slice(0, -4) + 'zzzz')) === 'guest_link_invalid');

  const pv = await issueGuestLink({ businessId: B.id, projectId: proj.id, createdBy: owner.id, canWrite: false, scope: 'project_view' });
  check('18 프로젝트 보기 전용 링크 + 2명 → 됨', await code(svc.preview(owner, B.id, draft({ client_ids: pair, buttons: [{ kind: 'url', label: '열기', url: `${require('../utils/appUrl').appUrl()}/g/${pv.token}` }] }))) === 'ok');

  // ── 수신 거부 (무인증 HTTP)
  const n19 = (await svc.create(owner, B.id, draft({ client_ids: [e2.id] }))).notice; const r19 = (await rowsOf(n19.id))[0];
  const tok = optout.tokenFor(r19); const O = `/api/notice-optout/${tok}`; const outs = async () => Number((await q('SELECT COUNT(*) n FROM client_notice_optouts WHERE business_id=? AND cleared_at IS NULL', [B.id]))[0].n);
  let g; for (let i = 0; i < 5; i += 1) g = await api(null, 'GET', O);
  check('19 GET 5번 → 거부 0줄(스캐너 대조군) · 응답 세 칸', await outs() === 0 && g.s === 200 && Object.keys(g.j.data).sort().join() === 'email_masked,stopped,workspace_name' && !g.text.includes(r19.email), g.text.slice(0, 120));
  g = await api(null, 'POST', O, { action: 'stop' });
  const cand = await api(tO, 'GET', `${P}/candidates`);
  check('19 [더 받지 않기] → 1줄 · 후보에 opted_out · 만들기 거절', await outs() === 1 && g.j.data.stopped && cand.j.data.clients.find((c) => c.id === e2.id).opted_out && await code(svc.create(owner, B.id, draft({ client_ids: [e2.id] }))) === 'recipient_opted_out');
  await drain(); check('19 대기 중이던 줄 → skipped/opted_out · 발송 0', (await rowsOf(n19.id))[0].reason === 'opted_out' && await logsOf([r19.id]) === 0);
  await api(null, 'POST', O, { action: 'resume' });
  check('19 [다시 받기] → 다시 보낼 수 있음', await outs() === 0 && await code(svc.preview(owner, B.id, draft({ client_ids: [e2.id] }))) === 'ok');
  g = await api(null, 'POST', `${O}/one-click`); check('20 메일 앱 단추(one-click) → 거부됨', g.s === 200 && await outs() === 1);
  // 21 — 다른 메일(설문)은 이 거부를 안 본다
  const list21 = await require('../services/surveyIssue').resolveRecipients(B.id, { clientIds: [e2.id] });
  check('21 거부 뒤에도 설문 받는 사람 정리는 그대로', list21.length === 1);
  await api(null, 'POST', O, { action: 'resume' });
  const flip = tok.slice(0, -1) + (tok.endsWith('0') ? '1' : '0');
  const ghost = optout.tokenFor({ id: 999999999, email_norm: 'a@b.c' });
  const goneRow = await M.ClientNotice.create({ business_id: B2.id, created_by: owner.id, idempotency_key: `chk-${RUN}-gone`, subject: 's', body: 's', buttons: [], status: 'done' });
  const gr = await M.ClientNoticeRecipient.create({ notice_id: goneRow.id, business_id: B2.id, email: addr('g'), email_norm: addr('g'), status: 'sent', queued_at: new Date() });
  await B2.update({ deleted_at: new Date() });
  const nf = []; for (const t of [flip, ghost, optout.tokenFor(gr), 'abc']) nf.push(await api(null, 'GET', `/api/notice-optout/${t}`));
  await B2.update({ deleted_at: null });
  const strip = (x) => { const { request_id: _r, ...rest } = x.j; return `${x.s}${JSON.stringify(rest)}`; };
  check('20 틀린 열쇠·없는 줄·지워진 곳·엉뚱한 글자 → 같은 404', nf.every((x) => x.s === 404 && strip(x) === strip(nf[0])), nf.map((x) => x.s).join());

  // 13 — 응답에 열쇠가 새지 않는다
  const det = await api(tO, 'GET', `${P}/${n16.id}`); const lst = await api(tO, 'GET', P);
  check('13 목록·상세에 거부 열쇠·공유 열쇠 없음', det.s === 200 && lst.s === 200 && lst.j.data.length > 5 && ![det.text, lst.text].some((t) => t.includes(post.share_token) || t.includes('/notice/stop/') || t.includes(tok)));

  // 22 — 실제 머리글: 이 프로세스에서만 발송 문을 열고 전송기를 가로챈다(밖으로 안 나간다)
  const nodemailer = require('nodemailer'); const realCreate = nodemailer.createTransport; const captured = [];
  nodemailer.createTransport = () => ({ sendMail: async (m) => { captured.push(m); return {}; }, verify: async () => true });
  const envKeep = { E: process.env.EMAIL_SENDING_ENABLED, H: process.env.SMTP_HOST, U: process.env.SMTP_USER, P: process.env.SMTP_PASS };
  Object.assign(process.env, { EMAIL_SENDING_ENABLED: 'true', SMTP_HOST: 'capture.invalid', SMTP_USER: 'x', SMTP_PASS: 'x' });
  delete require.cache[require.resolve('../services/emailService')];
  const cap = require('../services/emailService');
  await cap.deliverClientNotice({ to: e1.invite_email, subject: 's', html: '<p>x</p>', replyTo: B.mail_reply_to, businessId: B.id }, optout.oneClickUrl(tok));
  await cap.sendEmail({ to: e1.invite_email, subject: 's', html: '<p>x</p>', template: 'survey_invite', businessId: B.id });
  const noUrl = await cap.deliverClientNotice({ to: e1.invite_email, subject: 's', html: 'x' }, null);
  nodemailer.createTransport = realCreate;
  Object.assign(process.env, { EMAIL_SENDING_ENABLED: envKeep.E }); for (const [k, v] of [['SMTP_HOST', envKeep.H], ['SMTP_USER', envKeep.U], ['SMTP_PASS', envKeep.P]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  const h = captured[0] ? captured[0].headers : {};
  check('22 머리글: 거부 단추 · 자동발송 표식 · 회신 주소', captured.length === 2 && h['List-Unsubscribe'] === `<${optout.oneClickUrl(tok)}>` && h['List-Unsubscribe-Post'] === 'List-Unsubscribe=One-Click' && h['Auto-Submitted'] && h['X-PlanQ-Notice'] === 'client_notice' && captured[0].replyTo === B.mail_reply_to, `가로챈 ${captured.length}통`);
  check('22 다른 메일에는 거부 머리글 없음 · 거부 주소 없으면 안 보냄', captured[1] && !captured[1].headers['List-Unsubscribe'] && noUrl.status === 'failed');

  // ── 홍보·회신·그 밖
  const pr = await svc.preview(owner, B.id, draft({ client_ids: [e1.id], body: '이번 주 30% 할인합니다.' }));
  const plain = await svc.preview(owner, B.id, draft({ client_ids: [e1.id] }));
  check('23 홍보 낱말 감지 · 평범한 글은 아님(대조군)', pr.promo.flag && pr.promo.words.includes('할인') && !plain.promo.flag);
  check('23 확인 없이 보내기 → promo_ack_required', await code(svc.create(owner, B.id, draft({ client_ids: [e1.id], body: '할인 기간이 끝났습니다.' }))) === 'promo_ack_required');
  const h23 = await api(tO, 'POST', P, draft({ client_ids: [e1.id], body: '할인 기간이 끝났습니다.', promo_ack: true }));
  await new Promise((r) => { setTimeout(r, 400); });
  const aud = await q("SELECT new_value v FROM audit_logs WHERE business_id=? AND action='client_notice.send' ORDER BY id DESC LIMIT 1", [B.id]);
  check('23 확인하면 201 · 감사에 낱말 · 주소는 없음', h23.s === 201 && JSON.stringify(aud).includes('할인') && !JSON.stringify(aud).includes(e1.invite_email), h23.text.slice(0, 100));
  await drain();
  check('제목 PlanQ 로 시작 → subject_reserved', await code(svc.preview(owner, B.id, draft({ client_ids: [e1.id], subject: '[PlanQ] 공지' }))) === 'subject_reserved');
  check('제목 중간의 PlanQ 는 통과', (await svc.preview(owner, B.id, draft({ client_ids: [e1.id], subject: '안내: PlanQ 사용 방법' }))).subject === '안내: PlanQ 사용 방법');
  check('버튼 3개 → too_many_buttons · 본문 3001자 → body_too_long', await code(svc.preview(owner, B.id, draft({ client_ids: [e1.id], buttons: [1, 2, 3].map(() => ({ kind: 'url', label: 'x', url: 'https://example.com' })) }))) === 'too_many_buttons' && await code(svc.preview(owner, B.id, draft({ client_ids: [e1.id], body: '가'.repeat(3001) }))) === 'body_too_long');
  await B.update({ mail_reply_to: null }); const bizRow = await svc.loadBusiness(B.id);
  const rt = require('../services/workspaceSender').workspaceSender(bizRow).replyTo;
  check('24 회신 주소 없음 → reply_to_required', !rt && await code(svc.preview(owner, B.id, draft({ client_ids: [e1.id] }))) === 'reply_to_required', String(rt));
  process.env.CLIENT_NOTICE_BLOCKED_WS = `1,${B.id}`; check('차단한 워크스페이스 → notice_blocked', await code(svc.preview(owner, B.id, draft({ client_ids: [e1.id] }))) === 'notice_blocked'); delete process.env.CLIENT_NOTICE_BLOCKED_WS;
}

async function cleanup() {
  const b = made.biz; if (!b.length) return;
  const ids = (await q('SELECT id FROM client_notice_recipients WHERE business_id IN (:b)', { b })).map((x) => x.id);
  if (ids.length) await q("DELETE FROM email_logs WHERE related_entity_type='client_notice_recipient' AND related_entity_id IN (:ids)", { ids });
  const convs = (await q('SELECT id FROM conversations WHERE business_id IN (:b)', { b })).map((x) => x.id);
  const links = await q('SELECT guest_user_id u FROM guest_links WHERE business_id IN (:b)', { b });
  if (convs.length) await q('DELETE FROM conversation_participants WHERE conversation_id IN (:c)', { c: convs });
  const projs = (await q('SELECT id FROM projects WHERE business_id IN (:b)', { b })).map((x) => x.id);
  if (projs.length) await q('DELETE FROM project_clients WHERE project_id IN (:p)', { p: projs });
  for (const t of ['client_notice_recipients', 'client_notice_optouts', 'client_notices', 'email_logs', 'audit_logs', 'guest_links', 'messages', 'conversations', 'posts', 'projects', 'notifications', 'clients', 'business_members']) {
    await q(`DELETE FROM ${t} WHERE business_id IN (:b)`, { b }).catch((e) => { if (t !== 'messages') { console.warn('정리', t, e.message); fail += 1; } });
  }
  await q('DELETE FROM businesses WHERE id IN (:b)', { b });
  const users = [...made.users, ...links.map((l) => l.u)];
  await q('DELETE FROM users WHERE id IN (:u)', { u: users }).catch((e) => { console.warn('정리 users', e.message); fail += 1; });
  // 6번(연속 실패)이 플랫폼 관리자에게 남긴 종 알림
  await q("DELETE FROM notifications WHERE title='[운영] 고객 안내 메일 발송이 멈췄습니다' AND created_at > ?", [new Date(Date.now() - 30 * 60e3)]).catch(() => null);
}

(async () => {
  const hold = await sequelize.transaction();   // 서버 작업자를 세워 두는 잠금(이 연결이 쥔다)
  try {
    const [[l]] = await sequelize.query('SELECT GET_LOCK(?, 20) AS got', { replacements: [worker.LOCK_NAME], transaction: hold });
    if (Number(l.got) !== 1) throw new Error('작업자 잠금을 못 얻음');
    const [w] = await q("SELECT COUNT(*) n FROM client_notice_recipients WHERE status IN ('queued','sending')");
    if (Number(w.n)) throw new Error(`다른 안내 ${w.n}줄이 나가는 중 — 끝난 뒤 다시`);
    await main();
  } catch (e) { console.error(e); fail += 1; }
  try { await cleanup(); } catch (e) { console.error('cleanup', e.message); fail += 1; }
  await sequelize.query('SELECT RELEASE_LOCK(?)', { replacements: [worker.LOCK_NAME], transaction: hold }).catch(() => null);
  await hold.rollback().catch(() => null);
  console.log(`\n고객 안내 메일 검사: 통과 ${pass} · 실패 ${fail}`);
  process.exit(fail ? 1 : 0);
})();
