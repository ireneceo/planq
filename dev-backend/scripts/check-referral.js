#!/usr/bin/env node
// 리퍼럴(추천) 회귀 검사 — dev DB + 실제 HTTP(3003) (2026-12-20 · 정책 docs/REFERRAL_PROPOSAL_2026-12-08.md §6 · D39)
//
// «제대로 작동하나» 를 숫자로 답하는 상시 검사(지우지 않는다 — 결제·할인 돈 흐름이 바뀌면 다시 돌린다).
//   1 코드        normalizeCode 경계 · ensureCode 멱등
//   2 귀속        링크 · 새 고객 아님 · 직원(자기 추천) · 같은 사업자번호 · 없는 코드 · 고객 계정 자동(client_invite) · 아무것도 없음
//   3 신규 혜택   inviteeOffer → 첫 청구 bonus_months 1 · 첫 결제 뒤 already_paid
//   4 조건        월 1번 = 그대로 · 같은 기간 두 번 = 그대로(양성 대조) · 두 번째 유료 기간 = qualifying(+14일 / 기간 시작 중 늦은 쪽) · 연간 1번
//   5 지급        processDue → rewarded · 추천한 곳 할인 +12개월 · 미결제 청구 −20% 반영 · 같은 입금자명 = held → 관리자 승인 +12 · 36개월 상한 · 환불 = signed_up 복귀
//   6 할인 줄     discountLine −20%(KRW·USD 반올림) · 기간 지남 = 없음 · keep = 유지
//   7 취소        revokeReward → −12개월
//   8 API         없는 코드 400 · 대표 200 · 멤버 403 · 응답에 추천받은 곳 이름 없음 · 관리자 목록 200 / 일반 403
//
// 만드는 것: 이름 «[확인용 referral] …» 의 사용자·워크스페이스·결제(가짜 주소 *.invalid — 메일은 emailBlockReason 이 막는다).
//   결제 확정(markPaymentPaid)은 부르지 않는다 — 플랫폼 관리자 알림·메일이 나간다. 결제 행을 직접 paid 로 넣고
//   markPaymentPaid 가 같은 트랜잭션에서 부르는 onPlanPaid 를 그대로 부른다(연결은 정적 확인 0).
//   ★ processDue 는 cron 과 같은 «지금» 으로만 부른다(앞당긴 시각을 주면 dev 의 다른 추천 건이 미리 지급된다).
//   끝에 만든 행을 전부 지운다.
// 사용: node scripts/check-referral.js
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const models = require('../models');
const { User, Business, BusinessMember, Client, Referral, ReferralCode, Payment, Subscription } = models;
const ref = require('../services/referral');
const { REFERRAL_POLICY: P } = require('../config/plans');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const DAY = 86400e3;
const TAG = '[확인용 referral]';
const RUN = crypto.randomBytes(3).toString('hex');
let fail = 0; let pass = 0;
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ' — ' + detail : ''}`);
  if (ok) pass += 1; else fail += 1;
}
const near = (a, b, ms = 5 * 60e3) => a && b && Math.abs(new Date(a).getTime() - new Date(b).getTime()) <= ms;
const ymd = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
function addMonths(d, n) {   // services/referral.addMonths 와 같은 규칙(그 달 마지막 날로 맞춤)
  const x = new Date(d); const day = x.getUTCDate();
  x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() + n);
  const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
  x.setUTCDate(Math.min(day, last));
  return x;
}

const made = { users: [], businesses: [] };
async function mkUser(label) {
  const u = await User.create({
    email: `ref-${RUN}-${label}@check.invalid`, password_hash: 'x', name: `${TAG} ${label}`,
  });
  made.users.push(u.id);
  return u;
}
async function mkBiz(owner, label, extra = {}, transaction = null) {
  const b = await Business.create({
    name: `${TAG} ${label}`, brand_name: `${TAG} ${label}`, slug: `ref-check-${RUN}-${label}`.toLowerCase(),
    owner_id: owner.id, plan: 'starter', ...extra,
  }, { transaction });
  if (!transaction) made.businesses.push(b.id);
  return b;
}
async function paidPlan(biz, { cycle = 'monthly', paidAt, periodStart, payer = null, amount = 9900 }) {
  const sub = await Subscription.create({ business_id: biz.id, plan_code: 'starter', cycle, status: 'active', price: amount, currency: 'KRW' });
  return Payment.create({
    business_id: biz.id, subscription_id: sub.id, kind: 'plan', method: 'bank_transfer', status: 'paid',
    amount, currency: 'KRW', cycle, paid_at: paidAt, period_start: periodStart,
    period_end: addMonths(periodStart, cycle === 'yearly' ? 12 : 1), payer_name: payer, is_revenue: false,
  });
}
async function planPaidHook(bizId) {   // markPaymentPaid 안의 그 한 줄과 같은 호출
  const t = await sequelize.transaction();
  try { await ref.onPlanPaid({ businessId: bizId, transaction: t }); await t.commit(); } catch (e) { await t.rollback(); throw e; }
  return Referral.findOne({ where: { invitee_business_id: bizId } });
}
async function attachReferral(referrer, inviteeOwner, label) {
  const code = await ref.ensureCode(referrer.id);
  const t = await sequelize.transaction();
  const biz = await Business.create({
    name: `${TAG} ${label}`, brand_name: `${TAG} ${label}`, slug: `ref-check-${RUN}-${label}`.toLowerCase(), owner_id: inviteeOwner.id, plan: 'starter',
  }, { transaction: t });
  const r = await ref.attributeNewWorkspace({ business: biz, userId: inviteeOwner.id, code: code.code, transaction: t });
  await t.commit();
  made.businesses.push(biz.id);
  return { biz, r };
}

function devCode(as, ws) {
  const S = process.env.DEV_LOGIN_SECRET;
  const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payload = b64u(JSON.stringify({ as, scope: ws ? { ws } : {}, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
  return `v1.${payload}.${b64u(crypto.createHmac('sha256', S).update(payload).digest())}`;
}
async function api(tok, m, p, b) {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch { /* */ }
  return [r.status, j, text];
}
async function login(as, ws) {
  const [s, j] = await api(null, 'POST', '/api/auth/dev-login', { code: devCode(as, ws) });
  if (s !== 200) throw new Error(`dev-login ${as} ${s}`);
  return j.data.access_token || j.data.accessToken || j.data.token;
}

async function cleanup() {
  const bizIds = made.businesses;
  const userIds = made.users;
  if (bizIds.length) {
    const refIds = (await Referral.findAll({ where: { [Op.or]: [{ referrer_business_id: bizIds }, { invitee_business_id: bizIds }] }, attributes: ['id'] })).map((r) => r.id);
    const payIds = (await Payment.findAll({ where: { business_id: bizIds }, attributes: ['id'] })).map((p) => p.id);
    if (refIds.length) await sequelize.query("DELETE FROM audit_logs WHERE target_type = 'referral' AND target_id IN (:ids)", { replacements: { ids: refIds } });
    if (payIds.length) await sequelize.query("DELETE FROM audit_logs WHERE target_type = 'payment' AND target_id IN (:ids)", { replacements: { ids: payIds } });
    await sequelize.query('DELETE FROM audit_logs WHERE business_id IN (:ids)', { replacements: { ids: bizIds } });
    await Referral.destroy({ where: { [Op.or]: [{ referrer_business_id: bizIds }, { invitee_business_id: bizIds }] } });
    await Payment.destroy({ where: { business_id: bizIds } });
    await Subscription.destroy({ where: { business_id: bizIds } });
    await ReferralCode.destroy({ where: { business_id: bizIds } });
    await BusinessMember.destroy({ where: { business_id: bizIds } });
    await Client.destroy({ where: { business_id: bizIds } });
    await sequelize.query('DELETE FROM business_plan_history WHERE business_id IN (:ids)', { replacements: { ids: bizIds } }).catch(() => null);
    await sequelize.query('DELETE FROM notifications WHERE business_id IN (:ids)', { replacements: { ids: bizIds } }).catch(() => null);
    await sequelize.query('DELETE FROM businesses WHERE id IN (:ids)', { replacements: { ids: bizIds } });
  }
  if (userIds.length) await sequelize.query('DELETE FROM users WHERE id IN (:ids)', { replacements: { ids: userIds } });
}

async function main() {
  const now = new Date();

  // ── 1. 코드
  check('1 normalizeCode 소문자·공백·하이픈 → 대문자', ref.normalizeCode(' ab-cd ef7 ') === 'ABCDEF7');
  check('1 normalizeCode 5자 거절', ref.normalizeCode('ABCDE') === null);
  check('1 normalizeCode 17자 거절', ref.normalizeCode('A'.repeat(17)) === null);
  const owner = await mkUser('referrer');
  const R = await mkBiz(owner, 'referrer', { tax_id: '123-45-67890' });
  const c1 = await ref.ensureCode(R.id, owner.id);
  const c2 = await ref.ensureCode(R.id, owner.id);
  check('1 ensureCode 멱등(두 번 = 같은 코드)', c1.code === c2.code && /^[A-HJ-NP-Z2-9]{8}$/.test(c1.code), c1.code);

  // ── 2. 귀속 — 한 트랜잭션에서 보고 되돌린다
  const uNew = await mkUser('new');
  const uRepeat = await mkUser('repeat');
  const uStaff = await mkUser('staff');
  const uTax = await mkUser('tax');
  const uClient = await mkUser('client');
  const uNone = await mkUser('none');
  const uBad = await mkUser('bad');
  const oldBiz = await mkBiz(uRepeat, 'repeat-old');
  await BusinessMember.create({ business_id: R.id, user_id: uStaff.id, role: 'member' });
  await Client.create({ business_id: R.id, user_id: uClient.id, display_name: `${TAG} client`, status: 'active' });
  {
    const t = await sequelize.transaction();
    try {
      const go = async (u, label, code, extra = {}) => {
        const b = await Business.create({ name: `${TAG} ${label}`, slug: `ref-check-${RUN}-t-${label}`, owner_id: u.id, plan: 'starter', ...extra }, { transaction: t });
        return ref.attributeNewWorkspace({ business: b, userId: u.id, code, transaction: t });
      };
      let a = await go(uNew, 'new', c1.code.toLowerCase());
      check('2 새 사람 + 링크 코드(소문자) → 귀속 link·signed_up', a.attributed && a.referral.source === 'link' && a.referral.status === 'signed_up' && a.referral.referrer_business_id === R.id);
      a = await go(uRepeat, 'repeat', c1.code);
      check('2 이미 워크스페이스 가진 사람 → not_new_customer', !a.attributed && a.reason === 'not_new_customer', a.reason);
      a = await go(uStaff, 'staff', c1.code);
      check('2 추천한 곳 직원 → self', !a.attributed && a.reason === 'self', a.reason);
      a = await go(uTax, 'tax', c1.code, { tax_id: '1234567890' });
      check('2 같은 사업자번호(하이픈 달라도) → same_tax_id', !a.attributed && a.reason === 'same_tax_id', a.reason);
      a = await go(uBad, 'badcode', 'ZZZZZZZZ');
      check('2 없는 코드 → code_not_found', !a.attributed && a.reason === 'code_not_found', a.reason);
      a = await go(uClient, 'client', null);
      check('2 코드 없이 우리 고객 계정 → client_invite 자동', a.attributed && a.referral.source === 'client_invite' && a.referral.referrer_business_id === R.id);
      a = await go(uNone, 'none', null);
      check('2 코드·고객 관계 없음 → none', !a.attributed && a.reason === 'none', a.reason);
    } finally { await t.rollback(); }
  }
  void oldBiz;

  // ── 3. 신규 혜택
  const uI1 = await mkUser('i1');
  const { biz: I1, r: a1 } = await attachReferral(R, uI1, 'i1');
  check('3 귀속 커밋', a1.attributed, a1.reason);
  let offer = await ref.inviteeOffer(I1.id);
  check('3 inviteeOffer available · 1개월', offer.available && offer.bonus_months === P.invitee_bonus_months, JSON.stringify(offer));
  const billing = require('../services/billing');
  const pend = await billing.createPendingSubscription({ businessId: I1.id, planCode: 'starter', cycle: 'monthly', userId: uI1.id });
  check('3 첫 청구 구독 bonus_months = 1', Number(pend.subscription.bonus_months) === 1, pend.subscription.bonus_months);
  check('3 추천받은 곳 청구에 추천 할인 줄 없음', !(pend.payment.line_items || []).some((l) => l.kind === 'referral_discount'));
  await Payment.destroy({ where: { id: pend.payment.id } });
  await Subscription.destroy({ where: { id: pend.subscription.id } });

  // ── 4. 조건
  await paidPlan(I1, { paidAt: new Date(now - 40 * DAY), periodStart: new Date(now - 40 * DAY), payer: 'I1입금' });
  let r1 = await planPaidHook(I1.id);
  check('4 월 결제 1번 → signed_up 유지', r1.status === 'signed_up', r1.status);
  offer = await ref.inviteeOffer(I1.id);
  check('4 첫 결제 뒤 신규 혜택 already_paid', !offer.available && offer.reason === 'already_paid', offer.reason);
  const dup = await paidPlan(I1, { paidAt: new Date(now - 39 * DAY), periodStart: new Date(now - 40 * DAY), payer: 'I1입금' });
  r1 = await planPaidHook(I1.id);
  check('4 같은 기간 두 번 결제 → 조건 아님(양성 대조 B1)', r1.status === 'signed_up', r1.status);
  await Payment.destroy({ where: { id: dup.id } });
  const p2 = await paidPlan(I1, { paidAt: new Date(now - 10 * DAY), periodStart: new Date(now - 10 * DAY), payer: 'I1입금' });
  r1 = await planPaidHook(I1.id);
  check('4 두 번째 유료 기간 → qualifying', r1.status === 'qualifying', r1.status);
  check('4 qualify_at = 결제 +14일', near(r1.qualify_at, new Date(p2.paid_at.getTime() + P.qualify_hold_days * DAY)), ymd(r1.qualify_at));
  let st = await ref.processDue(new Date());
  r1 = await Referral.findByPk(r1.id);
  check('4 기한 전 processDue → 지급 안 함', r1.status === 'qualifying', `${r1.status} ${JSON.stringify(st)}`);
  // 미리 낸 달: 기간 시작이 결제 +14 보다 늦으면 기간 시작
  const uY = await mkUser('yearly');
  const { biz: IY } = await attachReferral(R, uY, 'yearly');
  const py = await paidPlan(IY, { cycle: 'yearly', paidAt: new Date(now - 2 * DAY), periodStart: new Date(now.getTime() + 20 * DAY), amount: 99000 });
  const ry = await planPaidHook(IY.id);
  check('4 연간 1번 → qualifying', ry.status === 'qualifying', ry.status);
  const pyDb = await Payment.findByPk(py.id);
  check('4 체험 중 연간(기간 시작이 늦음) → qualify_at = 기간 시작', near(ry.qualify_at, py.period_start), `qualify ${ymd(ry.qualify_at)} · 기간 시작 ${ymd(pyDb.period_start)} · 결제 ${ymd(pyDb.paid_at)}`);

  // ── 5. 지급
  // 추천한 곳의 미결제 청구 — 지급 때 −20% 가 실리는지
  const rPend = await billing.createPendingSubscription({ businessId: R.id, planCode: 'starter', cycle: 'monthly', userId: owner.id });
  const before = Number(rPend.payment.amount);
  await p2.update({ paid_at: new Date(now - 20 * DAY), period_start: new Date(now - 12 * DAY) });
  r1 = await planPaidHook(I1.id);
  check('5 qualify_at 지남', new Date(r1.qualify_at) <= new Date(), ymd(r1.qualify_at));
  st = await ref.processDue(new Date());
  r1 = await Referral.findByPk(r1.id);
  await R.reload();
  check('5 processDue → rewarded', r1.status === 'rewarded', `${r1.status} ${JSON.stringify(st)}`);
  check('5 추천한 곳 할인 끝 = 지금 +12개월', near(R.referral_discount_until, addMonths(new Date(), P.referrer_discount_months), 10 * 60e3), ymd(R.referral_discount_until));
  const rPay = await Payment.findByPk(rPend.payment.id);
  const dline = (rPay.line_items || []).find((l) => l.kind === 'referral_discount');
  check('5 미결제 청구에 «추천 할인 20%» 줄', !!dline && Number(dline.amount) === -Math.round(before * P.referrer_discount_pct / 100), JSON.stringify(dline));
  check('5 청구 금액 = 내역 합', Number(rPay.amount) === (rPay.line_items || []).reduce((a, l) => a + Number(l.amount || 0), 0), `${before} → ${rPay.amount}`);
  const audit = await sequelize.query("SELECT COUNT(*) n FROM audit_logs WHERE action = 'referral.rewarded' AND target_id = :id", { replacements: { id: r1.id }, type: 'SELECT' });
  check('5 감사 referral.rewarded 1줄', Number(audit[0].n) === 1, audit[0].n);
  // 같은 입금자명 → held → 관리자 승인
  await paidPlan(R, { paidAt: new Date(now - 50 * DAY), periodStart: new Date(now - 50 * DAY), payer: '홍길동' });
  const uH = await mkUser('held');
  const { biz: IH } = await attachReferral(R, uH, 'held');
  await paidPlan(IH, { paidAt: new Date(now - 45 * DAY), periodStart: new Date(now - 45 * DAY), payer: '홍 길동' });
  await paidPlan(IH, { paidAt: new Date(now - 20 * DAY), periodStart: new Date(now - 15 * DAY), payer: '홍길동' });
  let rh = await planPaidHook(IH.id);
  st = await ref.processDue(new Date());
  rh = await Referral.findByPk(rh.id);
  check('5 같은 입금자명(띄어쓰기 무시) → held same_payer', rh.status === 'held' && rh.hold_reason === 'same_payer', `${rh.status}/${rh.hold_reason}`);
  const untilBefore = new Date((await R.reload()).referral_discount_until);
  const g = await ref.grantReward(rh.id, { decidedBy: null });
  await R.reload();
  check('5 관리자 승인 → rewarded · 끝 +12개월(이어 붙임)', g.granted && near(R.referral_discount_until, addMonths(untilBefore, 12), 10 * 60e3), ymd(R.referral_discount_until));
  // 36개월 상한
  await R.update({ referral_discount_until: addMonths(new Date(), 30) });
  const uC = await mkUser('cap');
  const { biz: IC } = await attachReferral(R, uC, 'cap');
  await paidPlan(IC, { paidAt: new Date(now - 45 * DAY), periodStart: new Date(now - 45 * DAY) });
  await paidPlan(IC, { paidAt: new Date(now - 20 * DAY), periodStart: new Date(now - 15 * DAY) });
  let rc = await planPaidHook(IC.id);
  await ref.processDue(new Date());
  rc = await Referral.findByPk(rc.id);
  await R.reload();
  check('5 상한 — 30개월 남았는데 +12 → 36개월에서 멈춤', rc.status === 'rewarded' && near(R.referral_discount_until, addMonths(new Date(), P.referrer_max_months_ahead), 10 * 60e3), ymd(R.referral_discount_until));
  // 환불 → 다시 센다
  const uF = await mkUser('refund');
  const { biz: IF } = await attachReferral(R, uF, 'refund');
  await paidPlan(IF, { paidAt: new Date(now - 45 * DAY), periodStart: new Date(now - 45 * DAY) });
  const pf = await paidPlan(IF, { paidAt: new Date(now - 20 * DAY), periodStart: new Date(now - 15 * DAY) });
  let rf = await planPaidHook(IF.id);
  check('5 (환불 전) qualifying', rf.status === 'qualifying', rf.status);
  await pf.update({ status: 'refunded' });
  await ref.processDue(new Date());
  rf = await Referral.findByPk(rf.id);
  check('5 환불 뒤 processDue → signed_up 복귀(지급 0)', rf.status === 'signed_up' && !rf.qualify_at, rf.status);

  // ── 6. 할인 줄
  const fut = { referral_discount_until: addMonths(new Date(), 3) };
  const past = { referral_discount_until: new Date(Date.now() - DAY) };
  let l = ref.discountLine({ amount: 49000 }, fut, 'KRW');
  check('6 KRW 49,000 → −9,800', l && l.amount === -9800 && l.pct === 20, l && l.amount);
  l = ref.discountLine({ amount: 9 }, fut, 'USD');
  check('6 USD 9 → −1.8', l && Math.abs(l.amount + 1.8) < 1e-9, l && l.amount);
  check('6 기간 지남 → 줄 없음', ref.discountLine({ amount: 49000 }, past, 'KRW') === null);
  check('6 기간 지남 + keep(이미 실린 청구) → 유지', !!ref.discountLine({ amount: 49000 }, past, 'KRW', { keep: true }));
  check('6 할인 칸 비움(null) + keep → 없음', ref.discountLine({ amount: 49000 }, { referral_discount_until: null }, 'KRW', { keep: true }) === null);

  // ── 7. 취소
  const beforeRevoke = new Date((await R.reload()).referral_discount_until);
  const rv = await ref.revokeReward(rc.id, {});
  await R.reload();
  rc = await Referral.findByPk(rc.id);
  check('7 지급 취소 → void revoked · 끝 −12개월', rv.revoked && rc.status === 'void' && rc.void_reason === 'revoked' && near(R.referral_discount_until, addMonths(beforeRevoke, -12), 10 * 60e3), ymd(R.referral_discount_until));
  const rv2 = await ref.revokeReward(rc.id, {});
  check('7 두 번 취소 → 거절(status_void)', !rv2.revoked && rv2.reason === 'status_void', rv2.reason);

  // ── 8. API
  const tOwner = await login('owner', 6);
  const tMember = await login('member', 6);
  const tAdmin = await login('admin');
  let [s, j, text] = await api(tOwner, 'POST', '/api/businesses', { name: `${TAG} api`, industry: 'other', referral_code: 'ZZZZZZZZ' });
  check('8 없는 추천 코드로 워크스페이스 만들기 → 400 referral_code_not_found(안 만들어짐)', s === 400 && /referral_code_not_found/.test(text), s);
  const leak = await Business.count({ where: { name: `${TAG} api` } });
  check('8 위 400 에서 워크스페이스 0개', leak === 0, leak);
  [s, j, text] = await api(tOwner, 'GET', '/api/plan/6/referral');
  check('8 대표 GET /plan/6/referral 200 · 코드·건수', s === 200 && j.data && /^[A-Z0-9]{6,16}$/.test(j.data.code) && j.data.counts && j.data.path === `/r/${j.data.code}`, s);
  const inviteeNames = (await Business.findAll({ where: { id: (await Referral.findAll({ where: { referrer_business_id: 6 }, attributes: ['invitee_business_id'] })).map((x) => x.invitee_business_id) }, attributes: ['name', 'brand_name'] }))
    .flatMap((b) => [b.name, b.brand_name]).filter((x) => x && x.length >= 3);
  check('8 응답에 추천받은 곳 이름 없음(원문)', inviteeNames.every((n) => !text.includes(n)), `대조 이름 ${inviteeNames.length}개`);
  [s] = await api(tMember, 'GET', '/api/plan/6/referral');
  check('8 멤버 → 403', s === 403, s);
  [s] = await api(tOwner, 'GET', `/api/plan/${R.id}/referral`);
  check('8 남의 워크스페이스 → 403', s === 403, s);
  [s, j] = await api(tAdmin, 'GET', '/api/admin/referrals');
  check('8 관리자 목록 200 · 상태별 수', s === 200 && j.data && typeof j.data.counts.rewarded === 'number', s);
  [s] = await api(tOwner, 'GET', '/api/admin/referrals');
  check('8 일반 사용자 관리자 목록 → 403', s === 403, s);

  // ── 9. 연결(정적) — 결제 확정·청구·워크스페이스 만들기가 이 서비스를 부르는가
  const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  check('9 markPaymentPaid → onPlanPaid', /referral'\)\.onPlanPaid\(/.test(src('services/billing.js')));
  check('9 createPendingSubscription → inviteeOffer', /referral'\)\.inviteeOffer\(/.test(src('services/billing.js')));
  check('9 buildRenewalLines → discountLine', /referral'\)\.discountLine\(/.test(src('services/billing.js')));
  check('9 createWorkspace → attributeNewWorkspace', /attributeNewWorkspace\(/.test(src('services/workspaceCreate.js')));
  // 공개 화면(가입 띠·요금 안내) 숫자 사본 = 서버 정책
  const fe = fs.readFileSync(path.join(__dirname, '..', '..', 'dev-frontend/src/utils/referralPolicy.ts'), 'utf8');
  const feKeys = ['referrer_discount_pct', 'referrer_discount_months', 'referrer_max_months_ahead', 'invitee_bonus_months', 'invitee_offer_months', 'qualify_hold_days'];
  const diff = feKeys.filter((k) => { const m = fe.match(new RegExp(`${k}:\\s*(\\d+)`)); return !m || Number(m[1]) !== P[k]; });
  check('9 화면 사본 utils/referralPolicy.ts = REFERRAL_POLICY', diff.length === 0, diff.join(',') || 'same');
  check('9 cron → processDue',/referral'\)\.processDue\(|processDue\(/.test(src('server.js')));
}

main()
  .catch((e) => { console.error('ERROR', e); fail += 1; })
  .finally(async () => {
    try { await cleanup(); } catch (e) { console.error('cleanup', e.message); fail += 1; }
    console.log(`\n리퍼럴 검사: 통과 ${pass} · 실패 ${fail}`);
    await sequelize.close().catch(() => null);
    process.exit(fail ? 1 : 0);
  });
