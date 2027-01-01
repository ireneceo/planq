// Web Push 라우트 — 사이클 J + 사이클 N+3 보완 (외부 점검 반영).
//
// frontend 흐름:
//   1) GET /api/push/vapid-public-key  — VAPID 공개키 가져오기
//   2) navigator.serviceWorker.register('/sw.js')
//   3) PushManager.subscribe({ applicationServerKey: vapidPublicKey })
//   4) POST /api/push/subscribe (endpoint, p256dh, auth, user_agent)
//   5) 알림 도착하면 sw.js 가 showNotification
//
// 사이클 N+3 보완:
//  - /test 엔드포인트 per-user rate-limit (분당 5회) — push quota 폭주 방어
//  - subscribe endpoint URL 화이트리스트 (https + 알려진 push service 도메인만 허용)
//  - 같은 endpoint 가 다른 user 로 재등록될 때 옛 row 를 명시적으로 expired 마크 후 신규 row 생성
const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = require('express-rate-limit');
const { Op } = require('sequelize');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { PushSubscription } = require('../models');
const { getPublicKey, sendPushToUser } = require('../services/push_service');
const { markExpired, expiredEndpointOf } = require('../services/pushHealth');

// 같은 user 의 같은 push service host (web.push.apple.com / fcm.googleapis.com / ...) 의
// 다른 active sub 들 만료. 한 사용자가 한 host 당 active 1개만 유지.
// 시나리오: iOS Safari 가 갱신 시점에 새 endpoint 발급할 때 옛 endpoint 가 active 로 남아
//           같이 발송되어 OS 가 silent drop 하던 회귀 (사이클 N+13 박제).
// 다른 host (FCM vs Apple) 는 별개로 둠 — 한 사람이 Mac Chrome + iPhone Safari 동시 사용 OK.
function endpointHostOf(rawUrl) {
  try { return new URL(rawUrl).hostname.toLowerCase(); } catch { return null; }
}
async function expireSameHostZombies(userId, newEndpoint, keepId) {
  const host = endpointHostOf(newEndpoint);
  if (!host) return 0;
  const peers = await PushSubscription.findAll({
    where: {
      user_id: userId,
      expired_at: null,
      ...(keepId ? { id: { [Op.ne]: keepId } } : {}),
    },
  });
  let n = 0;
  for (const p of peers) {
    if (endpointHostOf(p.endpoint) === host) {
      await markExpired(p);
      n++;
    }
  }
  return n;
}

// 네이티브(APNs/FCM) 좀비 정리 — 같은 user × 같은 kind × 같은 device_name 의 다른 active row 만료.
//   iOS 재설치 시 새 device token 발급 → 옛 토큰 row 는 APNs 410 이 1차 정리하지만 발송 전 선제 정리.
//   device_name 없으면 skip (다기기 사용자 보호 — iPhone + iPad 동시 active 허용).
//   web push 의 expireSameHostZombies(host 기준)와 분리 — 네이티브는 host 개념이 없음.
async function expireNativeSiblings(userId, kind, deviceName, keepId) {
  if (!deviceName) return 0;
  const peers = await PushSubscription.findAll({
    where: {
      user_id: userId, kind, device_name: deviceName, expired_at: null,
      ...(keepId ? { id: { [Op.ne]: keepId } } : {}),
    },
  });
  let n = 0;
  for (const p of peers) {
    await markExpired(p);
    n++;
  }
  return n;
}

// 외부 점검 반영 — 알려진 push service 도메인 화이트리스트
// (Chromium / FCM / Mozilla / Apple / Microsoft Edge)
const ALLOWED_PUSH_HOSTS = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
  'wns2-by3p.notify.windows.com', '*.notify.windows.com',
];
// ── 한 기기 × 여러 계정 (docs/MULTI_ACCOUNT_DESIGN.md 7절 1) ──────────────────────────
//   같은 기기 주소(endpoint)에 **다른 사람** 행이 있으면: 그 사람이 이 기기 계정 묶음에 있으면 둘 다 유지,
//   아니면 종전대로 만료(기기 양도·공용 PC 보호). 묶음은 화면 말이 아니라 서버 서명 `device_proof`
//   (GET /api/auth/device-accounts 가 검증한 계정 목록, 60초)로만 안다 — 계정 쿠키는 /api/auth 경로라 여기엔 안 온다.
//   증명에 **요청한 본인이 없으면** 그 증명은 이 기기 것이 아니다 → 아무도 유지하지 않는다.
async function settleOtherUsers(req, endpoint) {
  const proof = require('../services/deviceAccounts').proofUids(req.body?.device_proof);
  const keep = proof.has(req.user.id) ? proof : new Set();
  // 범위: 워크스페이스가 아니라 **이 기기 주소** 하나(구독은 기기 단위 — business_id 는 비워 둔다, 2026-09-11)
  const others = await PushSubscription.findAll({
    where: { endpoint, user_id: { [Op.ne]: req.user.id }, expired_at: null },
    limit: 20,
  });
  let expired = 0; let kept = 0;
  for (const o of others) {
    if (keep.has(o.user_id)) { kept++; continue; }
    await markExpired(o);
    expired++;
  }
  return { expired, kept };
}

