const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { requireStepUp } = require('../services/stepUp');
const securityNotice = require('../services/securityNotice');
const { User } = require('../models');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { sendVerificationCodeEmail } = require('../services/emailService');
const { perUserDaily } = require('../middleware/costGuard');

// 응답에서 절대 노출 금지인 민감 필드
// password_hash · refresh_token · reset_token · reset_token_expires · email_change_otp_hash
const { USER_SENSITIVE_FIELDS } = require('../utils/userFields');

const USERNAME_RE = /^[a-z0-9_-]{3,30}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_TTL_MIN = 10;
const OTP_LOCK_MIN = 60;
const OTP_MAX_ATTEMPTS = 5;
const RESERVED_USERNAMES = new Set([
  'admin', 'administrator', 'root', 'system', 'support', 'help', 'api',
  'planq', 'cue', 'null', 'undefined', 'me', 'profile', 'settings',
]);

function sha256(text) { return crypto.createHash('sha256').update(String(text)).digest('hex'); }
// ★ Math.random() 금지 — V8 은 xorshift128+ 라 같은 프로세스에서 몇 개만 관측하면
//   내부 상태가 복원되고 **이후 OTP 가 예측된다.** 이 OTP 는 "링크 소지자" 와 "메일 주소 소유자" 를
//   묶는 유일한 결합자다(법적 효력 있는 서명·이메일 소유 증명). CSPRNG 로 뽑는다.
function genOtp() { return String(crypto.randomInt(100000, 1000000)); }

// List users (platform admin)
router.get('/', authenticateToken, requireRole('platform_admin'), async (req, res, next) => {
  try {
    const users = await User.findAll({
      attributes: { exclude: USER_SENSITIVE_FIELDS },
      order: [['created_at', 'DESC']]
    });
    successResponse(res, users);
  } catch (error) {
    next(error);
  }
});

// ============================================
// GET /api/users/username-available?value=xxx
// 가용성 체크 — 본인 username 이거나 미사용이면 available=true
// (반드시 /:id 라우트보다 위에 둘 것 — 'username-available' 이 :id 에 매칭되지 않게)
// ============================================
router.get('/username-available', authenticateToken, async (req, res, next) => {
  try {
    const raw = String(req.query.value || '').toLowerCase().trim();
    if (!raw) return successResponse(res, { available: false, reason: 'empty' });
    if (!USERNAME_RE.test(raw)) return successResponse(res, { available: false, reason: 'invalid_format' });
    if (RESERVED_USERNAMES.has(raw)) return successResponse(res, { available: false, reason: 'reserved' });
    const me = await User.findByPk(req.user.id, { attributes: ['username'] });
    if (me?.username === raw) return successResponse(res, { available: true, reason: 'self' });
    const exists = await User.findOne({ where: { username: raw }, attributes: ['id'] });
    if (exists) return successResponse(res, { available: false, reason: 'taken' });
    return successResponse(res, { available: true });
  } catch (err) { next(err); }
});

// Get user by ID — 본인 또는 platform_admin 만. IDOR 차단.
router.get('/:id', authenticateToken, async (req, res, next) => {
  try {
    const targetId = parseInt(req.params.id, 10);
    if (Number.isNaN(targetId)) return errorResponse(res, 'invalid_id', 400);
    const isSelf = targetId === req.user.id;
    const isPlatformAdmin = require('../services/platformRole').isPlatformStaff(req);   // 사용자 관리 = 플랫폼 업무
    if (!isSelf && !isPlatformAdmin) return errorResponse(res, 'forbidden', 403);
    const user = await User.findByPk(targetId, {
      attributes: { exclude: USER_SENSITIVE_FIELDS }
    });
    if (!user) return errorResponse(res, 'User not found', 404);
    successResponse(res, user);
  } catch (error) {
    next(error);
  }
});

