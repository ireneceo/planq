// 기능 영상 다시 만들기 — 화면이 크게 바뀐 기능을 알아차려 영상을 새로 만들고 운영으로 넘긴다 (docs/DEMO_VIDEO_DESIGN.md §22 · 2026-12-22)
//
//   매일 scripts/wiki-shots-daily.sh 끝에서 돈다. 하는 일 순서:
//     ① 넘기기 — 앞서 다시 만든 영상이 완성됐으면(개발서버 링크 대기) 운영 계획표에 넣는다 → 운영 작업자가 완성본만 올림 → Irene 이 [유튜브에 올리기]
//     ② 알아차리기 — 오늘 찍은 도움말 그림을 «마지막 녹화 때 화면»(video-engine/out/refs)과 견준다
//     ③ 다시 만들기 — 조건을 다 채운 기능 **하루 1개**: 녹화 → 개발서버 계획표(설명·쇼츠 두 판) → 개발서버 작업자가 렌더
//   조건(모두): 화면 10% 이상 달라짐 · 이틀 연속(찍은 날 기준) · 마지막 제작 뒤 30일 · 진행 중인 것 없음 · 운영이 «교체 가능» 이라 답함
//   스위치 VIDEO_REFRESH_AUTO: 0 = 후보만 로그에 적고 아무것도 만들지 않는다 · 1(2026-12-30 부터) = 만든다. 켜는 기준은 --judge.
//
// 실행: node scripts/video-refresh.js                         매일 도는 그대로
//       node scripts/video-refresh.js --feature=qsale --force  손 실행(문턱·이틀·30일을 건너뜀 · 스위치와 무관)
//       node scripts/video-refresh.js --judge                  7일 기록으로 켜도 되는지 판정
//   결과 한 줄 logs/patrol/video-refresh.log · 상태 video-engine/out/refresh-state.json · 끝 코드 0 정상 · 1 실패
require('../dev-backend/node_modules/dotenv').config({ path: require('path').join(__dirname, '../dev-backend/.env'), quiet: true });
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync, execFileSync } = require('child_process');
const { changedRatio } = require('./lib/shot-diff');

const ROOT = path.join(__dirname, '..');
const BE = path.join(ROOT, 'dev-backend');
const FC = require('../dev-backend/services/video/featureCatalog');
const REMAKE_RATIO = 0.10;
const COOLDOWN_DAYS = 30;
const NOISE_MAX = 0.05;     // 켜는 기준 — 하루 사이 흔들림이 이보다 작아야 한다
const JUDGE_DAYS = 7;
const DAY = 86400_000;
const PATHS = {
  shots: path.join(ROOT, 'dev-frontend/public/wiki-img'),
  taken: path.join(ROOT, 'video-engine/out/shots-taken.json'),
  refs: path.join(ROOT, 'video-engine/out/refs'),
  state: path.join(ROOT, 'video-engine/out/refresh-state.json'),
  features: path.join(ROOT, 'video-engine/out/features'),
  rec: path.join(ROOT, 'video-engine/out/shots'),
  log: path.join(ROOT, 'logs/patrol/video-refresh.log'),
};
const day = (d) => d.toISOString().slice(0, 10);
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(`${f}.tmp`, JSON.stringify(v, null, 1)); fs.renameSync(`${f}.tmp`, f); };
const shotFile = (P, k) => path.join(P.shots, `shot-${k}-ko.webp`);
const refFile = (P, k) => path.join(P.refs, `${k}.webp`);

/** 기준 그림 — 없는 것만 지금 그림으로 채운다(처음 한 번 · 일괄 다시 만들기는 하지 않는다) */
function fillRefs(P, keys, now, { replace = false } = {}) {
  fs.mkdirSync(P.refs, { recursive: true });
  const meta = readJson(path.join(P.refs, 'refs.json'), {});
  for (const k of keys) {
    if (!fs.existsSync(shotFile(P, k)) || (!replace && fs.existsSync(refFile(P, k)))) continue;
    fs.copyFileSync(shotFile(P, k), refFile(P, k));
    meta[k] = { at: now.toISOString() };
  }
  writeJson(path.join(P.refs, 'refs.json'), meta);
}

