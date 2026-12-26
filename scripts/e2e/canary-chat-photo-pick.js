#!/usr/bin/env node
// 카나리 — 채팅 «+» 사진 찍기·사진 고르기 (2026-12-23 · Irene «모바일에서 바로 사진찍으려는데 파일첨부 누르고 또 눌러야 해서 불편하다»)
//   ① 폰·태블릿: + › 사진 찍기 → 창(시트) 없이 카메라 입력칸이 바로 열림(accept=image/* · capture) → 칩 1개 → 보내기 → 메시지에 첨부 1개(DB)
//   ② 고르는 동안 새 버전 새로고침 막기 표식 · 취소하면 풀림 · 칩이 담겨 있는 동안에도 막음
//   ③ 폰: 사진 3장 → 고른 순서대로 3개 · «파일 첨부» 시트에는 [사진 찍기][사진·파일 고르기] 가 실제로 보임(44px)
//   ④ 데스크탑: 새 항목 없음 · «파일 첨부» 는 종전 시트 + 점선 칸(대조군)
//   ⑤ 고객: «파일 첨부» → 시트 없이 바로 파일 고르기 → 보내기까지
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
require('./lib/mem-slot');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const b = require('./lib/browser');
const { sequelize } = require('/opt/planq/dev-backend/config/database');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const API = 'http://127.0.0.1:3003';
const BIZ = 6, M1 = 16;
const SHOTS = process.env.SHOT_DIR || null;
const STAMP = Date.now().toString(36);
const b64u = (x) => Buffer.from(x).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function devCode(as, next) {
  const p = b64u(JSON.stringify({ as, scope: { ws: BIZ }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
const results = [];
const ok = (name, cond, extra = '') => { results.push({ name, fail: cond ? 0 : 1, details: [extra ? String(extra).slice(0, 300) : ''] }); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); };

// 1×1 PNG — 뒤에 다른 바이트를 붙여 내용이 서로 다르게(같은 내용이면 파일함이 하나로 합친다)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pq-photo-'));
const png = (name) => { const f = path.join(dir, name); fs.writeFileSync(f, Buffer.concat([PNG, Buffer.from(`${STAMP}-${name}-${Math.random()}`)])); return f; };

const tid = (x) => `[data-testid="${x}"]`;
const safe = (page) => page.evaluate(() => !document.querySelector('[data-editing-active="1"]'));
const sheetOpen = (page) => page.evaluate(() => [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].some((d) => /첨부|Attach/.test(d.getAttribute('aria-label') || '')));
const visible = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s); if (!el) return null;
  const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { hit: hit === el || el.contains(hit), w: Math.round(r.width), h: Math.round(r.height), inside: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, text: el.textContent.trim(), cut: el.scrollWidth > el.clientWidth + 1 };
}, sel);
async function openPlus(page) { await page.waitForSelector(tid('chat-plus')); await page.click(tid('chat-plus')); await page.waitForSelector(tid('chat-plus-file')); await b.sleep(250); }
async function choose(page, item) { const [fc] = await Promise.all([page.waitForFileChooser({ timeout: 8000 }), page.click(tid(item))]); return fc; }
async function sendAndRead(page, cid, text) {
  await page.waitForFunction((s) => { const x = document.querySelector(s); return x && !x.disabled; }, { timeout: 20000 }, tid('qtalk-send'));
  await page.type(tid('qtalk-input'), text);
  await page.click(tid('qtalk-send'));
  for (let i = 0; i < 20; i++) {
    await b.sleep(500);
    const [rows] = await sequelize.query('SELECT a.file_name FROM messages m JOIN message_attachments a ON a.message_id=m.id WHERE m.conversation_id=? AND m.content=? ORDER BY a.id', { replacements: [cid, text] });
    if (rows.length) { await b.sleep(1200); const [again] = await sequelize.query('SELECT a.file_name FROM messages m JOIN message_attachments a ON a.message_id=m.id WHERE m.conversation_id=? AND m.content=? ORDER BY a.id', { replacements: [cid, text] }); return again.map((r) => r.file_name); }
  }
  return [];
}
async function openAs(as, cid, vp) {
  const { browser, page } = await b.launch();
  await page.setViewport(vp);
  await page.goto(`${BASE}/dev-login#code=${devCode(as, `/talk?conv=${cid}`)}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(tid('chat-plus'), { timeout: 30000 }).catch(() => null);
  if (!(await page.$(tid('chat-plus')))) { await page.goto(`${BASE}/talk?conv=${cid}`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector(tid('chat-plus')); }
  await b.sleep(1500);
  return { browser, page };
}
const shot = async (page, n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${n}.png`) }); };

