// canary-press-shift — 누르는 순간 단추가 움직여 첫 클릭이 빗나가지 않는가 (2026-12-25)
//
//   Irene: «선택하면 단추가 움직여 첫 클릭이 빗나가는 곳이 다른 화면에도 있는지 같이 고칠 것.»
//   채팅 설정에서 멤버를 고르고 [초대] 를 누르면 셀렉트가 포커스를 잃으며 X(28px) 자리가 사라져 단추가 왼쪽으로 갔다.
//   ① 초대: 고른 뒤 한 번 눌러 요청 1번 · 누르기 전후 자리 같음 (요청은 가로채 참여자를 바꾸지 않는다)
//   ② 고른 셀렉트에 마우스를 올려도·포커스를 줘도 폭이 같다 · X 는 평소 안 보이고 올리면 보이고 누르면 지워진다
//   ③ 업무 필터(내용 폭 셀렉트) 옆 칸이 안 움직인다
//   ④ 프로젝트 업무: 빈 «업무 추가» 줄을 연 채 아래 것을 한 번 누르면 눌린다
//   ⑤ 문의 추가: 틀린 이메일을 친 채 아래 단추를 한 번 누르면 눌린다
//   대조군: 누르는 순간 28px 움직이는 가짜 단추를 심으면 «빗나감» 으로 뒤집힌다.
require('./lib/mem-slot');
const { devLogin } = require('./lib/dev-login');
const b = require('./lib/browser');
const { sequelize } = require('/opt/planq/dev-backend/config/database');

const VPS = [
  { name: '컴퓨터 1280', vp: { width: 1280, height: 900 } },
  { name: '태블릿 820', vp: { width: 820, height: 1100, isMobile: true, hasTouch: true } },
];

/** 가운데를 한 번 누른다 — 눌리기 전·누른 동안의 자리와 클릭이 갔는지 */
async function press(page, handle) {
  await handle.evaluate((e) => { const q = e.getBoundingClientRect(); if (q.top < 60 || q.bottom > innerHeight - 20) e.scrollIntoView({ block: 'center' }); window.__hit = 0; e.addEventListener('click', () => { window.__hit += 1; }, { once: true }); });
  await b.sleep(200);
  const at = () => handle.evaluate((e) => { const r = e.getBoundingClientRect(); return e.isConnected ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : null; });
  const p0 = await at();
  if (!p0) return { ok: false, hit: 0, moved: null, why: '미측정 — 단추가 화면에서 빠짐' };
  await page.mouse.move(p0[0] + p0[2] / 2, p0[1] + p0[3] / 2);
  await b.sleep(150);
  const before = await at();
  await page.mouse.down(); await b.sleep(90);
  const during = await at();
  await page.mouse.up(); await b.sleep(250);
  const hit = await page.evaluate(() => window.__hit);
  const moved = during ? Math.max(Math.abs(during[0] - before[0]), Math.abs(during[1] - before[1])) : 999;
  // 뗀 뒤 움직인 거리 — 크면 «미루지 않았다면 누르는 중에 이만큼 밀렸을 자리» 다(단추가 사라졌으면 null)
  const later = await at();
  const after = later && later[2] ? Math.max(Math.abs(later[0] - before[0]), Math.abs(later[1] - before[1])) : null;
  return { ok: hit === 1 && moved <= 1, hit, moved, after };
}
const byText = async (page, scope, re) => {
  const h = await page.evaluateHandle((s, src) => {
    const rx = new RegExp(src); const root = s ? document.querySelector(s) : document;
    return root ? [...root.querySelectorAll('button')].filter((x) => x.getBoundingClientRect().width > 0 && rx.test((x.innerText || '').trim())).pop() || null : null;
  }, scope, re.source);
  return h.asElement();
};

