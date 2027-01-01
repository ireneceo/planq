// 계정 되찾기 — 두 번째 확인 수단을 모두 잃은 사람 (docs/ACCOUNT_SECURITY_DESIGN.md 3절 7)
//   ① 로그인 이메일 확인 → ② 예비 이메일 또는 대표·운영팀 확인 → ③ 72시간 뒤 이 화면에서 본인이 푼다. 저절로 풀리지 않는다.
import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth, type SignInData } from '../../contexts/AuthContext';
import { formatDayTime } from '../../utils/dateFormat';
import { detectBrowserTz } from '../../utils/timezones';
import { postAuth } from '../../utils/secondFactor';
import { Form, InputGroup, Input, Button, ErrorMessage, ModeSwitch, CodeHint, LinkRow } from './loginFormParts';

interface View {
  email: string; email_ok: boolean; backup_ok: boolean;
  state?: 'choose' | 'need_owner' | 'need_staff' | 'waiting' | 'ready';
  ready_at?: string | null; approvals?: number; needed?: number;
  backup_emails?: { id: number; email: string }[]; other_path?: 'owner' | 'staff'; workspaces?: string[];
}
interface Props { token: string; onBack: () => void; onExpired: () => void; onPassed: () => void }

const AccountRecovery: React.FC<Props> = ({ token, onBack, onExpired, onPassed }) => {
  const { t, i18n } = useTranslation('auth');
  const { completeSignIn } = useAuth();
  const [view, setView] = useState<View | null>(null);
  const [sentTo, setSentTo] = useState<{ which: 'login' | 'backup'; email: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const fail = useCallback((c: string) => {
    if (c === 'second_factor_expired') { onExpired(); return; }
    const known = ['code_invalid', 'recovery_too_many', 'recovery_stopped', 'recovery_exists', 'recovery_not_ready', 'too_many_requests'];
    setError(t(`recovery.err.${known.includes(c) ? c : 'generic'}`) as string);
  }, [onExpired, t]);
  const load = useCallback(async () => {
    const r = await postAuth<View>('/api/auth/second-factor/recovery', { token });
    if (r.ok && r.data) setView(r.data); else fail(r.code);
  }, [token, fail]);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<void>) => { if (busy) return; setBusy(true); setError(''); try { await fn(); } finally { setBusy(false); } };
  const send = (which: 'login' | 'backup', email: string, backupId?: number) => run(async () => {
    const r = await postAuth('/api/auth/second-factor/recovery/code', { token, which, backup_id: backupId });
    if (r.ok) { setSentTo({ which, email }); setCode(''); } else fail(r.code);
  });
  const start = async (via: 'backup_email' | 'person') => {
    const r = await postAuth<View>('/api/auth/second-factor/recovery/start', { token, via });
    if (r.ok && r.data) setView(r.data); else fail(r.code);
  };
  const check = (e: React.FormEvent) => { e.preventDefault(); void run(async () => {
    if (!sentTo) return;
    const r = await postAuth('/api/auth/second-factor/recovery/check', { token, which: sentTo.which, code });
    if (!r.ok) { setCode(''); fail(r.code); return; }
    const which = sentTo.which; setSentTo(null); setCode('');
    if (which === 'backup') await start('backup_email'); else await load();
  }); };
  const release = () => run(async () => {
    const r = await postAuth<SignInData>('/api/auth/second-factor/recovery/release', { token });
    if (r.ok && r.data) { onPassed(); await completeSignIn(r.data); } else fail(r.code);
  });
  const when = (at?: string | null) => (at ? formatDayTime(at, { tz: detectBrowserTz(), locale: i18n.language }) : '');

  const state = view?.state;
  return (
    <Box data-testid="account-recovery" data-state={sentTo ? 'code' : state || (view ? 'email' : 'loading')}>
      {!view && !error && <CodeHint role="status">{t('second.loading')}</CodeHint>}
      {sentTo ? (
        <Form onSubmit={check}>
          <CodeHint>{t('recovery.codeSent', { email: sentTo.email })}</CodeHint>
          <InputGroup><Input autoFocus data-testid="recovery-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code"
            aria-label={t('recovery.codeLabel') as string} placeholder={t('recovery.codeLabel') as string} /></InputGroup>
          <Button type="submit" disabled={busy || code.length !== 6} data-testid="recovery-check">{t('second.confirm')}</Button>
        </Form>
      ) : view && !view.email_ok ? (
        <>
          <CodeHint>{t('recovery.intro')}</CodeHint>
          <Steps><li>{t('recovery.step1')}</li><li>{t('recovery.step2')}</li><li>{t('recovery.step3')}</li></Steps>
          <Button type="button" disabled={busy} data-testid="recovery-send-login" onClick={() => { void send('login', view.email); }}>{t('recovery.sendLogin', { email: view.email })}</Button>
        </>
      ) : state === 'choose' && view ? (
        <>
          {!!view.backup_emails?.length && (
            <Choice>
              <CodeHint>{t('recovery.byBackup')}</CodeHint>
              {view.backup_emails.map((b) => <Button key={b.id} type="button" disabled={busy} data-testid="recovery-send-backup" onClick={() => { void send('backup', b.email, b.id); }}>{t('recovery.sendBackup', { email: b.email })}</Button>)}
            </Choice>
          )}
          <Choice>
            <CodeHint>{t(view.other_path === 'owner' ? 'recovery.byOwner' : 'recovery.byStaff', { names: (view.workspaces || []).map((n) => `«${n}»`).join(', ') })}</CodeHint>
            <Ghost type="button" disabled={busy} data-testid="recovery-ask" onClick={() => { void run(() => start('person')); }}>{t(view.other_path === 'owner' ? 'recovery.askOwner' : 'recovery.askStaff')}</Ghost>
          </Choice>
        </>
      ) : state === 'ready' ? (
        <>
          <CodeHint>{t('recovery.readyLead')}</CodeHint>
          <Steps><li>{t('recovery.effect1')}</li><li>{t('recovery.effect2')}</li><li>{t('recovery.effect3')}</li></Steps>
          <Button type="button" disabled={busy} data-testid="recovery-release" onClick={() => { void release(); }}>{t('recovery.release')}</Button>
        </>
      ) : state && view ? (
        <Info role="status">
          <strong>{t(`recovery.state.${state}`, { done: view.approvals, needed: view.needed, at: when(view.ready_at) })}</strong>
          <span>{t(state === 'waiting' ? 'recovery.waitingNote' : 'recovery.askedNote')}</span>
        </Info>
      ) : null}
      {error && <ErrorMessage role="alert" data-testid="recovery-error">{error}</ErrorMessage>}
      <LinkRow><ModeSwitch type="button" disabled={busy} onClick={() => { setError(''); if (sentTo) setSentTo(null); else onBack(); }}>{t('recovery.back')}</ModeSwitch></LinkRow>
    </Box>
  );
};

export default AccountRecovery;

const Box = styled.div`display: flex; flex-direction: column; gap: 16px;`;
const Steps = styled.ol`margin: 0; padding-left: 20px; font-size: 0.8125rem; color: #475569; line-height: 1.8;`;
const Choice = styled.div`display: flex; flex-direction: column; gap: 10px; padding: 14px; border: 1px solid #E2E8F0; border-radius: 12px; button { margin-top: 0; overflow-wrap: anywhere; }`;
const Ghost = styled(Button)`background: #FFFFFF; color: #0F766E; border: 1px solid #0D9488; &:hover { background: #F0FDFA; color: #0F766E; box-shadow: none; transform: none; } &:disabled { background: #F8FAFC; color: #94A3B8; border-color: #E2E8F0; }`;
const Info = styled.div`display: flex; flex-direction: column; gap: 6px; padding: 14px 16px; background: #F0FDFA; border: 1px solid #99F6E4; border-radius: 12px; font-size: 0.8125rem; line-height: 1.6; color: #0F766E; strong { font-size: 0.9375rem; color: #0F172A; }`;
