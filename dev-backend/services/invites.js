// services/invites.js — 초대 토큰 해석 + 수락 **한 벌** (0-F F-1, docs/FIX_0CDEF_ACCESS_DESIGN.md)
//
// 왜: 수락이 `routes/invites.js` 라우트 안에만 있어서 회원가입·OAuth 가입은 초대를 모르고 워크스페이스를 새로 만들었고,
//   어느 타입도 `users.active_business_id` 를 바꾸지 않아 **기존 계정이 멤버 초대를 수락해도 옛 워크스페이스에 착지**했다.
//   이제 수락의 정본은 acceptInvite 하나다. 라우트(POST /api/invites/:token/accept)·회원가입·OAuth 가입이 같은 함수를 부른다.
//   (회원가입·OAuth 는 커밋 뒤 best-effort 로 부르고 어쨌든 /invite/:token 으로 보낸다 — 쿼터 422 같은 실패가
//    InvitePage 의 문장으로 보이게. 가입 트랜잭션 안에 넣으면 쿼터 때문에 **가입 자체가** 실패한다.)
// platformroom-exempt: 초대 수락은 프로젝트(project_id) 고객방만 찾는다 — PlanQ 안내방은 프로젝트에 달리지 않는다
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const { ProjectClient, Project, Business, Client, User, BusinessMember, Conversation } = require('../models');
const { isExpired } = require('./inviteExpiry');

class InviteError extends Error {
  constructor(code, status, body = null) { super(code); this.code = code; this.status = status; this.body = body; }
}

// 삭제된 워크스페이스의 초대는 무효다 — 토큰 해석이 조회·수락의 공통 착지점이라 여기서 한 번에 막는다.
async function isBizAlive(businessId) {
  if (!businessId) return true;
  const row = await Business.findOne({ where: { id: businessId, deleted_at: null }, attributes: ['id'] });
  return !!row;
}

/** routes/invites.js 에서 옮겼다(동작 무변경) + business_id 를 같이 돌려준다. */
// 초대 화면 문구용 — 원래 유형(kind)은 내보내지 않고 둘 중 하나만(2026-12-29 D140)
const inviteeRoleOf = (client) => (require('./clientAccess').isExternalPartner(client?.kind) ? 'partner' : 'client');
const { tr } = require('./notifyCopy');

async function resolveInviteToken(token) {
  if (!token) return null;
  // 1) 프로젝트 고객 초대
  const pc = await require('./sealedAttrs').findByToken(ProjectClient, 'invite_token', token);
  if (pc) {
    const project = await Project.findByPk(pc.project_id, {
      include: [{ model: Business, attributes: ['id', 'brand_name', 'name', 'deleted_at'] }],
    });
    if (project?.Business?.deleted_at) return null;
    // 보관된 고객의 묵은 초대는 없는 것으로 — 수락이 status 를 active 로 돌려 스스로 접근을 되살린다(2026-12-24 D97)
    const pcClient = pc.client_id ? await Client.findByPk(pc.client_id, { attributes: ['status', 'kind'] }) : null;
    if (pcClient?.status === 'archived') return null;
    return {
      type: 'project_client',
      record: pc,
      business_id: project?.business_id || null,
      expired: isExpired(pc.invited_at) && !pc.contact_user_id,
      alreadyLinked: !!pc.contact_user_id,
      linkedUserId: pc.contact_user_id || null,
      info: project ? {
        project_name: project.name,
        client_company: project.client_company,
        workspace_name: project.Business?.brand_name || project.Business?.name,
        contact_name: pc.contact_name,
        contact_email: pc.contact_email,
        invitee_role: inviteeRoleOf(pcClient),
      } : null,
    };
  }
  // 2) 워크스페이스 고객 초대
  const client = await require('./sealedAttrs').findByToken(Client, 'invite_token', token);
  if (client) {
    if (!(await isBizAlive(client.business_id)) || client.status === 'archived') return null;   // 보관된 고객 — 위와 같음
    const biz = await Business.findByPk(client.business_id, { attributes: ['id', 'brand_name', 'name'] });
    return {
      type: 'workspace_client',
      record: client,
      business_id: client.business_id,
      expired: isExpired(client.invited_at) && !client.accepted_at,
      alreadyLinked: !!client.accepted_at && !!client.user_id,
      linkedUserId: client.user_id || null,
      info: biz ? {
        workspace_name: biz.brand_name || biz.name,
        contact_name: client.display_name,
        contact_email: client.invite_email,
        company_name: client.company_name,
        invitee_role: inviteeRoleOf(client),
      } : null,
    };
  }
  // 3) 워크스페이스 멤버 초대
  const bm = await require('./sealedAttrs').findByToken(BusinessMember, 'invite_token', token);
  if (bm) {
    if (!(await isBizAlive(bm.business_id))) return null;
    const biz = await Business.findByPk(bm.business_id, { attributes: ['id', 'brand_name', 'name'] });
    return {
      type: 'workspace_member',
      record: bm,
      business_id: bm.business_id,
      expired: isExpired(bm.invited_at) && !bm.joined_at,
      alreadyLinked: !!bm.joined_at,
      linkedUserId: bm.user_id || null,
      info: biz ? {
        workspace_name: biz.brand_name || biz.name,
        contact_email: bm.invite_email,
        role: bm.role,
        // 맡긴 할 일 — 건수·가장 이른 마감만(이 응답은 토큰만으로 열린다 — 제목·고객사 이름 금지)
        ...(bm.joined_at ? {} : await require('./taskPendingAssign').summary(bm.id)),
      } : null,
    };
  }
  return null;
}

