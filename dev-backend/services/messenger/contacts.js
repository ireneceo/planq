// 메신저 번호 연결 — 누가 연결할 수 있나 · 연결된 번호 · 코드 발송·확인 · 끊기 (설계 §3 · §11 B5).
//   ★ 연결할 수 있는 사람 = 활성 계정 + 유료(면제 포함) 워크스페이스의 직원 멤버십(대표·관리자·멤버)이 하나라도, 또는 체험 중 워크스페이스의 대표(v3 A-2a). 고객·게스트·Cue·무료만인 계정은 아니다.
const { Op } = require('sequelize');
const crypto = require('crypto');
const { normalizePhone, maskPhone, phoneHash, codeHash } = require('./phone');

const CODE_TTL_MIN = 10;
const CODE_MAX_ATTEMPTS = 5;
const STAFF_ROLES = ['owner', 'admin', 'member'];

const TRIAL_USER_DAILY = 3;
const TRIAL_PLATFORM_DAILY_DEFAULT = 50;

/** 연결 자격과 갈래 — 'paid'(유료·면제 워크스페이스 직원) / 'trial'(체험 중 대표 — 좁힘) / null */
async function eligibility(userId) {
  const { User, BusinessMember, Business } = require('../../models');
  const u = await User.findByPk(userId, { attributes: ['id', 'status', 'is_guest', 'is_ai', 'email_verified_at'] });
  if (!u || u.status !== 'active' || u.is_guest || u.is_ai) return null;
  const ms = await BusinessMember.findAll({ where: { user_id: userId, removed_at: null, role: { [Op.in]: STAFF_ROLES } }, attributes: ['business_id'] });
  // 유료(면제 포함) 워크스페이스의 직원 — 코드 발송이 남의 번호로 가는 유일한 길이라 결제가 문을 지킨다(B-2)
  const { paidStatus } = require('./paid');
  for (const m of ms) { if ((await paidStatus(m.business_id)).paid) return 'paid'; }
  // 체험 중 워크스페이스의 **대표** — 체험 종료 안내(v3 A-2a)를 받을 번호가 있어야 한다. 가입하면 바로 체험이라 좁힌다(Fable 완료 검증 차단 2):
  //   이메일 확인한 계정만 · 예약 술어와 같게(체험 중 ∧ 종료 전 ∧ 무료 아님 ∧ 면제 아님) · 체험 갈래 전용 하루 몫(verifyQuota).
  //   안 읽은 업무 알림은 체험 중 0통 그대로(escalation paidStatus).
  if (!u.email_verified_at) return null;
  const owned = await BusinessMember.findAll({ where: { user_id: userId, removed_at: null, role: 'owner' }, attributes: ['business_id'] });
  if (!owned.length) return null;
  const trials = await Business.findAll({
    where: { id: owned.map((m) => m.business_id), deleted_at: null, subscription_status: 'trialing', plan: { [Op.ne]: 'free' }, trial_ends_at: { [Op.gt]: new Date() } },
    attributes: ['id'],
  });
  const { isBillingExempt } = require('../billing');
  for (const b of trials) { if (!(await isBillingExempt(b.id))) return 'trial'; }
  return null;
}
const isEligibleAccount = async (userId) => !!(await eligibility(userId));

// 어느 워크스페이스든 대표인가 — 화면이 «결제·체험 안내 받기» 칸을 보일지
async function isOwnerSomewhere(userId) {
  const { BusinessMember } = require('../../models');
  return !!(await BusinessMember.findOne({ where: { user_id: userId, removed_at: null, role: 'owner' }, attributes: ['id'] }));
}

// 그 워크스페이스의 직원(대표·관리자·멤버)인가 — 알림 발송 때 워크스페이스마다 다시 본다
async function isStaffOf(userId, businessId) {
  const { BusinessMember, Business } = require('../../models');
  const m = await BusinessMember.findOne({ where: { user_id: userId, business_id: businessId, removed_at: null, role: { [Op.in]: STAFF_ROLES } }, attributes: ['id'] });
  if (m) return true;
  return !!(await Business.findOne({ where: { id: businessId, owner_id: userId, deleted_at: null }, attributes: ['id'] }));
}

async function activeContact(userId, channel) {
  const { MessengerContact } = require('../../models');
  return MessengerContact.findOne({
    where: { user_id: userId, channel, revoked_at: null, verified_at: { [Op.ne]: null } },
    order: [['id', 'DESC']],
  });
}

function publicView(row) {
  if (!row) return null;
  return {
    channel: row.channel,
    phone_masked: maskPhone(row.phone_e164),
    verified: !!row.verified_at,
    verified_at: row.verified_at,
    needs_check: !!row.needs_check,
  };
}

