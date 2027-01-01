// services/driveImport.js — Google Drive 파일 하나를 PlanQ File 로 들이는 **단일 구현**.
//
// 두 진입점이 이 함수를 같이 쓴다:
//   ① 워크스페이스 Drive 미러 (services/gdriveIngest.ingestOne) — 자동 동기화
//   ② 개인 Drive 에서 골라 첨부 (routes/external_connections POST /me/drive/import) — 사용자가 고름
// 베껴 두면 반드시 갈라진다(쿼터·dedup·감사·브로드캐스트가 한쪽에만 남는다).
//
// 여기가 책임지는 것: 확장자·네이티브 문서 차단 · 쿼터(사전 + 커밋 시점 재검증) ·
//   내려받기 · sha256 dedup · File 행 생성 · 사용량 갱신 · 실시간 브로드캐스트 · 감사 로그.
// 여기가 **책임지지 않는** 것: 어느 폴더에 넣을지(호출자가 정한다), 범위 판정(미러의 root 게이트).
const { Op } = require('sequelize');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const gdrive = require('./gdrive');
const planEngine = require('./plan');
const { sequelize } = require('../config/database');
const { File, BusinessStorageUsage } = require('../models');
const { sha256OfFile } = require('../utils/fileHash');   // 해시 규칙 단일 원천 — 여기서 다시 짜면 dedup 이 조용히 안 걸린다

// 허용 확장자 정본은 services/uploadPolicy **하나**다(2026-12-29 합침). 여기 따로 두었더니 채팅·업무에는 되는
//   md·csv·webp·mp4 가 Drive 가져오기에서만 거절됐다 — 같은 파일이 경로에 따라 되기도 하고 안 되기도 했다.
const { IMPORT_EXT: ALLOWED_EXT } = require('./uploadPolicy');
const GOOGLE_NATIVE_PREFIX = 'application/vnd.google-apps.';

// Google 네이티브 문서 → 우리가 보관할 형식 (2026-09-10)
//
// ★ 왜 (Irene): Picker 로 Google 문서를 고르면 "원본 파일이 없어 가져올 수 없습니다" 로 거절했다.
//   *"이게 무슨 기능이야? 검색해서 추가도 못하면 뭐하려 검색해서 선택하는게 있는 거지?"*
//   네이티브 문서는 원본 바이트가 없는 게 맞지만 **변환해서 받을 수 있다**(files.export).
//
// ★ 어떤 형식으로 — **Office 형식**을 고른다. PDF 는 보기만 되고 편집이 막힌다.
//   docx·xlsx·pptx 는 우리 허용 확장자에 이미 있고, 받는 사람이 그대로 편집할 수 있다.
//   그림(drawing)만 대응 Office 형식이 없어 PDF 다.
// ★ 이름에 확장자를 **붙인다** — Google 문서 이름에는 확장자가 없다("English Study with Mike").
//   안 붙이면 우리 확장자 검사에 걸리고, 내려받은 뒤에도 무슨 파일인지 알 수 없다.
const GOOGLE_EXPORT = {
  'application/vnd.google-apps.document': {
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx',
  },
  'application/vnd.google-apps.spreadsheet': {
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: 'xlsx',
  },
  'application/vnd.google-apps.presentation': {
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ext: 'pptx',
  },
  'application/vnd.google-apps.drawing': { mime: 'application/pdf', ext: 'pdf' },
};

/** 이 네이티브 문서를 변환해서 들일 수 있는가. 못 하면 null(폼·사이트·지도 등). */
function exportSpecFor(mimeType) {
  return GOOGLE_EXPORT[String(mimeType || '')] || null;
}

/** 변환해서 받을 때의 파일명 — 확장자가 없거나 다르면 붙인다. */
function exportNameFor(name, ext) {
  const base = String(name || 'document').trim();
  return base.toLowerCase().endsWith(`.${ext}`) ? base : `${base}.${ext}`;
}

function extOf(name) {
  const i = String(name || '').lastIndexOf('.');
  return i < 0 ? '' : String(name).slice(i + 1).toLowerCase();
}

function uploadPathFor(businessId) {
  const ym = new Date().toISOString().slice(0, 7);
  const dir = path.join(__dirname, '..', 'uploads', String(businessId), ym);
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, crypto.randomUUID());
}

