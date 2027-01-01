const express = require('express');
const router = express.Router();
const { Client, User } = require('../models');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { createAuditLog } = require('../middleware/audit');
// 메뉴 권한(0-C C-8) — 멤버별 «고객» 메뉴 none/read/write 를 서버가 지킨다. sale.js 체인과 같은 자리(checkBusinessAccess 다음).
const { requireMenu } = require('../middleware/menu_permission');

// 응답·실시간 공용 조각 — 초대·등록 라우트(routes/client_invites.js)와 같이 쓴다(services/clientResponse 한 벌)
const { broadcastClient, stripClientSecrets, withRelation } = require('../services/clientResponse');

// List clients for a business
// 프로젝트 매칭은 ProjectClient.contact_user_id = Client.user_id 로 통일 (FK 기반).
// email/name 문자열 매칭 폐기 — 고객이 이름/이메일 변경 시 연결이 끊기거나 동명이인 혼선 제거.
// ★ 2026-09-13 — **초대 토큰은 응답에 실리지 않는다.**
//   `c.toJSON()` 을 그대로 내보내서 `invite_token` 이 목록·상세 양쪽에 실려 나갔다(실측).
//   이 토큰은 초대 링크의 자격증명이다 — `POST /api/auth/register` 가 이 값으로 "그 고객으로"
//   계정을 붙인다(routes/auth.js:242, routes/invites.js). 고객 목록 읽기 권한만 있으면
//   남의 고객 계정을 먼저 만들어 그 고객의 대화·자료로 들어갈 수 있었다.
//   화면은 이 필드를 **한 곳도 쓰지 않는다**(프론트 grep: 프로젝트 고객·가입 폼만 사용).
//   열거식이라 컬럼이 늘면 샌다 — 그래서 health-check 에 "응답에 토큰 없음" 검사를 같이 붙였다.
router.get('/:businessId', authenticateToken, checkBusinessAccess, requireMenu('qsale', 'read'), async (req, res, next) => {
  try {
    const clients = await Client.findAll({
      where: { business_id: req.params.businessId },
      include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email', 'phone'] }],
      order: [['created_at', 'DESC']]
    });
    // 연결 프로젝트 — services/clientAccess.projectsByClient 한 벌(Q sale 상세와 같은 술어)
    const { projectsByClient } = require('../services/clientAccess');
    const linkedMap = await projectsByClient(Number(req.params.businessId), clients);
    const enriched = clients.map((c) => {
      const json = c.toJSON();
      const linked = linkedMap.get(c.id) || [];
      json.project_count = linked.length;
      json.active_project_count = linked.filter((p) => p.status === 'active').length;
      return stripClientSecrets(withRelation(c, json));
    });
    successResponse(res, enriched);
  } catch (error) {
    next(error);
  }
});

// (2026-10-16) GET /:businessId/:clientId/removal-impact 는 지웠다 — 부르던 설정 > 고객 삭제 창이 없어졌고,
//   Q sale 패널은 상세 응답의 projects(같은 술어 clientAccess.projectsByClient)로 같은 경고를 보인다.

// 고객 통합 타임라인 (Customer 360, N+87 Phase A) — 채팅·메일·업무·청구 시간순 merge.
//   ★ 내부 전용: client 역할은 403 (자기 360 타임라인 노출 X — docs §8.5).
//   ?limit= ?before=<ISO> ?channels=chat,email,task,invoice
router.get('/:businessId/:clientId/timeline', authenticateToken, checkBusinessAccess, requireMenu('qsale', 'read'), async (req, res, next) => {
  try {
    if (req.businessRole === 'client') return errorResponse(res, 'forbidden', 403);
    const businessId = Number(req.params.businessId);
    const clientId = Number(req.params.clientId);
    const client = await Client.findOne({ where: { id: clientId, business_id: businessId }, attributes: ['id'] });
    if (!client) return errorResponse(res, 'Client not found', 404);
    const { getClientTimeline } = require('../services/clientTimeline');
    const limit = Math.min(Math.max(Number(req.query.limit) || 40, 1), 100);
    const channels = req.query.channels ? String(req.query.channels).split(',').map((s) => s.trim()).filter(Boolean) : null;
    const out = await getClientTimeline(businessId, clientId, { userId: req.user.id, platformRole: req.user.platform_role, limit, before: req.query.before || null, channels });
    return successResponse(res, out);
  } catch (error) { next(error); }
});

