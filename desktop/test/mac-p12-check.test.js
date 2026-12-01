#!/usr/bin/env node
// mac-p12-check.js 시험 (리눅스 — 맥 security 단계 빼고). node desktop/test/mac-p12-check.test.js
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'mac-p12-check.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p12test-'));
const sh = (args, input) => spawnSync('openssl', args, { encoding: 'utf8', input, cwd: tmp });

function makeP12(name, cn, pass, extra = []) {
  sh(['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'k.pem', '-out', 'c.pem', '-days', '30', '-subj', `/CN=${cn}/OU=H2HW8BHXNW`]);
  const r = sh(['pkcs12', '-export', '-in', 'c.pem', '-inkey', 'k.pem', '-out', name, '-passout', `pass:${pass}`, ...extra]);
  if (r.status !== 0) throw new Error(r.stderr);
  return fs.readFileSync(path.join(tmp, name)).toString('base64');
}
const runCheck = (link, pass) => {
  const r = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8', env: { ...process.env, CSC_LINK: link, CSC_KEY_PASSWORD: pass, CM_ENV: '' } });
  return { code: r.status, text: r.stdout + r.stderr };
};

const DEV = 'Developer ID Application: Test Co (H2HW8BHXNW)';
const modern = makeP12('modern.p12', DEV, 'pw-정답 1');
const legacy = makeP12('legacy.p12', DEV, 'pw-정답 1', ['-keypbe', 'PBE-SHA1-3DES', '-certpbe', 'PBE-SHA1-3DES', '-macalg', 'sha1']);
const other = makeP12('other.p12', 'Apple Development: Someone', 'x');

const cases = [
  ['요즘 방식 + 맞는 암호 → PASS', runCheck(modern, 'pw-정답 1'), 0, /PASS/],
  ['옛 방식 + 맞는 암호 → PASS', runCheck(legacy, 'pw-정답 1'), 0, /PASS/],
  ['줄바꿈 섞인 base64 → PASS', runCheck(modern.replace(/(.{64})/g, '$1\n'), 'pw-정답 1'), 0, /PASS/],
  ['틀린 암호 → 원인=암호 다름', runCheck(modern, 'pw-틀림'), 1, /원인=암호 다름/],
  ['틀린 암호(옛 방식) → 원인=암호 다름', runCheck(legacy, 'nope'), 1, /원인=암호 다름/],
  ['반쪽만 복사 → 원인=복사 꼬임 또는 못 엶', runCheck(modern.slice(0, Math.floor(modern.length / 2)), 'pw-정답 1'), 1, /원인=복사 꼬임/],
  ['base64 아닌 글자 → 원인=복사 꼬임', runCheck(modern + ' …"', 'pw-정답 1'), 1, /원인=복사 꼬임/],
  ['다른 글 → 원인=복사 꼬임', runCheck(Buffer.from('hello world '.repeat(200)).toString('base64'), 'x'), 1, /원인=복사 꼬임/],
  ['Developer ID 아님 → 원인=다른 인증서', runCheck(other, 'x'), 1, /원인=다른 인증서/],
  ['빈 암호 → 멈춤', runCheck(modern, ''), 1, /CSC_KEY_PASSWORD 가 비어/],
];
let ok = true;
for (const [label, r, code, re] of cases) {
  const pass = r.code === code && re.test(r.text);
  if (/암호 다름|PASS/.test(label) && /pw-정답|pw-틀림/.test(r.text)) { console.log(`✗ 암호가 로그에 찍힘: ${label}`); ok = false; }
  console.log(`${pass ? '✓' : '✗'} ${label}${pass ? '' : `\n   code=${r.code}\n${r.text}`}`);
  ok = ok && pass;
}

// 다시 묶기 — 요즘 방식 → 옛 방식(3DES·SHA1), 같은 암호로 열림
const { repack } = require(SCRIPT);
process.env.PLANQ_P12_PASS = 'pw-정답 1';
const out = repack({ bin: 'openssl' }, path.join(tmp, 'modern.p12'), tmp, { PLANQ_P12_PASS: 'pw-정답 1' }, []);
const info = sh(['pkcs12', '-in', out, '-info', '-noout', '-passin', 'pass:pw-정답 1']);
const rp = info.status === 0 && /MAC: sha1/i.test(info.stderr + info.stdout) && /TripleDES|3DES|des-ede3/i.test(info.stderr + info.stdout);
console.log(`${rp ? '✓' : '✗'} 다시 묶기 → sha1 MAC · 3DES${rp ? '' : `\n${info.stderr}`}`);
const modernInfo = sh(['pkcs12', '-in', path.join(tmp, 'modern.p12'), '-info', '-noout', '-passin', 'pass:pw-정답 1']);
console.log(`  (대조: 요즘 방식 원본 = ${(modernInfo.stderr.match(/MAC: \S+/) || ['?'])[0]})`);
ok = ok && rp;

fs.rmSync(tmp, { recursive: true, force: true });
console.log(ok ? 'mac-p12-check test PASS' : 'mac-p12-check test FAIL');
process.exit(ok ? 0 : 1);