const REDIRECT = { project_client: '/talk', workspace_client: '/talk', workspace_member: '/dashboard' };

function broadcast(io, bizId, event, data) {
  try { if (io && bizId) io.to(`business:${bizId}`).emit(event, data); } catch { /* best-effort */ }
}

/** 감사 — req 가 있으면 그것(ip 포함), 없으면(회원가입·OAuth 내부 호출) 사용자 id 만 실은 최소 모양. */
function audit(opts, user, entry) {
  const req = opts.actorReq || { user: { id: user.id }, ip: null, headers: {}, body: {} };
  try { require('./auditService').logAudit(req, entry); } catch (e) { console.warn('[invite audit]', e.message); }
}

/** 수락한 워크스페이스로 착지 — 세 타입 공통(0-F F-1). 정본은 users 표의 active_business_id 칸 하나다. */
async function landOn(user, businessId) {
  if (!businessId) return;
  try { await User.update({ active_business_id: businessId }, { where: { id: user.id } }); }
  catch (e) { console.warn('[invite land]', e.message); }
}

/** 수락 시점 «중복 흡수» 가 허용되는가 — 그 초대가 **이 사람 앞으로 온 것**일 때만.
 *  다른 주소로 온 초대를 이미 멤버/고객인 계정이 열면(로그인 계정이 달랐다) 흡수가 곧 **남의 초대 삭제**다 —
 *  2026-10-12 신고: 다른 이메일로 로그인한 채 초대 링크를 눌렀더니 초대가 지워지고 «만료되었거나 유효하지 않습니다» 만 남았다. */
/** 초대받은 이메일의 PlanQ 계정(활성 · 게스트 그림자 아님) — 없으면 null.
 *  2026-10-15 Irene «권고대로»(Fable 비차단 ①): 받는 사람이 이미 계정이 있다는 것을 **우리가 아는** 초대는 그 계정만 수락한다.
 *  계정 없는 이메일 초대는 종전대로 토큰 소지자가 고른 계정으로 수락(«다른 주소로 가입» 흐름 유지). */
function inviteEmailOf(resolved) {
  const r = resolved?.record;
  if (!r) return '';
  return String((resolved.type === 'project_client' ? r.contact_email : r.invite_email) || '').trim();
}
async function inviteeAccountOf(resolved) {
  const email = inviteEmailOf(resolved);
  if (!email) return null;
  return User.findOne({ where: { email, status: 'active', is_guest: false }, attributes: ['id'] });
}

function isSameInvitee(user, inviteEmail, prefilledUserId) {
  if (prefilledUserId && Number(prefilledUserId) === Number(user.id)) return true;
  const a = String(inviteEmail || '').trim().toLowerCase();
  const b = String(user.email || '').trim().toLowerCase();
  return !!a && !!b && a === b;
}

