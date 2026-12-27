#!/usr/bin/env node
// check-tab-store — 탭 스토어의 두 약속을 브라우저 없이 잰다 (2026-12-27 · 방 80dc20f9 Fable 비차단 지적 2건).
//   1 미러(단일 페이지)에서 «전환 중» 표식이 남지 않는다 — 거절·다른 주소로 돌려보냄·해시 뒤에도 활성 탭 = 지금 화면
//   2 부팅 복원은 그 스냅샷의 주인 계정에게만 — 워크스페이스 없는 플랫폼 관리자가 앞 계정의 마지막 주소로 켜지지 않는다
//   대조군: 늦은 보고는 여전히 무시(2026-08-25) · 같은 계정은 여전히 복원(#340)
//   고치기 전 코드로 재기: TAB_STORE_REF=<커밋> node scripts/check-tab-store.js  → 빨강이어야 한다
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const FE = path.join(ROOT, 'dev-frontend');
const ts = require(path.join(FE, 'node_modules/typescript'));
const REL = 'dev-frontend/src/stores/tabStore.ts';
const src = process.env.TAB_STORE_REF
  ? execFileSync('git', ['-C', ROOT, 'show', `${process.env.TAB_STORE_REF}:${REL}`], { encoding: 'utf8' })
  : fs.readFileSync(path.join(ROOT, REL), 'utf8');
const js = ts.transpileModule(src, { compilerOptions: { module: 'CommonJS', target: 'ES2020' } }).outputText;

const storage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
function boot({ url = '/inbox', local = {}, account = null, known = [], desktop = true } = {}) {
  const env = { account, known };
  const location = { origin: 'https://t.local', pathname: '', search: '' };
  const go = (p) => { const u = new URL(p, location.origin); location.pathname = u.pathname; location.search = u.search; };
  go(url);
  const window = { location, navigator: {}, matchMedia: () => ({ matches: false }), ...(desktop ? { planqDesktop: {} } : {}) };
  const mods = {
    accounts: { getCurrentAccountId: () => env.account, knownDeviceAccountIds: () => env.known },
    tabsBeta: { isTabsSpike: () => true },
    device: { isTouchPrimary: () => false },
    navMenus: { navLabelKeyForPath: () => null },
    recordingGuard: { tabIsRecording: () => false, recordingTabIds: () => new Set(), requestLeave: () => {}, noteDiverted: () => {}, isRecordingActive: () => false },
  };
  const m = { exports: {} };
  new Function('require', 'module', 'exports', 'window', 'localStorage', 'sessionStorage', js)(
    (n) => { const k = path.basename(n); if (!mods[k]) throw new Error(`모르는 import: ${n}`); return mods[k]; },
    m, m.exports, window, storage(local), storage());
  const S = m.exports;
  const act = () => (S.activeTab(S.tabStore.getSnapshot()) || {}).path;
  return { S, st: S.tabStore, env, go, act, here: () => location.pathname + location.search };
}
const snap = (paths, active = 0) => JSON.stringify({ tabs: paths.map((p, i) => ({ id: `t${i}`, kind: 'other', title: '', path: p, alive: true, lastActiveAt: i })), activeId: `t${active}` });

let fail = 0;
const check = (name, ok, msg) => { if (!ok) fail += 1; console.log(`${ok ? '✅' : '❌'} ${name} — ${msg}`); };