// Update user
router.put('/:id', authenticateToken, async (req, res, next) => {
  try {
    if (req.user.id !== parseInt(req.params.id) && !require('../services/platformRole').isPlatformStaff(req)) {
      return errorResponse(res, 'Insufficient permissions', 403);
    }

    const user = await User.findByPk(req.params.id);
    if (!user) return errorResponse(res, 'User not found', 404);

    const {
      name, name_localized, username, phone, avatar_url, language,
      bio, expertise, organization, job_title,
      language_levels, expertise_level,
      answer_style_default, answer_length_default,
      timezone, reference_timezones,
      date_format, time_format, week_start,
    } = req.body;
    const updates = {};

    // 이름 변경 — 즉시 적용 (verification 불필요)
    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) return errorResponse(res, 'name_required', 400);
      if (name.length > 100) return errorResponse(res, 'name_too_long', 400);
      updates.name = name.trim();
    }

    // 다국어 이름 — 사이클 F. 객체 형태 { ko, en, ja, zh, es }, 각 값은 string 또는 null.
    if (name_localized !== undefined) {
      if (name_localized !== null && (typeof name_localized !== 'object' || Array.isArray(name_localized))) {
        return errorResponse(res, 'invalid_name_localized', 400);
      }
      if (name_localized) {
        const allowed = ['ko', 'en', 'ja', 'zh', 'es'];
        const cleaned = {};
        for (const [k, v] of Object.entries(name_localized)) {
          if (!allowed.includes(k)) continue;
          if (v == null || v === '') continue;
          if (typeof v !== 'string' || v.length > 100) {
            return errorResponse(res, `name_localized_${k}_invalid`, 400);
          }
          cleaned[k] = v.trim();
        }
        updates.name_localized = Object.keys(cleaned).length ? cleaned : null;
      } else {
        updates.name_localized = null;
      }
    }

    // username 은 안전핀 — 한 번 정해지면 변경 불가 (회원가입 시 또는 마이그레이션 시 정해짐)
    // 기존 사용자가 username 이 비어있는 경우에만 1회 설정 허용.
    if (username !== undefined) {
      if (user.username) {
        // 이미 설정됨 → 변경 차단. 무시 (요청 본문에 포함되어도 silently ignore).
      } else {
        if (username === null || username === '') {
          return errorResponse(res, 'username_required', 400);
        }
        const u = String(username).toLowerCase().trim();
        if (!USERNAME_RE.test(u)) return errorResponse(res, 'invalid_username_format', 400);
        if (RESERVED_USERNAMES.has(u)) return errorResponse(res, 'username_reserved', 409);
        const existing = await User.findOne({ where: { username: u } });
        if (existing && existing.id !== user.id) return errorResponse(res, 'username_taken', 409);
        updates.username = u;
      }
    }

    if (phone !== undefined) updates.phone = phone;
    if (avatar_url !== undefined) updates.avatar_url = avatar_url;
    // 타임존 (IANA id — 자유형식 문자열로 저장, 포맷 검증만)
    if (timezone !== undefined) {
      if (timezone !== null && (typeof timezone !== 'string' || !/^[A-Za-z_+\-0-9]+(\/[A-Za-z_+\-0-9]+){0,2}$/.test(timezone))) {
        return errorResponse(res, 'Invalid timezone', 400);
      }
      updates.timezone = timezone || null;
    }
    if (reference_timezones !== undefined) {
      if (reference_timezones !== null && !Array.isArray(reference_timezones)) {
        return errorResponse(res, 'Invalid reference_timezones', 400);
      }
      const cleaned = (reference_timezones || [])
        .filter((t) => typeof t === 'string' && /^[A-Za-z_+\-0-9]+(\/[A-Za-z_+\-0-9]+){0,2}$/.test(t))
        .slice(0, 20);
      updates.reference_timezones = cleaned.length ? cleaned : null;
    }
    // 날짜·시간 표시 형식 — null(자동) 또는 허용값만. 모르는 값은 400(조용히 무시하면 저장된 줄 안다).
    for (const [key, val, allowed] of [
      ['date_format', date_format, ['ymd', 'mdy', 'dmy']],
      ['time_format', time_format, ['24h', '12h']],
      ['week_start', week_start, ['sun', 'mon']],
    ]) {
      if (val === undefined) continue;
      if (val !== null && !allowed.includes(val)) return errorResponse(res, `Invalid ${key}`, 400);
      updates[key] = val;
    }
    if (language !== undefined) {
      if (typeof language !== 'string' || !/^[a-z]{2}(-[A-Z]{2})?$/.test(language)) {
        return errorResponse(res, 'Invalid language code', 400);
      }
      updates.language = language;
    }
    // Q Note 답변 생성용 프로필 필드 (모두 선택)
    if (bio !== undefined) {
      if (bio !== null && typeof bio !== 'string') return errorResponse(res, 'Invalid bio', 400);
      if (bio && bio.length > 2000) return errorResponse(res, 'bio too long (max 2000)', 400);
      updates.bio = bio || null;
    }
    if (expertise !== undefined) {
      if (expertise !== null && typeof expertise !== 'string') return errorResponse(res, 'Invalid expertise', 400);
      if (expertise && expertise.length > 500) return errorResponse(res, 'expertise too long (max 500)', 400);
      updates.expertise = expertise || null;
    }
    if (organization !== undefined) {
      if (organization !== null && typeof organization !== 'string') return errorResponse(res, 'Invalid organization', 400);
      if (organization && organization.length > 200) return errorResponse(res, 'organization too long (max 200)', 400);
      updates.organization = organization || null;
    }
    if (job_title !== undefined) {
      if (job_title !== null && typeof job_title !== 'string') return errorResponse(res, 'Invalid job_title', 400);
      if (job_title && job_title.length > 100) return errorResponse(res, 'job_title too long (max 100)', 400);
      updates.job_title = job_title || null;
    }
    // 언어 레벨: { ko: { reading, speaking, listening, writing }, en: ... }
    if (language_levels !== undefined) {
      if (language_levels !== null && (typeof language_levels !== 'object' || Array.isArray(language_levels))) {
        return errorResponse(res, 'Invalid language_levels', 400);
      }
      const SKILLS = ['reading', 'speaking', 'listening', 'writing'];
      const cleaned = {};
      if (language_levels) {
        for (const [lang, block] of Object.entries(language_levels)) {
          if (!/^[a-z]{2}(-[A-Z]{2})?$/.test(lang)) continue;
          if (!block || typeof block !== 'object') continue;
          const out = {};
          for (const s of SKILLS) {
            const v = block[s];
            if (v == null) continue;
            const n = parseInt(v, 10);
            if (Number.isInteger(n) && n >= 1 && n <= 6) out[s] = n;
          }
          if (Object.keys(out).length) cleaned[lang] = out;
        }
      }
      updates.language_levels = Object.keys(cleaned).length ? cleaned : null;
    }
    if (expertise_level !== undefined) {
      if (expertise_level !== null && !['layman', 'practitioner', 'expert'].includes(expertise_level)) {
        return errorResponse(res, 'Invalid expertise_level', 400);
      }
      updates.expertise_level = expertise_level || null;
    }
    if (answer_style_default !== undefined) {
      if (answer_style_default !== null && typeof answer_style_default !== 'string') {
        return errorResponse(res, 'Invalid answer_style_default', 400);
      }
      if (answer_style_default && answer_style_default.length > 2000) {
        return errorResponse(res, 'answer_style_default too long (max 2000)', 400);
      }
      updates.answer_style_default = answer_style_default || null;
    }
    if (answer_length_default !== undefined) {
      if (answer_length_default !== null && !['short', 'medium', 'long'].includes(answer_length_default)) {
        return errorResponse(res, 'Invalid answer_length_default', 400);
      }
      updates.answer_length_default = answer_length_default || null;
    }

    // 약관 재동의 — TermsReacceptModal 에서 호출
    const { terms_accepted_at, terms_version, privacy_accepted_at, privacy_version } = req.body;
    if (terms_accepted_at !== undefined && terms_version !== undefined) {
      updates.terms_accepted_at = new Date(terms_accepted_at);
      updates.terms_version = terms_version;
    }
    if (privacy_accepted_at !== undefined && privacy_version !== undefined) {
      updates.privacy_accepted_at = new Date(privacy_accepted_at);
      updates.privacy_version = privacy_version;
    }

    // 감사용 — 실제로 바뀐 칸만. 옛/새 값은 신원·동의 칸만 싣는다(소개글·답변 스타일 같은 긴 자유글은 이름만).
    const norm = (v) => (v instanceof Date ? v.toISOString() : JSON.stringify(v ?? null));
    const changedKeys = Object.keys(updates).filter((k) => norm(user.get(k)) !== norm(updates[k]));
    const VALUE_KEYS = ['name', 'username', 'phone', 'language', 'timezone', 'terms_version', 'privacy_version'];
    const prevValues = Object.fromEntries(changedKeys.filter((k) => VALUE_KEYS.includes(k)).map((k) => [k, user.get(k) ?? null]));

    await user.update(updates);

    if (changedKeys.length) {
      require('../services/auditService').logAudit(req, { action: 'user.profile_update', targetType: 'User', targetId: user.id, businessId: null,
        oldValue: prevValues, newValue: { changed: changedKeys, ...Object.fromEntries(Object.keys(prevValues).map((k) => [k, user.get(k) ?? null])) } });
    }

    const updated = await User.findByPk(req.params.id, {
      attributes: { exclude: USER_SENSITIVE_FIELDS }
    });
    successResponse(res, updated);
  } catch (error) {
    next(error);
  }
});

