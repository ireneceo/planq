// services/securityNotice.js — 계정 보안 알림 한 곳: 새 기기 로그인 · 바뀐 것 · 본인 확인을 거듭 틀림 (docs/ACCOUNT_SECURITY_DESIGN.md 2-3 · FIX-9·10·11)
//
//   받는 곳 = 로그인 이메일 + 확인된 예비 이메일(이메일 변경은 옛 주소까지) + 앱 알림. 스위치가 켜진 사람에게만.
//   ★ 알림 설정으로 끌 수 없다(메일은 바로 보내고, 앱 알림은 notify 의 system 종류). 부르는 쪽은 결과를 기다리지 않는다.
//   ★ 링크가 든 종류는 mailSecretRedact.SECRET_TEMPLATES 에 있다 — 공용 메일함에 본문이 저장되지 않는다.
'use strict';
const { Op } = require('sequelize');
const { sendEmail, emailWrap, escapeHtml, mailLang } = require('./emailService');
const flag = require('./accountSecurityFlag');

const DAILY_MAIL_CAP = 10;   // 새 기기 알림 메일 — 사람당 하루

const TEXT = {
  ko: {
    hello: (n) => (n ? `${n}님,` : '안녕하세요,'),
    newDevice: { title: '새 기기에서 로그인했습니다', lead: '전에 쓰지 않던 기기에서 PlanQ 계정에 로그인했습니다.', ok: '직접 로그인했다면 아무것도 하지 않아도 됩니다.', cta: '내가 아닙니다',
      key: { oauth: 'Google 또는 Apple 계정으로 로그인했습니다. 직접 한 일이 아니라면 그 계정 비밀번호부터 바꿔 주세요.', google: 'Google 계정으로 로그인했습니다. 직접 한 일이 아니라면 Google 계정 비밀번호부터 바꿔 주세요.', apple: 'Apple 계정으로 로그인했습니다. 직접 한 일이 아니라면 Apple 계정 비밀번호부터 바꿔 주세요.', mailbox: '메일로 받은 코드로 로그인했습니다. 직접 한 일이 아니라면 이 메일함의 비밀번호부터 바꿔 주세요.' },
      ctaNote: '누르면 확인 화면이 열립니다. 거기서 한 번 더 누르면 모든 기기에서 로그아웃하고, 로그인 이메일로 비밀번호 재설정 메일을 보냅니다. 이 버튼은 7일 동안 한 번 쓸 수 있습니다.' },
    device: '기기', when: '시각', where: '나라', unknown: '알 수 없음',
    changed: {
      password: '비밀번호가 바뀌었습니다', email: '로그인 이메일이 바뀌었습니다', secondary_set: '예비 이메일이 바뀌었습니다', secondary_removed: '예비 이메일이 삭제되었습니다',
      oauth_connected: 'Google·Apple 로그인이 연결되었습니다', oauth_disconnected: 'Google·Apple 로그인 연결이 해제되었습니다',
    },
    changedLead: 'PlanQ 계정의 보안 설정이 바뀌었습니다. 직접 바꿨다면 아무것도 하지 않아도 됩니다.',
    changedNot: '직접 바꾸지 않았다면 바로 비밀번호를 새로 정해 주세요. 새로 정하면 모든 기기에서 로그아웃됩니다.', changedCta: '비밀번호 새로 정하기',
    undoLead: (to) => `로그인 이메일이 ${to} (으)로 바뀌었습니다.`,
    undoCta: '원래 이메일로 되돌리기', undoNote: '직접 바꾸지 않았다면 되돌려 주세요. 누르면 확인 화면이 열립니다. 되돌리면 모든 기기에서 로그아웃하고, 이 주소로 비밀번호 재설정 메일을 보냅니다. 7일 동안 한 번 쓸 수 있습니다.',
    restored: { title: '로그인 이메일이 원래 주소로 되돌아갔습니다', lead: '이 주소는 더 이상 PlanQ 로그인에 쓰이지 않습니다. 모든 기기에서 로그아웃했습니다.' },
    failed: { title: '본인 확인을 여러 번 틀렸습니다', lead: '로그인된 기기에서 비밀번호나 확인 코드를 5번 연속으로 틀렸습니다.', not: '직접 한 일이 아니라면 비밀번호를 새로 정해 주세요. 새로 정하면 모든 기기에서 로그아웃됩니다.' },
    kind: { web: '웹 브라우저', pwa: '설치한 웹 앱', ios: '아이폰·아이패드 앱', android: '안드로이드 앱', desktop: '데스크탑 앱' },
  },
  en: {
    hello: (n) => (n ? `Hi ${n},` : 'Hello,'),
    newDevice: { title: 'New sign-in to your PlanQ account', lead: 'Your PlanQ account was signed in on a device you have not used before.', ok: 'If this was you, no action is needed.', cta: "This wasn't me",
      key: { oauth: 'It used your Google or Apple account. If this was not you, change that account’s password first.', google: 'It used your Google account. If this was not you, change your Google password first.', apple: 'It used your Apple account. If this was not you, change your Apple password first.', mailbox: 'It used a code sent by email. If this was not you, change the password of this mailbox first.' },
      ctaNote: 'This opens a confirmation page. If you confirm there, we sign out every device and email a password reset link to your sign-in address. The button works once, for 7 days.' },
    device: 'Device', when: 'Time', where: 'Country', unknown: 'Unknown',
    changed: {
      password: 'Your password was changed', email: 'Your sign-in email was changed', secondary_set: 'Your backup email was changed', secondary_removed: 'Your backup email was removed',
      oauth_connected: 'Google or Apple sign-in was linked', oauth_disconnected: 'Google or Apple sign-in was unlinked',
    },
    changedLead: 'A security setting on your PlanQ account was changed. If this was you, no action is needed.',
    changedNot: 'If this was not you, set a new password now. Doing so signs out every device.', changedCta: 'Set a new password',
    undoLead: (to) => `Your sign-in email was changed to ${to}.`,
    undoCta: 'Restore my original email', undoNote: 'If this was not you, restore it. The button opens a confirmation page. Restoring signs out every device and emails a password reset link to this address. It works once, for 7 days.',
    restored: { title: 'The sign-in email was restored', lead: 'This address is no longer used to sign in to PlanQ. Every device was signed out.' },
    failed: { title: 'Several failed identity checks', lead: 'A signed-in device entered the wrong password or code 5 times in a row.', not: 'If this was not you, set a new password. Doing so signs out every device.' },
    kind: { web: 'Web browser', pwa: 'Installed web app', ios: 'iPhone or iPad app', android: 'Android app', desktop: 'Desktop app' },
  },
};

