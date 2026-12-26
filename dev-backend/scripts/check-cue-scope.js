#!/usr/bin/env node
// Cue·고객 타임라인·AI 고객 요약이 «묻는 사람이 화면에서 못 보는 것» 을 재료로 쓰지 않는가 (2026-12-26 D102)
//   개발 DB 전용 · AI 호출 0. 시험 워크스페이스(6)에 임시 자료를 만들고 지운다. 재료 글에 표지가 있나만 본다(칸 이름을 몰라도 잡힌다).
//   node scripts/check-cue-scope.js            옛 코드로 돌리려면 ROOT=<옛 dev-backend>
'use strict';
const path = require('path');
const ROOT = process.env.ROOT || path.join(__dirname, '..');
require(path.join(__dirname, '../node_modules/dotenv')).config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const M = require(path.join(ROOT, 'models'));
const { sequelize } = require(path.join(ROOT, 'config/database'));
const AS = require(path.join(ROOT, 'middleware/access_scope'));
const Cue = require(path.join(ROOT, 'services/cue_context'));
const { getClientTimeline, ALL_CHANNELS } = require(path.join(ROOT, 'services/clientTimeline'));
const tools = require(path.join(ROOT, 'services/cue_tools'));
const { searchMembers } = require(path.join(ROOT, 'services/agent/tools/directory'));
const BIZ = 6;
let bad = 0;
const ok = (name, cond, extra = '') => { if (!cond) bad += 1; console.log(`${cond ? '✅' : '❌'} ${name}${extra ? ` — ${extra}` : ''}`); };
const MARK = { memo: 'ZQMEMO', summary: 'ZQSUMMARY', desc: 'ZQDESC', stage: 'ZQSTAGE', pnote: 'ZQPERSONAL', inote: 'ZQTEAMNOTE', hidden: 'ZQHIDDENNOTE', chat: 'ZQCHAT', tc: 'ZQTASKPERSONAL' };
const has = (x) => { const s = typeof x === 'string' ? x : JSON.stringify(x || ''); return Object.entries(MARK).filter(([, v]) => s.includes(v)).map(([k]) => k); };

