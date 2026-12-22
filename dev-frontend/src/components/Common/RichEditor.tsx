// TipTap 기반 리치 에디터 — Notion 스타일
// - 저장 포맷: HTML
// - / 슬래시 커맨드 블록 추가
// - 선택 시 BubbleMenu (서식)
// - 이미지 업로드: uploadUrl 호출 → { preview_url } 으로 인라인 삽입
import { useEditor, EditorContent } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import { TrailingNode } from '@tiptap/extensions';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
// 표 (#151) — 여태 RichEditor 에는 표 확장이 없어서 업무 본문·메일·지식에 표를 **넣을 수도 볼 수도** 없었다.
// (문서 에디터 PostEditor 에는 있었다 — 같은 앱인데 화면마다 되고 안 됐다.)
import { PqTable } from '../Docs/pqTable';
import { pqTableCss } from '../../styles/pqTableCss';
import { TableRow } from '@tiptap/extension-table-row';
import { PqTableCell, PqTableHeader } from '../Docs/editorTableCellFill';
import { handleMarkdownPaste } from '../../utils/markdownPaste';
import { MarkdownShortcutFix } from '../Docs/editorMarkdownShortcut';   // 모바일 한글 자판에서 «# »·«- » 변환(2026-10-24)
import { Selection } from '@tiptap/pm/state';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { apiFetch } from '../../contexts/AuthContext';
import { SlashCommand } from './SlashCommand';
import { toolbarScrollCss, useToolbarHScroll, ToolbarEdgeArrow } from './editorToolbarScroll';
import SlashCommandList from './SlashCommandList';
import { LightboxWrapper } from './ImageLightbox';
import { plainTextToHtml } from '../../utils/sanitizeHtml';
import { isEnterAction } from '../../utils/imeKey';
import { ResizableImage } from '../Docs/ResizableImage';
import { resizableImageCss } from '../Docs/resizableImageStyles';
import { clipboardPlainText } from '../../utils/clipboardPlainText';
import { copyRichContent } from '../../utils/copyRich';
import ConfirmDialog from './ConfirmDialog';
import { CopyIcon, CheckIcon, TrashIcon } from './Icons';
import { prepPastedHtml, htmlCarriesContent, hasDataImage, uploadDataImages } from '../../utils/pasteRich';   // 글+그림+영상 한꺼번에 붙이기(2026-11-04)

// 본문 이미지 — **Q docs 와 같은 확장을 쓴다.**
//   운영 #378 (Irene): "그냥 드래그로 넣으면 사이즈 조정도 안되네... 통일해서 맞춰서
//   일반적인 기능으로 해야 해." 여태 이 파일은 width **속성만** 더한 자체 확장을 써서
//   끌어서 크기 조절이 없었다 — 같은 앱인데 Q docs 에서만 됐다.
//   ResizableImage(nodeView)는 실기기 실측으로 함정 셋을 이미 통과한 물건이다
//   (memory feedback_prosemirror_nodeview_traps). 새로 만들지 않고 그대로 가져온다.

type Props = {
  value: string;
  onChange: (html: string) => void;
  onBlur?: (html: string) => void;
  placeholder?: string;
  uploadUrl?: string;
  readOnly?: boolean;
  minHeight?: number;
  /** 본문 인라인 이미지를 **개인 파일**로 저장한다(#378 후속).
   *  기본은 그 글과 같은 노출 범위(워크스페이스/프로젝트)지만, **개인메일처럼 글 자체가
   *  본인만 보는 자리**에서는 그림도 본인만 봐야 한다 — 안 그러면 메일은 안 보이는데
   *  그 안의 그림만 Q File 목록에서 팀에게 새어 나간다. (Irene 확인 2026-09-01) */
  privateInline?: boolean;
  /** 상단 고정 툴바 노출 (기본 false — 기존 사용처는 렌더 출력이 그대로다).
   *  메일 작성처럼 "다른 메일 서비스만큼은 돼야 하는" 화면에서 켠다. 슬래시 커맨드·버블 메뉴는
   *  그대로 남는다 — 아는 사람은 계속 쓰고, 모르는 사람은 버튼을 본다. */
  toolbar?: boolean;
  /** 본문에 올린 **이미지가 아닌 파일**(끌어놓기·붙여넣기)을 받을 곳 — 메일처럼 본문 옆에 첨부 칸이 있는 화면이 준다.
   *  주면: 이미지 아닌 파일은 이리로 넘기고(브라우저가 파일을 열어 작성 화면을 떠나지 않게 막는다),
   *  본문 업로드에 실패한 이미지도 잃지 않게 이리로 넘긴다. 안 주면 종전 동작 그대로. */
  onAttachFiles?: (files: File[]) => void;
};