// ============================================
// POST /api/users/:id/email-change-request
// 새 이메일 받음 → 6자리 OTP 생성·해시 저장 → 새 이메일에 발송
// body: { new_email }
// ============================================
// audit-exempt: 요청(인증 코드 발송)만 — 확정은 *-verify/*-confirm 라우트가 감사를 남긴다
router.post('/:id/email-change-request', authenticateToken, requireStepUp('email'), async (req, res, next) => {
  try {
    if (req.user.id !== parseInt(req.params.id, 10)) {
      return errorResponse(res, 'only_self', 403);
    }
    const user = await User.findByPk(req.user.id);
    if (!user) return errorResponse(res, 'user_not_found', 404);

    if (user.email_change_locked_until && user.email_change_locked_until > new Date()) {
      return errorResponse(res, 'locked', 423);
    }

    const newEmail = String(req.body?.new_email || '').toLowerCase().trim();
    if (!EMAIL_RE.test(newEmail)) return errorResponse(res, 'invalid_email_format', 400);
    if (/@system\.planq\.kr$/i.test(newEmail)) return errorResponse(res, 'email_reserved', 400);   // 시스템 계정 주소(Cue·서버 AI)
    if (newEmail === user.email) return errorResponse(res, 'same_as_current', 400);
    if (/^cue\+\d+@system\.planq\.kr$/.test(newEmail)) return errorResponse(res, 'reserved_email', 400);

    const dup = await User.findOne({ where: { email: newEmail } }) || await require('../services/securityLinks').isHeldEmail(newEmail, user.id);   // 되돌리기 기간의 옛 주소
    if (dup) return errorResponse(res, 'email_already_used', 409);

    const code = genOtp();
    const expiresAt = new Date(Date.now() + OTP_TTL_MIN * 60_000);
    await user.update({
      pending_email: newEmail,
      email_change_otp_hash: sha256(code),
      email_change_otp_expires_at: expiresAt,
      email_change_otp_attempts: 0,
    });

    const sent = await sendVerificationCodeEmail({
      to: newEmail,
      code,
      ttlMinutes: OTP_TTL_MIN,
      userName: user.name || '',
      lang: user.language,
    }).catch(() => false);

    if (!process.env.SMTP_HOST) {
      console.log(`[DEV-EMAIL-CHANGE] user_id=${user.id} new=${newEmail} code=${code}`);
    }

    return successResponse(res, {
      sent: !!sent,
      pending_email: newEmail,
      expires_at: expiresAt,
      ttl_minutes: OTP_TTL_MIN,
    });
  } catch (err) { next(err); }
});