// cross-channel 요약 (우측 패널 "이 고객" — 채널별 카운트 + 최근 1건). 내부 전용.
router.get('/:businessId/:clientId/channel-summary', authenticateToken, checkBusinessAccess, requireMenu('qsale', 'read'), async (req, res, next) => {
  try {
    if (req.businessRole === 'client') return errorResponse(res, 'forbidden', 403);
    const businessId = Number(req.params.businessId);
    const clientId = Number(req.params.clientId);
    const client = await Client.findOne({ where: { id: clientId, business_id: businessId }, attributes: ['id'] });
    if (!client) return errorResponse(res, 'Client not found', 404);
    const { getClientChannelSummary } = require('../services/clientTimeline');
    const out = await getClientChannelSummary(businessId, clientId, { userId: req.user.id, platformRole: req.user.platform_role });
    return successResponse(res, out);
  } catch (error) { next(error); }
});

// Create client (invite)
router.post('/:businessId', authenticateToken, checkBusinessAccess, requireMenu('qsale', 'write'), async (req, res, next) => {
  try {
    const { user_id, display_name, company_name, notes, kind } = req.body;
    if (!user_id) return errorResponse(res, 'User ID required', 400);
    const finalKind = ['customer', 'vendor', 'freelancer', 'other'].includes(kind) ? kind : 'customer';

    const existing = await Client.findOne({
      where: { business_id: req.params.businessId, user_id }
    });
    if (existing) return errorResponse(res, 'Client already exists', 409);

    // 플랜 쿼터 — 고객 수 한도
    const planEngine = require('../services/plan');
    const planCan = await planEngine.can(req.params.businessId, 'add_client');
    if (!planCan.ok) {
      return res.status(422).json(planEngine.buildQuotaError(planCan, req.params.businessId));
    }

    const client = await Client.create({
      business_id: req.params.businessId,
      user_id,
      display_name,
      company_name,
      notes,
      kind: finalKind,
      invited_by: req.user.id,
      invited_at: new Date()
    });
    await createAuditLog({
      userId: req.user.id, businessId: req.params.businessId,
      action: 'client.invited', targetType: 'client', targetId: client.id,
      newValue: { user_id, display_name, company_name },
    });
    broadcastClient(req, client, 'client:new');
    successResponse(res, stripClientSecrets(client.toJSON()), 'Client invited', 201);
  } catch (error) {
    next(error);
  }
});

// Get single client — 드로어용. 연결 프로젝트 + 대화 + 기본 정보.
router.get('/:businessId/:id', authenticateToken, checkBusinessAccess, requireMenu('qsale', 'read'), async (req, res, next) => {
  try {
    const { Op } = require('sequelize');
    const { ProjectClient, Project, Conversation, ConversationParticipant } = require('../models');
    const client = await Client.findOne({
      where: { id: req.params.id, business_id: req.params.businessId },
      include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email', 'phone', 'avatar_url'] }],
    });
    if (!client) return errorResponse(res, 'Client not found', 404);

    // 연결 프로젝트 — ProjectClient.contact_user_id = Client.user_id (FK 매칭).
    // email/name 문자열 매칭 폐기 — 이름/이메일 변경 시 연결 끊김 + 동명이인 혼선 제거.
    // 같은 술어(services/clientAccess.projectLinkWhere) — 계정 없는 고객도 client_id 로 붙은 프로젝트가 보인다
    const { projectLinkWhere } = require('../services/clientAccess');
    const pcRows = await ProjectClient.findAll({
      include: [{ model: Project, attributes: ['id', 'name', 'status', 'color', 'project_type', 'start_date', 'end_date'], where: { business_id: req.params.businessId } }],
      where: projectLinkWhere(client),
    });
    // 숨은 프로젝트·못 보는 대화는 이름도 싣지 않는다 — 프로젝트·대화 목록과 같은 술어(2027-01-01)
    const AS = require('../middleware/access_scope');
    const scope = await AS.getUserScope(req.user.id, client.business_id, req.user.platform_role);
    // 중복 프로젝트 id 제거
    const seenProjects = new Set();
    const projects = [];
    for (const pc of pcRows) {
      const p = pc.Project;
      if (!p || seenProjects.has(p.id) || !AS.canSeeProject(scope, p.id)) continue;
      seenProjects.add(p.id);
      projects.push({
        id: p.id, name: p.name, status: p.status, color: p.color,
        project_type: p.project_type, start_date: p.start_date, end_date: p.end_date,
        project_client_id: pc.id,
      });
    }

    // 연결 대화 — ConversationParticipant 로 user_id 일치 + 같은 workspace
    const convs = client.user_id
      ? await Conversation.findAll({
          where: { business_id: req.params.businessId },
          include: [{ model: ConversationParticipant, as: 'participants', where: { user_id: client.user_id }, required: true }],
          order: [['last_message_at', 'DESC']],
        })
      : [];
    const openConvs = [];
    for (const c of convs) if (await AS.canAccessConversation(req.user.id, c, scope)) openConvs.push(c);
    const conversations = openConvs.map((c) => ({
      id: c.id, title: c.title, channel_type: c.channel_type, status: c.status,
      project_id: c.project_id, last_message_at: c.last_message_at,
    }));

    const out = stripClientSecrets(withRelation(client, client.toJSON()));
    out.linked_projects = projects;
    out.linked_conversations = conversations;
    successResponse(res, out);
  } catch (error) { next(error); }
});

