// canary-modal-top — 모달은 **어떤 층 안에서도 최상위로 보여야 한다** (2026-09-07)
//
//   Irene 신고: "출근으로 기록한다는 알림이 … 우측패널 뒤로 떠. 모든 팝업은 무조건 최상위 아니야?"
//   원인: 자동 출근 모달은 사이드바(AttendanceWidget) 안에서 그려졌고, 사이드바는
//         `position:fixed; z-index:100`(+ 태블릿 이하 `transform`) 이라 **층을 만든다**.
//         그 안의 z-index 1100 은 페이지 기준 100 이라 업무 상세 드로어(130) 뒤로 깔린다.
//   그래서 여기서는 숫자를 재지 않는다 — **그 좌표에서 실제로 무엇이 잡히는지**를 잰다.
//   (memory feedback_measure_the_screen_not_innertext)
const b = require('./lib/browser');
// ★ 뒷정리는 **API 가 아니라 DB 로** 한다. 근태 라우트에는 per-user rate-limit 이 있어
//   앞 스위트가 전이를 여러 번 하면 이 정리가 429 로 막힌다(2026-09-07 실측:
//   break-end 429 · clock-out 429 · undo 429 → 알림이 남아 뒤 스위트의 클릭을 가로챘다).
//   검사기의 원복이 앱의 보호장치에 걸려 실패하면, 그 검사기는 다른 검사를 망가뜨린다.
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');

const TASK_ID = Number(process.env.E2E_MODAL_TASK || 1978);
const BIZ_ID = Number(process.env.E2E_MODAL_BIZ || 5);

const VPS = [
  { name: '데스크탑 1440', w: 1440, h: 900 },
  { name: '태블릿 900', w: 900, h: 1000 },
  // ★ 2026-09-07 (Irene: "태블릿 세로 좌측메뉴 열었더니 출근으로 처리한다는 팝업이
  //   좌측메뉴 안에 들어있었어") — **사이드바를 연 채로** 잰다. 그 폭에서 사이드바는
  //   `transform` 으로 미끄러져 들어오는데, transform 은 containing block 을 만들어
  //   그 안의 `position:fixed` 를 가둔다. 포털이 풀리면 정확히 이 조합에서 되살아난다.
  { name: '태블릿세로 768(메뉴 열림)', w: 768, h: 1024, openSidebar: true },
  { name: '태블릿세로 1024(메뉴 열림)', w: 1024, h: 1366, openSidebar: true },
  { name: '폰 390', w: 390, h: 780 },
];

/** 앱 안에서 인증 API 호출 */
async function api(page, path, init) {
  return page.evaluate(async (p, i) => {
    const tok = window.__pqGetToken ? window.__pqGetToken() : null;
    const r = await fetch(p, {
      ...i,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok, ...(i && i.headers) },
    });
    let j = null; try { j = await r.json(); } catch { /* 본문 없음 */ }
    return { status: r.status, ok: r.ok, body: j };
  }, path, init || {});
}

