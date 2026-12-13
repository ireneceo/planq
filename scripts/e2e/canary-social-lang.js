// canary-social-lang — SNS 한/영 자리 화면 (2026-12-13, docs/SNS_LANG_CAROUSEL_DESIGN.md 단계 4 · Fable 완료 검증 비차단 9)
//
//   재는 것 — 폰 390 · 태블릿 820 · 데스크탑 1440 모두:
//     ⓐ /admin/social?tab=channels — 자동 채널(threads·instagram·linkedin) 카드 안 «한국어» · «English» 줄이 실제로 보인다(elementFromPoint)
//     ⓑ YouTube English 줄 = 잠금 이유 한 줄만(연결 버튼 없음) · YouTube 한국어 줄엔 연결 버튼
//     ⓒ Facebook 은 English 줄이 없다(langs ['ko'])
//     ⓓ 고르기 창 — «[확인용]» 후보 2개를 socialPick.save 로 심은 토큰(?pick=)으로 열면 창이 보이고 후보 2개 · [이 계정 연결] → 창 닫힘 · 그 자리에 연결됨
//   ★ 진짜 공급자는 부르지 않는다 — 고르기 후보는 가짜 토큰(암호문)이고, 연결 버튼(OAuth 시작)은 누르지 않는다.
//   픽스처는 전부 «[확인용]» — 임시 platform_admin · 고르기 토큰(폭마다 1개, 1회 소비) · 고른 계정. finally 에서 지운다.
//   양성 대조: E2E_SL_CONTROL=1 이면 ⓒ 를 «Facebook English 줄이 있어야 한다» 로, ⓓ 를 «후보 3개» 로 뒤집는다 → 3폭 FAIL 이어야 검사가 산 것이다.
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const crypto = require('crypto');
const { Op } = require('/opt/planq/dev-backend/node_modules/sequelize');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const bcrypt = require('/opt/planq/dev-backend/node_modules/bcryptjs');
const M = require('/opt/planq/dev-backend/models');
const socialPick = require('/opt/planq/dev-backend/services/social/socialPick');
const ephemeral = require('/opt/planq/dev-backend/services/ephemeralStore');
const b = require('./lib/browser');

const WIDTHS = [
  { name: '폰 390', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: '태블릿 820', width: 820, height: 1180, isMobile: true, hasTouch: true },
  { name: '데스크탑 1440', width: 1440, height: 900 },
];
const TAG = '[확인용]';
const CONTROL = process.env.E2E_SL_CONTROL === '1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PICK_SLOTS = [['linkedin', 'en'], ['threads', 'en'], ['instagram', 'en'], ['linkedin', 'ko'], ['threads', 'ko']];

/** 요소가 실제로 보이는가 — 크기 > 0 · 화면 안으로 굴린 뒤 가운데 점이 그 요소(또는 자손)에 닿는다 */
async function seen(page, sel) {
  return page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return { ok: false, why: 'none', text: '' };
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return { ok: false, why: 'size0', text: '' };
    const x = Math.min(Math.max(r.left + Math.min(r.width / 2, 40), 1), window.innerWidth - 1);
    const y = Math.min(Math.max(r.top + Math.min(r.height / 2, 12), 1), window.innerHeight - 1);
    const hit = document.elementFromPoint(x, y);
    return { ok: !!hit && (el === hit || el.contains(hit)), why: hit ? `${hit.tagName}.${String(hit.className).slice(0, 30)}` : 'nohit', text: (el.textContent || '').slice(0, 160) };
  }, sel);
}
const exists = (page, sel) => page.evaluate((s) => !!document.querySelector(s), sel);

