// 광고/자연 유입 판정 — 한 곳 (2026-12-14 · docs/marketing/AD_MEASUREMENT_DESIGN.md §3 · Fable 설계 차단 7).
//   방문 집계(routes/landing_visits.js POST /)와 가입·문의 귀속(signup_attributions·lead_attributions)이 **같은 함수**를 쓴다.
//   두 표가 다른 말을 하면 «광고 방문 n · 가입 0» 같은 비교가 거짓이 된다.
//
// ★ 받는 값은 전부 브라우저가 보낸 것이다 — 모양 검사로 자르고, 안 맞는 칸은 접점을 버리지 않고 그 칸만 '(invalid)'.
// ★ 클릭 id 는 **값을 받지 않는다** — 종류(oppref·fbclid·gclid…)만. 값이 필요한 서버 전송은 D 단계 결정 뒤.

const INVALID = '(invalid)';
const UNREGISTERED = '(unregistered)';
const SOURCE_RE = /^[a-z0-9._-]{1,60}$/;      // utm_source 만 점 허용 — ChatGPT 가 인용 링크에 utm_source=chatgpt.com 을 붙인다
const FIELD_RE = /^[a-z0-9_-]{1,60}$/;
const CLICK_KINDS = ['oppref', 'gclid', 'gbraid', 'wbraid', 'fbclid'];
// 자매 사이트 — planq.kr 과 따로 운영되는 lab·entry. «사이트 안» 이 아니라 자기 이름의 유입이다
//   (2026-12-28 · 정의 정본 docs/seo/multisite-2026-12-28/05-CONVERSION-FLOW.md §3). 표식(utm_source)이 없어도 온 곳으로 가른다.
const SISTER_SITES = { 'lab.planq.kr': 'lab', 'entry.planq.kr': 'entry' };
const SISTER_NAMES = new Set(Object.values(SISTER_SITES));
// 우리가 링크에 붙이는 표식 → 온 곳으로 판정한 이름과 같은 줄로 (2026-12-29 · D138). 블로그 글의 링크는 표식이 있고,
//   사람이 다시 퍼 간 링크는 온 곳(blog.naver.com)만 있다 — 두 이름이면 «블로그에서 몇 명» 이 둘로 갈라진다.
const UTM_ALIAS = { naver_blog: 'naver:blog', naver_cafe: 'naver:cafe' };
const PAID_CLICK = new Set(['gclid', 'gbraid', 'wbraid']);   // Google 은 유료 클릭에만 붙인다. fbclid 는 자연 공유에도 붙는다 → 판정에 안 씀

function cleanField(v, re = FIELD_RE) {
  if (v === undefined || v === null) return null;
  const s = String(v).trim().toLowerCase();
  if (!s) return null;
  return re.test(s) ? s : INVALID;
}

/** 브라우저가 보낸 utm 묶음 → 정리된 다섯 칸(없으면 null). */
function cleanUtm(u) {
  const o = (u && typeof u === 'object') ? u : {};
  return {
    source: cleanField(o.source, SOURCE_RE),
    medium: cleanField(o.medium),
    campaign: cleanField(o.campaign),
    content: cleanField(o.content),
    term: cleanField(o.term),
  };
}

function cleanClickKind(k) {
  const s = String(k || '').trim().toLowerCase();
  return CLICK_KINDS.includes(s) ? s : null;
}

/** utm_content = `<광고그룹>__<소재id>` — 쓰는 순간 나눈다. 모양이 아니면 광고그룹만(content 전체), 소재 null. */
function splitContent(content) {
  if (!content || content === INVALID) return { adgroup: content || null, creative: null };
  const i = content.indexOf('__');
  if (i <= 0) return { adgroup: content, creative: null };
  return { adgroup: content.slice(0, i) || null, creative: content.slice(i + 2) || null };
}

function refHost(ref) {
  const r = String(ref || '').trim();
  if (!r || r === 'internal') return '';
  try { return new URL(r).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; }
}