/** 화면에 떠 있는 자동 출근 모달을 좌표로 판정한다 */
function probe() {
  const dialogs = Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"]'));
  const el = dialogs.find((d) => /출근으로 기록|Clocked in|clock/i.test(d.getAttribute('aria-label') || d.innerText || ''));
  if (!el) return { found: false, dialogs: dialogs.length };

  const r = el.getBoundingClientRect();
  // 조상 체인 — 층을 만드는 조상(fixed/z-index/transform)과 클리핑 조상을 모두 적는다
  const chain = [];
  let clipped = false;
  for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
    const cs = getComputedStyle(p);
    const stacking = (cs.position !== 'static' && cs.zIndex !== 'auto') || cs.transform !== 'none'
      || cs.filter !== 'none' || cs.contain !== 'none' || cs.willChange !== 'auto';
    if (stacking || cs.overflow !== 'visible') {
      chain.push(`${p.tagName.toLowerCase()}.${(p.className || '').toString().split(' ')[0]}` +
        ` {pos:${cs.position} z:${cs.zIndex} tf:${cs.transform === 'none' ? 'none' : 'yes'} ov:${cs.overflow}}`);
    }
    if (cs.overflow !== 'visible' && cs.overflow !== '') {
      const pr = p.getBoundingClientRect();
      if (r.left < pr.left - 1 || r.top < pr.top - 1 || r.right > pr.right + 1 || r.bottom > pr.bottom + 1) clipped = true;
    }
  }
  // 진짜로 보이는가 — 모달 중앙에서 실제로 잡히는 요소가 모달 안쪽인지
  const cx = Math.round(r.left + r.width / 2);
  const cy = Math.round(r.top + r.height / 2);
  const hit = document.elementFromPoint(cx, cy);
  const hitInside = !!hit && el.contains(hit);
  const hitDesc = hit ? `${hit.tagName.toLowerCase()}.${(hit.className || '').toString().split(' ')[0]}` : 'null';

  // 백드롭이 뷰포트를 덮는가
  const bd = el.parentElement;
  const br = bd ? bd.getBoundingClientRect() : null;
  const coversViewport = !!br && br.width >= window.innerWidth - 2 && br.height >= window.innerHeight - 2;

  // 하단 라운드 — Footer 가 Dialog 의 14px 를 사각 배경으로 덮고 있었다
  const footer = el.lastElementChild;
  const fr = footer ? getComputedStyle(footer) : null;

  return {
    found: true,
    rect: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) },
    parentIsBody: bd ? bd.parentElement === document.body : false,
    stackingAncestors: chain,
    clipped,
    hitInside, hitDesc,
    coversViewport,
    backdropRect: br ? { w: Math.round(br.width), h: Math.round(br.height) } : null,
    footerRadius: fr ? fr.borderBottomLeftRadius + ' / ' + fr.borderBottomRightRadius : null,
    dialogRadius: getComputedStyle(el).borderBottomLeftRadius,
  };
}

// ★ 시험 계정의 «오늘» 근태 행을 지운다. 근태 날짜(work_date)는 **사용자 시간대(서울)** 날짜라
//   DB 의 CURDATE()(UTC)와 UTC 15~24시에 하루 어긋난다 — 밤 전체 검사가 바로 그 시간대다.
//   옛 정리가 `work_date = CURDATE()` 라 그 시간엔 아무것도 못 지워 자동 출근 창이 남아
//   뒤 스위트(mobilepanels 등)를 가렸다(2026-12-06 실측: 행 2339 work_date=12-07, CURDATE=12-06).
//   어제~내일을 지운다(검사용 계정·dev 전용). 남은 행 수를 돌려준다.
const ATTN_RANGE = 'work_date BETWEEN DATE_SUB(CURDATE(), INTERVAL 1 DAY) AND DATE_ADD(CURDATE(), INTERVAL 1 DAY)';
async function clearTestAttendance() {
  const [rows] = await sequelize.query(
    `SELECT id FROM attendance_days WHERE business_id = ? AND user_id = (SELECT id FROM users WHERE email = ?) AND ${ATTN_RANGE}`,
    { replacements: [BIZ_ID, 'health-check@planq.kr'] });
  for (const r of rows) {
    await sequelize.query('DELETE FROM attendance_events WHERE attendance_day_id = ?', { replacements: [r.id] });
    await sequelize.query('DELETE FROM attendance_days WHERE id = ?', { replacements: [r.id] });
  }
  const [after] = await sequelize.query(
    `SELECT COUNT(*) c FROM attendance_days WHERE user_id = (SELECT id FROM users WHERE email = ?) AND ${ATTN_RANGE}`,
    { replacements: ['health-check@planq.kr'] });
  return Number(after[0].c);
}

