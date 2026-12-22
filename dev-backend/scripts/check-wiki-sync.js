// 도움말 저절로 갱신 검사(개발 DB · 실제 표에 [확인용] 글 2개를 만들었다 지운다) — node scripts/check-wiki-sync.js
//   services/wikiSeedSync.js: 옛 판 → 새 판 · 사람이 고친 글 보존 · 관리자가 내린 글을 되살리지 않음 · 두 번째 실행 0건 · 색인 실패 다시.
require('dotenv').config({ quiet: true });
const fs = require('fs');
const os = require('os');
const path = require('path');
if (process.env.DB_NAME !== 'planq_dev_db') { console.error('개발 DB 에서만'); process.exit(1); }
const HelpArticle = require('../models/HelpArticle');
const HelpCategory = require('../models/HelpCategory');
const WS = require('../services/wikiSeedSync');
const { SHOTS, ARTICLE_SHOT } = require('../services/wikiShots');
const seed = require('../seed-wiki-content');

let fail = 0;
const ok = (c, m) => { if (!c) fail += 1; console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); };
const t = (x) => ({ ko: x, en: `${x} en` });
const art = (slug, body) => ({ slug, cat: 'qtask', visibility: 'public', linked_route: '/tasks', est: 2, title: t('[확인용] 갱신'), summary: t('요약'), body: [{ type: 'text', text_ko: body, text_en: body }] });

(async () => {
  const stateFile = path.join(os.tmpdir(), `wiki-sync-${process.pid}.json`);
  const A = 'check-sync-a'; const B = 'check-sync-b';
  const clean = () => HelpArticle.destroy({ where: { slug: [A, B] } });
  try {
    await clean();
    const cat = await HelpCategory.findOne({ where: { slug: 'qtask' } });
    const cats = { qtask: cat.id };
    const v1 = [art(A, '첫 판'), art(B, '첫 판')]; const v2 = [art(A, '둘째 판'), art(B, '둘째 판')]; const v3 = [art(A, '셋째 판'), art(B, '둘째 판')];
    for (const a of v1) await HelpArticle.create({ slug: a.slug, category_id: cat.id, visibility: 'public', is_published: false, linked_route: '/old', ...WS.contentOf(a) });
    const row = (s) => HelpArticle.findOne({ where: { slug: s } });
    const baseline = { versions: { [A]: [WS.fingerprint(await row(A))], [B]: [WS.fingerprint(await row(B))] } };
    const indexed = []; let boom = false;
    const deps = { HelpArticle, indexArticle: async (id) => { if (boom) throw new Error('시험'); indexed.push(id); }, baseline, stateFile };
    await (await row(B)).update({ title_ko: '[확인용] 사람이 고친 제목' });

    let r = await WS.syncExisting(v2, cats, { ...deps, dry: true });
    ok(r.updated.join() === A && (await row(A)).body_ko[0].text_ko === '첫 판' && !fs.existsSync(stateFile), '미리보기는 세기만 하고 쓰지 않는다');
    boom = true;
    r = await WS.syncExisting(v2, cats, deps);
    const a2 = await row(A);
    ok(r.updated.join() === A && a2.body_ko[0].text_ko === '둘째 판' && a2.linked_route === '/tasks', '옛 판 글 → 새 판 · 연결 화면도');
    ok(a2.is_published === false, '관리자가 내린 글을 되살리지 않는다');
    ok(r.humanEdited.join() === B && (await row(B)).title_ko === '[확인용] 사람이 고친 제목', '사람이 고친 글은 그대로 두고 이름을 알린다');
    boom = false;
    r = await WS.syncExisting(v2, cats, deps);
    ok(!r.updated.length && r.same === 1 && indexed.length === 1, '두 번째 실행: 바꿀 글 0 · 실패했던 색인만 다시');
    r = await WS.syncExisting(v3, cats, deps);
    ok(r.updated.join() === A && (await row(A)).body_ko[0].text_ko === '셋째 판', '다음 배포의 새 판도 이어서 들어간다(기록 파일로 알아봄)');

    const pub = path.join(__dirname, '..', '..', 'dev-frontend', 'public');
    const srcs = seed.ARTICLES.flatMap((a) => { const c = WS.contentOf(a); return [...c.body_ko, ...c.body_en].filter((b) => b.type === 'image').map((b) => b.src); });
    const lost = [...new Set(srcs)].filter((s) => !fs.existsSync(path.join(pub, s)));
    ok(srcs.length > 0 && !lost.length, `도움말 그림 ${new Set(srcs).size}장 파일 있음 ${lost.join(' ')}`);
    const slugs = new Set(seed.ARTICLES.map((a) => a.slug));
    const bad = Object.entries(ARTICLE_SHOT).filter(([s, k]) => !slugs.has(s) || !SHOTS[k]);
    ok(!bad.length, `그림을 붙인 글·화면 이름이 모두 있음 ${bad.join(' ')}`);
  } finally { await clean(); fs.rmSync(stateFile, { force: true }); }
  console.log(fail ? `\n실패 ${fail}` : '\n모두 통과');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('검사 실패:', e); process.exit(1); });
