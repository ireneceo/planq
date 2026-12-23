// routes/customer_entry.js — 워크스페이스 **고객 창구** 관리 (멤버용, 인증 필수)
//
//   설계: docs/CLIENT_ENTRY_DESIGN.md §3-D1(세 번째 scope) · §4.2(창구 화면) · §4.5(설정 카드)
//
// ★ 공개 표면(routes/guest.js)과 **파일을 나눈다** — guest_admin.js 와 같은 이유다.
//   여기는 전부 `authenticateToken` 이다.
// ★ `routes/businesses.js` 에 넣지 않은 이유: 그 파일이 이미 1747줄이다(CLAUDE.md 500줄 기준).
//   같은 접두어(`/api/businesses`)에 라우터를 둘 이상 마운트할 때는 **순서가 계약**이므로
//   server.js 에서 businesses.js **앞**에 붙인다(client_links.js + clients.js 와 같은 패턴).
//   실측으로 businesses.js 에 `/:businessId/:xxx` 2-세그먼트 와일드카드가 없음을 확인했다.
//
// ★ 발급·회수는 **services/guest_link.js 의 같은 함수**를 부른다(대화방·프로젝트 발급과 한 벌).
//   베끼면 갈라진다 — 2026-09-05 에 프로젝트 쪽 회수가 넷을 빠뜨린 전례가 있다.
const express = require('express');
const router = express.Router();
const { Business, GuestLink } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { attachWorkspaceScope, assertMemberOrAbove, getUserScope } = require('../middleware/access_scope');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { createAuditLog } = require('../services/auditService');
const { normalizeBooking } = require('../services/booking');
const {
  issueOrReuseSharedLink, urlForSharedLink, serializeGuestLink, serializeGuestContact,
  assertGuestLinkIssuable, findLiveSharedLink, revokeGuestLink,
} = require('../services/guest_link');

/**
 * 창구를 **고칠 수 있는 사람** — 한 곳이다 (2026-09-25 Fable 관찰로 정렬).
 *
 * ★ 처음엔 `assertMemberOrAbove`(멤버 이상)였는데 화면은 `disabled={!isOwner}` 였다 —
 *   **화면이 서버보다 좁으면** 서버가 허용하는 것을 사용자는 영영 못 한다(그 반대면 누수다).
 *   memory `feedback_client_stricter_than_server_kills_feature` 계열이고, 정책이 둘로 갈린 것 자체가 결함이다.
 * ★ 좁은 쪽(오너/관리자)으로 맞춘 이유: 이 카드는 **설정 › 권한 탭**에 있고 그 탭의 정책이
 *   「변경은 owner 만, 조회는 모두」다(`PermissionsSettings.tsx` 머리말). 창구는 워크스페이스가
 *   **밖으로 내보이는 얼굴**이라 그 정책에 속한다. 아직 출시 전이라 좁혀도 잃는 기능이 없다.
 * ★ 화면 기준과 **같은 값**이어야 한다 — `WorkspaceSettingsPage.tsx:510`
 *   (`business_role === 'owner' || platform_role === 'platform_admin'`). 여기에 workspace admin 을
 *   더하려면 **두 곳을 같이** 바꾼다(한쪽만 바꾸면 다시 갈라진다).
 */
async function assertEntryAdmin(req, businessId) {
  if (req.user?.platform_role === 'platform_admin') return true;
  const scope = await getUserScope(req.user.id, businessId, req.user.platform_role);
  return !!(scope && (scope.isPlatformAdmin || scope.isOwner));
}

// 창구 설정의 모양(저장·기본값·공개 직렬화)은 **services/workspacePage.js 한 곳**이 정한다
//   (2026-11-20 — 가리기·추가 항목·서비스 카드·영어 칸이 늘면서 이 파일과 guest.js 두 벌이던 것을 모았다).
const workspacePage = require('../services/workspacePage');
const introOf = (biz) => workspacePage.entryOf(biz);
const ENTRY_KEYS = ['intro', 'intro_en', 'hidden', 'services', 'extras', 'tags', 'form', 'booking', 'show_members'];

