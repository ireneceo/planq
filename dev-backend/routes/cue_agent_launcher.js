// Cue 연결 프로그램 API (docs/cue-agent/STAGE5_DESIGN.md §2-5)
//
//   마운트 /api/cue-agent (server.js — routes/cue_agent 보다 먼저, env CUE_AGENT_ENABLED 가 없으면 싣지 않는다).
//   두 종류의 문:
//     사람(브라우저 로그인) — /:businessId/launcher/…  : 코드 발급·확인·거절·끊기·목록·[지금 PC 에서 시작]
//     프로그램(열쇠 pqcl_)  — /launcher/…              : 짝짓기(코드)·기다리기·결과·멈추기
//   ★ 프로그램 열쇠로는 PlanQ 데이터를 한 줄도 읽지 못한다 — 답에는 순번·상태·이유 이름만.
//   ★ 짝짓기 실패는 전부 같은 본문(코드가 있었는지·만료됐는지 알려 주지 않는다).
'use strict';
const express = require('express');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../utils/response');
const flag = require('../services/cueAgentFlag');
const launchers = require('../services/cueAgent/launchers');
const { logAudit } = require('../services/auditService');

function staffOnly(req, res, next) {
  const s = req.scope || {};
  if (s.isOwner || s.isAdmin || s.isMember) return next();
  return errorResponse(res, 'cue_agent_staff_only', 403);
}
function noImpersonation(req, res, next) {
  if (req.user && req.user.impersonator) return errorResponse(res, 'cue_agent_impersonation', 403);
  return next();
}
const gate = [flag.assertOn('businessId'), authenticateToken, checkBusinessAccess, staffOnly];
const actGate = [...gate, noImpersonation];

// ─── 프로그램 쪽 문 ───
//   꺼져 있으면(허용 목록 0) 404 — 사람 쪽 문과 같은 모양
function envGate(req, res, next) {
  if (!flag.envOn() || !flag.workspaceIds().size) return next('router');   // 없는 주소와 같은 404(기능이 있다는 것을 드러내지 않는다)
  return next();
}

// 짝짓기 시도 한도 — IP 10분 5회 + 전체 실패 1분 30회(넘으면 5분 닫고 플랫폼 관리자에게 6시간 1번)
const pairIpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, max: 5, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => `cue-pair-${ipKeyGenerator(req.ip)}`,
  handler: (req, res) => res.status(429).json({ success: false, message: 'pair_rate_limited', code: 'pair_rate_limited' }),
});
const pairGlobal = { fails: [], closedUntil: 0, alertedAt: 0 };
function pairClosed() { return Date.now() < pairGlobal.closedUntil; }
function notePairFail() {
  const now = Date.now();
  pairGlobal.fails = pairGlobal.fails.filter((t) => now - t < 60 * 1000);
  pairGlobal.fails.push(now);
  if (pairGlobal.fails.length >= 30) {
    pairGlobal.closedUntil = now + 5 * 60 * 1000;
    pairGlobal.fails = [];
    if (now - pairGlobal.alertedAt > 6 * 60 * 60 * 1000) {
      pairGlobal.alertedAt = now;
      // 종(앱 안 알림)만 — 무인증 요청이 메일을 일으키지 않게(설계 §2-2 ② · Fable 12-20 비차단 1)
      (async () => {
        const { User } = require('../models');
        const admins = await User.findAll({ where: { platform_role: 'platform_admin', status: 'active' }, attributes: ['id'] });
        const { notify } = require('./notifications');   // notifylang-exempt: 플랫폼 관리자(우리 운영자)에게만 — 한국어로 둔다
        await Promise.all(admins.map((a) => notify({
          userId: a.id, businessId: null, eventKind: 'system', title: '[운영] Cue 연결 프로그램 짝짓기 실패 급증 — 5분 닫음',
          body: '1분 안에 짝짓기 실패 30번. 코드 맞히기 시도일 수 있습니다.', link: '/admin', skipChannels: ['email', 'push'],
        }).catch(() => null)));
      })().catch((e) => console.warn('[cue-pair alert]', e.message));
    }
  }
}
const PAIR_FAIL = { success: false, message: 'pair_failed', code: 'pair_failed' };

