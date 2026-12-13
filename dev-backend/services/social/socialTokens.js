// SNS 연결 계정의 토큰 — 저장·꺼내기·갱신·무효 표시 한 곳 (docs/SNS_PUBLISH_DESIGN.md §1·§5 · §11 비차단 5·8).
//   토큰은 services/encryption 암호문(*_enc)으로만 저장한다. 전역 toJSON 이 *_enc 를 내리므로 응답에 실리지 않는다.
//   운영에서 fallback 암호키(EMAIL_ENCRYPTION_KEY 없음)면 저장을 거절한다(routes/admin.js platform-settings 선례).
const { Op } = require('sequelize');
const { SocialAccount } = require('../../models');
const { encrypt, decrypt, usingFallbackKey } = require('../encryption');
const providers = require('./socialProviders');
const { scrub } = require('./socialHttp');

function keyRefused() { return usingFallbackKey() && process.env.NODE_ENV === 'production'; }

function accessTokenOf(account) {
  const enc = account.getDataValue('access_token_enc');
  return enc ? decrypt(enc) : null;
}
function refreshTokenOf(account) {
  const enc = account.getDataValue('refresh_token_enc');
  return enc ? decrypt(enc) : null;
}

class SlotError extends Error { constructor(code, status = 409) { super(code); this.code = code; this.status = status; } }

/**
 * 계정 한 개를 «자리»(provider × lang)에 연결 — 연결은 이 한 문(docs/SNS_LANG_CAROUSEL_DESIGN.md §2.3). 옛 upsertAccounts(여러 개 한꺼번에)는 지웠다.
 *   트랜잭션 · 그 provider 행 FOR UPDATE.
 *   1. 같은 (provider, external_id) 가 다른 언어 자리에 active → 409 lang_conflict(한국어 계정이 조용히 영어 자리로 옮겨 가지 않게)
 *   2. 그 자리에 다른 external_id 의 active 계정 → 409 slot_taken(먼저 연결 해제)
 *   3. 통과 → upsert(lang 저장 · reply_ok NULL(다시 연결하면 첫 답글 권한을 다시 모름으로) · revoked/expired 였던 같은 계정은 새 자리로 되살림)
 * @param {{external_id, display_name, avatar_url, access_token, refresh_token, token_expires_at}} a
 * @returns {Promise<SocialAccount>}
 */
async function connectToSlot(provider, lang, a, userId) {
  if (keyRefused()) throw Object.assign(new Error('encryption_key_required'), { code: 'encryption_key_required' });
  if (!['ko', 'en'].includes(lang)) throw new SlotError('bad_lang', 400);
  const { sequelize } = require('../../config/database');
  const externalId = String(a.external_id).slice(0, 120);
  return sequelize.transaction(async (t) => {
    const rows = await SocialAccount.findAll({ where: { provider }, transaction: t, lock: t.LOCK.UPDATE });
    const same = rows.find((r) => r.external_id === externalId) || null;
    if (same && same.status === 'active' && (same.lang || 'ko') !== lang) throw new SlotError('lang_conflict');
    if (rows.some((r) => r.status === 'active' && (r.lang || 'ko') === lang && r.external_id !== externalId)) throw new SlotError('slot_taken');
    const values = {
      lang,
      display_name: a.display_name ? String(a.display_name).slice(0, 200) : null,
      avatar_url: a.avatar_url && /^https:\/\//.test(a.avatar_url) ? String(a.avatar_url).slice(0, 500) : null,
      access_token_enc: encrypt(a.access_token),
      refresh_token_enc: a.refresh_token ? encrypt(a.refresh_token) : null,
      token_expires_at: a.token_expires_at || null,
      status: 'active', last_error: null, connected_by: userId, connected_at: new Date(), reply_ok: null,
    };
    if (same) { await same.update(values, { transaction: t }); return same; }
    return SocialAccount.create({ provider, external_id: externalId, ...values }, { transaction: t });
  });
}

