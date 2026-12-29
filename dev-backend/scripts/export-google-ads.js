// 구글 광고 화면에 넣을 것 — 정본(config/ads/google-*.json)에서 만든다 (2026-12-29 · docs/ads/GOOGLE_SEARCH_2W_DESIGN.md)
//   node scripts/export-google-ads.js <나갈 폴더>  → keywords.csv(Google Ads Editor 로 가져오기) · 붙여넣기.md(화면에서 직접 넣을 때)
//   사람이 utm 을 손으로 치지 않게 한다 — 여기서 나온 주소·코드가 대장(seed-google-campaign.js)과 같은 값이다.
const fs = require('fs');
const path = require('path');

const out = process.argv[2];
if (!out) { console.error('쓰는 법: node scripts/export-google-ads.js <나갈 폴더>'); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
const dir = path.join(__dirname, '../config/ads');
const SITE = 'https://planq.kr';
const cell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
for (const f of fs.readdirSync(dir).filter((x) => /^google-.*\.json$/.test(x))) {
  const p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  if (p.ended) continue;
  // {_k} = 키워드마다 붙인 맞춤 매개변수, 없으면 광고그룹 기본값(a00)이 들어간다
  const suffix = (g) => `utm_source=${p.source}&utm_medium=paid_search&utm_campaign=${p.campaign}&utm_content=${g.key}__${g.creative}&utm_term={_k}`;
  const url = (g) => `${SITE}${g.landing.replace(/\/?$/, '/')}`;
  const kw = [['Campaign', 'Ad Group', 'Keyword', 'Criterion Type', 'Final URL', 'Final URL suffix', 'Custom parameters']];
  for (const g of p.groups) for (const k of g.keywords) kw.push([p.campaign, g.key, k.text, k.match === 'exact' ? 'Exact' : 'Phrase', url(g), suffix(g), `{_k}=${k.code}`]);
  for (const t of p.negatives) kw.push([p.campaign, '', t, 'Campaign Negative Broad', '', '', '']);
  fs.writeFileSync(path.join(out, `${p.campaign}-keywords.csv`), `\uFEFF${kw.map((r) => r.map(cell).join(',')).join('\n')}\n`);
  const md = [`# 구글 검색광고 — 화면에 넣을 값 (${p.campaign})`, '', '글자를 고치면 측정이 갈라집니다. 여기 있는 그대로 붙여 넣습니다.', ''];
  for (const g of p.groups) {
    md.push(`## 광고그룹 이름: \`${g.key}\` (${g.name})`, '', `- 최종 URL: \`${url(g)}\``, `- 최종 URL 접미어: \`${suffix(g)}\``, `- 광고그룹 맞춤 매개변수: \`{_k}\` = \`${g.default_code}\``, '', '**제목 15**', '', ...g.headlines.map((h, i) => `${i + 1}. ${h}`), '', '**설명 4**', '', ...g.descriptions.map((h, i) => `${i + 1}. ${h}`), '',
      '**키워드** (키워드마다 맞춤 매개변수 `{_k}` 값)', '', '| 키워드 칸에 넣을 글자 | 유형 | {_k} |', '|---|---|---|', ...g.keywords.map((k) => `| ${k.match === 'exact' ? `[${k.text}]` : `"${k.text}"`} | ${k.match === 'exact' ? '일치' : '구문'} | ${k.code} |`), '');
  }
  md.push('## 제외 키워드 (캠페인 전체)', '', '```', ...p.negatives, '```', '');
  fs.writeFileSync(path.join(out, `${p.campaign}-paste.md`), md.join('\n'));
  console.log(`[export-google-ads] ${p.campaign}: 키워드 ${kw.length - 1 - p.negatives.length} · 제외 ${p.negatives.length} → ${out}`);
}