export default function RichEditor({
  value,
  onChange,
  onBlur,
  placeholder,
  uploadUrl,
  readOnly = false,
  minHeight = 180,
  toolbar = false,
  privateInline = false,
  onAttachFiles,
}: Props) {
  const { t } = useTranslation('common');
  const effectivePlaceholder = placeholder ?? t('editor.placeholder');
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState('');
  // 편집기 아래 줄 «복사»·«모두 지우기» (2026-11-17 Irene — 업무 결과물 등 입력란마다 복사·전체 지우기가 따라다니게).
  // 편집기 9곳이 모두 이 컴포넌트라 여기 한 곳에 둔다 — 화면마다 붙이면 갈라진다.
  const [hasContent, setHasContent] = useState(() => !!String(value || '').replace(/<p>\s*<\/p>/g, '').trim());
  const [copyState, setCopyState] = useState<'idle' | 'done' | 'failed'>('idle');
  const copyTimerRef = useRef<number | null>(null);
  useEffect(() => () => { if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current); }, []);
  const [clearAsk, setClearAsk] = useState(false);
  const currentValueRef = useRef(value);
  const uploadUrlRef = useRef(uploadUrl);
  useEffect(() => { uploadUrlRef.current = uploadUrl; }, [uploadUrl]);
  // 에디터는 한 번만 만들어지므로(useEditor) 클로저가 초기값을 붙잡는다 — ref 로 최신값을 본다.
  const privateInlineRef = useRef(privateInline);
  useEffect(() => { privateInlineRef.current = privateInline; }, [privateInline]);
  const onAttachFilesRef = useRef(onAttachFiles);
  useEffect(() => { onAttachFilesRef.current = onAttachFiles; }, [onAttachFiles]);

  const tbScroll = useToolbarHScroll();   // 툴바 한 줄 가로 밀기 — ‹ › 와 휠
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: false }),
      MarkdownShortcutFix,
      // 링크는 editable/readOnly 무관하게 항상 클릭 시 새 탭 — 편집 권한 있어도 본문 링크는 외부 이동 우선.
      // 링크 텍스트 자체 편집은 bubble 메뉴(🔗) 로. 링크 옆 글자에 cursor 두고 selection 만들면 됨.
      Link.configure({ openOnClick: true, autolink: true, HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' } }),
      ResizableImage.configure({ inline: false, allowBase64: false }),
      Placeholder.configure({
        placeholder: ({ node }) => node.type.name === 'paragraph' ? effectivePlaceholder : '',
        includeChildren: false,
      }),
      // ★ 2026-09-17 (Irene #420: *"문서편집할 때 코드기능에 사이에 더 넣거나 내용을 추가하거나
      //   다른 코드기능 또 넣고 싶어서 방법이 없어. 커서도 안들어가고 아래에 추가하기도 안되고"*)
      //   `codeBlock`·`table` 은 **텍스트블록/격리 노드**라 Gapcursor 가 안 뜬다. 그래서 문서의
      //   **마지막**이 코드블록이면 그 아래에 클릭할 자리가 아예 없어 더 쓸 수가 없었다.
      //   TrailingNode 가 끝에 빈 문단을 하나 유지한다. (블록 **사이**는 CodeBlockNodeView 의
      //   삽입 손잡이가 담당한다 — 둘이 한 벌이다.)
      TrailingNode,
      TaskList,
      TaskItem.configure({ nested: true }),
      // ★ Underline 을 따로 넣지 않는다 — StarterKit v3 가 이미 포함한다.
      //   따로 넣으면 콘솔에 `Duplicate extension names found: ['underline']` 가 에디터를
      //   그릴 때마다 쌓이고(2026-09-08 Irene 신고), 같은 이름의 mark 가 둘이라 스키마가
      //   어느 쪽 규칙을 쓰는지 보장되지 않는다. `toggleUnderline()` 명령은 그대로 있다.
      //   (link 는 이미 같은 이유로 `StarterKit.configure({ link: false })` 로 끄고 우리 설정을 쓴다.)
      // ★ class 'pq-table' 는 장식이 아니라 **계약**이다.
      //   메일 발송 시 services/emailHtmlInline.js 가 이 클래스가 붙은 표에만 테두리를 인라인으로
      //   심는다(메일 클라이언트는 <style> 을 대부분 버린다). 클래스가 없으면 그 코드가 걸릴
      //   대상이 없어 **조용히 아무 일도 하지 않는다** — 실제로 그 상태였다(2026-08-19 발견).
      //   전달된 남의 표에는 이 클래스가 없으므로 우리가 손대지 않는다는 구분도 이 클래스가 만든다.
      //   표시 기준은 문서 편집기와 한 벌(PqTable — 열 비율·칸 하한 96·스크롤 래퍼, components/Docs/pqTable.ts 2026-11-04)
      PqTable.configure({ HTMLAttributes: { class: 'pq-table' } }),
      TableRow,
      PqTableHeader,
      PqTableCell,
      SlashCommand.configure({ listComponent: SlashCommandList }),
    ],
    // #219 — 평문 본문(개행만 있는 옛 데이터·문서 이관본)은 그대로 넣으면 한 문단으로 뭉친다.
    content: plainTextToHtml(value),
    editable: !readOnly,
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      currentValueRef.current = html;
      setHasContent(!editor.isEmpty);
      onChange(html);
    },
    onBlur: ({ editor }) => {
      onBlur?.(editor.getHTML());
    },
    editorProps: {
      attributes: { class: 'pq-editor-body' },
      clipboardTextSerializer: clipboardPlainText,   // 평문 복사 = 화면 줄 그대로(줄마다 빈 줄 끼지 않게)
      transformPastedHTML: prepPastedHtml,   // 지연 로딩 그림 진짜 주소·영상 → 링크 문단(utils/pasteRich, PostEditor 와 같은 규칙)
      handlePaste: (view, event) => {
        // 1) 파일 붙여넣기 — 이미지는 본문에(업로드 경로가 있을 때), 그 외 파일은 첨부 칸으로(onAttachFiles 가 있을 때).
        //    ★ 2026-11-04 — 글·그림이 같이 온 html(웹·워드·노션 복사)이면 그림 파일보다 html 이 우선이다
        //    (utils/pasteRich 머리말). 여태 그림 파일만 넣고 글을 버렸다. PostEditor 와 같은 규칙.
        const pastedHtml = event.clipboardData?.getData('text/html') || '';
        const htmlFirst = /<table[\s>]/i.test(pastedHtml) || htmlCarriesContent(pastedHtml);
        {
          const files = Array.from(event.clipboardData?.files || []);
          const split = splitDroppedFiles(files);
          const inline = htmlFirst ? [] : split.inline;
          const { attach } = split;
          if (attach.length) onAttachFilesRef.current?.(attach);
          if (inline.length || (attach.length && !htmlFirst)) {
            event.preventDefault();
            (async () => { for (const f of inline) await uploadAndInsertImage(f); })();
            return true;
          }
          // html 이 우선이면 첨부만 보내고 글·그림은 아래 경로로 이어서 붙인다
        }
        // 2) 운영 #342 — 노션·워드·웹에서 복사하면 이미지가 클립보드 HTML 안에 data: base64 로 온다.
        //    Image 확장이 allowBase64: false 라 그 <img> 를 통째로 버려서 "그림만 안 붙는" 상태였다.
        //    붙여넣는 순간 우리 스토리지로 올려 URL 로 바꾼다 (base64 를 본문에 박지 않는다).
        //    PostEditor 와 같은 규칙 — 두 에디터가 다르게 동작하면 사용자는 화면마다 다른 제품으로 읽는다.
        //    ★ insertContent 는 transformPastedHTML 을 거치지 않는다 — 같은 다듬기를 직접 먼저 한다.
        if (uploadUrlRef.current) {
          const prepped = prepPastedHtml(pastedHtml);
          if (hasDataImage(prepped)) {
            event.preventDefault();
            (async () => {
              const { html, replaced } = await uploadDataImages(prepped, uploadImageForUrl);
              editor?.chain().focus().insertContent(replaced ? html : prepped).run();
            })();
            return true;
          }
        }
        // 3) 마크다운 텍스트 붙여넣기 → 제목·표·목록으로 변환 (#151)
        return handleMarkdownPaste(view, event);
      },
      handleDrop: (view, event) => {
        const dt = (event as DragEvent).dataTransfer;
        if (!dt) return false;
        const files = Array.from(dt.files || []);
        const { inline, attach } = splitDroppedFiles(files);
        if (inline.length === 0 && attach.length === 0) return false;
        // ★ 파일만 든 끌기를 ProseMirror 에 넘기면 preventDefault 를 안 해서 **브라우저가 그 파일을 연다**
        //   (작성 중이던 화면을 떠난다). 받을 곳이 있으면 여기서 끝낸다.
        event.preventDefault();
        // 그림은 **놓은 자리**에 넣는다 — 커서를 그 자리로 옮겨 두면 아래 삽입이 거기 들어간다.
        if (inline.length) {
          const de = event as DragEvent;
          const at = view.posAtCoords({ left: de.clientX, top: de.clientY });
          if (at) view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(at.pos))));
        }
        if (attach.length) onAttachFilesRef.current?.(attach);
        inline.forEach(f => uploadAndInsertImage(f));
        return true;
      },
    },
  });

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;   // 없앤 편집기(PostEditor 의 같은 효과 주석)
    if (value === currentValueRef.current) return;
    editor.commands.setContent(plainTextToHtml(value), { emitUpdate: false });
    currentValueRef.current = value;
    setHasContent(!editor.isEmpty);
  }, [value, editor]);
  // 처음 그릴 때 값(빈 문단만 있는 HTML 등)의 실제 비었는지는 에디터가 안다
  useEffect(() => { if (editor && !editor.isDestroyed) setHasContent(!editor.isEmpty); }, [editor]);

  // ★ `editable` 은 useEditor **초기화 때 한 번만** 읽힌다. 나중에 readOnly 가 바뀌어도
  //   ProseMirror 의 contenteditable 은 그대로라, 툴바만 사라지고 **본문은 계속 쳐졌다**
  //   (반대로 잠긴 상태로 열린 글은 권한이 생겨도 영영 안 써졌다).
  //   상태에 따라 결과물 입력란이 잠기고 풀리는 흐름(업무 결과물 v2 재설계)에서 실제로 드러났다:
  //   "수정본 작성하기" 를 눌러 진행 중으로 돌아와도 입력란이 잠긴 채였다(실브라우저 실측).
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (editor.isEditable === !readOnly) return;
    // ★ 두 번째 인자 false — 기본값(true)은 'update' 를 쏴서 onChange 가 불린다. 업무 결과물은 확인 요청·완료로
    //   잠기는 순간 그 onChange 가 빈 본문(<p></p>) 자동저장을 예약해, 2초 뒤 서버 잠금(409 body_locked)에 막혀
    //   «저장 실패» 가 떴다(2026-10-16 Irene «답하면 에러가 나서 멈춰»). 잠금/해제는 내용 변경이 아니다.
    editor.setEditable(!readOnly, false);
  }, [readOnly, editor]);

  // 업로드만 하고 **URL 을 돌려준다** — 삽입 위치가 다른 호출부(#342 base64 치환)가 재사용한다.
  const uploadImageForUrl = async (file: File): Promise<string | null> => {
    const url = uploadUrlRef.current;
    if (!url) return null;
    try {
      const fd = new FormData();
      fd.append('file', file, file.name);
      // ★ #378 후속 — **본문 인라인**임을 알린다. 그래야 서버가 그 글과 같은 노출 범위로 저장한다.
      //   안 보내면 개인(L1)로 저장돼, 글은 팀에 보이는데 그 안의 그림만 남들에게 깨진다.
      //   Q docs(PostEditor)는 전용 라우트라 이미 그렇게 저장한다 — 두 에디터를 맞춘다.
      fd.append('inline', privateInlineRef.current ? 'private' : '1');
      const r = await apiFetch(url, { method: 'POST', body: fd });
      // ★ apiFetch 는 throw 하지 않는다 — res.ok 를 봐야 실패를 안다.
      // ★ 운영 #378 — 여기서 조용히 null 만 돌려주는 바람에, Q info 의 업로드 경로가
      //   **백엔드에 없는 주소(404)** 였는데도 아무도 몰랐다. 사용자에게는 "이미지를 넣어도
      //   그냥 안 들어간다" 로만 보였다. 실패는 최소한 흔적을 남긴다.
      if (!r.ok) {
        console.warn('[RichEditor] 이미지 업로드 실패', r.status, url);
        return null;
      }
      const j = await r.json();
      if (!(j.success && j.data?.preview_url)) {
        console.warn('[RichEditor] 업로드는 됐으나 preview_url 이 없다', url, JSON.stringify(j).slice(0, 200));
        return null;
      }
      return String(j.data.preview_url);
    } catch (e) {
      console.warn('[RichEditor] 이미지 업로드 예외', url, (e as Error)?.message);
      return null;
    }
  };

  // 본문에 올린 파일 가르기 — 이미지(본문에 넣을 수 있을 때)는 본문, 그 외는 첨부 칸(받을 곳이 있을 때).
  //   받을 곳이 없는 쪽은 비워 둔다 → 둘 다 비면 종전대로 ProseMirror 에 넘긴다.
  //   ★ 이미지+PDF 를 같이 끌면 옛 코드는 이미지만 넣고 PDF 를 조용히 버렸다.
  function splitDroppedFiles(files: File[]): { inline: File[]; attach: File[] } {
    const canInline = !!uploadUrlRef.current;
    const canAttach = !!onAttachFilesRef.current;
    const inline: File[] = []; const attach: File[] = [];
    for (const f of files) {
      if (canInline && f.type.startsWith('image/')) inline.push(f);
      else if (canAttach) attach.push(f);
    }
    return { inline, attach };
  }

  const uploadAndInsertImage = async (file: File) => {
    if (!editor) return;
    const src = await uploadImageForUrl(file);
    // ★ 방금 넣은 그림은 «선택된 채» 로 남는다 — 그 상태에서 setImage 를 부르면 **그 그림을 갈아 끼운다**
    //   (그림 둘을 연달아 넣으면 하나만 남았다, 2026-10-15 실측). 선택된 블록이 있으면 그 뒤로 커서를 옮겨 넣는다.
    if (src) {
      editor.chain().focus().command(({ tr }) => {
        if ((tr.selection as unknown as { node?: unknown }).node) tr.setSelection(Selection.near(tr.doc.resolve(tr.selection.to)));
        return true;
      }).setImage({ src, alt: file.name }).run();
    }
    // 본문에 못 넣은 그림도 잃지 않는다 — 첨부 칸이 있는 화면이면 첨부로 붙인다.
    else onAttachFilesRef.current?.([file]);
  };

  // 링크 입력 — window.prompt 는 금지(CLAUDE.md 절대 금지 사항)라 인라인 입력줄로 받는다.
  const openLinkInput = () => {
    if (!editor) return;
    setLinkValue(editor.getAttributes('link').href || '');
    setLinkOpen(true);
  };
  const applyLink = () => {
    if (!editor) return;
    const url = linkValue.trim();
    if (!url) editor.chain().focus().extendMarkRange('link').unsetLink().run();
    else editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
    setLinkOpen(false); setLinkValue('');
  };
  const setLink = openLinkInput;

  // 바깥에서 폭·여백을 조정할 수 있게 안정된 클래스를 준다 (메일 컴포저가 풀 폭으로 되민다).
  if (!editor) return <EditorShell className="pq-rich-editor" $mh={minHeight} $ro={readOnly}><PlainFallback /></EditorShell>;

  // 이미지 사이즈 토글 — editor 가 image 선택 시 BubbleMenu 노출
  const setImageWidth = (w: string | null) => {
    if (!editor) return;
    editor.chain().focus().updateAttributes('image', { width: w }).run();
  };

  // N+49 hotfix — wrapper 빈 영역 클릭 시 editor 끝으로 focus. TipTap 표준 패턴.
  // ProseMirror DOM 안 클릭은 자동 처리 (이미 동작). wrapper padding/min-height 빈 영역만 처리.
  // 사용자 호소: "에디터 빈 곳 클릭해도 첫 번째 줄 커서 진입" — 빈 노트/문서 진입 시 어디 클릭해도 커서 진입.
  const handleWrapperClick = (e: React.MouseEvent) => {
    if (readOnly || !editor) return;
    const targetEl = e.target as HTMLElement;
    if (targetEl.closest('.ProseMirror')) return;
    if (targetEl.closest('button, a, input, select, textarea, [role="button"]')) return;
    // 드래그 선택 직후 커서 뺏지 않음 + 본문 아래 빈 영역 클릭일 때만 끝으로 진입 (맨아래 점프 회귀 fix)
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    const pm = (e.currentTarget as HTMLElement).querySelector('.ProseMirror');
    if (pm && e.clientY < pm.getBoundingClientRect().bottom) return;
    editor.commands.focus('end');
  };

  // 전체 복사 — 서식(HTML)과 평문을 같이. 평문은 편집기에서 ⌘C 할 때와 같은 규칙(clipboardPlainText).
  const copyAll = async () => {
    if (!editor || editor.isEmpty) return;
    const doc = editor.state.doc;
    const ok = await copyRichContent({ html: editor.getHTML(), text: clipboardPlainText(doc.slice(0, doc.content.size)) });
    setCopyState(ok ? 'done' : 'failed');
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopyState('idle'), 1800);
  };
  // 모두 지우기 — 묻고 지운다. 편집기 기록에 남으므로 ⌘Z 로 되돌릴 수 있다(onChange → 자동저장은 평소 입력과 같다).
  const clearAll = () => {
    setClearAsk(false);
    if (!editor || readOnly) return;
    editor.chain().focus().clearContent(true).run();
  };
  const showActions = !readOnly || hasContent;

  return (
    <EditorShell className="pq-rich-editor" $mh={minHeight} $ro={readOnly} onClick={handleWrapperClick}>
      {/* 상단 고정 툴바 (opt-in). 디자인·동작은 문서 에디터(PostEditor)와 같은 계열로 맞춘다 —
          같은 앱에서 화면마다 다른 편집기처럼 보이지 않게. */}
      {toolbar && !readOnly && (
        <Toolbar ref={tbScroll.ref}>
          <ToolbarEdgeArrow side="start" show={tbScroll.start} onStep={tbScroll.step} />
          <TGroup>
            <ToolBtn type="button" $active={editor.isActive('bold')} title={t('editor.bold', { defaultValue: '굵게' }) as string}
              onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleBold().run(); }}>B</ToolBtn>
            <ToolBtn type="button" $active={editor.isActive('italic')} style={{ fontStyle: 'italic' }} title={t('editor.italic', { defaultValue: '기울임' }) as string}
              onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleItalic().run(); }}>I</ToolBtn>
            <ToolBtn type="button" $active={editor.isActive('underline')} style={{ textDecoration: 'underline' }} title={t('editor.underline', { defaultValue: '밑줄' }) as string}
              onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleUnderline().run(); }}>U</ToolBtn>
            <ToolBtn type="button" $active={editor.isActive('strike')} style={{ textDecoration: 'line-through' }} title={t('editor.strike', { defaultValue: '취소선' }) as string}
              onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleStrike().run(); }}>S</ToolBtn>
          </TGroup>
          <TSep />
          <TGroup>
            <ToolBtn type="button" $active={editor.isActive('heading', { level: 1 })} title={t('editor.heading1', { defaultValue: '제목 1' }) as string}
              onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleHeading({ level: 1 }).run(); }}>H1</ToolBtn>
            <ToolBtn type="button" $active={editor.isActive('heading', { level: 2 })} title={t('editor.heading2', { defaultValue: '제목 2' }) as string}
              onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleHeading({ level: 2 }).run(); }}>H2</ToolBtn>
          </TGroup>
          <TSep />
          <TGroup>
            <ToolBtn type="button" $active={editor.isActive('bulletList')} title={t('editor.bulletList', { defaultValue: '글머리 기호' }) as string}
              onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleBulletList().run(); }}>•</ToolBtn>
            <ToolBtn type="button" $active={editor.isActive('orderedList')} title={t('editor.orderedList', { defaultValue: '번호 매기기' }) as string}
              onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleOrderedList().run(); }}>1.</ToolBtn>
            <ToolBtn type="button" $active={editor.isActive('blockquote')} title={t('editor.blockquote', { defaultValue: '인용' }) as string}
              onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleBlockquote().run(); }}>❝</ToolBtn>
            <ToolBtn type="button" title={t('editor.horizontalRule', { defaultValue: '구분선' }) as string}
              onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().setHorizontalRule().run(); }}>—</ToolBtn>
          </TGroup>
          <TSep />
          <TGroup>
            <ToolBtn type="button" $active={editor.isActive('link')} title={t('editor.link', { defaultValue: '링크' }) as string}
              onMouseDown={(e) => { e.preventDefault(); openLinkInput(); }}>🔗</ToolBtn>
            <ToolBtn type="button" title={t('editor.insertTable', { defaultValue: '표 삽입 (3x3, 헤더 포함)' }) as string}
              aria-label={t('editor.insertTableAria', { defaultValue: '표 삽입' }) as string}
              onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/>
                <line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/><line x1="15" y1="3" x2="15" y2="21"/>
              </svg>
            </ToolBtn>
          </TGroup>
          {editor.isActive('table') && (
            <>
              <TSep />
              <TGroup>
                <ToolBtn type="button" title={t('editor.addColumnAfter', { defaultValue: '오른쪽에 열 추가' }) as string}
                  onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().addColumnAfter().run(); }}>+{t('editor.colShort', { defaultValue: '열' }) as string}</ToolBtn>
                <ToolBtn type="button" title={t('editor.deleteColumn', { defaultValue: '열 삭제' }) as string}
                  onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().deleteColumn().run(); }}>−{t('editor.colShort', { defaultValue: '열' }) as string}</ToolBtn>
                <ToolBtn type="button" title={t('editor.addRowAfter', { defaultValue: '아래에 행 추가' }) as string}
                  onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().addRowAfter().run(); }}>+{t('editor.rowShort', { defaultValue: '행' }) as string}</ToolBtn>
                <ToolBtn type="button" title={t('editor.deleteRow', { defaultValue: '행 삭제' }) as string}
                  onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().deleteRow().run(); }}>−{t('editor.rowShort', { defaultValue: '행' }) as string}</ToolBtn>
                <ToolBtn type="button" style={{ color: '#DC2626' }} title={t('editor.deleteTable', { defaultValue: '표 삭제' }) as string}
                  onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().deleteTable().run(); }}>{t('editor.tableShort', { defaultValue: '표' }) as string}✕</ToolBtn>
              </TGroup>
            </>
          )}
          <TSep />
          <TGroup>
            <ToolBtn type="button" title={t('editor.undo', { defaultValue: '실행 취소' }) as string}
              onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().undo().run(); }}>↶</ToolBtn>
            <ToolBtn type="button" title={t('editor.redo', { defaultValue: '다시 실행' }) as string}
              onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().redo().run(); }}>↷</ToolBtn>
          </TGroup>
          <ToolbarEdgeArrow side="end" show={tbScroll.end} onStep={tbScroll.step} />
        </Toolbar>
      )}
      {linkOpen && !readOnly && (
        <LinkBar>
          <LinkInput
            autoFocus
            value={linkValue}
            placeholder={t('editor.linkPh', { defaultValue: 'https://example.com (비우고 적용하면 링크 해제)' }) as string}
            onChange={(e) => setLinkValue(e.target.value)}
            onKeyDown={(e) => {
              if (isEnterAction(e)) { e.preventDefault(); applyLink(); }
              if (e.key === 'Escape') { e.preventDefault(); setLinkOpen(false); }
            }}
          />
          <ToolBtn type="button" onMouseDown={(e) => { e.preventDefault(); applyLink(); }}>
            {t('editor.linkApply', { defaultValue: '적용' }) as string}
          </ToolBtn>
          <ToolBtn type="button" onMouseDown={(e) => { e.preventDefault(); setLinkOpen(false); }}>
            {t('editor.linkCancel', { defaultValue: '취소' }) as string}
          </ToolBtn>
        </LinkBar>
      )}
      {!readOnly && (
        <>
          <BubbleMenu className="pq-editor-bubble" editor={editor} shouldShow={({ editor: ed }) => ed.isActive('image')}>
            <Bubble>
              <BBtn type="button" $active={editor.getAttributes('image').width === '33%'} onMouseDown={e => { e.preventDefault(); setImageWidth('33%'); }}>S</BBtn>
              <BBtn type="button" $active={editor.getAttributes('image').width === '66%'} onMouseDown={e => { e.preventDefault(); setImageWidth('66%'); }}>M</BBtn>
              <BBtn type="button" $active={!editor.getAttributes('image').width || editor.getAttributes('image').width === '100%'} onMouseDown={e => { e.preventDefault(); setImageWidth(null); }}>L</BBtn>
            </Bubble>
          </BubbleMenu>
          <BubbleMenu className="pq-editor-bubble" editor={editor} shouldShow={({ editor: ed }) => !ed.isActive('image') && !ed.state.selection.empty}>
            <Bubble>
              <BBtn type="button" $active={editor.isActive('bold')} onMouseDown={e => { e.preventDefault(); editor.chain().focus().toggleBold().run(); }}>B</BBtn>
              <BBtn type="button" $active={editor.isActive('italic')} style={{ fontStyle: 'italic' }} onMouseDown={e => { e.preventDefault(); editor.chain().focus().toggleItalic().run(); }}>I</BBtn>
              <BBtn type="button" $active={editor.isActive('strike')} style={{ textDecoration: 'line-through' }} onMouseDown={e => { e.preventDefault(); editor.chain().focus().toggleStrike().run(); }}>S</BBtn>
              <BBtn type="button" $active={editor.isActive('code')} onMouseDown={e => { e.preventDefault(); editor.chain().focus().toggleCode().run(); }}>{'</>'}</BBtn>
              <BSep />
              <BBtn type="button" $active={editor.isActive('link')} onMouseDown={e => { e.preventDefault(); setLink(); }}>🔗</BBtn>
            </Bubble>
          </BubbleMenu>
        </>
      )}
      <LightboxWrapper>
        <EditorContent editor={editor} />
      </LightboxWrapper>
      {showActions && (
        <Hint data-pq-editor-actions="1">
          {!readOnly && <HintText>{t('editor.hintPrefix')} <kbd>/</kbd> {t('editor.hintSuffix')}</HintText>}
          <EdActions>
            <EdActBtn type="button" data-testid="editor-copy-all" disabled={!hasContent}
              $tone={copyState === 'done' ? 'ok' : copyState === 'failed' ? 'bad' : undefined}
              title={t('editor.copyAllTip', { defaultValue: '내용 전체를 복사합니다 (서식 포함)' }) as string}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => { e.stopPropagation(); void copyAll(); }}>
              {copyState === 'done' ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
              <span>{copyState === 'done'
                ? t('editor.copied', { defaultValue: '복사됨' })
                : copyState === 'failed'
                  ? t('editor.copyFailed', { defaultValue: '복사 못 함' })
                  : t('editor.copyAll', { defaultValue: '복사' })}</span>
            </EdActBtn>
            {!readOnly && (
              <EdActBtn type="button" data-testid="editor-clear-all" disabled={!hasContent}
                title={t('editor.clearAllTip', { defaultValue: '내용을 모두 지웁니다' }) as string}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => { e.stopPropagation(); setClearAsk(true); }}>
                <TrashIcon size={13} />
                <span>{t('editor.clearAll', { defaultValue: '모두 지우기' })}</span>
              </EdActBtn>
            )}
          </EdActions>
        </Hint>
      )}
      <ConfirmDialog
        isOpen={clearAsk}
        onClose={() => setClearAsk(false)}
        onConfirm={clearAll}
        title={t('editor.clearAllTitle', { defaultValue: '내용을 모두 지울까요?' }) as string}
        message={t('editor.clearAllMsg', { defaultValue: '이 입력란의 글·그림·표가 모두 지워집니다. 지운 바로 뒤에는 Ctrl+Z(⌘Z)로 되돌릴 수 있어요.' }) as string}
        confirmText={t('editor.clearAll', { defaultValue: '모두 지우기' }) as string}
        cancelText={t('editor.linkCancel', { defaultValue: '취소' }) as string}
        variant="danger"
        zIndex={2400}
      />
    </EditorShell>
  );
}

