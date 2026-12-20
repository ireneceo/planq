#!/usr/bin/env node
// 가짜 AI 실행 프로그램 — FAKECLAUDE_MODE 로 init 줄·끝을 고른다. 받은 인자·환경은 FAKECLAUDE_LOG 에 적는다.
'use strict';
const fs = require('fs');
const mode = process.env.FAKECLAUDE_MODE || 'good';
if (process.env.FAKECLAUDE_LOG) fs.writeFileSync(process.env.FAKECLAUDE_LOG, JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), envKeys: Object.keys(process.env) }));
if (process.argv.includes('--help')) {
  const flags = ['--tools', '--restricted', '--permission-prompts', '--strict-mcp-config', '--disable-slash-commands'];
  console.log((mode === 'old' ? flags.filter((f) => f !== '--restricted') : flags).join('\n'));
  process.exit(0);
}
const CUE = ['mcp__planq-cue__cue_claim_job', 'mcp__planq-cue__cue_list_jobs'];
const init = (tools, servers) => console.log(JSON.stringify({ type: 'system', subtype: 'init', tools, mcp_servers: servers, permissionMode: 'default' }));
const ok = [{ name: 'planq-cue', status: 'connected' }];
const end = (r) => { console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: r || 'done' })); process.exit(0); };
switch (mode) {
  case 'good': init(CUE, ok); setTimeout(() => end('ok'), 100); break;
  case 'foreign': init([...CUE, 'Bash'], ok); setInterval(() => {}, 1000); break;
  case 'foreignServer': init(CUE, [...ok, { name: 'claude.ai Gmail', status: 'connected' }]); setInterval(() => {}, 1000); break;
  case 'failed': init([], [{ name: 'planq-cue', status: 'failed' }]); setInterval(() => {}, 1000); break;
  case 'nocue': init(['mcp__planq-cue__get_context'], ok); setInterval(() => {}, 1000); break;
  case 'stubborn': init(CUE, ok); process.on('SIGTERM', () => {}); setInterval(() => {}, 1000); break;
  case 'lateForeign': init(CUE, ok); console.log(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__claude_ai_Gmail__send_message', input: {} }] } })); setInterval(() => {}, 1000); break;
  case 'cueToolUse': init(CUE, ok); console.log(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__planq-cue__cue_claim_job', input: {} }] } })); setTimeout(() => end('ok'), 100); break;
  case 'hang': init(CUE, ok); setInterval(() => {}, 1000); break;
  case 'noinit': setInterval(() => {}, 1000); break;
  case 'login': process.stderr.write('Invalid API key · Please run /login\n'); process.exit(1); break;
  case 'mismatch': init(CUE, ok); console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result: 'PERMISSION_DENIED cue_launcher_workspace_mismatch' })); process.exit(0); break;
  case 'exit0noresult': init(CUE, ok); process.exit(0); break;
  default: process.exit(3);
}