// 미러에서 탭 두 개(/notes 를 보는 중 · /dashboard 는 뒤에)를 만든다
function mirrorPair() {
  const t = boot({ url: '/dashboard', account: 1 });
  t.S.setTabScopeBusiness(6);
  t.st.seedFromPath('/dashboard');
  t.S.setTabNavigator((p) => { t.go(p); t.st.seedFromPath(p); });
  t.st.newTab('/notes');
  t.dash = t.st.getSnapshot().tabs.find((x) => x.path === '/dashboard').id;
  return t;
}
{
  const t = mirrorPair();
  t.S.setTabNavigator(() => {});                  // 이동 거절
  t.st.setActive(t.dash);
  check('1a 거절되면 활성 탭 = 지금 화면', t.act() === t.here(), `탭 ${t.act()} · 화면 ${t.here()}`);
  t.go('/business/settings'); t.st.seedFromPath('/business/settings');
  check('1b 거절 뒤 메뉴 이동을 따라간다', t.act() === '/business/settings', t.act());
}
{
  const t = mirrorPair();
  t.S.setTabNavigator(() => {});
  t.st.closeTab(t.st.getSnapshot().activeId);
  check('1c 닫기가 거절되면 활성 탭 = 지금 화면', t.act() === t.here(), `탭 ${t.act()} · 화면 ${t.here()}`);
}
{
  const t = mirrorPair();
  t.S.setTabNavigator(() => { t.go('/inbox'); t.st.seedFromPath('/inbox'); });   // 다른 주소로 돌려보냄
  t.st.setActive(t.dash);
  check('1d 돌려보내지면 그 주소를 안다', t.act() === '/inbox', t.act());
  t.go('/profile'); t.st.seedFromPath('/profile');
  check('1e 그 뒤 이동도 따라간다', t.act() === '/profile', t.act());
}
{
  const t = mirrorPair();
  t.st.setTabPath(t.dash, '/docs?q=한글#h');
  t.S.setTabNavigator((p) => t.go(p));
  t.st.setActive(t.dash);
  t.st.seedFromPath('/docs?q=%ED%95%9C%EA%B8%80');   // 도착 보고(해시 없음 · 인코딩됨)
  t.go('/profile'); t.st.seedFromPath('/profile');
  check('1f 해시·한글 주소도 도착으로 센다', t.act() === '/profile', t.act());
}
{
  const t = mirrorPair();
  t.S.setTabNavigator((p) => t.go(p));
  t.st.setActive(t.dash);
  t.st.seedFromPath('/notes');                       // 떠난 화면의 늦은 보고
  check('1g 대조군 — 늦은 보고는 덮어쓰지 않는다', t.act() === '/dashboard', t.act());
}

const LAST = 'planq_tabs_v1_lastscope';
const RES = 'planq_tabs_v1_restore';
const foreign = { [LAST]: 'u2::b6', [`${RES}::u2::b6`]: snap(['/home', '/docs?post=9']) };
{
  const t = boot({ local: foreign, account: 1, known: [1, 2] });
  t.S.setTabScopeBusiness(null); t.st.setMirror(false); t.st.applyBootPath('/inbox');
  const paths = t.st.getSnapshot().tabs.map((x) => x.path);
  check('2a 워크스페이스 없는 다른 계정 — 앞 계정 주소·탭 0', t.act() === '/inbox' && paths.length === 1, JSON.stringify(paths));
}
{
  const t = boot({ local: foreign, known: [1, 2] });  // 계정을 알기 전에 첫 보고가 온다(/inbox 로 켜지는 설치형 앱)
  t.S.setTabNavigator((p) => t.go(p));
  t.st.seedFromPath('/inbox');
  const early = t.here();
  t.env.account = 1; t.st.setMirror(false); t.st.applyBootPath(t.here());
  const paths = t.st.getSnapshot().tabs.map((x) => x.path);
  check('2b 계정 확정 전에도 앞 계정 주소로 안 간다', early === '/inbox' && t.act() === '/inbox' && paths.length === 1, `${early} · ${JSON.stringify(paths)}`);
}
{
  const t = boot({ local: { [LAST]: 'b6', [`${RES}::b6`]: snap(['/home']) }, account: 1, known: [1, 2] });
  t.st.setMirror(false); t.st.applyBootPath('/inbox');
  check('2c 주인 표시 없는 옛 값 + 계정 둘 — 복원 안 함', t.act() === '/inbox', t.act());
}
{
  const t = boot({ local: { [LAST]: 'u1::b6', [`${RES}::u1::b6`]: snap(['/tasks', '/docs'], 0) }, known: [1] });
  t.st.seedFromPath('/inbox');
  t.env.account = 1; t.S.setTabScopeBusiness(6); t.st.setMirror(false); t.st.applyBootPath('/inbox');
  check('2d 대조군 — 같은 계정은 마지막 자리로', t.act() === '/tasks' && t.st.getSnapshot().tabs.length === 2, `${t.act()} · ${t.st.getSnapshot().tabs.length}개`);
}
{
  const t = boot({ local: { ...foreign, [`${RES}::u1::b7`]: snap(['/calendar']) }, account: 1, known: [1, 2] });
  t.S.setTabScopeBusiness(7); t.st.setMirror(false); t.st.applyBootPath('/inbox');
  check('2e 대조군 — 다른 계정이 자기 워크스페이스로 켜면 자기 마지막 자리', t.act() === '/calendar', t.act());
}
{
  const t = boot({ local: { [LAST]: 'u1::admin', [`${RES}::u1::admin`]: snap(['/admin/dashboard']) }, account: 1, known: [1] });
  t.st.setMirror(false); t.st.applyBootPath('/inbox');
  check('2f 대조군 — 관리자 자신의 마지막 자리는 그대로', t.act() === '/admin/dashboard', t.act());
}
console.log(fail ? `실패 ${fail}` : '모두 통과');
process.exit(fail ? 1 : 0);
