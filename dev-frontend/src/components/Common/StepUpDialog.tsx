// 본인 확인 창 — 중요한 일(자료 내려받기·계좌·이메일·비밀번호·연결·삭제) 앞에서 서버가 물으면 뜬다(utils/stepUp).
//   App 루트 한 곳(탭 셸·보통 셸 공통). 한 번 확인하면 이 기기에서 10분 동안 다시 묻지 않는다.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import { registerStepUpHost, type StepUpAsk } from '../../utils/stepUp';
import { Modal, ModalButton, FormInput, FormLabel, ModalWarning } from '../UI/Modal';

const WHYS = ['export', 'email', 'secondary_email', 'password', 'oauth', 'ai_key', 'role', 'transfer_owner', 'mail_viewers', 'bank', 'delete_workspace', 'delete_account', 'devices'];

const StepUpDialog: React.FC = () => {
  const { t } = useTranslation('common');
  const [ask, setAsk] = useState<StepUpAsk | null>(null);
  const [value, setValue] = useState('');
  const [challenge, setChallenge] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const done = useRef<((ok: boolean) => void) | null>(null);

  useEffect(() => registerStepUpHost((a) => new Promise<boolean>((resolve) => {
    done.current?.(false);
    done.current = resolve;
    setValue(''); setChallenge(''); setError(''); setBusy(false); setAsk(a);
  })), []);

  const finish = useCallback((ok: boolean) => { const d = done.current; done.current = null; setAsk(null); setValue(''); d?.(ok); }, []);
  const fail = useCallback((code?: string) => setError(t(
    code === 'step_up_invalid' ? (ask?.method === 'email_code' ? 'stepUp.errCode' : 'stepUp.errPassword')
      : code === 'step_up_too_many' ? 'stepUp.errTooMany'
        : code === 'step_up_resting' ? 'stepUp.errResting' : 'stepUp.errGeneric') as string), [ask, t]);

  const sendCode = useCallback(async () => {
    setBusy(true); setError('');
    try {
      const r = await apiFetch('/api/auth/step-up/code', { method: 'POST', stepUpStage: 'confirmed' });
      const j = await r.json().catch(() => null);
      if (r.ok && j?.data?.challenge) setChallenge(j.data.challenge); else fail(j?.code);
    } catch { fail(); } finally { setBusy(false); }
  }, [fail]);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!ask || busy || !value.trim()) return;
    setBusy(true); setError('');
    try {
      const r = await apiFetch('/api/auth/step-up', {
        method: 'POST', stepUpStage: 'confirmed', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ask.method === 'password' ? { method: 'password', password: value } : { method: 'email_code', challenge, code: value.trim() }),
      });
      if (r.ok) { finish(true); return; }
      fail((await r.json().catch(() => null))?.code);
    } catch { fail(); }
    setBusy(false);
  };

  if (!ask) return null;
  const byCode = ask.method === 'email_code';
  const why = WHYS.includes(ask.why) ? ask.why : 'other';
  return (
    <Modal isOpen onClose={() => finish(false)} title={t('stepUp.title') as string} zIndex={2400} initialFocus={byCode && !challenge ? '[data-testid="step-up-send"]' : '#step-up-input'} footer={(
      <>
        <ModalButton variant="secondary" type="button" onClick={() => finish(false)}>{t('button.cancel')}</ModalButton>
        {byCode && !challenge
          ? <ModalButton variant="primary" type="button" data-testid="step-up-send" disabled={busy} onClick={() => { void sendCode(); }}>{t('stepUp.sendCode')}</ModalButton>
          : <ModalButton variant="primary" type="button" data-testid="step-up-submit" disabled={busy || !value.trim()} onClick={() => { void submit(); }}>{t('stepUp.confirm')}</ModalButton>}
      </>
    )}>
      <form onSubmit={submit} data-testid="step-up-dialog">
        <Lead>{t(`stepUp.why.${why}`)}</Lead>
        {byCode && !challenge && <Sub>{t('stepUp.codeLead', { email: ask.email })}</Sub>}
        {byCode && challenge && <Sub>{t('stepUp.codeSent', { email: ask.email })}</Sub>}
        {(!byCode || challenge) && (
          <>
            <FormLabel htmlFor="step-up-input">{t(byCode ? 'stepUp.codeLabel' : 'stepUp.passwordLabel')}</FormLabel>
            {/* draft-exempt: 비밀번호·확인 코드 — 민감 입력은 초안에 남기지 않는다 */}
            <FormInput id="step-up-input" data-testid="step-up-input" autoFocus value={value} onChange={(e) => setValue(e.target.value)}
              type={byCode ? 'text' : 'password'} inputMode={byCode ? 'numeric' : undefined} maxLength={byCode ? 6 : undefined}
              autoComplete={byCode ? 'one-time-code' : 'current-password'} />
          </>
        )}
        {error && <ModalWarning role="alert" data-testid="step-up-error">{error}</ModalWarning>}
        <Note>{t('stepUp.note')}</Note>
      </form>
    </Modal>
  );
};

export default StepUpDialog;

const Lead = styled.p`margin: 0 0 12px; font-size: 0.9375rem; color: #0F172A; line-height: 1.6;`;
const Sub = styled.p`margin: 0 0 12px; font-size: 0.8125rem; color: #475569; line-height: 1.6;`;
const Note = styled.p`margin: 14px 0 0; font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
