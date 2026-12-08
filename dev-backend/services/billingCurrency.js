// 플랫폼 구독 — 통화·결제 수단 판정 한 곳. 2026-12-08 해외 USD 결제(docs/OVERSEAS_USD_BILLING_DESIGN.md · Fable DESIGN-READY).
//
//   currency : 'KRW' | 'USD'
//   ① 살아 있는 구독(active·past_due·grace) 또는 «입금했어요» 통보된 대기 결제가 있으면 그 통화로 **잠금**(locked).
//      통화를 바꾸면 갱신·애드온·환불 금액이 엇갈린다 — 잠긴 뒤 나라를 바꾸면 409 currency_locked.
//   ② 아니면 워크스페이스 청구 국가(billing_country): KR → KRW, 그 밖 → USD.
//   ③ 비어 있으면 제안값: 기본 언어 ko 또는 시간대 Asia/Seoul → KR(원화), 아니면 해외(달러). 결제창이 나라를 고르게 한다.
//   methods : KRW = 계좌이체(+카드 켜짐이면 카드) · USD = 카드만(꺼져 있으면 빈 배열 — 결제창은 «문의»).
//   화면 언어로 정하지 않는다 — 영어 화면을 쓰는 한국 사업자·한국어를 쓰는 해외 사업자가 있다(Irene 결정 #12 «사업자 소재지»).
//
//   본문의 currency 는 아무도 믿지 않는다 — 체크아웃·애드온·체험 사전 청구가 모두 이 함수를 부른다.
const { Op } = require('sequelize');

const LOCK_SUB = ['active', 'past_due', 'grace'];

function currencyOfCountry(country) {
  return String(country || '').toUpperCase() === 'KR' ? 'KRW' : 'USD';
}

/** 'kr', ' US ' → 'KR','US' · 형식이 아니면 null */
function normalizeCountry(v) {
  const s = String(v || '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(s) ? s : null;
}

function suggestedCountryOf(biz) {
  if (!biz) return 'KR';
  if (String(biz.default_language || '').startsWith('ko')) return 'KR';
  if (String(biz.timezone || '') === 'Asia/Seoul') return 'KR';
  return null;   // 해외 — 나라는 결제창이 묻는다(통화는 USD)
}

async function resolveBilling(businessId, { transaction } = {}) {
  const { Business, Subscription, Payment } = require('../models');
  const biz = await Business.findByPk(businessId, { attributes: ['id', 'billing_country', 'default_language', 'timezone'], transaction });
  const country = normalizeCountry(biz && biz.billing_country);

  let lockedCurrency = null;
  const live = await Subscription.findOne({
    where: { business_id: businessId, status: { [Op.in]: LOCK_SUB } },
    order: [['id', 'DESC']], attributes: ['id', 'currency'], transaction,
  });
  if (live && live.currency) lockedCurrency = live.currency;
  if (!lockedCurrency) {
    const notified = await Payment.findOne({
      where: { business_id: businessId, status: 'pending', notify_paid_at: { [Op.ne]: null } },
      order: [['id', 'DESC']], attributes: ['id', 'currency'], transaction,
    });
    if (notified && notified.currency) lockedCurrency = notified.currency;
  }

  const suggested = suggestedCountryOf(biz);
  const currency = lockedCurrency
    || (country ? currencyOfCountry(country) : (suggested === 'KR' ? 'KRW' : 'USD'));

  const { isStripeEnabled } = require('./stripeService');
  const card = await isStripeEnabled('platform');
  const methods = currency === 'KRW' ? ['bank_transfer', ...(card ? ['card'] : [])] : (card ? ['card'] : []);

  return {
    currency,
    country,                       // 저장된 나라(없으면 null)
    suggested_country: suggested,  // 결제창 기본 선택(KR 또는 null)
    locked: !!lockedCurrency,
    methods,
    card_enabled: card,
  };
}

module.exports = { resolveBilling, currencyOfCountry, normalizeCountry, suggestedCountryOf };
