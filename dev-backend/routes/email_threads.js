// Q Mail M2 — 인박스 read-only API (사이클 N+75-D 박제)
//
// 라우트:
//   GET    /api/businesses/:bizId/email-threads                 list (필터: folder/account/unread/q/...)
//   GET    /api/businesses/:bizId/email-threads/:id             detail (모든 message + read 마킹)
//   POST   /api/businesses/:bizId/email-threads/:id/mark-read   읽음 처리
//   POST   /api/businesses/:bizId/email-threads/:id/mark-spam   스팸 마킹 (status='spam')
//   POST   /api/businesses/:bizId/email-threads/:id/mark-not-spam  스팸 해제 (→ 'open')
//
// 권한: requireMenu('qmail', 'read'). 멀티테넌트 — 모든 query 에 business_id 강제.
// 응답 표준 (CLAUDE.md): { success, data, pagination? }

const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const { EmailThread, EmailMessage, EmailAttachment, EmailAccount, EmailThreadParticipant, Business, Client, Project, User, File, EmailDraft } = require('../models');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { requireMenu } = require('../middleware/menu_permission');
const { successResponse, errorResponse, parsePagination, paginatedResponse } = require('../middleware/errorHandler');
const { stripEmbeddedImages, extractEmbeddedImage, restoreEmbeddedImages } = require('../services/emailInlineData');
const { applyMemberDisplayName, getMemberNameMap } = require('../services/displayName');
const { sendMail, deliveryFromSendResult } = require('../services/emailSend');
const { inlineMailTableStyles } = require('../services/emailHtmlInline');
const { buildQuote, buildForwardHeader, isolateForwardedHtml } = require('../services/emailQuote');
// 폴더 정의·정렬은 services/mailFolders 가 단일 원천 (리스트 라우트 + 벌크 처리 공용)
const { folderWhere, searchFolderWhere, folderOf, sentOrder, sentViaWhere, normalizeSentVia, receivedOrder, receivedAtAttribute, BULK_FOLDERS } = require('../services/mailFolders');
const { folderOwnershipWhere } = require('../services/mailTodoWhere');
// accessibleAccountIds 도 여기서 온다 — 프라이버시 격리 정의를 두 벌 두지 않는다
const { outgoingIdentityFor, accessibleAccountIds, receivedAddressesOf } = require('../services/mailIdentity');
// 검색 결과의 "왜 걸렸나" (match: { field, snippet }) — 2026-09-11
const { attachMailMatches } = require('../services/mailSearchMatch');
const { mailSearchCondition } = require('../services/mailSearchWhere');
// 2026-10-22 — 읽음은 «사람 × 스레드»(services/mailRead 한 곳). 칸 unread_count 는 읽지 않는다(가드 mailread).
const mailRead = require('../services/mailRead');
// 읽음 신호는 **내 방에만**(Fable C4) — 내 다른 기기만 다시 읽으면 된다. 워크스페이스 방에 쏘면 멤버 전원이 목록을 다시 읽는다.
function emitMyRead(req, businessId, payload) {
  const io = req.app.get('io');
  if (io) io.to(`user:${req.user.id}`).emit('mail:updated', { ...payload, business_id: Number(businessId), read: true });
}

// 발신 별칭 id 파싱 — **0 은 "계정 주소 명시 선택"이고 미지정이 아니다.**
//   `from_alias_id || null` 로 뭉개면 서버가 기본별칭으로 덮어써, 화면은 help@ 를 보여주는데
//   실제 From 은 support@ 로 나간다(표시≠실발신). Fable 게이트가 실 From 헤더로 재현한 사고.
function parseFromAliasId(body) {
  const v = (body || {}).from_alias_id;
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
const { mergeParticipants, selfEmailsForAccount } = require('../services/emailAddress');
const { isEmbedded, isNoiseAttachment } = require('../services/emailAttachments');
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = require('express-rate-limit');
// #221 — LLM 라우트 3종 세트(rate-limit + plan 게이트 + 입력 캡) 중 rate-limit.
//   `ai-suggest` 는 여태 plan 게이트(orchestrator 내부)와 입력 캡만 있고 **per-user rate-limit 이 없었다**
//   — 사용자 1명이 연타로 LLM 비용을 태울 수 있는 상태. 신규 `ai-compose` 와 **양쪽에** 붙인다.
const { perUserDaily } = require('../middleware/costGuard');
const { createAuditLog } = require('../middleware/audit');
const { logAudit, auditDiff } = require('../services/auditService');
const aiDraftLimiter = perUserDaily('mail-ai-draft', { perMin: 10, perDay: 200 });

// 발송 rate-limit (CLAUDE.md 운영안정성 #1 — 외부발송=quota/비용 = per-user 제한).
// 답장·새메일·전달 공용. user.id 기준(IP NAT 우회), 10분 30건.
const emailSendLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ? `qmailsend-u${req.user.id}` : `qmailsend-ip${ipKeyGenerator(req.ip)}`,
  message: { success: false, message: 'rate_limited_email_send' },
});

// HTML → 미리보기 텍스트 — services/mailThreadRows 가 정본(목록 행 만들기와 같은 파일).
const { buildThreadRows, htmlToPreview } = require('../services/mailThreadRows');

// 실시간 broadcast — services/mailBroadcast 가 정본 (뱃지 갱신 신호까지 한 곳에서).
const { broadcastMail } = require('../services/mailBroadcast');

// attachment_file_ids → nodemailer attachments + 검증된 File rows (멀티테넌트 + 물리 존재)
//   ★ 2026-09-27 — **보내는 사람이 볼 수 있고 밖으로 내보내도 되는 파일만.** 전에는 워크스페이스만 봐서
//     남의 «나만 보기»·대외비 파일 id 를 넣으면 외부로 발송됐다(본문 이미지는 이미 등급을 보고 있었다).
//     하나라도 안 되면 `denied` — 호출부가 발송 전체를 거절한다(일부만 빼고 보내면 사용자가 모른다).
//     `trustedIds` 는 전달할 때 **원본 메일의 첨부**다 — 그 메일에 접근할 수 있다는 것을 호출부가 이미 확인했다.
async function resolveAttachments(fileIds, businessId, user, trustedIds = []) {
  if (!Array.isArray(fileIds) || !fileIds.length) return { atts: [], files: [] };
  const files = await File.findAll({
    where: { id: { [Op.in]: fileIds.map(Number) }, business_id: businessId, deleted_at: null },
  });
  const trusted = new Set(trustedIds.map(Number));
  const { canUserSeeFile } = require('../middleware/imageViewer');
  const { blocksExternalShare } = require('../services/securityLevel');
  for (const f of files) {
    if (trusted.has(Number(f.id))) continue;
    if (!user || !(await canUserSeeFile(user.id, user.platform_role, f)) || blocksExternalShare(f)) return { atts: [], files: [], denied: true };
  }
  const atts = files
    .map(f => {
      const abs = path.isAbsolute(f.file_path) ? f.file_path : path.join(__dirname, '..', f.file_path);
      return { filename: f.file_name, path: abs, contentType: f.mime_type || undefined, _exists: fs.existsSync(abs) };
    })
    .filter(a => a._exists)
    .map(({ _exists, ...a }) => a);
  return { atts, files };
}



// ─────────────────────────────────────────────
// GET list — 인박스 / 폴더별
// ─────────────────────────────────────────────
router.get('/:businessId/email-threads',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const { folder, account_id, client_id, project_id, label, unread, starred, q } = req.query;
      const { limit, page, offset } = parsePagination(req, { defaultLimit: 50, maxLimit: 200 });

      // ★ 2026-09-15 — **검색어가 있으면 폴더를 넘는다** (Irene: "검색해도 이 이름이 안 나와").
      //   확인권장에 서서 검색하면 답변필요·전체에 있는 메일이 안 나왔다. 사용자가 검색창에
      //   치는 순간 원하는 것은 «이 폴더 안에서» 가 아니라 «내 메일에서» 다.
      //   스팸만은 넘지 않는다(그 폴더에 있을 때만 그 안에서) — 범위 규칙은
      //   services/mailFolders.searchFolderWhere 한 곳이다.
      //   계정 격리(account_id)는 아래에서 따로 걸리므로 이 완화로 남의 메일이 새지 않는다.
      const hasQuery = !!(q && String(q).trim());
      const where = {
        business_id: businessId,
        ...(hasQuery
          ? searchFolderWhere(folder, req.user.id, businessId)
          : folderWhere(folder, req.user.id, businessId)),
      };
      // 프라이버시 격리 — 접근 가능한 계정으로만 제한 (개인 메일 격리)
      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      if (!acctIds.length) return paginatedResponse(res, [], 0, { limit, page, offset });
      if (account_id) {
        const reqId = Number(account_id);
        if (!acctIds.includes(reqId)) return paginatedResponse(res, [], 0, { limit, page, offset });
        where.account_id = reqId;
      } else {
        where.account_id = { [Op.in]: acctIds };
      }
      // «답변 필요» 폴더 = 내 할 일(귀속) — 답변 담당 > 메일함 책임자 > 전원 (services/mailTodoWhere 한 곳 · 2026-11-10 Fable).
      //   확인필요·메뉴 배지와 같은 술어. 일괄 처리(resolveBulkTargetIds)도 같은 함수를 부른다. Op.and 안에 — 최상위 키를 덮지 않게.
      {
        const own = await folderOwnershipWhere(folder, hasQuery, businessId, req.user.id, account_id ? [Number(account_id)] : acctIds);
        if (own) where[Op.and] = [...(where[Op.and] || []), own];
      }
      // 별칭별 보기 — "support@ 로 온 것만" 처럼 우리 쪽 수신 주소로 좁힌다.
      //   계정 격리(위 account_id 조건) 안에서만 동작하므로 남의 개인 메일이 새지 않는다.
      if (req.query.received_at) {
        where.received_at_email = String(req.query.received_at).toLowerCase().slice(0, 255);
      }
      // assigned/following 폴더 — 본인 participant 가 달린 thread 로 제한
      if (!hasQuery && (folder === 'assigned' || folder === 'following')) {
        const pcol = folder === 'assigned' ? 'is_assigned' : 'is_following';
        const parts = await EmailThreadParticipant.findAll({ where: { user_id: req.user.id, [pcol]: true }, attributes: ['thread_id'] });
        const tids = parts.map(p => p.thread_id);
        if (!tids.length) return paginatedResponse(res, [], 0, { limit, page, offset });
        where.id = { [Op.in]: tids };
      }
      if (client_id) where.client_id = Number(client_id);
      if (project_id) where.project_id = Number(project_id);
      // 라벨(태그) 필터 — labels 는 JSON 배열. 사용자 입력이라 이스케이프 후 JSON_CONTAINS.
      if (label && String(label).trim()) {
        const lb = String(label).trim().slice(0, 50);
        where[Op.and] = [
          ...(where[Op.and] || []),
          sequelize.literal(`JSON_CONTAINS(\`labels\`, ${sequelize.escape(JSON.stringify(lb))})`),
        ];
      }
      if (String(unread) === 'true') where[Op.and] = [...(where[Op.and] || []), mailRead.unreadForWhere(req.user.id)];
      if (String(starred) === 'true') where.is_starred = true;
      // #449 — 「문의 후보만」(수동 모드에서 자동 기준에만 드는 메일). 판정은 상담 유입과 **같은 함수**의 캐시다.
      //   ★ id 조건은 Op.and 안에 넣는다 — assigned/following 의 where.id 를 덮어쓰지 않게.
      //   판정을 못 하면 400 이 아니라 빈 목록 + meta 로 알린다(부가 필터 하나 때문에 메일함이 깨지면 안 된다).
      let inquiryUnavailable = false;
      if (String(req.query.inquiry) === '1') {
        const sets = await require('../services/mailInquiryTag').inquirySets(businessId, req.user.id);
        if (!sets) { inquiryUnavailable = true; }
        const ids = sets ? [...sets.candidates] : [];
        if (!ids.length) return res.json({ success: true, data: [], pagination: { total: 0, limit, page, offset, has_more: false }, meta: { inquiry_unavailable: inquiryUnavailable } });
        where[Op.and] = [...(where[Op.and] || []), { id: { [Op.in]: ids } }];
      }
      // 보낸메일함 «어디서 보냈나» — planq(PlanQ 에서 보냄) / other(Gmail·다른 앱·AI 등에서 보냄). 술어는 services/mailFolders 한 곳.
      //   ★ id 조건은 Op.and 안에 — sent 폴더 자체의 where.id(보낸 것이 있는 스레드)를 덮어쓰지 않게.
      const sentVia = folder === 'sent' ? normalizeSentVia(req.query.sent_via) : null;
      if (sentVia) where[Op.and] = [...(where[Op.and] || []), sentViaWhere(sentVia, businessId)];
      // 풀텍스트 — subject + last_message_preview + 메시지(본문·제목·보낸사람)
      // #212 — 공백은 토큰 구분자. "wordpress org" 는 두 토큰이 각각 어딘가에 있으면 매칭(AND).
      //        옛 동작(공백 포함 단일 LIKE)은 "wordpress.org" 같은 실제 문자열을 못 찾았다.
      // 검색 조건·관련도 정렬은 services/mailSearchWhere 한 벌 — AI 앱 search_mail 과 같은 함수(2026-10-04 이동, 동작 무변경).
      //   계정 격리는 위 where.account_id 가 이미 걸었다(그 함수는 격리를 걸지 않는다).
      const search = mailSearchCondition(q, businessId);
      if (search) {
        where[Op.and] = [...(where[Op.and] || []), search.cond];
        // ★ 사람의 메일 목록은 검색해도 **날짜순** 그대로다 (2026-12-01 Irene: "왜 전체 메일 검색하면
        //   날짜별로 안나오고 뒤죽박죽이야?"). 관련도 우선(제목>보낸사람>본문)을 목록에 걸면 11-25 본문 일치가
        //   10-28 제목 일치 아래로 내려가 날짜가 섞여 보인다. 왜 걸렸는지는 행의 match(«본문에서 찾음»)가 알려 준다.
        //   관련도는 몇 건만 고르는 AI search_mail·통합 검색(services/searchScope)에서만 쓴다.
      }

      const { rows, count } = await EmailThread.findAndCountAll({
        // 멀티테넌트 — where 는 위에서 business_id 로 구성되지만 호출 지점에도 명시한다.
        //   검색 블록이 길어지며 조건이 눈에서 멀어졌다(가드가 잡았다). 중복이지만 실제 제약이라 안전하다.
        where: { ...where, business_id: businessId },
        include: [
          // ★ owner_user_id 를 같이 내린다 — 프론트가 **이 스레드가 개인메일인지** 목록 조회 없이
          //   바로 알 수 있어야 한다. 목록에 의존하면 로딩 경합에서 "모름" 이 되고, 그때
          //   개인메일 본문 이미지가 워크스페이스 등급으로 저장될 수 있다(#378 후속).
          //   값 자체는 노출돼도 안전하다 — 이 스레드는 이미 본인만 볼 수 있는 것이다(위 필터).
          { model: EmailAccount, attributes: ['id', 'email', 'display_name', 'owner_user_id', 'responsible_user_id'], required: false },
          { model: Client, attributes: ['id', 'display_name', 'company_name'], required: false },
          { model: Project, attributes: ['id', 'name', 'color'], required: false },
        ],
        // 보낸메일함은 **내가 보낸 시각** 순이어야 한다 (#262) — 상대 수신 시각(last_message_at)이
        //   섞이면 "내가 방금 보낸 메일"이 옛 답장 아래로 내려간다.
        //   파생 컬럼(last_outbound_at)을 두지 않고 상관 서브쿼리로 푼다: outbound 쓰기 경로가
        //   reply·compose·forward 3곳 + 향후 IMAP Sent 동기화까지 있어 컬럼은 조용히 어긋난다
        //   (memory feedback_dual_column_authority_write_side). 인덱스 email_messages_thread_time 이 받쳐 준다.
        //   받은 메일 폴더는 **받은 시각** 순이다 — 내가 답장해도 자리가 움직이지 않는다(services/mailFolders receivedOrder).
        // unread_count 는 **보는 사람 기준 0/1** 로 갈아 끼운다(services/mailRead — 키 이름은 그대로).
        attributes: {
          exclude: ['unread_count'],
          include: [...(folder === 'sent' ? [] : [receivedAtAttribute()]), mailRead.unreadAttribute(req.user.id)],
        },
        order: folder === 'sent' ? sentOrder(sentVia) : receivedOrder(),
        limit, offset,
        distinct: true,
      });

      // 행 만들기(보낸 사람·보낸메일 기준·첨부 수·이름 해석·답 기다리는 미리보기)는 services/mailThreadRows 한 벌 —
      //   «이 주소와 오간 메일»(routes/email_addresses)도 같은 함수를 쓴다(2026-10-20 — 그쪽은 날 행을 줘서 «(unknown)» 이었다).
      const data = await buildThreadRows(rows, { folder, businessId, sentVia, q: hasQuery ? q : null });

      // 「문의」 표시 — 판정은 Q sale 유입과 **같은 함수**다(`saleInbox.classifyMailThreads`).
      //   여기서 키워드로 다시 가르지 않는다. 실패해도 목록은 그대로 나간다(아래 검색 강조와 같은 방침).
      await require('../services/mailInquiryTag')
        .attachInquiryFlag(data, { businessId, userId: req.user.id })
        .catch((err) => { console.error('[email-threads] inquiry tag err:', err.message); });

      // 2026-09-11 — "왜 이 메일이 검색에 걸렸나". 행마다 match: { field, snippet }.
      //   이 페이지 행(= 위 계정 격리를 통과한 스레드)만 본다. 규칙·쿼리는 services/mailSearchMatch.
      //   설명을 못 만들어도 목록은 그대로 나가야 한다 — 실패는 로그만 남기고 match 없이 보낸다.
      if (q && String(q).trim() && data.length > 0) {
        await attachMailMatches(data, { query: String(q).trim().slice(0, 100), businessId })
          .catch((err) => { console.error('[email-threads] search match err:', err.message); });
      }

      return paginatedResponse(res, data, count, { limit, page, offset });
    } catch (err) { next(err); }
  }
);

