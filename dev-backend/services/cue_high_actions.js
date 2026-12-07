// 앱 안 Cue 전용 고위험 행동 — 1차: 고객 보관/되살리기 · 고객 완전 삭제(초대 취소)
//   (2026-12-07 · docs/CUE_HIGH_ACTIONS_DESIGN.md v2 · Fable decision B + 설계 FIX 6건 · Irene «권고대로»)
//
// ★ 이 목록은 에이전트 레지스트리(services/agent/registry.js)에 **없다** — 외부 AI 앱(ChatGPT·Claude)·서버 열쇠는
//   이름조차 못 본다(표식 한 줄이 빠져서 새는 일이 없게 목록 자체를 나눴다). 가드 cuehigh.
// ★ Cue 는 실행하지 않는다 — 제안(카드)만 만들고, 로그인한 본인이 카드에서 이름을 다시 쓰고(삭제) [실행] 을 눌러야
//   POST /api/cue/execute-action → execute() → 행동 계층(client_actions) 이 본인 권한으로 다시 판정해 실행한다.
// ★ 서명 토큰은 «카드의 대상 = 실행 대상» 묶음 + 10분 만료 + 1회용 장치다. 권한 장치가 아니다(권한은 행동 계층이 본다).
const crypto = require('crypto');
const { z } = require('zod');
const { zodToJsonSchema } = require('zod-to-json-schema');
const store = require('./ephemeralStore');
const ca = require('./actions/client_actions');

const TOKEN_TTL_MS = 10 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MAX_ATTEMPTS_PER_HOUR = 10;
// 단기 저장소 칸 — ENUM 을 늘리면 운영 마이그레이션이 필요해 기존 용도(agent_idem·agent_confirm)에 접두어로 담는다(만료 청소는 같은 sweep)
const RATE_KIND = 'agent_idem'; const RATE_PREFIX = 'cue_high_rate:';
const USED_KIND = 'agent_confirm'; const USED_PREFIX = 'cue_high_used:';

const DEFS = {
  archive_client: {
    description: 'App-only, HIGH. Archive a client (status → archived: hidden from lists, can be restored later) or restore an archived client (status "active"). Workspace owner only. Prospects (Q sale inquiries) cannot be archived — close them with the sales stage instead. Prefer this over erase_client when the user asks to remove a client. Proposes a card; the user confirms it.',
    input: {
      client_id: z.number().int().positive(),
      status: z.enum(['archived', 'active']).describe('"archived" = archive, "active" = restore'),
    },
  },
  erase_client: {
    description: 'App-only, HIGH, irreversible. Permanently delete a client that has NO history — typically a pending/duplicate invite ("초대 중") or an empty client added by mistake. Only clients without a PlanQ account and without any project link, chat, task, document, file, mail, consultation record, invoice, quote, subscription or guest link. If the client has history PlanQ refuses (client_has_history) — then suggest archive_client instead. Workspace owner only. Proposes a card; the user must retype the client name to confirm.',
    input: {
      client_id: z.number().int().positive(),
    },
  },
};
const HIGH_TOOLS = new Set(Object.keys(DEFS));
const TOOL_SCHEMAS = Object.entries(DEFS).map(([name, d]) => {
  // cue_tools.schemaOf 와 같은 변환(기본 대상) — openApi3 는 exclusiveMinimum 을 true 로 써서 OpenAI 가 도구 목록 전체를 거절했다(2026-12-07 실측)
  const js = zodToJsonSchema(z.object(d.input), { $refStrategy: 'none' });
  delete js.$schema;
  return { type: 'function', function: { name, description: d.description, parameters: js } };
});