/** 창구 링크 1건 직렬화 — 관리 화면용. 원문 토큰은 **발급 응답에만** 1회 실린다. */
async function serializeEntryLink(link) {
  if (!link) return null;
  // 확인을 마친 방문자들 — 발급자는 «누가 이 창구로 들어왔는지» 알아야 회수를 판단할 수 있다.
  //   직렬화는 serializeGuestContact 한 함수다(대화방·프로젝트 경로와 같은 것).
  const children = await GuestLink.findAll({
    where: { parent_link_id: link.id, kind: 'personal' },
    order: [['id', 'ASC']],
    limit: 500,
  });
  return {
    ...serializeGuestLink(link),
    // 주소를 **다시 볼 수 있다** — 파생 토큰의 살아 있는 링크만. 회수된 것·옛 난수 링크는 null.
    url: urlForSharedLink(link),
    contacts: children.map(serializeGuestContact),
  };
}

// ── GET /api/businesses/:businessId/customer-entry ─────────────────────────
//   설정 «고객 창구» 카드가 읽는 것 — 링크(있으면) + 소개 설정.
router.get('/:businessId/customer-entry', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    if (!(await assertMemberOrAbove(req.user.id, businessId, req.user.platform_role))) {
      return errorResponse(res, 'forbidden', 403);
    }
    const biz = await Business.findByPk(businessId, {
      attributes: [...workspacePage.PROFILE_ATTRS, 'guest_links_enabled'],
    });
    if (!biz) return errorResponse(res, 'business_not_found', 404);

    const live = await findLiveSharedLink({ businessId, scope: 'workspace' });
    return successResponse(res, {
      link: await serializeEntryLink(live),
      // ★ 키 이름은 저장 위치(`permissions.customer_entry`)와 같게 둔다 — 전에 `intro` 로 뒀다가
      //   안에 또 `intro` 가 들어가 `data.intro.intro` 가 됐다(화면이 잘못 읽기 좋은 모양이다).
      customer_entry: introOf(biz),
      // «자동으로 들어간 정보» — 워크스페이스 정보 원천 값(가림과 무관). 멤버 이상 인증 응답이라 원천을 보여 준다.
      auto: workspacePage.autoValuesOf(biz),
      auto_keys: workspacePage.AUTO_KEYS,
      // 미리 보기 — 고객이 실제로 받는 모양(같은 함수). 화면이 따로 조립하지 않는다.
      preview: workspacePage.publicView(biz, { lang: req.query.lang === 'en' ? 'en' : 'ko' }),
      // #449 — Q sales 상담 유입 모드(services/salesIntake 한 곳이 모양을 정한다).
      sales_intake: require('../services/salesIntake').intakeOf(biz),
      // 2026-10-15 — 상담 유입 기준 목록(화면이 이 순서로 그린다 · 판정은 services/saleMailCriteria).
      sales_criteria: require('../services/salesIntake').SALE_CATALOG,
      // 화면이 «왜 발급 버튼이 막혀 있는지» 를 말할 수 있어야 한다 — 눌리게 두고 403 으로
      //   거절하면 사용자에게는 "아무 일도 안 일어남" 이다(CLAUDE.md 외부 발송 절과 같은 규약).
      guest_links_enabled: biz.guest_links_enabled !== false,
    });
  } catch (err) { next(err); }
});

// ── GET /api/businesses/:businessId/customer-entry/members ─────────────────
//   미리 보기의 «멤버 소개» — 고객이 받는 것과 같은 함수. consented = 명함을 올린 사람 수(스위치가 꺼져 있어도).
router.get('/:businessId/customer-entry/members', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    if (!(await assertMemberOrAbove(req.user.id, businessId, req.user.platform_role))) return errorResponse(res, 'forbidden', 403);
    const biz = await Business.findByPk(businessId, { attributes: ['id', 'permissions'] });
    if (!biz) return errorResponse(res, 'business_not_found', 404);
    const wm = require('../services/workspaceMembersPublic');
    return await wm.sendMembers(res, biz, { consented: (await wm.consentedCards(businessId)).length });
  } catch (err) { return next(err); }
});