const base = () => String(require('./platformNotify').APP_URL || '').replace(/\/$/, '');
const btn = (href, label, color = '#0D9488') => `<div style="margin:20px 0 12px;text-align:center;"><a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 24px;background:${color};color:#fff;border-radius:8px;font-weight:700;text-decoration:none;">${escapeHtml(label)}</a></div>`;
const p = (s, style = 'font-size:14px;color:#475569;') => `<p style="margin:0 0 12px;${style}line-height:1.7;">${escapeHtml(s)}</p>`;
const h = (s) => `<h1 style="margin:0 0 12px;font-size:20px;color:#0F172A;font-weight:700;">${escapeHtml(s)}</h1>`;
const rows = (list) => `<table style="width:100%;border-collapse:collapse;margin:8px 0 16px;">${list.map(([k, v]) => `<tr><td style="padding:6px 0;font-size:13px;color:#64748B;width:90px;">${escapeHtml(k)}</td><td style="padding:6px 0;font-size:13px;color:#0F172A;font-weight:600;">${escapeHtml(v)}</td></tr>`).join('')}</table>`;

/** 이 사람의 보안 메일을 받는 주소들(로그인 이메일 + 확인된 예비 이메일). */
function recipients(user, extra = []) {
  const list = [user.email, user.secondary_email && user.secondary_email_verified_at ? user.secondary_email : null, ...extra];
  return [...new Set(list.filter(Boolean).map((e) => String(e).toLowerCase()))];
}
async function mailAll(to, { subject, body, template, lang }) {
  let sent = 0;
  for (const addr of to) {
    try { if (await sendEmail({ to: addr, subject: `[PlanQ] ${subject}`, html: emailWrap({ title: subject, body, lang }), template })) sent += 1; } catch (e) { console.warn('[securityNotice mail]', e.message); }
  }
  return sent;
}
async function appNotice(user, title, body) {
  await require('../routes/notifications').notify({
    userId: user.id, businessId: null, eventKind: 'system', title, body, link: '/profile/security', tag: `security:${user.id}`,
    skipChannels: ['email'], suppressEscalation: true, bypassQuiet: 'always', ioApp: { get: () => global.__planqIo },
  }).catch((e) => console.warn('[securityNotice app]', e.message));
}

function deviceLabel(device, lang) {
  const T = TEXT[mailLang(lang)];
  const d = require('./loginDevice').describe(device.user_agent, device.client_kind);
  return [T.kind[d.kind] || T.kind.web, d.browser, d.os].filter(Boolean).join(' · ');
}
function countryLabel(code, lang) {
  if (!code) return TEXT[lang].unknown;
  try { return new Intl.DisplayNames([lang], { type: 'region' }).of(code) || code; } catch { return code; }
}
function timeLabel(at, lang, tz) {
  const zone = tz || 'Asia/Seoul';
  try { return `${new Intl.DateTimeFormat(lang === 'ko' ? 'ko-KR' : 'en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: zone }).format(at)} (${zone})`; } catch { return new Date(at).toISOString(); }
}

