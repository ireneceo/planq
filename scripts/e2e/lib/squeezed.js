// scripts/e2e/lib/squeezed.js — «칸이 눌려 못 읽는다» 판정 둘 더 (2026-12-25)
//
// lib/crushed-text.js 는 «세 줄 넘게 세로로 쌓임» 만 잡는다. 같은 원인(옆 단추는 안 줄고 글자 칸만 줄어듦)이
//   말줄임이 걸린 이름에서는 «[..» 로, 입력칸에서는 «이 노트(» 로 나타난다 — 한 줄이라 그 판정기가 못 봤다.
//   ① ellipsis: 말줄임 글(5자 이상)이 잘렸는데 보이는 폭이 글자 크기의 3배 미만(한글 3자도 안 보임)
//      칸이 0px 이 되어 아예 사라진 이름도 센다 — «없는 글» 로 넘겨 청구 목록 1025 폭의 제목을 놓쳤다. 접힌 옆 칸(높이 160px 이상)은 뺀다
//   ② input: 글 입력칸 안쪽 폭이 72px 미만인데 안내글·값이 그보다 길다(숫자·날짜·시각 칸은 뺀다)
function probeSqueezed(rootSel) {
  const root = rootSel ? document.querySelector(rootSel) : document.body;
  if (!root) return [];
  const vw = innerWidth, vh = innerHeight, out = [];
  const seen = (el, r) => {
    if (r.width < 1 || r.height < 4 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) return false;
    // 앱 안 탭 줄은 브라우저 탭처럼 많이 열면 줄어드는 것이 설계다 — 재지 않는다
    if (el.closest('[aria-hidden="true"],[inert],[data-testid="tabstrip"]')) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    const h = document.elementFromPoint(Math.min(vw - 1, Math.max(0, r.left + r.width / 2)), Math.min(vh - 1, Math.max(0, r.top + r.height / 2)));
    return !!h && (h === el || el.contains(h) || h.contains(el));
  };
  const where = (el) => {
    const p = el.closest('[data-testid]');
    return (p ? p.getAttribute('data-testid') + ' ' : '') + el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0];
  };
  const cv = document.createElement('canvas').getContext('2d');
  for (const el of root.querySelectorAll('*')) {
    if (out.length >= 12) break;
    if (el.tagName === 'INPUT') {
      if (!/^(text|search|email|url|tel|password)$/.test(el.type) || el.closest('[class*="-control"],[class*="ValueContainer"]')) continue;
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      const inner = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const txt = el.value || el.placeholder || '';
      if (inner >= 72 || txt.length < 4) continue;
      cv.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      if (cv.measureText(txt).width <= inner + 1 || !seen(el, r)) continue;
      out.push({ kind: 'input', text: txt.slice(0, 20), width: Math.round(inner), where: where(el) });
      continue;
    }
    if (el.childElementCount > 2 || el.scrollWidth <= el.clientWidth + 1) continue;
    const cs = getComputedStyle(el);
    if (cs.textOverflow !== 'ellipsis' || cs.whiteSpace !== 'nowrap' && cs.whiteSpace !== 'pre') continue;
    const txt = (el.textContent || '').trim();
    if (txt.length < 5) continue;
    const inner = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (inner >= parseFloat(cs.fontSize) * 3) continue;
    const box = el.getBoundingClientRect();
    if (box.width < 1) {
      let top = el; while (top.parentElement && top.parentElement.getBoundingClientRect().width < 1) top = top.parentElement;
      const row = top.parentElement; if (!row || row === document.body) continue;
      const rr = row.getBoundingClientRect();
      if (!/grid|flex/.test(getComputedStyle(row).display) || rr.width < 200 || rr.height > 160 || !seen(row, rr)) continue;
      out.push({ kind: 'ellipsis', text: txt.slice(0, 20), width: 0, where: where(el) });
      continue;
    }
    if (!seen(el, box)) continue;
    out.push({ kind: 'ellipsis', text: txt.slice(0, 20), width: Math.round(inner), where: where(el) });
  }
  return out;
}
const squeezed = (page, rootSelector) => page.evaluate(probeSqueezed, rootSelector || null);

/** 양성 대조군 — 눌린 이름·입력칸을 심고 둘 다 잡는지 */
async function squeezedControl(page) {
  await page.evaluate(() => {
    const w = document.createElement('div'); w.id = '__squeeze_probe';
    w.style.cssText = 'position:fixed;top:120px;left:120px;z-index:2147483646;display:flex;width:320px;background:#fff;font-size:13px';
    w.innerHTML = '<span style="flex:0 0 14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">[확인용] 브랜드 디자인</span><span style="flex:0 0 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">[확인용] 사라진 제목</span><input placeholder="적어 두고 Enter 를 누르세요" style="flex:0 0 40px;width:40px;min-width:0;padding:0;border:0">';
    document.body.appendChild(w);
  });
  const got = await squeezed(page, '#__squeeze_probe');
  await page.evaluate(() => document.getElementById('__squeeze_probe')?.remove());
  return got.some((g) => g.kind === 'ellipsis' && g.width > 0) && got.some((g) => g.kind === 'ellipsis' && g.width === 0) && got.some((g) => g.kind === 'input');
}
module.exports = { squeezed, squeezedControl };
