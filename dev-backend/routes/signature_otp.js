// routes/signature_otp.js — 서명·확인 링크의 **인증번호 문** (무인증, 토큰 범위 한정)
//
// signatures.js 에서 분리(2026-12-10 «본문도 인증번호 뒤에» · god-file 래칫). 같은 base(/api).
//   POST /sign/:token/otp     — 받는 사람 메일로 6자리 번호
//   POST /sign/:token/verify  — 번호 확인 → (열린 요청) otp_verified_at + 잠금 대상이면 열람 열쇠 / (끝난 요청) 열쇠만
//   POST /sign/:token/dl-key  — 열람 열쇠를 가진 화면이 별첨·PDF 를 <a href> 로 열 때 쓰는 5분 표(?dl=)
// 판정은 services/signViewKey 한 곳(requiresViewOtp · gate). 설계 docs/SIGN_VIEW_OTP_DESIGN.md (Fable 설계 FIX 반영).
const express = require('express');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = require('express-rate-limit');
const router = express.Router();
// 지운 워크스페이스의 서명 링크는 닫힌다(공개 라우터 규칙 — signature_public 과 같은 줄)
router.param('token', (req, res, next, token) => {
  const M = require('../models');
  return require('../services/shareOpenable').workspaceAliveParam([[M.SignatureRequest, 'token']])(req, res, next, token);
});
const { Post } = require('../models');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { createAuditLog } = require('../middleware/audit');
const { sendSignatureOtpEmail, mailSendingOff } = require('../services/emailService');
const { loadByToken, assertKind, isExpiredNow } = require('../services/signatureCore');
const signViewKey = require('../services/signViewKey');

const OTP_TTL_MIN = 5;
const OTP_LOCK_MIN = 60;
const OTP_MAX_ATTEMPTS = 5;
// ★ Math.random() 금지 — V8 은 xorshift128+ 라 같은 프로세스에서 몇 개만 관측하면
//   내부 상태가 복원되고 **이후 OTP 가 예측된다.** 이 OTP 는 "링크 소지자" 와 "메일 주소 소유자" 를
//   묶는 유일한 결합자다(법적 효력 있는 서명·이메일 소유 증명). CSPRNG 로 뽑는다.
function genOtp() { return String(crypto.randomInt(100000, 1000000)); }
function sha256(text) { return crypto.createHash('sha256').update(String(text)).digest('hex'); }

const otpSendLimiter = rateLimit({
  windowMs: 60_000, max: 3, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => `${req.params.token || ''}:${ipKeyGenerator(req.ip)}`,
  message: { success: false, message: 'rate_limit_otp_send' },
});
const otpVerifyLimiter = rateLimit({
  windowMs: 5 * 60_000, max: 10, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => `${req.params.token || ''}:${ipKeyGenerator(req.ip)}`,
  message: { success: false, message: 'rate_limit_otp_verify' },
});
const dlLimiter = rateLimit({
  windowMs: 60_000, max: 30, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => `signdl:${String(req.params.token || '').slice(0, 16)}:${ipKeyGenerator(req.ip)}`,
  message: { success: false, message: 'rate_limit' },
});

// 열린 요청 — 서명·거절·확인을 할 수 있는 상태. 확인 요청은 의견만 남긴(commented) 뒤에도 열려 있다.
function isOpenForAction(sr) {
  if (sr.status === 'sent' || sr.status === 'viewed') return true;
  return (sr.kind || 'sign') === 'confirm' && sr.status === 'commented' && !sr.confirmed_at;
}
// 인증번호를 받을 수 있는가 (Fable F6):
//   서명 요청의 열린 상태(sent·viewed) — 지금과 같다.
//   잠금 대상 행만 추가로: 확인 요청의 열린 상태 + 끝난 상태(signed·rejected·confirmed·commented)의 «다시 보기».
//   canceled·superseded·expired·pending 은 어느 쪽도 아니다(닫힌 토큰이 인증으로 되살아나지 않게 — 2026-10-22 R1).
function otpStateOk(sr, locked) {
  const done = signViewKey.DONE_STATES.includes(sr.status);
  if (!done && isExpiredNow(sr)) return false;
  if ((sr.kind || 'sign') === 'sign' && (sr.status === 'sent' || sr.status === 'viewed')) return true;
  if (!locked) return false;
  return isOpenForAction(sr) || done;
}

