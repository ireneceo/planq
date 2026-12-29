// 광고 문구 검사 — dev-backend/config/ads/google-*.json(광고 화면에 넣는 정본)이 글자 수·요금·금지어를 지키나 (2026-12-29 · docs/ads/GOOGLE_SEARCH_2W_DESIGN.md).
//   까닭: 요금이 바뀌면 이미 켜 둔 광고가 옛 가격을 말한다 — 여기서 빨강이 나면 광고 화면도 같이 고친다.
//   글자 수: 구글은 한글 1자를 2로 센다 — 제목 30 · 설명 90 (support.google.com/google-ads/answer/7684791).
//   요금: 문구의 «n원»·«n일»·«n명» 은 config/plans.js 에서 만든 값에 있어야 한다.
//   양성 대조: node scripts/lib/guard-ad-copy.js --selftest
const fs = require('fs');
const path = require('path');

const WIDE = /[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/;
const width = (s) => [...String(s)].reduce((n, c) => n + (WIDE.test(c) ? 2 : 1), 0);
const KEY = /^[a-z0-9_-]{1,60}$/;
const TYPES = new Set(['exact', 'phrase', 'broad']);
// 없는 기능·최상급·남의 상표·우리가 안 쓰기로 한 말(D128 «그룹웨어»)
const BANNED = [/최고|1위|유일|완벽|무조건|100%|보장|최저가/, /그룹웨어|전자결재/, /카톡|카카오|노션|플로우|잔디|다우오피스|이카운트|모두싸인/, /평생/, /세금계산서.*발행/, /!/];

function allowedNumbers(P) {
  const pl = P.PLANS; const T = P.TRIAL_DAYS_BY_PLAN;
  const won = new Set(Object.values(pl).map((p) => p.price_monthly && p.price_monthly.KRW).filter((n) => n != null).map((n) => Number(n)));
  const days = new Set(Object.values(T).map(Number));
  const heads = new Set(Object.values(pl).flatMap((p) => [p.limits && p.limits.members_max, p.limits && p.limits.clients_max]).filter(Number.isFinite));
  // 짝 — «5명 … 30일» 은 같은 요금제에서만 참이다(따로 보면 «5명 14일» 이 통과한다)
  const pairs = new Set(Object.entries(pl).filter(([k]) => T[k]).map(([k, p]) => `${p.limits && p.limits.members_max}|${T[k]}`));
  const wonDays = new Set(Object.entries(pl).filter(([k]) => T[k]).map(([k, p]) => `${Number(p.price_monthly.KRW)}|${T[k]}`));
  return { won, days, heads, pairs, wonDays };
}

function checkPlan(plan, P, file = 'plan', landingPaths = null) {
  const bad = []; let n = 0;
  const A = allowedNumbers(P);
  if (!KEY.test(plan.campaign || '')) bad.push(`${file} campaign 모양: ${plan.campaign}`);
  if (!/^paid_[a-z]+$/.test(plan.medium || '')) bad.push(`${file} medium 은 paid_ 로 시작해야 광고로 센다`);
  const seenKw = new Set();
  for (const g of plan.groups || []) {
    const at = `${file} [${g.key}]`;
    if (!KEY.test(g.key || '') || g.key.includes('__')) bad.push(`${at} 그룹 키 모양`);
    if (landingPaths && !landingPaths.has(g.landing)) bad.push(`${at} 랜딩 주소가 없는 화면: ${g.landing}`);
    if (g.headlines.length < 3 || g.headlines.length > 15) bad.push(`${at} 제목 ${g.headlines.length}개(3~15)`);
    if (g.descriptions.length < 2 || g.descriptions.length > 4) bad.push(`${at} 설명 ${g.descriptions.length}개(2~4)`);
    if (new Set(g.headlines).size !== g.headlines.length) bad.push(`${at} 같은 제목이 두 번`);
    for (const [list, max, name] of [[g.headlines, 30, '제목'], [g.descriptions, 90, '설명']]) {
      for (const s of list) {
        n += 1;
        if (width(s) > max) bad.push(`${at} ${name} ${width(s)}/${max}: ${s}`);
        for (const re of BANNED) if (re.test(s)) bad.push(`${at} ${name} 금지어 ${re}: ${s}`);
        for (const m of s.matchAll(/([\d,]+)원/g)) if (!A.won.has(Number(m[1].replace(/,/g, '')))) bad.push(`${at} 요금표에 없는 금액 ${m[0]}: ${s}`);
        for (const m of s.matchAll(/(\d+)일/g)) if (!A.days.has(Number(m[1]))) bad.push(`${at} 체험 기간이 요금표와 다름 ${m[0]}: ${s}`);
        const pd = /팀[^.]*?(\d+)명[^.]*?(\d+)일/.exec(s);
        if (pd && !A.pairs.has(`${pd[1]}|${pd[2]}`)) bad.push(`${at} 인원과 체험 기간의 짝이 요금표와 다름: ${s}`);
        const wd = /([\d,]+)원[^.]*?(\d+)일/.exec(s);
        if (wd && Number(wd[1].replace(/,/g, '')) > 0 && !A.wonDays.has(`${Number(wd[1].replace(/,/g, ''))}|${wd[2]}`)) bad.push(`${at} 금액과 체험 기간의 짝이 요금표와 다름: ${s}`);
        for (const m of s.matchAll(/(\d+)명/g)) if (!A.heads.has(Number(m[1]))) bad.push(`${at} 인원·고객 수가 요금표와 다름 ${m[0]}: ${s}`);
      }
    }
    const codes = new Set([g.default_code]);
    if (!KEY.test(g.default_code || '')) bad.push(`${at} 기본 키워드 코드(default_code) 없음`);
    for (const { code, text: kw, match: type } of g.keywords || []) {
      n += 1;
      if (!KEY.test(code || '') || codes.has(code)) bad.push(`${at} 키워드 코드가 없거나 겹침: ${kw} ${code}`);
      codes.add(code);
      if (!TYPES.has(type)) bad.push(`${at} 일치 유형: ${kw} ${type}`);
      if (seenKw.has(kw)) bad.push(`${at} 키워드가 두 그룹에: ${kw}`);
      seenKw.add(kw);
      for (const neg of plan.negatives || []) if (kw.toLowerCase().split(/\s+/).includes(neg.toLowerCase())) bad.push(`${at} 제외 키워드가 우리 키워드를 막음: ${neg} ↔ ${kw}`);
    }
  }
  return { bad, n };
}

function checkAdCopy(ROOT) {
  const dir = path.join(ROOT, 'dev-backend/config/ads'); const bad = []; let n = 0;
  if (!fs.existsSync(dir)) return { bad, n };
  const P = require(path.join(ROOT, 'dev-backend/config/plans.js'));
  const pages = JSON.parse(fs.readFileSync(path.join(ROOT, 'dev-frontend/public/seo-pages.json'), 'utf8')).pages || [];
  const paths = new Set(pages.map((p) => String(p.path).replace(/(.)\/$/, '$1')));
  for (const f of fs.readdirSync(dir).filter((x) => /^google-\d{6}.*\.json$/.test(x))) {
    const plan = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    if (plan.ended) continue;   // 끝난 광고는 옛 요금이어도 된다("ended": "YYYY-MM-DD")
    const r = checkPlan(plan, P, f, paths); bad.push(...r.bad); n += r.n;
  }
  return { bad, n };
}

module.exports = { checkAdCopy, checkPlan, width };

if (require.main === module) {
  const ROOT = process.env.PLANQ_GUARD_ROOT || path.join(__dirname, '../..');
  if (process.argv.includes('--selftest')) {
    const P = require(path.join(ROOT, 'dev-backend/config/plans.js'));
    const base = { campaign: 'x', medium: 'paid_search', negatives: ['양식'], groups: [{ key: 'a', landing: '/x', headlines: ['업무관리', '무료 시작', '월 9,900원'], descriptions: ['가나', '다라'], default_code: 'a00', keywords: [{ code: 'a01', text: '업무 관리', match: 'exact' }] }] };
    const mut = (f) => { const c = JSON.parse(JSON.stringify(base)); f(c.groups[0], c); return checkPlan(c, P).bad.length; };
    const cases = [
      ['그대로 = 통과', mut(() => {}) === 0],
      ['제목 32폭', mut((g) => { g.headlines[0] = '가'.repeat(16); }) > 0],
      ['옛 요금 9,000원', mut((g) => { g.headlines[2] = '월 9,000원'; }) > 0],
      ['체험 60일', mut((g) => { g.descriptions[0] = '60일 체험'; }) > 0],
      ['그룹웨어', mut((g) => { g.headlines[0] = '그룹웨어'; }) > 0],
      ['제외어가 키워드를 막음', mut((g) => { g.keywords = [{ code: 'a01', text: '견적서 양식', match: 'phrase' }]; }) > 0],
      ['인원·기간 짝 틀림(팀 5명 14일)', mut((g) => { g.headlines[0] = '팀 5명 14일 무료 체험'; }) > 0],
      ['금액·기간 짝 틀림(9,900원 30일)', mut((g) => { g.headlines[0] = '월 9,900원 · 30일 체험'; }) > 0],
      ['키워드 코드 겹침', mut((g) => { g.keywords.push({ code: 'a01', text: '업무 툴', match: 'phrase' }); }) > 0],
      ['medium cpc(광고로 안 셈)', mut((g, c) => { c.medium = 'cpc'; }) > 0],
    ];
    for (const [k, v] of cases) console.log(v ? 'PASS' : 'FAIL', k);
    process.exit(cases.every((c) => c[1]) ? 0 : 1);
  }
  const { bad, n } = checkAdCopy(ROOT);
  console.log(bad.length ? bad.join('\n') : `OK 광고 문구·키워드 ${n}개`);
  process.exit(bad.length ? 1 : 0);
}
