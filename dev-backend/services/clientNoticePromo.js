// 고객 안내 메일의 홍보 문구 감지 — 막지 않고 확인받는다(설계 docs/CLIENT_NOTICE_MAIL_DESIGN.md §7 · D56 «광고 메일 안 보냄»).
//   ★ 목록은 서버 이 한 곳 — 화면에 두지 않는다. 낱말을 더하거나 빼는 것은 판정 조건 변경이라 Fable decision.
const WORDS = [
  ['할인', /할인/], ['특가', /특가/], ['쿠폰', /쿠폰/], ['프로모션', /프로모션/], ['이벤트', /이벤트/],
  ['무료 증정', /무료\s*증정/], ['사은품', /사은품/], ['선착순', /선착순/], ['지금 구매', /지금\s*구매/],
  ['sale', /\bsale\b/i], ['discount', /\bdiscount(s|ed)?\b/i], ['coupon', /\bcoupons?\b/i], ['promo', /\bpromo(tion|tions|s)?\b/i],
  ['% off', /%\s*off\b/i], ['limited time', /\blimited[\s-]time\b/i], ['buy now', /\bbuy\s+now\b/i],
];

/** @returns {{flag:boolean, words:string[]}} */
function detectPromo(...texts) {
  const s = texts.filter(Boolean).join('\n').normalize('NFC');
  const words = WORDS.filter(([, re]) => re.test(s)).map(([w]) => w);
  return { flag: words.length > 0, words };
}

module.exports = { detectPromo };
