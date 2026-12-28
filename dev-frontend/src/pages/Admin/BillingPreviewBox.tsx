// «저장하면 얼마가 되는지» 상자 + 저장 전 계산 훅 — 할인·추가 옵션 모달이 같이 쓴다. 금액은 서버 계산만 그린다.
import { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { AdminBillingError, previewAdminBilling, type AdminBillingPreview } from '../../services/admin';
import { formatPrice, type Currency } from '../../services/plan';

/** 서버 오류 코드 → 화면 문장 */
export function useBillingError() {
  const { t } = useTranslation('admin');
  return (e: unknown, maxPct?: number): string => {
    const code = e instanceof Error ? e.message : '';
    const d = e instanceof AdminBillingError ? e.data : null;
    const max = code === 'discount_too_large' && d?.max !== undefined ? formatPrice(d.max, (d.currency || 'KRW') as Currency) : (d?.max ?? maxPct);
    return t(`wsBilling.err.${code}`, { max, defaultValue: t('wsBilling.err.unknown') as string }) as string;
  };
}

type Draft = Parameters<typeof previewAdminBilling>[1];
/** 값이 바뀌고 300ms 뒤 서버에 계산을 맡긴다. draft=null 이면 부르지 않는다. 늦게 온 옛 답은 버린다 */
export function useBillingDraft(businessId: number, draft: Draft | null) {
  const [data, setData] = useState<AdminBillingPreview | null>(null);
  const [error, setError] = useState<unknown>(null);
  const seq = useRef(0);
  const key = draft ? JSON.stringify(draft) : '';
  useEffect(() => {
    const mine = ++seq.current;
    if (!key) { setData(null); setError(null); return; }
    const timer = setTimeout(async () => {
      try {
        const d = await previewAdminBilling(businessId, JSON.parse(key));
        if (seq.current === mine) { setData(d); setError(null); }
      } catch (e) {
        if (seq.current === mine) { setData(null); setError(e); }
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [businessId, key]);
  return { data, error };
}

export default function BillingPreviewBox({ before, after }: { before: AdminBillingPreview; after: AdminBillingPreview | null }) {
  const { t } = useTranslation('admin');
  const now = after || before;
  const cycle = now.recurring ? t(`wsBilling.next.${now.recurring.cycle}`) : '';
  const p = now.pending;
  return (
    <Box data-testid="billing-preview-box" aria-live="polite">
      <Head>{t('wsBilling.preview.title')}</Head>
      <Line>
        <span>{t('wsBilling.preview.recurring')}{cycle && ` · ${cycle}`}</span>
        {now.recurring
          ? <Amounts>
              {before.recurring && before.recurring.amount !== now.recurring.amount && <s>{formatPrice(before.recurring.amount, before.recurring.currency)}</s>}
              <strong data-testid="billing-preview-amount">{formatPrice(now.recurring.amount, now.recurring.currency)}</strong>
            </Amounts>
          : <Reason>{t(`wsBilling.next.${now.recurring_reason || 'free'}`)}</Reason>}
      </Line>
      {now.discount_ends_before_next && <Reason data-testid="discount-ends-before">{t('wsBilling.preview.endsBefore')}</Reason>}
      {p && (p.frozen
        ? <Reason>{t('wsBilling.preview.pendingFrozen', { amount: formatPrice(p.amount, p.currency) })}</Reason>
        : <Line>
            <span>{t('wsBilling.preview.pending')}</span>
            <Amounts>{p.amount !== p.amount_after && <s>{formatPrice(p.amount, p.currency)}</s>}<strong>{formatPrice(p.amount_after, p.currency)}</strong></Amounts>
          </Line>)}
      <Reason>{t('wsBilling.preview.notify')}</Reason>
    </Box>
  );
}

const Box = styled.div`background: #F8FAFC; border-radius: 8px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px;`;
const Head = styled.div`font-size: 0.75rem; font-weight: 700; color: #0F172A;`;
const Line = styled.div`display: flex; justify-content: space-between; align-items: baseline; gap: 12px; flex-wrap: wrap; font-size: 0.8125rem; color: #475569;`;
const Amounts = styled.span`display: inline-flex; gap: 8px; align-items: baseline; s { color: #94A3B8; font-size: 0.75rem; } strong { color: #0F172A; font-weight: 700; }`;
const Reason = styled.span`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
