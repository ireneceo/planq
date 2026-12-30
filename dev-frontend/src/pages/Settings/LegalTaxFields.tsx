// 법인 정보 중 세금 칸 — 사업자등록을 한 나라 · 등록번호 · 업태 · 종목 (2026-12-30 · docs/TAX_COUNTRY_DESIGN.md)
//   나라가 한국이 아니면 세금계산서·현금영수증 화면이 닫힌다. 비워 두면 한국 기준으로 동작한다.
//   업태·종목은 한국 세금계산서에만 쓰는 칸이라 해외 등록이면 숨긴다(저장된 값은 그대로).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import AutoSaveField from '../../components/Common/AutoSaveField';
import CountrySelect from '../../components/Common/CountrySelect';
import { useReceiptImpact } from '../../hooks/useReceiptImpact';
import type { ReceiptImpact } from '../../services/receiptImpact';
import type { Workspace } from '../../services/workspace';
import { Field, Label, TextInput } from './settingsFormStyles';

interface Props {
  ws: Workspace | null;
  canEdit: boolean;
  saveLegal: (payload: Partial<Workspace> & { receipt_impact_confirmed?: ReceiptImpact }) => Promise<void>;
  /** 등록번호와 업태 사이에 그대로 들어가는 칸(대표자) */
  children?: ReactNode;
}

export default function LegalTaxFields({ ws, canEdit, saveLegal, children }: Props) {
  const { t } = useTranslation('settings');
  const saved = ws?.tax_country || null;
  const [country, setCountry] = useState<string | null>(saved);
  const [taxId, setTaxId] = useState(ws?.tax_id || '');
  const [bizType, setBizType] = useState(ws?.biz_type || '');
  const [bizItem, setBizItem] = useState(ws?.biz_item || '');
  useEffect(() => { setCountry(saved); }, [saved]);
  useEffect(() => { setTaxId(ws?.tax_id || ''); }, [ws?.tax_id]);
  useEffect(() => { setBizType(ws?.biz_type || ''); }, [ws?.biz_type]);
  useEffect(() => { setBizItem(ws?.biz_item || ''); }, [ws?.biz_item]);
  const countryRef = useRef(country);
  countryRef.current = country;
  const { run, dialog } = useReceiptImpact();
  const foreign = !!country && country !== 'KR';

  const saveCountry = async () => {
    try {
      await run((confirmed) => saveLegal({ tax_country: countryRef.current, ...(confirmed ? { receipt_impact_confirmed: confirmed } : {}) }));
    } catch (e) { setCountry(saved); throw e; }
  };

  return (
    <>
      <Field data-testid="legal-tax-country">
        <Label as="div">{t('legal.taxCountry')}</Label>
        <AutoSaveField type="select" onSave={saveCountry}>
          <CountrySelect value={country} onChange={setCountry} clearable disabled={!canEdit}
            placeholder={t('legal.taxCountryPh') as string} ariaLabel={t('legal.taxCountry') as string} />
        </AutoSaveField>
        <Hint>{t(foreign ? 'legal.taxCountryForeign' : country ? 'legal.taxCountryKr' : 'legal.taxCountryEmpty')}</Hint>
        {dialog}
      </Field>

      <Field>
        <Label>{t(foreign ? 'legal.taxIdForeign' : 'legal.taxId')}</Label>
        <AutoSaveField type="input" onSave={async () => { await saveLegal({ tax_id: taxId || null }); }}>
          <TextInput value={taxId} onChange={(e) => setTaxId(e.target.value)} placeholder={foreign ? '' : t('legal.taxIdPlaceholder') || ''} disabled={!canEdit} />
        </AutoSaveField>
      </Field>

      {children}

      {/* 세금계산서 공급자 업태/종목 (운영 #32) */}
      {!foreign && (
        <>
          <Field>
            <Label>{t('legal.bizType')}</Label>
            <AutoSaveField type="input" onSave={async () => { await saveLegal({ biz_type: bizType || null }); }}>
              <TextInput value={bizType} onChange={(e) => setBizType(e.target.value)} placeholder={t('legal.bizTypePh')} disabled={!canEdit} />
            </AutoSaveField>
          </Field>
          <Field>
            <Label>{t('legal.bizItem')}</Label>
            <AutoSaveField type="input" onSave={async () => { await saveLegal({ biz_item: bizItem || null }); }}>
              <TextInput value={bizItem} onChange={(e) => setBizItem(e.target.value)} placeholder={t('legal.bizItemPh')} disabled={!canEdit} />
            </AutoSaveField>
          </Field>
        </>
      )}
    </>
  );
}

const Hint = styled.p`margin: 0; font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