// ============================================
// POST /api/users/:id/email-change-verify
// body: { code }
// → 검증 성공 시 email = pending_email 로 교체
// ============================================
router.post('/:id/email-change-verify', authenticateToken, requireStepUp('email'), async (req, res, next) => {
  try {
    if (req.user.id !== parseInt(req.params.id, 10)) {
      return errorResponse(res, 'only_self', 403);
    }
    const user = await User.findByPk(req.user.id);
    if (!user) return errorResponse(res, 'user_not_found', 404);

    if (user.email_change_locked_until && user.email_change_locked_until > new Date()) {
      return errorResponse(res, 'locked', 423);
    }
    if (!user.pending_email || !user.email_change_otp_hash || !user.email_change_otp_expires_at) {
      return errorResponse(res, 'no_pending_request', 400);
    }
    if (user.email_change_otp_expires_at < new Date()) {
      await user.update({
        pending_email: null, email_change_otp_hash: null,
        email_change_otp_expires_at: null, email_change_otp_attempts: 0,
      });
      return errorResponse(res, 'otp_expired', 410);
    }

    const code = String(req.body?.code || '').trim();
    if (!/^\d{6}$/.test(code)) return errorResponse(res, 'invalid_code_format', 400);

    if (sha256(code) !== user.email_change_otp_hash) {
      const attempts = user.email_change_otp_attempts + 1;
      const update = { email_change_otp_attempts: attempts };
      if (attempts >= OTP_MAX_ATTEMPTS) {
        update.email_change_locked_until = new Date(Date.now() + OTP_LOCK_MIN * 60_000);
        update.pending_email = null;
        update.email_change_otp_hash = null;
        update.email_change_otp_expires_at = null;
        update.email_change_otp_attempts = 0;
      }
      await user.update(update);
      return errorResponse(res,
        attempts >= OTP_MAX_ATTEMPTS ? 'locked' : 'invalid_code',
        attempts >= OTP_MAX_ATTEMPTS ? 423 : 400
      );
    }

    // 마지막 충돌 검증 (race)
    const dup = await User.findOne({ where: { email: user.pending_email } });
    if ((dup && dup.id !== user.id) || await require('../services/securityLinks').isHeldEmail(user.pending_email, user.id)) {
      await user.update({
        pending_email: null, email_change_otp_hash: null,
        email_change_otp_expires_at: null, email_change_otp_attempts: 0,
      });
      return errorResponse(res, 'email_already_used', 409);
    }

    const newEmail = user.pending_email;
    const oldEmail = user.email;
    await user.update({
      email: newEmail,
      email_verified_at: new Date(),
      pending_email: null,
      email_change_otp_hash: null,
      email_change_otp_expires_at: null,
      email_change_otp_attempts: 0,
      password_reset_token: null, password_reset_expires: null,   // 옛 주소로 간 재설정 링크도 닫는다
    });
    // 옛 주소로 보낸 이메일 로그인 코드는 닫는다(docs/EMAIL_CODE_LOGIN_DESIGN.md · Fable FIX 5 — 확인 때 주소 대조도 한다)
    await require('../services/loginCode').revokeForUser(user.id);

    // 감사 — 로그인 신원이 바뀌었다. 옛/새 주소를 남긴다(계정 복구·분쟁 때 유일한 근거).
    require('../services/auditService').logAudit(req, {
      action: 'user.email_change', targetType: 'User', targetId: user.id, businessId: null,
      oldValue: { email: oldEmail }, newValue: { email: newEmail },
    });
    // «보안» 이 켜진 사람 — 다른 기기는 로그아웃, 옛 주소로 되돌리기 메일(7일). 꺼진 사람은 종전 그대로.
    const token = await securityNotice.afterEmailChange(req, user, oldEmail);
    return successResponse(res, { email: newEmail, changed: true, ...(token ? { token } : {}) });
  } catch (err) { next(err); }
});

// ============================================
// POST /api/users/:id/email-verify-request
// 현재 primary 이메일이 미인증 상태일 때 — 그 이메일로 OTP 발송 (변경 없음, 인증만)
// email_change_otp_* 필드 재활용. pending_email 은 user.email 로 둠.
// ============================================
// audit-exempt: 요청(인증 코드 발송)만 — 확정은 *-verify/*-confirm 라우트가 감사를 남긴다
router.post('/:id/email-verify-request', authenticateToken, ...perUserDaily('otp-email', { perMin: 3, perDay: 20, message: '인증 메일 요청이 너무 잦습니다. 잠시 후 다시 시도하세요.' }), async (req, res, next) => {
  try {
    if (req.user.id !== parseInt(req.params.id, 10)) {
      return errorResponse(res, 'only_self', 403);
    }
    const user = await User.findByPk(req.user.id);
    if (!user) return errorResponse(res, 'user_not_found', 404);
    if (user.email_verified_at) return errorResponse(res, 'already_verified', 400);
    if (user.email_change_locked_until && user.email_change_locked_until > new Date()) {
      return errorResponse(res, 'locked', 423);
    }

    const code = genOtp();
    const expiresAt = new Date(Date.now() + OTP_TTL_MIN * 60_000);
    await user.update({
      pending_email: user.email,                // 자기 자신 — verify-confirm 에서 동일 이메일 검증
      email_change_otp_hash: sha256(code),
      email_change_otp_expires_at: expiresAt,
      email_change_otp_attempts: 0,
    });

    const sent = await sendVerificationCodeEmail({
      to: user.email,
      code,
      ttlMinutes: OTP_TTL_MIN,
      userName: user.name || '',
      lang: user.language,
    }).catch(() => false);

    if (!process.env.SMTP_HOST) {
      console.log(`[DEV-EMAIL-VERIFY] user_id=${user.id} email=${user.email} code=${code}`);
    }

    return successResponse(res, {
      sent: !!sent,
      email: user.email,
      expires_at: expiresAt,
      ttl_minutes: OTP_TTL_MIN,
    });
  } catch (err) { next(err); }
});

