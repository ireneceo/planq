// 등록하다 메일 서버에 막힌 주소 — 설정 > 메일 계정 목록 위 (2027-01-02 · docs/MAIL_BLOCK_GUIDE_DESIGN.md)
//   계정이 아직 없어 카드가 없다 → 폼을 닫으면 무엇을 해야 하는지가 사라진다. 본인에게만 보이고, 등록되면 저절로 사라진다.
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { dismissMailBlock, type MailBlockRow } from '../../services/mail';
import MailAllowlistRequest from './MailAllowlistRequest';

interface Props { businessId: number; rows: MailBlockRow[]; onRetry: (r: MailBlockRow) => void; onChanged: () => void }

export default function MailBlockedRegistrations({ businessId, rows, onRetry, onChanged }: Props) {
  const { t } = useTranslation('qmail');
  if (!rows.length) return null;
  return (
    <Wrap data-testid="mail-blocked-registrations">
      <Head>{t('blocked.pendingTitle') as string}</Head>
      {rows.map((r) => (
        <div key={r.id} id={`mail-block-${r.id}`}>
          <Email>{r.email}</Email>
          <MailAllowlistRequest
            businessId={businessId} email={r.email} watched testId={`mail-blocked-pending-${r.id}`}
            imap={r.imap_host ? { host: r.imap_host, port: Number(r.imap_port) || 993 } : null}
            smtp={r.smtp_host ? { host: r.smtp_host, port: Number(r.smtp_port) || 587 } : null}
            onRecheck={() => onRetry(r)} recheckLabel={t('blocked.retry') as string}
            onDismiss={() => { void dismissMailBlock(businessId, r.id).catch(() => null).then(onChanged); }}
          />
        </div>
      ))}
    </Wrap>
  );
}

const Wrap = styled.section`display: flex; flex-direction: column; gap: 12px; margin-bottom: 24px;`;
const Head = styled.div`font-size: 0.8125rem; font-weight: 700; color: #334155;`;
const Email = styled.div`font-size: 0.875rem; font-weight: 600; color: #0F172A; overflow-wrap: anywhere;`;
