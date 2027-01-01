const express = require('express');
const { appUrl: getAppUrl } = require('../utils/appUrl');
const router = express.Router();
// 공개 링크 — 워크스페이스가 지워졌으면 이 라우터의 모든 :token 주소(하위 PDF·다운로드 포함)가 닫힌다(services/shareOpenable).
router.param('token', (req, res, next, token) => {
  const M = require('../models');
  return require('../services/shareOpenable').workspaceAliveParam([[M.File, 'share_token']])(req, res, next, token);
});
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { requireInternalKey } = require('../utils/internalAuth');
const { Op } = require('sequelize');
const { v4: uuidv4 } = require('uuid');
const { File, FileFolder, User, Client, Project, Business, BusinessStorageUsage, BusinessCloudToken,
  MessageAttachment, Message, Conversation, TaskAttachment, Task, PostAttachment, Post } = require('../models');
const { sequelize } = require('../config/database');
const gdrive = require('../services/gdrive');
const planEngine = require('../services/plan');
const { decodeOriginalName, buildContentDisposition } = require('../services/filename');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { attachWorkspaceScope, fileListWhereByLevel, canAccessFileByLevel, isMemberOrAbove, getUserScope, canDownloadFile, canShareFile } = require('../middleware/access_scope');
const { successResponse, errorResponse, parsePagination, paginatedResponse } = require('../middleware/errorHandler');
// 영구 삭제는 services/filePurge.js 단일 착지점. cron(uploadCleanup)도 같은 함수를 부른다 —
//   두 벌로 두었더니 cron 이 휴지통을 영영 못 비우는 상태가 됐었다.
// ★ 상단에 둔다 — 아래쪽 const 는 TDZ 라 모듈 평가 중 참조하면 조용히 죽는다(프로젝트 전례).
const { purgeFile } = require('../services/filePurge');
const { applyMemberDisplayName, applyMemberDisplayNameOne } = require('../services/displayName');
const { perUserLimiter, perUserDaily } = require('../middleware/costGuard');
const { isDriveLink } = require('../services/fileOrigin');

// ─── #228 파일 드래그 아웃 — 5분 서명 URL ───
//
// OS 로 파일을 빼내는 유일한 웹 표준 경로는 dataTransfer 의 'DownloadURL' 인데, 브라우저가 그 URL 을
// **인증 헤더 없이** 따로 가져간다. 그래서 authenticateToken 다운로드 라우트로는 드래그가 불가능하다.
// 공유 링크(share_token)는 최소 7일 공개 + 컬럼을 덮어써 사용자의 진짜 공유 링크를 무효화하므로 부적합.
//
// 대신 **무상태 HMAC 서명 + 300초 수명** 을 쓴다. DB 쓰기 0. 서명은 파일 1개에 묶여서, URL 이 드롭
// 대상(악성 페이지·타 앱 로그)에 남아도 폭발 반경이 그 파일 하나로 닫힌다.
//
// 서명 키는 JWT_SECRET 에서 **도메인 분리 파생** 한다 — 운영 .env 에 키를 추가하지 않아 배포 시 env
// 누락 사고가 원천 차단되고, JWT 와 서명을 서로 대입할 수 없다.
const DRAG_TTL_SEC = 300;
const DRAG_SIGN_KEY = crypto.createHmac('sha256', String(process.env.JWT_SECRET || ''))
  .update('planq-file-drag-v1').digest();

// ★ 2026-09-20 — 서명에 **출처**를 넣는다(v2). 드래그가 채팅·업무 첨부까지 넓어졌는데
//   `chat-45` 의 45 와 `direct-45` 의 45 는 **다른 표의 다른 파일**이다. 출처가 서명에 없으면
//   한쪽으로 받은 서명을 다른 쪽으로 상환할 수 있고, 그건 곧 남의 파일을 꺼내는 길이다.
//   v1 문자열을 그대로 두지 않는 이유: 옛 서명이 새 경로에서 유효해지면 그 구멍이 남는다.
function dragSig(businessId, source, fileId, userId, exp) {
  return crypto.createHmac('sha256', DRAG_SIGN_KEY)
    .update(`v2.${String(source)}.${Number(businessId)}.${Number(fileId)}.${Number(userId)}.${Number(exp)}`)
    .digest('hex');
}

// ─── 영상·음성 인앱 재생 서명 URL ───
// `<video src>` 는 Authorization 헤더를 실을 수 없다. 그래서 재생만을 위한 서명 URL 을 발급한다.
// 드래그 아웃(#228)과 **같은 키 파생 방식**이되 도메인 문자열을 분리해 서로 대입되지 않게 한다.
//   · TTL 4시간 — 긴 녹화를 끝까지 재생하는 동안 Range 요청이 계속 나간다(5분이면 재생 중 끊긴다)
//   · MIME 을 video/* · audio/* 로 **하드 게이트** — HTML/SVG inline 은 XSS 벡터라 절대 못 태운다
//   · 상환 시 canDownloadFile 을 다시 통과해야 한다(발급 시점 권한을 신뢰하지 않는다)
const MEDIA_TTL_SEC = 4 * 60 * 60;
const MEDIA_SIGN_KEY = crypto.createHmac('sha256', String(process.env.JWT_SECRET || ''))
  .update('planq-file-media-v1').digest();

function mediaSig(businessId, fileId, userId, exp) {
  return crypto.createHmac('sha256', MEDIA_SIGN_KEY)
    .update(`v1.${Number(businessId)}.${Number(fileId)}.${Number(userId)}.${Number(exp)}`)
    .digest('hex');
}

/** 인앱 재생 가능한 MIME 인가 (video/audio 만) */
function isPlayableMedia(mime) {
  const m = String(mime || '').toLowerCase();
  return m.startsWith('video/') || m.startsWith('audio/');
}

// 다운로드 권한 술어 — **단일 원천**. 인증 다운로드 / 드래그 발급 / 드래그 상환 세 곳이 같은 함수를 부른다.
//   같은 판정을 여러 벌로 복제하면 반드시 갈라진다(한 곳만 고쳐진 채 남는다).
// ★ 2026-09-20 — `canDownloadFile` 은 **access_scope 로 옮겼다.** 드래그 아웃이 채팅·업무 첨부까지
//   넓어지면서 그 술어를 다른 곳에서도 불러야 했는데, 라우트 안에 있으면 복사할 수밖에 없고
//   복사하면 고객(Client) 분기가 한쪽에서 조용히 사라진다.

// s3 독립 서버 파일이면 presign(또는 public URL)로 redirect. 처리하면 true 반환 (운영 #29).
async function _s3Redirect(file, res) {
  if (file.storage_provider !== 's3' || !file.external_id) return false;
  const { WorkspaceStorageConfig } = require('../models');
  const cfg = await WorkspaceStorageConfig.findOne({ where: { business_id: file.business_id } });
  if (!cfg) { errorResponse(res, 's3_config_missing', 502); return true; }
  try {
    const url = cfg.public_base_url
      ? `${cfg.public_base_url.replace(/\/$/, '')}/${file.external_id}`
      : await require('../services/s3Storage').presignGet(cfg, file.external_id, 300);
    res.redirect(url); return true;
  } catch (e) { errorResponse(res, 's3_presign_failed', 502); return true; }
}

// N+38 — 실시간 동기화 (CLAUDE.md 운영 안정성 16번 박제).
// 파일 실시간 반영 — services/fileBroadcast.js 가 단일 원천 (다른 라우트도 같은 것을 쓴다, #378).
const { broadcastFile } = require('../services/fileBroadcast');

const uploadDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

// 플랜별 쿼터는 services/plan.js + config/plans.js 에서 관리.
// 이 파일은 plan engine 경유로만 접근.

// ============================================
// 공유 링크 (사이클 N+4 — 통합 공유 시스템 Phase 2)
// 라우트 순서 우선이므로 기존 :businessId/:id 패턴 라우트보다 위에 정의.
// :id 가 숫자가 아니면 next() 로 다음 라우트에 양보 (e.g. /by-token/...).
// ============================================
router.post('/:id/share', authenticateToken, async (req, res, next) => {
  // :id 가 숫자가 아니면 다음 라우트로 넘김 (e.g. /api/files/by-token/...)
  if (!/^\d+$/.test(String(req.params.id))) return next();
  try {
    const file = await File.findByPk(req.params.id);
    if (!file || file.deleted_at) return errorResponse(res, 'file_not_found', 404);
    const scope = await getUserScope(req.user.id, file.business_id, req.user.platform_role);
    if (!isMemberOrAbove(scope)) return errorResponse(res, 'forbidden', 403);
    // 볼 수 있는 사람만 밖으로 내보낸다 — 남의 «나만 보기»(L1) 파일에도 링크를 뽑을 수 있었다(2026-09-27 점검).
    if (!(await require('../middleware/access_scope').canShareFile(scope, req.user.id, file))) {   // 공유 문 = 원래 권한(열람 요청 승인은 읽기 전용)
      return errorResponse(res, 'forbidden', 403);
    }
    if (isDriveLink(file)) return errorResponse(res, 'drive_link_not_shareable', 400, 'drive_link_not_shareable');
    // 보안등급 — share-link 경로에는 있고 이 경로에만 없었다(대외비 파일도 공개 링크가 나갔다).
    if (require('../services/securityLevel').blocksExternalShare(file)) {
      return errorResponse(res, 'security_level_blocks_share', 403, 'security_level_blocks_share');
    }

    const { applyShareUpdate } = require('../services/share_helper');
    const r = await applyShareUpdate(file, req.body || {});
    const url = `${getAppUrl()}/public/files/${r.token}`;
    // 감사 — 외부 노출을 연다(AUDIT_GAPS 1순위). 토큰 원문은 싣지 않는다(기록이 곧 유출이 된다).
    require('../services/auditService').logAudit(req, { action: 'file.share_create', targetType: 'file', targetId: file.id, businessId: file.business_id,
      newValue: { access_locked: !!file.share_password_hash, expires_at: file.share_expires_at || null } });
    return successResponse(res, {
      share_token: r.token,
      share_url: url,
      shared_at: r.shared_at,
      share_expires_at: r.share_expires_at,
      password_set: r.password_set,
    });
  } catch (err) { next(err); }
});

router.delete('/:id/share', authenticateToken, async (req, res, next) => {
  if (!/^\d+$/.test(String(req.params.id))) return next();
  try {
    const file = await File.findByPk(req.params.id);
    if (!file || file.deleted_at) return errorResponse(res, 'file_not_found', 404);
    const scope = await getUserScope(req.user.id, file.business_id, req.user.platform_role);
    if (!isMemberOrAbove(scope)) return errorResponse(res, 'forbidden', 403);
    // 끊는 사람도 **만들 수 있는 사람과 같은 술어**(0-J) — 옛: 멤버면 남의 L1 파일 링크까지 끊었다.
    if (!(await require('../middleware/access_scope').canShareFile(scope, req.user.id, file))) {   // 공유 문 = 원래 권한(열람 요청 승인은 읽기 전용)
      return errorResponse(res, 'forbidden', 403);
    }
    await file.update({
      share_token: null,
      shared_at: null,
      share_password_hash: null,
      share_expires_at: null,
    });
    require('../services/auditService').logAudit(req, { action: 'file.share_revoke', targetType: 'file', targetId: file.id, businessId: file.business_id });
    return successResponse(res, { revoked: true });
  } catch (err) { next(err); }
});

router.get('/public/by-token/:token', async (req, res, next) => {
  try {
    // N+44 — share_expires_at WHERE 제거. 만료 토큰 410 + share_expired 통일 응답.
    const file = await require('../services/sealedAttrs').findByToken(File, 'share_token', req.params.token, {
      where: { deleted_at: null },
      include: [
        { model: User, as: 'uploader', attributes: ['id', 'name'], required: false },
        { model: Business, attributes: ['id', 'name', 'brand_name'], required: false },
      ],
      attributes: ['id', 'file_name', 'mime_type', 'file_size', 'storage_provider',
        'shared_at', 'share_expires_at', 'share_password_hash', 'business_id', 'created_at',
        'share_token', 'security_level', 'deleted_at'],
    });
    if (!file) return errorResponse(res, 'not_found', 404);
    const { verifySharePassword, checkShareExpiry } = require('../services/share_helper');
    if (checkShareExpiry(file, res)) return;
    // 열 때도 보안등급을 본다(2026-12-01 CONFIDENTIAL_TIGHTEN §6 — 존재 은닉 404)
    if (require('../services/shareOpenable').shareOpenReason('file', file)) return errorResponse(res, 'not_found', 404);
    const v = await verifySharePassword(file, req);
    if (!v.ok) return res.status(v.status).json({ success: false, message: v.error, requires_password: v.requires_password });
    const payload = {
      id: file.id,
      file_name: file.file_name,
      mime_type: file.mime_type,
      file_size: Number(file.file_size),
      storage_provider: file.storage_provider,
      uploader: file.uploader ? { id: file.uploader.id, name: file.uploader.name } : null,
      workspace: file.Business ? { id: file.Business.id, name: file.Business.brand_name || file.Business.name } : null,
      shared_at: file.shared_at,
      created_at: file.created_at,
      // ★ 미리보기가 **가능한가**를 서버가 정한다 (2026-09-03).
      //   화면이 mime 만 보고 판단하면, 바이트가 닿지 않는 경우(Drive 토큰 죽음 등)에
      //   빈 iframe/엑박이 뜨고 사용자는 무엇이 잘못됐는지 모른다.
      //   술어를 양쪽에 두면 갈라진다(memory feedback_predicate_must_match_both_sides) — 서버가 말하고 화면은 따른다.
      // 비밀번호 공유면 받기·미리보기 주소에 붙일 서명 — `<img>`·`<a>` 는 비밀번호 헤더를 못 싣는다
      //   (9-27 규칙 ③ · 2026-10-09: 주소의 `?p=` 평문 비밀번호를 폐지하면서 이 서명으로 바꿨다).
      download_qs: require('../services/share_helper').shareSubQuery(file, req.params.token, 'download'),
      preview_kind: (() => {
        const { isSafeInline } = require('../services/fileServing');
        if (!isSafeInline(require('../services/filePreview').effectiveMimeType(file.mime_type, file.file_name), file.file_name)) return null;
        const m = String(file.mime_type || '').toLowerCase();
        if (require('../services/filePreview').isRenderableImage(file.mime_type, file.file_name)) return 'image';
        if (m === 'application/pdf') return 'pdf';
        return null;
      })(),
    };
    await applyMemberDisplayNameOne(payload, file.business_id, ['uploader']);
    return successResponse(res, payload);
  } catch (err) { next(err); }
});

router.get('/public/by-token/:token/auth-check', authenticateToken, async (req, res, next) => {
  try {
    // N+44 — 410 통일
    const file = await require('../services/sealedAttrs').findByToken(File, 'share_token', req.params.token, { where: { deleted_at: null }, });
    if (!file) return errorResponse(res, 'not_found', 404);
    const { checkShareExpiry } = require('../services/share_helper');
    if (checkShareExpiry(file, res)) return;
    if (require('../services/shareOpenable').shareOpenReason('file', file)) return errorResponse(res, 'not_found', 404);   // 보안등급(§6)
    const scope = await getUserScope(req.user.id, file.business_id, req.user.platform_role);
    const canAccess = isMemberOrAbove(scope);
    return successResponse(res, {
      canAccess,
      // SPA 라우트는 복수형 `/files` — 단수 `/file` 은 라우트가 없어 대시보드로 튕겼다
      appUrl: canAccess ? require('../services/notification_link').withWorkspace(`/files?file=${file.id}`, file.business_id) : null,
    });
  } catch (err) { next(err); }
});

router.get('/public/by-token/:token/download', async (req, res, next) => {
  try {
    // N+44 — 410 통일
    const file = await require('../services/sealedAttrs').findByToken(File, 'share_token', req.params.token, { where: { deleted_at: null }, });
    if (!file) return errorResponse(res, 'not_found', 404);
    const { verifyShareSub, checkShareExpiry } = require('../services/share_helper');
    if (checkShareExpiry(file, res)) return;
    if (require('../services/shareOpenable').shareOpenReason('file', file)) return errorResponse(res, 'not_found', 404);   // 보안등급(§6)
    // 서명(`?dl=`, 메타 응답이 준다) 또는 비밀번호 헤더 — 옛 `/public/:token/download` 와 같은 문.
    if (!(await verifyShareSub(file, req, req.params.token, 'download'))) {
      return res.status(401).json({ success: false, message: 'password_required', requires_password: true });
    }
    if (await _s3Redirect(file, res)) return;
    // ★ Drive 파일을 external_url 로 **리다이렉트하지 않는다** (운영 신고 2026-09-03).
    //   PlanQ 는 Drive 에 올린 파일에 권한을 부여한 적이 없어서(gdrive 서비스 전체에 permissions.create 0건)
    //   external_url 은 **연결한 구글 계정 본인에게만** 열리는 사적 링크다.
    //   무인증 실측: /view 401 · /preview 401 · /uc?export=download → 로그인 벽.
    //   즉 공유 링크를 받은 사람은 미리보기도 다운로드도 못 했다.
    //   services/attachmentStorage.readAttachmentBody 가 이미 정본이다 —
    //   무인증 경로 3곳(public-image · message-attachments · tasks/public/attach)이 이미 그것을 쓰고,
    //   그 파일 머리말이 "Drive 링크로 리다이렉트하면 안 된다" 고 이 사고를 예언해 뒀다.
    //   같은 블록이 4곳에 복사돼 있었고 그 4곳만 안 고쳐져 있었다.
    const body = await require('../services/attachmentStorage').readAttachmentBody(file);
    if (!body.ok) return errorResponse(res, body.msg, body.code);
    if (body.redirect) return res.redirect(body.redirect);   // S3 presign — 그대로 둔다
    // ★ inline 은 **안전한 형식에만**. 업로드에 확장자·MIME 화이트리스트가 없어서
    //   `.html` 을 올려 공유하면 planq.kr origin 에서 렌더됐다 (2026-09-02 Fable 실증).
    //   판정은 services/fileServing 한 곳 — 다른 문과 갈라지지 않게.
    const inline = String(req.query.inline || '') === '1';
    const disposition = `inline; filename*=UTF-8''${encodeURIComponent(file.file_name)}`;
    // 그림이라고 적힌 것은 바이트로 확인한다(이름만 .png 인 HTML·SVG 는 내려받기)
    if (inline) await require('../services/imageInline').applyInlineHeaders(res, file, body, { disposition });
    else require('../services/fileServing').applyFileResponseHeaders(res, file, { inline, disposition });
    // 로컬·캐시본은 sendFile(Range·길이), Drive 첫 다운로드는 길이를 실은 스트림 — services/attachmentStorage 한 곳.
    return require('../services/attachmentStorage').sendAttachmentBody(res, body, 'files/by-token');
  } catch (err) { next(err); }
});

