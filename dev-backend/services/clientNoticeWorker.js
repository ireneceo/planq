// 고객 안내 메일 작업자 — 3초에 1통. 설계 docs/CLIENT_NOTICE_MAIL_DESIGN.md §1.5
//
// ★ 두 번 보내느니 안 보낸다(at-most-once). 중복 방지의 전부는 claim() 의 조건부 UPDATE 한 줄이다 —
//   GET_LOCK 은 여러 서버가 같이 돌 때 «플랫폼 전체 3초에 1통» 을 지키는 속도 조절일 뿐이다.
// ★ 보냈는지 모르는 줄(unknown)은 기계가 다시 대기줄에 넣지 않는다. 사람이 골라 다시 보낸다.
// cronalive-exempt: 지운 워크스페이스는 deliver() 가 한 통마다 Business.deleted_at 으로 걸러 «제외» 로 남긴다 — 고를 때 빼면 줄이 영영 «차례 기다림» 으로 남는다
const { sequelize } = require('../config/database');
const quota = require('./clientNoticeQuota');
const optout = require('./clientNoticeOptout');
const { resolveHref, renderNotice } = require('./clientNoticeMail');
const { workspaceSender, SENDER_ATTRIBUTES } = require('./workspaceSender');

const TICK_MS = 3000;
const GAP_MS = 2900;                    // 시계 떨림으로 한 박자를 통째로 거르지 않게 3초보다 조금 짧게
const STUCK_MS = 10 * 60 * 1000;
const EXPIRE_MS = 6 * 3600 * 1000;
const FAIL_STREAK = 3;
const LOCK_NAME = 'planq_client_notice_send';

const affected = (res) => Number((res && (res.affectedRows ?? res[1])) || 0);

/** 대기 줄 하나를 내 것으로 — 이 서버가 이겼을 때만 true */
async function claim(id) {
  const [res] = await sequelize.query(
    "UPDATE client_notice_recipients SET status = 'sending', reason = NULL, claimed_at = UTC_TIMESTAMP(), attempt = attempt + 1, updated_at = UTC_TIMESTAMP() WHERE id = ? AND status = 'queued'",
    { replacements: [id] });
  return affected(res) === 1;
}

async function finishIfDone(noticeId) {
  await sequelize.query(
    `UPDATE client_notices n SET n.status = 'done', n.finished_at = UTC_TIMESTAMP(), n.updated_at = UTC_TIMESTAMP()
      WHERE n.id = ? AND n.status = 'sending'
        AND NOT EXISTS (SELECT 1 FROM client_notice_recipients r WHERE r.notice_id = n.id AND r.status IN ('queued','sending'))`,
    { replacements: [noticeId] });
}
async function stopNotice(noticeId, reason, rowReason) {
  await sequelize.query("UPDATE client_notices SET status = 'stopped', stop_reason = ?, finished_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP() WHERE id = ? AND status = 'sending'",
    { replacements: [reason, noticeId] });
  await sequelize.query("UPDATE client_notice_recipients SET status = 'failed', reason = ?, updated_at = UTC_TIMESTAMP() WHERE notice_id = ? AND status = 'queued'",
    { replacements: [rowReason, noticeId] });
}

/** 발송 결과 → 줄 상태. 개발서버(발송 꺼짐)는 보낸 것으로 본다 — reason 으로 구별. */
function outcomeOf({ status, error }) {
  if (status === 'sent') return { status: 'sent', reason: null };
  if (status === 'skipped' && /sending[ _]disabled/.test(String(error))) return { status: 'sent', reason: 'dev_suppressed' };
  if (status === 'skipped' && /^blocked/.test(String(error))) return { status: 'failed', reason: String(error).replace(/[: ]+/g, '_').slice(0, 60) };
  return { status: 'failed', reason: error === 'notice_secret_missing' ? error : 'smtp' };
}
async function settle(row, attempt, out) {
  const { EmailLog } = require('../models');
  const log = await EmailLog.findOne({ where: { related_entity_type: 'client_notice_recipient', related_entity_id: row.id }, order: [['id', 'DESC']], attributes: ['id'] });
  // 늦게 끝난 발송이 그 사이 «확인 못 함» 으로 바뀐 줄도 바로잡는다. 사람이 이미 다시 대기줄에 넣었으면 건드리지 않는다.
  await sequelize.query(
    `UPDATE client_notice_recipients SET status = :s, reason = :r, sent_at = ${out.status === 'sent' ? 'UTC_TIMESTAMP()' : 'sent_at'}, email_log_id = :l, updated_at = UTC_TIMESTAMP()
      WHERE id = :id AND attempt = :a AND status IN ('sending','unknown')`,
    { replacements: { s: out.status, r: out.reason, l: log ? log.id : null, id: row.id, a: attempt } });
}

