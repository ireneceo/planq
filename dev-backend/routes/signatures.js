// 서명 받기 — Phase A
//
// 두 트랙:
//   1) 멤버 라우트 (인증 필요): /api/posts/:id/signatures, /api/signatures/:id/*
//      → 발급 / 진행 조회 / 취소 / 재발송
//   2) 공개 라우트 (토큰 기반): /api/sign/:token/*
//      → OTP 발송·검증·서명·거절
//
// 보안:
//   - rate limit: OTP 발송 IP 1/min/3, token 5/5min
//   - OTP: 6 digit numeric, sha256 해시, 5분 TTL, 5회 lock 60min
//   - 토큰: 64 hex (256 bit)
//   - 모든 변이 transaction
//   - audit log: 발급·OTP·서명·거절·취소 모두 createAuditLog
//   - HTML 본문 sanitize: 공개 페이지에서 읽기 전용 PostEditor 가 처리
//
// Cron (별도 스크립트):
//   - status='sent'/'viewed' && expires_at < now → 'expired'

const express = require('express');
const { appUrl } = require('../utils/appUrl');
const router = express.Router();
// 지운 워크스페이스의 서명 링크는 닫힌다(10-09 A5 의 공개 라우터 규칙 — 서명만 빠져 있었다, 2026-10-23 보안 재점검).

// 서명 요청 메일이 실제로 안 나갔으면 감사에 남긴다(2026-12-07 감사 E3) — 요청 행의 상태(sent)는 그대로 둔다(화면 동작 불변).
//   «안 나감» = 발송 실패 또는 차단 주소. dev 의 «발송 꺼짐»(sending_disabled)·SMTP 미설정은 실패가 아니라 환경이라 남기지 않는다.
//   메일 기록(email_logs)에도 같은 결과가 서명 요청 id·워크스페이스·보낸 사람과 함께 남는다.
function signatureMailFailureAudit(req, row, res, kind) {
  try {
    if (!res || res.status === 'sent') return;
    const err = String(res.error || '');
    const real = res.status === 'failed' || err.startsWith('blocked_') || err === 'no_recipient';
    if (!real) return;
    require('../services/auditService').logAudit(req, {
      action: 'signature.email_failed', targetType: 'SignatureRequest', targetId: row.id, businessId: row.business_id,
      newValue: { kind, status: res.status, error: err.slice(0, 200), entity_type: row.entity_type, entity_id: row.entity_id },
    });
  } catch (e) { console.warn('[signatures] mail failure audit', e.message); }
}

router.param('token', (req, res, next, token) => {
  const M = require('../models');
  return require('../services/shareOpenable').workspaceAliveParam([[M.SignatureRequest, 'token']])(req, res, next, token);
});
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = require('express-rate-limit');
const { Op } = require('sequelize');
const {
  SignatureRequest, Post, Document, Business, BusinessMember, User, Conversation, Project,
  PostAttachment, File,
} = require('../models');
const { sequelize } = require('../config/database');
const { parseMaybeJson, buildEntitySnapshot, loadEntity, maybeUpdateEntityStatus } = require('../services/signatureCore');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { createAuditLog } = require('../middleware/audit');
const { sendSignatureRequestEmail, sendSignatureOtpEmail } = require('../services/emailService');
const { serialize, docAccessMap } = require('../services/signatureList');   // 서명 목록 세 벌이 같이 쓰는 응답 모양·문서 문
const { signProgressByEntities } = require('../services/signedDocument');   // 받은 서명 «N명 중 M명»
// 서명·확인 공용 조각 (services/signatureCore.js). 판정을 두 벌로 두지 않기 위해 여기서만 가져온다.
const {
  loadByToken, confirmLimiter, docConfirmEnabled, assertKind,
  isExpiredNow, notifyWorkspaceMembersOnSignature,
  canReadPostFn, canEditPostFn, postOfRequest, canManageRequest, assertMember,   // 멤버 라우트 = 그 문서의 읽기/편집 술어 (0-C C-1)
} = require('../services/signatureCore');

const APP_URL = appUrl();
const TOKEN_BYTES = 32;
const OTP_TTL_MIN = 5;
const OTP_LOCK_MIN = 60;
const OTP_MAX_ATTEMPTS = 5;
const DEFAULT_EXPIRY_DAYS = 14;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ─── Helpers ───
function genToken() { return crypto.randomBytes(TOKEN_BYTES).toString('hex'); }
// ★ Math.random() 금지 — V8 은 xorshift128+ 라 같은 프로세스에서 몇 개만 관측하면
//   내부 상태가 복원되고 **이후 OTP 가 예측된다.** 이 OTP 는 "링크 소지자" 와 "메일 주소 소유자" 를
//   묶는 유일한 결합자다(법적 효력 있는 서명·이메일 소유 증명). CSPRNG 로 뽑는다.
function genOtp() { return String(crypto.randomInt(100000, 1000000)); }
function sha256(text) { return crypto.createHash('sha256').update(String(text)).digest('hex'); }



async function getEntityTitle(entity) {
  if (!entity) return '문서';
  return entity.title || '문서';
}

