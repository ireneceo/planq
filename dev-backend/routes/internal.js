// Internal API — 서비스 간 통신 (Q Note Python ↔ Node)
// 인증: x-internal-api-key 헤더 (process.env.INTERNAL_API_KEY 와 동일)
//
// 사용처:
//   - Q Note Python 의 visibility 검사 시 project membership / user project IDs 확인
//
// 절대 외부 노출 금지 (nginx 가 /api/internal/* 차단 또는 localhost 만 허용).

const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const { ProjectMember, Project, BusinessMember, Client, QnoteUsage, QnoteUsageEvent } = require('../models');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const planEngine = require('../services/plan');
const { notifyPlatformAdmins } = require('../services/platformNotify');
const rateLimit = require('express-rate-limit');

function _currentYearMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

// InnoDB 데드락/락대기 판별 — storageUsage.js 와 동일 정책(FOR UPDATE 경합 흡수).
function _isTransientLockError(e) {
  const code = e && (e.parent || e.original || {}).code;
  return code === 'ER_LOCK_DEADLOCK' || code === 'ER_LOCK_WAIT_TIMEOUT';
}

const { requireInternalKey } = require('../utils/internalAuth');   // 관문은 한 곳에서만

router.use(requireInternalKey);

// ─── Cue 에이전트 플래그 판정 지문 — MCP 프로세스가 시작할 때 백엔드와 같은지 대조한다(docs/cue-agent §3-1) ───
//   값은 'off' 또는 'on:<워크스페이스 id 목록>' 뿐(비밀 아님). 내부 키 + 루프백에서만.
router.get('/cue-agent-flag', (req, res) => successResponse(res, { fingerprint: require('../services/cueAgentFlag').fingerprint() }));

// ─── 특정 user 가 특정 project 의 멤버인지 ───
// GET /api/internal/project-membership/:userId/:projectId
router.get('/project-membership/:userId/:projectId', async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    const projectId = Number(req.params.projectId);
    if (!userId || !projectId) return errorResponse(res, 'invalid_ids', 400);

    const project = await Project.findByPk(projectId, { attributes: ['business_id'] });
    if (!project) return successResponse(res, { member: false });
    // ★ 2026-09-11 — 워크스페이스에서 해제된 사람은 프로젝트 멤버 행이 남아 있어도 멤버가 아니다.
    //   여태 ProjectMember 만 봐서 해제된 멤버가 옛 프로젝트의 L2 Q Note 를 계속 열었다(Fable 실측).
    //   BusinessMember 모델 defaultScope 가 removed_at 을 거른다.
    const active = await BusinessMember.findOne({
      where: { user_id: userId, business_id: project.business_id },
      attributes: ['user_id', 'role'],
    });
    if (!active) return successResponse(res, { member: false });

    const pm = await ProjectMember.findOne({
      where: { user_id: userId, project_id: projectId },
      attributes: ['user_id', 'role'],
    });
    if (pm) return successResponse(res, { member: true, role: pm.role });

    // 프로젝트 owner 의 워크스페이스 오너도 멤버로 간주
    const isOwner = active.role === 'owner';
    return successResponse(res, { member: isOwner, role: isOwner ? 'workspace_owner' : null });
  } catch (err) { next(err); }
});

// ─── 고객이 이 워크스페이스 것인가 ───
// GET /api/internal/client-in-business/:clientId/:businessId
//   Q Note 세션에 고객을 연결할 때 쓴다. 화면이 보낸 client_id 를 그대로 믿으면
//   남의 워크스페이스 고객 번호를 붙일 수 있다 — 그 순간 그 고객의 히스토리에
//   남의 회의록이 섞인다(멀티테넌트 격리 위반).
router.get('/client-in-business/:clientId/:businessId', async (req, res, next) => {
  try {
    const clientId = Number(req.params.clientId);
    const businessId = Number(req.params.businessId);
    if (!clientId || !businessId) return errorResponse(res, 'invalid_ids', 400);
    // ★ Client 에는 name 컬럼이 없다 — display_name / company_name 이다.
    //   없는 컬럼을 attributes 에 넣으면 조회가 통째로 실패하고, 호출한 쪽은 그것을
    //   "이 워크스페이스 것이 아님" 으로 읽어 연결이 영영 안 된다(실측 403).
    const c = await Client.findOne({
      where: { id: clientId, business_id: businessId },
      attributes: ['id', 'display_name', 'company_name'],
    });
    return successResponse(res, { ok: !!c, name: c?.display_name || c?.company_name || null });
  } catch (err) { next(err); }
});

