#!/usr/bin/env node
// 고객에게 나가는 메일 — «누구 이름·답장은 어디로» 와 «안 나갔으면 안 나갔다고 말하는가» (2026-12-28)
//   진짜 라우터를 이 프로세스 안의 작은 서버에 얹고, 메일 전송기만 가짜로 바꿔 끼운다 — 실제 메일은 한 통도 나가지 않는다.
//   가짜 전송기는 주소에 «bad» 가 들어 있으면 실패를 던진다. 발송 꺼짐(개발서버 그대로)도 같은 문으로 잰다.
//   만드는 것: «[확인용 mail]» 워크스페이스 하나 — 끝에 전부 지운다. 사용: node scripts/check-mail-result.js
require('dotenv').config({ quiet: true });
if (process.env.NODE_ENV === 'production') { console.error('개발서버에서만 돈다'); process.exit(2); }

const outbox = [];
const nodemailer = require('nodemailer');
nodemailer.createTransport = () => ({
  sendMail: async (m) => { if (/bad/.test(String(m.to))) throw new Error('550 mailbox unavailable'); outbox.push(m); return { messageId: 'stub' }; },
});
const setSending = (on) => { process.env.EMAIL_SENDING_ENABLED = on ? 'true' : 'false'; };
process.env.SMTP_HOST = 'stub.invalid'; process.env.SMTP_USER = 'stub'; process.env.SMTP_FROM = 'system@stub.invalid';

const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const { sequelize } = require('../config/database');
const M = require('../models');

