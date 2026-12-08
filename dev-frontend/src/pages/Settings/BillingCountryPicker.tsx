// 결제 국가 고르기 — 한국 · ₩ / 해외 · $ + 나라. 2026-12-08 해외 USD 결제(docs/OVERSEAS_USD_BILLING_DESIGN.md).
//   통화는 서버 판정(status.billing)이 정본이고, 잠기지 않았을 때만 사람이 나라를 고른다(잠기면 이 칸이 안 보인다).
//   화면 언어와 따로다 — 영어를 쓰는 한국 사업자, 한국어를 쓰는 해외 사업자가 있다.
// autosave-exempt: 저장하지 않는 선택 — 결제 버튼을 누를 때 체크아웃이 서버에 넘긴다.
import styled from 'styled-components';
import PlanQSelect from '../../components/Common/PlanQSelect';
import { useTranslation } from 'react-i18next';
import type { BillingInfo, Currency } from '../../services/plan';
import { COUNTRY_CODES, countryName, browserRegion } from '../../utils/countries';
import { Seg, SegBtn } from './planSegStyles';

interface Props {
  billing: BillingInfo | undefined;
  currency: Currency;
  country: string | null;
  onPick: (country: string) => void;
}

export default function BillingCountryPicker({ billing, currency, country, onPick }: Props) {
  const { t, i18n } = useTranslation('plan');
  if (!billing || billing.locked) return null;
  return (
    <>
      <Seg role="group" aria-label={t('comparison.billingCountry', '결제 국가') as string} data-testid="plan-billing-country">
        <SegBtn $active={currency === 'KRW'} type="button" onClick={() => onPick('KR')}>{t('comparison.countryKr', '한국 · ₩')}</SegBtn>
        <SegBtn $active={currency === 'USD'} type="button" onClick={() => onPick(browserRegion() || 'US')}>{t('comparison.countryIntl', '해외 · $')}</SegBtn>
      </Seg>
      {currency === 'USD' && country && (() => {
        const options = COUNTRY_CODES.filter((c) => c !== 'KR')
          .map((c) => ({ value: c, label: countryName(c, i18n.language) }))
          .sort((a, b) => a.label.localeCompare(b.label));
        return (
          <CountrySlot data-testid="plan-country-select">
            <PlanQSelect size="sm" options={options} isSearchable
              aria-label={t('comparison.countrySelect', '나라') as string}
              value={options.find((o) => o.value === country) || null}
              onChange={(o) => { const v = (o as { value: string } | null)?.value; if (v) onPick(v); }} />
          </CountrySlot>
        );
      })()}
    </>
  );
}

const CountrySlot = styled.div`width: 200px; max-width: 100%;`;
