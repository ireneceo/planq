// scripts/e2e/canary-tray-sync.js — 앱에서 읽은 알림이 휴대폰 알림창에서도 지워지는가 (2026-12-29 fb#484)
//   삼성 폰은 아이콘 숫자를 «알림창에 남은 알림 수» 로 그린다. 안드로이드 앱을 흉내 내(알림창 = window.__tray)
//   ① 앱을 열면 읽은 것만 사라지고 안 읽은 것·다른 계정 것은 남는가 ② PC 에서 읽으면 같이 사라지는가
//   ③ 행 없는 알림은 안 읽은 것이 남아 있으면 두고, 다 읽으면 지우는가 ④ 웹에서는 부르지 않는가(음성 대조)
//   ⑤ 남의 알림 제목을 물어도 내 행만 보는가
require('./lib/mem-slot'); // 메모리 자리표 — 맨 처음에 둔다
const { launch, login, sleep, BASE } = require('./lib/browser');

process.chdir('/opt/planq/dev-backend');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const { User, Notification } = require('/opt/planq/dev-backend/models');

const ME = { email: 'member1@test.planq.kr', password: 'Test1234!' };
const TAG = `tray${Date.now()}`;

function androidStub(tray) {
  window.__tray = window.__tray || tray;
  window.__native = [];
  window.androidBridge = { postMessage() {} };
  const m = (...names) => names.map((name) => ({ name, rtype: name === 'addListener' ? 'callback' : 'promise' }));
  window.Capacitor = {
    PluginHeaders: [{ name: 'PushNotifications', methods: m('checkPermissions', 'requestPermissions', 'register', 'createChannel', 'getDeliveredNotifications', 'removeDeliveredNotifications', 'addListener') }],
    nativePromise: (pl, me, op) => {
      window.__native.push(`${pl}.${me}`);
      if (/ermissions$/.test(me)) return Promise.resolve({ receive: 'granted' });
      if (me === 'getDeliveredNotifications') return Promise.resolve({ notifications: window.__tray.map((x) => ({ ...x })) });
      if (me === 'removeDeliveredNotifications') {
        for (const g of op.notifications) window.__tray = window.__tray.filter((x) => !(x.id === g.id && (x.tag || null) === (g.tag || null)));
      }
      return Promise.resolve({});
    },
    nativeCallback: () => String(Math.random()),
  };
}

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [String(msg)] });
  const made = [];
  let parked = [];
  const browsers = [];
  try {
    const me = await User.findOne({ where: { email: ME.email } });
    const other = await User.findOne({ where: { email: 'member2@test.planq.kr' } });
    const biz = 6;
    // 이 계정의 다른 안 읽은 알림은 잠시 읽음으로 두고 끝에 되돌린다(③ 이 «하나도 없음» 을 잰다)
    parked = (await Notification.findAll({ where: { user_id: me.id, read_at: null }, attributes: ['id'], raw: true })).map((r) => r.id);
    if (parked.length) await Notification.update({ read_at: new Date() }, { where: { id: parked }, silent: true });
    const mk = async (user, title, read) => { const r = await Notification.create({ user_id: user.id, business_id: biz, event_kind: 'system', title, link: '/inbox', read_at: read ? new Date() : null, email_escalated_at: new Date(), messenger_escalated_at: new Date() }); made.push(r.id); return r; };
    await mk(me, `${TAG} 읽음`, true);
    const un = await mk(me, `${TAG} 안읽음`, false);
    await mk(other, `${TAG} 남의것`, true);
    const tray = [
      { id: 0, tag: 'a', title: `${TAG} 읽음` }, { id: 0, tag: 'b', title: `${TAG} 안읽음` },
      { id: 0, tag: 'c', title: `${TAG} 행없음` }, { id: 0, tag: 'd', title: `[다른사람] ${TAG} 읽음` },
      { id: 7, title: `[${me.name}] ${TAG} 읽음` },
    ];
    const open = async (native) => {
      const { browser, page } = await launch({ mobile: true }); browsers.push(browser);
      await login(page, ME);
      if (native) await page.evaluateOnNewDocument(androidStub, tray);
      page.__checks = 0;
      page.on('request', (r) => { if (r.url().includes('/tray-check')) page.__checks += 1; });
      await page.goto(`${BASE}/inbox`, { waitUntil: 'domcontentloaded' });
      return page;
    };
    const left = (page) => page.evaluate(() => window.__tray.map((x) => x.tag || `#${x.id}`).join(','));
    const until = async (page, want) => { let v = ''; for (let i = 0; i < 40; i += 1) { v = await left(page); if (v === want) break; await sleep(500); } return v; };

    const page = await open(true);
    let v = await until(page, 'b,c,d');
    push('① 앱을 열면 읽은 것만 사라짐(안 읽은 것·행 없는 것·다른 계정 것은 남음)', v === 'b,c,d', `남은 것 ${v} (기대 b,c,d)`);
    await sleep(3000);                                 // 소켓이 붙은 뒤 «PC» 가 읽는다
    const lr = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ME) });
    const token = (await lr.json()).data?.token;
    const H = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
    const ck = async (titles) => (await (await fetch(`${BASE}/api/notifications/tray-check`, { method: 'POST', headers: H, body: JSON.stringify({ titles }) })).json()).data?.clear;
    const mine = await ck([`${TAG} 남의것`, `${TAG} 안읽음`]);
    push('⑤ 남의 행으로 판정하지 않음 · 안 읽은 것은 안 줌', Array.isArray(mine) && mine.length === 0, JSON.stringify(mine));
    const pr = await fetch(`${BASE}/api/notifications/${un.id}/read`, { method: 'PATCH', headers: H });
    v = await until(page, 'd');
    push('②③ PC 에서 마지막 것을 읽으면 폰 알림창도 비워짐(다른 계정 것만 남음)', pr.ok && v === 'd', `읽음 ${pr.status} · 남은 것 ${v} (기대 d)`);

    const web = await open(false);
    await sleep(6000);
    push('④ 웹에서는 부르지 않음 (음성 대조)', web.__checks === 0 && page.__checks > 0, `웹 ${web.__checks}회 · 앱 ${page.__checks}회`);
  } catch (e) { push('실행', false, e.stack || e.message); } finally {
    for (const b of browsers) await b.close().catch(() => null);
    if (made.length) await Notification.destroy({ where: { id: made } });
    if (parked.length) await Notification.update({ read_at: null }, { where: { id: parked }, silent: true });
  }
  return results;
}
module.exports = { run };
if (require.main === module) run().then((r) => { r.forEach((x) => console.log(x.fail ? '❌' : '✅', x.name, '—', x.details[0])); process.exit(r.some((x) => x.fail) ? 1 : 0); });
