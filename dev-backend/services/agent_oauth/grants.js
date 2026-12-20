// AI 에이전트 연동(#439) — 연결(grant)·토큰의 **한 곳**.
//
//   동의 API(:3003, routes/agent_oauth.js)와 MCP 서버(:3005, mcp/server.js)가 같은 함수를 쓴다.
//   두 프로세스가 각자 «누가 연결할 수 있나» 를 판정하면 갈라진다.
//
//   신원·범위는 **토큰에서만** 나온다. 모델이 보낸 user_id·business_id 는 어디에서도 읽지 않는다(설계 §5).
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const cfg = require('./config');

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const randomToken = () => crypto.randomBytes(32).toString('base64url');

/**
 * 이 사람이 이 워크스페이스로 AI 앱을 연결할 수 있는가 — 동의할 때와 **매 호출** 같은 판정.
 *   멤버 이상(owner·admin·member)만. 고객·AI 멤버·정지 계정·탈퇴 멤버는 안 된다(설계 §5.6·5.7).
 *   멤버십이 끊기면 grant 를 지우지 않아도 다음 호출에서 닫힌다.
 */
async function canConnect(userId, businessId) {
  const { User, BusinessMember, Business } = require('../../models');
  const u = await User.findByPk(userId, { attributes: ['id', 'is_ai', 'status', 'platform_role'] });
  if (!u || u.is_ai) return { ok: false, code: 'user_not_allowed' };
  if (u.status && !['active'].includes(u.status)) return { ok: false, code: 'user_not_active' };
  const biz = await Business.findByPk(businessId, { attributes: ['id', 'deleted_at'] });
  if (!biz || biz.deleted_at) return { ok: false, code: 'workspace_not_found' };
  const bm = await BusinessMember.findOne({ where: { user_id: userId, business_id: businessId, removed_at: null }, attributes: ['role'] });
  if (!bm || !['owner', 'admin', 'member'].includes(bm.role)) return { ok: false, code: 'members_only' };
  return { ok: true, role: bm.role, platformRole: u.platform_role || null };
}

/** 동의 화면이 보여주는 «연결할 수 있는 워크스페이스» — canConnect 와 같은 조건. */
async function connectableWorkspaces(userId) {
  const { BusinessMember, Business } = require('../../models');
  const rows = await BusinessMember.findAll({
    where: { user_id: userId, removed_at: null, role: ['owner', 'admin', 'member'] },
    include: [{ model: Business, attributes: ['id', 'name', 'brand_name', 'deleted_at'] }],
  });
  return rows
    .filter((r) => r.Business && !r.Business.deleted_at)
    .map((r) => ({ business_id: r.business_id, name: r.Business.brand_name || r.Business.name, role: r.role }));
}

/**
 * 여러 워크스페이스(2026-10-15, docs/AI_AGENT_MULTI_WORKSPACE_DESIGN.md · Fable 설계 판정) ──────────────
 *   grant.business_id = 기본 워크스페이스(토큰 bid·형제 정리·감사 키) · extra_business_ids = 함께 허용한 것.
 *   NULL = 옛 연결 = 기본 하나만. 기본 워크스페이스를 떠나면 연결 전체가 닫힌다(principalFromAccess — 의도, 설계 §1-1).
 */
function extraIdsOf(grant) {
  const raw = grant && Array.isArray(grant.extra_business_ids) ? grant.extra_business_ids : [];
  const def = Number(grant && grant.business_id);
  return [...new Set(raw.map(Number).filter((x) => Number.isInteger(x) && x > 0 && x !== def))];
}
/** 이 연결이 닿는 워크스페이스 전부 — 기본이 맨 앞. */
function workspaceIdsOf(grant) { return [Number(grant.business_id), ...extraIdsOf(grant)]; }

