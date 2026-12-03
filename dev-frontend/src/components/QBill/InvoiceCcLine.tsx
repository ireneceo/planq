// 청구서 메일 참조(CC) 한 줄 — «참조: a, b  [바꾸기]» (2026-12-03 · docs/INVOICE_CC_DESIGN.md)
//   청구서 상세 «받는 쪽» 과 Q sale 고객 «증빙 정보» 가 같은 부품을 쓴다(값은 고객 칸 하나 — 두 화면이 갈라지지 않게).
//   값은 서버가 정한다(invoiceRecipient.mailTargetsOf) — 화면에서 다시 계산하지 않는다. 바뀌면 client:updated·invoice:updated 로 부르는 쪽이 다시 읽는다.
import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import InvoiceCcModal from './InvoiceCcModal';
import {
  getInvoiceCc, saveInvoiceCc, getClientInvoiceCc, saveClientInvoiceCc, type InvoiceCcView,
} from '../../services/invoices';
import { onSocket } from '../../services/socket';

type Target = { kind: 'invoice'; businessId: number; invoiceId: number } | { kind: 'client'; businessId: number; clientId: number };

interface Props {
  target: Target;
  /** 청구서 상세는 응답의 recipient.cc 를 넘긴다(없으면 직접 읽는다) */
  cc?: string[] | null;
  canEdit: boolean;
  onChanged?: () => void;
  /** 고객 상세처럼 «라벨 | 값» 줄 모양을 부르는 쪽이 감쌀 때 */
  compact?: boolean;
}

export default function InvoiceCcLine({ target, cc: ccProp, canEdit, onChanged, compact }: Props) {
  const { t } = useTranslation('qbill');
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState<string[] | null>(null);
  const key = target.kind === 'invoice' ? `i${target.invoiceId}` : `c${target.clientId}`;

  // 값을 안 받은 경우(고객 상세)만 직접 읽는다 — 다른 창·청구서 화면에서 바꾸면 client:updated 로 다시 읽는다(실시간 규칙 16)
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (ccProp !== undefined || target.kind !== 'client') return undefined;
    const cid = target.clientId;
    return onSocket<{ id?: number }>('client:updated', (d) => { if (Number(d?.id) === cid) setTick((n) => n + 1); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ccProp === undefined]);
  useEffect(() => {
    if (ccProp !== undefined) return;
    let alive = true;
    const p = target.kind === 'client' ? getClientInvoiceCc(target.businessId, target.clientId) : getInvoiceCc(target.businessId, target.invoiceId);
    p.then((v) => { if (alive) setOwn(v.cc); }).catch(() => { if (alive) setOwn([]); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ccProp === undefined, tick]);

  const cc = ccProp !== undefined ? (ccProp || []) : (own || []);
  const load = (): Promise<InvoiceCcView> => (target.kind === 'client'
    ? getClientInvoiceCc(target.businessId, target.clientId)
    : getInvoiceCc(target.businessId, target.invoiceId));
  const save = (list: string[]): Promise<InvoiceCcView> => (target.kind === 'client'
    ? saveClientInvoiceCc(target.businessId, target.clientId, list)
    : saveInvoiceCc(target.businessId, target.invoiceId, list));

  return (
    <>
      <Wrap $compact={!!compact} data-testid="invoice-cc-line">
        <Vals data-testid="invoice-cc-values">
          {cc.length ? cc.join(', ') : <None>{t('cc.none', '없음')}</None>}
        </Vals>
        {canEdit && (
          <EditBtn type="button" onClick={() => setOpen(true)} data-testid="invoice-cc-edit">
            {cc.length ? t('cc.change', '바꾸기') : t('cc.add', '참조 추가')}
          </EditBtn>
        )}
      </Wrap>
      {open && (
        <InvoiceCcModal open={open} onClose={() => setOpen(false)} load={load} save={save}
          onSaved={(v) => { setOwn(v.cc); setOpen(false); onChanged?.(); }} />
      )}
    </>
  );
}

const Wrap = styled.div<{ $compact: boolean }>`display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0;`;
const Vals = styled.span`font-size: 0.8125rem; color: #0F172A; word-break: break-all; min-width: 0;`;
const None = styled.span`color: #94A3B8;`;
const EditBtn = styled.button`
  height: 32px; padding: 0 10px; border-radius: 6px; border: 1px solid #E2E8F0; background: #fff;
  font-size: 0.75rem; font-weight: 600; color: #0F766E; cursor: pointer; flex-shrink: 0;
  &:hover { background: #F0FDFA; border-color: #99F6E4; }
  @media (max-width: 640px) { height: 36px; }
`;
