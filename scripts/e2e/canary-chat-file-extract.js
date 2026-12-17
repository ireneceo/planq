require('./lib/mem-slot');
// 대화 내보내기 파일 «업무 찾기» 칸 (2026-12-17 · docs/messenger-integration/STEP2_INBOUND_FOUNDATION_DESIGN.md §12)
//   폭 3개(1440·820·390): 파일 상세(/files?file=N)에 칸이 보이는가(elementFromPoint) · [업무 찾기] → 창(aria-modal)이 화면 안 ·
//   «내 이름» 고르기에 참여자 · 기간 칸 2개 · [찾기] 단추가 보이는가. LLM 은 부르지 않는다(누르지 않음).
//   대조군: 대화 아닌 .txt 파일엔 칸이 없어야 한다.
//   시험 데이터: ws6 에 [확인용] 대화 파일 1개·메모 파일 1개를 올린다(7일 뒤 정리 대상). ★ 검사한 수를 같이 출력한다.
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const { launch, login, goto, sleep, BASE } = require('./lib/browser');

const CREDS = { email: 'owner@test.planq.kr', password: 'Test1234!' };
const WIDTHS = [
  { name: '데스크탑 1440', mobile: false, w: 1440, h: 900 },
  { name: '태블릿 820', mobile: false, w: 820, h: 1180 },
  { name: '폰 390', mobile: true, w: 390, h: 844 },
];
const KAKAO = `[확인용] 브랜드 리뉴얼 님과 카카오톡 대화
저장한 날짜 : 2026-12-17 10:00

--------------- 2026년 12월 15일 월요일 ---------------
[최고객] [오후 2:01] 안녕하세요 리뉴얼 건으로 연락드려요
[최고객] [오후 2:02] 다음 주 금요일까지 브랜드 소개서 PDF 10페이지로 만들어 주세요
[김오너] [오후 2:05] 네 알겠습니다. 소개서 만들어서 보내드릴게요
[최고객] [오후 2:06] 그리고 홈페이지 메인 배너 이미지 3종도 이번 주 안에 부탁드립니다
`;

async function upload(tok, name, text) {
  const fd = new FormData();
  fd.append('file', new Blob([text], { type: 'text/plain' }), name);
  const r = await fetch(`${BASE}/api/files/6`, { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'X-Workspace-Id': '6' }, body: fd });
  const j = await r.json();
  if (!j.success) throw new Error('upload ' + r.status);
  return j.data.id || j.data.file?.id;
}

async function run() {
  const fails = [];
  let checked = 0;
  const check = (cond, label) => { checked += 1; if (!cond) fails.push(label); console.log(`  ${cond ? '✓' : '✗'} ${label}`); };
  const lr = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(CREDS) });
  const tok = (await lr.json()).data.token;
  const stamp = new Date().toISOString().slice(0, 10);
  const chatId = await upload(tok, `[확인용] KakaoTalk_브랜드리뉴얼_${stamp}.txt`, KAKAO);
  const memoId = await upload(tok, `[확인용] 메모_${stamp}.txt`, '그냥 메모\n대화가 아님\n세 번째 줄');
  console.log(`파일: 대화 ${chatId} · 메모 ${memoId}`);
  for (const vp of WIDTHS) {
    console.log(`[${vp.name}]`);
    const { browser, page } = await launch({ mobile: vp.mobile });
    try {
      await page.setViewport({ width: vp.w, height: vp.h, isMobile: vp.mobile, hasTouch: vp.mobile });
      await login(page, CREDS);
      await goto(page, `/files?file=${chatId}`);
      const card = await page.waitForSelector('[data-testid="chat-file-extract"]', { timeout: 15000 }).catch(() => null);
      check(!!card, '대화 파일 상세에 «업무 찾기» 칸');
      if (card) {
        await page.evaluate(() => document.querySelector('[data-testid="chat-file-extract-open"]').scrollIntoView({ block: 'center' }));
        await sleep(300);
        const seen = await page.evaluate(() => {
          const b = document.querySelector('[data-testid="chat-file-extract-open"]');
          const r = b.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { hit: !!hit && (hit === b || b.contains(hit)), w: Math.round(r.width), h: Math.round(r.height), text: document.querySelector('[data-testid="chat-file-extract"]').innerText };
        });
        check(seen.hit && seen.h >= 32, `[업무 찾기] 단추가 보이고 눌림 (${seen.w}×${seen.h})`);
        check(/메시지 4개/.test(seen.text), '칸에 «메시지 4개» 요약');
        await page.screenshot({ path: `${process.env.SHOT_DIR || '/tmp'}/chatx-card-${vp.w}.png` });
        await page.click('[data-testid="chat-file-extract-open"]');
        await sleep(500);
        const dlg = await page.evaluate(() => {
          const run = document.querySelector('[data-testid="chat-file-extract-run"]');
          const m = run ? run.closest('[aria-modal="true"]') : null;   // 미리보기 패널도 aria-modal — 찾기 단추가 든 창
          if (!m) return null;
          const rr = run ? run.getBoundingClientRect() : null;
          const hit = rr ? document.elementFromPoint(rr.left + rr.width / 2, rr.top + rr.height / 2) : null;
          return {
            dates: m.querySelectorAll('input[type=date]').length,
            dateVals: [...m.querySelectorAll('input[type=date]')].map((i) => i.value),
            runVisible: !!hit && (hit === run || run.contains(hit)),
            overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
          };
        });
        check(!!dlg, '창이 열림(aria-modal)');
        if (dlg) {
          await page.click('[data-testid="chat-file-extract-me"]');
          await sleep(400);
          const opts = await page.evaluate(() => [...document.querySelectorAll('[class*="-option"], [id*="-option-"]')].map((o) => o.textContent.trim()));
          check(opts.includes('김오너') && opts.includes('최고객'), `«내 이름» 고르기에 참여자 (${opts.join(',')})`);
          await page.keyboard.press('Escape');
          check(dlg.dates === 2 && dlg.dateVals.every((v) => /^\d{4}-\d{2}-\d{2}$/.test(v)), `기간 칸 2개 채워짐 (${dlg.dateVals.join(' ~ ')})`);
          check(dlg.runVisible, '[찾기] 단추가 화면 안에 보임');
          check(!dlg.overflowX, '가로 넘침 없음');
        }
        await page.screenshot({ path: `${process.env.SHOT_DIR || '/tmp'}/chatx-dialog-${vp.w}.png` });
      }
      // 대조군 — 대화 아닌 파일
      await goto(page, `/files?file=${memoId}`);
      await sleep(2500);
      const none = await page.evaluate(() => !document.querySelector('[data-testid="chat-file-extract"]') && !!document.querySelector('[data-testid="file-usage-panel"]'));
      check(none, '대조군: 대화 아닌 파일엔 칸 없음(연결된 곳 칸은 있음)');
    } finally { await browser.close(); }
  }
  console.log(`\n검사 ${checked}개 · 실패 ${fails.length}`);
  fails.forEach((f) => console.log('  - ' + f));
  // 러너 계약 — [{ name, fail, details }]. 0개 검사는 실패로 센다(거짓 통과 차단).
  return [{ name: `대화 파일 업무 찾기 3폭 (검사 ${checked}개)`, fail: fails.length + (checked === 0 ? 1 : 0), details: fails }];
}

module.exports = { name: '대화 파일 «업무 찾기» 칸·창 3폭 · 대화 아닌 파일 대조군', run };

if (require.main === module) {
  run().then((r) => process.exit(r[0].fail ? 1 : 0)).catch((e) => { console.error(e); process.exit(1); });
}