// ─── 공개 다운로드 (인증 없음) ───
// ─── Public image (이미지 썸네일/미리보기 — <img src> 호환) ───
//   인증 헤더 못 실리는 <img> 태그용. UUID stored_name + image MIME 게이트로만 노출.
//   파일이 비-이미지면 403. 워크스페이스 파일이라도 이미지 콘텐츠는 image MIME 으로 한정.
router.get('/public-image/:storedName', async (req, res, next) => {
  try {
    const stored = String(req.params.storedName || '');
    // ★ 두 종류의 토큰을 받는다 (둘 다 추측 불가능한 값이라는 전제는 동일):
    //     · 로컬 저장분 — UUID 파일명 `xxxxxxxx-....png`
    //     · Drive 저장분 — Drive 파일 ID (점이 없다). file_path 에는 로컬 경로가 아니라 이 ID 가 들어 있다.
    //   여태 `storage_provider: 'planq'` 를 하드코딩해서 **Drive 이미지는 어느 화면에서도 미리보기가 없었다**
    //   (운영 실측 33건). task 첨부(#134)는 이미 readAttachmentBody 로 같은 문제를 고쳐 뒀다 — 그 계약을 따른다.
    const looksLocal = /^[a-z0-9-]+\.[a-z0-9]+$/i.test(stored);
    const looksDriveId = /^[A-Za-z0-9_-]{10,200}$/.test(stored);
    if (!looksLocal && !looksDriveId) return errorResponse(res, 'invalid_filename', 400);

    // ★ 같은 바이트(dedup)·같은 Drive 파일에 File 행이 **여럿**이고 등급이 다를 수 있다 — 아무 행이나 집으면
    //   L1 행 대신 L3 행을 집어 개인 이미지 게이트를 통과한다(2026-09-27 점검). **가장 좁은 등급 우선**은
    //   imageViewer.findSourceFile 한 곳이다(사본 이미지 경로와 같은 함수). 파일명은 정확히 일치할 때만 인정한다
    //   — LIKE 접미사로는 `e.png` 같은 짧은 값에 아무 이미지가 걸렸다(2026-08-20).
    const file = await require('../middleware/imageViewer').findSourceFile(
      looksLocal ? { storedName: stored, liveOnly: true } : { externalId: stored, liveOnly: true });
    if (!file) return errorResponse(res, 'not_found', 404);
    // image/* 만 — HTML/JS 를 inline 으로 흘리면 XSS 가 된다 (기존 계약 유지)
    // ★ 2026-09-17 — **파일명까지 넘긴다.** 목록은 `previewUrlForFile`(파일명을 본다)이 preview_url 을
    //   주는데 여기서는 mime 만 봐서, `application/octet-stream` 으로 저장된 PNG 가 **403** 으로 막혔다.
    //   화면에는 썸네일 자리가 있고 그 자리가 깨진다 — 사용자에게는 "png인데 미리보기가 안 된다"(#418).
    //   두 술어가 갈라져 있던 것이고, 정본은 `isRenderableImage(mime, name)` 하나다.
    //   SVG 는 미리보기를 주지 않지만 본문에 이미 들어간 것은 계속 그려져야 한다 → isServableImage(같은 파일).
    const { isServableImage, effectiveMimeType } = require('../services/filePreview');
    if (!isServableImage(file.mime_type, file.file_name)) {
      return errorResponse(res, 'not_public_image', 403);
    }
    // ★ 2026-09-01 — 대외비·내부용은 **무인증 경로로 절대 내보내지 않는다.**
    //   같은 바이트에 대해 /drag 는 막고 gdriveMirror 는 미러에서 뺀다. 이 경로만 통과시키고 있었다.
    //   (운영 실측 당시 해당 파일 0건이라 깨지는 것은 없다 — 구멍을 먼저 닫아 둔다.)
    if (file.security_level && file.security_level !== 'general') {
      return errorResponse(res, 'not_found', 404);   // 존재 은닉
    }
    // 보안 Stage 2a — **개인(L1) 이미지는 올린 사람만**(docs/IMAGE_STAGE2_DECISIONS.md). 목록과 같은 술어.
    //   ★ 리사이즈 캐시(serveCachedIfPresent)보다 **먼저** — 캐시는 파일 키라 뒤에 두면 캐시본이 익명에게 나간다.
    if (!(await require('../middleware/imageViewer').isImageViewable(file, req, 'files/public-image'))) {
      res.setHeader('Cache-Control', 'no-store');
      return errorResponse(res, 'not_found', 404);   // 존재 은닉
    }

    const resize = require('../services/imageResize');
    // ★ 2026-09-20 — 캐시본이 있으면 **바이트를 가지러 가기 전에** 끝낸다.
    //   Drive 저장분은 readAttachmentBody 자체가 0.8~1.0초(운영 실측)다. 캐시가 있는데도
    //   한 번 다녀오면 그 시간이 그대로 사용자 대기가 된다.
    const cacheId = file.storage_provider === 'gdrive' && file.external_id
      ? `drive:${file.external_id}` : null;
    if (cacheId && resize.serveCachedIfPresent(req, res, effectiveMimeType(file.mime_type, file.file_name), cacheId)) return;

    // 저장소 단일 원천 — 로컬이면 로컬, Drive 면 서버가 워크스페이스 토큰으로 받아서 흘려준다.
    const body = await require('../services/attachmentStorage').readAttachmentBody(file);
    if (!body.ok) return errorResponse(res, body.msg, body.code);
    if (body.redirect) return res.redirect(body.redirect);
    // ?w= 리사이즈 — 로컬은 경로로, Drive 는 스트림으로. **둘 다 디스크 캐시를 쓴다.**
    //   여태 Drive 는 원본이 통째로 나갔다(7.9MB 스크린샷 → 8.1MB 전송).
    //   형식은 바이트로 확인한다 · SVG 는 sandbox CSP + attachment (services/imageInline → fileServing).
    return require('../services/imageInline').sendImagePreview(req, res, body, file, { cacheId, tag: 'files/public-image' });
  } catch (err) { next(err); }
});

// GET /api/files/public/:token/download
// ⚠️ 라우트 순서 중요: /:businessId/:id/download 보다 앞에 와야 path 매치 우선됨.
router.get('/public/:token/download', async (req, res, next) => {
  try {
    const file = await require('../services/sealedAttrs').findByToken(File, 'share_token', req.params.token, { where: { deleted_at: null }, });
    if (!file) return errorResponse(res, 'invalid_token', 404);
    if (file.share_expires_at && new Date(file.share_expires_at) < new Date()) {
      return errorResponse(res, 'link_expired', 410);
    }
    if (require('../services/shareOpenable').shareOpenReason('file', file)) return errorResponse(res, 'invalid_token', 404);   // 보안등급(§6)
    // 비밀번호 — by-token 경로와 **같은 토큰**이다. 이 옛 주소만 비밀번호를 안 봐서 우회로가 됐다.
    if (!(await require('../services/share_helper').verifyShareSub(file, req, req.params.token, 'download'))) {
      return res.status(401).json({ success: false, message: 'password_required', requires_password: true });
    }
    if (await _s3Redirect(file, res)) return;
    // Drive 는 리다이렉트하지 않는다 — 수신자에게 401 이다 (by-token 경로와 같은 이유·같은 함수).
    const body2 = await require('../services/attachmentStorage').readAttachmentBody(file);
    if (!body2.ok) return errorResponse(res, body2.msg, body2.code);
    if (body2.redirect) return res.redirect(body2.redirect);
    res.setHeader('Content-Disposition', buildContentDisposition(file.file_name));
    if (file.mime_type) res.setHeader('Content-Type', file.mime_type);
    return require('../services/attachmentStorage').sendAttachmentBody(res, body2, 'files/public-download');   // 로컬·캐시본 sendFile / Drive 는 길이 실은 스트림
  } catch (err) { next(err); }
});

// GET /api/files/drag/:businessId/:id?u=&exp=&sig=   (#228 드래그 아웃 상환 — **무인증 공개**)
// ⚠️ 라우트 순서: 첫 세그먼트가 리터럴 'drag' 라 /:businessId/:id/download 와 충돌하지 않지만,
//    공개 라우트는 이 블록에 모아 둔다 (인증 라우트 사이에 흩어지면 다음 사람이 못 본다).
//
// 서명만으로 통과시키지 않는다 — **상환 시점에 권한을 다시 본다**. 발급 후 5분 안에 권한이 회수되거나
// 파일이 삭제되면 그 즉시 막힌다(fail-closed). 서명은 "누가 요청했는지" 만 증명한다.
router.get('/drag/:businessId/:id', perUserLimiter('file-drag-redeem', { windowMs: 60 * 1000, max: 60 }), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const parsed = require('../services/dragTarget').parseDragId(req.params.id);
    const userId = Number(req.query.u);
    const exp = Number(req.query.exp);
    const sig = String(req.query.sig || '');
    // 형식 가드 — timingSafeEqual 은 길이가 다르면 throw 한다(500 크래시 경로).
    if (!/^[a-f0-9]{64}$/.test(sig)) return errorResponse(res, 'invalid_signature', 403);
    if (!parsed || !Number.isInteger(businessId) || !Number.isInteger(userId) || !Number.isInteger(exp)) {
      return errorResponse(res, 'invalid_signature', 403);
    }
    // ★ 서명은 **출처까지** 포함한다 — chat 로 받은 서명을 direct 로 상환할 수 없다.
    const expected = dragSig(businessId, parsed.source, parsed.id, userId, exp);
    if (!crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'))) {
      return errorResponse(res, 'invalid_signature', 403);
    }
    if (exp * 1000 < Date.now()) return errorResponse(res, 'link_expired', 410);

    // users 에 is_active 같은 컬럼은 없다 — 계정 상태는 status ENUM('active','suspended','deleted').
    const user = await User.findByPk(userId);
    if (!user || user.status !== 'active') return errorResponse(res, 'forbidden', 403);
    // ★ **상환 시점에 권한을 다시 본다.** 발급 시점 권한을 신뢰하지 않는다 — 5분 사이에 바뀐다
    //   (대화방에서 빠졌다 · 업무 담당이 바뀌었다 · 파일 등급이 올라갔다).
    const t = await require('../services/dragTarget').resolveDragTarget({
      businessId, raw: req.params.id, userId, platformRole: user.platform_role,
    });
    if (t.error) return errorResponse(res, t.error, t.code === 400 ? 400 : t.code, t.error);

    if (!t.file_path || !fs.existsSync(t.file_path)) return errorResponse(res, 'physical_file_missing', 410);
    // 무인증 URL 이므로 inline 렌더는 절대 허용하지 않는다 (HTML/SVG inline = XSS 벡터).
    res.setHeader('Content-Disposition', buildContentDisposition(t.file_name));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (t.mime_type) res.setHeader('Content-Type', t.mime_type);
    return res.sendFile(path.resolve(t.file_path));
  } catch (err) { next(err); }
});

// ─── 영상·음성 재생 (서명 URL 상환 — **무인증 공개**, MIME 하드 게이트) ───
// GET /api/files/media/:businessId/:id?u=&exp=&sig=
// res.sendFile 이 Range 를 처리한다(Accept-Ranges: bytes) → 탐색·부분 재생이 그대로 된다.
router.get('/media/:businessId/:id',
  perUserLimiter('file-media', { windowMs: 60 * 1000, max: 600 }), async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const fileId = Number(req.params.id);
      const userId = Number(req.query.u);
      const exp = Number(req.query.exp);
      const sig = String(req.query.sig || '');
      // 형식 가드 — timingSafeEqual 은 길이가 다르면 throw 한다(500 크래시 경로).
      if (!/^[a-f0-9]{64}$/.test(sig)) return errorResponse(res, 'invalid_signature', 403);
      if (!Number.isInteger(businessId) || !Number.isInteger(fileId) || !Number.isInteger(userId) || !Number.isInteger(exp)) {
        return errorResponse(res, 'invalid_signature', 403);
      }
      const expected = mediaSig(businessId, fileId, userId, exp);
      if (!crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'))) {
        return errorResponse(res, 'invalid_signature', 403);
      }
      if (exp * 1000 < Date.now()) return errorResponse(res, 'link_expired', 410);

      const file = await File.findOne({
        where: { id: fileId, business_id: businessId, deleted_at: null, storage_provider: 'planq' },
      });
      if (!file) return errorResponse(res, 'file_not_found', 404);
      // ★ MIME 게이트 — 서명이 유효해도 영상·음성이 아니면 절대 inline 으로 흘리지 않는다.
      if (!isPlayableMedia(file.mime_type)) return errorResponse(res, 'not_playable_media', 403);
      // 외부 노출 게이트 — 드래그 아웃과 **같은 술어**. 무인증 URL 을 발급하는 경로는 규칙이 하나여야
      //   한다(둘로 갈라두면 한쪽만 고쳐진 채 남는다). 기밀·내부 등급 영상은 미리보기 대신 다운로드로.
      if (file.security_level && file.security_level !== 'general') {
        return errorResponse(res, 'security_level_blocks_media', 403, 'security_level_blocks_media');
      }
      const user = await User.findByPk(userId);
      if (!user || user.status !== 'active') return errorResponse(res, 'forbidden', 403);
      const scope = await getUserScope(userId, businessId, user.platform_role);
      if (!(await canDownloadFile(scope, userId, file))) return errorResponse(res, 'forbidden', 403);

      if (!fs.existsSync(file.file_path)) return errorResponse(res, 'physical_file_missing', 410);
      // 서명이 유효하고 video/audio 게이트도 통과했지만, 헤더 규칙은 다른 문과 **같은 함수**로.
      require('../services/fileServing').applyFileResponseHeaders(res, file, { inline: true });
      res.setHeader('Cache-Control', 'private, max-age=3600');
      return res.sendFile(path.resolve(file.file_path));
    } catch (err) { next(err); }
  });

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(uploadDir, String(req.params.businessId), new Date().toISOString().slice(0, 7));
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  }
});

// Drive 연동 시 영상 업로드 위해 5GB. 자체 스토리지/플랜 한도 검증은 라우트 핸들러에서.
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 * 1024 }
});

// ─── 헬퍼 ───

async function getOrCreateUsage(businessId, transaction) {
  const [usage] = await BusinessStorageUsage.findOrCreate({
    where: { business_id: businessId },
    defaults: { business_id: businessId, bytes_used: 0, file_count: 0, storage_provider: 'planq' },
    transaction
  });
  return usage;
}

async function getPlanQuota(businessId) {
  return await planEngine.getLimit(businessId, 'storage_bytes');
}

// 해시는 utils/fileHash 단일 원천 (posts editor-image · gdrive 인제스트와 같은 규칙).
const { sha256OfFile } = require('../utils/fileHash');

async function verifyProjectOwnership(projectId, businessId) {
  if (!projectId) return true;
  const project = await Project.findOne({ where: { id: projectId, business_id: businessId } });
  return !!project;
}

async function verifyFolderOwnership(folderId, businessId, projectId) {
  if (!folderId) return true;
  const folder = await FileFolder.findOne({
    where: { id: folderId, business_id: businessId, ...(projectId ? { project_id: projectId } : {}) }
  });
  return !!folder;
}

// ─── List ───