/** 10분 넘게 «보내는 중» 인 줄 — 발송 기록과 대조. 기록이 없으면 unknown(다시 보내지 않는다). */
async function sweepStuck(now) {
  const [rows] = await sequelize.query("SELECT id, notice_id, attempt, claimed_at FROM client_notice_recipients WHERE status = 'sending' AND claimed_at < ? LIMIT 50",
    { replacements: [new Date(now.getTime() - STUCK_MS)] });
  const { EmailLog } = require('../models');
  const { Op } = require('sequelize');
  for (const r of rows) {
    // eslint-disable-next-line no-await-in-loop
    const log = await EmailLog.findOne({
      where: { related_entity_type: 'client_notice_recipient', related_entity_id: r.id, createdAt: { [Op.gte]: r.claimed_at } }, order: [['id', 'DESC']],
    });
    const out = log ? outcomeOf({ status: log.status, error: log.error_message }) : { status: 'unknown', reason: 'interrupted' };
    // eslint-disable-next-line no-await-in-loop
    await settle(r, r.attempt, out);
    // eslint-disable-next-line no-await-in-loop
    await finishIfDone(r.notice_id);
  }
}
/** 6시간 넘게 못 나간 줄 — 오래 꺼졌던 서버가 어제 안내를 새벽에 보내지 않게 */
async function sweepExpired(now) {
  const [rows] = await sequelize.query("SELECT DISTINCT notice_id FROM client_notice_recipients WHERE status = 'queued' AND queued_at < ? LIMIT 50",
    { replacements: [new Date(now.getTime() - EXPIRE_MS)] });
  // eslint-disable-next-line no-await-in-loop
  for (const r of rows) await stopNotice(r.notice_id, 'expired', 'expired');
}

/** 같은 안내에서 연속 3번 발송 실패면 멈춤 · «하루치 다 씀» 이면 작업자 전체가 24시간 쉰다 */
async function afterFailure(noticeId, errorText) {
  const quotaHit = /quota|5\.4\.5|4\.5\.3|daily user sending limit/i.test(String(errorText || ''));
  const [last] = await sequelize.query('SELECT status, reason FROM client_notice_recipients WHERE notice_id = ? AND claimed_at IS NOT NULL ORDER BY claimed_at DESC, id DESC LIMIT ?',
    { replacements: [noticeId, FAIL_STREAK] });
  const streak = last.length >= FAIL_STREAK && last.every((x) => x.status === 'failed' && x.reason === 'smtp');
  if (!quotaHit && !streak) return;
  await stopNotice(noticeId, quotaHit ? 'platform_paused' : 'send_fail', 'stopped');
  try {
    // 메일이 고장난 상황이라 메일이 아니라 앱 안 알림·푸시로 알린다
    await alertAdmins(noticeId, quotaHit);
  } catch (e) { console.warn('[clientNotice] 관리자 알림 실패', e.message); }
}
async function alertAdmins(noticeId, quotaHit) {
  const { User } = require('../models');
  const { notify } = require('../routes/notifications');   // notifylang-exempt: 플랫폼 관리자(우리 운영자)에게만 — 한국어로 둔다
  const admins = await User.findAll({ where: { platform_role: 'platform_admin', status: 'active' }, attributes: ['id'] });
  await Promise.all(admins.map((a) => notify({
    userId: a.id, businessId: null, eventKind: 'feedback', skipChannels: ['email'],
    title: '[운영] 고객 안내 메일 발송이 멈췄습니다',
    body: quotaHit ? '메일 발송 계정이 오늘 한도를 다 썼습니다. 로그인 코드 메일도 막혔을 수 있습니다.' : `안내 #${noticeId} — 메일이 ${FAIL_STREAK}번 잇달아 나가지 않았습니다.`,
    link: '/admin/dashboard',
  })));
}

