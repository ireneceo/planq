// 메신저 알림 크론 — 안 읽은 알림을 N분 뒤 카카오톡·WhatsApp 으로 한 통(설계 §2 · §11).
//   unreadEscalationCron(메일 안전망)과 같은 모양이되 **유료라 규칙이 더 엄하다**:
//   B1 기본 꺼짐(isOptedIn) · B2 먼저 잡고(행마다 원자 UPDATE) 보낸다 · B3 때를 놓친 건 버린다(큐 없음) ·
//   B6 사람 20 / 워크스페이스 300 / 플랫폼 하루 예산 · D1 체험 중 0통 · 연결된 번호가 있는 사람에서 출발.
const { Op } = require('sequelize');
const prefs = require('../notificationPrefs');
const { outsideTitleFor, neutral } = require('./outsideTitle');
const send = require('./send');
const { isStaffOf } = require('./contacts');
const { paidStatus } = require('./paid');
const rates = require('../../config/messengerRates');
const credits = require('./credits');

const INTERVAL_MS = 60 * 1000;
const MAX_AGE_HOURS = 24;
const PER_RUN_LIMIT = 500;
const USER_DAILY_MAX = 20;
const BIZ_DAILY_MAX = 300;
const INACTIVE_DAYS = 90;
const QUIET = { from: 22, to: 8 };
let running = false;

const dayAgo = () => new Date(Date.now() - 24 * 3600 * 1000);

function hourIn(tz) {
  try { return Number(new Intl.DateTimeFormat('en-US', { timeZone: tz || 'Asia/Seoul', hour: '2-digit', hour12: false }).format(new Date())) % 24; }
  catch { return new Date().getHours(); }
}
const inQuiet = (tz) => { const h = hourIn(tz); return h >= QUIET.from || h < QUIET.to; };

// 하루 사용량 — messenger_logs 로 센다(재시작 무관)
async function sentCount(where) {
  const { MessengerLog } = require('../../models');
  return MessengerLog.count({ where: { ...where, kind: 'alert', status: 'sent', created_at: { [Op.gte]: dayAgo() } } });
}
async function platformSpentKrw() {
  const { MessengerLog } = require('../../models');
  return Number(await MessengerLog.sum('cost_krw', { where: { status: 'sent', created_at: { [Op.gte]: dayAgo() } } })) || 0;
}
let budgetMailDay = '';
async function budgetExceeded() {
  const budget = Number(process.env.MESSENGER_DAILY_BUDGET_KRW || 20000);
  const spent = await platformSpentKrw();
  if (spent < budget) return false;
  const today = new Date().toISOString().slice(0, 10);
  if (budgetMailDay !== today) {
    budgetMailDay = today;
    try {
      await require('../platformNotify').notifyPlatformAdmins({ eventKind: 'system', emailOnly: true,
        title: '[운영] 메신저 알림 하루 예산 초과 — 오늘 발송 멈춤', body: `최근 24시간 ${spent}원 / 예산 ${budget}원 (MESSENGER_DAILY_BUDGET_KRW)` });
    } catch (e) { console.warn('[messenger budget mail]', e.message); }
  }
  return true;
}

