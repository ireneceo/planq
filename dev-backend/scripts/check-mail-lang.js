// 메일 언어 회귀 — 영어 받는 사람 메일에 한글 0, 한국어 메일은 종전 그대로(한글 있음).
//   2026-12-08 외국인 사용성 점검 P0-4·5·6 (docs/FOREIGN_USER_AUDIT_2026-12-08.md). 보내지 않고 HTML 만 만든다.
//   사용: node scripts/check-mail-lang.js
const T = require('../services/emailService')._mailLangTest;
const HANGUL = /[가-힣]/;
const strip = (h) => h.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[\s\S]*?-->/g, '');
const cases = [
  ['reset', (l) => T.passwordResetEmailHtml({ name: 'Ann', resetUrl: 'https://x/r', ttlMinutes: 60, lang: l })],
  ['verify', (l) => T.signupVerifyEmailHtml({ name: 'Ann', verifyUrl: 'https://x/v', ttlHours: 72, lang: l })],
  ['code', (l) => T.verificationCodeEmailHtml({ code: '123456', ttlMinutes: 10, userName: 'Ann', lang: l })],
  ['invite-member', (l) => T.inviteEmailHtml({ workspaceName: 'Acme', inviterName: 'Bob', targetName: 'Ann', kind: 'workspace_member', inviteUrl: 'https://x/i', message: 'hi', lang: l })],
  ['invite-client', (l) => T.inviteEmailHtml({ workspaceName: 'Acme', inviterName: 'Bob', kind: 'workspace_client', inviteUrl: 'https://x/i', lang: l })],
  ['invite-project', (l) => T.inviteEmailHtml({ workspaceName: 'Acme', inviterName: 'Bob', kind: 'project', contextName: 'Site', inviteUrl: 'https://x/i', lang: l })],
  ['billing-usd-card', (l) => T.billingInstructionEmailHtml({ kind: 'plan', workspaceName: 'Acme', itemName: 'Basic', cycle: 'monthly', amount: 39, currency: 'USD', paymentId: 9, configured: false, lang: l })],
  ['billing-krw-addon', (l) => T.billingInstructionEmailHtml({ kind: 'addon', workspaceName: 'Acme', itemName: 'Extra member', quantity: 2, daysRemain: 15, amount: 4900, currency: 'KRW', paymentId: 9, configured: true, accountInfo: 'KB 123', lang: l })],
  ['unread', (l) => T.unreadNotificationEmailHtml({ name: 'Ann', items: [{ title: 'Task done' }, { title: 'New message' }], count: 3, workspaceName: 'Acme', lang: l })],
  ['notify', (l) => T.notificationEmailHtml({ title: 'Task done', body: 'x', link: 'https://x/t', workspaceName: 'Acme', lang: l })],
];
let fail = 0;
for (const [name, fn] of cases) {
  const en = strip(fn('en'));
  const ko = strip(fn('ko'));
  const enHit = en.match(/[^<>]{0,20}[가-힣]+[^<>]{0,20}/);
  const okEn = !HANGUL.test(en) && /<html lang="en">/.test(en);
  const okKo = HANGUL.test(ko) && /<html lang="ko">/.test(ko);
  if (!okEn || !okKo) fail++;
  console.log(`${okEn && okKo ? 'PASS' : 'FAIL'} ${name}  en한글=${HANGUL.test(en)}${enHit ? ` («${enHit[0].trim()}»)` : ''}  ko한글=${HANGUL.test(ko)}`);
}
// 정규화 대조군 — en-US 는 en, 빈 값·ja 는 ko(종전 기본)
const norm = [['en-US', 'en'], ['EN', 'en'], [undefined, 'ko'], ['ja', 'ko'], ['ko', 'ko']];
for (const [i, want] of norm) { const got = T.mailLang(i); if (got !== want) { fail++; console.log(`FAIL mailLang(${i}) = ${got}`); } }
console.log(fail ? `실패 ${fail}` : `전부 통과 (${cases.length}종 × 2언어 + 정규화 ${norm.length})`);
process.exit(fail ? 1 : 0);