/** 오늘 찍은 화면만 센다 — 안 찍은 날은 같은 그림이라 새 증거가 아니다. 같은 날 두 번 돌아도 하루로 */
async function observe(P, state, now) {
  const today = day(now);
  const taken = readJson(P.taken, null);
  const fresh = taken && taken.date === today ? taken.shots : {};
  state.streak = state.streak || {}; state.obs = state.obs || {};
  const ratios = {};
  for (const f of FC.FEATURES) for (const k of f.shots) {
    if (!fs.existsSync(shotFile(P, k)) || !fs.existsSync(refFile(P, k))) continue;
    ratios[k] = +(await changedRatio(fs.readFileSync(refFile(P, k)), fs.readFileSync(shotFile(P, k)))).toFixed(4);
    if (!(k in fresh)) continue;
    const s = state.streak[k] || [];
    state.streak[k] = ratios[k] >= REMAKE_RATIO ? [...new Set([...s, today])].slice(-5) : [];
  }
  if (Object.keys(fresh).length) state.obs[today] = fresh;    // 하루 사이 흔들림(지난 그림 대비) — --judge 가 읽는다
  for (const d of Object.keys(state.obs).sort().slice(0, -30)) delete state.obs[d];
  return ratios;
}

const lastMade = (P, key) => Math.max(0, ...FC.VARIANT_KEYS.map((v) => Date.parse(readJson(path.join(P.features, `${key}--${v}`, 'result.json'), {}).saved_at) || 0));

/** 바뀐 기능과 왜 되는지·안 되는지 — 많이 바뀐 순 */
function candidates(P, state, ratios, now) {
  const out = [];
  for (const f of FC.FEATURES) {
    const hit = f.shots.filter((k) => ratios[k] >= REMAKE_RATIO);
    if (!hit.length) continue;
    const ratio = Math.max(...hit.map((k) => ratios[k]));
    let why = null;
    if (!hit.some((k) => (state.streak[k] || []).length >= 2)) why = '하루째';
    else if (now - lastMade(P, f.key) < COOLDOWN_DAYS * DAY) why = '만든 지 30일 안';
    else if ((state.inflight || {})[f.key]) why = '이미 만드는 중';
    out.push({ key: f.key, shots: hit, ratio, why });
  }
  return out.sort((a, b) => b.ratio - a.ratio);
}

/** 7일 기록 판정 — 찍은 날의 하루 사이 흔들림이 모두 5% 아래인가(정말 화면이 바뀐 날도 섞여 있으니 넘은 화면은 그날 바뀐 코드를 보고 가른다) */
function judge(state) {
  const days = Object.keys(state.obs || {}).sort();
  const over = [];
  for (const d of days) for (const [k, r] of Object.entries(state.obs[d])) if (r >= NOISE_MAX) over.push({ day: d, shot: k, ratio: r });
  return { days: days.length, enough: days.length >= JUDGE_DAYS, over, ok: days.length >= JUDGE_DAYS && !over.length };
}

// ── 바깥 손(시험에서는 바꿔 끼운다) ──
/** 운영 계획 문 — 상황판과 같은 열쇠·같은 호출기. unsupported = 운영에 아직 이 기능이 배포되지 않음 */
function prodRemake(items, { dry }) {
  const tmp = path.join(ROOT, 'video-engine/out', `remake-${process.pid}.json`);
  fs.writeFileSync(tmp, JSON.stringify({ remake: items, dry }));
  try {
    const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/content-supply/supply.js'), 'call', 'POST', '/video-plan', tmp], { encoding: 'utf8', timeout: 60000 });
    let j = null; try { j = JSON.parse(r.stdout); } catch { /* 응답 없음 */ }
    if (j && j.success && j.data && Array.isArray(j.data.rows)) return { ok: true, rows: j.data.rows };
    return { ok: false, unsupported: !!(j && j.message === 'bad_only'), error: (j && j.message) || String(r.stderr || '').trim().slice(0, 160) || 'no_response' };
  } finally { fs.rmSync(tmp, { force: true }); }
}

