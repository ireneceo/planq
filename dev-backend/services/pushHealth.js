// services/pushHealth.js — 푸시 영구 실패 뒤처리: 죽은 구독 자가 치유 + 전체 장애일 때만 관리자 메일.
//
// 왜 (2026-12-04, Irene «Push 발송 실패 누적 — user 62 … 이런 거 왜 알림 와? 문제 해결해줘»)
//   옛 규칙은 «한 사용자 5분 3회 실패 → 관리자 메일»이었다. 채팅이 몇 통 몰리면 고장 난 구독 하나로 바로 3회가 되고,
//   관리자가 할 일은 없다(그 기기 구독이 죽은 것). 게다가 죽은 구독은 410/404 가 아니면 영영 지워지지 않아
//   활동이 있을 때마다 1시간 간격으로 다시 울렸다. 10-08 부터는 platformNotify 가 종·기기 푸시로도 보내 «피드백» 으로 보였다.
//
// 규칙 (Fable 설계 DESIGN-FIX 2026-12-04 — 정본은 .claude/rules/ops-backend.md §8)
//   1. 만료 후보 — 그 구독의 최신 3행이 모두 failed·«기기 탓(device)» 이고 처음~끝 간격 1시간 이상(몰림은 안 센다).
//   2. 성공 증거 — 같은 endpoint_host 에서 다른 구독의 sent 가 첫 실패 이후 1건 이상 있어야 만료한다.
//      (우리 키가 고장 나 전원이 실패하는 날 전원을 만료시키지 않게.) 없으면 다음 시도로 넘긴다.
//   3. «우리 탓(ours)» 코드는 절대 만료하지 않고 경보 집계에만 넣는다.
//   4. 경보 — 30분 안 영구 실패(ours+device)가 서로 다른 기기 주소 3개 이상 + 서로 다른 사용자 3명 이상, 또는 ours 3건 이상.
//      집계는 PushLog 로(재시작에도 창 유지), 6시간 스로틀만 메모리.
//   5. 메일만(emailOnly) · 제목 «[운영]» — 종·기기 푸시로 보내지 않는다(푸시가 고장 난 상황).
//   6. 만료 표기는 expiredEndpointOf 한 곳(routes/push.js 와 같은 식).
//   만료된 구독은 앱을 다시 열면 화면(services/push.ts)이 자동 재구독한다 — 되돌릴 수 있는 정리다.
const { Op } = require('sequelize');
const { PushLog, PushSubscription } = require('../models');
const { classifyPushFailure, channelOfHost } = require('./pushTransient');

const HEAL_STREAK = 3;
const HEAL_MIN_SPAN_MS = 60 * 60 * 1000;
const ALERT_WINDOW_MS = 30 * 60 * 1000;
const ALERT_THROTTLE_MS = 6 * 60 * 60 * 1000;
const ALERT_MIN_ENDPOINTS = 3;
const ALERT_MIN_USERS = 3;
const ALERT_MIN_OURS = 3;
const ALERT_CHECK_GAP_MS = 60 * 1000; // 실패가 몰릴 때 집계 조회를 1분에 한 번만

// 만료 표기 — routes/push.js 의 모든 만료와 carryCoAccounts 비교식이 이 값 하나를 쓴다.
function expiredEndpointOf(row) {
  return `expired:${row.id}:${row.endpoint}`.slice(0, 500);
}
async function markExpired(row) {
  await row.update({ endpoint: expiredEndpointOf(row), expired_at: new Date() });
}
// 만료 표기에서 원래 기기 주소를 되찾는다(경보 집계에서 한 기기를 한 번만 세려고)
function rawEndpointOf(endpoint) {
  const m = /^expired:\d+:(.*)$/.exec(String(endpoint || ''));
  return m ? m[1] : String(endpoint || '');
}

function classOfLog(row) {
  return classifyPushFailure(channelOfHost(row.endpoint_host), row.status_code, row.error_message);
}

// 규칙 1~3 — 방금 실패를 기록한 구독이 «죽은 기기» 인지 보고, 증거가 갖춰지면 만료한다.
// 돌려주는 값: 'expired' | null
async function maybeSelfHeal(sub, userId) {
  if (!sub || !sub.id) return null;
  const rows = await PushLog.findAll({
    where: { user_id: userId, subscription_id: sub.id },
    order: [['id', 'DESC']],
    limit: HEAL_STREAK,
    attributes: ['id', 'status', 'status_code', 'error_message', 'endpoint_host', 'created_at'],
    raw: true, // ★ attributes 로 고른 created_at 은 인스턴스 속성으로 안 붙는다 — raw 로 읽어야 시간 비교가 산다
  });
  if (rows.length < HEAL_STREAK) return null;
  if (!rows.every((r) => r.status === 'failed' && classOfLog(r) === 'device')) return null;
  const first = rows[rows.length - 1];
  const last = rows[0];
  if (new Date(last.created_at) - new Date(first.created_at) < HEAL_MIN_SPAN_MS) return null;
  // 규칙 2 — 같은 host 의 다른 구독이 그 사이 성공했는가
  const proof = await PushLog.count({
    where: {
      status: 'sent',
      endpoint_host: last.endpoint_host,
      subscription_id: { [Op.ne]: sub.id },
      created_at: { [Op.gte]: first.created_at },
    },
  });
  if (proof < 1) return null;
  await markExpired(sub);
  try {
    await PushLog.create({
      user_id: userId, subscription_id: sub.id, endpoint_host: last.endpoint_host,
      status: 'expired', status_code: last.status_code,
      error_message: `self_heal:${String(last.error_message || '').slice(0, 480)}`,
    });
  } catch (e) { console.error('[push] self-heal log failed:', e.message); }
  return 'expired';
}

