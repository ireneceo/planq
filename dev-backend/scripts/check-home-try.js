// 홈 «직접 눌러 보는 칸» 검사 — 가림 · 안 남김 · 한도 · 나가는 칸 (docs/HOME_TRY_DESIGN.md)
//   node scripts/check-home-try.js            1부 = 가짜 OpenAI(비용 0) · 2부 = 켜져 있는 개발서버에 실제 호출 2번(≈ $0.0004) + 로그·DB 훑기
//   대조군: 다른 주소에 같은 모양 글을 보내면 로그에 남는다 — 그것을 못 찾으면 «0건» 도 믿을 수 없다(빨강).
if (process.env.NODE_ENV === 'production') { console.error('개발에서만'); process.exit(2); }
const http = require('http');
const fs = require('fs');
const { spawnSync } = require('child_process');
const express = require('express');
require('dotenv').config({ quiet: true });

let bad = 0;
const ok = (name, pass, d) => { if (!pass) bad += 1; process.stdout.write(`${pass ? '✅' : '❌'} ${name}${pass ? '' : ` — ${JSON.stringify(d).slice(0, 500)}`}\n`); };
const sent = []; let mode = 'ok'; let hold = 0;
const fake = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => {
    sent.push(JSON.parse(b)); const said = sent[sent.length - 1].messages[1].content;
    if (mode === 'fail') { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { message: `bad input: ${said}`, code: 'x' } })); }
    const content = JSON.stringify({ tasks: [{ title: `${'가'.repeat(80)}`, source_excerpt: said, due_text: null, due_date: null }, { title: '[가림] 로 전화', source_excerpt: 'x', due_text: null, due_date: '2020-01-01' }] });
    return setTimeout(() => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }], usage: { prompt_tokens: 700, completion_tokens: 60 } })); }, hold);
  });
});
const post = async (base, path, body, ip, raw) => { const r = await fetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, 'X-PlanQ-Ai-Test': 'check-home-try' }, body: raw ? body : JSON.stringify(body) }); return { status: r.status, text: await r.text(), cc: r.headers.get('cache-control') }; };
const J = (r) => JSON.parse(r.text).data;

