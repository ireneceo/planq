// services/money.js — 금액 반올림의 단일 원천 (docs/FIX_0AB_MONEY_DESIGN.md B-①).
//   KRW·JPY 등 무소수점 통화는 0자리, 그 외 2자리. 쓰기 시점에 이 함수 한 곳에서만 반올림한다.
//   Stripe unit_amount(최소단위) 변환도 같은 표를 쓴다 — 표가 두 벌이면 갈라진다.
const ZERO_DECIMAL = new Set(['KRW', 'JPY', 'VND', 'CLP', 'KMF', 'XOF', 'XAF', 'BIF', 'DJF', 'GNF', 'PYG', 'RWF', 'UGX', 'VUV', 'XPF']);

function decimalsOf(currency) {
  return ZERO_DECIMAL.has(String(currency || 'KRW').toUpperCase()) ? 0 : 2;
}

function roundMoney(n, currency) {
  const f = 10 ** decimalsOf(currency);
  return Math.round((Number(n) || 0) * f) / f;
}

// Stripe unit_amount — USD 109.99 → 10999, KRW 9999 → 9999
function toMinorUnits(n, currency) {
  return Math.round(roundMoney(n, currency) * 10 ** decimalsOf(currency));
}

// 금액 표기 한 곳 — 메일·영수증·알림이 같이 쓴다(2026-12-08 해외 USD 결제 · docs/OVERSEAS_USD_BILLING_DESIGN.md §3).
//   KRW: 한국어 «39,000원» · 영어 «₩39,000» / USD: «$39.00» / 그 밖: «JPY 1,000»
function formatMoney(amount, currency = 'KRW', lang = 'ko') {
  const cur = String(currency || 'KRW').toUpperCase();
  const n = roundMoney(amount, cur);
  const en = /^en\b/i.test(String(lang || ''));
  const d = decimalsOf(cur);
  const num = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const sign = n < 0 ? '-' : '';
  if (cur === 'KRW') return en ? `${sign}₩${num}` : `${sign}${num}원`;
  if (cur === 'USD') return `${sign}$${num}`;
  return `${sign}${cur} ${num}`;
}

module.exports = { ZERO_DECIMAL, decimalsOf, roundMoney, toMinorUnits, formatMoney };