// ============================================
// POST /api/users/:id/email-verify-confirm
// body: { code }
// → 검증 성공 시 email_verified_at = now. email 변경 없음.
// ============================================
router.post('/:id/email-verify-confirm', authenticateToken, async (req, res, next) => {
  try {
    if (req.user.id !== parseInt(req.params.id, 10)) {
      return errorResponse(res, 'only_self', 403);
    }
    const user = await User.findByPk(req.user.id);
    if (!user) return errorResponse(res, 'user_not_found', 404);

    if (user.email_change_locked_until && user.email_change_locked_until > new Date()) {
      return errorResponse(res, 'locked', 423);
    }
    if (!user.email_change_otp_hash || !user.email_change_otp_expires_at) {
      return errorResponse(res, 'no_pending_request', 400);
    }
    if (user.email_change_otp_expires_at < new Date()) {
      await user.update({
        pending_email: null, email_change_otp_hash: null,
        email_change_otp_expires_at: null, email_change_otp_attempts: 0,
      });
      return errorResponse(res, 'otp_expired', 410);
    }

    const code = String(req.body?.code || '').trim();
    if (!/^\d{6}$/.test(code)) return errorResponse(res, 'invalid_code_format', 400);

    if (sha256(code) !== user.email_change_otp_hash) {
      const attempts = user.email_change_otp_attempts + 1;
      const update = { email_change_otp_attempts: attempts };
      if (attempts >= OTP_MAX_ATTEMPTS) {
        update.email_change_locked_until = new Date(Date.now() + OTP_LOCK_MIN * 60_000);
        update.pending_email = null;
        update.email_change_otp_hash = null;
        update.email_change_otp_expires_at = null;
        update.email_change_otp_attempts = 0;
      }
      await user.update(update);
      return errorResponse(res,
        attempts >= OTP_MAX_ATTEMPTS ? 'locked' : 'invalid_code',
        attempts >= OTP_MAX_ATTEMPTS ? 423 : 400
      );
    }

    await user.update({
      email_verified_at: new Date(),
      pending_email: null,
      email_change_otp_hash: null,
      email_change_otp_expires_at: null,
      email_change_otp_attempts: 0,
    });
    require('../services/auditService').logAudit(req, { action: 'user.email_verified', targetType: 'User', targetId: user.id, businessId: null, newValue: { email: user.email } });
    return successResponse(res, { email: user.email, verified: true });
  } catch (err) { next(err); }
});

// ============================================
// POST /api/users/:id/secondary-email-verify-request
// 현재 secondary 이메일이 미인증 상태일 때 — 그 이메일로 OTP 발송
// ============================================
// audit-exempt: 요청(인증 코드 발송)만 — 확정은 *-verify/*-confirm 라우트가 감사를 남긴다
router.post('/:id/secondary-email-verify-request', authenticateToken, requireStepUp('secondary_email'), ...perUserDaily('otp-email', { perMin: 3, perDay: 20, message: '인증 메일 요청이 너무 잦습니다. 잠시 후 다시 시도하세요.' }), async (req, res, next) => {
  try {
    if (req.user.id !== parseInt(req.params.id, 10)) {
      return errorResponse(res, 'only_self', 403);
    }
    const user = await User.findByPk(req.user.id);
    if (!user) return errorResponse(res, 'user_not_found', 404);
    if (!user.secondary_email) return errorResponse(res, 'no_secondary_email', 400);
    if (user.secondary_email_verified_at) return errorResponse(res, 'already_verified', 400);
    if (user.secondary_email_locked_until && user.secondary_email_locked_until > new Date()) {
      return errorResponse(res, 'locked', 423);
    }

    const code = genOtp();
    const expiresAt = new Date(Date.now() + OTP_TTL_MIN * 60_000);
    await user.update({
      pending_secondary_email: user.secondary_email,
      secondary_email_otp_hash: sha256(code),
      secondary_email_otp_expires_at: expiresAt,
      secondary_email_otp_attempts: 0,
    });

    const sent = await sendVerificationCodeEmail({
      to: user.secondary_email,
      code,
      ttlMinutes: OTP_TTL_MIN,
      userName: user.name || '',
      lang: user.language,
    }).catch(() => false);

    if (!process.env.SMTP_HOST) {
      console.log(`[DEV-SEC-VERIFY] user_id=${user.id} email=${user.secondary_email} code=${code}`);
    }

    return successResponse(res, {
      sent: !!sent,
      email: user.secondary_email,
      expires_at: expiresAt,
      ttl_minutes: OTP_TTL_MIN,
    });
  } catch (err) { next(err); }
});

// ============================================
// POST /api/users/:id/secondary-email-verify-confirm
// ============================================
router.post('/:id/secondary-email-verify-confirm', authenticateToken, requireStepUp('secondary_email'), async (req, res, next) => {
  try {
    if (req.user.id !== parseInt(req.params.id, 10)) {
      return errorResponse(res, 'only_self', 403);
    }
    const user = await User.findByPk(req.user.id);
    if (!user) return errorResponse(res, 'user_not_found', 404);

    if (user.secondary_email_locked_until && user.secondary_email_locked_until > new Date()) {
      return errorResponse(res, 'locked', 423);
    }
    if (!user.secondary_email_otp_hash || !user.secondary_email_otp_expires_at) {
      return errorResponse(res, 'no_pending_request', 400);
    }
    if (user.secondary_email_otp_expires_at < new Date()) {
      await user.update({
        pending_secondary_email: null, secondary_email_otp_hash: null,
        secondary_email_otp_expires_at: null, secondary_email_otp_attempts: 0,
      });
      return errorResponse(res, 'otp_expired', 410);
    }

    const code = String(req.body?.code || '').trim();
    if (!/^\d{6}$/.test(code)) return errorResponse(res, 'invalid_code_format', 400);

    if (sha256(code) !== user.secondary_email_otp_hash) {
      const attempts = user.secondary_email_otp_attempts + 1;
      const update = { secondary_email_otp_attempts: attempts };
      if (attempts >= OTP_MAX_ATTEMPTS) {
        update.secondary_email_locked_until = new Date(Date.now() + OTP_LOCK_MIN * 60_000);
        update.pending_secondary_email = null;
        update.secondary_email_otp_hash = null;
        update.secondary_email_otp_expires_at = null;
        update.secondary_email_otp_attempts = 0;
      }
      await user.update(update);
      return errorResponse(res,
        attempts >= OTP_MAX_ATTEMPTS ? 'locked' : 'invalid_code',
        attempts >= OTP_MAX_ATTEMPTS ? 423 : 400
      );
    }

    await user.update({
      secondary_email_verified_at: new Date(),
      pending_secondary_email: null,
      secondary_email_otp_hash: null,
      secondary_email_otp_expires_at: null,
      secondary_email_otp_attempts: 0,
    });
    await require('../services/backupEmails').put(user.id, user.secondary_email, { slot: 1 });   // 정본 = user_backup_emails 첫째 칸
    require('../services/auditService').logAudit(req, { action: 'user.secondary_email_verified', targetType: 'User', targetId: user.id, businessId: null, newValue: { secondary_email: user.secondary_email } });
    securityNotice.changedLater(req, user, { change: 'secondary_set' });
    return successResponse(res, { email: user.secondary_email, verified: true });
  } catch (err) { next(err); }
});

