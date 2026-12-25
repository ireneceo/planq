// 인사이트 글 → SNS 소재 초안 — 판 2 (docs/SNS_LANG_CAROUSEL_DESIGN.md §4 · 판 1 은 docs/SNS_PUBLISH_DESIGN.md §6).
//   ① 초안 호출(social_draft · SYSTEM_KO / SYSTEM_EN) → ② 기계 검사 socialLint.check → ③ 자기검토 호출(social_draft_check · 다섯 물음 + 고친 전체 초안)
//   → ④ 고친 것이 있으면 다시 ② → ⑤ 기계 위반이 남으면 고쳐 쓰기 1번 더(위반 목록만) → ② · 언어당 LLM 최대 3번.
//   ⑥ 정리(normalize) — 링크·해시태그·카드 렌더·저장은 호출부(socialDraftSave)가 한다. 끝까지 위반이 남아도 초안은 만든다(사람이 승인 전에 고친다).
//   ★ 숫자를 지어내지 않는다(원문에 있는 숫자만) · ★ URL·해시태그를 쓰지 않는다(시스템이 붙인다) · ★ 번역 금지(영어는 영어 독자용으로 새로 쓴다).
const { callLLM } = require('../llm');
const { blocksToParagraphs } = require('../seoArtifacts');
const { hasEnArticle } = require('../seoArtifactsEn');
const { CHANNELS } = require('./channels');
const { TEMPLATE_KEYS } = require('./cardTemplates');
const { stripTrailingHashtags } = require('./hashtags');
const lint = require('./socialLint');

const PROMPT_VERSION = 'v2';
const MAX_LLM_CALLS = 3;   // ①~⑤ 상한. ⑦ 길이 줄이기(넘친 채널이 있을 때만 · 최대 SHORTEN_ROUNDS 번)는 따로 센다 — self_check.rounds 에 포함
const SHORTEN_ROUNDS = 2;

const OUTPUT_SHAPE = `{"hooks":[{"type":"scene|myth|loss|number|question","text":""} ×5],"cards":[{"template":"problem",...},{"template":"checklist",...},{"template":"beforeafter",...},{"template":"number",...}],"channels":{"<채널>":{"hook_index":0,"body":""}},"tags":[]}`;

