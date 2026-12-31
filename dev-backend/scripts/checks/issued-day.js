#!/usr/bin/env node
// 청구서 발행일이 워크스페이스 날짜로 저장되는지 (2026-12-31 · services/invoiceIssuedAt · docs/INVOICE_DATE_EDIT_DESIGN.md)
//   한국 00~09시 발송분이 목록·PDF·통계에서 하루 이르고 회계용 엑셀만 맞던 것.
//   순수 계산 + 모델 훅(되돌리는 트랜잭션) + 실제 HTTP(3003, ws 7). 만든 청구서·시간대는 끝에 되돌린다. 외부 발송 없음.
//   사용: node scripts/checks/issued-day.js      대조군(고치기 전 식): ISSUED_CONTROL=1 → 빨강이어야 한다
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const M = require('../../models');
const { sequelize } = require('../../config/database');
const { dateStrInTz } = require('../../utils/datetime');
const S = require('../../services/invoiceIssuedAt');
const { parsePeriod, todayOf } = require('../../services/statsPeriod');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const WS = 7;
const CONTROL = process.env.ISSUED_CONTROL === '1';
const issuedAtFor = CONTROL ? (at) => new Date(at) : S.issuedAtFor;
let pass = 0; let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass += 1; else { fail += 1; console.log(`FAIL ${name}${detail !== undefined ? ' — ' + JSON.stringify(detail) : ''}`); }
};
const eq = (name, got, want) => check(name, JSON.stringify(got) === JSON.stringify(want), { got, want });
const utcDay = (v) => new Date(v).toISOString().slice(0, 10);