// ─── 프로젝트가 이 워크스페이스 것인가 ───
// GET /api/internal/project-in-business/:projectId/:businessId
router.get('/project-in-business/:projectId/:businessId', async (req, res, next) => {
  try {
    const projectId = Number(req.params.projectId);
    const businessId = Number(req.params.businessId);
    if (!projectId || !businessId) return errorResponse(res, 'invalid_ids', 400);
    const p = await Project.findOne({ where: { id: projectId, business_id: businessId }, attributes: ['id', 'name'] });
    return successResponse(res, { ok: !!p, name: p?.name || null });
  } catch (err) { next(err); }
});

// ─── 이 사람이 이 워크스페이스 일정을 볼 수 있는가 (2026-12-14 Q note 미팅 준비 · event_id 격리) ───
// GET /api/internal/event-access/:eventId/:userId/:businessId → { ok }
//   일정 목록·상세와 **같은 술어**(access_scope.calendarListWhere) — 베끼지 않는다.
//   불리언만 돌려준다(제목·시각은 화면이 일정 API 로 보는 사람 기준으로 읽는다).
router.get('/event-access/:eventId/:userId/:businessId', async (req, res, next) => {
  try {
    const eventId = Number(req.params.eventId);
    const userId = Number(req.params.userId);
    const businessId = Number(req.params.businessId);
    if (!eventId || !userId || !businessId) return errorResponse(res, 'invalid_ids', 400);
    const { getUserScope, calendarListWhere, isMemberOrAbove } = require('../middleware/access_scope');
    const { CalendarEvent } = require('../models');
    const scope = await getUserScope(userId, businessId);
    // Q note 는 멤버 도구 — 비소속자·고객은 여기서 끝(calendarListWhere 의 «모르면 L3·L4» 갈래에 떨어지지 않게).
    if (!scope || !isMemberOrAbove(scope)) return successResponse(res, { ok: false });
    const where = await calendarListWhere(userId, businessId, scope);
    if (!where) return successResponse(res, { ok: false });
    const ev = await CalendarEvent.findOne({ where: { [Op.and]: [where, { id: eventId }] }, attributes: ['id'] });
    return successResponse(res, { ok: !!ev });
  } catch (err) { next(err); }
});

// ─── 사용자의 project IDs ───
// GET /api/internal/user-project-ids/:userId?business_id=N
router.get('/user-project-ids/:userId', async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    const businessId = req.query.business_id ? Number(req.query.business_id) : null;
    if (!userId) return errorResponse(res, 'invalid_user_id', 400);
    // 해제된 멤버는 그 워크스페이스의 어떤 프로젝트에도 속하지 않는다(project-membership 과 같은 규칙)
    if (businessId) {
      const active = await BusinessMember.findOne({ where: { user_id: userId, business_id: businessId }, attributes: ['user_id'] });
      if (!active) return successResponse(res, { project_ids: [] });
    }

    const where = { user_id: userId };
    const rows = await ProjectMember.findAll({
      where,
      attributes: ['project_id'],
      include: businessId
        ? [{ model: Project, attributes: ['id', 'business_id'], where: { business_id: businessId }, required: true }]
        : [],
    });
    const projectIds = rows.map((r) => r.project_id);

    // 워크스페이스 owner 는 자기 워크스페이스의 모든 project 멤버로 간주
    if (businessId) {
      const bm = await BusinessMember.findOne({
        where: { user_id: userId, business_id: businessId, role: 'owner' },
      });
      if (bm) {
        const allProjects = await Project.findAll({
          where: { business_id: businessId },
          attributes: ['id'],
        });
        for (const p of allProjects) {
          if (!projectIds.includes(p.id)) projectIds.push(p.id);
        }
      }
    }
    return successResponse(res, { project_ids: projectIds });
  } catch (err) { next(err); }
});

