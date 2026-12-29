// check-sale-mail-summary — Q sales 메일 요약 계약 (2026-12-29)
//   실제 HTTP(3003)로 시험 워크스페이스(ws 6)에 시험 메일을 만들고 재고 지운다. 메일 발송 0 · Cue 1회(진짜 요약 하나)를 쓴다.
//   cd dev-backend && node scripts/check-sale-mail-summary.js
require('dotenv').config({ path: require('path').join(__dirname, '../.env'), quiet: true });
if (process.env.NODE_ENV === 'production') { console.error('개발 서버에서만 돈다'); process.exit(2); }
const jwt = require('jsonwebtoken');
const M = require('../models');
const { sequelize } = require('../config/database');
const { SUMMARY_MODEL_TAG } = require('../services/mailBrief');

const BIZ = 6; const API = 'http://localhost:3003'; const TAG = '[메일요약검사]';
const q = (s, r = {}) => sequelize.query(s, { replacements: r, type: sequelize.QueryTypes.SELECT });
const x = (s, r = {}) => sequelize.query(s, { replacements: r });
let pass = 0; let fail = 0;
const ok = (name, c, d = '') => { if (c) pass += 1; else fail += 1; console.log(`${c ? '✅' : '❌'} ${name}${d !== '' ? ` — ${typeof d === 'string' ? d : JSON.stringify(d)}` : ''}`); };
const made = []; let permRow = null; let permMade = false; let client = null;

