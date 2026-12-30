// Contact inquiries — Enterprise 문의·랜딩 문의하기·일반 문의 공통 접수 엔드포인트.
// POST: 공개 (인증 optional · rate limit 적용). GET/PATCH: platform_admin 전용 (관리자 대시보드).
const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { Op, literal } = require('sequelize');
const { ContactInquiry, User, Business } = require('../models');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserLimiter } = require('../middleware/costGuard');

// 공개 폼이 보낼 수 있는 종류 — 모델 목록(ContactInquiry.KINDS)에서 고른다. diagnosis 는 자가진단 라우트만 만든다.
const VALID_KINDS = ContactInquiry.KINDS.filter(k => k !== 'diagnosis' && k !== 'report');   // report 는 공개 페이지 신고 라우트(routes/public_workspace.js)만 만든다
const onboardingCall = require('../services/onboardingCall');
const startCall = require('../services/startCall');

// 비용폭탄 C3 — 공개 문의폼이 임의 from_email 로 Irene SMTP 자동회신을 발송 → 스팸 릴레이·발신평판 파괴.
//   전역 600/분(IP) 위에 전용 엄격 limiter: IP당 3/시간 + 10/일. 익명 접수는 유지.
const INQUIRY_MSG = '문의가 너무 자주 접수되었습니다. 잠시 후 다시 시도해주세요.';
const inquiryHourLimiter = perUserLimiter('inquiry-h', { windowMs: 60 * 60 * 1000, max: 3, message: INQUIRY_MSG });
const inquiryDayLimiter = perUserLimiter('inquiry-d', { windowMs: 24 * 60 * 60 * 1000, max: 10, message: INQUIRY_MSG });

function isValidEmail(s) {
  return typeof s === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());
}

// ─── GET /api/inquiries/start-call/slots — 무료 시작 상담 고를 수 있는 시간 (공개) ───
//   응답은 { mode, slots, duration, timezone } 네 칸뿐이다(담당자·막힌 까닭을 싣지 않는다). 60초 캐시는 서비스가 갖는다.
router.get('/start-call/slots', perUserLimiter('start-call-slots', { windowMs: 60 * 1000, max: 60 }), async (req, res, next) => {
  try { return successResponse(res, await startCall.publicSlots()); } catch (err) { next(err); }
});
const startCallFail = (res, e) => res.status(e.status).json({ success: false, message: e.code, ...(e.data ? { data: e.data } : {}) });