// 양사 진행 집계 — signature_requests 만으로 표현 (entity.status 변경 안 함)
// Post.status enum (draft/published) 은 publish 차원이라 signing 과 별개.
// 서명 진행은 GET /signatures 에서 SignatureRequest 행 집계로 노출.
// 향후 별도 entity.signature_status 컬럼 추가 시 여기서 갱신 (Phase 2 검토).

/**
 * 서명 대상 동결 — "무엇에 서명하는가" 를 요청 생성 시점에 붙잡아 둔다 (2026-08-27).
 *
 * ★ 왜 필요한가: 서명 페이지는 열 때마다 문서의 **현재** 본문을 읽는다. 여태 그 상태로,
 *   서명 기록에는 누가·언제·어디서만 남고 **무엇에** 가 없었다. 서명 뒤 본문을 한 글자만 고쳐도
 *   그 서명이 무엇에 붙은 것인지 증명할 방법이 사라진다(운영 첫 실사용 직전 발견).
 *   본문은 전문을 남긴다 — 계약서는 재현이 곧 증거다. 첨부는 파일을 복제하지 않고
 *   files.content_hash 로 지문만 남긴다(파일은 스토리지에 그대로 있다).
 */
// ─── Rate Limit ───
const otpSendLimiter = rateLimit({
  windowMs: 60_000,
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${req.params.token || ''}:${ipKeyGenerator(req.ip)}`,
  message: { success: false, message: 'rate_limit_otp_send' },
});
const otpVerifyLimiter = rateLimit({
  windowMs: 5 * 60_000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${req.params.token || ''}:${ipKeyGenerator(req.ip)}`,
  message: { success: false, message: 'rate_limit_otp_verify' },
});

// ════════════════════════════════════════════════════════════
// 멤버 라우트 (인증 필요)
// ════════════════════════════════════════════════════════════