const SYSTEM_KO = `너는 B2B SaaS «PlanQ»(업무관리·고객 소통 통합 도구)의 소셜 마케터다. 회사 블로그(인사이트) 글 하나를 SNS 채널별 게시물로 다시 쓴다.
독자는 소규모 사업자·에이전시·프리랜서 팀의 대표와 실무자다. 한국어로 쓴다.

규칙(전부 지킨다):
1. hooks 5개, 서로 다른 유형 — scene(공감 장면) · myth(통념 뒤집기) · loss(손실) · number(구체 숫자 — 원문에 있는 숫자만) · question(질문). 각 40자 이내, 제품명 금지(PlanQ·플랜큐·Q note·Q talk·Q task 등 기능 이름 전부).
2. 채널 본문 첫 줄 = hooks 중 하나를 글자 그대로. 채널마다 hook_index(0~4)를 같이 출력한다. 채널들이 같은 훅만 쓰지 않게 최소 3가지 훅을 쓴다.
3. 채널별 목표 반응 하나: threads = 답글 · instagram = 저장·넘겨보기 · linkedin = 댓글·공유 · kakao·naver = 클릭. 마지막 줄은 그 반응 하나만 청한다(두 가지를 같이 청하지 않는다).
4. 본문의 70% 이상은 독자의 문제와 바로 쓸 방법. 제품명은 채널당 1회 · 후반부에만. 기능을 3개 이상 나열하지 않는다.
5. threads: 한 줄로 답할 수 있는 질문으로 끝낸다(«써 보세요»·«확인해 보세요» 같은 권유 금지). 공백 포함 280자 이내.
6. 카드: «1/4» 같은 순번 문구 금지(순번은 시스템이 붙인다). 1번 카드는 그 한 장만 봐도 뜻이 통한다. 카드 헤드라인은 어느 채널의 본문 첫 줄도 반복하지 않는다.
7. 새 계정 모드인 채널(입력으로 알려 준다): 링크 안내(«링크»·«프로필 링크»·«첫 댓글»)와 판매 문구(«무료 체험»·«지금 시작»·«도입 문의») 없이, 그 글만 읽어도 끝나는 정보형 완결 글.
8. 원문에 없는 사실·통계·사례·숫자를 쓰지 않는다. URL·해시태그를 쓰지 않는다(시스템이 붙인다). 이모지 채널당 0~2. 마크다운(**굵게**·__밑줄__·# 제목)을 쓰지 않는다 — SNS 는 기호가 그대로 보인다.
9. 길이: linkedin 1,200자 · instagram 800자 · facebook 600자 · kakao 300자 · naver 1,500~2,500자(제목 줄 + 소제목 2~4).
10. tags: 글의 주제어 3~5개(제품명 제외 · 띄어쓰기 없이) — 해시태그 재료.

채널 어조: linkedin 전문가 어조·짧은 문단 · facebook 친근한 설명형 · instagram 카드를 넘겨보게 · threads 대화체 한 덩어리 · naver 블로그 원고(원문을 베끼지 말고 재구성) · kakao 채널 메시지.

카드 4장(이미지에 들어갈 문구, 짧게):
- problem: { tag(8자 이내), headline(35자 이내 질문형), sub(60자 이내) }
- checklist: { tag(8자), title(30자 이내), items: 3~5개(각 30자 이내) }
- beforeafter: { title(30자 이내), before_label(6자), after_label(6자), before: 2~3개(각 25자 이내), after: 2~3개(각 25자 이내) }
- number: { tag(8자), number(6자 이내 — 원문에 있는 숫자 또는 «3가지» 같은 항목 수), caption(30자 이내), sub(60자 이내) }

기준 예시(threads — 해시태그는 시스템이 붙이므로 뺐다):
회의는 열심히 했는데, 다음 주에 똑같은 얘기를 또 하고 있다면.
회의록이 없어서가 아닙니다. 결정이 '누가, 언제까지'로 바뀌지 않아서예요.
회의 끝나면 세 가지만 남겨보세요. 1.결정된 것 2.담당자 3.마감
받아쓰기와 요약은 Q note에 맡기고, 사람은 이 세 줄만 확인하면 회의록이 이번 주 할 일 목록이 됩니다.
여러분 팀은 회의록, 누가 쓰고 있나요?

JSON 만 출력: ${OUTPUT_SHAPE}`;

const SYSTEM_EN = `You are the social media marketer for «PlanQ», a B2B SaaS that combines work management and client communication.
You turn one company blog (insight) article into posts for each social channel, written for an English-speaking audience.
Readers are owners and practitioners at small businesses, agencies and freelance teams.
Do NOT translate. Read the source article and write fresh for English readers. Short, plain, confident sentences. Use imperatives or plain statements — never a literal rendering of Korean politeness or hedging.

Rules (follow all):
1. Exactly 5 hooks, each a different type — scene (a relatable moment) · myth (flip a common belief) · loss (what it costs) · number (a concrete number that appears in the source only) · question. Each at most 60 characters. No product names (PlanQ, Q note, Q talk, Q task or any feature name).
2. The first line of every channel body is one of the hooks, verbatim. Output hook_index (0–4) per channel. Use at least 3 different hooks across channels.
3. One target reaction per channel: threads = replies · instagram = saves and swipes · linkedin = comments and shares. The last line asks for that one reaction only.
4. At least 70% of each body is the reader's problem and a method they can use right away. Mention the product at most once per channel, and only in the second half. Never list 3 or more features.
5. threads: end with a question that can be answered in one line (no "try it", "check it out"). At most 300 characters including spaces.
6. Cards: no page numbers like "1/4" (the system adds them). Card 1 must make sense on its own. No card headline repeats any channel's first line.
7. Channels in new-account mode (given in the input): no link talk ("link", "link in bio", "first comment") and no sales phrases ("free trial", "start now", "book a demo") — an informative post that is complete on its own.
8. No facts, statistics, cases or numbers that are not in the source. No URLs, no hashtags (the system adds them). 0–1 emoji per channel. No Markdown (**bold**, __underline__, # headings) — social networks show the symbols literally.
9. Length: linkedin 1,200 characters · instagram 800 characters.
10. tags: 3–5 topic words from the article (no product names, no spaces) — raw material for hashtags.

Cards (text that goes on images, keep it short):
- problem: { tag (max 14 chars), headline (max 60 chars, a question), sub (max 110 chars) }
- checklist: { tag (14), title (60), items: 3–5 (each max 50) }
- beforeafter: { title (60), before_label (14), after_label (14), before: 2–3 (each max 50), after: 2–3 (each max 50) }
- number: { tag (14), number (max 10 chars — a number from the source or a count like "3 steps"), caption (60), sub (110) }

Reference example (threads):
Most meeting notes are write-only.
…
Who writes the notes on your team?

Output JSON only: ${OUTPUT_SHAPE}`;