// 버튼 경로 허용 목록 — 로그인해야 열리는 앱 화면만 밖으로 싣는다. 서명(/sign/<토큰>)·초대(/invite/<토큰>) 같은
//   무인증 토큰 주소가 솔라피·카카오·Meta 를 거치지 않게(Fable 완료 검증 B-1). 목록 밖·외부 주소 = 알림 목록.
const SAFE_PREFIXES = ['tasks', 'calendar', 'docs', 'posts', 'attendance', 'talk', 'projects', 'business', 'notifications', 'leave'];
function safeLink(link) {
  const s = String(link || '').replace(/^https:\/\/(dev\.)?planq\.kr(?=\/)/, ''); // 우리 앱 절대 주소는 경로로
  if (/\.\.|%2e|\\/i.test(s)) return '/notifications'; // 정규화 전에 판정하므로 «..» 같은 우회 모양은 아예 받지 않는다
  const m = s.match(/^\/([a-z-]+)(?:[/?#]|$)/);
  return m && SAFE_PREFIXES.includes(m[1]) ? s : '/notifications';
}

async function logSkip(fields, reason) {
  try { await require('../../models').MessengerLog.create({ ...fields, kind: 'alert', status: 'skipped', skip_reason: reason }); } catch { /* 기록 실패는 넘긴다 */ }
}

/** 한 회차. opts.now 는 검사용. 돌려주는 값 = { candidates, claimed, sent, skipped } */
// cronalive-exempt: 아래 후보 조회를 services/workspaceAlive.filterAliveRows 로 거른다(하위 폴더라 경로가 ../workspaceAlive 라 가드 정규식이 못 본다)
async function runOnce() {
  if (running) return { skipped: 'running' };
  running = true;
  const stats = { candidates: 0, claimed: 0, sent: 0, skipped: 0, failed: 0 };
  try {
    const M = require('../../models');
    // 결제·체험 안내 예약 줄(A-2) — 알림 행과 따로 센다(실패해도 알림 크론은 계속)
    try { stats.account = await require('./account').flushQueued(); } catch (e) { console.warn('[messenger account flush]', e.message); }
    // 0) 키가 하나도 없으면 아무것도 안 잡는다(키 없는 서버에서 행을 찍어 두면 키를 넣은 뒤 잘 보낼 것이 이미 «처리됨» 이 된다)
    if (!['kakao', 'whatsapp'].some((ch) => require('./send').channelReady(ch))) return stats;
    // 1) 연결된 번호가 있는 사람에서 출발 — 전 사용자 행을 매분 찍지 않는다(§11 B3)
    const contacts = await M.MessengerContact.findAll({
      where: { revoked_at: null, verified_at: { [Op.ne]: null }, needs_check: false },
      attributes: ['id', 'user_id', 'channel', 'phone_e164', 'verified_at'],
    });
    if (!contacts.length) return stats;
    const byUser = new Map();
    for (const c of contacts) { if (!byUser.has(c.user_id)) byUser.set(c.user_id, []); byUser.get(c.user_id).push(c); }
    const userIds = [...byUser.keys()];
    const users = await M.User.findAll({ where: { id: userIds }, attributes: ['id', 'status', 'is_guest', 'is_ai', 'timezone', 'language', 'last_login_at'] });
    const userMap = new Map(users.map((u) => [u.id, u]));
    const settings = new Map((await M.MessengerSetting.findAll({ where: { user_id: userIds } })).map((s) => [s.user_id, s]));

    const now = Date.now();
    const rows = await require('../workspaceAlive').filterAliveRows(await M.Notification.findAll({
      where: {
        user_id: userIds, read_at: null, messenger_escalated_at: null,
        business_id: { [Op.ne]: null },
        event_kind: { [Op.in]: prefs.MESSENGER_KINDS },
        created_at: { [Op.gte]: new Date(now - MAX_AGE_HOURS * 3600 * 1000), [Op.lte]: new Date(now - 60 * 1000) },
      },
      attributes: ['id', 'user_id', 'business_id', 'event_kind', 'title', 'link', 'entity_type', 'entity_id', 'created_at', 'offhours_pass'],
      order: [['created_at', 'ASC']], limit: PER_RUN_LIMIT,
    }));
    stats.candidates = rows.length;

    // 2) 사람별 지연(1·5·30분)이 지난 행만 — 덜 지난 행은 다음 회차로(아직 잡지 않는다)
    const ready = rows.filter((r) => {
      const d = (settings.get(r.user_id)?.delay_min) || 5;
      return new Date(r.get('created_at')).getTime() <= now - d * 60 * 1000;
    });

    // 3) 먼저 잡는다 — 행마다 원자 UPDATE, 내가 바꾼 행만 내 것(§11 B2). 보내지 않을 행도 찍는다(나중에 켤 때 한꺼번에 터지지 않게).
    const claimed = [];
    for (const r of ready) {
      const [n] = await M.Notification.update({ messenger_escalated_at: new Date() },
        { where: { id: r.id, messenger_escalated_at: null, read_at: null } });
      if (n === 1) claimed.push(r);
    }
    stats.claimed = claimed.length;
    if (!claimed.length) return stats;

    // 4) (사람 × 워크스페이스) 묶음
    const groups = new Map();
    for (const r of claimed) {
      const k = `${r.user_id}:${r.business_id}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }
    const overBudget = await budgetExceeded();
    const bizCache = new Map();

    for (const [, grp] of groups) {
      const userId = grp[0].user_id;
      const businessId = grp[0].business_id;
      const u = userMap.get(userId);
      const base = { user_id: userId, business_id: businessId, notification_ids: grp.map((r) => r.id) };
      const lang = u && u.language === 'en' ? 'en' : 'ko';
      for (const contact of byUser.get(userId) || []) {
        const ch = contact.channel;
        const lb = { ...base, channel: ch };
        // 채널마다 켠 종류 + 켠 시각·연결 시각 이후 행만(§11 B3)
        const sendable = [];
        for (const r of grp) {
          const since = await prefs.isOptedIn(userId, businessId, r.event_kind, ch);
          if (!since) continue;
          const floor = Math.max(new Date(since).getTime(), new Date(contact.verified_at).getTime());
          if (new Date(r.get('created_at')).getTime() >= floor) sendable.push(r);
        }
        if (!sendable.length) continue;   // 이 채널은 끈 사람 — 기록할 것 없음
        lb.notification_ids = sendable.map((r) => r.id);
        const skip = async (why) => { stats.skipped += 1; await logSkip(lb, why); };
        if (!u || u.status !== 'active' || u.is_guest || u.is_ai) { await skip('account_inactive'); continue; }
        if (u.last_login_at && now - new Date(u.last_login_at).getTime() > INACTIVE_DAYS * 86400000) { await skip('inactive_90d'); continue; }
        if (!(await isStaffOf(userId, businessId))) { await skip('not_staff'); continue; }
        if (!bizCache.has(businessId)) bizCache.set(businessId, await paidStatus(businessId));
        const biz = bizCache.get(businessId);
        if (!biz.paid) { await skip(biz.reason); continue; }
        if (!biz.enabled) { await skip('ws_off'); continue; }   // 선택 기능 — 대표가 켠 워크스페이스만(STEP1_CREDITS_DESIGN §3-1)
        const rate = rates.rateFor(ch, contact.phone_e164);
        if (!rate) { await skip('unsupported_country'); continue; }   // 단가표에 없는 나라는 보내지 않는다(§2)
        if (settings.get(userId)?.quiet_on && inQuiet(u.timezone)) { await skip('quiet_hours'); continue; }
        // 근무 시간 맞춤 알림(services/notifyWorkHours) — 만들 땐 근무 중이었는데 기다리는 사이 근무 밖이 된 경우(잡힌 행은 애초에 후보가 아니다)
        //   ★ 관문을 통과한 행(offhours_pass — 긴급·일정 시작·결제)은 근무 밖에도 간다. 나머지만 건너뛴다.
        if ((await require('../notifyWorkHours').isOffNow(userId, businessId)).off) {
          const passOnly = sendable.filter((r) => r.offhours_pass);
          if (!passOnly.length) { await skip('work_hours'); continue; }
          sendable.length = 0; sendable.push(...passOnly);
          lb.notification_ids = sendable.map((r) => r.id);
        }
        if (overBudget) { await skip('budget'); continue; }
        if (await sentCount({ user_id: userId }) >= USER_DAILY_MAX) { await skip('user_daily_cap'); continue; }
        if (await sentCount({ business_id: businessId }) >= BIZ_DAILY_MAX) { await skip('biz_daily_cap'); continue; }

        // 크레딧 — 보내기 전에 차감, 못 보냈으면 되돌린다(§3-6). 모자라면 메신저만 건너뜀(푸시·메일·앱 알림은 이미 갔다)
        let hold;
        try { hold = await credits.reserve({ businessId, planCode: biz.planCode, credits: rate.credits }); }
        catch (e) { console.warn('[messenger] credit reserve', businessId, e.message); await skip('credit_error'); continue; }   // 한 곳의 원장 오류가 이 회차 다른 알림을 버리지 않게(Fable 비차단 2)
        if (!hold.ok) { await skip('no_credit'); continue; }

        const first = sendable[0];
        const title = await outsideTitleFor(first, lang);
        const bundle = sendable.length > 1;
        const { withWorkspace } = require('../notification_link');
        const path = String(withWorkspace(safeLink(bundle ? null : first.link), businessId) || '/notifications').replace(/^https?:\/\/[^/]+/, '').replace(/^\//, '');
        let r;
        try {
          r = await send.sendAlert({
          userId, businessId, channel: ch, to: contact.phone_e164, bundle, lang,
          notificationIds: lb.notification_ids, credit: { ref: hold.ref, credits: hold.credits },
          content: {
            workspace: biz.name, title, titleMasked: title === neutral(lang), eventKind: first.event_kind,
            count: sendable.length, path, time: send.fmtTime(new Date(first.get('created_at')), lang, u.timezone),
          },
          });
        } catch (e) { r = { failed: true, ours: true, error: e.message }; }
        if (!r.ok) await credits.refund({ businessId, ref: hold.ref }).catch((e) => console.warn('[messenger credit refund]', e.message));
        if (r.ok) { stats.sent += 1; if (contact.fail_streak) await M.MessengerContact.update({ fail_streak: 0 }, { where: { id: contact.id } }); }
        else if (r.failed) {
          stats.failed += 1;
          if (!r.ours) {   // 받는 쪽 문제 3번 연속 → 확인 필요(설정 화면에 표시, 발송 멈춤)
            const c = await M.MessengerContact.findByPk(contact.id);
            if (c) { const fs = (c.fail_streak || 0) + 1; await c.update({ fail_streak: fs, needs_check: fs >= 3 }); }
          }
        } else stats.skipped += 1;
      }
    }
    return stats;
  } catch (e) {
    console.error('[messenger escalation]', e.message);
    return { ...stats, error: e.message };
  } finally { running = false; }
}

async function purgeOldLogs() {
  try {
    const M = require('../../models');
    const cutoff = new Date(Date.now() - 180 * 86400000);
    await M.MessengerLog.destroy({ where: { created_at: { [Op.lt]: cutoff } } });
    await M.MessengerVerifyLog.destroy({ where: { created_at: { [Op.lt]: cutoff } } });
  } catch (e) { console.warn('[messenger purge]', e.message); }
}

function initMessengerEscalationCron() {
  setInterval(() => { runOnce().catch((e) => console.warn('[messenger cron]', e.message)); }, INTERVAL_MS);
  setInterval(purgeOldLogs, 24 * 3600 * 1000);
}

module.exports = { paidStatus, safeLink, runOnce, initMessengerEscalationCron, inQuiet, USER_DAILY_MAX, BIZ_DAILY_MAX };
