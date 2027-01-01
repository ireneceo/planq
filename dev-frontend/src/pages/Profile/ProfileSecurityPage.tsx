// /profile/security — 내 계정 > 보안 (docs/ACCOUNT_SECURITY_DESIGN.md 2-6)
//   로그인 방법(이메일·비밀번호·구글·애플) · 2단계 인증 · 예비 이메일 둘 · 계정 되찾기 확인 · 로그인된 기기 · 최근 보안 기록. 켜진 사람만 메뉴가 보이고 서버가 404 로 다시 막는다.
import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import PageShell from '../../components/Layout/PageShell';
import ActionButton from '../../components/Common/ActionButton';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { useAuth, apiFetch, adoptAccessToken, type User } from '../../contexts/AuthContext';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { Section, SectionTitle, SectionSub, Empty, ConnList, ConnRow, ConnInfo, ConnTitle, ConnMeta, ConnActions, DangerBtn } from './integrationStyles';
import OauthLoginSection from './OauthLoginSection';
import TwoFactorSection from './TwoFactorSection';
import BackupEmailsSection from './BackupEmailsSection';
import RecoveryAsksSection from './RecoveryAsksSection';
import type { BackupEmail, OwnRecovery, RecoveryAsk, TwoFactor } from './securityApi';
import EmailChangeModal from './EmailChangeModal';
import PasswordChangeModal from './PasswordChangeModal';

interface DeviceLabel { kind: string; os: string | null; browser: string | null }
interface Device extends DeviceLabel { id: number; country: string | null; login_method: string | null; first_seen_at: string; last_seen_at: string; current: boolean }
interface Legacy { client_kind: string; count: number; last_seen_at: string }
interface Overview { email: string; email_verified: boolean; has_password: boolean; two_factor: TwoFactor; backup_emails: BackupEmail[]; recovery_asks: RecoveryAsk[]; recovery: OwnRecovery | null }
interface LogRow { id: number; action: string; at: string; method: string | null; new_device: boolean; device: DeviceLabel | null }
type Ask = { kind: 'device'; device: Device } | { kind: 'legacy'; legacy: Legacy } | { kind: 'others' };

const KINDS = ['web', 'pwa', 'ios', 'android', 'desktop'];

