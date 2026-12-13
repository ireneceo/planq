// SNS 소재 기계 검사 (docs/SNS_LANG_CAROUSEL_DESIGN.md §4.5) — 순수 함수(LLM·DB 없음). 하니스가 직접 부른다.
//   check(draft, source, ctx)  — 초안 전체(훅·카드·채널 본문)를 본다. 소재 만들기(socialDraft)가 자기검토 전후로 부른다.
//   checkPost(post, set)       — 게시물 한 건에 걸리는 것만(화면 경고 — 저장된 것이 아니라 «지금 본문» 으로 다시 계산).
//   위반 = { code, provider?, card?, detail? }. 위반이 남아도 초안은 만든다(사람이 승인 전에 고친다 — 승인을 기계로 막지 않는다).
const { stripTrailingHashtags } = require('./hashtags');

const HOOK_TYPES = ['scene', 'myth', 'loss', 'number', 'question'];
// 채널별 글자 상한(공백 포함) — 지시문과 같은 값(§4.2 규칙 5·9 · §4.3)
const LIMITS = {
  ko: { hook: 40, threads: 280, linkedin: 1200, instagram: 800, facebook: 600, kakao: 300, naver: 2500 },
  en: { hook: 60, threads: 300, linkedin: 1200, instagram: 800 },
};
const PRODUCT_RE = /PlanQ|플랜큐|\bQ ?(?:note|talk|task|file|bill|docs|mail|sale|wiki)\b/gi;
const FEATURE_RE = /\bQ ?(note|talk|task|file|bill|docs|mail|sale|wiki)\b/gi;
const URL_RE = /https?:\/\/|\bwww\.[a-z0-9]/i;
const HASHTAG_RE = /(^|[\s(])#[\p{L}\p{N}_]+/u;
const PAGE_MARK_RE = /\d+\s*\/\s*\d+/;
const EMOJI_RE = /\p{Extended_Pictographic}/gu;
const NEW_ACCOUNT = {
  ko: { link: /링크|첫\s*댓글|프로필|바이오/, sales: /무료\s*체험|지금\s*시작|도입\s*문의|무료로\s*시작|가입하|데모\s*신청|체험해\s*보/ },
  en: { link: /\blinks?\b|first comment|\bin (?:the )?bio\b|\bbio\b/i, sales: /free trial|start (?:now|today)|sign up|get started|book a demo|request a demo|try (?:it|planq) (?:for )?free|\bdemo\b/i },
};
// 숫자 토큰 — 두 자리 이상이거나 단위가 붙은 수(목록 번호 «1.»·«2)» 같은 한 자리 맨숫자는 안 센다)
const NUM_RE = /(\d[\d,]*(?:\.\d+)?)\s*(%|퍼센트|배|명|시간|분|초|일|주|개월|달|년|원|만|억|천|건|개|회|가지|단계|times|hours?|hrs?|minutes?|mins?|days?|weeks?|months?|years?|people|percent|x(?![a-z]))?/giu;
const CARD_COUNT_RE = /^\s*\d+\s*(?:가지|단계|ways?|steps?|things?|tips?)\s*$/i;

const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const lines = (s) => String(s == null ? '' : s).split('\n').map((x) => x.trim()).filter(Boolean);
const firstLine = (s) => lines(s)[0] || '';
const lastLine = (s) => { const l = lines(s); return l[l.length - 1] || ''; };
const count = (re, s) => (String(s || '').match(new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`)) || []).length;
const limitsOf = (lang) => LIMITS[lang] || LIMITS.ko;

function numbersIn(text) {
  const out = [];
  for (const m of String(text || '').matchAll(NUM_RE)) {
    const digits = m[1].replace(/,/g, '');
    if (digits.replace(/\D/g, '').length >= 2 || m[2]) out.push({ raw: m[0].trim(), n: digits.replace(/\.$/, '') });
  }
  return out;
}
function sourceNumbers(source) {
  const set = new Set();
  const all = [source && source.title, source && source.summary, source && source.body].join('\n');
  for (const m of all.matchAll(/\d[\d,]*(?:\.\d+)?/g)) set.add(m[0].replace(/,/g, '').replace(/\.$/, ''));
  return set;
}

/** 카드 한 장의 글 칸(문자열 전부 — template 제외) */
function cardTexts(c) {
  const out = [];
  for (const [k, v] of Object.entries(c || {})) {
    if (k === 'template') continue;
    if (Array.isArray(v)) v.forEach((x) => out.push({ key: k, text: String(x || '') }));
    else if (typeof v === 'string') out.push({ key: k, text: v });
  }
  return out;
}
const cardHeadline = (c) => (c ? c.headline || c.title || c.caption || '' : '');

/** 채널 본문 한 개에 걸리는 검사 — check·checkPost 가 같이 쓴다 */
function bodyIssues(provider, body, lang, { newAccount = false } = {}) {
  const out = [];
  const lim = limitsOf(lang);
  const fl = firstLine(body);
  if (count(PRODUCT_RE, fl)) out.push({ code: 'first_line_product', provider });
  const prodHits = [...String(body).matchAll(new RegExp(PRODUCT_RE.source, 'gi'))];
  if (prodHits.length >= 2) out.push({ code: 'product_count', provider, detail: prodHits.length });
  if (prodHits.length && prodHits[0].index < String(body).length / 2) out.push({ code: 'product_early', provider });
  const feats = new Set([...String(body).matchAll(FEATURE_RE)].map((m) => m[1].toLowerCase()));
  if (feats.size >= 3) out.push({ code: 'feature_list', provider, detail: feats.size });
  if (provider === 'threads' && !/[?？]$/.test(lastLine(body))) out.push({ code: 'threads_no_question', provider });
  if (lim[provider] && String(body).length > lim[provider]) out.push({ code: 'too_long', provider, detail: `${String(body).length}/${lim[provider]}` });
  if (URL_RE.test(body)) out.push({ code: 'url', provider });
  if (HASHTAG_RE.test(body)) out.push({ code: 'hashtag', provider });
  if (newAccount) {
    const w = NEW_ACCOUNT[lang] || NEW_ACCOUNT.ko;
    if (w.link.test(body)) out.push({ code: 'new_account_link_talk', provider });
    if (w.sales.test(body)) out.push({ code: 'new_account_sales', provider });
  }
  const em = count(EMOJI_RE, body);
  if (em >= (lang === 'en' ? 2 : 3)) out.push({ code: 'emoji_many', provider, detail: em });
  return out;
}

/**
 * 초안 전체 검사.
 * @param {{hooks:{type,text}[], cards:object[], channels:{[p]:{hook_index:number, body:string}}, tags?:string[]}} draft
 * @param {{title?:string, summary?:string, body?:string}} source — 원문(숫자 대조)
 * @param {{lang?:'ko'|'en', newAccount?:{[p]:boolean}}} ctx
 */
function check(draft, source = {}, ctx = {}) {
  const lang = ctx.lang === 'en' ? 'en' : 'ko';
  const lim = limitsOf(lang);
  const out = [];
  const hooks = Array.isArray(draft && draft.hooks) ? draft.hooks : [];
  if (hooks.length !== 5) out.push({ code: 'hooks_count', detail: hooks.length });
  const types = new Set(hooks.map((h) => h && h.type));
  if (types.size !== 5 || ![...types].every((t) => HOOK_TYPES.includes(t))) out.push({ code: 'hooks_types', detail: [...types] });
  hooks.forEach((h, i) => {
    const t = String((h && h.text) || '');
    if (t.length > lim.hook) out.push({ code: 'hook_long', detail: `${i}:${t.length}` });
    if (count(PRODUCT_RE, t)) out.push({ code: 'hook_product', detail: i });
    if (URL_RE.test(t)) out.push({ code: 'url', detail: `hook ${i}` });
    if (HASHTAG_RE.test(t)) out.push({ code: 'hashtag', detail: `hook ${i}` });
  });

  const srcNums = sourceNumbers(source);
  const firstLines = [];
  for (const [provider, ch] of Object.entries((draft && draft.channels) || {})) {
    const body = String((ch && ch.body) || '');
    const fl = firstLine(body);
    firstLines.push(norm(fl));
    const hi = Number(ch && ch.hook_index);
    const hook = Number.isInteger(hi) && hooks[hi] ? norm(hooks[hi].text) : null;
    if (!hook || norm(fl) !== hook) out.push({ code: 'first_line_mismatch', provider });
    out.push(...bodyIssues(provider, body, lang, { newAccount: !!(ctx.newAccount && ctx.newAccount[provider]) }));
    for (const x of numbersIn(body)) if (!srcNums.has(x.n)) out.push({ code: 'invented_number', provider, detail: x.raw });
  }

  (Array.isArray(draft && draft.cards) ? draft.cards : []).forEach((c, i) => {
    for (const { key, text } of cardTexts(c)) {
      if (PAGE_MARK_RE.test(text)) out.push({ code: 'card_page_mark', card: i, detail: key });
      if (URL_RE.test(text)) out.push({ code: 'url', card: i });
      if (HASHTAG_RE.test(text)) out.push({ code: 'hashtag', card: i });
      if (c.template === 'number' && key === 'number' && CARD_COUNT_RE.test(text)) continue;
      for (const x of numbersIn(text)) if (!srcNums.has(x.n)) out.push({ code: 'invented_number', card: i, detail: x.raw });
    }
    const hl = norm(cardHeadline(c));
    if (hl && firstLines.includes(hl)) out.push({ code: 'card_repeats_first_line', card: i });
  });
  return out;
}

/**
 * 게시물 한 건 경고(화면) — v2 소재(세트가 있는 것)만. 세트가 없으면 null(옛 소재 — 경고 없음).
 *   본문 끝 해시태그(서버가 붙인 것)는 걷어내고 본다. 첫 줄은 세트의 훅 중 하나면 통과(화면에서 훅을 바꿔 끼울 수 있다).
 */
function checkPost(post, set) {
  if (!post || !set || post.kind === 'video') return null;
  const lang = post.lang === 'en' ? 'en' : 'ko';
  const ch = (set.channels && set.channels[post.provider]) || {};
  const body = stripTrailingHashtags(post.body || '');
  const out = [];
  const hooks = (Array.isArray(set.hooks) ? set.hooks : []).map((h) => norm(h && h.text));
  if (hooks.length && !hooks.includes(norm(firstLine(body)))) out.push({ code: 'first_line_mismatch', provider: post.provider });
  out.push(...bodyIssues(post.provider, body, lang, { newAccount: !!ch.new_account }));
  const seen = new Set();
  return out.filter((x) => (seen.has(x.code) ? false : seen.add(x.code)));
}

const codes = (issues) => [...new Set((issues || []).map((x) => x.code))];

module.exports = { check, checkPost, codes, LIMITS, HOOK_TYPES, PRODUCT_RE, numbersIn };
