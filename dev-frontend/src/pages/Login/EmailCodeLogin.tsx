// 이메일 6자리 코드 로그인 (2026-12-16 · docs/EMAIL_CODE_LOGIN_DESIGN.md · Fable 설계 FIX 반영)
//   ① 이메일 → POST /api/auth/login-code/request (서버는 가입 여부와 상관없이 같은 답)
//   ② 6자리 → AuthContext.loginWithCode (실패는 한 가지 — 5번 틀리면 새 코드를 받으라고 안내)
// challenge 는 이 화면 메모리에만 둔다(저장소에 남기지 않는다 — 이 창에서만 쓸 수 있는 열쇠).
// 비밀번호 로그인과 같은 부품(loginFormParts)을 쓴다. 착지는 LoginPage 의 로그인 effect 가 한다.
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { Form, InputGroup, Input, Button, ErrorMessage, ModeSwitch, CodeHint, LinkRow } from './loginFormParts';

const RESEND_SEC = 60;
const MAX_TRIES = 5;

interface Props {
  initialEmail: string;
  remember: boolean;
  /** 계정 추가(?add=1) 중이면 제출 직전 의도를 남긴다 — false 면 멈춘다(오류는 부모가 보인다) */
  beforeVerify: (email: string) => Promise<boolean>;
  /** 비밀번호 로그인으로 돌아가기 — 입력한 이메일을 넘긴다 */
  onBack: (email: string) => void;
  /** 로그인 요청이 던진 것을 부모가 처리했으면 true */
  onThrown: (e: unknown) => boolean;
  /** 부모가 보일 오류(계정 추가 막힘 등) */
  outerError?: string;
}

const EmailCodeLogin: React.FC<Props> = ({ initialEmail, remember, beforeVerify, onBack, onThrown, outerError }) => {
  const { t } = useTranslation('auth');
  const { loginWithCode } = useAuth();
  const [email, setEmail] = useState(initialEmail.includes('@') ? initialEmail : '');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [challenge, setChallenge] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tries, setTries] = useState(0);
  const [wait, setWait] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const id = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(id);
  }, [wait]);
  useEffect(() => { if (step === 'code') codeRef.current?.focus(); }, [step]);

  const sendCode = async () => {
    const clean = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) { setError(t('login.code.badEmail', '이메일 주소를 확인해 주세요.')); return; }
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/auth/login-code/request', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ email: clean, lang: document.documentElement.lang || undefined }),
      });
      if (res.status === 429) { setError(t('login.code.tooManyRequests', '코드를 너무 자주 요청했어요. 잠시 뒤에 다시 해 주세요.')); return; }
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.data?.challenge) { setError(t('login.code.sendFailed', '코드를 보내지 못했어요. 다시 해 주세요.')); return; }
      setChallenge(body.data.challenge);
      setCode(''); setTries(0); setWait(RESEND_SEC); setStep('code');
    } catch {
      setError(t('login.code.sendFailed', '코드를 보내지 못했어요. 다시 해 주세요.'));
    } finally { setBusy(false); }
  };

  const verify = async () => {
    const c = code.replace(/\D/g, '');
    if (c.length !== 6) { setError(t('login.code.need6', '6자리 숫자를 넣어 주세요.')); return; }
    if (tries >= MAX_TRIES) { setError(t('login.code.getNew', '여러 번 틀려서 이 코드는 쓸 수 없어요. 새 코드를 받아 주세요.')); return; }
    setBusy(true); setError('');
    try {
      if (!(await beforeVerify(email.trim()))) return;
      const ok = await loginWithCode(challenge, c, remember);
      if (ok) return;   // 착지는 LoginPage effect
      const n = tries + 1;
      setTries(n);
      setCode('');
      setError(n >= MAX_TRIES
        ? t('login.code.getNew', '여러 번 틀려서 이 코드는 쓸 수 없어요. 새 코드를 받아 주세요.')
        : t('login.code.wrong', '코드가 맞지 않거나 시간이 지났어요. 메일의 6자리를 다시 확인해 주세요.'));
    } catch (e) {
      if (onThrown(e)) return;   // 2단계 인증 — 부모가 두 번째 확인을 연다
      setError(t('login.code.tooManyTries', '시도가 너무 많아요. 잠시 뒤에 다시 해 주세요.'));
    } finally { setBusy(false); }
  };

  const shown = outerError || error;

  if (step === 'email') {
    return (
      <Form data-testid="login-code-email-form" onSubmit={(e) => { e.preventDefault(); void sendCode(); }}>
        <CodeHint>{t('login.code.intro', '비밀번호 대신, 이메일로 받은 6자리 코드로 로그인해요.')}</CodeHint>
        <InputGroup>
          <Input
            type="email" value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder={t('login.code.emailPlaceholder', '이메일')} required autoComplete="username" inputMode="email"
            data-testid="login-code-email"
          />
        </InputGroup>
        {shown && <ErrorMessage>{shown}</ErrorMessage>}
        <Button type="submit" disabled={busy} data-testid="login-code-send">
          {busy ? t('login.code.sending', '보내는 중…') : t('login.code.send', '코드 받기')}
        </Button>
        <ModeSwitch type="button" onClick={() => onBack(email)} data-testid="login-mode-password">
          {t('login.code.usePassword', '비밀번호로 로그인')}
        </ModeSwitch>
      </Form>
    );
  }

  return (
    <Form data-testid="login-code-form" onSubmit={(e) => { e.preventDefault(); void verify(); }}>
      <CodeHint>
        {t('login.code.sentTo', { email: email.trim(), defaultValue: '{{email}} 로 6자리 코드를 보냈어요. 10분 안에 넣어 주세요. 메일이 안 보이면 스팸함을 확인하고, 그래도 없으면 «비밀번호로 로그인» 을 써 주세요.' })}
      </CodeHint>
      <InputGroup>
        <Input
          ref={codeRef} type="text" value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          placeholder={t('login.code.codePlaceholder', '6자리 코드')}
          inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]*"
          aria-label={t('login.code.codePlaceholder', '6자리 코드')}
          data-testid="login-code-input"
        />
      </InputGroup>
      {shown && <ErrorMessage>{shown}</ErrorMessage>}
      <Button type="submit" disabled={busy || tries >= MAX_TRIES} data-testid="login-code-submit">
        {busy ? t('login.submitting') : t('login.submit')}
      </Button>
      <LinkRow>
        <ModeSwitch type="button" disabled={busy || wait > 0} onClick={() => void sendCode()} data-testid="login-code-resend">
          {wait > 0
            ? t('login.code.resendIn', { s: wait, defaultValue: '코드 다시 받기 ({{s}}초)' })
            : t('login.code.resend', '코드 다시 받기')}
        </ModeSwitch>
        <ModeSwitch type="button" disabled={busy} onClick={() => { setStep('email'); setError(''); setCode(''); }}>
          {t('login.code.changeEmail', '이메일 바꾸기')}
        </ModeSwitch>
        <ModeSwitch type="button" onClick={() => onBack(email)}>
          {t('login.code.usePassword', '비밀번호로 로그인')}
        </ModeSwitch>
      </LinkRow>
    </Form>
  );
};

export default EmailCodeLogin;
