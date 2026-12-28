// 내보내기 오류 코드 → 문구. 모르는 코드는 공통 문구 + 코드(숨기지 않는다).
import type { TFunction } from 'i18next';
import { ExportApiError } from '../../services/invoiceExports';

export function exportErrorText(t: TFunction<'qbill'>, e: unknown): string {
  const code = e instanceof ExportApiError ? e.code : '';
  if (code === 'owner_only') return t('errors.ownerOnly') as string;
  if (code) return t(`exports.err.${code}`, { defaultValue: t('exports.err.failedCode', { code }) as string }) as string;
  return (e as Error)?.message || (t('exports.err.failed') as string);
}