/** «이 워크스페이스에 닿는 연결» 술어 한 벌 — 연결 목록(GET /api/agent/grants)·온보딩이 같이 쓴다(Fable 6). */
function grantsTouchingWorkspaceWhere(userId, businessId) {
  const { Op, literal } = require('sequelize');
  const bid = Number(businessId);
  if (!Number.isInteger(bid) || bid <= 0) return { id: -1 };
  return {
    user_id: userId,
    [Op.or]: [
      { business_id: bid },
      literal(`JSON_CONTAINS(\`AgentGrant\`.\`extra_business_ids\`, '${bid}')`),
    ],
  };
}

async function workspaceNames(ids) {
  if (!ids.length) return new Map();
  const { Business } = require('../../models');
  const rows = await Business.findAll({ where: { id: ids }, attributes: ['id', 'name', 'brand_name'] });
  return new Map(rows.map((b) => [b.id, b.brand_name || b.name]));
}

/** 외부 앱에 보일 워크스페이스 표기 — 응답 봉투의 `workspace`. */
async function workspaceLabel(businessId) {
  const names = await workspaceNames([Number(businessId)]);
  return { workspace_id: Number(businessId), name: names.get(Number(businessId)) || null };
}

/**
 * 이 연결이 허용한 워크스페이스 목록(list_workspaces) — 연결 밖 워크스페이스는 이름도 내지 않는다.
 *   available = 지금 canConnect 가 통과하는가(내보내짐·정지·삭제면 false + 이유).
 */
async function allowedWorkspaces(p) {
  const { AgentGrant } = require('../../models');
  const grant = p.grantId ? await AgentGrant.findByPk(p.grantId, { attributes: ['id', 'business_id', 'extra_business_ids'] }) : null;
  const def = Number(p.defaultBusinessId || p.businessId);
  const ids = grant ? workspaceIdsOf(grant) : [def];
  const names = await workspaceNames(ids);
  const grantScopes = p.grantScopes || p.scopes || [];
  const out = [];
  for (const id of ids) {
    const can = await canConnect(p.userId, id);
    out.push({
      workspace_id: id, name: names.get(id) || null, is_default: id === def,
      role: can.ok ? can.role : null, available: !!can.ok, unavailable_reason: can.ok ? null : can.code,
      mail: id === def && grantScopes.includes('mail:read'),
    });
  }
  return out;
}

/**
 * 호출 하나의 대상 워크스페이스를 정한다 — execute.runTool 이 scope 판정 **앞에서** 한 번 부른다.
 *   ★ 원본 principal 을 바꾸지 않고 **새 객체**를 돌려준다 — buildAgentServer 는 요청당 principal 하나를 모든 도구가 공유한다
 *     (JSON-RPC batch 로 둘째 호출에 첫 호출의 치환이 남으면 안 된다, Fable 2).
 *   생략·기본과 같음 → 기본. 허용 목록 밖 → workspace_not_allowed. 목록 안인데 지금 접근 불가 → workspace_unavailable:<code>.
 *   **다른 워크스페이스로 대체하지 않는다.** 메일(opt-in)은 기본 워크스페이스에만 — 다른 곳에선 scopes 에서 뺀다.
 * @returns {Promise<{ ok:true, principal } | { ok:false, code, requested, allowed }>}
 */
async function resolveWorkspace(p, workspaceId) {
  const def = Number(p.businessId);
  const base = { ...p, defaultBusinessId: def, grantScopes: p.scopes || [] };
  if (workspaceId === undefined || workspaceId === null || Number(workspaceId) === def) return { ok: true, principal: base };
  const want = Number(workspaceId);
  const { AgentGrant } = require('../../models');
  const grant = await AgentGrant.findByPk(p.grantId, { attributes: ['id', 'business_id', 'extra_business_ids'] });
  const ids = grant ? workspaceIdsOf(grant) : [def];
  const allowedList = async () => {
    const names = await workspaceNames(ids);
    return ids.map((id) => ({ workspace_id: id, name: names.get(id) || null, is_default: id === def }));
  };
  if (!ids.includes(want)) return { ok: false, code: 'workspace_not_allowed', requested: want, allowed: await allowedList() };
  const can = await canConnect(p.userId, want);
  if (!can.ok) return { ok: false, code: `workspace_unavailable:${can.code}`, requested: want, allowed: await allowedList() };
  return {
    ok: true,
    principal: {
      ...base, businessId: want, role: can.role, platformRole: can.platformRole,
      scopes: (p.scopes || []).filter((x) => !cfg.OPT_IN_SCOPES.includes(x)),
    },
  };
}

