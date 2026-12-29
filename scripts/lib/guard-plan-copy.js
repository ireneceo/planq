// 요금·한도 숫자 가드 — 공개 글(landing.json ko/en · llms.txt)이 dev-backend/config/plans.js 와 같은 숫자를 말하는가 (2026-12-24).
//   까닭: Pro 음성 기록 한도를 60→30시간으로 바꿨는데(D90) llms.txt 는 60시간 그대로였다 — AI 검색이 틀린 요금을 읽는다.
//   방식: 숫자가 들어가는 칸마다 plans.js 로 «있어야 할 글자» 를 만들고 그 글자가 없으면 실패.
//   새 문장에 요금 숫자를 적으면 CELLS 에 한 줄 더한다. 소개자료(PDF)는 plans.js 를 직접 읽는다 —
//     그래서 거꾸로 `brochure`·`brochurePage` 문구에 금액이 글자로 적혀 있으면 실패한다(자리표시 {{basic.price}} 를 쓴다).
//   양성 대조: node scripts/lib/guard-plan-copy.js --selftest
const fs = require('fs');
const path = require('path');

const MB = 1024 * 1024; const GB = 1024 * MB;
const size = (b) => (b >= GB ? `${b / GB}GB` : `${b / MB}MB`);
const num = (n) => Number(n).toLocaleString('en-US');