const RUN = crypto.randomBytes(3).toString('hex');
const TAG = '[확인용 mail]';
const good = (n) => `ok-${n}-${RUN}@planq-check.invalidkr.kr`;
const bad = (n) => `bad-${n}-${RUN}@planq-check.invalidkr.kr`;
let pass = 0; let fail = 0;
const check = (name, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${d !== undefined ? ` — ${typeof d === 'string' ? d : JSON.stringify(d)}` : ''}`); if (ok) pass += 1; else fail += 1; };
const q = (sql, r) => sequelize.query(sql, { replacements: r });

async function main() {
  const app = express(); app.use(express.json());
  app.use('/api/businesses', require('../routes/businesses'));
  app.use('/api/clients', require('../routes/client_invites'));
  app.use('/api/projects', require('../routes/projects'));
  app.use('/api/posts', require('../routes/posts'));
  app.use('/api', require('../routes/signature_remind_all'));
  app.use('/api', require('../routes/signatures'));
  app.use('/api', require('../routes/signature_otp'));
  app.use((e, req, res, next) => { void next; res.status(500).json({ success: false, message: e.message }); });
  const server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const BASE = `http://127.0.0.1:${server.address().port}`;

  const user = await M.User.create({ email: `mail-${RUN}@test.planq.kr`, password_hash: 'x', name: `${TAG} 대표`, status: 'active' });
  const biz = await M.Business.create({ name: `${TAG} 회사`, brand_name: `은하상사 ${RUN}`, slug: `mail-check-${RUN}`, owner_id: user.id, plan: 'pro' });
  await M.BusinessMember.create({ business_id: biz.id, user_id: user.id, role: 'owner' });
  const tok = jwt.sign({ userId: user.id, email: user.email }, process.env.JWT_SECRET, { expiresIn: '15m' });
  const api = async (m, p, b, auth = true) => {
    const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${tok}` } : {}) }, body: b ? JSON.stringify(b) : undefined });
    return { s: r.status, j: await r.json().catch(() => null) };
  };
  const mkPost = (t) => M.Post.create({ business_id: biz.id, title: `${TAG} ${t}`, author_id: user.id, status: 'published', vlevel: 'L2', content_json: JSON.stringify({ type: 'doc', content: [{ type: 'paragraph' }] }) });
  const mkReq = (post, email) => M.SignatureRequest.create({ entity_type: 'post', entity_id: post.id, business_id: biz.id, requester_user_id: user.id, signer_email: email,
    token: crypto.randomBytes(32).toString('hex'), status: 'sent', expires_at: new Date(Date.now() + 864e5) });

  try {
    setSending(true);
    // ① 설정 — 실제로 나가는 값
    let r = await api('GET', `/api/businesses/${biz.id}/mail`);
    check('설정: 이름은 브랜드명 · 회신 없음 · 주소는 발송과 같은 값', r.j?.data?.sender?.from_name === biz.brand_name && r.j.data.sender.reply_to === null && r.j.data.sender.from_email === 'system@stub.invalid' && r.j.data.sender.sending_off === false, r.j?.data?.sender);
    const getKeys = Object.keys(r.j?.data || {}).sort().join();

    // ② 서명·확인 요청 — 회신 주소 없음, 한 명은 실패
    const p1 = await mkPost('요청');
    r = await api('POST', `/api/posts/${p1.id}/signatures`, { kind: 'confirm', signers: [{ email: good(1) }, { email: bad(1) }] });
    check('요청: 나간 수 1 · 못 나간 주소를 돌려준다', r.s === 200 && r.j.data.mail.sent === 1 && r.j.data.mail.failed.join() === bad(1) && !r.j.data.mail.disabled, r.j?.data?.mail || r);
    let m = outbox[outbox.length - 1];
    check('요청 메일: 보낸 사람 = 회사 이름 <PlanQ 주소> · 회신 헤더 없음', m?.from === `"${biz.brand_name}" <system@stub.invalid>` && !m.replyTo, { from: m?.from, replyTo: m?.replyTo });

    // ③ 회신 주소를 넣으면 다음 메일부터 그 주소
    r = await api('PUT', `/api/businesses/${biz.id}/mail`, { mail_reply_to: good('reply') });
    check('회신 주소 저장: 응답이 GET 과 같은 모양 · sender 갱신', r.j?.data?.sender?.reply_to === good('reply') && Object.keys(r.j.data).sort().join() === getKeys, r.j?.data?.sender);

    // ④ 재알림 한 건
    const p2 = await mkPost('재알림');
    const okReq = await mkReq(p2, good(2)); const badReq = await mkReq(p2, bad(2));
    r = await api('POST', `/api/signatures/${okReq.id}/reminder`);
    m = outbox[outbox.length - 1];
    check('재알림: 나감 · 회신 주소가 실린다', r.j?.data?.sent === true && r.j.data.reminder_count === 1 && m.replyTo === good('reply'), { ...r.j?.data, replyTo: m?.replyTo });
    r = await api('POST', `/api/signatures/${badReq.id}/reminder`); await badReq.reload();
    check('재알림 실패: sent=false · 주소 · «알림» 으로 세지 않는다', r.j?.data?.sent === false && r.j.data.mail.failed.join() === bad(2) && badReq.reminder_count === 0 && !badReq.last_reminder_at, r.j?.data);

    // ⑤ 일괄 재알림 — 방금 알린 사람은 빠지고, 실패한 사람은 다시 대상
    const more = await mkReq(p2, good(3));
    r = await api('POST', `/api/posts/${p2.id}/signatures/remind-all`); await more.reload(); await badReq.reload();
    check('일괄: 나간 수 1 · 실패 1 · 24시간 1', r.j?.data?.sent === 1 && r.j.data.mail.failed.join() === bad(2) && r.j.data.skipped_recent === 1 && more.reminder_count === 1 && !badReq.last_reminder_at, r.j?.data);

    // ⑥ 서명 인증번호
    r = await api('POST', `/api/sign/${okReq.token}/otp`, {}, false);
    check('인증번호: 나가면 200', r.s === 200 && r.j.data.sent === true, r.s);
    r = await api('POST', `/api/sign/${badReq.token}/otp`, {}, false);
    check('인증번호: 못 나가면 502', r.s === 502 && r.j.message === 'otp_send_failed', { s: r.s, m: r.j?.message });

    // ⑦ 초대 재발송
    const mkClient = (e) => M.Client.create({ business_id: biz.id, display_name: `${TAG} 고객`, invite_email: e, status: 'invited', invited_at: new Date() });
    const c1 = await mkClient(good(4)); const c2 = await mkClient(bad(4));
    r = await api('POST', `/api/clients/${biz.id}/${c1.id}/resend-invite`); const r2 = await api('POST', `/api/clients/${biz.id}/${c2.id}/resend-invite`);
    check('고객 초대 재발송: 나가면 200 · 못 나가면 502', r.s === 200 && r2.s === 502 && r2.j.message === 'email_send_failed', [r.s, r2.s]);
    await c1.reload(); await c2.reload();
    check('고객 초대 재발송 횟수: 나간 것만 센다', c1.reinvite_count === 1 && !c2.reinvite_count, [c1.reinvite_count, c2.reinvite_count]);
    const proj = await M.Project.create({ business_id: biz.id, name: `${TAG} 프로젝트`, owner_user_id: user.id, created_by: user.id });
    await M.ProjectMember.create({ project_id: proj.id, user_id: user.id, role: 'PM' }).catch(() => null);
    const mkPc = (e) => M.ProjectClient.create({ project_id: proj.id, contact_name: '고객', contact_email: e, invite_token: crypto.randomBytes(16).toString('hex'), invited_by: user.id });
    const pc1 = await mkPc(good(5)); const pc2 = await mkPc(bad(5));
    const a = await api('POST', `/api/projects/${proj.id}/clients/${pc1.id}/resend-invite`); const b = await api('POST', `/api/projects/${proj.id}/clients/${pc2.id}/resend-invite`);
    check('프로젝트 고객 재발송: 나가면 200 · 못 나가면 502', a.s === 200 && b.s === 502, [a.s, a.j?.message, b.s, b.j?.message]);

    // ⑧ 문서 공유
    r = await api('POST', `/api/posts/${p1.id}/share/email`, { to: [good(6), bad(6)] });
    check('문서 공유: 주소별 결과 · 발송 켜짐', r.j?.data?.results?.map((x) => x.sent).join() === 'true,false' && r.j.data.mail_disabled === false, r.j?.data?.results || r);

    // ⑨ 공개 문의 접수 확인 — 회신 주소 먼저, 비어 있으면 회사 대표 메일(예전 동작)
    const ack = async (n) => {
      await biz.reload();
      const res = await require('../services/workspaceInquiry').submit({ business: biz, via: 'public_page', ip: '127.0.0.1', locale: 'ko', ioApp: null,
        input: { name: '손님', email: good(n), message: `문의드립니다 ${RUN} ${n} 자세한 내용은 답장 부탁드려요`, consent: true, elapsed_ms: 60000 } });
      return { res, mail: outbox.filter((x) => x.to === good(n)).pop() };
    };
    await biz.update({ email: good('company') });
    const a1 = await ack(8);
    await api('PUT', `/api/businesses/${biz.id}/mail`, { mail_reply_to: null });
    const a2 = await ack(9);
    check('문의 접수 확인: 회신 주소 우선 · 비면 회사 대표 메일', a1.mail?.replyTo === good('reply') && a2.mail?.replyTo === good('company'), [a1.mail?.replyTo, a2.mail?.replyTo, a1.res]);

    // ⑩ 발송 꺼짐(개발서버) — 실패가 아니라 «꺼짐»
    setSending(false); const before = outbox.length;
    const p3 = await mkPost('꺼짐');
    r = await api('POST', `/api/posts/${p3.id}/signatures`, { kind: 'confirm', signers: [{ email: good(7) }] });
    check('발송 꺼짐: 나간 수 0 · disabled · 실패로 세지 않는다', r.j?.data?.mail?.sent === 0 && r.j.data.mail.disabled === true && r.j.data.mail.failed.length === 0, r.j?.data?.mail);
    r = await api('POST', `/api/sign/${more.token}/otp`, {}, false);
    check('발송 꺼짐: 인증번호는 200(개발에서 서명 시험이 막히지 않는다)', r.s === 200, r.s);
    r = await api('GET', `/api/businesses/${biz.id}/mail`);
    check('발송 꺼짐: 설정이 꺼짐을 말한다 · 전송기에 닿은 메일 0', r.j?.data?.sender?.sending_off === true && outbox.length === before, outbox.length - before);
  } finally {
    await new Promise((r) => setTimeout(r, 800));   // 늦게 쓰는 감사·알림이 지운 뒤에 남지 않게
    await q('DELETE FROM signature_requests WHERE business_id=?', [biz.id]);
    const { deleted, left } = await wipe(biz.id, user.id);
    check('뒷정리 — 시험 워크스페이스·사용자 0', left === 0, { deleted, left });
    server.close();
  }
}
/** 이 검사가 만든 워크스페이스 한 곳만 지운다 — business_id 가 걸린 표를 돌며 비운다. */
async function wipe(bizId, userId) {
  const [cols] = await q("SELECT TABLE_NAME t FROM information_schema.COLUMNS c JOIN information_schema.TABLES s USING (TABLE_SCHEMA, TABLE_NAME) WHERE c.TABLE_SCHEMA=DATABASE() AND c.COLUMN_NAME='business_id' AND s.TABLE_TYPE='BASE TABLE'");
  let deleted = 0;
  await q('DELETE pc FROM project_clients pc JOIN projects p ON p.id=pc.project_id WHERE p.business_id=?', [bizId]);
  await q('DELETE pm FROM project_members pm JOIN projects p ON p.id=pm.project_id WHERE p.business_id=?', [bizId]);
  for (let round = 0; round < 3; round += 1) {
    for (const { t } of cols) { try { const [r] = await q(`DELETE FROM \`${t}\` WHERE business_id=?`, [bizId]); deleted += r.affectedRows || 0; } catch { /* 물린 행 — 다음 바퀴 */ } }
  }
  await q('UPDATE users SET active_business_id=NULL WHERE id=?', [userId]);
  await q('DELETE FROM businesses WHERE id=?', [bizId]).catch((e) => console.warn('businesses', e.message));
  await q('DELETE FROM users WHERE id=?', [userId]).catch((e) => console.warn('users', e.message));
  const [[a]] = await q('SELECT (SELECT COUNT(*) FROM businesses WHERE id=?) + (SELECT COUNT(*) FROM users WHERE id=?) n', [bizId, userId]);
  return { deleted, left: Number(a.n) };
}
main().catch((e) => { console.error(e); fail += 1; }).finally(() => { console.log(`\n합계 PASS ${pass} · FAIL ${fail}`); process.exit(fail ? 1 : 0); });
