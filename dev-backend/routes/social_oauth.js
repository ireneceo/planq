// SNS 계정 연결 OAuth — 플랫폼 관리자 전용 (docs/SNS_PUBLISH_DESIGN.md §5 · §11 비차단 2·3·8 · DEMO_VIDEO_DESIGN §21.4).
//   마운트 /api/social-oauth — /api/admin 밖이다(콜백은 브라우저 리다이렉트라 Bearer 가 없다 → /api/admin 아래면 영영 401, 비차단 2).
//   표면 두 개:
//     GET /:provider/start     authenticateToken + platform_admin → {auth_url}(화면이 그 주소로 이동) · ?lang=ko|en = 연결할 자리(SNS_LANG_CAROUSEL §2.3)
//     GET /:provider/callback  무인증 — state(서버 저장 1회 소비 · 10분 · 시작한 관리자 id) 하나로만 판정(비차단 3)
//   토큰은 응답·주소·로그 어디에도 싣지 않는다 — 결과는 관리자 화면으로 «연결됨/이유 코드» 만 들고 돌아간다.
//   연결은 socialTokens.connectToSlot 한 문(한 자리 한 계정 · lang_conflict · slot_taken). 후보가 2개 이상이면 고르기(socialPick — 암호문 10분 · 1회 소비)로
//   /admin/social?pick=… 에 돌려보내고, 고르기는 관리자 인증 라우트(/api/admin/social/connect-pick/:token)가 한다 — 무인증 표면은 늘리지 않는다.
const express = require('express');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { User } = require('../models');
const ephemeral = require('../services/ephemeralStore');
const providers = require('../services/social/socialProviders');
const tokens = require('../services/social/socialTokens');
const socialPick = require('../services/social/socialPick');
const { acceptsLang } = require('../services/social/channels');
const { scrub } = require('../services/social/socialHttp');
const { writeAudit } = require('../services/auditService');
const { appUrl } = require('../utils/appUrl');

const router = express.Router();
const KIND = 'social_oauth_state';
const TTL = 10 * 60 * 1000;
// 공급자 목록은 socialProviders.AUTO_PROVIDERS 한 벌에서 만든다(두 벌 금지 · SNS_AUTOPILOT §2.1)
const PROVIDER_RE = new RegExp(`^(${providers.AUTO_PROVIDERS.join('|')})$`);

const startLimit = rateLimit({ windowMs: 10 * 60_000, max: 20, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => `social-oauth-${req.user.id}` }); // 인증 뒤에만 붙는다 — req.user 가 늘 있다
const callbackLimit = rateLimit({ windowMs: 10 * 60_000, max: 30, standardHeaders: true, legacyHeaders: false });

