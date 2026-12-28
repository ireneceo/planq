// 비용 탭·가져오기 창·통장 대조 창이 같이 쓰는 폼 조각과 오류 문구
import styled from 'styled-components';
import type { TFunction } from 'i18next';
import { ExpenseApiError } from '../../services/expenses';

export function expenseErrorText(t: TFunction<'qbill'>, e: unknown): string {
  const code = e instanceof ExpenseApiError ? e.code : '';
  if (code === 'owner_only') return t('errors.ownerOnly') as string;
  return t(`expense.err.${code || 'failed'}`, { defaultValue: t('expense.err.failedCode', { code: code || '-' }) as string }) as string;
}
/** «1,234,000» → 수. 비었거나 숫자가 아니면 null */
export function readMoney(v: string): number | null {
  const s = v.replace(/[,\s]/g, '');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

export const Field = styled.div`display: flex; flex-direction: column; gap: 6px; min-width: 0;`;
export const Label = styled.label`font-size: 0.75rem; font-weight: 600; color: #475569;`;
export const TextInput = styled.input`
  width: 100%; box-sizing: border-box; height: 44px; padding: 0 12px; border: 1px solid #E2E8F0; border-radius: 8px;
  font-family: inherit; font-size: 0.875rem; color: #0F172A; background: #FFF; font-variant-numeric: tabular-nums;
  &::placeholder { color: #94A3B8; }
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
  &:disabled { background: #F8FAFC; color: #64748B; }
`;
export const Two = styled.div`display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px;`;
export const Hint = styled.p`margin: 0; font-size: 0.75rem; line-height: 1.6; color: #64748B;`;
export const Err = styled.div`flex-shrink: 0; padding: 10px 12px; border-radius: 8px; background: #FEF2F2; color: #991B1B; font-size: 0.8125rem; line-height: 1.6;`;
export const SwitchRow = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 0.8125rem; color: #0F172A;`;
export const Chip = styled.span<{ $warn?: boolean }>`
  flex-shrink: 0; padding: 1px 8px; border-radius: 999px; font-size: 0.6875rem; font-weight: 600; white-space: nowrap;
  background: ${p => (p.$warn ? '#FEF3C7' : '#F1F5F9')}; color: ${p => (p.$warn ? '#92400E' : '#475569')};
`;
