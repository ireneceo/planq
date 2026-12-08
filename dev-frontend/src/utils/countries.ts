// ISO 3166-1 alpha-2 나라 코드 — 결제 국가 고르기(플랜 결제 «그 밖의 나라»)에 쓴다. 이름은 Intl.DisplayNames 가 화면 언어로 만든다.
//   2026-12-08 해외 USD 결제(docs/OVERSEAS_USD_BILLING_DESIGN.md). 참조 목록이지 시드 데이터가 아니다.
export const COUNTRY_CODES = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ '
  + 'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR '
  + 'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP '
  + 'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ '
  + 'NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW '
  + 'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ '
  + 'UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
).split(' ');

/** 화면 언어로 나라 이름 — 지원 안 하는 브라우저는 코드 그대로 */
export function countryName(code: string, lang: string): string {
  try {
    const dn = new Intl.DisplayNames([lang || 'en'], { type: 'region' });
    return dn.of(code) || code;
  } catch { return code; }
}

/** 브라우저 언어 태그의 지역(en-US → US). 없거나 KR 이면 null — 해외 결제 기본값을 고를 때만 쓴다. */
export function browserRegion(): string | null {
  const langs = (typeof navigator !== 'undefined' && (navigator.languages?.length ? navigator.languages : [navigator.language])) || [];
  for (const l of langs) {
    const m = /^[a-z]{2,3}-([A-Z]{2})\b/.exec(String(l || ''));
    if (m && COUNTRY_CODES.includes(m[1]) && m[1] !== 'KR') return m[1];
  }
  return null;
}
