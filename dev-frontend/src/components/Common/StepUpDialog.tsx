// 본인 확인 창 — 중요한 일(자료 내려받기·계좌·이메일·비밀번호·연결·삭제) 앞에서 서버가 물으면 뜬다(utils/stepUp).
//   App 루트 한 곳(탭 셸·보통 셸 공통). 한 번 확인하면 이 기기에서 10분 동안 다시 묻지 않는다.
//   무엇으로 확인하는지는 서버가 정한다(services/stepUp.methodsFor) — 2단계 인증을 켠 사람은 패스키·인증 앱·복구 코드, 그 밖은 비밀번호나 메일 코드.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import { registerStepUpHost, type StepUpAsk, type StepUpMethod } from '../../utils/stepUp';
import { askPasskey, canUsePasskey } from '../../utils/passkey';
import { Modal, ModalButton, FormInput, FormLabel, ModalWarning } from '../UI/Modal';

const WHYS = ['export', 'email', 'secondary_email', 'password', 'oauth', 'ai_key', 'role', 'transfer_owner', 'mail_viewers', 'bank', 'delete_workspace', 'delete_account', 'devices', 'second_factor', 'recovery'];
const LABEL: Record<StepUpMethod, string> = { passkey: '', totp: 'stepUp.totpLabel', recovery_code: 'stepUp.recoveryLabel', password: 'stepUp.passwordLabel', email_code: 'stepUp.codeLabel' };
const WRONG: Record<StepUpMethod, string> = { passkey: 'stepUp.errPasskey', totp: 'stepUp.errTotp', recovery_code: 'stepUp.errRecovery', password: 'stepUp.errPassword', email_code: 'stepUp.errCode' };

