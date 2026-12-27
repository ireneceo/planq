// check-sale-candidates — Q sales «문의 후보» 계약 (2026-12-26 · D107 · docs/SALES_INTAKE_DESIGN.md §10)
//   실제 HTTP(3003)로 시험 워크스페이스(ws 6)에 시험 메일을 만들고 재고 지운다. 메일 발송·AI 호출 0.
//   cd dev-backend && node scripts/check-sale-candidates.js
require('dotenv').config({ path: require('path').join(__dirname, '../.env'), quiet: true });
if (process.env.NODE_ENV === 'production') { console.error('개발 서버에서만 돈다'); process.exit(2); }
const jwt = require('jsonwebtoken');
const M = require('../models');
const { sequelize } = require('../config/database');
const { classifyMailThreads } = require('../services/saleInbox');
const { CANDIDATE_RECENT_DAYS } = require('../services/saleCandidates');

const BIZ = 6; const API = 'http://localhost:3003'; const TAG = '[후보검사]';
const q = (s, r = {}) => sequelize.query(s, { replacements: r, type: sequelize.QueryTypes.SELECT });
const x = (s, r = {}) => sequelize.query(s, { replacements: r });
let pass = 0; let fail = 0;
const ok = (name, c, d = '') => { if (c) pass += 1; else fail += 1; console.log(`${c ? '✅' : '❌'} ${name}${d !== '' ? ` — ${typeof d === 'string' ? d : JSON.stringify(d)}` : ''}`); };
const made = []; let permBefore;

async function thread(accountId, email, name, { ageDays = 0, reply = false, needs = false } = {}) {
  const at = new Date(Date.now() - ageDays * 86400000);
  const t = await M.EmailThread.create({
    business_id: BIZ, account_id: accountId, subject: `${TAG} ${name}`, triage: 'human', status: 'open', reply_needed: needs,
    message_count: 1, last_message_at: at, last_message_preview: `${TAG} 본문`, last_message_direction: reply ? 'outbound' : 'inbound',
    participants: [{ email, name, is_internal: false }],
  });
  made.push(t.id);
  if (reply) {
    await M.EmailMessage.create({
      thread_id: t.id, business_id: BIZ, direction: 'outbound', message_id: `<cand-${t.id}@test.planq.kr>`, from_email: 'help-check@test.planq.kr',
      to_emails: [email], subject: t.subject, body_text: '답장', sent_at: at, source_folder: 'sent',
    });
  }
  return t.id;
}

