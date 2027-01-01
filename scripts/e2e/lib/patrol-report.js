// scripts/e2e/lib/patrol-report.js — 버튼 순찰 보고서(사람이 읽는 판정) 쓰기 · 덩어리 사이 이어쓰기 (2026-12-15)
//
//   왜: 밤 순찰이 7환경(≈160분)을 한 프로세스로 돌며 메모리 자리표(planq-chrome)를 통째로 쥐어 작업방 빌드가 1시간 넘게
//     줄에서 기다렸다(Irene 12-15 «이거 하나가 계속 몇 분 째 해결을 못하고 돌기만 하는 거야?»).
//     → nightly-patrol.sh 가 환경 덩어리마다 run.js 를 따로 띄워 자리를 매번 내놓는다(낮은 일이라 기다리던 빌드가 먼저 들어감).
//     그런데 보고서는 프로세스 메모리(report[])로 통째로 다시 써서 덩어리마다 앞 환경 결과를 덮었다 → 상태 파일(PATROL_STATE)에
//     환경 결과를 쌓고, 보고서는 언제나 상태 전체로 다시 그린다.
//   상태 파일 모양: { file, tStart, allEnvs[], meta{ownerRoutes, detailRoutes, missing[], clientRoutes, maxN}, report[], skipped[{env, reason}] }
//   부르는 곳: canary-button-patrol.js(환경 하나 끝날 때마다) · nightly-patrol.sh(덩어리를 못 돌았을 때 «미측정» 을 적을 때 — CLI)
//   CLI: node scripts/e2e/lib/patrol-report.js order <상태 파일> <덩어리...>   — 마지막으로 잰 날이 오래된 덩어리부터 한 줄로(nightly-patrol.sh)
//   CLI: node scripts/e2e/lib/patrol-report.js skip <상태 파일> <env,env> <이유>   (puppeteer·자리표를 부르지 않는다)
const fs = require('fs');
const path = require('path');

const DIR = '/opt/planq/logs/patrol';
const mins = (sec) => `${Math.floor(sec / 60)}분 ${sec % 60}초`;

function readState(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}

function writeState(p, st) {
  const tmp = `${p}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(st));
  fs.renameSync(tmp, p);
}

// 브라우저가 끊긴 채 끝난 환경인가 — 그렇다면 그 이유(문자열), 아니면 null (2026-12-28)
//   왜: 자리표 «비켜 주기» 가 크롬을 닫으면 남은 화면이 전부 «detached Frame / Connection closed» 로 순식간에 끝나는데 그 줄을
//     그 환경의 결과로 저장해 «끝남» 으로 쳤다 → 다시 돌 때 건너뛰고 종료 코드 0(12-27 실측 3환경). 끊긴 환경은 결과가 아니다 — 다시 잰다.
const BROKEN_MSG = /detached frame|frame (was|got) detached|connection closed|target closed|session closed|page crashed|not attached to an active page/i;
function brokenReason(row) {
  if (row.disconnected) return '브라우저가 끊김';
  const f = (row.findings || []).find((x) => (x.kind === '화면 응답 없음' || x.kind === 'FATAL') && BROKEN_MSG.test(x.detail || ''));
  return f ? `브라우저가 끊김(${f.route} — ${f.detail.slice(0, 60)})` : null;
}

// 같은 환경이 두 번 있으면(덩어리가 자리표 «비켜 주기» 로 다시 돌았을 때) 나중 것만 남긴다
function dedupe(rows) {
  const m = new Map();
  for (const r of rows) m.set(r.env, r);
  return [...m.values()];
}

// 보고서 그리기 — done 은 «모든 환경이 결과 또는 미측정으로 채워졌나» 로 판정한다(덩어리 하나가 끝났다고 끝이 아니다)
function render(st) {
  const report = dedupe(st.report || []);
  const skipped = (st.skipped || []).filter((s) => !report.some((r) => r.env === s.env));
  const all = st.allEnvs && st.allEnvs.length ? st.allEnvs : report.map((r) => r.env);
  const covered = report.length + skipped.length;
  const done = covered >= all.length;
  const m = st.meta || {};
  const lines = [
    `# 버튼 순찰 ${new Date().toISOString()}${done ? '' : ` — 도는 중(환경 ${covered}/${all.length} 끝남)`} · 걸린 시간 ${mins(Math.round((Date.now() - st.tStart) / 1000))}`,
    `화면 ${m.ownerRoutes || 0}(상세 ${m.detailRoutes || 0} 포함${m.missing && m.missing.length ? ' · 못 고른 상세: ' + m.missing.join(',') : ''}) · 고객 화면 ${m.clientRoutes || 0} × 환경 ${all.join(', ')} · 화면당 최대 ${m.maxN || 0}개`,
    '',
  ];
  // 환경 순서는 allEnvs 순서 그대로(돈 순서·미측정 섞여도 읽기 쉽게)
  const order = (e) => { const i = all.indexOf(e); return i < 0 ? 999 : i; };
  const rows = [...report.map((r) => ({ r })), ...skipped.map((s) => ({ s }))].sort((a, b) => order((a.r || a.s).env) - order((b.r || b.s).env));
  for (const { r, s } of rows) {
    if (s) { lines.push(`## ${s.env} — ⚪ 미측정(${s.reason})`, ''); continue; }
    const fails = r.findings.filter((f) => f.severity === 'FAIL');
    const warns = r.findings.filter((f) => f.severity === 'WARN');
    lines.push(`## ${r.env} — 누름 ${r.clicked} · 연 창 ${r.openedJudged} · 막은 쓰기 ${r.blocked} · 요청 한도(429) ${r.r429 || 0} · 실패 ${fails.length} · 경고 ${warns.length} · ${mins(r.sec || 0)}`);
    for (const f of [...fails, ...warns]) lines.push(`- [${f.severity}] ${f.route} · «${f.button}» · ${f.kind} — ${f.detail}`);
    lines.push('');
  }
  try {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(path.join(DIR, st.file), lines.join('\n'));
  } catch { /* 보고서 실패는 판정에 영향 없음 */ }
  return done;
}