// ── PUT /api/businesses/:businessId/customer-entry ─────────────────────────
//   소개 문단·서비스 항목 저장. 화면은 AutoSaveField 라 **변경 즉시** 온다.
router.put('/:businessId/customer-entry', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    // 고치는 사람 판정은 **한 함수**다(위 assertEntryAdmin) — 화면 기준과 같은 값이어야 한다.
    if (!(await assertEntryAdmin(req, businessId))) return errorResponse(res, 'forbidden', 403);
    const biz = await Business.findByPk(businessId);
    if (!biz) return errorResponse(res, 'business_not_found', 404);

    // 처음 꾸미는 워크스페이스(저장값 없음 + 살아 있는 창구 링크 없음)는 새 기본 가림에서 시작한다.
    //   링크가 이미 나가 있는데 저장값이 없으면 지금 보이던 대로(이메일 보임) 시작한다 — workspacePage.entryOf 머리말.
    const fresh0 = !workspacePage.savedEntryOf(biz)
      && !(await findLiveSharedLink({ businessId, scope: 'workspace' }));
    const before = fresh0 ? workspacePage.newDefaults() : introOf(biz);
    const raw = req.body || {};
    const body = ENTRY_KEYS.some((k) => raw[k] !== undefined) ? raw : (raw.customer_entry || {});
    // ★ **보낸 칸만 바꾼다.** 화면의 칸마다 자기 키만 보낸다 — 통째로 정규화하면
    //   보내지 않은 예약 설정이 기본값(꺼짐)으로 **조용히 되돌아간다.** 예약·폼 칸은 부분만 보낼 수 있다.
    const merged = { ...before };
    for (const k of ['intro', 'intro_en', 'hidden', 'services', 'extras', 'tags', 'show_members']) {
      if (body[k] !== undefined) merged[k] = body[k];
    }
    if (body.form !== undefined && body.form && typeof body.form === 'object') {
      merged.form = { ...before.form, ...body.form };
    }
    if (body.booking !== undefined && body.booking && typeof body.booking === 'object') {
      merged.booking = { ...before.booking, ...body.booking };
    }
    const next = workspacePage.normalizeEntry(merged, { hadSaved: true });
    // 담당 멤버는 **이 워크스페이스의 사람 멤버**만 — 남의 id·AI 멤버·떠난 사람을 저장하면
    //   슬롯 계산이 조용히 오너로 떨어지고, 설정 화면은 그 사람을 담당으로 보여 준다(거짓).
    if (next.booking.member_id) {
      const { BusinessMember } = require('../models');
      const bm = await BusinessMember.findOne({
        where: { business_id: businessId, user_id: next.booking.member_id }, attributes: ['role'],
      });
      if (!bm || bm.role === 'ai') return errorResponse(res, 'invalid_member', 400);
    }
    // ★ 이 컬럼에 사는 **다른 설정(권한 토글)을 보존한다.** 객체를 새로 조립하면 권한이 지워진다 —
    //   `routes/businesses.js` PUT /permissions 가 정확히 그 함정을 겪은 자리다.
    const permissions = {
      ...(biz.permissions && typeof biz.permissions === 'object' ? biz.permissions : {}),
      customer_entry: next,
    };
    await biz.update({ permissions });

    createAuditLog({
      userId: req.user.id, businessId,
      action: 'customer_entry.update', targetType: 'business', targetId: businessId,
      oldValue: before, newValue: next,
    });
    const fresh = await Business.findByPk(businessId, { attributes: workspacePage.PROFILE_ATTRS });
    return successResponse(res, { customer_entry: next, preview: workspacePage.publicView(fresh) });
  } catch (err) { next(err); }
});

