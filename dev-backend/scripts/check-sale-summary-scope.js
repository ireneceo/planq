#!/usr/bin/env node
// 고객 AI 요약 두 판 (2026-12-26 D104) — 팀 전체가 읽는 요약에 «만든 사람만 보던 방·메일» 이 들어가지 않고, 그 재료를 다 볼 수 있는 사람만 넓은 판을 받는가.
//   개발 DB 전용 · AI 호출 0 (대역은 받은 접점 글을 그대로 요약문으로 되돌린다 — 새면 표지가 그대로 보인다).
//   node scripts/check-sale-summary-scope.js      옛 코드로 돌리려면 ROOT=<옛 dev-backend>
'use strict';
const path = require('path');
const fs = require('fs');
const ROOT = process.env.ROOT || path.join(__dirname, '..');
const at = (p) => path.join(ROOT, p);
require(path.join(__dirname, '../node_modules/dotenv')).config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const llm = require(at('services/llm'));
let calls = [];
llm.isEnabled = () => true;
llm.callLLM = async (o) => {
  const text = o.messages[1].content; calls.push(text);
  const marks = [...new Set(text.match(/ZQ[A-Z]+/g) || [])];
  return { content: JSON.stringify({ situation: [{ text: marks.join(' ') || '없음', refs: [1] }] }), model: 'gpt-4o-mini', input_tokens: 1, output_tokens: 1, fallback: false };
};
const M = require(at('models'));
const { sequelize } = require(at('config/database'));
const AS = require(at('middleware/access_scope'));
const Cue = require(at('services/cue_context'));
const S = require(at('services/saleSummary'));
const { getClient } = require(at('services/agent/tools/directory'));
const BIZ = 6;
let bad = 0;
const ok = (name, cond, extra = '') => { if (!cond) bad += 1; console.log(`${cond ? '✅' : '❌'} ${name}${extra ? ` — ${extra}` : ''}`); };
const PRIVATE = /ZQCHAT|ZQMAIL|ZQTASK|ZQINV|ZQNOTE/;
const J = (x) => JSON.stringify(x || '');

