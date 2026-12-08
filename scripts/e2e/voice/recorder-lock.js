// 여러 기기 녹음 — 잠금=스트림·보는 기기·옮겨 녹음 회귀 (2026-12-08 Fable U1~U3 · docs/QNOTE_MULTIDEVICE_RECORDING_DESIGN.md)
// 실행: node scripts/e2e/voice/recorder-lock.js  (dev q-note 8000 · health-check 계정 · 만든 노트는 지운다)
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const fs = require('fs');
const WebSocket = require('/opt/planq/dev-backend/node_modules/ws');
const jwt = require('/opt/planq/dev-backend/node_modules/jsonwebtoken');
const API = 'http://localhost:3003', QN = 'http://localhost:8000';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS', m); } else { fail++; console.log('FAIL', m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PCM = fs.readFileSync('/opt/planq/scripts/e2e/fixtures/voice/orion-b.wav').subarray(44);
let H, tok, sid;
const j = async (method, path, body, h = H) => { const r = await fetch(QN + path, { method, headers: { ...h, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); let d = null; const txt = await r.text(); try { d = JSON.parse(txt); } catch {} return { status: r.status, d, txt }; };
function openWs(url) {
  const ws = new WebSocket(url); const ev = []; let closeCode = null;
  ws.on('message', (m) => { try { ev.push(JSON.parse(m.toString())); } catch {} });
  ws.on('close', (c) => { closeCode = c; });
  ws.on('error', () => {});
  return { ws, ev, code: () => closeCode, opened: new Promise((r) => { ws.on('open', r); ws.on('close', r); }) };
}
async function waitFor(fn, ms = 8000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(100); } return false; }
let pumping = true;
async function pump(c, buf) { const frame = 3200; let o = 0; while (pumping && c.ws.readyState === 1) { const chunk = buf ? buf.subarray(o, o + frame) : Buffer.alloc(frame); if (buf && chunk.length < frame) { buf = null; continue; } c.ws.send(chunk); o += frame; await sleep(100); } }
(async () => {
  const lj = await (await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'health-check@planq.kr', password: 'HealthCheck2026!' }) })).json();
  tok = lj.data.token || lj.data.accessToken; H = { Authorization: `Bearer ${tok}` };
  const other = jwt.sign({ userId: 16, email: 'member1@test.planq.kr' }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const r0 = await j('POST', '/api/sessions', { business_id: 5, title: '[검증] 여러 기기 녹음', meeting_languages: ['en'], capture_mode: 'microphone' });
  sid = r0.d.data.id; console.log('session', sid);
  ok(!/active_recorder_token|recorder_device_id/.test(r0.txt), '생성 응답에 잠금 칸 없음');
  const tA = 'tokA-' + Date.now(), tB = 'tokB-' + Date.now(), tC = 'tokC-' + Date.now();
  // acquire A (phone/ios)
  let r = await j('POST', `/api/sessions/${sid}/recorder/acquire`, { token: tA, device_id: 'devA', device_kind: 'phone', platform: 'ios' });
  ok(r.status === 200, 'A 잠금 획득');
  r = await j('POST', `/api/sessions/${sid}/recorder/acquire`, { token: 'x'.repeat(10) }, { Authorization: `Bearer ${other}` });
  ok(r.status === 403, `다른 사용자 잠금 획득 403 (${r.status})`);
  const A = openWs(`ws://localhost:8000/ws/live?session_id=${sid}&token=${tok}&lock_token=${tA}`);
  await waitFor(() => A.ev.some((e) => e.type === 'ready'));
  ok(A.ev.some((e) => e.type === 'ready'), 'A 녹음 연결 ready');
  // watcher
  const W = openWs(`ws://localhost:8000/ws/watch?session_id=${sid}&token=${tok}`);
  await waitFor(() => W.ev.some((e) => e.type === 'recorder_state'));
  const rs = W.ev.find((e) => e.type === 'recorder_state');
  ok(rs && rs.recording && rs.device_kind === 'phone' && rs.platform === 'ios', `보는 기기 첫 상태 = 휴대폰(ios) 녹음 중 ${JSON.stringify(rs)}`);
  const Wo = openWs(`ws://localhost:8000/ws/watch?session_id=${sid}&token=${other}`);
  await waitFor(() => Wo.code() != null, 4000);
  ok(Wo.code() === 4003, `다른 사용자 보기 4003 (${Wo.code()})`);
  // B with different token → 4009
  const B = openWs(`ws://localhost:8000/ws/live?session_id=${sid}&token=${tok}&lock_token=${tB}`);
  await waitFor(() => B.code() != null, 5000);
  ok(B.code() === 4009 && !B.ev.some((e) => e.type === 'ready'), `토큰 다른 B → 4009, ready 없음 (${B.code()})`);
  // stream audio on A; watcher should see finalized
  pumping = true; const pA = pump(A, PCM);
  const got = await waitFor(() => W.ev.some((e) => e.type === 'finalized'), 25000);
  ok(got, '보는 기기가 확정 문장(finalized) 실시간 수신');
  ok(W.ev.some((e) => e.type === 'transcript'), '보는 기기가 말하는 중 글(transcript) 수신');
  ok(!W.ev.some((e) => e.type === 'ready' || e.type === 'error' || e.type === 'warning'), '보는 기기엔 화이트리스트 밖 사건 없음');
  // detail lock shape
  r = await j('GET', `/api/sessions/${sid}?mine_token=${tA}&device_id=devA`);
  const L = r.d.data.recorder_lock;
  ok(L.active && L.mine && L.same_device && L.device_kind === 'phone', `상세 잠금 모양 mine/same_device ${JSON.stringify(L)}`);
  ok(!r.txt.includes(tA) && !/recorder_device_id|devA/.test(r.txt), '상세 응답에 토큰·기기 id 없음');
  r = await j('GET', `/api/sessions?business_id=5&limit=50`);
  const row = (r.d.data || []).find((x) => x.id === sid);
  ok(row && row.recorder_live === true && row.recorder_device_kind === 'phone' && !r.txt.includes(tA), `목록 recorder_live·기기 ${row && row.recorder_live}`);
  // no client heartbeat for 20s — still active
  await sleep(20000);
  r = await j('GET', `/api/sessions/${sid}`);
  ok(r.d.data.recorder_lock.active === true, '화면 심박 없이 20초 — 잠금 유지(서버 심박)');
  // takeover by C (desktop_app/mac)
  const t0 = Date.now();
  r = await j('POST', `/api/sessions/${sid}/recorder/takeover`, { token: tC, device_id: 'devC', device_kind: 'desktop_app', platform: 'mac' });
  ok(r.status === 200, '옮겨 녹음(takeover) 200');
  await waitFor(() => A.code() != null, 5000);
  ok(A.code() === 4009 && Date.now() - t0 < 3000, `A 가 3초 안에 4009 로 닫힘 (${A.code()}, ${Date.now() - t0}ms)`);
  pumping = false; await pA;
  const C = openWs(`ws://localhost:8000/ws/live?session_id=${sid}&token=${tok}&lock_token=${tC}`);
  await waitFor(() => C.ev.some((e) => e.type === 'ready'));
  ok(C.ev.some((e) => e.type === 'ready'), 'C 녹음 연결 ready');
  await waitFor(() => W.ev.filter((e) => e.type === 'recorder_state' && e.device_kind === 'desktop_app').length > 0, 4000);
  ok(W.ev.some((e) => e.type === 'recorder_state' && e.recording && e.device_kind === 'desktop_app'), '보는 기기에 «데스크탑 앱에서 녹음 중» 으로 바뀜');
  pumping = true; const pC = pump(C, null);
  await sleep(3000);
  // A's old token can't come back
  const A2 = openWs(`ws://localhost:8000/ws/live?session_id=${sid}&token=${tok}&lock_token=${tA}`);
  await waitFor(() => A2.code() != null, 5000);
  ok(A2.code() === 4009, `옮긴 뒤 옛 토큰 재접속 4009 (${A2.code()})`);
  // abrupt close of C → lock released fast
  pumping = false; await pC;
  C.ws.terminate();
  await sleep(1500);
  r = await j('GET', `/api/sessions/${sid}`);
  ok(r.d.data.recorder_lock.active === false, '연결이 끊기면(반납 호출 없이) 잠금 풀림');
  await waitFor(() => W.ev.some((e) => e.type === 'recorder_state' && e.recording === false), 3000);
  ok(W.ev.some((e) => e.type === 'recorder_state' && e.recording === false), '보는 기기에 녹음 끝남 알림');
  // positive control: legacy (no lock_token) connects even while lock acquired by other token
  await j('POST', `/api/sessions/${sid}/recorder/acquire`, { token: tA });
  const LG = openWs(`ws://localhost:8000/ws/live?session_id=${sid}&token=${tok}`);
  await waitFor(() => LG.ev.some((e) => e.type === 'ready') || LG.code() != null, 8000);
  ok(LG.ev.some((e) => e.type === 'ready'), '대조군: 토큰 없는 옛 연결은 잠금을 안 보고 붙는다(이번 배포만 허용) — 토큰 검사가 막는 것을 확인');
  LG.ws.close(); W.ws.close();
  await sleep(1000);
  await j('POST', `/api/sessions/${sid}/recorder/release`, { token: tA });

  // ── Fable 완료 검증 B1 — «반쯤 죽은» 연결(서버는 끊긴 줄 모름) 뒤 같은 기기의 자동 재개 ──
  const tH = 'tokH-' + Date.now(), tR = 'tokR-' + Date.now(), tX = 'tokX-' + Date.now();
  r = await j('POST', `/api/sessions/${sid}/recorder/acquire`, { token: tH, device_id: 'devH', device_kind: 'phone', platform: 'android' });
  const H1 = openWs(`ws://localhost:8000/ws/live?session_id=${sid}&token=${tok}&lock_token=${tH}`);
  await waitFor(() => H1.ev.some((e) => e.type === 'ready'));
  pumping = true; const pH = pump(H1, null);
  await sleep(2500);
  pumping = false; await pH;   // 소리를 멈추고 연결은 그대로 — 화면은 끊긴 줄 알고 서버는 모르는 상태
  r = await j('POST', `/api/sessions/${sid}/recorder/acquire`, { token: tX, device_id: 'devOther', device_kind: 'browser', resume: true });
  ok(r.status === 409, `대조군: 다른 기기의 resume 은 여전히 409 (${r.status})`);
  r = await j('POST', `/api/sessions/${sid}/recorder/acquire`, { token: tR, device_id: 'devH', device_kind: 'phone', platform: 'android' });
  ok(r.status === 409, `대조군: 같은 기기라도 사람이 누른 시작(resume 없음)은 409 — 다른 탭 보호 (${r.status})`);
  const tr0 = Date.now();
  r = await j('POST', `/api/sessions/${sid}/recorder/acquire`, { token: tR, device_id: 'devH', device_kind: 'phone', platform: 'android', resume: true });
  ok(r.status === 200, `B1 같은 기기 자동 재개(resume) → 바로 200 (${r.status}, ${Date.now() - tr0}ms)`);
  await waitFor(() => H1.code() != null, 4000);
  ok(H1.code() === 4009, `B1 반쯤 죽은 옛 연결은 4009 로 닫힘 (${H1.code()})`);
  const R1 = openWs(`ws://localhost:8000/ws/live?session_id=${sid}&token=${tok}&lock_token=${tR}`);
  await waitFor(() => R1.ev.some((e) => e.type === 'ready') || R1.code() != null, 8000);
  ok(R1.ev.some((e) => e.type === 'ready'), 'B1 다시 이은 연결 ready');
  pumping = true; const pR = pump(R1, null);
  await sleep(9000);
  ok(R1.code() == null, `B1 다시 이은 연결이 9초 뒤에도 살아 있음 (${R1.code()})`);
  r = await j('GET', `/api/sessions/${sid}`);
  ok(r.d.data.recorder_lock.active === true, 'B1 잠금 유지(옛 연결 finally 가 새 잠금을 지우지 않음)');
  // B1-a — 같은 토큰으로 두 번째 연결이 붙어도 새 연결이 살아남는다
  const R2 = openWs(`ws://localhost:8000/ws/live?session_id=${sid}&token=${tok}&lock_token=${tR}`);
  await waitFor(() => R2.ev.some((e) => e.type === 'ready') || R2.code() != null, 8000);
  pumping = false; await pR;
  await waitFor(() => R1.code() != null, 4000);
  pumping = true; const pR2 = pump(R2, null);
  await sleep(9000);
  ok(R1.code() === 4009 && R2.code() == null, `B1-a 같은 토큰 재접속 — 옛 4009 · 새 연결 9초 뒤 살아 있음 (old=${R1.code()} new=${R2.code()})`);
  r = await j('GET', `/api/sessions/${sid}`);
  ok(r.d.data.recorder_lock.active === true, 'B1-a 잠금 유지');
  pumping = false; await pR2;
  R2.ws.close();
  await sleep(1500);
  r = await j('GET', `/api/sessions/${sid}`);
  ok(r.d.data.recorder_lock.active === false, 'B1 마지막 연결을 닫으면 잠금 풀림');
  await j('POST', `/api/sessions/${sid}/recorder/release`, { token: tA });
  await j('DELETE', `/api/sessions/${sid}`);
  console.log(`\n${pass} pass / ${fail} fail`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
