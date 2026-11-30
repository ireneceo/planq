// 문서 페이지 블록 — TipTap 노드 6개 + 문서 스키마 (2026-11-30, docs/DOC_PAGE_BLOCKS_DESIGN.md · Fable 설계 FIX 반영)
//
// Irene: «문서 기능을 웹페이지(html)처럼 작성하는 기능을 만들자» → 권고 가) 지금 편집기에 페이지 블록.
//
// 계약:
//   · 노드 6개는 `block` 그룹이 아니다(그룹 pqPage) — 인용·목록·표 칸이 페이지 블록을 받지 않게(Fable 1).
//     자리 규칙은 내용식이 정한다: 구역 > 단 > 카드 > 글. 같은 것끼리 겹치지 않는다.
//   · 문서(Document) 내용식도 여기서 바꾼다 — 편집기(PostEditor)·보기 변환기(postContentHtml)가 **pageBlockExtensions() 한 벌**을 쓴다.
//     한쪽만 다르면 변환기가 문서 전체를 빈 문자열로 만든다.
//   · 그릴 때 값은 언제나 normalizePageBlock 을 지난다(Fable 2 — 멤버 보기는 정화기를 안 지난다).
//   · 모양은 data 속성 + PAGE_CSS 한 벌(styles/pqTableCss 가 문서 본문 모든 곳에 붙인다).
import { Node, Extension, mergeAttributes } from '@tiptap/core';
import Document from '@tiptap/extension-document';
import { Plugin, PluginKey, TextSelection, NodeSelection } from '@tiptap/pm/state';
import { Fragment } from '@tiptap/pm/model';
import type { Node as PMNode, Schema } from '@tiptap/pm/model';
import type { EditorState, Transaction } from '@tiptap/pm/state';
import { css } from 'styled-components';
import { normalizePageBlock, pageBlockDomAttrs, buttonLinkDomAttrs, columnCount, type PageBlockType } from './pageBlockApi';

export type PageInsertKind = 'section' | 'columns2' | 'columns3' | 'card' | 'button' | 'spacer';
const CONTAINERS = ['pqSection', 'pqColumns', 'pqCard'] as const;

const readData = (el: HTMLElement, names: string[]) => {
  const o: Record<string, string | null> = {};
  names.forEach((n) => { o[n] = el.getAttribute(`data-${n}`); });
  return o;
};

/** 컨테이너 노드 공통 모양 */
function containerNode(name: PageBlockType, content: string, attrNames: string[], selector: string) {
  return Node.create({
    name,
    group: 'pqPage',
    content,
    defining: true,
    isolating: true,
    draggable: false,
    addAttributes() {
      const out: Record<string, { default: string | null; rendered: false }> = {};
      attrNames.forEach((a) => { out[a] = { default: null, rendered: false }; });
      return out;
    },
    parseHTML() {
      return [{ tag: selector, getAttrs: (el) => normalizePageBlock(name, readData(el as HTMLElement, attrNames)) }];
    },
    renderHTML({ node, HTMLAttributes }) {
      return ['div', mergeAttributes(HTMLAttributes, pageBlockDomAttrs(name, node.attrs)), 0];
    },
  });
}

export const PqSection = containerNode('pqSection', '(block|pqColumns|pqCard|pqButton|pqSpacer)+', ['tone', 'pad'], 'div[data-pq-section]');
export const PqColumns = containerNode('pqColumns', 'pqColumn{2,3}', ['ratio'], 'div[data-pq-columns]');
export const PqCard = containerNode('pqCard', '(block|pqButton|pqSpacer)+', ['tone'], 'div[data-pq-card]');
// 한 단 — 단 묶음 안에만 산다(그룹 없음)
export const PqColumn = Node.create({
  name: 'pqColumn',
  content: '(block|pqCard|pqButton|pqSpacer)+',
  defining: true,
  isolating: true,
  parseHTML() { return [{ tag: 'div[data-pq-column]' }]; },
  renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes(HTMLAttributes, pageBlockDomAttrs('pqColumn', {})), 0]; },
});

export interface PqButtonOptions {
  /** 편집기에서 버튼을 고칠 때 — 창을 여는 쪽(PostEditor)이 준다. 없으면 고치기 버튼을 그리지 않는다 */
  onEdit?: (pos: number, attrs: Record<string, string>) => void;
  labels: { edit: string; noLink: string };
}

