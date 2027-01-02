const express = require('express');
const router = express.Router();
// 문서(post) 첨부 행을 파일과 구별하는 표식 — 화면이 이 값으로 아이콘·링크를 가른다.
const POST_MIME = 'application/vnd.planq.post';
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { Task, TaskAttachment, TaskComment, User, BusinessMember, BusinessCloudToken, Project, File, MessageAttachment } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { getUserScope, canAccessTask, isMemberOrAbove } = require('../middleware/access_scope');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { applyMemberDisplayName } = require('../services/displayName');
const gdrive = require('../services/gdrive');
const { decodeOriginalName, buildContentDisposition } = require('../services/filename');
const { perUserLimiter } = require('../middleware/costGuard');
// 첨부 실체 읽기(로컬/Drive/S3) 단일 원천 — #134 provider 무인지 근본fix
const { readAttachmentBody, sendAttachmentBody } = require('../services/attachmentStorage');

// 비용폭탄 H4 — 업무 첨부 업로드 per-user rate-limit (분당 10회, 라우트 내부 적용).
const taskAttachUploadLimiter = perUserLimiter('task-attach', { windowMs: 60 * 1000, max: 10, message: '파일 업로드가 너무 잦습니다. 잠시 후 다시 시도하세요.' });

const UPLOAD_ROOT = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(UPLOAD_ROOT)) fs.mkdirSync(UPLOAD_ROOT, { recursive: true });

// 운영 #267 — 허용 확장자는 services/uploadPolicy 한 곳이 정본이다.
//   여기 사본을 두면 화면마다 되는 형식이 달라진다(업무 첨부만 영상이 막혀 있던 것이 그 사례).
const { ATTACHMENT_EXT: ALLOWED_EXT } = require('../services/uploadPolicy');
const { isRenderableImage, isServableImage, effectiveMimeType } = require('../services/filePreview'); // 미리보기 판정 단일 원천
const { isDriveLink } = require('../services/fileOrigin');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const ym = new Date().toISOString().slice(0, 7); // 2026-04
    const biz = req._task?.business_id || 'misc';
    const dir = path.join(UPLOAD_ROOT, String(biz), ym);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${uuidv4()}${ext}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB (요금제별 제한은 상위 검사)
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) return cb(new Error('disallowed_extension'));
    cb(null, true);
  },
});

async function loadTaskAndGuard(req, res) {
  const task = await Task.findByPk(req.params.taskId);
  if (!task) { errorResponse(res, 'task_not_found', 404); return null; }
  const scope = await getUserScope(req.user.id, task.business_id, req.user.platform_role);
  if (!(await canAccessTask(req.user.id, task, scope))) {
    errorResponse(res, 'forbidden', 403); return null;
  }
  req._task = task;
  req._scope = scope;
  return task;
}

// 댓글 첨부 소속·고객 가시성 — services/taskAttachmentAccess 한 곳(2026-09-27 점검)
const { commentBelongs, clientHiddenCommentIds, attachmentAccess } = require('../services/taskAttachmentAccess');

// description 첨부 권한 = description 편집 권한 (PERMISSION_MATRIX §5.7 책임선)
//   ★ 2026-09-07 — **작성자만.** owner·admin·platform_admin 예외를 걷었다.
//   `routes/tasks.js` FIELD_RULES.description 과 **같은 술어**여야 한다 — 갈라지면
//   "본문은 못 고치는데 첨부는 붙는" 반쪽 권한이 생긴다
//   (memory feedback_predicate_must_match_both_sides).
async function canEditDescriptionAttach(task, userId /* , platformRole */) {
  return task.created_by === userId;
}

