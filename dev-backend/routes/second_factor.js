// routes/second_factor.js — 로그인의 두 번째 확인과 계정 되찾기: 로그인 전이라 무인증 (docs/ACCOUNT_SECURITY_DESIGN.md 3절 · /api/auth 아래)
//
//   열쇠 = 1차를 통과한 표식(token) + 그 표식을 받은 브라우저의 pq_dev 쿠키. 표식은 주소가 아니라 **본문** 으로만 받는다(기록에 남지 않게).
//   POST /second-factor/info · /passkey · /verify                         무엇으로 확인하나 · 패스키 요청 번호 · 확인 → 로그인
//   POST /second-factor/recovery · /recovery/code · /recovery/check · /recovery/start · /recovery/release   되찾기
//   POST /passkey/login/options · /passkey/login                           패스키로 로그인(1차와 두 번째를 한 번에)
'use strict';
const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const { User } = require('../models');
const { successResponse } = require('../middleware/errorHandler');
const second = require('../services/secondFactor');
const passkey = require('../services/passkey');
const recovery = require('../services/accountRecovery');
const loginDevice = require('../services/loginDevice');

const gate = (max, min = 15) => rateLimit({ windowMs: min * 60 * 1000, max, standardHeaders: true, legacyHeaders: false, message: { success: false, message: 'too_many_requests', code: 'too_many_requests' } });
const limRead = gate(120); const limTry = gate(60); const limMail = gate(20);
const noStore = (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); };
const no = (res, r) => res.status(r.status || 400).json({ success: false, message: r.code, code: r.code });
const gone = (res) => no(res, { status: 401, code: 'second_factor_expired' });
const tokenOf = (req) => (req.body && typeof req.body.token === 'string' ? req.body.token : '');
async function loggedIn(res, r) {
  const user = await require('./auth').helpers.getUserWithBusiness(r.user.id);
  return successResponse(res, { token: r.token, user, next: r.next || null }, 'Login successful');
}
const run = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };

// audit-exempt: 읽기(표식을 본문으로 받으려고 POST)
router.post('/second-factor/info', noStore, limRead, run(async (req, res) => {
  const r = await second.info(req, tokenOf(req));
  return r ? successResponse(res, r) : gone(res);
}));
// audit-exempt: 패스키 요청 번호만
router.post('/second-factor/passkey', noStore, limRead, run(async (req, res) => {
  const r = await second.passkeyOptions(req, tokenOf(req));
  return r.ok ? successResponse(res, { options: r.options }) : no(res, r);
}));
// audit-exempt: 성공은 loginSession(auth.login) · 실패는 services/secondFactor(auth.second_factor_failed) 가 남긴다
router.post('/second-factor/verify', noStore, limTry, run(async (req, res) => {
  const { method, code, response, trust } = req.body || {};
  const r = await second.complete(req, res, { token: tokenOf(req), method, code, response, trust: trust === true });
  return r.ok ? loggedIn(res, r) : no(res, r);
}));

// ─── 계정 되찾기 ───
// audit-exempt: 읽기
router.post('/second-factor/recovery', noStore, limRead, run(async (req, res) => {
  const r = await recovery.view(req, tokenOf(req));
  return r ? successResponse(res, r) : gone(res);
}));
// audit-exempt: 코드 메일만(email_logs) — 시작·풀기가 감사를 남긴다
router.post('/second-factor/recovery/code', noStore, limMail, run(async (req, res) => {
  const r = await recovery.sendCode(req, tokenOf(req), String(req.body.which || ''), req.body.backup_id);
  return r.ok ? successResponse(res, { sent: true, ttl_minutes: 10 }) : no(res, r);
}));
// audit-exempt: 표식에 «증명함» 만 적는다
router.post('/second-factor/recovery/check', noStore, limTry, run(async (req, res) => {
  const r = await recovery.checkCode(req, tokenOf(req), String(req.body.which || ''), req.body.code);
  return r.ok ? successResponse(res, { ok: true }) : no(res, r);
}));
// audit-exempt: services/accountRecovery 가 security.recovery_start 를 남긴다
router.post('/second-factor/recovery/start', noStore, limTry, run(async (req, res) => {
  const r = await recovery.start(req, tokenOf(req), { viaBackup: req.body.via === 'backup_email' });
  return r.ok ? successResponse(res, await recovery.view(req, tokenOf(req))) : no(res, r);
}));
// audit-exempt: services/accountRecovery 가 security.recovery_done 을 남긴다
router.post('/second-factor/recovery/release', noStore, limTry, run(async (req, res) => {
  const r = await recovery.release(req, res, tokenOf(req), req.body.trust === true);
  return r.ok ? loggedIn(res, r) : no(res, r);
}));

// ─── 패스키로 로그인 ───
const sha = (s) => require('crypto').createHash('sha256').update(String(s)).digest('hex');
// audit-exempt: 요청 번호만 — 계정 유무를 알리지 않는다
router.post('/passkey/login/options', noStore, limRead, run(async (req, res) => {
  const r = await passkey.authOptions({ purpose: 'login', browser: sha(loginDevice.ensureBrowserId(req, res)) });
  return successResponse(res, { options: r.options });
}));
// audit-exempt: loginSession 이 auth.login 을 남긴다
router.post('/passkey/login', noStore, limTry, run(async (req, res) => {
  const bid = loginDevice.readBrowserId(req);
  const r = bid ? await passkey.verify((req.body || {}).response, { purpose: 'login', browser: sha(bid) }) : { ok: false };
  const user = r.ok ? await User.findByPk(r.userId) : null;
  if (!user || user.is_ai || user.is_guest || user.status !== 'active') return no(res, { status: 401, code: 'passkey_invalid' });
  const token = await require('../services/loginSession').openSession(req, res, user, { method: 'passkey', remember: req.body.remember !== false, proof: second.mint(user.id, 'passkey'), second: 'passkey' });
  return loggedIn(res, { user, token });
}));

module.exports = router;
