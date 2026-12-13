#!/usr/bin/env node
// 맥 서명 인증서(.p12) 빌드 전 검사 — codemagic desktop-mac «서명 인증서 검사» 단계 (2026-12-01)
//
// 왜: 빌드 #1 이 electron-builder 안에서 «SecKeychainItemImport: MAC verification failed during PKCS12 import (wrong password?)»
//   로 26초 만에 멈췄다. 이 문구는 원인이 셋이라 로그만으로 못 가른다 —
//   ① CSC_LINK base64 복사가 꼬임  ② CSC_KEY_PASSWORD 가 p12 암호와 다름
//   ③ 암호는 맞는데 p12 가 요즘 방식(AES·SHA256 — OpenSSL 3 기본)으로 묶여 맥 security 가 못 읽음
// 그래서 빌드 앞에서 하나씩 재고 원인을 «[mac-p12] …» 한 줄로 찍는다. ③ 이면 같은 암호로 옛 방식(3DES·SHA1)으로 다시 묶어
//   CSC_LINK 를 그 파일 경로로 바꿔(Codemagic $CM_ENV) 빌드를 그대로 잇는다.
// 비밀값(암호·base64)은 찍지 않는다. 암호는 env 로만 openssl 에 넘긴다(-passin env:).
//
// 시험: node desktop/test/mac-p12-check.test.js (리눅스 — security 단계는 맥에서만)
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const say = (m) => console.log(`[mac-p12] ${m}`);
const fail = (m) => { console.error(`[mac-p12] ✗ ${m}`); process.exit(1); };

function findOpenssl() {
  const cands = ['/opt/homebrew/opt/openssl@3/bin/openssl', '/usr/local/opt/openssl@3/bin/openssl', 'openssl'];
  for (const c of cands) {
    const r = spawnSync(c, ['version'], { encoding: 'utf8' });
    if (r.status === 0) return { bin: c, version: r.stdout.trim(), v3: /^OpenSSL 3/.test(r.stdout) };
  }
  return null;
}

function run(bin, args, env, input) {
  const r = spawnSync(bin, args, { encoding: 'utf8', env: { ...process.env, ...env }, input });
  return { ok: r.status === 0, out: r.stdout || '', err: r.stderr || '' };
}

