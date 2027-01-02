// 결제·체험 안내를 카카오톡·WhatsApp 으로(A-2a) — v3 초안 §1 · Irene 2026-12-14 «권고대로».
//   받는 사람 = 그 워크스페이스 대표(owner) 중 **번호를 확인해 연결한 사람만**(users.phone 은 쓰지 않는다).
//   기본 켬(messenger_settings.account_on, 행 없음 = 켬) · 끌 수 있음. 메일은 그대로 나가고 이건 덧붙인다.
//   ★ 안 읽은 알림 크론(escalation)과 **다른 길**이다 — 체험 중 0통·사람당 20통 규칙을 타지 않는다(체험 종료 안내는 체험 중에 가야 한다).
//     대신: 사건당 채널마다 한 번(UNIQUE event_key+channel) · 사람당 하루 3통 · 플랫폼 하루 예산 안 · 밤 9시~아침 9시엔 아침 9시로 미룬다.
//   흐름: 하루 크론(trial·billing)이 queue*() 로 예약 줄(status=queued)을 만들고 → 매분 크론이 flushQueued() 로 보낸다.
//   보낼 때 사건이 아직 유효한지 다시 본다(그 사이 결제·체험 변경이면 안 보냄).
const { Op } = require('sequelize');
const send = require('./send');

const USER_DAILY_MAX = 3;
// 일시 사유 — 줄을 끝내지 않고 다시 줄 세운다(48시간 안에서). 나머지 사유는 끝(비차단 1)
const RETRY_LATER = { paused: 30, no_key: 60, budget: 60, user_daily_cap: 180 };
const STALE_HOURS = 48;
const DAY_FROM = 9;    // 이 시각부터
const DAY_TO = 21;     // 이 시각 전까지 바로 보낸다
const OWNER_ROLES = ['owner'];

function localParts(date, tz) {
  try {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz || 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false });
    const [h, m] = f.format(date).split(':').map(Number);
    return { h: h % 24, m };
  } catch { return { h: date.getHours(), m: date.getMinutes() }; }
}

/** 보낼 시각 — 그 사람 시간대로 21~09시면 다음 09:00, 아니면 지금 */
function nextSendTime(now, tz) {
  const { h, m } = localParts(now, tz);
  if (h >= DAY_FROM && h < DAY_TO) return now;
  const hoursAhead = h >= DAY_TO ? (24 - h + DAY_FROM) : (DAY_FROM - h);
  return new Date(now.getTime() + (hoursAhead * 60 - m) * 60000);
}

function fmtDate(date, lang, tz) {
  try {
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ko-KR', { timeZone: tz || 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' }).format(date);
  } catch { return new Date(date).toISOString().slice(0, 10); }
}

function planLabel(planCode, lang) {
  try {
    const p = require('../../config/plans').getPlan(planCode);
    if (!p) return String(planCode || '');
    return lang === 'en' ? (p.name || p.name_ko) : (p.name_ko || p.name);
  } catch { return String(planCode || ''); }
}

async function owners(businessId) {
  const { BusinessMember, Business } = require('../../models');
  const biz = await Business.findOne({ where: { id: businessId, deleted_at: null }, attributes: ['id', 'name', 'brand_name', 'owner_id'] });
  if (!biz) return { biz: null, ids: [] };
  const ms = await BusinessMember.findAll({ where: { business_id: businessId, removed_at: null, role: { [Op.in]: OWNER_ROLES } }, attributes: ['user_id'] });
  const ids = new Set(ms.map((m) => m.user_id).filter(Boolean));
  if (biz.owner_id) ids.add(biz.owner_id);
  return { biz, ids: [...ids] };
}

const accountOn = (s) => !s || s.account_on !== false;

/**
 * 예약 줄 만들기 — 대표마다·연결 채널마다 한 줄. 같은 사건(eventKey)은 UNIQUE 로 한 번만.
 * build(lang, tz) → { values, path } — 문구 빈칸은 받는 사람 언어·시간대로. meta = 보낼 때 유효성 비교용 값(stillValid).
 * 돌려주는 값 = 만든 줄 수
 */
