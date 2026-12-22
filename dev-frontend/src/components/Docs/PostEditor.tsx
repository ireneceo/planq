// Tiptap 기반 리치텍스트 에디터 — 문서 편집용
// 툴바: Bold/Italic/Strike · H1~H3 · List · Link · Code · Quote · Image
// 이미지: 툴바 버튼 / 드래그앤드롭 / 클립보드 붙여넣기 지원
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useEditor, EditorContent } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import { TrailingNode } from '@tiptap/extensions';
import Link from '@tiptap/extension-link';
import { signatureFieldExtension, signatureFieldEditorCss } from './SignatureField';
import EditorSignatureButton from './EditorSignatureButton';
import { ResizableImage } from './ResizableImage';
import { resizableImageCss } from './resizableImageStyles';
import { PqTable } from './pqTable';
import { pqTableCss } from '../../styles/pqTableCss';
import { TableRow } from '@tiptap/extension-table-row';
import { PqTableCell, PqTableHeader } from './editorTableCellFill';   // 칸·열·행 채우기 색(2026-10-12)
import TableBubbleMenu from './TableBubbleMenu';
import { ChartBlock, chartBlockCss } from './ChartBlock';   // 차트 블록(2026-11-16, docs/DOC_CHART_BLOCK_DESIGN.md)
import ChartEditorModal from './ChartEditorModal';
// 페이지 블록(2026-11-30, docs/DOC_PAGE_BLOCKS_DESIGN.md) — 색 구역·단·카드·버튼·여백. 문서 스키마도 여기서 같이 온다
import { pageBlockExtensions, pageBlockEditorCss } from './PageBlocks';
import { repairPageDoc } from './pageBlockApi';   // API·AI 로 들어온 깨진 블록 구조가 편집기를 죽이지 않게(Fable 검증 2026-11-30)
import PageBlockMenu from './PageBlockMenu';
import PageBlockBubble from './PageBlockBubble';
import PageButtonModal from './PageButtonModal';
import type { ChartData } from './chartData';
import { openEditorLinkForm } from '../Common/AppContextMenu';   // 표 손잡이 → 행·열·칸 색 메뉴(2026-10-12)
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import TextAlign from '@tiptap/extension-text-align';
import { handleMarkdownPaste } from '../../utils/markdownPaste';
import { MarkdownShortcutFix } from './editorMarkdownShortcut';   // 모바일 한글 자판에서 «# »·«- » 변환(2026-10-24)
import { createLowlight, common } from 'lowlight';
import { apiFetch } from '../../contexts/AuthContext';
import { LightboxWrapper } from '../Common/ImageLightbox';
import { codeBlockNodeView } from '../Common/CodeBlockNodeView';
import { checklistExtensions, checklistEditorCss } from './editorChecklist';   // 할 일 목록(동그라미 체크 + 가운데 줄)
import { FindReplace, findReplaceEditorCss } from './editorFindReplace';   // 찾기·바꾸기(2026-10-08)
import FindReplaceBar from './FindReplaceBar';
import TextStyleButton from './TextStyleButton';
import EditorOutlineButton from './EditorOutlineButton';   // 편집 중 목차·글자 수(2026-10-29)
import EditorInsertDocButton from './EditorInsertDocButton';   // 다른 문서 복사해 넣기(2026-10-29)
import { toolbarScrollCss, useToolbarHScroll, ToolbarEdgeArrow } from '../Common/editorToolbarScroll';   // 글자색·배경·크기(2026-10-11 — 문서 안 표 포함)
import { textStyleExtensions, currentTextStyleKeys, applyTextStyle, stripForeignTextStyle } from './editorTextStyle';
import { clipboardPlainText } from '../../utils/clipboardPlainText';
import { isComposingEvent } from '../../utils/imeKey';
import { prepPastedHtml, htmlCarriesContent, hasDataImage, uploadDataImages } from '../../utils/pasteRich';   // 글+그림+영상 한꺼번에 붙이기(2026-11-04)

// 사이클 N+16 — 노션 스타일 코드 블록. lowlight + common 언어팩 (30개+: js/ts/python/go/rust/sql/bash 등).
const lowlight = createLowlight(common);

// #363 정렬 버튼 — 아이콘은 텍스트 줄을 형상화한 SVG (이모지 금지 규칙).
const alignIcon = (lines: Array<[number, number]>) => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden focusable="false">
    {lines.map(([x, w], i) => (
      <rect key={i} x={x} y={2 + i * 3.2} width={w} height="1.6" rx="0.8" fill="currentColor" />
    ))}
  </svg>
);
const ALIGNS = [
  { key: 'left', icon: alignIcon([[2, 12], [2, 8], [2, 12], [2, 6]]) },
  { key: 'center', icon: alignIcon([[2, 12], [4, 8], [2, 12], [5, 6]]) },
  { key: 'right', icon: alignIcon([[2, 12], [6, 8], [2, 12], [8, 6]]) },
] as const;
const PqCodeBlock = CodeBlockLowlight.configure({ lowlight, defaultLanguage: 'plaintext' })
  .extend({ addNodeView: codeBlockNodeView });

interface Props {
  value: unknown | null;         // Tiptap JSON
  onChange: (json: unknown) => void;
  /**
   * 에디터가 준비된 직후 **한 번** — 이 값이 곧 "고치지 않은 상태" 의 에디터 표현이다.
   *   에디터는 스키마 기본값(TextAlign 의 textAlign:null 등)을 붙이므로 서버가 준 값과 다르다.
   *   그 차이를 변경으로 세면 **열기만 해도 저장이 나간다**. onCreate 는 사용자 입력보다
   *   반드시 먼저 오므로, 포커스 같은 추측치로 가릴 필요가 없다(2026-09-05).
   */
  onReady?: (json: unknown) => void;
  placeholder?: string;
  editable?: boolean;
  businessId?: number;           // 사이클 N+9 — 이미지 업로드 시 File 테이블 등록용
  projectId?: number;            // 운영 #378 — 프로젝트 문서면 그 이미지도 프로젝트 파일이어야 한다
  borderless?: boolean;          // 사이클 N+9 — 공유 미리보기 등에서 외곽 박스 제거 (이중 박스 회피)
  compact?: boolean;             // 사이클 N+17 — 메모 popup 같은 좁은 컨테이너 용. toolbar 한 줄 + 가로 스크롤 + min-height 축소.
  longForm?: boolean;            // 2026-10-29 — 문서 본문 편집: 툴바 맨 앞 «목차» + «문서 넣기»(긴 글·여러 사람 글 합치기). 설명칸·메모에는 안 붙인다
}

