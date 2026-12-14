#!/usr/bin/env node
// 카나리 — 채팅 첨부 하나씩·한꺼번에 삭제 + 새 대화 «참여자 1명 이상» (2026-12-14 · 운영 지메이트 «탁부장님 1:1»)
//   Irene: «멤버 넣고 만든 채팅방이 제대로 그 사람 리스트에 안나가? 그리고 파일을 한번에 올려도 하나씩 삭제되어야 하고 한번에 삭제도 되어야»
//   ① 새 대화: 참여자 칸이 이름 바로 아래 · 아무도 안 고르면 [대화 만들기] 꺼짐 + 안내 · 고르면 켜짐 (3폭)
//   ② 파일 3개 메시지: 파일마다 × 가 보이고 눌러진다 · × → 확인창에 파일 이름 → 2개 남음 + «삭제된 파일 1개»
//      [파일 2개 모두 삭제] → 0개 · 본문은 남음 (3폭)
//   ③ 같은 방을 연 이디자 창: 새로고침 없이 첨부가 줄어든다 · 이디자에게는 × 가 없다(대표 글)
//   양성 대조: 고르기 전 [대화 만들기] 가 꺼져 있어야(=옛 화면이면 켜짐) · ×를 누르기 전 3개
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
require('./lib/mem-slot');
const crypto = require('crypto');
const b = require('./lib/browser');
const { sequelize } = require('/opt/planq/dev-backend/config/database');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const API = 'http://127.0.0.1:3003';
const BIZ = 6, OWNER = 15, M1 = 16;
const STAMP = Date.now().toString(36);
const b64u = (x) => Buffer.from(x).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function devCode(as, next = '/') {
  const p = b64u(JSON.stringify({ as, scope: { ws: BIZ }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
const results = [];
const ok = (name, cond, extra = '') => { results.push({ name, fail: cond ? 0 : 1, details: [extra ? String(extra).slice(0, 300) : ''] }); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); };

async function token() {
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'owner@test.planq.kr', password: 'Test1234!' }) });
  const j = await r.json(); return j.data?.token || j.data?.access_token;
}
async function seedRoom(tk) {
  const r = await fetch(`${API}/api/conversations/${BIZ}`, { method: 'POST', headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json', 'X-Workspace-Id': String(BIZ) },
    body: JSON.stringify({ title: `[확인용] 첨부 삭제 화면 ${STAMP}`, participant_user_ids: [M1] }) });
  return (await r.json()).data.id;
}
async function seedMsg(tk, cid, label) {
  const r = await fetch(`${API}/api/conversations/${BIZ}/${cid}/messages`, { method: 'POST', headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json', 'X-Workspace-Id': String(BIZ) },
    body: JSON.stringify({ content: `[확인용] 파일 3개 ${label}` }) });
  const mid = (await r.json()).data.id;
  for (const n of ['가', '나', '다']) {
    const fd = new FormData();
    fd.append('file', new Blob([`file ${n}`], { type: 'text/plain' }), `확인용-${label}-${n}.txt`);
    await fetch(`${API}/api/message-attachments/${cid}/${mid}`, { method: 'POST', headers: { Authorization: `Bearer ${tk}`, 'X-Workspace-Id': String(BIZ) }, body: fd });
  }
  return mid;
}
const countIn = (page, mid) => page.evaluate((id) => {
  const row = document.querySelector(`[data-msg-id="${id}"]`);
  if (!row) return { found: false };
  const files = row.querySelectorAll('[data-testid="chat-attach-remove"]').length;
  const names = [...row.querySelectorAll('button[title]:not([data-attach-remove]), a[title]')].map((e) => e.getAttribute('title')).filter((t) => /확인용-/.test(t || ''));
  const removedNote = /삭제된 파일|deleted file/i.test(row.innerText);
  const all = row.querySelector('[data-testid="chat-attach-remove-all"]');
  return { found: true, x: files, names: [...new Set(names)].length, removedNote, allText: all ? all.textContent : null, text: row.innerText.includes('파일 3개') };
}, mid);

