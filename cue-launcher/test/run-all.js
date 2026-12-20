// 프로그램 단위 시험 — Electron 없이(runner · agent · contract 모양). node test/run-all.js
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const runner = require('../src/runner');
const { Agent } = require('../src/agent');
const { findClaude } = require('../src/findClaude');

let pass = 0; let fail = 0;
const ok = (n, c, x = '') => { if (c) { pass += 1; console.log(`✓ ${n}`); } else { fail += 1; console.log(`✗ ${n} ${x}`); } };
const FAKE = path.join(__dirname, 'fake-claude.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-launcher-test-'));
const mcp = runner.writeMcpConfig(path.join(tmp, 'cue.json'), { mcpUrl: 'http://127.0.0.1:1/agent/mcp', publicId: 'pql_test' });
const run = (mode, extra = {}) => {
  process.env.FAKECLAUDE_MODE = mode;
  return runner.runOnce({ claudePath: FAKE, mcpConfigPath: mcp, workDir: path.join(tmp, 'work'), killGraceMs: 400, initWaitMs: 1500, ...extra });
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // ── 실행 줄 ──
  const log = path.join(tmp, 'args.json');
  process.env.FAKECLAUDE_LOG = log;
  process.env.PLANQ_LAUNCHER_TOKEN = 'pqcl_should_not_leak';
  let r = await run('good');
  const seen = JSON.parse(fs.readFileSync(log, 'utf8'));
  delete process.env.FAKECLAUDE_LOG; delete process.env.PLANQ_LAUNCHER_TOKEN;
  const want = runner.buildArgs({ mcpConfigPath: mcp });
  ok('실행 줄 = 설계 §3-2 그대로', JSON.stringify(seen.argv) === JSON.stringify(want), JSON.stringify(seen.argv));
  for (const f of ['--tools', '--restricted', '--strict-mcp-config', '--no-session-persistence', '--disable-slash-commands', '--permission-prompts']) ok(`실행 줄에 ${f}`, seen.argv.includes(f));
  ok('--tools 값은 빈 문자열', seen.argv[seen.argv.indexOf('--tools') + 1] === '');
  ok('허용 도구 = mcp__planq-cue__* 하나', seen.argv[seen.argv.indexOf('--allowedTools') + 1] === 'mcp__planq-cue__*');
  ok('--bare·--safe-mode·mcp add 안 씀', !seen.argv.some((a) => ['--bare', '--safe-mode', 'mcp', 'add'].includes(a)));
  ok('작업 폴더 = 전용 빈 폴더', seen.cwd === path.join(tmp, 'work'));
  ok('자식 환경에 PLANQ_* 열쇠 없음', !seen.envKeys.some((k) => /^PLANQ_/.test(k)));
  ok('cue.json 은 planq-cue 하나 + 공개 id 머리', (() => { const j = JSON.parse(fs.readFileSync(mcp, 'utf8')); return Object.keys(j.mcpServers).join() === 'planq-cue' && j.mcpServers['planq-cue'].headers['X-PlanQ-Launcher'] === 'pql_test'; })());
  // 결과 분류 — 성공이 먼저(일감 글에 «/login» 이 섞여도 성공) · 로그인 판정은 결과 줄·stderr 에서만 (Fable 12-20 비차단 4)
  const succ = { type: 'result', subtype: 'success', is_error: false };
  ok('분류: 성공 + 일감 글에 /login·credit balance → ok', runner.classifyEnd({ initOk: true, exitCode: 0, resultEvent: succ, stderrTail: '', sawText: 'see /login page; credit balance' }) === 'ok');
  ok('분류: stderr 로그인 안내 → login_required', runner.classifyEnd({ initOk: true, exitCode: 1, resultEvent: null, stderrTail: 'Not logged in · Please run /login', sawText: '' }) === 'login_required');
  ok('분류: 일감 글에만 /login + 실패 → other', runner.classifyEnd({ initOk: true, exitCode: 1, resultEvent: { type: 'result', subtype: 'error_during_execution', is_error: true }, stderrTail: '', sawText: 'go to /login' }) === 'other');
  ok('cue.json 권한 600', (fs.statSync(mcp).mode & 0o777) === 0o600, (fs.statSync(mcp).mode & 0o777).toString(8));
  ok('정상 → ok', r.result === 'ok', JSON.stringify(r));

  // ── 런타임 검사(init) ──
  let t0 = Date.now(); r = await run('foreign');
  ok('Cue 밖 도구(Bash) 보이면 바로 끔 → unsupported_config', r.result === 'unsupported_config' && Date.now() - t0 < 3000, JSON.stringify(r));
  r = await run('foreignServer');
  ok('Cue 밖 연결(계정 커넥터) 보이면 → unsupported_config', r.result === 'unsupported_config', JSON.stringify(r));
  r = await run('failed');
  ok('planq-cue 인증 전(failed) → connection_required', r.result === 'connection_required', JSON.stringify(r));
  r = await run('nocue');
  ok('Cue 도구 없는 연결(Cue 칸 안 고름) → connection_required', r.result === 'connection_required', JSON.stringify(r));
  r = await run('lateForeign');
  ok('init 뒤 Cue 밖 도구 부르기(늦게 붙은 커넥터) → 바로 끔 unsupported_config', r.result === 'unsupported_config' && r.initReason === 'foreign_tool_use', JSON.stringify(r));
  r = await run('cueToolUse');
  ok('대조군: Cue 도구 부르기는 그대로 → ok', r.result === 'ok', JSON.stringify(r));
  r = await run('exit0noresult');
  ok('종료 코드 0 이어도 결과 없으면 성공 아님 → other', r.result === 'other', JSON.stringify(r));
  r = await run('noinit');
  ok('init 이 안 오면 끄고 other', r.result === 'other', JSON.stringify(r));
  r = await run('login');
  ok('로그인 안 됨 → login_required', r.result === 'login_required', JSON.stringify(r));
  r = await run('mismatch');
  ok('워크스페이스 불일치 → workspace_mismatch', r.result === 'workspace_mismatch', JSON.stringify(r));
  r = await run('hang', { timeoutMs: 800 });
  ok('시간 한도 → timeout', r.result === 'timeout', JSON.stringify(r));
  {
    const ac = new AbortController();
    const p = run('stubborn', { stopSignal: ac.signal });
    await sleep(400); t0 = Date.now(); ac.abort();
    r = await p;
    ok('중지 → SIGTERM 무시해도 유예 뒤 SIGKILL → stopped', r.result === 'stopped' && Date.now() - t0 < 2500, `${JSON.stringify(r)} ${Date.now() - t0}ms`);
  }
  r = await runner.runOnce({ claudePath: path.join(tmp, 'nope'), mcpConfigPath: mcp, workDir: path.join(tmp, 'work') });
  ok('프로그램 없음 → not_installed', r.result === 'not_installed', JSON.stringify(r));
  process.env.FAKECLAUDE_MODE = 'old';
  let v = await runner.checkVersion(FAKE);
  ok('필요한 플래그 없는 옛 버전 → 실행 안 함(update_needed)', !v.ok && v.reason === 'update_needed', JSON.stringify(v));
  process.env.FAKECLAUDE_MODE = 'good';
  v = await runner.checkVersion(FAKE);
  ok('필요한 플래그 다 있으면 통과', v.ok === true, JSON.stringify(v));
  ok('checkInit 대조군: 정상 init 은 통과', runner.checkInit({ tools: ['mcp__planq-cue__cue_claim_job'], mcp_servers: [{ name: 'planq-cue', status: 'connected' }] }).ok === true);
  ok('찾기: 고른 경로가 실행 파일이면 그것', findClaude({ chosen: FAKE, home: tmp, env: { PATH: '' } }) === FAKE);
  ok('찾기: 아무 데도 없으면 null', findClaude({ home: tmp, env: { PATH: '' }, system: false }) === null);

  // ── 고리(가짜 서버) ──
  const srv = { wake: 0, ack: 0, stop: 0, stopAck: 0, status: 'ok', waiters: [], rans: [], stops: 0 };
  const flush = () => { const w = srv.waiters.splice(0); w.forEach((f) => f()); };
  const fake = {
    wait: ({ ack, stopAck, signal }) => new Promise((resolve) => {
      srv.calls = (srv.calls || 0) + 1;
      if (srv.status === 'unauthorized') return resolve({ kind: 'unauthorized' });
      if (srv.status === 'pending') return resolve({ kind: 'pending' });
      srv.ack = Math.max(srv.ack, ack); srv.stopAck = Math.max(srv.stopAck, stopAck);
      const answer = () => {
        const d = {};
        if (srv.stop > srv.stopAck) d.stop = { seq: srv.stop };
        if (srv.wake > srv.ack) d.wake = { seq: srv.wake, reason: 'job' };
        return (d.wake || d.stop) ? d : null;
      };
      const now = answer();
      if (now) return resolve({ kind: 'ok', data: { ...now, retry_after: 0 } });
      const f = () => resolve({ kind: 'ok', data: { ...(answer() || {}), retry_after: 0 } });
      srv.waiters.push(f);
      if (signal) signal.addEventListener('abort', () => resolve({ kind: 'network', aborted: true }));
    }),
    ran: async (result) => { srv.rans.push(result); return { kind: 'ok' }; },
    stop: async () => { srv.stops += 1; return { kind: 'ok' }; },
  };
  let runs = 0; let aborted = 0; let release = null;
  const runJob = ({ stopSignal }) => new Promise((resolve) => {
    runs += 1;
    const done = (res) => { release = null; resolve({ result: res, durationS: 1 }); };
    release = () => done('ok');
    stopSignal.addEventListener('abort', () => { aborted += 1; done('stopped'); });
  });
  const a = new Agent({ contract: fake, runJob, sleep: (ms) => sleep(Math.min(ms, 20)) });
  a.start();
  await sleep(50);
  ok('고리: 깨움 없으면 실행 0', runs === 0);
  srv.wake += 1; flush(); await sleep(80);
  ok('고리: 깨움 → 실행 1', runs === 1 && a.state === 'running', `${runs} ${a.state}`);
  srv.wake += 1; flush(); await sleep(80);
  ok('고리: 하는 중 깨움 → 아직 두 번째 실행 안 함', runs === 1, String(runs));
  { const c0 = srv.calls; await sleep(200); ok('고리: 하는 중 받은 깨움을 ack — 쉬지 않고 묻지 않음(200ms 동안 ≤3번)', srv.calls - c0 <= 3, `${srv.calls - c0}번`); }
  release(); await sleep(120);
  ok('고리: 끝나면 한 번 더 → 실행 2', runs === 2, String(runs));
  release(); await sleep(120);
  ok('고리: 더 깨움 없으면 멈춤(실행 2 그대로)', runs === 2 && a.state === 'idle', `${runs} ${a.state}`);
  ok('고리: 결과 2번 알림', srv.rans.length === 2 && srv.rans.every((x) => x === 'ok'), srv.rans.join());
  srv.wake += 1; flush(); await sleep(80);
  srv.stop += 1; srv.ack = srv.wake; flush(); await sleep(120);
  ok('고리: 하는 중 중지 신호 → 실행 끔(stopped)', aborted === 1 && srv.rans[srv.rans.length - 1] === 'stopped', `${aborted} ${srv.rans.join()}`);
  await sleep(120);
  ok('고리: 중지 뒤 빈 실행 없음', runs === 3, String(runs));
  await a.stopAll();
  ok('고리: 메뉴 [중지] → 서버 stop 호출', srv.stops === 1);
  srv.status = 'unauthorized'; a.kick(); await sleep(80);
  ok('고리: 401 → 짝 끊김 상태 · 고리 멈춤', a.state === 'unpaired' && a.alive === false, a.state);
  const b = new Agent({ contract: { ...fake, wait: async () => ({ kind: 'pending' }) }, runJob, sleep: () => sleep(5) });
  b.start(); await sleep(40); b.stopLoop();
  ok('고리: 확인 전(403 pending) → «PlanQ 에서 [맞아요]» 상태', b.state === 'awaiting_confirm', b.state);
  const c = new Agent({ contract: { ...fake, wait: async () => ({ kind: 'network' }) }, runJob, sleep: () => sleep(5) });
  c.start(); await sleep(40); c.stopLoop();
  ok('고리: 서버 안 닿음 → offline + 물러서기', c.state === 'offline' && c.backoff >= 2, `${c.state} ${c.backoff}`);

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${pass} 통과 / ${fail} 실패`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
