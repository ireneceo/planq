// routes/email_accounts.js — EmailAccount CRUD (Q Mail M1)
// admin only (workspace owner/admin) — requireMenu('qmail', 'admin') 정합.
// 비밀번호는 services/encryption.js (AES-256-GCM).
// POST/PUT 시 IMAP 실연결 검증 강제 — 잘못된 자격이 조용히 등록되어 5분마다 실패하는 사고 차단.
const express = require('express');
const { Op } = require('sequelize');
const router = express.Router();
const { EmailAccount, Business, EmailAccountAlias } = require('../models');
const { resolveResponsiblePatch } = require('../services/mailResponsible');
const { assertOutboundHostAllowed } = require('../utils/netGuard');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { encrypt, decrypt } = require('../services/encryption');
const { createAuditLog } = require('../middleware/audit');
const { accountHealth, oauthToPasswordPatch } = require('../services/emailAccountHealth');
const { broadcastMail } = require('../services/mailBroadcast');

// admin 권한 검사 — owner 또는 admin 또는 platform_admin
function isAdmin(req) {
  return req.businessRole === 'owner'
    || req.businessRole === 'admin'
    || req.user?.platform_role === 'platform_admin';
}

// 이 사용자가 «관리 화면에서 찾을 수 있는» 계정 where 조건 — 공용 전부 + 본인 개인 (services/mailViewers.sharedOrOwnWhere).
//   다른 사람의 개인 메일은 절대 노출 X (admin 도 차단).
//   ★ 공용인데 «볼 수 있는 사람» 명단 밖이면: 대표·관리자는 설정에서 관리(can_view:false 로 표시)하고, 멤버에게는 목록에서도 빠진다(GET 아래).
function accessibleWhere(req) {
  return require('../services/mailViewers').sharedOrOwnWhere(req.user.id);
}

// 이 계정을 관리(편집/삭제/동기화)할 수 있는가: 회사 공용(owner null) → admin 만. 본인 개인(owner=나) → 본인. 그 외 → false.
function canManageAccount(req, acc) {
  if (acc.owner_user_id == null) return isAdmin(req);
  return acc.owner_user_id === req.user.id;
}

// 메일함별 «할 수 있는 것»(응답 can) = emailAccountView.accountCan · 공용 메일함 담당(책임자) 판정·허용 칸 = services/mailAccountSteward (2026-12-21 결정 A·B)
const accountCan = (req, acc, steward = false) => require('../services/emailAccountView').accountCan(acc, { manage: canManageAccount(req, acc), admin: isAdmin(req), userId: req.user.id, steward });
const stewardOf = (req, acc) => require('../services/mailAccountSteward').isSteward(acc, req.user.id, { admin: isAdmin(req) });
const canTendAccount = async (req, acc) => canManageAccount(req, acc) || stewardOf(req, acc);

// 관리자 교정(remediation) — 남의 개인 계정으로 "잘못 등록된" 워크스페이스 자산을 바로잡는 경로.
//   실사례: 회사 대표 메일(help@)이 한 멤버의 개인 메일로 등록돼 회사 메일이 그 사람에게만 보였다.
//   프론트엔 admin 전용 "개인 ↔ 회사 공용 전환" 버튼이 있었지만, accessibleWhere 가 남의 개인 계정을
//   조회 단계에서 걸러 404 → 그 기능은 한 번도 동작한 적이 없다 (죽은 기능).
//   열어주는 범위는 최소 — **비활성화(is_active=false) 하나뿐**:
//   ★ 2026-10-09 보안 점검 2차 D4(Irene «권고대로»): 공용 전환(scope='team')을 뺐다. 관리자가 남의 개인 계정을
//     공용으로 바꾸면 **그 사람의 메일함 전체 이력**이 팀 전원에게 열린다 — 동의 없이 사적 메일을 여는 문이었다.
//     잘못 등록된 회사 메일(help@ 사례)은 관리자가 끄고 공용으로 새로 연결한다(주인이 직접 공용으로 바꾸는 것은
//     주인이 관리자일 때만 — 일반 멤버의 scope:'team' 은 종전대로 admin_required).
//     · 자격증명(비밀번호·호스트·사용자명) 편집 불가(사서함 가로채기) · 남의 개인 계정을 자기 개인(scope='personal')으로 가져오는 것도 불가
//     · GET 목록은 그대로 — 누가 어떤 개인 메일을 연결했는지 노출하지 않는다
const ADMIN_REMEDIATION_FIELDS = ['is_active'];

function isAdminRemediation(req, acc) {
  if (!acc || acc.owner_user_id == null) return false;   // 공용 계정은 기존 경로
  if (acc.owner_user_id === req.user.id) return false;   // 본인 것은 기존 경로
  if (!isAdmin(req)) return false;
  const keys = Object.keys(req.body || {});
  if (keys.length === 0) return false;
  if (!keys.every((k) => ADMIN_REMEDIATION_FIELDS.includes(k))) return false;
  if (req.body.is_active !== undefined && req.body.is_active !== false) return false;
  return true;
}