function expected(P) {
  const pl = P.PLANS; const L = (c) => pl[c].limits; const T = P.TRIAL_DAYS_BY_PLAN; const A = P.ADDONS; const U = P.TOPUPS;
  const codes = ['free', 'starter', 'basic', 'pro'];
  const cells = { ko: [], en: [] };
  const add = (lang, key, ...tokens) => cells[lang].push([key, tokens]);
  const krw = (n) => `₩${num(n)}`;
  const seat = (code, cur) => P.addonUnitPrice(A.member, code, cur);   // 추가 인원 단가는 요금제마다 다르다
  const st = pl.starter.price_monthly; const stMax = L('starter').members_max + P.addonMaxUnits(A.member, 'starter'); const ai = P.memberSeatAi('starter', 1);
  const note = (c, ko) => { const m = L(c).qnote_minutes_monthly; return m > 180 ? `${m / 60}${ko ? '시간' : ' hours'}` : `${m}${ko ? '분' : ' minutes'}`; };
  for (const c of codes) {
    const l = L(c); const k = `pricingPage.plans.${c}`; const free = c === 'free'; const inf = l.projects_max === Infinity;
    add('ko', `${k}.price`, free ? '₩0' : `${krw(pl[c].price_monthly.KRW)}/월`);
    add('en', `${k}.price`, free ? '$0' : `$${pl[c].price_monthly.USD}/mo`);
    const who = ['0', '1'];   // 멤버 줄 · 고객 줄
    if (['basic', 'pro'].includes(c)) {   // «N명째부터 1명당» — 기본 인원 + 1 과 그 요금제 단가(D116)
      add('ko', `${k}.features.0`, `${l.members_max + 1}명째부터 1명당 월 ${krw(seat(c, 'KRW'))}`); add('en', `${k}.features.0`, `$${seat(c, 'USD')}/mo each from the ${l.members_max + 1}th`);
      add('ko', 'pricingPage.addon.items.0.desc', `${pl[c].name} ${krw(seat(c, 'KRW'))}(${l.members_max + 1}명째부터)`); add('en', 'pricingPage.addon.items.0.desc', `${pl[c].name} $${seat(c, 'USD')} (from the ${l.members_max + 1}th`);
    }
    add('ko', `${k}.features.${who[0]}`, `멤버 ${l.members_max}명`);
    add('en', `${k}.features.${who[0]}`, `${l.members_max} member`);
    add('ko', `${k}.features.${who[1]}`, `고객 ${l.clients_max}명`);
    add('en', `${k}.features.${who[1]}`, `${l.clients_max} customers`);
    add('ko', `${k}.features.1`, inf ? '무제한' : `프로젝트 ${l.projects_max}개`);
    add('en', `${k}.features.1`, inf ? 'Unlimited' : `${l.projects_max} `);
    add('ko', `${k}.features.2`, ` ${size(l.storage_bytes)}`); add('en', `${k}.features.2`, `${size(l.storage_bytes)} `);
    add('ko', `${k}.features.3`, `월 ${num(l.cue_actions_monthly)}회`); add('en', `${k}.features.3`, ` ${num(l.cue_actions_monthly)} actions`);
    add('ko', `${k}.features.4`, `월 ${note(c, true)}`); add('en', `${k}.features.4`, ` ${note(c, false)}`);
    if (!free) { add('ko', `${k}.cta`, `${T[c]}일`); add('en', `${k}.cta`, `${T[c]}-day`); }
  }
  const all = (f) => codes.map(f).join(' / ');
  const cue = `Free ${num(L('free').cue_actions_monthly)} / Starter ${num(L('starter').cue_actions_monthly)} / Basic ${num(L('basic').cue_actions_monthly)} / Pro ${num(L('pro').cue_actions_monthly)}`;
  const w = P.CUE_ACTION_WEIGHTS;
  for (const lang of ['ko', 'en']) {
    add(lang, 'featuresPage.ai.cue.bullets.2', cue);
    add(lang, 'featuresPage.q.file.bullets.3', all((c) => size(L(c).storage_bytes)), all((c) => size(L(c).file_size_max_bytes)));
    for (const s of ['honeybook', 'dubsado', 'bonsai', 'alternatives']) {
      add(lang, `comparePages.${s}.rows.price.planq`, `$${pl.starter.price_monthly.USD}`, `$${pl.basic.price_monthly.USD}`, `$${pl.pro.price_monthly.USD}`,
        lang === 'ko' ? `(${L('basic').members_max}명)` : `(${L('basic').members_max} members)`, lang === 'ko' ? `(${L('pro').members_max}명)` : `(${L('pro').members_max} members)`);
    }
    add(lang, 'comparePages.dubsado.faq.a2', `$${pl.starter.price_monthly.USD}`);
    add(lang, 'comparePages.alternatives.faq.a2', `$${pl.starter.price_monthly.USD}`);
    add(lang, 'comparePages.bonsai.faq.a2', `$${pl.basic.price_monthly.USD}`, `$${pl.pro.price_monthly.USD}`);
  }
  add('ko', 'featuresPage.ai.cue.bullets.3', `= ${w.help}회`, `= ${w.docs_edit}회`, `= ${w.project_plan}회`);
  add('en', 'featuresPage.ai.cue.bullets.3', `= ${w.help} actions`, `= ${w.docs_edit}`, `= ${w.project_plan}`);
  add('ko', 'pricingPage.currencyNote', `$${pl.starter.price_monthly.USD} · $${pl.basic.price_monthly.USD} · $${pl.pro.price_monthly.USD}`);
  add('en', 'pricingPage.currencyNote', `${krw(pl.starter.price_monthly.KRW)} · ${krw(pl.basic.price_monthly.KRW)} · ${krw(pl.pro.price_monthly.KRW)}`);
  add('ko', 'pricingPage.faq.items.cancel.a', `${T.starter}일`, `${T.basic}일`); add('en', 'pricingPage.faq.items.cancel.a', `${T.starter} days`, `${T.basic} days`);
  add('ko', 'pricingPage.faq.items.team.a', `Basic은 ${L('basic').members_max}명`, `Pro는 ${L('pro').members_max}명`, `${T.basic}일`, `6명째부터 1명당 월 ${krw(seat('basic', 'KRW'))}`, `11명째부터 1명당 월 ${krw(seat('pro', 'KRW'))}`, `(15명이면 월 ${krw(pl.pro.price_monthly.KRW + 5 * seat('pro', 'KRW'))})`, `${stMax - 1}명까지 더할`, `${stMax + 1}명부터는 Basic`, `월 ${krw(pl.basic.price_monthly.KRW)}`, `월 ${krw(pl.pro.price_monthly.KRW)}`, krw(seat('starter', 'KRW')), krw(st.KRW + seat('starter', 'KRW')), krw(st.KRW + 2 * seat('starter', 'KRW')));
  add('en', 'pricingPage.faq.items.team.a', `Pro covers ${L('pro').members_max} for $${pl.pro.price_monthly.USD}`, `${T.basic}-day`, `${T.starter}-day`, `covers ${L('basic').members_max} people for $${pl.basic.price_monthly.USD}/mo, then $${seat('basic', 'USD')}/mo each from the 6th`, `$${seat('pro', 'USD')}/mo each from the 11th (15 people is $${pl.pro.price_monthly.USD + 5 * seat('pro', 'USD')}/mo)`, `up to ${stMax - 1} more`, `From ${stMax + 1} people`, `$${seat('starter', 'USD')}/mo`, `$${st.USD + seat('starter', 'USD')}`, `$${st.USD + 2 * seat('starter', 'USD')}`);
  add('ko', 'pricingPage.plans.starter.features.0', `${stMax - 1}명까지 추가 (1명당 월 ${krw(seat('starter', 'KRW'))})`); add('en', 'pricingPage.plans.starter.features.0', `add up to ${stMax - 1} more at $${seat('starter', 'USD')}/mo`);
  add('ko', 'pricingPage.addon.items.0.desc', krw(seat('starter', 'KRW')), `${stMax - 1}명까지`, `Cue ${ai.cue}회·음성 기록 ${ai.qnote}분`); add('en', 'pricingPage.addon.items.0.desc', `Starter $${seat('starter', 'USD')}`, `up to ${stMax - 1}`, `${ai.cue} Cue actions and ${ai.qnote} transcription minutes`);
  add('ko', 'pricingPage.seatNote', `Cue 월 ${ai.cue}회·음성 기록 월 ${ai.qnote}분`); add('en', 'pricingPage.seatNote', `${ai.cue} Cue actions and ${ai.qnote} transcription minutes`);
  add('ko', 'startPage.closingSub', `고객 ${L('free').clients_max}명`, `${T.starter}일`, `${T.basic}일`); add('en', 'startPage.closingSub', `${L('free').clients_max} customers`, `${T.starter} days`, `${T.basic} days`);
  for (const k of ['featuresPage.cta.sub', 'blogPage.cta.sub', 'aboutPage.cta.sub', 'pricingPage.cta.title']) add('ko', k, `고객 ${L('free').clients_max}명`);
  add('ko', 'detailsPage.closingSub', `고객 ${L('free').clients_max}명`, `${T.basic}일`); add('en', 'detailsPage.closingSub', `${L('free').clients_max} customers`, `${T.basic} days`);
  add('ko', 'adLanding.smallPrint', `고객 ${L('free').clients_max}명`, `${T.basic}일`); add('en', 'adLanding.smallPrint', `${L('free').clients_max} clients`, `${T.basic}-day`);
  const addon = [[1, A.storage_5gb.price_monthly], [2, U.cue_200_once.price], [3, A.clients_10.price_monthly], [4, U.qnote_5h.price]];
  for (const [i, p] of addon) { add('ko', `pricingPage.addon.items.${i}.price`, `${krw(p.KRW)}/`); add('en', `pricingPage.addon.items.${i}.price`, `$${p.USD}/`); }

  add('ko', 'pricingPage.addon.items.0.price', `${krw(Math.min(...['starter', 'basic', 'pro'].map((c) => seat(c, 'KRW'))))}부터`); add('en', 'pricingPage.addon.items.0.price', `From $${Math.min(...['starter', 'basic', 'pro'].map((c) => seat(c, 'USD')))}/`);
  const rec = (c) => (L(c).qnote_minutes_monthly > 180 ? `${L(c).qnote_minutes_monthly / 60} transcription hours` : `${L(c).qnote_minutes_monthly} transcription minutes`);
  const llms = [`- Free: $0 — ${L('free').members_max} person, ${L('free').clients_max} clients, ${L('free').projects_max} active projects, ${rec('free')} a month`,
    `- Starter: $${pl.starter.price_monthly.USD}/month — ${L('starter').members_max} person (up to ${stMax} at $${seat('starter', 'USD')} per extra person), ${L('starter').clients_max} clients, ${L('starter').projects_max === Infinity ? 'unlimited' : L('starter').projects_max} projects, ${rec('starter')} · ${T.starter}-day free trial`,
    ...['basic', 'pro'].map((c) => `- ${pl[c].name}: $${pl[c].price_monthly.USD}/month — ${L(c).members_max} people included, ${L(c).clients_max} clients, unlimited projects, ${rec(c)} · ${T[c]}-day free trial`),
    `- Add-ons: extra members $${seat('basic', 'USD')} each on Basic (from the ${L('basic').members_max + 1}th), $${seat('pro', 'USD')} each on Pro (from the ${L('pro').members_max + 1}th), $${A.clients_10.price_monthly.USD} per ${A.clients_10.unit} clients, $${A.storage_5gb.price_monthly.USD} per ${size(A.storage_5gb.unit)} storage (monthly)`,
    `- One-time top-ups: $${U.qnote_5h.price.USD} per ${U.qnote_5h.units / 60} transcription hours, $${U.cue_200_once.price.USD} per ${U.cue_200_once.units} AI actions (no auto-renewal)`,
    `무료 플랜(${L('free').members_max}명) · 무료 체험(혼자 ${T.starter}일 · 팀 ${T.basic}일)`];
  return { cells, llms };
}