/** 집은 줄 1개를 보낸다 */
async function deliver(id, send) {
  const { ClientNotice, ClientNoticeRecipient, Business } = require('../models');
  const row = await ClientNoticeRecipient.findByPk(id);
  const attempt = row.attempt;
  const done = async (out) => { await settle(row, attempt, out); await finishIfDone(row.notice_id); return out; };
  const notice = await ClientNotice.findByPk(row.notice_id);
  const business = await Business.findOne({ where: { id: row.business_id, deleted_at: null }, attributes: SENDER_ATTRIBUTES });
  if (!business || quota.wsBlocked(row.business_id)) return done({ status: 'skipped', reason: 'blocked' });
  if ((await optout.optedOutSet(row.business_id, [row.email_norm])).size) return done({ status: 'skipped', reason: 'opted_out' });
  const buttons = [];
  for (const b of notice.buttons || []) {
    // eslint-disable-next-line no-await-in-loop
    const href = await resolveHref(b, row.business_id);
    if (!href) return done({ status: 'failed', reason: 'link_closed' });
    buttons.push({ ...b, ...href });
  }
  const sender = workspaceSender(business);
  if (!sender.replyTo) return done({ status: 'failed', reason: 'reply_to_required' });
  const token = optout.tokenFor(row);
  const html = renderNotice({ notice: { subject: notice.subject, body: notice.body, lang: notice.lang, buttons }, business, stopUrl: optout.pageUrl(token) });
  const res = await send({
    to: row.email, subject: notice.subject, html, fromName: sender.fromName, replyTo: sender.replyTo,
    businessId: row.business_id, relatedEntityId: row.id, initiatedBy: notice.created_by,
  }, optout.oneClickUrl(token));
  const out = outcomeOf(res);
  await settle(row, attempt, out);
  if (out.reason === 'smtp') await afterFailure(row.notice_id, res.error);
  await finishIfDone(row.notice_id);
  return out;
}

let running = false;
/** 한 박자 — 많아야 1통. send·lockName 은 검사(scripts/check-client-notice.js)가 갈아 끼운다(기본 = 실제 발송). */
async function tick({ now = new Date(), send = null, gapMs = GAP_MS, lockName = LOCK_NAME } = {}) {
  if (running) return { skipped: 'running' };
  running = true;
  try {
    // 평소(대기·보내는 중 0)에는 이 한 번 읽기로 끝난다
    const [[busy]] = await sequelize.query("SELECT EXISTS(SELECT 1 FROM client_notice_recipients WHERE status IN ('queued','sending')) AS b");
    if (!Number(busy.b)) return { idle: true };
    // GET_LOCK 은 연결에 묶인다 — 트랜잭션 하나로 같은 연결을 쥔다(loginRecordPurge 와 같은 방식). 일은 다른 연결로 하고 바로 확정한다.
    return await sequelize.transaction(async (lockTx) => {
      const [[got]] = await sequelize.query('SELECT GET_LOCK(?, 0) AS got', { replacements: [lockName], transaction: lockTx });
      if (!got || Number(got.got) !== 1) return { skipped: 'lock' };
      try {
        await sweepStuck(now);
        await sweepExpired(now);
        if (quota.disabled()) return { paused: 'disabled' };
        if (await quota.platformPaused()) return { paused: 'platform' };
        if (await quota.totalSent24h() >= quota.totalStop()) return { paused: 'total' };
        const [[last]] = await sequelize.query('SELECT MAX(claimed_at) t FROM client_notice_recipients WHERE claimed_at >= ?', { replacements: [new Date(now.getTime() - 60000)] });
        if (last.t && now.getTime() - new Date(last.t).getTime() < gapMs) return { skipped: 'gap' };
        const [[next]] = await sequelize.query("SELECT r.id FROM client_notice_recipients r JOIN client_notices n ON n.id = r.notice_id WHERE r.status = 'queued' AND n.status = 'sending' ORDER BY r.id LIMIT 1");
        if (!next || !(await claim(next.id))) return { idle: true };
        return { id: next.id, ...(await deliver(next.id, send || require('./emailService').deliverClientNotice)) };
      } finally {
        await sequelize.query('SELECT RELEASE_LOCK(?)', { replacements: [lockName], transaction: lockTx });
      }
    });
  } finally { running = false; }
}

function init() {
  const run = () => { tick().catch((e) => console.warn('[clientNotice]', e.message)); };
  setInterval(run, TICK_MS).unref();
}

module.exports = { init, tick, claim, deliver, outcomeOf, LOCK_NAME };
