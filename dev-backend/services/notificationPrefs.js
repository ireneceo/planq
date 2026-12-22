// 개인 알림 수신 설정 — 매트릭스 읽기와 채널(열) 일괄 저장 (routes/notifications.js 의 /prefs · /prefs/bulk).
//   GET 응답과 일괄 저장 응답이 같은 buildMatrix 를 쓴다(두 벌 금지).
const { NotificationPref } = require('../models');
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
const KIND_CHANNELS = { daily_brief: ['inbox', 'push'], attendance: ['inbox', 'push'] };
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
    for (const ch of CHANNELS) matrix[ev][ch] = !isOptInChannel(ch) && kindSupportsChannel(ev, ch);
  }
  for (const r of rows) {
    if (matrix[r.event_kind] && kindSupportsChannel(r.event_kind, r.channel)) matrix[r.event_kind][r.channel] = r.enabled;
  }
  return matrix;
}

// 한 채널을 모든 종류에 켜고 끈다 — «이메일 다 끄기» (2026-10-22 Irene).
//   종류 목록은 화면에서 받지 않는다(서버 EVENT_KINDS 전부). 본인 행만, 한 트랜잭션(반쪽 상태 없음).
async function setChannelForAll(userId, businessId, channel, enabled) {
  const kinds = isOptInChannel(channel) ? MESSENGER_KINDS : EVENT_KINDS;   // 메신저는 6종에만(플랫폼 종류에 행을 만들지 않는다)
  return sequelize.transaction(async (transaction) => {
    for (const eventKind of kinds) {
      if (!kindSupportsChannel(eventKind, channel)) continue;   // 매일 아침 요약 메일 행을 만들지 않는다
      const [row] = await NotificationPref.findOrCreate({
        where: { user_id: userId, business_id: businessId, event_kind: eventKind, channel },
        defaults: { enabled },
        transaction,
      });
      if (row.enabled !== enabled) await row.update({ enabled }, { transaction });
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

module.exports = { EVENT_KINDS, CHANNELS, OPT_IN_CHANNELS, MESSENGER_KINDS, KIND_CHANNELS, kindSupportsChannel, unsupportedMap, isOptInChannel, buildMatrix, setChannelForAll, isOptedIn, optInWriteError };
