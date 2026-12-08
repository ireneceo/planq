// Q note 내려받기·인쇄 (2026-12-08 · Irene «노트도 문서처럼 다운로드 프린트 기능 다 넣어줘»)
//
// 문서(posts)는 서버가 DB 에서 읽어 PDF·워드를 만든다. 노트 본문은 q-note(SQLite·별도 프로세스)에 있고
//   화자 이름·번역·요약을 화면이 이미 다 맞춰 들고 있다 — 같은 조립을 서버에 두 벌 두면 화면과 파일이 갈린다.
//   그래서 **화면이 조립한 TipTap 문서를 받아 형식만 바꿔 돌려준다**(PDF·워드·인쇄용 HTML).
//
// ★ 받은 내용을 **보낸 사람에게만** 돌려준다 — 남의 데이터를 읽는 문이 아니다(권한 판정 없음이 맞다).
//   그래도 지키는 것:
//   ① 노드 화이트리스트 — 이미지·차트·버튼 같은 노드는 버린다. 이미지 주소를 서버 렌더러가 가져가게 두면
//      «서버가 대신 가져오는 문»(SSRF)이 된다. 노트 보내기에는 글·목록·표만 있으면 된다.
//   ② 비용 — PDF 는 크롬 렌더라 per-user 분/일 한도 + 크기 상한.
//   ③ 머리 줄 워크스페이스 이름은 **멤버일 때만** 읽는다(이름 하나라도 남의 것을 싣지 않는다).
const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/auth');
const { perUserDaily } = require('../middleware/costGuard');
const { requestScope } = require('../middleware/workspaceContext');
const { errorResponse } = require('../middleware/errorHandler');

const ALLOWED_NODES = new Set([
  'doc', 'paragraph', 'heading', 'bulletList', 'orderedList', 'listItem', 'taskList', 'taskItem',
  'blockquote', 'codeBlock', 'horizontalRule', 'hardBreak', 'table', 'tableRow', 'tableCell', 'tableHeader', 'text',
]);
const ALLOWED_MARKS = new Set(['bold', 'italic', 'underline', 'strike', 'code', 'link']);
const MAX_JSON_CHARS = 3 * 1024 * 1024;   // 3MB — 2시간 회의 녹취(번역 포함)도 1MB 안팎이다
const MAX_NODES = 60000;

// 허용 노드만 남긴 깊은 사본. 모르는 노드는 버린다(자식 글도 같이 — 이미지 대체 글 같은 것은 없다).
function sanitize(node, counter) {
  if (!node || typeof node !== 'object' || !ALLOWED_NODES.has(node.type)) return null;
  counter.n += 1;
  if (counter.n > MAX_NODES) return null;
  const out = { type: node.type };
  if (node.type === 'text') {
    out.text = typeof node.text === 'string' ? node.text : '';
    if (Array.isArray(node.marks)) {
      const marks = node.marks.filter((m) => m && ALLOWED_MARKS.has(m.type))
        .map((m) => (m.type === 'link' ? { type: 'link', attrs: { href: String(m.attrs?.href || '') } } : { type: m.type }));
      if (marks.length) out.marks = marks;
    }
    return out;
  }
  if (node.attrs && typeof node.attrs === 'object') {
    const a = {};
    if (node.type === 'heading') a.level = Math.min(3, Math.max(1, Number(node.attrs.level) || 2));
    if (node.type === 'orderedList' && Number(node.attrs.start) > 0) a.start = Number(node.attrs.start);
    if (node.type === 'taskItem') a.checked = !!node.attrs.checked;
    if (node.type === 'tableCell' || node.type === 'tableHeader') {
      a.colspan = Math.max(1, Number(node.attrs.colspan) || 1);
      a.rowspan = Math.max(1, Number(node.attrs.rowspan) || 1);
    }
    if (Object.keys(a).length) out.attrs = a;
  }
  if (Array.isArray(node.content)) {
    out.content = node.content.map((c) => sanitize(c, counter)).filter(Boolean);
  }
  return out;
}

