// services/loginCode.js — 이메일 6자리 코드 로그인의 **판정 한 곳** (2026-12-16)
//
// 설계 docs/EMAIL_CODE_LOGIN_DESIGN.md · Fable 설계 FIX 6건 반영:
//   1 오답 세기는 조건부 UPDATE 하나(동시 요청이 같은 attempts 를 읽고 무제한으로 맞혀 보는 길을 닫는다)
//   2 사람당 24시간 오답 10회 → 24시간 코드 로그인만 쉼(비번·구글·애플은 그대로) · 쉬는 동안 요청은 같은 200 · 메일 0
//   3 확인 실패는 한 가지 답(없음·만료·씀·잠김·틀림 구별 없음) · 요청은 응답 뒤에 DB·메일(시간으로 가입 여부를 읽지 못하게)
//   4 이메일 인증 전 계정을 코드로 처음 증명하면 — 기존 로그인 전부 끊고 비밀번호도 무효(남이 그 주소로 먼저 가입해 둔 계정 가로채기 방지)
//   5 비번 재설정·이메일 변경 때 살아 있는 코드 폐기 + 확인 때 «보낸 주소 == 지금 주소»
//   (6 운영 req.ip 실측은 배포 전 확인 — 코드가 아니다)
const crypto = require('crypto');
const { Op } = require('sequelize');

const TTL_MIN = 10;
const MAX_ATTEMPTS = 5;
const USER_FAIL_CAP = 10;            // 24시간 오답 합계
const USER_FAIL_WINDOW_MS = 24 * 60 * 60 * 1000;
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const USER_REQ_PER_HOUR = 5;          // 계정당 시간당 코드 메일(악센트 변형으로 문자열 한도를 피해도 여기서 멈춘다)

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
function hmacKey() {
  return crypto.createHmac('sha256', String(process.env.JWT_SECRET || '')).update('planq-login-code-v1').digest();
}
const codeHmac = (challengeHash, code) => crypto.createHmac('sha256', hmacKey()).update(`${challengeHash}:${code}`).digest('hex');
const normEmail = (e) => String(e || '').trim().toLowerCase();
const isEmailShape = (e) => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

// 화면이 들고 있는 열쇠 — 32바이트 base64url(43자). 형식이 다르면 DB 를 보지 않는다.
const CHALLENGE_RE = /^[A-Za-z0-9_-]{43}$/;
const newChallenge = () => crypto.randomBytes(32).toString('base64url');
const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

function loginable(user) {
  return !!user && user.status === 'active' && !user.is_ai && !user.is_guest;
}

// 24시간 오답 합계 — 행의 attempts 는 «맞혀 본 횟수»(맞힌 1회 포함)라 used 행은 1을 뺀다.
//   purpose 로 가른다 — «본인 확인» 을 틀린 것이 이메일 코드 로그인을 쉬게 하지 않는다(그 반대도). docs/ACCOUNT_SECURITY_DESIGN.md FIX-10
async function recentFailures(userId, transaction, purpose = 'login') {
  const { LoginCode } = require('../models');
  const rows = await LoginCode.findAll({
    where: { user_id: userId, purpose, created_at: { [Op.gt]: new Date(Date.now() - USER_FAIL_WINDOW_MS) } },
    attributes: ['attempts', 'consumed_reason'], raw: true, transaction,
  });
  return rows.reduce((n, r) => n + Math.max(0, Number(r.attempts) - (r.consumed_reason === 'used' ? 1 : 0)), 0);
}
async function coolingDown(userId, transaction, purpose) { return (await recentFailures(userId, transaction, purpose)) >= USER_FAIL_CAP; }

/**
 * 요청 — 화면에 돌려줄 challenge 는 지금 만들고, DB·메일은 응답 뒤(job)에 한다.
 * 가입 여부와 상관없이 같은 모양을 돌려준다.
 */
