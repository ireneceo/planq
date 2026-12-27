// 글 본문 서식 한 벌 (2026-12-27) — 제목 크기·줄간격·문단 간격·목록·인용. **편집기와 보기 화면이 같은 조각**을 붙인다.
//
//   Irene: "메일 보내기 받기 여러 작성폼에서 문서 다른 에디터 다 글의 제목표시 줄간격 등이 통일된 상태에 가독성있게 …
//          제대로 정돈되어 있지 않은 곳이 너무 많아."
//   점검 결과 같은 글이 화면마다 달랐다(본문 13·13.5·14·15px / 제목1 16~30px / 줄간격 1.6~1.75 / 문단 사이 0~14px) —
//   열두 곳이 각자 h1·p 를 적고 있었다. 이 파일이 정본이고 새 화면은 이것만 붙인다(다시 적지 않는다 — 가드 richtext).
//
//   기준 (문서 편집기 값 — 2026-10-29 «엔터값 다음은 더 넓어야» · 2026-11-04 «#가 왜 h2 로 나와?» 로 정한 것 그대로)
//     본문 0.875rem · 줄간격 1.65 · 문단 사이 0.75em · 제목 2 / 1.5 / 1.25em(본문 대비) · 제목은 아래 글에 붙는다(아래 0.5em)
//   제목이 em 이라 본문 크기만 바꾸는 화면(웹페이지 보기 1rem · 설문 0.9375rem)도 비율이 같다.
//   ★ 같은 값의 짝 — 보내는 메일 dev-backend/services/emailHtmlInline.js · 받은 메일 pages/QMail/mailSrcDoc.ts ·
//     PDF·내려받기 dev-backend/utils/richTextCss.js. 숫자를 바꾸면 넷을 같이 바꾼다.
//   ★ 붙이는 자리는 글 블록(p·h1·ul…)의 **바로 위 부모**다(«> * + *» 로 간격을 준다).
//   ★ styled 템플릿 안 주석에 백틱 금지(템플릿이 끊긴다).
import { css } from 'styled-components';
import { pqTableCss } from './pqTableCss';
import { checklistViewCss } from '../components/Docs/checklistStyles';

/** 글자 규칙 — 편집기 둘(PostEditor·RichEditor)과 보기 조각이 같이 쓴다. 표·그림·할 일 칸은 편집기마다 따로 붙인다. */
export const richTextCss = css`
  font-size: 0.875rem; line-height: 1.65; color: #334155;
  overflow-wrap: anywhere; word-break: break-word;
  & :where(p, ul, ol, blockquote, h1, h2, h3, h4) { margin: 0; }
  /* 간격은 위쪽으로만 — :where 라 표·차트·페이지 블록 자기 여백과 아래 제목 규칙이 이긴다 */
  & > * + *, & :where(blockquote, [data-pq-section], [data-pq-card], [data-pq-column]) > * + * { margin-top: 0.75em; }
  & :where(li, td, th) > * + * { margin-top: 0.25em; }
  & h1 { font-size: 2em; font-weight: 700; color: #0F172A; margin-top: 0.9em; line-height: 1.25; letter-spacing: -0.3px; }
  & h2 { font-size: 1.5em; font-weight: 700; color: #0F172A; margin-top: 0.9em; line-height: 1.3; letter-spacing: -0.2px; }
  & h3, & h4 { font-size: 1.25em; font-weight: 700; color: #1E293B; margin-top: 0.8em; line-height: 1.35; }
  & h4 { font-size: 1em; }
  & :is(h1, h2, h3, h4) + :is(p, ul, ol, blockquote) { margin-top: 0.5em; }
  & > :first-child, & :where(li, blockquote, td, th) > :first-child { margin-top: 0; }
  & ul, & ol { padding-left: 1.4em; }
  & li + li { margin-top: 0.2em; }
  & li::marker { color: #94A3B8; }
  & ol > li::marker { font-weight: 600; }
  & blockquote { border-left: 3px solid #14B8A6; padding: 4px 12px; background: #F0FDFA; border-radius: 0 6px 6px 0; }
  & a { color: #0D9488; text-decoration: underline; text-underline-offset: 3px; }
  & hr { border: none; border-top: 1px solid #E2E8F0; margin: 1em 0; }
  & code { background: #F1F5F9; padding: 2px 6px; border-radius: 4px; font-size: 0.75rem; font-family: 'SFMono-Regular', Menlo, Consolas, monospace; color: #BE185D; }
  & pre { background: #1E293B; color: #E2E8F0; padding: 12px 14px; border-radius: 8px; font-size: 0.75rem; line-height: 1.6; overflow-x: auto; }
  & pre code { background: transparent; color: inherit; padding: 0; }
`;

/** HTML 로 그리는 보기 화면 — 글자 규칙 + 표 + 그림 + 할 일 칸. 상자 여백·배경만 화면이 적는다. */
export const richTextViewCss = css`
  ${richTextCss}
  ${pqTableCss}
  ${checklistViewCss}
  /* Enter 로 만든 빈 줄(<p></p>)은 높이가 0 이라 접힌다 — 편집기처럼 한 줄 자리를 지킨다 */
  & p:empty::before { content: '\\00a0'; }
  & img { max-width: 100%; height: auto; }
`;

/** 서명본(서버가 조립한 HTML) — 글자는 같고, 표만 서명 칸·명단 표와 섞여 있어 단순한 칸 선으로 둔다(정본 = 서버 signedDocument SIGNED_CSS). */
export const signedBodyCss = css`
  ${richTextCss}
  ${checklistViewCss}
  & p:empty::before { content: '\\00a0'; }
  & table { border-collapse: collapse; width: 100%; }
  & th, & td { border: 1px solid #E2E8F0; padding: 6px 8px; }
  & img { max-width: 100%; }
`;
