// routes/task_attachments_public.js — 업무 첨부 이미지 **공개 서빙**(무인증 `<img>` 용) 한 라우트.
//
// 2026-09-24 routes/task_attachments.js 에서 그대로 옮겼다(god-file 500줄 한도 — 이미지 게이트를 넣으며 넘었다).
//   ★ 마운트는 server.js 에서 task_attachments **바로 뒤** — 옮기기 전과 같은 순서라 앞 라우터가 이 경로를 가로채지 않는다.
//   ★ 무인증 라우트다. 등급 판정은 middleware/imageViewer.denyPrivateCopy(원본 File 등급) 한 곳.
const express = require('express');
const router = express.Router();
const { errorResponse } = require('../middleware/errorHandler');
const { readAttachmentBody } = require('../services/attachmentStorage');
const { isServableImage, effectiveMimeType } = require('../services/filePreview');
const { sendImagePreview } = require('../services/imageInline');
const { taskAllowsCopy, copiesByStoredName } = require('../services/taskAttachmentAccess');

// ============================================
// GET /api/tasks/public/attach/:storedName — 공개 (UUID stored_name 으로 접근 제어)
// 이미지 인라인 삽입용. <img src> 에서 Authorization 헤더 못 보내는 제약 대응.
// 보안:
//   - image/* MIME 타입만 허용 (HTML/JS 임베딩으로 인한 XSS 차단)
//   - X-Content-Type-Options: nosniff (브라우저 MIME 추론 차단)
//   - Content-Disposition: inline 로 렌더 컨텍스트 제한
//   - 비이미지 파일은 인증된 /attachments/:id/download 엔드포인트 사용
// ============================================
router.get('/public/attach/:storedName', async (req, res, next) => {
  try {
    // 같은 저장 파일을 가리키는 사본이 여럿일 수 있다(파일함에서 붙이기·업무 복사) — 권한은 **모든 사본**으로 본다
    const copies = await copiesByStoredName(req.params.storedName);
    const att = copies[0];
    if (!att || require('../services/fileOrigin').isDriveLink(att)) return errorResponse(res, 'not_found', 404);
    // octet-stream 을 그대로 내보내면 판정만 통과하고 <img> 는 안 그린다 — Content-Type 도 되살린다.
    const serveMime = effectiveMimeType(att.mime_type, att.original_name);
    if (!isServableImage(att.mime_type, att.original_name)) {
      return errorResponse(res, 'not_public_image', 403);
    }
    if (await require('../middleware/imageViewer').denyPrivateCopy(req, res, { externalId: att.storage_provider === 'gdrive' ? att.external_id : null, storedName: att.stored_name }, 'tasks/public/attach',
      // 원본이 «나만 보기» 여도 그 업무에서 **내려받을 수 있는 사람**에게는 그림도 연다(채팅 D135 와 같은 길)
      { alsoAllow: (viewerId, src) => taskAllowsCopy(viewerId, copies, src.business_id) })) return; // ★ 원본 File 등급으로 판정(IMAGE_STAGE2B §0)
    // ★ 2026-10-23 (Irene: "미리보기나 클릭해서 볼 때 굳이 늦게 뜰 이유가 없지 않아?") — Drive 저장분도 ?w= 리사이즈본.
    //   files/public-image 와 같은 키(drive:<id>)라 같은 파일이면 캐시를 나눠 쓴다. 판정(denyPrivateCopy) **뒤에** 캐시를 본다.
    const resize = require('../services/imageResize');
    const cacheId = att.storage_provider === 'gdrive' && att.external_id ? `drive:${att.external_id}` : null;
    if (cacheId && resize.serveCachedIfPresent(req, res, serveMime, cacheId)) return;
    // #134 — 여기가 <img> 가 실제로 부르는 경로. Drive 저장분은 로컬 파일이 없어 410 이었다.
    const body = await readAttachmentBody(att);
    if (!body.ok) return errorResponse(res, body.msg, body.code);
    if (body.redirect) return res.redirect(body.redirect);

    // 형식은 바이트로 확인 · ?w= 줄이기 — services/imageInline 한 곳
    return sendImagePreview(req, res, body, { mime_type: serveMime, file_name: att.original_name }, { cacheId, tag: 'tasks/public-attach-image' });
  } catch (err) { next(err); }
});

module.exports = router;
