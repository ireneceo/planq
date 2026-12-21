#!/usr/bin/env node
// canary-docs-duplicate.js — **복사 기능 전체** (문서·청구서·프로젝트) + Q docs 상단 정리 (2026-09-22)
//
// Irene: *"문서 복사기능이 없네? 그리고 + 버튼 아래로 템플릿을 넣어줘. Q docs가 제대로 안보여.
//         버튼이 많아서. 그리고 편집버튼 옆에 복사버튼 넣어줘. 아이콘만 있으면 될 것 같아."*
//
// 재는 것:
//   ① 상단 액션 버튼 수가 줄었다 — [템플릿] 이 + 드롭다운 안으로 들어갔다
//   ② + 를 누르면 «템플릿에서 시작» 이 보인다 (문이 사라지지 않았다)
//   ③ 상세 밴드2 에 **아이콘만** 복사 버튼이 편집 옆에 있다 (글자 없음 · 32px)
//   ④ 눌러 보면 복사본이 만들어지고 **그 문서가 열린다**
//   ⑤ 복사본에 서명·공유 링크는 따라가지 않는다 (음성 대조군)
//   ⑥ 청구서 — 상세 ⋯ 메뉴에 복사가 보이고, 눌러 만든 복사본은 번호가 새로 붙고 draft 다
//   ⑦ 프로젝트 — 카드 ⋮ 에 «복사» 가 있고, 눌러 만든 복사본에 업무·문서가 안 따라온다
//   ★ 글자는 전 메뉴가 «복사» 하나다(«복제» 가 남아 있으면 같은 기능이 둘로 읽힌다)
const b = require('./lib/browser');

const API = (process.env.E2E_BASE || 'https://dev.planq.kr') + '/api';
const results = [];
const P = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [msg], hasCanary: true });

async function api(path, opts = {}) {
  const r = await fetch(API + path, opts);
  let json = {};
  try { json = JSON.parse(await r.text()); } catch { /* 비 JSON */ }
  return { status: r.status, json };
}

const VISIBLE = `(el) => {
  if (!el) return { found: false };
  el.scrollIntoView({ block: 'center', inline: 'nearest' });
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const hit = (r.width > 0 && r.height > 0)
    ? document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)) : null;
  return { found: true, w: Math.round(r.width), h: Math.round(r.height),
    text: (el.innerText || '').trim(),
    painted: r.width > 1 && r.height > 1 && cs.visibility !== 'hidden' && cs.display !== 'none',
    mine: !!(hit && (hit === el || el.contains(hit) || hit.contains(el))) };
}`;