// ── POST /api/businesses/:businessId/customer-entry/service-image (multipart 'file') ──
//   서비스 카드 사진 — 브랜드 로고와 **같은 저장·서빙 길**(uploads/business-symbols · GET /api/businesses/symbol/:uuid)을 쓴다.
//   새 공개 파일 길을 만들지 않는다(설계 §4). 주소만 돌려주고, 카드에 거는 것은 PUT(services)이 한다.
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const SYMBOL_DIR = path.join(__dirname, '..', 'uploads', 'business-symbols');
const IMG_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const serviceImageUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => { fs.mkdirSync(SYMBOL_DIR, { recursive: true }); cb(null, SYMBOL_DIR); },
    filename: (_req, file, cb) => cb(null, `${require('crypto').randomUUID()}${path.extname(file.originalname).toLowerCase()}`),
  }),
  // SVG 는 받지 않는다 — 공개 화면에 남이 올린 문서형 이미지를 걸지 않는다(로고와 달리 카드 사진은 사진이다).
  fileFilter: (_req, file, cb) => (IMG_EXT.has(path.extname(file.originalname).toLowerCase()) ? cb(null, true) : cb(new Error('disallowed_extension'))),
  limits: { fileSize: 3 * 1024 * 1024 },
});
// audit-exempt: 파일을 올리기만 한다 — 카드에 거는 것은 PUT customer-entry 이고 그쪽이 감사한다(customer_entry.update)
router.post('/:businessId/customer-entry/service-image', authenticateToken, attachWorkspaceScope(),
  async (req, res, next) => {
    try {
      if (!(await assertEntryAdmin(req, Number(req.params.businessId)))) return errorResponse(res, 'forbidden', 403);
      return next();
    } catch (e) { return next(e); }
  },
  (req, res, next) => serviceImageUpload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.message === 'disallowed_extension') return errorResponse(res, 'unsupported_file_type', 400);
    if (err.code === 'LIMIT_FILE_SIZE') return errorResponse(res, 'file_too_large', 400);
    return errorResponse(res, 'upload_failed', 400);
  }),
  (req, res) => {
    if (!req.file) return errorResponse(res, 'no_file', 400);
    return successResponse(res, { url: `/api/businesses/symbol/${req.file.filename}` }, 'uploaded', 201);
  });

// ── PUT /api/businesses/:businessId/sales-intake ───────────────────────────
//   #449 — Q sales 상담 유입 모드 { mail: 'manual' | 'auto' }. 고치는 사람은 창구 설정과 같은 판정(assertEntryAdmin).
//   ★ 원장·메일 원본은 바꾸지 않는다 — 상담 목록은 원본에서 **파생**되므로 모드만 바꾸면 구성이 바뀐다(되돌리면 복귀).
router.put('/:businessId/sales-intake', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    if (!(await assertEntryAdmin(req, businessId))) return errorResponse(res, 'forbidden', 403);
    const { MODES, TOGGLEABLE, intakeOf, normalizeIntake, normEntry } = require('../services/salesIntake');
    // 2026-10-15 — 부분 저장: mail(모드) · off(끈 기준) · domains({always,never}) 중 보낸 것만 바꾼다.
    const body = req.body || {};
    if (body.mail !== undefined && !MODES.includes(body.mail)) return errorResponse(res, 'invalid_mode', 400);
    if (body.off !== undefined && (!Array.isArray(body.off) || body.off.some((id) => !TOGGLEABLE.includes(id)))) {
      return errorResponse(res, 'invalid_criterion', 400);
    }
    // 목록 항목은 하나라도 형식이 틀리면 400 — 조용히 버리면 «넣었는데 사라졌다» 가 된다.
    if (body.domains !== undefined) {
      const d = body.domains;
      if (!d || typeof d !== 'object') return errorResponse(res, 'invalid_domains', 400);
      for (const k of ['always', 'never']) {
        if (d[k] === undefined) continue;
        if (!Array.isArray(d[k])) return errorResponse(res, 'invalid_domains', 400);
        for (const x of d[k]) if (!normEntry(x, { forAlways: k === 'always' })) return errorResponse(res, k === 'always' ? 'invalid_domain_always' : 'invalid_domain', 400);
      }
    }
    if (body.mail === undefined && body.off === undefined && body.domains === undefined) return errorResponse(res, 'invalid_mode', 400);
    const biz = await Business.findByPk(businessId);
    if (!biz) return errorResponse(res, 'business_not_found', 404);
    const before = intakeOf(biz);
    const next = normalizeIntake({
      ...before,
      ...(body.mail !== undefined ? { mail: body.mail } : {}),
      ...(body.off !== undefined ? { off: body.off } : {}),
      ...(body.domains !== undefined ? { domains: { ...before.domains, ...body.domains } } : {}),
    });
    await biz.update({
      permissions: { ...(biz.permissions && typeof biz.permissions === 'object' ? biz.permissions : {}), sales_intake: next },
    });
    createAuditLog({
      userId: req.user.id, businessId,
      action: 'sales_intake.update', targetType: 'business', targetId: businessId,
      oldValue: before, newValue: next,
    });
    // 상담 목록 구성과 Q mail 「문의 / 문의 후보」 표시가 같이 바뀐다 — 열린 화면이 새로고침 없이 따라오게.
    require('../services/mailInquiryTag').invalidate(businessId);
    const io = req.app.get('io');
    if (io) {
      io.to(`business:${businessId}`).emit('inbox:refresh', { business_id: businessId });
      io.to(`business:${businessId}`).emit('mail:updated', { business_id: businessId, bulk: true });
    }
    return successResponse(res, { sales_intake: next });
  } catch (err) { next(err); }
});