/**
 * 보내기 직전의 접근 토큰 — 갱신 토큰이 있고 만료가 5분 안(또는 만료 시각 없음)이면 갱신해 저장하고 그 값을 준다(SNS_AUTOPILOT §2.2).
 *   구글 접근 토큰은 1시간짜리라 보낼 때마다 여기서 새로 받는다. 갱신 토큰이 없는 공급자는 지금 값 그대로.
 *   갱신 실패는 던진다(step 'refresh' — 재시도 분류가 본다 · invalid_grant 는 tokenInvalid).
 */
async function freshAccessToken(account, now = new Date()) {
  const rt = refreshTokenOf(account);
  const exp = account.token_expires_at ? new Date(account.token_expires_at).getTime() : null;
  if (!rt || (exp && exp - now.getTime() > 5 * 60_000)) return accessTokenOf(account);
  const r = await providers.refresh(account.provider, { accessToken: accessTokenOf(account), refreshToken: rt });
  if (!r || !r.access_token) return accessTokenOf(account);
  await account.update({
    access_token_enc: encrypt(r.access_token),
    ...(r.refresh_token && r.refresh_token !== rt ? { refresh_token_enc: encrypt(r.refresh_token) } : {}),
    token_expires_at: r.token_expires_at || null, last_error: null,
  });
  return r.access_token;
}

/** 토큰 오류(Meta 190·LinkedIn 401) — 계정을 expired 로. 관리자 알림은 호출부(socialSender)가 1번. */
async function markTokenInvalid(account, message) {
  await account.update({ status: 'expired', last_error: scrub(message || 'token_invalid').slice(0, 500) });
}

/** 연결 해제 — 토큰을 지우고 revoked. (공급자 쪽 권한 철회는 각 서비스 설정에서 — 여기서 외부 호출 안 함) */
async function disconnect(account) {
  await account.update({ access_token_enc: null, refresh_token_enc: null, token_expires_at: null, status: 'revoked', last_error: null });
}

const DAY = 86_400_000;
/**
 * 만료 7일 안쪽 토큰 갱신 — 갱신 길이 없거나 실패하면 그대로 두고 결과만 돌려준다(알림은 호출부).
 * @returns {Promise<{refreshed:number, failed:Array, expiring:Array}>}
 */
// 유튜브는 건너뛴다 — 접근 토큰이 1시간짜리라 늘 «곧 만료» 로 잡히고, 보내기 직전에 freshAccessToken 이 갱신한다(SNS_AUTOPILOT §2.2)
const SWEEP_SKIP = ['youtube'];
async function refreshExpiring(now = new Date()) {
  const rows = await SocialAccount.findAll({ where: { status: 'active', provider: { [Op.notIn]: SWEEP_SKIP }, token_expires_at: { [Op.ne]: null, [Op.lt]: new Date(now.getTime() + 7 * DAY) } } });
  const res = { refreshed: 0, failed: [], expiring: [] };
  for (const a of rows) {
    // Threads 는 발급 24시간 뒤부터 갱신 가능(문서) — connected_at 기준 · 인스타그램은 페이지 토큰(만료 없음 — 여기 안 걸린다)
    if (a.provider === 'threads' && a.connected_at && now - new Date(a.connected_at) < DAY) continue;
    try {
      const r = await providers.refresh(a.provider, { accessToken: accessTokenOf(a), refreshToken: refreshTokenOf(a) });
      if (!r) { res.expiring.push(a); continue; }
      await a.update({
        access_token_enc: encrypt(r.access_token),
        ...(r.refresh_token ? { refresh_token_enc: encrypt(r.refresh_token) } : {}),
        token_expires_at: r.token_expires_at || a.token_expires_at,
        connected_at: now, last_error: null,
      });
      res.refreshed += 1;
    } catch (e) {
      if (e.tokenInvalid) await markTokenInvalid(a, e.message);
      else await a.update({ last_error: scrub(`refresh: ${e.message}`) });
      res.failed.push(a);
    }
  }
  // 이미 지난 토큰은 expired 로
  await SocialAccount.update({ status: 'expired', last_error: 'token_expired' }, { where: { status: 'active', provider: { [Op.notIn]: SWEEP_SKIP }, token_expires_at: { [Op.lt]: now } } });
  return res;
}

module.exports = { accessTokenOf, refreshTokenOf, freshAccessToken, connectToSlot, SlotError, markTokenInvalid, disconnect, refreshExpiring, keyRefused };