// ============================================
// POST /api/users/:id/secondary-email-change-request
// 보조 이메일 추가/변경. 새 이메일에 6자리 OTP 발송. verify 시 secondary_email 로 교체.
// body: { new_email }
// ============================================
// audit-exempt: 요청(인증 코드 발송)만 — 확정은 *-verify/*-confirm 라우트가 감사를 남긴다
router.post('/:id/secondary-email-change-request', authenticateToken, requireStepUp('secondary_email'), ...perUserDaily('otp-email', { perMin: 3, perDay: 20, message: '인증 메일 요청이 너무 잦습니다. 잠시 후 다시 시도하세요.' }), async (req, res, next) => {
  try {
    if (req.user.id !== parseInt(req.params.id, 10)) {
      return errorResponse(res, 'only_self', 403);
    }
    const user = await User.findByPk(req.user.id);
    if (!user) return errorResponse(res, 'user_not_found', 404);

    if (user.secondary_email_locked_until && user.secondary_email_locked_until > new Date()) {
      return errorResponse(res, 'locked', 423);
    }

    const newEmail = String(req.body?.new_email || '').toLowerCase().trim();
    if (!EMAIL_RE.test(newEmail)) return errorResponse(res, 'invalid_email_format', 400);
    if (newEmail === user.email) return errorResponse(res, 'same_as_primary', 400);
    if (newEmail === user.secondary_email) return errorResponse(res, 'same_as_current', 400);
    if (/^cue\+\d+@system\.planq\.kr$/.test(newEmail)) return errorResponse(res, 'reserved_email', 400);
    const refused = await require('../services/backupEmails').refuse(user, newEmail);
    if (refused === 'connected_mailbox') return errorResponse(res, refused, 400);

    // primary email 로 다른 사용자에게 잡혀있으면 충돌
    const dupPrimary = await User.findOne({ where: { email: newEmail } });
    if (dupPrimary && dupPrimary.id !== user.id) return errorResponse(res, 'email_already_used', 409);

    const code = genOtp();
    const expiresAt = new Date(Date.now() + OTP_TTL_MIN * 60_000);
    await user.update({
      pending_secondary_email: newEmail,
      secondary_email_otp_hash: sha256(code),
      secondary_email_otp_expires_at: expiresAt,
      secondary_email_otp_attempts: 0,
    });

    const sent = await sendVerificationCodeEmail({
      to: newEmail,
      code,
      ttlMinutes: OTP_TTL_MIN,
      userName: user.name || '',
      lang: user.language,
    }).catch(() => false);

    if (!process.env.SMTP_HOST) {
      console.log(`[DEV-SECONDARY-EMAIL] user_id=${user.id} new=${newEmail} code=${code}`);
    }

    return successResponse(res, {
      sent: !!sent,
      pending_email: newEmail,
      expires_at: expiresAt,
      ttl_minutes: OTP_TTL_MIN,
    });
  } catch (err) { next(err); }
});