// ─── Q Note STT 과금 (C1) ─────────────────────────────────────────────
// 설계: docs/QNOTE_STT_BILLING_DESIGN.md §3.6

// business membership 확인 — q-note create_session / /ws/live hard-block 용.
//   BusinessMember(removed_at IS NULL) — owner 도 BusinessMember 행이라 포함. Client 제외(Q Note 차단).
// GET /api/internal/business-membership/:userId/:businessId
router.get('/business-membership/:userId/:businessId', async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    const businessId = Number(req.params.businessId);
    if (!userId || !businessId) return errorResponse(res, 'invalid_ids', 400);
    const bm = await BusinessMember.findOne({
      where: { user_id: userId, business_id: businessId, removed_at: null },
      attributes: ['user_id', 'role'],
    });
    return successResponse(res, { member: !!bm, role: bm ? bm.role : null });
  } catch (err) { next(err); }
});

// Q Note 목소리 프로필 — 이 회의에서 이름을 붙여도 되는 사람 (docs/VOICE_PROFILE_DESIGN.md §3-1)
// GET /api/internal/qnote/voice-candidates?business_id=&recorder_user_id=&project_id=&client_id=
//   → [{user_id, kind:'user'|'client', display_name}] · 지문 유무는 싣지 않는다(q-note 가 자기 DB 로 거른다)
router.get('/qnote/voice-candidates', async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id);
    const recorderUserId = Number(req.query.recorder_user_id);
    if (!businessId || !recorderUserId) return errorResponse(res, 'invalid_ids', 400);
    const { voiceCandidates } = require('../services/voiceCandidates');
    const list = await voiceCandidates({
      businessId, recorderUserId,
      projectId: Number(req.query.project_id) || null,
      clientId: Number(req.query.client_id) || null,
    });
    return successResponse(res, list);
  } catch (err) { next(err); }
});

// 목소리 프로필 삭제 30일 전 알림 (VOICE_PROFILE_DESIGN §2-4) — q-note 보관기간 작업이 부른다.
//   계정 단위 알림(워크스페이스 없음). 앱 알림 + 메일. 링크는 내 프로필(고객이면 홈).
router.post('/qnote/voice-expiry-notice', async (req, res, next) => { // audit-exempt: 알림만 보낸다(데이터 변경 없음). 실제 삭제는 보관기간 작업이 voice_profile.expire 로 남긴다
  try {
    const userId = Number(req.body && req.body.user_id);
    const days = Number(req.body && req.body.days) || 30;
    if (!userId) return errorResponse(res, 'invalid_user', 400);
    const { User, Client } = require('../models');
    const u = await User.findByPk(userId, { attributes: ['id', 'language', 'status'] });
    if (!u || u.status !== 'active') return successResponse(res, { sent: false, reason: 'inactive' });
    const isClientOnly = !(await BusinessMember.count({ where: { user_id: userId, removed_at: null } }))
      && !!(await Client.count({ where: { user_id: userId } }));
    const en = String(u.language || '').startsWith('en');
    const { notify } = require('./notifications');
    await notify({
      userId, businessId: null, eventKind: 'system',
      title: en ? 'Your saved voice will be deleted soon' : '저장된 내 목소리가 곧 삭제됩니다',
      body: en
        ? `Your voice signature has not been used for a long time and will be deleted in ${days} days. Re-register it in your profile to keep automatic recognition in meetings.`
        : `내 목소리 특징값이 오래 쓰이지 않아 ${days}일 뒤 자동 삭제됩니다. 회의 자동 인식을 계속 쓰려면 프로필에서 다시 등록해 주세요.`,
      link: isClientOnly ? '/home' : '/profile',
      ctaLabel: en ? 'Open' : '열기',
    });
    return successResponse(res, { sent: true });
  } catch (err) { next(err); }
});