async function downloadTo(drive, fileId, dest, exportMime) {
  // exportMime 이 있으면 **변환해서** 받는다(Google 네이티브 문서).
  const stream = exportMime
    ? await gdrive.exportFileStream(drive, fileId, exportMime)
    : await gdrive.getFileStream(drive, fileId);
  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(dest);
    stream.on('error', reject);
    out.on('error', reject);
    out.on('finish', resolve);
    stream.pipe(out);
  });
}

/** 들일 수 있는 파일인가 — 내려받기 **전에** 판정한다(큰 파일을 받아놓고 버리지 않게). */
function checkEligible(meta) {
  if (!meta || !meta.id) return { ok: false, reason: 'no_file_id' };
  // Google 네이티브 문서 — 원본 바이트는 없지만 **변환해서** 받을 수 있는 것들이 있다.
  if (String(meta.mimeType || '').startsWith(GOOGLE_NATIVE_PREFIX)) {
    const spec = exportSpecFor(meta.mimeType);
    // 폼·사이트·지도처럼 대응 형식이 없는 것만 거절한다.
    if (!spec) return { ok: false, reason: 'google_native' };
    return { ok: true, exportMime: spec.mime, exportName: exportNameFor(meta.name, spec.ext) };
  }
  if (!ALLOWED_EXT.has(extOf(meta.name))) return { ok: false, reason: 'extension_not_allowed' };
  return { ok: true };
}

const DRIVE_SHORTCUT_MIME = 'application/vnd.google-apps.shortcut';
const TARGET_FIELDS = 'id, name, mimeType, size, webViewLink, md5Checksum';

/** 작은 파일 본문을 상한까지만 읽는다(바로가기 파싱용). 넘거나 실패하면 null. */
async function readSmall(drive, fileId, max) {
  try {
    const stream = await gdrive.getFileStream(drive, fileId);
    const chunks = [];
    let bytes = 0;
    return await new Promise((resolve) => {
      stream.on('data', (c) => {
        bytes += c.length;
        if (bytes > max) { stream.destroy(); resolve(null); return; }
        chunks.push(c);
      });
      stream.on('end', () => resolve(Buffer.concat(chunks)));
      stream.on('error', () => resolve(null));
    });
  } catch { return null; }
}

async function getTargetMeta(drive, id) {
  try {
    const g = await drive.files.get({ fileId: id, fields: TARGET_FIELDS, supportsAllDrives: true }, { timeout: 10000 });
    return g.data && g.data.id ? g.data : null;
  } catch { return null; }
}

/**
 * 구글 문서 **바로가기**를 풀어 가리키는 문서를 찾는다.
 *
 * ★ 2026-11-14 (Irene: *"구글 드라이브에서 가져오기 하면 문서파일로 들어오면 되지 왜 허용이 안되는 거야?"*) —
 *   Drive 에서 «브랜드를 지키는 법_ver05_전자책용 편집.gdoc»(0KB) 을 고르면 «허용되지 않는 파일 형식» 이었다.
 *   그 파일은 문서가 아니라 PC 의 구글 드라이브 폴더가 만든 수백 바이트짜리 **링크 파일**(services/googleShortcut)이
 *   Drive 에 일반 파일로 올라간 것이고, Drive 가져오기 허용 목록(ALLOWED_EXT)에 .gdoc 이 없었다.
 *   → 안의 문서 id 로 **원본 문서**를 찾아 네이티브 문서와 같은 길(docx·xlsx·pptx 로 변환)로 들인다.
 *   → 원본을 이 앱이 못 보면(drive.file 권한은 Picker 로 고른 파일만 보인다) 링크 파일 그대로 들인다 —
 *     PlanQ 에서 열면 그 문서(docs.google.com)로 열린다(파일함 /shortcut · 첨부와 같은 동작). 거절하지 않는다.
 *   Drive 자체 바로가기(mimeType shortcut)도 같은 길로 원본을 찾는다 — 못 찾으면 그때만 거절한다(들일 바이트가 없다).
 * @param canUse 회사 연결 토큰으로 읽는 일반 팀원이면 «이 Drive 파일을 써도 되나»(services/driveAccess). 안 되면 «못 여는 원본» 과 같은 답.
 *   링크 파일은 누구나 만들 수 있어, 안 보면 그 안에 적은 문서 번호로 회사 Drive 의 아무 문서나 내용이 나온다.
 * @returns {{target?:object, linkOnly?:boolean, reason?:string}} 빈 객체 = 바로가기 아님(보통 판정으로)
 */
