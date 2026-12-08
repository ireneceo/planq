// 서버 실패 문구 영어판 회귀 — 라우트·미들웨어의 한국어 실패 문구가 전부 middleware/errorLocale 표에 걸리는가.
//   2026-12-08 외국인 사용성 P2 (docs/FOREIGN_USER_AUDIT_2026-12-08.md). 사용: node scripts/check-error-locale.js
//   새 한국어 실패 문구를 쓰면 이 검사가 실패한다 → 표에 영어 한 줄을 더한다.
const fs = require('fs');
const path = require('path');
const { translateKo, localizeBody } = require('../middleware/errorLocale');
const ROOT = path.join(__dirname, '..');
const files = [];
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p);
  }
})(path.join(ROOT, 'routes'));
for (const f of fs.readdirSync(path.join(ROOT, 'middleware'))) if (f.endsWith('.js') && f !== 'errorLocale.js') files.push(path.join(ROOT, 'middleware', f));
// 관리자 전용·사람에게 안 보이는 것(진단 메일 본문)은 뺀다
const SKIP = [/^\[자가진단/, /^고객에게 발송하기 전 미리보기입니다/];
const found = new Map();
for (const f of files) {
  fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
    if (/^\s*\/\//.test(l)) return;
    const idx = Math.max(l.indexOf('errorResponse('), l.indexOf('message:'), l.indexOf('message ='));
    if (idx < 0) return;
    const seg = l.slice(idx);
    const m = /(['"`])((?:(?!\1).)*[가-힣](?:(?!\1).)*)\1/.exec(seg);
    if (!m || seg.slice(0, m.index).includes('//')) return;
    // 템플릿 값은 예시 값으로
    const s = m[2].replace(/\$\{[^}]+\}/g, (x) => (/MB|limit/i.test(x) ? '25' : /MAX|id/i.test(x) ? '7' : 'Google'));
    if (SKIP.some((re) => re.test(s))) return;
    if (!found.has(s)) found.set(s, `${path.relative(ROOT, f)}:${i + 1}`);
  });
}
let fail = 0;
for (const [s, where] of found) {
  const en = translateKo(s);
  if (!en || /[가-힣]/.test(en)) { fail++; console.log(`FAIL ${where}  «${s.slice(0, 90)}»`); }
}
// 대조군 — 한국어 사용자·성공 응답·message_en 우선·모르는 문장은 그대로
const ko = localizeBody({ user: { language: 'ko' } }, { success: false, message: '태그 이름을 입력하세요' }).message;
const en = localizeBody({ user: { language: 'en' } }, { success: false, message: '태그 이름을 입력하세요' }).message;
const ok = localizeBody({ user: { language: 'en' } }, { success: true, message: '태그 이름을 입력하세요' }).message;
const pref = localizeBody({ user: { language: 'en' } }, { success: false, message: '멤버 수 한도 초과', message_en: 'Member limit exceeded' }).message;
const hdr = localizeBody({ headers: { 'accept-language': 'en-US,en;q=0.9' } }, { success: false, message: '태그 이름을 입력하세요' }).message;
const checks = [
  ['한국어 사용자는 그대로', ko === '태그 이름을 입력하세요'],
  ['영어 사용자는 영어', en === 'Enter a tag name.'],
  ['성공 응답은 안 건드림', ok === '태그 이름을 입력하세요'],
  ['message_en 우선', pref === 'Member limit exceeded'],
  ['로그인 전 브라우저 언어', hdr === 'Enter a tag name.'],
];
for (const [name, pass] of checks) { if (!pass) fail++; console.log(`${pass ? 'PASS' : 'FAIL'} ${name}`); }
console.log(fail ? `실패 ${fail}` : `전부 통과 (문구 ${found.size}개 + 대조 ${checks.length})`);
process.exit(fail ? 1 : 0);
