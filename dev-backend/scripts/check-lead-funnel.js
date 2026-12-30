#!/usr/bin/env node
// 상담·가입 깔때기 숫자 검사 (docs/START_CALL_DESIGN.md C) — 시험 사람 7명을 만들고 «만들기 전 → 뒤» 차이가 손으로 센 값과 같은지. 개발 DB 에서만, 끝나면 지운다.
//   node scripts/check-lead-funnel.js
require('dotenv').config();
if (process.env.NODE_ENV === 'production') { console.error('운영에서는 돌리지 않는다'); process.exit(2); }
const { sequelize } = require('../config/database');
const M = require('../models');
const F = require('../services/leadFunnel');
const MARK = 'zzfunnel'; const H = 3600000; const D = 24 * H;
const q = async (sql, r = []) => (await sequelize.query(sql, { replacements: r }))[0];
let n = 0; let bad = 0;
const eq = (name, got, want) => { n += 1; const p = JSON.stringify(got) === JSON.stringify(want); if (!p) bad += 1; console.log(`${p ? 'PASS' : 'FAIL'} ${name}${p ? '' : ` — ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`}`); };
async function clean() {
  const b = (await q(`SELECT id FROM businesses WHERE slug LIKE '${MARK}%'`)).map((x) => x.id);
  if (b.length) for (const t of ['payments', 'tasks', 'audit_logs', 'business_members']) await q(`DELETE FROM ${t} WHERE business_id IN (?)`, [b]);
  await q(`DELETE la FROM lead_attributions la JOIN contact_inquiries c ON c.id = la.lead_id AND la.lead_kind = 'inquiry' WHERE c.from_email LIKE '${MARK}%'`);
  await q(`DELETE FROM contact_inquiries WHERE from_email LIKE '${MARK}%'`);
  if (b.length) await q('DELETE FROM businesses WHERE id IN (?)', [b]);
  await q(`DELETE FROM users WHERE email LIKE '${MARK}%'`);
}
const now = Date.now(); const T0 = F.weekStart(now) - 7 * 7 * D + 10 * H;   // 7주 전 월요일 10시 — 8주 창 안, 유료 성숙(37일) 지남
const at = (m, col, when) => q(`UPDATE ${m} SET created_at = ? WHERE id = ?`, [new Date(when), col]);
async function person(k, when) {
  const u = await M.User.create({ email: `${MARK}-${k}@example.com`, password_hash: 'x', name: k, status: 'active' });
  await at('users', u.id, when);
  const b = await M.Business.create({ slug: `${MARK}-${k}`, name: k, brand_name: k, owner_id: u.id });
  return { u, b };
}
async function task(p, when, over = {}) { const t = await M.Task.create({ business_id: p.b.id, title: 'zz', created_by: p.u.id, ...over }); await at('tasks', t.id, when); }
async function log(p, when, action = 'task.update') { await sequelize.query('INSERT INTO audit_logs (user_id, business_id, action, target_type, created_at) VALUES (?,?,?,?,?)', { replacements: [p.u.id, p.b.id, action, 'zz', new Date(when)] }); }
async function lead(k, when, details, over = {}) {
  const r = await M.ContactInquiry.create({ kind: 'onboarding_call', source: 'start_call', from_name: k, from_email: `${MARK}-${k}@example.com`, message: 'zz', status: 'new', details, ...over });
  await at('contact_inquiries', r.id, when); return r;
}
const slot = (when, call_status) => ({ mode: 'slot', start_at: new Date(when).toISOString(), call_status });