// Update client — display_name / company_name / notes 변경 + AuditLog
router.put('/:businessId/:id', authenticateToken, checkBusinessAccess, requireMenu('qsale', 'write'), async (req, res, next) => {
  try {
    const client = await Client.findOne({ where: { id: req.params.id, business_id: req.params.businessId } });
    if (!client) return errorResponse(res, 'Client not found', 404);

    // ★ status 입력은 받지 않는다(2026-10-15 직접 관리 고객) — 여기서 아무 행이나 'active' 로 만들 수 있었다.
    //   active = «계정이 연결된 고객» 이다. 상태는 초대·수락·보관·등록 문만 바꾼다(services/clientAccess).
    const { display_name, company_name, notes, kind } = req.body;
    const patch = {};
    const before = {};
    if (display_name !== undefined && display_name !== client.display_name) { patch.display_name = display_name; before.display_name = client.display_name; }
    if (company_name !== undefined && company_name !== client.company_name) { patch.company_name = company_name; before.company_name = client.company_name; }
    if (notes !== undefined && notes !== client.notes) { patch.notes = notes; before.notes = client.notes; }
    if (kind !== undefined && ['customer', 'vendor', 'freelancer', 'other'].includes(kind) && kind !== client.kind) { patch.kind = kind; before.kind = client.kind; }
    // 계정 없는 고객의 받는 주소·전화 — 초대 토큰이 나가기 전까지만(emailEditable 한 술어 · Q sale 프로필과 같다)
    if (req.body.invite_email !== undefined) {
      const { emailEditable } = require('../services/clientAccess');
      if (!emailEditable(client)) return errorResponse(res, 'email_locked_after_invite', 400);
      const { normEmail, EMAIL_RE } = require('../services/saleCommon');
      const e = normEmail(req.body.invite_email);
      if (e && !EMAIL_RE.test(e)) return errorResponse(res, 'invalid_email', 400);
      if (e !== client.invite_email) { patch.invite_email = e; before.invite_email = client.invite_email; }
    }
    if (req.body.phone !== undefined) {
      const { trimOrNull } = require('../services/saleCommon');
      const ph = trimOrNull(req.body.phone, 40);
      if (ph !== client.phone) { patch.phone = ph; before.phone = client.phone; }
    }

    // 사업자·증빙 정보 (세금계산서/현금영수증 prefill 원천) — 빈 문자열은 null 로 저장
    const BIZ_STR_FIELDS = [
      'biz_name', 'biz_tax_id', 'biz_ceo', 'biz_address', 'biz_type', 'biz_item',
      'tax_invoice_email', 'billing_contact_name', 'billing_contact_email', 'billing_contact_phone',
    ];
    for (const f of BIZ_STR_FIELDS) {
      if (req.body[f] !== undefined) {
        const nv = (req.body[f] === '' || req.body[f] === null) ? null : String(req.body[f]).trim();
        if (nv !== client[f]) { patch[f] = nv; before[f] = client[f]; }
      }
    }
    if (req.body.is_business !== undefined) {
      const nv = !!req.body.is_business;
      if (nv !== client.is_business) { patch.is_business = nv; before.is_business = client.is_business; }
    }
    // 고객 나라 — KR 이 아니면 해외 고객(한국 증빙 대상 아님). 지난 청구서의 증빙 판정까지 바뀌므로 수를 확인받는다(2026-12-30)
    if (req.body.country !== undefined) {
      const nv = require('../services/receiptCountry').parseCountry(req.body.country);
      if (!nv) return errorResponse(res, 'invalid_country', 400);
      if (nv !== client.country) { patch.country = nv; before.country = client.country; }
    }
    if (patch.country !== undefined || patch.is_business === false) {
      const stop = await require('../services/receiptCountryChange').clientChangeBlock(client, patch, req.body.receipt_impact_confirmed);
      if (stop) return res.status(409).json({ success: false, ...stop });
    }
    // 세금계산서 «결제 전 발행»(선발행) 기본값 — 멤버 화면에서만(공개 링크는 이 칸을 못 쓴다). 2026-12-07 Fable 설계
    if (req.body.tax_invoice_before_payment !== undefined) {
      const nv = !!req.body.tax_invoice_before_payment;
      if (nv !== !!client.tax_invoice_before_payment) { patch.tax_invoice_before_payment = nv; before.tax_invoice_before_payment = !!client.tax_invoice_before_payment; }
    }

    // ★ 2026-10-16 — 옛 코드는 **아무것도 안 바뀐 경우에만** 방송했고 실제로 저장한 뒤엔 방송이 없었다.
    //   그래서 다른 창의 고객 패널·목록이 사업자 정보 수정을 못 따라왔다. 바뀐 것이 없으면 조용히, 바뀌면 방송한다.
    if (Object.keys(patch).length === 0) return successResponse(res, stripClientSecrets(withRelation(client, client.toJSON())));
    await client.update(patch);
    if ((patch.invite_email !== undefined && patch.invite_email) || (patch.billing_contact_email !== undefined && patch.billing_contact_email)) {
      await require('../services/mailLink').afterClientAddressesChanged(Number(req.params.businessId), client.id, { actorUserId: req.user.id, req, reason: 'address_changed' });   // 지난 메일 붙이기(docs/QSALE_CLIENT_TOUCHPOINT_DESIGN.md B)
    }
    // 이름이 바뀌면 프로젝트 고객 행의 이름도 따라간다(#470 — Q sale PATCH 와 같은 함수)
    if (patch.display_name !== undefined || patch.company_name !== undefined) {
      await require('../services/clientAccess').syncProjectClientNames(client);
    }
    await createAuditLog({
      userId: req.user.id, businessId: req.params.businessId,
      action: 'client.updated', targetType: 'client', targetId: client.id,
      oldValue: before, newValue: patch,
    });
    broadcastClient(req, client, 'client:updated');
    // 선발행 기본값·사업자 여부가 바뀌면 이 고객 청구서의 «발행 필요» 목록·프로젝트 단계가 바뀐다(읽을 때 판정 — 생성 때 복사 안 함)
    if (patch.tax_invoice_before_payment !== undefined || patch.is_business !== undefined || patch.country !== undefined) {
      const io = req.app.get('io');
      if (io) io.to(`business:${req.params.businessId}`).emit('inbox:refresh', { reason: 'receipt_timing', client_id: client.id });
      const { Invoice } = require('../models');
      const invs = await Invoice.findAll({ where: { business_id: req.params.businessId, client_id: client.id }, attributes: ['id', 'project_id'] });
      const engine = require('../services/projectStageEngine');
      for (const inv of invs) if (inv.project_id) engine.onInvoiceChanged(inv.id).catch(() => null);
    }
    successResponse(res, stripClientSecrets(withRelation(client, client.toJSON())));
  } catch (error) { next(error); }
});