// 열쇠 읽기 — Authorization: Bearer pqcl_… 만(주소·쿼리로 받지 않는다)
async function launcherAuth(req, res, next) {
  try {
    const m = String(req.headers.authorization || '').match(/^Bearer\s+(\S+)$/i);
    const row = m ? await launchers.fromToken(m[1]) : null;
    if (!row) return res.status(401).json({ success: false, message: 'launcher_unauthorized', code: 'launcher_unauthorized' });
    req.launcher = row;
    // 확인 전(pending) 열쇠는 기다리기·결과·멈추기를 못 한다 — PlanQ 화면에서 [맞아요] 를 기다린다는 뜻만 돌려준다(§2-2 ③)
    if (row.state !== 'confirmed' && !req.path.endsWith('/unpair')) {
      return res.status(403).json({ success: false, message: 'launcher_pending', code: 'launcher_pending', confirm_expires_at: row.pair_expires_at, retry_after: 5 });
    }
    return next();
  } catch (e) { return next(e); }
}

// 열쇠 하나당 호출 한도(분당) — 기다리기는 길게 붙잡으므로 짧은 재시도 폭주만 막는다
const perLauncher = (name, max) => rateLimit({
  windowMs: 60 * 1000, max, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => `cue-l-${name}-${req.launcher ? req.launcher.id : ipKeyGenerator(req.ip)}`,
  handler: (req, res) => res.status(429).json({ success: false, message: 'launcher_rate_limited', code: 'launcher_rate_limited', retry_after: 30 }),
});

router.post('/launcher/pair', envGate, pairIpLimiter, async (req, res, next) => {
  try {
    if (pairClosed()) return res.status(429).json({ success: false, message: 'pair_rate_limited', code: 'pair_rate_limited' });
    const b = req.body || {};
    const out = await launchers.exchangeCode({ code: b.code, platform: b.platform, appVersion: b.app_version, label: b.label });
    if (!out) { notePairFail(); return res.status(400).json(PAIR_FAIL); }
    logAudit(req, { action: 'agent.cue_launcher_pair', targetType: 'cue_agent_launcher', targetId: null, businessId: out.business_id, userId: null, newValue: { public_id: out.public_id, platform: b.platform || null } });
    res.set('Cache-Control', 'no-store');
    return successResponse(res, { token: out.token, public_id: out.public_id, state: 'pending' });
  } catch (err) { next(err); }
});

router.get('/launcher/wait', envGate, launcherAuth, perLauncher('wait', 30), async (req, res, next) => {
  try {
    const q = req.query || {};
    let closed = null;
    res.on('close', () => { if (closed) closed(); });
    const out = await launchers.wait(req.launcher, { state: q.state, ack: q.ack, stopAck: q.stop_ack }, { onClose: (fn) => { closed = fn; } });
    if (res.headersSent || res.writableEnded) return undefined;
    res.set('Cache-Control', 'no-store');
    return successResponse(res, out);
  } catch (err) { next(err); }
});

// audit-exempt: 결과 분류 한 줄을 그 행에 적는 PC 신호(분당 20) — 3번 잇달아 실패하면 종으로 알린다. 감사로 쌓을 사건이 아니다
router.post('/launcher/ran', envGate, launcherAuth, perLauncher('ran', 20), async (req, res, next) => {
  try {
    const b = req.body || {};
    const out = await launchers.recordResult(req.launcher, { result: b.result, durationS: b.duration_s });
    if (!out) return errorResponse(res, 'launcher_result_invalid', 400);
    return successResponse(res, out);
  } catch (err) { next(err); }
});

// audit-exempt: 본인 키로 부른 호출의 토큰 수 한 줄 — 장부(cue_agent_usage)가 곧 기록이다
router.post('/launcher/usage', envGate, launcherAuth, perLauncher('usage', 60), async (req, res, next) => {   // deadroute-exempt: PC 프로그램(cue-launcher/src/contract.js usage)이 부른다
  try {
    const out = await launchers.recordUse(req.launcher, req.body || {});
    if (!out) return errorResponse(res, 'launcher_usage_invalid', 400);
    return successResponse(res, out);
  } catch (err) { next(err); }
});

// audit-exempt: 감사는 stopAllFor 안에서 멈춘 일감마다 agent.cue_job_stop(by launcher) 로 남는다
router.post('/launcher/stop', envGate, launcherAuth, perLauncher('stop', 10), async (req, res, next) => {
  try {
    const l = req.launcher;
    const out = await require('../services/cueAgent/stopAll').stopAllFor({
      businessId: l.business_id, userId: l.user_id, byUserId: l.user_id, reason: 'launcher_stop', by: 'launcher', req,
    });
    return successResponse(res, out);
  } catch (err) { next(err); }
});

