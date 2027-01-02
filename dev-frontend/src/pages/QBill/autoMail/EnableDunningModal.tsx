// 자동 독촉을 켜는 순간의 확인 — 누구에게 · 언제 · 어떤 글이 나가나 (켠 뒤에는 메일마다 묻지 않는다)
//   ConfirmDialog 는 글 한 덩어리만 받는다. 받는 사람 목록과 메일 글을 나눠 보여야 해서 StandardModal 을 쓴다.
import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../../../components/Common/StandardModal';
import ModalActionButton from '../../../components/Common/ModalActionButton';
import { getEnablePreview, type DunningScope, type EnablePreview } from '../../../services/autoMail';
import { Muted, Note, useAutoMailError } from './ui';

interface Props { businessId: number; scope: DunningScope; refId?: number; busy: boolean; onClose: () => void; onConfirm: () => void }

export default function EnableDunningModal({ businessId, scope, refId, busy, onClose, onConfirm }: Props) {
  const { t } = useTranslation('qbill');
  const errorText = useAutoMailError();
  const [data, setData] = useState<EnablePreview | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    getEnablePreview(businessId, scope, refId).then((d) => { if (alive) setData(d); }).catch((e) => { if (alive) setError(errorText(e)); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId, scope, refId]);
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (m, k: string) => (data?.token_labels[k] ? `[${data.token_labels[k][data.lang]}]` : m));

  return (
    <StandardModal open onClose={onClose} title={t('autoMail.enable.title') as string} size="md">
      <StandardModal.Body>
        {error && <Note $tone="warn">{error}</Note>}
        {!data && !error && <Muted>{t('autoMail.loading')}</Muted>}
        {data && (
          <div data-testid="auto-dunning-confirm">
            <H>{t('autoMail.enable.who')}</H>
            <Muted>{data.recipient_count
              ? t('autoMail.enable.whoCount', { people: data.recipient_count, invoices: data.invoice_count })
              : t('autoMail.enable.whoNone')}</Muted>
            {data.recipients.length > 0 && (
              <List>{data.recipients.map((r) => (
                <li key={r.to}><strong>{r.name || r.to}</strong><span>{[r.to, ...r.cc].join(', ')}</span></li>
              ))}</List>
            )}
            {data.recipient_count > data.recipients.length && <Muted>{t('autoMail.enable.more', { n: data.recipient_count - data.recipients.length })}</Muted>}
            {data.no_address_count > 0 && <Muted>{t('autoMail.enable.noAddress', { n: data.no_address_count })}</Muted>}
            {data.external_card_count > 0 && <Muted>{t('autoMail.enable.external', { n: data.external_card_count })}</Muted>}
            <H>{t('autoMail.enable.when')}</H>
            <Muted>{t('autoMail.enable.whenText', { days: data.steps.map((n) => t('autoMail.daysAfter', { n })).join(' · '), max: data.max })}</Muted>
            <Muted>{t('autoMail.enable.safety')}</Muted>
            <H>{t('autoMail.enable.what')}</H>
            {data.copies.map((c, i) => (
              <Mail key={c.kind}>
                <b>{t('autoMail.enable.nth', { n: i + 1 })} · {fill(c.subject)}</b>
                <p>{[c.heading, c.intro, c.outro].filter(Boolean).map(fill).join('\n\n')}</p>
              </Mail>
            ))}
            <Muted>{data.reply_to ? t('autoMail.enable.reply', { to: data.reply_to }) : t('autoMail.enable.noReply')}</Muted>
          </div>
        )}
      </StandardModal.Body>
      <StandardModal.Footer>
        <ModalActionButton variant="secondary" onClick={onClose}>{t('common:button.cancel')}</ModalActionButton>
        <ModalActionButton variant="primary" disabled={!data || busy} onClick={onConfirm} data-testid="auto-dunning-confirm-on">{t('autoMail.enable.confirm')}</ModalActionButton>
      </StandardModal.Footer>
    </StandardModal>
  );
}

const H = styled.h4`margin: 14px 0 4px; font-size: 0.8125rem; font-weight: 700; color: #0F172A; &:first-child { margin-top: 0; }`;
const List = styled.ul`
  margin: 6px 0; padding: 8px 12px; list-style: none; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; max-height: 148px; overflow-y: auto;
  li { display: flex; gap: 8px; flex-wrap: wrap; font-size: 0.75rem; color: #475569; padding: 2px 0; word-break: break-all; }
  strong { color: #0F172A; }
`;
const Mail = styled.div`
  border: 1px solid #E2E8F0; border-radius: 8px; padding: 10px 12px; margin: 6px 0; font-size: 0.75rem; color: #475569; line-height: 1.6;
  b { color: #0F172A; } p { margin: 6px 0 0; white-space: pre-line; }
`;