// PUT/DELETE 공통 조회 — 기본은 본인 것 + 공용. 관리자 교정 요청이면 워크스페이스 전체에서 찾는다.
async function findAccountForMutation(req, { allowRemediation = true } = {}) {
  const base = { id: req.params.id, business_id: req.params.businessId };
  const own = await EmailAccount.findOne({ where: { ...base, ...accessibleWhere(req) } });
  if (own) return { acc: own, remediation: false };
  if (!allowRemediation) return { acc: null, remediation: false };
  const any = await EmailAccount.findOne({ where: base });
  if (!any || !isAdminRemediation(req, any)) return { acc: null, remediation: false };
  return { acc: any, remediation: true };
}

// IMAP 자격 검증(services/email_credentials) · 응답 모양(emailAccountView — 비밀번호 없음) · 자동 회신 수·저장 검사(mailAutoAck §7.1)
const { normalizeImapPassword, verifyImapCredentials, verifySmtpCredentials, verifyImapAllowingPop3, findImapHost } = require('../services/email_credentials');
const { deriveSmtpHost } = require('../services/emailSend');
const { serializeAccount } = require('../services/emailAccountView'); const { applyPower, afterPower } = require('../services/mailAccountPower');
const { sentCounts: autoAckSentCounts, patchFromBody: autoAckPatch, offWithAccount: autoAckOffWithAccount } = require('../services/mailAutoAck');

const { serializeExtraFolders, extraFoldersByAccount } = require('../services/mailExtraFolders'); const mailBlocks = require('../services/mailBlocks');

// GET — 계정 목록 (회사 공용 + 본인 개인. 멤버도 접근 가능 — 개인 메일 관리 위해)
router.get('/:businessId/email-accounts', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const all = await EmailAccount.findAll({
      where: { business_id: req.params.businessId, ...accessibleWhere(req) },
      order: [['owner_user_id', 'ASC'], ['is_default', 'DESC'], ['created_at', 'ASC']],
    });
    // 볼 수 있는가 — 대표·관리자는 명단 밖 공용도 관리하려고 목록에 남기되 can_view:false, 그 밖의 사람에게는 빼 버린다(있다는 것도 알리지 않음).
    const viewable = new Set(await require('../services/mailViewers').viewableAccountIds(Number(req.params.businessId), req.user.id));
    const rows = all.filter((r) => viewable.has(r.id) || (r.owner_user_id === null && isAdmin(req)));
    // 업체 보낸편지함·스팸함 — 찾은 폴더 이름과 켜짐 상태를 화면이 그린다(docs/MAIL_SENT_SPAM_SYNC_DESIGN.md)
    const folderMap = await extraFoldersByAccount(req.params.businessId, rows.map((r) => r.id));
    const ackCounts = await autoAckSentCounts(Number(req.params.businessId), rows.filter((r) => canManageAccount(req, r)).map((r) => r.id));
    const stew = new Set(); for (const r of rows) if (await stewardOf(req, r)) stew.add(r.id);
    successResponse(res, rows.map((r) => ({ ...serializeAccount(r, { manage: canManageAccount(req, r), sent24h: ackCounts.get(r.id) || 0, can: accountCan(req, r, stew.has(r.id)) }), can_view: viewable.has(r.id), extra_folders: folderMap.get(r.id) || serializeExtraFolders([]) })));
  } catch (err) { next(err); }
});

