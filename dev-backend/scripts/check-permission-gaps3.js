#!/usr/bin/env node
// Cue 재료 권한 3차 (2027-01-01) — ① 회사 메일 첨부를 파일 번호로 · ② 브리프 공개 범위 · ③ 숨은 프로젝트 이름 · ④ 숨은 프로젝트 번호로 저장.
//   실제 라우트를 이 프로세스에 띄워 실제 HTTP 로 부른다(AI 호출·색인은 대역 — 비용 0). 1회용 워크스페이스, 끝나면 지운다. 개발 DB 전용.
//   node scripts/check-permission-gaps3.js      옛 코드로 돌리려면(양성 대조) ROOT=<옛 dev-backend>
'use strict';
const path = require('path'); const fs = require('fs');
const ROOT = process.env.ROOT || path.join(__dirname, '..');
const at = (p) => path.join(ROOT, p);
require(path.join(__dirname, '../node_modules/dotenv')).config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const llm = require(at('services/llm'));   // 대역은 다른 모듈이 꺼내 가기 전에
llm.isEnabled = () => true;
llm.callLLM = async () => ({ content: '{"summary":"요약","view_kind":"file","by_file":[]}', model: 'stub', input_tokens: 0, output_tokens: 0, fallback: false });
const express = require('express');
const M = require(at('models'));
require(at('services/kb_service')).indexDocument = async () => {};
const { withTempBiz } = require(at('scripts/lib/tempBiz'));
const { generateAccessToken } = require(at('services/authTokens'));
let bad = 0; let n = 0;
const eq = (name, got, want) => { n += 1; const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad += 1; console.log(`${ok ? '✅' : '❌'} ${name}${ok ? '' : ` — ${JSON.stringify(got)} (기대 ${JSON.stringify(want)})`}`); };
const dir = path.join(ROOT, 'uploads', `gap3-${process.pid}`);   // 파일마다 경로가 달라야 한다 — 업무·채팅 첨부는 경로로 이어진다
let fno = 0; const newPath = () => { fno += 1; const p = path.join(dir, `gap3-body-${fno}.txt`); fs.writeFileSync(p, `견적 본문 ${fno}`); return p; };
const memoSvc = require(at('services/qnoteContext')); memoSvc.createMemo = async () => ({ status: 'ok', memo: { id: 0, title: 't' } });   // 받아쓰기 서버에 행을 남기지 않는다

