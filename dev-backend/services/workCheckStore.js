// services/workCheckStore.js — «내 업무 점검» 기록·알림·주간 갱신 (2026-12-11 · docs/diagnosis/WORK_CHECK_DESIGN.md §4·§6·§13)
//
// 행 종류(work_check_snapshots.source):
//   first / weekly / manual — 숫자 기록(주별 전·후) · interest — 관심 표시 · visit — 마지막으로 연 시각(사람당 1행) ·
//   pending — 연결했지만 아직 읽는 중(첫 결과가 나오면 알림 1번)
// 알림은 앱 안에서만(§13-4) — 메일·푸시 0 · 재알림 메일 없음.
// cronalive-exempt: 지운 워크스페이스 행은 FK CASCADE 로 사라지고, notify() 가 지운 워크스페이스·나간 멤버에게 보내지 않는다
const { Op } = require('sequelize');
const { WorkCheckSnapshot, User } = require('../models');
const { computeWorkCheck, liveCounts, pickMetrics } = require('./workCheck');
const { accessibleAccountIds } = require('./mailIdentity');
const { pickPrescriptions } = require('../config/workCheckPrescriptions');

const RESULT_SOURCES = ['first', 'weekly', 'manual'];
const DAY = 24 * 3600 * 1000;

async function latestResult(businessId, userId) {
  return WorkCheckSnapshot.findOne({
    where: { business_id: businessId, user_id: userId, source: { [Op.in]: RESULT_SOURCES } },
    order: [['created_at', 'DESC'], ['id', 'DESC']],
  });
}

// 무거운 계산 + 실시간 숫자를 합쳐 한 행으로 저장
async function saveResult({ businessId, userId, source, now = Date.now() }) {
  const r = await computeWorkCheck({ businessId, userId, now });
  const live = await liveCounts({ businessId, userId, accountIds: r.accountIds, now });
  const metrics = pickMetrics({
    ...r.metrics,
    reply_needed: live.reply_needed.count,
    reply_needed_over_3d: live.reply_needed.over_3d,
    older_unanswered: live.older_unanswered.count,
  });
  return WorkCheckSnapshot.create({
    business_id: businessId, user_id: userId, source,
    period_start: r.period_start, period_end: r.period_end,
    metrics, prescriptions: pickPrescriptions(metrics).map((p) => p.key), interests: null,
    created_at: new Date(now),
  });
}

async function touchVisit(businessId, userId) {
  const row = await WorkCheckSnapshot.findOne({ where: { business_id: businessId, user_id: userId, source: 'visit' } });
  if (row) await row.update({ created_at: new Date() });
  else await WorkCheckSnapshot.create({ business_id: businessId, user_id: userId, source: 'visit', created_at: new Date() });
}

async function markPending(businessId, userId) {
  const row = await WorkCheckSnapshot.findOne({ where: { business_id: businessId, user_id: userId, source: 'pending' } });
  if (!row) await WorkCheckSnapshot.create({ business_id: businessId, user_id: userId, source: 'pending', created_at: new Date() });
}
async function clearPending(businessId, userId) {
  await WorkCheckSnapshot.destroy({ where: { business_id: businessId, user_id: userId, source: 'pending' } });
}

async function interestsOf(businessId, userId) {
  const rows = await WorkCheckSnapshot.findAll({
    where: { business_id: businessId, user_id: userId, source: 'interest' }, attributes: ['interests'], raw: true,
  });
  const set = new Set();
  for (const r of rows) {
    let v = r.interests;
    if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
    if (Array.isArray(v)) v.forEach((k) => set.add(k));
  }
  return [...set];
}

async function addInterest(businessId, userId, key) {
  const have = await interestsOf(businessId, userId);
  if (have.includes(key)) return false;
  await WorkCheckSnapshot.create({ business_id: businessId, user_id: userId, source: 'interest', interests: [key], created_at: new Date() });
  return true;
}

