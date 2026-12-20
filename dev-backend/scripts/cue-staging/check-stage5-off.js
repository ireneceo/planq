'use strict';
// Cue 5단계 — 꺼진 서버(플래그 없음)에서 연결 프로그램 표면이 «없다» 를 잰다. scripts/cue-staging-golden.sh 가 branch 쓰기 골든 뒤에 부른다.
//   ① 새 문 11개 = 없는 주소와 같은 상태·본문(사람 토큰 · pqcl 열쇠 둘 다)
//   ② pqcl_ 머리 요청이 기존 길에서 DB 에 아무것도 쓰지 않는다(audit_logs 증가 0 — Fable 12-20 FAIL 차단 1)
//   대조: 잘못된 JWT 도 같은 401 본문
//   ★ «cue_agent_launchers 행 0» 은 restore 직후 꺼진 서버 전제(cue-staging-golden.sh 가 그 순서로 부른다) — 켠 시험 뒤 단독 실행이면 거짓 빨강.
//   사용: DOTENV_CONFIG_PATH=<env.scrub> node -r dotenv/config scripts/cue-staging/check-stage5-off.js http://127.0.0.1:3013
const { sequelize } = require('../../config/database');
const API = process.argv[2] || 'http://127.0.0.1:3013';
if (!/cue_staging/.test(process.env.DB_NAME || '')) { console.error('스테이징 DB 가 아님 — 멈춤'); process.exit(2); }
let pass = 0, fail = 0, n = 1;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('✓', name); } else { fail++; console.log('✗', name, extra || ''); } };
const q1 = async (sql) => (await sequelize.query(sql))[0][0] || {};
async function call(tok, method, p, body) {
  const headers = { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.97.0.${n++}` };
  if (tok) headers.Authorization = `Bearer ${tok}`;
  const r = await fetch(API + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, text: await r.text() };
}
(async () => {
  const lr = await call(null, 'POST', '/api/auth/login', { email: 'owner@test.planq.kr', password: 'Test1234!' });
  const d = JSON.parse(lr.text).data || {}; const T = d.access_token || d.accessToken || d.token;
  ok('사람 로그인', !!T, lr.text.slice(0, 80));
  const norm = (t, p) => t.split(p).join('<PATH>');
  const ROUTES = [['POST', '/api/cue-agent/launcher/pair'], ['GET', '/api/cue-agent/launcher/wait'], ['POST', '/api/cue-agent/launcher/ran'], ['POST', '/api/cue-agent/launcher/stop'], ['POST', '/api/cue-agent/launcher/unpair'], ['GET', '/api/cue-agent/6/launcher'], ['POST', '/api/cue-agent/6/launcher/pair-code'], ['POST', '/api/cue-agent/6/launcher/1/confirm'], ['POST', '/api/cue-agent/6/launcher/start'], ['DELETE', '/api/cue-agent/6/launcher/1'], ['POST', '/api/cue-agent/6/stop-all']];
  const REF = '/api/cue-agent-zz/none';
  for (const [m, p] of ROUTES) {
    const body = m === 'GET' ? null : { code: 'ABCD2345' };
    const ref = await call(T, m, REF, body);
    const a = await call(T, m, p, body);
    const b = await call('pqcl_' + 'a'.repeat(43), m, p, body);
    const refP = await call('pqcl_' + 'a'.repeat(43), m, REF, body);
    ok(`꺼짐 ${m} ${p} = 없는 주소(사람)`, a.s === ref.s && norm(a.text, p) === norm(ref.text, REF), `${a.s} ${a.text.slice(0, 80)}`);
    ok(`꺼짐 ${m} ${p} = 없는 주소(열쇠)`, b.s === refP.s && norm(b.text, p) === norm(refP.text, REF), `${b.s} ${b.text.slice(0, 80)}`);
  }
  const a0 = Number((await q1('SELECT COUNT(*) c FROM audit_logs')).c);
  const r1 = await call('pqcl_garbage', 'GET', '/api/auth/me');
  const r2 = await call('pqcl_' + 'b'.repeat(43), 'GET', '/api/projects');
  const rj = await call('eyJhbGciOiJIUzI1NiJ9.e30.x', 'GET', '/api/auth/me');
  await new Promise((r) => setTimeout(r, 1000));
  const grew = Number((await q1('SELECT COUNT(*) c FROM audit_logs')).c) - a0;
  ok('pqcl 머리 → 401', r1.s === 401 && r2.s === 401, `${r1.s} ${r2.s}`);
  ok('pqcl 401 본문 = 잘못된 JWT 401 본문', r1.text === rj.text, `${r1.text} | ${rj.text}`);
  ok('pqcl 머리 요청이 감사 행을 쓰지 않음(증가 0)', grew === 0, `증가 ${grew}`);
  ok('cue_agent_launchers 행 0', Number((await q1('SELECT COUNT(*) c FROM cue_agent_launchers')).c) === 0);
  console.log(`${pass} 통과 / ${fail} 실패`);
  await sequelize.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('중단', e.message); process.exit(1); });