// audit-exempt: 무인증 서명 절차 — 증거는 signature_requests(otp_sent_at·otp_attempts·otp_locked_until)가 남긴다
router.post('/sign/:token/otp', otpSendLimiter, async (req, res, next) => {
  try {
    const sr = await loadByToken(req.params.token);
    if (!sr) return errorResponse(res, 'not_found', 404);
    if (sr.party === 'us') return errorResponse(res, 'invalid_state', 400);   // 보내는 쪽은 로그인이 본인 확인
    const locked = await signViewKey.requiresViewOtp(sr);
    // #239 — 역방향 가드: 확인 요청(confirm)은 OTP 경로를 타지 않는다. 예외 = 잠금 대상(열람 인증).
    if (!locked && !assertKind(sr, 'sign', res)) return;
    if (!otpStateOk(sr, locked)) return errorResponse(res, 'invalid_state', 400);
    if (sr.otp_locked_until && sr.otp_locked_until > new Date()) {
      return errorResponse(res, 'locked', 423);
    }
    const code = genOtp();
    const codeHash = sha256(code);
    const ttl = new Date(Date.now() + OTP_TTL_MIN * 60_000);
    // ★ 다시 보내기로 틀린 횟수를 지우지 않는다 — «재발송 → 4번 시도» 를 반복하면 잠금에 영영 닿지 않았다
    //   (2026-10-09 보안점검). 틀린 횟수는 잠금이 **끝난 뒤** 처음 보낼 때만 0 으로 돌린다.
    const lockOver = !!(sr.otp_locked_until && sr.otp_locked_until <= new Date());
    await sr.update({
      otp_code_hash: codeHash, otp_sent_at: new Date(), otp_expires_at: ttl,
      otp_attempts: lockOver ? 0 : (sr.otp_attempts || 0),
      ...(lockOver ? { otp_locked_until: null } : {}),
    });
    const post = await Post.findByPk(sr.entity_id);
    // 발송 실패를 삼키고 sent:true 반환하면 사용자는 오지 않는 코드를 무한정 기다린다(거짓 전송).
    //   운영(SMTP 有)에서 실패 시 502 로 알려 재시도/문의 유도. dev(SMTP 無)는 콘솔 코드로 대체.
    const { fromName: otpFrom, replyTo: otpReply } = await require('../services/workspaceSender').loadWorkspaceSender(sr.business_id);
    const otpSent = await sendSignatureOtpEmail({ to: sr.signer_email, docTitle: post?.title || '문서', code, fromName: otpFrom, replyTo: otpReply, businessId: sr.business_id })
      .then((ok) => ok === true).catch((e) => { console.error('[sig-otp] send failed:', e?.message); return false; });
    if (!process.env.SMTP_HOST) console.log(`[DEV-OTP] token=${sr.token.slice(0,8)}.. code=${code} email=${sr.signer_email}`);
    // 실패는 던지지 않고 false 로 온다 — 옛 `.then(() => true)` 는 실패도 «보냄» 으로 답했다(2026-12-28). 발송을 끈 서버(개발)는 실패가 아니다.
    if (!otpSent && !mailSendingOff()) return errorResponse(res, 'otp_send_failed', 502);
    return successResponse(res, { sent: true, expires_at: ttl });
  } catch (err) { next(err); }
});