// POST — 신규 등록 (자동 IMAP test)
router.post('/:businessId/email-accounts', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = parseInt(req.params.businessId, 10);
    const b = req.body || {};
    // scope: 'personal'(개인, 본인만) | 'team'(회사 공용, 모든 멤버). team 은 admin 만.
    const scope = b.scope === 'personal' ? 'personal' : 'team';
    if (scope === 'team' && !isAdmin(req)) return errorResponse(res, 'admin_required', 403);
    const ownerUserId = scope === 'personal' ? req.user.id : null;
    const email = String(b.email || '').trim().toLowerCase();
    if (!/^[^@]+@[^@]+\.[^@]+$/.test(email)) return errorResponse(res, 'invalid_email', 400);
    if (!b.imap_host || !b.imap_username || !b.imap_password) {
      return errorResponse(res, 'imap_required', 400);
    }
    // 앱비밀번호 공백 정규화 — 검증과 저장이 같은 값을 쓰도록 여기서 한 번만 처리
    const imapPassword = normalizeImapPassword(b.imap_host, b.imap_password);
    const smtpPassword = b.smtp_password
      ? normalizeImapPassword(b.smtp_host || b.imap_host, b.smtp_password)
      : null;
    // 중복 (워크스페이스 내 같은 email 1개만)
    const dup = await EmailAccount.findOne({ where: { business_id: businessId, email } });
    if (dup) return errorResponse(res, 'duplicate_email', 409);
    // ★ 목적지 검사 먼저 — 사용자가 적은 호스트로 그냥 붙으면 서버가 **내부망 포트 스캐너**가 된다
    //   (예외 메시지가 그대로 응답에 실려 오라클이 된다). utils/netGuard 단일 지점.
    //   받기 서버 검사는 verifyImapAllowingPop3 가 실제로 붙을 호스트로 한다(이름이 없으면 mail.<도메인>·MX 를 찾는다)
    if (b.smtp_host) {
      const sOk = await assertOutboundHostAllowed(b.smtp_host, Number(b.smtp_port) || 587);
      if (!sOk.ok) return res.status(400).json({ success: false, message: sOk.code });
    }
    // 저장 전 실연결 검증(실패 = 등록 거부 + 원인별 코드) · POP3 포트(995·110)면 같은 서버 IMAP 993 으로 바꿔 검사·저장
    const { ep, verify } = await verifyImapAllowingPop3({
      host: b.imap_host, port: Number(b.imap_port) || 993, tls: b.imap_tls !== false, email,
      username: b.imap_username, password: imapPassword, folder: b.imap_folder || 'INBOX',
    });
    Object.assign(b, { imap_host: ep.host, imap_port: ep.port, imap_tls: ep.tls });
    const blocked = (code) => mailBlocks.registrationBlocked({ businessId, userId: req.user.id, scope, email, body: b, code });   // 서버가 응답 없음일 때만 적힌다
    //   ★ `detail`(연결 에러 원문)은 돌려주지 않는다 — ECONNREFUSED/timeout/TLS 실패의 차이가
    //     그대로 **내부망 포트 오라클**이 된다(보안감사 H-5). 사용자에겐 code 로 충분하다.
    if (!verify.ok) { await blocked(verify.code); return res.status(400).json({ success: false, message: verify.code }); }
    // 보내기도 **저장 전에** 확인한다 — 받기만 되고 보내기가 막힌 계정이 «연결됨» 으로 남지 않게.
    //   규칙은 발송(emailSend.buildTransport)과 같다: smtp_* 가 없으면 imap_* 로 대신한다.
    const smtpVerify = await verifySmtpCredentials({
      host: b.smtp_host || deriveSmtpHost(b.imap_host),
      port: Number(b.smtp_port) || 587,   // 발송이 쓰는 값과 같다(account.smtp_port || 587)
      username: b.smtp_username || b.imap_username,
      password: smtpPassword || imapPassword,
      tls: b.smtp_tls !== false,
      preferRoute: verify.route,
    });
    if (!smtpVerify.ok) { await blocked(smtpVerify.code); return res.status(400).json({ success: false, message: smtpVerify.code }); }
    // 첫 공용 계정이면 is_default 자동 (개인 계정은 공용 default 후보 아님)
    const teamCount = await EmailAccount.count({ where: { business_id: businessId, owner_user_id: null } });
    const acc = await EmailAccount.create({
      business_id: businessId,
      owner_user_id: ownerUserId,
      email,
      display_name: b.display_name || null,
      imap_host: b.imap_host,
      imap_port: Number(b.imap_port) || 993,
      imap_username: b.imap_username,
      imap_password_encrypted: encrypt(imapPassword),
      imap_tls: b.imap_tls !== false,
      imap_folder: b.imap_folder || 'INBOX',
      smtp_host: b.smtp_host || null,
      smtp_port: smtpVerify.port || Number(b.smtp_port) || (b.smtp_host ? 587 : null),   // 587 무응답 → 465 로 된 경우 465
      smtp_username: b.smtp_username || null,
      smtp_password_encrypted: smtpPassword ? encrypt(smtpPassword) : null,
      smtp_tls: b.smtp_tls !== false,
      is_active: true,
      is_default: scope === 'team' && teamCount === 0,
      connect_route: verify.route || null, connect_route_checked_at: verify.route ? new Date() : null,   // 성공한 길(직접/한국 중계) — services/mailRoute
      // 새 공용 메일함은 «고른 사람만 = 연결한 사람» 으로 시작한다(2026-12-19 · docs/MAIL_VIEWER_LIST_DESIGN.md §2)
      ...(scope === 'team' ? { viewer_mode: 'list' } : {}),
    });
    if (scope === 'team') await require('../services/mailViewers').startAsList(acc, req.user.id); await mailBlocks.registrationDone(businessId, email);
    await createAuditLog({
      userId: req.user.id, businessId,
      action: 'email_account.create',
      targetType: 'EmailAccount', targetId: acc.id,
      newValue: { email, imap_host: acc.imap_host, imap_port: acc.imap_port },
    });
    require('../services/emailImapCron').startIdleForAccount(acc).catch((e) => console.error('[idle-start]', e.message)); // 신규 계정 즉시 IMAP IDLE(실시간)
    successResponse(res, serializeAccount(acc, { manage: true, can: accountCan(req, acc) }), 'EmailAccount created', 201);
  } catch (err) { next(err); }
});

