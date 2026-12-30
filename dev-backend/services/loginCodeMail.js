// services/loginCodeMail.js — 이메일 코드 로그인 메일 (ko/en). 껍데기(emailWrap)는 emailService 것을 그대로 쓴다.
//   emailService.js 는 god-file 이라 늘리지 않고 여기 둔다. 보안 메일 — 알림 설정과 무관하게 나간다.
const { sendEmail, emailWrap, escapeHtml, mailLang } = require('./emailService');

const TEXT = {
  ko: {
    // ★ 제목에 코드를 넣지 않는다 — 제목은 email_logs·발송 경고 로그에 그대로 남는다(Fable 완료 검증 차단 1)
    subject: 'PlanQ 로그인 코드',
    title: 'PlanQ 로그인 코드',
    lead: (n) => `${n ? `${n}님, ` : ''}로그인 화면에 아래 6자리 코드를 넣어 주세요.`,
    ttl: (m) => `이 코드는 ${m}분 동안, 한 번만 쓸 수 있어요.`,
    never: 'PlanQ 직원은 이 코드를 절대 묻지 않아요. 누구에게도 알려 주지 마세요.',
    ignore: '직접 요청하지 않았다면 이 메일은 무시하세요 — 코드 없이는 아무도 로그인할 수 없어요.',
    stepSubject: 'PlanQ 본인 확인 코드',
    stepLead: (n) => `${n ? `${n}님, ` : ''}PlanQ 화면의 «본인 확인» 칸에 아래 6자리 코드를 넣어 주세요.`,
    stepIgnore: '직접 요청하지 않았다면 로그인된 기기를 확인해 주세요. 보안 메뉴에서 모르는 기기를 로그아웃할 수 있습니다.',
    claimSubject: 'PlanQ 이메일 인증이 끝났어요 — 보안 안내',
    claimTitle: '이메일 코드로 로그인해 이메일 인증을 마쳤어요',
    claimLead: (n) => `${n ? `${n}님, ` : ''}이 주소의 주인임이 확인되어, 보안을 위해 이 계정의 다른 기기 로그인과 AI 앱 연결을 모두 끊었어요.`,
    claimPw: '기존 비밀번호는 더 이상 쓸 수 없어요. 비밀번호로도 로그인하려면 아래에서 새로 정해 주세요. (이메일 코드·구글·애플 로그인은 그대로 됩니다.)',
    claimCta: '비밀번호 새로 정하기',
    claimWhy: '이메일 인증 전에 다른 사람이 이 주소로 먼저 가입해 두었을 수 있어서 하는 조치예요.',
  },
  en: {
    subject: 'Your PlanQ sign-in code',
    title: 'Your PlanQ sign-in code',
    lead: (n) => `${n ? `Hi ${n}, e` : 'E'}nter this 6-digit code on the sign-in screen.`,
    ttl: (m) => `This code works once and expires in ${m} minutes.`,
    never: 'PlanQ staff will never ask you for this code. Do not share it with anyone.',
    ignore: "If you didn't ask for this, ignore this email — nobody can sign in without the code.",
    stepSubject: 'Your PlanQ identity check code',
    stepLead: (n) => `${n ? `Hi ${n}, e` : 'E'}nter this 6-digit code in the identity check window in PlanQ.`,
    stepIgnore: "If you didn't ask for this, check your signed-in devices. You can sign out unknown devices under Security.",
    claimSubject: 'Your PlanQ email is verified — security notice',
    claimTitle: 'You verified your email by signing in with a code',
    claimLead: (n) => `${n ? `Hi ${n}, w` : 'W'}e confirmed you own this address, so for safety we signed this account out on other devices and disconnected AI apps.`,
    claimPw: 'Your old password no longer works. To sign in with a password too, set a new one below. (Email code, Google and Apple sign-in still work.)',
    claimCta: 'Set a new password',
    claimWhy: 'We do this because someone else could have registered this address before it was verified.',
  },
};

