// SNS 소재 기계 검사 (docs/SNS_LANG_CAROUSEL_DESIGN.md §4.5) — 순수 함수(LLM·DB 없음). 하니스가 직접 부른다.
//   check(draft, source, ctx)  — 초안 전체(훅·카드·채널 본문)를 본다. 소재 만들기(socialDraft)가 자기검토 전후로 부른다.
//   checkPost(post, set)       — 게시물 한 건에 걸리는 것만(화면 경고 — 저장된 것이 아니라 «지금 본문» 으로 다시 계산).
//                                원문이 없으므로 숫자 대조는 세트 훅의 invented_numbers(소재 만들 때 check 결과 — annotateHooks)로만.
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
// 마크다운 강조·제목 — SNS 는 그대로 «**…**» 글자로 보인다(2026-12-13 링크드인 실측). 정리(socialDraft.stripMarkdown)가 걷어내고 이 검사가 남은 것을 잡는다
const MARKDOWN_RE = /\*\*[^*\n]+\*\*|(^|[^\w])__[^_\n]+__(?!\w)|^[ \t]*#{1,6}[ \t]+\S/m;
const EMOJI_RE = /\p{Extended_Pictographic}/gu;
const NEW_ACCOUNT = {
  ko: { link: /링크|첫\s*댓글|프로필|바이오/, sales: /무료\s*체험|지금\s*시작|도입\s*문의|무료로\s*시작|가입하|데모\s*신청|체험해\s*보/ },
  en: { link: /\blinks?\b|first comment|\bin (?:the )?bio\b|\bbio\b/i, sales: /free trial|start (?:now|today)|sign up|get started|book a demo|request a demo|try (?:it|planq) (?:for )?free|\bdemo\b/i },
};
// 숫자 토큰 — 두 자리 이상이거나 단위가 붙은 수(목록 번호 «1.»·«2)» 같은 한 자리 맨숫자는 안 센다) · «60-minute» 처럼 하이픈 단위도
const NUM_RE = /(\d[\d,]*(?:\.\d+)?)[ \t-]*(%|퍼센트|배|명|시간|분|초|일|주|개월|달|년|원|만|억|천|건|개|회|가지|단계|times|hours?|hrs?|minutes?|mins?|seconds?|secs?|days?|weeks?|months?|years?|people|percent|x(?![a-z]))?/giu;
// 단위 갈래 — «60분» 과 «60 minutes» 는 같은 수, «60 hours» 는 다른 수(Fable 완료 검증 5 — 숫자만 맞추면 단위를 바꿔 지어낸 것을 놓친다)
const UNIT_CLASS = {
  '%': 'pct', 퍼센트: 'pct', percent: 'pct', 배: 'times', times: 'times', x: 'times', 명: 'people', people: 'people',
  시간: 'hour', hour: 'hour', hours: 'hour', hr: 'hour', hrs: 'hour', 분: 'min', minute: 'min', minutes: 'min', min: 'min', mins: 'min',
  초: 'sec', second: 'sec', seconds: 'sec', sec: 'sec', secs: 'sec', 일: 'day', day: 'day', days: 'day', 주: 'week', week: 'week', weeks: 'week',
  개월: 'month', 달: 'month', month: 'month', months: 'month', 년: 'year', year: 'year', years: 'year', 건: 'count', 개: 'count', 가지: 'count',
};
const unitOf = (u) => { if (!u) return ''; const k = String(u).toLowerCase(); return UNIT_CLASS[k] || k; };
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
    if (digits.replace(/\D/g, '').length >= 2 || m[2]) out.push({ raw: m[0].trim(), n: digits.replace(/\.$/, ''), unit: unitOf(m[2]) });
  }
  return out;
}
/** 원문의 수 → Map(수 → 단위 갈래 Set, 맨숫자는 '') */
function sourceNumbers(source) {
  const map = new Map();
  const add = (n, unit) => { if (!map.has(n)) map.set(n, new Set()); map.get(n).add(unit); };
  const all = [source && source.title, source && source.summary, source && source.body].join('\n');
  for (const m of all.matchAll(NUM_RE)) add(m[1].replace(/,/g, '').replace(/\.$/, ''), unitOf(m[2]));
  // 원문의 한글 수(«한 시간»·«세 가지»)를 숫자로 옮겨 쓴 것(«1시간»)은 지어낸 숫자가 아니다(2026-12-13 실측)
  const KO_NUM = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
  for (const m of all.matchAll(/(^|[^가-힣])(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)[ \t]*(시간|명|번|가지|개|달|주|분|단계|회|배)/g)) add(String(KO_NUM[m[2]]), unitOf(m[3]));
  return map;
}
/** 지어낸 수인가 — 원문에 없는 수 · 또는 단위가 붙었는데 원문의 그 수는 다른 단위로만 나온다(맨숫자로만 나오면 통과) */
function isInvented(x, src) {
  const us = src.get(x.n);
  if (!us) return true;
  if (!x.unit || us.has(x.unit)) return false;
  return [...us].some((u) => u !== '');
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
  if (MARKDOWN_RE.test(body)) out.push({ code: 'markdown', provider });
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
  const srcNums = sourceNumbers(source);
  const types = new Set(hooks.map((h) => h && h.type));
  if (types.size !== 5 || ![...types].every((t) => HOOK_TYPES.includes(t))) out.push({ code: 'hooks_types', detail: [...types] });
  hooks.forEach((h, i) => {
    const t = String((h && h.text) || '');
    if (t.length > lim.hook) out.push({ code: 'hook_long', detail: `${i}:${t.length}` });
    if (count(PRODUCT_RE, t)) out.push({ code: 'hook_product', detail: i });
    if (URL_RE.test(t)) out.push({ code: 'url', detail: `hook ${i}` });
    if (HASHTAG_RE.test(t)) out.push({ code: 'hashtag', detail: `hook ${i}` });
    if (MARKDOWN_RE.test(t)) out.push({ code: 'markdown', detail: `hook ${i}` });
    // 쓰이지 않은 훅도 본다 — 사람이 화면에서 그 훅을 첫 줄로 바꿔 끼울 수 있다(checkPost 가 hooks[i].invented_numbers 로 다시 경고)
    for (const x of numbersIn(t)) if (isInvented(x, srcNums)) out.push({ code: 'invented_number', hook: i, detail: x.raw });
  });

  const firstLines = [];
  for (const [provider, ch] of Object.entries((draft && draft.channels) || {})) {
    const body = String((ch && ch.body) || '');
    const fl = firstLine(body);
    firstLines.push(norm(fl));
    const hi = Number(ch && ch.hook_index);
    const hook = Number.isInteger(hi) && hooks[hi] ? norm(hooks[hi].text) : null;
    if (!hook || norm(fl) !== hook) out.push({ code: 'first_line_mismatch', provider });
    out.push(...bodyIssues(provider, body, lang, { newAccount: !!(ctx.newAccount && ctx.newAccount[provider]) }));
    for (const x of numbersIn(body)) if (isInvented(x, srcNums)) out.push({ code: 'invented_number', provider, detail: x.raw });
  }

  (Array.isArray(draft && draft.cards) ? draft.cards : []).forEach((c, i) => {
    for (const { key, text } of cardTexts(c)) {
      if (PAGE_MARK_RE.test(text)) out.push({ code: 'card_page_mark', card: i, detail: key });
      if (URL_RE.test(text)) out.push({ code: 'url', card: i });
      if (HASHTAG_RE.test(text)) out.push({ code: 'hashtag', card: i });
      if (MARKDOWN_RE.test(text)) out.push({ code: 'markdown', card: i });
      if (c.template === 'number' && key === 'number' && CARD_COUNT_RE.test(text)) continue;
      for (const x of numbersIn(text)) if (isInvented(x, srcNums)) out.push({ code: 'invented_number', card: i, detail: x.raw });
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
  const setHooks = Array.isArray(set.hooks) ? set.hooks : [];
  const hooks = setHooks.map((h) => norm(h && h.text));
  const at = hooks.indexOf(norm(firstLine(body)));
  if (hooks.length && at < 0) out.push({ code: 'first_line_mismatch', provider: post.provider });
  // 첫 줄로 고른 훅에 원문에 없는 수가 있으면(소재 만들 때 check 가 적어 둔 invented_numbers) 경고
  if (at >= 0 && Array.isArray(setHooks[at].invented_numbers) && setHooks[at].invented_numbers.length) out.push({ code: 'invented_number', provider: post.provider, detail: setHooks[at].invented_numbers[0] });
  out.push(...bodyIssues(post.provider, body, lang, { newAccount: !!ch.new_account }));
  const seen = new Set();
  return out.filter((x) => (seen.has(x.code) ? false : seen.add(x.code)));
}

/**
 * 영상 게시물 글(youtubeMeta.sns.*) 검사 — §4.7 규칙 1·2·3·4·7 에 해당하는 것만(훅 5개·hook_index·카드·숫자 대조·글자 상한 없음 — 상한은 snsBody·videoBodyProblem 이 본다).
 *   첫 줄 40자(en 60) · 첫 줄 제품명 · 제품명 2회↑·앞쪽 · 기능 3개↑ · URL · 해시태그 · 마크다운 · 이모지 · 새 계정 모드 문구.
 */
const VIDEO_CODES = new Set(['first_line_product', 'product_count', 'product_early', 'feature_list', 'url', 'hashtag', 'markdown', 'emoji_many', 'new_account_link_talk', 'new_account_sales', 'threads_no_question']);
function videoTextIssues(provider, body, { lang = 'ko', newAccount = false } = {}) {
  const lim = limitsOf(lang);
  const out = bodyIssues(provider, String(body || ''), lang, { newAccount }).filter((x) => VIDEO_CODES.has(x.code));
  if (firstLine(body).length > lim.hook) out.unshift({ code: 'hook_long', provider, detail: `${firstLine(body).length}/${lim.hook}` });
  return out;
}

/** 훅마다 지어낸 수를 적는다(세트에 저장 → checkPost 가 첫 줄로 고른 훅이면 경고) */
function annotateHooks(hooks, issues) {
  return (hooks || []).map((h, i) => {
    const inv = (issues || []).filter((x) => x.code === 'invented_number' && x.hook === i).map((x) => x.detail);
    return inv.length ? { ...h, invented_numbers: inv } : h;
  });
}

const codes = (issues) => [...new Set((issues || []).map((x) => x.code))];

module.exports = { check, checkPost, annotateHooks, videoTextIssues, codes, LIMITS, HOOK_TYPES, PRODUCT_RE, MARKDOWN_RE, numbersIn };
