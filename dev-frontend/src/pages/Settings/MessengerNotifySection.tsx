// 메신저(카카오톡·WhatsApp)로 업무 알림 받기 — 번호 연결 · 종류별 켜기 · 안 읽으면 몇 분 뒤 · 밤에 안 받기.
//   설계 docs/messenger-integration/STEP1_OUTBOUND_NOTIFY_DESIGN.md §6 · §11.
//   ★ 위 알림 표(4열)에 열을 더하지 않고 따로 둔 까닭: 메신저는 «기본 꺼짐 + 번호 연결 + 6종만» 이라 표의 규칙(기본 켜짐·전 종류)과 다르고,
//     6열이면 폰 폭에서 표가 넘친다. 저장은 같은 문(/api/notifications/prefs)을 쓴다 — 설정 정본은 하나.
//   ★ 코드 받기는 외부 발송이라 ConfirmDialog 로 **보낼 번호를 적어** 묻는다(CLAUDE.md «외부 발송은 확인을 받는다»).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import StandardModal from '../../components/Common/StandardModal';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import ModalActionButton from '../../components/Common/ModalActionButton';
import AutoSaveField from '../../components/Common/AutoSaveField';
import { Switch, SwitchKnob } from '../../components/Common/switchShell';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import { FormGroup, FormLabel, FormInput } from '../../components/UI/Modal';
import MessengerWorkspaceCard from './MessengerWorkspaceCard';

type Ch = 'kakao' | 'whatsapp';
const CHS: Ch[] = ['kakao', 'whatsapp'];
const DELAYS = [1, 5, 30];

interface Contact { channel: Ch; phone_masked: string; verified: boolean; needs_check: boolean }
interface Status {
  channels: Record<Ch, { ready: boolean; contact: Contact | null }>;
  settings: { delay_min: number; quiet_on: boolean; account_on: boolean };
  kinds: string[];
  eligible: boolean;
  is_owner?: boolean;
}