// ============================================
// POST /api/tasks/:taskId/attachments — 업로드 (task/description/comment 공통)
// Query: ?context=task|description|comment  ?commentId=...
// ============================================
router.post('/:taskId/attachments',
  authenticateToken,
  taskAttachUploadLimiter,
  async (req, res, next) => {
    try { if (!(await loadTaskAndGuard(req, res))) return; next(); }
    catch (err) { next(err); }
  },
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (!err) return next();
      if (err.message === 'disallowed_extension') return errorResponse(res, 'disallowed_extension', 400);
      if (err.code === 'LIMIT_FILE_SIZE') return errorResponse(res, 'file_too_large', 400);
      return errorResponse(res, err.message || 'upload_failed', 400);
    });
  },
  async (req, res, next) => {
    try {
      if (!req.file) return errorResponse(res, 'file_required', 400);
      const context = ['description', 'description_attach', 'comment'].includes(req.query.context) ? req.query.context : 'task';
      const commentId = context === 'comment' ? Number(req.query.commentId || 0) || null : null;
      if (context === 'comment' && !commentId) return errorResponse(res, 'commentId_required', 400);
      if (!(await commentBelongs(req._task, commentId))) return errorResponse(res, 'comment_not_found', 404);
      // description_attach: 의뢰자 영역 = **작성자만** (2026-09-07 — owner/admin 예외 걷음)
      if (context === 'description_attach') {
        const ok = await canEditDescriptionAttach(req._task, req.user.id, req.user.platform_role);
        if (!ok) {
          // 업로드된 임시 파일 정리
          try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
          return errorResponse(res, 'only_creator_can_attach_description', 403);
        }
      }

      // 비용폭탄 재게이트(2026-07-03) — 자체(planq) 저장분은 플랜 크기한도 + 총 쿼터를 강제.
      //   Drive 로 라우팅될 파일은 external(5GB 단일 상한)만. 단, Drive 업로드가 실패해 로컬로
      //   폴백하면 반드시 planq 기준으로 재검증한다(폴백분이 크기·쿼터를 우회하던 구멍 차단).
      const planEngine = require('../services/plan');
      const { reservePlanqUpload, releasePlanqUpload } = require('../services/storageUsage');
      const attachCloud = await BusinessCloudToken.findOne({ where: { business_id: req._task.business_id, provider: 'gdrive' } });
      const willUseDrive = !!(attachCloud && attachCloud.root_folder_id && req._task.project_id);
      {
        const canUp = await planEngine.can(req._task.business_id, 'upload_file', { size: req.file.size, external: willUseDrive });
        if (!canUp.ok) {
          try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
          if (canUp.reason === 'file_size_exceeded') {
            const limitMB = Math.round((canUp.limit || 0) / 1024 / 1024);
            return errorResponse(res, `파일이 너무 큽니다. 현재 플랜에서 ${limitMB}MB 까지 가능 — 큰 파일은 Google Drive 를 연결해 주세요.`, 413);
          }
          return errorResponse(res, '워크스페이스 저장 용량을 초과했어요. 파일을 정리하거나 플랜을 올려주세요.', 413);
        }
      }

      // Drive 연동 + 프로젝트 소속 task 면 Drive 로 업로드
      let storageProvider = 'planq';
      let externalId = null;
      let externalUrl = null;
      let finalFilePath = path.relative(path.join(__dirname, '..'), req.file.path).replace(/\\/g, '/');
      let finalStoredName = path.basename(req.file.path);

      if (willUseDrive) {
        try {
          const project = await Project.findByPk(req._task.project_id);
          if (project) {
            const drive = await gdrive.getDriveClient(attachCloud);
            const projectFolderId = await gdrive.ensureProjectFolder(drive, attachCloud, project);
            const driveFile = await gdrive.uploadFile(drive, {
              name: decodeOriginalName(req.file.originalname), mimeType: req.file.mimetype,
              body: fs.createReadStream(req.file.path), parentId: projectFolderId
            });
            storageProvider = 'gdrive';
            externalId = driveFile.id;
            externalUrl = driveFile.webViewLink;
            finalFilePath = driveFile.id;
            finalStoredName = driveFile.id;
            // 지우지 않고 Drive 캐시본으로 옮긴다 — 올리자마자 미리보기가 Drive 를 다녀오지 않게(services/driveCache.seedFromFile, 2026-10-22)
            require('../services/driveCache').seedFromFile(req._task.business_id, driveFile.id, req.file.path, req.file.size);
            gdrive.clearTokenError(attachCloud);
          }
        } catch (e) {
          console.error('[task_attachments] external upload failed:', e.message);
          gdrive.recordTokenError(attachCloud, e);
          // 실패 시 로컬 유지 — 아래에서 planq 기준으로 재검증.
        }
      }

      // 자체 저장(planq)으로 확정된 경우(비-Drive 이거나 Drive 폴백) — 크기 재검증 + race-safe 쿼터 예약.
      if (storageProvider === 'planq') {
        if (willUseDrive) {
          // 위 early check 는 external:true(5GB 상한)로 통과 → 플랜 파일크기 한도가 미검증 상태.
          //   Drive 폴백분은 로컬에 남으므로 planq 기준으로 다시 막는다(finding 3).
          const localCheck = await planEngine.can(req._task.business_id, 'upload_file', { size: req.file.size, external: false });
          if (!localCheck.ok) {
            try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
            if (localCheck.reason === 'file_size_exceeded') {
              const limitMB = Math.round((localCheck.limit || 0) / 1024 / 1024);
              return errorResponse(res, `파일이 너무 큽니다. 현재 플랜에서 ${limitMB}MB 까지 가능해요 (Google Drive 업로드 실패로 로컬 저장).`, 413);
            }
            return errorResponse(res, '워크스페이스 저장 용량을 초과했어요. 파일을 정리하거나 플랜을 올려주세요.', 413);
          }
        }
        let reserved;
        try {
          reserved = await reservePlanqUpload(req._task.business_id, req.file.size);
        } catch (e) {
          // 예약 자체가 실패(락 경합 재시도 소진 등) → 임시파일 정리 후 재던짐(집계 오염 없음).
          try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
          throw e;
        }
        if (!reserved.ok) {
          try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
          return errorResponse(res, '워크스페이스 저장 용량을 초과했어요. 파일을 정리하거나 플랜을 올려주세요.', 413);
        }
      }

      let att;
      try {
        att = await TaskAttachment.create({
          business_id: req._task.business_id,
          task_id: req._task.id,
          comment_id: commentId,
          context,
          original_name: decodeOriginalName(req.file.originalname),
          stored_name: finalStoredName,
          file_path: finalFilePath,
          file_size: req.file.size,
          // mime 을 모르고 온 업로드는 확장자로 되살린다 — 안 하면 그 행은 영구히 미리보기 밖이다.
          mime_type: effectiveMimeType(req.file.mimetype, req.file.originalname),
          uploaded_by: req.user.id,
          storage_provider: storageProvider,
          external_id: externalId,
          external_url: externalUrl,
        });
      } catch (e) {
        // 레코드 생성 실패 → planq 예약분 반환(집계 정합). Drive 저장분은 외부라 반환 대상 아님.
        if (storageProvider === 'planq') {
          await releasePlanqUpload(req._task.business_id, req.file.size).catch(() => {});
          try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
        }
        throw e;
      }

      return successResponse(res, {
        id: att.id,
        context: att.context,
        original_name: att.original_name,
        stored_name: att.stored_name,
        file_size: att.file_size,
        mime_type: att.mime_type,
        download_url: `/api/tasks/attachments/${att.id}/download`,
        // 문서 첨부는 post_id 로 식별한다 — 없으면 화면이 파일과 구별할 수 없다
        post_id: att.post_id || null,
        preview_url: isServableImage(att.mime_type, att.original_name) ? `/api/tasks/public/attach/${att.stored_name}` : null,
        created_at: att.created_at,
      });
    } catch (err) {
      if (err.message === 'disallowed_extension') return errorResponse(res, 'disallowed_extension', 400);
      next(err);
    }
  }
);