async function part1() {
  await new Promise((r) => { fake.listen(0, '127.0.0.1', r); });
  process.env.OPENAI_API_BASE = `http://127.0.0.1:${fake.address().port}`; process.env.HOME_TRY_DAILY_USD = '50';
  const logs = []; for (const k of ['log', 'warn', 'error', 'info']) console[k] = (...a) => logs.push(a.map(String).join(' '));
  const h = require('../services/homeTry'); const llm = require('../services/llm'); const budget = require('../services/aiBudget');
  const yes = ['010-1234-5678', '01012345678', '010 1234 5678', '+82 10-1234-5678', '+82-2-123-4567', '02-123-4567', '(02) 123-4567', '031.123.4567', '070-1234-5678', '1588-1234', '900101-1234567', '9001011234567', '900101 5234567', '900101-1******', 'a.b@c.co.kr', '０１０-１２３４-５６７８', '1234-5678-9012-3456', '+1 415 555 2671',
    '010·1234·5678', '010ㆍ1234ㆍ5678', '010–1234–5678', '010—1234—5678', '010/1234/5678', '010_1234_5678', '010~1234~5678', '010 - 1234 - 5678', '010)1234-5678', '010\u200b1234\u200b5678', '02·123·4567', '1588–1234', '900101/1234567', '900101·1234567', '900101 - 1234567', '080-123-4567', 'hong@회사.kr', '110-123-456789', '123-45-67890'];
  const no = ['2027-01-15까지', '1월 15일 오후 3:30', '15,000,000원', '1600x1200', '2026.12.31', '견적 12500000원', '10:30-11:30', '버전 1.70.36', '20270115', 'Pinterest spinning', '1/15~1/20', '2027/01/15 14:00', '02/15 2027', '3-4일', '2026-12-31 18:00', '시안 3-2-1', '2026.12.31~2027.01.15'];
  await h.tryText(`확인 ${yes.join(' / ')} 끝`); const m = sent[0].messages[1].content;
  ok(`가림 ${yes.length}가지가 OpenAI 로 가는 글에 없다`, !/\d{4}|@/.test(m) && m.split(h.MASK).length === yes.length + 1, m);
  await h.tryText(no.join(' | ')); ok(`날짜·금액·시각 ${no.length}가지는 그대로`, sent[1].messages[1].content === no.join(' | ').normalize('NFKC'), sent[1].messages[1].content);
  ok('store:false · 사람 식별 값 없음', sent.every((s) => s.store === false && !s.user && !s.safety_identifier && !s.prompt_cache_key), sent[0]);

  const app = express(); app.set('trust proxy', 1); app.use(express.json()); app.use('/api/home-try', require('../routes/home_try'));
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); }); const base = `http://127.0.0.1:${srv.address().port}`; const P = '/api/home-try';
  const one = await post(base, P, { text: '비밀표식원문 해 주세요' }, '203.0.113.1');
  ok('답에는 제목·마감만 · 제목 60자 · 가림 표시 없음 · 지난 날짜 버림 · no-store', !/비밀표식원문|source_excerpt|가림/.test(one.text) && J(one).tasks.length === 2 && J(one).tasks[0].title.length === 60 && J(one).tasks.every((t) => t.due_date === null && Object.keys(t).join() === 'title,due_date,due_in') && one.cc === 'no-store', one);
  const wrong = await Promise.all([{}, { text: '' }, { text: 5 }, { text: ['a'] }, { text: 'a'.repeat(501) }].map((b) => post(base, P, b, '203.0.113.2')));
  ok('이상한 본문 5가지 = 400', wrong.every((r) => r.status === 400), wrong.map((r) => r.status));

  hold = 300; const n0 = sent.length;
  const four = await Promise.all([3, 4, 5, 6].map((i) => post(base, P, { text: `동시 ${i}` }, `203.0.113.${i}`))); hold = 0;
  ok('동시 4번째는 예시(busy) · AI 호출 3', four.filter((r) => J(r).reason === 'busy').length === 1 && sent.length - n0 === 3, four.map((r) => r.text));

  const real = Date.now; let shift = 0; Date.now = () => real() + shift; const n1 = sent.length; const got = [];
  for (let i = 0; i < 4; i += 1) got.push(await post(base, P, { text: '부탁' }, '203.0.113.9'));
  ok('같은 IP 1분 4번째 = 200 예시', got[3].status === 200 && J(got[3]).reason === 'limit' && sent.length - n1 === 3, got.map((r) => r.text));
  for (let i = 0; i < 8; i += 1) { if (i % 3 === 0) shift += 61_000; got.push(await post(base, P, { text: '부탁' }, '203.0.113.9')); }
  shift += 61_000; const last = await post(base, P, { text: '부탁' }, '203.0.113.9'); Date.now = real;
  ok('같은 IP 하루 10번 뒤 = 200 예시', last.status === 200 && J(last).reason === 'limit' && sent.length - n1 <= 10, { n: sent.length - n1, t: last.text });

  const ex = require('../config/homeTry.json').examples[0].text; const n2 = sent.length;
  await Promise.all([h.tryText(ex), h.tryText(ex)]); await h.tryText(ex);
  ok('우리 예시 글은 하루 한 번만 AI 를 부른다', sent.length - n2 === 1, sent.length - n2);
  const n3 = sent.length; await h.tryText('방문자 글'); await h.tryText('방문자 글');
  ok('방문자 글은 기억하지 않는다', sent.length - n3 === 2 && h._state.cache.size === 1, [...h._state.cache.keys()].length);

  mode = 'fail'; const f = await h.tryText('ZQX실패표식 제공사 오류'); mode = 'ok';
  ok('제공사 오류 — 예시로 답하고 로그·상태에 글 없음(다시 부르지 않음)', f.example && !logs.join('\n').includes('ZQX실패표식') && !JSON.stringify(llm.getStats()).includes('ZQX실패표식') && logs.some((l) => /home_try 실패 \(400\)/.test(l)), logs.slice(-3));

  const n4 = sent.length; process.env.HOME_TRY_DAILY_USD = '0';
  const z = await h.tryText('한도 0'); process.env.HOME_TRY_DAILY_USD = '50';
  ok('하루 금액 0 = 예시 · AI 호출 0', z.reason === 'limit' && sent.length === n4, z);
  // 실제 장부 합으로 걸리는가 — 용도 이름이 어긋나면 합이 늘 0 이라 영영 안 걸린다
  const { sequelize } = require('../config/database'); await new Promise((r) => { setTimeout(r, 300); });
  const [[led]] = await sequelize.query("SELECT COALESCE(SUM(cost_usd),0) usd, SUM(calls) calls, GROUP_CONCAT(DISTINCT purpose) p FROM ai_usage_daily WHERE usage_date = UTC_DATE() AND SUBSTRING_INDEX(purpose,'@',1) = 'home_try'");
  h._state.hour.usd = -1;   // 시간 몫은 비켜 두고 장부 합만 본다
  process.env.HOME_TRY_DAILY_USD = String(Number(led.usd) + 0.05); const under = await h.overBudget();
  process.env.HOME_TRY_DAILY_USD = String(Math.max(Number(led.usd) + 0.0005, 0.001)); const over = await h.overBudget();
  ok(`장부에 home_try 로 적힌다(호출 ${led.calls} · $${led.usd})`, Number(led.calls) > 0 && Number(led.usd) > 0, led);
  ok('장부 합이 한도 아래면 열리고 닿으면 닫힌다', under === false && over === true, { under, over, led });
  h._state.hour.usd = 10; ok('시간 몫을 다 쓰면 닫힌다', (await h.overBudget()) === true); h._state.hour.usd = 0;
  process.env.HOME_TRY_DAILY_USD = '50';

  const lim = budget.limits(); budget._state.lastRefresh = Date.now(); const keep = budget._state.dbTotal; budget._state.dbTotal = lim.soft + 0.01; const n5 = sent.length;
  const soft = await h.tryText('1차 한도 넘음'); const cue = await llm.callLLM({ purpose: 'cue_reply', ctx: { platform: true }, messages: [{ role: 'system', content: 's' }, { role: 'user', content: 'u' }] }); budget._state.dbTotal = keep;
  ok('플랫폼 1차 한도 — 이 칸은 멈추고 Cue 는 돈다', soft.reason === 'limit' && !cue.fallback && sent.length - n5 === 1, { soft, cue: cue.fallback });

  process.env.NODE_ENV = 'production'; const closed = await post(base, P, { text: '부탁' }, '203.0.113.20'); process.env.NODE_ENV = 'development';
  const at = require('../config/homeTry.json').openAt; ok(`운영에서는 openAt(${at}) 전까지 404`, at && Date.parse(at) <= Date.now() ? closed.status === 200 : closed.status === 404, closed);
  srv.close(); fake.close();
}

