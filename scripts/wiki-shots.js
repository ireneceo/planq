// 도움말·기능 소개 화면 그림 다시 찍기 (2026-12-22 · docs/Q_WIKI_MAINTENANCE.md §7)
//
// 개발서버의 데모 워크스페이스(온무늬)를 한국어·영어로 열어 찍고, **눈에 띄게 달라진 그림만** 바꾼다.
//   도움말  dev-frontend/public/wiki-img/shot-<key>-<ko|en>.webp   (목록 dev-backend/services/wikiShots.js)
//   기능 소개 dev-frontend/public/screenshots/features/q-*.webp      (랜딩 — 종전 marketing-capture.js 를 손으로 돌리던 것)
// 실행: node scripts/wiki-shots.js [--only=talk,tasks] [--force] [--commit] [--seed]
//   --seed   데모 자료를 오늘 날짜로 다시 만들고 시작 · --commit 바뀐 그림만 커밋(다음 배포에 실림) · --force 비슷해도 바꿈
//   끝 코드 0 = 전부 찍음 · 1 = 못 찍은 화면 있음(그 그림은 옛것 그대로 둔다)
// 매일 도는 자리 = crontab → scripts/wiki-shots-daily.sh
require('./e2e/lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const sharp = require('/opt/planq/dev-backend/node_modules/sharp');
const { launch, login, goto, sleep, dismissBlockers, BASE } = require('./e2e/lib/browser');
const { checkPage } = require('../video-engine/capture/pagecheck');
const { SHOTS } = require('../dev-backend/services/wikiShots');
const { changedRatio } = require('./lib/shot-diff');

const ROOT = path.join(__dirname, '..');
const WIKI_DIR = path.join(ROOT, 'dev-frontend/public/wiki-img');
const FEAT_DIR = path.join(ROOT, 'dev-frontend/public/screenshots/features');
const FEATURE_OF = { talk: 'q-talk', tasks: 'q-task', notes: 'q-note', files: 'q-file', bills: 'q-bill' };  // 랜딩 /features·첫 화면이 쓰는 5장(한국어)
const TAKEN_FILE = path.join(ROOT, 'video-engine/out/shots-taken.json');
const VP = { width: 1440, height: 900, deviceScaleFactor: 2 };
const MAX_BYTES = 150 * 1024;
const CHANGED_RATIO = 0.02;   // 화면 넓이의 2% 넘게 달라야 바꾼다 — 날짜·시각 글자만 바뀐 날은 그대로

const arg = (n) => process.argv.includes(`--${n}`);
const only = ((process.argv.find((a) => a.startsWith('--only=')) || '').slice(7)).split(',').filter(Boolean);
const CREDS = { email: 'capture@demo.planq.kr', password: process.env.DEMO_CAPTURE_PASSWORD };

if (BASE !== 'https://dev.planq.kr') { console.error(`개발서버에서만 찍는다 (BASE=${BASE})`); process.exit(1); }
if (!CREDS.password) { console.error('dev-backend/.env DEMO_CAPTURE_PASSWORD 없음'); process.exit(1); }

async function toWebp(png) {
  let buf;
  for (let q = 88; q >= 40; q -= 8) { buf = await sharp(png).resize({ width: 1440 }).webp({ quality: q }).toBuffer(); if (buf.length <= MAX_BYTES) break; }
  return buf;
}
/** 바뀌었으면 쓰고 true */
async function put(file, buf, limit = CHANGED_RATIO) {
  const has = fs.existsSync(file);
  const r = has ? await changedRatio(fs.readFileSync(file), buf) : 1;
  if (has && !arg('force') && r <= limit) return { wrote: false, r };
  fs.writeFileSync(file, buf);
  return { wrote: true, r };
}

// 안내 띠·카드는 «이미 닫은 사용자» 상태로 — 제품 코드가 보는 저장키를 미리 심는다(marketing-capture 와 같은 방식)
const quiet = (page) => page.evaluate(() => {
  sessionStorage.clear();
  sessionStorage.setItem('pq_push_prompt_dismiss_session', '1');
  sessionStorage.setItem('pq_pwa_install_dismiss_session', '1');
  localStorage.setItem('pq_pwa_install_dismiss_until', String(Date.now() + 7 * 864e5));
  localStorage.setItem('pq_desktop_links', 'browser');
});

async function setLanguage(page, lang) {
  const ok = await page.evaluate(async (c, language) => {
    const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify(c) });
    const d = (await r.json()).data;
    const u = await fetch(`/api/users/${d.user.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${d.token}` }, body: JSON.stringify({ language }) });
    localStorage.setItem('i18nextLng', language);
    return u.ok;
  }, CREDS, lang);
  if (!ok) throw new Error(`화면 언어를 ${lang} 로 못 바꿈`);
}

