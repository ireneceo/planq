// SNS 소재 글 품질 전/후 비교 (docs/SNS_LANG_CAROUSEL_DESIGN.md §5.2) — dev 에서 실제 LLM. DB 에 쓰지 않는다(게시물·세트 안 만듦).
//   «후» = 판 2 draftForArticle(article, {lang:'ko'}) · {lang:'en'} 각 1번(자기검토 포함 — 언어당 LLM 최대 3번 + 길이 넘친 채널이 있으면 줄이기 최대 2번).
//   «전» = 판 1 결과 JSON 을 --before <파일> 로 받는다(판 1 지시문은 소스에 남기지 않는다 — 그 커밋에서 뽑아 둔 결과를 쓴다).
//   산출: --out <json>(기본 logs/sns-draft-compare-<날짜>.json) + 같은 이름 .md(채널별 전/후 · socialLint 위반 수 · 자기검토 · 기준 예시).
//   합격선(기계): 후 ko·en 의 socialLint 위반 0 · threads 가 ? 로 끝남 · 훅 유형 5가지 · 첫 줄 = 훅. 글이 좋아졌는가는 Irene 이 읽고 판단.
//
//   사용: cd dev-backend && node scripts/social-draft-compare.js --slug meeting-notes-to-tasks [--before before.json] [--out after.json] [--lang ko,en]
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');

const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const SLUG = arg('--slug', 'meeting-notes-to-tasks');
const LANGS = String(arg('--lang', 'ko,en')).split(',').map((x) => x.trim()).filter(Boolean);
const day = new Date().toISOString().slice(0, 10);
const OUT = path.resolve(arg('--out', path.join(__dirname, '..', '..', 'logs', `sns-draft-compare-${day}.json`)));
const BEFORE = arg('--before');

const EXAMPLE_KO = `회의는 열심히 했는데, 다음 주에 똑같은 얘기를 또 하고 있다면.
회의록이 없어서가 아닙니다. 결정이 '누가, 언제까지'로 바뀌지 않아서예요.
회의 끝나면 세 가지만 남겨보세요. 1.결정된 것 2.담당자 3.마감
받아쓰기와 요약은 Q note에 맡기고, 사람은 이 세 줄만 확인하면 회의록이 이번 주 할 일 목록이 됩니다.
여러분 팀은 회의록, 누가 쓰고 있나요?`;

(async () => {
  let code = 1;
  try {
    const M = require('../models');
    const { draftForArticle, sourceOf } = require('../services/social/socialDraft');
    const lint = require('../services/social/socialLint');
    const article = await M.HelpArticle.findOne({ where: { slug: SLUG } });
    if (!article) throw new Error(`글 없음: ${SLUG}`);
    const out = { slug: SLUG, article_id: article.id, at: new Date().toISOString(), after: {} };

    // 기준 예시도 같은 검사(대조 — 위반 0 이어야 검사가 기준을 맞게 본다)
    out.example_ko_lint = lint.codes(lint.check({
      hooks: [{ type: 'scene', text: EXAMPLE_KO.split('\n')[0] }, { type: 'myth', text: 'a' }, { type: 'loss', text: 'b' }, { type: 'number', text: 'c' }, { type: 'question', text: 'd' }],
      cards: [], channels: { threads: { hook_index: 0, body: EXAMPLE_KO } },
    }, {}, { lang: 'ko' }));

    let before = null;
    if (BEFORE) {
      before = JSON.parse(fs.readFileSync(BEFORE, 'utf8'));
      // 판 1 결과에 같은 검사(훅은 문자열·유형 없음 — 판 1 은 hook_index 가 없어 첫 줄 검사는 제외)
      const ch = {};
      for (const [p, c] of Object.entries(before.channels || {})) ch[p] = { hook_index: null, body: typeof c === 'string' ? c : (c && c.body) || '' };
      const issues = lint.check({ hooks: (before.hooks || []).map((t) => ({ type: null, text: String(t) })), cards: before.cards || [], channels: ch }, sourceOf(article, 'ko'), { lang: 'ko' })
        .filter((x) => x.code !== 'first_line_mismatch');
      out.before_lint = { count: issues.length, codes: lint.codes(issues), issues };
    }

    const gates = [];
    for (const lang of LANGS) {
      const t0 = Date.now();
      const d = await draftForArticle(article, { lang });
      if (!d.ok) { out.after[lang] = { ok: false, reason: d.reason }; gates.push({ lang, pass: false, why: d.reason }); continue; }
      const first = (b) => String(b || '').split('\n').map((x) => x.trim()).filter(Boolean)[0] || '';
      const threads = d.channels.threads ? d.channels.threads.body : '';
      const g = {
        lint_zero: d.issues.length === 0,
        threads_question: !!threads && /[?？]$/.test(threads.trim().split('\n').pop().trim()),
        hook_types_5: new Set(d.hooks.map((h) => h.type)).size === 5,
        first_line_is_hook: Object.values(d.channels).every((c) => d.hooks[c.hook_index] && first(c.body) === d.hooks[c.hook_index].text),
      };
      gates.push({ lang, pass: Object.values(g).every(Boolean), ...g });
      out.after[lang] = { ok: true, ms: Date.now() - t0, hooks: d.hooks, channels: d.channels, cards: d.cards, tags: d.tags, self_check: d.self_check, lint: d.issues, gates: g };
    }
    out.gates = gates;

    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(out, null, 2));

    // 사람이 읽는 판 — 채널별 전/후 나란히
    const md = [`# SNS 소재 글 품질 전/후 — ${SLUG} (dev 글 ${article.id}) · ${out.at}`, ''];
    md.push(`기준 예시(ko threads) 위반: ${out.example_ko_lint.length ? out.example_ko_lint.join(', ') : '0'}`, '');
    if (out.before_lint) md.push(`판 1 위반 ${out.before_lint.count}건: ${out.before_lint.codes.join(', ') || '없음'}`, '');
    for (const lang of LANGS) {
      const a = out.after[lang];
      md.push(`## 판 2 — ${lang}`, '');
      if (!a.ok) { md.push(`실패: ${a.reason}`, ''); continue; }
      md.push(`위반 ${a.lint.length}건 (${lint.codes(a.lint).join(', ') || '없음'}) · 자기검토 ${a.self_check.passed ? '통과' : '미달'} · LLM ${a.self_check.rounds}번 · 처음 위반 ${a.self_check.lint_before.join(', ') || '없음'}`, '');
      md.push('### 훅', ...a.hooks.map((h, i) => `${i}. [${h.type}] ${h.text}`), '');
      for (const [p, c] of Object.entries(a.channels)) {
        md.push(`### ${p} (훅 ${c.hook_index})`, '');
        if (lang === 'ko' && before && before.channels && before.channels[p]) md.push('**전**', '', '```', String(before.channels[p].body || before.channels[p]), '```', '');
        md.push('**후**', '', '```', c.body, '```', '');
      }
    }
    fs.writeFileSync(OUT.replace(/\.json$/, '') + '.md', md.join('\n'));
    console.log(JSON.stringify({ out: OUT, gates, before_lint: out.before_lint ? out.before_lint.count : null }, null, 2));
    code = 0;
  } catch (e) {
    console.error('비교 실패:', e.stack || e.message);
  } finally {
    process.exit(code);
  }
})();