export const PqButton = Node.create<PqButtonOptions>({
  name: 'pqButton',
  group: 'pqPage',
  atom: true,
  selectable: true,
  draggable: false,
  addOptions() { return { onEdit: undefined, labels: { edit: 'Edit button', noLink: 'No link' } }; },
  addAttributes() {
    return {
      label: { default: '', rendered: false },
      href: { default: '', rendered: false },
      variant: { default: 'solid', rendered: false },
      align: { default: 'left', rendered: false },
    };
  },
  parseHTML() {
    return [{
      tag: 'div[data-pq-button]',
      getAttrs: (el) => {
        const e = el as HTMLElement;
        const a = e.querySelector('a, span');
        return normalizePageBlock('pqButton', {
          label: a?.textContent || '', href: a?.getAttribute('href') || '',
          variant: e.getAttribute('data-variant'), align: e.getAttribute('data-align'),
        });
      },
    }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const a = normalizePageBlock('pqButton', node.attrs);
    return ['div', mergeAttributes(HTMLAttributes, pageBlockDomAttrs('pqButton', a)), ['a', buttonLinkDomAttrs(a.href), a.label]];
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      let current = node;
      const dom = document.createElement('div');
      dom.setAttribute('data-testid', 'doc-page-button');
      const paint = () => {
        const a = normalizePageBlock('pqButton', current.attrs);
        Object.entries(pageBlockDomAttrs('pqButton', a)).forEach(([k, v]) => dom.setAttribute(k, v));
        dom.textContent = '';
        // 편집 중에는 링크로 가지 않는다(누르면 선택) · 읽기 전용이면 진짜 링크
        if (editor.isEditable || !a.href) {
          const s = document.createElement('span');
          s.textContent = a.label || ' ';
          dom.appendChild(s);
          if (editor.isEditable && !a.href) {
            const warn = document.createElement('em');
            warn.className = 'pq-btn-nolink';
            warn.textContent = this.options.labels.noLink;
            dom.appendChild(warn);
          }
        } else {
          const link = document.createElement('a');
          Object.entries(buttonLinkDomAttrs(a.href)).forEach(([k, v]) => link.setAttribute(k, v));
          link.textContent = a.label;
          dom.appendChild(link);
        }
        const onEdit = this.options.onEdit;
        if (onEdit && editor.isEditable) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'pq-btn-edit';
          btn.setAttribute('data-testid', 'doc-page-button-edit');
          btn.textContent = this.options.labels.edit;
          btn.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
          btn.addEventListener('click', (e) => {
            e.preventDefault(); e.stopPropagation();
            const pos = typeof getPos === 'function' ? getPos() : undefined;
            if (typeof pos === 'number') onEdit(pos, normalizePageBlock('pqButton', current.attrs));
          });
          dom.appendChild(btn);
        }
      };
      paint();
      dom.addEventListener('dblclick', () => {
        const onEdit = this.options.onEdit;
        const pos = typeof getPos === 'function' ? getPos() : undefined;
        if (onEdit && editor.isEditable && typeof pos === 'number') onEdit(pos, normalizePageBlock('pqButton', current.attrs));
      });
      return {
        dom,
        update: (n) => { if (n.type.name !== 'pqButton') return false; current = n; paint(); return true; },
        selectNode: () => dom.classList.add('ProseMirror-selectednode'),
        deselectNode: () => dom.classList.remove('ProseMirror-selectednode'),
        stopEvent: (e) => (e.target as HTMLElement | null)?.closest?.('.pq-btn-edit') != null,
        ignoreMutation: () => true,
      };
    };
  },
});

export const PqSpacer = Node.create({
  name: 'pqSpacer',
  group: 'pqPage',
  atom: true,
  selectable: true,
  addAttributes() { return { size: { default: 'm', rendered: false } }; },
  parseHTML() { return [{ tag: 'div[data-pq-spacer]', getAttrs: (el) => normalizePageBlock('pqSpacer', { size: (el as HTMLElement).getAttribute('data-size') }) }]; },
  renderHTML({ node, HTMLAttributes }) { return ['div', mergeAttributes(HTMLAttributes, pageBlockDomAttrs('pqSpacer', node.attrs))]; },
});

