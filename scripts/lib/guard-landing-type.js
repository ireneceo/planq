// 공개 페이지 글자 기준 검사 — pages/Landing · components/Landing 은 글자 크기를 직접 쓰지 않고 landingType.ts 의 조각(LT.*)만 쓴다 (2026-12-30).
//   까닭: 화면마다 13·15·19·22px 를 직접 적어 구역 제목 36 바로 아래가 15 였다(Irene «소제목이 너무 작은데 전체 기준이 잘못 된건가봐»).
//   기준표 자체도 본다 — 정한 크기만 · 14 미만 금지. 양성 대조: node scripts/lib/guard-landing-type.js --selftest
const fs = require('fs');
const path = require('path');

const DIRS = ['dev-frontend/src/pages/Landing', 'dev-frontend/src/components/Landing'];
const HOME = 'dev-frontend/src/components/Landing/landingType.ts';
const SCALE = new Set([14, 16, 17, 18, 20, 24, 28, 32, 36, 48]);
const RAW = /font-size\s*:|\bfontSize\b|(?<![-\w])font\s*:[^;`'"]*\d(?:px|rem|em)\b/;

const checkSource = (rel, src) => src.split('\n')
  .map((line, i) => [line, i + 1])
  .filter(([line]) => RAW.test(line) && !/^\s*(\/\/|\*|\/\*)/.test(line))
  .map(([line, n]) => `${rel}:${n} 글자 크기를 직접 씀 → landingType.ts 의 LT.* 를 쓴다: ${line.trim().slice(0, 80)}`);

const checkScale = (src) => {
  const nums = [...src.matchAll(/:\s*size\(([^)]*)\)/g)].flatMap((m) => m[1].split(',').map((x) => Number(x.trim())));
  const bad = nums.filter((n) => !SCALE.has(n)).map((n) => `${HOME} 정하지 않은 크기 ${n}px (14 미만 금지 · 기준 ${[...SCALE].join('·')})`);
  if (nums.length < 7) bad.push(`${HOME} 기준표를 읽지 못함(${nums.length}개)`);
  return bad;
};

function checkLandingType(root) {
  const bad = []; let n = 0;
  for (const d of DIRS) for (const f of fs.readdirSync(path.join(root, d), { recursive: true })) {
    const rel = `${d}/${f}`;
    if (!/\.tsx?$/.test(rel) || rel === HOME) continue;
    n += 1; bad.push(...checkSource(rel, fs.readFileSync(path.join(root, rel), 'utf8')));
  }
  bad.push(...checkScale(fs.readFileSync(path.join(root, HOME), 'utf8')));
  return { bad, n };
}

module.exports = { checkLandingType };

if (require.main === module) {
  const root = path.join(__dirname, '../..');
  if (process.argv.includes('--selftest')) {
    const cases = [
      [checkSource('x', 'const A = styled.p`font-size: 0.8125rem;`').length, 1], [checkSource('x', '<p style={{ fontSize: 12 }}>').length, 1],
      [checkSource('x', 'font: 500 13px/1 Outfit;').length, 1], [checkSource('x', 'const A = styled.p`${LT.body} font-weight: 400;`').length, 0],
      [checkSource('x', '  font: inherit; ${LT.small}').length, 0], [checkScale('a: size(13), b: size(14), c: size(16), d: size(18, 17), e: size(20, 18), f: size(24, 20), g: size(48, 32)').length, 1],
    ];
    const ok = cases.every(([a, b]) => a === b); console.log(ok ? '✓ 대조 6건' : `✗ ${JSON.stringify(cases)}`); process.exit(ok ? 0 : 1);
  }
  const { bad, n } = checkLandingType(root); bad.forEach((x) => console.log(x)); console.log(`파일 ${n} · 위반 ${bad.length}`); process.exit(bad.length ? 1 : 0);
}
