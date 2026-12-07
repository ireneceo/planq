// 업무 후보 덩어리 제안 측정 (docs/TASK_CANDIDATE_MERGE_DESIGN.md B · Fable 측정 기준)
//   고정 사례 __tests__/fixtures/candidate-bundle-cases.json — 묶여야 함 10 · 묶이면 안 됨 10, 각 RUNS 회.
//   (a) 추출 회귀: 덩어리 칸 없는 옛 프롬프트와 후보 건수(사례별 최빈값)가 같은가
//   (b) «안 됨» 사례에서 덩어리가 붙는 실행 ≤ 1/10
//   (c) «됨» 사례에서 기대 개수가 정확히 한 덩어리인 실행 ≥ 8/10
//   DB 쓰기 없음. AI 호출 = 사례 20 × RUNS × 2(옛·새). 사용: node scripts/check-candidate-bundle.js [--runs 3] [--new-only]
require('dotenv').config();
const path = require('path');
const { callLLM } = require('../services/llm');
const { buildExtractionPrompt, finalizeBundles } = require('../services/task_extractor');

const argRuns = process.argv.indexOf('--runs');
const RUNS = argRuns > 0 ? Number(process.argv[argRuns + 1]) : 3;
const NEW_ONLY = process.argv.includes('--new-only');
const fx = require(path.join(__dirname, '../__tests__/fixtures/candidate-bundle-cases.json'));

// (a) 기준선 = 커밋된(HEAD) 프롬프트 그대로 — 새 프롬프트에서 몇 줄을 지워 흉내 내면 change_kind·deliverable 이 남아
//   «옛» 이 옛 것이 아니게 된다(Fable 검증 비차단 지적 2026-12-07). HEAD 판을 잠깐 같은 폴더에 꺼내 쓰고 바로 지운다.
//   이 변경이 커밋된 뒤에는 HEAD 가 새 프롬프트라 --base <커밋> 으로 비교 기준을 준다(기본 HEAD).
const BASE = (() => { const i = process.argv.indexOf('--base'); return i > -1 ? process.argv[i + 1] : 'HEAD'; })();
let headBuild = null;
function loadBasePrompt() {
  const fs = require('fs'); const path = require('path'); const { execFileSync } = require('child_process');
  const src = execFileSync('git', ['show', `${BASE}:dev-backend/services/task_extractor.js`], { cwd: path.join(__dirname, '..'), encoding: 'utf8' });
  const tmp = path.join(__dirname, '..', 'services', `.task_extractor_base_${process.pid}.js`);
  fs.writeFileSync(tmp, src);
  try { headBuild = require(tmp).buildExtractionPrompt; } finally { fs.unlinkSync(tmp); }
}
function oldPrompt(_p, c) {
  if (!headBuild) loadBasePrompt();
  return headBuild(c.text, fx.members, 'ko', fx.participants);
}
async function extract(prompt) {
  const r = await callLLM({ purpose: 'task_extract', messages: [{ role: 'system', content: prompt }], json: true, temperature: 0.1, maxTokens: 1500, fallback: '{"tasks":[]}' });
  if (r.fallback) throw new Error('llm_fallback');
  try { const j = JSON.parse(r.content); return Array.isArray(j.tasks) ? j.tasks : []; } catch { return []; }
}
const mode = (arr) => { const m = new Map(); arr.forEach((x) => m.set(x, (m.get(x) || 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]; };

(async () => {
  const rows = [];
  for (const c of fx.cases) {
    const p = buildExtractionPrompt(c.text, fx.members, 'ko', fx.participants);
    // 사례 글의 [msg_id:N HH:MM] 에서 시각 — 채팅 경로처럼 «연속 30분» 을 코드로도 본다
    const tmap = new Map([...c.text.matchAll(/\[msg_id:(\d+) (\d\d):(\d\d)\]/g)].map((m) => [Number(m[1]), (Number(m[2]) * 60 + Number(m[3])) * 60000]));
    const newCounts = []; const oldCounts = []; let good = 0; let single = 0; const detail = [];
    for (let i = 0; i < RUNS; i++) {
      const tasks = finalizeBundles(await extract(p), { timeOf: (id) => tmap.get(id) });
      newCounts.push(tasks.length);
      const groups = new Map();
      tasks.forEach((t) => { if (t._bundle_key) groups.set(t._bundle_key, (groups.get(t._bundle_key) || 0) + 1); });
      const sizes = [...groups.values()];
      // 묶음 사례: 후보 2개 이상이면 전부 한 덩어리 · 1개면 이미 한 업무(판정 제외 → 맞음으로 세되 따로 표시)
      const ok = c.bundle ? (tasks.length < 2 || (sizes.length === 1 && sizes[0] === tasks.length)) : sizes.length === 0;
      if (c.bundle && tasks.length < 2) single += 1;
      if (ok) good += 1;
      detail.push(`${tasks.length}건/덩어리[${sizes.join(',')}]`);
      if (!NEW_ONLY) oldCounts.push((await extract(oldPrompt(p, c))).length);
    }
    rows.push({ id: c.id, bundle: c.bundle, good, single, newMode: mode(newCounts), oldMode: NEW_ONLY ? null : mode(oldCounts), detail: detail.join(' ') });
    console.log(`${c.id.padEnd(4)} ${c.bundle ? '묶음' : '단독'} 맞음 ${good}/${RUNS} · 새 ${newCounts.join(',')}${NEW_ONLY ? '' : ' · 옛 ' + oldCounts.join(',')} · ${detail.join(' ')}`);
  }
  const B = rows.filter((r) => r.bundle); const N = rows.filter((r) => !r.bundle);
  const bOk = B.filter((r) => r.good * 2 > RUNS).length;            // 사례별 과반 실행이 정확
  const nBad = N.filter((r) => r.good * 2 <= RUNS).length;          // 사례별 과반 실행이 잘못 묶음
  const nBadRuns = N.reduce((s, r) => s + (RUNS - r.good), 0);
  const countDiff = NEW_ONLY ? null : rows.filter((r) => r.newMode !== r.oldMode).map((r) => `${r.id}(옛${r.oldMode}→새${r.newMode})`);
  console.log('\n── 판정 ──');
  if (!NEW_ONLY) console.log(`(a) 후보 건수 최빈값 차이: ${countDiff.length}건 ${countDiff.join(' ')}`);
  console.log(`(b) 묶이면 안 됨 사례 중 잘못 묶음(과반): ${nBad}/10 (실행 단위 ${nBadRuns}/${N.length * RUNS}) — 기준 ≤ 1/10 → ${nBad <= 1 ? 'PASS' : 'FAIL'}`);
  console.log(`(c) 묶여야 함 사례 중 정확(과반): ${bOk}/10 — 기준 ≥ 8/10 → ${bOk >= 8 ? 'PASS' : 'FAIL'} (그중 후보 1개로 나와 판정 제외 실행 ${B.reduce((x, r) => x + r.single, 0)}/${B.length * RUNS})`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