const MessengerNotifySection: React.FC<{ businessId: number }> = ({ businessId }) => {
  const { t } = useTranslation('settings');
  const [st, setSt] = useState<Status | null>(null);
  const [matrix, setMatrix] = useState<Record<string, Record<string, boolean>> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [connectCh, setConnectCh] = useState<Ch | null>(null);
  const [disconnectCh, setDisconnectCh] = useState<Ch | null>(null);
  const matrixRef = useRef(matrix);
  matrixRef.current = matrix;
  const stRef = useRef(st);
  stRef.current = st;

  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([
        apiFetch('/api/messenger').then((r) => r.json()),
        apiFetch(`/api/notifications/prefs?business_id=${businessId}`).then((r) => r.json()),
      ]);
      if (!a.success) throw new Error(a.message || 'load_failed');
      setSt(a.data as Status);
      if (b.success) setMatrix(b.data.matrix);
      setErr(null);
    } catch (e) { setErr((e as Error).message); }
  }, [businessId]);
  useEffect(() => { load(); }, [load]);

  const errText = (code: string) => t(`notifications.messenger.err.${code}`, { defaultValue: t('notifications.messenger.err.generic') as string }) as string;

  const flip = (kind: string, ch: Ch) => setMatrix((m) => (m ? { ...m, [kind]: { ...m[kind], [ch]: !m[kind]?.[ch] } } : m));
  const persist = async (kind: string, ch: Ch) => {
    const next = !!matrixRef.current?.[kind]?.[ch];
    const r = await apiFetch('/api/notifications/prefs', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ business_id: businessId, event_kind: kind, channel: ch, enabled: next }),
    });
    const j = await r.json();
    if (!j.success) {
      setMatrix((m) => (m ? { ...m, [kind]: { ...m[kind], [ch]: !next } } : m));
      setErr(errText(j.message));
      throw new Error(j.message);
    }
  };

  // 화면만 바꾸기(stage) — 저장은 AutoSaveField 가 300ms 뒤 persistSettings 로 한 번(ref 로 최신 값)
  const stageSettings = (patch: Partial<Status['settings']>) => setSt((s) => (s ? { ...s, settings: { ...s.settings, ...patch } } : s));
  const persistSettings = async () => {
    const cur = stRef.current?.settings;
    if (!cur) return;
    const r = await apiFetch('/api/messenger/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cur) });
    const j = await r.json();
    if (!j.success) { setErr(errText(j.message)); await load(); throw new Error(j.message); }
  };

  const disconnect = async (ch: Ch) => {
    const r = await apiFetch(`/api/messenger/${ch}`, { method: 'DELETE' });
    const j = await r.json();
    if (!j.success) setErr(errText(j.message));
    await load();
  };

  // 워크스페이스 카드(선택 기능 켜짐·포함량·크레딧)는 누구에게나 먼저 — 기능이 있다는 것을 알게(STEP1_CREDITS_DESIGN §3-12)
  if (!st) return err ? <ErrorLine>{err}</ErrorLine> : <MessengerWorkspaceCard businessId={businessId} />;
  if (!st.eligible) return <Wrap><MessengerWorkspaceCard businessId={businessId} /><Note data-testid="messenger-not-eligible">{t('notifications.messenger.notEligible')}</Note></Wrap>;

  const connected = CHS.filter((ch) => st.channels[ch].contact);
  return (
    <Wrap data-testid="messenger-section">
      <MessengerWorkspaceCard businessId={businessId} />
      {err && <ErrorLine role="alert">{err}</ErrorLine>}
      {CHS.map((ch) => {
        const c = st.channels[ch];
        return (
          <ChRow key={ch} data-testid={`messenger-row-${ch}`}>
            <ChName>{t(`notifications.messenger.ch.${ch}`)}</ChName>
            <ChState>
              {!c.ready && !c.contact && <Muted>{t('notifications.messenger.notReady')}</Muted>}
              {c.contact && (
                <>
                  <Phone>{c.contact.phone_masked}</Phone>
                  {c.contact.needs_check ? <Warn>{t('notifications.messenger.needsCheck')}</Warn> : <Ok>{t('notifications.messenger.connected')}</Ok>}
                </>
              )}
              {c.ready && !c.contact && <Muted>{t('notifications.messenger.notConnected')}</Muted>}
            </ChState>
            <ChAction>
              {c.contact ? (
                <ModalActionButton variant="secondary" onClick={() => setDisconnectCh(ch)} data-testid={`messenger-disconnect-${ch}`}>
                  {t('notifications.messenger.disconnect')}
                </ModalActionButton>
              ) : (
                <ModalActionButton variant="primary" disabled={!c.ready} title={!c.ready ? t('notifications.messenger.notReadyHint') as string : undefined}
                  onClick={() => setConnectCh(ch)} data-testid={`messenger-connect-${ch}`}>
                  {t('notifications.messenger.connect')}
                </ModalActionButton>
              )}
            </ChAction>
          </ChRow>
        );
      })}

      {connected.length > 0 && matrix && (
        <>
          <SubTitle>{t('notifications.messenger.kindsTitle')}</SubTitle>
          <KindTable data-testid="messenger-kinds">
            <KindHead $n={connected.length}>
              <span />
              {connected.map((ch) => <HeadCell key={ch}>{t(`notifications.messenger.ch.${ch}`)}</HeadCell>)}
            </KindHead>
            {st.kinds.filter((k) => !!matrix[k]).map((k) => (
              <KindRow key={k} $n={connected.length}>
                <KindLabel>{t(`notifications.eventLabel.${k}`)}</KindLabel>
                {connected.map((ch) => {
                  const on = !!matrix[k]?.[ch];
                  return (
                    <Cell key={ch}>
                      <AutoSaveField type="toggle" onSave={() => persist(k, ch)}>
                        <Switch type="button" role="switch" aria-checked={on} $on={on} onClick={() => flip(k, ch)}
                          aria-label={`${t(`notifications.eventLabel.${k}`)} · ${t(`notifications.messenger.ch.${ch}`)}`}
                          data-testid={`messenger-kind-${k}-${ch}`}>
                          <SwitchKnob $on={on} />
                        </Switch>
                      </AutoSaveField>
                    </Cell>
                  );
                })}
              </KindRow>
            ))}
          </KindTable>

          <OptRow>
            <OptLabel>{t('notifications.messenger.delayLabel')}</OptLabel>
            <AutoSaveField type="toggle" onSave={persistSettings}>
              <SegmentedToggle role="radiogroup" aria-label={t('notifications.messenger.delayLabel') as string}>
                {DELAYS.map((d) => (
                  <SegmentedBtn key={d} type="button" role="radio" aria-checked={st.settings.delay_min === d} $active={st.settings.delay_min === d}
                    onClick={() => stageSettings({ delay_min: d })} data-testid={`messenger-delay-${d}`}>
                    {t('notifications.messenger.delayMin', { n: d })}
                  </SegmentedBtn>
                ))}
              </SegmentedToggle>
            </AutoSaveField>
          </OptRow>
          <OptRow>
            <OptLabel>{t('notifications.messenger.quietLabel')}</OptLabel>
            <AutoSaveField type="toggle" onSave={persistSettings}>
              <Switch type="button" role="switch" aria-checked={st.settings.quiet_on} $on={st.settings.quiet_on}
                onClick={() => stageSettings({ quiet_on: !st.settings.quiet_on })}
                data-testid="messenger-quiet">
                <SwitchKnob $on={st.settings.quiet_on} />
              </Switch>
            </AutoSaveField>
          </OptRow>
          {st.is_owner && (
            <OptRow>
              <OptLabel>
                {t('notifications.messenger.accountLabel')}
                <OptHint>{t('notifications.messenger.accountHint')}</OptHint>
              </OptLabel>
              <AutoSaveField type="toggle" onSave={persistSettings}>
                <Switch type="button" role="switch" aria-checked={st.settings.account_on} $on={st.settings.account_on}
                  aria-label={t('notifications.messenger.accountLabel') as string}
                  onClick={() => stageSettings({ account_on: !st.settings.account_on })}
                  data-testid="messenger-account">
                  <SwitchKnob $on={st.settings.account_on} />
                </Switch>
              </AutoSaveField>
            </OptRow>
          )}
        </>
      )}
      <Note>{t('notifications.messenger.footNote')}</Note>

      {connectCh && (
        <ConnectModal channel={connectCh} onClose={() => setConnectCh(null)} onDone={async () => { setConnectCh(null); await load(); }} errText={errText} />
      )}
      <ConfirmDialog
        isOpen={!!disconnectCh}
        onClose={() => setDisconnectCh(null)}
        onConfirm={() => { const ch = disconnectCh; setDisconnectCh(null); if (ch) disconnect(ch); }}
        title={t('notifications.messenger.disconnectTitle') as string}
        message={t('notifications.messenger.disconnectMsg', { ch: disconnectCh ? t(`notifications.messenger.ch.${disconnectCh}`) : '' }) as string}
        confirmText={t('notifications.messenger.disconnect') as string}
        variant="warning"
      />
    </Wrap>
  );
};

