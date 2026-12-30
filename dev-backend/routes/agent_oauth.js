// AI 에이전트 연동(#439) — 동의 화면 · 연결 목록/해제 (메인 백엔드 :3003, 로그인 세션).
//
//   흐름: 외부 AI(ChatGPT 등) → /agent/authorize(MCP 프로세스) → 302 /connect/agent?request=<id>
//         → 이 화면이 GET request 로 «어느 앱이 무엇을» 보여주고 → 사람이 워크스페이스·권한을 골라 POST consent
//         → 코드 발급 → 브라우저가 외부 AI 의 redirect_uri 로 간다.
//   «누가 연결할 수 있나» 는 services/agent_oauth/grants.canConnect 한 곳 — MCP 프로세스도 매 호출 같은 함수를 쓴다.
//   설계 docs/AI_AGENT_INTEGRATION_DESIGN.md §4.2.
const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/auth');
const stepUp = require('../services/stepUp');
const { successResponse, errorResponse, parsePagination, paginatedResponse } = require('../middleware/errorHandler');
const { perUserLimiter } = require('../middleware/costGuard');
const cfg = require('../services/agent_oauth/config');
const grants = require('../services/agent_oauth/grants');
const perms = require('../services/agent_oauth/permissions');
const store = require('../services/ephemeralStore');

const consentLimit = perUserLimiter('agent-consent', { windowMs: 10 * 60 * 1000, max: 20 });
// 권한 바꾸기는 몫을 따로 — 같이 쓰면 권한을 몇 번 바꾼 뒤 재연결(동의)이 429 로 막힌다(Fable 비차단 4)
const permLimit = perUserLimiter('agent-perm', { windowMs: 10 * 60 * 1000, max: 60 });

function redirectWith(uri, params) {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) u.searchParams.set(k, v);
  return u.toString();
}

/**
 * 워크스페이스마다 «메일 읽기 허용» 체크박스의 재료 — 스위치(workspaceMailAllowed) + 보이는 계정(accessibleAccountIds 와 같은 집합).
 *   설계 docs/AI_AGENT_M3_DESIGN.md §3.1: 어디로 가는지 모르면 확인할 수 없다 → 계정 주소와 공용/개인을 동의 화면이 그린다.
 */
async function withMailInfo(userId, workspaces) {
  if (!workspaces.length) return workspaces;
  const { Business } = require('../models');
  const bizRows = await Business.findAll({ where: { id: workspaces.map((w) => w.business_id) }, attributes: ['id', 'permissions'] });
  const permOf = new Map(bizRows.map((b) => [b.id, b.permissions]));
  return Promise.all(workspaces.map(async (w) => ({
    ...w,
    mail: {
      enabled: grants.workspaceMailAllowed(permOf.get(w.business_id)),
      accounts: await grants.mailAccountsFor(userId, w.business_id),
    },
  })));
}

// GET /api/agent/oauth/request/:id — 동의 화면 데이터
router.get('/oauth/request/:id', authenticateToken, async (req, res, next) => {
  try {
    if (!cfg.enabled()) return errorResponse(res, 'agent_disabled', 404);
    const row = await store.get('agent_authreq', String(req.params.id));
    if (!row) return errorResponse(res, 'request_expired', 404);
    const p = row.payload || {};
    const prov = cfg.providerForRedirect(p.redirect_uri);
    const wanted = Array.isArray(p.scopes) && p.scopes.length ? p.scopes : cfg.ALL_SCOPES;
    return successResponse(res, {
      client_name: p.client_name || null,
      provider: prov ? prov.id : null,
      provider_label: prov ? prov.label : null,
      redirect_host: (() => { try { return new URL(p.redirect_uri).host; } catch { return null; } })(),
      // 쓰기를 요청했는가 — 묶음 선택지의 기본값
      wants_write: wanted.some((s) => cfg.WRITE_SCOPES.includes(s)),
      workspaces: await (async () => {
        const ws = await withMailInfo(req.user.id, await grants.connectableWorkspaces(req.user.id));
        // 재연결 때 이전 선택 미리 채우기(2026-12-14 Fable FIX ⑥) — 같은 사람 × 같은 앱 × 그 워크스페이스의 직전 연결. 없으면 null(기본 꺼짐).
        const prev = await perms.previousOptIns(req.user.id, prov ? prov.id : null, ws.map((w) => w.business_id));
        return ws.map((w) => ({ ...w, previous: prev.get(Number(w.business_id)) || null }));
      })(),
    });
  } catch (err) { next(err); }
});

