#!/usr/bin/env node
// 나라별 접속 측정 — Globalping 공개 측정소(무료·가입 없음)에서 주소 하나를 HTTPS HEAD 로 연다.
// 2026-12-12 방글라데시·베트남·인도네시아 접속 끊김(IONOS 베를린망) 조사에서 만듦 · docs/ops/BANGLADESH_REACHABILITY_2026-12-12.md
// 읽기 전용 — 우리 서버에 HEAD 요청 몇 개가 들어올 뿐 아무것도 바꾸지 않는다.
//
//   node scripts/reachability-check.js                      # planq.kr · 기본 나라 목록
//   node scripts/reachability-check.js --target dev.planq.kr --countries BD,VN,ID --per 3
//   node scripts/reachability-check.js --json               # 기계 읽기용
//
// 판정: 나라마다 «열림 n/m». 0/m = 막힘 · 일부 = 통신사에 따라 다름. 대조군(KR·JP·US·DE·IN)이 열려야 측정이 믿을 만하다.
// 한 측정소 = 한 통신사라 «나라 전체» 를 다 본 것은 아니다. 측정소가 없는 나라는 «측정소 없음».

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const TARGET = opt('target', 'planq.kr');
const PATH = opt('path', '/');
const PER = Math.min(Number(opt('per', '2')) || 2, 5);
const COUNTRIES = opt('countries',
  'BD,VN,ID,MY,PH,TH,KH,MM,LK,NP,PK,IN,CN,HK,TW,KR,JP,SG,AU,AE,SA,TR,NG,KE,EG,ZA,BR,MX,US,CA,GB,DE,FR,PL').split(',').map((c) => c.trim().toUpperCase()).filter(Boolean);
const JSON_OUT = args.includes('--json');

const API = 'https://api.globalping.io/v1/measurements';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Globalping 은 한 측정에 측정소 50개까지 — 나라를 묶음으로 나눠 따로 재고 합친다.
async function measure(countries) {
  const body = {
    type: 'http',
    target: TARGET,
    locations: countries.map((country) => ({ country, limit: PER })),
    measurementOptions: { protocol: 'HTTPS', request: { method: 'HEAD', path: PATH } },
  };
  const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const created = await res.json();
  if (!created.id) throw new Error(`측정 시작 실패: ${JSON.stringify(created).slice(0, 300)}`);
  let m;
  for (let i = 0; i < 40; i++) {
    await sleep(3000);
    m = await (await fetch(`${API}/${created.id}`)).json();
    if (m.status === 'finished') break;
  }
  return { id: created.id, results: m.results || [] };
}

async function main() {
  const size = Math.max(1, Math.floor(50 / PER));
  const batches = [];
  for (let i = 0; i < COUNTRIES.length; i += size) batches.push(COUNTRIES.slice(i, i + size));
  const runs = await Promise.all(batches.map(measure));
  const created = { id: runs.map((r) => r.id).join(',') };
  const m = { results: runs.flatMap((r) => r.results) };

  const by = {};
  for (const c of COUNTRIES) by[c] = { ok: 0, total: 0, fails: [] };
  for (const r of m.results || []) {
    const c = r.probe.country;
    if (!by[c]) by[c] = { ok: 0, total: 0, fails: [] };
    by[c].total += 1;
    const code = r.result.statusCode;
    if (code && code < 500) by[c].ok += 1;
    else by[c].fails.push(`${r.probe.network} AS${r.probe.asn}: ${(r.result.rawOutput || r.result.status || '').split('\n')[0].slice(0, 60)}`);
  }

  if (JSON_OUT) {
    console.log(JSON.stringify({ target: TARGET, measured_at: new Date().toISOString(), id: created.id, countries: by }, null, 2));
    return;
  }
  console.log(`대상 https://${TARGET}${PATH} · ${new Date().toISOString()} · 측정 ${created.id}`);
  const blocked = [];
  const partial = [];
  for (const [c, v] of Object.entries(by)) {
    const mark = v.total === 0 ? '측정소 없음' : v.ok === v.total ? '열림' : v.ok === 0 ? '막힘' : '일부';
    if (mark === '막힘') blocked.push(c);
    if (mark === '일부') partial.push(c);
    console.log(`${c}  ${mark.padEnd(6)} ${v.ok}/${v.total}${v.fails.length ? '  · ' + v.fails.join(' | ') : ''}`);
  }
  console.log(`\n막힘: ${blocked.join(', ') || '없음'}  ·  일부: ${partial.join(', ') || '없음'}`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
