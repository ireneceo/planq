// 글 본문 서식 한 벌 — 서버가 만드는 문서(PDF·HTML 내려받기)용. 화면 정본 dev-frontend/src/styles/richTextCss.ts 와 같은 값이다.
//   제목 2 / 1.5 / 1.25em · 줄간격 1.65 · 문단 사이 0.75em. 본문 크기는 부르는 쪽이 정한다(PDF 12px).
//   숫자를 바꾸면 화면·메일(services/emailHtmlInline)·받은 메일(pages/QMail/mailSrcDoc)과 같이 바꾼다.
function richTextCss(sel) {
  const each = (list) => list.map((x) => `${sel} ${x}`).join(', ');
  return `
  ${sel} { line-height: 1.65; color: #334155; }
  ${each(['p', 'ul', 'ol', 'blockquote'])} { margin: 0 0 0.75em; }
  ${each(['h1', 'h2', 'h3', 'h4'])} { font-weight: 700; color: #0F172A; text-transform: none; }
  ${sel} h1 { font-size: 2em; line-height: 1.25; letter-spacing: -0.3px; margin: 0.9em 0 0.25em; }
  ${sel} h2 { font-size: 1.5em; line-height: 1.3; letter-spacing: -0.2px; margin: 0.9em 0 0.33em; }
  ${sel} h3 { font-size: 1.25em; line-height: 1.35; margin: 0.8em 0 0.4em; }
  ${sel} h4 { font-size: 1em; margin: 0.8em 0 0.5em; }
  ${sel} > :first-child { margin-top: 0; }
  ${each(['ul', 'ol'])} { padding-left: 1.4em; }
  ${sel} li { margin: 0; }
  ${sel} li + li { margin-top: 0.2em; }
  ${each(['li > p', 'li > ul', 'li > ol', 'td > p', 'th > p', 'blockquote > :last-child'])} { margin-bottom: 0; }
  ${sel} p:empty::before { content: '\\00a0'; }`;
}

module.exports = { richTextCss };
