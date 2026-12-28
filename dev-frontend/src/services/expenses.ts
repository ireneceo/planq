// 비용·고정비·매입 가져오기 · 통장 입금 대조 (routes/expenses.js · routes/invoice_bank_match.js · docs/EXPENSE_BANK_MATCH_DESIGN.md)
import { apiFetch } from '../contexts/AuthContext';

export const EXPENSE_CATEGORIES = ['outsourcing', 'supplies', 'software', 'rent', 'marketing', 'travel', 'meals', 'fees', 'tax', 'other'] as const;
export const OVERHEAD_CATEGORIES = ['payroll', 'rent', 'saas', 'legal', 'benefits', 'marketing', 'other'] as const;
export const OVERHEAD_CYCLES = ['monthly', 'quarterly', 'yearly'] as const;

export interface Expense {
  id: number; incurred_on: string; vendor_name: string | null; vendor_biz_no: string | null; description: string | null; category: string;
  supply_amount: number; vat_amount: number; total_amount: number; currency: string;
  counted: boolean; exclude_reason: 'overhead' | 'not_expense' | null; source: 'manual' | 'hometax' | 'legacy';
  project_id: number | null; project_name: string | null;
}
export interface ExpenseTotals { counted_total: number; count: number; excluded_count: number; currency: string }
export interface ExpenseList { rows: Expense[]; total: number; totals: ExpenseTotals }
export interface Overhead { id: number; category: string; name: string; amount: number; cycle: string; starts_at: string | null; ends_at: string | null }

export class ExpenseApiError extends Error {
  code: string;
  constructor(code: string) { super(code); this.code = code; }
}
async function body(r: Response) {
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) throw new ExpenseApiError(j?.code || j?.message || 'failed');
  return j;
}
const send = async <T,>(url: string, method: string, data?: unknown): Promise<T> => (await body(await apiFetch(url, {
  method, ...(data === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
}))).data as T;

const base = (businessId: number) => `/api/expenses/${businessId}`;

export async function listExpenses(businessId: number, q: Record<string, string | number>): Promise<ExpenseList> {
  const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '').map(([k, v]) => [k, String(v)]));
  const j = await body(await apiFetch(`${base(businessId)}?${qs.toString()}`));
  return { rows: j.data, total: j.pagination.total, totals: j.pagination.totals };
}
export const createExpense = (b: number, d: unknown) => send<Expense>(base(b), 'POST', d);
export const updateExpense = (b: number, id: number, d: unknown) => send<Expense>(`${base(b)}/${id}`, 'PUT', d);
export const deleteExpense = (b: number, id: number) => send<{ id: number }>(`${base(b)}/${id}`, 'DELETE');

export const listOverheads = (b: number) => send<{ items: Overhead[]; monthly_total: number; currency: string }>(`${base(b)}/overheads`, 'GET');
export const createOverhead = (b: number, d: unknown) => send<Overhead>(`${base(b)}/overheads`, 'POST', d);
export const updateOverhead = (b: number, id: number, d: unknown) => send<Overhead>(`${base(b)}/overheads/${id}`, 'PUT', d);
export const deleteOverhead = (b: number, id: number) => send<{ id: number }>(`${base(b)}/overheads/${id}`, 'DELETE');

// ── 표 읽기(붙여 넣기·엑셀) — 매입과 통장이 같은 모양 ──
export type ColumnMapping = Record<string, number | number[]>;
export interface TableInput { text?: string; file?: File | null; header_row?: number; mapping?: ColumnMapping }
export interface NeedsMapping { needs_mapping: true; sample: string[][]; header_row: number; mapping: ColumnMapping; roles: { key: string; required: boolean; multi: boolean }[] }

async function sendTable<T>(url: string, input: TableInput): Promise<T> {
  const f = new FormData();
  if (input.file) f.append('file', input.file); else f.append('text', input.text || '');
  if (input.mapping) { f.append('header_row', String(input.header_row)); f.append('mapping', JSON.stringify(input.mapping)); }
  return (await body(await apiFetch(url, { method: 'POST', body: f }))).data as T;
}

export type PurchaseAction = 'add' | 'overhead' | 'not_expense' | 'skip';
export interface PurchaseLine {
  key: string; date: string; vendor_name: string | null; vendor_biz_no: string | null; description: string | null;
  supply: number; vat: number; total: number; total_differs: boolean; status: 'new' | 'exists' | 'same_as_manual'; remembered: boolean;
  action: PurchaseAction; category: string; project_id: number | null;
}
export interface PurchasePreview { needs_mapping?: false; read: number; used: number; counts: { new: number; exists: number; same_as_manual: number }; skipped: { unreadable: number; zero: number }; lines: PurchaseLine[] }
export interface PurchaseResult { created: number; excluded: number; exists: number; skipped: number }
export const previewPurchases = (b: number, i: TableInput) => sendTable<PurchasePreview | NeedsMapping>(`${base(b)}/import/preview`, i);
export const applyPurchases = (b: number, items: PurchaseLine[]) => send<PurchaseResult>(`${base(b)}/import/apply`, 'POST', { items });

export type BankResult = 'used' | 'paid' | 'sure' | 'candidate' | 'bundle' | 'amount_differs' | 'none';
export interface BankLine { bank_ref: string; date: string; time: string; amount: number; text: string; result: BankResult; units: string[]; diff: number | null; duplicate: boolean }
export interface BankUnit { key: string; invoice_id: number; installment_id: number | null; installment_no: number | null; invoice_number: string; title: string; label: string | null; client_name: string; amount: number; due_date: string | null }
export interface BankPreview { needs_mapping?: false; read: number; counts: Record<BankResult, number>; skipped: { unreadable: number; withdrawal: number }; lines: BankLine[]; units: BankUnit[] }
export interface BankApplyResult { applied: number; amount: number; skipped: { bank_ref: string; reason: string }[] }
export interface BankApplyItem { bank_ref: string; date: string; time: string; amount: number; text: string; units: { invoice_id: number; installment_id: number | null }[] }
export const previewBank = (b: number, i: TableInput) => sendTable<BankPreview | NeedsMapping>(`/api/invoices/${b}/bank-match/preview`, i);
export const applyBank = (b: number, items: BankApplyItem[]) => send<BankApplyResult>(`/api/invoices/${b}/bank-match/apply`, 'POST', { items });
