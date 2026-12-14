// canary-chat-meeting — 채팅 «+ → 화상 미팅 만들기» (2026-12-14 · docs/CHAT_MEETING_DESIGN.md)
//   Irene: «채팅에서 +버튼에 화상미팅 만들기 … 공용/개인 … 둘다면 묻기 … 채팅창에 바로 일정이랑 링크»
//   코드: pages/QTalk/ChatMeetingModal.tsx · CalendarEventBubble.tsx · ChatPanel «+» 메뉴
//
// 재는 것 (owner · 폰 390 · 태블릿 768 · 데스크탑 1440):
//   ① «+» 메뉴에 «화상 미팅 만들기»
//   ② 구글 연결 없음 → 창에 이유 + 연결 링크 · [올리기] 막힘 (대조군 ③)
//   ③ 팀·내 구글 둘 다(시험 중에만 가짜 연결 행) → 계정 라디오 2개(메일 주소) 보임 · 처음 선택 = 팀 · [올리기] 눌림 · 제목 기본값에 방 이름
//   ④ 고객 방 → «고객에게 보여요» 줄
//   ⑤ 화상 미팅 카드 → «참여하기» 가 화면에 보이고(elementFromPoint) https 주소
//   시험 방: ws6 «[확인용] 화상 미팅 팀방/고객방 …» 중 가장 최근(dev-backend 왕복 검사가 만든 것) — 없으면 실패로 알린다.
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const crypto = require('crypto');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const b = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const BIZ = 6; const OWNER = 15;
const b64u = (x) => Buffer.from(x).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
function devCode(as, next = '/') {
  const p = b64u(JSON.stringify({ as, scope: { ws: BIZ }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
const WIDTHS = [
  { name: 'phone', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1440, height: 900 },
];
const SC = 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar';

async function room(kind) {
  const [[r]] = await sequelize.query(
    "SELECT id, title FROM conversations WHERE business_id=? AND title LIKE ? AND archived_at IS NULL ORDER BY id DESC LIMIT 1",
    { replacements: [BIZ, `[확인용] 화상 미팅 ${kind}%`] });
  return r || null;
}
async function fakeConnections(on) {
  if (on) {
    await sequelize.query("INSERT INTO business_cloud_tokens (business_id, provider, access_token, refresh_token, expires_at, scope, connected_by, connected_at, account_email, sync_enabled, created_at, updated_at) VALUES (?, 'gcal', 'fake', 'fake', DATE_ADD(NOW(), INTERVAL 1 HOUR), ?, ?, NOW(), 'team-canary@example.com', 0, NOW(), NOW())", { replacements: [BIZ, SC, OWNER] });
    await sequelize.query("INSERT INTO external_connections (owner_scope, business_id, user_id, provider, auth_type, account_email, scope, is_active, sync_enabled, is_default, fail_count, created_at, updated_at) VALUES ('user', ?, ?, 'google_calendar', 'oauth', 'owner-canary@example.com', ?, 1, 0, 0, 0, NOW(), NOW())", { replacements: [BIZ, OWNER, SC] });
  } else {
    await sequelize.query("DELETE FROM business_cloud_tokens WHERE business_id=? AND provider='gcal' AND account_email='team-canary@example.com'", { replacements: [BIZ] });
    await sequelize.query("DELETE FROM external_connections WHERE user_id=? AND provider='google_calendar' AND account_email='owner-canary@example.com'", { replacements: [OWNER] });
  }
}

async function openRoom(page, convId) {
  await page.goto(`${BASE}/dev-login#code=${devCode('owner', `/talk/${convId}`)}`, { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 40 && /dev-login|\/login/.test(page.url()); i++) await b.sleep(500);
  await b.sleep(3500);
  await b.dismissBlockers(page).catch(() => null);
  for (let i = 0; i < 20; i++) { if (await page.$('[data-testid=chat-plus]')) break; await b.sleep(500); }
}
async function openMeeting(page) {
  await page.evaluate(() => { const t = document.querySelector('[data-testid=chat-plus]'); t && t.scrollIntoView({ block: 'center' }); });
  await page.click('[data-testid=chat-plus]');
  await b.sleep(500);
  const has = await page.$('[data-testid=chat-plus-meeting]');
  if (!has) return false;
  await page.click('[data-testid=chat-plus-meeting]');
  for (let i = 0; i < 16; i++) {
    const ready = await page.evaluate(() => !!document.querySelector('[data-testid=chat-meeting-no-source],[data-testid=chat-meeting-title]'));
    if (ready) break; await b.sleep(400);
  }
  return true;
}
async function modalState(page) {
  // 양성 대조군(E2E_MEETING_CONTROL=1): 고치기 전 모양(올리기 단추가 줄지 않음)을 되살린다 — ⑥ 이 실패로 뒤집혀야 판정을 믿는다
  if (process.env.E2E_MEETING_CONTROL === '1') await page.addStyleTag({ content: '[data-testid=chat-meeting-submit]{flex:0 0 auto!important;min-width:max-content!important;max-width:none!important}[data-testid=chat-meeting-cancel]{flex-shrink:1!important}' });
  return page.evaluate(() => {
    const vis = (el) => {
      if (!el) return false;
      const q = el.getBoundingClientRect(); if (!q.width || !q.height) return false;
      const hit = document.elementFromPoint(q.left + Math.min(q.width / 2, 20), q.top + q.height / 2);
      return !!hit && (hit === el || el.contains(hit));
    };
    const submit = document.querySelector('[data-testid=chat-meeting-submit]');
    const radios = [...document.querySelectorAll('[data-testid^=chat-meeting-source-]')].filter((e) => e.getAttribute('data-testid') !== 'chat-meeting-source-only');
    const ws = document.querySelector('[data-testid=chat-meeting-source-workspace] input');
    const title = document.querySelector('[data-testid=chat-meeting-title]');
    return {
      noSource: vis(document.querySelector('[data-testid=chat-meeting-no-source]')),
      connect: !!document.querySelector('[data-testid=chat-meeting-connect]'),
      submitDisabled: submit ? submit.disabled : null,
      submitVisible: vis(submit),
      radios: radios.length, radiosVisible: radios.filter(vis).length,
      radioText: radios.map((r) => r.textContent).join(' | '),
      wsChecked: ws ? ws.checked : null,
      title: title ? title.value : null,
      customerNote: vis(document.querySelector('[data-testid=chat-meeting-customer-note]')),
      // ★ 2026-12-14 — 긴 방 이름의 [«방»에 올리기] 가 폰에서 [취소] 를 창 왼쪽 밖으로 밀었다. 두 단추가 창·화면 안에 다 있는가.
      footerOut: (() => {
        const dlg = (submit && submit.closest('[aria-modal="true"]')) || null;
        const cancel = document.querySelector('[data-testid=chat-meeting-cancel]');
        if (!dlg || !cancel || !submit) return 'no-dialog';
        const d = dlg.getBoundingClientRect(); const out = [];
        for (const [n, el] of [['취소', cancel], ['올리기', submit]]) {
          const q = el.getBoundingClientRect();
          if (q.left < Math.max(0, d.left) - 0.5 || q.right > Math.min(window.innerWidth, d.right) + 0.5) out.push(`${n} ${Math.round(q.left)}~${Math.round(q.right)} / 창 ${Math.round(d.left)}~${Math.round(d.right)}`);
          if (!vis(el)) out.push(`${n} 안 보임`);
        }
        return out.join(', ');
      })(),
    };
  });
}
async function closeModal(page) { await page.keyboard.press('Escape'); await b.sleep(400); }

async function run() {
  const results = [];
  let browser;
  const team = await room('팀방'); const cust = await room('고객방');
  if (!team || !cust) return [{ name: '시험 방', fail: 1, details: ['[확인용] 화상 미팅 팀방/고객방 없음 — dev-backend 왕복 검사를 먼저'] }];
  try {
    ({ browser } = await b.launch());
    for (const vp of WIDTHS) {
      const page = await browser.newPage();
      await page.setViewport(vp);
      const fails = []; const notes = [];
      await fakeConnections(false);
      await openRoom(page, team.id);
      // ①② 연결 없음
      if (!(await openMeeting(page))) fails.push('① 메뉴에 «화상 미팅 만들기» 없음');
      else {
        const s = await modalState(page);
        notes.push(`없음: 이유 ${s.noSource} · 막힘 ${s.submitDisabled}`);
        if (!s.noSource || !s.connect) fails.push('② 연결 없음 안내·연결 링크 안 보임');
        if (s.submitDisabled !== true) fails.push('② 연결 없는데 [올리기] 눌림');
        if (s.footerOut) fails.push(`⑥ 단추가 창 밖: ${s.footerOut}`);
        await closeModal(page);
      }
      // ③ 둘 다
      await fakeConnections(true);
      try {
        await openMeeting(page);
        const s = await modalState(page);
        notes.push(`둘 다: 라디오 ${s.radiosVisible}/${s.radios} · 팀 선택 ${s.wsChecked} · 막힘 ${s.submitDisabled} · 제목 «${s.title}»`);
        if (s.radios !== 2 || s.radiosVisible !== 2) fails.push(`③ 계정 라디오 ${s.radiosVisible}/${s.radios} (기대 2/2)`);
        if (!/team-canary@example\.com/.test(s.radioText) || !/owner-canary@example\.com/.test(s.radioText)) fails.push('③ 라디오에 계정 메일 없음');
        if (s.wsChecked !== true) fails.push('③ 처음 선택이 팀 캘린더가 아님');
        if (s.submitDisabled !== false || !s.submitVisible) fails.push('③ [올리기] 안 눌림/안 보임');
        if (!s.title || !s.title.includes('[확인용] 화상 미팅 팀방')) fails.push(`③ 제목 기본값에 방 이름 없음 «${s.title}»`);
        if (s.customerNote) fails.push('④ 내부 방인데 고객 안내가 보임');
        if (s.footerOut) fails.push(`⑥ 단추가 창 밖: ${s.footerOut}`);
        await closeModal(page);
        // ④ 고객 방
        await openRoom(page, cust.id);
        await openMeeting(page);
        const c = await modalState(page);
        notes.push(`고객방 안내 ${c.customerNote}`);
        if (!c.customerNote) fails.push('④ 고객 방 안내 안 보임');
        if (c.footerOut) fails.push(`⑥ 고객방 단추가 창 밖: ${c.footerOut}`);
        await closeModal(page);
      } finally { await fakeConnections(false); }
      // ⑤ 카드 «참여하기»
      await openRoom(page, team.id);
      await b.sleep(800);
      const j = await page.evaluate(() => {
        const links = [...document.querySelectorAll('[data-testid=chat-meeting-join]')];
        const el = links[links.length - 1];
        if (!el) return null;
        el.scrollIntoView({ block: 'center' });
        const q = el.getBoundingClientRect();
        const hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
        return { href: el.getAttribute('href'), visible: !!hit && (hit === el || el.contains(hit)), h: Math.round(q.height) };
      });
      notes.push(`참여하기 ${j ? `${j.visible} ${j.h}px` : '없음'}`);
      if (!j) fails.push('⑤ «참여하기» 없음');
      else {
        if (!j.visible) fails.push('⑤ «참여하기» 가려짐');
        if (!/^https:\/\//.test(j.href || '')) fails.push(`⑤ 주소가 https 아님 ${j.href}`);
        if (j.h < 36) fails.push(`⑤ 높이 ${j.h}px < 36`);
      }
      results.push({ name: `owner/${vp.name}`, fail: fails.length ? 1 : 0, details: [notes.join(' · '), ...fails] });
      await page.close();
    }
  } catch (e) {
    results.push({ name: '실행', fail: 1, details: [String(e && e.stack || e).slice(0, 400)] });
  } finally {
    await fakeConnections(false).catch(() => null);
    if (browser) await browser.close().catch(() => null);
  }
  return results;
}

module.exports = { run, name: 'canary-chat-meeting' };

if (require.main === module) {
  run().then(async (results) => {
    await sequelize.close().catch(() => null);
    let fail = 0;
    for (const r of results) { fail += r.fail; console.log(`${r.fail ? '✗' : '✓'} ${r.name} — ${r.details.join(' ')}`); }
    console.log(`\n${results.length - fail}/${results.length} 통과`);
    process.exit(fail ? 1 : 0);
  });
}
