// 할인 설정 모달 — platform_admin. 면제 모달과 같은 까닭(재무 설정)으로 자동저장이 아니라 [저장] 버튼.
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import SingleDateField from '../../components/Common/SingleDateField';
import { useEscapeStack } from '../../hooks/useEscapeStack';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { adminSetDiscount, type AdminBillingPreview, type AdminDiscountInput, type AdminDiscountType } from '../../services/admin';
import {
  ModalOverlay, Dialog, DTitle, DBody, DDesc, DFooter, DError, FSpacer,
  Field, FLabel, FHelp, PlanOptions, PlanOption, TextArea, PrimaryBtn, SecondaryBtn,
} from './adminModalKit';
import BillingPreviewBox, { useBillingDraft, useBillingError } from './BillingPreviewBox';
import { untilDay } from './untilDay';

interface Props {
  businessId: number;
  timezone: string | null | undefined;
  billing: AdminBillingPreview;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

export default function BillingDiscountModal({ businessId, timezone, billing, onClose, onSaved }: Props) {
  const { t } = useTranslation('admin');
  const errText = useBillingError();
  const cur = billing.discount;
  const [on, setOn] = useState(!!cur);
  const [type, setType] = useState<AdminDiscountType>(cur?.type || 'percent');
  const [value, setValue] = useState(cur ? String(cur.value) : '');
  const [until, setUntil] = useState(untilDay(cur?.until, timezone));
  const [note, setNote] = useState(cur?.note || '');
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const ready = !on || value.trim() !== '';
  const input: AdminDiscountInput = on ? { type, value: Number(value), until: until || null } : { type: null };
  const { data, error } = useBillingDraft(businessId, ready ? { discount: input } : null);
  const shownError = saveError || (error ? errText(error, billing.max_pct) : null);

  const dialogRef = useRef<HTMLDivElement>(null);
  useBodyScrollLock(true);
  useEscapeStack(true, onClose);
  useFocusTrap(dialogRef, true);

  const submit = async () => {
    if (submitting || !ready) return;
    setSubmitting(true); setSaveError(null);
    try {
      await adminSetDiscount(businessId, on ? { ...input, note: note.trim() || null } : input);
      await onSaved();
      onClose();
    } catch (e) { setSubmitting(false); setSaveError(errText(e, billing.max_pct)); }
  };
  const edit = (fn: () => void) => { fn(); setSaveError(null); };

  return createPortal(
    <ModalOverlay onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <Dialog ref={dialogRef} role="dialog" aria-modal="true" aria-label={t('wsBilling.discountModal.title') as string} data-testid="admin-discount-modal">
        <DTitle>{t('wsBilling.discountModal.title')}</DTitle>
        <DBody>
          <DDesc>{t('wsBilling.discountModal.desc')}</DDesc>
          <Field>
            <FLabel as="div">{t('wsBilling.discountModal.toggle')}</FLabel>
            <PlanOptions role="radiogroup">
              {[false, true].map(v => (
                <Choice key={String(v)} type="button" role="radio" aria-checked={on === v} $active={on === v} data-testid={`discount-${v ? 'on' : 'off'}`} onClick={() => edit(() => setOn(v))}>
                  {t(`wsBilling.discountModal.${v ? 'on' : 'off'}`)}
                </Choice>
              ))}
            </PlanOptions>
          </Field>
          {on && (
            <>
              <Field>
                <FLabel as="div">{t('wsBilling.discountModal.type')}</FLabel>
                <PlanOptions role="radiogroup">
                  {(['percent', 'amount'] as const).map(k => (
                    <Choice key={k} type="button" role="radio" aria-checked={type === k} $active={type === k} data-testid={`discount-type-${k}`}
                      onClick={() => { if (k !== type) edit(() => { setType(k); setValue(''); }); }}>
                      {t(`wsBilling.discountModal.${k}`)}
                    </Choice>
                  ))}
                </PlanOptions>
              </Field>
              <Field>
                <FLabel htmlFor="admin-discount-value">
                  {type === 'percent' ? t('wsBilling.discountModal.valuePercent', { max: billing.max_pct }) : t('wsBilling.discountModal.valueAmount', { currency: billing.currency })}
                </FLabel>
                <NumInput id="admin-discount-value" data-testid="discount-value" autoComplete="off" value={value}
                  inputMode={type === 'percent' || billing.currency === 'KRW' ? 'numeric' : 'decimal'}
                  onChange={e => edit(() => setValue(e.target.value.replace(/[^\d.]/g, '')))} />
                {type === 'amount' && <FHelp>{t('wsBilling.discountModal.amountHelp')}</FHelp>}
              </Field>
              <Field>
                <FLabel as="div">{t('wsBilling.discountModal.until')}</FLabel>
                <DateRow>
                  <SingleDateField value={until} onChange={v => edit(() => setUntil(v))} />
                  {until && <SecondaryBtn type="button" onClick={() => edit(() => setUntil(''))}>{t('wsBilling.discountModal.clear')}</SecondaryBtn>}
                </DateRow>
                <FHelp>{t('wsBilling.discountModal.untilHelp')}</FHelp>
              </Field>
              <Field>
                <FLabel htmlFor="admin-discount-note">{t('wsBilling.discountModal.note')}</FLabel>
                {/* draft-exempt: 관리자 한 줄 사유 — 이 창 안에서 쓰고 저장과 함께 나간다. 취소하면 버린다 */}
                <TextArea id="admin-discount-note" value={note} maxLength={255} rows={2} placeholder={t('wsBilling.discountModal.notePlaceholder') as string} onChange={e => setNote(e.target.value)} />
              </Field>
            </>
          )}
          <BillingPreviewBox before={billing} after={data} />
          {shownError && <DError role="alert">{shownError}</DError>}
        </DBody>
        <DFooter>
          <FSpacer />
          <SecondaryBtn type="button" disabled={submitting} onClick={onClose}>{t('actions.cancel')}</SecondaryBtn>
          <PrimaryBtn type="button" data-testid="discount-save" disabled={submitting || !ready || !!error} onClick={submit}>{submitting ? t('actions.saving') : t('actions.save')}</PrimaryBtn>
        </DFooter>
      </Dialog>
    </ModalOverlay>, document.body);
}

const Choice = styled(PlanOption)`padding: 7px 12px; font-size: 0.8125rem; color: #0F172A;`;
const DateRow = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap;`;
const NumInput = styled.input`
  height: 36px; padding: 0 10px; border: 1px solid #CBD5E1; border-radius: 8px; width: 160px; max-width: 100%; box-sizing: border-box;
  font-size: 0.8125rem; color: #0F172A; font-family: inherit;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 2px rgba(20,184,166,0.15); }
`;
