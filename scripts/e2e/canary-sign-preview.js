#!/usr/bin/env node
// canary-sign-preview.js — 서명 요청 창 «보내기 전 미리보기» 와 «이름을 비우면 어떻게 되나» 안내 (2026-12-29)
//
// Irene: *"직접 편집에 넣지 않았으면 어떻게 나오는지 모르겠어 … 미리보기가 있어서 문서가 어떻게 보내지는지 알아야지"*
//   서명 자리가 없는 문서에서 시작해 [문서 끝에 추가] → 미리보기 → 이름 비움/넣음 → 3단계 미리보기 셋(문서·서명 뒤·메일)까지 걷는다.
//   보내기는 누르지 않는다 — 끝에 서명 요청 행이 0 인지 센다. 판정은 «그려졌고 안 덮였나» 까지. SP_SHOTS=<폴더> 면 사진을 남긴다.
require('./lib/mem-slot');
const b = require('./lib/browser');
const { devLogin } = require('./lib/dev-login');
const { sequelize } = require('/opt/planq/dev-backend/config/database');

const results = [];
const P = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [msg], hasCanary: true });
const WIDTHS = [{ w: 375, h: 760, m: true }, { w: 820, h: 1100, m: false }, { w: 1440, h: 900, m: false }];
const tid = (x) => `[data-testid="${x}"]`;
const para = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const spot = (slot, party, item) => ({ type: 'signatureField', attrs: { slot, party, label: null, item } });
const q = async (sql, replacements) => (await sequelize.query(sql, { replacements, logging: false }))[0];
const long = Array.from({ length: 14 }, (_, i) => para(`제${i + 1}조 본 계약의 ${i + 1}번째 사항은 다음과 같이 정한다. 서로 성실히 이행한다.`));