function prepareRequest({ email, ip, lang, purpose = 'login', did = null }) {
  const challenge = newChallenge();
  const job = async () => {
    const { User, LoginCode } = require('../models');
    const clean = normEmail(email);
    if (!isEmailShape(clean)) return { sent: false, why: 'shape' };
    const found = await User.findOne({ where: { email: clean } });
    if (!loginable(found)) return { sent: false, why: 'no_account' };
    // ★ 한 사람의 요청은 한 줄로 세운다 — 사람 행을 잠그고 «쉼·시간당 상한·이전 코드 닫기·새 코드» 를 한 트랜잭션에서
    //   (Fable 완료 검증 차단 3: 동시 요청 5개에 살아 있는 코드가 3개였다).
    //   ★ 시간당 상한은 **계정으로** 센다 — 입력 문자열로만 세면 악센트 변형(víctim@)이 같은 계정을 찾아 상한을 넘었다(차단 2).
    //   계정 주소(user.email)로 보낸 행만 로그인이 되므로 email_hash 도 입력이 아니라 계정 주소로 남긴다.
    const { sequelize } = require('../config/database');
    const code = newCode();
    const issued = await sequelize.transaction(async (t) => {
      const user = await User.findByPk(found.id, { lock: t.LOCK.UPDATE, transaction: t });
      if (!loginable(user)) return null;
      if (await coolingDown(user.id, t, purpose)) return null;
      const lastHour = await LoginCode.count({ where: { user_id: user.id, purpose, created_at: { [Op.gt]: new Date(Date.now() - 60 * 60 * 1000) } }, transaction: t });
      if (lastHour >= USER_REQ_PER_HOUR) return null;
      await LoginCode.update({ consumed_at: new Date(), consumed_reason: 'superseded' },
        { where: { user_id: user.id, purpose, consumed_at: null }, transaction: t });
      await LoginCode.destroy({ where: { user_id: user.id, purpose, created_at: { [Op.lt]: new Date(Date.now() - KEEP_MS) } }, transaction: t });
      const challengeHash = sha256(challenge);
      await LoginCode.create({
        user_id: user.id, purpose, login_device_id: did, challenge_hash: challengeHash, code_hmac: codeHmac(challengeHash, code),
        email_hash: sha256(normEmail(user.email)), expires_at: new Date(Date.now() + TTL_MIN * 60_000), ip: String(ip || '').slice(0, 64),
      }, { transaction: t });
      return user;
    });
    if (!issued) return { sent: false, why: 'held' };
    const user = issued;
    // 개발 서버에서 코드를 볼 길 — 운영(NODE_ENV=production)에서는 어떤 경우에도 찍지 않는다(로그인 코드 노출 금지).
    //   비운영에서 메일이 실제로 안 나가면(emailService ① 발송 정지와 같은 술어 · 또는 SMTP 미설정) 서버 기록에 찍는다.
    //   2026-12-17: dev 는 SMTP_HOST 가 있어 «!SMTP_HOST» 만 보던 옛 조건으로는 코드를 볼 길이 없었다.
    const mailOff = require('./emailService').emailSendingDisabled() || !process.env.SMTP_HOST;
    if (process.env.NODE_ENV !== 'production' && mailOff) {
      console.log(`[DEV-LOGIN-CODE] user_id=${user.id} code=${code}`);
    }
    const mail = require('./loginCodeMail');
    await (purpose === 'step_up' ? mail.sendStepUpCodeEmail : mail.sendLoginCodeEmail)({
      to: user.email, code, ttlMinutes: TTL_MIN, name: user.name, lang: user.language || lang,
    }).catch(() => false);
    return { sent: true, userId: user.id };
  };
  return { challenge, ttlMinutes: TTL_MIN, job };
}

/** 확인 — 성공이면 { ok:true, user }, 아니면 { ok:false } 하나뿐(사유는 서버 안에서만 · 감사용). */
async function verify({ challenge, code, purpose = 'login', userId = null, did = null }) {
  const { User, LoginCode } = require('../models');
  const { sequelize } = require('../config/database');
  const fail = (why, user = null) => ({ ok: false, why, user });
  const c = String(code || '').trim();
  if (!CHALLENGE_RE.test(String(challenge || '')) || !/^\d{6}$/.test(c)) return fail('shape');
  const challengeHash = sha256(challenge);
  const row = await LoginCode.findOne({ where: { challenge_hash: challengeHash, purpose, ...(purpose === 'login' ? {} : { user_id: userId, login_device_id: did }) } });
  if (!row) { codeHmac(challengeHash, c); return fail('no_row'); }

  // ★ 한 사람의 확인도 한 줄로 — 사람 행을 잠그고 «쉼 판정 → 세기 → 비교 → 닫기» 를 한 트랜잭션에서.
  //   행마다 원자적으로 세도 쉼 판정(24시간 합계)을 먼저 읽으면 동시 요청이 10회 상한을 넘었다(Fable 완료 검증 차단 3: 15회).
  return sequelize.transaction(async (t) => {
    const user = await User.findByPk(row.user_id, { lock: t.LOCK.UPDATE, transaction: t });
    if (!user) return fail('no_user');
    if (await coolingDown(user.id, t, purpose)) return fail('cooldown', user);
    const [, meta] = await sequelize.query(
      `UPDATE login_codes SET attempts = attempts + 1
        WHERE id = ? AND consumed_at IS NULL AND attempts < ? AND expires_at > NOW()`,
      { replacements: [row.id, MAX_ATTEMPTS], transaction: t });
    const affected = typeof meta === 'number' ? meta : (meta && meta.affectedRows);
    if (!affected) return fail('dead', user);

    const expect = Buffer.from(row.code_hmac, 'hex');
    const got = Buffer.from(codeHmac(challengeHash, c), 'hex');
    if (expect.length !== got.length || !crypto.timingSafeEqual(expect, got)) {
      await sequelize.query(
        `UPDATE login_codes SET consumed_at = NOW(), consumed_reason = 'locked'
          WHERE id = ? AND consumed_at IS NULL AND attempts >= ?`, { replacements: [row.id, MAX_ATTEMPTS], transaction: t });
      return fail('bad_code', user);
    }
    const [, meta2] = await sequelize.query(
      `UPDATE login_codes SET consumed_at = NOW(), consumed_reason = 'used' WHERE id = ? AND consumed_at IS NULL`,
      { replacements: [row.id], transaction: t });
    const used = typeof meta2 === 'number' ? meta2 : (meta2 && meta2.affectedRows);
    if (!used) return fail('race', user);
    // FIX 5 — 보낸 주소가 지금 주소인가 · 계정을 지금 쓸 수 있나
    if (sha256(normEmail(user.email)) !== row.email_hash) return fail('email_changed', user);
    if (!loginable(user)) return fail('not_loginable', user);
    return { ok: true, user };
  });
}