// ─── 첨부를 이 워크스페이스 자료로 저장 ───────────────────────────────
// POST /api/businesses/:businessId/email-attachments/:attachmentId/save-to-library
//
// Irene 2026-09-20: *"메일에 첨부된것도 굳이 따로 저장할 필요 없어. 다운로드나 이 워크스페이스에
// 저장하기가 있으면 어때?"* — 메일 첨부는 이제 Q file 목록에 **자동으로 들어가지 않는다**.
// 필요한 것만 사람이 올린다.
//
// ★ 바이트를 다시 쓰지 않는다. 첨부의 실체인 `files` 행을 근거로 **새 File 행**을 만들되
//   `file_path` 와 `content_hash` 를 그대로 물려받고 원본의 `ref_count` 를 올린다.
//   (업로드 경로의 dedup 과 같은 규칙 — 삭제는 ref_count 0 일 때만 물리 파일을 지운다.)
// ★ 그래서 스토리지 사용량도 늘지 않는다 — 같은 바이트다.
// ★ 새 행은 `email_attachments` 에 걸리지 않으므로 목록 제외 술어에 안 잡힌다.
//   즉 «저장했다» 가 곧 «Q file 에 보인다» 이고, 판정이 한 곳(파생)뿐이다.
router.post('/:businessId/email-attachments/:attachmentId/save-to-library',
  authenticateToken, checkBusinessAccess, async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const att = await EmailAttachment.findByPk(Number(req.params.attachmentId));
      if (!att || !att.file_id) return errorResponse(res, 'attachment_not_found', 404);
      const src = await File.findOne({ where: { id: att.file_id, business_id: businessId, deleted_at: null } });
      if (!src) return errorResponse(res, 'attachment_not_found', 404);
      // ★ 권한은 **다운로드와 같은 술어**다. 볼 수 있는 사람만 저장할 수 있다 —
      //   여기만 느슨하면 개인 메일(L1) 첨부를 남이 워크스페이스로 끌어올릴 수 있다.
      // ★ 이 파일에는 `attachWorkspaceScope` 가 없다 — scope 를 여기서 만든다.
      //   (없는 미들웨어를 썼다가 서버가 기동에 실패했다. import 를 눈으로 확인할 것.)
      const { canAccessFileByLevel, getUserScope } = require('../middleware/access_scope');
      const scope = await getUserScope(req.user.id, businessId, req.user.platform_role);
      if (!(await canAccessFileByLevel(req.user.id, src, scope))) {
        return errorResponse(res, 'forbidden', 403);
      }
      // 이미 저장해 둔 것이 있으면 그것을 돌려준다(누를 때마다 쌓이지 않게).
      const existing = await File.findOne({
        where: { business_id: businessId, content_hash: src.content_hash, deleted_at: null,
          id: { [Op.ne]: src.id } },
        order: [['id', 'ASC']],
      });
      if (existing) return successResponse(res, { id: existing.id, file_name: existing.file_name, already: true });

      const copy = await File.create({
        business_id: businessId,
        uploader_id: req.user.id,
        file_name: src.file_name,
        file_path: src.file_path,        // 같은 바이트를 가리킨다
        file_size: src.file_size,
        mime_type: src.mime_type,
        storage_provider: src.storage_provider,
        external_id: src.external_id || null,
        content_hash: src.content_hash,
        project_id: null,
        folder_id: null,
        // ★ 개인 메일(L1) 첨부라도 **저장하는 순간은 사람이 고른 행위**다. 기본은 워크스페이스 공개(L3)로
        //   두되, 원본이 개인(L1)이면 그대로 개인으로 둔다 — 저장이 «공개» 를 뜻하면 안 된다.
        visibility: src.visibility === 'L1' ? 'L1' : 'L3',
        vlevel: src.visibility === 'L1' ? 'L1' : 'L3',
      });
      await src.increment('ref_count');
      // ★ 감사 기록은 **단일 입구**로 쓴다(services/auditService). `AuditLog.create` 를 직접
      //   부르면 마스킹·보관기간 스탬프를 건너뛰고, 가드 `auditentry` 가 바로 잡아낸다.
      require('../services/auditService').logAudit(req, {
        action: 'file.save_from_mail', targetType: 'file', targetId: copy.id,
        businessId, newValue: { from_attachment_id: att.id, file_name: copy.file_name },
      });
      return successResponse(res, { id: copy.id, file_name: copy.file_name, already: false }, 'saved', 201);
    } catch (err) { next(err); }
  });