// 덩어리 순서 — 마지막으로 제대로 잰 날이 오래된 것부터, 같으면 준 순서 그대로 (2027-01-01)
//   왜: 순서가 고정이라 예산이 모자란 밤마다 늘 같은 뒤쪽(고객 화면·아이패드)이 미측정이었다(12-26·12-27·12-31).
//   «어제 미측정이면 앞으로» 가 아니라 날짜로 정렬해야 그 밤에 또 끊겨도 차례가 돌아간다.
//   «쟀나» 는 report[] 로만 본다 — skipped[] 는 다시 재서 성공해도 옛 줄이 남는다. 누름 0 은 잰 것이 아니다.
//   꼬리(PATROL_TAG)가 똑같은 상태 파일만 읽는다 — 시험 실행이 밤 순서에 섞이지 않게.
function chunkOrder(statePath, chunks) {
  const m = path.basename(statePath).match(/^state-\d{4}-\d{2}-\d{2}(.*)\.json$/);
  if (!m) return chunks;
  const dir = path.dirname(statePath);
  const last = {};
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return chunks; }
  for (const n of names.sort()) {
    const k = n.match(/^state-(\d{4}-\d{2}-\d{2})(.*)\.json$/);
    if (!k || k[2] !== m[1]) continue;
    for (const r of (readState(path.join(dir, n)) || {}).report || []) if (r.clicked > 0 && !brokenReason(r)) last[r.env] = k[1];
  }
  const key = (c) => c.split(',').map((e) => last[e] || '').sort()[0];
  return chunks.map((c, i) => ({ c, i, k: key(c) })).sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.i - b.i)).map((x) => x.c);
}

module.exports = { readState, writeState, render, dedupe, brokenReason, chunkOrder };

if (require.main === module) {
  const [cmd, p, envs, ...why] = process.argv.slice(2);
  if (cmd === 'order' && p && envs) { console.log(chunkOrder(p, [envs, ...why]).join(' ')); process.exit(0); }
  if (cmd !== 'skip' || !p || !envs) { console.error('사용: patrol-report.js skip <상태 파일> <env,env> <이유>'); process.exit(2); }
  const st = readState(p);
  if (!st) {
    // 첫 덩어리부터 못 돌았다 — 상태 파일이 없으니 미측정만으로 보고서를 만든다
    console.error(`[patrol-report] 상태 파일 없음 — 새로 만든다: ${p}`);
  }
  const s = st || { file: `patrol-${new Date().toISOString().slice(0, 10)}${process.env.PATROL_TAG ? '-' + process.env.PATROL_TAG : ''}.log`, tStart: Date.now(), allEnvs: (process.env.PATROL_ALL_ENVS || envs).split(','), meta: {}, report: [], skipped: [] };
  s.skipped = s.skipped || [];
  for (const e of envs.split(',')) if (!s.skipped.some((x) => x.env === e)) s.skipped.push({ env: e, reason: why.join(' ') || '이유 없음' });
  writeState(p, s);
  render(s);
}