// ============================================
// POST /api/users/:id/secondary-email-change-verify
// body: { code }
// → 검증 성공 시 secondary_email = pending_secondary_email 로 교체 + verified_at 마킹
// ============================================
router.post('/:id/secondary-email-change-verify', authenticateToken, requireStepUp('secondary_email'), async (req, res, next) => {
  try {
    if (req.user.id !== parseInt(req.params.id, 10)) {
      return errorResponse(res, 'only_self', 403);
    }
    const user = await User.findByPk(req.user.id);
    if (!user) return errorResponse(res, 'user_not_found', 404);

    if (user.secondary_email_locked_until && user.secondary_email_locked_until > new Date()) {
      return errorResponse(res, 'locked', 423);
    }
    if (!user.pending_secondary_email || !user.secondary_email_otp_hash || !user.secondary_email_otp_expires_at) {
      return errorResponse(res, 'no_pending_request', 400);
    }
    if (user.secondary_email_otp_expires_at < new Date()) {
      await user.update({
        pending_secondary_email: null, secondary_email_otp_hash: null,
        secondary_email_otp_expires_at: null, secondary_email_otp_attempts: 0,
      });
      return errorResponse(res, 'otp_expired', 410);
    }

    const code = String(req.body?.code || '').trim();
    if (!/^\d{6}$/.test(code)) return errorResponse(res, 'invalid_code_format', 400);

    if (sha256(code) !== user.secondary_email_otp_hash) {
      const attempts = user.secondary_email_otp_attempts + 1;
      const update = { secondary_email_otp_attempts: attempts };
      if (attempts >= OTP_MAX_ATTEMPTS) {
        update.secondary_email_locked_until = new Date(Date.now() + OTP_LOCK_MIN * 60_000);
        update.pending_secondary_email = null;
        update.secondary_email_otp_hash = null;
        update.secondary_email_otp_expires_at = null;
        update.secondary_email_otp_attempts = 0;
      }
      await user.update(update);
      return errorResponse(res,
        attempts >= OTP_MAX_ATTEMPTS ? 'locked' : 'invalid_code',
        attempts >= OTP_MAX_ATTEMPTS ? 423 : 400
      );
    }

    const newEmail = user.pending_secondary_email;
    const prevSecondary = user.secondary_email;
    const prevVerified = !!user.secondary_email_verified_at;
    await user.update({
      secondary_email: newEmail,
      secondary_email_verified_at: new Date(),
      pending_secondary_email: null,
      secondary_email_otp_hash: null,
      secondary_email_otp_expires_at: null,
      secondary_email_otp_attempts: 0,
    });
    await require('../services/backupEmails').put(user.id, newEmail, { slot: 1 });   // 정본 = user_backup_emails 첫째 칸(7일 뒤부터 계정 되찾기에 쓸 수 있다)
    // 사이클 N+51 — audit. 보조 이메일 변경 = 계정 복구 채널 변경 (보안 critical)
    require('../services/auditService').logAudit(req, {
      action: 'user.secondary_email_change',
      targetType: 'user',
      targetId: user.id,
      userId: user.id,
      oldValue: { secondary_email: prevSecondary },
      newValue: { secondary_email: newEmail, verified_at: user.secondary_email_verified_at },
    });

    securityNotice.changedLater(req, user, { change: 'secondary_set', oldSecondary: prevVerified ? prevSecondary : null });
    return successResponse(res, { secondary_email: newEmail, changed: true });
  } catch (err) { next(err); }
});

// ============================================
// DELETE /api/users/:id/secondary-email — 보조 이메일 제거
// ============================================
router.delete('/:id/secondary-email', authenticateToken, requireStepUp('secondary_email'), async (req, res, next) => {
  try {
    if (req.user.id !== parseInt(req.params.id, 10)) {
      return errorResponse(res, 'only_self', 403);
    }
    const user = await User.findByPk(req.user.id);
    if (!user) return errorResponse(res, 'user_not_found', 404);
    const prevSecondary = user.secondary_email;
    const prevVerified = !!user.secondary_email_verified_at;
    await user.update({
      secondary_email: null,
      secondary_email_verified_at: null,
      pending_secondary_email: null,
      secondary_email_otp_hash: null,
      secondary_email_otp_expires_at: null,
      secondary_email_otp_attempts: 0,
    });
    await require('../services/backupEmails').remove(user.id, { slot: 1 });   // 둘째가 있으면 첫째로 올라온다
    // 사이클 N+51 — audit. 보조 이메일 제거 (보안 critical)
    require('../services/auditService').logAudit(req, {
      action: 'user.secondary_email_remove',
      targetType: 'user',
      targetId: user.id,
      userId: user.id,
      oldValue: { secondary_email: prevSecondary },
    });
    if (prevSecondary) securityNotice.changedLater(req, user, { change: 'secondary_removed', oldSecondary: prevVerified ? prevSecondary : null });
    return successResponse(res, { removed: true });
  } catch (err) { next(err); }
});

// Suspend/Activate user (platform admin)
router.patch('/:id/status', authenticateToken, requireRole('platform_admin'), async (req, res, next) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) return errorResponse(res, 'User not found', 404);

    const { status } = req.body;
    if (!['active', 'suspended'].includes(status)) {
      return errorResponse(res, 'Invalid status', 400);
    }

    const prevStatus = user.status;
    await user.update({ status });
    // 정지하면 로그인·실시간·푸시·위젯 열쇠까지 전부 끊는다 — 다시 활성화해도 옛 로그인이 살아나지 않게(services/deviceRevoke 한 곳)
    if (status === 'suspended') await require('../services/deviceRevoke').revokeAll(user.id, 'suspended', { rowReason: 'admin' });
    // 사이클 N+51 — audit. platform admin 의 계정 상태 변경 (suspend/activate)
    require('../services/auditService').logAudit(req, {
      action: 'user.status_change',
      targetType: 'user',
      targetId: user.id,
      userId: req.user.id,
      oldValue: { status: prevStatus },
      newValue: { status, target_user_email: user.email },
    });
    successResponse(res, { id: user.id, status });
  } catch (error) {
    next(error);
  }
});

module.exports = router;

// ─── 프로필 사진 ────────────────────────────────────────────────────────────
//
// Irene 2026-09-14: *"이름들 앞에 아이콘들 … 사진 넣는 기능도 만들고."*
//
// ★ `users.avatar_url` 컬럼은 **이미 있었다**(모델·응답 여러 곳이 실어 나르고 있다).
//   없던 것은 **올리는 길과 보여주는 길**뿐이다. 컬럼을 새로 만들지 않는다.
// ★ 파일은 워크스페이스 스토리지에 넣지 않는다 — 프로필 사진은 **계정의 것**이고,
//   워크스페이스 쿼터에 잡히면 워크스페이스를 옮길 때 사진이 사라지는 모양이 된다.
// ★ 보는 범위: 본인 + **같은 워크스페이스 멤버**. 아무나 볼 수 있게 두지 않는다(사람 얼굴이다).
const multerLib = require('multer');
const pathLib = require('path');
const fsLib = require('fs');

const AVATAR_DIR = pathLib.join(__dirname, '..', 'uploads', 'avatars');
const AVATAR_MAX = 2 * 1024 * 1024;                       // 2MB — 얼굴 사진에 그 이상은 필요 없다
const AVATAR_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