const PlainFallback = styled.div`min-height:80px;`;

// 툴바 — 문서 에디터(PostEditor)와 같은 계열.
// 모든 폭에서 한 줄 + 옆으로 밀기 — 규칙·이유는 editorToolbarScroll(PostEditor 와 한 벌).
const Toolbar = styled.div`
  display:flex;align-items:center;gap:2px;padding:6px 8px;
  ${toolbarScrollCss}
  background:#F8FAFC;border-bottom:1px solid #E2E8F0;border-radius:10px 10px 0 0;
  /* top 은 스크롤 컨테이너가 --pq-sticky-top 으로 정한다 (PostEditor 주석 참조) */
  position:sticky;top:var(--pq-sticky-top,0px);z-index:5;
  @media (max-width:640px){padding:4px 6px;}
`;
const TGroup = styled.div`display:inline-flex;gap:2px;`;
const TSep = styled.div`width:1px;height:18px;background:#E2E8F0;margin:0 4px;flex-shrink:0;`;
const ToolBtn = styled.button<{ $active?: boolean }>`
  all:unset;cursor:pointer;min-width:28px;height:28px;padding:0 8px;
  display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;
  font-size:0.75rem;font-weight:700;border-radius:6px;
  color:${p => (p.$active ? '#0F766E' : '#475569')};
  background:${p => (p.$active ? '#F0FDFA' : 'transparent')};
  &:hover{background:${p => (p.$active ? '#CCFBF1' : '#E2E8F0')};color:#0F172A;}
  &:focus-visible{outline:2px solid #14B8A6;outline-offset:1px;}
`;
// 링크 입력줄 — window.prompt 대체 (CLAUDE.md 금지)
const LinkBar = styled.div`
  display:flex;align-items:center;gap:6px;padding:6px 8px;
  background:#FFFFFF;border-bottom:1px solid #E2E8F0;
`;
const LinkInput = styled.input`
  flex:1;min-width:0;height:28px;padding:0 10px;
  border:1px solid #E2E8F0;border-radius:6px;font-size:0.75rem;color:#334155;
  &:focus{outline:none;border-color:#14B8A6;box-shadow:0 0 0 3px rgba(20,184,166,.15);}
`;

