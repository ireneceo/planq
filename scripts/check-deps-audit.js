#!/usr/bin/env node
// 운영에 실리는 부품(npm)에 알려진 취약점이 늘었는지 — 재기만 한다 (2026-12-26 · docs/ENTERPRISE_SALES_KIT.md D-2)
//
//   node scripts/check-deps-audit.js                    기준(deps-audit-baseline.json)과 견준다. 새로 생긴 높음·치명이 있으면 종료 1
//   node scripts/check-deps-audit.js --notify           + 새로 생긴 것이 있거나 재지 못하면 상황판 맨 위에(같은 제목이라 쌓이지 않는다)
//   node scripts/check-deps-audit.js --update-baseline  지금 값을 기준으로(부품을 고친 뒤에만)
//
// ★ 부품을 올리지 않는다 — package.json·lock 을 읽기만 한다. 종료 2 = 재지 못함(«이상 없음» 이 아니다).
// ★ 개수가 아니라 «어느 부품인가» 로 견준다 — 하나 고치고 하나 새로 생기면 개수는 그대로다.
// 기록 logs/deps-audit/<날짜>.json · 예약 개발 서버 crontab 주 1회. Q note(파이썬)는 재지 않는다.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO = path.join(__dirname, '..');
const BASE = process.env.DEPS_AUDIT_BASELINE || path.join(__dirname, 'deps-audit-baseline.json');
const BOARD = process.env.PLANQ_BK_BOARD || 'http://127.0.0.1:8800/api/asks';
const TEST = !!process.env.DEPS_AUDIT_BASELINE;
const PARTS = { backend: 'dev-backend', frontend: 'dev-frontend' };
const BAD = ['high', 'critical'];
const args = process.argv.slice(2);

function audit(dir) {
  const r = spawnSync('npm', ['audit', '--omit=dev', '--json'], { cwd: path.join(REPO, dir), encoding: 'utf8', timeout: 120000, maxBuffer: 64 * 1024 * 1024 });
  let j = null; try { j = JSON.parse(r.stdout); } catch { /* 아래에서 던진다 */ }
  if (!j || !j.metadata || !j.vulnerabilities) throw new Error(`${dir} 를 재지 못함: ${String((j && j.message) || r.stderr || r.error || '').slice(0, 160)}`);
  const list = Object.values(j.vulnerabilities).map((v) => ({
    name: v.name, severity: v.severity, direct: v.isDirect, range: v.range, nodes: v.nodes,
    fix: v.fixAvailable && typeof v.fixAvailable === 'object' ? `${v.fixAvailable.name}@${v.fixAvailable.version}` : !!v.fixAvailable,
    why: v.via.map((x) => (typeof x === 'string' ? x : `${x.title} ${x.url}`)),
  })).sort((a, b) => a.name.localeCompare(b.name));
  return { counts: j.metadata.vulnerabilities, list };
}

async function notify(title, lines) {
  const body = {
    project: 'planq', title: TEST ? `[시험] ${title} — 답하지 않아도 돼요(3분 뒤 사라짐)` : title,
    question: `${lines.join('\n')}\n\n**PlanQ 방 하나에 이 부품을 올려도 되는지 보고 고치게 할까요?**`, recommend: '예 — 부품별로 실제 기능을 불러 본 뒤 올린다',
    expiresAt: new Date(Date.now() + (TEST ? 180e3 : 6 * 86400e3)).toISOString(),
  };
  const r = await fetch(BOARD, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8800' }, body: JSON.stringify(body) });
  console.log('상황판에 올림', r.status, (await r.text()).slice(0, 160));
}

(async () => {
  const now = {};
  try { for (const [k, d] of Object.entries(PARTS)) now[k] = audit(d); } catch (e) {
    console.error(`❌ ${e.message}`);
    if (args.includes('--notify')) await notify('부품 취약점 점검을 못 했어요', [`- ${e.message}`]);
    process.exit(2);
  }
  const day = new Date().toISOString().slice(0, 10);
  const out = path.join(REPO, 'logs', 'deps-audit'); fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, `${day}.json`), JSON.stringify(now, null, 1));
  const bad = (k) => Object.fromEntries(now[k].list.filter((v) => BAD.includes(v.severity)).map((v) => [v.name, v.severity]));
  if (args.includes('--update-baseline')) {
    fs.writeFileSync(BASE, `${JSON.stringify({ _note: '알고 있는 높음·치명 부품. 부품을 고친 뒤에만 --update-baseline 으로 줄인다', _date: day, ...Object.fromEntries(Object.keys(PARTS).map((k) => [k, bad(k)])) }, null, 1)}\n`);
    console.log('기준을 새로 적음', BASE); return;
  }
  const base = JSON.parse(fs.readFileSync(BASE, 'utf8')); const fresh = [];
  for (const k of Object.keys(PARTS)) {
    const b = bad(k); const c = now[k].counts;
    const add = Object.keys(b).filter((n) => !base[k][n] || (b[n] === 'critical' && base[k][n] !== 'critical'));
    const gone = Object.keys(base[k]).filter((n) => !b[n]);
    add.forEach((n) => { const v = now[k].list.find((x) => x.name === n); fresh.push(`- ${k} · ${n} (${v.severity}) — ${v.why[0]}`); });
    console.log(`${add.length ? '❌' : '✅'} ${k} — 전체 ${c.total} · 치명 ${c.critical} · 높음 ${c.high} · 새로 생김 ${add.length} · 사라짐 ${gone.length}`);
  }
  if (fresh.length) {
    console.log(fresh.join('\n'));
    if (args.includes('--notify')) await notify('PlanQ 부품에 새 보안 취약점이 알려졌어요', fresh.slice(0, 8));
    process.exit(1);
  }
})().catch((e) => { console.error('❌ 점검이 죽음:', e.message); process.exit(2); });
