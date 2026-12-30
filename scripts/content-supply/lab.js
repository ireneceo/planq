#!/usr/bin/env node
// PlanQ Lab(lab.planq.kr) 글 — 2주 1편 날짜 계산과 나가기 전 원고 검사. 규칙 정본 docs/marketing/lab/README.md
//   node lab.js next            → 마지막 업무 글 날짜(공개 주소를 읽기만) · 다음에 올릴 날 · 다음 원고
//   node lab.js check <원고.md>  → 규칙에 어긋나면 이유를 찍고 exit 1
//   node lab.js selftest        → 일부러 어긋난 원고가 걸리는지
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '../../docs/marketing/scene/blog');
const API = 'https://lab.planq.kr/wp-json/wp/v2/posts?per_page=100&_fields=date,slug,link';
const RESEARCH = 101; // 워드프레스 분류 «Research» = 업무 글
const GAP_DAYS = 14;
const LEN = [1200, 1800]; // 1,500자 안팎(머리 두 줄·주소 제외, 공백 포함)

// scene/README.md 2절 3·5·6번 + D142(«진단») + D128(«그룹웨어»)
const BANNED = ['AX', '운영체계', '워크플로우', '수익성 엔진', '컨텍스트 전환', '최적화', '혁신', '통합 플랫폼', '하나로 연결', '진단', '그룹웨어',
  '인수 확인', '연결 책임', '전자결재'];
const BANNED_RE = [
  [/(카톡|카카오톡|채팅)[^.\n]{0,20}(자동으로|저절로)(?![^.\n]{0,20}(아니|않))/, '카톡이 저절로 할 일이 된다는 말'],
  [/고객(도|까지)[^.\n]{0,12}(들어와야|옮겨 와야)[^.\n]{0,8}합니다/, '고객도 들어와야 한다는 말'],
  [/\d+\s*%|\d+\s*배/, '근거를 확인하지 않은 숫자'],
];