// History — AuditLog 조회 (target=client / 관련 프로젝트 이벤트 포함)
router.get('/:businessId/:id/history', authenticateToken, checkBusinessAccess, requireMenu('qsale', 'read'), async (req, res, next) => {
  try {
    const { Op } = require('sequelize');
    const AuditLog = require('../models/AuditLog');
    const client = await Client.findOne({ where: { id: req.params.id, business_id: req.params.businessId } });
    if (!client) return errorResponse(res, 'Client not found', 404);
    const rows = await AuditLog.findAll({
      where: {
        business_id: req.params.businessId,
        [Op.or]: [
          { target_type: 'client', target_id: client.id },
          { target_type: 'project_client', new_value: { client_id: client.id } },
          { target_type: 'project_client', old_value: { client_id: client.id } },
        ],
      },
      include: [{ model: User, attributes: ['id', 'name', 'avatar_url'] }],
      order: [['created_at', 'DESC']],
      limit: 100,
    });
    // 바꾼 사람 이름 = 워크스페이스 표시명(2026-12-03 — 고객 변경 이력이 계정 실명을 보였다)
    const out = rows.map((r) => r.toJSON());
    // 요약을 다시 만든 기록은 «언제·누가» 만 — 옛 기록의 원문에는 만든 사람만 보던 대화가 섞여 있다(D104)
    for (const r of out) if (['client.summary_regenerate', 'client.summary_cleared'].includes(r.action)) { r.old_value = null; r.new_value = r.new_value?.origin ? { origin: r.new_value.origin } : null; }
    await require('../services/displayName').applyMemberDisplayName(out, Number(req.params.businessId), ['User']);
    successResponse(res, out);
  } catch (error) { next(error); }
});

