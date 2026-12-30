// /oauth/new-account?token=… — 외부 로그인(구글·애플)이 아무 PlanQ 계정과도 안 맞을 때, 새 계정을 만들기 전에 묻는다.
//
// 왜 (2026-12-15 운영): 초대받은 회사 메일 계정이 있는 고객이 사무실 PC 에서 개인 gmail 로 «Google로 계속» 을 눌렀다.
//   예전엔 그 순간 **빈 새 계정**이 생겼고, 알림 메일 링크마다 빈 «시작하기» 로 떨어져 «로그인이 안 된다» 가 됐다.
//   그래서 로그인 화면에서 시작한 외부 로그인은 여기서 한 번 묻는다(가입 화면·살아 있는 초대 링크는 바로 만든다).
//   Fable 설계 판정 D1·D3·D5 — 다른 계정의 존재·이메일·이름은 이 화면에 없다(비슷한 계정 추측 = 개인정보 유출).
//
// 흐름: info(GET, 본인 공급자 계정만) → [이미 계정이 있어요 — 그 메일로 로그인] = cancel 후 /login
//       (구글이면 로그인 뒤 «내 외부 연동» 에서 이 구글을 붙이라고 권한다 — 다음부터 구글로 바로 들어오게)
//       / [새 계정 만들기] = create → 세션 → 가입 완료 착지.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation, Trans } from 'react-i18next';
import styled from 'styled-components';
import { detectClientKind } from '../../services/native';
import { Wrap, Card, Title, Desc, Hint, Avatar, Spinner, ErrorMsg, PrimaryBtn, SecondaryBtn,
  AccountCard, AccountBadge, AccountName, AccountEmail } from './oauthCardShell';

interface PendingInfo {
  provider: 'google' | 'apple';
  email: string;
  name: string | null;
  picture: string | null;
  hidden_email: boolean;
  native: boolean;
  redirect: string | null;
}

