// PlanQ 인증 메일은 Q mail 에 저장하지 않는다 — 판정·가리기 한 곳 (2026-12-29 · 규칙 .claude/rules/qmail.md)
//
// 왜: 메일함은 동료·AI 연결이 같이 읽는다. 로그인 코드·재설정 링크처럼 «가진 사람이 주인» 인 메일은 본문을 들이지 않는다.
//   저장하지 않으므로 화면·검색·알림·AI·Cue·내보내기가 한꺼번에 닫힌다(읽는 길마다 막지 않는다).
//
// ★ 표식(X-PlanQ-Notice)은 누구나 붙일 수 있다 — **가리는 쪽으로만** 쓴다. «PlanQ 가 보냈다» 는 말은 발송 기록(email_logs)과
//   맞을 때만 한다(안 맞으면 «확인하지 못했다» 고 적는다 — 위조 메일을 우리가 보증하지 않게).
// ★ 가리는 자리는 services/emailImapCron.ingestMessage 하나, 원문을 푸는 곳도 거기 하나다 — 가드 `mailsecret`.
// ★ 새 메일 종류(template)를 만들면 SECRET / OPEN 둘 중 하나에 넣는다 — 안 넣으면 같은 가드가 막는다.
const { Op } = require('sequelize');

// 받은 사람만 써야 하는 코드·링크가 든 종류
const SECRET_TEMPLATES = ['login_code', 'password_reset', 'signup_verify', 'email_change_otp', 'guest_verify_otp', 'signature_otp',
  'step_up_code', 'security_new_device', 'security_email_undo',
  'account_recovery_code', 'security_recovery'];
// 코드·로그인 링크가 없는 종류(초대·공유·서명 요청은 «받는 메일함이 보는 것» 이 원래 뜻이다). 뒤가 바뀌는 이름은 `앞부분*`.
const OPEN_TEMPLATES = ['login_code_claim', 'security_changed', 'security_recovery_ask', 'invite', 'post_share', 'entity_share', 'signature_request', 'guest_reply_notify', 'guest_link_send', 'guest_booking_*',
  'event_*', 'workspace_inquiry_ack', 'survey_invite', 'invoice', 'payment_reminder', 'auto_mail_test', 'receipt_issued', 'receipt_correction', '*_request', 'plan_renewal_*', 'plan_request',
  'trial_refund_done', 'inquiry_received', 'inquiry_reply', 'diagnosis_result', 'notify:*', 'unread_escalation', 'policy_notice_2026_10', 'terms_notice_*', 'client_notice', 'welcome_back', 'start_call_*'];

const MARK = 'x-planq-redacted';   // triage_headers 안의 표시: 'verified' | 'unverified' | 'partial'

