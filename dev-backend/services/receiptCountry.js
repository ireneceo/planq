// 증빙과 나라 — «한국 증빙(세금계산서·현금영수증)을 낼 수 없는 거래인가» 한 곳 (2026-12-30 · Fable 설계 docs/TAX_COUNTRY_DESIGN.md).
//   파는 쪽 = businesses.tax_country(사업자등록을 한 나라 · NULL = 모름 = 한국 기준 = 옛 동작 그대로).
//   받는 쪽 = clients.country(기본 KR). 한국 사업자번호가 있는 외국 회사의 지점은 «국내 사업자» 로 등록한다.
//   ★ 통화·구독 결제 나라(billing_country · billingCurrency · invoiceDefaults.isOverseas)와 다른 질문이다 — 섞지 않는다.
//   ★ 부르는 쪽은 판정 전에 attachSellerCountry 로 파는 쪽 나라를 붙인다. 빠뜨리면 한국 기준으로 답하고 경고를 남긴다.
const { Op } = require('sequelize');

const ISO2 = new Set(('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ '
  + 'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR '
  + 'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP '
  + 'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ '
  + 'NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW '
  + 'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ '
  + 'UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW').split(' '));   // dev-frontend/src/utils/countries.ts 와 같은 목록

/** 저장용 — 빈 값 null · 목록에 없는 값은 undefined(거절) */
function parseCountry(v) {
  const s = String(v == null ? '' : v).trim().toUpperCase();
  if (!s) return null;
  return ISO2.has(s) ? s : undefined;
}
const outsideKr = (c) => { const s = String(c == null ? '' : c).trim().toUpperCase(); return !!s && s !== 'KR'; };

const warned = new Set();
/** 붙여 둔 파는 쪽 나라 — 붙이지 않은 청구서면 한국 기준(null) + 경로마다 한 번 경고 */
function sellerCountryOf(inv) {
  if (inv && inv.sellerCountry !== undefined) return inv.sellerCountry;
  const at = (new Error().stack || '').split('\n').slice(1).find((l) => !/receiptCountry\.js|receiptsDue\.js|receiptIssue\.js/.test(l)) || '?';
  const key = at.trim();
  if (!warned.has(key)) { warned.add(key); console.warn('[receipt] seller country not attached', key); }
  return null;
}

/** 청구서(하나 또는 여럿)에 파는 쪽 나라를 붙인다 — 저장되지 않는 메모리 값. 받은 것을 그대로 돌려준다 */
async function attachSellerCountry(invoices, { transaction } = {}) {
  const list = (Array.isArray(invoices) ? invoices : [invoices]).filter(Boolean);
  if (!list.length) return invoices;
  const { Business, Invoice } = require('../models');
  const missing = list.filter((i) => i.business_id === undefined);   // 칸을 골라 읽은 조회(attributes 에 business_id 없음)
  const bizOf = new Map();
  if (missing.length) {
    const rows = await Invoice.findAll({ where: { id: { [Op.in]: missing.map((i) => i.id) } }, attributes: ['id', 'business_id'], raw: true, transaction });
    for (const r of rows) bizOf.set(Number(r.id), r.business_id);
  }
  const idOf = (i) => Number(i.business_id !== undefined ? i.business_id : bizOf.get(Number(i.id)));
  const ids = [...new Set(list.map(idOf).filter(Boolean))];
  const biz = ids.length ? await Business.findAll({ where: { id: { [Op.in]: ids } }, attributes: ['id', 'tax_country'], raw: true, transaction }) : [];
  const by = new Map(biz.map((b) => [Number(b.id), b.tax_country || null]));
  for (const i of list) i.sellerCountry = by.get(idOf(i)) || null;
  return invoices;
}

/** 한국 증빙을 막는 나라 이유 — null 이면 나라로는 안 막힌다(종류 판정은 receiptsDue.receiptKindOf) */
function blockOf(sellerCountry, client) {
  if (outsideKr(sellerCountry)) return 'seller_foreign';
  if (client && outsideKr(client.country)) return 'client_foreign';
  return null;
}
const receiptCountryBlockOf = (inv, client) => blockOf(sellerCountryOf(inv), client);

/**
 * 이미 발행한 증빙의 종류 — 나라로 막힌 건도 이력·정정은 남아야 한다. 'tax' | 'cash' | null
 *   ★ 회차 번호를 보므로 부르는 쪽이 installments 의 tax_invoice_no·cash_receipt_no 를 실어야 한다.
 */
function issuedKindOf(inv) {
  const insts = inv.installments || [];
  const tax = inv.tax_invoice_status === 'issued' || !!inv.tax_invoice_external_id || insts.some((i) => !!i.tax_invoice_no);
  const cash = inv.cash_receipt_status === 'issued' || !!inv.cash_receipt_no || insts.some((i) => !!i.cash_receipt_no);
  if (inv.receipt_type === 'cash_receipt' && cash) return 'cash';
  return tax ? 'tax' : cash ? 'cash' : null;
}

/** 청구서를 만들거나 고칠 때 저장할 증빙 의향 — 나라로 막히면 none(화면 값을 믿지 않는다) */
async function storableReceiptType({ businessId, clientId, receiptType, transaction }) {
  if (!receiptType || receiptType === 'none') return 'none';
  const { Business, Client } = require('../models');
  const [b, c] = await Promise.all([
    Business.findByPk(businessId, { attributes: ['id', 'tax_country'], transaction }),
    clientId ? Client.findOne({ where: { id: clientId, business_id: businessId }, attributes: ['id', 'country'], transaction }) : null,
  ]);
  return blockOf(b && b.tax_country, c) ? 'none' : receiptType;
}

/** 프로젝트 «세금계산서» 단계가 세는 청구서인가 — 막히지 않으면 옛 조건(국내 사업자 고객) 그대로, 막혔으면 이미 발행한 것만 */
function isStageTaxDeal(inv) {
  const client = inv.Client || null;
  if (receiptCountryBlockOf(inv, client)) return issuedKindOf(inv) === 'tax';
  return !!(client && client.is_business);
}

module.exports = { parseCountry, outsideKr, sellerCountryOf, attachSellerCountry, blockOf, receiptCountryBlockOf, issuedKindOf, storableReceiptType, isStageTaxDeal };
