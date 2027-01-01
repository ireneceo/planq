// 내 계정 > 보안 — 2단계 인증: 패스키 · 인증 앱 · 복구 코드 · 켜기/끄기 (docs/ACCOUNT_SECURITY_DESIGN.md 3절)
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ActionButton from '../../components/Common/ActionButton';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { canUsePasskey } from '../../utils/passkey';
import { Section, SectionTitle, SectionSub, ConnList, ConnRow, ConnInfo, ConnTitle, ConnMeta, ConnActions, DangerBtn } from './integrationStyles';
import { callSecurity, type TwoFactor } from './securityApi';
import { CodesModal, PasskeyModal, TotpModal } from './twoFactorModals';

type Ask = { kind: 'off' } | { kind: 'passkey'; id: number; name: string } | { kind: 'totp' };
interface Props { two: TwoFactor; emailVerified: boolean; onChanged: () => void; say: (ok: boolean, text: string) => void }

const TwoFactorSection: React.FC<Props> = ({ two, emailVerified, onChanged, say }) => {
  const { t } = useTranslation('profile');
  const { formatDateTime } = useTimeFormat();
  const [open, setOpen] = useState<'passkey' | 'totp' | 'on' | 'codes' | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const setUp = (two.can_set_up || two.on) && emailVerified;
  const ready = two.totp || two.passkeys.length > 0;
  const last = two.on && Number(two.totp) + two.passkeys.length <= 1;   // 켜진 동안 마지막 수단은 지울 수 없다

  const done = (key: string) => { setOpen(null); say(true, t(`security.two.done.${key}`) as string); onChanged(); };
  const run = async () => {
    const a = ask; setAsk(null); if (!a || busy) return;
    setBusy(true);
    const r = a.kind === 'off' ? await callSecurity('/api/auth/security/two-factor/off') : await callSecurity(a.kind === 'totp' ? '/api/auth/security/totp' : `/api/auth/security/passkeys/${a.id}`, 'DELETE');
    setBusy(false);
    if (r.ok) done(a.kind === 'off' ? 'off' : a.kind === 'totp' ? 'totpRemoved' : 'passkeyRemoved');
    else if (!r.cancelled) say(false, t(r.code === 'last_second_factor' ? 'security.two.err.last_second_factor' : 'security.failed') as string);
  };

  return (
    <Section data-testid="security-two-factor" data-on={two.on ? '1' : '0'}>
      <Head>
        <div><SectionTitle>{t('security.two.title')}<Badge $on={two.on}>{t(two.on ? 'security.two.on' : 'security.two.off')}</Badge></SectionTitle><SectionSub>{t('security.two.sub')}</SectionSub></div>
        {two.on ? <DangerBtn type="button" data-testid="two-factor-off" disabled={busy} onClick={() => setAsk({ kind: 'off' })}>{t('security.two.turnOff')}</DangerBtn>
          : two.can_set_up && <ActionButton size="sm" data-testid="two-factor-on" disabled={!setUp || !ready} onClick={() => setOpen('on')}>{t('security.two.turnOn')}</ActionButton>}
      </Head>
      {!emailVerified && <Note>{t('security.two.needVerify')}</Note>}
      {emailVerified && !two.on && <Note>{t(ready ? 'security.two.readyNote' : 'security.two.firstNote')}</Note>}
      <ConnList>
        {two.passkeys.map((p) => (
          <ConnRow key={p.id} data-testid="passkey-row">
            <ConnInfo><ConnTitle>{t('security.two.passkey')} · {p.name}</ConnTitle><ConnMeta>{t(p.last_used_at ? 'security.lastUsed' : 'security.two.addedAt', { at: formatDateTime(p.last_used_at || p.created_at) })}</ConnMeta></ConnInfo>
            <ConnActions><DangerBtn type="button" disabled={busy || last} title={last ? t('security.two.err.last_second_factor') as string : undefined} onClick={() => setAsk({ kind: 'passkey', id: p.id, name: p.name })}>{t('security.two.remove')}</DangerBtn></ConnActions>
          </ConnRow>
        ))}
        {setUp && (
          <ConnRow>
            <ConnInfo><ConnTitle>{t('security.two.passkeyTitle')}</ConnTitle><ConnMeta>{t(canUsePasskey() ? 'security.two.passkeySub' : 'security.two.passkeyHere')}</ConnMeta></ConnInfo>
            {canUsePasskey() && <ConnActions><ActionButton tone="secondary" size="sm" data-testid="passkey-add" disabled={busy} onClick={() => setOpen('passkey')}>{t('security.two.passkeyAdd')}</ActionButton></ConnActions>}
          </ConnRow>
        )}
        {(setUp || two.totp) && (
          <ConnRow data-testid="totp-row">
            <ConnInfo><ConnTitle>{t('security.two.totpTitle')}</ConnTitle><ConnMeta>{t(two.totp ? 'security.two.totpOn' : 'security.two.totpSub')}</ConnMeta></ConnInfo>
            <ConnActions>
              {two.totp && <DangerBtn type="button" disabled={busy || last} title={last ? t('security.two.err.last_second_factor') as string : undefined} onClick={() => setAsk({ kind: 'totp' })}>{t('security.two.remove')}</DangerBtn>}
              {setUp && <ActionButton tone="secondary" size="sm" data-testid="totp-add" disabled={busy} onClick={() => setOpen('totp')}>{t(two.totp ? 'security.two.totpChange' : 'security.two.totpAdd')}</ActionButton>}
            </ConnActions>
          </ConnRow>
        )}
        {two.on && (
          <ConnRow data-testid="codes-row">
            <ConnInfo><ConnTitle>{t('security.two.codesTitle')}</ConnTitle><ConnMeta>{t('security.two.codesLeft', { count: two.recovery_codes_left })}{two.recovery_codes_low ? ` ${t('security.two.codesLow')}` : ''}</ConnMeta></ConnInfo>
            <ConnActions><ActionButton tone="secondary" size="sm" data-testid="codes-new" disabled={busy || !setUp} onClick={() => setOpen('codes')}>{t('security.two.codesNew')}</ActionButton></ConnActions>
          </ConnRow>
        )}
      </ConnList>

      {open === 'passkey' && <PasskeyModal onClose={() => setOpen(null)} onDone={() => done('passkey')} />}
      {open === 'totp' && <TotpModal onClose={() => setOpen(null)} onDone={() => done('totp')} />}
      {(open === 'on' || open === 'codes') && <CodesModal turnOn={open === 'on'} onClose={() => setOpen(null)} onDone={() => done(open)} />}
      <ConfirmDialog isOpen={!!ask} variant="danger"
        title={t(ask?.kind === 'off' ? 'security.two.offAsk' : ask?.kind === 'totp' ? 'security.two.totpAsk' : 'security.two.passkeyAsk') as string}
        message={t(ask?.kind === 'off' ? 'security.two.offMsg' : ask?.kind === 'totp' ? 'security.two.totpMsg' : 'security.two.passkeyMsg', { name: ask?.kind === 'passkey' ? ask.name : '' }) as string}
        confirmText={t(ask?.kind === 'off' ? 'security.two.turnOff' : 'security.two.remove') as string} onClose={() => setAsk(null)} onConfirm={() => { void run(); }} />
    </Section>
  );
};

export default TwoFactorSection;

const Head = styled.div`display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; > div { flex: 1 1 260px; min-width: 0; } > button { margin-bottom: 14px; }`;
const Badge = styled.span<{ $on: boolean }>`margin-left: 8px; padding: 2px 8px; border-radius: 999px; font-size: 0.6875rem; font-weight: 600; white-space: nowrap; background: ${(p) => (p.$on ? '#F0FDFA' : '#F8FAFC')}; color: ${(p) => (p.$on ? '#0F766E' : '#64748B')}; border: 1px solid ${(p) => (p.$on ? '#99F6E4' : '#E2E8F0')};`;
const Note = styled.p`margin: 0 0 12px; font-size: 0.8125rem; color: #475569; line-height: 1.6;`;