const StepUpDialog: React.FC = () => {
  const { t } = useTranslation('common');
  const [ask, setAsk] = useState<StepUpAsk | null>(null);
  const [method, setMethod] = useState<StepUpMethod>('password');
  const [value, setValue] = useState('');
  const [challenge, setChallenge] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const done = useRef<((ok: boolean) => void) | null>(null);

  useEffect(() => registerStepUpHost((a) => new Promise<boolean>((resolve) => {
    done.current?.(false);
    done.current = resolve;
    setMethod(a.methods.find((m) => m !== 'passkey' || canUsePasskey()) || a.methods[0]);
    setValue(''); setChallenge(''); setError(''); setBusy(false); setAsk(a);
  })), []);

  const finish = useCallback((ok: boolean) => { const d = done.current; done.current = null; setAsk(null); setValue(''); d?.(ok); }, []);
  const fail = useCallback((code?: string) => setError(t(
    code === 'step_up_invalid' ? WRONG[method]
      : code === 'step_up_too_many' ? 'stepUp.errTooMany'
        : code === 'step_up_resting' ? 'stepUp.errResting' : 'stepUp.errGeneric') as string), [method, t]);
  const post = useCallback(async (path: string, body?: unknown) => {
    const r = await apiFetch(path, { method: 'POST', stepUpStage: 'confirmed', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    return { ok: r.ok, j: await r.json().catch(() => null) };
  }, []);

  const sendCode = useCallback(async () => {
    setBusy(true); setError('');
    try {
      const { ok, j } = await post('/api/auth/step-up/code');
      if (ok && j?.data?.challenge) setChallenge(j.data.challenge); else fail(j?.code);
    } catch { fail(); } finally { setBusy(false); }
  }, [fail, post]);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!ask || busy || (method !== 'passkey' && !value.trim())) return;
    setBusy(true); setError('');
    try {
      let body: Record<string, unknown> = method === 'password' ? { password: value } : { challenge, code: value.trim() };
      if (method === 'passkey') {
        const o = await post('/api/auth/step-up/passkey');
        if (!o.ok) { fail(o.j?.code); setBusy(false); return; }
        const p = await askPasskey(o.j.data.options);
        if (!p.ok) { setError(t(p.why === 'cancelled' ? 'stepUp.errCancelled' : 'stepUp.errGeneric') as string); setBusy(false); return; }
        body = { response: p.response };
      }
      const r = await post('/api/auth/step-up', { method, ...body });
      if (r.ok) { finish(true); return; }
      fail(r.j?.code);
    } catch { fail(); }
    setBusy(false);
  };
  const pick = (m: StepUpMethod) => { setMethod(m); setValue(''); setError(''); };

  if (!ask) return null;
  const byMail = method === 'email_code';
  const sendFirst = byMail && !challenge;
  const digits = byMail || method === 'totp';
  const why = WHYS.includes(ask.why) ? ask.why : 'other';
  const others = ask.methods.filter((m) => m !== method && (m !== 'passkey' || canUsePasskey()));
  return (
    <Modal isOpen onClose={() => finish(false)} title={t('stepUp.title') as string} zIndex={2400} initialFocus={sendFirst ? '[data-testid="step-up-send"]' : method === 'passkey' ? '[data-testid="step-up-submit"]' : '#step-up-input'} footer={(
      <>
        <ModalButton variant="secondary" type="button" onClick={() => finish(false)}>{t('button.cancel')}</ModalButton>
        {sendFirst
          ? <ModalButton variant="primary" type="button" data-testid="step-up-send" disabled={busy} onClick={() => { void sendCode(); }}>{t('stepUp.sendCode')}</ModalButton>
          : <ModalButton variant="primary" type="button" data-testid="step-up-submit" disabled={busy || (method !== 'passkey' && !value.trim())} onClick={() => { void submit(); }}>{t(method === 'passkey' ? 'stepUp.usePasskey' : 'stepUp.confirm')}</ModalButton>}
      </>
    )}>
      <form onSubmit={submit} data-testid="step-up-dialog" data-method={method}>
        <Lead>{t(`stepUp.why.${why}`)}</Lead>
        {sendFirst && <Sub>{t('stepUp.codeLead', { email: ask.email })}</Sub>}
        {byMail && challenge && <Sub>{t('stepUp.codeSent', { email: ask.email })}</Sub>}
        {method === 'passkey' && <Sub>{t('stepUp.passkeyLead')}</Sub>}
        {method !== 'passkey' && !sendFirst && (
          <>
            <FormLabel htmlFor="step-up-input">{t(LABEL[method])}</FormLabel>
            {/* draft-exempt: 비밀번호·확인 코드 — 민감 입력은 초안에 남기지 않는다 */}
            <FormInput id="step-up-input" key={method} data-testid="step-up-input" autoFocus value={value} onChange={(e) => setValue(e.target.value)}
              type={method === 'password' ? 'password' : 'text'} inputMode={digits ? 'numeric' : undefined} maxLength={digits ? 6 : undefined}
              autoComplete={digits ? 'one-time-code' : method === 'password' ? 'current-password' : 'off'} />
          </>
        )}
        {error && <ModalWarning role="alert" data-testid="step-up-error">{error}</ModalWarning>}
        {others.length > 0 && <Others>{others.map((m) => <button key={m} type="button" data-testid={`step-up-to-${m}`} disabled={busy} onClick={() => pick(m)}>{t(`stepUp.to.${m}`)}</button>)}</Others>}
        <Note>{t('stepUp.note')}</Note>
      </form>
    </Modal>
  );
};

export default StepUpDialog;

const Lead = styled.p`margin: 0 0 12px; font-size: 0.9375rem; color: #0F172A; line-height: 1.6;`;
const Sub = styled.p`margin: 0 0 12px; font-size: 0.8125rem; color: #475569; line-height: 1.6;`;
const Note = styled.p`margin: 14px 0 0; font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const Others = styled.div`
  display: flex; flex-wrap: wrap; gap: 4px 14px; margin-top: 12px;
  button { padding: 4px 0; background: none; border: none; color: #0F766E; font-size: 0.8125rem; font-weight: 600; cursor: pointer; text-align: left; }
  button:hover { text-decoration: underline; } button:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;