// 표식 줄 — 원문 어디에 있든(첨부로 통째 전달·반송 메일 안의 원문) 걸린다.
const NOTICE_RE = new RegExp(`^X-PlanQ-Notice:[ \\t]*(?:${SECRET_TEMPLATES.join('|')})[ \\t]*\\r?$`, 'im');
// 로그인·인증 링크 — 메일 검사기가 주소를 바꿔 써도(%2F·%252F) 걸린다.
const LINK_RE = /((?:reset(?:-|[-%]2D)password|verify(?:-|[-%]2D)email|security(?:-|[-%]2D)(?:not(?:-|[-%]2D)me|undo(?:-|[-%]2D)email|stop(?:-|[-%]2D)recovery)))((?:\/|_|%(?:25)*2F)+)[0-9a-f]{64}/gi;
// 표식이 떨어졌거나 본문에 옮겨 적은 전달 — 우리 인증 메일의 제목·머리말이 있으면 6자리 숫자를 가린다.
//   ★ 우리 메일에만 있는 말만 적는다 — «확인 코드»·«verification code» 처럼 누구나 쓰는 말을 넣으면 다른 회사 메일·견적 금액까지 가린다(Fable 12-29).
//   «전자서명 인증코드» 는 같은 발송 주소를 쓰는 다른 서비스의 제목이다 — 가리지 않는다.
const TITLE_RE = /PlanQ 로그인 코드|PlanQ sign-in code|PlanQ 본인 확인 코드|PlanQ 계정 되찾기 코드|PlanQ account recovery code|PlanQ identity check code|이메일 변경 (?:확인 )?코드|email change code|(?<!전자)서명 (?:본인 확인 )?인증 ?코드|(?<!전자)서명 확인 ?코드|signing code|PlanQ 서명 인증|PlanQ 확인 코드|답글 알림 신청 확인 코드|PlanQ verification code|code (?:to turn on|for) reply alerts/i;
// 보낸 주소가 우리일 때만 보는 제목 — 표식이 떨어지고 링크까지 바뀐 재설정·가입 확인 메일
const OWN_TITLE_RE = /비밀번호 재설정 안내|Reset your PlanQ password|이메일 인증 안내|Verify your email for PlanQ|\[PlanQ\] (?:새 기기에서 로그인했습니다|New sign-in to your PlanQ account|로그인 이메일이 바뀌었습니다|계정 되찾기|Account recovery|Your sign-in email was changed)/i;
const CODE_RE = /(?<![#\w&/=+.-])\d{6}(?![\w/=+-]|\s*원)/g;
const HIDE = '••••••';

const NOTE = {
  verified: {
    subject: 'PlanQ 보안 메일 · PlanQ security email',
    body: 'PlanQ 보안 메일입니다. 원래 메일 앱에서 확인하세요.\n\nThis is a PlanQ security email. Please open it in your original mail app.',
  },
  unverified: {
    subject: '내용을 가린 메일 · Hidden email',
    body: 'PlanQ 인증 메일로 표시되어 있어 내용을 가렸습니다. PlanQ 가 보낸 기록은 찾지 못했습니다. 원래 메일 앱에서 보낸 사람을 확인하고, 모르는 메일이면 링크를 누르지 마세요.\n\nThis email is marked as a PlanQ verification email, so its content is hidden. We could not match it to an email PlanQ sent. Check the sender in your original mail app, and do not click links you do not recognize.',
  },
};

const bytesOf = (att) => (att && att.content ? (Buffer.isBuffer(att.content) ? att.content.toString('latin1') : String(att.content)) : '');
const addrs = (v) => (v && Array.isArray(v.value) ? v.value.map((x) => String((x && x.address) || '').toLowerCase()).filter(Boolean) : []);
const hasLink = (s) => { LINK_RE.lastIndex = 0; return LINK_RE.test(s); };

/** 이 원문은 통째로 가릴 PlanQ 인증 메일인가. */
function isSecretMail(parsed, raw) {
  if (NOTICE_RE.test(String(raw || ''))) return true;
  if ((parsed.attachments || []).some((a) => { const b = bytesOf(a); return NOTICE_RE.test(b) || hasLink(b); })) return true;
  // 표식이 떨어진 채 온 우리 메일 — 보낸 주소가 우리이고 인증 링크·제목이 있다
  if (!require('./mailSentOrigin').platformAddresses().has(addrs(parsed.from)[0])) return false;
  return hasLink(`${parsed.html || ''}\n${parsed.text || ''}`) || TITLE_RE.test(String(parsed.subject || '')) || OWN_TITLE_RE.test(String(parsed.subject || ''));
}

/** 발송 기록과 맞는가 — 우리 주소에서 · 같은 종류 · 같은 제목 · 받는 주소 · 보낸 시각 ±10분. 못 읽으면 «확인 안 됨». */
async function sentByUs(parsed) {
  try {
    const at = parsed.date ? new Date(parsed.date).getTime() : NaN;
    const to = addrs(parsed.to);
    if (!Number.isFinite(at) || !to.length || !require('./mailSentOrigin').platformAddresses().has(addrs(parsed.from)[0])) return false;
    // 받는 서버가 «보낸 곳이 아니다» 라고 적었으면 발송 기록과 맞아도 보증하지 않는다(코드 요청은 누구나 걸 수 있다 — Fable 12-29)
    const auth = [].concat((parsed.headers && parsed.headers.get && parsed.headers.get('authentication-results')) || []).join(' ');
    if (/\b(?:dkim|dmarc|spf)=(?:fail|softfail|none|permerror)\b/i.test(auth) && !/\bdmarc=pass\b/i.test(auth)) return false;
    const { EmailLog } = require('../models');
    const kind = String((parsed.headers && parsed.headers.get && parsed.headers.get('x-planq-notice')) || '').trim();
    const rows = await EmailLog.findAll({ where: {
      status: 'sent', template: SECRET_TEMPLATES.includes(kind) ? kind : SECRET_TEMPLATES, to_email: { [Op.in]: to },
      created_at: { [Op.between]: [new Date(at - 600000), new Date(at + 600000)] },
    }, attributes: ['subject'], raw: true });
    const norm = (v) => String(v || '').replace(/\s+/g, ' ').trim();
    return rows.some((r) => norm(r.subject) === norm(parsed.subject));
  } catch (e) { console.warn('[mailSecretRedact] log', e.message); return false; }
}

const maskLinks = (s) => s.replace(LINK_RE, `$1$2${HIDE}`);
function maskText(s, withCodes) {
  if (typeof s !== 'string' || !s) return s;
  const a = maskLinks(s);
  return withCodes ? a.replace(CODE_RE, HIDE) : a;
}

function withMark(parsed, over, mark) {
  const headers = new Map(parsed.headers || []); headers.set(MARK, mark);
  return { ...parsed, ...over, headers };
}

/**
 * 저장·알림·분류에 넘길 메일. 인증 메일이면 안내 글로 갈아 끼우고, 사람이 옮겨 적은 전달이면 코드·링크만 가린다. 아니면 그대로.
 * 던지지 않는다 — 판정이 실패하면 가린다(메일함 동기화가 이 메일에서 멈추지 않게).
 */
async function redactParsed(parsed, raw) {
  let secret = true;
  try { secret = isSecretMail(parsed, raw); } catch (e) { console.warn('[mailSecretRedact]', e.message); }
  if (secret) {
    const mark = (await sentByUs(parsed)) ? 'verified' : 'unverified';
    const n = NOTE[mark];
    return withMark(parsed, { subject: n.subject, text: n.body, html: null, textAsHtml: null, attachments: [] }, mark);
  }
  const all = `${parsed.subject || ''}\n${parsed.text || ''}\n${parsed.html || ''}`;
  const codes = TITLE_RE.test(all) && /planq/i.test(all.replace(/[\w.+-]+@[\w.-]+/g, ' '));   // 받는 주소가 @planq.kr 인 것만으로는 우리 메일이 아니다
  if (!codes && !hasLink(all)) {
    if (parsed.headers && typeof parsed.headers.delete === 'function') parsed.headers.delete(MARK);   // 바깥에서 붙여 온 표시는 믿지 않는다
    return parsed;
  }
  return withMark(parsed, { subject: maskText(parsed.subject, codes), text: maskText(parsed.text, codes), html: maskText(parsed.html, codes) }, 'partial');
}

module.exports = { redactParsed, isSecretMail, maskText, SECRET_TEMPLATES, OPEN_TEMPLATES, MARK, NOTE, TITLE_RE, LINK_RE };
