// 메신저 한 통 보내기 — 채널 준비·개발 서버 허용 번호·채널 멈춤·로그(messenger_logs)를 여기 한 곳이 본다.
//   크론(escalation)·번호 연결(contacts)이 이 함수만 부른다. 설계 §5 · §11 B2·B6·B7.
const { PROVIDERS, COST_KRW, configured } = require('./providers');

const PAUSE_MS = 30 * 60 * 1000;
const ADMIN_MAIL_GAP_MS = 6 * 3600 * 1000;
const pausedUntil = { kakao: 0, whatsapp: 0 };
let lastAdminMail = 0;

const channelReady = (ch) => configured(ch) && Date.now() >= (pausedUntil[ch] || 0);

// 개발·시험 서버는 허용 목록 번호로만 (운영 복사 DB 의 실제 번호로 나가지 않게 — §11 B7)
function devAllowed(e164) {
  if (process.env.NODE_ENV === 'production') return true;
  const list = String(process.env.MESSENGER_DEV_ALLOW_NUMBERS || '').split(',').map((s) => s.trim()).filter(Boolean);
  return list.includes(e164);
}

async function log(fields) {
  try { await require('../../models').MessengerLog.create(fields); } catch (e) { console.warn('[messenger log]', e.message); }
}

async function pauseChannel(ch, why) {
  pausedUntil[ch] = Date.now() + PAUSE_MS;
  console.warn(`[messenger] ${ch} 30분 멈춤 — ${why}`);
  if (Date.now() - lastAdminMail < ADMIN_MAIL_GAP_MS) return;
  lastAdminMail = Date.now();
  try {
    await require('../platformNotify').notifyPlatformAdmins({
      eventKind: 'system', emailOnly: true,
      title: `[운영] 메신저 알림 ${ch} 발송 멈춤(30분)`,
      body: `우리 쪽 설정 문제로 보여 30분 멈췄습니다: ${String(why).slice(0, 200)}`,
    });
  } catch (e) { console.warn('[messenger admin mail]', e.message); }
}

function fmtTime(date, lang, tz) {
  try {
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ko-KR', { timeZone: tz || 'Asia/Seoul', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
  } catch { return ''; }
}

/** 알림 한 통(alert) 또는 묶음(bundle). content = { workspace, title, count, path, time } */
async function sendAlert({ userId, businessId, channel, to, kind, content, lang, notificationIds }) {
  const base = { user_id: userId, business_id: businessId, channel, kind: 'alert', notification_ids: notificationIds, template: kind };
  if (!configured(channel)) { await log({ ...base, status: 'skipped', skip_reason: 'no_key' }); return { skipped: 'no_key' }; }
  if (!channelReady(channel)) { await log({ ...base, status: 'skipped', skip_reason: 'paused' }); return { skipped: 'paused' }; }
  if (!devAllowed(to)) { await log({ ...base, status: 'skipped', skip_reason: 'dev_not_allowed' }); return { skipped: 'dev_not_allowed' }; }
  const p = PROVIDERS[channel];
  const ws = String(content.workspace || 'PlanQ').slice(0, 30);
  const r = channel === 'kakao'
    ? await p.send({ to, kind, vars: kind === 'bundle'
      ? { '#{워크스페이스}': ws, '#{건수}': String(content.count), '#{제목}': content.title, '#{경로}': content.path }
      : { '#{워크스페이스}': ws, '#{제목}': content.title, '#{시각}': content.time, '#{경로}': content.path } })
    : await p.send({ to, kind, lang, buttonParam: content.path,
      params: kind === 'bundle' ? [ws, String(content.count), content.title] : [ws, content.title, content.time] });
  if (r.ok) {
    await log({ ...base, status: 'sent', provider_message_id: r.id, status_code: r.status, cost_krw: COST_KRW[channel] });
    return { ok: true };
  }
  await log({ ...base, status: 'failed', status_code: r.status || null, error_message: r.error });
  if (r.ours) await pauseChannel(channel, r.error);
  return { failed: true, ours: !!r.ours };
}

async function sendVerifyCode({ userId, channel, to, code, lang }) {
  const base = { user_id: userId, business_id: null, channel, kind: 'verify', template: 'verify' };
  if (!channelReady(channel)) { await log({ ...base, status: 'skipped', skip_reason: 'paused' }); return { skipped: 'channel_not_ready' }; }
  if (!devAllowed(to)) { await log({ ...base, status: 'skipped', skip_reason: 'dev_not_allowed' }); return { skipped: 'dev_not_allowed' }; }
  const p = PROVIDERS[channel];
  const r = channel === 'kakao'
    ? await p.send({ to, kind: 'verify', vars: { '#{인증번호}': code } })
    : await p.send({ to, kind: 'verify', lang, params: [code], buttonParam: code });
  if (r.ok) { await log({ ...base, status: 'sent', provider_message_id: r.id, status_code: r.status, cost_krw: COST_KRW[channel] }); return { ok: true }; }
  await log({ ...base, status: 'failed', status_code: r.status || null, error_message: r.error });
  if (r.ours) await pauseChannel(channel, r.error);
  return { ok: false };
}

module.exports = { sendAlert, sendVerifyCode, channelReady, devAllowed, fmtTime, _pausedUntil: pausedUntil };