async function uploadEditorImage(file: File, businessId?: number, projectId?: number): Promise<string | null> {
  const fd = new FormData();
  fd.append('file', file);
  if (businessId) fd.append('business_id', String(businessId));
  // 운영 #378 — 이걸 안 보내면 File 행이 project_id NULL 로 저장돼 '프로젝트 > 파일' 에서 영영 안 보인다.
  if (projectId) fd.append('project_id', String(projectId));
  const r = await apiFetch('/api/posts/editor-image', { method: 'POST', body: fd });
  const j = await r.json();
  if (!j.success) return null;
  return j.data.url as string;
}



const PostEditor: React.FC<Props> = ({ value, onChange, onReady, placeholder, editable = true, businessId, projectId, borderless = false, compact = false, longForm = false }) => {
  const { t } = useTranslation('qdocs');
  const fileRef = useRef<HTMLInputElement>(null);
  const tbScroll = useToolbarHScroll();   // 툴바 한 줄 가로 밀기 — ‹ › 와 휠
  // 찾기·바꾸기 막대 — 편집 중에만. focusSignal 은 열린 채 ⌘F 를 다시 눌렀을 때 검색칸으로 돌아가게 한다.
  const [find, setFind] = useState<{ open: boolean; replace: boolean; initial: string; signal: number }>(
    { open: false, replace: false, initial: '', signal: 0 });

  // useEditor 옵션은 생성 시점 값으로 굳는다 — 최신 콜백을 ref 로 붙든다.
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  // 차트 창 — insert(커서 자리 · 또는 표 아래 insertAt) / edit(그 차트 pos)
  const [chartModal, setChartModal] = useState<{ mode: 'insert' | 'edit'; pos?: number; insertAt?: number; initial: ChartData | null } | null>(null);
  const openChartEditRef = useRef<(pos: number, chart: ChartData) => void>(() => {});
  openChartEditRef.current = (pos, chart) => setChartModal({ mode: 'edit', pos, initial: chart });
  // 버튼 블록 고치기 창 — 그 버튼 pos
  const [buttonModal, setButtonModal] = useState<{ pos: number; initial: Record<string, string> } | null>(null);
  const openButtonEditRef = useRef<(pos: number, attrs: Record<string, string>) => void>(() => {});
  openButtonEditRef.current = (pos, attrs) => setButtonModal({ pos, initial: attrs });
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        // TipTap v3 StarterKit 가 Link 를 자체 포함 → 별도 Link 와 mark 중복. SK 의 Link 비활성 (콘솔: "Duplicate extension names found: ['link']")
        link: false,
        // 사이클 N+16 — 노션 스타일 코드 블록을 CodeBlockLowlight 로 교체.
        codeBlock: false,
        // 문서 내용식은 페이지 블록 쪽 Document 가 정한다(보기 변환기 postContentHtml 과 같은 한 벌 — Fable 1)
        document: false,
      }),
      ...pageBlockExtensions({
        onEdit: editable ? (pos, attrs) => openButtonEditRef.current(pos, attrs) : undefined,
        labels: { edit: t('editor.page.button.edit') as string, noLink: t('editor.page.button.noLink') as string },
      }),
      PqCodeBlock,
      // ★ 2026-09-17 (Irene #420: *"문서편집할 때 코드기능에 사이에 더 넣거나 내용을 추가하거나
      //   다른 코드기능 또 넣고 싶어서 방법이 없어. 커서도 안들어가고 아래에 추가하기도 안되고"*)
      //   `codeBlock`·`table` 은 **텍스트블록/격리 노드**라 Gapcursor 가 안 뜬다. 그래서 문서의
      //   **마지막**이 코드블록이면 그 아래에 클릭할 자리가 아예 없어 더 쓸 수가 없었다.
      //   TrailingNode 가 끝에 빈 문단을 하나 유지한다. (블록 **사이**는 CodeBlockNodeView 의
      //   삽입 손잡이가 담당한다 — 둘이 한 벌이다.)
      TrailingNode,
      Placeholder.configure({ placeholder: placeholder || t('editor.placeholder', { defaultValue: '본문을 작성하세요…' }) }),
      Link.configure({ openOnClick: false, HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' } }),
      ResizableImage.configure({ inline: false, allowBase64: false, HTMLAttributes: { class: 'editor-image' } }),
      // 서명란 — 문서 안의 «여기에 서명이 들어간다» 자리. 문구는 여기서 t() 로 넣는다(확장 안에 글자를 박지 않는다).
      signatureFieldExtension(t),
      // 차트 블록 — 데이터만 저장, 그림은 서버와 같은 함수(chartData). 읽기 전용이면 [차트 고치기] 를 그리지 않는다
      ChartBlock.configure({
        onEdit: editable ? (pos, chart) => openChartEditRef.current(pos, chart) : undefined,
        labels: { edit: t('editor.chart.editBtn', '차트 고치기') as string },
      }),
      // #363 — 정렬(좌/가운데/우). 문단과 제목에만 적용한다.
      //   목록·인용·코드블록은 정렬을 걸면 구조가 깨져 보이므로 대상에서 뺀다.
      //   렌더는 style="text-align:..." — 저장 JSON 에 textAlign attr 로 들어간다.
      TextAlign.configure({ types: ['heading', 'paragraph'], defaultAlignment: null }),
      PqTable.configure({ HTMLAttributes: { class: 'editor-table' } }),   // 표시 기준 한 벌 — pqTable.ts 머리말
      TableRow,
      PqTableHeader, PqTableCell, ...checklistExtensions,
      FindReplace, ...textStyleExtensions, MarkdownShortcutFix,
    ],
    content: repairPageDoc(value) as any,
    editable,
    // ★ `editor.isFocused` 로 "사람이 친 것" 을 가리려 하지 말 것 — TipTap 의 focus() 는
    //   rAF 로 지연돼(@tiptap/core) 툴바 클릭이 isFocused=false 로 도착한다. 그것으로 거르면
    //   툴바로만 한 편집이 통째로 유실된다(2026-09-05 Fable 실측, 데스크탑 Chrome/Firefox/Edge).
    onCreate: ({ editor }) => onReadyRef.current?.(editor.getJSON()),
    onUpdate: ({ editor }) => onChange(editor.getJSON()),
    editorProps: {
      // 바깥 글의 색·크기는 걷는다(우리 문서끼리 복사는 유지) · 지연 로딩 그림·영상 링크는 pasteRich 가 다듬는다
      transformPastedHTML: (html) => stripForeignTextStyle(prepPastedHtml(html)),
      clipboardTextSerializer: clipboardPlainText,   // 평문 복사 = 화면 줄 그대로(줄마다 빈 줄 끼지 않게)
      handlePaste: (view, event) => {
        // ★ #337 — 엑셀·구글시트·웹 표를 복사하면 클립보드에 **표(text/html)와 그림(image/png)이 같이** 담긴다.
        //   아래 이미지 분기가 무조건 먼저 돌아서, 표를 붙여넣으면 그림으로 박혀 편집이 불가능해졌다
        //   (운영 신고: "엑셀을 복사해서 붙이면 왜 이미지로 들어가? 표로 들어가야 하는 거 아니야?").
        //   표가 들어있으면 이미지 분기를 건너뛴다 → markdownPaste 가 false 를 돌려주고
        //   ProseMirror 기본 HTML 파서가 <table> 을 진짜 표 노드로 만든다(Table 확장 등록되어 있음).
        //   웹페이지의 이미지 복사(html 에 <img> 만 있는 경우)는 영향 없다 — <table> 이 있을 때만 양보한다.
        // ★ #304 — 코드 블록 안에서는 **어떤 변환도 하지 않는다.**
        //   여태 markdownPaste 가 먼저 돌아서, 붙여넣은 소스의 들여쓰기(4칸)를 마크다운의
        //   "들여쓰기 코드블록" 으로 읽고 조각조각 잘랐다 → 코드박스가 여러 개로 쪼개짐
        //   (운영 신고: "붙이기 한 건 하나의 코드박스에 다 들어가야 하는데 코드박스가 다 나눠져").
        //   false 를 돌려주면 ProseMirror 기본 동작이 줄바꿈을 유지한 채 그대로 넣는다.
        try {
          const { $from } = view.state.selection;
          if ($from.parent.type.name === 'codeBlock') return false;
        } catch { /* 선택 영역을 못 읽으면 아래 기본 경로로 */ }

        const pastedHtml = event.clipboardData?.getData('text/html') || '';
        const hasTable = /<table[\s>]/i.test(pastedHtml);
        // ★ 2026-11-04 — 글·그림이 같이 온 html 이면 그림 파일보다 html 이 우선이다(utils/pasteRich 머리말).
        //   여태 그림 파일 하나만 넣고 글을 통째로 버렸다. 그림 «한 장만» 복사한 경우만 파일 경로를 탄다.
        const htmlFirst = hasTable || htmlCarriesContent(pastedHtml);

        // 1) 이미지 붙여넣기 — 그림만 복사했을 때(표·글이 같이 온 경우는 제외). 여러 장이면 전부.
        const files = htmlFirst ? [] : Array.from(event.clipboardData?.files || []).filter(f => f.type.startsWith('image/'));
        if (files.length) {
          event.preventDefault();
          (async () => {
            for (const f of files) {
              const url = await uploadEditorImage(f, businessId, projectId);
              if (url && editor) editor.chain().focus().setImage({ src: url }).run();
            }
          })();
          return true;
        }
        // 2) 운영 #342 — "다른 웹이나 편집툴, 노션 같은 곳에서 복사를 하면 이미지는 미리보기 형태로
        //    제대로 안붙어."
        //
        //    원인: 노션·워드·웹페이지는 클립보드 HTML 안에 이미지를 `data:image/...;base64,...` 로
        //    싣는다. 그런데 Image 확장이 `allowBase64: false` 라 그 <img> 를 **통째로 버린다**
        //    → 글은 붙는데 그림만 사라진다.
        //
        //    ★ allowBase64 를 켜는 것은 오답이다. 수 MB 짜리 base64 가 content_json 에 그대로 박혀
        //      문서가 무거워지고, 메일 전달 때 본문이 사라지던 사고(자리표시자 치환)와 같은 계열의
        //      문제를 다시 만든다. **붙여넣는 순간 우리 스토리지로 올려 URL 로 바꾼다.**
        //    ★ 서버가 원격 URL 을 대신 가져오는 방식(외부 이미지 재호스팅)은 여기 넣지 않는다 —
        //      임의 URL fetch 는 SSRF 표면이라 별도 설계가 필요하다. https 원격 이미지는 CSP 가
        //      이미 허용하므로 지금도 그대로 보인다(원본이 사라지면 같이 사라진다는 한계는 남는다).
        //    ★ insertContent 는 transformPastedHTML 을 거치지 않는다 — 같은 다듬기를 직접 먼저 한다.
        const prepped = stripForeignTextStyle(prepPastedHtml(pastedHtml));
        if (hasDataImage(prepped)) {
          event.preventDefault();
          (async () => {
            const { html, replaced } = await uploadDataImages(prepped, (f) => uploadEditorImage(f, businessId, projectId));
            // 한 장도 못 올렸으면 종전 동작(그림 없이 글만)으로 떨어진다 — 회귀는 만들지 않는다.
            editor?.chain().focus().insertContent(replaced ? html : prepped).run();
          })();
          return true;
        }

        // 3) 마크다운 텍스트 붙여넣기 → 제목·표·목록으로 변환 (#151)
        return handleMarkdownPaste(view, event);
      },
      handleDrop: (_view, event) => {
        const files = event.dataTransfer?.files;
        if (!files || files.length === 0) return false;
        const imgs = Array.from(files).filter(f => f.type.startsWith('image/'));
        if (imgs.length === 0) return false;
        event.preventDefault();
        (async () => {
          for (const f of imgs) {
            const url = await uploadEditorImage(f, businessId, projectId);
            if (url && editor) editor.chain().focus().setImage({ src: url }).run();
          }
        })();
        return true;
      }
    }
  });

  const onPickImage = useCallback(() => fileRef.current?.click(), []);
  const onImageInput = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    for (const f of Array.from(files)) {
      // 운영 #378 — 여기만 businessId 를 안 넘겨 **legacy fallback(파일 저장만, DB 행 없음)** 으로
      //   빠지고 있었다. 툴바의 이미지 넣기 버튼이 가장 일반적인 경로인데, 그 경로로 넣은 이미지는
      //   Q File 어디에도 안 남고 공유·용량 관리도 안 됐다 (memory: 인라인 자료 = File 등록).
      const url = await uploadEditorImage(f, businessId, projectId);
      if (url && editor) editor.chain().focus().setImage({ src: url }).run();
    }
    e.target.value = '';
  }, [editor, businessId, projectId]);

  // ★ isDestroyed — 처음 그리고 효과가 돌기까지 1ms 넘게 걸리면 TipTap(useEditor)이 그 편집기를 없애고 새로 만든다.
  //   이 효과는 그릴 때 붙든 옛 편집기를 보므로 거르지 않으면 «reading 'commands' of null» 로 화면이 죽는다
  //   (3.35 부터, Q note «새 메모» 밤 순찰 2026-12-21). 새 편집기로 다시 그려질 때 이 효과가 또 돈다.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const current = editor.getJSON();
    const next = repairPageDoc(value);
    if (JSON.stringify(current) !== JSON.stringify(next)) {
      editor.commands.setContent((next as any) || '', { emitUpdate: false });
    }
  }, [value, editor]);

  useEffect(() => {
    // 잠금/해제는 내용 변경이 아니다 — false 를 안 주면 'update' 가 나가 onChange(=저장 대기)가 불린다(RichEditor 와 같은 이유)
    if (editor && !editor.isDestroyed) editor.setEditable(editable, false);
  }, [editable, editor]);

  // 보기 모드로 바뀌면 막대를 닫는다(칠한 자리도 막대가 닫히며 지운다)
  useEffect(() => {
    if (!editable) setFind((f) => (f.open ? { ...f, open: false } : f));
  }, [editable]);

  const openFind = useCallback((replace: boolean) => {
    if (!editor) return;
    // 한 줄 안에서 고른 글이 있으면 그것으로 시작한다(워드·구글 문서와 같다)
    const { from, to, empty } = editor.state.selection;
    const picked = empty ? '' : editor.state.doc.textBetween(from, to, '\n');
    const initial = picked && !picked.includes('\n') && picked.length <= 200 ? picked : '';
    setFind((f) => ({ open: true, replace: replace || (f.open && f.replace), initial, signal: f.signal + 1 }));
  }, [editor]);
  const closeFind = useCallback(() => {
    setFind((f) => ({ ...f, open: false }));
    editor?.commands.focus();
  }, [editor]);


  if (!editor) return null;

  const isActive = (name: string, attrs?: Record<string, unknown>) => editor.isActive(name, attrs);

  // N+49 hotfix — wrapper 빈 영역 클릭 시 editor 끝으로 focus. ProseMirror DOM 안 클릭은 자동.
  // 사용자 호소: "빈 노트/문서 에디터 어디 클릭해도 커서 진입 가능"
  // ⌘/Ctrl+F 찾기 · ⌘⇧H(맥) / Ctrl+H 바꾸기 — 편집기 안(본문·툴바·막대)에 포커스가 있을 때만 가로챈다.
  //   그 밖에서는 브라우저 찾기를 그대로 둔다.
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!editable || isComposingEvent(e)) return;
    const mod = e.metaKey || e.ctrlKey;
    if (!mod || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'f' && !e.shiftKey) { e.preventDefault(); openFind(false); return; }
    const isMac = /Mac|iP(hone|ad|od)/.test(navigator.platform || navigator.userAgent);
    if (k === 'h' && (isMac ? (e.metaKey && e.shiftKey) : (e.ctrlKey && !e.shiftKey))) { e.preventDefault(); openFind(true); }
  };

  const handleWrapperClick = (e: React.MouseEvent) => {
    if (!editable || !editor) return;
    const targetEl = e.target as HTMLElement;
    if (targetEl.closest('.ProseMirror')) return;
    // 툴바·버튼·링크 클릭은 커서 하이재킹 대상 아님
    if (targetEl.closest('button, a, input, select, textarea, [role="button"]')) return;
    // 드래그로 텍스트 선택한 직후엔 커서를 끝으로 뺏지 않는다(선택 유지).
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    // 본문 '아래' 빈 영역을 클릭했을 때만 끝으로 진입. 좌우·상단 여백 클릭은 무시.
    //   (여백 클릭이 focus('end') 를 불러 커서가 끝으로 튀며 화면이 맨 아래로 점프하던 회귀 fix — Irene)
    const pm = (e.currentTarget as HTMLElement).querySelector('.ProseMirror');
    if (pm && e.clientY < pm.getBoundingClientRect().bottom) return;
    editor.commands.focus('end');
  };

  return (
    <Wrap data-pq-editor-wrap="" $borderless={borderless} $compact={compact} onClick={handleWrapperClick} onKeyDown={handleKeyDown}>
      {editable && (
        <Head data-pq-editor-head="">
        <Toolbar ref={tbScroll.ref} $compact={compact}>
          <ToolbarEdgeArrow side="start" show={tbScroll.start} onStep={tbScroll.step} />
          {longForm && (
            <>
              <Group>
                <EditorOutlineButton editor={editor} buttonAs={ToolBtn} />
                {businessId && <EditorInsertDocButton editor={editor} businessId={businessId} buttonAs={ToolBtn} />}
              </Group>
              <Sep />
            </>
          )}
          <Group>
            <ToolBtn type="button" $active={isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()} title={t('editor.bold', { defaultValue: '굵게' })}>B</ToolBtn>
            <ToolBtn type="button" $active={isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()} title={t('editor.italic', { defaultValue: '기울임' })} style={{ fontStyle: 'italic' }}>I</ToolBtn>
            <TextStyleButton testid="editor-style" current={currentTextStyleKeys(editor)} onPick={(kind, item) => applyTextStyle(editor, kind, item)} />
            <ToolBtn type="button" data-testid="editor-underline" $active={isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()} title={t('editor.underline', { defaultValue: '밑줄 (⌘U)' })} aria-label={t('editor.underlineAria', { defaultValue: '밑줄' })} style={{ textDecoration: 'underline' }}>U</ToolBtn>
            <ToolBtn type="button" $active={isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()} title={t('editor.strike', { defaultValue: '취소선' })} style={{ textDecoration: 'line-through' }}>S</ToolBtn>
            <ToolBtn type="button" $active={isActive('code')} onClick={() => editor.chain().focus().toggleCode().run()} title={t('editor.inlineCode', { defaultValue: '인라인 코드' })} style={{ fontFamily: 'monospace' }}>code</ToolBtn>
            <ToolBtn type="button" data-testid="editor-clear-format" onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()} title={t('editor.clearFormat', { defaultValue: '서식 지우기 (굵게·제목·목록 등을 보통 글로)' })} aria-label={t('editor.clearFormatAria', { defaultValue: '서식 지우기' })}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 7V4h16v3" /><path d="M9 20h6" /><path d="M12 4v16" /><path d="M3 3l18 18" />
              </svg>
            </ToolBtn>
          </Group>
          <Sep />
          <Group>
            <ToolBtn type="button" $active={isActive('heading', { level: 1 })} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} title={t('editor.heading1', { defaultValue: '제목 1' })}>H1</ToolBtn>
            <ToolBtn type="button" $active={isActive('heading', { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} title={t('editor.heading2', { defaultValue: '제목 2' })}>H2</ToolBtn>
            <ToolBtn type="button" $active={isActive('heading', { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} title={t('editor.heading3', { defaultValue: '제목 3' })}>H3</ToolBtn>
          </Group>
          <Sep />
          <Group>
            <ToolBtn type="button" $active={isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()} title={t('editor.bulletList', { defaultValue: '글머리 기호' })}>•</ToolBtn>
            <ToolBtn type="button" $active={isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()} title={t('editor.orderedList', { defaultValue: '번호 매기기' })}>1.</ToolBtn>
            <ToolBtn type="button" data-testid="editor-tasklist" $active={isActive('taskList')} onClick={() => editor.chain().focus().toggleTaskList().run()} title={t('editor.taskList', { defaultValue: '할 일 목록' })} aria-label={t('editor.taskList', { defaultValue: '할 일 목록' })}>○</ToolBtn>
            <ToolBtn type="button" $active={isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()} title={t('editor.blockquote', { defaultValue: '인용' })}>❝</ToolBtn>
            <ToolBtn type="button" data-testid="editor-hr" onClick={() => editor.chain().focus().setHorizontalRule().run()} title={t('editor.horizontalRule', { defaultValue: '구분선' })} aria-label={t('editor.horizontalRule', { defaultValue: '구분선' })}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M3 12h18" /></svg>
            </ToolBtn>
            <ToolBtn type="button" $active={isActive('codeBlock')} onClick={() => editor.chain().focus().toggleCodeBlock().run()} title={t('editor.codeBlock', { defaultValue: '코드 블록 (syntax 색상 + 복사 버튼)' })} style={{ fontFamily: 'monospace' }}>{ '</>' }</ToolBtn>
          </Group>
          <Sep />
          {/* #363 정렬 — 같은 값을 다시 누르면 해제(기본 정렬로 복귀) */}
          <Group>
            {ALIGNS.map(({ key, icon }) => {
              const label = key === 'left'
                ? (t('editor.alignLeft', { defaultValue: '왼쪽 정렬' }) as string)
                : key === 'center'
                  ? (t('editor.alignCenter', { defaultValue: '가운데 정렬' }) as string)
                  : (t('editor.alignRight', { defaultValue: '오른쪽 정렬' }) as string);
              return (
                <ToolBtn
                  key={key}
                  type="button"
                  $active={editor.isActive({ textAlign: key })}
                  onClick={() => {
                    const chain = editor.chain().focus();
                    if (editor.isActive({ textAlign: key })) chain.unsetTextAlign().run();
                    else chain.setTextAlign(key).run();
                  }}
                  title={label}
                  aria-label={label}
                >
                  {icon}
                </ToolBtn>
              );
            })}
          </Group>
          <Sep />
          <Group>
            {/* 링크 — window.prompt(금지) 대신 우클릭 «링크 넣기» 와 같은 입력 칸(AppContextMenu, 2026-10-25) */}
            <ToolBtn type="button" data-testid="editor-link" $active={isActive('link')}
              onMouseDown={(e) => { e.preventDefault(); openEditorLinkForm(editor); }}
              title={t('editor.link', { defaultValue: '링크' })}>🔗</ToolBtn>
            <ToolBtn type="button" onClick={onPickImage} title={t('editor.insertImage', { defaultValue: '이미지 삽입 (또는 붙여넣기/드래그)' })} aria-label={t('editor.insertImageAria', { defaultValue: '이미지 삽입' })}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                <circle cx="8.5" cy="8.5" r="1.5"/>
                <polyline points="21 15 16 10 5 21"/>
              </svg>
            </ToolBtn>
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={onImageInput} />
            <EditorSignatureButton editor={editor} as={ToolBtn} />
            <ToolBtn
              type="button"
              data-testid="editor-insert-table"
              onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
              title={t('editor.insertTable', { defaultValue: '표 삽입 (3x3, 헤더 포함)' })}
              aria-label={t('editor.insertTableAria', { defaultValue: '표 삽입' })}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2"/>
                <line x1="3" y1="9" x2="21" y2="9"/>
                <line x1="3" y1="15" x2="21" y2="15"/>
                <line x1="9" y1="3" x2="9" y2="21"/>
                <line x1="15" y1="3" x2="15" y2="21"/>
              </svg>
            </ToolBtn>
            <ToolBtn
              type="button"
              data-testid="doc-insert-chart"
              onClick={() => setChartModal({ mode: 'insert', initial: null })}
              title={t('editor.chart.insertTitle', '차트 넣기')}
              aria-label={t('editor.chart.insertTitle', '차트 넣기')}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="4" y1="20" x2="20" y2="20"/>
                <rect x="6" y="11" width="3" height="9"/>
                <rect x="11" y="6" width="3" height="14"/>
                <rect x="16" y="14" width="3" height="6"/>
              </svg>
            </ToolBtn>
            {longForm && <PageBlockMenu editor={editor} onButtonInserted={(pos) => {
              const n = editor.state.doc.nodeAt(pos);
              if (n?.type.name === 'pqButton') setButtonModal({ pos, initial: n.attrs as Record<string, string> });
            }} />}
          </Group>
          {isActive('table') && (
            <>
              <Sep />
              <Group>
                <ToolBtn type="button" onClick={() => editor.chain().focus().addColumnBefore().run()} title={t('editor.addColumnBefore', { defaultValue: '왼쪽에 열 추가' })}>⫷ {t('editor.colShort', { defaultValue: '열' })}</ToolBtn>
                <ToolBtn type="button" onClick={() => editor.chain().focus().addColumnAfter().run()} title={t('editor.addColumnAfter', { defaultValue: '오른쪽에 열 추가' })}>{t('editor.colShort', { defaultValue: '열' })} ⫸</ToolBtn>
                <ToolBtn type="button" onClick={() => editor.chain().focus().deleteColumn().run()} title={t('editor.deleteColumn', { defaultValue: '열 삭제' })}>−{t('editor.colShort', { defaultValue: '열' })}</ToolBtn>
                <ToolBtn type="button" onClick={() => editor.chain().focus().addRowBefore().run()} title={t('editor.addRowBefore', { defaultValue: '위에 행 추가' })}>⫶ {t('editor.rowShort', { defaultValue: '행' })}</ToolBtn>
                <ToolBtn type="button" onClick={() => editor.chain().focus().addRowAfter().run()} title={t('editor.addRowAfter', { defaultValue: '아래에 행 추가' })}>{t('editor.rowShort', { defaultValue: '행' })} ⫶</ToolBtn>
                <ToolBtn type="button" onClick={() => editor.chain().focus().deleteRow().run()} title={t('editor.deleteRow', { defaultValue: '행 삭제' })}>−{t('editor.rowShort', { defaultValue: '행' })}</ToolBtn>
                <ToolBtn type="button" onClick={() => editor.chain().focus().deleteTable().run()} title={t('editor.deleteTable', { defaultValue: '표 삭제' })} style={{ color: '#DC2626' }}>{t('editor.tableShort', { defaultValue: '표' })}✕</ToolBtn>
              </Group>
            </>
          )}
          <Sep />
          <Group>
            <ToolBtn type="button" onClick={() => editor.chain().focus().undo().run()} title={t('editor.undo', { defaultValue: '실행 취소' })}>↶</ToolBtn>
            <ToolBtn type="button" onClick={() => editor.chain().focus().redo().run()} title={t('editor.redo', { defaultValue: '다시 실행' })}>↷</ToolBtn>
          </Group>
          <Sep />
          <Group>
            <ToolBtn type="button" data-testid="editor-find-open" $active={find.open}
              onClick={() => (find.open ? closeFind() : openFind(false))}
              title={t('editor.find.open', { defaultValue: '찾기·바꾸기 (⌘F)' })}
              aria-label={t('editor.find.openAria', { defaultValue: '찾기·바꾸기' })}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
              </svg>
            </ToolBtn>
          </Group>
          <ToolbarEdgeArrow side="end" show={tbScroll.end} onStep={tbScroll.step} />
        </Toolbar>
        {find.open && (
          <FindReplaceBar
            editor={editor}
            showReplace={find.replace}
            onToggleReplace={() => setFind((f) => ({ ...f, replace: !f.replace }))}
            initialQuery={find.initial}
            focusSignal={find.signal}
            onClose={closeFind}
          />
        )}
        </Head>
      )}
      {editable && (
        <BubbleMenu className="pq-editor-bubble" editor={editor} shouldShow={({ editor: ed }) => ed.isActive('image')}>
          <ImgSizeBubble>
            <ImgSizeBtn type="button" $active={editor.getAttributes('image').width === '33%'}
              onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().updateAttributes('image', { width: '33%' }).run(); }}>S</ImgSizeBtn>
            <ImgSizeBtn type="button" $active={editor.getAttributes('image').width === '66%'}
              onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().updateAttributes('image', { width: '66%' }).run(); }}>M</ImgSizeBtn>
            <ImgSizeBtn type="button" $active={!editor.getAttributes('image').width}
              onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().updateAttributes('image', { width: null }).run(); }}>L</ImgSizeBtn>
          </ImgSizeBubble>
        </BubbleMenu>
      )}
      {/* 표 안에 커서가 있을 때 — 표 위 모서리 손잡이 → 누르면 행·열·칸 색 메뉴 (TableBubbleMenu) */}
      {editable && <TableBubbleMenu editor={editor}
        onChartFromTable={(chart, insertAt) => setChartModal({ mode: 'insert', insertAt, initial: chart })} />}
      {editable && <PageBlockBubble editor={editor} onEditButton={(pos, attrs) => setButtonModal({ pos, initial: attrs })} />}
      {editable && (
        <PageButtonModal open={!!buttonModal} initial={buttonModal?.initial || null}
          onClose={() => setButtonModal(null)}
          onSubmit={(attrs) => {
            const m = buttonModal;
            setButtonModal(null);
            if (!m) return;
            const n = editor.state.doc.nodeAt(m.pos);
            if (n?.type.name !== 'pqButton') return;
            editor.view.dispatch(editor.state.tr.setNodeMarkup(m.pos, undefined, attrs));
            editor.commands.focus();
          }} />
      )}
      {editable && (
        <ChartEditorModal open={!!chartModal} mode={chartModal?.mode || 'insert'} initial={chartModal?.initial || null}
          onClose={() => setChartModal(null)}
          onSubmit={(chart) => {
            const m = chartModal;
            setChartModal(null);
            if (!m) return;
            if (m.mode === 'edit' && typeof m.pos === 'number') editor.chain().focus().updateChartAt(m.pos, chart).run();
            else if (typeof m.insertAt === 'number') editor.chain().focus().insertChartAt(m.insertAt, chart).run();
            else editor.chain().focus().insertChart(chart).run();
          }} />
      )}
      <Body $editable={editable} $borderless={borderless} $compact={compact}>
        <LightboxWrapper>
          <EditorContent editor={editor} />
        </LightboxWrapper>
      </Body>
    </Wrap>
  );
};