/**
 * 메일 scope 가 «없는» 이유가 «기본 워크스페이스에서만 허용» 인가 — scope 거절 안내·출처 메일·search_all 메일 그룹이 같은 술어(Fable 3).
 *   이 경우 «다시 연결해서 메일 허용» 은 거짓 안내다(다시 연결해도 기본에만 붙는다).
 */
function mailDeniedReason(p, scope = 'mail:read') {
  if (!cfg.OPT_IN_SCOPES.includes(scope)) return null;
  if (!p || !p.defaultBusinessId || Number(p.businessId) === Number(p.defaultBusinessId)) return null;
  return (p.grantScopes || []).includes(scope) ? 'mail_default_workspace_only' : null;
}

/**
 * 부여할 scope — ①요청 scope ∩ 묶음(읽기만/읽기+쓰기)(요청이 없으면 묶음 전체) ②별도 동의(opt-in)는
 *   **요청과 무관하게 체크박스가 켜졌을 때만** 더한다(설계 docs/AI_AGENT_M3_DESIGN.md §3.1).
 *   클라이언트가 mail:read 를 요청해도 사람이 체크하지 않으면 붙지 않고, 요청하지 않았어도 체크하면 붙는다.
 * @param {string[]} requested
 * @param {'read'|'write'} access
 * @param {{ mail?: boolean, mail_drafts?: boolean, chat_customer?: boolean, mail_send?: boolean, mail_new_send?: boolean }} [optIn]
 */
function grantedScopes(_requested, access, optIn = {}) {
  // ★ 2026-10-06 — 요청 scope 로 **좁히지 않는다.** 동의 화면은 scope 목록을 보여 주지 않고 «읽기만 / 읽기+쓰기»
  //   묶음만 고르게 한다 — 사람이 고른 것은 묶음이다. 그런데 ChatGPT 는 처음 등록할 때 받아 둔 scope 목록을
  //   계속 요청해서, 그 뒤에 생긴 docs:write·files:write 가 **다시 연결해도 영영 안 붙었다**(운영 grant 4 실측).
  //   도구는 "다시 연결하세요" 라고 하고, 다시 연결해도 같은 목록이라 끝없이 재연결을 시켰다.
  //   별도 동의(mail:*) 는 지금처럼 체크박스로만 붙는다.
  const bundle = access === 'write' ? cfg.BUNDLE_SCOPES : cfg.READ_SCOPES;
  const out = [...new Set(bundle)];
  if (optIn.mail === true) {
    out.push('mail:read');
    if (optIn.mail_drafts === true) {
      out.push('mail_drafts:write');
      // 답장 보내기 — 답장 초안을 허용했을 때만(보내는 것은 «저장된 그 초안» 이다, 설계 §5-B)
      if (optIn.mail_send === true && access === 'write') {
        out.push('mail:send');   // 읽기만 연결엔 보내기 없음
        // 새 메일 보내기 — 답장 보내기를 켰을 때만(2026-12-19 · docs/AGENT_MAIL_NEW_SEND_DESIGN.md B4)
        if (optIn.mail_new_send === true) out.push('mail_new:send');
      }
    }
  }
  // 고객 대화방 글 — 읽기+쓰기 묶음(chat:write)일 때만(설계 §5-A)
  if (optIn.chat_customer === true && out.includes('chat:write')) out.push('chat_customer:write');
  return out;
}

/**
 * 이 연결이 고른 묶음에서 **나중에 생겨 빠진** scope — 다시 연결하면 붙는다(grantedScopes 가 묶음 전체를 준다).
 *   읽기만 고른 연결에 쓰기를 권하지 않는다(자기 묶음 안에서만 센다). 프로필 «연결된 AI 앱»·get_context·권한 거절이 같은 함수.
 */