const ProfileSecurityPage: React.FC = () => {
  const { t, i18n } = useTranslation('profile');
  const { user, updateUser } = useAuth();
  const { formatDateTime } = useTimeFormat();
  const [ov, setOv] = useState<Overview | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [legacy, setLegacy] = useState<Legacy[]>([]);
  const [log, setLog] = useState<LogRow[]>([]);
  const [logTotal, setLogTotal] = useState(0);
  const [failed, setFailed] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const on = !!user?.account_security;

  const load = useCallback(async () => {
    if (!on) return;
    try {
      const [a, b, c] = await Promise.all(['/api/auth/security', '/api/auth/security/devices', '/api/auth/security/log?limit=20']
        .map((u) => apiFetch(u).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })));
      setOv(a.data); setDevices(b.data.devices); setLegacy(b.data.legacy); setLog(c.data); setLogTotal(c.pagination?.total || 0); setFailed(false);
    } catch { setFailed(true); }
  }, [on]);
  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(load);

  const moreLog = async () => {
    const r = await apiFetch(`/api/auth/security/log?limit=20&offset=${log.length}`).catch(() => null);
    const j = r?.ok ? await r.json() : null;
    if (j) setLog((p) => [...p, ...(j.data as LogRow[]).filter((x) => !p.some((y) => y.id === x.id))]);
  };

  const kindName = (k: string) => t(`security.kind.${KINDS.includes(k) ? k : 'web'}`) as string;
  const label = (d: DeviceLabel) => [kindName(d.kind), d.browser, d.os].filter(Boolean).join(' · ');
  const country = (c: string | null) => {
    if (!c) return null;
    try { return new Intl.DisplayNames([i18n.language], { type: 'region' }).of(c) || c; } catch { return c; }
  };

  const revoke = async () => {
    const a = ask; setAsk(null);
    if (!a || busy) return;
    setBusy(true); setMsg(null);
    try {
      const r = a.kind === 'others'
        ? await apiFetch('/api/auth/security/devices/revoke-others', { method: 'POST' })
        : await apiFetch('/api/auth/security/devices/revoke', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a.kind === 'device' ? { id: a.device.id } : { legacy: a.legacy.client_kind }) });
      const j = await r.json().catch(() => null);
      if (r.ok) { adoptAccessToken(j?.data?.token); setMsg({ ok: true, text: t(a.kind === 'others' ? 'security.othersDone' : 'security.deviceDone') as string }); }
      else setMsg({ ok: false, text: t('security.failed') as string });
      await load();
    } catch { setMsg({ ok: false, text: t('security.failed') as string }); } finally { setBusy(false); }
  };

  if (user && !on) return <Navigate to="/profile" replace />;
  const say = (ok: boolean, text: string) => setMsg({ ok, text });
  const reload = () => { void load(); };
  const others = devices.filter((d) => !d.current).length + legacy.length;

  return (
    <PageShell title={t('security.title') as string}>
      <Wrap data-testid="security-page">
        {msg && <Msg $ok={msg.ok} role={msg.ok ? 'status' : 'alert'}>{msg.text}</Msg>}
        {failed && <Msg $ok={false} role="alert">{t('security.loadFailed')} <ActionButton tone="secondary" size="sm" onClick={() => { void load(); }}>{t('security.retry')}</ActionButton></Msg>}

        {ov && <RecoveryAsksSection own={ov.recovery} asks={ov.recovery_asks} onChanged={reload} say={say} />}

        <Section data-testid="security-login">
          <SectionTitle>{t('security.loginTitle')}</SectionTitle>
          <SectionSub>{t('security.loginSub')}</SectionSub>
          <ConnList>
            <ConnRow>
              <ConnInfo><ConnTitle>{t('security.loginEmail')}</ConnTitle><ConnMeta>{ov?.email || user?.email}</ConnMeta></ConnInfo>
              <ConnActions><ActionButton tone="secondary" size="sm" data-testid="security-email" onClick={() => setEmailOpen(true)}>{t('security.change')}</ActionButton></ConnActions>
            </ConnRow>
            <ConnRow>
              <ConnInfo><ConnTitle>{t('security.password')}</ConnTitle><ConnMeta>{ov ? t(ov.has_password ? 'security.passwordSet' : 'security.passwordNone') : ' '}</ConnMeta></ConnInfo>
              <ConnActions><ActionButton tone="secondary" size="sm" data-testid="security-password" disabled={!ov} onClick={() => setPwOpen(true)}>{t(ov && !ov.has_password ? 'security.passwordCreate' : 'security.change')}</ActionButton></ConnActions>
            </ConnRow>
          </ConnList>
        </Section>

        <OauthLoginSection title={t('security.oauthTitle') as string} />

        {ov && (ov.two_factor.can_set_up || ov.two_factor.on || ov.two_factor.passkeys.length > 0) && <TwoFactorSection two={ov.two_factor} emailVerified={ov.email_verified} onChanged={reload} say={say} />}

        {ov && <BackupEmailsSection emails={ov.backup_emails} onChanged={reload} say={say} />}

        <Section data-testid="security-devices">
          <Head>
            <div><SectionTitle>{t('security.devicesTitle')}</SectionTitle><SectionSub>{t('security.devicesSub')}</SectionSub></div>
            {others > 0 && <ActionButton tone="secondary" size="sm" data-testid="security-revoke-others" disabled={busy} onClick={() => setAsk({ kind: 'others' })}>{t('security.revokeOthers')}</ActionButton>}
          </Head>
          <ConnList>
            {devices.map((d) => (
              <ConnRow key={d.id} data-testid="security-device" data-current={d.current ? '1' : undefined}>
                <ConnInfo>
                  <ConnTitle>{label(d)}{d.current && <Now>{t('security.thisDevice')}</Now>}</ConnTitle>
                  <ConnMeta>{[country(d.country), t('security.lastUsed', { at: formatDateTime(d.last_seen_at) })].filter(Boolean).join(' · ')}</ConnMeta>
                </ConnInfo>
                {!d.current && <ConnActions><DangerBtn type="button" data-testid="security-revoke" disabled={busy} onClick={() => setAsk({ kind: 'device', device: d })}>{t('security.revoke')}</DangerBtn></ConnActions>}
              </ConnRow>
            ))}
            {legacy.map((l) => (
              <ConnRow key={`old-${l.client_kind}`} data-testid="security-legacy">
                <ConnInfo>
                  <ConnTitle>{t('security.legacy', { kind: kindName(l.client_kind), count: l.count })}</ConnTitle>
                  <ConnMeta>{t('security.legacyNote')} · {t('security.lastUsed', { at: formatDateTime(l.last_seen_at) })}</ConnMeta>
                </ConnInfo>
                <ConnActions><DangerBtn type="button" disabled={busy} onClick={() => setAsk({ kind: 'legacy', legacy: l })}>{t('security.revoke')}</DangerBtn></ConnActions>
              </ConnRow>
            ))}
          </ConnList>
        </Section>

        <Section data-testid="security-log">
          <SectionTitle>{t('security.logTitle')}</SectionTitle>
          <SectionSub>{t('security.logSub')}</SectionSub>
          {ov && !log.length ? <Empty>{t('security.logEmpty')}</Empty> : (
            <Log>
              {log.map((r) => (
                <LogLine key={r.id}>
                  <LogWhat>{t(`security.action.${r.action.replace(/\./g, '_')}`, { defaultValue: t('security.action.other') as string })}{r.new_device ? ` · ${t('security.newDevice')}` : ''}</LogWhat>
                  <LogMeta>{[r.device ? label(r.device) : null, formatDateTime(r.at)].filter(Boolean).join(' · ')}</LogMeta>
                </LogLine>
              ))}
            </Log>
          )}
          {log.length < logTotal && <More><ActionButton tone="secondary" size="sm" onClick={() => { void moreLog(); }}>{t('security.logMore')}</ActionButton></More>}
          <NotMe>{t('security.notMeLead')} <ActionButton tone="secondary" size="sm" disabled={!ov} onClick={() => setPwOpen(true)}>{t(ov && !ov.has_password ? 'security.passwordCreate' : 'security.passwordChange')}</ActionButton></NotMe>
        </Section>
      </Wrap>

      {user && <EmailChangeModal open={emailOpen} userId={user.id} currentEmail={user.email} kind="primary" onClose={() => setEmailOpen(false)}
        onChanged={(email) => { updateUser({ email, email_verified_at: new Date().toISOString() } as Partial<User>); void load(); }} />}
      <PasswordChangeModal open={pwOpen} first={!!ov && !ov.has_password} onClose={() => setPwOpen(false)}
        onDone={() => { setPwOpen(false); setMsg({ ok: true, text: t('security.passwordDone') as string }); void load(); }} />
      <ConfirmDialog
        isOpen={!!ask}
        variant="danger"
        title={t(ask?.kind === 'others' ? 'security.revokeOthersAsk' : 'security.revokeAsk') as string}
        message={(ask?.kind === 'device' ? t('security.revokeMsg', { device: label(ask.device) })
          : ask?.kind === 'legacy' ? t('security.revokeLegacyMsg', { kind: kindName(ask.legacy.client_kind), count: ask.legacy.count }) : t('security.revokeOthersMsg')) as string}
        confirmText={t('security.revoke') as string}
        onClose={() => setAsk(null)}
        onConfirm={() => { void revoke(); }}
      />
    </PageShell>
  );
};

