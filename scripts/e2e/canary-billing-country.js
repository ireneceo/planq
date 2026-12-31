// 해외 결제 화면 (2026-12-08 · docs/OVERSEAS_USD_BILLING_DESIGN.md) — 결제 국가·통화·카드만.
//   새 영어 계정 + 미국 시간대 워크스페이스를 API 로 만들고(이름 [확인용]) 플랜 화면을 3폭으로 잰다:
//   ① 영어 + 해외: 비교표 가격이 $ · 결제 국가 칸이 그려짐 · ₩/원/계좌/사업자 0
//   ② 결제창(선불 카드 단추로 연다): 카드만 안내 · 계좌·입금했어요·세금계산서 없음 · 카드가 꺼져 있으면 문의 안내
//   ③ 대조군 — «한국 · ₩» 를 누르면 같은 화면이 ₩ 로 바뀐다 · 한국어로 바꾸면 «원»
//   ★ 화면 언어와 결제 통화는 따로다 — ①과 ③(영어 + 한국)이 둘 다 성립해야 한다.
const { launch, login, BASE } = require('./lib/browser');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'phone', width: 390, height: 844 },
];

async function api(method, path, token, body) {
  const r = await fetch(BASE + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, j: await r.json().catch(() => ({})) };
}

async function waitFor(page, fn, ms = 10000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await page.evaluate(fn).catch(() => false)) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

// 비교표 가격 칸만 잰다 — 머리줄의 결제 국가 단추(«한국 · ₩» 글자)를 섞으면 거짓 판정이 난다(첫 실행 실측).
const comparisonText = () => {
  const g = document.querySelector('[data-testid="plan-compare-grid"]');
  return (g ? g.innerText : '').replace(/\s+/g, ' ');
};