const OauthNewAccountPage: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation('auth');
  const [sp] = useSearchParams();
  const token = sp.get('token') || '';
  const [info, setInfo] = useState<PendingInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<'create' | 'login' | null>(null);

  useEffect(() => {
    if (!token) { setError(t('oauth.newAccount.expired') as string); return; }
    fetch(`/api/auth/oauth/pending-signup/info?token=${encodeURIComponent(token)}`, { credentials: 'include' })
      .then(r => r.json())
      .then(j => {
        if (j.success) setInfo(j.data);
        else setError(t('oauth.newAccount.expired') as string);
      })
      .catch(() => setError(t('oauth.newAccount.failed') as string));
  }, [token, t]);

  const post = async (action: 'create' | 'cancel') => {
    const clientKind = detectClientKind();
    const r = await fetch('/api/auth/oauth/pending-signup', {
      method: 'POST',
      // ★ client_kind 를 보낸다 — 안 보내면 앱에서 만든 세션이 'web'(30일)로 잡힌다(connect-confirm 과 같은 이유).
      headers: { 'Content-Type': 'application/json', 'X-Client-Kind': clientKind },
      credentials: 'include',
      body: JSON.stringify({ token, action, client_kind: clientKind }),
    });
    return { status: r.status, j: await r.json().catch(() => ({})) };
  };

  const onCreate = async () => {
    if (submitting) return;
    setSubmitting('create'); setError(null);
    try {
      const { status, j } = await post('create');
      if (j.success && j.data?.action === 'created') { window.location.replace(j.data.next || '/welcome'); return; }
      setError(status === 409 ? t(j.message === 'not_linked' ? 'login.oauthErr.notLinked' : 'oauth.newAccount.exists') as string : t('oauth.newAccount.failed') as string);
    } catch {
      setError(t('oauth.newAccount.failed') as string);
    }
    setSubmitting(null);
  };

  const onUseOtherEmail = async () => {
    if (submitting || !info) return;
    setSubmitting('login');
    try { await post('cancel'); } catch { /* 토큰은 15분 뒤 저절로 사라진다 */ }
    // 구글이면 로그인 뒤 «내 외부 연동» 에서 이 구글을 붙이라고 권한다. 애플은 붙이는 문이 아직 없다 — 시작할 때 돌아갈 곳만.
    const after = info.provider === 'google' ? '/profile/integrations?suggest=google' : info.redirect;
    navigate(after ? `/login?redirect=${encodeURIComponent(after)}` : '/login', { replace: true });
  };

  if (error && !info) {
    return (
      <Wrap>
        <Card>
          <Title>{t('oauth.newAccount.errorTitle') as string}</Title>
          <ErrorMsg>{error}</ErrorMsg>
          <PrimaryBtn type="button" onClick={() => navigate('/login', { replace: true })}>
            {t('oauth.connect.backToLogin', { defaultValue: '로그인 페이지로' }) as string}
          </PrimaryBtn>
        </Card>
      </Wrap>
    );
  }

  if (!info) {
    return (
      <Wrap>
        <Card>
          <Spinner />
          <Title>{t('oauth.connect.loading', { defaultValue: '확인 중...' }) as string}</Title>
        </Card>
      </Wrap>
    );
  }

  // 공급자 이름은 브랜드명이라 번역하지 않는다.
  const providerLabel = info.provider === 'apple' ? 'Apple' : 'Google';

  return (
    <Wrap>
      <Card role="main" aria-labelledby="oauth-new-title" data-testid="oauth-new-account">
        <Title id="oauth-new-title">{t('oauth.newAccount.title') as string}</Title>
        <Desc>{t('oauth.newAccount.desc', { provider: providerLabel }) as string}</Desc>

        <AccountCard>
          <AccountBadge $google>{providerLabel}</AccountBadge>
          {info.picture && <Avatar src={info.picture} alt="" />}
          <AccountName>{info.name || '—'}</AccountName>
          <AccountEmail>{info.email}</AccountEmail>
        </AccountCard>

        <Warn>
          <strong>{t('oauth.newAccount.warnTitle') as string}</strong>
          <span>{t('oauth.newAccount.warnBody') as string}</span>
          {info.hidden_email && <span>{t('oauth.newAccount.appleHidden') as string}</span>}
        </Warn>

        {error && <ErrorMsg role="alert">{error}</ErrorMsg>}

        <Stack>
          <PrimaryBtn type="button" onClick={onUseOtherEmail} disabled={!!submitting} data-testid="oauth-new-use-other">
            {t('oauth.newAccount.useOther') as string}
          </PrimaryBtn>
          <SecondaryBtn type="button" onClick={onCreate} disabled={!!submitting} data-testid="oauth-new-create">
            {submitting === 'create'
              ? t('oauth.newAccount.creating') as string
              : t('oauth.newAccount.create', { provider: providerLabel }) as string}
          </SecondaryBtn>
        </Stack>

        <ForgotLine>
          <Link to="/forgot-password">{t('oauth.newAccount.forgot') as string}</Link>
        </ForgotLine>

        <Hint>
          <Trans
            t={t}
            i18nKey="oauth.newAccount.terms"
            components={{ 1: <Link to="/terms" target="_blank" rel="noopener" />, 2: <Link to="/privacy" target="_blank" rel="noopener" /> }}
          />
        </Hint>
      </Card>
    </Wrap>
  );
};

export default OauthNewAccountPage;

// ─── styled (이 화면에만 있는 것) ──────────────────
const Warn = styled.div`
  display: flex; flex-direction: column; gap: 4px; text-align: left;
  padding: 12px 14px; border-radius: 8px; background: #FFFBEB; border: 1px solid #FDE68A;
  font-size: 0.8125rem; line-height: 1.6; color: #78350F;
  strong { font-weight: 700; color: #92400E; }
`;
const Stack = styled.div`
  display: flex; flex-direction: column; gap: 8px;
  button { width: 100%; min-height: 44px; }
`;
const ForgotLine = styled.div`
  font-size: 0.75rem;
  a { color: #0D9488; text-decoration: underline; }
`;