// q-note 가 남기는 감사 기록 — q-note 에는 MySQL 이 없다 (VOICE_PROFILE_DESIGN §2-5)
//   액션 화이트리스트 밖은 400. 값은 메타만(임베딩·음성 없음).
const QNOTE_AUDIT_ACTIONS = new Set([
  'voice_profile.register', 'voice_profile.delete', 'voice_profile.settings', 'voice_profile.expire',
  'qnote.speaker.auto_named',
]);
router.post('/audit', async (req, res, next) => {
  try {
    const b = req.body || {};
    if (!QNOTE_AUDIT_ACTIONS.has(b.action)) return errorResponse(res, 'action_not_allowed', 400);
    const userId = Number(b.user_id) || null;
    if (!userId) return errorResponse(res, 'invalid_user', 400);
    const { writeAudit } = require('../services/auditService');
    await writeAudit({
      userId,
      businessId: Number(b.business_id) || null,
      action: b.action,
      targetType: String(b.target_type || 'voice_profile').slice(0, 50),
      targetId: Number(b.target_id) || null,
      newValue: b.new_value && typeof b.new_value === 'object' ? b.new_value : null,
    });
    return successResponse(res, { ok: true });
  } catch (err) { next(err); }
});

// Q Note 월 한도 게이트 — Deepgram 연결 전 hard-block 판정.
// GET /api/internal/qnote/can?business_id=N&seconds=S
router.get('/qnote/can', async (req, res, next) => {
  try {
    const bizId = Number(req.query.business_id);
    const seconds = req.query.seconds != null ? Number(req.query.seconds) : 1;
    if (!bizId) return errorResponse(res, 'invalid_business_id', 400);
    // ★ 마지막 안전망 — 플랫폼 선불 크레딧이 마르면 Deepgram 이 우리 요청을 거절한다.
    //   그때 사용자가 보는 것은 원인 모를 접속 실패다. 그 전에 **사유를 갖고** 막는다.
    //   (진짜 대응은 소진 전 충전 경보 — services/providerCredit.runCreditAlerts)
    //   기준선 미설정이거나 판정 실패면 fail-open 이라 이 줄이 서비스를 죽이지 않는다.
    const credit = await require('../services/providerCredit').allow('deepgram');
    if (!credit.ok) {
      return successResponse(res, {
        ok: false, reason: 'platform_credit_exhausted', limit: null, current: null,
      });
    }
    const r = await planEngine.can(bizId, 'use_qnote', { seconds });
    return successResponse(res, r);
  } catch (err) { next(err); }
});

