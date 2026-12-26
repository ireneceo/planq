// 새 소식이 나갔는데 도움말은 그대로인 것 찾기 (2026-12-22) — node scripts/check-wiki-freshness.js
//   AI 를 부르지 않는다. 두 가지를 본다.
//   ① 새 소식 ↔ 도움말 — docs/release-notes/*.json 의 항목마다 메뉴 이름·낱말로 관련 글을 짝짓고,
//      그 배포가 시작된 커밋(_range) 뒤로 짝지은 글이 하나도 안 바뀌었으면 목록에 올린다.
//   ② 사라진 단추 이름 — 글이 «…»·[…]·"…" 로 부르는 이름이 화면 문구(locales)에서 없어졌으면 올린다.
//      처음부터 화면 문구가 아닌 것(예문 등)은 wiki-freshness.json knownLabels 에 있다 — 새로 어긋난 것만 나온다.
//   ③ 새 소식 ↔ 홈페이지·소개자료 문구(2026-12-24) — 짝지은 메뉴의 landing.json 칸이 그 배포 뒤 하나도 안 바뀌었으면 올린다.
//      요금·그림·새 소식은 소개자료가 스스로 읽으므로 여기 대상은 «문장» 뿐이다. 확인함: --ok-landing 1.70.41#2 "이유"
//   고칠 것이 없으면: --ok 1.70.41#2 "이유"   ·   새 예문을 적었으면: --accept-labels
//   --selftest = 양성 대조(일부러 어긋나게 만들어 잡히는지)
//   exit 1 = 볼 것이 있음 · 2 = 재지 못함(초록으로 치지 않는다)
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { execFileSync } = require('child_process');

const BACK = path.join(__dirname, '..');
process.chdir(BACK);   // .env 를 찾는 자리 — 어디서 실행해도 같게
const ROOT = path.join(BACK, '..');
const SEED = path.join(BACK, 'seed-wiki-content.js');
const STATE = path.join(BACK, 'wiki-freshness.json');
const NOTES = path.join(ROOT, 'docs', 'release-notes');
const LOCALES = path.join(ROOT, 'dev-frontend', 'public', 'locales');
const git = (...a) => execFileSync('git', ['-C', ROOT, ...a], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }).toString();

// 메뉴·기능 이름 → 도움말 칸. 새 메뉴가 생기면 한 줄 더한다.
const AREAS = [
  [/q ?talk|채팅|대화방|메시지/i, 'qtalk'], [/q ?task|업무|컨펌|확인요청/i, 'qtask'], [/q ?note|회의|녹음/i, 'qnote'],
  [/q ?bill|청구|결제|세금/i, 'qbill'], [/q ?calendar|캘린더|일정|미팅/i, 'qcalendar'], [/q ?docs|문서|서명/i, 'qdocs'],
  [/q ?file|파일/i, 'qfile'], [/q ?mail|메일/i, 'qmail'], [/q ?sales?|상담|영업|고객/i, 'qsale'], [/q ?project|프로젝트/i, 'qproject'],
  [/q ?info|지식/i, 'qinfo'], [/근태|출근|퇴근|휴가|급여|휴일/, 'attendance'], [/통계|인사이트|수익성/, 'insights'], [/\bcue\b/i, 'cue'],
  [/설정|알림|요금|구독|플랜|추천/, 'settings'], [/앱|위젯|단축키|사이드바|메뉴|즐겨찾기|초대|가입/, 'getting-started'],
];
// 도움말로 쓸 일이 아닌 항목 — 고침·속도·보안, 플랫폼 관리자 화면
const SKIP = /오류|버그|수정했|바로잡|안정성|안정화|속도|성능|빨라|보안 (강화|개선)|플랫폼 관리자|관리자 화면|영상 공방|sns|도움말/i;
const STOP = new Set(['있습니다', '합니다', '됩니다', '이제', '바로', '더', '수', '및', '때', '한', '할', '개선', '추가', '화면', '기능', '사용', '사용성', '확인', '표시']);

