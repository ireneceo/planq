// 멤버별 사용량(D90 ⑤) — 합계 대조·권한·새면 안 되는 값. dev 전용(1회용 워크스페이스). 실행: cd dev-backend && node scripts/check-member-usage.js
require('dotenv').config();
const M = require('../models'); const { sequelize } = require('../config/database');
const { withTempBiz } = require('./lib/tempBiz'); const { generateAccessToken } = require('../services/authTokens');
const { recordUsage } = require('../services/cue_orchestrator'); const ctx = require('../services/aiUsageContext');
let fail = 0; const ok = (c, m) => { if (!c) fail += 1; console.log(c ? '  ✓' : '  ✗', m); };
const q = async (sql, rep = []) => (await sequelize.query(sql, { replacements: rep }))[0];
(async () => {
  await withTempBiz(async (make, { owner }) => {
    const [m1, m2, client] = await Promise.all(['member1@test.planq.kr', 'member2@test.planq.kr', 'client@test.planq.kr'].map((email) => M.User.findOne({ where: { email } })));
    const b = await make({ plan: 'basic' });
    await M.BusinessMember.create({ business_id: b.id, user_id: m1.id, role: 'member', name: '표시명하나' });
    await M.BusinessMember.create({ business_id: b.id, user_id: m2.id, role: 'member' });
    await M.Client.create({ business_id: b.id, user_id: client.id, display_name: '[check] 고객', status: 'active' });
    const get = async (u, path = '') => {
      const r = await fetch(`http://127.0.0.1:3003/api/plan/${b.id}/usage/members${path}`, { headers: { Authorization: `Bearer ${generateAccessToken(u)}` } });
      const t = await r.text(); return { s: r.status, t, d: JSON.parse(t).data };
    };
    const as = (id, fn) => ctx._als.run({ req: { user: { id }, businessId: b.id }, budgetBlocked: false }, fn);
    const rec = (type, opts) => recordUsage(b.id, type, 'gpt-6-luna', 100, 10, opts);
    // 집계 시작 전 사용
    await q("INSERT INTO cue_usage (business_id, `year_month`, action_type, action_count, token_input, token_output, cost_usd, created_at, updated_at) VALUES (?, DATE_FORMAT(NOW(),'%Y-%m'), 'brief', 7, 0, 0, 0, NOW(), NOW())", [b.id]);
    await Promise.all(Array.from({ length: 10 }, () => as(m1.id, () => rec('help'))));   // 동시 10번 · 무게 3
    await as(m1.id, () => rec('docs_edit'));
    await as(m2.id, () => rec('email_reply'));
    await as(m2.id, () => rec('task_execute'));      // 시킨 사람이 있어도 Cue 가 한 일
    await as(client.id, () => rec('translation'));   // 멤버가 아닌 사람 화면이 부른 번역
    await rec('kb_embed');                           // 무게 0 — 안 남는다
    await rec('new_feature_x');                      // 모르는 종류
    await as(m1.id, () => rec('voice_capture', { userId: m2.id }));   // 직접 준 사람이 이긴다
    const ev = (uid, sid, sec) => q('INSERT INTO qnote_usage_events (stream_id, segment_seq, session_id, business_id, user_id, seconds, is_stereo, stream_count, stt_seconds, created_at) VALUES (?, 1, ?, ?, ?, ?, 0, 1, ?, NOW())', [`chk${sid}-${uid}-${sec}`, sid, b.id, uid, sec, sec]);
    await ev(m1.id, 9000001, 600); await ev(m1.id, 9000001, 300); await ev(m1.id, 9000002, 120);

    const res = await get(owner); const a = res.d;
    const one = a.members.find((x) => x.user_id === m1.id); const two = a.members.find((x) => x.user_id === m2.id);
    ok(one.cue.total === 32 && one.cue.groups.ask === 30 && one.cue.groups.docs === 2, `동시 10번 묻기(3회씩) + 문서 고치기 = 32 ${JSON.stringify(one.cue)}`);
    ok(two.cue.total === 2 && two.cue.groups.comm === 1 && two.cue.groups.tasks === 1, 'Cue 가 맡은 업무는 시킨 사람에게 안 붙는다 · 직접 준 사람이 이긴다');
    ok(a.auto.cue.total === 3 && a.auto.cue.groups.tasks === 1 && a.auto.cue.groups.digest === 1 && a.auto.cue.groups.other === 1, `자동 처리 3 · 모르는 종류는 «그 밖» ${JSON.stringify(a.auto.cue.groups)}`);
    ok(a.before === 7, '집계 전 7회는 «나눌 수 없음»');
    const [led] = await q('SELECT SUM(action_count) n FROM cue_usage WHERE business_id = ?', [b.id]);
    ok(a.members.reduce((s, x) => s + x.cue.total, 0) + a.auto.cue.total + a.before === Number(led.n), `줄 합 = 한도 원장 ${led.n}`);
    ok(one.qnote.seconds === 1020 && one.qnote.meetings === 2 && one.display_name === '표시명하나', '녹음 17분 · 회의 2건 · 워크스페이스 표시명');
    const mine = await get(m1);
    ok(mine.s === 200 && mine.d.scope === 'self' && mine.d.members.length === 1 && mine.d.members[0].user_id === m1.id && mine.d.auto === undefined && mine.d.before === undefined, '멤버는 자기 줄만');
    const c = await get(client);
    ok(c.s === 403 && !c.d, `워크스페이스 안 고객 ${c.s}`);
    ok((await get(owner, '?month=last')).d.members.every((x) => x.cue.total === 0 && x.qnote.seconds === 0), '지난달은 0');
    ok(!/cost|token|title|created_at|email/i.test(res.t), '금액·토큰·제목·시각·메일 주소가 응답에 없다');
    await q('UPDATE business_members SET removed_at = NOW() WHERE business_id = ? AND user_id = ?', [b.id, m1.id]);
    ok((await get(owner)).d.members.find((x) => x.user_id === m1.id).left === true, '나간 멤버도 쓴 달에는 보인다');
    ok((await get(m1)).s === 403, '나간 멤버는 못 읽는다');
  });
  console.log(fail ? `FAIL ${fail}` : 'PASS'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