// STT 사용량 세그먼트 기록 — 멱등 원장 + 월 rollup 원자 증가(정확히 한 번).
async function _attemptRecordUsage(args) {
  const { streamId, seq, sessionId, bizId, userId, secs, isStereo, streamCount, sttSecs } = args;
  const ym = _currentYearMonth();
  const t = await sequelize.transaction();
  try {
    // 멱등 원장 — UNIQUE(stream_id, segment_seq) 충돌이면 이미 집계된 세그먼트(중복 skip).
    let inserted = true;
    try {
      await QnoteUsageEvent.create({
        stream_id: streamId, segment_seq: seq, session_id: sessionId,
        business_id: bizId, user_id: userId, seconds: secs, is_stereo: isStereo, stream_count: streamCount,
        stt_seconds: sttSecs,
      }, { transaction: t });
    } catch (e) {
      if (e.name === 'SequelizeUniqueConstraintError') inserted = false;
      else throw e;
    }
    if (!inserted) {
      await t.commit();
      return { counted: false, duplicate: true };
    }
    // 신규 삽입일 때만 월 rollup 을 FOR UPDATE 잠그고 증가.
    await QnoteUsage.findOrCreate({
      where: { business_id: bizId, year_month: ym },
      defaults: { business_id: bizId, year_month: ym, seconds_used: 0, minutes_used: 0, session_count: 0, cost_usd: 0 },
      transaction: t,
    });
    const row = await QnoteUsage.findOne({
      where: { business_id: bizId, year_month: ym },
      lock: t.LOCK.UPDATE, transaction: t,
    });
    const newSeconds = Number(row.seconds_used || 0) + secs;
    row.seconds_used = newSeconds;
    row.minutes_used = Math.floor(newSeconds / 60);
    // ★ 2026-08-24 — 여태 cost_usd 는 0 으로 **초기화만** 되고 누적이 없었다.
    //   초는 세는데 돈은 안 세서, 원장을 봐도 STT 가 공짜처럼 보였다(운영 실측: 44분 사용 / $0.00).
    //   seconds 는 이미 billed 초(스테레오 2배 반영)라 그대로 분 환산해 곱한다.
    //   단가는 보정된 실단가를 우선 쓴다(60초 캐시라 세그먼트마다 DB 를 치지 않는다).
    const _rate = await require('../services/providerCredit').getDeepgramRate();
    //   ★ 2026-12-08 다국어 회의 — 한도 차감 초(secs, 언어 2개 = 1.5배)와 Deepgram 이 실제로 처리한 초(sttSecs, 스트림 수만큼)가 다르다.
    //     원가는 실제 처리 초로 센다(1.5배로 세면 원가가 25% 덜 잡힌다). sttSecs 가 없으면(옛 q-note) secs 그대로.
    row.cost_usd = Number(Number(row.cost_usd || 0) + ((sttSecs != null ? sttSecs : secs) / 60) * _rate).toFixed(4);
    if (seq === 0) row.session_count = Number(row.session_count || 0) + 1;  // 연결 최초 세그먼트 = 새 녹음 1건
    await row.save({ transaction: t });
    await t.commit();
    planEngine.invalidateBusinessCache(bizId);
    return { counted: true, seconds_used: newSeconds, minutes_used: Math.floor(newSeconds / 60) };
  } catch (e) {
    try { await t.rollback(); } catch (_) { /* already settled */ }
    throw e;
  }
}

// POST /api/internal/qnote/usage  { stream_id, segment_seq, session_id, business_id, user_id, seconds, is_stereo, stream_count?, stt_seconds? }
router.post('/qnote/usage', async (req, res, next) => {
  try {
    const b = req.body || {};
    const streamId = String(b.stream_id || '').slice(0, 36);
    const seq = Number(b.segment_seq);
    const bizId = Number(b.business_id);
    const secs = Math.max(0, Math.round(Number(b.seconds) || 0));
    // 다국어 회의(2026-12-08) — 언어 스트림 수 1~3 · 실제 처리 초는 한도 차감 초의 3배를 넘지 못한다(잘못된 값이 원가를 부풀리지 않게)
    const streamCount = Math.min(3, Math.max(1, Math.round(Number(b.stream_count) || 1)));
    const sttSecs = b.stt_seconds == null ? null : Math.min(secs * 3, Math.max(0, Math.round(Number(b.stt_seconds) || 0)));
    if (!streamId || !Number.isInteger(seq) || seq < 0 || !bizId) {
      return errorResponse(res, 'invalid_usage_payload', 400);
    }
    let result;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        result = await _attemptRecordUsage({
          streamId, seq, sessionId: Number(b.session_id) || 0, bizId,
          userId: Number(b.user_id) || 0, secs, isStereo: !!b.is_stereo, streamCount, sttSecs,
        });
        break;
      } catch (e) {
        if (_isTransientLockError(e) && attempt < 2) {
          await new Promise((r) => setTimeout(r, 40 * (attempt + 1)));
          continue;
        }
        throw e;
      }
    }
    return successResponse(res, result);
  } catch (err) { next(err); }
});

// flush 연속 실패 → platform_admin 알림 (best-effort, 운영 안정성 #8).
// POST /api/internal/qnote/alert  { user_id, business_id, message }
router.post('/qnote/alert', async (req, res, next) => {
  try {
    const b = req.body || {};
    await notifyPlatformAdmins({
      eventKind: 'feedback',
      title: 'Q Note 과금 기록 실패',
      body: `q-note STT usage flush 연속 실패 (user ${b.user_id || '?'}, business ${b.business_id || '?'}): ${String(b.message || '').slice(0, 200)}`,
    }).catch(() => {});
    return successResponse(res, { alerted: true });
  } catch (err) { next(err); }
});

