// 사용자 작성 리치텍스트를 화면에 렌더하기 전 정화 — 단일 원천.
//
// 공개 페이지(로그인 없이 링크로 열리는 문서·업무·청구서)는 특히 중요하다.
// 여태 PublicKbDocumentPage / PublicKbBundlePage 가 dangerouslySetInnerHTML 에 원문을 그대로
// 넣고 있었다 (script/onerror 가 그대로 실행될 수 있는 상태). 새로 만드는 화면이 그 패턴을
// 베끼지 않도록 여기로 모은다.
import DOMPurify from 'dompurify';

// 리치에디터(RichEditor)가 실제로 만드는 태그만 허용
const ALLOWED_TAGS = [
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'code', 'pre', 'blockquote',
  'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'a', 'img', 'hr',
  'table', 'thead', 'tbody', 'tr', 'th', 'td', 'span',
  // 표 열 비율(2026-11-04) — 표 확장이 <colgroup><col style="width:N%"> 로 열 폭을 싣는다. 빠지면 보기 화면 열이 전부 균등이 된다
  'colgroup', 'col',
  // 서명란 블록(2026-09-22) — `<div data-signature-field>`. 빈 자리만 나타내는 컨테이너다.
  'div',
];
const ALLOWED_ATTR = ['href', 'target', 'rel', 'src', 'alt', 'title', 'class', 'colspan', 'rowspan',
  // 서명란 — 어느 칸(slot)·어느 쪽(party)인지. 실행되지 않는 표시값이고, 지워지면 읽기 화면에서
  //   서명란이 통째로 사라진다(정화기를 태우면 taskList 의 data-type 이 날아가던 것과 같은 계열).
  'data-signature-field', 'data-slot', 'data-party', 'data-label', 'data-item',
  // 글자색·배경·크기·정렬 · 표 칸 채우기(2026-10-12) — style 은 아래 safeStyle 이 «아는 속성 + 모양이 맞는 값» 만 남긴다
  'style', 'data-fill',
  // 페이지 블록(2026-11-30, docs/DOC_PAGE_BLOCKS_DESIGN.md) — 모양을 정하는 표시값뿐(실행되지 않는다). style 허용 목록은 그대로
  'data-pq-section', 'data-pq-columns', 'data-pq-column', 'data-pq-card', 'data-pq-button', 'data-pq-spacer',
  'data-tone', 'data-pad', 'data-ratio', 'data-size', 'data-variant', 'data-align',
  // 할 일 목록(2026-12-11) — 어느 목록이 체크 목록인지·체크됐는지 표시값뿐(input 체크 칸은 FORBID 그대로라 보기 화면은 CSS 로 동그라미를 그린다)
  'data-type', 'data-checked'];

// ★ style 은 통째로 허용하지 않는다 — 편집기가 만드는 서식만(색·배경·크기·정렬) 그 모양 그대로 남긴다.
//   url()·expression·position 같은 것은 어떤 속성에도 실릴 수 없다(값 모양이 #hex · rgb() · em/px · 정렬 낱말뿐).
//   ★ 이 값은 위 RICH_URI_RE 를 못 지난다(`color:` 가 스킴처럼 보인다) — 걸러 낸 값은 우리가 만든 것이라 forceKeepAttr.
const STYLE_VALUE: Record<string, RegExp> = {
  'color': /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\))$/i,
  'background-color': /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\))$/i,
  'font-size': /^(0?\.\d+|[1-3](\.\d+)?)em$|^\d{1,2}px$/i,
  'text-align': /^(left|center|right|justify)$/i,
  // 표 표시 기준(2026-11-04, components/Docs/pqTable) — 열 % · 표 width:100% · 칸 하한 min-width px. 크기 숫자뿐이라 실행되는 값이 없다
  'width': /^\d{1,3}(\.\d{1,4})?%$/,
  'min-width': /^\d{1,5}px$/,
  'table-layout': /^fixed$/,
  // 표 래퍼가 스크롤 상자를 인라인으로 들고 다닌다(조각을 안 붙인 화면에서도 페이지를 밀지 않게)
  'overflow-x': /^auto$/,
  'max-width': /^100%$/,
};
export function safeStyle(css: string): string {
  return String(css || '').split(';').map((d) => {
    const i = d.indexOf(':');
    if (i < 0) return '';
    const prop = d.slice(0, i).trim().toLowerCase();
    const val = d.slice(i + 1).trim();
    return STYLE_VALUE[prop]?.test(val) ? `${prop}:${val}` : '';
  }).filter(Boolean).join(';');
}
type AttrHookData = { attrName: string; attrValue: string; keepAttr: boolean; forceKeepAttr?: boolean };
//   ★ forceKeepAttr 는 «원래 속성을 그대로 둔다» 는 뜻이다(고친 attrValue 를 다시 쓰지 않는다) — 그래서 걸러 낸 값을
//     노드에 직접 쓴다. attrValue 만 바꾸면 `background:url(…)` 이 원문 그대로 남는다(2026-10-12 반증으로 확인).
const styleHook = (node: Element, data: AttrHookData) => {
  if (data.attrName !== 'style') return;
  const kept = safeStyle(data.attrValue);
  if (kept) { node.setAttribute('style', kept); data.attrValue = kept; data.forceKeepAttr = true; } else data.keepAttr = false;
};