function pure() {
  const KST = 'Asia/Seoul';
  for (const [at, tz, want] of [
    ['2026-06-16T19:22:21Z', KST, '2026-06-17'], ['2026-07-01T14:59:59Z', KST, '2026-07-01'],
    ['2026-07-01T15:00:00Z', KST, '2026-07-02'], ['2026-07-02T00:00:00Z', KST, '2026-07-02'],
    ['2026-12-31T15:00:00Z', KST, '2027-01-01'], ['2026-01-31T15:30:00Z', KST, '2026-02-01'],
    ['2026-07-01T15:30:00Z', 'Asia/Kuala_Lumpur', '2026-07-01'], ['2026-07-01T16:00:00Z', 'Asia/Kuala_Lumpur', '2026-07-02'],
    ['2026-07-01T15:00:00Z', null, '2026-07-02'], ['2026-07-01T15:00:00Z', 'Bad/Zone', '2026-07-02'],
    ['2026-07-02T03:00:00Z', 'America/Los_Angeles', '2026-07-01'],
  ]) {
    const v = issuedAtFor(new Date(at), tz);
    eq(`저장값 ${at} ${tz} (목록·PDF·통계)`, utcDay(v), want);
    eq(`저장값 ${at} ${tz} (회계용 엑셀)`, dateStrInTz(v, KST), want);
  }
  // 통계 기간 — 한국 1월 1일 00:30
  const now = new Date('2026-12-31T15:30:00Z'); const today = todayOf(KST, now);
  eq('통계 오늘(한국 새벽)', today, '2027-01-01');
  const range = (range, t = today) => { const p = parsePeriod({ range }, t); return [p.from, p.to]; };
  eq('이번 달', range('month'), ['2027-01-01', '2027-01-01']);
  eq('지난달(해 넘김)', range('prev-month'), ['2026-12-01', '2026-12-31']);
  eq('30일', range('30d'), ['2026-12-02', '2027-01-01']);
  eq('분기', range('quarter', '2026-12-31'), ['2026-10-01', '2026-12-31']);
  eq('미국 저녁은 UTC 날짜 그대로', todayOf('America/New_York', new Date('2027-01-01T01:00:00Z')), '2027-01-01');
  const v = issuedAtFor(now, KST).getTime();
  const inside = ([f, t]) => v >= Date.parse(`${f}T00:00:00Z`) && v <= Date.parse(`${t}T23:59:59Z`);
  eq('새벽 발송분은 새 달 한 곳에만', [inside(range('month')), inside(range('prev-month')), inside(range('30d'))], [true, false, true]);
  // 타임라인 시각
  const n = new Date('2026-12-31T00:20:00Z');
  const ev = (i) => new Date(S.invoiceEventAt(i, n)).toISOString();
  eq('타임라인: 오늘 발송 → 보낸 시각', ev({ issued_at: '2026-12-31T12:00:00Z', sent_at: '2026-12-31T00:10:00Z' }), '2026-12-31T00:10:00.000Z');
  eq('타임라인: 지난달로 고친 건 → 고친 날짜', ev({ issued_at: '2026-11-03T12:00:00Z', sent_at: '2026-12-30T00:10:00Z' }), '2026-11-03T12:00:00.000Z');
  eq('타임라인: 오늘로 고친 건 → 미래로 안 감', ev({ issued_at: '2026-12-31T12:00:00Z', sent_at: '2026-12-01T00:10:00Z' }), n.toISOString());
  eq('타임라인: 옛 행 그대로', ev({ issued_at: '2026-06-16T19:22:21Z', sent_at: '2026-06-16T19:22:21Z' }), '2026-06-16T19:22:21.000Z');
  eq('타임라인: 초안은 만든 시각', ev({ createdAt: '2026-12-01T01:00:00Z' }), '2026-12-01T01:00:00.000Z');
  // 식이 두 벌이 되지 않게 — 청구서 발행일을 «지금» 으로 바로 넣는 코드 0건
  for (const f of ['routes/invoices.js', 'routes/invoice_dates.js', 'services/recurring_invoice.js', 'services/clientSubscriptionBilling.js', 'services/invoicePayments.js', 'services/invoiceCreate.js', 'services/overdue_handler.js', 'models/Invoice.js']) {
    const src = fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
    check(`${f} 에 issued_at = new Date() 없음`, !/(?<![a-z_])issued_at\s*[:=]\s*new Date\(/.test(src));
  }
}

async function hook(biz, uid) {
  const t = await sequelize.transaction();
  try {
    const mk = (x) => M.Invoice.create({ business_id: biz.id, invoice_number: `ISSUEDAY-${crypto.randomBytes(5).toString('hex')}`, title: '[카나리] 발행일', created_by: uid, grand_total: 1000, total_amount: 1000, subtotal: 1000, ...x }, { transaction: t });
    const get = async (i) => { await i.reload({ transaction: t }); return i.issued_at ? i.issued_at.toISOString() : null; };
    const dawn = new Date('2026-06-16T19:22:21Z');
    eq('훅: 자동 발송(sent_at 만)', await get(await mk({ status: 'sent', sent_at: dawn })), '2026-06-17T12:00:00.000Z');
    const c = await mk({ status: 'draft' });
    eq('훅: 초안은 비어 있음', await get(c), null);
    await sequelize.query('UPDATE invoices SET created_at = ? WHERE id = ?', { replacements: ['2026-06-16 19:22:21', c.id], transaction: t });
    await c.reload({ transaction: t }); await c.update({ status: 'overdue' }, { transaction: t });
    eq('훅: sent_at 없으면 만든 날(지금 아님)', await get(c), '2026-06-17T12:00:00.000Z');
    eq('훅: 취소는 비어 있음', await get(await mk({ status: 'canceled' })), null);
    const old = await mk({ status: 'sent', sent_at: dawn, issued_at: dawn });
    await old.update({ status: 'paid', paid_amount: 1000 }, { transaction: t });
    eq('훅: 옛 새벽 값은 그대로', await get(old), dawn.toISOString());
  } finally { await t.rollback(); }
}

// 정기청구 두 엔진 — 만들기 직전 값만 가로챈다(DB 에 안 씀 · 메일 없음)
async function engines() {
  const orig = M.Invoice.create; let got = null;
  M.Invoice.create = async (p) => { got = p; throw new Error('CANARY_STOP'); };
  const stop = async (fn) => { got = null; try { const r = await fn(); return { skipped: r }; } catch (e) { if (e.message !== 'CANARY_STOP') throw e; return got; } };
  try {
    const pcs = await M.ProjectClient.findAll({ where: { client_id: { [require('sequelize').Op.ne]: null } }, order: [['id', 'DESC']], limit: 100 });
    let pc = null; let proj = null;
    for (const x of pcs) {
      proj = await M.Project.findByPk(x.project_id);
      if (proj && await M.Client.findByPk(x.client_id)) { pc = x; break; }
    }
    if (!pc) throw new Error('미측정 — 고객이 붙은 프로젝트가 없다');
    const today = new Date(); const cl = await M.Client.findByPk(pc.client_id);
    const day = async (bid) => S.dayInTz(new Date(), (await M.Business.findByPk(bid)).timezone);
    const { billOneProject } = require('../../services/recurring_invoice');
    const { billOneSubscription } = require('../../services/clientSubscriptionBilling');
    for (const mode of ['auto', 'draft_review']) {
      proj.set({ monthly_fee: 1000, auto_invoice_mode: mode, last_auto_invoice_at: null });
      const p = await stop(() => billOneProject(proj, new Date('2099-01-05T00:00:00Z')));
      eq(`월정액 ${mode}`, p.issued_at ? p.issued_at.toISOString() : p.issued_at, mode === 'auto' ? `${await day(proj.business_id)}T12:00:00.000Z` : null);
      const sub = { id: 999999999, business_id: cl.business_id, client_id: cl.id, auto_mode: mode, amount: 1000, currency: 'KRW', vat_rate: 10, tax_mode: 'exclusive', plan_name: 'x', interval: 'month', next_billing_at: '2099-01-05', due_days: 14 };
      const s = await stop(() => billOneSubscription(sub, today));
      eq(`구독 ${mode}`, s.issued_at ? s.issued_at.toISOString() : s.issued_at, mode === 'auto' ? `${await day(cl.business_id)}T12:00:00.000Z` : null);
    }
  } finally { M.Invoice.create = orig; }
}

function devCode(as) {
  const b64u = (b) => Buffer.from(b).toString('base64url');
  const payload = b64u(JSON.stringify({ as, scope: { ws: WS }, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
  return `v1.${payload}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(payload).digest())}`;
}
let tok = null;
async function api(m, p, b) {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Workspace-Id': String(WS), ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: b ? JSON.stringify(b) : undefined });
  return [r.status, await r.json().catch(() => null)];
}

async function http(biz) {
  const ids = []; const tz0 = biz.timezone;
  // 지금 이 순간 UTC 와 날짜가 다른 시간대 — 낮에 돌려도 «새벽 발송» 이 재현된다
  const tz = new Date().getUTCHours() >= 10 ? 'Pacific/Kiritimati' : 'Pacific/Pago_Pago';
  try {
    await biz.update({ timezone: tz });
    const day = dateStrInTz(new Date(), tz);
    check('시험 시간대가 UTC 와 다른 날짜', day !== utcDay(new Date()), day);
    const draft = async () => {
      const [s, j] = await api('POST', `/api/invoices/${WS}`, { title: '[카나리] 발행일', recipient_business_name: '[카나리]', items: [{ description: 'x', quantity: 1, unit_price: 1000 }], currency: 'KRW' });
      if (s >= 300) throw new Error(`초안 ${s} ${JSON.stringify(j)}`);
      ids.push(j.data.id); return j.data.id;
    };
    const read = async (id) => (await api('GET', `/api/invoices/${WS}/${id}`))[1].data;
    const statIssued = async () => { const [, j] = await api('GET', `/api/stats/${WS}/overview?range=30d`); const s = JSON.stringify(j.data.kpis || j.data); return s; };
    const before = await statIssued();
    const a = await draft();
    eq('발송 200', (await api('POST', `/api/invoices/${WS}/${a}/send`, { send_chat: false, send_email: false }))[0], 200);
    let r = await read(a);
    eq('발송: 발행일 = 그 회사 오늘', r.issued_at, `${day}T12:00:00.000Z`);
    check('발송: 보낸 시각은 실제 시각', Math.abs(Date.now() - new Date(r.sent_at)) < 60000, r.sent_at);
    check('발송 직후 통계 발행액에 들어감', (await statIssued()) !== before);
    const b = await draft();
    eq('상태 변경 200', (await api('PATCH', `/api/invoices/${WS}/${b}/status`, { status: 'sent' }))[0], 200);
    eq('상태 변경: 발행일 = 그 회사 오늘', (await read(b)).issued_at, `${day}T12:00:00.000Z`);
    eq('결제 표시 200', (await api('PATCH', `/api/invoices/${WS}/${b}/status`, { status: 'paid' }))[0], 200);
    eq('결제 뒤에도 발행일 그대로', (await read(b)).issued_at, `${day}T12:00:00.000Z`);
    // 첫 결제일 비교 — 한국 새벽 입금(UTC 로는 전날)
    await biz.update({ timezone: 'Asia/Seoul' });
    await M.InvoicePayment.update({ paid_at: new Date('2026-12-15T16:30:00Z') }, { where: { invoice_id: b } });
    const put = (d) => api('PATCH', `/api/invoices/${WS}/${b}/dates`, { issued_at: d });
    const late = await put('2026-12-17');
    eq('입금 다음 날로는 못 고침', [late[0], late[1].first_paid_on], [400, '2026-12-16']);
    eq('새벽 입금 당일로 고침', (await put('2026-12-16'))[0], 200);
    const invB = await read(b);
    eq('고친 값 다시 읽기', invB.issued_at, '2026-12-16T12:00:00.000Z');
    // 회계용 엑셀 — 같은 날로 기간을 잡으면 그 청구서가 들어 있고 발행일 칸이 같은 날짜다
    const { buildAccountingFile } = require('../../services/accountingExport');
    const { sheets } = await buildAccountingFile(WS, { from: '2026-12-16', to: '2026-12-16', lang: 'ko' });
    eq('회계용 엑셀: 같은 날 · 같은 날짜', (sheets[0].rows.find((x) => x[1] === invB.invoice_number) || [])[0], '2026-12-16');
    const kp = (await api('GET', `/api/stats/${WS}/dashboard-kpis`))[1].data;
    eq('대시보드: 마지막 막대 = 이번 달 수금', kp.trend[5].revenue, kp.revenue.value);
  } finally {
    await biz.update({ timezone: tz0 });
    for (const id of ids) {
      await M.InvoicePayment.destroy({ where: { invoice_id: id } });
      await M.InvoiceItem.destroy({ where: { invoice_id: id } });
      await sequelize.query('DELETE FROM invoice_status_history WHERE invoice_id = ?', { replacements: [id] }).catch(() => null);
      await M.Invoice.destroy({ where: { id }, force: true }).catch((e) => console.log('정리 실패', id, e.message));
    }
  }
}

(async () => {
  pure();
  if (!CONTROL) {
    const biz = await M.Business.findByPk(WS);
    const [s, j] = await api('POST', '/api/auth/dev-login', { code: devCode('owner') });
    if (s !== 200) throw new Error(`dev-login ${s}`);
    tok = j.data.access_token || j.data.accessToken || j.data.token;
    await hook(biz, Number(j.data.user.id));
    await engines();
    await http(biz);
  }
  console.log(`발행일 검사 — 통과 ${pass} · 실패 ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