async function run() {
  let token = null, bizId = null, srcId = null, copyId = null;
  let srcInvId = null, copyInvId = null, srcPrjId = null, copyPrjId = null;
  try {
    const lj = await api('/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: b.CREDS.email, password: b.CREDS.password }),
    });
    token = lj.json?.data?.token || null;
    const H = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    bizId = (await api('/businesses', { headers: H })).json?.data?.[0]?.id || null;
    const meId = (await api('/auth/me', { headers: H })).json?.data?.id || null;
    const cr = await api('/posts', {
      method: 'POST', headers: H,
      body: JSON.stringify({
        business_id: bizId, title: '[카나리] 복사 원본',
        content_json: { type: 'doc', content: [
          { type: 'paragraph', content: [{ type: 'text', text: '복사되어야 하는 본문입니다.' }] },
          { type: 'signatureField', attrs: { slot: 1, party: 'us', label: null } },
        ] },
        kind: 'doc', status: 'published', visibility: 'public', category: 'contract',
      }),
    });
    srcId = cr.json?.data?.id || null;
    if (srcId && meId) {
      // 원본에 서명 요청 + 공유 토큰 — 복사본에 따라가면 안 된다(음성 대조군의 재료)
      await api(`/posts/${srcId}/signatures`, {
        method: 'POST', headers: H,
        body: JSON.stringify({ signers: [{ slot: 1, party: 'us', user_id: meId, email: '' }],
          kind: 'sign', expires_in_days: 3, send_chat: false }),
      });
      await api(`/posts/${srcId}/share`, { method: 'POST', headers: H, body: '{}' });
    }
  } catch { /* 아래 0건 처리 */ }

  if (!srcId) {
    P('픽스처 — 복사할 문서 (0건 = 판정 불가)', false, '문서를 못 만들어 한 항목도 재지 못했다');
    return { name: 'docsdup', results };
  }

  const { browser, page } = await b.launch({});
  try {
    page.on('dialog', (d) => d.accept().catch(() => {}));
    await b.login(page);

    // ── ①② 목록 상단 — 버튼이 줄고, 템플릿은 + 안으로 ──────────
    await b.goto(page, '/docs');
    await b.sleep(2500); await b.dismissBlockers(page).catch(() => {});
    const head = await page.evaluate(`(() => {
      const plus = document.querySelector('[data-testid="docs-new"]');
      // 헤더 줄 안의 «글자 있는» 버튼만 센다(+ 는 아이콘이라 제외되지 않게 따로 본다)
      const row = plus ? plus.closest('div') : null;
      const bar = row ? row.parentElement : null;
      const labels = bar ? [...bar.querySelectorAll('button')].map((x) => (x.innerText || '').trim()).filter(Boolean) : [];
      return { hasPlus: !!plus, labels, tplBtn: labels.some((x) => x === '템플릿' || x === 'Templates') };
    })()`);
    P('① 상단에 별도 [템플릿] 버튼이 없다 (+ 안으로 들어갔다)',
      head.hasPlus && !head.tplBtn,
      head.hasPlus ? `헤더 글자 버튼 ${JSON.stringify(head.labels)} · 별도 템플릿 버튼=${head.tplBtn}`
        : '🔴 + 버튼을 못 찾았다');

    await page.click('[data-testid="docs-new"]').catch(() => {});
    await b.sleep(700);
    const dd = await page.evaluate(`(() => {
      const item = document.querySelector('[data-testid="docs-new-template"]');
      const blank = document.querySelector('[data-testid="docs-new-blank"]');
      return { tpl: item ? (${VISIBLE})(item) : { found: false }, blank: !!blank };
    })()`);
    P('② + 를 누르면 «템플릿에서 시작» 이 보인다 (문이 사라지지 않았다)',
      dd.tpl.found && dd.tpl.painted && dd.blank,
      dd.tpl.found ? `"${dd.tpl.text.replace(/\\n/g, ' ')}" ${dd.tpl.w}×${dd.tpl.h} 그려짐`
        : '🔴 드롭다운에 템플릿 항목이 없다 — 템플릿으로 가는 문이 사라졌다');
    await page.keyboard.press('Escape').catch(() => {});

    // ── ③ 상세 — 편집 옆 **아이콘만** 복사 버튼 ─────────────────
    //   2026-12-21 머리 한 덩어리(DetailHead) — 머리 칸이 넓을 때만 다섯 버튼이 다 머리에 선다(fitHeadActions · 좁으면 복사는 ⋯ 맨 위 — phonebands 가 잰다).
    //   그래서 넓은 창(1920)에서 «편집 옆 아이콘» 을 잰다.
    await page.setViewport({ width: 1920, height: 1080 });
    await b.goto(page, `/docs?post=${srcId}`);
    await b.sleep(2500); await b.dismissBlockers(page).catch(() => {});
    const dup = await page.evaluate(`(() => {
      const el = document.querySelector('[data-testid="post-duplicate"]');
      // 이 픽스처는 서명 요청이 살아 있어 [편집] 이 숨는다(2026-10-22 — 잠긴 문서는 [고쳐서 다시 보내기] 로만 고친다).
      //   그때 같은 액션 줄의 기준은 [공유]다. 편집이 있으면 종전대로 편집 기준(복사는 그 오른쪽).
      const editEl = document.querySelector('[data-testid="post-edit"]');
      const edit = editEl || document.querySelector('[data-testid="post-share"]');
      const anchorIsEdit = !!editEl;
      if (!el) return { found: false };
      const v = (${VISIBLE})(el);
      const er = edit ? edit.getBoundingClientRect() : null;
      const r = el.getBoundingClientRect();
      return { found: true, v,
        label: (el.getAttribute('aria-label') || ''),
        hasText: (el.innerText || '').trim().length > 0,
        sameRowAsEdit: !!(er && Math.abs(er.top - r.top) < 6),
        rightOfEdit: !!(er && (anchorIsEdit ? r.left > er.left : r.left < er.left)), anchor: anchorIsEdit ? 'edit' : 'share' };
    })()`);
    P('③ 편집 옆에 **아이콘만** 복사 버튼이 있다 (같은 줄 · 글자 없음)',
      dup.found && dup.v.painted && dup.v.mine && !dup.hasText && dup.sameRowAsEdit && dup.rightOfEdit,
      dup.found ? `${dup.v.w}×${dup.v.h} 그려짐 · 글자 ${dup.hasText ? '있음(아이콘만이어야)' : '없음'} · ${dup.anchor === 'edit' ? '편집' : '공유(편집 숨음)'}과 같은 줄=${dup.sameRowAsEdit} · aria="${dup.label}"`
        : '🔴 복사 버튼이 없다');

    // ── ④ 눌러 보면 복사본이 만들어지고 그 문서가 열린다 ─────────
    let opened = { ok: false };
    if (dup.found) {
      await page.click('[data-testid="post-duplicate"]').catch(() => {});
      await b.sleep(4000);
      opened = await page.evaluate(`(() => {
        const t = document.querySelector('[data-testid="docs-detail-bands"]');
        const url = new URL(location.href);
        return { title: t ? (t.innerText || '').split('\\n')[0].trim() : null, post: url.searchParams.get('post') };
      })()`);
      const list = await api(`/posts?business_id=${bizId}&limit=500`, { headers: { Authorization: `Bearer ${token}` } });
      const made = (list.json?.data || []).find((p) => p.title === '[카나리] 복사 원본 (복사)');
      copyId = made?.id || null;
      P('④ 복사 버튼을 누르면 복사본이 생기고 **그 문서가 열린다**',
        !!copyId && String(opened.post) === String(copyId),
        copyId ? `복사본 #${copyId} "${made.title}" · 화면이 연 문서 ?post=${opened.post}`
          : `🔴 복사본이 만들어지지 않았다 (화면 제목 "${opened.title}")`);
    } else {
      P('④ 복사 버튼을 누르면 복사본이 생기고 **그 문서가 열린다**', false, '🔴 버튼이 없어 재지 못했다');
    }

    // ── ⑤ 복사본에 서명·공유 링크는 따라가지 않는다 (음성 대조군) ──
    if (copyId) {
      const sv = await api(`/posts/${copyId}/signed-html`, { headers: { Authorization: `Bearer ${token}` } });
      const det = await api(`/posts/${copyId}`, { headers: { Authorization: `Bearer ${token}` } });
      const srcSv = await api(`/posts/${srcId}/signed-html`, { headers: { Authorization: `Bearer ${token}` } });
      const noSig = sv.json?.data?.has_signatures === false;
      const noShare = !det.json?.data?.share_token && det.json?.data?.share_url == null;
      P('⑤ 복사본에 서명·공유 링크가 따라가지 않는다 (원본에는 있다 = 양성 대조군)',
        noSig && noShare && srcSv.json?.data?.has_signatures === true,
        `복사본 서명 ${sv.json?.data?.has_signatures} · 공유토큰 ${!noShare ? '있음(누수)' : '없음'} · 원본 서명 ${srcSv.json?.data?.has_signatures}`);
    } else {
      P('⑤ 복사본에 서명·공유 링크가 따라가지 않는다 (원본에는 있다 = 양성 대조군)', false, '🔴 복사본이 없어 재지 못했다');
    }
    // ── ⑥ 청구서 복사 — 상세에서 버튼을 눌러 만든다 ─────────────
    const H3 = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const invCr = await api(`/invoices/${bizId}`, {
      method: 'POST', headers: H3,
      body: JSON.stringify({ title: '[카나리] 복사 원본 청구서', vat_rate: 0.1, currency: 'KRW',
        items: [{ description: '용역', quantity: 1, unit_price: 100000 }] }),
    });
    srcInvId = invCr.json?.data?.id || null;
    if (!srcInvId) console.warn('  [하니스] 청구서 생성 실패:', invCr.status, JSON.stringify(invCr.json).slice(0, 160));
    if (srcInvId) {
      // ★ Q Bill 은 탭 페이지다 — 기본 탭은 overview 라 ?tab=invoices 를 붙이지 않으면
      //   청구서 목록이 아예 안 그려지고 드로어도 안 열린다(2026-09-22 실측: 드로어=false).
      await b.goto(page, `/bills?tab=invoices&invoice=${srcInvId}`);
      await b.sleep(3000); await b.dismissBlockers(page).catch(() => {});
      // ★ 2026-12-01 상세 버튼 4칸 정리(755771c29) — [복사] 는 ⋯ 메뉴 안으로 들어갔다. 메뉴를 먼저 연다.
      await page.click('[data-testid="invoice-more-menu"]').catch(() => {});
      await b.sleep(500);
      // ★ 못 찾았을 때 **왜** 인지 말하게 한다 — 드로어가 안 열린 것과 버튼이 없는 것은 다른 문제다
      const btn = await page.evaluate(`(() => {
        const el = document.querySelector('[data-testid="invoice-duplicate"]');
        if (el) return Object.assign((${VISIBLE})(el), { why: null });
        const drawer = document.querySelector('[data-pq-drawer-panel], [aria-modal="true"]');
        const body = document.body.innerText || '';
        return { found: false, why: '드로어=' + !!drawer + ' · url=' + location.pathname + location.search
          + ' · ⋯메뉴=' + !!document.querySelector('[data-testid="invoice-more-menu"]') + ' · 편집=' + body.includes('편집') + ' · 발송=' + body.includes('발송') + ' · PDF=' + body.includes('PDF') };
      })()`);
      let made = null;
      if (btn.found) {
        await page.click('[data-testid="invoice-duplicate"]').catch(() => {});
        await b.sleep(3500);
        const list = await api(`/invoices/${bizId}?limit=200`, { headers: H3 });
        made = (list.json?.data || []).find((x) => x.title === '[카나리] 복사 원본 청구서 (복사)') || null;
        if (made) copyInvId = made.id;
      }
      P('⑥ 청구서 — 상세에서 [복사]를 눌러 새 청구서가 만들어진다',
        btn.found && btn.painted && !!made && made.invoice_number !== invCr.json?.data?.invoice_number && made.status === 'draft',
        btn.found
          ? (made ? `버튼 ${btn.w}×${btn.h} · ${invCr.json?.data?.invoice_number} → ${made.invoice_number} · 상태 ${made.status}`
                  : '🔴 눌렀는데 복사본이 안 생겼다')
          : `🔴 청구서 상세에 복사 버튼이 없다 — ${btn.why}`);
    } else {
      P('⑥ 청구서 — 상세에서 [복사]를 눌러 새 청구서가 만들어진다', false, '🔴 원본 청구서를 못 만들어 미측정');
    }

    // ── ⑦ 프로젝트 복사 — 카드 ⋮ 메뉴에서 ───────────────────────
    const prjCr = await api('/projects', {
      method: 'POST', headers: H3,
      body: JSON.stringify({ business_id: bizId, name: '[카나리] 복사 원본 프로젝트', project_type: 'fixed', kind: 'client' }),
    });
    srcPrjId = prjCr.json?.data?.id || null;
    if (srcPrjId) {
      // 내용물 1건 — 복사본에 따라오면 안 된다(음성 대조군의 재료)
      await api('/tasks', { method: 'POST', headers: H3,
        body: JSON.stringify({ business_id: bizId, project_id: srcPrjId, title: '[카나리] 원본 업무' }) });

      await b.goto(page, '/projects');
      await b.sleep(3000); await b.dismissBlockers(page).catch(() => {});
      const opened = await page.evaluate(`(() => {
        const card = document.querySelector('[data-testid="project-card-${srcPrjId}"]');
        if (!card) return { noCard: true };
        const menuBtn = card.querySelector('[data-project-menu] button');
        if (!menuBtn) return { noMenu: true };
        menuBtn.click();
        return { ok: true };
      })()`);
      await b.sleep(800);
      const item = await page.evaluate(`(() => {
        const el = document.querySelector('[data-testid="project-duplicate"]');
        return el ? { ...(${VISIBLE})(el), label: (el.innerText || '').trim() } : { found: false };
      })()`);
      let prjMade = null;
      if (item.found) {
        await page.click('[data-testid="project-duplicate"]').catch(() => {});
        await b.sleep(4000);
        const list = await api(`/projects?business_id=${bizId}&limit=200`, { headers: H3 });
        prjMade = (list.json?.data || []).find((x) => x.name === '[카나리] 복사 원본 프로젝트 (복사)') || null;
        if (prjMade) copyPrjId = prjMade.id;
      }
      P('⑦ 프로젝트 — 카드 ⋮ 의 [복사]로 새 프로젝트가 만들어진다',
        item.found && item.painted && !!prjMade,
        item.found
          ? (prjMade ? `메뉴 "${item.label}" ${item.w}×${item.h} · 복사본 #${prjMade.id}`
                     : '🔴 눌렀는데 복사본이 안 생겼다')
          : `🔴 카드 메뉴에 복사 항목이 없다 (카드 ${opened.noCard ? '없음' : '있음'} · 메뉴 ${opened.noMenu ? '없음' : '있음'})`);

      if (copyPrjId) {
        const tk = await api(`/tasks?business_id=${bizId}&project_id=${copyPrjId}&limit=50`, { headers: H3 });
        const n = (tk.json?.data || []).length;
        P('⑦-b 프로젝트 복사는 «설정» 만 — 업무는 따라오지 않는다 (음성 대조군)',
          n === 0,
          n === 0 ? '복사본의 업무 0건 (원본에는 1건 있다)' : `🔴 업무 ${n}건이 따라왔다 — 가짜 실적이 된다`);
      } else {
        P('⑦-b 프로젝트 복사는 «설정» 만 — 업무는 따라오지 않는다 (음성 대조군)', false, '🔴 복사본이 없어 미측정');
      }
    } else {
      P('⑦ 프로젝트 — 카드 ⋮ 의 [복사]로 새 프로젝트가 만들어진다', false, '🔴 원본 프로젝트를 못 만들어 미측정');
      P('⑦-b 프로젝트 복사는 «설정» 만 — 업무는 따라오지 않는다 (음성 대조군)', false, '🔴 미측정');
    }
  } catch (e) {
    P('복사 검사 중 오류', false, `🔴 ${e.message}`);
  } finally {
    await browser.close().catch(() => {});
    const H = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    if (copyId) await api(`/posts/${copyId}`, { method: 'DELETE', headers: H }).catch(() => {});
    if (srcId) await api(`/posts/${srcId}`, { method: 'DELETE', headers: H }).catch(() => {});
    for (const id of [copyInvId, srcInvId]) {
      if (id) await api(`/invoices/${bizId}/${id}`, { method: 'DELETE', headers: H }).catch(() => {});
    }
    for (const id of [copyPrjId, srcPrjId]) {
      if (id) await api(`/projects/${id}`, { method: 'DELETE', headers: H }).catch(() => {});
    }
  }
  return { name: 'docsdup', results };
}

module.exports = { run: async () => (await run()).results, name: 'docsdup' };

if (require.main === module) {
  require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
  run().then((r) => {
    let fail = 0;
    console.log('\n=== 문서 복사 카나리 ===');
    for (const x of r.results) { console.log(`${x.fail ? '❌' : '✅'} ${x.name} — ${x.details[0]}`); fail += x.fail; }
    console.log(`\n검사 ${r.results.length}개 · 실패 ${fail}`);
    process.exit(fail > 0 ? 1 : 0);
  }).catch((e) => { console.error('FATAL', e.stack || e.message); process.exit(2); });
}