// ─────────────────────────────────────────────
// mail-outgoing-identity — 이 발송에 **실제로** 붙을 발신자·서명 (#262)
//
//   Irene: "메일 보낼 때 서명이 팀서명과 개인서명 뭐가 붙는지도 모르고 알 수도 없어."
//   서명은 발송 시점에 emailSend 가 별칭 > 계정 > 워크스페이스 순으로 고른다 — 화면엔 그 결과가
//   전혀 안 보였다. 여기서 **sendMail 과 같은 함수**(resolveOutgoingIdentity)로 계산해 내려준다.
//   같은 함수가 아니면 미리보기와 실발송이 어긋나고, 그건 "표시≠실발신" 사고다.
//
//   thread_id 를 받는 이유: 답장은 별칭을 사용자가 고른 게 아니라 **받은 주소**로 자동 결정된다
//   (resolveSender ②). alias 파라미터만 받으면 답장 미리보기가 실제와 달라진다 (Fable 지적).
//
//   ★ GET 판은 **삭제했다**(2026-09-18). 본문을 못 실어 같은 질문에 다른 답을 주는 두 번째 문이었다
//     — 같은 답장에 GET=ko / POST=en 이 나왔다(Fable 실측). 부르는 화면도 없었다.
// ─────────────────────────────────────────────
// POST mail-outgoing-identity — 같은 계산이지만 **작성 중인 본문을 바디로** 받는다.
//   ★ GET 쿼리로 보내면 한글은 1자=9바이트라 **1,250자쯤에서 414/431** 이 나고,
//     화면은 응답 실패를 `setIdent(null)` 로 처리해 **서명 배지가 통째로 사라졌다**(Fable 실측).
//   ★ 그리고 원본 HTML 을 그대로 받아 **발송과 같은 함수**로 텍스트화한다 —
//     화면이 자체 stripHtml 로 2,000자만 잘라 보내던 탓에 장문 이중언어에서 판정이 갈렸다.
router.post('/:businessId/mail-outgoing-identity', // audit-exempt: 발신자·서명 미리보기 계산 — 저장하지 않는다
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const b = req.body || {};
      const out = await outgoingIdentityFor({
        businessId: Number(req.params.businessId),
        userId: req.user.id,
        accountId: b.account_id ? Number(b.account_id) : null,
        threadId: b.thread_id ? Number(b.thread_id) : null,
        fromAliasId: parseFromAliasId(b),
        // 사용자가 쓴 부분만 — 전달 원문·인용문은 호출부가 빼서 보낸다(발송과 같은 규칙).
        // ★ **자르지 않는다.** 200k 에서 자르니 `<img src="data:…` 중간이 끊겨 닫히지 않은 태그가
        //   남고, htmlToText 의 태그 제거가 안 먹어 **base64 가 영문자로 세어졌다**(Fable 실측).
        //   양쪽이 같은 자리에서 자르지 않을 바에는 자르지 않는 것이 맞다(express 10mb 상한이 있다).
        bodyHtml: String(b.body_html || ''),
        // 답장(thread_id)이면 비워 둔다 — 서버가 `Re: 원제목` 을 만든다.
        // ★ **자르지 않는다.** 여기만 300자로 자르고 발송은 안 잘라, 386자 제목에서
        //   «미리보기 en / 실발송 ko» 가 났다(Fable 실측). 제목은 detectLang 입력일 뿐 저장하지 않는다.
        //   같은 값의 공식이 두 벌이면 이미 갈라져 있다.
        subject: String(b.subject || ''),
      });
      if (out.error) return errorResponse(res, out.error, out.status);
      return successResponse(res, out.data);
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────
// GET mail-accounts — 폴더트리용 접근 가능 계정 (회사 공용 + 본인 개인) + 계정별 unread
//   :id 충돌 방지 위해 별도 literal 경로 사용 (express literal 우선)
// ─────────────────────────────────────────────
router.get('/:businessId/mail-accounts',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const accts = await EmailAccount.findAll({
        where: {
          business_id: businessId, is_active: true,
          [Op.or]: [{ owner_user_id: null }, { owner_user_id: req.user.id }],
        },
        attributes: ['id', 'email', 'display_name', 'owner_user_id', 'responsible_user_id'],
        order: [['owner_user_id', 'ASC'], ['created_at', 'ASC']],
      });
      const ids = accts.map(a => a.id);
      const unreadMap = {};
      if (ids.length) {
        // 계정별 «나에게 안 읽은 스레드 수»(services/mailRead — 옛 SUM(unread_count) 은 메시지 수·공용 읽음이었다)
        const rows = await EmailThread.findAll({
          where: { [Op.and]: [{ business_id: businessId, account_id: { [Op.in]: ids } }, mailRead.unreadForWhere(req.user.id)] },
          attributes: ['account_id', [sequelize.fn('COUNT', sequelize.col('EmailThread.id')), 'unread']],
          group: ['account_id'],
        });
        rows.forEach(r => { unreadMap[r.account_id] = Number(r.get('unread')) || 0; });
      }
      const data = accts.map(a => ({
        id: a.id,
        email: a.email,
        display_name: a.display_name,
        is_personal: a.owner_user_id != null,
        // 회사 공용 메일함 책임자(지정 시) — 계정 고르기 라벨에 «책임 이름» 을 붙인다
        responsible_user_id: a.owner_user_id == null ? (a.responsible_user_id ?? null) : null,
        unread: unreadMap[a.id] || 0,
      }));
      return successResponse(res, data);
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────
// GET detail — 스레드의 모든 message + 첨부
// ─────────────────────────────────────────────
router.get('/:businessId/email-threads/:id',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      let id = Number(req.params.id);

      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      const loadThread = (tid) => EmailThread.findOne({
        where: { id: tid, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
        include: [
          // ★ owner_user_id 를 같이 내린다 — 프론트가 **이 스레드가 개인메일인지** 목록 조회 없이
          //   바로 알 수 있어야 한다. 목록에 의존하면 로딩 경합에서 "모름" 이 되고, 그때
          //   개인메일 본문 이미지가 워크스페이스 등급으로 저장될 수 있다(#378 후속).
          //   값 자체는 노출돼도 안전하다 — 이 스레드는 이미 본인만 볼 수 있는 것이다(위 필터).
          { model: EmailAccount, attributes: ['id', 'email', 'display_name', 'owner_user_id', 'responsible_user_id'], required: false },
          { model: Client, attributes: ['id', 'display_name', 'company_name', 'invite_email', 'sales_stage'], required: false },
          { model: Project, attributes: ['id', 'name', 'color'], required: false },
        ],
      });
      let thread = await loadThread(id);
      // 합쳐진 스레드의 옛 번호 — 알림·메일로 이미 나간 링크가 새 스레드를 연다(services/mailThreadRedirect).
      //   같은 접근 판정(계정 격리)을 새 번호에 다시 건다. 화면은 redirected_from 을 보고 주소를 바꾼다.
      let redirectedFrom = null;
      if (!thread) {
        const nid = await require('../services/mailThreadRedirect').resolveThreadRedirect(businessId, id);
        if (nid) {
          thread = await loadThread(nid);
          if (thread) { redirectedFrom = id; id = nid; }
        }
      }
      if (!thread) return errorResponse(res, 'thread_not_found', 404);

      const messages = await EmailMessage.findAll({
        where: { thread_id: id, business_id: businessId },
        include: [{
          model: EmailAttachment,
          as: 'attachments',
          required: false,
        }],
        order: [['sent_at', 'ASC'], ['id', 'ASC']],
      });
      // 운영 #220 — "팀메일이면 다른 담당자가 보내도 [나] 라고만 나오는데 누가 보냈는지 알 수 없어?"
      //   sent_by_user_id 는 처음부터 기록돼 있었는데 직렬화에서 빠져 화면에 도달한 적이 없다.
      //   표시명은 워크스페이스 프로필 우선(BusinessMember.name → User.name) — 목록 표시명 규칙과 동일.
      //   2026-10-21 — 보낸메일함을 IMAP 으로 가져온 메일(sent_by_user_id 없음)은 보낸 주소로 멤버를 찾는다.
      //   판정은 services/mailSender 한 곳. 확인 안 된 것은 null(화면이 «나» 로 쓰지 않는다).
      const senderMap = await require('../services/mailSender').resolveOutboundSenders(
        businessId, thread.EmailAccount ? thread.EmailAccount.get({ plain: true }) : null,
        messages.map(m => ({ id: m.id, direction: m.direction, from_email: m.from_email, sent_by_user_id: m.sent_by_user_id })),
      );

      // M3-B — 담당/팔로우 상태 (EmailThreadParticipant)
      const parts = await EmailThreadParticipant.findAll({
        where: { thread_id: id },
        include: [{ model: User, attributes: ['id', 'name'], required: false }],
      });
      const assignedP = parts.find(p => p.is_assigned);
      const myP = parts.find(p => p.user_id === req.user.id);

      // 2026-10-22 — «누가 읽고 누가 답했나»(공용 메일함만 · 개인은 주인 혼자라 그리지 않는다).
      //   명단 = 이 계정을 지금 볼 수 있는 멤버(services/mailRead.audienceOf). 답장 = 확인된 보낸 멤버만(senderMap).
      let readStatus = null;
      if (thread.EmailAccount && !thread.EmailAccount.owner_user_id) {
        try {
          const audience = await mailRead.audienceOf(businessId, thread.EmailAccount);
          const readers = await mailRead.readersOf(thread, audience);
          const lastInboundAt = (() => {
            const m = messages.find(x => x.id === thread.last_inbound_message_id);
            return m ? new Date(m.sent_at).getTime() : 0;
          })();
          const repl = new Map();
          for (const m of messages) {
            if (m.direction !== 'outbound') continue;
            const s = senderMap.get(m.id);
            if (!s || !s.user_id) continue;
            const at = m.sent_at ? new Date(m.sent_at).getTime() : 0;
            const prev = repl.get(s.user_id);
            if (!prev || at > prev.at || (at === prev.at && m.id > prev.mid)) repl.set(s.user_id, { user_id: s.user_id, name: s.name || null, at, mid: m.id });
          }
          readStatus = {
            readers,
            repliers: [...repl.values()].sort((a, b) => (b.at - a.at) || (b.mid - a.mid)).map(r => ({
              user_id: r.user_id, name: r.name, replied_at: r.at ? new Date(r.at).toISOString() : null,
              after_last_inbound: !!(lastInboundAt && r.at >= lastInboundAt),
            })),
          };
        } catch (e) { console.warn('[mail detail readStatus]', e.message); }
      }
      // 답변 업무(services/mailReplyTask) — 담당 칩이 업무 상태를 같이 보인다. 없는 업무 = 없음.
      let replyTask = null;
      if (thread.reply_task_id) {
        const { Task } = require('../models');
        const tk = await Task.findOne({ where: { id: thread.reply_task_id, business_id: businessId }, attributes: ['id', 'status', 'assignee_id', 'due_date'] }).catch(() => null);
        if (tk) replyTask = { id: tk.id, status: tk.status, assignee_id: tk.assignee_id, due_date: tk.due_date };
      }

      const tj = thread.toJSON();
      return successResponse(res, {
        id: tj.id,
        ...(redirectedFrom ? { redirected_from: redirectedFrom } : {}),
        subject: tj.subject,
        status: tj.status,
        reply_needed: tj.reply_needed,
        reply_needed_reason: tj.reply_needed_reason,
        rule_id: tj.rule_id || null,
        uncertain_reason: tj.uncertain_reason,
        spam_score: tj.spam_score,
        triage: tj.triage,
        ai_summary: tj.ai_summary,
        ai_summary_at: tj.ai_summary_at,
        is_starred: tj.is_starred,
        // #384 — 상세는 필드를 **명시 나열**한다. 여기 안 적으면 목록엔 있는데 상세엔 없어서
        //   화면이 현재 설정을 못 그리고 매번 기본값으로 보인다(실측으로 드러남).
        follow_up_days: tj.follow_up_days ?? null,
        // 업체 스팸함에서 가져온 스레드인가 — 화면이 «Gmail·네이버에서도 스팸 해제해 주세요» 를 말하는 근거
        spam_origin: tj.spam_origin || null,
        triage_criterion: tj.triage_criterion || null,
        // 사칭 판정 — 상세 안내 줄이 신호별 «왜» 를 말한다(원문 없이 코드·호스트·코드포인트만).
        impersonation: tj.impersonation && tj.impersonation.level ? {
          level: tj.impersonation.level, signals: (tj.impersonation.signals || []).slice(0, 20),
          known: !!tj.impersonation.known, released: !!tj.impersonation.released_at,
          trust_candidate: require('../services/mailTrustedDomains').candidateOf(tj.impersonation),
        } : null,
        // 보는 사람 기준(services/mailRead) — 옛 공용 칸을 읽지 않는다
        unread_count: mailRead.isUnreadFor(thread, myP || null) ? 1 : 0,
        // «안 읽음으로 표시»(나만) — 화면이 자동 읽음을 가리는 데 쓴다 · 받은 메일이 있어야 표시할 수 있다(docs/QMAIL_MARK_UNREAD_DESIGN.md §5)
        marked_unread: mailRead.isMarkedUnread(myP || null),
        can_mark_unread: !!thread.last_inbound_message_id,
        message_count: tj.message_count || 0,
        labels: tj.labels || [],
        read_status: readStatus,
        reply_task: replyTask,
        assignee_user_id: assignedP ? assignedP.user_id : null,
        assignee_name: assignedP && assignedP.User ? assignedP.User.name : null,
        my_following: !!(myP && myP.is_following),
        last_message_at: tj.last_message_at,
        account: tj.EmailAccount,
        client: tj.Client,
        project: tj.Project,
        messages: messages.map(m => {
          const mj = m.toJSON();
          // ★ 본문에 박힌 base64 이미지를 떼어낸다. DB 는 그대로 두고 **응답에서만** 바꾼다.
          //   메일 본문의 97~100% 가 이 덩어리라(실측), 이걸 빼면 스레드 응답이 2MB → 수십 KB 가 된다.
          //   실제 바이트는 프론트가 **펼친 메시지 것만** 따로 받아간다(useInlineCidImages 경로 재사용).
          const strip = stripEmbeddedImages(mj.body_html);
          // 사칭 격리본은 링크를 죽여서 보낸다(글자만) — 경고만 뜬 메일은 그대로(docs/MAIL_IMPERSONATION_DESIGN.md §3).
          const bodyOut = tj.status === 'spam' && tj.spam_origin === 'impersonation'
            ? require('../services/mailImpersonation').disarmLinks(strip.html) : strip.html;
          return {
            id: mj.id,
            direction: mj.direction,
            from_email: mj.from_email,
            from_name: mj.from_name,
            to_emails: mj.to_emails,
            cc_emails: mj.cc_emails,
            // 숨은참조 — 우리가 보낸 메일에만 있다(받은 메일엔 원래 안 실려 온다). 이 대화를 볼 수 있는 멤버에게만 가는 응답이다.
            bcc_emails: mj.direction === 'outbound' ? (mj.bcc_emails || null) : null,
            subject: mj.subject,
            body_html: bodyOut,
            body_text: mj.body_text,
            sent_at: mj.sent_at,
            is_read: mj.is_read,
            // #220 — 이 메일을 우리 쪽에서 누가 보냈는지. inbound 면 null.
            sent_by_user_id: mj.direction === 'outbound' ? (mj.sent_by_user_id || null) : null,
            sent_by_name: mj.direction === 'outbound' && mj.sent_by_user_id
              ? ((senderMap.get(mj.id) || {}).name || null) : null,
            // 표시용 «보낸 멤버» — PlanQ 에서 보냈거나(planq) 보낸 주소가 멤버 주소(address). 모르면 null.
            sender_user_id: (senderMap.get(mj.id) || {}).user_id || null,
            sender_name: (senderMap.get(mj.id) || {}).name || null,
            sender_source: (senderMap.get(mj.id) || {}).source || null,
            // 저장된 번역 { ko: '…' } — 화면은 접어 두고 «번역 보기» 로 연다(AI 를 다시 부르지 않는다).
            translations: require('../services/mailTranslate').savedTranslations(mj.translations),
            // 발송 상태 — outbound 만 의미 있다. 'sent' 는 SMTP 250 accept 까지이고
            //   수신자 메일함 도착 보증이 아니다. 'suppressed'(서버 발송 정지)를 'sent' 로 뭉개지 않는다.
            delivery_status: mj.direction === 'outbound' ? mj.delivery_status : null,
            delivery_error: mj.direction === 'outbound' ? (mj.delivery_error || null) : null,
            // inline 이미지(cid)는 본문에 속하므로 첨부 목록에서 제외. 모델 필드명(filename/size_bytes) 정정 +
            //   file_id 를 내려줘야 프론트가 다운로드 가능(여태 file_name/file_size 오필드라 'undefined (NaN KB)' + 다운로드 불가 회귀).
            // #215 — 판정 권위를 `is_inline` 컬럼에서 **본문 cid 참조**로 옮겼다. 옛 로직은 Content-ID 가 붙었다는
            //   이유만으로 숨겨서 첨부 66%(부가세 납부서·매입매출장·영수증 포함)가 화면에서 사라져 있었다.
            //   컬럼을 안 보므로 옛 데이터도 백필 없이 즉시 정상화된다. + 기계 파트(반송 헤더 등) 노이즈 제거.
            attachments: (mj.attachments || [])
              .filter(a => !isEmbedded(a.content_id, mj.body_html) && !isNoiseAttachment(a.mime_type))
              .map(a => ({
                id: a.id,
                file_id: a.file_id,
                file_name: a.filename,
                file_size: a.size_bytes,
                mime_type: a.mime_type,
              })),
            // #215-H — 본문이 cid 로 참조하는 이미지. 본문은 sandbox iframe srcDoc 이라 `cid:` 를 해석할 수 없어
            //   여태 깨진 채였다. 프론트가 인증 다운로드 → data: URI 치환에 쓰는 재료.
            inline_images: [
              ...(mj.attachments || [])
                .filter(a => a.file_id
                  && String(a.mime_type || '').startsWith('image/')
                  && isEmbedded(a.content_id, mj.body_html))
                .map(a => ({
                  file_id: a.file_id,
                  content_id: a.content_id,
                  mime_type: a.mime_type,
                  size_bytes: a.size_bytes,
                })),
              // 본문에서 떼어낸 base64 이미지 — file_id 가 없고 embedded_index 로 받아간다.
              ...strip.embedded.map(e => ({
                file_id: null,
                embedded_index: e.index,
                content_id: e.content_id,
                mime_type: e.mime_type,
                size_bytes: e.size_bytes,
              })),
            ],
          };
        }),
      });
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────
// POST mark-read — 스레드 unread_count → 0
// ─────────────────────────────────────────────
router.post('/:businessId/email-threads/:id/mark-read', // audit-exempt: 본인 읽음 표시(화면 상태) — 내용·공개 범위·담당 무변경
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const acctIds = await accessibleAccountIds(Number(req.params.businessId), req.user.id);
      const thread = await EmailThread.findOne({
        where: { id: req.params.id, business_id: req.params.businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
      });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      // 읽음 = **나만**(services/mailRead). 옛 공용 칸(unread_count·is_read)은 «아무도 안 읽음» 사본으로 계속 쓴다(되돌리기용).
      await mailRead.markReadFor(req.user.id, [thread.id]);
      if (thread.unread_count > 0) {
        await thread.update({ unread_count: 0 });
        await EmailMessage.update(
          { is_read: true },
          { where: { thread_id: thread.id, is_read: false } }
        );
      }
      emitMyRead(req, req.params.businessId, { thread_id: thread.id, unread: 0 });
      return successResponse(res, { id: thread.id, unread_count: 0 });
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────
// POST mark-unread — «안 읽음으로 표시»(나만) · docs/QMAIL_MARK_UNREAD_DESIGN.md §5 (Fable DESIGN-READY)
//   범위는 mark-read 와 같다(business_id + 볼 수 있는 메일함). 받은 메일이 없는 스레드는 400(판정이 받은 메일을 전제).
//   다른 멤버·옛 공용 칸·답변 필요·알림은 그대로. 신호는 내 방(user:)에만.
// ─────────────────────────────────────────────
router.post('/:businessId/email-threads/:id/mark-unread', // audit-exempt: 본인 읽음 표시(화면 상태) — 내용·공개 범위·담당 무변경
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const acctIds = await accessibleAccountIds(Number(req.params.businessId), req.user.id);
      const thread = await EmailThread.findOne({
        where: { id: req.params.id, business_id: req.params.businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
      });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      if (!thread.last_inbound_message_id) return errorResponse(res, 'no_inbound_message', 400);
      await mailRead.markUnreadFor(req.user.id, thread.id);
      emitMyRead(req, req.params.businessId, { thread_id: thread.id, unread: 1 });
      return successResponse(res, { id: thread.id, unread_count: 1 });
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────
// POST mark-spam — 스레드 status='spam'
// ─────────────────────────────────────────────

// 스레드의 마지막 inbound 발신자 (학습 신호의 주체)
async function lastInboundSender(businessId, threadId) {
  const { EmailMessage } = require('../models');
  const m = await EmailMessage.findOne({
    where: { business_id: businessId, thread_id: threadId, direction: 'inbound' },
    attributes: ['from_email', 'from_name'],
    order: [['id', 'DESC']],
  });
  return m ? { email: m.from_email, name: m.from_name } : null;
}

router.post('/:businessId/email-threads/:id/mark-spam',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const acctIds = await accessibleAccountIds(Number(req.params.businessId), req.user.id);
      const thread = await EmailThread.findOne({
        where: { id: req.params.id, business_id: req.params.businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
      });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const spamPrevStatus = thread.status;
      await thread.update({ status: 'spam' });
      if (spamPrevStatus !== 'spam') logAudit(req, { action: 'mail.mark_spam', targetType: 'email_thread', targetId: thread.id, businessId: Number(req.params.businessId), oldValue: { status: spamPrevStatus }, newValue: { status: 'spam' } });

      // 학습 — 같은 도메인을 2번 스팸 처리하면 도메인 단위 규칙을 **물어서** 만든다 (2026-12-08 · 사용자가 지울 수 있다)
      let learned = null;
      let suggest = null;
      try {
        const sender = await lastInboundSender(Number(req.params.businessId), thread.id);
        if (sender?.email) {
          const rules = require('../services/mailSenderRules');
          const r = await rules.onMarkSpam({ businessId: Number(req.params.businessId), fromEmail: sender.email, userId: req.user.id });
          if (r.learned) learned = { pattern: r.rule.pattern };
          if (r.ready) suggest = { email: r.domain, verdict: 'spam', threshold: r.threshold, progress: r.progress, ready: true, learned: false, rule_id: null, moved: 0, would_move: 0 };
        }
      } catch (e) { console.warn('[mailSenderRules spam]', e.message); }

      return successResponse(res, { id: thread.id, status: 'spam', learned, learning: suggest });
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────
// POST mark-not-spam — 스레드 status='open'
// ─────────────────────────────────────────────
router.post('/:businessId/email-threads/:id/mark-not-spam',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const acctIds = await accessibleAccountIds(Number(req.params.businessId), req.user.id);
      const thread = await EmailThread.findOne({
        where: { id: req.params.id, business_id: req.params.businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
      });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      if (thread.status !== 'spam') return errorResponse(res, 'not_spam', 400);
      // 업체 스팸함에서 가져온 스레드면 받은 메일 판정(관계·규칙·고객 연결)을 지금 돌린다 — services/mailSpamRelease.
      //   사용자가 받은편지함에서 스팸 표시했던 것은 종전대로 상태만 되돌린다.
      //   ★ 업체(Gmail·네이버) 쪽 스팸 표시는 그대로다 — 화면이 provider_origin 을 보고 그쪽에서도 해제하라고 말한다.
      //   ★ 사칭 격리(spam_origin='impersonation')도 같은 문 — 수집 때 건너뛴 판정을 지금 돌리고 released_at 을 남긴다.
      const origin = thread.spam_origin || null;
      const providerOrigin = origin === 'provider';
      let release = null;
      if (origin) release = await require('../services/mailSpamRelease').releaseQuarantined(thread);
      else await thread.update({ status: 'open' });
      const nextStatus = origin ? (release && release.status) || thread.status : 'open';
      logAudit(req, { action: 'mail.mark_not_spam', targetType: 'email_thread', targetId: thread.id, businessId: Number(req.params.businessId), oldValue: { status: 'spam', spam_origin: origin }, newValue: { status: nextStatus, spam_origin: null } });
      return successResponse(res, { id: thread.id, status: nextStatus, provider_origin: providerOrigin });
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────
// ─────────────────────────────────────────────
// POST mark-handled — "확인 완료" (확인 권장에서 내리기)
//   확인 권장은 "한 번 보고 판단할 것" 이 쌓이는 곳이다. 판단이 끝난 메일을 못 내리면
//   그 폴더는 영영 줄지 않고, 관리 자산이 아니라 쓰레기통이 된다.
//   원본은 그대로 — 분류만 바꾼다 (전체 탭에는 계속 있다). 같은 발신자 학습은 하지 않는다
//   (한 번 확인했다고 그 발신자 메일을 앞으로 안 볼 이유는 없다 — 그건 규칙 화면에서 명시적으로).
// ─────────────────────────────────────────────
router.post('/:businessId/email-threads/:id/mark-handled',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      const thread = await EmailThread.findOne({
        where: { id: req.params.id, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
      });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const handledBefore = { status: thread.status, reply_needed: thread.reply_needed };
      await thread.update({
        status: 'archived',
        reply_needed: false,
        reply_needed_at: null,
        reply_needed_reason: 'handled',
        uncertain_reason: null,
        // #205 — "확인 완료" 는 곧 "봤다" 다. 읽음까지 같이 내려야 미읽음 뱃지가 남지 않는다
        //   (Irene: "제대로 읽음표시랑 함께 리스트에서 없어져야지"). mark-read 와 같은 처리.
        unread_count: 0,
      });
      await EmailMessage.update(
        { is_read: true },
        { where: { thread_id: thread.id, is_read: false } },
      ).catch(() => {});
      // 확인 완료 = 상태는 팀 것, 읽음은 **누른 사람만**(services/mailRead).
      await mailRead.markReadFor(req.user.id, [thread.id]);
      // reply_needed:false 를 실어야 위 헬퍼가 뱃지 갱신까지 쏜다 (답변 완료 = 답변필요 해제).
      const handledDiff = auditDiff(handledBefore, thread.get({ plain: true }), ['status', 'reply_needed']);
      if (handledDiff) logAudit(req, { action: 'mail.mark_handled', targetType: 'email_thread', targetId: thread.id, businessId, ...handledDiff });
      broadcastMail(req, businessId, 'mail:updated', { thread_id: thread.id, handled: true, reply_needed: false });
      // 확인 완료 = 열린 답변 업무 취소(services/mailReplyTask — 권한 없으면 그대로).
      try {
        await require('../services/mailReplyTask').onReplyNotNeeded({ thread, actorUserId: req.user.id, platformRole: req.user.platform_role || null, reason: 'mail_handled' });
      } catch (e) { console.warn('[mailReplyTask handled]', e.message); }
      return successResponse(res, { id: thread.id, status: 'archived', unread_count: 0 });
    } catch (err) { next(err); }
  }
);

// POST follow-up — 이 대화의 후속 알림 기간 설정 (#384)
//   "언제쯤까지 답변 안 오면 알려달라" — 대화마다 다르게 정한다.
//   값: null(기본 3일) · 0(끔) · 1~365(N일). 판정은 services/mailFollowUp 하나만 읽는다.
// ─────────────────────────────────────────────
router.post('/:businessId/email-threads/:id/follow-up', // audit-exempt: 후속 알림 기간(알림 시점) 설정 — 메일 내용·분류·담당 무변경
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      const thread = await EmailThread.findOne({
        where: { id: req.params.id, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
      });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);

      // 입력 검증 — 손상된 값이 DB 에 들어가면 판정이 이상해진다(thresholdFor 가 방어하지만 저장부터 막는다).
      const raw = req.body ? req.body.days : undefined;
      let days;
      if (raw === null || raw === undefined || raw === '') {
        days = null;                                  // 기본값으로 되돌리기
      } else {
        const n = Number(raw);
        if (!Number.isInteger(n) || n < 0 || n > 365) {
          return errorResponse(res, 'invalid_days', 400);
        }
        days = n;                                     // 0 = 끔
      }
      await thread.update({ follow_up_days: days });
      broadcastMail(req, businessId, 'mail:updated', { thread_id: thread.id, follow_up_days: days });
      return successResponse(res, { id: thread.id, follow_up_days: days });
    } catch (err) { next(err); }
  }
);

// POST dismiss-reply — "답변 필요" 해제 (답장 완료 / 답장 불필요)
//   Q Mail 밖(Gmail·맥 메일 등)에서 답장하면 플래그가 영영 안 꺼져 "답변 필요" 가 죽은 지표가 된다.
//   IMAP 수집기는 inbound 만 보므로 우리가 밖에서 보낸 답장을 알 수 없다 → 사람이 끄는 문을 연다.
// ─────────────────────────────────────────────
router.post('/:businessId/email-threads/:id/dismiss-reply',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      const thread = await EmailThread.findOne({
        where: { id: req.params.id, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
      });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const wasReplyNeeded = !!thread.reply_needed;
      await thread.update({
        reply_needed: false,
        reply_needed_at: null,
        reply_needed_reason: 'dismissed',
      });
      if (wasReplyNeeded) logAudit(req, { action: 'mail.dismiss_reply', targetType: 'email_thread', targetId: thread.id, businessId, oldValue: { reply_needed: true }, newValue: { reply_needed: false } });

      // 학습 — 같은 발신자를 2번 "답변 완료" 하면 앞으로 안 묻는다 (규칙 생성 + 그 발신자 미처리 일괄 정리).
      //   LLM 0. 사용자가 클릭으로 알려준 정답을 그대로 규칙화한다.
      let learned = null;
      let suggest = null;
      try {
        const sender = await lastInboundSender(businessId, thread.id);
        if (sender?.email) {
          const rules = require('../services/mailSenderRules');
          const r = await rules.onDismissReply({
            businessId, fromEmail: sender.email, threadId: thread.id,
            subject: thread.subject, userId: req.user.id,
          });
          if (r.learned) learned = { pattern: r.rule.pattern, cleaned: r.cleaned };
          // 문턱에 닿았으면 묻는다(2026-12-08) — 화면이 폴더 머리 줄에 «앞으로도 그렇게 / 이번만» 을 띄운다.
          if (r.ready) suggest = { email: sender.email, verdict: 'no_reply', threshold: r.threshold, progress: r.progress, ready: true, learned: false, rule_id: null, moved: 0, would_move: r.would_move };
        }
      } catch (e) { console.warn('[mailSenderRules dismiss]', e.message); }

      broadcastMail(req, businessId, 'mail:updated', { id: thread.id, reply_needed: false });
      // 답변 불필요 = 열린 답변 업무 취소(services/mailReplyTask — 권한 없으면 그대로). 메일 동작은 이미 끝났다.
      try {
        await require('../services/mailReplyTask').onReplyNotNeeded({ thread, actorUserId: req.user.id, platformRole: req.user.platform_role || null, reason: 'mail_reply_not_needed' });
      } catch (e) { console.warn('[mailReplyTask dismiss]', e.message); }
      return successResponse(res, { id: thread.id, reply_needed: false, learned, learning: suggest });
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────
// POST mark-reply-needed — 운영 #314
//   "다른 메일 탭에서 답변필요로 보낼 수도 있어야 할 것 같아. 내가 판단할 때 나중에 답변해야
//    한다고 판단하면 말이지."
//   여태 reply_needed 는 **끄는 문만 셋(handled·dismissed·replied)** 이고 켜는 문이 없었다 —
//   자동 분류가 놓친 메일은 사용자가 어느 탭에서 봐도 답변필요로 올릴 방법이 없었다.
//
//   ★ 플래그만 켜면 안 된다. 답변필요 폴더의 정의가 `status IN ('open','uncertain')` 이라
//     archived/spam 스레드는 플래그를 켜도 **그 탭에 나타나지 않는다**. 사용자에겐 "눌렀는데
//     아무 일도 안 일어남" 이 된다 → 상태도 'open' 으로 같이 돌린다.
//     (게이트를 조이면 대기 상태도 같이 손봐야 한다 — 같은 계열의 실수를 반복하지 않는다.)
// ─────────────────────────────────────────────
router.post('/:businessId/email-threads/:id/mark-reply-needed',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      const thread = await EmailThread.findOne({
        where: { id: req.params.id, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
      });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);

      const prevStatus = thread.status;
      await thread.update({
        reply_needed: true,
        reply_needed_at: new Date(),
        reply_needed_reason: 'manual',
        triage_criterion: 'manual',
        // 답변필요 폴더에 실제로 보이게 한다. uncertain 은 그대로 둔다(폴더 정의가 포함한다).
        status: prevStatus === 'uncertain' ? 'uncertain' : 'open',
        uncertain_reason: prevStatus === 'uncertain' ? thread.uncertain_reason : null,
      });

      // 학습 — 같은 보낸 사람을 2번 «답변 필요로» 올리면 앞으로 그 주소는 답변 필요(2026-10-15, MAIL_CRITERIA_DESIGN §5).
      const learning = await learnFromMarkSafe(businessId, thread.id, req.user.id, 'always_reply');

      broadcastMail(req, businessId, 'mail:updated', { id: thread.id, reply_needed: true });
      await createAuditLog({
        userId: req.user.id, businessId,
        action: 'mail.mark_reply_needed', targetType: 'email_thread', targetId: thread.id,
        oldValue: { reply_needed: false, status: prevStatus },
        newValue: { reply_needed: true, status: thread.status },
      });
      return successResponse(res, { id: thread.id, reply_needed: true, status: thread.status, learning });
    } catch (err) { next(err); }
  }
);

/** 손으로 옮긴 것에서 배우기 — 실패해도 옮기기 자체는 성공으로 둔다(학습은 부가). 화면이 안내 줄에 쓸 값만 돌려준다. */
async function learnFromMarkSafe(businessId, threadId, userId, verdict) {
  try {
    const sender = await lastInboundSender(businessId, threadId);
    if (!sender?.email) return null;
    const r = await require('../services/mailSenderRules').learnFromMark({ businessId, fromEmail: sender.email, userId, verdict });
    return {
      email: sender.email, verdict, threshold: r.threshold,
      progress: r.learned ? r.threshold : (r.progress || 0),
      learned: !!r.learned, rule_id: r.rule?.id || null,
      moved: r.applied?.changed || 0,
      ready: !!r.ready, would_move: r.would_move || 0,
    };
  } catch (e) { console.warn('[mailSenderRules mark]', e.message); return null; }
}

// ─────────────────────────────────────────────
// POST learn-confirm — 학습 «앞으로도 그렇게» (2026-12-08)
//   Irene: *"이런 짓은 하기 전에 자동으로 적용한다고 물어봐야지"* — 손으로 옮기기·답변 불필요가 문턱(2회)에 닿으면
//   서버는 **묻기만** 하고(ready), 사람이 이 문을 눌러야 규칙을 만들고 이미 받은 메일에 적용한다.
//   다시 센다 — 화면이 보낸 수를 믿지 않는다(문턱 미달이면 아무것도 안 만든다).
//   주소는 «이 사람이 볼 수 있는 메일의 보낸 사람» 에서만 온다(주소를 직접 받지 않는다 — 남의 메일함 주소로 규칙을 못 만들게).
// ─────────────────────────────────────────────
router.post('/:businessId/email-threads/learn-confirm',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const verdict = String(req.body?.verdict || '');
      const threadId = Number(req.body?.thread_id) || 0;
      if (!['always_reply', 'review', 'no_reply', 'spam'].includes(verdict)) return errorResponse(res, 'invalid_verdict', 400);
      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      const thread = await EmailThread.findOne({
        where: { id: threadId, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
      });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const sender = await lastInboundSender(businessId, thread.id);
      if (!sender?.email) return errorResponse(res, 'sender_not_found', 404);
      const rules = require('../services/mailSenderRules');
      let out;
      if (verdict === 'spam') {
        const r = await rules.onMarkSpam({ businessId, fromEmail: sender.email, userId: req.user.id, confirm: true });
        out = { email: rules.domainOf(sender.email), verdict, threshold: rules.SPAM_THRESHOLD, progress: r.progress || rules.SPAM_THRESHOLD, learned: !!r.learned, rule_id: r.rule?.id || null, moved: 0 };
      } else if (verdict === 'no_reply') {
        const r = await rules.onDismissReply({ businessId, fromEmail: sender.email, threadId: thread.id, subject: thread.subject, userId: req.user.id, confirm: true });
        out = { email: sender.email, verdict, threshold: rules.DISMISS_THRESHOLD, progress: r.progress || 0, learned: !!r.learned, rule_id: r.rule?.id || null, moved: r.cleaned || 0, reason: r.reason || null };
      } else {
        const r = await rules.learnFromMark({ businessId, fromEmail: sender.email, userId: req.user.id, verdict, confirm: true });
        out = { email: sender.email, verdict, threshold: r.threshold, progress: r.learned ? r.threshold : (r.progress || 0), learned: !!r.learned, rule_id: r.rule?.id || null, moved: r.applied?.changed || 0 };
      }
      if (out.learned) {
        broadcastMail(req, businessId, 'mail:updated', { id: thread.id });
        await createAuditLog({
          userId: req.user.id, businessId,
          action: 'mail.rule_learn_confirm', targetType: 'mail_sender_rule', targetId: out.rule_id,
          oldValue: null, newValue: { pattern: sender.email, verdict, moved: out.moved },
        });
      }
      return successResponse(res, out);
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────
// POST mark-review — «확인 권장으로» (2026-10-15, docs/MAIL_CRITERIA_DESIGN.md §3.4)
//   Irene: *"확인권장에는 … 답변필요로 보내기 애매하지만 중요한 거 등 제대로 나열해 줘야 해"*.
//   자동·마케팅에 묻힌 것을 사람이 한 번에 확인 권장으로 올리는 문. 답변 필요로 올리는 문(mark-reply-needed)의 짝이다.
//   폴더 정의가 status='uncertain' 이면 triage 와 무관하게 확인 권장이라 상태만 바꾸면 바로 보인다.
//   같은 보낸 사람을 2번 올리면 그 주소를 «확인 권장» 으로 배운다.
// ─────────────────────────────────────────────
router.post('/:businessId/email-threads/:id/mark-review',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      const thread = await EmailThread.findOne({
        where: { id: req.params.id, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
      });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const prev = { status: thread.status, reply_needed: !!thread.reply_needed, uncertain_reason: thread.uncertain_reason };
      await thread.update({
        status: 'uncertain', uncertain_reason: 'manual', triage_criterion: 'manual',
        reply_needed: false, reply_needed_at: null,
      });
      const learning = await learnFromMarkSafe(businessId, thread.id, req.user.id, 'review');
      broadcastMail(req, businessId, 'mail:updated', { id: thread.id, status: 'uncertain' });
      await createAuditLog({
        userId: req.user.id, businessId,
        action: 'mail.mark_review', targetType: 'email_thread', targetId: thread.id,
        oldValue: prev, newValue: { status: 'uncertain', reply_needed: false, uncertain_reason: 'manual' },
      });
      return successResponse(res, { id: thread.id, status: 'uncertain', reply_needed: false, learning });
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────
// #154 일괄 처리 — 선택한 스레드들 "모두 답변불필요" / "모두 읽음". 접근 가능한 계정으로 스코프.
//   개별 dismiss-reply/mark-read 의 벌크판. 학습(규칙 생성)은 벌크에선 생략(개별 클릭 시에만).
// ─────────────────────────────────────────────
// 대상 스레드 id 해석 — { all:true, folder } 이면 폴더 전체(folderWhere+스코프), 아니면 thread_ids.
//   Fable 권고: "모두"가 로드된 페이지만이 아니라 폴더 전체에 진짜로 적용되게.
//
// ★ 2026-09-17 — **500 캡을 걷어냈다.** 화면이 「모두 읽음 (3475)」 처럼 **수를 약속**하게 되면서
//   그 캡이 곧 거짓말이 됐다(Fable 20차 실측: 3475 라고 적고 누르면 **499건**만 처리됐다).
//   버튼 이름이 「모두」인데 모두가 아니었던 것은 이 문구가 생기기 전부터의 결함이다 —
//   사용자에게는 "눌렀는데 안 없어진다" 로 보인다.
//   대신 **상한을 남긴다**(`BULK_MAX`). 상한에 닿으면 `capped` 를 돌려주고 화면이 그 사실을 말한다.
//   조용히 자르지 않는다 — 자르는 것 자체보다 **자른 줄 모르는 것**이 문제였다.
//
// ★ 계정 필터를 태운다 — 화면이 "이 계정만" 을 골라 두면 라벨은 그 계정 수인데 실행은 전 계정이었다.
//   `account_id` 가 오면 접근 가능한 계정 안에서만 좁힌다(넓히지 않는다).
const BULK_MAX = 20000;   // 한 번에 처리할 상한. 넘으면 capped 로 알린다.
const BULK_CHUNK = 500;   // IN 절 크기 — 쿼리 모양을 종전과 같게 유지한다.

// ★ 2026-09-17 (Fable 21차 차단2) — **`thread_ids` 로 준 id 도 범위 SELECT 를 통과시킨다.**
//   여태 그 갈래는 준 id 를 **그대로** 돌려줬다. 스레드 UPDATE 는 where 에 `business_id`·계정이 붙어
//   0건으로 막혔지만, **메시지 UPDATE 는 `thread_id IN (...)` 뿐**이라 막을 것이 없었다 —
//   Fable 실측: biz3 멤버가 biz5 스레드 id 를 보내면 응답은 `updated:0` 인데 **biz5 메시지 3행이
//   읽음으로 바뀌었다.** 남의 사적 계정 스레드 16행도 같은 방식으로 바뀌었다.
//   «아무 일도 안 일어났다» 고 답하면서 남의 테넌트 데이터를 고치는 것이 가장 나쁜 모양이다.
//   → 두 갈래 모두 **여기서 한 번 걸러진** id 만 나간다. 그 뒤로는 스레드도 메시지도 그 id 만 쓴다.
//
// ★ 차단3 — **후보 SELECT 에 «아직 안 된 것» 술어를 건다**(`actionWhere`).
//   안 걸면 상한에 닿았을 때 매번 **같은 첫 N개**(이미 처리된 것)를 다시 집어 `updated:0` 이 되고,
//   화면의 "다시 누르면 이어서 처리합니다" 가 거짓말이 된다(Fable 실측: 2회차 0건).
async function resolveBulkTargetIds(body, businessId, userId, actionWhere = {}) {
  const acctIds = await accessibleAccountIds(businessId, userId);
  const picked = Number(body?.account_id) || null;
  const scopeIds = (picked && acctIds.includes(picked)) ? [picked] : acctIds;
  const acctScope = { [Op.in]: scopeIds.length ? scopeIds : [0] };

  const selector = (body?.all && BULK_FOLDERS.has(body?.folder))
    ? folderWhere(body.folder, userId, businessId)
    : (() => { const ids = parseThreadIds(body); return ids.length ? { id: { [Op.in]: ids } } : null; })();
  if (!selector) return { ids: [], acctScope, capped: false };
  // 폴더 전체 갈래는 목록과 같은 귀속 술어 — 안 그러면 «모두 답변 불필요» 가 내 눈에 안 보이는 남의 담당 메일까지 끈다.
  //   thread_ids 갈래는 좁히지 않는다(개별 버튼과 같은 권한).
  const own = (body?.all && BULK_FOLDERS.has(body?.folder))
    ? await folderOwnershipWhere(body.folder, false, businessId, userId, scopeIds) : null;

  // Op.and 로 합친다 — 펼쳐 넣으면 같은 컬럼 조건(status 등)이 서로를 덮어쓴다.
  const rows = await EmailThread.findAll({
    where: { [Op.and]: [selector, { business_id: businessId, account_id: acctScope }, actionWhere, ...(own ? [own] : [])] },
    attributes: ['id'], limit: BULK_MAX + 1,
  });
  const all = rows.map((r) => r.id);
  return { ids: all.slice(0, BULK_MAX), acctScope, capped: all.length > BULK_MAX };
}

/** ids 를 BULK_CHUNK 씩 잘라 돌린다 — IN 절을 종전 크기로 유지하면서 «모두» 를 지킨다. */
async function inChunks(ids, fn) {
  let total = 0;
  for (let i = 0; i < ids.length; i += BULK_CHUNK) {
    total += (await fn(ids.slice(i, i + BULK_CHUNK))) || 0;
  }
  return total;
}
const parseThreadIds = (body) => (Array.isArray(body?.thread_ids)
  ? body.thread_ids.map(Number).filter(Boolean).slice(0, 500) : []);

/** 일괄 «답변 불필요»·«확인 완료» 뒤 — 열린 답변 업무가 걸린 스레드만 취소한다(services/mailReplyTask, 개별 문과 같은 처리). */
async function cancelReplyTasksFor(req, businessId, ids, reason) {
  try {
    const rows = await EmailThread.findAll({ where: { id: { [Op.in]: ids }, business_id: businessId, reply_task_id: { [Op.ne]: null } }, attributes: ['id', 'business_id', 'reply_task_id'] });
    const svc = require('../services/mailReplyTask');
    for (const th of rows) {
      await svc.onReplyNotNeeded({ thread: th, actorUserId: req.user.id, platformRole: req.user.platform_role || null, reason }).catch(() => null);
    }
  } catch (e) { console.warn('[mailReplyTask bulk]', e.message); }
}

router.post('/:businessId/email-threads/bulk-dismiss',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const { ids, acctScope, capped } = await resolveBulkTargetIds(
        req.body, businessId, req.user.id, { reply_needed: true });
      if (!ids.length) return errorResponse(res, 'no_threads', 400);
      const count = await inChunks(ids, async (chunk) => {
        const [n] = await EmailThread.update(
          { reply_needed: false, reply_needed_at: null, reply_needed_reason: 'dismissed' },
          { where: { id: { [Op.in]: chunk }, business_id: businessId, account_id: acctScope, reply_needed: true } },
        );
        return n;
      });
      if (count > 0) logAudit(req, { action: 'mail.bulk_dismiss_reply', targetType: 'email_thread', targetId: null, businessId, newValue: { updated: count, requested: ids.length, capped, thread_ids: ids.slice(0, 50) } });
      broadcastMail(req, businessId, 'mail:updated', { bulk: true, reply_needed: false });
      await cancelReplyTasksFor(req, businessId, ids, 'mail_reply_not_needed');
      return successResponse(res, { updated: count, requested: ids.length, capped });
    } catch (err) { next(err); }
  },
);

router.post('/:businessId/email-threads/bulk-read', // audit-exempt: 본인 읽음 표시(화면 상태)의 일괄판 — 내용·공개 범위·담당 무변경
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const { ids, acctScope, capped } = await resolveBulkTargetIds(
        req.body, businessId, req.user.id, { [Op.and]: [mailRead.unreadForWhere(req.user.id)] });
      if (!ids.length) return errorResponse(res, 'no_threads', 400);
      // 「모두 읽음」 = **나만**. 라벨(N)·확인·실행이 같은 술어(mailRead.unreadForWhere)를 본다(Q mail ④).
      //   ids 는 resolveBulkTargetIds 가 범위(business_id·접근 계정)를 거른 것만이다(Q mail ⑤).
      const count = await inChunks(ids, async (chunk) => {
        await mailRead.markReadFor(req.user.id, chunk);
        // 옛 공용 사본(«아무도 안 읽음»)도 계속 내린다 — 되돌리기용.
        await EmailThread.update(
          { unread_count: 0 },
          { where: { id: { [Op.in]: chunk }, business_id: businessId, account_id: acctScope, unread_count: { [Op.gt]: 0 } } },   // mailread-exempt: 옛 공용 사본을 내리는 쓰기 WHERE(읽음 판정 아님)
        );
        await EmailMessage.update({ is_read: true }, { where: { thread_id: { [Op.in]: chunk }, is_read: false } }).catch(() => {});
        return chunk.length;
      });
      emitMyRead(req, businessId, { bulk: true, unread: 0 });
      return successResponse(res, { updated: count, requested: ids.length, capped });
    } catch (err) { next(err); }
  },
);

// #154 — "모두 확인완료"(확인권장 폴더). 개별 mark-handled 의 벌크판: status=archived + reply_needed 해제
//   → 확인 권장 목록에서 내려간다("판단 끝난 메일"). 전체 탭엔 남는다(원본 보존).
router.post('/:businessId/email-threads/bulk-handled',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const { ids, acctScope, capped } = await resolveBulkTargetIds(
        req.body, businessId, req.user.id, { status: { [Op.ne]: 'archived' } });
      if (!ids.length) return errorResponse(res, 'no_threads', 400);
      const count = await inChunks(ids, async (chunk) => {
        const [n] = await EmailThread.update(
          // #205 — 개별 mark-handled 와 같은 처리(읽음까지). 두 경로가 갈리면 벌크로 내린 메일만
          //   미읽음 뱃지가 남는다.
          { status: 'archived', reply_needed: false, reply_needed_at: null, reply_needed_reason: 'handled', uncertain_reason: null, unread_count: 0 },
          { where: { id: { [Op.in]: chunk }, business_id: businessId, account_id: acctScope } },
        );
        await EmailMessage.update(
          { is_read: true },
          { where: { thread_id: { [Op.in]: chunk }, is_read: false } },
        ).catch(() => {});
        await mailRead.markReadFor(req.user.id, chunk);   // 읽음은 누른 사람만
        return n;
      });
      if (count > 0) logAudit(req, { action: 'mail.bulk_handled', targetType: 'email_thread', targetId: null, businessId, newValue: { updated: count, requested: ids.length, capped, thread_ids: ids.slice(0, 50) } });
      broadcastMail(req, businessId, 'mail:updated', { bulk: true, handled: true });
      await cancelReplyTasksFor(req, businessId, ids, 'mail_handled');
      return successResponse(res, { updated: count, requested: ids.length, capped });
    } catch (err) { next(err); }
  },
);

// ─────────────────────────────────────────────
// POST 답장 — outbound 메시지 발송 + 스레드 갱신 + reply_needed 해제 + broadcast
//   body: { body_html, to?, cc?, bcc?, attachment_file_ids? }
//   to 미지정 시 마지막 inbound 발신자에게 자동 답장
// ─────────────────────────────────────────────
// audit-exempt: 발송 원장은 email_messages 다(sent_by_user_id·수신자·delivery_status 가 행마다 남는다) — 같은 사건을 감사에 두 번 쓰지 않는다
router.post('/:businessId/email-threads/:id/messages',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'), emailSendLimiter,
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const threadId = Number(req.params.id);
      const { body_html, to, cc, bcc, attachment_file_ids } = req.body || {};
      // ★ 2026-09-10 (Irene): "답변필요에도 답변을 지금 하더라도 남겨놔야 해서 다시 답변을 해야 할
      //   수도 있어. 예를 들면 제가 곧 답변드리겠습니다. 이렇게 보내고 답변 보낼 준비 해야 할 수도."
      //   보낸 것이 **임시 답변**이면 공은 아직 우리에게 있다 → 답변 필요에 남긴다.
      //   기본은 꺼짐이다(체크한 사람만) — 모든 답장이 남으면 목록이 곧 전체 메일이 된다.
      const keepReplyNeeded = req.body?.keep_reply_needed === true;
      if (!body_html || !String(body_html).trim()) return errorResponse(res, 'body_required', 400);

      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      const thread = await EmailThread.findOne({
        where: { id: threadId, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
      });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);

      // 보내는 메일함 — 기본은 이 메일이 온 메일함. 화면에서 다른 메일함(회사·개인)을 골랐으면 그 메일함으로 보낸다
      //   (2026-11-04 Irene «답장하기에 보내는 사람에 왜 개인메일만 나와? … 등록된 모든 메일이 보내는 메일로 나와야지»).
      //   고른 메일함도 **내가 볼 수 있는 메일함**(accessibleAccountIds — 남의 개인 메일함 제외)이어야 한다. 미리보기
      //   (mailIdentity.outgoingIdentityFor)와 같은 규칙.
      const askedAccountId = Number((req.body || {}).account_id) || null;
      if (askedAccountId && !acctIds.includes(askedAccountId)) return errorResponse(res, 'forbidden_account', 403);
      const account = await EmailAccount.findOne({ where: { id: askedAccountId || thread.account_id, business_id: businessId } });
      if (!account) return errorResponse(res, 'account_not_found', 404);

      // 스레드 메시지 — 스레딩 헤더 + 답장 수신자 결정
      const msgs = await EmailMessage.findAll({
        where: { thread_id: threadId, business_id: businessId },
        order: [['sent_at', 'ASC'], ['id', 'ASC']],
      });
      const lastInbound = [...msgs].reverse().find(m => m.direction === 'inbound');
      const lastMsg = msgs.length ? msgs[msgs.length - 1] : null;

      // 수신자: 명시 to 우선, 없으면 마지막 inbound 발신자.
      //   받은 메일이 없는 대화(우리가 먼저 보내고 아직 답이 없음)면 마지막 보낸 메일의 받는 사람 — 다시 연락하기.
      //   옛 코드는 여기서 recipient_required 400 이라 «답장하기» 가 아무것도 못 보냈다(2026-11-13).
      const lastOutbound = [...msgs].reverse().find(m => m.direction === 'outbound');
      const addrOf = (x) => (typeof x === 'string' ? x : (x && x.email) || '');
      let toList = (Array.isArray(to) && to.length) ? to
        : (lastInbound ? [lastInbound.from_email]
          : (lastOutbound && Array.isArray(lastOutbound.to_emails) ? lastOutbound.to_emails.map(addrOf) : []));
      toList = toList.map(s => String(s || '').trim()).filter(Boolean);
      if (!toList.length) return errorResponse(res, 'recipient_required', 400);

      // 제목: Re: 접두 (이미 있으면 그대로)
      //   ★ 공식은 `services/mailIdentity.replySubjectOf` **한 곳** — 미리보기가 같은 것을 부른다.
      //     여기에만 있던 탓에 화면은 제목을 모르고, `detectLang` 이 제목을 ×3 가중해
      //     «미리보기 en / 실발송 ko» 가 났다(Fable 실측).
      const { replySubjectOf } = require('../services/mailIdentity');
      const subject = replySubjectOf(thread.subject || (lastMsg && lastMsg.subject) || '');

      // RFC 스레딩 헤더
      const inReplyTo = lastMsg ? lastMsg.message_id : null;
      const references = msgs.map(m => m.message_id).filter(Boolean);

      const { atts, files, denied: attDenied } = await resolveAttachments(attachment_file_ids, businessId, req.user);
      if (attDenied) return errorResponse(res, 'attachment_not_allowed', 403, 'attachment_not_allowed');

      // 이 스레드가 "어느 주소로" 왔는지 — 그 주소로 답한다 (별칭 자동 선택의 근거)
      //   미리보기(services/mailIdentity)와 **같은 함수** — To 먼저, 그다음 Cc.
      let lastInboundTo = null;
      try {
        lastInboundTo = await receivedAddressesOf(thread.id);
      } catch (e) { console.warn('[qmail] lastInboundTo', e.message); }

      // 표 인라인 — 저장본과 발송본 **양쪽**에 같은 값을 쓴다(보낸메일함도 같이 고쳐진다).
      //   우리 에디터가 만든 표(pq-table)만 손댄다 — 전달된 남의 표는 건드리지 않는다.
      const bodyHtmlOut = inlineMailTableStyles(body_html);

      // 답장 인용 — 받은 메일을 붙여 수신자가 무슨 메일에 대한 답인지 알게 한다.
      //   **보내는 편지에만** 붙는다(저장본은 인용 없이 기록 — 스레드 화면은 이미 맥락을 보여준다).
      let quote = null;
      try {
        const qSrc = await EmailMessage.findOne({
          where: { thread_id: thread.id, direction: 'inbound' },
          order: [['sent_at', 'DESC']],
          attributes: ['sent_at', 'subject', 'from_name', 'from_email', 'body_html', 'body_text'],
        });
        if (qSrc) {
          // 인용 머리말 언어 — 기본값은 **받은 메일의 언어**다. 영어 고객에게 한국어 머리말이
          //   붙으면 그 자체가 사고라, 'ko' 하드코딩을 쓰지 않는다(#153 detectLang 재사용).
          //   프론트가 quote_locale 을 보내면 그것이 우선(사용자가 답장 언어를 바꾼 경우).
          const { detectLang, cleanVisibleBody } = require('../services/emailBodyClean');
          const asked = String(req.body?.quote_locale || '').toLowerCase();
          const locale = (asked === 'en' || asked === 'ko')
            ? asked
            : detectLang(cleanVisibleBody(qSrc.body_text, qSrc.body_html), 'ko', qSrc.subject || '');
          quote = buildQuote({
            date: qSrc.sent_at, fromName: qSrc.from_name, fromEmail: qSrc.from_email,
            bodyHtml: qSrc.body_html, bodyText: qSrc.body_text,
            locale: locale === 'en' ? 'en' : 'ko',
            timeZone: await require('../services/emailQuote').senderTimeZone(req.user.id, businessId),   // 보내는 사람 시간대(서울 고정이던 것)
          });
        }
      } catch (e) { console.warn('[qmail] buildQuote', e.message); }

      // 발송 (실패 시 502 — outbound row 안 만듦. 프론트는 작성 내용 유지)
      let sendResult;
      try {
        sendResult = await sendMail(account, {
          // 언어 판정 원천 — **사용자가 쓴 답장 본문만**(인용문·원문 제외)
          langHtml: String(body_html || ''),
          to: toList, cc, bcc, subject, html: bodyHtmlOut, quote,
          inReplyTo, references, attachments: atts,
          // 발신 주소 — 사용자가 고른 별칭이 있으면 그것, 없으면 "이 메일이 온 주소" 로 답한다.
          //   다른 도메인 주소로 답장이 나가면 사고다 (Send-as: docs/MAIL_ALIAS_AND_VOICE_DESIGN.md §A-4).
          fromAliasId: parseFromAliasId(req.body),
          replyToAddresses: lastInboundTo,
          // #262 — 이 발송만 서명 끄기. 계정 설정(signature_enabled)은 건드리지 않는다.
          signature: req.body.signature !== false,
          // #378 — 본문 이미지 권한 검사에 쓴다(타 멤버 개인 파일이 실려 나가지 않도록).
          senderUserId: req.user.id,
        });
      } catch (e) {
        console.error('[qmail] reply send failed:', e.message);
        // ★ #378 — 본문 이미지 문제는 **사용자가 고칠 수 있는** 오류다(보안등급·용량·바이트 없음).
        //   502 로 뭉뚱그리면 "서버 탓" 으로 읽혀 무엇을 고쳐야 할지 알 수 없다.
        if (e.code && String(e.code).startsWith('mail_image_')) {
          return errorResponse(res, e.code, 400);
        }
        return errorResponse(res, `send_failed: ${e.message}`, 502);
      }

      const now = new Date();
      const preview = htmlToPreview(body_html);
      const delivery = deliveryFromSendResult(sendResult);

      const outMsg = await EmailMessage.create({
        thread_id: threadId,
        business_id: businessId,
        direction: 'outbound',
        message_id: sendResult.messageId || `<planq-${threadId}-${now.getTime()}@planq>`,
        in_reply_to: inReplyTo,
        references_chain: references.join(' ') || null,
        // 실제 나간 주소를 기록한다 — account.email 하드코딩이면 별칭으로 보낸 메일도
        //   보낸메일함엔 계정 주소로 남아 "표시 ≠ 실발신" 이 된다.
        from_email: sendResult.fromEmail || account.email,
        from_name: sendResult.fromName || account.display_name || null,
        to_emails: toList,
        cc_emails: (Array.isArray(cc) && cc.length) ? cc : null,
        bcc_emails: (Array.isArray(bcc) && bcc.length) ? bcc : null,
        subject,
        body_html: bodyHtmlOut,
        body_text: preview,
        sent_by_user_id: req.user.id,
        is_read: true,
        ...delivery,
        sent_at: now,
      });

      for (const f of files) {
        await EmailAttachment.create({
          message_id: outMsg.id,
          file_id: f.id,
          filename: f.file_name,
          mime_type: f.mime_type || null,
          size_bytes: f.file_size || null,
        });
      }

      // 답장 했으니 reply_needed 해제 + uncertain → open
      // #200 — reason 을 null 로 지우면 재판정(retriage-mail.js)의 제외 필터를 그대로 통과해
      //   **이미 답장한 스레드가 답변 필요로 되살아났다**(운영 189 의 reason 진동이 물증).
      //   'replied' 로 박제한다. 새 inbound 가 오면 threadFieldsForInbound 가 'inbound' 로 덮어
      //   재점등은 정상 작동한다.
      // #200(b') — 발송 수신자도 스레드 참여자다. 여태 outbound 경로가 participants 를
      //   전혀 안 써서, 내가 먼저 보낸 스레드는 상대가 답장해도 findOrCreateThread 의
      //   "제목+참여자" 매칭이 실패해 새 스레드로 쪼개졌다.
      const replySelfEmails = await selfEmailsForAccount(account);
      const nextParticipants = mergeParticipants(
        thread.participants,
        [...toList, ...(Array.isArray(cc) ? cc : [])],
        { excludeEmails: replySelfEmails },
      );

      await thread.update({
        // 임시 답변이면 답변 필요를 **끄지 않는다.** reason 을 'holding' 으로 박아 두면
        //   ① 재판정(scripts/retriage-mail.js)이 건드리지 않고(사용자의 판단이다)
        //   ② 목록이 "왜 아직 남아 있는지" 를 말할 수 있다(임시답변 칩).
        reply_needed: keepReplyNeeded,
        reply_needed_reason: keepReplyNeeded ? 'holding' : 'replied',
        last_message_at: now,
        last_message_direction: 'outbound',
        last_message_preview: preview,
        message_count: (thread.message_count || 0) + 1,
        participants: nextParticipants,
        ...(thread.status === 'uncertain' ? { status: 'open' } : {}),
      });

      // 반대 신호 — 사람이 직접 답장한 발신자는 "답장 불필요" 규칙에서 즉시 빼준다.
      //   (학습된 규칙보다 실제 대응이 강한 신호. 안 그러면 시스템이 계속 그 사람 메일을 숨긴다)
      try {
        const rules = require('../services/mailSenderRules');
        const removed = await rules.onReplySent({ businessId, toEmails: toList });
        if (removed.removed > 0) console.log(`[mailSenderRules] 답장 발송 → 규칙 ${removed.removed}건 해제`);
      } catch (e) { console.warn('[mailSenderRules reply]', e.message); }

      // 답변 업무(services/mailReplyTask) — 담당자가 답장하면 완료 · 남이 답했으면 댓글. 임시 답변은 건드리지 않는다.
      //   스레드가 위에서 «답했음» 으로 바뀐 것과 같은 기준이다(발송 정지 서버도 스레드는 답했음으로 본다).
      //   메일은 이미 처리됐다 — 이 훅의 실패가 답장 응답을 바꾸지 않는다(Fable C5).
      try {
        await require('../services/mailReplyTask').onReplySent({ thread, senderUserId: req.user.id, sentAt: now, keepReplyNeeded });
      } catch (e) { console.warn('[mailReplyTask reply]', e.message); }

      if (thread.project_id) require('../services/mailLink').signalProjectHistory(req.app.get('io'), thread.project_id);
      broadcastMail(req, businessId, 'mail:updated', {
        thread_id: threadId,
        reply_needed: keepReplyNeeded,
        reply_needed_reason: keepReplyNeeded ? 'holding' : 'replied',
        last_message_at: now,
        last_message_direction: 'outbound',
        last_message_preview: preview,
      });

      return successResponse(res, {
        id: outMsg.id,
        thread_id: threadId,
        direction: 'outbound',
        message_id: outMsg.message_id,
        delivery_status: delivery.delivery_status,
        delivery_error: delivery.delivery_error,
        suppressed: !!sendResult.suppressed,   // 프론트가 "실제 발송 안 됨" 안내를 띄우는 근거
        sent_at: now,
        rejected: sendResult.rejected,
      });
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────
// 본문에서 떼어낸 base64 이미지 1개 (GET /:biz/email-threads/:id/messages/:messageId/embedded/:index)
//   상세 응답에서 뺀 바이트를 여기서 준다. 프론트는 **펼친 메시지 것만** 요청한다.
//   ★ 인덱스 계산 규칙은 services/emailInlineData 의 stripEmbeddedImages 와 같은 함수쌍이라
//     한쪽만 바뀌면 엉뚱한 이미지가 나간다 — 두 함수는 같이 고칠 것.
// ─────────────────────────────────────────────
router.get('/:businessId/email-threads/:id/messages/:messageId/embedded/:index',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const threadId = Number(req.params.id);
      const index = Number(req.params.index);
      if (!Number.isInteger(index) || index < 0 || index > 200) return errorResponse(res, 'invalid_index', 400);
      // 멀티테넌트 — 스레드 접근 권한을 상세 라우트와 같은 기준으로 다시 검사한다.
      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      const thread = await EmailThread.findOne({
        where: { id: threadId, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
        attributes: ['id'],
      });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const msg = await EmailMessage.findOne({
        where: { id: Number(req.params.messageId), thread_id: threadId, business_id: businessId },
        attributes: ['id', 'body_html'],
      });
      if (!msg) return errorResponse(res, 'message_not_found', 404);
      const found = extractEmbeddedImage(msg.body_html, index);
      if (!found) return errorResponse(res, 'image_not_found', 404);
      // 메일 본문은 불변이라 강하게 캐시해도 안전하다 — 같은 이미지를 두 번 받지 않는다.
      res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
      // 본문 이미지도 업로드 바이트와 같은 규칙 — `/^image\//` 필터는 image/svg+xml 을 통과시킨다.
      //   (Bearer 전용이라 주소창 이동은 불가하지만, 판정이 두 벌이면 반드시 갈라진다.)
      require('../services/fileServing').applyFileResponseHeaders(res, { mime_type: found.mime, file_name: found.name || '' }, { inline: true });
      res.setHeader('Content-Length', String(found.buffer.length));
      return res.end(found.buffer);
    } catch (err) { next(err); }
  });

// ─────────────────────────────────────────────
// 새 메일 작성/발송 (compose) — 새 스레드 + outbound 메시지 + SMTP 발송
// POST /:biz/email-compose  body: { account_id, to[], cc?, bcc?, subject, body_html, attachment_file_ids? }
// ─────────────────────────────────────────────
// audit-exempt: 발송 원장은 email_messages 다(sent_by_user_id·수신자·delivery_status 가 행마다 남는다) — 같은 사건을 감사에 두 번 쓰지 않는다
router.post('/:businessId/email-compose',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'), emailSendLimiter,
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const { account_id, to, cc, bcc, subject, body_html, attachment_file_ids } = req.body || {};
      if (!body_html || !String(body_html).trim()) return errorResponse(res, 'body_required', 400);
      const toList = (Array.isArray(to) ? to : [to]).map(s => String(s || '').trim()).filter(Boolean);
      if (!toList.length) return errorResponse(res, 'recipient_required', 400);

      // 발신 계정 — 본인이 접근 가능한 계정만 (개인 메일 격리 동일 적용)
      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      const accId = Number(account_id);
      if (!acctIds.includes(accId)) return errorResponse(res, 'account_not_accessible', 403);
      const account = await EmailAccount.findOne({ where: { id: accId, business_id: businessId } });
      if (!account) return errorResponse(res, 'account_not_found', 404);

      const { atts, files, denied: attDenied } = await resolveAttachments(attachment_file_ids, businessId, req.user);
      if (attDenied) return errorResponse(res, 'attachment_not_allowed', 403, 'attachment_not_allowed');
      const subj = String(subject || '').trim() || '(제목 없음)';
      const bodyHtmlOut2 = inlineMailTableStyles(body_html);

      let sendResult;
      try {
        // 표 인라인 — 저장본과 발송본에 같은 값 (전달은 인용을 붙이지 않는다: 원문이 이미 본문에 있다)
        sendResult = await sendMail(account, { to: toList, cc, bcc, subject: subj, html: bodyHtmlOut2, attachments: atts, fromAliasId: parseFromAliasId(req.body), signature: req.body.signature !== false, senderUserId: req.user.id, langHtml: String(req.body?.body_html || ''),
          // ★ 제목도 **사용자가 쓴 것만**. 서버 기본값('(제목 없음)'·'Fwd: 원제목')은 판정에서 뺀다 —
          //   detectLang 이 제목을 ×3 가중해서, 빈 제목의 짧은 영어 메일이 한국어로 뒤집혔다.
          langSubject: String(req.body?.subject || '') });
      } catch (e) {
        console.error('[qmail] compose send failed:', e.message);
        // ★ #378 — 본문 이미지 문제는 **사용자가 고칠 수 있는** 오류다(보안등급·용량·바이트 없음).
        //   502 로 뭉뚱그리면 "서버 탓" 으로 읽혀 무엇을 고쳐야 할지 알 수 없다.
        if (e.code && String(e.code).startsWith('mail_image_')) {
          return errorResponse(res, e.code, 400);
        }
        return errorResponse(res, `send_failed: ${e.message}`, 502);
      }

      const now = new Date();
      const preview = htmlToPreview(body_html);
      // #200(b') — 새 스레드도 처음부터 참여자를 갖는다. 이게 비어 있으면 상대 답장이
      //   헤더 없이 올 때 같은 제목 스레드로 못 붙는다.
      const composeParticipants = mergeParticipants(
        [],
        [...toList, ...(Array.isArray(cc) ? cc : [])],
        { excludeEmails: await selfEmailsForAccount(account) },
      );
      const thread = await EmailThread.create({
        business_id: businessId, account_id: accId, subject: subj, status: 'open',
        reply_needed: false, message_count: 1, unread_count: 0,
        last_message_at: now, last_message_direction: 'outbound', last_message_preview: preview,
        participants: composeParticipants,
      });
      // 고객·프로젝트 연결 — **우리가 보낸 메일도 걸어야 한다.**
      //   여태 발송 경로에는 매칭이 아예 없어서, 수신자가 고객이어도 스레드가 어디에도 안 걸렸다.
      //   술어는 services/mailLink.js 하나(받은 메일 경로와 같은 함수).
      try {
        await require('../services/mailLink').linkThread(thread, {
          addresses: [...toList, ...(Array.isArray(cc) ? cc : [])],
        });
      } catch (e) { console.warn('[mail/compose] linkThread', e.message); }
      const outMsg = await EmailMessage.create({
        thread_id: thread.id, business_id: businessId, direction: 'outbound',
        message_id: sendResult.messageId || `<planq-compose-${thread.id}-${now.getTime()}@planq>`,
        from_email: sendResult.fromEmail || account.email, from_name: sendResult.fromName || account.display_name || null,
        to_emails: toList,
        cc_emails: (Array.isArray(cc) && cc.length) ? cc : null,
        bcc_emails: (Array.isArray(bcc) && bcc.length) ? bcc : null,
        subject: subj, body_html: bodyHtmlOut2, body_text: preview,
        sent_by_user_id: req.user.id, is_read: true, ...deliveryFromSendResult(sendResult), sent_at: now,
      });
      for (const f of files) {
        await EmailAttachment.create({ message_id: outMsg.id, file_id: f.id, filename: f.file_name, mime_type: f.mime_type || null, size_bytes: f.file_size || null });
      }
      broadcastMail(req, businessId, 'mail:new', { thread_id: thread.id });
      if (thread.project_id) require('../services/mailLink').signalProjectHistory(req.app.get('io'), thread.project_id);
      return successResponse(res, {
        id: thread.id, thread_id: thread.id, rejected: sendResult.rejected,
        delivery_status: outMsg.delivery_status, suppressed: !!sendResult.suppressed,
      }, 'sent', 201);
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────
// 전달(Forward) — 원본 메시지를 새 수신자에게. 원본 첨부는 서버가 message_id 로 해석(재유지).
// POST /:biz/email-threads/:id/forward  body: { account_id, message_id, to[], cc?, bcc?, subject, body_html, attachment_file_ids? }
// ─────────────────────────────────────────────
// audit-exempt: 발송 원장은 email_messages 다(sent_by_user_id·수신자·delivery_status 가 행마다 남는다) — 같은 사건을 감사에 두 번 쓰지 않는다
router.post('/:businessId/email-threads/:id/forward',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'), emailSendLimiter,
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const threadId = Number(req.params.id);
      const { account_id, message_id, to, cc, bcc, subject, body_html, attachment_file_ids } = req.body || {};
      // ★ include_original (Irene 2026-08-24 "이메일 그대로 전달이 안돼") — 원문을 리치 에디터에
      //   통과시키면 <table>·인라인 스타일이 에디터 노드로 재해석돼 레이아웃이 깨지고 cid: 도 유실된다.
      //   사용자는 덧붙일 말만 쓰고, 원문은 서버가 srcMsg.body_html 을 손대지 않고 이어붙인다.
      // ★ 킬스위치 — 기본 **켜짐**. 끄려면 QMAIL_FORWARD_ENABLED=0 을 명시한다.
      //   옛 구현은 `!== '1'` 이라 **기본이 꺼짐**이었다. .env 는 배포 rsync 에서 보호되므로
      //   코드만 올라가고 플래그는 안 따라와, 운영에서만 "버튼은 보이는데 누르면 503" 이 됐다
      //   (실측: 프론트 FORWARD_ENABLED=true · 운영 .env 플래그 없음 · 운영 전달 발송 0건.
      //    Irene: "아무것도 전달 안된다"). 차단 목적은 Fable 검증 전까지였고 그건 끝났다
      //    (FABLE_VERIFY_QUEUE §5 · 커밋 7c461ece). 같은 코드베이스의 다른 게이트
      //    (CUE_TOOLS_ENABLED `!== '0'`, FEATURE_DOC_CONFIRM `|| 'on'`)와 모양을 맞춘다.
      if (process.env.QMAIL_FORWARD_ENABLED === '0') return errorResponse(res, 'forward_temporarily_disabled', 503, 'forward_temporarily_disabled');
      const includeOriginal = req.body?.include_original === true;
      if (!includeOriginal && !String(body_html || '').trim()) return errorResponse(res, 'body_required', 400);
      const toList = (Array.isArray(to) ? to : [to]).map(s => String(s || '').trim()).filter(Boolean);
      if (!toList.length) return errorResponse(res, 'recipient_required', 400);

      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      const accId = Number(account_id);
      if (!acctIds.includes(accId)) return errorResponse(res, 'account_not_accessible', 403);
      const account = await EmailAccount.findOne({ where: { id: accId, business_id: businessId } });
      if (!account) return errorResponse(res, 'account_not_found', 404);

      // 스레드 접근 — 답장과 **같은 검사**(내가 볼 수 있는 계정의 스레드). 전에는 이게 없어 같은 워크스페이스
      //   다른 멤버의 개인 메일함 메시지를 내 계정으로 외부 전달할 수 있었다(2026-09-27 점검).
      const srcThread = await EmailThread.findOne({
        where: { id: threadId, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
        attributes: ['id'],
      });
      if (!srcThread) return errorResponse(res, 'thread_not_found', 404);
      // 원본 메시지 — 스레드·비즈 격리. 원본 첨부 file_id 서버 해석(클라 신뢰 X).
      const srcMsg = await EmailMessage.findOne({ where: { id: Number(message_id), thread_id: threadId, business_id: businessId } });
      if (!srcMsg) return errorResponse(res, 'source_message_not_found', 404);
      const srcAtts = await EmailAttachment.findAll({ where: { message_id: srcMsg.id }, attributes: ['file_id'] });
      const origFileIds = srcAtts.map(a => a.file_id).filter(Boolean);
      const userFileIds = Array.isArray(attachment_file_ids) ? attachment_file_ids : [];
      // 원본 첨부 + 사용자 추가분의 **합집합** — 사용자가 원본 첨부를 다시 고르면 이중 첨부되던 것을 막는다.
      const { atts, files, denied: attDenied } = await resolveAttachments([...new Set([...origFileIds, ...userFileIds])], businessId, req.user, origFileIds);
      if (attDenied) return errorResponse(res, 'attachment_not_allowed', 403, 'attachment_not_allowed');
      const subj = String(subject || '').trim() || `Fwd: ${srcMsg.subject || ''}`;
      // 상세 응답이 base64 이미지를 `cid:planq-embed-N` 자리표시자로 바꿔 내려주므로 원본에서 되채운다.
      let composedHtml = String(body_html || '');
      if (includeOriginal) {
        // 인용 머리말은 답장과 같은 관문(buildForwardHeader) — ko/en + Asia/Seoul.
        //   옛 조립부는 toISOString() 이라 **UTC 로 9시간 어긋났고** 문구도 영어 고정이었다.
        //   언어는 답장과 같은 규칙: quote_locale 우선, 없으면 원문 언어를 따른다
        //   (영어 고객에게 한국어 머리말이 가는 사고를 답장에서 이미 겪었다).
        const { detectLang, cleanVisibleBody } = require('../services/emailBodyClean');
        const askedLoc = String(req.body?.quote_locale || '').toLowerCase();
        const fwdLocale = (askedLoc === 'en' || askedLoc === 'ko')
          ? askedLoc
          : detectLang(cleanVisibleBody(srcMsg.body_text, srcMsg.body_html), 'ko', srcMsg.subject || '');
        // to_emails/cc_emails 는 **{name,email} 객체 배열**이다 — 그냥 join 하면 [object Object] 가 찍힌다
        //   (2026-08-27 검증에서 실제로 그렇게 나왔다). 문자열 항목도 섞일 수 있어 둘 다 받는다.
        const addrLabel = (v) => (Array.isArray(v) ? v : [])
          .map((a) => (typeof a === 'string' ? a : (a && (a.name ? `${a.name} <${a.email || ''}>` : a.email)) || ''))
          .filter(Boolean).join(', ');
        const header = buildForwardHeader({
          date: srcMsg.sent_at,
          fromName: srcMsg.from_name,
          fromEmail: srcMsg.from_email,
          to: addrLabel(srcMsg.to_emails),
          cc: addrLabel(srcMsg.cc_emails),
          subject: srcMsg.subject,
          locale: fwdLocale === 'en' ? 'en' : 'ko',
          timeZone: await require('../services/emailQuote').senderTimeZone(req.user.id, businessId),
        });
        // 원문의 **내용은** 가공하지 않는다 — sanitize/에디터를 통과시키면 원문 보존이 깨진다.
        //   다만 <body> 껍데기의 배경은 원문 블록 안에 가둔다(isolateForwardedHtml).
        //   안 그러면 원문의 background 가 문서 전체에 적용돼 **내가 쓴 글까지 회색**이 되고
        //   어디까지가 내 말인지 사라진다(Irene: "분리가 안되고 혼란인데?").
        const isolated = isolateForwardedHtml(String(srcMsg.body_html || ''))
          || String(srcMsg.body_text || '');
        // 내가 덧붙인 말도 **자기 영역**을 갖는다 — 배경을 흰색으로 명시해 원문과 확실히 갈린다.
        const mine = String(composedHtml || '').trim()
          ? `<div style="background:#ffffff;color:#111827;font-size:14px;line-height:1.6">${composedHtml}</div>`
          : '';
        composedHtml = mine + header + isolated;
      }
      const bodyRestored = restoreEmbeddedImages(composedHtml, srcMsg.body_html);
      const bodyHtmlOut2 = inlineMailTableStyles(bodyRestored);

      let sendResult;
      try {
        // 표 인라인 — 저장본과 발송본에 같은 값 (전달은 인용을 붙이지 않는다: 원문이 이미 본문에 있다)
        sendResult = await sendMail(account, { to: toList, cc, bcc, subject: subj, html: bodyHtmlOut2, attachments: atts, fromAliasId: parseFromAliasId(req.body), signature: req.body.signature !== false, senderUserId: req.user.id, langHtml: String(req.body?.body_html || ''),
          // ★ 제목도 **사용자가 쓴 것만**. 서버 기본값('(제목 없음)'·'Fwd: 원제목')은 판정에서 뺀다 —
          //   detectLang 이 제목을 ×3 가중해서, 빈 제목의 짧은 영어 메일이 한국어로 뒤집혔다.
          langSubject: String(req.body?.subject || '') });
      } catch (e) {
        console.error('[qmail] forward send failed:', e.message);
        // ★ #378 — 본문 이미지 문제는 **사용자가 고칠 수 있는** 오류다(보안등급·용량·바이트 없음).
        //   502 로 뭉뚱그리면 "서버 탓" 으로 읽혀 무엇을 고쳐야 할지 알 수 없다.
        if (e.code && String(e.code).startsWith('mail_image_')) {
          return errorResponse(res, e.code, 400);
        }
        return errorResponse(res, `send_failed: ${e.message}`, 502);
      }

      const now = new Date();
      const preview = htmlToPreview(bodyRestored);
      // #200(b') — 전달도 수신자를 참여자로 박제한다.
      //   한계: 전달 스레드 제목은 `Fwd: ...` 접두를 정규화 없이 저장하는데(위 subj),
      //   findOrCreateThread step3 는 정규화 제목 완전일치라 참여자를 채워도 이 스레드에는
      //   붙지 않는다. 제목 저장 방식 변경은 목록 표시에 영향이 있어 이번 범위 밖 —
      //   전달 스레드는 In-Reply-To/References(step1·2)로만 이어진다.
      const fwdParticipants = mergeParticipants(
        [],
        [...toList, ...(Array.isArray(cc) ? cc : [])],
        { excludeEmails: await selfEmailsForAccount(account) },
      );
      const thread = await EmailThread.create({
        business_id: businessId, account_id: accId, subject: subj, status: 'open',
        reply_needed: false, message_count: 1, unread_count: 0,
        last_message_at: now, last_message_direction: 'outbound', last_message_preview: preview,
        participants: fwdParticipants,
      });
      // 고객·프로젝트 연결 — **우리가 보낸 메일도 걸어야 한다.**
      //   여태 발송 경로에는 매칭이 아예 없어서, 수신자가 고객이어도 스레드가 어디에도 안 걸렸다.
      //   술어는 services/mailLink.js 하나(받은 메일 경로와 같은 함수).
      try {
        await require('../services/mailLink').linkThread(thread, {
          addresses: [...toList, ...(Array.isArray(cc) ? cc : [])],
        });
      } catch (e) { console.warn('[mail/fwd] linkThread', e.message); }
      const outMsg = await EmailMessage.create({
        thread_id: thread.id, business_id: businessId, direction: 'outbound',
        message_id: sendResult.messageId || `<planq-fwd-${thread.id}-${now.getTime()}@planq>`,
        from_email: sendResult.fromEmail || account.email, from_name: sendResult.fromName || account.display_name || null,
        to_emails: toList,
        cc_emails: (Array.isArray(cc) && cc.length) ? cc : null,
        bcc_emails: (Array.isArray(bcc) && bcc.length) ? bcc : null,
        subject: subj, body_html: bodyHtmlOut2, body_text: preview,
        sent_by_user_id: req.user.id, is_read: true, ...deliveryFromSendResult(sendResult), sent_at: now,
      });
      for (const f of files) {
        await EmailAttachment.create({ message_id: outMsg.id, file_id: f.id, filename: f.file_name, mime_type: f.mime_type || null, size_bytes: f.file_size || null });
      }
      broadcastMail(req, businessId, 'mail:new', { thread_id: thread.id });
      if (thread.project_id) require('../services/mailLink').signalProjectHistory(req.app.get('io'), thread.project_id);
      return successResponse(res, {
        id: thread.id, thread_id: thread.id, rejected: sendResult.rejected,
        delivery_status: outMsg.delivery_status, suppressed: !!sendResult.suppressed,
      }, 'sent', 201);
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────
// 임시저장(Draft) — 본인 작성 중 메일 자동저장/복원. (business_id+user_id+thread_id) 키.
//   thread_id 없음 = 새 메일(compose) 초안, thread_id 있음 = 해당 스레드 답장 초안.
// GET    /:biz/email-drafts?thread_id=  → 본인 초안 1건(없으면 null)
// PUT    /:biz/email-drafts             → upsert
// DELETE /:biz/email-drafts?thread_id=  → 발송/취소 시 삭제
// ─────────────────────────────────────────────
// 초안 쓰기는 services/mailDrafts 한 벌 — AI 앱의 답장 초안(create_mail_reply_draft)도 같은 함수를 지난다(2026-10-04 M3-c).
const { draftThreadKey, upsertDraft } = require('../services/mailDrafts');
router.get('/:businessId/email-drafts',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const threadId = draftThreadKey(req.query.thread_id);
      const draft = await EmailDraft.findOne({ where: { business_id: businessId, user_id: req.user.id, thread_id: threadId } });
      return successResponse(res, draft || null);
    } catch (err) { next(err); }
  }
);
router.put('/:businessId/email-drafts', // audit-exempt: 본인 작성 중 초안 자동저장(user_id 행) — 발송은 email_messages 가 원장
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const { thread_id, account_id, in_reply_to_message_id, to_emails, cc_emails, bcc_emails, subject, body_html, attachment_file_ids } = req.body || {};
      const threadId = draftThreadKey(thread_id);
      const fields = {
        account_id: account_id || null,
        in_reply_to_message_id: in_reply_to_message_id || null,
        to_emails: Array.isArray(to_emails) ? to_emails : null,
        cc_emails: Array.isArray(cc_emails) ? cc_emails : null,
        bcc_emails: Array.isArray(bcc_emails) ? bcc_emails : null,
        subject: subject != null ? String(subject).slice(0, 500) : null,
        body_html: body_html != null ? String(body_html) : null,
        attachment_file_ids: Array.isArray(attachment_file_ids) ? attachment_file_ids : null,
      };
      const draft = await upsertDraft({ businessId, userId: req.user.id, threadId, fields });
      return successResponse(res, draft);
    } catch (err) { next(err); }
  }
);
router.delete('/:businessId/email-drafts', // audit-exempt: 본인 작성 중 초안 정리(user_id 행) — 발송·수신 메일 무변경
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const threadId = draftThreadKey(req.query.thread_id);
      const n = await EmailDraft.destroy({ where: { business_id: businessId, user_id: req.user.id, thread_id: threadId } });
      return successResponse(res, { deleted: n });
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────
// M3-C — AI 답변 제안 (Cue) — 마지막 inbound + 비즈니스 컨텍스트 → 답장 초안
// POST /:biz/email-threads/:id/ai-suggest → { suggestion(html), usage }
// ─────────────────────────────────────────────
router.post('/:businessId/email-threads/:id/ai-suggest', // audit-exempt: 답장 초안을 돌려줄 뿐 저장하지 않는다(사용량은 cue_usage)
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'), ...aiDraftLimiter,
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const threadId = Number(req.params.id);
      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      const thread = await EmailThread.findOne({ where: { id: threadId, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } } });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);

      const msgs = await EmailMessage.findAll({ where: { thread_id: threadId, business_id: businessId }, order: [['sent_at', 'ASC'], ['id', 'ASC']] });
      // 답할 메일 = 상대가 보낸 마지막 메일(반송·우리 주소에서 온 메일 제외) — services/mailReplyContext 한 곳
      const replyCtx = require('../services/mailReplyContext');
      const ours = await replyCtx.ourAddressesOf(businessId);
      const lastInbound = replyCtx.pickReplyTarget(msgs, ours);
      if (!lastInbound) return errorResponse(res, 'no_inbound_message', 400);

      // 본문 텍스트 확보 — 정리된 "새로 쓴 본문"(인용/전달/서명 제거) 우선. AI 입력·언어감지 공통.
      const { cleanVisibleBody, detectLang } = require('../services/emailBodyClean');
      const cleaned = cleanVisibleBody(lastInbound.body_text, lastInbound.body_html);
      const stripped = cleaned
        || lastInbound.body_text
        || String(lastInbound.body_html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
      const latestInboundText = (stripped || '').slice(0, 4000);
      if (!latestInboundText) return errorResponse(res, 'empty_inbound', 400);

      const biz = await Business.findByPk(businessId, { attributes: ['id', 'name', 'brand_name', 'default_language'] });
      // #153 — 답장은 받은 메일의 언어로. 정리된 본문의 ko/en 지배 비율로 판정(인용된 옛 한글 답장·
      //   한글 서명 한 글자에 ko 로 끌려가던 편향 제거). 워크스페이스 default 는 둘 다 0 일 때만. 명시 override 최우선.
      //   제목도 함께 본다(3배 가중) — 한글 제목 + 영문 템플릿 본문인 자동발송 메일을 구제한다.
      const detectedLang = detectLang(cleaned || latestInboundText, biz?.default_language || 'ko', thread.subject);
      const language = (req.body || {}).language || detectedLang;

      // M4 — 등록된 FAQ 활용: 들어온 질문과 강하게 매칭되는 FAQ(KbDocument category=faq)를
      //   AI 답변의 권위 있는 근거로 주입 → "다음 같은 질문 자동답변" 가치 실현. (raw cosine ≥ 0.80)
      let faqContext = null; let faqSources = [];
      try {
        const kbService = require('../services/kb_service');
        // 권한 — 부른 사람이 볼 수 있는 FAQ 이면서, 밖으로 나가는 답장이라 **일반 등급**만(2026-09-27 점검).
        const as = require('../middleware/access_scope');
        const faqScope = await as.getUserScope(req.user.id, Number(businessId), req.user.platform_role);
        const faqWhere = { [Op.and]: [as.kbDocumentsListWhereByLevel(faqScope), { security_level: 'general' }] };
        const search = await kbService.hybridSearch(businessId, latestInboundText, { category: 'faq', limit: 3, docWhere: faqWhere });
        // text-embedding-3-small(한국어) 기준 — genuine 매칭 ~0.6+, 비매칭 ~0.5↓. 0.55 로 분리.
        //   주입해도 LLM 이 "질문과 매칭될 때만 사용" 지시 받으므로 borderline 도 안전(날조 금지 유지).
        const strong = (search.kb_chunks || []).filter(c => (c.raw_score || 0) >= 0.55);
        if (strong.length) {
          faqContext = strong.map(c => `- ${c.document_title}: ${c.snippet}`).join('\n');
          faqSources = [...new Set(strong.map(c => c.document_title).filter(Boolean))];
        }
      } catch { /* FAQ 활용은 선택 — 실패해도 일반 초안 생성 */ }

      // #192 — 사용자 수정 요청(instruction) + 현재 초안(current_draft) 을 받아 초안을 다듬는다.
      //   입력 캡(costGuard 원칙): instruction 1000자 / current_draft 는 HTML strip 후 4000자.
      const instruction = String((req.body || {}).instruction || '').trim().slice(0, 1000) || null;
      const currentDraftRaw = (req.body || {}).current_draft;
      const currentDraft = currentDraftRaw
        ? String(currentDraftRaw).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 4000) || null
        : null;

      // 대화 흐름(누가 무엇을 말했는지) — 마지막 받은 메일 한 통만으로는 우리가 무엇을 물었는지 모른다.
      //   **최신부터** 예산 안에 담는다(옛 코드는 앞을 남기고 뒤를 잘라 최신 메일이 빠졌다 — services/mailReplyContext).
      const threadContext = replyCtx.buildThreadContext(msgs, lastInbound, ours);

      const cueOrch = require('../services/cue_orchestrator');
      const out = await cueOrch.generateEmailReplyDraft(businessId, {
        businessName: (biz && (biz.brand_name || biz.name)) || null,
        subject: thread.subject,
        latestInboundText,
        language,
        faqContext,
        userInstruction: instruction,
        currentDraft: instruction ? currentDraft : null,
        threadContext,
        // 인사말 이름 — 마지막 받은 메일의 보낸 사람 표시명(헤더). 서명의 이름이 있으면 모델이 그쪽을 우선한다.
        recipientName: (lastInbound.from_name || '').replace(/["']/g, '').trim() || null,
      });
      if (out.error === 'usage_limit_exceeded') return errorResponse(res, 'cue_usage_limit_exceeded', 429);
      if (out.error === 'llm_unavailable') return errorResponse(res, 'ai_unavailable', 503);
      // 받은 메일을 그대로 되돌려준 초안은 내보내지 않는다 — 조용히 붙여 놓는 것이 가장 나쁘다.
      if (out.error === 'echoed_inbound') return errorResponse(res, 'ai_echoed_inbound', 422);
      // 빈 초안 — 조용히 성공으로 내보내면 화면이 아무 말도 못 한다(2026-09-16).
      if (out.error === 'ai_empty') return errorResponse(res, 'ai_empty', 422);

      // 맺음 이름 — 이 답장이 실제로 나갈 신원(화면이 고른 보내는 주소)에서, 메일 언어로. 서명이 붙으면 이름은 서명이 싣는다.
      const mailClosing = require('../services/mailClosing');
      const fromAliasId = Number((req.body || {}).from_alias_id) || null;
      const replyAccountId = Number((req.body || {}).account_id) || null;   // 다른 메일함에서 답장할 때(발송과 같은 값)
      const closing = await mailClosing.closingFor({
        businessId, userId: req.user.id, threadId, accountId: replyAccountId, fromAliasId, draftText: out.content, language,
      });
      const body = mailClosing.applyClosing(out.content, closing, language);

      // 텍스트 → 안전한 HTML (문단/줄바꿈)
      const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const html = body.trim().split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');

      return successResponse(res, { suggestion: html, usage: out.usage, faq_used: faqSources.length > 0, faq_sources: faqSources });
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────
// #221 — **새 메일** AI 작성 (스레드 없음). Irene: "메일 작성폼, 새 메일에서도 ai로 작성할 수 있어야지"
// POST /:biz/email-threads/ai-compose  { instruction, to?, subject?, current_draft?, language? }
//   → { suggestion(html), usage }
//
//   ai-suggest 와 달리 받은 메일이 없다 — 사용자의 지시가 유일한 근거이므로 지시는 필수다.
//   라우트 자리: 스레드 자원이 아니지만 Q Mail 권한·격리 축이 같아 이 라우터에 둔다.
//   ★ 경로가 `email-threads/` 뒤 **한 세그먼트**라, 이 라우터의 POST 들(전부 `:id/...` 2세그먼트 이상
//     또는 bulk-* 리터럴) 중 어느 것에도 가려지지 않는다. 나중에 `POST /:businessId/email-threads/:id`
//     같은 한 세그먼트 라우트를 추가한다면 **그보다 위**에 있어야 한다 (Express 는 선언 순서로 매칭).
// ─────────────────────────────────────────────
router.post('/:businessId/email-threads/ai-compose', // audit-exempt: 새 메일 초안을 돌려줄 뿐 저장하지 않는다(사용량은 cue_usage)
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'), ...aiDraftLimiter,
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      // 입력 캡 (costGuard 원칙) — 지시 1000자 / 초안은 HTML strip 후 4000자
      const instruction = String((req.body || {}).instruction || '').trim().slice(0, 1000);
      if (!instruction) return errorResponse(res, 'instruction_required', 400);
      const to = String((req.body || {}).to || '').trim().slice(0, 300) || null;
      const subject = String((req.body || {}).subject || '').trim().slice(0, 300) || null;
      const draftRaw = (req.body || {}).current_draft;
      const currentDraft = draftRaw
        ? String(draftRaw).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 4000) || null
        : null;

      const biz = await Business.findByPk(businessId, { attributes: ['id', 'name', 'brand_name', 'default_language'] });
      // 언어는 명시 > 지시문 자체의 언어 > 워크스페이스 기본. 받은 메일이 없으므로 지시문으로 판정한다.
      const { detectLang } = require('../services/emailBodyClean');
      const language = (req.body || {}).language || detectLang(instruction, biz?.default_language || 'ko');

      const cueOrch = require('../services/cue_orchestrator');
      const out = await cueOrch.generateEmailComposeDraft(businessId, {
        businessName: (biz && (biz.brand_name || biz.name)) || null,
        instruction, to, subject, language, currentDraft,
      });
      if (out.error === 'usage_limit_exceeded') return errorResponse(res, 'cue_usage_limit_exceeded', 429);
      if (out.error === 'llm_unavailable') return errorResponse(res, 'ai_unavailable', 503);

      // 맺음 이름 — 새 메일이 나갈 계정·보내는 주소에서(답장과 같은 함수). 계정을 안 주면 첫 접근 계정.
      const mailClosing = require('../services/mailClosing');
      const closing = await mailClosing.closingFor({
        businessId, userId: req.user.id,
        accountId: Number((req.body || {}).account_id) || null,
        fromAliasId: Number((req.body || {}).from_alias_id) || null,
        draftText: out.content, language,
      });
      const body = mailClosing.applyClosing(out.content, closing, language);
      const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const html = body.trim().split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
      return successResponse(res, { suggestion: html, usage: out.usage });
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────
// #184 — 메일 본문 번역 (원본보기/번역하기 토글). 지정 언어로 번역, translateWithRetry 재사용(검출+재시도+한도).
// POST /:biz/email-threads/:id/messages/:msgId/translate  { target_lang } → { detected_language, target_lang, translated, cached }
// ─────────────────────────────────────────────
router.post('/:businessId/email-threads/:id/messages/:msgId/translate', // audit-exempt: 번역 결과(파생값)를 저장·반환 — 원문 무변경
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const threadId = Number(req.params.id);
      const msgId = Number(req.params.msgId);
      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      const thread = await EmailThread.findOne({ where: { id: threadId, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } } });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const msg = await EmailMessage.findOne({ where: { id: msgId, thread_id: threadId, business_id: businessId } });
      if (!msg) return errorResponse(res, 'message_not_found', 404);

      // 2026-10-30 — 한 번 번역한 것은 저장하고 다시 쓴다(services/mailTranslate). cached=true 면 AI 를 안 불렀다.
      const target = String((req.body || {}).target_lang || 'ko');
      const r = await require('../services/mailTranslate').translateMessage(msg, target, businessId);
      if (!r.ok) return errorResponse(res, r.error, r.status);
      return successResponse(res, { detected_language: r.detected_language, target_lang: target, translated: r.translated, cached: r.cached });
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────
// M3-B — PUT thread (스타/라벨/보관/연결) · assign · follow · email-labels CRUD
// ─────────────────────────────────────────────

// PUT /:biz/email-threads/:id — 부분 수정 (is_starred / labels / status(archive) / client_id / project_id)
router.put('/:businessId/email-threads/:id',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      const thread = await EmailThread.findOne({
        where: { id: req.params.id, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } },
      });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const b = req.body || {};
      const patch = {};
      if (typeof b.is_starred === 'boolean') patch.is_starred = b.is_starred;
      if (Array.isArray(b.labels)) patch.labels = b.labels.map(s => String(s).slice(0, 50)).filter(Boolean).slice(0, 20);
      if (b.status && ['open', 'archived'].includes(b.status)) patch.status = b.status;
      // ★ 2026-09-10 — 여기서 받은 id 가 **이 워크스페이스 것인지 확인하지 않고 있었다.**
      //   읽기는 business_id 로 막혀 있어 남의 데이터가 새어 나가지는 않지만, 남의(또는 없는)
      //   프로젝트·고객 id 가 그대로 저장돼 스레드가 어디에도 안 걸린 상태가 된다.
      //   "새 문은 형제 문의 검사를 그대로 가져와야" — 연결을 거는 쪽에서 소속을 확인한다.
      if ('client_id' in b) {
        const cid = b.client_id ? Number(b.client_id) : null;
        if (cid) {
          const owned = await Client.count({ where: { id: cid, business_id: businessId } });
          if (!owned) return errorResponse(res, 'client_not_in_workspace', 400);
        }
        patch.client_id = cid;
      }
      if ('project_id' in b) {
        const pid = b.project_id ? Number(b.project_id) : null;
        if (pid) {
          const owned = await Project.count({ where: { id: pid, business_id: businessId } });
          if (!owned) return errorResponse(res, 'project_not_in_workspace', 400);
        }
        patch.project_id = pid;
      }
      if (!Object.keys(patch).length) return errorResponse(res, 'no_fields', 400);
      const thBefore = thread.get({ plain: true, clone: true });
      await thread.update(patch);
      // 메일 이슈는 스레드 프로젝트를 따라간다 · 옛·새 프로젝트 히스토리 둘 다 다시 읽게(docs/PROJECT_HISTORY_MAIL_ISSUE_DESIGN.md)
      if ('project_id' in patch && (thBefore.project_id || null) !== (patch.project_id || null)) {
        const mailLink = require('../services/mailLink');
        await mailLink.syncThreadIssuesProject(thread.id, patch.project_id);
        mailLink.signalProjectHistory(req.app.get('io'), [thBefore.project_id, patch.project_id]);
      }
      const thDiff = auditDiff(thBefore, thread.get({ plain: true }), Object.keys(patch).filter((k) => k !== 'is_starred'));   // 별표는 개인 표시라 뺀다
      if (thDiff) logAudit(req, { action: 'mail.thread_update', targetType: 'email_thread', targetId: thread.id, businessId, ...thDiff });
      broadcastMail(req, businessId, 'mail:updated', { thread_id: thread.id, ...patch });
      return successResponse(res, { id: thread.id, ...patch });
    } catch (err) { next(err); }
  }
);

// POST /:biz/email-threads/:id/assign — body { user_id|null } (담당자 1명, EmailThreadParticipant.is_assigned)
router.post('/:businessId/email-threads/:id/assign',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const threadId = Number(req.params.id);
      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      const thread = await EmailThread.findOne({ where: { id: threadId, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } } });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const account = await EmailAccount.findOne({ where: { id: thread.account_id, business_id: businessId }, attributes: ['id', 'owner_user_id'] });
      if (!account) return errorResponse(res, 'account_not_found', 404);
      const userId = (req.body || {}).user_id ? Number(req.body.user_id) : null;
      const prevAssignee = (await EmailThreadParticipant.findOne({ where: { thread_id: threadId, is_assigned: true }, attributes: ['user_id'] }))?.user_id ?? null;
      // 2026-10-22 «답변 담당» = 답변 업무 한 건(services/mailReplyTask — Fable PASS). 지정하면 업무가 생기고(요청 알림 한 통),
      //   바꾸면 그 업무의 담당이 바뀌고(업무 작성자·관리자만 — 아니면 403), 해제하면 업무는 미배정으로 남는다.
      //   받는 사람이 이 메일 계정을 못 보면 400(업무 제목이 곧 메일 제목이다). 개인 메일 계정은 주인만.
      const r = await require('../services/mailReplyTask').assignReply({
        actor: { kind: 'user', userId: req.user.id, onBehalfOfUserId: null, platformRole: req.user.platform_role || null, req },
        businessId, thread, account, userId,
      });
      if (!r.ok) return errorResponse(res, r.code, r.http || 400);
      if (prevAssignee !== userId) logAudit(req, { action: 'mail.assign', targetType: 'email_thread', targetId: threadId, businessId, oldValue: { assignee_user_id: prevAssignee }, newValue: { assignee_user_id: userId, task_id: r.data.task_id } });
      broadcastMail(req, businessId, 'mail:updated', { thread_id: threadId, assignee_user_id: userId });
      // 업무가 안 생겼을 때만(업무 메뉴 권한 없음 등) 옛 «담당 지정» 알림을 보낸다 — 업무가 생겼으면 요청 알림 한 통으로 끝(Fable N4).
      if (!r.data.task_created && !r.data.task_id && userId && userId !== prevAssignee && userId !== req.user.id) {
        try {
          const { notify } = require('./notifications');
          await notify({
            userId, businessId, eventKind: 'mail',
            titleSpec: { feature: 'mail', action: 'mail_assigned', subject: String(thread.subject || '').slice(0, 60) },
            link: `/mail?thread=${threadId}`,
            entityType: 'email_thread', entityId: threadId,
            actorUserId: req.user.id,
            tag: `mail-${threadId}`,
            ioApp: req.app.get('io'),
          });
        } catch (e) { console.warn('[mail assign notify]', e.message); }
      }
      return successResponse(res, r.data);
    } catch (err) { next(err); }
  }
);

// POST /:biz/email-threads/:id/follow — body { follow: bool } (본인 팔로우)
router.post('/:businessId/email-threads/:id/follow', // audit-exempt: 본인 팔로우(user 행) — 메일·담당 무변경
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const threadId = Number(req.params.id);
      const acctIds = await accessibleAccountIds(businessId, req.user.id);
      const thread = await EmailThread.findOne({ where: { id: threadId, business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } } });
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const follow = !!(req.body || {}).follow;
      const [p] = await EmailThreadParticipant.findOrCreate({ where: { thread_id: threadId, user_id: req.user.id }, defaults: { thread_id: threadId, user_id: req.user.id } });
      await p.update({ is_following: follow });
      return successResponse(res, { thread_id: threadId, is_following: follow });
    } catch (err) { next(err); }
  }
);

