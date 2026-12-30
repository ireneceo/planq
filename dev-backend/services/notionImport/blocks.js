// 노션 블록 → Q docs 본문(TipTap JSON) — 순수 변환. 노션 호출·DB 없음 (docs/NOTION_IMPORT_DESIGN.md §5)
//   모양이 바뀌면 reasons 에 코드와 개수를 센다 — 세기(scan)와 옮기기(move)가 **같은 함수**를 써서 견적과 결과가 갈리지 않는다.
//   블록의 자식은 부르는 쪽이 b.children(배열)에 미리 채워 준다.
//   그림·파일은 자리만 만든다: ctx.file(ref) 가 { image:src } | { href, label } | null 을 준다.
const COLORS = { gray: '#64748B', brown: '#92400E', orange: '#C2410C', yellow: '#A16207', green: '#15803D', blue: '#1D4ED8', purple: '#7E22CE', pink: '#BE185D', red: '#B91C1C' };
const BGS = { gray: '#F1F5F9', brown: '#F5EBE0', orange: '#FFEDD5', yellow: '#FEF9C3', green: '#DCFCE7', blue: '#DBEAFE', purple: '#F3E8FF', pink: '#FCE7F3', red: '#FEE2E2' };
const FILE_TYPES = new Set(['image', 'file', 'pdf', 'video', 'audio']);
const LINK_TYPES = new Set(['bookmark', 'embed', 'link_preview']);
const SILENT = new Set(['table_of_contents', 'breadcrumb']);   // Q docs 가 스스로 보여 주는 것 — 내용이 아니다

const plain = (rt) => (rt || []).map((x) => x.plain_text || '').join('');
const isWebUrl = (u) => /^(https?:|mailto:)/i.test(String(u || ''));
const notionUrl = (id) => `https://www.notion.so/${String(id || '').replace(/-/g, '')}`;
const compactId = (id) => String(id || '').replace(/-/g, '').toLowerCase();