// ─── POST /api/inquiries — 문의 접수 (공개) ───
// 인증 토큰 있으면 사용자/워크스페이스 자동 연결, 없어도 접수 가능 (랜딩 페이지 용).
// rate-limit 은 server.js 에서 setupSecurity 로 전역 /api 100/분 적용되며,
// 이 엔드포인트 전용 추가 제한은 middleware/security.js 에서 확장 가능.
router.post('/', inquiryHourLimiter, inquiryDayLimiter, async (req, res, next) => {
  try {
    const { kind, source, from_name, from_email, from_company, from_phone, message } = req.body || {};

    // 검증
    if (!from_name || !String(from_name).trim()) return errorResponse(res, 'name_required', 400);
    if (!isValidEmail(from_email)) return errorResponse(res, 'valid_email_required', 400);
    const normalizedKind = VALID_KINDS.includes(kind) ? kind : 'general';
    const isCall = normalizedKind === onboardingCall.KIND;
    // 화상 안내 신청은 본문 대신 희망 시간 등 구조 칸을 받는다(본문은 서버가 요약해 만든다).
    if (!isCall && (!message || !String(message).trim())) return errorResponse(res, 'message_required', 400);
    if (message && String(message).length > 5000) return errorResponse(res, 'message_too_long', 400);
    let callDetails = null;
    let callTimezone = null;
    if (isCall) {
      try {
        const n = onboardingCall.normalizeDetails(req.body.details, req.body.timezone);
        callDetails = n.details;
        callTimezone = n.timezone;
      } catch (e) {
        if (e instanceof onboardingCall.OnboardingCallError) return errorResponse(res, e.code, e.status);
        throw e;
      }
      // 숨긴 칸을 채웠거나 3초 안에 보낸 것은 버린다 — 행도 메일도 없다. 무엇이 걸렸는지 알려 주지 않는다.
      if (startCall.looksAutomated(req.body, callDetails.mode)) {
        return successResponse(res, { id: null, submitted_at: new Date(), mode: callDetails.mode, start_at: callDetails.start_at || null, meet: false, mail: false, meeting_url: null }, 'submitted', 201);
      }
    }

    // 선택적 인증 (토큰 있으면 연결, 없거나 유효하지 않아도 통과)
    let fromUserId = null;
    let businessId = null;
    let fromUserTimezone = null;
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await User.findByPk(decoded.userId || decoded.id, { attributes: ['id', 'active_business_id', 'timezone'] });
        if (user) {
          fromUserId = user.id;
          // ★ 2026-09-11 — 추측값(마지막 전환 워크스페이스)을 적지 않는다. 화면이 보낸 워크스페이스가
          //   이 사용자의 멤버십일 때만 적고, 아니면 비운다.
          const rawBiz = Number(req.body && req.body.business_id);
          if (Number.isInteger(rawBiz) && rawBiz > 0) {
            const { BusinessMember: BM } = require('../models');
            const bm = await BM.findOne({ where: { user_id: user.id, business_id: rawBiz, removed_at: null }, attributes: ['id'] });
            businessId = bm ? rawBiz : null;
          }
          // 문의자 timezone — 활성 워크스페이스 우선, 없으면 사용자 본인 timezone, 최종 fallback null.
          // admin 페이지에서 "관리자 시간 / 문의자 시간" 양쪽 표시에 사용.
          if (businessId) {
            const biz = await Business.findByPk(businessId, { attributes: ['timezone'] });
            fromUserTimezone = biz?.timezone || user.timezone || null;
          } else {
            fromUserTimezone = user.timezone || null;
          }
        }
      } catch { /* 토큰 무효는 무시하고 익명 접수 */ }
    }

    // 화상 안내 신청 — 로그인 + 멤버십 확인된 워크스페이스일 때만 «한 워크스페이스 한 건» 을 막는다.
    //   비로그인은 항상 행을 만든다(Fable: 남의 이메일로 먼저 넣어 진짜 신청을 버리게 하는 길을 막는다 · IP 한도는 위에 있다).
    //   판정은 노출(/status.onboarding_call)과 같은 함수(onboardingCall.availability).
    if (isCall) {
      if (businessId) {
        const av = await onboardingCall.availability(businessId, fromUserId);
        if (!av.available) {
          if (av.reason === 'already_requested') return errorResponse(res, 'already_requested', 409);
          return errorResponse(res, 'onboarding_not_available', 403);
        }
        callDetails.plan = av.plan;
        callDetails.trial_ends_at = av.trial_ends_at;
      } else {
        // 비로그인은 브라우저 시간대가 곧 신청자 시간대다(로그인 사용자는 위에서 워크스페이스 시간대).
        fromUserTimezone = callTimezone;
      }
      callDetails.timezone = callTimezone;
    }

    const row = {
      kind: normalizedKind,
      // 상담 신청이 들어온 곳은 아는 이름만 — 깔때기가 이 값으로 센다(services/leadFunnel)
      source: isCall && !onboardingCall.CALL_SOURCES.includes(source)
        ? (businessId ? onboardingCall.APP_CALL_SOURCE : onboardingCall.START_CALL_SOURCE)
        : (source ? String(source).slice(0, 50) : null),
      business_id: businessId,
      from_user_id: fromUserId,
      from_name: String(from_name).trim().slice(0, 100),
      from_email: String(from_email).trim().toLowerCase().slice(0, 200),
      from_company: from_company ? String(from_company).trim().slice(0, 200) : null,
      from_phone: from_phone ? String(from_phone).trim().slice(0, 50) : null,
      message: isCall ? onboardingCall.summaryMessage(callDetails, callTimezone, message) : String(message).trim(),
      details: isCall ? callDetails : null,
      from_user_timezone: fromUserTimezone,
      // 문의자 언어 — 폼이 보낸 값(브라우저/앱 언어)만 신뢰 범위로 좁혀 저장한다.
      //   접수 확인 메일·답변을 이 언어로 보내기 위한 것. 없으면 ko 로 본다.
      locale: (String(req.body?.locale || '').toLowerCase().startsWith('en') ? 'en' : 'ko'),
      status: 'new',
    };
    // 시간 바로 잡기 — 같은 시각을 둘이 누르면 한 사람만 201(services/startCall.book). 그 밖은 희망 시간·일반 문의.
    let booked = null;
    if (isCall && callDetails.mode === 'slot') {
      try { booked = await startCall.book(row, { ip: req.ip }); } catch (e) {
        if (e instanceof startCall.StartCallError) return startCallFail(res, e);
        throw e;
      }
    }
    const inquiry = booked ? booked.inquiry : await ContactInquiry.create(row);
    // 광고 귀속(첫 접점·마지막 광고 접점) — 로그인 안 한 랜딩 문의만. 실패해도 접수와 무관(docs/marketing/AD_MEASUREMENT_DESIGN.md §5-1)
    if (!fromUserId) {
      try { await require('../services/adTouch').recordLeadTouches('inquiry', inquiry.id, req.body); } catch (e) { console.warn('[lead-attr]', e.message); }
    }

    // 자동 발송 — fan-out 비동기 (응답 지연 X). best-effort.
    setImmediate(() => sendInquiryNotifications(inquiry).catch(e => {
      console.warn('[inquiries] notify failed', inquiry.id, e.message);
    }));

    // 응답 최소화 — 내부 필드 노출 금지
    return successResponse(res, {
      id: inquiry.id, submitted_at: inquiry.created_at,
      ...(isCall ? { mode: callDetails.mode } : {}),
      // 회의 링크는 메일이 못 나갔을 때만 화면에 적는다(설계 B⑤)
      ...(booked ? { start_at: booked.startAt, meet: booked.meet, mail: booked.mail, meeting_url: booked.meet && !booked.mail ? booked.meetingUrl : null } : {}),
    }, 'submitted', 201);
  } catch (err) { next(err); }
});

