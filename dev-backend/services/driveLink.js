// services/driveLink.js — 드라이브 «원본 연결» 의 단일 문 (2027-01-01 · 설계 docs/DRIVE_LINK_DESIGN.md)
//
// 연결 행 = files.storage_provider 'gdrive_link'. 바이트는 남의 드라이브에 있고 PlanQ 는 허가된 팀원에게 읽어 보여 주기만 한다.
// 지키는 것:
//   1. 내용은 **허가 객체(permit)** 가 있어야만 나간다. 허가는 authorize() 만 만들고, 읽기 함수(readAttachmentBody)는
//      허가가 없으면 409 다. 읽는 길이 스무 곳이 넘어, «막기» 를 길마다 적으면 반드시 하나가 빠진다 — 그래서 기본이 거절이다.
//   2. 허가 = 자리 판정(지금 이 자리 팀원인가) ∧ 연결 설정. 고객·게스트·공유 링크는 어떤 설정에서도 허가가 없다.
//   3. 개인 연결의 내용은 붙인 본인에게, «나만 보기» 자리에서만. 팀 자리의 개인 연결은 본인에게도 내용 0(이름·주소만).
//   4. 원본은 지우지 않는다. 구글의 공유 설정도 바꾸지 않는다(permissions.create 를 부르지 않는다).
//   5. 구글 쪽 변화는 이름·날짜·상태만 바꾼다. PlanQ 휴지통으로 보내지 않는다.
//   6. 내용을 못 보여 주게 되는 순간(상태·연결 지움·계정 끊김) 캐시와 색인을 같이 걷는다 — clearContent 한 곳.
const { Op } = require('sequelize');
const { File, TaskAttachment, MessageAttachment, BusinessCloudToken, ExternalConnection } = require('../models');
const { isDriveLink } = require('./fileOrigin');
const linkCache = require('./driveLinkCache');
const gdrive = require('./gdrive');

const CHECK_EVERY_MS = 60 * 1000;      // 열 때 마지막 확인이 이보다 오래면 구글에 다시 묻는다
const PERMIT_MS = 2 * 60 * 1000;
const META_FIELDS = 'id, name, mimeType, size, modifiedTime, md5Checksum, trashed, webViewLink';
const NATIVE_PREFIX = 'application/vnd.google-apps.';
// 구글 문서는 원본 바이트가 없다 — 보여 줄 때 PDF 로 바꾼다. 폼·사이트 등은 바꿀 수 없어 이름·주소만.
const PDF_NATIVE = new Set(['document', 'spreadsheet', 'presentation', 'drawing'].map((k) => NATIVE_PREFIX + k));

const deny = (code, msg) => ({ ok: false, code, msg });
const accountKey = (row) => (row.link_account === 'personal' ? `u${row.uploader_id}` : 'ws');
const revOf = (row) => (row.link_modified_at ? `${new Date(row.link_modified_at).getTime()}:${row.drive_md5 || ''}` : null);

// ─── 누가 ───────────────────────────────────────────────

/** 이 연결이 붙은 자리들 — 한 번 붙이기 = 행 하나라 보통 하나다. 여럿이면 **전부** 통과해야 한다(약속보다 넓어지지 않게). */
async function placeAllows(row, userId, scope) {
  const M = require('../models');
  const as = require('../middleware/access_scope');
  const [tasks, msgs, posts, events] = await Promise.all([
    TaskAttachment.findAll({ where: { file_id: row.id, business_id: row.business_id }, attributes: ['task_id'], raw: true }),
    MessageAttachment.unscoped().findAll({ where: { file_id: row.id }, attributes: ['message_id'], raw: true }),
    M.PostAttachment.findAll({ where: { file_id: row.id }, attributes: ['post_id'], raw: true }),
    M.CalendarEventAttachment.findAll({ where: { file_id: row.id }, attributes: ['event_id'], raw: true }),
  ]);
  // 대화방·일정은 **지금 그 방·일정의 사람** 으로 본다 — 행의 «특정 멤버» 명단은 붙인 날의 사진이라 나간 사람이 남는다.
  let live = false;
  for (const m of msgs) {
    const msg = await M.Message.findByPk(m.message_id, { attributes: ['id', 'conversation_id', 'is_deleted'] });
    const conv = msg && !msg.is_deleted && await M.Conversation.findByPk(msg.conversation_id);
    if (!conv || Number(conv.business_id) !== Number(row.business_id) || !(await as.canAccessConversation(userId, conv, scope))) return false;
    live = true;
  }
  for (const e of events) {
    const ev = await M.CalendarEvent.findOne({ where: { id: e.event_id, business_id: row.business_id }, attributes: ['id', 'created_by'] });
    if (!ev) return false;
    const mine = Number(ev.created_by) === Number(userId)
      || (await M.CalendarEventAttendee.count({ where: { event_id: ev.id, user_id: userId } })) > 0;
    if (!mine) return false;
    live = true;
  }
  for (const t of tasks) {
    const task = await M.Task.findOne({ where: { id: t.task_id, business_id: row.business_id } });
    if (!task || !(await as.canAccessTask(userId, task, scope))) return false;
  }
  for (const p of posts) {
    const post = await M.Post.findOne({ where: { id: p.post_id, business_id: row.business_id } });
    if (!post || !(await require('./postAccess').canReadPost({ id: userId }, post))) return false;
  }
  // 그 밖의 자리(프로젝트·공용·내 파일·업무·문서)는 파일 등급이 곧 자리다
  //   열람 요청 승인은 섞지 않는다 — «이 자리 팀원» 에게만 보인다고 약속하고 붙인 남의 드라이브 원본이다.
  return live || as.fileLevelAllows(userId, row, scope);
}

