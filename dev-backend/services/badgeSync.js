// 폰을 열지 않아도 아이콘 숫자 맞추기 — PC 에서 읽거나 처리하면 아이폰·아이패드에 소리·글 없는 숫자 푸시를 보낸다.
//   설계 docs/BADGE_SYNC_PUSH_DESIGN.md §3~§6 · 규칙 .claude/rules/badges.md «폰 아이콘 숫자»
//   · 신호는 server.js 의 소켓 어댑터 한 곳에서 받는다(onBroadcast). 소켓 없이 read_at 을 쓰는 곳만 touchUser 를 부른다.
//   · 첫 신호 15초 뒤 한 번 계산한다. **숫자를 올리지 않는다** — 올리는 것은 보통 푸시의 몫이다.
//   · 재시도 줄·주기 재계산 없음. 놓친 것은 다음 신호나 앱 열기가 맞춘다.
//   끄기: env PUSH_BADGE_SYNC=0 (공식 통일은 이 스위치와 무관). 스테이징(PLANQ_OUTBOUND_DISABLED=1)도 안 보낸다.
// cronalive-exempt: 사람의 기기 구독만 고른다 — 지운 워크스페이스는 숫자를 세는 appBadge(canEnter·enterableIds)가 뺀다
'use strict';
const { Op } = require('sequelize');

const CATEGORY = 'badge_sync';
const KINDS = ['apns'];                       // 안드로이드는 숫자가 아니라 알림창을 지운다 — 다음 단계
const EVENTS = new Set(['notification:read', 'notification:read-all', 'notification:refresh', 'conversation:self-read', 'inbox:refresh']);
const DAY_MS = 24 * 60 * 60 * 1000;
const timing = { waitMs: 15 * 1000, gapMs: 60 * 1000, cacheMs: 5 * 60 * 1000, dailyMax: 60 };
let sender = (token, payload) => require('./apns_sender').sendApns(token, payload);

const disabled = () => process.env.PUSH_BADGE_SYNC === '0' || require('../utils/stagingSwitches').outboundDisabled();

// ── 표시 ──────────────────────────────────────────────
const pending = new Map();      // userId → timer
const bizCache = new Map();     // businessId → { at, ids: Promise<number[]> }

/** 이 사람의 숫자가 바뀌었을 수 있다. 기다리는 중이면 합친다(시간은 늘어나지 않는다). */
function touchUser(userId, waitMs = timing.waitMs) {
  const id = Number(userId);
  if (!id || disabled() || pending.has(id)) return;
  const t = setTimeout(() => {
    pending.delete(id);
    syncUser(id).catch((e) => console.warn('[badgeSync]', e.message));
  }, waitMs);
  t.unref?.();
  pending.set(id, t);
}

/** 그 워크스페이스 소속 중 앱 구독이 있는 사람 — 5분 캐시 */
function nativeUsersOf(businessId) {
  const hit = bizCache.get(businessId);
  if (hit && Date.now() - hit.at < timing.cacheMs) return hit.ids;
  const { sequelize } = require('../config/database');
  const ids = sequelize.query(
    `SELECT DISTINCT ps.user_id AS id FROM push_subscriptions ps
      WHERE ps.kind IN (:kinds) AND ps.expired_at IS NULL
        AND (EXISTS (SELECT 1 FROM business_members bm WHERE bm.user_id = ps.user_id AND bm.business_id = :biz AND bm.removed_at IS NULL)
          OR EXISTS (SELECT 1 FROM clients c WHERE c.user_id = ps.user_id AND c.business_id = :biz AND c.status = 'active'))`,
    { replacements: { kinds: KINDS, biz: businessId } },
  ).then(([rows]) => rows.map((r) => Number(r.id)))
    .catch((e) => { bizCache.delete(businessId); console.warn('[badgeSync] members:', e.message); return []; });
  bizCache.set(businessId, { at: Date.now(), ids });
  return ids;
}
function forgetNativeUsers() { bizCache.clear(); }

/** 소켓 방송 한 건 — 표시만 한다(기다리지 않는다). project:·conv: 방은 보지 않는다(대부분 business 방에도 같이 간다). */
function onBroadcast(packet, opts) {
  const name = packet && Array.isArray(packet.data) ? packet.data[0] : null;
  if (!EVENTS.has(name) || !opts || !opts.rooms || disabled()) return;
  for (const room of opts.rooms) {
    const m = /^(user|business):(\d+)$/.exec(String(room));
    if (!m) continue;
    if (m[1] === 'user') touchUser(m[2]);
    else nativeUsersOf(Number(m[2])).then((ids) => ids.forEach((id) => touchUser(id)));
  }
}

