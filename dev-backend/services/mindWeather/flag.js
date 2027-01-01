// 마음 날씨를 쓸 수 있나 — 판정 한 곳 (docs/MIND_WEATHER_DESIGN.md 1절 · D158)
//   쓸 수 있음 = 활성 사람 계정 ∧ 그 워크스페이스의 직원 멤버 ∧ 살아 있는 워크스페이스 ∧ (따로 정함 ?? 플랫폼 기본값) ∧ 그 사람 언어의 말 목록이 ready.
//   고객·게스트·AI·대리 로그인은 늘 아님. 판정이 실패하면 «아님»(닫힌 쪽). 캐시하지 않는다 — 끄면 다음 요청부터 닫힌다.
'use strict';
const catalog = require('./catalog');

const M = () => require('../../models');
const STAFF = ['owner', 'admin', 'member'];

/** 이 워크스페이스에서 켜져 있나 — 따로 정한 값, 없으면 플랫폼 기본값 */
async function workspaceOn(businessId) {
  const { MindWeatherWorkspace, PlatformSetting } = M();
  const row = await MindWeatherWorkspace.findByPk(businessId, { attributes: ['business_id', 'enabled'] });
  if (row) return !!row.enabled;
  const ps = await PlatformSetting.findOne({ order: [['id', 'ASC']], attributes: ['id', 'mind_weather_default'] });
  return !!(ps && ps.mind_weather_default);
}

/** 그 워크스페이스의 살아 있는 직원이면 { tz }, 아니면 null. */
async function staffOf(userId, businessId) {
  const { BusinessMember, Business } = M();
  const m = await BusinessMember.findOne({ where: { user_id: userId, business_id: businessId, removed_at: null, role: STAFF }, attributes: ['id'] });
  if (!m) return null;
  const biz = await Business.findOne({ where: { id: businessId, deleted_at: null }, attributes: ['id', 'timezone'] });
  return biz ? { tz: biz.timezone || 'Asia/Seoul' } : null;
}

/** @returns {Promise<null|{userId,businessId,lang,tz}>} 쓸 수 있으면 그 사람의 문맥, 아니면 null(던지지 않는다). */
async function contextOf({ userId, businessId, impersonator = null }) {
  try {
    const uid = Number(userId); const bid = Number(businessId);
    if (impersonator || !(uid > 0) || !(bid > 0)) return null;
    if (!(await workspaceOn(bid))) return null;
    const u = await M().User.findByPk(uid, { attributes: ['id', 'language', 'status', 'is_ai', 'is_guest'] });
    if (!u || u.is_ai || u.is_guest || u.status !== 'active') return null;
    const lang = u.language || 'ko';
    if (!catalog.isReady(lang)) return null;
    const staff = await staffOf(uid, bid);
    return staff ? { userId: uid, businessId: bid, lang, tz: staff.tz } : null;
  } catch (e) { console.warn('[mind-weather] flag', e.code || e.name); return null; }
}

/** 남은 기록(일기·«잘 듣는 방법»)이 있나 — 꺼진 뒤에도 본인이 지울 수 있어야 한다(1-1) */
async function hasRecords(userId) {
  const { MindWeatherEntry, MindWeatherPref } = M();
  if (await MindWeatherEntry.findOne({ where: { user_id: userId }, attributes: ['id'] })) return true;
  const p = await MindWeatherPref.findByPk(userId, { attributes: ['user_id', 'helps_enc'] });
  return !!(p && p.helps_enc);
}

/** 들어갈 수 있는 워크스페이스 중 하나라도 쓸 수 있나 — 아니면 «남은 기록» 만 있는 사람이다 */
async function usableAnywhere(userId) {
  for (const id of await require('../workspaceMembership').enterableIds(userId)) if (await contextOf({ userId, businessId: id })) return true;
  return false;
}

/**
 * 로그인 응답에 싣는 키. 못 쓰면 **빈 객체** — 키 자체가 없다.
 *   mind_weather: 'available' | 'started'  ·  mind_weather_leftover: true (어느 워크스페이스에서도 못 쓰는데 남은 기록이 있을 때만 —
 *   다른 워크스페이스에서 쓰고 있는 사람에게 «지난 기록 지우기» 를 보이면 쓰던 일기를 지운다)
 */
async function meKeys(userData, { impersonator = null } = {}) {
  try {
    if (impersonator || !userData || !userData.id) return {};
    const ctx = userData.business_id ? await contextOf({ userId: userData.id, businessId: userData.business_id }) : null;
    if (ctx) {
      const p = await M().MindWeatherPref.findByPk(ctx.userId, { attributes: ['user_id', 'started_at'] });
      return { mind_weather: p && p.started_at ? 'started' : 'available' };
    }
    return await hasRecords(userData.id) && !(await usableAnywhere(userData.id)) ? { mind_weather_leftover: true } : {};
  } catch (e) { console.warn('[mind-weather] me', e.code || e.name); return {}; }
}

module.exports = { contextOf, workspaceOn, staffOf, hasRecords, usableAnywhere, meKeys };