/** 본문 링크가 노션 페이지를 가리키면 그 id(32자), 아니면 null */
function notionIdOf(href) {
  const s = String(href || '');
  if (!/^(https:\/\/([a-z0-9-]+\.)*(notion\.so|notion\.site|notion\.com)\/|\/[0-9a-f]{32}(?:[?#]|$))/i.test(s)) return null;
  const m = /([0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:[?#]|$)/i.exec(s);
  return m ? compactId(m[1]) : null;
}

function inline(rt, ctx) {
  const out = [];
  for (const x of rt || []) {
    let text = x.plain_text || '';
    if (x.type === 'equation') { ctx.count('equation'); text = x.equation?.expression || text; }
    if (!text) continue;
    const a = x.annotations || {};
    const marks = [];
    let href = x.href || null;
    if (x.type === 'mention') {
      const m = x.mention || {};
      if (m.type === 'page') href = notionUrl(m.page.id);
      else if (m.type === 'database') href = notionUrl(m.database.id);
    }
    if (href && /^\/[0-9a-f]{32}/i.test(href)) href = `https://www.notion.so${href}`;   // 노션 안 링크는 앞이 잘려 온다
    if (a.code || x.type === 'equation') marks.push({ type: 'code' });
    else {
      if (a.bold) marks.push({ type: 'bold' });
      if (a.italic) marks.push({ type: 'italic' });
      if (a.strikethrough) marks.push({ type: 'strike' });
      if (a.underline) marks.push({ type: 'underline' });
      const c = String(a.color || 'default');
      const color = COLORS[c]; const bg = c.endsWith('_background') ? BGS[c.replace('_background', '')] : null;
      if (color || bg) marks.push({ type: 'textStyle', attrs: { ...(color ? { color } : {}), ...(bg ? { backgroundColor: bg } : {}) } });
      if (isWebUrl(href)) marks.push({ type: 'link', attrs: { href } });
    }
    // 노션은 줄바꿈을 글자(\n)로 준다 → 줄 나누기 노드
    text.split('\n').forEach((part, i) => {
      if (i) out.push({ type: 'hardBreak' });
      if (part) out.push({ type: 'text', text: part, ...(marks.length ? { marks } : {}) });
    });
  }
  return out;
}
const para = (content) => ({ type: 'paragraph', ...(content && content.length ? { content } : {}) });
const text = (s, marks) => ({ type: 'text', text: String(s), ...(marks ? { marks } : {}) });
const linkPara = (label, href) => para([text(label || href, isWebUrl(href) || String(href).startsWith('/') ? [{ type: 'link', attrs: { href } }] : undefined)]);

/** 노션 파일 객체 → { url, external, name }. file_upload 는 올리는 중인 것이라 없다. */
function fileRefOf(obj) {
  if (!obj) return null;
  const url = obj.type === 'external' ? obj.external?.url : obj.type === 'file' ? obj.file?.url : null;
  if (!url) return null;
  let name = obj.name || '';
  if (!name) { try { name = decodeURIComponent(new URL(url).pathname.split('/').pop() || ''); } catch { name = ''; } }
  return { url, external: obj.type !== 'file', name: name.slice(0, 200) || 'file' };
}

function listItem(b, ctx, type, attrs) {
  const inner = [para(inline(b[b.type]?.rich_text, ctx)), ...convert(b.children, ctx)];
  return { type, ...(attrs ? { attrs } : {}), content: inner };
}

function one(b, ctx) {
  const d = b[b.type] || {};
  const kids = () => convert(b.children, ctx);
  switch (b.type) {
    case 'paragraph': return [para(inline(d.rich_text, ctx)), ...kids()];
    case 'heading_1': case 'heading_2': case 'heading_3': case 'heading_4': {
      if (d.is_toggleable) ctx.count('toggle');
      const content = inline(d.rich_text, ctx).filter((n) => n.type !== 'hardBreak');
      return [...(content.length ? [{ type: 'heading', attrs: { level: Math.min(3, Number(b.type.slice(-1))) }, content }] : []), ...kids()];
    }
    case 'quote': return [{ type: 'blockquote', content: [para(inline(d.rich_text, ctx)), ...kids()] }];
    case 'callout': {
      ctx.count('callout');
      const emoji = d.icon?.type === 'emoji' ? `${d.icon.emoji} ` : '';
      return [{ type: 'blockquote', content: [para([...(emoji ? [text(emoji)] : []), ...inline(d.rich_text, ctx)]), ...kids()] }];
    }
    case 'toggle': {
      ctx.count('toggle');
      const head = inline(d.rich_text, ctx).map((n) => (n.type === 'text' && !(n.marks || []).some((m) => m.type === 'bold' || m.type === 'code') ? { ...n, marks: [{ type: 'bold' }, ...(n.marks || [])] } : n));
      return [para(head), ...kids()];
    }
    case 'code': {
      const s = plain(d.rich_text);
      return [{ type: 'codeBlock', attrs: { language: d.language || null }, ...(s ? { content: [text(s)] } : {}) }, ...(d.caption?.length ? [para(inline(d.caption, ctx))] : [])];
    }
    case 'divider': return [{ type: 'horizontalRule' }];
    case 'equation': ctx.count('equation'); return [para([text(d.expression || ' ', [{ type: 'code' }])])];
    case 'column_list': ctx.count('columns'); return kids();
    case 'synced_block': if (d.synced_from) ctx.count('synced'); return kids();
    case 'column': case 'template': case 'tab': return kids();
    case 'table': {
      const width = Number(d.table_width) || 1;
      const rows = (b.children || []).filter((r) => r.type === 'table_row').map((r, ri) => ({
        type: 'tableRow',
        content: Array.from({ length: width }, (_, ci) => ({
          type: (d.has_column_header && ri === 0) || (d.has_row_header && ci === 0) ? 'tableHeader' : 'tableCell',
          attrs: { colspan: 1, rowspan: 1, colwidth: null },
          content: [para(inline(r.table_row?.cells?.[ci], ctx))],
        })),
      }));
      return rows.length ? [{ type: 'table', content: rows }] : [];
    }
    case 'child_page': ctx.count('subpages'); return [linkPara(`📄 ${d.title || ctx.untitled}`, notionUrl(b.id))];
    case 'child_database': ctx.count('subpages'); return [linkPara(`🗂 ${d.title || ctx.untitled}`, notionUrl(b.id))];
    case 'link_to_page': {
      const pid = d.page_id || d.database_id;
      return pid ? [linkPara(`📄 ${ctx.titleOf(pid) || ctx.untitled}`, notionUrl(pid))] : [];
    }
    default: break;
  }
  if (FILE_TYPES.has(b.type)) {
    const ref = fileRefOf(d);
    const cap = d.caption?.length ? [para(inline(d.caption, ctx))] : [];
    if (!ref) { ctx.count('unsupported_blocks'); return cap; }
    // 밖에 있는 것(구글 드라이브·유튜브 등)은 내려받지 않는다 — 링크 그대로
    if (ref.external) { if (b.type === 'image' || b.type === 'video' || b.type === 'audio') ctx.count('embed'); return [linkPara(ref.name === 'file' ? ref.url : ref.name, ref.url), ...cap]; }
    const got = ctx.file({ sourceId: b.id, blockType: b.type, ...ref });
    if (got?.image) return [{ type: 'image', attrs: { src: got.image, alt: ref.name } }, ...cap];
    if (got?.href) return [linkPara(`📎 ${got.label || ref.name}`, got.href), ...cap];
    return [para([text(`📎 ${ref.name}${ctx.missingFile ? ` (${ctx.missingFile})` : ''}`)]), ...cap];
  }
  if (LINK_TYPES.has(b.type)) {
    if (b.type === 'embed') ctx.count('embed');
    return d.url ? [linkPara(plain(d.caption) || d.url, d.url)] : [];
  }
  if (SILENT.has(b.type)) return [];
  ctx.count('unsupported_blocks');   // 노션이 내용을 주지 않는 블록(버튼·양식·회의록 등) — 안에 든 글이 있으면 그것은 살린다
  return kids();
}

/** 형제 블록 묶음 → 노드들. 이어진 목록 줄은 목록 하나로 묶는다. */
function convert(blocks, ctx) {
  const out = [];
  let list = null; let kind = null;
  const LISTS = { bulleted_list_item: ['bulletList', 'listItem'], numbered_list_item: ['orderedList', 'listItem'], to_do: ['taskList', 'taskItem'] };
  for (const b of blocks || []) {
    const l = LISTS[b.type];
    if (l) {
      if (kind !== b.type) { list = { type: l[0], content: [] }; out.push(list); kind = b.type; }
      list.content.push(listItem(b, ctx, l[1], b.type === 'to_do' ? { checked: !!b.to_do?.checked } : null));
      continue;
    }
    kind = null; list = null;
    out.push(...one(b, ctx));
  }
  return out;
}

/** @returns {{ doc, reasons:{코드:개수}, text }} */
function convertPage(blocks, opts = {}) {
  const reasons = {};
  const ctx = {
    untitled: opts.untitled || 'Untitled', missingFile: opts.missingFile || '',
    count: (c) => { reasons[c] = (reasons[c] || 0) + 1; },
    file: opts.file || (() => null), titleOf: opts.titleOf || (() => null),
  };
  const content = convert(blocks, ctx);
  return { doc: { type: 'doc', content: content.length ? content : [para()] }, reasons };
}

/** 빈 페이지인가 — 글·그림·표·링크가 하나도 없다 */
function isEmptyDoc(doc) {
  let found = false;
  const walk = (n) => {
    if (found || !n) return;
    if ((n.type === 'text' && n.text.trim()) || n.type === 'image') { found = true; return; }
    (n.content || []).forEach(walk);
  };
  walk(doc);
  return !found;
}

/** 본문의 노션 링크를 옮긴 문서 링크로. map: 노션 id(32자) → '/docs?post=…'. @returns 바꾼 개수 */
function relink(doc, map) {
  let n = 0;
  const walk = (x) => {
    if (!x) return;
    for (const m of x.marks || []) {
      if (m.type !== 'link') continue;
      const to = map.get(notionIdOf(m.attrs?.href));
      if (to) { m.attrs = { ...m.attrs, href: to }; n += 1; }
    }
    (x.content || []).forEach(walk);
  };
  walk(doc);
  return n;
}

module.exports = { convertPage, isEmptyDoc, relink, fileRefOf, notionIdOf, notionUrl, compactId, plain, FILE_TYPES };
