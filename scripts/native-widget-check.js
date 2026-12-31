#!/usr/bin/env node
// 아이폰 위젯 열쇠 동기화(dev-frontend/src/services/nativeWidget.ts) 모의 시험 — 가짜 플러그인·가짜 서버 (docs/IOS_WIDGET_DESIGN.md «2차» 증명 11)
//   실기기 없이 가르는 것: 옛 빌드는 읽기 열쇠만 · 새 빌드는 하루를 기다리지 않고 단추용 열쇠로 바꿈 · 발급 중 로그아웃이면 열쇠를 넣지 않음.
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const ts = require(path.join(ROOT, 'dev-frontend/node_modules/typescript'));
const js = ts.transpileModule(fs.readFileSync(path.join(ROOT, 'dev-frontend/src/services/nativeWidget.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
global.window = { location: { origin: 'https://planq.kr' } };
let fail = 0;
const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${d ? ' — ' + d : ''}`); if (!ok) fail += 1; };
const USER = { id: 7, business_id: 6, business_role: 'member' };

function boot({ caps, stored = {}, serverAct = true, onFetch }) {
  const st = { info: stored, posts: [], sets: 0, clears: 0 };
  const plugin = {
    getCredentialInfo: async () => st.info, getDeviceId: async () => ({ deviceId: 'devdevdev' }), reload: async () => {},
    clearCredential: async () => { st.clears += 1; st.info = {}; },
    setCredential: async (o) => { st.sets += 1; st.info = o; },
    getCapabilities: async () => { if (!caps) throw new Error('"WidgetBridge.getCapabilities()" is not implemented on ios'); return caps; },
  };
  const mod = { exports: {} };
  global.fetch = async (url, o) => { const b = JSON.parse(o.body); st.posts.push(b); if (onFetch) await onFetch(mod.exports); return { ok: true, status: 201, json: async () => ({ data: { token: 'planq_wgt_x', can_act: serverAct && !!b.act, business: { name: 'W' } } }) }; };
  // eslint-disable-next-line no-new-func
  new Function('module', 'exports', 'require', js)(mod, mod.exports, (m) => (m === './native' ? { nativePlatform: () => 'ios' } : { Capacitor: { isPluginAvailable: () => true }, registerPlugin: () => plugin }));
  return { st, sync: (...a) => mod.exports.syncWidgetCredential(...a) };
}
const fresh = (act) => ({ userId: 7, businessId: 6, origin: 'https://planq.kr', issuedAt: Date.now() - 3600e3, ...(act === undefined ? {} : { act }) });

(async () => {
  let x = boot({ caps: null }); await x.sync(USER, 't');
  check('옛 빌드: act 를 보내지 않는다', x.st.posts.length === 1 && !('act' in x.st.posts[0]) && x.st.info.act === false, JSON.stringify(x.st.posts));
  x = boot({ caps: null, stored: fresh() }); await x.sync(USER, 't');
  check('옛 빌드: 하루 안이면 다시 받지 않는다', x.st.posts.length === 0);
  x = boot({ caps: { act: true }, stored: fresh() }); await x.sync(USER, 't');
  check('새 빌드 + 옛 열쇠: 하루 안이어도 act 로 다시 받는다', x.st.posts.length === 1 && x.st.posts[0].act === true && x.st.info.act === true, JSON.stringify(x.st.posts));
  await x.sync(USER, 't');
  check('새 빌드: 그다음엔 다시 받지 않는다', x.st.posts.length === 1);
  x = boot({ caps: { act: true }, serverAct: false }); await x.sync(USER, 't'); await x.sync(USER, 't');
  check('서버 스위치가 꺼져 읽기만 받아도 되풀이하지 않는다', x.st.posts.length === 1);
  x = boot({ caps: { act: true }, onFetch: (m) => { void m.syncWidgetCredential(null, null); } }); await x.sync(USER, 't');
  check('발급 중 로그아웃: 열쇠를 넣지 않고 비운다', x.st.sets === 0 && x.st.clears === 1, `set ${x.st.sets} clear ${x.st.clears}`);
  console.log(fail ? `FAIL ${fail}` : 'OK'); process.exit(fail ? 1 : 0);
})();