// PUT — 수정 (비밀번호 변경 가능)
router.put('/:businessId/email-accounts/:id', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const { acc, remediation } = await findAccountForMutation(req);
    if (!acc) return errorResponse(res, 'not_found', 404);
    const b = req.body || {};
    const steward = !remediation && !canManageAccount(req, acc) && await stewardOf(req, acc);   // 담당은 허용 칸만(아니면 저장 0)
    if (!remediation && !canManageAccount(req, acc) && !steward) return errorResponse(res, 'forbidden', 403);
    if (steward) { const se = require('../services/mailAccountSteward').stewardBodyError(b); if (se) return errorResponse(res, se, 403); }
    const patch = {};
    // #109 — 개인 ↔ 회사공용(scope) 전환. 옛 버그: PUT 에 scope 변경이 없어 "회사공용에 실수로 추가했는데 개인으로 못 바꿈".
    //   회사공용→개인: 본인 소유로 이전(팀 계정 관리 권한은 canManageAccount 가 이미 admin 으로 게이트).
    //   개인→회사공용: 공용화라 admin 만.
    if (b.scope !== undefined) {
      if (b.scope === 'personal') {
        patch.owner_user_id = req.user.id;
      } else {
        if (!isAdmin(req)) return errorResponse(res, 'admin_required', 403);
        patch.owner_user_id = null;
      }
    }
    // 회사 공용 메일함 책임자(Fable 설계 2026-11-06) — 공용만 · 관리자만(canManageAccount 가 공용=관리자로 이미 막는다) ·
    //   값은 이 워크스페이스의 활성 멤버(ai 제외)만. null = 해제. 개인으로 바꾸면 같이 비운다.
    if (b.responsible_user_id !== undefined) {
      const r = await resolveResponsiblePatch({ raw: b.responsible_user_id, businessId: acc.business_id, isAdmin: isAdmin(req),
        willBeTeam: (patch.owner_user_id !== undefined ? patch.owner_user_id : acc.owner_user_id) == null });
      if (r.error) return errorResponse(res, r.error, r.status);
      // 책임자는 그 메일함을 볼 수 있는 사람만(«고른 사람만» 이면 명단 안) — 2026-12-19
      if (r.value && (patch.owner_user_id === undefined ? acc.owner_user_id : patch.owner_user_id) == null
        && !(await require('../services/mailViewers').canViewAccount({ id: acc.id, business_id: acc.business_id, owner_user_id: null, viewer_mode: acc.viewer_mode }, r.value))) {
        return errorResponse(res, 'not_a_viewer', 400);
      }
      patch.responsible_user_id = r.value;
    }
    if (patch.owner_user_id != null) patch.responsible_user_id = null;
    if (b.display_name !== undefined) patch.display_name = b.display_name || null;
    // 서명 — 계정마다 등록한다. HTML 저장(발송 시 emailSend.appendSignature 가 붙인다).
    if (b.signature_html !== undefined) patch.signature_html = b.signature_html ? String(b.signature_html).slice(0, 20000) : null;
    // 영문 서명 — **비우면 위 기본 서명을 쓴다**(별도 «언어별 사용» 스위치 없음, 2026-09-18)
    if (b.signature_html_en !== undefined) patch.signature_html_en = b.signature_html_en ? String(b.signature_html_en).slice(0, 20000) : null;
    if (b.signature_enabled !== undefined) patch.signature_enabled = !!b.signature_enabled;
    // ★ 수정 경로도 같은 검사. 옛 코드는 imap 만 보고 **smtp_host 는 검증이 아예 없었다** —
    //   저장된 뒤 발송 때마다 그 호스트로 붙고, OAuth 계정은 살아 있는 access token 을 함께 보낸다.
    if (b.imap_host !== undefined || b.imap_port !== undefined) {
      const r = await assertOutboundHostAllowed(await findImapHost(b.imap_host ?? acc.imap_host, acc.email), Number(b.imap_port ?? acc.imap_port) || 993);
      if (!r.ok) return res.status(400).json({ success: false, message: r.code });
    }
    if ((b.smtp_host !== undefined && b.smtp_host) || (b.smtp_port !== undefined && b.smtp_port)) {
      const r = await assertOutboundHostAllowed(b.smtp_host ?? acc.smtp_host, Number(b.smtp_port ?? acc.smtp_port) || 587);
      if (!r.ok) return res.status(400).json({ success: false, message: r.code });
    }
    if (b.imap_host !== undefined) patch.imap_host = b.imap_host;
    if (b.imap_port !== undefined) patch.imap_port = Number(b.imap_port) || 993;
    if (b.imap_username !== undefined) patch.imap_username = b.imap_username;
    if (b.imap_password !== undefined && b.imap_password) {
      patch.imap_password_encrypted = encrypt(normalizeImapPassword(b.imap_host || acc.imap_host, b.imap_password));
    }
    if (b.imap_tls !== undefined) patch.imap_tls = !!b.imap_tls;
    if (b.imap_folder !== undefined) patch.imap_folder = b.imap_folder || 'INBOX';
    if (b.smtp_host !== undefined) patch.smtp_host = b.smtp_host || null;
    if (b.smtp_port !== undefined) patch.smtp_port = Number(b.smtp_port) || null;
    if (b.smtp_username !== undefined) patch.smtp_username = b.smtp_username || null;
    if (b.smtp_password !== undefined && b.smtp_password) {
      patch.smtp_password_encrypted = encrypt(normalizeImapPassword(b.smtp_host || acc.smtp_host || b.imap_host || acc.imap_host, b.smtp_password));
    }
    if (b.smtp_tls !== undefined) patch.smtp_tls = !!b.smtp_tls;
    if (b.is_active !== undefined) { patch.is_active = !!b.is_active; applyPower(acc, patch); }   // 끄기·다시 켜기 = services/mailAccountPower
    // #207 — 알림 범위 (전체 / 확인권장+답변필요 / 답변필요만). 계정 속성이라 여기서 저장한다.
    if (b.notify_scope !== undefined) {
      const allowed = ['all', 'recommended', 'reply_only'];
      if (!allowed.includes(String(b.notify_scope))) return errorResponse(res, 'invalid_notify_scope', 400);
      patch.notify_scope = String(b.notify_scope);
    }
    // #235 — 업무 자동추출 범위 (끔 / 답변필요만 / 확인권장까지). notify_scope 와 같은 계정 속성.
    if (b.auto_extract_scope !== undefined) {
      const allowedAx = ['off', 'reply_needed', 'recommended'];
      if (!allowedAx.includes(String(b.auto_extract_scope))) return errorResponse(res, 'invalid_auto_extract_scope', 400);
      patch.auto_extract_scope = String(b.auto_extract_scope);
    }
    // IMAP 자격이 바뀌면 저장 전 실연결 검증 (비밀번호 재입력으로 계정 살리는 경로 포함)
    const imapTouched = ['imap_host', 'imap_port', 'imap_username', 'imap_password'].some((k) => b[k] !== undefined && b[k]);
    if (imapTouched) {
      const password = (b.imap_password && normalizeImapPassword(b.imap_host || acc.imap_host, b.imap_password)) || decrypt(acc.imap_password_encrypted);
      const { ep, verify } = await verifyImapAllowingPop3({   // POP3 포트면 IMAP 993 으로 바꿔 검사·저장
        host: b.imap_host !== undefined ? b.imap_host : acc.imap_host,
        port: Number(b.imap_port !== undefined ? b.imap_port : acc.imap_port) || 993,
        tls: b.imap_tls !== undefined ? !!b.imap_tls : acc.imap_tls, email: acc.email,
        username: b.imap_username !== undefined ? b.imap_username : acc.imap_username,
        password,
        folder: b.imap_folder !== undefined ? (b.imap_folder || 'INBOX') : acc.imap_folder,
      });
      Object.assign(patch, { imap_host: ep.host, imap_port: ep.port }, ep.switchedFromPop3 ? { imap_tls: true } : {});   // 찾은 서버·바꾼 포트로 저장
      if (!verify.ok) return res.status(400).json({ success: false, message: verify.code });
      // 검증 통과 → 실패 이력 리셋 · 성공한 연결 길을 다시 적는다(서버를 바꿨으면 길도 바뀔 수 있다)
      patch.last_sync_error = null;
      patch.fail_count = 0;
      if (verify.route) { patch.connect_route = verify.route; patch.connect_route_checked_at = new Date(); }
      Object.assign(patch, oauthToPasswordPatch(acc, b, patch));  // OAuth → 앱 비밀번호 전환 (검증 통과 후에만)
    }
    // 보내기 자격이 바뀌거나(받기 자격에서 대신 쓰는 경우 포함) — 저장 전 실제 로그인 검사.
    //   OAuth 계정은 비밀번호 로그인이 아니므로 제외(이번 수정으로 비밀번호 계정으로 바뀌는 경우는 포함).
    const smtpTouched = imapTouched || ['smtp_host', 'smtp_port', 'smtp_username', 'smtp_password'].some((k) => b[k] !== undefined);
    const willBePassword = (patch.auth_type || acc.auth_type) !== 'google_oauth';
    if (smtpTouched && willBePassword) {
      const pick = (k) => (patch[k] !== undefined ? patch[k] : acc[k]);
      const smtpPass = (b.smtp_password && normalizeImapPassword(pick('smtp_host') || pick('imap_host'), b.smtp_password))
        || decrypt(pick('smtp_password_encrypted'))
        || (b.imap_password && normalizeImapPassword(pick('imap_host'), b.imap_password))
        || decrypt(pick('imap_password_encrypted'));
      const sv = await verifySmtpCredentials({
        host: pick('smtp_host') || deriveSmtpHost(pick('imap_host')),
        port: Number(pick('smtp_port')) || 587,
        username: pick('smtp_username') || pick('imap_username'),
        password: smtpPass,
        tls: pick('smtp_tls') !== false,
        preferRoute: patch.connect_route || acc.connect_route || null,
      });
      if (!sv.ok) return res.status(400).json({ success: false, message: sv.code });
      if (sv.port) patch.smtp_port = sv.port;   // 587 무응답 → 465 로 된 경우
    }
    // 받은 메일 «접수 확인» 자동 회신 — 권한은 위 canManageAccount 그대로(공용 = 대표·관리자 · 개인 = 주인).
    //   ★ «외부 발송은 확인» = 켤 때 화면의 확인창 1회(CLAUDE.md). 검사·켠 사람 기록은 services/mailAutoAck.patchFromBody.
    const ackPrev = { enabled: !!acc.auto_ack_enabled, ko: acc.auto_ack_body_ko || '', en: acc.auto_ack_body_en || '' };
    const ackErr = autoAckPatch({ acc, body: b, patch, userId: req.user.id, needsReconnect: accountHealth(acc).needs_reconnect });
    if (ackErr) return errorResponse(res, ackErr, 400);
    // 메일함을 끄면 자동 접수 확인도 끈다(사유 account_off) — 다시 켜도 저절로 켜지지 않는다
    const ackOffAudit = autoAckOffWithAccount({ acc, patch, userId: req.user.id });
    const prevOwner = acc.owner_user_id;
    const prevResponsible = acc.responsible_user_id ?? null; const wasActive = acc.is_active;
    await acc.update(patch);
    // 개인 → 공용: «고른 사람만 = 바꾼 사람» 으로 시작 · 공용 → 개인: 명단 행 정리 (services/mailViewers)
    if ('owner_user_id' in patch && (prevOwner == null) !== (acc.owner_user_id == null)) {
      const MV = require('../services/mailViewers');
      if (acc.owner_user_id == null) await MV.startAsList(acc, req.user.id);
      else await MV.clearForPersonal(acc);
    }
    if (ackOffAudit) await ackOffAudit(); afterPower(req, acc, wasActive);
    if (smtpTouched) await mailBlocks.report(acc, { imap: imapTouched ? 'ok' : null, smtp: willBePassword ? 'ok' : null });   // 위 검사를 통과했다
    await createAuditLog({
      userId: req.user.id, businessId: req.params.businessId,
      // 관리자가 남의 개인 계정을 교정한 경우는 별도 action — 감사에서 구분되어야 한다
      action: remediation ? 'email_account.admin_remediate' : 'email_account.update',
      targetType: 'EmailAccount', targetId: acc.id,
      oldValue: remediation ? { owner_user_id: prevOwner } : {
        ...('responsible_user_id' in patch ? { responsible_user_id: prevResponsible } : {}),
        // 자동 회신 — 켜짐과 문구는 «바뀌었는지·길이» 만(본문을 감사에 싣지 않는다)
        ...(('auto_ack_enabled' in patch || 'auto_ack_body_ko' in patch || 'auto_ack_body_en' in patch)
          ? { auto_ack_enabled: ackPrev.enabled, auto_ack_body_ko_len: ackPrev.ko.length, auto_ack_body_en_len: ackPrev.en.length } : {}),
      },
      newValue: { fields: Object.keys(patch), ...(remediation ? { owner_user_id: acc.owner_user_id } : {}),
        ...('responsible_user_id' in patch ? { responsible_user_id: acc.responsible_user_id ?? null } : {}), ...('is_active' in patch ? { is_active: acc.is_active } : {}),
        ...(('auto_ack_enabled' in patch || 'auto_ack_body_ko' in patch || 'auto_ack_body_en' in patch)
          ? { auto_ack_enabled: !!acc.auto_ack_enabled,
            auto_ack_body_ko_changed: (acc.auto_ack_body_ko || '') !== ackPrev.ko, auto_ack_body_ko_len: (acc.auto_ack_body_ko || '').length,
            auto_ack_body_en_changed: (acc.auto_ack_body_en || '') !== ackPrev.en, auto_ack_body_en_len: (acc.auto_ack_body_en || '').length } : {}) },
    });
    // 책임자·개인↔공용이 실제로 바뀌면 «답변 필요» 귀속이 바뀐다 — 열린 Q mail·확인필요가 F5 없이 다시 읽게 신호만(2026-11-10 Fable).
    if (('responsible_user_id' in patch && prevResponsible !== (acc.responsible_user_id ?? null))
      || ('owner_user_id' in patch && prevOwner !== acc.owner_user_id)) {
      broadcastMail(req, acc.business_id, 'mail:updated', { bulk: true, responsible_changed: true });
    }
    // 목록(GET)과 같은 모양으로 돌려준다 — 화면이 응답을 통째로 대입해도 폴더 상태가 사라지지 않게(가드 savemerge 계열)
    const fm = await extraFoldersByAccount(req.params.businessId, [acc.id]);
    const manageNow = !remediation && canManageAccount(req, acc);
    const ackN = manageNow ? (await autoAckSentCounts(acc.business_id, [acc.id])).get(acc.id) || 0 : 0;
    successResponse(res, { ...serializeAccount(acc, { manage: manageNow, sent24h: ackN, can: accountCan(req, acc, steward) }), extra_folders: fm.get(acc.id) || serializeExtraFolders([]) });
  } catch (err) { next(err); }
});