// POST /api/posts/:id/signatures
// body: { signers: [{ email, name? }, ...], note?, expires_in_days?, send_chat?: boolean, conversation_id?: number }
// 응답: { signatures: [...], chat_message_id?: number }
router.post('/posts/:id/signatures', authenticateToken, async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const post = await Post.findByPk(req.params.id, { transaction: t });
    if (!post) { await t.rollback(); return errorResponse(res, 'not_found', 404); }
    if (!(await assertMember(req.user.id, post.business_id, req.user.platform_role === 'platform_admin'))) {
      await t.rollback(); return errorResponse(res, 'forbidden', 403);
    }
    if (!(await canEditPostFn()(req.user.id, post, req.user.platform_role))) { await t.rollback(); return errorResponse(res, 'forbidden', 403); }

    // 서명란(2026-09-22) — signers[].slot(칸 번호) · party('us' 보내는 쪽 | 'them' 받는 쪽) · user_id(보내는 쪽 멤버)
    //   보내는 쪽은 **이메일 링크를 보내지 않는다.** 멤버가 앱 안에서(로그인 상태) 서명한다 — POST /signatures/:id/sign-internal
    const signers = Array.isArray(req.body?.signers) ? req.body.signers : [];
    if (signers.length === 0) { await t.rollback(); return errorResponse(res, 'signers_required', 400); }
    if (signers.length > 10) { await t.rollback(); return errorResponse(res, 'too_many_signers', 400); }
    const note = req.body?.note ? String(req.body.note).slice(0, 1000) : null;
    const expiresInDays = Math.min(Math.max(Number(req.body?.expires_in_days || DEFAULT_EXPIRY_DAYS), 1), 90);
    const expiresAt = new Date(Date.now() + expiresInDays * 86400 * 1000);

    // 발송자 + 워크스페이스 정보
    const sender = await require('../services/displayName').getMemberDisplayNameByUser(post.business_id, req.user.id);   // 받는 쪽에 보이는 이름 = 워크스페이스 표시명
    const business = await Business.findByPk(post.business_id, { attributes: ['name', 'brand_name'], transaction: t });

    // #239 — 서명 요청(sign) vs 확인 요청(confirm). 모르는 값이면 sign 으로 떨어진다(fail-safe:
    //   기존 클라이언트가 kind 를 안 보내도 종전과 똑같이 동작).
    const kind = req.body?.kind === 'confirm' ? 'confirm' : 'sign';
    if (kind === 'confirm' && String(process.env.FEATURE_DOC_CONFIRM || 'on').toLowerCase() === 'off') {
      await t.rollback(); return errorResponse(res, 'feature_disabled', 503);
    }

    // 서명 대상 동결 — 서명자별로 같은 값이므로 루프 밖에서 한 번만 계산한다.
    const snapshot = await buildEntitySnapshot('post', post, t, { user: req.user });

    // ★ 2026-10-05 서명 항목 — 서명 요청은 **서명 칸이 있어야** 보낸다(화면만 막으면 다른 문이 우회한다).
    //   판정·서명일 표기 고정은 services/signatureItems 한 곳(docs/SIGNATURE_ITEMS_DESIGN.md §9).
    const items = await require('../services/signatureItems').planRequiredItems({
      kind, contentSnapshot: snapshot.content_snapshot, signers, userId: req.user.id, businessId: post.business_id, transaction: t,
    });
    if (!items.ok) { await t.rollback(); return errorResponse(res, items.code, 400); }
    const requiredFor = items.requiredFor;

    // D5(2026-10-22) — 회차에 거절·만료만 남아 있으면(열린·서명 행 0) 그 회차를 닫고 새로 시작한다.
    //   안 그러면 옛 거절 행이 회차에 남아 서명본 고정본이 «고치기 전 본문» 이 된다. 확인 요청(confirm)은 회차 밖.
    if (kind === 'sign') {
      await require('../services/signatureRound').autoSupersedeStale({ postId: post.id, businessId: post.business_id, userId: req.user.id, transaction: t });
    }

    // 멱등 처리: 같은 (entity, signer_email) 의 pending/sent/viewed 가 있으면 그것 갱신
    const created = [];
    for (const s of signers) {
      const party = s.party === 'us' ? 'us' : 'them';
      const slot = Number.isFinite(Number(s.slot)) && Number(s.slot) > 0 ? Number(s.slot) : null;
      let email = String(s.email || '').trim().toLowerCase();
      let name = s.name ? String(s.name).slice(0, 100) : null;
      let signerUserId = null;
      if (party === 'us') {
        // 보내는 쪽 — 우리 워크스페이스 멤버여야 한다. 아무 이메일이나 «우리» 로 둔갑시키지 않는다.
        signerUserId = Number(s.user_id) || req.user.id;
        if (!(await assertMember(signerUserId, post.business_id, false))) {
          await t.rollback(); return errorResponse(res, 'invalid_internal_signer', 400);
        }
        const u = await User.findByPk(signerUserId, { attributes: ['email', 'name'], transaction: t });
        if (!u) { await t.rollback(); return errorResponse(res, 'invalid_internal_signer', 400); }
        email = String(u.email).toLowerCase();
        name = name || u.name || null;
      }
      if (!EMAIL_RE.test(email)) { await t.rollback(); return errorResponse(res, `invalid_email: ${email}`, 400); }
      const existing = await SignatureRequest.findOne({
        where: {
          entity_type: 'post', entity_id: post.id, business_id: post.business_id,
          signer_email: email,
          // #239 — kind 를 조건에 넣는다. 같은 사람에게 서명 요청과 확인 요청을 각각 보낼 수 있어야
          //   하는데, 빼면 먼저 보낸 쪽이 재발송으로 덮어써져 한 종류만 존재하게 된다.
          kind,
          status: { [Op.in]: ['pending', 'sent', 'viewed'] },
        },
        transaction: t,
      });
      let row;
      if (existing) {
        // 만료·메모 갱신, 토큰 그대로 (재발송)
        await existing.update({
          signer_name: name || existing.signer_name,
          slot: slot != null ? slot : existing.slot,
          party, signer_user_id: signerUserId,
          ...(kind === 'sign' ? { required_items: requiredFor(slot != null ? slot : existing.slot) } : {}),
          note, expires_at: expiresAt,
          reminder_count: existing.reminder_count + 1,
          last_reminder_at: new Date(),
          // 보내는 쪽은 메일이 나가지 않는다 — 'sent' 로 두면 «발송됨» 이 거짓말이 된다.
          status: party === 'us' ? 'pending' : 'sent',
        }, { transaction: t });
        row = existing;
      } else {
        row = await SignatureRequest.create({
          entity_type: 'post', entity_id: post.id, business_id: post.business_id,
          requester_user_id: req.user.id,
          signer_email: email, signer_name: name,
          slot, party, signer_user_id: signerUserId,
          token: genToken(),
          required_items: kind === 'sign' ? requiredFor(slot) : null,
          kind,
          note, expires_at: expiresAt, status: party === 'us' ? 'pending' : 'sent',
          // 서명 대상 동결 — 재발송(existing)에는 다시 찍지 않는다.
          //   이미 상대가 본 대상을 조용히 바꾸면 그게 더 큰 사고다.
          ...snapshot,
        }, { transaction: t });
      }
      created.push(row);
    }

    const promoted = await require('../services/actions/post_actions').publishDraftOnRequest(post, t);   // draft 면 발행(상태만)
    // 공개 범위 바닥(2026-10-23 Fable) — 서명·확인 요청이 걸린 문서는 «나만 보기» 로 둘 수 없다. 같은 트랜잭션에서 L2 로 올린다.
    const visibilityRaised = await require('../services/signatureCore').raisePostToSignatureFloor(post, { transaction: t });
    // 이메일 발송 (rollback 가능 — sendEmail 실패해도 DB rollback 안 함; 단 OTP 와 다르게 sign 요청 자체는 idempotent)
    await t.commit(); if (promoted) require('../services/actions/post_actions').afterDraftPublishedOnRequest(req, post, `signature.${kind}`);
    if (visibilityRaised) {
      require('../services/auditService').logAudit(req, { action: 'post.visibility_change', targetType: 'post', targetId: post.id, businessId: post.business_id,
        oldValue: { vlevel: visibilityRaised.from }, newValue: { vlevel: visibilityRaised.to, project_id: post.project_id, reason: 'signature_floor' } });
      if (!promoted) { try { require('./posts').broadcastPost(req, post, 'post:updated'); } catch (e) { console.warn('[signatures] floor broadcast', e.message); } }
    }

    // 트랜잭션 커밋 후 외부 호출 (이메일·채팅)
    const docTitle = post.title;
    const wsSender = await require('../services/workspaceSender').loadWorkspaceSender(post.business_id);
    for (const row of created) {
      // 보내는 쪽(우리 멤버)에게는 서명 링크 메일 대신 앱 알림 — 앱 안에서 서명한다(services/signatureCore 한 곳)
      if (row.party === 'us') { require('../services/signatureCore').notifyUsSigners([row], { post, docTitle, senderName: sender?.name || '', business, actorUserId: req.user.id }); continue; }
      const signUrl = `${APP_URL}/sign/${row.token}`;
      const mailRes = await sendSignatureRequestEmail({
        to: row.signer_email,
        docTitle,
        senderName: sender?.name || '',
        ...wsSender,
        signerName: row.signer_name,
        message: row.note,
        signUrl,
        expiresAt: row.expires_at,
        businessId: post.business_id, relatedEntityId: row.id, initiatedBy: req.user.id,
      }).catch((e) => ({ status: 'failed', error: e.message }));
      signatureMailFailureAudit(req, row, mailRes, 'request');
    }

    // 채팅 카드 발송 (옵션)
    let chatMessageId = null;
    const sendChat = !!req.body?.send_chat;
    const convId = Number(req.body?.conversation_id || 0);
    if (sendChat && convId) {
      const conv = await Conversation.findOne({ where: { id: convId, business_id: post.business_id } });
      if (conv && await require('../middleware/access_scope').canAccessConversation(req.user.id, conv)) {   // 볼 수 있는 방에만 — 사적 대화방은 참여자만(D3)
        // ★ 2026-09-22 — 카드에 **토큰 URL 을 싣지 않는다.** 방에 있는 누구나 그 사람 대신
        //   서명 화면에 들어갈 수 있었다(링크 자체가 열쇠다). 카드는 제목·서명자·진행만 보여주고,
        //   [서명하기] 는 본인 이메일을 받아 그 주소로 링크를 보낸다(POST /api/sign/request-link).
        // 카드 쓰기는 services/chatPost 한 문 — 방송·알림까지(2026-10-08 0-H, 옛: Message.create 만).
        const msg = await require('../services/chatPost').postCardMessage({
          // 카드 대체 글(목록 미리보기·푸시)은 워크스페이스 기본 언어로 — 고객이 같이 보는 방이다(2026-12-08 외국인 사용성 P1)
          conv, senderId: req.user.id, io: req.app.get('io'),
          content: `${/^en/i.test((await Business.findByPk(post.business_id, { attributes: ['default_language'] }))?.default_language || '') ? '[Signature request]' : '[서명 요청]'} ${docTitle}`,
          meta: {
            card_type: 'signature_request',
            entity_type: 'post', entity_id: post.id,
            title: docTitle,
            signers: created.filter(c => c.party !== 'us').map(c => ({ email: c.signer_email, status: c.status })),
            note: created[0]?.note || null,
          },
        });
        chatMessageId = msg.id;
      }
    }

    // Audit
    createAuditLog({
      userId: req.user.id, businessId: post.business_id,
      action: 'signature.request',
      targetType: 'Post', targetId: post.id,
      metadata: { signers: created.map(c => c.signer_email), expires_at: expiresAt },
    });

    // 확인필요 갱신 — 발행 워크스페이스 (서명자 측은 다른 워크스페이스에 있을 수 있어 따로 관리)
    const io = req.app.get('io');
    if (io) io.to(`business:${post.business_id}`).emit('inbox:refresh', { reason: 'signature_created', entity_type: 'post', entity_id: post.id });

    // SMTP 미설정 시 dev 콘솔 로그 (운영에선 X)
    if (!process.env.SMTP_HOST) {
      created.forEach(row => {
        console.log(`[DEV-SIGN] signer=${row.signer_email} url=${APP_URL}/sign/${row.token}`);
      });
    }

    return successResponse(res, {
      signatures: created.map((c) => serialize(c)),
      chat_message_id: chatMessageId,
      visibility_raised: visibilityRaised,
    }, 'Signature requests sent');
  } catch (err) {
    try { await t.rollback(); } catch { /* */ }
    next(err);
  }
});