// Invite (이메일 기반) — User 없어도 Client(invited) 생성 + 초대 토큰 발급 + 이메일 발송
// accept 시 User 생성·연결
// 초대·재발송·직접 관리 등록은 routes/client_invites.js (같은 /api/clients 접두어, server.js 에서 이 파일 앞에 마운트)

// Archive / activate toggle — POST body { status: 'active' | 'archived' }. 미지정 시 토글.
// 권한: owner/platform_admin 만 (고객 상태 변경은 조직 관리 영역 · PERMISSION_MATRIX.md §5.5)
router.post('/:businessId/:id/archive', authenticateToken, checkBusinessAccess, requireMenu('qsale', 'write'), async (req, res, next) => {
  try { // audit-exempt: 감사(client.archived·client.activated)는 행동 계층 client_actions.archiveClient 가 쓴다
    // 본문은 행동 계층 한 곳(services/actions/client_actions.archiveClient) — 앱 안 Cue 카드도 같은 함수(2026-12-07)
    const { archiveClient } = require('../services/actions/client_actions');
    const actor = { userId: req.user.id, platformRole: req.user.platform_role, req };
    const r = await archiveClient(actor, Number(req.params.businessId), Number(req.params.id), req.body?.status);
    if (!r.ok) {
      if (r.code === 'quota') return res.status(422).json(r.quota);
      return errorResponse(res, r.code, r.http);
    }
    successResponse(res, stripClientSecrets(r.client.toJSON()), r.target === 'archived' ? 'Client archived' : 'Client activated');
  } catch (error) { next(error); }
});

// Hard delete — 워크스페이스에서 고객 완전 삭제. 연결된 ProjectClient 도 같이 정리.
// User 계정 자체는 유지 (다른 워크스페이스/플랫폼 계정일 수 있음).
// 권한: owner/platform_admin 만 (PERMISSION_MATRIX.md §5.5 — 고객 삭제는 조직 인사 영역)
// 본문은 행동 계층 한 곳(client_actions.eraseClient · 트랜잭션 + 행 잠금). 정기 구독·게스트 링크가 남은 고객은 409(옛 500 — FK NO ACTION).
router.delete('/:businessId/:id', authenticateToken, checkBusinessAccess, requireMenu('qsale', 'write'), async (req, res, next) => {
  try { // audit-exempt: 감사(client.deleted + 고객 행 스냅샷)는 행동 계층 client_actions.eraseClient 가 쓴다
    const { eraseClient } = require('../services/actions/client_actions');
    const actor = { userId: req.user.id, platformRole: req.user.platform_role, req };
    const r = await eraseClient(actor, Number(req.params.businessId), Number(req.params.id));
    if (!r.ok) return r.footprint ? res.status(r.http).json({ success: false, message: r.code, footprint: r.footprint }) : errorResponse(res, r.code, r.http);
    successResponse(res, { id: r.id, removed_project_links: r.removed_project_links });
  } catch (error) { next(error); }
});

module.exports = router;
