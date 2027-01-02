// 고객 사업자·증빙 정보 — 세금계산서/현금영수증 발행 정보의 원천(청구서 발행 시 자동으로 채워진다).
//   2026-10-16 설정 > 고객 드로어에서 **빼서** Q sale 패널·상세 페이지가 같이 쓴다(docs/CLIENT_SCREENS_MERGE_DESIGN.md).
//   칸마다 자동저장(AutoSaveField) — 저장은 PUT /api/clients/:biz/:id 하나(putClientFields).
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import AutoSaveField, { type AutoSaveHandle } from '../Common/AutoSaveField';
import CountrySelect from '../Common/CountrySelect';
import { Seg, SegBtn } from '../../pages/Settings/planSegStyles';
import { useReceiptImpact } from '../../hooks/useReceiptImpact';
import InvoiceCcLine from '../QBill/InvoiceCcLine';
import DunningControl from '../../pages/QBill/autoMail/DunningControl';
import styled from 'styled-components';
import { putClientFields, type BizRegRead, type ClientBilling } from '../../services/sale';
import BizRegReadButton from './BizRegReadButton';
import BizRegApplyModal from './BizRegApplyModal';
import {
  Section, SectionTitle, Helper, BizToggleRow, BizRow, BizLabel, BizReadVal, BizTwoCol, BizInput,
  SwitchWrap, SwitchInput, SwitchTrack, SwitchLabel,
} from './clientDetailStyles';

// 개별 칸 — 라벨 + 자동저장 입력 (module-level 로 정의해 재렌더 시 focus 유지)
function BizField({ label, value, disabled, placeholder, inputMode, onSave }: {
  label: string;
  value?: string | null;
  disabled?: boolean;
  placeholder?: string;
  inputMode?: 'text' | 'numeric' | 'email' | 'tel';
  onSave: (val: string | null) => Promise<void>;
}) {
  const [v, setV] = useState(value ?? '');
  useEffect(() => { setV(value ?? ''); }, [value]);
  const vRef = useRef(v);
  vRef.current = v;
  return (
    <BizRow>
      <BizLabel>{label}</BizLabel>
      {disabled ? (
        <BizReadVal>{value || '—'}</BizReadVal>
      ) : (
        <AutoSaveField onSave={() => onSave(vRef.current.trim() || null)}>
          <BizInput value={v} placeholder={placeholder} inputMode={inputMode}
            onChange={(e) => setV(e.target.value)} />
        </AutoSaveField>
      )}
    </BizRow>
  );
}

// 국내 사업자(세금계산서) · 국내 개인(현금영수증) · 해외(한국 증빙 없음) — 저장 칸은 is_business + country 둘
type Kind = 'biz' | 'person' | 'overseas';
const KINDS: Kind[] = ['biz', 'person', 'overseas'];
const kindOf = (b: ClientBilling): Kind => (b.country && b.country !== 'KR' ? 'overseas' : b.is_business ? 'biz' : 'person');

interface Props {
  businessId: number;
  clientId: number;
  billing: ClientBilling;
  canEdit: boolean;
  /** 저장이 끝난 뒤 — 부르는 쪽이 상세를 다시 읽는다 */
  onSaved?: () => void;
}