// 데이터 요청이 실패한 채 찍힌 빈 화면을 버린다 — 2026-12-30 서버가 다시 켜지는 틈에 대시보드가 숫자 «—» 로 찍혀 커밋됐다.
//   끊긴 요청(화면을 옮기며 취소된 것 ERR_ABORTED)은 정상이라 세지 않는다.
function watchApi(page) {
  const bad = [];
  const api = (u) => { try { return new URL(u).pathname.startsWith('/api/') ? new URL(u).pathname : null; } catch { return null; } };
  const onRes = (r) => { const p = api(r.url()); if (p && (r.status() === 429 || r.status() >= 500)) bad.push(`${r.status()} ${p}`); };
  const onFail = (r) => { const p = api(r.url()); const why = (r.failure() || {}).errorText || ''; if (p && !/ABORTED/.test(why)) bad.push(`${why} ${p}`); };
  page.on('response', onRes); page.on('requestfailed', onFail);
  return { bad, stop() { page.off('response', onRes); page.off('requestfailed', onFail); } };
}

async function shoot(page, s) {
  const api = watchApi(page);
  try { return await shootOnce(page, s, api.bad); } finally { api.stop(); }
}

async function shootOnce(page, s, apiBad) {
  await quiet(page);
  await goto(page, s.route);
  await sleep(2200);
  await dismissBlockers(page);
  if (s.pick) {
    const ok = await page.evaluate((sel, m) => {
      const rows = [...document.querySelectorAll(sel)];
      const el = m ? rows.find((x) => (x.textContent || '').includes(m)) : rows[0];
      if (el) el.click();
      return !!el;
    }, s.pick, s.match || null);
    if (!ok) throw new Error(`열 목록이 없음(${s.pick})`);
    await sleep(2200);
  }
  await page.evaluate(() => {
    for (const sel of ['[data-testid="cloud-connect-notice"]', '[data-testid^="signup-survey"]', '[data-toaster]']) document.querySelectorAll(sel).forEach((e) => e.remove());
    window.getSelection()?.removeAllRanges(); document.activeElement?.blur?.();
  });
  await page.mouse.move(2, 899);
  await sleep(300);
  // 못 쓸 화면이면 버린다 — 다른 주소로 튕김 · 덮은 창 · 불러오는 중 · 오류
  const st = await page.evaluate(() => ({ path: location.pathname, text: document.body.innerText, modal: [...document.querySelectorAll('[aria-modal="true"]')].filter((e) => e.getBoundingClientRect().width > 0).length }));
  if (!st.path.startsWith(s.route)) throw new Error(`다른 화면이 열림(${st.path})`);
  if (st.modal) throw new Error('창이 화면을 덮음');
  if (st.text.length < 200) throw new Error('빈 화면');
  if (!st.text.includes('온무늬')) throw new Error('데모 워크스페이스가 아님');
  const bad = (await checkPage(page)).filter((i) => ['loading', 'error', 'banner'].includes(i.kind));
  if (bad.length) throw new Error(bad.map((i) => `${i.kind}: ${i.text}`).join(' / '));
  if (apiBad.length) throw new Error(`데이터 요청 실패 ${apiBad.length}건(${[...new Set(apiBad)].slice(0, 3).join(' · ')})`);
  return page.screenshot({ type: 'png' });
}

