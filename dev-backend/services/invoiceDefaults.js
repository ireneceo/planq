// 워크스페이스가 자기 고객에게 발행하는 청구서(Q Bill)의 기본값 — 통화·세금 (2026-12-09 · Fable 설계 DESIGN-READY · docs/TAX_SETTINGS_DESIGN.md §새 워크스페이스 기본값)
//
//   «해외인가» 는 플랫폼 구독 통화와 같은 술어 하나다: billing_country 가 있으면 그것(KR / 그 밖), 없으면 billingCurrency.suggestedCountryOf
//   (언어 ko 또는 시간대 Asia/Seoul → KR). 술어가 둘이면 «구독은 달러인데 청구서는 원화» 가 다시 생긴다.
//   화면 언어·가입 IP 는 쓰지 않는다(Irene 결정 #12 «사업자 소재지»).
//
//   해외 = USD · 세금 끔 · 세율 0 — 시간대로 EUR·JPY 를 추측하지 않는다(오판이 잦다 · 틀리면 설정 한 번 + 첫 청구서 안내).
//   세율을 0.1 로 남기면 세금을 켜는 순간 10% 가 조용히 되살아난다.
//   KR 값은 모델 기본값(models/Business.js)과 글자 그대로 같다 — 한국 워크스페이스 불변의 근거.
const { Op } = require('sequelize');
const { normalizeCountry, suggestedCountryOf } = require('./billingCurrency');

const FIELDS = ['default_currency', 'tax_enabled', 'default_vat_rate', 'tax_label', 'default_tax_mode'];
const KR = Object.freeze({ default_currency: 'KRW', tax_enabled: true, default_vat_rate: 0.1, tax_label: null, default_tax_mode: 'exclusive' });
const OVERSEAS = Object.freeze({ default_currency: 'USD', tax_enabled: false, default_vat_rate: 0, tax_label: null, default_tax_mode: 'exclusive' });

/** biz: { billing_country?, default_language?, timezone? } (null 이면 KR — 지금과 같은 결과) */
function isOverseas(biz) {
  if (!biz) return false;
  const c = normalizeCountry(biz.billing_country);
  if (c) return c !== 'KR';
  return suggestedCountryOf(biz) !== 'KR';
}

function invoiceDefaultsFor(biz) {
  return { ...(isOverseas(biz) ? OVERSEAS : KR) };
}

/** 지금 칸 값이 모델 기본값(KR 표)과 정확히 같은가 — 백필 대상 판정(손댄 흔적 없음) */
function isModelDefault(row) {
  return String(row.default_currency || '') === 'KRW'
    && !!row.tax_enabled === true
    && Math.abs(Number(row.default_vat_rate) - 0.1) < 1e-9
    && (row.tax_label === null || row.tax_label === undefined || row.tax_label === '')
    && String(row.default_tax_mode || 'exclusive') === 'exclusive';
}

/** 칸 값이 목표와 같은가(UPDATE·감사 생략 판정) */
function sameAs(row, want) {
  return String(row.default_currency || '') === want.default_currency
    && !!row.tax_enabled === want.tax_enabled
    && Math.abs(Number(row.default_vat_rate) - want.default_vat_rate) < 1e-9
    && (row.tax_label || null) === want.tax_label
    && String(row.default_tax_mode || 'exclusive') === want.default_tax_mode;
}

/**
 * 이미 청구를 만들었나 — 자동으로 기본값을 바꾸면 안 되는 워크스페이스.
 *   청구서(초안 포함)·고객 정기구독·견적·문서 청구 조건 + 월정액 프로젝트.
 *   ★ 월정액 프로젝트가 빠지면 안 된다 — services/recurring_invoice.js 가 발행 때 business.default_currency 를 직접 읽는다(스냅샷 아님).
 */
async function hasBillingArtifacts(businessId, { transaction } = {}) {
  const { Invoice, ClientSubscription, Quote, PostBillingTerms, Project } = require('../models');
  const where = { business_id: businessId };
  const opts = { where, transaction, paranoid: false };
  const counts = await Promise.all([
    Invoice.count(opts), ClientSubscription.count(opts), Quote.count(opts), PostBillingTerms.count(opts),
    Project.count({
      where: { business_id: businessId, [Op.or]: [{ monthly_fee: { [Op.gt]: 0 } }, { monthly_vat_rate: { [Op.ne]: null } }] },
      transaction, paranoid: false,
    }),
  ]);
  return counts.some((n) => Number(n) > 0);
}

/**
 * 결제창에서 나라를 바꾼(또는 되돌린) 뒤 — 사람이 Q Bill 설정을 건드린 적 없고(invoice_defaults_set_at NULL) 발행물 0 이면
 * 청구서 기본값을 지금 신호(invoiceDefaultsFor)에 맞춘다. 나라의 순함수라 되돌림도 저절로 맞는다. 자동은 «손댐» 이 아니다(set_at 안 찍음).
 * @returns {Promise<{changed:boolean, reason?:string, from?:object, to?:object}>}
 */
async function syncIfUntouched(businessId, { transaction, userId = null } = {}) {
  const { Business } = require('../models');
  const biz = await Business.findByPk(businessId, {
    attributes: ['id', 'billing_country', 'default_language', 'timezone', 'invoice_defaults_set_at', ...FIELDS], transaction,
  });
  if (!biz) return { changed: false, reason: 'no_business' };
  if (biz.invoice_defaults_set_at) return { changed: false, reason: 'set_by_user' };
  const want = invoiceDefaultsFor(biz);
  if (sameAs(biz, want)) return { changed: false, reason: 'same' };
  if (await hasBillingArtifacts(businessId, { transaction })) return { changed: false, reason: 'has_artifacts' };
  const from = Object.fromEntries(FIELDS.map((k) => [k, biz[k]]));
  await Business.update(want, { where: { id: businessId }, transaction });
  await require('./auditService').writeAudit({
    userId, businessId, action: 'workspace.invoice_defaults_auto',
    targetType: 'business', targetId: businessId, oldValue: from, newValue: want,
  }, { transaction });
  return { changed: true, from, to: want };
}

/**
 * 새 청구서 창 안내 «기본값: USD · 세금 없음 — 위치로 정했어요» 를 띄울까 — 사람이 정한 적 없고 ∧ 해외 판정 ∧ **지금 값이 정말 해외 표**.
 *   값을 안 보면 거짓말이 된다(Fable 완료 검증 FAIL 1): 발행물이 있어 자동 맞춤이 건너뛴 곳 · 나중에 시간대를 해외로 바꾼 곳은
 *   KRW·10% 인데 «세금 없음» 이 떴다.
 */
function isGuessed(biz) {
  return !!biz && !biz.invoice_defaults_set_at && isOverseas(biz) && sameAs(biz, OVERSEAS);
}

module.exports = { FIELDS, KR, OVERSEAS, isOverseas, invoiceDefaultsFor, isModelDefault, sameAs, hasBillingArtifacts, syncIfUntouched, isGuessed };
