// SNS 자동 발송 설정 — 채널별 «자동 발송 준비됨» 스위치 · 계정당 하루 몫 (DEMO_VIDEO_DESIGN §21.8 차단 3·4).
//   저장 = platform_settings(단일 행) social_ready JSON · social_daily_quota. 읽기·쓰기는 이 파일 한 곳.
//   켤 수 있는 조건: 그 provider 에 실제로 나간 게시물(sent ∧ external_post_id) ≥ 1 — 시험 1건 보내기(POST accounts/:id/test-post)가 만드는 기록.
//   끄기는 언제나 된다. 꺼진 provider 는 cron 이 안 집는다(approved 로 쌓이고 반자동으로 처리 가능).
const { Op } = require('sequelize');
const { PlatformSetting, SocialPost } = require('../../models');
const { AUTO_PROVIDERS } = require('./socialProviders');

class SettingsError extends Error { constructor(code, status = 400) { super(code); this.code = code; this.status = status; } }

async function row() {
  const r = await PlatformSetting.findOne({ order: [['id', 'ASC']] });
  if (!r) throw new SettingsError('platform_settings_missing', 500);
  return r;
}

function normalizeReady(v) {
  const o = v && typeof v === 'object' ? v : {};
  return Object.fromEntries(AUTO_PROVIDERS.map((p) => [p, o[p] === true]));
}

async function getSettings() {
  const r = await row();
  const q = Number(r.social_daily_quota);
  return { ready: normalizeReady(r.social_ready), daily_quota: q >= 1 && q <= 5 ? q : 1 };
}

/** 그 provider 로 실제 게시가 성공한 적이 있는가(외부 id 있는 sent) */
async function provenProviders() {
  const rows = await SocialPost.findAll({
    where: { status: 'sent', external_post_id: { [Op.ne]: null }, provider: AUTO_PROVIDERS },
    attributes: ['provider'], group: ['provider'], raw: true,
  });
  return new Set(rows.map((x) => x.provider));
}

/** 바꾸기 — {provider, ready} 또는 {daily_quota}. 반환: 바뀌기 전·후 */
async function update({ provider, ready, daily_quota }) {
  const r = await row();
  const before = { ready: normalizeReady(r.social_ready), daily_quota: r.social_daily_quota };
  const patch = {};
  if (provider !== undefined) {
    if (!AUTO_PROVIDERS.includes(provider)) throw new SettingsError('unknown_provider');
    if (typeof ready !== 'boolean') throw new SettingsError('ready_boolean');
    if (ready && !(await provenProviders()).has(provider)) throw new SettingsError('not_proven', 409);
    patch.social_ready = { ...before.ready, [provider]: ready };
  }
  if (daily_quota !== undefined) {
    const q = Number(daily_quota);
    if (!Number.isInteger(q) || q < 1 || q > 5) throw new SettingsError('daily_quota_range');
    patch.social_daily_quota = q;
  }
  if (!Object.keys(patch).length) throw new SettingsError('nothing_to_update');
  await r.update(patch);
  return { before, after: { ready: normalizeReady(r.social_ready), daily_quota: r.social_daily_quota } };
}

/**
 * 자동으로 끄기 — 연속 실패(SNS_AUTOPILOT §3.5). 켜져 있을 때만 끄고 감사 social.ready_auto_off 를 남긴다.
 * @returns {Promise<boolean>} 실제로 껐는가(이미 꺼져 있었으면 false — 알림도 호출부가 이걸 보고 한 번만)
 */
async function forceOff(provider, reason) {
  if (!AUTO_PROVIDERS.includes(provider)) return false;
  const r = await row();
  const before = normalizeReady(r.social_ready);
  if (!before[provider]) return false;
  await r.update({ social_ready: { ...before, [provider]: false } });
  const { writeAudit } = require('../auditService');
  await writeAudit({ userId: null, businessId: null, action: 'social.ready_auto_off', targetType: 'platform_settings', targetId: null, oldValue: { provider, ready: true }, newValue: { provider, ready: false, reason: String(reason || '').slice(0, 300) } });
  return true;
}

function publishEnabled() { return process.env.SOCIAL_PUBLISH_ENABLED === '1'; }

module.exports = { getSettings, update, forceOff, provenProviders, publishEnabled, SettingsError };
