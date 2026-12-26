// scripts/e2e/canary-project-tabs.js — 프로젝트 상세 탭 세 가지 계약 (2026-09-13)
//
// Irene: *"상단에 문서 다음에 노트 넣어줘."* · *"프로젝트 > 노트 탭은 문서 랑 완전히 똑같이 해서
//   Q note 기능 그대로 구현해."* · *"정보페이지도 디자인 맞춰. AI로 자동추가는 버튼색도 아이콘도
//   안맞아. Q info랑 매칭해봐."* · *"Q note나 문서 등 고객이 연결되면 고객프로필에도 나와야 하는 거야."*
//
// 정적 검사로 못 잡는 것만 본다:
//   ① 탭 순서 — 문자열 배열은 grep 으로 보이지만 **화면에 그려진 순서**는 렌더 뒤에만 존재
//   ② 노트 탭이 **Q Note 본체**인가 — 목록만 베낀 화면과 구별하려면 Q Note 만 있는 표식이 있어야 한다
//   ③ 정보 탭 AI 버튼이 **Q info 와 같은 색**인가 — computed style 은 CSS 가 합쳐진 뒤에만 존재
//   ④ 정보 탭 행이 Q info 와 **같은 그리드**인가 (열 수)
//   ⑤ 고객 프로필에 노트·정보 묶음이 **보이는가**
//
// ★ 0건이면 판정 불가 = 실패다(memory feedback_empty_fixture_false_verdict).
const { launch, login, goto, gotoSPA, sleep, dismissBlockers, BASE, CREDS } = require('./lib/browser');

const results = [];
const push = (name, pass, detail) => results.push({ name, fail: !pass, details: detail ? [detail] : [] });

// 2026-10-07 #461 — «일정»(calendar) 탭을 업무 다음에 추가(Irene 요청 — 프로젝트 관련 일정 표시).
const EXPECTED_TABS = ['dashboard', 'tasks', 'calendar', 'docs', 'notes', 'files', 'info',
  'report', 'history', 'transactions', 'details', 'settings'];

// Node 쪽 로그인 — 화면이 아니라 API 로 대상 하나를 고른다.
// 탭 클릭 — 셀렉터가 나타날 때까지 기다린 뒤 누른다(느린 렌더에서 FATAL 로 죽지 않게).
async function clickTab(page, key, waitMs = 2200) {
  try {
    await page.waitForSelector(`[data-testid="project-tab-${key}"]`, { timeout: 15000 });
  } catch { return false; }
  await page.click(`[data-testid="project-tab-${key}"]`);
  await sleep(waitMs);
  return true;
}

// grid-template-columns 의 **트랙 수**를 센다.
//   computed 가 레이아웃 전이면 `minmax(160px, 1.6fr) …` 원문으로 나오고 그 안에 공백이 있어
//   단순 split 은 거짓(8열)이 된다 — 괄호 안 공백은 세지 않는다.
function trackCount(css) {
  if (!css) return 0;
  let depth = 0, n = 0, tok = false;
  for (const ch of css.trim()) {
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (/\s/.test(ch) && depth === 0) { tok = false; continue; }
    if (!tok) { tok = true; n++; }
  }
  return n;
}

// ── 탭 본문 껍데기 계약 (2026-09-14) ─────────────────────────
//   Irene: *"프로젝트 상세 가로 레이아웃이 탭마다 달라. 맞춰줘야지."*
//   계약: 본문 껍데기는 **두 종류뿐**이고, 같은 종류끼리는 좌·우·시작점이 **값 하나**여야 한다.
//     · 일반탭  — PageShell 여백 안에서 그린다(자체 padding 금지)
//     · 얹는탭  — 문서·노트·파일. 탭 막대에 붙고(시작차 0) 자기 상자 안에서 스크롤한다
//   ★ 폭을 하나만 재면 거짓 통과한다 — 실측상 파일 탭은 데스크탑에서만 0 이었고 태블릿 20·폰 398 이었다.
const FULL_TABS = new Set(['docs', 'notes', 'files']);
const LAYOUT_VPS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 1024, height: 768 },
  { name: 'phone', width: 390, height: 844 },
];

