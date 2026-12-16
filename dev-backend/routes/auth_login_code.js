// routes/auth_login_code.js — 이메일 6자리 코드 로그인 (2026-12-16 · docs/EMAIL_CODE_LOGIN_DESIGN.md)
//   POST /api/auth/login-code/request {email}            → 늘 같은 200 { challenge, ttl_minutes } (가입 여부 비노출)
//   POST /api/auth/login-code/verify  {challenge, code}  → 성공이면 비번 로그인과 같은 세션 · 실패는 한 가지 401
// 판정은 services/loginCode 한 곳. 세션 발급은 routes/auth.issueLoginSession(쿠키·기기 계정 묶음·감사 한 벌).
// 한도는 middleware/security.js (IP·이메일). auth.js 는 god-file 이라 여기 따로 둔다.
const express = require('express');
const router = express.Router();
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const loginCode = require('../services/loginCode');
const authAudit = require('../services/authAudit');

// audit-exempt: 무인증 코드 요청 — 행은 login_codes(있는 계정만)·메일은 email_logs 가 남긴다. 없는 이메일은 아무것도 쓰지 않는다(열거 흔적 방지).
router.post('/login-code/request', async (req, res, next) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email : '';
    if (!email.trim()) return errorResponse(res, 'email_required', 400);
    const { challenge, ttlMinutes, job } = loginCode.prepareRequest({
      email, ip: req.ip, lang: req.body?.lang,
    });
    // ★ 먼저 답하고 그 뒤에 DB·메일 — 있는 계정만 일을 더 하므로 시간으로 가입 여부를 읽지 못하게(Fable FIX 3).
    successResponse(res, { challenge, ttl_minutes: ttlMinutes });
    setImmediate(() => { job().catch((e) => console.warn('[login-code] request job failed:', e.message)); });
  } catch (err) { next(err); }
});

router.post('/login-code/verify', async (req, res, next) => {
  try {
    const r = await loginCode.verify({ challenge: req.body?.challenge, code: req.body?.code });
    if (!r.ok) {
      // 있는 계정이면 감사에 사유를 남긴다(응답은 하나 — Fable FIX 3)
      if (r.user && r.why !== 'shape') {
        authAudit.signInFail(req, r.user, `login_code_${r.why}`, { clientKind: require('./auth').helpers.resolveClientKind(req) });
      }
      return errorResponse(res, 'login_code_invalid', 401, 'login_code_invalid');
    }
    // 이메일 인증 전 계정을 처음 증명 — 그 전 세션·비밀번호를 끊고 나서 새 세션(Fable FIX 4)
    await loginCode.claimUnverifiedAccount(req, r.user);
    const { issueLoginSession } = require('./auth').helpers;
    const { accessToken, userData } = await issueLoginSession(req, res, r.user, { method: 'email_code' });
    return successResponse(res, { token: accessToken, user: userData }, 'Login successful');
  } catch (err) { next(err); }
});

module.exports = router;