(async () => {
  await clean();
  const b0 = await F.funnel(now);
  // a: 상담 완료 → 가입 → 첫 부탁 → 2주째 → 유료
  const l = await lead('a', T0, slot(T0 + D, 'done'));
  await M.LeadAttribution.create({ lead_kind: 'inquiry', lead_id: l.id, touch: 'first', channel: 'utm:direct_invite' });
  const a = await person('a', T0 + 2 * D); await task(a, T0 + 3 * D, { created_via: 'manual' });
  await log(a, T0 + 10 * D); await log(a, T0 + 11 * D);
  await sequelize.query("INSERT INTO payments (business_id, kind, status, is_revenue, amount, currency, cycle, paid_at, created_at, updated_at) VALUES (?, 'plan', 'paid', 1, 1000, 'KRW', 'monthly', NOW(), NOW(), NOW())", { replacements: [a.b.id] }).catch((e) => { console.log('payments insert', e.message); throw e; });
  // b: 바로 가입, 9일째에 첫 부탁(창 밖) · 자동 행만 이틀 → 5·6 둘 다 아님
  const b = await person('b', T0); await task(b, T0 + 8 * D + H); await log(b, T0 + 9 * D, 'attendance.midnight_split'); await log(b, T0 + 10 * D, 'attendance.midnight_split');
  // c: 바로 가입, AI 초안 업무만 → 첫 부탁 아님. 사람 행 이틀 중 하루뿐 → 2주째 아님. 가입 뒤 앱에서 상담
  const c = await person('c', T0); await task(c, T0 + D, { created_via: 'ai_draft' }); await log(c, T0 + 9 * D); await log(c, T0 + 9 * D + H);
  await lead('c', T0 + 2 * D, slot(T0 + 3 * D, 'no_show'), { source: 'app_dashboard', from_user_id: c.u.id });
  // d: 바로 가입, 첫 부탁(첫날 붙여 넣기) · 2주째 이틀(한국 자정 전후) · 결제 없음
  const d = await person('d', T0); await task(d, T0 + D, { created_via: 'paste' }); const mid = F.weekStart(T0) + 10 * D; await log(d, mid - H); await log(d, mid + H);
  // e: 신청만, 안 옴 · 같은 사람이 두 번 신청(한 곳)  f: 취소(분모에서 빠짐)  g: 처리 안 함
  await lead('e', T0, slot(T0 + D, 'no_show')); await lead('e', T0 + H, slot(T0 + 2 * D, 'no_show'));
  await lead('f', T0, slot(T0 + D, 'canceled')); await lead('g', T0, slot(T0 + D, 'booked'));
  await lead('h', T0, slot(T0 + D, 'done'), { status: 'spam' });   // 스팸은 안 셈
  const r = await F.funnel(now);
  const w0 = b0.weeks[0]; const w = r.weeks[0];
  const df = (f) => f(w) - f(w0);
  eq('주 시작이 월요일', [w.from, new Date(`${w.from}T00:00:00Z`).getUTCDay()], [w.from, 1]);
  eq('2 신청 = a c e f g', df((x) => x.requests.n), 5);
  eq('2 앱 신청 1', df((x) => x.requests.app), 1);
  eq('3 완료 1 / 대상 4(a c e g · 취소 빠짐)', [df((x) => x.call_done.n), df((x) => x.call_done.base)], [1, 4]);
  eq('4 상담 길 1 · 바로 3(그중 상담 받음 1)', [df((x) => x.call.signups), df((x) => x.direct.signups), df((x) => x.direct.called)], [1, 3, 1]);
  eq('5 상담 길 1/1 · 바로 1/3', [df((x) => x.call.first_request.n), df((x) => x.call.first_request.base), df((x) => x.direct.first_request.n), df((x) => x.direct.first_request.base)], [1, 1, 1, 3]);
  eq('6 상담 길 1/1 · 바로 1/3', [df((x) => x.call.week2.n), df((x) => x.call.week2.base), df((x) => x.direct.week2.n), df((x) => x.direct.week2.base)], [1, 1, 1, 3]);
  eq('7 상담 길 1/1 · 바로 0/3', [df((x) => x.call.paid.n), df((x) => x.call.paid.base), df((x) => x.direct.paid.n), df((x) => x.direct.paid.base)], [1, 1, 0, 3]);
  const pr = (x, k) => x.blocked.pairs.find((p) => p.step === k); const dp = (k) => [pr(r, k).front - pr(b0, k).front, pr(r, k).back - pr(b0, k).back];
  eq('막힘 2→3 (상담 길만 a e g → a)', dp('call_done'), [3, 1]);
  eq('막힘 3→4', dp('signup'), [1, 1]); eq('막힘 4→5', dp('first_request'), [4, 2]); eq('막힘 5→6', dp('week2'), [2, 2]); eq('막힘 6→7', dp('paid'), [2, 1]);
  const ch = (x, g) => x.channels.rows.find((k) => k.group === g);
  eq('소개·직접 연락에 신청 1·가입 1·유료 1', ['requests', 'signups', 'paid'].map((k) => ch(r, 'referral')[k] - ch(b0, 'referral')[k]), [1, 1, 1]);
  eq('처리 안 한 상담 +1', r.pending.unhandled - b0.pending.unhandled, 1);
  const raw = JSON.stringify(r); eq('응답에 이메일 없음', raw.includes('@') || raw.includes(MARK), false);
  // 규칙(순수) — 동률이면 뒤쪽 · 3곳 미만은 후보 제외
  const mk = (first, week2, paid) => ({ at: now - 50 * D, owned: true, first, week2, paid });
  eq('동률 → 뒤쪽 단계', F.blockedStep({ leads: [], signups: [mk(false), mk(true, true, true), mk(true, true, true), mk(true, true, false)] }, 0, now).key, 'paid');
  eq('표본 2 → 보류', F.blockedStep({ leads: [], signups: [mk(false), mk(false)] }, 0, now).key, 'hold');
  eq('모두 넘어감 → 없음', F.blockedStep({ leads: [], signups: [mk(true, true, true), mk(true, true, true), mk(true, true, true)] }, 0, now).key, 'none');
  eq('유입 묶음', ['google', 'naver', 'naver:blog', 'l.threads.com', 'utm:threads', 'chatgpt.com', 'lab', 'direct', null, 'paid:google', 'wor-pro.com', 'utm:direct_invite', 'www.linkedin.com'].map(F.groupOf),
    ['search', 'search', 'article', 'sns', 'sns', 'ai', 'article', 'direct', 'direct', 'other', 'other', 'referral', 'sns']);
  eq('요약 본문에 두 길·막힌 단계', ['상담 뒤 가입', '바로 가입', '막힌 단계', '처리 안 한 상담'].every((s) => F.weeklyText(r).includes(s)), true);
  await clean();
  console.log(`${bad ? 'FAIL' : 'PASS'} ${n - bad}/${n}`); process.exit(bad ? 1 : 0);
})().catch(async (e) => { console.error('ERROR', e.message); await clean().catch(() => {}); process.exit(1); });