/** 녹화 — 임시 폴더에 찍고, 옛 녹화본에 있던 순간이 다 찍혔을 때만 바꾼다(실패·중간에 끊김 = 아무것도 안 바뀜) */
function record(P, scenes) {
  execFileSync('node', ['scripts/seed-demo-workspace.js'], { cwd: BE, stdio: ['ignore', 'ignore', 'inherit'] });   // 데모 날짜를 오늘로
  const stage = path.join(P.rec, '..', 'shots-new');
  fs.rmSync(stage, { recursive: true, force: true });
  try {
    const r = spawnSync(process.execPath, [path.join(ROOT, 'video-engine/capture/record.js'), `--only=${scenes.join(',')}`], { cwd: ROOT, stdio: 'inherit', timeout: 3 * 3600_000, env: { ...process.env, VIDEO_SHOTS_DIR: stage, PLANQ_CHROME_MB: process.env.PLANQ_CHROME_MB || '3000' } });
    if (r.status !== 0) throw new Error(`녹화 끝 코드 ${r.status}`);
    swapIn(P, stage, scenes);
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}
/** 새로 찍은 장면을 다 확인한 뒤 한꺼번에 바꾼다 */
function swapIn(P, stage, scenes) {
  for (const s of scenes) {
    const now = beatsOf(path.join(stage, s));
    const lost = beatsOf(path.join(P.rec, s)).filter((b) => !now.includes(b));
    if (!now.length || lost.length || !fs.existsSync(path.join(stage, s, 'raw.mp4'))) throw new Error(`${s} 장면이 덜 찍힘(${lost.join(',') || '순간 0'}) — 화면이 바뀌어 녹화 대본(record.js)을 고쳐야 한다`);
  }
  for (const s of scenes) { fs.rmSync(path.join(P.rec, s), { recursive: true, force: true }); fs.renameSync(path.join(stage, s), path.join(P.rec, s)); }
}
/** 영상 작업자가 지금 코드로 떠 있나 — 옛 코드면 rev 를 몰라 옛 완성본을 그대로 올린다. 문제면 이유 한 줄 */
function workerProblem() {
  let list; try { list = JSON.parse(execFileSync('pm2', ['jlist'], { encoding: 'utf8', timeout: 20000, maxBuffer: 1 << 26 })); } catch { return '작업자 상태를 못 읽음'; }
  const mtime = fs.statSync(path.join(ROOT, 'video-engine/worker.js')).mtimeMs;
  for (const n of ['planq-video-worker', 'planq-video-worker-prod']) {
    const p = list.find((x) => x.name === n);
    if (!p || p.pm2_env.status !== 'online') return `${n} 꺼져 있음`;
    if (p.pm2_env.pm_uptime < mtime) return `${n} 가 옛 코드로 떠 있음 — pm2 restart ${n}`;
  }
  return null;
}
/** 그 장면에서 실제로 찍힌 순간들 — 강조할 곳을 못 찾으면 focus 가 빠지므로 같이 센다 */
function beatsOf(dir) {
  const ev = (readJson(path.join(dir, 'shot.json'), {}).events) || [];
  let beat = null; const out = [];
  for (const e of ev) { if (e.type === 'beat') { beat = e.key; out.push(beat); } else if (e.type === 'focus' && beat) out.push(`${beat}+focus`); }
  return [...new Set(out)];
}

const realDeps = () => {
  const { planRemake } = require('../dev-backend/services/video/remake');
  const { VideoProject } = require('../dev-backend/models');
  return {
    prod: prodRemake, record, planRemake, workerProblem,
    projects: (ids) => VideoProject.findAll({ where: { id: ids }, attributes: ['id', 'feature_key', 'variant', 'status', 'remake_rev', 'review_reason'], raw: true }),
    producing: () => VideoProject.count({ where: { status: 'producing' } }),
  };
};

/** ① 넘기기 — 완성된 판만. 운영이 거절하면(아직 배포 전·먼저 만든 것이 열려 있음) 다음 날 다시 */
async function handOver(state, deps, notes) {
  for (const [key, f] of Object.entries(state.inflight || {})) {
    const rows = await deps.projects(f.ids);
    const live = rows.filter((r) => r.remake_rev === f.rev && r.status !== 'archived' && !f.handed.includes(r.variant));
    const ready = live.filter((r) => r.status === 'awaiting_link');
    for (const r of live.filter((x) => ['failed', 'needs_review'].includes(x.status))) notes.push(`${key}/${r.variant} 확인 필요(${r.status}${r.review_reason ? ` ${r.review_reason}` : ''} · 개발서버 영상 공방 #${r.id})`);
    if (ready.length) {
      const res = deps.prod(ready.map((r) => ({ feature_key: key, variant: r.variant, rev: f.rev })), { dry: false });
      for (const x of res.rows || []) { if (x.ok) f.handed.push(x.variant); notes.push(`${key}/${x.variant} ${x.ok ? '운영에 넘김' : `못 넘김(${x.error})`}`); }
      if (!res.ok) notes.push(`${key} 못 넘김(${res.unsupported ? '운영에 아직 배포 전' : res.error})`);
    }
    if (!live.some((r) => !f.handed.includes(r.variant))) delete state.inflight[key];
  }
}

/** ③ 한 기능 다시 만들기 */
async function remakeOne(P, state, deps, key, now, notes, { force = false } = {}) {
  const f = FC.byKey[key];
  const rev = `${day(now).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex')}`;
  const items = FC.VARIANT_KEYS.map((variant) => ({ feature_key: key, variant, rev }));
  const w = deps.workerProblem();
  if (w) { notes.push(`${key} 미룸 — ${w}`); return false; }
  const can = deps.prod(items, { dry: true });
  const no = can.ok ? can.rows.filter((r) => !r.ok) : [];
  if (no.length) { notes.push(`${key} 운영이 교체 못 한다고 답함(${no.map((r) => `${r.variant} ${r.error}`).join(' · ')})`); return false; }
  if (!can.ok && !force) { notes.push(`${key} 운영에 못 물어봄(${can.unsupported ? '아직 배포 전' : can.error})`); return false; }
  const mine = await deps.planRemake({ items, requirePublished: false, dry: true });
  if (mine.rows.some((r) => !r.ok)) { notes.push(`${key} 개발서버에 이미 만드는 중(${mine.rows.filter((r) => !r.ok).map((r) => r.error).join(' · ')})`); return false; }
  if (await deps.producing()) { notes.push(`${key} 미룸 — 다른 영상을 만드는 중이라 녹화본을 바꾸지 않는다`); return false; }
  await deps.record(P, f.scenes);
  const out = await deps.planRemake({ items, requirePublished: false });
  // 요청이 들어간 뒤에만 기준 그림을 바꾼다 — 먼저 바꾸면 요청이 실패했을 때 다음 날 «안 바뀜» 으로 잊는다
  fillRefs(P, f.shots, now, { replace: true });
  for (const k of f.shots) delete (state.streak || {})[k];
  state.inflight = { ...(state.inflight || {}), [key]: { rev, ids: out.rows.filter((r) => r.ok).map((r) => r.project_id), handed: [], at: now.toISOString() } };
  notes.push(`${key} 다시 만들기 시작(${rev} · 개발서버 ${out.rows.map((r) => (r.ok ? `#${r.project_id}` : `${r.variant} ${r.error}`)).join(' ')})`);
  return true;
}

async function run({ P = PATHS, deps, now = new Date(), auto = process.env.VIDEO_REFRESH_AUTO === '1', feature = null, force = false } = {}) {
  const state = readJson(P.state, {});
  const notes = [];
  const save = () => writeJson(P.state, state);
  const allShots = FC.FEATURES.flatMap((f) => f.shots);
  fillRefs(P, allShots, now);
  if (feature) {
    if (!FC.isFeatureKey(feature)) throw new Error(`모르는 기능 ${feature}`);
    if (!force) throw new Error('손 실행은 --force 와 같이');
    const cur = (state.inflight || {})[feature];
    if (cur) {   // 다 만들었지만 아직 운영에 하나도 안 넘긴 것은 버리고 새로 만들 수 있다(보고 마음에 안 들 때)
      const rows = await deps.projects(cur.ids);
      if (cur.handed.length || rows.some((r) => ['planned', 'producing'].includes(r.status))) throw new Error(`${feature} 는 이미 만드는 중(${cur.rev})`);
    }
    try { await remakeOne(P, state, deps, feature, now, notes, { force: true }); } finally { save(); }
    return { notes, state };
  }
  await handOver(state, deps, notes); save();
  const ratios = await observe(P, state, now); save();
  const cand = candidates(P, state, ratios, now);
  for (const c of cand) notes.push(`${c.key} ${(c.ratio * 100).toFixed(1)}%${c.why ? ` ${c.why}` : ' 후보'}`);
  // 후보가 여럿이면 운영이 거절한 것은 건너뛰고 다음 것 — 만드는 것은 하루 하나
  if (auto && state.last_auto !== day(now)) for (const c of cand.filter((x) => !x.why)) if (await remakeOne(P, state, deps, c.key, now, notes)) { state.last_auto = day(now); break; }
  save();
  const j = judge(state);
  if (!auto) notes.push(j.ok ? '켜도 됨(7일 흔들림 5% 아래) — wiki-shots-daily.sh 의 VIDEO_REFRESH_AUTO 를 1 로' : `지켜보는 중 ${j.days}/${JUDGE_DAYS}일${j.over.length ? ` · 5% 넘음 ${[...new Set(j.over.map((o) => o.shot))].join(',')}` : ''}`);
  return { notes, state, ratios, cand };
}

if (require.main === module) {
  const arg = (k) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : null; };
  if (process.argv.includes('--judge')) { console.log(JSON.stringify(judge(readJson(PATHS.state, {})), null, 1)); process.exit(0); }
  const line = (s) => { fs.mkdirSync(path.dirname(PATHS.log), { recursive: true }); fs.appendFileSync(PATHS.log, `${new Date().toISOString().slice(0, 19)}Z ${s}\n`); console.log(s); };
  run({ deps: realDeps(), feature: arg('feature'), force: process.argv.includes('--force') })
    .then((r) => { line(`exit=0 ${r.notes.join(' / ') || '바뀐 기능 없음'}`); process.exit(0); })
    .catch((e) => { line(`exit=1 실패: ${String(e.message).slice(0, 300)}`); process.exit(1); });
}
module.exports = { run, observe, candidates, judge, fillRefs, beatsOf, swapIn, workerProblem, PATHS, REMAKE_RATIO };
