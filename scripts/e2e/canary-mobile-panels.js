// canary-mobile-panels — 폰·태블릿에서 우측패널·메뉴·쓰기 화면이 «나갈 수 있고 보이는가» (2026-09-29)
//
//   운영 #437 "확인필요에서 업무 누르면 닫지도 못하고 뒤로도 못가고 … 다른 우측패널도 다 동일, 헬프도"
//   운영 #441 "팝업이 열려도 햄버거가 나오네. 누르면 최상으로 메뉴가 떠야 해 / Cue 팝업이 햄버거 열린 채로"
//   운영 #436 "메일 답장 … 키보드 올리면 내용이 아예 안보여. 버튼이 꼭 같이 올라와야 해?"
//   운영 #427 "폴더 안에서 전체 삭제를 할 수 있어야 해" (전체 선택이 파일을 하나 고른 뒤에만 보였다)
//
// 재는 것
//   ① 뒤로 가기 = 패널 닫기 — 폰(미러 모드, useBackToClose). 탭 모드는 음성 대조
//   ①b 주소로 여는 패널(Q task) — 세 폭 모두: 뒤로=닫힘 · X 로 닫으면 주소가 깨끗하고 뒤로 가도 다시 안 열림(탭 모드는 UrlMirror) — 확인필요에서 업무를 열고 뒤로 → 패널 닫힘 + 같은 페이지
//      · 버튼(X)으로 닫으면 쌓아 둔 칸이 걷혀, 뒤로 한 번에 페이지를 떠난다(먹통 뒤로 없음)
//      · Q task(주소를 replace 로 바꿔 여는 패널)도 같다 · X 로 닫은 뒤 뒤로 가도 다시 열리지 않는다
//      · 탭 모드는 UrlMirror 가 탭 안 replace 를 replace 로 옮겨야 성립한다(push 로 쌓으면 닫은 업무가 다시 열렸다)
//   ①g 주소로 바로 들어온·새로고침한 업무도 X·뒤로 한 번에 닫힌다(폰)
//   ② 패널이 떠 있어도 햄버거 메뉴는 **맨 위**에 그려진다(elementFromPoint) · 메뉴의 Cue 를 누르면 메뉴가 닫힌다
//      · 양성 대조군: 메뉴 z-index 를 옛 값(100)으로 되돌리면 ② 가 실패로 뒤집힌다
//   ③ 메일 답장 쓰기 모드(키보드 up): 앱 헤더 접힘 · 메타 줄 숨김 · 버튼 줄 붙박이 해제 · 원문이 보인다
//      · 음성 대조군: 키보드를 내리면 헤더·버튼 줄이 돌아온다
//   ④ Q file 선택 모드: 아무것도 안 골라도 [전체 선택] 이 보이고, 누르면 전부 골라진다
const b = require('./lib/browser');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAIL_THREAD = Number(process.env.E2E_MAIL_THREAD || 3609);

