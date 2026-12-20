// PC 의 AI 실행 프로그램(Claude Code) 한 번 띄우기 — 실행 줄 · 런타임 검사 · 결과 분류 (STAGE5_DESIGN §3-2~3-4)
//   ★ 플래그를 믿지 않는다 — 첫 init 줄의 도구·연결 목록이 Cue 밖을 하나라도 담으면 그 자리에서 끈다(unsupported_config).
//   ★ 종료 코드 0 을 성공으로 세지 않는다 — init 에서 planq-cue 가 connected 이고 Cue 도구가 있어야 시작한 것이다.
//   ★ 출력 원문은 이 PC 밖으로 보내지 않는다 — 서버에는 분류 이름(RESULTS)만.
//   ★ 열쇠(pqcl_)는 자식 프로세스 환경에 넣지 않는다 — 실행에 필요한 것은 cue.json(공개 id 머리)뿐.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const SERVER = 'planq-cue';
const TOOL_PREFIX = `mcp__${SERVER}__`;
const CLAIM_TOOL = `${TOOL_PREFIX}cue_claim_job`;
const FIXED_PROMPT = 'PlanQ Cue 대기열을 확인하고 처리해. 일감이 없으면 끝내.';
const RESULTS = ['ok', 'login_required', 'not_installed', 'connection_required', 'workspace_mismatch', 'unsupported_config', 'timeout', 'stopped', 'other'];
const REQUIRED_FLAGS = ['--tools', '--restricted', '--permission-prompts', '--strict-mcp-config', '--disable-slash-commands'];
const TIMEOUT_MS = 20 * 60 * 1000;
const KILL_GRACE_MS = 10 * 1000;
const INIT_WAIT_MS = 90 * 1000;   // 처음 init 줄까지 — 넘으면 끄고 other

function buildArgs({ mcpConfigPath, prompt = FIXED_PROMPT }) {
  return [
    '-p', prompt,
    '--output-format', 'stream-json', '--verbose', '--no-session-persistence',
    '--tools', '', '--restricted',
    '--strict-mcp-config', '--mcp-config', mcpConfigPath,
    '--allowedTools', `${TOOL_PREFIX}*`,
    '--permission-mode', 'manual', '--permission-prompts', 'none',
    '--disable-slash-commands',
  ];
}

// cue.json — MCP 연결 한 곳(Cue)만. 머리 X-PlanQ-Launcher 로 «이 프로그램이 띄운 실행» 을 서버가 직접 판정한다(§2-4)
function writeMcpConfig(file, { mcpUrl, publicId }) {
  const body = { mcpServers: { [SERVER]: { type: 'http', url: mcpUrl, headers: { 'X-PlanQ-Launcher': publicId } } } };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(body, null, 2), { mode: 0o600 });
  return file;
}

// 첫 init 줄 판정 — 순서: Cue 밖이 보이면 unsupported_config(새는 것) → Cue 연결 상태 → Cue 도구
function checkInit(e) {
  const tools = Array.isArray(e && e.tools) ? e.tools : [];
  const servers = Array.isArray(e && e.mcp_servers) ? e.mcp_servers : [];
  const foreignTools = tools.filter((t) => !String(t).startsWith(TOOL_PREFIX));
  const foreignServers = servers.filter((s) => s && s.name !== SERVER);
  if (foreignTools.length || foreignServers.length) {
    return { ok: false, result: 'unsupported_config', reason: 'foreign', foreign_tools: foreignTools.length, foreign_servers: foreignServers.length };
  }
  const cue = servers.find((s) => s && s.name === SERVER);
  if (!cue || cue.status !== 'connected') return { ok: false, result: 'connection_required', reason: cue ? `status_${cue.status}` : 'no_server' };
  if (!tools.includes(CLAIM_TOOL)) return { ok: false, result: 'connection_required', reason: 'no_cue_tools' };
  return { ok: true, tools: tools.length };
}

// 실행 중 Cue 밖 도구 부르기 — 이름만 본다
function foreignToolUse(e) {
  const content = e && e.message && Array.isArray(e.message.content) ? e.message.content : [];
  const t = content.find((c) => c && c.type === 'tool_use' && !String(c.name || '').startsWith(TOOL_PREFIX));
  return t ? String(t.name || '?') : null;
}

// 끝 결과 분류 — 원문은 이 함수 안에서만 본다
const LOGIN_RE = /(not logged in|please log ?in|\/login|invalid api key|authentication[_ ]error|oauth token (has )?expired|credit balance)/i;
const MISMATCH_RE = /cue_launcher_workspace_mismatch/;
function classifyEnd({ initOk, exitCode, resultEvent, stderrTail, sawText }) {
  const text = `${resultEvent ? JSON.stringify(resultEvent) : ''}\n${stderrTail || ''}\n${sawText || ''}`;
  if (MISMATCH_RE.test(text)) return 'workspace_mismatch';
  // 성공이 먼저 — 일감 본문(sawText)에 «/login» 같은 글이 있어도 성공은 성공(Fable 12-20 비차단 4)
  if (initOk && resultEvent && resultEvent.subtype === 'success' && !resultEvent.is_error) return 'ok';
  // 로그인 판정은 끝 결과 줄·stderr 에서만 본다(일감 글이 섞이는 sawText 제외)
  if (LOGIN_RE.test(`${resultEvent ? JSON.stringify(resultEvent) : ''}\n${stderrTail || ''}`)) return 'login_required';
  if (!initOk) return 'other';
  if (exitCode === 0 && !resultEvent) return 'other';
  return 'other';
}

