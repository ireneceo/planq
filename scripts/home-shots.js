// 한국어 홈 그림 2장 — 데모 회사(온무늬)의 실제 제품 화면 (2026-12-30 · docs/HOME_SCENE_DESIGN.md)
//   실행: node scripts/home-shots.js   (dev 전용 · 선행: seed-demo-workspace.js)
//   산출물 dev-frontend/public/screenshots/home/{team-tasks,team-tasks-m}.webp — git 에 커밋하는 정적 파일
//   «늦어진 일이 위에» 를 보이려고 데모 업무 하나의 마감을 어제로(담당은 박준호로) 옮겨 찍고 되돌린다(데모 회사 · dev DB 에서만).
process.chdir('/opt/planq/dev-backend');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const path = require('path');
const sharp = require('/opt/planq/dev-backend/node_modules/sharp');
const { launch, login, goto, sleep, BASE } = require('./e2e/lib/browser');

const OUT = path.join(__dirname, '..', 'dev-frontend', 'public', 'screenshots', 'home');
const LATE_TITLE = '경쟁사 브랜드 비교표 1장 정리';
const day = (n) => new Date(Date.now() + 9 * 3600000 + n * 86400000).toISOString().slice(0, 10);
const save = (png, name, width) => sharp(png).resize({ width }).webp({ quality: 84 }).toFile(path.join(OUT, name)).then((r) => console.log(name, `${r.width}×${r.height}`, `${Math.round(r.size / 1024)}KB`));

(async () => {
  if (!['https://dev.planq.kr', 'http://localhost:3003'].includes(BASE) || process.env.DB_NAME !== 'planq_dev_db') throw new Error('dev 에서만 찍는다');
  const { Business, Project, Task, User } = require('/opt/planq/dev-backend/models');
  const { sequelize } = require('/opt/planq/dev-backend/config/database');
  const biz = await Business.findOne({ where: { slug: 'onmuni-demo' } });
  const project = await Project.findOne({ where: { business_id: biz.id, name: '노들커머스 브랜드 리뉴얼' } });
  const late = await Task.findOne({ where: { business_id: biz.id, project_id: project.id, title: LATE_TITLE } });
  const before = { start_date: late.start_date, due_date: late.due_date, assignee_id: late.assignee_id };
  const junho = await User.findOne({ where: { email: 'dev@demo.planq.kr' } });
  const { browser, page } = await launch();
  try {
    await late.update({ start_date: day(-4), due_date: day(-1), assignee_id: junho.id }, { silent: true });
    await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 2 });
    await login(page, { email: 'capture@demo.planq.kr', password: process.env.DEMO_CAPTURE_PASSWORD });
    const quiet = () => page.evaluate(() => {
      sessionStorage.setItem('pq_push_prompt_dismiss_session', '1'); sessionStorage.setItem('pq_pwa_install_dismiss_session', '1');
    });
    const clear = () => page.evaluate(() => document.querySelectorAll('[data-testid="cloud-connect-notice"],[role="alert"],[data-toaster]').forEach((e) => e.remove()));
    await quiet();
    const shot = async (name, width, clip) => { await clear(); await save(await page.screenshot({ clip }), name, width); };
    // 목록 표의 아래 끝 — «업무 추가» 줄까지
    const bottom = () => page.evaluate(() => Math.max(...[...document.querySelectorAll('button')].filter((b) => /^\+?\s*업무 추가$/.test(b.innerText.trim())).map((b) => b.getBoundingClientRect().bottom)));
    const hideDone = () => page.evaluate(() => { const l = [...document.querySelectorAll('label')].find((x) => /완료 가리기/.test(x.innerText)); const i = l && l.querySelector('input'); if (i && !i.checked) i.click(); });
    // ① 팀 화면 — 고객사 한 곳의 업무 목록(PC · 왼쪽 메뉴는 뺀다)
    await goto(page, `/projects/p/${project.id}?tab=tasks`); await sleep(2500); await hideDone(); await sleep(800);
// 목록 표만 — 위 단추 줄까지 넣으면 첫 화면에서 늦은 일·담당자·마감이 접히는 선 아래로 내려간다
    const head = await page.evaluate(() => [...document.querySelectorAll('*')].find((e) => !e.children.length && e.textContent.trim() === '(그룹 없음)').getBoundingClientRect().top);
    await shot('team-tasks.webp', 1600, { x: 240, y: Math.round(head) - 52, width: 1180, height: Math.round(await bottom()) - Math.round(head) + 52 - 24 });
    // ② 같은 화면(폰 · 목록 표만 — 폰 폭에서 바로 읽히게)
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await goto(page, `/projects/p/${project.id}?tab=tasks`); await sleep(2500); await hideDone(); await sleep(800);
    const top = await page.evaluate(() => {
      document.querySelectorAll('button').forEach((b) => { if (getComputedStyle(b).position === 'fixed') b.style.visibility = 'hidden'; });
      const g = [...document.querySelectorAll('*')].find((e) => !e.children.length && e.textContent.trim() === '(그룹 없음)');
      return g.getBoundingClientRect().top;
    });
    await shot('team-tasks-m.webp', 780, { x: 14, y: Math.round(top) - 13, width: 362, height: Math.round(await bottom()) - Math.round(top) + 13 - 26 });
  } finally {
    await late.update(before, { silent: true });
    await browser.close(); await sequelize.close();
  }
})().catch((e) => { console.error('실패:', e.message); process.exit(1); });