// ─── PDF 렌더 헬스체크 (#253 재발 검출) ───
//
// 왜 HTTP 엔드포인트인가:
//   운영의 헤드리스 Chrome 공유 라이브러리 경로(LD_LIBRARY_PATH)는 백엔드 .env 에 있고,
//   dotenv 가 process.env 에 넣어야 puppeteer 가 띄우는 chrome **자식 프로세스가 상속**한다.
//   즉 실제로 PDF 를 서빙하는 **백엔드 프로세스 자신이 렌더해야** 운영 상태를 정확히 잰다.
//   별도 `node -e` 프로세스로 재면 환경이 달라 거짓 PASS/FAIL 이 난다.
//
// #253: 운영에만 라이브러리가 없어 pdfService(단일 착지점) 하나가 죽었고,
//   공개 미리보기·청구서·문서·Q info·보고서·정기청구 메일 PDF 6개 기능이 동시에 500 이었다.
//   dev 는 e2e 하니스 때문에 라이브러리가 있어 코드 검증으로는 영원히 안 잡히는 계열.
//
// 인증: 파일 상단 router.use(requireInternalKey) 가 자동 적용 (x-internal-api-key).
// rate-limit: chrome 렌더는 비싸다. internal 라우트엔 req.user 가 없으므로 고정키 캡.
const pdfHealthLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: () => 'internal-health-pdf',
  message: { success: false, message: 'too_many_requests' },
});

// GET /api/internal/health/pdf → 고정 HTML 을 실제로 렌더해 %PDF- 매직 확인
router.get('/health/pdf', pdfHealthLimiter, async (req, res, next) => {
  try {
    const { renderPdfFromHtml } = require('../services/pdfService');
    const html = '<html><body><h1>PlanQ PDF health</h1><p>renderer alive</p></body></html>';
    const pdf = await renderPdfFromHtml(html);
    const buf = Buffer.isBuffer(pdf) ? pdf : Buffer.from(pdf);
    const magicOk = buf.slice(0, 5).toString('latin1') === '%PDF-';
    if (!magicOk || buf.length < 1000) {
      return errorResponse(res, `pdf_invalid — bytes=${buf.length} magic=${buf.slice(0, 5).toString('latin1')}`, 500);
    }
    return successResponse(res, { bytes: buf.length, magic_ok: true });
  } catch (err) {
    // 렌더 실패는 500 으로 표면화 — 헬스체크가 판정할 수 있어야 한다(조용한 통과 금지).
    return errorResponse(res, `pdf_render_failed — ${String(err.message || err).slice(0, 300)}`, 500);
  }
});

// GET /api/internal/health/imagegate — 이미지 보안 Stage 2a 관측(docs/IMAGE_STAGE2_DECISIONS.md §4).
//   gate_on · 끈 시각 · 거부 수(anon/expired/other_user) · **최근 24h 세션 사용자 막힘 수**(= 켜서 깨진 것).
router.get('/health/imagegate', async (req, res, next) => {
  try {
    return successResponse(res, await require('../middleware/imageViewer').imageGateStats());
  } catch (err) { next(err); }
});