// 도움말 칸 → 홈페이지·소개자료 문구 칸(landing.json). 소개자료 쪽을 늘리면 여기에 더한다. 빈 칸(설정 등)은 소개 문장이 없는 메뉴다.
const LANDING_AREAS = {
  qtalk: ['featuresPage.q.talk', 'detailsPage.items.guestLink', 'brochure.pages.p4', 'brochure.pages.p5'],
  qtask: ['featuresPage.q.task', 'detailsPage.items.approveDone', 'detailsPage.items.estimate', 'brochure.pages.p4'],
  qnote: ['featuresPage.q.note', 'detailsPage.items.noteAnswer', 'brochure.pages.p6'],
  qbill: ['featuresPage.q.bill', 'detailsPage.items.invoiceLink', 'detailsPage.items.installments', 'brochure.pages.p5'],
  qfile: ['featuresPage.q.file', 'detailsPage.items.dedup'],
  qdocs: ['detailsPage.items.signField', 'detailsPage.items.liveShare', 'brochure.pages.p5'],
  qmail: ['detailsPage.items.mailReplyNeeded', 'detailsPage.items.replyDraft', 'brochure.pages.p6'],
  qsale: ['detailsPage.items.oneClient', 'detailsPage.items.booking', 'brochure.pages.p5'],
  insights: ['detailsPage.items.profitHour', 'brochure.pages.p7'], attendance: ['detailsPage.items.autoAttend', 'detailsPage.items.leave', 'brochure.pages.p7'],
  cue: ['detailsPage.items.chatgpt', 'brochure.pages.p8'],
};
const pick = (o, k) => k.split('.').reduce((x, p) => (x == null ? undefined : x[p]), o);
/** 제목이 가리키는 메뉴만 본다(본문까지 보면 거의 모든 소식이 걸린다) */
function staleLanding(notes, now, ok, oldLanding) {
  const out = { stale: [], done: 0, acked: 0, skipped: 0 };
  for (const n of notes) n.items.forEach((item, i) => {
    const id = `${n.version}#${i + 1}`; const cats = AREAS.filter(([re]) => re.test(item.ko.title)).map(([, c]) => c);
    const keys = [...new Set(cats.flatMap((c) => LANDING_AREAS[c] || []))];
    if (ok[id]) { out.acked++; return; }
    if (SKIP.test(item.ko.title) || !keys.length) { out.skipped++; return; }
    const old = oldLanding(n);
    if (keys.some((k) => pick(old, k) !== undefined && JSON.stringify(pick(old, k)) !== JSON.stringify(pick(now, k)))) { out.done++; return; }   // 그때 없던 칸은 «고침» 으로 치지 않는다
    out.stale.push({ id, title: item.ko.title, keys });
  });
  return out;
}

const verNum = (v) => String(v).split('.').reduce((n, x) => n * 1000 + Number(x), 0);
const words = (s) => [...new Set(String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').filter((w) => w.length > 1 && !STOP.has(w))
  .map((w) => (/[가-힣]/.test(w) && w.length > 3 ? w.slice(0, 3) : w)))];   // 조사·어미를 떼려고 앞 3자만
const textOf = (a, l) => [a.title[l], a.summary?.[l], ...a.body.map((b) => b[`text_${l}`] || '')].join('\n');
const print = (a) => JSON.stringify([a.title, a.summary, a.body]);