async function measureTabBody(page, key) {
  return page.evaluate((k) => {
    const body = document.querySelector(`[data-testid="project-tab-body-${k}"]`);
    const bar = document.querySelector('button[data-testid="project-tab-dashboard"]');
    if (!body || !bar) return null;
    const r = body.getBoundingClientRect();
    const br = bar.parentElement.getBoundingClientRect();
    // ★ **탭이 실제로 그리기 시작하는 자리**를 잰다 (2026-09-14).
    //   대조군이 두 번 가르쳐 준 것:
    //     ① 껍데기(ProjectTabPane) rect 로 재면 안쪽 padding 을 못 본다 → 보고서 결함이 통과했다.
    //     ② "텍스트 있는 첫 잎" 으로 재면 탭마다 다른 컨트롤이 잡혀 값이 전부 갈린다(거짓 실패).
    //   그래서 **탭 컴포넌트의 루트 상자 + 그 padding** 을 쓴다 — `padding:20px` 을 주면
    //   그만큼 오른쪽/아래에서 시작한다는 사실이 그대로 숫자로 나온다. 휴리스틱이 없다.
    //   ★ 단, **보이는 상자**(배경이 칠해졌거나 테두리가 있는 것 = 카드)의 padding 은 더하지 않는다.
    //     카드 안쪽 여백은 디자인이고, 카드 **테두리**가 240 에서 시작하면 열은 맞는 것이다.
    //     투명한 레이아웃 래퍼의 padding 만이 "이 탭만 안쪽으로 밀린" 결함이다(보고서 탭이 그랬다).
    const rootEl = body.firstElementChild;
    const rcs = rootEl ? getComputedStyle(rootEl) : null;
    const rr = rootEl ? rootEl.getBoundingClientRect() : null;
    const visibleBox = rcs
      ? (rcs.backgroundColor !== 'rgba(0, 0, 0, 0)' && rcs.backgroundColor !== 'transparent')
        || parseFloat(rcs.borderLeftWidth || '0') > 0 || parseFloat(rcs.borderTopWidth || '0') > 0
      : false;
    const padL = visibleBox ? 0 : parseFloat(rcs?.paddingLeft || '0');
    const padT = visibleBox ? 0 : parseFloat(rcs?.paddingTop || '0');
    const fr = rr ? { left: rr.left + padL, top: rr.top + padT } : null;
    const first = rootEl;
    let sc = body.parentElement, outer = 0, outerX = 0;
    while (sc && sc !== document.body) {
      const cs = getComputedStyle(sc);
      if (cs.overflowY === 'auto' || cs.overflowY === 'scroll') { outer = sc.scrollHeight - sc.clientHeight; outerX = sc.scrollWidth - sc.clientWidth; break; }
      sc = sc.parentElement;
    }
    return {
      top: Math.round(r.top), right: Math.round(r.right), outer, outerX, bottomGap: Math.round(window.innerHeight - r.bottom),
      // 판정에 쓰는 값은 **내용** 기준. 내용이 없으면 null 로 돌려보내 "판정 불가 = 실패" 가 되게 한다.
      left: fr ? Math.round(fr.left) : null,
      gap: fr ? Math.round(fr.top - br.bottom) : null,
      sample: first ? `${first.tagName}${rcs ? ' pad ' + rcs.paddingTop + ' ' + rcs.paddingLeft : ''}` : null,
    };
  }, key);
}