/** 문서 내용식 — 글 블록 + 페이지 블록 */
const PqDocument = Document.extend({ content: '(block|pqPage)+' });

/** 단 수 ≠ 비율이면 비율을 단 수에 맞춘다(선택 삭제·붙여넣기 뒤 — Fable 5) */
const ColumnsFix = Extension.create({
  name: 'pqColumnsFix',
  addProseMirrorPlugins() {
    return [new Plugin({
      key: new PluginKey('pqColumnsFix'),
      appendTransaction: (trs, _old, state) => {
        if (!trs.some((t) => t.docChanged)) return null;
        let tr: Transaction | null = null;
        state.doc.descendants((n, pos) => {
          if (n.type.name !== 'pqColumns') return true;
          const want = n.childCount;
          // 단 수가 2~3 이 아니면 건드리지 않는다 — 그 상태로 setNodeMarkup 하면 ProseMirror 가 던져 화면이 죽는다
          //   (Fable 검증 2026-11-30). 깨진 구조는 편집기에 넣기 전 repairPageDoc 이 맞춘다.
          if ((want === 2 || want === 3) && columnCount(n.attrs.ratio) !== want) {
            try {
              const t2 = tr || state.tr;
              t2.setNodeMarkup(pos, undefined, { ...n.attrs, ratio: want === 3 ? '1:1:1' : '1:1' });
              tr = t2;
            } catch { /* 이 단 묶음만 그대로 둔다 */ }
          }
          return false;
        });
        return tr;
      },
    })];
  },
});

/** 편집기·보기 변환기가 같이 쓰는 한 벌. 편집기는 버튼 고치기 콜백을 넘긴다. */
export function pageBlockExtensions(button?: Partial<PqButtonOptions>) {
  return [PqDocument, PqSection, PqColumns, PqColumn, PqCard,
    button ? PqButton.configure(button) : PqButton, PqSpacer, ColumnsFix];
}

// ── 명령(편집기 도구줄·블록 도구줄이 부른다) ─────────────────────────────────

const para = (schema: Schema) => schema.nodes.paragraph.create();

function buildBlock(schema: Schema, kind: PageInsertKind, buttonLabel: string): PMNode {
  const n = schema.nodes;
  switch (kind) {
    case 'section': return n.pqSection.create(normalizePageBlock('pqSection', {}), [para(schema)]);
    case 'card': return n.pqCard.create(normalizePageBlock('pqCard', {}), [para(schema)]);
    case 'columns2': return n.pqColumns.create({ ratio: '1:1' }, [n.pqColumn.create(null, [para(schema)]), n.pqColumn.create(null, [para(schema)])]);
    case 'columns3': return n.pqColumns.create({ ratio: '1:1:1' }, [0, 1, 2].map(() => n.pqColumn.create(null, [para(schema)])));
    case 'button': return n.pqButton.create(normalizePageBlock('pqButton', { label: buttonLabel }));
    default: return n.pqSpacer.create(normalizePageBlock('pqSpacer', {}));
  }
}

/**
 * 커서 자리에 블록을 넣는다. 그 자리에 못 들어가면(예: 카드 안에 구역) 받아 주는 바깥 상자의 그 블록 뒤에 넣는다.
 * 커서가 빈 문단이면 그 문단을 바꾼다. @returns 넣은 자리(못 넣으면 -1)
 */
export function insertPageBlock(state: EditorState, dispatch: (tr: Transaction) => void, kind: PageInsertKind, buttonLabel: string): number {
  const { schema, selection } = state;
  const node = buildBlock(schema, kind, buttonLabel);
  const $from = selection.$from;
  for (let d = $from.depth - 1; d >= 0; d--) {
    const parent = $from.node(d);
    const child = $from.node(d + 1);
    const idx = $from.index(d);
    const emptyText = child.isTextblock && child.content.size === 0 && d + 1 === $from.depth;
    if (emptyText && parent.canReplaceWith(idx, idx + 1, node.type)) {
      const pos = $from.before(d + 1);
      const tr = state.tr.replaceWith(pos, pos + child.nodeSize, node);
      placeCursor(tr, pos, node);
      dispatch(tr.scrollIntoView());
      return pos;
    }
    if (parent.canReplaceWith(idx + 1, idx + 1, node.type)) {
      const pos = $from.after(d + 1);
      const tr = state.tr.insert(pos, node);
      placeCursor(tr, pos, node);
      dispatch(tr.scrollIntoView());
      return pos;
    }
  }
  return -1;
}
function placeCursor(tr: Transaction, pos: number, node: PMNode) {
  if (node.isAtom) tr.setSelection(NodeSelection.create(tr.doc, pos));
  else tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1)));
}

