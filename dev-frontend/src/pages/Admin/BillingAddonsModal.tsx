// 추가 옵션(멤버·고객·저장공간) 수 바꾸기 모달 — platform_admin. 한도는 바로, 돈은 다음 청구부터. 바뀐 옵션만 저장한다.
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useEscapeStack } from '../../hooks/useEscapeStack';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { adminSetAddon, type AdminBillingAddon, type AdminBillingPreview } from '../../services/admin';
import { formatBytes, formatLimit, formatPrice } from '../../services/plan';
import { ModalOverlay, Dialog, DTitle, DBody, DDesc, DFooter, DError, FSpacer, FHelp, PrimaryBtn, SecondaryBtn } from './adminModalKit';
import BillingPreviewBox, { useBillingDraft, useBillingError } from './BillingPreviewBox';

const UNIT: Record<string, number> = { member: 1, clients_10: 10, storage_5gb: 5 * 1024 ** 3 };
const MAX_SHOWN = 100;   // 서버의 «사실상 상한 없음»(500)은 적지 않는다

interface Props {
  businessId: number;
  billing: AdminBillingPreview;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

export default function BillingAddonsModal({ businessId, billing, onClose, onSaved }: Props) {
  const { t } = useTranslation('admin');
  const { t: tp } = useTranslation('plan');
  const errText = useBillingError();
  const rows = billing.addons.filter(a => a.editable);
  const [units, setUnits] = useState<Record<string, number>>(() => Object.fromEntries(rows.map(a => [a.code, a.units])));
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const changed = rows.filter(a => units[a.code] !== a.units);
  const { data, error } = useBillingDraft(businessId, changed.length ? { addons: Object.fromEntries(changed.map(a => [a.code, units[a.code]])) } : null);

  const dialogRef = useRef<HTMLDivElement>(null);
  useBodyScrollLock(true);
  useEscapeStack(true, onClose);
  useFocusTrap(dialogRef, true);

  const name = (a: AdminBillingAddon) => tp(`payDue.addonName.${a.code}`, { defaultValue: a.code }) as string;
  const amount = (a: AdminBillingAddon, n: number | null | undefined) => (a.code === 'storage_5gb' ? formatBytes(n ?? null) : formatLimit(n ?? null));
  const set = (a: AdminBillingAddon, n: number) => {
    setSaveError(null);
    setUnits(u => ({ ...u, [a.code]: Math.min(a.max_units ?? n, Math.max(a.min_units ?? 0, n)) }));
  };

  const submit = async () => {
    if (submitting || !changed.length) return;
    setSubmitting(true); setSaveError(null);
    try {
      for (const a of changed) await adminSetAddon(businessId, a.code, units[a.code]);
      await onSaved();
      onClose();
    } catch (e) {
      await onSaved();   // 앞의 옵션은 이미 저장됐을 수 있다 — 지금 값을 다시 읽는다
      setSubmitting(false); setSaveError(errText(e));
    }
  };

  return createPortal(
    <ModalOverlay onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <Dialog ref={dialogRef} role="dialog" aria-modal="true" aria-label={t('wsBilling.addonsModal.title') as string} data-testid="admin-addons-modal">
        <DTitle>{t('wsBilling.addonsModal.title')}</DTitle>
        <DBody>
          <DDesc>{t('wsBilling.addonsModal.desc')}</DDesc>
          {rows.map(a => {
            const n = units[a.code]; const min = a.min_units ?? 0; const max = a.max_units ?? n;
            const limit = a.base_limit === null || a.base_limit === undefined ? null : a.base_limit + n * (UNIT[a.code] || 1);
            return (
              <Row key={a.code} data-testid={`addon-row-${a.code}`}>
                <Info>
                  <Name>{name(a)}</Name>
                  <FHelp>{t('wsBilling.addonsModal.price', { price: formatPrice(a.unit_price, billing.currency) })}{max < MAX_SHOWN && ` · ${t('wsBilling.addonsModal.max', { max })}`}</FHelp>
                  <FHelp>{t('wsBilling.addonsModal.used', { used: amount(a, a.used), limit: amount(a, limit) })}</FHelp>
                  {min > 0 && n <= min && <FHelp>{t('wsBilling.addonsModal.min', { min })}</FHelp>}
                </Info>
                <Stepper>
                  <Step type="button" data-testid={`addon-minus-${a.code}`} aria-label={t('wsBilling.addonsModal.minus', { name: name(a) }) as string} disabled={n <= min} onClick={() => set(a, n - 1)}>−</Step>
                  <Count role="status" aria-label={t('wsBilling.addonsModal.count', { name: name(a) }) as string} data-testid={`addon-count-${a.code}`} $changed={n !== a.units}>{n}</Count>
                  <Step type="button" data-testid={`addon-plus-${a.code}`} aria-label={t('wsBilling.addonsModal.plus', { name: name(a) }) as string} disabled={n >= max} onClick={() => set(a, n + 1)}>+</Step>
                </Stepper>
              </Row>
            );
          })}
          <BillingPreviewBox before={billing} after={data} />
          {(saveError || error) ? <DError role="alert">{saveError || errText(error)}</DError> : null}
        </DBody>
        <DFooter>
          <FSpacer />
          <SecondaryBtn type="button" disabled={submitting} onClick={onClose}>{t('actions.cancel')}</SecondaryBtn>
          <PrimaryBtn type="button" data-testid="addons-save" disabled={submitting || !changed.length || !!error} onClick={submit}>{submitting ? t('actions.saving') : t('actions.save')}</PrimaryBtn>
        </DFooter>
      </Dialog>
    </ModalOverlay>, document.body);
}

const Row = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 0; border-bottom: 1px solid #F1F5F9;`;
const Info = styled.div`min-width: 0; display: flex; flex-direction: column; gap: 2px;`;
const Name = styled.div`font-size: 0.8125rem; font-weight: 600; color: #0F172A; overflow-wrap: anywhere;`;
const Stepper = styled.div`display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0;`;
const Step = styled.button`
  width: 36px; height: 36px; border: 1px solid #CBD5E1; border-radius: 8px; background: #fff; color: #0F172A; font-size: 1rem; cursor: pointer;
  &:hover:not(:disabled) { background: #F8FAFC; }
  &:disabled { opacity: 0.4; cursor: not-allowed; }
  &:focus-visible { outline: 2px solid #0D9488; outline-offset: 2px; }
`;
const Count = styled.span<{ $changed: boolean }>`min-width: 34px; text-align: center; font-size: 0.875rem; font-weight: 700; color: ${p => (p.$changed ? '#0F766E' : '#0F172A')};`;