async function queueAccountAlert({ businessId, type, eventKey, build, meta = {}, now = new Date() }) {
  const M = require('../../models');
  const { biz, ids } = await owners(businessId);
  if (!biz || !ids.length) return 0;
  const users = await M.User.findAll({ where: { id: ids }, attributes: ['id', 'status', 'is_guest', 'is_ai', 'timezone', 'language'] });
  let made = 0;
  for (const u of users) {
    if (u.status !== 'active' || u.is_guest || u.is_ai) continue;
    if (!accountOn(await M.MessengerSetting.findByPk(u.id))) continue;
    const contacts = await M.MessengerContact.findAll({ where: { user_id: u.id, revoked_at: null, verified_at: { [Op.ne]: null }, needs_check: false }, attributes: ['id', 'channel'] });
    if (!contacts.length) continue;
    const userLang = u.language === 'en' ? 'en' : 'ko';
    const ws = String(biz.brand_name || biz.name || 'PlanQ').slice(0, 30);
    const { templateId } = require('./templates');
    for (const c of contacts) {
      // 그 양식이 없으면(심사 전·반려) 줄을 만들지 않는다 — 메일만 나간다(Fable 차단 1)
      if (!templateId(c.channel, type)) continue;
      // 카카오 양식은 한국어 — 날짜·플랜 이름도 한국어로(비차단 5). WhatsApp 은 받는 사람 언어.
      const lang = c.channel === 'kakao' ? 'ko' : userLang;
      const { values, path } = build(lang, u.timezone);
      try {
        await M.MessengerLog.create({
          user_id: u.id, business_id: businessId, channel: c.channel, kind: 'account', recipient_type: 'user',
          template: type, status: 'queued', event_key: `${eventKey}:u${u.id}`.slice(0, 160),
          send_after: nextSendTime(now, u.timezone), payload: { ...meta, type, lang, path, values: { 워크스페이스: ws, ...values } },
        });
        made += 1;
      } catch (e) {
        if (e.name !== 'SequelizeUniqueConstraintError') console.warn('[messenger account queue]', e.message);
      }
    }
  }
  return made;
}

// DB 는 초 단위로 저장한다 — 메모리 값(밀리초)과 초까지만 비교
const sameSecond = (a, b) => !!a && !!b && Math.floor(new Date(a).getTime() / 1000) === Math.floor(new Date(b).getTime() / 1000);

/** 보낼 때 사건이 아직 유효한가 — 그 사이 결제했거나 체험이 바뀌었으면 보내지 않는다 */
async function stillValid(row) {
  const M = require('../../models');
  const p = row.payload || {};
  if (p.type === 'trial_end') {
    const b = await M.Business.findOne({ where: { id: row.business_id, deleted_at: null }, attributes: ['subscription_status', 'trial_ends_at'] });
    return !!(b && b.subscription_status === 'trialing' && b.trial_ends_at && new Date(b.trial_ends_at) > new Date()
      && sameSecond(b.trial_ends_at, p.trial_ends_at));   // 이미 끝났으면 «종료됩니다» 를 보내지 않는다(비차단 2)
  }
  if (p.type === 'pay_overdue') {
    const s = await M.Subscription.findByPk(p.subscription_id, { attributes: ['id', 'status', 'grace_ends_at', 'business_id'] });
    if (!s || Number(s.business_id) !== Number(row.business_id) || !['past_due', 'grace'].includes(s.status)) return false;
    if (await require('../billing').isBillingExempt(row.business_id)) return false;
    return !!(s.grace_ends_at && sameSecond(s.grace_ends_at, p.grace_ends_at));
  }
  return false;
}

async function platformBudgetLeft() {
  const { MessengerLog } = require('../../models');
  const budget = Number(process.env.MESSENGER_DAILY_BUDGET_KRW || 20000);
  const spent = Number(await MessengerLog.sum('cost_krw', { where: { status: 'sent', created_at: { [Op.gte]: new Date(Date.now() - 86400000) } } })) || 0;
  return spent < budget;
}