// 코드 발송 한도 — DB 로 센다(재시작 무관). 남의 번호로 코드를 계속 보내는 문을 막는다.
async function verifyQuota(userId, hash, branch = 'paid') {
  const { MessengerVerifyLog } = require('../../models');
  const now = Date.now();
  const day = new Date(now - 24 * 3600 * 1000);
  const minute = new Date(now - 60 * 1000);
  const sent = { status: { [Op.in]: ['sent', 'failed'] } }; // 실패·시간 초과도 실제로는 도착했을 수 있다 — 센다
  if (await MessengerVerifyLog.count({ where: { ...sent, user_id: userId, created_at: { [Op.gte]: minute } } }) >= 1) return 'rate_minute';
  if (await MessengerVerifyLog.count({ where: { ...sent, user_id: userId, created_at: { [Op.gte]: day } } }) >= 5) return 'rate_user_day';
  if (await MessengerVerifyLog.count({ where: { ...sent, phone_hash: hash, created_at: { [Op.gte]: day } } }) >= 3) return 'rate_phone_day';
  const platformMax = Number(process.env.MESSENGER_VERIFY_DAILY_MAX || 200);
  if (await MessengerVerifyLog.count({ where: { ...sent, created_at: { [Op.gte]: day } } }) >= platformMax) return 'rate_platform_day';
  // 체험 갈래는 따로 센다 — 가계정이 플랫폼 몫을 다 써서 유료 고객의 연결을 막지 못하게(Fable 차단 2-c)
  if (branch === 'trial') {
    if (await MessengerVerifyLog.count({ where: { ...sent, branch: 'trial', user_id: userId, created_at: { [Op.gte]: day } } }) >= TRIAL_USER_DAILY) return 'rate_user_day';
    const trialMax = Number(process.env.MESSENGER_VERIFY_TRIAL_DAILY_MAX || TRIAL_PLATFORM_DAILY_DEFAULT);
    if (await MessengerVerifyLog.count({ where: { ...sent, branch: 'trial', created_at: { [Op.gte]: day } } }) >= trialMax) return 'rate_platform_day';
  }
  return null;
}

/** 코드 받기 — 연결 전 행을 만들고(또는 갱신) 그 메신저로 6자리 코드를 보낸다. */
async function startConnect({ userId, channel, phoneInput, consent, lang }) {
  const { MessengerContact, MessengerVerifyLog } = require('../../models');
  const send = require('./send');
  if (!consent) return { error: 'consent_required', status: 400 };
  const branch = await eligibility(userId);
  if (!branch) return { error: 'not_eligible', status: 403 };
  // 인증 양식이 없으면 연결을 열지 않는다 — 보내 보고 실패해 채널 전체가 멈추지 않게(Fable 차단 1)
  if (!send.channelReady(channel) || !require('./templates').templateId(channel, 'verify')) return { error: 'channel_not_ready', status: 409 };
  const e164 = normalizePhone(phoneInput);
  if (!e164) return { error: 'invalid_phone', status: 400 };
  const hash = phoneHash(e164);
  const quota = await verifyQuota(userId, hash, branch);
  if (quota) return { error: quota, status: 429 };

  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  // 연결 전 행은 사람·채널마다 하나만 쓴다(검증된 연결은 확인 때까지 그대로 둔다)
  let row = await MessengerContact.findOne({ where: { user_id: userId, channel, verified_at: null, revoked_at: null }, order: [['id', 'DESC']] });
  const fields = {
    phone_e164: e164, phone_hash: hash, consent_at: new Date(),
    verify_code_hash: codeHash(userId, code), verify_expires_at: new Date(Date.now() + CODE_TTL_MIN * 60000), verify_attempts: 0,
  };
  if (row) await row.update(fields); else row = await MessengerContact.create({ user_id: userId, channel, ...fields });

  const r = await send.sendVerifyCode({ userId, channel, to: e164, code, lang });
  await MessengerVerifyLog.create({ user_id: userId, channel, phone_hash: hash, branch, status: r.ok ? 'sent' : (r.skipped ? 'skipped' : 'failed') });
  if (!r.ok) return { error: r.skipped || 'send_failed', status: r.skipped === 'dev_not_allowed' ? 403 : 502 };
  return { ok: true, phone_masked: maskPhone(e164), expires_in_sec: CODE_TTL_MIN * 60 };
}

