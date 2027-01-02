// 청구서 상세 «마감이 지나면» 두 줄 — 담당자에게 물어보기(연체 알림)와 자동 독촉
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { setInvoiceOverdueNotify, type ApiInvoice } from '../../../services/invoices';
import DunningControl from './DunningControl';
import { Muted, Note } from './ui';

export default function InvoiceReminderRow({ invoice, onChanged }: { invoice: ApiInvoice; onChanged: () => void | Promise<void> }) {
  const { t } = useTranslation('qbill');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const off = Boolean(invoice.meta?.overdue_notify_off);
  const open = invoice.status === 'sent' || invoice.status === 'partially_paid' || invoice.status === 'overdue';
  const toggle = async () => {
    if (busy) return;
    setBusy(true); setFailed(false);
    try { await setInvoiceOverdueNotify(invoice.business_id, invoice.id, off); await onChanged(); } catch { setFailed(true); } finally { setBusy(false); }
  };
  return (
    <>
      {invoice.meta?.holiday_deferred_from && (
        <Muted data-testid="invoice-holiday-note">{t(invoice.meta.holiday_due_moved ? 'autoMail.holidayNoteMoved' : 'autoMail.holidayNote', { date: invoice.meta.holiday_deferred_from })}</Muted>
      )}
      {open && (
        <Row>
          <span>{t(off ? 'detail.overdueNotify.offHint' : 'detail.overdueNotify.onHint')}</span>
          <LinkBtn type="button" onClick={toggle} disabled={busy}>{t(off ? 'detail.overdueNotify.turnOn' : 'detail.overdueNotify.turnOff')}</LinkBtn>
        </Row>
      )}
      {failed && <Note $tone="warn">{t('detail.overdueNotify.failed')}</Note>}
      {open && invoice.client_id && <DunningControl businessId={invoice.business_id} scope="invoice" refId={invoice.id} canEdit rev={`${invoice.status}|${invoice.due_date}|${invoice.meta?.last_reminder_at || ''}`} />}
    </>
  );
}

const Row = styled.div`display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 10px; font-size: 0.75rem; line-height: 1.5; color: #64748B;`;
const LinkBtn = styled.button`
  background: none; border: none; padding: 0; font-size: 0.75rem; font-weight: 600; color: #475569; text-decoration: underline; cursor: pointer;
  &:hover:not(:disabled) { color: #0F766E; } &:disabled { opacity: 0.5; cursor: default; }
`;
