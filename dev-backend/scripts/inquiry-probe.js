#!/usr/bin/env node
// inquiry-probe — 상황판 «문의 끝까지 자동»(단계 3)의 알아채기 (2026-12-15 · ~/dev-server/INQUIRY_AUTO_FLOW.md · SERVER-GUIDE 3-1절)
//
//   상황판이 10분마다 /opt/planq 에서 `node dev-backend/scripts/inquiry-probe.js` 를 돌린다(projects.json planq.inquiryProbe).
//   운영 DB 를 **읽기만** 한다(개발시작 1-B 와 같은 길 — ssh + mysql). 쓰지 않는다. 모델·개발 DB 를 열지 않는다.
//
//   출력 마지막 줄 = JSON 한 줄
//     성공 {"ok":true,"items":[{ref,kind,at,last,lastBy,status,who,auto}]}
//     실패 {"ok":false,"error":"…"}            (exit 1)
//   ★ 고객 글(제목·본문)·이름·메일은 싣지 않는다 — 조회문(inquiry-probe.sql)이 그 칸을 읽지도 않는다.
//   ref = 1-B·대기열 queueRef 와 같은 글자: 피드백·문의 `fb#<id>` · 손님 문의 `landing#<id>`.
//   who = 불투명 번호(한 고객 하루 상한용) — `u<user_id>` · 사용자 없는 손님 문의는 `b<business_id>` 또는 `l<id>`.
//
//   --stdin   운영 대신 표준입력(조회 결과 줄)을 읽는다 — 시험용(inquiry-probe.selftest.js).
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const PROD_SSH = process.env.PLANQ_PROD_SSH || 'irene@87.106.78.146';
const PROD_ENV = '/opt/planq/backend/.env';
const SQL_FILE = path.join(__dirname, 'inquiry-probe.sql');
const TIMEOUT_MS = 50000; // 상황판 제한 60~90초 안

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const EPOCH = '1970-01-01T00:00:00Z';

/** 조회 결과 줄(한 줄 JSON) → 상황판 items. 순수 함수 — 시험이 직접 부른다. */
function buildItems(rows) {
  const items = [];
  for (const r of rows) {
    const id = Number(r.id);
    if (!Number.isInteger(id) || id <= 0) continue;
    const isFb = r.src === 'fb';
    if (!isFb && r.src !== 'landing') continue;
    const at = ISO.test(r.at || '') ? r.at : null;
    if (!at) continue;
    const cust = ISO.test(r.cust || '') ? r.cust : at;
    const staff = ISO.test(r.staff || '') && r.staff !== EPOCH ? r.staff : null;
    // 같은 초면 우리 글로 본다(답이 고객 글 뒤에 저장된다 — 같은 초 고객 새 글은 다음 바퀴에 다시 잡힌다)
    const lastBy = staff && staff >= cust ? 'staff' : 'customer';
    const uid = Number(r.uid) > 0 ? Number(r.uid) : null;
    const bid = Number(r.bid) > 0 ? Number(r.bid) : null;
    items.push({
      ref: `${isFb ? 'fb' : 'landing'}#${id}`,
      kind: isFb ? (r.kind === 'inquiry' ? 'inquiry' : 'feedback') : 'landing',
      at,
      last: lastBy === 'staff' ? staff : cust,
      lastBy,
      status: String(r.status || ''),
      who: uid ? `u${uid}` : (bid ? `b${bid}` : `l${id}`),
      auto: false, // PlanQ 에는 기계가 올리는 오류 신고가 없다 — 모든 건이 사람이 쓴 것
    });
  }
  return items;
}

function parseLines(raw) {
  const rows = [];
  for (const line of String(raw).split('\n')) {
    const l = line.trim();
    if (!l.startsWith('{')) continue; // 경고·머리줄
    rows.push(JSON.parse(l)); // JSON 아닌 줄이 { 로 시작하면 조회가 이상한 것 — 던져서 ok:false
  }
  return rows;
}

function runRemote(sql) {
  return new Promise((resolve, reject) => {
    // 비밀번호는 운영 안에서 .env 로 읽는다 — 이 서버·출력에 오지 않는다. 읽기 전용 조회.
    const remote = `PW=$(grep '^DB_PASSWORD=' ${PROD_ENV} | cut -d= -f2-); `
      + 'mysql -h localhost -u planq_admin -p"$PW" planq_prod_db -N -r 2>&1 | { grep -v "Using a password" || true; }';
    const p = spawn('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', PROD_SSH, remote], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = ''; let err = '';
    const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('timeout')); }, TIMEOUT_MS);
    p.stdout.on('data', (c) => { out += c; });
    p.stderr.on('data', (c) => { err += c; });
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.on('close', (code) => {
      clearTimeout(timer);
      if (/^ERROR \d+/m.test(out)) return reject(new Error(out.match(/^ERROR .*$/m)[0].slice(0, 200)));
      if (code !== 0) return reject(new Error(`ssh exit ${code}: ${(err || out).trim().split('\n').pop().slice(0, 200)}`));
      resolve(out);
    });
    p.stdin.end(sql);
  });
}

async function readStdin() {
  const chunks = []; for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

async function main() {
  let raw;
  if (process.argv.includes('--stdin')) raw = await readStdin();
  else {
    let sql = fs.readFileSync(SQL_FILE, 'utf8');
    try { raw = await runRemote(sql); } catch (e) {
      // 직접 회신 표가 운영에 아직 없으면(배포 전) 그 칸만 비우고 다시
      if (!/contact_inquiry_replies/.test(e.message)) throw e;
      sql = sql.replace(/'staff', DATE_FORMAT\(\(SELECT MAX\(r\.sent_at\)[^\n]*\n/, "'staff', NULL\n");
      raw = await runRemote(sql);
    }
  }
  const items = buildItems(parseLines(raw));
  process.stdout.write(`${JSON.stringify({ ok: true, items })}\n`);
}

if (require.main === module) {
  main().catch((e) => {
    const msg = String((e && e.message) || e).replace(/-p\S+/g, '-p***').slice(0, 300);
    process.stdout.write(`${JSON.stringify({ ok: false, error: msg })}\n`);
    process.exit(1);
  });
}

module.exports = { buildItems, parseLines };