// ── POST /api/businesses/:businessId/customer-entry/link ───────────────────
//   창구 링크 발급 — **멱등**이다. 살아 있는 것이 있으면 그것을 돌려준다(reused).
//   `replace: true` 면 그것을 회수하고 새로 만든다(옛 주소는 즉시 404).
router.post('/:businessId/customer-entry/link', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    // ★ 창구 주소를 만들고 교체하는 것은 **오너/플랫폼 관리자**다(위 assertEntryAdmin).
    //   대화방·프로젝트 링크는 멤버도 발급하지만(guest_admin), 창구는 워크스페이스 **하나뿐인**
    //   대외 주소이고 교체하면 이미 배포한 명함·메일의 링크가 전부 죽는다 — 같은 무게가 아니다.
    if (!(await assertEntryAdmin(req, businessId))) return errorResponse(res, 'forbidden', 403);
    // 킬스위치 판정은 **한 함수**다(대화방·프로젝트 발급과 같은 것). 창구는 방이 없으므로
    //   대화방 검사 두 개는 그 함수가 scope 로 건너뛴다.
    const blocked = await assertGuestLinkIssuable(null, businessId, { scope: 'workspace' });
    if (blocked) return errorResponse(res, blocked.code, blocked.status);

    const replace = req.body?.replace === true;
    let r;
    try {
      r = await issueOrReuseSharedLink({
        businessId,
        scope: 'workspace',
        // 창구에는 방이 없다 — 방문자가 이메일을 확인하면 개인 링크마다 생긴다(§4.2).
        conversationId: null,
        projectId: null,
        client: null,
        createdBy: req.user.id,
        // ★ 공유 창구 링크는 **열람 전용으로 강제**한다(§5 P1 실측 항목).
        //   링크를 아는 누구나 글을 쓸 수 있으면 그 글이 «누구의 문의» 인지 없다 —
        //   쓰기는 이메일을 확인한 개인 링크에서, 자기 방에만 한다.
        canWrite: false,
        guestName: null,
        replace,
      });
    } catch (e) {
      if (e.code === 'guest_link_secret_missing') return errorResponse(res, 'guest_link_secret_missing', 500);
      throw e;
    }
    const { link } = r;
    // 창구 링크를 처음 만드는데 꾸민 적이 없으면 — 새 기본 가림(이메일·대표자·업태)을 저장해 둔다.
    //   안 그러면 읽기 기본값(지금까지의 표시 = 이메일 보임)으로 공개된다(workspacePage.entryOf 머리말).
    if (!r.reused) {
      const bizRow = await Business.findByPk(businessId);
      if (bizRow && !workspacePage.savedEntryOf(bizRow)) {
        await bizRow.update({ permissions: {
          ...(bizRow.permissions && typeof bizRow.permissions === 'object' ? bizRow.permissions : {}),
          customer_entry: workspacePage.newDefaults(),
        } });
      }
    }
    if (!r.reused) {
      createAuditLog({
        userId: req.user.id, businessId,
        action: r.replacedId ? 'guest_link.replace' : 'guest_link.create',
        targetType: 'GuestLink', targetId: link.id,
        oldValue: r.replacedId ? { link_id: r.replacedId } : undefined,
        newValue: { scope: 'workspace', can_write: link.can_write },
      });
    }
    return successResponse(res,
      { ...serializeGuestLink(link), url: r.url, contacts: [] },
      r.reused ? 'reused' : 'issued', r.reused ? 200 : 201);
  } catch (err) { next(err); }
});