// 문의 접수 후 fan-out:
//   1) 문의자에게 자동 회신 (영업일 24h 내 회신 안내)
//   2) platform_admin 사용자들에게 새 문의 알림 (notification_prefs 매트릭스 적용)
async function sendInquiryNotifications(inquiry) {
  const emailService = require('../services/emailService');
  const { notifyPlatformAdmins, APP_URL } = require('../services/platformNotify');

  // 1) 문의자 자동 회신 — 같은 from_email 로 최근 24h 내 접수 이력 있으면 skip (접수·admin 알림은 유지).
  //    비용폭탄 C3: 임의 주소 반복 접수로 Irene 발신주소가 백스캐터 스팸 릴레이가 되는 것 차단.
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const priorSameEmail = await ContactInquiry.count({
    // 키는 (이메일, 종류) — 자가진단 → 화상 안내 신청을 하루에 하면 일정 요청의 확인 메일이 안 갔다(Fable 2026-10-22).
    where: { from_email: inquiry.from_email, kind: inquiry.kind, id: { [Op.ne]: inquiry.id }, created_at: { [Op.gte]: since24h } },
  }).catch(() => 0);
  // 시간이 바로 잡힌 상담은 확인 메일이 이미 나갔다(services/startCall) — 접수 메일을 또 보내지 않는다.
  const booked = inquiry.kind === onboardingCall.KIND && inquiry.details && inquiry.details.mode === 'slot';
  if (priorSameEmail === 0 && !booked) {
    await emailService.sendInquiryReceivedEmail({
      to: inquiry.from_email,
      name: inquiry.from_name,
      message: inquiry.message,
      inquiryId: inquiry.id,
      // 언어 칸은 2026-08-25 에 만들었는데 여기서 안 넘겨 영어 신청자도 한국어 메일을 받았다.
      locale: inquiry.locale,
      kind: inquiry.kind,
    }).catch(() => null);
  }

  // 2) platform_admin 알림 — 표준 헬퍼 경유 (relatedEntityId 추적·EmailLog 일관성)
  // 화상 안내 신청 — 제목이 종류를 말하고, 본문에 «같은 이메일 열린 신청 N건»(비로그인은 중복을 막지 않으므로 관리자가 본다)
  //   과 시간대(한국 시간이 아니면 그 사실)를 싣는다. 알림 본문은 관리자 전원이 같으므로 «관리자 시간대» 는 쓰지 않는다.
  let callNote = '';
  let callTag = '';
  if (inquiry.kind === onboardingCall.KIND) {
    const sameOpen = await ContactInquiry.count({
      where: { from_email: inquiry.from_email, kind: inquiry.kind, id: { [Op.ne]: inquiry.id }, status: { [Op.in]: onboardingCall.OPEN_STATUSES } },
    }).catch(() => 0);
    const tz = inquiry.details && inquiry.details.timezone;
    if (tz && tz !== 'Asia/Seoul') callNote += `\n※ 신청자 시간대 ${tz} (한국 시간 아님)`;
    if (sameOpen > 0) callNote += `\n※ 같은 이메일의 열린 시작 상담 신청 ${sameOpen}건 더 있음`;
    const noLink = booked && inquiry.details.meet !== 'created';
    callTag = noLink ? '[시작 상담·회의 링크 없음] ' : '[시작 상담 30분] ';
    if (noLink) callNote += '\n※ 회의 링크를 만들지 못했습니다 — 문의 화면에서 «회의 링크 다시 만들기» 를 눌러 주세요';
    if (booked && !inquiry.details.confirm_mail) callNote += '\n※ 신청자 확인 메일이 나가지 않았습니다 — 직접 회신해 주세요';
  }
  await notifyPlatformAdmins({
    eventKind: 'inquiry',
    // 옛 화면(요금제 «환불 요청» 이 문의 창이던 번들)에서 온 것은 제목이 말하게 — 지금은 결제에 묶인 요청(routes/plan_refund)으로 받는다.
    title: `${inquiry.source === 'plan_refund' ? '[환불 요청] ' : ''}${callTag}새 문의 #${inquiry.id} — ${inquiry.from_name}`,
    body: `${inquiry.from_company ? `[${inquiry.from_company}] ` : ''}${inquiry.from_email}\n\n${(inquiry.message || '').slice(0, 400)}${(inquiry.message || '').length > 400 ? '…' : ''}${callNote}`,
    link: `${APP_URL}/admin/inquiries?inquiry=${inquiry.id}`,
    ctaLabel: '문의 보기',
    relatedEntityId: inquiry.id,
  });
}