function main() {
  const link = String(process.env.CSC_LINK || '');
  const pass = process.env.CSC_KEY_PASSWORD;
  if (!link.trim()) fail('CSC_LINK 가 비어 있다 — Codemagic 그룹 planq_desktop_mac');
  if (pass === undefined || pass === '') fail('CSC_KEY_PASSWORD 가 비어 있다 — Codemagic 그룹 planq_desktop_mac');
  if (pass !== pass.trim()) say('주의: CSC_KEY_PASSWORD 앞뒤에 빈칸이 있다 — 붙여 넣을 때 따라 들어갔을 수 있음');

  // ① base64 → DER
  const b64 = link.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) fail('원인=복사 꼬임: CSC_LINK 에 base64 가 아닌 글자가 섞였다 — 맥 터미널에서 다시 복사해 넣기');
  const der = Buffer.from(b64, 'base64');
  if (der.length < 1000 || der[0] !== 0x30) fail(`원인=복사 꼬임: CSC_LINK 를 풀면 p12 파일이 아니다(${der.length}바이트) — 앞뒤가 잘렸거나 다른 글을 붙임`);
  say(`CSC_LINK 풀기 OK — p12 ${der.length}바이트`);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'planq-p12-'));
  const p12 = path.join(tmp, 'in.p12');
  fs.writeFileSync(p12, der, { mode: 0o600 });

  const ossl = findOpenssl();
  if (!ossl) fail('openssl 을 못 찾음 — 검사 못 함');
  say(`검사 도구 ${ossl.version}`);
  const env = { PLANQ_P12_PASS: pass };
  const base = ['pkcs12', '-in', p12, '-passin', 'env:PLANQ_P12_PASS'];

  // ② 암호 — openssl 로 열어 본다(OpenSSL 3 은 옛 RC2 묶음에 -legacy 가 필요)
  let legacyFlag = [];
  let r = run(ossl.bin, [...base, '-noout'], env);
  if (!r.ok && ossl.v3) {
    const r2 = run(ossl.bin, [...base, '-noout', '-legacy'], env);
    if (r2.ok) { r = r2; legacyFlag = ['-legacy']; }
  }
  if (!r.ok) {
    if (/mac verify (failure|error)|invalid password|bad decrypt/i.test(r.err)) fail('원인=암호 다름: CSC_KEY_PASSWORD 가 이 p12 의 암호와 다르다 (base64 는 정상) — .p12 내보낼 때 정한 암호를 다시 넣기');
    if (/asn1|not enough data|header too long|wrong tag|nested asn1/i.test(r.err)) fail('원인=복사 꼬임: CSC_LINK 가 중간에 잘렸거나 일부가 빠졌다 — 맥 터미널에서 다시 복사해 넣기');
    fail(`원인=p12 를 못 엶:${r.err.split('\n').filter(Boolean).slice(0, 2).join(' / ')}`);
  }
  say('암호 OK — openssl 로 열림');

  // ③ 안의 인증서·열쇠
  const certs = run(ossl.bin, [...base, ...legacyFlag, '-nokeys', '-clcerts'], env);
  const x = run(ossl.bin, ['x509', '-noout', '-subject', '-enddate'], {}, certs.out);
  if (!x.ok) fail('p12 안에 인증서가 없다 — 키체인에서 «인증서» 를 골라 내보내야 한다');
  const subject = (x.out.match(/subject=\s*(.*)/) || [])[1] || '';
  const end = (x.out.match(/notAfter=\s*(.*)/) || [])[1] || '';
  say(`인증서: ${subject} · 만료 ${end}`);
  if (!/Developer ID Application/.test(subject)) fail('원인=다른 인증서: «Developer ID Application» 이 아니다 — 키체인에서 그 인증서를 골라 다시 내보내기');
  if (end && new Date(end) < new Date()) fail('원인=만료된 인증서');
  const key = run(ossl.bin, [...base, ...legacyFlag, '-nocerts', '-nodes'], env);
  if (!/PRIVATE KEY/.test(key.out)) fail('원인=열쇠 없음: p12 에 개인 키가 없다 — 키체인에서 인증서를 펼쳐 열쇠와 함께 내보내기');
  say('개인 키 OK');

  // ④ 맥 security 가 읽는가 (electron-builder 가 실제로 쓰는 길) — 맥에서만
  if (process.platform !== 'darwin') { say('맥이 아니라 security 가져오기 시험은 건너뜀'); return finish(tmp, null); }
  const kc = path.join(tmp, 'check.keychain');
  run('security', ['create-keychain', '-p', 'planq-check', kc]);
  const imp = (file) => run('security', ['import', file, '-k', kc, '-P', pass, '-T', '/usr/bin/codesign'], {});
  let im = imp(p12);
  if (im.ok) { say('맥 키체인 가져오기 OK'); checkTrust(kc); return finish(tmp, null, kc); }
  if (!/MAC verification failed|wrong password/i.test(im.err)) fail(`맥 키체인 가져오기 실패: ${im.err.trim().split('\n')[0]}`);

  // 암호는 openssl 로 맞았는데 security 만 «wrong password» — 요즘 방식 묶음. 같은 암호로 옛 방식으로 다시 묶는다
  say('원인=p12 묶음 방식: 암호는 맞는데 요즘 방식(AES·SHA256)이라 맥 security 가 못 읽음 → 같은 암호로 옛 방식(3DES·SHA1)으로 다시 묶어 진행');
  const legacy = repack(ossl, p12, tmp, env, legacyFlag);
  im = imp(legacy);
  if (!im.ok) fail(`다시 묶은 p12 도 맥 키체인 가져오기 실패: ${im.err.trim().split('\n')[0]}`);
  say('다시 묶은 p12 맥 키체인 가져오기 OK');
  checkTrust(kc);
  return finish(tmp, legacy, kc);
}