const VPS = [
  { key: '폰 390', mobile: true, mirror: true, vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { key: '태블릿 768', mobile: true, vp: { width: 768, height: 1024, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { key: '데스크탑 1440', mobile: false, vp: { width: 1440, height: 900 } },
];
// MP_VP=폰 — 그 폭만(빠른 재확인용)
const ONLY_VP = process.env.MP_VP || '';
const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const drawerOpen = (page) => page.evaluate(() => !!document.querySelector('[data-pq-drawer-panel], [role="dialog"][aria-modal="true"]'));
async function openInboxTask(page) {
  await b.goto(page, '/inbox');
  await b.dismissBlockers(page);
  // ★ 2026-12-22 — 목록이 그려지기 전에 눌러 12-17 밤부터 «픽스처 — 미측정» 이었다. 누를 카드가 생길 때까지 기다린다(없으면 종전대로 실패)
  await page.waitForFunction(() => Array.from(document.querySelectorAll('[role="button"][tabindex="0"]')).some((e) => /승인 대기|확인 요청|요청/.test(e.innerText) && !/답장/.test(e.innerText)), { timeout: 15000 }).catch(() => null);
  const ok = await page.evaluate(() => {
    const t = Array.from(document.querySelectorAll('[role="button"][tabindex="0"]')).find((e) => /승인 대기|확인 요청|요청/.test(e.innerText) && !/답장/.test(e.innerText));
    if (!t) return false; t.click(); return true;
  });
  await sleep(1600);
  return ok;
}

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [msg] });
  const { browser } = await b.launch();
  try {
    for (const v of VPS.filter((x) => x.key.startsWith(ONLY_VP))) {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport(v.vp);
      if (v.mobile) await page.setUserAgent(MOBILE_UA);
      page.setDefaultTimeout(30000);
      await b.login(page);

      // ── ① 뒤로 가기 = 닫기 ──
      if (!(await openInboxTask(page)) || !(await drawerOpen(page))) {
        push(`${v.key} · ① 픽스처`, false, '확인필요에 업무 카드가 없거나 패널이 안 열림 — 미측정');
      } else {
        await page.goBack().catch(() => null); await sleep(1200);
        const after = await page.evaluate(() => location.pathname);
        const open = await drawerOpen(page);
        if (!v.mirror) {
          // 탭 모드(태블릿·데스크탑): 화면 상태로 여는 패널은 훅이 비킨다(히스토리는 UrlMirror 한 곳) — 종전 동작
          push(`${v.key} · ① 음성 대조: 탭 모드는 훅이 칸을 쌓지 않는다(뒤로=페이지 떠남)`, after !== '/inbox', `주소=${after} · 패널=${open ? '열림' : '닫힘'}`);
        } else {
          push(`${v.key} · ① 뒤로 가기 → 패널만 닫힘`, !open && after === '/inbox', `패널=${open ? '열림' : '닫힘'} · 주소=${after}`);
          // X 로 닫은 뒤 뒤로 한 번이면 /inbox 를 떠나야 한다(칸이 걷혔는가)
          await openInboxTask(page);
          const closed = await page.evaluate(() => {
            const btn = Array.from(document.querySelectorAll('[data-pq-drawer-panel] button, [role="dialog"][aria-modal="true"] button'))
              .find((x) => /닫기|close/i.test((x.getAttribute('aria-label') || '') + (x.getAttribute('title') || '')));
            if (!btn) return false; btn.click(); return true;
          });
          await sleep(900);
          await page.goBack().catch(() => null); await sleep(1200);
          const after2 = await page.evaluate(() => location.pathname);
          push(`${v.key} · ① X 로 닫은 뒤 뒤로 한 번 = 페이지를 떠남`, closed && after2 !== '/inbox', `닫기 버튼=${closed} · 뒤로 뒤 주소=${after2}`);
        }
      }

      // ── ①b 주소로 여는 패널(Q task ?task= — replace 로 연다) ── 미러(폰)·탭 모드(태블릿·데스크탑) 모두
      {
        await b.goto(page, '/dashboard');
        await b.goto(page, '/tasks');
        await b.dismissBlockers(page);
        const openRow = () => page.evaluate(() => {
          // 행 자체를 누른다 — 행 onClick 은 버튼·링크 위 클릭을 무시한다
          // ★ 2026-11-20 — 폰 «오늘·이번 주» 는 팝아웃 본체(TaskPopoutView)를 얹는다(50f63ad6) — 그 행은 task-popout-row 다.
          //   옛 손잡이([data-task-row])만 찾아 11-18 밤부터 폰에서 «픽스처 못 열었다» 로 미측정이었다.
          const row = Array.from(document.querySelectorAll('[data-task-row], [data-testid="task-popout-row"]')).find((r) => r.getBoundingClientRect().height > 0);
          if (!row) return false;
          // 폰 줄(PhoneTaskRow, 5b3f4df0)은 줄 바깥이 아니라 안쪽 제목 버튼이 연다 — 있으면 그것을 누른다(팝아웃 행은 task-popout-row-open)
          const open = row.querySelector('[data-testid="task-row-title"], [data-testid="task-popout-row-open"]');
          (open || row).click(); return true;
        });
        // 이미 열려 있으면(마지막 업무 복원) 먼저 닫는다
        if (await drawerOpen(page)) { await page.keyboard.press('Escape'); await sleep(800); }
        // ★ 2026-12-01 — 목록이 그려지기 전에 누르면 아무 일도 없어 «픽스처» 로 미측정이 됐다(11-29 밤·12-01 단독 재실행). 행을 기다리고 한 번 더 누른다
        await page.waitForSelector('[data-task-row], [data-testid="task-popout-row"]', { visible: true, timeout: 8000 }).catch(() => null);
        let ok = await openRow(); await sleep(1500);
        if (ok && !(await drawerOpen(page))) { ok = await openRow(); await sleep(1500); }
        if (!ok || !(await drawerOpen(page))) push(`${v.key} · ①b 픽스처`, false, 'Q task 업무 행을 못 열었다 — 미측정');
        else {
          await page.goBack().catch(() => null); await sleep(1300);
          const a = await page.evaluate(() => ({ path: location.pathname, q: location.search }));
          const o = await drawerOpen(page);
          push(`${v.key} · ①b Q task 업무 → 뒤로 = 패널만 닫힘`, !o && a.path === '/tasks' && !/task=/.test(a.q), `패널=${o ? '열림' : '닫힘'} · ${a.path}${a.q}`);
          await openRow(); await sleep(1500);
          await page.evaluate(() => {
            const btn = Array.from(document.querySelectorAll('[data-pq-drawer-panel] button, [role="dialog"][aria-modal="true"] button'))
              .find((x) => /닫기|close/i.test((x.getAttribute('aria-label') || '') + (x.getAttribute('title') || '')));
            btn && btn.click();
          });
          await sleep(1000);
          const c1 = await page.evaluate(() => location.pathname + location.search);
          await page.goBack().catch(() => null); await sleep(1300);
          const c2 = await page.evaluate(() => location.pathname + location.search);
          const reopened = await drawerOpen(page);
          push(`${v.key} · ①b X 로 닫으면 주소에서 ?task= 가 빠지고, 뒤로 = 다시 열리지 않고 떠남`, !/task=/.test(c1) && !reopened && !/task=/.test(c2) && !c2.startsWith('/tasks'), `닫은 뒤 ${c1} → 뒤로 ${c2} · 패널=${reopened ? '다시 열림' : '닫힘'}`);

          // ── ①c 열린 채 다른 업무로 갈아타기(A→B) → X → 뒤로 = B 가 다시 열리면 안 된다 (2026-10-01 Fable FAIL)
          //   탭 모드에서 갈아타기를 새 칸으로 쌓으면 «바로 전 칸» 이 A 주소가 되어 닫기가 back 이 아니라 push 가 됐다.
          //   폰(미러)은 패널이 전면이라 옆 행을 누를 수 없다 — 탭 모드 폭만 잰다.
          if (!v.mirror) {
            await b.goto(page, '/dashboard');
            await b.goto(page, '/tasks');
            await b.dismissBlockers(page);
            if (await drawerOpen(page)) { await page.keyboard.press('Escape'); await sleep(800); }
            const clickRow = (i) => page.evaluate((i) => {
              // ★ 패널이 열리면 배경막이 목록을 덮어 실제 클릭은 옆 행에 안 닿는다(닫기가 된다).
              //   A→B 는 패널 안 «관련 업무» 링크·업무 찾기로 생긴다 — 같은 replace 이동을 행 click() 으로 재현한다.
              const rows = Array.from(document.querySelectorAll('[data-task-row]')).filter((r) => r.getBoundingClientRect().height > 0);
              // 지금 열린 업무가 아닌 행 — 같은 행을 다시 누르면 토글로 닫힌다
              const cur = (location.search.match(/task=(\d+)/) || [])[1];
              const row = rows.filter((r) => r.getAttribute('data-row-id') !== cur)[i];
              if (!row) return null;
              row.click();
              return row.getAttribute('data-row-id');
            }, i);
            // 누르고 «주소의 업무 번호가 바뀔 때까지» 기다린다(최대 6초). 고정 1.5초 뒤 다시 누르면 느린 날 같은 줄을 두 번 눌러 도로 닫혔다(2026-12-23).
            //   끝내 안 바뀌면 한 번 더 누르고, 그래도 안 되면 종전대로 «픽스처» 실패
            const openNext = async () => {
              let id = null;
              for (let n = 0; n < 2; n++) {
                await page.waitForSelector('[data-task-row]', { visible: true, timeout: 10000 }).catch(() => null);
                const before = await page.evaluate(() => (location.search.match(/task=(\d+)/) || [])[1] || '');
                id = await clickRow(0);
                const moved = await page.waitForFunction((b0) => { const c = (location.search.match(/task=(\d+)/) || [])[1] || ''; return c && c !== b0; }, { timeout: 6000 }, before).then(() => true, () => false);
                if (moved) break;
              }
              await sleep(1500);
              return id;
            };
            // ★ 2026-12-01 — 첫 클릭이 목록 그려지기 전이면 A 가 안 열려 «( → ?task=575)» 로 미측정이었다 — 행을 기다리고 한 번 더
            await page.waitForSelector('[data-task-row]', { visible: true, timeout: 8000 }).catch(() => null);
            let a = await openNext();
            let qa = await page.evaluate(() => location.search);
            if (a && !/task=/.test(qa)) { a = await openNext(); qa = await page.evaluate(() => location.search); }
            const bId = await openNext();
            const qb = await page.evaluate(() => location.search);
            if (!a || !bId || !/task=/.test(qa) || !/task=/.test(qb) || qa === qb) {
              push(`${v.key} · ①c 픽스처`, false, `두 업무로 갈아타지 못했다 — 미측정 (${qa} → ${qb})`);
            } else {
              await page.evaluate(() => {
                const btn = Array.from(document.querySelectorAll('[data-pq-drawer-panel] button, [role="dialog"][aria-modal="true"] button'))
                  .find((x) => /닫기|close/i.test((x.getAttribute('aria-label') || '') + (x.getAttribute('title') || '')));
                btn && btn.click();
              });
              await sleep(1000);
              const d1 = await page.evaluate(() => location.pathname + location.search);
              await page.goBack().catch(() => null); await sleep(1300);
              const d2 = await page.evaluate(() => location.pathname + location.search);
              const re = await drawerOpen(page);
              push(`${v.key} · ①c A→B 갈아탄 뒤 X → 뒤로 = 다시 열리지 않음`, !/task=/.test(d1) && !re && !/task=/.test(d2), `${qa} → ${qb} → 닫음 ${d1} → 뒤로 ${d2} · 패널=${re ? '다시 열림' : '닫힘'}`);
            }

            // ── ①d 다른 탭에 갔다 온 뒤 X → 뒤로 = 다시 열리지 않음 (2026-10-01, Fable 잔존 지적)
            //   탭 전환은 주소창을 replace 하며 칸 번호(pqIdx)를 버린다 → 닫기가 «전 칸» 을 몰라 push 로 떨어지고
            //   뒤로 가면 닫은 업무가 다시 열렸다.
            {
              const tabsInfo = () => page.evaluate(() => Array.from(document.querySelectorAll('[data-testid^="tabstrip-tab-"]'))
                .map((el) => ({ id: el.getAttribute('data-testid'), sel: el.getAttribute('aria-selected') === 'true', text: el.innerText.trim() })));
              await b.goto(page, '/mail'); await sleep(1200);
              await b.goto(page, '/tasks'); await b.dismissBlockers(page); await sleep(1200);
              if (await drawerOpen(page)) { await page.keyboard.press('Escape'); await sleep(800); }
              await page.waitForSelector('[data-task-row]', { visible: true, timeout: 10000 }).catch(() => null); const a2 = await openNext();
              const q1 = await page.evaluate(() => location.search);
              const tl = await tabsInfo();
              const me = tl.find((x) => x.sel); const other = tl.find((x) => !x.sel);
              if (!a2 || !/task=/.test(q1) || !me || !other) {
                push(`${v.key} · ①d 픽스처`, false, `탭 ${tl.length}개 · ${q1} — 미측정`);
              } else {
                await page.click(`[data-testid="${other.id}"]`); await sleep(1200);
                await page.click(`[data-testid="${me.id}"]`); await sleep(1500);
                // ★ 2026-10-07 a74e87a0(Irene «탭 부분 클릭하면 안 닫혀») — 탭 막대를 누르면 우측 패널이 **닫힌다**(의도).
                //   그래서 돌아오면 패널이 닫혀 있다. 이 검사가 재려는 것은 «탭 왕복 뒤 칸 번호가 살아 있어 X→뒤로 가 다시 안 연다» 이므로
                //   돌아온 뒤 업무를 **다시 열고** 같은 판정을 한다.
                if (!/task=/.test(await page.evaluate(() => location.search))) { await openNext(); }
                const q2 = await page.evaluate(() => location.search);
                await page.evaluate(() => {
                  const btn = Array.from(document.querySelectorAll('[data-pq-drawer-panel] button, [role="dialog"][aria-modal="true"] button'))
                    .find((x) => /닫기|close/i.test((x.getAttribute('aria-label') || '') + (x.getAttribute('title') || '')));
                  btn && btn.click();
                });
                await sleep(1000);
                const e1 = await page.evaluate(() => location.pathname + location.search);
                await page.goBack().catch(() => null); await sleep(1300);
                const e2 = await page.evaluate(() => location.pathname + location.search);
                const re2 = await drawerOpen(page);
                const ok2 = /task=/.test(q2) && !/task=/.test(e1) && !(e2.startsWith('/tasks') && /task=/.test(e2)) && !re2;
                push(`${v.key} · ①d 다른 탭 갔다 와서 X → 뒤로 = 다시 열리지 않음`, ok2, `${q1} → 탭 왕복 ${q2} → 닫음 ${e1} → 뒤로 ${e2} · 패널=${re2 ? '다시 열림' : '닫힘'}`);
              }
            }

            // ── ①e 탭 왕복 뒤 A→B 갈아타기 → X → 뒤로 = A 도 B 도 다시 열리지 않음 (Fable 2026-10-01 실측 잔존 경로)
            {
              const tabsInfo2 = () => page.evaluate(() => Array.from(document.querySelectorAll('[data-testid^="tabstrip-tab-"]'))
                .map((el) => ({ id: el.getAttribute('data-testid'), sel: el.getAttribute('aria-selected') === 'true' })));
              await b.goto(page, '/mail'); await sleep(1200);
              await b.goto(page, '/tasks'); await b.dismissBlockers(page); await sleep(1200);
              if (await drawerOpen(page)) { await page.keyboard.press('Escape'); await sleep(800); }
              await page.waitForSelector('[data-task-row]', { visible: true, timeout: 10000 }).catch(() => null); const a3 = await openNext();
              const p1 = await page.evaluate(() => location.search);
              const tl2 = await tabsInfo2();
              const me2 = tl2.find((x) => x.sel); const other2 = tl2.find((x) => !x.sel);
              if (!a3 || !/task=/.test(p1) || !me2 || !other2) {
                push(`${v.key} · ①e 픽스처`, false, `탭 ${tl2.length}개 · ${p1} — 미측정`);
              } else {
                await page.click(`[data-testid="${other2.id}"]`); await sleep(1200);
                await page.click(`[data-testid="${me2.id}"]`); await sleep(1500);
                // 탭 막대 클릭으로 패널이 닫혔으면(2026-10-07 의도) A 를 다시 연 뒤 B 로 갈아탄다
                let pA = await page.evaluate(() => location.search);
                if (!/task=/.test(pA)) { await openNext(); pA = await page.evaluate(() => location.search); }
                const b3 = await openNext();
                const p2 = await page.evaluate(() => location.search);
                if (!b3 || p2 === pA || !/task=/.test(p2)) {
                  push(`${v.key} · ①e 픽스처`, false, `갈아타기 실패 ${pA} → ${p2} — 미측정`);
                } else {
                  await page.evaluate(() => {
                    const btn = Array.from(document.querySelectorAll('[data-pq-drawer-panel] button, [role="dialog"][aria-modal="true"] button'))
                      .find((x) => /닫기|close/i.test((x.getAttribute('aria-label') || '') + (x.getAttribute('title') || '')));
                    btn && btn.click();
                  });
                  await sleep(1000);
                  const f1 = await page.evaluate(() => location.pathname + location.search);
                  await page.goBack().catch(() => null); await sleep(1300);
                  const f2 = await page.evaluate(() => location.pathname + location.search);
                  const re3 = await drawerOpen(page);
                  const ok3 = !/task=/.test(f1) && !(f2.startsWith('/tasks') && /task=/.test(f2)) && !re3;
                  push(`${v.key} · ①e 탭 왕복 뒤 A→B → X → 뒤로 = 다시 열리지 않음`, ok3, `${p1} → 탭 왕복 → ${p2} → 닫음 ${f1} → 뒤로 ${f2} · 패널=${re3 ? '다시 열림' : '닫힘'}`);
                }
              }
            }

            // ── ①f 필터를 바꾼 뒤 업무 열기 → 뒤로 = 패널만 닫히고 필터는 그대로 (Fable 메모 2026-10-01)
            {
              await b.goto(page, '/dashboard');
              await b.goto(page, '/tasks'); await b.dismissBlockers(page); await sleep(1200);
              if (await drawerOpen(page)) { await page.keyboard.press('Escape'); await sleep(800); }
              const tabBtn = await page.waitForSelector('[data-testid="qtask-tab-all"]', { visible: true, timeout: 10000 }).catch(() => null);
              if (!tabBtn) { push(`${v.key} · ①f 픽스처`, false, '전체 업무 탭 버튼 없음 — 미측정'); }
              else {
                await tabBtn.click(); await sleep(1500);
                const g0 = await page.evaluate(() => location.search);
                await page.waitForSelector('[data-task-row]', { visible: true, timeout: 10000 }).catch(() => null); let a4 = await openNext();
                let g1 = await page.evaluate(() => location.search);
                // 탭을 바꾼 직후 목록이 다시 그려지며 첫 누름이 사라진다 — ①b·①c 와 같이 한 번 더(2026-12-23)
                if (!/task=/.test(g1)) { a4 = await openNext(); g1 = await page.evaluate(() => location.search); }
                if (!a4 || !/task=/.test(g1)) { push(`${v.key} · ①f 픽스처`, false, `업무 못 엶 ${g0} → ${g1} — 미측정`); }
                else {
                  await page.goBack().catch(() => null); await sleep(1300);
                  const g2 = await page.evaluate(() => location.pathname + location.search);
                  const re4 = await drawerOpen(page);
                  const ok4 = !re4 && g2.startsWith('/tasks') && !/task=/.test(g2) && g2.includes(g0.replace(/^\?/, '') || '__none__');
                  push(`${v.key} · ①f 필터 바꾼 뒤 업무 → 뒤로 = 패널만 닫히고 필터 유지`, ok4, `필터 ${g0} → 열기 ${g1} → 뒤로 ${g2} · 패널=${re4 ? '열림' : '닫힘'}`);
                }
              }
            }
          }
        }
      }

      // ── ①g 주소로 바로 들어왔거나 새로고침한 업무 — 닫기 한 번에 닫힌다(2026-12-29) ── 폰만(탭 모드는 훅이 비킨다)
      //   옛 결함 둘: 라우터가 훅보다 먼저 아래 칸의 옛 주소를 읽어 다시 열림(X) · 표식 번호가 새로고침마다 겹쳐 안 닫힘(뒤로)
      if (v.mirror) {
        await b.goto(page, '/tasks'); await b.dismissBlockers(page);
        await page.waitForSelector('[data-task-row], [data-testid="task-popout-row"]', { visible: true, timeout: 10000 }).catch(() => null);
        await page.evaluate(() => {
          const el = Array.from(document.querySelectorAll('[data-testid="task-popout-row-open"], [data-testid="task-row-title"]')).find((x) => x.getBoundingClientRect().height > 0);
          if (el) el.click();
        });
        await sleep(1500);
        const tid = await page.evaluate(() => (window.location.search.match(/task=(\d+)/) || [])[1] || null);
        if (!tid) push(`${v.key} · ①g 픽스처`, false, '업무를 못 열어 번호를 모름 — 미측정');
        else for (const how of ['주소로 바로', '새로고침 뒤']) for (const by of ['X', '뒤로']) {
          await b.goto(page, '/calendar'); await sleep(800);
          await b.goto(page, `/tasks?task=${tid}`); await sleep(2500);
          if (how === '새로고침 뒤') { await page.reload(); await sleep(3500); }
          if (!(await drawerOpen(page))) { push(`${v.key} · ①g ${how} · ${by}`, false, '패널이 안 열림 — 미측정'); continue; }
          if (by === '뒤로') await page.evaluate(() => window.history.back());
          else await page.evaluate(() => {
            const btn = Array.from(document.querySelectorAll('[data-pq-drawer-panel] button, [role="dialog"][aria-modal="true"] button'))
              .find((x) => x.getBoundingClientRect().height > 0 && (x.getAttribute('data-testid') === 'task-detail-back' || /닫기|close/i.test((x.getAttribute('aria-label') || '') + (x.getAttribute('title') || ''))));
            btn && btn.click();
          });
          await sleep(3000);   // 닫혔다가 0.4~0.8초 안에 다시 열리던 것까지 본다
          const open = await drawerOpen(page);
          const at = await page.evaluate(() => window.location.pathname + window.location.search);
          push(`${v.key} · ①g ${how} · ${by} 한 번에 닫힘`, !open && at.startsWith('/tasks') && !/task=/.test(at), `패널=${open ? '열림' : '닫힘'} · ${at}`);
        }
      }

      // ── ①h 신규 고객(관리자) 서랍 — 주소로 바로 들어와 X ── 업무 화면은 열림을 자기 상태로도 들고 있어 «다시 열림» 이 안 드러난다.
      //   주소만 보고 여는 이 화면이 그 결함(라우터가 아래 칸의 옛 주소를 먼저 읽음)을 잡는다. 메시지는 보내지 않는다.
      if (v.mirror) {
        const actx = await browser.createBrowserContext();
        const ap = await actx.newPage();
        await ap.setViewport(v.vp); await ap.setUserAgent(MOBILE_UA); ap.setDefaultTimeout(30000);
        await b.login(ap, { email: 'admin@test.planq.kr', password: 'Test1234!' });
        await b.goto(ap, '/admin/followup');
        await ap.waitForSelector('[data-testid^="admin-followup-message-"]', { visible: true, timeout: 20000 }).catch(() => null);
        const bid = await ap.evaluate(() => { const e = document.querySelector('[data-testid^="admin-followup-message-"]'); return e ? e.getAttribute('data-testid').split('-').pop() : null; });
        if (!bid) push(`${v.key} · ①h 픽스처`, false, '신규 고객 줄 없음 — 미측정');
        else {
          await b.goto(ap, `/admin/followup?business=${bid}`); await sleep(2500);
          const was = await drawerOpen(ap);
          await ap.evaluate(() => { const x = Array.from(document.querySelectorAll('[data-pq-drawer-panel] button, aside[role="dialog"] button')).find((e) => e.getBoundingClientRect().height > 0); if (x) x.click(); });
          await sleep(3000);
          const open = await drawerOpen(ap);
          const q = await ap.evaluate(() => window.location.search);
          push(`${v.key} · ①h 신규 고객 주소로 바로 · X 한 번에 닫힘`, was && !open && !/business=/.test(q), `열렸나=${was} · 닫은 뒤=${open ? '열림' : '닫힘'} ${q}`);
        }
        await actx.close();
      }

      // ── ② 메뉴는 맨 위 · 검색 누르면 메뉴 닫힘 (좁은 폭만 — 데스크탑은 메뉴가 늘 떠 있다) ──
      //   2026-12-14: 머리줄이 보이는 폭에서는 메뉴 안 Cue 가 숨는다(머리줄 «Cue» 로 옮김) — 늘 보이는 검색칸(nav-search)으로 잰다.
      //   검색도 메뉴를 닫고 연다(MainLayout openSearch · CUE_HISTORY_SYNC_DESIGN §5).
      if (v.mobile && v.vp.width <= 1024) {
        await openInboxTask(page);
        const probe = async () => page.evaluate(() => {
          const hb = Array.from(document.querySelectorAll('button')).find((x) => /사이드바 펼치기|expand/i.test(x.getAttribute('aria-label') || ''));
          if (!hb) return { err: 'no_hamburger' };
          hb.click();
          return { ok: true };
        });
        const p1 = await probe(); await sleep(600);
        const onTop = async () => page.evaluate(() => {
          const cue = document.querySelector('[data-testid="nav-search"]');
          if (!cue) return { err: 'no_nav_search' };
          const r = cue.getBoundingClientRect();
          const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { top: !!h && (h === cue || cue.contains(h)), hit: h ? h.tagName + '.' + String(h.className).split(' ')[0] : null };
        });
        const t1 = p1.err ? p1 : await onTop();
        push(`${v.key} · ② 패널 위에서 연 메뉴가 맨 위에 그려짐`, !t1.err && t1.top, JSON.stringify(t1));
        // 양성 대조군 — 옛 층(100)으로 되돌리면 뒤집혀야 한다
        if (!t1.err) {
          const bad = await page.evaluate(() => {
            const cue = document.querySelector('[data-testid="nav-search"]');
            let sb = cue; while (sb && getComputedStyle(sb).position !== 'fixed') sb = sb.parentElement;
            if (!sb) return { err: 'no_sidebar' };
            const prev = sb.style.zIndex; sb.style.zIndex = '100';
            const r = cue.getBoundingClientRect();
            const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            const top = !!h && (h === cue || cue.contains(h));
            sb.style.zIndex = prev;
            return { top };
          });
          push(`${v.key} · ② 대조군: 옛 층(100)이면 패널 뒤로 깔린다`, !bad.err && bad.top === false, JSON.stringify(bad));
          // Cue 누르면 메뉴 닫힘
          await page.evaluate(() => document.querySelector('[data-testid="nav-search"]').click());
          await sleep(900);
          const st = await page.evaluate(() => {
            const cue = document.querySelector('[data-testid="nav-search"]');
            let sb = cue; while (sb && getComputedStyle(sb).position !== 'fixed') sb = sb.parentElement;
            const r = sb ? sb.getBoundingClientRect() : null;
            return { sidebarVisible: !!r && r.right > 10, closeBtn: !!Array.from(document.querySelectorAll('button')).find((x) => /메뉴 닫기/.test(x.getAttribute('aria-label') || '') && x.getBoundingClientRect().right > 10) };
          });
          push(`${v.key} · ② 메뉴에서 검색을 열면 메뉴는 닫힌다`, !st.sidebarVisible, JSON.stringify(st));
        }
        await page.keyboard.press('Escape').catch(() => null);
      }

      // ── ③ 메일 답장 쓰기 모드 (폰만 — 키보드 계약은 ≤768) ──
      if (v.key.startsWith('폰')) {
        await b.goto(page, `/mail?thread=${MAIL_THREAD}`);
        await b.dismissBlockers(page);
        await sleep(1200);
        const btn = await page.waitForSelector('[data-testid="mail-reply-open"]', { visible: true, timeout: 15000 }).catch(() => null);   // 메일 본문이 늦게 뜬 날 미측정이던 것(2026-12-22)
        if (!btn) { push(`${v.key} · ③ 픽스처`, false, `메일 ${MAIL_THREAD} 답장 버튼 없음 — 미측정`); }
        else {
          await btn.click(); await sleep(1400);
          const ed = await page.$('[data-pq-writing] [contenteditable="true"]');
          if (!ed) { push(`${v.key} · ③ 픽스처`, false, '답장 에디터 없음 — 미측정'); }
          else {
            await ed.focus();
            const cdp = await page.target().createCDPSession();
            const H = v.vp.height;
            await cdp.send('Emulation.setDeviceMetricsOverride', { width: v.vp.width, height: H - 336, mobile: true, deviceScaleFactor: 2 });
            await sleep(900);
            const m = () => page.evaluate(() => {
              const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); if (r.height < 1) return false; const cs = getComputedStyle(el); return cs.visibility !== 'hidden' && cs.display !== 'none'; };
              const hb = Array.from(document.querySelectorAll('[data-pq-mobile-header] button')).find((x) => vis(x));
              const meta = document.querySelector('[data-testid="detail-meta-bar"]');
              const send = Array.from(document.querySelectorAll('[data-pq-writing] button')).find((x) => /보내기|Send/.test(x.innerText));
              let bar = send; while (bar && getComputedStyle(bar).position !== 'sticky' && bar.parentElement && !bar.parentElement.hasAttribute('data-pq-writing')) bar = bar.parentElement;
              const foot = document.querySelector('[data-pq-writing]');
              const msgs = foot && foot.previousElementSibling;
              return {
                kb: document.body.getAttribute('data-keyboard-up'),
                header: !!hb, meta: vis(meta),
                actions: bar ? getComputedStyle(bar).position : 'none',
                msgsH: msgs ? Math.round(msgs.getBoundingClientRect().height) : -1,
                vvh: Math.round(visualViewport.height),
              };
            });
            const up = await m();
            push(`${v.key} · ③ 키보드 up: 헤더 접힘 · 메타 숨김 · 버튼 줄 붙박이 해제`,
              up.kb === '1' && !up.header && !up.meta && up.actions !== 'sticky', JSON.stringify(up));
            push(`${v.key} · ③ 키보드 up: 원문이 보인다(≥ 80px)`, up.msgsH >= 80, `원문 영역 ${up.msgsH}px / 보이는 높이 ${up.vvh}`);
            await cdp.send('Emulation.setDeviceMetricsOverride', { width: v.vp.width, height: H, mobile: true, deviceScaleFactor: 2 });
            await sleep(900);
            const down = await m();
            // ★ 폰(≤640)은 버튼 줄을 고정하지 않는다 — Irene 2026-10-22 «모바일에서는 모든 고정푸터 다 고정 안해야»
            //   (MailPage.styles ComposerActions @media 640 static). 그 폭은 «복귀» 가 static 이 맞다(10-24~11-04 낡은 기대로 빨강).
            const wantDown = v.vp.width <= 640 ? 'static' : 'sticky';
            push(`${v.key} · ③ 음성 대조: 키보드 내리면 헤더·메타 복귀 · 버튼 줄 ${wantDown}`,
              down.kb !== '1' && down.header && down.meta && down.actions === wantDown, JSON.stringify(down));
            await cdp.detach().catch(() => {});
            // 답장창 닫기 — 남기면 초안이 다음 실행에 섞인다
            await page.evaluate(() => { const c = Array.from(document.querySelectorAll('[data-pq-writing] button')).find((x) => /^(취소|Cancel)$/.test(x.innerText.trim())); c && c.click(); });
            await sleep(600);
          }
        }
      }

      // ── ④ Q file 선택 모드 — 고르기 전에도 [전체 선택] ──
      await b.goto(page, '/files');
      await b.dismissBlockers(page);
      // 파일이 그려진 뒤에 고른다 — 뼈대(로딩) 상태에서 눌러 «0개 선택됨» 으로 빨갰다(2026-12-22). 끝내 없으면 종전대로 실패
      await page.waitForSelector('[data-testid="file-card"], [data-testid^="docs-file-move-"]', { timeout: 15000 }).catch(() => null);
      await sleep(1200);
      const entered = await page.evaluate(() => {
        const x = Array.from(document.querySelectorAll('button')).find((e) => /^(선택|Select)$/.test(e.innerText.trim()));
        if (!x) return false; x.click(); return true;
      });
      await sleep(700);
      const sa = await page.evaluate(() => {
        const bar = document.querySelector('[data-testid="files-bulk-bar"]');
        const btn = document.querySelector('[data-testid="files-bulk-select-all"]');
        if (!bar || !btn) return { bar: !!bar, btn: !!btn };
        const r = btn.getBoundingClientRect();
        const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { bar: true, btn: true, painted: !!h && (h === btn || btn.contains(h)), text: bar.innerText.split('\n')[0] };
      });
      push(`${v.key} · ④ 선택 모드에서 고르기 전에도 [전체 선택] 이 보인다`, entered && sa.painted, JSON.stringify({ entered, ...sa }));
      if (sa.painted) {
        await page.click('[data-testid="files-bulk-select-all"]'); await sleep(500);
        const txt = await page.evaluate(() => document.querySelector('[data-testid="files-bulk-bar"]').innerText.split('\n')[0]);
        const n = Number((txt.match(/(\d+)/) || [])[1] || 0);
        push(`${v.key} · ④ [전체 선택] 을 누르면 골라진다`, n > 0, txt);
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
  return results;
}

module.exports = { name: '폰·태블릿 우측패널 뒤로 · 메뉴 층 · 메일 쓰기 모드 · 폴더 전체 선택 (#437·#441·#436·#427)', run };