// ─── 라벨 마스터 (businesses.email_labels JSON — 별도 테이블 X) ───
// #345 — 처음 쓰는 사람에게 줄 **제안** 태그. 저장된 것이 아니라 고르면 만들어지는 후보다.
//   Irene: "기본태그를 해놓을까?" — 빈 화면을 주면 무엇을 적어야 할지 몰라 아무도 안 쓴다.
//   ★ 자동으로 만들어 두지는 않는다. 워크스페이스마다 일하는 말이 달라서,
//     안 쓰는 태그가 미리 깔려 있으면 그것대로 방해가 된다. 고르는 순간에만 생긴다.
const SUGGESTED_LABELS = [
  { name: '계약', color: '#0EA5E9' },
  { name: '견적', color: '#14B8A6' },
  { name: '청구', color: '#F59E0B' },
  { name: '문의', color: '#8B5CF6' },
  { name: '채용', color: '#EC4899' },
  { name: '보관', color: '#64748B' },
];

router.get('/:businessId/email-labels',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const biz = await Business.findByPk(req.params.businessId, { attributes: ['id', 'email_labels'] });
      const labels = (biz && biz.email_labels) || [];
      // 이미 쓰고 있는 것과 겹치지 않는 제안만 같이 내려준다.
      const used = new Set(labels.map((l) => l.name));
      const suggested = SUGGESTED_LABELS.filter((l) => !used.has(l.name));
      // data 는 기존대로 **배열**을 유지한다(프론트가 그대로 쓴다). 제안은 형제 키로 얹는다
      //   — pagination 을 얹는 방식과 같다. 기존 호출은 무변경으로 동작한다.
      return res.json({ success: true, data: labels, suggested });
    } catch (err) { next(err); }
  }
);