async function part2() {
  const base = 'http://localhost:3003'; const P = '/api/home-try'; const mark = `ZQX${Date.now().toString(36)}표식`; const ctl = `CTL${Date.now().toString(36)}대조`;
  const files = ['/opt/planq/logs/dev-backend-out.log', '/opt/planq/logs/dev-backend-error.log', '/var/log/nginx/access.log', '/var/log/nginx/error.log'].filter((f) => { try { fs.accessSync(f, fs.constants.R_OK); return true; } catch { return false; } });
  const from = Object.fromEntries(files.map((f) => [f, fs.statSync(f).size])); const ip = `198.51.100.${1 + Math.floor(Math.random() * 250)}`;
  const a = await post(base, P, { text: `${mark} 배너 내일까지 바꿔 주세요` }, ip); const b = await post(base, P, { text: `${mark} ' or '1 union select 문구 고쳐 주세요` }, ip); const c = await post(base, P, `{"text": ${mark} 깨짐`, ip, true);
  ok('개발서버 실호출 — 보통 글·보안 검사에 걸리는 모양 둘 다 실제 결과', a.status === 200 && J(a).tasks?.length === 1 && J(a).tasks[0].due_in === 1 && b.status === 200 && Array.isArray(J(b).tasks), { a: a.text, b: b.text });
  ok('깨진 JSON — 400 · 답에 글 없음', c.status === 400 && !c.text.includes(mark), c);
  await post(base, '/api/contact-none', { text: `${ctl} ' or '1` }, ip);   // 대조군 — 없는 주소라 저장되지 않고 보안 검사 로그에만 남는다
  await new Promise((r) => { setTimeout(r, 1200); });
  const fresh = files.map((f) => { const n = fs.statSync(f).size; const s = Math.min(from[f], n); const buf = Buffer.alloc(n - s); const fd = fs.openSync(f, 'r'); fs.readSync(fd, buf, 0, buf.length, s); fs.closeSync(fd); return buf.toString(); }).join('\n');
  ok(`로그 ${files.length}개에 글 0건 (대조군은 잡힘)`, !fresh.includes(mark) && fresh.includes(ctl), { mark: fresh.includes(mark), ctl: fresh.includes(ctl) });
  ok('/api/health 에 글 없음', !(await (await fetch(`${base}/api/health`)).text()).includes(mark));
  // DB 전체 — 자료를 그대로 쏟아 표식을 찾는다(읽기만). 대조군: 오늘 장부의 용도 이름은 잡혀야 한다.
  const E = process.env; const r = spawnSync('bash', ['-c', 'set -o pipefail; mysqldump --single-transaction --quick --no-tablespaces --skip-extended-insert -h "$DB_HOST" -u "$DB_USER" "$DB_NAME" 2>/dev/null | grep -aoE "$PAT" | sort | uniq -c'], { env: { ...E, MYSQL_PWD: E.DB_PASSWORD, PAT: `${mark}|home_try@check-home-try` }, encoding: 'utf8', timeout: 240000, maxBuffer: 1e8 });
  ok('DB 전체에 글 0건 (대조군 = 장부 줄은 잡힘)', !r.stdout.includes(mark) && r.stdout.includes('home_try@check-home-try'), { code: r.status, out: r.stdout.slice(0, 200), err: r.stderr.slice(0, 200) });
}

(async () => { try { await part1(); if (!process.argv.includes('--fake-only')) await part2(); } catch (e) { ok('검사 오류', false, e.stack); } process.stdout.write(bad ? `\n실패 ${bad}\n` : '\n모두 통과\n'); process.exit(bad ? 1 : 0); })();