/** 매분 — 때가 된 예약 줄을 보낸다. 먼저 잡고(원자 UPDATE) 보낸다. */
async function flushQueued({ now = new Date() } = {}) {
  const M = require('../../models');
  const stats = { due: 0, sent: 0, skipped: 0, failed: 0 };
  const rows = await M.MessengerLog.findAll({
    where: { kind: 'account', status: 'queued', send_after: { [Op.lte]: now } },
    order: [['id', 'ASC']], limit: 50,
  });
  stats.due = rows.length;
  for (const row of rows) {
    const [n] = await M.MessengerLog.update({ status: 'skipped', skip_reason: 'in_flight' }, { where: { id: row.id, status: 'queued' } });
    if (n !== 1) continue;
    const done = async (why) => {
      stats.skipped += 1;
      if (RETRY_LATER[why]) { await M.MessengerLog.update({ status: 'queued', skip_reason: why, send_after: new Date(now.getTime() + RETRY_LATER[why] * 60000) }, { where: { id: row.id } }); return; }
      await M.MessengerLog.update({ status: 'skipped', skip_reason: why }, { where: { id: row.id } });
    };
    try {
      const p = row.payload || {};
      if (now.getTime() - new Date(row.get('created_at')).getTime() > STALE_HOURS * 3600000) { await done('stale'); continue; }
      const u = await M.User.findByPk(row.user_id, { attributes: ['id', 'status', 'is_guest', 'is_ai'] });
      if (!u || u.status !== 'active' || u.is_guest || u.is_ai) { await done('account_inactive'); continue; }
      if (!accountOn(await M.MessengerSetting.findByPk(row.user_id))) { await done('account_off'); continue; }
      const { ids } = await owners(row.business_id);
      if (!ids.includes(row.user_id)) { await done('not_owner'); continue; }
      const contact = await M.MessengerContact.findOne({ where: { user_id: row.user_id, channel: row.channel, revoked_at: null, verified_at: { [Op.ne]: null }, needs_check: false }, order: [['id', 'DESC']] });
      if (!contact) { await done('no_contact'); continue; }
      if (!(await stillValid(row))) { await done('no_longer_valid'); continue; }
      if (!(await platformBudgetLeft())) { await done('budget'); continue; }
      const sentToday = await M.MessengerLog.count({ where: { user_id: row.user_id, kind: 'account', status: 'sent', created_at: { [Op.gte]: new Date(now.getTime() - 86400000) } } });
      if (sentToday >= USER_DAILY_MAX) { await done('user_daily_cap'); continue; }
      const { withWorkspace } = require('../notification_link');
      const path = String(withWorkspace(p.path || '/business/settings/plan', row.business_id) || '').replace(/^https?:\/\/[^/]+/, '').replace(/^\//, '');
      const r = await send.sendAccount({
        userId: row.user_id, businessId: row.business_id, channel: row.channel, to: contact.phone_e164,
        code: row.template, values: p.values || {}, path, lang: p.lang, rowId: row.id,
      });
      if (r.ok) stats.sent += 1;
      else if (r.failed) stats.failed += 1;
      else if (RETRY_LATER[r.skipped]) await done(r.skipped);   // 채널 멈춤·키 없음 → 다시 줄 세움
      else stats.skipped += 1;
    } catch (e) {
      console.warn('[messenger account flush row]', row.id, e.message);
      await M.MessengerLog.update({ status: 'failed', error_message: String(e.message).slice(0, 400) }, { where: { id: row.id } }).catch(() => {});
      stats.failed += 1;
    }
  }
  return stats;
}

// ── 사건 둘 ──

/** 체험 종료 7일 전·1일 전 — trial 하루 크론이 부른다(면제·무료 제외). 돌려주는 값 = 만든 줄 수 */
// cronalive-exempt: Business deleted_at:null 로 고른다
async function queueTrialEndAlerts(now = new Date()) {
  const { Business } = require('../../models');
  const { isBillingExempt } = require('../billing');
  const list = await Business.findAll({
    where: { deleted_at: null, subscription_status: 'trialing', plan: { [Op.ne]: 'free' },
      trial_ends_at: { [Op.gt]: now, [Op.lte]: new Date(now.getTime() + 7 * 86400000) } },
    attributes: ['id', 'trial_ends_at'],
  });
  let made = 0;
  for (const b of list) {
    try {
      if (await isBillingExempt(b.id)) continue;
      const end = new Date(b.trial_ends_at);
      const stage = end.getTime() - now.getTime() <= 86400000 ? 'd1' : 'd7';
      if (stage === 'd7' && await require('../payHoliday').restsUnlessUrgent(b.id, end, now)) continue;   // 공휴일 — 내일 다시 본다
      const iso = end.toISOString();
      made += await queueAccountAlert({
        businessId: b.id, type: 'trial_end', eventKey: `trial_end:b${b.id}:${iso.slice(0, 10)}:${stage}`, now,
        meta: { trial_ends_at: iso },
        build: (lang, tz) => ({ path: '/business/settings/plan', values: { 종료일: fmtDate(end, lang, tz) } }),
      });
    } catch (e) { console.warn('[messenger trial_end queue]', b.id, e.message); }
  }
  return made;
}

/** 갱신 결제 기한이 지나 유예에 들어간 순간 — billing 하루 크론이 부른다 */
async function queuePayOverdue(sub, graceEndsAt, now = new Date()) {
  try {
    const iso = new Date(graceEndsAt).toISOString();
    const key = `pay_overdue:s${sub.id}:${iso.slice(0, 10)}`;
    return await queueAccountAlert({
      businessId: sub.business_id, type: 'pay_overdue', eventKey: key, now,
      meta: { subscription_id: sub.id, grace_ends_at: iso },
      build: (lang, tz) => ({ path: '/business/settings/plan', values: { 플랜: planLabel(sub.plan_code, lang), 종료일: fmtDate(graceEndsAt, lang, tz) } }),
    });
  } catch (e) { console.warn('[messenger pay_overdue queue]', sub && sub.id, e.message); return 0; }
}

module.exports = { queueAccountAlert, flushQueued, queueTrialEndAlerts, queuePayOverdue, nextSendTime, stillValid, USER_DAILY_MAX };
