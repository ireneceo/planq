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
    transcript: String(t('export.transcript', '녹취')),
    body: String(t('export.body', '본문')),
    brief: String(t('export.brief', '회의 안내')),
  };
}

export interface NoteExportInput {
  title: string;
  subtitle: string;
  brief?: string | null;
  keyPoints: string[];
  summary: string;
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
  // 요약 — «문서로 저장» 과 같은 모양
  if (input.keyPoints.length || input.summary) {
    const s = buildSummaryDoc(input.keyPoints, input.summary, { keyPoints: labels.keyPoints, full: labels.full });
    (s.content || []).forEach((n) => { if (n.type !== 'paragraph' || n.content) content.push(n); });
  }
  if (input.aiRequest && input.aiRequest.result.trim()) {
    content.push(h2(labels.aiRequest));
    if (input.aiRequest.prompt) content.push(para(input.aiRequest.prompt, [{ type: 'italic' }]));
    const s = buildSummaryDoc([], input.aiRequest.result, { keyPoints: '', full: '' });
    // buildSummaryDoc 이 붙인 빈 제목(full='')은 뺀다
    (s.content || []).filter((n) => n.type !== 'heading').forEach((n) => content.push(n));
  }
  const body = parseBody(input.body);
  if (body && Array.isArray(body.content) && body.content.length) {
    content.push(h2(labels.body));
    body.content.forEach((n) => content.push(n));
  }
  if (input.lines && input.lines.length) {
    content.push(h2(labels.transcript));
    input.lines.forEach((l) => {
      const runs: TiptapNode[] = [];
      if (l.speaker) runs.push({ type: 'text', text: `${l.speaker}: `, marks: [{ type: 'bold' }] });
      runs.push({ type: 'text', text: l.text });
      content.push({ type: 'paragraph', content: runs });
      // 번역은 원문 바로 아래 기울임 — 원문(들린 그대로)이 정본이고 번역은 곁들임이다
      if (l.translation && l.translation.trim() && l.translation.trim() !== l.text.trim()) {
        content.push(para(`→ ${l.translation.trim()}`, [{ type: 'italic' }]));
      }
    });
  }
  if (!content.length) content.push({ type: 'paragraph' });
  return { type: 'doc', content };
}

export type NoteExportFormat = 'pdf' | 'docx' | 'html';

async function postExport(format: NoteExportFormat, payload: { title: string; subtitle: string; content: TiptapNode; business_id?: number | null }): Promise<Response> {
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

const fileSafe = (s: string) => (s || 'note').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);

export async function downloadNote(format: 'pdf' | 'docx', input: NoteExportInput, businessId?: number | null): Promise<void> {
  const content = buildNoteExportDoc(input);
  const r = await postExport(format, { title: input.title, subtitle: input.subtitle, content, business_id: businessId ?? null });
  await downloadBlob(await r.blob(), `${fileSafe(input.title)}.${format}`);
}

/** 인쇄 — 서버가 만든 문서 PDF 와 같은 HTML 을 숨은 틀에 넣어 인쇄 창을 띄운다(지금 화면은 건드리지 않는다). */
export async function printNote(input: NoteExportInput, businessId?: number | null): Promise<void> {
  const content = buildNoteExportDoc(input);
  const r = await postExport('html', { title: input.title, subtitle: input.subtitle, content, business_id: businessId ?? null });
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