async function main() {
  const app = express(); app.use(express.json());
  for (const [u, r] of [['/api/files', 'files'], ['/api/tasks', 'task_attachments'], ['/api/message-attachments', 'message_attachments'], ['/api/posts', 'posts'], ['/api/clients', 'clients'], ['/api/sale', 'sale'], ['/api/sale', 'sale_interactions'], ['/api', 'kb']]) app.use(u, require(at(`routes/${r}`)));
  app.use(require(at('middleware/errorHandler')).errorHandler || ((e, _q, res, _n) => res.status(500).json({ message: e.message })));
  const srv = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const API = `http://127.0.0.1:${srv.address().port}`;
  fs.mkdirSync(dir, { recursive: true });
  try {
    await withTempBiz(async (make, { owner }) => {
      const [m1, m2, cu] = await Promise.all(['member1', 'member2', 'client'].map((k) => M.User.findOne({ where: { email: `${k}@test.planq.kr` } })));
      const b = await make({ plan: 'pro' }); const B = b.id;
      for (const m of [m1, m2]) await M.BusinessMember.create({ business_id: B, user_id: m.id, role: 'member' });
      const call = async (u, method, p, body, form) => {
        const r = await fetch(API + p, { method, headers: { Authorization: `Bearer ${generateAccessToken(u)}`, 'X-Workspace-Id': String(B), ...(form ? {} : { 'Content-Type': 'application/json' }) }, body: form || (body ? JSON.stringify(body) : undefined) });
        const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch { /* 파일 */ }
        return { s: r.status, d: j.data, m: j.message, t };
      };
      const mkFile = (name, o = {}) => M.File.create({ business_id: B, uploader_id: owner.id, file_name: `${name}.txt`, file_path: newPath(), file_size: 20, mime_type: 'text/plain', vlevel: 'L3', ...o });
      const mkPost = (title, o = {}) => M.Post.create({ business_id: B, title, author_id: owner.id, vlevel: 'L3', status: 'published', content_text: '본문', ...o });
      const menu = (u, k, level) => M.BusinessMemberPermission.upsert({ business_id: B, user_id: u.id, menu_key: k, level });
      const P = { userId: m1.id, businessId: B, platformRole: null, scopes: ['projects:read', 'docs:write', 'sale:write', 'notes:write'], provider: 'test' };
      const actor = { kind: 'user', userId: m1.id, platformRole: null, channel: { kind: 'agent', provider: 'test' } };
      const tool = async (f) => { try { return { ok: await f() }; } catch (e) { return { e: e.message }; } };
      // 숨은 프로젝트(대표만) · 열린 프로젝트 · m1 이 든 프로젝트
      const mkPrj = (name, v) => M.Project.create({ business_id: B, name, status: 'active', owner_user_id: owner.id, visibility: v });
      const [hid, open, mine] = [await mkPrj('GAPHIDDEN', 'members'), await mkPrj('GAPOPEN', 'workspace'), await mkPrj('GAPMINE', 'members')];
      for (const u of [owner, m1]) await M.ProjectMember.create({ project_id: mine.id, user_id: u.id, role: 'member' });
      const c = await M.Client.create({ business_id: B, user_id: cu.id, display_name: '고객', status: 'active' });

      // ── ① 메일 첨부 ──
      const acct = await M.EmailAccount.create({ business_id: B, email: 'g@example.invalid', imap_host: 'x.invalid', imap_username: 'x', smtp_host: 'x.invalid', smtp_username: 'x', is_active: false, viewer_mode: 'all' });
      const th = await M.EmailThread.create({ business_id: B, account_id: acct.id, subject: 's', last_message_at: new Date() });
      const msg = (o) => M.EmailMessage.create({ thread_id: th.id, business_id: B, message_id: `<g${Math.random()}@x.invalid>`, from_email: 'a@example.invalid', sent_at: new Date(), ...o });
      const attach = async (m, f) => M.EmailAttachment.create({ message_id: m.id, filename: 'a.txt', file_id: f.id });
      const inF = await mkFile('받은첨부'); await attach(await msg({ direction: 'inbound' }), inF);
      const colF = await mkFile('수집분'); await attach(await msg({ direction: 'outbound', source_folder: 'sent' }), colF);
      const sentF = await mkFile('보낸 회사자료'); await attach(await msg({ direction: 'outbound', sent_by_user_id: owner.id }), sentF);
      const myF = await mkFile('내가 올린 것', { uploader_id: m1.id }); await attach(await msg({ direction: 'outbound', sent_by_user_id: owner.id }), myF);
      const plain = await mkFile('보통 파일');
      const dl = async (u, f) => (await call(u, 'GET', `/api/files/${B}/${f.id}/download`)).s;
      const myTask = await M.Task.create({ business_id: B, title: '내 업무', created_by: m1.id, assignee_id: m1.id, vlevel: 'L3', status: 'in_progress' });
      const myPost = await mkPost('내 문서', { author_id: m1.id });
      const room = await M.Conversation.create({ business_id: B, title: '팀 방', channel_type: 'internal' });
      await M.ConversationParticipant.create({ conversation_id: room.id, user_id: m1.id, role: 'member' });
      const said = await M.Message.create({ conversation_id: room.id, sender_id: m1.id, content: 'x' });
      const doors = async (f) => ({
        down: await dl(m1, f),
        zip: (await call(m1, 'POST', `/api/files/${B}/bulk-download`, { ids: [`direct-${f.id}`] })).s,
        share: (await call(m1, 'POST', `/api/files/${B}/${f.id}/share-link`, {})).s,
        task: (await call(m1, 'POST', `/api/tasks/${myTask.id}/attachments/link`, { file_ids: [f.id] })).s,
        chat: (await call(m1, 'POST', `/api/message-attachments/${room.id}/${said.id}/link-existing`, { file_id: f.id })).s,
        post: (await call(m1, 'POST', `/api/posts/${myPost.id}/attachments`, { file_ids: [f.id] })).s,
        kb: (await call(m1, 'POST', `/api/businesses/${B}/kb/documents`, { title: 'k', vlevel: 'L1', attached_file_ids: [f.id] })).s,
        brief: (await call(m1, 'POST', '/api/posts/brief', { business_id: B, title: 't', attached_file_ids: [f.id] })).s,
      });
      const openAll = Object.values(await doors(plain));
      eq('① 대조 — 보통 파일은 여덟 문이 다 열린다', openAll.every((s) => s < 300), true);
      eq('① 대조 — 메뉴가 있으면 메일 첨부를 받는다', await dl(m1, inF), 200);
      await menu(m1, 'qmail', 'none');
      const D = await doors(inF);
      eq('① 메뉴 숨김 — 받은 첨부는 여덟 문이 다 닫힌다', Object.entries(D).filter(([, s]) => s < 400).map(([k, s]) => `${k}:${s}`), []);
      eq('① 메뉴 숨김 — 보낸편지함 수집분도 닫힌다', await dl(m1, colF), 403);
      eq('① 메뉴 숨김 — PlanQ 로 보낸 회사 자료·내가 올린 것·보통 파일은 열린다', [await dl(m1, sentF), await dl(m1, myF), await dl(m1, plain)], [200, 200, 200]);
      eq('① 대표·메뉴 있는 멤버는 그대로', [await dl(owner, inF), await dl(m2, inF)], [200, 200]);
      // 이미 나눠 준 자리 — 붙이면 열리고 떼면 닫힌다
      const place = async (label, model, v, want) => { const r = await M[model].create(v); eq(`① ${label}`, await dl(m1, inF), want); await r.destroy({ force: true }); };
      const op = await mkPost('팀 문서'); const pp = await mkPost('대표만', { vlevel: 'L1' });
      await place('팀 문서에 붙어 있으면 열린다', 'PostAttachment', { post_id: op.id, file_id: inF.id }, 200);
      await place('내가 못 보는 문서에 붙어 있으면 닫힌다', 'PostAttachment', { post_id: pp.id, file_id: inF.id }, 403);
      await place('연락처 사진이면 열린다', 'ClientContact', { business_id: B, client_id: c.id, name: 'n', photo_file_id: inF.id }, 200);
      await place('사람이 붙인 Q info 면 열린다', 'KbDocument', { business_id: B, title: 'k', scope: 'workspace', vlevel: 'L3', attached_file_ids: [inF.id], uploaded_by: owner.id, source_type: 'manual' }, 200);
      await place('자동 색인된 Q info 는 나눠 준 것이 아니다', 'KbDocument', { business_id: B, title: 'k', scope: 'workspace', vlevel: 'L3', source_file_id: inF.id, uploaded_by: owner.id, source_type: 'file' }, 403);
      await place('업무 첨부면 열린다', 'TaskAttachment', { business_id: B, task_id: myTask.id, file_path: inF.file_path, original_name: 'a', stored_name: 'a', file_size: 1, uploaded_by: owner.id, context: 'task' }, 200).catch((e) => { bad += 1; console.log('❌ 업무 첨부 장면', e.message); });
      const inv = await M.Invoice.create({ business_id: B, invoice_number: `G${Date.now() % 1e9}`, title: 'i', client_id: c.id, created_by: owner.id });
      await place('청구서 첨부 — Q bill 메뉴가 있으면 열린다', 'InvoiceAttachment', { business_id: B, invoice_id: inv.id, file_id: inF.id }, 200);
      await menu(m1, 'qbill', 'none');
      await place('청구서 첨부 — Q bill 메뉴도 없으면 닫힌다', 'InvoiceAttachment', { business_id: B, invoice_id: inv.id, file_id: inF.id }, 403);
      await menu(m1, 'qbill', 'write');
      eq('① 떼면 다시 닫힌다', await dl(m1, inF), 403);
      await menu(m1, 'qmail', 'write');

      // ── ② 브리프 ──
      const brief = async (body, u = m1) => {
        const r = await call(u, 'POST', '/api/posts/brief', { business_id: B, title: '브리프', ...body });
        if (r.s !== 201) return { s: r.s, m: r.m };
        const p = await M.Post.findByPk(r.d.post_id);
        const sees = []; for (const [k, x] of [['o', owner], ['m1', m1], ['m2', m2], ['c', cu]]) if ((await call(x, 'GET', `/api/posts/${p.id}`)).s === 200) sees.push(k);
        return { id: p.id, v: p.vlevel, sees: sees.join() };
      };
      const V = async (body, u) => { const r = await brief(body, u); return r.s ? r : [r.v, r.sees]; };
      eq('② 대조 — 글만이면 종전대로 팀 전체', await V({ text_blocks: ['x'] }), ['L3', 'o,m1,m2']);
      eq('② 대조 — 팀 전체 재료면 팀 전체', await V({ attached_file_ids: [plain.id] }), ['L3', 'o,m1,m2']);
      const priv = await mkPost('내 비밀', { author_id: m1.id, vlevel: 'L1' });
      eq('② 나만 보기 문서가 섞이면 나만 보기', await V({ attached_post_ids: [priv.id, op.id] }), ['L1', 'm1']);
      const pf = await mkFile('내 파일', { uploader_id: m1.id, vlevel: 'L1' });
      eq('② 나만 보기 파일이 섞이면 나만 보기', await V({ attached_file_ids: [pf.id] }), ['L1', 'm1']);
      const lp = await mkPost('둘만', { vlevel: 'L2', target_member_ids: [owner.id, m1.id] });
      eq('② 특정 멤버 문서면 그 사람들만', await V({ attached_post_ids: [lp.id] }), ['L2', 'o,m1']);
      const all3 = await mkPost('셋 다 지정', { vlevel: 'L2', target_member_ids: [owner.id, m1.id, m2.id] });
      eq('② 명단이 지금 전원이어도 워크스페이스로 넓히지 않는다', await V({ attached_post_ids: [all3.id] }), ['L2', 'o,m1,m2']);
      const mp = await mkPost('프로젝트 문서', { vlevel: 'L2', project_id: mine.id });
      eq('② 같은 프로젝트 문서면 프로젝트 멤버', await V({ project_id: mine.id, attached_post_ids: [mp.id] }), ['L2', 'o,m1']);
      eq('② 프로젝트 문서를 프로젝트 밖 브리프로 — 읽는 사람만', await V({ attached_post_ids: [mp.id] }), ['L2', 'o,m1']);
      eq('② 프로젝트 문서를 다른 열린 프로젝트에 — 읽는 사람만', await V({ project_id: open.id, attached_post_ids: [mp.id] }), ['L2', 'o,m1']);
      eq('② 숨은 프로젝트 번호 = 없는 번호', [await V({ project_id: hid.id, text_blocks: ['x'] }), await V({ project_id: 999999999, text_blocks: ['x'] })], [{ s: 404, m: 'project_not_found' }, { s: 404, m: 'project_not_found' }]);
      await menu(m2, 'qmail', 'none');
      eq('② 메일 첨부가 재료면 메일을 못 보는 멤버는 빠진다', await V({ attached_file_ids: [inF.id] }), ['L2', 'o,m1']);
      await menu(m2, 'qmail', 'write');
      const inner = await mkPost('고객도 보는 글', { project_id: mine.id });
      await M.ProjectClient.create({ project_id: mine.id, client_id: c.id, contact_user_id: cu.id });
      eq('② 대조 — 고객도 읽는 재료면 프로젝트 고객까지', await V({ project_id: mine.id, attached_post_ids: [inner.id] }), ['L2', 'o,m1,c']);
      eq('② 고객이 못 읽는 재료가 섞이면 고객은 빠진다', await V({ project_id: mine.id, attached_post_ids: [inner.id, op.id] }), ['L2', 'o,m1']);
      // 좁게 저장된 까닭 표지 · 만든 뒤 범위 바꾸기(2027-01-02 — 자료 정리 화면의 공개 범위 창)
      const why = async (body) => (await M.Post.findByPk((await brief(body)).id)).brief_meta.narrowed;
      eq('② 까닭 표지 — 나만 · 명단 · 좁히지 않음', [await why({ attached_post_ids: [priv.id] }), await why({ attached_post_ids: [lp.id] }), await why({ attached_post_ids: [op.id] })], ['self', 'listed', null]);
      const sees = async (id) => { const o = []; for (const [k, x] of [['o', owner], ['m1', m1], ['m2', m2], ['c', cu]]) if ((await call(x, 'GET', `/api/posts/${id}`)).s === 200) o.push(k); return o.join(); };
      const setVis = (u, id, body) => call(u, 'PUT', `/api/posts/${id}/visibility`, body);
      const wb = await brief({ attached_post_ids: [priv.id] });
      eq('② 나만 보기 브리프 — 남은 못 넓힌다', [(await setVis(owner, wb.id, { level: 'L3' })).s, (await setVis(m2, wb.id, { level: 'L3' })).s, await sees(wb.id)], [403, 403, 'm1']);
      eq('② 만든 사람이 팀 전체로 넓히면 팀이 본다', [(await setVis(m1, wb.id, { level: 'L3' })).s, await sees(wb.id)], [200, 'o,m1,m2']);
      const pb = await brief({ project_id: open.id, attached_post_ids: [lp.id] });
      for (const u of [m1, m2]) await M.ProjectMember.findOrCreate({ where: { project_id: open.id, user_id: u.id }, defaults: { role: 'member' } });
      const keep = await setVis(m1, pb.id, { level: 'L2', target_member_ids: [owner.id, m1.id] });
      eq('② 프로젝트 문서의 «특정 멤버» 를 그대로 적용해도 프로젝트 전체로 넓어지지 않는다', [keep.s, keep.d?.project_id === open.id, await sees(pb.id)], [200, true, 'o,m1']);
      eq('② 대조 — «특정 프로젝트» 를 고르면 명단이 비고 프로젝트가 본다', [(await setVis(m1, pb.id, { level: 'L2', project_id: open.id })).s, await sees(pb.id)], [200, 'o,m1,m2']);
      // 같은 프로젝트의 고객 — 프로젝트 전체면 열리고, 특정 멤버로 좁히면 상세·목록 둘 다 닫힌다
      const cp = await mkPost('고객도 보던 문서', { project_id: mine.id, author_id: m1.id, vlevel: 'L2' });
      const inList = async (u) => { const r = await call(u, 'GET', `/api/posts?business_id=${B}&project_id=${mine.id}`); return JSON.stringify(r.d).includes(`"id":${cp.id},`); };
      eq('② 대조 — 프로젝트 전체면 그 고객도 본다(상세·목록)', [await sees(cp.id), await inList(cu)], ['o,m1,c', true]);
      await setVis(m1, cp.id, { level: 'L2', target_member_ids: [m1.id] });
      eq('② 특정 멤버로 좁히면 그 프로젝트 고객에게도 닫힌다(상세·목록)', [await sees(cp.id), await inList(cu), await inList(m1)], ['m1', false, true]);
      eq('② 못 보는 프로젝트·없는 번호로는 옮길 수 없다', [(await setVis(m1, cp.id, { level: 'L2', project_id: hid.id })).m, (await setVis(m1, cp.id, { level: 'L2', project_id: 999999999 })).m, (await M.Post.findByPk(cp.id)).project_id === mine.id], ['project_not_found', 'project_not_found', true]);
      eq('② 멤버가 아닌 사람은 명단에 못 넣는다', (await setVis(m1, pb.id, { level: 'L2', target_member_ids: [cu.id] })).s, 400);
      // 후속 문서
      const lb = await brief({ attached_post_ids: [lp.id] });
      const fu = await call(owner, 'POST', `/api/posts/${lb.id}/follow-up`, { mode: 'manual', kind: 'custom' });
      const fp2 = fu.d ? await M.Post.findByPk(fu.d.id) : null;
      eq('② 후속 문서는 명단도 물려받는다', [fu.s, fp2?.vlevel, (fp2?.target_member_ids || []).map(Number).sort((a, z) => a - z)], [201, 'L2', [owner.id, m1.id].sort((a, z) => a - z)]);
      eq('② 못 보는 브리프로 후속 문서를 못 만든다', (await call(m2, 'POST', `/api/posts/${lb.id}/follow-up`, { mode: 'manual' })).s, 404);

      // ── ③ 이름 ──
      for (const p of [hid]) await M.ProjectClient.create({ project_id: p.id, client_id: c.id, contact_user_id: cu.id });
      const hc = await M.Conversation.create({ business_id: B, title: 'GAPHIDDEN 대화', channel_type: 'customer', project_id: hid.id, client_id: c.id });
      await M.ConversationParticipant.create({ conversation_id: hc.id, user_id: cu.id, role: 'client' });
      await M.ClientInteraction.create({ business_id: B, client_id: c.id, project_id: hid.id, kind: 'memo', title: 't', body: 'b', occurred_at: new Date(), created_by: owner.id });
      const Dir = require(at('services/agent/tools/directory'));
      const Pc = { ...P }; const Po = { ...P, userId: owner.id };
      const names = async (u, p) => {
        const out = {};
        out.sale = (await call(u, 'GET', `/api/sale/${B}/clients/${c.id}`)).t; out.client = (await call(u, 'GET', `/api/clients/${B}/${c.id}`)).t;
        out.tool = JSON.stringify(await tool(() => Dir.getClient(p, { client_id: c.id }))); out.list = JSON.stringify(await tool(() => Dir.listClientInteractions(p, { client_id: c.id })));
        return Object.fromEntries(Object.entries(out).map(([k, t]) => [k, [t.includes('GAPHIDDEN'), t.includes('GAPMINE')]]));
      };
      eq('③ 멤버 — 숨은 프로젝트 이름 0 · 볼 수 있는 것은 그대로', await names(m1, Pc), { sale: [false, true], client: [false, true], tool: [false, true], list: [false, false] });
      eq('③ 대조 — 대표는 다 본다', await names(owner, Po), { sale: [true, true], client: [true, true], tool: [true, true], list: [true, false] });
      eq('③ 숨은 프로젝트로 거르면 없는 것과 같다', (await tool(() => Dir.listClientInteractions(Pc, { client_id: c.id, project_id: hid.id }))).e, 'project_not_found');

      // ── ④ 저장 ──
      const kb = `/api/businesses/${B}/kb/documents`;
      const up = (pid) => { const f = new FormData(); f.append('file', new Blob(['본문'], { type: 'text/plain' }), 'a.txt'); f.append('vlevel', 'L2'); f.append('project_id', String(pid)); return f; };
      const myKb = await M.KbDocument.create({ business_id: B, title: 'k', body: 'b', scope: 'private', vlevel: 'L1', uploaded_by: m1.id, source_type: 'manual' });
      const KW = require(at('services/agent/tools/knowledge_write')); const NT = require(at('services/agent/tools/notes'));
      const save = async (pid) => {
        const o = {};
        const http = async (k, ...a) => { const r = await call(m1, ...a); o[k] = r.s < 300 ? 'ok' : `${r.s} ${r.m}`; };
        await http('등록', 'POST', kb, { title: 't', body: 'b', vlevel: 'L2', project_id: pid });
        await http('등록(옛)', 'POST', kb, { title: 't', body: 'b', scope: 'project', project_id: pid });
        await http('올리기', 'POST', `${kb}/upload`, null, up(pid));
        await http('파일에서', 'POST', `${kb}/import-from-file`, { file_id: plain.id, scope: 'project', project_id: pid });
        await http('문서에서', 'POST', `${kb}/import-from-post`, { post_id: op.id, scope: 'project', project_id: pid });
        await http('수정', 'PUT', `${kb}/${myKb.id}`, { vlevel: 'L2', project_id: pid });
        await myKb.update({ vlevel: 'L1', scope: 'private', project_id: null });
        await http('묶음', 'POST', `${kb}/batch`, { items: [{ title: 't', body: 'b' }], scope: 'project', project_id: pid });
        await http('상담', 'POST', `/api/sale/${B}/clients/${c.id}/interactions`, { kind: 'memo', body: 'b', project_id: pid });
        const ai = async (k, f) => { const r = await tool(f); o[k] = r.ok ? 'ok' : `404 ${r.e}`; };
        await ai('AI 정보', () => KW.createKnowledgeItem(P, { title: 't', body: 'b', category: 'x', project_id: pid }, actor));
        await ai('AI 상담', () => NT.addClientInteraction(P, { client_id: c.id, content: 'b', project_id: pid }, actor));
        await ai('AI 메모', () => NT.createMemo(P, { title: 't', body: 'b', project_id: pid }));
        return o;
      };
      const only = (o, want) => Object.entries(o).filter(([, v]) => v !== want);
      const NF = '404 project_not_found';
      eq('④ 대조 — 볼 수 있는 프로젝트에는 열한 문이 다 저장된다', only(await save(mine.id), 'ok'), []);
      const before = await M.KbDocument.count({ where: { business_id: B } });
      eq('④ 숨은 프로젝트 번호 — 열한 문이 다 404', only(await save(hid.id), NF), []);
      eq('④ 없는 번호도 똑같은 404(구별 불가)', only(await save(999999999), NF), []);
      eq('④ 거절된 저장은 행을 남기지 않는다', await M.KbDocument.count({ where: { business_id: B } }) - before, 0);
      await M.KbDocument.update({ project_id: hid.id, vlevel: 'L2', scope: 'project' }, { where: { id: myKb.id } });
      eq('④ 이미 든 프로젝트를 그대로 다시 싣는 저장은 된다', (await call(m1, 'PUT', `${kb}/${myKb.id}`, { title: 'z', vlevel: 'L2', project_id: hid.id })).s, 200);
    });
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
}
main().catch((e) => { bad += 1; console.error('❌ 멈춤', e); })
  .finally(() => { console.log(`\n장면 ${n} · 실패 ${bad}`); process.exit(bad ? 1 : 0); });