export default ProfileSecurityPage;

const Wrap = styled.div`max-width: 760px;`;
const Head = styled.div`display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; > div { flex: 1 1 260px; min-width: 0; } > button { margin-bottom: 14px; }`;
const Now = styled.span`margin-left: 8px; padding: 2px 8px; border-radius: 999px; font-size: 0.6875rem; font-weight: 600; background: #F0FDFA; color: #0F766E; border: 1px solid #99F6E4; white-space: nowrap;`;
const Msg = styled.div<{ $ok: boolean }>`
  padding: 10px 14px; margin-bottom: 16px; border-radius: 8px; font-size: 0.8125rem; line-height: 1.5;
  background: ${(p) => (p.$ok ? '#F0FDFA' : '#FEF2F2')}; border: 1px solid ${(p) => (p.$ok ? '#99F6E4' : '#FECACA')}; color: ${(p) => (p.$ok ? '#0F766E' : '#B91C1C')};
`;
const Log = styled.ul`list-style: none; margin: 0; padding: 0;`;
const LogLine = styled.li`display: flex; justify-content: space-between; gap: 4px 12px; flex-wrap: wrap; padding: 10px 0; border-bottom: 1px solid #F1F5F9; &:last-child { border-bottom: none; }`;
const LogWhat = styled.span`font-size: 0.8125rem; color: #0F172A;`;
const LogMeta = styled.span`font-size: 0.75rem; color: #64748B;`;
const More = styled.div`margin-top: 10px;`;
const NotMe = styled.div`margin-top: 14px; padding-top: 14px; border-top: 1px solid #E2E8F0; font-size: 0.8125rem; color: #475569; line-height: 1.6; display: flex; flex-wrap: wrap; gap: 8px; align-items: center;`;