(async () => {
  if (process.env.NODE_ENV !== 'development') { console.error('개발서버에서만'); process.exit(1); }
  const made = [];
  const mk = async (model, v) => { const r = await M[model].create(v); made.push([model, r.id]); return r; };
  const u = async (e) => (await M.User.findOne({ where: { email: `${e}@test.planq.kr` } })).id;
  try {
    const [owner, member, client] = await Promise.all(['owner', 'member1', 'client'].map(u));
    const [so, sm, sc] = await Promise.all([owner, member, client].map((id) => AS.getUserScope(id, BIZ)));
    const other = await mk('Client', { business_id: BIZ, display_name: '[시험] 남의 고객', status: 'active', notes: MARK.memo, summary: MARK.summary, summary_manual: true });
    const own = await M.Client.findByPk(sc.clientIds[0]);
    const hid = await mk('Project', { business_id: BIZ, name: '[시험] 숨은 프로젝트', description: MARK.desc, owner_user_id: owner, visibility: 'members', kind: 'client' });
    await mk('ProjectMember', { project_id: hid.id, user_id: owner });
    await mk('ProjectStage', { project_id: hid.id, order_index: 1, kind: 'custom', label: MARK.stage, status: 'active' });
    await mk('ProjectClient', { project_id: hid.id, client_id: other.id });
    const open = await mk('Project', { business_id: BIZ, name: '[시험] 공개 프로젝트', owner_user_id: owner, visibility: 'workspace', kind: 'client' });
    await mk('ProjectClient', { project_id: open.id, client_id: other.id });
    await mk('ProjectNote', { project_id: open.id, author_user_id: owner, body: MARK.pnote, visibility: 'personal', vlevel: 'L1' });
    await mk('ProjectNote', { project_id: open.id, author_user_id: owner, body: MARK.inote, visibility: 'internal', vlevel: 'L3' });
    await mk('ProjectNote', { project_id: hid.id, author_user_id: owner, body: MARK.hidden, visibility: 'internal', vlevel: 'L3' });
    const conv = await mk('Conversation', { business_id: BIZ, client_id: other.id, title: '[시험] 고객 방', channel_type: 'customer' });
    await mk('ConversationParticipant', { conversation_id: conv.id, user_id: owner });
    await mk('Message', { conversation_id: conv.id, sender_id: owner, content: MARK.chat });
    const task = await mk('Task', { business_id: BIZ, client_id: other.id, title: '[시험] 업무', created_by: owner, assignee_id: member, vlevel: 'L3', status: 'not_started' });
    await mk('TaskComment', { task_id: task.id, user_id: owner, content: MARK.tc, visibility: 'personal', vlevel: 'L1' });

    const block = async (scope, o) => (await Cue.buildCueContext({ businessId: BIZ, userId: scope && scope.userId, scope, query: '', businessTimezone: 'Asia/Seoul', ...o })).markdown || '';
    const helper = { audience: 'internal', personalScope: 'self' };
    let t;
    // ① 고객 방에 게시되는 답 — 누가 물었든 메모·요약 0
    for (const [n, s] of [['고객', sc], ['게스트(누군지 모름)', null], ['대표', so]]) {
      t = await block(s, { clientId: other.id });
      ok(`① 고객 방 답 — ${n} 이 물어도 우리 메모·요약 0`, t.includes('남의 고객') && !has(t).length, has(t).join());
    }
    // ② Cue 창 — 고객이 주소의 번호를 바꿔도 남의 고객 0 · 자기 것은 됨
    t = await block(sc, { ...helper, clientId: other.id });
    ok('② Cue 창 — 고객이 남의 고객 번호로 물으면 이름도 0', !t.includes('남의 고객') && !has(t).length, has(t).join());
    ok('② 대조 — 고객 자기 번호는 나온다', (await block(sc, { ...helper, clientId: own.id })).includes('## 고객 정보'));
    t = await block(so, { ...helper, clientId: other.id });
    ok('② 대조 — 대표의 Cue 창에는 메모·요약이 있다', has(t).includes('memo') && has(t).includes('summary'), has(t).join());
    t = await block(sm, { ...helper, clientId: other.id });
    ok('② 대조 — Q sale 보는 멤버도 메모가 있다', has(t).includes('memo'), has(t).join());
    // 메뉴를 숨긴 멤버
    const [perm] = await M.BusinessMemberPermission.findOrCreate({ where: { business_id: BIZ, user_id: member, menu_key: 'qsale' }, defaults: { level: 'write' } }).catch(() => [null]);
    if (perm) {
      const keep = perm.level; const fresh = perm._options?.isNewRecord;
      try { await perm.update({ level: 'none' }); t = await block(sm, { ...helper, clientId: other.id }); ok('② Q sale 이 숨겨진 멤버 — 메모·요약 0', !has(t).includes('memo') && !has(t).includes('summary'), has(t).join()); }
      finally { if (fresh) await perm.destroy(); else await perm.update({ level: keep }); }
    }
    // ③ 못 보는 프로젝트
    for (const [n, s] of [['참여 안 한 멤버', sm], ['관계없는 고객', sc]]) {
      t = await block(s, { ...helper, projectId: hid.id });
      ok(`③ 못 보는 프로젝트 — ${n} 0`, !t.includes('숨은 프로젝트') && !has(t).length, has(t).join());
    }
    t = await block(so, { ...helper, projectId: hid.id });
    ok('③ 대조 — 대표는 설명·단계가 있다', has(t).includes('desc') && has(t).includes('stage'), has(t).join());
    t = await block(null, { projectId: hid.id });
    ok('③ 고객 방에 걸린 프로젝트 — 게스트 질문에 이름·단계는 있고 설명은 0', t.includes('숨은 프로젝트') && has(t).includes('stage') && !has(t).includes('desc'), has(t).join());
    // ④⑤ 고객 타임라인(화면·Cue·요약 재료)
    const tl = async (id, o = {}) => has((await getClientTimeline(BIZ, other.id, { userId: id, limit: 60, channels: ALL_CHANNELS, ...o })).items);
    let h = await tl(member);
    ok('④ 남의 개인 메모(프로젝트·업무) 0', !h.includes('pnote') && !h.includes('tc'), h.join());
    ok('④ 대조 — 팀 메모는 보인다', h.includes('inote'), h.join());
    ok('④ 못 보는 프로젝트의 메모 0', !h.includes('hidden'), h.join());
    ok('⑤ 못 여는 대화방의 글 0', !h.includes('chat'), h.join());
    // 업무 댓글(tc)은 2026-12-26 부터 실린다(옛 조건 kind:null 은 한 건도 안 맞았다 — 컬럼은 NOT NULL)
    h = await tl(owner);
    ok('④⑤ 대조 — 대표(쓴 사람)는 넷 다 보인다', ['pnote', 'chat', 'hidden', 'tc'].every((k) => h.includes(k)), h.join());
    h = await tl(owner, { shared: true });
    ok('④ 여럿이 보는 AI 요약 재료 — 내 개인 메모도 0 · 대화는 있음', !h.includes('pnote') && !h.includes('tc') && h.includes('chat'), h.join());
    // ⑥ 멤버 명단
    const mem = await searchMembers({ userId: client, businessId: BIZ }, {}).then((r) => (r.items || []).length, (e) => `거절 ${e.message}`);
    ok('⑥ 고객이 멤버 찾기 — 거절', String(mem).startsWith('거절'), String(mem));
    ok('⑥ 대조 — 멤버는 됨', ((await searchMembers({ userId: member, businessId: BIZ }, {})).items || []).length > 1);
    ok('⑥ 고객 질문의 명단 줄 비어 있음', !/user_id \d+/.test(await tools.buildToolSystemContext(BIZ, undefined, client, { withRules: false })));
    ok('⑥ 대조 — 멤버 질문에는 명단이 있다', /user_id \d+/.test(await tools.buildToolSystemContext(BIZ, undefined, member, { withRules: false })));
  } catch (e) { bad += 1; console.error('검사가 멈춤:', e.message, e.errors?.map((x) => x.message) || '', (e.stack || '').split('\n')[1]); } finally {
    for (const [model, id] of made.reverse()) await M[model].destroy({ where: { id }, force: true }).catch((e) => console.error('정리 실패', model, id, e.message));
  }
  console.log(`실패 ${bad}`);
  await sequelize.close(); process.exit(bad ? 1 : 0);
})();
