// /profile/integrations — 개인 외부 연동 (Phase 1, 2026-05-26)
//
// 본인 단위 (owner_scope='user') external_connections 관리.
// 워크스페이스 설정 (admin only, /business/settings/integrations) 과 명확 분리.
//
// Phase 1 — read/list + 옛 OAuth 연결 (Google 로그인) display.
// Phase 2~: 개인 Google Calendar / Gmail / Drive 직접 등록 (옛 OAuth 인프라 재사용 + owner_scope='user')
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { startAuthRedirect, startAuthPopup } from '../../services/oauth';
import { usesSystemBrowserAuth } from '../../services/native';
import styled from 'styled-components';
import { Link, useNavigate } from 'react-router-dom';
import AutoSaveField from '../../components/Common/AutoSaveField';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import CalendarPicker from './CalendarPicker';
import PageShell from '../../components/Layout/PageShell';
import TrustNote from '../../components/Common/TrustNote';
import { Section, SectionTitle, SectionSub, Empty, ConnList, ConnRow, ConnIcon, ConnInfo, ConnTitle, ConnSub, ConnMeta, ConnActions, DangerBtn } from './integrationStyles';
import ConnectedAiAppsSection from './ConnectedAiAppsSection';
import DevConnectSection from './DevConnectSection';
import GoogleLinkNotice from './GoogleLinkNotice';
import { useAuth, apiFetch } from '../../contexts/AuthContext';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { useOauthPopupDone } from '../../hooks/useOauthPopupDone';
import { useIsClientHere } from '../../hooks/useWorkspaceCue';

interface ExternalConnection {
  id: number | string;
  owner_scope: 'workspace' | 'user';
  business_id: number;
  user_id: number | null;
  provider: string;
  auth_type: string;
  account_email: string;
  account_name: string | null;
  is_active: boolean;
  is_default: boolean;
  last_sync_at: string | null;
  created_at: string;
  // 서버 파생 — 옛 calendar.readonly 연결은 false(재동의 필요). 프론트에서 scope 를 재파싱하지 말 것.
  can_write_calendar?: boolean | null;
  // 서버 파생 권한 상태 (services/externalConnectionSerializer.permissionStatus).
  //   null = 우리가 권한 계약을 아는 provider 가 아님 → 뱃지 없음.
  permission_status?: PermissionStatus | null;
  sync_enabled?: boolean;
}

type PermissionStatus = 'ok' | 'read_only' | 'insufficient' | 'error';

interface OauthConnectionRow {
  id: number;
  provider: 'google' | 'microsoft' | 'apple';
  email: string;
  display_name: string | null;
  picture: string | null;
  connected_at: string;
  last_used_at: string | null;
}

// 개인 메일 (EmailAccount owner_user_id=me) — 외부 연동 Phase 3
interface PersonalMailRow {
  id: number;
  email: string;
  display_name: string | null;
  auth_type: string;
  is_active: boolean;
  last_sync_at: string | null;
  last_sync_error: string | null;
}

const PROVIDER_LABEL: Record<string, string> = {
  google_calendar: 'Google Calendar',
  google_drive: 'Google Drive',
  gmail: 'Gmail',
  microsoft_calendar: 'Microsoft Calendar',
  microsoft_drive: 'Microsoft OneDrive',
  outlook: 'Outlook Mail',
  apple_calendar: 'Apple Calendar',
};

const PROVIDER_ICON: Record<string, string> = {
  google_calendar: '📅',
  google_drive: '📁',
  gmail: '✉️',
  microsoft_calendar: '📅',
  microsoft_drive: '📁',
  outlook: '✉️',
  apple_calendar: '📅',
};

// Google 4색 G 로고 (브랜드 가이드라인) — 연결 버튼 공통
const GoogleIcon: React.FC = () => (
  <GoogleG viewBox="0 0 18 18" aria-hidden="true">
    <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"/>
    <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"/>
    <path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"/>
    <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"/>
  </GoogleG>
);

/**
 * 권한 상태 뱃지 + 안내 + 재연결 CTA — 캘린더·Drive 카드 공용.
 *
 * ★ 'read_only' 와 'insufficient' 를 뭉뚱그리면 안 된다.
 *   읽기 권한조차 없는 연결에 "읽기 전용" 이라 쓰면 읽기는 된다는 거짓 안내가 된다.
 */
