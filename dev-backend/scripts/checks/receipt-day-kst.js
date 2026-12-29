// 결제일·발행기한이 한국 날짜로 갈리는지 — 순수 계산 검산(DB 안 씀). node scripts/checks/receipt-day-kst.js
//   서버 시계가 무엇이든 같아야 한다 — TZ 를 바꿔 자기를 다시 부른다.
const { execFileSync } = require('child_process');
const R = require('../../services/receiptsDue');
const cases = [
  // [이름, 실제값, 기대값]
  ['한국 10-24 03:49 입금 → 11-10 끝', R.taxInvoiceDueDate('2026-10-23T18:49:12Z'), '2026-11-10T14:59:59.000Z'],
  ['한국 11-01 03:00 입금(UTC 10-31) → 12-10', R.taxInvoiceDueDate('2026-10-31T18:00:00Z'), '2026-12-10T14:59:59.000Z'],
  ['한국 10-31 23:59 입금 → 11-10', R.taxInvoiceDueDate('2026-10-31T14:59:00Z'), '2026-11-10T14:59:59.000Z'],
  ['12월 입금 → 다음 해 1-10', R.taxInvoiceDueDate('2026-12-15T03:00:00Z'), '2027-01-10T14:59:59.000Z'],
  ['한국 1-1 새벽 입금(UTC 12-31) → 2-10', R.taxInvoiceDueDate('2026-12-31T16:00:00Z'), '2027-02-10T14:59:59.000Z'],
  ['1월 31일 입금 → 2-10', R.taxInvoiceDueDate(new Date('2027-01-31T05:00:00Z')), '2027-02-10T14:59:59.000Z'],
  ['결제 전 권장: 지급기한 7일 전 끝', R.prePaymentDueDate('2026-10-01T00:00:00Z', '2026-10-31'), '2026-10-24T14:59:59.000Z'],
  ['결제 전 권장: 발송+3일이 늦으면 그것', R.prePaymentDueDate('2026-10-01T00:00:00Z', '2026-10-05'), '2026-10-04T00:00:00.000Z'],
  ['지급기한 없음 → 발송+3일', R.prePaymentDueDate('2026-10-01T00:00:00Z', null), '2026-10-04T00:00:00.000Z'],
  ['값 없음', R.taxInvoiceDueDate(null), null],
  ['못 읽는 값', R.taxInvoiceDueDate('x'), null],
];
// 14일 창 — 한국 10-01 12:00 이면 10-15 까지 들어가고 10-16 은 아니다
const pre = (due) => R.prePayInstallments([{ installment_no: 1, status: 'sent', due_date: due }], new Date('2026-10-01T03:00:00Z')).length;
cases.push(['14일 창 안(10-15)', pre('2026-10-15'), 1], ['14일 창 밖(10-16)', pre('2026-10-16'), 0]);
let bad = 0;
for (const [name, got, want] of cases) {
  const g = got instanceof Date ? got.toISOString() : got;
  if (g !== want) { bad += 1; console.log(`✗ ${name}: ${g} ≠ ${want}`); }
}
console.log(`[TZ=${process.env.TZ || '기본'}] ${cases.length - bad}/${cases.length}`);
if (!process.env.RECEIPT_DAY_CHILD) {
  for (const TZ of ['UTC', 'Asia/Seoul', 'America/New_York']) {
    try { process.stdout.write(execFileSync(process.execPath, [__filename], { env: { ...process.env, TZ, RECEIPT_DAY_CHILD: '1' } })); }
    catch (e) { bad += 1; process.stdout.write(e.stdout || ''); }
  }
}
process.exit(bad ? 1 : 0);