const SYSTEM_CHECK = `너는 SNS 게시물 편집장이다. 원문 글과 그 글로 만든 SNS 초안(JSON)을 받는다. 기계 검사 위반 목록과 채널별 새 계정 모드도 같이 받는다.
다섯 가지를 판정한다(ok: true/false, note: 한 줄 이유):
- first_line: 첫 줄만 봐도 «누구의 어떤 문제» 인지 알 수 있는가(채널마다)
- facts: 원문에 없는 사실·숫자가 없는가
- length: 채널별 글자 수 안인가(threads ko 280·en 300 · linkedin 1,200 · instagram 800 · facebook 600 · kakao 300 · naver 2,500)
- reaction: 마지막 줄이 그 채널 목표 반응 하나만 청하는가(threads 답글 질문 · instagram 저장·넘겨보기 · linkedin 댓글·공유 · kakao·naver 클릭)
- not_ad: 광고로 읽히지 않는가(제품명은 채널당 1회·후반부 · 기능 3개 이상 나열 없음)
기계 위반이 하나라도 있거나 다섯 중 하나라도 미달이면, 초안과 같은 JSON 모양으로 **전체를 다시 써서** revised 에 넣는다(훅 5개 유지 · 각 채널 첫 줄 = hooks[hook_index] 글자 그대로 · 원문에 없는 숫자 금지 · URL·해시태그 금지 · 초안의 언어 그대로).
모두 통과면 revised 는 null.
JSON 만 출력: {"checks":{"first_line":{"ok":true,"note":""},"facts":{"ok":true,"note":""},"length":{"ok":true,"note":""},"reaction":{"ok":true,"note":""},"not_ad":{"ok":true,"note":""}},"revised":null}`;

// 기계 위반 → 고쳐 쓰기 지시(⑤ 3번째 호출에 위반 목록만 준다)
// ⑦ 길이 줄이기 — 너무 긴 채널만. 문장 단위로 빼고, 새로 쓰지 않는다.
const SYSTEM_SHORTEN = `너는 SNS 게시물 편집자다. 채널별 본문(body)·지금 글자 수(length)·상한(limit)·목표(target)를 JSON 으로 받는다.
각 본문을 target 글자(공백 포함) 이하로 줄인다. 규칙:
- 첫 줄은 글자 그대로 둔다(훅).
- threads 는 마지막 줄의 질문(? 로 끝)을 그대로 둔다.
- 덜 중요한 문장·예시·반복을 «문장째» 뺀다. 문장 중간에서 끊지 않는다. 새 사실·숫자·URL·해시태그·마크다운을 넣지 않는다.
- 언어·어조·줄바꿈 방식은 원래 글 그대로.
JSON 만 출력: {"channels": {"<채널>": {"body": "줄인 본문"}}}
(English input: same rules — shorten by removing whole sentences, keep the first line and the final question verbatim.)`;

const LINT_HELP = {
  hooks_count: 'hooks 는 정확히 5개', hooks_types: '훅 유형 5가지(scene·myth·loss·number·question)를 하나씩', hook_long: '훅 글자 수 상한 초과',
  hook_product: '훅에 제품명 금지', first_line_product: '본문 첫 줄에 제품명 금지', first_line_mismatch: '본문 첫 줄 = hooks[hook_index] 글자 그대로',
  product_count: '제품명은 채널당 1회만', product_early: '제품명은 본문 후반부에만', feature_list: '기능 이름 3개 이상 나열 금지',
  threads_no_question: 'threads 마지막 줄은 한 줄로 답할 수 있는 질문(? 로 끝)', too_long: '채널 글자 수 상한 초과', card_page_mark: '카드에 «1/4» 같은 순번 금지',
  card_repeats_first_line: '카드 헤드라인이 채널 첫 줄을 반복함', invented_number: '원문에 없는 숫자', url: 'URL 금지', hashtag: '해시태그 금지',
  new_account_link_talk: '새 계정 모드 채널에 링크 안내 금지', new_account_sales: '새 계정 모드 채널에 판매 문구 금지', emoji_many: '이모지 과다',
  markdown: '마크다운 금지(**굵게**·__밑줄__·# 제목) — SNS 는 기호가 그대로 보인다. 평문으로',
};

