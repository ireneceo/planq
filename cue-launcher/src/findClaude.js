// Finder 에서 연 앱은 셸 PATH 를 모른다 — 흔한 설치 자리를 차례로 본다(§3-1). 못 찾으면 직원이 고른 경로를 쓴다.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

function candidates(home = os.homedir(), env = process.env, { system = true } = {}) {
  const list = [
    path.join(home, '.local/bin/claude'),
    path.join(home, '.claude/local/claude'),
    ...(system ? ['/opt/homebrew/bin/claude', '/usr/local/bin/claude'] : []),
    path.join(home, '.npm-global/bin/claude'),
    path.join(home, '.volta/bin/claude'),
  ];
  const nvm = path.join(home, '.nvm/versions/node');
  try { for (const v of fs.readdirSync(nvm).sort().reverse()) list.push(path.join(nvm, v, 'bin/claude')); } catch { /* nvm 없음 */ }
  for (const dir of String(env.PATH || '').split(path.delimiter)) if (dir) list.push(path.join(dir, 'claude'));
  return [...new Set(list)];
}

function isExec(p) { try { fs.accessSync(p, fs.constants.X_OK); return fs.statSync(p).isFile(); } catch { return false; } }

function findClaude({ chosen, home, env, system } = {}) {
  if (chosen && isExec(chosen)) return chosen;
  return candidates(home, env, { system }).find(isExec) || null;
}

module.exports = { findClaude, candidates };