async function checkTabLayout(page, projId) {
  for (const vp of LAYOUT_VPS) {
    await page.setViewport({ width: vp.width, height: vp.height });
    await gotoSPA(page, `/projects/p/${projId}`);
    await sleep(1500);
    await dismissBlockers(page);
    const got = [];
    for (const key of EXPECTED_TABS) {
      if (!(await clickTab(page, key, 1400))) continue;
      const m = await measureTabBody(page, key);
      if (!m) { push(`레이아웃 ${vp.name} — ${key} 본문 testid`, false, `project-tab-body-${key} 를 못 찾았다(껍데기를 안 쓰고 직접 그렸을 수 있다)`); continue; }
      if (m.left === null) { push(`레이아웃 ${vp.name} — ${key} 내용`, false, '본문에 그려진 내용이 없다 — 판정 불가(실패)'); continue; }
      got.push({ key, ...m });
    }
    // ★ 0건이면 판정 불가 = 실패다.
    if (got.length < EXPECTED_TABS.length - 1) {
      push(`레이아웃 ${vp.name} — 잰 탭 수`, false, `${got.length}/${EXPECTED_TABS.length} 개만 쟀다`);
      continue;
    }
    const uniq = (a, f) => [...new Set(a.map(f))];
    for (const [label, rows] of [['일반탭', got.filter((g) => !FULL_TABS.has(g.key))], ['얹는탭', got.filter((g) => FULL_TABS.has(g.key))]]) {
      const L = uniq(rows, (r) => r.left), R = uniq(rows, (r) => r.right), G = uniq(rows, (r) => r.gap);
      push(`레이아웃 ${vp.name} ${label} — 좌·우·시작점이 값 하나`, L.length === 1 && R.length === 1 && G.length === 1,
        `좌 ${JSON.stringify(L)} · 우 ${JSON.stringify(R)} · 시작차 ${JSON.stringify(G)}` +
        (L.length > 1 ? ` ← 어긋난 탭: ${JSON.stringify(rows.filter((r) => r.left !== L[0]).map((r) => r.key))}` : '') +
        (G.length > 1 ? ` ← 시작점이 다른 탭: ${JSON.stringify(rows.filter((r) => r.gap !== G[0]).map((r) => r.key))}` : ''));
    }
    // 가로 — 본문 스크롤 상자가 옆으로 밀리지 않는다(문서 전체 폭은 0 이어도 안쪽 상자가 넘친다 · 2026-12-26 성공 지표 546/390).
    const wide = got.filter((g) => g.outerX > 1);
    push(`레이아웃 ${vp.name} — 본문 상자가 옆으로 안 밀린다`, wide.length === 0,
      wide.length ? `넘친 탭: ${JSON.stringify(wide.map((w) => `${w.key}:${w.outerX}px`))}` : `${got.length}개 탭 모두 0`);
    // 얹는탭은 **자기 상자 안에서** 스크롤한다 — 바깥이 스크롤하면 탭을 옮길 때 위치가 튄다.
    const spill = got.filter((g) => FULL_TABS.has(g.key) && g.outer > 0);
    push(`레이아웃 ${vp.name} 얹는탭 — 바깥이 스크롤하지 않는다`, spill.length === 0,
      spill.length ? `넘친 탭: ${JSON.stringify(spill.map((s) => `${s.key}:${s.outer}px`))}` : '문서·노트·파일 모두 0');
    // 얹는탭 바닥 = 창 바닥 (2026-12-23 — Q note 질문 줄이 64px 떠 있던 것). 맨 위 안내 띠가 있을 때와 없을 때 둘 다 잰다 —
    //   옛 공식(화면 높이 − 210)은 띠 90px 이 있을 때만 맞아, 한쪽만 재면 초록이었다.
    const floor = got.filter((g) => FULL_TABS.has(g.key)).map((g) => ({ key: g.key, off: g.bottomGap }));
    const okBand = await page.evaluate(() => {
      const stack = document.querySelector('[data-testid="top-notice-stack"]');
      if (!stack) return false;
      const d = document.createElement('div');
      d.id = 'e2e-band'; d.style.cssText = 'flex:0 0 90px;height:90px;';
      stack.appendChild(d);
      return true;
    });
    if (okBand) {
      for (const key of FULL_TABS) {
        if (!(await clickTab(page, key, 900))) continue;
        const m = await measureTabBody(page, key);
        if (m) floor.push({ key: `${key}+띠`, off: m.bottomGap });
      }
      await page.evaluate(() => { const d = document.getElementById('e2e-band'); if (d) d.remove(); });
    }
    const bad = floor.filter((f) => Math.abs(f.off) > 1);
    push(`레이아웃 ${vp.name} 얹는탭 — 바닥이 창 바닥에 붙는다(안내 띠 없음·있음)`, floor.length === FULL_TABS.size * 2 && bad.length === 0,
      `${floor.length}/${FULL_TABS.size * 2}개 잼` + (bad.length ? ` · 어긋남 ${JSON.stringify(bad)}` : ''));
    // 일반탭은 좌우가 **탭 막대 라벨 시작 x** 와 같은 자리여야 한다(헤더와 어긋나면 안 된다).
    //   ★ 첫 탭 버튼의 x 로 재면 안 된다 — 탭 막대는 **가로로 스크롤된다**(폰에서 오른쪽 탭을
    //     고르면 막대가 밀린다). 실측 폰: 라벨 x=-237. 스크롤과 무관한 **막대 안쪽 시작 x**
    //     (= 막대 left + padding-left) 가 이 계약의 기준이다.
    const bar = await page.evaluate(() => {
      const b = document.querySelector('button[data-testid="project-tab-dashboard"]');
      if (!b || !b.parentElement) return null;
      const el = b.parentElement;
      return Math.round(el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft || '0'));
    });
    const pane = got.filter((g) => !FULL_TABS.has(g.key))[0];
    push(`레이아웃 ${vp.name} — 본문 좌측이 탭 라벨과 같은 x`, bar !== null && pane && pane.left === bar,
      `탭 라벨 x=${bar} · 본문 좌 ${pane && pane.left}`);
  }
}