// ============================================
// POST /api/tasks/:taskId/attachments/link — 기존 Q file 파일을 task 첨부로 참조
// body: { file_ids: number[], context?: 'task'|'comment', comment_id? }
// 메타만 복사해 TaskAttachment 생성, 물리 파일은 원본 Files 레코드와 공유.
// ============================================
router.post('/:taskId/attachments/link', authenticateToken, async (req, res, next) => {
  try {
    if (!(await loadTaskAndGuard(req, res))) return;
    const fileIds = Array.isArray(req.body?.file_ids) ? req.body.file_ids.map(Number).filter(Boolean) : [];
    // 운영 (Irene 2026-08-31) — 문서(post) 첨부. 여태 화면은 고를 수 있는데 서버가 안 받아서
    //   "골랐는데 추가가 안 된다" 였다. 파일과 같은 라우트로 받는다(두 벌로 갈라지지 않게).
    const postIds = Array.isArray(req.body?.post_ids) ? req.body.post_ids.map(Number).filter(Boolean) : [];
    if (fileIds.length === 0 && postIds.length === 0) return errorResponse(res, 'file_ids or post_ids required', 400);
    const context = ['comment', 'description_attach'].includes(req.body?.context) ? req.body.context : 'task';
    const commentId = context === 'comment' ? Number(req.body?.comment_id || 0) || null : null;
    if (context === 'comment' && !commentId) return errorResponse(res, 'comment_id required', 400);
    if (!(await commentBelongs(req._task, commentId))) return errorResponse(res, 'comment_not_found', 404);
    if (context === 'description_attach') {
      const ok = await canEditDescriptionAttach(req._task, req.user.id, req.user.platform_role);
      if (!ok) return errorResponse(res, 'only_creator_can_attach_description', 403);
    }

    const created = [];
    // 판정(같은 워크스페이스·볼 수 있는 파일만, 하나라도 못 보면 통째 거절)+메타 복사는 services/taskAttachmentLink 한 벌 —
    //   AI 도구(attach_files_to_task · create_task.file_ids)가 같은 함수를 쓴다. 화면은 strict·dedupe 끔(종전 동작).
    const lr = await require('../services/taskAttachmentLink').linkExistingFilesToTask(req._task, fileIds, { userId: req.user.id, platformRole: req.user.platform_role, context, commentId, req });
    if (!lr.ok) return errorResponse(res, 'file_not_found', 404);
    if (lr.skippedLinks) res.setHeader('X-Drive-Links-Skipped', String(lr.skippedLinks));   // 연결 파일은 따라가지 않는다
    for (const att of lr.created) {
      created.push({
        id: att.id,
        context: att.context,
        original_name: att.original_name,
        stored_name: att.stored_name,
        file_size: att.file_size,
        mime_type: att.mime_type,
        download_url: `/api/tasks/attachments/${att.id}/download`,
        // 문서 첨부는 post_id 로 식별한다 — 없으면 화면이 파일과 구별할 수 없다
        post_id: att.post_id || null,
        preview_url: isRenderableImage(att.mime_type, att.original_name) ? `/api/tasks/public/attach/${att.stored_name}` : null,
        created_at: att.created_at,
      });
    }

    // ── 문서(post) 첨부 ────────────────────────────────────────────────
    //   물리 파일이 없다. NOT NULL 컬럼은 값으로 채운다(스키마 nullability 에 기대지 않는다).
    if (postIds.length > 0) {
      const { Post } = require('../models');
      const posts = await Post.findAll({ where: { id: postIds, business_id: req._task.business_id } });
      // ★ 볼 수 있는 문서만 붙인다 — 제목이 첨부 이름으로 복사돼 업무를 보는 사람(고객 포함)에게 보인다.
      //   남의 «나만 보기» 문서 제목이 그렇게 샜다(2026-09-27 점검). 파일과 같이 통째로 거절한다.
      const { canReadPost } = require('../services/postAccess');
      for (const p of posts) if (!(await canReadPost(req.user, p))) return errorResponse(res, 'post_not_found', 404);
      // 붙이기(중복 건너뜀 포함)는 services/taskAttachmentLink 한 곳 — 업무 «결과물 액션» 이 같은 함수를 쓴다
      const linkedPosts = await require('../services/taskAttachmentLink').linkPostsToTask(req._task, posts, req.user.id, { context, commentId });
      for (const { att, post: p } of linkedPosts) {
        created.push({ id: att.id, post_id: p.id, original_name: att.original_name, mime_type: POST_MIME });
      }
    }
    return successResponse(res, created, `${created.length} file(s) linked`);
  } catch (err) { next(err); }
});

