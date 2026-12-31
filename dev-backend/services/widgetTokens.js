// 위젯 열쇠 판정·발급·회수 — **한 곳** (2026-12-08 · docs/IOS_WIDGET_DESIGN.md · Fable 설계 DESIGN-FIX)
//
//   발급  issue()            — 보통 로그인(JWT)한 앱이 부른다. 그 워크스페이스 **직원 멤버**(대표·관리자·멤버)만. 고객·ai·미수락 초대는 안 된다.
//                              같은 사람×기기의 살아 있는 행은 'rotated' 로 회수하고 새 행 — 기기 id 는 클라이언트 값이라 **남의 행은 건드리지 않는다**.
//   회수  revokeDevice()     — 앱 로그아웃·계정 전환 직전(옛 JWT 로).
//         revokeForUser()    — 로그인이 통째로 끊기는 곳(비밀번호 재설정·정지·계정 삭제·익명화)에서 부른다.
//                              ★ RefreshToken 을 사용자 단위로 회수하는 파일은 이 함수도 부른다 — guard-invariants --category=widgetrevoke.
//   판정  authenticate()     — 요청마다 열쇠 + 사람 상태 + **지금도** 직원 멤버 + 워크스페이스 살아 있음을 다시 본다.
//                              그래서 멤버 내보내기·워크스페이스 삭제는 행 회수 없이도 다음 요청부터 401 이다.
const crypto = require('crypto');
const { Op } = require('sequelize');
const { WidgetToken, User, BusinessMember, Business } = require('../models');

const TTL_DAYS = 30;
const PREFIX = 'planq_wgt_';
// 열쇠 종류 — 접두어와 행의 purpose 를 둘 다 본다. 'presence' = 뒤에서 하는 사무실 도착 확인 하나만(업무 내용은 못 연다).
const PREFIXES = { widget: PREFIX, presence: 'planq_prs_' };
const STAFF_ROLES = ['owner', 'admin', 'member'];

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

/** device_id — 앱이 만든 무작위 값. 모양만 본다(8~64자 영숫자·-·_). */
function normalizeDeviceId(v) {
  const s = typeof v === 'string' ? v.trim() : '';
  return /^[A-Za-z0-9_-]{8,64}$/.test(s) ? s : null;
}

/** 이 사람이 지금 이 워크스페이스의 직원 멤버인가 (고객·ai·미수락 초대·내보낸 멤버 제외). */
async function isStaffMember(userId, businessId) {
  const bm = await BusinessMember.findOne({
    where: { user_id: userId, business_id: businessId, removed_at: null, role: { [Op.in]: STAFF_ROLES } },
    attributes: ['id'],
  });
  return !!bm;
}

/**
 * 발급. 호출 전에 req.user(JWT) 가 있어야 한다.
 * @returns {{ ok:true, token, expires_at, business:{id,name} } | { ok:false, status, message }}
 */
//   act — 새 앱(«완료 체크» 단추가 있는 빌드)만 true 로 부른다. 위젯 열쇠 ∧ 스위치 켜짐일 때만 쓰기 칸(can_act)이 1.
async function issue({ userId, businessId, deviceId, purpose = 'widget', loginDeviceId = null, act = false }) {
  if (typeof purpose !== 'string' || !Object.hasOwn(PREFIXES, purpose)) return { ok: false, status: 400, message: 'invalid_purpose' };
  const bid = Number(businessId);
  const did = normalizeDeviceId(deviceId);
  if (!bid) return { ok: false, status: 400, message: 'business_id required' };
  if (!did) return { ok: false, status: 400, message: 'invalid_device_id' };
  const biz = await Business.findByPk(bid, { attributes: ['id', 'name', 'brand_name', 'deleted_at'] });
  if (!biz || biz.deleted_at) return { ok: false, status: 403, message: 'forbidden' };
  if (!(await isStaffMember(userId, bid))) return { ok: false, status: 403, message: 'forbidden' };
  // 도착 알림이 꺼진 곳·대상이 아닌 사람에게는 확인 열쇠를 주지 않는다 — 폰이 뒤에서 아무것도 하지 않는다
  if (purpose === 'presence' && !(await require('./attendanceArrival').enabledFor({ businessId: bid, userId }))) {
    return { ok: false, status: 409, message: 'arrival_off' };
  }

  const now = new Date();
  // 같은 사람 × 같은 기기의 살아 있는 열쇠 회수 — 워크스페이스를 바꿔 발급해도 기기당 하나만 산다.
  //   ★ 같은 종류끼리만 — purpose 를 빼면 확인 열쇠를 받는 순간 위젯이 로그아웃된다.
  await WidgetToken.update(
    { revoked_at: now, revoked_reason: 'rotated' },
    { where: { user_id: userId, device_id: did, purpose, revoked_at: null } },
  );
  const plaintext = `${PREFIXES[purpose]}${crypto.randomBytes(32).toString('base64url')}`;
  const expiresAt = new Date(now.getTime() + TTL_DAYS * 86400000);
  const canAct = act === true && purpose === 'widget' && require('./widgetTaskAction').enabled();
  const row = await WidgetToken.create({
    can_act: canAct,
    user_id: userId, business_id: bid, device_id: did, purpose, login_device_id: loginDeviceId,   // 이 기기를 끊으면 같이 닫힌다
    token_hash: sha256(plaintext), expires_at: expiresAt,
  });
  return {
    ok: true,
    id: row.id,
    token: plaintext,
    can_act: canAct,
    expires_at: expiresAt,
    business: { id: biz.id, name: biz.brand_name || biz.name },
  };
}