// POST /api/agent/oauth/consent  { request_id, business_id, access:'read'|'write', approve }
router.post('/oauth/consent', authenticateToken, consentLimit, async (req, res, next) => { // audit-exempt: 감사는 grants.auditGrantPerWorkspace 가 쓴다(agent_grant.create — 연결이 닿는 워크스페이스마다 한 줄)
  try {
    if (!cfg.enabled() || !cfg.tokenSecret()) return errorResponse(res, 'agent_disabled', 404);
    const { request_id, business_id, access, approve, mail, mail_drafts, chat_customer, mail_send, mail_new_send, extra_business_ids, cue_agent } = req.body || {};
    const row = await store.get('agent_authreq', String(request_id || ''));
    if (!row) return errorResponse(res, 'request_expired', 404);
    const p = row.payload || {};
    // 서버 열쇠 클라이언트는 동의 흐름에 쓰지 않는다(redirect 가 없어 오지 않지만 명시로 닫는다 — Fable FIX-11)
    if (p.client_id === require('../services/agent_oauth/service').SERVICE_CLIENT_ID) return errorResponse(res, 'request_expired', 404);
    // 허용일 때만 본인 확인 — 요청을 쓰기 **전에**(확인 뒤 같은 요청을 다시 보내야 한다)
    if (approve && !(await stepUp.guard(req, res, 'ai_key'))) return undefined;
    // 요청은 한 번만 쓴다 — 동의·거절 어느 쪽이든 끝나면 지운다(같은 요청으로 코드를 두 번 받지 못하게).
    if ((await store.consume('agent_authreq', String(request_id))) !== 1) return errorResponse(res, 'request_expired', 404);

    if (!approve) {
      return successResponse(res, { redirect: redirectWith(p.redirect_uri, { error: 'access_denied', state: p.state }) });
    }
    const bizId = Number(business_id);
    const can = await grants.canConnect(req.user.id, bizId);
    if (!can.ok) return errorResponse(res, can.code, 403);
    // 함께 허용할 다른 워크스페이스(docs/AI_AGENT_MULTI_WORKSPACE_DESIGN.md · Fable 7) — 정수 배열 · 중복·기본 제거 ·
    //   하나라도 연결 불가면 403(조용히 빼지 않는다 — 사람이 고른 대로 연결되거나, 안 되거나). 같은 읽기/쓰기 묶음 · 메일 없음.
    let extraIds = [];
    if (extra_business_ids !== undefined && extra_business_ids !== null) {
      if (!Array.isArray(extra_business_ids) || extra_business_ids.some((x) => !Number.isInteger(x) || x <= 0)) return errorResponse(res, 'invalid_extra_business_ids', 400);
      extraIds = [...new Set(extra_business_ids)].filter((x) => x !== bizId);
      const connectable = await grants.connectableWorkspaces(req.user.id);
      if (extraIds.length > connectable.length) return errorResponse(res, 'invalid_extra_business_ids', 400);
      for (const id of extraIds) {
        const c = await grants.canConnect(req.user.id, id);
        if (!c.ok) return errorResponse(res, c.code, 403);
      }
    }
    // Cue 에이전트 전용 연결(docs/cue-agent/CUE_AGENT_DESIGN.md §3-1) — 평소 AI 연결과 따로 만든다.
    //   받을 수 있는 연결: 이 PC 의 공식 Claude Code(provider local · loopback)만 · 켜진 워크스페이스 1곳(함께 허용 없음).
    //   권한: 읽기 묶음 + (고르면) 메일 읽기 + cue_agent:write. 평소 쓰기 묶음은 주지 않는다 — 쓰기는 일감 묶기 + 사람 승인 문을 지난다.
    //   꺼진 워크스페이스·다른 앱이면 «없는 칸» 과 같은 400(켜진 곳 밖에 기능이 있다는 것을 알리지 않는다).
    if (cue_agent === true) {
      const provC = cfg.providerForRedirect(p.redirect_uri);
      const flagOn = require('../services/cueAgentFlag').isOn(bizId);
      if (!flagOn || !provC || provC.id !== 'local' || extraIds.length) return errorResponse(res, 'invalid_input', 400);
      const vC = await perms.validateOptIns({ userId: req.user.id, businessId: bizId, hasWrite: false, mail: mail === true });
      if (!vC.ok) return errorResponse(res, vC.code, vC.status);
      const { AgentGrant: AG } = require('../models');
      const cueScopes = [...cfg.READ_SCOPES, ...(vC.optIn.mail ? ['mail:read'] : []), 'cue_agent:write'];
      const g = await AG.create({ user_id: req.user.id, business_id: bizId, client_id: p.client_id, provider: 'local', scopes: cueScopes, extra_business_ids: null });
      const codeC = grants.randomToken();
      await store.set('agent_code', grants.sha256(codeC), {
        grant_id: g.id, client_id: p.client_id, code_challenge: p.code_challenge, redirect_uri: p.redirect_uri, resource: p.resource || null,
      }, cfg.CODE_TTL_MS);
      grants.auditGrantPerWorkspace(req, g, 'agent_grant.create', { provider: 'local', client_id: p.client_id, client_name: p.client_name || null, scopes: cueScopes, cue_agent: true });
      return successResponse(res, { redirect: redirectWith(p.redirect_uri, { code: codeC, state: p.state }) });
    }
    // 별도 동의(메일·초안·보내기·고객 대화방) — 검증기 한 벌(services/agent_oauth/permissions.validateOptIns).
    //   프로필 «연결된 AI 앱» 의 권한 바꾸기(PATCH /grants/:id/permissions)도 같은 함수를 지난다(2026-12-14 Fable FIX ③).
    const { AgentGrant } = require('../models');
    const v = await perms.validateOptIns({
      userId: req.user.id, businessId: bizId, hasWrite: access === 'write',
      mail: mail === true, mail_drafts: mail_drafts === true, mail_send: mail_send === true, mail_new_send: mail_new_send === true, chat_customer: chat_customer === true,
    });
    if (!v.ok) return errorResponse(res, v.code, v.status);
    const scopes = grants.grantedScopes(p.scopes, access === 'write' ? 'write' : 'read', v.optIn);
    if (!scopes.length) return errorResponse(res, 'no_scopes', 400);

    const prov = cfg.providerForRedirect(p.redirect_uri);
    const grant = await AgentGrant.create({
      user_id: req.user.id, business_id: bizId, client_id: p.client_id,
      provider: prov ? prov.id : null, scopes, extra_business_ids: extraIds.length ? extraIds : null,
    });
    const code = grants.randomToken();
    await store.set('agent_code', grants.sha256(code), {
      grant_id: grant.id, client_id: p.client_id, code_challenge: p.code_challenge,
      redirect_uri: p.redirect_uri, resource: p.resource || null,
    }, cfg.CODE_TTL_MS);
    // 연결이 닿는 워크스페이스마다 감사 한 줄 — 함께 허용한 워크스페이스의 관리자도 자기 감사에서 본다(Fable 5)
    grants.auditGrantPerWorkspace(req, grant, 'agent_grant.create', { provider: grant.provider, client_id: p.client_id, client_name: p.client_name || null, scopes });
    return successResponse(res, { redirect: redirectWith(p.redirect_uri, { code, state: p.state }) });
  } catch (err) { next(err); }
});