router.get('/:businessId', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    // 사이클 N+9: 옵션 A — visibility 단계별 (L1 본인만 / L2 프로젝트 멤버 / L3 워크스페이스)
    const baseWhere = fileListWhereByLevel(req.scope);
    const where = { ...baseWhere, deleted_at: null };
    if (req.query.client_id) where.client_id = req.query.client_id;
    if (req.query.project_id) where.project_id = req.query.project_id;
    if (req.query.folder_id) where.folder_id = req.query.folder_id;
    if (req.query.folder_id === 'null') where.folder_id = null;
    // 사이클 N+58 — ?ids=1,2,3 batch meta fetch (ChatPanel chip meta 등)
    // visibility WHERE 그대로 적용 — 접근 권한 없는 id 는 자동 필터.
    if (req.query.ids) {
      const idsArr = String(req.query.ids).split(',').map(Number).filter(n => Number.isFinite(n) && n > 0).slice(0, 100);
      if (idsArr.length > 0) where.id = idsArr;
    }
    // ★ 메일 첨부 보관분은 **목록**에 넣지 않는다 (2026-09-20 Irene 결정 — services/mailAttachmentFiles).
    //   `?ids=` 로 **콕 집어 물은 것**은 그대로 준다 — 채팅 칩·미리보기가 그 id 로 메타를 읽는데
    //   여기서 빼면 이미 붙어 있는 첨부가 화면에서 «없는 파일» 이 된다(고친 것보다 큰 고장이다).
    if (!req.query.ids) {
      // ★ 2026-09-20 — Q file 목록(all-files)은 메일 첨부를 **«메일» 칸으로 분류**하도록 바뀌었지만,
      //   이 라우트는 첨부 고르기·연결 같은 **고르는 화면**이 쓴다. 거기엔 출처 칸이 없어서
      //   섞으면 수백~수천 건이 그대로 쏟아진다(dev biz5 실측 2,660건). 여기서는 계속 뺀다.
      //   두 곳이 다른 것은 **의도**다 — 보이는 목록과 고르는 목록은 다른 화면이다.
      const excl = await require('../services/mailAttachmentFiles').excludeMailAttachmentsWhere(req.params.businessId);
      if (excl) where[Op.and] = [...(where[Op.and] || []), excl];
      where.storage_provider = { [Op.ne]: 'gdrive_link' };   // 원본 연결은 다른 자리로 따라가지 않으므로 고르는 목록에도 없다
    }

    // 사이클 N+50 — pagination. include 가 1:1 (uploader/client) 라 distinct 안전.
    // files 는 누적 빠름 — default 500 / max 1000. frontend 가 ?page= 점진 opt-in
    const { limit, page, offset } = parsePagination(req, { defaultLimit: 500, maxLimit: 1000 });
    const { rows, count } = await File.findAndCountAll({
      where,
      include: [
        { model: User, as: 'uploader', attributes: ['id', 'name'] },
        { model: Client, attributes: ['id', 'display_name'] }
      ],
      order: [['created_at', 'DESC']],
      limit, offset,
      distinct: true,
    });
    const items = rows.map(r => r.toJSON());
    await applyMemberDisplayName(items, req.params.businessId, ['uploader']);
    return paginatedResponse(res, items.map((i) => require('../services/driveLink').forViewer(i, req.scope.isClient)), count, { limit, page, offset });
  } catch (error) {
    next(error);
  }
});

// ─── Storage status (쿼터) ───

router.get('/:businessId/storage', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const usage = await getOrCreateUsage(req.params.businessId);
    const { plan } = await planEngine.getBusinessPlan(req.params.businessId);
    const quota = plan.limits.storage_bytes;

    // ★ 2026-09-14 — **업로드 한도의 정본을 여기서 내려준다** (Irene: *"구글드라이브로 들어가는
    //   건데 용량 크든 말든 왜 제한하는 건지, 설정 있는지 알려줘"*).
    //   화면(`services/files.ts`)이 `50MB` 를 **하드코딩**하고 있었다. 그 값은
    //   ①basic 플랜에서만 우연히 맞고(free 5 · starter 20 · pro 100 · enterprise 200MB)
    //   ②Drive 로 라우팅되는 업로드에는 **아예 해당되지 않는다**(서버는 5GB 까지 받는다).
    //   그래서 Drive 가 연결된 워크스페이스에서 60MB 파일을 프로젝트에 올리면, 서버는 받았을 것을
    //   화면이 먼저 "Drive 연결이 필요합니다" 로 막았다 — **이미 연결돼 있는데.**
    //   숫자를 두 벌 두지 않는다. 한도를 아는 쪽이 말한다.
    const cloudToken = await BusinessCloudToken.findOne({
      where: { business_id: req.params.businessId, provider: 'gdrive' },
      attributes: ['id', 'root_folder_id'],
    });
    let externalProvider = (cloudToken && cloudToken.root_folder_id) ? 'gdrive' : null;
    if (!externalProvider) {
      // S3 독립 서버도 자체 스토리지 한도를 우회한다 — 업로드 라우트의 `useS3` 와 같은 술어.
      const biz = await Business.findByPk(req.params.businessId, { attributes: ['default_storage_provider'] });
      if (biz && biz.default_storage_provider === 's3') {
        const { WorkspaceStorageConfig } = require('../models');
        const c = await WorkspaceStorageConfig.findOne({ where: { business_id: req.params.businessId } });
        if (c && c.is_active && c.verified_at) externalProvider = 's3';
      }
    }

    successResponse(res, {
      provider: usage.storage_provider,
      bytes_used: Number(usage.bytes_used),
      bytes_quota: quota === Infinity ? null : quota,
      file_count: usage.file_count,
      plan: plan.code,
      upload: {
        // 자체 스토리지로 받을 수 있는 1개 파일 최대 — 플랜 값 그대로
        self_max_bytes: plan.limits.file_size_max_bytes,
        // 외부(Drive·S3)로 흘릴 때의 단일 상한 — services/plan.js `upload_file` 의 externalCap 과 같은 값
        external_max_bytes: 5 * 1024 * 1024 * 1024,
        // 외부로 흘릴 준비가 됐는가. ★ 실제로 타려면 **프로젝트 또는 대화 맥락**도 있어야 한다
        //   (업로드 라우트의 `useGdrive = 토큰 && root_folder_id && (projectId || conversationId)`).
        //   그 맥락은 화면이 안다 — 그래서 두 값을 나눠 준다.
        external_ready: !!externalProvider,
        external_provider: externalProvider,
        external_needs_context: true,
        // ★ 2026-09-21 (#417 "용량 큰게 안올라가는 것 같은데. 안되면 안내라도 해야 해. 뭐가 문제인지 기준을 찾아")
        //   요청이 우리 코드에 닿기 **전에** nginx 가 막는 상한. 플랜·Drive 한도보다 작으면 이게 진짜 한도다.
        //   화면은 이 값을 몰라 413(HTML) 을 받고 숫자 없는 "최대 크기를 넘었습니다" 만 보였다.
        //   실측(2026-09-21, Content-Length 탐침): 운영 1.5GB 통과 · 2.2GB 413 / dev 40MB 통과 · 60MB 413.
        //   nginx 설정을 바꾸면 UPLOAD_PROXY_MAX_BYTES 로 맞춘다(설정 파일은 앱이 읽을 수 없다).
        proxy_max_bytes: Number(process.env.UPLOAD_PROXY_MAX_BYTES)
          || (process.env.NODE_ENV === 'production' ? 2 * 1024 * 1024 * 1024 : 50 * 1024 * 1024),
      },
    });
  } catch (error) {
    next(error);
  }
});

// ─── Upload (쿼터 + SHA-256 dedup) ───

