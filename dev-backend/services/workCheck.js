// services/workCheck.js — 무료 «내 업무 점검» 숫자 (2026-12-11 · docs/diagnosis/WORK_CHECK_DESIGN.md §3·§13)
//
// 읽기만 한다. 보는 사람마다 따로 센다 — 범위는 그 사람이 볼 수 있는 메일함(mailIdentity.accessibleAccountIds:
//   공용 + 본인 개인)뿐이다. 대표도 직원 개인 메일함은 합계에 안 들어간다. 사람별 순위·남의 업무량은 만들지 않는다.
//
// 숫자 세 갈래 (Fable design §13-1):
//   ① 하루 안 답 비율 · ③ 답장까지 중간값 — waitsOf(사람 메일 triage='human', 스팸 아님) · «내가 보는 메일함» 분모
//   ②-a «답변 필요» — Q mail «답변 필요» 폴더와 **같은 술어**(folderWhere + folderOwnershipWhere) · «내 담당» 분모
//   ②-b «그보다 오래된, 메일로 답한 기록이 없는 요청» — waitsOf 미답 ∧ reply_needed=0 ∧ 사람이 치운 것(dismissed·handled·replied) 아님
// 진단 도구(scripts/diagnosis-report.js)와 waitsOf 를 공유한다 — 정본은 이 파일.
const { Op, QueryTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const { EmailThread, EmailAccount, EmailAccountFolder } = require('../models');
const { accessibleAccountIds } = require('./mailIdentity');
const { folderWhere } = require('./mailFolders');
const { folderOwnershipWhere } = require('./mailTodoWhere');

const H = 3600 * 1000;
const DAY = 24 * H;
const DAYS = 30;
const BACKFILL_LIMIT = 300;          // services/emailImapCron.js BACKFILL_LIMIT 와 같은 값 — 실제 기간 계산에 쓴다
const MIN_SAMPLE = 5;                // 이보다 적으면 비율·중간값을 숨긴다
const TASK_MIN = 20;                 // 내 열린 업무가 이보다 적으면 «마감 지난 업무» 를 판단하지 않는다(Fable §13-6)
const CLEARED_REASONS = ['dismissed', 'handled', 'replied'];   // 사람이 «답 안 해도 됨/답함» 으로 치운 것
const LIST_MAX = 30;

// 바깥에서 온 메일(inbound) 하나가 «기다림» 을 연다 · 그 뒤 첫 outbound 가 닫는다 ·
//   기다리는 동안 더 온 inbound 는 같은 기다림 · 기간 시작 전에 열린 기다림은 세지 않는다.
//   msgs: 한 스레드의 메시지, sent_at 오름차순. → [{ startedAt, hours|null }]
function waitsOf(msgs, fromMs) {
  const out = [];
  let start = null;
  for (const m of msgs) {
    const t = new Date(m.sent_at).getTime();
    if (m.direction === 'inbound') {
      if (start === null) start = t;
    } else if (start !== null) {
      if (start >= fromMs) out.push({ startedAt: start, hours: (t - start) / H });
      start = null;
    }
  }
  if (start !== null && start >= fromMs) out.push({ startedAt: start, hours: null });
  return out;
}

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos); const hi = Math.ceil(pos);
  return Math.round((sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)) * 10) / 10;
}

