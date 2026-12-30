#!/usr/bin/env node
// 상황판(개발서버) → PlanQ 운영 콘텐츠 공급 문 호출기 — 열쇠 값은 파일에서만 읽고 어디에도 찍지 않는다.
//   열쇠 파일: ${PLANQ_CONTENT_KEY_FILE:-~/dev-server/board/secrets/planq-content.json} = {base, key} (scripts/set-content-key.sh 가 만든다 · 600)
//   사용:
//     node supply.js due                 → 지금 계획 방을 열 차례면 exit 0 + 이유 한 줄, 아니면 exit 3 (매시 정각에 부른다)
//     node supply.js settings|inventory|metrics
//     node supply.js call <GET|POST|PATCH> <path> [본문.json]   예) call POST /runs '{"kind":"plan"}' 대신 파일 경로
//   응답은 JSON 그대로 표준출력(열쇠·해시 없음). 실패는 exit 1 + 상태 줄.
//   금요일 보고: KST 금요일 16시에도 exit 0(README «금요일 보고» 절만 한다 · 숫자는 friday.js). 주간 계획이 꺼져 있어도 연다.
//   «차례» 판정(due): 서버 설정 plan.enabled ∧ (KST 지금 요일 = plan.weekday ∧ 지금 시 = plan.time 의 시) — 또는 화면 [지금 한 번 돌리기](run_request_at)가
//     이 기계가 마지막으로 연 시각(상태 파일 ~/.cache/planq-content-supply.json)보다 나중. 한 번 열면 상태 파일에 적어 같은 시간에 두 번 열지 않는다.
const fs = require('fs');
const os = require('os');
const path = require('path');

const KEY_FILE = process.env.PLANQ_CONTENT_KEY_FILE || path.join(os.homedir(), 'dev-server', 'board', 'secrets', 'planq-content.json');
const STATE_FILE = path.join(os.homedir(), '.cache', 'planq-content-supply.json');

function cred() {
  const st = fs.statSync(KEY_FILE);
  if ((st.mode & 0o077) !== 0) { console.error(`열쇠 파일 권한이 넓다(${(st.mode & 0o777).toString(8)}) — chmod 600 ${KEY_FILE}`); process.exit(1); }
  const c = JSON.parse(fs.readFileSync(KEY_FILE, 'utf8'));
  if (!/^[0-9a-f]{64}$/.test(c.key || '') || !/^https:\/\//.test(c.base || '')) { console.error('열쇠 파일 모양이 틀렸다 — scripts/set-content-key.sh 로 다시 넣는다'); process.exit(1); }
  return c;
}

async function call(method, p, body) {
  const c = cred();
  const r = await fetch(`${c.base}/api/content-supply${p}`, {
    method, headers: { Authorization: `Bearer ${c.key}`, 'Content-Type': 'application/json' }, body: body == null ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  if (text.includes(c.key)) throw new Error('응답에 열쇠 값이 있다 — 멈춤');
  return { status: r.status, text };
}

const kst = (d = new Date()) => { const k = new Date(d.getTime() + 9 * 3_600_000); return { wd: k.getUTCDay(), hh: k.getUTCHours(), day: k.toISOString().slice(0, 10) }; };
const readState = () => { try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch { return {}; } };
const writeState = (s) => { fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true }); fs.writeFileSync(STATE_FILE, JSON.stringify(s)); };

async function due() {
  const r = await call('GET', '/settings');
  if (r.status !== 200) { console.log(`설정 읽기 실패 HTTP ${r.status}`); process.exit(1); }
  const s = JSON.parse(r.text).data;
  const st = readState();
  const now = new Date();
  const k = kst(now);
  if (s.run_request_at && (!st.opened_at || new Date(s.run_request_at) > new Date(st.opened_at))) {
    writeState({ ...st, opened_at: now.toISOString(), why: 'run_request' });
    console.log(`열기: 화면 [지금 한 번 돌리기] (${s.run_request_at})`); process.exit(0);
  }
  const fri = `${k.day}T16-friday`;
  if (k.wd === 5 && k.hh === 16 && st.friday !== fri) {
    writeState({ ...st, friday: fri });
    console.log(`열기: 금요일 보고 — README «금요일 보고» 절만 한다 (KST ${k.day})`); process.exit(0);
  }
  if (!s.plan || !s.plan.enabled) { console.log('안 염: ① 계획 꺼짐'); process.exit(3); }
  const hh = Number(String(s.plan.time || '21:00').slice(0, 2));
  const slot = `${k.day}T${String(hh).padStart(2, '0')}`;
  if (k.wd === s.plan.weekday && k.hh === hh && st.slot !== slot) {
    writeState({ ...st, opened_at: now.toISOString(), slot, why: 'weekly' });
    console.log(`열기: 주간 계획 (KST ${k.day} ${s.plan.time})`); process.exit(0);
  }
  console.log(`안 염: 계획 시각 아님 (설정 요일 ${s.plan.weekday} ${s.plan.time} · 지금 KST 요일 ${k.wd} ${k.hh}시)`); process.exit(3);
}

(async () => {
  const [cmd, a, b, c] = process.argv.slice(2);
  try {
    if (cmd === 'due') return await due();
    let r;
    if (['settings', 'inventory', 'metrics'].includes(cmd)) r = await call('GET', `/${cmd}`);
    else if (cmd === 'call' && a && b) r = await call(a.toUpperCase(), b, c ? JSON.parse(fs.readFileSync(c, 'utf8')) : undefined);
    else { console.error('사용: node supply.js <due|settings|inventory|metrics|call METHOD PATH [본문.json]>'); process.exit(2); }
    process.stdout.write(`${r.text}\n`);
    process.exit(r.status >= 200 && r.status < 300 ? 0 : 1);
  } catch (e) { console.error(`실패: ${e.message}`); process.exit(1); }
})();
