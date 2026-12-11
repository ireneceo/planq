// 서명란 — 문서 본문 안의 «여기에 서명이 들어간다» 자리 (2026-09-22).
//
// Irene: *"문서에 서명이 어떻게 나오는지 알 수 없어서 서명란을 입력하게 된다고 했는데"*
//   여태 서명은 signature_requests 에만 저장되고 문서·공유 링크·PDF 어디에도 나오지 않았다.
//   서명하는 사람도 자기 서명이 문서의 어디에 들어가는지 알 수 없었다.
//
// 계약 (설계 docs/SIGNATURE_FIELD_DESIGN.md):
//   · 속성은 셋뿐 — slot(칸 번호 1·2…) · label(보이는 이름) · party('us' 보내는 쪽 | 'them' 받는 쪽)
//   · **이름표 기본값은 «보내는 쪽»/«받는 쪽»** (갑·을 아님 — Irene 2026-09-22)
//   · 저장 형태는 `<div data-signature-field data-slot data-party>` — 서버(pdfTemplates.nodeToHtml)와
//     공유 페이지가 **같은 표시**를 그린다. 세 곳이 각자 그리면 반드시 갈라진다.
//   · 서명된 뒤의 이미지·이름·일시는 **문서에 저장하지 않는다.** 문서에는 자리만 있고,
//     값은 signature_requests 에서 와 그려진다(서명본은 고정본 + 서명의 합).
import { Node, mergeAttributes } from '@tiptap/core';
import { css } from 'styled-components';

/** 편집 화면의 서명 항목 모양 (2026-10-05) — 여태 모양이 없어 평범한 글자 두 줄로 보였다(Irene: «편집 들어가도 안나오는데»).
 *  PostEditor 의 Body 가 이것을 얹는다. 노드와 모양을 한 파일에 둔다. */
export const signatureFieldEditorCss = css`
  & .pq-sig-field {
    border: 1.5px dashed #14B8A6; border-radius: 8px; background: #F0FDFA;
    padding: 8px 12px; margin: 8px 0; max-width: 360px; cursor: grab;
  }
  & .pq-sig-field.ProseMirror-selectednode { outline: 2px solid #0D9488; outline-offset: 2px; }
  & .pq-sig-field-label { font-size: 0.75rem; font-weight: 700; color: #0F766E; }
  & .pq-sig-field-line { margin-top: 6px; padding-top: 22px; border-bottom: 1px solid #99F6E4; color: #94A3B8; font-size: 0.75rem; }
  & .pq-sig-field.pq-sig-field-inline { display: inline-block; padding: 4px 10px; margin: 4px 0; }
  & .pq-sig-field.pq-sig-field-inline .pq-sig-field-line { display: none; }
`;

export type SignatureItem = 'sign' | 'date' | 'name';
export interface SignatureFieldAttrs {
  slot: number;
  label: string | null;
  party: 'us' | 'them';
  /** 2026-10-05 서명 항목 — sign(그리기·이미지, 사인·스탬프) | date(서명일 자동) | name(이름 자동). 없으면 sign */
  item: SignatureItem;
  /** 2026-10-16 서명 칸 이름(«사인»·«회사 스탬프») — 한 사람에게 서명 칸이 둘 이상이면 이것으로 구별한다. sign 칸만 */
  caption?: string | null;
  /** 2026-12-11 서명자 명단 칸 — 칸 1개가 보낼 때 정한 사람 수만큼 줄로 자란다(docs/SIGN_GROUP_DESIGN.md). sign 칸만 */
  group?: boolean;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    signatureField: {
      insertSignatureField: (attrs?: Partial<SignatureFieldAttrs>) => ReturnType;
    };
  }
}

export const SIGNATURE_FIELD_TAG = 'div[data-signature-field]';

/** 칸 번호 글자 — ①~⑳, 넘으면 (21). 편집기·요청 창·메뉴가 같이 쓴다 */
const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫', '⑬', '⑭', '⑮', '⑯', '⑰', '⑱', '⑲', '⑳'];
export function circledNo(n: number): string { return CIRCLED[n - 1] || `(${n})`; }

export interface SignatureFieldOptions {
  /** 화면 문구는 밖에서 준다 — 확장 안에 글자를 박으면 i18n 을 벗어난다(PostEditor 가 t() 로 넘긴다) */
  labels: { us: string; them: string; empty: string; sign?: string; date?: string; name?: string; roster?: string; rosterEmpty?: string };
}