const MONEY = /[₩$]\s?\d|\d[\d,]*\s?원/;
// 요금표에 다시 쓰지 않는 말(2026-12-28 D134) — 인원 범위는 기본 인원·추가 방식과 어긋나고, «더 저렴» 은 4·5명 총액에서 거짓이다
const BANNED = /[15]\s?[~–-]\s?(?:3|5|10)\s?(?:명|people|members)|teams of 1[–-]5|최대 3명|더 저렴|더 싸|cheaper/;
function bannedWords(sources) {
  const out = [];
  const walk = (v, key) => { if (typeof v === 'string') { if (BANNED.test(v)) out.push(`${key}: 요금 안내에 쓰지 않는 말 · «${v.slice(0, 60)}»`); } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${key}.${k}`); };
  for (const [k, v] of Object.entries(sources)) walk(v, k);
  return out;
}
/** 소개자료 문구에 글자로 박힌 금액 */
function hardMoney(landing, lang) {
  const out = [];
  const walk = (v, key) => {
    if (typeof v === 'string') { if (MONEY.test(v)) out.push(`landing(${lang}) ${key}: 금액을 글자로 적었다 — {{basic.price}} 같은 자리표시를 쓴다 · «${v.slice(0, 60)}»`); return; }
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${key}.${k}`);
  };
  for (const root of ['brochure', 'brochurePage']) { if (!landing[root]) out.push(`landing(${lang}) ${root} 없음`); else walk(landing[root], root); }
  return out;
}