async function resolveGoogleShortcut(drive, meta, canUse = null) {
  if (!meta || !meta.id || !drive) return {};
  const mime = String(meta.mimeType || '');
  if (mime === DRIVE_SHORTCUT_MIME) {
    let targetId = meta.shortcutDetails && meta.shortcutDetails.targetId;
    if (!targetId) {
      try {
        const g = await drive.files.get({ fileId: meta.id, fields: 'shortcutDetails', supportsAllDrives: true }, { timeout: 10000 });
        targetId = g.data && g.data.shortcutDetails && g.data.shortcutDetails.targetId;
      } catch { /* 아래에서 거절 */ }
    }
    const target = targetId && (!canUse || await canUse(targetId)) ? await getTargetMeta(drive, targetId) : null;
    if (!target || String(target.mimeType || '') === DRIVE_SHORTCUT_MIME) return { reason: 'google_shortcut_unreachable' };
    return { target };
  }
  if (mime.startsWith(GOOGLE_NATIVE_PREFIX)) return {};
  const gs = require('./googleShortcut');
  if (!gs.looksLikeShortcut(meta.name, meta.size)) return {};
  const buf = await readSmall(drive, meta.id, gs.MAX_BYTES);
  const parsed = buf ? gs.parseShortcut(buf, meta.name) : null;
  if (!parsed) return {};   // 바로가기 모양이 아니다 — 보통 판정(확장자)으로
  const target = !canUse || await canUse(parsed.docId) ? await getTargetMeta(drive, parsed.docId) : null;
  if (target && exportSpecFor(target.mimeType)) return { target };
  return { linkOnly: true };
}

/**
 * Drive 파일 하나를 PlanQ 로 들인다.
 * @param ctx { drive, businessId, uploaderId }
 * @param meta Drive files.get 응답 (id·name·mimeType·size·webViewLink·md5Checksum)
 * @param opts { folderId, projectId, visibility, matchPlacement, canUse(바로가기 원본 판정 — resolveGoogleShortcut) }
 * @returns {{ ok:boolean, reason?:string, blocked?:boolean, file?:object }}
 *   blocked=true → 저장공간이 찼다. 배치라면 그 자리에서 멈춰야 한다.
 */
