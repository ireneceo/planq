// services/accountMail.js — 계정을 되찾을 때 쓰는 6자리 코드 메일 (ko/en) · 개발 서버에서 코드를 볼 길 하나
'use strict';
const { sendEmail, emailWrap, escapeHtml, mailLang, emailSendingDisabled } = require('./emailService');

const TEXT = {
  ko: { title: 'PlanQ 계정 되찾기 코드', lead: (n) => `${n ? `${n}님, ` : ''}로그인 화면의 «계정 되찾기» 칸에 아래 6자리 코드를 넣어 주세요.`, ttl: '이 코드는 10분 동안, 한 번만 쓸 수 있습니다.',
    not: '직접 요청하지 않았다면 누군가 이 계정에 들어오려는 것일 수 있습니다. 코드를 누구에게도 알려 주지 말고, 비밀번호를 새로 정해 주세요.' },
  en: { title: 'Your PlanQ account recovery code', lead: (n) => `${n ? `Hi ${n}, e` : 'E'}nter this 6-digit code in the account recovery step of the sign-in screen.`, ttl: 'This code works once and expires in 10 minutes.',
    not: 'If you did not ask for this, someone may be trying to get into this account. Do not share the code with anyone, and set a new password.' },
};

async function sendRecoveryCode({ to, code, name = '', lang }) {
  const L = mailLang(lang); const T = TEXT[L];
  const line = (s, css) => `<p style="margin:0 0 12px;${css}line-height:1.7;">${escapeHtml(s)}</p>`;
  const body = `<h1 style="margin:0 0 12px;font-size:20px;color:#0F172A;font-weight:700;">${escapeHtml(T.title)}</h1>${line(T.lead(name), 'font-size:14px;color:#475569;')}
    <div style="margin:20px 0 12px;text-align:center;"><div style="display:inline-block;padding:18px 36px;background:#F0FDFA;border:1px solid #14B8A6;border-radius:12px;font-size:32px;font-weight:800;letter-spacing:8px;color:#0F766E;font-family:ui-monospace,monospace;">${escapeHtml(code)}</div></div>
    ${line(T.ttl, 'font-size:12px;color:#94A3B8;')}${line(T.not, 'font-size:13px;color:#B45309;')}`;
  return sendEmail({ to, subject: T.title, html: emailWrap({ title: T.title, body, lang: L }), template: 'account_recovery_code' });
}

/** 메일이 실제로 안 나가는 개발 서버에서만 서버 기록에 코드를 찍는다. 운영에서는 어떤 경우에도 찍지 않는다. */
function devCode(tag, userId, code) {
  if (process.env.NODE_ENV === 'production') return;
  if (emailSendingDisabled() || !process.env.SMTP_HOST) console.log(`[DEV-${tag}] user_id=${userId} code=${code}`);
}

module.exports = { sendRecoveryCode, devCode };
