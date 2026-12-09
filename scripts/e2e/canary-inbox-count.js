// canary-inbox-count — 확인 필요 / Q Task 배지가 **같은 것을 세는가** (2026-09-07)
//
//   Irene: "나한테 업무요청 온게 이렇게 3가지인데 확인필요에 2개만 나와.
//           그리고 Q task 에 옆에 숫자알림 안떠. 3개 떠야지.
//           확인필요는 다른 메뉴들 알림합친 숫자가 되는 거잖아. 아니야?"
//
//   원인은 두 개였다 — ①`collectTasks` 에 '보낸 업무요청(내 요청이 컨펌 단계)' 수집기가 **아예 없었고**
//   ②`/tasks` NavItem 에 배지 코드가 없었다. 여기서는 서버가 만드는 숫자를 실호출로 잰다.
//
//   ★ 양성 대조군 — 시드를 넣으면 오르고, 지우면 돌아와야 한다. 안 뒤집히면 이 검사는 무효다.
//   ★ 중복 금지 — 내가 pending 컨펌자인 업무는 '확인 요청 받음' 으로 이미 세므로 두 번 세면 안 된다.
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');

const API = process.env.E2E_API || 'http://localhost:3003';
const EMAIL = process.env.E2E_EMAIL || 'health-check@planq.kr';
const PASSWORD = process.env.E2E_PASSWORD || 'HealthCheck2026!';
const BIZ = 5;
const ME = 5;              // health-check — business 5 의 owner
const ASSIGNEE = 1000287;  // 다른 멤버 (담당자 역)