export default function ClientBillingInfoForm({ businessId, clientId, billing, canEdit, onSaved }: Props) {
  const { t } = useTranslation('clients');
  const savedKind = kindOf(billing);
  const savedCountry = savedKind === 'overseas' ? billing.country || null : null;
  const [kind, setKind] = useState<Kind>(savedKind);
  const [country, setCountry] = useState<string | null>(savedCountry);
  useEffect(() => { setKind(savedKind); setCountry(savedCountry); }, [savedKind, savedCountry, clientId]);
  // 고른 값을 저장해야 한다 — 클로저는 고르기 전 값을 본다(자동저장 규약)
  const pickRef = useRef({ kind, country });
  pickRef.current = { kind, country };
  const kindSave = useRef<AutoSaveHandle>(null);
  const { run, dialog } = useReceiptImpact();
  // 세금계산서 결제 전 발행(선발행) 기본값 — 사업자일 때만 보인다
  const [taxFirst, setTaxFirst] = useState(!!billing.tax_invoice_before_payment);
  useEffect(() => { setTaxFirst(!!billing.tax_invoice_before_payment); }, [billing.tax_invoice_before_payment, clientId]);
  const taxFirstRef = useRef(taxFirst);
  taxFirstRef.current = taxFirst;
  const save = async (patch: Partial<ClientBilling>) => {
    await putClientFields(businessId, clientId, patch);
    onSaved?.();
  };
  const saveKind = async () => {
    const p = pickRef.current;
    const patch = p.kind === 'overseas' ? { country: p.country } : { is_business: p.kind === 'biz', country: 'KR' };
    try {
      await run((confirmed) => putClientFields(businessId, clientId, { ...patch, ...(confirmed ? { receipt_impact_confirmed: confirmed } : {}) }));
    } catch (e) { setKind(savedKind); setCountry(savedCountry); throw e; }
    onSaved?.();
  };
  const pickKind = (k: Kind) => {
    if (k === kind) return;
    setKind(k);
    // 해외는 나라를 골라야 저장한다 — 나라 없이는 «해외» 를 저장할 칸이 없다
    if (k !== 'overseas' || country) kindSave.current?.triggerSave();
  };
  const disabled = !canEdit;
  const sellerForeign = !!billing.seller_foreign;
  const domestic = !sellerForeign && kind !== 'overseas';
  // 사업자등록증 읽기 → 확인 표(BizRegApplyModal). 못 읽으면 이유 한 줄만 — 칸은 그대로 직접 입력
  const [bizReg, setBizReg] = useState<{ read: BizRegRead; file: File } | null>(null);
  const [bizRegMsg, setBizRegMsg] = useState<string | null>(null);
  return (
    <Section data-testid="client-billing-section">
      <TitleRow>
        <SectionTitle>{t('section.billing', { defaultValue: '사업자·증빙 정보' }) as string}</SectionTitle>
        {canEdit && domestic && (
          <BizRegReadButton businessId={businessId} door="sale" testId="client-bizreg-read"
            onRead={(r, file, error) => { setBizRegMsg(error); setBizReg(r && r.found ? { read: r, file } : null); }} />
        )}
      </TitleRow>
      {bizRegMsg && <Helper role="status" data-testid="client-bizreg-msg">{bizRegMsg}</Helper>}
      {bizReg && (
        <BizRegApplyModal businessId={businessId} clientId={clientId} billing={billing} read={bizReg.read} file={bizReg.file}
          onClose={() => setBizReg(null)}
          onSaved={() => { setKind('biz'); onSaved?.(); }} />
      )}
      {!sellerForeign && (
        <AutoSaveField ref={kindSave} type="select" onSave={saveKind} style={{ width: 'fit-content', maxWidth: '100%' }}>
          <Seg role="group" aria-label={t('billing.kindLabel') as string} data-testid="client-kind">
            {KINDS.map((k) => (
              <SegBtn key={k} type="button" $active={kind === k} aria-pressed={kind === k} disabled={disabled} title={t(`billing.kindTip.${k}`) as string}
                onClick={() => pickKind(k)} data-testid={`client-kind-${k}`}>{t(`billing.kind.${k}`)}</SegBtn>
            ))}
          </Seg>
        </AutoSaveField>
      )}
      {!sellerForeign && kind === 'overseas' && (
        <BizRow data-testid="client-country-row">
          <BizLabel>{t('billing.country')}</BizLabel>
          <CountrySelect value={country} withKr={false} disabled={disabled} placeholder={t('billing.countryPh') as string} ariaLabel={t('billing.country') as string}
            onChange={(c) => { if (!c) return; setCountry(c); kindSave.current?.triggerSave(); }} />
        </BizRow>
      )}
      {dialog}
      {!domestic ? (
        <>
          <BizField label={t('billing.ovName') as string} value={billing.biz_name} disabled={disabled} onSave={(val) => save({ biz_name: val })} />
          <BizField label={t('billing.ovTaxId') as string} value={billing.biz_tax_id} disabled={disabled} onSave={(val) => save({ biz_tax_id: val })} />
          <BizField label={t('billing.ovAddress') as string} value={billing.biz_address} disabled={disabled} onSave={(val) => save({ biz_address: val })} />
          <BizField label={t('billing.contactEmail', { defaultValue: '이메일' }) as string} value={billing.billing_contact_email} disabled={disabled} inputMode="email" onSave={(val) => save({ billing_contact_email: val })} />
        </>
      ) : kind === 'biz' ? (
        <>
          <BizField label={t('billing.bizName', { defaultValue: '상호' }) as string} value={billing.biz_name} disabled={disabled} placeholder={t('billing.bizNamePh', { defaultValue: '상호 (사업자등록증상)' }) as string} onSave={(val) => save({ biz_name: val })} />
          <BizField label={t('billing.bizTaxId', { defaultValue: '사업자등록번호' }) as string} value={billing.biz_tax_id} disabled={disabled} inputMode="numeric" placeholder="123-45-67890" onSave={(val) => save({ biz_tax_id: val })} />
          <BizField label={t('billing.bizCeo', { defaultValue: '대표자' }) as string} value={billing.biz_ceo} disabled={disabled} onSave={(val) => save({ biz_ceo: val })} />
          <BizTwoCol>
            <BizField label={t('billing.bizType', { defaultValue: '업태' }) as string} value={billing.biz_type} disabled={disabled} onSave={(val) => save({ biz_type: val })} />
            <BizField label={t('billing.bizItem', { defaultValue: '종목' }) as string} value={billing.biz_item} disabled={disabled} onSave={(val) => save({ biz_item: val })} />
          </BizTwoCol>
          <BizField label={t('billing.bizAddress', { defaultValue: '사업장 주소' }) as string} value={billing.biz_address} disabled={disabled} onSave={(val) => save({ biz_address: val })} />
          <BizField label={t('billing.taxEmail', { defaultValue: '세금계산서 이메일' }) as string} value={billing.tax_invoice_email} disabled={disabled} inputMode="email" placeholder="tax@company.com" onSave={(val) => save({ tax_invoice_email: val })} />
          {/* 결제 전 발행 — 켜면 이 고객의 미결제 세금계산서 청구서가 «발행 필요» 에 오른다(정기·구독 자동 청구서 포함) */}
          <BizToggleRow data-testid="client-tax-before-payment-row">
            <AutoSaveField type="toggle" onSave={async () => { await save({ tax_invoice_before_payment: taxFirstRef.current }); }}>
              <SwitchWrap>
                <SwitchInput type="checkbox" checked={taxFirst} disabled={disabled} data-testid="client-tax-before-payment"
                  onChange={(e) => setTaxFirst(e.target.checked)} />
                <SwitchTrack />
                <SwitchLabel>{t('billing.taxBeforePayment', { defaultValue: '세금계산서를 먼저 받아야 지급하는 고객' }) as string}</SwitchLabel>
              </SwitchWrap>
            </AutoSaveField>
          </BizToggleRow>
          <Helper>{t('billing.taxBeforePaymentHelp', { defaultValue: '켜면 이 고객의 청구서는 결제 전에도 세금계산서 «발행 필요» 목록에 올라갑니다.' }) as string}</Helper>
        </>
      ) : (
        <>
          <BizField label={t('billing.crPhone', { defaultValue: '휴대폰번호 (현금영수증)' }) as string} value={billing.billing_contact_phone} disabled={disabled} inputMode="tel" placeholder="010-1234-5678" onSave={(val) => save({ billing_contact_phone: val })} />
          <BizField label={t('billing.contactEmail', { defaultValue: '이메일' }) as string} value={billing.billing_contact_email} disabled={disabled} inputMode="email" onSave={(val) => save({ billing_contact_email: val })} />
        </>
      )}
      {/* 청구서 메일 참조(CC) — 청구서 상세 «받는 쪽» 과 같은 칸·같은 부품(2026-12-03). 사업자·개인 둘 다 */}
      <BizRow data-testid="client-invoice-cc-row">
        <BizLabel>{t('billing.invoiceCc', { defaultValue: '청구서 메일 참조' }) as string}</BizLabel>
        <InvoiceCcLine target={{ kind: 'client', businessId, clientId }} canEdit={canEdit} onChanged={onSaved} />
      </BizRow>
      <DunningControl businessId={businessId} scope="client" refId={clientId} canEdit={canEdit} />
      <Helper>{t(sellerForeign ? 'billing.helperSellerForeign' : domestic ? 'billing.helper' : 'billing.helperOverseas') as string}</Helper>
    </Section>
  );
}

const TitleRow = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;`;