// 프로그램이 스스로 짝을 끊는다(프로그램 지우기·로그아웃)
router.post('/launcher/unpair', envGate, launcherAuth, async (req, res, next) => {
  try {
    const l = req.launcher;
    await launchers.revoke({ businessId: l.business_id, id: l.id, reason: 'launcher_unpair' });
    logAudit(req, { action: 'agent.cue_launcher_revoke', targetType: 'cue_agent_launcher', targetId: l.id, businessId: l.business_id, userId: l.user_id, newValue: { by: 'launcher' } });
    return successResponse(res, { revoked: true });
  } catch (err) { next(err); }
});

// ─── 사람 쪽 문 ───
router.get('/:businessId/launcher', ...gate, async (req, res, next) => {
  try {
    const L = require('../models/CueAgentLauncher');
    const rows = await L.findAll({ where: { business_id: req.businessId, user_id: req.user.id, state: ['pending', 'confirmed'] }, order: [['id', 'DESC']], limit: 20 });
    // 코드만 받고 아직 짝짓지 않은 행(열쇠 없음)은 목록에 싣지 않는다
    //   확인 기한이 지난 pending 도 싣지 않는다(누르면 404 — Fable 12-20 비차단 7)
    const now = Date.now();
    const items = rows.filter((r) => r.state === 'confirmed' || (r.token_hash && r.pair_expires_at && new Date(r.pair_expires_at).getTime() > now)).map(launchers.view);
    return successResponse(res, { items });
  } catch (err) { next(err); }
});

const codeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => `cue-pair-code-${req.user ? req.user.id : ipKeyGenerator(req.ip)}`,
  handler: (req, res) => res.status(429).json({ success: false, message: 'pair_code_rate_limited', code: 'pair_code_rate_limited' }),
});
router.post('/:businessId/launcher/pair-code', ...actGate, codeLimiter, async (req, res, next) => {
  try {
    const out = await launchers.issueCode({ businessId: req.businessId, userId: req.user.id });
    logAudit(req, { action: 'agent.cue_launcher_code', targetType: 'cue_agent_launcher', targetId: null, newValue: { expires_at: out.expires_at } });
    res.set('Cache-Control', 'no-store');
    return successResponse(res, out);
  } catch (err) { next(err); }
});

const idOf = (req) => (/^\d+$/.test(String(req.params.id)) ? Number(req.params.id) : null);

router.post('/:businessId/launcher/:id/confirm', ...actGate, async (req, res, next) => {
  try {
    const id = idOf(req);
    if (!id) return errorResponse(res, 'launcher_not_found', 404);
    const row = await launchers.confirm({ businessId: req.businessId, userId: req.user.id, id });
    if (!row) return errorResponse(res, 'launcher_not_found', 404);
    logAudit(req, { action: 'agent.cue_launcher_confirm', targetType: 'cue_agent_launcher', targetId: id, newValue: { platform: row.platform, label: row.label } });
    const io = req.app.get('io');
    if (io) io.to(`user:${req.user.id}`).emit('cue_agent:launcher_changed', { id, business_id: req.businessId });
    return successResponse(res, launchers.view(row));
  } catch (err) { next(err); }
});

async function revokeRoute(req, res, next, reason) {
  try {
    const id = idOf(req);
    if (!id) return errorResponse(res, 'launcher_not_found', 404);
    const n = await launchers.revoke({ businessId: req.businessId, userId: req.user.id, id, reason });
    if (!n) return errorResponse(res, 'launcher_not_found', 404);
    logAudit(req, { action: 'agent.cue_launcher_revoke', targetType: 'cue_agent_launcher', targetId: id, newValue: { by: 'user', reason } });
    return successResponse(res, { revoked: true });
  } catch (err) { return next(err); }
}
// audit-exempt: 감사는 revokeRoute 안(agent.cue_launcher_revoke)
router.post('/:businessId/launcher/:id/reject', ...actGate, (req, res, next) => revokeRoute(req, res, next, 'rejected'));
// audit-exempt: 감사는 revokeRoute 안(agent.cue_launcher_revoke)
router.delete('/:businessId/launcher/:id', ...actGate, (req, res, next) => revokeRoute(req, res, next, 'user'));

// [지금 PC 에서 시작] — 기다리는 일감이 있으면 프로그램을 깨운다(없으면 아무것도 안 함)
// audit-exempt: 깨움 순번만 올린다(데이터 변경 없음) — 실제 일은 일감 감사로 남는다
router.post('/:businessId/launcher/start', ...actGate, async (req, res, next) => {
  try {
    const n = await launchers.wakeIfPending({ businessId: req.businessId, userId: req.user.id, reason: 'button' });
    return successResponse(res, { woke: n });
  } catch (err) { next(err); }
});

module.exports = router;
