// 메신저 한 통 보내기 — 채널 준비·개발 서버 허용 번호·채널 멈춤·로그(messenger_logs)를 여기 한 곳이 본다.
//   크론(escalation)·번호 연결(contacts)이 이 함수만 부른다. 설계 §5 · §11 B2·B6·B7.
const { PROVIDERS, COST_KRW, configured } = require('./providers');
const { rateFor } = require('../../config/messengerRates');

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

// fields._row_id 가 있으면 그 줄(결제·체험 안내 예약 줄)을 결과로 덮는다 — 사건 하나 = 채널마다 한 줄
async function log(fields) {
  try {
    const { MessengerLog } = require('../../models');
    const { _row_id: rowId, ...rest } = fields;
    if (rowId) await MessengerLog.update(rest, { where: { id: rowId } });
    else await MessengerLog.create(rest);
  } catch (e) { console.warn('[messenger log]', e.message); }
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

const T = require('./templates');

// 공통 — 양식 하나를 한 번호로. 기록(base)은 호출부가 정한다(kind·template·event_key 등).
async function deliver({ channel, to, code, values, path, lang, purpose, base: base0, credit }) {
  // 단가·나라는 config/messengerRates 한 곳 · 업무 알림 크레딧은 보낸 것에만 남긴다(못 보내면 호출부가 환원 — STEP1_CREDITS_DESIGN §3-6·7)
  const rate = rateFor(channel, to);
  const base = { ...base0, country: rate ? rate.country : null, credits_charged: 0, credit_ref: credit ? credit.ref : null };
  if (!configured(channel)) { await log({ ...base, status: 'skipped', skip_reason: 'no_key' }); return { skipped: 'no_key' }; }
  if (!channelReady(channel)) { await log({ ...base, status: 'skipped', skip_reason: 'paused' }); return { skipped: 'paused' }; }
  if (!devAllowed(to)) { await log({ ...base, status: 'skipped', skip_reason: 'dev_not_allowed' }); return { skipped: 'dev_not_allowed' }; }
  // 양식이 서버에 없음 = «그 양식 꺼짐»(심사 전·반려) — 우리 설정 장애가 아니므로 채널을 멈추지 않는다(Fable 차단 1)
  if (!T.templateId(channel, code)) { await log({ ...base, template: code, status: 'skipped', skip_reason: 'no_template' }); return { skipped: 'no_template' }; }
  const p = PROVIDERS[channel];
  const built = T.buildVars(channel, code, values, path);
  const r = channel === 'kakao'
    ? await p.send({ to, code, vars: built.vars, purpose })
    : await p.send({ to, code, lang, purpose, params: built.params, buttonParam: built.buttonParam });
  const sender = r.sender || null;
  if (r.ok) {
    await log({ ...base, template: code, sender_profile: sender, status: 'sent', provider_message_id: r.id, status_code: r.status, cost_krw: rate ? rate.cost_krw : COST_KRW[channel], credits_charged: credit ? credit.credits : 0 });
    return { ok: true };
  }
  await log({ ...base, template: code, sender_profile: sender, status: 'failed', status_code: r.status || null, error_message: r.error });
  if (r.ours) await pauseChannel(channel, r.error);
  return { failed: true, ours: !!r.ours };
}

/** 안 읽은 업무 알림 한 통 또는 묶음. content = { workspace, title, titleMasked, eventKind, count, path, time } */
async function sendAlert({ userId, businessId, channel, to, bundle, content, lang, notificationIds, credit }) {
  const code = T.pickAlertTemplate(channel, { eventKind: content.eventKind, titleMasked: content.titleMasked, bundle });
  const base = { user_id: userId, business_id: businessId, channel, kind: 'alert', recipient_type: 'user', notification_ids: notificationIds, template: code };
  return deliver({
    channel, to, code, lang, purpose: 'alert', base, path: content.path, credit,
    values: { 워크스페이스: String(content.workspace || 'PlanQ').slice(0, 30), 제목: content.title, 시각: content.time, 건수: content.count },
  });
}

/** 결제·체험 안내(A-2) — 예약 줄(queued, rowId)을 결과(sent/failed/skipped)로 덮는다. */
async function sendAccount({ userId, businessId, channel, to, code, values, path, lang, rowId }) {
  const base = { _row_id: rowId, user_id: userId, business_id: businessId, channel, kind: 'account', recipient_type: 'user', template: code, skip_reason: null };
  return deliver({ channel, to, code, values, path, lang, purpose: 'account', base });
}

async function sendVerifyCode({ userId, channel, to, code, lang }) {
  const base = { user_id: userId, business_id: null, channel, kind: 'verify', recipient_type: 'user', template: 'verify' };
  if (!channelReady(channel)) { await log({ ...base, status: 'skipped', skip_reason: 'paused' }); return { skipped: 'channel_not_ready' }; }
  if (!devAllowed(to)) { await log({ ...base, status: 'skipped', skip_reason: 'dev_not_allowed' }); return { skipped: 'dev_not_allowed' }; }
  const r = await deliver({ channel, to, code: 'verify', values: { 인증번호: code }, lang, purpose: 'verify', base });
  return r.ok ? { ok: true } : { ok: false };
}

module.exports = { sendAlert, sendAccount, sendVerifyCode, channelReady, devAllowed, fmtTime, _pausedUntil: pausedUntil };
