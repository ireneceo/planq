// 시연 영상 녹화기 v2 — 데모 워크스페이스(온무늬)를 실제로 조작하며 **깨끗한 화면만** 2배 해상도로 녹화한다.
//   자막·커서·확대·스포트라이트는 화면에 굽지 않는다 → 이벤트 기록(shot.json)으로 남기고 Remotion 이 그린다.
//   (v1 scripts/demo-video/record.js 는 화면에 HTML 을 주입해 구웠다 — 가로/세로를 같은 소스로 못 만들고, 확대가 화질을 깎았다.)
//
// 선행: dev-backend/.env DEMO_CAPTURE_PASSWORD · `node dev-backend/scripts/seed-demo-workspace.js`(날짜를 오늘 기준으로)
// 실행: node video-engine/capture/record.js [--only=talk,task-m,...]
// 산출: video-engine/out/shots/<id>/raw.mp4 (30fps CFR · 장치 픽셀) + shot.json(뷰포트·이벤트)
// 데모 데이터는 읽기만 한다 — 쓰기 버튼은 커서만 올리고 누르지 않는다.
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const fs = require('fs');
const path = require('path');
const { ff, probe } = require('../lib/ffmpeg');
const { checkPage } = require('./pagecheck');
const { launch, login, goto, gotoSPA, sleep, dismissBlockers, BASE } = require('/opt/planq/scripts/e2e/lib/browser');

const OUT = process.env.VIDEO_SHOTS_DIR || path.join(__dirname, '..', 'out', 'shots');   // env = 다시 만들기가 임시 폴더에 먼저 찍는다(scripts/video-refresh.js)
const PW = process.env.DEMO_CAPTURE_PASSWORD;
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
if (!BASE.startsWith('https://dev.planq.kr')) throw new Error('dev 에서만');
if (!PW) throw new Error('DEMO_CAPTURE_PASSWORD 없음');

