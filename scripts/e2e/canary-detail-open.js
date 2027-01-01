// 상세 폴백 검증 — Fable 프로토콜: 유효 ID / 없는 ID / 다른 워크스페이스 ID 3케이스.
//   ★판정은 data-testid 로만 (휴리스틱 금지 — 내 검사기가 세 번 속았다)
// scripts/e2e/canary-detail-open.js — 상세가 실제로 열리는가 (2026-08-30)
//
// Irene: "메일이나 음성노트 문서 등 여러 상황에서 상세가 제대로 딱 딱 안열리는 경우가 너무 많아"
//
// 두 가지를 fail-closed 로 잡는다:
//   ① 유효 ID 딥링크 → 상세가 뜬다 (폴백이 안 뜬다)
//   ② 없는 ID 딥링크 → **말을 한다**(detail-fallback-notfound). 침묵은 실패다.
//
// ★ 판정은 data-testid 로만. 휴리스틱(위치·크기·본문 길이)으로 재면 검사기가 거짓말한다 —
//   이 파일을 만드는 동안 실제로 네 번 그랬다:
//     ①전 화면에서 헤더의 같은 버튼을 눌렀고 ②없는 ID 로도 통과했고
//     ③파라미터 이름을 틀렸고(?record= vs ?doc=) ④탭으로 살아 있는 이전 화면의 폴백을 주웠다.
//   그래서 아래 FB 는 **보이는** 폴백만 센다.
const { launch, login, goto, sleep } = require('./lib/browser');

const results = [];
const ok = (msg) => results.push({ name: msg, fail: false });
const bad = (msg) => results.push({ name: msg, fail: true });

// ★ **보이는** 폴백만 센다. PlanQ 는 탭 pane 을 살려 두므로(MAX_ALIVE=4) 이전 화면의
//   폴백이 DOM 에 남아 있다 — 그냥 querySelector 하면 지금 화면과 무관한 것을 줍는다.
//   실제로 그렇게 4번째 거짓 실패가 났다: 제목이 멀쩡히 렌더된 화면을 "notfound" 로 읽었다.
const FB = `(() => {
  const els = [...document.querySelectorAll('[data-testid^="detail-fallback-"]')];
  const vis = els.find((e) => {
    if (!e.offsetParent && getComputedStyle(e).position !== 'fixed') return false;
    const r = e.getBoundingClientRect();
    return r.width > 40 && r.height > 20 && r.bottom > 0 && r.top < innerHeight;
  });
  return vis ? vis.getAttribute('data-testid') : null;
})()`;

// ★ 침묵을 신고하기 전에 **주소가 밀렸는지** 먼저 말한다.
//   2026-09-06: 이 카나리가 6건을 "아무 말도 없음(회귀)" 으로 신고했는데 진짜 원인은
//   폴백이 아니라 **딥링크 쿼리가 옛 탭에 덮인 것**이었다(/tasks?task=99999901 로 들어가면
//   주소가 /tasks?task=1600 으로 되돌아갔다 — tabStore.setTabScope 가 identity 로만 비교해서).
//   그 화면은 요청받지 않은 항목을 멀쩡히 그리고 있었으니 폴백이 없는 게 당연했다.
//   원인을 잘못 가리키는 실패 메시지는 다음 사람을 엉뚱한 곳으로 보낸다.
async function drift(page, want) {
  const now = await page.evaluate(() => location.pathname + location.search).catch(() => null);
  return (now && now !== want) ? `  ※ 주소가 밀렸다: 요청 ${want} → 실제 ${now} (딥링크가 옛 탭에 덮였는지 보라)` : '';
}