export const SignatureField = Node.create<SignatureFieldOptions>({
  name: 'signatureField',

  addOptions() {
    return { labels: { us: 'Sender', them: 'Recipient', empty: 'Signature' } };
  },
  group: 'block',
  atom: true,         // 안을 편집하지 않는다 — 자리만 잡는 블록
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      slot: {
        default: 1,
        parseHTML: (el: HTMLElement) => Number(el.getAttribute('data-slot') || 1) || 1,
        renderHTML: (attrs: { slot?: number }) => ({ 'data-slot': String(attrs.slot ?? 1) }),
      },
      label: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-label'),
        renderHTML: (attrs: { label?: string | null }) => (attrs.label ? { 'data-label': attrs.label } : {}),
      },
      party: {
        default: 'them',
        parseHTML: (el: HTMLElement) => (el.getAttribute('data-party') === 'us' ? 'us' : 'them'),
        renderHTML: (attrs: { party?: string }) => ({ 'data-party': attrs.party === 'us' ? 'us' : 'them' }),
      },
      item: {
        default: 'sign',
        parseHTML: (el: HTMLElement) => { const v = el.getAttribute('data-item'); return v === 'date' || v === 'name' ? v : 'sign'; },
        // sign 은 쓰지 않는다 — 옛 문서와 바이트가 같아야 옛 서명본·고정본 지문이 그대로다
        renderHTML: (attrs: { item?: string }) => (attrs.item === 'date' || attrs.item === 'name' ? { 'data-item': attrs.item } : {}),
      },
      // 칸 이름 — 없으면 쓰지 않는다(옛 문서와 바이트가 같아야 한다)
      caption: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-caption'),
        renderHTML: (attrs: { caption?: string | null }) => (attrs.caption ? { 'data-caption': attrs.caption } : {}),
      },
      // 서명자 명단 — 없으면 쓰지 않는다(옛 문서와 바이트가 같아야 한다)
      group: {
        default: false,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-group') === '1',
        renderHTML: (attrs: { group?: boolean }) => (attrs.group ? { 'data-group': '1' } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: SIGNATURE_FIELD_TAG }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-signature-field': '' })];
  },

  addCommands() {
    return {
      insertSignatureField: (attrs = {}) => ({ commands }) => commands.insertContent({
        type: this.name,
        attrs: { slot: attrs.slot ?? 1, label: attrs.label ?? null, party: attrs.party ?? 'them', item: attrs.item ?? 'sign', ...(attrs.caption ? { caption: attrs.caption } : {}), ...(attrs.group ? { group: true } : {}) },
      }),
    };
  },

  // 편집 중 표시 — 빈 서명란(이름표 + 점선). 서명된 값은 읽기 화면에서 그린다.
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('div');
      dom.className = 'pq-sig-field';
      dom.setAttribute('data-signature-field', '');
      dom.setAttribute('data-slot', String(node.attrs.slot ?? 1));
      dom.setAttribute('data-party', node.attrs.party === 'us' ? 'us' : 'them');
      if (node.attrs.label) dom.setAttribute('data-label', String(node.attrs.label));
      const item = node.attrs.item === 'date' || node.attrs.item === 'name' ? node.attrs.item : 'sign';
      if (item !== 'sign') { dom.setAttribute('data-item', item); dom.classList.add('pq-sig-field-inline'); }
      const cap = document.createElement('div');
      cap.className = 'pq-sig-field-label';
      const L = this.options.labels;
      // «① 서명 · 가맹본부» — 번호로 누구의 칸인지, 종류로 무엇이 들어가는지 바로 보인다
      const kind = item === 'date' ? (L.date || 'Date') : item === 'name' ? (L.name || 'Name') : (L.sign || L.empty);
      const who = node.attrs.label || (node.attrs.party === 'us' ? L.us : L.them);
      const circled = circledNo(Number(node.attrs.slot) || 1);
      // 칸 이름이 있으면 «① 회사 스탬프 · 가맹본부» — 종류 대신 무엇을 넣을지 말한다
      const caption = item === 'sign' && node.attrs.caption ? String(node.attrs.caption) : null;
      const roster = item === 'sign' && !!node.attrs.group;
      cap.textContent = roster
        ? `${circled} ${node.attrs.label || L.roster || 'Signer list'}`
        : item === 'sign' ? `${circled} ${caption || kind} · ${who}` : `${circled} ${kind}`;
      const line = document.createElement('div');
      line.className = 'pq-sig-field-line';
      line.textContent = roster ? (L.rosterEmpty || '') : item === 'sign' ? this.options.labels.empty : '';
      if (roster) dom.setAttribute('data-group', '1');
      dom.appendChild(cap);
      dom.appendChild(line);
      return { dom };
    };
  },
});

/**
 * 편집기에 끼울 확장 — 라벨은 화면 언어로 채운다.
 * PostEditor 안에서 `configure` 를 직접 부르지 않는다(라벨 키를 아는 곳이 둘이 되면 갈라진다).
 */
export function signatureFieldExtension(t: (k: string, o?: Record<string, unknown>) => unknown) {
  return SignatureField.configure({
    labels: {
      us: t('editor.sigFieldUs', { defaultValue: '보내는 쪽' }) as string,
      them: t('editor.sigFieldThem', { defaultValue: '받는 쪽' }) as string,
      empty: t('editor.sigFieldEmpty', { defaultValue: '서명란' }) as string,
      sign: t('editor.sigItemSign', { defaultValue: '서명' }) as string,
      date: t('editor.sigItemDate', { defaultValue: '서명일' }) as string,
      name: t('editor.sigItemName', { defaultValue: '이름' }) as string,
      roster: t('sign.spots.rosterName', { defaultValue: '서명자 명단' }) as string,
      rosterEmpty: t('editor.sigRosterEmpty', { defaultValue: '서명자 명단 — 보낼 때 정한 사람 수만큼 줄이 생겨요' }) as string,
    },
  });
}

export default SignatureField;