// body: { code: '123456' }
// audit-exempt: 무인증 서명 절차 — 증거는 signature_requests(otp_verified_at·otp_attempts·otp_locked_until)가 남긴다 · 잠금 대상의 열람은 signature.view_unlocked
router.post('/sign/:token/verify', otpVerifyLimiter, async (req, res, next) => {
  try {
    const code = String(req.body?.code || '').trim();
    if (!/^\d{6}$/.test(code)) return errorResponse(res, 'invalid_code_format', 400);
    const sr = await loadByToken(req.params.token);
    if (!sr) return errorResponse(res, 'not_found', 404);
    if (sr.party === 'us') return errorResponse(res, 'invalid_state', 400);
    const locked = await signViewKey.requiresViewOtp(sr);
    if (!locked && !assertKind(sr, 'sign', res)) return;
    if (!otpStateOk(sr, locked)) return errorResponse(res, 'invalid_state', 400);
    if (sr.otp_locked_until && sr.otp_locked_until > new Date()) return errorResponse(res, 'locked', 423);
    if (!sr.otp_code_hash || !sr.otp_expires_at || sr.otp_expires_at < new Date()) {
      return errorResponse(res, 'otp_expired', 410);
    }
    const expectedHash = sha256(code);
    if (expectedHash !== sr.otp_code_hash) {
      const attempts = sr.otp_attempts + 1;
      const update = { otp_attempts: attempts };
      if (attempts >= OTP_MAX_ATTEMPTS) {
        update.otp_locked_until = new Date(Date.now() + OTP_LOCK_MIN * 60_000);
        update.otp_code_hash = null; update.otp_expires_at = null;
      }
      await sr.update(update);
      return errorResponse(res, attempts >= OTP_MAX_ATTEMPTS ? 'locked' : 'invalid_code', attempts >= OTP_MAX_ATTEMPTS ? 423 : 400);
    }
    // 다시 보기(끝난 요청)는 otp_verified_at·상태를 건드리지 않는다(F6). 쓴 번호는 지운다 — 같은 번호로 열쇠를 또 받지 못하게.
    const reviewOnly = !isOpenForAction(sr);
    await sr.update(reviewOnly
      ? { otp_attempts: 0, otp_code_hash: null, otp_expires_at: null }
      : { otp_verified_at: new Date(), otp_attempts: 0, otp_code_hash: null, otp_expires_at: null });
    // 잠기지 않은 서명 요청도 열쇠를 준다 — 서명·거절은 이 열쇠를 가진 접속만(signViewKey.signingProof)
    if (!locked) return successResponse(res, { verified: true, ...signViewKey.issue(sr) });
    await signViewKey.recordUnlock(sr, req, 'otp');
    createAuditLog({
      userId: null, businessId: sr.business_id, action: 'signature.view_unlocked',
      targetType: 'SignatureRequest', targetId: sr.id,
      metadata: { signer: sr.signer_email, ip: req.ip || null, review_only: reviewOnly },
    });
    return successResponse(res, { verified: true, ...signViewKey.issue(sr) });
  } catch (err) { next(err); }
});

// body: { what: 'att:<fileId>' | 'pdf' } · 헤더 X-Sign-View(또는 로그인한 우리 쪽 본인) 필요.
// 새 무인증 문이지만 열람 열쇠가 있어야 답한다 — 표면이 넓어지지 않는다(Fable F4). 표는 5분·그 용도에서만.
// audit-exempt: 내려받기 표 발급만 — 실제 열람은 별첨(attachments_viewed)·PDF 라우트가 남긴다
router.post('/sign/:token/dl-key', dlLimiter, require('../middleware/auth').optionalAuth, async (req, res, next) => {
  try {
    const what = String(req.body?.what || '');
    if (!/^(att:\d{1,12}|pdf)$/.test(what)) return errorResponse(res, 'invalid_request', 400);
    const sr = await loadByToken(req.params.token);
    if (!sr) return errorResponse(res, 'not_found', 404);
    if (['canceled', 'superseded'].includes(sr.status)) return errorResponse(res, sr.status, 410);
    if (!signViewKey.DONE_STATES.includes(sr.status) && isExpiredNow(sr)) return errorResponse(res, 'expired', 410);
    if (!(await signViewKey.gate(sr, req))) return errorResponse(res, 'view_locked', 403);
    return successResponse(res, { dl: signViewKey.issueDl(sr, what) });
  } catch (err) { next(err); }
});

module.exports = router;