// 허가 객체 — 이 표에 든 것만 진짜다. 같은 모양으로 지어낸 객체는 통하지 않는다.
const permits = new WeakSet();

function issuePermit(row, userId) {
  const permit = Object.freeze({
    fileId: Number(row.id), businessId: Number(row.business_id), externalId: String(row.external_id), account: accountKey(row),
    uploaderId: Number(row.uploader_id), viewerId: Number(userId), rev: revOf(row), mime: row.mime_type || null, name: row.file_name,
    expiresAt: Date.now() + PERMIT_MS,
  });
  permits.add(permit);
  return permit;
}

/** 첨부 행(업무·채팅)이면 설정이 있는 파일 행으로 바꾼다. */
async function fileRowOf(row) {
  if (!isDriveLink(row)) return null;
  const id = row instanceof File ? row.id : row.file_id;
  const file = id ? await File.findByPk(id) : null;
  // 첨부 행이 말하는 원본과 파일 행의 원본이 다르면 어느 쪽도 믿지 않는다
  return file && isDriveLink(file) && String(file.external_id) === String(row.external_id) ? file : null;
}

/**
 * 이 사람이 지금 이 연결의 **내용**을 봐도 되나. 되면 허가 객체를 준다.
 *   ★ 플랫폼 관리자도 그 워크스페이스 사람이 아니면 못 본다 — 남의 드라이브 원본이다.
 * @returns {{ ok:true, permit, file } | { ok:false, code, msg }}
 */
async function authorize(row, viewer) {
  let file = await fileRowOf(row);
  if (!file || file.deleted_at || file.purged_at) return deny(404, 'not_found');
  const userId = Number(viewer && viewer.id);
  if (!userId) return deny(403, 'forbidden');
  const { getUserScope } = require('../middleware/access_scope');
  const scope = await getUserScope(userId, file.business_id);
  if (scope.isClient || !(scope.isOwner || scope.isAdmin || scope.isMember)) return deny(403, 'forbidden');
  const mine = Number(file.uploader_id) === userId;
  const onlyMe = (file.vlevel || file.visibility) === 'L1';
  if (onlyMe && !mine) return deny(403, 'forbidden');
  if (!(await placeAllows(file, userId, scope))) return deny(403, 'forbidden');
  if (file.link_account === 'personal' && !(mine && onlyMe)) return deny(403, 'drive_link_google_only');
  if (file.link_audience !== 'planq') return deny(403, 'drive_link_google_only');

  const fresh = await refresh(file, { viewerId: userId });
  if (!fresh.ok) return fresh;
  file = fresh.file;
  if (file.link_status !== 'ok') return deny(409, `drive_link_${file.link_status || 'no_access'}`);
  return { ok: true, permit: issuePermit(file, userId), file };
}

// ─── 읽기 ───────────────────────────────────────────────

/** 이 연결을 읽을 구글 연결 — 회사분은 워크스페이스 토큰, 개인분은 붙인 사람 본인 토큰. 없으면 null. */
async function clientFor({ businessId, account, uploaderId }) {
  if (account === 'ws') {
    const token = await BusinessCloudToken.findOne({ where: { business_id: businessId, provider: 'gdrive' } });
    return token ? { drive: await gdrive.getDriveClient(token), token } : null;
  }
  const conn = await ExternalConnection.findOne({
    where: { owner_scope: 'user', user_id: uploaderId, business_id: businessId, provider: 'google_drive', is_active: true },
  });
  if (!conn) return null;
  const auth = await require('./personalOauth').getAuthedClient(conn);
  return { drive: require('googleapis').google.drive({ version: 'v3', auth }), token: null };
}

