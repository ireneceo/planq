// check-device-workspace — 워크스페이스를 기기마다 따로 기억한다: 서버 쪽 실호출 검사 (docs/WORKSPACE_PER_DEVICE_DESIGN.md)
//   실행: node scripts/check-device-workspace.js   (개발 DB 전용 · health-check 계정의 정본만 잠깐 바꾸고 되돌린다)
//   양성 대조군: adoptPinned 의 옛 조건(stale 일 때만)을 같은 요청 모양으로 불러 400 이 되던 것을 보인다.
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const jwt = require('jsonwebtoken');
const { sequelize } = require('../config/database');
if (process.env.NODE_ENV !== 'development') { console.error('개발 서버에서만 돈다'); process.exit(2); }
sequelize.options.logging = false;

const API = process.env.E2E_API || 'http://127.0.0.1:3003';
const USER = 5; const A = 5; const B = 73;   // health-check 계정 · 두 워크스페이스 소속
const EMAIL = process.env.E2E_EMAIL || 'health-check@planq.kr';
const PASSWORD = process.env.E2E_PASSWORD || 'HealthCheck2026!';
let pass = 0; let fail = 0;
const ok = (name, cond, detail = '') => { if (cond) pass += 1; else fail += 1; console.log(`${cond ? '✅' : '❌'} ${name}${detail ? ` — ${detail}` : ''}`); };
const sign = (id, extra = {}) => jwt.sign({ userId: id, id, ...extra }, process.env.JWT_SECRET, { expiresIn: '10m' });
const one = async (q, r = []) => (await sequelize.query(q, { replacements: r }))[0][0];
const canon = async () => (await one('SELECT active_business_id a FROM users WHERE id=?', [USER])).a;
const setCanon = (v) => sequelize.query('UPDATE users SET active_business_id=? WHERE id=?', { replacements: [v, USER] });
const get = async (path, tok, h = {}) => {
  const r = await fetch(API + path, { headers: { Authorization: `Bearer ${tok}`, ...h } });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const win = (ws, pinned = true) => ({ 'X-Workspace-Id': String(ws), ...(pinned ? { 'X-Workspace-Pinned': '1' } : {}) });

(async () => {
  const orig = await canon();
  const notMine = (await one('SELECT id FROM businesses b WHERE deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM business_members m WHERE m.business_id=b.id AND m.user_id=?) AND NOT EXISTS (SELECT 1 FROM clients c WHERE c.business_id=b.id AND c.user_id=?) LIMIT 1', [USER, USER])).id;
  try {
    const tok = sign(USER); const imp = sign(USER, { impersonator: 14 });
    await setCanon(B);

    // ── 요청 범위 ──
    let r = await get('/api/tasks/my-week', tok, win(A));
    const rows = Array.isArray(r.body?.data) ? r.body.data : (r.body?.data?.tasks || []);
    ok('정본 B · 창 A(밝힘) → 200', r.status === 200, `status=${r.status}`);
    ok('  그 응답은 전부 A 의 행', rows.every((t) => Number(t.business_id) === A), `행 ${rows.length}`);
    r = await get('/api/task-templates', tok, win(A));
    const inA = await one('SELECT COUNT(*) n FROM task_templates WHERE business_id=?', [A]).catch(() => ({ n: null }));
    ok('  다른 범위 없는 라우트(업무 템플릿)도 200', r.status === 200, `A 의 행 ${inA.n}`);
    r = await get('/api/tasks/my-week', tok, win(A, false));
    ok('밝히지 않은 창(옛 화면) → 409 workspace_stale', r.status === 409 && r.body?.code === 'workspace_stale', `status=${r.status}`);
    r = await get('/api/tasks/my-week', tok, win(notMine));
    ok('비소속 워크스페이스를 밝힘 → 409(열리지 않음)', r.status === 409, `ws=${notMine} status=${r.status}`);
    r = await get('/api/tasks/my-week', imp, win(A));
    ok('사칭 토큰 → 409(받지 않음)', r.status === 409, `status=${r.status}`);
    r = await get('/api/tasks/my-week', tok);
    ok('워크스페이스를 밝히지 않음 → 추측하지 않고 400', r.status === 400, `status=${r.status}`);

    // 정본이 비었다(다른 기기가 마지막에 고른 곳이 삭제됨) — 이 창은 살아 있는 A 를 계속 본다
    await setCanon(null);
    r = await get('/api/tasks/my-week', tok, win(A));
    ok('정본 NULL · 창 A → 200', r.status === 200, `status=${r.status}`);
    {
      const ctx = require('../middleware/workspaceContext');
      const req = { headers: { 'x-workspace-id': String(A), 'x-workspace-pinned': '1' }, user: { id: USER }, method: 'GET', originalUrl: '/api/tasks/my-week', query: {}, params: {}, body: {} };
      ctx.observe(req, null);
      ok('  대조군: 옛 조건(stale 일 때만)이면 범위를 못 받아 400 이 됐다', req.workspaceStale === false && ctx.requestScope(req, null).businessId === null);
    }
    await setCanon(B);

    // ── /me ──
    r = await get(`/api/auth/me?view_ws=${A}&view_scope=device`, tok);
    let d = r.body?.data || {};
    ok('/me 기기 범위 → A 로 답함', r.status === 200 && Number(d.business_id) === A && d.view_scope === 'device');
    ok('  고정 창 표식 없음 · 스위처의 «지금» 은 A 하나', !('view_pinned' in d) && !('canonical_business_id' in d)
      && (d.workspaces || []).filter((w) => w.is_active).map((w) => w.business_id).join() === String(A));
    ok('  정본은 B 그대로', Number(await canon()) === B);
    r = await get(`/api/auth/me?view_ws=${notMine}&view_scope=device`, tok); d = r.body?.data || {};
    ok('/me 기기 범위 · 비소속 → 200 정본(B)', r.status === 200 && Number(d.business_id) === B && d.view_scope === 'device');
    r = await get(`/api/auth/me?view_ws=${A}&view_scope=device`, imp);
    ok('/me 기기 범위 · 사칭 → 403', r.status === 403, `status=${r.status}`);
    r = await get(`/api/auth/me?view_ws=${A}&view_scope=tab`, tok); d = r.body?.data || {};
    ok('/me 탭 고정은 종전 그대로(표식·정본 실림 · «지금» 은 정본)', d.view_pinned === true && Number(d.canonical_business_id) === B
      && (d.workspaces || []).find((w) => w.is_active)?.business_id === B);
    r = await get(`/api/auth/me?view_ws=${notMine}&view_scope=tab`, tok);
    ok('/me 탭 고정 · 비소속은 종전대로 403', r.status === 403);
    const cl = await one("SELECT c.user_id u, c.business_id b FROM clients c JOIN users x ON x.id=c.user_id JOIN businesses z ON z.id=c.business_id WHERE c.status='active' AND x.status='active' AND x.is_ai=0 AND z.deleted_at IS NULL AND x.email LIKE '%@test.planq.kr' LIMIT 1");
    r = await get(`/api/auth/me?view_ws=${cl.b}&view_scope=device`, sign(cl.u));
    ok('/me 기기 범위 · 고객 역할도 200', r.status === 200 && Number(r.body?.data?.business_id) === Number(cl.b), `user=${cl.u} ws=${cl.b}`);

    // ── refresh ──
    const login = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
    let jar = {};
    const eat = (res) => { for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } };
    eat(login);
    ok('로그인', login.status === 200, `status=${login.status}`);
    const refresh = async (device_ws) => {
      const res = await fetch(`${API}/api/auth/refresh`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') },
        body: JSON.stringify(device_ws === undefined ? {} : { device_ws }),
      });
      eat(res);
      const j = await res.json().catch(() => null);
      return { status: res.status, u: j?.data?.user || {} };
    };
    r = await refresh({ [USER]: A });
    ok('refresh 지도 A → A 로 답함 · 고정 표식 없음 · 정본 B 그대로', r.status === 200 && Number(r.u.business_id) === A && r.u.view_scope === 'device' && !('view_pinned' in r.u) && Number(await canon()) === B, `status=${r.status} biz=${r.u.business_id}`);
    r = await refresh({ [USER]: notMine });
    ok('refresh 지도 비소속 → 정본 + 표식', Number(r.u.business_id) === B && r.u.view_scope === 'device');
    r = await refresh({ 999999: A });
    ok('refresh 다른 계정 값만 → 정본 · 표식 없음', Number(r.u.business_id) === B && !r.u.view_scope);
    for (const [n, v] of [['배열', [A]], ['문자열', 'x'], ['음수', { [USER]: -1 }], ['객체 값', { [USER]: { a: 1 } }], ['없음', undefined], ['null', null]]) {
      r = await refresh(v);
      ok(`refresh 이상한 값(${n}) → 정본 · 200`, r.status === 200 && Number(r.u.business_id) === B && !r.u.view_scope, `status=${r.status}`);
    }

    // ── 전환은 다른 기기에 신호를 보내지 않는다 ──
    const { io } = require('../../dev-frontend/node_modules/socket.io-client');
    const sock = io(API, { auth: { token: tok }, transports: ['websocket'], reconnection: false });
    let got = 0; sock.on('workspace:switched', () => { got += 1; });
    const conn = await new Promise((res) => { sock.on('connect', () => res(true)); sock.on('connect_error', () => res(false)); setTimeout(() => res(false), 6000); });
    await new Promise((res) => setTimeout(res, 800));
    const sw = await fetch(`${API}/api/auth/switch-workspace`, { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ business_id: A }) });
    await new Promise((res) => setTimeout(res, 1500));
    ok('전환 → 정본은 A 로 · 소켓 신호 0', conn && sw.status === 200 && Number(await canon()) === A && got === 0, `소켓연결=${conn} status=${sw.status} 신호=${got}`);
    sock.close();
  } catch (e) { ok('검사 중 오류', false, e.stack); } finally { await setCanon(orig); }
  console.log(`\nPASS ${pass} / FAIL ${fail}`);
  process.exit(fail ? 1 : 0);
})();
