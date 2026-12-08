// scripts/e2e/lib/crushed-text.js — «글자 칸이 짓눌려 세로로 쌓임» 판정 (2026-12-08)
//
// 왜: Irene 2026-12-08 «업무후보 선택해서 나오는 이 영역이 엉망이야. 한줄로 긴 문장이 개판으로 나와 …
//   이런 ui가 절대 완료되지 않게 검증에서 ui/ux 점검 못해??»
//   Q talk 우측 «업무 후보» 합치기 바의 안내 문구가 `flex:1; min-width:0` 이라 옆 단추에 밀려 **폭 14px** 로 눌렸고,
//   21글자가 **19줄** 로 세로로 쌓였다. screenbreak·patrol 은 «누를 것» 의 넘침·겹침·가림만 재서 글자 칸이
//   눌린 것은 한 번도 안 봤다 — 단추는 멀쩡히 보이고 눌리니 전부 초록이었다.
//
// 판정(기계가 가르는 것만): 보이는 글 조각(텍스트 노드, 공백 뺀 4글자 이상)을 Range 로 줄별 사각형을 받아
//   ① 3줄 이상인데 ② 가장 넓은 줄이 글자 크기의 4배(≈ 한글 4자) 미만 → «세로로 쌓임».
//   정상적인 좁은 칸(이름 «김오너» 한 줄, 날짜 칩)은 1줄이라 안 걸리고, 긴 글이 좁은 카드에서 감기는 것은
//   한 줄이 4자를 넘어 안 걸린다. 세로쓰기·회전·화면 밖·잘려 안 보이는 것은 뺀다.
//
// 쓰는 법: `const { crushedText } = require('./lib/crushed-text');` → `await crushedText(page[, rootSelector])`
//   → [{ text, lines, width, font, where }] (최대 6개). 빈 배열이면 통과.

function probeCrushed(rootSel) {
  const roots = rootSel ? [...document.querySelectorAll(rootSel)] : [document.body];
  const out = [];
  const seen = new Set();
  const vw = innerWidth, vh = innerHeight;
  const hiddenBy = (el) => {
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return true;
      if (cs.writingMode && cs.writingMode !== 'horizontal-tb') return true;
      if (cs.transform && cs.transform !== 'none' && /matrix\(\s*-?0(\.0+)?,/.test(cs.transform)) return true; // 90° 회전 글
      if (e.getAttribute && e.getAttribute('aria-hidden') === 'true') return true;
    }
    return false;
  };
  const where = (el) => {
    const parts = [];
    for (let e = el; e && e !== document.body && parts.length < 3; e = e.parentElement) {
      const id = e.getAttribute('data-testid') || e.getAttribute('aria-label');
      if (id) { parts.push(id.slice(0, 30)); break; }
      parts.push(e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0].slice(0, 16) : ''));
    }
    return parts.reverse().join(' > ');
  };
  for (const root of roots) {
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n && out.length < 6; n = tw.nextNode()) {
      const txt = (n.nodeValue || '').replace(/\s+/g, '');
      if (txt.length < 4) continue;
      const el = n.parentElement;
      if (!el || seen.has(el)) continue;
      if (/^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|OPTION)$/.test(el.tagName)) continue;
      const r = document.createRange();
      r.selectNodeContents(n);
      const rects = [...r.getClientRects()].filter((q) => q.width > 0.5 && q.height > 0.5);
      if (rects.length < 3) continue;
      const box = r.getBoundingClientRect();
      if (box.bottom <= 0 || box.top >= vh || box.right <= 0 || box.left >= vw) continue;
      // 줄 = 서로 다른 top (같은 줄의 조각은 한 줄로)
      const tops = [];
      for (const q of rects) if (!tops.some((t) => Math.abs(t - q.top) < q.height * 0.5)) tops.push(q.top);
      if (tops.length < 3) continue;
      const font = parseFloat(getComputedStyle(el).fontSize) || 14;
      const widest = Math.max(...rects.map((q) => q.width));
      if (widest >= font * 4) continue;
      if (hiddenBy(el)) continue;
      // 스크롤 상자에 잘려 안 보이는 글은 뺀다
      const cx = box.left + Math.min(box.width, 4) / 2, cy = box.top + Math.min(box.height, 8) / 2;
      const hit = document.elementFromPoint(Math.max(0, Math.min(vw - 1, cx)), Math.max(0, Math.min(vh - 1, cy)));
      if (hit && !(el.contains(hit) || hit.contains(el))) continue;
      seen.add(el);
      out.push({ text: (n.nodeValue || '').trim().slice(0, 24), lines: tops.length, width: Math.round(widest), font: Math.round(font), where: where(el) });
    }
  }
  return out;
}

async function crushedText(page, rootSelector) {
  return page.evaluate(probeCrushed, rootSelector || null).catch(() => []);
}

/** 양성 대조군 — 폭 14px 상자에 긴 문장을 심고 잡는지. 잡지 못하면 이 판정기를 믿지 않는다. */
async function crushedControl(page) {
  await page.evaluate(() => {
    const w = document.createElement('div'); w.id = '__crush_probe';
    w.style.cssText = 'position:fixed;top:120px;left:120px;z-index:2147483646;display:flex;width:300px;background:#fff;';
    w.innerHTML = '<span style="flex:1;min-width:0;font-size:11px">2개 이상 고르면 하나로 합칠 수 있어요</span><button style="flex:0 0 286px">BTN</button>';
    document.body.appendChild(w);
  });
  const got = await crushedText(page, '#__crush_probe');
  await page.evaluate(() => { const x = document.getElementById('__crush_probe'); if (x) x.remove(); });
  return got.length > 0;
}

module.exports = { crushedText, crushedControl, probeCrushed };