const PermissionNotice: React.FC<{
  provider: string;
  status: PermissionStatus;
  onReconnect: () => void;
  busy: boolean;
}> = ({ provider, status, onReconnect, busy }) => {
  const { t } = useTranslation('profile');
  if (status === 'ok') return null;
  // Google 동의 화면에서 사용자가 체크해야 하는 **항목 이름**. "scope"·"403" 같은 개발 용어는 쓰지 않는다.
  const itemLabel = provider === 'google_drive'
    ? t('integrations.permItemDrive', { defaultValue: 'Google Drive' }) as string
    : t('integrations.permItemCalendar', { defaultValue: '캘린더' }) as string;
  const message = status === 'read_only'
    ? t('integrations.permReadOnly', { defaultValue: '지금은 일정을 가져오기만 해요. PlanQ 일정을 올리려면 다시 연결할 때 “캘린더” 항목을 체크해 주세요.' }) as string
    : status === 'insufficient'
      ? t('integrations.permInsufficient', { defaultValue: '연결은 됐지만 필요한 권한을 받지 못했어요. 다시 연결하면서 Google 동의 화면의 “{{item}}” 항목을 체크해 주세요.', item: itemLabel }) as string
      : t('integrations.permError', { defaultValue: '연결이 만료되었거나 취소됐어요. 다시 연결해 주세요.' }) as string;
  return (
    <ReconnectHint>
      <span>{message}</span>
      <LinkBtnInline type="button" onClick={onReconnect} disabled={busy}>
        {busy
          ? t('integrations.connecting', { defaultValue: '연결 중…' }) as string
          : t('integrations.reconnect', { defaultValue: '다시 연결' }) as string}
      </LinkBtnInline>
    </ReconnectHint>
  );
};

// 카드 우측 상태 뱃지 — 워크스페이스 카드(StorageSettings)와 같은 톤.
const PermissionBadge: React.FC<{ status: PermissionStatus }> = ({ status }) => {
  const { t } = useTranslation('profile');
  if (status === 'ok') return <PermBadge $kind="ok">{t('integrations.permBadgeOk', { defaultValue: '정상' }) as string}</PermBadge>;
  if (status === 'read_only') return <PermBadge $kind="warn">{t('integrations.permBadgeReadOnly', { defaultValue: '읽기 전용' }) as string}</PermBadge>;
  if (status === 'insufficient') return <PermBadge $kind="bad">{t('integrations.permBadgeInsufficient', { defaultValue: '권한 부족' }) as string}</PermBadge>;
  return <PermBadge $kind="bad">{t('integrations.permBadgeError', { defaultValue: '연결 오류' }) as string}</PermBadge>;
};

