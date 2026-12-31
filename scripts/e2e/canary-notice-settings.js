// scripts/e2e/canary-notice-settings.js — 알림 피로 2단계 화면 (2026-12-31 · docs/NOTICE_FATIGUE_DESIGN.md §2.6) — 폰·태블릿·데스크탑
//   ① 알림 설정: 새 묶음 2 · 자물쇠 칸 · 까닭 한 줄 · 가로 넘침 0 · «PlanQ 소식» 을 끄면 메뉴 숫자만 사라짐 · 일괄 끄기가 자물쇠를 안 건드림
//   ② 안내방 [알림 끄기] 를 누르면 설정의 PlanQ 팀 줄이 꺼진다(같은 스위치)  ③ 공지 창 «중요» 는 대표에게만
//   ④ 체험 띠: 7일 넘게 남으면 접힘 · 7일 이하는 접어 두었어도 펼쳐져 있다(상태 응답만 갈아 끼움)
//   ⑤ 멘션을 놓치면 알림 켜기 띠가 «놓쳤어요» 로 — 한 번 닫은 뒤의 새 멘션이면 한 번 더 · 두 번 닫았으면 안 뜸
//   시험 워크스페이스(ws 6) 대표 계정의 알림 설정을 건드리고 끝에 원래대로 되돌린다.
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const b = require('./lib/browser');
const { devLogin } = require('./lib/dev-login');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const SHOT = process.env.SHOT_DIR || '';
const WS = 6;
const WIDTHS = [{ n: 'phone', width: 375, height: 760, isMobile: true, hasTouch: true }, { n: 'tablet', width: 820, height: 1100 }, { n: 'desktop', width: 1366, height: 900 }];