/** 새 기기 로그인. */
async function newDevice(req, user, device) {
  if (!(await flag.isOnFor(user.id))) return;
  const { LoginDevice } = require('../models');
  const L = mailLang(user.language); const T = TEXT[L]; const N = T.newDevice;
  const label = deviceLabel(device, L); const where = countryLabel(device.country, L);
  await appNotice(user, N.title, `${label} · ${where}`);
  const today = await LoginDevice.count({ where: { user_id: user.id, alerted_at: { [Op.gte]: new Date(Date.now() - 24 * 60 * 60 * 1000) } } });
  if (today >= DAILY_MAIL_CAP) { require('./auditService').logAudit(req, { action: 'security.new_device_mail_capped', targetType: 'User', targetId: user.id, userId: user.id, businessId: null }); return; }
  await device.update({ alerted_at: new Date() });
  // 그 로그인 뒤에 생긴 연결을 끊을 기준 — 로그인 1분 전부터
  const url = await require('./securityLinks').issue('not_me', user.id, { device_id: device.id, login_method: device.login_method, since: Date.now() - 60 * 1000 });
  const key = require('./stepUp').outsideKeyOf(device.login_method);
  const body = h(N.title) + p(T.hello(user.name)) + p(N.lead) + rows([[T.device, label], [T.when, timeLabel(new Date(), L, user.timezone)], [T.where, where]])
    + p(N.ok) + (key ? p(N.key[key]) : '') + btn(url, N.cta, '#DC2626') + p(N.ctaNote, 'font-size:12px;color:#64748B;');
  await mailAll(recipients(user), { subject: N.title, body, template: 'security_new_device', lang: L });
}

/**
 * 보안 설정이 바뀌었다.
 * @param {{change:'password'|'email'|'secondary_set'|'secondary_removed'|'oauth_connected'|'oauth_disconnected', oldEmail?:string, oldSecondary?:string}} o
 */
async function changed(req, user, { change, oldEmail = null, oldSecondary = null }) {
  if (!(await flag.isOnFor(user.id))) return;
  const L = mailLang(user.language); const T = TEXT[L]; const title = T.changed[change];
  await appNotice(user, title, T.changedLead);
  // 바뀌기 전 예비 이메일에도 — 남이 예비 이메일부터 바꿨을 때 원래 주인이 알 수 있는 유일한 길
  const to = recipients(user, oldSecondary ? [oldSecondary] : []);
  const body = h(title) + p(T.hello(user.name)) + p(T.changedLead) + rows([[T.when, timeLabel(new Date(), L, user.timezone)]]) + p(T.changedNot) + btn(`${base()}/forgot-password`, T.changedCta);
  await mailAll(to.filter((e) => e !== String(oldEmail || '').toLowerCase()), { subject: title, body, template: 'security_changed', lang: L });
  if (change === 'email' && oldEmail) {
    const url = await require('./securityLinks').issue('email_undo', user.id, { from: oldEmail, to: user.email }, { heldEmail: oldEmail });
    const undo = h(title) + p(T.hello(user.name)) + p(T.undoLead(user.email)) + btn(url, T.undoCta, '#DC2626') + p(T.undoNote, 'font-size:12px;color:#64748B;');
    await mailAll([oldEmail], { subject: title, body: undo, template: 'security_email_undo', lang: L });
  }
}
const changedLater = (req, user, o) => { changed(req, user, o).catch((e) => console.warn('[securityNotice changed]', e.message)); };

/** 로그인 이메일을 바꾼 뒤 — 지금 기기만 남기고 끊고 알린다. 새 접속 토큰을 돌려준다(꺼진 사람은 null). */
async function afterEmailChange(req, user, oldEmail) {
  if (!(await flag.isOnFor(user.id)) || !req.user.did) return null;
  await require('./deviceRevoke').revokeOthers(user.id, req.user.did, 'email_change');
  changedLater(req, user, { change: 'email', oldEmail });
  return require('./accessToken').signAccess(user, req.user.did);
}

/** 되돌려진 뒤 — 밀려난 주소에 알린다. */
async function emailRestored(user, droppedEmail) {
  const L = mailLang(user.language); const T = TEXT[L];
  return mailAll([droppedEmail], { subject: T.restored.title, body: h(T.restored.title) + p(T.restored.lead), template: 'security_changed', lang: L });
}

/** 본인 확인 5번 연속 실패 — 로그인된 기기를 남이 쥐고 있다는 신호일 수 있다. */
async function stepUpFailed(req, user) {
  if (!(await flag.isOnFor(user.id))) return;
  const L = mailLang(user.language); const T = TEXT[L];
  await appNotice(user, T.failed.title, T.failed.lead);
  const body = h(T.failed.title) + p(T.hello(user.name)) + p(T.failed.lead) + p(T.failed.not) + btn(`${base()}/forgot-password`, T.changedCta);
  await mailAll(recipients(user), { subject: T.failed.title, body, template: 'security_changed', lang: L });
}

module.exports = { newDevice, changed, changedLater, afterEmailChange, emailRestored, stepUpFailed, recipients, deviceLabel, DAILY_MAIL_CAP };