/**
 * 네이버 안의 어디서 왔나 (2026-12-28 · docs/seo/naver-2026-12-28/01-NAVER-PLAN.md §5).
 *   검색(통합·모바일·첫 화면)은 종전 이름 `naver` 그대로 — 옛 숫자와 이어진다. 블로그·카페·그 밖(메일·네이버웍스 등)만 갈라낸다.
 *   네이버 전체 = `naver` + `naver:*` 의 합. 네이버 앱은 리퍼러를 비워 보내는 일이 있어 그때는 direct 로 남는다.
 */
function naverKind(host) {
  const is = (h) => host === h || host.endsWith(`.${h}`);
  if (is('search.naver.com') || host === 'naver.com' || host === 'm.naver.com') return 'naver';
  if (is('blog.naver.com')) return 'naver:blog';
  if (is('cafe.naver.com')) return 'naver:cafe';
  return 'naver:etc';
}

/** 리퍼러 → 유입 종류(옛 routes/landing_visits.js 에서 옮김 — 방문 집계·가입 출처·광고 귀속이 같은 판정). */
function sourceOf(ref) {
  const r = String(ref || '').trim();
  if (!r) return 'direct';
  if (r === 'internal') return 'internal';
  let host = '';
  try { host = new URL(r).hostname.toLowerCase().replace(/^www\./, ''); } catch { return 'other'; }
  if (!host) return 'direct';
  if (SISTER_SITES[host]) return SISTER_SITES[host];
  if (host === 'planq.kr' || host.endsWith('.planq.kr')) return 'internal';
  if (host.includes('naver')) return naverKind(host);
  if (host.includes('google')) return 'google';
  if (host.includes('daum') || host.includes('kakao')) return 'daum/kakao';
  if (host.includes('bing')) return 'bing';
  return host.slice(0, 80);
}

const isPaidMedium = (m) => !!m && m !== INVALID && m.startsWith('paid_');

/**
 * 유입 판정.
 * @returns {{ channel: string, paid: boolean, suspect: boolean }}
 *   channel: 'paid:<source>' | 'chatgpt.com'(자연 AI 인용) | 'lab'·'entry'(자매 사이트) | null(→ 호출부의 기존 리퍼러 판정을 쓴다)
 *   suspect: OpenAI 클릭 id 만 있고 UTM 이 없는 경우(광고 링크에 UTM 을 빠뜨린 것으로 의심 — 표에 경고)
 */
function classify({ utm, referrer, clickKind } = {}) {
  const u = utm || {};
  if (isPaidMedium(u.medium) && u.source && u.source !== INVALID) {
    return { channel: `paid:${u.source}`.slice(0, 80), paid: true, suspect: false };
  }
  const ck = cleanClickKind(clickKind);
  if (ck && PAID_CLICK.has(ck)) return { channel: 'paid:google', paid: true, suspect: false };
  const host = refHost(referrer);
  if (u.source === 'chatgpt.com' || host === 'chatgpt.com' || host.endsWith('.chatgpt.com')) {
    return { channel: 'chatgpt.com', paid: false, suspect: ck === 'oppref' && !u.medium };
  }
  const sister = SISTER_NAMES.has(u.source) ? u.source : SISTER_SITES[host];
  if (sister) return { channel: sister, paid: false, suspect: false };
  return { channel: null, paid: false, suspect: ck === 'oppref' };
}

/** 방문 한 줄의 유입 이름 — 광고·ChatGPT·자매 사이트면 classify, 아니면 utm:<source>, 없으면 온 곳의 종류('internal' 포함). */
function visitSourceOf({ utm, referrer, clickKind } = {}) {
  const c = classify({ utm, referrer, clickKind });
  if (c.channel) return c.channel;
  if (utm && Object.hasOwn(UTM_ALIAS, utm.source || '')) return UTM_ALIAS[utm.source];
  if (utm && utm.source && utm.source !== INVALID) return `utm:${utm.source}`.slice(0, 80);
  return sourceOf(referrer);
}

/** 접점(가입·문의) 한 줄의 유입 이름 — 방문과 같은 판정, 사이트 안만 direct 로 읽는다. */
function channelOf(touch = {}) {
  const s = visitSourceOf(touch);
  return s === 'internal' ? 'direct' : s;
}

module.exports = {
  INVALID, UNREGISTERED, CLICK_KINDS,
  sourceOf, cleanField, cleanUtm, cleanClickKind, splitContent, classify, visitSourceOf, channelOf, isPaidMedium,
};