function check(text) {
  const bad = [];
  const body = text.split('\n').slice(1).filter((l) => !/^>|^https?:/.test(l.trim())).join('\n').trim();
  if (body.length < LEN[0] || body.length > LEN[1]) bad.push(`길이 ${body.length}자 — ${LEN[0]}~${LEN[1]}자`);
  for (const w of BANNED) {
    const re = /^[A-Z]+$/.test(w) ? new RegExp(`(?<![A-Za-z])${w}(?![A-Za-z])`) : new RegExp(w);
    if (re.test(text)) bad.push(`쓰지 않는 말: ${w}`);
  }
  for (const [re, why] of BANNED_RE) { const m = body.match(re); if (m) bad.push(`${why}: «${m[0]}»`); }
  const heads = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
  const at = (re) => heads.findIndex((h) => re.test(h));
  const [why, how, planq] = [at(/왜/), at(/오늘/), at(/PlanQ/)];
  if (!(why >= 0 && how > why && planq > how)) bad.push('순서: 장면 → «왜» → «오늘 …» → «PlanQ에서는» 제목이 이 차례로 있어야 한다');
  if (text.split('\n## ')[0].split('\n').slice(1).filter((l) => l.trim() && !l.startsWith('>')).length < 2) bad.push('맨 앞 장면이 없다(두 문단 이상)');
  const steps = (text.split(/^## /m).find((s) => /^[^\n]*오늘/.test(s)) || '').match(/^\d+\. /gm) || [];
  if (steps.length !== 3) bad.push(`오늘 할 수 있는 것 ${steps.length}가지 — 3가지여야 한다`);
  if (!/같은 화면|한 화면/.test(text.split(/^## /m).find((s) => /^[^\n]*PlanQ/.test(s)) || '')) bad.push('«우리 팀은 한 화면에서 본다» 한 줄이 없다');
  if (!text.includes('무료 시작 상담 30분')) bad.push('«무료 시작 상담 30분» 이 없다');
  if (!/https:\/\/planq\.kr\/start-call\/\?utm_source=lab&utm_medium=referral&utm_campaign=scene_\w+/.test(text)) bad.push('상담 주소·표식(utm_source=lab … scene_번호)이 없다');
  if ((text.match(/https:\/\/planq\.kr/g) || []).length > 1) bad.push('PlanQ 링크는 글 하나에 하나');
  return bad;
}

async function next() {
  const r = await fetch(`${API}&categories=${RESEARCH}`, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`lab 읽기 실패 HTTP ${r.status}`);
  const posts = await r.json();
  if (!posts.length) throw new Error('lab 업무 글이 0편으로 읽힌다 — 분류 번호를 확인한다');
  const last = posts[0];
  const due = new Date(Date.parse(`${last.date.slice(0, 10)}T00:00:00Z`) + GAP_DAYS * 86400000).toISOString().slice(0, 10);
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const live = new Set(posts.map((p) => p.slug));
  const files = fs.readdirSync(DIR).filter((f) => /^\d+-lab-.*\.md$/.test(f)).sort();
  const todo = files.find((f) => !live.has((fs.readFileSync(path.join(DIR, f), 'utf8').match(/주소 이름: ([a-z0-9-]+)/) || [])[1]));
  console.log(`마지막 업무 글: ${last.date.slice(0, 10)} ${last.link}`);
  console.log(`다음에 올릴 날: ${due}${due <= today ? ' (올릴 때가 됐다)' : ' (그 전에는 올리지 않는다)'}`);
  console.log(`다음 원고: ${todo ? `docs/marketing/scene/blog/${todo}` : '없음 — docs/marketing/lab/README.md 대로 새로 쓴다'}`);
}

function selftest() {
  const good = fs.readFileSync(path.join(DIR, '01-lab-who-does-it.md'), 'utf8');
  const cases = [
    ['그대로', good, 0],
    ['금지어', good.replace('월요일 아침', '워크플로우 최적화'), 1],
    ['3가지 아님', good.replace(/^3\. .*$/m, ''), 1],
    ['순서 바뀜', good.replace('## 왜 생길까요', '## 배경'), 1],
    ['상담 없음', good.replace(/무료 시작 상담 30분/g, '문의'), 1],
    ['한 화면 없음', good.replace(/같은 화면/g, '그곳'), 1],
    ['카톡 자동', good.replace('고객은 하던 대로 부탁하면 됩니다.', '카톡이 자동으로 할 일이 됩니다.'), 1],
    ['숫자', good.replace('월요일 아침', '실수가 30% 줄었습니다'), 1],
    ['링크 둘', `${good}\nhttps://planq.kr/pricing/`, 1],
    ['너무 짧음', good.replace(/^바빠서 빠진[^]*?(?=## 오늘)/m, ''), 1],
    ['너무 김', good.replace('## 왜', `${'가'.repeat(1500)}\n\n## 왜`), 1],
  ];
  let fail = 0;
  for (const [name, text, want] of cases) {
    const got = check(text);
    const ok = want ? got.length > 0 && text !== good : got.length === 0;
    if (!ok) fail += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${got.length ? ` — ${got.join(' / ')}` : ''}`);
  }
  return fail ? 1 : 0;
}

(async () => {
  const [cmd, file] = process.argv.slice(2);
  if (cmd === 'next') return next();
  if (cmd === 'selftest') { process.exitCode = selftest(); return undefined; }
  if (cmd === 'check' && file) {
    const bad = check(fs.readFileSync(file, 'utf8'));
    console.log(bad.length ? `걸림 ${bad.length}건\n- ${bad.join('\n- ')}` : '통과');
    process.exitCode = bad.length ? 1 : 0;
    return undefined;
  }
  console.error('사용: node lab.js <next|check 원고.md|selftest>');
  process.exitCode = 2;
  return undefined;
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