(async () => {
  if (process.env.NODE_ENV !== 'development') { console.error('개발서버에서만'); process.exit(1); }
  const made = [];
  const mk = async (model, v) => { const r = await M[model].create(v); made.push([model, r.id]); return r; };
  const uid = async (e) => (await M.User.findOne({ where: { email: `${e}@test.planq.kr` } })).id;
  const undo = [];
  const setMenu = async (user, menu, level) => {
    const w = { business_id: BIZ, user_id: user, menu_key: menu };
    const old = await M.BusinessMemberPermission.findOne({ where: w });
    if (old) { const keep = old.level; await old.update({ level }); undo.push(() => old.update({ level: keep })); } else { const r = await M.BusinessMemberPermission.create({ ...w, level }); undo.push(() => r.destroy()); }
  };
  const restore = async () => { while (undo.length) await undo.pop()(); };
  let usageBefore = null; const usage = () => M.CueUsage.findOne({ where: { business_id: BIZ, year_month: new Date().toISOString().slice(0, 7), action_type: 'summary' } });
  try {
    const [owner, member, member2] = await Promise.all(['owner', 'member1', 'member2'].map(uid));
    usageBefore = (await usage())?.toJSON() || null;
    const ago = (h) => new Date(Date.now() - h * 3600000);
    const mkClient = async (name) => mk('Client', { business_id: BIZ, display_name: name, status: 'active' });
    const consult = (c, title, h) => mk('ClientInteraction', { business_id: BIZ, client_id: c.id, kind: 'memo', occurred_at: ago(h), title, body: title, created_by: owner });
    const c = await mkClient('[시험] 요약 고객');
    await consult(c, 'ZQTEAM', 5);
    const conv = await mk('Conversation', { business_id: BIZ, client_id: c.id, title: '[시험] 방', channel_type: 'customer' });
    await mk('ConversationParticipant', { conversation_id: conv.id, user_id: owner });
    await mk('Message', { conversation_id: conv.id, sender_id: owner, content: 'ZQCHAT', createdAt: ago(4) });
    const v = (userId) => ({ userId });
    const status = (u, cl = c) => S.summaryStatus(BIZ, cl.id, v(u));
    const gen = (u, cl = c, o = {}) => { calls = []; return S.generateSaleSummary(BIZ, cl.id, { ...v(u), lang: 'ko', ...o }); };
    const row = (cl = c) => M.Client.findByPk(cl.id);
    const cue = async (u) => J(await Cue.getClientSnapshot(c.id, BIZ, await AS.getUserScope(u, BIZ), true)).replace(/"timeline":.*$/, '');
    const ai = async (u) => J((await getClient({ userId: u, businessId: BIZ, platformRole: null }, { client_id: c.id })).summary);

    // 6) 옛 요약
    await c.update({ summary: 'ZQCHAT 옛 요약', summary_json: { situation: [{ text: 'ZQCHAT', refs: [] }] }, summary_as_of: ago(1), summary_manual: false });
    ok('6 옛 AI 요약(무엇으로 만들었는지 모름)은 멤버에게 안 나간다 — 화면·Cue·AI 앱', !PRIVATE.test(J(await status(member)) + await cue(member) + await ai(member)));

    // 1)2) 대표가 만든다
    let r = await gen(owner);
    const teamIn = calls.find((t) => !t.includes('ZQCHAT')); const wideIn = calls.find((t) => t.includes('ZQCHAT'));
    ok('1 팀 판 재료에는 상담 기록만 · 넓은 판 재료에는 대화도', r.ok && calls.length === 2 && !!teamIn?.includes('ZQTEAM') && !!wideIn, `AI ${calls.length}회`);
    ok('6 다시 만들 때 옛 요약을 재료로 쓰지 않는다', !calls.some((t) => t.includes('옛 요약')));
    ok('2 clients.summary 에 대화 내용이 없다', !PRIVATE.test((await row()).summary || '') && ((await row()).summary || '').includes('ZQTEAM'));
    const u1 = await usage();
    ok('1 사용량은 누른 1회 = 1회', (u1?.action_count || 0) - (usageBefore?.action_count || 0) === 1, `${usageBefore?.action_count || 0}→${u1?.action_count}`);

    // 3)4)
    ok('3 멤버 — 화면·Cue·AI 앱 셋 다 팀 판(대화 0)', !PRIVATE.test(J(await status(member)) + await cue(member) + await ai(member)) && J(await status(member)).includes('ZQTEAM') && (await cue(member)).includes('ZQTEAM') && (await ai(member)).includes('ZQTEAM'));
    ok('3 대표 — 셋 다 넓은 판', J(await status(owner)).includes('ZQCHAT') && (await cue(owner)).includes('ZQCHAT') && (await ai(owner)).includes('ZQCHAT'));
    ok('3 상태 응답에 넓은 판·재료 번호가 섞이지 않는다', !/"wide"|"sources"/.test(J(await status(member)) + J(await status(owner))));
    const join = await mk('ConversationParticipant', { conversation_id: conv.id, user_id: member });
    ok('4 대조 — 멤버를 그 방에 넣으면 넓은 판이 된다', J(await status(member)).includes('ZQCHAT'));

    // 7) 갈아 끼우기
    await join.destroy(); await consult(c, 'ZQTEAMB', 3);
    r = await gen(member);
    let w = (await row()).summary_json?.wide;
    ok('7 못 보는 멤버가 눌러도 대표의 넓은 판은 그대로 · 팀 판은 새로', r.ok && w?.text?.includes('ZQCHAT') && ((await row()).summary || '').includes('ZQTEAMB') && !PRIVATE.test(calls.join()));
    const join2 = await mk('ConversationParticipant', { conversation_id: conv.id, user_id: member2 });
    const task = await mk('Task', { business_id: BIZ, client_id: c.id, title: 'ZQTASK', created_by: member2, assignee_id: member2, vlevel: 'L3', status: 'in_progress' });
    r = await gen(member2);
    w = (await row()).summary_json?.wide;
    ok('7 볼 수 있는 멤버는 갈아 끼우고 재료는 합쳐 적힌다', r.ok && w?.by === member2 && w.sources.conv.includes(conv.id) && w.sources.tasks.includes(task.id), J(w?.sources));
    ok('7 최신이면 다시 눌러도 AI 0회', (await gen(member2)).skipped === 'up_to_date' && calls.length === 0);

    // 8) 새 접점 수
    await mk('Message', { conversation_id: conv.id, sender_id: owner, content: 'ZQCHAT 새 글', createdAt: new Date(Date.now() + 2000) });
    ok('8 새 대화 — 볼 수 있는 사람만 «새 접점 1», 멤버는 0', (await status(owner)).new_items === 1 && (await status(member)).new_items === 0, `${(await status(owner)).new_items}/${(await status(member)).new_items}`);

    // 5) 채널마다의 문
    await gen(owner, c, { force: true });
    const m2wide = async () => J(await status(member2)).includes('ZQCHAT');
    ok('5 대조 — 다 볼 수 있으면 넓은 판', await m2wide());
    await setMenu(member2, 'qtalk', 'none'); ok('5 Q talk 숨김 → 팀 판', !(await m2wide())); await restore();
    await setMenu(member2, 'qtask', 'none'); ok('5 Q task 숨김 → 팀 판', !(await m2wide())); await restore();
    await task.update({ vlevel: 'L2', target_member_ids: [owner], created_by: owner, assignee_id: owner });
    ok('5 업무가 «특정 멤버» 로 좁혀지면 → 팀 판', !(await m2wide()));
    await task.update({ vlevel: 'L3', target_member_ids: null }); ok('5 대조 — 다시 넓히면 넓은 판', await m2wide());
    const inv = await mk('Invoice', { business_id: BIZ, invoice_number: `ZQ${Date.now() % 1e9}`, title: 'ZQINV', client_id: c.id, created_by: owner });
    await gen(owner, c, { force: true });
    ok('5 대조 — 청구가 들어가도 Q bill 을 보면 넓은 판', (await row()).summary_json.wide.sources.menus.includes('qbill') && await m2wide());
    await setMenu(member2, 'qbill', 'none'); ok('5 Q bill 숨김 → 팀 판', !(await m2wide())); await restore();
    const prj = await mk('Project', { business_id: BIZ, name: '[시험] 숨은', owner_user_id: owner, visibility: 'members', kind: 'client' });
    await mk('ProjectClient', { project_id: prj.id, client_id: c.id });
    await mk('ProjectNote', { project_id: prj.id, author_user_id: owner, body: 'ZQNOTE', visibility: 'internal', vlevel: 'L3' });
    await gen(owner, c, { force: true });
    ok('5 숨은 프로젝트 메모가 들어가면 → 팀 판', (await row()).summary_json.wide.sources.proj.includes(prj.id) && !(await m2wide()));
    await prj.update({ visibility: 'workspace' }); ok('5 대조 — 프로젝트를 전체 공개로 바꾸면 넓은 판', await m2wide());
    const acct = await mk('EmailAccount', { business_id: BIZ, email: 'zq2@test.invalid', imap_host: 'test.invalid', imap_username: 'zq', smtp_host: 'test.invalid', smtp_username: 'zq', owner_user_id: null, is_active: false });
    const th = await mk('EmailThread', { business_id: BIZ, account_id: acct.id, client_id: c.id, subject: 'ZQMAIL', last_message_at: new Date() });
    await mk('EmailMessage', { thread_id: th.id, business_id: BIZ, message_id: `<zq2-${process.pid}@test.invalid>`, direction: 'inbound', subject: 'ZQMAIL', from_email: 'a@test.invalid', body_text: 'ZQMAIL', sent_at: new Date() });
    await gen(owner, c, { force: true });
    ok('5 대조 — 공용 메일함을 볼 수 있으면 넓은 판', (await row()).summary_json.wide.sources.mail.includes(acct.id) && await m2wide());
    await setMenu(member2, 'qmail', 'none'); ok('5 Q mail 숨김 → 팀 판', !(await m2wide())); await restore();
    await acct.update({ viewer_mode: 'list' }); ok('5 메일함 볼 사람 명단 밖 → 팀 판', !(await m2wide())); await acct.update({ viewer_mode: 'all' });
    await join2.destroy(); ok('5 방에서 빠지면 → 팀 판', !(await m2wide()));

    // 9) 직접 수정
    let st = await status(owner);
    ok('9 직접 수정 칸의 처음 글 = 팀 판만', !!st.edit_text && !PRIVATE.test(st.edit_text) && PRIVATE.test(st.summary));
    st = await S.setManualSummary(BIZ, c.id, { userId: owner, text: '사람이 고친 글' });
    ok('9 저장하면 넓은 판이 지워지고 모두가 같은 글', !(await row()).summary_json && st.manual && (await status(member)).summary === '사람이 고친 글' && (await cue(member)).includes('사람이 고친 글'));
    ok('9 고친 글은 그냥 눌러서는 안 덮인다', (await gen(owner)).skipped === 'manual_summary' && calls.length === 0);

    // 10) 팀 재료 0
    const e = await mkClient('[시험] 상담 기록 없는 고객');
    const conv2 = await mk('Conversation', { business_id: BIZ, client_id: e.id, title: '[시험] 방2', channel_type: 'customer' });
    await mk('ConversationParticipant', { conversation_id: conv2.id, user_id: owner });
    await mk('Message', { conversation_id: conv2.id, sender_id: owner, content: 'ZQCHAT' });
    r = await gen(member, e); ok('10 상담 기록 없는 고객 — 멤버가 누르면 «요약할 기록 없음» · AI 0회', r.skipped === 'no_items' && calls.length === 0);
    r = await gen(owner, e);
    ok('10 대표가 누르면 넓은 판만 · 멤버에게는 «없음»', r.ok && J(r.status).includes('ZQCHAT') && !(await row(e)).summary && !(await status(member, e)).has_summary && (await status(member, e)).new_items === 0);

    // 11) 감사 기록 · 직접 읽는 곳
    await new Promise((res) => setTimeout(res, 300));
    const audits = await M.AuditLog.findAll({ where: { business_id: BIZ, action: 'client.summary_regenerate', target_id: [c.id, e.id] } });
    ok('11 감사 기록에 넓은 판 글 0', audits.length > 3 && !PRIVATE.test(J(audits)), `${audits.length}건`);
    const hits = [];
    const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const fp = path.join(d, f.name); if (f.isDirectory()) walk(fp); else if (f.name.endsWith('.js') && /summary_json|summary_as_of|summary_manual/.test(fs.readFileSync(fp, 'utf8'))) hits.push(path.relative(ROOT, fp)); } };
    for (const d of ['routes', 'services', 'mcp', 'middleware', 'utils']) walk(at(d));
    const allowed = ['services/saleSummary.js', 'services/clientResponse.js', 'services/exportSerializers.js', 'services/workspacePurge.js'];
    ok('11 요약 칸을 직접 읽는 파일이 문(saleSummary) 밖에 없다', !hits.some((f) => !allowed.includes(f)), hits.filter((f) => !allowed.includes(f)).join());
    void inv;
  } catch (e) { bad += 1; console.error('검사가 멈춤:', e.message, e.errors?.map((x) => x.message) || '', (e.stack || '').split('\n').slice(1, 3).join('')); } finally {
    await restore();
    const ids = made.filter(([m]) => m === 'Client').map(([, i]) => i);
    if (ids.length) await M.AuditLog.destroy({ where: { business_id: BIZ, target_type: 'client', target_id: ids } });
    const u = await usage();
    if (u && usageBefore) await u.update({ action_count: usageBefore.action_count, token_input: usageBefore.token_input, token_output: usageBefore.token_output, cost_usd: usageBefore.cost_usd }); else if (u) await u.destroy();
    for (const [model, i] of made.reverse()) await M[model].destroy({ where: { id: i }, force: true }).catch((e) => console.error('정리 실패', model, i, e.message));
  }
  console.log(`실패 ${bad}`);
  await sequelize.close(); process.exit(bad ? 1 : 0);
})();