// GET /api/agent/grants?business_id= — 내가 이 워크스페이스에 닿게 연결한 AI 앱(기본이든 함께 허용이든, 살아 있는 것만)
router.get('/grants', authenticateToken, async (req, res, next) => {
  try {
    const bizId = Number(req.query.business_id);
    if (!bizId) return errorResponse(res, 'business_id required', 400);
    const { AgentGrant, AgentClient } = require('../models');
    const { limit, page, offset } = parsePagination(req, { defaultLimit: 50, maxLimit: 200 });
    const { rows, count } = await AgentGrant.findAndCountAll({
      where: { ...grants.grantsTouchingWorkspaceWhere(req.user.id, bizId), revoked_at: null },
      order: [['created_at', 'DESC']], limit, offset,
    });
    const clients = await AgentClient.findAll({ where: { client_id: rows.map((r) => r.client_id) }, attributes: ['client_id', 'client_name'] });
    const nameOf = new Map(clients.map((c) => [c.client_id, c.client_name]));
    const allWs = [...new Set(rows.flatMap((g) => grants.workspaceIdsOf(g)))];
    const { Business } = require('../models');
    const wsName = new Map((allWs.length ? await Business.findAll({ where: { id: allWs }, attributes: ['id', 'name', 'brand_name'] }) : []).map((b) => [b.id, b.brand_name || b.name]));
    // 권한 바꾸기 칸의 재료 — 별도 동의는 기본 워크스페이스에서만 유효하므로 그곳의 메일 스위치·보이는 계정(동의 화면과 같은 withMailInfo)
    const defIds = [...new Set(rows.map((g) => Number(g.business_id)))];
    const mailOf = new Map((await withMailInfo(req.user.id, defIds.map((id) => ({ business_id: id })))).map((w) => [w.business_id, w.mail]));
    return paginatedResponse(res, rows.map((g) => ({
      id: g.id, provider: g.provider, client_name: nameOf.get(g.client_id) || null,
      access: (g.scopes || []).some((s) => cfg.WRITE_SCOPES.includes(s)) ? 'write' : 'read',
      // 「메일 포함」 칩 — 어느 연결이 메일을 보는지 사람이 알아야 끊을 수 있다(설계 §3.1)
      mail: (g.scopes || []).includes('mail:read'),
      // 고객에게 나가는 두 권한 — 어느 연결이 할 수 있는지 사람이 보고 끊을 수 있게(설계 §5)
      mail_send: (g.scopes || []).includes('mail:send'),
      mail_new_send: (g.scopes || []).includes('mail_new:send'),
      mail_drafts: (g.scopes || []).includes('mail_drafts:write'),
      chat_write: (g.scopes || []).includes('chat:write'),
      // 이 연결의 기본 워크스페이스 메일 — 켤 수 있는지(스위치)·켜면 보이는 계정(동의 화면과 같은 목록)
      default_mail: mailOf.get(Number(g.business_id)) || { enabled: false, accounts: [] },
      chat_customer: (g.scopes || []).includes('chat_customer:write'),
      // Cue 에이전트 연결 표시(4단계 F12) — 서버가 켜졌을 때·그 연결일 때만 키가 생긴다(꺼지면 응답 그대로)
      ...(process.env.CUE_AGENT_ENABLED === '1' && (g.scopes || []).includes('cue_agent:write') ? { cue_agent: true } : {}),
      // ★ underscored 모델 — 속성 이름은 createdAt(g.created_at 은 undefined 라 «연결:» 날짜가 빈칸이었다)
      connected: !!g.activated_at, created_at: g.createdAt, last_used_at: g.last_used_at,
      // 이 연결이 닿는 워크스페이스 — 해제하면 전부가 끊긴다(화면이 확인창에 적는다)
      workspaces: grants.workspaceIdsOf(g).map((id) => ({ business_id: id, name: wsName.get(id) || null, is_default: id === Number(g.business_id) })),
      is_default_here: Number(g.business_id) === bizId,
      // 그 묶음에 나중에 생긴 기능이 빠진 연결 — 다시 연결하면 붙는다(2026-10-06 재연결 반복 신고)
      //   new_scopes — 다시 연결하면 생기는 것(화면이 aiApps.ability.<scope> 로 이름을 적는다). 판정은 grants.missingBundleScopes 한 곳.
      ...(() => {
        const missing = grants.missingBundleScopes(g.scopes);
        return { outdated: missing.length > 0, new_scopes: missing };
      })(),
    })), count, { limit, page, offset });
  } catch (err) { next(err); }
});