// ── 상세정보 탭 — 성공 지표 줄·글칸이 잘리지 않는다 (2026-12-26) ──
//   지표·글이 없으면 거짓 통과한다 → setupFixture 가 비어 있으면 넣고 끝나면 되돌린다.
async function measureDetails(page) {
  return page.evaluate(() => {
    const row = document.querySelector('[data-testid="metric-row"]');
    const tas = [...document.querySelectorAll('[data-testid="canvas-text"]')];
    if (!row || !tas.length) return null;
    row.scrollIntoView({ block: 'center' });
    let sc = row.parentElement;
    while (sc && !/auto|scroll/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
    const inputs = [...row.querySelectorAll('input')];
    const seen = [...inputs, row.querySelector('button')].filter(Boolean).filter((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return r.width >= 24 && r.left >= 0 && r.right <= window.innerWidth && hit && (hit === el || el.contains(hit));
    }).length;
    const head = document.querySelector('[data-testid="metric-head"]');
    const hs = head && getComputedStyle(head).display !== 'none' ? [...head.children].slice(0, 4) : [];
    return {
      over: sc ? sc.scrollWidth - sc.clientWidth : -1, seen, nameW: Math.round(inputs[0].getBoundingClientRect().width),
      headOff: hs.length ? Math.max(...hs.map((h, i) => Math.abs(h.getBoundingClientRect().left - inputs[i].getBoundingClientRect().left))) : 0,
      cut: tas.filter((t) => t.scrollHeight > t.clientHeight + 1).length, texts: tas.length,
      longest: Math.max(...tas.map((t) => t.value.length)),
    };
  });
}
async function checkDetails(page, projId) {
  for (const w of [320, 390, 768, 1024, 1440]) {
    await page.setViewport({ width: w, height: 844 });
    await gotoSPA(page, `/projects/p/${projId}?tab=details`);
    await page.waitForSelector('[data-testid="metric-row"]', { timeout: 15000 }).catch(() => null);
    await dismissBlockers(page).catch(() => {});
    await sleep(700);
    const m = await measureDetails(page);
    push(`상세정보 ${w} — 성공 지표 줄·글칸이 안 잘린다`,
      !!m && m.over === 0 && m.seen === 5 && m.nameW >= 100 && m.headOff <= 2 && m.cut === 0 && m.longest >= 60,
      m ? JSON.stringify(m) : '지표 줄이나 글칸 0개 — 판정 불가(실패)');
  }
}

// ── 픽스처 ─────────────────────────────────────────────
//   ★ 0건이면 판정 불가 = 실패다. 프로젝트 정보(Q info scope='project')가 비어 있는 워크스페이스에서도
//     "행이 Q info 와 같은 그리드인가" 를 잴 수 있어야 하므로 **한 건 만들고 끝나면 지운다.**
//   ★ Node 쪽 로그인은 **브라우저 로그인보다 먼저** 한다.
async function setupFixture() {
  const out = { projId: null, kbId: null, tok: null, biz: null };
  try {
    const lj = await (await fetch(`${BASE}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: CREDS.email, password: CREDS.password }),
    })).json();
    out.tok = lj?.data?.token; out.biz = lj?.data?.user?.active_business_id;
    if (!out.tok || !out.biz) return out;
    const H = { Authorization: `Bearer ${out.tok}`, 'Content-Type': 'application/json', 'X-Workspace-Id': String(out.biz) };
    const pj = await (await fetch(`${BASE}/api/projects?business_id=${out.biz}`, { headers: H })).json();
    out.projId = (pj?.data || [])[0]?.id || null;
    if (!out.projId) return out;
    const kj = await (await fetch(`${BASE}/api/businesses/${out.biz}/kb/documents`, {
      method: 'POST', headers: H,
      body: JSON.stringify({
        title: `ZZ카나리-정보행-${Date.now()}`, body: '카나리 픽스처(자동 삭제)',
        category: 'manual', scope: 'project', project_id: out.projId,
      }),
    })).json();
    out.kbId = kj?.data?.id || null;
    const cv = (await (await fetch(`${BASE}/api/projects/${out.projId}/canvas`, { headers: H })).json())?.data;
    if (cv && !(cv.success_metrics || []).length) {
      await fetch(`${BASE}/api/projects/${out.projId}/success-metrics`, { method: 'PUT', headers: H, body: JSON.stringify({ metrics: [{ label: '카나리 지표', target: '20', current: '5', unit: '%' }] }) });
      out.undoMetrics = true;
    }
    if (cv && String(cv.strategy?.context || '').length < 60) {
      out.undoContext = { context: cv.strategy?.context ?? null };
      await fetch(`${BASE}/api/projects/${out.projId}/strategy`, { method: 'PATCH', headers: H, body: JSON.stringify({ context: '카나리 긴 글입니다. 폰에서 네 줄이 넘습니다. '.repeat(5) }) });
    }
  } catch { /* 실패하면 아래 판정이 0건으로 떨어져 **실패**로 보고된다 */ }
  return out;
}

async function teardownFixture(fx) {
  const H = { Authorization: `Bearer ${fx.tok}`, 'Content-Type': 'application/json', 'X-Workspace-Id': String(fx.biz) };
  if (fx.undoMetrics) await fetch(`${BASE}/api/projects/${fx.projId}/success-metrics`, { method: 'PUT', headers: H, body: '{"metrics":[]}' }).catch(() => null);
  if (fx.undoContext) await fetch(`${BASE}/api/projects/${fx.projId}/strategy`, { method: 'PATCH', headers: H, body: JSON.stringify(fx.undoContext) }).catch(() => null);
  if (!fx.kbId || !fx.tok) return;
  try {
    await fetch(`${BASE}/api/businesses/${fx.biz}/kb/documents/${fx.kbId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${fx.tok}`, 'X-Workspace-Id': String(fx.biz) },
    });
  } catch { /* noop */ }
}

async function run() {
  const fx = await setupFixture();
  const { browser, page } = await launch();
  try {
    // ★ 데스크탑 폭으로 잰다 — Q info 행은 ≤900px 에서 `1fr auto` 2열로 접힌다.
    //   기본 뷰포트(800×600)로 재면 "열 2개" 가 나와 **접힌 모습을 규격으로 오해**한다.
    await page.setViewport({ width: 1440, height: 900 });
    await login(page);

    // ── 프로젝트 하나 고른다 ───────────────────────────────
    //   ★ 여기서 **두 번째 로그인을 하지 않는다.** 같은 계정으로 Node 쪽에서 또 로그인하면
    //     refresh 사슬이 돌아 브라우저 세션이 401 로 떨어지고 /login 으로 튕긴다
    //     (실측 2026-09-13: 그 탓에 탭 0개로 전부 거짓 실패했다).
    //   ★ **첫 이동은 full goto** 다 — gotoSPA 는 앱이 이미 부팅·인증된 뒤에만 쓴다.
    //     로그인 직후 곧바로 pushState 로 옮기면 앱 상태가 아직 '미인증' 이라 /login 으로 튕긴다
    //     (실측 2026-09-13: 그래서 모든 판정이 0건으로 떨어졌다).
    //   ★ **첫 이동은 full goto** 다 — gotoSPA 는 앱이 이미 부팅·인증된 뒤에만 쓴다.
    //     로그인 직후 곧바로 pushState 로 옮기면 앱 상태가 아직 '미인증' 이라 /login 으로 튕긴다
    //     (실측 2026-09-13: 그래서 모든 판정이 0건으로 떨어졌다).
    if (!fx.projId) {
      push('프로젝트 1건 확보', false, '워크스페이스에 프로젝트 0건 — 판정 불가(실패)');
      return results;
    }
    if (!fx.kbId) {
      push('정보 픽스처 1건 생성', false, 'kb 문서를 만들지 못했다 — ④ 판정이 0건으로 떨어진다');
    }
    await goto(page, `/projects/p/${fx.projId}`);
    await sleep(2400);
    await dismissBlockers(page).catch(() => {});

    // ── ① 탭 순서 ────────────────────────────────────────
    const order = await page.evaluate(() =>
      // ★ 탭 **버튼**만 센다 (2026-09-14). 접두어만 보면 탭 본문(`project-tab-body-*`)까지
      //   딸려 들어와 순서 판정이 거짓 실패한다 — 실제로 본문에 testid 를 붙인 날 그렇게 났다.
      //   본문은 div, 탭은 button 이라 태그로 가른다.
      [...document.querySelectorAll('button[data-testid^="project-tab-"]')]
        .map((b) => b.getAttribute('data-testid').replace('project-tab-', '')));
    push('① 탭 순서 = 개요 업무 일정 문서 노트 파일 정보 보고서 히스토리 거래 고객 상세정보 설정',
      order.join(',') === EXPECTED_TABS.join(','),
      `실제: ${order.join(' ') || '(탭 0개)'}`);

    // ── ② 노트 탭이 Q Note 본체인가 ───────────────────────
    const hasNotesTab = order.includes('notes');
    if (!hasNotesTab) {
      push('② 노트 탭이 Q Note 본체(목록 패널 존재)', false, '노트 탭 자체가 없다');
    } else {
      const okNotes = await clickTab(page, 'notes', 2800);
      if (!okNotes) push('② 노트 탭 버튼을 찾았다', false, 'project-tab-notes 를 못 찾았다');
      const note = await page.evaluate(() => {
        // ★ 2026-09-18(Fable PASS) 부터 탭 안 Q Note 는 목록과 상세가 **한 칸**을 번갈아 쓴다 —
        //   목록은 옆 패널(qnote-list)이 아니라 본체 안 둘러보기(qnote-proj-browse)다. 본체 루트가 있고
        //   그 안의 목록이 보이면 «본체를 얹었다» 이다(목록만 베낀 화면에는 둘 다 없다).
        const root = document.querySelector('[data-testid="qnote-embedded-root"]');
        const list = root && root.querySelector('[data-testid="qnote-proj-browse"]');
        const r = list ? list.getBoundingClientRect() : null;
        return {
          hasList: !!list,
          listW: r ? Math.round(r.width) : 0,
          listVisible: !!r && r.width > 40 && r.height > 40,
          // Q Note 본체에만 있는 것 — 목록만 베낀 화면에는 없다
          text: (document.body.innerText || '').slice(0, 4000),
        };
      });
      push('② 노트 탭에 Q Note 목록 패널이 **보인다** (목록만 베낀 화면이 아니다)',
        note.hasList && note.listVisible, `qnote-embedded-root > qnote-proj-browse ${note.hasList ? `폭 ${note.listW}` : '없음'}`);
      // 문서 탭과 같은 껍데기인가 — 본문 박스의 좌/우 x 가 같아야 한다(2026-09-13 레이아웃 계약)
      const notesBox = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="project-tab-body-notes"]');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left), right: Math.round(r.right) };
      });
      await clickTab(page, 'docs', 2400);
      const docsBox = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="project-tab-body-docs"]');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left), right: Math.round(r.right) };
      });
      push('② 노트 탭 본문 가로가 문서 탭과 같다',
        !!notesBox && !!docsBox && notesBox.x === docsBox.x && notesBox.right === docsBox.right,
        `노트 ${notesBox ? `${notesBox.x}~${notesBox.right}` : '없음'} · 문서 ${docsBox ? `${docsBox.x}~${docsBox.right}` : '없음'}`);
    }

    // ── ③④ 정보 탭 ───────────────────────────────────────
    const okInfo = await clickTab(page, 'info', 2600);
    if (!okInfo) push('③ 정보 탭 버튼을 찾았다', false, 'project-tab-info 를 못 찾았다');
    const info = await page.evaluate(() => {
      const ai = document.querySelector('[data-testid="projinfo-ai-add"]');
      if (!ai) return { hasAi: false };
      const cs = getComputedStyle(ai);
      const r = ai.getBoundingClientRect();
      const rows = [...document.querySelectorAll('[data-kb-id]')];
      const colStr = rows.length ? getComputedStyle(rows[0]).gridTemplateColumns : '';
      return {
        hasAi: true,
        aiBg: cs.backgroundImage || '',
        aiColor: cs.color,
        aiH: Math.round(r.height),
        hasStar: !!ai.querySelector('svg path'),
        rowCount: rows.length,
        colStr,
        rowKids: rows.length ? rows[0].children.length : 0,
        rowCls: rows.length ? String(rows[0].className || '') : '',
        rowDisplay: rows.length ? getComputedStyle(rows[0]).display : '',
      };
    });
    push('③ 정보 탭 AI 버튼이 Q info 규격(그라디언트 배경 + 흰 글자)',
      !!info.hasAi && /gradient/.test(info.aiBg) && /255,\s*255,\s*255/.test(info.aiColor),
      info.hasAi ? `bg=${String(info.aiBg).slice(0, 60)} color=${info.aiColor} h=${info.aiH}` : 'AI 버튼 없음');
    const infoCols = trackCount(info.colStr);
    push('④ 정보 탭 행이 Q info 와 같은 grid 행 (열 4개 이상)',
      info.rowCount > 0 && info.rowDisplay === 'grid' && infoCols >= 4,
      info.rowCount ? `행 ${info.rowCount}건 · display=${info.rowDisplay} · 열 ${infoCols}` : '행 0건 — 판정 불가(실패)');

    // 같은 계약을 Q info 본체에서도 재서 **두 화면이 같은지** 대조한다.
    //   ★ **새 문서**에서 연다. 같은 문서에서 /info 로 옮기면 탭 모드가 직전(프로젝트) 탭을
    //     활성으로 되살려 /info 는 비활성 창에 그려지고, computed 가 `minmax(...)` 원문으로
    //     나와 열 수가 거짓이 된다(실측 2026-09-13: 8열 → 0열). 부팅 경로가 /info 여야 한다.
    const page2 = await browser.newPage();
    await page2.setViewport({ width: 1440, height: 900 });
    await goto(page2, '/info');
    await sleep(2600);
    await dismissBlockers(page2).catch(() => {});
    const qinfo = await page2.evaluate(() => {
      const rows = [...document.querySelectorAll('[data-kb-id]')];
      return {
        rowCount: rows.length,
        colStr: rows.length ? getComputedStyle(rows[0]).gridTemplateColumns : '',
        rowKids: rows.length ? rows[0].children.length : 0,
        rowDisplay: rows.length ? getComputedStyle(rows[0]).display : '',
      };
    });
    // ★ 트랙 **폭(px)** 으로 대조하지 않는다 — 두 화면은 좌측 트리 폭이 달라 px 이 같을 리 없다.
    //   같은 한 벌인지는 **열 수 + 칸 수**로 본다(클래스 이름은 청크가 갈리면 달라져 증거가 못 된다).
    const qinfoCols = trackCount(qinfo.colStr);
    push('④-b Q info 본체와 **같은 열 수·같은 칸 수**',
      qinfo.rowCount > 0 && info.rowCount > 0
        && qinfoCols === infoCols && qinfo.rowKids === info.rowKids,
      `프로젝트 ${infoCols}열/${info.rowKids}칸 · Q info ${qinfoCols}열/${qinfo.rowKids}칸 `
      + `(행 ${info.rowCount}/${qinfo.rowCount})`);

    // ── ⑥ /info?doc=N 딥링크가 **상세를 연다** ─────────────────
    //   고객 프로필의 [정보] 칩이 이 주소로 연다. 열리지 않으면 "누르면 아무 일도 안 나는 칩" 이다.
    const kbId = await page2.evaluate(() => {
      const el = document.querySelector('[data-kb-id]');
      return el ? el.getAttribute('data-kb-id') : null;
    });
    if (!kbId) {
      push('⑥ /info?doc=N 이 상세를 연다', false, 'Q info 문서 0건 — 판정 불가(실패)');
    } else {
      await goto(page2, `/info?doc=${kbId}`);
      await sleep(2600);
      const opened = await page2.evaluate(() => {
        const p = document.querySelector('[data-pq-drawer-panel]');
        if (!p) return { open: false };
        const r = p.getBoundingClientRect();
        return { open: r.width > 40 && r.height > 40, w: Math.round(r.width) };
      });
      push('⑥ /info?doc=N 이 상세 패널을 연다', opened.open,
        opened.open ? `패널 폭 ${opened.w}` : '패널이 안 열렸다 (딥링크가 소비되지 않음)');
    }

    await page2.close().catch(() => {});

    // ── ⑤ 고객 프로필의 노트·정보 묶음 ──────────────────────
    await gotoSPA(page, '/sale');
    await sleep(2000);
    await dismissBlockers(page).catch(() => {});
    await page.click('[data-testid="sale-tab-clients"]').catch(() => {});
    await sleep(1400);
    const rowId = await page.evaluate(() => {
      const b = document.querySelector('[data-testid^="sale-row-"]');
      return b ? b.getAttribute('data-testid') : null;
    });
    if (!rowId) {
      push('⑤ 고객 프로필에 노트·정보 묶음', false, '고객 0건 — 판정 불가(실패)');
    } else {
      await page.click(`[data-testid="${rowId}"]`);
      await sleep(1600);
      const links = await page.evaluate(() => {
        const q = document.querySelector('[data-testid="client-links-qnote"]');
        const i = document.querySelector('[data-testid="client-links-info"]');
        const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 20 && r.height > 8; };
        return { qnote: vis(q), info: vis(i) };
      });
      push('⑤ 고객 패널에 [노트]·[정보] 묶음이 보인다',
        links.qnote && links.info, `노트 ${links.qnote} · 정보 ${links.info}`);
    }
    // ⑦ 탭 본문 껍데기 계약 — 12탭 × 3폭. **맨 뒤에 둔다**(뷰포트를 바꾸므로 앞 판정을 오염시키지 않게).
    await checkTabLayout(page, fx.projId);
    await checkDetails(page, fx.projId);
  } finally { await browser.close(); await teardownFixture(fx); }
  return results;
}

module.exports = { name: '프로젝트 탭 — 순서·노트=Q Note 본체·정보=Q info 규격 · 고객 프로필 연결 · 본문 껍데기 계약', run };
