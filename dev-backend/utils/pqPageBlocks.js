// 문서 페이지 블록 — 서버·화면 공용 한 벌 (2026-11-30, docs/DOC_PAGE_BLOCKS_DESIGN.md)
//
// Irene: «문서 기능을 웹페이지(html)처럼 작성하는 기능을 만들자» → 권고 가) «지금 편집기에 페이지 블록» (Fable 설계 FIX 7건 반영).
//
// 계약:
//   · 블록 6개(색 구역·단 묶음·한 단·카드·버튼·여백)는 content_json 안의 노드다. 모양은 **data 속성 + 아래 CSS 한 벌**.
//     style 을 쓰지 않는다 — 정화기 style 허용 목록은 그대로다. 모르는 값 = 어떤 규칙에도 안 맞는 무늬 없는 상자.
//   · 값은 언제나 normalizePageBlock 을 지난 것만 쓴다 — 편집기 renderHTML·NodeView·보기·서버 PDF 모두(Fable 2:
//     멤버 보기는 정화기를 안 지나고, content_json 은 PUT·에이전트로 임의 attrs 가 들어올 수 있다).
//   · 버튼 링크는 safeButtonHref 한 함수(Fable 3) — https/http/mailto/tel · 앱 안 «/경로»(// · /\ 거절)만.
//   · 화면(dev-frontend/src/components/Docs/pageBlocks.ts)이 이 파일을 빌드 때 가져온다(차트 chartSvg.js 와 같은 길).
//     이 파일만 바뀐 배포에서 화면을 다시 빌드하도록 scripts/deploy-planq.sh 가 --skip-build 를 막는다.
//   ★ 사용자에게 보이는 낱말을 여기 두지 않는다(i18n 은 화면 qdocs editor.page.*).
(function (root) {
  'use strict';

  var TYPES = ['pqSection', 'pqColumns', 'pqColumn', 'pqCard', 'pqButton', 'pqSpacer'];
  var TONES = ['none', 'gray', 'mint', 'blue', 'amber', 'rose', 'ink'];
  var PADS = ['s', 'm', 'l'];
  var RATIOS = ['1:1', '1:2', '2:1', '1:1:1'];
  var SIZES = ['s', 'm', 'l'];
  var VARIANTS = ['solid', 'outline'];
  var ALIGNS = ['left', 'center', 'right'];
  var LABEL_MAX = 40;

  function pick(list, v, dflt) { return list.indexOf(v) >= 0 ? v : dflt; }

  /** 버튼 링크 — 통과하지 못하면 빈 문자열(버튼은 보이되 눌리지 않는다) */
  function safeButtonHref(raw) {
    try {
      var h = String(raw == null ? '' : raw).replace(/[\u0000-\u001F\u007F]/g, '').trim();
      if (!h || h.length > 2000) return '';
      if (/^https?:\/\/[^\s\\/]/i.test(h)) return h;
      if (/^(mailto|tel):[^\s]/i.test(h)) return h;
      if (/^\/(?![\/\\])/.test(h)) return h;
      return '';
    } catch (e) { return ''; }
  }

  /** 노드 attrs → 정규화된 attrs. 모르는 type 이면 빈 객체 */
  function normalizePageBlock(type, raw) {
    var a = raw && typeof raw === 'object' ? raw : {};
    switch (type) {
      case 'pqSection': return { tone: pick(TONES, a.tone, 'gray'), pad: pick(PADS, a.pad, 'm') };
      case 'pqColumns': return { ratio: pick(RATIOS, a.ratio, '1:1') };
      case 'pqCard': return { tone: pick(TONES, a.tone, 'none') };
      case 'pqButton': {
        var label = String(a.label == null ? '' : a.label).replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, LABEL_MAX);
        return { label: label, href: safeButtonHref(a.href), variant: pick(VARIANTS, a.variant, 'solid'), align: pick(ALIGNS, a.align, 'left') };
      }
      case 'pqSpacer': return { size: pick(SIZES, a.size, 'm') };
      default: return {};
    }
  }

  /** 단 묶음의 단 수 — ratio 가 정한다 */
  function columnCount(ratio) { return pick(RATIOS, ratio, '1:1').split(':').length; }

  /** 블록 바깥 상자의 data 속성(순서 고정 — 화면 renderHTML 과 서버 문자열이 같아야 한다) */
  function blockAttrs(type, raw) {
    var a = normalizePageBlock(type, raw);
    switch (type) {
      case 'pqSection': return [['data-pq-section', ''], ['data-tone', a.tone], ['data-pad', a.pad]];
      case 'pqColumns': return [['data-pq-columns', ''], ['data-ratio', a.ratio]];
      case 'pqColumn': return [['data-pq-column', '']];
      case 'pqCard': return [['data-pq-card', ''], ['data-tone', a.tone]];
      case 'pqButton': return [['data-pq-button', ''], ['data-variant', a.variant], ['data-align', a.align]];
      case 'pqSpacer': return [['data-pq-spacer', ''], ['data-size', a.size]];
      default: return [];
    }
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function attrString(pairs) {
    return pairs.map(function (p) { return ' ' + p[0] + '="' + esc(p[1]) + '"'; }).join('');
  }

  /** 버튼 안쪽 <a> 속성 — 앱 안 경로는 같은 탭, 바깥은 새 탭 */
  function buttonLinkAttrs(href) {
    if (!href) return [];
    if (href[0] === '/') return [['href', href]];
    return [['href', href], ['target', '_blank'], ['rel', 'noopener noreferrer']];
  }

  /**
   * 서버용 HTML(PDF·서명본·공유 서명 화면). inner = 안쪽 블록을 이미 그린 HTML.
   * @param {object} [opt] { absolutize(href) } — PDF 는 base 가 없어 «/경로» 를 공개 앱 주소로 바꾼다
   */
  function pageBlockHtml(type, raw, inner, opt) {
    try {
      var body = inner || '';
      if (type === 'pqButton') {
        var a = normalizePageBlock(type, raw);
        var href = a.href && opt && typeof opt.absolutize === 'function' ? opt.absolutize(a.href) : a.href;
        return '<div' + attrString(blockAttrs(type, raw)) + '><a' + attrString(buttonLinkAttrs(href)) + '>' + esc(a.label) + '</a></div>';
      }
      if (type === 'pqSpacer') return '<div' + attrString(blockAttrs(type, raw)) + '></div>';
      if (TYPES.indexOf(type) < 0) return body;
      return '<div' + attrString(blockAttrs(type, raw)) + '>' + body + '</div>';
    } catch (e) { return inner || ''; }
  }

  /** 검색·공유 본문·AI 읽기에 쓸 글자 — 버튼만(나머지는 안쪽 글 노드가 재귀로 잡힌다) */
  function pageBlockText(node) {
    try {
      if (!node || node.type !== 'pqButton') return '';
      var a = normalizePageBlock('pqButton', node.attrs);
      return a.href ? (a.label + ' (' + a.href + ')').trim() : a.label;
    } catch (e) { return ''; }
  }

  // ── 모양 한 벌 ─────────────────────────────────────────────────────────
  // 색은 바탕·글자를 짝으로(Fable 6). 앱 테마 변수가 아닌 고정 값 — PDF·공유 링크에서도 같은 색.
  var TONE_CSS = {
    none: ['transparent', 'inherit', '#E2E8F0'],
    gray: ['#F1F5F9', '#0F172A', '#E2E8F0'],
    mint: ['#F0FDFA', '#134E4A', '#99F6E4'],
    blue: ['#EFF6FF', '#1E3A8A', '#BFDBFE'],
    amber: ['#FFFBEB', '#78350F', '#FDE68A'],
    rose: ['#FFF1F2', '#881337', '#FECDD3'],
    ink: ['#0F172A', '#F8FAFC', '#334155'],
  };
  function toneRules() {
    var out = '';
    TONES.forEach(function (t) {
      var c = TONE_CSS[t];
      if (t !== 'none') out += '[data-pq-section][data-tone="' + t + '"]{background:' + c[0] + ';color:' + c[1] + ';}';
      // 카드 none = 흰 바탕 + 진한 글자 + 테두리(ink 구역 안에서도 흰 글자를 물려받지 않게)
      out += '[data-pq-card][data-tone="' + t + '"]{background:' + (t === 'none' ? '#FFFFFF' : c[0]) + ';color:' + (t === 'none' ? '#0F172A' : c[1]) + ';border-color:' + c[2] + ';}';
    });
    return out;
  }

  // ★ 편집기·보기 화면은 «.화면 .ProseMirror h2{color:…}» 처럼 클래스 두 개짜리 규칙으로 글자색·밑줄을 준다(0,2,1).
  //   상자 안 글자를 상자 색으로 물려받게 하려면 그보다 세야 한다 — 속성 선택자를 겹쳐 세기만 올린다(뜻은 같다).
  //   2026-11-30 실측: 이게 없을 때 어두운 구역의 제목이 바탕과 같은 색이라 안 보였고, 버튼 글자에 밑줄이 그어졌다.
  var SEC = '[data-pq-section][data-pq-section][data-pq-section]';
  var CARD = '[data-pq-card][data-pq-card][data-pq-card]';
  var BTN = '[data-pq-button][data-pq-button][data-pq-button]';
  var TXT = ':is(h1,h2,h3,h4,p,li,strong,em)';

  var PAGE_CSS = ''
    // 상자 공통 — 안쪽 첫·끝 블록의 바깥 여백을 지워 상자 안이 고르게
    + '[data-pq-section],[data-pq-card],[data-pq-column]{min-width:0;}'
    + '[data-pq-section]>:first-child,[data-pq-card]>:first-child,[data-pq-column]>:first-child{margin-top:0;}'
    + '[data-pq-section]>:last-child,[data-pq-card]>:last-child,[data-pq-column]>:last-child{margin-bottom:0;}'
    // 색 구역
    + '[data-pq-section]{margin:16px 0;border-radius:12px;padding:24px;}'
    + '[data-pq-section][data-tone="none"]{padding-left:0;padding-right:0;border-radius:0;}'
    + '[data-pq-section][data-pad="s"]{padding-top:12px;padding-bottom:12px;}'
    + '[data-pq-section][data-pad="l"]{padding-top:48px;padding-bottom:48px;}'
    + '[data-pq-section][data-pad="s"]:not([data-tone="none"]){padding-left:16px;padding-right:16px;}'
    + '[data-pq-section][data-pad="l"]:not([data-tone="none"]){padding-left:40px;padding-right:40px;}'
    // 단 — 상자 폭으로 접는다(container query 는 자식 속성으로, Fable 4) · 비율은 flex-grow
    + '[data-pq-columns]{display:flex;flex-wrap:wrap;gap:20px;margin:16px 0;container-type:inline-size;}'
    + '[data-pq-columns]>[data-pq-column]{flex:1 1 0;}'
    + '[data-pq-columns][data-ratio="1:2"]>[data-pq-column]:nth-child(2){flex-grow:2;}'
    + '[data-pq-columns][data-ratio="2:1"]>[data-pq-column]:nth-child(1){flex-grow:2;}'
    + '@container (max-width: 559px){[data-pq-columns]>[data-pq-column]{flex-basis:100%;}}'
    + '@supports not (container-type: inline-size){@media (max-width: 640px){[data-pq-columns]>[data-pq-column]{flex-basis:100%;}}}'
    // 카드
    + '[data-pq-card]{margin:16px 0;padding:20px;border:1px solid #E2E8F0;border-radius:12px;break-inside:avoid;}'
    // 버튼
    + '[data-pq-button]{margin:16px 0;break-inside:avoid;}'
    + '[data-pq-button][data-align="center"]{text-align:center;}'
    + '[data-pq-button][data-align="right"]{text-align:right;}'
    + BTN + '>a,' + BTN + '>span{display:inline-block;padding:10px 22px;border-radius:8px;font-weight:700;line-height:1.4;text-decoration:none;border:1.5px solid #0D9488;}'
    + BTN + '[data-variant="solid"]>a,' + BTN + '[data-variant="solid"]>span{background:#0D9488;color:#FFFFFF;}'
    + BTN + '[data-variant="outline"]>a,' + BTN + '[data-variant="outline"]>span{background:transparent;color:#0F766E;}'
    + '[data-pq-button]>a:not([href]),[data-pq-button]>span{cursor:default;}'
    // 여백
    + '[data-pq-spacer]{height:32px;}'
    + '[data-pq-spacer][data-size="s"]{height:16px;}'
    + '[data-pq-spacer][data-size="l"]{height:64px;}'
    + toneRules()
    // 색 있는 구역·카드 안 글자는 상자 색을 물려받는다(편집기·보기의 글자색 규칙보다 세게)
    + SEC + ':not([data-tone="none"]) ' + TXT + '{color:inherit;}'
    + CARD + ' ' + TXT + '{color:inherit;}'
    // 어두운 구역(ink) 안 — 링크·인용·코드·표·서명 상자가 흰 글자를 잘못 물려받지 않게(Fable 6)
    + SEC + '[data-tone="ink"] a:not([data-pq-button] a){color:#5EEAD4;}'
    + SEC + '[data-tone="ink"] ' + BTN + '[data-variant="outline"]>a,' + SEC + '[data-tone="ink"] ' + BTN + '[data-variant="outline"]>span{color:#5EEAD4;border-color:#5EEAD4;}'
    + SEC + '[data-tone="ink"] blockquote{border-left-color:#475569;background:rgba(255,255,255,0.06);color:#CBD5E1;}'
    + SEC + '[data-tone="ink"] blockquote ' + TXT + '{color:inherit;}'
    + SEC + '[data-tone="ink"] code{background:rgba(255,255,255,0.12);color:#F8FAFC;}'
    + SEC + '[data-tone="ink"] pre{background:#1E293B;color:#F8FAFC;}'
    // 표·서명 상자·차트는 흰 바탕 그대로 → 진한 글자로 되돌린다
    + SEC + '[data-tone="ink"] :is(table,.pq-sig,.pq-sig-field,.pq-chart,[data-signature-field]){color:#0F172A;}'
    + SEC + '[data-tone="ink"] table{background:#FFFFFF;}'
    + SEC + '[data-tone="ink"] :is(table,.pq-sig,.pq-sig-field,[data-signature-field]) ' + TXT + '{color:inherit;}'
    + SEC + '[data-tone="ink"] ' + CARD + '[data-tone="none"] a:not([data-pq-button] a){color:#0F766E;}'
    + SEC + '[data-tone="ink"] hr{border-color:#334155;}'
    // 좁은 화면에서 큰 안쪽 여백 줄이기
    + '@media (max-width: 640px){[data-pq-section]{padding:16px;}[data-pq-section][data-pad="l"]{padding:28px 18px;}[data-pq-card]{padding:16px;}}';

  // ── 구조 고치기(화면에 넣기 전) ─────────────────────────────────────────
  // content_json 은 PUT·AI 에이전트로 편집기를 거치지 않고 들어온다. 단 수가 2~3 이 아니거나 자리 규칙을 어긴 블록이
  //   편집기(ProseMirror)에 들어가면 RangeError 로 공유 링크·보기·편집 화면이 통째로 죽었다(2026-11-30 Fable 검증 FAIL).
  //   그래서 화면에 넣기 전에 **이 한 함수**로 맞춘다: 글은 버리지 않고, 못 있는 자리의 상자는 풀어 안의 글을 그 자리에 둔다.
  //   던지지 않는다(실패하면 원본 그대로).
  var PAGE_CONTAINERS = { pqSection: 1, pqColumns: 1, pqColumn: 1, pqCard: 1 };
  // 자리마다 받을 수 있는 페이지 블록(나머지 글 블록은 늘 받는다)
  var ALLOW = {
    doc: { pqSection: 1, pqColumns: 1, pqCard: 1, pqButton: 1, pqSpacer: 1 },
    pqSection: { pqColumns: 1, pqCard: 1, pqButton: 1, pqSpacer: 1 },
    pqColumn: { pqCard: 1, pqButton: 1, pqSpacer: 1 },
    pqCard: { pqButton: 1, pqSpacer: 1 },
  };
  function isPage(t) { return TYPES.indexOf(t) >= 0; }
  function emptyPara() { return { type: 'paragraph' }; }

  /** 부모 자리(parentType)에 맞게 자식 목록을 고친다 */
  function fixChildren(list, parentType) {
    var out = [];
    var allow = ALLOW[parentType] || {};
    (Array.isArray(list) ? list : []).forEach(function (n) {
      if (!n || typeof n !== 'object') return;
      var t = n.type;
      if (!isPage(t)) {
        // 글 블록 — 그 안(인용·목록·표 칸)에는 페이지 블록이 없어야 한다
        out.push(Array.isArray(n.content) ? Object.assign({}, n, { content: fixChildren(n.content, t) }) : n);
        return;
      }
      if (allow[t]) { out.push(fixNode(n)); return; }
      // 못 있는 자리 — 상자는 풀어 안의 글을 이 자리에 두고, 버튼은 글자 문단으로, 여백은 버린다
      if (t === 'pqButton') {
        var a = normalizePageBlock('pqButton', n.attrs);
        if (a.label) out.push({ type: 'paragraph', content: [{ type: 'text', text: a.label }] });
        return;
      }
      if (t === 'pqSpacer') return;
      var inner = [];
      if (t === 'pqColumns') (n.content || []).forEach(function (c) { inner = inner.concat(c && c.type === 'pqColumn' ? (c.content || []) : [c]); });
      else inner = n.content || [];
      out = out.concat(fixChildren(inner, parentType));
    });
    return out;
  }

  function fixNode(n) {
    var t = n.type;
    if (t === 'pqButton' || t === 'pqSpacer') return { type: t, attrs: normalizePageBlock(t, n.attrs) };
    if (t === 'pqColumns') {
      var cols = [];
      var stray = [];
      (n.content || []).forEach(function (c) {
        if (c && c.type === 'pqColumn') cols.push(c.content || []);
        else if (c) stray.push(c);
      });
      if (stray.length) { if (cols.length) cols[cols.length - 1] = cols[cols.length - 1].concat(stray); else cols.push(stray); }
      while (cols.length > 3) { var extra = cols.pop(); cols[cols.length - 1] = cols[cols.length - 1].concat(extra); }
      while (cols.length < 2) cols.push([]);
      var colNodes = cols.map(function (c) {
        var kids = fixChildren(c, 'pqColumn');
        return { type: 'pqColumn', content: kids.length ? kids : [emptyPara()] };
      });
      var ratio = normalizePageBlock('pqColumns', n.attrs).ratio;
      if (columnCount(ratio) !== colNodes.length) ratio = colNodes.length === 3 ? '1:1:1' : '1:1';
      return { type: 'pqColumns', attrs: { ratio: ratio }, content: colNodes };
    }
    var kids2 = fixChildren(n.content, t);
    return { type: t, attrs: normalizePageBlock(t, n.attrs), content: kids2.length ? kids2 : [emptyPara()] };
  }

  /** 문서 JSON → 페이지 블록 구조가 맞는 문서 JSON. 페이지 블록이 없으면 원본 그대로(같은 객체) */
  function repairPageDoc(doc) {
    try {
      if (!doc || typeof doc !== 'object' || !Array.isArray(doc.content)) return doc;
      if (!/"type":"pq(Section|Columns|Column|Card|Button|Spacer)"/.test(JSON.stringify(doc))) return doc;
      var kids = fixChildren(doc.content, 'doc');
      return Object.assign({}, doc, { content: kids.length ? kids : [emptyPara()] });
    } catch (e) { return doc; }
  }
  void PAGE_CONTAINERS;

  var api = {
    repairPageDoc: repairPageDoc,
    TYPES: TYPES, TONES: TONES, PADS: PADS, RATIOS: RATIOS, SIZES: SIZES, VARIANTS: VARIANTS, ALIGNS: ALIGNS, LABEL_MAX: LABEL_MAX,
    safeButtonHref: safeButtonHref, normalizePageBlock: normalizePageBlock, columnCount: columnCount,
    blockAttrs: blockAttrs, buttonLinkAttrs: buttonLinkAttrs, pageBlockHtml: pageBlockHtml, pageBlockText: pageBlockText,
    PAGE_CSS: PAGE_CSS,
  };
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.PqPageBlocks = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