router.post('/:businessId/email-labels',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'),
  async (req, res, next) => {
    try {
      const { name, color } = req.body || {};
      const nm = String(name || '').trim().slice(0, 50);
      if (!nm) return errorResponse(res, 'name_required', 400);
      const biz = await Business.findByPk(req.params.businessId);
      const labels = Array.isArray(biz.email_labels) ? [...biz.email_labels] : [];
      if (labels.some(l => l.name === nm)) return errorResponse(res, 'duplicate', 409);
      labels.push({ name: nm, color: /^#[0-9A-Fa-f]{6}$/.test(color) ? color : '#14B8A6' });
      await biz.update({ email_labels: labels });
      logAudit(req, { action: 'mail_label.create', targetType: 'business', targetId: biz.id, businessId: biz.id, newValue: labels[labels.length - 1] });
      return successResponse(res, labels, 'created', 201);
    } catch (err) { next(err); }
  }
);

router.put('/:businessId/email-labels/:name',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'),
  async (req, res, next) => {
    try {
      const oldName = decodeURIComponent(req.params.name);
      const { newName, color } = req.body || {};
      const biz = await Business.findByPk(req.params.businessId);
      const labels = Array.isArray(biz.email_labels) ? [...biz.email_labels] : [];
      const idx = labels.findIndex(l => l.name === oldName);
      if (idx < 0) return errorResponse(res, 'not_found', 404);
      const nm = newName ? String(newName).trim().slice(0, 50) : oldName;
      if (nm !== oldName && labels.some(l => l.name === nm)) return errorResponse(res, 'duplicate', 409);
      const prevLabel = labels[idx];
      labels[idx] = { name: nm, color: /^#[0-9A-Fa-f]{6}$/.test(color) ? color : labels[idx].color };
      await biz.update({ email_labels: labels });
      const labelDiff = auditDiff(prevLabel, labels[idx], ['name', 'color']);
      if (labelDiff) logAudit(req, { action: 'mail_label.update', targetType: 'business', targetId: biz.id, businessId: biz.id, ...labelDiff });
      return successResponse(res, labels);
    } catch (err) { next(err); }
  }
);

router.delete('/:businessId/email-labels/:name',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'),
  async (req, res, next) => {
    try {
      const name = decodeURIComponent(req.params.name);
      const biz = await Business.findByPk(req.params.businessId);
      const labels = Array.isArray(biz.email_labels) ? biz.email_labels.filter(l => l.name !== name) : [];
      const labelRemoved = Array.isArray(biz.email_labels) && labels.length < biz.email_labels.length;
      await biz.update({ email_labels: labels });
      if (labelRemoved) logAudit(req, { action: 'mail_label.delete', targetType: 'business', targetId: biz.id, businessId: biz.id, oldValue: { name } });
      return successResponse(res, labels, 'deleted');
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────────────────
// Q Mail M4 — FAQ 자동 클러스터링 제안 (사이클 N+80)
//   cron(emailFaqCluster) 이 만든 EmailFaqSuggestion(pending) 을 노출 → 등록(KbDocument FAQ)/무시.
// ─────────────────────────────────────────────────────────
const { EmailFaqSuggestion, KbDocument } = require('../models');

router.get('/:businessId/email-faq-suggestions',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const rows = await EmailFaqSuggestion.findAll({
        where: { business_id: businessId, status: 'pending' },
        order: [['occurrence_count', 'DESC'], ['updated_at', 'DESC']],
        limit: 50,
      });
      return successResponse(res, rows.map((r) => r.toJSON()));
    } catch (err) { next(err); }
  }
);

router.post('/:businessId/email-faq-suggestions/:id/accept',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const sug = await EmailFaqSuggestion.findOne({ where: { id: Number(req.params.id), business_id: businessId } });
      if (!sug) return errorResponse(res, 'not_found', 404);
      if (sug.status === 'accepted' && sug.kb_document_id) return successResponse(res, sug.toJSON()); // 멱등
      const doc = await KbDocument.create({
        business_id: businessId,
        title: String(sug.question).slice(0, 300),
        body: `Q. ${sug.question}\n\nA. ${sug.answer}`,
        source_type: 'faq',
        category: 'faq',
        vlevel: 'L3',
        uploaded_by: req.user.id,
        status: 'pending',
      });
      require('../services/kb_service').indexDocument(doc.id).catch((e) => console.error('[m4-faq] index', e.message));
      await sug.update({ status: 'accepted', kb_document_id: doc.id, created_by: req.user.id });
      logAudit(req, { action: 'mail.faq_accept', targetType: 'email_faq_suggestion', targetId: sug.id, businessId, newValue: { kb_document_id: doc.id } });
      return successResponse(res, { ...sug.toJSON(), status: 'accepted', kb_document_id: doc.id });
    } catch (err) { next(err); }
  }
);

router.post('/:businessId/email-faq-suggestions/:id/dismiss',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const sug = await EmailFaqSuggestion.findOne({ where: { id: Number(req.params.id), business_id: businessId } });
      if (!sug) return errorResponse(res, 'not_found', 404);
      const sugPrev = sug.status;
      await sug.update({ status: 'dismissed' });
      if (sugPrev !== 'dismissed') logAudit(req, { action: 'mail.faq_dismiss', targetType: 'email_faq_suggestion', targetId: sug.id, businessId, oldValue: { status: sugPrev } });
      return successResponse(res, sug.toJSON());
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────────────────
// Q Mail Phase B (N+87) — 메일 스레드에서 업무 추출 → Q Task 통합
//   task_extractor 파이프라인 재사용. 후보는 task_candidates(email_thread_id 스코프).
// ─────────────────────────────────────────────────────────
const { TaskCandidate } = require('../models');

// 스레드 소유권(접근) 검증 헬퍼
async function accessibleThread(req) {
  const businessId = Number(req.params.businessId);
  const acctIds = await accessibleAccountIds(businessId, req.user.id);
  return EmailThread.findOne({ where: { id: Number(req.params.id), business_id: businessId, account_id: { [Op.in]: acctIds.length ? acctIds : [0] } } });
}

// POST extract-tasks — 이 스레드에서 업무 후보 추출
router.post('/:businessId/email-threads/:id/extract-tasks', // audit-exempt: 대기(pending) 후보만 만든다 — 사람의 결정(등록·거절)이 기록된다 · 사용량은 cue_usage
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const thread = await accessibleThread(req);
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      // 2026-10-30 (Irene «권고대로» — AI 다시 만들기 점검 ②) — 이미 뽑은 뒤로 새 메일이 없으면 AI 를 다시 안 부른다.
      //   커서는 자동 추출(mailAutoExtract)과 같은 칸 last_extracted_email_message_id — 자동으로 뽑은 스레드도 다시 안 돈다.
      const lastMsg = await EmailMessage.findOne({ where: { thread_id: thread.id, business_id: businessId }, order: [['id', 'DESC']], attributes: ['id'] });
      if (lastMsg && thread.last_extracted_email_message_id >= lastMsg.id) {
        return successResponse(res, { candidates: [], message_count: 0, reason: 'already_extracted' });
      }
      const extractor = require('../services/task_extractor');
      const out = await extractor.extractEmailTaskCandidates({ emailThreadId: thread.id, userId: req.user.id, businessId });
      if (out.skipped === 'usage_limit_exceeded') return errorResponse(res, 'cue_usage_limit_exceeded', 429);
      // #179 — LLM 이 아예 안 돈 것(키 미설정·게이트웨이 폴백)을 "업무 없음"으로 위장하지 않는다.
      //   summarize 처럼 503 으로 표면화 → 프론트가 "AI 잠시 불가"로 구분 표시(무반응처럼 보이던 근본).
      if (out.fallback) return errorResponse(res, 'ai_unavailable', 503);
      if (lastMsg) await thread.update({ last_extracted_email_message_id: lastMsg.id });
      if ((out.candidates || []).length) {
        // 메일 후보 신호 — 개인 메일함은 주인에게만(services/candidateSignal · 2-C R7)
        await require('../services/candidateSignal').emitCandidates(req.app.get('io'), out.candidates, 'candidate:new');
      }
      return successResponse(res, { candidates: out.candidates || [], message_count: out.message_count || 0, reason: out.reason || null });
    } catch (err) {
      if (err.message === 'thread_not_found') return errorResponse(res, 'thread_not_found', 404);
      next(err);
    }
  }
);

// GET task-candidates — 이 스레드의 pending 후보
router.get('/:businessId/email-threads/:id/task-candidates',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const thread = await accessibleThread(req);
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const rows = await TaskCandidate.findAll({
        where: { email_thread_id: thread.id, status: 'pending',
          // 30일 지난 후보는 cron 이 숨긴다(candidateCleanup) — 대화방 패널과 같은 술어
          ...(req.query.include_hidden === 'true' ? {} : { hidden_at: null }) },
        include: [{ model: User, as: 'guessedAssignee', attributes: ['id', 'name'], required: false }],
        order: [['id', 'DESC']],
      });
      const items = rows.map((r) => r.toJSON());
      await applyMemberDisplayName(items, thread.business_id, ['guessedAssignee']);
      return successResponse(res, items);
    } catch (err) { next(err); }
  }
);

