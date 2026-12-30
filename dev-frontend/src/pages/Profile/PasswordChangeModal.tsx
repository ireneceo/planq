// 비밀번호 바꾸기(또는 처음 만들기) — «보안» 화면. 바꾸기 전 본인 확인은 서버가 묻는다(utils/stepUp).
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { apiFetch, adoptAccessToken } from '../../contexts/AuthContext';
import { Modal, ModalButton, FormGroup, FormInput, FormLabel, ModalWarning } from '../../components/UI/Modal';

const PasswordChangeModal: React.FC<{ open: boolean; first: boolean; onClose: () => void; onDone: () => void }> = ({ open, first, onClose, onDone }) => {
  const { t } = useTranslation('profile');
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (open) { setPw(''); setAgain(''); setError(''); setBusy(false); } }, [open]);
  if (!open) return null;

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (busy) return;
    if (pw.length < 8) { setError(t('security.pwShort') as string); return; }
    if (pw !== again) { setError(t('security.pwMismatch') as string); return; }
    setBusy(true); setError('');
    try {
      const r = await apiFetch('/api/auth/password/change', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) });
      const j = await r.json().catch(() => null);
      if (r.ok) { adoptAccessToken(j?.data?.token); onDone(); return; }
      setError((j?.message === 'password_same_as_current' ? t('security.pwSame') : j?.code === 'step_up_cancelled' ? j.message : t('security.failed')) as string);
    } catch { setError(t('security.failed') as string); }
    setBusy(false);
  };

  return (
    <Modal isOpen onClose={onClose} title={t(first ? 'security.passwordCreate' : 'security.passwordChange') as string} initialFocus="#pw-new" footer={(
      <>
        <ModalButton variant="secondary" type="button" onClick={onClose}>{t('security.cancel')}</ModalButton>
        <ModalButton variant="primary" type="button" data-testid="pw-change-submit" disabled={busy || !pw || !again} onClick={() => { void submit(); }}>{t('security.save')}</ModalButton>
      </>
    )}>
      <form onSubmit={submit}>
        {/* draft-exempt: 비밀번호 — 민감 입력은 초안에 남기지 않는다 */}
        <FormGroup><FormLabel htmlFor="pw-new">{t('security.pwNew')}</FormLabel><FormInput id="pw-new" type="password" autoComplete="new-password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} /></FormGroup>
        <FormGroup><FormLabel htmlFor="pw-again">{t('security.pwAgain')}</FormLabel><FormInput id="pw-again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></FormGroup>
        <Note>{t('security.pwNote')}</Note>
        {error && <ModalWarning role="alert">{error}</ModalWarning>}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
};

export default PasswordChangeModal;

const Note = styled.p`margin: 0; font-size: 0.75rem; color: #64748B; line-height: 1.6;`;
