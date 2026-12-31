// 개인 알림 수신 설정 — 매트릭스 읽기와 채널(열) 일괄 저장 (routes/notifications.js 의 /prefs · /prefs/bulk).
//   GET 응답과 일괄 저장 응답이 같은 buildMatrix 를 쓴다(두 벌 금지).
const { NotificationPref } = require('../models');
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');

const EVENT_KINDS = NotificationPref.EVENT_KINDS;
const CHANNELS = ['inbox', 'chat', 'email', 'push', 'kakao', 'whatsapp'];
// ★ 메신저 채널(2026-12-07, docs/messenger-integration/STEP1_OUTBOUND_NOTIFY_DESIGN.md §11 B1) — **기본 꺼짐**.
//   다른 채널은 «행 없으면 켜짐»(isAllowed) 이다. 메신저는 돈이 들고 번호가 있어야 하므로 행이 있고 켜졌을 때만 참(isOptedIn).
//   보낼 수 있는 종류도 MESSENGER_KINDS 로 좁힌다 — 크론·설정 라우트·화면 응답이 이 상수 하나를 쓴다.
const OPT_IN_CHANNELS = ['kakao', 'whatsapp'];
const MESSENGER_KINDS = ['task', 'mention', 'comment_mention', 'event', 'signature', 'leave'];
const isOptInChannel = (ch) => OPT_IN_CHANNELS.includes(ch);
// ★ 종류별로 «있는 칸» 을 좁힌다 (2026-12-14 · docs/DAILY_BRIEF_DESIGN.md §3) — 여기 없는 종류는 모든 칸.
//   매일 아침 요약은 종·푸시만: 메일은 «행 없음 = 켜짐» 이라 칸을 두면 기본 꺼짐을 지킬 수 없다(시드 행이 샌다).
//   매트릭스(false + unsupported) · PUT 거절 · 모두 켜기 건너뜀 · isAllowed 거짓 — 네 곳이 이 표 하나를 본다.
//   2026-12-31 (알림 피로 2단계): 안내·새 소식은 앱 안 한 칸(푸시·메일로 보내는 길이 없다) · 업무 점검 결과는 앱 안만 · 광고는 빈 목록 = 아무 길도 없음(D56).
const KIND_CHANNELS = {
  daily_brief: ['inbox', 'push'], attendance: ['inbox', 'push'],
  workspace_notice: ['inbox', 'chat', 'push', 'email'], planq_support: ['inbox', 'chat', 'push', 'email'],
  planq_guide: ['inbox'], planq_news: ['inbox'], planq_promo: [], digest_report: ['inbox', 'chat'],
};
// 행이 없을 때 꺼짐인 칸 — «전체» 공지의 5분 안 읽음 메일(설계 §2.2). 나머지는 «행 없음 = 켜짐».
const DEFAULT_OFF = { workspace_notice: ['email'] };
// ★ 못 끄는 칸(설계 §2.1) — 여기 한 곳. 화면은 자물쇠, PUT 은 거절, 일괄 끄기는 건너뜀, isAllowed 는 **행이 꺼짐이어도 참**.
//   워크스페이스 알림에만 걸린다 — business_id 가 없는 관리자 알림(/admin/notifications)은 관리자가 고른 대로.
const LOCKED = {
  workspace_notice: ['inbox', 'chat'],                                  // «알렸다» 는 기록
  subscription: ['inbox', 'chat', 'email'],                             // 돈·계약
  system: ['inbox', 'chat'],                                            // 동기화 실패·한도
};
// 화면의 «계정·결제» 한 줄 = 세 종류. 워크스페이스 설정은 subscription 행 하나만 읽고 쓴다.
const ALIAS = { payment: 'subscription', trial: 'subscription' };
const prefKind = (kind, businessId) => (businessId && ALIAS[kind]) || kind;
const isLocked = (kind, ch, businessId) => !!businessId && (LOCKED[prefKind(kind, businessId)] || []).includes(ch);
const defaultOn = (kind, ch) => !(DEFAULT_OFF[kind] || []).includes(ch);
const kindSupportsChannel = (kind, ch) => !KIND_CHANNELS[kind] || KIND_CHANNELS[kind].includes(ch);
function unsupportedMap() {
  const out = {};
  for (const [kind, chs] of Object.entries(KIND_CHANNELS)) out[kind] = CHANNELS.filter((c) => !chs.includes(c));
  return out;
}

// 기본 ON — 명시적 row 만 반영
async function buildMatrix(userId, businessId, transaction) {
  const rows = await NotificationPref.findAll({ where: { user_id: userId, business_id: businessId }, transaction });
  const matrix = {};
  for (const ev of EVENT_KINDS) {
    matrix[ev] = {};
    for (const ch of CHANNELS) matrix[ev][ch] = !isOptInChannel(ch) && kindSupportsChannel(ev, ch) && defaultOn(ev, ch);
  }
  for (const r of rows) {
    if (matrix[r.event_kind] && kindSupportsChannel(r.event_kind, r.channel)) matrix[r.event_kind][r.channel] = r.enabled || isLocked(r.event_kind, r.channel, businessId);
  }
  if (businessId) for (const [k, src] of Object.entries(ALIAS)) matrix[k] = { ...matrix[src] };
  return matrix;
}