export interface PageTarget { pos: number; node: PMNode; type: PageBlockType }

/** 지금 다룰 블록 — 선택된 버튼·여백, 아니면 커서를 감싼 가장 안쪽 카드 / 단 묶음 / 구역 */
export function findPageTarget(state: EditorState): PageTarget | null {
  const sel = state.selection;
  if (sel instanceof NodeSelection && (sel.node.type.name === 'pqButton' || sel.node.type.name === 'pqSpacer')) {
    return { pos: sel.from, node: sel.node, type: sel.node.type.name as PageBlockType };
  }
  const $from = sel.$from;
  for (let d = $from.depth; d > 0; d--) {
    const n = $from.node(d);
    if ((CONTAINERS as readonly string[]).includes(n.type.name)) return { pos: $from.before(d), node: n, type: n.type.name as PageBlockType };
  }
  return null;
}

export function setPageAttrs(state: EditorState, dispatch: (tr: Transaction) => void, target: PageTarget, patch: Record<string, string>) {
  dispatch(state.tr.setNodeMarkup(target.pos, undefined, normalizePageBlock(target.type, { ...target.node.attrs, ...patch })));
}

/** 단 비율 바꾸기 — 단 수가 늘면 빈 단을 붙이고, 줄면 남는 단의 내용을 마지막 단 뒤에 옮긴다(버리지 않는다) */
export function setColumnsRatio(state: EditorState, dispatch: (tr: Transaction) => void, target: PageTarget, ratio: string) {
  if (target.type !== 'pqColumns') return;
  const want = columnCount(ratio);
  const cols: PMNode[] = [];
  target.node.forEach((c) => cols.push(c));
  const { schema } = state;
  let next = cols;
  if (want > cols.length) next = [...cols, ...Array.from({ length: want - cols.length }, () => schema.nodes.pqColumn.create(null, [para(schema)]))];
  else if (want < cols.length) {
    const keep = cols.slice(0, want);
    const extra: PMNode[] = [];
    cols.slice(want).forEach((c) => c.forEach((ch) => extra.push(ch)));
    const last = keep[keep.length - 1];
    keep[keep.length - 1] = last.copy(last.content.append(Fragment.from(extra)));
    next = keep;
  }
  const node = schema.nodes.pqColumns.create({ ratio }, next);
  const tr = state.tr.replaceWith(target.pos, target.pos + target.node.nodeSize, node);
  // 커서를 바꾼 단 묶음 안에 둔다 — 밖으로 밀리면 블록 도구줄이 사라져 이어서 고칠 수 없다
  tr.setSelection(TextSelection.near(tr.doc.resolve(target.pos + 2)));
  dispatch(tr);
}

/** 같은 상자 안에서 위·아래 이웃과 자리 바꾸기 */
export function movePageBlock(state: EditorState, dispatch: (tr: Transaction) => void, target: PageTarget, dir: -1 | 1): boolean {
  const $pos = state.doc.resolve(target.pos);
  const parent = $pos.parent;
  const idx = $pos.index();
  const size = target.node.nodeSize;
  if (dir < 0) {
    if (idx === 0) return false;
    const prev = parent.child(idx - 1);
    const tr = state.tr.delete(target.pos, target.pos + size).insert(target.pos - prev.nodeSize, target.node);
    reselect(tr, target.pos - prev.nodeSize, target.node);
    dispatch(tr.scrollIntoView());
    return true;
  }
  if (idx >= parent.childCount - 1) return false;
  const next = parent.child(idx + 1);
  const tr = state.tr.delete(target.pos, target.pos + size).insert(target.pos + next.nodeSize, target.node);
  reselect(tr, target.pos + next.nodeSize, target.node);
  dispatch(tr.scrollIntoView());
  return true;
}
function reselect(tr: Transaction, pos: number, node: PMNode) {
  if (node.isAtom) tr.setSelection(NodeSelection.create(tr.doc, pos));
  else tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1)));
}