// 업로드 rate-limit — 옛 app.use('/api/files', 10/분·IP) 를 여기로 이관 (#228).
//   서브트리 마운트는 조회·다운로드까지 같이 막았고 IP 버킷이라 NAT 을 한 통에 담았다.
//   실비용(디스크) 가드는 이 핸들러 안의 플랜 스토리지 쿼터 검사가 계속 담당한다 —
//   리미터는 해머링 방지 역할만 한다.
//
// ★ 2026-09-24 — **30/분은 «드롭존 다중 파일 일괄 업로드를 통과시키는 값» 이 아니었다.**
//   `upload.single` 이라 **1파일 = 1요청**이고 화면(useUploadQueue)은 **순차로** 보낸다.
//   그래서 분당 상한이 곧 **한 번에 끌어다 놓을 수 있는 파일 수의 상한**이다.
//   운영 실측(2026-09-24 04:27) — 메뉴 사진 48장을 한 번에 올렸더니 23초 만에 **정확히 30장**이
//   올라가고 나머지 18장이 전부 「요청이 너무 잦습니다」로 떨어졌다. 사용자에게는 무엇이 빠졌는지도
//   안 보인다(Irene: *"올리다가 오류가 나서 뭐가 안올라갔는지 모르겠어"*).
//   사진 폴더 한 개가 수백 장인 것은 평범하다 → 300/분.
//   ★ 그래도 상한은 상한이다. 화면이 429 를 **실패가 아니라 대기**로 읽고 자동 재시도한다
//     (`UploadQueue.tsx`) — 상한을 올려도 그 안전망이 있어야 배치가 조용히 잘리지 않는다.
router.post('/:businessId', authenticateToken, ...perUserDaily('file-upload', { perMin: 300, perDay: 5000 }),
  checkBusinessAccess, upload.single('file'), async (req, res, next) => {
  let tempPath = req.file && req.file.path;
  try {
    if (!req.file) return errorResponse(res, 'No file uploaded', 400);
    if (req.businessRole === 'client') {
      if (tempPath) try { fs.unlinkSync(tempPath); } catch { /* */ }
      return errorResponse(res, 'Clients cannot upload files to the workspace library. Use chat attachments instead.', 403);
    }

    const businessId = Number(req.params.businessId);
    const folderId = req.body.folder_id ? Number(req.body.folder_id) : null;
    // ★ 2026-09-29 (결정 5-a) — **프로젝트 폴더에 올린 파일은 그 프로젝트의 파일이다.**
    //   Q file(워크스페이스 모드)의 좌측 트리에서 프로젝트 밑 폴더를 골라 올리면 화면은 folder_id 만 보낸다.
    //   그러면 project_id=null·L1(개인)로 저장돼 **프로젝트 > 파일 탭에는 폴더만 있고 파일이 안 보였다**
    //   (올린 사람만 Q file 에서 본다). 같은 폴더에 프로젝트 탭에서 올리면 L2 프로젝트 파일이 되는데,
    //   들어온 문에 따라 같은 폴더의 파일이 둘로 갈렸다. 폴더가 곧 소속이다 — 폴더의 프로젝트를 쓴다.
    //   가시성은 L1 → L2(프로젝트 멤버)로 넓어진다. 프로젝트 탭에서 올린 것과 **같은 결과**라서
    //   새 권한이 생기는 것은 아니다(그 문도 워크스페이스 멤버면 누구나 연다 — verifyProjectOwnership 는 소속만 본다).
    //   ★ 본문 인라인 이미지(inline=1|private)는 폴더를 보내지 않으므로 이 분기를 타지 않는다.
    let projectId = req.body.project_id ? Number(req.body.project_id) : null;
    if (!projectId && folderId) {
      const f = await FileFolder.findOne({ where: { id: folderId, business_id: businessId }, attributes: ['id', 'project_id'] });
      if (f && f.project_id) projectId = Number(f.project_id);
    }
    // ★ 운영 #378 후속 — **본문에 넣은 이미지는 그 글과 같은 노출 범위**여야 한다.
    //   일반 파일 업로드의 기본값은 개인(L1)이 맞지만, 에디터 본문 인라인은 다르다:
    //   글은 팀에 보이는데 그 안의 그림만 개인이면, 남들에게는 **글은 보이고 그림만 깨진다.**
    //   Q docs(`/api/posts/editor-image`)는 이미 `projectId ? 'L2' : 'L3'` 로 정해 뒀고
    //   (그 파일 주석: "옛 L1 정책은 자기 본문 이미지를 Q File 에서 못 찾는 회귀 유발 → 폐기"),
    //   Q info·Q Task·Q Mail 의 RichEditor 만 이 라우트를 써서 L1 로 갈라져 있었다.
    //   지금은 서빙 라우트가 등급을 안 봐서 **우연히** 보이는 상태다 — 게이트가 붙으면 그날 깨진다.
    //   Irene 확인(2026-09-01): "Q docs 에 맞추기".
    //   ★ 한 곳에서 정하고 아래 저장 분기(로컬·gdrive·s3)가 모두 이 값을 쓴다. 식을 베껴 두면 갈라진다.
    //   ★ `inline=private` — 글 자체가 본인만 보는 자리(개인메일)에서는 그림도 개인이다.
    //     이걸 구분하지 않으면 **메일은 안 보이는데 그 안의 그림만 Q File 목록에서 팀에게 샌다**
    //     (Irene 2026-09-01: "개인메일은 개인만 보는 거지?" — 실제로 새는 구조였다).
    //     프로젝트 소속이어도 private 이면 개인이 이긴다 — 좁은 쪽으로 결정한다.
    const inlineMode = String(req.body.inline || '');
    const isInline = inlineMode === '1' || inlineMode === 'private';
    //   ★ 2026-10-02 (#411) — **일정 미팅자료로 올린 파일**도 같은 규칙이다(`attach_for=event`).
    //     «미리 참석자들이 보게» 붙이는 것인데 L1 로 올리면 올린 사람만 열 수 있다(업무 첨부 #444 와 같은 모양).
    //     고객 참석자는 종전대로 프로젝트 파일(L2)일 때만 연다(canDownloadFile) — 넓히지 않는다.
    const sharedAttach = isInline || String(req.body.attach_for || '') === 'event';
    const uploadLevel = inlineMode === 'private' ? 'L1'
      : (projectId ? 'L2' : (sharedAttach ? 'L3' : 'L1'));
    // 채팅/대화에서 올라온 첨부 — project_id 없어도 Drive 의 "Conversations" 폴더로 라우팅 가능
    const conversationId = req.body.conversation_id ? Number(req.body.conversation_id) : null;

    // 고객 축 — **한 곳에서 검증하고 아래 저장 분기(로컬·gdrive·s3)가 모두 이 값을 쓴다.**
    //   여태 네 분기가 `req.body.client_id` 를 각자 **검증 없이** 저장했다. 남의 워크스페이스
    //   고객 id 가 들어오면 그 파일은 조회(business_id + client_id)에 영영 안 걸리는 유령이 된다.
    //   프로젝트·폴더 소유권을 여기서 보는 것과 같은 이유·같은 자리다.
    const clientIdRaw = req.body.client_id;
    let clientId = null;
    if (clientIdRaw !== undefined && clientIdRaw !== null && clientIdRaw !== '') {
      const cid = Number(clientIdRaw);
      const { Client } = require('../models');
      const okClient = Number.isInteger(cid) && cid > 0
        && await Client.findOne({ where: { id: cid, business_id: businessId }, attributes: ['id'] });
      if (!okClient) {
        if (tempPath) try { fs.unlinkSync(tempPath); } catch { /* */ }
        return errorResponse(res, 'invalid_client', 400, 'invalid_client');
      }
      clientId = cid;
    }

    // 소유권 검증
    if (projectId && !(await verifyProjectOwnership(projectId, businessId))) {
      fs.unlinkSync(tempPath);
      return errorResponse(res, 'Invalid project_id', 400);
    }
    if (folderId && !(await verifyFolderOwnership(folderId, businessId, projectId))) {
      fs.unlinkSync(tempPath);
      return errorResponse(res, 'Invalid folder_id', 400);
    }

    // 외부 클라우드 연동 확인 → 있으면 Google Drive 로 업로드 (자체 쿼터/사이즈 한도 모두 skip)
    // 채팅 첨부 (conversationId) 도 Drive 로 라우팅 — 영상 같은 큰 파일이 자체 스토리지 쿼터를 잠식하지 않도록.
    const cloudToken = await BusinessCloudToken.findOne({
      where: { business_id: businessId, provider: 'gdrive' }
    });
    const useGdrive = !!cloudToken && !!cloudToken.root_folder_id && (projectId || conversationId);

    // S3 독립 서버 (운영 #29) — gdrive 미사용 + 워크스페이스 default 가 s3 + 검증된 설정.
    let s3cfg = null;
    if (!useGdrive) {
      const biz = await Business.findByPk(businessId, { attributes: ['default_storage_provider'] });
      if (biz && biz.default_storage_provider === 's3') {
        const { WorkspaceStorageConfig } = require('../models');
        const c = await WorkspaceStorageConfig.findOne({ where: { business_id: businessId } });
        if (c && c.is_active && c.verified_at) s3cfg = c; // 미검증이면 자체 스토리지로 폴백
      }
    }
    const useS3 = !!s3cfg;

    // plan engine 통합 체크 — 파일 크기 + 스토리지 쿼터 (외부 사용 시 쿼터 skip)
    // race condition 방지: 실제 usage 증가 트랜잭션은 아래에서 SELECT FOR UPDATE 로 원자화.
    // 여기서의 체크는 1차 early return (UX 개선). 최종 게이트는 트랜잭션 내 재검증.
    const canUpload = await planEngine.can(businessId, 'upload_file', {
      size: req.file.size,
      external: useGdrive || useS3,
    });
    if (!canUpload.ok) {
      fs.unlinkSync(tempPath);
      return res.status(canUpload.reason === 'file_size_exceeded' || canUpload.reason === 'storage_quota_exceeded' ? 413 : 403)
        .json(planEngine.buildQuotaError(canUpload, businessId));
    }

    // === S3 독립 서버 경로 (운영 #29) ===
    if (useS3) {
      try {
        const s3svc = require('../services/s3Storage');
        const ext = require('path').extname(req.file.originalname) || '';
        const key = s3svc.buildKey(s3cfg, businessId, ext);
        const buffer = fs.readFileSync(tempPath);
        await s3svc.putObject(s3cfg, key, buffer, req.file.mimetype);
        const file = await File.create({
          business_id: businessId,
          project_id: projectId,
          folder_id: folderId,
          client_id: clientId,
          uploader_id: req.user.id,
          file_name: decodeOriginalName(req.file.originalname),
          file_path: key,
          file_size: req.file.size,
          mime_type: req.file.mimetype,
          description: req.body.description || null,
          storage_provider: 's3',
          external_id: key,
          external_url: null,  // private 버킷 — 다운로드 시 presign
          visibility: uploadLevel,
          vlevel: uploadLevel,   // ★ 권위 컬럼 동시 기록 (미기록 시 default L3 노출)
        });
        fs.unlinkSync(tempPath);
        tempPath = null;
        broadcastFile(req, file, 'file:new');
        return successResponse(res, file, 'File uploaded to S3', 201);
      } catch (e) {
        console.error('[files] s3 upload failed:', e.message);
        if (tempPath && fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
        return errorResponse(res, 'S3 업로드 실패: ' + e.message, 502);
      }
    }

    // === Drive 경로 ===
    if (useGdrive) {
      try {
        const drive = await gdrive.getDriveClient(cloudToken);
        // ★ 루트 폴더를 **먼저 보장한다.** 저장된 id 가 낡으면(폴더를 옮기거나 다시 만들면 흔하다)
        //   그 아래 모든 호출이 404 로 죽고 화면에는 "연동이 끊겼다" 로 보인다 — 2026-09-07 실사례.
        // ★ 생성 키와 **같은 이름**을 넘긴다 — 연결 시 폴더는 `biz.name` 으로 만들어진다
        //   (routes/cloud_oauth.js). brand_name 을 쓰면 다른 폴더를 가리켜 남의 것을 채갈 수 있다
        //   (Fable 사후 감사 2026-09-07 실측).
        const biz = await Business.findByPk(businessId, { attributes: ['name'] });
        await gdrive.ensureRootFolder(drive, cloudToken, biz && biz.name);
        // 부모 폴더 결정 — 프로젝트면 프로젝트 폴더, 채팅이면 "Conversations" 공통 폴더
        //
        // ★ 2026-09-07 — 여기에 **PlanQ 폴더를 반영하지 않는 결함**이 있었다.
        //   Irene: "구글드라이브에 프로젝트별로 저장되어 있던데? 내가 폴더를 만들면 그건 무슨 기준인데?
        //           프로젝트 폴더랑 어떻게 처리되는 건데?"
        //   기준이 **두 개** 였다: 올릴 때는 프로젝트가, 나중에 옮길 때는 PlanQ 폴더가 자리를 정했다.
        //   그래서 같은 프로젝트 파일이 `프로젝트A/파일` 에도, `Workspace Files/내폴더/파일` 에도 갈렸다.
        //   → 이제 **PlanQ 에서 보는 트리가 곧 Drive 트리**다: `프로젝트A/내폴더/파일`.
        //   폴더 사슬 생성은 이동 경로가 쓰던 `ensureFolderChainOnDrive` 를 **그대로** 쓴다 —
        //   같은 값을 두 공식으로 만들면 다시 갈라진다.
        const parentFolderId = await require('../services/gdriveMirror')
          .resolveDriveParent(drive, cloudToken, { projectId, folderId, conversationId });
        // 파일 업로드 (stream)
        const driveFile = await gdrive.uploadFile(drive, {
          name: decodeOriginalName(req.file.originalname),
          mimeType: req.file.mimetype,
          body: fs.createReadStream(tempPath),
          parentId: parentFolderId
        });
        // DB 에 메타 저장
        const file = await File.create({
          business_id: businessId,
          project_id: projectId,
          folder_id: folderId,
          client_id: clientId,
          uploader_id: req.user.id,
          file_name: decodeOriginalName(req.file.originalname),
          file_path: driveFile.id,  // gdrive 는 file_path 필드를 external_id 로 활용
          file_size: Number(driveFile.size || req.file.size),
          mime_type: req.file.mimetype,
          description: req.body.description || null,
          storage_provider: 'gdrive',
          external_id: driveFile.id,
          external_url: driveFile.webViewLink,
          visibility: uploadLevel,  // VISIBILITY_VOCABULARY.md §2 — 프로젝트=팀 / 미연결=개인 default
          // ★ vlevel 이 권위 컬럼 — 같이 안 쓰면 모델 default 'L3' 로 저장돼 개인 파일이 전 멤버에게 노출된다
          vlevel: uploadLevel,
        });
        // 로컬 임시 파일 — 지우지 않고 Drive 캐시본으로 옮긴다(2026-10-22). 올리자마자 미리보기를 열 때
        //   Drive 를 다녀오지 않는다. 크기가 Drive 가 말한 것과 다르면 옮기지 않고 지운다.
        require('../services/driveCache').seedFromFile(businessId, driveFile.id, tempPath, file.file_size);
        tempPath = null;
        broadcastFile(req, file, 'file:new');
        gdrive.clearTokenError(cloudToken);
        return successResponse(res, file, 'File uploaded to Drive', 201);
      } catch (e) {
        console.error('[files] gdrive upload failed:', e.message);
        gdrive.recordTokenError(cloudToken, e);
        if (tempPath && fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
        return errorResponse(res, 'Google Drive upload failed: ' + e.message, 502);
      }
    }

    // === 자체 스토리지 경로 ===
    // SHA-256 dedup (트랜잭션 외부에서 해시 계산만)
    const hash = await sha256OfFile(tempPath);

    const t = await sequelize.transaction();
    try {
      // race condition 방지: usage 행 FOR UPDATE lock 으로 직렬화
      await BusinessStorageUsage.findOrCreate({
        where: { business_id: businessId },
        defaults: { business_id: businessId, bytes_used: 0, file_count: 0, storage_provider: 'planq' },
        transaction: t
      });
      const usage = await BusinessStorageUsage.findOne({
        where: { business_id: businessId },
        lock: t.LOCK.UPDATE,
        transaction: t
      });

      // 트랜잭션 내 재검증 — 플랜 쿼터 (early check 이후에도 다른 동시 요청 고려)
      const limit = await planEngine.getLimit(businessId, 'storage_bytes');
      if (limit !== Infinity && Number(usage.bytes_used) + req.file.size > limit) {
        await t.rollback();
        fs.unlinkSync(tempPath);
        return res.status(413).json(planEngine.buildQuotaError(
          { reason: 'storage_quota_exceeded', limit, current: Number(usage.bytes_used) },
          businessId
        ));
      }

      const existing = await File.findOne({
        where: { business_id: businessId, content_hash: hash, deleted_at: null },
        transaction: t
      });

      let file;
      if (existing) {
        // dedup hit — 물리 파일 제거 + 참조 증가
        fs.unlinkSync(tempPath);
        tempPath = null;
        await existing.increment('ref_count', { transaction: t });
        // 같은 파일을 다른 프로젝트/폴더에 올리는 경우 — 별도 레코드로 추가 (같은 file_path 공유)
        if (existing.project_id !== projectId || existing.folder_id !== folderId) {
          file = await File.create({
            business_id: businessId,
            project_id: projectId,
            folder_id: folderId,
            client_id: clientId,
            uploader_id: req.user.id,
            file_name: decodeOriginalName(req.file.originalname),
            file_path: existing.file_path,
            file_size: existing.file_size,
            mime_type: existing.mime_type,
            description: req.body.description || null,
            storage_provider: 'planq',
            content_hash: hash,
            ref_count: 1,
            visibility: uploadLevel,
            vlevel: uploadLevel,   // ★ 권위 컬럼 동시 기록 (미기록 시 default L3 노출)
          }, { transaction: t });
        } else {
          file = existing;
        }
      } else {
        file = await File.create({
          business_id: businessId,
          project_id: projectId,
          folder_id: folderId,
          client_id: clientId,
          uploader_id: req.user.id,
          file_name: decodeOriginalName(req.file.originalname),
          file_path: req.file.path,
          file_size: req.file.size,
          mime_type: req.file.mimetype,
          description: req.body.description || null,
          storage_provider: 'planq',
          content_hash: hash,
          ref_count: 1,
          visibility: uploadLevel,
          vlevel: uploadLevel,   // ★ 권위 컬럼 동시 기록 (미기록 시 default L3 노출)
        }, { transaction: t });
        // 쿼터 업데이트 (dedup 히트면 증가 없음)
        usage.bytes_used = Number(usage.bytes_used) + req.file.size;
        usage.file_count += 1;
        await usage.save({ transaction: t });
      }
      await t.commit();
      planEngine.invalidateBusinessCache(businessId);
      tempPath = null;
      // 응답: 이미지면 RichEditor 호환 preview_url 같이 노출 (TipTap 이미지 인라인 삽입용).
      const isImage = file.mime_type && file.mime_type.startsWith('image/');
      const previewUrl = require('../services/filePreview').previewUrlForFile(file, { embed: true }) || null;   // 본문에 넣는 그림(SVG 포함)
      broadcastFile(req, file, 'file:new');
      // GDrive 미러 — 워크스페이스 연결 시 로컬 저장 파일을 Drive 사본으로 (best-effort, 응답 블로킹 X).
      //   storage_provider 는 planq 유지 → 서빙 무영향. 실패해도 파일은 로컬에 안전. L1 개인은 owner 본인만.
      setImmediate(() => require('../services/gdriveMirror').mirrorOnUpload(file.id, businessId));
      // 본문 색인 — Cue 가 **이름을 몰라도 내용으로** 이 파일을 찾을 수 있게 한다.
      //   가시성은 파일의 것을 그대로 옮기고, 개인(L1)·기밀은 색인하지 않는다(services/fileIndex).
      require('../services/fileIndex').indexOnUpload(file.id);
      // 사이클 N+51 — audit. 파일 업로드 (스토리지 mutation + visibility 결정)
      require('../services/auditService').logAudit(req, {
        action: 'file.upload',
        targetType: 'file',
        targetId: file.id,
        businessId,
        newValue: {
          file_name: file.file_name,
          file_size: Number(file.file_size),
          mime_type: file.mime_type,
          project_id: file.project_id,
          visibility: file.visibility,
          storage_provider: file.storage_provider,
        },
      });
      successResponse(res, { ...file.toJSON(), preview_url: previewUrl }, 'File uploaded', 201);
    } catch (e) {
      await t.rollback();
      throw e;
    }
  } catch (error) {
    if (tempPath && fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    next(error);
  }
});

// ─── 파일 변경 권한 체크 ───
// 본인 업로드 또는 owner/platform_admin 또는 해당 프로젝트 PM → true
// PERMISSION_MATRIX.md §5.3 — "파일 삭제: 본인 업로드 + owner + PM만"
async function canMutateFile(file, req) {
  if (req.user.platform_role === 'platform_admin') return true;
  if (file.uploader_id === req.user.id) return true;
  // ★ 볼 수 없는 파일은 고치거나 지우지 못한다 — 대표·PM 도(남의 «나만 보기»·명단 밖 «특정 멤버», 2026-12-15 ADMIN_VISIBILITY).
  //   열람 요청 승인은 읽기 전용이라 여기선 보지 않는다(fileLevelAllows).
  const { getUserScope, fileLevelAllows } = require('../middleware/access_scope');
  const scope = await getUserScope(req.user.id, file.business_id, req.user.platform_role);
  if (!(await fileLevelAllows(req.user.id, file, scope))) return false;
  if (req.businessRole === 'owner') return true;
  if (file.project_id) {
    try {
      const { ProjectMember } = require('../models');
      const pm = await ProjectMember.findOne({
        where: { project_id: file.project_id, user_id: req.user.id, is_pm: true },
        attributes: ['id'],
      });
      if (pm) return true;
    } catch { /* is_pm 컬럼 없음 (Phase 0 이전) → PM 체크 skip */ }
  }
  return false;
}

// ─── 편집 열기 (Drive 문서) ───
//
// Irene: *"기본 문서들 편집 가능하게 열기기능 해주고 하기로 했지?"*
//
// 브라우저 안에 자체 Office 편집기를 넣는 것은 별개 제품이다. 대신 **바이트가 Drive 에 있는 파일**은
// Drive 편집기(문서·스프레드시트·프레젠테이션)가 docx/xlsx/pptx 를 그대로 연다 — 그 문을 연다.
//
// ★ 핵심은 링크가 아니라 **권한**이다. `webViewLink` 는 연결한 구글 계정 본인에게만 열린다
//   (우리는 여태 permissions.create 를 한 번도 안 불렀다). 그래서 팀원에게는 링크를 줘도
//   "액세스 권한 필요" 만 떴다 — 2026-09-03 공유 링크가 죽은 것과 같은 원인이다.
//   여기서 요청한 **본인에게만** writer 를 부여하고 링크를 돌려준다.
//
// 경계 (좁게 연다):
//   · 고객(client)·게스트 제외 — 워크스페이스 멤버만
//   · 파일 조회 권한(canAccessFileByLevel)을 이미 통과한 사람만
//   · 개인 등급(L1) 파일 제외 — 남의 개인 파일을 Drive 로 열어 주면 안 된다
//   · security_level='general' 만 — 외부 노출 게이트가 걸린 것은 열지 않는다
//   · 바이트가 Drive 에 있는 파일만(storage_provider='gdrive' + external_id)
//   · 권한 부여는 감사 로그에 남긴다(누가 언제 무엇을 열 수 있게 됐는지)
router.post('/:businessId/:id/drive-edit', authenticateToken, checkBusinessAccess, attachWorkspaceScope(),
  ...perUserDaily('drive-edit', { perMin: 20, perDay: 300 }), async (req, res, next) => {
    try {
      if (req.businessRole === 'client') return errorResponse(res, 'forbidden', 403);
      const businessId = Number(req.params.businessId);
      const file = await File.findOne({
        where: { id: req.params.id, business_id: businessId, deleted_at: null },
      });
      if (!file) return errorResponse(res, 'File not found', 404);
      // ★ 다운로드와 **같은 술어**를 쓴다(canDownloadFile 이 단일 원천). 여기만 따로 쓰면
      //   "받을 수는 없는데 편집으로는 열리는" 구멍이 생긴다.
      if (!(await canShareFile(req.scope, req.user.id, file))) {
        return errorResponse(res, 'forbidden', 403);
      }

      if (file.storage_provider !== 'gdrive' || !file.external_id) {
        // 자체 스토리지 파일은 Drive 편집기가 열 대상이 아니다. 왜 안 되는지 그대로 말한다.
        return errorResponse(res, 'not_a_drive_file', 400);
      }
      const level = file.vlevel || file.visibility;
      if (level === 'L1') return errorResponse(res, 'personal_file_not_editable', 403);
      if (file.security_level && file.security_level !== 'general') {
        return errorResponse(res, 'restricted_file', 403);
      }

      const token = await BusinessCloudToken.findOne({
        where: { business_id: businessId, provider: 'gdrive' },
      });
      if (!token) return errorResponse(res, 'workspace_drive_not_connected', 400);

      const drive = await gdrive.getDriveClient(token);
      let meta;
      try {
        const r = await drive.files.get({
          fileId: file.external_id, fields: 'id, name, webViewLink, mimeType', supportsAllDrives: true,
        });
        meta = r.data;
      } catch (e) {
        return errorResponse(res, `drive_file_unavailable: ${String(e.message).slice(0, 120)}`, 404);
      }

      const grant = await gdrive.grantFileAccess(drive, file.external_id, req.user.email, 'writer');
      if (grant.granted) {
        require('../services/auditService').createAuditLog({
          action: 'file.drive_edit_grant', targetType: 'file', targetId: file.id,
          businessId, userId: req.user.id,
          newValue: { gdrive_file_id: file.external_id, role: 'writer', how: grant.reason },
        });
      }
      // 링크는 항상 준다 — 권한 부여가 실패해도 이미 접근권이 있을 수 있고,
      //   최소한 Drive 가 "액세스 요청" 을 띄워 준다. 다만 **왜 못 줬는지는 반드시 같이 말한다.**
      const okAccess = grant.granted || grant.reason === 'already';
      return successResponse(res, {
        edit_url: meta.webViewLink || null,
        file_name: meta.name,
        access: okAccess ? (grant.granted ? grant.reason : 'already') : 'not_granted',
        // 'no_google_account' 는 화면이 사용자 말로 풀어 설명해야 하는 사유다.
        access_reason: okAccess ? null : grant.reason,
      });
    } catch (err) { next(err); }
  });

// ─── Move (폴더 이동) ───

router.post('/:businessId/:id/move', authenticateToken, checkBusinessAccess, async (req, res, next) => { // audit-exempt: 감사는 folder_actions.moveFiles 가 쓴다(file.move)
  if (req.businessRole === 'client') return errorResponse(res, 'forbidden', 403);
  try {
    // 규칙은 행동 계층 `services/actions/folder_actions.moveFiles` 한 곳(AI move_files_to_folder 도 같은 함수, 2026-11-18) —
    //   권한(올린 사람·대표·PM)·폴더 소속 판정·감사 file.move·Drive 사본 이동·file:updated 신호가 거기 있다.
    //   화면은 strict:false — 종전 규칙 그대로(파일에 프로젝트가 있으면 같은 프로젝트 폴더만).
    const r = await require('../services/actions/folder_actions').moveFiles(
      { kind: 'user', userId: req.user.id, platformRole: req.user.platform_role, req },
      { businessId: Number(req.params.businessId), fileIds: [Number(req.params.id)], folderId: req.body.folder_id || null, strict: false },
    );
    if (!r.ok) {
      if (r.code === 'file_not_found') return errorResponse(res, 'File not found', 404);
      if (r.code === 'file_move_forbidden') return errorResponse(res, '본인 업로드 · 오너 · 프로젝트 PM 만 이동할 수 있습니다', 403);
      return errorResponse(res, r.code, r.http || 400);
    }
    successResponse(res, r.data.files[0], 'File moved');
  } catch (error) {
    next(error);
  }
});

// ─── Visibility 변경 (사이클 N+9) ───
// PUT /api/files/:businessId/:id/visibility  body: { level: 'L1'|'L2'|'L3'|'L4', project_id?, target_member_ids?, target_client_ids? }
// L2-project: project_id 필수. L4: 외부 share — share_token 미사용 시 발급 별도 share 라우트.
// N+67 — L4 까지 통일. owner/admin 또는 uploader 본인만 변경 가능.
router.put('/:businessId/:id/visibility', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const { level, project_id, target_member_ids } = req.body || {};
    if (!['L1', 'L2', 'L3', 'L4'].includes(level)) return errorResponse(res, 'invalid_level', 400);
    const file = await File.findOne({
      where: { id: req.params.id, business_id: req.params.businessId, deleted_at: null }
    });
    if (!file) return errorResponse(res, 'file_not_found', 404);
    // 권한: workspace owner/admin 또는 uploader 본인
    const isOwner = req.scope.isOwner || req.scope.isPlatformAdmin || req.businessRole === 'admin';
    const isUploader = file.uploader_id === req.user.id;
    if (!isOwner && !isUploader) return errorResponse(res, 'forbidden', 403);
    // 볼 수 없는 파일(남의 «나만 보기»·명단 밖 «특정 멤버»)은 대표·관리자도 범위·등급을 못 바꾼다(2026-12-15 ADMIN_VISIBILITY · Fable 완료 검증 B1·B2)
    if (!isUploader && !req.scope.isPlatformAdmin && !(await require('../middleware/access_scope').fileLevelAllows(req.user.id, file, req.scope))) return errorResponse(res, 'forbidden', 403);
    // ★ 2026-11-27 — **공개 범위(vlevel)와 소속(project_id)을 가른다** (문서 2026-08-28 과 같은 원칙 · Fable 설계 A·B).
    //   Irene: «특정프로젝트에서 특정멤버로 바꿨다가 다시 특정프로젝트로 옮기면 … 연결된 프로젝트는 그래도 끊기면 안되는데 끊겨».
    //   옛 코드는 L1/L3/L4·«특정 멤버» 로 바꿀 때마다 project_id 를 지워 파일이 프로젝트에서 빠져나갔다.
    //   · 소속이 바뀌는 길은 **명시한 project_id 하나**(null = 프로젝트에서 빼기).
    //   · L2 + 명단 = 소속 유지 + «명단이 이긴다»(판정 access_scope.fileLevelAllows / fileListWhereByLevel).
    //   · L2 + project_id = 명단 비움. L2 아님 = 명단 null.
    //   · L2 에 대상이 아무것도 없으면: 소속이 있으면 그 프로젝트 L2 · 없으면 «청중 없는 L2»(#378 문서 첨부 — 워크스페이스 전체).
    let nextProjectId = file.project_id;
    let nextTargetMemberIds = null;
    if (project_id !== undefined) {
      nextProjectId = project_id === null || project_id === '' ? null : Number(project_id);
      if (nextProjectId !== null && !(Number.isInteger(nextProjectId) && nextProjectId > 0)) return errorResponse(res, 'invalid_project_id', 400);
      if (nextProjectId && String(nextProjectId) !== String(file.project_id)) {
        // 다른 워크스페이스·볼 수 없는 프로젝트에 붙이지 않는다(쓰기 문 규칙 — 업로드·Drive 가져오기와 같은 판정)
        if (!(await require('../services/fileScope').isProjectInBusiness(nextProjectId, file.business_id))) return errorResponse(res, 'invalid_project_id', 400);
        if (!(await require('../middleware/access_scope').userCanSeeProject(req.user.id, file.business_id, nextProjectId, req.user.platform_role))) return errorResponse(res, 'forbidden', 403);
      }
    }
    if (level === 'L2' && !(project_id !== undefined && nextProjectId) && Array.isArray(target_member_ids) && target_member_ids.length > 0) {
      // «특정 멤버» — 그 워크스페이스의 활성 멤버만(고객·내보낸 사람·남의 워크스페이스 id 는 거절)
      const ids = [...new Set(target_member_ids.map(Number).filter(n => Number.isInteger(n) && n > 0))];
      if (ids.length === 0 || ids.length !== target_member_ids.length) return errorResponse(res, 'invalid_target_member_ids', 400);
      const { BusinessMember } = require('../models');
      const ok = await BusinessMember.count({ where: { business_id: file.business_id, user_id: ids, role: ['owner', 'admin', 'member'] } });   // 모델 defaultScope 가 removed_at NULL 만 본다
      if (ok !== ids.length) return errorResponse(res, 'invalid_target_member_ids', 400);
      nextTargetMemberIds = ids;
    }
    const prevVisibility = file.visibility;
    const prevVlevel = file.vlevel;
    const prevProjectId = file.project_id;
    const prevTargetIds = file.target_member_ids;
    // N+74 — vlevel + visibility 둘 다 갱신 (legacy 정합) + target_member_ids
    // ★ 2026-09-17 (Fable 게이트 #57 2차) — **개인(L1)으로 내리면 Drive 사본을 거둔다.**
    //   미러는 **올릴 때만** 자격을 본다(`gdriveMirror.isEligible`). 그래서 L3 로 올린 파일을
    //   나중에 L1 로 내려도 사본은 `Workspace Files` 에 그대로 남아 있었다 —
    //   그 폴더가 [파인더 공유]가 여는 폴더라 **남의 개인 파일이 같이 열린다.**
    //   회수는 security-level·purge 와 **같은 함수**다.
    const visPatch = {
      vlevel: level,
      visibility: level,
      project_id: nextProjectId,
      target_member_ids: nextTargetMemberIds,
    };
    // 소속이 바뀌었는데 폴더가 다른 프로젝트 것이면 폴더에서 뺀다 — «폴더가 곧 소속» (업로드 결정 5-a) 이 어긋나지 않게.
    if (file.folder_id && String(file.project_id) !== String(nextProjectId)) {
      const fo = await FileFolder.findOne({ where: { id: file.folder_id, business_id: file.business_id }, attributes: ['id', 'project_id'] });
      if (fo && String(fo.project_id || '') !== String(nextProjectId || '')) visPatch.folder_id = null;
    }
    // 외부 공개(L4)는 보안등급을 본다 — 대외비 파일이 L4 가 되면 문서·업무 공개 첨부로 무인증 다운로드된다.
    if (level === 'L4' && isDriveLink(file)) return errorResponse(res, 'drive_link_not_shareable', 400, 'drive_link_not_shareable');
    if (level === 'L4' && require('../services/securityLevel').blocksExternalShare(file)) {
      return errorResponse(res, 'security_level_blocks_share', 403, 'security_level_blocks_share');
    }
    // 좁히면(L1·L2) 이미 나간 링크를 끊는다 — 달력과 같은 규칙(services/share_helper.shareOffPatch).
    {
      const sh = require('../services/share_helper');
      if (sh.narrowsShare(level)) Object.assign(visPatch, sh.shareOffPatch(file));
    }
    //   ★ **`isEligible` 과 같은 술어로 판정한다** (2026-09-17, Fable 4차 FAIL).
    //     여태 `level === 'L1'` 만 봐서, 새로 넣은 «L2 + 특정 멤버 지정» 제외가 런타임에서 안 돌았다
    //     (실측: L3→L2+targets 전환 뒤 미러가 그대로 남았다). 판정이 스크립트·isEligible·런타임
    //     **세 벌**이 된 자리다. 바뀐 값을 얹은 가상 행으로 자격을 다시 물어 **한 술어**로 만든다.
    const mirrorSvc = require('../services/gdriveMirror');
    const gtoken = await require('../services/gdrive').getTokenForBusiness(file.business_id);
    // 바뀌기 **전** 자격 — 이것이 false 였다가 true 가 되면 «되찾았다» 이다.
    const driveWasEligibleBefore = gtoken
      ? mirrorSvc.isEligible({ ...file.get({ plain: true }), gdrive_mirror_id: null }, gtoken)
      : true;
    const stillEligible = gtoken
      ? mirrorSvc.isEligible({ ...file.get({ plain: true }), ...visPatch, gdrive_mirror_id: null }, gtoken)
      : true;
    const driveCopy = (file.gdrive_mirror_id && !stillEligible)
      ? await require('../services/driveMirrorRecall').recallDriveMirror(file, visPatch, { clearOnShared: true })
      : 'none';
    // ★ **자격을 되찾으면 다시 올린다** (2026-09-17, Fable 8차 ⑥).
    //   L1 로 내렸다가 L3 로 되돌리면 사본이 영영 안 생겼다 — 회수만 있고 반대 방향이 없었다.
    //   «되돌리면 되돌아온다» 가 아니면 사용자는 한 번 내린 파일을 Drive 에서 영영 잃는다.
    //   미러는 부수효과이므로 응답을 막지 않는다(`setImmediate`). 실패는 미러 로그에 남는다.
    const regained = !file.gdrive_mirror_id && stillEligible && !driveWasEligibleBefore;
    await file.update(visPatch);
    // «나만 보기» 로 바꾸면 이 파일의 열람 요청(대기·승인)을 닫는다 — 다시 L2 가 돼도 옛 승인이 살아나지 않게(services/accessGrants)
    if (level === 'L1') await require('../services/accessGrants').closeForPrivate(file.business_id, 'file', file.id).catch(() => {});
    // ★ 재미러는 **저장한 뒤**에 건다 (2026-09-17, Fable 9차 C3 — 내 «고쳤다» 가 거짓이었다).
    //   `setImmediate` 를 `update` **앞**에 걸었더니 `mirrorOnUpload` 가 **갱신 전 행**(아직 L1)을
    //   읽어 `isEligible=false` 로 조용히 끝났다. 실측 L1→L3 **4/4 미러 없음**.
    //   같은 함수를 복구 경로(커밋 뒤 호출)에서는 성공했다 — 순서만 달랐다.
    if (regained) setImmediate(() => { mirrorSvc.mirrorOnUpload(file.id, file.business_id).catch(() => {}); });
    broadcastFile(req, file, 'file:updated');
    require('../services/auditService').logAudit(req, {
      action: 'file.visibility_change',
      targetType: 'file',
      targetId: file.id,
      oldValue: { vlevel: prevVlevel, visibility: prevVisibility, project_id: prevProjectId, target_member_ids: prevTargetIds },
      newValue: { vlevel: level, visibility: level, project_id: nextProjectId, target_member_ids: nextTargetMemberIds, drive_copy: driveCopy },
    });

    // ★ 2026-09-07 — 프로젝트를 바꾸면 Drive 자리도 따라가야 한다.
    //   Irene: "어떤 파일을 프로젝트 연동하면 연동하는대로 폴더 이동되는 거 맞아?"
    //   맞아야 하는데 **안 되고 있었다** — 폴더 이동 경로에만 Drive 반영이 있었고 여기엔 없었다.
    //   그래서 프로젝트를 옮겨도 Drive 에선 옛 프로젝트 폴더에 그대로 남았다.
    //   자리 계산은 업로드·이동·미러와 **같은 함수**를 쓴다.
    // 색인 문서의 scope 도 같이 옮긴다 — 프로젝트를 바꿨는데 Cue 는 옛 프로젝트 사람에게만
    //   보이거나(또는 반대로) 하는 어긋남이 생긴다. 본문은 그대로 두고 자리만 고친다.
    //   ★ 등급·명단이 바뀌어도 다시 본다 — L1·«특정 멤버» 로 좁히면 색인을 지워야 한다(2026-11-27 Fable 설계 A).
    if (String(prevProjectId) !== String(nextProjectId) || prevVlevel !== level
      || JSON.stringify(prevTargetIds || null) !== JSON.stringify(nextTargetMemberIds)) {
      setImmediate(() => { require('../services/fileIndex').indexFile(file.id).catch(() => {}); });
    }
    if (file.gdrive_mirror_id && String(prevProjectId) !== String(nextProjectId)) {
      setImmediate(async () => {
        try {
          const gd = require('../services/gdrive');
          const mirror = require('../services/gdriveMirror');
          const token = await gd.getTokenForBusiness(file.business_id);
          if (!token || !token.root_folder_id) return;
          const drive = await gd.getDriveClient(token);
          const parentId = await mirror.resolveDriveParent(drive, token, {
            projectId: nextProjectId, folderId: file.folder_id,
          });
          await gd.moveFile(drive, file.gdrive_mirror_id, parentId);
        } catch (e) { console.warn('[project change] Drive 반영 실패:', e.message); }
      });
    }

    // ★ `drive_copy` 를 **응답에도** 싣는다 (2026-09-17, Fable 9차 N4).
    //   원장에만 있으면 화면이 말할 수 없다 — 개인으로 내렸는데 Drive 사본이 남았을 때
    //   사용자는 «비공개로 바꿨다» 고 믿는다. security-level 만 붙였던 것을 여기도 맞춘다.
    successResponse(res, { id: file.id, vlevel: level, visibility: level, project_id: nextProjectId, target_member_ids: nextTargetMemberIds, drive_copy: driveCopy });
  } catch (err) { next(err); }
});

// ─── D4 #62 — 보안등급 변경 ───
// PUT /api/files/:businessId/:id/security-level  body: { level: 'general'|'internal'|'confidential' }
//   권한: uploader 본인 또는 owner/admin (visibility 변경과 동일 = 작성자+관리자).
//   일반 외로 올리면 기존 외부 공유 링크 무효화(보안). 내림은 그대로.
router.put('/:businessId/:id/security-level', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const level = String(req.body?.level || '');
    if (!['general', 'internal', 'confidential'].includes(level)) return errorResponse(res, 'invalid_level', 400);
    const file = await File.findOne({ where: { id: req.params.id, business_id: req.params.businessId, deleted_at: null } });
    if (!file) return errorResponse(res, 'file_not_found', 404);
    const isOwner = req.scope.isOwner || req.scope.isPlatformAdmin || req.businessRole === 'admin';
    const isUploader = file.uploader_id === req.user.id;
    if (!isOwner && !isUploader) return errorResponse(res, 'forbidden', 403);
    // 볼 수 없는 파일(남의 «나만 보기»·명단 밖 «특정 멤버»)은 대표·관리자도 범위·등급을 못 바꾼다(2026-12-15 ADMIN_VISIBILITY · Fable 완료 검증 B1·B2)
    if (!isUploader && !req.scope.isPlatformAdmin && !(await require('../middleware/access_scope').fileLevelAllows(req.user.id, file, req.scope))) return errorResponse(res, 'forbidden', 403);
    // ★ 서명 완료 사본(files.source_key 'signed-post:…')은 원본 문서 등급을 바꿀 수 있는 사람만, 원본 등급 아래로는 못 내린다
    //   (2026-11-27 Fable 완료 검증 FAIL 1 — 저장한 멤버가 내부 계약서 사본을 일반으로 내려 고객·Drive 로 나갔다). 판정은 services/signedPdfSave 한 곳.
    const sigBlock = await require('../services/signedPdfSave').signedCopyDowngradeBlock(file, level, req.user, req.scope);
    if (sigBlock) return errorResponse(res, sigBlock.code, sigBlock.status);
    const prev = file.security_level;
    const patch = { security_level: level };
    // 일반 외로 상향 시 기존 외부 공유 링크 즉시 무효화
    let revokedShare = false;
    // 비밀번호 해시까지 지운다 — 남기면 다시 공유할 때 옛 비밀번호가 승계된다(share_helper.shareOffPatch).
    if (level !== 'general' && file.share_token) { Object.assign(patch, require('../services/share_helper').shareOffPatch(file)); revokedShare = true; }

    // ★ 2026-09-17 (Fable 게이트 #57) — **Drive 사본도 거둔다.**
    //   미러(`gdriveMirror.isEligible`)는 올리는 **그 시점에만** 보안등급을 본다. 그래서 일반으로
    //   올렸다가 **나중에 대외비로 바꾸면** 링크는 끊기는데 Drive 사본은 그대로 남아 있었다 —
    //   그 폴더를 팀원에게 열어 주면(파인더 공유) 대외비가 그대로 보인다.
    //   ★ 로컬 바이트가 정본인 **미러 사본만** 지운다. `storage_provider==='gdrive'`(Drive 가 원본)는
    //     지우면 파일 자체가 사라지므로 손대지 않고, 대신 그 사실을 응답에 실어 화면이 말하게 한다.
    //   회수는 `services/driveMirrorRecall` **한 곳**이다 — visibility(L1)·purge 도 같은 함수를 부른다.
    //   라우트마다 손으로 적으면 반드시 한 곳이 빠진다(실제로 여기만 있었고 나머지 둘이 비어 있었다).
    const driveCopy = level !== 'general'
      ? await require('../services/driveMirrorRecall').recallDriveMirror(file, patch, { clearOnShared: true })
      : 'none';

    await file.update(patch);
    broadcastFile(req, file, 'file:updated');
    require('../services/auditService').logAudit(req, {
      action: 'file.security_level_change', targetType: 'file', targetId: file.id, businessId: file.business_id,
      oldValue: { security_level: prev }, newValue: { security_level: level, revoked_share: revokedShare, drive_copy: driveCopy },
    });
    // 검색·AI 용 자동 색인 사본(일반 등급 KbDocument)도 등급을 따라간다 (2026-12-01).
    //   올리면 자동 사본을 걷고, 일반으로 내리면 indexFile 이 다시 만든다. 바뀐 경우에만.
    //   사람이 고른 «파일 → Q info» 항목(사용자 자산)은 지우지 않고 등급만 올린다(낮추지 않는다, 공유 링크는 회수).
    if (prev !== level) {
      const fileIndex = require('../services/fileIndex');
      if (level !== 'general') {
        const RANK = { general: 0, internal: 1, confidential: 2 };
        const { KbDocument } = require('../models');
        const copies = await KbDocument.findAll({ where: { business_id: file.business_id, source_type: 'file', source_file_id: file.id } });
        for (const d of copies) {
          if (fileIndex.isAutoCopy(d)) continue;
          if ((RANK[d.security_level] || 0) < RANK[level]) {
            await d.update({ security_level: level, ...(d.share_token ? { share_token: null, shared_at: null, share_password_hash: null, share_expires_at: null } : {}) });
          }
        }
        // 자동 색인 사본은 파일에서 언제든 다시 만드는 파생물 — 청크째 영구 삭제(사람 사본은 위에서 등급만 올렸다)
        await fileIndex.removeFileIndex(file.id, file.business_id, { autoOnly: true });
      } else {
        setImmediate(() => { fileIndex.indexFile(file.id).catch(() => {}); });
      }
    }
    // ★ **되돌리면 되돌아온다** — visibility 와 같은 계약 (2026-09-17, Fable 9차 N3).
    //   대외비 → 일반 로 내려도 사본이 안 생겨, «되돌렸는데 Drive 에는 영영 없음» 이었다.
    //   ★ **바뀐 경우에만** 건다 (2026-09-17, Fable 10차 #8). prev 도 general 인 무변화 PUT 에서
    //     걸면, 사용자가 Drive 쪽에서 지운 사본이 화면을 만질 때마다 되살아난다 —
    //     «Drive 에서 지운 것은 자동으로 다시 만들지 않는다» 는 계약과 충돌한다.
    if (level === 'general' && prev !== 'general' && !file.gdrive_mirror_id) {
      setImmediate(() => {
        require('../services/gdriveMirror').mirrorOnUpload(file.id, file.business_id).catch(() => {});
      });
    }
    return successResponse(res, { id: file.id, security_level: level, revoked_share: revokedShare, drive_copy: driveCopy });
  } catch (err) { next(err); }
});