function missingBundleScopes(scopes) {
  const sc = scopes || [];
  const bundle = sc.some((x) => cfg.WRITE_SCOPES.includes(x)) ? cfg.BUNDLE_SCOPES : cfg.READ_SCOPES;
  return bundle.filter((x) => !sc.includes(x));
}

// 그 앱에서 다시 연결하는 길 — AI 가 사용자에게 옮겨 말한다. 메뉴 이름은 그쪽이 자주 바꾸므로 «찾아 들어가는 곳» 수준으로만 적는다
//   (화면 쪽 같은 안내: dev-frontend ConnectedAiAppsSection OPEN_URLS · 도움말 connect-chatgpt-claude).
const RECONNECT_STEPS = {
  openai: 'In ChatGPT, open Settings → Apps (Connectors), open PlanQ, disconnect it, then connect it again. On the PlanQ screen choose "read + add and edit" and Allow.',
  anthropic: 'In Claude, open Settings → Connectors, open PlanQ, disconnect it, then connect it again. On the PlanQ screen choose "read + add and edit" and Allow.',
};
const RECONNECT_GENERIC = 'In this AI app\'s connector/app settings, disconnect PlanQ and connect it again. On the PlanQ screen choose "read + add and edit" and Allow.';

/**
 * 낡은 연결 안내 한 벌 — 빠진 것이 없으면 null.
 *   { new_abilities:[문장], missing_scopes, how_to_reconnect, reconnect_page }
 */
function reconnectAdvice(p) {
  const missing = missingBundleScopes(p && p.scopes);
  if (!missing.length) return null;
  return {
    new_abilities: missing.map((s) => (cfg.SCOPE_ABILITIES[s] && cfg.SCOPE_ABILITIES[s].en) || s),
    missing_scopes: missing,
    // 2026-12-14 — 다시 연결하지 않아도 PlanQ 프로필에서 «새 기능 켜기» 로 붙는다(Fable FIX ①⑤). 필드 이름은 그대로(MCP 안내문이 참조).
    how_to_reconnect: `No reconnect needed: in PlanQ open ${cfg.APP_URL}/profile/integrations?focus=ai (Profile → Connected AI apps), find this connection and press "Turn on new abilities". It works from the next request. (Reconnecting also works: ${RECONNECT_STEPS[p && p.provider] || RECONNECT_GENERIC})`,
    // PlanQ 쪽에서 연결을 보고 끊는 곳(프로필 > 연결된 AI 앱)
    reconnect_page: `${cfg.APP_URL}/profile/integrations?focus=ai`,
  };
}

/**
 * 이 워크스페이스에서 AI 앱이 메일을 읽어도 되는가 — 동의 화면(체크박스 활성)과 **매 호출**(메일 도구 첫 줄)이 같은 함수.
 *   저장 자리는 businesses.permissions.ai_agent.mail(새 컬럼 0). 값이 없으면 기본 true(설계 §12-①).
 */
function workspaceMailAllowed(permissions) {
  const p = permissions && typeof permissions === 'object' ? permissions : {};
  const a = p.ai_agent && typeof p.ai_agent === 'object' ? p.ai_agent : {};
  return a.mail !== false;
}

/** 동의 화면이 보여 줄 «보이는 계정» — accessibleAccountIds 와 같은 집합(공용 + 내 개인). 연결 정보·오류 원문은 싣지 않는다. */
async function mailAccountsFor(userId, businessId) {
  const { accessibleAccountIds } = require('../mailIdentity');
  const ids = await accessibleAccountIds(businessId, userId);
  if (!ids.length) return [];
  const { EmailAccount } = require('../../models');
  const rows = await EmailAccount.findAll({
    where: { id: ids, business_id: businessId },
    attributes: ['id', 'email', 'owner_user_id', 'is_active'],
    order: [['owner_user_id', 'ASC'], ['id', 'ASC']],
  });
  return rows.map((a) => ({ account_id: a.id, email: a.email, is_personal: !!a.owner_user_id, is_active: !!a.is_active }));
}