// ─── GET /api/inquiries/admin — 관리자 대시보드용 (platform_admin 전용) ───
router.get('/admin', authenticateToken, requireRole('platform_admin'), async (req, res, next) => {
  try {
    const where = {};
    if (req.query.status) where.status = req.query.status;
    if (req.query.kind) where.kind = req.query.kind;

    const items = await ContactInquiry.findAll({
      where,
      include: [
        { model: User, as: 'fromUser', attributes: ['id', 'name', 'email'], required: false },
        { model: Business, attributes: ['id', 'brand_name', 'name'], required: false },
        { model: User, as: 'repliedBy', attributes: ['id', 'name'], required: false },
      ],
      // 회신 수·마지막 보낸 시각 — PlanQ 가 직접 보낸 회신 표에서(2026-11-15). replied_at 은 내부 노트 저장 시각이라 쓰지 않는다.
      attributes: { include: [
        [literal("(SELECT COUNT(*) FROM contact_inquiry_replies r WHERE r.inquiry_id = `ContactInquiry`.`id` AND r.status = 'sent')"), 'reply_count'],
        [literal("(SELECT MAX(r.sent_at) FROM contact_inquiry_replies r WHERE r.inquiry_id = `ContactInquiry`.`id` AND r.status = 'sent')"), 'last_reply_sent_at'],
      ] },
      order: [['created_at', 'DESC']],
      limit: 200,
      // ★ 2026-10-02 — 여기 `locale: inquiry.locale` 이 잘못 붙어 있어(없는 변수) 이 목록이 **2026-08-25 부터 늘 500** 이었다.
      //   언어는 행의 locale 컬럼에 이미 있다(회신 메일이 읽는다). 조회 옵션에 둘 것이 아니다.
    });
    return successResponse(res, items.map(i => i.toJSON()));
  } catch (err) { next(err); }
});