// ─── Delete (soft) ───

// ─── 파일 메타 편집 (이름 · 설명 · 태그) ───
// PATCH /api/files/:businessId/:id  body: { file_name?, description?, tags? }
// 권한은 삭제와 **같은 술어**(canMutateFile) — 본인 업로드 · 오너 · 프로젝트 PM.
//   파일명은 검색의 1차 열쇠라 잘못 올라온 이름을 고칠 수 없으면 자료를 영영 못 찾는다.
//   확장자는 바꾸지 못하게 한다 — 열리는 프로그램이 달라져 사용자에게는 파일이 깨진 것으로 보인다.
router.patch('/:businessId/:id', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  if (req.businessRole === 'client') return errorResponse(res, 'forbidden', 403);
  try {
    const file = await File.findOne({
      where: { id: req.params.id, business_id: req.params.businessId, deleted_at: null },
    });
    if (!file) return errorResponse(res, 'File not found', 404);
    if (!(await canMutateFile(file, req))) return errorResponse(res, 'forbidden', 403);

    const patch = {};
    const before = {
      file_name: file.file_name, description: file.description, tags: file.tags,
      client_id: file.client_id,
    };

    // 고객 연결 — **이미 올라간 파일을 이 고객의 자료로 붙이거나 뗀다**(null 이면 해제).
    //   여태 이 문이 없어서, 업로드할 때 정하지 못한 파일은 영영 고객에 붙일 수 없었다.
    //   ★ 소속을 여기서 확인한다 — 남의 워크스페이스 고객 id 를 받아 저장하면 그 파일은
    //     어느 목록에도 안 나오는 유령이 된다(조회는 business_id + client_id 로 하므로).
    if (req.body.client_id !== undefined) {
      const raw = req.body.client_id;
      const cid = raw === null || raw === '' ? null : Number(raw);
      if (cid !== null) {
        const { Client } = require('../models');
        if (!Number.isInteger(cid) || cid <= 0) return errorResponse(res, 'invalid_client', 400, 'invalid_client');
        const cl = await Client.findOne({
          where: { id: cid, business_id: file.business_id }, attributes: ['id'],
        });
        if (!cl) return errorResponse(res, 'invalid_client', 400, 'invalid_client');
      }
      patch.client_id = cid;
    }

    if (req.body.file_name !== undefined) {
      let name = String(req.body.file_name || '').trim();
      // 경로 구분자·제어문자 제거 — 저장 경로와 무관한 표시용 이름이지만 헤더·ZIP 에 실린다.
      name = name.replace(/[/\\\r\n\t\0]/g, '').replace(/^[.\s]+/, '').slice(0, 255).trim();
      if (!name) return errorResponse(res, 'file_name_required', 400, 'file_name_required');
      const oldExt = path.extname(file.file_name || '').toLowerCase();
      const newExt = path.extname(name).toLowerCase();
      // 확장자를 빼먹고 저장했으면 원래 확장자를 되붙인다(사용자가 지우기 쉬운 부분이다).
      if (oldExt && newExt !== oldExt) name = name.replace(/\.[^.]*$/, '') + oldExt;
      patch.file_name = name;
    }
    if (req.body.description !== undefined) {
      patch.description = String(req.body.description || '').slice(0, 500) || null;
    }
    if (req.body.tags !== undefined) {
      const raw = Array.isArray(req.body.tags) ? req.body.tags : [];
      const seen = new Set();
      const tags = [];
      for (const x of raw) {
        // 문자열·숫자만 — 객체/배열이 오면 String() 이 "[object Object]" 를 만들어 저장된다.
        if (typeof x !== 'string' && typeof x !== 'number') continue;
        const v = String(x).trim().replace(/\s+/g, ' ').slice(0, 40);
        const k = v.toLowerCase();
        if (!v || seen.has(k)) continue;
        seen.add(k); tags.push(v);
        if (tags.length >= 20) break;
      }
      patch.tags = tags.length ? tags : null;
    }
    if (Object.keys(patch).length === 0) return errorResponse(res, 'nothing_to_update', 400);

    await file.update(patch);

    require('../services/auditService').logAudit(req, {
      action: 'file.meta_update',
      targetType: 'file',
      targetId: file.id,
      businessId: file.business_id,
      oldValue: before,
      newValue: patch,
    });
    // 실시간 — 다른 사람이 그 목록을 열고 있으면 즉시 반영된다(CLAUDE.md 운영 안정성 16).
    broadcastFile(req, file, 'file:updated');
    return successResponse(res, {
      id: file.id,
      file_name: file.file_name,
      description: file.description,
      tags: file.tags || [],
    });
  } catch (err) { next(err); }
});

