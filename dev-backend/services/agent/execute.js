// AI 에이전트 도구 — **단일 실행 진입점** (#439, 설계 §3·§7·§8·§9).
//
//   순서: 킬스위치 → scope → (쓰기) 계량 게이트 → 멱등 → handler → 감사 → 계량 기록 → 봉투.
//   provider 와 무관하다. MCP 서버는 이 함수만 부른다(도구를 직접 부르지 않는다).
const crypto = require('crypto');
const { z } = require('zod');
const cfg = require('../agent_oauth/config');
const { byName } = require('./registry');
const { AgentError, err, envelope } = require('./errors');
const store = require('../ephemeralStore');
const secretMask = require('../secretMask');
const grants = require('../agent_oauth/grants');
const { linkWorkspaceUrls } = require('./linkWorkspace');

const IDEM_TTL_MS = 10 * 60 * 1000;
const CONFIRM_TTL_MS = 5 * 60 * 1000;   // MEDIUM 미리보기 → 동의 → 재호출까지
const LOCK_TTL_MS = 60 * 1000;          // 상태 지정 도구의 실행 중 잠금(dedupe:'state', 키·토큰 없음)

function stableStringify(v) {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

/** 감사 입력 — 본문 같은 긴 글은 길이만 남긴다(감사 원장이 사본 저장소가 되지 않게). */
function maskArgs(args, { lengthOnly = false } = {}) {
  const out = {};
  for (const [k, v] of Object.entries(args || {})) {
    // Cue 에이전트 전용 연결 — 글 칸은 짧아도 길이만(거절된 이미지·자료가 감사에 원문으로 남지 않게 · 설계 T24)
    if (lengthOnly && typeof v === 'string' && !/^(task_id|thread_id|tool)$/.test(k)) { if (k !== 'idempotency_key' && k !== 'confirmation_token' && k !== 'claim_token') out[k] = `<${v.length} chars>`; continue; }
    if (lengthOnly && v && typeof v === 'object') { out[k] = `<${JSON.stringify(v).length} chars json>`; continue; }
    // 키·확인 토큰은 감사에 남기지 않는다 — 토큰 로깅 금지(CLAUDE.md 체크리스트, Fable M2-a 관찰)
    if (k === 'idempotency_key' || k === 'confirmation_token') continue;
    // 채팅 글은 짧아도 본문 그대로 남기지 않는다 — 원문은 메시지가 정본(docs/AGENT_CHAT_SEND_DESIGN.md §1.2)
    if (k === 'content' && typeof v === 'string') { out[k] = `<${v.length} chars>`; continue; }
    out[k] = typeof v === 'string' && v.length > 120 ? `<${v.length} chars>` : v;
  }
  return out;
}

function audit(p, tool, args, result) {
  require('../auditService').logAudit(null, {
    userId: p.userId,
    businessId: p.businessId,
    action: `agent.${tool}`,
    targetType: result?.target_type || 'business',
    targetId: result?.target_id || p.businessId,
    newValue: {
      // 앱 안 Cue 는 로그인 세션이 근거다(OAuth 동의 없음) — «AI 가 한 일» 필터는 외부·Cue 를 같이 본다
      acting_for: { instructed_by: p.userId, permission_basis: p.serverRun ? 'cue_job' : p.provider === 'cue' ? 'session' : (p.service ? 'service_key' : 'oauth_grant'), provider: p.provider, client_id: p.clientId, grant_id: p.grantId, ...(p.serverRun ? { job_id: p.jobId } : {}) },
      args: maskArgs(args, { lengthOnly: require('../cueAgent/runner').isCueRunner(p) }),
      result: { ok: result?.ok !== false, code: result?.code || null, replayed: !!result?.replayed },
    },
  });
}

/**
 * @param {object} p   principal(토큰에서만) — { userId, businessId, platformRole, grantId, clientId, provider, scopes }
 * @param {string} name
 * @param {object} rawArgs
 * @returns {Promise<object>} 성공: { ok:true, ...data } / 실패: 봉투 { ok:false, error }
 */
/** 실제 위험도 — 인자에 따라 올라가는 도구(create_event: 참석자·Meet)는 riskOf 가 정한다. */
const riskOf = (tool, args) => (tool.riskOf ? tool.riskOf(args || {}) : tool.risk);

// 입력 거절 봉투 — 글이 길어 걸렸으면 그 사실과 한도를 따로 알린다(2026-12-10 클로드 피드백 ①:
//   «잘린 문서가 성공으로 저장되는 게 제일 위험» — 저장하지 않고 reason·limit 으로 거절한다. MCP 는 SDK 가 같은 max 로 먼저 거절한다).
function inputError(zerr) {
  const fields = zerr.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
  const long = zerr.issues.find((i) => i.code === 'too_big' && i.type === 'string');
  if (!long) return err('VALIDATION_ERROR', 'invalid_input', { fields });
  return err('VALIDATION_ERROR', 'invalid_input', { fields, reason: 'CONTENT_TOO_LONG', field: long.path.join('.'), limit: Number(long.maximum),
    hint: 'Nothing was saved. Split the text: create with the first part, then add the rest with append_to_document (up to 500,000 characters per call).' });
}

/**
 * 앱 안 Cue 의 «제안» — 쓰기 도구를 **실행하지 않고** 검증·미리보기만 한다(docs/CUE_REGISTRY_FOLD_DESIGN.md A).
 *   /help 가 부르는 유일한 쓰기 쪽 함수다. 여기서 handler 를 부르면 안 된다(가드 cuetools).
 * @returns {{ ok:true, args, risk, preview } | { ok:false, error }}
 */

async function proposeTool(p, name, rawArgs) {
  const tool = byName.get(name);
  if (!tool || !tool.write || (tool.appOnly && !(p && p.provider === 'cue'))) return envelope(err('NOT_FOUND', 'unknown_tool'));
  try {
    if (!cfg.enabledFor(p) || !cfg.writeEnabledFor(p)) throw err('PERMISSION_DENIED', 'agent_write_disabled');
    const missing = tool.scopes.filter((s) => !(p.scopes || []).includes(s));
    if (missing.length) throw err('PERMISSION_DENIED', 'scope', { missing_scopes: missing });
    const parsed = z.object(tool.input).strict().safeParse(rawArgs || {});
    if (!parsed.success) throw inputError(parsed.error);
    const args = parsed.data;
    const preview = typeof tool.preview === 'function' ? await tool.preview(p, args) : null;
    return { ok: true, args, risk: riskOf(tool, args), preview };
  } catch (e) {
    if (!(e instanceof AgentError)) console.error(`[agent propose ${name}]`, e.message);
    return envelope(e);
  }
}

/** 실행 입구 — 외부 AI 앱에 주는 결과에서 비밀번호·키를 가린다(D165). 앱 안 Cue·서버 실행은 AI 로 나가는 문(llm·agentClient)이 가린다. */
async function runTool(p0, name, rawArgs, opts = {}) {
  const tool = byName.get(name);
  // 가려진 글을 통째로 되쓰면 원문의 진짜 값이 «[비밀값 가림]» 으로 지워진다 — 저장하지 않고 거절한다
  if (tool && tool.write && secretMask.hasMask(rawArgs)) {
    return envelope(err('VALIDATION_ERROR', 'masked_secret_in_input', { hint: `The text contains ${secretMask.MASK}, a placeholder for a password or key that PlanQ hid. Saving it would erase the real value. Nothing was saved. Send only the part you want to add (append), or ask the user to edit that part in PlanQ.` }));
  }
  const out = await runToolRaw(p0, name, rawArgs, opts);
  const external = !!p0 && p0.provider !== 'cue' && !p0.serverRun;
  return external && out && out.ok === true ? secretMask.maskDeep(out) : out;
}

async function runToolRaw(p0, name, rawArgs, opts = {}) {
  let p = p0;
  // 사람 확인 면제는 **앱 안 Cue 에만** — 카드를 누른 것이 확인이다. 외부 AI 앱은 언제나 확인 토큰 2단계.
  let humanConfirmed = !!opts.humanConfirmed && p && p.provider === 'cue';
  // Cue 의 읽기 루프는 건별 감사를 남기지 않는다 — /help 가 «이번 질문에 무엇을 읽었는지» 를 1행으로 남긴다(설계 A)
  const tool = byName.get(name);
  const quiet = !!opts.quietRead && p && p.provider === 'cue' && !!tool && !tool.write;
  const requestId = crypto.randomBytes(6).toString('hex');
  if (!tool) return envelope(err('NOT_FOUND', 'unknown_tool'));
  // 서버 열쇠(상황판) — 허용 도구 두 개 밖은 «없는 도구» 와 같은 답(services/agent_oauth/service, Fable FIX-11)
  const svc = require('../agent_oauth/service');
  const service = svc.isServicePrincipal(p);
  if (service && !svc.SERVICE_TOOLS.includes(name)) return envelope(err('NOT_FOUND', 'unknown_tool'));
  // 앱 안 전용 도구(appOnly)는 Cue 밖(외부 AI 앱·서버 열쇠)에서 «없는 도구» 와 같은 답(2026-12-05 Fable Q1)
  if (tool.appOnly && !(p && p.provider === 'cue')) return envelope(err('NOT_FOUND', 'unknown_tool'));
  // Cue 에이전트(내 PC) — Cue 전용 연결(cue_agent:write)만 cue_* 도구를 본다. 그 밖·꺼진 워크스페이스는 «없는 도구»(docs/cue-agent §4-1 S3).
  //   isCueRunner 는 권한 목록만 본다(DB 0) — 평소 연결은 여기서 바로 지나간다.
  const cueRunner = require('../cueAgent/runner');
  const isRunner = cueRunner.isCueRunner(p);
  if (tool.cueOnly && !(isRunner && require('../cueAgentFlag').isOn(p.businessId))) return envelope(err('NOT_FOUND', 'unknown_tool'));
  // 서버 실행은 정해진 도구만(serverTools.TOOLSET) — 밖은 «없는 도구»
  if (p && p.serverRun && !require('../cueAgent/serverTools').TOOLSET.includes(tool.name)) return envelope(err('NOT_FOUND', 'unknown_tool'));
  // Cue 전용 연결은 업로드 길 전부 막음(§3-1 (a)) — 인자 검사보다 먼저(무엇을 보내든 같은 거절)
  if (isRunner && cueRunner.UPLOAD_TOOLS.has(tool.name)) return envelope(err('PERMISSION_DENIED', 'cue_upload_blocked'));
  let args = rawArgs || {};
  let idemKey = null;
  let lockOnly = false;
  let execFp = null;
  // 외부 앱만 — 호출마다 대상 워크스페이스(docs/AI_AGENT_MULTI_WORKSPACE_DESIGN.md). Cue 는 workspace_id 를 떼지 않는다 —
  //   도구 입력에 그 칸이 없으므로 아래 .strict() 가 거절한다(Cue 는 로그인 세션의 워크스페이스뿐, Fable 2).
  //   서버 실행(p.serverRun)은 일감의 워크스페이스 한 곳뿐이라 같은 갈래다.
  const external = !!p && p.provider !== 'cue' && !p.serverRun;
  let wsLabel = null;
  try {
    if (!cfg.enabledFor(p)) throw err('AUTH_REQUIRED', 'agent_disabled');
    // 서버 실행 — 읽기 도구도 매번 «이 일감을 아직 쥐고 있고 이 사람이 지금도 쓸 수 있나» 를 본다
    if (p.serverRun) await cueRunner.serverJobOf(p).catch((e) => { throw e instanceof cueRunner.RunnerDenied ? err('PERMISSION_DENIED', e.code, e.extra) : e; });
    if (external) {
      const { workspace_id: wsArg, ...restArgs } = args;
      // Cue 전용 연결은 워크스페이스 1곳에 묶인다 — 다른 값은 해석하지 않고 거절(§3-1 · T44)
      if (isRunner && wsArg !== undefined && wsArg !== null && Number(wsArg) !== Number(p.businessId)) {
        throw err('PERMISSION_DENIED', 'cue_workspace_bound', { workspace: null, hint: 'This Cue connection works in one workspace only. Nothing was done.' });
      }
      if (wsArg !== undefined && wsArg !== null && !(Number.isInteger(wsArg) && wsArg > 0)) {
        throw err('VALIDATION_ERROR', 'invalid_input', { fields: [{ path: 'workspace_id', message: 'positive integer' }] });
      }
      const r = await grants.resolveWorkspace(p, wsArg);
      if (!r.ok) {
        // 대체 금지 — 기본 워크스페이스를 결과에 싣지 않는다(모델이 «기본에서 실행됐다» 로 읽는다, Fable 9)
        throw err('PERMISSION_DENIED', r.code, {
          workspace: null, requested_workspace_id: r.requested, allowed_workspaces: r.allowed,
          hint: r.code === 'workspace_not_allowed'
            ? 'This PlanQ connection does not include that workspace. Nothing was done anywhere. Use list_workspaces; to add a workspace the user reconnects PlanQ and also allows it.'
            : 'The user can no longer use that workspace (removed, suspended or deleted). Nothing was done anywhere. Do not switch to another workspace on your own.',
        });
      }
      p = r.principal;
      // Cue 연결의 PC 프로그램 머리는 워크스페이스를 다시 풀어도 따라간다(5단계 — 기기 등록이 이 값으로 판정)
      if (p0 && p0.launcherPublicId && p && !p.launcherPublicId) p = { ...p, launcherPublicId: p0.launcherPublicId };
      args = restArgs;
    }
    // Cue 전용 연결 — 기존 쓰기 도구의 쓰기 권한은 cue_agent:write 가 대신한다(평소 쓰기 묶음은 주지 않는다 · §3-1).
    //   대신 아래 쓰기 문에서 «일감 묶기 + cueFree 아니면 사람 승인 1회 소비» 를 지나야 한다(§3-4). 읽기 권한(mail:read 등)은 그대로 본다.
    const cueWriteCovered = (s) => isRunner && !tool.cueOnly && (s.endsWith(':write') || s === 'mail:send');
    const missing = tool.scopes.filter((s) => !cueWriteCovered(s) && !(p.scopes || []).includes(s));
    if (missing.length) {
      // 별도 동의 scope(mail:*) 는 «재연결 + 체크박스» 로만 얻는다 — 모델이 사용자에게 그 절차를 말하게 한다(설계 M3 §10).
      const optIn = missing.filter((x) => cfg.OPT_IN_SCOPES.includes(x));
      const extra = { missing_scopes: missing };
      const mailOnlyDefault = optIn.map((x) => grants.mailDeniedReason(p, x)).find(Boolean);
      if (mailOnlyDefault) { extra.reason = mailOnlyDefault; extra.default_workspace_id = p.defaultBusinessId; extra.hint = 'This permission (mail, client chat rooms) is allowed only in the default workspace of this connection. Pass that workspace_id (or omit workspace_id).'; }
      else if (optIn.length) {
        // 별도 동의 — 다시 연결하지 않고 PlanQ 프로필 «연결된 AI 앱» 에서 켠다(2026-12-14 · Fable FIX ⑤ · 안내 한 벌 permissions.optInAdvice)
        Object.assign(extra, require('../agent_oauth/permissions').optInAdvice(p, optIn));
      }
      else {
        // 나중에 생긴 기능 — 무엇이 생기는지·어떻게 다시 연결하는지를 같은 안내 한 벌로(grants.reconnectAdvice, get_context 와 같다)
        const adv = grants.reconnectAdvice(p);
        if (adv) Object.assign(extra, { new_abilities: adv.new_abilities, how_to_reconnect: adv.how_to_reconnect, reconnect_page: adv.reconnect_page });
        extra.hint = adv
          ? 'This PlanQ connection was approved before this ability existed. Nothing was done. Tell the user, in their language, that PlanQ can add it (new_abilities) and how (how_to_reconnect — no reconnect needed, one button in PlanQ).'
          : 'This PlanQ connection was approved with read-only access. Nothing was done. To allow changes, the user reconnects PlanQ and chooses "read + add and edit".';
      }
      throw err('PERMISSION_DENIED', 'scope', extra);
    }
    // 입력 검증 — MCP SDK 가 이미 했지만 이 함수를 다른 입구(Cue 등)가 부를 때를 위해 한 번 더(.strict: 모르는 칸 거절)
    const parsed = z.object(tool.input).strict().safeParse(args);
    if (!parsed.success) {
      throw inputError(parsed.error);
    }
    args = parsed.data;
    // 서버 열쇠는 도구마다 받는 칸이 허용목록이다(FIX-3) — 모르는 칸을 조용히 버리지 않고 거절
    if (service) {
      const allowed = svc.SERVICE_TOOL_ARGS[name] || [];
      const extra = Object.keys(args).filter((k) => args[k] !== undefined && !allowed.includes(k));
      if (extra.length) throw err('VALIDATION_ERROR', 'invalid_input', { fields: extra.map((k) => ({ path: k, message: 'not allowed for the server key' })) });
    }

    if (tool.write) {
      if (!cfg.writeEnabledFor(p)) throw err('PERMISSION_DENIED', 'agent_write_disabled');
      // 앱 안 Cue 의 카드 실행(meter:false)은 한도를 안 본다 — 카드를 낸 턴이 이미 셌고, 한도 끝 턴의 카드가 422 로 막히면 낸 값을 못 쓴다.
      // 서버 열쇠는 한도·사용 기록 밖(FIX-6) — LLM 비용이 없고 Cue 행동이 아니다. 한도가 차서 닫기가 막히면 확인필요에 닫히지 않는 요청이 남는다.
      // 서버 실행(p.serverRun)도 안 본다 — 회사 «에이전트 사용량(원)» 으로 따로 센다(agentMeter). 기존 Cue 횟수에 막히거나 더해지지 않는다.
      if (!(p.provider === 'cue' && p.meter === false) && !service && !p.serverRun) {
        const plan = require('../plan');
        const can = await plan.can(p.businessId, 'use_cue', { actions: 1, actionType: 'agent_tool' });   // 무게 0(2026-12-06) — 기록과 같은 표라 한도로 막지 않는다
        if (!can.ok) throw err('QUOTA_EXCEEDED', can.reason || 'quota', { limit: can.limit ?? null, current: can.current ?? null });
      }

      // Cue 전용 연결의 쓰기 = 기본 거부(§3-4) — 일감 묶기 · 업로드 차단 · 이미지 거절 · cueFree 아니면 승인 1회 소비(실행 전 원자 UPDATE).
      //   승인을 소비했으면 확인 2단계 토큰 대신 사람이 확인한 것과 같은 길로 넘긴다(기존 2단계 토큰만으로는 통과하지 못한다).
      if (isRunner) {
        if ((p.serverRun || p.launcherPublicId) && cueRunner.remoteImage(args)) throw err('VALIDATION_ERROR', 'cue_remote_image_rejected', { hint: 'Images from web addresses are not allowed. Write text only.' });
        if (cueRunner.binaryish(args)) throw err('VALIDATION_ERROR', 'cue_binary_rejected', { hint: 'Images and encoded files are not accepted on this connection. Send text only.' });
        if (!tool.cueOnly) {
          try {
            const g = await cueRunner.gateWrite(p, tool, args);
            if (g.approved) humanConfirmed = true;
            if (g.pinned) args = { ...args, ...g.pinned };   // 승인 지문에 묶인 값(예: 메일 초안 버전)을 실행 인자로
          } catch (e) {
            if (!(e instanceof cueRunner.RunnerDenied)) throw e;
            const code = e.http === 409 ? 'CONFLICT' : e.http === 400 ? 'VALIDATION_ERROR' : 'PERMISSION_DENIED';
            const hint = e.code === 'cue_approval_required'
              ? 'This needs the person\'s approval first. Nothing was done. Call cue_request_approval with this tool and these exact arguments.'
              : e.code === 'cue_no_active_job' ? 'Claim a job first (cue_claim_job). Nothing was done.' : undefined;
            throw err(code, e.code, { ...e.extra, ...(hint ? { hint } : {}) });
          }
        }
      }

      const { idempotency_key: k, confirmation_token: ct, ...rest } = args;
      // confirmFpOmit — 미리보기가 «돌려주는» 값을 2차에 싣는 칸(send_mail_reply 의 draft_version)은 지문에서 뺀다.
      //   1차엔 그 값이 없으므로 넣으면 토큰이 영영 안 맞는다(2026-12-10 Fable 차단 2). 그 칸은 핸들러가 직접 비교해 지킨다.
      const fpRest = Array.isArray(tool.confirmFpOmit) && tool.confirmFpOmit.length
        ? Object.fromEntries(Object.entries(rest).filter(([key]) => !tool.confirmFpOmit.includes(key))) : rest;
      // 같은 요청 판정의 주인 — 연결(grant). 서버 실행은 연결이 없으므로 일감(과 승인 1건)마다 다르게: 다른 일감·다른 승인의 결과를 돌려주지 않는다
      const owner = p.serverRun ? `cuejob:${p.jobId}:${p.approvalId || 0}` : p.grantId;
      const fp = crypto.createHash('sha256').update(`${owner}|${p.businessId}|${name}|${stableStringify(fpRest)}`).digest('hex');
      execFp = fp;

      // MEDIUM — 확인 2단계(설계 §7, provider 와 무관). 토큰 없이 오면 **실행하지 않고** 미리보기 + 1회용 토큰을 준다.
      //   토큰은 (연결·도구·인자 지문)에 묶인다 — 다른 업무·다른 날짜에 쓰면 거절한다.
      const risk = riskOf(tool, args);
      if (risk === 'MEDIUM' && !ct && !humanConfirmed) {
        const preview = await tool.preview(p, args);
        const token = crypto.randomBytes(24).toString('base64url');
        await store.set('agent_confirm', crypto.createHash('sha256').update(token).digest('hex'), { grant: p.grantId, tool: name, fp }, CONFIRM_TTL_MS);
        throw err('CONFIRMATION_REQUIRED', 'confirm_with_user', { preview, confirmation_token: token, expires_in_sec: CONFIRM_TTL_MS / 1000 });
      }

      // 멱등 — 키 > 확인 토큰 > 파라미터 지문. 10분 안에 같은 요청은 한 번만 실행한다(설계 §8).
      //   MEDIUM 은 확인 토큰이 곧 키다 — 같은 토큰으로 재시도하면 이미 한 결과를 돌려준다(토큰을 다시 소비하지 않는다).
      //   ★ 확인 토큰을 키로 쓸 때는 인자 지문도 묶는다 — 토큰만 키로 두면, 쓴 토큰을 **다른 인자**로 다시 보냈을 때
      //     앞 결과를 «replayed» 로 돌려줘 모델이 다른 대상도 처리된 줄 안다(2026-10-07 create_project 검증 실측).
      // ★ 상태 지정 도구(dedupe:'state')가 키도 확인 토큰도 없이 오면 지문 자리는 **실행 중 잠금**(60초)으로만 쓴다 —
      //   결과를 기억하면 A→B→A 의 마지막 A 가 실행 안 되고 «성공» 으로 돌아온다(2026-11-20 실측, 11-24 Fable 설계).
      //   순차 재호출은 다시 실행된다(같은 값이면 핸들러가 변경 없음으로 끝난다). 동시 두 번은 in_progress 로 막힌다.
      lockOnly = tool.dedupe === 'state' && !k && !ct;
      idemKey = crypto.createHash('sha256').update(`${owner}|${p.businessId}|${name}|${k || (ct ? `${ct}|${fp}` : stableStringify(rest))}`).digest('hex');
      const fresh = await store.setIfAbsent('agent_idem', idemKey, { status: 'pending', fp }, lockOnly ? LOCK_TTL_MS : IDEM_TTL_MS);
      if (!fresh) {
        const row = await store.get('agent_idem', idemKey);
        // 같은 키 + 다른 인자 = 다른 요청이다 — 앞 결과를 replayed 로 돌려주면 모델이 이번 것도 된 줄 안다(ct 10-07 과 같은 계열)
        if (k && row?.payload?.fp && row.payload.fp !== fp) {
          idemKey = null;   // 남의 자리 — 아래 catch 가 지우지 않게
          throw err('CONFLICT', 'idempotency_key_reused', { hint: 'This idempotency_key was already used for a different request. Nothing was done. Use a new idempotency_key.' });
        }
        if (row?.payload?.status === 'done') {
          const out = { ok: true, ...row.payload.result, created: false, replayed: true };
          if (!k && !ct) out.hint = 'Nothing new was done (same request within 10 minutes). To do it again on purpose, pass a new idempotency_key.';
          if (external && !out.workspace) out.workspace = await grants.workspaceLabel(p.businessId).catch(() => null);
          audit(p, name, args, { ok: true, replayed: true, target_type: row.payload.target_type, target_id: row.payload.target_id });
          return external ? linkWorkspaceUrls(out, p.businessId) : out;
        }
        throw err('CONFLICT', 'in_progress', { retry_after_sec: 2 });
      }
      if (risk === 'MEDIUM' && !humanConfirmed) {
        const h = crypto.createHash('sha256').update(ct).digest('hex');
        const row = await store.get('agent_confirm', h);
        const okToken = row && row.payload?.grant === p.grantId && row.payload?.tool === name && row.payload?.fp === fp
          && (await store.consume('agent_confirm', h)) === 1;
        if (!okToken) throw err('PERMISSION_DENIED', 'confirmation_invalid');
      }
    }

    const actor = { kind: 'user', userId: p.userId, platformRole: p.platformRole, req: null,
      channel: { kind: 'agent', provider: p.provider, grant_id: p.grantId, client_id: p.clientId } };
    // 업무 사건 기록(work_events)의 주체 — 이 도구 실행 안에서 생긴 기록은 «AI 앱·Cue·서버 열쇠» 로 남는다(services/workEvents)
    const data = await require('../workEvents').withActor(actor, () => tool.handler(p, args, actor));
    const target = data?.chat_message ? { target_type: 'message', target_id: data.chat_message.message_id }
      : data?.draft ? { target_type: 'email_draft', target_id: data.draft.draft_id }
      : data?.task ? { target_type: 'task', target_id: data.task.task_id }
      // ★ note 는 메모 도구만 객체로 준다 — 문서 도구는 안내 **문자열** note 를 같이 돌려줘서, 이 줄이 문자열에
      //   걸리면 대상이 «task_comment / 워크스페이스 id» 로 남았다(Fable 행 5 D1, 2026-10-07 실측).
      : (data?.note && typeof data.note === 'object') ? { target_type: 'task_comment', target_id: data.note.note_id }
        : data?.interaction ? { target_type: 'client_interaction', target_id: data.interaction.interaction_id }
        : (data?.client?.client_id && data?.linked_existing !== undefined) ? { target_type: 'client', target_id: data.client.client_id }
          : data?.project_note ? { target_type: 'project_note', target_id: data.project_note.note_id }
            : data?.file ? { target_type: 'file', target_id: data.file.file_id }
              : data?.document ? { target_type: 'post', target_id: data.document.post_id }
                // 일정 — 없어서 agent.create_event 감사가 전부 «business» 로 남았다(Fable 59fba176 검증, 2026-10-07)
                : data?.event?.event_id ? { target_type: 'calendar_event', target_id: data.event.event_id }
                  : data?.project?.project_id && data?.created ? { target_type: 'project', target_id: data.project.project_id }
                    : data?.memo?.memo_id ? { target_type: 'qnote_session', target_id: data.memo.memo_id }
                      : data?.knowledge_item?.kb_id ? { target_type: 'KbDocument', target_id: data.knowledge_item.kb_id } : {};

    if (tool.write) {
      if (lockOnly) await store.del('agent_idem', idemKey).catch(() => {});
      else await store.update('agent_idem', idemKey, { status: 'done', fp: execFp, result: data, ...target }).catch(() => {});
      // Cue 카드·업무 묶음 실행(p.meter === false, provider cue 한정)은 계량하지 않는다 — 카드를 낸 /help 턴이 1회 계량했다.
      if (!(p.provider === 'cue' && p.meter === false) && !service && !p.serverRun) {
        const { recordUsage } = require('../cue_orchestrator');
        recordUsage(p.businessId, 'agent_tool', 'gpt-6-luna', 0, 0, { userId: p.userId }).catch((e) => console.warn('[agent usage]', e.message));
      }
    }
    if (!quiet) audit(p, name, args, { ok: true, ...target });
    if (isRunner && !tool.cueOnly && !p.serverRun) await cueRunner.noteUse(p, name, args, data).catch((e) => console.warn('[cue note]', e.message));
    // 외부 앱 응답에는 실제로 일한 워크스페이스를 싣는다(요청 ④) — 도구가 이미 workspace 를 실었으면(get_context) 덮지 않는다
    if (external) wsLabel = await grants.workspaceLabel(p.businessId).catch(() => null);
    // 외부 앱에 주는 화면 주소에는 이 연결의 워크스페이스(?ws=)를 싣는다 — 다른 워크스페이스를 보던 브라우저에서도 그 화면이 열리게(./linkWorkspace)
    if (external) return linkWorkspaceUrls(!(data && data.workspace) ? { ok: true, ...data, workspace: wsLabel } : { ok: true, ...data }, p.businessId);
    return { ok: true, ...data };
  } catch (e) {
    // 실패한 쓰기는 멱등 자리를 비운다 — 같은 요청을 고쳐 다시 보낼 수 있게
    //   단, «같은 요청이 지금 실행 중»(in_progress) 은 남의 자리다 — 지우면 동시 요청이 두 번 실행된다.
    //   다른 CONFLICT(초안이 이미 있음 등)는 이 요청이 실패한 것이라 자리를 비운다 — 안 그러면 사용자가 원인을 치운 뒤
    //   같은 요청을 다시 보내도 10분간 in_progress 로 막힌다(2026-10-04 M3-c create_mail_reply_draft).
    if (idemKey && !(e instanceof AgentError && e.code === 'CONFLICT' && e.message === 'in_progress')) await store.del('agent_idem', idemKey).catch(() => {});
    if (!(e instanceof AgentError)) console.error(`[agent ${name}] ${requestId}`, e.message);
    const out = envelope(e, requestId);
    if (!quiet) audit(p, name, args, { ok: false, code: out.error.code });
    // 실패에도 어느 워크스페이스에서 거절됐는지 — 해석 단계 거절은 이미 workspace:null 을 실었다
    //   (해석 거절·해석 전 실패에 workspace_id 가 있었으면 null — 기본을 실으면 «기본에서 거절» 로 읽힌다)
    if (external) {
      const unresolved = out.error?.workspace === null || (p === p0 && rawArgs && rawArgs.workspace_id != null);
      out.workspace = unresolved ? null : await grants.workspaceLabel(p.businessId).catch(() => null);
      if (!unresolved) return linkWorkspaceUrls(out, p.businessId);   // 거절에 실린 링크(초안이 이미 있음 등)도 같은 워크스페이스로
    }
    return out;
  }
}

module.exports = { runTool, proposeTool, riskOf, audit };