const stateKey = (state) => ephemeral.hashSecret(KIND, state);
function back(res, params) {
  const u = new URL(`${appUrl().replace(/\/+$/, '')}/admin/social`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  return res.redirect(302, u.toString());
}

// 연결 시작 — 앱 자격 없으면 400 not_configured(화면이 «앱 자격 없음» 표시)
// audit-exempt: 아직 아무것도 바뀌지 않는다(state 만 만든다) — 연결은 콜백이 social.connect 감사를 남긴다
router.get('/:provider/start', authenticateToken, requireRole('platform_admin'), startLimit, async (req, res, next) => {
  try {
    const provider = String(req.params.provider);
    if (!PROVIDER_RE.test(provider)) return errorResponse(res, 'unknown_provider', 404);
    // 연결할 자리의 언어 — 필수(SNS_LANG_CAROUSEL §2.3). 없거나 그 채널 langs 에 없으면(유튜브 en — Irene 결정 1 = A) 400 bad_lang
    const lang = String(req.query.lang || '');
    if (!acceptsLang(provider, lang)) return errorResponse(res, 'bad_lang', 400);
    if (!providers.configured(provider)) return errorResponse(res, 'not_configured', 400);
    if (tokens.keyRefused()) return errorResponse(res, 'encryption_key_required', 400);
    const state = crypto.randomBytes(32).toString('hex');
    await ephemeral.set(KIND, stateKey(state), { user_id: req.user.id, provider, lang }, TTL);
    return successResponse(res, { auth_url: providers.authorizeUrl(provider, state), redirect_uri: providers.redirectUri(provider) });
  } catch (e) { next(e); }
});

// 공급자 콜백 — state 를 먼저 1회 소비한다(같은 state 두 번 = 두 번째는 invalid_state)
// audit-exempt: 연결된 계정마다 아래에서 writeAudit(social.connect)
router.get('/:provider/callback', callbackLimit, async (req, res) => {
  const provider = String(req.params.provider);
  if (!PROVIDER_RE.test(provider)) return back(res, { connect_error: 'unknown_provider' });
  const state = String(req.query.state || '');
  if (!/^[0-9a-f]{64}$/.test(state)) return back(res, { provider, connect_error: 'invalid_state' });
  let payload;
  try {
    const row = await ephemeral.get(KIND, stateKey(state));
    if (!row || (await ephemeral.consume(KIND, stateKey(state))) !== 1) return back(res, { provider, connect_error: 'invalid_state' });
    payload = row.payload || {};
  } catch { return back(res, { provider, connect_error: 'server_error' }); }
  if (payload.provider !== provider) return back(res, { provider, connect_error: 'invalid_state' });
  const lang = payload.lang || 'ko';
  // 동의 거절 — 공급자가 error 를 붙여 돌려보낸다
  //   LinkedIn 제품 승인 전이면 unauthorized_scope_error — 이유를 따로 돌려준다(화면: 앱의 제품 승인부터)
  if (req.query.error === 'unauthorized_scope_error') return back(res, { provider, connect_error: 'scope_not_approved' });
  if (req.query.error || !req.query.code) return back(res, { provider, connect_error: req.query.error ? 'denied' : 'missing_code' });
  try {
    // 시작한 사람이 지금도 플랫폼 관리자인가(10분 사이 권한 회수)
    const u = await User.findOne({ where: { id: payload.user_id, platform_role: 'platform_admin', status: 'active' }, attributes: ['id'] });
    if (!u) return back(res, { provider, connect_error: 'not_admin' });
    if (!providers.configured(provider)) return back(res, { provider, connect_error: 'not_configured' });
    const list = await providers.exchangeAndList(provider, String(req.query.code).slice(0, 2000));
    if (!list.length) return back(res, { provider, lang, connect_error: 'no_accounts' });
    // 후보 2개 이상 — 한 자리에 한 계정이라 사람이 고른다(이름·사진만 화면에 · 토큰은 암호문으로 10분)
    if (list.length > 1) {
      if (tokens.keyRefused()) return back(res, { provider, lang, connect_error: 'encryption_key_required' });
      const pick = await socialPick.save(list, { userId: u.id, provider, lang });
      return back(res, { tab: 'channels', provider, lang, pick });
    }
    const a = await tokens.connectToSlot(provider, lang, list[0], u.id);
    await writeAudit({ userId: u.id, businessId: null, action: 'social.connect', targetType: 'social_account', targetId: a.id, newValue: { provider, lang, external_id: a.external_id, display_name: a.display_name } });
    return back(res, { provider, lang, connected: 1 });
  } catch (e) {
    console.warn('[social-oauth]', provider, scrub(e.message), e.step || '');
    // no_refresh_token(유튜브) — 화면: 구글 계정 권한에서 PlanQ 를 지우고 다시 연결 · no_instagram_account — 프로페셔널 전환·페이지 연결 뒤 다시
    //   lang_conflict·slot_taken — 자리 규칙(먼저 연결 해제)
    const known = ['encryption_key_required', 'no_refresh_token', 'no_instagram_account', 'lang_conflict', 'slot_taken'];
    return back(res, { provider, lang, connect_error: known.includes(e.code) ? e.code : 'exchange_failed' });
  }
});

module.exports = router;
