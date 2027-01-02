#!/usr/bin/env node
// 드라이브 «원본 연결» 회귀 검사 — 실제 HTTP(3003) + 실제 구글 드라이브 + dev DB (docs/DRIVE_LINK_DESIGN.md §4-4 의 1·2·3·5·6·8·10·11·12·13·15)
//   구글 파일은 이 스크립트가 PlanQ 연결로 만든 «[확인용] …» 세 개만 쓰고 끝나면 지운다. 시험 프로젝트·대화·업무도 지운다. 외부 발송 없음.
//   구글은 «공유를 풀었다» 와 «지웠다» 에 같은 404 를 준다 — 지운 파일로 둘을 같이 잰다.
// 사용: node scripts/check-drive-link.js
require('dotenv').config({ quiet: true });
if (process.env.NODE_ENV === 'production') { console.error('개발 서버 전용'); process.exit(1); }
const crypto = require('crypto');
const fs = require('fs');
const M = require('../models');
const gdrive = require('../services/gdrive');
const driveLink = require('../services/driveLink');
const linkCache = require('../services/driveLinkCache');
const { readAttachmentBody } = require('../services/attachmentStorage');
const { applyChange } = require('../services/gdriveApply');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const WS = 6; const OWNER = 15; const MEMBER = 16; const OUTSIDER = 17; const CLIENT_USER = 18; const CLIENT_ID = 1;
const SECRET_TEXT = `연결 원본 내용 ${crypto.randomBytes(6).toString('hex')}`;
let pass = 0; let fail = 0;
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
  if (ok) pass += 1; else fail += 1;
}
const b64u = (b) => Buffer.from(b).toString('base64url');
async function req(tok, method, p, body, form = false) {
  const r = await fetch(BASE + p, {
    method, redirect: 'manual', body: form ? body : (body ? JSON.stringify(body) : undefined),
    headers: { ...(form ? {} : { 'Content-Type': 'application/json' }), ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
  });
  const buf = Buffer.from(await r.arrayBuffer());
  const text = buf.toString('utf8');
  let json = null; try { json = JSON.parse(text); } catch { /* 파일 본문 */ }
  return { s: r.status, text, buf, json, h: r.headers, code: json && (json.code || json.message), d: json && json.data };
}
async function login(as) {
  const payload = b64u(JSON.stringify({ as, scope: as === 'admin' ? {} : { ws: WS }, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
  const code = `v1.${payload}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(payload).digest())}`;
  const r = await req(null, 'POST', '/api/auth/dev-login', { code });
  if (r.s !== 200) throw new Error(`dev-login ${as} ${r.s} ${r.text.slice(0, 120)}`);
  return r.d.access_token || r.d.accessToken || r.d.token;
}
const leaks = (r) => /docs\.google\.com|drive\.google\.com|googleusercontent/.test(r.text + (r.h.get('location') || ''));
const usage = async () => { const u = await M.BusinessStorageUsage.findOne({ where: { business_id: WS }, raw: true }); return `${u.bytes_used}/${u.file_count}`; };
const stale = (id) => M.File.update({ link_checked_at: new Date(Date.now() - 120000) }, { where: { id }, silent: true });
const dl = (tok, id, q = '') => req(tok, 'GET', `/api/files/${WS}/${id}/download${q}`);

(async () => {
  const T = {}; for (const r of ['owner', 'member', 'member2', 'client', 'admin']) T[r] = await login(r);
  const token = await gdrive.getTokenForBusiness(WS);
  const drive = await gdrive.getDriveClient(token);
  const made = { drive: [], files: [], tasks: [], convs: [], posts: [], users: [] };
  let project = null; let conn = null; let folder = null;
  const mk = async (name, body) => {
    const { data } = await drive.files.create({ requestBody: { name: `[확인용] ${name}` }, media: { mimeType: 'text/plain', body }, fields: 'id', supportsAllDrives: true });
    made.drive.push(data.id); return data.id;
  };
  const alive = (id) => drive.files.get({ fileId: id, fields: 'id,trashed', supportsAllDrives: true }).then((r) => !r.data.trashed, (e) => { if (gdrive.isNotFoundError(e)) return false; throw e; });
  const attach = async (o) => { const r = await driveLink.attach({ businessId: WS, userId: OWNER, account: 'workspace', audience: 'planq', ...o }); if (r.ok && !r.existing) made.files.push(r.file.id); if (!r.ok) console.log('  (만들기 거절)', r.code, r.msg); return r; };
  const taskAtt = async (task, f) => M.TaskAttachment.create({ business_id: WS, task_id: task.id, context: 'task', file_id: f.id, original_name: f.file_name, stored_name: f.file_path, file_path: f.file_path, file_size: f.file_size, mime_type: f.mime_type, uploaded_by: f.uploader_id, storage_provider: 'gdrive_link', external_id: f.external_id, external_url: f.external_url });
  try {
    // ── 준비
    const G1 = await mk('원본 연결 1.txt', SECRET_TEXT);
    const G2 = await mk('원본 연결 2.txt', '둘째 원본');
    const K = await mk('보관 대조.txt', '보관 파일');
    const perms0 = JSON.stringify((await drive.permissions.list({ fileId: G1, fields: 'permissions(id,role,type)' })).data.permissions);
    const mails0 = await M.EmailMessage.count({ where: { business_id: WS } });
    project = await M.Project.create({ business_id: WS, name: '[확인용] 원본 연결 검사', owner_user_id: OWNER, visibility: 'members', status: 'active' });
    for (const u of [OWNER, MEMBER]) await M.ProjectMember.create({ project_id: project.id, user_id: u, role: 'member' });
    await M.ProjectClient.create({ project_id: project.id, client_id: CLIENT_ID, contact_user_id: CLIENT_USER, contact_name: '최고객', contact_email: 'client@test.planq.kr', invited_by: OWNER });
    folder = await M.FileFolder.create({ business_id: WS, project_id: project.id, name: '[확인용] 연결 폴더', created_by: OWNER });
    const place = { kind: 'library', projectId: project.id, folderId: folder.id, vlevel: 'L2' };
    const mkTask = async (title) => { const t = await M.Task.create({ business_id: WS, project_id: project.id, title: `[확인용] ${title}`, assignee_id: MEMBER, created_by: OWNER, status: 'not_started' }); made.tasks.push(t.id); return t; };
    const mkConv = async (title, users) => {
      const c = await M.Conversation.create({ business_id: WS, title: `[확인용] ${title}`, channel_type: 'internal' }); made.convs.push(c.id);
      for (const u of users) await M.ConversationParticipant.create({ conversation_id: c.id, user_id: u, role: u === OWNER ? 'owner' : 'member' }); return c;
    };
    const u0 = await usage();

    // ── 만들기
    const a1 = await attach({ driveId: G1, place });
    const L = a1.file;
    check('만들기 — 값은 구글에서 읽은 것(이름·크기·고친 때)·해시 없음', a1.ok && !a1.existing && L.storage_provider === 'gdrive_link' && L.file_name === '[확인용] 원본 연결 1.txt' && Number(L.file_size) === Buffer.byteLength(SECRET_TEXT) && !!L.link_modified_at && !L.content_hash, a1);
    const a1b = await attach({ driveId: G1, place });
    check('같은 자리 다시 = 같은 행', a1b.ok && a1b.existing && a1b.file.id === L.id, a1b);
    const kept = await M.File.create({ business_id: WS, project_id: project.id, folder_id: folder.id, uploader_id: OWNER, file_name: '[확인용] 보관 대조.txt', file_path: K, file_size: 13, mime_type: 'text/plain', storage_provider: 'gdrive', origin_provider: null, external_id: K, visibility: 'L2', vlevel: 'L2', ref_count: 1 });
    made.files.push(kept.id);
    const a2 = await attach({ driveId: K, place });
    check('PlanQ 가 올려 둔 파일을 고르면 연결 대신 그 PlanQ 파일', a2.ok && a2.existing && a2.file.id === kept.id, a2);
    check('프로젝트 밖 팀원은 그 프로젝트에 연결을 못 만든다', !(await attach({ userId: OUTSIDER, driveId: G1, place })).ok);

    // ── 3 · 보는 사람
    let r = await dl(T.member, L.id);
    check('3 프로젝트 팀원 200 · 내용 일치', r.s === 200 && r.text === SECRET_TEXT && r.h.get('x-storage-cache') === 'miss', [r.s, r.text.slice(0, 80)]);
    r = await dl(T.member, L.id);
    check('3 두 번째는 받아 둔 것(hit)', r.s === 200 && r.text === SECRET_TEXT && r.h.get('x-storage-cache') === 'hit', [r.s, r.h.get('x-storage-cache')]);
    for (const [who, tok] of [['프로젝트 밖 팀원', T.member2], ['고객', T.client], ['워크스페이스 밖 플랫폼 관리자', T.admin]]) { r = await dl(tok, L.id); check(`3 ${who} 403 · 구글 주소 없음`, r.s === 403 && !leaks(r), [r.s, r.code]); }
    r = await dl(T.client, kept.id); check('3 대조: 같은 요청을 보관 파일에 = 고객 200', r.s === 200 && r.text === '보관 파일', r.s);
    const grants = [L.id, kept.id].map((entity_id) => ({ business_id: WS, entity_type: 'file', entity_id, requester_id: OUTSIDER, approver_id: OWNER, status: 'approved', decided_by: OWNER, decided_at: new Date() }));
    await M.AccessRequest.bulkCreate(grants);
    r = await dl(T.member2, L.id); check('3 열람 요청을 승인받아도 자리 밖 팀원에게 연결 내용은 403', r.s === 403 && !leaks(r), r.s);
    r = await dl(T.member2, kept.id); check('3 대조: 같은 승인이 보관 파일은 연다', r.s === 200, r.s);
    await M.AccessRequest.destroy({ where: { business_id: WS, entity_type: 'file', entity_id: [L.id, kept.id] } });
    for (const [n, p, b] of [['share', `/api/files/${L.id}/share`, {}], ['share-link', `/api/files/${WS}/${L.id}/share-link`, {}]]) { r = await req(T.owner, 'POST', p, b); check(`3 공유 링크(${n}) 거절`, r.s === 400 && r.code === 'drive_link_not_shareable', [r.s, r.code]); }
    r = await req(T.owner, 'POST', `/api/files/${kept.id}/share`, {}); check('3 대조: 보관 파일은 공유 링크가 나온다', r.s === 200, r.s);
    await req(T.owner, 'DELETE', `/api/files/${kept.id}/share`);
    r = await req(T.owner, 'POST', `/api/folders/${folder.id}/share`, {});
    const ft = r.d && r.d.share_token;
    r = await req(null, 'GET', `/api/folders/public/${ft}`);
    check('3 폴더 공유 — 연결은 없고 보관 파일은 있다', r.s === 200 && !r.text.includes('원본 연결 1') && r.text.includes('보관 대조') && !leaks(r), r.text.slice(0, 300));
    r = await req(null, 'GET', `/api/folders/public/${ft}/files/${L.id}/download`); check('3 폴더 공유로 직접 받기 404', r.s === 404, r.s);
    await req(T.owner, 'DELETE', `/api/folders/${folder.id}/share`);
    const zip = (ids) => req(T.owner, 'POST', `/api/files/${WS}/bulk-download`, { file_ids: ids.map((i) => `direct-${i}`), ids: ids.map((i) => `direct-${i}`) });
    r = await zip([L.id, kept.id]);
    check('3 묶음 받기 — 연결은 빠지고(머리글 1) 나머지는 된다', r.s === 200 && r.h.get('x-drive-links-skipped') === '1' && r.buf.slice(0, 2).toString() === 'PK' && !r.buf.toString('latin1').includes('_not_included'), [r.s, r.h.get('x-drive-links-skipped'), r.text.slice(0, 100)]);
    for (const p of [`/api/files/public-image/${G1}`, `/api/message-attachments/public/${G1}`, `/api/tasks/public/attach/${encodeURIComponent(L.file_path)}`]) { r = await req(null, 'GET', p); check(`3 공개 그림 길 닫힘 ${p.split('/').slice(2, 4).join('/')}`, r.s >= 400 && r.s < 500 && !leaks(r), r.s); }
    r = await req(T.owner, 'POST', `/api/projects/${project.id}/guest-links`, { view_only: true });
    const gt = String(r.d && r.d.url).split('/g/')[1];
    r = await req(null, 'GET', `/api/guest/${gt}/files`); check('3 게스트 목록 200 · 구글 주소·번호 없음', r.s === 200 && !leaks(r) && !r.text.includes(G1), [r.s, r.text.slice(0, 200)]);
    for (const k of ['open', 'preview']) { r = await req(null, 'GET', `/api/guest/${gt}/files/${L.id}/${k}`); check(`3 게스트 ${k} 닫힘`, [403, 404].includes(r.s) && !leaks(r), r.s); }
    r = await req(T.client, 'GET', `/api/projects/${project.id}/files`);
    check('15 고객 파일 목록 — 이름은 있고 구글 주소·번호 0', r.s === 200 && r.text.includes('원본 연결 1') && !leaks(r) && !r.text.includes(G1), [r.s, r.text.slice(0, 300)]);
    r = await req(T.member, 'GET', `/api/projects/${project.id}/files`); check('15 대조: 팀원 목록에는 구글 주소가 있다', r.s === 200 && leaks(r), r.s);
    r = await req(T.owner, 'GET', `/api/files/${WS}?project_id=${project.id}`); check('고르는 목록에 연결 없음(보관은 있음)', r.s === 200 && !r.text.includes('원본 연결 1') && r.text.includes('보관 대조'), r.s);

    // ── 5 · 허가 없이 부르면
    let b = await readAttachmentBody(L);
    check('5 허가 없이 읽기 = 409 · 넘기기 없음', !b.ok && b.code === 409 && b.msg === 'drive_link_not_served' && !b.redirect, b);
    const auth = await driveLink.authorize(L, { id: MEMBER });
    b = await readAttachmentBody(L, { ...auth.permit }); check('5 베낀 허가 = 409', !b.ok && b.code === 409, b.code);
    b = await readAttachmentBody({ storage_provider: 'gdrive_link', external_id: G2, business_id: WS }, auth.permit); check('5 다른 원본의 허가 = 409', !b.ok && b.code === 409, b.code);
    b = await readAttachmentBody({ storage_provider: 'other', external_url: L.external_url, business_id: WS }); check('5 대조: 분기를 안 타면 구글 주소로 넘어간다', !!b.redirect, b);

    // ── 대화방 자리(지금 그 방 사람)
    const room = await mkConv('연결 방', [OWNER, MEMBER]);
    const msg = await M.Message.create({ conversation_id: room.id, sender_id: OWNER, content: '연결 붙임', kind: 'text' });
    const cf = (await attach({ driveId: G1, place: { kind: 'conversation', vlevel: 'L2', memberIds: [OWNER, MEMBER] } })).file;
    const ma = await M.MessageAttachment.create({ message_id: msg.id, file_name: cf.file_name, file_path: cf.file_path, file_size: cf.file_size, mime_type: cf.mime_type, storage_provider: 'gdrive_link', external_id: cf.external_id, external_url: cf.external_url, file_id: cf.id });
    r = await req(T.member, 'GET', `/api/message-attachments/${ma.id}/download`); check('3 대화방 연결 — 방 사람 200', r.s === 200 && r.text === SECRET_TEXT, [r.s, r.code]);
    await M.ConversationParticipant.destroy({ where: { conversation_id: room.id, user_id: MEMBER } });
    r = await dl(T.member, cf.id); check('3 방에서 나가면 403(명단에 남아 있어도)', r.s === 403, r.s);
    await M.ConversationParticipant.create({ conversation_id: room.id, user_id: MEMBER, role: 'member' });
    r = await req(T.owner, 'GET', `/api/conversations/${WS}/${room.id}`);
    check('대화방 응답 200 · 첨부는 있고 구글 주소 없음', r.s === 200 && r.text.includes('원본 연결 1') && !leaks(r), [r.s, r.text.slice(0, 200)]);

    // ── 2·1 · 저장공간과 삭제
    const t1 = await mkTask('연결 업무'); const att = await taskAtt(t1, (await attach({ driveId: G1, place: { ...place, kind: 'task' } })).file);
    check('2 연결을 여럿 붙여도 저장공간 숫자 그대로', await usage() === u0, [u0, await usage()]);
    r = await req(T.member, 'GET', `/api/tasks/attachments/${att.id}/download`); check('3 업무 연결 — 팀원 200', r.s === 200 && r.text === SECRET_TEXT, [r.s, r.code]);
    r = await req(T.client, 'GET', `/api/tasks/attachments/${att.id}/download`); check('3 업무 연결 — 고객 403', r.s === 403, r.s);
    r = await req(T.owner, 'DELETE', `/api/tasks/attachments/${att.id}`);
    check('1 업무에서 떼기 200 · 구글 원본 그대로 · 숫자 그대로', r.s === 200 && await alive(G1) && await usage() === u0, [r.s, await usage()]);
    check('1 뗀 연결은 휴지통으로(되살릴 수 있다)', !!(await M.File.findByPk(att.file_id)).deleted_at);
    r = await req(T.owner, 'POST', `/api/files/${WS}/${att.file_id}/restore`); check('2 되살려도 숫자 그대로', r.s === 200 && await usage() === u0, [r.s, await usage()]);
    r = await req(T.owner, 'DELETE', `/api/files/${WS}/${att.file_id}`); const r2 = await req(T.owner, 'DELETE', `/api/files/${WS}/${att.file_id}/purge`);
    check('1 휴지통 → 영구 삭제에도 구글 원본 그대로 · 숫자 그대로', r.s === 200 && r2.s === 200 && await alive(G1) && await usage() === u0, [r.s, r2.s, await usage()]);
    const fake = { storage_provider: 'gdrive', external_id: G1 };
    check('1 그물: 부르는 쪽이 «우리 것» 이라 해도 연결이 가리키면 안 지운다', await gdrive.deleteFile(drive, G1, { ownRow: fake }) === false && await alive(G1));
    check('1 그물: 아무 기록이 없는 파일도 안 지운다', await gdrive.deleteFile(drive, G2) === false && await alive(G2));
    const fd = new FormData(); fd.append('file', new Blob([crypto.randomBytes(2048)], { type: 'text/plain' }), '[확인용] 자체 저장.txt');
    r = await req(T.owner, 'POST', `/api/files/${WS}`, fd, true); const own = r.d; if (own) made.files.push(own.id);
    const u1 = await usage(); check('2 대조: 자체 저장 업로드는 숫자가 는다', r.s === 201 && u1 !== u0, [r.s, u0, u1]);
    r = await dl(T.owner, own.id); check('대조: 자체 저장 내려받기는 그대로 200', r.s === 200 && r.buf.length === 2048, r.s);

    // 대조: 고친 파일들의 원래 길 — 업무에 새 파일 올리기 · Drive 자동 가져오기
    const tu = await mkTask('올리기 업무'); const fu = new FormData(); fu.append('file', new Blob(['업무 첨부'], { type: 'text/plain' }), '[확인용] 업무 첨부.txt');
    r = await req(T.owner, 'POST', `/api/tasks/${tu.id}/attachments`, fu, true);
    check('대조: 업무에 새 파일 올리기', r.s === 201 || r.s === 200, [r.s, r.text.slice(0, 120)]);
    for (const x of await M.TaskAttachment.findAll({ where: { task_id: tu.id } })) { r = await req(T.owner, 'DELETE', `/api/tasks/attachments/${x.id}`); check('대조: 그 첨부 지우기 200', r.s === 200, r.s); }
    const { ingestOne } = require('../services/gdriveIngest');
    const { newCache } = require('../services/gdriveTree');
    const gc = { drive, businessId: WS, rootFolderId: 'drive-link-check-none', uploaderId: OWNER };
    const ing = await ingestOne(gc, { id: G1, name: '[확인용] 원본 연결 1.txt', mimeType: 'text/plain', parents: [] }, newCache());
    check('대조: 연결한 파일을 자동 가져오기가 «이미 들임» 으로 세지 않는다', ing.action === 'skip' && ing.reason !== 'already_ingested', ing);
    const ing2 = await ingestOne(gc, { id: K, name: '[확인용] 보관 대조.txt', mimeType: 'text/plain', parents: [] }, newCache());
    check('대조: PlanQ 저장분은 «이미 들임»', ing2.reason === 'already_ingested', ing2);
    await M.GdriveSyncLog.destroy({ where: { business_id: WS, gdrive_file_id: [G1, K] } });

    // ── 11 · 따라가지 않기
    const t2 = await mkTask('받는 업무');
    r = await req(T.owner, 'POST', `/api/tasks/${t2.id}/attachments/link`, { file_ids: [L.id, own.id] });
    check('11 기존 파일 붙이기 — 연결은 건너뛰고(1) 보관은 붙는다', r.s === 200 && r.h.get('x-drive-links-skipped') === '1' && await M.TaskAttachment.count({ where: { task_id: t2.id } }) === 1, [r.s, r.h.get('x-drive-links-skipped'), r.text.slice(0, 150)]);
    const room2 = await mkConv('받는 방', [OWNER, MEMBER]);
    await M.MessageAttachment.create({ message_id: msg.id, file_name: own.file_name, file_path: 'uploads/x.txt', file_size: 1, mime_type: 'text/plain', storage_provider: 'planq', file_id: own.id });
    r = await req(T.owner, 'POST', `/api/conversations/${WS}/${room.id}/forward`, { message_ids: [msg.id], target_conversation_id: room2.id });
    const fw = await M.MessageAttachment.findAll({ include: [{ model: M.Message, where: { conversation_id: room2.id } }] });
    check('11 메시지 전달 — 연결 0 · 보관 1 · 건너뛴 수 1', r.s === 201 && r.d.skipped_links === 1 && fw.length === 1 && fw[0].storage_provider === 'planq', [r.s, r.code, r.d && r.d.skipped_links, fw.map((x) => x.storage_provider)]);
    const m2 = await M.Message.create({ conversation_id: room2.id, sender_id: OWNER, content: 'x', kind: 'text' });
    r = await req(T.owner, 'POST', `/api/message-attachments/${room2.id}/${m2.id}/link-existing`, { file_id: L.id }); check('11 채팅에 기존 파일로 붙이기 거절', r.s === 400 && r.code === 'drive_link_not_allowed', [r.s, r.code]);
    const post = await M.Post.create({ business_id: WS, project_id: project.id, title: '[확인용] 연결 문서', content_json: JSON.stringify({ type: 'doc', content: [] }), content_text: '', author_id: OWNER, status: 'published', vlevel: 'L2' }); made.posts.push(post.id);
    const pf = (await attach({ driveId: G1, place: { ...place, kind: 'post' } })).file;
    await M.PostAttachment.create({ post_id: post.id, file_id: pf.id, sort_order: 0 }); await M.PostAttachment.create({ post_id: post.id, file_id: own.id, sort_order: 1 });
    r = await req(T.owner, 'POST', `/api/posts/${post.id}/duplicate`, {}); if (r.d) made.posts.push(r.d.id);
    const da = r.d ? await M.PostAttachment.findAll({ where: { post_id: r.d.id }, raw: true }) : [];
    check('11 문서 복제 — 연결은 안 따라가고 보관은 따라간다', r.s === 201 && da.length === 1 && da[0].file_id === own.id && r.h.get('x-drive-links-skipped') === '1', [r.s, da.length, r.h.get('x-drive-links-skipped')]);
    r = await req(T.owner, 'GET', `/api/posts/${post.id}`); check('문서 응답에 구글 주소 없음', r.s === 200 && !leaks(r), r.s);
    const ai = require('../services/agent/tools/files_attach');
    const aiErr = ai.loadFilesStrict ? await ai.loadFilesStrict({ userId: OWNER, businessId: WS, platformRole: null }, [L.id]).then(() => null, (e) => JSON.stringify(e) + e.message) : 'no-export';
    check('11 AI 가 붙이기 — 거절 · 0건', !!aiErr && /drive_link_not_allowed/.test(aiErr), aiErr);

    // ── 10 · 서버 거절(보낸 그대로 남아야 하는 자리)
    const acc = (await M.EmailAccount.findOne({ where: { business_id: WS, is_active: true, owner_user_id: null }, attributes: ['id'] })) || {};
    const no = (n, x) => check(`10 ${n} — 400 drive_link_not_allowed`, x.s === 400 && /drive_link_not_allowed/.test(x.text), [x.s, x.text.slice(0, 160)]);
    no('메일', await req(T.owner, 'POST', `/api/businesses/${WS}/email-compose`, { account_id: acc.id, to: ['drive-link-check@planq.invalid'], subject: '[확인용]', body_html: '<p>x</p>', attachment_file_ids: [L.id] }));
    const ra = require('../services/actions/mail_actions').resolveAttachments;
    if (ra) check('10 대조: 보관 파일은 메일 첨부로 풀린다', (await ra([own.id], WS, { id: OWNER })).atts.length === 1);
    no('청구서', await req(T.owner, 'POST', `/api/invoices/${WS}/attachments-preview`, { attachments: [{ file_id: L.id }] }));
    r = await req(T.owner, 'POST', `/api/invoices/${WS}/attachments-preview`, { attachments: [{ file_id: own.id }] }); check('10 대조: 보관 파일은 청구서에 붙는다', r.s === 200, [r.s, r.code]);
    no('서명', await req(T.owner, 'POST', `/api/posts/${post.id}/signatures`, { signers: [{ email: 'drive-link-check@planq.invalid', name: 'x' }] }));
    check('10 거절된 서명 요청은 행이 없다', await M.SignatureRequest.count({ where: { entity_type: 'post', entity_id: post.id } }) === 0);
    const { buildEntitySnapshot } = require('../services/signatureCore');
    if (made.posts[1]) check('10 대조: 보관만 붙은 문서는 서명 대상이 만들어진다', (await buildEntitySnapshot('post', await M.Post.findByPk(made.posts[1]), null, { user: { id: OWNER } })).attachments_snapshot.length === 1);
    no('Q info 만들기', await req(T.owner, 'POST', `/api/businesses/${WS}/kb/documents`, { title: '[확인용]', attached_file_ids: [L.id] }));
    no('Q info 로 가져오기', await req(T.owner, 'POST', `/api/businesses/${WS}/kb/documents/import-from-file`, { file_id: L.id }));
    r = await fetch(`${BASE}/api/files/internal/${L.id}?business_id=${WS}&user_id=${OWNER}`, { headers: { 'x-internal-api-key': process.env.INTERNAL_API_KEY || '' } });
    const qn = await r.text(); check('10 회의 자료(Q Note) — 400', r.status === 400 && /drive_link_not_allowed/.test(qn), [r.status, qn.slice(0, 120)]);
    check('색인 안 함', !(await require('../services/fileIndex').indexFile(L.id)).indexed);

    // ── 6·15 · 개인 연결 (회사 토큰을 베낀 임시 개인 연결로 길만 잰다 — 구글 승인은 건드리지 않는다)
    const { encrypt } = require('../services/encryption');
    await token.reload(); const pair = await require('../services/cloudTokenCrypto').readTokenPair(token);
    conn = await M.ExternalConnection.create({ owner_scope: 'user', user_id: MEMBER, business_id: WS, provider: 'google_drive', auth_type: 'oauth', account_email: 'drive-link-check@planq.invalid', scope: token.scope, access_token_encrypted: encrypt(pair.accessToken), refresh_token_encrypted: encrypt(pair.refreshToken), expires_at: token.expires_at, is_active: true });
    const mine = (await attach({ userId: MEMBER, driveId: G2, account: 'personal', place: { kind: 'library', vlevel: 'L1' } })).file;
    r = await dl(T.member, mine.id); check('6 내 파일의 개인 연결 — 본인 200', r.s === 200 && r.text === '둘째 원본', [r.s, r.code]);
    for (const k of ['owner', 'admin', 'member2', 'client']) { r = await dl(T[k], mine.id); check(`6 ${k} 403`, r.s === 403, r.s); }
    check('6 개인 연결 색인 0', await M.KbDocument.count({ where: { source_file_id: mine.id }, paranoid: false }) === 0);
    const co2 = (await attach({ driveId: G2, place: { ...place, kind: 'task' } })).file;
    r = await dl(T.owner, co2.id); check('6 회사 연결은 개인이 받아 둔 내용을 못 쓴다(처음은 miss)', r.s === 200 && r.h.get('x-storage-cache') === 'miss', [r.s, r.h.get('x-storage-cache')]);
    const team = (await attach({ userId: MEMBER, driveId: G2, account: 'personal', audience: 'planq', place })).file;
    check('15 팀 자리의 개인 연결은 늘 «구글에서만»', team.link_audience === 'google', team.link_audience);
    for (const k of ['member', 'owner', 'client']) { r = await dl(T[k], team.id); check(`15 팀 자리의 개인 연결 — ${k} 내용 0`, r.s === 403 && !leaks(r), [r.s, r.code]); }
    await team.update({ link_audience: 'planq' }); r = await dl(T.member, team.id); check('15 설정 칸이 잘못돼도 본인에게 안 열린다', r.s === 403, r.s);
    r = await dl(T.owner, co2.id); check('15 대조: 회사 연결은 팀원에게 열린다', r.s === 200, r.s);

    // ── 8 · 원본이 바뀌면
    const plant = (f) => M.KbDocument.create({ business_id: WS, title: '[확인용] 색인', body: 'x', source_type: 'file', source_file_id: f.id, category: 'manual', categories: ['file'], scope: 'project', project_id: project.id, uploaded_by: OWNER, custom_values: { auto_indexed: true }, status: 'ready' });
    const idx = (f) => M.KbDocument.count({ where: { source_file_id: f.id }, paranoid: false });
    const cached = async (f) => { await f.reload(); return !!linkCache.lookup({ businessId: WS, account: 'ws', externalId: f.external_id, rev: `${new Date(f.link_modified_at).getTime()}:${f.drive_md5 || ''}`, shape: 'original' }); };
    await plant(co2); check('8 준비: 받아 둔 내용·색인 있음', await cached(co2) && await idx(co2) === 1);
    await drive.files.update({ supportsAllDrives: true, fileId: G2, requestBody: { trashed: true } }); await stale(co2.id);
    r = await dl(T.owner, co2.id); await co2.reload();
    check('8 원본을 구글 휴지통에 — 409 trashed · 행은 그대로 · 내용과 색인 걷힘', r.s === 409 && r.code === 'drive_link_trashed' && !co2.deleted_at && co2.link_status === 'trashed' && !(await cached(co2)) && await idx(co2) === 0, [r.s, r.code, co2.link_status, await idx(co2)]);
    await drive.files.update({ supportsAllDrives: true, fileId: G2, requestBody: { trashed: false } }); await stale(co2.id); r = await dl(T.owner, co2.id); check('8 되돌리면 다시 200', r.s === 200, [r.s, r.code]);
    await drive.files.update({ supportsAllDrives: true, fileId: G2, requestBody: { name: '[확인용] 새 이름.txt' }, media: { mimeType: 'text/plain', body: '고친 내용' } }); await stale(co2.id);
    r = await dl(T.owner, co2.id); await co2.reload(); check('8 고치면 새 내용·새 이름', r.s === 200 && r.text === '고친 내용' && co2.file_name === '[확인용] 새 이름.txt', [r.s, r.text.slice(0, 40), co2.file_name]);
    await plant(co2); const pStat = (await mine.reload()).link_status;
    const ch = await applyChange(WS, { fileId: G2, file: { id: G2, name: '[확인용] 새 이름.txt', mimeType: 'text/plain', trashed: true, modifiedTime: new Date().toISOString() } });
    await co2.reload(); await mine.reload();
    check('8 변경 알림(휴지통) — 상태만 · PlanQ 휴지통 안 감 · 색인 걷힘 · 개인 연결은 안 건드림', co2.link_status === 'trashed' && !co2.deleted_at && await idx(co2) === 0 && mine.link_status === pStat && ch.reason === 'drive_link', [co2.link_status, ch, mine.link_status]);
    await kept.reload(); await applyChange(WS, { fileId: K, file: { id: K, name: '[확인용] 보관 새이름.txt', mimeType: 'text/plain', trashed: false, parents: [], modifiedTime: new Date().toISOString() } }); await kept.reload();
    check('8 대조: 보관 파일의 변경 반영은 종전대로', kept.file_name === '[확인용] 보관 새이름.txt', kept.file_name);
    await drive.files.delete({ supportsAllDrives: true, fileId: G2 }); await stale(co2.id); r = await dl(T.owner, co2.id); await co2.reload();
    check('8 원본 삭제(=공유 해제, 구글은 같은 404) — 409 no_access · 행 그대로', r.s === 409 && r.code === 'drive_link_no_access' && !co2.deleted_at, [r.s, r.code]);
    // 연결이 사라지거나 바뀐 계정
    await conn.destroy(); conn = null; await stale(mine.id); r = await dl(T.member, mine.id); check('개인 Drive 연결을 끊으면 409 reconnect', r.s === 409 && r.code === 'drive_link_reconnect', [r.s, r.code]);
    await plant(L); await driveLink.onAccountGone(WS); await L.reload();
    check('회사 Drive 끊김·계정 바꿈 — 받아 둔 내용 폴더·색인 0 · 상태 reconnect', !fs.existsSync(require('path').join(__dirname, '../uploads/.cache/drive-link', String(WS), 'ws')) && await idx(L) === 0 && L.link_status === 'reconnect', [await idx(L), L.link_status]);
    r = await dl(T.member, L.id); check('다시 연결되면 다음에 열 때 살아난다', r.s === 200, [r.s, r.code]);

    // ── 12
    const perms1 = JSON.stringify((await drive.permissions.list({ fileId: G1, fields: 'permissions(id,role,type)' })).data.permissions);
    check('12 구글 공유 목록 그대로 · 보낸 메일 0', perms0 === perms1 && await M.EmailMessage.count({ where: { business_id: WS } }) === mails0);

    // ── 1 대조군: 같은 절차를 PlanQ 저장분에
    const t3 = await mkTask('보관 업무');
    const ka = await M.TaskAttachment.create({ business_id: WS, task_id: t3.id, context: 'task', original_name: kept.file_name, stored_name: K, file_path: K, file_size: 13, mime_type: 'text/plain', uploaded_by: OWNER, storage_provider: 'gdrive', external_id: K });
    await M.File.destroy({ where: { id: kept.id } });
    r = await req(T.owner, 'DELETE', `/api/tasks/attachments/${ka.id}`); check('1 대조: 같은 절차를 PlanQ 저장분에 하면 구글에서 지워진다', r.s === 200 && !(await alive(K)), [r.s, await alive(K)]);
    for (const X of [M.PostAttachment, M.MessageAttachment.unscoped(), M.TaskAttachment]) await X.destroy({ where: { file_id: made.files } });
    await M.File.destroy({ where: { external_id: G1 } });
    check('1 대조: 그물이 볼 연결이 없으면 같은 호출이 지운다(판정이 뒤집힌다)', await gdrive.deleteFile(drive, G1, { ownRow: fake }) === true && !(await alive(G1)));
  } catch (e) { check('스크립트가 끝까지 돌았다', false, e.stack); } finally {
    // ── 정리 (내가 만든 것만)
    const quiet = (p) => Promise.resolve(p).catch((e) => console.log('정리 실패', e.message));
    for (const id of made.drive) await drive.files.delete({ supportsAllDrives: true, fileId: id }).catch(() => {});
    if (conn) await quiet(conn.destroy());
    const ownId = made.files.filter(Boolean);
    for (const id of ownId) { const f = await M.File.findByPk(id); if (f && f.storage_provider === 'planq') { await req(T.owner, 'DELETE', `/api/files/${WS}/${id}`); await M.TaskAttachment.destroy({ where: { original_name: f.file_name, business_id: WS } }); await M.MessageAttachment.unscoped().destroy({ where: { file_id: id } }); await req(T.owner, 'DELETE', `/api/files/${WS}/${id}/purge`); } }
    await quiet(M.PostAttachment.destroy({ where: { post_id: made.posts } })); await quiet(M.Post.destroy({ where: { id: made.posts }, force: true }));
    await quiet(M.KbDocument.destroy({ where: { source_file_id: ownId }, force: true }));
    await quiet(M.TaskAttachment.destroy({ where: { task_id: made.tasks } })); await quiet(M.Task.destroy({ where: { id: made.tasks }, force: true }));
    for (const c of made.convs) { const ms = (await M.Message.findAll({ where: { conversation_id: c }, attributes: ['id'], raw: true })).map((x) => x.id); await quiet(M.MessageAttachment.unscoped().destroy({ where: { message_id: ms } })); await quiet(M.Message.destroy({ where: { conversation_id: c } })); await quiet(M.ConversationParticipant.unscoped().destroy({ where: { conversation_id: c } })); await quiet(M.Conversation.destroy({ where: { id: c } })); }
    await quiet(M.File.destroy({ where: { id: ownId } }));
    if (project) { await quiet(M.GuestLink.destroy({ where: { project_id: project.id } })); if (folder) await quiet(folder.destroy()); await quiet(M.ProjectClient.destroy({ where: { project_id: project.id } })); await quiet(M.ProjectMember.destroy({ where: { project_id: project.id } })); await quiet(project.destroy()); }
    linkCache.dropAll(WS);
    const left = await M.File.count({ where: { id: ownId } }); check('정리 — 시험 파일 행 0', left === 0, left);
    console.log(`\n${pass} PASS / ${fail} FAIL`);
    process.exit(fail ? 1 : 0);
  }
})().catch((e) => { console.error(e); process.exit(1); });