// ─── 입장 게이트 — 고객 한도는 «입장한 고객» 만 센다(2026-11-15 Irene · Fable 설계) ───
//   대기 초대는 세지 않으므로 초대를 한도보다 많이 보낼 수 있다 → 마지막 문은 입장이다.
//   술어는 clientQuota 한 곳. 같은 워크스페이스 동시 수락은 Business 행 잠금으로 줄을 세운다.
//   이미 이 워크스페이스의 입장 고객인 계정이면 +0 이라 통과한다.
// 자리 판정 한 벌 — 입장 게이트(잠금 안)와 가입 횟수 제한 예외(middleware/security isLiveInviteSignup)가 같이 쓴다.
//   «수락이 성공할 토큰» 과 «IP 한도를 건너뛰는 토큰» 이 갈라지면 꽉 찬 워크스페이스의 살아 있는 초대가
//   영구 열쇠가 된다(2026-11-15 Fable FAIL 실측 — 같은 계열 2026-10-09).
//   +0 인 경우: 이 계정이 이미 그 워크스페이스의 입장 고객 · 수락이 채울 고객 행(clientId)이 이미 세는 행.
async function clientSeatCheck(businessId, { userId = null, clientId = null, transaction = null } = {}) {
  if (!businessId) return { ok: true };
  const { billableClientWhere } = require('./clientQuota');
  const tx = transaction ? { transaction } : {};
  if (userId && await Client.count({ where: { ...billableClientWhere(businessId), user_id: userId }, ...tx }) > 0) return { ok: true };
  if (clientId && await Client.count({ where: { ...billableClientWhere(businessId), id: clientId }, ...tx }) > 0) return { ok: true };
  const limits = await require('./plan').getEffectiveLimits(businessId);
  const max = limits.clients_max;
  if (max === undefined || max === null || max === Infinity) return { ok: true };
  const cur = await Client.count({ where: billableClientWhere(businessId), ...tx });
  return cur + 1 > max ? { ok: false, limit: max, current: cur } : { ok: true };
}

/** 토큰 해석 결과(resolveInviteToken)로 «이 고객 초대를 지금 수락할 자리가 있나» — 잠금 없이 읽기만. */
async function inviteClientSeatOk(resolved, userId = null) {
  if (!resolved || (resolved.type !== 'workspace_client' && resolved.type !== 'project_client')) return true;
  let wsId = resolved.business_id;
  if (!wsId && resolved.type === 'project_client') {
    wsId = (await Project.findByPk(resolved.record.project_id, { attributes: ['business_id'] }))?.business_id;
  }
  const clientId = resolved.type === 'project_client' ? resolved.record.client_id : resolved.record.id;
  return (await clientSeatCheck(wsId, { userId, clientId })).ok;
}

async function assertClientSeat(businessId, userId, t, clientId = null) {
  if (!businessId) return;
  await Business.findOne({ where: { id: businessId }, attributes: ['id'], transaction: t, lock: t.LOCK.UPDATE });
  const r = await clientSeatCheck(businessId, { userId, clientId, transaction: t });
  if (!r.ok) {
    throw new InviteError('clients_quota_exceeded', 409, {
      success: false, message: 'clients_quota_exceeded', code: 'clients_quota_exceeded', limit: r.limit, current: r.current,
    });
  }
}

// 입장이 막혔다고 초대한 사람에게 앱 안에서만 한 번 알린다(메일·푸시 없음 · 같은 초대 반복 시도는 1건).
async function notifyInviterSeatFull(inviterUserId, businessId, entityType, entityId, accepterUserId) {
  if (!inviterUserId || !businessId) return;
  const { Notification } = require('../models');
  const exists = await Notification.findOne({
    where: { user_id: inviterUserId, entity_type: `${entityType}_seat_full`, entity_id: entityId },
    attributes: ['id'],
  }).catch(() => null);
  if (exists) return;
  const accepter = await User.findByPk(accepterUserId, { attributes: ['name', 'email'] });
  const biz = await Business.findByPk(businessId, { attributes: ['name', 'brand_name'] });
  const { notify } = require('../routes/notifications');
  await notify({
    userId: inviterUserId, businessId, eventKind: 'invite',
    title: (lang) => (lang === 'en'
      ? 'An invited client tried to join, but the client limit has been reached'
      : '초대한 고객이 입장하려 했지만 고객 한도가 찼습니다'),
    body: accepter?.name || accepter?.email || '',
    link: '/sale?tab=clients', ctaLabel: (lang) => (lang === 'en' ? 'View clients' : '고객 보기'),
    workspaceName: biz?.brand_name || biz?.name || null,
    entityType: `${entityType}_seat_full`, entityId,
    skipChannels: ['email', 'push'],
  });
}