async function login() {
  const r = await fetch(`${API}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const j = await r.json();
  if (!j?.data?.accessToken && !j?.data?.token) throw new Error('login failed: ' + JSON.stringify(j).slice(0, 200));
  return j.data.accessToken || j.data.token;
}

async function todo(token) {
  const r = await fetch(`${API}/api/dashboard/todo?business_id=${BIZ}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const j = await r.json();
  if (!j?.data) throw new Error('todo failed: ' + JSON.stringify(j).slice(0, 200));
  return j.data;
}

// ★ 만든 것은 **만든 즉시** 목록에 넣는다. 뒤 INSERT 가 실패해 예외가 나면 반환값이 없어
//   호출자의 변수가 null 로 남고 정리에서 빠진다 — 실제로 한 번 겪었다(2026-09-07,
//   task_reviewers.added_by_user_id 누락). 그 잔재가 다음 스위트의 숫자를 흔든다.
const created = [];

async function seedTask(title, { reviewerIsMe }) {
  const [id] = await sequelize.query(
    `INSERT INTO tasks (business_id, title, created_by, request_by_user_id, assignee_id, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'reviewing', NOW(), NOW())`,
    { replacements: [BIZ, title, ME, ME, ASSIGNEE] });
  created.push(id);
  if (reviewerIsMe) {
    await sequelize.query(
      `INSERT INTO task_reviewers (task_id, user_id, state, added_by_user_id, created_at, updated_at)
       VALUES (?, ?, 'pending', ?, NOW(), NOW())`,
      { replacements: [id, ME, ME] });
  }
  return id;
}

async function dropTask(id) {
  if (!id) return;
  await sequelize.query('DELETE FROM task_reviewers WHERE task_id = ?', { replacements: [id] });
  await sequelize.query('DELETE FROM tasks WHERE id = ?', { replacements: [id] });
  const i = created.indexOf(id);
  if (i >= 0) created.splice(i, 1);
}

async function dropAll() {
  for (const id of [...created]) {
    try { await dropTask(id); } catch { /* 정리 실패는 다음 것을 막지 않는다 */ }
  }
}

// 화면 확인용 — 브라우저는 필요한 순간에만 띄우고 반드시 닫는다.
//   ★ **데스크탑 폭으로 재야 한다.** 기본 뷰포트(800×600)는 태블릿 이하라 좌측 메뉴가
//     화면 밖(x=-36)으로 밀려 있어 배지가 "안 보임" 으로 나온다 — 기능이 아니라 모드 문제다.
//     2026-09-07 실측으로 겪었다(rect.x=-36, elementFromPoint=null).
async function withBrowser(fn) {
  const b = require('./lib/browser');
  const { browser, page } = await b.launch();
  try {
    await page.setViewport({ width: 1440, height: 900 });
    await b.login(page);
    await b.goto(page, '/tasks');
    await b.sleep(4000);
    return await fn(page);
  } finally { try { await browser.close(); } catch { /* noop */ } }
}

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [msg] });
  let sentId = null, dupId = null;
  try {
    const token = await login();

    // ── 기준선
    const base = await todo(token);
    push('taskCount 필드가 응답에 있다',
      typeof base.taskCount === 'number',
      `taskCount=${JSON.stringify(base.taskCount)} — 없으면 Q Task 배지는 영원히 0 이다`);
    push('taskCount ≤ total (부분집합 계약)',
      (base.taskCount || 0) <= base.total,
      `task ${base.taskCount} / total ${base.total} — 확인필요는 메뉴 배지들의 합이므로 부분집합이어야`);

    // ★ **숫자는 목록 상한에 잘리지 않는다** (2026-09-07 실측 사고).
    //   collectMails 가 목록을 30건에서 끊는데 total 이 그 배열 길이라 숫자까지 잘렸다 —
    //   확인 필요 35 인데 답장 필요 메일만 46 건이었다. "3건인데 2건" 과 같은 계열이다.
    push('메일 배지가 total 을 넘지 않는다 (숫자가 안 잘린다)',
      (base.mailReplyCount || 0) <= base.total,
      `mail ${base.mailReplyCount} ≤ total ${base.total} — 넘으면 total 이 목록 상한에 잘린 것이다`);
    push('bill 배지도 total 안에 있다',
      (base.billCount || 0) <= base.total,
      `bill ${base.billCount} ≤ total ${base.total}`);
    // Q sale (2026-09-11) — 메뉴 배지는 total 의 **부분집합**이다. 예외는 Q mail 하나뿐이고,
    //   sale 은 "나에게 귀속된 것만" 세므로 예외가 필요 없다(docs/Q_SALE_DESIGN.md §16 U1).
    push('saleCount 필드가 응답에 있다',
      typeof base.saleCount === 'number',
      `saleCount=${JSON.stringify(base.saleCount)} — 없으면 Q sale 배지는 영원히 0 이다`);
    push('sale 배지도 total 안에 있다 (부분집합 계약)',
      (base.saleCount || 0) <= base.total,
      `sale ${base.saleCount} ≤ total ${base.total}`);
    push('sale 항목 수 = saleCount (목록과 배지가 같은 것을 센다)',
      (base.items || []).filter((it) => it.type === 'sale').length <= (base.saleCount || 0),
      `items(sale) ${(base.items || []).filter((it) => it.type === 'sale').length} ≤ saleCount ${base.saleCount}`
        + ' — 목록은 상한에 잘려도 배지는 안 잘린다');
    // ── 합 계약 (2026-09-15 신설) ───────────────────────────────────────────
    //   ★ 지금까지는 배지 **하나하나가** total 이하인지만 봤다. 그래서 "각각은 total 보다 작은데
    //     합치면 total 보다 큰" 상태를 못 잡는다 — 사용자가 보는 것은 바로 그 **합**이다.
    //     (2026-09-15 신고: 좌측 배지 합 12 vs 확인필요 10. 실제로는 Q Talk 안읽음 2 가 섞여
    //      보인 것이었고 업무 배지 합은 10 으로 정확했다. 그때 이 검사가 있었으면 즉시 갈렸다.)
    //   메뉴 배지 = task + bill + sale + mail + talk.
    //   ★ 2026-09-15 — 채팅(안 읽은 **대화방**)이 확인필요 안으로 들어왔다(Irene 지시).
    //     이제 예외가 하나도 없다: 좌측 메뉴 배지의 합 == 확인필요. 여기서 talk 를 빼면
    //     합이 total 보다 작아 검사가 헐거워진다(배지가 total 밖의 것을 세도 안 걸린다).
    const workBadgeSum = (base.taskCount || 0) + (base.billCount || 0)
      + (base.saleCount || 0) + (base.mailReplyCount || 0) + (base.talkCount || 0);
    push('메뉴 배지들의 합 ≤ total (합 부분집합 계약)',
      workBadgeSum <= base.total,
      `task ${base.taskCount} + bill ${base.billCount} + sale ${base.saleCount} + mail ${base.mailReplyCount} + talk ${base.talkCount}`
        + ` = ${workBadgeSum} ≤ total ${base.total} — 넘으면 어떤 배지가 total 밖의 것을 세고 있다`);
    push('talkCount 필드가 응답에 있다 (안 읽은 대화방 수)',
      typeof base.talkCount === 'number',
      `talkCount=${JSON.stringify(base.talkCount)} — 없으면 Q Talk 배지가 영원히 0 이고 채팅 탭도 빈다`);

    //   ★ **종류별로** 정확히 같아야 한다 — 단, 그 종류가 목록 상한(DISPLAY_CAP 30)에 닿지 않았을 때만.
    //     닿은 종류는 목록으로 배지를 판정할 수 없으니 **그 종류만** 미측정으로 적고 넘어간다.
    //     (통째로 미측정 처리하면 메일 많은 계정에서 이 검사가 영영 빨간불이라 아무도 안 본다.
    //      반대로 ≤ 만 보면 배지가 0 이어도 통과한다 — "영원히 0" 회귀를 못 잡는다.)
    const DISPLAY_CAP = 30;
    const BILL_TYPES = ['invoice', 'invoice_draft', 'tax_invoice', 'payment_notify'];
    const cnt = (pred) => (base.items || []).filter(pred).length;
    const AXES = [
      // 2-C — taskCount 에는 «내가 정리할 업무 후보» 가 더해진다(목록 items 에는 후보가 없다) → 업무 줄과 비교할 때는 뺀다
      { key: 'task', badge: (base.taskCount || 0) - (base.candidateCount || 0), listed: cnt((it) => it.type === 'task') },
      { key: 'sale', badge: base.saleCount || 0, listed: cnt((it) => it.type === 'sale') },
      { key: 'mail', badge: base.mailReplyCount || 0, listed: cnt((it) => it.type === 'email') },
      // 채팅 — 배지도 목록도 **방 단위**다. 메시지 수를 세면 여기서 갈라진다.
      //   ★ 2026-12-09 — «내가 담당인 응대 중 문의»(chat_open_inquiry, 읽었어도 남음)는 확인필요 목록에만 있고 Q talk 배지에는 없다
      //     (docs/QTALK_CARE_DESIGN.md «사이드바 Q talk 배지 그대로»). 섞이면 방을 다 읽어도 Q talk 옆에 1 이 남는다.
      { key: 'talk', badge: base.talkCount || 0, listed: cnt((it) => it.type === 'chat' && it.verb === 'chat_unread') },
      // bill 은 4종이 각각 상한을 따로 먹는다 — 하나라도 닿으면 이 축은 판정 불가
      { key: 'bill', badge: base.billCount || 0, listed: cnt((it) => BILL_TYPES.includes(it.type)),
        capped: BILL_TYPES.some((t) => cnt((it) => it.type === t) >= DISPLAY_CAP) },
    ];
    const judged = [], skipped = [], bad = [];
    for (const a of AXES) {
      const capped = a.capped !== undefined ? a.capped : a.listed >= DISPLAY_CAP;
      if (capped) { skipped.push(`${a.key}(목록 ${a.listed} — 상한)`); continue; }
      judged.push(`${a.key} ${a.listed}=${a.badge}`);
      if (a.listed !== a.badge) bad.push(`${a.key} 목록 ${a.listed} ≠ 배지 ${a.badge}`);
    }
    push('배지 = 목록의 그 종류 개수 (배지와 목록이 한 공식)',
      bad.length === 0 && judged.length > 0,
      (bad.length ? bad.join(' · ') + ' — 배지를 별도 쿼리로 다시 세면 이렇게 갈라진다'
        : (judged.length ? '일치: ' + judged.join(' · ') : '판정한 축이 하나도 없다 — 이 계정으로는 무효'))
        + (skipped.length ? ` · 미측정(상한): ${skipped.join(' · ')}` : ''));

    push('가려진 건수를 정확히 알려준다',
      typeof base.shown === 'number' && typeof base.hidden === 'number'
        && base.shown + base.hidden === (base.actionCount ?? base.total)
        && base.shown === (base.items || []).length,
      `shown ${base.shown} + hidden ${base.hidden} = 당장 할 일 ${base.actionCount} · items ${(base.items || []).length}`
        + ' — 화면이 "외 N건" 을 말할 근거다');
    const baseTask = base.taskCount || 0;
    const baseTotal = base.total;

    // ── 양성 대조군 ①: 보낸 업무요청(내 요청 · 컨펌 진행 중)
    sentId = await seedTask('inbox-count 카나리 — 보낸 업무요청', { reviewerIsMe: false });
    const afterSent = await todo(token);
    const sentItem = (afterSent.items || []).find((it) => it.id === `task-${sentId}-sent-review`);
    push('보낸 업무요청이 확인 필요에 잡힌다',
      !!sentItem,
      sentItem ? `verb=${sentItem.verb} · "${sentItem.subject}"` : '수집기가 이 버킷을 안 만든다 (신고 원인)');
    push('보낸 업무요청이 taskCount 를 올린다',
      (afterSent.taskCount || 0) === baseTask + 1,
      `${baseTask} → ${afterSent.taskCount} (기대 ${baseTask + 1})`);
    push('보낸 업무요청이 total 도 올린다',
      afterSent.total === baseTotal + 1,
      `${baseTotal} → ${afterSent.total} (기대 ${baseTotal + 1}) — 배지와 목록이 같은 것을 세야`);
    push('동사에 번역이 붙어 있다',
      sentItem && sentItem.verb === 'awaiting_confirm',
      `verb=${sentItem && sentItem.verb} — dashboard.json todo.verb 에 ko/en 둘 다 필요`);

    // ── 중복 금지: 내가 pending 컨펌자이면 '확인 요청 받음' 하나로만 센다
    dupId = await seedTask('inbox-count 카나리 — 내가 컨펌자', { reviewerIsMe: true });
    const afterDup = await todo(token);
    const asReview = (afterDup.items || []).filter((it) => it.id === `task-${dupId}-review`).length;
    const asSent = (afterDup.items || []).filter((it) => it.id === `task-${dupId}-sent-review`).length;
    push('한 업무 = 한 버킷 (중복 계수 없음)',
      asReview === 1 && asSent === 0,
      `review=${asReview} sent=${asSent} — 내가 컨펌자면 '확인 요청 받음' 으로만 센다`);
    push('컨펌자 업무도 taskCount 를 1 만 올린다',
      (afterDup.taskCount || 0) === baseTask + 2,
      `${baseTask} → ${afterDup.taskCount} (기대 ${baseTask + 2})`);

    // ── 화면 — 서버 숫자가 맞아도 배지가 안 그려지면 사용자에겐 고쳐진 게 아니다
    //    (memory: 백엔드만 넣고 화면 안 붙이면 안 고친 것)
    const seen = await withBrowser(async (page) => page.evaluate(() => {
      const g = (id) => {
        const el = document.querySelector(`[data-testid="${id}"]`);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const cx = Math.round(r.left + r.width / 2), cy = Math.round(r.top + r.height / 2);
        const hit = document.elementFromPoint(cx, cy);
        return {
          text: (el.textContent || '').trim(),
          w: Math.round(r.width), h: Math.round(r.height),
          x: Math.round(r.left), y: Math.round(r.top),
          // 크기만 보면 속는다 — 실제로 그 좌표에서 잡히는지까지 본다
          visible: r.width > 0 && r.height > 0 && !!hit && (el === hit || el.contains(hit) || hit.contains(el)),
        };
      };
      return { task: g('nav-badge-task'), inbox: g('nav-badge-inbox') };
    }));
    push('Q Task 사이드바 배지가 화면에 뜬다',
      !!(seen.task && seen.task.visible && Number(seen.task.text) > 0),
      seen.task ? `"${seen.task.text}" ${seen.task.w}×${seen.task.h} @(${seen.task.x},${seen.task.y}) 보임=${seen.task.visible}` : '배지 요소 자체가 없다 (신고 원인)');
    push('확인 필요 배지가 Q Task 배지 이상이다',
      // ★ 배지는 100 이상이면 «99+» 로 그린다 — Number('99+') 는 NaN 이라 늘 거짓이었다(2026-12-01 밤 dev 확인필요 101). parseInt 로 «99 이상» 으로 읽는다.
      !!(seen.task && seen.inbox && parseInt(seen.inbox.text, 10) >= parseInt(seen.task.text, 10)),
      `확인필요 ${seen.inbox && seen.inbox.text} ≥ Q Task ${seen.task && seen.task.text} — 확인필요는 메뉴 배지들의 합이다`);

    // ── 2-C 업무 후보 축 (docs/ai-work-automation/PHASE2_2C_CANDIDATES_DESIGN.md R4·R14)
    //   배지(candidateCount) = 업무 후보 갈래 목록(GET /api/task-candidates?scope=mine) — 같은 서버 함수.
    //   total = 당장 할 일 + 후보 · 목록(items)에는 후보가 한 줄도 없다(N+30 섞임 재발 방지).
    //   양성: 나에게 추정 배정된 후보 1 → +1 / 음성: 다른 멤버에게 추정 배정된 후보 → 내 숫자 그대로 / 버리면 돌아온다.
    {
      const CONV = 273;   // biz 5 · 프로젝트·고객 없는 일반 방 — health-check(대표)·ASSIGNEE 둘 다 참여
      const candList = async () => {
        const r = await fetch(`${API}/api/task-candidates?business_id=${BIZ}&scope=mine`, { headers: { Authorization: `Bearer ${token}` } });
        return (await r.json()).data;
      };
      const seedCand = async (title, guessed) => {
        const [id] = await sequelize.query(
          `INSERT INTO task_candidates (conversation_id, title, guessed_assignee_user_id, status, extracted_at) VALUES (?, ?, ?, 'pending', NOW())`,
          { replacements: [CONV, title, guessed] });
        return id;
      };
      const t0 = await todo(token);
      const l0 = await candList();
      push('후보 배지 = 업무 후보 목록 (한 함수)',
        typeof t0.candidateCount === 'number' && t0.candidateCount === l0.mine_count && l0.items.length === l0.mine_count,
        `todo.candidateCount ${t0.candidateCount} · 목록 mine_count ${l0.mine_count} · 줄 ${l0.items.length}`);
      push('total = 당장 할 일 + 후보 · 목록엔 후보 없음',
        t0.total === (t0.actionCount || 0) + (t0.candidateCount || 0) && !(t0.items || []).some((it) => it.type === 'task_candidate'),
        `total ${t0.total} = action ${t0.actionCount} + cand ${t0.candidateCount} · items 후보 ${(t0.items || []).filter((it) => it.type === 'task_candidate').length}`);
      let mineId = null, otherId = null;
      try {
        mineId = await seedCand('[canary] 내 후보', ME);
        otherId = await seedCand('[canary] 남 후보', ASSIGNEE);
        const t1 = await todo(token);
        const l1 = await candList();
        push('나에게 추정 배정된 후보만 내 숫자에 +1 (남 후보는 그대로)',
          t1.candidateCount === t0.candidateCount + 1 && t1.total === t0.total + 1 && t1.taskCount === t0.taskCount + 1
            && l1.items.some((c) => c.id === mineId) && !l1.items.some((c) => c.id === otherId),
          `cand ${t0.candidateCount}→${t1.candidateCount} · total ${t0.total}→${t1.total} · task ${t0.taskCount}→${t1.taskCount} (기대 각 +1)`);
        const bad = await fetch(`${API}/api/task-candidates/${mineId}/reject`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'nope' }) });
        const ok = await fetch(`${API}/api/task-candidates/${mineId}/reject`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'other' }) });
        const again = await fetch(`${API}/api/task-candidates/${mineId}/reject`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ reason: 'other' }) });
        const t2 = await todo(token);
        push('버리면 숫자가 돌아온다 · 틀린 사유 400 · 두 번째 409',
          bad.status === 400 && ok.status === 200 && again.status === 409 && t2.candidateCount === t0.candidateCount && t2.total === t0.total,
          `사유 틀림 ${bad.status} · 버림 ${ok.status} · 다시 ${again.status} · cand ${t2.candidateCount} (기준 ${t0.candidateCount}) · total ${t2.total} (기준 ${t0.total})`);
      } finally {
        for (const id of [mineId, otherId]) if (id) await sequelize.query('DELETE FROM task_candidates WHERE id = ?', { replacements: [id] }).catch(() => {});
      }
    }

    // ── 음성 대조군: 지우면 기준선으로 돌아온다
    await dropTask(sentId); sentId = null;
    await dropTask(dupId); dupId = null;
    const back = await todo(token);
    push('시드를 지우면 기준선으로 돌아온다',
      (back.taskCount || 0) === baseTask && back.total === baseTotal,
      `task ${back.taskCount} (기준 ${baseTask}) · total ${back.total} (기준 ${baseTotal}) — 안 돌아오면 이 검사는 무효`);
  } catch (e) {
    push('카나리 실행', false, String(e && e.message || e));
  } finally {
    await dropAll();
  }
  return results;
}

module.exports = { run };