// 메일 읽기 상태 — 받은편지함·보낸편지함 첫 가져오기가 끝났나(§13-1: 둘 다 끝난 뒤에 첫 계산).
//   보낸편지함 행이 없거나 꺼졌거나 오류면(못 찾는 서버) 끝난 것으로 본다 — 영원히 «읽는 중» 에 갇히지 않게.
async function syncStateOf(businessId, accountIds) {
  const empty = { accounts: 0, ready: false, reading: false, inbox_done: 0, sent_done: 0, errors: 0 };
  if (!accountIds.length) return empty;
  const all = await EmailAccount.findAll({
    where: { business_id: businessId, id: { [Op.in]: accountIds } },
    attributes: ['id', 'is_active', 'imap_last_uid', 'last_sync_at', 'last_sync_error', 'created_at'], raw: true,
  });
  // 셀 메일함 = 켜진 것 + 꺼졌어도 이미 받은 메일이 있는 것(꺼진 메일함의 지난 메일도 내 기록이다)
  const withMail = new Set((await EmailThread.findAll({
    where: { business_id: businessId, account_id: { [Op.in]: all.map((a) => a.id) } },
    attributes: ['account_id'], group: ['account_id'], raw: true,
  })).map((r) => r.account_id));
  const accounts = all.filter((a) => a.is_active || withMail.has(a.id));
  if (!accounts.length) return empty;
  const folders = await EmailAccountFolder.findAll({
    where: { account_id: { [Op.in]: accounts.map((a) => a.id) }, role: 'sent' },
    attributes: ['account_id', 'folder', 'last_uid', 'last_synced_at', 'last_error', 'enabled'], raw: true,
  });
  const sentBy = new Map(folders.map((f) => [f.account_id, f]));
  let inboxDone = 0; let sentDone = 0; let errors = 0;
  const now = Date.now();
  for (const a of accounts) {
    // 꺼졌거나 연결 오류인 메일함은 더 읽을 것이 없다 — 있는 메일로 센다(영원히 «읽는 중» 에 갇히지 않게)
    const settled = !a.is_active || !!a.last_sync_error;
    if (a.is_active && a.last_sync_error) errors += 1;
    const inbox = settled || Number(a.imap_last_uid) > 0 || !!a.last_sync_at;
    if (inbox) inboxDone += 1;
    const f = sentBy.get(a.id);
    const old = now - new Date(a.created_at).getTime() > 20 * 60 * 1000;
    const sent = settled || (f
      ? (Number(f.last_uid) > 0 || !!f.last_synced_at || !f.enabled || !!f.last_error || (!f.folder && old))
      : (inbox && old));
    if (sent) sentDone += 1;
  }
  const ready = inboxDone === accounts.length && sentDone === accounts.length;
  return { accounts: accounts.length, ready, reading: !ready, inbox_done: inboxDone, sent_done: sentDone, errors };
}

// ②-a — Q mail «답변 필요» 폴더와 같은 where. 목록 라우트(routes/email_threads.js GET list)와 같은 조립.
async function replyNeededWhere(businessId, userId, accountIds) {
  const where = { business_id: businessId, ...folderWhere('reply_needed', userId, businessId), account_id: { [Op.in]: accountIds } };
  const own = await folderOwnershipWhere('reply_needed', false, businessId, userId, accountIds);
  if (own) where[Op.and] = [...(where[Op.and] || []), own];
  return where;
}

const threadRow = (t) => ({ id: t.id, subject: t.subject || '', last_message_at: t.last_message_at });

// 매번 실시간으로 세는 부분(§13-3) — «이미 답했어요» 를 누르면 바로 줄어야 한다.
async function liveCounts({ businessId, userId, accountIds, withLists = false, now = Date.now() }) {
  if (!accountIds.length) return { reply_needed: { count: 0, over_3d: 0, items: [] }, older_unanswered: { count: 0, items: [] } };
  const rnWhere = await replyNeededWhere(businessId, userId, accountIds);
  const rnCount = await EmailThread.count({ where: rnWhere });
  const rnOver3d = await EmailThread.count({ where: { ...rnWhere, last_message_at: { [Op.lt]: new Date(now - 3 * DAY) } } });
  let rnItems = [];
  if (withLists) {
    rnItems = (await EmailThread.findAll({
      where: rnWhere, order: [['last_message_at', 'ASC']], limit: LIST_MAX, raw: true,
      attributes: ['id', 'subject', 'last_message_at', 'account_id'],
    })).map(threadRow);
  }
  const older = await olderUnanswered({ businessId, accountIds, now });
  let olderItems = [];
  if (withLists && older.threadIds.length) {
    olderItems = (await EmailThread.findAll({
      where: { business_id: businessId, id: { [Op.in]: older.threadIds.slice(0, LIST_MAX) } },
      order: [['last_message_at', 'ASC']], raw: true,
      attributes: ['id', 'subject', 'last_message_at', 'account_id'],
    })).map(threadRow);
  }
  return {
    reply_needed: { count: rnCount, over_3d: rnOver3d, items: rnItems },
    older_unanswered: { count: older.threadIds.length, items: olderItems },
  };
}