/**
 * 허가 객체로 내용을 읽는다 — attachmentStorage.readAttachmentBody 의 원본 연결 갈래.
 *   허가가 없거나 다른 원본의 허가면 409. **어떤 경우에도 구글 주소로 넘기지 않는다.**
 * @returns readAttachmentBody 와 같은 모양 + mime·name(구글 문서는 PDF 로 바뀌므로 호출부가 이 값으로 머리글을 세운다)
 */
async function readBody(att, permit) {
  const valid = !!permit && permits.has(permit) && permit.expiresAt > Date.now()
    && String(att.external_id || '') === permit.externalId && Number(att.business_id) === permit.businessId;
  if (!valid) return deny(409, 'drive_link_not_served');
  const native = String(permit.mime || '').startsWith(NATIVE_PREFIX);
  if (native && !PDF_NATIVE.has(permit.mime)) return deny(415, 'drive_link_no_preview');
  const shown = native
    ? { mime: 'application/pdf', name: /\.pdf$/i.test(permit.name) ? permit.name : `${permit.name}.pdf` }
    : { mime: permit.mime, name: permit.name };
  const key = { businessId: permit.businessId, account: permit.account, externalId: permit.externalId, rev: permit.rev, shape: native ? 'pdf' : 'original' };

  const hit = linkCache.lookup(key);
  if (hit) {
    const body = require('./attachmentStorage').localBody(hit.path, hit.size);
    return Object.assign(body, { cached: true, ...shown });
  }
  try {
    const c = await clientFor(permit);
    if (!c) return deny(409, 'drive_link_reconnect');
    const raw = native
      ? await gdrive.exportFileStream(c.drive, permit.externalId, 'application/pdf')
      : await gdrive.getFileStream(c.drive, permit.externalId);
    const size = Number.isFinite(raw.contentLength) ? raw.contentLength : null;
    return { ok: true, stream: linkCache.tee(raw, key, size), size, drive: true, ...shown };
  } catch (e) {
    console.error('[driveLink] 읽기 실패', permit.fileId, e.message);
    // 다음에 열 때 상태부터 다시 본다
    await File.update({ link_checked_at: null }, { where: { id: permit.fileId }, hooks: false, silent: true }).catch(() => {});
    if (native && httpOf(e) === 403) return deny(413, 'drive_link_preview_unavailable');   // 구글의 변환 한도(10MB 안팎)
    return deny(502, 'drive_fetch_failed');
  }
}

/**
 * 로그인한 사람의 «내려받기·미리보기» 응답 — 파일함·업무 첨부·채팅 첨부 세 문이 같이 쓴다.
 *   자리(업무·대화방)를 볼 수 있는지는 부르는 라우트가 먼저 보고, 내용 허가는 여기서 다시 판정한다.
 *   머리글은 body.mime·body.name 으로 세운다 — 구글 문서는 PDF 로 바뀌어 나간다.
 */
async function serve(req, res, row) {
  const send = (d) => res.status(d.code).json({ success: false, message: d.msg, code: d.msg });
  const auth = await authorize(row, req.user);
  if (!auth.ok) return send(auth);
  const storage = require('./attachmentStorage');
  const body = await storage.readAttachmentBody(auth.file, auth.permit);
  if (!body.ok) return send(body);
  res.setHeader('Cache-Control', 'private, no-cache');   // 쓸 때마다 허가를 다시 묻는다
  res.removeHeader('Pragma'); res.removeHeader('Expires');
  require('./fileServing').applyFileResponseHeaders(res, { mime_type: body.mime, file_name: body.name }, {
    inline: String(req.query.inline || '') === '1', disposition: `inline; filename*=UTF-8''${encodeURIComponent(body.name)}`,
  });
  return storage.sendAttachmentBody(res, body, 'drive_link');
}

// ─── 상태 따라가기 ──────────────────────────────────────

const httpOf = (e) => Number(e && (e.status || e.code || (e.response && e.response.status))) || null;

/** 내용을 더 보여 줄 수 없다 — 캐시와 색인을 같이 걷는다. 이 함수 말고 따로 걷지 않는다. */
async function clearContent(row) {
  linkCache.drop(row.business_id, row.external_id, accountKey(row));
  await require('./fileIndex').removeFileIndex(row.id, row.business_id, { autoOnly: true });
}