// ★ #226 — DOMPurify 는 **URI 속성만이 아니라 모든 속성 값**을 이 정규식으로 검사한다.
//   그래서 스킴 목록만 나열한 옛 정규식은 `align="center"`·`width="600"`·`colspan="2"` 처럼
//   URI 가 아닌 평범한 값까지 통째로 지웠다(실측: 운영 메일 1통에서 align 5·width 11 전멸).
//   메일은 20년째 table 레이아웃 + presentational 속성으로 짜이므로, 그게 지워지면 가운데 정렬이
//   풀려 왼쪽으로 쏠리고 고정폭 박스가 무너진다 — 사용자 보고 #226 의 증상 그대로다.
//   뒤 두 대안(`[^a-z]` · 스킴 없는 토큰)은 DOMPurify 기본 정규식에서 그대로 가져온 것으로
//   "스킴이 아닌 값" 을 통과시킨다. 위험 스킴(javascript: 등)은 여전히 어느 대안에도 안 걸려 차단된다.
//   ★ 두 정화기의 허용 스킴은 **다르다** — 메일만 cid:(첨부 인라인 이미지)를 쓴다. 상수를 통째로
//     공유하면 리치텍스트에 cid: 가 딸려 들어가므로(무해하지만 범위 밖 확대), 스킴 부분만 갈라 둔다.
const NON_URI_VALUE = '[^a-z]|[a-z+.\\-]+(?:[^a-z+.\\-:]|$)';
const RICH_URI_RE = new RegExp(`^(?:https?:|mailto:|tel:|/|#|data:image/|${NON_URI_VALUE})`, 'i');
const MAIL_URI_RE = new RegExp(`^(?:https?:|mailto:|tel:|cid:|/|#|data:image/|${NON_URI_VALUE})`, 'i');

/**
 * 평문이면 <p>+<br> 로 감싸고, 이미 HTML 이면 그대로 돌려준다.
 * #219 — 리치텍스트 에디터는 평문의 개행을 무시하고 한 문단으로 합쳐버린다.
 *   읽기 화면(pre-wrap)에선 멀쩡하다가 편집으로 바꾸는 순간 줄이 사라지는 이유.
 *   에디터에 넣기 전 이 함수로 한 번 통과시킨다(정화기를 태우면 taskList 의 data-type 이 날아간다).
 */
export function plainTextToHtml(value: string | null | undefined): string {
  if (!value) return '';
  if (/<[a-z][\s\S]*>/i.test(value)) return value;
  const esc = value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc.split(/\n{2,}/).map((para) => `<p>${para.replace(/\n/g, '<br/>')}</p>`).join('');
}