// ── DELETE /api/businesses/:businessId/customer-entry/link/:linkId ─────────
//   회수 — 즉시 404 가 된다. 자식(확인을 마친 개인 링크)도 **같이** 닫힌다(revokeGuestLink).
router.delete('/:businessId/customer-entry/link/:linkId', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    if (!(await assertEntryAdmin(req, businessId))) return errorResponse(res, 'forbidden', 403);
    // ★ 워크스페이스 + scope 로 좁혀서 찾는다 — id 만 믿으면 남의 워크스페이스 링크를 회수한다.
    const link = await GuestLink.findOne({
      where: {
        id: Number(req.params.linkId) || 0,
        business_id: businessId,
        scope: 'workspace',
        kind: 'shared',
      },
    });
    if (!link) return errorResponse(res, 'not_found', 404);
    const r = await revokeGuestLink(link, { userId: req.user.id });
    if (!r.already) {
      createAuditLog({
        userId: req.user.id, businessId,
        action: 'guest_link.revoke', targetType: 'GuestLink', targetId: link.id,
        oldValue: { scope: 'workspace' },
      });
    }
    return successResponse(res, { revoked: true });
  } catch (err) { next(err); }
});

// ── DELETE /api/businesses/:businessId/customer-entry/contacts/:linkId ─────
//   **방문자 한 사람만** 막는다(2026-09-25, Fable 관찰 D3). 창구 전체 회수는 모두를 막고,
//   대화방에서 빼는 것은 이메일 재확인으로 돌아온다(D2 — 의도한 회복 문). 한 사람을 영구히
//   막는 문은 그 사람의 **개인 링크 회수**다 — 회수된 개인 링크는 재확인해도 400 이다(guest_subscribe verify).
//   그 문이 화면에 없어서 오너가 한 사람을 막을 길이 없었다.
// ★ 창구(scope=workspace)의 **자식**만 잡는다 — id 만 믿으면 남의 워크스페이스·다른 scope 링크를 회수한다.
// ★ 방·대화 기록은 지우지 않는다. 닫는 것은 그 사람의 입구다(대화는 팀 쪽 원장이다).
router.delete('/:businessId/customer-entry/contacts/:linkId', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    if (!(await assertEntryAdmin(req, businessId))) return errorResponse(res, 'forbidden', 403);
    const link = await GuestLink.findOne({
      where: { id: Number(req.params.linkId) || 0, business_id: businessId, kind: 'personal', scope: 'workspace' },
    });
    if (!link || !link.parent_link_id) return errorResponse(res, 'not_found', 404);
    const parent = await GuestLink.findOne({
      where: { id: link.parent_link_id, business_id: businessId, kind: 'shared', scope: 'workspace' },
      attributes: ['id'],
    });
    if (!parent) return errorResponse(res, 'not_found', 404);
    const r = await revokeGuestLink(link, { userId: req.user.id });
    if (!r.already) {
      createAuditLog({
        userId: req.user.id, businessId,
        action: 'guest_link.revoke', targetType: 'GuestLink', targetId: link.id,
        oldValue: { scope: 'workspace', kind: 'personal', parent_link_id: link.parent_link_id },
      });
    }
    return successResponse(res, { revoked: true, already: !!r.already });
  } catch (err) { next(err); }
});

module.exports = router;