async function importDriveFile(ctx, meta, opts = {}) {
  const { drive, businessId, uploaderId } = ctx;
  const folderId = opts.folderId ?? null;
  const projectId = opts.projectId ?? null;
  // 미러가 들이는 것은 워크스페이스 공용(L3). 사용자가 첨부하려고 고른 것도 파일함에 남으므로
  //   같은 기본값을 쓴다 — 호출자가 좁히고 싶으면 명시한다.
  const visibility = opts.visibility || 'L3';

  // 구글 문서 바로가기(.gdoc 등 · Drive 바로가기) — 가리키는 **문서 자체**를 들인다.
  //   한 번만 따라간다(_shortcutResolved) — 바로가기가 바로가기를 가리켜도 돌지 않는다.
  let eligible = null;
  if (!opts._shortcutResolved) {
    const sc = await resolveGoogleShortcut(drive, meta, opts.canUse);
    if (sc.target) return importDriveFile(ctx, sc.target, { ...opts, _shortcutResolved: true });
    if (sc.reason) return { ok: false, reason: sc.reason };
    if (sc.linkOnly) eligible = { ok: true };
  }
  if (!eligible) eligible = checkEligible(meta);
  if (!eligible.ok) return { ok: false, reason: eligible.reason };

  const driveId = meta.id;
  // 멱등 — 같은 Drive 파일을 두 번 들이지 않는다.
  //   ★ 개인(L1) 파일은 **업로더까지** 키에 넣는다. 안 그러면 같은 Drive 파일을 다른 사람이 들일 때
  //     남의 개인 파일 행을 그대로 돌려준다(Fable 사후 감사 2026-09-07 실측).
  //     공용(L2·L3)은 워크스페이스 자산이라 한 벌이면 된다 — 종전대로.
  //   ★ `matchPlacement` (사용자가 Q file·프로젝트>파일에서 **자리를 골라** 가져올 때, 2026-10-29) —
  //     같은 자리(프로젝트·폴더·범위)에 있을 때만 «이미 있음» 이다. 다른 자리의 행을 돌려주면 고른 폴더에
  //     아무것도 안 생기고, 다른 프로젝트(L2)·남의 범위의 행이 첨부로 붙는다. 미러(gdriveIngest)는 안 켠다 —
  //     사용자가 옮긴 미러 파일을 다시 들이면 안 되기 때문이다.
  const already = await File.findOne({
    where: {
      business_id: businessId, external_id: driveId, deleted_at: null,
      storage_provider: { [Op.ne]: 'gdrive_link' },   // 원본 연결은 «들인 것» 이 아니다 — 바이트가 없다
      ...(visibility === 'L1' ? { uploader_id: uploaderId } : {}),
      ...(opts.matchPlacement ? { project_id: projectId, folder_id: folderId, vlevel: visibility } : {}),
    },
  });
  if (already) return { ok: true, reason: 'already_ingested', file: already };

  const size = Number(meta.size || 0);
  const gate = await planEngine.can(businessId, 'upload_file', { size, external: false });
  if (!gate.ok) {
    return {
      ok: false, reason: gate.reason,
      blocked: gate.reason === 'storage_quota_exceeded',
      detail: { limit: gate.limit, current: gate.current, size },
    };
  }

  let temp = uploadPathFor(businessId);
  try {
    // 네이티브 문서면 변환해서 받는다(eligible.exportMime). 아니면 원본 그대로.
    await downloadTo(drive, driveId, temp, eligible.exportMime);
  } catch (e) {
    try { fs.unlinkSync(temp); } catch { /* noop */ }
    // ★ Google 은 export 를 **10MB** 로 제한한다 — 그 실패는 "다운로드 실패" 가 아니라
    //   사용자가 할 일이 다른 상황이라 따로 알린다(Drive 에서 직접 내보내 올려야 한다).
    const msg = String(e && e.message || '');
    if (eligible.exportMime && /too large|exportSizeLimitExceeded|exceeds the maximum/i.test(msg)) {
      return { ok: false, reason: 'google_export_too_large' };
    }
    return { ok: false, reason: 'download_failed', detail: { message: msg.slice(0, 200) } };
  }
  return ingestDownloadedFile({ businessId, uploaderId }, temp, {
    projectId, folderId, visibility,
    fileName: eligible.exportName || meta.name,
    mimeType: eligible.exportMime || meta.mimeType || 'application/octet-stream',
    originProvider: 'gdrive', externalId: driveId, externalUrl: meta.webViewLink || null, driveMd5: meta.md5Checksum || null,
    auditValue: { source: 'gdrive', gdrive_file_id: driveId, actor: opts.actor || 'integration' },
  });
}

/**
 * 이미 내려받은 임시 파일 하나를 PlanQ File 로 들인다 — 커밋 시점 쿼터 재검증 · sha256 dedup · File 행 ·
 * 사용량 · 실시간 신호 · 본문 색인 · 감사. (2026-10-05 importDriveFile 에서 떼어 냈다 — 동작 무변경.)
 *   Drive 가져오기와 AI 에이전트 파일 올리기(ChatGPT fileParams)가 **같은 함수**를 부른다.
 *   호출자 책임: 확장자 판정(checkEligible/ALLOWED_EXT) · 사전 쿼터 · 임시 경로(uploadPathFor).
 *   실패하면 임시 파일을 지운다.
 * @param ctx { businessId, uploaderId }
 * @param opts { projectId, folderId, visibility, fileName, mimeType, originProvider, externalId, externalUrl, driveMd5, auditValue,
 *               securityLevel(기본 general), sourceKey(출처 열쇠 — files.source_key), private(true 면 실시간 신호·본문 색인 안 함 — 급여 대장처럼 AI·검색에 들어가면 안 되는 파일) }
 */
