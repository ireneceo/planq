// 첫날 기록(/api/onboarding-events) · «여기서 막히셨나요?»(/api/stuck) — 로그인 필수 (docs/FIRST_DAY_DESIGN.md §7·§8)
//   막힘 한 줄은 문의 원장(contact_inquiries)에 남긴다 — 관리자 > 문의에서 바로 메일로 답할 수 있다.
//   피드백 원장에 넣지 않는다(승인·개발 대기열·자동 접수 확인이 물려 있다).
const express = require('express');
const { BusinessMember, ContactInquiry } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserDaily, perUserLimiter } = require('../middleware/costGuard');
const { recordOnboardingEvent, normalizeEvent, SCREENS } = require('../services/onboardingEvents');

const LINE_MAX = 200;

/** 화면이 보낸 워크스페이스 — 비면 null, 그 사람이 지금 멤버가 아니면 false. */
async function businessOf(userId, raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) return false;
  const bm = await BusinessMember.findOne({ where: { user_id: userId, business_id: id, removed_at: null }, attributes: ['id'] });
  return bm ? id : false;
}

const events = express.Router();
// audit-exempt: 화면 열람 기록(통계) — 권한·데이터 변경 아님
events.post('/', authenticateToken, perUserLimiter('onb-event', { windowMs: 60 * 1000, max: 30 }), async (req, res, next) => {
  try {
    const { kind, surface, meta, business_id: rawBiz } = req.body || {};
    if (!normalizeEvent({ kind, surface, meta })) return errorResponse(res, 'invalid_kind', 400);
    const businessId = await businessOf(req.user.id, rawBiz);
    if (businessId === false) return errorResponse(res, 'forbidden', 403);
    await recordOnboardingEvent({ userId: req.user.id, businessId, kind, surface, meta });
    return successResponse(res, { ok: true });
  } catch (err) { next(err); }
});

const stuck = express.Router();
// audit-exempt: 문의 원장 행 자체가 기록이다(contact_inquiries — 누가·언제·어느 화면)
stuck.post('/', authenticateToken, ...perUserDaily('stuck', { perMin: 3, perDay: 10 }), async (req, res, next) => {
  try {
    const { screen, surface, business_id: rawBiz } = req.body || {};
    const line = String(req.body?.line || '').replace(/\s+/g, ' ').trim();
    if (!SCREENS.includes(screen)) return errorResponse(res, 'invalid_screen', 400);
    if (!line) return errorResponse(res, 'message_required', 400);
    if (line.length > LINE_MAX) return errorResponse(res, 'message_too_long', 400);
    const businessId = await businessOf(req.user.id, rawBiz);
    if (businessId === false) return errorResponse(res, 'forbidden', 403);

    const { User } = require('../models');
    const me = await User.findByPk(req.user.id, { attributes: ['id', 'name', 'email', 'language', 'timezone'] });
    const row = await ContactInquiry.create({
      kind: 'general', source: `stuck:${screen}`, business_id: businessId, from_user_id: me.id,
      from_name: String(me.name || me.email).slice(0, 100), from_email: String(me.email).slice(0, 200),
      message: line, locale: String(me.language || '').startsWith('en') ? 'en' : 'ko',
      from_user_timezone: me.timezone || null, status: 'new',
    });
    await recordOnboardingEvent({ userId: me.id, businessId, kind: 'stuck_sent', surface, meta: { screen } })
      .catch((e) => console.warn('[stuck] event', e.message));

    const { notifyPlatformAdmins, APP_URL } = require('../services/platformNotify');
    // notifylang-exempt: 플랫폼 관리자에게만 가는 알림(한국어)
    const SCREEN_KO = { welcome: '가입 직후', setup: '기본 설정', first: '첫 부탁', dashboard: '대시보드', tasks: '업무', invited: '초대받은 뒤' };
    setImmediate(() => notifyPlatformAdmins({
      eventKind: 'inquiry', noEmail: true, relatedEntityId: row.id,
      title: `막힘 — ${SCREEN_KO[screen]}`, body: line.slice(0, 40) + (line.length > 40 ? '…' : ''),
      link: `${APP_URL}/admin/inquiries?inquiry=${row.id}`, ctaLabel: '문의 보기',
    }).catch((e) => console.warn('[stuck] notify', e.message)));
    return successResponse(res, { id: row.id }, 'submitted', 201);
  } catch (err) { next(err); }
});

module.exports = { events, stuck };