// ============================================
// GET /api/tasks/:taskId/attachments — 리스트
// Query: ?context=task → task/description 만 (default, 업무 결과물 영역용)
//        ?context=all  → 댓글 포함 전체
// 30년차 정책: 댓글 첨부는 댓글 안에서만 표시. 업무 결과물 영역은 task/description 만.
//   Irene 명시: "아래 첨부파일은 업무관련 결과물 — 댓글 첨부 중복 표시 X"
// ============================================
router.get('/:taskId/attachments', authenticateToken, async (req, res, next) => {
  try {
    if (!(await loadTaskAndGuard(req, res))) return;
    const ctxParam = String(req.query.context || 'task');
    const where = { task_id: req._task.id };
    if (ctxParam === 'description_attach') {
      where.context = 'description_attach';
    } else if (ctxParam !== 'all') {
      // default: task/description 만 (description_attach·comment 제외 — 결과물 영역용)
      where.context = { [require('sequelize').Op.in]: ['task', 'description'] };
    }
    const allRows = await TaskAttachment.findAll({
      where,
      include: [{ model: User, as: 'uploader', attributes: ['id', 'name'] }],
      order: [['created_at', 'DESC']],
    });
    // 보는 사람 기준으로 거른다(2026-09-27 점검):
    //   · 고객 — 숨겨진(내부·개인) 댓글의 첨부는 빼다(댓글은 안 보이는데 첨부는 보였다)
    //   · 문서 첨부 — 지금 그 문서를 못 보는 사람에게는 제목째 빼다(붙인 뒤 범위가 좁혀졌을 수 있다)
    const hiddenComments = req._scope.isClient ? await clientHiddenCommentIds(req._task.id) : null;
    const postRows = allRows.filter((r) => r.post_id);
    const readablePosts = new Set();
    if (postRows.length) {
      const { Post } = require('../models');
      const { canReadPost } = require('../services/postAccess');
      const ps = await Post.findAll({ where: { id: [...new Set(postRows.map((r) => r.post_id))], business_id: req._task.business_id } });
      for (const p of ps) if (await canReadPost(req.user, p)) readablePosts.add(p.id);
    }
    const rows = allRows.filter((r) => {
      if (hiddenComments && r.comment_id && hiddenComments.has(r.comment_id)) return false;
      if (r.post_id && !readablePosts.has(r.post_id)) return false;
      return true;
    });
    const items = rows.map(r => ({
      id: r.id,
      context: r.context,
      comment_id: r.comment_id,
      original_name: r.original_name,
      file_size: r.file_size,
      mime_type: r.mime_type,
      // 문서 첨부 식별 — 화면이 파일과 다르게(문서 아이콘 + Q docs 로 이동) 그린다
      post_id: r.post_id || null,
      uploader: r.uploader ? { id: r.uploader.id, name: r.uploader.name } : null,
      download_url: `/api/tasks/attachments/${r.id}/download`,
      preview_url: !isDriveLink(r) && isRenderableImage(r.mime_type, r.original_name) ? `/api/tasks/public/attach/${r.stored_name}` : null,
      created_at: r.created_at,
    }));
    await applyMemberDisplayName(items, req._task.business_id, ['uploader']);
    return successResponse(res, items);
  } catch (err) { next(err); }
});

