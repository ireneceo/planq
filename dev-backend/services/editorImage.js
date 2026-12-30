// services/editorImage.js — 에디터 업로드 이미지 한 장을 내보내도 되는가, **술어 하나**.
//
// 왜 뽑았나 (2026-09-09):
//   `GET /api/posts/editor-image/:filename` 안에만 있던 판정을 PDF 렌더러도 써야 한다.
//   베껴 두면 갈라진다 — 2026-09-01 Fable 게이트가 이 라우트에 넣은 네 가지 검사
//   (File 행 근거 · deleted_at · security_level · DB 가 아는 MIME)가 한쪽에만 남는 순간
//   PDF 로는 지운 이미지·대외비 이미지가 나가게 된다.
//   주석으로 "같은 술어" 라고 적는 것은 검증되지 않는다. **같은 함수를 부르게 한다.**
const path = require('path');
const fs = require('fs');
const { Op } = require('sequelize');
const { File } = require('../models');

const EDITOR_IMG_DIR = path.join(__dirname, '..', 'uploads', 'editor-images');
// path traversal 방어 + 확장자 화이트리스트 (라우트가 쓰던 것 그대로)
const EDITOR_IMG_NAME_RE = /^[0-9a-f-]+\.(png|jpe?g|gif|webp|svg)$/i;

/**
 * 파일명 하나를 판정한다. 내보내도 되면 { file, absPath, mime }, 아니면 null.
 * 호출부는 null 을 "없음" 으로 다룬다 — 존재 은닉(404)이 이 계열의 계약이다.
 */
async function resolveEditorImage(filename) {
  const name = String(filename || '');
  if (!EDITOR_IMG_NAME_RE.test(name)) return null;

  // ★ LIKE 는 접미사 매칭이라 짧은 값으로 남의 파일이 걸린다 — basename 정확 일치까지 본다.
  const row = await File.findOne({
    where: { file_path: { [Op.like]: `%editor-images/${name}` }, deleted_at: null },
  });
  const file = row && path.basename(row.file_path) === name ? row : null;
  if (!file) return null;

  // 대외비·내부용은 무인증 경로로 절대 내보내지 않는다.
  if (file.security_level && file.security_level !== 'general') return null;

  // image/* 만 — HTML/JS 를 inline 으로 흘리면 XSS 가 된다.
  const { isRenderableImage, effectiveMimeType } = require('./filePreview');
  // ★ 파일명까지 — 목록·서빙과 **같은 술어**(2026-09-17). octet-stream 으로 저장된 PNG 가 여기서 막혀
  //   본문에 넣은 이미지가 조용히 사라지던 자리다.
  if (!isRenderableImage(file.mime_type, file.file_name)) return null;

  const absPath = path.join(EDITOR_IMG_DIR, name);
  if (!fs.existsSync(absPath)) return null;

  // 판정만 통과시키고 generic mime 을 그대로 내보내면 nosniff 때문에 여전히 안 그려진다.
  return { file, absPath, mime: effectiveMimeType(file.mime_type, file.file_name) || file.mime_type };
}

/**
 * 이미 내려받은 그림 하나를 본문 그림으로 들인다(이사 도우미). 문서와 **같은 공개 범위**로 만든다.
 *   ★ 같은 바이트가 있어도 나눠 쓰지 않는다 — 본문 주소는 파일명 하나로 File 줄을 찾는데(resolveEditorImage),
 *     한 파일명에 «나만 보기» 줄과 «팀 전체» 줄이 섞이면 남의 그림이 열리거나 내 그림이 안 열린다.
 *   실패하면 임시 파일을 지운다. @returns { ok, file, url } | { ok:false, reason }
 */
async function storeEditorImage({ businessId, uploaderId }, temp, { fileName, mimeType, vlevel, sourceKey = null, auditValue = null }) {
  const { reservePlanqUpload, releasePlanqUpload } = require('./storageUsage');
  const { sha256OfFile } = require('../utils/fileHash');
  const drop = (p) => { try { fs.unlinkSync(p); } catch { /* 없으면 그만 */ } };
  const ext = path.extname(String(fileName || '')).toLowerCase();
  const name = `${require('crypto').randomUUID()}${ext}`;
  if (!EDITOR_IMG_NAME_RE.test(name)) { drop(temp); return { ok: false, reason: 'file_type' }; }
  const size = fs.statSync(temp).size;
  const reserved = await reservePlanqUpload(businessId, size);
  if (reserved && reserved.ok === false) { drop(temp); return { ok: false, reason: reserved.reason || 'storage_quota_exceeded' }; }
  const dest = path.join(EDITOR_IMG_DIR, name);
  try {
    fs.mkdirSync(EDITOR_IMG_DIR, { recursive: true });
    const hash = await sha256OfFile(temp);
    fs.renameSync(temp, dest);
    const file = await File.create({
      business_id: businessId, uploader_id: uploaderId, file_name: String(fileName).slice(0, 255), file_path: dest, file_size: size,
      mime_type: mimeType, storage_provider: 'planq', content_hash: hash, ref_count: 1, visibility: vlevel, vlevel: vlevel, source_key: sourceKey,
    });
    require('./auditService').createAuditLog({ action: 'file.ingest', targetType: 'file', targetId: file.id, businessId, userId: uploaderId, newValue: auditValue || { source: 'editor_image' } });
    return { ok: true, file, url: `/api/posts/editor-image/${name}?w=1600` };
  } catch (e) {
    drop(temp); drop(dest);
    await releasePlanqUpload(businessId, size).catch(() => {});
    return { ok: false, reason: 'ingest_error', detail: String(e.message).slice(0, 200) };
  }
}

module.exports = { storeEditorImage, resolveEditorImage, EDITOR_IMG_DIR, EDITOR_IMG_NAME_RE };