const DESKTOP = { width: 1600, height: 900, deviceScaleFactor: 2 };
const MOBILE = { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const ACCOUNTS = { owner: 'capture@demo.planq.kr', client: 'client@demo.planq.kr' };

// ───────── 녹화 + 이벤트 기록 ─────────
// 시각은 모두 «녹화 첫 프레임 = 0초» 기준 초. 화면 프레임(CDP timestamp)과 이벤트(Date.now)는 같은 벽시계다.
async function session(page, vp) {
  const cdp = await page.target().createCDPSession();
  let st = null;
  cdp.on('Page.screencastFrame', (f) => {
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    if (!st || !st.on) return;
    const file = path.join(st.dir, 'frames', String(st.frames.length).padStart(5, '0') + '.jpg');
    fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
    st.frames.push({ file, t: f.metadata.timestamp });
  });
  const now = () => Date.now() / 1000 - st.t0;
  const api = {
    async start(id, meta = {}) {
      const dir = path.join(OUT, id);
      fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.join(dir, 'frames'), { recursive: true });
      st = { id, dir, frames: [], events: [], on: true, t0: Date.now() / 1000, meta, pending: [] };
      await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 93, maxWidth: vp.width * vp.deviceScaleFactor, maxHeight: vp.height * vp.deviceScaleFactor });
      await sleep(250);
      // 첫 프레임이 실제 시작점 — 그 전에 쌓인 이벤트 시각을 보정한다
      if (st.frames.length) { const shift = st.frames[0].t - st.t0; st.t0 = st.frames[0].t; st.events.forEach((e) => { e.t -= shift; }); }
    },
    ev(type, data = {}) { const e = { type, t: +now().toFixed(3), ...data }; st.events.push(e); return e; },
    track(p) { st.pending.push(p); },
    async stop() {
      await Promise.all(st.pending);
      const tEnd = Date.now() / 1000;
      await sleep(120); st.on = false;
      await cdp.send('Page.stopScreencast').catch(() => {});
      const { frames, dir } = st;
      if (!frames.length) throw new Error(`${st.id}: 프레임 0`);
      const lines = ['ffconcat version 1.0'];
      frames.forEach((fr, i) => {
        const next = i + 1 < frames.length ? frames[i + 1].t : tEnd;
        lines.push(`file '${fr.file}'`, `duration ${Math.max(0.001, Math.min(next - fr.t, 10)).toFixed(4)}`);
      });
      lines.push(`file '${frames[frames.length - 1].file}'`);
      fs.writeFileSync(path.join(dir, 'list.txt'), lines.join('\n'));
      const W = vp.width * vp.deviceScaleFactor, H = vp.height * vp.deviceScaleFactor;
      const mp4 = path.join(dir, 'raw.mp4');
      ff(['-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'),
        '-vf', `fps=30,scale=${W}:${H}:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-g', '30', mp4]);
      fs.rmSync(path.join(dir, 'frames'), { recursive: true, force: true }); fs.rmSync(path.join(dir, 'list.txt'));
      const p = probe(mp4);
      const shot = {
        id: st.id, file: 'raw.mp4', duration: +p.duration.toFixed(3), fps: 30,
        viewport: { width: vp.width, height: vp.height, dpr: vp.deviceScaleFactor, mobile: !!vp.isMobile },
        pixels: { width: p.width, height: p.height }, recordedAt: new Date().toISOString(), ...st.meta, events: st.events,
      };
      fs.writeFileSync(path.join(dir, 'shot.json'), JSON.stringify(shot, null, 1));
      const bad = st.events.filter((e) => e.type === 'beat' && e.issues && e.issues.length);
      console.log(`  ▸ ${st.id}: ${frames.length} 프레임 · ${shot.duration}s · ${p.width}×${p.height} · 이벤트 ${st.events.length}${bad.length ? ' · ⚠ 검수: ' + bad.map((e) => `${e.key}(${e.issues.map((i) => i.kind + ':' + i.text).join(', ')})`).join(' / ') : ' · 검수 통과'}`);
      return shot;
    },
  };
  return api;
}

// ───────── 화면 조작 — 실제 마우스를 움직이며 같은 경로를 이벤트로 남긴다 ─────────
function mk(page, rec, vp) {
  let cur = { x: vp.width * 0.62, y: vp.height * 0.7 };
  const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
  const h = {
    page, vp,
    async rectOf(text, { within = null, exact = false, nth = 0, minX = 0, maxX = 1e9 } = {}) {
      return page.evaluate((t, w, ex, n, mx, Mx) => {
        const root = w ? document.querySelector(w) : document.body;
        if (!root) return null;
        const els = [...root.querySelectorAll('*')].filter((e) => {
          const s = (e.textContent || '').trim();
          const own = [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
          const r = e.getBoundingClientRect();
          return own && (ex ? s === t : s.startsWith(t)) && r.width > 0 && r.x >= mx && r.x <= Mx;
        });
        const e = els[n]; if (!e) return null;
        const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height };
      }, text, within, exact, nth, minX, maxX);
    },
    async rectSel(sel, pick = 'first') {
      return page.evaluate((s, p) => {
        const all = [...document.querySelectorAll(s)].filter((e) => e.getBoundingClientRect().width > 0);
        const e = p === 'last' ? all[all.length - 1] : all[0]; if (!e) return null;
        const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height };
      }, sel, pick);
    },
    // 문자열을 포함한 요소를 위로 올라가며 maxH 를 넘지 않는 가장 큰 블록(카드·행)
    async blockOf(text, { maxH = 300, maxW = 2000, minX = 0, nth = 0 } = {}) {
      return page.evaluate((t, mH, mW, mx, n) => {
        const leaf = [...document.querySelectorAll('body *')].filter((e) => {
          const own = [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim().startsWith(t));
          return own && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().x >= mx;
        })[n];
        if (!leaf) return null;
        let el = leaf;
        while (el.parentElement) { const r = el.parentElement.getBoundingClientRect(); if (r.height > mH || r.width > mW) break; el = el.parentElement; }
        const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height };
      }, text, maxH, maxW, minX, nth);
    },
    async move(x, y, ms = 800) {
      const from = { ...cur }; const to = { x: Math.round(x), y: Math.round(y) };
      rec.ev('move', { from, to, dur: ms / 1000 });
      if (!vp.isMobile) {
        const steps = Math.max(6, Math.round(ms / 33));
        for (let i = 1; i <= steps; i++) {
          const u = ease(i / steps);
          await page.mouse.move(from.x + (to.x - from.x) * u, from.y + (to.y - from.y) * u);
          await sleep(ms / steps);
        }
      } else await sleep(ms);
      cur = to;
    },
    async moveTo(r, { ms = 800, dx = 0.5, dy = 0.5 } = {}) { await h.move(r.x + r.w * dx, r.y + r.h * dy, ms); return { ...cur }; },
    async click(r, opts = {}) {
      if (r) await h.moveTo(r, opts);
      rec.ev('click', { x: cur.x, y: cur.y });
      await sleep(90);
      if (vp.isMobile) await page.touchscreen.tap(cur.x, cur.y); else await page.mouse.click(cur.x, cur.y);
      await sleep(250);
    },
    // 강조 구간 — Remotion 이 이 사각형으로 확대·스포트라이트를 건다(시작 이벤트 + 끝 이벤트)
    focus(r, { label = '', pad = 12, zoom = true, spot = true } = {}) {
      return rec.ev('focus', { rect: { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 }, label, zoom, spot });
    },
    unfocus() { return rec.ev('unfocus'); },
    // 대본이 자막을 붙일 수 있는 지점 표시(이 장면에서 무엇을 보여 주는지)
    // beat = 자막 자리. 그 순간 화면을 검수 관문으로 묻고(로딩·빈 상태·공지·오류) 결과를 이벤트에 남긴다 — 빌더가 걸린 beat 에 자막을 달면 실패시킨다
    beat(key, text) {
      const e = rec.ev('beat', { key, text });
      rec.track(checkPage(page).then((issues) => { e.issues = issues; }).catch(() => { e.issues = [{ kind: 'check_failed', text: 'DOM 검사 실패' }]; }));
      return e;
    },
    async scroll(dy, ms = 900, sel = null) {
      rec.ev('scroll', { dy, dur: ms / 1000 });
      const steps = Math.max(8, Math.round(ms / 40));
      for (let i = 0; i < steps; i++) {
        if (vp.isMobile || sel) {
          await page.evaluate((d, s) => {
            const pick = () => {
              if (s) return document.querySelector(s);
              // 화면 가운데 요소에서 위로 올라가며 처음 만나는 스크롤 영역
              let e = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
              while (e && e !== document.body) {
                const cs = getComputedStyle(e);
                if (/(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 20) return e;
                e = e.parentElement;
              }
              return document.scrollingElement;
            };
            const el = pick(); el.scrollBy(0, d);
          }, dy / steps, sel);
        } else await page.mouse.wheel({ deltaY: dy / steps });
        await sleep(ms / steps);
      }
    },
    // 내용이 뜰 때까지 기다림 — 걸린 만큼을 «기다림» 으로 남겨 편집에서 빨리 감는다
    async waitFor(fn, arg, { timeout = 8000, label = 'load', settle = 300 } = {}) {
      const e = rec.ev('wait', { dur: 0, label }); const t0 = Date.now();
      await page.waitForFunction(fn, { timeout, polling: 100 }, arg).catch(() => {});
      await sleep(settle); e.dur = (Date.now() - t0) / 1000; return e;
    },
    // 기다림(로딩·애니메이션) — 편집에서 빨리 감는다
    async wait(ms, label = '') { const e = rec.ev('wait', { dur: ms / 1000, label }); await sleep(ms); return e; },
    hold: (ms) => sleep(ms),
  };
  return h;
}

async function boot(vp, who, route) {
  const { browser, page } = await launch();
  await page.setViewport(vp);
  // 녹화 서버(UTC)가 아니라 데모 회사(서울) 시각으로 — 브라우저 시간대를 쓰는 화면(근태 등)이 9시간 어긋나 찍혔다
  await page.emulateTimezone('Asia/Seoul');
  if (vp.isMobile) await page.setUserAgent(MOBILE_UA);
  await login(page, { email: ACCOUNTS[who], password: PW });
  await page.evaluate(() => {
    try {
      sessionStorage.setItem('pq_push_prompt_dismiss_session', '1');
      sessionStorage.setItem('pq_pwa_install_dismiss_session', '1');
      localStorage.setItem('pq_pwa_install_dismiss_until', String(Date.now() + 7 * 864e5));
    } catch { /* 무시 */ }
  });
  await goto(page, route); await dismissBlockers(page).catch(() => {});
  // 설문·드라이브 연결 안내 띠는 영상에 남기지 않는다(wiki-shots.js 와 같은 목록) — 지우면 React 가 깨질 수 있어 숨긴다
  await page.addStyleTag({ content: '[data-testid="cloud-connect-notice"],[data-testid^="signup-survey"]{display:none!important}' });
  await sleep(1200);
  // 공지 띠(약관·처리방침 개정 등)는 영상에 남지 않게 닫는다 — 닫기를 누르면 localStorage 에 남아 다음 화면에도 안 뜬다
  await page.evaluate(() => {
    const link = [...document.querySelectorAll('a')].find((a) => /자세히 보기/.test(a.textContent || ''));
    const bar = link && link.closest('div');
    const btn = bar && (bar.parentElement || bar).querySelector('button[aria-label]');
    if (btn) btn.click();
  });
  await sleep(500);
  return { browser, page };
}

// «고객이 아직 이 대화를 볼 수 없습니다» 안내는 대화방마다 [나중에] 로 닫힌다(localStorage) — 녹화 전에 한 번 열어 닫아 둔다
async function dismissGuestPrompt(page, route) {
  const opened = await page.evaluate(() => { const e = [...document.querySelectorAll('[data-qtalk-chat]')].find((el) => el.textContent.includes('노들커머스 · 브랜드')); if (e) e.click(); return !!e; });
  if (!opened) return;
  await sleep(1500);
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '나중에'); if (b) b.click(); });
  await sleep(400);
  await goto(page, route); await sleep(1200);
}

// 대화방을 미리 열어 내용이 다 뜬 상태에서 녹화를 시작한다(로딩 뼈대·빈 상태가 영상에 들어가지 않게 — Fable A 점검 1번)
async function openChat(page) {
  // 목록이 늦게 그려지면 누를 것이 없어 맨 위 방(전체)이 열린 채 남는다 — 고객 방 줄이 생길 때까지 기다렸다 누른다
  await page.waitForFunction(() => [...document.querySelectorAll('[data-qtalk-chat]')].some((el) => el.textContent.includes('노들커머스 · 브랜드')), { timeout: 15000, polling: 100 }).catch(() => {});
  await sleep(400);
  // 방 이름(«노들커머스 · 브랜드»)으로 찾는다 — «노들커머스» 만 보면 팀 방 미리보기(Cue 답)에 같은 낱말이 있어 팀 방을 눌렀다
  // 첫 방 자동 선택이 클릭 뒤에 덮어쓸 수 있다 — 고객 방 대화가 보일 때까지 실제 마우스로 몇 번 누른다
  // 판정은 주소의 ?conv= 가 고객 방 줄의 id 인지 — 방 머리줄 제목은 «전체»(프로젝트 대화방 이름)라 팀 방과 구별되지 않는다.
  //   이미 열린 방을 다시 누르면 닫힌다(목록 재클릭 = 선택 해제) — 그래서 누르기 전에 먼저 본다
  const opened = () => page.evaluate(() => { const e = [...document.querySelectorAll('[data-qtalk-chat]')].find((el) => el.textContent.includes('노들커머스 · 브랜드')); return !!e && new URLSearchParams(location.search).get('conv') === e.getAttribute('data-qtalk-chat'); });
  for (let i = 0; i < 4; i += 1) {
    if (await opened()) break; // 이미 열린 방을 다시 누르면 닫힌다
    const r = await page.evaluate(() => { const e = [...document.querySelectorAll('[data-qtalk-chat]')].find((el) => el.textContent.includes('노들커머스 · 브랜드')); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x + b.width * 0.35, y: b.y + b.height / 2 }; });
    if (r) await page.mouse.click(r.x, r.y);
    const ok = await page.waitForFunction(() => { const e = [...document.querySelectorAll('[data-qtalk-chat]')].find((el) => el.textContent.includes('노들커머스 · 브랜드')); return !!e && new URLSearchParams(location.search).get('conv') === e.getAttribute('data-qtalk-chat'); }, { timeout: 4000, polling: 100 }).then(() => true).catch(() => false);
    if (ok) break;
  }
  await page.mouse.move(5, 5);
  await sleep(900);
}

// ───────── 장면 라이브러리 ─────────
// ★ beat 는 «동작 결과가 화면에 보이는 시각» 에 찍는다(누르기 전이 아니라 펼쳐진 뒤) — 자막이 화면에 없는 것을 말하지 않게.
// 각 장면: id · 설명(대본 AI 가 고를 때 보는 문장) · 장치 · 역할 · 녹화 함수.
// beat 키는 대본이 자막을 붙이는 자리다(«무엇을 보여 주는 순간인가»).
const SHOTS = [
  {
    id: 'talk-d', device: 'desktop', who: 'owner', route: '/talk',
    desc: 'Q talk 데스크탑 — 고객(노들커머스) 대화방을 열고, 대화 속 고객 요청을 강조한 뒤, AI 가 대화에서 찾은 «업무 후보» 패널을 연다.',
    beats: { open: '고객 대화방 열기', request: '대화 속 고객 요청 강조', ai: 'AI 업무 후보 패널', candidate: '후보 카드 하나 강조(등록 직전)' },
    async prep(page) { await dismissGuestPrompt(page, this.route); await openChat(page); },
    async run(h) {
      h.beat('open'); await h.move(1000, 520, 900); await h.hold(900);
      const m = await h.blockOf('좋습니다. 경쟁사 비교', { maxH: 140, maxW: 760 });
      if (m) { await h.moveTo(m, { dx: 0.7, dy: 0.5, ms: 900 }); h.beat('request'); h.focus(m, { label: '고객 요청', pad: 14 }); await h.hold(2600); h.unfocus(); await h.hold(500); }
      const cand = await h.rectOf('업무 후보', { minX: 1200 });
      await h.click(cand, { dx: 0.3 });
      await h.wait(1100, 'panel');
      h.beat('ai');
      const card = await h.page.evaluate(() => {
        const leaf = [...document.querySelectorAll('aside *')].find((e) => e.getBoundingClientRect().x > 1000 && ((e.value || '') + (e.children.length ? '' : e.textContent)).trim().startsWith('경쟁사 비교 자료'));
        if (!leaf) return null;
        let el = leaf; while (el.parentElement && el.parentElement.getBoundingClientRect().height < 360) el = el.parentElement;
        const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height };
      });
      if (card) {
        h.beat('candidate'); h.focus(card, { label: 'AI 업무 후보', pad: 8 });
        await h.moveTo({ x: card.x + 40, y: card.y + card.h - 30, w: 1, h: 1 }, { ms: 900 });
        await h.hold(2400); h.unfocus();
      }
      await h.hold(700);
    },
  },
  {
    id: 'task-d', device: 'desktop', who: 'owner', route: '/tasks/workspace',
    desc: 'Q task 데스크탑 — 팀 전체 업무 목록(담당자·마감·진행률)을 훑고, 업무 하나를 눌러 오른쪽 상세(담당자·일정·진행률)를 연다.',
    beats: { list: '팀 업무 목록 — 담당·마감·진행률', open: '업무 상세 열기', detail: '상세의 담당자·진행률 강조' },
    async run(h) {
      h.beat('list');
      const row = await h.rectOf('경쟁사 브랜드 비교표 1장 정리');
      const table = row ? { x: 200, y: row.y - 60, w: h.vp.width - 220, h: 340 } : null;
      if (table) { h.focus(table, { label: '업무 목록', zoom: false, pad: 0 }); }
      await h.move(1100, row ? row.y + 140 : 500, 1000); await h.move(1250, row ? row.y + 8 : 400, 800);
      await h.hold(1600); h.unfocus();
      await h.click(row, { dx: 0.35 });
      await h.wait(1300, 'drawer');
      h.beat('open');
      const lab = await h.rectOf('담당자', { exact: true, minX: 900 });
      if (lab) {
        h.beat('detail');
        const blk = { x: lab.x - 10, y: lab.y - 10, w: h.vp.width - lab.x - 10, h: 220 };
        h.focus(blk, { label: '담당자·진행률', pad: 4 });
        await h.moveTo({ x: lab.x + 220, y: lab.y + 14, w: 1, h: 1 }, { ms: 900 });
        await h.hold(2600); h.unfocus();
      }
      await h.hold(600);
    },
    async after(page) { await page.keyboard.press('Escape'); },
  },
  {
    id: 'note-d', device: 'desktop', who: 'owner', route: '/notes',
    desc: 'Q note 데스크탑 — 회의 기록을 열어 AI 요약과, 회의 중 받은 질문 표시를 보여 준다.',
    beats: { summary: 'AI 회의 요약', question: '회의 중 받은 질문 표시' },
    async prep(page) { await page.evaluate(() => { const r = document.querySelector('[data-qnote-session]'); r && r.click(); }); await sleep(2600); },
    async run(h) {
      await h.hold(400);
      const sum = await h.rectOf('요약', { exact: true });
      if (sum) {
        h.beat('summary');
        const blk = await h.page.evaluate((y) => ({ x: 470, y: y - 14, w: 1100, h: 150 }), sum.y);
        h.focus(blk, { label: 'AI 요약' });
        await h.moveTo({ x: 1000, y: sum.y + 60, w: 1, h: 1 }, { ms: 900 });
        await h.hold(2600); h.unfocus(); await h.hold(400);
      }
      const q = await h.rectOf('결과는 언제쯤 공유 가능할까요?');
      if (q) {
        h.beat('question');
        h.focus({ x: q.x - 40, y: q.y - 18, w: Math.min(1120, q.w + 300), h: q.h + 36 }, { label: '받은 질문', pad: 0 });
        await h.moveTo(q, { dx: 0.9, ms: 900 });
        await h.hold(2400); h.unfocus();
      }
      await h.hold(500);
    },
  },
  {
    id: 'bill-d', device: 'desktop', who: 'owner', route: '/bills',
    desc: 'Q bill 데스크탑 — 이번 달 청구·수금 요약 카드와 월별 매출 그래프.',
    beats: { cards: '이번 달 청구·수금·미수금 카드', chart: '월별 매출 그래프' },
    async run(h) {
      await h.hold(400);
      const cards = await h.rectOf('이번 달 한눈에 보기');
      if (cards) {
        h.beat('cards'); h.focus({ x: 230, y: cards.y + 34, w: h.vp.width - 260, h: 150 }, { label: '이번 달', pad: 0 });
        await h.move(760, cards.y + 110, 900); await h.hold(2200); h.unfocus();
      }
      const chart = await h.rectOf('월별 매출');
      if (chart) {
        h.beat('chart'); h.focus({ x: chart.x - 20, y: chart.y - 16, w: 760, h: 300 }, { label: '월별 매출', pad: 0 });
        await h.move(chart.x + 420, chart.y + 160, 1000); await h.hold(2400); h.unfocus();
      }
      await h.hold(500);
    },
  },
  {
    id: 'project-d', device: 'desktop', who: 'owner', route: '/projects',
    desc: 'Q project 데스크탑 — 진행 중인 프로젝트 카드(고객·진행률·기간)를 보고, 프로젝트 하나를 열어 대화·업무·문서가 모인 작업대를 본다.',
    beats: { list: '프로젝트 카드 — 고객·진행률·기간', open: '프로젝트 안 업무 목록(담당·진행률)' },
    async run(h) {
      await h.hold(500);
      const card = await h.blockOf('노들커머스 브랜드', { maxH: 260, maxW: 380 });
      h.beat('list');
      if (card) { h.focus(card, { label: '프로젝트', pad: 6 }); await h.moveTo(card, { dx: 0.5, dy: 0.7, ms: 900 }); await h.hold(2200); h.unfocus(); }
      const t = await h.rectOf('노들커머스 브랜드');
      if (t) { await h.click(t, { dx: 0.3 }); await h.waitFor(() => /\/projects\/p\//.test(location.pathname), null, { label: 'open' }); await h.wait(1200, 'load'); }
      // 개요 탭은 데모에서 비어 보인다(타임라인·관련 프로젝트 없음 — 검수 관문이 잡음) → «업무» 탭
      const tab = await h.rectOf('업무', { exact: true, minX: 150 });
      if (tab) { await h.click(tab, { dx: 0.5 }); await h.wait(1300, 'tab'); }
      h.beat('open');
      await h.move(1000, 420, 1000); await h.hold(2600);
    },
  },
  {
    id: 'file-d', device: 'desktop', who: 'owner', route: '/files',
    desc: 'Q file 데스크탑 — 프로젝트별로 정리된 자료(시안·가이드 PDF)를 한눈에. 고객별 폴더.',
    beats: { files: '프로젝트별 자료 목록', folder: '고객별 폴더' },
    async run(h) {
      await h.hold(500);
      h.beat('files');
      const grid = await h.blockOf('랜딩_성능점검', { maxH: 600, maxW: 1400 });
      if (grid) { h.focus({ x: grid.x - 10, y: grid.y - 10, w: Math.min(1100, h.vp.width - grid.x - 20), h: 420 }, { label: '자료', pad: 0 }); await h.move(grid.x + 500, grid.y + 120, 1000); await h.hold(2400); h.unfocus(); }
      const f = await h.rectOf('노들커머스', { minX: 0, maxX: 500 });
      if (f) { h.beat('folder'); await h.click(f, { dx: 0.4 }); await h.wait(1000, 'load'); await h.move(1100, 450, 900); await h.hold(2200); }
    },
  },
  {
    id: 'client-d', device: 'desktop', who: 'client', route: '/talk',
    desc: '고객(정민아) 데스크탑 — 고객은 자기 프로젝트 대화만 보인다. 링크 하나로 들어와 바로 대화.',
    beats: { client: '고객 화면 — 자기 프로젝트만' },
    async prep(page) { await dismissGuestPrompt(page, this.route); await openChat(page); },
    async run(h) {
      h.beat('client'); await h.hold(400);
      await h.move(1000, 600, 900); await h.hold(2400);
    },
  },
  {
    id: 'talk-m', device: 'mobile', who: 'client', route: '/talk',
    desc: 'Q talk 휴대폰(고객) — 고객이 휴대폰에서 대화방을 열어 우리 팀과 대화. 앱 설치 없이 링크로.',
    beats: { open: '고객이 휴대폰에서 연 대화방(대화 내용 보임)', read: '최근 대화 읽기' },
    async prep(page) { await dismissGuestPrompt(page, this.route); await openChat(page); },
    async run(h) {
      h.beat('open'); await h.hold(2200);
      const last = await h.blockOf('좋습니다. 경쟁사 비교', { maxH: 140, maxW: 380 });
      h.beat('read');
      if (last) { h.focus(last, { label: '최근 요청', pad: 8 }); await h.hold(2400); h.unfocus(); }
      await h.hold(900);
    },
  },
  {
    id: 'task-m', device: 'mobile', who: 'owner', route: '/tasks',
    desc: 'Q task 휴대폰(대표) — 이동 중에도 내 업무 목록과 진행 상황을 확인.',
    beats: { list: '휴대폰 내 업무 목록', open: '업무 하나 열기' },
    async run(h) {
      h.beat('list'); await h.hold(900);
      await h.scroll(380, 1300); await h.hold(700); await h.scroll(-380, 900); await h.hold(500);
      const row = await h.rectOf('경쟁사 브랜드 비교표') || await h.rectOf('월간 운영 리포트');
      if (row) { await h.click(row, { dx: 0.4 }); await h.wait(1400, 'drawer'); h.beat('open'); await h.hold(1600); await h.scroll(300, 1000); await h.hold(900); }
    },
  },
  // ───────── 기능별 장면 (2026-12-06 · 설계 §21.1 — 기능마다 설명 영상·쇼츠를 만들 녹화 장면) ─────────
  {
    id: 'start-d', device: 'desktop', who: 'owner', route: '/dashboard',
    desc: '시작하기(대시보드) 데스크탑 — 로그인하면 처음 보는 화면. 오늘 확인할 일(확인 필요)과 새 메시지·고객 대응, 이번 주 일정이 한 화면에 모인다.',
    beats: { overview: '확인 필요 카드 — 오늘 챙길 일 수', preview: '확인 필요 미리보기 — 새 메시지·고객 대응', schedule: '이번 주 일정' },
    async run(h) {
      await h.hold(500);
      const card = await h.blockOf('확인 필요', { maxH: 140, maxW: 420, minX: 230 });
      h.beat('overview');
      if (card) { h.focus(card, { label: '확인 필요', pad: 6 }); await h.moveTo(card, { dx: 0.3, dy: 0.5, ms: 900 }); await h.hold(2200); h.unfocus(); }
      // 2026-12-15 대시보드 두 칸 배치 — 왼쪽 «확인 필요» 목록 카드(숫자 카드 다음, 같은 글자의 두 번째) · 오른쪽 «이번 주 일정» 카드
      const pv = await h.blockOf('확인 필요', { minX: 230, nth: 1, maxH: 460, maxW: 1000 });
      if (pv) {
        h.beat('preview'); h.focus(pv, { label: '확인 필요', pad: 8, zoom: false });
        await h.moveTo(pv, { dx: 0.4, dy: 0.35, ms: 900 }); await h.moveTo(pv, { dx: 0.4, dy: 0.75, ms: 900 }); await h.hold(1600); h.unfocus();
      }
      let sc = await h.blockOf('이번 주 일정', { minX: 230, maxH: 400, maxW: 700 });
      if (sc && sc.y + sc.h > h.vp.height - 120) { await h.scroll(sc.y + sc.h - (h.vp.height - 120), 900); await h.hold(400); sc = await h.blockOf('이번 주 일정', { minX: 230, maxH: 400, maxW: 700 }); }
      if (sc) {
        h.beat('schedule'); h.focus(sc, { label: '이번 주 일정', pad: 8 });
        await h.moveTo(sc, { dx: 0.5, dy: 0.5, ms: 900 }); await h.hold(2400); h.unfocus();
      }
      await h.hold(500);
    },
  },
  {
    id: 'docs-d', device: 'desktop', who: 'owner', route: '/docs',
    desc: 'Q docs 데스크탑 — 팀이 함께 읽는 문서 목록(가이드·회의록·공지, 프로젝트 연결)을 보고, 문서 하나를 열어 본문을 읽는다.',
    beats: { list: '문서 목록 — 분류·프로젝트별', open: '문서 하나 열기(본문)' },
    // 오른쪽이 «문서를 시작하세요» 빈 칸으로 찍히지 않게 회의록 하나를 미리 열어 둔다
    async prep(page) {
      await page.evaluate(() => { const e = [...document.querySelectorAll('body *')].find((x) => x.children.length === 0 && (x.textContent || '').trim().startsWith('주간 팀 미팅 회의록')); if (e) e.click(); });
      await page.waitForFunction(() => document.body.innerText.includes('최우선 과제는 노들커머스'), { timeout: 10000, polling: 100 }).catch(() => {});
      await sleep(900);
    },
    async run(h) {
      await h.hold(400);
      const first = await h.rectOf('브랜드 리뉴얼 진행 가이드', { maxX: 520 });
      h.beat('list');
      if (first) {
        h.focus({ x: 222, y: first.y - 20, w: 296, h: 330 }, { label: '문서 목록', pad: 0 });
        await h.moveTo(first, { dx: 0.6, ms: 900 }); await h.hold(2200); h.unfocus();
        await h.click(first, { dx: 0.5 });
        // 목록 미리보기에도 같은 글이 있다 — 오른쪽(본문 칸)에 떴는지로 기다린다
        await h.waitFor(() => [...document.querySelectorAll('body *')].some((e) => e.getBoundingClientRect().x > 520 && [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim().startsWith('로고 시안은 3종을'))), null, { label: 'open', timeout: 10000 });
      }
      const body = await h.blockOf('로고 시안은 3종을 기본으로', { maxH: 260, maxW: 1100, minX: 520 });
      h.beat('open');
      if (body) { h.focus(body, { label: '문서 본문', pad: 10 }); await h.moveTo(body, { dx: 0.5, dy: 0.5, ms: 900 }); await h.hold(2600); h.unfocus(); }
      await h.hold(500);
    },
  },
  {
    id: 'calendar-d', device: 'desktop', who: 'owner', route: '/calendar?view=month',
    desc: 'Q calendar 데스크탑 — 한 달 일정(회의·마감·업무)을 월 보기로 훑고, 주 보기로 바꾼 뒤 일정 하나를 열어 시간·장소·참석자를 본다.',
    beats: { month: '월 보기 — 회의·마감·업무가 한 달력에', week: '주 보기 — 시간대별 일정', detail: '일정 상세 — 시간·장소·참석자' },
    async run(h) {
      await h.hold(500);
      const today = await h.rectSel('[data-testid="calendar-today"]');
      h.beat('month');
      h.focus({ x: 240, y: (today ? today.y : 180) + 46, w: h.vp.width - 260, h: 470 }, { label: '월 보기', pad: 0, zoom: false });
      await h.move(900, 450, 1000); await h.move(1250, 560, 900); await h.hold(1600); h.unfocus();
      // 보기 고르기(월 → 주)
      const sel = await h.rectOf('월', { exact: true, minX: 1380 });
      if (sel) {
        await h.click(sel, { dx: 0.4 }); await h.wait(500, 'menu');
        const wk = await h.page.evaluate(() => {
          const e = [...document.querySelectorAll('body *')].find((x) => x.children.length === 0 && (x.textContent || '').trim() === '주' && x.getBoundingClientRect().y > 80 && x.getBoundingClientRect().x > 1300);
          if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height };
        });
        if (wk) { await h.click(wk, { dx: 0.5, ms: 500 }); await h.wait(1200, 'week'); } else await h.page.keyboard.press('Escape');
      }
      h.beat('week');
      await h.move(900, 480, 1000); await h.hold(1800);
      // 지난 일정은 흐리게 보인다 — 앞으로 할 일정(자료가 붙은 내부 리뷰)을 연다
      const ev = await h.rectOf('로고 시안 1차 내부 리뷰', { minX: 230 }) || await h.rectOf('모눈스터디 랜딩 와이어프레임', { minX: 230 });
      if (ev) {
        await h.click(ev, { dx: 0.4 });
        await h.waitFor(() => !!document.querySelector('[data-pq-drawer-panel], [aria-modal="true"]'), null, { label: 'drawer' });
        await h.wait(700, 'drawer');
        const panel = await h.rectSel('[data-pq-drawer-panel]') || await h.rectSel('[aria-modal="true"]');
        h.beat('detail');
        if (panel) { h.focus({ x: panel.x, y: panel.y, w: panel.w, h: Math.min(panel.h, 520) }, { label: '일정 상세', pad: 0 }); await h.moveTo({ x: panel.x + 160, y: panel.y + 220, w: 1, h: 1 }, { ms: 900 }); await h.hold(2600); h.unfocus(); }
      }
      await h.hold(500);
    },
    async after(page) { await page.keyboard.press('Escape'); },
  },
  {
    id: 'sale-d', device: 'desktop', who: 'owner', route: '/sale?tab=clients',
    desc: 'Q sales 데스크탑 — 고객 목록에서 영업 단계(상담·제안·성사)와 마지막 접점을 보고, 고객 하나를 열어 AI 히스토리 요약과 상담 기록(전화·미팅)을 본다.',
    beats: { list: '고객 목록 — 영업 단계·마지막 접점', open: '고객 상세 — AI 히스토리 요약', record: '상담 기록(전화) 타임라인' },
    async run(h) {
      await h.hold(500);
      const row = await h.rectOf('정민아', { minX: 230 });
      h.beat('list');
      if (row) {
        h.focus({ x: 240, y: row.y - 200, w: h.vp.width - 260, h: 300 }, { label: '고객 목록', pad: 0, zoom: false });
        await h.move(1060, row.y - 90, 900); await h.move(1060, row.y + 10, 700); await h.hold(1800); h.unfocus();
        await h.click(row, { dx: 0.4 });
        await h.waitFor(() => /\/sale\/\d+/.test(location.pathname) || document.body.innerText.includes('히스토리 요약'), null, { label: 'panel', timeout: 6000 });
        await h.wait(800, 'panel');
      }
      // 우측 패널로 열렸으면 «전체 보기» 로 상세 화면까지(요약 + 타임라인)
      if (!/\/sale\/\d+/.test(await h.page.evaluate(() => location.pathname))) {
        const full = await h.page.evaluate(() => {
          const b = [...document.querySelectorAll('button, a')].find((x) => /전체 ?보기|크게 보기|전체 화면/.test((x.getAttribute('aria-label') || '') + (x.getAttribute('title') || '') + (x.textContent || '')) && x.getBoundingClientRect().x > 900);
          if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height };
        });
        if (full) { await h.click(full); await h.waitFor(() => /\/sale\/\d+/.test(location.pathname) && document.body.innerText.includes('히스토리 요약'), null, { label: 'open' }); await h.wait(900, 'load'); }
      }
      const sum = await h.rectOf('히스토리 요약');
      h.beat('open');
      if (sum) { h.focus({ x: sum.x - 16, y: sum.y - 16, w: 360, h: 380 }, { label: 'AI 히스토리 요약', pad: 0 }); await h.moveTo({ x: sum.x + 200, y: sum.y + 160, w: 1, h: 1 }, { ms: 900 }); await h.hold(2600); h.unfocus(); }
      const rec = await h.blockOf('정민아 팀장 전화', { maxH: 110, maxW: 1000, minX: 600 });
      if (rec) { h.beat('record'); h.focus(rec, { label: '상담 기록', pad: 6 }); await h.moveTo(rec, { dx: 0.4, ms: 900 }); await h.hold(2400); h.unfocus(); }
      await h.hold(500);
    },
  },
  {
    id: 'info-d', device: 'desktop', who: 'owner', route: '/info',
    desc: 'Q info 데스크탑 — 요금·절차·FAQ·계약 조건처럼 팀이 같이 쓰는 정보 목록을 보고, 하나를 열어 내용을 본다(Cue 도 이 정보로 답한다).',
    beats: { list: '정보 목록 — 정책·매뉴얼·FAQ·가격', open: '정보 하나 열기' },
    async run(h) {
      await h.hold(500);
      const row = await h.rectOf('서비스 요금 안내', { minX: 470 });
      h.beat('list');
      h.focus({ x: 240, y: 168, w: h.vp.width - 260, h: 250 }, { label: '정보 목록', pad: 0, zoom: false });
      await h.move(800, 240, 900); await h.move(800, row ? row.y + 10 : 340, 900); await h.hold(1600); h.unfocus();
      if (row) {
        await h.click(row, { dx: 0.2 });
        await h.waitFor(() => document.body.innerText.includes('페이지당 44만 원'), null, { label: 'open' });
        await h.wait(600, 'open');
        const body = await h.blockOf('브랜드 리뉴얼 패키지', { maxH: 260, maxW: 1200, minX: 230 });
        h.beat('open');
        if (body) { h.focus(body, { label: '요금 안내', pad: 10 }); await h.moveTo(body, { dx: 0.5, ms: 900 }); await h.hold(2600); h.unfocus(); }
      }
      await h.hold(500);
    },
    async after(page) { await page.keyboard.press('Escape'); },
  },
  {
    id: 'attendance-d', device: 'desktop', who: 'owner', route: '/attendance',
    desc: '근태 데스크탑 — 오늘 출근(근무 중·근무 시간)과 이번 주 근무 합계, 날짜별 출근·퇴근·휴게 기록.',
    beats: { today: '오늘 근무 중 — 출근 시각·근무 시간·이번 주 합계', week: '이번 주 출퇴근 기록' },
    async run(h) {
      await h.hold(500);
      const st = await h.rectOf('근무중', { minX: 230 }) || await h.rectOf('근무 중', { minX: 230 });
      h.beat('today');
      if (st) { h.focus({ x: 240, y: st.y - 24, w: h.vp.width - 260, h: 132 }, { label: '오늘', pad: 0 }); await h.move(1460, st.y + 40, 900); await h.hold(2400); h.unfocus(); }
      const th = await h.rectOf('출근', { exact: true, minX: 400 });
      if (th) { h.beat('week'); h.focus({ x: 240, y: th.y - 18, w: h.vp.width - 260, h: 380 }, { label: '이번 주 기록', pad: 0 }); await h.move(1100, th.y + 160, 1000); await h.move(1100, th.y + 300, 900); await h.hold(1800); h.unfocus(); }
      await h.hold(500);
    },
  },
  {
    id: 'cue-d', device: 'desktop', who: 'owner', route: '/talk',
    desc: 'Cue(AI 팀원) 데스크탑 — 팀 대화방에서 대표가 Cue 에게 이번 주 마감 업무를 물으면, Cue 가 업무·담당자·진행률을 정리해 답한다.',
    beats: { ask: 'Cue 에게 묻기(팀 대화방)', answer: 'Cue 의 답 — 마감 업무·담당·진행률 정리' },
    async prep(page) {
      await page.evaluate(() => { const e = [...document.querySelectorAll('[data-qtalk-chat]')].find((el) => el.textContent.includes('이번 주 마감')); if (e) e.click(); });
      await page.waitForFunction(() => document.body.innerText.includes('이번 주 마감 업무 4건이에요'), { timeout: 10000, polling: 100 }).catch(() => {});
      await sleep(900);
    },
    async run(h) {
      await h.hold(400);
      const q = await h.blockOf('Cue, 이번 주 마감인 업무', { maxH: 120, maxW: 760, minX: 520 });
      h.beat('ask');
      if (q) { h.focus(q, { label: 'Cue 에게 묻기', pad: 10 }); await h.moveTo(q, { dx: 0.6, ms: 900 }); await h.hold(2200); h.unfocus(); }
      const a = await h.blockOf('이번 주 마감 업무 4건이에요', { maxH: 360, maxW: 900, minX: 520 });
      h.beat('answer');
      if (a) { h.focus(a, { label: 'Cue 의 답', pad: 10 }); await h.moveTo(a, { dx: 0.55, dy: 0.6, ms: 1000 }); await h.hold(3200); h.unfocus(); }
      await h.hold(500);
    },
  },
  {
    id: 'insights-d', device: 'desktop', who: 'owner', route: '/stats/overview',
    desc: 'Insights(통계) 데스크탑 — 매출·영업이익·가동률 카드와 12개월 매출·이익 그래프, 팀 생산성(직원별 가동률) 그래프.',
    beats: { kpi: '핵심 숫자 카드 — 매출·이익·가동률', chart: '12개월 매출·이익 추이 그래프', team: '팀 생산성 — 직원별 가동률' },
    async run(h) {
      await h.hold(600);
      const k = await h.rectOf('매출 (수금)', { minX: 450 }) || await h.rectOf('매출', { minX: 450 });
      if (k) { h.beat('kpi'); h.focus({ x: 460, y: k.y - 26, w: h.vp.width - 480, h: 190 }, { label: '핵심 숫자', pad: 0 }); await h.move(900, k.y + 30, 900); await h.hold(2200); h.unfocus(); }
      const c = await h.rectOf('12개월 매출', { minX: 450 });
      if (c) { h.beat('chart'); h.focus({ x: 460, y: c.y - 10, w: h.vp.width - 480, h: 390 }, { label: '12개월 추이', pad: 0 }); await h.move(1300, c.y + 140, 1000); await h.hold(2400); h.unfocus(); }
      const tab = await h.rectOf('팀 생산성', { maxX: 440 });
      if (tab) {
        await h.click(tab, { dx: 0.4 });
        await h.waitFor(() => document.body.innerText.includes('직원별 가동률'), null, { label: 'tab' }); await h.wait(900, 'chart');
        const t2 = await h.rectOf('직원별 가동률', { minX: 450 });
        h.beat('team');
        if (t2) { h.focus({ x: 460, y: t2.y - 10, w: h.vp.width - 480, h: 380 }, { label: '팀 생산성', pad: 0 }); await h.move(710, t2.y + 200, 1000); await h.hold(2400); h.unfocus(); }
      }
      await h.hold(500);
    },
  },
  {
    id: 'settings-d', device: 'desktop', who: 'owner', route: '/business/members',
    desc: '설정·권한 데스크탑 — 멤버(대표·멤버·Cue AI 팀원)와 역할을 보고, 권한 화면에서 메뉴별 권한을 본다.',
    beats: { members: '멤버 목록 — 역할(오너·멤버·Cue)', perms: '권한 — 메뉴별 접근 범위' },
    async run(h) {
      await h.hold(500);
      const m = await h.rectOf('김서연', { minX: 470 });
      h.beat('members');
      if (m) { h.focus({ x: 470, y: m.y - 30, w: h.vp.width - 490, h: 300 }, { label: '멤버', pad: 0 }); await h.move(1460, m.y + 10, 900); await h.move(1460, m.y + 160, 900); await h.hold(1800); h.unfocus(); }
      const p = await h.rectOf('권한', { exact: true, maxX: 440 });
      if (p) {
        await h.click(p, { dx: 0.4 });
        await h.waitFor(() => /permissions/.test(location.pathname), null, { label: 'tab' }); await h.wait(1200, 'load');
        h.beat('perms');
        await h.move(1000, 420, 1000); await h.hold(2600);
      }
      await h.hold(400);
    },
  },
];

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const list = SHOTS.filter((s) => !ONLY.length || ONLY.includes(s.id));
  for (const s of list) {
    const vp = s.device === 'mobile' ? MOBILE : DESKTOP;
    const { browser, page } = await boot(vp, s.who, s.route);
    try {
      if (s.prep) await s.prep(page);
      const rec = await session(page, vp);
      const h = mk(page, rec, vp);
      await rec.start(s.id, { device: s.device, who: s.who, route: s.route, desc: s.desc, beats: s.beats });
      await s.run(h, rec);
      await rec.stop();
      if (s.after) await s.after(page).catch(() => {});
    } finally { await browser.close(); }
  }
  // 장면 목록(대본 AI 가 읽는다)
  const catalog = SHOTS.map((s) => ({ id: s.id, device: s.device, who: s.who, desc: s.desc, beats: s.beats }));
  fs.writeFileSync(path.join(__dirname, 'catalog.json'), JSON.stringify(catalog, null, 1));
  // 운영 서버엔 video-engine 이 없다 — 계획 넣기(plan-features)가 «장면 없는 기능» 을 가를 수 있게 id 만 백엔드에 사본(2026-12-09)
  fs.writeFileSync(path.join(__dirname, '..', '..', 'dev-backend', 'services', 'video', 'recordedScenes.json'), JSON.stringify(catalog.map((c) => c.id).sort()).replace(/,/g, ', '));
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { SHOTS };