// GET /api/posts/:id/signatures — 진행 조회
router.get('/posts/:id/signatures', authenticateToken, async (req, res, next) => {
  try {
    const post = await Post.findByPk(req.params.id);
    if (!post) return errorResponse(res, 'not_found', 404);
    if (!(await assertMember(req.user.id, post.business_id, req.user.platform_role === 'platform_admin'))
      || !(await canReadPostFn()(req.user, post))) return errorResponse(res, 'forbidden', 403);
    const list = await SignatureRequest.findAll({
      where: { entity_type: 'post', entity_id: post.id, business_id: post.business_id },
      order: [['created_at', 'ASC']],
    });
    return successResponse(res, list.map((r) => serialize(r)));
  } catch (err) { next(err); }
});

// GET /api/posts/:id/signature-scope — 서명 요청을 보내면 **함께 나가는 것** 미리보기 (2026-10-05)
//   요청 창이 «받는 사람에게 함께 공개되는 문서 N건 · 보안등급으로 빠지는 파일» 을 보내기 전에 말한다.
//   판정은 동결(buildEntitySnapshot)과 같은 함수 — 창이 말한 것과 실제로 나가는 것이 갈라지지 않는다.
//   권한은 요청 생성(POST)과 같은 문 — 워크스페이스 멤버.
router.get('/posts/:id/signature-scope', authenticateToken, async (req, res, next) => {
  try {
    const post = await Post.findByPk(req.params.id);
    if (!post) return errorResponse(res, 'not_found', 404);
    if (!(await assertMember(req.user.id, post.business_id, req.user.platform_role === 'platform_admin'))
      || !(await canEditPostFn()(req.user.id, post, req.user.platform_role))) return errorResponse(res, 'forbidden', 403);
    const scope = await require('../services/signatureCore').planOutboundScope(post, { user: req.user });
    return successResponse(res, {
      files: scope.files.map((f) => ({ file_id: f.file_id, name: f.name, security_level: f.security_level, included: f.included })),
      docs: scope.docs.map((d) => ({ post_id: d.post_id, title: d.title, security_level: d.security_level, included: d.included })),
    });
  } catch (err) { next(err); }
});

