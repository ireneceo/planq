// 워크스페이스 상세 — 할인 · 추가 옵션 · 다음 정기 청구 세 절 (2026-12-28). 금액은 서버(/billing-preview) 값만 그린다.
import { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { fetchAdminBilling, type AdminBillingPreview, type AdminBusinessDetail } from '../../services/admin';
import { formatPrice, type PaymentLineItem } from '../../services/plan';
import { SecondaryBtn } from './adminModalKit';
import { Dim, KLabel, KV, KValue, Section, SectionHead, SectionTitle } from './adminSectionKit';
import BillingDiscountModal from './BillingDiscountModal';
import BillingAddonsModal from './BillingAddonsModal';
import { untilDay } from './untilDay';

export default function BusinessBillingSection({ detail, onChanged }: { detail: AdminBusinessDetail; onChanged: () => Promise<void> }) {
  const { t } = useTranslation('admin');
  const { t: tp } = useTranslation('plan');
  const [data, setData] = useState<AdminBillingPreview | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<'discount' | 'addons' | null>(null);
  const seq = useRef(0);
  const { id, timezone } = detail;

  const load = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const d = await fetchAdminBilling(id);
      if (seq.current === mine) { setData(d); setFailed(false); }
    } catch { if (seq.current === mine) setFailed(true); }
  }, [id]);
  // detail 은 요금제·체험·면제를 바꿀 때마다 새로 온다 — 그때 금액도 다시 읽는다
  useEffect(() => { load(); }, [load, detail]);
  useEffect(() => { setData(null); setOpen(null); }, [id]);

  if (failed && !data) {
    return (
      <Section>
        <SectionTitle>{t('wsBilling.next.title')}</SectionTitle>
        <KV><Dim>{t('wsBilling.next.loadFailed')}</Dim><SecondaryBtn type="button" onClick={load}>{t('wsBilling.next.retry')}</SecondaryBtn></KV>
      </Section>
    );
  }
  if (!data) return null;

  const saved = async () => { await Promise.all([load(), onChanged()]); };   // 사용량 한도도 같이 바뀐다
  const d = data.discount;
  const addonName = (code: string, label = code) => tp(`payDue.addonName.${code}`, { defaultValue: label }) as string;
  const lineName = (l: PaymentLineItem) => {
    if (l.kind === 'plan') return tp('payDue.linePlan', { name: t(`list.planBadge.${l.code}`) });
    if (l.kind === 'admin_discount') return l.pct ? tp('payDue.lineDiscountPct', { pct: l.pct }) : tp('payDue.lineDiscount');
    if (l.kind === 'referral_discount') return tp('payDue.lineReferral', { pct: l.pct });
    if (l.kind === 'survey_discount') return tp('payDue.lineSurvey', { pct: l.pct });
    return `${tp('payDue.lineAddon', { name: addonName(l.code, l.label), qty: l.quantity || 1 })}${(l.months || 1) > 1 ? tp('payDue.lineMonths', { months: l.months }) : ''}`;
  };
  const r = data.recurring;
  const canEdit = data.addons.some(a => a.editable);

  return (
    <>
      <Section data-testid="admin-biz-discount">
        <SectionHead>
          <SectionTitle>{t('wsBilling.discount.title')}</SectionTitle>
          <SecondaryBtn type="button" data-testid="admin-biz-set-discount" onClick={() => setOpen('discount')}>{t('wsBilling.discount.set')}</SecondaryBtn>
        </SectionHead>
        <KV>
          <KLabel>{t('wsBilling.discount.status')}</KLabel>
          <Wrap>
            {d ? (
              <>
                <strong>{d.type === 'percent' ? `${d.value}%` : t('wsBilling.discount.perMonth', { amount: formatPrice(d.value, d.currency || data.currency) })}</strong>
                <Dim>{d.until ? t('wsBilling.discount.untilDay', { date: untilDay(d.until, timezone) }) : t('wsBilling.discount.forever')}</Dim>
                {d.expired && <Dim>· {t('wsBilling.discount.expired')}</Dim>}
              </>
            ) : <Dim>{t('wsBilling.discount.none')}</Dim>}
          </Wrap>
        </KV>
        {d?.note && <KV><KLabel>{t('wsBilling.discount.note')}</KLabel><KValue>{d.note}</KValue></KV>}
        {d && data.exempt && <Dim>{t('wsBilling.discount.exemptNote')}</Dim>}
      </Section>

      <Section data-testid="admin-biz-addons">
        <SectionHead>
          <SectionTitle>{t('wsBilling.addons.title')}</SectionTitle>
          {canEdit && <SecondaryBtn type="button" data-testid="admin-biz-set-addons" onClick={() => setOpen('addons')}>{t('wsBilling.addons.set')}</SecondaryBtn>}
        </SectionHead>
        {!canEdit && <Dim>{t('wsBilling.addons.none')}</Dim>}
        {data.addons.filter(a => a.editable || a.units > 0).map(a => (
          <Line key={a.code}>
            <span>{addonName(a.code)}</span>
            <span>
              {a.units > 0 ? t('wsBilling.addons.value', { n: a.units, price: formatPrice(a.unit_price, data.currency) }) : <Dim>{t('wsBilling.discount.none')}</Dim>}
              {!a.editable && <Dim> · {t('wsBilling.addons.retired')}</Dim>}
            </span>
          </Line>
        ))}
      </Section>

      <Section data-testid="admin-biz-next-bill">
        <SectionHead><SectionTitle>{t('wsBilling.next.title')}</SectionTitle>{r && <Dim>{t(`wsBilling.next.${r.cycle}`)} · {r.currency}</Dim>}</SectionHead>
        {r ? (
          <>
            {r.line_items.map((l, i) => <Line key={`${l.kind}-${l.code}-${i}`}><span>{lineName(l)}</span><span>{formatPrice(Number(l.amount), r.currency)}</span></Line>)}
            <Total><span>{t('wsBilling.next.total')}</span><span data-testid="admin-biz-next-total">{formatPrice(r.amount, r.currency)}</span></Total>
            {data.discount_ends_before_next && <Note>{t('wsBilling.preview.endsBefore')}</Note>}
            {data.next_billing_at && data.billing_source === 'renewal' && <Line><span>{t('wsBilling.next.date')}</span><span>{untilDay(data.next_billing_at, timezone)}</span></Line>}
            {data.billing_source !== 'renewal' && data.billing_source && !data.pending && <Note>{t(`wsBilling.next.${data.billing_source}`)}</Note>}
          </>
        ) : <Note>{t(`wsBilling.next.${data.recurring_reason || 'free'}`)}</Note>}
        {data.pending && (
          <Line>
            <span>{t('wsBilling.next.pending')}</span>
            <span>{formatPrice(data.pending.amount, data.pending.currency)}{data.pending.frozen && <Dim> · {t('wsBilling.next.frozen')}</Dim>}</span>
          </Line>
        )}
      </Section>

      {open === 'discount' && <BillingDiscountModal businessId={id} timezone={timezone} billing={data} onClose={() => setOpen(null)} onSaved={saved} />}
      {open === 'addons' && <BillingAddonsModal businessId={id} billing={data} onClose={() => setOpen(null)} onSaved={saved} />}
    </>
  );
}

const Wrap = styled(KValue)`flex-wrap: wrap;`;
const Line = styled.div`
  display: flex; justify-content: space-between; gap: 12px; padding: 5px 0; font-size: 0.8125rem; color: #0F172A;
  > span:first-child { color: #475569; min-width: 0; overflow-wrap: anywhere; }
  > span:last-child { text-align: right; flex-shrink: 0; max-width: 60%; }
`;
const Total = styled(Line)`border-top: 1px solid #E2E8F0; margin-top: 4px; padding-top: 8px; font-weight: 700; > span:first-child { color: #0F172A; }`;
const Note = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5; padding: 4px 0;`;