// ⑤ 신뢰 사슬 — 빌드 #4(12-13)가 «1 identities found · 0 valid (CSSMERR_TP_NOT_TRUSTED)» 로 멈춤:
//   빌드 맥에 Apple «Developer ID Certification Authority» 중간 인증서가 없어 사슬이 끊김.
//   electron-builder 는 임시 키체인을 사용자 검색 목록에 넣고 find-identity -v 로 고른다 → 사슬은 검색 목록(로그인 키체인)에서 찾는다.
//   그래서 Apple 공개 중간 인증서(G2·옛 G1)를 받아 지문을 맞춰 본 뒤 로그인 키체인(+ 되면 System)에 넣고, 같은 방식으로 «valid» 를 잰다.
const APPLE_INTERMEDIATES = [
  { name: 'Developer ID CA G2', url: 'https://www.apple.com/certificateauthority/DeveloperIDG2CA.cer',
    sha256: 'F16CD3C54C7F83CEA4BF1A3E6A0819C8AAA8E4A1528FD144715F350643D2DF3A' },
  { name: 'Developer ID CA (G1)', url: 'https://www.apple.com/certificateauthority/DeveloperIDCA.cer',
    sha256: '7AFC9D01A62F03A2DE9637936D4AFE68090D2DE18D03F29C88CFB0B1BA63587F' },
];
function installIntermediates(dir) {
  const login = path.join(os.homedir(), 'Library', 'Keychains', 'login.keychain-db');
  for (const c of APPLE_INTERMEDIATES) {
    const f = path.join(dir, c.sha256.slice(0, 8) + '.cer');
    const dl = run('curl', ['-fsSL', '--retry', '3', '-o', f, c.url], {});
    if (!dl.ok) fail(`Apple 중간 인증서(${c.name}) 내려받기 실패: ${dl.err.trim().split('\n')[0]}`);
    const got = require('crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex').toUpperCase();
    if (got !== c.sha256) fail(`Apple 중간 인증서(${c.name}) 지문이 다르다 — 받지 않음 (${got.slice(0, 16)}…)`);
    const a = run('security', ['import', f, '-k', login], {});
    const already = /already exists/i.test(a.err);
    if (!a.ok && !already) say(`주의: ${c.name} 로그인 키체인에 못 넣음 — ${a.err.trim().split('\n')[0]}`);
    const sys = run('sudo', ['-n', 'security', 'add-certificates', '-k', '/Library/Keychains/System.keychain', f], {});
    say(`${c.name}: 로그인 키체인 ${a.ok ? '넣음' : already ? '이미 있음' : '실패'} · System ${sys.ok || /already/i.test(sys.err) ? '있음' : '못 넣음(괜찮음)'}`);
  }
}
function checkTrust(kc) {
  const before = run('security', ['find-identity', '-v', '-p', 'codesigning', kc], {});
  const list = run('security', ['list-keychains', '-d', 'user'], {});
  const cur = list.out.split('\n').map((l) => l.trim().replace(/^"|"$/g, '')).filter(Boolean);
  run('security', ['list-keychains', '-d', 'user', '-s', kc, ...cur], {});   // electron-builder 와 같은 자리에서 잰다
  installIntermediates(path.dirname(kc));
  const after = run('security', ['find-identity', '-v', '-p', 'codesigning', kc], {});
  run('security', ['list-keychains', '-d', 'user', '-s', ...cur], {});
  const valid = /Developer ID Application/.test(after.out) && !/0 valid identities found/.test(after.out);
  say(`서명 신원(중간 인증서 넣기 전): ${(before.out.match(/\d+ valid identities found/) || ['?'])[0]} → 넣은 뒤: ${(after.out.match(/\d+ valid identities found/) || ['?'])[0]}`);
  if (!valid) {
    const why = run('security', ['find-identity', '-p', 'codesigning', kc], {}).out.match(/CSSMERR_\w+/);
    fail(`원인=신뢰 사슬: Developer ID Application 인증서가 «유효» 로 안 잡힘${why ? ` (${why[0]})` : ''} — 키체인에서 인증서가 «이 인증서는 유효합니다» 인지 확인`);
  }
  say('서명 신원 유효 — Developer ID Application');
}

function repack(ossl, p12, tmp, env, legacyFlag) {
  const pem = path.join(tmp, 'all.pem');
  const out = path.join(tmp, 'legacy.p12');
  const a = run(ossl.bin, ['pkcs12', '-in', p12, '-passin', 'env:PLANQ_P12_PASS', ...legacyFlag, '-nodes', '-out', pem], env);
  if (!a.ok) fail(`다시 묶기 실패(풀기): ${a.err.trim().split('\n')[0]}`);
  fs.chmodSync(pem, 0o600);
  const b = run(ossl.bin, ['pkcs12', '-export', '-in', pem, '-out', out, '-passout', 'env:PLANQ_P12_PASS',
    '-keypbe', 'PBE-SHA1-3DES', '-certpbe', 'PBE-SHA1-3DES', '-macalg', 'sha1'], env);
  fs.rmSync(pem, { force: true });
  if (!b.ok) fail(`다시 묶기 실패(묶기): ${b.err.trim().split('\n')[0]}`);
  return out;
}

function finish(tmp, replacement, kc) {
  if (kc) run('security', ['delete-keychain', kc]);
  fs.rmSync(path.join(tmp, 'in.p12'), { force: true });
  if (replacement) {
    // 다음 단계(electron-builder)는 CSC_LINK 를 파일 경로로도 받는다
    const cmEnv = process.env.CM_ENV;
    if (cmEnv) {
      fs.appendFileSync(cmEnv, `CSC_LINK=${replacement}\n`);
      say(`CSC_LINK → 다시 묶은 파일로 바꿈(다음 단계부터)`);
    } else {
      say(`다시 묶은 파일: ${replacement} (CM_ENV 없음 — 직접 CSC_LINK 로 넘길 것)`);
    }
    if (process.env.PLANQ_P12_OUT) fs.copyFileSync(replacement, process.env.PLANQ_P12_OUT);
  } else {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  say('PASS — 서명 인증서 준비됨');
}

if (require.main === module) main();
module.exports = { repack };