// ── 계산·발송 ─────────────────────────────────────────
const lastSentAt = new Map();   // endpoint → 마지막 조용한 발송 시각
const cappedAt = new Map();     // endpoint → 하루 상한을 기록한 시각(한 줄만 남기게)
const chain = new Map();        // endpoint → Promise (같은 기기를 두 계정이 동시에 계산하지 않게)

async function log(row, fields) {
  try {
    const { PushLog } = require('../models');
    await PushLog.create({ user_id: row.user_id, subscription_id: row.id, endpoint_host: row.kind, category: CATEGORY, payload_title: null, ...fields });
  } catch (e) { console.error('[badgeSync] log failed:', e.message); }
}

async function syncUser(userId) {
  if (disabled()) return;
  const { PushSubscription } = require('../models');
  // 범위: 그 사람의 기기 구독(기기 단위 — 워크스페이스가 없다)
  const rows = await PushSubscription.findAll({ where: { user_id: userId, kind: KINDS, expired_at: null }, limit: 50 });
  if (!rows.length) return;
  require('./accountUnread').invalidate(userId);   // 30초 캐시가 읽기 전 숫자를 주지 않게(다른 계정 기기에 더해지는 몫)
  for (const row of rows) {
    const job = (chain.get(row.endpoint) || Promise.resolve()).then(() => syncDevice(row))
      .catch((e) => console.warn('[badgeSync] device:', e.message));
    chain.set(row.endpoint, job);
    await job;
    if (chain.get(row.endpoint) === job) chain.delete(row.endpoint);
  }
}

async function sentInDay(rows) {
  const { PushLog } = require('../models');
  return PushLog.count({
    where: {
      user_id: [...new Set(rows.map((r) => r.user_id))], subscription_id: rows.map((r) => r.id),
      category: CATEGORY, status: 'sent', created_at: { [Op.gte]: new Date(Date.now() - DAY_MS) },
    },
  });
}

async function syncDevice(row) {
  const { PushSubscription } = require('../models');
  const appBadge = require('./appBadge');
  const before = await PushSubscription.findByPk(row.id, { attributes: ['id', 'last_badge', 'expired_at'] });
  if (!before || before.expired_at) return;
  const prev = before.last_badge;
  const { n, rows } = await appBadge.deviceBadge(row.endpoint, row.user_id);
  if (n === prev) return;
  // 계산하는 사이 보통 푸시가 새 숫자를 세웠으면 낡은 값으로 덮지 않는다 — 그 값일 때만 바꾸고, 아니면 다시 센다.
  const swap = async (from, to) => {
    const [hit] = await PushSubscription.update({ last_badge: to }, { where: { endpoint: row.endpoint, expired_at: null, last_badge: from }, silent: true });
    return hit > 0;
  };
  if (prev !== null && n > prev) { await swap(prev, n); return; }   // 올리지 않는다 — 위쪽 값만 따라간다

  const since = Date.now() - (lastSentAt.get(row.endpoint) || 0);
  if (since < timing.gapMs) {
    if (!pending.has(row.user_id)) {
      await log(row, { status: 'skipped', error_message: 'rate_limit' });
      touchUser(row.user_id, timing.gapMs - since + 50);
    }
    return;
  }
  if (await sentInDay(rows) >= timing.dailyMax) {
    if (Date.now() - (cappedAt.get(row.endpoint) || 0) > DAY_MS) {
      cappedAt.set(row.endpoint, Date.now());
      await log(row, { status: 'skipped', error_message: 'rate_limit' });
    }
    return;
  }
  if (!await swap(prev, n)) { touchUser(row.user_id); return; }
  lastSentAt.set(row.endpoint, Date.now());
  if (lastSentAt.size > 5000) lastSentAt.clear();

  const r = await sender(row.device_token, { silentBadge: true, badge: n });
  if (r.ok) { await log(row, { status: 'sent', status_code: 200 }); return; }
  await swap(n, prev);   // 못 갔다 — 다음 신호가 다시 판단하게
  if (r.reason === 'no_apns_key') { await log(row, { status: 'skipped', error_message: 'no_apns_key' }); return; }
  if (r.status === 410) {
    await log(row, { status: 'expired', status_code: 410 });
    await PushSubscription.destroy({ where: { id: row.id } });
    return;
  }
  await log(row, { status: 'failed', status_code: r.status || null, error_message: String(r.reason || '').slice(0, 500) });
  require('./pushHealth').afterPermanentFailure(row, row.user_id).catch(() => null);
}

// 검사용 — 가짜 발송기·짧은 시간
function _setSender(fn) { sender = fn; }
function _setTiming(t) { Object.assign(timing, t); }
function _reset() { lastSentAt.clear(); cappedAt.clear(); for (const t of pending.values()) clearTimeout(t); pending.clear(); bizCache.clear(); }

module.exports = { onBroadcast, touchUser, forgetNativeUsers, _setSender, _setTiming, _reset };