const avatarUpload = multerLib({
  storage: multerLib.diskStorage({
    destination: (req, file, cb) => {
      if (!fsLib.existsSync(AVATAR_DIR)) fsLib.mkdirSync(AVATAR_DIR, { recursive: true });
      cb(null, AVATAR_DIR);
    },
    filename: (req, file, cb) => cb(null, `u${req.user.id}${AVATAR_EXT[file.mimetype] || '.img'}`),
  }),
  limits: { fileSize: AVATAR_MAX },
  fileFilter: (req, file, cb) => cb(null, !!AVATAR_EXT[file.mimetype]),
});

/** 이 사용자의 사진을 저 사용자가 볼 수 있는가 — 본인이거나 워크스페이스를 함께 쓰는 사이. */
async function canSeeAvatar(viewerId, targetId) {
  if (Number(viewerId) === Number(targetId)) return true;
  const { BusinessMember } = require('../models');
  const { Op } = require('sequelize');
  const mine = await BusinessMember.findAll({
    where: { user_id: viewerId, removed_at: null }, attributes: ['business_id'], raw: true,
  });
  if (!mine.length) return false;
  const shared = await BusinessMember.count({
    where: { user_id: targetId, removed_at: null, business_id: { [Op.in]: mine.map((m) => m.business_id) } },
  });
  return shared > 0;
}

function avatarPathOf(userId) {
  for (const ext of ['.jpg', '.png', '.webp']) {
    const p = pathLib.join(AVATAR_DIR, `u${userId}${ext}`);
    if (fsLib.existsSync(p)) return p;
  }
  return null;
}

// audit-exempt: 개인 표시(프로필 사진) — 권한·신원 변경 아님
router.post('/:id/avatar', authenticateToken,
  ...perUserDaily('avatar-upload', { perMin: 5, perDay: 50 }),
  (req, res, next) => {
    if (Number(req.params.id) !== Number(req.user.id)) return errorResponse(res, 'only_self', 403);
    avatarUpload.single('file')(req, res, (err) => {
      if (err) {
        // 크기 초과는 코드가 아니라 **문장**으로 말한다(2026-09-14 업로드 신고와 같은 계열)
        return errorResponse(res, err.code === 'LIMIT_FILE_SIZE' ? 'avatar_too_large' : 'upload_failed', 400);
      }
      if (!req.file) return errorResponse(res, 'image_only', 400);
      next();
    });
  },
  async (req, res, next) => {
    try {
      // ★ **내용이 정말 이미지인지 본다** (2026-09-14 자체 검증에서 찾은 구멍).
      //   multer 의 `fileFilter` 는 **브라우저가 말해 준 mimetype** 만 본다 — 보내는 쪽이 정하는 값이라
      //   `Content-Type: image/png` 을 붙인 아무 바이트나 저장됐다(실측: `<script>` 가 u5.png 로 저장됨).
      //   서빙은 `image/png` + `nosniff` 라 브라우저가 실행하지는 않지만, **저장 자체를 막는 것이 정석**이다.
      //   판정은 매직바이트 — 파일 앞부분 12바이트면 세 형식이 갈린다.
      const head = fsLib.readFileSync(req.file.path).subarray(0, 12);
      const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4E && head[3] === 0x47;
      const isJpg = head[0] === 0xFF && head[1] === 0xD8 && head[2] === 0xFF;
      const isWebp = head.subarray(0, 4).toString('ascii') === 'RIFF' && head.subarray(8, 12).toString('ascii') === 'WEBP';
      if (!isPng && !isJpg && !isWebp) {
        try { fsLib.unlinkSync(req.file.path); } catch { /* noop */ }
        return errorResponse(res, 'image_only', 400);
      }

      // 확장자가 바뀌면 옛 파일이 남는다 — 내 것 중 지금 것이 아닌 것은 지운다
      for (const ext of ['.jpg', '.png', '.webp']) {
        const p = pathLib.join(AVATAR_DIR, `u${req.user.id}${ext}`);
        if (p !== req.file.path && fsLib.existsSync(p)) { try { fsLib.unlinkSync(p); } catch { /* noop */ } }
      }
      // 캐시를 깨기 위해 버전을 붙인다 — 같은 주소면 브라우저가 옛 사진을 계속 쓴다
      const url = `/api/users/${req.user.id}/avatar?v=${Date.now()}`;
      await User.update({ avatar_url: url }, { where: { id: req.user.id } });
      return successResponse(res, { avatar_url: url }, 'uploaded');
    } catch (err) { next(err); }
  });

router.get('/:id/avatar', authenticateToken, async (req, res, next) => {
  try {
    const targetId = Number(req.params.id);
    if (!(await canSeeAvatar(req.user.id, targetId))) return errorResponse(res, 'not_allowed', 403);
    const p = avatarPathOf(targetId);
    if (!p) return errorResponse(res, 'avatar_not_found', 404);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    return res.sendFile(pathLib.resolve(p));
  } catch (err) { next(err); }
});

// audit-exempt: 개인 표시(프로필 사진) — 권한·신원 변경 아님
router.delete('/:id/avatar', authenticateToken, async (req, res, next) => {
  try {
    if (Number(req.params.id) !== Number(req.user.id)) return errorResponse(res, 'only_self', 403);
    const p = avatarPathOf(req.user.id);
    if (p) { try { fsLib.unlinkSync(p); } catch { /* noop */ } }
    await User.update({ avatar_url: null }, { where: { id: req.user.id } });
    return successResponse(res, { avatar_url: null }, 'deleted');
  } catch (err) { next(err); }
});