const ProfileIntegrationsPage: React.FC = () => {
  const { t } = useTranslation('profile');
  const navigate = useNavigate();
  const { formatDate, formatDateTime } = useTimeFormat();
  const { user } = useAuth();
  const isClient = useIsClientHere();   // AI 앱 연결은 직원만(서버 canConnect) — 고객에게 빈 칸을 보이지 않는다(D124)
  const businessId = user?.business_id ? Number(user.business_id) : null;
  const [personalConns, setPersonalConns] = useState<ExternalConnection[]>([]);
  const [oauthConns, setOauthConns] = useState<OauthConnectionRow[]>([]);
  const [personalMail, setPersonalMail] = useState<PersonalMailRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [r1, r2, r3] = await Promise.all([
        apiFetch(`/api/me/external-connections${businessId ? `?business_id=${businessId}` : ''}`).then(r => r.json()),
        apiFetch('/api/auth/oauth-connections').then(r => r.json()),
        businessId ? apiFetch(`/api/me/email-accounts?business_id=${businessId}`).then(r => r.json()) : Promise.resolve({ success: false }),
      ]);
      if (r1.success) setPersonalConns(r1.data);
      if (r2.success) setOauthConns(r2.data);
      if (r3.success) setPersonalMail(r3.data);
    } catch (_) { /* skip */ } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => { load(); }, [load]);

  // 연결 해제는 묻고 한다(0-J) — 로그인 수단·파일 저장소가 끊긴다.
  const [disconnectAsk, setDisconnectAsk] = useState<{ kind: 'oauth' | 'personal'; id: number; label: string } | null>(null);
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

  // N+75-C — Google 연결 시작 (Settings 에서 신규 추가). backend POST /initiate → auth_url 받아 같은 창 redirect.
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

  // ── 개인 외부 자원 연결 (캘린더 등) — popup OAuth (owner_scope='user') ──
  const [connProvider, setConnProvider] = useState<string | null>(null);
  // «캘린더 목록 보기» 추가 권한은 components/Calendar/GoogleCalendarListConsent 가 묻는다(Q calendar 와 한 벌).
  const connectPersonal = useCallback(async (provider: string) => {
    if (!businessId || connProvider) return;
    setConnProvider(provider);
    setErrorMsg(null);
    try {
      const r = await apiFetch('/api/me/oauth/google/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // #125a — 네이티브면 콜백이 HTML(창 멈춤) 대신 앱 딥링크로 복귀하도록 서버에 알린다
        body: JSON.stringify({ provider, business_id: businessId, client: usesSystemBrowserAuth() ? 'native' : 'web' }),
      });
      const j = await r.json();
      if (!j.success || !j.data?.auth_url) {
        setErrorMsg(j.message || (t('integrations.connectFailed2', { defaultValue: '연결 시작에 실패했어요' }) as string));
        setConnProvider(null);
        return;
      }
      // 웹: 팝업 + postMessage. 네이티브: 시스템 브라우저 → 완료는 planq:oauth-connected 이벤트로(§6.8).
      const popup = await startAuthPopup(j.data.auth_url, 'planq-personal-oauth', 'width=520,height=660');
      if (!usesSystemBrowserAuth() && !popup) {
        setErrorMsg(t('integrations.popupBlocked', { defaultValue: '팝업이 차단되었어요. 브라우저에서 팝업을 허용해 주세요.' }) as string);
        setConnProvider(null);
      }
    } catch (e) {
      setErrorMsg((e as Error).message);
      setConnProvider(null);
    }
  }, [businessId, connProvider, t]);

  // popup 콜백 완료 → 신호 세 길(postMessage·BroadcastChannel·storage) + 네이티브 앱 복귀를 한 훅으로(hooks/useOauthPopupDone).
  //   예전엔 postMessage 만 들어 구글 경유로 opener 가 끊기면 영영 못 받았다(«고른 뒤 화면이 안 바뀐다», 2026-10-12).
  useOauthPopupDone({
    types: ['personal:connected'],
    onDone: (p) => {
      setConnProvider(null);
      if (p.ok) load();
      else setErrorMsg(t('integrations.connectFailed2', { defaultValue: '연결에 실패했어요. 다시 시도해 주세요.' }) as string);
    },
    onDismiss: () => setConnProvider(null),
  });

  // 개인 캘린더 쓰기 동기화 on/off — 연결(is_active)은 유지, 밀어넣기만 멈춘다.
  // ★ 2026-09-09 — 자동저장 ✓ 를 붙인다. 래퍼가 onSave 를 부르므로 컨트롤이 저장까지 하면
  //   두 번 나간다 → flip(화면만) / persistSync(저장) 로 가른다. 최신값은 ref 로 읽는다.
  const personalConnsRef = useRef<typeof personalConns>([]);
  personalConnsRef.current = personalConns;
  const flipPersonalSync = (id: number | string) => {
    if (typeof id === 'string') return;
    setErrorMsg(null);
    // 낙관적 반영 — 실패하면 load() 가 서버 값으로 되돌린다(거짓 성공 방지).
    setPersonalConns(prev => prev.map(c => (c.id === id ? { ...c, sync_enabled: c.sync_enabled === false } : c)));
  };
  const persistPersonalSync = async (id: number | string) => {
    if (typeof id === 'string') return;
    const cur = personalConnsRef.current.find(c => c.id === id);
    if (!cur) return;
    const next = cur.sync_enabled !== false;
    try {
      const r = await apiFetch(`/api/me/external-connections/${id}/sync`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sync_enabled: next }),
      });
      if (!r.ok) throw new Error('sync_toggle_failed');
    } catch (e) {
      setErrorMsg((e as Error).message);
      await load();
      throw e;                       // 던져야 래퍼가 ! 를 띄운다
    }
  };

  const onDisconnectPersonal = async (id: number | string) => {
    if (typeof id === 'string') return;  // legacy 표시 row
    setErrorMsg(null);
    try {
      const r = await apiFetch(`/api/me/external-connections/${id}`, { method: 'DELETE' });
      if (!r.ok) { const j = await r.json().catch(() => ({})); setErrorMsg(j?.message || (t('integrations.disconnectFailed', { defaultValue: '해제 실패' }) as string)); return; }  // 실패 표면화(onDisconnectOauth 미러)
      await load();
    } catch (e) { setErrorMsg((e as Error).message); }
  };

  // 개인 메일 추가·재연결·해제는 "내 메일 계정"(EmailAccountSettings scope=personal) 단일 화면에서
  //   처리 — 여기(내 외부 연동)는 읽기전용 요약 + 관리 링크만. (중복 관리 표면 제거)

  return (
    <PageShell title={t('integrations.title', '내 외부 연동') as string}>
      {/* 운영 #53 — 개인 vs 팀 연동 정의를 명확히 (사용자 "헷갈려: 개인만? 모두 연동 후 개인뷰?") */}
      <IntroCard>
        <IntroLine>
          <IntroDot $tone="personal" />
          <span>{t('integrations.defPersonal', { defaultValue: '여기서 연결하는 건 나만 보는 내 개인 계정이에요. 같은 워크스페이스 동료에게는 보이지 않아요. (예: 개인 Gmail 을 연결하면 그 메일은 Q mail 에서 나에게만, 회사 메일과 분리 표시)' }) as string}</span>
        </IntroLine>
        <IntroLine>
          <IntroDot $tone="team" />
          <span>{t('integrations.defTeam', { defaultValue: '회사가 함께 쓰는 공용 연동(회사 Google Drive·공용 캘린더·대표 메일)은 모든 멤버가 공유하며, 아래 회사 설정에서 관리해요.' }) as string}</span>
        </IntroLine>
        <TrustNote spot="integrations" />
      </IntroCard>
      {errorMsg && <ErrorBanner>{errorMsg}</ErrorBanner>}
      {!loading && <GoogleLinkNotice hasGoogle={oauthConns.some(c => c.provider === 'google')} />}

      {/* ─── 로그인 (OauthConnection) ─── */}
      <Section>
        <SectionTitle>{t('integrations.login', '로그인') as string}</SectionTitle>
        <SectionSub>{t('integrations.loginSub', 'PlanQ 에 로그인할 때 사용하는 외부 계정') as string}</SectionSub>
        {oauthConns.length === 0 ? (
          <Empty>
            <span>{t('integrations.loginEmpty2', { defaultValue: '연결된 로그인 계정이 없어요.' }) as string}</span>
            <ConnectGoogleBtn type="button" onClick={onConnectGoogle} disabled={connectBusy}>
              <GoogleG viewBox="0 0 18 18" aria-hidden="true">
                <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"/>
                <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"/>
                <path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"/>
                <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"/>
              </GoogleG>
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
                  <DangerBtn type="button" onClick={() => setDisconnectAsk({ kind: 'oauth', id: c.id, label: c.email || c.provider })}>
                    {t('integrations.disconnect', '해제') as string}
                  </DangerBtn>
                </ConnActions>
              </ConnRow>
            ))}
            {/* N+75-C — 추가 provider (Microsoft) 안내 + 같은 google 다른 계정 추가는 향후 */}
            {!oauthConns.some(c => c.provider === 'google') && (
              <ConnectGoogleBtn type="button" onClick={onConnectGoogle} disabled={connectBusy}>
                <GoogleG viewBox="0 0 18 18" aria-hidden="true">
                  <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"/>
                  <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"/>
                  <path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"/>
                  <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"/>
                </GoogleG>
                {connectBusy
                  ? t('integrations.connectingGoogle', { defaultValue: '연결 중…' }) as string
                  : t('integrations.connectGoogle', { defaultValue: 'Google 계정 연결' }) as string}
              </ConnectGoogleBtn>
            )}
          </ConnList>
        )}
      </Section>

      {/* ─── 개인 캘린더 ─── */}
      <Section>
        <SectionTitle>{t('integrations.calendar', '캘린더') as string}</SectionTitle>
        <SectionSub>{t('integrations.calendarSub2') as string}</SectionSub>
        {personalConns.filter(c => ['google_calendar', 'microsoft_calendar', 'apple_calendar'].includes(c.provider)).length === 0 ? (
          <Empty>
            <span>{t('integrations.calendarEmpty', '연결된 개인 캘린더가 없어요') as string}</span>
            <ConnectGoogleBtn type="button" onClick={() => connectPersonal('google_calendar')} disabled={connProvider === 'google_calendar'}>
              <GoogleIcon />
              {connProvider === 'google_calendar'
                ? t('integrations.connecting', { defaultValue: '연결 중…' }) as string
                : t('integrations.connectCalendar', { defaultValue: 'Google Calendar 연결' }) as string}
            </ConnectGoogleBtn>
          </Empty>
        ) : (
          <ConnList>
            {personalConns.filter(c => ['google_calendar', 'microsoft_calendar', 'apple_calendar'].includes(c.provider)).map(c => (
              <ConnRow key={c.id}>
                <ConnIcon>{PROVIDER_ICON[c.provider] || '📅'}</ConnIcon>
                <ConnInfo>
                  <ConnTitle>{PROVIDER_LABEL[c.provider]}</ConnTitle>
                  <ConnSub>{c.account_email}</ConnSub>
                  {/* 권한 상태는 서버 파생 단일 원천.
                      토글을 숨기는 기준은 "상태가 나쁨" 이 아니라 **권한이 없음** 이다 —
                      read_only·insufficient 는 켜도 조용히 실패하니 감추고,
                      error 는 권한 자체는 있으므로(토큰만 죽음) 토글을 그대로 둔다. 있던 조작을 뺏지 않는다. */}
                  {c.permission_status && c.permission_status !== 'ok' && (
                    <PermissionNotice
                      provider={c.provider}
                      status={c.permission_status}
                      onReconnect={() => connectPersonal('google_calendar')}
                      busy={connProvider === 'google_calendar'}
                    />
                  )}
                  {/* ★ 네이티브 체크박스였다 — ✓ 뱃지(22px)가 13px 컨트롤을 덮는다.
                      근태 설정과 같은 표준 스위치로 바꾸고 그 옆에 뱃지를 둔다.
                      ★ 이 주석을 아래 `&& (` **안쪽**에 두면 표현식이 둘이 되어 빌드가 깨진다
                        (JSX 주석도 표현식이다 — 2026-09-09 실제로 깨뜨렸다). */}
                  {(!c.permission_status || c.permission_status === 'ok' || c.permission_status === 'error') && (
                    <SyncToggle>
                      <AutoSaveField type="toggle" onSave={() => persistPersonalSync(c.id)}>
                        <SyncSwitch
                          type="button" role="switch"
                          aria-checked={c.sync_enabled !== false}
                          aria-label={t('integrations.calendarSyncOn') as string}
                          $on={c.sync_enabled !== false}
                          onClick={() => flipPersonalSync(c.id)}
                        >
                          <SyncTrack $on={c.sync_enabled !== false}>
                            <SyncKnob $on={c.sync_enabled !== false} />
                          </SyncTrack>
                        </SyncSwitch>
                      </AutoSaveField>
                      <span>{t('integrations.calendarSyncOn') as string}</span>
                    </SyncToggle>
                  )}
                  {/* 어느 구글 캘린더에 올릴지(2026-10-07 Fable B 판정 8) — 쓰기 권한이 있는 연결만 */}
                  {c.provider === 'google_calendar' && (!c.permission_status || c.permission_status === 'ok') && (
                    <CalendarPicker connectionId={c.id} businessId={businessId} />
                  )}
                </ConnInfo>
                <ConnActions>
                  {c.permission_status && <PermissionBadge status={c.permission_status} />}
                  <DangerBtn type="button" onClick={() => { if (typeof c.id === 'number') setDisconnectAsk({ kind: 'personal', id: c.id, label: c.account_email || c.provider }); }}>{t('integrations.disconnect', '해제') as string}</DangerBtn>
                </ConnActions>
              </ConnRow>
            ))}
          </ConnList>
        )}
      </Section>

      {/* ─── 개인 메일 (읽기전용 요약 + 관리 링크. 추가/편집/해제는 "내 메일 계정" 화면에서 —
             Gmail·네이버·다음·회사메일 등 아무 메일이나 앱 비밀번호로 연결 가능) ─── */}
      <Section>
        <SectionTitle>{t('integrations.mail', '메일') as string}</SectionTitle>
        <SectionSub>{t('integrations.mailSub2', { defaultValue: 'Gmail·네이버·다음·회사 메일 등 아무 메일이나 연결해 Q mail 인박스에서 받을 수 있어요 (본인만 보임). 추가·재연결은 "내 메일 계정"에서 해요.' }) as string}</SectionSub>
        {personalMail.length === 0 ? (
          <Empty>
            <span>{t('integrations.mailEmpty', '연결된 개인 메일이 없어요') as string}</span>
            <MailManageLink to="/business/settings/mail-accounts?scope=personal">
              {t('integrations.manageMail', { defaultValue: '메일 계정 연결' }) as string} →
            </MailManageLink>
          </Empty>
        ) : (
          <ConnList>
            {personalMail.map(m => (
              <ConnRow key={m.id}>
                <ConnIcon>✉️</ConnIcon>
                <ConnInfo>
                  <ConnTitle>{m.auth_type === 'google_oauth' ? 'Gmail' : (m.email?.split('@')[1] || t('integrations.mailAccount', { defaultValue: '메일 계정' }) as string)}</ConnTitle>
                  <ConnSub>{m.email}</ConnSub>
                  {m.last_sync_error
                    ? <ConnMeta style={{ color: '#B91C1C' }}>{t('integrations.mailSyncError', { defaultValue: '동기화 오류 — 재연결이 필요할 수 있어요' }) as string}</ConnMeta>
                    : m.last_sync_at && <ConnMeta>{t('integrations.lastSync', { defaultValue: '최근 동기화: {{date}}', date: formatDateTime(m.last_sync_at) }) as string}</ConnMeta>}
                </ConnInfo>
              </ConnRow>
            ))}
            <MailManageLink to="/business/settings/mail-accounts?scope=personal">
              {t('integrations.manageMailMore', { defaultValue: '메일 계정 관리 · 추가' }) as string} →
            </MailManageLink>
          </ConnList>
        )}
      </Section>

      {/* ─── 연결된 AI 앱 (#439) — ChatGPT·Claude 에 준 연결 보기·끊기 ─── */}
      {businessId && !isClient && <ConnectedAiAppsSection businessId={businessId} />}
      {/* 같은 주소를 다른 프로그램·개발에서 쓰는 법 */}
      {businessId && <DevConnectSection />}

      {/* ─── 개인 Drive (옵션) ─── */}
      <Section>
        <SectionTitle>{t('integrations.drive', '내 Drive') as string}</SectionTitle>
        <SectionSub>{t('integrations.driveSub', '내 Google Drive 파일을 골라 PlanQ 에 가져옵니다. PlanQ 가 내 Drive 에 저장하지는 않아요.') as string}</SectionSub>
        {personalConns.filter(c => c.provider === 'google_drive').length === 0 ? (
          <Empty>
            <span>{t('integrations.driveEmpty', '연결된 개인 파일 저장소가 없어요') as string}</span>
            <ConnectGoogleBtn type="button" onClick={() => connectPersonal('google_drive')} disabled={connProvider === 'google_drive'}>
              <GoogleIcon />
              {connProvider === 'google_drive'
                ? t('integrations.connecting', { defaultValue: '연결 중…' }) as string
                : t('integrations.connectDrive', { defaultValue: '내 Drive 연결' }) as string}
            </ConnectGoogleBtn>
          </Empty>
        ) : (
          <ConnList>
            {personalConns.filter(c => c.provider === 'google_drive').map(c => (
              <ConnRow key={c.id}>
                <ConnIcon>{PROVIDER_ICON[c.provider] || '📁'}</ConnIcon>
                <ConnInfo>
                  <ConnTitle>{PROVIDER_LABEL[c.provider]}</ConnTitle>
                  <ConnSub>{c.account_email}</ConnSub>
                  {/* Drive 도 권한이 빠진 채 저장될 수 있다 — 캘린더만 보던 옛 화면은 이걸 "정상" 으로 보여줬다 */}
                  {c.permission_status && c.permission_status !== 'ok' && (
                    <PermissionNotice
                      provider={c.provider}
                      status={c.permission_status}
                      onReconnect={() => connectPersonal('google_drive')}
                      busy={connProvider === 'google_drive'}
                    />
                  )}
                </ConnInfo>
                <ConnActions>
                  {c.permission_status && <PermissionBadge status={c.permission_status} />}
                  <DangerBtn type="button" onClick={() => { if (typeof c.id === 'number') setDisconnectAsk({ kind: 'personal', id: c.id, label: c.account_email || c.provider }); }}>{t('integrations.disconnect', '해제') as string}</DangerBtn>
                </ConnActions>
              </ConnRow>
            ))}
          </ConnList>
        )}
      </Section>

      <DividerBox>
        {/* 회사 외부 연동 = 설정 › 파일·외부 연동(/business/settings/storage). 예전엔 회사 메일함으로 보내
            "외부 연동인데 메일 설정으로 간다" 로 읽혔다(2026-10-12 Irene). 버튼 글자도 착지 화면 이름과 맞춘다. */}
        <DividerText>{t('integrations.workspaceLink', '회사 공용 외부 연동 (Google Drive · Google Calendar 등) 은 회사 설정에서 관리해요') as string}</DividerText>
        <DividerBtn type="button" onClick={() => navigate('/business/settings/storage')}>
          {t('integrations.gotoWorkspace', '회사 외부 연동으로') as string} →
        </DividerBtn>
      </DividerBox>

      {loading && <Loading>{t('integrations.loading', '로드 중...') as string}</Loading>}
      <ConfirmDialog
        isOpen={!!disconnectAsk}
        title={t('integrations.disconnectConfirmTitle', { defaultValue: '연결을 해제할까요?' }) as string}
        message={(disconnectAsk?.kind === 'oauth'
          ? t('integrations.disconnectConfirmLogin', { label: disconnectAsk?.label || '', defaultValue: '«{{label}}» 로 더 이상 로그인할 수 없습니다.' })
          : t('integrations.disconnectConfirmPersonal', { label: disconnectAsk?.label || '', defaultValue: '«{{label}}» 연결이 끊깁니다. 다시 쓰려면 새로 연결해야 합니다.' })) as string}
        confirmText={t('integrations.disconnect', '해제') as string}
        cancelText={t('integrations.cancel', { defaultValue: '취소' }) as string}
        variant="danger"
        onClose={() => setDisconnectAsk(null)}
        onConfirm={() => {
          const a = disconnectAsk; setDisconnectAsk(null);
          if (!a) return;
          if (a.kind === 'oauth') void onDisconnectOauth(a.id).catch(() => { /* 화면이 이미 이유를 보인다 */ });
          else void onDisconnectPersonal(a.id);
        }}
      />
    </PageShell>
  );
};

