// Q note 미팅 준비 — 사전 메모·물어볼 것 · 자료 보기 · «준비한 것 점검» (2026-12-14 · docs/QNOTE_MEETING_PREP_DESIGN.md)
//   생성자 본인만 쓰는 전용 라우트(q-note routers/prep_notes.py). 세션 응답에는 실리지 않는다.
import { apiFetch } from '../contexts/AuthContext';

const BASE = '/qnote/api';

export type PrepKind = 'note' | 'ask';
export type PrepAiStatus = 'covered' | 'partial' | 'missed';

export interface PrepCitation { utterance_id: number; quote: string; speaker: string; time: string }
export interface PrepItem {
  id: number;
  kind: PrepKind;
  text: string;
  sort: number;
  at_seconds: number | null;
  checked: boolean;
  checked_at: string | null;
  /** 서버가 모르는 값을 줄 수도 있다 — 화면은 아는 값만 칩으로 그린다(상태값 규약) */
  ai_status: string | null;
  ai_citations: PrepCitation[];
  ai_checked_at: string | null;
  ai_edited: boolean;
  created_at: string;
}
export interface PrepList { items: PrepItem[]; asks_total: number; asks_checked: number }

export class PrepError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) { super(code || `HTTP ${status}`); this.status = status; this.code = code; }
}

async function json<T>(res: Response): Promise<T> {
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.success) throw new PrepError(res.status, j.detail || j.message || '');
  return j.data as T;
}

const H = { 'Content-Type': 'application/json' };

export async function listPrep(sessionId: number, uiLanguage: string): Promise<PrepList> {
  return json<PrepList>(await apiFetch(`${BASE}/sessions/${sessionId}/prep?ui_language=${encodeURIComponent(uiLanguage)}`));
}
export async function addPrep(sessionId: number, kind: PrepKind, text: string, atSeconds?: number | null): Promise<PrepItem> {
  return json<PrepItem>(await apiFetch(`${BASE}/sessions/${sessionId}/prep`, {
    method: 'POST', headers: H, body: JSON.stringify({ kind, text, at_seconds: atSeconds ?? null }),
  }));
}
export async function updatePrep(
  sessionId: number, id: number,
  patch: { text?: string; kind?: PrepKind; checked?: boolean; sort?: number; ai_status?: PrepAiStatus | '' },
  uiLanguage?: string,
): Promise<PrepItem> {
  return json<PrepItem>(await apiFetch(`${BASE}/sessions/${sessionId}/prep/${id}`, {
    method: 'PUT', headers: H, body: JSON.stringify({ ...patch, ui_language: uiLanguage }),
  }));
}
export async function deletePrep(sessionId: number, id: number): Promise<void> {
  await json<unknown>(await apiFetch(`${BASE}/sessions/${sessionId}/prep/${id}`, { method: 'DELETE' }));
}
export async function runPrepCheck(sessionId: number, uiLanguage: string): Promise<PrepList> {
  return json<PrepList>(await apiFetch(`${BASE}/sessions/${sessionId}/prep/check`, {
    method: 'POST', headers: H, body: JSON.stringify({ ui_language: uiLanguage }),
  }));
}

export interface PrepDocText { id: number; title: string; source_type: string; text: string; truncated: boolean }
export async function getDocumentText(sessionId: number, docId: number): Promise<PrepDocText> {
  return json<PrepDocText>(await apiFetch(`${BASE}/sessions/${sessionId}/documents/${docId}/text`));
}
/** 직접 올린 자료 원본 — 인증이 필요해 blob 으로 받아 새 탭에 연다 */
export async function openDocumentOriginal(sessionId: number, docId: number): Promise<void> {
  const win = window.open('', '_blank');
  const res = await apiFetch(`${BASE}/sessions/${sessionId}/documents/${docId}/file`);
  if (!res.ok) { win?.close(); throw new PrepError(res.status, 'file_unavailable'); }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  if (win) win.location.href = url; else window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** 이 일정의 내 준비 노트(없으면 null) — 서버가 내 노트만 돌려준다 */
export async function findMyEventNote(businessId: number, eventId: number): Promise<{ id: number; status: string; prep_count?: number } | null> {
  const qs = new URLSearchParams({ business_id: String(businessId), event_id: String(eventId), limit: '1' });
  const res = await apiFetch(`${BASE}/sessions?${qs.toString()}`);
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.success) return null;
  const row = (j.data || [])[0];
  return row ? { id: row.id, status: row.status, prep_count: row.prep_count } : null;
}