async function ingestDownloadedFile(ctx, temp, opts) {
  const { businessId, uploaderId } = ctx;
  const projectId = opts.projectId ?? null;
  const folderId = opts.folderId ?? null;
  const visibility = opts.visibility || 'L3';
  const actualSize = fs.statSync(temp).size;
  const hash = await sha256OfFile(temp);

  const t = await sequelize.transaction();
  let created = null;
  try {
    await BusinessStorageUsage.findOrCreate({
      where: { business_id: businessId },
      defaults: { business_id: businessId, bytes_used: 0, file_count: 0, storage_provider: 'planq' },
      transaction: t,
    });
    const usage = await BusinessStorageUsage.findOne({
      where: { business_id: businessId }, lock: t.LOCK.UPDATE, transaction: t,
    });

    // 커밋 시점 재검증 — 메타 크기와 실제 크기가 다를 수 있고, 그 사이 다른 업로드가 있었을 수 있다.
    const limit = await planEngine.getLimit(businessId, 'storage_bytes');
    if (limit !== Infinity && Number(usage.bytes_used) + actualSize > limit) {
      await t.rollback();
      try { fs.unlinkSync(temp); } catch { /* noop */ }
      return {
        ok: false, reason: 'storage_quota_exceeded', blocked: true,
        detail: { limit, current: Number(usage.bytes_used), size: actualSize, at: 'commit' },
      };
    }

    // dedup — 같은 바이트가 이미 있으면 물리 파일은 하나만 둔다(자체 업로드와 같은 규칙).
    const existing = await File.findOne({
      where: { business_id: businessId, content_hash: hash, deleted_at: null }, transaction: t,
    });

    const row = {
      business_id: businessId,
      project_id: projectId,
      folder_id: folderId,
      uploader_id: uploaderId,
      // 변환해서 들였으면 **변환본의 이름·형식**을 적는다 — 원본 이름에는 확장자가 없고
      //   mime 이 google-apps 로 남으면 미리보기·다운로드가 그 형식으로 열리지 않는다.
      file_name: String(opts.fileName || 'file').slice(0, 255),
      file_size: actualSize,
      mime_type: opts.mimeType || 'application/octet-stream',
      storage_provider: 'planq',        // 서빙 축 — 바이트는 우리가 가진다
      origin_provider: opts.originProvider || null,   // 정본 축 — Drive 에서 왔으면 변경의 진실은 Drive 에 있다
      external_id: opts.externalId || null,
      external_url: opts.externalUrl || null,
      drive_md5: opts.driveMd5 || null,
      content_hash: hash,
      ref_count: 1,
      // 권위 컬럼 동시 기록 — 한쪽만 쓰면 default 로 새어 전 멤버에게 노출된다.
      visibility,
      vlevel: visibility,
      security_level: ['general', 'internal', 'confidential'].includes(opts.securityLevel) ? opts.securityLevel : 'general',
      // 출처 열쇠(서명 완료 사본 등 서버가 만든 사본) — 없으면 NULL. 다른 호출자는 그대로.
      source_key: opts.sourceKey ? String(opts.sourceKey).slice(0, 100) : null,
    };

    if (existing) {
      fs.unlinkSync(temp);
      await existing.increment('ref_count', { transaction: t });
      created = await File.create({ ...row, file_path: existing.file_path }, { transaction: t });
      // 물리 바이트가 늘지 않았으므로 쿼터도 증가시키지 않는다.
    } else {
      created = await File.create({ ...row, file_path: temp }, { transaction: t });
      usage.bytes_used = Number(usage.bytes_used) + actualSize;
      usage.file_count += 1;
      await usage.save({ transaction: t });
    }
    await t.commit();
    temp = null;
  } catch (e) {
    try { await t.rollback(); } catch { /* noop */ }
    if (temp) { try { fs.unlinkSync(temp); } catch { /* noop */ } }
    return { ok: false, reason: 'ingest_error', detail: { message: String(e.message).slice(0, 200) } };
  }

  planEngine.invalidateBusinessCache(businessId);

  // 실시간 반영 (CLAUDE.md 운영 규칙 16) — private 파일(급여 대장)은 신호·색인 모두 안 한다
  if (!opts.private) try {
    const io = global.__planqIo || null;
    if (io) io.to(`business:${businessId}`).emit('file:new', { id: created.id, business_id: created.business_id, project_id: created.project_id || null });   // 신호만(2026-09-27 점검)
  } catch { /* 브로드캐스트 실패가 인제스트를 죽이면 안 된다 */ }

  // 들여온 파일도 업로드와 똑같이 본문을 색인한다 — 경로에 따라 Cue 가 아는 파일과
  //   모르는 파일이 갈리면 사용자는 "어떤 건 알고 어떤 건 모른다" 로 겪는다.
  if (!opts.private) require('./fileIndex').indexOnUpload(created.id);

  require('./auditService').createAuditLog({
    action: 'file.ingest', targetType: 'file', targetId: created.id,
    businessId, userId: uploaderId,
    newValue: opts.auditValue || { source: 'unknown' },
  });

  return { ok: true, file: created };
}

module.exports = {
  importDriveFile, ingestDownloadedFile, uploadPathFor, extOf, checkEligible, ALLOWED_EXT, GOOGLE_NATIVE_PREFIX,
  exportSpecFor, exportNameFor, GOOGLE_EXPORT, resolveGoogleShortcut,
};