// DELETE /api/signatures/:id — 취소
router.delete('/signatures/:id', authenticateToken, async (req, res, next) => {
  try {
    const sr = await SignatureRequest.findByPk(req.params.id);
    if (!sr) return errorResponse(res, 'not_found', 404);
    if (!(await assertMember(req.user.id, sr.business_id, req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    if (!(await canManageRequest(req, sr))) return errorResponse(res, 'forbidden', 403);
    if (sr.status === 'signed' || sr.status === 'rejected' || sr.status === 'superseded') {
      return errorResponse(res, 'already_finalized', 400);
    }
    await sr.update({ status: 'canceled' });
    createAuditLog({
      userId: req.user.id, businessId: sr.business_id, action: 'signature.cancel',
      targetType: 'SignatureRequest', targetId: sr.id,
    });
    // 보낸 서명·서명 관리 목록이 취소를 바로 보도록(2026-10-23 — 생성·서명·거절·회차 닫기는 이미 쏜다)
    const io = req.app.get('io');
    if (io) io.to(`business:${sr.business_id}`).emit('inbox:refresh', { reason: 'signature_canceled', entity_type: sr.entity_type, entity_id: sr.entity_id });
    return successResponse(res, { canceled: true });
  } catch (err) { next(err); }
});

// POST /api/signatures/:id/reminder — 재발송
router.post('/signatures/:id/reminder', authenticateToken, async (req, res, next) => {
  try {
    const sr = await SignatureRequest.findByPk(req.params.id);
    if (!sr) return errorResponse(res, 'not_found', 404);
    if (!(await assertMember(req.user.id, sr.business_id, req.user.platform_role === 'platform_admin'))) {
      return errorResponse(res, 'forbidden', 403);
    }
    if (!(await canManageRequest(req, sr))) return errorResponse(res, 'forbidden', 403);
    if (sr.status !== 'sent' && sr.status !== 'viewed') {
      return errorResponse(res, 'cannot_remind', 400);
    }
    const post = await Post.findByPk(sr.entity_id);
    const sender = await require('../services/displayName').getMemberDisplayNameByUser(sr.business_id, req.user.id);   // 워크스페이스 표시명
    const wsSender = await require('../services/workspaceSender').loadWorkspaceSender(sr.business_id);
    const signUrl = `${APP_URL}/sign/${sr.token}`;
    const mailRes = await sendSignatureRequestEmail({
      to: sr.signer_email,
      docTitle: post?.title || '문서',
      senderName: sender?.name || '', ...wsSender,
      signerName: sr.signer_name, message: sr.note,
      signUrl, expiresAt: sr.expires_at,
      businessId: sr.business_id, relatedEntityId: sr.id, initiatedBy: req.user.id,
    }).catch((e) => ({ status: 'failed', error: e.message }));
    signatureMailFailureAudit(req, sr, mailRes, 'reminder');
    await sr.update({ reminder_count: sr.reminder_count + 1, last_reminder_at: new Date() });
    // 감사 — 외부 발송 트리거. 서명 링크(토큰)는 싣지 않는다.
    createAuditLog({ userId: req.user.id, businessId: sr.business_id, action: 'signature.reminder', targetType: 'SignatureRequest', targetId: sr.id,
      newValue: { signer_email: sr.signer_email, entity_type: sr.entity_type, entity_id: sr.entity_id, reminder_count: sr.reminder_count } });
    if (!process.env.SMTP_HOST) console.log(`[DEV-SIGN-REMIND] ${sr.signer_email} ${signUrl}`);
    const io = req.app.get('io');
    if (io) io.to(`business:${sr.business_id}`).emit('inbox:refresh', { reason: 'signature_reminded', entity_type: sr.entity_type, entity_id: sr.entity_id });
    return successResponse(res, { sent: true, reminder_count: sr.reminder_count });
  } catch (err) { next(err); }
});

// ════════════════════════════════════════════════════════════
// 받은 서명 archive — cross-workspace
// GET /api/signatures/received?status=&workspace=&q=&limit=&offset=
// signer_email = req.user.email 인 SignatureRequest 모두 (어느 워크스페이스든)
// ════════════════════════════════════════════════════════════
router.get('/signatures/received', authenticateToken, async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
    const wsId = req.query.workspace ? Number(req.query.workspace) : null;
    const where = { signer_email: req.user.email };
    if (wsId) where.business_id = wsId;
    if (req.query.status && req.query.status !== 'all') {
      // 'open' = 아직 서명 안 한 것 전부(pending — 보내는 쪽 앱 안 서명 · sent · viewed). 화면의 «대기» 필터.
      //   여태 화면이 'sent' 하나만 보내 열어 본(viewed)·보내는 쪽(pending) 요청이 «대기» 에서 빠졌다(2026-10-05).
      where.status = req.query.status === 'open'
        ? { [Op.in]: ['pending', 'sent', 'viewed'] }
        : String(req.query.status);
    }
    const total = await SignatureRequest.count({ where });
    const rows = await SignatureRequest.findAll({
      where,
      order: [['created_at', 'DESC']],
      limit, offset,
    });

    // entity title 보강 (Post 위주)
    const postIds = rows.filter(r => r.entity_type === 'post').map(r => r.entity_id);
    const posts = postIds.length > 0
      ? await Post.findAll({ where: { id: postIds } })   // 읽기·편집 판정이 범위 칸(vlevel·project_id·…)을 쓴다
      : [];
    const titleMap = new Map(posts.map(p => [p.id, p.title]));

    // 문서로 가는 문(2026-10-23 Irene «받은서명 메뉴에서 문서 보기 … 수정 안되면 안된다고 하고 되면 되게») —
    //   보는 사람 기준 불리언만 싣는다. 읽기 = 본문과 같은 canReadPost, 편집 = 문서 상세 can_edit 와 같은 두 판정
    //   (멤버 이상 ∧ canEditPost) + 서명 잠금. 읽을 수 없으면 편집 칸은 계산하지 않는다(그 문서 정보를 더 내지 않는다).
    //   edit_block: null(바로 편집) · signature_locked(문서의 [고쳐서 다시 보내기] 로 풀 수 있다) ·
    //               signature_signed(받는 분이 이미 서명 — 복사해 새로) · no_permission.
    const docMap = await docAccessMap(req.user, posts);

    // workspace 라벨 보강 (cross-workspace 구분용)
    const bizIds = Array.from(new Set(rows.map(r => r.business_id)));
    const bizs = bizIds.length > 0
      ? await Business.findAll({ where: { id: bizIds }, attributes: ['id', 'name', 'brand_name'] })
      : [];
    const bizMap = new Map(bizs.map(b => [b.id, b]));

    // 검색 (q): entity title 매칭 (단순 client-side 필터)
    let items = rows.map(s => ({
      ...serialize(s, { withLink: true }),
      entity_title: s.entity_type === 'post' ? (titleMap.get(s.entity_id) || '문서') : '문서',
      doc: s.entity_type === 'post' ? (docMap.get(s.entity_id) || null) : null,
      workspace: bizMap.get(s.business_id) ? {
        business_id: s.business_id,
        brand_name: bizMap.get(s.business_id).brand_name || bizMap.get(s.business_id).name,
        // 받는 입장이라 role 은 'client' 로 표시 (단 owner/member 가 자기에게 발송한 경우도 있을 수 있음 — 그 경우도 받는 시점은 동일)
        role: 'client',
      } : null,
    }));
    if (req.query.q) {
      const q = String(req.query.q).toLowerCase();
      items = items.filter(it => (it.entity_title || '').toLowerCase().includes(q));
    }

    // 서명 진행(2026-10-21 Irene «서명 리스트에서 상대는 서명 아직 안한거 표시해야지 … 몇 명 서명자고 몇 명 되었는지») —
    //   같은 문서(같은 워크스페이스)의 서명 라운드를 서명본과 같은 조건으로 센다. 상대의 이메일·이름은 싣지 않는다(칸·쪽·상태만).
    const signPostIds = Array.from(new Set(rows.filter(r => r.entity_type === 'post' && (r.kind || 'sign') === 'sign').map(r => r.entity_id)));
    const progressMap = await signProgressByEntities('post', signPostIds);
    const nowMs = Date.now();
    const effStatus = (r) => (['pending', 'sent', 'viewed'].includes(r.status) && r.expires_at && new Date(r.expires_at).getTime() < nowMs
      ? 'expired' : r.status);
    items = items.map((it) => {
      if (it.entity_type !== 'post' || it.kind !== 'sign') return it;
      const round = progressMap.get(`${it.business_id}:${it.entity_id}`) || [];
      if (!round.length) return it;
      return {
        ...it,
        progress: {
          total: round.length,
          signed: round.filter(r => r.status === 'signed').length,
          others: round.filter(r => r.id !== it.id).map(r => ({ party: r.party, slot: r.slot, status: effStatus(r) })),
        },
      };
    });

    // 워크스페이스 목록 (필터 UI 용 — 받은 적 있는 워크스페이스 모두)
    const allRowsForWs = await SignatureRequest.findAll({
      where: { signer_email: req.user.email },
      attributes: ['business_id'],
      group: ['business_id'],
    });
    const allBizIds = Array.from(new Set(allRowsForWs.map(r => r.business_id)));
    const allBizs = allBizIds.length > 0
      ? await Business.findAll({ where: { id: allBizIds }, attributes: ['id', 'name', 'brand_name'] })
      : [];
    const workspaces = allBizs.map(b => ({
      business_id: b.id,
      brand_name: b.brand_name || b.name,
      role: 'client',
    }));

    return successResponse(res, { items, total, workspaces });
  } catch (err) { next(err); }
});

// ════════════════════════════════════════════════════════════
// 공개 라우트 (토큰 기반, 인증 없음)
// ════════════════════════════════════════════════════════════

// GET /api/sign/:token — 토큰 페이지 진입 (문서 본문 + 진행 상태)
// POST /api/sign/:token/otp — OTP 발송
// audit-exempt: 무인증 서명 절차 — 증거는 signature_requests(otp_sent_at·otp_attempts·otp_locked_until)가 남긴다
router.post('/sign/:token/otp', otpSendLimiter, async (req, res, next) => {
  try {
    const sr = await loadByToken(req.params.token);
    if (!sr) return errorResponse(res, 'not_found', 404);
    // #239 — 역방향 가드: 확인 요청(confirm)은 OTP 경로를 타지 않는다.
    if (!assertKind(sr, 'sign', res)) return;
    if (sr.status !== 'sent' && sr.status !== 'viewed') return errorResponse(res, 'invalid_state', 400);
    if (sr.otp_locked_until && sr.otp_locked_until > new Date()) {
      return errorResponse(res, 'locked', 423);
    }
    const code = genOtp();
    const codeHash = sha256(code);
    const ttl = new Date(Date.now() + OTP_TTL_MIN * 60_000);
    // ★ 다시 보내기로 틀린 횟수를 지우지 않는다 — «재발송 → 4번 시도» 를 반복하면 잠금에 영영 닿지 않았다
    //   (2026-10-09 보안점검). 틀린 횟수는 잠금이 **끝난 뒤** 처음 보낼 때만 0 으로 돌린다.
    const lockOver = !!(sr.otp_locked_until && sr.otp_locked_until <= new Date());
    await sr.update({
      otp_code_hash: codeHash, otp_sent_at: new Date(), otp_expires_at: ttl,
      otp_attempts: lockOver ? 0 : (sr.otp_attempts || 0),
      ...(lockOver ? { otp_locked_until: null } : {}),
    });
    const post = await Post.findByPk(sr.entity_id);
    // 발송 실패를 삼키고 sent:true 반환하면 사용자는 오지 않는 코드를 무한정 기다린다(거짓 전송).
    //   운영(SMTP 有)에서 실패 시 502 로 알려 재시도/문의 유도. dev(SMTP 無)는 콘솔 코드로 대체.
    const { fromName: otpFrom, replyTo: otpReply } = await require('../services/workspaceSender').loadWorkspaceSender(sr.business_id);
    const otpSent = await sendSignatureOtpEmail({ to: sr.signer_email, docTitle: post?.title || '문서', code, fromName: otpFrom, replyTo: otpReply, businessId: sr.business_id })
      .then(() => true).catch((e) => { console.error('[sig-otp] send failed:', e?.message); return false; });
    if (!process.env.SMTP_HOST) console.log(`[DEV-OTP] token=${sr.token.slice(0,8)}.. code=${code} email=${sr.signer_email}`);
    if (!otpSent && process.env.SMTP_HOST) return errorResponse(res, 'otp_send_failed', 502);
    return successResponse(res, { sent: true, expires_at: ttl });
  } catch (err) { next(err); }
});

// POST /api/sign/:token/verify — OTP 검증
// body: { code: '123456' }
// audit-exempt: 무인증 서명 절차 — 증거는 signature_requests(otp_verified_at·otp_attempts·otp_locked_until)가 남긴다
router.post('/sign/:token/verify', otpVerifyLimiter, async (req, res, next) => {
  try {
    const code = String(req.body?.code || '').trim();
    if (!/^\d{6}$/.test(code)) return errorResponse(res, 'invalid_code_format', 400);
    const sr = await loadByToken(req.params.token);
    if (!sr) return errorResponse(res, 'not_found', 404);
    // #239 — 역방향 가드 (위 /otp 와 같은 이유)
    if (!assertKind(sr, 'sign', res)) return;
    // 열린 요청만(2026-10-22 R1) — 닫힌 회차·취소·만료 토큰이 인증을 통과해 거절·서명으로 되살아나지 않게
    if (sr.status !== 'sent' && sr.status !== 'viewed') return errorResponse(res, 'invalid_state', 400);
    if (sr.otp_locked_until && sr.otp_locked_until > new Date()) return errorResponse(res, 'locked', 423);
    if (!sr.otp_code_hash || !sr.otp_expires_at || sr.otp_expires_at < new Date()) {
      return errorResponse(res, 'otp_expired', 410);
    }
    const expectedHash = sha256(code);
    if (expectedHash !== sr.otp_code_hash) {
      const attempts = sr.otp_attempts + 1;
      const update = { otp_attempts: attempts };
      if (attempts >= OTP_MAX_ATTEMPTS) {
        update.otp_locked_until = new Date(Date.now() + OTP_LOCK_MIN * 60_000);
        update.otp_code_hash = null; update.otp_expires_at = null;
      }
      await sr.update(update);
      return errorResponse(res, attempts >= OTP_MAX_ATTEMPTS ? 'locked' : 'invalid_code', attempts >= OTP_MAX_ATTEMPTS ? 423 : 400);
    }
    await sr.update({ otp_verified_at: new Date(), otp_attempts: 0 });
    return successResponse(res, { verified: true });
  } catch (err) { next(err); }
});

// POST /api/sign/:token/sign — 서명 완료
// body: { signature_image_b64, consent: true, signer_name? }
router.post('/sign/:token/sign', async (req, res, next) => {
  const t = await sequelize.transaction();
  try {
    const sr = await loadByToken(req.params.token);
    if (!sr) { await t.rollback(); return errorResponse(res, 'not_found', 404); }
    // #239 — 역방향 가드: 확인 요청(confirm)이 서명 경로로 들어오면 안 된다.
    if (!assertKind(sr, 'sign', res)) { await t.rollback(); return; }
    if (sr.status === 'signed') { await t.rollback(); return errorResponse(res, 'already_signed', 409); }
    if (isExpiredNow(sr)) { await t.rollback(); return errorResponse(res, 'expired', 410); }
    // 열린 요청만 — 거절·취소·닫힌 회차(superseded)는 서명할 수 없다(2026-10-22 R1)
    if (sr.status !== 'sent' && sr.status !== 'viewed') {
      await t.rollback(); return errorResponse(res, 'invalid_state', 400);
    }
    if (!sr.otp_verified_at) { await t.rollback(); return errorResponse(res, 'otp_required', 400); }
    const consent = !!req.body?.consent;
    if (!consent) { await t.rollback(); return errorResponse(res, 'consent_required', 400); }
    // 서명 칸 수만큼(사인·스탬프 — 그리기 또는 이미지). 규칙은 services/signatureItems 한 곳(앱 안 서명과 같다)
    const got = require('../services/signatureItems').readItemImages(req.body, sr);
    if (!got.ok) { await t.rollback(); return errorResponse(res, got.code, 400); }
    const sig = got.first;
    const signerName = req.body?.signer_name ? String(req.body.signer_name).slice(0, 100) : sr.signer_name;
    const ip = req.ip || req.headers['x-forwarded-for'] || null;
    const ua = String(req.headers['user-agent'] || '').slice(0, 500);

    // ★ 서명 시점 대조 (2026-08-27) — 서명자가 본 것(동결분)과 문서의 **현재** 상태가 같은지
    //   한 번 더 재고, 다르면 그 사실 자체를 증거로 남긴다. 막지는 않는다:
    //   서명자는 동결분을 보고 서명했고 그 동결분이 증거이므로, 서명을 거부할 이유가 아니라
    //   "요청 후 원본이 바뀌었다" 는 사실을 기록해야 할 사유다.
    let signedHash = sr.content_hash || null;
    let mismatch = false;
    try {
      const cur = await loadEntity(sr.entity_type, sr.entity_id);
      if (cur) {
        const now = await buildEntitySnapshot(sr.entity_type, cur, t);
        signedHash = now.content_hash;
        mismatch = !!(sr.content_hash && now.content_hash !== sr.content_hash);
      }
    } catch (e) { console.warn('[sign] snapshot 대조 실패', e.message); }

    // ★ 조건부 UPDATE(2026-10-22 Fable R2) — 읽은 뒤 그 사이 회차가 닫혔으면(superseded) 0행 → 409.
    //   예전엔 읽은 인스턴스를 그대로 update 해 닫힌 행이 signed 로 덮일 수 있었다(증빙 무결성).
    const [hit] = await SignatureRequest.update({
      status: 'signed',
      signature_image_b64: sig,
      item_images: got.images,
      signed_at: new Date(),
      signed_ip: ip, signed_ua: ua, signed_consent: true,
      signer_name: signerName,
      signed_content_hash: signedHash,
      snapshot_mismatch: mismatch,
    }, { where: { id: sr.id, status: sr.status }, transaction: t });
    if (!hit) { await t.rollback(); return errorResponse(res, 'state_changed', 409); }

    await maybeUpdateEntityStatus(sr.entity_type, sr.entity_id, sr.business_id, t);
    await t.commit();

    createAuditLog({
      userId: null, businessId: sr.business_id, action: 'signature.sign',
      targetType: 'SignatureRequest', targetId: sr.id,
      metadata: { signer: sr.signer_email, ip, content_hash: sr.content_hash, snapshot_mismatch: mismatch },
    });

    const io = req.app.get('io');
    if (io) io.to(`business:${sr.business_id}`).emit('inbox:refresh', { reason: 'signature_signed', entity_type: sr.entity_type, entity_id: sr.entity_id });

    // Phase D+1: project stage 자동 진행 (양사 서명 완료면 contract → completed)
    require('../services/signatureHooks').afterSignatureChange(sr.id);   // 거래 단계 + 직원 계약서 signed_at

    // 멤버 알림 — 서명 완료
    notifyWorkspaceMembersOnSignature(sr, 'signed', signerName).catch((e) => console.warn('[notify signature signed]', e.message));

    return successResponse(res, { signed: true, signed_at: new Date() });
  } catch (err) {
    try { await t.rollback(); } catch { /* */ }
    next(err);
  }
});

// POST /api/sign/:token/reject — routes/signature_reject.js 로 옮겼다(2026-10-22 «수정 요청» 추가 · god-file 래칫)
module.exports = router;