// POST register — 후보 → 정식 업무 (overrides: title/assignee_id/due_date/description)
router.post('/:businessId/email-threads/:id/task-candidates/:cid/register', // audit-exempt: 감사는 registerCandidate → taskActions.createTask 가 쓴다(task.create) — 한 사건을 두 행으로 쓰지 않는다
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const thread = await accessibleThread(req);
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const cand = await TaskCandidate.findOne({ where: { id: Number(req.params.cid), email_thread_id: thread.id } });
      if (!cand) return errorResponse(res, 'candidate_not_found', 404);
      const extractor = require('../services/task_extractor');
      // broadcast·알림·감사는 행동 계층(createTask)이 소유한다 — 여기서 또 쏘면 중복이다.
      const out = await extractor.registerCandidate(cand.id, req.user.id, req.body || {});
      return successResponse(res, out, 'registered', 201);
    } catch (err) {
      // 행동 계층의 거부는 그 상태 그대로 (cannot_assign·menu_forbidden 403 …) — 사람이 쓰는 POST /api/tasks 와 같은 코드
      if (err.http) return errorResponse(res, err.message, err.http);
      if (/candidate_(not_found|already_resolved)/.test(err.message)) return errorResponse(res, err.message, 400);
      next(err);
    }
  }
);

// POST reject — 후보 무시
router.post('/:businessId/email-threads/:id/task-candidates/:cid/reject',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'),
  async (req, res, next) => {
    try {
      const thread = await accessibleThread(req);
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const cand = await TaskCandidate.findOne({ where: { id: Number(req.params.cid), email_thread_id: thread.id } });
      if (!cand) return errorResponse(res, 'candidate_not_found', 404);
      const extractor = require('../services/task_extractor');
      await extractor.rejectCandidate(cand.id, req.user.id);
      logAudit(req, { action: 'task_candidate.reject', targetType: 'task_candidate', targetId: cand.id, businessId: thread.business_id, oldValue: { title: cand.title, email_thread_id: thread.id } });
      return successResponse(res, { id: cand.id, status: 'rejected' });
    } catch (err) { next(err); }
  }
);

