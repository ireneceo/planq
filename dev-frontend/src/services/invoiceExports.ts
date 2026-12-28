// 청구 내보내기 — 회계용 엑셀 · 홈택스 일괄발급 파일 (routes/invoice_exports.js · docs/HOMETAX_ACCOUNTING_EXPORT_DESIGN.md)
import { apiFetch } from '../contexts/AuthContext';
import { downloadBlob } from '../utils/download';

export interface HometaxUnit {
  key: string; invoice_id: number; installment_id: number | null;
  invoice_number: string; installment_no: number | null; installment_label: string | null;
  client_id: number | null; recipient_name: string | null;
  currency: string; supply: number; vat: number; amount: number;
  written_date: string | null; receipt_code: '01' | '02'; email_blank: boolean; reason: string | null;
}
export interface HometaxCandidates {
  supplier_missing: string[]; units: HometaxUnit[]; excluded: HometaxUnit[]; max_units: number; today: string;
}
export type HometaxLineState = 'waiting' | 'issued' | 'changed' | 'released';
export interface HometaxLine {
  id: number; invoice_id: number; installment_id: number | null; label: string; recipient_name: string;
  written_date: string; supply: number; vat: number; receipt_code: '01' | '02'; state: HometaxLineState; issued_no: string | null;
}
export interface HometaxBatch { batch_key: string; created_at: string; lines: HometaxLine[]; waiting: number; changed: number; open: boolean }

/** 서버가 준 오류 코드를 그대로 싣는다 — 화면이 qbill:exports.err.<code> 로 옮긴다 */
export class ExportApiError extends Error {
  code: string;
  constructor(code: string) { super(code); this.code = code; }
}

async function json<T>(r: Response): Promise<T> {
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) throw new ExportApiError(j?.code || j?.message || 'failed');
  return j.data as T;
}
async function file(url: string, fallback: string): Promise<void> {
  const r = await apiFetch(url);
  if (!r.ok) { await json(r); return; }
  const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '')?.[1] || fallback;
  await downloadBlob(await r.blob(), name);
}

const base = (businessId: number) => `/api/invoices/${businessId}/exports`;

export const downloadAccountingFile = (businessId: number, from: string, to: string, lang: string) =>
  file(`${base(businessId)}/accounting.xlsx?from=${from}&to=${to}&lang=${lang.startsWith('en') ? 'en' : 'ko'}`, `planq-accounting-${from}_${to}.xlsx`);

export const getHometaxCandidates = async (businessId: number) => json<HometaxCandidates>(await apiFetch(`${base(businessId)}/hometax/candidates`));
export const listHometaxBatches = async (businessId: number) => json<HometaxBatch[]>(await apiFetch(`${base(businessId)}/hometax`));

export async function createHometaxBatch(businessId: number, units: HometaxUnit[], writtenDate: string | null): Promise<{ batch_key: string; count: number }> {
  return json(await apiFetch(`${base(businessId)}/hometax`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      units: units.map(u => ({ invoice_id: u.invoice_id, installment_id: u.installment_id })),
      ...(writtenDate ? { written_date: writtenDate } : {}),
      // 화면에서 본 합 — 그 사이 금액이 바뀌었으면 서버가 409 로 돌려보낸다
      confirmed: { count: units.length, supply_total: units.reduce((a, u) => a + u.supply, 0), vat_total: units.reduce((a, u) => a + u.vat, 0) },
    }),
  }));
}
export const downloadHometaxFile = (businessId: number, batchKey: string) => file(`${base(businessId)}/hometax/${batchKey}/file`, `hometax-bulk-${batchKey}.xlsx`);
export async function releaseHometaxBatch(businessId: number, batchKey: string, ids?: number[]): Promise<void> {
  await json(await apiFetch(`${base(businessId)}/hometax/${batchKey}/release`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ids ? { ids } : {}),
  }));
}
