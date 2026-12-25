// 멤버별 AI 월 한도(D90 ⑥) — 두 문(plan.can · checkUsageLimit)·권한·자동 처리·요청 알림. dev 전용(1회용 워크스페이스, AI 를 부르지 않는다).
//   실행: cd dev-backend && node scripts/check-member-limits.js
require('dotenv').config();
const M = require('../models'); const { sequelize } = require('../config/database');
const { withTempBiz } = require('./lib/tempBiz'); const { generateAccessToken } = require('../services/authTokens');
const { recordUsage, checkUsageLimit } = require('../services/cue_orchestrator'); const ctx = require('../services/aiUsageContext');
const plan = require('../services/plan'); const { HEADER } = require('../services/memberLimit');
let fail = 0; const ok = (c, m) => { if (!c) fail += 1; console.log(c ? '  ✓' : '  ✗', m); };
const q = async (sql, rep = []) => (await sequelize.query(sql, { replacements: rep }))[0];
const API = 'http://127.0.0.1:3003';
(async () => {
  await withTempBiz(async (make, { owner }) => {
    const [m1, m2, client] = await Promise.all(['member1@test.planq.kr', 'member2@test.planq.kr', 'client@test.planq.kr'].map((email) => M.User.findOne({ where: { email } })));
    const b = await make({ plan: 'basic' }); const other = await make({ plan: 'basic' });
    const row1 = await M.BusinessMember.create({ business_id: b.id, user_id: m1.id, role: 'member', name: '표시명하나' });
    await M.BusinessMember.create({ business_id: b.id, user_id: m2.id, role: 'member' });
    await M.Client.create({ business_id: b.id, user_id: client.id, display_name: '[check] 고객', status: 'active' });
    const call = async (u, method, path, body) => {
      const r = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(u ? { Authorization: `Bearer ${generateAccessToken(u)}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const j = await r.json().catch(() => ({})); return { s: r.status, j, h: r.headers.get(HEADER) };
    };
    const set = (u, uid, kind, cap, biz = b.id) => call(u, 'PUT', `/api/plan/${biz}/member-limits/${uid}`, { kind, monthly_cap: cap });
    const as = (id, fn) => ctx._als.run({ req: { user: { id }, businessId: b.id }, budgetBlocked: false }, fn);
    const can = (id, kind = 'use_cue', c = {}) => as(id, () => plan.can(b.id, kind, c));
    const over = (id, o) => as(id, () => checkUsageLimit(b.id, o));
    const use = (id, type, n = 1) => as(id, async () => { for (let i = 0; i < n; i += 1) await recordUsage(b.id, type, 'gpt-6-luna', 100, 10); });

    console.log('정하기 · 권한');
    ok((await can(m1.id)).ok && !(await over(m1.id)).over, '한도를 안 정하면 아무도 안 막힌다');
    const s1 = await set(owner, m1.id, 'cue', 10);
    ok(s1.s === 200 && s1.j.data.changed === true, `대표가 정한다 ${s1.s}`);
    ok((await set(owner, m1.id, 'cue', 10)).j.data.changed === false, '같은 값이면 바뀐 것 없음');
    const denied = await Promise.all([set(m2, m1.id, 'cue', 999), set(m1, m1.id, 'cue', null), set(client, m1.id, 'cue', 1), set(null, m1.id, 'cue', 1), set(m1, owner.id, 'cue', 0, other.id)]);
    ok(denied.map((x) => x.s).join() === '403,403,403,401,403', `남·본인·고객·비로그인·남의 워크스페이스 ${denied.map((x) => x.s)}`);
    ok((await set(owner, owner.id, 'cue', 5)).s === 409, '대표에게는 못 건다');
    const bad = await Promise.all([set(owner, client.id, 'cue', 5), set(owner, m1.id, 'cue', -1), set(owner, m1.id, 'cue', 1.5), set(owner, m1.id, 'cue', '7'), set(owner, m1.id, 'zzz', 5), set(owner, m1.id, 'cue'), set(owner, 'abc', 'cue', 5)]);
    ok(bad.map((x) => x.s).join() === '404,400,400,400,400,400,404', `멤버 아님·음수·소수·글자·모르는 종류·값 없음·번호 아님 ${bad.map((x) => x.s)}`);
    const aud = await q("SELECT old_value, new_value FROM audit_logs WHERE business_id = ? AND action = 'ai_limit.set'", [b.id]);
    ok(aud.length === 1 && /10/.test(JSON.stringify(aud[0].new_value)), `감사 1줄 ${JSON.stringify(aud)}`);

    console.log('두 문');
    await use(m1.id, 'email_reply', 9);
    ok((await can(m1.id)).ok && !(await over(m1.id)).over, '9회 — 아직 된다');
    const heavy = await can(m1.id, 'use_cue', { actions: 1, actionType: 'help' });
    ok(!heavy.ok && heavy.reason === 'member_cap_exceeded', '1회 남았는데 3회짜리는 막힌다');
    await use(m1.id, 'email_reply', 1);
    const c11 = await can(m1.id); const o11 = await over(m1.id);
    ok(!c11.ok && c11.reason === 'member_cap_exceeded' && c11.limit === 10 && c11.current === 10 && o11.over && o11.member_cap, `11번째는 두 문 다 막힌다 ${JSON.stringify(c11)}`);
    ok((await can(m2.id)).ok && !(await over(m2.id)).over && (await can(owner.id)).ok, '다른 멤버·대표는 그대로');
    ok(!(await over(m1.id, { automatic: true })).over && (await can(m1.id, 'use_cue', { automatic: true })).ok && (await plan.can(b.id, 'use_cue')).ok && !(await checkUsageLimit(b.id)).over, '자동 처리(사람 없음)는 통과');
    await as(m1.id, () => recordUsage(b.id, 'translation', 'gpt-6-luna', 10, 1, { automatic: true }));
    ok((await can(m1.id)).current === 10, '대화 자동 번역은 그 사람 몫으로 세지 않는다');

    console.log('실제 화면 주소(AI 를 부르기 전에 막힌다)');
    const doc = await call(m1, 'POST', '/api/docs/ai-generate', { business_id: b.id, title: '[check]', kind: 'proposal', userInput: '검사' });
    ok(doc.s >= 400 && doc.h === 'cue;10;10', `문서 초안 ${doc.s} 표지 ${doc.h} ${doc.j.message || ''}`);
    const led = await q('SELECT COALESCE(SUM(action_count),0) n FROM cue_usage WHERE business_id = ?', [b.id]);
    ok(Number(led[0].n) === 11, `막힌 요청은 세지 않는다 ${led[0].n}`);

    console.log('끔 · 풀기 · 역할');
    await set(owner, m2.id, 'cue', 0);
    const off = await can(m2.id); const qe = plan.buildQuotaError(off, 'ko');
    ok(!off.ok && off.off === true && /꺼 두었/.test(qe.message), `0 = 끔 «${qe.message}»`);
    await set(owner, m2.id, 'cue', null);
    ok((await can(m2.id)).ok, '비우면 다시 제한 없음');
    await row1.update({ role: 'owner' }); ok((await can(m1.id)).ok, '대표가 되면 옛 한도는 무시'); await row1.update({ role: 'admin' });
    ok(!(await can(m1.id)).ok, '관리자에게는 걸린다');
    const selfLift = await set(m1, m1.id, 'cue', null);
    ok(selfLift.s === 403 && !(await can(m1.id)).ok, `관리자도 자기 한도는 스스로 못 푼다 ${selfLift.s}`);
    ok((await set(m1, owner.id, 'cue', 5)).s === 409, '관리자도 대표에게는 못 건다');
    ok((await set(m1, m2.id, 'cue', 5)).s === 200 && (await set(m1, m2.id, 'cue', null)).s === 200, '관리자는 다른 멤버 한도를 바꾼다');
    const adminView = (await call(m1, 'GET', `/api/plan/${b.id}/usage/members`)).j.data.members;
    ok(adminView.find((x) => x.user_id === m1.id).limitable === false && adminView.find((x) => x.user_id === m2.id).limitable === true, '화면도 자기 줄에는 칸을 안 연다');
    const [bot] = await q("SELECT user_id FROM business_members WHERE role = 'ai' LIMIT 1");
    await M.BusinessMember.create({ business_id: b.id, user_id: bot.user_id, role: 'ai' });
    const aiSet = await set(owner, bot.user_id, 'cue', 0); const aiRow = (await call(owner, 'GET', `/api/plan/${b.id}/usage/members`)).j.data.members.find((x) => x.user_id === bot.user_id);
    ok(aiSet.s === 409 && aiRow.limitable === false, `Cue 줄에는 한도를 못 건다 ${aiSet.s}`);
    await row1.update({ role: 'member' });

    console.log('녹음');
    await set(owner, m1.id, 'qnote', 60);
    const rec = (uid) => fetch(`${API}/api/internal/qnote/can?business_id=${b.id}&seconds=1${uid ? `&user_id=${uid}` : ''}`, { headers: { 'x-internal-api-key': process.env.INTERNAL_API_KEY } }).then((r) => r.json()).then((j) => j.data);
    const ev = (sec, seq) => q('INSERT INTO qnote_usage_events (stream_id, segment_seq, session_id, business_id, user_id, seconds, is_stereo, stream_count, stt_seconds, created_at) VALUES (?, ?, 9000009, ?, ?, ?, 0, 1, ?, NOW())', [`lim${b.id}`, seq, b.id, m1.id, sec, sec]);
    await ev(3000, 1);
    const r1 = await rec(m1.id);
    ok(r1.ok && r1.remaining_seconds === 600 && r1.scope === 'member', `50분 씀 — 남은 10분은 «내 한도» ${JSON.stringify(r1)}`);
    ok((await rec(m2.id)).scope === undefined && (await rec()).ok, '다른 멤버·옛 방식(사람 없이 물음)은 그대로');
    await ev(600, 2);
    const r2 = await rec(m1.id);
    ok(!r2.ok && r2.reason === 'member_cap_exceeded' && r2.limit === 60, `60분 — 막힌다 ${JSON.stringify(r2)}`);
    ok((await q('SELECT COUNT(*) n FROM usage_limit_notices WHERE business_id = ?', [b.id]))[0].n === 0, '멤버 한도로는 «이번 달 한도 다 씀» 알림이 안 나간다');

    console.log('화면 · 요청');
    const list = (await call(owner, 'GET', `/api/plan/${b.id}/usage/members`)).j.data.members; const L1 = list.find((x) => x.user_id === m1.id);
    ok(L1.caps.cue === 10 && L1.caps.qnote === 60 && L1.limitable && list.find((x) => x.user_id === owner.id).limitable === false, '멤버별 화면에 한도가 같이 온다');
    const self = (await call(m1, 'GET', `/api/plan/${b.id}/usage/members`)).j.data.members;
    ok(self.length === 1 && self[0].caps.cue === 10, '멤버는 자기 한도만');
    const req = () => call(m1, 'POST', `/api/plan/${b.id}/member-limits/request`, { kind: 'cue' });
    const [a1, a2] = [await req(), await req()];
    ok(a1.s === 200 && !a1.j.data.already_today && a2.j.data.already_today, '요청 — 하루 1번');
    ok((await call(m2, 'POST', `/api/plan/${b.id}/member-limits/request`, { kind: 'cue' })).s === 409, '한도가 없는 멤버의 요청은 거절');
    const n = await q('SELECT user_id, title, body FROM notifications WHERE business_id = ?', [b.id]);
    ok(n.length === 1 && n[0].user_id === owner.id && /표시명하나/.test(n[0].title) && /10회/.test(n[0].body), `대표에게 종 1줄 ${JSON.stringify(n)}`);

    console.log('워크스페이스 한도가 먼저');
    await q("INSERT INTO cue_usage (business_id, `year_month`, action_type, action_count, token_input, token_output, cost_usd, created_at, updated_at) VALUES (?, DATE_FORMAT(NOW(),'%Y-%m'), 'brief', 999999, 0, 0, 0, NOW(), NOW())", [b.id]);
    ok((await can(m1.id)).reason === 'cue_quota_exceeded' && (await over(m1.id)).member_cap === undefined, '둘 다 찼으면 워크스페이스 사유가 이긴다');
    await q('DELETE FROM ai_member_limits WHERE business_id = ?', [b.id]);
  });
  console.log(fail ? `FAIL ${fail}` : 'PASS'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