/** 이 사람 × 이 기기의 살아 있는 열쇠 회수(로그아웃·계정 전환) — 종류를 가리지 않고 둘 다. 회수한 행 수. */
async function revokeDevice({ userId, deviceId, reason = 'logout' }) {
  const did = normalizeDeviceId(deviceId);
  if (!did) return 0;
  const [n] = await WidgetToken.update(
    { revoked_at: new Date(), revoked_reason: reason },
    { where: { user_id: userId, device_id: did, revoked_at: null } },
  );
  return n;
}

/**
 * 이 사람의 모든 위젯 열쇠 회수 — 로그인이 통째로 끊기는 곳에서 부른다(비밀번호 재설정·정지·계정 삭제·익명화).
 * 실패해도 부른 쪽 흐름을 막지 않는다(요청 때 사람 상태를 다시 보므로 정지·삭제는 어차피 401) — 비밀번호 재설정은 이 회수가 유일한 끊는 길이라 로그를 남긴다.
 */
async function revokeForUser(userId, reason) {
  try {
    const [n] = await WidgetToken.update(
      { revoked_at: new Date(), revoked_reason: String(reason || 'admin').slice(0, 32) },
      { where: { user_id: Number(userId), revoked_at: null } },
    );
    return n;
  } catch (e) {
    console.error('[widget-tokens] revokeForUser 실패', userId, reason, e.message);
    return 0;
  }
}

/** 열쇠 하나 회수 — 도착 알림이 꺼졌을 때 그 확인 열쇠만. */
async function revokeToken(tokenId, reason) {
  await WidgetToken.update({ revoked_at: new Date(), revoked_reason: reason }, { where: { id: tokenId, revoked_at: null } });
}

/**
 * 위젯 열쇠 판정(purpose 로 어느 문의 열쇠인지 — 기본 위젯). 성공이면 { tokenId, userId, businessId, user } — user 는 계산에 쓸 칸만(DB 값).
 * 실패면 null (부르는 쪽이 401).
 */
async function authenticate(authorizationHeader, purpose = 'widget') {
  const m = String(authorizationHeader || '').match(/^Bearer\s+(\S+)$/i);
  if (!m || !m[1].startsWith(PREFIXES[purpose])) return null;
  const row = await WidgetToken.findOne({ where: { token_hash: sha256(m[1]), purpose, revoked_at: null } });
  if (!row) return null;
  if (new Date(row.expires_at) <= new Date()) return null;
  const user = await User.findByPk(row.user_id, { attributes: ['id', 'email', 'language', 'platform_role', 'status', 'anonymized_at'] });
  if (!user || user.status !== 'active' || user.anonymized_at) return null;
  const biz = await Business.findByPk(row.business_id, { attributes: ['id', 'name', 'brand_name', 'timezone', 'deleted_at'] });
  if (!biz || biz.deleted_at) return null;
  if (!(await isStaffMember(row.user_id, row.business_id))) return null;
  // 마지막 사용 — 1분에 한 번만 쓴다(위젯이 자주 부르면 행 쓰기가 늘어난다)
  if (!row.last_used_at || Date.now() - new Date(row.last_used_at).getTime() > 60000) {
    row.update({ last_used_at: new Date() }).catch(() => {});
  }
  return {
    tokenId: row.id,
    canAct: !!row.can_act && require('./widgetTaskAction').enabled(),   // «완료 체크» 를 누를 수 있나
    userId: row.user_id,
    businessId: row.business_id,
    business: { id: biz.id, name: biz.brand_name || biz.name, timezone: biz.timezone || 'Asia/Seoul' },
    // computeTodo·업무 판정에 넘길 사람 값 — 요청 본문·쿼리에서 오지 않는다(Fable 필수 4)
    user: { id: user.id, email: user.email, language: user.language || 'ko', platform_role: null },
  };
}

module.exports = { issue, revokeDevice, revokeToken, revokeForUser, authenticate, normalizeDeviceId, isStaffMember, TTL_DAYS, PREFIX };