function loadSeed(src) {
  // ★ 불러오기만 해도 DB 에 쓰던 옛 판이 있다 — «직접 실행할 때만» 문이 있는 판만 연다.
  if (!/if \(require\.main === module\)/.test(src) || !/module\.exports = \{ ARTICLES/.test(src)) throw new Error('불러올 수 없는 옛 시드 판');
  const m = new Module(SEED); m.filename = SEED; m.paths = Module._nodeModulePaths(BACK);
  m._compile(src, SEED);
  if (!Array.isArray(m.exports.ARTICLES)) throw new Error('ARTICLES 없음');
  return m.exports.ARTICLES;
}
const seedCache = new Map();
function seedAt(commit) {
  if (!seedCache.has(commit)) {
    // 그때 판이 불러올 수 없는 옛 형식이면(DB 에 쓰는 판) 그 뒤 처음으로 불러올 수 있는 판과 견준다 — 그 사이 고친 글은 «안 고침» 으로 더 잡힌다(닫힌 쪽)
    const later = git('log', '--reverse', '--format=%H', `${commit}..HEAD`, '--', 'dev-backend/seed-wiki-content.js').trim().split('\n').filter(Boolean);
    let got = null; let err = null;
    for (const c of [commit, ...later]) {
      try { got = loadSeed(git('show', `${c}:dev-backend/seed-wiki-content.js`)); break; } catch (e) { err = err || e; if (!/옛 시드 판/.test(e.message)) throw e; }
    }
    if (!got) throw err;
    seedCache.set(commit, new Map(got.map((a) => [a.slug, print(a)])));
  }
  return seedCache.get(commit);
}

function match(item, articles) {
  const src = `${item.ko.title} ${item.ko.body}`;
  const head = new Set(words(item.ko.title)); const all = words(src);
  const cats = new Set(AREAS.filter(([re]) => re.test(src)).map(([, c]) => c));
  return articles.map((a) => {
    const title = new Set(words(`${a.title.ko} ${a.summary?.ko || ''}`)); const body = new Set(words(textOf(a, 'ko')));
    let n = 0;
    for (const w of all) { if (title.has(w)) n += head.has(w) ? 4 : 2; else if (body.has(w)) n += head.has(w) ? 2 : 1; }
    return { slug: a.slug, score: n / Math.sqrt(10 + body.size) * (cats.has(a.cat) ? 1.5 : 1) };
  }).filter((x) => x.score > 0.8).sort((x, y) => y.score - x.score).slice(0, 4);
}

function staleItems(notes, articles, state, oldPrints) {
  const now = new Map(articles.map((a) => [a.slug, print(a)]));
  const out = { stale: [], skipped: 0, done: 0, acked: 0 };
  for (const n of notes) n.items.forEach((item, i) => {
    const id = `${n.version}#${i + 1}`;
    if (state.ok[id]) { out.acked++; return; }
    if (SKIP.test(item.ko.title)) { out.skipped++; return; }
    const hit = match(item, articles); const old = oldPrints(n);
    if (hit.some((h) => old.get(h.slug) !== now.get(h.slug))) { out.done++; return; }
    out.stale.push({ id, title: item.ko.title, hit: hit.map((h) => h.slug) });
  });
  return out;
}

const norm = (s) => s.toLowerCase().replace(/<[^>]+>|\{\{[^}]+\}\}/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
const LABEL = { ko: /\[([^\]\n]{1,40})\]|«([^»\n]{1,40})»|"([^"\n]{1,40})"|“([^”\n]{1,40})”/g, en: /\[([^\]\n]{1,45})\]|«([^»\n]{1,45})»|"([^"\n]{1,45})"|“([^”\n]{1,45})”/g };
function screenText(lang) {
  const vals = [];
  const walk = (o) => { for (const v of Object.values(o)) { if (typeof v === 'string') vals.push(norm(v)); else if (v && typeof v === 'object') walk(v); } };
  for (const f of fs.readdirSync(path.join(LOCALES, lang)).filter((x) => x.endsWith('.json') && x !== 'landing.json')) walk(JSON.parse(fs.readFileSync(path.join(LOCALES, lang, f), 'utf8')));
  if (vals.length < 5000) throw new Error(`화면 문구 ${lang} ${vals.length}개뿐`);
  return { set: new Set(vals), all: vals.join('|') };
}
function lostLabels(articles, screens) {
  const out = [];
  for (const lang of ['ko', 'en']) {
    const titles = new Set(articles.map((a) => norm(a.title[lang])));   // → "다른 글 제목"
    for (const a of articles) for (const m of textOf(a, lang).matchAll(LABEL[lang])) {
      for (const part of (m[1] || m[2] || m[3] || m[4]).split(/ [›>→] /)) {
        const n = norm(part);
        if (!n || screens[lang].set.has(n) || titles.has(n) || (n.length > 4 && screens[lang].all.includes(n))) continue;
        out.push(`${lang}:${a.slug}:${part.trim()}`);
      }
    }
  }
  return [...new Set(out)].sort();
}

function main() {
  const argv = process.argv.slice(2);
  const state = JSON.parse(fs.readFileSync(STATE, 'utf8'));
  const save = () => fs.writeFileSync(STATE, `${JSON.stringify(state, null, 1)}\n`);
  if (argv[0] === '--ok' || argv[0] === '--ok-landing') {
    if (!/^\d+\.\d+\.\d+#\d+$/.test(argv[1] || '') || !argv[2]) { console.error('쓰는 법: --ok(또는 --ok-landing) 1.70.41#2 "고칠 것이 없는 이유"'); return 2; }
    const box = argv[0] === '--ok' ? 'ok' : 'landingOk'; state[box] = { ...(state[box] || {}), [argv[1]]: argv[2] }; save(); console.log(`확인함 ${argv[1]} — ${argv[2]}`); return 0;
  }
  const articles = loadSeed(fs.readFileSync(SEED, 'utf8'));
  const screens = { ko: screenText('ko'), en: screenText('en') };
  const labels = lostLabels(articles, screens);
  if (argv[0] === '--accept-labels') { state.knownLabels = labels; save(); console.log(`화면 문구가 아닌 이름 ${labels.length}개 기록`); return 0; }

  const every = fs.readdirSync(NOTES).filter((f) => /^v[\d.]+\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(NOTES, f), 'utf8')));
  if (!every.length) throw new Error('새 소식 0개');
  const notes = every.filter((n) => verNum(n.version) > verNum(state.reviewedThrough)).sort((a, b) => verNum(a.version) - verNum(b.version));
  const startOf = (n) => (n._range ? n._range.split('..')[0] : git('log', '-1', '--format=%H', `--before=${n.date}T00:00:00Z`).trim());
  const oldPrints = (n) => seedAt(startOf(n));
  const landing = JSON.parse(fs.readFileSync(path.join(LOCALES, 'ko', 'landing.json'), 'utf8'));
  for (const k of Object.values(LANDING_AREAS).flat()) if (pick(landing, k) === undefined) throw new Error(`landing.json 에 ${k} 없음 — LANDING_AREAS 를 고친다`);
  const oldLanding = (n) => JSON.parse(git('show', `${startOf(n)}:dev-frontend/public/locales/ko/landing.json`));

  if (argv[0] === '--selftest') {
    let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); };
    const note = [{ version: '9.0.0', items: [{ ko: { title: 'Q Task 반복 업무 주기 바꾸기', body: '반복 업무의 주기를 바꿀 때 언제부터 적용할지 고릅니다.' } }, { ko: { title: 'Q Mail 오류 수정', body: '메일' } }] }];
    const same = new Map(articles.map((a) => [a.slug, print(a)]));
    let r = staleItems(note, articles, { ok: {} }, () => same);
    ok(r.stale.length === 1 && r.stale[0].hit[0] === 'recurring-tasks', `안 고친 글이 있으면 잡는다 (${r.stale[0]?.hit.join(' ')})`);
    ok(r.skipped === 1, '오류 수정 소식은 건너뛴다');
    const top = r.stale[0]?.hit[0];
    r = staleItems(note, articles, { ok: {} }, () => new Map([...same].map(([k, v]) => [k, k === top ? 'old' : v])));
    ok(r.stale.length === 0 && r.done === 1, '관련 글을 고치면 빠진다');
    const other = articles.find((a) => a.cat === 'qbill').slug;
    r = staleItems(note, articles, { ok: {} }, () => new Map([...same].map(([k, v]) => [k, k === other ? 'old' : v])));
    ok(r.stale.length === 1, '관련 없는 글을 고친 것으로는 안 빠진다');
    r = staleItems(note, articles, { ok: { '9.0.0#1': '이유' } }, () => same);
    ok(r.stale.length === 0 && r.acked === 1, '«확인함» 은 빠진다');
    const gone = norm('새 청구서'); const cut = { ...screens, ko: { set: new Set([...screens.ko.set].filter((x) => x !== gone)), all: screens.ko.all.split(gone).join('') } };
    const lost = lostLabels(articles, cut).filter((x) => !labels.includes(x));
    ok(lost.some((x) => x.endsWith(':새 청구서')), `화면에서 단추 이름이 바뀌면 잡는다 (${lost.length}건)`);
    const N = [{ version: '9.0.0', items: [{ ko: { title: 'Q Note 요약에 화자 이름 표시', body: '' } }, { ko: { title: '사이드바 메뉴 순서 바꾸기', body: '' } }] }];
    let g = staleLanding(N, landing, {}, () => landing);
    ok(g.stale.length === 1 && g.stale[0].keys.includes('brochure.pages.p6') && g.skipped === 1, '소개 문장이 그대로면 잡고, 소개 문장이 없는 메뉴는 건너뛴다');
    const was = JSON.parse(JSON.stringify(landing)); was.brochure.pages.p6.title = '옛 제목';
    ok(staleLanding(N, landing, {}, () => was).stale.length === 0, '소개자료 문장을 고치면 빠진다');
    const elsewhere = JSON.parse(JSON.stringify(landing)); elsewhere.brochure.pages.p10.title = '옛 제목';
    ok(staleLanding(N, landing, {}, () => elsewhere).stale.length === 1, '다른 쪽을 고친 것으로는 안 빠진다');
    ok(staleLanding(N, landing, { '9.0.0#1': '이유' }, () => landing).stale.length === 0, '홈페이지 «확인함» 은 빠진다');
    console.log(bad ? `\n실패 ${bad}` : '\n모두 통과'); return bad ? 1 : 0;
  }

  const r = staleItems(notes, articles, state, oldPrints);
  const known = new Set(state.knownLabels); const lost = labels.filter((x) => !known.has(x));
  console.log(`=== 새 소식 ↔ 도움말 (v${state.reviewedThrough} 다음부터) ===`);
  console.log(`새 소식 ${notes.length}개 · 글 고침 ${r.done} · 확인함 ${r.acked} · 도움말 대상 아님 ${r.skipped} · 볼 것 ${r.stale.length}`);
  for (const s of r.stale) console.log(`  ⛔ ${s.id} ${s.title}\n     볼 글: ${s.hit.join(' · ') || '(짝지을 글 없음 — 새 글이 필요한지 보기)'}`);
  console.log(`글 속 단추 이름 — 화면에 없는 새 이름 ${lost.length} (전부터 있던 예문 등 ${labels.length - lost.length})`);
  for (const l of lost) console.log(`  ⛔ ${l}`);
  const lNotes = every.filter((n) => verNum(n.version) > verNum(state.landingReviewedThrough)).sort((a, b) => verNum(a.version) - verNum(b.version));
  const g = staleLanding(lNotes, landing, state.landingOk || {}, oldLanding);
  console.log(`=== 새 소식 ↔ 홈페이지·소개자료 문장 (v${state.landingReviewedThrough} 다음부터) ===`);
  console.log(`새 소식 ${lNotes.length}개 · 문장 고침 ${g.done} · 확인함 ${g.acked} · 대상 아님 ${g.skipped} · 볼 것 ${g.stale.length}`);
  for (const x of g.stale) console.log(`  ⛔ ${x.id} ${x.title}\n     볼 문구(landing.json): ${x.keys.join(' · ')}`);
  if (g.stale.length) console.log('  조치: 소개할 만한 변화면 문장을 ko/en 같이 고친다(소개자료 PDF 는 저절로 다시 만들어진다). 아니면 --ok-landing <번호> "이유"');
  if (!r.stale.length && !lost.length && !g.stale.length) { console.log('\n✅ 볼 것 없음'); return 0; }
  console.log('\n조치: 화면을 확인해 seed-wiki-content.js 를 ko/en 같이 고친다. 고칠 것이 없으면 --ok <번호> "이유" · 새로 적은 예문이면 --accept-labels');
  return 1;
}
try { process.exit(main()); } catch (e) { console.error('재지 못함:', e.message); process.exit(2); }