// ============================================
// GET /api/tasks/attachments/:id/raw — 인라인 (이미지/에디터용)
// GET /api/tasks/attachments/:id/download — 다운로드
// ============================================
async function serveAttachment(req, res, next, asDownload) {
  try {
    const att = await TaskAttachment.findByPk(req.params.id);
    if (!att) return errorResponse(res, 'attachment_not_found', 404);
    const task = await Task.findByPk(att.task_id);
    if (!task) return errorResponse(res, 'task_not_found', 404);
    const scope = await getUserScope(req.user.id, att.business_id, req.user.platform_role);
    // 업무 접근 + 고객이면 숨겨진 댓글 첨부 제외 — 그림 미리보기와 **같은 함수**(services/taskAttachmentAccess)
    const access = await attachmentAccess(req.user.id, att, task, scope);
    if (access === 'forbidden') return errorResponse(res, 'forbidden', 403);
    if (access !== 'ok') return errorResponse(res, 'attachment_not_found', 404);
    if (isDriveLink(att)) return require('../services/driveLink').serve(req, res, att);
    const body = await readAttachmentBody(att);
    if (!body.ok) return errorResponse(res, body.msg, body.code);
    if (body.redirect) return res.redirect(body.redirect);

    // ★ asDownload 가 false 면 옛 코드는 Disposition 을 **아예 안 세웠다** — 브라우저 기본은 inline 이고,
    //   그 MIME 은 업로더가 준 값이다. 지금 호출처는 전부 download 지만 술어는 한 벌이어야 한다.
    require('../services/fileServing').applyFileResponseHeaders(res, { mime_type: att.mime_type, file_name: att.original_name }, {
      inline: !asDownload,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(att.original_name)}`,
    });
    if (!asDownload) res.setHeader('Cache-Control', 'private, max-age=3600');
    return sendAttachmentBody(res, body, 'task_attachments');
  } catch (err) { next(err); }
}
// ─── GET /attachments/:id/raw — **삭제됨 (2026-08-20 보안)** ───
//   무인증 + 순차 정수 id 로 `findByPk` 후 stored_name(UUID) 공개 경로로 302 했다. 즉 **열거 가능한
//   정수 id → 추측 불가능한 토큰으로 가는 다리**라, 1,2,3… 훑는 것만으로 타 워크스페이스 업무 이미지의
//   토큰을 수확할 수 있었다(message_attachments 에서 같은 계열을 통제 데이터로 크로스테넌트 실증).
//   남겨 뒀던 유일한 이유는 "옛 본문에 이 URL 이 박제돼 있다" 였는데, **dev·운영 양쪽 DB 의 텍스트
//   컬럼 184개를 전수 스캔한 결과 0건**이었다(2026-08-20). 코드 참조도 이 정의 하나뿐이었다.
//   되살리지 말 것 — <img> 는 Authorization 헤더를 못 실으므로 인증을 붙일 수도 없다.
//   미리보기는 응답의 `preview_url`(= /api/tasks/public/attach/:stored_name)만 쓴다.
router.get('/attachments/:id/download', authenticateToken, (req, res, next) => serveAttachment(req, res, next, true));

// GET /api/tasks/attachments/:id/shortcut — 구글 문서 바로가기(.gdoc 등) 안에 든 문서 주소.
//   ★ 2026-10-25 (Irene: *"구글 문서 파일을 업무상세 파일추가에 넣었더니 … 링크로 연결해 줘야 하는데"*) —
//   파일함 파일에만 있던 문을 업무 첨부에도 낸다. 권한은 내려받기와 **같은 술어**(아래 serveAttachment 와 같은 세 줄) —
//   이 응답은 곧 그 문서로 가는 길이다. 주소는 서버가 문서 id 로 조립한다(services/googleShortcut).
router.get('/attachments/:id/shortcut', authenticateToken, async (req, res, next) => {
  try {
    const att = await TaskAttachment.findByPk(req.params.id);
    if (!att) return errorResponse(res, 'attachment_not_found', 404);
    const task = await Task.findByPk(att.task_id);
    if (!task) return errorResponse(res, 'task_not_found', 404);
    const scope = await getUserScope(req.user.id, att.business_id, req.user.platform_role);
    if (!(await canAccessTask(req.user.id, task, scope))) return errorResponse(res, 'forbidden', 403);
    if (scope.isClient && att.comment_id && (await clientHiddenCommentIds(task.id)).has(att.comment_id)) {
      return errorResponse(res, 'attachment_not_found', 404);
    }
    const parsed = await require('../services/googleShortcut').readShortcutFrom(att, att.original_name, att.file_size);
    if (!parsed) return errorResponse(res, 'not_shortcut', 400, 'not_shortcut');
    return successResponse(res, parsed);
  } catch (err) { next(err); }
});

// ============================================
// DELETE /api/tasks/attachments/:id — 첨부 삭제 (업로더 or 관리자)
// ============================================
router.delete('/attachments/:id', authenticateToken, async (req, res, next) => {
  try {
    const att = await TaskAttachment.findByPk(req.params.id);
    if (!att) return errorResponse(res, 'attachment_not_found', 404);
    const task = await Task.findByPk(att.task_id);
    if (!task) return errorResponse(res, 'task_not_found', 404);
    const scope = await getUserScope(req.user.id, att.business_id, req.user.platform_role);
    if (!(await canAccessTask(req.user.id, task, scope))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // 삭제는 업로더 본인 또는 owner — client 도 본인 업로드는 삭제 가능 (술어는 services/taskAttachmentLink 한 곳)
    if (!require('../services/taskAttachmentLink').canRemoveTaskAttachment(att, req.user.id, scope)) {
      return errorResponse(res, 'forbidden', 403);
    }

    // 원격(Drive·S3) 원본은 행을 없앤 **뒤에** 판정·삭제한다(아래 deleteRemoteIfUnused). 외부 저장이라 planq 쿼터 미차감.
    //   ★ 드라이브 «원본 연결» 은 세 번째 갈래 — 원본도 안 지우고 저장공간 숫자도 안 깎는다(붙일 때 더하지 않았다).
    const isLink = isDriveLink(att);
    const isRemote = !!require('../services/fileRefs').remoteKey(att);
    if (!isRemote && !isLink) {
      // 비용폭탄 재게이트(2026-07-03) — 자체(planq) 저장분. 같은 물리 파일을 참조하는 다른 행이
      //   없을 때만(단독 소유) 물리 삭제 + 쿼터 반환한다. files.js 의 siblings 정책과 동일.
      //   · Q File 링크 첨부(/attachments/link)는 File 행이 물리파일·쿼터를 소유 → 여기서 차감하면
      //     double-decrement. 반대로 업로드가 증가만 하고 삭제가 반환 안 하면 단조증가 → 업로드 잠금(BLOCKER).
      const { releasePlanqUpload } = require('../services/storageUsage');
      // ★ 산 참조 판정은 `services/fileRefs.countLiveRefs` 한 곳 (Fable 10차 #2·#3) — 옛 완전일치
      //   비교는 첨부(상대경로) vs File(절대경로)라 늘 0 이라 **산 Q File 의 바이트**를 지울 수 있었다.
      const soleOwner = !(await require('../services/fileRefs')
        .bytesStillNeeded(att, undefined, { excludeFileId: null, excludeTaskAttachmentId: att.id }));
      if (soleOwner) {
        // ★ 절대경로일 수 있다(link 가 File 경로를 복사) — join 하면 이어 붙어 안 지워진다.
        const abs = path.isAbsolute(att.file_path) ? att.file_path : path.join(__dirname, '..', att.file_path);
        try { if (fs.existsSync(abs)) fs.unlinkSync(abs); } catch (_) { /* ignore */ }
        await releasePlanqUpload(att.business_id, att.file_size).catch((e) => {
          console.warn('[task-attach] usage release failed', e.message);
        });
      }
    }
    await att.destroy();
    if (isLink) await require('../services/driveLink').onDetached(att, req.user.id).catch((e) => console.warn('[task-attach] 연결 행 정리 실패', e.message));   // 첨부는 이미 떼였다
    const remote = isRemote ? await require('../services/filePurge').deleteRemoteIfUnused(att) : undefined;
    // 그 첨부를 가리키던 «결과물 액션» 은 pending 으로 — «완료인데 결과물에 없는» 상태를 남기지 않는다
    await require('../services/taskActionItems').onAttachmentDeleted(att, req.user.id);
    require('../services/auditService').logAudit(req, { action: 'task_attachment.delete', targetType: 'task_attachment', targetId: att.id, businessId: task.business_id, oldValue: { task_id: task.id, name: att.original_name, storage: att.storage_provider, external_id: att.external_id || undefined, remote } }); // 감사 — 원격 원본을 지웠나(deleted)·남겼나(kept)
    return successResponse(res, { id: Number(req.params.id), deleted: true });
  } catch (err) { next(err); }
});

module.exports = router;