// ─────────────────────────────────────────────────────────
// Q Mail Phase C (N+87) — 요약 / 이슈 / 노트 (Q Talk 우측 패널 패리티)
// ─────────────────────────────────────────────────────────
const { ProjectIssue, ProjectNote } = require('../models');

// POST summarize — 스레드 AI 요약 (on-demand)
router.post('/:businessId/email-threads/:id/summarize', // audit-exempt: AI 요약(파생값) 캐시 갱신 — 메일 원문·분류 무변경 · 사용량은 cue_usage
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const thread = await accessibleThread(req);
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const msgs = await EmailMessage.findAll({
        where: { thread_id: thread.id, business_id: businessId },
        order: [['sent_at', 'ASC'], ['id', 'ASC']],
        attributes: ['from_name', 'from_email', 'direction', 'subject', 'body_text', 'created_at'],
      });
      if (!msgs.length) return errorResponse(res, 'no_messages', 400);
      // 2026-10-30 — 요약한 뒤로 새 메일이 없으면 저장된 요약을 그대로 준다(AI 다시 안 부름).
      if (!(req.body || {}).language && require('../services/mailBrief').savedSummaryFresh(thread, msgs)) {
        return successResponse(res, { ai_summary: thread.ai_summary, ai_summary_at: thread.ai_summary_at, reused: true });
      }
      const threadText = require('../services/mailBrief').threadTextFor(msgs);   // 최신 메일 우선(브리프와 한 벌)
      const biz = await Business.findByPk(businessId, { attributes: ['default_language'] });
      const language = (req.body || {}).language || biz?.default_language || 'ko';
      const cueOrch = require('../services/cue_orchestrator');
      const out = await cueOrch.summarizeThread(businessId, { subject: thread.subject, threadText, language, ...require('../services/mailBrief').lastTurnOf(msgs, thread) });
      if (out.error === 'usage_limit_exceeded') return errorResponse(res, 'cue_usage_limit_exceeded', 429);
      if (out.error === 'llm_unavailable') return errorResponse(res, 'ai_unavailable', 503);
      const now = await saveThreadSummary(req, businessId, thread, out.content);
      return successResponse(res, { ai_summary: out.content, ai_summary_at: now });
    } catch (err) { next(err); }
  }
);
async function saveThreadSummary(req, businessId, thread, content) {
  const now = new Date();
  await thread.update({ ai_summary: content, ai_summary_at: now, ai_summary_model: require('../services/mailBrief').SUMMARY_MODEL_TAG });
  broadcastMail(req, businessId, 'mail:updated', { thread_id: thread.id, ai_summary: content, ai_summary_at: now });
  return now;
}

