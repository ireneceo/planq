#!/usr/bin/env node
// Cue 재료 권한 2차 (2026-12-26 D102) — 메뉴를 숨긴 멤버 · 팀 주간보고 · 외부 AI 표면의 보안등급 · 예상 시간 예시 · 답장 초안 ·
//   업무 후보 · 숨은 프로젝트 메모/문서 이름 · 메일 첨부를 AI 재료로. 개발 DB 전용 · AI 호출 0(대역이 프롬프트만 잡는다).
//   node scripts/check-cue-scope-menus.js      옛 코드로 돌리려면 ROOT=<옛 dev-backend>
'use strict';
const path = require('path');
const fs = require('fs');
const ROOT = process.env.ROOT || path.join(__dirname, '..');
const at = (p) => path.join(ROOT, p);
require(path.join(__dirname, '../node_modules/dotenv')).config({ path: path.join(__dirname, '..', '.env'), quiet: true });
// ★ LLM 대역은 다른 모듈이 꺼내 가기 **전에** 끼운다
const llm = require(at('services/llm'));
let prompt = ''; let answer = 'ok';
llm.isEnabled = () => true;
llm.callLLM = async (o) => { prompt = JSON.stringify(o.messages); return { content: answer, model: 'stub', input_tokens: 0, output_tokens: 0, fallback: false }; };
const M = require(at('models'));
const { sequelize } = require(at('config/database'));
const AS = require(at('middleware/access_scope'));
const Cue = require(at('services/cue_context'));
const { getClientTimeline, ALL_CHANNELS } = require(at('services/clientTimeline'));
const BIZ = 6;
let bad = 0;
const ok = (name, cond, extra = '') => { if (!cond) bad += 1; console.log(`${cond ? '✅' : '❌'} ${name}${extra ? ` — ${extra}` : ''}`); };
const Z = 'ZQKEY';   // 검색어 — 아래 자료 제목에 전부 들어 있다
const MK = { task: 'ZQKEYTASK', client: 'ZQKEYCLIENT', mail: 'ZQKEYMAIL', post: 'ZQKEYPOST', file: 'ZQKEYFILE', mfile: 'ZQKEYATTACH', invoice: 'ZQKEYINV', secret: 'ZQKEYSECRET', event: 'ZQKEYEVENT' };
const seen = (x) => { const s = typeof x === 'string' ? x : JSON.stringify(x || ''); return Object.entries(MK).filter(([, v]) => s.includes(v)).map(([k]) => k); };