const EditorShell = styled.div<{ $mh: number; $ro?: boolean }>`
  border:1px solid #E2E8F0;border-radius:10px;background:#FFF;display:flex;flex-direction:column;
  & .pq-editor-body{
    outline:none;padding:14px 16px;min-height:${p => p.$mh}px;font-size:0.875rem;line-height:1.65;color:#0F172A;
    overflow-wrap:anywhere;word-break:break-word;
  }
  & .pq-editor-body > * + *{margin-top:8px;}
  & .pq-editor-body p{margin:0;}
  & .pq-editor-body p.is-editor-empty:first-child::before{content:attr(data-placeholder);color:#94A3B8;float:left;height:0;pointer-events:none;}
  & .pq-editor-body h1{font-size:1.5rem;font-weight:700;margin:16px 0 4px;line-height:1.2;}
  & .pq-editor-body h2{font-size:1.1875rem;font-weight:700;margin:12px 0 4px;line-height:1.3;}
  & .pq-editor-body h3{font-size:1rem;font-weight:700;margin:10px 0 4px;line-height:1.4;}
  & .pq-editor-body ul,& .pq-editor-body ol{padding-left:22px;}
  & .pq-editor-body ul[data-type="taskList"]{padding-left:4px;list-style:none;}
  & .pq-editor-body ul[data-type="taskList"] li{display:flex;align-items:flex-start;gap:6px;}
  & .pq-editor-body ul[data-type="taskList"] li > label{margin-top:3px;}
  & .pq-editor-body ul[data-type="taskList"] li > label input{accent-color:#14B8A6;}
  & .pq-editor-body ul[data-type="taskList"] li > div{flex:1;}
  & .pq-editor-body ul[data-type="taskList"] li[data-checked="true"] > div{color:#94A3B8;text-decoration:line-through;}
  & .pq-editor-body blockquote{border-left:3px solid #14B8A6;padding:4px 12px;color:#475569;background:#F0FDFA;border-radius:4px;}
  & .pq-editor-body code{background:#F1F5F9;padding:1px 4px;border-radius:3px;font-family:monospace;font-size:0.75rem;}
  & .pq-editor-body pre{background:#0F172A;color:#E2E8F0;padding:12px 14px;border-radius:8px;overflow-x:auto;font-family:monospace;font-size:0.75rem;line-height:1.5;}
  & .pq-editor-body pre code{background:transparent;color:inherit;padding:0;}
  & .pq-editor-body hr{border:none;border-top:1px solid #E2E8F0;margin:14px 0;}
  & .pq-editor-body img{max-width:100%;border-radius:8px;display:block;margin:4px 0;}
  /* #378 — 끌어서 크기 조절 손잡이. Q docs 와 **같은 규칙**을 쓴다(단일 원천).
     읽기전용에서는 끄지 않으면 선택 아웃라인만 그려진다 — 못 끄는 손잡이는 거짓말이다.
     PostEditor 의 $editable 게이트와 같은 자리 (주석에 백틱을 쓰면 이 템플릿이 거기서 끊긴다). */
  & .pq-editor-body{ ${p => resizableImageCss(!p.$ro)} }
  & .pq-editor-body a{color:#0D9488;text-decoration:underline;text-decoration-color:#99F6E4;text-underline-offset:3px;}
  /* 표 (#151) — 문서 편집기와 같은 조각 한 벌(styles/pqTableCss, 2026-11-04). 넓은 표는 래퍼 안 가로 스크롤 */
  & .pq-editor-body { ${pqTableCss} }
  & .pq-editor-body ::selection{background:#CCFBF1;}
`;

