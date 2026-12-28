// 청구서 한 건의 공급가·세액과 항목별 나눔 — «발행 내역» 창(tax-breakdown)과 홈택스 일괄발급 파일이 같은 함수를 쓴다.
//   (2026-12-28 routes/invoices.js 에서 옮김 — 식은 그대로)
const { splitTax, allocate } = require('./taxCalc');
const { roundMoney } = require('./money');

function invoiceTotals(inv) {
  const grand = Number(inv.grand_total || 0);
  const vatRate = Number(inv.vat_rate ?? 0.1);   // `||` 는 0% 를 10% 로 보였다(Fable 고칠 점 2)
  // subtotal(공급가액) 우선 컬럼, 없으면 합계에서 역산(taxCalc 한 함수)
  const supply = inv.subtotal != null ? Number(inv.subtotal) : splitTax({ amount: grand, rate: vatRate, mode: 'inclusive', currency: inv.currency }).subtotal;
  const vat = inv.tax_amount != null ? Number(inv.tax_amount) : (grand - supply);
  return { supply, vat, vat_rate: vatRate, total: grand };
}

function taxBreakdownOf(inv) {
  const items = (inv.items || []).map((it) => ({
    description: it.description, detail: it.detail || null,
    quantity: Number(it.quantity || 0), unit_price: Number(it.unit_price || 0), amount: Number(it.amount || 0),
  }));
  const amounts = invoiceTotals(inv);
  // 항목별 공급가·세액 — 홈택스·팝빌에 줄마다 넣는 값. 세금 포함 청구서는 항목 금액이 포함가라 «항목 합 = 합계 ≠ 공급가액».
  //   공급가(포함가) 또는 세액(별도가)을 큰 나머지 방식으로 나눠 합이 정확히 맞게 한다(Fable 고칠 점 6).
  const inclusive = inv.tax_mode === 'inclusive';
  const alloc = allocate(inclusive ? amounts.supply : amounts.vat, items.map((it) => it.amount), inv.currency);
  items.forEach((it, i) => {
    it.supply = inclusive ? alloc[i] : it.amount;
    it.vat = inclusive ? roundMoney(it.amount - alloc[i], inv.currency) : alloc[i];
  });
  return { items, amounts };
}

module.exports = { invoiceTotals, taxBreakdownOf };
