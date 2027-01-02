// 고객에게 나가는 결제 메일의 글 — 기본 문구와 «칸 넣기» 규칙 한 벌 (docs/PAYMENT_AUTO_MAIL_DESIGN.md §4·§5)
//
// 글은 넷뿐이다: subject(제목) · heading(큰 줄) · intro(청구서 상자 위) · outro(상자 아래).
// 금액·기한 상자와 [청구서 확인하기] 버튼은 글이 아니라 메일 틀이 그린다 — 문구를 고쳐도 빠질 수 없다.
// 칸 이름은 저장할 때 늘 영어({client}…), 화면에서만 그 언어 이름({고객명}…)으로 보인다.

const TOKENS = {
  client: { ko: '고객명', en: 'Client' },
  title: { ko: '청구서 제목', en: 'Invoice title' },
  number: { ko: '청구서 번호', en: 'Invoice number' },
  amount: { ko: '금액', en: 'Amount' },
  due: { ko: '결제 기한', en: 'Due date' },
  company: { ko: '회사', en: 'Company' },
};
const FIELDS = ['subject', 'heading', 'intro', 'outro'];
const LIMITS = { subject: 150, heading: 120, intro: 1500, outro: 1500 };
const REMINDER_KINDS = ['reminder_before', 'dunning_1', 'dunning_2', 'dunning_3'];
const RECEIPT_KINDS = { receipt_tax: [false], receipt_cash: [true], correction_tax: [false, false], correction_cancel: [false, true], correction_cash: [true, false] };
const KINDS = ['invoice', ...REMINDER_KINDS, ...Object.keys(RECEIPT_KINDS)];
/** 그 메일에 넣을 수 있는 칸 — 증빙 메일에는 금액·기한이 없다(넣으면 빈칸으로 나간다) */
const tokensOf = (kind) => Object.keys(TOKENS).filter((k) => !(RECEIPT_KINDS[kind] && ['amount', 'due'].includes(k)));

// 문구 정한 사람 = Irene 2027-01-01. 빨간색·«연체»·«n일 경과» 를 쓰지 않는다.
const REMINDER = {
  ko: {
    subject: '결제 확인 부탁드려요 — {title}',
    heading: {
      reminder_before: '결제 일정 안내드려요',
      dunning_1: '결제 확인 부탁드려요',
      dunning_2: '다시 한 번 확인 부탁드려요',
      dunning_3: '혹시 결제에 어려움이 있으신지 여쭤봐요 — 편하게 말씀 주세요',
    },
    before: '안녕하세요, {company}입니다. 아래 청구서의 결제 기한({due})이 다가와 미리 안내드려요.',
    after: '안녕하세요, {company}입니다. 아래 청구서의 결제 기한({due})이 지나 조심스럽게 연락드려요.',
    noDue: '안녕하세요, {company}입니다. 아래 청구서의 결제 확인을 부탁드려요.',
    paid: '혹시 이미 입금하셨다면 저희 확인이 늦어진 거예요. 이 메일은 넘기셔도 괜찮아요.',
    reply: '금액이나 일정 조정이 필요하시면 이 메일에 편하게 답장 주세요.',
    thanks: '늘 함께해 주셔서 감사합니다.',
  },
  en: {
    subject: 'A friendly reminder — {title}',
    heading: {
      reminder_before: 'A note about your upcoming payment',
      dunning_1: 'A friendly reminder',
      dunning_2: 'Just checking in once more',
      dunning_3: 'Is anything making this payment difficult? Please let us know',
    },
    before: 'Hello from {company}. Just a gentle note that the payment for the invoice below is due on {due}.',
    after: 'Hello from {company}. Just a gentle note that the payment for the invoice below was due on {due}.',
    noDue: 'Hello from {company}. Just a gentle note about the payment for the invoice below.',
    paid: "If you've already paid, thank you — our records may simply be catching up, so please ignore this.",
    reply: 'If you need to adjust the amount or timing, just reply to this email.',
    thanks: 'Thank you for working with us.',
  },
};

const langOf = (l) => (String(l || '').startsWith('en') ? 'en' : 'ko');

