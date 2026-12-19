// 플랫폼 관리자 > SNS 발송 > «자동 운영» (docs/SNS_MARKETING_STRATEGY.md §4 · Fable 판정 F4) — platform_admin 전용 · business_id 없음.
//   GET  /overview                 여섯 칸 + 안내 한 벌(services/content/autoOverview)
//   PUT  /settings                 단계별 설정 {patch, confirm} — 바깥으로 나가는 켜기(리듬·자동 승인·글 자동 공개)는 확인 창 뒤 confirm:true(아니면 409)
//   POST /stop-all                 [모두 멈추기] — 끄는 쪽만 · 확인 없이(F4-1)
//   POST /posts/:id/skip           [이번엔 빼기] — 확인 없이 · 그 게시물만 보류(F4-5)
//   POST /posts/:id/unhold         보류 풀기
//   GET  /next-slot                사람이 승인하면 나갈 시각(F4-7) — 리듬 꺼짐 = null
//   POST /keys · DELETE /keys/:id  상황판 연결 열쇠 발급(비밀번호 다시 입력 · 값은 한 번만) · 끊기 — services/content/machineKeys
//   감사: content.settings · content.stop_all · content.skip_post · content.unhold_post · content.key_issue · content.key_revoke
const express = require('express');
const bcrypt = require('bcryptjs');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserLimiter } = require('../middleware/costGuard');
const { User } = require('../models');
const contentSettings = require('../services/content/contentSettings');
const cadence = require('../services/social/socialCadence');
const autoOverview = require('../services/content/autoOverview');
const machineKeys = require('../services/content/machineKeys');
const { signal } = require('../services/social/socialNotify');

const router = express.Router();
router.use(authenticateToken, requireRole('platform_admin'));
router.param('id', (req, res, next, id) => (/^[1-9]\d{0,15}$/.test(String(id)) ? next() : errorResponse(res, 'bad_id', 400)));

const keyLimit = perUserLimiter('content-key', { windowMs: 15 * 60_000, max: 5 });

function fail(res, e) {
  if (e && e.code && e.status) return errorResponse(res, e.code, e.status);
  console.error('[admin-content-supply]', e && e.message);
  return errorResponse(res, 'server_error', 500);
}

router.get('/overview', async (req, res) => {
  try { return successResponse(res, await autoOverview.build(new Date())); } catch (e) { return fail(res, e); }
});

// audit-exempt: 감사는 contentSettings.update 가 남긴다(content.settings · 바뀐 칸 전/후)
router.put('/settings', async (req, res) => {
  try {
    const b = req.body || {};
    const r = await contentSettings.update(b.patch, { userId: req.user.id, confirm: b.confirm === true });
    if (r.changed) signal('content:changed');
    return successResponse(res, { settings: r.after, changed: r.changed });
  } catch (e) { return fail(res, e); }
});

// audit-exempt: 감사는 contentSettings.stopAll 이 남긴다(content.stop_all)
router.post('/stop-all', async (req, res) => {
  try {
    const r = await contentSettings.stopAll(req.user.id);
    signal('content:changed');
    return successResponse(res, r);
  } catch (e) { return fail(res, e); }
});

// audit-exempt: 감사는 socialCadence.skipPost 가 남긴다(content.skip_post)
router.post('/posts/:id/skip', async (req, res) => {
  try {
    const r = await cadence.skipPost(Number(req.params.id), req.user.id);
    if (!r.ok) return errorResponse(res, r.code, r.status);
    signal('content:changed');
    return successResponse(res, { id: Number(req.params.id) });
  } catch (e) { return fail(res, e); }
});

// audit-exempt: 감사는 socialCadence.unholdPost 가 남긴다(content.unhold_post)
router.post('/posts/:id/unhold', async (req, res) => {
  try {
    const r = await cadence.unholdPost(Number(req.params.id), req.user.id);
    if (!r.ok) return errorResponse(res, r.code, r.status);
    signal('content:changed');
    return successResponse(res, { id: Number(req.params.id) });
  } catch (e) { return fail(res, e); }
});

router.get('/next-slot', async (req, res) => {
  try {
    const provider = String(req.query.provider || '');
    const lang = req.query.lang === 'en' ? 'en' : 'ko';
    const kind = req.query.kind === 'video' ? 'video' : 'text';
    const at = await cadence.nextFreeSlot(provider, lang, kind, new Date());
    return successResponse(res, { at });
  } catch (e) { return fail(res, e); }
});

// 상황판 연결 열쇠 — 발급은 비밀번호를 다시 받는다(AI 앱 서비스 키와 같은 문 · routes/agent_service_key.js). 값은 이 응답에 한 번만, 저장은 sha256.
// audit-exempt: 감사는 machineKeys.issue 가 남긴다(content.key_issue · 값 없음)
router.post('/keys', keyLimit, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const password = String((req.body && req.body.password) || '');
    if (!password) return errorResponse(res, 'password_required', 400);
    const u = await User.findByPk(req.user.id, { attributes: ['id', 'password_hash'] });
    if (!u || !u.password_hash || !(await bcrypt.compare(password, u.password_hash))) return errorResponse(res, 'password_wrong', 403);
    const r = await machineKeys.issue({ userId: req.user.id, name: req.body && req.body.name });
    signal('content:changed');
    return successResponse(res, r);
  } catch (e) { return fail(res, e); }
});

// audit-exempt: 감사는 machineKeys.revoke 가 남긴다(content.key_revoke)
router.delete('/keys/:id', async (req, res) => {
  try {
    const r = await machineKeys.revoke(Number(req.params.id), req.user.id);
    if (!r.ok) return errorResponse(res, r.code, r.status);
    signal('content:changed');
    return successResponse(res, { id: Number(req.params.id) });
  } catch (e) { return fail(res, e); }
});

module.exports = router;