(async () => {
  if (arg('seed')) execFileSync('node', ['scripts/seed-demo-workspace.js'], { cwd: path.join(ROOT, 'dev-backend'), stdio: ['ignore', 'ignore', 'inherit'] });
  const keys = Object.keys(SHOTS).filter((k) => !only.length || only.includes(k));
  const wrote = []; const failed = []; let same = 0;
  const taken = {};   // 오늘 실제로 찍은 한국어 화면 → 지난 그림과 달라진 비율(영상 다시 만들기가 읽는다 · video-refresh.js)
  const { browser, page } = await launch();
  try {
    await page.setViewport(VP);
    await page.emulateTimezone('Asia/Seoul');
    // 위쪽 탭이 앞 화면 것까지 쌓이지 않게 — 앱이 켜지기 전에 저장된 탭 목록을 비운다(stores/tabStore.ts)
    await page.evaluateOnNewDocument(() => {
      try { for (const st of [localStorage, sessionStorage]) for (const k of Object.keys(st)) if (/^planq_(tabs|closed_tabs)_v1/.test(k) && !k.endsWith('_scoped')) st.removeItem(k); } catch { /* */ }
    });
    await login(page, CREDS);
    for (const lang of ['ko', 'en']) {
      await setLanguage(page, lang);
      for (const k of keys) {
        try {
          let png;
          try { png = await shoot(page, SHOTS[k]); } catch { await sleep(20000); png = await shoot(page, SHOTS[k]); }   // 한 번은 다시(늦게 뜬 화면 · 서버가 다시 켜지는 중)
          const buf = await toWebp(png);
          const targets = [path.join(WIKI_DIR, `shot-${k}-${lang}.webp`)];
          if (lang === 'ko' && FEATURE_OF[k]) targets.push(path.join(FEAT_DIR, `${FEATURE_OF[k]}.webp`));
          for (const f of targets) {
            const r = await put(f, buf, SHOTS[k].noise);
            if (r.wrote) wrote.push(path.relative(ROOT, f)); else same += 1;
            if (lang === 'ko' && f === targets[0]) taken[k] = +r.r.toFixed(4);
            console.log(`  ${r.wrote ? '바꿈' : '그대로'} ${path.basename(f)} 달라진 넓이 ${(r.r * 100).toFixed(1)}%`);
          }
        } catch (e) { failed.push(`${k}-${lang}`); console.log(`  ❌ ${k}-${lang}: ${e.message}`); }
      }
    }
  } finally {
    await setLanguage(page, 'ko').catch((e) => console.error('데모 계정 언어 되돌리기 실패:', e.message));
    await browser.close();
  }
  // 손으로 몇 장만 찍은 것도 그날 찍은 것이다 — 같은 날이면 합친다
  try {
    let prev = {}; try { const j = JSON.parse(fs.readFileSync(TAKEN_FILE, 'utf8')); if (j.date === new Date().toISOString().slice(0, 10)) prev = j.shots; } catch { /* 처음 */ }
    fs.writeFileSync(TAKEN_FILE, JSON.stringify({ date: new Date().toISOString().slice(0, 10), shots: { ...prev, ...taken } }));
  } catch (e) { console.error('찍은 목록 못 적음:', e.message); }
  if (arg('commit')) {
    // 지난번에 커밋이 실패해 남은 그림도 같이 — 안 그러면 다음 날 «그대로» 로 보여 영영 안 실린다(Fable 비차단 3)
    const left = execFileSync('git', ['status', '--porcelain', '--', 'dev-frontend/public/wiki-img', 'dev-frontend/public/screenshots/features'], { cwd: ROOT }).toString()
      .split('\n').filter((l) => /^( M|\?\?|M |A |AM|MM) .*\/(shot-[a-z0-9-]+|q-[a-z]+)\.webp$/.test(l)).map((l) => l.slice(3));
    for (const f of left) if (!wrote.includes(f)) wrote.push(f);
  }
  if (arg('commit') && wrote.length) {
    // 바뀐 그림 경로만 커밋 — 같은 폴더의 다른 방이 올려 둔 것은 건드리지 않는다
    const git = (...a) => execFileSync('git', a, { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();
    git('add', '--', ...wrote);
    git('commit', '-m', `chore(도움말 그림): 화면이 바뀐 그림 ${wrote.length}장 자동으로 다시 찍음`, '--', ...wrote);
    console.log(`커밋 ${git('rev-parse', '--short', 'HEAD')}`);
  }
  console.log(`끝 — 바꿈 ${wrote.length} · 그대로 ${same} · 못 찍음 ${failed.length}${failed.length ? ` (${failed.join(' ')})` : ''}`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('실패:', e.message); process.exit(1); });