// ─── 실시간 방송 대리 (#439) ───
// POST /api/internal/broadcast  { emits: [{ rooms: [..], except?: [..], event, payload }] }  (옛 모양 { room } 도 받는다)
//   socket.io 가 없는 같은 서버의 다른 프로세스(MCP :3005 — AI 에이전트 도구)가 행동 계층의 방송을 여기로 넘긴다
//   (services/remoteIo.js). 인증은 파일 상단 requireInternalKey(루프백 + 키).
//   ★ except 를 꼭 실어 그대로 적용한다(2026-11-03) — 숨은 프로젝트 방송은 «볼 수 있는 사람 방엔 행, 나머지엔 신호만» 이라
//     except 를 빼면 볼 수 없는 사람에게 행이 간다. 방 배열은 한 번의 emit 으로(소켓 중복 수신 없음).
// ★ 방 이름은 우리가 쓰는 모양만 받는다 — 키가 있는 같은 서버 프로세스라도 임의 방(전체 방송 등)으로 쏘지 못하게.
//   이벤트 이름도 형식만 본다(`task:new`·`inbox:refresh` …). 한 번에 50건까지.
const BROADCAST_ROOM = /^(business|project|user|conv|task):\d+(:client|:staff)?$/;
const BROADCAST_EVENT = /^[a-z_]+:[a-z_:-]+$/;
// 500개를 넘으면 자르지 않고 null(= 그 줄 버림) — except 를 자르면 잘린 뒤 사람에게 넓은 쪽 줄이 간다(Fable 2026-11-03 비차단 2).
const roomList = (v) => { const a = Array.isArray(v) ? v : (typeof v === 'string' ? [v] : []); return a.length > 500 ? null : a; };
// audit-exempt: 실시간 신호 중계 — 데이터를 바꾸지 않는다(변경 자체의 감사는 보낸 쪽 행동 계층이 남겼다)
router.post('/broadcast', (req, res) => {
  const emits = Array.isArray(req.body && req.body.emits) ? req.body.emits.slice(0, 50) : [];
  const io = req.app.get('io');
  let sent = 0;
  for (const e of emits) {
    if (!e || typeof e.event !== 'string') continue;
    if (!BROADCAST_EVENT.test(e.event) || e.event.length > 60) continue;
    const rooms = roomList(e.rooms ?? e.room);
    const except = roomList(e.except);
    // 하나라도 모양이 틀리면 그 줄 전체를 버린다 — 일부만 걸러 보내면 except 가 빠져 넓게 샌다.
    if (!rooms || !except) { console.warn('[internal/broadcast] room list over 500 — dropped', e.event); continue; }
    if (!rooms.length || !rooms.every((r) => typeof r === 'string' && BROADCAST_ROOM.test(r))) continue;
    if (!except.every((r) => typeof r === 'string' && BROADCAST_ROOM.test(r))) continue;
    if (io) {
      let target = io.to(rooms);
      if (except.length) target = target.except(except);
      target.emit(e.event, e.payload === undefined ? null : e.payload);
      sent += 1;
    }
  }
  return successResponse(res, { sent });
});

// ─── Q note AI 사용량 → 실비 장부(ai_usage_daily) + 브레이크 상태 ───
// POST /api/internal/ai-usage  { items: [{ purpose, model, calls, tokens_in, tokens_cached, tokens_out, business_id?, user_id? }] }
//   Q note(Python)는 게이트웨이(services/llm.js)를 안 지나므로 직접 모아 60초마다 보낸다. 금액은 여기서 같은 단가표로 센다
//   (Python 에 단가표를 두지 않는다 — Fable 23). items 가 비어도 된다(브레이크 상태만 묻기).
//   응답 hard_blocked=true 면 Q note 는 다듬기·번역을 건너뛴다(받아쓰기는 그대로). Q note 는 1차에서는 안 멈춘다(고객이 분으로 내는 본체 — Fable 21).
router.post('/ai-usage', async (req, res, next) => { // audit-exempt: 사용량 집계만(사용자 데이터 변경 없음)
  try {
    const aiBudget = require('../services/aiBudget');
    const items = Array.isArray(req.body && req.body.items) ? req.body.items.slice(0, 500) : [];
    let accepted = 0;
    for (const it of items) {
      if (!it || typeof it !== 'object') continue;
      const purpose = String(it.purpose || 'qnote').replace(/[^a-z0-9_]/gi, '').slice(0, 40) || 'qnote';
      const model = String(it.model || 'unknown').replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 60) || 'unknown';
      aiBudget.record({
        source: 'qnote', purpose, model,
        businessId: it.business_id, userId: it.user_id,
        calls: it.calls == null ? 1 : it.calls, blockedCalls: it.blocked_calls,
        tokensIn: it.tokens_in, tokensCached: it.tokens_cached, tokensOut: it.tokens_out,
      });
      accepted += 1;
    }
    return successResponse(res, { accepted, hard_blocked: aiBudget.hardBlocked(), ...aiBudget.snapshot() });
  } catch (err) { next(err); }
});

module.exports = router;
