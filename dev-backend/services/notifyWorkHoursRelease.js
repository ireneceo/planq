// 근무 시간 맞춤 알림 — 근무가 시작되면 잡아 둔 알림을 «묶어서 한 번» 알린다 (2026-12-11 · docs/WORK_HOURS_NOTIFY_DESIGN.md §3-3)
//   Irene «근무시간이 되면 한번에 밀린 알림 줘야 하는 건 아니야?» → «권고대로»: 사람×워크스페이스마다 요약 푸시 1번 + 요약 메일 1통.
//
//   후보 = held_at 있고 released_at 없음. 묶음이 아직 근무 밖이면 다음 회차(설정을 끄면 바로 풀린다).
//   풀 때 **먼저 잡는다** — 행마다 released_at 을 원자 UPDATE 로 찍고 바뀐 행만 내 것(이중 발송 방지, 메신저 크론 B2 와 같은 방식).
//   안 읽은 행만 알린다(그 사이 앱에서 읽었으면 빠짐 · 다 읽었으면 아무것도 안 보냄). 사람이 쓴 글(알림 본문)은 푸시에 싣지 않는다.
//   마지막에 묶음 전부 email_escalated_at 을 찍는다 — 5분 재알림 크론이 다시 집지 않게.
const { Op } = require('sequelize');

const INTERVAL_MS = 60 * 1000;
const PER_RUN_LIMIT = 500;
let running = false;

async function runOnce() {
  if (running) return null;
  running = true;
  try {
    const { Notification, User, Business } = require('../models');
    const { sequelize } = require('../config/database');
    const workHours = require('./notifyWorkHours');
    const { isAllowed } = require('../routes/notifications');
    const { toMailItems, ESCALATE_KINDS } = require('./unreadEscalationCron');

    const all = await Notification.findAll({
      where: { held_at: { [Op.ne]: null }, released_at: null },
      order: [['held_at', 'ASC']],
      limit: PER_RUN_LIMIT,
    });
    if (!all.length) return { groups: 0, pushes: 0, emails: 0, released: 0 };

    const groups = new Map();
    for (const r of all) {
      const key = `${r.user_id}|${r.business_id ?? 'null'}`;
      if (!groups.has(key)) groups.set(key, { userId: r.user_id, businessId: r.business_id ?? null, list: [] });
      groups.get(key).list.push(r);
    }
    // 지운 워크스페이스의 묶음은 보내지 않고 닫는다(cronalive)
    const aliveRows = await require('./workspaceAlive').filterAliveRows(all);
    const aliveIds = new Set(aliveRows.map((r) => r.id));

    let pushes = 0; let emails = 0; let released = 0; let groupsDone = 0;
    for (const g of groups.values()) {
      if ((await workHours.isOffNow(g.userId, g.businessId)).off) continue;   // 아직 근무 밖

      // 먼저 잡는다 — 바뀐 행만 내 것
      const mine = [];
      for (const r of g.list) {
        const [n] = await Notification.update({ released_at: new Date() }, { where: { id: r.id, released_at: null } });
        if (n === 1) mine.push(r);
      }
      if (!mine.length) continue;
      groupsDone += 1;
      released += mine.length;
      const ids = mine.map((r) => r.id);

      try {
        const alive = mine.every((r) => !r.business_id || aliveIds.has(r.id));
        const user = await User.findByPk(g.userId, { attributes: ['id', 'email', 'name', 'language', 'is_guest', 'is_ai', 'status'] });
        const recipientOk = alive && user && !user.is_guest && !user.is_ai && user.status === 'active'
          && (!g.businessId || await require('./notifyRecipient').isWorkspaceRecipient(g.userId, g.businessId));
        if (recipientOk) {
          // 안 읽은 것만 — 잡은 뒤 다시 읽는다(읽음은 앱에서 언제든 찍힌다)
          const fresh = await Notification.findAll({ where: { id: ids, read_at: null } });
          if (fresh.length) {
            const lang = user.language === 'en' ? 'en' : 'ko';
            let wsName = null;
            if (g.businessId) {
              const biz = await Business.findByPk(g.businessId, { attributes: ['name', 'brand_name'] });
              wsName = biz ? (biz.brand_name || biz.name || null) : null;
            }
            const kindOk = async (kind, ch, cache) => {
              const k = `${kind}:${ch}`;
              if (!cache.has(k)) cache.set(k, await isAllowed(g.userId, g.businessId, kind, ch));
              return cache.get(k);
            };
            const cache = new Map();

            // ① 요약 푸시 1번
            let pushRows = 0;
            for (const r of fresh) if (await kindOk(r.event_kind, 'push', cache)) pushRows += 1;
            if (pushRows) {
              const { withWorkspace } = require('./notification_link');
              const { sendPushToUser } = require('./push_service');
              const title = lang === 'en' ? `${fresh.length} notification${fresh.length > 1 ? 's' : ''} while you were away` : `쉬는 동안 온 알림 ${fresh.length}건`;
              await sendPushToUser(g.userId, {
                title,
                body: wsName || 'PlanQ',
                link: withWorkspace('/notifications', g.businessId),
                tag: `offhours-digest:${g.businessId || 0}`,
              }).catch((e) => console.warn('[workHoursRelease push]', e.message));
              pushes += 1;
            }

            // ② 요약 메일 1통 — 원래 바로 나갔을 메일(held_mail) 또는 5분 재알림 대상(종류 + push_fallback)
            const fallbackOk = await kindOk('push_fallback', 'email', cache);
            const mailRows = [];
            for (const r of fresh) {
              if (r.email_escalated_at) continue;
              if (!(await kindOk(r.event_kind, 'email', cache))) continue;
              if (r.held_mail || (ESCALATE_KINDS.includes(r.event_kind) && fallbackOk)) mailRows.push(r);
            }
            if (mailRows.length && user.email) {
              const { sendUnreadNotificationEmail } = require('./emailService');
              const ok = await sendUnreadNotificationEmail({
                to: user.email, name: user.name, lang: user.language,
                items: toMailItems(mailRows), count: mailRows.length,
                workspaceName: wsName, businessId: g.businessId || null,
              }).catch(() => false);
              if (ok) emails += 1;
            }
          }
        }
      } catch (e) {
        console.error('[workHoursRelease group]', g.userId, g.businessId, e.message);
      }
      // 5분 재알림 크론이 다시 집지 않게 — 보냈든 안 보냈든
      await Notification.update({ email_escalated_at: sequelize.fn('COALESCE', sequelize.col('email_escalated_at'), new Date()) }, { where: { id: ids } });
    }
    if (groupsDone) console.log('[workHoursRelease]', JSON.stringify({ groups: groupsDone, pushes, emails, released }));
    return { groups: groupsDone, pushes, emails, released };
  } finally {
    running = false;
  }
}

let timer = null;
function initWorkHoursReleaseCron() {
  if (timer) return;
  timer = setInterval(() => { runOnce().catch((e) => console.error('[workHoursRelease]', e.message)); }, INTERVAL_MS);
  console.log('[workHoursRelease] cron started — every 1min');
}

module.exports = { runOnce, initWorkHoursReleaseCron };
