// /oauth/connect-confirm?token=... — OAuth 표준 분기 2 (기존 email 매칭 시 명시 연결 동의)
//
// 흐름:
// 1. backend callback 가 email 매칭 user 발견 → confirm token 발급 + 여기로 redirect
// 2. 이 page 가 token 으로 info fetch (기존 user + Google 프로필)
// 3. 사용자 "연결" 클릭 → POST → OauthConnection 생성 + 로그인 cookie 발급 → /inbox
// 4. 사용자 "취소" 클릭 → /login
import { secondFactorPath, secondFactorToken } from '../../utils/secondFactor';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { Wrap, Card, Title, Desc, Hint, Avatar, Spinner, ErrorMsg, Actions, PrimaryBtn, SecondaryBtn,
  AccountCard, AccountBadge, AccountName, AccountEmail } from './oauthCardShell';
import { detectClientKind } from '../../services/native';

interface ConnectInfo {
  existing_user: { id: number; email: string; name: string; avatar_url: string | null };
  // 공급자 계정 정보 — 키 이름은 옛 응답 호환으로 `google` 이지만 애플일 수도 있다(provider 로 가른다).
  google: { email: string; display_name: string | null; picture: string | null };
  provider?: 'google' | 'apple';
}

const OauthConnectConfirmPage: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation('auth');
  const [sp] = useSearchParams();
  const token = sp.get('token') || '';
  const [info, setInfo] = useState<ConnectInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!token) {
      setError(t('oauth.connect.noToken', { defaultValue: '토큰 누락' }) as string);
      return;
    }
    fetch(`/api/auth/google/connect-confirm/info?token=${encodeURIComponent(token)}`)
      .then(r => r.json())
      .then(j => {
        if (j.success) setInfo(j.data);
        else setError(j.message || 'invalid_token');
      })
      .catch(e => setError(e.message));
  }, [token, t]);

  const onConnect = async () => {
    setSubmitting(true);
    setError(null);
    try {
      // ★ client_kind 를 반드시 보낸다. 안 보내면 백엔드가 'web'(30일)로 잡아,
      //   앱에서 이 경로로 만든 세션만 30일 뒤 로그아웃된다(다른 로그인 경로는 365일).
      //   2026-09-04 Fable 지적.
      const clientKind = detectClientKind();
      const r = await fetch('/api/auth/google/connect-confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Client-Kind': clientKind },
        credentials: 'include',
        body: JSON.stringify({ token, action: 'connect', client_kind: clientKind }),
      });
      const j = await r.json();
      const sf = secondFactorToken(j);   // 2단계 인증을 켠 사람 — 확인을 마친 뒤에만 연결이 저장된다
      if (sf) { window.location.replace(secondFactorPath(sf)); return; }
      if (j.success && j.data.action === 'connected') {
        // refresh_token cookie set 됨 — AuthContext mount 시 자동 로그인
        window.location.replace(j.data.next || '/inbox');
      } else {
        setError(j.message || 'failed');
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const onCancel = async () => {
    try {
      await fetch('/api/auth/google/connect-confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, action: 'cancel' }),
      });
    } catch { /* ignore */ }
    navigate('/login', { replace: true });
  };

  if (error) {
    return (
      <Wrap>
        <Card>
          <Title>{t('oauth.connect.errorTitle', { defaultValue: '연결 확인 실패' }) as string}</Title>
          <ErrorMsg>{error}</ErrorMsg>
          <PrimaryBtn type="button" onClick={() => navigate('/login')}>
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
      <Card>
        <Title>{t('oauth.connect.title', { provider: providerLabel, defaultValue: '{{provider}} 계정 연결' }) as string}</Title>
        <Desc>
          {t('oauth.connect.desc', {
            provider: providerLabel,
            defaultValue: '이 {{provider}} 계정의 이메일이 기존 PlanQ 계정과 일치해요. 연결할까요?',
          }) as string}
        </Desc>

        <ComparisonRow>
          <AccountCard>
            <AccountBadge>{t('oauth.connect.existing', { defaultValue: '기존 PlanQ 계정' }) as string}</AccountBadge>
            {info.existing_user.avatar_url && <Avatar src={info.existing_user.avatar_url} alt="" />}
            <AccountName>{info.existing_user.name}</AccountName>
            <AccountEmail>{info.existing_user.email}</AccountEmail>
          </AccountCard>

          <ConnectArrow>↔</ConnectArrow>

          <AccountCard>
            <AccountBadge $google>{providerLabel}</AccountBadge>
            {info.google.picture && <Avatar src={info.google.picture} alt="" />}
            <AccountName>{info.google.display_name || '—'}</AccountName>
            <AccountEmail>{info.google.email}</AccountEmail>
          </AccountCard>
        </ComparisonRow>

        <Hint>
          {t('oauth.connect.hint', {
            provider: providerLabel,
            defaultValue: '연결하면 이후 {{provider}}로 한 번에 로그인할 수 있어요. 기존 비밀번호도 그대로 사용할 수 있습니다.',
          }) as string}
        </Hint>

        <Actions>
          <SecondaryBtn type="button" onClick={onCancel} disabled={submitting}>
            {t('oauth.connect.cancel', { defaultValue: '취소' }) as string}
          </SecondaryBtn>
          <PrimaryBtn type="button" onClick={onConnect} disabled={submitting}>
            {submitting
              ? t('oauth.connect.connecting', { defaultValue: '연결 중...' }) as string
              : t('oauth.connect.confirm', { defaultValue: '연결하고 로그인' }) as string}
          </PrimaryBtn>
        </Actions>
      </Card>
    </Wrap>
  );
};

export default OauthConnectConfirmPage;

// ─── styled ────────────────────────────────────
const ComparisonRow = styled.div`
  display: flex; align-items: center; gap: 12px; margin: 8px 0;
  @media (max-width: 640px) { flex-direction: column; }
`;
const ConnectArrow = styled.div`font-size: 1.125rem; color: #14B8A6;`;