// ─── 메일 브리프 — 요약 + 검증 + 지금 어느 순간인가 ───
//   Irene 2026-09-08: "번역 옆에 메일 요약 및 검증이 나와서 누르면 … 실제 메일이 어떤 상황인지
//     믿어도 되는지 그리고 연결된 프로젝트나 고객이 있다면 추가로 어느 순간인지 알려줄 수 있어?"
//   ★ 검증(trust)·맥락(links)·상황(situation)은 **LLM 없이** 원장과 헤더로만 만든다.
//     LLM 이 죽어도 그 세 가지는 그대로 나온다(요약만 비고 ai_error 로 알린다).
//   POST 인 이유: 요약에 LLM 이 붙어 비용이 나간다 — 캐시 가능한 GET 처럼 보이면 안 된다.
router.post('/:businessId/email-threads/:id/brief', // audit-exempt: 읽기(요약·검증 계산) — 저장하지 않는다
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  ...perUserDaily('mail-brief', { perMin: 12, perDay: 200 }),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const thread = await accessibleThread(req);
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const biz = await Business.findByPk(businessId, { attributes: ['default_language'] });
      const language = (req.body || {}).language || biz?.default_language || 'ko';
      // 2026-10-30 — 저장된 스레드 요약이 아직 맞으면 AI 를 다시 부르지 않는다. 새로 만든 요약은 [요약] 칸과 같이 쓰게 저장.
      const { summary_content, ...brief } = await require('../services/mailBrief').buildBrief({ businessId, thread, language, reuse: !(req.body || {}).language });
      if (brief.error === 'no_messages') return errorResponse(res, 'no_messages', 400);
      if (summary_content && !(req.body || {}).language) await saveThreadSummary(req, businessId, thread, summary_content);
      return successResponse(res, brief);
    } catch (err) { next(err); }
  }
);

// ─── 이슈 (project_issues, email_thread_id 스코프) ───
router.get('/:businessId/email-threads/:id/issues',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const thread = await accessibleThread(req);
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      // 이슈도 코멘트다 — 시간 순(오래된 것 위)으로, 누가 썼는지 같이 (메모와 동일 규칙)
      const rows = await ProjectIssue.findAll({ where: { email_thread_id: thread.id }, order: [['id', 'ASC']] });
      const nameMap = await authorNameMap(Number(req.params.businessId), rows.map((r) => r.author_user_id));
      return successResponse(res, rows.map((r) => ({ ...r.toJSON(), author_name: nameMap[r.author_user_id] || null })));
    } catch (err) { next(err); }
  }
);
router.post('/:businessId/email-threads/:id/issues',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const thread = await accessibleThread(req);
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const body = String((req.body || {}).body || '').trim();
      if (!body) return errorResponse(res, 'body_required', 400);
      const issue = await ProjectIssue.create({
        project_id: thread.project_id || null, conversation_id: null, email_thread_id: thread.id,
        body: body.slice(0, 5000), author_user_id: req.user.id,
      });
      logAudit(req, { action: 'project_issue.create', targetType: 'project_issue', targetId: issue.id, businessId, newValue: { email_thread_id: thread.id, project_id: issue.project_id } }); // 본문은 싣지 않는다
      broadcastMail(req, businessId, 'mail:updated', { thread_id: thread.id, issue_added: true });
      if (issue.project_id) require('../services/mailLink').signalProjectHistory(req.app.get('io'), issue.project_id);
      const nameMap = await authorNameMap(businessId, [req.user.id]);
      return successResponse(res, { ...issue.toJSON(), author_name: nameMap[req.user.id] || null }, 'created', 201);
    } catch (err) { next(err); }
  }
);
router.delete('/:businessId/email-threads/:id/issues/:issueId',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'),
  async (req, res, next) => {
    try {
      const thread = await accessibleThread(req);
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const issue = await ProjectIssue.findOne({ where: { id: Number(req.params.issueId), email_thread_id: thread.id } });
      if (!issue) return errorResponse(res, 'not_found', 404);
      await issue.destroy();
      logAudit(req, { action: 'project_issue.delete', targetType: 'project_issue', targetId: issue.id, businessId: thread.business_id, oldValue: { email_thread_id: thread.id, project_id: issue.project_id } });
      if (issue.project_id) require('../services/mailLink').signalProjectHistory(req.app.get('io'), issue.project_id);
      return successResponse(res, { id: issue.id, deleted: true });
    } catch (err) { next(err); }
  }
);


// 작성자 표시명 — 워크스페이스 표시명(BusinessMember.name) 우선, 없으면 계정명(User.name).
//   memory: feedback_member_display_name_on_lists — 리스트에 계정명이 새어 나오면 안 된다.
async function authorNameMap(businessId, userIds) {
  const ids = [...new Set((userIds || []).filter(Boolean).map(Number))];
  if (!ids.length) return {};
  const [members, users] = await Promise.all([
    getMemberNameMap(businessId, ids),
    User.findAll({ where: { id: ids }, attributes: ['id', 'name'], raw: true }),
  ]);
  const out = {};
  for (const u of users) out[u.id] = u.name || null;
  for (const [uid, v] of members) if (v && v.name) out[uid] = v.name;
  return out;
}
// ─── 노트 (project_notes, email_thread_id 스코프, visibility) ───
router.get('/:businessId/email-threads/:id/notes',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'read'),
  async (req, res, next) => {
    try {
      const thread = await accessibleThread(req);
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      // personal 은 본인 것만. internal/shared 는 멤버 모두.
      const rows = await ProjectNote.findAll({
        where: { email_thread_id: thread.id, [Op.or]: [{ visibility: { [Op.ne]: 'personal' } }, { author_user_id: req.user.id }] },
        order: [['id', 'ASC']],
      });
      // 메모는 댓글이다 — 누가 언제 썼는지 없으면 대화가 안 된다. 이름은 워크스페이스 표시명 우선.
      const nameMap = await authorNameMap(Number(req.params.businessId), rows.map((r) => r.author_user_id));
      return successResponse(res, rows.map((r) => ({
        ...r.toJSON(),
        author_name: nameMap[r.author_user_id] || null,
      })));
    } catch (err) { next(err); }
  }
);
router.post('/:businessId/email-threads/:id/notes',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'),
  async (req, res, next) => {
    try {
      const businessId = Number(req.params.businessId);
      const thread = await accessibleThread(req);
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const b = req.body || {};
      const body = String(b.body || '').trim();
      if (!body) return errorResponse(res, 'body_required', 400);
      const visibility = ['personal', 'internal', 'shared'].includes(b.visibility) ? b.visibility : 'internal';
      const note = await ProjectNote.create({
        project_id: thread.project_id || null, conversation_id: null, email_thread_id: thread.id,
        author_user_id: req.user.id, visibility, body: body.slice(0, 5000),
      });
      logAudit(req, { action: 'project_note.create', targetType: 'project_note', targetId: note.id, businessId, newValue: { email_thread_id: thread.id, visibility } }); // 본문은 싣지 않는다
      if (visibility !== 'personal') broadcastMail(req, businessId, 'mail:updated', { thread_id: thread.id, note_added: true });
      const nameMap = await authorNameMap(businessId, [req.user.id]);
      return successResponse(res, { ...note.toJSON(), author_name: nameMap[req.user.id] || null }, 'created', 201);
    } catch (err) { next(err); }
  }
);
router.delete('/:businessId/email-threads/:id/notes/:noteId',
  authenticateToken, checkBusinessAccess, requireMenu('qmail', 'write'),
  async (req, res, next) => {
    try {
      const thread = await accessibleThread(req);
      if (!thread) return errorResponse(res, 'thread_not_found', 404);
      const note = await ProjectNote.findOne({ where: { id: Number(req.params.noteId), email_thread_id: thread.id } });
      if (!note) return errorResponse(res, 'not_found', 404);
      if (note.author_user_id !== req.user.id) return errorResponse(res, 'only_author', 403);
      await note.destroy();
      logAudit(req, { action: 'project_note.delete', targetType: 'project_note', targetId: note.id, businessId: thread.business_id, oldValue: { email_thread_id: thread.id, visibility: note.visibility } });
      return successResponse(res, { id: note.id, deleted: true });
    } catch (err) { next(err); }
  }
);

// 검증용 노출 — 이 파싱이 틀리면 표시≠실발신 사고가 난다. 단위 검증 가능해야 한다.
router._parseFromAliasId = parseFromAliasId;

module.exports = router;