// 앱 안 알림 1건 — 메일·푸시 끔 + 재알림 메일 끔(§13-4)
async function notifyInApp({ businessId, userId, kind, vars = {}, ioApp }) {
  const { notify } = require('../routes/notifications');
  const u = await User.findByPk(userId, { attributes: ['language'] });
  const en = String((u && u.language) || 'ko').startsWith('en');
  const T = {
    first: en
      ? { title: 'Your work check is ready', body: 'See how fast client requests got answered in the last 30 days.' }
      : { title: '업무 점검 결과가 나왔어요', body: '최근 30일, 고객 요청에 얼마나 빨리 답했는지 확인해 보세요.' },
    weekly: en
      ? { title: `This week's work check: ${vars.n} requests with no reply by mail`, body: vars.diff ? `${vars.diff} vs last week` : 'Open to see this week\'s numbers.' }
      : { title: `이번 주 업무 점검: 메일로 답한 기록이 없는 요청 ${vars.n}건`, body: vars.diff ? `지난주보다 ${vars.diff}` : '이번 주 숫자를 확인해 보세요.' },
  }[kind];
  return notify({
    userId, businessId, eventKind: 'system', title: T.title, body: T.body, link: '/work-check',
    skipChannels: ['email', 'push', 'messenger'], suppressEscalation: true, ioApp,
  });
}

// 매시간 — 읽는 중이던 사람의 첫 결과(pending → first + 알림)
async function runPendingTick(app, now = Date.now()) {
  const { syncStateOf } = require('./workCheck');
  const rows = await WorkCheckSnapshot.findAll({ where: { source: 'pending' }, raw: true, limit: 500 });
  let done = 0;
  for (const p of rows) {
    try {
      const ids = await accessibleAccountIds(p.business_id, p.user_id);
      const sync = await syncStateOf(p.business_id, ids);
      if (!sync.ready) {
        if (now - new Date(p.created_at).getTime() > 3 * DAY) await clearPending(p.business_id, p.user_id);   // 3일 지나도 안 끝나면 접는다
        continue;
      }
      if (!(await latestResult(p.business_id, p.user_id))) {
        await saveResult({ businessId: p.business_id, userId: p.user_id, source: 'first', now });
        await notifyInApp({ businessId: p.business_id, userId: p.user_id, kind: 'first', ioApp: app });
      }
      await clearPending(p.business_id, p.user_id);
      done += 1;
    } catch (e) { console.warn('[workCheck pending]', p.business_id, p.user_id, e.message); }
  }
  return { pending: rows.length, done };
}

// 월요일 1회(서버 시각) — 최근 14일 안에 점검 화면을 연 사람만 다시 계산 + 앱 안 알림
async function runWeekly(app, now = Date.now()) {
  const visits = await WorkCheckSnapshot.findAll({
    where: { source: 'visit', created_at: { [Op.gte]: new Date(now - 14 * DAY) } }, raw: true, limit: 2000,
  });
  let n = 0;
  for (const v of visits) {
    try {
      const prev = await latestResult(v.business_id, v.user_id);
      if (prev && now - new Date(prev.created_at).getTime() < 5 * DAY) continue;   // 이번 주에 이미 계산함
      const ids = await accessibleAccountIds(v.business_id, v.user_id);
      if (!ids.length) continue;
      const row = await saveResult({ businessId: v.business_id, userId: v.user_id, source: 'weekly', now });
      const cur = (row.metrics && row.metrics.reply_needed || 0) + (row.metrics && row.metrics.older_unanswered || 0);
      let diff = null;
      if (prev && prev.metrics) {
        const pm = typeof prev.metrics === 'string' ? JSON.parse(prev.metrics) : prev.metrics;
        const before = (pm.reply_needed || 0) + (pm.older_unanswered || 0);
        if (before !== cur) diff = cur < before ? `-${before - cur}` : `+${cur - before}`;
      }
      await notifyInApp({ businessId: v.business_id, userId: v.user_id, kind: 'weekly', vars: { n: cur, diff }, ioApp: app });
      n += 1;
    } catch (e) { console.warn('[workCheck weekly]', v.business_id, v.user_id, e.message); }
  }
  return { visitors: visits.length, refreshed: n };
}

// 멤버가 워크스페이스를 나가면 그 사람 기록을 지운다(§13 비차단)
async function forgetMember(businessId, userId) {
  return WorkCheckSnapshot.destroy({ where: { business_id: businessId, user_id: userId } });
}

module.exports = {
  RESULT_SOURCES, latestResult, saveResult, touchVisit, markPending, clearPending,
  interestsOf, addInterest, notifyInApp, runPendingTick, runWeekly, forgetMember,
};