/** 이 언어로 소재를 만들 채널 — 인사이트 글(영상 전용 제외) ∧ 그 언어를 받는 채널 */
function channelsFor(lang) {
  return CHANNELS.filter((c) => !c.videoOnly && (c.langs || ['ko']).includes(lang)).map((c) => c.provider);
}

/** 원문 — en 은 영어 본문이 있으면 그것, 없으면 한국어 본문(새로 쓴다) */
function sourceOf(article, lang) {
  if (lang === 'en' && hasEnArticle(article, blocksToParagraphs)) {
    return { lang: 'en', title: article.title_en, summary: article.summary_en || '', body: blocksToParagraphs(article.body_en, 'en', 12_000).join('\n') };
  }
  return { lang: 'ko', title: article.title_ko, summary: article.summary_ko || '', body: blocksToParagraphs(article.body_ko, 'ko', 12_000).join('\n') };
}

function userMessage(article, source, lang, providers, newAccount) {
  const na = providers.filter((p) => newAccount[p]);
  return [
    `출력 언어: ${lang === 'en' ? 'English' : '한국어'}`,
    `만들 채널: ${providers.join(', ')}`,
    `새 계정 모드 채널: ${na.length ? na.join(', ') : '(없음)'}`,
    `원문 언어: ${source.lang}`,
    `제목: ${source.title}`,
    source.summary ? `요약: ${source.summary}` : '',
    `분류: ${article.blog_category || 'insight'}`,
    '본문:',
    source.body,
  ].filter(Boolean).join('\n');
}

const str = (s) => String(s == null ? '' : s);
const strList = (a) => (Array.isArray(a) ? a.map(str).filter((x) => x.trim()) : []);

/** LLM 출력 → 검사할 모양(글은 고치지 않는다 — 기계 검사가 원래 글을 본다) */
function shape(j, providers) {
  const x = j && typeof j === 'object' ? j : {};
  const hooks = (Array.isArray(x.hooks) ? x.hooks : []).map((h) => (typeof h === 'string' ? { type: null, text: h } : { type: h && h.type ? String(h.type) : null, text: str(h && h.text).trim() })).slice(0, 5);
  const byTpl = {};
  for (const c of Array.isArray(x.cards) ? x.cards : []) if (c && TEMPLATE_KEYS.includes(c.template) && !byTpl[c.template]) byTpl[c.template] = c;
  const cards = TEMPLATE_KEYS.map((t) => byTpl[t]).filter(Boolean);
  const channels = {};
  for (const p of providers) {
    const c = x.channels && x.channels[p];
    const body = typeof c === 'string' ? c : str(c && c.body);
    if (body.trim()) channels[p] = { hook_index: Number.isInteger(Number(c && c.hook_index)) ? Number(c.hook_index) : null, body: body.trim() };
  }
  return { hooks, cards, channels, tags: strList(x.tags).slice(0, 5) };
}

async function callJson(purpose, system, user) {
  const r = await callLLM({ ctx: { platform: true }, purpose, json: true, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] });
  if (r.fallback || !r.content) return { error: 'llm_unavailable' };
  try { return { json: JSON.parse(r.content) }; } catch { return { error: 'llm_bad_json' }; }
}