async function main() {
  const users = {};
  for (const k of ['owner', 'member1', 'client']) users[k] = await M.User.findOne({ where: { email: `${k}@test.planq.kr` } });
  const tok = (u) => jwt.sign({ userId: u.id, id: u.id, email: u.email, platform_role: u.platform_role, tv: u.token_version }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const call = async (who, method, path, body, biz = BIZ) => {
    const r = await fetch(`${API}/api/sale/${biz}${path}`, { method, headers: { Authorization: `Bearer ${tok(users[who])}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => null);
    return { status: r.status, data: j && j.data, message: j && j.message };
  };
  const cand = async (qs = '', who = 'owner') => (await call(who, 'GET', `/candidates?limit=1000${qs}`)).data;
  const rowOf = (d, id) => d.items.find((i) => i.meta.thread_ids.includes(id));
  const post = (path, id, extra = {}) => call('owner', 'POST', `/inbox/${path}`, { kind: 'email_thread', id, ...extra });

  const [shared] = await q("SELECT id FROM email_accounts WHERE business_id=6 AND email='help-check@test.planq.kr'");
  const [personal] = await q("SELECT id FROM email_accounts WHERE business_id=6 AND email='cq-member2@test.planq.kr'");
  const [bz] = await q('SELECT permissions FROM businesses WHERE id=6'); permBefore = bz.permissions;
  const before = (await cand()).counts;

  // 세 스레드 묶음(하나는 91일 전 — 최신이 최근이면 최근 줄) · 89/91일 경계 · 개인 메일함
  const S = Date.now();
  const [g1, g2, g3] = [await thread(shared.id, `mina.lee@cand${S}.example`, '묶음', { reply: true, needs: true }), await thread(shared.id, `mina.lee@cand${S}.example`, '묶음', { ageDays: 91 }), await thread(shared.id, `mina.lee@cand${S}.example`, '묶음', { ageDays: 10 })];
  const d89 = await thread(shared.id, `jane.park@near${S}.example`, '89일', { ageDays: CANDIDATE_RECENT_DAYS - 1 });
  const d91 = await thread(shared.id, `paul.choi@far${S}.example`, '91일', { ageDays: CANDIDATE_RECENT_DAYS + 1 });
  const priv = await thread(personal.id, `secret.kim@priv${S}.example`, '개인함');
  const noRel = await thread(shared.id, `info@cand${S}.example`, '관계없음');

  let r = await cand(); let o = await cand('&old=true');
  ok('묶음 스레드 3개 = 한 줄', rowOf(r, g1) && [g1, g2, g3].every((i) => rowOf(r, g1).meta.thread_ids.includes(i)));
  ok('89일은 최근 · 91일은 오래된 쪽에만', !!rowOf(r, d89) && !rowOf(o, d89) && !!rowOf(o, d91) && !rowOf(r, d91));
  ok('숫자 = 실제 줄 수 · 만든 만큼 늘었다', r.counts.recent === r.items.length && o.counts.old === o.items.length && r.counts.recent === before.recent + 2 && r.counts.old === before.old + 1, [before, r.counts]);
  ok('관계 없는 메일은 후보도 아니다', !rowOf(r, noRel) && !rowOf(o, noRel));
  ok('남의 개인 메일함은 대표·멤버 모두에게 안 보인다', !rowOf(r, priv) && !rowOf(await cand('', 'member1'), priv));
  const s = await cand(`&q=${encodeURIComponent('89일')}`);
  ok('검색은 줄만 거르고 숫자는 그대로', s.items.length === 1 && !!rowOf(s, d89) && s.counts.recent === r.counts.recent);
  const g = await cand('&q=mina');
  ok('검색으로 찾은 줄도 묶음 전부를 들고 있다', rowOf(g, g1).meta.thread_ids.length === 3);
  const z = (await call('owner', 'GET', '/candidates?limit=0')).data;
  ok('limit=0 은 숫자만', z.items.length === 0 && z.counts.recent === r.counts.recent);
  const p1 = (await call('owner', 'GET', '/candidates?limit=1')).data;
  ok('limit=1 → 한 줄 + 더 있음', p1.items.length === 1 && p1.has_more === true);

  // 모드 — 저장된 값이 auto 여도 상담에 섞이지 않는다
  await x('UPDATE businesses SET permissions=:p WHERE id=6', { p: JSON.stringify({ ...(permBefore || {}), sales_intake: { mail: 'auto' } }) });
  const c = await classifyMailThreads(BIZ, { userId: users.owner.id });
  const inq = new Set(c.inquiryIds);
  const inboxThreads = async () => (await call('owner', 'GET', '/inbox?limit=300&include_closed=true')).data.items.flatMap((i) => (i.ref.kind === 'email_thread' ? (i.meta.thread_ids || [i.ref.id]) : []));
  const ib = new Set(await inboxThreads());
  ok('저장값이 auto 여도 자동 기준 메일은 후보에만(상담 ∩ 후보 = 0)', c.autoIds.includes(g1) && !c.autoIds.some((i) => inq.has(i)) && !c.autoIds.some((i) => ib.has(i)), `후보 ${c.autoIds.length} · 상담 ${c.inquiryIds.length}`);
  await x('UPDATE businesses SET permissions=:p WHERE id=6', { p: JSON.stringify(permBefore) });

  // 문의 아님 — 메일 불변 / 상담 쪽 ✕ 는 종전대로(대조군)
  const snap = async (id) => JSON.stringify((await q('SELECT triage, reply_needed, status FROM email_threads WHERE id=:id', { id }))[0]);
  const b1 = await snap(g1);
  for (const id of [g1, g2, g3]) await post('dismiss', id, { from: 'candidate' });
  r = await cand();
  ok('[문의 아님] → 줄이 빠지고 메일 분류·답변필요·상태는 그대로', !rowOf(r, g1) && (await snap(g1)) === b1, b1);
  const trash = async () => (await call('owner', 'GET', '/inbox?source=dismissed&limit=300')).data.items.flatMap((i) => i.meta.thread_ids || [i.ref.id]);
  ok('휴지통에 보인다', (await trash()).includes(g1));
  for (const id of [g1, g2, g3]) await post('restore', id, { to: 'candidate' });
  r = await cand();
  ok('직후 되돌리기 → 후보로(상담 아님) · 휴지통에서 빠짐', rowOf(r, g1)?.meta.thread_ids.length === 3 && !(await inboxThreads()).includes(g1) && !(await trash()).includes(g1));
  const again = await post('restore', g1, { to: 'candidate' });
  ok('판단이 이미 바뀌었으면 되돌리기 409', again.status === 409, String(again.status));
  await post('dismiss', g1, { from: 'candidate' }); await post('restore', g1);
  ok('휴지통 되돌리기는 종전대로 상담으로', (await inboxThreads()).includes(g1));
  await post('dismiss', g1);
  ok('대조군 — 상담 ✕ 는 종전대로 메일을 자동 발송으로 바꾼다', JSON.parse(await snap(g1)).triage === 'automated', await snap(g1));

  // 휴지통 «영구히 빼기» — 후보에서 온 줄은 메일 불변, 상담에서 온 줄은 종전대로(대조군)
  const b2 = await snap(g2);
  await post('dismiss', g2, { from: 'candidate' }); await post('purge', g2);
  const [pl] = await q("SELECT new_value v FROM audit_logs WHERE business_id=6 AND target_type='email_thread' AND target_id=:id ORDER BY id DESC LIMIT 1", { id: g2 });
  ok('후보 → 휴지통 → 영구히 빼기 — 메일 그대로 · 목록·휴지통에서 빠짐 · 기록에 scope', (await snap(g2)) === b2 && !rowOf(await cand(), g2) && !(await trash()).includes(g2) && pl.v.origin === 'sale_inbox_purge' && pl.v.scope === 'candidate', b2);
  await x("UPDATE email_threads SET triage='human', reply_needed=1 WHERE id=:id", { id: g1 });
  await post('purge', g1);
  ok('대조군 — 상담 ✕ 뒤 영구히 빼기는 종전대로', JSON.parse(await snap(g1)).triage === 'automated');

  // 상담으로 보내기 · 새 메일이 오면 최근으로
  await post('promote', d89);
  ok('[상담으로 보내기] → 후보에서 빠지고 상담에', !rowOf(await cand(), d89) && (await inboxThreads()).includes(d89));
  const late = await post('dismiss', d89, { from: 'candidate' });
  ok('이미 상담에 올린 메일은 후보 «문의 아님» 으로 못 뺀다(409)', late.status === 409 && (await inboxThreads()).includes(d89), String(late.status));
  await x('UPDATE email_threads SET last_message_at=NOW() WHERE id=:id', { id: d91 });
  ok('오래된 사람에게 새 메일이 오면 최근 줄로', !!rowOf(await cand(), d91));

  // 권한
  const st = async (who, biz) => (await call(who, 'GET', '/candidates', null, biz)).status;
  ok('고객 역할 403 · 남의 워크스페이스 403 · 멤버 200', (await st('client')) === 403 && (await st('member1', 5)) === 403 && (await st('member1')) === 200);
}

main().catch((e) => { fail += 1; console.error('❌ 오류', e); }).finally(async () => {
  if (permBefore !== undefined) await x('UPDATE businesses SET permissions=:p WHERE id=6', { p: JSON.stringify(permBefore) });
  if (made.length) {
    await x("DELETE FROM audit_logs WHERE business_id=6 AND target_type='email_thread' AND target_id IN (:ids)", { ids: made });
    await x('DELETE FROM email_messages WHERE thread_id IN (:ids)', { ids: made });
    await x('DELETE FROM email_threads WHERE id IN (:ids) AND business_id=6', { ids: made });
  }
  console.log(`\n통과 ${pass} · 실패 ${fail} · 시험 메일 ${made.length}개 지움`);
  process.exit(fail ? 1 : 0);
});