async function run() {
  const results = [];
  const add = (name, fail, msg) => results.push({ name, fail: fail ? 1 : 0, details: [msg], hasCanary: true });
  const ts = Date.now();
  const creds = { email: `billingcountry-${ts}@example.com`, password: 'Canary!23456' };
  let bizId = null;
  const reg = await api('POST', '/api/auth/register', null, { ...creds, name: 'Canary Intl', default_language: 'en', terms_accepted: true, privacy_accepted: true });
  const token = reg.j?.data?.token;
  const uid = reg.j?.data?.user?.id;
  if (!token) { add('billingcountry:준비', 1, `🔴 가입 실패 HTTP ${reg.status} — 미측정`); return { results }; }
  const ws = await api('POST', '/api/businesses', token, { brand_name: `[확인용] Intl ${ts}`, industry: 'it', timezone: 'America/New_York', default_language: 'en' });
  bizId = ws.j?.data?.id || ws.j?.data?.business?.id;
  if (!bizId) { add('billingcountry:준비', 1, `🔴 워크스페이스 생성 실패 HTTP ${ws.status} — 미측정`); return { results }; }

  // 새 워크스페이스 대표는 첫 화면이 /first(첫날 3단계, 2026-12-30)·/setup이다 — 여기는 요금제 화면을 재므로 «나중에» 를 누른 상태로 둔다
  await sequelize.query("UPDATE businesses SET setup_prompt = 'skipped', first_request = 'skipped' WHERE id = ?", { replacements: [bizId] });
  await sequelize.query('UPDATE business_members SET nav_prefs = NULL WHERE business_id = ?', { replacements: [bizId] });   // 쓸 기능 고르기(/first/menus)도 끝낸 상태

  const { browser, page } = await launch();
  try {
    await login(page, creds);
    await page.evaluate(() => { localStorage.setItem('i18nextLng', 'en'); });
    for (const vp of VIEWPORTS) {
      await page.setViewport({ width: vp.width, height: vp.height });
      await page.goto(`${BASE}/business/settings/plan`, { waitUntil: 'networkidle2' }).catch(() => {});
      const segOk = await waitFor(page, () => {
        const el = document.querySelector('[data-testid="plan-billing-country"]');
        if (!el) return false;
        const r = el.getBoundingClientRect();
        if (r.height < 1) return false;
        el.scrollIntoView({ block: 'center' });
        const rr = el.getBoundingClientRect();
        const hit = document.elementFromPoint(rr.left + rr.width / 2, rr.top + rr.height / 2);
        return !!hit && (el.contains(hit) || hit.contains(el));
      });
      add(`billingcountry:${vp.name} 결제 국가 칸 그려짐`, !segOk, segOk ? 'ok' : '🔴 안 보임');
      if (!segOk) continue;
      // ① 영어 + 해외 → $
      const usd = await page.evaluate(comparisonText);
      const bad = (usd.match(/₩|원|계좌|사업자|Bank account|bank transfer|VAT included/gi) || []);  // 달러는 VAT 별도 없음(설계 §3)
      add(`billingcountry:${vp.name} 해외 = $ · 원화 흔적 0`, !(/\$\s?\d/.test(usd) && bad.length === 0), bad.length ? `🔴 ${bad.join(',')}` : usd.slice(0, 120));
      // ② 결제창 — 선불 카드 단추가 있으면 연다(체험 중 첫 결제)
      if (vp.name === 'desktop') {
        const opened = await page.evaluate(() => {
          const b = document.querySelector('[data-testid="plan-prepay-bonus"]');
          if (!b) return false; b.click(); return true;
        });
        if (opened) {
          await waitFor(page, () => !!document.querySelector('[aria-modal="true"] [data-testid="checkout-card-only"]'));
          const m = await page.evaluate(() => {
            const d = document.querySelector('[aria-modal="true"]');
            return d ? d.innerText.replace(/\s+/g, ' ') : '';
          });
          const mbad = (m.match(/₩|원|계좌|사업자|Bank account|I've transferred|tax invoice/gi) || []);
          add('billingcountry:결제창 카드만 · 계좌·세금계산서 0', !(m && mbad.length === 0 && /support@planq\.kr|card/i.test(m)), mbad.length ? `🔴 ${mbad.join(',')}` : m.slice(0, 160));
          const [[{ n }]] = await sequelize.query('SELECT COUNT(*) n FROM payments WHERE business_id = ?', { replacements: [bizId] });
          add('billingcountry:카드 꺼짐 → 결제 건 0', Number(n) !== 0, `payments=${n}`);
          await page.keyboard.press('Escape');
        } else {
          add('billingcountry:결제창', 1, '🔴 선불 단추가 없어 결제창을 못 열었다 — 미측정');
        }
      }
      // ③ 대조군 — 한국 · ₩
      await page.evaluate(() => {
        const b = document.querySelector('[data-testid="plan-billing-country"] button');
        if (b) b.click();
      });
      await waitFor(page, () => /₩\s?\d/.test((document.querySelector('[data-testid="plan-compare-grid"]') || {}).innerText || ''));
      const krw = await page.evaluate(comparisonText);
      add(`billingcountry:${vp.name} 대조 — 한국 고르면 ₩`, !/₩\s?\d/.test(krw), krw.slice(0, 120));
    }
    // ③ 한국어 화면 + 한국 → «원». 화면 언어는 계정 언어(users.language)가 이긴다 — 로컬 값만 바꾸면 영어로 되돌아온다(첫 실행 실측).
    await page.setViewport({ width: 1440, height: 900 });
    await api('PUT', `/api/users/${uid}`, token, { language: 'ko' });
    await page.evaluate(() => { localStorage.setItem('i18nextLng', 'ko'); });
    await page.goto(`${BASE}/business/settings/plan`, { waitUntil: 'networkidle2' }).catch(() => {});
    await waitFor(page, () => !!document.querySelector('[data-testid="plan-billing-country"]'));
    await page.evaluate(() => {
      const b = document.querySelector('[data-testid="plan-billing-country"] button');
      if (b) b.click();
    });
    await waitFor(page, () => /\d원/.test((document.querySelector('[data-testid="plan-compare-grid"]') || {}).innerText || ''));
    const ko = await page.evaluate(comparisonText);
    add('billingcountry:한국어 + 한국 = 원', !/\d원/.test(ko), ko.slice(0, 120));
  } catch (e) {
    add('billingcountry:실행', 1, '🔴 ' + e.message);
  } finally {
    await browser.close().catch(() => {});
    // 시험 워크스페이스는 지운 것으로 표시(이름 [확인용] — 7일 뒤 정리 스크립트가 치운다)
    try {
      await sequelize.query("DELETE FROM payments WHERE business_id = ? AND status = 'pending'", { replacements: [bizId] });
      await sequelize.query('UPDATE businesses SET deleted_at = NOW() WHERE id = ?', { replacements: [bizId] });
    } catch { /* noop */ }
  }
  return { results };
}

module.exports = { run: async () => (await run()).results, name: 'billingcountry' };