async function openAs(as, cid, vp) {
  const { browser, page } = await b.launch();
  await page.setViewport(vp);
  await page.goto(`${BASE}/dev-login#code=${devCode(as, `/talk?conv=${cid}`)}`, { waitUntil: 'domcontentloaded' });
  await b.sleep(5000);
  if (!/conv=/.test(page.url())) { await page.goto(`${BASE}/talk?conv=${cid}`, { waitUntil: 'domcontentloaded' }); await b.sleep(4000); }
  return { browser, page };
}
async function confirmDialog(page) {
  return page.evaluate(() => {
    const d = [...document.querySelectorAll('[aria-modal="true"]')].pop();
    if (!d) return null;
    const btn = [...d.querySelectorAll('button')].find((x) => x.textContent.trim() === '삭제');
    const text = d.innerText;
    if (btn) btn.click();
    return text;
  });
}

async function run() {
  results.length = 0;
  const tk = await token();
  const cid = await seedRoom(tk);
  const VPS = [['폰', { width: 390, height: 844, isMobile: true, hasTouch: true }], ['태블릿', { width: 820, height: 1180, hasTouch: true }], ['데스크탑', { width: 1440, height: 900 }]];
  for (const [label, vp] of VPS) {
    const mid = await seedMsg(tk, cid, `${label}-${STAMP}`);
    const { browser, page } = await openAs('owner', cid, vp);
    let watch = null;
    try {
      if (label === '데스크탑') watch = await openAs('member', cid, vp);
      await page.evaluate((id) => document.querySelector(`[data-msg-id="${id}"]`)?.scrollIntoView({ block: 'center' }), mid);
      await b.sleep(800);
      let s = await countIn(page, mid);
      ok(`[${label}] 파일 3개 · × 3개 · [3개 모두 삭제]`, s.found && s.names === 3 && s.x === 3 && /3/.test(s.allText || ''), JSON.stringify(s));
      // × 가 실제로 그려지고 눌리는가(데스크탑은 올려 두면 보임)
      const xs = await page.$$(`[data-msg-id="${mid}"] [data-testid="chat-attach-remove"]`);
      if (xs[0]) { const box = await xs[0].boundingBox(); if (box) await page.mouse.move(box.x + 11, box.y + 11); await b.sleep(250); }
      const vis = await page.evaluate((id) => {
        const el = document.querySelector(`[data-msg-id="${id}"] [data-testid="chat-attach-remove"]`);
        if (!el) return { ok: false };
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { ok: getComputedStyle(el).opacity === '1' && (hit === el || el.contains(hit)), w: Math.round(r.width), right: Math.round(r.right), vw: innerWidth };
      }, mid);
      ok(`[${label}] × 가 보이고 눌리는 자리(가려지지 않음 · 화면 안)`, vis.ok && vis.right <= vis.vw, JSON.stringify(vis));
      if (watch) {
        const w0 = await countIn(watch.page, mid);
        ok('[데스크탑] 이디자 창: 대표 글 파일 3개 · × 없음(남의 글)', w0.found && w0.names === 3 && w0.x === 0 && w0.allText === null, JSON.stringify(w0));
      }
      await xs[0].click(); await b.sleep(600);
      const dText = await confirmDialog(page);
      ok(`[${label}] × → 확인창에 파일 이름 · «원본은 그대로»`, !!dText && /확인용-/.test(dText) && /원본/.test(dText), (dText || '').slice(0, 80));
      await b.sleep(1500);
      s = await countIn(page, mid);
      ok(`[${label}] 하나만 빠짐 → 2개 + «삭제된 파일» · 본문 그대로`, s.names === 2 && s.removedNote && s.text && /2/.test(s.allText || ''), JSON.stringify(s));
      if (watch) {
        await b.sleep(800);
        const w1 = await countIn(watch.page, mid);
        ok('[데스크탑] 이디자 창도 새로고침 없이 2개', w1.names === 2, JSON.stringify(w1));
      }
      await page.click(`[data-msg-id="${mid}"] [data-testid="chat-attach-remove-all"]`); await b.sleep(600);
      const d2 = await confirmDialog(page);
      ok(`[${label}] [모두 삭제] → 확인창 «2개»`, !!d2 && /2개|2 files/.test(d2), (d2 || '').slice(0, 60));
      await b.sleep(1500);
      s = await countIn(page, mid);
      ok(`[${label}] 모두 빠짐 → 0개 · 본문 남음`, s.found && s.names === 0 && s.x === 0 && s.text, JSON.stringify(s));
      const [[db]] = await sequelize.query('SELECT SUM(deleted_at IS NULL) live, SUM(deleted_at IS NOT NULL) gone FROM message_attachments WHERE message_id = ?', { replacements: [mid] });
      ok(`[${label}] DB: 산 0 · 숨김 3`, Number(db.live) === 0 && Number(db.gone) === 3, JSON.stringify(db));

      // ① 새 대화 — 참여자 칸 자리·1명 이상 규칙
      await page.goto(`${BASE}/talk`, { waitUntil: 'domcontentloaded' }); await b.sleep(3500);
      const opened = await page.evaluate(() => { const el = document.querySelector('[data-testid="qtalk-new-chat"]') || document.querySelector('[data-testid="qtalk-empty-new-chat"]'); if (el) { el.click(); return true; } return false; });
      await b.sleep(1200);
      if (!opened) { ok(`[${label}] 새 대화 창 열기`, false, 'opener 없음'); continue; }
      await page.type('[aria-modal="true"] input', `[확인용] 새 대화 ${STAMP}`);
      await b.sleep(300);
      const f = await page.evaluate(() => {
        const d = [...document.querySelectorAll('[aria-modal="true"]')].pop();
        const name = d.querySelector('input'); const mem = d.querySelector('[data-testid="newchat-members"]');
        const sub = d.querySelector('[data-testid="newchat-submit"]');
        const labels = [...d.querySelectorAll('label, [class*="Label"]')].map((e) => e.textContent.trim()).filter(Boolean);
        return {
          nameY: Math.round(name.getBoundingClientRect().top), memY: mem ? Math.round(mem.getBoundingClientRect().top) : null,
          need: !!d.querySelector('[data-testid="newchat-need-member"]'), subDisabled: sub ? sub.disabled : null,
          secondField: labels[1] || null,
        };
      });
      ok(`[${label}] 새 대화: 참여자 칸이 이름 바로 다음`, f.memY != null && f.memY > f.nameY && /참여자|Participants/.test(f.secondField || ''), JSON.stringify(f));
      ok(`[${label}] 새 대화: 아무도 안 고르면 [대화 만들기] 꺼짐 + 안내`, f.subDisabled === true && f.need, JSON.stringify(f));
      // 팀원 고르기 — PlanQSelect 를 열어 이디자 선택
      // 실제 사용자처럼 누른다 — 거친 포인터(폰·태블릿)는 검색 없이 눌러서 고르는 목록이다(PlanQSelect resolveSearchable)
      const ctl = await page.evaluateHandle(() => {
        const box = document.querySelector('[data-testid="newchat-members"]');
        const inputs = box ? [...box.querySelectorAll('input')] : [];
        const inp = inputs[inputs.length - 1];
        let el = inp; for (let i = 0; i < 6 && el && el.parentElement; i++) { el = el.parentElement; if (el.getBoundingClientRect().height >= 28) break; }
        return el;
      });
      if (ctl) { const bb = await ctl.asElement()?.boundingBox(); if (bb) await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); }
      await b.sleep(700);
      const optBox = await page.evaluate(() => {
        const opt = [...document.querySelectorAll('[class*="option"], [role="option"]')].find((o) => /이디자/.test(o.textContent || ''));
        if (!opt) return null; opt.scrollIntoView({ block: 'center' });
        const r = opt.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      if (optBox) await page.mouse.click(optBox.x, optBox.y);
      await b.sleep(600);
      const f2 = await page.evaluate(() => {
        const d = [...document.querySelectorAll('[aria-modal="true"]')].pop();
        return { need: !!d.querySelector('[data-testid="newchat-need-member"]'), subDisabled: d.querySelector('[data-testid="newchat-submit"]')?.disabled, chip: /이디자/.test(d.querySelector('[data-testid="newchat-members"]')?.innerText || '') };
      });
      ok(`[${label}] 새 대화: 이디자 고르면 안내 사라지고 [대화 만들기] 켜짐`, f2.chip && !f2.need && f2.subDisabled === false, JSON.stringify(f2));
    } catch (e) {
      ok(`[${label}] 실행`, false, e.message);
    } finally {
      await browser.close();
      if (watch) await watch.browser.close();
    }
  }
  console.log(`방 ${cid}`);
  return results;
}

module.exports = { run, name: 'canary-chat-attach-remove' };

if (require.main === module) {
  run().then(async (rs) => {
    await sequelize.close().catch(() => null);
    const fail = rs.filter((r) => r.fail).length;
    console.log(`\n${rs.length - fail}/${rs.length} 통과`);
    process.exit(fail ? 1 : 0);
  }).catch((e) => { console.error('ERR', e); process.exit(2); });
}