// 사람 메일 메시지(스팸·내부 메모 제외) — 보는 사람의 메일함만
async function humanMessages(businessId, accountIds, sinceMs) {
  return sequelize.query(`
    SELECT m.thread_id, m.direction, m.sent_at, th.account_id
    FROM email_messages m
    JOIN email_threads th ON th.id = m.thread_id
    WHERE m.business_id = :biz AND th.business_id = :biz AND th.account_id IN (:accts)
      AND th.status <> 'spam' AND th.triage = 'human'
      AND m.internal_only = 0 AND m.source_folder <> 'spam' AND m.sent_at >= :since
    ORDER BY m.thread_id, m.sent_at, m.id`,
  { replacements: { biz: businessId, accts: accountIds, since: new Date(sinceMs) }, type: QueryTypes.SELECT });
}

function groupByThread(msgs) {
  const by = new Map();
  for (const m of msgs) { if (!by.has(m.thread_id)) by.set(m.thread_id, []); by.get(m.thread_id).push(m); }
  return by;
}

// ②-b — 미답 기다림이 있는데 «답변 필요» 표시가 없고, 사람이 치우지도 않은 스레드
async function olderUnanswered({ businessId, accountIds, now = Date.now() }) {
  const fromMs = now - DAYS * DAY;
  const msgs = await humanMessages(businessId, accountIds, fromMs - 14 * DAY);
  const openIds = [];
  for (const [tid, list] of groupByThread(msgs)) {
    if (waitsOf(list, fromMs).some((w) => w.hours === null)) openIds.push(tid);
  }
  if (!openIds.length) return { threadIds: [] };
  const rows = await EmailThread.findAll({
    where: {
      business_id: businessId, id: { [Op.in]: openIds }, reply_needed: false,
      status: { [Op.ne]: 'spam' },
      [Op.or]: [{ reply_needed_reason: null }, { reply_needed_reason: { [Op.notIn]: CLEARED_REASONS } }],
    },
    attributes: ['id'], order: [['last_message_at', 'ASC'], ['id', 'ASC']], raw: true,
  });
  return { threadIds: rows.map((r) => r.id) };   // 오래된 순 — 목록은 앞에서 30건(= 가장 오래된 30건)
}

// 실제 기간 — 첫 가져오기 300통 상한에 걸린 폴더가 있으면 그 폴더의 가장 오래된 메일이 시작점이다(§13 비차단).
async function coverageStart(businessId, accountIds, fromMs) {
  const rows = await sequelize.query(`
    SELECT th.account_id, m.direction, COUNT(*) n, MIN(m.sent_at) oldest
    FROM email_messages m JOIN email_threads th ON th.id = m.thread_id
    WHERE m.business_id = :biz AND th.business_id = :biz AND th.account_id IN (:accts) AND m.sent_at >= :since
    GROUP BY th.account_id, m.direction`,
  { replacements: { biz: businessId, accts: accountIds, since: new Date(fromMs) }, type: QueryTypes.SELECT });
  let start = fromMs;
  for (const r of rows) {
    if (Number(r.n) >= BACKFILL_LIMIT && r.oldest) start = Math.max(start, new Date(r.oldest).getTime());
  }
  return start;
}

