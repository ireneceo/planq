#!/usr/bin/env node
// canary-qtalk-cue — 고객 대화방 «Cue 답변» 4택 · 밴드2 «Cue 꺼짐» 칩 (2026-12-09 · Fable 설계 «Cue 답변 설정»)
//   Irene: «채팅에서 Cue가 대답하고 안하고 설정하는 거 원래 있었는데 안보여 … 답변을 확실히 할지 말지 제대로 좀 선택하게»
//
// 재는 것(폰 390 · 태블릿 820 · 데스크탑 1440, 대표):
//   ① 채팅 설정에 «Cue 답변» 절이 그려지고(elementFromPoint) 4택이 다 보인다 · «따름» 이 골라져 있다 · 가로 넘침 0
//   ② «답하지 않음» 을 누르면 PUT …/cue 정확히 1건 · DB cue_enabled=0
//   ③ 창을 닫으면 밴드2 에 «Cue 꺼짐» 칩이 그려진다
//   ③ 칩을 누르면 스위치 — 한 번 눌러 켬(따름) · 칩 «Cue 켜짐» (2026-12-15)
//   ④ «바로 답변» 을 누르면 DB cue_enabled=1 · cue_reply_mode=auto · 칩 «켜짐 · 바로 답변» 이 남는다
//   ⑤ 멤버(참여자) — 절이 보이고 고를 수 있다 · ⑥ 고객 — 설정 문·절·칩 모두 없음
//   양성 대조군: 절을 숨기면 «그려짐» 판정이 뒤집힌다(폰 1회).
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
require('./lib/mem-slot');
const crypto = require('crypto');
const b = require('./lib/browser');
const { sequelize } = require('/opt/planq/dev-backend/config/database');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const BIZ = 6, OWNER = 15, M1 = 16, CLIENT_USER = 18, CLIENT_ID = 1, CUE = 19;
const b64u = (x) => Buffer.from(x).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function devCode(as, next = '/') {
  const p = b64u(JSON.stringify({ as, scope: { ws: BIZ }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
const q = (s, r) => sequelize.query(s, { replacements: r }).then(([x]) => x);
const PAINTED = (sel) => {
  const el = document.querySelector(sel);
  if (!el) return { ok: false, why: 'none' };
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
  return { ok: r.width > 0 && r.height > 0 && !!hit && (el === hit || el.contains(hit))   /* 엄격 — 덮는 조상이 잡혀도 통과로 세지 않는다(대조군이 그걸로 거짓 초록이었다) */, w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth };
};

async function seed() {
  const cust = await q(`INSERT INTO conversations (business_id, client_id, title, channel_type, status, cue_enabled, auto_extract_enabled, created_at, updated_at)
    VALUES (?, ?, '[확인용] Cue 답변 설정 화면', 'customer', 'active', 1, 0, NOW(), NOW())`, [BIZ, CLIENT_ID]);
  for (const [u, role] of [[OWNER, 'owner'], [CUE, 'member'], [M1, 'member'], [CLIENT_USER, 'client']]) {
    await q("INSERT INTO conversation_participants (conversation_id, user_id, role, is_viewer, joined_at, created_at) VALUES (?, ?, ?, 0, NOW(), NOW())", [cust, u, role]);
  }
  return { cust };
}
async function cleanup(ids) {
  if (!ids) return;
  await q('DELETE FROM conversation_participants WHERE conversation_id = ?', [ids.cust]);
  await q('DELETE FROM conversations WHERE id = ?', [ids.cust]);
}
const state = async (ids) => (await q('SELECT cue_enabled e, cue_reply_mode m FROM conversations WHERE id = ?', [ids.cust]))[0];
const reset = (ids) => q('UPDATE conversations SET cue_enabled = 1, cue_reply_mode = NULL WHERE id = ?', [ids.cust]);

async function openRoom(page, as, ids) {
  await page.goto(`${BASE}/dev-login#code=${devCode(as, `/talk?conv=${ids.cust}`)}`, { waitUntil: 'domcontentloaded' });
  await b.sleep(5000);
  await b.dismissBlockers?.(page).catch(() => {});
  if (!/conv=/.test(page.url())) { await page.goto(`${BASE}/talk?conv=${ids.cust}`, { waitUntil: 'domcontentloaded' }); await b.sleep(4000); }
}
async function openSettings(page) {
  await page.waitForSelector('[data-testid="chat-open-settings"]', { timeout: 20000 }).catch(() => null);
  await page.evaluate(() => document.querySelector('[data-testid="chat-open-settings"]')?.click());
  await page.waitForSelector('[data-testid="chat-settings-cue-inherit"]', { timeout: 10000 }).catch(() => null);
  await b.sleep(500);
}
const closeSettings = (page) => page.evaluate(() => {
  const d = document.querySelector('[role="dialog"][aria-modal="true"]');
  [...(d?.querySelectorAll('button') || [])].find((x) => /^(취소|Cancel)$/.test(x.innerText.trim()))?.click();
});
const pick = (page, m) => page.evaluate((mm) => document.querySelector(`[data-testid="chat-settings-cue-${mm}"] input`)?.click(), m);

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name: `qtalkcue:${name}`, fail: ok ? 0 : 1, details: [msg] });
  let ids = null;
  try {
    ids = await seed();
    const VPS = [['phone', { width: 390, height: 844, isMobile: true, hasTouch: true }], ['tablet', { width: 820, height: 1180 }], ['desktop', { width: 1440, height: 900 }]];
    for (const [label, vp] of VPS) {
      await reset(ids);
      const { browser, page } = await b.launch({});
      try {
        await page.setViewport(vp);
        let puts = 0;
        page.on('request', (r) => { if (r.method() === 'PUT' && new RegExp(`/api/conversations/${BIZ}/${ids.cust}/cue$`).test(r.url())) puts += 1; });
        await openRoom(page, 'owner', ids);
        await openSettings(page);
        const sec = await page.evaluate(PAINTED, '[data-testid="chat-settings-cue"]');
        const opts = [];
        for (const m of ['inherit', 'auto', 'draft', 'off']) opts.push([m, (await page.evaluate(PAINTED, `[data-testid="chat-settings-cue-${m}"]`)).ok]);
        const checked = await page.evaluate(() => document.querySelector('[data-testid="chat-settings-cue"] input:checked')?.value);
        const text = await page.evaluate(() => document.querySelector('[data-testid="chat-settings-cue"]')?.innerText || '');
        push(`${label} ① «Cue 답변» 절 그려짐 · 4택 보임 · «따름» 골라짐`, sec.ok && opts.every(([, v]) => v) && checked === 'inherit', `${JSON.stringify(sec)} ${JSON.stringify(opts)} checked=${checked}`);
        push(`${label} ① 문구(지금: 바로 답변 · 답하지 않음)`, /지금: 바로 답변|now: Answer right away/.test(text) && /답하지 않음|Don't answer/.test(text), text.replace(/\n/g, ' / ').slice(0, 200));
        push(`${label} ① 가로 넘침 0`, sec.left >= 0 && sec.right <= sec.vw, `${sec.left}~${sec.right}/${sec.vw}`);
        if (label === 'phone') {
          const h = await page.addStyleTag({ content: '[data-testid="chat-settings-cue"]{visibility:hidden!important}' });
          const hidden = await page.evaluate(PAINTED, '[data-testid="chat-settings-cue"]');
          push(`${label} 대조군: 절을 숨기면 «그려짐» 판정이 뒤집힘`, !hidden.ok, JSON.stringify(hidden));
          await page.evaluate((el) => el.remove(), h);
        }

        await pick(page, 'off');
        await b.sleep(1800);
        let st = await state(ids);
        push(`${label} ② «답하지 않음» → PUT 1건 · DB 끔`, puts === 1 && Number(st.e) === 0, `puts=${puts} ${JSON.stringify(st)}`);

        await closeSettings(page);
        await page.waitForSelector('[data-testid="chat-cue-chip"]', { timeout: 6000 }).catch(() => null);
        await b.sleep(300);
        const chip = await page.evaluate(PAINTED, '[data-testid="chat-cue-chip"]');
        const chipText = await page.evaluate(() => document.querySelector('[data-testid="chat-cue-chip"]')?.innerText || '');
        push(`${label} ③ 밴드2 «Cue 꺼짐» 칩 그려짐`, chip.ok && /Cue 꺼짐|Cue off/.test(chipText), `${JSON.stringify(chip)} «${chipText}»`);
        // ③b 칩을 누르면 바로 켜고 끄는 스위치(2026-12-15 Irene «채팅에서 설정을 키고 닫고 바로 알아야 해. 쉽게.»)
        await page.evaluate(() => document.querySelector('[data-testid="chat-cue-chip"]')?.click());
        await page.waitForSelector('[data-testid="chat-cue-switch"]', { timeout: 6000 }).catch(() => null);
        const sw0 = await page.evaluate(() => document.querySelector('[data-testid="chat-cue-switch"]')?.getAttribute('aria-checked'));
        const swBox = await page.evaluate(PAINTED, '[data-testid="chat-cue-switch"]');
        await page.evaluate(() => document.querySelector('[data-testid="chat-cue-switch"]')?.click());
        await b.sleep(1800);
        st = await state(ids);
        const chipOn = await page.evaluate(() => document.querySelector('[data-testid="chat-cue-chip"]')?.innerText || '');
        push(`${label} ③ 칩 → 스위치(꺼짐) 한 번 → DB 켬·따름 · 칩 «Cue 켜짐» · PUT 2건`, sw0 === 'false' && swBox.ok && Number(st.e) === 1 && !st.m && /Cue 켜짐|Cue on/.test(chipOn) && puts === 2, `sw0=${sw0} ${JSON.stringify(swBox)} ${JSON.stringify(st)} «${chipOn}» puts=${puts}`);
        await page.keyboard.press('Escape');
        await page.mouse.click(5, 5);
        await b.sleep(400);

        await openSettings(page);
        const checked2 = await page.evaluate(() => document.querySelector('[data-testid="chat-settings-cue"] input:checked')?.value);
        await pick(page, 'auto');
        await b.sleep(1800);
        st = await state(ids);
        await closeSettings(page);
        await b.sleep(1200);
        const chipAuto = await page.evaluate(() => document.querySelector('[data-testid="chat-cue-chip"]')?.innerText || '');
        push(`${label} ④ 설정 창도 «따름» 으로 맞음 → «바로 답변» → DB auto · 칩 «켜짐 · 바로 답변» 남음 · PUT 3건`, checked2 === 'inherit' && Number(st.e) === 1 && st.m === 'auto' && /바로 답변|replies directly/.test(chipAuto) && puts === 3, `checked=${checked2} ${JSON.stringify(st)} «${chipAuto}» puts=${puts}`);
      } catch (e) { push(`${label} 실행`, false, e.message); } finally { await browser.close().catch(() => {}); }
    }
    // ⑤ 멤버
    await reset(ids);
    {
      const { browser, page } = await b.launch({});
      try {
        await page.setViewport({ width: 1440, height: 900 });
        await openRoom(page, 'member', ids);
        await openSettings(page);
        const sec = await page.evaluate(PAINTED, '[data-testid="chat-settings-cue"]');
        await pick(page, 'draft');
        await b.sleep(1800);
        const st = await state(ids);
        push('member ⑤ 절 보임 · «초안만» 저장', sec.ok && st.m === 'draft' && Number(st.e) === 1, `${JSON.stringify(sec)} ${JSON.stringify(st)}`);
      } catch (e) { push('member 실행', false, e.message); } finally { await browser.close().catch(() => {}); }
    }
    // ⑥ 고객 — 방을 꺼 둔 상태에서도 칩·설정 없음
    await q('UPDATE conversations SET cue_enabled = 0 WHERE id = ?', [ids.cust]);
    {
      const { browser, page } = await b.launch({});
      try {
        await page.setViewport({ width: 1440, height: 900 });
        await openRoom(page, 'client', ids);
        await page.waitForSelector('textarea, [contenteditable=true]', { timeout: 20000 }).catch(() => null);   // 고객 화면이 늦게 차면 «방 안 열림» 으로 거짓 빨강이었다(12-15)
        await b.sleep(1500);
        const seen = await page.evaluate(() => ({
          settings: !!document.querySelector('[data-testid="chat-open-settings"]'),
          sec: !!document.querySelector('[data-testid="chat-settings-cue"]'),
          chip: !!document.querySelector('[data-testid="chat-cue-chip"]'),
          inRoom: (/conv=|\/talk\/\d/.test(location.href)) && !!document.querySelector("textarea, [contenteditable=true]"), url: location.pathname + location.search,
        }));
        push('client ⑥ 설정 문·절·칩 없음(방은 열림)', seen.inRoom && !seen.settings && !seen.sec && !seen.chip, JSON.stringify(seen));
      } catch (e) { push('client 실행', false, e.message); } finally { await browser.close().catch(() => {}); }
    }
  } catch (e) {
    push('픽스처', false, e.message);
  } finally {
    await cleanup(ids).catch(() => {});
  }
  return results;
}

module.exports = { run, name: 'qtalkcue' };
if (require.main === module) {
  run().then((r) => {
    let f = 0;
    for (const x of r) { if (x.fail) f += 1; console.log(`${x.fail ? '❌' : '✅'} ${x.name} — ${x.details[0]}`); }
    console.log(`\n${r.length - f} 통과 / ${f} 실패`);
    sequelize.close().finally(() => process.exit(f ? 1 : 0));
  });
}