// 기기 주소가 바뀔 때 이 기기 다른 계정들의 구독을 새 주소로 옮긴다 (2026-11-12).
//   웹은 지금 계정이 24시간마다·수신 끊김·브라우저 교체 때 구독을 새로 받는다(주소가 바뀐다). 그때 지금 계정만 새 주소로
//   등록되고 다른 계정 행은 죽은 옛 주소에 남아 → 다음 발송 410 → 행 삭제 → 그 계정 알림이 조용히 끊겼다(«인스타처럼» 의 구멍).
//   옮기는 조건(셋 다): ①증명에 요청한 본인이 있다(이 기기 묶음) ②옛 주소에 본인의 행이 있다 — 살아 있거나 만료 표시로 남은 것(옛 주소가 이 기기 것)
//   ③옮길 행의 주인이 증명 안에 있다. 그 밖의 행은 건드리지 않는다(남의 다른 기기 구독을 끌어오지 않게).
async function carryCoAccounts(req, prevEndpoint, newEndpoint, fields) {
  if (!prevEndpoint || prevEndpoint === newEndpoint) return 0;
  const proof = require('../services/deviceAccounts').proofUids(req.body?.device_proof);
  if (!proof.has(req.user.id)) return 0;
  const mine = await PushSubscription.findOne({ where: { endpoint: prevEndpoint, user_id: req.user.id, expired_at: null } });
  if (!mine) {
    // 범위: 요청자 본인(user_id) 구독 행만 — 구독은 기기 단위라 business_id 가 없다(2026-09-11).
    // 내 행이 이미 만료됐어도(같은 계정을 다른 기기에서 열면 같은 host 좀비 규칙이 이 기기 행을 만료시킨다 → desync 재구독)
    //   그 주소가 이 기기 것이었다는 근거로 인정한다. 만료시킬 때 쓰는 식과 **정확히 같은** 값만(Fable 설계 판정 2026-11-12).
    //   410 으로 삭제돼 흔적이 없으면 근거가 없으니 옮기지 않는다.
    const expiredMine = await PushSubscription.findAll({
      where: { user_id: req.user.id, expired_at: { [Op.ne]: null }, endpoint: { [Op.startsWith]: 'expired:' } },
      attributes: ['id', 'endpoint'],
      order: [['id', 'DESC']],
      limit: 300,
    });
    if (!expiredMine.some((r) => r.endpoint === expiredEndpointOf({ id: r.id, endpoint: prevEndpoint }))) return 0;
  }
  const rows = await PushSubscription.findAll({
    where: { endpoint: prevEndpoint, user_id: { [Op.ne]: req.user.id }, expired_at: null },
    limit: 20,
  });
  let moved = 0;
  for (const r of rows) {
    if (!proof.has(r.user_id)) continue;
    const dup = await PushSubscription.findOne({ where: { endpoint: newEndpoint, user_id: r.user_id } });
    if (dup) {
      // 그 계정이 이미 새 주소에 있다 — 옛 행만 정리
      await markExpired(r);
      continue;
    }
    await r.update({ endpoint: newEndpoint, ...fields, expired_at: null, last_used_at: new Date() });
    moved++;
  }
  return moved;
}

function isAllowedEndpoint(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return ALLOWED_PUSH_HOSTS.some(h => {
      if (h.startsWith('*.')) return host.endsWith(h.slice(1));
      return host === h;
    });
  } catch {
    return false;
  }
}