async function cleanup(made, push) {
  const q = (s, r) => sequelize.query(s, { replacements: r }).catch((e) => push('정리', false, `${s.slice(0, 40)}: ${e.message}`));
  for (const t of made.tokens) await ephemeral.del(socialPick.KIND, ephemeral.hashSecret(socialPick.KIND, t)).catch(() => null);
  const acc = (await sequelize.query("SELECT id FROM social_accounts WHERE display_name LIKE '[확인용] 카나리 고르기%'"))[0].map((x) => x.id);
  if (acc.length) await q('DELETE FROM social_accounts WHERE id IN (?)', [acc]);
  if (made.user) {
    await q('DELETE FROM refresh_tokens WHERE user_id = ?', [made.user]);
    await q('DELETE FROM users WHERE id = ?', [made.user]);
  }
  const stale = (await sequelize.query("SELECT id FROM users WHERE email LIKE 'adminsl-%@test.planq.kr' AND name LIKE '[확인용]%'"))[0].map((x) => x.id);
  for (const u of stale) { await q('DELETE FROM refresh_tokens WHERE user_id = ?', [u]); await q('DELETE FROM users WHERE id = ?', [u]); }
}

async function run() {
  const results = [];
  const push = (n, ok, m) => results.push({ name: n, fail: ok ? 0 : 1, details: [m] });
  const made = { user: null, tokens: [] };
  try {
    await cleanup(made, push);   // 앞선 실행이 강제 종료로 남긴 잔여
    const cred = { email: `adminsl-${Date.now()}@test.planq.kr`, password: 'AdminSocialLang2026!' };
    const [[ps]] = await sequelize.query('SELECT terms_version, privacy_version FROM platform_settings LIMIT 1');
    const [uid] = await sequelize.query(
      `INSERT INTO users (email, password_hash, name, username, platform_role,
                          terms_version, terms_accepted_at, privacy_version, privacy_accepted_at, created_at, updated_at)
       VALUES (?, ?, '[확인용] SNS 한영 카나리', ?, 'platform_admin', ?, NOW(), ?, NOW(), NOW(), NOW())`,
      { replacements: [cred.email, await bcrypt.hash(cred.password, 12), `adsl${Date.now()}`,
        (ps && ps.terms_version) || '1.0', (ps && ps.privacy_version) || '1.0'] });
    made.user = uid;

    const { browser, page } = await b.launch();
    try {
      await page.setViewport({ width: 1440, height: 900 });
      await b.login(page, cred);
      for (const vp of WIDTHS) {
        await page.setViewport(vp);
        await b.goto(page, '/admin/social?tab=channels');
        await page.waitForSelector('[data-testid="social-slot-threads-ko"]', { timeout: 15000 }).catch(() => null);
        await sleep(300);

        // ⓐ 자동 채널 한국어·English 줄
        const rows = {};
        for (const p of ['threads', 'instagram', 'linkedin']) for (const l of ['ko', 'en']) rows[`${p}-${l}`] = await seen(page, `[data-testid="social-slot-${p}-${l}"]`);
        const langText = rows['threads-ko'].text.includes('한국어') && rows['threads-en'].text.includes('English');
        push(`ⓐ ${vp.name} threads·instagram·linkedin 카드 «한국어»·«English» 줄 보임`, Object.values(rows).every((r) => r.ok) && langText,
          JSON.stringify(Object.fromEntries(Object.entries(rows).map(([k, r]) => [k, r.ok ? 1 : r.why]))));

        // ⓑ 유튜브 English = 잠금 줄만
        const ytEn = await seen(page, '[data-testid="social-slot-youtube-en-locked"]');
        const ytEnBtn = await exists(page, '[data-testid="social-connect-youtube-en"]');
        const ytKoBtn = await seen(page, '[data-testid="social-connect-youtube-ko"]');
        push(`ⓑ ${vp.name} YouTube English = 잠금 이유 줄 보임 · 연결 버튼 없음 · 한국어 줄엔 연결 버튼`, ytEn.ok && ytEn.text.length > 5 && !ytEnBtn && ytKoBtn.ok,
          JSON.stringify({ locked: [ytEn.ok, ytEn.why, ytEn.text.slice(0, 40)], enBtn: ytEnBtn, koBtn: [ytKoBtn.ok, ytKoBtn.why] }));

        // ⓒ 페이스북 English 줄 없음
        const fbKo = await seen(page, '[data-testid="social-slot-facebook-ko"]');
        const fbEn = await exists(page, '[data-testid="social-slot-facebook-en"]');
        push(`ⓒ ${vp.name} Facebook — 한국어 줄만 · English 줄 없음${CONTROL ? ' [양성 대조: 있어야 함]' : ''}`, CONTROL ? fbEn : (fbKo.ok && !fbEn), JSON.stringify({ ko: [fbKo.ok, fbKo.why], en: fbEn }));

        // ⓓ 고르기 창 — 빈 자리 하나에 후보 2개
        const taken = new Set((await M.SocialAccount.findAll({ where: { status: { [Op.in]: ['active', 'expired', 'error'] } }, attributes: ['provider', 'lang'] })).map((a) => `${a.provider}:${a.lang || 'ko'}`));
        const slot = PICK_SLOTS.find(([p, l]) => !taken.has(`${p}:${l}`));
        if (!slot) { push(`ⓓ ${vp.name} 고르기 창`, false, '빈 자리가 없어 잴 수 없다(미측정)'); continue; }
        const [provider, lang] = slot;
        const hex = crypto.randomBytes(4).toString('hex');
        const cands = ['가', '나'].map((x) => ({ external_id: `${TAG}pick-${hex}-${x}`, display_name: `${TAG} 카나리 고르기 ${x} ${hex}`, avatar_url: null, access_token: `e2e-fake-${hex}-${x}`, refresh_token: null, token_expires_at: null }));
        const token = await socialPick.save(cands, { userId: uid, provider, lang });
        made.tokens.push(token);
        await b.goto(page, `/admin/social?tab=channels&provider=${provider}&lang=${lang}&pick=${token}`);
        await page.waitForSelector('[data-testid="social-pick-list"]', { timeout: 15000 }).catch(() => null);
        await sleep(400);
        const list = await seen(page, '[data-testid="social-pick-list"]');
        const n = await page.evaluate(() => document.querySelectorAll('[data-testid^="social-pick-"]:not([data-testid="social-pick-list"])').length);
        const modal = await page.evaluate(() => { const d = document.querySelector('[aria-modal="true"]'); return d ? (d.textContent || '').slice(0, 120) : ''; });
        const want = CONTROL ? 3 : 2;
        // 첫 후보 [이 계정 연결]
        const clicked = await page.evaluate((id) => {
          const row = document.querySelector(`[data-testid="social-pick-${CSS.escape(id)}"]`);
          const btn = row && row.querySelector('button');
          if (btn) { btn.scrollIntoView({ block: 'center' }); btn.click(); }
          return !!btn;
        }, cands[0].external_id);
        const closed = await page.waitForFunction(() => !document.querySelector('[data-testid="social-pick-list"]'), { timeout: 8000 }).then(() => true).catch(() => false);
        const acc = await M.SocialAccount.findOne({ where: { provider, lang, status: 'active', external_id: cands[0].external_id } });
        await sleep(600);
        const slotRow = await seen(page, `[data-testid="social-slot-${provider}-${lang}"]`);
        const okD = list.ok && n === want && /고르기/.test(modal) && clicked && closed && !!acc && slotRow.text.includes(cands[0].display_name);
        push(`ⓓ ${vp.name} ?pick= 고르기 창(${provider} ${lang}) — 보임 · 후보 ${want}개 · [이 계정 연결] → 창 닫힘 · 그 자리 연결됨${CONTROL ? ' [양성 대조: 3개]' : ''}`, okD,
          JSON.stringify({ list: [list.ok, list.why], n, modal: modal.slice(0, 50), clicked, closed, acc: !!acc, slot: slotRow.text.slice(0, 80) }));
        if (acc) await M.SocialAccount.destroy({ where: { id: acc.id } });
      }
    } finally { await browser.close().catch(() => null); }
  } catch (e) {
    push('카나리 실행', false, String((e && e.stack) || e).slice(0, 600));
  } finally {
    await cleanup(made, push);
    const [[left]] = await sequelize.query(
      `SELECT (SELECT COUNT(*) FROM social_accounts WHERE display_name LIKE '[확인용] 카나리 고르기%')
            + (SELECT COUNT(*) FROM users WHERE email LIKE 'adminsl-%@test.planq.kr') n`);
    push(`정리 — 남은 [확인용] 행 0 (${Number(left.n)})`, Number(left.n) === 0, `left=${left.n}`);
  }
  return results;
}

module.exports = { run };
