// 2단계 인증 설정 창 셋 — 패스키 추가 · 인증 앱 연결 · 복구 코드 (내 계정 > 보안)
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from '../../components/Common/ActionButton';
import { Modal, ModalButton, FormInput, FormLabel, ModalWarning } from '../../components/UI/Modal';
import { makePasskey } from '../../utils/passkey';
import { copyText } from '../../utils/shareLink';
import { downloadBlob } from '../../utils/download';
import { callSecurity } from './securityApi';

const useErr = () => {
  const { t } = useTranslation('profile');
  const KNOWN = ['code_invalid', 'totp_setup_expired', 'passkey_limit', 'passkey_exists', 'passkey_invalid', 'email_not_verified', 'recovery_codes_expired', 'too_many_requests', 'cancelled', 'last_second_factor'];
  return (code: string) => t(`security.two.err.${KNOWN.includes(code) ? code : 'generic'}`) as string;
};
interface P { onClose: () => void; onDone: () => void }

/** 요청 번호를 미리 받아 두고 «계속» 을 누르는 순간 기기를 부른다 — 사파리는 누름과 떨어진 호출을 막는다. */
export const PasskeyModal: React.FC<P> = ({ onClose, onDone }) => {
  const { t } = useTranslation('profile'); const err = useErr();
  const [options, setOptions] = useState<unknown>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const load = () => callSecurity<{ options: unknown }>('/api/auth/security/passkeys/options').then((r) => { if (r.cancelled) onClose(); else if (r.ok && r.data) setOptions(r.data.options); else setError(err(r.code)); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);
  const go = async () => {
    setBusy(true); setError('');
    const p = await makePasskey(options);
    if (!p.ok) { setError(err(p.why === 'exists' ? 'passkey_exists' : p.why)); setBusy(false); setOptions(null); void load(); return; }
    const r = await callSecurity('/api/auth/security/passkeys', 'POST', { response: p.response });
    setBusy(false);
    if (r.ok) onDone(); else { setError(err(r.code)); setOptions(null); void load(); }
  };
  return (
    <Modal isOpen onClose={onClose} title={t('security.two.passkeyAdd') as string} size="small" initialFocus='[data-testid="passkey-go"]' footer={<>
      <ModalButton variant="secondary" type="button" onClick={onClose}>{t('security.cancel')}</ModalButton>
      <ModalButton variant="primary" type="button" data-testid="passkey-go" disabled={!options || busy} onClick={() => { void go(); }}>{t('security.two.continue')}</ModalButton>
    </>}>
      <Text>{t('security.two.passkeyLead')}</Text>
      <Text>{t('security.two.passkeyPrivacy')}</Text>
      {error && <ModalWarning role="alert">{error}</ModalWarning>}
    </Modal>
  );
};

export const TotpModal: React.FC<P> = ({ onClose, onDone }) => {
  const { t } = useTranslation('profile'); const err = useErr();
  const [secret, setSecret] = useState(''); const [qr, setQr] = useState(''); const [code, setCode] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  useEffect(() => {
    let off = false;
    void callSecurity<{ secret: string; url: string }>('/api/auth/security/totp/start').then(async (r) => {
      if (off) return;
      if (r.cancelled) { onClose(); return; }
      if (!r.ok || !r.data) { setError(err(r.code)); return; }
      setSecret(r.data.secret);
      const img = await import('qrcode').then((m) => m.toDataURL(r.data!.url, { margin: 1, width: 200 })).catch(() => '');
      if (!off) setQr(img);
    });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const save = async (e?: React.FormEvent) => {
    e?.preventDefault(); if (busy || code.length !== 6) return;
    setBusy(true); setError('');
    const r = await callSecurity('/api/auth/security/totp/confirm', 'POST', { code });
    setBusy(false);
    if (r.ok) onDone(); else if (!r.cancelled) { setCode(''); setError(err(r.code)); }
  };
  return (
    <Modal isOpen onClose={onClose} title={t('security.two.totpAdd') as string} size="small" initialFocus="#totp-code" footer={<>
      <ModalButton variant="secondary" type="button" onClick={onClose}>{t('security.cancel')}</ModalButton>
      <ModalButton variant="primary" type="button" data-testid="totp-save" disabled={busy || code.length !== 6} onClick={() => { void save(); }}>{t('security.two.connect')}</ModalButton>
    </>}>
      <form onSubmit={save} data-testid="totp-modal">
        <Steps><li>{t('security.two.totpStep1')}</li><li>{t('security.two.totpStep2')}</li><li>{t('security.two.totpStep3')}</li></Steps>
        <Qr>{qr && <img src={qr} alt={t('security.two.qrAlt') as string} width={200} height={200} />}</Qr>
        {secret && <Key><span>{t('security.two.totpKey')}</span><code data-testid="totp-secret">{secret.match(/.{1,4}/g)?.join(' ')}</code></Key>}
        <FormLabel htmlFor="totp-code">{t('security.two.totpCode')}</FormLabel>
        {/* draft-exempt: 확인 숫자 — 민감 입력은 초안에 남기지 않는다 */}
        <FormInput id="totp-code" data-testid="totp-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" />
        {error && <ModalWarning role="alert">{error}</ModalWarning>}
      </form>
    </Modal>
  );
};

/** 복구 코드 10개 — 지금 한 번만 보인다. «저장했습니다» 를 눌러야 쓸 수 있게 된다(turnOn 이면 그 순간 2단계도 켜진다). */
export const CodesModal: React.FC<P & { turnOn: boolean }> = ({ onClose, onDone, turnOn }) => {
  const { t } = useTranslation('profile'); const err = useErr();
  const [set, setSet] = useState<{ batch: string; codes: string[] } | null>(null); const [saved, setSaved] = useState(false); const [copied, setCopied] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  useEffect(() => {
    let off = false;
    void callSecurity<{ batch: string; codes: string[] }>('/api/auth/security/recovery-codes').then((r) => { if (off) return; if (r.cancelled) onClose(); else if (r.ok && r.data) setSet(r.data); else setError(err(r.code)); });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const text = () => `${t('security.two.codesFile')}\n\n${(set?.codes || []).join('\n')}\n`;
  const finish = async () => {
    if (!set) return; setBusy(true); setError('');
    const r = await callSecurity(turnOn ? '/api/auth/security/two-factor/on' : '/api/auth/security/recovery-codes/saved', 'POST', { batch: set.batch });
    setBusy(false);
    if (r.ok) onDone(); else if (!r.cancelled) setError(err(r.code));
  };
  return (
    <Modal isOpen onClose={onClose} title={t('security.two.codesTitle') as string} size="small" initialFocus='[data-testid="codes-copy"]' footer={<>
      <ModalButton variant="secondary" type="button" onClick={onClose}>{t('security.cancel')}</ModalButton>
      <ModalButton variant="primary" type="button" data-testid="codes-done" disabled={!set || !saved || busy} onClick={() => { void finish(); }}>{t(turnOn ? 'security.two.turnOn' : 'security.two.codesUse')}</ModalButton>
    </>}>
      <Text>{t('security.two.codesLead')}</Text>
      <Codes data-testid="codes-list">{(set?.codes || []).map((c) => <code key={c}>{c}</code>)}</Codes>
      <Row>
        <ActionButton tone="secondary" size="sm" data-testid="codes-copy" disabled={!set} onClick={() => { void copyText(text()).then(setCopied); }}>{t(copied ? 'security.two.copied' : 'security.two.copy')}</ActionButton>
        <ActionButton tone="secondary" size="sm" disabled={!set} onClick={() => { void downloadBlob(new Blob([text()], { type: 'text/plain' }), 'planq-recovery-codes.txt'); }}>{t('security.two.download')}</ActionButton>
      </Row>
      {!turnOn && <Text>{t('security.two.codesReplace')}</Text>}
      <Check><input type="checkbox" data-testid="codes-saved" checked={saved} disabled={!set} onChange={(e) => setSaved(e.target.checked)} /><span>{t('security.two.codesSaved')}</span></Check>
      {error && <ModalWarning role="alert">{error}</ModalWarning>}
    </Modal>
  );
};

const Text = styled.p`margin: 0 0 12px; font-size: 0.875rem; color: #334155; line-height: 1.7;`;
const Steps = styled.ol`margin: 0 0 12px; padding-left: 20px; font-size: 0.8125rem; color: #475569; line-height: 1.8;`;
const Qr = styled.div`display: flex; justify-content: center; min-height: 200px; margin-bottom: 12px;`;
const Key = styled.div`margin-bottom: 14px; font-size: 0.75rem; color: #64748B; line-height: 1.6; code { display: block; margin-top: 4px; padding: 8px 10px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; font-size: 0.8125rem; color: #0F172A; overflow-wrap: anywhere; user-select: all; }`;
const Codes = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 6px; margin-bottom: 12px; min-height: 150px; code { padding: 6px 8px; text-align: center; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; font-size: 0.8125rem; color: #0F172A; }`;
const Row = styled.div`display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px;`;
const Check = styled.label`display: flex; gap: 10px; align-items: flex-start; font-size: 0.875rem; color: #0F172A; line-height: 1.5; cursor: pointer; input { margin: 3px 0 0; width: 16px; aspect-ratio: 1; flex-shrink: 0; accent-color: #0D9488; }`;
