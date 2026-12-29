// Q sale 고객 탭의 «고객 / 외부 파트너» 고르기 (2026-12-29 D140) — 주소가 정본(?kind=customer|partner), 저장하지 않는다.
//   `new=1` 과 같이 오는 kind(freelancer|vendor)는 추가 창의 유형이라 값이 안 맞아 여기선 빠진다.
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PlanQSelect from '../Common/PlanQSelect';
import { axisOption, FilterSlot } from '../Common/filterBar';

export function useSaleKindFilter(): [string, (v: string) => void] {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get('kind');
  const set = (v: string) => setSearchParams((sp) => {
    const out = new URLSearchParams(sp);
    if (v) out.set('kind', v); else out.delete('kind');
    return out;
  }, { replace: true });
  return [raw === 'customer' || raw === 'partner' ? raw : '', set];
}

export default function SaleKindFilter({ value, onChange, counts }: { value: string; onChange: (v: string) => void; counts?: { customer: number; partner: number } }) {
  const { t } = useTranslation('qsale');
  const options = useMemo(() => [
    axisOption(t('kindFilter.label') as string),
    { value: 'customer', label: `${t('kindFilter.customer')}${counts ? ` ${counts.customer}` : ''}` },
    { value: 'partner', label: `${t('kindFilter.partner')}${counts ? ` ${counts.partner}` : ''}` },
  ], [t, counts]);
  return (
    <FilterSlot width={150} testId="sale-kind-filter">
      <PlanQSelect size="sm" isSearchable={false} options={options}
        aria-label={t('kindFilter.label') as string}
        value={options.find((o) => o.value === value) || options[0]}
        onChange={(opt: unknown) => onChange(String((opt as { value?: string } | null)?.value ?? ''))} />
    </FilterSlot>
  );
}