// 규칙 4·5 — 전체 장애 판정. 판정만 하는 순수 함수(시험이 직접 부른다).
//   rows: 최근 30분 failed PushLog [{user_id, subscription_id, endpoint_host, status_code, error_message}]
//   endpointOf: subscription_id → 기기 주소(없으면 구독 id 로 센다)
function judgeSystemic(rows, endpointOf = new Map()) {
  const perm = rows.filter((r) => classOfLog(r) !== 'transient');
  const ours = perm.filter((r) => classOfLog(r) === 'ours');
  const endpoints = new Set(perm.map((r) => endpointOf.get(r.subscription_id) || `sub:${r.subscription_id}`));
  const users = new Set(perm.map((r) => r.user_id).filter(Boolean));
  const alert = ours.length >= ALERT_MIN_OURS
    || (endpoints.size >= ALERT_MIN_ENDPOINTS && users.size >= ALERT_MIN_USERS);
  const tally = new Map();
  for (const r of perm) {
    const k = `${r.endpoint_host || '?'} · ${r.status_code || 0} · ${String(r.error_message || '').slice(0, 80)}`;
    tally.set(k, (tally.get(k) || 0) + 1);
  }
  const top = [...tally.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  return { alert, perm: perm.length, ours: ours.length, endpoints: endpoints.size, users: users.size, top };
}

let lastAlertAt = 0;
let lastCheckAt = 0;
async function maybeAlertSystemic(now = Date.now()) {
  if (now - lastAlertAt < ALERT_THROTTLE_MS) return null;
  if (now - lastCheckAt < ALERT_CHECK_GAP_MS) return null;
  lastCheckAt = now;
  const rows = await PushLog.findAll({
    where: { status: 'failed', created_at: { [Op.gte]: new Date(now - ALERT_WINDOW_MS) } },
    attributes: ['user_id', 'subscription_id', 'endpoint_host', 'status_code', 'error_message'],
    limit: 2000,
    raw: true,
  });
  if (!rows.length) return null;
  const ids = [...new Set(rows.map((r) => r.subscription_id).filter(Boolean))];
  const subs = ids.length
    ? await PushSubscription.findAll({ where: { id: ids }, attributes: ['id', 'endpoint'], raw: true })
    : [];
  const endpointOf = new Map(subs.map((s) => [s.id, rawEndpointOf(s.endpoint)]));
  const j = judgeSystemic(rows, endpointOf);
  if (!j.alert) return j;
  lastAlertAt = now;
  const lines = j.top.map(([k, n]) => `· ${k} — ${n}건`).join('\n');
  const { notifyPlatformAdmins } = require('./platformNotify');
  await notifyPlatformAdmins({
    eventKind: 'feedback',
    emailOnly: true,
    title: `[운영] 푸시 발송이 여러 기기에서 실패 중 — 30분 ${j.perm}건`,
    body: `최근 30분 영구 실패 ${j.perm}건 · 기기 ${j.endpoints}대 · 사용자 ${j.users}명 · 우리 쪽 설정 의심 ${j.ours}건.\n`
      + `개별 기기 고장이 아니라 키·인증서·설정 문제일 수 있습니다(6시간에 한 번만 보냅니다).\n${lines}`,
    link: '/admin/users',
    ctaLabel: 'Admin',
  });
  return j;
}

// 실패 한 건을 기록한 직후 부른다 — 발송 흐름을 막지 않게 호출부는 .catch 로 삼킨다.
async function afterPermanentFailure(sub, userId) {
  const healed = await maybeSelfHeal(sub, userId).catch((e) => { console.warn('[push] self-heal:', e.message); return null; });
  await maybeAlertSystemic().catch((e) => console.warn('[push] systemic alert:', e.message));
  return healed;
}

function _resetForTest() { lastAlertAt = 0; lastCheckAt = 0; }

module.exports = {
  expiredEndpointOf, markExpired, rawEndpointOf,
  maybeSelfHeal, judgeSystemic, maybeAlertSystemic, afterPermanentFailure, _resetForTest,
};