/**
 * 세 타입 공통 수락.
 * @param {User|{id:number}} user  로그인(또는 방금 만든) 사용자
 * @param {ReturnType<resolveInviteToken>} resolved
 * @param {{ io?, actorReq? }} opts
 * @returns {{ type, business_id, redirect, already: boolean, project_id? }}
 * @throws InviteError(code: 'invalid_or_expired_invite'|'already_accepted'|'already_member'|'quota', status)
 */
// 수락이 끝나면(이미 수락·중복 흡수 포함) 그 초대의 «초대» 알림을 읽음으로 — 누가 수락했든 초대 기준(Fable D3).
//   세 갈래·여러 return 마다 붙이면 하나가 빠진다 — 감싸서 한 곳에서 한다.
const INVITE_ENTITY = { workspace_member: 'business_member', workspace_client: 'client', project_client: 'project_client' };
async function acceptInvite(user, resolved, opts = {}) {
  const out = await acceptInviteInner(user, resolved, opts);
  const et = resolved && INVITE_ENTITY[resolved.type];
  if (et && resolved.record?.id) await require('./inviteNotify').dismissInviteNotice(et, resolved.record.id);
  return out;
}

async function acceptInviteInner(user, resolved, opts = {}) {
  const io = opts.io || null;
  if (!resolved) throw new InviteError('invalid_or_expired_invite', 404);
  if (resolved.expired) throw new InviteError('invalid_or_expired_invite', 410);
  if (resolved.alreadyLinked) {
    // 같은 사람이 다시 부르면(가입 직후 InvitePage 자동 수락) 멱등으로 받는다. 남이면 거절.
    if (Number(resolved.linkedUserId) === Number(user.id)) {
      await landOn(user, resolved.business_id);
      // 가입이 곧 합류였던 사람은 여기로 돌아온다 — 방금 받은 할 일이 있으면 그 할 일로
      const P = require('./taskPendingAssign');
      const handed = resolved.type === 'workspace_member' ? P.landing(await P.justHandedTask(resolved.business_id, user.id)) : null;
      return { type: resolved.type, business_id: resolved.business_id, redirect: handed || REDIRECT[resolved.type], already: true };
    }
    throw new InviteError('already_accepted', 400);
  }
  // 받는 사람이 이미 계정이면 그 계정만 받는다 — 링크(메일·앱 알림·푸시)를 가진 다른 계정이 대신 합류하지 못하게.
  const invitee = await inviteeAccountOf(resolved);
  if (invitee && Number(invitee.id) !== Number(user.id)) throw new InviteError('invite_for_other_account', 403);

  const t = await sequelize.transaction();
  try {
    // 이미 이 워크스페이스 멤버면 고객으로 붙이지 않는다 — «멤버이면서 고객» 은 없는 상태다(2026-10-16, clientToMember).
    if (resolved.type === 'project_client' || resolved.type === 'workspace_client') {
      let wsId = resolved.business_id;
      if (!wsId && resolved.type === 'project_client') {
        wsId = (await Project.findByPk(resolved.record.project_id, { attributes: ['business_id'], transaction: t }))?.business_id;
      }
      if (await require('./clientToMember').isActiveWorkspaceMember(wsId, user.id, { transaction: t })) {
        await t.rollback();
        throw new InviteError('already_member', 409);
      }
      // 고객 줄 없이 이메일로만 온 초대라도, 이 계정이 여기서 보관된 고객이면 수락으로 되살아나지 않는다(D97)
      if (resolved.type === 'project_client' && !resolved.record.client_id && (await require('./clientAccess').archivedClientUserIds(wsId, [user.id])).size) {
        await t.rollback();
        throw new InviteError('invalid_or_expired_invite', 410);
      }
      // 고객 한도 — 입장하는 순간에 센다. 막히면 롤백하고 토큰은 그대로 둔다(자리가 나면 같은 링크로 입장).
      try { await assertClientSeat(wsId, user.id, t, resolved.type === 'project_client' ? resolved.record.client_id : resolved.record.id); }
      catch (e) {
        await t.rollback();
        if (e instanceof InviteError && e.code === 'clients_quota_exceeded') {
          const r = resolved.record;
          notifyInviterSeatFull(r.invited_by, wsId, resolved.type, r.id, user.id)
            .catch((err) => console.warn('[invite seat full notify]', err.message));
        }
        throw e;
      }
    }

    if (resolved.type === 'project_client') {
      const pc = resolved.record;
      await pc.update({ contact_user_id: user.id, accepted_at: new Date() }, { transaction: t });
      // 프로젝트 고객은 그 프로젝트의 고객 채널에 참여 — Client 활성화(user_id 연결). 참여할 방이 없으면 환영 대화방(커밋 후).
      let bizId = resolved.business_id;
      try {
        const prj = await Project.findByPk(pc.project_id, { attributes: ['id', 'business_id'], transaction: t });
        if (prj) {
          bizId = prj.business_id;
          let clientId = pc.client_id;
          if (clientId) {
            await Client.update(
              { user_id: user.id, status: 'active' },
              { where: { id: clientId, business_id: prj.business_id }, transaction: t },
            ).catch(() => {});
          } else {
            const [cl] = await Client.findOrCreate({
              where: { business_id: prj.business_id, user_id: user.id },
              defaults: {
                business_id: prj.business_id, user_id: user.id,
                display_name: pc.contact_name || null, invite_email: pc.contact_email || null,
                invited_by: pc.invited_by || null, status: 'active', accepted_at: new Date(),
              },
              transaction: t,
            });
            clientId = cl.id;
            if (cl.status !== 'active' || !cl.user_id) {
              await cl.update({ user_id: user.id, status: 'active' }, { transaction: t }).catch(() => {});
            }
            await pc.update({ client_id: clientId }, { transaction: t });
          }
          // 이 고객의 방에만 들인다(프로젝트 × 고객, 2026-10-07 Fable B 판정 7).
          const custConvs = await Conversation.findAll({
            where: { project_id: pc.project_id, business_id: prj.business_id, channel_type: 'customer' },
            attributes: ['id'], transaction: t,
          });
          // 고객방이 없는 프로젝트면 아무 방도 만들지 않는다 — 옛 «환영 1:1 방» 폴백은 지웠다(2026-12-14 Irene «고객을 추가한다고
          //   채팅방이 각각 생기면 어떻게 해?» · docs/CUSTOMER_ROOM_CREATION_DESIGN.md §2 B). 고객은 프로젝트·업무·문서를 본다.
          if (custConvs.length) {
            await require('./clientOnboarding').joinProjectCustomerChannels({
              businessId: prj.business_id, projectIds: [pc.project_id], userId: user.id, clientId, transaction: t,
            });
          }
        }
      } catch (e) { console.warn('[invite accept auto-join]', e.message); }
      await t.commit();
      try { require('./plan').invalidateBusinessCache(bizId); } catch { /* 캐시일 뿐이다 */ }
      await landOn(user, bizId);
      broadcast(io, bizId, 'project_client:updated', { project_id: pc.project_id, id: pc.id });
      notifyInviterOnAccept(pc.invited_by, pc.project_id, 'project_client', user.id, null).catch((e) => console.warn('[notify invite project_client]', e.message));
      audit(opts, user, { action: 'project_invite.accept', targetType: 'project_client', targetId: pc.id, businessId: bizId ?? null, newValue: { type: 'project_client' } });
      return { type: 'project_client', business_id: bizId, project_id: pc.project_id, redirect: REDIRECT.project_client, already: false };
    }

    if (resolved.type === 'workspace_client') {
      const cl = resolved.record;
      // 같은 business_id + user_id 가 이미 있으면(동시성·중복 초대) 새 행을 흡수한다
      const dup = await Client.findOne({
        where: { business_id: cl.business_id, user_id: user.id, id: { [Op.ne]: cl.id } },
        transaction: t, lock: t.LOCK.UPDATE,
      });
      if (dup) {
        // 남의 초대면 지우지 않는다 — 이 계정은 이미 그 워크스페이스 고객이다(초대는 원래 받는 사람 몫으로 남긴다)
        if (!isSameInvitee(user, cl.invite_email, cl.user_id)) {
          await t.rollback();
          throw new InviteError('already_member', 409);
        }
        await cl.destroy({ transaction: t });
        await t.commit();
        await landOn(user, dup.business_id);
        broadcast(io, dup.business_id, 'client:updated', { id: dup.id, business_id: dup.business_id });
        return { type: 'workspace_client', business_id: dup.business_id, redirect: REDIRECT.workspace_client, already: false };
      }
      await cl.update({ user_id: user.id, accepted_at: new Date(), status: 'active' }, { transaction: t });
      // 이미 연결돼 있던 프로젝트에 이 계정을 들인다(안 하면 고객 화면에서 프로젝트·채팅방이 통째로 안 보인다)
      const linkRes = await require('./clientOnboarding').linkClientToProjects(cl, { transaction: t });
      await t.commit();
      try { require('./plan').invalidateBusinessCache(cl.business_id); } catch { /* 캐시일 뿐이다 */ }
      await landOn(user, cl.business_id);
      broadcast(io, cl.business_id, 'client:updated', { id: cl.id, business_id: cl.business_id });
      notifyInviterOnAccept(cl.invited_by, null, 'workspace_client', user.id, cl.business_id, cl.id).catch((e) => console.warn('[notify invite workspace_client]', e.message));
      // 환영 1:1 방은 연결 프로젝트가 없는 고객에게만 — 그 방이 유일한 창구다(고객은 스스로 방을 못 만든다).
      //   연결 프로젝트가 있으면 만들지 않는다(docs/CUSTOMER_ROOM_CREATION_DESIGN.md §2 A).
      if (!linkRes.projects && !linkRes.joined) {
        try { await require('./clientOnboarding').ensureWelcomeConversation(cl, { io }); }
        catch (e) { console.warn('[onboarding welcome]', e.message); }
      }
      audit(opts, user, { action: 'invite.accept', targetType: 'workspace_client', targetId: cl.id, businessId: cl.business_id, newValue: { type: 'workspace_client' } });
      return { type: 'workspace_client', business_id: cl.business_id, redirect: REDIRECT.workspace_client, already: false };
    }

    if (resolved.type === 'workspace_member') {
      const bm = resolved.record;
      // 맡겨 둔 할 일 — 초대 행을 지우는 갈래가 있어 먼저 읽고, 커밋 뒤에 넘긴다(services/taskPendingAssign)
      const P = require('./taskPendingAssign');
      const handed = await P.listOf(bm.id, t);
      // ★ unscoped — 모델 defaultScope(removed_at NULL)를 타면 «나갔던 멤버» 의 행을 못 보고 아래 update 가
      //   UNIQUE(business_id,user_id) 에 걸려 409 ERR_DUPLICATE 로 죽었다(2026-11-06 Fable 실측 — 참여 승인과 같은 계열).
      const dup = await BusinessMember.unscoped().findOne({
        where: { business_id: bm.business_id, user_id: user.id, id: { [Op.ne]: bm.id } },
        transaction: t, lock: t.LOCK.UPDATE,
      });
      if (dup && dup.removed_at) {
        // 나갔던 사람의 재초대 — 옛 행을 되살리고 초대 행은 지운다(services/joinRequests.approve 와 같은 벌)
        if (!isSameInvitee(user, bm.invite_email, bm.user_id)) {
          await t.rollback();
          throw new InviteError('invalid_or_expired_invite', 404);
        }
        const planEngine = require('./plan');
        const planCan = await planEngine.can(bm.business_id, 'add_member', { excludeMemberId: bm.id });
        if (!planCan.ok) {
          await t.rollback();
          throw new InviteError('quota', 422, planEngine.buildQuotaError(planCan, bm.business_id));
        }
        const role = bm.invited_role === 'admin' ? 'admin' : 'member';
        await bm.destroy({ transaction: t });
        await dup.update({
          removed_at: null, removed_reason: null, role, joined_at: new Date(),
          invited_by: bm.invited_by, invited_at: bm.invited_at,
          default_role: bm.default_role ?? dup.default_role, department_id: bm.department_id ?? null, team_id: bm.team_id ?? null,
        }, { transaction: t });
        await require('./navPrefs').seedStarterNav(dup, { transaction: t });
        const conv = await require('./clientToMember').promoteClientToMember({ businessId: dup.business_id, userId: user.id, transaction: t });
        await t.commit();
        require('./clientToMember').afterPromote(conv, { businessId: dup.business_id, userId: user.id, actorUserId: user.id, io });
        await landOn(user, dup.business_id);
        broadcast(io, dup.business_id, 'member:updated', { id: dup.id });
        notifyInviterOnAccept(bm.invited_by, null, 'workspace_member', user.id, dup.business_id).catch((e) => console.warn('[notify invite workspace_member]', e.message));
        audit(opts, user, { action: 'invite.accept', targetType: 'workspace_member', targetId: dup.id, businessId: dup.business_id, newValue: { type: 'workspace_member', role, rejoined: true } });
        return { type: 'workspace_member', business_id: dup.business_id, redirect: P.landing(await P.settle(handed, user.id)) || REDIRECT.workspace_member, already: false };
      }
      if (dup) {
        // 남의 초대면 지우지 않는다 — 이 계정은 이미 그 워크스페이스 멤버다(초대는 원래 받는 사람 몫으로 남긴다)
        if (!isSameInvitee(user, bm.invite_email, bm.user_id)) {
          await t.rollback();
          throw new InviteError('already_member', 409);
        }
        await bm.destroy({ transaction: t });
        // 이 사람에게 남은 고객 자국 → 멤버(2026-10-16 — services/clientToMember 한 곳)
        const conv = await require('./clientToMember').promoteClientToMember({ businessId: dup.business_id, userId: user.id, transaction: t });
        await t.commit();
        require('./clientToMember').afterPromote(conv, { businessId: dup.business_id, userId: user.id, actorUserId: user.id, io });
        await landOn(user, dup.business_id);
        broadcast(io, dup.business_id, 'member:updated', { id: dup.id });
        return { type: 'workspace_member', business_id: dup.business_id, redirect: P.landing(await P.settle(handed, user.id)) || REDIRECT.workspace_member, already: false };
      }
      // 플랜 쿼터 재확인 — 지금 수락하는 이 행(bm)은 이미 만들어진 자리라 세지 않는다(excludeMemberId)
      const planEngine = require('./plan');
      const planCan = await planEngine.can(bm.business_id, 'add_member', { excludeMemberId: bm.id });
      if (!planCan.ok) {
        await t.rollback();
        throw new InviteError('quota', 422, planEngine.buildQuotaError(planCan, bm.business_id));
      }
      // 초대 때 정한 권한을 지금 적용한다(invited_role — 수락 전에는 member 로 둔다)
      const acceptedRole = bm.invited_role === 'admin' ? 'admin' : (bm.role === 'admin' ? 'admin' : 'member');
      await bm.update({ user_id: user.id, joined_at: new Date(), role: acceptedRole }, { transaction: t });
      await require('./navPrefs').seedStarterNav(bm, { transaction: t });
      // 같은 계정이 이 워크스페이스 고객이었으면 고객 자국을 멤버로 바꾼다(2026-10-16 — Irene «그대로 고객이야»)
      const conv = await require('./clientToMember').promoteClientToMember({ businessId: bm.business_id, userId: user.id, transaction: t });
      await t.commit();
      require('./clientToMember').afterPromote(conv, { businessId: bm.business_id, userId: user.id, actorUserId: user.id, io });
      await landOn(user, bm.business_id);
      broadcast(io, bm.business_id, 'member:updated', { id: bm.id });
      notifyInviterOnAccept(bm.invited_by, null, 'workspace_member', user.id, bm.business_id).catch((e) => console.warn('[notify invite workspace_member]', e.message));
      audit(opts, user, { action: 'invite.accept', targetType: 'workspace_member', targetId: bm.id, businessId: bm.business_id, newValue: { type: 'workspace_member', role: bm.role } });
      return { type: 'workspace_member', business_id: bm.business_id, redirect: P.landing(await P.settle(handed, user.id)) || REDIRECT.workspace_member, already: false };
    }

    await t.rollback();
    throw new InviteError('unsupported_invite_type', 400);
  } catch (err) {
    if (!t.finished) await t.rollback().catch(() => {});
    throw err;
  }
}