// DELETE — soft (is_active=false, data 보존)
router.delete('/:businessId/email-accounts/:id', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    // 관리자 교정 — DELETE 는 body 가 없으므로 비활성화 의사로 간주 (교정 허용 필드와 동일)
    if (!req.body || Object.keys(req.body).length === 0) req.body = { is_active: false };
    const { acc, remediation } = await findAccountForMutation(req);
    if (!acc) return errorResponse(res, 'not_found', 404);
    if (!remediation && !canManageAccount(req, acc)) return errorResponse(res, 'forbidden', 403);
    const delPatch = { is_active: false };
    const ackOffAuditDel = autoAckOffWithAccount({ acc, patch: delPatch, userId: req.user.id });
    const wasActiveDel = acc.is_active; await acc.update(delPatch);
    afterPower(req, acc, wasActiveDel);
    if (ackOffAuditDel) await ackOffAuditDel();
    await createAuditLog({
      userId: req.user.id, businessId: req.params.businessId,
      action: remediation ? 'email_account.admin_deactivate' : 'email_account.deactivate',
      targetType: 'EmailAccount', targetId: acc.id,
    });
    successResponse(res, null, 'deactivated');
  } catch (err) { next(err); }
});

// audit-exempt: POST /test IMAP 연결 시험 — 설정은 바꾸지 않는다(막힘 기록·실패 횟수만 services/mailBlocks)
router.post('/:businessId/email-accounts/:id/test', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const acc = await EmailAccount.findOne({
      where: { id: req.params.id, business_id: req.params.businessId, ...accessibleWhere(req) },
    });
    if (!acc) return errorResponse(res, 'not_found', 404);
    if (!(await canTendAccount(req, acc))) return errorResponse(res, 'forbidden', 403);
    const password = decrypt(acc.imap_password_encrypted);
    if (!password) return errorResponse(res, 'password_decrypt_failed', 500);
    // imap-simple 으로 1회 connect → disconnect (10초 timeout)
    let connOk = false;
    let errMsg = null;
    let errCode = null;
    try {
      // 길(직접 / 한국 중계)은 수신과 같은 규칙 — services/mailRoute 한 곳
      const guard = await assertOutboundHostAllowed(acc.imap_host, Number(acc.imap_port) || 993);
      if (!guard.ok) throw new Error(guard.code);
      const { conn } = await require('../services/mailRoute').connectImap(acc, { user: acc.imap_username, password, host: acc.imap_host,
        port: acc.imap_port, tls: acc.imap_tls, authTimeout: 10000, tlsOptions: { rejectUnauthorized: false } }, { addresses: guard.addresses });
      await conn.openBox(acc.imap_folder);
      await conn.end();
      connOk = true;
    } catch (e) {
      errMsg = e.message;
      // 응답 없음 = 해외 접속 차단 의심 → 화면이 «허용 요청서» 를 낸다. 중계를 거친 실패(pqCode)는 한국 IP 로도 안 된 것이라 다른 코드.
      if (require('../services/mailRoute').isUnreachable(e)) errCode = e.pqCode ? 'imap_unreachable_relay' : 'imap_unreachable';
    }
    // 보내기도 같이 본다 — 받기만 되는 계정을 «정상» 이라 알려 주면 거짓이다(2026-09-21 운영 네이버 실측)
    let smtpOk = null; let smtpCode = null;
    if (acc.auth_type !== 'google_oauth') {
      const sv = await verifySmtpCredentials({
        host: acc.smtp_host || deriveSmtpHost(acc.imap_host),
        port: Number(acc.smtp_port) || 587,
        username: acc.smtp_username || acc.imap_username,
        password: decrypt(acc.smtp_password_encrypted) || password,
        tls: acc.smtp_tls !== false,
        preferRoute: acc.connect_route || null,
      });
      smtpOk = sv.ok; smtpCode = sv.ok ? null : sv.code;
    }
    await mailBlocks.tested(acc, { imapOk: connOk, imapCode: errCode || (accountHealth({ last_sync_error: errMsg }).needs_reconnect ? 'auth' : null), smtpOk, smtpCode });
    successResponse(res, { ok: connOk && smtpOk !== false, imap_ok: connOk, smtp_ok: smtpOk, error: errMsg, error_code: errCode, smtp_error: smtpCode });
  } catch (err) { next(err); }
});