/** 바뀐 칸을 쓰고, 내용이 바뀌었거나 못 보게 됐으면 걷는다. 이름은 첨부 사본에도 따라 바꾼다. */
async function applyState(row, patch) {
  const before = { rev: revOf(row), status: row.link_status, name: row.file_name };
  await row.update(patch, { hooks: false });
  if (row.link_status !== 'ok' ? before.status === 'ok' : before.rev !== revOf(row)) await clearContent(row);
  if (row.file_name !== before.name) {
    await TaskAttachment.update({ original_name: row.file_name }, { where: { file_id: row.id, storage_provider: 'gdrive_link' } });
    await MessageAttachment.unscoped().update({ file_name: row.file_name.slice(0, 255) }, { where: { file_id: row.id, storage_provider: 'gdrive_link' } });
  }
}

/** 구글이 준 메타 → 행에 쓸 값. */
function metaPatch(meta) {
  return {
    file_name: String(meta.name || 'file').slice(0, 255),
    mime_type: meta.mimeType ? String(meta.mimeType).slice(0, 100) : null,
    file_size: Number(meta.size || 0),
    drive_md5: meta.md5Checksum || null,
    link_modified_at: meta.modifiedTime ? new Date(meta.modifiedTime) : null,
    ...(meta.webViewLink ? { external_url: String(meta.webViewLink).slice(0, 500) } : {}),
    link_status: meta.trashed ? 'trashed' : 'ok',
    link_checked_at: new Date(),
  };
}

const inflight = new Map();   // file id → 확인 중인 약속(같은 파일을 여럿이 동시에 열어도 구글엔 한 번)

/**
 * 열 때 확인 — 마지막 확인이 60초 넘었으면 구글에 묻는다. 확인을 못 하면 내용도 내주지 않는다.
 *   개인 연결은 **본인 요청일 때만** 본인 토큰을 쓴다.
 * @returns {{ ok:true, file } | { ok:false, code, msg }}
 */
async function refresh(file, { viewerId = null, force = false } = {}) {
  if (file.link_account === 'personal' && Number(viewerId) !== Number(file.uploader_id)) return deny(403, 'drive_link_google_only');
  const age = file.link_checked_at ? Date.now() - new Date(file.link_checked_at).getTime() : Infinity;
  if (!force && age < CHECK_EVERY_MS) return { ok: true, file };
  if (!inflight.has(file.id)) {
    inflight.set(file.id, askGoogle(file).finally(() => inflight.delete(file.id)));
  }
  const r = await inflight.get(file.id);
  if (!r.ok) return r;
  await file.reload();
  return { ok: true, file };
}

async function askGoogle(file) {
  let c = null;
  try {
    c = await clientFor({ businessId: file.business_id, account: accountKey(file), uploaderId: file.uploader_id });
    if (!c) { await applyState(file, { link_status: 'reconnect', link_checked_at: new Date() }); return { ok: true }; }
    const { data } = await c.drive.files.get({ fileId: file.external_id, fields: META_FIELDS, supportsAllDrives: true }, { timeout: 10000 });
    await applyState(file, metaPatch(data));
    return { ok: true };
  } catch (e) {
    if (gdrive.isAuthDead(e)) {
      if (c && c.token) await gdrive.recordTokenError(c.token, e);
      await applyState(file, { link_status: 'reconnect', link_checked_at: new Date() });
      return { ok: true };
    }
    // 구글은 «지워짐» 과 «권한 없음» 에 똑같이 404 를 준다
    if (gdrive.isNotFoundError(e) || httpOf(e) === 404) {
      await applyState(file, { link_status: 'no_access', link_checked_at: new Date() });
      return { ok: true };
    }
    console.warn('[driveLink] 확인 실패', file.id, e.message);
    return deny(502, 'drive_link_check_failed');   // 잠깐 안 되는 것 — 상태를 바꾸지 않고 내용만 안 준다
  }
}

/**
 * 회사 Drive 변경 알림 — 그 원본을 가리키는 **회사 연결 행 전부**에 이름·날짜·상태만 반영한다(gdriveApply 가 맨 먼저 부른다).
 *   개인 연결은 건드리지 않는다: 회사 계정이 못 보게 된 것이 본인도 못 본다는 뜻은 아니다.
 * @returns {number} 연결 행 수(0 이면 연결된 원본이 아니다)
 */