// PATCH /api/agent/grants/:id/permissions — 이미 있는 연결의 별도 동의 켜기·끄기 / 나중에 생긴 기능 켜기 (2026-12-14)
//   Irene «메일 읽기 권한 못 받아 매번 실패 — 해결해. 클로드·챗지피티도» · Fable 설계 FIX(permissions.js 머리말).
//   본문 { mail?, mail_drafts?, mail_send?, chat_customer? } 또는 { add_new_abilities: true } — scope 목록은 받지 않는다(서버가 계산).
//   다시 연결하지 않아도 다음 호출부터 적용된다(매 호출 행을 읽는다).
router.patch('/grants/:id/permissions', authenticateToken, permLimit, async (req, res, next) => { // audit-exempt: 감사는 permissions.updateGrantPermissions 가 쓴다(agent_grant.update — 연결이 닿는 워크스페이스마다)
  try {
    if (!cfg.enabled()) return errorResponse(res, 'agent_disabled', 404);
    // 넓힐 때만 — 끄는 것은 묻지 않는다
    const widen = req.body && (req.body.add_new_abilities === true || Object.values(req.body).some((v) => v === true));
    if (widen && !(await stepUp.guard(req, res, 'ai_key'))) return undefined;
    const r = await perms.updateGrantPermissions(req, req.params.id, req.body);
    if (!r.ok) return errorResponse(res, r.code, r.status);
    const sc = r.after;
    return successResponse(res, {
      id: r.grant.id,
      ...perms.optInsOf(sc),
      access: sc.some((s) => cfg.WRITE_SCOPES.includes(s)) ? 'write' : 'read',
      new_scopes: grants.missingBundleScopes(sc),
      changed: !(r.before.length === sc.length && r.before.every((s) => sc.includes(s))),
    });
  } catch (err) { next(err); }
});

// DELETE /api/agent/grants/:id — 내 연결 해제
router.delete('/grants/:id', authenticateToken, async (req, res, next) => { // audit-exempt: 감사는 grants.revokeGrant 가 쓴다(agent_grant.revoke) — 해제 경로 셋(사용자·클라이언트·재사용 감지)이 같은 함수를 지난다
  try {
    const { AgentGrant } = require('../models');
    const g = await AgentGrant.findOne({ where: { id: Number(req.params.id), user_id: req.user.id } });
    if (!g) return errorResponse(res, 'not_found', 404);
    await grants.revokeGrant(g, 'user');
    return successResponse(res, { id: g.id, revoked: true });
  } catch (err) { next(err); }
});

module.exports = router;