/** 기본 문구. hasReply=false(회신 주소 없음)면 «답장 주세요» 를 뺀다 — 답장이 아무에게도 안 가는 곳이다. */
function defaultCopy(kind, lang, { hasReply = true } = {}) {
  if (!KINDS.includes(kind)) return null;
  if (!REMINDER_KINDS.includes(kind)) return systemCopy(kind, langOf(lang));
  const T = REMINDER[langOf(lang)];
  return {
    subject: T.subject,
    heading: T.heading[kind],
    intro: kind === 'reminder_before' ? T.before : T.after,
    outro: [T.paid, hasReply ? T.reply : null, T.thanks].filter(Boolean).join('\n\n'),
  };
}

// 청구서·증빙 메일의 기본 글 — 메일 틀(emailService INVOICE_MAIL_TEXT)이 쓰는 글 그대로를 칸 이름으로 부른다(두 벌로 적지 않는다)
function systemCopy(kind, L) {
  const T = require('./emailService').INVOICE_MAIL_TEXT[L];
  const plain = (s) => s.replace(/<[^>]+>/g, '');
  if (kind === 'invoice') return { subject: T.invSubject('{number}', '{title}'), heading: plain(T.sentBy('{company}', '')), intro: '', outro: '' };
  const [cash, cancel] = RECEIPT_KINDS[kind];
  return kind.startsWith('receipt_')
    ? { subject: T.rcptSubject(cash, '{number}', '{title}'), heading: T.rcptHead(cash), intro: T.rcptIntro(cash, '{company}'), outro: '' }
    : { subject: T.corrSubject(cash, '{number}', '{title}'), heading: T.corrHead(cash, cancel), intro: T.corrIntro('{company}'), outro: '' };
}

const TOKEN_RE = /\{([^{}\n]{1,30})\}/g;

/** 사람이 고친 문구 검사·정리. 화면 언어 이름으로 온 칸도 받아 영어 이름으로 바꾼다. → { copy } 또는 { error, field, token } */
function normalizeCopy(input, kind = 'dunning_1') {
  const byName = new Map();
  for (const [k, v] of Object.entries(TOKENS).filter(([t]) => tokensOf(kind).includes(t))) for (const n of [k, v.ko, v.en]) byName.set(n.toLowerCase(), k);
  const copy = {};
  for (const f of FIELDS) {
    let s = String(input && input[f] != null ? input[f] : '').replace(/\r\n?/g, '\n').trim();
    if (f === 'subject' || f === 'heading') s = s.replace(/\s+/g, ' ');
    if (!s && f !== 'outro' && !(f === 'intro' && kind === 'invoice')) return { error: 'auto_mail_field_required', field: f };
    if (s.length > LIMITS[f]) return { error: 'auto_mail_field_too_long', field: f };
    let bad = null;
    s = s.replace(TOKEN_RE, (m, name) => {
      const k = byName.get(name.trim().toLowerCase());
      if (!k) { bad = bad || name.trim(); return m; }
      return `{${k}}`;
    });
    if (bad) return { error: 'auto_mail_unknown_token', field: f, token: bad };
    copy[f] = s;
  }
  return { copy };
}

/** 칸 채우기 — 글자 그대로(이스케이프는 그리는 쪽이 한다). 값에 든 { } 는 다시 풀지 않는다. */
function fill(text, values) {
  return String(text || '').replace(TOKEN_RE, (m, k) => (Object.prototype.hasOwnProperty.call(TOKENS, k) ? String(values[k] == null ? '' : values[k]) : m));
}

/** 메일 한 통의 글. 기한이 없는 청구서면 기한을 말하는 문장을 기한 없는 문장으로 바꾼다. */
function resolveCopy(copy, values, lang) {
  const intro = !values.due && /\{due\}/.test(copy.intro) ? REMINDER[langOf(lang)].noDue : copy.intro;
  return {
    subject: fill(copy.subject, values).replace(/\s+/g, ' ').trim(),
    heading: fill(copy.heading, values),
    intro: fill(intro, values),
    outro: fill(copy.outro, values),
  };
}

module.exports = { REMINDER_KINDS, tokensOf, TOKENS, FIELDS, LIMITS, KINDS, defaultCopy, normalizeCopy, resolveCopy };
