// 로그인에 쓰는 외부 계정(구글·애플) — 연결·해제 한 벌. «보안» 화면(켜진 사람)과 «내 외부 연동»(꺼진 사람)이 같이 쓴다.
import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import { startAuthRedirect } from '../../services/oauth';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import GoogleLinkNotice from './GoogleLinkNotice';
import { ConnectGoogleBtn, GoogleIcon } from './GoogleConnectButton';
import { Section, SectionTitle, SectionSub, Empty, ConnList, ConnRow, ConnIcon, ConnInfo, ConnTitle, ConnSub, ConnMeta, ConnActions, DangerBtn } from './integrationStyles';

interface OauthConnectionRow {
  id: number;
  provider: 'google' | 'microsoft' | 'apple';
  email: string;
  display_name: string | null;
  picture: string | null;
  connected_at: string;
  last_used_at: string | null;
}


const OauthLoginSection: React.FC<{ title?: string }> = ({ title }) => {
  const { t } = useTranslation('profile');
  const { formatDate } = useTimeFormat();
  const [oauthConns, setOauthConns] = useState<OauthConnectionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ id: number; label: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const j = await apiFetch('/api/auth/oauth-connections').then(r => r.json());
      if (j.success) setOauthConns(j.data);
    } catch { /* 아래에서 다시 시도할 수 있다 */ } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const onDisconnectOauth = async (id: number) => {
    setErrorMsg(null);
    try {
      const r = await apiFetch(`/api/auth/oauth-connections/${id}`, { method: 'DELETE' });
      const j = await r.json();
      if (!j.success) {
        // backend 의 lockout 방어 메시지를 사용자 친화 한글로
        const friendlyMap: Record<string, string> = {
          cannot_remove_last_oauth_method_set_password_first:
            t('integrations.disconnectLockoutWarn', { defaultValue: '비밀번호가 설정되지 않아 마지막 로그인 수단을 해제할 수 없어요. 먼저 프로필에서 비밀번호를 설정해주세요.' }) as string,
        };
        setErrorMsg(friendlyMap[j.message] || j.message || (t('integrations.disconnectFailed', { defaultValue: '해제 실패' }) as string));
        return;
      }
      await load();
    } catch (e) {
      setErrorMsg((e as Error).message);
    }
  };

  const [connectBusy, setConnectBusy] = useState(false);
  const onConnectGoogle = async () => {
    if (connectBusy) return;
    setConnectBusy(true);
    setErrorMsg(null);
    try {
      const r = await apiFetch('/api/auth/oauth-connections/google/initiate', { method: 'POST' });
      const j = await r.json();
      if (!j.success || !j.data?.auth_url) {
        setErrorMsg(j.message || (t('integrations.connectFailed', { defaultValue: 'Google 연결 시작 실패' }) as string));
        setConnectBusy(false);
        return;
      }
      // Google OAuth redirect — 웹은 같은 탭, 네이티브는 시스템 브라우저(§6.8). callback 완료 시 복귀.
      startAuthRedirect(j.data.auth_url);
    } catch (e) {
      setErrorMsg((e as Error).message);
      setConnectBusy(false);
    }
  };

  if (loading) return null;
  return (
    <>
      {errorMsg && <Err role="alert">{errorMsg}</Err>}
      <GoogleLinkNotice hasGoogle={oauthConns.some(c => c.provider === 'google')} />
      <Section>
        <SectionTitle>{title || t('integrations.login', '로그인') as string}</SectionTitle>
        <SectionSub>{t('integrations.loginSub', 'PlanQ 에 로그인할 때 사용하는 외부 계정') as string}</SectionSub>
        {oauthConns.length === 0 ? (
          <Empty>
            <span>{t('integrations.loginEmpty2', { defaultValue: '연결된 로그인 계정이 없어요.' }) as string}</span>
            <ConnectGoogleBtn type="button" onClick={onConnectGoogle} disabled={connectBusy}>
              <GoogleIcon />
              {connectBusy
                ? t('integrations.connectingGoogle', { defaultValue: '연결 중…' }) as string
                : t('integrations.connectGoogle', { defaultValue: 'Google 계정 연결' }) as string}
            </ConnectGoogleBtn>
          </Empty>
        ) : (
          <ConnList>
            {oauthConns.map(c => (
              <ConnRow key={`oauth-${c.id}`}>
                <ConnIcon>{c.provider === 'microsoft' ? '🪟' : '🔐'}</ConnIcon>
                <ConnInfo>
                  <ConnTitle>{c.provider === 'google' ? 'Google' : c.provider === 'apple' ? 'Apple' : 'Microsoft'}</ConnTitle>
                  <ConnSub>{c.email}{c.display_name && ` · ${c.display_name}`}</ConnSub>
                  <ConnMeta>{t('integrations.connectedAt', '연결: {{date}}', { date: formatDate(c.connected_at) }) as string}</ConnMeta>
                </ConnInfo>
                <ConnActions>
                  <DangerBtn type="button" onClick={() => setAsk({ id: c.id, label: c.email || c.provider })}>
                    {t('integrations.disconnect', '해제') as string}
                  </DangerBtn>
                </ConnActions>
              </ConnRow>
            ))}
            {/* N+75-C — 추가 provider (Microsoft) 안내 + 같은 google 다른 계정 추가는 향후 */}
            {!oauthConns.some(c => c.provider === 'google') && (
              <ConnectGoogleBtn type="button" onClick={onConnectGoogle} disabled={connectBusy}>
                <GoogleIcon />
                {connectBusy
                  ? t('integrations.connectingGoogle', { defaultValue: '연결 중…' }) as string
                  : t('integrations.connectGoogle', { defaultValue: 'Google 계정 연결' }) as string}
              </ConnectGoogleBtn>
            )}
          </ConnList>
        )}
      </Section>
      <ConfirmDialog
        isOpen={!!ask}
        title={t('integrations.disconnectConfirmTitle', { defaultValue: '연결을 해제할까요?' }) as string}
        message={t('integrations.disconnectConfirmLogin', { label: ask?.label || '', defaultValue: '«{{label}}» 로 더 이상 로그인할 수 없습니다.' }) as string}
        confirmText={t('integrations.disconnect', '해제') as string}
        cancelText={t('integrations.cancel', { defaultValue: '취소' }) as string}
        variant="danger"
        onClose={() => setAsk(null)}
        onConfirm={() => { const a = ask; setAsk(null); if (a) void onDisconnectOauth(a.id); }}
      />
    </>
  );
};

export default OauthLoginSection;

const Err = styled.div`
  padding: 10px 14px; margin-bottom: 16px; border-radius: 8px; font-size: 0.8125rem; line-height: 1.5;
  background: #FEF2F2; border: 1px solid #FECACA; color: #B91C1C;
`;