async function run() {
  const { browser, page } = await b.launch({});
  await page.setExtraHTTPHeaders({ 'Accept-Language': 'ko-KR,ko;q=0.9' });   // 서명본 글자(보내는 쪽·서명 전)는 브라우저 언어를 따른다
  const made = [];
  const shot = async (n) => { if (process.env.SP_SHOTS) await page.screenshot({ path: `${process.env.SP_SHOTS}/${n}.png` }); };
  // 보이나 — 크기 · 화면 안 · 가운데 점이 자기 것
  const see = (sel) => page.evaluate((s) => {
    const el = document.querySelector(s); if (!el) return { ok: false, text: '' };
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 40));
    return { ok: r.width > 4 && r.height > 4 && !!hit && (el.contains(hit) || hit.contains(el)), w: Math.round(r.width), h: Math.round(r.height), text: (el.innerText || '').replace(/\s+/g, ' ').trim(), over: document.documentElement.scrollWidth - innerWidth };
  }, sel);
  const click = async (sel) => { await page.waitForSelector(sel, { timeout: 8000 }); await page.evaluate((s) => document.querySelector(s).click(), sel); await b.sleep(500); };
  const type = async (sel, v) => { await page.click(sel, { clickCount: 3 }); await page.keyboard.press('Backspace'); if (v) await page.type(sel, v); await b.sleep(200); };
  // 미리보기 상자 안 — 글자 · 서명 칸이 상자 안에 보이나 · 옆으로 넘치나
  const box = async () => {
    await page.waitForFunction((s) => { const e = document.querySelector(s); return e && e.getAttribute('aria-busy') !== 'true'; }, { timeout: 12000 }, tid('sign-preview-box')).catch(() => {});
    await b.sleep(900);
    return page.evaluate((s) => {
      const e = document.querySelector(s); if (!e) return null; const R = e.getBoundingClientRect();
      const inBox = (x) => { const r = x.getBoundingClientRect(); return r.height > 0 && r.top < R.bottom - 10 && r.bottom > R.top + 10; };
      const sig = [...e.querySelectorAll('.pq-sig')];
      const f = e.querySelector('iframe');
      return { text: e.innerText.replace(/\s+/g, ' '), sigs: sig.length, sigSeen: sig.filter(inBox).length, imgs: [...e.querySelectorAll('.pq-sig-img')].filter((i) => i.naturalWidth > 1 && i.getBoundingClientRect().height > 5).length,
        over: e.scrollWidth - e.clientWidth, h: Math.round(R.height), w: Math.round(R.width), name: e.querySelector('[data-item="name"]')?.textContent || null,
        mail: f ? { logo: [...(f.contentDocument?.images || [])].every((i) => i.naturalWidth > 1), h: f.getBoundingClientRect().height, text: (f.contentDocument?.body?.innerText || '').replace(/\s+/g, ' ') } : null };
    }, tid('sign-preview-box'));
  };
  const openSign = async (id) => {
    await b.goto(page, `/docs?post=${id}`); await b.sleep(2500); await b.dismissBlockers(page).catch(() => {});
    if (await page.$(tid('post-sign'))) await click(tid('post-sign')); else { await click(tid('post-more')); await click(tid('post-sign-menu')); }
    await b.sleep(1200);
  };
  try {
    if (!(await devLogin(page, 'owner', '/docs'))) { P('픽스처 — 로그인 (판정 불가)', false, '시험 계정으로 못 들어감'); return { name: 'signpreview', results }; }
    const [owner] = await q("SELECT id FROM users WHERE email='owner@test.planq.kr'");
    const M = require('/opt/planq/dev-backend/models');
    const mk = async (content) => {
      const p = await M.Post.create({ business_id: 6, author_id: owner.id, title: '[카나리] 서명 미리보기', kind: 'doc', status: 'published', vlevel: 'L3', category: 'contract', content_json: JSON.stringify({ type: 'doc', content }) });
      made.push(p.id); return p.id;
    };
    for (const W of WIDTHS.filter((x) => !process.env.SP_W || Number(process.env.SP_W) === x.w)) {
      await page.setViewport({ width: W.w, height: W.h, isMobile: W.m, hasTouch: W.m, deviceScaleFactor: 1 });
      const tag = `[${W.w}]`;
      // ── ① 서명 자리를 안 넣은 문서 ──
      const a = await mk([para('갑: 한빛상사'), para('을: 홍길동'), ...long]);
      await openSign(a);
      const empty = await see(tid('sign-spots-empty'));
      P(`${tag} ① 서명 자리가 없으면 «추가하면 어떻게 되는지» 를 말한다 · 미리보기 단추는 없다(대조군)`,
        empty.ok && /맨 아래/.test(empty.text) && empty.over <= 0 && !(await page.$(tid('sign-preview-open'))), empty.text.slice(0, 90));
      await shot(`${W.w}-1-empty`);
      await click(tid('sign-spots-add-end')); await b.sleep(1500);
      const chips = await see(tid('sign-label-names-2'));
      P(`${tag} ① 문서에 적힌 계약자 이름이 단추로 나온다`, chips.ok && /한빛상사/.test(chips.text) && /홍길동/.test(chips.text), chips.text);
      await click(tid('sign-preview-open'));
      const p1 = await box();
      P(`${tag} ① 1단계 미리보기 — 방금 넣은 서명 자리가 상자 안에 바로 보인다`, !!p1 && p1.sigs === 2 && p1.sigSeen >= 1 && p1.over <= 1, p1 ? `칸 ${p1.sigs} · 보임 ${p1.sigSeen} · ${p1.w}×${p1.h}` : '상자 없음');
      await shot(`${W.w}-2-step1-preview`);
      await click(tid('sign-preview-close'));
      P(`${tag} ① 미리보기를 닫으면 입력 화면으로`, (await see(tid('sign-step-spots'))).ok, '');
      await page.keyboard.press('Escape'); await b.sleep(400);

      // ── ② 이름 칸이 있는 문서 — 이름 비움 → 넣음 ──
      const c = await mk([para('갑: 한빛상사'), para('을: 홍길동'), ...long, spot(1, 'us', 'sign'), spot(1, 'us', 'date'), spot(2, 'them', 'sign'), spot(2, 'them', 'name'), spot(2, 'them', 'date')]);
      await openSign(c);
      await click(tid('sign-step-next'));
      await type(tid('sign-slot-email-2'), 'sigprev@example.com');
      const r0 = await see(tid('sign-slot-name-result-2'));
      P(`${tag} ② 이름을 비우면 «이메일이 찍힌다» 고 그 자리에서 말한다`, r0.ok && /이메일 주소가 찍혀요/.test(r0.text), r0.text);
      await shot(`${W.w}-3-people`);
      await click(tid('sign-step-next'));
      const s3 = await box();
      P(`${tag} ② 3단계에 미리보기가 펼쳐져 있고 이름 칸에 이메일이 보인다`, !!s3 && s3.name === 'sigprev@example.com' && s3.h > 200 && s3.over <= 1, s3 ? `이름 칸 «${s3.name}» · ${s3.w}×${s3.h}` : '상자 없음');
      const nn = await see(tid('sign-recipient-noname-2'));
      P(`${tag} ② 받는 사람 줄에도 이름 없음이 보인다`, nn.ok, nn.text);
      await click(tid('sign-step-back'));
      await page.evaluate((s) => [...document.querySelectorAll(`${s} button`)].find((x) => x.textContent === '홍길동')?.click(), tid('sign-slot-names-2'));
      await b.sleep(300);
      const r1 = await see(tid('sign-slot-name-result-2'));
      P(`${tag} ② 찾은 이름을 누르면 들어가고 안내가 바뀐다`, r1.ok && /«홍길동»/.test(r1.text), r1.text);
      await click(tid('sign-step-next'));
      const s4 = await box();
      P(`${tag} ② 미리보기 이름 칸도 그 이름`, s4?.name === '홍길동', `이름 칸 «${s4?.name}»`);
      await see(tid('sign-preview')); await shot(`${W.w}-4-send`);
      await click(tid('sign-preview-tab-signed'));
      const s5 = await box();
      P(`${tag} ③ «서명 뒤 모습» — 예시 서명 2개가 그려지고 그 자리부터 보인다`, s5?.imgs === 2 && s5.sigSeen >= 1, `그림 ${s5?.imgs} · 보임 ${s5?.sigSeen}`);
      await see(tid('sign-preview')); await shot(`${W.w}-5-signed`);
      await click(tid('sign-preview-tab-mail'));
      const s6 = await box();
      P(`${tag} ③ «나갈 메일» — 받는 주소·이름·본문이 보인다`, !!s6?.mail && s6.mail.h > 200 && s6.mail.logo && /홍길동/.test(s6.mail.text) && /sigprev@example\.com/.test(s6.text), s6?.mail ? `${Math.round(s6.mail.h)}px · ${s6.mail.text.slice(0, 60)}` : '메일 없음');
      await see(tid('sign-preview')); await shot(`${W.w}-6-mail`);
      await click(tid('sign-preview-expand'));
      const s7 = await box();
      const cut = await page.evaluate((s) => { const d = document.querySelector(s).closest('[role="dialog"]'); return d.scrollHeight - d.clientHeight; }, tid('sign-preview-full'));
      const send = await see(tid('sign-submit'));
      P(`${tag} ③ 크게 보기 — 창이 넓어지고 [보내기] 가 같이 보인다`, !!s7 && send.ok && cut <= 1 && s7.over <= 1 && (W.w < 900 || s7.w > 700), `${s7?.w}×${s7?.h} · 보내기 ${send.ok} · 잘림 ${cut}px`);
      await shot(`${W.w}-7-full`);
      await page.keyboard.press('Escape'); await b.sleep(400);
      P(`${tag} ③ Esc 는 미리보기만 닫는다(창·입력은 남는다)`, (await see(tid('sign-recipients'))).ok, '');
      const [[n]] = [await q('SELECT COUNT(*) n FROM signature_requests WHERE entity_type=\'post\' AND entity_id IN (?)', [made])];
      P(`${tag} 여기까지 서명 요청 0건 · 메일 0통`, Number(n.n) === 0, `${n.n}건`);
      await page.keyboard.press('Escape'); await b.sleep(300);
    }
  } catch (e) {
    P('끝까지 걷지 못했다', false, e.message);
    await shot('fail').catch(() => {});
  } finally {
    if (made.length) await q('DELETE FROM posts WHERE id IN (?)', [made]).catch((e) => console.warn('[정리 실패]', e.message));
    await browser.close().catch(() => {});
  }
  return results;   // run.js 는 배열을 받는다({name, results} 로 주면 «results is not iterable» 로 죽는다)
}
module.exports = { run, name: 'signpreview' };
if (require.main === module) run().then((rs) => { rs.forEach((x) => console.log(x.fail ? '❌' : '✅', x.name, '—', x.details[0])); process.exit(rs.some((x) => x.fail) ? 1 : 0); });
