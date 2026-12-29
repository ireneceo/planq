// 구글 검색광고 측정 검사 — 판정 식 검산 · 보고서 읽기 · 사건 비콘 · 성과 표 (2026-12-29 · docs/ads/GOOGLE_SEARCH_2W_DESIGN.md)
//   cd dev-backend && node scripts/check-ad-keywords.js   (개발 서버만 · 시험 캠페인 zz_check_kw 를 만들고 지운다 · AI·메일 0)
require('dotenv').config();
if (process.env.NODE_ENV === 'production') { console.error('개발 서버에서만'); process.exit(1); }
const jwt = require('jsonwebtoken');
const { sequelize } = require('../config/database');
const V = require('../services/adVerdicts');
const I = require('../services/adKeywordImport');
const { adPerformance } = require('../services/adPerformanceStats');
const adTouch = require('../services/adTouch');

const C = 'zz_check_kw'; const API = 'http://localhost:3003'; const D = '2020-01-10';
let bad = 0; let n = 0;
const ok = (name, cond, got) => { n += 1; if (!cond) bad += 1; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ` — ${JSON.stringify(got)}`}`); };
const q = async (sql, r = []) => (await sequelize.query(sql, { replacements: r }))[0];
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
const code = (f) => { try { f(); return null; } catch (e) { return e.code; } };

async function clean() {
  for (const t of ['ad_campaigns', 'ad_keywords', 'ad_keyword_stats', 'ad_spend', 'landing_ad_events', 'landing_ad_visits', 'landing_ad_visitors']) await q(`DELETE FROM ${t} WHERE campaign = ?`, [C]);
  await q('DELETE FROM lead_attributions WHERE campaign = ?', [C]);
  await q("DELETE FROM contact_inquiries WHERE from_email LIKE 'zzkw%@example.com'");
  await q("DELETE a FROM signup_attributions a JOIN users u ON u.id = a.user_id WHERE u.email LIKE 'zzkw%@example.com'");
  await q("DELETE FROM users WHERE email LIKE 'zzkw%@example.com'");
}

(async () => {
  await clean();
  // ① 판정 — 검산 사례와 경계
  ok('검산① 순방문 24·머묾 6·전환 0 → 멈춤 후보', V.keywordVerdict({ visitors: 24, engaged: 6, conversions: 0 }) === 'stop');
  ok('검산② 전환 1 → 유지', V.keywordVerdict({ visitors: 12, engaged: 7, conversions: 1 }) === 'keep');
  ok('경계 — 정확히 70% 는 멈춤 아님 · 19명도 아님', V.keywordVerdict({ visitors: 20, engaged: 6, conversions: 0 }) === 'insufficient' && V.keywordVerdict({ visitors: 19, engaged: 0, conversions: 0 }) === 'insufficient');
  const T = (o) => V.trialVerdict({ day: 14, spend: 150000, clicks: 60, visits: 51, visitors: 50, cta: 5, conversions: 0, calls: 0, ...o }).code;
  const tr = [T({ conversions: 3, calls: 1 }), T({ conversions: 3, calls: 0 }), T({ conversions: 1 }), T({ clicks: 100 }), T({}), T({ day: 7, cta: 1 }), T({ day: 7, cta: 3 }), T({ day: 3, visits: 30 }), T({ day: 3, visits: 42 }), T({ day: 6, cta: 0 })];
  ok('2주 판정 10경우', tr.join() === 'grow,repeat_once,stop,stop,not_enough_search,stop,continue,check_arrival,continue,continue', tr);

  // ② 보고서 읽기
  const KW = [{ source: 'google', campaign: C, adgroup: 'a', code: 'a01', keyword: '업무 관리 툴', match_type: 'phrase' }, { source: 'google', campaign: C, adgroup: 'c', code: 'c01', keyword: '견적서 프로그램', match_type: 'exact' }];
  const H = '일,캠페인,광고그룹,검색 키워드,검색 유형,통화 코드,노출수,클릭수,비용';
  const good = `검색 키워드 보고서\n"2020년 1월 10일 - 2020년 1월 10일"\n${H}\n${D},${C},a,"""업무 관리 툴""",구문 검색,KRW,"1,234",30,"₩75,000.40"\n${D},${C},c,[견적서 프로그램],일치 검색,KRW,200,30,"74,999.60"\n합계: 계정,,,,,,"1,434",60,"150,000"`;
  const p = I.planImport(I.parseReport(good), KW, 'google', today);
  ok('한국어 CSV — 제목·합계 줄 건너뛰고 숫자 읽기', p.summary.impressions === 1434 && p.summary.clicks === 60 && p.summary.cost === 150000 && p.keywords.length === 2, p.summary);
  const en = `Day\tCampaign\tAd group\tSearch keyword\tMatch type\tCurrency code\tImpr.\tClicks\tCost\n2020-01-10\t${C}\ta\t업무 관리 툴\tPhrase match\tKRW\t10\t--\t0\n2020-01-10\t${C}\ta\t업무 관리 툴\tPhrase match\tKRW\t5\t1\t100`;
  const pe = I.planImport(I.parseReport(en), KW, 'google', today);
  ok('영어 탭 파일 — 같은 키 두 줄은 더한다', pe.keywords.length === 1 && pe.summary.impressions === 15 && pe.summary.clicks === 1, pe.summary);
  const plan = (t) => code(() => I.planImport(I.parseReport(t), KW, 'google', today));
  const rej = [plan(good.replace('일,캠페인', '캠페인,캠페인2')), plan(good.replace(',KRW,200', ',USD,200')), plan(good.replace('[견적서 프로그램]', '[모르는 키워드]')), plan(good.split(D).join('2099-01-01')), plan(good.replace(',200,30,', ',이백,30,')), plan(`${H}\n`), plan('아무 글')];
  ok('거절 — 날짜 열 없음·달러·모르는 키워드·미래·숫자 아님·빈 파일·머리줄 없음', rej.join() === 'import_day_missing,import_currency,import_unknown_keyword,import_future,import_row_invalid,import_empty,import_header_missing', rej);

  // ③ 대장 + 실제 API
  for (const k of KW) await q('INSERT INTO ad_keywords (source,campaign,adgroup,code,keyword,match_type,created_at,updated_at) VALUES (?,?,?,?,?,?,NOW(),NOW())', [k.source, k.campaign, k.adgroup, k.code, k.keyword, k.match_type]);
  const [adm] = await q("SELECT id, email, platform_role FROM users WHERE email = 'admin@test.planq.kr'");
  const [own] = await q("SELECT id, email, platform_role FROM users WHERE email = 'owner@test.planq.kr'");
  const call = async (u, method, path, body) => {
    const r = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(u ? { Authorization: `Bearer ${jwt.sign({ userId: u.id, id: u.id, email: u.email, platform_role: u.platform_role }, process.env.JWT_SECRET, { expiresIn: '5m' })}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { s: r.status, j: await r.json().catch(() => null) };
  };
  const A = '/api/admin/ad-measurement';
  for (const [g, cr] of [['a', 'a-1'], ['c', 'c-1']]) { const r = await call(adm, 'POST', `${A}/campaigns`, { source: 'google', campaign: C, adgroup: g, creative: cr, landing_path: '/for/client-requests' }); if (g === 'a') ok('관리자 대장 등록', r.s < 300, r); }
  ok('권한 — 워크스페이스 대표 403 · 로그인 없음 401', (await call(own, 'POST', `${A}/keyword-import`, { source: 'google', text: good })).s === 403 && (await call(null, 'POST', `${A}/keyword-import`, { source: 'google', text: good })).s === 401);
  const count = async () => Number((await q('SELECT COUNT(*) n FROM ad_keyword_stats WHERE campaign = ?', [C]))[0].n);
  const pv = await call(adm, 'POST', `${A}/keyword-import`, { source: 'google', text: good });
  ok('미리보기는 아무것도 저장하지 않는다', pv.s === 200 && pv.j.data.applied === false && (await count()) === 0, pv);
  const bk = await call(adm, 'POST', `${A}/keyword-import`, { source: 'google', text: good.replace('[견적서 프로그램]', '[모르는 키워드]'), apply: true });
  ok('모르는 키워드 한 줄 → 400 · 저장 0', bk.s === 400 && bk.j.message === 'import_unknown_keyword' && (await count()) === 0, bk);
  await call(adm, 'PUT', `${A}/spend`, { spend_date: D, source: 'google', campaign: C, adgroup: 'a', amount_krw: 1, impressions: 1, clicks: 1, platform_conversions: 4 });
  for (let i = 0; i < 2; i += 1) await call(adm, 'POST', `${A}/keyword-import`, { source: 'google', text: good, apply: true });
  const sp = await q('SELECT adgroup, amount_krw, impressions, clicks, platform_conversions pc FROM ad_spend WHERE campaign = ? ORDER BY adgroup', [C]);
  ok('두 번 적용해도 키워드 2줄 · 그룹 광고비 = 파일 합 · 손으로 적은 전환 수 유지', (await count()) === 2 && sp.length === 2 && sp[0].amount_krw === 75000 && sp[0].impressions === 1234 && sp[0].pc === 4, sp);
  await call(adm, 'POST', `${A}/keyword-import`, { source: 'google', text: good.split('\n').filter((l) => !l.includes(',c,[')).join('\n'), apply: true });
  ok('같은 날 다시 — 빠진 그룹의 옛 광고비가 남지 않는다', (await count()) === 1 && Number((await q('SELECT COUNT(*) n FROM ad_spend WHERE campaign = ?', [C]))[0].n) === 1);
  await call(adm, 'POST', `${A}/keyword-import`, { source: 'google', text: good, apply: true });
  // 캠페인 전체 손입력과 겹침 — 막지 않으면 광고비가 두 배(Fable 2026-12-29 차단)
  ok('보고서를 올린 날 광고그룹 없는 손입력 → 409', (await call(adm, 'PUT', `${A}/spend`, { spend_date: D, source: 'google', campaign: C, adgroup: '', amount_krw: 50000 })).j.message === 'spend_overlap');
  const D2 = '2020-02-10'; const g2 = good.split(D).join(D2);
  const w = await call(adm, 'PUT', `${A}/spend`, { spend_date: D2, source: 'google', campaign: C, adgroup: '', amount_krw: 150000, clicks: 60 });
  const o1 = await call(adm, 'POST', `${A}/keyword-import`, { source: 'google', text: g2 }); const o2 = await call(adm, 'POST', `${A}/keyword-import`, { source: 'google', text: g2, apply: true });
  const sum = async () => Number((await q('SELECT SUM(amount_krw) s FROM ad_spend WHERE campaign = ? AND spend_date = ?', [C, D2]))[0].s);
  ok('광고그룹 없는 손입력이 있는 날 올리기 → 미리보기·적용 둘 다 거절 · 광고비 그대로', w.s < 300 && o1.j.message === 'import_overlap' && o2.j.message === 'import_overlap' && (await sum()) === 150000, { o1, o2 });
  await call(adm, 'DELETE', `${A}/spend/${w.j.data.id}`); const o3 = await call(adm, 'POST', `${A}/keyword-import`, { source: 'google', text: g2, apply: true });
  ok('그 줄을 지우면 올라가고 광고비는 한 번만', o3.s === 200 && (await sum()) === 150000, o3);
  ok('한글 날짜(2020년 1월 10일)도 읽는다', I.parseReport(good.split('\n').map((l) => l.replace(`${D},`, '2020년 1월 10일,')).join('\n'))[0].date === D);

  // ④ 사건 비콘(무인증)
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36 zzkw';
  const hit = (b, ua = UA, h = {}) => fetch(`${API}/api/landing-visits`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': ua, ...h }, body: JSON.stringify(b) }).then((r) => r.status);
  const u = (o = {}) => ({ source: 'google', medium: 'paid_search', campaign: C, content: 'a__a-1', term: 'a01', ...o });
  const P = '/for/client-requests'; const ev = () => q('SELECT term, event, adgroup FROM landing_ad_events WHERE campaign = ? ORDER BY event', [C]);
  const total = async () => Number((await q('SELECT COUNT(*) n FROM landing_ad_events'))[0].n);
  await hit({ p: P, u: u(), ev: 'engaged' });
  ok('방문 없이 온 머묾은 버린다', (await ev()).length === 0);
  const codes = [];
  codes.push(await hit({ p: P, r: '', u: u(), c: 'gclid' }), await hit({ p: P, u: u(), ev: 'cta_diag' }), await hit({ p: P, u: u(), ev: 'cta_diag' }), await hit({ p: P, r: '', u: u() }));
  const e1 = await ev();
  ok('진입 → visit · 버튼 → cta_diag + 머묾 · 되풀이해도 한 줄씩 · 늘 204', e1.map((x) => x.event).sort().join() === 'cta_diag,engaged,visit' && e1.every((x) => x.term === 'a01' && x.adgroup === 'a') && codes.every((s) => s === 204), { e1, codes });
  const before = await total();
  for (const [b, ua, h] of [[{ p: P, u: u(), ev: 'visit' }], [{ p: P, u: u(), ev: 'hack' }], [{ p: '/pricing', u: u(), ev: 'cta_signup' }], [{ p: P, u: u({ medium: 'social' }), ev: 'cta_signup' }], [{ p: P, u: u(), ev: 'cta_signup' }, 'Googlebot/2.1'], [{ p: P, u: u(), ev: ['cta_signup'] }]]) await hit(b, ua, h);
  ok('안 되는 것 6가지(이름·경로·광고 아님·로봇·배열) — 줄이 늘지 않는다', (await total()) === before);
  for (let i = 0; i < 8; i += 1) await hit({ p: P, r: '', u: u({ term: `rnd${i}` }) });
  const e2 = await ev();
  ok('대장에 없는 키워드 8가지 → «(unregistered)» 한 줄', e2.length === e1.length + 1 && e2.some((x) => x.term === '(unregistered)'), e2);

  // ⑤ 성과 표 — 검산③: ₩150,000 · 클릭 60 · 방문 51 · 신청 2 · 가입 1(한 사람 겹침) → 2명 · ₩75,000
  adTouch.invalidateRegistry();
  await q('DELETE FROM landing_ad_events WHERE campaign = ?', [C]);
  const evIns = (i, g, t, e) => q("INSERT INTO landing_ad_events (visit_date,visitor_hash,source,campaign,adgroup,term,event,creative,created_at,updated_at) VALUES (?,?,'google',?,?,?,?,?,NOW(),NOW())", [D, String(i).padStart(32, '0'), C, g, t, e, `${g}-1`]);
  for (let i = 0; i < 24; i += 1) { await evIns(i, 'a', 'a01', 'visit'); if (i < 6) await evIns(i, 'a', 'a01', 'engaged'); }
  for (let i = 100; i < 112; i += 1) { await evIns(i, 'c', 'c01', 'visit'); if (i < 107) await evIns(i, 'c', 'c01', 'engaged'); if (i < 102) await evIns(i, 'c', 'c01', 'cta_diag'); }
  await evIns(0, 'c', 'c01', 'visit');   // 한 사람이 두 그룹으로 — 캠페인에서는 한 명
  await q("INSERT INTO landing_ad_visits (visit_date,path,source,campaign,adgroup,creative,views,created_at,updated_at) VALUES (?,'/for/quotes-invoices/','google',?,'c','c-1',51,NOW(),NOW())", [D, C]);
  const lead = async (mail, src, st) => {
    const [id] = await sequelize.query("INSERT INTO contact_inquiries (from_name,from_email,message,source,status,created_at,updated_at) VALUES ('zz',?,'zz',?,?,?,?)", { replacements: [mail, src, st, `${D} 03:00:00`, `${D} 03:00:00`] });
    for (const t of ['first', 'last_paid']) await q("INSERT INTO lead_attributions (lead_kind,lead_id,touch,channel,source,medium,campaign,adgroup,creative,term,created_at) VALUES ('inquiry',?,?,'paid:google','google','paid_search',?,'c','c-1','c01',?)", [id, t, C, `${D} 03:00:00`]);
  };
  await lead('zzkw1@example.com', 'landing_contact:diagnosis_call', 'new'); await lead('ZZkw2@example.com', 'landing_contact', 'new'); await lead('zzkw3@example.com', 'landing_contact', 'spam');
  const cols = (await q('SHOW COLUMNS FROM users')).map((c) => c.Field);
  const [uid] = await sequelize.query(`INSERT INTO users (email,name${cols.includes('password_hash') ? ',password_hash' : ',password'},created_at,updated_at) VALUES ('zzkw1@example.com','zz','x',?,?)`, { replacements: [`${D} 04:00:00`, `${D} 04:00:00`] });
  for (const t of ['first', 'last_paid']) await q("INSERT INTO signup_attributions (user_id,touch,channel,source,medium,campaign,adgroup,creative,term,created_at) VALUES (?,?,'paid:google','google','paid_search',?,'c','c-1','c01',?)", [uid, t, C, `${D} 04:00:00`]);
  const r = await adPerformance({ from: '2020-01-05', to: '2020-01-15' });
  const c = r.rows.find((x) => x.level === 'campaign' && x.campaign === C) || {};
  ok('검산③ 전환 2명 · 전환 단가 75,000 · 도착률 85% · 신청 2(스팸 뺌) · 진단 1 · 가입 1', c.conversions === 2 && c.conversion_cost === 75000 && c.arrival_rate === 85 && c.leads === 2 && c.calls === 1 && c.signups === 1, c);
  ok('클릭률 4.2% · 클릭당 2,500 · 노출 1,434', c.impressions === 1434 && c.ctr === 4.2 && c.cpc === 2500, c);
  ok('두 그룹에 온 한 사람은 캠페인에서 한 명(36) · 이탈률 63.9%', c.ad_visitors === 36 && c.bounce_rate === 63.9 && c.cta === 2, c);
  const k = Object.fromEntries(r.keywords.filter((x) => x.campaign === C).map((x) => [x.code, x]));
  ok('키워드 a01 — 이탈 75% · 멈춤 후보', k.a01 && k.a01.bounce_rate === 75 && k.a01.verdict === 'stop' && k.a01.cost === 75000, k.a01);
  ok('키워드 c01 — 전환 2명 · 유지', k.c01 && k.c01.conversions === 2 && k.c01.verdict === 'keep' && k.c01.signups === 1, k.c01);
  ok('응답에 이메일이 없다', !/zzkw\d@/i.test(JSON.stringify(r)));
  const f = await adPerformance({ from: '2020-01-05', to: '2020-01-15', attr: 'first' });
  ok('첫 접점 기준도 같은 사람 수', (f.rows.find((x) => x.level === 'campaign' && x.campaign === C) || {}).conversions === 2);

  // ⑥ 진단 30분 신청 — 메일·알림은 가로채고(발송 0) 진짜 라우터로 접수한다
  const sent = {}; const mail = require('../services/emailService'); const pn = require('../services/platformNotify');
  mail.sendInquiryReceivedEmail = async (o) => { sent.mail = o; }; pn.notifyPlatformAdmins = async (o) => { sent.admin = o; };
  const express = require('express'); const app = express(); app.use(express.json()); app.use('/x', require('../routes/inquiries'));
  const srv = await new Promise((r) => { const x = app.listen(0, '127.0.0.1', () => r(x)); });
  const at = Date.now(); const tomorrow = new Date(at + 2 * 86400000).toISOString().slice(0, 10);
  const utm = { source: 'google', medium: 'paid_search', campaign: C, content: 'c__c-1', term: 'c01' };
  const rs = await fetch(`http://127.0.0.1:${srv.address().port}/x`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'onboarding_call', source: 'landing_contact:diagnosis_call', from_name: '시험', from_email: 'zzkw9@example.com', timezone: 'Asia/Seoul', details: { slots: [{ date: tomorrow, part: 'morning' }], topics: ['workflow'] }, touches: { first: { r: '', u: utm, c: 'gclid', p: '/for/quotes-invoices/', at }, last_paid: { r: '', u: utm, c: 'gclid', p: '/for/quotes-invoices/', at } } }) });
  await new Promise((r) => { setTimeout(r, 1200); }); srv.close();
  const [la] = await q("SELECT la.term, la.channel, ci.source, ci.kind FROM contact_inquiries ci JOIN lead_attributions la ON la.lead_id = ci.id AND la.lead_kind='inquiry' AND la.touch='last_paid' WHERE ci.from_email='zzkw9@example.com'");
  ok('진단 신청 접수 → 키워드 c01 귀속 · 관리자 제목 «[업무 진단 30분]» · 확인 메일도 진단 문구', rs.status === 201 && la && la.term === 'c01' && la.channel === 'paid:google' && la.source === 'landing_contact:diagnosis_call' && /^\[업무 진단 30분\] /.test(sent.admin?.title || '') && sent.mail?.diagnosisCall === true, { s: rs.status, la, t: sent.admin?.title, b: rs.status === 201 ? null : await rs.text() });
})().catch((e) => { bad += 1; console.error('FAIL 멈춤', e.message, e.stack.split('\n')[1]); })
  .finally(async () => { await clean().catch((e) => { bad += 1; console.error('FAIL 정리', e.message); }); console.log(`\n${bad ? 'FAIL' : 'PASS'} ${n - bad}/${n}`); process.exit(bad ? 1 : 0); });
