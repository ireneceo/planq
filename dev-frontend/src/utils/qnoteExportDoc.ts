// Q note 내려받기·인쇄용 문서 조립 (2026-12-08 · Irene «노트도 문서처럼 다운로드 프린트 기능 다 넣어줘»)
//
// 화면이 이미 맞춰 둔 것(화자 이름·번역·요약·AI 추가 요청 결과·메모 본문)을 TipTap 문서 하나로 묶는다.
//   서버(routes/qnote_export.js)는 이 문서를 형식(PDF·워드·인쇄 HTML)만 바꾼다 — 조립은 여기 한 곳.
//   요약 칸 모양은 «문서로 저장»(qnoteSummaryDoc.buildSummaryDoc)과 같은 함수를 쓴다(표 판정 포함).
import { apiFetch } from '../contexts/AuthContext';
import { downloadBlob } from './download';
import { buildSummaryDoc } from './qnoteSummaryDoc';

type TiptapNode = { type: string; attrs?: Record<string, unknown>; content?: TiptapNode[]; text?: string; marks?: Array<{ type: string }> };

export interface NoteExportLine {
  speaker: string;
  text: string;
  translation?: string | null;
}

export interface NoteExportLabels {
  keyPoints: string;
  full: string;
  aiRequest: string;
  briefSummary: string;
  transcript: string;
  body: string;
  brief: string;
}

/** 머리 글자 — 음성 노트·메모가 같은 문구를 쓴다(요약 칸 이름은 «문서로 저장» 과 같은 키) */
// i18next TFunction 의 겹친 시그니처를 받으려고 두 번째 인자를 넓게 둔다(문자열 기본값만 넘긴다)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function noteExportLabels(t: (k: string, d?: any) => unknown): NoteExportLabels {
  return {
    keyPoints: String(t('page.summary.keyPointsLabel')),
    full: String(t('page.summary.fullLabel')),
    aiRequest: String(t('export.aiRequest', 'AI 추가 요청')),
    briefSummary: String(t('noteSummary.modeBrief', '간략요약')),
    transcript: String(t('export.transcript', '녹취')),
    body: String(t('export.body', '본문')),
    brief: String(t('export.brief', '회의 안내')),
  };
}

/** 노트 날짜 → 이 기기 시간대 YYYY-MM-DD (서버는 UTC 로 자르면 하루 어긋난다) */
export function noteDate(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : new Date();
  const v = isNaN(d.getTime()) ? new Date() : d;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
}

export interface NoteExportInput {
  title: string;
  /** 머리 줄 날짜 — 노트 날짜(이 기기 시간대 YYYY-MM-DD). 내려받은 날이 아니다 */
  date: string;
  /** 머리 줄 맨 위 작은 글자 — «회의록»·«메모» */
  kind: string;
  /** 머리 줄 날짜 뒤 — 참석자 등(날짜는 넣지 않는다 — date 와 두 번 찍힌다) */
  subtitle: string;
  brief?: string | null;
  keyPoints: string[];
  summary: string;
  /** 간략요약 — 총정리와 맞는 것만(낡았으면 넘기지 않는다). 총정리 위에 온다 */
  briefSummary?: string | null;
  aiRequest?: { prompt: string | null; result: string } | null;
  /** 메모(텍스트 노트) 본문 — TipTap JSON 문자열 또는 객체 */
  body?: unknown;
  /** 음성 노트 녹취 — 화자: 말 (+ 번역) */
  lines?: NoteExportLine[];
  labels: NoteExportLabels;
}

const h2 = (text: string): TiptapNode => ({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text }] });
const para = (text: string, marks?: Array<{ type: string }>): TiptapNode =>
  (text ? { type: 'paragraph', content: [{ type: 'text', text, ...(marks ? { marks } : {}) }] } : { type: 'paragraph' });

const h3 = (text: string): TiptapNode => ({ type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text }] });
const nodeText = (n: TiptapNode): string => (n.text || '') + (n.content || []).map(nodeText).join('');