router.delete('/:businessId/:id', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  if (req.businessRole === 'client') return errorResponse(res, 'forbidden', 403);
  try {
    const file = await File.findOne({
      where: { id: req.params.id, business_id: req.params.businessId, deleted_at: null }
    });
    if (!file) return errorResponse(res, 'File not found', 404);
    if (!(await canMutateFile(file, req))) {
      return errorResponse(res, '본인 업로드 · 오너 · 프로젝트 PM 만 삭제할 수 있습니다', 403);
    }

    const usageSum = await require('../services/fileUsage').summarize([file], { id: req.user.id, platform_role: req.user.platform_role }).catch(() => null);   // 감사용 — 빠지는 곳 수(2026-11-25 · 채팅 2026-12-08)
    const livePlaces = usageSum ? usageSum.live_places : null;
    const chatPlaces = usageSum ? usageSum.chat_places : null;
    const t = await sequelize.transaction();
    try {
      const mq = [];   // ★ 요청 스코프 — 전역이면 롤백 잔여가 다음 요청에서 터진다(Fable 9차 N1)
      await trashFile(file, req, t, mq);
      await t.commit();
      await flushMirrorRecalls(mq);   // ★ 커밋 **뒤에** Drive 사본을 거둔다(되돌릴 수 없는 호출)
      // 사이클 N+21 — 파일 삭제 audit
      require('../services/auditService').logAudit(req, {
        action: 'file.delete',
        targetType: 'file',
        targetId: file.id,
        oldValue: { name: file.file_name, size: Number(file.file_size) || 0, live_places: livePlaces, chat_places: chatPlaces },
      });
      broadcastFile(req, { id: file.id, business_id: file.business_id, project_id: file.project_id }, 'file:deleted');
      successResponse(res, null, 'File deleted');
    } catch (e) { await t.rollback(); throw e; }
  } catch (error) {
    next(error);
  }
});

// ─── Bulk delete ───

router.post('/:businessId/bulk-delete', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  if (req.businessRole === 'client') return errorResponse(res, 'forbidden', 403);
  try {
    const ids = Array.isArray(req.body.file_ids) ? req.body.file_ids.map(Number).filter(Boolean) : [];
    if (ids.length === 0) return errorResponse(res, 'file_ids required', 400);

    const files = await File.findAll({
      where: { id: { [Op.in]: ids }, business_id: req.params.businessId, deleted_at: null }
    });

    // 각 파일별 권한 확인 — 권한 없는 것이 하나라도 있으면 부분 실패 대신 전체 거부 (원자성).
    for (const f of files) {
      if (!(await canMutateFile(f, req))) {
        return errorResponse(res, `파일 #${f.id} 에 대한 삭제 권한이 없습니다 (본인 업로드 · 오너 · 프로젝트 PM 만 가능)`, 403);
      }
    }

    const t = await sequelize.transaction();
    try {
      // 사이클 N+59 — bulk delete audit 사전 snapshot (destroy 후엔 메타 잃음)
      const snapshots = files.map((f) => ({
        id: f.id,
        file_name: f.file_name,
        file_size: Number(f.file_size) || 0,
        project_id: f.project_id,
        visibility: f.visibility,
      }));
      const mq = [];   // ★ 요청 스코프 (Fable 9차 N1)
      for (const f of files) await trashFile(f, req, t, mq);
      await t.commit();
      await flushMirrorRecalls(mq);   // ★ 커밋 **뒤에** Drive 사본을 거둔다(되돌릴 수 없는 호출)
      for (const f of files) broadcastFile(req, { id: f.id, business_id: f.business_id, project_id: f.project_id }, 'file:deleted');
      // 사이클 N+59 — bulk delete audit. 다량 데이터 삭제 = 보안 감사 critical
      require('../services/auditService').logAudit(req, {
        action: 'file.bulk_delete',
        targetType: 'file',
        targetId: null,
        businessId: Number(req.params.businessId),
        oldValue: { count: snapshots.length, files: snapshots },
      });
      successResponse(res, { deleted: files.length }, `${files.length} files deleted`);
    } catch (e) { await t.rollback(); throw e; }
  } catch (error) {
    next(error);
  }
});

// ─── 삭제 = 2단계 (휴지통 → 영구삭제) ──────────────────────────────
//
// ★ 여기가 이번 변경의 핵심이다. 여태 "soft delete" 라고 부르던 것이 **바이트까지 지우고
//   있었다** — DB 행만 남고 파일은 사라졌다. 그 상태로 복구 화면만 붙이면 "복구" 버튼이
//   거짓말을 한다(memory: feedback_soft_delete_without_trash_ui).
//
//   삭제(trashFile)  : deleted_at/deleted_by 만 기록. 바이트·원격 객체는 **손대지 않는다.**
//   영구삭제(purgeFile): 그때 비로소 ref_count 감소 · 물리 unlink · 원격 삭제.
//
//   쿼터는 **삭제 시점에 즉시 반환**한다(현행 유지). Free 1GB 인 제품에서 "지웠는데 용량이
//   안 준다" 는 즉시 막힘으로 이어진다 — Dropbox 모델. 실제 디스크는 보존기간(TRASH_RETENTION_DAYS)
//   만큼 더 쓰지만 자동 정리 cron 이 상한을 잡는다.
//
//   ★ 보관기간은 여기 상수로 두지 않는다. 30 이라는 숫자가 이 파일·content_trash.js·
//     uploadCleanup.js 세 곳에 각자 박혀 있었고, 정작 요금제가 약속한
//     `plans.js trash_retention_days` 는 **아무도 읽지 않았다**. 정의는
//     services/retentionPolicy.js 한 곳에만 있다.

async function trashFile(file, req, transaction, mirrorQueue) {
  const deletedAt = new Date();
  file.deleted_at = deletedAt;
  file.deleted_by = req?.user?.id ?? null;
  // 삭제 시점에 약속한 영구삭제 날짜를 박아 둔다 — 화면이 사용자에게 이 날짜를 보여주므로
  //   나중에 플랜이 낮아져도 앞당기지 않는다. 못 읽으면 NULL(= 현재 플랜 기간만 적용).
  try {
    const { stampFor } = require('../services/retentionPolicy');
    file.purge_after = await stampFor(file.business_id, 'trash', deletedAt);
  } catch { file.purge_after = null; }
  await file.save({ transaction });

  // ★ Drive 사본도 **지금** 거둔다 (2026-09-17, Fable 3차 FAIL).
  //   여태는 purge(보존기간 최대 30일) 때까지 사본이 `Workspace Files` 에 남아 있었다 —
  //   그 폴더가 [파인더 공유]가 여는 곳이라 **지운 파일이 30일간 남의 파인더에 보인다.**
  //   색인 회수와 같은 생각이다: "목록에서 지웠는데 다른 표면에 남아 있으면 지운 것이 아니다."
  //   복구하면 색인처럼 **다시 미러한다**(routes/file_trash.js) — 두 경로가 한 벌이다.
  //   ★ 산 형제가 같은 사본을 쓰면 `recallDriveMirror` 가 'shared' 로 두고 지우지 않는다.
  // ★ Drive 호출은 **트랜잭션 밖의 부수효과**다 (2026-09-17, Fable 8차 ⑦).
  //   트랜잭션 안에서 사본을 지우면, 그 뒤 커밋이 실패했을 때 **사본은 이미 없는데 포인터는 살아남는다**
  //   — 죽은 포인터라 재미러도 영영 안 된다. 되돌릴 수 없는 외부 호출을 되돌릴 수 있는 DB 작업과
  //   같은 경계에 두면 안 된다. 커밋이 끝난 뒤 호출하도록 **호출측에 미룬다**.
  //   (`trashFile` 은 여러 곳에서 트랜잭션과 함께 불린다 — 여기서 큐에 담고 호출측이 비운다.)
  if (file.gdrive_mirror_id && file.storage_provider === 'planq' && Array.isArray(mirrorQueue)) {
    mirrorQueue.push(file);
  }

  // 색인 회수 — 목록에서 지운 파일이 **Cue 답변에는 남아 있으면** 지운 것이 아니다
  //   (memory: feedback_delete_needs_all_surfaces). 복구하면 다시 색인된다.
  setImmediate(() => { require('../services/fileIndex').removeFileIndex(file.id, file.business_id).catch(() => {}); });
  if (isDriveLink(file)) setImmediate(() => { require('../services/driveLink').clearContent(file).catch(() => {}); });   // 원본 연결 — 받아 둔 내용도 같이

  // 채팅 첨부도 따라 숨긴다 (2026-12-08, Fable 설계 qmxee0csz — «채팅 첨부 = 사본» 을 채팅만 뒤집음).
  //   ★ 순서 계약: **숨김이 쿼터 판정보다 먼저**다 — 숨긴 첨부는 바이트를 붙잡지 않으므로 그 뒤의 isLastLiveRef 가
  //   «마지막 산 참조» 를 바르게 본다. 복구는 반대 순서(쿼터 → 되살림, routes/file_trash.js). 어긋나면 왕복마다 쿼터가 벌어진다.
  //   단건·여러 개·폴더째·Drive 동기화 네 호출자가 모두 여기를 지난다. 신호는 커밋 뒤(롤백되면 안 나감).
  await require('../services/chatAttachmentTrash').hideForTrashedFile(file, file.deleted_by, transaction);

  // 쿼터 반환 (자체 스토리지만 쿼터 사용) — 바이트는 남지만 사용자 한도에서는 즉시 빠진다.
  //
  // ★ 2026-09-17 (Fable 게이트 #57) — **더할 때와 뺄 때가 비대칭이었다.**
  //   업로드에서 SHA-256 dedup 이 걸리면(같은 바이트가 이미 있으면) 물리 파일을 새로 두지 않으므로
  //   `bytes_used` 를 **0** 더한다(위 업로드 라우트의 `else` 분기). 그런데 여기서는 행마다
  //   `file_size` 를 **무조건** 뺐다 → **지울 때마다 카운터가 실제보다 작아진다.**
  //   운영 실측(biz1): 실제 950개·250MB vs 카운터 585개·209MB — **365개·41MB 누락.**
  //   과소 계수는 곧 **한도를 넘겨도 안 막힌다**는 뜻이다(쿼터 판정의 입력값이다).
  //   #372 가 같은 증상으로 닫혔는데 그때는 **1회 재계산만** 해서 다시 벌어졌다 —
  //   재계산은 증상이고 원인은 여기다(memory `feedback_backfill_needs_write_side_fix`).
  //
  //   규칙: **이 행이 그 바이트의 마지막 산 참조일 때만** 뺀다. 같은 `file_path` 를 공유하는
  //   살아 있는 행이 더 있으면 물리 파일은 그대로 남아 있으므로 카운터도 그대로여야 한다.
  //   (`releasePlanqUpload` 주석이 이미 같은 계약을 적어 두었다 — "물리 파일을 실제로 제거한
  //    경우에만 호출해야 double-decrement 를 피한다". 이 경로만 그 계약 밖에 있었다.)
  if (file.storage_provider === 'planq') {
    // ★ 판정은 `services/fileRefs.countLiveRefs` **한 곳**이다 (2026-09-17, Fable 10차 #2·#3).
    //   여기·복구·purge·내보내기가 각자 세다가 참조 집합이 네 벌로 갈라져 있었고,
    //   경로 표기(절대/상대)가 어긋나 **첨부 비교가 한 번도 참이 되지 않았다.**
    //
    //   동시 삭제에서는 둘 다 형제를 보고 아무도 빼지 않는다(과계수 방향).
    //   `FOR UPDATE` 로 직렬화하려 했더니 **교착**이 났다(실측 `Deadlock found`).
    //   남는 오차는 보수적 방향이라 한도를 넘겨 쓰는 일은 없고,
    //   드리프트는 `scripts/recount-storage-usage.js` 가 맞춘다.
    const lastRef = await require('../services/fileRefs').isLastLiveRef(file, transaction);
    if (lastRef) {
      const usage = await getOrCreateUsage(file.business_id, transaction);
      usage.bytes_used = Math.max(0, Number(usage.bytes_used) - Number(file.file_size));
      usage.file_count = Math.max(0, usage.file_count - 1);
      await usage.save({ transaction });
    }
  }
}

