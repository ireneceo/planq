// 휴대폰 알림창 정리 — 알림창에 남은 알림 중 **앱에서 이미 읽은 것**을 가른다 (2026-12-29 fb#484).
//   안드로이드(삼성)는 아이콘 숫자를 «알림창에 남은 알림 수» 로 그린다. 앱에서 읽어도 알림창을 안 지우면
//   메뉴·종은 0 인데 아이콘만 1 로 남는다. 지우는 일은 화면(services/nativePush.syncTray)이 한다.
//   푸시 제목 = 알림 행 제목(routes/notifications notify). 한 기기 여러 계정이면 앞에 `[이름|이메일] ` 이 붙는다(push_service).
//   판정은 «확실히 읽은 것만 지운다»:
//     행이 있고 전부 읽음 → 지움 · 하나라도 안 읽음 → 둠
//     행이 없음(묶음 알림 등) → 안 읽은 알림이 하나도 없을 때만 지움 · 다른 계정 표시가 붙은 것은 늘 둔다
const { Op } = require('sequelize');
const { successResponse } = require('../middleware/errorHandler');

const WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_TITLES = 50;

/** 받은 제목 → 이 사람의 제목(계정 표시를 뗌). 다른 계정 것일 수 있으면 mine=false */
function ownTitle(raw, labels) {
  for (const l of labels) {
    const head = `[${l}] `;
    if (l && raw.startsWith(head)) return { title: raw.slice(head.length), mine: true };
  }
  return { title: raw, mine: !raw.startsWith('[') };
}

/** 지워도 되는 제목만 돌려준다(받은 문자열 그대로). 본인 행만 본다. */
async function clearableTitles(userId, input) {
  const raws = [...new Set((Array.isArray(input) ? input : [])
    .filter((t) => typeof t === 'string' && t && t.length <= 600))].slice(0, MAX_TITLES);
  if (!raws.length) return [];
  const { Notification, User } = require('../models');
  const me = await User.findByPk(userId, { attributes: ['name', 'email'] });
  if (!me) return [];
  const own = raws.map((raw) => ({ raw, ...ownTitle(raw, [me.name, me.email]) }));
  const since = { [Op.gte]: new Date(Date.now() - WINDOW_MS) };
  const rows = await Notification.findAll({
    where: { user_id: userId, created_at: since, title: own.map((o) => o.title) },
    attributes: ['title', 'read_at'], raw: true,
  });
  const unreadTotal = await Notification.count({ where: { user_id: userId, created_at: since, read_at: null } });
  return own.filter((o) => {
    const mine = rows.filter((r) => r.title === o.title);
    if (mine.length) return mine.every((r) => r.read_at);
    return o.mine && unreadTotal === 0;
  }).map((o) => o.raw);
}

/** POST /api/notifications/tray-check { titles } → { clear: [지워도 되는 제목] } */
async function trayCheck(req, res, next) {
  try {
    return successResponse(res, { clear: await clearableTitles(req.user.id, req.body?.titles) });
  } catch (err) { return next(err); }
}

module.exports = { clearableTitles, trayCheck };