/** → 어긋난 줄 목록(빈 배열 = 통과) */
function checkPlanCopy(root, { plans = require(path.join(root, 'dev-backend/config/plans.js')), llmsText = null } = {}) {
  const bad = []; let n = 0;
  const { cells, llms } = expected(plans);
  for (const lang of ['ko', 'en']) {
    const L = JSON.parse(fs.readFileSync(path.join(root, `dev-frontend/public/locales/${lang}/landing.json`), 'utf8'));
    n++; bad.push(...hardMoney(L, lang));
    const ns = (f) => JSON.parse(fs.readFileSync(path.join(root, `dev-frontend/public/locales/${lang}/${f}.json`), 'utf8'));
    n++; bad.push(...bannedWords({ [`landing(${lang}).pricingPage`]: L.pricingPage, [`plan(${lang})`]: ns('plan'), [`common(${lang}).limit`]: ns('common').limit, [`settings(${lang}).addon`]: ns('settings').addon,
      'plans.js': Object.fromEntries(Object.values(plans.PLANS).map((p) => [p.code, [p.target, p.target_ko]])) }));
    for (const [key, tokens] of cells[lang]) {
      const v = key.split('.').reduce((o, k) => (o == null ? undefined : o[k]), L);
      if (typeof v !== 'string') { bad.push(`landing(${lang}) ${key} 없음 — 칸을 옮겼으면 scripts/lib/guard-plan-copy.js 도 고친다`); continue; }
      for (const t of tokens) { n++; if (!v.includes(t)) bad.push(`landing(${lang}) ${key}: «${t.trim()}» 이 없다 — plans.js 와 다름 · 지금 «${v.slice(0, 90)}»`); }
    }
  }
  const text = llmsText == null ? fs.readFileSync(path.join(root, 'dev-frontend/public/llms.txt'), 'utf8') : llmsText;
  n++; bad.push(...directAddonPrice(root));
  for (const line of llms) { n++; if (!text.includes(line)) bad.push(`llms.txt 에 이 줄이 없다: ${line}`); }
  return { bad, n };
}
/** 추가 구매 단가를 직접 읽는 코드 — 요금제마다 단가가 다르므로 plans.addonUnitPrice 로만 읽는다(직접 읽으면 Starter 가 4,900원으로 청구된다) */
const DIRECT = /(?:ADDONS\.\w+|\baddon|\bitem)\.price_monthly\s*(?:&&|\?\.|\[|\.)|\ba\.price_monthly\b/;
function directAddonPrice(root, extra = []) {
  const hits = []; const base = path.join(root, 'dev-backend');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p); return; }
    if (e.name.endsWith('.js')) scan(path.relative(root, p), fs.readFileSync(p, 'utf8'));
  });
  const scan = (name, src) => src.split('\n').forEach((l, i) => { const c = l.replace(/^\s*\/\/.*|\s\/\/ .*$/, ''); if (DIRECT.test(c)) hits.push(`${name}:${i + 1} 추가 구매 단가를 직접 읽는다 — addonUnitPrice(addon, 요금제, 통화) 를 쓴다`); });
  for (const d of ['routes', 'services', 'utils']) if (fs.existsSync(path.join(base, d))) walk(path.join(base, d));
  extra.forEach(([n, s]) => scan(n, s));
  return hits;
}
module.exports = { checkPlanCopy, directAddonPrice };

