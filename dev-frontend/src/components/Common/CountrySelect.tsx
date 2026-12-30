// 나라 고르기 — 이름은 화면 언어로. 한국을 맨 위에 둔다(withKr=false 면 한국은 빠진다).
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import PlanQSelect from './PlanQSelect';
import { COUNTRY_CODES, countryName } from '../../utils/countries';

interface Props {
  value: string | null;
  onChange: (code: string | null) => void;
  withKr?: boolean;
  clearable?: boolean;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
}

export default function CountrySelect({ value, onChange, withKr = true, clearable = false, disabled, placeholder, ariaLabel }: Props) {
  const { i18n } = useTranslation();
  const options = useMemo(() => {
    const all = COUNTRY_CODES.filter((c) => c !== 'KR').map((c) => ({ value: c, label: countryName(c, i18n.language) }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return withKr ? [{ value: 'KR', label: countryName('KR', i18n.language) }, ...all] : all;
  }, [i18n.language, withKr]);
  return (
    <PlanQSelect size="sm" options={options} isSearchable isClearable={clearable} isDisabled={disabled} placeholder={placeholder} aria-label={ariaLabel}
      value={options.find((o) => o.value === value) || null}
      onChange={(o) => onChange((o as { value: string } | null)?.value || null)} />
  );
}
