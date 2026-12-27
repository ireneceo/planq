// 문서 본문(TipTap `content_json`) → **정화된 HTML**.
//
// 왜 공용인가: 같은 변환이 문서 상세(components/Docs/PostsPage)와 무로그인 열람
//   (pages/Guest/GuestDocsTab)에 둘 다 필요하다. 각자 만들면 확장 목록이 갈라져
//   한쪽에서만 표가 사라지거나 링크가 죽는다(memory feedback_copied_component_drifts_extract_shell).
//
// 왜 편집기를 안 쓰나: 읽기 전용 화면에 TipTap 인스턴스를 띄우면 편집기 번들을 통째로 싣고
//   **편집 표면**이 생긴다. 무인증 게스트 화면에는 둘 다 줄 이유가 없다. headless 변환이면
//   확장 목록만 공유하면 된다.
//
// ★ 정화는 **DOM 에 넣을 때만** 한다(`postContentToSafeHtml`). 변환 결과를 서버로 보내는
//   호출부도 있어서(AI 재작성 base_html · 문서 템플릿 저장) 변환 단계에서 깎으면 서식이 사라진다
//   — DOMPurify 설정 하나로 align·width 가 전멸한 전례가 있다
//   (memory feedback_dompurify_uri_regexp_all_attrs). 두 단계를 섞지 않는다.
import { generateHTML } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import { PqTable } from '../components/Docs/pqTable';
import { TableRow } from '@tiptap/extension-table-row';
import { PqTableCell, PqTableHeader } from '../components/Docs/editorTableCellFill';
import { SignatureField } from '../components/Docs/SignatureField';
import { textStyleExtensions } from '../components/Docs/editorTextStyle';
import { sanitizeRichText, wrapTables } from './sanitizeHtml';
import { ChartBlock } from '../components/Docs/ChartBlock';
import { pageBlockExtensions } from '../components/Docs/PageBlocks';
import { repairPageDoc } from '../components/Docs/pageBlockApi';
import { checklistExtensions } from '../components/Docs/editorChecklist';

/** 편집기와 **같은 확장 목록**. 여기서만 늘린다. */
//   ★ `link: false` — StarterKit v3 가 Link 를 자체 포함한다. 그대로 두고 우리 Link 를 또 넣으면
//     같은 이름의 mark 가 둘이 되어(`Duplicate extension names found: ['link']`) 어느 규칙으로
//     직렬화될지 보장되지 않는다. 편집기(PostEditor·RichEditor)와 **같은 처리**를 여기도 한다 —
//     이 파일은 서버로 보낼 HTML 을 만드는 곳이라, 갈라지면 저장본이 화면과 달라진다.
const EXTENSIONS = [StarterKit.configure({ link: false, document: false }), Link, Image,
  // 페이지 블록 + 문서 내용식(2026-11-30) — 편집기와 같은 한 벌. 빠지거나 다르면 블록 안 글이 사라지거나 문서 전체가 빈 문자열이 된다
  ...pageBlockExtensions(),
  // 표 — 편집기와 같은 PqTable(열 비율 % · 칸 하한 96 · .tableWrapper 래퍼를 변환기가 직접 만든다, 2026-11-04)
  PqTable, TableRow,
  // 칸 채우기 색(2026-10-12) — 편집기와 같은 칸 확장. 기본 칸으로 바꾸면 보기 화면에서 색이 빠진다
  PqTableHeader, PqTableCell,
  // 서명란(2026-09-22) — 빠지면 읽기·공유 화면에서 서명 자리가 통째로 사라진다(변환기가 모르는 노드는 버린다)
  SignatureField,
  // 글자색·배경·크기(2026-10-11) — 빠지면 그 mark 에서 throw 해 문서 통째로 빈 문자열이 된다
  ...textStyleExtensions,
  // 차트 블록(2026-11-16) — 빠지면 보기·게스트에서 차트가 통째로 사라진다(서명란과 같은 계열)
  ChartBlock,
  // 할 일 목록(2026-12-11) — 편집기(PostEditor)엔 10-05 부터 있었는데 여기 빠져 **체크 목록이 든 문서·메모는 변환이 throw → 본문 전체가 빈 문자열**이었다
  //   (노트 공유 링크 «메모가 안 나옴» 실측). 정화기는 체크 칸(input)을 지우고 표시값 data-type·data-checked 만 남긴다.
  ...checklistExtensions];

/**
 * 변환만 한다(정화 없음). 서버로 보낼 HTML 은 이 함수를 쓴다.
 * @returns 내용이 없거나 파싱에 실패하면 빈 문자열 — 호출부가 "본문 없음" 을 그릴 수 있게
 *   예외를 던지지 않는다.
 */
export function postContentToHtml(contentJson: unknown): string {
  // ★ 서버로 가는 HTML(AI 고쳐쓰기 base_html·문서 템플릿)에는 차트 그림(base64)을 싣지 않는다 — 데이터 조각만.
  //   그림 하나가 AI 입력 글자 한도(24,000자)를 먹어 뒤 본문이 잘린다(Fable 설계 1). 편집기가 조각을 다시 차트로 읽는다.
  return stripChartImages(renderHtml(contentJson));
}
function renderHtml(contentJson: unknown): string {
  if (!contentJson) return '';
  try {
    // 페이지 블록 구조를 먼저 맞춘다 — 단 수가 틀린 문서가 변환기에서 던지면 본문 전체가 빈 문자열이 된다
    return generateHTML(repairPageDoc(contentJson) as Record<string, unknown>, EXTENSIONS);
  } catch { return ''; }
}
export function stripChartImages(html: string): string {
  return html.includes('data-pq-chart') ? html.replace(/<div([^>]*\sdata-pq-chart="[^"]*"[^>]*)><img[^>]*><\/div>/g, '<div$1></div>') : html;
}
/** HTML 안 차트 개수 — AI 고쳐쓰기 뒤 차트가 빠졌는지 본다 */
export function countCharts(html: string): number {
  return (html.match(/data-pq-chart=/g) || []).length;
}

/** 화면에 넣을 HTML — 변환 + 정화 + 표 래핑. `dangerouslySetInnerHTML` 에는 **이것만** 쓴다. */
export function postContentToSafeHtml(contentJson: unknown): string {
  const html = renderHtml(contentJson);
  return html ? wrapTables(sanitizeRichText(html)) : '';
}