if (require.main === module) {
  const root = path.join(__dirname, '../..');
  const now = checkPlanCopy(root);
  console.log(`숫자 ${now.n}개 · 어긋남 ${now.bad.length}`); now.bad.forEach((b) => console.log('  ✗', b));
  let rc = now.bad.length ? 1 : 0;
  if (process.argv.includes('--selftest')) {
    const text = fs.readFileSync(path.join(root, 'dev-frontend/public/llms.txt'), 'utf8').replace('30 transcription hours', '60 transcription hours');
    const a = checkPlanCopy(root, { llmsText: text }).bad.length;
    const src = require(path.join(root, 'dev-backend/config/plans.js'));
    const p2 = { ...src, PLANS: { ...src.PLANS, basic: { ...src.PLANS.basic, price_monthly: { KRW: 45000, USD: 45 } } } };
    const b = checkPlanCopy(root, { plans: p2 }).bad.length;
    const c = ['월 39,000원', '$39 a month', '₩39,000', '{{basic.price}}', 'SK는 지원'].map((x) => hardMoney({ brochure: { x }, brochurePage: {} }, 'ko').length).join('');
    console.log(`양성 대조 — llms 를 60 으로: ${a}건 · Basic 요금을 바꾸면: ${b}건 · 소개자료에 금액 글자: ${c}(11100 이어야)`);
    const d = directAddonPrice(root, [['x.js', 'const u = addon.price_monthly[currency];']]).length; console.log(`단가 직접 읽기 대조: ${d}(1 이어야)`);
    const e = ['1인 사업자·작은 팀 (1~3명)', '에이전시 (5~10명)', 'small teams (1–3 people)', '1 (최대 3명)', 'Basic 이 더 저렴해요', '멤버 1명 · 2명까지 추가'].map((x) => bannedWords({ x }).length).join(''); console.log(`쓰지 않는 말 대조: ${e}(111110 이어야)`); if (e !== '111110') rc = 1;
    if (a !== 1 || b < 8 || c !== '11100' || d !== 1) { console.log('FAIL 대조군이 안 잡힌다'); rc = 1; }
  }
  process.exit(rc);
}
