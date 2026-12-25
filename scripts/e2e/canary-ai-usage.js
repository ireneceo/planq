// 관리자 «AI 사용량» 맨 위(운영/개발/합계/OpenAI/차이)·개발 상세·워크스페이스 없음 — 3폭 × ko/en (2026-12-25 · docs/AI_COST_UNIFIED_DESIGN.md)
//   본문 데이터는 개발 서버 실제 응답. 운영에서만 나오는 모양은 /overview 응답 하나를 시험용으로 바꿔 본다(운영 서버는 부르지 않는다).
//   단독: node scripts/e2e/canary-ai-usage.js [--shots=폴더]
const { launch, BASE } = require('./lib/browser');
const jwt = require('/opt/planq/dev-backend/node_modules/jsonwebtoken');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const SHOTS = (process.argv.find((a) => a.startsWith('--shots=')) || '').split('=')[1];
const pair = (a, b) => ({ today: a, month: b });
const base = { server: 'production', day: '2026-12-25', month_since: '2026-12-01', production: pair(0.03, 1.25), development: pair(1.76, 15.72), total: pair(1.79, 16.97), openai_at: null };
const SHAPES = {
  off: { ...base, openai: null, diff: null, openai_connected: false, openai_projects: [], dev_sync: { last_received_at: new Date(Date.now() - 5 * 60000).toISOString(), pending_dates: 0 } },
  on: { ...base, openai: pair(2.5, 57.1), diff: pair(0.71, 40.13), openai_connected: true, openai_projects: [{ name: 'Solutions', usd: 57.1 }], dev_sync: { last_received_at: new Date(Date.now() - 3 * 3600e3).toISOString(), pending_dates: 2 } },
  never: { ...base, development: null, total: null, openai: null, diff: null, openai_connected: false, openai_projects: [], dev_sync: { last_received_at: null, pending_dates: 0 } },
};
const WANT = {
  ko: { off: ['연결 안 됨', '모름', '마지막으로 받은 시각'], on: ['Solutions', '$40.13', '1시간 넘게', '2일'], never: ['연결되지 않았어요', '연결 안 됨'], real: ['운영 금액을 알 수 없어요'] },
  en: { off: ['Not connected', 'Unknown', 'last received'], on: ['Solutions', '$40.13', 'over an hour', '2 day'], never: ['not connected yet'], real: ['known on the development server'] },
};

