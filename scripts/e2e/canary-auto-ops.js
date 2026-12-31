// canary-auto-ops — 플랫폼 관리자 «SNS 발송 > 자동 운영» 화면 (2026-12-19, docs/SNS_MARKETING_STRATEGY.md S2 · F4)
//
//   재는 것 — 폰 390 · 태블릿 820 · 데스크탑 1440 모두:
//     ① /admin/social?tab=auto — 맨 앞 탭이 «자동 운영» · 요약(«N/4 단계 켜짐»)·[모두 멈추기]·단계 카드 6장이 실제로 보인다(elementFromPoint · 가로 넘침 0)
//     ② ⑤ SNS 카드를 누르면 상세(폰 = 전면 드로어) · «다음에 나갈 것» 에 심은 게시물 · [전문 보기] 를 누르면 본문 전문이 보인다
//     ③ 리듬 스위치를 누르면 확인 창(aria-modal) → [취소] → DB 리듬 그대로 꺼짐(켜기는 확인 뒤에만)
//     ⑥ ① 계획 카드를 누르면 «주간 계획» 표에 심은 계획(다음 주 · 그 게시물)이 보인다(content_plans → supplyPlan.weeksView)
//     ⑦ SNS 상세 «스레드 장면 글» — 막힌 까닭 한 줄·8줄·원문 전문·답글 다시 달기 보임 · 영상 자리 줄 없음 · 가로 넘침 0 · 리듬 확인 창이 장면 글을 말한다
//   폰 390 에서 한 번 — 동작을 DB 로:
//     ④ [이번엔 빼기] → DB scheduled_at NULL · supply_hold skipped_by_admin
//     ⑧ 장면 글 3번 [이번엔 빼기] → DB skipped_by_admin · [보류 풀기] → 풀림
//     ⑤ [모두 멈추기] → DB 계획·리듬 꺼짐 · threads ko 준비됨 꺼짐 · 화면에 «멈춤» 시각
//   양성 대조 E2E_AO_CONTROL=1 — 단계 카드·주간 계획 표를 visibility:hidden 으로 가린 채 ①·⑥ 을 재 «보인다» 가 FAIL 로 뒤집히는지.
//   ★ 임시 platform_admin·게시물은 [확인용] — finally 에서 지운다. 자동 운영 설정·준비됨 값은 원래대로 되돌린다.
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const bcrypt = require('/opt/planq/dev-backend/node_modules/bcryptjs');
const b = require('./lib/browser');

const CONTROL = process.env.E2E_AO_CONTROL === '1';
const WIDTHS = [
  { name: '폰 390', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: '태블릿 820', width: 820, height: 1180, isMobile: true, hasTouch: true },
  { name: '데스크탑 1440', width: 1440, height: 900 },
];
const STAGES = ['plan', 'make', 'youtube', 'help', 'sns', 'report'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (sql, rep) => sequelize.query(sql, { replacements: rep });

async function visibleHit(page, sel) {
  return page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return { ok: false, why: 'none' };
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return { ok: false, why: 'size' };
    const x = Math.min(Math.max(r.left + Math.min(r.width / 2, 40), 1), window.innerWidth - 2);
    const y = Math.min(Math.max(r.top + Math.min(r.height / 2, 16), 1), window.innerHeight - 2);
    const hit = document.elementFromPoint(x, y);
    const vis = getComputedStyle(el).visibility !== 'hidden';
    return { ok: !!hit && el.contains(hit) && vis, why: hit ? hit.tagName : 'nohit' };
  }, sel);
}
async function click(page, sel) {
  await page.evaluate((s) => { const el = document.querySelector(s); if (el) { el.scrollIntoView({ block: 'center' }); el.click(); } }, sel);
}