async function onDriveChange(businessId, change) {
  const driveId = change.fileId || (change.file && change.file.id);
  if (!driveId) return 0;
  const rows = await File.findAll({
    where: { business_id: businessId, external_id: driveId, storage_provider: 'gdrive_link', purged_at: null },
  });
  for (const row of rows) {
    if (row.link_account !== 'workspace') continue;
    if (change.removed || !change.file) await applyState(row, { link_status: 'no_access', link_checked_at: new Date() });
    else await applyState(row, metaPatch(change.file));
  }
  return rows.length;
}

/** 드라이브 연결이 끊겼거나 계정이 바뀌었다 — 그 계정으로 읽던 연결을 전부 걷는다. userId 가 있으면 그 사람의 개인 연결. */
async function onAccountGone(businessId, { userId = null } = {}) {
  linkCache.dropAll(businessId, userId ? `u${userId}` : 'ws');
  const where = {
    business_id: businessId, storage_provider: 'gdrive_link', purged_at: null,
    ...(userId ? { link_account: 'personal', uploader_id: userId } : { link_account: 'workspace' }),
  };
  const rows = await File.findAll({ where });
  for (const row of rows) await applyState(row, { link_status: 'reconnect', link_checked_at: null });
  return rows.length;
}

// ─── 못 들어가는 자리 · 따라가지 않는 길 ─────────────────

/** 연결 행만 골라낸다 — 전달·복제·기존 파일 붙이기는 files 만 쓰고 skipped 수를 알린다. */
function splitLinks(rows) {
  const files = (rows || []).filter((r) => !isDriveLink(r));
  return { files, skipped: (rows || []).length - files.length };
}

/**
 * 보낸(넣은) 그대로 남아야 하는 자리 — 메일·청구서·서명·급여·Q info·Q Note·Cue 에 넣기. 연결이 하나라도 섞이면 거절한다.
 *   화면에서 고르기를 빼는 것만으로는 안 된다(파일 번호를 직접 보내면 뚫린다).
 * @returns {null | { http:400, code:'drive_link_not_allowed', purpose, file_ids }} null = 통과
 */
async function rejectLinks(fileIds, purpose) {
  const ids = [...new Set((Array.isArray(fileIds) ? fileIds : [fileIds]).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (!ids.length) return null;
  const bad = await File.findAll({ where: { id: { [Op.in]: ids }, storage_provider: 'gdrive_link' }, attributes: ['id'], raw: true });
  return bad.length ? { http: 400, code: 'drive_link_not_allowed', purpose, file_ids: bad.map((f) => f.id) } : null;
}

/** 고객에게 주는 파일 한 줄 — 연결이면 이름·날짜만 남긴다(구글 주소·번호도 안 보인다 · 결정 3). */
function forViewer(item, isClient) {
  if (!item || !isClient || !isDriveLink(item)) return item;
  const out = { ...item };
  for (const k of ['external_id', 'external_url', 'file_path', 'file_path_key', 'drive_md5', 'preview_url', 'download_url']) if (k in out) out[k] = null;
  return out;
}

/** 파일 목록의 중복 접기 열쇠 — 같은 원본을 두 자리에 붙이면 두 줄이어야 한다(행마다 범위가 다르다). 그 밖은 종전대로 실제 경로. */
function listKey(row) {
  return isDriveLink(row) ? `link:${row.file_id || row.id}` : (row.file_path || null);
}

/** 업무 첨부에서 연결을 뗐다 — 그 업무에 붙이려고 만든 행이라 휴지통으로 보낸다(되살릴 수 있다). 원본·저장공간은 그대로. */
async function onDetached(att, userId) {
  const row = await fileRowOf(att);
  if (!row || row.deleted_at) return;
  const rest = await TaskAttachment.count({ where: { file_id: row.id } }) + await MessageAttachment.count({ where: { file_id: row.id } });
  if (rest) return;
  const t = await require('../config/database').sequelize.transaction();
  try { await require('../routes/files').trashFile(row, { user: { id: userId } }, t, []); await t.commit(); } catch (e) { await t.rollback(); throw e; }
}

/** 사람이 탈퇴했다 — 그 사람 계정으로 읽은 캐시를 모든 워크스페이스에서 걷는다(행은 다음에 열 때 «다시 연결» 이 된다). */
function dropPersonCache(userId) { linkCache.dropPerson(userId); }

module.exports = {
  listKey, onDetached, dropPersonCache,
  authorize, readBody, serve, refresh, clearContent, metaPatch, onDriveChange, onAccountGone,
  splitLinks, rejectLinks, forViewer, clientFor, META_FIELDS, NATIVE_PREFIX,
  attach: (...a) => require('./driveLinkAttach').attach(...a),
};
