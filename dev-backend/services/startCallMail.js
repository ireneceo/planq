// 무료 시작 상담 30분 — 날짜·시간 표기와 메일 한 곳 (docs/START_CALL_DESIGN.md B⑤·⑦·⑨).
//   ★ 문구는 Irene 확정 원본·Fable 설계 문구 글자 그대로다 — 방에서 새로 짓지 않는다.
//   ★ 이름·회사는 공개 폼의 미검증 값이다 — 이스케이프하고, 주소처럼 보이는 글자는 걷어 낸다(남의 링크를 PlanQ 이름으로 보내지 않는다).
//   ★ «이 메일에 답장» 이 참이려면 답장 주소가 있어야 한다 — replyTo = 플랫폼 문의 주소(운영 실측: help@planq.kr 로 온 메일이 Q mail 에 들어온다).
const emailService = require('./emailService');
const { emailWrap, escapeHtml } = emailService;

const TZ = 'Asia/Seoul';
const isEn = (locale) => String(locale || '').toLowerCase().startsWith('en');

/** 상담 시각 → 화면·메일에 쓰는 날짜·시간(항상 한국 시간). 신청자가 다른 시간대면 «(한국 시간)» 을 붙인다. */
function whenOf(at, locale, userTz) {
  const d = new Date(at);
  const en = isEn(locale);
  const lc = en ? 'en-US' : 'ko-KR';
  const date = new Intl.DateTimeFormat(lc, { timeZone: TZ, month: en ? 'short' : 'long', day: 'numeric', weekday: 'short' }).format(d).replace(/ \(/, '(');
  // 한국어 오전·오후는 직접 적는다 — 서버 Intl 이 «PM 1:00» 으로 내는 판이 있다(2026-12-30 실측)
  const k = new Date(d.getTime() + 9 * 3600000); const h = k.getUTCHours(); const mm = String(k.getUTCMinutes()).padStart(2, '0');
  const clock = en ? `${h % 12 || 12}:${mm} ${h < 12 ? 'AM' : 'PM'}` : `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${mm}`;
  const mark = en ? ' (KST)' : (userTz && userTz !== TZ ? ' (한국 시간)' : '');
  const time = `${clock}${mark}`;
  return { date, time, text: `${date} ${time}` };
}

const plain = (v, max) => String(v || '').replace(/[\u0000-\u001F\u007F<>]/g, ' ').replace(/https?:|www\.|[/\\]/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

const TEXT = {
  ko: {
    subject: (w) => `${w.date} ${w.time}, PlanQ 시작 상담 안내`,
    linkLater: '회의 링크는 하루 안에 이 주소로 따로 보내 드립니다.',
    confirm: ({ name, company, w, link }) => [
      `${name}님, 신청 고맙습니다.`,
      link ? `${w.date} ${w.time}에 아래 링크로 들어오시면 됩니다.` : `${w.date} ${w.time}에 만나요.`,
      link || TEXT.ko.linkLater,
      `30분 동안 ${company ? `${company}에서 ` : ''}자주 놓치는 일 하나를 PlanQ에 같이 올려 보겠습니다. 따로 준비하실 자료는 없습니다.`,
      '시간을 바꾸시려면 이 메일에 답장해 주세요.',
      'PlanQ 드림',
    ],
    move: ({ name, w, link }) => [
      `${name}님, 상담 시간이 ${w.date} ${w.time}으로 바뀌었습니다.${link ? ' 회의 링크는 그대로입니다.' : ''}`,
      link || TEXT.ko.linkLater, 'PlanQ 드림',
    ],
    cancel: ({ name, w }) => [`${name}님, ${w.date} ${w.time} 상담이 취소되었습니다. 다시 잡으시려면 이 메일에 답장해 주세요.`, 'PlanQ 드림'],
    footer: '이 메일에 회신하시면 PlanQ 운영팀이 받습니다',
  },
  en: {
    subject: (w) => `${w.date} ${w.time} — your PlanQ kickoff call`,
    linkLater: "We'll send your meeting link to this address within a day.",
    confirm: ({ name, company, w, link }) => [
      `Hi ${name}, thanks for booking.`,
      link ? `Join with the link below on ${w.date} at ${w.time}.` : `See you on ${w.date} at ${w.time}.`,
      link || TEXT.en.linkLater,
      `In 30 minutes we'll take one thing that often slips${company ? ` at ${company}` : ''} and put it into PlanQ together. There's nothing to prepare.`,
      'To change the time, just reply to this email.',
      '— PlanQ',
    ],
    move: ({ name, w, link }) => [
      `Hi ${name}, your call has moved to ${w.date} at ${w.time}.${link ? ' The meeting link is the same.' : ''}`,
      link || TEXT.en.linkLater, '— PlanQ',
    ],
    cancel: ({ name, w }) => [`Hi ${name}, your call on ${w.date} at ${w.time} has been canceled. Reply to this email to set a new time.`, '— PlanQ'],
    footer: 'Reply to this email to reach the PlanQ support team',
  },
};

/** @param {'confirm'|'move'|'cancel'} kind @returns {{subject:string, lines:string[], html:string}} */
function render(kind, { name, company, startAt, meetingUrl, locale, userTz }) {
  const T = TEXT[isEn(locale) ? 'en' : 'ko'];
  const w = whenOf(startAt, locale, userTz);
  const link = meetingUrl || null;
  const lines = T[kind]({ name: plain(name, 60), company: plain(company, 80), w, link });
  const p = (l) => (l === link
    ? `<a href="${escapeHtml(l)}" target="_blank" style="color:#0F766E;font-weight:600;word-break:break-all;">${escapeHtml(l)}</a>`
    : escapeHtml(l));
  const subject = T.subject(w);
  const body = lines.map((l) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.75;color:#0F172A;">${p(l)}</p>`).join('\n');
  return { subject, lines, html: emailWrap({ title: subject, body, preheader: lines[1] || lines[0], footerOptions: { replyableText: T.footer }, lang: locale }) };
}

/** @returns {Promise<boolean>} 실제로 보냈는가 — 화면이 «메일로 보냈습니다» 라고 말해도 되는지 */
async function sendStartCallMail(kind, inquiry, { meetingUrl = null } = {}) {
  const d = inquiry.details || {};
  const m = render(kind, {
    name: inquiry.from_name, company: inquiry.from_company, startAt: d.start_at, meetingUrl, locale: inquiry.locale, userTz: d.timezone,
  });
  try {
    return await emailService.sendEmail({
      to: inquiry.from_email, subject: m.subject, html: m.html, replyTo: (await emailService.getPlatform()).supportEmail,
      template: `start_call_${kind}`, relatedEntityType: 'inquiry', relatedEntityId: inquiry.id,
    });
  } catch (e) { console.warn('[startCall mail]', kind, inquiry.id, e.message); return false; }
}

module.exports = { whenOf, render, sendStartCallMail };
