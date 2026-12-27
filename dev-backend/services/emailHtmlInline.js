// services/emailHtmlInline.js — 보내는 메일의 표에 인라인 스타일을 입힌다.
//
// 왜 필요한가: 우리 에디터(Tiptap)가 만드는 표는 `<table style="min-width:50px">` 뿐이고
//   테두리·여백이 없다. 편집 중에는 앱 CSS 가 그려주지만 **메일에는 앱 CSS 가 없다**.
//   그래서 보낸 메일도, 상대가 그걸 인용해 되돌아온 메일도 테두리 없는 텍스트 덩어리로 보였다
//   (Irene: "붙이기 하면 표도 제대로 들어가는데 보낸 메일에서 보면 제대로 안나와").
//
// ★ 아무 <table> 이나 손대면 안 된다. 전달(forward)은 원문 HTML 을 본문에 그대로 합성하므로,
//   **뉴스레터의 레이아웃 표(일부러 테두리 없음)** 가 본문에 들어온다. 무차별 주입하면 남의
//   디자인에 격자를 그려 넣는 셈이다. → 우리 에디터가 붙인 `pq-table` 클래스가 있는 표만 손댄다.
//
// 멱등이어야 한다(초안 재발송·서명 이중 적용). 처리한 표에는 data-planq-inlined="1" 을 남긴다.
// 표가 없으면 입력을 **그대로** 돌려준다(문자열 동일).

const TABLE_STYLE = 'border-collapse:collapse;width:100%;font-size:13px;margin:12px 0;';
const TH_STYLE = 'border:1px solid #CBD5E1;padding:8px 12px;background:#F8FAFC;font-weight:700;text-align:left;';
const TD_STYLE = 'border:1px solid #E2E8F0;padding:8px 12px;vertical-align:top;';