/** 리치텍스트 HTML 정화. 평문이면 <p>+<br> 로 감싼다. */
export function sanitizeRichText(value: string | null | undefined): string {
  if (!value) return '';
  const html = plainTextToHtml(value);
  // 훅은 이 호출 동안만 건다 — 메일 정화기(sanitizeMailHtml)는 style 을 다르게 다룬다
  DOMPurify.addHook('uponSanitizeAttribute', styleHook as never);
  try {
    return DOMPurify.sanitize(html, {
      ALLOWED_TAGS,
      ALLOWED_ATTR,
      // javascript:, data: 등 위험 스킴 차단 (이미지 data: 는 인라인 붙여넣기에 쓰이므로 허용)
      ALLOWED_URI_REGEXP: RICH_URI_RE,
    });
  } finally {
    DOMPurify.removeHook('uponSanitizeAttribute', styleHook as never);
  }
}

// 받은 메일 본문 정화 — 뉴스레터·거래 메일은 우리가 쓰는 리치텍스트와 완전히 다른 물건이다.
//   <style> 블록 + table 레이아웃 + body bgcolor 로 짜여 있고, 그걸 지우면 가운데 정렬이 풀리고
//   배경이 사라지고 여백이 잘린다(실제 증상). 그래서 여기서는 **문서를 통째로** 살린다:
//     - DOMPurify 기본 허용집합 + <style> 허용 (DOMPurify 가 CSS 도 정화한다)
//     - WHOLE_DOCUMENT: html/head/body 구조와 body 속성(bgcolor 등) 보존
//     - script·on* 핸들러·iframe·form·object 는 제거
//   위험하지 않은 이유: 결과는 sandbox iframe(allow-scripts 만, same-origin 없음) 안에서만 렌더된다.
//   부모 DOM·쿠키·스토리지에 접근할 수 없다. 스크립트는 우리가 넣는 높이 보고용 한 줄뿐이다.
export function sanitizeMailHtml(value: string | null | undefined): string {
  if (!value) return '';
  return DOMPurify.sanitize(value, {
    WHOLE_DOCUMENT: true,
    ADD_TAGS: ['style'],
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'base'],
    FORBID_ATTR: ['srcdoc', 'formaction'],
    ALLOWED_URI_REGEXP: MAIL_URI_RE,
  });
}

/** 표를 가로 스크롤 래퍼로 감싼다.
 *
 *  ★ 2026-09-13 (Irene: *"문서를 만들었는데 표가 오른쪽이 잘려. 왜그러지?"*)
 *    실측: 보기 화면에 **`.tableWrapper` 가 없고**, 위로 `overflow-x: hidden` 조상이 **4겹**이었다.
 *    → 컨테이너보다 넓은 표는 스크롤바도 없이 그냥 **잘린다.**
 *  ★ 왜 없었나 — 편집기는 TipTap 이 `.tableWrapper` 를 **런타임에** 붙여 주는데(nodeView),
 *    보기 화면은 `generateHTML` 로 만든 **정적 HTML** 이다. 그 함수는 래퍼를 만들지 않는다.
 *    편집기에만 있는 CSS 를 보기 화면이 물려받을 거라고 **가정한 것**이 원인이다.
 *  ★ 그래서 클래스 이름을 **같은 것**(`tableWrapper`)으로 맞춘다 — 스타일이 한 벌로 남는다.
 *    여기서 새 클래스를 만들면 편집·보기가 또 갈라진다.
 *  ★ 정화(sanitize) **뒤에** 감싼다. 앞에서 감싸면 sanitizer 가 래퍼를 지울 수 있다.
 *    넣는 것은 우리가 만든 고정 문자열이라 새 입력이 섞이지 않는다.
 */
export function wrapTables(html: string): string {
  if (!html.includes('<table')) return html;
  // ★ 2026-11-04 — 변환기(PqTable renderWrapper)가 이미 감싼 표는 건너뛴다(이중 래핑 금지).
  //   이 함수는 이제 **편집기 밖에서 만든 HTML**(공개 문서 body_html 옛 스냅샷 등)에 쓴다.
  if (/<div class="tableWrapper">\s*<table/.test(html)) return html;
  return html
    .replace(/<table(\s|>)/g, '<div class="tableWrapper"><table$1')
    .replace(/<\/table>/g, '</table></div>');
}

/** 저장된 글 HTML(편집기 HTML 값)을 보기 화면에 넣을 때 — 정화 + 표 래핑. 서식은 styles/richTextCss 의 richTextViewCss 와 짝. */
export function richHtmlForView(html: string | null | undefined): string {
  return wrapTables(sanitizeRichText(html || ''));
}
