#!/usr/bin/env node
// 카나리 — 프로젝트 «타임라인» 위쪽 달 이름이 겹치지 않는다 (2026-12-29 · AI 테스트 방 ca9ccae3 발견)
//   폭 390·820·1280·1920 과 창 폭을 바꾼 뒤: 이웃 이름 사이 ≥ 4px · 이름 1개 이상 · 막대 수 = 세로선 수(첫 줄) · 막대와 세로선 x 일치 · 이름이 카드 밖으로 안 나감
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
require('./lib/mem-slot');
const crypto = require('crypto');
const path = require('path');
const b = require('./lib/browser');
const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const SHOTS = process.env.SHOT_DIR || null;
const b64u = (x) => Buffer.from(x).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function devCode(as, next) {
  const p = b64u(JSON.stringify({ as, scope: { ws: 6 }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
function probe() {
  const labels = [...document.querySelectorAll('div')].filter((d) => !d.children.length && /^\d{4}\.\d{2}$/.test(d.textContent.trim()));
  if (!labels.length) return { labels: [] };
  const scale = labels[0].parentElement.parentElement; const card = scale.parentElement.parentElement.getBoundingClientRect();
  const r = labels.map((l) => l.getBoundingClientRect()).sort((a, c) => a.left - c.left);
  const gaps = r.slice(1).map((x, i) => Math.round((x.left - r[i].right) * 10) / 10);
  const bars = [...scale.children].map((t) => { const q = t.firstElementChild.getBoundingClientRect(); return q.left + q.width / 2; });
  const track = scale.parentElement.nextElementSibling?.children[1];
  const lines = track ? [...track.children].filter((e) => getComputedStyle(e).width === '1px').map((e) => e.getBoundingClientRect().left) : [];
  return { labels: labels.map((l) => l.textContent.trim()), minGap: gaps.length ? Math.min(...gaps) : null, bars: bars.length, lines: lines.length, drift: Math.max(0, ...bars.map((x, i) => Math.abs(x - (lines[i] ?? 1e6)))), out: r[0].left < card.left || r[r.length - 1].right > card.right, w: Math.round(scale.getBoundingClientRect().width) };
}
async function run() {
  const results = [];
  const { browser, page } = await b.launch();
  const check = async (name) => {
    const p = await page.evaluate(probe);
    const good = p.labels.length > 0 && (p.minGap === null || p.minGap >= 4) && p.bars === p.lines && p.bars > 0 && p.drift <= 1.5 && !p.out;
    results.push({ name: `timelineticks:${name}`, fail: good ? 0 : 1, details: [JSON.stringify(p)] }); console.log(`${good ? 'PASS' : 'FAIL'} ${name} — ${JSON.stringify(p)}`);
  };
  try {
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(`${BASE}/dev-login#code=${devCode('owner', '/projects/timeline')}`, { waitUntil: 'domcontentloaded' });
    await b.sleep(4000);
    for (const vp of [{ width: 390, height: 844, isMobile: true, hasTouch: true }, { width: 820, height: 1180, isMobile: true, hasTouch: true }, { width: 1280, height: 800 }, { width: 1920, height: 1080 }]) {
      await page.setViewport(vp); await page.goto(`${BASE}/projects/timeline`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => [...document.querySelectorAll('div')].some((d) => !d.children.length && /^\d{4}\.\d{2}$/.test(d.textContent.trim())), { timeout: 20000 }).catch(() => null);
      await b.sleep(800); if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `timeline-${vp.width}.png`) });
      await check(`폭 ${vp.width}`);
    }
    await page.setViewport({ width: 1100, height: 1080 }); await b.sleep(800); await check('창을 1920 → 1100 으로 줄인 뒤');
  } catch (e) { results.push({ name: 'timelineticks:실행', fail: 1, details: [e.message] }); console.log('FAIL', e.message); } finally { await browser.close(); }
  return results;
}
module.exports = { run, name: 'canary-timeline-ticks' };
if (require.main === module) run().then((r) => process.exit(r.some((x) => x.fail) ? 1 : 0)).catch((e) => { console.error(e); process.exit(2); });