function signAccess(grant) {
  const secret = cfg.tokenSecret();
  if (!secret) throw new Error('agent_secret_missing');
  return jwt.sign(
    { kind: 'agent', gid: grant.id, uid: grant.user_id, bid: grant.business_id, scp: grant.scopes },
    secret,
    { expiresIn: cfg.ACCESS_TTL_SEC, audience: cfg.RESOURCE, issuer: cfg.ISSUER },
  );
}

function tokenResponse(grant, refresh) {
  return {
    access_token: signAccess(grant),
    token_type: 'Bearer',
    expires_in: cfg.ACCESS_TTL_SEC,
    refresh_token: refresh,
    scope: (grant.scopes || []).join(' '),
  };
}

/** 첫 발급(인가 코드 교환) — 무작위 refresh. */
async function issueTokens(grant) {
  const refresh = randomToken();
  await grant.update({
    prev_refresh_token_hash: grant.refresh_token_hash || null,
    refresh_token_hash: sha256(refresh),
    refresh_expires_at: new Date(Date.now() + cfg.REFRESH_TTL_MS),
    activated_at: grant.activated_at || new Date(),
    last_used_at: new Date(),
  });
  return tokenResponse(grant, refresh);
}

/**
 * refresh 회전의 다음 토큰 — **옛 토큰에서 정해진다**(같은 옛 토큰 → 늘 같은 새 토큰).
 *   2026-11-30 Irene «클로드랑 챗지피티가 왜 플랜큐를 계속 리커넥트 시켜?» —
 *   Claude·ChatGPT 는 만료 5분 전 미리 갱신 + 401 때 갱신을 **동시에** 보내고, 응답을 못 받으면 같은 옛 토큰으로 다시 보낸다.
 *   매번 무작위로 새로 만들면 두 번째 요청이 «직전 토큰 재사용 = 탈취 의심» 에 걸려 연결 전체가 닫혔다(→ 재연결).
 *   옛 토큰에서 새 토큰을 정해 두면 겹친 요청이 모두 같은 새 토큰을 받는다 — 평문을 어디에도 저장하지 않는다.
 *   비밀(AGENT_TOKEN_SECRET)을 모르면 옛 토큰 해시로도 새 토큰을 만들 수 없다.
 */
function nextRefreshFor(grantId, fromHash) {
  const secret = cfg.tokenSecret();
  if (!secret) throw new Error('agent_secret_missing');
  return crypto.createHmac('sha256', secret).update(`agent-rt:${grantId}:${fromHash}`).digest('base64url');
}

/** 마지막 회전 시각 — refresh_expires_at 은 회전 때마다 now + REFRESH_TTL 로 놓인다. */
function rotatedAtOf(grant) {
  if (!grant.refresh_expires_at) return null;
  const t = new Date(grant.refresh_expires_at).getTime() - cfg.REFRESH_TTL_MS;
  return t <= Date.now() ? t : null;
}

/**
 * refresh 교환 — 현재 토큰이면 회전, 직전 토큰이면 유예 안에서만 같은 결과를 다시 준다.
 *   반환: { tokens } | { error: 'invalid'|'reuse' , grant? }
 *   ★ 유예(REFRESH_GRACE_MS) 밖의 직전 토큰, 또는 그 뒤로 이미 한 번 더 회전된 뒤의 직전 토큰은 그대로 재사용 감지(reuse)다.
 */
