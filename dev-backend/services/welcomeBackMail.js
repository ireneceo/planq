// 가입 뒤 멈춘 고객에게 «사람이 한 번 묻는» 1:1 메일의 문구·모양 (2026-12-22 · D76 · docs/marketing/WINBACK_STRATEGY_2026-12-22.md)
//
// Irene: "help@planq.kr로 보내야 하는데 … 우리 메일폼 제대로 쓰고? 고객이 잘 들어오게 마중나가는 마음으로?"
// ★ 이 파일은 글과 모양만 만든다 — 보내는 코드가 없다. 부르는 라우트·크론도 없다.
// ★ 묻기·도움만. 가치 주장·혜택·기한·유료 권유를 넣지 않는다(넣으면 광고 — D56).
const { emailWrap, escapeHtml } = require('./emailService');
const { appUrl } = require('../utils/appUrl');

const TEXT = {
  ko: {
    first: {
      subject: 'PlanQ, 어디서부터 시작할지 같이 봐 드릴게요',
      paras: [
        '안녕하세요. PlanQ 를 만드는 Irene 입니다.',
        '가입해 주셔서 고맙습니다. 처음 들어오셨을 때 무엇부터 하면 되는지 저희가 제대로 안내해 드리지 못한 것 같아 먼저 인사드려요.',
        '**지금 하고 계신 일 하나만 이 메일에 답장으로 적어 주세요.** «고객 세 곳의 요청을 정리하고 싶어요» 처럼 한 줄이면 됩니다. 그 일에 맞춰 어디서부터 시작하면 되는지 알려 드릴게요.',
        '혹시 안 맞으셨다면 번호만 답해 주셔도 큰 도움이 됩니다.',
      ],
      list: ['뭘 먼저 해야 할지 몰랐다', '우리 일에 안 맞았다', '그냥 둘러봤다', '다른 이유'],
    },
    cta: '내 워크스페이스 열기',
    login: '비밀번호가 기억나지 않으면 로그인 화면에서 이메일로 코드를 받아 들어오실 수 있어요.',
    once: '같은 메일을 다시 드리지는 않겠습니다. 읽어 주셔서 고맙습니다.',
    sign: 'Irene · PlanQ',
    reply: '이 메일에 답장하시면 PlanQ 팀이 직접 읽습니다',
  },
  en: {
    first: {
      subject: 'Can we help you get started with PlanQ?',
      paras: [
        'Hi, this is Irene. I build PlanQ.',
        "Thank you for signing up. I don't think we did a good job of showing you where to begin, so I wanted to say hello and help.",
        "**Just reply with one thing you're working on right now.** One line is enough, like “I want to keep track of requests from three clients.” We'll tell you where to start for that.",
        "If PlanQ wasn't right for you, a number alone would help us a lot.",
      ],
      list: ["I wasn't sure what to do first", "It didn't fit our work", 'I was just looking around', 'Something else'],
    },
    used: {
      subject: 'How did PlanQ work out for you?',
      paras: [
        'Hi, this is Irene. I build PlanQ.',
        'Thank you for giving PlanQ a real try. I noticed you stopped a little while ago, and I wanted to ask how it went.',
        "**What didn't work for you?** One line in a reply is plenty. If it's something we can fix, we will.",
        "And if you'd like to pick up where you left off, tell us what you're working on and we'll help you with it.",
      ],
      list: null,
    },
    cta: 'Open my workspace',
    login: 'Forgot your password? You can sign in with a code sent to your email from the login page.',
    once: "I won't send this again. Thank you for reading.",
    sign: 'Irene · PlanQ',
    reply: 'Reply to this email and the PlanQ team will read it',
  },
};

/** @returns {{subject:string, text:string, html:string}} kind = first(가입 직후 멈춤) · used(쓰다 멈춤, en 만) */
function renderWelcomeBack(lang, kind) {
  const T = TEXT[lang];
  const m = T && T[kind];
  if (!m) throw new Error(`문구 없음: ${lang}/${kind}`);
  const url = `${String(appUrl()).replace(/\/$/, '')}/login`;
  const rich = (s) => escapeHtml(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const p = (s, st = '') => `<p style="margin:0 0 16px;font-size:15px;line-height:1.75;color:#0F172A;${st}">${rich(s)}</p>`;
  const list = m.list
    ? `<table cellpadding="0" cellspacing="0" role="presentation" width="100%" style="margin:0 0 20px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;">${m.list
      .map((x, i) => `<tr><td width="20" valign="top" style="padding:8px 0 8px 16px;font-size:14px;line-height:1.6;color:#0D9488;font-weight:700;">${i + 1}</td><td style="padding:8px 16px 8px 8px;font-size:14px;line-height:1.6;color:#334155;">${escapeHtml(x)}</td></tr>`).join('')}</table>`
    : '';
  const cta = `<table cellpadding="0" cellspacing="0" role="presentation" style="margin:4px 0 12px;"><tr><td bgcolor="#0D9488" style="border-radius:10px;"><a href="${escapeHtml(url)}" target="_blank" style="display:inline-block;padding:13px 24px;background:#0D9488;color:#FFFFFF;text-decoration:none;border-radius:10px;font-size:14px;font-weight:700;line-height:1;">${escapeHtml(T.cta)}</a></td></tr></table>`;
  const body = m.paras.map((x) => p(x)).join('') + list + cta
    + p(T.login, 'font-size:13px;color:#64748B;margin-bottom:22px;') + p(T.once, 'margin-bottom:18px;')
    + `<div style="font-size:14px;font-weight:600;color:#0F172A;">${escapeHtml(T.sign)}</div>`;
  const text = [
    ...m.paras.map((x) => x.replace(/\*\*/g, '')),
    ...(m.list ? [m.list.map((x, i) => `${i + 1}. ${x}`).join('\n')] : []),
    `${T.cta}: ${url}`, T.login, T.once, T.sign,
  ].join('\n\n');
  return { subject: m.subject, text, html: emailWrap({ title: m.subject, body, preheader: m.paras[1], footerOptions: { replyableText: T.reply }, lang }) };
}

module.exports = { renderWelcomeBack };