async function run() {
  const results = [];
  const push = (n, ok, m) => results.push({ name: n, fail: ok === null ? 0 : (ok ? 0 : 1), details: [(ok === null ? '⬜ 미측정 — ' : '') + m] });
  const made = { user: null, post: null, plan: null, scene: false };
  let orig = null;
  const cred = { email: `adminauto-${Date.now()}@test.planq.kr`, password: 'AdminAuto2026!' };
  try {
    const [[ps]] = await q('SELECT id, terms_version, privacy_version, social_ready, content_supply FROM platform_settings ORDER BY id LIMIT 1');
    orig = { id: ps.id, social_ready: ps.social_ready, content_supply: ps.content_supply };
    const [id] = await q(
      `INSERT INTO users (email, password_hash, name, username, platform_role, terms_version, terms_accepted_at, privacy_version, privacy_accepted_at, created_at, updated_at)
       VALUES (?, ?, 'AdminAuto Canary', ?, 'platform_admin', ?, NOW(), ?, NOW(), NOW(), NOW())`,
      [cred.email, await bcrypt.hash(cred.password, 12), `adauto${Date.now()}`, ps.terms_version || '1.0', ps.privacy_version || '1.0']);
    made.user = id;
    // 시작 상태: 계획 켬 · 리듬 끔 · threads ko 준비됨(멈추기가 끄는지 본다)
    const cs = typeof ps.content_supply === 'string' ? JSON.parse(ps.content_supply || 'null') : ps.content_supply;
    await q('UPDATE platform_settings SET content_supply = ?, social_ready = ? WHERE id = ?', [
      JSON.stringify({ ...(cs || {}), plan: { enabled: true, weekday: 0, time: '21:00' }, cadence: { ...((cs && cs.cadence) || {}), enabled: false }, stopped: { at: null, by: null } }),
      JSON.stringify({ ...((typeof ps.social_ready === 'string' ? JSON.parse(ps.social_ready || '{}') : ps.social_ready) || {}), threads: { ko: true, en: false } }), ps.id]);
    const [[art]] = await q(`SELECT id FROM help_articles WHERE blog_published_at IS NOT NULL AND is_published = 1 AND visibility = 'public' AND (blog_category IS NULL OR blog_category <> 'how-to') ORDER BY id LIMIT 1`);
    const BODY = '[확인용] 카나리 자동 운영 본문 — 첫 줄\n\n둘째 문단은 전문 보기에서만 보인다 끝줄확인';
    const [pid] = await q(`INSERT INTO social_posts (article_id, provider, lang, angle, kind, body, status, approved_by, approved_at, scheduled_at, created_at, updated_at)
       VALUES (?, 'threads', 'ko', 991, 'text', ?, 'approved', ?, NOW(), DATE_ADD(NOW(), INTERVAL 2 DAY), NOW(), NOW())`, [art.id, BODY, id]);
    made.post = pid;
    // 다음 주 계획 한 벌 — 그 게시물을 목 10:00 자리에(이미 그 주 계획이 있으면 건드리지 않고 ⑥ 은 미측정)
    const kst = new Date(Date.now() + 9 * 3600_000);
    const back = (kst.getUTCDay() + 6) % 7;
    const mon = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() - back + 7));
    const W = mon.toISOString().slice(0, 10);
    const slotAt = new Date(mon.getTime() + 3 * 86_400_000 + 1 * 3600_000).toISOString();   // 목 10:00 KST = 01:00Z
    const [[hadPlan]] = await q('SELECT COUNT(*) n FROM content_plans WHERE week_start = ?', [W]);
    if (!Number(hadPlan.n)) {
      const [planId] = await q(`INSERT INTO content_plans (week_start, status, items, created_by_key, created_at, updated_at) VALUES (?, 'ready', ?, NULL, NOW(), NOW())`,
        [W, JSON.stringify([{ slot_at: slotAt, provider: 'threads', kind: 'text', ref: { post_id: pid }, pillar: null, hook_type: null }])]);
      made.plan = planId;
    }

    // 장면 글 8행 — 이미 있으면 건드리지 않고 ⑦·⑧ 은 미측정. 1번은 «나갔는데 링크 답글 실패» 로
    const [[had]] = await q("SELECT COUNT(*) n FROM social_posts WHERE supply_ref LIKE 'scene:%'");
    if (!Number(had.n)) {
      made.scene = true;
      await require('/opt/planq/dev-backend/services/social/socialScene').ensure();
      await q("UPDATE social_posts SET status='sent', sent_at=NOW(), reply_state='failed', reply_error='permission' WHERE supply_ref='scene:01'");
    }

    const { browser, page } = await b.launch();
    try {
      await page.setViewport({ width: 1440, height: 900 });
      await b.login(page, cred);
      for (const vp of WIDTHS) {
        await page.setViewport(vp);
        await b.goto(page, '/admin/social?tab=auto');
        await page.waitForSelector('[data-testid="auto-panel"]', { timeout: 15000 }).catch(() => null);
        await sleep(400);
        if (CONTROL) await page.addStyleTag({ content: '[data-testid^="auto-stage-"]{visibility:hidden !important} [data-testid="auto-plan-weeks"]{visibility:hidden !important}' });
        const tabFirst = await page.evaluate(() => {
          const t = document.querySelector('[data-testid="social-tab-auto"]');
          return !!t && t.parentElement && t.parentElement.firstElementChild === t && t.getAttribute('aria-selected') !== 'false';
        });
        const summary = await visibleHit(page, '[data-testid="auto-summary"]');
        const stop = await visibleHit(page, '[data-testid="auto-stop-all"]');
        const cards = [];
        for (const k of STAGES) cards.push([k, (await visibleHit(page, `[data-testid="auto-stage-${k}"]`)).ok]);
        const sumText = await page.$eval('[data-testid="auto-summary"]', (e) => e.textContent).catch(() => '');
        const overflowX = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        const okA = tabFirst && summary.ok && stop.ok && cards.every(([, v]) => v) && /\d\s*\/\s*4|4\D+\d/.test(sumText) && overflowX <= 1;
        push(`① ${vp.name} 자동 운영 탭 맨 앞 · 요약·[모두 멈추기]·단계 카드 6장 보임 · 가로 넘침 0${CONTROL ? ' [양성 대조: 가린 카드 → FAIL 이어야 함]' : ''}`,
          okA, JSON.stringify({ tabFirst, summary: summary.ok, stop: stop.ok, cards, sumText, overflowX }));

        if (made.plan) {
          await click(page, '[data-testid="auto-stage-open-plan"]');
          await page.waitForSelector(`[data-testid="auto-plan-item-post-${pid}"]`, { timeout: 8000 }).catch(() => null);
          await sleep(700);
          const pr = await visibleHit(page, `[data-testid="auto-plan-item-post-${pid}"]`);
          const ptxt = await page.$eval(`[data-testid="auto-plan-item-post-${pid}"]`, (e) => e.textContent).catch(() => '');
          push(`⑥ ${vp.name} ① 계획 상세 · 주간 계획 표에 심은 계획(그 게시물 첫 줄·Threads) 보임${CONTROL ? ' [양성 대조: 가린 표 → FAIL 이어야 함]' : ''}`, pr.ok && ptxt.includes('카나리 자동 운영 본문') && /Threads/i.test(ptxt), JSON.stringify({ hit: pr, text: ptxt.slice(0, 80) }));
          if (vp.width <= 640) { await page.keyboard.press('Escape').catch(() => null); await sleep(500); }
        } else push(`⑥ ${vp.name} 주간 계획 표`, null, '다음 주 계획이 이미 있어 심지 않음');
        if (CONTROL) continue;

        await click(page, '[data-testid="auto-stage-open-sns"]');
        await page.waitForSelector('[data-testid="auto-detail"]', { timeout: 8000 }).catch(() => null);
        await page.waitForSelector(`[data-testid="auto-upcoming-${pid}"]`, { timeout: 8000 }).catch(() => null);
        await sleep(700);   // 폰 전면 드로어가 밀려 들어오는 동안 재면 그 밑을 집는다
        const det = await visibleHit(page, '[data-testid="auto-cadence-toggle"]');   // 상세 안 첫 컨트롤(긴 상세 판 자체는 화면보다 커 가운데 점이 머리 밑으로 간다)
        const row = await visibleHit(page, `[data-testid="auto-upcoming-${pid}"]`);
        await click(page, `[data-testid="auto-upcoming-open-${pid}"]`);
        await page.waitForSelector(`[data-testid="auto-upcoming-body-${pid}"]`, { timeout: 5000 }).catch(() => null);
        const full = await page.$eval(`[data-testid="auto-upcoming-body-${pid}"]`, (e) => e.textContent).catch(() => '');
        const fullHit = await visibleHit(page, `[data-testid="auto-upcoming-body-${pid}"]`);
        push(`② ${vp.name} SNS 상세 · 다음에 나갈 것에 심은 게시물 · [전문 보기] → 본문 전문 보임`, det.ok && row.ok && full.includes('끝줄확인') && fullHit.ok,
          JSON.stringify({ detail: det, row: row.ok, full: full.slice(-20), fullHit: fullHit.ok }));

        if (made.scene) {
          const block = await visibleHit(page, '[data-testid="auto-scene-blocked"]');
          const rows = [];
          for (let n = 1; n <= 8; n += 1) rows.push((await visibleHit(page, `[data-testid="auto-scene-${n}"]`)).ok);
          await click(page, '[data-testid="auto-scene-open-2"]');
          await sleep(200);
          const st = await page.evaluate(() => {
            const el = document.querySelector('[data-testid="auto-scene"]');
            const over = [...el.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > el.getBoundingClientRect().right + 1).length;
            const raw = [...el.querySelectorAll('*')].some((x) => !x.children.length && /auto\.|social\./.test(x.textContent));
            return { over, raw, sum: document.querySelector('[data-testid="auto-scene-summary"]').textContent, two: document.querySelector('[data-testid="auto-scene-2"]').textContent, retry: !!document.querySelector('[data-testid="auto-scene-1"] [data-testid="social-result-threads"] button'), video: document.querySelectorAll('[data-testid^="auto-slot-"]').length, x: document.documentElement.scrollWidth - window.innerWidth };
          });
          const body2 = require('/opt/planq/dev-backend/config/scenePosts.json');
          const want = (Array.isArray(body2) ? body2 : body2.posts)[1];
          const [[cfg]] = await q('SELECT content_supply c FROM platform_settings WHERE id = ?', [ps.id]);
          const c = typeof cfg.c === 'string' ? JSON.parse(cfg.c) : cfg.c;
          const texts = ((c && c.cadence && c.cadence.slots) || [{ kind: 'text' }]).filter((x) => x.kind === 'text').length;
          push(`⑦ ${vp.name} 장면 글 — 막힌 까닭·8줄·전문·답글 다시 달기 · 영상 자리 줄 0 · 넘침 0`, block.ok && rows.every(Boolean) && /1\/8/.test(st.sum) && st.two.includes(want.body) && st.retry && st.video === texts && st.over === 0 && !st.raw && st.x <= 1,
            JSON.stringify({ block: block.ok, rows, ...st, two: st.two.length }));
          if (process.env.E2E_AO_SHOT) { await visibleHit(page, '[data-testid="auto-scene-summary"]'); await page.screenshot({ path: `${process.env.E2E_AO_SHOT}/scene-${vp.width}.png` }); }
          await click(page, '[data-testid="auto-scene-open-2"]');
        } else push(`⑦ ${vp.name} 장면 글`, null, '장면 글 행이 이미 있어 심지 않음');

        await click(page, '[data-testid="auto-cadence-toggle"]');
        await page.waitForSelector('[aria-modal="true"]', { timeout: 5000 }).catch(() => null);
        const dlg = await page.evaluate(() => { const d = [...document.querySelectorAll('[aria-modal="true"]')].pop(); return d ? d.textContent : ''; });
        await page.evaluate(() => {
          const d = [...document.querySelectorAll('[aria-modal="true"]')].pop();
          const btn = d && [...d.querySelectorAll('button')].find((x) => /취소|Cancel/.test(x.textContent));
          if (btn) btn.click();
        });
        await sleep(600);
        const [[c3]] = await q('SELECT JSON_EXTRACT(content_supply, "$.cadence.enabled") e FROM platform_settings WHERE id = ?', [ps.id]);
        push(`③ ${vp.name} 리듬 켜기 → 확인 창 → [취소] → DB 리듬 꺼짐 그대로`, dlg.length > 10 && (!made.scene || /장면 글 \d편|\d scene posts/.test(dlg)) && !(c3.e === true || c3.e === 'true' || c3.e === 1), JSON.stringify({ dialog: dlg.slice(0, 80), cadence: c3.e }));

        if (vp.width === 390) {
          await click(page, `[data-testid="auto-skip-${pid}"]`);
          await sleep(1200);
          const [[p4]] = await q('SELECT scheduled_at, supply_hold FROM social_posts WHERE id = ?', [pid]);
          push('④ 폰 [이번엔 빼기] → DB 자리 비움 · 보류 skipped_by_admin', p4.scheduled_at == null && p4.supply_hold === 'skipped_by_admin', JSON.stringify(p4));
          if (made.scene) {
            const hold = async () => (await q("SELECT supply_hold h FROM social_posts WHERE supply_ref='scene:03'"))[0][0].h;
            await click(page, '[data-testid="auto-scene-skip-3"]'); await sleep(1200);
            const h1 = await hold();
            await click(page, '[data-testid="auto-scene-unhold-3"]'); await sleep(1200);
            const h2 = await hold();
            push('⑧ 폰 장면 글 3번 [이번엔 빼기] → [보류 풀기] DB', h1 === 'skipped_by_admin' && h2 == null, JSON.stringify([h1, h2]));
          }
          // 다음 폭에서도 «다음에 나갈 것» 에 보이게 되돌린다
          await q('UPDATE social_posts SET scheduled_at = DATE_ADD(NOW(), INTERVAL 2 DAY), supply_hold = NULL WHERE id = ?', [pid]);
          // 상세(폰 드로어)를 닫고 [모두 멈추기]
          await page.keyboard.press('Escape').catch(() => null);
          await sleep(400);
          await click(page, '[data-testid="auto-stop-all"]');
          await page.waitForSelector('[data-testid="auto-stopped"]', { timeout: 8000 }).catch(() => null);
          const [[s5]] = await q('SELECT content_supply, social_ready FROM platform_settings WHERE id = ?', [ps.id]);
          const c5 = typeof s5.content_supply === 'string' ? JSON.parse(s5.content_supply) : s5.content_supply;
          const r5 = typeof s5.social_ready === 'string' ? JSON.parse(s5.social_ready) : s5.social_ready;
          const shown = await visibleHit(page, '[data-testid="auto-stopped"]');
          push('⑤ 폰 [모두 멈추기] → DB 계획·리듬 꺼짐 · threads ko 준비됨 꺼짐 · «멈춤» 표시', !c5.plan.enabled && !c5.cadence.enabled && !!c5.stopped.at && !(r5.threads && r5.threads.ko) && shown.ok,
            JSON.stringify({ plan: c5.plan.enabled, cadence: c5.cadence.enabled, ready: r5.threads, shown: shown.ok }));
        }
      }
    } finally { await browser.close().catch(() => null); }
  } catch (e) {
    push('카나리 실행', false, String((e && e.stack) || e).slice(0, 600));
  } finally {
    try {
      if (made.plan) await q('DELETE FROM content_plans WHERE id = ?', [made.plan]);
      if (made.scene) {
        await q("DELETE FROM social_post_logs WHERE post_id IN (SELECT id FROM social_posts WHERE supply_ref LIKE 'scene:%')");
        await q("DELETE FROM social_posts WHERE supply_ref LIKE 'scene:%'");
      }
      if (made.post) { await q('DELETE FROM social_post_logs WHERE post_id = ?', [made.post]); await q('DELETE FROM social_posts WHERE id = ?', [made.post]); }
      if (orig) await q('UPDATE platform_settings SET social_ready = ?, content_supply = ? WHERE id = ?', [
        orig.social_ready == null ? null : (typeof orig.social_ready === 'string' ? orig.social_ready : JSON.stringify(orig.social_ready)),
        orig.content_supply == null ? null : (typeof orig.content_supply === 'string' ? orig.content_supply : JSON.stringify(orig.content_supply)), orig.id]);
      if (made.user) { await q('DELETE FROM refresh_tokens WHERE user_id = ?', [made.user]); await q('DELETE FROM users WHERE id = ?', [made.user]); }
      const [[left]] = await q(`SELECT (SELECT COUNT(*) FROM social_posts WHERE body LIKE '[확인용] 카나리 자동 운영%') + (SELECT COUNT(*) FROM users WHERE email LIKE 'adminauto-%@test.planq.kr') n`);
      push(`정리 — 남은 카나리 행 0 (${Number(left.n)})`, Number(left.n) === 0, `left=${left.n}`);
    } catch (e) { push('정리', false, String(e.message)); }
  }
  return results;
}

module.exports = { run };