/** 비번 재설정·이메일 변경 — 살아 있는 코드를 닫는다(FIX 5). 로그인·본인 확인 두 용도 모두 — 주소·비밀번호가 바뀌었으면 둘 다 옛것이다. */
async function revokeForUser(userId) {
  if (!userId) return 0;
  const { LoginCode } = require('../models');
  const [n] = await LoginCode.update({ consumed_at: new Date(), consumed_reason: 'revoked' },
    { where: { user_id: userId, consumed_at: null } });
  return n;
}

/**
 * FIX 4 — 이메일 인증 전 계정을 코드로 처음 증명했다. 이 주소의 주인이 방금 확인됐으니
 * 그 전에 이 계정에 걸려 있던 것(살아 있는 로그인·비밀번호)은 주인이 만든 것이라는 보장이 없다 → 모두 끊는다.
 * 새 세션 발급(issueLoginSession) **전에** 부른다.
 */
async function claimUnverifiedAccount(req, user) {
  if (user.email_verified_at) return false;
  const bcrypt = require('bcryptjs');
  await require('./deviceRevoke').revokeAll(user.id, 'claimed', { rowReason: 'admin' });
  // 선점 가입자가 미리 만들어 둔 바깥 열쇠도 끊는다(Fable 완료 검증 비차단 — API 토큰·AI 앱 연결)
  const { ApiToken, AgentGrant } = require('../models');
  await ApiToken.update({ revoked_at: new Date() }, { where: { user_id: user.id, revoked_at: null } });
  await AgentGrant.update({ revoked_at: new Date(), revoked_reason: 'admin' }, { where: { user_id: user.id, revoked_at: null } });
  const unusable = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
  // OAuth 전용 표식($2a$12$oauth_no_password_set…)이면 그대로 둔다 — 그 표식은 다른 흐름(탈퇴 복구)이 읽는다.
  const isOauthOnly = String(user.password_hash || '').startsWith('$2a$12$oauth_no_password_set');
  await user.update({
    email_verified_at: new Date(), email_verify_token: null, email_verify_expires: null,
    ...(isOauthOnly ? {} : { password_hash: unusable }),
  });
  require('./auditService').logAudit(req, {
    action: 'user.email_verified', targetType: 'User', targetId: user.id, userId: user.id, businessId: null,
    newValue: { email: user.email, method: 'login_code', sessions_revoked: true, password_reset: !isOauthOnly },
  });
  // 주인에게 무슨 일이 있었는지 알린다 — 미인증인 채 써 온 사람은 비밀번호가 갑자기 안 되는 이유를 모른다(Fable 비차단 FIX 4 영향)
  require('./loginCodeMail').sendAccountClaimedEmail({
    to: user.email, name: user.name, lang: user.language, passwordReset: !isOauthOnly,
  }).catch(() => false);
  return true;
}

module.exports = {
  prepareRequest, verify, revokeForUser, claimUnverifiedAccount,
  TTL_MIN, MAX_ATTEMPTS, USER_FAIL_CAP,
  _test: { sha256, codeHmac, recentFailures },
};