// 번호 → 동의 → [코드 받기](보낼 번호를 적어 확인) → 6자리 → 연결
const ConnectModal: React.FC<{ channel: Ch; onClose: () => void; onDone: () => void; errText: (c: string) => string }> = ({ channel, onClose, onDone, errText }) => {
  const { t } = useTranslation('settings');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [askSend, setAskSend] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState('');
  const chName = t(`notifications.messenger.ch.${channel}`) as string;

  const sendCode = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await apiFetch(`/api/messenger/${channel}/start`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, consent }) });
      const j = await r.json();
      if (!j.success) { setErr(errText(j.message)); return; }
      setSentTo(j.data.phone_masked); setStep('code');
    } finally { setBusy(false); }
  };
  const confirm = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await apiFetch(`/api/messenger/${channel}/confirm`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
      const j = await r.json();
      if (!j.success) { setErr(errText(j.message)); return; }
      onDone();
    } finally { setBusy(false); }
  };

  const phoneOk = phone.replace(/\D/g, '').length >= 9;
  return (
    <StandardModal open onClose={onClose} size="sm" title={t('notifications.messenger.connectTitle', { ch: chName }) as string}
      footer={step === 'phone' ? (
        <>
          <ModalActionButton variant="secondary" onClick={onClose}>{t('notifications.messenger.cancel')}</ModalActionButton>
          <ModalActionButton variant="primary" disabled={!phoneOk || !consent || busy} onClick={() => setAskSend(true)} data-testid="messenger-send-code">
            {t('notifications.messenger.sendCode')}
          </ModalActionButton>
        </>
      ) : (
        <>
          <ModalActionButton variant="secondary" onClick={() => { setStep('phone'); setCode(''); setErr(null); }}>{t('notifications.messenger.back')}</ModalActionButton>
          <ModalActionButton variant="primary" disabled={!/^\d{6}$/.test(code) || busy} onClick={confirm} data-testid="messenger-confirm-code">
            {t('notifications.messenger.confirmCode')}
          </ModalActionButton>
        </>
      )}>
      {step === 'phone' ? (
        <>
          <FormGroup>
            <FormLabel htmlFor="messenger-phone">{t('notifications.messenger.phoneLabel')}</FormLabel>
            <FormInput id="messenger-phone" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)}
              placeholder={t('notifications.messenger.phonePlaceholder')} data-testid="messenger-phone" />
            <Hint>{t('notifications.messenger.phoneHint', { ch: chName })}</Hint>
          </FormGroup>
          <ConsentLabel>
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="messenger-consent" />
            <span>{t(`notifications.messenger.consent.${channel}`)}</span>
          </ConsentLabel>
        </>
      ) : (
        <FormGroup>
          <FormLabel htmlFor="messenger-code">{t('notifications.messenger.codeLabel', { ch: chName, phone: sentTo })}</FormLabel>
          <FormInput id="messenger-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} data-testid="messenger-code" />
          <Hint>{t('notifications.messenger.codeHint')}</Hint>
        </FormGroup>
      )}
      {err && <ErrorLine role="alert">{err}</ErrorLine>}
      <ConfirmDialog
        isOpen={askSend}
        onClose={() => setAskSend(false)}
        onConfirm={() => { setAskSend(false); sendCode(); }}
        title={t('notifications.messenger.sendConfirmTitle') as string}
        message={t('notifications.messenger.sendConfirmMsg', { phone: phone.trim(), ch: chName }) as string}
        confirmText={t('notifications.messenger.sendCode') as string}
        zIndex={2200}
      />
    </StandardModal>
  );
};