/** 여는 태그의 style 속성에 값을 병합한다. 이미 있으면 앞에 붙이고(기존 선언이 이김), 없으면 추가. */
function mergeStyle(tag, add) {
  const m = /\sstyle\s*=\s*(["'])([\s\S]*?)\1/i.exec(tag);
  if (!m) return tag.replace(/\s*\/?>$/, (end) => ` style="${add}"${end}`);
  const merged = `${add}${m[2].trim().replace(/;?$/, ';')}`;
  return tag.slice(0, m.index) + ` style="${merged}"` + tag.slice(m.index + m[0].length);
}

function hasClass(tag, cls) {
  const m = /\sclass\s*=\s*(["'])([\s\S]*?)\1/i.exec(tag);
  return !!m && m[2].split(/\s+/).includes(cls);
}

/**
 * 우리 에디터가 만든 표(class="pq-table")에만 메일용 인라인 스타일을 입힌다.
 * 이미 처리한 표(data-planq-inlined)는 건너뛴다 — 멱등.
 */
function inlineMailTableStyles(html) {
  const src = String(html || '');
  if (!src || !/<table[^>]*\bpq-table\b/i.test(src)) return src;

  let out = '';
  let i = 0;
  let depth = 0;          // pq-table 안쪽인지 (중첩 표는 바깥 표 기준으로만 처리)
  let skip = false;       // 이미 처리된 표 안이면 셀도 건드리지 않는다
  const re = /<(\/?)(table|td|th)\b([^>]*)>/gi;
  let m;
  while ((m = re.exec(src)) !== null) {
    out += src.slice(i, m.index);
    const [full, close, name] = m;
    const lower = name.toLowerCase();
    let tag = full;
    if (lower === 'table') {
      if (close) { depth = Math.max(0, depth - 1); if (depth === 0) skip = false; }
      else {
        const isOurs = hasClass(full, 'pq-table');
        if (depth === 0) {
          if (!isOurs) { skip = true; }
          else if (/data-planq-inlined/i.test(full)) { skip = true; }
          else {
            skip = false;
            tag = mergeStyle(full, TABLE_STYLE).replace(/\s*\/?>$/, (e) => ` data-planq-inlined="1"${e}`);
          }
        }
        depth += 1;
      }
    } else if (!close && depth > 0 && !skip) {
      // 이미 style 을 가진 셀은 발신자(또는 사용자)의 의도이므로 손대지 않는다.
      if (!/\sstyle\s*=/i.test(full)) tag = mergeStyle(full, lower === 'th' ? TH_STYLE : TD_STYLE);
    }
    out += tag;
    i = m.index + full.length;
  }
  out += src.slice(i);
  return out;
}

// ─── 글 서식 (2026-12-27) ───
//   메일에는 앱 CSS 가 없어 받는 쪽 메일앱 기본값으로 그려졌다 — 문단 사이가 쓰던 화면보다 벌어지고,
//   엔터를 두 번 쳐 띄운 빈 줄(<p></p>)은 높이가 0 이라 **사라졌다**. 쓰는 칸과 같은 값을 인라인으로 싣는다
//   (화면 정본 dev-frontend/src/styles/richTextCss.ts · 숫자를 바꾸면 같이 바꾼다).
//   ★ **사용자가 우리 편집기로 쓴 글(본문·서명)에만** 부른다. 전달 원문·인용문에는 부르지 않는다 — 남의 디자인이다.
//   ★ 글자색은 넣지 않는다 — 받는 쪽 어두운 화면에서 안 보이게 된다. 이미 있는 style 은 언제나 이긴다(mergeStyle).
const TEXT_MARK = 'data-planq-text';
const TEXT_WRAP_STYLE = 'font-size:14px;line-height:1.65;';
const BLOCK_STYLE = {
  p: 'margin:0 0 0.75em;',
  ul: 'margin:0 0 0.75em;padding-left:1.4em;',
  ol: 'margin:0 0 0.75em;padding-left:1.4em;',
  li: 'margin:0 0 0.2em;',
  h1: 'font-size:2em;font-weight:700;line-height:1.25;margin:0.9em 0 0.25em;',
  h2: 'font-size:1.5em;font-weight:700;line-height:1.3;margin:0.9em 0 0.33em;',
  h3: 'font-size:1.25em;font-weight:700;line-height:1.35;margin:0.8em 0 0.4em;',
  blockquote: 'margin:0 0 0.75em;padding:4px 12px;border-left:3px solid #14B8A6;',
};

/** @param {{wrap?: boolean}} opts wrap=false — 글자 크기를 바깥이 정하는 곳(서명) */
function inlineMailTextStyles(html, { wrap = true } = {}) {
  const src = String(html || '');
  if (!src.trim() || src.includes(TEXT_MARK) || /<(html|body)\b/i.test(src)) return src;
  let tight = 0;      // li·td·th 안 — 문단 여백 0
  let first = true;   // 첫 블록이 제목이면 위 여백 0
  const out = src
    .replace(/<p\b([^>]*)>\s*<\/p>/gi, '<p$1><br></p>')
    .replace(/<(\/?)(p|h[1-3]|ul|ol|li|td|th|blockquote)\b[^>]*>/gi, (tag, close, name) => {
      const n = name.toLowerCase();
      const cell = n === 'li' || n === 'td' || n === 'th';
      if (close) { if (cell) tight = Math.max(0, tight - 1); return tag; }
      let style = BLOCK_STYLE[n] || '';
      if (tight > 0 && (n === 'p' || n === 'ul' || n === 'ol')) style = style.replace('margin:0 0 0.75em;', 'margin:0;');
      if (first && /^h/.test(n)) style = style.replace(/margin:[\d.]+em/, 'margin:0');
      first = false;
      if (cell) tight += 1;
      return style ? mergeStyle(tag, style) : tag;
    });
  return wrap ? `<div ${TEXT_MARK}="1" style="${TEXT_WRAP_STYLE}">${out}</div>` : out;
}

module.exports = { inlineMailTextStyles, inlineMailTableStyles, TABLE_STYLE, TH_STYLE, TD_STYLE };