/**
 * 커밋 뒤에 처리할 Drive 회수 큐 — **되돌릴 수 없는 외부 호출을 트랜잭션 안에 두지 않는다.**
 *
 * ★★ **요청마다 따로 만든다** (2026-09-17, Fable 9차 N1).
 *   처음엔 모듈 전역 배열이었다. 그러면 요청끼리 섞인다:
 *     ⒜ 일괄 삭제 도중 예외로 롤백되면 큐엔 앞 파일들이 **남고**, 그 뒤 **무관한 다음 요청의
 *        flush 가 살아 있는 파일의 사본을 지운다**(포인터까지 비워 재미러도 안 된다).
 *     ⒝ A 요청의 flush 가 B 요청의 **커밋 전** 항목을 비운다 — 이 큐를 만든 취지 자체가 무너진다.
 *   그래서 배열을 **호출측이 만들어 넘기고**, 커밋한 그 호출측만 비운다.
 */
async function flushMirrorRecalls(queue) {
  const pendingMirrorRecalls = queue || [];
  while (pendingMirrorRecalls.length) {
    const f = pendingMirrorRecalls.shift();
    try {
      const patch = {};
      const r = await require('../services/driveMirrorRecall').recallDriveMirror(f, patch);
      if ((r === 'removed' || r === 'shared') && Object.keys(patch).length) {
        await f.update(patch, { hooks: false });
      }
    } catch (e) { console.warn('[trashFile] Drive 회수 실패', f.id, e.message); }
  }
}

// 복구 가능한가 — **바이트가 실제로 있는가**로 판정한다.
//   파생 컬럼(purged_at 같은 것)을 진실의 원천으로 두지 않는다: 그 컬럼과 디스크가 어긋나는
//   순간 복구 버튼이 거짓말을 한다(memory: feedback_derived_field_not_source_of_truth).
//   외부 저장소(gdrive/s3)는 우리가 삭제를 미뤘으므로 원격에 남아 있다 — 다만 사용자가 Drive
//   에서 직접 지웠을 수 있어 확답하지 않고, 복구 시도에서 실패하면 그때 알린다.
function isRestorable(file) {
  if (file.storage_provider !== 'planq') return true;
  try { return !!file.file_path && fs.existsSync(file.file_path); } catch { return false; }
}



// ─── Download ───

// GET /api/files/:businessId/:id/shortcut
//   구글 문서 **바로가기 파일**(.gdoc/.gsheet/…) 안에 든 문서 주소를 돌려준다.
//
// ★ 2026-09-20 (Irene: *"오픈을 하면 No preview available 이렇게 떠"* · *"왜 구글 드라이브에서
//   열려? 문서로 열려야지?"*) — 그 파일은 문서가 아니라 **172 바이트짜리 링크**다. 여태는 그
//   «링크 파일» 의 Drive 주소를 열어서 Drive 가 미리보기를 못 만들었다. 안에 든 문서 id 로
//   docs.google.com 을 열어 주면 소유자·공유받은 사람은 그대로 열린다.
// ★ 권한은 다운로드와 **같은 술어**(canDownloadFile) — 이 응답은 곧 그 문서로 가는 길이다.
//   바이트를 읽어야 하므로 실제로 파일을 받을 수 있는 사람만 통과시킨다.
router.get('/:businessId/:id/shortcut', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const file = await File.findOne({
      where: { id: req.params.id, business_id: req.params.businessId, deleted_at: null },
    });
    if (!file) return errorResponse(res, 'File not found', 404);
    if (!(await canDownloadFile(req.scope, req.user.id, file))) return errorResponse(res, 'forbidden', 403);

    const gs = require('../services/googleShortcut');
    if (!gs.looksLikeShortcut(file.file_name, file.file_size)) {
      return errorResponse(res, 'not_shortcut', 400, 'not_shortcut');
    }
    const parsed = await gs.readShortcutFrom(file, file.file_name, file.file_size);
    if (!parsed) return errorResponse(res, 'not_shortcut', 400, 'not_shortcut');
    return successResponse(res, parsed);
  } catch (err) { next(err); }
});

router.get('/:businessId/:id/download', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const file = await File.findOne({
      where: { id: req.params.id, business_id: req.params.businessId, deleted_at: null }
    });
    if (!file) return errorResponse(res, 'File not found', 404);
    if (isDriveLink(file)) return require('../services/driveLink').serve(req, res, file);   // 원본 연결 — 허가·읽기 모두 그쪽
    // 사이클 N+9: 옵션 A — visibility 단계별 권한 (L1 본인만 / L2 프로젝트 멤버 / L3 워크스페이스)
    // Client 분기 포함 판정은 canDownloadFile 단일 원천 (#228 에서 추출 — 동작 무변경)
    if (!(await canDownloadFile(req.scope, req.user.id, file))) {
      return errorResponse(res, 'forbidden', 403);
    }
    if (await _s3Redirect(file, res)) return;
    // ★ 2026-10-22 (Irene: "미리보기가 … 다시 열어도 다시 늦게 뜨네") — /api/* 는 security.js 가 no-store 를
    //   박아 PDF·문서 미리보기가 열 때마다 원본을 통째로 다시 받았다. 브라우저에 두되 **쓸 때마다 묻게**
    //   (no-cache → If-None-Match 에 304, 본문 0바이트) 한다. 권한 판정(canDownloadFile)은 위에서 매번 돌므로
    //   회수되면 바로 403 이다 — max-age 를 주면 회수 뒤에도 그 기간 열리므로 주지 않는다.
    res.setHeader('Cache-Control', 'private, no-cache');
    res.removeHeader('Pragma');
    res.removeHeader('Expires');
    // ★ 인앱 다운로드도 같다 — 여기서 Drive 로 리다이렉트하면 프론트의 fetch 기반 다운로드
    //   (useFileDownload → downloadFromApi)가 CORS 없는 401 을 만나 "다운로드 실패" 로 떨어진다.
    //   **오너 본인도** 실패한다. 서버가 바이트를 받아 흘려준다.
    // ★ 2026-10-23 — ?w= 미리보기(메일 첨부·인라인 이미지·연락처 사진)는 Drive **첫 열람**에도 리사이즈본.
    //   여태 첫 요청은 원본 스트림이 통째로 나갔다. ?w= 없는 내려받기는 아래 그대로(원본·길이·Range).
    const resize = require('../services/imageResize');
    const driveCacheId = file.storage_provider === 'gdrive' && file.external_id ? `drive:${file.external_id}` : null;
    const { isServableImage, effectiveMimeType } = require('../services/filePreview');
    if (driveCacheId && resize.serveCachedIfPresent(req, res, effectiveMimeType(file.mime_type, file.file_name), driveCacheId)) return;
    const bodyIn = await require('../services/attachmentStorage').readAttachmentBody(file);
    if (!bodyIn.ok) return errorResponse(res, bodyIn.msg, bodyIn.code);
    if (bodyIn.redirect) return res.redirect(bodyIn.redirect);
    // 그림을 **보여 달라**는 요청(?w= · ?inline=1) — 바이트로 형식을 확인하고 줄여 준다(services/imageInline).
    //   그림이 아니면 내려받기로 나간다. 캐시 머리글은 위에서 정한 것(no-cache)을 그대로 둔다.
    if ((req.query.w || String(req.query.inline || '') === '1') && isServableImage(file.mime_type, file.file_name)) {
      return require('../services/imageInline').sendImagePreview(req, res, bodyIn, file, {
        cacheId: driveCacheId, cacheControl: null, tag: 'files/download',
        disposition: `inline; filename*=UTF-8''${encodeURIComponent(file.file_name)}`,
      });
    }
    if (!bodyIn.abs) {
      // Drive 첫 다운로드 — 길이(Content-Length)를 실은 스트림. 받는 길에 디스크 캐시에도 쓴다
      //   (services/driveCache). 두 번째부터는 캐시본이 abs 로 와서 아래 로컬 갈래(sendFile)를 탄다.
      require('../services/fileServing').applyFileResponseHeaders(res, file, {
        inline: String(req.query.inline || '') === '1',
        disposition: `inline; filename*=UTF-8''${encodeURIComponent(file.file_name)}`,
      });
      return require('../services/attachmentStorage').sendAttachmentBody(res, bodyIn, 'files/download');
    }
    // ★ 2026-08-24 (Irene: "이메일에 이미지가 첨부된게 너무 늦게 떠") — ?w= 는 위 sendImagePreview 가 줄여 준다.
    //   ?w= 없는 기존 호출(내려받기 등)은 **완전히 그대로** 원본을 받는다.
    // ★ 2026-09-04 — 여기가 `?inline=1` 을 **통째로 무시**하고 있었다.
    //   같은 라우트의 Drive 갈래는 applyFileResponseHeaders 를 부르는데 로컬 갈래만 빠져 있어서,
    //   로컬에 저장된 PDF 는 언제나 `attachment` 로 나갔다 — 앱 안에서 열리지 않는다
    //   (Irene: "pdf 왜 미리보기 안돼?").
    //   판정(안전한 형식만 inline)은 services/fileServing 한 곳이다. 여기서 직접 헤더를 만들면
    //   그 게이트를 우회하게 되고, 실제로 우회하고 있었다.
    require('../services/fileServing').applyFileResponseHeaders(res, file, {
      inline: String(req.query.inline || '') === '1',
      disposition: `inline; filename*=UTF-8''${encodeURIComponent(file.file_name)}`,
    });
    // ★ absPath 가 Drive 캐시본(uploads/.cache/…)일 수 있다 — 점 폴더라 기본 sendFile 은 404. 한 곳에서 내보낸다.
    return require('../services/attachmentStorage').sendAttachmentBody(res, bodyIn, 'files/download');
  } catch (error) {
    next(error);
  }
});

// ─── 큰 PDF 미리보기 — 첫 쪽 그림 (2026-10-23, Fable 설계 판정 DESIGN-CHANGE) ───
// GET /api/files/:businessId/:id/pdf-page?w=  →  image/png (1쪽만)
// Irene: «용량 큰 파일이 있어도 미리보기나 클릭해서 볼 때 굳이 늦게 뜰 이유가 없지 않아?»
//   멤버 미리보기가 50MB PDF 를 통째로 받은 뒤 그렸다. 큰 PDF 는 이 그림을 먼저 보이고, 넘기기·크게 보기 때만 원본(download).
// ★ 권한은 download 와 **같은 미들웨어·같은 조회·같은 술어**(canDownloadFile). 캐시는 renderPdfPage 안에서만 읽는다 —
//   이 라우트에 사전 캐시 조회를 두지 않는다(판정 앞에 캐시가 서면 회수된 사람에게 나간다).
// ★ page 를 받지 않는다 — 넘기기는 원본 iframe 이다. 쪽마다 그리는 표면을 열어 두면 렌더 슬롯(동시 2)만 먹힌다.
//   쪽수 헤더도 없다 — renderPdfPage 의 pages 는 상한(20) 적용값이라 35쪽짜리에 «20쪽» 이 된다.
// ★ 실패(PDF 아님·도구 없음·50MB 초과·암호화·S3)는 전부 404 → 화면이 원본 받기로 떨어진다.
router.get('/:businessId/:id/pdf-page', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const file = await File.findOne({
      where: { id: req.params.id, business_id: req.params.businessId, deleted_at: null }
    });
    if (!file) return errorResponse(res, 'File not found', 404);
    if (!(await canDownloadFile(req.scope, req.user.id, file))) return errorResponse(res, 'forbidden', 403);
    const { effectiveMimeType } = require('../services/filePreview');
    if (String(effectiveMimeType(file.mime_type, file.file_name) || '').toLowerCase() !== 'application/pdf') {
      return errorResponse(res, 'not_found', 404);
    }
    const { snapPreviewWidth } = require('../services/imageResize');
    const out = await require('../services/pdfPagePreview').renderPdfPage(file, 1, snapPreviewWidth(req.query.w));
    if (!out.ok) return errorResponse(res, 'not_found', 404);
    // download 와 같은 손질 — security.js 가 /api/* 에 박은 no-store·Pragma·Expires 를 걷어 304 가 되게.
    //   max-age 는 주지 않는다(회수 즉시 403).
    res.setHeader('Cache-Control', 'private, no-cache');
    res.removeHeader('Pragma');
    res.removeHeader('Expires');
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline; filename="preview"');
    return res.sendFile(out.path, { dotfiles: 'allow' });
  } catch (error) {
    next(error);
  }
});

// ─── #228 드래그 아웃 서명 URL 발급 ───
// POST /api/files/:businessId/:id/drag-url  →  { url, expires_at }
// 인증 필수. 다운로드와 **같은 권한 술어**(canDownloadFile)를 통과해야만 발급한다.
router.post('/:businessId/:id/drag-url', authenticateToken, attachWorkspaceScope(), // audit-exempt: 수명 짧은 서명 URL 을 계산해 돌려줄 뿐 저장하지 않는다
  perUserLimiter('file-drag-url', { windowMs: 60 * 1000, max: 60 }), async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      // ★ 출처별 판정은 services/dragTarget **한 곳**이다. 여기서 표를 직접 보지 않는다 —
      //   보는 순간 발급과 상환의 술어가 두 벌이 되고, 둘은 반드시 갈라진다.
      const t = await require('../services/dragTarget').resolveDragTarget({
        businessId, raw: req.params.id, userId: req.user.id, platformRole: req.user.platform_role,
      });
      if (t.error) return errorResponse(res, t.error, t.code, t.error);
      const exp = Math.floor(Date.now() / 1000) + DRAG_TTL_SEC;
      const parsed = require('../services/dragTarget').parseDragId(req.params.id);
      const sig = dragSig(businessId, t.source, parsed.id, req.user.id, exp);
      return successResponse(res, {
        url: `/api/files/drag/${businessId}/${t.source}-${parsed.id}?u=${req.user.id}&exp=${exp}&sig=${sig}`,
        expires_at: new Date(exp * 1000).toISOString(),
      });
    } catch (err) { next(err); }
  });

// ─── 영상·음성 재생 URL 발급 ───
// POST /api/files/:businessId/:id/media-url  →  { url, expires_at }
// 다운로드와 **같은 권한 술어**(canDownloadFile)를 통과해야만 발급한다.
router.post('/:businessId/:id/media-url', authenticateToken, attachWorkspaceScope(), // audit-exempt: 수명 짧은 재생 URL 을 계산해 돌려줄 뿐 저장하지 않는다
  perUserLimiter('file-media-url', { windowMs: 60 * 1000, max: 120 }), async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const file = await File.findOne({
        where: { id: req.params.id, business_id: businessId, deleted_at: null },
      });
      if (!file) return errorResponse(res, 'File not found', 404);
      if (!(await canDownloadFile(req.scope, req.user.id, file))) {
        return errorResponse(res, 'forbidden', 403);
      }
      if (!isPlayableMedia(file.mime_type)) {
        return errorResponse(res, 'not_playable_media', 400, 'not_playable_media');
      }
      // 외부 노출 게이트 — 공유 링크·드래그 아웃과 같은 기준 (D4 #62)
      if (file.security_level && file.security_level !== 'general') {
        return errorResponse(res, 'security_level_blocks_media', 403, 'security_level_blocks_media');
      }
      // 바이트를 우리가 쥔 파일만 — 외부 스토리지는 Range·MIME 을 보장할 수 없다.
      if (file.storage_provider !== 'planq') {
        return errorResponse(res, 'external_file_not_playable', 400, 'external_file_not_playable');
      }
      const exp = Math.floor(Date.now() / 1000) + MEDIA_TTL_SEC;
      const sig = mediaSig(businessId, file.id, req.user.id, exp);
      return successResponse(res, {
        url: `/api/files/media/${businessId}/${file.id}?u=${req.user.id}&exp=${exp}&sig=${sig}`,
        expires_at: new Date(exp * 1000).toISOString(),
      });
    } catch (err) { next(err); }
  });