// POST /set-default — 기본 계정 설정
router.post('/:businessId/email-accounts/:id/set-default', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (!isAdmin(req)) return errorResponse(res, 'admin_required', 403);
    const businessId = parseInt(req.params.businessId, 10);
    const acc = await EmailAccount.findOne({
      where: { id: req.params.id, business_id: businessId },
    });
    if (!acc) return errorResponse(res, 'not_found', 404);
    // 기본 계정은 워크스페이스 공용 발송 기본값 → 회사 공용 계정만 가능 (개인 계정 제외)
    if (acc.owner_user_id != null) return errorResponse(res, 'personal_cannot_be_default', 400);
    // 감사용 — 직전 기본 계정(이미 이 계정이면 변경이 아니다)
    const prevDefault = await EmailAccount.findOne({ where: { business_id: businessId, owner_user_id: null, is_default: true }, attributes: ['id', 'email'] });
    // 공용 계정 default 해제 → 이 계정만 true
    await EmailAccount.update({ is_default: false }, { where: { business_id: businessId, owner_user_id: null } });
    // ★ 인스턴스 update 가 아니라 행 update — 이미 기본인 계정은 메모리 값이 이미 true 라
    //   Sequelize 가 UPDATE 를 건너뛰고, 바로 위에서 false 로 내린 것만 남아 **기본 발신 계정이 사라졌다**(Fable 실측).
    await EmailAccount.update({ is_default: true }, { where: { id: acc.id } });
    acc.set('is_default', true);
    if (!prevDefault || prevDefault.id !== acc.id) {
      require('../services/auditService').logAudit(req, { action: 'email_account.set_default', targetType: 'email_account', targetId: acc.id, businessId,
        oldValue: { default_account_id: prevDefault ? prevDefault.id : null, email: prevDefault ? prevDefault.email : null }, newValue: { default_account_id: acc.id, email: acc.email } });
    }
    successResponse(res, serializeAccount(acc, { manage: canManageAccount(req, acc), can: accountCan(req, acc) }));
  } catch (err) { next(err); }
});