// 초대한 사람에게 알림 (routes/invites.js 에서 옮겼다 — 동작 무변경)
async function notifyInviterOnAccept(inviterUserId, projectId, kind, accepterUserId, businessIdHint, clientId = null) {
  if (!inviterUserId) return;
  if (inviterUserId === accepterUserId) return;
  const { notify } = require('../routes/notifications');
  const accepter = await User.findByPk(accepterUserId, { attributes: ['name', 'email'] });
  let businessId = businessIdHint;
  let projectName = null;
  if (projectId && !businessId) {
    const proj = await Project.findByPk(projectId, { attributes: ['business_id', 'name'] });
    businessId = proj?.business_id;
    projectName = proj?.name;
  }
  let wsName = null;
  if (businessId) {
    const biz = await Business.findByPk(businessId, { attributes: ['name', 'brand_name'] });
    wsName = biz?.brand_name || biz?.name || null;
  }
  const who = accepter?.name || accepter?.email;
  const titleMap = {
    workspace_member: tr('초대한 멤버가 가입했습니다', 'The member you invited has joined'),
    workspace_client: tr('초대한 고객이 가입했습니다', 'The client you invited has joined'),
    project_client: tr('프로젝트 고객이 초대를 수락했습니다', 'A project client accepted your invitation'),
  };
  // 고객 관리는 Q sale 하나다(2026-10-16 — 설정 > 고객 화면을 합쳤다). 멤버 초대 수락은 멤버 화면으로.
  const link = projectId ? `/projects/p/${projectId}`
    // 그 사람이 바로 열리게(2026-12-14 알림 링크 점검) — 멤버 화면 ?member=<user_id> · 고객은 Q sale 고객 상세
    : (kind === 'workspace_member' ? `/business/members?member=${accepterUserId}` : (clientId ? `/sale/${clientId}` : '/sale?tab=clients'));
  // 프로젝트 고객이 아무 고객 채팅방에도 안 들어갔으면 «채팅방 미정» — 고객 추가·수락은 방을 만들지 않는다
  //   (docs/CUSTOMER_ROOM_CREATION_DESIGN.md §7). 프로젝트 상세 고객 줄 [채팅방 정하기] 로 정한다.
  let noRoom = false;
  if (kind === 'project_client' && projectId) {
    try {
      const { Conversation, ConversationParticipant } = require('../models');
      const rooms = await Conversation.findAll({ where: { project_id: projectId, channel_type: 'customer', archived_at: null }, attributes: ['id'] });
      const inAny = rooms.length
        ? await ConversationParticipant.count({ where: { conversation_id: rooms.map((r) => r.id), user_id: accepterUserId } })
        : 0;
      if (!inAny) noRoom = true;
    } catch { /* 표시 한 줄일 뿐 — 알림은 그대로 */ }
  }
  await notify({
    userId: inviterUserId, businessId, eventKind: 'invite',
    title: titleMap[kind] || tr('초대 수락', 'Invitation accepted'),
    body: tr(`${who || '초대받은 사용자'}${projectName ? ` · ${projectName}` : ''}${noRoom ? ' · 채팅방 미정' : ''}`, `${who || 'The invited person'}${projectName ? ` · ${projectName}` : ''}${noRoom ? ' · no chat room yet' : ''}`),
    link, ctaLabel: tr('확인하기', 'View'), workspaceName: wsName,
  });
}

module.exports = { resolveInviteToken, acceptInvite, InviteError, notifyInviterOnAccept, inviteeAccountOf, inviteClientSeatOk, inviteeRoleOf };
