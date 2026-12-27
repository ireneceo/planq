#!/usr/bin/env node
// «답이 필요했던 요청» 정의(2) 검산 — Fable 설계 사례 1~12·14 (2026-12-27 · docs/diagnosis/WORK_CHECK_DESIGN.md §14)
//   실제 표(개발 DB)에 사례를 넣고 requestWaits·summarizeWaits 를 돌린 뒤 **되돌린다**(트랜잭션 없이 지운다 — 서비스가 자기 연결로 읽어서).
//   사용: node scripts/check-work-check-def.js
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
if (process.env.NODE_ENV !== 'development') { console.error('개발 DB 에서만 돈다'); process.exit(2); }
const { sequelize } = require('../config/database');
const M = require('../models');
const W = require('../services/workCheck');

const WS = 6; const H = 3600e3; const D = 24 * H; const now = Date.now(); const TAG = `wcdef-${now}`;
let pass = 0; let fail = 0;
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${JSON.stringify(got)}${ok ? '' : ` (기대 ${JSON.stringify(want)})`}`); if (ok) pass += 1; else fail += 1; };
const made = { account: null, threads: [], acks: [] };

async function thread(name, f, msgs) {
  const th = await M.EmailThread.create({ business_id: WS, account_id: made.account.id, subject: `${TAG} ${name}`, triage: 'human', status: 'open', reply_needed: false,
    last_message_at: new Date(now + msgs[msgs.length - 1][1]), last_message_direction: msgs[msgs.length - 1][0] === 'in' ? 'inbound' : 'outbound', ...f });
  made.threads.push(th.id);
  let n = 0;
  for (const [dir, at, ack] of msgs) {
    const mid = `<${TAG}-${th.id}-${n++}@test>`;
    const m = await M.EmailMessage.create({ thread_id: th.id, business_id: WS, direction: dir === 'in' ? 'inbound' : 'outbound', message_id: mid, from_email: 'a@example.com', to_emails: [], sent_at: new Date(now + at) });
    if (ack) made.acks.push((await M.MailAutoAck.create({ business_id: WS, account_id: made.account.id, thread_id: th.id, inbound_message_id: m.id, to_email: 'a@example.com', status: 'sent', sent_message_id: mid, created_at: new Date() })).id);
  }
  return th.id;
}
async function measure(ids) {
  const waits = (await W.requestWaits({ businessId: WS, accountIds: [made.account.id], fromMs: now - 30 * D })).filter((w) => !ids || ids.includes(w.threadId));
  const s = W.summarizeWaits(waits, now);
  return { 분모: s.waits, 답함: s.replied, 하루안: s.replied_24h, 오래됨: waits.filter((w) => w.kind === 'open' && !w.replyNeeded).length, 불분명: s.unclear_unanswered, s };
}
const five = ({ 분모, 답함, 하루안, 오래됨, 불분명 }) => [분모, 답함, 하루안, 오래됨, 불분명];

(async () => {
  try {
    const base = await M.EmailAccount.findOne({ where: { business_id: WS }, raw: true });
    const { id, created_at, updated_at, createdAt, updatedAt, ...copy } = base; // eslint-disable-line no-unused-vars
    made.account = await M.EmailAccount.create({ ...copy, email: `${TAG}@example.com`, is_active: false, is_default: false });
    const c = [];
    c[1] = await thread('1 답변 필요', { reply_needed: true, reply_needed_reason: 'inbound' }, [['in', -5 * D]]);
    c[2] = await thread('2 확인 권장', { status: 'uncertain' }, [['in', -5 * D]]);
    c[3] = await thread('3 확인 권장인데 답함', { status: 'uncertain' }, [['in', -5 * D], ['out', -5 * D + 3 * H]]);
    c[4] = await thread('4 첫 가져오기·답 필요 기준', { reply_needed_reason: 'backfill', triage_criterion: 'known_contact' }, [['in', -10 * D]]);
    c[5] = await thread('5 첫 가져오기·확인 권장', { status: 'uncertain', reply_needed_reason: 'backfill', triage_criterion: 'unclear_intent' }, [['in', -10 * D]]);
    c[6] = await thread('6 답변 불필요로 치움', { reply_needed_reason: 'dismissed', triage_criterion: 'known_contact' }, [['in', -5 * D]]);
    c[7] = await thread('7 규칙이 불필요로', { triage_criterion: 'rule' }, [['in', -5 * D]]);
    c[8] = await thread('8 답한 뒤 또 옴', { reply_needed_reason: 'replied' }, [['in', -9 * D], ['out', -9 * D + 20 * H], ['in', -2 * D]]);
    c[9] = await thread('9 5시간 전', { reply_needed: true, reply_needed_reason: 'inbound' }, [['in', -5 * H]]);
    const want = { 1: [1, 0, 0, 0, 0], 2: [0, 0, 0, 0, 1], 3: [1, 1, 1, 0, 0], 4: [1, 0, 0, 1, 0], 5: [0, 0, 0, 0, 1], 6: [0, 0, 0, 0, 0], 7: [0, 0, 0, 0, 0], 8: [1, 1, 1, 0, 0], 9: [0, 0, 0, 0, 0] };
    for (const k of Object.keys(want)) eq(`사례 ${k} [분모,답함,하루안,오래됨,불분명]`, five(await measure([c[k]])), want[k]);
    const all = await measure();
    eq('사례 10 합', five(all), [4, 2, 2, 1, 2]);
    eq('사례 10 표본 적으면 비율·중간값 숨김', [all.s.within_24h_pct, all.s.median_h], [null, null]);
    for (const h of [2, 30, 50]) await thread(`11 답 ${h}시간`, { reply_needed_reason: 'replied' }, [['in', -8 * D], ['out', -8 * D + h * H]]);
    const e = (await measure()).s;
    eq('사례 11 [분모,하루안,비율,중간값,나쁜 경우]', [e.waits, e.replied_24h, e.within_24h_pct, e.median_h, e.within_24h_pct_floor], [7, 3, 43, 20, 33]);
    c[12] = await thread('12 기간 전', { reply_needed: true }, [['in', -31 * D]]);
    eq('사례 12 기간 전 시작은 안 셈', five(await measure([c[12]])), [0, 0, 0, 0, 0]);
    c[14] = await thread('14 자동 접수 회신', { reply_needed: true, reply_needed_reason: 'inbound' }, [['in', -3 * D], ['out', -3 * D + 60e3, true]]);
    eq('사례 14 자동 회신은 답함이 아님', five(await measure([c[14]])), [1, 0, 0, 0, 0]);
    // 대조군 — 그 회신이 자동 회신 기록이 아니면 «답함» 이 돼야 한다(막는 것이 정말 그 기록인지)
    await M.MailAutoAck.destroy({ where: { id: made.acks } });
    eq('대조군 자동 회신 기록을 지우면 답함', five(await measure([c[14]])), [1, 1, 1, 0, 0]);
    const old = W.waitsOf([{ direction: 'inbound', sent_at: new Date(now - 5 * D) }], now - 30 * D).length;
    eq('대조군 옛 식(waitsOf 만)은 사례 2·7 을 1건으로 셌다', old, 1);
  } catch (e) { console.error(e); fail += 1; } finally {
    if (made.acks.length) await M.MailAutoAck.destroy({ where: { id: made.acks } });
    if (made.threads.length) { await M.EmailMessage.destroy({ where: { thread_id: made.threads } }); await M.EmailThread.destroy({ where: { id: made.threads } }); }
    if (made.account) await M.EmailAccount.destroy({ where: { id: made.account.id } });
  }
  console.log(`\n${pass} PASS · ${fail} FAIL`);
  await sequelize.close(); process.exit(fail ? 1 : 0);
})();