const Hint = styled.div`padding:4px 8px 4px 16px;font-size:0.6875rem;color:#94A3B8;border-top:1px solid #F1F5F9;
  display:flex;align-items:center;gap:8px;min-height:40px;
  kbd{display:inline-block;padding:1px 5px;background:#F1F5F9;border:1px solid #E2E8F0;border-radius:3px;font-size:0.625rem;font-family:monospace;color:#475569;margin:0 2px;}
`;

const HintText = styled.span`flex:1;min-width:0;
  @media (max-width: 640px){ display:none; }
`;
// 우측 정렬은 margin-left:auto (읽기 전용이면 안내 글이 없어 이것만 있다)
const EdActions = styled.div`margin-left:auto;display:inline-flex;align-items:center;gap:2px;flex-shrink:0;`;
const EdActBtn = styled.button<{ $tone?: 'ok' | 'bad' }>`
  display:inline-flex;align-items:center;gap:4px;height:32px;padding:0 8px;border:none;border-radius:6px;
  background:transparent;font-size:0.75rem;font-weight:500;cursor:pointer;white-space:nowrap;
  color:${p => p.$tone === 'ok' ? '#0F766E' : p.$tone === 'bad' ? '#DC2626' : '#64748B'};
  &:hover:not(:disabled){background:#F1F5F9;color:#0F172A;}
  &:disabled{opacity:0.45;cursor:default;}
  @media (max-width: 640px){ height:36px; padding:0 10px; }
`;

const Bubble = styled.div`display:inline-flex;align-items:center;gap:2px;padding:3px;background:#0F172A;border-radius:8px;box-shadow:0 4px 12px rgba(15,23,42,0.25);`;
const BBtn = styled.button<{ $active?: boolean }>`
  border:none;background:${p => p.$active ? '#334155' : 'transparent'};
  color:${p => p.$active ? '#FFF' : '#CBD5E1'};
  padding:4px 8px;border-radius:5px;font-size:0.75rem;font-weight:600;cursor:pointer;min-width:24px;
  &:hover{background:#334155;color:#FFF;}
`;
const BSep = styled.div`width:1px;height:16px;background:#334155;margin:0 2px;`;