/** 요약 글(«■ 제목» · «- 항목» 줄)을 문서 모양으로 — 줄마다 문단이면 소제목·목록이 구분되지 않는다.
 *  «■ » 줄 = 소제목, 이어지는 «- »·«• »·«· » 줄 = 글머리 목록. 나머지는 그대로 문단. 표(table)는 손대지 않는다. */
export function shapeSummaryBlocks(nodes: TiptapNode[]): TiptapNode[] {
  const out: TiptapNode[] = [];
  let list: TiptapNode | null = null;
  nodes.forEach((n) => {
    const txt = n.type === 'paragraph' && !(n.content || []).some((c) => c.type !== 'text') ? nodeText(n).trim() : null;
    const item = txt !== null ? /^[-•·]\s+(.+)$/.exec(txt) : null;
    if (item) {
      if (!list) { list = { type: 'bulletList', content: [] }; out.push(list); }
      list.content!.push({ type: 'listItem', content: [para(item[1])] });
      return;
    }
    list = null;
    const head = txt !== null ? /^[■□▶◆●]\s*(.+)$/.exec(txt) : null;
    out.push(head ? h3(head[1]) : n);
  });
  return out;
}

function parseBody(v: unknown): TiptapNode | null {
  if (!v) return null;
  if (typeof v === 'object') return v as TiptapNode;
  try {
    const j = JSON.parse(String(v));
    return j && typeof j === 'object' ? (j as TiptapNode) : null;
  } catch {
    // 옛 메모 — 평문 본문
    const lines = String(v).split('\n').map((l) => l.trim()).filter(Boolean);
    return lines.length ? { type: 'doc', content: lines.map((l) => para(l)) } : null;
  }
}

export function buildNoteExportDoc(input: NoteExportInput): TiptapNode {
  const { labels } = input;
  const content: TiptapNode[] = [];
  if (input.brief && input.brief.trim()) {
    content.push(h2(labels.brief));
    input.brief.split('\n').map((l) => l.trim()).filter(Boolean).forEach((l) => content.push(para(l)));
  }
  if (input.briefSummary && input.briefSummary.trim()) {
    const b = buildSummaryDoc([], input.briefSummary, { keyPoints: '', full: labels.briefSummary });
    shapeSummaryBlocks((b.content || []).filter((n) => n.type !== 'paragraph' || n.content)).forEach((n) => content.push(n));
  }
  // 요약 — «문서로 저장» 과 같은 모양
  if (input.keyPoints.length || input.summary) {
    const s = buildSummaryDoc(input.keyPoints, input.summary, { keyPoints: labels.keyPoints, full: labels.full });
    shapeSummaryBlocks((s.content || []).filter((n) => n.type !== 'paragraph' || n.content)).forEach((n) => content.push(n));
  }
  if (input.aiRequest && input.aiRequest.result.trim()) {
    content.push(h2(labels.aiRequest));
    if (input.aiRequest.prompt) content.push(para(input.aiRequest.prompt, [{ type: 'italic' }]));
    const s = buildSummaryDoc([], input.aiRequest.result, { keyPoints: '', full: '' });
    // buildSummaryDoc 이 붙인 빈 제목(full='')은 뺀다
    shapeSummaryBlocks((s.content || []).filter((n) => n.type !== 'heading')).forEach((n) => content.push(n));
  }
  const body = parseBody(input.body);
  if (body && Array.isArray(body.content) && body.content.length) {
    // 메모 제목은 본문 첫 줄에서 온다 — 첫 줄이 제목과 같으면 머리 줄과 두 번 찍히지 않게 뺀다
    const blocks = body.content.slice();
    if (blocks.length && nodeText(blocks[0]).trim() === input.title.trim()) blocks.shift();
    if (blocks.length) {
      if (content.length) content.push(h2(labels.body));   // 요약·AI 칸이 없으면 «본문» 머리도 필요 없다
      blocks.forEach((n) => content.push(n));
    }
  }
  if (input.lines && input.lines.length) {
    content.push(h2(labels.transcript));
    input.lines.forEach((l) => {
      const runs: TiptapNode[] = [];
      if (l.speaker) runs.push({ type: 'text', text: `${l.speaker}: `, marks: [{ type: 'bold' }] });
      runs.push({ type: 'text', text: l.text });
      // 번역은 원문 바로 아래 기울임 — 원문(들린 그대로)이 정본이고 번역은 곁들임이다.
      //   같은 문단 안에서 줄만 바꾼다 — 따로 문단이면 «원문↔번역» 간격이 «발화↔발화» 간격과 같아 짝이 안 보인다(2026-12-08 실측)
      if (l.translation && l.translation.trim() && l.translation.trim() !== l.text.trim()) {
        runs.push({ type: 'hardBreak' });
        runs.push({ type: 'text', text: `→ ${l.translation.trim()}`, marks: [{ type: 'italic' }] });
      }
      content.push({ type: 'paragraph', content: runs });
    });
  }
  if (!content.length) content.push({ type: 'paragraph' });
  return { type: 'doc', content };
}

