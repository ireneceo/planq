// 로그인 두 번째 확인 — 패스키 · 인증 앱 · 복구 코드 (docs/ACCOUNT_SECURITY_DESIGN.md 3절)
//   비밀번호 등 1차를 통과한 뒤에만 보인다. 수단을 모두 잃었으면 «계정 되찾기» 로 간다(AccountRecovery).
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth, type SignInData } from '../../contexts/AuthContext';
import { askPasskey, canUsePasskey } from '../../utils/passkey';
import { postAuth } from '../../utils/secondFactor';
import { Form, InputGroup, Input, Button, ErrorMessage, ModeSwitch, CodeHint, LinkRow } from './loginFormParts';
import AccountRecovery from './AccountRecovery';

type Method = 'passkey' | 'totp' | 'recovery_code';
interface Props {
  token: string;
  /** 제출 직전(계정 추가 의도) — false 면 멈춘다 */
  before: () => Promise<boolean>;
  onBack: (why?: 'expired') => void;
  /** 통과했다 — 로그인 화면이 이제 착지해도 된다 */
  onPassed: () => void;
  /** 되찾기 화면으로 들어갔다·나왔다 — 제목이 바뀐다 */
  onLost: (lost: boolean) => void;
  outerError?: string;
}

const SecondFactorStep: React.FC<Props> = ({ token, before, onBack, onPassed, onLost, outerError }) => {
  const { t } = useTranslation('auth');
  const { completeSignIn } = useAuth();
  const [methods, setMethods] = useState<Method[] | null>(null);
  const [method, setMethod] = useState<Method>('totp');
  const [code, setCode] = useState('');
  const [trust, setTrust] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [lost, setLostState] = useState(false);
  const setLost = (v: boolean) => { setLostState(v); onLost(v); };
  const usable = (methods || []).filter((m) => m !== 'passkey' || canUsePasskey());

  useEffect(() => {
    let off = false;
    void postAuth<{ methods: Method[] }>('/api/auth/second-factor/info', { token }).then((r) => {
      if (off) return;
      if (!r.ok || !r.data) { onBack('expired'); return; }
      setMethods(r.data.methods);
      setMethod(r.data.methods.find((m) => m !== 'passkey' || canUsePasskey()) || 'recovery_code');
    });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const say = (c: string) => setError(t(c === 'second_factor_invalid' ? `second.err.${method}` : c === 'second_factor_resting' ? 'second.err.resting' : c === 'cancelled' ? 'second.err.cancelled' : c === 'too_many_requests' ? 'second.err.tooMany' : 'second.err.generic') as string);
  const finish = async (body: Record<string, unknown>) => {
    const r = await postAuth<SignInData>('/api/auth/second-factor/verify', { token, trust, ...body });
    if (r.ok && r.data) { onPassed(); await completeSignIn(r.data); return; }
    if (r.code === 'second_factor_expired') { onBack('expired'); return; }
    setCode(''); say(r.code);
  };
  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (busy || (method !== 'passkey' && !code.trim())) return;
    setBusy(true); setError('');
    try {
      if (!(await before())) return;
      if (method !== 'passkey') { await finish({ method, code: code.trim() }); return; }
      const o = await postAuth<{ options: unknown }>('/api/auth/second-factor/passkey', { token });
      if (!o.ok || !o.data) { if (o.code === 'second_factor_expired') onBack('expired'); else say(o.code); return; }
      const p = await askPasskey(o.data.options);
      if (p.ok) await finish({ method: 'passkey', response: p.response }); else say(p.why);
    } finally { setBusy(false); }
  };
  const pick = (m: Method) => { setMethod(m); setCode(''); setError(''); };

  if (lost) return <AccountRecovery token={token} onBack={() => setLost(false)} onExpired={() => onBack('expired')} onPassed={onPassed} />;
  if (!methods) return <CodeHint role="status">{t('second.loading')}</CodeHint>;
  return (
    <Form data-testid="second-factor" data-method={method} onSubmit={submit}>
      <CodeHint>{t(`second.lead.${method}`)}</CodeHint>
      {method === 'passkey' ? null : (
        <InputGroup>
          <Input key={method} autoFocus data-testid="second-factor-code" value={code} aria-label={t(`second.label.${method}`) as string} placeholder={t(`second.label.${method}`) as string}
            onChange={(e) => setCode(method === 'totp' ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value.toUpperCase().slice(0, 20))}
            inputMode={method === 'totp' ? 'numeric' : 'text'} autoComplete={method === 'totp' ? 'one-time-code' : 'off'} autoCapitalize="characters" spellCheck={false} />
        </InputGroup>
      )}
      <Trust>
        <input type="checkbox" checked={trust} onChange={(e) => setTrust(e.target.checked)} data-testid="second-factor-trust" />
        <span>{t('second.trust')}<small>{t('second.trustHint')}</small></span>
      </Trust>
      {(outerError || error) && <ErrorMessage role="alert" data-testid="second-factor-error">{outerError || error}</ErrorMessage>}
      <Button type="submit" disabled={busy || (method !== 'passkey' && !code.trim())} data-testid="second-factor-submit">{t(method === 'passkey' ? 'second.usePasskey' : 'second.confirm')}</Button>
      <LinkRow>
        {usable.filter((m) => m !== method).map((m) => <ModeSwitch key={m} type="button" disabled={busy} data-testid={`second-factor-to-${m}`} onClick={() => pick(m)}>{t(`second.to.${m}`)}</ModeSwitch>)}
        <ModeSwitch type="button" disabled={busy} data-testid="second-factor-lost" onClick={() => setLost(true)}>{t('second.lost')}</ModeSwitch>
        <ModeSwitch type="button" disabled={busy} onClick={() => onBack()}>{t('second.back')}</ModeSwitch>
      </LinkRow>
    </Form>
  );
};

export default SecondFactorStep;

const Trust = styled.label`
  display: flex; gap: 10px; align-items: flex-start; font-size: 0.875rem; color: #334155; line-height: 1.5; cursor: pointer;
  input { margin: 3px 0 0; width: 16px; aspect-ratio: 1; flex-shrink: 0; accent-color: #0D9488; }
  small { display: block; font-size: 0.75rem; color: #64748B; }
`;