async function run() {
  const raw = [];
  const results = [];
  let earlyReturn = false;
  const { browser, page } = await b.launch();
  // 화면이 죽으면 ErrorBoundary 가 여기로 보고한다 — 검사는 초록인데 오류만 쌓이는 일을 막는다
  const crashes = [];
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/api/client-errors')) crashes.push((r.postData() || '').slice(0, 160)); });
  try {
    await b.login(page);
    await b.goto(page, '/tasks', { keepAttnNotice: true });

    // ─── 준비: 오늘 근태를 비우고, 업무를 '진행중' 으로 올려 자동 출근을 실제로 발생시킨다 ───
    //   지난 실행이 남긴 행(다른 이벤트가 있으면 undo 가 안 먹는다)부터 DB 로 비운다.
    await clearTestAttendance().catch(() => null);
    await api(page, '/api/attendance/undo-auto-clock-in', { method: 'POST', body: JSON.stringify({ business_id: BIZ_ID }) });
    await api(page, `/api/tasks/by-business/${BIZ_ID}/${TASK_ID}`, { method: 'PUT', body: JSON.stringify({ status: 'not_started' }) });
    await api(page, '/api/attendance/undo-auto-clock-in', { method: 'POST', body: JSON.stringify({ business_id: BIZ_ID }) });
    const put = await api(page, `/api/tasks/by-business/${BIZ_ID}/${TASK_ID}`, { method: 'PUT', body: JSON.stringify({ status: 'in_progress' }) });
    const today = await api(page, `/api/attendance/today?business_id=${BIZ_ID}`);
    const notice = today.body?.data?.auto_notice || null;
    raw.push({
      name: 'seed/자동출근 발생', ok: !!notice,
      msg: notice ? `PUT ${put.status} → auto_notice at=${notice.at} can_undo=${notice.can_undo}`
                  : `자동 출근 알림이 안 만들어졌다 (PUT ${put.status}, today=${JSON.stringify(today.body?.data?.state)})`,
    });
    if (!notice) {
      // ★ 러너 계약은 **배열**이다. 여기서 { results, browser } 를 돌려주던 잔재가 남아
      //   'results is not iterable' FATAL 로 스위트 전체가 중단됐다(2026-09-07 실측 —
      //   단독 실행에서는 이 경로를 안 타서 영영 안 드러났다).
      //   memory feedback_canary_must_match_runner_contract 가 정확히 이 계열이다.
      earlyReturn = true;
      return results;
    }

    for (const vp of VPS) {
      await page.setViewport({ width: vp.w, height: vp.h });
      // 확인 박제를 지워 매 뷰포트마다 같은 조건에서 뜨게 한다
      await page.evaluate(() => { try { localStorage.removeItem('planq.attn.autoSeen'); } catch { /* private */ } });
      // 업무 상세(우측 패널)를 연 채로 — 신고 상황 그대로
      await b.goto(page, `/tasks?task=${TASK_ID}`, { keepAttnNotice: true });
      await page.waitForSelector('[role="dialog"][aria-modal="true"]', { visible: true, timeout: 12000 }).catch(() => null);   // 느린 밤에는 2.5초로 모자랐다(2026-12-22). 안 뜨면 종전대로 실패
      await b.sleep(2500);
      if (vp.openSidebar) {
        await page.evaluate(() => {
          const btn = Array.from(document.querySelectorAll('button'))
            .find((e) => /메뉴|사이드바|menu/i.test(e.getAttribute('aria-label') || ''));
          if (btn) btn.click();
        });
        await b.sleep(1200);
      }

      // 양성 대조군(E2E_MODALTOP_CONTROL=1): 옛 결함(버튼 줄이 사각 배경으로 창 아래 모서리를 덮음)을 되살린다 — «하단 라운드» 가 빨개져야 한다
      if (process.env.E2E_MODALTOP_CONTROL === '1') await page.addStyleTag({ content: '[role="dialog"][aria-modal="true"] > :last-child{border-radius:0!important}' });
      const pOpen = await page.evaluate(probe);
      // ★ 2026-10-19 — 10-18 계약(«열린 햄버거 메뉴는 창들 위로(10060), 바깥을 누르면 메뉴가 닫힌다»)으로
      //   메뉴가 열린 동안은 메뉴가 맨 위인 것이 정답이다. 09-07 결함(창이 메뉴 층 **안에** 갇힘)은 메뉴를 연 채
      //   «body 직속» 으로 재고, «최상위» 는 메뉴를 다시 닫은 뒤 잰다 — 갇혀 있었다면 닫아도 메뉴와 함께 사라진다.
      if (vp.openSidebar) {
        // 사람이 하듯 메뉴 바깥(오른쪽 끝)을 눌러 닫는다 — 메뉴 바깥 막(10055)이 그 누름을 받는다
        await page.mouse.click(vp.w - 8, Math.round(vp.h / 2));
        await b.sleep(1200);
      }
      const p = vp.openSidebar ? { ...(await page.evaluate(probe)), parentIsBody: pOpen.parentIsBody, stackingAncestors: pOpen.stackingAncestors } : pOpen;
      if (!p.found) {
        raw.push({ name: `${vp.name}/모달 표시`, ok: false, msg: `모달이 화면에 없다 (aria-modal ${p.dialogs}개)` });
        continue;
      }
      raw.push({
        name: `${vp.name}/최상위`, ok: p.hitInside && !p.clipped,
        msg: p.hitInside && !p.clipped
          ? `중앙(${p.rect.x + p.rect.w / 2 | 0},${p.rect.y + p.rect.h / 2 | 0})에서 모달이 잡힌다 · 클리핑 없음 · 백드롭 ${p.backdropRect.w}×${p.backdropRect.h}`
          : `가려짐 — 중앙에서 잡힌 것: ${p.hitDesc} · 클리핑 ${p.clipped} · 층 조상 [${p.stackingAncestors.join(' < ')}]`,
      });
      raw.push({
        name: `${vp.name}/body 직속`, ok: p.parentIsBody,
        msg: p.parentIsBody ? '백드롭이 body 직속 (포털)' : `백드롭이 body 밖 — 층 조상 [${p.stackingAncestors.join(' < ')}]`,
      });
      raw.push({
        // ★ 2026-12-15 — 폭별 고정값(폰 0px)은 e8df532ae(12-12 «작은 팝업 폰 아래 모서리 14px», 의도)로 낡았다.
        //   계약은 «버튼 줄이 창의 아래 모서리를 사각으로 덮지 않는다» = footer 반경 == dialog 반경.
        name: `${vp.name}/하단 라운드`, ok: !!p.dialogRadius && p.footerRadius === `${p.dialogRadius} / ${p.dialogRadius}`,
        msg: `footer ${p.footerRadius} (dialog ${p.dialogRadius})`,
      });

      // ★ 양성 대조군 — Irene 이 본 증상 그대로 잰다: **우측 상세 패널 위에서 무엇이 잡히는가.**
      //   모달의 중앙만 재면 데스크탑에서는 겹치는 것이 없어 뒤집히지 않는다 —
      //   가려짐은 **겹치는 자리에서만** 드러난다(memory feedback_measure_with_same_lens_as_code).
      //   백드롭을 층 조상 안으로 옮겨 옛 상태를 되살렸을 때 판정이 뒤집혀야 검사기가 유효하다.
      const ctrl = await page.evaluate(() => {
        const d = Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"]'))
          .find((x) => /출근으로 기록|clock/i.test(x.getAttribute('aria-label') || x.innerText || ''));
        const bd = d && d.parentElement;
        if (!bd) return null;
        // 우측 상세 패널 = position:fixed + right 가 0 이고 화면 전폭이 아닌 것
        const panel = Array.from(document.querySelectorAll('div,aside,section')).find((e) => {
          if (bd.contains(e) || e.contains(bd)) return false;
          const cs = getComputedStyle(e);
          if (cs.position !== 'fixed') return false;
          const r = e.getBoundingClientRect();
          // 폰에서는 상세 드로어가 100vw 라 "전폭이 아닐 것" 조건을 걸면 못 찾는다.
          const narrow = window.innerWidth <= 640;
          return r.width > 200 && (narrow || r.width < window.innerWidth - 40)
            && r.height > window.innerHeight * 0.5 && Math.abs(r.right - window.innerWidth) < 2;
        });
        if (!panel) return { why: '우측 상세 패널 미발견' };
        const pr = panel.getBoundingClientRect();
        const px = Math.round(pr.left + pr.width / 2);
        const py = Math.round(pr.top + pr.height / 2);
        const inModalLayer = (el) => !!el && (bd === el || bd.contains(el));
        const before = inModalLayer(document.elementFromPoint(px, py));

        // 옛 상태 복원 — 층을 만드는 조상 안으로 되돌린다
        const layer = Array.from(document.querySelectorAll('div,aside,nav')).filter((e) => {
          const cs = getComputedStyle(e);
          const z = parseInt(cs.zIndex, 10);
          return cs.position === 'fixed' && Number.isFinite(z) && z > 0 && z < 1100;
        }).sort((a, x) => parseInt(getComputedStyle(a).zIndex, 10) - parseInt(getComputedStyle(x).zIndex, 10))[0];
        if (!layer) return { why: '층 조상 미발견', before };
        // React 가 그린 노드다 — 잰 뒤 반드시 제자리로. 안 돌리면 다음 폭(1440→900)에서 근무 블록이 다시 그려질 때
        //   body.removeChild 가 터져 화면이 죽고 client-crash 가 쌓였다(12-19~01-01 거의 매일 · 제품 결함 아님)
        const home = bd.parentNode, next = bd.nextSibling;
        let after;
        try { layer.appendChild(bd); after = inModalLayer(document.elementFromPoint(px, py)); }
        finally { home.insertBefore(bd, next); }
        return { before, after, point: [px, py], layerZ: getComputedStyle(layer).zIndex, panelW: Math.round(pr.width) };
      });
      raw.push({
        name: `${vp.name}/양성 대조군`, ok: !!ctrl && ctrl.before === true && ctrl.after === false,
        msg: !ctrl || ctrl.why
          ? `대조군을 못 만들었다 — ${ctrl ? ctrl.why : '모달 미발견'}`
          : (ctrl.before && !ctrl.after
              ? `우측 패널 위 (${ctrl.point}) — 지금은 모달이 잡히고, z-index ${ctrl.layerZ} 층 안으로 되돌리면 가려진다 · 검사기 유효`
              : `🔴 before=${ctrl.before} after=${ctrl.after} — 판정이 안 뒤집힌다`),
      });

      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/modal-${vp.w}.png` });
    }
    raw.push({ name: '화면 오류 보고 0', ok: crashes.length === 0, msg: crashes.length ? `${crashes.length}건 — ${crashes[0]}` : '오류 보고 없음' });
  } finally {
    // ─── 원복 — 남의 데이터를 바꿔 놓고 끝내지 않는다 ───
    //   ★ `undo-auto-clock-in` 은 **이벤트가 자동 출근 하나뿐일 때만** 통한다. 오늘 다른 이벤트가
    //     이미 있으면 안 먹고, 그러면 30분 동안 이 모달이 모든 브라우저에 떠서
    //     **뒤 스위트의 클릭을 가로챈다**(2026-09-07 실측: mailband·rowtags·aiopen 이 그것 때문에
    //     빨간불이었다). clock_out 을 하나 얹으면 마지막 이벤트가 clock_in 이 아니게 되어 사라진다.
    // 이 카나리가 만든 오늘 근태를 지운다(검사용 계정, dev 전용).
    let leftover = null;
    try {
      const left = await clearTestAttendance();
      if (left > 0) leftover = `근태행 ${left}건 남음`;
    } catch (e) { leftover = 'DB 정리 실패: ' + e.message; }
    if (leftover) raw.push({ name: '정리: 자동출근 알림 잔존', ok: false, msg: `🔴 ${leftover} — 뒤 스위트를 가린다` });
    // ★ 업무 상태 원복은 **브라우저를 닫기 전에**. 닫은 뒤에 부르면 page 가 죽어 조용히 실패한다
    //   (그러면 task 1978 이 in_progress 로 남아 다음 실행의 준비가 어긋난다).
    await api(page, `/api/tasks/by-business/${BIZ_ID}/${TASK_ID}`, { method: 'PUT', body: JSON.stringify({ status: 'not_started' }) }).catch(() => null);
    finish(raw, results);
    void earlyReturn;
    await browser.close().catch(() => null);
  }
  return results;
}

/** 러너 계약({ name, fail, details })으로 옮기고 브라우저를 닫는다 —
 *  단독 실행만 빨갛고 스위트는 영원히 초록이던 전례를 막는다
 *  (memory feedback_canary_must_match_runner_contract). */
function finish(raw, results) {
  for (const r of raw) results.push({ name: r.name, fail: r.ok ? 0 : 1, details: [r.msg] });
  return results;
}

module.exports = { name: 'modaltop', run };

if (require.main === module) {
  run().then((results) => {
    let bad = 0;
    for (const r of results) { if (r.fail) bad++; console.log(`${r.fail ? '❌' : '✅'} ${r.name} — ${r.details[0]}`); }
    console.log(bad ? `
실패 ${bad}/${results.length}` : `
통과 ${results.length}/${results.length}`);
    process.exit(bad ? 1 : 0);
  }).catch((e) => { console.error('🔴 하니스 오류:', e.message); process.exit(2); });
}