export default PostEditor;

const Wrap = styled.div<{ $borderless?: boolean; $compact?: boolean }>`
  background: ${p => p.$borderless ? 'transparent' : '#fff'};
  border: ${p => p.$borderless ? 'none' : '1px solid #E2E8F0'};
  border-radius: ${p => p.$borderless ? '0' : '12px'};
  /* borderless(문서·메모 풀모드)는 sticky 툴바가 바깥 스크롤 컨테이너에 붙을 수 있게 overflow visible.
     bordered/compact 는 라운드 클리핑·내부 스크롤 위해 hidden 유지. */
  overflow: ${p => p.$borderless ? 'visible' : 'hidden'};
  display: flex; flex-direction: column;
  /* 사이클 N+17 — compact 면 popup 안에서 부모 height 100% 채워 사용 (popup 자체가 가변) */
  ${p => p.$compact ? `flex: 1; min-height: 0;` : `
    flex-shrink: 0;
    min-height: ${p.$borderless ? '0' : '280px'};
  `}
`;
// 툴바 + 찾기 막대를 한 묶음으로 붙인다 — 막대에 top 숫자를 따로 주면 툴바가 두 줄로 감길 때 겹친다.
const Head = styled.div`
  position: sticky; top: var(--pq-sticky-top, 0px); z-index: 5;
  flex-shrink: 0;
`;
const Toolbar = styled.div<{ $compact?: boolean }>`
  display: flex; align-items: center; gap: 2px; padding: 6px 8px;
  background: #F8FAFC; border-bottom: 1px solid #E2E8F0;
  /* (sticky 는 감싸는 Head 가 진다 — 아래 설명은 그 Head 의 것) 스크롤해도 툴바가 상단에 따라오게 sticky. borderless(풀모드)는 Wrap overflow:visible 라
     바깥 스크롤 컨테이너 상단에 고정 — 문서·메모 편집 중 서식 버튼 항상 접근.
     ★ top 은 스크롤 컨테이너가 정한다(--pq-sticky-top). sticky 는 스크롤 컨테이너의 **콘텐츠 박스**
       상단을 기준으로 멈추므로, 컨테이너에 padding-top 이 있으면 그 높이만큼 아래에 붙는다.
       그 틈이 비어 보이고 본문이 그 사이로 지나가 "안 붙는다"로 읽혔다(Irene). 여백을 가진
       컨테이너가 자기 여백만큼 음수 값을 넘겨 화면 맨 위에 딱 붙인다. */
  /* 사이클 N+17 — compact (메모 popup) 는 한 줄 강제 + 가로 스크롤. wrap 으로 3줄 차지 회피.
     자식 ToolBtn 강제 축소 + Sep 마진 축소 — 같은 컴포넌트 재사용하면서 compact 모드만 다른 size 적용. */
  ${p => p.$compact ? `
    flex-wrap: nowrap;
    overflow-x: auto;
    overflow-y: hidden;
    padding: 4px 6px;
    gap: 1px;
    scrollbar-width: thin;
    &::-webkit-scrollbar { height: 4px; }
    &::-webkit-scrollbar-thumb { background: #CBD5E1; border-radius: 2px; }
    /* 자식 toolbar 버튼 강제 축소 (모든 인스턴스 prop 안 바꿔도 cascade 로 적용) */
    & > div > button, & > button {
      min-width: 24px !important; height: 24px !important;
      padding: 0 4px !important; font-size: 0.6875rem !important;
      flex-shrink: 0;
    }
    & > div { gap: 1px !important; flex-shrink: 0; }
  ` : `
    /* 모든 폭에서 한 줄 + 옆으로 밀기 — 폭은 화면이 아니라 편집기 칸이 정한다(규칙·이유는 editorToolbarScroll).
       버튼 크기(28px)는 그대로 — 터치 대상을 줄이지 않는다. */
    ${toolbarScrollCss}
    @media (max-width: 640px) { padding: 4px 6px; }
  `}
`;
const Group = styled.div`display: inline-flex; gap: 2px;`;
const Sep = styled.div`width: 1px; height: 18px; background: #E2E8F0; margin: 0 4px;`;
const ToolBtn = styled.button<{ $active?: boolean; $compact?: boolean }>`
  all: unset; cursor: pointer;
  /* 사이클 N+17 — compact 에선 버튼 크기 최소. 더 많은 버튼이 한 줄에 들어감. */
  min-width: ${p => p.$compact ? '24px' : '28px'};
  height: ${p => p.$compact ? '24px' : '28px'};
  padding: ${p => p.$compact ? '0 5px' : '0 8px'};
  display: inline-flex; align-items: center; justify-content: center;
  font-size: ${p => p.$compact ? '0.6875rem' : '0.75rem'};
  font-weight: 700; color: ${p => p.$active ? '#0F766E' : '#475569'};
  background: ${p => p.$active ? '#F0FDFA' : 'transparent'};
  border-radius: 6px;
  flex-shrink: 0;
  &:hover { background: ${p => p.$active ? '#CCFBF1' : '#E2E8F0'}; color: #0F172A; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;
// 이미지 사이즈 BubbleMenu (편집 시 image 선택하면 노출)
const ImgSizeBubble = styled.div`
  display: inline-flex; align-items: center; gap: 2px; padding: 3px;
  background: #0F172A; border-radius: 8px;
  box-shadow: 0 4px 12px rgba(15,23,42,0.25);
`;
const ImgSizeBtn = styled.button<{ $active?: boolean }>`
  border: none;
  background: ${p => p.$active ? '#334155' : 'transparent'};
  color: ${p => p.$active ? '#FFF' : '#CBD5E1'};
  padding: 4px 10px; border-radius: 5px;
  font-size: 0.6875rem; font-weight: 700; cursor: pointer; min-width: 28px;
  &:hover { background: #334155; color: #FFF; }
`;
const Body = styled.div<{ $editable?: boolean; $borderless?: boolean; $compact?: boolean }>`
  /* borderless: 글자(본문)만 좌우 24px 안쪽. 툴바는 Wrap 풀폭(컨테이너 좌우 여백 0)이라 좌우 끝까지 붙는다.
     → sticky 툴바·구분선 풀폭, 글자만 안쪽 여백(Irene). compact(팝업)는 좁으니 자체 최소 여백. */
  padding: ${p => p.$compact ? '8px 12px' : (p.$borderless ? '12px 24px' : '16px 20px')};
  min-height: ${p => p.$compact ? '0' : (p.$editable ? '240px' : '80px')};
  /* compact (메모 popup) — Wrap 이 overflow:hidden + flex:1 이라 Body 가 직접 스크롤 영역이어야 함.
     이게 없으면 본문이 길어질 때 Wrap 에 잘려 스크롤 불가 (메모장 스크롤 안 됨 회귀 fix). */
  ${p => p.$compact ? `flex: 1; min-height: 0; overflow-y: auto; ` : ''}

  ${signatureFieldEditorCss}${checklistEditorCss}${findReplaceEditorCss}${chartBlockCss}${pageBlockEditorCss}

  /* ─── 표 — 편집·보기 같은 기준 한 벌(styles/pqTableCss · 설계 components/Docs/pqTable.ts, 2026-11-04) ───
     옛 규칙(편집 width:max-content / 보기 display:table·width:100%·9열 :has 덮어쓰기 / 링크 칸 320px)은
     표 확장이 열을 % 로 내보내면서 필요 없어졌다 — 그 세 갈래가 «위 표는 잘리고 아래 표는 안 잘림» 의 원인이었다. */
  ${pqTableCss}
  & table tbody tr:hover td { background: #FAFBFC; }
  & table p { margin: 0 !important; }
  /* 셀 선택 / 리사이즈 핸들 (편집 모드에서만 의미 있음) */
  & table .selectedCell { background: #F0FDFA; }
  & table .selectedCell::after {
    content: ''; position: absolute; inset: 0;
    background: rgba(20,184,166,0.12); pointer-events: none;
    border: 2px solid #14B8A6;
  }
  & table .column-resize-handle {
    position: absolute; right: -2px; top: 0; bottom: 0; width: 4px;
    background: #14B8A6; cursor: col-resize; pointer-events: auto;
    opacity: 0; transition: opacity 0.15s;
  }
  & table:hover .column-resize-handle { opacity: 0.4; }
  & table .column-resize-handle:hover { opacity: 1; }

  .ProseMirror {
    outline: none; font-size: 0.875rem; line-height: 1.65; color: #0F172A;
    /* 제목 크기 = 마크다운 표준 비율(본문 대비 h1 2배 · h2 1.5배 · h3 1.25배) — 2026-11-04 Irene
       «#가 Markdown 에서 가장 큰 제목인데 문서 편집 화면에서 왜 h2 로 나와?»
       옛 값 h1 1.375rem(22px) 은 본문 14px 의 1.57배 = 표준 h2 크기라 «#» 이 h2 처럼 보였다.
       em 이라 본문 크기(.ProseMirror font-size)를 바꿔도 비율이 따라간다. */
    h1 { font-size: 2em; font-weight: 700; color: #0F172A; margin-top: 0.9em; line-height: 1.25; letter-spacing: -0.3px; }
    h2 { font-size: 1.5em; font-weight: 700; color: #0F172A; margin-top: 0.9em; line-height: 1.3; letter-spacing: -0.2px; }
    h3 { font-size: 1.25em; font-weight: 700; color: #1E293B; margin-top: 0.8em; line-height: 1.35; }
    p { color: #334155; margin: 0; }
    ul, ol { padding-left: 1.4em; margin: 0; }
    li { margin: 0; }
    li + li { margin-top: 0.2em; }
    li > p { margin: 0; }
    /* 엔터(새 문단) 간격 — 위 p·ul·ol 의 margin:0 과 우선순위가 같아 **뒤에** 둔다.
       앞에 두면 margin:0 이 이겨 문단 사이가 0px 였다(2026-10-29 실측, Irene «엔터값 다음은 더 넓어야»).
       0.75em ≈ 10.5px > 한 문단 안 줄 사이 ≈ 9px — 공개 보기(PublicPostPage)와 같은 값. 제목은 자기 margin-top 을 쓴다. */
    > * + *, > * + p, > * + ul, > * + ol { margin-top: 0.75em; }
    ul li::marker { color: #94A3B8; }
    ol li::marker { color: #94A3B8; font-weight: 600; }
    blockquote { border-left: 3px solid #14B8A6; padding: 4px 12px; background: #F0FDFA; color: #334155; border-radius: 0 6px 6px 0; }
    code { background: #F1F5F9; padding: 2px 6px; border-radius: 4px; font-size: 0.75rem; font-family: 'SFMono-Regular', Menlo, Consolas, monospace; color: #BE185D; }
    /* CodeBlockLowlight node view 가 자체 스타일 가짐 — 옛 pre/code 스타일은 fallback. */
    pre { background: #1E293B; color: #E2E8F0; padding: 12px 14px; border-radius: 8px; font-size: 0.75rem; overflow-x: auto; }
    pre code { background: transparent; color: inherit; padding: 0; font-family: 'SFMono-Regular', Menlo, Consolas, monospace; }

    /* 사이클 N+16 — highlight.js (atom-one-dark 톤) syntax 색상.
       lowlight 가 hljs-* 클래스 입혀줌 → 노션 수준 syntax highlighting. */
    .hljs-comment, .hljs-quote { color: #94A3B8; font-style: italic; }
    .hljs-keyword, .hljs-selector-tag, .hljs-literal, .hljs-section, .hljs-link { color: #C792EA; }
    .hljs-string, .hljs-attr, .hljs-template-tag, .hljs-template-variable, .hljs-addition, .hljs-meta-string { color: #C3E88D; }
    .hljs-number, .hljs-symbol, .hljs-bullet, .hljs-meta { color: #F78C6C; }
    .hljs-title, .hljs-title.function_, .hljs-name { color: #82AAFF; }
    .hljs-variable, .hljs-template-tag { color: #EEFFFF; }
    .hljs-type, .hljs-class .hljs-title, .hljs-built_in, .hljs-builtin-name { color: #FFCB6B; }
    .hljs-attribute, .hljs-selector-attr, .hljs-selector-pseudo, .hljs-property { color: #FFCB6B; }
    .hljs-regexp, .hljs-deletion { color: #FF5370; }
    .hljs-tag, .hljs-selector-class, .hljs-selector-id { color: #F07178; }
    .hljs-emphasis { font-style: italic; }
    .hljs-strong { font-weight: 700; }
    a { color: #0D9488; text-decoration: underline; }
    img.editor-image { max-width: 100%; height: auto; border-radius: 8px; margin: 12px 0; display: block; }
    /* 사이클 N+22: read-only 에서는 selectednode outline 노출 X — 외부 공유 페이지에서 이미지 클릭 시 teal outline 위/아래
       잔상이 "녹색선" 으로 보이던 회귀 차단. 편집 모드만 outline 표시. */
    ${p => resizableImageCss(!!p.$editable)}
    p.is-editor-empty:first-child::before {
      color: #94A3B8; content: attr(data-placeholder);
      float: left; height: 0; pointer-events: none;
    }
  }
`;