// 무거운 계산(§13-3: 하루 1회) — 비율·중간값·회의 시간·내 마감 지난 업무
async function computeWorkCheck({ businessId, userId, now = Date.now() }) {
  const accountIds = await accessibleAccountIds(businessId, userId);
  const sync = await syncStateOf(businessId, accountIds);
  const fromMs = now - DAYS * DAY;
  const metrics = {};
  let periodStart = fromMs;

  if (sync.accounts > 0) {
    periodStart = await coverageStart(businessId, accountIds, fromMs);
    const msgs = await humanMessages(businessId, accountIds, fromMs - 14 * DAY);
    const waits = [];
    for (const list of groupByThread(msgs).values()) for (const w of waitsOf(list, periodStart)) waits.push(w);
    const done = waits.filter((w) => w.hours !== null).map((w) => w.hours).sort((a, b) => a - b);
    metrics.waits = waits.length;
    metrics.replied = done.length;
    metrics.replied_24h = done.filter((h) => h <= 24).length;
    metrics.within_24h_pct = waits.length >= MIN_SAMPLE ? Math.round((metrics.replied_24h / waits.length) * 100) : null;
    metrics.median_h = done.length >= MIN_SAMPLE ? quantile(done, 0.5) : null;
  }

  // 회의 시간 — 내가 만든 일정만(§13-6), 반복 원본·종일·12시간 넘는 일정 제외. 주 평균.
  const [cal] = await sequelize.query(`
    SELECT COUNT(*) n, COALESCE(SUM(TIMESTAMPDIFF(MINUTE, start_at, end_at)), 0) mins
    FROM calendar_events
    WHERE business_id = :biz AND created_by = :uid AND all_day = 0 AND rrule IS NULL
      AND start_at >= :since AND start_at < NOW()
      AND TIMESTAMPDIFF(HOUR, start_at, end_at) BETWEEN 0 AND 12`,
  { replacements: { biz: businessId, uid: userId, since: new Date(fromMs) }, type: QueryTypes.SELECT });
  metrics.meetings = Number(cal.n || 0);
  metrics.meeting_hours_week = metrics.meetings > 0 ? Math.round((Number(cal.mins) / 60) / (DAYS / 7) * 10) / 10 : null;

  // 내 마감 지난 업무 — 내 열린 업무가 20개 이상일 때만(적으면 판단 안 함)
  const [tk] = await sequelize.query(`
    SELECT COUNT(*) open_n, COALESCE(SUM(due_date < CURDATE()), 0) overdue_n
    FROM tasks WHERE business_id = :biz AND assignee_id = :uid AND status NOT IN ('completed', 'canceled')`,
  { replacements: { biz: businessId, uid: userId }, type: QueryTypes.SELECT });
  metrics.my_open_tasks = Number(tk.open_n || 0);
  metrics.my_overdue_tasks = metrics.my_open_tasks >= TASK_MIN ? Number(tk.overdue_n || 0) : null;

  metrics.accounts = sync.accounts;
  metrics.period_days = Math.max(1, Math.round((now - periodStart) / DAY));
  return { metrics, period_start: new Date(periodStart), period_end: new Date(now), sync, accountIds };
}

// 스냅샷 metrics 는 이 키만 저장한다(§13 비차단 — 화이트리스트). 제목·주소·본문 없음.
const METRIC_KEYS = [
  'waits', 'replied', 'replied_24h', 'within_24h_pct', 'median_h',
  'reply_needed', 'reply_needed_over_3d', 'older_unanswered',
  'meetings', 'meeting_hours_week', 'my_open_tasks', 'my_overdue_tasks', 'accounts', 'period_days',
];
function pickMetrics(m) {
  const out = {};
  for (const k of METRIC_KEYS) if (m[k] !== undefined) out[k] = (m[k] === null || typeof m[k] === 'number') ? m[k] : null;
  return out;
}

module.exports = {
  waitsOf, quantile, syncStateOf, liveCounts, computeWorkCheck, pickMetrics, METRIC_KEYS,
  CLEARED_REASONS, MIN_SAMPLE, DAYS,
};