/** 코드 확인 — 맞으면 연결. 같은 번호를 쓰던 다른 계정 연결은 끊는다(옛 계정에 앱 안 알림 1건). */
async function confirmConnect({ userId, channel, code, ioApp }) {
  const { MessengerContact } = require('../../models');
  const row = await MessengerContact.findOne({ where: { user_id: userId, channel, verified_at: null, revoked_at: null }, order: [['id', 'DESC']] });
  if (!row || !row.verify_code_hash) return { error: 'no_pending', status: 404 };
  if (!row.verify_expires_at || row.verify_expires_at < new Date()) return { error: 'code_expired', status: 410 };
  if (row.verify_attempts >= CODE_MAX_ATTEMPTS) return { error: 'too_many_attempts', status: 429 };
  if (!/^\d{6}$/.test(String(code || '')) || codeHash(userId, String(code)) !== row.verify_code_hash) {
    // 원자 증가 — 동시 요청으로 5번을 넘겨 맞혀 보지 못하게
    const [n] = await MessengerContact.update({ verify_attempts: require('sequelize').literal('verify_attempts + 1') },
      { where: { id: row.id, verify_attempts: { [Op.lt]: CODE_MAX_ATTEMPTS } } });
    if (!n) return { error: 'too_many_attempts', status: 429 };
    await row.reload({ attributes: ['id', 'verify_attempts'] });
    return { error: 'code_mismatch', status: 400, attempts_left: Math.max(0, CODE_MAX_ATTEMPTS - row.verify_attempts) };
  }
  const now = new Date();
  const takenFrom = [];
  await MessengerContact.sequelize.transaction(async (t) => {
    // 내 옛 연결(같은 채널) 정리 · 같은 번호를 쓰던 다른 계정 연결 끊기(ops 규칙 5 — 재등록 명시 정리)
    await MessengerContact.update({ revoked_at: now, revoked_reason: 'replaced' },
      { where: { user_id: userId, channel, revoked_at: null, id: { [Op.ne]: row.id } }, transaction: t });
    const others = await MessengerContact.findAll({ where: { phone_hash: row.phone_hash, channel, revoked_at: null, user_id: { [Op.ne]: userId } }, transaction: t });
    for (const o of others) { await o.update({ revoked_at: now, revoked_reason: 'taken_over' }, { transaction: t }); if (o.verified_at) takenFrom.push(o.user_id); }
    await row.update({ verified_at: now, verify_code_hash: null, verify_expires_at: null, verify_attempts: 0, fail_streak: 0, needs_check: false }, { transaction: t });
  });
  for (const uid of [...new Set(takenFrom)]) await tellTakenOver(uid, channel, ioApp);
  return { ok: true, contact: publicView(row) };
}

async function revoke({ userId, channel, reason = 'user' }) {
  const { MessengerContact } = require('../../models');
  const where = { user_id: userId, revoked_at: null };
  if (channel) where.channel = channel;
  const [n] = await MessengerContact.update({ revoked_at: new Date(), revoked_reason: reason, verify_code_hash: null }, { where });
  // 끊으면 그 채널 켜기도 끈다 — 다시 연결했을 때 예전 켜기가 저절로 살아나지 않게(사람이 다시 고른다)
  const { NotificationPref } = require('../../models');
  await NotificationPref.update({ enabled: false }, { where: { user_id: userId, channel: channel || { [Op.in]: ['kakao', 'whatsapp'] } } });
  return n;
}

async function tellTakenOver(userId, channel, ioApp) {
  try {
    const { notify } = require('../../routes/notifications');
    const { BusinessMember } = require('../../models');
    const m = await BusinessMember.findOne({ where: { user_id: userId, removed_at: null }, attributes: ['business_id'] });
    if (!m) return;
    const name = channel === 'kakao' ? { ko: '카카오톡', en: 'KakaoTalk' } : { ko: 'WhatsApp', en: 'WhatsApp' };
    await notify({
      userId, businessId: m.business_id, eventKind: 'system', ioApp,
      title: (lang) => (lang === 'en' ? `${name.en} alerts disconnected` : `${name.ko} 알림 연결이 끊겼어요`),
      body: (lang) => (lang === 'en' ? 'The same number was connected to another PlanQ account.' : '같은 번호가 다른 PlanQ 계정에 연결됐어요.'),
      link: '/business/settings/notifications', skipChannels: ['email', 'push'], suppressEscalation: true,
    });
  } catch (e) { console.warn('[messenger taken_over notify]', e.message); }
}

module.exports = { eligibility, isEligibleAccount, isOwnerSomewhere, isStaffOf, activeContact, publicView, startConnect, confirmConnect, revoke, verifyQuota, STAFF_ROLES };
