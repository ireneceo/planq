// 고객 안내 메일 한도 — 세는 법·상한 한 곳. 설계 docs/CLIENT_NOTICE_MAIL_DESIGN.md §2
//   ★ 플랫폼 상한은 로그인 코드·청구서와 나눠 쓰는 발송 계정을 지키려는 것이다(하루 상한을 넘기면 로그인 코드까지 멈춘다).
//     발송 계정이 유료 Workspace 로 확인되면 코드가 아니라 env 두 개만 올린다.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const DAY = 24 * 3600 * 1000;
const PER_SEND = 100;
const TRIAL_PER_SEND = 30;
const TRIAL_MONTHLY = 30;
const WS_24H = 150;
const SAME_ADDRESS_24H = 5;

const envNum = (name, dflt) => {
  const raw = process.env[name];
  const n = Number(raw);
  return raw !== undefined && raw !== '' && Number.isFinite(n) && n >= 0 ? n : dflt;
};
const platform24h = () => envNum('CLIENT_NOTICE_PLATFORM_24H', 250);
const totalStop = () => envNum('CLIENT_NOTICE_TOTAL_STOP', 400);
const disabled = () => process.env.CLIENT_NOTICE_DISABLED === '1';
const wsBlocked = (businessId) => String(process.env.CLIENT_NOTICE_BLOCKED_WS || '').split(',').map((x) => x.trim()).includes(String(businessId));

// 사용량 = 대기줄에 선 시각(queued_at) 기준 «보낸 시도 + 지금 대기 중인 1통». 실패·다시 보내기도 센다(재시도로 한도를 돌아가지 않게).
const USED = "COALESCE(SUM(GREATEST(attempt + (status = 'queued'), 1)), 0)";
async function usedSince(since, businessId = null, transaction = undefined) {
  const [r] = await sequelize.query(
    `SELECT ${USED} n FROM client_notice_recipients WHERE status <> 'skipped' AND queued_at >= :since ${businessId ? 'AND business_id = :b' : ''}`,
    { replacements: { since, b: businessId }, type: QueryTypes.SELECT, transaction });
  return Number(r.n) || 0;
}
const monthStart = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), 1); };   // plan.js 월 한도와 같은 경계

/** 24시간 동안 우리 서버가 실제로 내보낸 메일(로그인 코드 포함) */
async function totalSent24h() {
  const [r] = await sequelize.query("SELECT COUNT(*) n FROM email_logs WHERE status = 'sent' AND created_at >= :s",
    { replacements: { s: new Date(Date.now() - DAY) }, type: QueryTypes.SELECT });
  return Number(r.n) || 0;
}
/** 발송 계정이 «하루치 다 씀» 이라고 답한 지 24시간 안인가 */
async function platformPaused() {
  const [r] = await sequelize.query("SELECT COUNT(*) n FROM client_notices WHERE status = 'stopped' AND stop_reason = 'platform_paused' AND finished_at >= :s",
    { replacements: { s: new Date(Date.now() - DAY) }, type: QueryTypes.SELECT });
  return Number(r.n) > 0;
}

/** 이 워크스페이스의 요금제 몫 — 체험이면 요금제와 무관하게 30 */
async function limitsOf(businessId) {
  const plan = require('./plan');
  const { inTrial } = await plan.getBusinessPlan(businessId);
  const lim = await plan.getEffectiveLimits(businessId);
  const monthly = inTrial ? TRIAL_MONTHLY : (lim.client_notice_monthly || 0);
  return { inTrial, monthly, perSend: inTrial ? TRIAL_PER_SEND : PER_SEND, directAllowed: !inTrial && monthly > 0 };
}

async function snapshot(businessId, { transaction } = {}) {
  const lim = await limitsOf(businessId);
  const [monthUsed, dayUsed, platformUsed, total, paused] = await Promise.all([
    usedSince(monthStart(), businessId, transaction), usedSince(new Date(Date.now() - DAY), businessId, transaction),
    usedSince(new Date(Date.now() - DAY), null, transaction), totalSent24h(), platformPaused(),
  ]);
  return { ...lim, monthUsed, dayLeft: Math.max(0, WS_24H - dayUsed), platformLeft: paused || total >= totalStop() ? 0 : Math.max(0, platform24h() - platformUsed) };
}

/** 넘으면 {code,status,extra}, 되면 null. 부분 발송은 없다 — 전부 되거나 한 통도 안 만든다. */
function verdict(snap, count) {
  if (snap.monthly <= 0) return { code: 'plan_required', status: 403 };
  if (snap.monthUsed + count > snap.monthly) return { code: 'quota_exceeded', status: 409, extra: { limit: snap.monthly, current: snap.monthUsed } };
  if (count > snap.dayLeft) return { code: 'daily_quota', status: 409, extra: { left: snap.dayLeft } };
  if (count > snap.platformLeft) return { code: 'platform_busy', status: 409 };
  return null;
}

/** 24시간 안에 이미 5통을 받은 주소(전 워크스페이스) */
async function tooFrequent(emailNorms) {
  if (!emailNorms.length) return new Set();
  const rows = await sequelize.query(
    `SELECT email_norm, ${USED} n FROM client_notice_recipients WHERE email_norm IN (:e) AND status <> 'skipped' AND queued_at >= :s GROUP BY email_norm`,
    { replacements: { e: emailNorms, s: new Date(Date.now() - DAY) }, type: QueryTypes.SELECT });
  return new Set(rows.filter((r) => Number(r.n) >= SAME_ADDRESS_24H).map((r) => r.email_norm));
}

module.exports = { limitsOf, snapshot, verdict, tooFrequent, totalSent24h, totalStop, platformPaused, disabled, wsBlocked, TRIAL_MONTHLY };
