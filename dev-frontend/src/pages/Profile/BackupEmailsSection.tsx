// 내 계정 > 보안 — 예비 이메일(둘까지). 계정을 되찾을 때와 보안 알림에만 쓴다.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import ActionButton from '../../components/Common/ActionButton';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { Modal, ModalButton, FormInput, FormLabel, ModalWarning } from '../../components/UI/Modal';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { Section, SectionTitle, SectionSub, ConnList, ConnRow, ConnInfo, ConnTitle, ConnMeta, ConnActions, DangerBtn } from './integrationStyles';
import { callSecurity, type BackupEmail } from './securityApi';

const KNOWN = ['invalid_email_format', 'same_as_primary', 'same_as_current', 'email_already_used', 'connected_mailbox', 'code_invalid', 'code_expired', 'too_many_requests'];
interface Props { emails: BackupEmail[]; onChanged: () => void; say: (ok: boolean, text: string) => void }

const BackupEmailsSection: React.FC<Props> = ({ emails, onChanged, say }) => {
  const { t } = useTranslation('profile');
  const { formatDateTime } = useTimeFormat();
  const [open, setOpen] = useState(false); const [sent, setSent] = useState(''); const [email, setEmail] = useState(''); const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [ask, setAsk] = useState<BackupEmail | null>(null);
  const close = () => { setOpen(false); setSent(''); setEmail(''); setCode(''); setError(''); };
  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    const r = sent ? await callSecurity('/api/auth/security/backup-emails/confirm', 'POST', { code: code.trim() }) : await callSecurity<{ email: string }>('/api/auth/security/backup-emails', 'POST', { email: email.trim() });
    setBusy(false);
    if (!r.ok) { if (!r.cancelled) setError(t(`security.backup.err.${KNOWN.includes(r.code) ? r.code : 'generic'}`) as string); return; }
    if (!sent) { setSent(email.trim()); return; }
    close(); say(true, t('security.backup.added') as string); onChanged();
  };
  const remove = async () => {
    const b = ask; setAsk(null); if (!b) return;
    const r = await callSecurity(`/api/auth/security/backup-emails/${b.id}`, 'DELETE');
    if (r.ok) { say(true, t('security.backup.removed') as string); onChanged(); } else if (!r.cancelled) say(false, t('security.failed') as string);
  };
  return (
    <Section data-testid="security-backup-email">
      <SectionTitle>{t('security.backupTitle')}</SectionTitle>
      <SectionSub>{t('security.backup.sub')}</SectionSub>
      <ConnList>
        {emails.map((b) => (
          <ConnRow key={b.id} data-testid="backup-email-row">
            <ConnInfo><ConnTitle style={{ overflowWrap: 'anywhere' }}>{b.email}</ConnTitle><ConnMeta>{new Date(b.usable_at).getTime() > Date.now() ? t('security.backup.waiting', { at: formatDateTime(b.usable_at) }) : t('security.backup.ready')}</ConnMeta></ConnInfo>
            <ConnActions><DangerBtn type="button" onClick={() => setAsk(b)}>{t('security.two.remove')}</DangerBtn></ConnActions>
          </ConnRow>
        ))}
        {emails.length < 2 && (
          <ConnRow>
            <ConnInfo><ConnTitle>{t(emails.length ? 'security.backup.second' : 'security.backup.none')}</ConnTitle><ConnMeta>{t('security.backup.tip')}</ConnMeta></ConnInfo>
            <ConnActions><ActionButton tone="secondary" size="sm" data-testid="backup-email-add" onClick={() => setOpen(true)}>{t('security.backup.add')}</ActionButton></ConnActions>
          </ConnRow>
        )}
      </ConnList>
      {open && (
        <Modal isOpen onClose={close} title={t('security.backup.add') as string} size="small" initialFocus="#backup-email-input" footer={<>
          <ModalButton variant="secondary" type="button" onClick={close}>{t('security.cancel')}</ModalButton>
          <ModalButton variant="primary" type="button" data-testid="backup-email-submit" disabled={busy || !(sent ? code.trim().length === 6 : email.trim())} onClick={() => { void submit(); }}>{t(sent ? 'security.backup.confirm' : 'security.backup.send')}</ModalButton>
        </>}>
          <form onSubmit={submit}>
            <FormLabel htmlFor="backup-email-input">{sent ? t('security.backup.codeLabel', { email: sent }) : t('security.backup.label')}</FormLabel>
            {/* draft-exempt: 확인 코드가 뒤따르는 짧은 입력 — 초안에 남기지 않는다 */}
            <FormInput id="backup-email-input" key={sent ? 'code' : 'email'} data-testid="backup-email-input" autoFocus type={sent ? 'text' : 'email'} inputMode={sent ? 'numeric' : 'email'} maxLength={sent ? 6 : 100}
              autoComplete={sent ? 'one-time-code' : 'email'} value={sent ? code : email} onChange={(e) => (sent ? setCode(e.target.value.replace(/\D/g, '')) : setEmail(e.target.value))} />
            {error && <ModalWarning role="alert">{error}</ModalWarning>}
          </form>
        </Modal>
      )}
      <ConfirmDialog isOpen={!!ask} variant="danger" title={t('security.backup.removeAsk') as string} message={t('security.backup.removeMsg', { email: ask?.email }) as string}
        confirmText={t('security.two.remove') as string} onClose={() => setAsk(null)} onConfirm={() => { void remove(); }} />
    </Section>
  );
};
export default BackupEmailsSection;