// /test 만 별도 limiter — 본인 디바이스 폭주 발송 방어. 분당 5회.
//   keyGenerator: 인증된 user.id 기준 (IP 기준 X — NAT 뒤 여러 사용자 차단 방지)
const testPushLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  keyGenerator: (req) => req.user?.id ? `push-test-u${req.user.id}` : `push-test-ip${ipKeyGenerator(req.ip)}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'push test 너무 자주 호출했습니다. 1분 후 다시 시도하세요.' },
});

// 공개 — 인증 X (구독 시작 시점에는 user 토큰 있지만 publicKey 자체는 비밀 X)
router.get('/vapid-public-key', (req, res) => {
  const k = getPublicKey();
  if (!k) return errorResponse(res, 'push_disabled_no_vapid', 503);
  return successResponse(res, { publicKey: k });
});

// 구독 등록
router.post('/subscribe', authenticateToken, async (req, res, next) => {
  try {
    const { endpoint, keys, user_agent } = req.body || {};
    if (!endpoint || !keys?.p256dh || !keys?.auth) {
      return errorResponse(res, 'invalid_subscription', 400);
    }
    // p256dh 는 base64url 인코딩된 65 bytes 공개키 → 약 87 chars.
    // 짧으면 web-push 발송 시 "p256dh value should be 65 bytes long" 으로 실패해 모든 알림이 안 옴.
    // backend 에서 미리 차단해 좀비 row 누적 방지.
    if (typeof keys.p256dh !== 'string' || keys.p256dh.length < 80) {
      return errorResponse(res, 'invalid_p256dh', 400);
    }
    if (typeof keys.auth !== 'string' || keys.auth.length < 8) {
      return errorResponse(res, 'invalid_auth', 400);
    }
    // 화이트리스트 검증 — 임의 URL DB 저장 차단
    if (!isAllowedEndpoint(endpoint)) {
      return errorResponse(res, 'invalid_endpoint_host', 400);
    }
    // 같은 endpoint:
    //   - 같은 user → 갱신 (디바이스 같은 사람, 토큰 갱신)
    //   - 다른 user → 이 기기 계정 묶음이면 유지, 아니면 expired 마크(기기 양도/공용 PC) — settleOtherUsers 한 곳
    const others = await settleOtherUsers(req, endpoint);
    const prevEp = typeof req.body?.previous_endpoint === 'string' && isAllowedEndpoint(req.body.previous_endpoint)
      ? req.body.previous_endpoint : null;
    others.carried = await carryCoAccounts(req, prevEp, endpoint, { p256dh: keys.p256dh, auth: keys.auth });
    const existing = await PushSubscription.findOne({ where: { endpoint, user_id: req.user.id } });
    if (existing) {
      await existing.update({
        // ★ 2026-09-11 — 추측값(마지막 전환 워크스페이스)을 저장하지 않는다. 구독은 기기 단위이고 이 컬럼을 읽는 곳은 없다.
        business_id: existing.business_id || null,
        p256dh: keys.p256dh, auth: keys.auth,
        user_agent: user_agent || existing.user_agent,
        expired_at: null, last_used_at: new Date(), login_device_id: req.user.did || null,
      });
      // 같은 host 의 옛 active sub 들 (다른 endpoint) 자동 정리.
      // 사이클 N+13 — iOS Safari endpoint 갱신 시 옛 sub 가 active 로 남아
      //   같이 발송되고 OS 가 silent drop 하던 회귀 차단.
      const zombies = await expireSameHostZombies(req.user.id, endpoint, existing.id);
      return successResponse(res, { id: existing.id, updated: true, zombies_expired: zombies, others });
    }
    const row = await PushSubscription.create({
      user_id: req.user.id,
      business_id: null,   // 기기 단위 구독 — 워크스페이스를 추측해 적지 않는다(2026-09-11)
      endpoint,
      p256dh: keys.p256dh, auth: keys.auth,
      user_agent: user_agent || null,
      last_used_at: new Date(), login_device_id: req.user.did || null,   // 이 기기를 끊으면 같이 닫힌다
    });
    // 새 sub 등록 — 같은 host 의 옛 active sub 들 자동 만료.
    const zombies = await expireSameHostZombies(req.user.id, endpoint, row.id);
    return successResponse(res, { id: row.id, created: true, zombies_expired: zombies, others }, 'subscribed', 201);
  } catch (e) { next(e); }
});

// 네이티브 토큰 형식 (운영 안정성 규칙 8) — 깨진 토큰 저장 시 발송 시점 silent fail.
const validNativeToken = (kind, tok) => (kind === 'apns' ? /^[0-9a-fA-F]{64,200}$/.test(tok) : tok.length >= 100);

// 이 기기가 지금 보는 (계정, 워크스페이스)를 적는다 — 앱 아이콘 숫자 계산이 읽는다(services/appBadge).
//   못 들어가는 워크스페이스면 NULL. 같은 기기의 다른 계정 행은 NULL 로 비운다 → 값이 있는 행 = 켜져 있는 계정.
//   보는 곳이 바뀌면 앱이 아이콘을 스스로 고쳐 그리므로 last_badge(우리가 아는 위쪽 값)는 «모름» 으로 되돌린다.
async function saveNativeScope(row, viewBusinessId) {
  const { canEnter } = require('../services/workspaceMembership');
  const view = viewBusinessId && await canEnter(row.user_id, viewBusinessId) ? Number(viewBusinessId) : null;
  const changed = (row.view_business_id || null) !== view;
  // 범위: 이 기기 주소 하나(구독은 기기 단위)
  await PushSubscription.update({ view_business_id: null }, { where: { endpoint: row.endpoint, user_id: { [Op.ne]: row.user_id }, expired_at: null } });
  if (changed) {
    await row.update({ view_business_id: view });
    await PushSubscription.update({ last_badge: null }, { where: { endpoint: row.endpoint, expired_at: null } });
  }
  return view;
}

// 네이티브 구독 등록 (APNs/FCM) — Capacitor 앱이 device token 획득 후 호출.
//   endpoint 규약 `kind:device_token` 으로 저장(unique 재활용, §5.1). web push 좀비 로직(host 기준)은
//   비-URL endpoint 를 null 로 파싱해 자연 격리 → 네이티브 row 를 건드리지 않음.
router.post('/subscribe-native', authenticateToken, async (req, res, next) => {
  try {
    const { kind, device_token, device_name } = req.body || {};
    if (!['apns', 'fcm'].includes(kind)) return errorResponse(res, 'invalid_kind', 400);
    const tok = String(device_token || '');
    if (!validNativeToken(kind, tok)) return errorResponse(res, 'invalid_device_token', 400);
    const endpoint = `${kind}:${tok}`;
    const dname = (device_name || '').slice(0, 100) || null;

    // 같은 기기 토큰에 다른 사람 — 이 기기 계정 묶음이면 유지, 아니면 expired(기기 양도). settleOtherUsers 한 곳.
    const others = await settleOtherUsers(req, endpoint);
    const prevTok = String(req.body?.previous_device_token || '');
    const prevOk = validNativeToken(kind, prevTok);
    others.carried = await carryCoAccounts(req, prevOk ? `${kind}:${prevTok}` : null, endpoint, { device_token: tok });
    const existing = await PushSubscription.findOne({ where: { endpoint, user_id: req.user.id } });
    if (existing) {
      await existing.update({
        business_id: existing.business_id || null,
        kind, device_token: tok, device_name: dname || existing.device_name,
        user_agent: (req.headers['user-agent'] || '').slice(0, 500) || existing.user_agent,
        expired_at: null, last_used_at: new Date(), login_device_id: req.user.did || null,
      });
      if ('view_business_id' in req.body) await saveNativeScope(existing, req.body.view_business_id);   // 옛 번들은 안 보낸다 — 그대로 둔다
      const zombies = await expireNativeSiblings(req.user.id, kind, dname || existing.device_name, existing.id);
      return successResponse(res, { id: existing.id, updated: true, zombies_expired: zombies, others });
    }
    const row = await PushSubscription.create({
      user_id: req.user.id,
      business_id: null,   // 기기 단위 구독 — 추측값 저장 금지(2026-09-11)
      kind, endpoint, device_token: tok, device_name: dname,
      user_agent: (req.headers['user-agent'] || '').slice(0, 500) || null,
      last_used_at: new Date(), login_device_id: req.user.did || null,   // 이 기기를 끊으면 같이 닫힌다
    });
    if ('view_business_id' in req.body) await saveNativeScope(row, req.body.view_business_id);
    require('../services/badgeSync').forgetNativeUsers();   // 새 기기 — 5분 캐시를 기다리지 않게
    const zombies = await expireNativeSiblings(req.user.id, kind, dname, row.id);
    return successResponse(res, { id: row.id, created: true, zombies_expired: zombies, others }, 'subscribed', 201);
  } catch (e) { next(e); }
});

// 이 기기가 보는 워크스페이스·계정이 바뀌었다 — 앱이 부팅·전환 때 알린다. 본인 × 이 기기 행만.
// audit-exempt: 기기 화면 상태(보는 곳) 기록 — 업무 데이터가 아니고 앱을 켤 때마다 온다
router.put('/native-scope', authenticateToken, async (req, res, next) => {
  try {
    const { kind, device_token, view_business_id } = req.body || {};
    const tok = String(device_token || '');
    if (!['apns', 'fcm'].includes(kind)) return errorResponse(res, 'invalid_kind', 400);
    if (!validNativeToken(kind, tok)) return errorResponse(res, 'invalid_device_token', 400);
    const row = await PushSubscription.findOne({ where: { endpoint: `${kind}:${tok}`, user_id: req.user.id, expired_at: null } });
    if (!row) return successResponse(res, { updated: 0 });
    return successResponse(res, { updated: 1, view_business_id: await saveNativeScope(row, view_business_id) });
  } catch (e) { next(e); }
});

// 본인 디바이스 subscription 상태 — frontend 가 browser sub.endpoint 와 비교해 desync 감지용.
// (사이클 N+12 박제) browser 에는 sub 가 있는데 backend 에 active row 가 없는 desync 시나리오
// (좀비 자동 expire, 디바이스 양도, DB reset 등) 에서 frontend 가 자동 재구독 트리거할 수 있게.
router.get('/me', authenticateToken, async (req, res, next) => {
  try {
    const rows = await PushSubscription.findAll({
      where: { user_id: req.user.id, expired_at: null },
      attributes: ['id', 'endpoint', 'last_used_at', 'user_agent'],
      order: [['last_used_at', 'DESC']],
    });
    return successResponse(res, {
      count: rows.length,
      endpoints: rows.map(r => r.endpoint),
      subscriptions: rows.map(r => ({
        id: r.id, endpoint: r.endpoint, last_used_at: r.last_used_at, user_agent: r.user_agent,
      })),
    });
  } catch (e) { next(e); }
});

// 구독 해지 — endpoint 기준 (web) 또는 kind+device_token (네이티브). 현재 디바이스만.
router.delete('/subscribe', authenticateToken, async (req, res, next) => {
  try {
    const { endpoint, kind, device_token } = req.body || {};
    // 네이티브: kind+device_token 으로 endpoint 규약 재구성.
    const target = endpoint || (['apns', 'fcm'].includes(kind) && device_token ? `${kind}:${device_token}` : null);
    if (!target) return errorResponse(res, 'endpoint_required', 400);
    const row = await PushSubscription.findOne({ where: { endpoint: target, user_id: req.user.id } });
    if (!row) return errorResponse(res, 'not_found', 404);
    await row.destroy();
    return successResponse(res, { deleted: true });
  } catch (e) { next(e); }
});

// [진단 2026-06-15] delivery 측정 — SW 가 push 를 실제 받았는지 (익명, 토큰 없는 SW 호출).
//   서버 발송(201) 후 ack 가 오면 기기 SW 까지 도달, 안 오면 푸시중계~기기 구간에서 끊김.
router.post('/ack', (req, res) => {
  // 무인증 값이라 줄바꿈·제어문자를 지우고 길이를 묶어 남긴다 — 기록에 가짜 줄을 끼워 넣지 못하게(2026-10-09 보안점검).
  let diag = '';
  try { diag = req.query.d ? decodeURIComponent(String(req.query.d)) : ''; } catch { diag = '(bad)'; }
  diag = diag.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 200);
  const isMobile = /iPhone|Android|Mobile/i.test(req.headers['user-agent'] || '');
  console.log(`[push-ack] ${isMobile ? '📱MOBILE' : '💻DESKTOP'} diag=[${diag}] at ${new Date().toISOString()}`);
  res.json({ ok: true });
});

// 본인에게 테스트 push — rate-limit (분당 5회 per-user)
router.post('/test', authenticateToken, testPushLimiter, async (req, res, next) => {
  try {
    const result = await sendPushToUser(req.user.id, {
      title: 'PlanQ 알림 테스트',
      body: '구독이 정상 작동합니다.',
      link: '/inbox',
    }, { category: 'test' });
    return successResponse(res, result);
  } catch (e) { next(e); }
});

module.exports = router;