async function run() {
  const { User } = require('/opt/planq/dev-backend/models');
  const admin = await User.findOne({ where: { email: 'admin@test.planq.kr' } });
  const { browser } = await launch();
  const results = []; const ok = (name, c, extra = '') => results.push({ name: `${name}${c || !extra ? '' : ` — ${extra}`}`, fail: c ? 0 : 1 });
  try {
    const access = jwt.sign({ userId: admin.id, email: admin.email }, process.env.JWT_SECRET, { expiresIn: '15m' });
    await Promise.all(['ko', 'en'].map(async (lang) => {
      const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); page.setDefaultTimeout(30000);
      let shape = null; const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.evaluateOnNewDocument((l) => { try { localStorage.setItem('i18nextLng', l); localStorage.setItem('planq_language', l); } catch { /* 저장 막힘 */ } }, lang);
      await page.setRequestInterception(true);
      page.on('request', (r) => {
        const u = r.url();
        if (/\/api\/auth\/refresh/.test(u)) return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { accessToken: access, token: access, user: { ...page.__me } } }) });
        if (shape && /\/ai-usage\/overview/.test(u)) return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: SHAPES[shape] }) });
        return r.continue();
      });
      const me = await fetch(`${BASE}/api/auth/me`, { headers: { Authorization: `Bearer ${access}` } }).then((r) => r.json());
      page.__me = { ...(me.data.user || me.data), language: lang };
      for (const [vw, vh] of [[375, 740], [820, 1100], [1440, 900]]) {
        await page.setViewport({ width: vw, height: vh, isMobile: vw < 500, hasTouch: vw < 500 });
        for (const s of vw === 1440 ? ['off', 'on', 'never', null] : ['on', null]) {
          shape = s; const tag = `${lang} ${vw} ${s || 'real'}`;
          await page.goto(`${BASE}/admin/ai-usage`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('[data-testid=aiu-ov-development]');
          await page.waitForSelector('[data-testid=aiu-workspaces]');
          await new Promise((r) => { setTimeout(r, 400); });
          const text = await page.$eval('[data-testid=aiu-overview]', (e) => e.innerText);
          const miss = WANT[lang][s || 'real'].filter((w) => !text.includes(w));
          ok(`${tag}: 문구`, miss.length === 0, `없음 ${miss.join(',')}`);
          ok(`${tag}: 번역 키 노출 0`, !/aiUsage\./.test(await page.$eval('body', (e) => e.innerText)));
          await page.click('[data-testid=aiu-ov-development]');
          await page.waitForSelector('[data-testid^="aiu-dev-20"]');
          await page.click('[data-testid^="aiu-dev-20"]');
          const nows = await page.$('[data-testid=aiu-nows-unresolved]'); if (nows) await nows.click();
          await new Promise((r) => { setTimeout(r, 250); });
          const m = await page.evaluate(() => {
            const de = document.documentElement; const bad = [];
            for (const id of ['aiu-overview', 'aiu-dev', 'aiu-nows', 'aiu-workspaces']) {
              const el = document.querySelector(`[data-testid=${id}]`); if (!el) { bad.push(`${id} 없음`); continue; }
              const box = el.getBoundingClientRect();
              for (const c of el.querySelectorAll('span')) {
                const r = c.getBoundingClientRect(); if (!r.width) continue;
                if (r.right > box.right + 1 || r.left < box.left - 1) bad.push(`${id} 넘침: ${c.textContent.slice(0, 30)}`);
              }
              // 금액이 이웃 글자와 겹치지 않는가 — 같은 줄 자식끼리
              for (const row of el.querySelectorAll('button, div')) {
                const k = [...row.children].filter((x) => getComputedStyle(row).display === 'grid' && x.getBoundingClientRect().width);
                for (let i = 1; i < k.length; i += 1) if (k[i].getBoundingClientRect().left < k[i - 1].getBoundingClientRect().right - 1 && Math.abs(k[i].getBoundingClientRect().top - k[i - 1].getBoundingClientRect().top) < 8) bad.push(`${id} 겹침: ${k[i].textContent.slice(0, 20)}`);
              }
            }
            return { over: de.scrollWidth - de.clientWidth, bad: [...new Set(bad)].slice(0, 4), test: /@/.test(document.querySelector('[data-testid=aiu-dev]').innerText), h: document.querySelector('[data-testid=aiu-overview]').getBoundingClientRect().height };
          });
          ok(`${tag}: 가로 넘침·겹침 0`, m.over <= 0 && m.bad.length === 0, `${m.over} ${m.bad.join(' | ')}`);
          ok(`${tag}: 시험 이름은 용도와 나눠 보임`, !m.test && m.h > 200);
          if (SHOTS) { await page.evaluate(() => document.querySelector('[data-testid=aiu-overview]').scrollIntoView()); await page.screenshot({ path: `${SHOTS}/${lang}-${vw}-${s || 'real'}.png` }); }
        }
      }
      ok(`${lang}: 화면 오류 0`, errors.length === 0, errors[0]);
      await ctx.close();
    }));
  } finally { await browser.close(); }
  return results;
}

module.exports = { name: 'AI 사용량 — 운영·개발 한 화면', run };
if (require.main === module) run().then((rs) => { rs.forEach((r) => console.log(`${r.fail ? '❌' : '✅'} ${r.name}`)); const f = rs.filter((r) => r.fail).length; console.log(`통과 ${rs.length - f} · 실패 ${f}`); process.exit(f ? 1 : 0); }).catch((e) => { console.error(e); process.exit(2); });
