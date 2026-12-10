// canary-mail-row-layout — Q mail 목록 한 행의 «표시 + 버튼» 줄 배치를 3폭(390·768·1440)으로 잰다 (2026-12-10)
//
//   Irene: *"이메일 리스트에 버튼이 많이 생기면서 태그가 좌측으로 밀리고 그러네. … 테스트 검증에 반응형과
//           UI/UX 형태에 대해 제대로 있는 거 맞아?"*
//   → 없었다. maillabel 은 **말**(상태 vs 행위 문구)과 폰 가시 단서만 쟀고, 행 안 **배치**(표시가 찌그러지거나
//     버튼에 밀려 넘치는지)는 아무도 안 쟀다. 그래서 «업무로» 버튼이 늘었을 때(12-08) 조용히 깨졌다.
//
//   계약(MailThreadRow.styles.ts):
//     ① 줄 안의 표시·버튼은 행 밖으로 나가지 않는다(가로 넘침 0)
//     ② 표시는 잘리거나 두 줄로 찢어지지 않는다(scrollWidth ≤ clientWidth, 높이 ≤ 26)
//     ③ 표시 묶음은 버튼보다 아래에 오지 않는다(밀리면 표시는 윗줄, 버튼은 아랫줄)
//     ④ 버튼 묶음은 늘 오른쪽 끝에 붙는다
//     ⑤ 둘이 한 줄에 들어갈 폭이면 한 줄이다(괜히 두 줄로 내리지 않는다)
//
//   ★ 픽스처를 직접 만든다(maillabel 과 같은 까닭 — 첫 화면에 «규칙 + ⚠ 자동업무 + 버튼 4개» 행이 있다는 보장이 없다).
//     확인 권장 맨 위 1건 · 답변 필요 맨 위 1건에 규칙·사유를 잠시 붙였다가 끝나면 되돌린다.
//   ★ 양성 대조군: 줄의 flex-wrap 을 nowrap 으로 심으면(= 고치기 전처럼 한 줄에 우겨 넣으면) 폰에서 빨강이어야 한다.
//   ★ 커버리지를 출력한다 — 잰 행 0개인 통과는 통과가 아니다.
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const b = require('./lib/browser');

const FIX_BIZ = Number(process.env.E2E_MAIL_BIZ || 5);
const WIDTHS = [
  { w: 390, h: 844, mobile: true },
  { w: 768, h: 1024, mobile: false },
  { w: 1440, h: 900, mobile: false },
];
const FOLDERS = ['uncertain', 'reply_needed', 'all'];