export type NoteExportFormat = 'pdf' | 'docx' | 'html';

type ExportPayload = { title: string; subtitle: string; date: string; kind: string; content: TiptapNode; business_id?: number | null };
const payloadOf = (input: NoteExportInput, businessId?: number | null): ExportPayload => ({
  title: input.title, subtitle: input.subtitle, date: input.date, kind: input.kind,
  content: buildNoteExportDoc(input), business_id: businessId ?? null,
});

async function postExport(format: NoteExportFormat, payload: ExportPayload): Promise<Response> {
  const r = await apiFetch(`/api/qnote-export/${format}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!r.ok) {
    let msg = `HTTP ${r.status}`;
    try { const j = await r.json(); msg = j.message || msg; } catch { /* binary */ }
    throw new Error(msg);
  }
  return r;
}

/** 파일 이름 — 금지 글자 바꾸고, 60자에서 자르고, 끝의 마침표·공백을 뗀다(«…했습니다..pdf» 방지). 서버 fileBase 와 같은 규칙 */
export const fileSafe = (s: string) => {
  const v = (s || '').replace(/[\\/:*?"<>|\r\n\t]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/[.\s]+$/, '');
  return v || 'note';
};

export async function downloadNote(format: 'pdf' | 'docx', input: NoteExportInput, businessId?: number | null): Promise<void> {
  const r = await postExport(format, payloadOf(input, businessId));
  await downloadBlob(await r.blob(), `${fileSafe(input.title)}.${format}`);
}

/** 인쇄 — 서버가 만든 문서 PDF 와 같은 HTML 을 숨은 틀에 넣어 인쇄 창을 띄운다(지금 화면은 건드리지 않는다). */
export async function printNote(input: NoteExportInput, businessId?: number | null): Promise<void> {
  const r = await postExport('html', payloadOf(input, businessId));
  const html = await r.text();
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('data-testid', 'qnote-print-frame');
  frame.width = '0'; frame.height = '0';   // 크기는 속성으로 — 보이지 않는 인쇄용 틀
  frame.style.cssText = 'position:fixed;right:0;bottom:0;border:0;visibility:hidden;';
  document.body.appendChild(frame);
  const cleanup = () => { window.setTimeout(() => frame.remove(), 1000); };
  await new Promise<void>((resolve) => {
    frame.onload = () => resolve();
    frame.srcdoc = html;
  });
  const w = frame.contentWindow;
  if (!w) { cleanup(); throw new Error('print_unavailable'); }
  w.addEventListener('afterprint', cleanup, { once: true });
  w.focus();
  w.print();
  // afterprint 를 안 쏘는 브라우저 안전망
  window.setTimeout(cleanup, 60_000);
}
