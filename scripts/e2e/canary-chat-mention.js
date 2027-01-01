// canary-chat-mention — 채팅 @멘션 색 + 누르면 사람 카드 (2026-12-09)
//   Irene: «채팅에서 사람을 @로 부르면 색상을 살짝 넣어줘. 그냥 검정으로 텍스트랑 같아서 별로야.
//           그리고 원래 클릭하면 프로필카드 여기도 나와야 하는 거 아니야? 왓츠앱은 나오는데.»
//   코드: pages/QTalk/chatMention.tsx · ChatPanel highlightSeg
//
// 재는 것 (폰 390 · 태블릿 768 · 데스크탑 1440) × (owner · client):
//   ① 픽스처 메시지 안 @이름 이 [data-testid=chat-mention] 으로 그려지고, 글자색이 말풍선 본문색과 다르다
//   ② owner — 그 자리를 마우스로 누르면(elementFromPoint 로 보이는 자리 확인) 사람 카드(role=dialog 안 이름)가 뜬다
//      client — 색만 · 눌러도 카드 없음(카드는 직원 전용 정보라 «볼 권한이 없어요» 만 떴다 — PersonName 과 같은 규칙)
//   ③ 대조군 — 모르는 이름(@없는사람)은 강조되지 않는다(아무 @ 나 칠하는 게 아님을 증명)
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const crypto = require('crypto');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const b = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const API = BASE + '/api';
const CONV = 2453; // [확인용] 전달 받는 고객방 — 김오너·이디자Renamed·최고객 참여 (ws 6)
const FIX = '[확인용] 멘션 색 @이디자Renamed 님, @최고객님 확인 부탁 · 대조 @없는사람';
const b64u = (x) => Buffer.from(x).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
function devCode(as, next = '/') {
  const p = b64u(JSON.stringify({ as, scope: { ws: 6 }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
const WIDTHS = [
  { name: 'phone', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1440, height: 900 },
];

async function fixture() {
  const [[row]] = await sequelize.query('SELECT id FROM messages WHERE conversation_id=? AND content=? AND is_deleted=0 LIMIT 1', { replacements: [CONV, FIX] });
  if (row) return row.id;
  const j0 = await (await fetch(API + '/auth/dev-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: devCode('owner') }) })).json();
  const tok = j0?.data?.token; if (!tok) throw new Error('dev-login 실패');
  const r = await fetch(`${API}/conversations/6/${CONV}/messages`, { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json', 'X-Workspace-Id': '6' }, body: JSON.stringify({ content: FIX }) });
  const j = await r.json(); if (!j?.success) throw new Error('픽스처 실패 ' + JSON.stringify(j).slice(0, 200));
  return j.data.id;
}

async function run() {
  const results = [];
  let browser;
  try {
    await fixture();
    ({ browser } = await b.launch());
    for (const as of ['owner', 'client']) {
      for (const vp of WIDTHS) {
        const page = await browser.newPage();
        await page.setViewport(vp);
        await page.goto(`${BASE}/dev-login#code=${devCode(as, `/talk/${CONV}`)}`, { waitUntil: 'domcontentloaded' });
        for (let i = 0; i < 40 && /dev-login|\/login/.test(page.url()); i++) await b.sleep(500);
        await b.sleep(3500);
        await b.dismissBlockers(page).catch(() => null);
        let r = null;
        for (let i = 0; i < 12; i++) {
          r = await page.evaluate(async () => {
            const bubble = [...document.querySelectorAll('[data-testid=chat-msg-bubble]')].reverse().find((e) => e.textContent.includes('멘션 색'));
            if (!bubble) return null;
            const ms = [...bubble.querySelectorAll('[data-testid=chat-mention]')];
            const texts = ms.map((m) => m.textContent);
            const m = ms[0]; if (!m) return { texts, bubbleColor: getComputedStyle(bubble).color };
            m.scrollIntoView({ block: 'center' }); await new Promise((f) => setTimeout(f, 300));
            const q = m.getBoundingClientRect(); const x = q.left + q.width / 2, y = q.top + q.height / 2;
            const hit = document.elementFromPoint(x, y);
            return { texts, color: getComputedStyle(m).color, bg: getComputedStyle(m).backgroundColor, bubbleColor: getComputedStyle(bubble).color, x, y, visible: !!hit && (hit === m || m.contains(hit)), over: hit ? `${hit.tagName}.${hit.getAttribute('data-testid') || String(hit.className).slice(0, 40)} «${(hit.textContent || '').slice(0, 30)}»` : `없음(${Math.round(x)},${Math.round(y)})` };
          });
          // 지난 메시지·사진이 늦게 끼면 막 잰 자리가 밀린다 — 자리까지 보일 때까지 다시 잰다. 계속 가려져 있으면 12번 뒤 빨강(2027-01-01)
          if (r && r.texts?.length && r.visible) break;
          await b.sleep(1000);
        }
        const tag = `${as}/${vp.name}`;
        const fails = [];
        if (!r) { results.push({ name: tag, fail: 1, details: ['픽스처 말풍선 못 찾음'] }); await page.close(); continue; }
        if (r.texts.join('|') !== '@이디자Renamed|@최고객') fails.push(`강조 ${JSON.stringify(r.texts)} (기대 @이디자Renamed|@최고객 — @없는사람 없어야)`);
        if (!r.color || r.color === r.bubbleColor) fails.push(`멘션 색 ${r.color} = 본문 ${r.bubbleColor}`);
        if (!r.visible) fails.push(`멘션 자리가 가려짐 — 덮은 것 ${r.over}`);
        let card = null;
        if (r.visible) {
          await page.mouse.click(r.x, r.y);
          await b.sleep(1500);
          card = await page.evaluate(() => {
            const d = [...document.querySelectorAll('[role=dialog][aria-modal=true]')].find((e) => e.getBoundingClientRect().height > 0);
            return d ? d.textContent.replace(/\s+/g, ' ').slice(0, 80) : null;
          });
          if (as === 'owner' && (!card || !card.includes('이디자'))) fails.push(`눌러도 사람 카드 없음 (${card})`);
          if (as === 'client' && card) fails.push(`고객인데 카드가 뜸 (${card})`);
        }
        const row = `강조 ${r.texts.join(',')} · 색 ${r.color} / 본문 ${r.bubbleColor} · 카드 ${card ? '뜸 «' + card.slice(0, 30) + '»' : '없음'}`;
        results.push({ name: tag, fail: fails.length ? 1 : 0, details: [row, ...fails] });
        await page.close();
      }
    }
  } catch (e) {
    results.push({ name: '실행', fail: 1, details: [String(e && e.stack || e).slice(0, 400)] });
  } finally {
    if (browser) await browser.close().catch(() => null);
  }
  return results;
}

module.exports = { run, name: 'canary-chat-mention' };

if (require.main === module) {
  run().then(async (results) => {
    await sequelize.close().catch(() => null);
    let fail = 0;
    for (const r of results) { fail += r.fail; console.log(`${r.fail ? '✗' : '✓'} ${r.name} — ${r.details.join(' ')}`); }
    console.log(`\n${results.length - fail}/${results.length} 통과`);
    process.exit(fail ? 1 : 0);
  });
}