// 한 화면의 모든 행 줄을 잰다 — 브라우저 안에서 돈다.
function measureRows() {
  const out = { rows: 0, withBoth: 0, wrapped: 0, oneLine: 0, viol: [] };
  const metas = document.querySelectorAll('[data-testid="mail-thread-row"] [data-testid="mail-row-meta"]');
  metas.forEach((meta) => {
    const row = meta.closest('[data-testid="mail-thread-row"]');
    const id = row.getAttribute('data-thread-id');
    const rr = row.getBoundingClientRect();
    if (rr.width === 0 || rr.height === 0) return;        // 안 보이는 행(다른 패널)은 세지 않는다
    out.rows += 1;
    const mr = meta.getBoundingClientRect();
    const tags = meta.querySelector('[data-testid="mail-row-tags"]');
    const acts = meta.querySelector('[data-testid="mail-row-actions"]');
    const bad = (k, m) => out.viol.push(`#${id} ${k}: ${m}`);
    // ① 넘침
    meta.querySelectorAll('[data-testid="mail-row-tags"] > *, [data-testid="mail-row-actions"] > *').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.right > rr.right + 1 || r.left < rr.left - 1) bad('넘침', `"${el.textContent.trim()}" ${Math.round(r.left)}~${Math.round(r.right)} / 행 ${Math.round(rr.left)}~${Math.round(rr.right)}`);
    });
    // ② 표시가 잘리거나 찢어짐
    if (tags) {
      Array.from(tags.children).forEach((el) => {
        const r = el.getBoundingClientRect();
        if (el.scrollWidth > el.clientWidth + 1) bad('표시 잘림', `"${el.textContent.trim()}" ${el.clientWidth}/${el.scrollWidth}px`);
        if (r.height > 26) bad('표시 두 줄', `"${el.textContent.trim()}" 높이 ${Math.round(r.height)}`);
      });
    }
    if (acts) {
      Array.from(acts.children).forEach((el) => {
        if (el.scrollWidth > el.clientWidth + 1) bad('버튼 잘림', `"${el.textContent.trim()}" ${el.clientWidth}/${el.scrollWidth}px`);
      });
      const ar = acts.getBoundingClientRect();
      // ④ 버튼 묶음 오른쪽 끝
      if (Math.abs(ar.right - mr.right) > 2) bad('버튼 오른쪽 아님', `묶음 끝 ${Math.round(ar.right)} / 줄 끝 ${Math.round(mr.right)}`);
    }
    if (tags && acts) {
      out.withBoth += 1;
      const tr = tags.getBoundingClientRect();
      const ar = acts.getBoundingClientRect();
      // ③ 표시가 버튼보다 아래
      //   같은 줄이면 세로 가운데 맞춤이라 top 이 2~3px 다르다(표시 20px · 버튼 24px) — «아랫줄» 만 위반이다.
      if (tr.top >= ar.bottom - 1) bad('표시가 버튼 아래', `표시 top ${Math.round(tr.top)} / 버튼 ${Math.round(ar.top)}~${Math.round(ar.bottom)}`);
      const sameLine = Math.abs(tr.top - ar.top) <= 4 || (tr.top < ar.bottom && ar.top < tr.bottom);
      if (sameLine) out.oneLine += 1; else out.wrapped += 1;
      // ⑤ 들어갈 폭인데 두 줄 — 표시 묶음의 «자기 폭»(자식 합)으로 판정
      const kids = Array.from(tags.children);
      const tagsNeed = kids.reduce((s, el) => s + el.getBoundingClientRect().width, 0) + Math.max(0, kids.length - 1) * 4;
      if (!sameLine && tagsNeed + 8 + ar.width <= mr.width - 2) bad('괜히 두 줄', `표시 ${Math.round(tagsNeed)} + 버튼 ${Math.round(ar.width)} ≤ 줄 ${Math.round(mr.width)}`);
    }
  });
  return out;
}

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [msg] });

  // ── 픽스처 ──
  const saved = [];
  try {
    const [[rule]] = await sequelize.query('SELECT rule_id FROM email_threads WHERE business_id=? AND rule_id IS NOT NULL LIMIT 1', { replacements: [FIX_BIZ] });
    const ruleId = rule ? rule.rule_id : null;
    const pick = async (where) => {
      const [[t]] = await sequelize.query(`SELECT id, status, uncertain_reason, rule_id FROM email_threads WHERE business_id=? AND ${where} ORDER BY last_message_at DESC LIMIT 1`, { replacements: [FIX_BIZ] });
      return t;
    };
    const a = await pick("status='uncertain' AND reply_needed=0");           // 확인 권장: ⚠ 자동업무 + 규칙 + 버튼 4개
    const c = await pick("reply_needed=1 AND status IN ('open','uncertain')"); // 답변 필요: ⚠ 자동업무 + 규칙 + 버튼 2개
    for (const t of [a, c].filter(Boolean)) {
      saved.push(t);
      await sequelize.query("UPDATE email_threads SET status='uncertain', uncertain_reason='automated_relevant', rule_id=? WHERE id=?", { replacements: [ruleId, t.id] });
    }
    push('픽스처 준비', !!a && !!c && !!ruleId, `확인 권장 #${a && a.id} · 답변 필요 #${c && c.id} · 규칙 ${ruleId}`);
  } catch (e) { push('픽스처 준비', false, String((e && e.message) || e)); }

  try {
    for (const vp of WIDTHS) {
      const { browser, page } = await b.launch({ mobile: vp.mobile });
      try {
        await page.setViewport({ width: vp.w, height: vp.h, isMobile: vp.mobile, hasTouch: vp.mobile });
        await b.login(page);
        let wrappedSeen = 0, oneLineSeen = 0;
        for (const folder of FOLDERS) {
          await b.goto(page, `/mail?folder=${folder}`);
          await b.sleep(4500);
          const m = await page.evaluate(measureRows);
          if (process.env.E2E_SHOT_DIR) await page.screenshot({ path: `${process.env.E2E_SHOT_DIR}/mailrow-${vp.w}-${folder}.png` }).catch(() => null);
          wrappedSeen += m.wrapped; oneLineSeen += m.oneLine;
          push(`${vp.w}px ${folder} — 표시·버튼 배치(넘침·잘림·순서·오른쪽·한 줄)`,
            m.rows > 0 && m.withBoth > 0 && m.viol.length === 0,
            `잰 행 ${m.rows} · 표시+버튼 ${m.withBoth} (한 줄 ${m.oneLine} · 두 줄 ${m.wrapped})` + (m.viol.length ? ` — ${m.viol.slice(0, 5).join(' | ')}` : ''));
        }
        if (vp.w === 390) {
          push('390px — 버튼이 많은 행은 버튼만 아랫줄로 내려간다(커버리지)', wrappedSeen > 0, `두 줄 행 ${wrappedSeen}`);
          // 양성 대조군 — 고치기 전처럼 한 줄에 우겨 넣으면 빨강이어야 한다
          await b.goto(page, '/mail?folder=uncertain');
          await b.sleep(4500);
          await page.addStyleTag({ content: '[data-testid="mail-row-meta"]{flex-wrap:nowrap!important}' });
          await b.sleep(300);
          const ctl = await page.evaluate(measureRows);
          push('양성 대조군 — nowrap 을 심으면 판정이 빨강으로 뒤집힌다', ctl.viol.length > 0,
            `위반 ${ctl.viol.length} — ${ctl.viol.slice(0, 2).join(' | ')}`);
        }
        if (vp.w === 1440) push('1440px — 넓은 폭에서는 한 줄 행이 있다(커버리지)', oneLineSeen > 0, `한 줄 행 ${oneLineSeen}`);
      } finally {
        await browser.close().catch(() => null);
      }
    }
  } finally {
    for (const t of saved) {
      await sequelize.query('UPDATE email_threads SET status=?, uncertain_reason=?, rule_id=? WHERE id=?',
        { replacements: [t.status, t.uncertain_reason, t.rule_id, t.id] }).catch(() => null);
    }
  }
  return results;
}

module.exports = { name: '메일 목록 행 표시·버튼 배치(3폭)', run };