/** 블록 바로 위·아래에 빈 줄 — 상자에서 나가는 길(폰은 Gapcursor 를 못 쓴다, Fable 5) */
export function insertLineBeside(state: EditorState, dispatch: (tr: Transaction) => void, target: PageTarget, where: 'before' | 'after') {
  const pos = where === 'before' ? target.pos : target.pos + target.node.nodeSize;
  const tr = state.tr.insert(pos, para(state.schema));
  tr.setSelection(TextSelection.create(tr.doc, pos + 1));
  dispatch(tr.scrollIntoView());
}

/** 블록 풀기 — 상자만 없애고 안의 글은 그 자리에 남긴다 */
export function unwrapPageBlock(state: EditorState, dispatch: (tr: Transaction) => void, target: PageTarget): boolean {
  if (target.node.isAtom) return false;
  const inner: PMNode[] = [];
  if (target.type === 'pqColumns') target.node.forEach((col) => col.forEach((ch) => inner.push(ch)));
  else target.node.forEach((ch) => inner.push(ch));
  const $pos = state.doc.resolve(target.pos);
  const parent = $pos.parent;
  const idx = $pos.index();
  const frag = Fragment.from(inner);
  if (!parent.canReplace(idx, idx + 1, frag)) return false;
  const tr = state.tr.replaceWith(target.pos, target.pos + target.node.nodeSize, frag);
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(target.pos + 1, tr.doc.content.size))));
  dispatch(tr.scrollIntoView());
  return true;
}

/** 지우기 — 상자의 마지막 하나면 빈 문단으로 바꿔 상자가 비지 않게 */
export function deletePageBlock(state: EditorState, dispatch: (tr: Transaction) => void, target: PageTarget) {
  const $pos = state.doc.resolve(target.pos);
  const end = target.pos + target.node.nodeSize;
  const tr = $pos.parent.childCount === 1
    ? state.tr.replaceWith(target.pos, end, para(state.schema))
    : state.tr.delete(target.pos, end);
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(target.pos, tr.doc.content.size))));
  dispatch(tr.scrollIntoView());
}

/** 편집기에서만 — 빈 단·여백이 보이게, 선택 테두리, 버튼 고치기 */
export const pageBlockEditorCss = css`
  & .ProseMirror[contenteditable='true'] [data-pq-column] { outline: 1px dashed #CBD5E1; outline-offset: 6px; border-radius: 2px; }
  & .ProseMirror[contenteditable='true'] [data-pq-section][data-tone="none"] { outline: 1px dashed #CBD5E1; outline-offset: 4px; }
  & .ProseMirror[contenteditable='true'] [data-pq-spacer] { background: repeating-linear-gradient(45deg, transparent 0 6px, #F1F5F9 6px 12px); border-radius: 4px; cursor: pointer; }
  & .ProseMirror[contenteditable='true'] [data-pq-button],
  & .ProseMirror[contenteditable='true'] [data-pq-spacer] { position: relative; }
  & .ProseMirror[contenteditable='true'] [data-pq-button].ProseMirror-selectednode,
  & .ProseMirror[contenteditable='true'] [data-pq-spacer].ProseMirror-selectednode { outline: 2px solid #0D9488; outline-offset: 2px; }
  & .pq-btn-nolink { margin-left: 8px; font-size: 0.75rem; color: #B45309; font-style: normal; }
  & .pq-btn-edit {
    margin-left: 8px; vertical-align: middle; height: 32px; padding: 0 10px; border-radius: 6px; border: 1px solid #CBD5E1;
    background: #fff; color: #0F172A; font-size: 0.75rem; font-weight: 700; cursor: pointer; opacity: 0; transition: opacity 0.15s;
  }
  & [data-pq-button]:hover .pq-btn-edit, & [data-pq-button].ProseMirror-selectednode .pq-btn-edit, & .pq-btn-edit:focus-visible { opacity: 1; }
  @media (hover: none) { & .pq-btn-edit { opacity: 1; } }
`;