// ─── 공유 링크 생성 ───
// POST /api/files/:businessId/:id/share-link  body: { expires_days?: 7|14|30|90 }
// 응답: { share_url, share_token, expires_at }
// 기본 만료 30일. 같은 파일에 다시 요청하면 새 토큰 발급 (이전 링크는 무효화).
router.post('/:businessId/:id/share-link', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const file = await File.findOne({
      where: { id: req.params.id, business_id: req.params.businessId, deleted_at: null }
    });
    if (!file) return errorResponse(res, 'File not found', 404);
    // 볼 수 있는 사람만 밖으로 내보낸다(/:id/share 와 같은 술어).
    {
      const as = require('../middleware/access_scope');
      const sc = await as.getUserScope(req.user.id, file.business_id, req.user.platform_role);
      if (!(await as.canShareFile(sc, req.user.id, file))) return errorResponse(res, 'forbidden', 403);
    }

    if (isDriveLink(file)) return errorResponse(res, 'drive_link_not_shareable', 400, 'drive_link_not_shareable');
    // D4 #62 — 보안등급 게이트: 일반(general) 외 외부 공유 링크 발급 차단
    if (file.security_level && file.security_level !== 'general') {
      return errorResponse(res, 'security_level_blocks_share', 403, 'security_level_blocks_share');
    }

    const expiresDays = [7, 14, 30, 90].includes(Number(req.body?.expires_days))
      ? Number(req.body.expires_days)
      : 30;
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + expiresDays * 86400000);
    const prevHadToken = !!file.share_token;
    await file.update({
      share_token: token,
      share_expires_at: expiresAt,
      share_created_at: new Date(),
    });
    const appUrl = getAppUrl();
    // 사이클 N+59 — audit. 파일 외부 노출 (share token 발급) = 보안 critical
    require('../services/auditService').logAudit(req, {
      action: 'file.share_link_create',
      targetType: 'file',
      targetId: file.id,
      businessId: file.business_id,
      oldValue: { had_previous_token: prevHadToken },
      newValue: {
        file_name: file.file_name,
        expires_days: expiresDays,
        expires_at: expiresAt.toISOString(),
        visibility: file.visibility,
      },
    });
    return successResponse(res, {
      share_token: token,
      share_url: `${appUrl}/api/files/public/${token}/download`,
      expires_at: expiresAt.toISOString(),
      expires_days: expiresDays,
    });
  } catch (err) { next(err); }
});

// ─── 공유 링크 해제 ───
// DELETE /api/files/:businessId/:id/share-link
router.delete('/:businessId/:id/share-link', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const file = await File.findOne({
      where: { id: req.params.id, business_id: req.params.businessId, deleted_at: null }
    });
    if (!file) return errorResponse(res, 'File not found', 404);
    // 끊는 사람도 만들 수 있는 사람과 같은 술어(POST share-link 의 canDownloadFile) — 0-J
    {
      const as = require('../middleware/access_scope');
      const sc = await as.getUserScope(req.user.id, file.business_id, req.user.platform_role);
      if (!(await as.canShareFile(sc, req.user.id, file))) return errorResponse(res, 'forbidden', 403);
    }
    const hadToken = !!file.share_token;
    const prevExpiresAt = file.share_expires_at;
    await file.update({ share_token: null, share_expires_at: null, share_created_at: null });
    // 사이클 N+59 — audit. share revoke (외부 접근 차단)
    require('../services/auditService').logAudit(req, {
      action: 'file.share_link_revoke',
      targetType: 'file',
      targetId: file.id,
      businessId: file.business_id,
      oldValue: { had_token: hadToken, share_expires_at: prevExpiresAt },
      newValue: { file_name: file.file_name },
    });
    return successResponse(res, { ok: true });
  } catch (err) { next(err); }
});

// ─── 대량 다운로드 (ZIP 스트리밍) ───
// POST /api/files/:businessId/bulk-download  body: { ids: ["direct-1", "chat-2", "task-3", ...] }
// composite ID 를 source 별 테이블에서 검색 + 권한 검증 후 ZIP 으로 묶어 스트리밍.
// 지원 source: direct (File), chat (MessageAttachment), task (TaskAttachment).
// post/meeting source 는 후속.
router.post('/:businessId/bulk-download', authenticateToken, checkBusinessAccess, async (req, res, next) => { // audit-exempt: 읽기(ZIP 스트리밍) — 바꾸는 것이 없다
  try {
    const businessId = Number(req.params.businessId);
    const raw = Array.isArray(req.body?.ids) ? req.body.ids : [];
    if (raw.length === 0) return errorResponse(res, 'ids_required', 400);
    if (raw.length > 200) return errorResponse(res, 'too_many_files', 400);

    // composite ID 파싱 — "direct-12", "chat-345", "task-67"
    const parsed = raw.map(s => {
      const m = String(s).match(/^(direct|chat|task)-(\d+)$/);
      return m ? { source: m[1], id: Number(m[2]) } : null;
    }).filter(Boolean);
    if (parsed.length === 0) return errorResponse(res, 'invalid_ids', 400);

    const directIds = parsed.filter(p => p.source === 'direct').map(p => p.id);
    const chatIds = parsed.filter(p => p.source === 'chat').map(p => p.id);
    const taskIds = parsed.filter(p => p.source === 'task').map(p => p.id);

    // D4 #62 — 기밀(confidential) 자료 일괄 내보내기는 관리자(owner/admin)만
    const dlScope = await getUserScope(req.user.id, businessId, req.user.platform_role);
    const canExportConfidential = require('../services/securityLevel').canExportConfidential(dlScope);

    // ★ 2026-10-02 — **항목마다 단건 다운로드와 같은 읽기 검사**를 한다.
    //   여태 business_id 만 보고 묶어 줘서, 같은 워크스페이스 멤버면 남의 개인 파일(L1)·참여 안 한 대화방 첨부·
    //   볼 수 없는 업무 첨부도 id 만 알면 zip 으로 받을 수 있었다. 술어는 단건 라우트와 **같은 함수**다:
    //   File = canDownloadFile · 채팅 = canAccessConversation · 업무 = canAccessTask(+고객 숨김 댓글).
    //   못 보는 것은 **조용히 뺀다**(존재를 알리지 않는다 — 단건은 403/404).
    // ★ 저장소도 단건과 같은 함수(readAttachmentBody)로 읽는다 — 여태 `storage_provider: 'planq'` 로 걸러
    //   Drive 에 있는 첨부(운영 업무 첨부 대부분)가 묶음에서 **말없이 빠졌다.**
    const items = []; // { name, src: {storage_provider, file_path, external_id, business_id} }
    let confidentialSkipped = 0;
    let linksSkipped = 0;   // 드라이브 원본 연결은 묶음에 넣지 않는다 — 몇 개 빠졌는지 머리글로 알린다
    const { canAccessConversation, canAccessTask } = require('../middleware/access_scope');
    const { clientHiddenCommentIds } = require('../services/taskAttachmentAccess');

    // 1) direct = File
    if (directIds.length > 0) {
      const direct = await File.findAll({ where: { id: { [Op.in]: directIds }, business_id: businessId, deleted_at: null } });
      for (const f of direct) {
        if (f.security_level === 'confidential' && !canExportConfidential) { confidentialSkipped++; continue; }
        if (!(await canDownloadFile(dlScope, req.user.id, f))) continue;
        if (isDriveLink(f)) { linksSkipped++; continue; }
        items.push({ name: f.file_name, src: { storage_provider: f.storage_provider, file_path: f.file_path, external_id: f.external_id, business_id: f.business_id } });
      }
    }

    // 2) chat = MessageAttachment — 대화방 접근 판정은 방마다 한 번
    if (chatIds.length > 0) {
      const chats = await MessageAttachment.findAll({
        where: { id: { [Op.in]: chatIds } },
        include: [{ model: Message, attributes: ['id', 'conversation_id', 'is_deleted', 'is_internal', 'is_ai', 'ai_mode_used', 'ai_draft_approved'],
          include: [{ model: Conversation, where: { business_id: businessId } }] }],
      });
      const convOk = new Map();
      const { isVisibleToClient } = require('../utils/messageVisibility');
      for (const a of chats) {
        const conv = a.Message && a.Message.Conversation;
        if (!conv) continue;
        if (!convOk.has(conv.id)) convOk.set(conv.id, await canAccessConversation(req.user.id, conv));
        if (!convOk.get(conv.id)) continue;
        // 고객에게는 고객에게 보이는 메시지의 첨부만 — 단건 내려받기(message_attachments)와 같은 술어
        if (dlScope.isClient && !isVisibleToClient(a.Message)) continue;
        if (isDriveLink(a)) { linksSkipped++; continue; }
        items.push({ name: a.file_name, src: { storage_provider: a.storage_provider, file_path: a.file_path, external_id: a.external_id || a.file_path, business_id: businessId } });
      }
    }

    // 3) task = TaskAttachment — 업무 접근 판정은 업무마다 한 번
    if (taskIds.length > 0) {
      const atts = await TaskAttachment.findAll({ where: { id: { [Op.in]: taskIds }, business_id: businessId } });
      const taskOk = new Map();
      const hiddenByTask = new Map();
      for (const a of atts) {
        if (a.post_id) continue;   // 문서 첨부는 내려받을 바이트가 없다
        if (!taskOk.has(a.task_id)) {
          const task = await Task.findByPk(a.task_id);
          taskOk.set(a.task_id, !!task && await canAccessTask(req.user.id, task, dlScope));
        }
        if (!taskOk.get(a.task_id)) continue;
        if (dlScope.isClient && a.comment_id) {
          if (!hiddenByTask.has(a.task_id)) hiddenByTask.set(a.task_id, await clientHiddenCommentIds(a.task_id));
          if (hiddenByTask.get(a.task_id).has(a.comment_id)) continue;
        }
        if (isDriveLink(a)) { linksSkipped++; continue; }
        items.push({ name: a.original_name, src: { storage_provider: a.storage_provider, file_path: a.file_path, external_id: a.external_id, business_id: a.business_id } });
      }
    }

    // 기밀만 요청했는데 권한 없어 전부 제외된 경우 — 명시적 차단
    if (items.length === 0 && confidentialSkipped > 0) return errorResponse(res, 'confidential_export_admin_only', 403, 'confidential_export_admin_only');
    if (items.length === 0 && linksSkipped > 0) return errorResponse(res, 'drive_link_not_downloadable', 400, 'drive_link_not_downloadable');
    if (items.length === 0) return errorResponse(res, 'no_files', 404);
    if (linksSkipped > 0) res.setHeader('X-Drive-Links-Skipped', String(linksSkipped));
    if (confidentialSkipped > 0) res.setHeader('X-Confidential-Skipped', String(confidentialSkipped));

    const archiver = require('archiver');
    const archive = archiver('zip', { zlib: { level: 6 } });
    const today = new Date().toISOString().slice(0, 10);
    const zipName = `planq-files-${today}.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${zipName}"; filename*=UTF-8''${encodeURIComponent(zipName)}`);
    archive.on('warning', (err) => { if (err.code !== 'ENOENT') console.warn('[bulk-zip] warn', err.message); });
    archive.on('error', (err) => { console.error('[bulk-zip] err', err); try { res.end(); } catch {} });
    archive.pipe(res);

    // 파일명 충돌 방지 — 동명이 있으면 (1), (2) 접미사
    const usedNames = new Map();
    const { readAttachmentBody } = require('../services/attachmentStorage');
    // ★ 하나씩 연다 — Drive 스트림을 200개 한꺼번에 열면 구글 쪽 동시 연결이 터진다.
    //   한 항목이 끝나야(entry) 다음을 연다. 읽지 못한 항목은 건너뛰고 끝에 사유를 남긴다.
    const failed = [];
    for (const it of items) {
      let name = it.name;
      const seen = usedNames.get(it.name) || 0;
      if (seen > 0) {
        const ext = path.extname(name);
        const base = name.slice(0, name.length - ext.length);
        name = `${base} (${seen})${ext}`;
      }
      usedNames.set(it.name, seen + 1);
      const body = await readAttachmentBody(it.src).catch(() => ({ ok: false }));
      if (!body.ok || !body.stream) { failed.push(name); continue; }   // redirect(S3)·실패는 묶지 못한다
      // ★ 원본 스트림을 PassThrough 로 감싼다(Fable 2026-10-02) — 열린 뒤 터지는 스트림(EISDIR·Drive 중간 끊김)을
      //   archiver 에 그대로 주면 그 entry 가 영영 안 닫혀 finalize 가 멈추고 응답이 끝나지 않았다.
      //   오류면 감싼 쪽을 닫아 entry 를 끝내고, 그 파일은 _not_included 에 적는다.
      const { PassThrough } = require('stream');
      const pt = new PassThrough();
      body.stream.on('error', (e) => { console.warn('[bulk-zip] item stream', e.message); failed.push(name); pt.end(); });
      body.stream.pipe(pt);
      await new Promise((resolve) => { archive.once('entry', resolve); archive.append(pt, { name }); });
    }
    if (failed.length) archive.append(`${failed.join('\n')}\n`, { name: '_not_included.txt' });
    await archive.finalize();
  } catch (err) { next(err); }
});

// ─── 내부 API (Python Q Note ↔ Node) — 사이클 O4 ───
// Q Note 의 link-workspace-file 흐름에서 파일 메타·절대경로 조회.
// 인증: INTERNAL_API_KEY 헤더만 (사용자 토큰 없음).
//   ★ 이 경로는 `/api/internal/*` **밖**이라 nginx 의 deny 가 덮지 않는다 — 관문(루프백+키)을
//     미들웨어로 직접 건다. (2026-09-02 보안감사 C-2)
router.get('/internal/:fileId', requireInternalKey, async (req, res, next) => {
  try {
    const fileId = parseInt(req.params.fileId, 10);
    const businessId = req.query.business_id ? parseInt(req.query.business_id, 10) : null;
    // ★ 2026-12-14 (Fable 미팅 준비 검증 FAIL 차단 1) — **누가** 붙이는지(읽는지) 꼭 받는다.
    //   여태 워크스페이스 일치만 봐서 같은 워크스페이스 멤버가 남의 «나만 보기» 파일을 노트에 붙여
    //   원본을 받을 수 있었다. 참조는 «붙일 때 원본 읽기 권한» (공유·참조 규칙 5) — Q file 내려받기와 같은 술어.
    const userId = req.query.user_id ? parseInt(req.query.user_id, 10) : null;
    if (!fileId || !businessId || !userId) return errorResponse(res, 'invalid_params', 400);

    const file = await File.findOne({ where: { id: fileId, business_id: businessId, deleted_at: null } });
    if (!file) return errorResponse(res, 'file_not_found', 404);
    const user = await User.findByPk(userId);
    if (!user || user.status !== 'active') return errorResponse(res, 'forbidden', 403);
    const scope = await getUserScope(userId, businessId, user.platform_role);
    if (!(await canDownloadFile(scope, userId, file))) return errorResponse(res, 'forbidden', 403);
    if (isDriveLink(file)) return errorResponse(res, 'drive_link_not_allowed', 400, 'drive_link_not_allowed');   // 회의 자료는 늘 보관본

    // file_path 가 상대 경로면 uploadDir 기준 절대 경로로 정규화
    let absPath = file.file_path;
    if (absPath && !path.isAbsolute(absPath)) {
      absPath = path.join(__dirname, '..', absPath);
    }
    return successResponse(res, {
      id: file.id, file_name: file.file_name, file_size: Number(file.file_size),
      mime_type: file.mime_type, storage_provider: file.storage_provider,
      absolute_path: absPath,
    });
  } catch (err) { next(err); }
});

// 휴지통 라우터(routes/file_trash.js)가 **같은 술어**를 쓰도록 내보낸다.
//   따로 짜면 갈라진다 — 권한·가시성·보존기간은 한 곳에서만 정의한다.
module.exports = router;
module.exports.canMutateFile = canMutateFile;
module.exports.getOrCreateUsage = getOrCreateUsage;
module.exports.applyMemberDisplayName = applyMemberDisplayName;
module.exports.broadcastFile = broadcastFile;
module.exports.isRestorable = isRestorable;
// ★ 폴더 삭제(routes/file_folders.js)가 「안의 파일도 같이 삭제」를 할 때 **같은 함수**를 쓴다.
//   베껴 쓰면 쿼터 비대칭·Drive 사본 회수·색인 회수가 한쪽에만 남는다 — 이 파일에서만 고쳐지게 둔다.
//   (file_trash.js 가 이미 같은 방식으로 헬퍼를 가져간다.)
module.exports.trashFile = trashFile;
module.exports.flushMirrorRecalls = flushMirrorRecalls;