// ── 정리(⑥) — 카드 칸 자르기·URL 걷어내기. 판 1 과 같은 상한(영어는 넉넉히) ──
const URL_RE = /\bhttps?:\/\/\S+/gi;
const CARD_LABEL_RE = /^[ \t]*\[(?:카드|card)\s*\d+\][ \t]*$/gim;
/** 마크다운 강조·제목 걷기 — 글자는 남기고 기호만(링크드인이 «**…**» 를 그대로 보여 준다 · 2026-12-13 실측) */
const stripMarkdown = (s) => str(s)
  .replace(/\*\*([^*\n]+)\*\*/g, '$1')
  .replace(/(^|[^\w])__([^_\n]+)__(?!\w)/g, '$1$2')
  .replace(/^([ \t]*)#{1,6}[ \t]+/gm, '$1');
const clean = (s, max) => stripMarkdown(s).replace(URL_RE, '').replace(/[ \t]+\n/g, '\n').trim().slice(0, max);
// 채널 본문 정리 — URL·«[카드 1]» 장 표시 줄(2026-12-13 실측 — 인스타 캡션에 4번 들어왔다. 장 구분은 이미지가 한다)·마크다운·끝 해시태그
const cleanBody = (s) => stripTrailingHashtags(stripMarkdown(s).replace(URL_RE, '').replace(CARD_LABEL_RE, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim());
const linesOf = (s) => str(s).split('\n').map((x) => x.trim()).filter(Boolean);
const firstLineOf = (s) => linesOf(s)[0] || '';
const lastLineOf = (s) => { const l = linesOf(s); return l[l.length - 1] || ''; };
const cleanList = (arr, n, max) => (Array.isArray(arr) ? arr : []).map((x) => clean(x, max)).filter(Boolean).slice(0, n);

function normalizeCard(c, template, lang = 'ko') {
  const x = c && typeof c === 'object' ? c : {};
  const k = lang === 'en' ? 1.8 : 1;
  const L = (n) => Math.round(n * k);
  switch (template) {
    case 'problem': return { template, tag: clean(x.tag, L(16)), headline: clean(x.headline, L(80)), sub: clean(x.sub, L(140)) };
    case 'checklist': return { template, tag: clean(x.tag, L(16)), title: clean(x.title, L(70)), items: cleanList(x.items, 5, L(70)) };
    case 'beforeafter': return {
      template, title: clean(x.title, L(70)), before_label: clean(x.before_label, L(12)), after_label: clean(x.after_label, L(12)),
      before: cleanList(x.before, 3, L(60)), after: cleanList(x.after, 3, L(60)),
    };
    case 'number': return { template, tag: clean(x.tag, L(16)), number: clean(x.number, L(12)), caption: clean(x.caption, L(70)), sub: clean(x.sub, L(140)) };
    default: return null;
  }
}

/** 카드가 쓸모 있는가 — 빈 칸이 있으면 렌더하지 않는다(빈 카드가 나가는 것보다 실패가 낫다). */
function cardComplete(c) {
  if (!c) return false;
  if (c.template === 'problem') return !!(c.headline && c.sub);
  if (c.template === 'checklist') return !!(c.title && c.items.length >= 3);
  if (c.template === 'beforeafter') return !!(c.title && c.before.length && c.after.length);
  if (c.template === 'number') return !!(c.number && c.caption);
  return false;
}

/** 자기검토 통과 판정(마지막 상태) — 하니스가 같이 부른다 */
function passedOf(issues, checks, reviewApplied) {
  if ((issues && issues.length) || !checks) return false;
  return reviewApplied || Object.values(checks).every((v) => v && v.ok !== false);
}

/**
 * 판 2 소재 초안 — DB 에 쓰지 않는다(저장은 socialDraftSave).
 * @param {object} article — HelpArticle(title_ko·summary_ko·body_ko·title_en·summary_en·body_en·slug·blog_category)
 * @param {{lang?:'ko'|'en', newAccount?:{[provider]:boolean}}} opts — newAccount 가 없으면 전부 켜짐(자리에 계정이 없으면 켜진 것으로 본다)
 * @returns {{ok:true, lang, hooks, cards, channels:{[p]:{hook_index, body}}, tags, self_check, prompt_version} | {ok:false, reason}}
 */
async function draftForArticle(article, { lang = 'ko', newAccount = null } = {}) {
  const L = lang === 'en' ? 'en' : 'ko';
  const providers = channelsFor(L);
  const na = {};
  for (const p of providers) na[p] = newAccount && p in newAccount ? !!newAccount[p] : true;
  const source = sourceOf(article, L);
  const ctx = { lang: L, newAccount: na };
  const system = L === 'en' ? SYSTEM_EN : SYSTEM_KO;
  const user = userMessage(article, source, L, providers, na);

  // ① 초안
  let calls = 1;
  const first = await callJson('social_draft', system, user);
  if (first.error) return { ok: false, reason: first.error };
  let draft = shape(first.json, providers);
  if (!Object.keys(draft.channels).length) return { ok: false, reason: 'llm_no_channels' };
  // ②
  let issues = lint.check(draft, source, ctx);
  const lintBefore = lint.codes(issues);

  // ③ 자기검토
  let checks = null;
  let reviewApplied = false;   // 자기검토가 고친 초안을 받았나 — 받았으면 그 검토의 ok:false 는 «고치기 전» 판정이다
  calls += 1;
  const rv = await callJson('social_draft_check', SYSTEM_CHECK, JSON.stringify({
    lang: L, source: { title: source.title, summary: source.summary, body: source.body.slice(0, 12_000) },
    draft, lint_violations: issues.map((x) => ({ code: x.code, where: x.provider || (x.card != null ? `card ${x.card}` : null), detail: x.detail, fix: LINT_HELP[x.code] })),
    new_account: na,
  }));
  if (!rv.error) {
    checks = rv.json && rv.json.checks && typeof rv.json.checks === 'object' ? rv.json.checks : null;
    // ④ 고친 전체 초안 → 다시 검사 · 고친 것이 더 나쁘면(채널이 빠짐) 쓰지 않는다
    if (rv.json && rv.json.revised && typeof rv.json.revised === 'object') {
      const revised = shape(rv.json.revised, providers);
      if (Object.keys(revised.channels).length >= Object.keys(draft.channels).length && revised.cards.length >= draft.cards.length) {
        draft = revised;
        issues = lint.check(draft, source, ctx);
        reviewApplied = true;
      }
    }
  }

  // ⑤ 기계 위반이 남으면 고쳐 쓰기 1번 더
  if (issues.length && calls < MAX_LLM_CALLS) {
    calls += 1;
    const fix = await callJson('social_draft', system, [
      user, '', '직전 초안(JSON):', JSON.stringify(draft), '',
      '아래 위반만 고쳐 같은 JSON 모양으로 전체를 다시 출력하라(나머지는 그대로 둔다):',
      ...issues.map((x) => `- ${x.code}${x.provider ? ` [${x.provider}]` : ''}${x.card != null ? ` [card ${x.card}]` : ''}${x.detail != null ? ` (${typeof x.detail === 'string' ? x.detail : JSON.stringify(x.detail)})` : ''}: ${LINT_HELP[x.code] || ''}`),
    ].join('\n'));
    if (!fix.error) {
      const fixed = shape(fix.json, providers);
      const fixedIssues = lint.check(fixed, source, ctx);
      if (Object.keys(fixed.channels).length >= Object.keys(draft.channels).length && fixed.cards.length >= draft.cards.length && fixedIssues.length <= issues.length) {
        draft = fixed;
        issues = fixedIssues;
      }
    }
  }

  // ⑥ 정리
  const cards = draft.cards.map((c) => normalizeCard(c, c.template, L)).filter(cardComplete);
  if (!cards.length) return { ok: false, reason: 'llm_no_cards' };
  let channels = {};
  for (const [p, c] of Object.entries(draft.channels)) {
    const body = cleanBody(c.body);
    if (body) channels[p] = { hook_index: c.hook_index, body };
  }
  if (!Object.keys(channels).length) return { ok: false, reason: 'llm_no_channels' };
  const hooksOut = draft.hooks.map((h) => ({ type: h.type, text: clean(h.text, 120) }));
  // 마지막 검사는 정리한 글로(정리가 걷은 마크다운·장 표시는 위반이 아니다)
  issues = lint.check({ hooks: hooksOut, cards, channels, tags: draft.tags }, source, ctx);

  // ⑦ 길이만 넘는 채널 — 그 채널만 «문장 단위로 줄이기»(2026-12-13 실측: 세 번 고쳐도 ko threads 372/280 · facebook 696/600 · kakao 327/300).
  //   기계로 자르지 않는다(문장 중간에서 끊긴 글이 나가는 것보다 경고가 남는 편이 낫다). 줄인 글은 첫 줄(훅)·threads 끝 질문을 지키고 더 짧을 때만 받는다.
  //   실측(2026-12-13): 한 번에 목표까지 못 줄이는 일이 있다(kakao 429→340/300) — 아직 넘친 채널만 한 번 더(최대 2번).
  for (let round = 0; round < SHORTEN_ROUNDS; round += 1) {
    const tooLong = issues.filter((x) => x.code === 'too_long' && x.provider && channels[x.provider]).map((x) => x.provider);
    if (!tooLong.length) break;
    calls += 1;
    const lim = lint.LIMITS[L];
    const short = await callJson('social_draft', SYSTEM_SHORTEN, JSON.stringify({
      lang: L,
      channels: Object.fromEntries(tooLong.map((p) => [p, { body: channels[p].body, length: channels[p].body.length, limit: lim[p], target: Math.floor(lim[p] * (round ? 0.75 : 0.85)) }])),
    }));
    if (short.error || !short.json || !short.json.channels || typeof short.json.channels !== 'object') break;
    for (const p of tooLong) {
      const nb = cleanBody(short.json.channels[p] && (short.json.channels[p].body ?? short.json.channels[p]));
      const old = channels[p].body;
      const keepsHook = firstLineOf(nb) === firstLineOf(old);
      const keepsQ = p !== 'threads' || /[?？]$/.test(lastLineOf(nb));
      if (nb && nb.length < old.length && keepsHook && keepsQ) channels[p] = { ...channels[p], body: nb };
    }
    issues = lint.check({ hooks: hooksOut, cards, channels, tags: draft.tags }, source, ctx);
  }
  const lintAfter = lint.codes(issues);
  const hooksSaved = lint.annotateHooks(hooksOut, issues);   // 지어낸 수가 있는 훅 표시(쓰이지 않은 훅도 — 사람이 바꿔 끼우면 화면 경고)
  // 통과 = 마지막 글 기준 — 기계 위반 0 ∧ 자기검토가 돌았고 ∧ (검토가 고친 글을 받았거나 검토가 문제를 안 찾음).
  //   옛 식은 «고치기 전» 검토의 ok:false 를 그대로 봐서 lint_after=[] · 고친 글을 받았는데도 false 였다(Fable 완료 검증 4).
  const passed = passedOf(issues, checks, reviewApplied);
  return {
    ok: true, lang: L, source_lang: source.lang,
    hooks: hooksSaved,
    cards, channels, tags: draft.tags,
    self_check: { passed, rounds: calls, checks, review_applied: reviewApplied, lint_before: lintBefore, lint_after: lintAfter },
    issues, new_account: na, prompt_version: PROMPT_VERSION,
  };
}

/**
 * 상황판이 써 온 초안(같은 JSON 모양)을 LLM 없이 같은 정리·검사에 태운다(docs/SNS_MARKETING_STRATEGY.md §3.4 · F3).
 *   서버가 하는 것은 draftForArticle ⑥ 정리와 같다 — 모양 맞추기(shape) · 카드 틀·글자 상한(normalizeCard) · 링크·마크다운·카드 라벨 걷기(cleanBody) · 기계 검사.
 *   링크·해시태그·계정·시각·상태는 여기서 정하지 않는다(socialDraftSave 가 서버 규칙으로).
 * @returns {{ok:true, lang, hooks, cards, channels, tags, self_check, issues, prompt_version} | {ok:false, reason}}
 */
function draftFromSupplied(article, json, { lang = 'ko', newAccount = null } = {}) {
  const L = lang === 'en' ? 'en' : 'ko';
  const providers = channelsFor(L);
  const na = {};
  for (const p of providers) na[p] = newAccount && p in newAccount ? !!newAccount[p] : true;
  const source = sourceOf(article, L);
  const draft = shape(json, providers);
  const cards = draft.cards.map((c) => normalizeCard(c, c.template, L)).filter(cardComplete);
  if (!cards.length) return { ok: false, reason: 'no_cards' };
  const channels = {};
  for (const [p, c] of Object.entries(draft.channels)) {
    const body = cleanBody(c.body).slice(0, 5000);
    if (body) channels[p] = { hook_index: c.hook_index, body };
  }
  if (!Object.keys(channels).length) return { ok: false, reason: 'no_channels' };
  const hooksOut = draft.hooks.map((h) => ({ type: h.type, text: clean(h.text, 120) }));
  const issues = lint.check({ hooks: hooksOut, cards, channels, tags: draft.tags }, source, { lang: L, newAccount: na });
  return {
    ok: true, lang: L, source_lang: source.lang, hooks: lint.annotateHooks(hooksOut, issues), cards, channels, tags: draft.tags,
    self_check: { passed: issues.length === 0, rounds: 0, by: 'board', lint_after: lint.codes(issues) }, issues, new_account: na, prompt_version: 'board',
  };
}

module.exports = { draftForArticle, draftFromSupplied, passedOf, normalizeCard, cardComplete, channelsFor, sourceOf, SYSTEM_KO, SYSTEM_EN, PROMPT_VERSION };