export default MessengerNotifySection;

const Wrap = styled.div`display: flex; flex-direction: column; gap: 10px;`;
const ChRow = styled.div`
  display: grid; grid-template-columns: 96px minmax(0, 1fr) auto; align-items: center; gap: 10px;
  padding: 10px 12px; border: 1px solid #E2E8F0; border-radius: 10px; background: #FFFFFF;
  @media (max-width: 480px) { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'name action' 'state state'; }
`;
const ChName = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A; @media (max-width: 480px) { grid-area: name; }`;
const ChState = styled.div`display: flex; align-items: center; gap: 8px; min-width: 0; flex-wrap: wrap; @media (max-width: 480px) { grid-area: state; }`;
const ChAction = styled.div`display: flex; justify-content: flex-end; @media (max-width: 480px) { grid-area: action; }`;
const Phone = styled.span`font-size: 0.8125rem; color: #334155; font-variant-numeric: tabular-nums;`;
const Ok = styled.span`font-size: 0.75rem; font-weight: 600; color: #0F766E;`;
const Warn = styled.span`font-size: 0.75rem; font-weight: 600; color: #B45309;`;
const Muted = styled.span`font-size: 0.75rem; color: #94A3B8;`;
const SubTitle = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A; margin-top: 6px;`;
const KindTable = styled.div`border: 1px solid #E2E8F0; border-radius: 10px; overflow: hidden; background: #FFFFFF;`;
const KindHead = styled.div<{ $n: number }>`
  display: grid; grid-template-columns: minmax(0, 1fr) repeat(${(p) => p.$n}, 88px); align-items: center;
  padding: 8px 12px; background: #F8FAFC; border-bottom: 1px solid #E2E8F0;
`;
const HeadCell = styled.div`font-size: 0.6875rem; font-weight: 700; color: #475569; text-align: center;`;
const KindRow = styled.div<{ $n: number }>`
  display: grid; grid-template-columns: minmax(0, 1fr) repeat(${(p) => p.$n}, 88px); align-items: center;
  padding: 8px 12px; & + & { border-top: 1px solid #F1F5F9; }
`;
const KindLabel = styled.div`font-size: 0.8125rem; color: #0F172A; min-width: 0;`;
const Cell = styled.div`display: flex; justify-content: center;`;
const OptRow = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;`;
const OptLabel = styled.div`font-size: 0.8125rem; color: #334155; flex: 1 1 220px; min-width: 0;`;
const OptHint = styled.div`margin-top: 2px; font-size: 0.75rem; color: #64748b; line-height: 1.45;`;
const Note = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const Hint = styled.div`font-size: 0.75rem; color: #64748B; margin-top: 4px; line-height: 1.45;`;
const ErrorLine = styled.div`padding: 8px 12px; background: #FEF2F2; border: 1px solid #FECACA; color: #991B1B; border-radius: 8px; font-size: 0.75rem;`;
const ConsentLabel = styled.label`
  display: flex; gap: 8px; align-items: flex-start; font-size: 0.75rem; color: #334155; line-height: 1.5; cursor: pointer;
  input { margin-top: 3px; flex-shrink: 0; }
`;