async function exchangeRefresh(presentedHash) {
  const { AgentGrant } = require('../../models');
  let grant = await AgentGrant.findOne({ where: { refresh_token_hash: presentedHash } });
  if (grant) {
    const next = nextRefreshFor(grant.id, presentedHash);
    const nextHash = sha256(next);
    // 조건부 갱신 — 겹친 요청 중 하나만 회전하고, 나머지는 아래 유예 판정으로 같은 결과를 받는다.
    const [n] = await AgentGrant.update({
      prev_refresh_token_hash: presentedHash,
      refresh_token_hash: nextHash,
      refresh_expires_at: new Date(Date.now() + cfg.REFRESH_TTL_MS),
      activated_at: grant.activated_at || new Date(),
      last_used_at: new Date(),
    }, { where: { id: grant.id, refresh_token_hash: presentedHash, revoked_at: null } });
    if (n === 1) {
      await grant.reload();
      return { grant, tokens: tokenResponse(grant, next) };
    }
    grant = await AgentGrant.findByPk(grant.id);
    if (!grant || grant.revoked_at) return { error: 'invalid' };
  } else {
    grant = await AgentGrant.findOne({ where: { prev_refresh_token_hash: presentedHash } });
    if (!grant || grant.revoked_at) return { error: 'invalid' };
  }
  // 여기 = 이 토큰은 직전 토큰이다.
  const next = nextRefreshFor(grant.id, presentedHash);
  const successorIsCurrent = grant.prev_refresh_token_hash === presentedHash && grant.refresh_token_hash === sha256(next);
  const at = rotatedAtOf(grant);
  const inGrace = at != null && Date.now() - at <= REFRESH_GRACE_MS;
  if (successorIsCurrent && inGrace) return { grant, tokens: tokenResponse(grant, next), replayed: true };
  // 유예 안인데 그 뒤로 이미 더 회전됐다 = 늦게 도착한 겹친 요청 — 이 요청만 거절하고 연결은 닫지 않는다.
  if (inGrace) return { error: 'invalid' };
  return { error: 'reuse', grant };
}
// 겹친·재시도 갱신을 받아 주는 시간 — 앱 로그인 refresh 회전 유예(5분, auth.md)와 같은 값.
const REFRESH_GRACE_MS = 5 * 60 * 1000;

/** 연결 감사를 연결이 닿는 워크스페이스마다 남긴다(기본 = role 'default', 함께 = role 'extra'). */
function auditGrantPerWorkspace(req, grant, action, value) {
  const { logAudit } = require('../auditService');
  const def = Number(grant.business_id);
  for (const bid of workspaceIdsOf(grant)) {
    logAudit(req, {
      userId: grant.user_id, businessId: bid, action, targetType: 'agent_grant', targetId: grant.id,
      newValue: { ...value, role: bid === def ? 'default' : 'extra', default_business_id: def, extra_business_ids: extraIdsOf(grant) },
    });
  }
}

async function revokeGrant(grant, reason, extra = {}) {
  if (!grant || grant.revoked_at) return;
  await grant.update({ revoked_at: new Date(), revoked_reason: reason, refresh_token_hash: null });
  // Cue 에이전트 기기 회수 — 첫 줄 env 검사(꺼지면 DB 조회 0) · 실패해도 끊기는 막지 않는다
  await require('../cueAgent/hooks').onGrantRevoked(grant.id).catch((e) => console.warn('[cue-agent] onGrantRevoked', e.message));
  // 함께 허용한 워크스페이스에도 한 줄씩 — 그 워크스페이스 감사에서 «닿던 연결이 끊겼다» 가 보여야 한다(Fable 5)
  const { auditGrantPerWorkspace } = module.exports;
  auditGrantPerWorkspace(null, grant, 'agent_grant.revoke', { reason, provider: grant.provider, client_id: grant.client_id, ...extra });
}

/**
 * 같은 사람 × 겹치는 워크스페이스 × **같은 앱**(돌아갈 주소가 같은 클라이언트)의 다른 살아 있는 연결을 닫는다.
 *   ChatGPT 는 커넥터를 다시 추가할 때 클라이언트를 새로 등록하기도 해서(client_id 가 바뀐다) client_id 로는 못 묶는다.
 *   돌아갈 주소(커넥터 주소)는 그대로라 그것으로 묶는다. 다른 앱(Claude 등)·다른 워크스페이스 연결은 건드리지 않는다.
 *   ★ 단 모두가 같이 쓰는 주소(config.SHARED_REDIRECT_URIS — Claude)는 client_id 로만 묶는다(2026-12-06 운영 핑퐁 13회).
 *   이유 값은 'client'(앱이 다시 연결해 바꿨다) — ENUM 을 늘리지 않으려고. 감사에 replaced_by 를 남긴다.
 */