async function run() {
  results.length = 0;
  const lr = await (await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'owner@test.planq.kr', password: 'Test1234!' }) })).json();
  const tk = lr.data?.token || lr.data?.access_token;
  const cid = (await (await fetch(`${API}/api/conversations/${BIZ}`, { method: 'POST', headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json', 'X-Workspace-Id': String(BIZ) }, body: JSON.stringify({ title: `[확인용] 사진 바로 찍기 ${STAMP}`, participant_user_ids: [M1] }) })).json()).data.id;
  const [[cl]] = await sequelize.query("SELECT c.id FROM conversations c JOIN conversation_participants p ON p.conversation_id=c.id WHERE c.business_id=6 AND p.user_id=18 AND c.channel_type='customer' AND c.status='active' AND c.title LIKE '[확인용]%' ORDER BY c.id DESC LIMIT 1");

  const cases = [
    ['폰', 'member', cid, { width: 390, height: 844, isMobile: true, hasTouch: true }],
    ['태블릿', 'owner', cid, { width: 820, height: 1180, isMobile: true, hasTouch: true }],
    ['데스크탑', 'owner', cid, { width: 1440, height: 900 }],
    ...(cl ? [['고객 폰', 'client', cl.id, { width: 390, height: 844, isMobile: true, hasTouch: true }]] : []),
  ];
  if (!cl) ok('고객 방 있음', false, '[확인용] 고객 방을 못 찾음 — 미측정');
  for (const [label, as, conv, vp] of cases.filter((c) => !process.env.PHOTO_CASE || process.env.PHOTO_CASE.split(',').includes(c[0]))) {
    let browser, pg;
    try {
      const o = await openAs(as, conv, vp); browser = o.browser; const { page } = o; pg = page;
      const touch = label !== '데스크탑';
      const media = await page.evaluate(() => matchMedia('(hover: none) and (pointer: coarse)').matches);
      ok(`[${label}] 흉내가 맞음(터치=${touch})`, media === touch, `media=${media}`);
      await openPlus(page); await shot(page, `${label}-plus`);
      const cam = await visible(page, tid('chat-plus-camera')); const pho = await visible(page, tid('chat-plus-photos'));
      if (!touch) {
        ok(`[${label}] 새 항목 없음`, !cam && !pho);
        await page.click(tid('chat-plus-file')); await b.sleep(700); await shot(page, `${label}-sheet`);
        const drop = await page.evaluate(() => /드래그하거나|Drag files/.test(document.querySelector('[role="dialog"][aria-modal="true"]')?.innerText || ''));
        ok(`[${label}] «파일 첨부» = 종전 시트 + 점선 칸`, (await sheetOpen(page)) && drop && !(await page.$(tid('attach-camera'))));
        continue;
      }
      ok(`[${label}] 메뉴에 사진 찍기·사진 고르기가 보임`, !!cam && cam.hit && cam.inside && !!pho && pho.hit && pho.inside, JSON.stringify({ cam, pho }));
      ok(`[${label}] 고르기 전엔 새로고침 가능(대조)`, await safe(page));
      // 취소
      await choose(page, 'chat-plus-camera');
      const attr = await page.$eval(tid('device-camera-input'), (e) => ({ accept: e.accept, capture: e.getAttribute('capture'), multiple: e.multiple }));
      ok(`[${label}] 바로 카메라 칸이 열림 · 시트 없음`, attr.accept === 'image/*' && attr.capture === 'environment' && !attr.multiple && !(await sheetOpen(page)), JSON.stringify(attr));
      ok(`[${label}] 고르는 동안 새로고침 막음`, !(await safe(page)));
      await page.$eval(tid('device-camera-input'), (e) => e.dispatchEvent(new Event('cancel', { bubbles: true }))); await b.sleep(200);
      ok(`[${label}] 취소하면 풀림`, await safe(page));
      // 찍어서 보내기
      await openPlus(page);
      await (await choose(page, 'chat-plus-camera')).accept([png('image.png')]);
      await b.sleep(600); await shot(page, `${label}-chip`);
      ok(`[${label}] 칩이 담긴 동안 새로고침 막음`, !(await safe(page)));
      const one = await sendAndRead(page, conv, `[확인용] 찍은 사진 ${label} ${STAMP}`);
      ok(`[${label}] 보내기 → 첨부 1개 · 이름 photo-날짜`, one.length === 1 && /^photo-\d{8}-\d{6}\.png$/.test(one[0]), JSON.stringify(one));
      if (label === '폰') {
        await openPlus(page);
        await (await choose(page, 'chat-plus-photos')).accept([png('첫째.png'), png('둘째.png'), png('셋째.png')]);
        const three = await sendAndRead(page, conv, `[확인용] 사진 3장 ${STAMP}`);
        ok(`[${label}] 사진 3장 → 고른 순서대로`, three.join() === '첫째.png,둘째.png,셋째.png', JSON.stringify(three));
        await openPlus(page); await page.click(tid('chat-plus-file')); await b.sleep(900); await shot(page, `${label}-sheet`);
        const c2 = await visible(page, tid('attach-camera')); const p2 = await visible(page, tid('attach-pick'));
        ok(`[${label}] 시트: [사진 찍기][사진·파일 고르기] 보임 · 44px`, !!c2 && c2.hit && c2.h >= 44 && !c2.cut && !!p2 && p2.hit && p2.h >= 44 && !p2.cut, JSON.stringify({ c2, p2 }));
        const [fc] = await Promise.all([page.waitForFileChooser({ timeout: 8000 }), page.click(tid('attach-camera'))]);
        await fc.accept([png('image.png')]); await b.sleep(500);
        ok(`[${label}] 시트에서 찍어도 담김`, await page.evaluate(() => /photo-\d{8}/.test(document.querySelector('[role="dialog"][aria-modal="true"]')?.innerText || '')));
      }
      if (as === 'client') {
        await openPlus(page);
        await (await choose(page, 'chat-plus-file')).accept([png('고객파일.png')]);
        ok(`[${label}] «파일 첨부» → 시트 없이 바로`, !(await sheetOpen(page)));
        const f = await sendAndRead(page, conv, `[확인용] 고객 파일 ${STAMP}`);
        ok(`[${label}] 고객 파일 보내기 → 첨부 1개`, f.length === 1 && f[0] === '고객파일.png', JSON.stringify(f));
      }
    } catch (e) { if (pg) await shot(pg, `${label}-error`).catch(() => null); ok(`[${label}] 실행`, false, e.message); } finally { if (browser) await browser.close(); }
  }
  // 올린 시험 파일은 스스로 치운다 — ws6 은 실제 구글 계정에 연결돼 있어 남기면 회사 Drive 에 쌓인다(2026-12-26).
  const [mine] = await sequelize.query('SELECT DISTINCT a.file_id id, f.uploader_id u FROM messages m JOIN message_attachments a ON a.message_id=m.id JOIN files f ON f.id=a.file_id WHERE m.content LIKE ? AND f.business_id=? AND f.deleted_at IS NULL', { replacements: [`[확인용]%${STAMP}`, BIZ] });
  // 채팅으로 올린 것은 «나만 보기» 라 대표도 못 지운다 — 올린 사람으로 지운다
  const mj = await (await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'member1@test.planq.kr', password: 'Test1234!' }) })).json();
  const mt = mj.data?.token || mj.data?.access_token;
  let left = 0;
  for (const f of mine) { const r = await fetch(`${API}/api/files/${BIZ}/${f.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${Number(f.u) === M1 ? mt : tk}`, 'X-Workspace-Id': String(BIZ) } }); if (!r.ok) left += 1; }
  ok('올린 시험 파일 치움', mine.length > 0 && left === 0, `${mine.length}개 중 못 치움 ${left}`);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`방 ${cid} · 고객 방 ${cl?.id}`);
  return results;
}
module.exports = { run, name: 'canary-chat-photo-pick' };
if (require.main === module) {
  run().then(async (rs) => {
    await sequelize.close().catch(() => null);
    const fail = rs.filter((r) => r.fail).length;
    console.log(`\n${rs.length - fail}/${rs.length} 통과`);
    process.exit(fail ? 1 : 0);
  }).catch((e) => { console.error('ERR', e); process.exit(2); });
}
