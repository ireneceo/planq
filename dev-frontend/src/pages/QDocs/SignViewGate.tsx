// 서명·확인 링크 — «본문도 인증번호 뒤에» 잠금 카드 (2026-12-10, docs/SIGN_VIEW_OTP_DESIGN.md)
//
// 서버(GET /api/sign/:token)가 view_locked 를 주면 PublicSignPage 가 본문 대신 이 카드를 그린다.
//   제목·본문은 서버가 아예 주지 않는다 — 보낸 곳 이름과 가린 이메일만으로 «내게 온 것인가» 를 알아본다.
//   인증번호(받는 사람 메일) → 열람 열쇠(utils/signView, 이 탭에만) → onUnlocked() 로 다시 읽는다.
//   우리 쪽 서명자(party us)는 인증번호가 없다 — 로그인이 본인 확인이다.
// 워터마크(SignWatermark)도 여기 — 잠금 대상 문서를 연 뒤 본문 위에 받는 사람·시각을 옅게 깐다(캡처 억제, 막지는 못한다).
// PublicSignPage 가 800줄을 넘지 않게 따로 둔다(god-file 래칫).
import React, { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { PublicToolbar } from '../../components/Layout/PublicPageShell';
import { Page, Content, ResultCard, ResultTitle, ResultHint, PrimaryBtn, SecondaryBtn, ErrorBox, ResendBtn } from './PublicSignPage.styles';
import { signFetch, setSignViewKey } from '../../utils/signView';
import { isEnterAction } from '../../utils/imeKey';

export interface LockedSignView {
  view_locked: true;
  kind: 'sign' | 'confirm';
  party?: 'us' | 'them';
  status: string;
  expires_at?: string | null;
  signer_email_masked: string;
  sender_name: string;
}

interface Props { token: string; data: LockedSignView; onUnlocked: () => void; loggedIn: boolean; }

const SignViewGate: React.FC<Props> = ({ token, data, onUnlocked, loggedIn }) => {
  const { t } = useTranslation('qdocs');
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [cool, setCool] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const isUs = data.party === 'us';

  useEffect(() => {
    if (cool <= 0) return;
    const id = window.setTimeout(() => setCool((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cool]);

  const msgOf = (m?: string) => (
    m === 'locked' ? t('signView.errLocked', { defaultValue: '번호를 여러 번 틀려 60분 동안 잠겼습니다. 급하면 보낸 분께 문의해 주세요.' })
    : m === 'invalid_code' ? t('signView.errInvalid', { defaultValue: '번호가 맞지 않습니다.' })
    : m === 'otp_expired' ? t('signView.errExpired', { defaultValue: '번호가 만료됐습니다. 다시 받아 주세요.' })
    : m === 'rate_limit_otp_send' || m === 'rate_limit_otp_verify' ? t('signView.errRate', { defaultValue: '너무 자주 요청했습니다. 잠시 뒤 다시 해 주세요.' })
    : m === 'otp_send_failed' ? t('signView.errSend', { defaultValue: '메일을 보내지 못했습니다. 잠시 뒤 다시 해 주세요.' })
    : t('signView.errGeneric', { defaultValue: '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.' })) as string;

  const send = async () => {
    if (sending || cool > 0) return;
    setSending(true); setErr(null);
    try {
      const r = await signFetch(token, `/api/sign/${token}/otp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setErr(msgOf(j?.message)); return; }
      setSent(true); setCool(60); setCode('');
      window.setTimeout(() => inputRef.current?.focus(), 50);
    } finally { setSending(false); }
  };

  const verify = async () => {
    if (busy || !/^\d{6}$/.test(code)) return;
    setBusy(true); setErr(null);
    try {
      const r = await signFetch(token, `/api/sign/${token}/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success || !j.data?.view_key) { setErr(msgOf(j?.message)); return; }
      setSignViewKey(token, j.data.view_key);
      onUnlocked();
    } finally { setBusy(false); }
  };

  // 6자리가 다 차면 바로 확인 — 서명 화면의 번호 칸과 같은 동작
  useEffect(() => { if (code.length === 6) void verify(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [code]);

  return (
    <Page>
      <PublicToolbar sticky={false} />
      <Content>
        <ResultCard $tone="ok" data-testid="sign-view-gate">
          <LockIcon aria-hidden="true">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
          </LockIcon>
          <ResultTitle>{t('signView.title', { defaultValue: '보안 문서입니다' }) as string}</ResultTitle>
          <ResultHint>
            {(isUs
              ? t('signView.descUs', { defaultValue: '{{sender}} 에서 보낸 문서입니다. 서명자 본인 PlanQ 계정으로 로그인하면 볼 수 있습니다.', sender: data.sender_name || 'PlanQ' })
              : t('signView.desc', { defaultValue: '{{sender}} 에서 {{email}} 으로 보낸 문서입니다. 그 메일로 받은 인증번호를 넣어야 볼 수 있습니다.', sender: data.sender_name || 'PlanQ', email: data.signer_email_masked })) as string}
          </ResultHint>
          {isUs ? (
            <Actions>
              {loggedIn
                ? <ResultHint>{t('signView.otherAccount', { defaultValue: '지금 로그인한 계정은 이 문서의 서명자가 아닙니다.' }) as string}</ResultHint>
                : <PrimaryBtn type="button" data-testid="sign-view-login"
                    onClick={() => window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`)}>
                    {t('signView.login', { defaultValue: '로그인하고 보기' }) as string}
                  </PrimaryBtn>}
            </Actions>
          ) : !sent ? (
            <Actions>
              <PrimaryBtn type="button" data-testid="sign-view-send" onClick={send} disabled={sending}>
                {sending ? t('signView.sending', { defaultValue: '보내는 중…' }) as string : t('signView.send', { defaultValue: '인증번호 받기' }) as string}
              </PrimaryBtn>
            </Actions>
          ) : (
            <CodeWrap>
              <CodeLabel htmlFor="sign-view-code">{t('signView.codeLabel', { defaultValue: '메일로 받은 6자리 번호' }) as string}</CodeLabel>
              <CodeRow>
                <CodeInput id="sign-view-code" ref={inputRef} data-testid="sign-view-code"
                  inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  onKeyDown={(e) => { if (isEnterAction(e)) { e.preventDefault(); void verify(); } }} />
                <PrimaryBtn type="button" data-testid="sign-view-verify" onClick={verify} disabled={busy || code.length !== 6}>
                  {t('signView.verify', { defaultValue: '확인' }) as string}
                </PrimaryBtn>
              </CodeRow>
              <ResendBtn type="button" onClick={send} disabled={sending || cool > 0}>
                {cool > 0
                  ? t('signView.resendIn', { defaultValue: '{{n}}초 뒤 다시 받기', n: cool }) as string
                  : t('signView.resend', { defaultValue: '번호 다시 받기' }) as string}
              </ResendBtn>
            </CodeWrap>
          )}
          {err && <ErrorBox role="alert">{err}</ErrorBox>}
          <Fine>{t('signView.fine', { defaultValue: '이 링크를 다른 사람에게 전달해도 인증번호 없이는 문서가 열리지 않습니다. 인증은 이 브라우저 탭에서 2시간 유지됩니다.' }) as string}</Fine>
        </ResultCard>
        {!isUs && sent && (
          <SecondaryBtn type="button" onClick={() => { setSent(false); setCode(''); setErr(null); }}>
            {t('signView.back', { defaultValue: '처음으로' }) as string}
          </SecondaryBtn>
        )}
      </Content>
    </Page>
  );
};

export default SignViewGate;

/** 잠금 대상 문서를 연 뒤 본문 위에 받는 사람·열람 시각을 옅게 깐다 — 누르기·고르기는 통과한다(pointer-events none). */
export const SignWatermark: React.FC<{ text: string }> = ({ text }) => (
  <WmLayer aria-hidden="true" data-testid="sign-watermark">
    {Array.from({ length: 24 }).map((_, i) => <WmText key={i}>{text}</WmText>)}
  </WmLayer>
);

const LockIcon = styled.div`
  width: 64px; height: 64px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  background: #F0FDFA; color: #0F766E; border: 1px solid #14B8A6;
`;
const Actions = styled.div`margin-top: 8px; display: flex; justify-content: center; & > button { min-width: 180px; min-height: 44px; }`;
const CodeWrap = styled.div`margin-top: 8px; display: flex; flex-direction: column; align-items: center; gap: 8px; width: 100%; max-width: 360px;`;
const CodeLabel = styled.label`font-size: 0.8125rem; font-weight: 600; color: #334155;`;
const CodeRow = styled.div`display: flex; gap: 8px; width: 100%; & > button { min-height: 48px; flex: 0 0 auto; }`;
const CodeInput = styled.input`
  flex: 1; min-width: 0; height: 48px; padding: 0 14px;
  font-size: 1.375rem; font-weight: 700; letter-spacing: 0.3em; text-align: center; color: #0F172A;
  border: 1px solid #CBD5E1; border-radius: 10px; background: #fff; font-variant-numeric: tabular-nums;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.18); }
`;
const Fine = styled.p`font-size: 0.75rem; color: #64748B; margin: 12px 0 0; line-height: 1.5; max-width: 440px;`;
const WmLayer = styled.div`
  position: absolute; inset: 0; z-index: 2; overflow: hidden; pointer-events: none;
  display: flex; flex-wrap: wrap; align-content: flex-start; gap: 64px 48px; padding: 24px;
`;
const WmText = styled.span`
  transform: rotate(-24deg); white-space: nowrap; user-select: none;
  font-size: 0.8125rem; font-weight: 600; color: rgba(15, 23, 42, 0.07);
`;