async function supersedeSiblings(grant, redirectUri) {
  if (!grant || !redirectUri) return 0;
  const { Op } = require('sequelize');
  const { AgentGrant, AgentClient } = require('../../models');
  // 워크스페이스 집합이 **겹치면** 같은 자리다 — «기본 B + 함께 A» 로 다시 연결했는데 옛 «기본 A» 가 살아 있으면
  //   A 의 목록에 같은 앱이 둘 보인다(Fable 4, 2026-10-15). 겹치지 않는 다른 워크스페이스 연결은 건드리지 않는다.
  const mine = new Set(workspaceIdsOf(grant));
  const others = (await AgentGrant.findAll({
    where: { user_id: grant.user_id, revoked_at: null, id: { [Op.ne]: grant.id } },
  })).filter((g) => workspaceIdsOf(g).some((id) => mine.has(id)));
  if (!others.length) return 0;
  // 여러 사람·계정이 같이 쓰는 주소(Claude 등)면 주소로는 같은 앱을 못 가른다 — client_id 가 같을 때만 같은 앱이다.
  //   (Claude 는 연결마다 새로 등록하므로 같은 커넥터를 다시 연결한 옛 연결은 남는다. 그 토큰은 다시 쓰이지 않고,
  //   프로필 › 연결된 AI 앱에서 마지막 사용일로 보고 끊을 수 있다. 쓰이는 연결을 끊는 것보다 낫다.)
  const sameApp = new Set([grant.client_id]);
  if (!cfg.isSharedRedirect(redirectUri)) {
    const clients = await AgentClient.findAll({ where: { client_id: [...new Set(others.map((g) => g.client_id))] }, attributes: ['client_id', 'redirect_uris'] });
    for (const c of clients) if ((Array.isArray(c.redirect_uris) ? c.redirect_uris : []).includes(redirectUri)) sameApp.add(c.client_id);
  }
  let n = 0;
  // Cue 에이전트 전용 연결과 평소 연결은 «같은 앱» 이 아니다 — 같은 PC 의 같은 loopback 주소라도 서로 닫지 않는다(docs/cue-agent T51)
  const isRunnerGrant = (g) => (g.scopes || []).includes('cue_agent:write');
  for (const g of others) {
    if (!sameApp.has(g.client_id)) continue;
    if (isRunnerGrant(g) !== isRunnerGrant(grant)) continue;
    await revokeGrant(g, 'client', { replaced_by: grant.id });
    n += 1;
  }
  return n;
}

/**
 * access 토큰 → principal. 실패하면 null(이유는 code 로).
 *   ①서명·kind·aud·iss ②grant 생존(revoked 아님·활성) ③멤버십 생존(canConnect) — 셋 다 매 호출.
 */
async function principalFromAccess(token) {
  // Cue PC 연결 프로그램 열쇠(pqcl_)는 MCP 에 못 들어온다 — 기다리기·결과 문 전용(5단계 §2-2). 검증 전에 이름으로 닫는다.
  if (String(token || '').startsWith('pqcl_')) return { ok: false, code: 'invalid' };
  const secret = cfg.tokenSecret();
  if (!secret) return { ok: false, code: 'disabled' };
  let p;
  try {
    p = jwt.verify(String(token || ''), secret, { audience: cfg.RESOURCE, issuer: cfg.ISSUER });
  } catch (e) {
    return { ok: false, code: e.name === 'TokenExpiredError' ? 'expired' : 'invalid' };
  }
  if (p.kind !== 'agent' || !p.gid) return { ok: false, code: 'invalid' };
  return principalFromGrantRow(p.gid, { uid: p.uid, bid: p.bid, exp: p.exp });
}

/**
 * grant 한 행 → 사람(또는 서버 열쇠) 신원. principalFromAccess(JWT 뒤)와 한 번 쓰는 올리기 문(mcp/upload_route — 열쇠 payload 의
 *   grant·user·기본 워크스페이스)이 **같은 몸통**을 쓴다(사본 금지 · docs/AGENT_FILE_HANDOFF_DESIGN.md §1.4-6).
 *   연결 해제·멤버 이탈·정지면 여기서 닫힌다 — 이미 나간 올리기 열쇠도 그 순간 죽는다.
 */