/** GET·일괄 저장 응답 — 매트릭스 + 없는 칸 + 못 끄는 칸. */
async function prefsPayload(userId, businessId, matrix = null) {
  const locked = {};
  if (businessId) for (const k of EVENT_KINDS) { const l = CHANNELS.filter((c) => isLocked(k, c, businessId)); if (l.length) locked[k] = l; }
  return { matrix: matrix || await buildMatrix(userId, businessId), unsupported: unsupportedMap(), locked, business_id: businessId };
}

/** 설정 행 쓰기 한 곳 — 한 칸 저장·일괄 저장·안내방 단추가 같이 쓴다.
 *  planq_guide 는 안내방의 [기능 안내 끄기](support_rooms.nudges_off_at — 팁 문이 원자적으로 읽는 칸)와 **한 값**이라 같이 쓴다. */
async function writePref({ userId, businessId, eventKind, channel, enabled }, transaction) {
  const kind = prefKind(eventKind, businessId);
  const [row] = await NotificationPref.findOrCreate({
    where: { user_id: userId, business_id: businessId, event_kind: kind, channel }, defaults: { enabled }, transaction,
  });
  if (row.enabled !== enabled) await row.update({ enabled }, { transaction });
  if (kind === 'planq_guide' && businessId) {
    const { SupportRoom } = require('../models');
    await SupportRoom.update({ nudges_off_at: enabled ? null : new Date() }, {
      where: { business_id: businessId, user_id: userId, nudges_off_at: enabled ? { [Op.ne]: null } : null }, transaction,
    });
  }
  return row;
}

/** 알림 발송 시점 판정 — false 면 차단. 메신저 채널은 «행 없으면 켜짐» 이 아님(isOptedIn). (routes/notifications.js 에서 옮김) */
async function isAllowed(userId, businessId, eventKind, channel) {
  if (!kindSupportsChannel(eventKind, channel)) return false;   // 그 종류에 없는 칸 — 이중 잠금
  if (isOptInChannel(channel)) return !!(await isOptedIn(userId, businessId, eventKind, channel));
  if (isLocked(eventKind, channel, businessId)) return true;    // 못 끄는 칸 — 저장된 행을 보지 않는다
  try {
    const row = await NotificationPref.findOne({
      where: { user_id: userId, business_id: businessId || null, event_kind: prefKind(eventKind, businessId), channel },
    });
    return row ? !!row.enabled : defaultOn(eventKind, channel);
  } catch { return true; }
}

// 한 채널을 모든 종류에 켜고 끈다 — «이메일 다 끄기» (2026-10-22 Irene).
//   종류 목록은 화면에서 받지 않는다(서버 EVENT_KINDS 전부). 본인 행만, 한 트랜잭션(반쪽 상태 없음).
async function setChannelForAll(userId, businessId, channel, enabled) {
  const kinds = isOptInChannel(channel) ? MESSENGER_KINDS : EVENT_KINDS;   // 메신저는 6종에만(플랫폼 종류에 행을 만들지 않는다)
  return sequelize.transaction(async (transaction) => {
    for (const eventKind of kinds) {
      if (!kindSupportsChannel(eventKind, channel) || isLocked(eventKind, channel, businessId)) continue;   // 없는 칸·못 끄는 칸에는 행을 만들지 않는다
      await writePref({ userId, businessId, eventKind, channel, enabled }, transaction);
    }
    return buildMatrix(userId, businessId, transaction);
  });
}

// 메신저 채널 판정 — 행이 있고 enabled=true 일 때만 참. 조회 오류는 거짓(돈 드는 발송은 닫힌 쪽으로).
//   돌려주는 값은 켠 시각(행 updated_at) — 크론이 «켜기 전 알림» 을 보내지 않게 쓴다(§11 B3). 꺼짐이면 null.
// 메신저 채널 쓰기 규칙(§11 B1) — 보낼 수 있는 6종 밖은 거절 · 켤 때는 연결된 번호가 있어야. eventKind=null 은 한 번에 켜기.
async function optInWriteError(userId, eventKind, channel, enabled) {
  if (!isOptInChannel(channel)) return null;
  if (eventKind && !MESSENGER_KINDS.includes(eventKind)) return { code: 'kind_not_supported', status: 400 };
  if (enabled && !(await require('./messenger/contacts').activeContact(userId, channel))) return { code: 'not_connected', status: 409 };
  return null;
}

async function isOptedIn(userId, businessId, eventKind, channel) {
  if (!isOptInChannel(channel) || !MESSENGER_KINDS.includes(eventKind)) return null;
  try {
    const row = await NotificationPref.findOne({ where: { user_id: userId, business_id: businessId || null, event_kind: eventKind, channel } });
    return row && row.enabled ? (row.get('updated_at') || new Date(0)) : null;
  } catch { return null; }
}

module.exports = { EVENT_KINDS, CHANNELS, OPT_IN_CHANNELS, MESSENGER_KINDS, KIND_CHANNELS, kindSupportsChannel, LOCKED, isLocked, unsupportedMap, prefsPayload, writePref, isAllowed, isOptInChannel, buildMatrix, setChannelForAll, isOptedIn, optInWriteError };