(async () => {
  if (process.env.NODE_ENV !== 'development') { console.error('개발서버에서만'); process.exit(1); }
  const made = []; const undo = []; const files = [];
  const mk = async (model, v) => { const r = await M[model].create(v); made.push([model, r.id]); return r; };
  const id = async (e) => (await M.User.findOne({ where: { email: `${e}@test.planq.kr` } })).id;
  const setMenu = async (user, menu, level) => {
    const w = { business_id: BIZ, user_id: user, menu_key: menu };
    const old = await M.BusinessMemberPermission.findOne({ where: w });
    if (old) { const keep = old.level; await old.update({ level }); undo.push(() => old.update({ level: keep })); } else { const r = await M.BusinessMemberPermission.create({ ...w, level }); undo.push(() => r.destroy()); }
  };
  const step = async (fn) => { try { await fn(); } finally { while (undo.length) await undo.pop()(); } };
  try {
    const [owner, member] = await Promise.all(['owner', 'member1'].map(id));
    const user = { id: member, platform_role: null };
    const p = { userId: member, businessId: BIZ, platformRole: null };
    const c = await mk('Client', { business_id: BIZ, display_name: MK.client, status: 'active' });
    const other = await mk('Task', { business_id: BIZ, client_id: c.id, title: MK.task, description: '본문', created_by: owner, assignee_id: owner, vlevel: 'L3', status: 'in_progress' });
    await mk('Task', { business_id: BIZ, title: '[시험] 기밀 업무', description: `${MK.secret} 내용`, created_by: owner, assignee_id: owner, vlevel: 'L3', security_level: 'confidential', status: 'in_progress' });
    const post = await mk('Post', { business_id: BIZ, title: MK.post, author_id: owner, vlevel: 'L3', status: 'published' });
    const inv = await mk('Invoice', { business_id: BIZ, invoice_number: `ZQ${Date.now() % 1e9}`, title: MK.invoice, client_id: c.id, created_by: owner });
    // 메일은 본인 개인 메일함으로 — 공용함은 mailViewers 가 메뉴를 이미 본다. is_active=false 라 수신기가 접속하지 않는다
    const acct = await mk('EmailAccount', { business_id: BIZ, email: 'zq@test.invalid', imap_host: 'test.invalid', imap_username: 'zq', smtp_host: 'test.invalid', smtp_username: 'zq', owner_user_id: member, is_active: false });
    const th = await mk('EmailThread', { business_id: BIZ, account_id: acct.id, client_id: c.id, subject: MK.mail, last_message_at: new Date() });
    const em = await mk('EmailMessage', { thread_id: th.id, business_id: BIZ, direction: 'inbound', message_id: `<zq-${process.pid}@test.invalid>`, subject: MK.mail, from_email: 'a@test.invalid', body_text: MK.mail, sent_at: new Date() });
    const dir = path.join(__dirname, '../uploads'); const fp = path.join(dir, `zq-scope-${process.pid}.txt`);
    fs.writeFileSync(fp, `${MK.mfile} 본문 견적 100원`); fs.writeFileSync(`${fp}.2`, '보통 파일 본문'); files.push(fp, `${fp}.2`);
    const file = await mk('File', { business_id: BIZ, uploader_id: owner, file_name: `${MK.file}.txt`, file_path: `${fp}.2`, file_size: 40, mime_type: 'text/plain', vlevel: 'L3' });
    const mfile = await mk('File', { business_id: BIZ, uploader_id: owner, file_name: `${MK.mfile}.txt`, file_path: fp, file_size: 40, mime_type: 'text/plain', vlevel: 'L3' });
    await mk('EmailAttachment', { message_id: em.id, filename: 'a.txt', file_id: mfile.id });
    const rep = await mk('BusinessWeeklyReport', { business_id: BIZ, week_start: '2099-01-05', week_end: '2099-01-11', finalized_at: new Date(), snapshot_data: {}, executive_summary: 'ZQWEEKLY' });

    const sm = () => AS.getUserScope(member, BIZ);
    const match = async (o = {}) => Cue.getWorkspaceMatches({ businessId: BIZ, scope: await sm(), query: Z, audience: 'internal', personalScope: 'self', userId: member, ...o });
    const tl = async (who = member, o = {}) => (await getClientTimeline(BIZ, c.id, { userId: who, limit: 60, channels: ALL_CHANNELS, ...o })).items;

    // ① 메뉴 — 있을 때 보이고(대조) 숨기면 0
    const base = seen(await match());
    ok('① 대조 — 메뉴가 다 있으면 업무·고객·메일·문서·파일이 재료에 있다', ['task', 'client', 'mail', 'post', 'file'].every((k) => base.includes(k)), base.join());
    for (const [menu, key, label] of [['qtask', 'task', '업무'], ['qsale', 'client', '고객'], ['qmail', 'mail', '메일'], ['qdocs', 'post', '문서'], ['qfile', 'file', '파일']]) {
      await step(async () => {
        await setMenu(member, menu, 'none');
        const s = seen(await match());
        ok(`① ${menu} 숨김 — ${label} 제목 0(다른 것은 그대로)`, !s.includes(key) && s.length >= 2, s.join());
      });
    }
    await step(async () => { await setMenu(member, 'qmail', 'none'); const s = seen(await match()); ok('⑦ qmail 숨김 — 파일 검색에 메일 첨부 0', !s.includes('mfile') && s.includes('file'), s.join()); });
    const snap = async (o = {}) => seen([await Cue.getClientSnapshot(c.id, BIZ, await sm(), true), await Cue.getClientSnapshot(c.id, BIZ, await sm(), false, { includeFinance: false, staffFields: true }),
      (await Cue.buildCueContext({ businessId: BIZ, userId: member, scope: await sm(), query: '', businessTimezone: 'Asia/Seoul', audience: 'internal', personalScope: 'self', clientId: c.id, ...o })).markdown]);
    ok('① 대조 — 주소의 고객 번호로 물으면 이름이 나온다', (await snap()).includes('client'));
    await step(async () => { await setMenu(member, 'qsale', 'none'); const s = await snap(); ok('① qsale 숨김 — 주소의 고객 번호로 물어도 이름 0(앱·옛 /mcp)', !s.includes('client'), s.join()); });
    const over = async () => Cue.getWorkspaceOverview({ businessId: BIZ, scope: await sm(), businessTimezone: 'Asia/Seoul', audience: 'internal' });
    const full = JSON.stringify(await over());
    await step(async () => {
      for (const m of ['qtask', 'qmail', 'qsale', 'qdocs', 'qfile']) await setMenu(member, m, 'none');
      const s = await match(); const o = JSON.stringify(await over());
      ok('① 다섯 메뉴를 다 숨기면 재료 0 · 현황도 달라진다', !seen(s).length && o !== full, seen(s).join());
    });

    // ② 청구 칸
    let h = seen(await tl());
    ok('② 대조 — 청구 메뉴가 있는 멤버는 화면과 같이 본다', h.includes('invoice'), h.join());
    await step(async () => { await setMenu(member, 'qbill', 'none'); h = seen(await tl()); ok('② qbill 숨김 — 타임라인에 청구 0', !h.includes('invoice') && h.includes('task'), h.join()); });
    await step(async () => { for (const m of ['qtask', 'qmail']) await setMenu(member, m, 'none'); h = seen(await tl()); ok('② qtask·qmail 숨김 — 타임라인에 업무·메일 0', !h.includes('task') && !h.includes('mail') && h.includes('invoice'), h.join()); });

    // ④ 팀 주간보고 요약
    const wk = async (s) => JSON.stringify(await Cue.getWeeklyReportSnapshot({ businessId: BIZ, scope: s }) || '').includes('ZQWEEKLY');
    await step(async () => { await setMenu(member, 'weekly_team', 'none'); ok('④ 팀 주간보고 권한 없는 멤버 — 0', !(await wk(await sm()))); });
    await step(async () => { await setMenu(member, 'weekly_team', 'read'); ok('④ 대조 — 권한 받은 멤버는 있다', await wk(await sm())); });
    ok('④ 대조 — 대표는 있다', await wk(await AS.getUserScope(owner, BIZ)));

    // ⑤ 예상 시간 예시
    const T = [];
    for (let i = 0; i < 4; i += 1) {
      const t = await mk('Task', { business_id: BIZ, title: i < 1 ? 'ZQPRIVATE' : `ZQOPEN${i}`, created_by: owner, assignee_id: owner, vlevel: i < 1 ? 'L1' : 'L3', status: 'in_progress' });
      T.push(t); await mk('TaskEstimation', { task_id: t.id, business_id: BIZ, value: 1, source: 'user', createdAt: new Date(Date.now() + 1000 * (10 + i)) });
    }
    answer = '{"hours":1,"reason":"x"}';
    const est = require(at('routes/task_estimations')).callAiEstimate;
    await est('시험', '', BIZ, member);
    ok('⑤ 예상 시간 예시 — 남의 나만 보기 업무 제목 0 · 볼 수 있는 업무는 있음', !prompt.includes('ZQPRIVATE') && prompt.includes('ZQOPEN'));
    await est('시험', '', BIZ, owner);
    ok('⑤ 대조 — 쓴 사람에게는 자기 것이 예시로 있다', prompt.includes('ZQPRIVATE'));

    // ⑥ 답장 초안
    const conv = await mk('Conversation', { business_id: BIZ, client_id: c.id, title: '[시험] 고객 방', channel_type: 'customer' });
    await mk('ConversationParticipant', { conversation_id: conv.id, user_id: owner });
    await mk('Message', { conversation_id: conv.id, sender_id: owner, content: 'ZQVISIBLE' });
    await mk('Message', { conversation_id: conv.id, sender_id: owner, content: 'ZQINTERNAL', is_internal: true });
    await mk('Message', { conversation_id: conv.id, sender_id: owner, content: 'ZQDELETED', is_deleted: true });
    await mk('Message', { conversation_id: conv.id, sender_id: owner, content: 'ZQDRAFT', is_ai: true, ai_mode_used: 'draft', ai_draft_approved: null });
    answer = '초안';
    const exec = require(at('services/cue_task_executor')).execDraftReply;
    await exec({ title: '답장', business_id: BIZ, cue_context_ref: { conversation_id: conv.id } }, { principalId: owner, scope: await AS.getUserScope(owner, BIZ) });
    ok('⑥ 답장 초안 재료 — 내부 메모·삭제 글·승인 전 초안 0 · 고객이 본 글은 있음', prompt.includes('ZQVISIBLE') && !/ZQINTERNAL|ZQDELETED|ZQDRAFT/.test(prompt));

    // ⑧ 외부 AI 표면
    let s = await match({ query: MK.secret, audience: 'client_facing', personalScope: 'none' });
    ok('⑧ 외부 표면 검색 — 기밀 업무 설명으로 찾거나 싣지 않는다', !seen(s).includes('secret'));
    s = await match({ query: MK.secret });
    ok('⑧ 대조 — 앱 안에서는 찾는다', seen(s).includes('secret'));

    // ⑨-1 노트 후보
    const sid = 990000001 + (process.pid % 1000);
    const cand = (title, by, biz = BIZ) => mk('TaskCandidate', { qnote_session_id: sid, business_id: biz, title, extracted_by_user_id: by, status: 'pending' });
    await cand('ZQCANDMINE', member); await cand('ZQCANDOTHER', owner); await cand('ZQCANDTENANT', owner, 7);
    answer = '{"tasks":[]}';
    await require(at('services/task_extractor')).extractNoteTaskCandidates({ text: '회의', title: '', qnoteSessionId: sid, userId: member, businessId: BIZ });
    ok('⑨ 노트 업무 추출 — 남의 후보·다른 워크스페이스 후보 제목 0 · 내 것은 있음', prompt.includes('ZQCANDMINE') && !/ZQCANDOTHER|ZQCANDTENANT/.test(prompt));

    // ⑨-2 숨은 프로젝트
    const S = require(at('services/searchScope'));
    const mkP = async (name, visibility) => { const r = await mk('Project', { business_id: BIZ, name, owner_user_id: owner, visibility, kind: 'client' }); await mk('ProjectNote', { project_id: r.id, author_user_id: owner, body: `ZQNOTE ${name}`, visibility: 'internal', vlevel: 'L3' }); return r; };
    const hid = await mkP('ZQHIDPROJ', 'members'); const open = await mkP('ZQOPENPROJ', 'workspace');
    const notes = JSON.stringify(await S.searchProjectNotes(await S.buildScopedWheres(member, BIZ, null), S.makeMatcher('ZQNOTE'), { limit: 20 }));
    ok('⑨ 메모 검색 — 숨은 프로젝트 0 · 공개 프로젝트는 있음', notes.includes('ZQOPENPROJ') && !notes.includes('ZQHIDPROJ'));
    const mine = await mk('Post', { business_id: BIZ, title: '[시험] 내 문서', author_id: member, vlevel: 'L3', status: 'published' });
    const DW = require(at('services/agent/tools/docs_write'));
    const mv = (pid) => DW.previewMove(p, { document_id: mine.id, project_id: pid }).then((r) => JSON.stringify(r), (e) => `거절 ${e.message}`);
    ok('⑨ 문서 옮기기 미리보기 — 숨은 프로젝트 이름 0', !(await mv(hid.id)).includes('ZQHIDPROJ'));
    ok('⑨ 대조 — 보이는 프로젝트는 이름이 나온다', (await mv(open.id)).includes('ZQOPENPROJ'));

    // ⑨-3 업무에 붙은 문서
    const att = (pid, name) => mk('TaskAttachment', { business_id: BIZ, task_id: other.id, post_id: pid, original_name: name, stored_name: '', file_path: '', file_size: 0, uploaded_by: owner });
    const priv = await mk('Post', { business_id: BIZ, title: 'ZQPRIVDOC', author_id: owner, vlevel: 'L1', status: 'published' });
    await att(priv.id, 'ZQPRIVDOC'); await att(post.id, 'ZQPUBDOC');
    const gt = JSON.stringify(await require(at('services/agent/tools/tasks')).getTask(p, { task_id: other.id }));
    ok('⑨ 업무 읽기 — 못 보는 첨부 문서 제목 0 · 볼 수 있는 것은 있음', gt.includes('ZQPUBDOC') && !gt.includes('ZQPRIVDOC'));

    // ⑨-4 메일 첨부 파일을 번호로
    const cf = async () => JSON.stringify(await require(at('services/cueFiles')).buildCueFileContext({ businessId: BIZ, userId: member, scope: await sm(), currentIds: [mfile.id, file.id], historyIds: [] }));
    answer = '{}';
    const inX = async () => { prompt = ''; await require(at('services/invoiceExtract')).buildInvoiceDraft({ businessId: BIZ, user, body: { file_ids: [mfile.id] } }); return prompt.includes(MK.mfile); };
    ok('⑨ 대조 — Q mail 이 있으면 메일 첨부를 읽는다', (await cf()).includes(`${MK.mfile}.txt`) && await inX());
    await step(async () => { await setMenu(member, 'qmail', 'none'); ok('⑨ qmail 숨김 — 메일 첨부는 Cue·청구서 초안 재료가 안 된다', !(await cf()).includes(`${MK.mfile}.txt`) && !(await inX()) && (await cf()).includes(MK.file)); });

    // 덤 — 멤버가 아닌 플랫폼 관리자
    const admin = await id('admin');
    ok('덤 — 멤버 아닌 플랫폼 관리자도 대화가 보인다', (await tl(admin, { platformRole: 'platform_admin' })).some((x) => x.type === 'chat'));
    ok('덤 대조 — 관리자 표시 없이 부르면 닫힌다', !(await tl(admin)).length || !(await tl(admin)).some((x) => ['chat', 'task', 'invoice'].includes(x.type)));
    void inv; void rep;
  } catch (e) { bad += 1; console.error('검사가 멈춤:', e.message, e.errors?.map((x) => x.message) || '', (e.stack || '').split('\n').slice(1, 3).join('')); } finally {
    for (const [model, i] of made.reverse()) await M[model].destroy({ where: { id: i }, force: true }).catch((e) => console.error('정리 실패', model, i, e.message));
    for (const f of files) fs.rmSync(f, { force: true });
  }
  console.log(`실패 ${bad}`);
  await sequelize.close(); process.exit(bad ? 1 : 0);
})();
