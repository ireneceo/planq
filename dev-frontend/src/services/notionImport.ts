// 이사 도우미 — 노션에서 옮기기 API (docs/NOTION_IMPORT_DESIGN.md) — 서버 routes/notion_import.js
import { apiFetch } from '../contexts/AuthContext';

export type ImportStatus = 'scanning' | 'ready' | 'moving' | 'done' | 'failed' | 'undoing' | 'undone';
export type ImportHold = 'old' | 'empty' | 'secret';
export interface ImportJob { id: number; status: ImportStatus; phase: string; error_code: string | null; workspace_name: string; vlevel: 'L1' | 'L3'; can_retry: boolean; connected: boolean }
export interface ImportEstimate {
  page: number; table: number; file: number; rows: number; bytes: number; as_is: number; changed: number; cannot: number;
  selected: number; selected_files: number; selected_bytes: number;
  holds: Partial<Record<ImportHold, { n: number; selected: number }>>;
  reasons: { changed: Record<string, number>; cannot: Record<string, number> };
  storage: { free: number | null; need: number; over_files: number; over_bytes: number };
}
interface Count { picked: number; moved: number; already?: number }
export interface ImportResult {
  page: Count; table: Count; file: Count; rows: Count; total: Count; missing: Record<string, number>;
  links_kept: number; kept: number; undone: number; failed: number; private_docs: number; private_secret: number;
}
export interface ImportState {
  available: boolean; job: ImportJob | null; others?: number; can_undo?: boolean; past?: { id: number; workspace_name: string; finished_at: string; moved: number }[];
  progress?: { found?: number; read?: number; pages?: number; tables?: number; files?: number; total?: number; done?: number };
  estimate?: ImportEstimate; result?: ImportResult;
}
export interface ImportItem {
  id: number; kind: 'page' | 'table' | 'file'; title: string; root_title: string | null; in_table: boolean; row_count: number | null; size: number | null;
  verdict: string; reasons: Record<string, number> | null; hold: ImportHold | null; selected: boolean; state: string; error_code: string | null; target_type: string | null; target_id: number | null;
}

async function json<T>(r: Response): Promise<T> {
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) throw new Error(j?.message || `http_${r.status}`);
  return j.data as T;
}
const base = (biz: number) => `/api/notion-import/${biz}`;
const post = (url: string, body: unknown = {}) => apiFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const getImport = async (biz: number): Promise<ImportState> => json(await apiFetch(base(biz)));
export const connectNotion = async (biz: number): Promise<{ url: string }> => json(await post(`${base(biz)}/connect`));
export const selectItems = async (biz: number, id: number, body: { ids?: number[]; hold?: ImportHold; selected: boolean }): Promise<ImportEstimate> => json(await post(`${base(biz)}/${id}/select`, body));
export type ImportAction = 'move' | 'retry' | 'stop' | 'undo' | 'share-team';
export const actImport = async (biz: number, id: number, action: ImportAction, body: unknown = {}): Promise<unknown> => json(await post(`${base(biz)}/${id}/${action}`, body));
export async function listItems(biz: number, id: number, filter: string, offset = 0): Promise<{ rows: ImportItem[]; total: number }> {
  const r = await apiFetch(`${base(biz)}/${id}/items?filter=${filter}&offset=${offset}`);
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) throw new Error(j?.message || `http_${r.status}`);
  return { rows: j.data, total: j.pagination.total };
}

// 공개 버튼을 그려도 되는가 — 서버에 노션 열쇠가 있고 열어 둔 때만 참. 못 물어보면 그리지 않는다(기능 없이 버튼만 보이지 않게).
let openOnce: Promise<boolean> | null = null;
export function notionImportOpen(): Promise<boolean> {
  openOnce ??= fetch('/api/notion-import/open').then((r) => r.json()).then((j) => j?.data?.open === true).catch(() => { openOnce = null; return false; });
  return openOnce;
}