function loginCodeEmailHtml({ code, ttlMinutes, name, lang, purpose = 'login' }) {
  const L = mailLang(lang);
  const T = purpose === 'step_up' ? { ...TEXT[L], title: TEXT[L].stepSubject, lead: TEXT[L].stepLead, ignore: TEXT[L].stepIgnore } : TEXT[L];
  const body = `
    <h1 style="margin:0 0 12px;font-size:20px;color:#0F172A;font-weight:700;">${escapeHtml(T.title)}</h1>
    <p style="margin:0 0 16px;font-size:14px;color:#475569;line-height:1.7;">${escapeHtml(T.lead(name))}</p>
    <div style="margin:20px 0 8px;text-align:center;">
      <div style="display:inline-block;padding:18px 36px;background:#F0FDFA;border:1px solid #14B8A6;border-radius:12px;font-size:32px;font-weight:800;letter-spacing:8px;color:#0F766E;font-family:ui-monospace,monospace;">${escapeHtml(code)}</div>
    </div>
    <p style="margin:12px 0 0;font-size:12px;color:#94A3B8;line-height:1.6;">${escapeHtml(T.ttl(Number(ttlMinutes)))}</p>
    <p style="margin:16px 0 0;font-size:13px;color:#B45309;line-height:1.6;font-weight:600;">${escapeHtml(T.never)}</p>
    <p style="margin:8px 0 0;font-size:12px;color:#94A3B8;line-height:1.6;">${escapeHtml(T.ignore)}</p>`;
  return emailWrap({ title: T.title, body, lang: L });
}

async function sendLoginCodeEmail({ to, code, ttlMinutes = 10, name = '', lang }) {
  if (!to || !code) return false;
  return sendEmail({
    to, subject: TEXT[mailLang(lang)].subject,
    html: loginCodeEmailHtml({ code, ttlMinutes, name, lang }),
    template: 'login_code',
  });
}
// 본인 확인 한 번 더(services/stepUp) — 비밀번호가 없는 계정의 6자리 코드. 로그인에는 쓸 수 없는 코드다.
async function sendStepUpCodeEmail({ to, code, ttlMinutes = 10, name = '', lang }) {
  if (!to || !code) return false;
  return sendEmail({
    to, subject: TEXT[mailLang(lang)].stepSubject,
    html: loginCodeEmailHtml({ code, ttlMinutes, name, lang, purpose: 'step_up' }),
    template: 'step_up_code',
  });
}

// 이메일 인증 전 계정을 코드로 처음 증명했을 때 — 무엇을 끊었는지 알린다(services/loginCode.claimUnverifiedAccount)
async function sendAccountClaimedEmail({ to, name = '', lang, passwordReset = true }) {
  if (!to) return false;
  const L = mailLang(lang); const T = TEXT[L];
  const base = String(require('./platformNotify').APP_URL || '').replace(/\/$/, '');
  const body = `
    <h1 style="margin:0 0 12px;font-size:20px;color:#0F172A;font-weight:700;">${escapeHtml(T.claimTitle)}</h1>
    <p style="margin:0 0 12px;font-size:14px;color:#475569;line-height:1.7;">${escapeHtml(T.claimLead(name))}</p>
    ${passwordReset ? `<p style="margin:0 0 16px;font-size:14px;color:#475569;line-height:1.7;">${escapeHtml(T.claimPw)}</p>
    <div style="margin:16px 0;text-align:center;"><a href="${base}/forgot-password" style="display:inline-block;padding:12px 24px;background:#0D9488;color:#fff;border-radius:8px;font-weight:700;text-decoration:none;">${escapeHtml(T.claimCta)}</a></div>` : ''}
    <p style="margin:12px 0 0;font-size:12px;color:#94A3B8;line-height:1.6;">${escapeHtml(T.claimWhy)}</p>`;
  return sendEmail({ to, subject: T.claimSubject, html: emailWrap({ title: T.claimTitle, body, lang: L }), template: 'login_code_claim' });
}

module.exports = { sendLoginCodeEmail, sendStepUpCodeEmail, sendAccountClaimedEmail, _test: { loginCodeEmailHtml } };