async function run() {
  const results = [];
  const push = (name, ok, msg) => { if (process.env.PS_LIVE) console.log(ok ? '✅' : '❌', name, msg); results.push({ name, fail: ok ? 0 : 1, details: [msg] }); };
  const [[room]] = await sequelize.query('SELECT c.id FROM conversations c JOIN conversation_participants p ON p.conversation_id=c.id AND p.user_id=15 WHERE c.business_id=6 AND c.project_id IS NOT NULL AND c.archived_at IS NULL ORDER BY (c.id=4794) DESC, c.id DESC LIMIT 1');
  const [[proj]] = await sequelize.query('SELECT p.id FROM projects p JOIN project_workstreams w ON w.project_id=p.id WHERE p.business_id=6 GROUP BY p.id ORDER BY (p.id=1695) DESC, COUNT(*) DESC LIMIT 1');
  const { browser } = await b.launch();
  try {
    for (const v of VPS) {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport(v.vp);
      if (!(await devLogin(page, 'owner', `/talk/${room.id}`))) { push(`${v.name} · 로그인`, false, '미측정'); continue; }
      // 대조군
      await page.evaluate(() => {
        const w = document.createElement('div'); w.id = '__ps'; w.style.cssText = 'position:fixed;top:200px;left:100px;z-index:2147483646;display:flex;background:#fff';
        w.innerHTML = '<input style="width:200px"><button style="width:40px;height:30px">B</button>';
        const i = w.querySelector('input'); i.onblur = () => { i.style.width = '172px'; };
        document.body.appendChild(w); i.focus();
      });
      const c = await press(page, await page.$('#__ps button'));
      await page.evaluate(() => document.getElementById('__ps').remove());
      push(`${v.name} · 대조군: 28px 움직이는 단추 = 빗나감`, !c.ok && c.moved >= 27, JSON.stringify(c));

      // ① 초대
      let posts = 0;
      await page.setRequestInterception(true);
      const icp = (r) => {
        if (r.method() === 'POST' && /\/participants/.test(r.url())) { posts += 1; r.respond({ status: 201, contentType: 'application/json', body: JSON.stringify({ success: true, data: {} }) }); return; }
        r.continue();
      };
      page.on('request', icp);
      await page.waitForSelector('[data-testid=chat-open-settings]', { visible: true }).catch(() => null);
      await (await page.$('[data-testid=chat-open-settings]')).click(); await b.sleep(1500);
      const pickFirst = async () => {
        const box = await page.evaluateHandle(() => [...document.querySelectorAll('[role=dialog] input[role=combobox]')].filter((x) => x.closest('[class*="-control"]')).map((x) => x.closest('[class*="-control"]')).find((x) => /초대|멤버 · 고객/.test(x.parentElement.parentElement.innerText)));
        const el = box.asElement(); if (!el) return null;
        await el.evaluate((e) => e.scrollIntoView({ block: 'center' }));
        await el.click(); await b.sleep(500);
        const o = await page.$('[role=option]'); if (!o) return null;
        await o.click(); await b.sleep(500);
        return el;
      };
      const sel = await pickFirst();
      if (!sel) push(`${v.name} · ① 초대`, false, '미측정 — 고를 멤버 없음');
      else {
        // ② X 모양 — 폭은 그대로, X 는 올릴 때만
        const w = () => sel.evaluate((e) => { const x = e.querySelector('[data-pq-clear]'); return { w: Math.round(e.getBoundingClientRect().width), x: !!x && getComputedStyle(x).display !== 'none' && getComputedStyle(x).visibility !== 'hidden' }; });
        await page.evaluate(() => document.activeElement && document.activeElement.blur());
        await page.mouse.move(2, 2); await b.sleep(200);
        const idle = await w(); await sel.hover(); await b.sleep(200); const hov = await w();
        push(`${v.name} · ② X 는 올릴 때만 보이고 폭은 같다`, !idle.x && hov.x && idle.w === hov.w, JSON.stringify({ idle, hov }));
        const x = await sel.$('[data-pq-clear]'); await x.click(); await b.sleep(300);
        const cleared = await sel.evaluate((e) => /멤버 · 고객 선택/.test(e.innerText));
        push(`${v.name} · ② X 를 누르면 지워진다`, cleared, `지워짐 ${cleared}`);
        await page.keyboard.press('Escape').catch(() => null); await b.sleep(200);
        if (!(await page.$('[data-pq-clear]')) && !(await page.$('[role=dialog]'))) { await (await page.$('[data-testid=chat-open-settings]')).click(); await b.sleep(1500); }
        await pickFirst();
        posts = 0;
        const r = await press(page, await byText(page, '[role=dialog]', /^초대$/));
        await b.sleep(500);
        push(`${v.name} · ① 고른 뒤 [초대] 한 번 = 요청 1번`, r.ok && posts === 1, `${JSON.stringify(r)} · 요청 ${posts}`);
      }
      page.off('request', icp); await page.setRequestInterception(false);

      // ③ 통계 업무 필터
      await page.goto(`${b.BASE}/stats/tasks`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.querySelectorAll('input[role=combobox]').length >= 3, { timeout: 20000 }).catch(() => null);
      await b.sleep(800);
      const third = await page.evaluateHandle(() => [...document.querySelectorAll('[class*="-control"]')].find((e) => /출처 전체/.test(e.innerText)) || null);
      if (!third.asElement()) push(`${v.name} · ③ 통계 필터`, false, `미측정 — ${page.url()}`);
      else {
        const box = third.asElement();
        await box.click(); await b.sleep(400);
        const o = await page.$('[role=option]'); await o.click(); await b.sleep(900);
        const wide = () => page.evaluate(() => { const e = [...document.querySelectorAll('[class*="-control"]')].find((x) => x.querySelector('[data-pq-clear]')); return e ? Math.round(e.getBoundingClientRect().width) : null; });
        const f = await wide(); await page.evaluate(() => document.activeElement.blur()); await page.mouse.move(2, 2); await b.sleep(250); const n = await wide();
        push(`${v.name} · ③ 통계 필터 — 포커스 전후 폭 같음`, f != null && f === n, `포커스 ${f} · 평소 ${n}`);
      }

      // ④ 프로젝트 업무 — 빈 추가 줄
      await page.goto(`${b.BASE}/projects/p/${proj.id}?tab=tasks`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => [...document.querySelectorAll('button')].filter((x) => x.innerText.trim() === '업무 추가' && x.getBoundingClientRect().width > 0).length >= 2, { timeout: 20000 }).catch(() => null);
      const adds = async () => {
        const h = await page.evaluateHandle(() => [...document.querySelectorAll('button')].filter((x) => x.innerText.trim() === '업무 추가' && x.getBoundingClientRect().width > 0 && !x.closest('[data-testid="panel-header"]')));
        const l = []; for (const p of (await h.getProperties()).values()) if (p.asElement()) l.push(p.asElement());
        return l;
      };
      await b.sleep(1500);
      const list = await adds();
      if (list.length < 2) push(`${v.name} · ④ 업무 추가 줄`, false, `미측정 — 단추 ${list.length}`);
      else {
        await list[list.length - 2].click(); await b.sleep(500);
        const now = await adds();   // 누른 단추는 입력줄로 바뀌었다 — 남은 것의 마지막 = 다음 그룹
        const r = await press(page, now[now.length - 1]); await b.sleep(300);
        const open = await page.evaluate(() => document.querySelectorAll('input[placeholder*="업무 제목 입력"]').length);
        push(`${v.name} · ④ 빈 추가 줄을 연 채 다음 그룹 [업무 추가] 한 번`, r.ok && open === 1, `${JSON.stringify(r)} · 열린 줄 ${open}`);
      }

      // ④-2 업무 아래 빈 추가 줄(포커스를 잃으면 사라져 아래가 한 줄 올라간다) — 컴퓨터만(⋯ 메뉴가 컴퓨터에만 있다)
      if (v.vp.width > 1024) {
        await page.goto(`${b.BASE}/projects/p/${proj.id}?tab=tasks`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('[data-testid="project-task-row-title"], [data-testid^="project-task-row"]', { timeout: 20000 }).catch(() => null);
        await b.sleep(2000);
        const opened = await page.evaluate(async () => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          for (const m of [...document.querySelectorAll('button')].filter((x) => /액션 메뉴|action menu/i.test((x.getAttribute('aria-label') || '') + (x.title || '')) || /^(⋯|⋮|…)$/.test(x.innerText.trim())).slice(0, 12)) {
            m.click(); await wait(250);
            const it = [...document.querySelectorAll('button,[role=menuitem]')].find((x) => /아래에 (업무 )?추가/.test(x.innerText));
            if (it) { it.click(); await wait(400); return !!document.querySelector('input[placeholder*="업무명 입력"]'); }
          }
          return false;
        });
        const btns = await adds();
        if (!opened || !btns.length) push(`${v.name} · ④-2 업무 아래 추가 줄`, false, `미측정 — 열림 ${opened} · 단추 ${btns.length}`);
        else { // 입력줄 바로 아래 단추 — 화면 안에 있어야 스크롤 보정에 가려지지 않는다
          const y = await page.evaluate(() => document.querySelector('input[placeholder*="업무명 입력"]').getBoundingClientRect().bottom);
          const tops = await Promise.all(btns.map((x) => x.evaluate((e) => e.getBoundingClientRect().top)));
          const i = tops.findIndex((x) => x > y);
          const r = await press(page, btns[i < 0 ? btns.length - 1 : i]); push(`${v.name} · ④-2 업무 아래 빈 추가 줄을 연 채 아래 단추 한 번`, r.ok, JSON.stringify(r)); }
      }

      // ⑤ 문의 추가 — 틀린 이메일
      await page.goto(`${b.BASE}/sale?new=1`, { waitUntil: 'domcontentloaded' }); await b.sleep(2500);
      let em = await page.$('[role=dialog] input[type=email]');
      if (!em) { const nb = await byText(page, null, /^(\+\s*)?(새 문의|문의 추가|상담 추가)/); if (nb) { await nb.click(); await b.sleep(900); } em = await page.$('[role=dialog] input[type=email]'); }
      if (!em) push(`${v.name} · ⑤ 틀린 이메일`, false, `미측정 — 이메일 칸 없음 ${page.url()}`);
      else {
        await em.click(); await page.keyboard.type('abc');
        const t = await byText(page, '[role=dialog]', /^(취소|저장|추가|등록)/);
        const cbox = await page.evaluateHandle(() => { const e = document.querySelector('[role=dialog] input[type=email]'); const all = [...document.querySelectorAll('[role=dialog] button')].filter((x) => x.getBoundingClientRect().top > e.getBoundingClientRect().bottom && x.getBoundingClientRect().height > 0 && !x.disabled); return all[0] || null; });
        const target = cbox.asElement() || t;
        const label = await target.evaluate((e) => e.innerText.trim().slice(0, 20));
        const r = await press(page, target);
        const err = await page.evaluate(() => /이메일 형식이 아니에요/.test(document.body.innerText));
        push(`${v.name} · ⑤ 틀린 이메일을 친 채 «${label}» 한 번`, r.ok, `${JSON.stringify(r)} · 오류 줄 ${err}`);
      }
      await ctx.close();
    }
  } finally { await browser.close(); }
  return results;
}
module.exports = { name: '누르는 순간 단추가 움직이지 않는다 (첫 클릭)', run };
if (require.main === module) {
  run().then((r) => {
    for (const x of r) console.log(`${x.fail ? '❌' : '✅'} ${x.name} — ${x.details.join(' ')}`);
    const f = r.filter((x) => x.fail).length;
    console.log(`\n[pressshift] ${r.length - f}/${r.length} 통과`);
    process.exit(f ? 1 : 0);
  }).catch((e) => { console.error(e); process.exit(2); });
}