// [라벨, URL 만들기, 유효 ID, 없는 ID, **남의 워크스페이스** ID]
//   남의 워크스페이스 케이스는 Fable 이 필수로 지목했다 — 403 도 침묵으로 떨어지던 계열이다.
//   dev 에 워크스페이스가 여러 개라 재현 가능하다(health-check 은 5·73 소속).
const CASES = [
  ['업무   ', (id)=>`/tasks?task=${id}`,             1600, 99999901, 1667],
  ['메일   ', (id)=>`/mail?folder=all&thread=${id}`, 5594, 99999901, 5595],
  ['문서   ', (id)=>`/docs?post=${id}`,              null, 99999901, 367],
  ['Q info', (id)=>`/info?doc=${id}`,                null, 99999901, null],
  ['프로젝트', (id)=>`/projects/p/${id}`,             196,  99999901, null],
];

// ── 내 다른 워크스페이스 (Q6 · 2026-09-11) ─────────────────────────────────────────────
//   캘린더·메일·Q info·파일·청구서·고객 상세는 URL 에 현재 워크스페이스를 넣어 부르므로 **내가 소속된
//   두 번째 워크스페이스** 항목도 404 가 되어 "찾을 수 없음"(또는 침묵)이었다. 이제는 내용 없이 전환 안내가 떠야 한다.
//   자료정리(/docs/brief/:id)는 반대로 **남의 내용을 그리고 있었다**(URL 에 워크스페이스가 없는 문).
//   재는 법: 계정의 현재 워크스페이스를 비어 있는 73 으로 두고, 5 의 실제 항목을 연다 → other-workspace-notice 가 **보이는가**.
//   ★ 음성 대조군 ① 없는 id 는 notice 가 아니라 notfound ② 현재 워크스페이스를 5 로 되돌리면 같은 주소에 notice 가 **없다**
//     (판정기가 늘 참이 아님을 증명). 폰·태블릿·데스크탑 세 폭 모두.
//   ★ 끝나면 active_business_id 를 원래 값으로 되돌리고 만든 일정을 지운다(wssync 와 같은 계정을 쓴다).
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const OW_USER = 5;
const OW_HOME = 5;   // 항목이 있는 워크스페이스
const OW_AWAY = 73;  // 계정이 소속된 다른(빈) 워크스페이스
const VIEWPORTS = [
  { label: '데스크탑', vp: { width: 1440, height: 900 } },
  { label: '태블릿', vp: { width: 820, height: 1180 } },
  { label: '폰', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
];
// 보이는 notice 만 — 크기 + 뷰포트 안 + 그 자리에서 실제로 맨 위(elementFromPoint)
const NOTICE = `(() => !![...document.querySelectorAll('[data-testid="other-workspace-notice"]')].find((e) => {
  const r = e.getBoundingClientRect();
  if (r.width < 40 || r.height < 20 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return false;
  const cx = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2));
  const cy = Math.min(innerHeight - 1, Math.max(0, r.top + Math.min(r.height / 2, 30)));
  const hit = document.elementFromPoint(cx, cy);
  return !!hit && (hit === e || e.contains(hit));
}))()`;

async function waitEval(page, expr, pred, tries = 16) {
  let v = null;
  for (let i = 0; i < tries; i++) {
    await sleep(700);
    v = await page.evaluate(expr).catch(() => null);
    if (pred(v)) break;
  }
  return v;
}

async function otherWorkspaceCases(page) {
  const one = async (sql, rep = {}) => (await sequelize.query(sql, { replacements: rep, type: sequelize.QueryTypes.SELECT }))[0] || null;
  const { accessibleAccountIds } = require('/opt/planq/dev-backend/services/mailIdentity');
  const { CalendarEvent } = require('/opt/planq/dev-backend/models');
  const acct = (await accessibleAccountIds(OW_HOME, OW_USER)).map(Number);
  const start = new Date(Date.now() + 86400000);
  const ev = await CalendarEvent.create({
    business_id: OW_HOME, title: '[카나리] 다른 워크스페이스 일정', start_at: start, end_at: new Date(start.getTime() + 3600000),
    created_by: OW_USER, vlevel: 'L3', visibility: 'business', gcal_sync_workspace: false, gcal_sync_personal: false,
  });
  const ids = {
    thread: acct.length ? (await one(`SELECT id FROM email_threads WHERE business_id = :b AND account_id IN (${acct.join(',')}) ORDER BY id DESC LIMIT 1`, { b: OW_HOME }))?.id : null,
    doc: (await one('SELECT id FROM kb_documents WHERE business_id = :b AND deleted_at IS NULL ORDER BY id DESC LIMIT 1', { b: OW_HOME }))?.id,
    file: (await one('SELECT id FROM files WHERE business_id = :b AND deleted_at IS NULL ORDER BY id DESC LIMIT 1', { b: OW_HOME }))?.id,
    invoice: (await one('SELECT id FROM invoices WHERE business_id = :b ORDER BY id DESC LIMIT 1', { b: OW_HOME }))?.id,
    client: (await one('SELECT id FROM clients WHERE business_id = :b ORDER BY id DESC LIMIT 1', { b: OW_HOME }))?.id,
    // 일반 문서 — 사용자 5 가 쓴 것이라 볼 수 있다
    post: (await one("SELECT id FROM posts WHERE business_id = :b AND deleted_at IS NULL AND author_id = :u AND COALESCE(category,'') <> 'brief' ORDER BY id DESC LIMIT 1", { b: OW_HOME, u: OW_USER }))?.id,
    brief: (await one("SELECT id FROM posts WHERE business_id = :b AND deleted_at IS NULL AND category = 'brief' ORDER BY id DESC LIMIT 1", { b: OW_HOME }))?.id,
  };
  // [라벨, URL, 없는 id 대조군을 볼지]
  const cases = [
    ['캘린더', (id) => `/calendar?event=${id}`, ev.id, true],
    ['메일', (id) => `/mail?folder=all&thread=${id}`, ids.thread, false],
    ['Q info', (id) => `/info?doc=${id}`, ids.doc, false],
    ['파일', (id) => `/files?file=${id}`, ids.file, true],
    ['청구서', (id) => `/bills?tab=invoices&invoice=${id}`, ids.invoice, true],
    ['고객', (id) => `/sale?tab=clients&client=${id}`, ids.client, true],
    // Q sale 상세도 URL 에 현재 워크스페이스를 넣어 부른다 — 남의 고객 id 는 404 → 전환 안내여야 한다
    ['Q sale', (id) => `/sale/${id}`, ids.client, true],
    ['자료정리', (id) => `/docs/brief/${id}`, ids.brief, false],
    ['문서', (id) => `/docs?post=${id}`, ids.post, true],
  ];
  const [[orig]] = await sequelize.query('SELECT active_business_id FROM users WHERE id = ?', { replacements: [OW_USER] });
  try {
    await sequelize.query('UPDATE users SET active_business_id = ? WHERE id = ?', { replacements: [OW_AWAY, OW_USER] });
    await require('./lib/browser').setDeviceWorkspace(page, OW_USER, OW_AWAY);   // 이 브라우저가 보는 곳도 같이
    for (const { label: vpLabel, vp } of VIEWPORTS) {
      await page.setViewport(vp);
      for (const [label, mk, id, checkMissing] of cases) {
        if (!id) { console.log(`  ${label} 다른 워크스페이스 표본 없음 — 건너뜀`); continue; }
        // 실패 응답을 남긴다 — «폴백: detail-fallback-error» 만으로는 서버 거절(429·500)인지 화면 판정인지 못 가른다(2026-11-09)
        //   ★ 이 검사는 8화면 × 3폭을 빠르게 연다 — 화면마다 API 가 10여 개라 일반 한도(분당 100)에 걸려 429 를 받으면
        //     화면은 «오류» 폴백을 그린다(11-02~11-08 매일 다른 칸이 빨강이던 원인). 429 를 받았으면 한도가 풀릴 때까지
        //     기다렸다 **한 번 더** 열어 가른다(11-07 순찰 0051325e 와 같은 방식). 두 번째도 안 되면 그대로 실패.
        let errs = [], reset = 0;
        const onRes = (r) => {
          const u = r.url(); if (!u.includes('/api/') || r.status() < 400) return;
          errs.push(`${r.status()} ${u.replace(/^https?:\/\/[^/]+/, '').slice(0, 70)}`);
          if (r.status() === 429) reset = Math.max(reset, Number(r.headers()['ratelimit-reset'] || r.headers()['retry-after'] || 60));
        };
        page.on('response', onRes);
        await goto(page, mk(id));
        let seen = await waitEval(page, NOTICE, (v) => v === true);
        if (!seen && reset) {
          const wait = Math.min(reset, 65) + 2;
          console.log(`  [${vpLabel}] ${label} 429 — 한도 풀릴 때까지 ${wait}s 기다렸다 다시 연다`);
          await new Promise((r) => setTimeout(r, wait * 1000));
          errs = []; reset = 0;
          await goto(page, mk(id));
          seen = await waitEval(page, NOTICE, (v) => v === true);
          if (seen) errs = [];
        }
        page.off('response', onRes);
        seen ? ok(`[${vpLabel}] ${label} 내 다른 워크스페이스 항목 → 전환 안내가 보인다`)
          : bad(`[${vpLabel}] ${label} 내 다른 워크스페이스 항목 → 안내 없음 (폴백: ${await page.evaluate(FB)})${await drift(page, mk(id))}${errs.length ? ` · 실패 응답 ${errs.slice(0, 4).join(' / ')}` : ''}`);
        if (checkMissing && vpLabel === '데스크탑') {
          let r429 = 0; const on2 = (r) => { if (r.url().includes('/api/') && r.status() === 429) r429 = Math.max(r429, Number(r.headers()['ratelimit-reset'] || r.headers()['retry-after'] || 60)); };
          page.on('response', on2);
          await goto(page, mk(99999901));
          let f = await waitEval(page, FB, (v) => v && v !== 'detail-fallback-loading');
          if (f !== 'detail-fallback-notfound' && r429) {   // 위와 같은 이유 — 한도에 걸린 «오류» 는 판정이 아니다
            const wait = Math.min(r429, 65) + 2;
            console.log(`  ${label} 없는 ID 429 — ${wait}s 기다렸다 다시 연다`);
            await new Promise((r) => setTimeout(r, wait * 1000));
            await goto(page, mk(99999901));
            f = await waitEval(page, FB, (v) => v && v !== 'detail-fallback-loading');
          }
          page.off('response', on2);
          const n = await page.evaluate(NOTICE);
          (f === 'detail-fallback-notfound' && !n) ? ok(`${label} 없는 ID → "찾을 수 없음"(전환 안내 아님)`)
            : bad(`${label} 없는 ID → ${f || '아무 말도 없음'} · notice=${n}${await drift(page, mk(99999901))}`);
        }
      }
    }
    // 음성 대조군 — 현재 워크스페이스를 항목의 워크스페이스로 되돌리면 같은 주소에 안내가 **없어야** 한다
    await sequelize.query('UPDATE users SET active_business_id = ? WHERE id = ?', { replacements: [OW_HOME, OW_USER] });
    await require('./lib/browser').setDeviceWorkspace(page, OW_USER, OW_HOME);   // 이 브라우저가 보는 곳도 같이
    await page.setViewport(VIEWPORTS[0].vp);
    for (const [label, mk, id] of cases.filter((c) => ['캘린더', '청구서', '고객', '자료정리', '문서'].includes(c[0]))) {
      if (!id) continue;
      await goto(page, mk(id));
      await sleep(4000);
      const n = await page.evaluate(NOTICE);
      !n ? ok(`대조군: 현재 워크스페이스 항목(${label}) → 안내 없음`) : bad(`대조군: 현재 워크스페이스 항목(${label})인데 전환 안내가 떴다`);
    }
  } finally {
    await sequelize.query('UPDATE users SET active_business_id = ? WHERE id = ?', { replacements: [orig.active_business_id, OW_USER] });
    await CalendarEvent.destroy({ where: { id: ev.id } }).catch(() => null);
  }
}

async function run() {
  const { browser, page } = await launch({ mobile: false });
  try {
    await page.setViewport({ width: 1440, height: 900 });
    await login(page);
    // Q info 실제 doc id 하나 확보
    await goto(page, '/info'); await sleep(3500);
    const docId = await page.evaluate(() => {
      const rows=[...document.querySelectorAll('[data-doc-id],[data-testid^="kb-row"],[data-kb-id]')];
      for (const r of rows) {
        const v = r.getAttribute('data-doc-id') || r.getAttribute('data-kb-id');
        if (v && /^\d+$/.test(v)) return v;
      }
      return null;
    });
    // ★ 인덱스로 넣지 말 것 — 화면을 추가하면 밀려서 **엉뚱한 케이스**에 들어간다.
    //   실제로 문서(post) 케이스에 KB doc id 가 들어가 거짓 실패했다(2026-08-30).
    const qinfo = CASES.find((c) => c[0].trim() === 'Q info');
    if (qinfo) qinfo[2] = docId ? Number(docId) : null;

    // 문서(post) 유효 ID 도 목록에서 집는다 — 계약은 data-post-id
    await goto(page, '/docs'); await sleep(3500);
    const postId = await page.evaluate(() => {
      const r = document.querySelector('[data-post-id]');
      const v = r ? r.getAttribute('data-post-id') : null;
      return v && /^\d+$/.test(v) ? v : null;
    });
    const docsCase = CASES.find((c) => c[0].trim() === '문서');
    if (docsCase) docsCase[2] = postId ? Number(postId) : null;

    for (const [label, mk, good, missing, foreign] of CASES) {
      if (good != null) {
        await goto(page, mk(good));
        // ★ 고정 대기는 **로딩 중을 실패로 오독**한다 (1차에 메일이 그렇게 거짓 실패했다).
        //   폴백이 사라질 때까지 기다리되 상한을 둔다.
        let f = null;
        for (let i = 0; i < 16; i++) {
          await sleep(700);
          f = await page.evaluate(FB);
          if (f === null) break;
        }
        (f === null || f === 'detail-fallback-loading')
          ? ok(`${label} 유효 ID → 폴백 없음(정상 표시)`)
          : bad(`${label} 유효 ID 인데 폴백 ${f}`);
      } else {
        console.log(`  ${label} 유효 ID 확보 실패 — 건너뜀`);
      }
      await goto(page, mk(missing));
      let f2 = null;
      for (let i = 0; i < 16; i++) {
        await sleep(700);
        f2 = await page.evaluate(FB);
        if (f2 && f2 !== 'detail-fallback-loading') break;
      }
      f2 === 'detail-fallback-notfound' ? ok(`${label} 없는 ID → "찾을 수 없는 항목입니다"`)
        : bad(`${label} 없는 ID → ${f2 || '아무 말도 없음(회귀)'}${await drift(page, mk(missing))}`);

      // ── 남의 워크스페이스 — 403 도 말을 해야 한다 (침묵 금지) ──
      if (foreign) {
        await goto(page, mk(foreign));
        let f3 = null;
        for (let i = 0; i < 16; i++) {
          await sleep(700);
          f3 = await page.evaluate(FB);
          if (f3 && f3 !== 'detail-fallback-loading') break;
        }
        // 서버가 404 로 감추는 정책일 수도 있다 — 둘 다 "말을 한 것" 이므로 통과로 본다.
        //   침묵(null)이나 영원한 로딩만 실패다.
        (f3 === 'detail-fallback-forbidden' || f3 === 'detail-fallback-notfound')
          ? ok(`${label} 남의 워크스페이스 → 말을 한다 (${f3.replace('detail-fallback-','')})`)
          : bad(`${label} 남의 워크스페이스 → ${f3 || '아무 말도 없음(회귀)'}${await drift(page, mk(foreign))}`);
      }
    }

    await otherWorkspaceCases(page);
  } finally { await browser.close(); }
  return results;
}

module.exports = { name: '상세 열림 (딥링크·없음 상태)', run };