// ─── GET /api/inquiries/admin/counts — 상태별 카운트 (platform_admin badge) ───
// N+63 — 좌측 메뉴 admin inbox badge 용. miss 처리 (new + in_progress) 만 count.
router.get('/admin/counts', authenticateToken, requireRole('platform_admin'), async (req, res, next) => {
  try {
    const { sequelize } = require('../config/database');
    const [rows] = await sequelize.query(
      "SELECT status, COUNT(*) AS n FROM contact_inquiries GROUP BY status"
    );
    const counts = { new: 0, in_progress: 0, resolved: 0, spam: 0 };
    for (const r of rows) {
      if (counts[r.status] !== undefined) counts[r.status] = Number(r.n);
    }
    const pending = counts.new + counts.in_progress;  // badge 표시 대상
    return successResponse(res, { counts, pending });
  } catch (err) { next(err); }
});

// ─── 무료 시작 상담 처리 (platform_admin) — 판정·일정·메일은 services/startCall 한 곳 ───
const adminOnly = [authenticateToken, requireRole('platform_admin')];
const callRead = (fn) => async (req, res, next) => {
  try { return successResponse(res, await fn(Number(req.params.id) || 0)); } catch (e) {
    if (e instanceof startCall.StartCallError) return startCallFail(res, e);
    next(e);
  }
};
router.get('/admin/start-call/status', ...adminOnly, callRead(() => startCall.status()));
router.get('/admin/:id/call', ...adminOnly, callRead(startCall.adminDetail));        // 회의 링크 · 연결 후보
router.get('/admin/:id/call-slots', ...adminOnly, callRead(startCall.adminSlots));   // «시간 변경» 이 고를 시각

// ─── PATCH /api/inquiries/admin/:id — 상태/답변 업데이트 (platform_admin) ───
//   call_action(상담 완료·안 옴·취소·시간 변경·회의 링크 다시 만들기)이 있으면 그 처리만 한다(감사 로그는 services/startCall).
router.patch('/admin/:id', authenticateToken, requireRole('platform_admin'), async (req, res, next) => {
  try {
    if (req.body && req.body.call_action) {
      try {
        const { start_at, linked_business_id } = req.body;
        const out = await startCall.adminAction(Number(req.params.id) || 0, { action: req.body.call_action, start_at, linked_business_id }, { userId: req.user.id, ip: req.ip });
        return successResponse(res, { ...out.inquiry.toJSON(), call_mail: out.mail, call_meet: out.meet });
      } catch (e) {
        if (e instanceof startCall.StartCallError) return startCallFail(res, e);
        throw e;
      }
    }
    const inquiry = await ContactInquiry.findByPk(req.params.id);
    if (!inquiry) return errorResponse(res, 'not_found', 404);

    const patch = {};
    if (req.body.status && ['new', 'in_progress', 'resolved', 'spam'].includes(req.body.status)) {
      patch.status = req.body.status;
    }
    if (req.body.reply_note !== undefined) {
      patch.reply_note = String(req.body.reply_note || '').slice(0, 10000);
      patch.replied_at = new Date();
      patch.replied_by_user_id = req.user.id;
    }
    await inquiry.update(patch);
    return successResponse(res, inquiry.toJSON());
  } catch (err) { next(err); }
});