async function main() {
  const users = {};
  for (const k of ['owner', 'member1', 'client']) users[k] = await M.User.findOne({ where: { email: `${k}@test.planq.kr` } });
  const tok = (u) => jwt.sign({ userId: u.id, id: u.id, email: u.email, platform_role: u.platform_role, tv: u.token_version }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const call = async (who, method, path) => {
    const r = await fetch(`${API}${path}`, { method, headers: who ? { Authorization: `Bearer ${tok(users[who])}` } : {} });
    const j = await r.json().catch(() => null);
    return { status: r.status, data: j && j.data, message: j && j.message };
  };
  const S = Date.now();
  const thread = async (accountId, email, extra = {}) => {
    const at = new Date();
    const t = await M.EmailThread.create({
      business_id: BIZ, account_id: accountId, subject: `${TAG} 문의`, triage: 'human', status: 'open', reply_needed: true,
      message_count: 1, last_message_at: at, last_message_preview: '안녕하세요', last_message_direction: 'inbound', participants: [{ email, name: '김하나', is_internal: false }], ...extra,
    });
    made.push(t.id);
    return t;
  };
  const message = (t, email, extra) => M.EmailMessage.create({
    thread_id: t.id, business_id: BIZ, direction: 'inbound', message_id: `<sum-${t.id}-${Math.random()}@test.planq.kr>`,
    from_email: email, from_name: '김하나', to_emails: ['help-check@test.planq.kr'], subject: t.subject, sent_at: new Date(), source_folder: 'inbox', ...extra,
  });
  const [shared] = await q("SELECT id FROM email_accounts WHERE business_id=6 AND email='help-check@test.planq.kr'");
  const [personal] = await q("SELECT id FROM email_accounts WHERE business_id=6 AND email='cq-member2@test.planq.kr'");
  const email = `hana.kim@sum${S}.example`;
  // 글자판이 없는 HTML 메일 — 옛 코드는 제목만 요약했다
  const t = await thread(shared.id, email);
  await message(t, email, { body_text: null, body_html: '<style>.a{color:red}</style><p>카페 리플렛 <b>3,000부</b> 인쇄 견적을 부탁드립니다.</p><p>11월 20일까지 납품이 필요하고 예산은 90만원입니다.</p>' });
  const url = (id, biz = BIZ) => `/api/sale/${biz}/inbox/thread/${id}/summary`;
  const line = async (who = 'owner') => {
    const d = (await call(who, 'GET', `/api/sale/${BIZ}/candidates?limit=1000`)).data;
    const it = d.items.find((i) => i.meta.thread_ids.includes(t.id));
    return it ? (it.meta.ai_summary_line || null) : 'no-row';
  };
  const usage = async () => Number((await q("SELECT COUNT(*) n FROM cue_usage WHERE business_id=6 AND action_type='thread_summary'"))[0].n);
  const usageSum = async () => JSON.stringify(await q("SELECT * FROM cue_usage WHERE business_id=6 AND action_type='thread_summary' ORDER BY id DESC LIMIT 1"));

  let r = await call('owner', 'GET', url(t.id));
  ok('요약 전 — 없음', r.status === 200 && r.data.has_summary === false && r.data.summary.length === 0);
  ok('요약 전 — 목록에도 없음', (await line()) === null);
  const u0 = [await usage(), await usageSum()];
  r = await call('owner', 'POST', url(t.id));
  const text = r.data ? [...r.data.summary, ...r.data.suggestions].join(' ') : '';
  ok('[Cue 요약] → 만들어진다', r.status === 200 && r.data.has_summary && !r.data.stale && r.data.summary.length > 0, text || [r.status, r.message]);
  ok('HTML 로만 온 메일도 본문을 읽었다', /3,?000/.test(text) && /90\s*만/.test(text));
  const u1 = [await usage(), await usageSum()];
  ok('대조 — 만들 때는 Cue 가 기록됐다', JSON.stringify(u0) !== JSON.stringify(u1));
  const g = await call('owner', 'GET', url(t.id));
  ok('다시 읽어도 같은 값', JSON.stringify(g.data) === JSON.stringify(r.data));
  const again = await call('owner', 'POST', url(t.id));
  const u2 = [await usage(), await usageSum()];
  ok('새 메일이 없으면 다시 눌러도 Cue 를 안 쓴다', again.status === 200 && again.data.at === r.data.at && JSON.stringify(u1) === JSON.stringify(u2));
  ok('목록 줄에 요약 첫 줄', (await line()) === r.data.summary[0], String(await line()));
  const qm = await call('owner', 'GET', `/api/businesses/${BIZ}/email-threads/${t.id}`);
  ok('Q mail 에서도 같은 요약(한 벌)', qm.status === 200 && JSON.stringify(qm.data).includes(JSON.stringify(r.data.summary[0]).slice(1, -1)), String(qm.status));
  const qs = await call('owner', 'POST', `/api/businesses/${BIZ}/email-threads/${t.id}/summarize`);
  ok('Q mail [요약] 도 저장본을 다시 쓴다', qs.status === 200 && qs.data.reused === true, [qs.status, qs.message]);

  // 권한
  ok('로그인 없음 401 · 고객 403', (await call(null, 'GET', url(t.id))).status === 401 && (await call('client', 'GET', url(t.id))).status === 403 && (await call('client', 'POST', url(t.id))).status === 403);
  ok('없는 스레드 404', (await call('owner', 'GET', url(999999999))).status === 404);
  const [other] = await q('SELECT id FROM email_threads WHERE business_id<>6 ORDER BY id DESC LIMIT 1');
  ok('다른 워크스페이스 스레드 404 (읽기·만들기)', (await call('owner', 'GET', url(other.id))).status === 404 && (await call('owner', 'POST', url(other.id))).status === 404);
  ok('남의 워크스페이스 403', (await call('member1', 'GET', url(other.id, 5))).status === 403);
  const saved = { ai_summary: '- 비밀 요약', ai_summary_at: new Date(Date.now() + 60000), ai_summary_model: SUMMARY_MODEL_TAG };
  const priv = await thread(personal.id, `secret@priv${S}.example`, saved);
  await message(priv, `secret@priv${S}.example`, { body_text: '비밀' });
  ok('남의 개인 메일함 404 (읽기·만들기)', (await call('owner', 'GET', url(priv.id))).status === 404 && (await call('member1', 'POST', url(priv.id))).status === 404);
  const where = { business_id: BIZ, user_id: users.member1.id, menu_key: 'qmail' };
  permRow = await M.BusinessMemberPermission.findOne({ where });
  if (permRow) { permRow = { row: permRow, level: permRow.level }; await permRow.row.update({ level: 'none' }); } else { permRow = { row: await M.BusinessMemberPermission.create({ ...where, level: 'none' }) }; permMade = true; }
  await new Promise((f) => setTimeout(f, 300));
  const off = [(await call('member1', 'GET', url(t.id))).status, (await call('member1', 'POST', url(t.id))).status, await line('member1')];
  ok('Q mail 이 꺼진 멤버에게는 요약도 없다 (404 · 목록에 줄 없음)', off[0] === 404 && off[1] === 404 && off[2] === 'no-row', off);
  await permRow.row.update({ level: 'read' });
  await new Promise((f) => setTimeout(f, 300));
  const rd = await call('member1', 'GET', url(t.id));
  ok('대조 — Q mail 읽기만 있는 멤버는 본다', rd.status === 200 && rd.data.has_summary, String(rd.status));

  // 등록 고객 줄 — 최신 메일의 요약 · 개인 메일함 요약은 새지 않는다
  client = await M.Client.create({ business_id: BIZ, display_name: `${TAG} 고객`, status: 'managed', sales_stage: 'consulting', invite_email: email });
  await t.update({ client_id: client.id }); await priv.update({ client_id: client.id, last_message_at: new Date(Date.now() + 60000) });
  const crow = async (who) => (await call(who, 'GET', `/api/sale/${BIZ}/inbox?limit=300`)).data.items.find((i) => i.id === `client:${client.id}`);
  const c1 = await crow('owner');
  ok('등록 고객 줄에도 요약 · 스레드 번호', c1 && c1.meta.ai_summary_line === r.data.summary[0] && c1.meta.mail.thread_id === t.id, c1 && c1.meta);
  ok('등록 고객 줄에 남의 개인 메일함 요약이 없다', !JSON.stringify(c1).includes('비밀 요약'));
  await t.update({ client_id: null }); await priv.update({ client_id: null });

  // 새 메일 → 낡음
  await new Promise((f) => setTimeout(f, 1100));
  await message(t, email, { body_text: '추가로 접지는 3단으로 부탁드립니다.' });
  const s = await call('owner', 'GET', url(t.id));
  ok('새 메일이 오면 «새 메일 반영» 상태 · 앞 요약은 남는다', s.data.has_summary && s.data.stale === true && s.data.summary.length > 0);
  ok('낡은 요약은 목록에서 빠진다', (await line()) === null, String(await line()));
}

main().catch((e) => { fail += 1; console.error('❌ 오류', e); }).finally(async () => {
  if (permRow) { if (permMade) await permRow.row.destroy(); else await permRow.row.update({ level: permRow.level }); }
  if (made.length) {
    await x('DELETE FROM email_messages WHERE thread_id IN (:ids)', { ids: made });
    await x('DELETE FROM email_threads WHERE id IN (:ids) AND business_id=6', { ids: made });
  }
  if (client) await client.destroy();
  console.log(`\n통과 ${pass} · 실패 ${fail} · 시험 메일 ${made.length}개 지움`);
  process.exit(fail ? 1 : 0);
});