export default ProfileIntegrationsPage;

// ─── styled ────────────────────────────────────
// 운영 #53 — 개인 vs 팀 연동 정의 카드
const IntroCard = styled.div`
  display: flex; flex-direction: column; gap: 10px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 12px;
  padding: 14px 16px; margin: 0 0 20px;
`;
const IntroLine = styled.div`
  display: flex; align-items: flex-start; gap: 8px;
  font-size: 0.8125rem; color: #334155; line-height: 1.55;
`;
const IntroDot = styled.span<{ $tone: 'personal' | 'team' }>`
  flex-shrink: 0; width: 8px; height: 8px; border-radius: 50%; margin-top: 6px;
  background: ${p => p.$tone === 'personal' ? '#14B8A6' : '#94A3B8'};
`;
const ErrorBanner = styled.div`
  padding: 10px 14px; margin-bottom: 16px;
  background: #FEF2F2; border: 1px solid #FECACA; border-radius: 8px;
  color: #B91C1C; font-size: 0.8125rem;
`;
const SyncToggle = styled.div`display:inline-flex;align-items:center;gap:6px;margin-top:4px;font-size:0.75rem;color:#475569;`;
// 표준 스위치 — 누르는 상자 36×36(규격), 보이는 트랙 36×20. 근태 설정과 같은 모양.
const SyncSwitch = styled.button<{ $on: boolean }>`
  width:36px;height:36px;flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;
  border:none;background:transparent;cursor:pointer;padding:0;
  &:focus-visible{outline:2px solid #14B8A6;outline-offset:2px;border-radius:8px;}
`;
const SyncTrack = styled.span<{ $on: boolean }>`
  display:block;width:36px;height:20px;border-radius:999px;
  background:${(p)=>(p.$on?'#14B8A6':'#CBD5E1')};transition:background .15s;
`;
const SyncKnob = styled.span<{ $on: boolean }>`
  display:block;width:16px;height:16px;border-radius:50%;margin-top:2px;background:#FFF;
  box-shadow:0 1px 2px rgba(15,23,42,.2);
  transform:translateX(${(p)=>(p.$on?'18px':'2px')});transition:transform .15s;
`;
const ReconnectHint = styled.div`display:flex;align-items:center;gap:6px;margin-top:4px;font-size:0.75rem;color:#B45309;flex-wrap:wrap;`;
const LinkBtnInline = styled.button`background:none;border:none;padding:0;font-size:0.75rem;font-weight:600;color:#0F766E;cursor:pointer;text-decoration:underline;&:hover{color:#134E4A;}&:disabled{color:#94A3B8;cursor:default;text-decoration:none;}`;
// 권한 상태 뱃지 — StorageSettings 의 StatusBadge 와 같은 형태(높이·radius·타이포).
const PermBadge = styled.span<{ $kind: 'ok' | 'warn' | 'bad' }>`
  flex-shrink: 0;
  padding: 3px 8px; border-radius: 999px;
  font-size: 0.6875rem; font-weight: 700; white-space: nowrap;
  ${({ $kind }) => $kind === 'ok'
    ? 'background:#ECFDF5;color:#047857;'
    : $kind === 'warn'
      ? 'background:#FFFBEB;color:#B45309;'
      : 'background:#FEF2F2;color:#B91C1C;'}
`;
// N+75-C — Google 연결 버튼 (Empty / ConnList 둘 다 사용). Google 브랜드 가이드라인 정합.
const ConnectGoogleBtn = styled.button`
  display: inline-flex; align-items: center; gap: 10px;
  height: 40px; padding: 0 16px;
  background: #FFFFFF; color: #1F1F1F;
  border: 1px solid #DADCE0; border-radius: 8px;
  font-size: 0.875rem; font-weight: 500;
  cursor: pointer;
  transition: background 0.12s, border-color 0.12s, box-shadow 0.12s;
  &:hover:not(:disabled) {
    background: #F8FAFC; border-color: #CBD5E1;
    box-shadow: 0 1px 2px rgba(0,0,0,0.06);
  }
  &:disabled { opacity: 0.6; cursor: wait; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;
const GoogleG = styled.svg`
  width: 16px; height: 16px;
  flex-shrink: 0;
`;
const DividerBox = styled.div`
  margin-top: 24px; padding: 16px 18px;
  background: #F0FDFA; border: 1px solid #5EEAD4; border-radius: 10px;
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  @media (max-width: 640px) { flex-direction: column; align-items: stretch; }
`;
const DividerText = styled.div`font-size: 0.75rem; color: #0F766E; line-height: 1.5;`;
const DividerBtn = styled.button`
  height: 32px; padding: 0 14px;
  background: #14B8A6; color: #FFFFFF;
  border: none; border-radius: 8px;
  font-size: 0.75rem; font-weight: 600;
  cursor: pointer; white-space: nowrap;
  &:hover { background: #0D9488; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;
const MailManageLink = styled(Link)`
  display: inline-flex; align-items: center; gap: 4px;
  height: 34px; padding: 0 14px;
  background: #14B8A6; color: #FFFFFF;
  border-radius: 8px; font-size: 0.8125rem; font-weight: 600;
  text-decoration: none; white-space: nowrap; align-self: flex-start;
  &:hover { background: #0D9488; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;
const Loading = styled.div`padding: 40px; text-align: center; color: #94A3B8;`;