// POST /sync-now — 즉시 IMAP fetch 트리거 (cron 대기 없이)
// audit-exempt: 받은편지 가져오기 트리거 — 설정·권한 변경 없음(가져온 메일은 email_messages 가 원장)
router.post('/:businessId/email-accounts/:id/sync-now', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const acc = await EmailAccount.findOne({
      where: { id: req.params.id, business_id: req.params.businessId, ...accessibleWhere(req) },
    });
    if (!acc) return errorResponse(res, 'not_found', 404);
    if (!(await canTendAccount(req, acc))) return errorResponse(res, 'forbidden', 403);
    // 백그라운드 fire-and-forget
    const emailImapCron = require('../services/emailImapCron');
    emailImapCron.syncOne(acc).catch(e => console.error('[sync-now]', e.message));
    successResponse(res, { triggered: true, account_id: acc.id });
  } catch (err) { next(err); }
});

// POST /backfill — 최근 N일 과거 메일 가져오기 (기본 30일)
//   계정을 연결하면 그 뒤로 오는 메일만 담기던 옛 동작 때문에, 방금 연결한 사용자는 빈 화면을 봤다.
//   신규 연결은 이제 자동 백필되지만, 이미 연결된 계정은 이 버튼으로 과거분을 채운다.
//   과거 메일은 읽기만 — "답변 필요" 로 올리지 않는다 (이미 다른 데서 처리했을 가능성).
// audit-exempt: 과거 메일 가져오기 트리거 — 설정·권한 변경 없음(가져온 메일은 email_messages 가 원장)
router.post('/:businessId/email-accounts/:id/backfill', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const acc = await EmailAccount.findOne({
      where: { id: req.params.id, business_id: req.params.businessId, ...accessibleWhere(req) },
    });
    if (!acc) return errorResponse(res, 'not_found', 404);
    if (!canManageAccount(req, acc)) return errorResponse(res, 'forbidden', 403);

    const days = Math.min(Math.max(Number(req.body?.days) || 30, 1), 90);
    const emailImapCron = require('../services/emailImapCron');
    // 백그라운드 — 수백 통이면 시간이 걸린다. 완료는 socket(mail:updated)으로 화면에 반영.
    emailImapCron.syncOne(acc, { backfill: true, days })
      .then((n) => console.log(`[backfill] account #${acc.id} — ${n} 건 가져옴`))
      .catch((e) => console.error('[backfill]', e.message));
    successResponse(res, { triggered: true, account_id: acc.id, days }, `최근 ${days}일 메일을 가져오는 중입니다`);
  } catch (err) { next(err); }
});

// Gmail OAuth 동의/콜백은 별도 라우터로 절출 (routes/email_oauth_gmail.js).
//   같은 마운트 경로(/api/businesses)를 공유하므로 여기서 이어 붙인다 — server.js 변경 불필요.
router.use(require('./email_oauth_gmail'));
// 업체 보낸편지함·스팸함 켜기/끄기 — 같은 마운트 경로, 파일만 나눈다(이 파일 500줄 상한).
router.use(require('./email_account_folders')({ accessibleWhere, canManageAccount: canTendAccount }));

module.exports = router;
