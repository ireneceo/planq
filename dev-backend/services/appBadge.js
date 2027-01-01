// 앱 아이콘 숫자 — 서버 쪽 공식 한 곳(보통 푸시 · 조용한 숫자 푸시가 같이 쓴다). docs/BADGE_SYNC_PUSH_DESIGN.md §1
//   정본은 화면이다(MainLayout → useGlobalBadge). 숫자의 뜻을 여기서 바꾸지 않는다.
//     기기 숫자 = 확인 필요 total(켜진 계정 X, 그 기기가 보는 워크스페이스 W)   ← 안 읽은 채팅방 수 포함
//               + X 의 W 가 아닌 워크스페이스들의 안 읽은 채팅 메시지 수
//               + 그 기기의 다른 계정들 종 안읽음(accountUnread)
//   W 는 기기가 알려 온 값(push_subscriptions.view_business_id)이다. 없으면 정본(active_business_id) — 추측해 저장하지 않는다.
'use strict';

/** 한 계정 몫. viewBusinessId 에 못 들어가면 정본으로 센다. */
async function accountBadge(userId, viewBusinessId) {
  const { User } = require('../models');
  const { canEnter, enterableIds, pickActiveBusinessId } = require('./workspaceMembership');
  const user = await User.findByPk(userId, { attributes: ['id', 'email', 'language', 'platform_role', 'active_business_id'] });
  if (!user) return { n: 0, ws: null };
  const ws = viewBusinessId && await canEnter(user.id, viewBusinessId)
    ? Number(viewBusinessId)
    // wsscope-exempt: 요청이 없는 발송 시점이다 — 기기가 보는 곳을 안 알려 왔을 때 화면의 첫 착지와 같은 함수로 고른다(자료 범위가 아니라 숫자만)
    : pickActiveBusinessId(user.active_business_id, await enterableIds(user.id));
  const [todo, chat] = await Promise.all([
    ws ? require('../routes/dashboard').computeTodo(user, ws) : { total: 0 },
    require('./chatUnreadTotals').unreadByBusiness(user.id),
  ]);
  const others = Math.max(0, chat.total - Number(chat.by_business[ws] || 0));
  return { n: Number(todo.total || 0) + others, ws };
}

/**
 * 한 기기(endpoint)의 숫자.
 *   켜진 계정 X = view_business_id 가 있는 행의 계정(기기가 마지막으로 알려 온 계정). 없으면 fallbackUserId.
 * @param {Map} [memo] 한 번의 발송 안에서 같은 (계정·워크스페이스)를 다시 세지 않게
 */
async function deviceBadge(endpoint, fallbackUserId, memo = new Map()) {
  const { PushSubscription } = require('../models');
  // 범위: 기기 주소 하나(구독은 기기 단위)
  const rows = await PushSubscription.findAll({ where: { endpoint, expired_at: null }, order: [['updated_at', 'DESC']], limit: 20 });
  const row = rows.find((r) => r.view_business_id) || rows.find((r) => r.user_id === Number(fallbackUserId)) || null;
  const uid = row ? row.user_id : Number(fallbackUserId);
  const view = row ? row.view_business_id : null;
  const key = `${uid}:${view || ''}`;
  if (!memo.has(key)) memo.set(key, accountBadge(uid, view));
  let { n } = await memo.get(key);
  const { unreadFor } = require('./accountUnread');
  for (const other of new Set(rows.map((r) => r.user_id))) if (other !== uid) n += await unreadFor(other);
  return { n, row, rows };
}

/** 아이콘이 보일 수 있는 위쪽 값 기록 — 같은 기기의 살아 있는 행 전부에 같은 값. */
async function rememberBadge(endpoint, n) {
  const { PushSubscription } = require('../models');
  await PushSubscription.update({ last_badge: n }, { where: { endpoint, expired_at: null }, silent: true });
}

const BADGE_LIMIT_MS = 1500;
/** 보통 푸시에 실을 숫자 — Map<endpoint, n>. 제한 시간 안에 못 센 기기는 빠진다(틀린 숫자를 싣느니 안 싣는다). */
async function badgesForPush(userId, subs, limitMs = BADGE_LIMIT_MS) {
  const out = new Map();
  const memo = new Map();
  // fcm 은 숫자를 싣지 않는다(삼성은 알림창 개수를 그린다) — 세지 않는다
  const eps = [...new Set(subs.filter((s) => s.kind !== 'fcm').map((s) => s.endpoint))];
  if (!eps.length) return out;
  let timer;
  const all = Promise.all(eps.map((ep) => deviceBadge(ep, userId, memo)
    .then((r) => { out.set(ep, r.n); })
    .catch((e) => console.warn('[appBadge]', e.message))));
  await Promise.race([all, new Promise((r) => { timer = setTimeout(r, limitMs); })]);
  clearTimeout(timer);
  return new Map(out);
}

module.exports = { accountBadge, deviceBadge, rememberBadge, badgesForPush };