// ─── 문의 직접 회신 (platform_admin · 2026-11-15) ───
//   PlanQ 가 문의자(from_email 고정 — 화면이 주소를 바꿀 수 없다)에게 보내고 contact_inquiry_replies 에 남긴다.
//   쓰는 문은 services/inquiryReply 하나. 설계 docs/INQUIRY_DIRECT_REPLY_DESIGN.md.
//   한도는 사용자 키라 authenticateToken 뒤에 둔다(관리자당 분 5 · 일 50). 문의당 하루 10통은 서비스가 센다.
const inquiryReply = require('../services/inquiryReply');
const { perUserDaily } = require('../middleware/costGuard');
const replySendLimit = perUserDaily('inquiry-reply', { perMin: 5, perDay: 50, message: 'reply_rate_limited' });

router.get('/admin/:id/replies', authenticateToken, requireRole('platform_admin'), async (req, res, next) => {
  try {
    const inquiry = await ContactInquiry.findByPk(req.params.id, { attributes: ['id'] });
    if (!inquiry) return errorResponse(res, 'not_found', 404);
    return successResponse(res, await inquiryReply.listReplies(inquiry.id));
  } catch (err) { next(err); }
});

// 보낸 결과가 실패·건너뜀이어도 200(기록이 남았다) — data.reply.status 와 error_message 를 화면이 보인다.
//   행을 만들기 전의 검증 실패만 4xx.
router.post('/admin/:id/replies', authenticateToken, requireRole('platform_admin'), ...replySendLimit, async (req, res, next) => {
  // audit-exempt: 감사는 services/inquiryReply.sendInquiryReply 가 writeAudit('inquiry.reply_send') 로 남긴다(발송 결과까지 담아 한 번)
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return errorResponse(res, 'not_found', 404);
    const close = !!(req.body && req.body.close === true); // «보내고 완료로 닫기» — true 만 닫는다
    const out = await inquiryReply.sendInquiryReply({ inquiryId: id, body: req.body && req.body.body, userId: req.user.id, ip: req.ip, close });
    return successResponse(res, out);
  } catch (err) {
    if (err instanceof inquiryReply.InquiryReplyError) return errorResponse(res, err.code, err.status);
    next(err);
  }
});

// ─── POST /api/inquiries/admin/:id/ai-draft — 회신 AI 초안 (platform_admin) ───
//   초안만 돌려준다 — reply_note(내부 노트)에 쓰지 않고 메일도 보내지 않는다. 보내기는 관리자가 [PlanQ 에서 보내기](위 /replies) 로.
const { draftAdminReply, REASON_STATUS, adminReplyLimit, draftOpts } = require('../services/adminReplyDraft');
router.post('/admin/:id/ai-draft', authenticateToken, requireRole('platform_admin'), ...adminReplyLimit, async (req, res, next) => {
  // audit-exempt: 초안을 돌려줄 뿐 저장하지 않는다
  try {
    const inquiry = await ContactInquiry.findByPk(req.params.id);
    if (!inquiry) return errorResponse(res, 'not_found', 404);
    const d = inquiry.details && typeof inquiry.details === 'object' ? JSON.stringify(inquiry.details).slice(0, 1000) : '';
    const r = await draftAdminReply({
      source: 'contact', subject: inquiry.kind, body: `${inquiry.message}${d ? `\n\n(details) ${d}` : ''}`,
      locale: inquiry.locale, recipientName: inquiry.from_name, ...draftOpts(req.body),
    });
    if (!r.ok) return errorResponse(res, r.reason, REASON_STATUS[r.reason] || 503, r.reason);
    return successResponse(res, { draft: r.text, language: r.language });
  } catch (err) { next(err); }
});

module.exports = router;