function readPayload(req) {
  const b = req.body || {};
  const title = String(b.title || '').trim().slice(0, 200) || 'note';
  const subtitle = String(b.subtitle || '').trim().slice(0, 500);
  // 머리 줄 날짜 = 노트 날짜(화면이 자기 시간대로 YYYY-MM-DD 로 보낸다 — 서버가 UTC 로 자르면 하루 어긋난다)
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || '')) ? String(b.date) : null;
  // 머리 줄 맨 위 작은 글자(«회의록»·«메모») — 없으면 «NOTE»
  const kind = String(b.kind || '').replace(/[\r\n]/g, ' ').trim().slice(0, 20) || 'note';
  let raw = b.content;
  if (typeof raw === 'string') {
    if (raw.length > MAX_JSON_CHARS) return { error: 'too_large' };
    try { raw = JSON.parse(raw); } catch { return { error: 'invalid_content' }; }
  } else if (JSON.stringify(raw || null).length > MAX_JSON_CHARS) {
    return { error: 'too_large' };
  }
  const counter = { n: 0 };
  const content = sanitize(raw, counter);
  if (!content || content.type !== 'doc') return { error: 'invalid_content' };
  if (counter.n > MAX_NODES) return { error: 'too_large' };
  return { title, subtitle, date, kind, content };
}

async function businessForHeader(req) {
  const scope = requestScope(req, req.body?.business_id);
  if (!scope.businessId) return {};
  const { assertMemberOrAbove } = require('../middleware/access_scope');
  if (!(await assertMemberOrAbove(req.user.id, scope.businessId, req.user.platform_role))) return {};
  const biz = await require('../models').Business.findByPk(scope.businessId, { attributes: ['name', 'brand_name', 'legal_name'] });
  return biz ? biz.toJSON() : {};
}

async function buildHtml(req, p) {
  const { postPdfHtml } = require('../services/pdfTemplates');
  const business = await businessForHeader(req);
  // 문서 PDF 와 같은 틀 — 머리 줄 «NOTE · 워크스페이스 · 날짜 · 부제(길이·참석자)»
  return postPdfHtml({
    title: p.title, category: p.kind, content_json: p.content, created_at: p.date || new Date().toISOString(),
  }, p.subtitle ? { name: p.subtitle } : null, business, null);
}

/** 파일 이름 — 화면 utils/qnoteExportDoc.fileSafe 와 같은 규칙(금지 글자 · 60자 · 끝 마침표/공백 떼기 — «…했습니다..pdf» 방지) */
function fileBase(title) {
  const v = String(title || '').replace(/[\\/:*?"<>|\r\n\t]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/[.\s]+$/, '');
  return v || 'note';
}

const limiter = perUserDaily('qnote-export', { perMin: 10, perDay: 200 });

router.post('/:format', authenticateToken, ...limiter, async (req, res, next) => { // audit-exempt: 아무것도 바꾸지 않는다 — 보낸 내용을 형식만 바꿔 보낸 사람에게 돌려준다
  try {
    const format = req.params.format;
    if (!['pdf', 'docx', 'html'].includes(format)) return errorResponse(res, 'not_found', 404);
    const p = readPayload(req);
    if (p.error) return errorResponse(res, p.error, p.error === 'too_large' ? 413 : 400);

    if (format === 'docx') {
      const { buildDocx, sendDocx } = require('../services/docxService');
      // 워드 머리 줄도 PDF 와 같은 정보 — «회의록 · 워크스페이스 · 날짜 · 참석자»
      const biz = await businessForHeader(req);
      const bizName = biz.legal_name || biz.brand_name || biz.name || '';
      const buf = await buildDocx({ title: p.title, subtitle: [p.kind === 'note' ? '' : p.kind, bizName, p.date, p.subtitle].filter(Boolean).join(' · '), content: p.content });
      return sendDocx(res, buf, fileBase(p.title));
    }
    const html = await buildHtml(req, p);
    if (format === 'html') {
      // 인쇄용 — 화면이 숨은 틀(iframe)에 넣어 인쇄 창을 띄운다. 스크립트 없음(본문은 전부 이스케이프된 글).
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      return res.send(html);
    }
    const { renderPdfFromHtml } = require('../services/pdfService');
    // 쪽 번호 — 여러 쪽 회의록을 인쇄해 돌려도 순서가 보이게(아래 여백 안, 머리는 비움)
    const pdf = await renderPdfFromHtml(html, {
      headerTemplate: '<div></div>',
      footerTemplate: '<div style="width:100%;font-size:8px;color:#94A3B8;text-align:center;"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    });
    const base = fileBase(p.title);
    const asciiName = base.replace(/[^\w-]/g, '_') || 'note';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${asciiName}.pdf"; filename*=UTF-8''${encodeURIComponent(`${base}.pdf`)}`);
    return res.send(pdf);
  } catch (err) { next(err); }
});

module.exports = router;
module.exports._fileBase = fileBase;
module.exports._sanitize = (n) => sanitize(n, { n: 0 });
