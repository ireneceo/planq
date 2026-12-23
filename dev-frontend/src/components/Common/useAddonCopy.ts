// 추가 구매 확인창의 이름·금액·문장 — 설정 «추가 슬롯» 과 한도 승인(LimitApproveAction)이 같은 한 벌을 쓴다.
//   금액은 서버 미리보기(quote) 값만 쓴다 — 화면이 계산하지 않는다.
import { useTranslation } from 'react-i18next';
import { formatPrice, type AddonQuote, type Currency } from '../../services/plan';

export function useAddonCopy() {
  const { t, i18n } = useTranslation('settings');
  const isKo = (i18n.language || 'ko').slice(0, 2) !== 'en';
  const addonName = (item: { code: string; name_ko?: string; name_en?: string }) =>
    t(`addon.names.${item.code}`, { defaultValue: (isKo ? item.name_ko : (item.name_en || item.name_ko)) || item.code }) as string;
  const money = (n: number | null | undefined, cur: Currency | string = 'KRW') => (cur === 'KRW'
    ? t('addon.krw', { amount: Number(n ?? 0).toLocaleString('ko-KR'), defaultValue: '{{amount}}원' })
    : formatPrice(Number(n ?? 0), cur as Currency)) as string;   // 달러는 요금표와 같은 표기($5)
  const confirmMessage = (c: { item: { code: string; name_ko?: string; name_en?: string }; quantity: number; quote: AddonQuote }) => {
    const q = c.quote;
    // folded 는 이번에 낼 금액에 «더해지는 몫»(연간이면 1년치), 나머지는 «월 N»
    const perMonth = q.mode === 'folded' ? q.next_period_addon_amount : (q.monthly_amount ?? q.next_period_addon_amount);
    const vars = { name: addonName(c.item), qty: c.quantity, amount: money(q.charge_amount, q.currency), addon: money(perMonth, q.currency), total: money(q.pending_total_after, q.currency), days: q.days ?? 0 };
    if (q.mode === 'next_bill') return t('addon.confirm.nextBill', { ...vars, defaultValue: '{{name}} × {{qty}} 을 추가합니다. 지금은 청구되지 않고(체험 중에는 무료), 다음 결제부터 월 {{addon}}이 함께 청구됩니다.' }) as string;
    if (q.mode === 'folded') return t('addon.confirm.folded', { ...vars, defaultValue: '{{name}} × {{qty}} 을 추가합니다. 결제할 금액에 {{addon}}이 더해져 {{total}}이 됩니다.' }) as string;
    if (q.mode === 'separate') return t('addon.confirm.separate', { ...vars, defaultValue: '{{name}} × {{qty}} 을 추가합니다. 입금 확인 중인 청구와 별도로 지금 {{amount}} 청구서가 발행되고, 다음 결제부터 월 {{addon}}이 함께 청구됩니다. 추가 구매만 해지할 때는 낸 금액이 환불되지 않습니다.' }) as string;
    return t('addon.confirm.prorated', { ...vars, defaultValue: '{{name}} × {{qty}} 을 추가합니다. 이번 기간 남은 {{days}}일분 {{amount}} 청구서가 지금 발행되고, 다음 결제부터 월 {{addon}}이 함께 청구됩니다. 추가 구매만 해지할 때는 낸 금액이 환불되지 않습니다.' }) as string;
  };
  return { addonName, money, confirmMessage };
}