// 최소 버전 — 필요한 플래그가 --help 에 다 있어야 한다(없으면 실행하지 않는다)
function checkVersion(claudePath, { timeoutMs = 15000 } = {}) {
  return new Promise((resolve) => {
    let out = '';
    let p;
    try { p = spawn(claudePath, ['--help'], { stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch { return resolve({ ok: false, result: 'not_installed' }); }
    const tm = setTimeout(() => { try { p.kill('SIGKILL'); } catch { /* 이미 끝남 */ } }, timeoutMs);
    p.on('error', () => { clearTimeout(tm); resolve({ ok: false, result: 'not_installed' }); });
    p.stdout.on('data', (c) => { out += c; });
    p.stderr.on('data', (c) => { out += c; });
    p.on('close', () => {
      clearTimeout(tm);
      const missing = REQUIRED_FLAGS.filter((f) => !out.includes(f));
      resolve(missing.length ? { ok: false, result: 'unsupported_config', reason: 'update_needed', missing } : { ok: true });
    });
  });
}

function childEnv(base = process.env) {
  const env = { ...base };
  for (const k of Object.keys(env)) if (/^PLANQ_|LAUNCHER_TOKEN|^ELECTRON_RUN_AS_NODE$/.test(k)) delete env[k];
  return env;
}

/**
 * 한 번 실행. stopSignal(AbortSignal) 이 오면 SIGTERM → 10초 → SIGKILL 하고 stopped.
 * @returns {Promise<{result, durationS, initReason?}>}
 */
function runOnce({ claudePath, mcpConfigPath, workDir, stopSignal, timeoutMs = TIMEOUT_MS, initWaitMs = INIT_WAIT_MS, onInit, prompt, killGraceMs = KILL_GRACE_MS }) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    fs.mkdirSync(workDir, { recursive: true });
    let p;
    let settled = false; let initOk = false; let forced = null; let resultEvent = null;
    let buf = ''; let stderrTail = ''; let sawText = '';
    let killTimer = null; let initTimer = null; let hardTimer = null;
    const finish = (result, extra = {}) => {
      if (settled) return; settled = true;
      clearTimeout(initTimer); clearTimeout(hardTimer); clearTimeout(killTimer);
      if (stopSignal) stopSignal.removeEventListener('abort', onAbort);
      resolve({ result: RESULTS.includes(result) ? result : 'other', durationS: Math.round((Date.now() - t0) / 1000), ...extra });
    };
    const kill = (why) => {
      if (forced) return; forced = why;
      try { p.kill('SIGTERM'); } catch { /* 이미 끝남 */ }
      killTimer = setTimeout(() => { try { p.kill('SIGKILL'); } catch { /* 이미 끝남 */ } }, killGraceMs);
    };
    const onAbort = () => kill('stopped');
    try {
      p = spawn(claudePath, buildArgs({ mcpConfigPath, prompt }), { cwd: workDir, env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    } catch { return finish('not_installed'); }
    p.on('error', (e) => finish(e && e.code === 'ENOENT' ? 'not_installed' : 'other'));
    if (stopSignal) { if (stopSignal.aborted) onAbort(); else stopSignal.addEventListener('abort', onAbort); }
    initTimer = setTimeout(() => { if (!initOk) kill('other'); }, initWaitMs);
    hardTimer = setTimeout(() => kill('timeout'), timeoutMs);
    let initReason;
    p.stdout.on('data', (c) => {
      buf += c;
      const lines = buf.split('\n'); buf = lines.pop();
      for (const line of lines) {
        let e; try { e = JSON.parse(line); } catch { continue; }
        if (e.type === 'system' && e.subtype === 'init' && !initOk && !forced) {
          const v = checkInit(e);
          if (onInit) { try { onInit(v); } catch { /* 표시용 */ } }
          if (!v.ok) { initReason = v.reason; kill(v.result); continue; }
          initOk = true;
        } else if (e.type === 'result') resultEvent = { subtype: e.subtype, is_error: !!e.is_error, result: typeof e.result === 'string' ? e.result.slice(0, 2000) : '' };
        else if (e.type === 'assistant' || e.type === 'user') {
          // 둘째 겹 — 계정 커넥터는 첫 init 뒤에 붙기도 한다(T5-9 실측: strict 없이 3번 중 1번만 init 에 보임).
          //   Cue 밖 도구를 부르려는 순간 끈다. 첫 겹은 --strict-mcp-config, 셋째 겹은 서버의 Cue 연결 scope.
          const bad = foreignToolUse(e);
          if (bad && !forced) { initReason = 'foreign_tool_use'; kill('unsupported_config'); continue; }
          sawText = (sawText + JSON.stringify(e).slice(0, 4000)).slice(-8000);
        }
      }
    });
    p.stderr.on('data', (c) => { stderrTail = (stderrTail + c).slice(-4000); });
    p.on('close', (code) => {
      if (forced) return finish(forced, initReason ? { initReason } : {});
      return finish(classifyEnd({ initOk, exitCode: code, resultEvent, stderrTail, sawText }));
    });
  });
}

module.exports = { SERVER, TOOL_PREFIX, CLAIM_TOOL, FIXED_PROMPT, RESULTS, REQUIRED_FLAGS, buildArgs, writeMcpConfig, checkInit, foreignToolUse, classifyEnd, checkVersion, runOnce, childEnv };