// 용도 분리 키 — JWT 비밀값을 그대로 쓰지 않는다(Fable FIX-2)
function key() {
  const base = process.env.JWT_SECRET || '';
  if (!base) throw new Error('cue_high: JWT_SECRET 없음');
  return crypto.createHmac('sha256', base).update('cue-high-v1').digest();
}
const b64 = (s) => Buffer.from(s).toString('base64url');
function sign(payload) {
  const body = b64(JSON.stringify(payload));
  const mac = crypto.createHmac('sha256', key()).update(body).digest('base64url');
  return `${body}.${mac}`;
}
function verify(token) {
  const [body, mac] = String(token || '').split('.');
  if (!body || !mac) return null;
  const want = crypto.createHmac('sha256', key()).update(body).digest();
  let got;
  try { got = Buffer.from(mac, 'base64url'); } catch { return null; }
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  try { return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
}

const fail = (code, http = 400, extra = {}) => ({ ok: false, code, http, ...extra });

/** 대상 판정 — 제안과 실행이 같은 함수(거절될 카드는 안 만든다). 표시값은 DB 에서 다시 읽은 것만(Fable FIX-5). */
async function judge(actor, businessId, tool, args) {
  const denied = await ca.assertClientOwner(actor, businessId);
  if (denied) return fail(denied.code, denied.http);
  const { Client, User } = require('../models');
  const c = await Client.findOne({ where: { id: args.client_id, business_id: businessId }, include: [{ model: User, as: 'user', attributes: ['id', 'email'] }] });
  if (!c) return fail('client_not_found', 404);
  const view = { client_id: c.id, name: c.display_name || '', company: c.company_name || null, email: c.user?.email || c.invite_email || null, status: c.status, has_account: !!c.user_id };
  if (tool === 'archive_client') {
    if (c.status === 'prospect') return fail('prospect_use_stage', 409);
    const { reactivatedStatusOf } = require('./clientAccess');
    const target = args.status === 'archived' ? 'archived' : reactivatedStatusOf(c);
    if (target === c.status) return fail(args.status === 'archived' ? 'already_archived' : 'already_active', 409);
    return { ok: true, client: c, view, target };
  }
  // erase_client
  const nm = ca.normName(c.display_name);
  if (nm.length < 2) return fail('name_too_short_use_screen', 409);
  if (c.user_id) return fail('client_has_account', 409);
  if (c.status === 'prospect') return fail('prospect_use_stage', 409);
  const fp = await ca.clientFootprint(businessId, c);
  if (Object.keys(fp).length) return fail('client_has_history', 409, { footprint: fp });
  return { ok: true, client: c, view };
}

/** 제안 — 실행하지 않는다. 카드 + 서명 토큰. */
async function propose(p, tool, rawArgs) {
  if (!HIGH_TOOLS.has(tool)) return { error: { code: 'NOT_FOUND', message: 'unknown_tool' } };
  const parsed = z.object(DEFS[tool].input).strict().safeParse(rawArgs || {});
  if (!parsed.success) return { error: { code: 'VALIDATION_ERROR', message: 'invalid_input' } };
  const args = parsed.data;
  const actor = { userId: p.userId, platformRole: p.platformRole };
  const j = await judge(actor, p.businessId, tool, args);
  if (!j.ok) {
    const hint = j.code === 'client_has_history' ? 'This client has history in PlanQ, so Cue cannot delete it. Tell the user what it has (footprint) and offer archive_client instead; full deletion is only on the client screen (고객 상세 ⋯ 삭제).'
      : j.code === 'owner_only' ? 'Only the workspace owner can do this. Tell the user.'
        : j.code === 'client_has_account' ? 'This client has joined with a PlanQ account; Cue cannot delete it. Offer archive_client.' : undefined;
    return { error: { code: j.http === 403 ? 'PERMISSION_DENIED' : 'CONFLICT', message: j.code, ...(j.footprint ? { footprint: j.footprint } : {}), ...(hint ? { hint } : {}) } };
  }
  const payload = {
    jti: crypto.randomBytes(12).toString('base64url'), uid: p.userId, biz: p.businessId, tool, client_id: args.client_id,
    want: tool === 'archive_client' ? args.status : null, nh: ca.nameHash(j.client.display_name), exp: Date.now() + TOKEN_TTL_MS,
  };
  const v = j.view;
  const card = {
    summary_key: tool === 'erase_client' && v.status === 'invited' ? 'qhelper.tool.erase_client_invite' : (tool === 'archive_client' && args.status === 'active' ? 'qhelper.tool.restore_client' : `qhelper.tool.${tool}`),
    danger: tool === 'erase_client' ? 'irreversible' : 'reversible',
    fields: [], changes: [], notes: [],
    targets: [{ type: 'client', id: v.client_id, title: v.name }],
    subject: { name: v.name, company: v.company, email: v.email, status: v.status },
    ...(tool === 'erase_client' ? { confirm_name: v.name } : {}),
  };
  return { proposal: { tool, params: { ...args, high_token: sign(payload) }, card } };
}

/** 실행 — 토큰(대상 묶음·만료·1회용) → 시도 한도 → 이름 대조 → 행동 계층(실행 시점 재판정 포함). */
async function execute(actor, businessId, tool, params) {
  if (!HIGH_TOOLS.has(tool)) return fail('unknown_tool', 400);
  const { high_token: token, confirm_name: typed, ...rest } = params || {};
  const parsed = z.object(DEFS[tool].input).strict().safeParse(rest);
  if (!parsed.success) return fail('invalid_input', 400);
  const args = parsed.data;
  // 시도 한도 — 성공이 아니라 시도(이름 틀림 포함)를 센다(Fable FIX-2)
  const hourKey = `${RATE_PREFIX}${actor.userId}:${Math.floor(Date.now() / HOUR_MS)}`;
  await store.setIfAbsent(RATE_KIND, hourKey, { attempts: 0 }, HOUR_MS);
  const n = await store.bumpAttempts(RATE_KIND, hourKey);
  if (n !== null && n > MAX_ATTEMPTS_PER_HOUR) return fail('rate_limited', 429);
  const t = verify(token);
  if (!t) return fail('card_invalid', 400);
  if (t.exp < Date.now()) return fail('card_expired', 410);
  if (t.uid !== actor.userId || t.biz !== Number(businessId) || t.tool !== tool || t.client_id !== args.client_id
    || (tool === 'archive_client' && t.want !== args.status)) return fail('card_mismatch', 400);
  if (await store.has(USED_KIND, USED_PREFIX + t.jti)) return fail('card_used', 409);
  if (tool === 'erase_client' && (!typed || ca.normName(typed) !== ca.normName((await currentName(businessId, args.client_id)) ?? '\u0000'))) return fail('name_mismatch', 400);
  // 1회용 — 실행 전에 원자적으로 자리를 잡는다(동시 두 번 누름 중 하나만). 실행이 실패하면 자리를 비워 다시 쓸 수 있게.
  if (!(await store.setIfAbsent(USED_KIND, USED_PREFIX + t.jti, { at: Date.now() }, TOKEN_TTL_MS + 60000))) return fail('card_used', 409);
  const via = 'cue';
  let r;
  try {
    if (tool === 'erase_client') {
      r = await ca.eraseClient(actor, businessId, args.client_id, { requireNoHistory: true, expectNameHash: t.nh, via });
    } else {
      const j = await judge(actor, businessId, tool, args);
      r = !j.ok ? j : (ca.nameHash(j.client.display_name) !== t.nh ? fail('target_changed', 409)
        : await ca.archiveClient(actor, businessId, args.client_id, args.status, { client: j.client, via }));
    }
  } catch (e) { await store.del(USED_KIND, USED_PREFIX + t.jti).catch(() => {}); throw e; }
  if (!r.ok) { await store.del(USED_KIND, USED_PREFIX + t.jti).catch(() => {}); return r; }
  auditAgent(actor, businessId, tool, args, r);
  // 결과 줄 문구 키 — 되살림은 «되살렸어요»(qhelper.toolDone.restore_client)
  const doneTool = tool === 'archive_client' && r.target !== 'archived' ? 'restore_client' : tool;
  return { ok: true, data: { tool: doneTool, entity_type: 'client', entity_id: tool === 'erase_client' ? null : args.client_id,
    open_url: tool === 'erase_client' ? null : `/sale/${args.client_id}`, result: tool === 'erase_client' ? 'deleted' : r.target } };
}

async function currentName(businessId, clientId) {
  const { Client } = require('../models');
  const c = await Client.findOne({ where: { id: clientId, business_id: businessId }, attributes: ['display_name'] });
  return c ? c.display_name : null;
}

// «AI 가 한 일» 필터는 agent.<tool> 행을 본다 — runTool 감사와 같은 모양(확인 이름·토큰은 남기지 않는다)
function auditAgent(actor, businessId, tool, args, r) {
  require('./auditService').logAudit(null, {
    userId: actor.userId, businessId, action: `agent.${tool}`, targetType: 'client', targetId: args.client_id,
    newValue: { acting_for: { instructed_by: actor.userId, permission_basis: 'session', provider: 'cue', client_id: null, grant_id: `cue:${actor.userId}:${businessId}` },
      args: { client_id: args.client_id, ...(args.status ? { status: args.status } : {}) }, result: { ok: true, outcome: tool === 'erase_client' ? 'deleted' : r.target } },
  });
}

module.exports = { RATE_KIND, RATE_PREFIX, HIGH_TOOLS, TOOL_SCHEMAS, propose, execute, MAX_ATTEMPTS_PER_HOUR, _sign: sign, _verify: verify };