async function principalFromGrantRow(grantId, { uid, bid, exp = null }) {
  const { AgentGrant } = require('../../models');
  const grant = await AgentGrant.findByPk(grantId);
  if (!grant || grant.revoked_at || !grant.activated_at) return { ok: false, code: 'revoked' };
  if (grant.user_id !== uid || grant.business_id !== bid) return { ok: false, code: 'invalid' };
  const p = { exp };
  // 서버 열쇠(services/agent_oauth/service) — 사람 연결 판정(canConnect, is_ai 거절)과 섞지 않는다. 모양이 어긋나면 닫는 쪽(FIX-11).
  const svc = require('./service');
  const shape = svc.serviceShape(grant);
  if (shape === 'broken') return { ok: false, code: 'invalid' };
  if (shape === 'service') {
    const sc = await svc.canConnectService(grant.user_id, grant.business_id);
    if (!sc.ok) {
      await revokeGrant(grant, 'membership_lost');
      return { ok: false, code: sc.code };
    }
    grant.update({ last_used_at: new Date() }).catch(() => {});
    return {
      ok: true,
      principal: {
        userId: grant.user_id, businessId: grant.business_id, platformRole: null,
        grantId: grant.id, clientId: grant.client_id, provider: svc.SERVICE_PROVIDER, service: true,
        // scope 는 상수와 grant 의 교집합 — 행이 넓게 적혀 있어도 tasks:write 밖으로 나가지 않는다
        scopes: (grant.scopes || []).filter((x) => svc.SERVICE_SCOPES.includes(x)), role: 'ai', exp: p.exp,
      },
    };
  }
  // Cue 에이전트 전용 연결(cue_agent:write) — 그 워크스페이스가 꺼져 있으면 연결 자체를 거절한다(docs/cue-agent §3-1 ·
  //   «꺼진 워크스페이스로 돌려 우회» 없음). 권한 목록만 보고 판정 — 평소 연결은 DB 조회 0.
  if ((grant.scopes || []).includes('cue_agent:write')) {
    if (!require('../cueAgentFlag').isOn(grant.business_id) || extraIdsOf(grant).length) return { ok: false, code: 'invalid' };
  }
  // ★ 기본 워크스페이스를 떠나면 함께 허용한 워크스페이스가 살아 있어도 연결 전체를 닫는다(설계 §1-1, Fable 8) —
  //   기본을 다른 것으로 올리면 토큰 bid·메일 동의·형제 정리가 전부 갈라진다. 다시 연결하면 된다.
  const can = await canConnect(grant.user_id, grant.business_id);
  if (!can.ok) {
    if (can.code === 'members_only' || can.code === 'workspace_not_found') await revokeGrant(grant, 'membership_lost');
    return { ok: false, code: can.code };
  }
  grant.update({ last_used_at: new Date() }).catch(() => {});
  return {
    ok: true,
    principal: {
      userId: grant.user_id, businessId: grant.business_id, platformRole: can.platformRole,
      grantId: grant.id, clientId: grant.client_id, provider: grant.provider || 'unknown',
      scopes: grant.scopes || [], role: can.role, exp: p.exp,
    },
  };
}

module.exports = {
  sha256, randomToken, canConnect, connectableWorkspaces, grantedScopes, workspaceMailAllowed, mailAccountsFor,
  issueTokens, exchangeRefresh, nextRefreshFor, REFRESH_GRACE_MS, revokeGrant, supersedeSiblings, principalFromAccess, principalFromGrantRow, signAccess,
  extraIdsOf, workspaceIdsOf, grantsTouchingWorkspaceWhere, workspaceLabel, allowedWorkspaces, resolveWorkspace,
  mailDeniedReason, auditGrantPerWorkspace, missingBundleScopes, reconnectAdvice,
};