// 응답만 갈아 끼우는 자리 — 화면 코드는 그대로 돈다. window.__mock = { trialDays, missed }
const mockFetch = () => {
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    const m = JSON.parse(sessionStorage.getItem('__mock') || '{}');
    const json = (d) => new Response(JSON.stringify({ success: true, data: d }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (m.trialDays && /\/api\/plan\/\d+\/status/.test(url)) {
      return json({ plan: { code: 'basic', name: 'Basic' }, active: true, in_trial: true, in_grace: false, trial_ends_at: new Date(Date.now() + (m.trialDays - 0.5) * 864e5).toISOString(), grace_ends_at: null, subscription_status: 'trialing', exempt: false, prepay_bonus: null });
    }
    if (m.missed && /\/api\/notifications\?.*unread_only=true/.test(url)) return json([{ id: 1, event_kind: 'mention', created_at: new Date(Date.now() - 20 * 60e3).toISOString() }]);
    return real(input, init);
  };
};

async function run() {
  const results = []; let pass = 0; let fail = 0;
  const ok = (n, c, x) => { results.push({ name: n, fail: c ? 0 : 1, details: x === undefined || c ? [] : [JSON.stringify(x)] }); if (c) pass += 1; else fail += 1; console.log(`  ${c ? '✅' : '❌'} ${n}${!c && x !== undefined ? ` — ${JSON.stringify(x)}` : ''}`); };
  const [[owner]] = await sequelize.query("SELECT id FROM users WHERE email='owner@test.planq.kr'");
  const q = async (s, r) => (await sequelize.query(s, { replacements: r }))[0];
  const saved = await q('SELECT event_kind, channel, enabled FROM notification_prefs WHERE user_id=? AND business_id=?', [owner.id, WS]);
  const seen = (await q('SELECT whats_new_seen_at s FROM users WHERE id=?', [owner.id]))[0].s;
  const nudge = (await q('SELECT nudges_off_at n FROM support_rooms WHERE user_id=? AND business_id=?', [owner.id, WS]))[0]?.n || null;   // «기능 안내» 와 한 값이라 일괄 끄기가 같이 바꾼다
  const team = (await q('SELECT team_conversation_id t FROM businesses WHERE id=?', [WS]))[0].t;
  const reset = async () => { await q('DELETE FROM notification_prefs WHERE user_id=? AND business_id=?', [owner.id, WS]); await q('UPDATE support_rooms SET nudges_off_at=? WHERE user_id=? AND business_id=?', [nudge, owner.id, WS]); };
  const { browser } = await b.launch();
  try {
    await reset(); await q('UPDATE users SET whats_new_seen_at=NULL WHERE id=?', [owner.id]);
    await q("DELETE FROM user_dismissals WHERE user_id=? AND dkey='trial_band'", [owner.id]);
    for (const vp of WIDTHS) {
      if (vp !== WIDTHS[0]) await b.sleep(61e3);   // 한 폭이 분당 600 한도(429)를 넘길 만큼 화면을 연다 — 폭 사이와 폭 중간(④ 앞)에 창이 새로 열리길 기다린다
      const page = await browser.newPage(); await page.setViewport(vp);
      await page.evaluateOnNewDocument(mockFetch);
      let limited = 0; page.on('response', (r) => { if (r.status() >= 429 && /\/api\//.test(r.url())) { limited += 1; console.log(`  · ${vp.n} ${r.status()} ${r.url().replace(b.BASE, '').slice(0, 90)}`); } });
      const T = (s) => `${vp.n}: ${s}`;
      const shot = (n) => (SHOT ? page.screenshot({ path: `${SHOT}/${vp.n}-${n}.png` }) : null);
      const go = async (p, sel) => { await page.goto(b.BASE + p, { waitUntil: 'domcontentloaded' }); if (sel) await page.waitForSelector(sel, { timeout: 25000 }); await b.sleep(1200); };
      const drawn = (sel) => page.evaluate((s) => {   // 실제로 그려지고 맨 위에 있는가
        const e = document.querySelector(s); if (!e) return null; e.scrollIntoView({ block: 'center' });
        const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right), top: !!h && (h === e || e.contains(h) || h.contains(e)), vw: window.innerWidth };
      }, sel);
      const seenOk = (d) => !!d && d.w > 0 && d.h > 0 && d.top && d.left >= 0 && d.right <= d.vw;
      const click = async (sel) => { await drawn(sel); await b.sleep(150); await page.click(sel); };
      if (!(await devLogin(page, 'owner', '/dashboard'))) { ok(T('로그인'), false); await page.close(); continue; }

      // ① 설정
      await go('/business/settings/notifications', '[data-testid="notif-group-planq"]');
      for (const s of ['notif-group-workspace', 'notif-group-planq', 'notif-lock-workspace_notice-inbox', 'notif-lock-subscription-email', 'notif-lock-system-inbox', 'notif-planq_support-push', 'notif-planq_guide-inbox', 'notif-row-security', 'notif-subscription-push']) {
        const d = await drawn(`[data-testid="${s}"]`); if (!seenOk(d)) ok(T(`${s} 보임`), false, d); else pass += 1;
      }
      const st = await page.evaluate(() => ({ locks: document.querySelectorAll('[data-testid^="notif-lock-"]').length, over: document.documentElement.scrollWidth - window.innerWidth, raw: (document.body.innerText.match(/notifications\.[a-zA-Z_.]+/g) || []) }));
      ok(T('자물쇠 7칸(공지 2·계정 3·시스템 2)'), st.locks === 7, st); ok(T('가로 넘침 0 · 번역 안 된 키 0'), st.over <= 0 && !st.raw.length, st);
      await drawn('[data-testid="notif-group-planq"]'); await shot('settings');
      const badge = () => page.evaluate(() => { const e = [...document.querySelectorAll('button,a')].find((x) => /새 소식|What.s new/i.test(x.getAttribute('aria-label') || x.title || '')); return e ? (e.innerText.match(/\d+/) || [null])[0] : 'no-button'; });
      const b1 = await badge(); await click('[data-testid="notif-planq_news-inbox"]'); let b2 = await badge(); for (let i = 0; i < 16 && Number(b2) > 0; i += 1) { await b.sleep(500); b2 = await badge(); }   // 저장 → 다시 읽기까지 기다린다(최대 8초)
      ok(T('«PlanQ 소식» 끄면 메뉴 숫자 사라짐'), vp.n === 'phone' ? (b2 === null || b2 === 'no-button') : (Number(b1) > 0 && b2 === null), [b1, b2]);
      const bulkClick = async () => { const w = page.waitForResponse((x) => /prefs\/bulk/.test(x.url()), { timeout: 20000 }); await click('[data-testid="notif-bulk-inbox"]'); await w; await b.sleep(400); };   // 저장이 끝난 뒤에 — 안 기다리면 다음 줄의 원복과 겹친다
      await bulkClick(); await bulkClick();
      const bulk = await page.evaluate(() => ({ state: document.querySelector('[data-testid="notif-bulk-inbox"]').getAttribute('aria-checked'), locks: document.querySelectorAll('[data-testid^="notif-lock-"]').length, err: !document.querySelector('[data-testid="notif-group-planq"]') }));
      ok(T('일괄 끄기 뒤에도 자물쇠 그대로 · 열은 «모두 꺼짐»'), bulk.state === 'false' && bulk.locks === 7 && !bulk.err, bulk);
      ok(T('일괄 끄기가 못 끄는 칸 행을 만들지 않음'), !(await q("SELECT id FROM notification_prefs WHERE user_id=? AND business_id=? AND channel='inbox' AND event_kind IN ('workspace_notice','system','subscription')", [owner.id, WS])).length);
      await reset();

      // ② 안내방
      const conv = await page.evaluate(async (ws) => { const t = (await (await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })).json()).data.token; return (await (await fetch(`/api/support-room?business_id=${ws}`, { headers: { Authorization: `Bearer ${t}` } })).json()).data.conversation_id; }, WS);
      await go(`/talk?conv=${conv}`, '[data-testid="chat-support-notify-toggle"]');
      const d2 = await drawn('[data-testid="chat-support-notify-toggle"]'); ok(T('안내방 [알림 끄기] 보임'), seenOk(d2), d2); await shot('room');
      const savedOff = page.waitForResponse((x) => /support-room\/notify/.test(x.url()), { timeout: 20000 });   // 글자는 저장보다 먼저 바뀐다 — 저장 답을 받고 DB 를 읽는다
      await click('[data-testid="chat-support-notify-toggle"]'); ok(T('저장 응답 200'), (await savedOff).status() === 200); await b.sleep(300);
      const rows = await q("SELECT channel, enabled FROM notification_prefs WHERE user_id=? AND business_id=? AND event_kind='planq_support' ORDER BY channel", [owner.id, WS]);
      ok(T('누르면 PlanQ 팀 줄의 푸시·메일·앱 안 카드가 꺼짐'), rows.length === 3 && rows.every((r) => !r.enabled), rows);
      const lbl = await page.$eval('[data-testid="chat-support-notify-toggle"]', (e) => e.innerText.trim()); ok(T('단추가 «알림 켜기» 로'), /알림 켜기|Unmute/.test(lbl), lbl);
      await reset();

      // ③ 공지 창
      await go(`/talk?conv=${team}`, '[data-testid="team-announce-open"]'); await click('[data-testid="team-announce-open"]');
      await page.waitForSelector('[data-testid="team-announce-important"]', { timeout: 15000 }).catch(() => null); await b.sleep(400);
      const d3 = await drawn('[data-testid="team-announce-important"]'); ok(T('대표에게 «중요 공지로 보내기» 보임'), seenOk(d3), d3); await shot('announce');

      // ④ 체험 띠
      await b.sleep(61e3);
      const band = async (days) => { await page.evaluate((x) => sessionStorage.setItem('__mock', JSON.stringify({ trialDays: x })), days); await go('/dashboard', '[data-testid^="trial-banner"]'); return page.evaluate(() => ({ full: !!document.querySelector('[data-testid="trial-banner"]'), folded: !!document.querySelector('[data-testid="trial-banner-folded"]'), btn: !!document.querySelector('[data-testid="trial-banner-fold"]') })); };
      const t1 = await band(10); ok(T('10일 남음 — 펼쳐져 있고 [접기]'), t1.full && t1.btn && !t1.folded, t1); await shot('trial');
      ok(T('[접기] 눌림'), seenOk(await drawn('[data-testid="trial-banner-fold"]'))); await click('[data-testid="trial-banner-fold"]'); await b.sleep(800);
      const t2 = await band(10); ok(T('새로 열어도 접힌 한 줄'), t2.folded && !t2.full, t2); await shot('trial-folded');
      const t3 = await band(6); ok(T('6일 남으면 접어 두었어도 펼침 · 접기 단추 없음'), t3.full && !t3.btn && !t3.folded, t3);
      await band(10); await click('[data-testid="trial-banner-unfold"]'); await b.sleep(800); ok(T('[펼치기] 로 되돌림'), !!(await page.$('[data-testid="trial-banner"]')));

      // ⑤ 멘션 놓침 — 첫 세션 아님 · 기기 푸시 꺼짐(시험 브라우저는 알림이 막혀 있다)
      const prompt = async (missed, dis) => {
        await page.evaluate((m, d) => { sessionStorage.setItem('__mock', JSON.stringify({ missed: m })); sessionStorage.removeItem('pq_push_prompt_first_session'); sessionStorage.removeItem('pq_push_prompt_dismiss_session'); localStorage.setItem('pq_push_prompt_first_seen', '1'); if (d) localStorage.setItem('pq_push_prompt_dismiss', JSON.stringify(d)); else localStorage.removeItem('pq_push_prompt_dismiss'); }, missed, dis);
        await go('/tasks'); await b.sleep(1800);
        return page.evaluate(() => { const e = document.querySelector('[data-testid="push-prompt"]'); return e ? { missed: !!e.querySelector('[data-missed]'), text: e.innerText.slice(0, 60) } : null; });
      };
      const H = 3600e3; const now = Date.now();
      const p0 = await prompt(false, null);
      if (!p0) { ok(T('알림 켜기 띠(대조) — 미측정: 띠가 안 떴다'), false); } else {
        ok(T('놓친 멘션 없으면 보통 문구'), !p0.missed, p0);
        const p1 = await prompt(true, null); ok(T('멘션을 놓치면 «놓쳤어요»'), !!p1 && p1.missed, p1); await shot('missed');
        const p2 = await prompt(true, { n: 1, at: now - 5 * H }); ok(T('한 번 닫은 뒤 새로 놓치면 한 번 더'), !!p2 && p2.missed, p2);
        if (p2) { await click('[data-testid="push-prompt-close"]'); await b.sleep(300); const n = await page.evaluate(() => JSON.parse(localStorage.getItem('pq_push_prompt_dismiss')).n); ok(T('닫으면 2번째로 세고 사라짐'), n === 2 && !(await page.$('[data-testid="push-prompt"]')), n); }
        ok(T('닫기 전 일이면 14일 쉼 그대로'), (await prompt(true, { n: 1, at: now })) === null); ok(T('두 번 닫았으면 놓쳐도 안 뜸'), (await prompt(true, { n: 2, at: now - 30 * 24 * H })) === null);
      }
      if (limited) console.log(`  ⚠ ${vp.n}: 거절된 요청 ${limited}건 — 이 폭의 빨강은 제품 결함이 아니라 한도·과부하일 수 있다`);
      await page.close();
    }
  } finally {
    await browser.close().catch(() => null);
    await reset(); for (const r of saved) await q('INSERT INTO notification_prefs (user_id,business_id,event_kind,channel,enabled,created_at,updated_at) VALUES (?,?,?,?,?,NOW(),NOW())', [owner.id, WS, r.event_kind, r.channel, r.enabled]);
    await q("DELETE FROM user_dismissals WHERE user_id=? AND dkey='trial_band'", [owner.id]); await q('UPDATE users SET whats_new_seen_at=? WHERE id=?', [seen, owner.id]);
  }
  console.log(`  결과 ${pass} 통과 / ${fail} 실패`);
  return results;
}
module.exports = { name: '알림 설정 묶음·자물쇠·안내방 스위치·중요 공지·체험 띠·멘션 놓침 3폭', run };
if (require.main === module) run().then((r) => process.exit(r.some((x) => x.fail) ? 1 : 0)).catch((e) => { console.error(e); process.exit(1); });
